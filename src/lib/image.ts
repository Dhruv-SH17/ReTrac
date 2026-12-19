const MAX_SIDE = 1600
// A PNG still larger than this after resizing is a photo, not a screenshot.
const MAX_LOSSLESS_BYTES = 1.5 * 1024 * 1024

const encode = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process this image'))), type, quality),
  )

/** Fits an image within 1600px. Screenshots (PNG) stay lossless; photos become high quality WebP. */
export async function compress(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(`${file.name} is not an image this browser can read`)
  })
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  if (file.type === 'image/png') {
    const png = await encode(canvas, 'image/png')
    if (png.size <= MAX_LOSSLESS_BYTES) return png
  }
  const webp = await encode(canvas, 'image/webp', 0.9)
  // Browsers that cannot write WebP silently return PNG instead.
  return webp.type === 'image/webp' ? webp : encode(canvas, 'image/jpeg', 0.9)
}
