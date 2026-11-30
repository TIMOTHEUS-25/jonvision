import { useMemo } from 'react'
import { byName, tagName } from '../../../shared/tags'
import type { MediaItem, Tag } from '../../../shared/types'
import { Filter, useLibrary } from './library'
import { Sort, useUI, View } from './ui'

const RECENT_LIMIT = 60

/** The items a view shows, before the type filter and search. */
export function itemsInView(items: MediaItem[], view: View): MediaItem[] {
  switch (view.kind) {
    case 'favorites':
      return items.filter((i) => i.favorite)
    case 'recent':
      return items
        .filter((i) => i.lastUsedAt !== null)
        .sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0))
        .slice(0, RECENT_LIMIT)
    case 'folder':
      return items.filter((i) => i.folderIds.includes(view.id))
    case 'tag':
      return items.filter((i) => i.tagIds.includes(view.id))
    default:
      return items
  }
}

/** Matches an item's name or any of its tag names. */
export function matchesSearch(item: MediaItem, q: string, tagsById: Map<string, Tag>): boolean {
  if (!q) return true
  if (item.name.toLowerCase().includes(q)) return true
  return item.tagIds.some((id) => {
    const tag = tagsById.get(id)
    return tag ? tagName(tag).toLowerCase().includes(q) : false
  })
}

export function viewItems(
  items: MediaItem[],
  view: View,
  filter: Filter,
  search: string,
  sort: Sort,
  tagsById: Map<string, Tag>
): MediaItem[] {
  const q = search.trim().toLowerCase()
  const list = itemsInView(items, view).filter(
    (i) => (filter === 'all' || i.type === filter) && matchesSearch(i, q, tagsById)
  )
  if (view.kind === 'recent') return list // already newest-used first
  return list.sort(sort === 'name' ? (a, b) => byName(a.name, b.name) : (a, b) => b.addedAt - a.addedAt)
}

/** What the Present grid is showing right now (used by the arrow keys and ⌘A). */
export function getVisibleItems(): MediaItem[] {
  const { items, tagsById } = useLibrary.getState()
  const { view, filter, presentSearch, sort } = useUI.getState()
  return viewItems(items, view, filter, presentSearch, sort, tagsById)
}

export function useVisibleItems(): MediaItem[] {
  const items = useLibrary((s) => s.items)
  const tagsById = useLibrary((s) => s.tagsById)
  const view = useUI((s) => s.view)
  const filter = useUI((s) => s.filter)
  const search = useUI((s) => s.presentSearch)
  const sort = useUI((s) => s.sort)
  return useMemo(
    () => viewItems(items, view, filter, search, sort, tagsById),
    [items, view, filter, search, sort, tagsById]
  )
}

export function viewName(view: View): string {
  const lib = useLibrary.getState()
  if (view.kind === 'favorites') return 'Favourites'
  if (view.kind === 'recent') return 'Recent'
  if (view.kind === 'folder') return lib.foldersById.get(view.id)?.name ?? 'Folder'
  if (view.kind === 'tag') {
    const tag = lib.tagsById.get(view.id)
    return tag ? tagName(tag) : 'Tag'
  }
  return 'All'
}

/** Expands every folder above this one so it's visible in the sidebar. */
export function revealFolder(id: string): void {
  const { foldersById } = useLibrary.getState()
  const ui = useUI.getState()
  for (let f = foldersById.get(id); f?.parentId; f = foldersById.get(f.parentId)) ui.toggleExpanded(f.parentId, true)
}

/** Opens a folder, expanding the tree down to it. */
export function openFolder(id: string): void {
  revealFolder(id)
  const ui = useUI.getState()
  ui.setPage('present')
  ui.setView({ kind: 'folder', id })
}

// If the folder or tag being viewed is deleted, fall back to All.
useLibrary.subscribe((lib) => {
  if (!lib.loaded) return
  const { view, setView } = useUI.getState()
  if (view.kind === 'folder' && !lib.foldersById.has(view.id)) setView({ kind: 'all' })
  if (view.kind === 'tag' && !lib.tagsById.has(view.id)) setView({ kind: 'all' })
})
