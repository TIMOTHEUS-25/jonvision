import { tagName } from '../../../shared/tags'
import type { Folder, MediaItem, Note, Tag } from '../../../shared/types'

export type QuickResult =
  | { kind: 'item'; item: MediaItem; score: number }
  | { kind: 'note'; note: Note; score: number }
  | { kind: 'folder'; folder: Folder; score: number }
  | { kind: 'tag'; tag: Tag; score: number }

/** How well `text` matches one search word: whole name, start, start of a word, anywhere. */
function wordScore(text: string, word: string): number {
  const t = text.toLowerCase()
  if (t === word) return 100
  if (t.startsWith(word)) return 80
  if (new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(t)) return 60
  if (t.includes(word)) return 40
  return 0
}

/** Every word must match one of the fields; the best field counts for each word. */
function score(fields: { text: string; weight: number }[], words: string[]): number {
  let total = 0
  for (const word of words) {
    let best = 0
    for (const f of fields) best = Math.max(best, wordScore(f.text, word) * f.weight)
    if (best === 0) return 0
    total += best
  }
  return total
}

export function quickFind(
  query: string,
  data: {
    items: MediaItem[]
    notes: Note[]
    noteTexts: Map<string, string>
    folders: Folder[]
    tags: Tag[]
    foldersById: Map<string, Folder>
    tagsById: Map<string, Tag>
  }
): { title: string; results: QuickResult[] } {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)

  if (!words.length) {
    const recent = data.items
      .filter((i) => i.lastUsedAt !== null)
      .sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0))
      .slice(0, 8)
    if (recent.length) return { title: 'Recently used', results: recent.map((item) => ({ kind: 'item', item, score: 0 })) }
    const newest = [...data.items].sort((a, b) => b.addedAt - a.addedAt).slice(0, 8)
    return { title: 'Recently added', results: newest.map((item) => ({ kind: 'item', item, score: 0 })) }
  }

  const folders: QuickResult[] = data.folders
    .map((folder) => ({ kind: 'folder' as const, folder, score: score([{ text: folder.name, weight: 1 }], words) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)

  const tags: QuickResult[] = data.tags
    .map((tag) => ({ kind: 'tag' as const, tag, score: score([{ text: tagName(tag), weight: 1 }], words) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)

  const items: QuickResult[] = data.items
    .map((item) => {
      const fields = [{ text: item.name, weight: 1 }]
      for (const id of item.tagIds) {
        const tag = data.tagsById.get(id)
        if (tag) fields.push({ text: tagName(tag), weight: 0.8 })
      }
      for (const id of item.folderIds) {
        const folder = data.foldersById.get(id)
        if (folder) fields.push({ text: folder.name, weight: 0.7 })
      }
      return { kind: 'item' as const, item, score: score(fields, words) }
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || (b.item.lastUsedAt ?? 0) - (a.item.lastUsedAt ?? 0))
    .slice(0, 30)

  const notes: QuickResult[] = data.notes
    .map((note) => {
      const fields = [
        { text: note.title || 'Untitled note', weight: 1 },
        { text: data.noteTexts.get(note.id) ?? note.preview, weight: 0.5 }
      ]
      for (const id of note.tagIds) {
        const tag = data.tagsById.get(id)
        if (tag) fields.push({ text: tagName(tag), weight: 0.8 })
      }
      return { kind: 'note' as const, note, score: score(fields, words) }
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || b.note.updatedAt - a.note.updatedAt)
    .slice(0, 8)

  // Best match first; on a tie, pictures/videos/music come first, then notes, folders and tags.
  return { title: '', results: [...items, ...notes, ...folders, ...tags].sort((a, b) => b.score - a.score) }
}
