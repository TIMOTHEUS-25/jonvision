import { app, BrowserWindow, dialog, ipcMain, Menu, MenuItemConstructorOptions, screen, shell } from 'electron'
import fs from 'fs'
import path from 'path'
import type { ItemPatch } from '../shared/api'
import type { AppSettings, ImportProgress, LiveState, MenuEvent, VideoCommand, VideoStatus } from '../shared/types'
import { Library } from './library'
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
let quitConfirmed = false

function createWindow(options: Electron.BrowserWindowConstructorOptions): BrowserWindow {
  const win = new BrowserWindow({
    ...options,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
      spellcheck: false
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
    minWidth: 960,
    minHeight: 600,
    title: 'JonVision',
    show: false,
    backgroundColor: '#111215',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 18 }
  })
  operator = win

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

function showItemMenu(id: string): void {
  const item = library.get(id)
  if (!item || !operator) return
  const isStandby = library.data.standbyId === id
  const template: MenuItemConstructorOptions[] = [{ label: 'Rename…', click: () => sendMenu({ type: 'rename', id }) }]
  if (item.type === 'image') {
    template.push({
      label: isStandby ? 'Stop Using as Standby Screen' : 'Use as Standby Screen',
      click: () => library.setStandby(isStandby ? null : id)
    })
  }
  template.push(
    { label: 'Show in Finder', click: () => library.reveal(id) },
    { type: 'separator' },
    { label: 'Remove from Library…', click: () => void confirmRemove(id) }
  )
  Menu.buildFromTemplate(template).popup({ window: operator })
}

async function confirmRemove(id: string): Promise<void> {
  const item = library.get(id)
  if (!item || !operator) return
  const { response } = await dialog.showMessageBox(operator, {
    type: 'warning',
    message: `Remove “${item.name}” from JonVision?`,
    detail: 'The file will be moved to the Trash.',
    buttons: ['Move to Trash', 'Cancel'],
    defaultId: 0,
    cancelId: 1
  })
  if (response === 0) await library.remove(id)
}

function registerIpc(): void {
  ipcMain.on('app:ready', () => revealOperator())
  ipcMain.handle('library:get', () => library.snapshot())
  ipcMain.handle('library:import', (_e, paths: string[]) => library.importPaths(paths, sendProgress))
  ipcMain.handle('library:importDialog', async () => {
    if (!operator) return null
    const r = await dialog.showOpenDialog(operator, {
      title: 'Import Media',
      buttonLabel: 'Import',
      properties: ['openFile', 'openDirectory', 'multiSelections']
    })
    if (r.canceled || !r.filePaths.length) return null
    return library.importPaths(r.filePaths, sendProgress)
  })
  ipcMain.handle('library:update', (_e, id: string, patch: ItemPatch) => library.update(id, patch))
  ipcMain.on('library:contextMenu', (_e, id: string) => showItemMenu(id))
  ipcMain.on('library:openFolder', () => void shell.openPath(library.root))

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
    await library.load()
    handleMediaProtocol(() => library.root)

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
  })

  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => {
    library?.flushSync()
    presentation?.shutdown()
  })
}
