import { archive, excludeUnconfirmed, manifest, summary, snapshot } from './personal-export.mjs'

const headers = { 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff' }
const reply = (status, body = {}) => Response.json(body, {status, headers})
const attempts = new Map()

// Instance-local burst limit. No account data or access tokens are cached.
function allow(owner, expensive) {
  const now = Date.now()
  for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key)
  const key = owner + ':' + expensive
  const entry = attempts.get(key) ?? { until:now + 60000, count:0 }
  attempts.set(key, entry)
  return ++entry.count <= (expensive ? 4 : 20)
}

async function exclusionsFrom(request) {
  if (!request.body) return []
  const parts = []
  let size = 0
  for await (const chunk of request.body) {
    size += chunk.byteLength
    if (size > 512 * 1024) return null
    parts.push(chunk)
  }
  if (!size) return []
  try {
    const list = JSON.parse(Buffer.concat(parts).toString('utf8'))
    return Array.isArray(list) && list.every(key => typeof key === 'string' &&
      (/^images:[a-f0-9-]{36}$/.test(key) || /^(asanas|sequences|sequence_items|sequence_folders|images):-?\d{1,19}$/.test(key))) ? list : null
  } catch { return null }
}

export async function handleExport(request, connect, categories) {
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1]
  if (!token) return reply(401)
  const options = new URL(request.url).searchParams
  const action = options.get('action')
  // Next.js can wrap an empty POST in a non-null stream.
  if (Number(request.headers.get('content-length')) > 512 * 1024 ||
      !['summary','size','preview','json','zip'].includes(action) ||
      [...options.keys()].some(k => !['action','details','images'].includes(k) || options.getAll(k).length !== 1)) return reply(400)
  try {
    const db = connect(token)
    const {data, error} = await db.auth.getUser(token)
    const user = data?.user
    if (error || !user?.id || user.is_anonymous || user.role !== 'authenticated') return reply(401)
    if (!allow(user.id, action === 'size' || action === 'zip')) return reply(429)
    const exclusions = await exclusionsFrom(request)
    if (!exclusions || (exclusions.length && !['zip','json'].includes(action))) return reply(400)
    const profile = await db.from('profiles').select('status,deleted_at').eq('id', user.id).maybeSingle()
    if (profile.error || profile.data?.status !== 'active' || profile.data.deleted_at !== null) return reply(403)
    if (action === 'summary' || action === 'size') {
      return reply(200, await summary(db,user.id,request.signal,action === 'size'))
    }
    const state = await snapshot(db, user.id, options.get('details') === '1', categories, request.signal)
    if (action === 'preview') return reply(200, {revision:state.revision, counts:state.counts, data:state.data})
    if (request.headers.get('x-preview') !== state.revision) return reply(409)
    if (request.headers.get('x-rights-confirmed') !== 'yes') return reply(403)
    if (!excludeUnconfirmed(state, exclusions)) return reply(400)
    const zip = action === 'zip'
    const images = options.get('images') === '1' && request.headers.get('x-image-rights-confirmed') === 'yes'
    const body = zip ? archive(state, db, images, request.signal) :
      JSON.stringify({ manifest:manifest(state,'json'), ...state.data })
    return new Response(body, {headers:{
      ...headers,
      'Content-Type':zip ? 'application/zip' : 'application/json; charset=utf-8',
      'Content-Disposition':'attachment; filename="asana-dictionary.' + action + '"',
    }})
  } catch (error) {
    return reply(error.message === 'integrity' ? 422 : 503)
  }
}
