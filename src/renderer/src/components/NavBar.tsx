import { EyeOff, Music, NotebookPen, Pause, Play, Presentation, SkipBack, SkipForward, X } from 'lucide-react'
import { useLibrary } from '../stores/library'
import { useLive } from '../stores/live'
import { useMusic } from '../stores/music'
import { Page, useUI } from '../stores/ui'
import logo from '../assets/logo.png'
import { kb } from '../platform'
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
        {page !== 'present' && <LiveMini />}
      </div>
      <nav className="nav-tabs" role="tablist">
        {TABS.map(({ page: p, label, icon: Icon, key }) => (
          <button
            key={p}
            role="tab"
            aria-selected={page === p}
            className={page === p ? 'active' : ''}
            onClick={() => setPage(p)}
            title={`${label} (${kb(key)})`}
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

/** On the Music and Notes pages: what's on the players' screen, with Blackout and Clear to hand. */
function LiveMini(): React.JSX.Element | null {
  const content = useLive((s) => s.content)
  const blackout = useLive((s) => s.blackout)
  const connected = useLive((s) => s.status.mode !== 'none')
  const name = useLibrary((s) => (content ? s.byId.get(content.itemId)?.name : undefined))
  const { toggleBlackout, clear } = useLive.getState()
  if (!connected || (!content && !blackout)) return null
  return (
    <div className="live-mini">
      <span className={'live-mini-dot' + (blackout ? ' off' : '')} />
      <button className="live-mini-name" onClick={() => useUI.getState().setPage('present')} title="Go to Present">
        {blackout ? 'Blacked out' : content?.type === 'text' ? 'Text on screen' : (name ?? 'On screen')}
      </button>
      <button
        className={'icon-btn' + (blackout ? ' on' : '')}
        onClick={toggleBlackout}
        title={blackout ? 'Show the screen again' : 'Blackout'}
      >
        <EyeOff size={14} />
      </button>
      {content && (
        <button className="icon-btn" onClick={clear} title="Clear the screen">
          <X size={14} />
        </button>
      )}
    </div>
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
