import { Music, Pause, Play, Plus, Repeat, Repeat1, SkipBack, SkipForward, Speaker } from 'lucide-react'
import { useMemo } from 'react'
import { api } from '../api'
import { LoadingArea, RenameInput, Scrubber, SearchField, Spinner, VolumeSlider } from '../components/controls'
import { Equalizer } from '../components/NavBar'
import { SoundOutputSelect } from '../components/SoundOutputSelect'
import { formatTime, plural } from '../format'
import { filterItems, useLibrary } from '../stores/library'
import { useMusic } from '../stores/music'
import { importWithDialog, useUI } from '../stores/ui'

export function MusicPage({ searchRef }: { searchRef: React.Ref<HTMLInputElement> }): React.JSX.Element {
  const items = useLibrary((s) => s.items)
  const loaded = useLibrary((s) => s.loaded)
  const importing = useUI((s) => s.progress !== null)
  const search = useUI((s) => s.musicSearch)
  const renamingId = useUI((s) => s.renamingId)
  const highlighted = useUI((s) => s.highlighted)
  const {
    currentId,
    playing,
    loading,
    time,
    duration,
    volume,
    repeat,
    play,
    toggle,
    next,
    prev,
    seek,
    setVolume,
    cycleRepeat
  } = useMusic()
  const current = useLibrary((s) => (currentId ? s.byId.get(currentId) : undefined))

  const allTracks = useMemo(() => items.filter((i) => i.type === 'audio'), [items])
  const tracks = useMemo(() => filterItems(allTracks, 'audio', search), [allTracks, search])
  const RepeatIcon = repeat === 'one' ? Repeat1 : Repeat
  const repeatTitle = repeat === 'all' ? 'Repeat all' : repeat === 'one' ? 'Repeat this track' : 'Repeat off'

  return (
    <div className="music-page">
      <div className="now-playing">
        <div className="np-art">{loading ? <Spinner size={26} delayed /> : playing ? <Equalizer /> : <Music size={34} />}</div>
        <div className="np-main">
          <div className="np-label">{current ? (playing ? 'Now playing' : 'Paused') : 'Nothing playing'}</div>
          <div className="np-title">{current?.name ?? 'Pick a track below'}</div>
          <div className="row np-scrub">
            <span className="time" data-testid="music-time">
              {formatTime(time)}
            </span>
            <Scrubber value={time} max={duration} onSeek={seek} disabled={!current} />
            <span className="time muted">{formatTime(duration)}</span>
          </div>
          <div className="row np-controls">
            <button className={'icon-btn' + (repeat !== 'off' ? ' on' : '')} onClick={cycleRepeat} title={repeatTitle}>
              <RepeatIcon size={17} />
            </button>
            <button className="icon-btn" onClick={prev} title="Previous">
              <SkipBack size={18} />
            </button>
            <button className="play-big" onClick={() => void toggle()} title={playing ? 'Pause (space)' : 'Play (space)'}>
              {loading ? <Spinner size={20} delayed /> : playing ? <Pause size={22} /> : <Play size={22} />}
            </button>
            <button className="icon-btn" onClick={next} title="Next">
              <SkipForward size={18} />
            </button>
            <div className="spacer" />
            <VolumeSlider value={volume} onChange={setVolume} />
          </div>
        </div>
        <div className="np-output">
          <Speaker size={14} />
          <span className="muted">Plays through</span>
          <SoundOutputSelect />
        </div>
      </div>

      <div className="toolbar">
        <h2 className="section-title">
          Tracks <span className="count">{allTracks.length}</span>
        </h2>
        <div className="spacer" />
        <SearchField ref={searchRef} value={search} onChange={useUI.getState().setMusicSearch} placeholder="Search  ⌘F" />
        <button className="btn btn-primary" onClick={() => void importWithDialog()}>
          {importing ? <Spinner size={13} /> : <Plus size={15} />} Import
        </button>
      </div>

      <div className="track-list">
        {!loaded ? (
          <LoadingArea />
        ) : allTracks.length === 0 ? (
          <div className="empty small">
            <p>Drop music or sound files anywhere in this window to add them.</p>
          </div>
        ) : tracks.length === 0 ? (
          <div className="empty small">
            <p>No tracks match “{search}”.</p>
          </div>
        ) : (
          tracks.map((t, i) => {
            const isCurrent = t.id === currentId
            return (
              <div
                key={t.id}
                data-track
                className={'track' + (isCurrent ? ' current' : '') + (highlighted.has(t.id) ? ' new' : '')}
                onClick={() => {
                  if (renamingId !== t.id) void play(t.id, tracks.map((x) => x.id))
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  api.library.showContextMenu([t.id], { folderId: null })
                }}
              >
                <span className="track-num">
                  {isCurrent && loading ? <Spinner size={12} delayed /> : isCurrent && playing ? <Equalizer /> : i + 1}
                </span>
                <span className="track-name">
                  {renamingId === t.id ? (
                    <RenameInput
                      initial={t.name}
                      onDone={(name) => {
                        useUI.getState().setRenaming(null)
                        if (name && name.trim() && name.trim() !== t.name) void api.library.update(t.id, { name })
                      }}
                    />
                  ) : (
                    t.name
                  )}
                </span>
                {isCurrent && !playing && <span className="muted small-text">Paused</span>}
              </div>
            )
          })
        )}
      </div>
      {tracks.length > 0 && <div className="list-foot muted">{plural(tracks.length, 'track')} · plays in this order</div>}
    </div>
  )
}
