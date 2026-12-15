const { contextBridge, ipcRenderer } = require('electron')

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

contextBridge.exposeInMainWorld('voicehub', {
  platform: process.platform,
  loadConfig: () => ipcRenderer.invoke('config:load'),
  saveConfig: (config) => ipcRenderer.invoke('config:save', config),
  resetConfig: () => ipcRenderer.invoke('config:reset'),
  startServer: (config) => ipcRenderer.invoke('server:start', config),
  stopServer: () => ipcRenderer.invoke('server:stop'),
  getServerStatus: () => ipcRenderer.invoke('server:status'),
  disconnectRemote: (id) => ipcRenderer.invoke('server:disconnect', id),
  generateSummary: (payload) => ipcRenderer.invoke('summary:generate', payload),
  exportFile: (payload) => ipcRenderer.invoke('export:file', payload),
  exportDocument: (payload) => ipcRenderer.invoke('export:document', payload),
  saveSummaryMarkdown: (payload) => ipcRenderer.invoke('notes:save', payload),
  getStoragePaths: () => ipcRenderer.invoke('storage:paths'),
  pickStorageDirectory: (kind) => ipcRenderer.invoke('dialog:pick-storage-directory', kind),
  startRecording: (payload) => ipcRenderer.invoke('recording:start', payload),
  stopRecording: () => ipcRenderer.invoke('recording:stop'),
  getRecordingStatus: () => ipcRenderer.invoke('recording:status'),
  sendRecordingPcm: (payload) => ipcRenderer.send('recording:pcm', payload),
  listLibrary: () => ipcRenderer.invoke('library:list'),
  readNote: (filePath) => ipcRenderer.invoke('library:read-note', filePath),
  openFolder: (kind) => ipcRenderer.invoke('library:open-folder', kind),
  pickModelFile: () => ipcRenderer.invoke('dialog:pick-model'),
  pickDirectory: () => ipcRenderer.invoke('dialog:pick-directory'),
  getModelStatus: () => ipcRenderer.invoke('asr:status'),
  configureAsr: (config) => ipcRenderer.invoke('asr:configure', config),
  flushAsr: () => ipcRenderer.invoke('asr:flush'),
  downloadModel: () => ipcRenderer.invoke('model:download'),
  sendPcm: (payload) => ipcRenderer.send('asr:pcm', payload),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  onRemoteConnected: (callback) => subscribe('remote:connected', callback),
  onRemoteDisconnected: (callback) => subscribe('remote:disconnected', callback),
  onRemoteAudio: (callback) => subscribe('remote:audio', callback),
  onServerStatus: (callback) => subscribe('server:status', callback),
  onAsrStatus: (callback) => subscribe('asr:status', callback),
  onAsrText: (callback) => subscribe('asr:text', callback),
  onModelProgress: (callback) => subscribe('model:progress', callback),
  onRecordingStopped: (callback) => subscribe('recording:stopped', callback),
})
