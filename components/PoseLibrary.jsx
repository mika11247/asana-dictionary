'use client'
import { useState } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { kinds } from '@/lib/pose-library'
import { preparePrivateAsanaImage } from '@/lib/prepare-private-asana-image.mjs'
import { uploadPrivateAsanaImage } from '@/lib/asana-images'
import AsanaImage from './AsanaImage'

const levels=['未確認','内容確認済み','誘導可能','実践習得済み']
const button='rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 disabled:opacity-50'
export function Progress({rows,value,onChange}) {
  const counts=levels.map((_,n)=>rows.filter(r=>r.practice?.stars===n).length)
  return <section className="no-print my-4 rounded-2xl border border-sky-100 bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong>Practice ・ 全{rows.length}件</strong>
    <select aria-label="実践習得度で絞り込み" className={button} value={value} onChange={e=>onChange(e.target.value)}>
      <option value="">すべて</option>{levels.map((label,n)=><option value={n} key={n}>星{n}　{label}（{counts[n]}）</option>)}
    </select></div>
    <div className="my-3 grid grid-cols-4 gap-2">{counts.map((count,n)=><button key={n} aria-pressed={value===String(n)} className={'rounded-xl py-2 '+(value===String(n)?'bg-sky-100':'bg-slate-50')} onClick={()=>onChange(value===String(n)?'':String(n))}>星{n}<br/><b>{count}</b></button>)}</div>
    <small>確認済み {counts[1]+counts[2]+counts[3]}　誘導可能 {counts[2]+counts[3]}　習得済み {counts[3]}</small>
  </section>
}

export default function PoseLibrary({row,refresh}) {
  const [selection,select]=useState(null)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [zoom,setZoom]=useState(false)
  const legacy=row.private_image_path||row.image_url
  const images=[...(legacy?[{id:'legacy',kind:'material',source:'既存画像'}]:[]),...row.gallery]
  const current=images.find(i=>i.id===selection)||row.cover||images[0]
  const extra=current && current.id!=='legacy'
  const picture=extra?{private_image_path:current.private_image_path}: {...row,cover:null}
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
  return <fieldset disabled={busy} className="no-print min-w-0 space-y-3 rounded-2xl border border-sky-100 bg-white p-3">
    <b>Practice　{levels[row.practice.stars]}</b>
    <div className="flex flex-wrap gap-2">{levels.map((label,n)=><button type="button" key={n} title={label} aria-label={label} aria-pressed={row.practice.stars===n} className={button+' aria-pressed:bg-amber-100'} onClick={()=>run(()=>supabase.from('pose_practice').upsert({asana_id:row.id,stars:n},{onConflict:'user_id,asana_id'}).select('stars').single())}>{n===0?'星0':'★'.repeat(n)}</button>)}</div>
    <p className="text-xs text-slate-500">星1 教材・辞書・画像を照合済み ／ 星2 見ずに誘導できる ／ 星3 自信を持って実践・指導できる</p>
    {row.practice.updated_at&&<small>初達成 {row.practice.first_at?new Date(row.practice.first_at).toLocaleDateString('ja-JP'):'—'}　更新 {new Date(row.practice.updated_at).toLocaleDateString('ja-JP')}</small>}
    {current&&<>
      <button type="button" className="block w-full" onClick={()=>setZoom(true)} aria-label="画像を拡大"><AsanaImage asana={picture} alt={row.title} className="h-64 w-full object-contain"/></button>
      {zoom&&<div role="dialog" aria-label="拡大画像" className="fixed inset-0 z-[200] overflow-auto bg-white p-4"><button className={button+' sticky top-0'} onClick={()=>setZoom(false)}>閉じる</button><AsanaImage force asana={picture} alt={row.title} className="mx-auto h-auto max-h-[88dvh] max-w-full object-contain"/></div>}
      <div className="flex flex-wrap gap-2">{images.map((i,n)=><button type="button" key={i.id} className={button+' aria-pressed:bg-sky-100'} aria-pressed={current.id===i.id} onClick={()=>select(i.id)}>{i.is_primary||(!row.cover&&i.id==='legacy')?'代表・':''}{kinds[i.kind]} {n+1}</button>)}</div>
      <p className="break-words text-xs">{current.source}</p>
      <button className={button} onClick={()=>run(()=>supabase.rpc('pose_cover',{p_pose:row.id,p_image:extra?current.id:null}))}>代表画像にする</button>
      {extra&&editor(true)}
      {extra&&<button className={button} onClick={()=>{if(confirm('この追加画像を辞書から削除しますか？'))run(()=>supabase.from('pose_gallery').delete().eq('id',current.id).select('id').single())}}>この画像を削除</button>}
    </>}
    {editor(false)}
    <p role="status" className="text-xs">{message}</p>
  </fieldset>
}
