import { Menu, MenuItemConstructorOptions } from 'electron'
import type { MenuEvent } from '../shared/types'

interface Handlers {
  send: (event: MenuEvent) => void
  toggleTestWindow: () => void
  openLibraryFolder: () => void
}

export function buildAppMenu(h: Handlers): void {
  const template: MenuItemConstructorOptions[] = [
    { role: 'appMenu' },
    {
      label: 'File',
      submenu: [
        { label: 'Import Media…', accelerator: 'CmdOrCtrl+I', click: () => h.send({ type: 'import' }) },
        { label: 'Show Library in Finder', click: h.openLibraryFolder },
        { type: 'separator' },
        { role: 'close' }
      ]
    },
    { role: 'editMenu' },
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
