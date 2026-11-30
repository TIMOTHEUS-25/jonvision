import { TriangleAlert, Upload, X } from 'lucide-react'
import { Suspense, useEffect, useRef, useState } from 'react'
import type { MenuEvent } from '../../shared/types'
import { api } from './api'
import { isMac, modKey, words } from './platform'
import { LoadingArea, Spinner } from './components/controls'
import { NavBar } from './components/NavBar'
import { QuickFind } from './components/QuickFind'
import { YouTubePlayer } from './components/YouTubePlayer'
import { useAmbience } from './stores/ambience'
import { initDucking } from './stores/ducking'
import { playPad } from './stores/soundboard'
import { useYouTube } from './stores/youtube'
import { MusicPage } from './pages/MusicPage'
import { NotesPage } from './pages/NotesPage'
import { PresentPage } from './pages/PresentPage'
import { useAudioOutput } from './stores/audioOutput'
import { useLibrary } from './stores/library'
import { useLive } from './stores/live'
import { useLiveState } from './stores/liveState'
import { useMusic } from './stores/music'
import { useNotes } from './stores/notes'
import { currentFolderId, importPaths, importWithDialog, useUI } from './stores/ui'
import { getVisibleItems, openFolder, revealFolder } from './stores/views'

/** Runs a menu command. On Windows there's no menu bar, so keyboard shortcuts call this directly. */
let dispatchMenu: (event: MenuEvent) => void = () => {}

export function OperatorApp(): React.JSX.Element {
  const page = useUI((s) => s.page)
  const youtubeOpen = useYouTube((s) => s.playing !== null)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void (async () => {
      try {
        await Promise.all([useLibrary.getState().init(), useLive.getState().init()])
        await Promise.all([useAudioOutput.getState().init(), useNotes.getState().init(), initDucking()])
      } finally {
        // Let the splash screen go once the first real content can be drawn.
        requestAnimationFrame(() => api.appReady())
      }
    })()

    const onMenuEvent = (event: MenuEvent): void => {
      const ui = useUI.getState()
      // Folder and tag editing happens in the sidebar, which Present and Notes both have.
      const toSidebarPage = (): void => {
        if (ui.page === 'music') ui.setPage('present')
      }
      switch (event.type) {
        case 'import':
          return void importWithDialog()
        case 'nav':
          return ui.setPage(event.page)
        case 'rename':
          return ui.setRenaming(event.id)
        case 'renameFolder': {
          // Show the folder in the sidebar (expanding its parents) and name it in place.
          const folder = useLibrary.getState().foldersById.get(event.id)
          if (folder?.parentId && ui.page !== 'notes') openFolder(folder.parentId)
          revealFolder(event.id)
          toSidebarPage()
          return ui.setRenamingFolder(event.id)
        }
        case 'renameTag':
          toSidebarPage()
          return ui.setRenamingTag(event.id)
        case 'newTag':
          toSidebarPage()
          return ui.openNewTag(event.itemIds)
        case 'newNote':
          ui.setPage('notes')
          return void useNotes.getState().create()
        case 'openNote':
          ui.setPage('notes')
          return useNotes.getState().open(event.id)
        case 'renameNote':
          ui.setPage('notes')
          useNotes.getState().open(event.id)
          return useNotes.getState().requestTitleFocus()
        case 'noteExported': {
          const path = event.path
          return ui.toast(`Saved “${path.split('/').pop()}”`, {
            action: { label: words.showInFileManager, run: () => api.showInFinder(path) }
          })
        }
        case 'newFolder': {
          const notesView = useNotes.getState().view
          const parent = ui.page === 'notes' ? (notesView.kind === 'folder' ? notesView.id : null) : currentFolderId()
          void api.library.createFolder('New Folder', parent).then((f) => {
            if (parent) useUI.getState().toggleExpanded(parent, true)
            toSidebarPage()
            useUI.getState().setRenamingFolder(f.id)
          })
          return
        }
        case 'quickFind':
          return ui.setQuickFind(true)
        case 'playAmbience':
          return void useAmbience.getState().play(event.id)
        case 'selectAll': {
          const el = document.activeElement
          if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.select()
          if (el instanceof HTMLElement && el.isContentEditable) return void document.execCommand('selectAll')
          if (ui.page === 'present') ui.selectAll(getVisibleItems().map((i) => i.id))
          return
        }
      }
    }
    dispatchMenu = onMenuEvent
    const offMenu = api.onMenu(onMenuEvent)
    const offProgress = api.library.onProgress((p) => {
      useUI.getState().setProgress(p.current ? p : null)
    })
    return () => {
      offMenu()
      offProgress()
    }
  }, [])

  useShortcuts(searchRef)

  return (
    <div className={'app' + (youtubeOpen ? ' has-yt' : '')}>
      <LiveSync />
      <NavBar />
      <main className="page">
        <Suspense fallback={<LoadingArea />}>
          {page === 'present' && <PresentPage searchRef={searchRef} />}
          {page === 'music' && <MusicPage searchRef={searchRef} />}
          {page === 'notes' && <NotesPage searchRef={searchRef} />}
        </Suspense>
      </main>
      <DropOverlay />
      <QuickFind />
      <YouTubePlayer />
      <Toasts />
    </div>
  )
}

/** Pushes the combined live state to the presentation window whenever it changes. */
function LiveSync(): null {
  const liveState = useLiveState()
  useEffect(() => api.present.setLive(liveState), [liveState])
  return null
}

function isTextField(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  if (el.isContentEditable || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true
  return el instanceof HTMLInputElement && !['range', 'checkbox', 'button', 'radio'].includes(el.type)
}

function useShortcuts(searchRef: React.RefObject<HTMLInputElement | null>): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // Windows: the shortcuts a Mac gets from its menu bar.
      if (!isMac && e.ctrlKey && !e.altKey) {
        const k = e.key.toLowerCase()
        const command: MenuEvent | null =
          k === '1' || k === '2' || k === '3'
            ? { type: 'nav', page: k === '1' ? 'present' : k === '2' ? 'music' : 'notes' }
            : k === 'i'
              ? { type: 'import' }
              : k === 'n'
                ? e.shiftKey
                  ? { type: 'newFolder' }
                  : { type: 'newNote' }
                : k === 'a' && !isTextField(e.target)
                  ? { type: 'selectAll' }
                  : null
        if (command) {
          e.preventDefault()
          dispatchMenu(command)
          return
        }
      }
      if (modKey(e) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
        return
      }
      if (modKey(e) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        useUI.getState().setQuickFind(true)
        return
      }
      if (isTextField(e.target) || e.metaKey || e.ctrlKey || e.altKey) return

      const live = useLive.getState()
      const ui = useUI.getState()
      switch (e.key) {
        case 'b':
        case 'B':
          e.preventDefault()
          live.toggleBlackout()
          break
        case 'Escape':
          live.clear()
          break
        case ' ':
          e.preventDefault()
          if (live.content?.type === 'video') live.video('toggle')
          else void useMusic.getState().toggle()
          break
        case '1':
        case '2':
        case '3':
        case '4':
        case '5':
        case '6':
        case '7':
        case '8':
        case '9':
          // Sound effects, from any tab.
          e.preventDefault()
          playPad(Number(e.key) - 1)
          break
        case 'ArrowRight':
        case 'ArrowLeft': {
          if (ui.page !== 'present') return
          e.preventDefault()
          live.step(e.key === 'ArrowRight' ? 1 : -1, getVisibleItems())
          break
        }
      }
    }
    // Buttons and sliders shouldn't keep keyboard focus after a click, or
    // Space would press them again instead of playing/pausing.
    const onPointerUp = (): void => {
      const el = document.activeElement
      if (el instanceof HTMLButtonElement || (el instanceof HTMLInputElement && el.type === 'range')) el.blur()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerup', onPointerUp)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerup', onPointerUp)
    }
  }, [searchRef])
}

function DropOverlay(): React.JSX.Element | null {
  const [dragging, setDragging] = useState(false)
  const page = useUI((s) => s.page)
  const target = useLibrary((s) => {
    const id = currentFolderId()
    return id ? s.foldersById.get(id)?.name : undefined
  })

  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent): boolean => Boolean(e.dataTransfer?.types.includes('Files'))
    const onEnter = (e: DragEvent): void => {
      if (!hasFiles(e)) return
      depth++
      setDragging(true)
    }
    const onLeave = (e: DragEvent): void => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const onOver = (e: DragEvent): void => {
      if (e.defaultPrevented) return // a folder, tag or Favourites row is handling it
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = hasFiles(e) ? 'copy' : 'none'
    }
    const onDrop = (e: DragEvent): void => {
      depth = 0
      setDragging(false)
      if (e.defaultPrevented) return
      e.preventDefault()
      const files = Array.from(e.dataTransfer?.files ?? [])
      const paths = files.map((f) => api.getPathForFile(f)).filter(Boolean)
      if (paths.length) void importPaths(paths)
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  // On the Notes page, pictures dropped on a note go into the note.
  if (!dragging || page === 'notes') return null
  return (
    <div className="drop-overlay">
      <div className="drop-card">
        <Upload size={22} />
        <div>
          <h2>{target ? `Drop to add to “${target}”` : 'Drop to add to JonVision'}</h2>
          <p>Sorted into Images, Video and Music automatically. Or drop onto any folder in the sidebar.</p>
        </div>
      </div>
    </div>
  )
}

/** Shows import progress, but only once an import has taken longer than a moment. */
function ImportToast(): React.JSX.Element | null {
  const progress = useUI((s) => s.progress)
  const active = progress !== null
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!active) return setVisible(false)
    const timer = window.setTimeout(() => setVisible(true), 300)
    return () => window.clearTimeout(timer)
  }, [active])
  if (!progress || !visible) return null
  return (
    <div className="toast">
      <Spinner size={14} className="toast-spinner" />
      <div>
        <div className="toast-text">
          {progress.total > 1 ? `Importing ${progress.done + 1} of ${progress.total}…` : 'Importing…'}
        </div>
        <div className="toast-detail">{progress.current}</div>
      </div>
      <div className="toast-bar" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
    </div>
  )
}

function Toasts(): React.JSX.Element {
  const toasts = useUI((s) => s.toasts)
  const dismiss = useUI((s) => s.dismiss)
  return (
    <div className="toasts">
      <ImportToast />
      {toasts.map((t) => (
        <div key={t.id} className={'toast' + (t.tone === 'warn' ? ' warn' : '')}>
          {t.tone === 'warn' && <TriangleAlert size={14} className="toast-icon" />}
          <div>
            <div className="toast-text">{t.text}</div>
            {t.detail && <div className="toast-detail">{t.detail}</div>}
            {t.action && (
              <button
                className="toast-action"
                onClick={() => {
                  t.action?.run()
                  dismiss(t.id)
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
          <button className="icon-btn toast-close" onClick={() => dismiss(t.id)} aria-label="Dismiss">
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  )
}
