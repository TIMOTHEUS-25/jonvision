import { CornerDownLeft, Folder as FolderIcon, NotebookPen, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { tagColor, tagName } from '../../../shared/tags'
import { mediaUrl } from '../api'
import { folderTrail, useLibrary } from '../stores/library'
import { useLive } from '../stores/live'
import { useMusic } from '../stores/music'
import { noteTitle, useNotes } from '../stores/notes'
import { QuickResult, quickFind } from '../stores/quickFind'
import { useUI } from '../stores/ui'
import { openFolder } from '../stores/views'
import { TypeIcon } from './MediaGrid'

/** ⌘K: type part of a name, tag or folder, press Enter to show or play it. */
export function QuickFind(): React.JSX.Element | null {
  const open = useUI((s) => s.quickFindOpen)
  return open ? <QuickFindPanel /> : null
}

function activate(r: QuickResult): void {
  const ui = useUI.getState()
  ui.setQuickFind(false)
  if (r.kind === 'folder') return openFolder(r.folder.id)
  if (r.kind === 'note') {
    useNotes.getState().open(r.note.id)
    return ui.setPage('notes')
  }
  if (r.kind === 'tag') {
    ui.setPage('present')
    return ui.setView({ kind: 'tag', id: r.tag.id })
  }
  if (r.item.type === 'audio') {
    const tracks = useLibrary
      .getState()
      .items.filter((i) => i.type === 'audio')
      .sort((a, b) => b.addedAt - a.addedAt)
      .map((i) => i.id)
    void useMusic.getState().play(r.item.id, tracks)
  } else {
    useLive.getState().goLive(r.item)
  }
}

function QuickFindPanel(): React.JSX.Element {
  const items = useLibrary((s) => s.items)
  const folders = useLibrary((s) => s.folders)
  const tags = useLibrary((s) => s.tags)
  const notes = useLibrary((s) => s.notes)
  const noteTexts = useNotes((s) => s.texts)
  const foldersById = useLibrary((s) => s.foldersById)
  const tagsById = useLibrary((s) => s.tagsById)
  const liveId = useLive((s) => s.content?.itemId)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const close = (): void => useUI.getState().setQuickFind(false)

  const { title, results } = useMemo(
    () => quickFind(query, { items, notes, noteTexts, folders, tags, foldersById, tagsById }),
    [query, items, notes, noteTexts, folders, tags, foldersById, tagsById]
  )

  useEffect(() => setIndex(0), [query])
  useEffect(() => {
    listRef.current?.querySelector('.qf-row.active')?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const onKeyDown = (e: React.KeyboardEvent): void => {
    e.stopPropagation()
    if (e.key === 'Escape') close()
    else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setIndex((i) => Math.min(results.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setIndex((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter' && results[index]) {
      e.preventDefault()
      activate(results[index])
    }
  }

  return (
    <div className="qf-backdrop" onMouseDown={close}>
      <div className="qf-panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="qf-input">
          <Search size={17} />
          <input
            autoFocus
            value={query}
            placeholder="Find a picture, video, track, note, folder or tag…"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
          />
          <kbd>esc</kbd>
        </div>
        <div className="qf-list" ref={listRef}>
          {title && results.length > 0 && <div className="qf-title">{title}</div>}
          {results.map((r, i) => (
            <div
              key={`${r.kind}-${r.kind === 'item' ? r.item.id : r.kind === 'note' ? r.note.id : r.kind === 'folder' ? r.folder.id : r.tag.id}`}
              className={'qf-row' + (i === index ? ' active' : '')}
              onMouseMove={() => setIndex(i)}
              onClick={() => activate(r)}
            >
              {r.kind === 'item' && (
                <>
                  <span className="qf-thumb">
                    {r.item.thumb ? <img src={mediaUrl(r.item.thumb)} alt="" /> : <TypeIcon type={r.item.type} size={15} />}
                  </span>
                  <span className="qf-main">
                    <span className="qf-name">
                      {r.item.name}
                      {r.item.tagIds.slice(0, 4).map((id) => {
                        const t = tagsById.get(id)
                        return t ? <i key={id} className="qf-dot" style={{ background: tagColor(t.color).hex }} title={tagName(t)} /> : null
                      })}
                    </span>
                    <span className="qf-sub">
                      {r.item.type === 'audio' ? 'Music' : r.item.type === 'video' ? 'Video' : 'Image'}
                      {r.item.folderIds[0] && foldersById.get(r.item.folderIds[0])
                        ? ` · ${folderTrail(r.item.folderIds[0], foldersById)
                            .map((f) => f.name)
                            .join(' / ')}`
                        : ''}
                    </span>
                  </span>
                  {r.item.id === liveId && <span className="pill pill-live">LIVE</span>}
                  <span className="qf-action">{r.item.type === 'audio' ? 'Play' : 'Show'}</span>
                </>
              )}
              {r.kind === 'note' && (
                <>
                  <span className="qf-thumb">
                    <NotebookPen size={15} />
                  </span>
                  <span className="qf-main">
                    <span className="qf-name">{noteTitle(r.note)}</span>
                    <span className="qf-sub">Note{r.note.preview ? ` · ${r.note.preview}` : ''}</span>
                  </span>
                  <span className="qf-action">Open</span>
                </>
              )}
              {r.kind === 'folder' && (
                <>
                  <span className="qf-thumb">
                    <FolderIcon size={15} />
                  </span>
                  <span className="qf-main">
                    <span className="qf-name">{r.folder.name}</span>
                    <span className="qf-sub">
                      Folder
                      {r.folder.parentId
                        ? ` · in ${folderTrail(r.folder.parentId, foldersById)
                            .map((f) => f.name)
                            .join(' / ')}`
                        : ''}
                    </span>
                  </span>
                  <span className="qf-action">Open</span>
                </>
              )}
              {r.kind === 'tag' && (
                <>
                  <span className="qf-thumb">
                    <i className="tag-dot" style={{ background: tagColor(r.tag.color).hex }} />
                  </span>
                  <span className="qf-main">
                    <span className="qf-name">{tagName(r.tag)}</span>
                    <span className="qf-sub">Tag</span>
                  </span>
                  <span className="qf-action">Open</span>
                </>
              )}
              {i === index && <CornerDownLeft size={14} className="qf-enter" />}
            </div>
          ))}
          {query && results.length === 0 && <div className="qf-empty">Nothing matches “{query}”.</div>}
          {!query && results.length === 0 && <div className="qf-empty">Your library is empty. Drop some files in first.</div>}
        </div>
        <div className="qf-foot">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> to choose
          </span>
          <span>
            <kbd>↵</kbd> to show, play or open
          </span>
        </div>
      </div>
    </div>
  )
}
