// preload.js
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    // Expose a function to show a confirm dialog via main process
    showConfirmDialog: (options) => ipcRenderer.invoke('show-confirm-dialog', options),
    // Expose a function to show an alert dialog via main process
    showAlert: (options) => ipcRenderer.invoke('show-alert-dialog', options),

    // Expose a function to get the CSS content from the main process
    getStyleCss: () => ipcRenderer.invoke('get-style-css'),
    // Expose a function to trigger the print dialog in the main process
    printLabel: (options) => ipcRenderer.invoke('print-label', options)
});