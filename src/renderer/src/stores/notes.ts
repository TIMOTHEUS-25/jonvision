import { create } from 'zustand'
import { tagName } from '../../../shared/tags'
import type { Note, Tag } from '../../../shared/types'
import { api } from '../api'
import { useLibrary } from './library'
import type { View } from './ui'

export type SaveState = 'saved' | 'saving' | 'error'

interface NotesStore {
  openId: string | null
  view: View
  search: string
  /** Plain text of every note, for searching. */
  texts: Map<string, string>
  saveState: SaveState
  /** Bumped to move the cursor into the open note's title. */
  focusTitle: number
  init(): Promise<void>
  setView(view: View): void
  setSearch(q: string): void
  open(id: string | null): void
  create(): Promise<Note>
  setText(id: string, text: string): void
  setSaveState(state: SaveState): void
  requestTitleFocus(): void
}

const saved = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(`jv.notes.${key}`)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
const save = (key: string, value: unknown): void => localStorage.setItem(`jv.notes.${key}`, JSON.stringify(value))

export const useNotes = create<NotesStore>((set, get) => ({
  openId: saved<string | null>('open', null),
  view: saved<View>('view', { kind: 'all' }),
  search: '',
  texts: new Map(),
  saveState: 'saved',
  focusTitle: 0,

  init: async () => {
    const texts = await api.notes.texts()
    set({ texts: new Map(Object.entries(texts)) })
  },

  setView: (view) => {
    save('view', view)
    set({ view, search: '' })
  },
  setSearch: (search) => set({ search }),

  open: (id) => {
    save('open', id)
    set({ openId: id })
    if (id) api.notes.touch(id)
  },

  create: async () => {
    const { view } = get()
    const note = await api.notes.create(view.kind === 'folder' ? view.id : null)
    // A note made while looking at a tag or Favourites belongs there too.
    if (view.kind === 'tag') await api.library.setTag([note.id], view.id, true)
    if (view.kind === 'favorites') await api.library.setFavorite([note.id], true)
    if (view.kind === 'recent') get().setView({ kind: 'all' })
    const texts = new Map(get().texts)
    texts.set(note.id, '')
    save('open', note.id)
    set({ texts, openId: note.id, focusTitle: get().focusTitle + 1, search: '' })
    return note
  },

  setText: (id, text) => {
    const texts = new Map(get().texts)
    texts.set(id, text)
    set({ texts })
  },
  setSaveState: (saveState) => set({ saveState }),
  requestTitleFocus: () => set({ focusTitle: get().focusTitle + 1 })
}))

/** The notes a view shows, most recently edited first. */
export function notesInView(
  notes: Note[],
  view: View,
  search: string,
  texts: Map<string, string>,
  tagsById: Map<string, Tag>
): Note[] {
  let list = notes
  if (view.kind === 'favorites') list = list.filter((n) => n.favorite)
  else if (view.kind === 'recent') list = list.filter((n) => n.lastUsedAt !== null)
  else if (view.kind === 'folder') list = list.filter((n) => n.folderIds.includes(view.id))
  else if (view.kind === 'tag') list = list.filter((n) => n.tagIds.includes(view.id))

  const q = search.trim().toLowerCase()
  if (q) {
    list = list.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        (texts.get(n.id) ?? n.preview).toLowerCase().includes(q) ||
        n.tagIds.some((id) => {
          const tag = tagsById.get(id)
          return tag ? tagName(tag).toLowerCase().includes(q) : false
        })
    )
  }
  return [...list].sort(
    view.kind === 'recent'
      ? (a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0)
      : (a, b) => b.updatedAt - a.updatedAt
  )
}

export const noteTitle = (n: Note): string => n.title || 'Untitled note'

/** Opens a note on the Notes page. */
export function openNote(id: string): void {
  useNotes.getState().open(id)
}

// Close the open note if it's deleted; leave a deleted folder or tag view.
useLibrary.subscribe((lib) => {
  if (!lib.loaded) return
  const { openId, view, open, setView } = useNotes.getState()
  if (openId && !lib.notesById.has(openId)) open(null)
  if (view.kind === 'folder' && !lib.foldersById.has(view.id)) setView({ kind: 'all' })
  if (view.kind === 'tag' && !lib.tagsById.has(view.id)) setView({ kind: 'all' })
})
