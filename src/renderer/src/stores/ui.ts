import { create } from 'zustand'
import type { ImportProgress, ImportResult } from '../../../shared/types'
import { api } from '../api'
import { plural } from '../format'
import type { Filter } from './library'

export type Page = 'present' | 'music' | 'notes'

/** What the library grid is showing. */
export type View =
  | { kind: 'all' }
  | { kind: 'favorites' }
  | { kind: 'recent' }
  | { kind: 'folder'; id: string }
  | { kind: 'tag'; id: string }

export type Sort = 'newest' | 'name'

export interface Toast {
  id: number
  text: string
  detail?: string
  tone: 'info' | 'warn'
  action?: { label: string; run: () => void }
}

interface UIStore {
  page: Page
  view: View
  filter: Filter
  sort: Sort
  presentSearch: string
  musicSearch: string
  selection: Set<string>
  selectionAnchor: string | null
  expanded: Set<string>
  renamingId: string | null
  renamingFolderId: string | null
  renamingTagId: string | null
  /** The "new tag" form is open; the items get the tag once it's made. */
  newTag: { itemIds: string[] } | null
  quickFindOpen: boolean
  highlighted: Set<string>
  toasts: Toast[]
  progress: ImportProgress | null
  setPage(page: Page): void
  setView(view: View): void
  setFilter(filter: Filter): void
  setSort(sort: Sort): void
  setPresentSearch(q: string): void
  setMusicSearch(q: string): void
  toggleSelect(id: string): void
  selectRange(id: string, orderedIds: string[]): void
  selectAll(ids: string[]): void
  clearSelection(): void
  toggleExpanded(id: string, open?: boolean): void
  setRenaming(id: string | null): void
  setRenamingFolder(id: string | null): void
  setRenamingTag(id: string | null): void
  openNewTag(itemIds: string[]): void
  closeNewTag(): void
  setQuickFind(open: boolean): void
  toast(text: string, opts?: { detail?: string; tone?: Toast['tone']; ms?: number; action?: Toast['action'] }): void
  dismiss(id: number): void
  setProgress(p: ImportProgress | null): void
  highlight(ids: string[]): void
}

const saved = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(`jv.ui.${key}`)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
const save = (key: string, value: unknown): void => localStorage.setItem(`jv.ui.${key}`, JSON.stringify(value))

let toastId = 0

export const useUI = create<UIStore>((set, get) => ({
  page: 'present',
  view: saved<View>('view', { kind: 'all' }),
  filter: 'all',
  sort: saved<Sort>('sort', 'newest'),
  presentSearch: '',
  musicSearch: '',
  selection: new Set(),
  selectionAnchor: null,
  expanded: new Set(saved<string[]>('expanded', [])),
  renamingId: null,
  renamingFolderId: null,
  renamingTagId: null,
  newTag: null,
  quickFindOpen: false,
  highlighted: new Set(),
  toasts: [],
  progress: null,

  setPage: (page) => set({ page }),
  setView: (view) => {
    save('view', view)
    set({ view, selection: new Set(), selectionAnchor: null, presentSearch: '' })
  },
  setFilter: (filter) => set({ filter }),
  setSort: (sort) => {
    save('sort', sort)
    set({ sort })
  },
  setPresentSearch: (presentSearch) => set({ presentSearch }),
  setMusicSearch: (musicSearch) => set({ musicSearch }),

  toggleSelect: (id) => {
    const selection = new Set(get().selection)
    if (selection.has(id)) selection.delete(id)
    else selection.add(id)
    set({ selection, selectionAnchor: id })
  },
  selectRange: (id, orderedIds) => {
    const anchor = get().selectionAnchor
    const from = anchor ? orderedIds.indexOf(anchor) : -1
    const to = orderedIds.indexOf(id)
    if (from === -1 || to === -1) return get().toggleSelect(id)
    const [a, b] = from < to ? [from, to] : [to, from]
    set({ selection: new Set([...get().selection, ...orderedIds.slice(a, b + 1)]) })
  },
  selectAll: (ids) => set({ selection: new Set(ids), selectionAnchor: ids[0] ?? null }),
  clearSelection: () => {
    if (get().selection.size) set({ selection: new Set(), selectionAnchor: null })
  },

  toggleExpanded: (id, open) => {
    const expanded = new Set(get().expanded)
    const next = open ?? !expanded.has(id)
    if (next) expanded.add(id)
    else expanded.delete(id)
    save('expanded', [...expanded])
    set({ expanded })
  },

  setRenaming: (renamingId) => set({ renamingId }),
  setRenamingFolder: (renamingFolderId) => set({ renamingFolderId }),
  setRenamingTag: (renamingTagId) => set({ renamingTagId }),
  openNewTag: (itemIds) => set({ newTag: { itemIds } }),
  closeNewTag: () => set({ newTag: null }),
  setQuickFind: (quickFindOpen) => set({ quickFindOpen }),

  toast: (text, opts = {}) => {
    const id = ++toastId
    set({ toasts: [...get().toasts, { id, text, detail: opts.detail, tone: opts.tone ?? 'info', action: opts.action }] })
    window.setTimeout(() => get().dismiss(id), opts.ms ?? 4500)
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  setProgress: (progress) => set({ progress }),
  highlight: (ids) => {
    set({ highlighted: new Set(ids) })
    window.setTimeout(() => set({ highlighted: new Set() }), 2500)
  }
}))

/** The folder imports go into: the one being viewed on the Present page, if any. */
export function currentFolderId(): string | null {
  const { page, view } = useUI.getState()
  return page === 'present' && view.kind === 'folder' ? view.id : null
}

/** Shows what an import did: where things went, and what was skipped. */
export function reportImport(result: ImportResult | null): void {
  if (!result) return
  const ui = useUI.getState()
  const count = (t: string): number => result.added.filter((i) => i.type === t).length
  const parts: string[] = []
  if (count('image')) parts.push(`${plural(count('image'), 'image')} → Images`)
  if (count('video')) parts.push(`${plural(count('video'), 'video')} → Video`)
  if (count('audio')) parts.push(`${plural(count('audio'), 'track')} → Music`)
  const into = result.folders.length ? `In ${result.folders.map((f) => `“${f}”`).join(', ')}` : undefined

  if (parts.length) {
    ui.toast(`Added ${parts.join(', ')}`, { detail: into })
    ui.highlight(result.added.map((i) => i.id))
  }
  if (result.duplicates.length) {
    ui.toast(`${plural(result.duplicates.length, 'file')} already in your library`, {
      detail: into ? `${into} now` : result.duplicates.slice(0, 3).join(', ')
    })
  }
  if (result.skipped.length) {
    const first = result.skipped[0]
    ui.toast(`Skipped ${plural(result.skipped.length, 'file')}`, {
      tone: 'warn',
      ms: 8000,
      detail:
        result.skipped.length === 1
          ? `${first.name}: ${first.reason}`
          : result.skipped
              .slice(0, 3)
              .map((s) => s.name)
              .join(', ') + (result.skipped.length > 3 ? '…' : '')
    })
  }
}

export async function importWithDialog(): Promise<void> {
  reportImport(await api.library.importDialog(currentFolderId()))
}

export async function importPaths(paths: string[], folderId: string | null = currentFolderId()): Promise<void> {
  reportImport(await api.library.importPaths(paths, folderId))
}
