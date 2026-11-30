import { CloudRainWind, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { MediaItem } from '../../../shared/types'
import { mediaUrl } from '../api'
import { useLibrary } from '../stores/library'
import { matchesSearch } from '../stores/views'
import type { CueMode } from './MediaCue'
import { kb } from '../platform'
import { TypeIcon } from './MediaGrid'

/** Choose a picture, video or track to put into a note as a button. */
export function LibraryPicker({
  onPick,
  onClose
}: {
  onPick: (item: MediaItem, mode: CueMode) => void
  onClose: () => void
}): React.JSX.Element {
  const items = useLibrary((s) => s.items)
  const tagsById = useLibrary((s) => s.tagsById)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const results = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return items
      .filter((i) => words.every((w) => matchesSearch(i, w, tagsById)))
      .sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) || b.addedAt - a.addedAt)
      .slice(0, 40)
  }, [items, tagsById, query])

  useEffect(() => setIndex(0), [query])
  useEffect(() => {
    listRef.current?.querySelector('.qf-row.active')?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const pick = (item: MediaItem, ambience = false): void =>
    onPick(item, item.type !== 'audio' ? 'show' : ambience ? 'ambience' : 'music')

  return (
    <div className="qf-backdrop" onMouseDown={onClose}>
      <div className="qf-panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="qf-input">
          <Search size={17} />
          <input
            autoFocus
            value={query}
            placeholder="Add a picture, video or track to this note…"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Escape') onClose()
              else if (e.key === 'ArrowDown') {
                e.preventDefault()
                setIndex((i) => Math.min(results.length - 1, i + 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setIndex((i) => Math.max(0, i - 1))
              } else if (e.key === 'Enter' && results[index]) {
                e.preventDefault()
                pick(results[index], e.altKey)
              }
            }}
          />
          <kbd>esc</kbd>
        </div>
        <div className="qf-list" ref={listRef}>
          {results.map((item, i) => (
            <div
              key={item.id}
              className={'qf-row' + (i === index ? ' active' : '')}
              onMouseMove={() => setIndex(i)}
              onClick={() => pick(item)}
            >
              <span className="qf-thumb">
                {item.thumb ? <img src={mediaUrl(item.thumb)} alt="" /> : <TypeIcon type={item.type} size={15} />}
              </span>
              <span className="qf-main">
                <span className="qf-name">{item.name}</span>
                <span className="qf-sub">
                  {item.type === 'audio' ? 'Music · plays when clicked' : `${item.type === 'video' ? 'Video' : 'Picture'} · shows on screen when clicked`}
                </span>
              </span>
              {item.type === 'audio' && (
                <button
                  className="btn btn-small"
                  title={kb('Insert as ambience (loops under the music) — ⌥↵')}
                  onClick={(e) => {
                    e.stopPropagation()
                    pick(item, true)
                  }}
                >
                  <CloudRainWind size={13} /> As ambience
                </button>
              )}
              <span className="qf-action">Add</span>
            </div>
          ))}
          {!results.length && (
            <div className="qf-empty">{items.length ? `Nothing matches “${query}”.` : 'Your library is empty.'}</div>
          )}
        </div>
        <div className="qf-foot">
          <span>
            <kbd>↵</kbd> add to note
          </span>
          <span>
            <kbd>{kb('⌥↵')}</kbd> add music as ambience
          </span>
        </div>
      </div>
    </div>
  )
}
