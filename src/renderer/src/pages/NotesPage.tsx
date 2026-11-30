import { History, LayoutGrid, NotebookPen, Plus, Star } from 'lucide-react'
import { useMemo } from 'react'
import { tagColor } from '../../../shared/tags'
import type { Note } from '../../../shared/types'
import { api } from '../api'
import { LoadingArea, SearchField } from '../components/controls'
import { NoteEditor } from '../components/NoteEditor'
import { Sidebar } from '../components/Sidebar'
import { startItemDrag } from '../dnd'
import { timeAgo } from '../format'
import { useLibrary } from '../stores/library'
import { noteTitle, notesInView, useNotes } from '../stores/notes'
import type { View } from '../stores/ui'
import { kb } from '../platform'

export function NotesPage({ searchRef }: { searchRef: React.Ref<HTMLInputElement> }): React.JSX.Element {
  const openId = useNotes((s) => s.openId)
  const note = useLibrary((s) => (openId ? s.notesById.get(openId) : undefined))
  const loaded = useLibrary((s) => s.loaded)

  return (
    <div className="notes-page">
      <Sidebar mode="notes" />
      <NotesList searchRef={searchRef} />
      <section className="note-pane">
        {!loaded ? (
          <LoadingArea />
        ) : note ? (
          <NoteEditor key={note.id} note={note} />
        ) : (
          <div className="empty">
            <div className="empty-drop quiet">
              <NotebookPen size={30} />
              <h2>Session notes, kept with your maps and music</h2>
              <p>
                Write prep notes, NPCs and read-aloud text. Notes save as you type, and can be exported as a PDF or Word
                document whenever you need them.
              </p>
              <button className="btn btn-primary" onClick={() => void useNotes.getState().create()}>
                <Plus size={15} /> New note
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

function viewLabel(view: View): { icon: React.ReactNode; name: string } {
  const lib = useLibrary.getState()
  if (view.kind === 'favorites') return { icon: <Star size={15} />, name: 'Favourites' }
  if (view.kind === 'recent') return { icon: <History size={15} />, name: 'Recent' }
  if (view.kind === 'folder') return { icon: <NotebookPen size={15} />, name: lib.foldersById.get(view.id)?.name ?? 'Folder' }
  if (view.kind === 'tag') {
    const tag = lib.tagsById.get(view.id)
    return {
      icon: <span className="tag-dot" style={{ background: tag ? tagColor(tag.color).hex : undefined }} />,
      name: tag ? tag.name || tagColor(tag.color).label : 'Tag'
    }
  }
  return { icon: <LayoutGrid size={15} />, name: 'All notes' }
}

function NotesList({ searchRef }: { searchRef: React.Ref<HTMLInputElement> }): React.JSX.Element {
  const notes = useLibrary((s) => s.notes)
  const tagsById = useLibrary((s) => s.tagsById)
  // Re-render when folder names change (for the header).
  useLibrary((s) => s.foldersById)
  const view = useNotes((s) => s.view)
  const search = useNotes((s) => s.search)
  const texts = useNotes((s) => s.texts)
  const openId = useNotes((s) => s.openId)
  const { setSearch, create, open } = useNotes.getState()

  const list = useMemo(() => notesInView(notes, view, search, texts, tagsById), [notes, view, search, texts, tagsById])
  const { icon, name } = viewLabel(view)
  const fromFolder = view.kind === 'folder' ? view.id : null

  return (
    <section className="notes-list">
      <div className="notes-list-head">
        <div className="view-title small">
          {icon}
          <span>{name}</span>
        </div>
        <button className="btn btn-primary btn-small" onClick={() => void create()} title={kb('New note (⌘N)')}>
          <Plus size={14} /> New
        </button>
      </div>
      <div className="notes-list-search">
        <SearchField ref={searchRef} value={search} onChange={setSearch} placeholder={kb('Search notes  ⌘F')} />
      </div>
      <div className="notes-list-body">
        {list.map((n) => (
          <NoteRow
            key={n.id}
            note={n}
            active={n.id === openId}
            text={texts.get(n.id)}
            fromFolder={fromFolder}
            tagColors={n.tagIds
              .map((id) => tagsById.get(id))
              .filter((t) => t !== undefined)
              .map((t) => tagColor(t.color).hex)}
            onOpen={() => open(n.id)}
          />
        ))}
        {!list.length && (
          <div className="side-empty notes-empty">
            {search ? `No notes match “${search}”.` : view.kind === 'all' ? 'No notes yet. Press New to start one.' : 'No notes here yet.'}
          </div>
        )}
      </div>
    </section>
  )
}

function NoteRow({
  note,
  active,
  text,
  fromFolder,
  tagColors,
  onOpen
}: {
  note: Note
  active: boolean
  text: string | undefined
  fromFolder: string | null
  tagColors: string[]
  onOpen: () => void
}): React.JSX.Element {
  const snippet = (text ?? note.preview).replace(/\s+/g, ' ').trim().slice(0, 120)
  return (
    <div
      className={'note-row' + (active ? ' active' : '')}
      data-note-id={note.id}
      draggable
      onDragStart={(e) => startItemDrag(e, [note.id], fromFolder, 'note')}
      onClick={onOpen}
      onContextMenu={(e) => {
        e.preventDefault()
        api.notes.showMenu(note.id, { folderId: fromFolder })
      }}
    >
      <div className="note-row-title">
        <span className={note.title ? '' : 'muted'}>{noteTitle(note)}</span>
        {note.favorite && <Star size={11} fill="currentColor" className="note-fav" />}
      </div>
      <div className="note-row-sub">
        <span className="note-row-date">{timeAgo(note.updatedAt)}</span>
        <span className="note-row-snippet">{snippet || 'No text yet'}</span>
      </div>
      {tagColors.length > 0 && (
        <div className="card-tags note-row-tags">
          {tagColors.slice(0, 5).map((c, i) => (
            <i key={i} style={{ background: c }} />
          ))}
        </div>
      )}
    </div>
  )
}
