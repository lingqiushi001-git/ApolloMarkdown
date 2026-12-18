const { contextBridge, ipcRenderer, webUtils } = require('electron');

const methods = [
  'export',
  'print',
  'reveal',
  'windowState',
  'dropEntries',
  'imageData',
  'folderLabels',
  'bootstrap',
  'chooseFolder',
  'openFileDialog',
  'listTree',
  'statDocument',
  'open',
  'resolveLink',
  'resolveWikiLink',
  'save',
  'new',
  'createFolder',
  'rename',
  'transfer',
  'trash',
  'importImage',
  'pickImage',
  'search',
  'settings',
  'saveDraft',
  'deleteDraft',
  'restoreDraft',
  'confirm',
  'external',
  'close',
];

contextBridge.exposeInMainWorld('desktop', {
  async call(method, arg) {
    if (!methods.includes(method)) throw new Error('不支持此操作');
    return ipcRenderer.invoke('desktop', method, arg);
  },
  pathForFile(file) {
    try {
      return webUtils?.getPathForFile(file) || file?.path || '';
    } catch {
      return file?.path || '';
    }
  },
  onEvent(callback) {
    const handler = (_, event) => callback(event);
    ipcRenderer.on('desktop-event', handler);
    return () => ipcRenderer.removeListener('desktop-event', handler);
  },
});
