const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('studioDesktop', {
  isElectron: true,
  openFolder: (targetPath) => ipcRenderer.invoke('studio:open-folder', targetPath),
  selectFolder: (defaultPath) => ipcRenderer.invoke('studio:select-folder', defaultPath),
});
