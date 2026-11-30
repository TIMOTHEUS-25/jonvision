import { useCallback, useEffect, useState } from 'react'
import type { LiveState, VideoCommand, VideoStatus } from '../../shared/types'
import { api } from './api'
import { Stage } from './components/Stage'

/** The players' screen: just the stage, edge to edge. */
export function OutputApp(): React.JSX.Element {
  const [live, setLive] = useState<LiveState | null>(null)
  const [sinkId, setSinkId] = useState('')

  useEffect(() => {
    let alive = true
    void api.present.getLive().then((s) => {
      if (alive && s) setLive((prev) => prev ?? s)
    })
    const off = api.present.onLive(setLive)
    return () => {
      alive = false
      off()
    }
  }, [])

  // Device ids can differ between windows, so look the chosen output up here too.
  const targetId = live?.audioSink.id ?? ''
  const targetLabel = live?.audioSink.label ?? ''
  useEffect(() => {
    let cancelled = false
    const resolve = async (): Promise<void> => {
      if (!targetId) return setSinkId('')
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput')
      const match = devices.find((d) => d.deviceId === targetId) ?? devices.find((d) => d.label === targetLabel)
      if (!cancelled) setSinkId(match?.deviceId ?? '')
    }
    void resolve()
    navigator.mediaDevices.addEventListener('devicechange', resolve)
    return () => {
      cancelled = true
      navigator.mediaDevices.removeEventListener('devicechange', resolve)
    }
  }, [targetId, targetLabel])

  const subscribe = useCallback((cb: (cmd: VideoCommand) => void) => api.present.onVideoCommand(cb), [])
  const report = useCallback((s: VideoStatus) => api.present.sendVideoStatus(s), [])

  return (
    <div className="output-root">
      {live && <Stage live={live} role="output" sinkId={sinkId} onVideoStatus={report} subscribeCommands={subscribe} />}
    </div>
  )
}
