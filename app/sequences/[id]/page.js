'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '@/lib/supabaseClient'
import { waitForAsanaPrintImages } from '@/lib/asana-images'
import {withLibrary} from '@/lib/pose-library'
import AsanaImage from '@/components/AsanaImage'

import {
  DndContext,
  closestCenter,
  PointerSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'

import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable'

import { CSS } from '@dnd-kit/utilities'

import { getPlanLimits } from '@/lib/planLimits'
import { PLAN_UI } from '@/lib/planUI'
import { useAuth } from '@/components/AuthProvider'
import NativePrintHelpDialog, {
  isIosStandalone,
} from '@/components/NativePrintHelpDialog'

import {
  ASANA_TYPES,
  TYPE_LABELS,
  TYPE_STYLES,
  CHAKRAS,
  CHAKRA_STYLES,
  CHAKRA_DOT_COLORS,
  CHAKRA_LABELS,
} from '@/lib/categories'

const PILATES_APPARATUS_LABELS = {
  reformer: 'リフォーマー',
  chair: 'チェア',
  ladder_barrel: 'ラダーバレル',
  tower_reformer: 'タワーリフォーマー',
  spine_corrector: 'スパインコレクター',
  cadillac: 'キャデラック',
  caformer: 'キャフォーマー',
}

function SortableSequenceItem({
  item,
  removeItem,
  editMemo,
  editSection,
  toggleSection,
  closedSections,
  viewMode,
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  }

  const [open, setOpen] = useState(false)

  if (item.type === 'section') {
    return (
      <div
        ref={setNodeRef}
        style={style}
        className="overflow-hidden rounded-2xl border border-sky-100 bg-gradient-to-r from-sky-50 to-violet-50 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2 border-l-4 border-sky-400 px-3 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              {...attributes}
              {...listeners}
              className="no-print cursor-grab rounded-xl border border-sky-200 bg-white px-2 py-1 text-xs text-gray-400 active:cursor-grabbing"
            >
              ☰
            </button>

            <button
              type="button"
              onClick={() => toggleSection(item.id)}
              className="min-w-0 flex-1 text-left"
            >
              <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-sky-400">
                section
              </p>

              <h3 className="mt-0.5 line-clamp-2 break-words text-base font-bold leading-snug text-gray-700">
                {item.section_title}
              </h3>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => toggleSection(item.id)}
              className="no-print rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-sky-500 ring-1 ring-sky-100 transition hover:bg-sky-50"
            >
              {closedSections.includes(item.id) ? '▶' : '▼'}
            </button>

            <button
              type="button"
              onClick={() => editSection(item)}
              className="no-print rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-sky-600 ring-1 ring-sky-100 transition hover:bg-sky-50"
            >
              ✏️
            </button>

            <button
              type="button"
              onClick={() => removeItem(item.id)}
              className="no-print rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-red-500 ring-1 ring-red-100 transition hover:bg-red-50"
            >
              🗑️
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (item.type === 'memo') {
    return (
      <div
        ref={setNodeRef}
        style={style}
        className="rounded-2xl border border-yellow-100 bg-yellow-50/80 px-3 py-3 shadow-sm"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <button
              type="button"
              {...attributes}
              {...listeners}
              className="no-print cursor-grab rounded-xl border border-yellow-200 bg-white px-2 py-1 text-xs text-gray-400 active:cursor-grabbing"
            >
              ☰
            </button>

            <div className="min-w-0 flex-1">
              <p className="mb-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-yellow-500">
                memo
              </p>

              <p className="whitespace-pre-wrap text-sm leading-snug text-gray-700">
                {item.memo}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => editMemo(item)}
              className="no-print rounded-full bg-white px-2 py-1 text-[11px] text-yellow-600 ring-1 ring-yellow-200 transition hover:bg-yellow-50"
            >
              ✏️
            </button>

            <button
              type="button"
              onClick={() => removeItem(item.id)}
              className="no-print rounded-full bg-white px-2 py-1 text-[11px] text-red-500 ring-1 ring-red-100 transition hover:bg-red-50"
            >
              🗑️
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (viewMode === 'minimal') {
    return (
      <div
        ref={setNodeRef}
        style={style}
        className="rounded-2xl border border-gray-100 bg-white px-3 py-2 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              {...attributes}
              {...listeners}
              onClick={(e) => e.stopPropagation()}
              className="no-print cursor-grab rounded-xl border border-gray-200 bg-white px-2 py-1 text-xs text-gray-400 active:cursor-grabbing"
            >
              ☰
            </button>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-gray-800">
                {item.asanas?.title}
              </p>

              {item.memo && (
                <p className="truncate text-[11px] text-yellow-700">
                  📝 {item.memo}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              removeItem(item.id)
            }}
            className="no-print rounded-full bg-red-50 px-2 py-1 text-[11px] font-bold text-red-500 ring-1 ring-red-100"
          >
            ❌
          </button>
        </div>
      </div>
    )
  }

  if (viewMode === 'compact') {
    return (
      <div
        ref={setNodeRef}
        style={style}
        onClick={() => setOpen(!open)}
        className="cursor-pointer rounded-2xl border border-gray-100 bg-white px-3 py-2.5 shadow-sm transition"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              {...attributes}
              {...listeners}
              onClick={(e) => e.stopPropagation()}
              className="no-print cursor-grab rounded-xl border border-gray-200 bg-white px-2 py-1 text-xs text-gray-400 active:cursor-grabbing"
            >
              ☰
            </button>

            <div className="min-w-0 flex-1">
              <h3 className="truncate text-sm font-bold text-gray-800">
                {item.asanas?.title}
              </h3>

              <p className="truncate text-xs text-gray-500">
                {item.asanas?.sanskrit || '名前未登録'}
              </p>

              <div className="mt-1 flex flex-wrap items-center gap-1">
                {item.asanas?.types?.slice(0, 2).map((type) => (
                  <span
                    key={type}
                    className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] text-sky-700"
                  >
                    {TYPE_LABELS[type]?.ja || type}
                  </span>
                ))}

                {item.asanas?.chakras?.slice(0, 3).map((chakra) => (
                  <span
                    key={chakra}
                    className={`h-2.5 w-2.5 rounded-full ${
                      CHAKRA_DOT_COLORS[chakra] || 'bg-gray-300'
                    }`}
                  />
                ))}
              </div>

              {item.memo && (
                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-yellow-700">
                  📝 {item.memo}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                editMemo(item)
              }}
              className="no-print rounded-full bg-yellow-50 px-2 py-1 text-[11px] text-yellow-600 ring-1 ring-yellow-100"
            >
              ✏️
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                removeItem(item.id)
              }}
              className="no-print rounded-full bg-red-50 px-2 py-1 text-[11px] text-red-500 ring-1 ring-red-100"
            >
              ❌
            </button>
          </div>
        </div>

        {open && (
          <div className="mt-3 border-t border-gray-100 pt-3">
            {item.asanas?.effect && (
              <div className="mb-3">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-gray-400">
                  効果
                </p>

                <p className="line-clamp-4 whitespace-pre-wrap text-xs leading-relaxed text-gray-700">
                  {item.asanas.effect}
                </p>
              </div>
            )}

            {item.asanas?.howto && (
              <div>
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-gray-400">
                  誘導
                </p>

                <p className="line-clamp-5 whitespace-pre-wrap text-xs leading-relaxed text-gray-700">
                  {item.asanas.howto}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={() => setOpen(!open)}
      className="cursor-pointer rounded-3xl border border-gray-100 bg-white/95 p-3 shadow-sm transition hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <button
            type="button"
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            className="no-print cursor-grab rounded-2xl border border-gray-200 bg-white px-2 py-2 text-sm text-gray-400 active:cursor-grabbing"
          >
            ☰
          </button>

          {(item.asanas?.cover || item.asanas?.image_url || item.asanas?.private_image_path) ? (
            <AsanaImage
              asana={item.asanas}
              alt={item.asanas.title}
              className="h-14 w-14 shrink-0 rounded-2xl bg-gray-50 object-contain p-1.5 shadow-sm"
            />
          ) : (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gray-100 text-[11px] text-gray-400">
              no image
            </div>
          )}

          <div className="min-w-0 flex-1">
            <h3 className="line-clamp-2 break-words text-[15px] font-bold leading-tight text-gray-800">
              {item.asanas?.title}
            </h3>

            <p className="mt-0.5 line-clamp-2 break-words text-xs leading-snug text-gray-500">
              {item.asanas?.sanskrit || 'サンスクリット名なし'}
            </p>

            {item.memo && (
              <div className="mt-1.5 rounded-xl bg-yellow-50 px-2 py-1 text-[11px] leading-snug text-yellow-700 ring-1 ring-yellow-100">
                <p className="line-clamp-2">📝 {item.memo}</p>
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              editMemo(item)
            }}
            className="no-print rounded-full bg-yellow-50 px-2 py-1 text-[11px] text-yellow-600 ring-1 ring-yellow-100"
          >
            ✏️
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              removeItem(item.id)
            }}
            className="no-print rounded-full bg-red-50 px-2 py-1 text-[11px] text-red-500 ring-1 ring-red-100"
          >
            ❌
          </button>
        </div>
      </div>

      {open && (
        <div className="mt-4 space-y-4 rounded-2xl bg-gray-50 p-4">
          {(item.asanas?.cover || item.asanas?.image_url || item.asanas?.private_image_path) && (
            <AsanaImage
              asana={item.asanas}
              alt={item.asanas.title}
              className="h-64 w-full rounded-3xl bg-white object-contain p-4 shadow-sm"
            />
          )}

          {item.asanas?.types?.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">
                分類
              </p>

              <div className="flex flex-wrap gap-2">
                {item.asanas.types.map((type) => (
                  <span
                    key={type}
                    className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs text-sky-700"
                  >
                    {TYPE_LABELS[type]?.ja || type}
                  </span>
                ))}
              </div>
            </div>
          )}

          {item.asanas?.chakras?.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">
                チャクラ
              </p>

              <div className="flex flex-wrap gap-2">
                {item.asanas.chakras.map((chakra) => (
                  <span
                    key={chakra}
                    className="rounded-full border border-violet-200 bg-violet-50 px-3 py-1 text-xs text-violet-700"
                  >
                    {chakra}
                  </span>
                ))}
              </div>
            </div>
          )}

          {item.asanas?.alias && (
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">
                別名・検索ワード
              </p>

              <div className="flex flex-wrap gap-2">
                {item.asanas.alias.split(',').map((word) => (
                  <span
                    key={word}
                    className="rounded-full border border-gray-200 bg-white px-3 py-1 text-xs text-gray-600"
                  >
                    #{word.trim()}
                  </span>
                ))}
              </div>
            </div>
          )}

          {item.asanas?.howto && (
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">
                誘導
              </p>

              <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">
                {item.asanas.howto}
              </p>
            </div>
          )}

          {item.asanas?.effect && (
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">
                効果
              </p>

              <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">
                {item.asanas.effect}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function SequenceDetailPage() {
  const params = useParams()
  const sequenceId = params.id

  const [sequence, setSequence] = useState(null)
  const [items, setItems] = useState([])
  const [asanas, setAsanas] = useState([])
const [asanaSearchText, setAsanaSearchText] = useState('')

// 動きを追加：絞り込み
const [filterMainCategory, setFilterMainCategory] = useState('all')
const [filterTypes, setFilterTypes] = useState([])
const [filterChakras, setFilterChakras] = useState([])
const [filterOpen, setFilterOpen] = useState(false)

const [loading, setLoading] = useState(true)

  const [memoModalOpen, setMemoModalOpen] = useState(false)
  const [memoText, setMemoText] = useState('')
  const [editingMemo, setEditingMemo] = useState(null)

  const [closedSections, setClosedSections] = useState([])
  const [openAsanaId, setOpenAsanaId] = useState(null)

  const [viewMode, setViewMode] = useState('card')
  const [addPanelOpen, setAddPanelOpen] = useState(false)
  const [printHelpOpen, setPrintHelpOpen] = useState(false)

  const { user, profile } = useAuth()
  const router = useRouter()
  const isGuest = !user
  const isGuestSequence = sequenceId === 'guest-surya-namaskar-a'

  function requireLogin() {
    const ok = window.confirm(
      '🔒 この機能は無料登録後に利用できます✨\n\n無料登録すると、自分のシークエンスを作成・編集・保存できます。\n\n無料登録しますか？'
    )

    if (ok) {
      router.push('/login?mode=signup')
    }
  }

  async function handleSequencePrint() {
    if (isIosStandalone()) {
      setPrintHelpOpen(true)
      return
    }

    if (await waitForAsanaPrintImages(document.querySelector('main'))) window.print()
    else alert('画像を読み込めませんでした。時間をおいて再度お試しください。')
  }

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(TouchSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  useEffect(() => {
    fetchData()
  }, [sequenceId, user])

  async function fetchData() {
    setLoading(true)

    try {
      // ゲスト用：太陽礼拝Aを初期データから読み込む
      if (!user && isGuestSequence) {
        const { data: sequenceData, error: sequenceError } = await supabase
          .from('initial_sequences')
          .select('*')
          .eq('preset_key', 'surya_namaskar_a')
          .maybeSingle()

        if (sequenceError) throw sequenceError

        if (!sequenceData) {
          setSequence(null)
          setItems([])
          setAsanas([])
          return
        }

        const { data: itemData, error: itemError } = await supabase
          .from('initial_sequence_items')
          .select('*')
          .eq('initial_sequence_id', sequenceData.id)
          .order('position', { ascending: true })

        if (itemError) throw itemError

        const { data: asanaData, error: asanaError } = await supabase
          .from('initial_asanas')
          .select('*')
          .order('created_at', { ascending: true })

        if (asanaError) throw asanaError

        const asanaByPresetKey = new Map(
          (asanaData || [])
            .filter((asana) => asana.preset_key)
            .map((asana) => [asana.preset_key, asana])
        )

        const mergedItems = (itemData || []).map((item) => {
          if (item.type !== 'asana') return item

          const matchedAsana = item.preset_key
            ? asanaByPresetKey.get(item.preset_key)
            : null

          return {
            ...item,
            asanas: matchedAsana || {
              id: item.preset_key || item.id,
              title: item.asana_title || 'アーサナ',
              sanskrit: item.asana_sanskrit || '',
              alias: '',
              image_url: null,
              types: item.types || [],
              chakras: [],
              howto: '',
              effect: '',
            },
          }
        })

        setSequence(sequenceData)
        setItems(mergedItems)
        setAsanas(asanaData || [])
        return
      }

      // 未ログインでゲスト用URL以外に来た場合
      if (!user) {
        router.replace('/sequences')
        return
      }

      // ログイン後：従来どおりユーザーのデータを読む
      const { data: sequenceData } = await supabase
        .from('sequences')
        .select('*')
        .eq('id', sequenceId)
        .eq('user_id', user.id)
        .single()

      const { data: itemData } = await supabase
        .from('sequence_items')
        .select(`
          id,
          type,
          memo,
          section_title,
          position,
          asana_id,
          asanas (
            id,
            title,
            alias,
            sanskrit,
            image_url,
            private_image_path,
            types,
            chakras,
            howto,
            effect,
            caution,
            variation,
            note,
            strength,
            flexibility,
            modification
          )
        `)
        .eq('sequence_id', sequenceId)
        .eq('user_id', user.id)
        .order('position', { ascending: true })

      const { data: asanaData } = await supabase
        .from('asanas')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })

      setSequence(sequenceData)
      const library = await withLibrary(asanaData || [],user.id)
      const byId = new Map(library.map(a=>[a.id,a]))
      setItems((itemData||[]).map(item=>({...item,asanas:byId.get(item.asana_id)||item.asanas})))
      setAsanas(library)
    } catch (error) {
      console.error('シークエンス取得エラー:', error)
      setSequence(null)
      setItems([])
      setAsanas([])
    } finally {
      setLoading(false)
    }
  }

  async function addAsana(asanaId) {
    if (isGuest) {
      requireLogin()
      return
    }


    const limits = getPlanLimits(profile?.plan)

if (items.length >= limits.sequenceItems) {
  alert(
    `${PLAN_UI[profile?.plan]?.label || 'Free'}では、シークエンスは ${limits.sequenceItems}件まで追加できます✨`
  )
  return
}

    const {
      data: { user },
    } = await supabase.auth.getUser()
    
    if (!user) return

    const nextPosition = items.length + 1

    const { error } = await supabase.from('sequence_items').insert({
  sequence_id: Number(sequenceId),
  asana_id: asanaId,
  position: nextPosition,
  user_id: user.id,
})

    if (error) {
      alert(`追加エラー: ${error.message}`)
      return
    }

    fetchData()
  }

  async function toggleFavorite(asana) {
    if (isGuest) {
      requireLogin()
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
  
    fetchData()
  }

  function addMemo() {
    if (isGuest) {
      requireLogin()
      return
    }

    setEditingMemo(null)
    setMemoText('')
    setMemoModalOpen(true)
  }

  async function addSection() {
    if (isGuest) {
      requireLogin()
      return
    }


    const limits = getPlanLimits(profile?.plan)

if (items.length >= limits.sequenceItems) {
  alert(
    `${PLAN_UI[profile?.plan]?.label || 'Free'}では、レッスン構成を ${limits.sequenceItems}件まで追加できます✨`
  )
  return
}

    const {
      data: { user },
    } = await supabase.auth.getUser()
    
    if (!user) return

    const sectionTitle = prompt('セクション名を入力')
    if (!sectionTitle?.trim()) return

    const nextPosition = items.length + 1

    const { error } = await supabase.from('sequence_items').insert({
      sequence_id: Number(sequenceId),
      type: 'section',
      section_title: sectionTitle,
      position: nextPosition,
      user_id: user.id,
    })

    if (error) {
      alert(`追加エラー: ${error.message}`)
      return
    }

    fetchData()
  }

  function editMemo(item) {
    if (isGuest) {
      requireLogin()
      return
    }

    setEditingMemo(item)
    setMemoText(item.memo || '')
    setMemoModalOpen(true)
  }

  async function editSection(item) {
    if (isGuest) {
      requireLogin()
      return
    }

    const sectionTitle = prompt('セクション名を編集', item.section_title || '')
    if (sectionTitle === null) return
    if (!sectionTitle.trim()) return

    const { error } = await supabase
      .from('sequence_items')
      .update({ section_title: sectionTitle })
      .eq('id', item.id)

    if (error) {
      alert(`編集エラー: ${error.message}`)
      return
    }

    fetchData()
  }

  function toggleSection(sectionId) {
    setClosedSections((prev) =>
      prev.includes(sectionId)
        ? prev.filter((id) => id !== sectionId)
        : [...prev, sectionId]
    )
  }

  async function saveMemo() {
    if (isGuest) {
      requireLogin()
      return
    }


    const {
      data: { user },
    } = await supabase.auth.getUser()
    
    if (!user) return

    if (!editingMemo) {
      const limits = getPlanLimits(profile?.plan)
    
      if (items.length >= limits.sequenceItems) {
        alert(
          `${PLAN_UI[profile?.plan]?.label || 'Free'}では、レッスン構成を ${limits.sequenceItems}件まで追加できます✨`
        )
        return
      }
    }

    if (!memoText.trim()) return

    if (editingMemo) {
      const { error } = await supabase
        .from('sequence_items')
        .update({ memo: memoText })
        .eq('id', editingMemo.id)

      if (error) {
        alert(`編集エラー: ${error.message}`)
        return
      }
    } else {
      const nextPosition = items.length + 1

      const { error } = await supabase.from('sequence_items').insert({
        sequence_id: Number(sequenceId),
        type: 'memo',
        memo: memoText,
        position: nextPosition,
        user_id: user.id,
      })

      if (error) {
        alert(`追加エラー: ${error.message}`)
        return
      }
    }

    setMemoModalOpen(false)
    setMemoText('')
    setEditingMemo(null)

    fetchData()
  }

  async function editSequence() {
    if (isGuest) {
      requireLogin()
      return
    }

    const newTitle = prompt('シークエンス名を編集', sequence?.title || '')
    if (newTitle === null) return
    if (!newTitle.trim()) return
  
    const newMemo = prompt('メモを編集', sequence?.memo || '')
    if (newMemo === null) return
  
    const { error } = await supabase
      .from('sequences')
      .update({
        title: newTitle.trim(),
        memo: newMemo.trim(),
      })
      .eq('id', sequenceId)
  
    if (error) {
      alert(`編集エラー: ${error.message}`)
      return
    }
  
    fetchData()
  }
  
  async function deleteSequence() {
    if (isGuest) {
      requireLogin()
      return
    }

    const ok = confirm('このシークエンスを削除しますか？')
    if (!ok) return
  
    const { error } = await supabase
      .from('sequences')
      .delete()
      .eq('id', sequenceId)
  
    if (error) {
      alert(`削除エラー: ${error.message}`)
      return
    }
  
    window.location.href = '/sequences'
  }

  async function removeItem(itemId) {
    if (isGuest) {
      requireLogin()
      return
    }

    const ok = confirm('このアイテムを削除しますか？')
    if (!ok) return

    const { error } = await supabase
      .from('sequence_items')
      .delete()
      .eq('id', itemId)

    if (error) {
      alert(`削除エラー: ${error.message}`)
      return
    }

    fetchData()
  }

  async function handleDragEnd(event) {
    if (isGuest) {
      requireLogin()
      return
    }

    const { active, over } = event

    if (!over || active.id === over.id) return

    const oldIndex = items.findIndex((item) => item.id === active.id)
    const newIndex = items.findIndex((item) => item.id === over.id)

    if (oldIndex === -1 || newIndex === -1) return

    const newItems = arrayMove(items, oldIndex, newIndex).map((item, index) => ({
      ...item,
      position: index + 1,
    }))

    setItems(newItems)

    const updates = newItems.map((item) =>
      supabase
        .from('sequence_items')
        .update({ position: item.position })
        .eq('id', item.id)
    )

    const results = await Promise.all(updates)
    const hasError = results.some((result) => result.error)

    if (hasError) {
      alert('並び替えエラー')
      fetchData()
    }
  }

  const filteredAsanas = asanas
  .filter((asana) => {
    const keyword = asanaSearchText.trim().toLowerCase()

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

    const matchesCategory =
      filterMainCategory === 'all' ||
      asana.main_category === filterMainCategory

    const matchesTypes =
      filterTypes.length === 0 ||
      filterTypes.every((type) => asana.types?.includes(type))

    const matchesChakras =
      filterChakras.length === 0 ||
      filterChakras.every((chakra) => asana.chakras?.includes(chakra))

    return (
      matchesSearch &&
      matchesCategory &&
      matchesTypes &&
      matchesChakras
    )
  })
  .sort((a, b) => Number(b.favorite) - Number(a.favorite))

  if (loading) {
    return (
      <main className="min-h-screen bg-gradient-to-b from-sky-50 via-white to-violet-50 p-6">
        <div className="mx-auto max-w-4xl rounded-3xl bg-white/90 p-6 text-center text-gray-500 shadow-sm">
          読み込み中...
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gradient-to-b from-sky-50 via-white to-violet-50 p-6">
      <div className="mx-auto max-w-4xl">
        {isGuest && (
          <div className="no-print mb-6 rounded-3xl border border-violet-100 bg-gradient-to-r from-sky-50 to-violet-50 p-4 shadow-sm">
            <p className="font-bold text-violet-700">👀 ゲスト体験中</p>
            <p className="mt-1 text-sm leading-6 text-gray-600">
              太陽礼拝Aのシークエンス内容を実際の画面で体験しています。
              閲覧はできますが、追加・編集・削除・並び替えには無料登録が必要です。
            </p>
          </div>
        )}

      <div className="print-title-card mb-6 rounded-3xl border border-violet-100 bg-white/90 p-6 shadow-sm backdrop-blur">
      <div className="no-print flex items-center justify-between">
  <Link
    href="/sequences"
    className="text-sm font-medium text-gray-400 transition hover:text-violet-500"
  >
    ← シークエンス一覧へ
  </Link>

  <div className="flex items-center gap-2">
  <button
  type="button"
  onClick={editSequence}
  className="rounded-full border border-gray-200 bg-white px-2 py-1 text-sm text-gray-500 transition hover:bg-gray-50"
>
  ✏️
</button>

<button
  type="button"
  onClick={deleteSequence}
  className="rounded-full border border-red-100 bg-white px-2 py-1 text-sm text-red-500 transition hover:bg-red-50"
>
  🗑️
</button>
  </div>
</div>

          <p className="screen-only mt-5 text-sm font-medium text-violet-500">
  Sequence
</p>

<p className="print-only mt-5 text-sm font-medium tracking-wide text-gray-400">
  Asana Dictionary by M.glitter
</p>

          <h1 className="mt-2 text-3xl font-bold text-gray-800">
            🌙 {sequence?.title || 'シークエンス'}
          </h1>

          {sequence?.memo && (
            <p className="mt-3 text-sm leading-relaxed text-gray-600">
              {sequence.memo}
            </p>
          )}

<div className="no-print mt-5 rounded-2xl bg-violet-50/80 p-4 text-sm text-gray-500">
            <p>
              シークエンス構成：{' '}
              <span className="font-bold text-gray-700">{items.length}</span>
              件
            </p>
            <p className="mt-1 text-xs text-gray-400">
              ☰ を長押し・ドラッグして並び替えできます
            </p>
          </div>
        </div>

        <div className="no-print mb-4">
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

<section className="no-print mb-8 rounded-3xl 
        border border-white/70 backdrop-blur-md p-5 shadow-sm backdrop-blur">

  <button
    type="button"
    onClick={() => setAddPanelOpen(!addPanelOpen)}
    className="flex w-full items-center justify-between"
  >
    <div className="text-left">
      <p className="text-sm font-medium text-violet-500">
        Add Item
      </p>

      <h2 className="text-2xl font-bold text-gray-800">
        動きを追加
      </h2>
    </div>

    <span className="text-2xl text-gray-400">
      {addPanelOpen ? '−' : '+'}
    </span>
  </button>

  {addPanelOpen && (
  <div className="mt-5">

    <div className="sticky top-0 z-10 bg-white/95 pb-3 backdrop-blur">

      <input
        type="text"
        value={asanaSearchText}
        onChange={(e) =>
          setAsanaSearchText(e.target.value)
        }
        placeholder="名前・検索ワード・効果・分類などで検索"
        className="mb-4 w-full rounded-2xl border border-gray-200 bg-white px-4 py-3 text-base text-gray-800 shadow-sm outline-none transition focus:border-sky-300 focus:ring-2 focus:ring-sky-100"
      />

      <div className="flex items-center justify-between gap-3">
  <p className="text-sm text-gray-500">
    {filteredAsanas.length}件
  </p>

  <button
    type="button"
    onClick={() => setFilterOpen(!filterOpen)}
    className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
      filterOpen ||
      filterMainCategory !== 'all' ||
      filterTypes.length > 0 ||
      filterChakras.length > 0
        ? 'bg-violet-100 text-violet-700'
        : 'border border-gray-200 bg-white text-gray-500'
    }`}
  >
    🎛️ 絞り込み
    {(filterMainCategory !== 'all' ||
      filterTypes.length > 0 ||
      filterChakras.length > 0) &&
      ' ●'}
  </button>
</div>

{filterOpen && (
  <div className="mt-3 rounded-2xl border border-violet-100 bg-violet-50/40 p-4">

    {/* カテゴリ */}
    <div>
      <p className="mb-2 text-xs font-bold text-gray-500">
        カテゴリ
      </p>

      <div className="flex flex-wrap gap-2">
        {[
          ['all', 'すべて'],
          ['yoga', '☀️ ヨガ'],
          ['pilates', '🧘 ピラティス'],
          ['training', '🏋️ トレーニング'],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilterMainCategory(value)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
              filterMainCategory === value
                ? 'bg-gray-800 text-white'
                : 'border border-gray-200 bg-white text-gray-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>

    {/* 分類・タグ */}
    <div className="mt-4">
      <p className="mb-2 text-xs font-bold text-gray-500">
        分類・タグ
      </p>

      <div className="flex flex-wrap gap-2">
        {ASANA_TYPES.map((type) => {
          const active = filterTypes.includes(type)

          return (
            <button
              key={type}
              type="button"
              onClick={() =>
                setFilterTypes((prev) =>
                  prev.includes(type)
                    ? prev.filter((item) => item !== type)
                    : [...prev, type]
                )
              }
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? TYPE_STYLES[type]?.active ||
                    'border-sky-300 bg-sky-100 text-sky-700'
                  : TYPE_STYLES[type]?.inactive ||
                    'border-gray-200 bg-white text-gray-600'
              }`}
            >
              {TYPE_LABELS[type]?.ja || type}
            </button>
          )
        })}
      </div>
    </div>

    {/* チャクラ */}
    <div className="mt-4">
      <p className="mb-2 text-xs font-bold text-gray-500">
        チャクラ
      </p>

      <div className="flex flex-wrap gap-2">
        {CHAKRAS.map((chakra) => {
          const active = filterChakras.includes(chakra)

          return (
            <button
              key={chakra}
              type="button"
              onClick={() =>
                setFilterChakras((prev) =>
                  prev.includes(chakra)
                    ? prev.filter((item) => item !== chakra)
                    : [...prev, chakra]
                )
              }
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? CHAKRA_STYLES[chakra]?.active ||
                    'border-violet-300 bg-violet-100 text-violet-700'
                  : CHAKRA_STYLES[chakra]?.inactive ||
                    'border-gray-200 bg-white text-gray-600'
              }`}
            >
              {CHAKRA_LABELS[chakra] || chakra}
            </button>
          )
        })}
      </div>
    </div>

    {/* リセット */}
    {(filterMainCategory !== 'all' ||
      filterTypes.length > 0 ||
      filterChakras.length > 0) && (
      <div className="mt-4 border-t border-violet-100 pt-3">
        <button
          type="button"
          onClick={() => {
            setFilterMainCategory('all')
            setFilterTypes([])
            setFilterChakras([])
          }}
          className="text-xs font-bold text-violet-500"
        >
          ↺ 絞り込みをリセット
        </button>
      </div>
    )}
  </div>
)}

    </div>

    <div className="max-h-[38vh] space-y-3 overflow-y-auto pr-1">
        {filteredAsanas.map((asana) => {

          if (viewMode === 'minimal') {
            return (
              <div
                key={asana.id}
                className="rounded-2xl border border-gray-100 bg-white px-3 py-2 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">

                  <div className="flex min-w-0 flex-1 items-center gap-2">

                    <button
                      type="button"
                      onClick={() => toggleFavorite(asana)}
                      className="shrink-0 text-sm"
                    >
                      {asana.favorite ? '⭐' : '☆'}
                    </button>

                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-bold text-gray-800">
                        {asana.title}
                      </h3>

                      <p className="truncate text-[11px] text-gray-500">
                        {asana.sanskrit || 'サンスクリット名なし'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => addAsana(asana.id)}
                    className="shrink-0 rounded-full bg-gray-800 px-3 py-1 text-[11px] font-bold text-white"
                  >
                    ＋追加
                  </button>
                </div>
              </div>
            )
          }

          return (
            <div
              key={asana.id}
              className="rounded-2xl border border-gray-100 bg-white p-3 shadow-sm"
            >
              <div className="flex items-center justify-between gap-3">

                <div className="flex min-w-0 flex-1 items-center gap-3">

                  <button
                    type="button"
                    onClick={() => toggleFavorite(asana)}
                    className="shrink-0 text-sm"
                  >
                    {asana.favorite ? '⭐' : '☆'}
                  </button>

                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold text-gray-800">
                      {asana.title}
                    </h3>

                    <p className="truncate text-xs text-gray-500">
                      {asana.sanskrit || 'サンスクリット名なし'}
                    </p>

                    <div className="mt-1 flex flex-wrap gap-1">
                      {asana.types?.slice(0, 2).map((type) => (
                        <span
                          key={type}
                          className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] text-sky-700"
                        >
                          {TYPE_LABELS[type]?.ja || type}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => addAsana(asana.id)}
                  className="shrink-0 rounded-full bg-gray-800 px-3 py-1 text-[11px] font-bold text-white"
                >
                  ＋追加
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )}
</section>

<section className="mb-8 rounded-3xl border border-white/70 bg-white/90 p-6 shadow-sm">
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-sky-500">Sequence Flow</p>
              <h2 className="text-2xl font-bold text-gray-800">シークエンス構成</h2>
            </div>

            <div className="no-print flex gap-2">
              <button
                type="button"
                onClick={addMemo}
                className="rounded-full bg-yellow-500 px-4 py-2 text-sm font-bold text-white shadow-sm"
              >
                📝 メモ追加
              </button>

              <button
                type="button"
                onClick={addSection}
                className="rounded-full bg-sky-500 px-4 py-2 text-sm font-bold text-white shadow-sm"
              >
                🌿 セクション追加
              </button>
            

          <button
  type="button"
  onClick={handleSequencePrint}
  className="rounded-full bg-violet-500 px-4 py-2 text-sm font-bold text-white shadow-sm"
>
  📄 PDF出力
</button>

</div>
          </div>

          {items.length === 0 ? (
            <div className="rounded-3xl border border-gray-100 bg-gray-50 p-8 text-center text-gray-500">
              まだ動きが追加されていません
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={items.map((item) => item.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-3">
                  {items.map((item, index) => {
                    let currentSectionId = null

                    for (let i = index; i >= 0; i--) {
                      if (items[i].type === 'section') {
                        currentSectionId = items[i].id
                        break
                      }
                    }

                    const isHidden =
                      item.type !== 'section' &&
                      currentSectionId &&
                      closedSections.includes(currentSectionId)

                    if (isHidden) return null

                    return (
                      <SortableSequenceItem
  key={item.id}
  item={item}
  removeItem={removeItem}
  editMemo={editMemo}
  editSection={editSection}
  toggleSection={toggleSection}
  closedSections={closedSections}
  viewMode={viewMode}
/>
                    )
                  })}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </section>


        {memoModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-xl">
              <h2 className="mb-4 text-xl font-bold text-gray-800">
                {editingMemo ? 'メモ編集' : 'メモ追加'}
              </h2>

              <textarea
                value={memoText}
                onChange={(e) => setMemoText(e.target.value)}
                rows={8}
                placeholder="自由にメモを書いてください"
                className="w-full rounded-2xl border border-gray-200 p-4 text-base text-gray-800 outline-none focus:border-sky-300 focus:ring-2 focus:ring-sky-100"
              />

              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMemoModalOpen(false)}
                  className="rounded-full border border-gray-200 px-4 py-2 text-sm text-gray-600"
                >
                  キャンセル
                </button>

                <button
                  type="button"
                  onClick={saveMemo}
                  className="rounded-full bg-gradient-to-r from-sky-500 to-violet-500 px-5 py-2 text-sm font-bold text-white"
                >
                  保存
                </button>
              </div>
            </div>
          </div>
          )}
          <NativePrintHelpDialog
            open={printHelpOpen}
            onClose={() => setPrintHelpOpen(false)}
          />
      </div>
    </main>
  )
}
