import { ChevronRight, Folder as FolderIcon, FolderOpen, History, LayoutGrid, Plus, Star } from 'lucide-react'
import { useMemo, useState } from 'react'
import { TAG_COLORS, tagColor, tagName } from '../../../shared/tags'
import type { Folder, Tag } from '../../../shared/types'
import { api } from '../api'
import { dropOnFavourites, dropOnFolder, dropOnTag, startFolderDrag, useDropTarget } from '../dnd'
import { useLibrary } from '../stores/library'
import { useNotes } from '../stores/notes'
import { useUI, View } from '../stores/ui'
import { openFolder, revealFolder } from '../stores/views'
import { kb, words } from '../platform'
import { RenameInput } from './controls'

/** The Present page shows pictures/videos/music; the Notes page shows notes. Same folders and tags. */
export type SidebarMode = 'media' | 'notes'

function useSidebarView(mode: SidebarMode): [View, (view: View) => void] {
  const mediaView = useUI((s) => s.view)
  const notesView = useNotes((s) => s.view)
  if (mode === 'notes') return [notesView, useNotes.getState().setView]
  return [mediaView, useUI.getState().setView]
}

const sameView = (a: View, b: View): boolean =>
  a.kind === b.kind && (a.kind !== 'folder' && a.kind !== 'tag' ? true : a.id === (b as { id: string }).id)

export function Sidebar({ mode = 'media' }: { mode?: SidebarMode }): React.JSX.Element {
  const mediaItems = useLibrary((s) => s.items)
  const notes = useLibrary((s) => s.notes)
  const items = mode === 'notes' ? notes : mediaItems
  const roots = useLibrary((s) => s.childFolders.get(null)) ?? []
  const tags = useLibrary((s) => s.tags)
  const [view, setView] = useSidebarView(mode)
  const newTag = useUI((s) => s.newTag)
  const { openNewTag } = useUI.getState()

  const counts = useMemo(() => {
    const folder = new Map<string, number>()
    const tag = new Map<string, number>()
    let favourites = 0
    let recent = 0
    for (const i of items) {
      if (i.favorite) favourites++
      if (i.lastUsedAt !== null) recent++
      i.folderIds.forEach((f) => folder.set(f, (folder.get(f) ?? 0) + 1))
      i.tagIds.forEach((t) => tag.set(t, (tag.get(t) ?? 0) + 1))
    }
    return { folder, tag, favourites, recent: Math.min(recent, 60) }
  }, [items])

  const favDrop = useDropTarget(['items'], (e) => void dropOnFavourites(e))
  const rootDrop = useDropTarget(['folder', 'files'], (e) => void dropOnFolder(e, null))

  const newFolder = async (): Promise<void> => {
    const folder = await api.library.createFolder('New Folder', null)
    useUI.getState().setRenamingFolder(folder.id)
  }

  const selectFolder = (id: string): void => {
    if (mode === 'media') return openFolder(id)
    revealFolder(id)
    setView({ kind: 'folder', id })
  }

  return (
    <aside className="sidebar">
      <div className="side-section">
        <div className="side-heading">Library</div>
        <SideRow
          icon={<LayoutGrid size={15} />}
          label={mode === 'notes' ? 'All notes' : 'All'}
          count={items.length}
          active={view.kind === 'all'}
          onClick={() => setView({ kind: 'all' })}
        />
        <SideRow
          icon={<Star size={15} />}
          label="Favourites"
          count={counts.favourites}
          active={view.kind === 'favorites'}
          onClick={() => setView({ kind: 'favorites' })}
          dropOver={favDrop.over}
          dropProps={favDrop.props}
        />
        <SideRow
          icon={<History size={15} />}
          label="Recent"
          count={counts.recent}
          active={view.kind === 'recent'}
          onClick={() => setView({ kind: 'recent' })}
        />
      </div>

      <div className="side-section">
        <div className={'side-heading' + (rootDrop.over ? ' drop-over' : '')} {...rootDrop.props}>
          Folders
          <button className="side-add" onClick={() => void newFolder()} title={kb('New folder (⇧⌘N)')}>
            <Plus size={14} />
          </button>
        </div>
        {roots.map((f) => (
          <FolderRow key={f.id} folder={f} depth={0} counts={counts.folder} view={view} onSelect={selectFolder} />
        ))}
        {!roots.length && <div className="side-empty">Press + to make a folder, or drop a folder from {words.fileManager}.</div>}
      </div>

      <div className="side-section">
        <div className="side-heading">
          Tags
          <button className="side-add" onClick={() => openNewTag([])} title="New tag">
            <Plus size={14} />
          </button>
        </div>
        {newTag && <NewTagForm itemIds={newTag.itemIds} />}
        {tags.map((t) => (
          <TagRow
            key={t.id}
            tag={t}
            count={counts.tag.get(t.id) ?? 0}
            active={sameView(view, { kind: 'tag', id: t.id })}
            onSelect={() => setView({ kind: 'tag', id: t.id })}
          />
        ))}
        {!tags.length && !newTag && (
          <div className="side-empty">
            Tag things by colour or name: right-click {mode === 'notes' ? 'a note' : 'anything'} → Tags.
          </div>
        )}
      </div>
    </aside>
  )
}

function SideRow({
  icon,
  label,
  count,
  active,
  onClick,
  onContextMenu,
  dropOver,
  dropProps,
  depth = 0,
  leading,
  draggableProps,
  dataAttr
}: {
  icon: React.ReactNode
  label: React.ReactNode
  count?: number
  active?: boolean
  onClick?: () => void
  onContextMenu?: (e: React.MouseEvent) => void
  dropOver?: boolean
  dropProps?: React.HTMLAttributes<HTMLElement>
  depth?: number
  leading?: React.ReactNode
  draggableProps?: React.HTMLAttributes<HTMLElement> & { draggable?: boolean }
  dataAttr?: Record<string, string>
}): React.JSX.Element {
  return (
    <div
      className={'side-row' + (active ? ' active' : '') + (dropOver ? ' drop-over' : '')}
      style={{ paddingLeft: 8 + depth * 14 }}
      onClick={onClick}
      onContextMenu={onContextMenu}
      {...dropProps}
      {...draggableProps}
      {...dataAttr}
    >
      <span className="side-lead">{leading}</span>
      <span className="side-icon">{icon}</span>
      <span className="side-label">{label}</span>
      {count !== undefined && count > 0 && <span className="side-count">{count}</span>}
    </div>
  )
}

function FolderRow({
  folder,
  depth,
  counts,
  view,
  onSelect
}: {
  folder: Folder
  depth: number
  counts: Map<string, number>
  view: View
  onSelect: (id: string) => void
}): React.JSX.Element {
  const children = useLibrary((s) => s.childFolders.get(folder.id)) ?? []
  const expanded = useUI((s) => s.expanded.has(folder.id))
  const renaming = useUI((s) => s.renamingFolderId === folder.id)
  const active = view.kind === 'folder' && view.id === folder.id
  const drop = useDropTarget(['items', 'folder', 'files'], (e) => void dropOnFolder(e, folder.id))

  return (
    <>
      <SideRow
        depth={depth}
        dataAttr={{ 'data-folder-id': folder.id }}
        leading={
          children.length ? (
            <button
              className={'chevron' + (expanded ? ' open' : '')}
              onClick={(e) => {
                e.stopPropagation()
                useUI.getState().toggleExpanded(folder.id)
              }}
              aria-label={expanded ? 'Collapse' : 'Expand'}
            >
              <ChevronRight size={13} />
            </button>
          ) : null
        }
        icon={active ? <FolderOpen size={15} /> : <FolderIcon size={15} />}
        label={
          renaming ? (
            <RenameInput
              initial={folder.name}
              onDone={(name) => {
                useUI.getState().setRenamingFolder(null)
                if (name?.trim() && name.trim() !== folder.name) void api.library.renameFolder(folder.id, name)
              }}
            />
          ) : (
            folder.name
          )
        }
        count={counts.get(folder.id)}
        active={active}
        onClick={() => !renaming && onSelect(folder.id)}
        onContextMenu={(e) => {
          e.preventDefault()
          api.library.showFolderMenu(folder.id)
        }}
        dropOver={drop.over}
        dropProps={drop.props}
        draggableProps={{ draggable: !renaming, onDragStart: (e) => startFolderDrag(e, folder.id) }}
      />
      {expanded &&
        children.map((c) => (
          <FolderRow key={c.id} folder={c} depth={depth + 1} counts={counts} view={view} onSelect={onSelect} />
        ))}
    </>
  )
}

function TagRow({
  tag,
  count,
  active,
  onSelect
}: {
  tag: Tag
  count: number
  active: boolean
  onSelect: () => void
}): React.JSX.Element {
  const renaming = useUI((s) => s.renamingTagId === tag.id)
  const label = tagName(tag)
  const drop = useDropTarget(['items'], (e) => void dropOnTag(e, tag.id, label))
  return (
    <SideRow
      dataAttr={{ 'data-tag-id': tag.id }}
      icon={<span className="tag-dot" style={{ background: tagColor(tag.color).hex }} />}
      label={
        renaming ? (
          <RenameInput
            initial={tag.name}
            onDone={(name) => {
              useUI.getState().setRenamingTag(null)
              if (name !== null && name.trim() !== tag.name) void api.library.updateTag(tag.id, { name })
            }}
          />
        ) : (
          label
        )
      }
      count={count}
      active={active}
      onClick={() => !renaming && onSelect()}
      onContextMenu={(e) => {
        e.preventDefault()
        api.library.showTagMenu(tag.id)
      }}
      dropOver={drop.over}
      dropProps={drop.props}
    />
  )
}

function NewTagForm({ itemIds }: { itemIds: string[] }): React.JSX.Element {
  const tags = useLibrary((s) => s.tags)
  const firstUnused = TAG_COLORS.find((c) => !tags.some((t) => t.color === c.key))?.key ?? 'red'
  const [color, setColor] = useState<string>(firstUnused)
  const [name, setName] = useState('')
  const { closeNewTag, toast } = useUI.getState()

  const create = async (): Promise<void> => {
    const tag = await api.library.createTag(name, color)
    if (itemIds.length) {
      await api.library.setTag(itemIds, tag.id, true)
      toast(`Tagged ${itemIds.length === 1 ? '1 item' : `${itemIds.length} items`} “${tagName(tag)}”`)
    }
    closeNewTag()
  }

  return (
    <div className="new-tag" onClick={(e) => e.stopPropagation()}>
      <div className="swatches">
        {TAG_COLORS.map((c) => (
          <button
            key={c.key}
            className={'swatch' + (color === c.key ? ' on' : '')}
            style={{ background: c.hex }}
            title={c.label}
            onClick={() => setColor(c.key)}
          />
        ))}
      </div>
      <input
        className="rename-input"
        autoFocus
        value={name}
        placeholder={`Name (optional: “${tagColor(color).label}”)`}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') void create()
          if (e.key === 'Escape') closeNewTag()
        }}
      />
      <div className="new-tag-actions">
        <button className="btn btn-small" onClick={closeNewTag}>
          Cancel
        </button>
        <button className="btn btn-small btn-primary" onClick={() => void create()}>
          {itemIds.length ? `Tag ${itemIds.length === 1 ? 'item' : `${itemIds.length} items`}` : 'Add tag'}
        </button>
      </div>
    </div>
  )
}
