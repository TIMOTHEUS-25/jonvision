import { Search, Volume1, Volume2, VolumeX, X } from 'lucide-react'
import { forwardRef, useEffect, useRef, useState } from 'react'

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className = ''
}: {
  value: T
  options: { value: T; label: React.ReactNode; title?: string }[]
  onChange: (value: T) => void
  className?: string
}): React.JSX.Element {
  return (
    <div className={`segmented ${className}`} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={o.value === value}
          className={o.value === value ? 'active' : ''}
          title={o.title}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** A range slider that only seeks when you let go, so playback doesn't fight the drag. */
export function Scrubber({
  value,
  max,
  onSeek,
  disabled
}: {
  value: number
  max: number
  onSeek: (value: number) => void
  disabled?: boolean
}): React.JSX.Element {
  const [drag, setDrag] = useState<number | null>(null)
  const shown = drag ?? value
  const pct = max > 0 ? (shown / max) * 100 : 0
  const commit = (): void => {
    if (drag !== null) onSeek(drag)
    setDrag(null)
  }
  return (
    <input
      type="range"
      className="range"
      min={0}
      max={max || 1}
      step={0.1}
      value={shown}
      disabled={disabled || max <= 0}
      style={{ ['--pct' as string]: `${pct}%` }}
      onChange={(e) => setDrag(parseFloat(e.target.value))}
      onPointerUp={commit}
      onKeyUp={commit}
      onBlur={commit}
    />
  )
}

export function VolumeSlider({
  value,
  onChange,
  muted,
  onToggleMute,
  compact
}: {
  value: number
  onChange: (v: number) => void
  muted?: boolean
  onToggleMute?: () => void
  compact?: boolean
}): React.JSX.Element {
  const Icon = muted || value === 0 ? VolumeX : value < 0.5 ? Volume1 : Volume2
  return (
    <div className={'volume' + (compact ? ' compact' : '')}>
      <button
        className="icon-btn"
        onClick={onToggleMute ?? (() => onChange(value > 0 ? 0 : 0.8))}
        title={muted || value === 0 ? 'Unmute' : 'Mute'}
      >
        <Icon size={16} />
      </button>
      <input
        type="range"
        className="range"
        min={0}
        max={1}
        step={0.01}
        value={muted ? 0 : value}
        style={{ ['--pct' as string]: `${(muted ? 0 : value) * 100}%` }}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        aria-label="Volume"
      />
    </div>
  )
}

export const SearchField = forwardRef<
  HTMLInputElement,
  { value: string; onChange: (v: string) => void; placeholder?: string }
>(function SearchField({ value, onChange, placeholder = 'Search' }, ref) {
  return (
    <label className="search">
      <Search size={14} />
      <input
        ref={ref}
        value={value}
        spellCheck={false}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onChange('')
            e.currentTarget.blur()
          }
        }}
      />
      {value && (
        <button className="search-clear" onClick={() => onChange('')} aria-label="Clear search">
          <X size={12} />
        </button>
      )}
    </label>
  )
})

export function RenameInput({
  initial,
  onDone
}: {
  initial: string
  onDone: (name: string | null) => void
}): React.JSX.Element {
  const ref = useRef<HTMLInputElement>(null)
  const finished = useRef(false)
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  const finish = (name: string | null): void => {
    if (finished.current) return
    finished.current = true
    onDone(name)
  }
  return (
    <input
      ref={ref}
      className="rename-input"
      spellCheck={false}
      defaultValue={initial}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') finish(e.currentTarget.value)
        if (e.key === 'Escape') finish(null)
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  )
}

/**
 * Small circular loading indicator. `delayed` keeps it invisible for the first
 * quarter second, so things that load instantly never flash a spinner.
 */
export function Spinner({
  size = 14,
  delayed = false,
  className = ''
}: {
  size?: number
  delayed?: boolean
  className?: string
}): React.JSX.Element {
  return (
    <span
      className={`spinner${delayed ? ' delayed' : ''} ${className}`}
      style={{ width: size, height: size, borderWidth: size >= 20 ? 2.5 : size <= 10 ? 1.5 : 2 }}
      role="progressbar"
      aria-label="Loading"
    />
  )
}

/** A centred spinner filling its container, for areas that are still loading. */
export function LoadingArea(): React.JSX.Element {
  return (
    <div className="loading-area">
      <Spinner size={22} delayed />
    </div>
  )
}
