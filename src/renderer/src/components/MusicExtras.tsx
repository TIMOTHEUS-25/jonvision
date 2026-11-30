import { CloudRainWind, Link, MonitorPlay, Pause, Play, Plus, Square, X, Zap } from 'lucide-react'
import { useState } from 'react'
import { api } from '../api'
import { useAmbience } from '../stores/ambience'
import { useLibrary } from '../stores/library'
import { playEffect, useSoundboard } from '../stores/soundboard'
import { useUI } from '../stores/ui'
import { useYouTube } from '../stores/youtube'
import { words } from '../platform'
import { Spinner, VolumeSlider } from './controls'
import { Equalizer } from './NavBar'

/** The ambience track: loops under the music with its own volume. */
export function AmbienceCard(): React.JSX.Element {
  const { currentId, playing, volume, toggle, stop, setVolume } = useAmbience()
  const track = useLibrary((s) => (currentId ? s.byId.get(currentId) : undefined))
  return (
    <section className="extra-card">
      <div className="extra-head">
        <CloudRainWind size={15} />
        <span>Ambience</span>
        {playing && <Equalizer />}
      </div>
      {track ? (
        <>
          <div className="extra-title" title={track.name}>
            {track.name}
          </div>
          <div className="row">
            <button className="icon-btn play" onClick={() => void toggle()} title={playing ? 'Pause ambience' : 'Play ambience'}>
              {playing ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <button className="icon-btn" onClick={() => void stop()} title="Stop ambience">
              <Square size={13} />
            </button>
            <div className="spacer" />
            <VolumeSlider value={volume} onChange={setVolume} compact />
          </div>
        </>
      ) : (
        <p className="extra-hint">
          A second sound that loops quietly under the music, like rain or a busy tavern. Hover a track below and press{' '}
          <CloudRainWind size={12} className="inline-icon" />, or right-click it → Play as Ambience.
        </p>
      )}
    </section>
  )
}

/** Sound-effect pads. Keys 1–9 play the first nine. */
export function SoundboardCard(): React.JSX.Element {
  const board = useLibrary((s) => s.soundboard)
  const byId = useLibrary((s) => s.byId)
  const { volume, setVolume, flash } = useSoundboard()
  const pads = board.map((id) => byId.get(id)).filter((i) => i !== undefined)
  return (
    <section className="extra-card">
      <div className="extra-head">
        <Zap size={15} />
        <span>Sound effects</span>
        <div className="spacer" />
        {pads.length > 0 && <VolumeSlider value={volume} onChange={setVolume} compact />}
      </div>
      {pads.length ? (
        <div className="pads">
          {pads.map((item, i) => (
            <button
              // Re-mounting on each hit replays the flash animation.
              key={flash?.id === item.id ? `${item.id}-${flash.at}` : item.id}
              className={'pad' + (flash?.id === item.id ? ' hit' : '')}
              onClick={() => playEffect(item.id)}
              onContextMenu={(e) => {
                e.preventDefault()
                api.library.showContextMenu([item.id], { folderId: null })
              }}
              title={`${item.name}${i < 9 ? ` (key ${i + 1})` : ''} · right-click to remove`}
            >
              {i < 9 && <kbd>{i + 1}</kbd>}
              <span>{item.name}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="extra-hint">
          One-off sounds like a door slam or a dragon’s roar. Hover a track below and press <Zap size={12} className="inline-icon" />{' '}
          to add it here; keys 1–9 play the first nine.
        </p>
      )}
    </section>
  )
}

/** Saved YouTube links. They play in a small player that stays visible on every tab. */
export function YouTubeCard(): React.JSX.Element {
  const links = useLibrary((s) => s.youtube)
  const playing = useYouTube((s) => s.playing)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)

  const add = async (): Promise<void> => {
    if (!url.trim()) return
    setBusy(true)
    try {
      const link = await api.library.addYouTube(url)
      setUrl('')
      useYouTube.getState().play(link)
    } catch (err) {
      const message = err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : ''
      useUI.getState().toast(message || 'That doesn’t look like a YouTube link.', { tone: 'warn' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="extra-card youtube-card">
      <div className="extra-head">
        <MonitorPlay size={15} />
        <span>YouTube</span>
        <span className="extra-note">Plays through {words.defaultSpeakers}</span>
      </div>
      <div className="row">
        <label className="search yt-input">
          <Link size={14} />
          <input
            value={url}
            spellCheck={false}
            placeholder="Paste a YouTube video or playlist link"
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') void add()
            }}
          />
        </label>
        <button className="btn btn-primary btn-small" onClick={() => void add()} disabled={busy}>
          {busy ? <Spinner size={12} /> : <Plus size={14} />} Add
        </button>
      </div>
      {links.length > 0 && (
        <div className="yt-list">
          {links.map((link) => (
            <div key={link.id} className={'yt-row' + (playing?.id === link.id ? ' current' : '')}>
              <button className="yt-play" onClick={() => useYouTube.getState().play(link)} title="Play">
                {playing?.id === link.id ? <Equalizer /> : <Play size={13} />}
                <span>{link.title}</span>
                {!link.videoId && <span className="muted small-text">playlist</span>}
              </button>
              <button
                className="icon-btn"
                title="Remove"
                onClick={() => {
                  if (playing?.id === link.id) useYouTube.getState().close()
                  void api.library.removeYouTube(link.id)
                }}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
