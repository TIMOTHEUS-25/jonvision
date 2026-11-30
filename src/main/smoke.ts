import { app, BrowserWindow, screen } from 'electron'
import { execFile } from 'child_process'
import fsp from 'fs/promises'
import path from 'path'
import type { Library } from './library'
import { exportNote } from './noteExport'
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
    const r = await library.importPaths(opts.importPaths, null, () => {})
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
  await capture(presentation.win, '1b-output-holding-slide.png')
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

  await organisationChecks({ operator, library, presentation, capture, js })
  await notesChecks({ operator, library, capture, js, outDir })
  await sessionChecks({ operator, library, presentation, capture, js })

  app.quit()
}

/** Phase 3: write a note with real typing, style it, paste a picture, export it. */
async function notesChecks(ctx: {
  operator: BrowserWindow
  library: Library
  capture: (win: BrowserWindow | null, name: string) => Promise<void>
  js: (code: string) => Promise<unknown>
  outDir: string
}): Promise<void> {
  const { operator, library, capture, js, outDir } = ctx
  const wc = operator.webContents
  const press = async (keyCode: string): Promise<void> => {
    wc.sendInputEvent({ type: 'keyDown', keyCode })
    if (keyCode === 'Enter') wc.sendInputEvent({ type: 'char', keyCode: '\r' })
    wc.sendInputEvent({ type: 'keyUp', keyCode })
    await wait(120)
  }
  const click = (selector: string): Promise<unknown> =>
    js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); el?.click(); return !!el })()`)

  // A note made inside a folder belongs to it.
  const strahd = library.data.folders.find((f) => f.name === 'Curse of Strahd')?.id
  wc.send('menu', { type: 'nav', page: 'notes' })
  await wait(500)
  if (strahd) await js(`document.querySelector('.notes-page [data-folder-id="${strahd}"]')?.click()`)
  await wait(300)
  wc.send('menu', { type: 'newNote' })
  await wait(900)
  log('title focused', await js(`document.activeElement?.className`))
  await wc.insertText('Session 4 prep')
  await press('Enter') // title → note body

  await js(`(() => {
    const sel = document.querySelector('.note-toolbar select')
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, 'h2')
    sel.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  await wc.insertText('Arrival at the Blood on the Vine tavern')
  await press('Enter')
  await wc.insertText('The party pushes open the door. ')
  await click('.note-toolbar [title="Bold (⌘B)"]')
  await wc.insertText('Ismark')
  await click('.note-toolbar [title="Bold (⌘B)"]')
  await wc.insertText(' sits alone by the fire.')
  await press('Enter')
  await click('.note-toolbar [title="Quote (for read-aloud text)"]')
  await wc.insertText('A cold wind follows you in from the mist.')
  await press('Enter')
  await press('Enter')
  await click('.note-toolbar [title="Checklist"]')
  await wc.insertText('Roll initiative')
  await press('Enter')
  await wc.insertText('Show the tavern map')
  await press('Enter')
  await press('Enter')

  // Paste a picture, the way ⌘V does with an image on the clipboard.
  const city = library.data.items.find((i) => i.name === 'City Map')
  if (city?.thumb) {
    const b64 = (await fsp.readFile(library.abs(city.thumb))).toString('base64')
    log(
      'pasted picture',
      await js(`(async () => {
        const bin = atob('${b64}')
        const bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        const blob = new Blob([bytes], { type: 'image/jpeg' })
        const dt = new DataTransfer()
        dt.items.add(new File([blob], 'map.jpg', { type: 'image/jpeg' }))
        document.querySelector('.note-content').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
        return blob.size
      })()`)
    )
  }
  await wait(2000)
  await capture(operator, '12-note-editor.png')
  log('save status', await js(`document.querySelector('.tb-status')?.textContent`))

  const note = library.data.notes.find((n) => n.title === 'Session 4 prep')
  if (!note) return log('NOTE NOT SAVED')
  const html = await library.readNote(note.id)
  log('note saved', JSON.stringify({ title: note.title, folders: note.folderIds.map((id) => library.folderPath(id)), preview: note.preview }))
  log('note html has', JSON.stringify({
    h2: html.includes('<h2'),
    bold: html.includes('<strong>Ismark</strong>'),
    quote: html.includes('<blockquote'),
    checklist: html.includes('data-type="taskList"'),
    image: /<img[^>]+Notes\/images\//.test(html)
  }))

  for (const format of ['pdf', 'docx', 'html'] as const) {
    const out = path.join(outDir, `note-export.${format}`)
    await exportNote({ library, id: note.id, format, window: null, outPath: out })
    const size = await fsp.stat(out).then((s) => s.size).catch(() => 0)
    log(`exported ${format}`, size, 'bytes')
  }

  // The note shows up from the folder on the Present page, and in Quick Find.
  wc.send('menu', { type: 'nav', page: 'present' })
  await wait(300)
  if (strahd) await js(`document.querySelector('.present [data-folder-id="${strahd}"]')?.click()`)
  await wait(600)
  log('folder note links', await js(`[...document.querySelectorAll('.folder-note')].map(e => e.textContent)`))
  await capture(operator, '13-folder-with-note.png')
  wc.send('menu', { type: 'quickFind' })
  await wait(300)
  await wc.insertText('ismark')
  await wait(400)
  log('quick find "ismark"', await js(`[...document.querySelectorAll('.qf-row .qf-name')].map(e => e.textContent)`))
  await js(`document.querySelector('.qf-input input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  wc.send('menu', { type: 'nav', page: 'notes' })
  await wait(600)
  await capture(operator, '14-notes-page.png')
}

/** Phase 2: folders from Finder folders, tags, favourites, folder view, Quick Find, multi-select. */
async function organisationChecks(ctx: {
  operator: BrowserWindow
  library: Library
  presentation: Presentation
  capture: (win: BrowserWindow | null, name: string) => Promise<void>
  js: (code: string) => Promise<unknown>
}): Promise<void> {
  const { operator, library, presentation, capture, js } = ctx
  const byName = (name: string): string | undefined => library.data.items.find((i) => i.name === name)?.id
  const folderNamed = (name: string): string | undefined => library.data.folders.find((f) => f.name === name)?.id

  log('folders', JSON.stringify(library.data.folders.map((f) => library.folderPath(f.id)).sort()))
  for (const item of library.data.items) {
    log('  item', item.name, '→', item.folderIds.map((id) => library.folderPath(id)).join(', ') || '(no folder)')
  }

  // Tags and favourites.
  const combat = library.createTag('Combat', 'red')
  const blue = library.createTag('', 'blue')
  const dragon = byName('Dragon Lair')
  const ocean = byName('Ocean Waves')
  const tavern = byName('Tavern')
  if (dragon && ocean) library.setTag([dragon, ocean], combat.id, true)
  if (tavern) {
    library.setTag([tavern], blue.id, true)
    library.setFavorite([tavern], true)
  }

  // Dropping an already-imported file into a folder files it there instead of duplicating it.
  const strahd = folderNamed('Curse of Strahd')
  if (strahd && tavern) {
    const r = await library.importPaths(
      [path.join(path.dirname(process.env.JV_SMOKE_IMPORT?.split('\n')[0] ?? ''), 'Tavern.heic')],
      strahd,
      () => {}
    )
    log('re-import into folder', JSON.stringify({ added: r.added.length, duplicates: r.duplicates, folders: r.folders }))
    log('Tavern now in', library.get(tavern)?.folderIds.map((id) => library.folderPath(id)))
  }

  operator.webContents.send('menu', { type: 'nav', page: 'present' })
  await wait(500)
  if (strahd) {
    log('opened folder', await js(`(() => { const el = document.querySelector('[data-folder-id="${strahd}"]'); el?.click(); return !!el })()`))
  }
  await wait(900)
  await capture(operator, '5-folder.png')
  log('header', await js(`document.querySelector('.view-title')?.textContent`))
  log('tiles', await js(`[...document.querySelectorAll('.folder-tile .card-name-text')].map(e => e.textContent)`))
  log('cards', await js(`[...document.querySelectorAll('.card[data-item-id] .card-name-text')].map(e => e.textContent)`))

  // ⌘-click two cards to select them.
  await js(`(() => {
    const cards = [...document.querySelectorAll('.card[data-item-id]')].slice(0, 2)
    cards.forEach(c => c.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true })))
  })()`)
  await wait(400)
  await capture(operator, '6-selection.png')
  log('selection chip', await js(`document.querySelector('.selection-chip')?.textContent ?? null`))

  // Tag view.
  await js(`document.querySelector('[data-tag-id="${combat.id}"]')?.click()`)
  await wait(500)
  log('tag view cards', await js(`[...document.querySelectorAll('.card[data-item-id] .card-name-text')].map(e => e.textContent)`))

  // Quick Find: type "drag", press Enter, the Dragon Lair goes live.
  operator.webContents.send('menu', { type: 'quickFind' })
  await wait(300)
  await operator.webContents.insertText('drag')
  await wait(400)
  await capture(operator, '7-quickfind.png')
  log('quick find results', await js(`[...document.querySelectorAll('.qf-row .qf-name')].map(e => e.textContent)`))
  await js(`document.querySelector('.qf-input input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`)
  await wait(1500)
  log('live after quick find', await js(`document.querySelector('.now-label')?.textContent`))
  await capture(presentation.win, '7-output-after-quickfind.png')

  // Favourites view.
  await js(`[...document.querySelectorAll('.side-row')].find(r => r.textContent.startsWith('Favourites'))?.click()`)
  await wait(400)
  log('favourites cards', await js(`[...document.querySelectorAll('.card[data-item-id] .card-name-text')].map(e => e.textContent)`))
  await capture(operator, '8-favourites.png')

  // The new-tag form (as opened from right-click → Tags → New Tag…), then naming a folder in place.
  if (dragon) operator.webContents.send('menu', { type: 'newTag', itemIds: [dragon] })
  await wait(400)
  await operator.webContents.insertText('Boss')
  await wait(200)
  await capture(operator, '9-new-tag.png')
  await js(`document.querySelector('.new-tag input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`)
  await wait(500)
  log('tags now', JSON.stringify(library.data.tags.map((t) => t.name || `(${t.color})`)))
  log('Dragon Lair tags', library.get(dragon ?? '')?.tagIds.map((id) => library.tag(id)?.name || library.tag(id)?.color))
  const maps = folderNamed('Maps')
  if (maps) operator.webContents.send('menu', { type: 'renameFolder', id: maps })
  await wait(500)
  await capture(operator, '10-rename-folder.png')
  await js(`document.activeElement?.blur()`)
  await wait(300)

  // Drag and drop, using the same events a real drag fires.
  const dragTo = (cardName: string, targetSelector: string): Promise<unknown> =>
    js(`(() => {
      const card = [...document.querySelectorAll('.card[data-item-id]')].find(c => c.textContent.includes(${JSON.stringify(cardName)}))
      const target = document.querySelector(${JSON.stringify(targetSelector)})
      if (!card || !target) return 'missing card or target'
      const dt = new DataTransfer()
      card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }))
      for (const type of ['dragenter', 'dragover', 'drop']) {
        target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }))
      }
      return 'dropped'
    })()`)
  const musicFolder = library.data.folders.find((f) => f.name === 'Music' && f.parentId === strahd)?.id
  const boss = library.data.tags.find((t) => t.name === 'Boss')?.id
  if (musicFolder && tavern) {
    log('drag Tavern onto Music folder:', await dragTo('Tavern', `[data-folder-id="${musicFolder}"]`))
    await wait(500)
    log('Tavern now in', library.get(tavern)?.folderIds.map((id) => library.folderPath(id)))
  }
  if (boss && ocean) {
    log('drag Ocean Waves onto Boss tag:', await dragTo('Ocean Waves', `[data-tag-id="${boss}"]`))
    await wait(500)
    log('Ocean Waves tags', library.get(ocean)?.tagIds.map((id) => library.tag(id)?.name))
  }
  await capture(operator, '11-after-drag.png')
}

/** Phase 4: show buttons in notes, text on screen, soundboard, ambience, YouTube. */
async function sessionChecks(ctx: {
  operator: BrowserWindow
  library: Library
  presentation: Presentation
  capture: (win: BrowserWindow | null, name: string) => Promise<void>
  js: (code: string) => Promise<unknown>
}): Promise<void> {
  const { operator, library, presentation, capture, js } = ctx
  const wc = operator.webContents
  const enter = (selector: string): Promise<unknown> =>
    js(`document.querySelector(${JSON.stringify(selector)})?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`)

  // A show button for the Tavern picture, added from the library picker.
  wc.send('menu', { type: 'nav', page: 'notes' })
  await wait(700)
  await js(`document.querySelector('.note-content')?.focus()`)
  await js(`[...document.querySelectorAll('.note-toolbar button')].find(b => b.textContent.includes('From library'))?.click()`)
  await wait(400)
  await wc.insertText('tavern')
  await wait(300)
  await enter('.qf-input input')
  await wait(1200)
  log('cue in note', await js(`[...document.querySelectorAll('.note-content .cue .cue-name')].map(e => e.textContent)`))
  await js(`document.querySelector('.note-content .cue')?.click()`)
  await wait(1500)
  log('live after clicking cue', await js(`document.querySelector('.live-mini-name')?.textContent`))
  await capture(operator, '15-note-with-cue.png')
  const note = library.data.notes.find((n) => n.title === 'Session 4 prep')
  if (note) log('cue saved in note file', (await library.readNote(note.id)).includes('data-cue='))

  // Click inside the read-aloud quote and show it on screen.
  await js(`(() => {
    const p = document.querySelector('.note-content blockquote p')
    if (!p) return
    const range = document.createRange()
    range.setStart(p.firstChild, 3)
    range.collapse(true)
    const sel = window.getSelection()
    sel.removeAllRanges()
    sel.addRange(range)
  })()`)
  await wait(300)
  await js(`[...document.querySelectorAll('.note-toolbar button')].find(b => b.textContent.includes('Show on screen'))?.click()`)
  await wait(1500)
  log('live after show text', await js(`document.querySelector('.live-mini-name')?.textContent`))
  await capture(presentation.win, '16-output-text.png')

  // Sound effects: key 1 plays the first pad.
  const glass = library.data.items.find((i) => i.name === 'Glass Chime')
  const sub = library.data.items.find((i) => i.name === 'Submarine Ping')
  if (glass && sub) library.setSoundboard([glass.id, sub.id])
  await wait(400)
  await js(`document.activeElement?.blur()`)
  await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }))`)
  await wait(300)
  log('sound effects played', await js(`window.jvDebug.sfxPlayed()`))

  // Ambience, started the way the right-click menu does.
  if (sub) wc.send('menu', { type: 'playAmbience', id: sub.id })
  wc.send('menu', { type: 'nav', page: 'music' })
  await wait(1500)
  log('ambience card', await js(`document.querySelector('.extra-card .extra-title')?.textContent ?? null`))

  // YouTube: paste a link, the player appears and stays on screen.
  await js(`document.querySelector('.yt-input input')?.focus()`)
  await wc.insertText('https://www.youtube.com/watch?v=aqz-KE-bpKQ')
  await enter('.yt-input input')
  await wait(9000)
  log('youtube saved', JSON.stringify(library.data.youtube.map((y) => y.title)))
  log('youtube player', await js(`!!document.querySelector('.yt-float iframe')`))
  await capture(operator, '17-music-page.png')
  wc.send('menu', { type: 'nav', page: 'present' })
  await wait(600)
  await capture(operator, '18-present-with-youtube.png')
}
