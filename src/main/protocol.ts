import { protocol } from 'electron'
import fs from 'fs'
import path from 'path'
import { Readable } from 'stream'

// Library files are served to both windows as jv://media/<path inside library>.
// Range requests are handled by hand so videos and music can seek.

export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'jv',
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true }
    }
  ])
}

const MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  apng: 'image/apng',
  // Chromium's MP4 demuxer reads QuickTime files; it rejects the video/quicktime type.
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/mp4',
  webm: 'video/webm',
  mkv: 'video/webm',
  ogv: 'video/ogg',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  weba: 'audio/webm'
}

function toWeb(stream: fs.ReadStream): ReadableStream {
  return Readable.toWeb(stream) as unknown as ReadableStream
}

export function handleMediaProtocol(getRoot: () => string): void {
  protocol.handle('jv', async (request) => {
    const url = new URL(request.url)
    if (url.host !== 'media') return new Response('Not found', { status: 404 })

    const root = path.resolve(getRoot())
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '')
    const abs = path.resolve(root, rel)
    if (!abs.startsWith(root + path.sep)) return new Response('Forbidden', { status: 403 })

    let size: number
    try {
      const stat = await fs.promises.stat(abs)
      if (!stat.isFile()) return new Response('Not found', { status: 404 })
      size = stat.size
    } catch {
      return new Response('Not found', { status: 404 })
    }

    const ext = path.extname(abs).slice(1).toLowerCase()
    const headers: Record<string, string> = {
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      'Accept-Ranges': 'bytes'
    }

    const range = request.headers.get('range')
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
      let start = 0
      let end = size - 1
      if (match && match[1] === '' && match[2] !== '') {
        start = Math.max(0, size - parseInt(match[2], 10))
      } else if (match) {
        start = parseInt(match[1] || '0', 10)
        if (match[2]) end = Math.min(parseInt(match[2], 10), size - 1)
      }
      if (!match || start > end || start >= size) {
        return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
      }
      return new Response(toWeb(fs.createReadStream(abs, { start, end })), {
        status: 206,
        headers: {
          ...headers,
          'Content-Range': `bytes ${start}-${end}/${size}`,
          'Content-Length': String(end - start + 1)
        }
      })
    }

    return new Response(toWeb(fs.createReadStream(abs)), {
      status: 200,
      headers: { ...headers, 'Content-Length': String(size) }
    })
  })
}
