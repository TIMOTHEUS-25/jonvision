// The API the preload script exposes to both windows as `window.jv`.
import type {
  AppSettings,
  DisplayStatus,
  Folder,
  ImportProgress,
  ImportResult,
  LibrarySnapshot,
  LiveState,
  MediaItem,
  MenuEvent,
  Note,
  NoteExportFormat,
  Tag,
  VideoCommand,
  YouTubeLink,
  VideoStatus
} from './types'

type Unsubscribe = () => void

export type ItemPatch = Partial<Pick<MediaItem, 'name' | 'settings' | 'favorite' | 'lastUsedAt'>>

export interface NotePatch {
  title?: string
  html?: string
  /** Plain text of the note, for the preview. */
  text?: string
}

export interface JvApi {
  getPathForFile(file: File): string
  /** The operator window has loaded; the splash can go. */
  appReady(): void
  showInFinder(path: string): void
  /** 'darwin' (Mac) or 'win32' (Windows). */
  platform: string
  library: {
    get(): Promise<LibrarySnapshot>
    /** Imports into `folderId` (or the top level). Dropped Finder folders become folders. */
    importPaths(paths: string[], folderId: string | null): Promise<ImportResult>
    importDialog(folderId: string | null): Promise<ImportResult | null>
    update(id: string, patch: ItemPatch): Promise<void>
    /** Right-click menu for one or more items; `folderId` is the folder being viewed. */
    showContextMenu(ids: string[], ctx: { folderId: string | null }): void
    openFolder(): void
    setFavorite(ids: string[], on: boolean): Promise<void>
    setTag(ids: string[], tagId: string, on: boolean): Promise<void>
    /** Adds items to a folder; with `moveFrom`, also takes them out of that folder. */
    addToFolder(ids: string[], folderId: string, moveFrom: string | null): Promise<void>
    removeFromFolder(ids: string[], folderId: string): Promise<void>
    createFolder(name: string, parentId: string | null): Promise<Folder>
    renameFolder(id: string, name: string): Promise<void>
    moveFolder(id: string, parentId: string | null): Promise<boolean>
    showFolderMenu(id: string): void
    createTag(name: string, color: string): Promise<Tag>
    updateTag(id: string, patch: { name?: string; color?: string }): Promise<void>
    showTagMenu(id: string): void
    setSoundboard(ids: string[]): Promise<void>
    /** Saves a YouTube link (looking up its title); throws if it isn't a YouTube link. */
    addYouTube(url: string): Promise<YouTubeLink>
    removeYouTube(id: string): Promise<void>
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
  notes: {
    create(folderId: string | null): Promise<Note>
    /** The note's content as HTML. */
    read(id: string): Promise<string>
    save(id: string, patch: NotePatch): Promise<void>
    /** Same as save, but finishes before returning (used when the window closes). */
    saveSync(id: string, patch: NotePatch): void
    /** Plain text of every note, for searching. */
    texts(): Promise<Record<string, string>>
    /** Stores an image for a note; returns its path inside the library folder. */
    addImage(source: { path: string } | { bytes: Uint8Array; ext: string }): Promise<string>
    /** Opens a file picker for images; returns their paths inside the library folder. */
    pickImages(): Promise<string[]>
    touch(id: string): void
    showMenu(id: string, ctx: { folderId: string | null }): void
    export(id: string, format: NoteExportFormat): Promise<string | null>
  }
  settings: {
    get(): Promise<AppSettings>
    set(patch: Partial<AppSettings>): Promise<AppSettings>
  }
  onMenu(cb: (event: MenuEvent) => void): Unsubscribe
}
