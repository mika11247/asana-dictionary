// Run with a test build using NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:35492
// and NEXT_PUBLIC_SUPABASE_ANON_KEY=synthetic-key. Requires Playwright and Chrome.
import http from 'node:http'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {spawn,spawnSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'
import {unzipSync, strFromU8} from 'fflate'
import sharp from 'sharp'

async function run() {
  const origin = 'http://127.0.0.1:35493'
  const db = 'http://127.0.0.1:35492'
  const env = {...process.env,NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_ANON_KEY:'synthetic-key',NEXT_TELEMETRY_DISABLED:'1'}
  if (process.argv.includes('--build')) {
    const result = spawnSync(process.execPath,['node_modules/next/dist/bin/next','build'],{stdio:'inherit',env})
    assert.equal(result.status,0)
  }
  const dir = '.next/static/chunks/app/mypage/'
  assert.ok(readdirSync(dir).some(name=>readFileSync(dir+name,'utf8').includes(db)), 'Build must use local fixture')
  if (process.argv.includes('--build-only')) return
  const {chromium} = createRequire(import.meta.url)('playwright')
  const user = {id:randomUUID(),email:'fixture@example.invalid',role:'authenticated',app_metadata:{}}
  const image = await sharp({create:{width:3,height:3,channels:3,background:'blue'}}).webp().toBuffer()
  const path = user.id + '/' + randomUUID() + '.webp'
  const api = http.createServer((req,res) => {
    const {pathname,searchParams} = new URL(req.url,db)
    res.setHeader('Access-Control-Allow-Origin',origin)
    res.setHeader('Access-Control-Allow-Headers','*')
    res.setHeader('Access-Control-Expose-Headers','Content-Range')
    res.setHeader('Access-Control-Allow-Methods','GET,HEAD,OPTIONS')
    res.setHeader('Content-Type','application/json')
    if (req.method === 'OPTIONS') return res.end()
    if (!['GET','HEAD'].includes(req.method) || req.headers.authorization !== 'Bearer fixture-token') {
      res.statusCode=403
      return res.end('{}')
    }
    if (pathname === '/auth/v1/user') return res.end(JSON.stringify(user))
    if (pathname.endsWith('/profiles')) return res.end(JSON.stringify([{id:user.id,plan:'pro',status:'active',deleted_at:null}]))
    if (pathname.endsWith('/asana-images-private/'+path)) {
      if (pathname.includes('/info/')) return res.end(JSON.stringify({size:image.length}))
      res.setHeader('Content-Type','image/webp')
      return res.end(image)
    }
    const pose = pathname.endsWith('/asanas')
    res.setHeader('Content-Range',pose ? '0-0/1':'*/0')
    const fields = searchParams.get('select').split(',').map(k=>[k.split(':')[0],null])
    res.end(JSON.stringify(pose ? [{...Object.fromEntries(fields),user_id:user.id,id:'9007199254740995',preset_key:'fixture',title:'テスト',note:'サンプル',private_image_path:path}] : []))
  })
  await new Promise(resolve=>api.listen(35492,'127.0.0.1',resolve))
  const child = spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','35493'],{
    stdio:'inherit',windowsHide:true,env
  })
  let browser
  try {
    for (let i=0;i<50;i++) {
      if (await fetch(origin+'/mypage').then(r=>r.ok).catch(()=>false)) break
      await new Promise(resolve=>setTimeout(resolve,200))
    }
    browser=await chromium.launch({channel:'chrome',headless:true})
    const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true,acceptDownloads:true})
    await page.route('**/*', route => [origin,db].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort())
    page.on('pageerror',e=>console.error(e.message))
    page.on('response',r=>{if (r.status()>=400) console.error(r.status(),new URL(r.url()).pathname)})
    await page.addInitScript(user=>localStorage.setItem('sb-127-auth-token',JSON.stringify({
      access_token:'fixture-token',refresh_token:'fixture-refresh',expires_at:Math.floor(Date.now()/1000)+3600,user
    })),user)
    page.setDefaultTimeout(12000)
    await page.goto(origin+'/mypage')
    await page.getByText('容量を確認').tap()
    await page.getByText(image.length+' B').waitFor()
    await page.getByLabel(/自由記述/).check()
    await page.getByText('出力内容を確認').tap()
    await page.getByLabel(/外部出力権限と個人情報/).check()
    await page.getByLabel(/ZIPに画像/).check()
    await page.locator('summary').filter({hasText:'辞書'}).first().tap()
    await page.getByText(/サンプル/).first().waitFor()
    const omit = page.getByLabel(/の文章を除外/)
    await omit.check()
    assert.ok(await page.getByRole('button',{name:/JSON/}).isDisabled())
    assert.ok(!(await page.getByLabel(/ZIPに画像/).isChecked()))
    await page.getByLabel(/外部出力権限と個人情報/).check()
    const partial = page.waitForEvent('download')
    await page.getByRole('button',{name:/JSON/}).tap()
    const redacted = JSON.parse(readFileSync(await (await partial).path())).asanas[0]
    assert.equal(redacted.title,undefined)
    assert.equal(redacted.exclusion,'rights_unconfirmed')
    await omit.uncheck()
    await page.getByLabel(/外部出力権限と個人情報/).check()
    await page.getByLabel(/ZIPに画像/).check()
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
    for (const format of ['json','zip']) {
      const download = page.waitForEvent('download')
      await page.getByRole('button',{name:format === 'json' ? /JSON/ : /ZIPをダウンロード/}).tap()
      const file = await download
      assert.ok(file.suggestedFilename().endsWith('.'+format))
      const contents = readFileSync(await file.path())
      if (format==='json') assert.equal(JSON.parse(contents).asanas[0].title,'テスト')
      else {
        const files=unzipSync(contents)
        assert.equal(JSON.parse(strFromU8(files['manifest.json'])).image_counts.included,1)
        assert.deepEqual(Buffer.from(files['images/asana-9007199254740995.webp']),image)
      }
    }
    console.log('PASS 375px touch / preview / size / JSON / ZIP / WebP')
  } finally {
    await browser?.close()
    child.kill()
    api.closeAllConnections()
    api.close()
  }
}
run().catch(e=>{ console.error(e); process.exitCode=1 })
