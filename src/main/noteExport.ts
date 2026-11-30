import { app, BrowserWindow, dialog } from 'electron'
import { execFile } from 'child_process'
import crypto from 'crypto'
import fs from 'fs'
import fsp from 'fs/promises'
import os from 'os'
import path from 'path'
import { pathToFileURL } from 'url'
import { promisify } from 'util'
import HTMLtoDOCX from '@turbodocx/html-to-docx'
import type { NoteExportFormat } from '../shared/types'
import type { Library } from './library'

// Saves a note to the user's Mac as a PDF, Word document or web page, or prints it.

const execFileP = promisify(execFile)

const MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  avif: 'image/avif'
}

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const safeFileName = (s: string): string => s.replace(/[/:\\?*"<>|]+/g, '-').trim().slice(0, 80) || 'Note'

const PRINT_STYLE = `
@page { margin: 18mm 16mm; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font: 11pt/1.55 -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif; color: #1d1d1f; margin: 0; }
.doc { max-width: 720px; margin: 0 auto; }
.doc-title { font-size: 24pt; line-height: 1.2; margin: 0 0 4pt; }
.doc-meta { color: #86868b; font-size: 9pt; margin: 0 0 18pt; }
h1 { font-size: 18pt; margin: 16pt 0 6pt; }
h2 { font-size: 15pt; margin: 14pt 0 5pt; }
h3 { font-size: 12.5pt; margin: 12pt 0 4pt; }
p { margin: 0 0 7pt; }
img { max-width: 100%; height: auto; border-radius: 4px; }
blockquote { margin: 10pt 0; padding: 2pt 0 2pt 12pt; border-left: 3px solid #c9a24a; color: #444; font-style: italic; }
mark { background: #fff1a8; color: inherit; }
hr { border: 0; border-top: 1px solid #ddd; margin: 16pt 0; }
span[data-cue] { display: inline-block; padding: 0 7px; border: 1px solid #c9a24a; border-radius: 10px; font-size: 0.9em; color: #7a5a12; }
ul[data-type="taskList"] { list-style: none; padding-left: 2pt; }
ul[data-type="taskList"] li { display: flex; gap: 8px; align-items: flex-start; }
ul[data-type="taskList"] li > label { margin-top: 3px; }
ul[data-type="taskList"] li > div { flex: 1; }
ul[data-type="taskList"] li[data-checked="true"] > div { text-decoration: line-through; color: #86868b; }
`

/** Very large pictures are scaled down so exported files stay a sensible size. */
async function exportableImage(abs: string, tmpDir: string): Promise<string> {
  try {
    const { size } = await fsp.stat(abs)
    if (process.platform !== 'darwin' || size < 1_500_000 || abs.endsWith('.svg') || abs.endsWith('.gif')) return abs
    const out = path.join(tmpDir, `${crypto.randomUUID()}.jpg`)
    await execFileP('sips', ['-Z', '2000', '-s', 'format', 'jpeg', abs, '--out', out])
    return out
  } catch {
    return abs
  }
}

/** Points the note's pictures at real files (for PDF/print) or embeds them (for files that travel). */
async function resolveImages(
  html: string,
  library: Library,
  mode: 'file' | 'data',
  tmpDir: string
): Promise<string> {
  const srcs = [...new Set([...html.matchAll(/src="jv:\/\/media\/([^"]+)"/g)].map((m) => m[1]))]
  let out = html
  for (const encoded of srcs) {
    const rel = decodeURIComponent(encoded)
    const abs = path.resolve(library.root, rel)
    if (!abs.startsWith(path.resolve(library.root) + path.sep) || !fs.existsSync(abs)) continue
    const file = await exportableImage(abs, tmpDir)
    let replacement: string
    if (mode === 'file') {
      replacement = pathToFileURL(file).href
    } else {
      const ext = path.extname(file).slice(1).toLowerCase()
      replacement = `data:${MIME[ext] ?? 'image/jpeg'};base64,${(await fsp.readFile(file)).toString('base64')}`
    }
    out = out.split(`src="jv://media/${encoded}"`).join(`src="${replacement}"`)
  }
  return out
}

function documentHtml(title: string, body: string, meta: string, forScreen: boolean): string {
  const screen = forScreen ? 'body { margin: 40px 24px; background: #fff; }' : ''
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>${PRINT_STYLE}${screen}</style></head>
<body><div class="doc"><h1 class="doc-title">${escapeHtml(title)}</h1><p class="doc-meta">${escapeHtml(meta)}</p>${body}</div></body></html>`
}

/** Word doesn't understand the editor's checklists: turn them into ☑ / ☐ lines. */
function wordFriendly(html: string): string {
  return html
    .replace(/<ul data-type="taskList"[^>]*>/g, '<ul style="list-style-type: none">')
    .replace(/<li[^>]*data-checked="(true|false)"[^>]*>\s*<label>[\s\S]*?<\/label>\s*<div>\s*<p>/g, (_m, checked) =>
      `<li><p>${checked === 'true' ? '☑' : '☐'} `
    )
    .replace(/<\/div>\s*<\/li>/g, '</li>')
    .replace(/<mark>/g, '<span style="background-color: #fff1a8">')
    .replace(/<\/mark>/g, '</span>')
}

async function renderInHiddenWindow<T>(htmlFile: string, run: (win: BrowserWindow) => Promise<T>): Promise<T> {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } })
  try {
    await win.loadFile(htmlFile)
    return await run(win)
  } finally {
    if (!win.isDestroyed()) win.destroy()
  }
}

export async function exportNote(opts: {
  library: Library
  id: string
  format: NoteExportFormat
  window: BrowserWindow | null
  /** Skip the save dialog and write here (used by the automated check). */
  outPath?: string
}): Promise<string | null> {
  const { library, id, format } = opts
  const note = library.note(id)
  if (!note) return null
  const title = note.title || 'Untitled note'
  const meta = `JonVision · ${new Date(note.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}`
  const html = await library.readNote(id)
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'jonvision-export-'))

  try {
    if (format === 'print') {
      const file = path.join(tmpDir, 'note.html')
      await fsp.writeFile(file, documentHtml(title, await resolveImages(html, library, 'file', tmpDir), meta, false))
      // The print window stays open until the print dialog is finished with.
      const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } })
      await win.loadFile(file)
      await new Promise<void>((resolve) =>
        win.webContents.print({ printBackground: true }, () => {
          win.destroy()
          resolve()
        })
      )
      return null
    }

    const kinds = {
      pdf: { ext: 'pdf', name: 'PDF' },
      docx: { ext: 'docx', name: 'Word Document' },
      html: { ext: 'html', name: 'Web Page' }
    } as const
    const kind = kinds[format]
    const dialogOpts = {
      title: `Export “${title}”`,
      defaultPath: path.join(app.getPath('documents'), `${safeFileName(title)}.${kind.ext}`),
      filters: [{ name: kind.name, extensions: [kind.ext] }]
    }
    let out = opts.outPath
    if (!out) {
      const result = opts.window
        ? await dialog.showSaveDialog(opts.window, dialogOpts)
        : await dialog.showSaveDialog(dialogOpts)
      if (result.canceled || !result.filePath) return null
      out = result.filePath
    }

    if (format === 'pdf') {
      const file = path.join(tmpDir, 'note.html')
      await fsp.writeFile(file, documentHtml(title, await resolveImages(html, library, 'file', tmpDir), meta, false))
      const pdf = await renderInHiddenWindow(file, (win) =>
        win.webContents.printToPDF({ pageSize: 'A4', printBackground: true })
      )
      await fsp.writeFile(out, pdf)
    } else if (format === 'html') {
      await fsp.writeFile(out, documentHtml(title, await resolveImages(html, library, 'data', tmpDir), meta, true))
    } else {
      const body = `<h1>${escapeHtml(title)}</h1>${wordFriendly(await resolveImages(html, library, 'data', tmpDir))}`
      const docx = await HTMLtoDOCX(body, null, { title, font: 'Helvetica', fontSize: 22 })
      await fsp.writeFile(out, Buffer.from(docx as ArrayBuffer))
    }
    return out
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {})
  }
}
