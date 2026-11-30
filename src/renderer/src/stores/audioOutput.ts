import { create } from 'zustand'
import type { AudioOutputSetting, AudioSink, DisplayStatus } from '../../../shared/types'
import { api } from '../api'
import { useLive } from './live'
import { setAudioSink } from '../audioRouting'
import { words } from '../platform'

// Decides where sound goes. "Auto" sends music and video sound to the
// presentation screen's own speakers (HDMI audio), found by matching the
// audio device's name to the screen's name.

interface Device {
  id: string
  label: string
}

interface AudioOutputStore {
  devices: Device[]
  setting: AudioOutputSetting
  resolved: AudioSink
  autoMatched: boolean
  init(): Promise<void>
  choose(setting: AudioOutputSetting): void
}

const MAC_DEFAULT: AudioSink = { id: '', label: words.defaultOutput }

const GENERIC = new Set([
  'display', 'monitor', 'audio', 'output', 'speaker', 'speakers', 'hdmi', 'displayport', 'dp',
  'default', 'the', 'built', 'in', 'retina', 'usb', 'tv', 'screen'
])

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((t) => t.length >= 2 && !GENERIC.has(t))
}

export function matchScreenSpeaker(displayLabel: string, devices: Device[]): Device | null {
  const want = tokens(displayLabel)
  const compactDisplay = displayLabel.toLowerCase().replace(/[^a-z0-9]/g, '')
  let best: Device | null = null
  let bestScore = 0
  for (const d of devices) {
    const have = tokens(d.label)
    let score = want.filter((t) => have.includes(t)).length
    if (compactDisplay && d.label.toLowerCase().replace(/[^a-z0-9]/g, '').includes(compactDisplay)) score += 5
    if (score > bestScore) {
      best = d
      bestScore = score
    }
  }
  return best ?? devices.find((d) => /hdmi|displayport/i.test(d.label)) ?? null
}

function compute(
  setting: AudioOutputSetting,
  devices: Device[],
  status: DisplayStatus
): { resolved: AudioSink; autoMatched: boolean } {
  if (setting === 'system') return { resolved: MAC_DEFAULT, autoMatched: false }
  if (typeof setting === 'object') {
    const d = devices.find((x) => x.id === setting.id) ?? devices.find((x) => x.label === setting.label)
    return { resolved: d ?? MAC_DEFAULT, autoMatched: false }
  }
  if (status.mode === 'external' && status.label) {
    const d = matchScreenSpeaker(status.label, devices)
    if (d) return { resolved: d, autoMatched: true }
  }
  return { resolved: MAC_DEFAULT, autoMatched: false }
}

async function listDevices(): Promise<Device[]> {
  const all = await navigator.mediaDevices.enumerateDevices()
  return all
    .filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default' && d.deviceId !== 'communications')
    .map((d, i) => ({ id: d.deviceId, label: d.label || `Speaker ${i + 1}` }))
}

export const useAudioOutput = create<AudioOutputStore>((set, get) => {
  const recompute = (): void => {
    const { setting, devices, resolved } = get()
    const next = compute(setting, devices, useLive.getState().status)
    if (next.resolved.id !== resolved.id || next.resolved.label !== resolved.label) setAudioSink(next.resolved.id)
    set(next)
  }

  return {
    devices: [],
    setting: 'auto',
    resolved: MAC_DEFAULT,
    autoMatched: false,

    init: async () => {
      const [settings, devices] = await Promise.all([api.settings.get(), listDevices()])
      set({ setting: settings.audioOutput, devices })
      recompute()
      navigator.mediaDevices.addEventListener('devicechange', async () => {
        set({ devices: await listDevices() })
        recompute()
      })
      useLive.subscribe((s, prev) => {
        if (s.status !== prev.status) recompute()
      })
    },

    choose: (setting) => {
      set({ setting })
      void api.settings.set({ audioOutput: setting })
      recompute()
    }
  }
})
