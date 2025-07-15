// preload.js
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    // Expose a function to show a confirm dialog via main process
    showConfirmDialog: (options) => ipcRenderer.invoke('show-confirm-dialog', options),
    // Expose a function to show an alert dialog via main process
    showAlert: (options) => ipcRenderer.invoke('show-alert-dialog', options),

    // Expose a function to get the CSS content from the main process
    getStyleCss: () => ipcRenderer.invoke('get-style-css'),
    
    // --- THIS IS THE FIX ---
    // This now correctly passes both the HTML content and the print options
    // from the renderer process to the main process.
    printLabel: (content, options) => ipcRenderer.invoke('print-label', content, options)
});
