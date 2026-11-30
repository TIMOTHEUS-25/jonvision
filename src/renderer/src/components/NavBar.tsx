import { Music, NotebookPen, Pause, Play, Presentation, SkipBack, SkipForward } from 'lucide-react'
import { useLibrary } from '../stores/library'
import { useMusic } from '../stores/music'
import { Page, useUI } from '../stores/ui'
import logo from '../assets/logo.png'
import { Spinner, VolumeSlider } from './controls'

const TABS: { page: Page; label: string; icon: typeof Music; key: string }[] = [
  { page: 'present', label: 'Present', icon: Presentation, key: '⌘1' },
  { page: 'music', label: 'Music', icon: Music, key: '⌘2' },
  { page: 'notes', label: 'Notes', icon: NotebookPen, key: '⌘3' }
]

export function NavBar(): React.JSX.Element {
  const page = useUI((s) => s.page)
  const setPage = useUI((s) => s.setPage)
  return (
    <header className="titlebar">
      <div className="titlebar-left">
        <span className="wordmark">
          <img src={logo} alt="" draggable={false} />
          JonVision
        </span>
      </div>
      <nav className="nav-tabs" role="tablist">
        {TABS.map(({ page: p, label, icon: Icon, key }) => (
          <button
            key={p}
            role="tab"
            aria-selected={page === p}
            className={page === p ? 'active' : ''}
            onClick={() => setPage(p)}
            title={`${label} (${key})`}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </nav>
      <div className="titlebar-right">
        <MiniPlayer />
      </div>
    </header>
  )
}

function MiniPlayer(): React.JSX.Element {
  const { currentId, playing, loading, volume, toggle, next, prev, setVolume } = useMusic()
  const track = useLibrary((s) => (currentId ? s.byId.get(currentId) : undefined))
  const setPage = useUI((s) => s.setPage)

  if (!track) {
    return (
      <button className="mini-empty" onClick={() => setPage('music')}>
        <Music size={14} /> No music playing
      </button>
    )
  }

  return (
    <div className="mini-player">
      <button className="icon-btn" onClick={prev} title="Previous">
        <SkipBack size={15} />
      </button>
      <button className="icon-btn play" onClick={() => void toggle()} title={playing ? 'Pause music' : 'Play music'}>
        {loading ? <Spinner size={13} delayed /> : playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <button className="icon-btn" onClick={next} title="Next">
        <SkipForward size={15} />
      </button>
      <button className="mini-title" onClick={() => setPage('music')} title={track.name}>
        {playing && <Equalizer />}
        <span>{track.name}</span>
      </button>
      <VolumeSlider value={volume} onChange={setVolume} compact />
    </div>
  )
}

export function Equalizer(): React.JSX.Element {
  return (
    <span className="eq" aria-hidden>
      <i />
      <i />
      <i />
    </span>
  )
}
