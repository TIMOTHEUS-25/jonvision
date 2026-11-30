// The API the preload script exposes to both windows as `window.jv`.
import type {
  AppSettings,
  DisplayStatus,
  ImportProgress,
  ImportResult,
  LibrarySnapshot,
  LiveState,
  MediaItem,
  MenuEvent,
  VideoCommand,
  VideoStatus
} from './types'

type Unsubscribe = () => void

export type ItemPatch = Partial<Pick<MediaItem, 'name' | 'settings' | 'favorite' | 'lastUsedAt'>>

export interface JvApi {
  getPathForFile(file: File): string
  /** The operator window has loaded; the splash can go. */
  appReady(): void
  library: {
    get(): Promise<LibrarySnapshot>
    importPaths(paths: string[]): Promise<ImportResult>
    importDialog(): Promise<ImportResult | null>
    update(id: string, patch: ItemPatch): Promise<void>
    showContextMenu(id: string): void
    openFolder(): void
    onChanged(cb: (snapshot: LibrarySnapshot) => void): Unsubscribe
    onProgress(cb: (progress: ImportProgress) => void): Unsubscribe
  }
  present: {
    // Operator window
    setLive(state: LiveState): void
    sendVideoCommand(cmd: VideoCommand): void
    onVideoStatus(cb: (status: VideoStatus) => void): Unsubscribe
    getStatus(): Promise<DisplayStatus>
    onStatus(cb: (status: DisplayStatus) => void): Unsubscribe
    setTestWindow(open: boolean): void
    // Output window
    getLive(): Promise<LiveState | null>
    onLive(cb: (state: LiveState) => void): Unsubscribe
    onVideoCommand(cb: (cmd: VideoCommand) => void): Unsubscribe
    sendVideoStatus(status: VideoStatus): void
  }
  settings: {
    get(): Promise<AppSettings>
    set(patch: Partial<AppSettings>): Promise<AppSettings>
  }
  onMenu(cb: (event: MenuEvent) => void): Unsubscribe
}
