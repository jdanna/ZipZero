const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  browseItems: () => ipcRenderer.invoke('browse-items'),
  browseDestination: (defaultPath) => ipcRenderer.invoke('browse-destination', defaultPath),
  inspectPaths: (paths) => ipcRenderer.invoke('inspect-paths', paths),
  createZip: (payload) => ipcRenderer.invoke('create-zip', payload),
  cancelZip: () => ipcRenderer.invoke('cancel-zip'),
  resizeWindow: (height) => ipcRenderer.invoke('resize-window', height),
  onZipOutput: (callback) => ipcRenderer.on('zip-output', (_event, data) => callback(data)),
  onFilesOpened: (callback) => ipcRenderer.on('open-files', (_event, paths) => callback(paths)),
});
