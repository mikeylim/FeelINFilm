export const profileNameLimit = 60
export const topMovieLimit = 10

const avatarLimit = 65536
const avatarPattern = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/
export const profileAvatarTypes = ['image/jpeg', 'image/png', 'image/webp']

function cleanText(value, limit) {
  return typeof value === 'string' ? Array.from(value.trim()).slice(0, limit).join('') : ''
}

export function profileNames(first, last) {
  const clean = value => cleanText(value, profileNameLimit).replace(/\s+/gu, ' ').trim()
  return { first_name: clean(first), last_name: clean(last) }
}

export function profileAvatar(value) {
  return typeof value === 'string' && value.length <= avatarLimit && avatarPattern.test(value) ? value : null
}

export function topMovieCards(movies, limit = topMovieLimit) {
  if (!Array.isArray(movies)) return []
  const distinct = new Map()
  for (const movie of movies) {
    if (distinct.size === limit) break
    if (!Number.isSafeInteger(movie?.id) || movie.id < 1 || distinct.has(movie.id)) continue
    const title = cleanText(movie.title, 240)
    if (!title) continue
    const titles = Object.fromEntries(['en', 'ko', 'fr'].flatMap(locale => {
      const value = cleanText(movie.titles?.[locale], 240)
      return value ? [[locale, value]] : []
    }))
    const poster = /^https:\/\/image\.tmdb\.org\/t\/p\/w[0-9]+\/[\w.-]+$/.test(movie.poster) ? movie.poster : ''
    const date = /^\d{4}-\d{2}-\d{2}$/.test(movie.date) ? movie.date : ''
    distinct.set(movie.id, { id: movie.id, title, titles, date, poster })
  }
  return [...distinct.values()]
}

export async function prepareProfileAvatar(file) {
  if (!profileAvatarTypes.includes(file.type) || file.size > 8 * 1024 * 1024) {
    throw new Error('Choose a JPG, PNG, or WebP image of up to 8 MB.')
  }
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const context = canvas.getContext('2d')
    const size = Math.min(bitmap.width, bitmap.height)
    context.fillStyle = '#edf2e9'
    context.fillRect(0, 0, 256, 256)
    context.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, 256, 256)
    const avatar = profileAvatar(canvas.toDataURL('image/jpeg', 0.86)) || profileAvatar(canvas.toDataURL('image/jpeg', 0.65))
    if (avatar) return avatar
  } catch {
    // Invalid or unsupported image data.
  } finally {
    bitmap?.close()
  }
  throw new Error('This photo couldn’t be opened. Choose another image.')
}
