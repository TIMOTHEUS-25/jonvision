import { clamp01 } from './format'

// Every sound JonVision plays (music, ambience, sound effects) is registered
// here, so they all go to the chosen speakers and can fade smoothly.

type SinkElement = HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> }

const elements = new Set<SinkElement>()
let sinkId = ''

function route(el: SinkElement): void {
  el.setSinkId?.(sinkId).catch((err) => {
    console.warn('Could not switch audio output', err)
    void el.setSinkId?.('')
  })
}

export function registerAudio(el: HTMLMediaElement): void {
  elements.add(el)
  if (sinkId) route(el)
}

export function unregisterAudio(el: HTMLMediaElement): void {
  elements.delete(el)
}

/** Routes all sound to an audio output ('' = Mac default). */
export function setAudioSink(id: string): void {
  sinkId = id
  elements.forEach(route)
}

/** A volume fader for one element. Runs on timers so it finishes even when the window is hidden. */
export function createFader(el: HTMLMediaElement): { to(target: number, ms: number): Promise<void>; cancel(): void } {
  let timer: number | null = null
  const cancel = (): void => {
    if (timer !== null) window.clearInterval(timer)
    timer = null
  }
  return {
    cancel,
    to(target, ms) {
      cancel()
      const from = el.volume
      const start = performance.now()
      return new Promise((resolve) => {
        timer = window.setInterval(() => {
          const t = Math.min(1, (performance.now() - start) / ms)
          el.volume = clamp01(from + (target - from) * t)
          if (t >= 1) {
            cancel()
            resolve()
          }
        }, 16)
      })
    }
  }
}
