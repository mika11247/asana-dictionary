// Temporary server handler only. No access to service credentials on the client.
import {createHash} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'
export const runtime='nodejs'
export const maxDuration=60
const reply=status=>new Response(null,{status,headers:{'Cache-Control':'private, no-store'}})
const hash=b=>createHash('sha256').update(b).digest('hex')
export async function POST(request){
 try{
 const token=request.headers.get('authorization')?.match(/^Bearer ([^ ]+)$/i)?.[1]
 const encoded=request.headers.get('x-item')
 if(!token||!encoded||encoded.length>2048)return reply(403)
 const raw=Buffer.from(encoded,'base64url').toString(),item=JSON.parse(raw)
 if(!Number.isInteger(item.bytes)||item.bytes<1||item.bytes>4194304||Number(request.headers.get('content-length'))!==item.bytes)return reply(400)
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL
 const opts={auth:{autoRefreshToken:false,persistSession:false},global:{headers:{Authorization:'Bearer '+token},fetch:(u,i)=>fetch(u,{...i,cache:'no-store',redirect:'error'})}}
 const db=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,opts)
 const {data:{user},error}=await db.auth.getUser(token)
 if(error||!user||user.is_anonymous||!user.email_confirmed_at||hash(user.id)!=='ab67f9c378970badff34e4336a2fac1e4ce347b10d20b7f33a367536351c56f7')return reply(403)
 const r=await db.from('asanas').select('title').eq('user_id',user.id).eq('is_demo',false).eq('id',item.id).single()
 if(r.error||r.data.title!==item.title)return reply(409)
 const reader=request.body.getReader(),chunks=[]
 let size=0
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>item.bytes){await reader.cancel();return reply(413)}chunks.push(value)}
 const bytes=Buffer.concat(chunks)
 if(size!==item.bytes||hash(bytes)!==item.checksum)return reply(422)
 const server=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:opts.auth})
 const reserved=await server.rpc('illustration_reserve_1218',{p_owner:user.id,p_item:raw})
 if(reserved.error||!['writing','uncertain','confirmed'].includes(reserved.data))return reply(409)
 const path=user.id+'/'+item.request+'.webp',bucket='asana-images-private'
 if(reserved.data!=='confirmed'){
 const uploaded=await server.storage.from(bucket).upload(path,bytes,{upsert:false,cacheControl:'0',contentType:'image/webp'})
 if(uploaded.error&&![400,409].includes(Number(uploaded.error.statusCode)))return reply(503)
 }
 const read=await db.storage.from(bucket).download(path,{}, {cache:'no-store'})
 if(read.error||read.data.size!==size||hash(Buffer.from(await read.data.arrayBuffer()))!==item.checksum)return reply(409)
 const settled=await server.rpc('asana_image_settle',{p_owner:user.id,p_request:item.request,p_path:path,p_action:'confirm'})
 return reply(!settled.error&&settled.data==='confirmed'?204:503)
 }catch{return reply(503)}
}

