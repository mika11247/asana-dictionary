import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { unzipSync, strFromU8 } from 'fflate'
import sharp from 'sharp'
import { handleExport } from '../lib/export-handler.mjs'

const webp = await sharp({create:{width:2,height:2,channels:3,background:'red'}}).webp().toBuffer()
const id = '9223372036854775806'
const created_at = '2026-01-02T12:00:00+00:00'

function fixture() {
  const owner = randomUUID()
  const path = owner + '/' + randomUUID() + '.webp'
  const rows = {
    asanas:[
      {id,title:'朝 ☀',private_image_path:path,types:['Training','Pilates'],apparatus:['chair'],chakras:[],note:'非公開メモ',alias:'',target:'背中',adjustment:'誘導',spring_setting:'1',favorite:true},
      {id:'2',preset_key:'preset',title:'追加済み',note:'編集後',private_image_path:owner + '/' + randomUUID() + '.webp'},
      {id:'3',title:'画像なし'},
    ],
    sequence_folders:[{id:'1',name:'レッスン',position:1}],
    sequences:[{id:'4',folder_id:'1',memo:'全体',position:2},{id:'5',preset_key:'template',title:'テンプレート',position:1}],
    sequence_items:[
      {id:'1',sequence_id:'4',type:'asana',position:3,asana_id:id},
      {id:'2',sequence_id:'4',type:'section',position:1,section_title:'開始'},
      {id:'3',sequence_id:'4',type:'memo',position:2,memo:'深呼吸'},
      {id:'4',sequence_id:'4',type:'asana',position:4,asana_id:id},
      {id:'5',sequence_id:'5',type:'memo',position:1,memo:'個人メモ'},
    ],
  }
  const state = {rows, owner, path, downloads:[], status:'active', user:{id:owner,role:'authenticated'}}
  const connect = token => createClient('http://127.0.0.1:35492','fixture',{
    auth:{persistSession:false,autoRefreshToken:false},
    global:{headers:{Authorization:'Bearer ' + token},fetch:async (url, init) => {
      assert.equal(new Headers(init.headers).get('authorization'),'Bearer synthetic')
      const {pathname,searchParams:q} = new URL(url)
      if (pathname === '/auth/v1/user') return Response.json(state.user)
      if (pathname === '/rest/v1/profiles') {
        assert.equal(q.get('id'),'eq.' + owner)
        return Response.json([{status:state.status,deleted_at:null}])
      }
      if (pathname.startsWith('/storage/v1/')) {
        assert.ok(pathname.includes('/asana-images-private/' + owner + '/'))
        if (pathname.includes('/info/')) return Response.json({size:webp.length})
        state.downloads.push(pathname)
        if (state.fail) return Response.json({}, {status:403})
        return new Response(webp,{headers:{'content-type':'image/webp'}})
      }
      const table = pathname.split('/').pop()
      assert.ok(Object.hasOwn(rows,table))
      assert.equal(q.get('user_id'),'eq.' + owner)
      const select = q.get('select').split(',')
      if (init.method !== 'HEAD' && table!=='pose_gallery') assert.ok(select.includes('id::text'))
      assert.ok(!select.includes('*'))
      const defaults = Object.fromEntries(select.map(key => [key.split(':')[0],null]))
      const offset = Number(q.get('offset'))
      const data = rows[table].slice(offset,offset+Number(q.get('limit'))).map(row => ({
        ...defaults,created_at,user_id:owner,...row,crm:'secret',access_token:'secret',image_url:'secret',
      }))
      return Response.json(data,{headers:{'Content-Range':'0-0/' + rows[table].length}})
    }}
  })
  state.call = (action,revision,extra={},exclude) => handleExport(new Request('http://localhost/?action='+action,{
    method:'POST',body:JSON.stringify(exclude), headers:{authorization:'Bearer synthetic','x-preview':revision ?? '','x-rights-confirmed':'yes',...extra}
  }),connect,{tag_field:'types'})
  return state
}

test('本人のJSON、bigint、表示分類、順番、重複、許可リスト',async () => {
  const f = fixture()
  const {revision} = await (await f.call('preview&details=1')).json()
  const res = await f.call('json&details=1',revision)
  assert.equal(res.status,200)
  assert.match(res.headers.get('cache-control'),/no-store/)
  assert.match(res.headers.get('content-disposition'),/attachment/)
  const text = await res.text()
  assert.doesNotMatch(text,/secret|private_image_path|user_id|storage|access_token/)
  assert.ok(!text.includes(f.owner))
  const data = JSON.parse(text)
  const pose = data.asanas[0]
  assert.deepEqual(pose.display_categories,['pilates','training'])
  assert.deepEqual(pose.types,['Training','Pilates'])
  assert.equal(pose.id,id)
  assert.equal(pose.created_at,created_at)
  assert.equal(pose.alias,'')
  assert.equal(pose.sanskrit,null)
  assert.equal(pose.adjustment,'誘導')
  assert.equal(pose.target,'背中')
  assert.equal(pose.spring_setting,'1')
  assert.deepEqual(pose.apparatus,['chair'])
  assert.equal(data.asanas[1].preset_key,'preset')
  assert.equal(data.asanas[1].title,'追加済み')
  assert.equal(data.asanas[1].note,'編集後')
  assert.equal(data.sequences[0].title,'テンプレート')
  assert.equal(data.sequence_items[0].memo,'個人メモ')
  assert.equal(data.sequences[1].folder_id,data.sequence_folders[0].id)
  assert.deepEqual(data.sequence_items.map(i=>i.position),[1,1,2,3,4])
  assert.deepEqual(data.sequence_items.slice(-2).map(i=>i.asana_id),[id,id])
  assert.equal(data.sequence_items[2].memo,'深呼吸')
  assert.equal(data.manifest.counts.sequence_items,5)
  assert.deepEqual(f.downloads,[])
})

test('画像容量・ZIP対応表・実ファイル・チェックサム・除外',async () => {
  const f = fixture()
  assert.deepEqual(await (await f.call('size')).json(),{bytes:webp.length*2,failed:0})
  const {revision,data} = await (await f.call('preview')).json()
  assert.equal('note' in data.asanas[0],false)
  for (const mode of ['included','failed','excluded']) {
    f.fail = mode === 'failed'
    const res = await f.call('zip&images=1',revision,mode === 'excluded' ? {} : {'x-image-rights-confirmed':'yes'})
    assert.equal(res.status,200)
    const files = unzipSync(new Uint8Array(await res.arrayBuffer()))
    const json = k => JSON.parse(strFromU8(files[k+'.json']))
    const manifest = json('manifest')
    assert.equal(Object.keys(files).length,9+manifest.image_counts.included)
    for (const k of Object.keys(data)) assert.deepEqual(k === 'images' ? json(k).length : json(k),k === 'images' ? data[k].length : data[k])
    const [image,preset,none] = json('images')
    assert.equal(image.status,mode)
    assert.equal(preset.status,mode)
    assert.equal(none.status,'none')
    assert.equal(manifest.status,mode === 'failed' ? 'partial':mode === 'included' ? 'complete':'with_exclusions')
    if (mode === 'included') {
      assert.equal(image.path,'images/asana-'+id+'.webp')
      assert.deepEqual(Buffer.from(files[image.path]),webp)
      assert.equal(image.sha256,createHash('sha256').update(webp).digest('hex'))
      assert.equal(preset.path,'images/asana-2.webp')
      assert.deepEqual(Buffer.from(files[preset.path]),webp)
    }
  }
  assert.equal(f.downloads.length,4)
  assert.ok(f.downloads.every(path=>f.rows.asanas.some(row=>path.endsWith(row.private_image_path))))
})

test('個別除外と共有画像の保護、権限確認済みの編集内容、変更後の再確認', async () => {
  const f = fixture()
  const pose = f.rows.asanas[1]
  const before = await (await f.call('preview&details=1')).json()
  pose.private_image_path = f.path
  const imageConsent = {'x-image-rights-confirmed':'yes'}
  assert.equal((await f.call('zip&details=1&images=1',before.revision,imageConsent)).status,409)
  const {revision} = await (await f.call('preview&details=1')).json()
  const omissions = ['images:2','asanas:2','sequences:5','sequence_items:5']
  const json = await (await f.call('json&details=1',revision,{},omissions)).json()
  assert.equal(json.asanas[1].preset_key,'preset')
  assert.equal(json.asanas[1].exclusion,'rights_unconfirmed')
  assert.equal(json.manifest.counts.redacted_rows,3)
  assert.doesNotMatch(JSON.stringify(json),/追加済み|編集後|テンプレート|個人メモ/)
  assert.equal(json.asanas[0].note,'非公開メモ')
  const res = await f.call('zip&details=1&images=1',revision,imageConsent,omissions)
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()))
  for (const key of Object.keys(json).filter(k=>k!=='manifest')) {
    assert.deepEqual(JSON.parse(strFromU8(files[key+'.json'])),json[key])
  }
  assert.deepEqual(f.downloads,[])
  assert.equal(json.images[0].status,'excluded')
  assert.equal(json.images[1].status,'excluded')
  assert.equal((await f.call('json&details=1',revision,{},['asanas:999'])).status,400)
  assert.equal((await f.call('json&details=1',revision,{},['images:../x'])).status,400)
  const allowed = await f.call('zip&details=1&images=1',revision,imageConsent)
  const zip = unzipSync(new Uint8Array(await allowed.arrayBuffer()))
  assert.equal(JSON.parse(strFromU8(zip['asanas.json']))[1].note,'編集後')
  assert.deepEqual(Buffer.from(zip['images/asana-2.webp']),webp)
  assert.ok(f.downloads.every(p=>p.endsWith(f.path)))
})

test('セッション・権限・所有者・改ざん・参照切れを拒否',async () => {
  const f = fixture()
  assert.equal((await f.call('summary',null,{authorization:''})).status,401)
  f.user.is_anonymous = true
  assert.equal((await f.call('summary')).status,401)
  f.user.is_anonymous = false
  f.status = 'scheduled_deletion'
  assert.equal((await f.call('summary')).status,403)
  f.status = 'active'
  for (const k of ['user_id','path']) assert.equal((await f.call('zip&'+k+'=foreign')).status,400)
  const {revision} = await (await f.call('preview')).json()
  assert.equal((await f.call('json',revision,{'x-rights-confirmed':'no'})).status,403)
  f.rows.asanas[0].title = '変更'
  assert.equal((await f.call('json',revision)).status,409)
  for (const [table, key, value] of [
    ['asanas','user_id','other'],['sequence_items','user_id','other'],['asanas','private_image_path','other/a.webp'],
    ['asanas','private_image_path',f.owner+'/../a.webp'],['sequences','folder_id','77'],
    ['sequence_items','sequence_id','77'],['sequence_items','asana_id','77'],
    ['asanas','title','https://example.org/storage/v1/object/sign/private']
  ]) {
    const original = f.rows[table][0]
    f.rows[table][0] = {...original,[key]:value}
    assert.equal((await f.call('preview')).status,422)
    f.rows[table][0] = original
  }
  assert.deepEqual(f.downloads,[])
})

test('合成データ333件・28件・428項目・152枚でZIPとJSONが一致', async () => {
  const f = fixture()
  const series = (count, row) => Array.from({length:count},(_,i)=>({id:String(i+1),...row(i)}))
  f.rows.asanas = series(333, i=>({
    title:'ポーズ'+i, preset_key:i<257 ? 'preset-'+i : null, note:'メモ'+i,
    private_image_path:i<129 || (i>=257 && i<280) ? f.owner+'/'+randomUUID()+'.webp' : null
  }))
  f.rows.sequences = series(28, i=>({position:i,folder_id:'1',preset_key:i<3?'seq-'+i:null}))
  f.rows.sequence_items = series(428,i=>({
    sequence_id:String(1+i%28), position:Math.floor(i/28),
    ...(i<365?{type:'asana',asana_id:String(1+i%333)}:i<423?{type:'memo',memo:'記録'}:{type:'section',section_title:'開始'})
  }))
  const {revision} = await (await f.call('preview&details=1')).json()
  const json = await (await f.call('json&details=1',revision)).json()
  const response = await f.call('zip&details=1&images=1',revision,{'x-image-rights-confirmed':'yes'})
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()))
  const parse = k=>JSON.parse(strFromU8(files[k+'.json']))
  for (const key of ['asanas','sequences','sequence_items','sequence_folders','categories']) assert.deepEqual(parse(key),json[key])
  assert.deepEqual(parse('manifest').counts,{asanas:333,sequences:28,sequence_items:428,sequence_folders:1,referenced_images:152,redacted_rows:0})
  assert.equal(parse('manifest').image_counts.included,152)
  assert.equal(Object.keys(files).length,161)
  for (const image of parse('images').filter(i=>i.status==='included')) {
    assert.equal(createHash('sha256').update(files[image.path]).digest('hex'),image.sha256)
  }
})

test('500件以上でも切り捨てず、連続リクエストを制限', async () => {
  const f = fixture()
  f.rows.sequence_items = Array.from({length:1001},(_,i)=>({...f.rows.sequence_items[0],id:String(i+1)}))
  assert.equal((await (await f.call('preview')).json()).data.sequence_items.length,1001)
  assert.equal((await (await f.call('summary')).json()).sequence_items,1001)
  for (let i=0;i<4;i++) assert.equal((await f.call('size')).status,200)
  assert.equal((await f.call('size')).status,429)
})

test('ギャラリーと教材の併存・画像単位の除外・所有者検証',async()=>{
  const saved=process.env.NEXT_PUBLIC_POSE_LIBRARY
  process.env.NEXT_PUBLIC_POSE_LIBRARY='true'
  try{
    const f=fixture(), uid=randomUUID(), key=randomUUID()
    f.rows.pose_gallery=[{id:uid,asana_id:id,kind:'original',source:'本人',is_primary:true,private_image_path:f.owner+'/'+key+'.webp'}]
    const {revision}=await (await f.call('preview&details=1')).json()
    const zip=async excluded=>{
      const response=await f.call('zip&details=1&images=1',revision,{'x-image-rights-confirmed':'yes'},excluded)
      assert.equal(response.status,200)
      return unzipSync(new Uint8Array(await response.arrayBuffer()))
    }
    const all=await zip([])
    assert.ok(all['images/asana-'+id+'-'+uid+'.webp'])
    assert.ok(all['images/asana-'+id+'.webp'])
    const limited=await zip(['images:'+uid])
    assert.ok(!limited['images/asana-'+id+'-'+uid+'.webp'])
    assert.ok(limited['images/asana-'+id+'.webp'])
    assert.ok(!strFromU8(limited['images.json']).includes('本人'))
    f.rows.pose_gallery[0].private_image_path=randomUUID()+'/'+key+'.webp'
    assert.equal((await f.call('preview')).status,422)
  } finally {
    if(saved===undefined)delete process.env.NEXT_PUBLIC_POSE_LIBRARY
    else process.env.NEXT_PUBLIC_POSE_LIBRARY=saved
  }
})
