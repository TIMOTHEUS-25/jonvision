import { useCallback, useEffect, useRef, useState } from 'react'
import type { LiveContent, LiveState, VideoCommand, VideoStatus } from '../../../shared/types'
import { clamp01 } from '../format'
import { HOLDING_SLIDE_URL } from '../stores/liveState'

// Renders what the players see. Used full size in the output window and
// scaled down as the live mirror. New content fades in over the old.

interface StageProps {
  live: LiveState
  role: 'output' | 'mirror'
  /** Audio output for video sound (output window only). */
  sinkId?: string
  /** Mirror only: the output's playback position to stay in sync with. */
  followStatus?: VideoStatus | null
  /** Reports playback of the live video. */
  onVideoStatus?: (status: VideoStatus) => void
  subscribeCommands?: (cb: (cmd: VideoCommand) => void) => () => void
  /** Called when newly shown content has loaded (showId, or null for standby/black). */
  onContentReady?: (showId: number | null) => void
}

interface Layer {
  uid: number
  vkey: string
  content: LiveContent | null
  standby: LiveState['standby']
  ready: boolean
}

const visualKey = (live: LiveState): string =>
  live.content ? `c${live.content.showId}` : `s${live.standby?.url ?? ''}`

let layerUid = 0

export function Stage({
  live,
  role,
  sinkId,
  followStatus,
  onVideoStatus,
  subscribeCommands,
  onContentReady
}: StageProps): React.JSX.Element {
  const vkey = visualKey(live)
  const fadeMs = live.fadeMs
  const [layers, setLayers] = useState<Layer[]>(() => [
    { uid: ++layerUid, vkey, content: live.content, standby: live.standby, ready: false }
  ])

  // Something new to show: stack a layer on top. It fades in once loaded.
  useEffect(() => {
    setLayers((prev) =>
      prev[prev.length - 1]?.vkey === vkey
        ? prev
        : [...prev, { uid: ++layerUid, vkey, content: live.content, standby: live.standby, ready: false }]
    )
    // Only a new key means a new layer; fit/loop changes update the top layer in place.
  }, [vkey])

  const readyCallback = useRef(onContentReady)
  readyCallback.current = onContentReady

  const markReady = useCallback(
    (uid: number, showId: number | null) => {
      readyCallback.current?.(showId)
      setLayers((prev) => prev.map((l) => (l.uid === uid && !l.ready ? { ...l, ready: true } : l)))
      // Once the fade is done, drop everything underneath.
      window.setTimeout(() => {
        setLayers((prev) => {
          const idx = prev.findIndex((l) => l.uid === uid)
          return idx > 0 ? prev.slice(idx) : prev
        })
      }, fadeMs + 80)
    },
    [fadeMs]
  )

  return (
    <div className={`stage stage-${role}`} style={{ ['--fade' as string]: `${fadeMs}ms` }}>
      {layers.map((layer, i) => {
        const isTop = i === layers.length - 1
        // The top layer follows live changes (fit, loop); older ones keep their snapshot.
        const current = isTop && layer.vkey === vkey
        const content = current ? live.content : layer.content
        const standby = current ? live.standby : layer.standby
        return (
          <div key={layer.uid} className={'stage-layer' + (layer.ready ? ' ready' : '')}>
            {content?.type === 'image' && (
              <StageImage url={content.url} fit={content.fit} onReady={() => markReady(layer.uid, content.showId)} />
            )}
            {content?.type === 'video' && (
              <StageVideo
                content={content}
                active={isTop}
                role={role}
                muted={role === 'mirror' || live.videoMuted || !isTop}
                volume={live.videoVolume}
                sinkId={sinkId}
                followStatus={followStatus}
                onStatus={onVideoStatus}
                subscribeCommands={subscribeCommands}
                onReady={() => markReady(layer.uid, content.showId)}
              />
            )}
            {content?.type === 'text' && (
              <StageText text={content.text ?? ''} onReady={() => markReady(layer.uid, content.showId)} />
            )}
            {!content && standby && (
              <StageImage url={standby.url} fit={standby.fit} onReady={() => markReady(layer.uid, null)} />
            )}
            {!content && !standby && <Blank onReady={() => markReady(layer.uid, null)} />}
          </div>
        )
      })}
      <div className={'stage-blackout' + (live.blackout ? ' on' : '')} />
    </div>
  )
}

/** Text from a note (a handout, a letter, a title card), set large over the holding slide. */
function StageText({ text, onReady }: { text: string; onReady: () => void }): React.JSX.Element {
  const ready = useRef(onReady)
  useEffect(() => ready.current(), [])
  const n = text.length
  // Shorter text, bigger letters. Sizes are relative to the screen, so the preview matches.
  const size = n <= 40 ? 6.4 : n <= 120 ? 4.6 : n <= 300 ? 3.5 : n <= 600 ? 2.7 : 2.1
  return (
    <div className="stage-text" style={{ backgroundImage: `url("${HOLDING_SLIDE_URL}")` }}>
      <div className="stage-text-inner" style={{ fontSize: `${size}cqw` }}>
        {text
          .split(/\n+/)
          .filter((p) => p.trim())
          .map((p, i) => (
            <p key={i}>{p}</p>
          ))}
      </div>
    </div>
  )
}

function Blank({ onReady }: { onReady: () => void }): null {
  const ready = useRef(onReady)
  useEffect(() => ready.current(), [])
  return null
}

function StageImage({ url, fit, onReady }: { url: string; fit: string; onReady: () => void }): React.JSX.Element {
  const done = useRef(false)
  const finish = (): void => {
    if (done.current) return
    done.current = true
    onReady()
  }
  return (
    <img
      src={url}
      alt=""
      draggable={false}
      style={{ objectFit: fit as 'contain' | 'cover' }}
      // Decode before fading in so big maps don't stutter mid-fade.
      onLoad={(e) => void e.currentTarget.decode().catch(() => {}).finally(finish)}
      onError={finish}
    />
  )
}

function describeError(err: MediaError): string {
  if (err.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) return "This video's format can't be played. MP4 works best."
  if (err.code === MediaError.MEDIA_ERR_DECODE) return 'This video could not be decoded.'
  return 'This video could not be loaded.'
}

interface StageVideoProps {
  content: LiveContent
  active: boolean
  role: 'output' | 'mirror'
  muted: boolean
  volume: number
  sinkId?: string
  followStatus?: VideoStatus | null
  onStatus?: (status: VideoStatus) => void
  subscribeCommands?: (cb: (cmd: VideoCommand) => void) => () => void
  onReady: () => void
}

function StageVideo({
  content,
  active,
  role,
  muted,
  volume,
  sinkId,
  followStatus,
  onStatus,
  subscribeCommands,
  onReady
}: StageVideoProps): React.JSX.Element {
  const ref = useRef<HTMLVideoElement>(null)
  const readyRef = useRef(false)
  const { showId } = content

  const finish = (): void => {
    if (readyRef.current) return
    readyRef.current = true
    onReady()
  }

  useEffect(() => {
    if (ref.current) ref.current.muted = muted
  }, [muted])

  useEffect(() => {
    if (ref.current) ref.current.volume = clamp01(volume)
  }, [volume])

  useEffect(() => {
    const el = ref.current as (HTMLVideoElement & { setSinkId?: (id: string) => Promise<void> }) | null
    if (role !== 'output' || sinkId === undefined || !el?.setSinkId) return
    el.setSinkId(sinkId).catch((err) => console.warn('Could not route video sound', err))
  }, [role, sinkId])

  // Play / pause / seek from the operator.
  useEffect(() => {
    if (!active || !subscribeCommands) return
    return subscribeCommands((cmd) => {
      const el = ref.current
      if (!el || cmd.showId !== showId) return
      if (cmd.type === 'play') {
        if (el.ended) el.currentTime = 0
        void el.play().catch(() => {})
      } else if (cmd.type === 'pause') {
        el.pause()
      } else {
        el.currentTime = cmd.time
      }
    })
  }, [active, subscribeCommands, showId])

  // Report position so the operator can show time and a scrubber.
  useEffect(() => {
    const el = ref.current
    if (!el || !active || !onStatus) return
    let last = 0
    const emit = (force: boolean): void => {
      const now = performance.now()
      if (!force && now - last < 200) return
      last = now
      onStatus({
        showId,
        currentTime: el.currentTime,
        duration: Number.isFinite(el.duration) ? el.duration : 0,
        paused: el.paused,
        ended: el.ended,
        waiting: !el.paused && !el.ended && el.readyState < HTMLMediaElement.HAVE_FUTURE_DATA,
        hasAudio: ((el as HTMLVideoElement & { webkitAudioDecodedByteCount?: number }).webkitAudioDecodedByteCount ?? 0) > 0,
        error: el.error ? describeError(el.error) : null
      })
    }
    const onTime = (): void => emit(false)
    const onChange = (): void => emit(true)
    const events = ['play', 'pause', 'ended', 'loadedmetadata', 'durationchange', 'error', 'seeked', 'seeking', 'waiting', 'playing', 'canplay', 'stalled']
    el.addEventListener('timeupdate', onTime)
    events.forEach((ev) => el.addEventListener(ev, onChange))
    emit(true)
    return () => {
      el.removeEventListener('timeupdate', onTime)
      events.forEach((ev) => el.removeEventListener(ev, onChange))
    }
  }, [active, onStatus, showId])

  // Mirror: follow the output's position.
  useEffect(() => {
    const el = ref.current
    if (!el || !active || !followStatus || followStatus.showId !== showId) return
    if (Math.abs(el.currentTime - followStatus.currentTime) > 0.5) el.currentTime = followStatus.currentTime
    if (followStatus.paused && !el.paused) el.pause()
    else if (!followStatus.paused && el.paused) void el.play().catch(() => {})
  }, [followStatus, active, showId])

  return (
    <video
      ref={ref}
      src={content.url}
      autoPlay
      playsInline
      muted={muted}
      loop={content.loop}
      style={{ objectFit: content.fit }}
      onLoadedData={finish}
      onError={finish}
    />
  )
}
