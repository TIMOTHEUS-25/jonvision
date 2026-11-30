import type { Tag } from './types'

/** The tag colours. The emoji shows the colour in native (right-click) menus. */
export const TAG_COLORS = [
  { key: 'red', label: 'Red', hex: '#ff5f57', emoji: '🔴' },
  { key: 'orange', label: 'Orange', hex: '#ff9f0a', emoji: '🟠' },
  { key: 'yellow', label: 'Yellow', hex: '#ffd60a', emoji: '🟡' },
  { key: 'green', label: 'Green', hex: '#30d158', emoji: '🟢' },
  { key: 'blue', label: 'Blue', hex: '#0a84ff', emoji: '🔵' },
  { key: 'purple', label: 'Purple', hex: '#bf5af2', emoji: '🟣' },
  { key: 'brown', label: 'Brown', hex: '#ac8e68', emoji: '🟤' },
  { key: 'gray', label: 'Grey', hex: '#98989d', emoji: '⚪' }
] as const

export type TagColorKey = (typeof TAG_COLORS)[number]['key']

export function tagColor(key: string): (typeof TAG_COLORS)[number] {
  return TAG_COLORS.find((c) => c.key === key) ?? TAG_COLORS[TAG_COLORS.length - 1]
}

/** A tag with no name is called by its colour ("Red"). */
export function tagName(tag: Tag): string {
  return tag.name.trim() || tagColor(tag.color).label
}

export function byName(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
}
