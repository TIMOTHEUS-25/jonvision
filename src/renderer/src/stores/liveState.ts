import { useMemo } from 'react'
import type { LiveState } from '../../../shared/types'
import { mediaUrl } from '../api'
import { useAudioOutput } from './audioOutput'
import { useLibrary } from './library'
import { useLive } from './live'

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
      standby: standbyFile ? { url: mediaUrl(standbyFile), fit: standbyFit } : null,
      blackout,
      videoMuted,
      videoVolume,
      audioSink: { id: sinkId, label: sinkLabel },
      fadeMs
    }),
    [content, standbyFile, standbyFit, blackout, videoMuted, videoVolume, sinkId, sinkLabel, fadeMs]
  )
}
