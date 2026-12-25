/** Shrinks a photo on the phone, before upload. Redrawing it also drops its location data. */
export const TARGET_BYTES = 150 * 1024

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))

export async function shrinkPhoto(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  try {
    for (let side = 1280; side >= 480; side = Math.round(side * 0.75)) {
      const scale = Math.min(1, side / Math.max(picture.width, picture.height))
      canvas.width = Math.max(1, Math.round(picture.width * scale))
      canvas.height = Math.max(1, Math.round(picture.height * scale))
      const context = canvas.getContext('2d')
      if (!context) break
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(picture, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.8, 0.65, 0.5]) {
        const small = await toJpeg(canvas, quality)
        if (small?.type === 'image/jpeg' && small.size <= TARGET_BYTES) return small
      }
    }
  } finally {
    picture.close()
  }
  throw new Error('could not shrink this photo')
}
