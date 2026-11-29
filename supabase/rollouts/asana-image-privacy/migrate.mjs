import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import sharp from 'sharp'
import { privateBucket, storageImageLimit } from '../../../lib/asana-image-config.mjs'
import { normalizeWebp } from '../../../lib/validate-asana-image.mjs'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')

export async function prepareMigrationImage(source, entry) {
  if (source.length !== entry.bytes || source.length > storageImageLimit ||
      digest(source) !== entry.sha256.toLowerCase()) throw new Error('source_mismatch')
  const options = { limitInputPixels: 4096 * 4096, failOn: 'warning' }
  const image = sharp(source, options)
  const metadata = await image.metadata()
  if ((metadata.pages ?? 1) !== 1 || !['webp', 'png', 'jpeg'].includes(metadata.format)) {
    throw new Error('unsupported_source_format')
  }
  if (metadata.format === 'webp') {
    await image.raw().toBuffer()
    return { format: metadata.format, bytes: source, sha256: digest(source) }
  }
  const bytes = await normalizeWebp(source, 'image/' + metadata.format)
  const output = sharp(bytes, options)
  const verified = await output.metadata()
  if (!bytes.length || bytes.length > storageImageLimit || bytes.length > entry.bytes ||
      verified.format !== 'webp' || (verified.pages ?? 1) !== 1 ||
      verified.width !== metadata.width || verified.height !== metadata.height) throw new Error('invalid_conversion')
  if (metadata.hasAlpha && !verified.hasAlpha && !(await image.stats()).isOpaque) {
    throw new Error('transparency_lost')
  }
  await output.raw().toBuffer()
  return { format: metadata.format, bytes, sha256: digest(bytes) }
}

async function readImage(bucket, path) {
  const { data, error } = await bucket.download(path)
  if (error || !data || data.size > storageImageLimit) throw new Error('download_failed')
  return Buffer.from(await data.arrayBuffer())
}

export async function migrateBatch(client, origin, limit, apply, manifest) {
  const result = await client.rpc('asana_image_migration_batch', { project_origin: origin, batch_size: limit })
  if (result.error) throw new Error('candidate_query_failed')
  const legacy = client.storage.from('asana-images')
  const target = client.storage.from(privateBucket)
  const counts = { candidates: result.data.length, bytes: 0, owners: 0, migrated: 0, changed: 0, failed: 0 }
  const owners = new Set()
  for (const row of result.data) {
    const entry = manifest.get(row.source_path)
    if (!entry || entry.bytes !== Number(row.expected_size) || entry.bytes < 1 || entry.bytes > storageImageLimit ||
        (entry.references && (!entry.references.has(String(row.asana_id)) || row.owner_uuid !== entry.owner ||
          row.destination_path !== entry.owner + '/' + entry.objectId + '.webp'))) {
      counts.failed++
      counts.failureStage = 'inventory'
      return counts
    }
    counts.bytes += entry.bytes
    owners.add(row.owner_uuid)
  }
  counts.owners = owners.size
  if (!apply) return counts

  for (const row of result.data) {
    let stage = 'source_validation'
    try {
      const source = await readImage(legacy, row.source_path)
      const prepared = await prepareMigrationImage(source, manifest.get(row.source_path))
      stage = 'reservation'
      const reservation = await client.rpc('asana_image_reserve_migration', {
        p_origin: origin, p_asana: row.asana_id, p_source: row.source_path, p_size: source.length,
        p_destination: row.destination_path,
      })
      if (reservation.error || !['writing', 'uncertain', 'confirmed'].includes(reservation.data)) {
        throw new Error('reservation_failed')
      }
      stage = 'copy_validation'
      if (reservation.data !== 'confirmed') {
        // An existing object or a lost response is safe only if download verifies its bytes.
        await target.upload(row.destination_path, prepared.bytes, {
          contentType: 'image/webp', upsert: false, cacheControl: '0',
        })
      }
      const copied = await readImage(target, row.destination_path)
      if (prepared.bytes.length !== copied.length || prepared.sha256 !== digest(copied)) throw new Error('copy_mismatch')
      if (reservation.data !== 'confirmed') {
        stage = 'confirmation'
        const confirmation = await client.rpc('asana_image_settle', {
          p_owner: row.owner_uuid, p_request: row.destination_path.split('/')[1].slice(0, -5),
          p_path: row.destination_path, p_action: 'confirm',
        })
        if (confirmation.error || confirmation.data !== 'confirmed') throw new Error('confirmation_failed')
      }
      stage = 'reference_update'
      const { data, error } = await client.from('asanas')
        .update({ private_image_path: row.destination_path, image_url: null })
        .eq('id', row.asana_id).eq('user_id', row.owner_uuid)
        .eq('image_url', row.legacy_url).is('private_image_path', null).select('id')
      if (error) throw new Error('reference_update_failed')
      if (data.length === 1) counts.migrated++
      else {
        counts.changed++
        break
      }
    } catch {
      counts.failed++
      counts.failureStage = stage
      break
    }
  }
  return counts
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const url = new URL(process.env.ASANA_MIGRATION_ORIGIN)
    if (url.href !== 'https://wjmjcwakiirkhofytggl.supabase.co/') {
      throw new Error('invalid_origin')
    }
    const key = process.env.ASANA_MIGRATION_SERVICE_KEY
    if (!key) throw new Error('missing_key')
    const limit = Number(process.env.ASANA_MIGRATION_BATCH ?? '1')
    if (!Number.isInteger(limit) || limit < 1 || limit > 25) throw new Error('invalid_batch')
    const apply = process.argv.includes('--apply')
    if (apply && process.env.ASANA_MIGRATION_CONFIRM_ORIGIN !== url.origin) throw new Error('confirmation_required')
    const raw = await readFile(process.env.ASANA_MIGRATION_MANIFEST)
    if (digest(raw) !== '13a712e67f64ab1ed26f3652fc3302f7676907a52df3998416ff566a7e6d5878') {
      throw new Error('manifest_mismatch')
    }
    const report = JSON.parse(raw)
    const inventory = await readFile(new URL('storage-inventory.json', pathToFileURL(process.env.ASANA_MIGRATION_MANIFEST)))
    if (digest(inventory) !== report.inventory_sha256.toLowerCase()) throw new Error('inventory_mismatch')
    const entries = report.images.filter(entry => entry.migration_candidate)
    const manifest = new Map(entries.map(entry => [entry.object_path, { ...entry, references: new Set() }]))
    const snapshot = JSON.parse(inventory)
    for (const object of snapshot.objects) {
      const entry = manifest.get(object.name)
      if (entry) {
        entry.owner = object.owner_id
        entry.objectId = object.id
      }
    }
    for (const ref of snapshot.refs) {
      if (ref.migration_candidate) manifest.get(ref.object_path).references.add(String(ref.asana_id))
    }
    if (manifest.size !== 149) throw new Error('candidate_count_mismatch')
    const client = createClient(url.origin, key, { auth: { persistSession: false, autoRefreshToken: false } })
    const references = new Map([...manifest.values()].flatMap(entry => [...entry.references].map(id => [id, entry])))
    const referenceIds = [...references.keys()]
    let remaining = 0
    let changed = 0
    for (let offset = 0; offset < referenceIds.length; offset += 25) {
      const { data, error } = await client.from('asanas').select('id,user_id,image_url,private_image_path')
        .in('id', referenceIds.slice(offset, offset + 25))
      if (error) throw new Error('remaining_query_failed')
      changed += referenceIds.slice(offset, offset + 25).length - data.length
      for (const row of data) {
        const entry = references.get(String(row.id))
        if (row.user_id === entry.owner && row.image_url === url.origin + '/storage/v1/object/public/asana-images/' + entry.object_path &&
            row.private_image_path === null) remaining++
        else if (row.user_id !== entry.owner || row.image_url !== null ||
            row.private_image_path !== entry.owner + '/' + entry.objectId + '.webp') changed++
      }
    }
    const counts = await migrateBatch(client, url.origin, limit, apply && changed === 0, manifest)
    console.log(JSON.stringify({ mode: apply && changed === 0 ? 'apply' : 'dry-run', ...counts,
      remaining: remaining - counts.migrated, changedSinceBackup: changed }))
    if (counts.failed || counts.changed || changed) process.exitCode = 1
  } catch {
    console.error('Image migration stopped. Check target configuration and permissions.')
    process.exitCode = 1
  }
}
