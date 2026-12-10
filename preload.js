'use strict';
// The only bridge between the page and the main process. Channels are allow-listed.
const { contextBridge, ipcRenderer } = require('electron');

const FROM_MAIN = ['init', 'settings', 'display', 'cursor', 'power', 'command', 'music-control'];
const TO_MAIN = ['heartbeat', 'capture-result', 'music-status', 'demo-ended'];

contextBridge.exposeInMainWorld('hamam', {
  on(channel, fn) {
    if (!FROM_MAIN.includes(channel) || typeof fn !== 'function') return;
    ipcRenderer.on(channel, (_e, data) => fn(data));
  },
  send(channel, data) {
    if (!TO_MAIN.includes(channel)) return;
    ipcRenderer.send(channel, data);
  },
});
