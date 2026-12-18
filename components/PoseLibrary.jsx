'use client'
import { useRef, useState } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { kinds } from '@/lib/pose-library'
import { preparePrivateAsanaImage } from '@/lib/prepare-private-asana-image.mjs'
import { uploadPrivateAsanaImage } from '@/lib/asana-images'
import AsanaImage from './AsanaImage'

const levels=['未確認','内容確認済み','誘導可能','実践習得済み']
const button='rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 disabled:opacity-50'
export function PracticeFilter({value,onChange}) {
  return (
    <label className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-700">
      実践習得度
      <select aria-label="実践習得度で絞り込み" className={button} value={value} onChange={e=>onChange(e.target.value)}>
        <option value="">すべて</option>
        {levels.map((label,n)=><option value={n} key={n}>星{n}　{label}</option>)}
      </select>
    </label>
  )
}

// Measure only local transparent previews. Retain a margin on every side.
function fitTransparent(event) {
  const image = event.currentTarget
  image.style.transform = ''
  if (!image.src.startsWith('blob:')) return
  const canvas = document.createElement('canvas')
  const ratio = Math.min(1, 384 / Math.max(image.naturalWidth, image.naturalHeight))
  const w = canvas.width = Math.ceil(image.naturalWidth * ratio)
  const h = canvas.height = Math.ceil(image.naturalHeight * ratio)
  const ctx = canvas.getContext('2d')
  if (!ctx || !w || !h) return
  ctx.drawImage(image, 0, 0, w, h)
  const pixels = ctx.getImageData(0,0,w,h).data
  let margin = 0.12
  for (let y=0; y<h; y++) {
    for (let x=0; x<w; x++) {
      if (pixels[(y*w+x)*4+3]) {
        margin = Math.min(margin, x/w, (w-1-x)/w, y/h, (h-1-y)/h)
        if (margin <= 0.025) return
      }
    }
  }
  image.style.transform = 'scale(' + 1/(1-2*(margin-0.025)) + ')'
}

export default function PoseLibrary({row,refresh}) {
  const [selection,select]=useState(null)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const zoom = useRef(null)
  const [management,setManagement]=useState(false)
  const [zoomOpen,setZoomOpen]=useState(false)
  const [actualSize,setActualSize]=useState(false)
  const [help,setHelp]=useState(false)
  const legacy=row.private_image_path||row.image_url
  const images=[...(legacy?[{id:'legacy',kind:'material',source:'既存画像'}]:[]),...row.gallery]
  const current=images.find(i=>i.id===selection)||row.cover||images[0]
  const extra=current && current.id!=='legacy'
  const picture=extra?{private_image_path:current.private_image_path}: {...row,cover:null}
  const primary = row.cover?.id || (legacy ? 'legacy' : null)
  const stars = row.practice.stars
  const rate = n => {
    if (stars===n) return
    run(()=>supabase.from('pose_practice').upsert({asana_id:row.id,stars:n},{onConflict:'user_id,asana_id'}).select('stars').single())
  }
  const run=async fn=>{
    if(busy)return
    setBusy(true);setMessage('')
    try{
      const result=await fn()
      if(result.error)throw result.error
      await refresh()
      setMessage('保存しました')
    }catch{setMessage('保存できませんでした。再読込して確認してください。')}
    finally{setBusy(false)}
  }
  function form(e,edit) {
    e.preventDefault()
    const el=e.currentTarget
    const data=new FormData(el)
    run(async()=>{
      const fields={kind:data.get('kind'),source:data.get('source')}
      const file=data.get('image')
      if(file?.size) {
        fields.private_image_path=await uploadPrivateAsanaImage(await preparePrivateAsanaImage(file))
        fields.thumbnail=null
        fields.checksum=null
      }
      const table=supabase.from('pose_gallery')
      const result=await (edit?table.update(fields).eq('id',current.id):table.insert({...fields,asana_id:row.id})).select('id').single()
      if(!result.error){select(result.data.id);el.reset()}
      return result
    })
  }
  const editor=edit=><details key={edit?current.id:'new'}><summary className="cursor-pointer py-2 text-sm">{edit?'出典・種別の編集／差し替え':'画像を追加'}</summary>
    <form className="grid gap-2" onSubmit={e=>form(e,edit)}>
      <select className={button} name="kind" aria-label="画像種別" defaultValue={edit?current.kind:'reference'}>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
      <input className={button} aria-label="出典" name="source" maxLength={300} placeholder="出典" defaultValue={edit?current.source:''}/>
      <input className="w-full text-xs" type="file" accept="image/jpeg,image/webp,image/png" name="image" required={!edit}/>
      <button className={button}>保存</button>
    </form></details>
  return (
    <fieldset disabled={busy} className="no-print min-w-0 border-0 p-0">
      <div className="@container">
      <div className="flex items-center justify-start gap-x-0.5 whitespace-nowrap text-[11px] @[240px]:gap-x-1 @[240px]:text-xs">
        <span className="font-semibold text-slate-600">Practice</span>
        <div className="flex" role="group" aria-label="実践習得度">
          {[1,2,3].map(n=>(
            <button key={n} type="button" onClick={()=>rate(n)} aria-label={'星'+n+' '+levels[n]}
              aria-pressed={n===stars} className={'h-11 w-6 rounded-lg text-xl @[240px]:w-8 @[240px]:text-2xl '+(n<=stars?'text-amber-500':'text-slate-400')}>
              {n<=stars?'★':'☆'}
            </button>
          ))}
        </div>
        <span className="font-medium text-slate-700">{levels[stars]}</span>
        <button type="button" aria-label="実践習得度の説明" aria-expanded={help} onClick={()=>setHelp(!help)}
          className="h-10 w-6 text-base text-slate-500 @[240px]:w-8">ⓘ</button>
        {stars>0 && <button type="button" className="ml-auto hidden min-h-10 text-slate-500 underline @[330px]:block" onClick={()=>rate(0)}>星0に戻す</button>}
      </div>
      {help && <div className="mb-2 rounded-xl bg-sky-50 p-3 text-xs leading-6 text-slate-700">
        <p>星1　教材・辞書・画像を照合し、内容を確認した</p>
        <p>星2　辞書を見ずに一通り誘導できる</p>
        <p>星3　自信を持って実践・指導できる</p>
        {stars>0 && <button type="button" className="min-h-10 text-slate-600 underline @[330px]:hidden" onClick={()=>rate(0)}>星0に戻す</button>}
        {row.practice.updated_at && <p className="border-t border-sky-100 pt-1">
          初達成 {row.practice.first_at ? new Date(row.practice.first_at).toLocaleDateString('ja-JP') : '—'}
          <br/>最終更新 {new Date(row.practice.updated_at).toLocaleString('ja-JP')}
        </p>}
      </div>}
      </div>
      <div className="min-w-0 rounded-2xl border border-sky-100 bg-white px-3 py-1">
      {current && <>
        <button type="button" className="relative block h-[clamp(220px,30svh,280px)] w-full overflow-hidden rounded-xl bg-white"
          onClick={()=>{setZoomOpen(true);zoom.current.showModal()}} aria-label="画像を拡大">
          <AsanaImage key={current.id} asana={picture} alt={row.title}
            onLoad={current.kind==='original'?fitTransparent:undefined} className="h-full w-full object-contain"/>
          <span aria-hidden="true" className="absolute bottom-2 right-2 rounded-full bg-white/90 px-2 text-lg text-slate-600 shadow-sm">⤢</span>
        </button>
        <dialog ref={zoom} onClose={()=>{setActualSize(false);setZoomOpen(false)}} aria-label="拡大画像"
          className="fixed inset-0 m-auto h-[94dvh] max-h-none w-[96vw] max-w-none overflow-hidden rounded-2xl bg-white p-0 backdrop:bg-black/70">
          <div className="flex h-14 items-center justify-between px-3">
            <button type="button" className={button} onClick={()=>setActualSize(!actualSize)}>{actualSize?'全体表示':'原寸表示'}</button>
            <button type="button" className={button} onClick={()=>zoom.current.close()}>閉じる</button>
          </div>
          <div className="h-[calc(100%-3.5rem)] overflow-auto">
            {zoomOpen && <AsanaImage force asana={picture} alt={row.title} className={actualSize?'mx-auto h-auto w-auto max-w-none':'h-full w-full object-contain'}/>}
          </div>
        </dialog>
      </>}
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto py-1">
          {images.length>1 && images.map((item,n)=>(
            <button type="button" key={item.id} aria-pressed={current.id===item.id}
              className="min-h-9 shrink-0 whitespace-nowrap rounded-full px-2 text-xs text-slate-500 aria-pressed:bg-sky-50 aria-pressed:font-bold aria-pressed:text-sky-800"
              onClick={()=>select(item.id)}>
              {primary===item.id?'代表・':''}{kinds[item.kind]}{images.filter(x=>x.kind===item.kind).length>1?' '+(n+1):''}
            </button>
          ))}
        </div>
        <button type="button" aria-expanded={management} onClick={()=>setManagement(!management)}
          className="min-h-10 shrink-0 text-xs text-slate-600">画像管理 {management?'▲':'▾'}</button>
      </div>
      {management && <div className="space-y-2 border-t border-sky-100 py-2" key={current?.id || 'empty'}>
        {current && <>
          <p className="break-words text-xs text-slate-600">{kinds[current.kind]}　{current.source}</p>
          {current.id!==primary && <button type="button" className={button} onClick={()=>run(()=>supabase.rpc('pose_cover',{p_pose:row.id,p_image:extra?current.id:null}))}>代表画像にする</button>}
          {extra && editor(true)}
          {extra && <button type="button" className={button} onClick={()=>{
            if(confirm('この追加画像を辞書から削除しますか？')) run(()=>supabase.from('pose_gallery').delete().eq('id',current.id).select('id').single())
          }}>この画像を削除</button>}
        </>}
        {editor(false)}
      </div>}
      </div>
      <p role="status" className="text-xs text-slate-600">{message}</p>
    </fieldset>
  )
}
