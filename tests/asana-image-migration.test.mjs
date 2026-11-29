import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import sharp from 'sharp'
import { migrateBatch, prepareMigrationImage } from '../supabase/rollouts/asana-image-privacy/migrate.mjs'

const bytes = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#663399' } }).webp().toBuffer()
const candidate = {
  asana_id: 1, owner_uuid: 'fixture-user', legacy_url: 'https://example.invalid/old.webp',
  source_path: 'old.webp', destination_path: 'fixture-user/new.webp', expected_size: bytes.length,
}
const manifest = new Map([['old.webp', { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }]])
const counts = { candidates: 1, bytes: bytes.length, owners: 1, migrated: 0, changed: 0, failed: 0 }
const manifestEntry = input => ({ bytes: input.length, sha256: createHash('sha256').update(input).digest('hex') })

test('valid WebP retains its bytes and SHA-256', async () => {
  const entry = manifestEntry(bytes)
  assert.deepEqual(await prepareMigrationImage(bytes, entry), { format: 'webp', bytes, sha256: entry.sha256 })
})

for (const format of ['png', 'jpeg']) {
  test(`verified ${format} sources migrate as WebP and a matching copy can be reused`, async () => {
    const source = await sharp({ create: { width: 32, height: 32, channels: 4, background: '#66339980' } })
      .toFormat(format).toBuffer()
    const entry = manifestEntry(source)
    const verified = await prepareMigrationImage(source, entry)
    assert.equal(verified.format, format)
    assert.notEqual(verified.sha256, entry.sha256)
    assert.equal((await sharp(verified.bytes).metadata()).format, 'webp')
    if (format === 'png') assert.equal((await sharp(verified.bytes).metadata()).hasAlpha, true)
    const client = fakeClient()
    const originalRpc = client.rpc
    const actions = []
    client.rpc = async (name, params) => {
      if (name === 'asana_image_migration_batch') return { data: [{ ...candidate, expected_size: source.length }] }
      actions.push([name, params])
      return originalRpc(name, params)
    }
    let saved
    client.storage.from = bucket => ({
      upload: async (_path, content, options) => {
        assert.equal(options.upsert, false)
        saved ??= content
      },
      download: async () => ({ data: new Blob([bucket === 'asana-images' ? source : saved]) }),
    })
    const selection = new Map([['old.webp', entry]])
    assert.equal((await migrateBatch(client, 'https://example.invalid', 1, true, selection)).migrated, 1)
    assert.deepEqual(saved, verified.bytes)
    assert.equal(actions[0][1].p_size, source.length)
    assert.equal(actions[1][1].p_action, 'confirm')
    assert.equal((await migrateBatch(client, 'https://example.invalid', 1, true, selection)).migrated, 1)
  })
}

test('mismatched hashes, corrupt data and unsupported formats fail validation', async () => {
  await assert.rejects(prepareMigrationImage(bytes, { ...manifestEntry(bytes), sha256: '0'.repeat(64) }), /source_mismatch/)
  const corrupt = bytes.subarray(0, 15)
  await assert.rejects(prepareMigrationImage(corrupt, manifestEntry(corrupt)))
  const gif = await sharp(bytes).gif().toBuffer()
  await assert.rejects(prepareMigrationImage(gif, manifestEntry(gif)), /unsupported_source_format/)
})

function fakeClient({ destinationError = false, changed = false, referenceError = false } = {}) {
  const filters = []
  const query = {
    eq: (...args) => { filters.push(args); return query },
    is: (...args) => { filters.push(args); return query },
    select: async () => referenceError ? { error: new Error('lost response') } : { data: changed ? [] : [{ id: 1 }] },
  }
  return {
    filters,
    rpc: async name => ({ data: name === 'asana_image_migration_batch' ? [candidate]
      : name === 'asana_image_reserve_migration' ? 'writing' : 'confirmed' }),
    from: () => ({ update: () => query }),
    storage: { from: bucket => ({
      upload: async () => ({ error: new Error('synthetic copy failure or existing copy') }),
      download: async () => bucket === 'asana-images' || !destinationError
        ? { data: new Blob([bytes]) } : { error: new Error('missing destination') },
    }) },
  }
}

test('copy failure leaves the original reference untouched', async () => {
  const client = fakeClient({ destinationError: true })
  assert.deepEqual(await migrateBatch(client, 'https://example.invalid', 10, true, manifest),
    { ...counts, failed: 1, failureStage: 'copy_validation' })
  assert.deepEqual(client.filters, [])
})

test('matching copy is reusable, but a concurrent edit prevents reference replacement', async () => {
  const client = fakeClient({ changed: true })
  assert.deepEqual(await migrateBatch(client, 'https://example.invalid', 10, true, manifest),
    { ...counts, changed: 1 })
  assert.deepEqual(client.filters, [
    ['id', 1], ['user_id', 'fixture-user'],
    ['image_url', candidate.legacy_url], ['private_image_path', null],
  ])
})

test('dry run never writes and a path outside the verified manifest stops the batch', async () => {
  const client = fakeClient()
  assert.deepEqual(await migrateBatch(client, 'https://example.invalid', 1, false, manifest), counts)
  assert.equal((await migrateBatch(client, 'https://example.invalid', 1, true, new Map())).failed, 1)
  assert.deepEqual(client.filters, [])
})

test('update response loss stops the batch; retry reuses verified bytes', async () => {
  const client = fakeClient({ referenceError: true })
  assert.deepEqual(await migrateBatch(client, 'https://example.invalid', 1, true, manifest),
    { ...counts, failed: 1, failureStage: 'reference_update' })
  assert.equal((await migrateBatch(fakeClient(), 'https://example.invalid', 1, true, manifest)).migrated, 1)
})
