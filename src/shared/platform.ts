// Words and shortcuts that differ between Mac and Windows.

export function platformWords(platform: string) {
  const mac = platform === 'darwin'
  return {
    mac,
    fileManager: mac ? 'Finder' : 'File Explorer',
    showInFileManager: mac ? 'Show in Finder' : 'Show in File Explorer',
    trash: mac ? 'Trash' : 'Recycle Bin',
    computer: mac ? 'Mac' : 'computer',
    defaultOutput: mac ? 'Mac default output' : 'Windows default output',
    defaultSpeakers: mac ? 'the Mac’s default speakers' : 'the computer’s default speakers',
    extendHint: mac
      ? 'set it to Extend (not Mirror) in System Settings → Displays'
      : 'press Windows + P and choose Extend'
  }
}

/** "⇧⌘N" on a Mac, "Ctrl+Shift+N" on Windows. */
export function shortcutLabel(label: string, platform: string): string {
  if (platform === 'darwin') return label
  return label.replace(/⇧⌘/g, 'Ctrl+Shift+').replace(/⌘/g, 'Ctrl+').replace(/⌥/g, 'Alt+').replace(/⇧/g, 'Shift+')
}
