'use client'

import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabaseClient'

const labels = {
  asanas:'辞書', sequences:'シークエンス', sequence_items:'構成要素',
  sequence_folders:'フォルダ', referenced_images:'参照画像',
}
const errors = {
  401:'ログインし直してください。',
  409:'データが変わりました。もう一度内容を確認してください。',
  422:'所有者・参照先・画像パス・内部情報の確認に失敗しました。出力を中止しました。',
  429:'操作が続いています。1分ほど待ってからお試しください。',
}
const button = 'min-h-11 rounded-xl px-3 py-2 text-sm font-bold disabled:opacity-50'

async function request(owner, action, signal, details = false, images = false, revision, excluded) {
  const {data:{session}} = await supabase.auth.getSession()
  if (session?.user.id !== owner) throw new Error(errors[401])
  const headers = {Authorization:'Bearer ' + session.access_token}
  if (revision) {
    headers['X-Preview'] = revision
    headers['X-Rights-Confirmed'] = 'yes'
    if (images && action === 'zip') headers['X-Image-Rights-Confirmed'] = 'yes'
  }
  const params = new URLSearchParams({ action, details:details ? '1':'0', images:images ? '1':'0' })
  const body = revision && excluded?.size ? JSON.stringify([...excluded]) : undefined
  const res = await fetch('/api/personal-export?' + params, {method:'POST', headers, body, signal, cache:'no-store', redirect:'error'})
  if (!res.ok) throw new Error(errors[res.status] || '取得できませんでした。再度お試しください。')
  return res
}

async function inspect(blob, format) {
  if (format === 'json') return JSON.parse(await blob.text()).manifest
  const { unzipSync, strFromU8 } = await import('fflate')
  const files = new Set()
  const entries = unzipSync(new Uint8Array(await blob.arrayBuffer()), {filter:entry => {
    files.add(entry.name)
    return entry.name === 'manifest.json'
  }})
  const manifest = JSON.parse(strFromU8(entries['manifest.json']))
  if (files.size !== 9 + manifest.image_counts.included) throw new Error('ZIPのファイル数が一致しません。')
  return manifest
}

function PreviewList({table, label, rows, excluded, toggle}) {
  const [open, setOpen] = useState(false)
  const image = table === 'images'
  return (
    <details onToggle={e => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer text-sky-800">{label}（{rows.length}件）</summary>
      {open && <div className="mt-2 max-h-80 divide-y overflow-auto rounded-xl bg-gray-50 p-2 text-xs">
        {rows.map(row => {
          const id = image ? (row.image_id || row.asana_id) : row.id
          const key = table + ':' + id
          const eligible = image ? row.status === 'metadata_only' : !row.exclusion
          return <div key={key} className="py-2">
            {eligible && <label className="flex min-h-11 items-center gap-2 font-medium">
              <input type="checkbox" checked={excluded.has(key)} onChange={() => toggle(key)} />
              ID {id} の{image ? '画像' : '文章'}を除外
            </label>}
            <pre className="whitespace-pre-wrap break-all">{JSON.stringify(row,null,2)}</pre>
          </div>
        })}
      </div>}
    </details>
  )
}

export default function PersonalExport({owner}) {
  const [counts, setCounts] = useState(null)
  const [size, setSize] = useState(null)
  const [details, setDetails] = useState(false)
  const [images, setImages] = useState(false)
  const [verified, setVerified] = useState(false)
  const [preview, setPreview] = useState(null)
  const [excluded, setExcluded] = useState(new Set())
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const controller = useRef(null)

  useEffect(() => {
    const task = new AbortController()
    controller.current = task
    const { data:{ subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || (session && session.user.id !== owner)) {
        task.abort()
        setPreview(null)
        setCounts(null)
        setSize(null)
        setMessage(errors[401])
      }
    })
    request(owner,'summary',task.signal).then(res => res.json()).then(value => {
      if (!task.signal.aborted) setCounts(value)
    }).catch(error => { if (!task.signal.aborted) setMessage(error.message) })
    return () => { task.abort(); subscription.unsubscribe() }
  }, [owner])

  function toggle(key) {
    const next = new Set(excluded)
    if (!next.delete(key)) next.add(key)
    setExcluded(next)
    setVerified(false)
    setImages(false)
    setMessage('')
  }

  async function run(action) {
    const signal = controller.current.signal
    setBusy(action)
    setMessage('')
    try {
      const res = await request(owner, action, signal, details, images, verified ? preview?.revision : null, excluded)
      if (action === 'size') {
        setSize(await res.json())
      } else if (action === 'preview') {
        const next = await res.json()
        signal.throwIfAborted()
        setCounts(next.counts)
        setPreview(next)
        setExcluded(new Set())
        setVerified(false)
        setImages(false)
      } else {
        const blob = await res.blob()
        const manifest = await inspect(blob, action)
        signal.throwIfAborted()
        const link = document.createElement('a')
        link.href = URL.createObjectURL(blob)
        link.download = 'asana-dictionary-' + manifest.exported_at.replace(/\D/g,'').slice(0,14) + '.' + action
        document.body.append(link)
        link.click()
        link.remove()
        setTimeout(() => URL.revokeObjectURL(link.href), 60000)
        const stats = manifest.image_counts
        setMessage((stats.failed ? '一部失敗（画像 ' + stats.failed + '件）。' : '') +
          'ダウンロードを開始しました。画像収録 ' + stats.included + '件、除外 ' + stats.excluded +
          '件。文章を除外した行 ' + manifest.counts.redacted_rows + '件。')
      }
    } catch (error) {
      if (signal.aborted) return
      if (error.message === errors[409] || error.message === errors[401]) setPreview(null)
      setMessage(Object.values(errors).includes(error.message) ? error.message : '処理に失敗しました。時間をおいて再度お試しください。')
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="min-w-0 space-y-4 rounded-3xl bg-white p-5 text-sm text-gray-700 shadow-sm ring-1 ring-sky-100">
      <h2 className="font-bold text-sky-700">データ管理</h2>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {Object.entries(labels).map(([key,label]) => (
          <div className="rounded-xl bg-sky-50 p-3" key={key}>
            <dt className="text-xs">{label}</dt>
            <dd className="mt-1 font-bold text-sky-800">{counts?.[key] ?? '—'} {key === 'referenced_images' ? '枚':'件'}</dd>
          </div>
        ))}
        <div className="rounded-xl bg-sky-50 p-3">
          <dt className="text-xs">画像容量</dt>
          <dd className="font-bold text-sky-800">
            {counts?.referenced_images === 0 ? '0 B' : size && !size.failed ?
              <span className="break-all">{size.bytes.toLocaleString()} B</span> :
              <button type="button" className="min-h-11 underline" disabled={!!busy || !counts} onClick={() => run('size')}>
                {size?.failed ? size.failed + '枚未取得・再確認':'容量を確認'}
              </button>}
          </dd>
        </div>
      </dl>
      <p className="text-xs leading-relaxed">自分の辞書とシークエンスには、追加済みのプリセットも含まれます。共通原本やCRMは対象外です。第三者の素材は利用条件を確認してください。</p>
      <fieldset disabled={!!busy} className="min-w-0 space-y-3">
        <label className="flex items-start gap-2">
          <input className="mt-1" type="checkbox" checked={details} onChange={e => { setDetails(e.target.checked); setPreview(null); setVerified(false) }} />
          メモ・誘導・効果・注意事項・対象部位・器具設定・見出しなどの自由記述を含める
        </label>
        <p className="rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
          名称・別名・フォルダ名は残ります。外部AIに渡す前に、顧客名や健康情報、転載できない内容がないか確認してください。保存したファイルは暗号化されません。
        </p>
        <button type="button" className={button + ' w-full bg-sky-50 text-sky-800'} onClick={() => run('preview')}>出力内容を確認</button>
        {preview && <>
          <p className="text-xs leading-relaxed">権限が不明な文章・画像は各一覧で除外してください（選択中 {excluded.size} 件）。文章と画像、シークエンス本体と各構成要素は別々に選びます。ID・分類・順番は残り、同じ画像の参照はまとめて除外されます。再プレビューで選択はリセットされます。</p>
          {Object.entries({...labels,images:'画像の対応表'}).filter(([key]) => key !== 'referenced_images').map(([key,label]) => (
            <PreviewList key={key} table={key} label={label} rows={preview.data[key]} excluded={excluded} toggle={toggle} />
          ))}
          <label className="flex items-start gap-2">
            <input className="mt-1" type="checkbox" checked={verified} onChange={e => setVerified(e.target.checked)} />
            プリセット由来の文章を含め、除外後の出力内容すべての複製・外部出力権限と個人情報を確認しました
          </label>
          <label className="flex items-start gap-2">
            <input className="mt-1" type="checkbox" checked={images} onChange={e => setImages(e.target.checked)} />
            ZIPに画像を含める（除外後のプリセット由来の画像を含む全画像の複製・外部出力権限を確認済み）
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" disabled={!verified} className={button + ' bg-sky-600 text-white'} onClick={() => run('zip')}>ZIPをダウンロード</button>
            <button type="button" disabled={!verified} className={button + ' border border-sky-200 text-sky-800'} onClick={() => run('json')}>JSON（画像なし）</button>
          </div>
        </>}
      </fieldset>
      <p role="status" className="text-xs font-medium text-sky-900">{busy ? '処理中です。画面を閉じずにお待ちください。' : message}</p>
    </section>
  )
}
