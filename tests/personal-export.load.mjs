// Run after personal-export.browser.mjs --build --build-only.
// Pass --samples to write fixture artifacts into the ignored .next directory.
import assert from 'node:assert/strict'
import http from 'node:http'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {createHash, randomBytes, randomUUID} from 'node:crypto'
import {readFileSync, readdirSync, writeFileSync, mkdirSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import sharp from 'sharp'
import {unzipSync, strFromU8} from 'fflate'

const db = 'http://127.0.0.1:35492'
const port = 35493
const dir = '.next/static/chunks/app/mypage/'
assert.ok(readdirSync(dir).some(name=>readFileSync(dir+name,'utf8').includes(db)), 'Requires local synthetic build')
const env = {NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_ANON_KEY:'synthetic-key',NEXT_TELEMETRY_DISABLED:'1',NODE_ENV:'production'}

async function host() {
  const {default:next} = await import('next')
  const app = next({dev:false,hostname:'127.0.0.1',port})
  await app.prepare()
  const server = http.createServer(app.getRequestHandler())
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  process.on('message',()=>process.send(process.resourceUsage().maxRSS))
  process.send('ready')
}

async function load() {
  const user = {id:randomUUID(),role:'authenticated'}
  const series = (count, make)=>Array.from({length:count},(_,i)=>({
    id:String(9007199254740993n+BigInt(i)),user_id:user.id,created_at:'2026-01-01T00:00:00+00:00',...make(i)
  }))
  const images = new Map()
  for (let i=0;i<152;i++) {
    const side = 211
    const bytes = await sharp(randomBytes(side*side*3),{raw:{width:side,height:side,channels:3}}).webp({quality:80}).toBuffer()
    images.set(user.id+'/'+randomUUID()+'.webp',bytes)
  }
  const paths = [...images.keys()]
  const imageBytes = [...images.values()].reduce((n,b)=>n+b.length,0)
  assert.ok(Math.abs(imageBytes-4800000)<100000)
  const folders = series(1,()=>({name:'合成サンプル',position:1}))
  const poses = series(333,i=>({
    title:'サンプル動作 '+(i+1),alias:i%2?'':null, yomi:'さんぷる',favorite:i%3===0,
    main_category:i<206?'yoga':i<303?'pilates':'training',
    types:i<206?['Standing','Balance']:i<303?['Pilates']:['Training'],
    chakras:i%2?['アナハタ']:[],apparatus:i>=206 && i<303?['chair']:[],
    howto:'照合用の合成テキストです。',note:'移行サンプル '+i,preset_key:i<257?'sample-'+i:null,
    private_image_path:i<129?paths[i]:i>=257 && i<280?paths[i-128]:null,is_demo:false,
  }))
  const sequences = series(28,i=>({title:'テストレッスン '+(i+1),position:i+1,folder_id:i%2?null:folders[0].id,
    preset_key:i<3?'template-'+i:null,memo:'サンプル構成'}))
  const items = series(428,i=>({
    sequence_id:sequences[i%28].id,position:Math.floor(i/28)+1,
    ...(i<5?{type:'section',section_title:'開始'}:i>=370?{type:'memo',memo:'確認用メモ'}:{type:'asana',asana_id:poses[(i-5)%333].id})
  }))
  const data = {asanas:poses,sequences,sequence_items:items,sequence_folders:folders}
  let requests=0,fail=false
  const api = http.createServer((req,res)=>{
    const {pathname,searchParams:q}=new URL(req.url,db)
    res.setHeader('Content-Type','application/json')
    if(req.method!=='GET' || req.headers.authorization!=='Bearer fixture-token') return res.writeHead(403).end('{}')
    if(pathname==='/auth/v1/user') return res.end(JSON.stringify(user))
    if(pathname.endsWith('/profiles')) return res.end('[{"status":"active","deleted_at":null}]')
    if(pathname.startsWith('/storage/v1/object/')) {
      const path=pathname.split('/asana-images-private/')[1]
      if(!images.has(path)) return res.writeHead(403).end('{}')
      requests++
      if(fail && path===paths[1]) return res.writeHead(403).end('{}')
      res.setHeader('Content-Type','image/webp')
      return setTimeout(()=>res.end(images.get(path)),10)
    }
    const rows=data[pathname.split('/').pop()]
    if(!rows || q.get('user_id')!=='eq.'+user.id) return res.writeHead(403).end('{}')
    const fields=q.get('select').split(',').map(key=>key.split(':')[0])
    res.setHeader('Content-Range','0-'+(rows.length-1)+'/'+rows.length)
    res.end(JSON.stringify(rows.map(row=>Object.fromEntries(fields.map(k=>[k,row[k]??null])))))
  })
  api.listen(35492,'127.0.0.1')
  await once(api,'listening')
  const child=fork(fileURLToPath(import.meta.url),['--host'],{env:{...process.env,...env},windowsHide:true})
  try {
    assert.equal((await once(child,'message'))[0],'ready')
    let revision=''
    async function call(action,signal) {
      const response=await fetch('http://127.0.0.1:'+port+'/api/personal-export?details=1&images=1&action='+action,{
        method:'POST',signal,headers:{Authorization:'Bearer fixture-token','x-preview':revision,
          'x-rights-confirmed':'yes','x-image-rights-confirmed':'yes'}
      })
      assert.equal(response.status,200)
      assert.match(response.headers.get('cache-control'),/no-store/)
      return response
    }
    revision=(await (await call('preview')).json()).revision
    const json=Buffer.from(await (await call('json')).arrayBuffer())
    const single=JSON.parse(json)
    const abort=new AbortController()
    const reader=(await call('zip',abort.signal)).body.getReader()
    let received=0
    while(received<60000) received+=(await reader.read()).value.length
    abort.abort()
    await assert.rejects(async()=>{while(!(await reader.read()).done) { /* drain queued bytes */ }},/abort/i)
    await delay(400)
    const stopped=requests
    await delay(250)
    assert.equal(requests,stopped)
    assert.ok(stopped<152)
    const start=performance.now()
    const response=await call('zip')
    const headersMs=Math.round(performance.now()-start)
    assert.ok(requests-stopped<152)
    const archive=Buffer.from(await response.arrayBuffer())
    const totalMs=Math.round(performance.now()-start)
    assert.equal(requests-stopped,152)
    child.send('memory')
    const peakKiB=(await once(child,'message'))[0]
    const files=unzipSync(archive)
    const parse=key=>JSON.parse(strFromU8(files[key+'.json']))
    const manifest=parse('manifest')
    assert.equal(manifest.status,'complete')
    assert.deepEqual(manifest.counts,{asanas:333,sequences:28,sequence_items:428,sequence_folders:1,referenced_images:152,redacted_rows:0})
    assert.equal(Object.keys(files).length,161)
    assert.deepEqual(single.manifest.counts,manifest.counts)
    for(const key of Object.keys(data).concat('categories')) assert.deepEqual(parse(key),single[key])
    for(const [i,entry] of parse('images').entries()) {
      const meta=single.images[i]
      assert.equal(entry.asana_id,meta.asana_id)
      if(entry.status==='none') { assert.equal(meta.status,'none'); continue }
      assert.equal(meta.status,'metadata_only')
      const bytes=files[entry.path]
      assert.equal(entry.size_bytes,bytes.length)
      assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256)
      assert.deepEqual(Buffer.from(bytes),images.get(poses[i].private_image_path))
    }
    for(const bytes of [json,...Object.entries(files).filter(([k])=>k.endsWith('.json')).map(([,v])=>v)]) {
      assert.ok(!Buffer.from(bytes).includes(user.id))
      assert.doesNotMatch(Buffer.from(bytes).toString(),/fixture-token|private_image_path|user_id|access_token|supabase\.co|synthetic-key/)
    }
    if(process.argv.includes('--samples')) {
      mkdirSync('.next/muse',{recursive:true})
      writeFileSync('.next/muse/asana-synthetic.zip',archive)
      writeFileSync('.next/muse/asana-synthetic.json',json)
    }
    fail=true
    const partial=unzipSync(new Uint8Array(await (await call('zip')).arrayBuffer()))
    const report=JSON.parse(strFromU8(partial['manifest.json']))
    assert.equal(report.status,'partial')
    assert.equal(report.image_counts.failed,1)
    assert.equal(report.image_counts.included,151)
    console.log({stopped,imageBytes,zipBytes:archive.length,jsonBytes:json.length,headersMs,totalMs,peakKiB})
  } finally {
    child.kill()
    api.closeAllConnections()
    api.close()
  }
}
if(process.argv.includes('--host')) await host()
else await load()
