const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('zhiyu', {
  desktop: true,
  onCommand(callback) {
    const listen = (_, command) => callback(command)
    ipcRenderer.on('studio-command', listen)
    return () => ipcRenderer.removeListener('studio-command', listen)
  },
})
