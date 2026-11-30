import { useMemo } from 'react'
import type { LiveState } from '../../../shared/types'
import { mediaUrl } from '../api'
import { useAudioOutput } from './audioOutput'
import { useLibrary } from './library'
import { useLive } from './live'

/**
 * The JonVision holding slide, shipped with the app (src/renderer/public). Shown
 * on the players' screen when nothing is live and no standby picture is chosen.
 * Relative, so it resolves for both windows in dev and in the packaged app.
 */
export const HOLDING_SLIDE_URL = new URL('holding.jpg', window.location.href.split('#')[0]).href

/** Everything the presentation screen needs, combined from the stores. */
export function useLiveState(): LiveState {
  const content = useLive((s) => s.content)
  const blackout = useLive((s) => s.blackout)
  const videoMuted = useLive((s) => s.videoMuted)
  const videoVolume = useLive((s) => s.videoVolume)
  const fadeMs = useLive((s) => s.fadeMs)
  const standbyFile = useLibrary((s) => {
    const item = s.standbyId ? s.byId.get(s.standbyId) : undefined
    return item?.type === 'image' && !s.missing.has(item.id) ? item.file : null
  })
  const standbyFit = useLibrary((s) => (s.standbyId ? s.byId.get(s.standbyId)?.settings.fit : undefined) ?? 'contain')
  const sinkId = useAudioOutput((s) => s.resolved.id)
  const sinkLabel = useAudioOutput((s) => s.resolved.label)

  return useMemo(
    () => ({
      content,
      standby: standbyFile
        ? { url: mediaUrl(standbyFile), fit: standbyFit }
        : { url: HOLDING_SLIDE_URL, fit: 'contain' },
      blackout,
      videoMuted,
      videoVolume,
      audioSink: { id: sinkId, label: sinkLabel },
      fadeMs
    }),
    [content, standbyFile, standbyFit, blackout, videoMuted, videoVolume, sinkId, sinkLabel, fadeMs]
  )
}
