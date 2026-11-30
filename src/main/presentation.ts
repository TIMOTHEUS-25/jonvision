import { BrowserWindow, Display, powerSaveBlocker, screen } from 'electron'
import type { DisplayStatus, LiveState, OutputMode } from '../shared/types'

interface Options {
  getOperator: () => BrowserWindow | null
  createWindow: (options: Electron.BrowserWindowConstructorOptions) => BrowserWindow
  onStatus: (status: DisplayStatus) => void
  /** For automated checks: never take over a real second screen. */
  ignoreExternal: boolean
}

/**
 * Owns the presentation ("output") window. It finds the second screen, covers
 * it edge to edge, follows plug/unplug, and relays live state to it.
 */
export class Presentation {
  win: BrowserWindow | null = null
  mode: OutputMode = 'none'
  liveState: LiveState | null = null
  private testRequested = false
  private target: Display | null = null
  private blockerId: number | null = null
  private stopped = false

  constructor(private opts: Options) {}

  start(): void {
    screen.on('display-added', () => this.refresh())
    screen.on('display-removed', () => this.refresh())
    screen.on('display-metrics-changed', () => this.refresh())
    this.refresh()
  }

  setTestWindow(open: boolean): void {
    this.testRequested = open
    this.refresh()
  }

  /** The screen the players see: any screen the operator window isn't on, preferring non-built-in ones. */
  private pickDisplay(): Display | null {
    if (this.opts.ignoreExternal) return null
    const displays = screen.getAllDisplays()
    if (displays.length < 2) return null
    const operator = this.opts.getOperator()
    const operatorDisplay = operator ? screen.getDisplayMatching(operator.getBounds()) : screen.getPrimaryDisplay()
    const others = displays.filter((d) => d.id !== operatorDisplay.id)
    return others.find((d) => !d.internal) ?? others[0] ?? null
  }

  refresh(): void {
    if (this.stopped) return
    const target = this.pickDisplay()
    this.target = target
    if (target) {
      this.ensureWindow('external', target)
    } else if (this.testRequested) {
      this.ensureWindow('test', null)
    } else {
      this.destroyWindow()
    }

    // Keep the Mac and its screens awake while presenting.
    if (this.mode === 'external' && this.blockerId === null) {
      this.blockerId = powerSaveBlocker.start('prevent-display-sleep')
    } else if (this.mode !== 'external' && this.blockerId !== null) {
      powerSaveBlocker.stop(this.blockerId)
      this.blockerId = null
    }

    this.opts.onStatus(this.status())
  }

  status(): DisplayStatus {
    const displayCount = screen.getAllDisplays().length
    if (this.mode === 'external' && this.target) {
      return {
        mode: 'external',
        label: this.target.label || 'Second screen',
        width: this.target.bounds.width,
        height: this.target.bounds.height,
        displayCount
      }
    }
    if (this.mode === 'test' && this.win) {
      const [width, height] = this.win.getContentSize()
      return { mode: 'test', label: 'Test window', width, height, displayCount }
    }
    return { mode: 'none', label: null, width: 16, height: 9, displayCount }
  }

  private ensureWindow(mode: 'external' | 'test', display: Display | null): void {
    if (this.win && this.mode !== mode) this.destroyWindow()

    if (this.win && mode === 'external' && display) {
      this.win.setBounds(display.bounds)
      return
    }
    if (this.win) return

    if (mode === 'external' && display) {
      // A borderless window at screen-saver level covers the whole screen,
      // menu bar included, without macOS full-screen Spaces getting involved.
      const win = this.opts.createWindow({
        ...display.bounds,
        title: 'JonVision Output',
        frame: false,
        show: false,
        backgroundColor: '#000000',
        hasShadow: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        focusable: false,
        skipTaskbar: true,
        roundedCorners: false,
        enableLargerThanScreen: true
      })
      win.setAlwaysOnTop(true, 'screen-saver')
      win.setBounds(display.bounds)
      this.attach(win, 'external')
    } else {
      const operator = this.opts.getOperator()
      const area = operator ? screen.getDisplayMatching(operator.getBounds()).workArea : screen.getPrimaryDisplay().workArea
      const win = this.opts.createWindow({
        width: 800,
        height: 450,
        x: area.x + area.width - 840,
        y: area.y + 40,
        title: 'JonVision — Test Output',
        show: false,
        backgroundColor: '#000000'
      })
      win.on('resize', () => this.opts.onStatus(this.status()))
      this.attach(win, 'test')
    }
  }

  private attach(win: BrowserWindow, mode: 'external' | 'test'): void {
    this.win = win
    this.mode = mode
    win.once('ready-to-show', () => win.showInactive())
    win.on('closed', () => {
      if (this.win !== win) return
      this.win = null
      this.mode = 'none'
      if (mode === 'test') {
        this.testRequested = false
        this.refresh()
      }
    })
  }

  private destroyWindow(): void {
    const win = this.win
    this.win = null
    this.mode = 'none'
    if (win && !win.isDestroyed()) win.destroy()
  }

  // ---- relays ---------------------------------------------------------------

  setLive(state: LiveState): void {
    this.liveState = state
    this.send('live:state', state)
  }

  send(channel: string, payload: unknown): void {
    if (this.win && !this.win.isDestroyed()) this.win.webContents.send(channel, payload)
  }

  shutdown(): void {
    this.stopped = true
    if (this.blockerId !== null) powerSaveBlocker.stop(this.blockerId)
    this.destroyWindow()
  }
}
