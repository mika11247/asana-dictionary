export const privateBucket = 'asana-images-private'
export const storageImageLimit = 5 * 1024 * 1024
// Vercel Functions accept at most 4.5 MB per request.
export const uploadImageLimit = 4 * 1024 * 1024
export const uploadImageFormats = Object.freeze({
  'image/webp': 'webp',
  'image/jpeg': 'jpeg',
  'image/png': 'png',
})
