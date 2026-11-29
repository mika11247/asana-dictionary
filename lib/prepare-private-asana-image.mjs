import { uploadImageFormats, uploadImageLimit } from './asana-image-config.mjs'

export async function preparePrivateAsanaImage(file) {
  const image = new Image()
  let url
  try {
    url = URL.createObjectURL(file)
    await new Promise((resolve, reject) => {
      image.onload = resolve
      image.onerror = reject
      image.src = url
    })
    if (!image.naturalWidth || !image.naturalHeight) throw new Error()
  } catch {
    throw new Error('画像を読み込めませんでした。別の画像をお試しください。')
  } finally {
    if (url) URL.revokeObjectURL(url)
  }

  let blob
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight))
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
    const encode = type => new Promise(resolve => canvas.toBlob(resolve, type, 0.8))
    blob = await encode('image/webp')
    if (!blob?.size || !Object.hasOwn(uploadImageFormats, blob.type) || blob.size > uploadImageLimit) {
      blob = await encode('image/jpeg')
    }
    if (!blob?.size || !Object.hasOwn(uploadImageFormats, blob.type)) throw new Error()
  } catch {
    throw new Error('画像を保存用に変換できませんでした。別の画像をお試しください。')
  }
  if (blob.size > uploadImageLimit) throw new Error('画像の容量が4 MiBの上限を超えています。')
  return blob
}
