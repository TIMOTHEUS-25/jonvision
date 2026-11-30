import { create } from 'zustand'
import type { DisplayStatus, FitMode, LiveContent, MediaItem, VideoCommand, VideoStatus } from '../../../shared/types'
import { api, mediaUrl } from '../api'
import { clamp01 } from '../format'
import { useLibrary } from './library'
import { useMusic } from './music'

// Video commands go to the output window over IPC and to the live mirror in
// this window, so both stay in step (and the mirror can stand in when no
// second screen is connected).
type CommandListener = (cmd: VideoCommand) => void
const mirrorListeners = new Set<CommandListener>()
export function subscribeMirrorCommands(cb: CommandListener): () => void {
  mirrorListeners.add(cb)
  return () => {
    mirrorListeners.delete(cb)
  }
}
function sendVideoCommand(cmd: VideoCommand): void {
  mirrorListeners.forEach((l) => l(cmd))
  api.present.sendVideoCommand(cmd)
}

let showCounter = 0

interface LiveStore {
  content: LiveContent | null
  blackout: boolean
  videoMuted: boolean
  videoVolume: number
  fadeMs: number
  status: DisplayStatus
  videoStatus: VideoStatus | null
  /** True from sending something live until it has loaded. */
  loading: boolean
  init(): Promise<void>
  /** What a click on a library item does: pictures and video go live, music plays. */
  activate(item: MediaItem, list: MediaItem[]): void
  goLive(item: MediaItem): void
  /** Shows text (a handout or read-aloud passage) on the players' screen. */
  showText(text: string): void
  clear(): void
  toggleBlackout(): void
  setFit(fit: FitMode): void
  setLoop(loop: boolean): void
  setVideoMuted(muted: boolean): void
  setVideoVolume(volume: number): void
  video(cmd: 'play' | 'pause' | 'toggle' | { seek: number }): void
  step(dir: 1 | -1, list: MediaItem[]): void
  reportMirrorStatus(status: VideoStatus): void
  contentReady(showId: number | null): void
}

export const useLive = create<LiveStore>((set, get) => ({
  content: null,
  blackout: false,
  videoMuted: false,
  videoVolume: 1,
  fadeMs: 500,
  status: { mode: 'none', label: null, width: 16, height: 9, displayCount: 1 },
  videoStatus: null,
  loading: false,

  init: async () => {
    api.present.onStatus((status) => set({ status }))
    api.present.onVideoStatus((s) => {
      const { status, content } = get()
      if (status.mode !== 'none' && content?.showId === s.showId) set({ videoStatus: s })
    })
    const [status, settings] = await Promise.all([api.present.getStatus(), api.settings.get()])
    set({ status, fadeMs: settings.fadeMs })
  },

  activate: (item, list) => {
    if (item.type === 'audio') {
      const queue = list.filter((i) => i.type === 'audio').map((i) => i.id)
      void useMusic.getState().play(item.id, queue.length ? queue : undefined)
    } else {
      get().goLive(item)
    }
  },

  goLive: (item) => {
    if (item.type === 'audio') return
    const { content, blackout } = get()
    if (content?.itemId === item.id) {
      // Clicking what's already live never restarts it; it only lifts a blackout.
      if (blackout) set({ blackout: false })
      return
    }
    set({
      content: {
        showId: ++showCounter,
        itemId: item.id,
        type: item.type,
        url: mediaUrl(item.file),
        fit: item.settings.fit,
        loop: item.settings.loop
      },
      blackout: false,
      videoStatus: null,
      loading: true
    })
    void api.library.update(item.id, { lastUsedAt: Date.now() })
  },

  showText: (text) =>
    set({
      content: { showId: ++showCounter, itemId: '', type: 'text', url: '', fit: 'contain', loop: false, text },
      blackout: false,
      videoStatus: null,
      loading: true
    }),

  clear: () => set({ content: null, blackout: false, videoStatus: null, loading: false }),

  toggleBlackout: () => set({ blackout: !get().blackout }),

  setFit: (fit) => {
    const { content } = get()
    if (!content) return
    set({ content: { ...content, fit } })
    const item = useLibrary.getState().byId.get(content.itemId)
    if (item) void api.library.update(item.id, { settings: { ...item.settings, fit } })
  },

  setLoop: (loop) => {
    const { content } = get()
    if (!content) return
    set({ content: { ...content, loop } })
    const item = useLibrary.getState().byId.get(content.itemId)
    if (item) void api.library.update(item.id, { settings: { ...item.settings, loop } })
  },

  setVideoMuted: (videoMuted) => set({ videoMuted }),
  setVideoVolume: (v) => set({ videoVolume: clamp01(v) }),

  video: (cmd) => {
    const { content, videoStatus } = get()
    if (content?.type !== 'video') return
    const showId = content.showId
    if (cmd === 'toggle') {
      cmd = !videoStatus || videoStatus.paused || videoStatus.ended ? 'play' : 'pause'
    }
    if (cmd === 'play') sendVideoCommand({ type: 'play', showId })
    else if (cmd === 'pause') sendVideoCommand({ type: 'pause', showId })
    else sendVideoCommand({ type: 'seek', showId, time: cmd.seek })
  },

  step: (dir, list) => {
    const visual = list.filter((i) => i.type !== 'audio')
    if (!visual.length) return
    const idx = visual.findIndex((i) => i.id === get().content?.itemId)
    const nextIdx = idx === -1 ? (dir === 1 ? 0 : visual.length - 1) : idx + dir
    if (nextIdx >= 0 && nextIdx < visual.length) get().goLive(visual[nextIdx])
  },

  reportMirrorStatus: (s) => {
    const { status, content } = get()
    if (status.mode === 'none' && content?.showId === s.showId) set({ videoStatus: s })
  },

  contentReady: (showId) => {
    if (get().loading && showId !== null && showId === get().content?.showId) set({ loading: false })
  }
}))

// If the live item is removed from the library, take it off the screen.
useLibrary.subscribe((lib) => {
  const { content } = useLive.getState()
  if (content && lib.loaded && !lib.byId.has(content.itemId)) useLive.getState().clear()
})
