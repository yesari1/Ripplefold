'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const CH = ['fs-changed', 'sys-state', 'adopt'];
contextBridge.exposeInMainWorld('su', {
  sync: (op, ...a) => ipcRenderer.sendSync('fs-sync', op, ...a),
  call: (op, ...a) => ipcRenderer.invoke('fs', op, ...a),
  sys: (op, a) => ipcRenderer.invoke('sys', op, a),
  on: (ch, fn) => { if (CH.includes(ch)) ipcRenderer.on(ch, (_e, ...a) => fn(...a)); },
  platform: process.platform
});
