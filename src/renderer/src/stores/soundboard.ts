import { create } from 'zustand'
import { mediaUrl } from '../api'
import { registerAudio, unregisterAudio } from '../audioRouting'
import { clamp01 } from '../format'
import { useLibrary } from './library'

// One-shot sound effects. Each press plays a fresh copy, so effects can overlap.

interface SoundboardStore {
  volume: number
  /** The pad that was just played, for a brief flash. */
  flash: { id: string; at: number } | null
  /** How many effects have been played (used by the automated check). */
  played: number
  setVolume(volume: number): void
}

export const useSoundboard = create<SoundboardStore>((set) => ({
  volume: parseFloat(localStorage.getItem('jv.sfx.volume') ?? '0.9'),
  flash: null,
  played: 0,
  setVolume: (volume) => {
    volume = clamp01(volume)
    localStorage.setItem('jv.sfx.volume', String(volume))
    set({ volume })
  }
}))

export function playEffect(id: string): void {
  const item = useLibrary.getState().byId.get(id)
  if (!item) return
  const a = new Audio(mediaUrl(item.file))
  a.volume = useSoundboard.getState().volume
  registerAudio(a)
  const done = (): void => unregisterAudio(a)
  a.addEventListener('ended', done)
  a.addEventListener('error', done)
  void a.play().catch(done)
  useSoundboard.setState((s) => ({ flash: { id, at: Date.now() }, played: s.played + 1 }))
}

// Lets automated checks confirm effects played.
Object.assign(window, {
  jvDebug: { ...(window as unknown as { jvDebug?: object }).jvDebug, sfxPlayed: () => useSoundboard.getState().played }
})

/** Keys 1–9 play the first nine pads. */
export function playPad(index: number): void {
  const id = useLibrary.getState().soundboard[index]
  if (id) playEffect(id)
}
