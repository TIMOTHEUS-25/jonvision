import { nativeImage, shell } from 'electron'
import { execFile } from 'child_process'
import crypto from 'crypto'
import fs from 'fs'
import fsp from 'fs/promises'
import path from 'path'
import { promisify } from 'util'
import type {
  ImportProgress,
  ImportResult,
  LibraryData,
  LibrarySnapshot,
  MediaItem,
  MediaType
} from '../shared/types'
import type { ItemPatch } from '../shared/api'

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

function classify(ext: string): Classified {
  if (IMAGE_EXT.includes(ext)) return { type: 'image', convert: null }
  if (VIDEO_EXT.includes(ext)) return { type: 'video', convert: null }
  if (AUDIO_EXT.includes(ext)) return { type: 'audio', convert: null }
  if (SIPS_EXT.includes(ext)) return { type: 'image', convert: 'sips' }
  if (AFCONVERT_EXT.includes(ext)) return { type: 'audio', convert: 'afconvert' }
  if (UNSUPPORTED_VIDEO.includes(ext)) return { reason: 'video format not supported yet (MP4 works best)' }
  return { reason: 'not an image, video or music file' }
}

function emptyLibrary(): LibraryData {
  return { version: 1, items: [], folders: [], tags: [], standbyId: null }
}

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
    for (const dir of [...Object.values(TYPE_FOLDER), '.thumbs']) {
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

  importPaths(paths: string[], onProgress: (p: ImportProgress) => void): Promise<ImportResult> {
    // Imports run one at a time so two drops can't race on file names.
    const run = this.queue.then(() => this.runImport(paths, onProgress))
    this.queue = run.catch(() => {})
    return run
  }

  private async runImport(paths: string[], onProgress: (p: ImportProgress) => void): Promise<ImportResult> {
    const files = await expandPaths(paths)
    const result: ImportResult = { added: [], duplicates: [], skipped: [] }

    for (let i = 0; i < files.length; i++) {
      const src = files[i]
      const name = path.basename(src)
      onProgress({ done: i, total: files.length, current: name })
      try {
        const outcome = await this.importOne(src)
        if (outcome.kind === 'added') {
          result.added.push(outcome.item)
          this.changed()
        } else if (outcome.kind === 'duplicate') {
          result.duplicates.push(name)
        } else {
          result.skipped.push({ name, reason: outcome.reason })
        }
      } catch (err) {
        console.error('Import failed for', src, err)
        result.skipped.push({ name, reason: 'could not be copied' })
      }
    }

    onProgress({ done: files.length, total: files.length, current: null })
    this.queueThumbnails(result.added)
    return result
  }

  private async importOne(
    src: string
  ): Promise<{ kind: 'added'; item: MediaItem } | { kind: 'duplicate' } | { kind: 'skipped'; reason: string }> {
    const base = path.basename(src)
    const ext = path.extname(base).slice(1).toLowerCase()
    const cls = classify(ext)
    if ('reason' in cls) return { kind: 'skipped', reason: cls.reason }

    const srcStat = await fsp.stat(src)
    if (this.data.items.some((i) => i.source.name === base && i.source.size === srcStat.size)) {
      return { kind: 'duplicate' }
    }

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
    this.missing.delete(id)
    if (this.data.standbyId === id) this.data.standbyId = null
    this.changed()
  }

  reveal(id: string): void {
    const item = this.get(id)
    if (item) shell.showItemInFolder(this.abs(item.file))
  }
}

/** Expands folders into the files inside them (hidden files skipped). */
async function expandPaths(paths: string[]): Promise<string[]> {
  const out: string[] = []
  const walk = async (p: string, depth: number): Promise<void> => {
    if (path.basename(p).startsWith('.')) return
    let stat: fs.Stats
    try {
      stat = await fsp.stat(p)
    } catch {
      return
    }
    if (stat.isFile()) {
      out.push(p)
    } else if (stat.isDirectory() && depth < 12) {
      const names = (await fsp.readdir(p)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      for (const name of names) await walk(path.join(p, name), depth + 1)
    }
  }
  for (const p of paths) await walk(p, 0)
  return out
}

async function uniquePath(dir: string, stem: string, ext: string): Promise<string> {
  const suffix = ext ? `.${ext}` : ''
  let candidate = path.join(dir, stem + suffix)
  for (let n = 2; fs.existsSync(candidate); n++) {
    candidate = path.join(dir, `${stem} (${n})${suffix}`)
  }
  return candidate
}
