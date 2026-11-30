import { create } from 'zustand'
import { api, mediaUrl } from '../api'
import { createFader, registerAudio } from '../audioRouting'
import { clamp01 } from '../format'
import { useLibrary } from './library'
import { useUI } from './ui'

// A second track that loops quietly under the music: rain, tavern chatter, wind.

const el = new Audio()
el.loop = true
el.preload = 'auto'
registerAudio(el)
const fader = createFader(el)
let duck = 1
let action = 0

interface AmbienceStore {
  currentId: string | null
  playing: boolean
  volume: number
  play(id: string): Promise<void>
  toggle(): Promise<void>
  stop(): Promise<void>
  setVolume(volume: number): void
}

export const useAmbience = create<AmbienceStore>((set, get) => ({
  currentId: null,
  playing: false,
  volume: parseFloat(localStorage.getItem('jv.ambience.volume') ?? '0.5'),

  play: async (id) => {
    const item = useLibrary.getState().byId.get(id)
    if (!item) return
    if (get().currentId === id) return get().toggle()
    const mine = ++action
    if (!el.paused) await fader.to(0, 500)
    if (mine !== action) return
    el.src = mediaUrl(item.file)
    el.volume = 0
    set({ currentId: id, playing: true })
    void api.library.update(id, { lastUsedAt: Date.now() })
    try {
      await el.play()
    } catch {
      set({ playing: false })
      useUI.getState().toast(`Couldn't play “${item.name}”`, { tone: 'warn' })
      return
    }
    // Ambience eases in slowly.
    if (mine === action) void fader.to(get().volume * duck, 1500)
  },

  toggle: async () => {
    if (!get().currentId) return
    const mine = ++action
    if (el.paused) {
      set({ playing: true })
      el.volume = 0
      await el.play().catch(() => set({ playing: false }))
      if (mine === action) void fader.to(get().volume * duck, 800)
    } else {
      set({ playing: false })
      await fader.to(0, 700)
      if (mine === action) el.pause()
    }
  },

  stop: async () => {
    const mine = ++action
    set({ playing: false })
    await fader.to(0, 900)
    if (mine !== action) return
    el.pause()
    el.removeAttribute('src')
    el.load()
    set({ currentId: null })
  },

  setVolume: (volume) => {
    fader.cancel()
    volume = clamp01(volume)
    el.volume = volume * duck
    localStorage.setItem('jv.ambience.volume', String(volume))
    set({ volume })
  }
}))

export function setAmbienceDuck(factor: number): void {
  if (factor === duck) return
  duck = factor
  if (!el.paused && useAmbience.getState().playing) void fader.to(useAmbience.getState().volume * duck, 700)
}

useLibrary.subscribe((lib) => {
  const { currentId, stop } = useAmbience.getState()
  if (currentId && lib.loaded && !lib.byId.has(currentId)) void stop()
})
