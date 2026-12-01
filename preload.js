'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const call = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('electronAPI', {
  loadData: call('data:load'),
  saveData: call('data:save'),
  exportData: call('data:export'),
  importData: call('data:import'),
  getDataPath: call('data:path'),
  openDataFolder: call('data:open-folder'),
  startCrewServer: call('crew:start'),
  stopCrewServer: call('crew:stop'),
  crewRequest: call('crew:request'),
  installUpdate: call('update:install'),
  checkUpdate: call('update:check'),
  onUpdate: (cb) => ipcRenderer.on('update:status', (_e, d) => cb(d)),
});
