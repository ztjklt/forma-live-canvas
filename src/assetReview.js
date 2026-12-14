// Always decode and redraw a single user-selected local file. The upload
// excludes metadata, file names, animated frames and all session context.
const supported = /^data:image\/(?:png|jpeg|webp|avif|gif);base64,/i
export const canReview = (src) => supported.test(src)

async function decoded(src) {
  const image = new Image()
  image.src = src
  await image.decode()
  const { naturalWidth: w, naturalHeight: h } = image
  if (!w || !h || w * h > 32000000) throw Error('图片尺寸不合适')
  return image
}

export async function imageAspect(src) {
  const image = await decoded(src)
  return image.naturalWidth / image.naturalHeight
}

export async function previewForReview(src) {
  if (!canReview(src)) throw Error('请选择本机图片')
  const image = await decoded(src)
  const canvas = document.createElement('canvas')
  const { naturalWidth: w, naturalHeight: h } = image
  const scale = Math.min(1, 960 / Math.max(w, h))
  canvas.width = Math.ceil(w * scale)
  canvas.height = Math.ceil(h * scale)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  for (const quality of [0.84, 0.65]) {
    const preview = canvas.toDataURL('image/jpeg', quality)
    if (preview.startsWith('data:image/jpeg;base64,') && preview.length * 0.75 <= 1024 * 1024) return preview
  }
  throw Error('无法将预览图压缩到 1 MB 以内，请换一张图片')
}

const short = (value, limit) =>
  typeof value === 'string' ? Array.from(value.trim()).slice(0, limit).join('') : ''

export async function reviewAsset(src, send, preview = previewForReview) {
  const image = await preview(src)
  const result = await send('asset-review', { provider: 'gemini', image })
  const caption = short(result?.caption, 10)
  const style = short(result?.style, 12)
  const tags = Array.isArray(result?.tags)
    ? result.tags
        .map((t) => short(t, 20))
        .filter((t) => t.length >= 2)
        .slice(0, 10)
    : []
  if (!caption || !style || !tags.length) throw Error('识别结果不完整，请手动填写')
  return { caption, style, keywords: [...new Set(tags)].join('，') }
}
