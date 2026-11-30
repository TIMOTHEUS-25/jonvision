import { create } from 'zustand'
import type { ImportProgress, ImportResult } from '../../../shared/types'
import { api } from '../api'
import { plural } from '../format'
import type { Filter } from './library'

export type Page = 'present' | 'music' | 'notes'

export interface Toast {
  id: number
  text: string
  detail?: string
  tone: 'info' | 'warn'
}

interface UIStore {
  page: Page
  filter: Filter
  presentSearch: string
  musicSearch: string
  renamingId: string | null
  highlighted: Set<string>
  toasts: Toast[]
  progress: ImportProgress | null
  setPage(page: Page): void
  setFilter(filter: Filter): void
  setPresentSearch(q: string): void
  setMusicSearch(q: string): void
  setRenaming(id: string | null): void
  toast(text: string, opts?: { detail?: string; tone?: Toast['tone']; ms?: number }): void
  dismiss(id: number): void
  setProgress(p: ImportProgress | null): void
  highlight(ids: string[]): void
}

let toastId = 0

export const useUI = create<UIStore>((set, get) => ({
  page: 'present',
  filter: 'all',
  presentSearch: '',
  musicSearch: '',
  renamingId: null,
  highlighted: new Set(),
  toasts: [],
  progress: null,
  setPage: (page) => set({ page }),
  setFilter: (filter) => set({ filter }),
  setPresentSearch: (presentSearch) => set({ presentSearch }),
  setMusicSearch: (musicSearch) => set({ musicSearch }),
  setRenaming: (renamingId) => set({ renamingId }),
  toast: (text, opts = {}) => {
    const id = ++toastId
    set({ toasts: [...get().toasts, { id, text, detail: opts.detail, tone: opts.tone ?? 'info' }] })
    window.setTimeout(() => get().dismiss(id), opts.ms ?? 4500)
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  setProgress: (progress) => set({ progress }),
  highlight: (ids) => {
    set({ highlighted: new Set(ids) })
    window.setTimeout(() => set({ highlighted: new Set() }), 2500)
  }
}))

/** Shows what an import did: where things went, and what was skipped. */
export function reportImport(result: ImportResult | null): void {
  if (!result) return
  const ui = useUI.getState()
  const count = (t: string): number => result.added.filter((i) => i.type === t).length
  const parts: string[] = []
  if (count('image')) parts.push(`${plural(count('image'), 'image')} → Images`)
  if (count('video')) parts.push(`${plural(count('video'), 'video')} → Video`)
  if (count('audio')) parts.push(`${plural(count('audio'), 'track')} → Music`)

  if (parts.length) {
    ui.toast(`Added ${parts.join(', ')}`)
    ui.highlight(result.added.map((i) => i.id))
  }
  if (result.duplicates.length) {
    ui.toast(`${plural(result.duplicates.length, 'file')} already in your library`, {
      detail: result.duplicates.slice(0, 3).join(', ')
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
  reportImport(await api.library.importDialog())
}

export async function importPaths(paths: string[]): Promise<void> {
  reportImport(await api.library.importPaths(paths))
}
