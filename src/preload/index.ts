import { contextBridge, ipcRenderer, IpcRendererEvent, webUtils } from 'electron'
import type { JvApi } from '../shared/api'

function on<T>(channel: string) {
  return (cb: (payload: T) => void): (() => void) => {
    const handler = (_e: IpcRendererEvent, payload: T): void => cb(payload)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  }
}

const api: JvApi = {
  getPathForFile: (file) => webUtils.getPathForFile(file),
  appReady: () => ipcRenderer.send('app:ready'),
  library: {
    get: () => ipcRenderer.invoke('library:get'),
    importPaths: (paths) => ipcRenderer.invoke('library:import', paths),
    importDialog: () => ipcRenderer.invoke('library:importDialog'),
    update: (id, patch) => ipcRenderer.invoke('library:update', id, patch),
    showContextMenu: (id) => ipcRenderer.send('library:contextMenu', id),
    openFolder: () => ipcRenderer.send('library:openFolder'),
    onChanged: on('library:changed'),
    onProgress: on('library:progress')
  },
  present: {
    setLive: (state) => ipcRenderer.send('live:set', state),
    sendVideoCommand: (cmd) => ipcRenderer.send('video:command', cmd),
    onVideoStatus: on('video:status'),
    getStatus: () => ipcRenderer.invoke('display:get'),
    onStatus: on('display:status'),
    setTestWindow: (open) => ipcRenderer.send('display:test', open),
    getLive: () => ipcRenderer.invoke('live:get'),
    onLive: on('live:state'),
    onVideoCommand: on('video:command'),
    sendVideoStatus: (status) => ipcRenderer.send('video:status', status)
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch) => ipcRenderer.invoke('settings:set', patch)
  },
  onMenu: on('menu')
}

contextBridge.exposeInMainWorld('jv', api)
