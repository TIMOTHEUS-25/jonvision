import { EyeOff, Monitor, MonitorOff, Pause, Play, Repeat, RotateCcw, Speaker, TriangleAlert, X } from 'lucide-react'
import { useCallback } from 'react'
import type { FitMode, VideoStatus } from '../../../shared/types'
import { api } from '../api'
import { formatTime } from '../format'
import { useLibrary } from '../stores/library'
import { subscribeMirrorCommands, useLive } from '../stores/live'
import { useLiveState } from '../stores/liveState'
import { Scrubber, Segmented, Spinner, VolumeSlider } from './controls'
import { SoundOutputSelect } from './SoundOutputSelect'
import { Stage } from './Stage'

export function LivePanel(): React.JSX.Element {
  const status = useLive((s) => s.status)
  const content = useLive((s) => s.content)
  const blackout = useLive((s) => s.blackout)
  const videoStatus = useLive((s) => s.videoStatus)
  const loading = useLive((s) => s.loading)
  const { toggleBlackout, clear, setFit, reportMirrorStatus, contentReady } = useLive.getState()
  const liveItem = useLibrary((s) => (content ? s.byId.get(content.itemId) : undefined))
  const standbyItem = useLibrary((s) => (s.standbyId ? s.byId.get(s.standbyId) : undefined))
  const liveState = useLiveState()

  const connected = status.mode !== 'none'
  const ratio = status.width / status.height || 16 / 9
  const mirrorReport = useCallback((s: VideoStatus) => reportMirrorStatus(s), [reportMirrorStatus])

  return (
    <aside className="live-panel">
      <div className="panel-head">
        <span className="panel-title">On screen</span>
        <span className={'status-pill' + (connected ? ' on' : '')}>
          {connected ? <Monitor size={13} /> : <MonitorOff size={13} />}
          {connected ? status.label : 'No second screen'}
        </span>
      </div>

      <div className="mirror-wrap">
        <div className="mirror" style={{ aspectRatio: `${ratio}`, width: `min(100%, calc(34vh * ${ratio}))` }}>
          <Stage
            live={liveState}
            role="mirror"
            followStatus={connected ? videoStatus : null}
            onVideoStatus={connected ? undefined : mirrorReport}
            subscribeCommands={subscribeMirrorCommands}
            onContentReady={contentReady}
          />
          {(loading || videoStatus?.waiting) && (
            <div className="mirror-spinner" title="Loading">
              <Spinner size={14} delayed />
            </div>
          )}
          {blackout && (
            <div className="mirror-badge">
              <EyeOff size={13} /> Blacked out
            </div>
          )}
        </div>
      </div>

      {!connected && (
        <div className="hint">
          Plug a screen in with HDMI and JonVision will use it automatically. If it’s plugged in but not showing up,
          set it to <b>Extend</b> (not Mirror) in System Settings → Displays.{' '}
          <button className="link" onClick={() => api.present.setTestWindow(true)}>
            Open a test window instead
          </button>
        </div>
      )}
      {status.mode === 'test' && (
        <div className="hint">
          Showing in a test window.{' '}
          <button className="link" onClick={() => api.present.setTestWindow(false)}>
            Close it
          </button>
        </div>
      )}

      <div className="now-showing">
        <div className="now-label">
          {content?.type === 'text' ? (
            <>
              <span className="dot-live" /> Text: “{(content.text ?? '').slice(0, 60)}
              {(content.text ?? '').length > 60 ? '…' : ''}”
            </>
          ) : liveItem ? (
            <>
              <span className="dot-live" /> {liveItem.name}
            </>
          ) : standbyItem ? (
            <span className="muted">Standby: {standbyItem.name}</span>
          ) : (
            <span className="muted">JonVision holding slide</span>
          )}
        </div>

        {content && content.type !== 'text' && (
          <div className="row">
            <Segmented<FitMode>
              value={content.fit}
              onChange={setFit}
              options={[
                { value: 'contain', label: 'Fit', title: 'Show the whole picture' },
                { value: 'cover', label: 'Fill', title: 'Fill the screen (edges may be cropped)' }
              ]}
            />
          </div>
        )}

        {content?.type === 'video' && <VideoControls status={videoStatus} loop={content.loop} />}
      </div>

      <div className="big-buttons">
        <button className={'big-btn blackout' + (blackout ? ' on' : '')} onClick={toggleBlackout}>
          <EyeOff size={18} />
          <span>{blackout ? 'Show again' : 'Blackout'}</span>
          <kbd>B</kbd>
        </button>
        <button className="big-btn" onClick={clear} disabled={!content && !blackout}>
          <X size={18} />
          <span>Clear</span>
          <kbd>esc</kbd>
        </button>
      </div>

      <div className="panel-foot">
        <div className="foot-row">
          <Speaker size={14} />
          <span className="muted">Sound</span>
          <SoundOutputSelect />
        </div>
        {!standbyItem && (
          <div className="foot-tip">
            Tip: right-click a picture → “Use as Standby Screen” to show your own picture instead of the holding slide.
          </div>
        )}
      </div>
    </aside>
  )
}

function VideoControls({ status, loop }: { status: VideoStatus | null; loop: boolean }): React.JSX.Element {
  const { video, setLoop, setVideoMuted, setVideoVolume } = useLive.getState()
  const muted = useLive((s) => s.videoMuted)
  const volume = useLive((s) => s.videoVolume)
  const paused = !status || status.paused || status.ended
  const time = status?.currentTime ?? 0
  const duration = status?.duration ?? 0

  return (
    <div className="video-controls">
      {status?.error && (
        <div className="warning">
          <TriangleAlert size={14} /> {status.error}
        </div>
      )}
      <div className="row">
        <button className="icon-btn play" onClick={() => video('toggle')} title={paused ? 'Play (space)' : 'Pause (space)'}>
          {status?.waiting ? (
            <Spinner size={14} delayed />
          ) : status?.ended ? (
            <RotateCcw size={16} />
          ) : paused ? (
            <Play size={16} />
          ) : (
            <Pause size={16} />
          )}
        </button>
        <span className="time" data-testid="video-time">
          {formatTime(time)}
        </span>
        <Scrubber value={time} max={duration} onSeek={(t) => video({ seek: t })} />
        <span className="time muted">{formatTime(duration)}</span>
      </div>
      <div className="row">
        <button
          className={'toggle' + (loop ? ' on' : '')}
          onClick={() => setLoop(!loop)}
          title="Play the video on repeat"
        >
          <Repeat size={14} /> Loop
        </button>
        <div className="spacer" />
        <VolumeSlider value={volume} onChange={setVideoVolume} muted={muted} onToggleMute={() => setVideoMuted(!muted)} />
      </div>
    </div>
  )
}
