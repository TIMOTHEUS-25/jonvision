import { app, BrowserWindow, screen } from 'electron'
import { execFile } from 'child_process'
import fsp from 'fs/promises'
import path from 'path'
import type { Library } from './library'
import type { Presentation } from './presentation'

// Automated check, only run when JV_SMOKE is set: imports sample files, sends
// an image and a video to the output, plays music, saves screenshots to the
// JV_SMOKE folder, then quits. It uses a test window unless JV_SMOKE_EXTERNAL=1,
// in which case it takes over the real second screen for about 20 seconds.

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const log = (...args: unknown[]): void => console.log('[smoke]', ...args)

export async function runSmoke(opts: {
  operator: BrowserWindow
  library: Library
  presentation: Presentation
  outDir: string
  importPaths: string[]
  external: boolean
}): Promise<void> {
  const { operator, library, presentation, outDir, external } = opts
  await fsp.mkdir(outDir, { recursive: true })

  operator.webContents.on('console-message', (e) => log('operator console:', e.message))

  const capture = async (win: BrowserWindow | null, name: string): Promise<void> => {
    if (!win || win.isDestroyed()) return log('no window for', name)
    const img = await win.webContents.capturePage()
    await fsp.writeFile(path.join(outDir, name), img.toPNG())
  }
  // A real photo of the second screen (needs Screen Recording permission; skipped if refused).
  const photographScreen = (name: string): Promise<void> =>
    new Promise((resolve) => {
      execFile('screencapture', ['-x', '-D', '2', path.join(outDir, name)], (err) => {
        log(err ? `screencapture failed: ${err.message}` : `screencapture saved ${name}`)
        resolve()
      })
    })
  const js = (code: string): Promise<unknown> => operator.webContents.executeJavaScript(code)
  const outJs = (code: string): Promise<unknown> =>
    presentation.win && !presentation.win.isDestroyed()
      ? presentation.win.webContents.executeJavaScript(code)
      : Promise.resolve('no output window')
  const key = (k: string): Promise<unknown> =>
    js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true }))`)

  if (opts.importPaths.length) {
    const r = await library.importPaths(opts.importPaths, () => {})
    log('import', JSON.stringify({ added: r.added.map((i) => i.file), duplicates: r.duplicates, skipped: r.skipped }))
    await wait(150)
    await capture(operator, '1a-thumbnails-loading.png')
  }
  await wait(3000)
  await capture(operator, '1-library.png')

  if (external) {
    for (let i = 0; i < 20 && presentation.mode !== 'external'; i++) await wait(250)
    const win = presentation.win
    log('output mode', presentation.mode)
    if (win) {
      const bounds = win.getBounds()
      const display = screen.getDisplayMatching(bounds)
      const covers = JSON.stringify(bounds) === JSON.stringify(display.bounds)
      log('output window', JSON.stringify(bounds), 'on', display.label, JSON.stringify(display.bounds))
      log('covers whole screen:', covers, '| always on top:', win.isAlwaysOnTop(), '| focusable:', win.isFocusable())
      log('operator on', screen.getDisplayMatching(operator.getBounds()).label)
    }
  } else {
    presentation.setTestWindow(true)
    await wait(1500)
  }
  presentation.win?.webContents.on('console-message', (e) => log('output console:', e.message))
  log('sound output setting shows', await js(`document.querySelector('.foot-row select option:checked')?.textContent ?? null`))

  log('clicked image', await js(`(() => { const el = document.querySelector('[data-type="image"]'); el?.click(); return !!el })()`))
  await wait(1500)
  await capture(operator, '2-operator-image.png')
  await capture(presentation.win, '2-output-image.png')
  if (external) await photographScreen('2-second-screen-photo.png')

  log('clicked video', await js(`(() => { const el = document.querySelector('[data-type="video"]'); el?.click(); return !!el })()`))
  await wait(3500)
  await capture(operator, '3-operator-video.png')
  await capture(presentation.win, '3-output-video.png')
  log('video time text', await js(`document.querySelector('[data-testid="video-time"]')?.textContent ?? null`))
  log(
    'output video sound goes to',
    await outJs(
      `navigator.mediaDevices.enumerateDevices().then(ds => { const v = document.querySelector('video'); if (!v) return 'no video'; if (!v.sinkId) return 'Mac default'; return ds.find(d => d.deviceId === v.sinkId)?.label ?? v.sinkId })`
    )
  )

  await key('b')
  await wait(600)
  await capture(presentation.win, '3b-output-blackout.png')
  await key('b')

  const firstImage = library.data.items.find((i) => i.type === 'image')
  if (firstImage) library.setStandby(firstImage.id)
  await wait(300)
  await key('Escape')
  await wait(1200)
  await capture(presentation.win, '3c-output-standby.png')
  await capture(operator, '3c-operator-standby.png')

  operator.webContents.send('menu', { type: 'nav', page: 'music' })
  await wait(600)
  log('clicked track', await js(`(() => { const el = document.querySelector('[data-track]'); el?.click(); return !!el })()`))
  await wait(2000)
  await capture(operator, '4-music.png')
  log('music time text', await js(`document.querySelector('[data-testid="music-time"]')?.textContent ?? null`))
  log(
    'music goes to',
    await js(
      `navigator.mediaDevices.enumerateDevices().then(ds => { const id = window.jvDebug.musicSinkId(); return id ? (ds.find(d => d.deviceId === id)?.label ?? id) : 'Mac default' })`
    )
  )
  await key(' ')
  await wait(500)

  app.quit()
}
