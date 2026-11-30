import { app, BrowserWindow, dialog, ipcMain, Menu, MenuItemConstructorOptions, screen, session, shell } from 'electron'
import fs from 'fs'
import path from 'path'
import type { ItemPatch } from '../shared/api'
import type { AppSettings, ImportProgress, LiveState, MenuEvent, VideoCommand, VideoStatus } from '../shared/types'
import type { NotePatch } from '../shared/api'
import type { NoteExportFormat } from '../shared/types'
import { createContextMenus } from './contextMenus'
import { Library } from './library'
import { exportNote } from './noteExport'
import { describeYouTube } from './youtube'
import { buildAppMenu } from './menu'
import { Presentation } from './presentation'
import { handleMediaProtocol, registerMediaScheme } from './protocol'
import { Settings } from './settings'
import { runSmoke } from './smoke'

registerMediaScheme()
app.setName('JonVision')

const smokeDir = process.env.JV_SMOKE
const smokeExternal = process.env.JV_SMOKE_EXTERNAL === '1'
const settings = new Settings()
const MIN_SPLASH_MS = 1500
let operator: BrowserWindow | null = null
let splash: BrowserWindow | null = null
let splashShownAt = 0
let revealed = false
let library: Library
let presentation: Presentation
let menus: ReturnType<typeof createContextMenus>
let quitConfirmed = false

function createWindow(options: Electron.BrowserWindowConstructorOptions, spellcheck = false): BrowserWindow {
  const win = new BrowserWindow({
    ...options,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
      spellcheck
    }
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  // Files dropped outside a drop target must never navigate the window away.
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  return win
}

function loadView(win: BrowserWindow, view: 'operator' | 'output'): void {
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    win.loadURL(view === 'output' ? `${devUrl}#output` : devUrl)
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'), view === 'output' ? { hash: 'output' } : undefined)
  }
}

/** The laptop's own screen if there is one: the operator window and splash go here. */
function homeDisplay(): Electron.Display {
  return screen.getAllDisplays().find((d) => d.internal) ?? screen.getPrimaryDisplay()
}

function createSplash(): void {
  const area = homeDisplay().workArea
  const width = 760
  const height = 428
  const win = new BrowserWindow({
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    width,
    height,
    title: 'JonVision',
    frame: false,
    show: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    backgroundColor: '#0e0e10',
    webPreferences: { contextIsolation: true, sandbox: true }
  })
  splash = win
  win.once('ready-to-show', () => {
    if (win.isDestroyed()) return
    win.show()
    splashShownAt = Date.now()
    if (smokeDir) {
      setTimeout(async () => {
        if (win.isDestroyed()) return
        const img = await win.webContents.capturePage()
        fs.writeFileSync(path.join(smokeDir, '0-splash.png'), img.toPNG())
      }, 500)
    }
  })
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) win.loadURL(`${devUrl}/splash.html`)
  else win.loadFile(path.join(__dirname, '../renderer/splash.html'))
}

/** Shows the main window once it has loaded, keeping the splash up for a moment at least. */
function revealOperator(): void {
  if (revealed || !operator) return
  revealed = true
  const wait = splashShownAt ? Math.max(0, MIN_SPLASH_MS - (Date.now() - splashShownAt)) : 0
  setTimeout(() => {
    if (operator && !operator.isDestroyed()) operator.show()
    closeSplash()
  }, wait)
}

function closeSplash(): void {
  const win = splash
  splash = null
  if (!win || win.isDestroyed()) return
  let opacity = 1
  const timer = setInterval(() => {
    opacity -= 0.12
    if (win.isDestroyed()) return clearInterval(timer)
    if (opacity <= 0) {
      clearInterval(timer)
      win.destroy()
    } else {
      win.setOpacity(opacity)
    }
  }, 16)
}

/** Explains why JonVision can't start and quits, rather than leaving the splash up forever. */
async function failStartup(message: string, detail: string, settingsUrl?: string): Promise<void> {
  console.error(message, detail)
  if (smokeDir) return app.exit(1)
  // Hide rather than close: closing the last window would quit before the message shows.
  if (splash && !splash.isDestroyed()) splash.hide()
  const buttons = settingsUrl ? ['Open System Settings', 'Quit'] : ['Quit']
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    message,
    detail,
    buttons,
    defaultId: 0,
    cancelId: buttons.length - 1
  })
  if (settingsUrl && response === 0) await shell.openExternal(settingsUrl).catch(() => {})
  app.exit(1)
}

/** Opens the library, or explains what's wrong and quits. Returns false if JonVision can't go on. */
async function loadLibrary(root: string): Promise<boolean> {
  try {
    await library.load()
    return true
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    const reason = err instanceof Error ? err.message : String(err)
    // macOS answers EPERM when someone clicked Don't Allow on the Documents folder prompt.
    if (process.platform === 'darwin' && !process.env.JONVISION_LIBRARY && (code === 'EPERM' || code === 'EACCES')) {
      await failStartup(
        'JonVision needs access to your Documents folder',
        'Your library is kept in Documents › JonVision Library, but macOS isn’t letting JonVision use the Documents folder.\n\n' +
          'In System Settings, go to Privacy & Security › Files & Folders, turn on Documents under JonVision, then open JonVision again.',
        'x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders'
      )
    } else {
      await failStartup('JonVision couldn’t open its library', `${root}\n\n${reason}`)
    }
    return false
  }
}

function sendToOperator(channel: string, payload: unknown): void {
  if (operator && !operator.isDestroyed()) operator.webContents.send(channel, payload)
}

const sendMenu = (event: MenuEvent): void => sendToOperator('menu', event)
const sendProgress = (p: ImportProgress): void => sendToOperator('library:progress', p)

function createOperator(): void {
  // Open on the laptop's own screen so the external one is free for players.
  const area = homeDisplay().workArea
  const width = Math.min(1440, Math.round(area.width * 0.9))
  const height = Math.min(900, Math.round(area.height * 0.9))

  const win = createWindow({
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    width,
    height,
    minWidth: 1024,
    minHeight: 620,
    title: 'JonVision',
    show: false,
    backgroundColor: '#111215',
    // The nav bar sits in the title bar: Mac traffic lights on the left,
    // Windows minimise/maximise/close drawn over the right-hand side.
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 18, y: 18 } }
      : { titleBarStyle: 'hidden' as const, titleBarOverlay: { color: '#15161a', symbolColor: '#a4a6ae', height: 52 } })
  }, true)
  operator = win

  // Right-click in text (notes, titles): spelling suggestions, then cut/copy/paste.
  win.webContents.on('context-menu', (_e, params) => {
    if (!params.isEditable) return
    const template: MenuItemConstructorOptions[] = params.dictionarySuggestions
      .slice(0, 5)
      .map((word) => ({ label: word, click: () => win.webContents.replaceMisspelling(word) }))
    if (params.misspelledWord) {
      template.push({
        label: 'Learn Spelling',
        click: () => win.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord)
      })
    }
    if (template.length) template.push({ type: 'separator' })
    template.push(
      { role: 'cut', enabled: params.editFlags.canCut },
      { role: 'copy', enabled: params.editFlags.canCopy },
      { role: 'paste', enabled: params.editFlags.canPaste },
      { type: 'separator' },
      { role: 'selectAll' }
    )
    Menu.buildFromTemplate(template).popup({ window: win })
  })

  // Shown by revealOperator() when the page says it's ready; this is only a fallback.
  win.once('ready-to-show', () => setTimeout(revealOperator, 8000))
  win.on('close', (e) => {
    if (quitConfirmed || smokeDir || presentation.mode !== 'external') return
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      message: 'Quit JonVision?',
      detail: 'The players’ screen will go dark.',
      buttons: ['Quit', 'Cancel'],
      defaultId: 1,
      cancelId: 1
    })
    if (choice === 0) quitConfirmed = true
    else e.preventDefault()
  })
  win.on('closed', () => {
    operator = null
    presentation.shutdown()
    app.quit()
  })
  loadView(win, 'operator')
}

async function runNoteExport(id: string, format: NoteExportFormat): Promise<string | null> {
  try {
    return await exportNote({ library, id, format, window: operator })
  } catch (err) {
    console.error('Export failed', err)
    if (operator) {
      void dialog.showMessageBox(operator, {
        type: 'warning',
        message: 'The note could not be exported.',
        detail: String(err instanceof Error ? err.message : err)
      })
    }
    return null
  }
}

function registerIpc(): void {
  ipcMain.on('app:ready', () => revealOperator())
  ipcMain.on('app:showInFinder', (_e, p: string) => shell.showItemInFolder(p))

  ipcMain.handle('notes:create', (_e, folderId: string | null) => library.createNote(folderId))
  ipcMain.handle('notes:read', (_e, id: string) => library.readNote(id))
  ipcMain.handle('notes:save', (_e, id: string, patch: NotePatch) => library.saveNote(id, patch))
  ipcMain.on('notes:saveSync', (e, id: string, patch: NotePatch) => {
    try {
      library.saveNoteSync(id, patch)
    } catch (err) {
      console.error('Could not save note', err)
    }
    e.returnValue = true
  })
  ipcMain.handle('notes:texts', () => library.noteTexts())
  ipcMain.handle('notes:addImage', (_e, source: { path: string } | { bytes: Uint8Array; ext: string }) =>
    library.addNoteImage(source)
  )
  ipcMain.handle('notes:pickImages', async () => {
    if (!operator) return []
    const r = await dialog.showOpenDialog(operator, {
      title: 'Insert Picture',
      buttonLabel: 'Insert',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Pictures',
          extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'avif'].concat(
            process.platform === 'darwin' ? ['heic', 'heif', 'tif', 'tiff'] : []
          )
        }
      ]
    })
    const out: string[] = []
    for (const p of r.filePaths) out.push(await library.addNoteImage({ path: p }))
    return out
  })
  ipcMain.on('notes:touch', (_e, id: string) => library.touchNote(id))
  ipcMain.on('notes:menu', (_e, id: string, ctx: { folderId: string | null }) => menus.noteMenu(id, ctx))
  ipcMain.handle('notes:export', (_e, id: string, format: NoteExportFormat) => runNoteExport(id, format))
  ipcMain.handle('library:get', () => library.snapshot())
  ipcMain.handle('library:import', (_e, paths: string[], folderId: string | null) =>
    library.importPaths(paths, folderId, sendProgress)
  )
  ipcMain.handle('library:importDialog', async (_e, folderId: string | null) => {
    if (!operator) return null
    const r = await dialog.showOpenDialog(operator, {
      title: 'Import Media',
      buttonLabel: 'Import',
      properties: ['openFile', 'openDirectory', 'multiSelections']
    })
    if (r.canceled || !r.filePaths.length) return null
    return library.importPaths(r.filePaths, folderId, sendProgress)
  })
  ipcMain.handle('library:update', (_e, id: string, patch: ItemPatch) => library.update(id, patch))
  ipcMain.on('library:contextMenu', (_e, ids: string[], ctx: { folderId: string | null }) => menus.itemMenu(ids, ctx))
  ipcMain.on('library:folderMenu', (_e, id: string) => menus.folderMenu(id))
  ipcMain.on('library:tagMenu', (_e, id: string) => menus.tagMenu(id))
  ipcMain.on('library:openFolder', () => void shell.openPath(library.root))
  ipcMain.handle('library:setFavorite', (_e, ids: string[], on: boolean) => library.setFavorite(ids, on))
  ipcMain.handle('library:setTag', (_e, ids: string[], tagId: string, on: boolean) => library.setTag(ids, tagId, on))
  ipcMain.handle('library:addToFolder', (_e, ids: string[], folderId: string, moveFrom: string | null) =>
    library.addToFolder(ids, folderId, moveFrom)
  )
  ipcMain.handle('library:removeFromFolder', (_e, ids: string[], folderId: string) =>
    library.removeFromFolder(ids, folderId)
  )
  ipcMain.handle('library:createFolder', (_e, name: string, parentId: string | null) =>
    library.createFolder(name, parentId)
  )
  ipcMain.handle('library:renameFolder', (_e, id: string, name: string) => library.renameFolder(id, name))
  ipcMain.handle('library:moveFolder', (_e, id: string, parentId: string | null) => library.moveFolder(id, parentId))
  ipcMain.handle('library:createTag', (_e, name: string, color: string) => library.createTag(name, color))
  ipcMain.handle('library:setSoundboard', (_e, ids: string[]) => library.setSoundboard(ids))
  ipcMain.handle('library:addYouTube', async (_e, url: string) => library.addYouTube(await describeYouTube(url)))
  ipcMain.handle('library:removeYouTube', (_e, id: string) => library.removeYouTube(id))
  ipcMain.handle('library:updateTag', (_e, id: string, patch: { name?: string; color?: string }) =>
    library.updateTag(id, patch)
  )

  ipcMain.on('live:set', (_e, state: LiveState) => presentation.setLive(state))
  ipcMain.handle('live:get', () => presentation.liveState)
  ipcMain.on('video:command', (_e, cmd: VideoCommand) => presentation.send('video:command', cmd))
  ipcMain.on('video:status', (_e, status: VideoStatus) => sendToOperator('video:status', status))
  ipcMain.handle('display:get', () => presentation.status())
  ipcMain.on('display:test', (_e, open: boolean) => presentation.setTestWindow(open))

  ipcMain.handle('settings:get', () => settings.get())
  ipcMain.handle('settings:set', (_e, patch: Partial<AppSettings>) => settings.set(patch))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!operator) return
    if (operator.isMinimized()) operator.restore()
    operator.focus()
  })

  app.whenReady().then(async () => {
    if (!app.isPackaged) app.dock?.setIcon(path.join(app.getAppPath(), 'build/icon.png'))
    if (smokeDir) fs.mkdirSync(smokeDir, { recursive: true })
    createSplash()
    settings.load()
    const root = process.env.JONVISION_LIBRARY || path.join(app.getPath('documents'), 'JonVision Library')
    library = new Library(root, (snapshot) => sendToOperator('library:changed', snapshot))
    if (!(await loadLibrary(root))) return
    handleMediaProtocol(() => library.root)
    menus = createContextMenus({
      library,
      getWindow: () => operator,
      send: sendMenu,
      exportNote: (id, format) =>
        void runNoteExport(id, format).then((path) => path && sendMenu({ type: 'noteExported', path }))
    })

    presentation = new Presentation({
      getOperator: () => operator,
      createWindow: (options) => {
        const win = createWindow(options)
        loadView(win, 'output')
        return win
      },
      onStatus: (status) => sendToOperator('display:status', status),
      // Automated checks only use a real second screen when explicitly asked to.
      ignoreExternal: Boolean(smokeDir) && !smokeExternal
    })

    // YouTube's embedded player refuses to load without a referrer, and pages
    // loaded from files don't send one; supply the player's own address.
    session.defaultSession.webRequest.onBeforeSendHeaders(
      { urls: ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/*'] },
      (details, callback) => {
        const headers = details.requestHeaders
        if (!headers.Referer && !headers.referer) headers.Referer = 'https://www.youtube-nocookie.com/'
        callback({ requestHeaders: headers })
      }
    )

    registerIpc()
    buildAppMenu({
      send: sendMenu,
      toggleTestWindow: () => presentation.setTestWindow(presentation.mode !== 'test'),
      openLibraryFolder: () => void shell.openPath(library.root)
    })

    createOperator()
    presentation.start()

    if (smokeDir && operator) {
      const win = operator
      win.webContents.once('did-finish-load', () => {
        const paths = (process.env.JV_SMOKE_IMPORT ?? '').split('\n').filter(Boolean)
        runSmoke({ operator: win, library, presentation, outDir: smokeDir, importPaths: paths, external: smokeExternal }).catch((err) => {
          console.error('[smoke] failed', err)
          app.exit(1)
        })
      })
    }
  }).catch((err) => failStartup('JonVision couldn’t start', err instanceof Error ? err.message : String(err)))

  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => {
    library?.flushSync()
    presentation?.shutdown()
  })
}
