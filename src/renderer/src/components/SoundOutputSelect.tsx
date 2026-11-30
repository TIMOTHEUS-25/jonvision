import { words } from '../platform'
import { useAudioOutput } from '../stores/audioOutput'

/** Where music and video sound go. One setting, shown on Present and Music. */
export function SoundOutputSelect(): React.JSX.Element {
  const { devices, setting, resolved, autoMatched, choose } = useAudioOutput()

  const value = setting === 'auto' ? 'auto' : setting === 'system' ? 'system' : `dev:${setting.id}`
  const autoLabel = autoMatched ? `Auto: ${resolved.label}` : `Auto: ${words.defaultOutput.replace(' output', '')}`

  return (
    <select
      className="select"
      value={value}
      title="Where music and video sound play"
      onChange={(e) => {
        e.currentTarget.blur()
        const v = e.target.value
        if (v === 'auto' || v === 'system') return choose(v)
        const d = devices.find((x) => `dev:${x.id}` === v)
        if (d) choose({ id: d.id, label: d.label })
      }}
    >
      <option value="auto">{autoLabel}</option>
      <option value="system">{words.defaultOutput}</option>
      {devices.length > 0 && (
        <optgroup label="Speakers">
          {devices.map((d) => (
            <option key={d.id} value={`dev:${d.id}`}>
              {d.label}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  )
}
