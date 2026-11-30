import { useRef, useState } from 'react'
import { api } from './api'
import { plural } from './format'
import { useLibrary } from './stores/library'
import { importPaths, useUI } from './stores/ui'

// Drag and drop inside the app: library items onto folders, tags and
// Favourites; folders onto folders; files from Finder onto folders.

const ITEMS = 'application/x-jv-items'
const FROM_FOLDER = 'application/x-jv-from-folder'
const FOLDER = 'application/x-jv-folder'

export type DragKind = 'items' | 'folder' | 'files' | null

export function dragKind(e: React.DragEvent | DragEvent): DragKind {
  const types = e.dataTransfer?.types ?? []
  if (types.includes(ITEMS)) return 'items'
  if (types.includes(FOLDER)) return 'folder'
  if (types.includes('Files')) return 'files'
  return null
}

export function startItemDrag(
  e: React.DragEvent,
  ids: string[],
  fromFolderId: string | null,
  noun: 'item' | 'note' = 'item'
): void {
  e.dataTransfer.setData(ITEMS, JSON.stringify({ ids, from: fromFolderId, noun }))
  // Dragging out of a folder moves (hold ⌥ to copy); anywhere else it adds.
  if (fromFolderId) e.dataTransfer.setData(FROM_FOLDER, fromFolderId)
  e.dataTransfer.effectAllowed = 'copyMove'
  if (ids.length > 1) {
    const ghost = document.createElement('div')
    ghost.className = 'drag-ghost'
    ghost.textContent = plural(ids.length, noun)
    document.body.appendChild(ghost)
    e.dataTransfer.setDragImage(ghost, 16, 16)
    window.setTimeout(() => ghost.remove(), 0)
  }
}

export function startFolderDrag(e: React.DragEvent, folderId: string): void {
  e.dataTransfer.setData(FOLDER, folderId)
  e.dataTransfer.effectAllowed = 'move'
}

function readItems(e: React.DragEvent): { ids: string[]; from: string | null; noun?: 'item' | 'note' } | null {
  try {
    return JSON.parse(e.dataTransfer.getData(ITEMS))
  } catch {
    return null
  }
}

/** For dragover: whether a target accepts this drag, and the cursor to show. */
export function allowDrop(e: React.DragEvent, accepts: DragKind[]): boolean {
  const kind = dragKind(e)
  if (!kind || !accepts.includes(kind)) return false
  // preventDefault marks the drop as handled here; the window-level file drop checks it.
  e.preventDefault()
  const moving = kind === 'folder' || (kind === 'items' && e.dataTransfer.types.includes(FROM_FOLDER) && !e.altKey)
  e.dataTransfer.dropEffect = moving ? 'move' : 'copy'
  return true
}

/** Something dropped on a folder (in the sidebar or as a tile in the grid). */
export async function dropOnFolder(e: React.DragEvent, folderId: string | null): Promise<void> {
  e.preventDefault()
  e.stopPropagation()
  const kind = dragKind(e)
  const ui = useUI.getState()
  const name = folderId ? (useLibrary.getState().foldersById.get(folderId)?.name ?? 'folder') : 'the top level'

  if (kind === 'items' && folderId) {
    const data = readItems(e)
    if (!data?.ids.length) return
    const move = data.from && data.from !== folderId && !e.altKey ? data.from : null
    await api.library.addToFolder(data.ids, folderId, move)
    ui.toast(`${move ? 'Moved' : 'Added'} ${plural(data.ids.length, data.noun ?? 'item')} to “${name}”`)
    if (move) ui.clearSelection()
  } else if (kind === 'folder') {
    const id = e.dataTransfer.getData(FOLDER)
    if (!id || id === folderId) return
    const ok = await api.library.moveFolder(id, folderId)
    if (!ok) ui.toast("A folder can't go inside itself", { tone: 'warn' })
    else if (folderId) ui.toggleExpanded(folderId, true)
  } else if (kind === 'files') {
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => api.getPathForFile(f))
      .filter(Boolean)
    if (paths.length) await importPaths(paths, folderId)
  }
}

export async function dropOnTag(e: React.DragEvent, tagId: string, tagLabel: string): Promise<void> {
  e.preventDefault()
  e.stopPropagation()
  const data = readItems(e)
  if (!data?.ids.length) return
  await api.library.setTag(data.ids, tagId, true)
  useUI.getState().toast(`Tagged ${plural(data.ids.length, data.noun ?? 'item')} “${tagLabel}”`)
}

export async function dropOnFavourites(e: React.DragEvent): Promise<void> {
  e.preventDefault()
  e.stopPropagation()
  const data = readItems(e)
  if (!data?.ids.length) return
  await api.library.setFavorite(data.ids, true)
  useUI.getState().toast(`Added ${plural(data.ids.length, data.noun ?? 'item')} to Favourites`)
}

/** Highlight state and handlers for a drop target. */
export function useDropTarget(
  accepts: DragKind[],
  onDrop: (e: React.DragEvent) => void
): { over: boolean; props: React.HTMLAttributes<HTMLElement> } {
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  const accepted = (e: React.DragEvent): boolean => {
    const kind = dragKind(e)
    return kind !== null && accepts.includes(kind)
  }
  return {
    over,
    props: {
      onDragEnter: (e) => {
        if (!allowDrop(e, accepts)) return
        depth.current++
        setOver(true)
      },
      onDragOver: (e) => void allowDrop(e, accepts),
      onDragLeave: (e) => {
        if (!accepted(e)) return
        depth.current = Math.max(0, depth.current - 1)
        if (!depth.current) setOver(false)
      },
      onDrop: (e) => {
        depth.current = 0
        setOver(false)
        if (accepted(e)) onDrop(e)
      }
    }
  }
}
