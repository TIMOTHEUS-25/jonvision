import { Menu, MenuItemConstructorOptions } from 'electron'
import type { MenuEvent } from '../shared/types'

interface Handlers {
  send: (event: MenuEvent) => void
  toggleTestWindow: () => void
  openLibraryFolder: () => void
}

export function buildAppMenu(h: Handlers): void {
  // Windows: no menu bar (the window's title bar holds the nav); the app
  // handles Ctrl shortcuts itself, and text fields handle copy/paste natively.
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }
  const template: MenuItemConstructorOptions[] = [
    { role: 'appMenu' },
    {
      label: 'File',
      submenu: [
        { label: 'Import Media…', accelerator: 'CmdOrCtrl+I', click: () => h.send({ type: 'import' }) },
        { label: 'New Note', accelerator: 'CmdOrCtrl+N', click: () => h.send({ type: 'newNote' }) },
        { label: 'New Folder', accelerator: 'CmdOrCtrl+Shift+N', click: () => h.send({ type: 'newFolder' }) },
        { label: 'Show Library in Finder', click: h.openLibraryFolder },
        { type: 'separator' },
        { role: 'close' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        // Selects text in a text field, or every item in the library grid.
        { label: 'Select All', accelerator: 'CmdOrCtrl+A', click: () => h.send({ type: 'selectAll' }) },
        { type: 'separator' },
        { label: 'Quick Find…', accelerator: 'CmdOrCtrl+K', click: () => h.send({ type: 'quickFind' }) }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Present', accelerator: 'CmdOrCtrl+1', click: () => h.send({ type: 'nav', page: 'present' }) },
        { label: 'Music', accelerator: 'CmdOrCtrl+2', click: () => h.send({ type: 'nav', page: 'music' }) },
        { label: 'Notes', accelerator: 'CmdOrCtrl+3', click: () => h.send({ type: 'nav', page: 'notes' }) },
        { type: 'separator' },
        { label: 'Open or Close Test Output Window', click: h.toggleTestWindow },
        { type: 'separator' },
        { role: 'toggleDevTools' }
      ]
    },
    { role: 'windowMenu' }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
