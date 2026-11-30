import { create } from 'zustand'
import type { YouTubeLink } from '../../../shared/types'
import { useMusic } from './music'

interface YouTubeStore {
  playing: YouTubeLink | null
  play(link: YouTubeLink): void
  close(): void
}

export const useYouTube = create<YouTubeStore>((set) => ({
  playing: null,
  play: (link) => {
    // One soundtrack at a time: pause JonVision's own music.
    if (useMusic.getState().playing) void useMusic.getState().toggle()
    set({ playing: link })
  },
  close: () => set({ playing: null })
}))

/** The embeddable player address for a saved link. */
export function embedUrl(link: YouTubeLink): string {
  const base = 'https://www.youtube-nocookie.com/embed/'
  const params = 'autoplay=1&rel=0&modestbranding=1'
  if (link.videoId && link.listId) return `${base}${link.videoId}?list=${link.listId}&${params}`
  if (link.videoId) return `${base}${link.videoId}?${params}`
  return `${base}videoseries?list=${link.listId}&${params}`
}
