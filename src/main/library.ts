import { nativeImage, shell } from 'electron'
import { execFile } from 'child_process'
import crypto from 'crypto'
import fs from 'fs'
import fsp from 'fs/promises'
import path from 'path'
import { promisify } from 'util'
import type {
  Folder,
  ImportProgress,
  ImportResult,
  LibraryData,
  LibrarySnapshot,
  MediaItem,
  MediaType,
  Note,
  Tag,
  YouTubeLink
} from '../shared/types'
import type { ItemPatch, NotePatch } from '../shared/api'
import { byName } from '../shared/tags'

const execFileP = promisify(execFile)

const TYPE_FOLDER: Record<MediaType, string> = { image: 'Images', video: 'Video', audio: 'Music' }

const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'avif', 'apng']
const VIDEO_EXT = ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'ogv']
const AUDIO_EXT = ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'oga', 'opus', 'weba']
// Formats Chromium can't show, converted on import with tools built into macOS.
const SIPS_EXT = ['heic', 'heif', 'tif', 'tiff'] // -> .jpg
const AFCONVERT_EXT = ['aif', 'aiff', 'aifc', 'caf'] // -> .m4a
const UNSUPPORTED_VIDEO = ['avi', 'wmv', 'flv', 'mpg', 'mpeg', '3gp', 'mts', 'm2ts']

type Classified =
  | { type: MediaType; convert: null | 'sips' | 'afconvert' }
  | { reason: string }

const IS_MAC = process.platform === 'darwin'

function classify(ext: string): Classified {
  if (IMAGE_EXT.includes(ext)) return { type: 'image', convert: null }
  // The converters are built into macOS; elsewhere these formats can't be used yet.
  if (!IS_MAC && SIPS_EXT.includes(ext)) return { reason: 'save it as a JPG or PNG first' }
  if (!IS_MAC && AFCONVERT_EXT.includes(ext)) return { reason: 'save it as an MP3 or WAV first' }
  if (VIDEO_EXT.includes(ext)) return { type: 'video', convert: null }
  if (AUDIO_EXT.includes(ext)) return { type: 'audio', convert: null }
  if (SIPS_EXT.includes(ext)) return { type: 'image', convert: 'sips' }
  if (AFCONVERT_EXT.includes(ext)) return { type: 'audio', convert: 'afconvert' }
  if (UNSUPPORTED_VIDEO.includes(ext)) return { reason: 'video format not supported yet (MP4 works best)' }
  return { reason: 'not an image, video or music file' }
}

function emptyLibrary(): LibraryData {
  return { version: 1, items: [], notes: [], soundboard: [], youtube: [], folders: [], tags: [], standbyId: null }
}

/** Plain text from a note's HTML, for search and previews. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(br|\/p|\/h[1-6]|\/li|\/blockquote|\/div)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const preview = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, 160)

const NOTE_IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'avif']

export class Library {
  data: LibraryData = emptyLibrary()
  private missing = new Set<string>()
  private pendingThumbs = new Set<string>()
  private saveTimer: NodeJS.Timeout | null = null
  private changeTimer: NodeJS.Timeout | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private thumbQueue: Promise<unknown> = Promise.resolve()

  constructor(
    readonly root: string,
    private onChange: (snapshot: LibrarySnapshot) => void
  ) {}

  private get indexFile(): string {
    return path.join(this.root, 'library.json')
  }

  abs(rel: string): string {
    return path.join(this.root, ...rel.split('/'))
  }

  private rel(abs: string): string {
    return path.relative(this.root, abs).split(path.sep).join('/')
  }

  async load(): Promise<void> {
    for (const dir of [...Object.values(TYPE_FOLDER), '.thumbs', 'Notes', 'Notes/images']) {
      await fsp.mkdir(path.join(this.root, dir), { recursive: true })
    }

    let raw: string | null = null
    try {
      raw = await fsp.readFile(this.indexFile, 'utf8')
    } catch {
      raw = null // first run
    }

    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw) as LibraryData
        this.data = { ...emptyLibrary(), ...parsed }
        await fsp.writeFile(path.join(this.root, 'library.backup.json'), raw)
      } catch (err) {
        // Never overwrite an index we couldn't read: keep it aside and start fresh.
        const aside = path.join(this.root, `library.unreadable-${Date.now()}.json`)
        await fsp.rename(this.indexFile, aside).catch(() => {})
        console.error('library.json could not be read; moved to', aside, err)
        this.data = emptyLibrary()
      }
    }

    this.missing.clear()
    for (const item of this.data.items) {
      if (!fs.existsSync(this.abs(item.file))) this.missing.add(item.id)
    }

    // Make thumbnails for anything that lacks one (e.g. if .thumbs was deleted).
    const needThumbs = this.data.items.filter(
      (i) => i.type !== 'audio' && !this.missing.has(i.id) && (!i.thumb || !fs.existsSync(this.abs(i.thumb)))
    )
    if (needThumbs.length) this.queueThumbnails(needThumbs)
  }

  snapshot(): LibrarySnapshot {
    return { root: this.root, data: this.data, missing: [...this.missing], pendingThumbs: [...this.pendingThumbs] }
  }

  get(id: string): MediaItem | undefined {
    return this.data.items.find((i) => i.id === id)
  }

  // ---- persistence ------------------------------------------------------

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.writeIndex().catch((err) => console.error('Could not save library', err))
    }, 300)
  }

  private async writeIndex(): Promise<void> {
    const tmp = this.indexFile + '.tmp'
    await fsp.writeFile(tmp, JSON.stringify(this.data, null, 2))
    await fsp.rename(tmp, this.indexFile)
  }

  /** Synchronous save for app shutdown. */
  flushSync(): void {
    if (!this.saveTimer) return
    clearTimeout(this.saveTimer)
    this.saveTimer = null
    const tmp = this.indexFile + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2))
    fs.renameSync(tmp, this.indexFile)
  }

  private changed(): void {
    this.scheduleSave()
    if (this.changeTimer) return
    this.changeTimer = setTimeout(() => {
      this.changeTimer = null
      this.onChange(this.snapshot())
    }, 120)
  }

  // ---- import -------------------------------------------------------------

  importPaths(
    paths: string[],
    folderId: string | null,
    onProgress: (p: ImportProgress) => void
  ): Promise<ImportResult> {
    // Imports run one at a time so two drops can't race on file names.
    const run = this.queue.then(() => this.runImport(paths, folderId, onProgress))
    this.queue = run.catch(() => {})
    return run
  }

  private async runImport(
    paths: string[],
    targetId: string | null,
    onProgress: (p: ImportProgress) => void
  ): Promise<ImportResult> {
    const target = targetId && this.folder(targetId) ? targetId : null
    const created = new Set<string>()
    const topFolders = new Set<string>()
    const files = await this.expandPaths(paths, target, created, topFolders)
    const result: ImportResult = { added: [], duplicates: [], skipped: [], folders: [] }

    for (let i = 0; i < files.length; i++) {
      const { path: src, folderId } = files[i]
      const name = path.basename(src)
      onProgress({ done: i, total: files.length, current: name })
      try {
        const outcome = await this.importOne(src)
        if (outcome.kind === 'skipped') {
          result.skipped.push({ name, reason: outcome.reason })
          continue
        }
        // Already-imported files still go into the folder, so re-dropping organises.
        if (folderId && !outcome.item.folderIds.includes(folderId)) outcome.item.folderIds.push(folderId)
        if (outcome.kind === 'added') result.added.push(outcome.item)
        else result.duplicates.push(name)
        this.changed()
      } catch (err) {
        console.error('Import failed for', src, err)
        result.skipped.push({ name, reason: 'could not be copied' })
      }
    }

    // Folders made for Finder folders that held nothing usable are removed again.
    let pruned = true
    while (pruned) {
      pruned = false
      for (const id of created) {
        const empty =
          !this.data.items.some((i) => i.folderIds.includes(id)) && !this.data.folders.some((f) => f.parentId === id)
        if (empty && this.folder(id)) {
          this.data.folders = this.data.folders.filter((f) => f.id !== id)
          created.delete(id)
          pruned = true
        }
      }
    }
    const into = topFolders.size ? [...topFolders] : target ? [target] : []
    result.folders = into.map((id) => this.folder(id)?.name).filter((n): n is string => Boolean(n))

    onProgress({ done: files.length, total: files.length, current: null })
    this.changed()
    this.queueThumbnails(result.added)
    return result
  }

  /** Lists the files to import and the folder each goes in; Finder folders become folders. */
  private async expandPaths(
    paths: string[],
    targetId: string | null,
    created: Set<string>,
    topFolders: Set<string>
  ): Promise<{ path: string; folderId: string | null }[]> {
    const out: { path: string; folderId: string | null }[] = []
    const walk = async (p: string, folderId: string | null, depth: number): Promise<void> => {
      if (path.basename(p).startsWith('.')) return
      let stat: fs.Stats
      try {
        stat = await fsp.stat(p)
      } catch {
        return
      }
      if (stat.isFile()) {
        out.push({ path: p, folderId })
      } else if (stat.isDirectory() && depth < 12) {
        const id = this.childFolder(path.basename(p), folderId, created)
        if (depth === 0) topFolders.add(id)
        const names = (await fsp.readdir(p)).sort(byName)
        for (const name of names) await walk(path.join(p, name), id, depth + 1)
      }
    }
    for (const p of paths) await walk(p, targetId, 0)
    return out
  }

  /** The folder called `name` inside `parentId`, made if it doesn't exist yet. */
  private childFolder(name: string, parentId: string | null, created: Set<string>): string {
    const existing = this.data.folders.find((f) => f.parentId === parentId && f.name === name)
    if (existing) return existing.id
    const folder = this.createFolder(name, parentId)
    created.add(folder.id)
    return folder.id
  }

  private async importOne(
    src: string
  ): Promise<
    { kind: 'added'; item: MediaItem } | { kind: 'duplicate'; item: MediaItem } | { kind: 'skipped'; reason: string }
  > {
    const base = path.basename(src)
    const ext = path.extname(base).slice(1).toLowerCase()
    const cls = classify(ext)
    if ('reason' in cls) return { kind: 'skipped', reason: cls.reason }

    const srcStat = await fsp.stat(src)
    const existing = this.data.items.find((i) => i.source.name === base && i.source.size === srcStat.size)
    if (existing) return { kind: 'duplicate', item: existing }

    const stem = path.basename(base, path.extname(base))
    const destExt = cls.convert === 'sips' ? 'jpg' : cls.convert === 'afconvert' ? 'm4a' : path.extname(base).slice(1)
    const dest = await uniquePath(path.join(this.root, TYPE_FOLDER[cls.type]), stem, destExt)

    if (cls.convert === 'sips') {
      await execFileP('sips', ['-s', 'format', 'jpeg', src, '--out', dest])
    } else if (cls.convert === 'afconvert') {
      await execFileP('afconvert', ['-f', 'm4af', '-d', 'aac', src, dest])
    } else {
      // On APFS this makes an instant clone that takes no extra disk space.
      await fsp.copyFile(src, dest, fs.constants.COPYFILE_FICLONE)
    }

    const destStat = await fsp.stat(dest)
    const item: MediaItem = {
      id: crypto.randomUUID(),
      type: cls.type,
      name: stem,
      file: this.rel(dest),
      thumb: null,
      size: destStat.size,
      source: { name: base, size: srcStat.size },
      addedAt: Date.now(),
      lastUsedAt: null,
      favorite: false,
      tagIds: [],
      folderIds: [],
      // Videos loop by default: most D&D videos are animated maps and backdrops.
      settings: { fit: 'contain', loop: cls.type === 'video', volume: 1 }
    }
    this.data.items.push(item)
    return { kind: 'added', item }
  }

  private queueThumbnails(items: MediaItem[]): void {
    const visual = items.filter((i) => i.type !== 'audio')
    if (!visual.length) return
    visual.forEach((i) => this.pendingThumbs.add(i.id))
    this.changed()
    this.thumbQueue = this.thumbQueue.then(async () => {
      for (const item of visual) {
        try {
          // QuickLook makes thumbnails for images and videos alike.
          if (!this.get(item.id)) continue
          const img = await nativeImage.createThumbnailFromPath(this.abs(item.file), { width: 480, height: 480 })
          if (img.isEmpty()) continue
          const rel = `.thumbs/${item.id}.jpg`
          await fsp.writeFile(this.abs(rel), img.toJPEG(82))
          const current = this.get(item.id)
          if (current) {
            current.thumb = rel
            this.changed()
          }
        } catch (err) {
          console.warn('No thumbnail for', item.file, err)
        } finally {
          this.pendingThumbs.delete(item.id)
          this.changed()
        }
      }
    })
  }

  // ---- edits ----------------------------------------------------------------

  update(id: string, patch: ItemPatch): void {
    const item = this.get(id)
    if (!item) return
    if (patch.name !== undefined) {
      const name = patch.name.trim()
      if (name) item.name = name
    }
    if (patch.settings) item.settings = { ...item.settings, ...patch.settings }
    if (patch.favorite !== undefined) item.favorite = patch.favorite
    if (patch.lastUsedAt !== undefined) item.lastUsedAt = patch.lastUsedAt
    this.changed()
  }

  setStandby(id: string | null): void {
    this.data.standbyId = id
    this.changed()
  }

  async remove(id: string): Promise<void> {
    const item = this.get(id)
    if (!item) return
    await shell.trashItem(this.abs(item.file)).catch((err) => console.warn('Could not trash', item.file, err))
    if (item.thumb) await fsp.rm(this.abs(item.thumb), { force: true })
    this.data.items = this.data.items.filter((i) => i.id !== id)
    this.data.soundboard = this.data.soundboard.filter((s) => s !== id)
    this.missing.delete(id)
    if (this.data.standbyId === id) this.data.standbyId = null
    this.changed()
  }

  reveal(id: string): void {
    const item = this.get(id)
    if (item) shell.showItemInFolder(this.abs(item.file))
  }

  /** Items and notes with these ids: both can be favourited, tagged and filed in folders. */
  private members(ids: string[]): (MediaItem | Note)[] {
    const set = new Set(ids)
    return [...this.data.items.filter((i) => set.has(i.id)), ...this.data.notes.filter((n) => set.has(n.id))]
  }

  private allMembers(): (MediaItem | Note)[] {
    return [...this.data.items, ...this.data.notes]
  }

  setFavorite(ids: string[], on: boolean): void {
    this.members(ids).forEach((i) => (i.favorite = on))
    this.changed()
  }

  // ---- folders ----------------------------------------------------------------

  folder(id: string): Folder | undefined {
    return this.data.folders.find((f) => f.id === id)
  }

  /** "Session 2 / Temple" */
  folderPath(id: string): string {
    const parts: string[] = []
    for (let f = this.folder(id); f; f = f.parentId ? this.folder(f.parentId) : undefined) parts.unshift(f.name)
    return parts.join(' / ')
  }

  /** The folder and everything inside it. */
  private folderAndDescendants(id: string): Set<string> {
    const out = new Set([id])
    let grew = true
    while (grew) {
      grew = false
      for (const f of this.data.folders) {
        if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
          out.add(f.id)
          grew = true
        }
      }
    }
    return out
  }

  private uniqueFolderName(name: string, parentId: string | null, exceptId?: string): string {
    const taken = new Set(
      this.data.folders.filter((f) => f.parentId === parentId && f.id !== exceptId).map((f) => f.name.toLowerCase())
    )
    if (!taken.has(name.toLowerCase())) return name
    let n = 2
    while (taken.has(`${name} ${n}`.toLowerCase())) n++
    return `${name} ${n}`
  }

  createFolder(name: string, parentId: string | null): Folder {
    const parent = parentId && this.folder(parentId) ? parentId : null
    const folder: Folder = {
      id: crypto.randomUUID(),
      name: this.uniqueFolderName(name.trim() || 'New Folder', parent),
      parentId: parent,
      createdAt: Date.now()
    }
    this.data.folders.push(folder)
    this.changed()
    return folder
  }

  renameFolder(id: string, name: string): void {
    const folder = this.folder(id)
    const clean = name.trim()
    if (!folder || !clean) return
    folder.name = this.uniqueFolderName(clean, folder.parentId, id)
    this.changed()
  }

  /** Moves a folder inside another (or to the top level). Refuses to move it into itself. */
  moveFolder(id: string, parentId: string | null): boolean {
    const folder = this.folder(id)
    if (!folder || (parentId && (!this.folder(parentId) || this.folderAndDescendants(id).has(parentId)))) return false
    if (folder.parentId === parentId) return true
    folder.parentId = parentId
    folder.name = this.uniqueFolderName(folder.name, parentId, id)
    this.changed()
    return true
  }

  /** Deletes a folder and its subfolders. The items stay in the library. */
  deleteFolder(id: string): void {
    const gone = this.folderAndDescendants(id)
    this.data.folders = this.data.folders.filter((f) => !gone.has(f.id))
    for (const item of this.allMembers()) item.folderIds = item.folderIds.filter((f) => !gone.has(f))
    this.changed()
  }

  folderStats(id: string): { subfolders: number; items: number } {
    const all = this.folderAndDescendants(id)
    return {
      subfolders: all.size - 1,
      items: this.allMembers().filter((i) => i.folderIds.some((f) => all.has(f))).length
    }
  }

  addToFolder(ids: string[], folderId: string, moveFrom: string | null): void {
    if (!this.folder(folderId)) return
    for (const item of this.members(ids)) {
      if (moveFrom && moveFrom !== folderId) item.folderIds = item.folderIds.filter((f) => f !== moveFrom)
      if (!item.folderIds.includes(folderId)) item.folderIds.push(folderId)
    }
    this.changed()
  }

  removeFromFolder(ids: string[], folderId: string): void {
    for (const item of this.members(ids)) item.folderIds = item.folderIds.filter((f) => f !== folderId)
    this.changed()
  }

  // ---- tags -------------------------------------------------------------------

  tag(id: string): Tag | undefined {
    return this.data.tags.find((t) => t.id === id)
  }

  createTag(name: string, color: string): Tag {
    const tag: Tag = { id: crypto.randomUUID(), name: name.trim(), color }
    this.data.tags.push(tag)
    this.changed()
    return tag
  }

  updateTag(id: string, patch: { name?: string; color?: string }): void {
    const tag = this.tag(id)
    if (!tag) return
    if (patch.name !== undefined) tag.name = patch.name.trim()
    if (patch.color !== undefined) tag.color = patch.color
    this.changed()
  }

  deleteTag(id: string): void {
    this.data.tags = this.data.tags.filter((t) => t.id !== id)
    for (const item of this.allMembers()) item.tagIds = item.tagIds.filter((t) => t !== id)
    this.changed()
  }

  setTag(ids: string[], tagId: string, on: boolean): void {
    if (!this.tag(tagId)) return
    for (const item of this.members(ids)) {
      const has = item.tagIds.includes(tagId)
      if (on && !has) item.tagIds.push(tagId)
      if (!on && has) item.tagIds = item.tagIds.filter((t) => t !== tagId)
    }
    this.changed()
  }

  // ---- soundboard & YouTube ----------------------------------------------------

  setSoundboard(ids: string[]): void {
    const audio = new Set(this.data.items.filter((i) => i.type === 'audio').map((i) => i.id))
    this.data.soundboard = [...new Set(ids)].filter((id) => audio.has(id)).slice(0, 12)
    this.changed()
  }

  addYouTube(link: Omit<YouTubeLink, 'id' | 'addedAt'>): YouTubeLink {
    const existing = this.data.youtube.find((y) => y.videoId === link.videoId && y.listId === link.listId)
    if (existing) return existing
    const saved: YouTubeLink = { ...link, id: crypto.randomUUID(), addedAt: Date.now() }
    this.data.youtube.unshift(saved)
    this.changed()
    return saved
  }

  removeYouTube(id: string): void {
    this.data.youtube = this.data.youtube.filter((y) => y.id !== id)
    this.changed()
  }

  // ---- notes ----------------------------------------------------------------

  note(id: string): Note | undefined {
    return this.data.notes.find((n) => n.id === id)
  }

  createNote(folderId: string | null): Note {
    const id = crypto.randomUUID()
    const now = Date.now()
    const note: Note = {
      id,
      title: '',
      file: `Notes/${id}.html`,
      preview: '',
      folderIds: folderId && this.folder(folderId) ? [folderId] : [],
      tagIds: [],
      favorite: false,
      createdAt: now,
      updatedAt: now,
      lastUsedAt: now
    }
    fs.writeFileSync(this.abs(note.file), '')
    this.data.notes.push(note)
    this.changed()
    return note
  }

  async readNote(id: string): Promise<string> {
    const note = this.note(id)
    if (!note) return ''
    return fsp.readFile(this.abs(note.file), 'utf8').catch(() => '')
  }

  private applyNotePatch(note: Note, patch: NotePatch): void {
    if (patch.title !== undefined) note.title = patch.title.trim()
    if (patch.text !== undefined) note.preview = preview(patch.text)
    note.updatedAt = Date.now()
    this.changed()
  }

  async saveNote(id: string, patch: NotePatch): Promise<void> {
    const note = this.note(id)
    if (!note) return
    if (patch.html !== undefined) {
      const tmp = this.abs(note.file) + '.tmp'
      await fsp.writeFile(tmp, patch.html)
      await fsp.rename(tmp, this.abs(note.file))
    }
    this.applyNotePatch(note, patch)
  }

  saveNoteSync(id: string, patch: NotePatch): void {
    const note = this.note(id)
    if (!note) return
    if (patch.html !== undefined) {
      const tmp = this.abs(note.file) + '.tmp'
      fs.writeFileSync(tmp, patch.html)
      fs.renameSync(tmp, this.abs(note.file))
    }
    this.applyNotePatch(note, patch)
  }

  touchNote(id: string): void {
    const note = this.note(id)
    if (!note) return
    note.lastUsedAt = Date.now()
    this.changed()
  }

  async noteTexts(): Promise<Record<string, string>> {
    const out: Record<string, string> = {}
    for (const note of this.data.notes) out[note.id] = htmlToText(await this.readNote(note.id))
    return out
  }

  /** Stores an image for use in notes (not added to the media library). */
  async addNoteImage(source: { path: string } | { bytes: Uint8Array; ext: string }): Promise<string> {
    const ext = ('path' in source ? path.extname(source.path).slice(1) : source.ext).toLowerCase()
    const convert = IS_MAC && SIPS_EXT.includes(ext)
    if (!convert && !NOTE_IMAGE_EXT.includes(ext)) throw new Error('Not a picture')
    const rel = `Notes/images/${crypto.randomUUID()}.${convert ? 'jpg' : ext}`
    const dest = this.abs(rel)
    if ('path' in source) {
      if (convert) await execFileP('sips', ['-s', 'format', 'jpeg', source.path, '--out', dest])
      else await fsp.copyFile(source.path, dest, fs.constants.COPYFILE_FICLONE)
    } else {
      await fsp.writeFile(dest, Buffer.from(source.bytes))
    }
    return rel
  }

  async deleteNote(id: string): Promise<void> {
    const note = this.note(id)
    if (!note) return
    const html = await this.readNote(id)
    this.data.notes = this.data.notes.filter((n) => n.id !== id)
    this.changed()
    await shell.trashItem(this.abs(note.file)).catch(() => fsp.rm(this.abs(note.file), { force: true }))
    // Remove pictures only this note used.
    const images = new Set(html.match(/Notes\/images\/[^"'\s)]+/g) ?? [])
    if (!images.size) return
    for (const other of this.data.notes) {
      const otherHtml = await this.readNote(other.id)
      for (const img of [...images]) if (otherHtml.includes(img)) images.delete(img)
    }
    for (const img of images) await fsp.rm(this.abs(img), { force: true })
  }
}

async function uniquePath(dir: string, stem: string, ext: string): Promise<string> {
  const suffix = ext ? `.${ext}` : ''
  let candidate = path.join(dir, stem + suffix)
  for (let n = 2; fs.existsSync(candidate); n++) {
    candidate = path.join(dir, `${stem} (${n})${suffix}`)
  }
  return candidate
}
