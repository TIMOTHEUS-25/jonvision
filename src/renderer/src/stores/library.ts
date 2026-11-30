import { create } from 'zustand'
import { byName, tagName } from '../../../shared/tags'
import type { Folder, LibrarySnapshot, MediaItem, MediaType, Note, Tag, YouTubeLink } from '../../../shared/types'
import { api } from '../api'

interface LibraryStore {
  loaded: boolean
  items: MediaItem[]
  byId: Map<string, MediaItem>
  missing: Set<string>
  pendingThumbs: Set<string>
  standbyId: string | null
  notes: Note[]
  notesById: Map<string, Note>
  soundboard: string[]
  youtube: YouTubeLink[]
  folders: Folder[]
  foldersById: Map<string, Folder>
  /** Child folders of each folder (key null = top level), sorted by name. */
  childFolders: Map<string | null, Folder[]>
  /** Tags sorted by name. */
  tags: Tag[]
  tagsById: Map<string, Tag>
  init(): Promise<void>
}

export const useLibrary = create<LibraryStore>((set) => {
  const apply = (s: LibrarySnapshot): void => {
    const childFolders = new Map<string | null, Folder[]>()
    for (const f of s.data.folders) {
      const list = childFolders.get(f.parentId) ?? []
      list.push(f)
      childFolders.set(f.parentId, list)
    }
    childFolders.forEach((list) => list.sort((a, b) => byName(a.name, b.name)))
    set({
      loaded: true,
      items: s.data.items,
      byId: new Map(s.data.items.map((i) => [i.id, i])),
      missing: new Set(s.missing),
      pendingThumbs: new Set(s.pendingThumbs),
      standbyId: s.data.standbyId,
      notes: s.data.notes ?? [],
      notesById: new Map((s.data.notes ?? []).map((n) => [n.id, n])),
      soundboard: s.data.soundboard ?? [],
      youtube: s.data.youtube ?? [],
      folders: s.data.folders,
      foldersById: new Map(s.data.folders.map((f) => [f.id, f])),
      childFolders,
      tags: [...s.data.tags].sort((a, b) => byName(tagName(a), tagName(b))),
      tagsById: new Map(s.data.tags.map((t) => [t.id, t]))
    })
  }

  return {
    loaded: false,
    items: [],
    byId: new Map(),
    missing: new Set(),
    pendingThumbs: new Set(),
    standbyId: null,
    notes: [],
    notesById: new Map(),
    soundboard: [],
    youtube: [],
    folders: [],
    foldersById: new Map(),
    childFolders: new Map(),
    tags: [],
    tagsById: new Map(),
    init: async () => {
      api.library.onChanged(apply)
      apply(await api.library.get())
    }
  }
})

export type Filter = 'all' | MediaType

/** Newest first, filtered by type and a name search. */
export function filterItems(items: MediaItem[], filter: Filter, search: string): MediaItem[] {
  const q = search.trim().toLowerCase()
  return items
    .filter((i) => (filter === 'all' || i.type === filter) && (!q || i.name.toLowerCase().includes(q)))
    .sort((a, b) => b.addedAt - a.addedAt)
}

/** Ancestors of a folder, top level first, ending with the folder itself. */
export function folderTrail(id: string, foldersById: Map<string, Folder>): Folder[] {
  const trail: Folder[] = []
  for (let f = foldersById.get(id); f; f = f.parentId ? foldersById.get(f.parentId) : undefined) trail.unshift(f)
  return trail
}
