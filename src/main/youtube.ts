import { net } from 'electron'
import type { YouTubeLink } from '../shared/types'

/** Video and/or playlist id from any common YouTube link, or null if it isn't one. */
export function parseYouTube(raw: string): { videoId: string | null; listId: string | null } | null {
  const text = raw.trim()
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  let videoId: string | null = null
  let listId = url.searchParams.get('list')
  if (host === 'youtu.be') {
    videoId = url.pathname.slice(1).split('/')[0] || null
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') videoId = url.searchParams.get('v')
    else videoId = url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1] ?? null
  } else {
    return null
  }
  if (videoId && !/^[\w-]{6,20}$/.test(videoId)) videoId = null
  if (listId && !/^[\w-]{6,64}$/.test(listId)) listId = null
  return videoId || listId ? { videoId, listId } : null
}

/** Builds a saved link, looking up the title from YouTube (falls back to a generic name). */
export async function describeYouTube(raw: string): Promise<Omit<YouTubeLink, 'id' | 'addedAt'>> {
  const ids = parseYouTube(raw)
  if (!ids) throw new Error('That doesn’t look like a YouTube link.')
  const canonical = ids.videoId
    ? `https://www.youtube.com/watch?v=${ids.videoId}${ids.listId ? `&list=${ids.listId}` : ''}`
    : `https://www.youtube.com/playlist?list=${ids.listId}`
  let title = ids.videoId ? 'YouTube video' : 'YouTube playlist'
  try {
    const res = await net.fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(canonical)}`, {
      signal: AbortSignal.timeout(6000)
    })
    if (res.ok) title = ((await res.json()) as { title?: string }).title || title
  } catch {
    // Offline or blocked: keep the generic name.
  }
  return { url: canonical, title, ...ids }
}
