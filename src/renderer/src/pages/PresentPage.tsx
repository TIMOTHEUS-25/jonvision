import { Film, Image as ImageIcon, Music, Plus, Upload } from 'lucide-react'
import { useMemo } from 'react'
import { LoadingArea, Segmented, SearchField, Spinner } from '../components/controls'
import { LivePanel } from '../components/LivePanel'
import { MediaGrid } from '../components/MediaGrid'
import { Filter, filterItems, useLibrary } from '../stores/library'
import { importWithDialog, useUI } from '../stores/ui'

export function PresentPage({ searchRef }: { searchRef: React.Ref<HTMLInputElement> }): React.JSX.Element {
  const items = useLibrary((s) => s.items)
  const loaded = useLibrary((s) => s.loaded)
  const importing = useUI((s) => s.progress !== null)
  const filter = useUI((s) => s.filter)
  const search = useUI((s) => s.presentSearch)
  const { setFilter, setPresentSearch } = useUI.getState()

  const visible = useMemo(() => filterItems(items, filter, search), [items, filter, search])
  const count = (t: Filter): number => (t === 'all' ? items.length : items.filter((i) => i.type === t).length)

  return (
    <div className="present">
      <section className="library">
        <div className="toolbar">
          <Segmented<Filter>
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: <>All <span className="count">{count('all')}</span></> },
              { value: 'image', label: <><ImageIcon size={14} /> Images <span className="count">{count('image')}</span></> },
              { value: 'video', label: <><Film size={14} /> Video <span className="count">{count('video')}</span></> },
              { value: 'audio', label: <><Music size={14} /> Music <span className="count">{count('audio')}</span></> }
            ]}
          />
          <div className="spacer" />
          <SearchField ref={searchRef} value={search} onChange={setPresentSearch} placeholder="Search  ⌘F" />
          <button className="btn btn-primary" onClick={() => void importWithDialog()}>
            {importing ? <Spinner size={13} /> : <Plus size={15} />} Import
          </button>
        </div>

        <div className="library-body">
          {!loaded ? (
            <LoadingArea />
          ) : items.length === 0 ? (
            <EmptyLibrary />
          ) : visible.length === 0 ? (
            <div className="empty small">
              <p>Nothing here{search ? ` matches “${search}”` : ' yet'}.</p>
            </div>
          ) : (
            <MediaGrid items={visible} />
          )}
        </div>
      </section>
      <LivePanel />
    </div>
  )
}

function EmptyLibrary(): React.JSX.Element {
  return (
    <div className="empty">
      <div className="empty-drop">
        <Upload size={30} />
        <h2>Drop your images, videos and music here</h2>
        <p>They’re sorted into Images, Video and Music automatically. Click anything to show it on the players’ screen.</p>
        <button className="btn btn-primary" onClick={() => void importWithDialog()}>
          <Plus size={15} /> Choose files…
        </button>
      </div>
    </div>
  )
}
