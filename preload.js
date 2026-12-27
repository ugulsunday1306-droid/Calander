const { contextBridge, ipcRenderer } = require('electron');
const fs = require('fs');

contextBridge.exposeInMainWorld('electronAPI', {
  saveEvents: (payload) => ipcRenderer.sendSync('save-events', payload),
  saveEventsAsync: (payload) => ipcRenderer.send('save-events-async', payload),
  loadEvents: () => ipcRenderer.sendSync('load-events'),
  saveMemoImage: (base64Data) => ipcRenderer.sendSync('save-memo-image', base64Data),
  cleanUnusedMemoImages: (activePaths) => ipcRenderer.send('clean-unused-memo-images', activePaths),
  showSaveDialog: (defaultName) => ipcRenderer.invoke('show-save-dialog', defaultName),
  showOpenDialog: () => ipcRenderer.invoke('show-open-dialog'),
  showWindow: () => ipcRenderer.send('show-window'),
  hideWindow: () => ipcRenderer.send('hide-window'),
  triggerAlarmWindow: (payload) => ipcRenderer.send('trigger-alarm-window', payload),
  dismissAlarm: () => ipcRenderer.send('dismiss-alarm'),
  snoozeAlarm: () => ipcRenderer.send('snooze-alarm'),
  registerGlobalShortcut: (accelerator) => ipcRenderer.invoke('register-global-shortcut', accelerator),
  send: (channel, data) => ipcRenderer.send(channel, data),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  checkForUpdates: () => ipcRenderer.send('check-for-updates-manual'),
  startDownloadUpdate: () => ipcRenderer.send('start-download-update'),
  startDirectUpdate: (downloadUrl) => ipcRenderer.send('start-direct-update', downloadUrl),
  getAutoLaunch: () => ipcRenderer.invoke('get-auto-launch'),
  getPerfEnv: () => ipcRenderer.invoke('get-perf-env'),
  startAnimationTrace: () => ipcRenderer.invoke('start-animation-trace'),
  perfLogAppend: (text) => ipcRenderer.send('perf-log-append', text),
  setAutoLaunch: (enable) => ipcRenderer.invoke('set-auto-launch', enable),
  saveUpdateZipAndApply: (arrayBuffer) => ipcRenderer.invoke('save-update-zip-and-apply', arrayBuffer),
  openExternalUrl: (url) => ipcRenderer.send('open-external-url', url),
  onUpdateAvailable: (callback) => ipcRenderer.on('update-available', (e, data) => callback(data)),
  onUpdateNotAvailable: (callback) => ipcRenderer.on('update-not-available', (e, msg) => callback(msg)),
  onUpdateProgress: (callback) => ipcRenderer.on('update-progress', (e, percent) => callback(percent)),
  onUpdateDownloaded: (callback) => ipcRenderer.on('update-downloaded', () => callback()),
  onUpdateError: (callback) => ipcRenderer.on('update-error', (e, err) => callback(err)),
  onRegisterSnooze: (callback) => ipcRenderer.on('register-snooze-from-main', (event, ...args) => callback(...args)),
  writeCustomFile: (filePath, data) => {
    try {
      fs.writeFileSync(filePath, data, 'utf-8');
      return true;
    } catch (e) {
      console.error('Failed to write custom file:', e);
      return false;
    }
  },
  readCustomFile: (filePath) => {
    try {
      return fs.readFileSync(filePath, 'utf-8');
    } catch (e) {
      console.error('Failed to read custom file:', e);
      return null;
    }
  }
});
