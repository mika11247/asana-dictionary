'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabaseClient'
import { privateUploads, uploadPrivateAsanaImage } from '@/lib/asana-images'
import { preparePrivateAsanaImage } from '@/lib/prepare-private-asana-image.mjs'
import { useLocalImagePreview } from '@/lib/use-local-image-preview'
import AsanaImage from '@/components/AsanaImage'
import {
  ASANA_TYPES,
  CHAKRAS,
  TYPE_LABELS,
  TYPE_STYLES,
  CHAKRA_LABELS,
  CHAKRA_STYLES,
} from '@/lib/categories'

const PILATES_APPARATUS = [
  { value: 'reformer', label: 'リフォーマー' },
  { value: 'chair', label: 'チェア' },
  { value: 'ladder_barrel', label: 'ラダーバレル' },
  { value: 'tower_reformer', label: 'タワーリフォーマー' },
  { value: 'spine_corrector', label: 'スパインコレクター' },
  { value: 'cadillac', label: 'キャデラック' },
  { value: 'caformer', label: 'キャフォーマー' },
]

export default function AsanaEditPage() {
  const router = useRouter()
  const params = useParams()
  const id = params.id

  const [title, setTitle] = useState('')
  const [sanskrit, setSanskrit] = useState('')
  const [alias, setAlias] = useState('')
  const [yomi, setYomi] = useState('')
  const [howto, setHowto] = useState('')
  const [effect, setEffect] = useState('')
  const [caution, setCaution] = useState('')
  const [variation, setVariation] = useState('')
  const [adjustment, setAdjustment] = useState('')
  const [note, setNote] = useState('')
  const [imageUrl, setImageUrl] = useState(null)
  const [strength, setStrength] = useState('')
  const [flexibility, setFlexibility] = useState('')
  const [modification, setModification] = useState('')
  const [initial,setInitial]=useState(null)
  const [types, setTypes] = useState([])
  const [chakras, setChakras] = useState([])
  const [mainCategory, setMainCategory] = useState('yoga')

  // Pilates専用
  const [target, setTarget] = useState('')
  const [apparatus, setApparatus] = useState([])
  const [equipment, setEquipment] = useState('')
  const [springSetting, setSpringSetting] = useState('')

  const [imageFile, setImageFile] = useState(null)
  const [removeImage, setRemoveImage] = useState(false)
  const localImagePreview = useLocalImagePreview(imageFile)
  const [privateImagePath, setPrivateImagePath] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const inputClass =
    'w-full rounded-2xl border border-gray-200 bg-white px-4 py-3 text-base text-gray-800 shadow-sm outline-none transition focus:border-sky-300 focus:ring-2 focus:ring-sky-100'

  const textareaClass =
    'w-full rounded-2xl border border-gray-200 bg-white px-4 py-3 text-base text-gray-800 shadow-sm outline-none transition focus:border-sky-300 focus:ring-2 focus:ring-sky-100'

  const labelClass = 'mb-2 block text-sm font-bold text-gray-700'

  useEffect(() => {
    fetchAsana()
  }, [id])

  async function fetchAsana() {
    const { data, error } = await supabase
      .from('asanas')
      .select('*')
      .eq('id', id)
      .single()

    if (error) {
      alert(`取得エラー: ${error.message}`)
      setLoading(false)
      return
    }

    setInitial(data)
    setTitle(data.title || '')
    setSanskrit(data.sanskrit || '')
    setAlias(data.alias || '')
    setYomi(data.yomi || '')
    setHowto(data.howto || '')
    setEffect(data.effect || '')
    setCaution(data.caution || '')
    setVariation(data.variation || '')
    setAdjustment(data.adjustment || '')
    setNote(data.note || '')
    setImageUrl(data.image_url ?? null)
    setRemoveImage(false)
    setPrivateImagePath(data.private_image_path ?? null)
    setStrength(data.strength || '')
    setFlexibility(data.flexibility || '')
    setModification(data.modification || '')
    setTypes(data.types || [])
    setChakras(data.chakras || [])
    setMainCategory(data.main_category || 'yoga')

    // Pilates / Machine Pilates
    setTarget(data.target || '')
    setApparatus(data.apparatus || [])
    setEquipment(data.equipment || '')
    setSpringSetting(data.spring_setting || '')

    setLoading(false)
  }

  function toggleType(type) {
    setTypes((prev) =>
      prev.includes(type)
        ? prev.filter((item) => item !== type)
        : [...prev, type]
    )
  }

  function toggleChakra(chakra) {
    setChakras((prev) =>
      prev.includes(chakra)
        ? prev.filter((item) => item !== chakra)
        : [...prev, chakra]
    )
  }

  function toggleApparatus(value) {
    setApparatus((prev) =>
      prev.includes(value)
        ? prev.filter((item) => item !== value)
        : [...prev, value]
    )
  }

  function handleImageChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setImageFile(file)
    setRemoveImage(false)
    e.target.value = ''
  }

  async function compressImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image()
      const reader = new FileReader()
      const fail = () => reject(new Error('画像をWebPに変換できませんでした。'))
      img.onerror = fail
      reader.onerror = fail

      reader.readAsDataURL(file)

      reader.onload = (event) => {
        img.src = event.target?.result
      }

      img.onload = () => {
        const canvas = document.createElement('canvas')
        const maxWidth = 1200
        const scale = Math.min(1, maxWidth / img.width)

        canvas.width = img.width * scale
        canvas.height = img.height * scale

        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

        canvas.toBlob(
          (blob) => {
            if (blob?.type !== 'image/webp') return fail()

            const compressedFile = new File(
              [blob],
              file.name.replace(/\.\w+$/, '.webp'),
              { type: 'image/webp' }
            )

            resolve(compressedFile)
          },
          'image/webp',
          0.8
        )
      }
    })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setSaving(true)

    let uploadedImageUrl = imageUrl
    let uploadedPrivatePath

    try {
      if (imageFile) {
        if (!privateUploads && privateImagePath) throw new Error('非公開画像の差し替えはまだ利用できません。')
        if (privateUploads) {
          uploadedPrivatePath = await uploadPrivateAsanaImage(await preparePrivateAsanaImage(imageFile))
        } else {
          const compressedFile = await compressImage(imageFile)
          const fileExt = compressedFile.name.split('.').pop()
          const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${fileExt}`
          const legacy = supabase.storage.from('asana-images')
          const { error: uploadError } = await legacy.upload(fileName, compressedFile)
          if (uploadError) throw uploadError
          uploadedImageUrl = legacy.getPublicUrl(fileName).data.publicUrl
        }
      }

      const values = {
          title,
          sanskrit,
          alias,
          yomi,
          howto,
          effect,
          caution,
          variation,
          adjustment,
          note,
          ...(uploadedPrivatePath ? { private_image_path: uploadedPrivatePath, image_url: null } :
            removeImage ? { private_image_path: null, image_url: null } :
              imageFile ? { image_url: uploadedImageUrl } : {}),
          strength,
          flexibility,
          modification,
          types,
          chakras,
          main_category: mainCategory,

          // Pilates / Machine Pilates
          target: target || null,
          apparatus,
          equipment: equipment || null,
          spring_setting: springSetting || null,
      }
      const patch = Object.fromEntries(Object.entries(values).filter(([key,value])=>{
        const previous=initial[key]
        if (Array.isArray(value)) return JSON.stringify(previous??[])!==JSON.stringify(value)
        if (key==='main_category') return (previous||'yoga')!==value
        return (previous??'')!==(value??'')
      }))
      if (!Object.keys(patch).length) {router.push('/asanas');return}
      let update=supabase.from('asanas').update(patch).eq('id',id)
      for (const key of ['types','chakras','apparatus']) {
        if (key in patch) update=initial[key]==null?update.is(key,null):update.filter(key,'eq',JSON.stringify(initial[key]).replace(/^\[/,'{').replace(/\]$/,'}'))
      }

      if (imageFile || removeImage) {
        update = imageUrl === null ? update.is('image_url', null) : update.eq('image_url', imageUrl)
        update = privateImagePath
          ? update.eq('private_image_path', privateImagePath)
          : update.is('private_image_path', null)
      }
      const { data, error } = await update.select('id').maybeSingle()
      if (error) throw new Error('辞書の変更を保存できませんでした。')
      if (!data) throw new Error('別の画面で内容が更新されました。再読み込みしてからやり直してください。')

      alert('更新できたよ！')
      router.push('/asanas')
      router.refresh()
    } catch (error) {
      alert(`更新エラー: ${error.message}`)
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-gradient-to-b from-sky-50 via-white to-violet-50 p-6">
        <div className="mx-auto max-w-2xl rounded-3xl bg-white/90 p-6 text-center text-gray-500 shadow-sm">
          読み込み中...
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gradient-to-b from-sky-50 via-white to-violet-50 p-6">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 rounded-3xl border border-violet-100 bg-white p-6 shadow-sm">
          <p className="mb-2 text-sm font-medium text-violet-500">
            Edit Item
          </p>

          <h1 className="mb-2 text-3xl font-bold text-gray-800">
            ✏️ 編集
          </h1>

          <p className="text-sm text-gray-500">
            登録内容を更新できます
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-6 rounded-3xl border border-white/70 bg-white/90 p-6 shadow-sm backdrop-blur"
        >
          {/* 基本情報 */}
          <section className="space-y-4">
            <h2 className="text-lg font-bold text-gray-800">
              基本情報
            </h2>

            <div>
              <label className={labelClass}>
                ポーズ / エクササイズ / 種目名
              </label>

              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={inputClass}
                required
              />
            </div>

            <div>
              <label className={labelClass}>
                サンスクリット名 / 英語名
              </label>

              <input
                value={sanskrit}
                onChange={(e) => setSanskrit(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>
                検索用キーワード
              </label>

              <input
                type="text"
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                placeholder="例：略称・英語名・別名など"
                className={inputClass}
              />

              <p className="mt-2 text-xs text-gray-400">
                カンマ区切りで複数登録できます
              </p>
            </div>

            <div>
              <label className={labelClass}>よみ</label>

              <input
                type="text"
                value={yomi}
                onChange={(e) => setYomi(e.target.value)}
                placeholder="例：やまのぽーず"
                className={inputClass}
              />

              <p className="mt-2 text-xs text-gray-400">
                一覧の並び順や検索に使用されます
              </p>
            </div>
          </section>

          {/* カテゴリ */}
          <section className="space-y-4 rounded-3xl border border-gray-100 bg-white p-4">
            <h2 className="text-lg font-bold text-gray-800">
              カテゴリ
            </h2>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setMainCategory('yoga')}
                className={`rounded-full px-4 py-2 text-sm font-bold transition ${
                  mainCategory === 'yoga'
                    ? 'bg-sky-500 text-white'
                    : 'border border-gray-200 bg-white text-gray-600'
                }`}
              >
                ☀️ ヨガ
              </button>

              <button
                type="button"
                onClick={() => setMainCategory('pilates')}
                className={`rounded-full px-4 py-2 text-sm font-bold transition ${
                  mainCategory === 'pilates'
                    ? 'bg-amber-500 text-white'
                    : 'border border-gray-200 bg-white text-gray-600'
                }`}
              >
                🧘 ピラティス
              </button>

              <button
                type="button"
                onClick={() => setMainCategory('training')}
                className={`rounded-full px-4 py-2 text-sm font-bold transition ${
                  mainCategory === 'training'
                    ? 'bg-pink-500 text-white'
                    : 'border border-gray-200 bg-white text-gray-600'
                }`}
              >
                🏋️ トレーニング
              </button>
            </div>
          </section>

          {/* 分類 / タグ */}
          <section className="space-y-4 rounded-3xl bg-sky-50/60 p-4">
            <h2 className="text-lg font-bold text-gray-800">
              分類/タグ
            </h2>

            <div className="flex flex-wrap gap-2">
              {[...new Set([...ASANA_TYPES,...types])].map((type) => {
                const checked = types.includes(type)

                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => toggleType(type)}
                    className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                      checked
                        ? TYPE_STYLES[type] || 'bg-sky-100 text-sky-900'
                        : 'border-gray-200 bg-white text-gray-600'
                    }`}
                  >
                    {TYPE_LABELS[type]?.ja || type}
                  </button>
                )
              })}
            </div>
          </section>

          {/* Yoga専用 */}
          {mainCategory === 'yoga' && (
            <section className="space-y-4 rounded-3xl bg-violet-50/60 p-4">
              <h2 className="text-lg font-bold text-gray-800">
                チャクラ
              </h2>

              <div className="flex flex-wrap gap-2">
                {[...new Set([...CHAKRAS,...chakras])].map((chakra) => {
                  const checked = chakras.includes(chakra)

                  return (
                    <button
                      key={chakra}
                      type="button"
                      onClick={() => toggleChakra(chakra)}
                      className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                        checked
                          ? CHAKRA_STYLES[chakra]
                          : 'border-gray-200 bg-white text-gray-600'
                      }`}
                    >
                      {CHAKRA_LABELS[chakra] || chakra}
                    </button>
                  )
                })}
              </div>
            </section>
          )}

          {/* Pilates専用 */}
          {mainCategory === 'pilates' && (
            <section className="space-y-5 rounded-3xl border border-amber-100 bg-amber-50/60 p-4">
              <h2 className="text-lg font-bold text-gray-800">
                🧘 ピラティス情報
              </h2>

              <div>
                <label className={labelClass}>
                  🎯 ターゲット部位
                </label>

                <input
                  type="text"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder="例：腹直筋・股関節・内転筋"
                  className={inputClass}
                />

                <p className="mt-2 text-xs text-gray-400">
                  主に使う筋肉や身体の部位を入力できます
                </p>
              </div>

              <div>
                <label className={labelClass}>
                  ⚙️ マシン種類
                </label>

                <p className="mb-3 text-xs leading-5 text-gray-400">
                  マットピラティスの場合は選択しなくてOKです。複数選択できます。
                </p>

                <div className="flex flex-wrap gap-2">
                  {[...PILATES_APPARATUS,...apparatus.filter(value=>!PILATES_APPARATUS.some(m=>m.value===value)).map(value=>({value,label:value}))].map((machine) => {
                    const checked = apparatus.includes(machine.value)

                    return (
                      <button
                        key={machine.value}
                        type="button"
                        onClick={() =>
                          toggleApparatus(machine.value)
                        }
                        className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                          checked
                            ? 'border-amber-400 bg-amber-400 text-white'
                            : 'border-gray-200 bg-white text-gray-600'
                        }`}
                      >
                        {machine.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {apparatus.length > 0 && (
                <>
                  <div>
                    <label className={labelClass}>
                      🧰 使用器具・パーツ
                    </label>

                    <input
                      type="text"
                      value={equipment}
                      onChange={(e) =>
                        setEquipment(e.target.value)
                      }
                      placeholder="例：FB、SB、BOX、ジャンピングボード"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>
                      🟡 スプリング設定
                    </label>

                    <input
                      type="text"
                      value={springSetting}
                      onChange={(e) =>
                        setSpringSetting(e.target.value)
                      }
                      placeholder="例：赤1・青1・黄1"
                      className={inputClass}
                    />

                    <p className="mt-2 text-xs text-gray-400">
                      マシンやメーカーに合わせて自由に入力できます
                    </p>
                  </div>
                </>
              )}
            </section>
          )}

          {/* メモ・ポイント */}
          <section className="space-y-4">
            <h2 className="text-lg font-bold text-gray-800">
              メモ・ポイント
            </h2>

            <div>
              <label className={labelClass}>誘導</label>

              <textarea
                value={howto}
                onChange={(e) => setHowto(e.target.value)}
                className={textareaClass}
                rows={4}
                placeholder="呼吸や身体の使い方など"
              />
            </div>

            <div>
              <label className={labelClass}>アジャスト</label>

              <textarea
                value={adjustment}
                onChange={(e) => setAdjustment(e.target.value)}
                className={textareaClass}
                rows={4}
                placeholder="触れる場所・誘導方向・補助方法など"
              />
            </div>

            <div>
              <label className={labelClass}>効果効能</label>

              <textarea
                value={effect}
                onChange={(e) => setEffect(e.target.value)}
                className={textareaClass}
                rows={3}
              />
            </div>

            <div>
              <label className={labelClass}>注意</label>

              <textarea
                value={caution}
                onChange={(e) => setCaution(e.target.value)}
                className={textareaClass}
                rows={3}
              />
            </div>

            <div>
              <label className={labelClass}>
                バリエーション
              </label>

              <textarea
                value={variation}
                onChange={(e) => setVariation(e.target.value)}
                className={textareaClass}
                rows={3}
              />
            </div>
          </section>

          {/* 身体のポイント */}
          <section className="space-y-4 rounded-3xl bg-gray-50 p-4">
            <h2 className="text-lg font-bold text-gray-800">
              身体のポイント
            </h2>

            <div>
              <label className={labelClass}>筋力</label>

              <input
                value={strength}
                onChange={(e) => setStrength(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>柔軟性</label>

              <input
                value={flexibility}
                onChange={(e) =>
                  setFlexibility(e.target.value)
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>軽減法</label>

              <textarea
                value={modification}
                onChange={(e) =>
                  setModification(e.target.value)
                }
                className={textareaClass}
                rows={5}
                placeholder="ブロック・ベルト・膝をつく・壁を使う等"
              />
            </div>
          </section>

          {/* 画像・メモ */}
          <section className="space-y-4">
            <div>
              <label className={labelClass}>画像</label>

              <input
                type="file"
                accept="image/*"
                disabled={saving || (Boolean(privateImagePath) && !privateUploads)}
                onChange={handleImageChange}
                className="w-full rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700 shadow-sm"
              />

              {!removeImage && (localImagePreview || imageUrl || privateImagePath) && (
                <div className="mt-4 rounded-3xl bg-gray-50 p-4">
                  <AsanaImage
                    asana={{ image_url: imageFile ? localImagePreview : imageUrl, private_image_path: imageFile ? null : privateImagePath }}
                    alt="プレビュー"
                    className="h-56 w-full rounded-2xl object-contain"
                  />

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setImageFile(null)
                      setRemoveImage(Boolean(imageUrl || privateImagePath))
                    }}
                    className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-600 hover:bg-red-100"
                  >
                    画像を外す
                  </button>
                </div>
              )}
              {removeImage && (
                <p className="mt-3 text-sm text-gray-700">
                  保存すると画像が外れます。
                  <button type="button" disabled={saving} onClick={() => setRemoveImage(false)} className="ml-2 underline">
                    元に戻す
                  </button>
                </p>
              )}
            </div>

            <div>
              <label className={labelClass}>メモ</label>

              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className={textareaClass}
                rows={4}
              />
            </div>
          </section>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-2xl bg-gradient-to-r from-sky-500 to-violet-500 px-6 py-4 text-base font-bold text-white shadow-md transition hover:scale-[1.01] hover:shadow-lg disabled:opacity-50"
          >
            {saving ? '保存中...' : '変更を保存する'}
          </button>
        </form>
      </div>
    </main>
  )
}
