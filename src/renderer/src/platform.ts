import { platformWords, shortcutLabel } from '../../shared/platform'
import { api } from './api'

export const platform = api.platform
export const isMac = platform === 'darwin'
export const words = platformWords(platform)

/** Shortcut text for this computer: kb('Search ⌘F') → "Search Ctrl+F" on Windows. */
export const kb = (label: string): string => shortcutLabel(label, platform)

/** ⌘ on a Mac, Ctrl on Windows. */
export const modKey = (e: { metaKey: boolean; ctrlKey: boolean }): boolean => (isMac ? e.metaKey : e.ctrlKey)
