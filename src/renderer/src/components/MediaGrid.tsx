import { Film, Image as ImageIcon, Music, TriangleAlert } from 'lucide-react'
import { memo, useState } from 'react'
import type { MediaItem, MediaType } from '../../../shared/types'
import { api, mediaUrl } from '../api'
import { useLibrary } from '../stores/library'
import { useLive } from '../stores/live'
import { useMusic } from '../stores/music'
import { useUI } from '../stores/ui'
import { RenameInput, Spinner } from './controls'
import { Equalizer } from './NavBar'

export function TypeIcon({ type, size = 16 }: { type: MediaType; size?: number }): React.JSX.Element {
  if (type === 'video') return <Film size={size} />
  if (type === 'audio') return <Music size={size} />
  return <ImageIcon size={size} />
}

export function MediaGrid({ items }: { items: MediaItem[] }): React.JSX.Element {
  const liveId = useLive((s) => s.content?.itemId)
  const liveLoading = useLive((s) => s.loading)
  const blackout = useLive((s) => s.blackout)
  const musicId = useMusic((s) => s.currentId)
  const musicPlaying = useMusic((s) => s.playing)
  const standbyId = useLibrary((s) => s.standbyId)
  const missing = useLibrary((s) => s.missing)
  const pendingThumbs = useLibrary((s) => s.pendingThumbs)
  const highlighted = useUI((s) => s.highlighted)
  const renamingId = useUI((s) => s.renamingId)

  return (
    <div className="grid">
      {items.map((item) => (
        <MediaCard
          key={item.id}
          item={item}
          list={items}
          live={item.id === liveId}
          loading={item.id === liveId && liveLoading}
          thumbPending={pendingThumbs.has(item.id)}
          hidden={item.id === liveId && blackout}
          playing={item.id === musicId && musicPlaying}
          standby={item.id === standbyId}
          missing={missing.has(item.id)}
          highlighted={highlighted.has(item.id)}
          renaming={item.id === renamingId}
        />
      ))}
    </div>
  )
}

interface CardProps {
  item: MediaItem
  list: MediaItem[]
  live: boolean
  loading: boolean
  thumbPending: boolean
  hidden: boolean
  playing: boolean
  standby: boolean
  missing: boolean
  highlighted: boolean
  renaming: boolean
}

const MediaCard = memo(function MediaCard({
  item,
  list,
  live,
  loading,
  thumbPending,
  hidden,
  playing,
  standby,
  missing,
  highlighted,
  renaming
}: CardProps): React.JSX.Element {
  const activate = (): void => {
    if (!renaming) useLive.getState().activate(item, list)
  }
  const thumb = item.thumb ? mediaUrl(item.thumb) : item.type === 'image' ? mediaUrl(item.file) : null

  return (
    <div
      className={['card', `card-${item.type}`, live && 'live', playing && 'playing', highlighted && 'new']
        .filter(Boolean)
        .join(' ')}
      data-type={item.type}
      role="button"
      tabIndex={-1}
      title={item.type === 'audio' ? `Play “${item.name}”` : `Show “${item.name}” on screen`}
      onClick={activate}
      onContextMenu={(e) => {
        e.preventDefault()
        api.library.showContextMenu(item.id)
      }}
    >
      <div className="card-thumb">
        {thumbPending && !item.thumb ? (
          <div className="card-loading">
            <Spinner size={18} />
          </div>
        ) : thumb ? (
          <Thumb key={thumb} src={thumb} />
        ) : (
          <div className="card-icon">
            <TypeIcon type={item.type} size={28} />
          </div>
        )}
        <div className="card-pills">
          {live && (
            <span className="pill pill-live">
              {loading && <Spinner size={9} delayed />}
              {hidden ? 'HIDDEN' : 'LIVE'}
            </span>
          )}
          {playing && (
            <span className="pill pill-playing">
              <Equalizer /> PLAYING
            </span>
          )}
          {standby && <span className="pill">STANDBY</span>}
          {missing && (
            <span className="pill pill-warn">
              <TriangleAlert size={10} /> MISSING
            </span>
          )}
        </div>
        {item.type === 'video' && (
          <span className="card-type">
            <Film size={12} />
          </span>
        )}
      </div>
      <div className="card-name">
        {renaming ? (
          <RenameInput
            initial={item.name}
            onDone={(name) => {
              useUI.getState().setRenaming(null)
              if (name && name.trim() && name.trim() !== item.name) void api.library.update(item.id, { name })
            }}
          />
        ) : (
          item.name
        )}
      </div>
    </div>
  )
})

/** A thumbnail with a spinner behind it until it has loaded. */
function Thumb({ src }: { src: string }): React.JSX.Element {
  const [loaded, setLoaded] = useState(false)
  return (
    <>
      {!loaded && (
        <div className="card-loading">
          <Spinner size={16} delayed />
        </div>
      )}
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
      />
    </>
  )
}
