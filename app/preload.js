'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('farmer', {
  getState: () => ipcRenderer.invoke('getState'),
  onState: (listener) => ipcRenderer.on('state', (_, state) => listener(state)),
  signIn: () => ipcRenderer.invoke('signIn'),
  start: (appId) => ipcRenderer.invoke('start', appId),
  stop: () => ipcRenderer.invoke('stop'),
  refresh: () => ipcRenderer.invoke('refresh'),
  setCheckMinutes: (minutes) => ipcRenderer.invoke('setCheckMinutes', minutes),
  signOut: () => ipcRenderer.invoke('signOut'),
});
