import { ChevronRight, Film, History, Image as ImageIcon, LayoutGrid, Music, NotebookPen, Plus, Star, Upload, X } from 'lucide-react'
import { useMemo } from 'react'
import { tagColor } from '../../../shared/tags'
import { LoadingArea, Segmented, SearchField, Spinner } from '../components/controls'
import { LivePanel } from '../components/LivePanel'
import { MediaGrid } from '../components/MediaGrid'
import { Sidebar } from '../components/Sidebar'
import { Filter, folderTrail, useLibrary } from '../stores/library'
import { noteTitle, useNotes } from '../stores/notes'
import { kb, words } from '../platform'
import { importWithDialog, Sort, useUI, View } from '../stores/ui'
import { itemsInView, openFolder, useVisibleItems, viewName } from '../stores/views'

export function PresentPage({ searchRef }: { searchRef: React.Ref<HTMLInputElement> }): React.JSX.Element {
  const items = useLibrary((s) => s.items)
  const loaded = useLibrary((s) => s.loaded)
  const childFolders = useLibrary((s) => s.childFolders)
  const importing = useUI((s) => s.progress !== null)
  const view = useUI((s) => s.view)
  const filter = useUI((s) => s.filter)
  const search = useUI((s) => s.presentSearch)
  const sort = useUI((s) => s.sort)
  const selection = useUI((s) => s.selection)
  const { setFilter, setPresentSearch, setSort, clearSelection } = useUI.getState()

  const visible = useVisibleItems()
  const inView = useMemo(() => itemsInView(items, view), [items, view])
  const count = (t: Filter): number => (t === 'all' ? inView.length : inView.filter((i) => i.type === t).length)
  const subfolders = view.kind === 'folder' && !search ? (childFolders.get(view.id) ?? []) : []
  const name = viewName(view)

  return (
    <div className="present">
      <Sidebar />
      <section className="library">
        <div className="toolbar">
          <ViewHeader view={view} />
          <div className="spacer" />
          <SearchField
            ref={searchRef}
            value={search}
            onChange={setPresentSearch}
            placeholder={view.kind === 'all' ? kb('Search  ⌘F') : `Search ${name}`}
          />
          {view.kind !== 'recent' && (
            <select
              className="select sort-select"
              value={sort}
              title="Sort order"
              onChange={(e) => {
                e.currentTarget.blur()
                setSort(e.target.value as Sort)
              }}
            >
              <option value="newest">Newest first</option>
              <option value="name">Name A–Z</option>
            </select>
          )}
          <button className="btn btn-primary" onClick={() => void importWithDialog()} title={kb('Import files (⌘I)')}>
            {importing ? <Spinner size={13} /> : <Plus size={15} />} Import
          </button>
        </div>
        <div className="toolbar toolbar-sub">
          <Segmented<Filter>
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: <>All <span className="count">{count('all')}</span></> },
              { value: 'image', label: <><ImageIcon size={14} /> Images <span className="count">{count('image')}</span></> },
              { value: 'video', label: <><Film size={14} /> Video <span className="count">{count('video')}</span></> },
              { value: 'audio', label: <><Music size={14} /> Music <span className="count">{count('audio')}</span></> }
            ]}
          />
          <div className="spacer" />
          {selection.size > 0 && (
            <div className="selection-chip">
              {selection.size} selected
              <span className="muted">· drag onto a folder or tag, or right-click</span>
              <button className="icon-btn" onClick={clearSelection} title="Clear selection">
                <X size={13} />
              </button>
            </div>
          )}
        </div>

        {view.kind === 'folder' && <FolderNotes folderId={view.id} />}
        <div
          className="library-body"
          onClick={(e) => {
            if (e.target === e.currentTarget) clearSelection()
          }}
        >
          {!loaded ? (
            <LoadingArea />
          ) : items.length === 0 ? (
            <EmptyLibrary />
          ) : visible.length === 0 && subfolders.length === 0 ? (
            <EmptyView view={view} search={search} />
          ) : (
            <MediaGrid items={visible} folders={subfolders} />
          )}
        </div>
      </section>
      <LivePanel />
    </div>
  )
}

/** Notes kept in this folder, one click away. */
function FolderNotes({ folderId }: { folderId: string }): React.JSX.Element | null {
  const allNotes = useLibrary((s) => s.notes)
  const notes = useMemo(
    () => allNotes.filter((n) => n.folderIds.includes(folderId)).sort((a, b) => b.updatedAt - a.updatedAt),
    [allNotes, folderId]
  )
  if (!notes.length) return null
  return (
    <div className="folder-notes">
      {notes.map((n) => (
        <button
          key={n.id}
          className="folder-note"
          title={`Open “${noteTitle(n)}” in Notes`}
          onClick={() => {
            const notesStore = useNotes.getState()
            notesStore.setView({ kind: 'folder', id: folderId })
            notesStore.open(n.id)
            useUI.getState().setPage('notes')
          }}
        >
          <NotebookPen size={13} />
          <span>{noteTitle(n)}</span>
        </button>
      ))}
    </div>
  )
}

function ViewHeader({ view }: { view: View }): React.JSX.Element {
  const foldersById = useLibrary((s) => s.foldersById)
  const tag = useLibrary((s) => (view.kind === 'tag' ? s.tagsById.get(view.id) : undefined))
  const { setView } = useUI.getState()

  if (view.kind === 'folder') {
    const trail = folderTrail(view.id, foldersById)
    return (
      <div className="view-title breadcrumb">
        <button className="crumb" onClick={() => setView({ kind: 'all' })}>
          All
        </button>
        {trail.map((f, i) => (
          <span key={f.id} className="crumb-wrap">
            <ChevronRight size={14} className="crumb-sep" />
            {i === trail.length - 1 ? (
              <span className="crumb current">{f.name}</span>
            ) : (
              <button className="crumb" onClick={() => openFolder(f.id)}>
                {f.name}
              </button>
            )}
          </span>
        ))}
      </div>
    )
  }
  const icon =
    view.kind === 'favorites' ? (
      <Star size={16} />
    ) : view.kind === 'recent' ? (
      <History size={16} />
    ) : view.kind === 'tag' && tag ? (
      <span className="tag-dot big" style={{ background: tagColor(tag.color).hex }} />
    ) : (
      <LayoutGrid size={16} />
    )
  return (
    <div className="view-title">
      {icon}
      <span>{viewName(view)}</span>
    </div>
  )
}

function EmptyView({ view, search }: { view: View; search: string }): React.JSX.Element {
  const filter = useUI((s) => s.filter)
  let text = 'Nothing here yet.'
  if (search) text = `Nothing matches “${search}”.`
  else if (filter !== 'all') text = `No ${filter === 'audio' ? 'music' : filter === 'image' ? 'images' : 'videos'} here.`
  else if (view.kind === 'folder') text = `This folder is empty. Drag things here from All, or drop files from ${words.fileManager}.`
  else if (view.kind === 'favorites') text = 'No favourites yet. Click the ☆ on anything to add it.'
  else if (view.kind === 'recent') text = 'Things you show or play will appear here.'
  else if (view.kind === 'tag') text = 'Nothing has this tag yet. Drag things onto the tag, or right-click → Tags.'
  return (
    <div className="empty small">
      <p>{text}</p>
    </div>
  )
}

function EmptyLibrary(): React.JSX.Element {
  return (
    <div className="empty">
      <div className="empty-drop">
        <Upload size={30} />
        <h2>Drop your images, videos and music here</h2>
        <p>
          They’re sorted into Images, Video and Music automatically, and {words.fileManager} folders stay as folders. Click anything to
          show it on the players’ screen.
        </p>
        <button className="btn btn-primary" onClick={() => void importWithDialog()}>
          <Plus size={15} /> Choose files…
        </button>
      </div>
    </div>
  )
}
