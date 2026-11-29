import sharp from 'sharp'
import { uploadImageFormats } from './asana-image-config.mjs'

export async function normalizeWebp(bytes, mime = 'image/webp') {
  if (!Object.hasOwn(uploadImageFormats, mime)) throw new Error('Unsupported image type')
  const image = sharp(bytes, { limitInputPixels: 4096 * 4096, failOn: 'warning' })
  const metadata = await image.metadata()
  if (metadata.format !== uploadImageFormats[mime] || (metadata.pages ?? 1) !== 1) {
    throw new Error('Expected a single image matching the declared MIME type')
  }
  return image.webp({ quality: 85 }).toBuffer()
}
