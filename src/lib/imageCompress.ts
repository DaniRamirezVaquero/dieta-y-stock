import { fitSize, PHOTO_JPEG_QUALITY, PHOTO_MAX_SIDE } from '@/lib/progressPhotos'

// Reduce una foto en el móvil antes de subirla: lado largo ≤ 1280 px y JPEG de calidad 0,8. Se dibuja en un canvas
// (que además aplica la orientación EXIF con `imageOrientation: 'from-image'`). Falla con un mensaje en español.
export const COMPRESS_ERROR = 'No hemos podido leer esa foto. Prueba con otra.'

export async function compressImage(file: Blob, maxSide = PHOTO_MAX_SIDE, quality = PHOTO_JPEG_QUALITY): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error(COMPRESS_ERROR)
  }
  try {
    const { width, height } = fitSize(bitmap.width, bitmap.height, maxSide)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error(COMPRESS_ERROR)
    context.drawImage(bitmap, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (!blob) throw new Error(COMPRESS_ERROR)
    return blob
  } finally {
    bitmap.close()
  }
}
