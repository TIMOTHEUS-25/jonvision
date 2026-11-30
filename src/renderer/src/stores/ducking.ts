import { create } from 'zustand'
import { api } from '../api'
import { setAmbienceDuck } from './ambience'
import { useLive } from './live'
import { setMusicDuck } from './music'

// While a video with sound is playing on the players' screen, music and
// ambience drop to 30% so the video can be heard, then come back.

const DUCKED = 0.3

interface DuckingStore {
  enabled: boolean
  ducked: boolean
  setEnabled(enabled: boolean): void
}

export const useDucking = create<DuckingStore>((set) => ({
  enabled: true,
  ducked: false,
  setEnabled: (enabled) => {
    set({ enabled })
    void api.settings.set({ duckMusic: enabled })
    update()
  }
}))

function update(): void {
  const live = useLive.getState()
  const v = live.videoStatus
  const ducked =
    useDucking.getState().enabled &&
    live.content?.type === 'video' &&
    !live.videoMuted &&
    !!v &&
    v.hasAudio &&
    !v.paused &&
    !v.ended
  const factor = ducked ? DUCKED : 1
  setMusicDuck(factor)
  setAmbienceDuck(factor)
  if (useDucking.getState().ducked !== ducked) useDucking.setState({ ducked })
}

export async function initDucking(): Promise<void> {
  const settings = await api.settings.get()
  useDucking.setState({ enabled: settings.duckMusic !== false })
  useLive.subscribe(update)
  update()
}
