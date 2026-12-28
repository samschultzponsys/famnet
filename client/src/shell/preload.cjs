const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('famnet', { call: (name, arg) => ipcRenderer.invoke('shell', String(name), arg), on: (fn) => ipcRenderer.on('facts', (_, d) => fn(d)) });
