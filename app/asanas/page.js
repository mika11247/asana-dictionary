'use client'

import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/AuthProvider'
import { supabase } from '@/lib/supabaseClient'
import { waitForAsanaPrintImages } from '@/lib/asana-images'
import PoseLibrary, {PracticeFilter} from '@/components/PoseLibrary'
import {withLibrary} from '@/lib/pose-library'
import AsanaImage from '@/components/AsanaImage'
import NativePrintHelpDialog, {
  isIosStandalone,
} from '@/components/NativePrintHelpDialog'

import {
  ASANA_TYPES,
  TYPE_LABELS,
  TYPE_STYLES,
  CHAKRA_STYLES,
  CHAKRAS,
  CHAKRA_DOT_COLORS,
  CHAKRA_LABELS,
} from '@/lib/categories'

import { PILATES_APPARATUS_LABELS } from '@/lib/categories'

function formatApparatus(apparatus) {
  if (!apparatus?.length) return ''

  return apparatus
    .map((item) => PILATES_APPARATUS_LABELS[item] || item)
    .join('・')
}

export default function AsanaListPage() {
  const { user } = useAuth()
  const router = useRouter()

  const [asanas, setAsanas] = useState([])
  const [openId, setOpenId] = useState(null)
  const [searchText, setSearchText] = useState('')
const [selectedChakras, setSelectedChakras] = useState([])
const [selectedTypes, setSelectedTypes] = useState([])

  const [openCategories, setOpenCategories] = useState(
    ASANA_TYPES.reduce((acc, type) => {
      acc[type] = true
      return acc
    }, { 未分類: true })
  )

  const [viewMode, setViewMode] = useState('card')

  const [filterOpen, setFilterOpen] = useState(false)
  const [rating,setRating]=useState('')
  const [favoritesOnly, setFavoritesOnly] = useState(false)

  const [printingAsanaId, setPrintingAsanaId] = useState(null)
  const [printHelpOpen, setPrintHelpOpen] = useState(false)
  const afterPrintHandlerRef = useRef(null)

  const [selectedMainCategories, setSelectedMainCategories] = useState([])

  function requireLogin(feature = 'この機能') {
    const ok = window.confirm(
      `🔒 ${feature}は無料登録後に利用できます✨\n\n無料登録すると、自分の辞書を作成・編集・保存できます。\n\n無料登録しますか？`
    )

    if (ok) {
      router.push('/login?mode=signup')
    }
  }

  useEffect(() => {
    fetchAsanas()
  }, [user])

  useEffect(() => {
    return () => {
      if (afterPrintHandlerRef.current) {
        window.removeEventListener('afterprint', afterPrintHandlerRef.current)
      }
    }
  }, [])

  function removeAfterPrintHandler() {
    if (!afterPrintHandlerRef.current) return

    window.removeEventListener('afterprint', afterPrintHandlerRef.current)
    afterPrintHandlerRef.current = null
  }

  async function handleAsanaPrint(asanaId) {
    if (isIosStandalone()) {
      setPrintHelpOpen(true)
      return
    }

    removeAfterPrintHandler()
    flushSync(() => setPrintingAsanaId(asanaId))

    const handleAfterPrint = () => {
      removeAfterPrintHandler()
      setPrintingAsanaId(null)
    }

    afterPrintHandlerRef.current = handleAfterPrint
    window.addEventListener('afterprint', handleAfterPrint, { once: true })

    const printRoot = document.querySelector('[data-asana-print-content]')

    try {
      if (!(await waitForAsanaPrintImages(printRoot))) {
        handleAfterPrint()
        alert('画像を読み込めませんでした。時間をおいて再度お試しください。')
        return
      }
      window.print()
    } catch (error) {
      console.error('印刷画面を開けませんでした。', error)
      removeAfterPrintHandler()
      setPrintingAsanaId(null)
      window.alert('印刷画面を開けませんでした。ブラウザで開き直してお試しください。')
    }
  }

 async function fetchAsanas() {
  let query

  if (user) {
    // ログイン中 → 自分の辞書
    query = supabase
      .from('asanas')
      .select('*')
      .eq('user_id', user.id)
      .order('yomi', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
  } else {
    // ゲスト → 新規登録時の初期辞書
    query = supabase
      .from('initial_asanas')
      .select('*')
      .order('created_at', { ascending: true })
  }

  const { data, error } = await query

  if (error) {
    console.error('辞書取得エラー:', error)
    return
  }

  setAsanas(await withLibrary(data || [],user?.id))
}

  async function handleDelete(id) {
    if (!user) {
      requireLogin('削除')
      return
    }

    const ok = window.confirm('このアーサナを削除しますか？')
    if (!ok) return

    const { error } = await supabase.from('asanas').delete().eq('id', id)

    if (error) {
      alert(`削除エラー: ${error.message}`)
      return
    }

    alert('削除しました')
    fetchAsanas()
  }

  async function toggleFavorite(asana) {
    if (!user) {
      requireLogin('お気に入り')
      return
    }

    const { error } = await supabase
      .from('asanas')
      .update({
        favorite: !asana.favorite,
      })
      .eq('id', asana.id)

    if (error) {
      alert('お気に入り更新エラー')
      return
    }

    fetchAsanas()
  }

  function toggleMainCategoryFilter(category) {
  setSelectedMainCategories((prev) =>
    prev.includes(category)
      ? prev.filter((item) => item !== category)
      : [...prev, category]
  )
}

  function toggleTypeFilter(type) {
  setSelectedTypes((prev) =>
    prev.includes(type)
      ? prev.filter((item) => item !== type)
      : [...prev, type]
  )
}

function toggleChakraFilter(chakra) {
  setSelectedChakras((prev) =>
    prev.includes(chakra)
      ? prev.filter((item) => item !== chakra)
      : [...prev, chakra]
  )
}

function clearChakraFilter() {
  setSelectedChakras([])
  setSelectedTypes([])
  setSelectedMainCategories([])
  setRating('')
  setFavoritesOnly(false)
}

const isFilteringByType = selectedTypes.length > 0

  const filteredAsanas = asanas.filter((asana) => {
    if (rating && asana.practice && asana.practice.stars!==Number(rating)) return false
  const keyword = searchText.trim().toLowerCase()

  const matchesSearch =
  keyword === '' ||
  asana.title?.toLowerCase().includes(keyword) ||
  asana.yomi?.toLowerCase().includes(keyword) ||
  asana.alias?.toLowerCase().includes(keyword) ||
  asana.sanskrit?.toLowerCase().includes(keyword) ||
  asana.howto?.toLowerCase().includes(keyword) ||
  asana.effect?.toLowerCase().includes(keyword) ||
  asana.caution?.toLowerCase().includes(keyword) ||
  asana.variation?.toLowerCase().includes(keyword) ||
  asana.adjustment?.toLowerCase().includes(keyword) ||
  asana.note?.toLowerCase().includes(keyword) ||
  asana.strength?.toLowerCase().includes(keyword) ||
  asana.flexibility?.toLowerCase().includes(keyword) ||
  asana.modification?.toLowerCase().includes(keyword) ||

  // Pilates / Machine Pilates
  asana.target?.toLowerCase().includes(keyword) ||
  asana.equipment?.toLowerCase().includes(keyword) ||
  asana.spring_setting?.toLowerCase().includes(keyword) ||
  asana.apparatus?.some((item) => {
    const value = item?.toLowerCase() || ''
    const label =
      PILATES_APPARATUS_LABELS[item]?.toLowerCase() || ''

    return value.includes(keyword) || label.includes(keyword)
  }) ||

  asana.types?.some((type) => {
  const value = type?.toLowerCase() || ''
  const ja = TYPE_LABELS[type]?.ja?.toLowerCase() || ''
  const en = TYPE_LABELS[type]?.en?.toLowerCase() || ''

  return (
    value.includes(keyword) ||
    ja.includes(keyword) ||
    en.includes(keyword)
  )
}) ||

  asana.chakras?.some((chakra) => {
  const value = chakra?.toLowerCase() || ''
  const label = CHAKRA_LABELS[chakra]?.toLowerCase() || ''

  return value.includes(keyword) || label.includes(keyword)
})

  const matchesType =
    selectedTypes.length === 0 ||
    selectedTypes.some((type) => asana.types?.includes(type))

  const matchesMainCategory =
  selectedMainCategories.length === 0 ||
  selectedMainCategories.some((category) => {
    if (category === 'yoga') {
      return (
        asana.main_category !== 'pilates' &&
        asana.main_category !== 'training' &&
        !asana.types?.includes('Pilates') &&
        !asana.types?.includes('Training')
      )
    }

    if (category === 'pilates') {
      return (
        asana.main_category === 'pilates' ||
        asana.types?.includes('Pilates')
      )
    }

    if (category === 'training') {
      return (
        asana.main_category === 'training' ||
        asana.types?.includes('Training')
      )
    }

    return false
  })

  const matchesChakra =
    selectedChakras.length === 0 ||
    selectedChakras.some((chakra) => asana.chakras?.includes(chakra))

  const matchesFavorite = !favoritesOnly || asana.favorite

  return matchesSearch && matchesType && matchesMainCategory && matchesChakra && matchesFavorite
})

  const groupedAsanas = isFilteringByType
  ? filteredAsanas.reduce((groups, asana) => {
      const types = asana.types?.length
        ? asana.types
        : ['未分類']

      types.forEach((type) => {
        if (!groups[type]) groups[type] = []
        groups[type].push(asana)
      })

      return groups
    }, {})
  : {
      アーサナ: filteredAsanas.filter(
  (a) =>
    a.main_category !== 'pilates' &&
    a.main_category !== 'training' &&
    !a.types?.includes('Pilates') &&
    !a.types?.includes('Training')
),

      ピラティス: filteredAsanas.filter(
  (a) =>
    a.main_category === 'pilates' ||
    a.types?.includes('Pilates')
),

      種目: filteredAsanas.filter(
  (a) =>
    a.main_category === 'training' ||
    a.types?.includes('Training')
),
    }

  const categoryOrder = isFilteringByType
  ? [...new Set([...ASANA_TYPES,...selectedTypes,'未分類'])]
  : ['アーサナ', 'ピラティス', '種目']

  function getCategoryStyle(category) {
  switch (category) {
    case 'アーサナ':
      return 'border-sky-200 bg-sky-50 text-sky-700'

    case 'ピラティス':
      return 'border-amber-200 bg-amber-50 text-amber-700'

    case '種目':
      return 'border-pink-200 bg-pink-50 text-pink-700'

    default:
      return TYPE_STYLES[category] || TYPE_STYLES['未分類']
  }
}

const printingAsana = asanas.find((asana) => asana.id === printingAsanaId)

  return (
    <main className="min-h-screen bg-gradient-to-b from-sky-50 via-white to-violet-50 p-6">
      <div className="mx-auto max-w-4xl">
      <div className="no-print mb-6 rounded-3xl border border-sky-100 bg-white/90 p-6 shadow-sm backdrop-blur">
  <div className="flex items-center justify-between gap-4">
    <div>
      {/* 通常表示 */}
      <div className="screen-only">
        <p className="mb-2 text-sm font-medium text-sky-500">
          Asana List
        </p>

        <h1 className="text-3xl font-bold leading-tight text-gray-800">
          🪷 一覧
        </h1>

        <p className="mt-1 text-sm leading-relaxed text-gray-500">
          名前・別名・分類・部位などから探せます
        </p>
      </div>

    </div>

    {user ? (
      <Link
        href="/asana-create"
        className="no-print shrink-0 rounded-full bg-gradient-to-r from-sky-500 to-violet-500 px-5 py-3 text-center text-sm font-bold leading-tight text-white shadow-sm"
      >
        ＋ 登録
      </Link>
    ) : (
      <Link
  href="/asana-create"
  className="no-print shrink-0 rounded-full bg-gradient-to-r from-sky-500 to-violet-500 px-5 py-3 text-center text-sm font-bold leading-tight text-white shadow-sm"
>
  ＋ 登録
</Link>
    )}
  </div>
</div>

        {!user && (
          <div className="no-print mb-6 rounded-3xl border border-violet-100 bg-gradient-to-r from-sky-50 to-violet-50 p-4 shadow-sm">
            <p className="text-sm font-bold text-violet-700">👀 ゲスト体験中</p>
            <p className="mt-1 text-xs leading-6 text-gray-600">
              新規登録後に入る初期辞書を体験しています。検索・絞り込み・詳細表示はそのまま使えます。
              追加・編集・お気に入り・削除・PDF出力には無料登録が必要です。
            </p>
          </div>
        )}

        <section className="no-print mb-6 rounded-3xl border border-white/70 bg-white/90 p-5 shadow-sm backdrop-blur">
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="名前・別名・分類・部位などで検索"
            className="w-full rounded-2xl border border-gray-200 bg-white px-4 py-3 text-base text-gray-800 shadow-sm outline-none transition focus:border-sky-300 focus:ring-2 focus:ring-sky-100"
          />

<div className="mt-4">
  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">
    表示モード
  </p>

  <div className="flex gap-2">
    {[
      ['card', '詳細'],
      ['compact', '管理'],
      ['minimal', '検索'],
    ].map(([value, label]) => (
      <button
        key={value}
        type="button"
        onClick={() => setViewMode(value)}
        className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
          viewMode === value
            ? 'bg-gray-800 text-white'
            : 'border border-gray-200 bg-white text-gray-600'
        }`}
      >
        {label}
      </button>
    ))}
  </div>
</div>

          <div className="mt-4 flex items-center justify-between">
            <p className="text-sm text-gray-500">
              {filteredAsanas.length}件
              {user && asanas[0]?.practice && (
                <span className="ml-3 text-xs text-slate-500">
                  確認済み {asanas.filter(a => a.practice.stars > 0).length}／{asanas.length}
                </span>
              )}
            </p>

            {(
  selectedChakras.length > 0 ||
  selectedTypes.length > 0 ||
  selectedMainCategories.length > 0 ||
  favoritesOnly || rating
) && (
              <button
                type="button"
                onClick={clearChakraFilter}
                className="text-xs font-medium text-gray-400 underline"
              >
                フィルター解除
              </button>
            )}
          </div>

          <div className="mt-4 rounded-2xl border border-gray-100 bg-gray-50/70 p-3">
  <button
    type="button"
    onClick={() => setFilterOpen(!filterOpen)}
    className="flex w-full items-center justify-between text-left"
  >
    <span className="text-sm font-bold text-gray-600">
      絞り込み
      {rating && <span className="ml-2 text-xs text-sky-700">星{rating}</span>}
      {selectedChakras.length > 0 && (
        <span className="ml-2 rounded-full bg-gray-800 px-2 py-0.5 text-[10px] text-white">
          {selectedChakras.length}
        </span>
      )}
    </span>

    <span className="text-xs text-gray-400">
      {filterOpen ? '▲' : '▼'}
    </span>
  </button>

  {filterOpen && (
  <div className="mt-3 space-y-4">
    {user && asanas[0]?.practice && <PracticeFilter value={rating} onChange={setRating} />}
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={clearChakraFilter}
        className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
          selectedChakras.length === 0 &&
selectedTypes.length === 0 &&
selectedMainCategories.length === 0 &&
!favoritesOnly && !rating
            ? 'border-gray-800 bg-gray-800 text-white'
            : 'border-gray-200 bg-white text-gray-600'
        }`}
      >
        ALL（解除）
      </button>

      <button
        type="button"
        onClick={() => {
          if (!user) {
            requireLogin('お気に入り絞り込み')
            return
          }
          setFavoritesOnly(!favoritesOnly)
        }}
        className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
          favoritesOnly
            ? 'border-yellow-400 bg-yellow-400 text-white'
            : 'border-gray-200 bg-white text-gray-600'
        }`}
      >
        ⭐ お気に入り
      </button>
    </div>

    <div>
  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">
    カテゴリ
  </p>

  <div className="flex flex-wrap gap-2">
    {[
      ['yoga', '☀️ ヨガ'],
      ['pilates', '🧘 ピラティス'],
      ['training', '🏋️ トレーニング'],
    ].map(([value, label]) => {
      const isSelected = selectedMainCategories.includes(value)

      return (
        <button
          key={value}
          type="button"
          onClick={() => toggleMainCategoryFilter(value)}
          className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
            isSelected
              ? 'border-gray-800 bg-gray-800 text-white'
              : 'border-gray-200 bg-white text-gray-600'
          }`}
        >
          {label}
        </button>
      )
    })}
  </div>
</div>

    <div>
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">
        分類/タグ
      </p>

      <div className="flex flex-wrap gap-2">
        {[...new Set([...ASANA_TYPES,...asanas.flatMap(a=>a.types||[])])].map((type) => {
          const isSelected = selectedTypes.includes(type)

          return (
            <button
              key={type}
              type="button"
              onClick={() => toggleTypeFilter(type)}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                isSelected
                  ? TYPE_STYLES[type]
                  : 'border-gray-200 bg-white text-gray-600'
              }`}
            >
              {TYPE_LABELS[type]?.ja || type}
            </button>
          )
        })}
      </div>
    </div>

    <div>
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">
        チャクラ
      </p>

      <div className="flex flex-wrap gap-2">
        {CHAKRAS.map((chakra) => {
          const isSelected = selectedChakras.includes(chakra)

          return (
            <button
              key={chakra}
              type="button"
              onClick={() => toggleChakraFilter(chakra)}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                isSelected
                  ? CHAKRA_STYLES[chakra]
                  : 'border-gray-200 bg-white text-gray-600'
              }`}
            >
              {CHAKRA_LABELS[chakra] || chakra}
            </button>
          )
        })}
      </div>
    </div>
  </div>
)}
</div>
        </section>

{printingAsana && (
  <div className="print-only" data-asana-print-content>
    <div className="print-card rounded-3xl border border-gray-200 bg-white p-6">
      <div className="mb-6 rounded-2xl border border-gray-200 p-5">
        <p className="mb-2 text-sm font-medium text-gray-400">
          Asana Dictionary by M.glitter
        </p>

        <h1 className="text-3xl font-bold text-gray-800">
          🪷 {printingAsana.title}
        </h1>

        <p className="mt-2 text-sm text-gray-500">
          {printingAsana.sanskrit || '名前未登録'}
        </p>
      </div>

{(printingAsana.cover || printingAsana.image_url || printingAsana.private_image_path) && (
  <div className="mb-6 rounded-2xl bg-gray-50 p-4">
    <AsanaImage
      asana={printingAsana}
      force
      alt={printingAsana.title}
      className="mx-auto max-h-72 w-full object-contain"
    />
  </div>
)}
      <div className="mb-6 flex flex-wrap gap-2">
        {printingAsana.types?.map((type) => (
          <span
            key={type}
            className="rounded-full border border-green-200 bg-green-50 px-3 py-1 text-xs text-green-700"
          >
            {TYPE_LABELS[type]?.ja || type}
          </span>
        ))}

        {printingAsana.chakras?.map((chakra) => (
          <span
            key={chakra}
            className="rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs text-red-500"
          >
            {chakra}
          </span>
        ))}
      </div>

      <div className="print-grid grid gap-4 md:grid-cols-2">

  {printingAsana.main_category === 'pilates' && (
    <>
      <Info
        label="🎯 ターゲット部位"
        value={printingAsana.target}
      />

      <Info
        label="⚙️ マシン"
        value={formatApparatus(printingAsana.apparatus)}
      />

      <Info
        label="🧰 使用器具・パーツ"
        value={printingAsana.equipment}
      />

      <Info
        label="🟡 スプリング設定"
        value={printingAsana.spring_setting}
      />
    </>
  )}

  <Info label="誘導" value={printingAsana.howto} />
  <Info label="アジャスト" value={printingAsana.adjustment} />
  <Info label="効果効能" value={printingAsana.effect} />
  <Info label="注意" value={printingAsana.caution} />
  <Info label="バリエーション" value={printingAsana.variation} />
  <Info label="筋力" value={printingAsana.strength} />
  <Info label="柔軟性" value={printingAsana.flexibility} />
  <Info label="軽減法" value={printingAsana.modification} />
  <Info label="メモ" value={printingAsana.note} />

</div>
    </div>
  </div>
)}

        <div className="no-print space-y-6">
          {categoryOrder
            .filter((category) => groupedAsanas[category])
            .map((category) => (
              <section
                key={category}
                className="rounded-3xl border border-white/70 bg-white/80 p-4 shadow-sm backdrop-blur"
              >
                <button
                  type="button"
                  onClick={() =>
                    setOpenCategories((prev) => ({
                      ...prev,
                      [category]: !prev[category],
                    }))
                  }
                  className={`no-print flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition hover:scale-[1.01] ${
                    getCategoryStyle(category)
                  }`}
                >
                  <span>
                    <span className="block text-lg font-bold">
                      {TYPE_LABELS[category]?.ja || category}
                    </span>
                    <span className="block text-xs font-normal opacity-70">
                      {TYPE_LABELS[category]?.en || category} /{' '}
                      {groupedAsanas[category].length}件
                    </span>
                  </span>

                  <span className="text-lg text-gray-400">
  {openCategories[category] ? '▼' : '▶'}
</span>
                </button>

                {openCategories[category] && (
                  <div className="mt-4 space-y-3">
                    {groupedAsanas[category].map((asana) => {
                      const isOpen = openId === asana.id

                      if (viewMode === 'minimal') {
                        return (
                          <div
                            key={`${category}-${asana.id}`}
                            onClick={() => setOpenId(isOpen ? null : asana.id)}
                            className={`rounded-2xl border border-gray-100 bg-white px-4 py-3 shadow-sm transition active:scale-[0.99] ${
                              printingAsanaId && printingAsanaId !== asana.id ? 'print-hide' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3">
                              
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      toggleFavorite(asana)
                                    }}
                                    className="no-print shrink-0 text-sm"
                                  >
                                    {asana.favorite ? '⭐' : '☆'}
                                  </button>
                      
                                  <div className="min-w-0 flex-1">
                                    <h3 className="truncate text-sm font-bold text-gray-800">
                                      {asana.title} {asana.practice && <span className="text-xs text-amber-700" aria-label={`実践習得度 星${asana.practice.stars}`}>{ "★".repeat(asana.practice.stars)+"☆".repeat(3-asana.practice.stars)}</span>}
                                    </h3>
                      
                                    <p className="truncate text-[11px] text-gray-500">
                                      {asana.sanskrit || 'サンスクリット名なし'}
                                    </p>
                                  </div>
                                </div>
                              </div>
                      
                              <div className="flex shrink-0 items-center gap-1">
                                {asana.chakras?.slice(0, 3).map((chakra) => (
                                  <span
                                    key={chakra}
                                    className={`h-2.5 w-2.5 rounded-full ${
                                      CHAKRA_DOT_COLORS[chakra] || 'bg-gray-300'
                                    }`}
                                  />
                                ))}
                              </div>
                            </div>
                      
                            {isOpen && (
                              <div className="mt-3 border-t border-gray-100 pt-3">
                                <div className="flex justify-end gap-2">
  {user ? (
    <Link
      href={`/asanas/${asana.id}/edit`}
      onClick={(e) => e.stopPropagation()}
      className="rounded-full border border-yellow-200 bg-white px-2.5 py-1 text-sm text-yellow-600 transition hover:bg-yellow-50"
    >
      ✏️
    </Link>
  ) : (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        requireLogin('編集')
      }}
      className="rounded-full border border-yellow-200 bg-white px-2.5 py-1 text-sm text-yellow-600 transition hover:bg-yellow-50"
    >
      ✏️
    </button>
  )}

  <button
    type="button"
    onClick={(e) => {
      e.stopPropagation()
      handleDelete(asana.id)
    }}
    className="rounded-full border border-red-100 bg-white px-2.5 py-1 text-sm text-red-500 transition hover:bg-red-50"
  >
    🗑️
  </button>
</div>
                              </div>
                            )}
                          </div>
                        )
                      }

                      if (viewMode === 'compact') {
                        return (
                            <div
                              key={`${category}-${asana.id}`}
                              onClick={() => setOpenId(isOpen ? null : asana.id)}
                              className={`rounded-2xl border border-gray-100 bg-white px-4 py-3 shadow-sm transition active:scale-[0.99] ${
                                printingAsanaId && printingAsanaId !== asana.id ? 'print-hide' : ''
                              }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              
                              <div className="min-w-0 flex-1">
                                <div className="flex items-start gap-2">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      toggleFavorite(asana)
                                    }}
                                    className="mt-0.5 shrink-0 text-base"
                                  >
                                    {asana.favorite ? '⭐' : '☆'}
                                  </button>
                      
                                  <div className="min-w-0 flex-1">
                                    <h3 className="truncate text-sm font-bold text-gray-800">
                                      {asana.title} {asana.practice && <span className="text-xs text-amber-700" aria-label={`実践習得度 星${asana.practice.stars}`}>{ "★".repeat(asana.practice.stars)+"☆".repeat(3-asana.practice.stars)}</span>}
                                    </h3>
                      
                                    <p className="truncate text-xs text-gray-500">
                                      {asana.sanskrit || 'サンスクリット名なし'}
                                    </p>
                      
                                    <div className="mt-2 flex flex-wrap items-center gap-1">
                                      {asana.chakras?.map((chakra) => (
                                        <span
                                          key={chakra}
                                          className={`h-2.5 w-2.5 rounded-full ${
                                            CHAKRA_DOT_COLORS[chakra] || 'bg-gray-300'
                                          }`}
                                        />
                                      ))}
                      
                                      {asana.types?.slice(0, 2).map((type) => (
                                        <span
                                          key={type}
                                          className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] text-gray-600"
                                        >
                                          {TYPE_LABELS[type]?.ja || type}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              </div>
                      
                              <div className="flex shrink-0 items-center gap-1">
  {user ? (
    <Link
      href={`/asanas/${asana.id}/edit`}
      onClick={(e) => e.stopPropagation()}
      className="rounded-full border border-yellow-200 bg-white px-2.5 py-1 text-sm text-yellow-600 transition hover:bg-yellow-50"
    >
      ✏️
    </Link>
  ) : (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        requireLogin('編集')
      }}
      className="rounded-full border border-yellow-200 bg-white px-2.5 py-1 text-sm text-yellow-600 transition hover:bg-yellow-50"
    >
      ✏️
    </button>
  )}

  <button
    type="button"
    onClick={(e) => {
      e.stopPropagation()
      handleDelete(asana.id)
    }}
    className="rounded-full border border-red-100 bg-white px-2.5 py-1 text-sm text-red-500 transition hover:bg-red-50"
  >
    🗑️
  </button>

  
</div>
                            </div>
                      
                            {isOpen && (
                              <div className="mt-3 border-t border-gray-100 pt-3">
                                <div className="flex justify-end gap-2">
  {user ? (
    <Link
      href={`/asanas/${asana.id}/edit`}
      onClick={(e) => e.stopPropagation()}
      className="rounded-full border border-yellow-200 bg-white px-2.5 py-1 text-sm text-yellow-600 transition hover:bg-yellow-50"
    >
      ✏️
    </Link>
  ) : (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        requireLogin('編集')
      }}
      className="rounded-full border border-yellow-200 bg-white px-2.5 py-1 text-sm text-yellow-600 transition hover:bg-yellow-50"
    >
      ✏️
    </button>
  )}

  <button
    type="button"
    onClick={(e) => {
      e.stopPropagation()
      handleDelete(asana.id)
    }}
    className="rounded-full border border-red-100 bg-white px-2.5 py-1 text-sm text-red-500 transition hover:bg-red-50"
  >
    🗑️
  </button>
</div>
                      
                                <div className="mt-3 space-y-2">
                                  <Info label="効果" value={asana.effect} />
                                  <Info label="注意" value={asana.caution} />
                                  <Info label="メモ" value={asana.note} />
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      }

                      return (
                        <div
                          key={`${category}-${asana.id}`}
                          className={`overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm transition hover:shadow-md ${
                            printingAsanaId && printingAsanaId !== asana.id ? 'print-hide' : ''
                          }`}
                        >
                          <div
  role="button"
  tabIndex={0}
  onClick={() => setOpenId(isOpen ? null : asana.id)}
  onKeyDown={(e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      setOpenId(isOpen ? null : asana.id)
    }
  }}
  className="no-print flex w-full cursor-pointer items-center justify-between gap-3 p-3 text-left sm:p-4"
>
  <div className="flex min-w-0 flex-1 items-start gap-3">
    
    {(asana.cover || asana.image_url || asana.private_image_path) ? (
      <AsanaImage
        asana={asana}
        alt={asana.title}
        className="h-16 w-16 shrink-0 rounded-2xl bg-gray-50 object-contain p-1.5 shadow-sm sm:h-20 sm:w-20 sm:p-2"
      />
    ) : (
      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gray-100 text-[10px] text-gray-400 sm:h-20 sm:w-20">
        no image
      </div>
    )}

    <div className="min-w-0 flex-1">
      
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            toggleFavorite(asana)
          }}
          className="mt-0.5 shrink-0 text-lg leading-none transition hover:scale-110 sm:text-xl"
        >
          {asana.favorite ? '⭐' : '☆'}
        </button>

        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 break-words text-sm font-bold leading-snug text-gray-800 sm:text-lg">
            {asana.title} {asana.practice && <span className="text-xs text-amber-700" aria-label={`実践習得度 星${asana.practice.stars}`}>{ "★".repeat(asana.practice.stars)+"☆".repeat(3-asana.practice.stars)}</span>}
          </h3>

          <p className="mt-1 line-clamp-1 text-xs leading-snug text-gray-500 sm:text-sm">
            {asana.sanskrit || 'サンスクリット名なし'}
          </p>

          <div className="mt-2 flex flex-wrap gap-1">
            {asana.chakras?.map((chakra) => (
              <span
                key={chakra}
                className={`h-2.5 w-2.5 rounded-full border border-white shadow-sm ${
                  CHAKRA_DOT_COLORS[chakra] || 'bg-gray-300'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

    </div>
  </div>

  <span className="no-print shrink-0 rounded-full bg-gray-100 px-3 py-1.5 text-[11px] font-bold text-gray-600 transition hover:bg-gray-200 sm:px-3 sm:py-1 sm:text-xs">
    {isOpen ? '閉じる' : '詳細'}
  </span>
</div>
                            

                          {isOpen && (
                            <div className="space-y-4 border-t border-gray-100 bg-gray-50/60 p-4 text-sm text-gray-700">

   {/* ======================
   通常表示用
====================== */}

<div className="no-print space-y-4">

<div className="flex justify-end gap-2">

  {user ? (
    <Link
      href={`/asanas/${asana.id}/edit`}
      onClick={(e) => e.stopPropagation()}
      className="rounded-full border border-yellow-200 bg-white px-2.5 py-1 text-sm text-yellow-600 transition hover:bg-yellow-50"
    >
      ✏️
    </Link>
  ) : (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        requireLogin('編集')
      }}
      className="rounded-full border border-yellow-200 bg-white px-2.5 py-1 text-sm text-yellow-600 transition hover:bg-yellow-50"
    >
      ✏️
    </button>
  )}

  <button
    type="button"
    onClick={() => handleDelete(asana.id)}
    className="rounded-full border border-red-100 bg-white px-2.5 py-1 text-sm text-red-500 transition hover:bg-red-50"
  >
    🗑️
  </button>

  <button
    type="button"
    onClick={(e) => {
      e.stopPropagation()
      if (!user) {
        requireLogin('PDF出力')
        return
      }
      handleAsanaPrint(asana.id)
    }}
    className="rounded-full border border-violet-200 bg-white px-2.5 py-1 text-sm text-violet-600 transition hover:bg-violet-50"
  >
    📄
  </button>

</div>

<div className="flex flex-wrap gap-2">
  {asana.types?.map((type) => (
    <span
      key={type}
      className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
        TYPE_STYLES[type] ||
        TYPE_STYLES['未分類']
      }`}
    >
      {TYPE_LABELS[type]?.ja || type}
    </span>
  ))}

  {asana.chakras?.map((chakra) => (
    <span
      key={chakra}
      className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
        CHAKRA_STYLES[chakra] ||
        'border-gray-200 bg-gray-50 text-gray-700'
      }`}
    >
      {CHAKRA_LABELS[chakra] || chakra}
    </span>
  ))}
</div>

{asana.alias && (
  <div>
    <p className="mb-2 text-xs font-bold tracking-wide text-gray-400">
      別名・検索ワード
    </p>

    <div className="flex flex-wrap gap-2">
      {asana.alias.split(',').map((alias) => (
        <span
          key={alias.trim()}
          className="rounded-full border border-gray-200 px-3 py-1 text-xs text-gray-500"
        >
          #{alias.trim()}
        </span>
      ))}
    </div>
  </div>
)}

{asana.gallery ? <PoseLibrary row={asana} refresh={fetchAsanas}/> : (asana.image_url || asana.private_image_path) && (
    <AsanaImage
      asana={asana}
    alt={asana.title}
    className="h-56 w-full rounded-3xl bg-gray-50 object-contain p-3 shadow-sm"
  />
)}

<div className="space-y-3">

  {asana.main_category === 'pilates' && (
    <>
      <Info
        label="🎯 ターゲット部位"
        value={asana.target}
      />

      <Info
        label="⚙️ マシン"
        value={formatApparatus(asana.apparatus)}
      />

      <Info
        label="🧰 使用器具・パーツ"
        value={asana.equipment}
      />

      <Info
        label="🟡 スプリング設定"
        value={asana.spring_setting}
      />
    </>
  )}

  <Info label="誘導" value={asana.howto} />
  <Info label="アジャスト" value={asana.adjustment} />
  <Info label="効果効能" value={asana.effect} />
  <Info label="注意" value={asana.caution} />
  <Info label="バリエーション" value={asana.variation} />
  <Info label="筋力" value={asana.strength} />
  <Info label="柔軟性" value={asana.flexibility} />
  <Info label="軽減法" value={asana.modification} />
  <Info label="メモ" value={asana.note} />

</div>

</div>

                              
</div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            ))}
        </div>
      </div>
      <NativePrintHelpDialog
        open={printHelpOpen}
        onClose={() => setPrintHelpOpen(false)}
      />
    </main>
  )
}

function Info({ label, value }) {
  const hasValue = Array.isArray(value)
    ? value.length > 0
    : String(value ?? '').trim() !== ''

  if (!hasValue) return null

  return (
    <div className="print-card rounded-2xl bg-white p-3">
      <p className="mb-1 text-xs font-bold text-gray-400">
        {label}
      </p>

      <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">
        {value}
      </p>
    </div>
  )
}
