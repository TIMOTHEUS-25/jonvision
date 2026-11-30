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
  showInFinder: (path) => ipcRenderer.send('app:showInFinder', path),
  platform: process.platform,
  library: {
    get: () => ipcRenderer.invoke('library:get'),
    importPaths: (paths, folderId) => ipcRenderer.invoke('library:import', paths, folderId),
    importDialog: (folderId) => ipcRenderer.invoke('library:importDialog', folderId),
    update: (id, patch) => ipcRenderer.invoke('library:update', id, patch),
    showContextMenu: (ids, ctx) => ipcRenderer.send('library:contextMenu', ids, ctx),
    openFolder: () => ipcRenderer.send('library:openFolder'),
    setFavorite: (ids, on) => ipcRenderer.invoke('library:setFavorite', ids, on),
    setTag: (ids, tagId, on) => ipcRenderer.invoke('library:setTag', ids, tagId, on),
    addToFolder: (ids, folderId, moveFrom) => ipcRenderer.invoke('library:addToFolder', ids, folderId, moveFrom),
    removeFromFolder: (ids, folderId) => ipcRenderer.invoke('library:removeFromFolder', ids, folderId),
    createFolder: (name, parentId) => ipcRenderer.invoke('library:createFolder', name, parentId),
    renameFolder: (id, name) => ipcRenderer.invoke('library:renameFolder', id, name),
    moveFolder: (id, parentId) => ipcRenderer.invoke('library:moveFolder', id, parentId),
    showFolderMenu: (id) => ipcRenderer.send('library:folderMenu', id),
    createTag: (name, color) => ipcRenderer.invoke('library:createTag', name, color),
    updateTag: (id, patch) => ipcRenderer.invoke('library:updateTag', id, patch),
    showTagMenu: (id) => ipcRenderer.send('library:tagMenu', id),
    setSoundboard: (ids) => ipcRenderer.invoke('library:setSoundboard', ids),
    addYouTube: (url) => ipcRenderer.invoke('library:addYouTube', url),
    removeYouTube: (id) => ipcRenderer.invoke('library:removeYouTube', id),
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
  notes: {
    create: (folderId) => ipcRenderer.invoke('notes:create', folderId),
    read: (id) => ipcRenderer.invoke('notes:read', id),
    save: (id, patch) => ipcRenderer.invoke('notes:save', id, patch),
    saveSync: (id, patch) => void ipcRenderer.sendSync('notes:saveSync', id, patch),
    texts: () => ipcRenderer.invoke('notes:texts'),
    addImage: (source) => ipcRenderer.invoke('notes:addImage', source),
    pickImages: () => ipcRenderer.invoke('notes:pickImages'),
    touch: (id) => ipcRenderer.send('notes:touch', id),
    showMenu: (id, ctx) => ipcRenderer.send('notes:menu', id, ctx),
    export: (id, format) => ipcRenderer.invoke('notes:export', id, format)
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch) => ipcRenderer.invoke('settings:set', patch)
  },
  onMenu: on('menu')
}

contextBridge.exposeInMainWorld('jv', api)
