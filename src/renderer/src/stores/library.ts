import { create } from 'zustand'
import type { LibrarySnapshot, MediaItem, MediaType } from '../../../shared/types'
import { api } from '../api'

interface LibraryStore {
  loaded: boolean
  items: MediaItem[]
  byId: Map<string, MediaItem>
  missing: Set<string>
  pendingThumbs: Set<string>
  standbyId: string | null
  init(): Promise<void>
}

export const useLibrary = create<LibraryStore>((set) => {
  const apply = (s: LibrarySnapshot): void =>
    set({
      loaded: true,
      items: s.data.items,
      byId: new Map(s.data.items.map((i) => [i.id, i])),
      missing: new Set(s.missing),
      pendingThumbs: new Set(s.pendingThumbs),
      standbyId: s.data.standbyId
    })

  return {
    loaded: false,
    items: [],
    byId: new Map(),
    missing: new Set(),
    pendingThumbs: new Set(),
    standbyId: null,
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
