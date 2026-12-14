// Only for a fresh crm-step1-acceptance fixture after the legacy write stop test.
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { createClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import { handleExport } from '../lib/export-handler.mjs'

const sql = String.raw`
begin;
do $$ begin
 if not exists (select from profiles where email='owner@crm.test')
    or exists (select from profiles where email not like '%@crm.test') then
   raise exception 'Only the synthetic acceptance fixture is supported';
 end if;
end $$;
alter table public.sequence_items add column if not exists created_at timestamptz default now();
alter table public.sequences add column if not exists preset_key text;
update public.sequences set preset_key='fixture-seq', memo='テスト用メモ';
update public.asanas a set preset_key='fixture-pose', note='編集済み', image_url=null,
 private_image_path=(select name from storage.objects where bucket_id='asana-images-private'
   and split_part(name,'/',1)=a.user_id::text order by created_at desc limit 1)
 where user_id=(select id from profiles where email='owner@crm.test') and title='Synthetic pose';
notify pgrst, 'reload schema';
commit;
`
execFileSync('docker',['exec','-i','crm-step1-acceptance-db-1','psql','-U','postgres','-Xq','-v','ON_ERROR_STOP=1'],{input:sql})
await wait(1200)
const auth = 'http://127.0.0.1:35431'
const urls = {'/auth/v1':auth,'/rest/v1':'http://127.0.0.1:35432','/storage/v1':'http://127.0.0.1:35435'}
function connect(token) {
  return createClient('http://127.0.0.1:35433','fixture-anon',{
    auth:{persistSession:false,autoRefreshToken:false},
    global:{headers:{Authorization:'Bearer '+token},fetch:(url,init)=>{
      const {pathname,search} = new URL(url)
      const prefix = Object.keys(urls).find(k=>pathname.startsWith(k+'/'))
      assert.ok(prefix)
      return fetch(urls[prefix]+pathname.slice(prefix.length)+search,{...init,redirect:'error'})
    }}
  })
}
async function login(name) {
  const res = await fetch(auth+'/token?grant_type=password',{method:'POST',headers:{'Content-Type':'application/json'},
    body: JSON.stringify({email:name+'@crm.test',password:'Local-only-fixture-123!'})})
  assert.equal(res.status,200)
  const {access_token} = await res.json()
  return (action, revision='') => handleExport(new Request('http://localhost/?details=1&images=1&action='+action,{
    method:'POST',headers:{authorization:'Bearer '+access_token,'x-preview':revision,
      'x-rights-confirmed':'yes','x-image-rights-confirmed':'yes'}
  }),connect,{})
}
const owner = await login('owner')
const member = await login('member')
const preview = await owner('preview')
assert.equal(preview.status,200)
const {revision,data} = await preview.json()
assert.equal(data.asanas.find(a=>a.preset_key==='fixture-pose')?.note,'編集済み')
assert.equal(data.sequences[0].preset_key,'fixture-seq')
const other = await member('preview')
assert.equal(other.status,200)
const otherData = await other.json()
assert.ok(otherData.data.asanas.every(a=>!data.asanas.some(b=>b.id===a.id)))
assert.equal((await member('zip',revision)).status,409)
const size = await (await owner('size')).json()
assert.equal(size.failed,0)
assert.ok(size.bytes>0)
const result = await owner('zip',revision)
assert.equal(result.status,200)
const files = unzipSync(new Uint8Array(await result.arrayBuffer()))
const json = key=>JSON.parse(strFromU8(files[key+'.json']))
assert.equal(json('manifest').image_counts.included,1)
assert.equal(files[json('images').find(i=>i.status==='included').path].length,size.bytes)
assert.deepEqual(json('asanas'),data.asanas)
console.log('PASS local Auth, RLS, cross-owner preview, preset text, authenticated Storage info + ZIP')
