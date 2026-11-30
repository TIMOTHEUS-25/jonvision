import { create } from 'zustand'
import { api, mediaUrl } from '../api'
import { clamp01 } from '../format'
import { useLibrary } from './library'
import { useUI } from './ui'

export type Repeat = 'all' | 'one' | 'off'

interface MusicStore {
  currentId: string | null
  queue: string[]
  playing: boolean
  /** Waiting for the track to start (or buffering). */
  loading: boolean
  time: number
  duration: number
  volume: number
  repeat: Repeat
  play(id: string, queue?: string[]): Promise<void>
  toggle(): Promise<void>
  next(): void
  prev(): void
  seek(time: number): void
  setVolume(volume: number): void
  cycleRepeat(): void
  stop(): void
}

// One audio element for the whole app, outside React, so music keeps playing
// whatever page is showing.
const audio = new Audio()
audio.preload = 'auto'

const stored = (key: string, fallback: string): string => localStorage.getItem(`jv.music.${key}`) ?? fallback

// Fades run on timers, not animation frames, so they finish even when the window is hidden.
let fadeTimer: number | null = null
function fadeTo(target: number, ms: number): Promise<void> {
  if (fadeTimer !== null) window.clearInterval(fadeTimer)
  const from = audio.volume
  const start = performance.now()
  return new Promise((resolve) => {
    fadeTimer = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - start) / ms)
      audio.volume = clamp01(from + (target - from) * t)
      if (t >= 1) {
        window.clearInterval(fadeTimer!)
        fadeTimer = null
        resolve()
      }
    }, 16)
  })
}
function cancelFade(): void {
  if (fadeTimer !== null) window.clearInterval(fadeTimer)
  fadeTimer = null
}

// Each user action bumps this; async work checks it to avoid acting on stale intent.
let action = 0
// Whether the user wants music playing. A track ending mid-fade-out must not
// undo a pause, so auto-advance checks this rather than the element's state.
let wantPlaying = false

export const useMusic = create<MusicStore>((set, get) => ({
  currentId: null,
  queue: [],
  playing: false,
  loading: false,
  time: 0,
  duration: 0,
  volume: parseFloat(stored('volume', '0.8')),
  repeat: stored('repeat', 'all') as Repeat,

  play: async (id, queue) => {
    const item = useLibrary.getState().byId.get(id)
    if (!item) return
    const mine = ++action
    const { currentId } = get()

    if (currentId === id && audio.src) {
      // Clicking the current track toggles it.
      return get().toggle()
    }
    wantPlaying = true
    if (!audio.paused) {
      await fadeTo(0, 250)
      if (mine !== action) return
    }

    set({
      currentId: id,
      queue: queue ?? (get().queue.includes(id) ? get().queue : [id]),
      time: 0,
      duration: 0,
      playing: true,
      loading: true
    })
    audio.src = mediaUrl(item.file)
    audio.loop = get().repeat === 'one'
    void api.library.update(id, { lastUsedAt: Date.now() })
    audio.volume = 0
    try {
      await audio.play()
      if (mine === action) set({ loading: false })
    } catch (err) {
      if (mine !== action) return
      console.warn('Music failed to play', err)
      set({ playing: false, loading: false })
      useUI.getState().toast(`Couldn't play “${item.name}”`, { tone: 'warn' })
      return
    }
    if (mine === action) void fadeTo(get().volume, 400)
  },

  toggle: async () => {
    const { currentId, queue } = get()
    if (!currentId || !audio.src) {
      const first = queue[0] ?? useLibrary.getState().items.find((i) => i.type === 'audio')?.id
      if (first) await get().play(first)
      return
    }
    const mine = ++action
    if (audio.paused) {
      wantPlaying = true
      set({ playing: true })
      audio.volume = 0
      try {
        await audio.play()
      } catch {
        set({ playing: false })
        return
      }
      if (mine === action) void fadeTo(get().volume, 300)
    } else {
      wantPlaying = false
      set({ playing: false })
      await fadeTo(0, 300)
      if (mine === action) audio.pause()
    }
  },

  next: () => {
    const { queue, currentId, repeat } = get()
    if (!queue.length) return
    const idx = queue.indexOf(currentId ?? '')
    if (idx === queue.length - 1 && repeat === 'off') return get().stop()
    void get().play(queue[(idx + 1) % queue.length])
  },

  prev: () => {
    const { queue, currentId } = get()
    if (audio.currentTime > 3 || queue.length < 2) {
      audio.currentTime = 0
      return
    }
    const idx = queue.indexOf(currentId ?? '')
    void get().play(queue[(idx - 1 + queue.length) % queue.length])
  },

  seek: (time) => {
    if (audio.src) audio.currentTime = time
  },

  setVolume: (volume) => {
    cancelFade()
    volume = clamp01(volume)
    audio.volume = volume
    localStorage.setItem('jv.music.volume', String(volume))
    set({ volume })
  },

  cycleRepeat: () => {
    const repeat: Repeat = get().repeat === 'all' ? 'one' : get().repeat === 'one' ? 'off' : 'all'
    audio.loop = repeat === 'one'
    localStorage.setItem('jv.music.repeat', repeat)
    set({ repeat })
  },

  stop: () => {
    ++action
    wantPlaying = false
    cancelFade()
    audio.pause()
    audio.currentTime = 0
    set({ playing: false, loading: false, time: 0 })
  }
}))

audio.addEventListener('timeupdate', () => useMusic.setState({ time: audio.currentTime }))
audio.addEventListener('durationchange', () =>
  useMusic.setState({ duration: Number.isFinite(audio.duration) ? audio.duration : 0 })
)
audio.addEventListener('pause', () => useMusic.setState({ playing: false, loading: false }))
audio.addEventListener('play', () => useMusic.setState({ playing: true }))
audio.addEventListener('waiting', () => useMusic.setState({ loading: true }))
audio.addEventListener('playing', () => useMusic.setState({ loading: false }))
audio.addEventListener('error', () => useMusic.setState({ loading: false }))

// Lets automated checks confirm where music is routed.
Object.assign(window, { jvDebug: { musicSinkId: () => (audio as HTMLAudioElement & { sinkId?: string }).sinkId ?? '' } })
audio.addEventListener('ended', () => {
  if (wantPlaying) useMusic.getState().next()
})

// Stop if the playing track is removed from the library.
useLibrary.subscribe((lib) => {
  const { currentId } = useMusic.getState()
  if (currentId && !lib.byId.has(currentId)) {
    useMusic.getState().stop()
    audio.removeAttribute('src')
    audio.load()
    useMusic.setState({ currentId: null, duration: 0 })
  }
})

/** Routes music to an audio output ('' = Mac default). */
export function setMusicSink(id: string): void {
  const el = audio as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }
  el.setSinkId?.(id).catch((err) => {
    console.warn('Could not switch music output', err)
    void el.setSinkId?.('')
  })
}
