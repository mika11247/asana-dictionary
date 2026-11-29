import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import sharp from 'sharp'
import { serviceToken } from '../supabase/rollouts/asana-image-privacy/acceptance.mjs'
import { migrateBatch, prepareMigrationImage } from '../supabase/rollouts/asana-image-privacy/migrate.mjs'

const folder = 'supabase/rollouts/asana-image-privacy'
const oldBucket = 'asana-images'
const newBucket = 'asana-images-private'
const byte = { contentType: 'image/webp', upsert: false }

function sql(input, error) {
  const result = spawnSync('docker', ['exec', '-i', 'crm-step1-acceptance-db-1', 'psql',
    '-U', 'postgres', '-d', 'postgres', '-XqAt', '-v', 'ON_ERROR_STOP=1'], { input, encoding: 'utf8' })
  if (error) {
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, error)
  } else {
    assert.equal(result.status, 0, result.stderr)
  }
  return result.stdout.trim()
}

function client(token) {
  return createClient('http://127.0.0.1:35433', token || 'fixture-anon', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (url, init) => {
      const { pathname, search } = new URL(url)
      const headers = new Headers(init?.headers)
      if (!token) headers.delete('authorization')
      if (pathname.startsWith('/rest/v1/')) return fetch('http://127.0.0.1:35432' + pathname.slice(8) + search, { ...init, headers })
      if (pathname.startsWith('/storage/v1/')) return fetch('http://127.0.0.1:35435' + pathname.slice(11) + search, { ...init, headers })
      throw new Error('Unknown fixture service')
    } },
  })
}

test('legacy write stop preserves reads, private uploads and safe rollback', async () => {
  sql(readFileSync(folder + '/06-image-maintenance.sql', 'utf8'))
  sql(readFileSync(folder + '/07-migration-reservation.sql', 'utf8'))
  sql("notify pgrst, 'reload schema';")
  const login = await fetch('http://127.0.0.1:35431/token?grant_type=password', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'owner@crm.test', password: 'Local-only-fixture-123!' }),
  })
  assert.equal(login.status, 200)
  const account = await login.json()
  const member = client(account.access_token)
  const guest = client()
  const service = client(serviceToken)
  const legacy = member.storage.from(oldBucket)
  const publicFile = 'legacy-stop-fixture.webp'
  const original = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#336699' } }).webp().toBuffer()
  const legacyBytes = await sharp(original).png().toBuffer()
  const replacement = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#993333' } }).webp().toBuffer()
  assert.equal((await legacy.upload(publicFile, legacyBytes, byte)).error, null)
  const snapshotSql = `select md5(jsonb_agg(to_jsonb(p) order by policyname)::text) from pg_policies p where schemaname='storage' and tablename='objects';`
  const baseline = sql(snapshotSql)
  const apply = readFileSync(folder + '/02-stop-legacy-uploads.sql', 'utf8')
  const rollback = readFileSync(folder + '/02-rollback-legacy-uploads.sql', 'utf8')
  sql("create policy fixture_unexpected_update on storage.objects for update to authenticated using (false);")
  const unexpected = sql(snapshotSql)
  sql(apply, /Unexpected Storage write policies/)
  assert.equal(sql(snapshotSql), unexpected)
  sql("drop policy fixture_unexpected_update on storage.objects;")
  sql(apply)
  const stopped = sql(snapshotSql)
  assert.notEqual(stopped, baseline)
  assert.equal(sql("select public from storage.buckets where id='asana-images';"), 't')
  assert.equal(sql(`select count(*) from pg_policies where schemaname='storage' and tablename='objects'
    and permissive='PERMISSIVE' and cmd in ('ALL','INSERT','UPDATE','DELETE');`), '0')
  for (const user of [guest, member]) {
    const bucket = user.storage.from(oldBucket)
    assert.ok((await bucket.upload('blocked-fixture.webp', replacement, byte)).error)
    assert.ok((await bucket.upload(publicFile, replacement, { ...byte, upsert: true })).error)
    assert.ok((await bucket.update(publicFile, replacement, byte)).error)
    await bucket.remove([publicFile])
    const response = await fetch('http://127.0.0.1:35435/object/public/asana-images/' + publicFile)
    assert.equal(response.status, 200)
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), legacyBytes)
  }

  const requestId = randomUUID()
  const key = { p_owner: account.user.id, p_request: requestId }
  const reserved = await service.rpc('asana_image_reserve', key)
  assert.equal(reserved.data?.status, 'held')
  const path = reserved.data.path
  const settle = p_action => service.rpc('asana_image_settle', { ...key, p_path: path, p_action })
  assert.equal((await settle('start')).data, 'writing')
  assert.ok((await member.storage.from(newBucket).upload(path, original, byte)).error)
  assert.equal((await service.storage.from(newBucket).upload(path, original, byte)).error, null)
  assert.equal((await settle('confirm')).data, 'confirmed')
  const asana = await member.from('asanas').update({ private_image_path: path, image_url: null }).eq('title','Synthetic pose').select('id').single()
  assert.equal(asana.error, null)
  assert.deepEqual(Buffer.from(await (await member.storage.from(newBucket).download(path)).data.arrayBuffer()), original)
  assert.ok((await guest.storage.from(newBucket).download(path)).error)
  const signed = await member.storage.from(newBucket).createSignedUrl(path, 60)
  assert.ok(signed.error)
  assert.equal((await member.from('asanas').update({ private_image_path: null }).eq('id', asana.data.id)).error, null)
  assert.equal(sql(`select unreferenced_since is not null from asana_image_private.reservations where request_id='${requestId}';`), 't')
  assert.equal(sql(snapshotSql), stopped)

  const origin = 'http://127.0.0.1:35433'
  const legacyUrl = legacy.getPublicUrl(publicFile).data.publicUrl
  const manifest = new Map([[publicFile, {
    bytes: legacyBytes.length, sha256: createHash('sha256').update(legacyBytes).digest('hex'),
  }]])
  const expected = await prepareMigrationImage(legacyBytes, manifest.get(publicFile))
  const asanas = member.from('asanas')
  assert.equal((await asanas.update({ image_url: legacyUrl }).eq('id', asana.data.id)).error, null)
  const candidate = (await service.rpc('asana_image_migration_batch', { project_origin: origin, batch_size: 1 })).data[0]
  const args = { p_origin: origin, p_asana: candidate.asana_id, p_source: publicFile, p_size: legacyBytes.length,
    p_destination: candidate.destination_path }
  assert.ok((await member.rpc('asana_image_reserve_migration', args)).error)
  sql('update asana_image_private.settings set migration_bytes=0;')
  assert.ok((await service.rpc('asana_image_reserve_migration', args)).error)
  sql('update asana_image_private.settings set migration_bytes=73400320;')
  const used = "select project_objects from asana_image_private.usage_totals(null);"
  const before = BigInt(sql(used))
  assert.equal((await migrateBatch(service, origin, 1, true, manifest)).migrated, 1)
  assert.equal((await migrateBatch(service, origin, 1, true, manifest)).candidates, 0)
  assert.equal(BigInt(sql(used)), before + BigInt(expected.bytes.length))
  assert.equal(sql(`select state || ':' || actual_bytes from asana_image_private.reservations
    where object_path='${candidate.destination_path}';`), 'confirmed:' + expected.bytes.length)
  assert.equal((await asanas.select('image_url').eq('id', asana.data.id).single()).data.image_url, null)
  assert.ok((await guest.storage.from(newBucket).download(candidate.destination_path)).error)
  const migrated = await member.storage.from(newBucket).download(candidate.destination_path)
  assert.deepEqual(Buffer.from(await migrated.data.arrayBuffer()), expected.bytes)
  const restored = await service.from('asanas').update({ image_url: legacyUrl, private_image_path: null })
    .eq('id', candidate.asana_id).eq('user_id', candidate.owner_uuid)
    .eq('private_image_path', candidate.destination_path).is('image_url', null).select('id')
  assert.equal(restored.data.length, 1)
  assert.equal(BigInt(sql(used)), before + BigInt(expected.bytes.length))
  assert.equal((await fetch('http://127.0.0.1:35435/object/public/asana-images/' + publicFile)).status, 200)

  sql(rollback)
  assert.equal(sql(snapshotSql), baseline)
  assert.equal((await legacy.upload('restored-fixture.webp', original, byte)).error, null)
  sql(apply)
  assert.equal(sql(snapshotSql), stopped)
  assert.ok((await legacy.upload('still-blocked-fixture.webp', original, byte)).error)
})
