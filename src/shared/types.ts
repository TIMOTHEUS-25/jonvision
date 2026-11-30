// Types shared by the main process, the preload bridge and both windows.

export type MediaType = 'image' | 'video' | 'audio'
export type FitMode = 'contain' | 'cover'

export interface ItemSettings {
  fit: FitMode
  loop: boolean
  volume: number
}

export interface MediaItem {
  id: string
  type: MediaType
  /** Display name, editable by the user. */
  name: string
  /** Path inside the library folder, '/'-separated, e.g. "Images/Tavern.jpg". */
  file: string
  /** Thumbnail path inside the library folder, or null if none (yet). */
  thumb: string | null
  size: number
  /** The original file's name and size, used to skip duplicate imports. */
  source: { name: string; size: number }
  addedAt: number
  lastUsedAt: number | null
  favorite: boolean
  // Phase 2 organisation. Stored from day one so nothing needs migrating.
  tagIds: string[]
  folderIds: string[]
  settings: ItemSettings
}

/** A note. Its text lives in its own file (Notes/<id>.html); this is the summary. */
export interface Note {
  id: string
  /** May be empty: shown as "Untitled note". */
  title: string
  /** Path inside the library folder, e.g. "Notes/<id>.html". */
  file: string
  /** The first line or so of text, for the notes list. */
  preview: string
  folderIds: string[]
  tagIds: string[]
  favorite: boolean
  createdAt: number
  updatedAt: number
  lastUsedAt: number | null
}

export type NoteExportFormat = 'pdf' | 'docx' | 'html' | 'print'

export interface Folder {
  id: string
  name: string
  parentId: string | null
  createdAt: number
}

export interface Tag {
  id: string
  /** May be empty: the tag is then called by its colour. */
  name: string
  /** A key from TAG_COLORS, e.g. "red". */
  color: string
}

/** A saved YouTube video or playlist. */
export interface YouTubeLink {
  id: string
  url: string
  title: string
  videoId: string | null
  listId: string | null
  addedAt: number
}

export interface LibraryData {
  version: 1
  items: MediaItem[]
  notes: Note[]
  /** Music items on the soundboard, in pad order (keys 1–9 play the first nine). */
  soundboard: string[]
  youtube: YouTubeLink[]
  folders: Folder[]
  tags: Tag[]
  /** Image shown on the presentation screen when nothing is live. */
  standbyId: string | null
}

export interface LibrarySnapshot {
  root: string
  data: LibraryData
  /** Ids of items whose file has gone missing from the library folder. */
  missing: string[]
  /** Ids of items whose thumbnail is still being made. */
  pendingThumbs: string[]
}

export interface ImportResult {
  added: MediaItem[]
  duplicates: string[]
  skipped: { name: string; reason: string }[]
  /** Names of the folders the import went into (dropped Finder folders, or the open folder). */
  folders: string[]
}

export interface ImportProgress {
  done: number
  total: number
  current: string | null
}

export type OutputMode = 'external' | 'test' | 'none'

export interface DisplayStatus {
  mode: OutputMode
  /** Name of the presentation screen, e.g. "DELL U2720Q". */
  label: string | null
  width: number
  height: number
  displayCount: number
}

export interface LiveContent {
  /** Increments every time something new is sent to the screen. */
  showId: number
  /** The library item shown, or '' for text. */
  itemId: string
  type: 'image' | 'video' | 'text'
  url: string
  fit: FitMode
  loop: boolean
  /** For type 'text': what to show, paragraphs separated by newlines. */
  text?: string
}

export interface AudioSink {
  /** Chromium audio output device id; '' means the Mac's default output. */
  id: string
  label: string
}

export interface LiveState {
  content: LiveContent | null
  standby: { url: string; fit: FitMode } | null
  blackout: boolean
  videoMuted: boolean
  videoVolume: number
  audioSink: AudioSink
  fadeMs: number
}

export type VideoCommand =
  | { type: 'play'; showId: number }
  | { type: 'pause'; showId: number }
  | { type: 'seek'; showId: number; time: number }

export interface VideoStatus {
  showId: number
  currentTime: number
  duration: number
  paused: boolean
  ended: boolean
  /** Playing but waiting for data (buffering). */
  waiting: boolean
  /** The video has a sound track (used to lower the music under it). */
  hasAudio: boolean
  error: string | null
}

export type AudioOutputSetting = 'auto' | 'system' | { id: string; label: string }

export interface AppSettings {
  audioOutput: AudioOutputSetting
  fadeMs: number
  /** Lower music and ambience while a video with sound is playing. */
  duckMusic: boolean
}

export type MenuEvent =
  | { type: 'import' }
  | { type: 'nav'; page: 'present' | 'music' | 'notes' }
  | { type: 'rename'; id: string }
  | { type: 'renameFolder'; id: string }
  | { type: 'renameTag'; id: string }
  | { type: 'newTag'; itemIds: string[] }
  | { type: 'newFolder' }
  | { type: 'quickFind' }
  | { type: 'selectAll' }
  | { type: 'newNote' }
  | { type: 'openNote'; id: string }
  | { type: 'renameNote'; id: string }
  | { type: 'noteExported'; path: string }
  | { type: 'playAmbience'; id: string }
