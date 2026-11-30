import { Check, Film, Folder as FolderIcon, Image as ImageIcon, Music, Star, TriangleAlert } from 'lucide-react'
import { memo, useState } from 'react'
import { tagColor, tagName } from '../../../shared/tags'
import type { Folder, MediaItem, MediaType, Tag } from '../../../shared/types'
import { api, mediaUrl } from '../api'
import { dropOnFolder, startItemDrag, useDropTarget } from '../dnd'
import { useLibrary } from '../stores/library'
import { useLive } from '../stores/live'
import { useMusic } from '../stores/music'
import { useUI } from '../stores/ui'
import { openFolder } from '../stores/views'
import { modKey } from '../platform'
import { RenameInput, Spinner } from './controls'
import { Equalizer } from './NavBar'

export function TypeIcon({ type, size = 16 }: { type: MediaType; size?: number }): React.JSX.Element {
  if (type === 'video') return <Film size={size} />
  if (type === 'audio') return <Music size={size} />
  return <ImageIcon size={size} />
}

export function MediaGrid({ items, folders = [] }: { items: MediaItem[]; folders?: Folder[] }): React.JSX.Element {
  const liveId = useLive((s) => s.content?.itemId)
  const liveLoading = useLive((s) => s.loading)
  const blackout = useLive((s) => s.blackout)
  const musicId = useMusic((s) => s.currentId)
  const musicPlaying = useMusic((s) => s.playing)
  const standbyId = useLibrary((s) => s.standbyId)
  const missing = useLibrary((s) => s.missing)
  const pendingThumbs = useLibrary((s) => s.pendingThumbs)
  const tagsById = useLibrary((s) => s.tagsById)
  const highlighted = useUI((s) => s.highlighted)
  const renamingId = useUI((s) => s.renamingId)
  const selection = useUI((s) => s.selection)
  const view = useUI((s) => s.view)
  const fromFolder = view.kind === 'folder' ? view.id : null

  return (
    <div
      className="grid"
      onClick={(e) => {
        // Clicking empty space clears the selection.
        if (e.target === e.currentTarget) useUI.getState().clearSelection()
      }}
    >
      {folders.map((f) => (
        <FolderTile key={f.id} folder={f} />
      ))}
      {items.map((item) => (
        <MediaCard
          key={item.id}
          item={item}
          list={items}
          fromFolder={fromFolder}
          tagsById={tagsById}
          live={item.id === liveId}
          loading={item.id === liveId && liveLoading}
          thumbPending={pendingThumbs.has(item.id)}
          hidden={item.id === liveId && blackout}
          playing={item.id === musicId && musicPlaying}
          standby={item.id === standbyId}
          missing={missing.has(item.id)}
          highlighted={highlighted.has(item.id)}
          renaming={item.id === renamingId}
          selected={selection.has(item.id)}
        />
      ))}
    </div>
  )
}

function FolderTile({ folder }: { folder: Folder }): React.JSX.Element {
  const count = useLibrary((s) => s.items.filter((i) => i.folderIds.includes(folder.id)).length)
  const subfolders = useLibrary((s) => s.childFolders.get(folder.id)?.length ?? 0)
  const drop = useDropTarget(['items', 'folder', 'files'], (e) => void dropOnFolder(e, folder.id))
  const parts = [subfolders ? `${subfolders} folder${subfolders === 1 ? '' : 's'}` : '', count ? `${count} item${count === 1 ? '' : 's'}` : '']
  return (
    <div
      className={'card folder-tile' + (drop.over ? ' drop-over' : '')}
      role="button"
      tabIndex={-1}
      title={`Open “${folder.name}”`}
      onClick={() => openFolder(folder.id)}
      onContextMenu={(e) => {
        e.preventDefault()
        api.library.showFolderMenu(folder.id)
      }}
      {...drop.props}
    >
      <div className="card-thumb">
        <div className="card-icon folder-icon">
          <FolderIcon size={30} />
        </div>
      </div>
      <div className="card-name">
        <span className="card-name-text">{folder.name}</span>
        <span className="card-meta">{parts.filter(Boolean).join(' · ') || 'Empty'}</span>
      </div>
    </div>
  )
}

interface CardProps {
  item: MediaItem
  list: MediaItem[]
  fromFolder: string | null
  tagsById: Map<string, Tag>
  live: boolean
  loading: boolean
  thumbPending: boolean
  hidden: boolean
  playing: boolean
  standby: boolean
  missing: boolean
  highlighted: boolean
  renaming: boolean
  selected: boolean
}

const MediaCard = memo(function MediaCard({
  item,
  list,
  fromFolder,
  tagsById,
  live,
  loading,
  thumbPending,
  hidden,
  playing,
  standby,
  missing,
  highlighted,
  renaming,
  selected
}: CardProps): React.JSX.Element {
  const thumb = item.thumb ? mediaUrl(item.thumb) : item.type === 'image' ? mediaUrl(item.file) : null
  const tags = item.tagIds.map((id) => tagsById.get(id)).filter((t): t is Tag => t !== undefined)

  const onClick = (e: React.MouseEvent): void => {
    if (renaming) return
    const ui = useUI.getState()
    // ⌘-click and ⇧-click select (for organising); a plain click shows or plays it.
    if (modKey(e)) return ui.toggleSelect(item.id)
    if (e.shiftKey) return ui.selectRange(item.id, list.map((i) => i.id))
    ui.clearSelection()
    useLive.getState().activate(item, list)
  }

  const selectedIds = (): string[] => {
    const { selection } = useUI.getState()
    return selection.has(item.id) ? [...selection] : [item.id]
  }

  return (
    <div
      className={['card', `card-${item.type}`, live && 'live', playing && 'playing', highlighted && 'new', selected && 'selected']
        .filter(Boolean)
        .join(' ')}
      data-type={item.type}
      data-item-id={item.id}
      role="button"
      tabIndex={-1}
      title={item.type === 'audio' ? `Play “${item.name}”` : `Show “${item.name}” on screen`}
      draggable={!renaming}
      onDragStart={(e) => startItemDrag(e, selectedIds(), fromFolder)}
      onClick={onClick}
      onContextMenu={(e) => {
        e.preventDefault()
        const ui = useUI.getState()
        if (!ui.selection.has(item.id)) ui.clearSelection()
        api.library.showContextMenu(selectedIds(), { folderId: fromFolder })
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
        {selected && (
          <span className="card-check">
            <Check size={12} strokeWidth={3} />
          </span>
        )}
        <button
          className={'card-star' + (item.favorite ? ' on' : '')}
          title={item.favorite ? 'Remove from Favourites' : 'Add to Favourites'}
          onClick={(e) => {
            e.stopPropagation()
            void api.library.setFavorite([item.id], !item.favorite)
          }}
        >
          <Star size={13} fill={item.favorite ? 'currentColor' : 'none'} />
        </button>
        {item.type === 'video' && (
          <span className="card-type">
            <Film size={12} />
          </span>
        )}
      </div>
      <div className="card-name">
        {tags.length > 0 && (
          <span className="card-tags" title={tags.map(tagName).join(', ')}>
            {tags.slice(0, 4).map((t) => (
              <i key={t.id} style={{ background: tagColor(t.color).hex }} />
            ))}
          </span>
        )}
        {renaming ? (
          <RenameInput
            initial={item.name}
            onDone={(name) => {
              useUI.getState().setRenaming(null)
              if (name && name.trim() && name.trim() !== item.name) void api.library.update(item.id, { name })
            }}
          />
        ) : (
          <span className="card-name-text">{item.name}</span>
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
