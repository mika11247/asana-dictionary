import { createHash } from 'node:crypto'
import { Readable } from 'node:stream'
import { Zip, ZipPassThrough, strToU8 } from 'fflate'
import { privateBucket, storageImageLimit } from './asana-image-config.mjs'

const columns = {
  asanas: 'title sanskrit yomi alias main_category types chakras favorite howto adjustment effect caution variation strength flexibility modification note target apparatus equipment spring_setting preset_key',
  sequences: 'title memo position preset_key folder_id',
  sequence_items: 'sequence_id asana_id position type memo section_title',
  sequence_folders: 'name position',
}
const descriptions = new Set('howto adjustment effect caution variation strength flexibility modification note target equipment spring_setting memo section_title'.split(' '))
const structural = new Set('id created_at position preset_key favorite main_category types chakras apparatus sequence_id asana_id type folder_id'.split(' '))
const fields = Object.fromEntries(Object.entries(columns).map(([table, names]) => [table, ['id','created_at', ...names.split(' ')]]))
const hash = value => createHash('sha256').update(value).digest('hex')
const idField = key => key === 'id' || key.endsWith('_id')
const validID = value => typeof value === 'string' && /^-?\d+$/.test(value)
const fail = () => { throw new Error('integrity') }

async function read(db, table, owner, signal, keys = fields[table]) {
  // Cast before JSON parsing to preserve the full PostgreSQL bigint range.
  const select = keys.map(key => idField(key) ? key + '::text' : key)
  select.push('user_id')
  if (table === 'asanas') select.push('private_image_path','is_demo')
  const rows = []
  const seen = new Set()
  let total
  do {
    const { data, count, error } = await db.from(table).select(select.join(','), { count: 'exact' })
      .eq('user_id', owner).order('id').range(rows.length, rows.length + 499).abortSignal(signal)
    if (error || !data || !Number.isSafeInteger(count)) throw new Error('read')
    total ??= count
    if (count !== total || (!data.length && rows.length < total)) fail()
    for (const row of data) {
      if (row.user_id !== owner || !validID(row.id) || seen.has(row.id)) fail()
      if (keys.some(k => row[k] === undefined || (idField(k) && row[k] !== null && !validID(row[k])))) fail()
      seen.add(row.id)
      rows.push(row)
    }
  } while (rows.length < total)
  if (rows.length !== total) fail()
  return rows
}

function checkPath(path, owner) {
  if (typeof path !== 'string' || !path.startsWith(owner + '/') || !/^[a-f0-9-]{36}\.webp$/.test(path.slice(owner.length + 1))) fail()
}

async function galleryRows(db,owner,signal,poses) {
  if(process.env.NEXT_PUBLIC_POSE_LIBRARY!=='true') return []
  const allowed=new Set(poses.filter(x=>!x.is_demo).map(x=>x.id))
  const rows=[], seen=new Set()
  let total
  do {
    const {data,count,error}=await db.from('pose_gallery')
      .select('id,user_id,asana_id::text,private_image_path,kind,source,is_primary',{count:'exact'})
      .eq('user_id',owner).order('id').range(rows.length,rows.length+499).abortSignal(signal)
    if(error||!Number.isSafeInteger(count)||!data)fail()
    total??=count
    if(total!==count||(!data.length&&rows.length<count))fail()
    for(const r of data){
      if(r.user_id!==owner||!allowed.has(r.asana_id)||seen.has(r.id)||!/^[a-f0-9-]{36}$/.test(r.id))fail()
      checkPath(r.private_image_path,owner)
      seen.add(r.id)
      rows.push(r)
    }
  }while(rows.length<total)
  if(rows.length!==total)fail()
  return rows
}
const imageKey=entry=>entry.image_id||entry.asana_id

export async function summary(db, owner, signal, sizeOnly) {
  const counts = {}
  const others = sizeOnly ? [] : ['sequences','sequence_items','sequence_folders']
  const [poses] = await Promise.all([
    read(db,'asanas',owner,signal,['id']),
    ...others.map(async table => {
      const {count,error} = await db.from(table).select('id',{count:'exact',head:true})
        .eq('user_id',owner).abortSignal(signal)
      if (error || !Number.isSafeInteger(count)) throw new Error('read')
      counts[table] = count
    }),
  ])
  const paths = new Set()
  for (const row of poses) {
    if (row.private_image_path === null) continue
    checkPath(row.private_image_path,owner)
    paths.add(row.private_image_path)
  }
  for(const r of await galleryRows(db,owner,signal,poses))paths.add(r.private_image_path)
  if (sizeOnly) return measure(db.storage.from(privateBucket), paths, signal)
  return {...counts,asanas:poses.length,referenced_images:paths.size}
}

function display(row) {
  const groups = []
  if (row.main_category === 'pilates' || row.types?.includes('Pilates')) groups.push('pilates')
  if (row.main_category === 'training' || row.types?.includes('Training')) groups.push('training')
  return groups.length ? groups : ['yoga']
}

function byPosition(a, b) {
  if (a.position === b.position) return 0
  if (a.position === null) return 1
  if (b.position === null) return -1
  return a.position - b.position
}

export async function snapshot(db, owner, detailed, categories, signal) {
  const tables = Object.keys(fields)
  const values = await Promise.all(tables.map(table => read(db, table, owner, signal)))
  const [poses, sequences, items, folders] = values
  const folderIds = new Set(folders.map(row => row.id))
  const poseIds = new Set(poses.map(row => row.id))
  const parents = new Map(sequences.map(row => [row.id, row]))
  for (const row of sequences) if (row.folder_id !== null && !folderIds.has(row.folder_id)) fail()
  for (const item of items) {
    if (!parents.has(item.sequence_id) || (item.asana_id !== null && !poseIds.has(item.asana_id)) ||
        (item.type === 'asana' && item.asana_id === null)) fail()
  }
  sequences.sort((a,b) => byPosition(a,b) || Date.parse(b.created_at) - Date.parse(a.created_at))
  folders.sort((a,b) => byPosition(a,b) || Date.parse(a.created_at) - Date.parse(b.created_at))
  const rank = new Map(sequences.map((row,i) => [row.id,i]))
  items.sort((a,b) => rank.get(a.sequence_id) - rank.get(b.sequence_id) || byPosition(a,b))

  const paths = new Map()
  // A preset_key identifies provenance, not a restriction on an owned copy.
  const restricted = row => row.is_demo === true
  const protectedPaths = new Set(poses.filter(restricted).map(row => row.private_image_path))
  const images = poses.map(row => {
    const path = row.private_image_path
    const entry = { asana_id: row.id, status: 'none' }
    if (path === null) return entry
    checkPath(path,owner)
    paths.set(row.id, path)
    if (protectedPaths.has(path)) return { ...entry, status: 'excluded', reason: 'demo' }
    return { ...entry, status: 'metadata_only' }
  })
  const gallery=await galleryRows(db,owner,signal,poses)
  for(const r of gallery){
    const old=images.find(i=>i.asana_id===r.asana_id&&!i.image_id)
    if(old?.status==='none')images.splice(images.indexOf(old),1)
    else if(old){old.kind='material';old.is_primary=!gallery.some(i=>i.asana_id===r.asana_id&&i.is_primary)}
    paths.set(r.id,r.private_image_path)
    images.push({asana_id:r.asana_id,image_id:r.id,kind:r.kind,is_primary:r.is_primary,
      ...(detailed?{source:r.source}:{}),status:'metadata_only'})
  }
  let redacted = 0
  const data = { categories, images }
  for (const [index, table] of tables.entries()) {
    data[table] = values[index].map(row => {
      const locked = restricted(table === 'sequence_items' ? parents.get(row.sequence_id) : row)
      const result = {}
      for (const key of fields[table]) {
        if ((locked && !structural.has(key)) || (!detailed && descriptions.has(key))) continue
        result[key] = row[key]
      }
      if (locked) {
        redacted++
        result.exclusion = 'demo'
      }
      if (table === 'asanas') result.display_categories = display(row)
      return result
    })
  }
  // Reject pasted storage links / internal identifiers even inside text.
  const serialized = JSON.stringify(data)
  if (serialized.includes(owner) || /\/storage\/v1\/object\/|asana-images-private\/|[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp|eyJ[\w-]+\.[\w-]+\.[\w-]+/i.test(serialized)) fail()
  const counts = Object.fromEntries(tables.map(k => [k, data[k].length]))
  counts.referenced_images = new Set(paths.values()).size
  counts.redacted_rows = redacted
  const revision = hash(JSON.stringify([owner, detailed, serialized, [...paths]]))
  return { data, paths, counts, detailed, revision }
}

// Apply only subtractive choices, after comparing the full server-side snapshot.
export function excludeUnconfirmed(state, exclusions) {
  const pending = new Set(exclusions)
  const blockedPaths = new Set()
  for (const image of state.data.images) {
    if (pending.delete('images:' + imageKey(image))) blockedPaths.add(state.paths.get(imageKey(image)))
  }
  for (const image of state.data.images) {
    if (image.status === 'metadata_only' && blockedPaths.has(state.paths.get(imageKey(image)))) {
      delete image.source
      Object.assign(image,{status:'excluded', reason:'rights_unconfirmed'})
    }
  }
  for (const table of Object.keys(fields)) {
    for (const row of state.data[table]) {
      if (!pending.delete(table + ':' + row.id) || row.exclusion) continue
      for (const key of fields[table]) if (!structural.has(key)) delete row[key]
      row.exclusion = 'rights_unconfirmed'
      state.counts.redacted_rows++
    }
  }
  return pending.size === 0
}

async function batch(list, worker, signal) {
  for (let i = 0; i < list.length; i += 4) {
    signal.throwIfAborted()
    await Promise.all(list.slice(i,i+4).map(worker))
  }
}

export async function measure(storage, paths, signal) {
  let bytes = 0, failed = 0
  await batch([...new Set(paths.values())], async path => {
    try {
      const {data, error} = await storage.info(path)
      const size = data?.size ?? data?.metadata?.size
      if (error || !Number.isSafeInteger(size) || size < 0) throw new Error()
      bytes += size
    } catch { failed++ }
  }, signal)
  return { bytes, failed }
}

export function manifest(state, format) {
  const stats = { included: 0, failed: 0, excluded: 0, none: 0, metadata_only: 0 }
  for (const entry of state.data.images) stats[entry.status]++
  return {
    format: 'asana-dictionary', schema_version: state.data.images.some(x=>x.image_id)?'1.1.0':'1.0.0', container: format,
    exported_at: new Date().toISOString(), timezone: 'Asia/Tokyo', timestamp_format: 'ISO 8601 with offset',
    descriptions_included: state.detailed, omitted_fields: state.detailed ? [] : [...descriptions],
    unavailable_fields: ['updated_at'], counts: state.counts, image_counts: stats,
    status: stats.failed ? 'partial' : stats.excluded || state.counts.redacted_rows ? 'with_exclusions' : 'complete',
    reasons: { demo: 'デモ素材のため対象外', rights_unconfirmed: '文章または画像の複製・外部利用権限が未確認', download_failed: '画像取得または形式確認に失敗' }
  }
}

const readme = [
  'Asana Dictionary 1.0.0 / UTF-8 JSON。manifest.json に出力日時（UTC）、件数、除外理由と画像の取得結果を記録。',
  'asanas.json は辞書。main_category と types は元の値、display_categories は表示分類。categories.json は分類・タグ・器具・チャクラの表示定義。',
  'sequences.json の folder_id → sequence_folders.json の id。null は未所属。',
  'sequence_items.json の sequence_id → sequences.id、asana_id → asanas.id。type は asana / memo / section。position 昇順で同じポーズの再登場も保持。',
  '1.1.0では同一asana_idに複数画像あり。image_idは追加画像、is_primaryは代表。画像なしで既存画像を削除しない。',
  'images.json の asana_id → asanas.id。included の path は ZIP 内の相対パス。WebP のサイズと SHA-256 を検証してから利用。',
  'none は画像なし、excluded は許可未確認、failed は取得失敗。exclusion のある行は文章を省略。省略を空文字や削除として扱わないでください。',
  'ID は文字列。移行元アカウント・テーブル・ID で照合し、null、空文字、配列を区別。更新日時は未収録。',
  '取り込み前に件数、権利、個人情報を確認し、第三者に公開しないでください。'
].join('\n')

async function* files(state, storage, confirmed, signal) {
  yield ['images/', new Uint8Array()]
  const {data, paths} = state
  for (const entry of data.images) {
    signal.throwIfAborted()
    if (entry.status !== 'metadata_only') continue
    if (!confirmed) {
      Object.assign(entry, {status:'excluded', reason:'rights_unconfirmed'})
      continue
    }
    try {
      const {data: blob, error} = await storage.download(paths.get(imageKey(entry)), {}, {cache:'no-store', signal})
      if (error || !blob || blob.size > storageImageLimit || blob.type !== 'image/webp') throw new Error()
      const bytes = Buffer.from(await blob.arrayBuffer())
      if (bytes.toString('ascii',0,4) !== 'RIFF' || bytes.toString('ascii',8,12) !== 'WEBP' ||
          bytes.readUInt32LE(4) + 8 !== bytes.length || bytes.length < 20) throw new Error()
      const path = 'images/asana-' + entry.asana_id + (entry.image_id?'-'+entry.image_id:'') + '.webp'
      Object.assign(entry, {status:'included', path, mime_type:'image/webp', size_bytes:bytes.length, sha256:hash(bytes)})
      yield [path, bytes]
    } catch {
      signal.throwIfAborted()
      Object.assign(entry, {status:'failed', reason:'download_failed'})
    }
  }
  for (const [key, value] of Object.entries(data)) yield [key + '.json', strToU8(JSON.stringify(value))]
  yield ['README.txt', strToU8(readme)]
  yield ['manifest.json', strToU8(JSON.stringify(manifest(state,'zip')))]
}

// Pass through already compressed WebP files and release each before reading the next.
async function* pack(entries) {
  const pending = []
  const zip = new Zip((error, chunk) => {
    if (error) throw error
    pending.push(chunk)
  })
  for await (const [name, bytes] of entries) {
    const file = new ZipPassThrough(name)
    zip.add(file)
    file.push(bytes, true)
    yield* pending.splice(0)
  }
  zip.end()
  yield* pending
}

export function archive(state, db, confirmed, signal) {
  const entries = files(state, db.storage.from(privateBucket), confirmed, signal)
  return Readable.toWeb(Readable.from(pack(entries), {objectMode:false}))
}
