// preload.js
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    // Expose a function to show a confirm dialog via main process
    showConfirmDialog: (options) => ipcRenderer.invoke('show-confirm-dialog', options),
    // Expose a function to show an alert dialog via main process
    showAlert: (options) => ipcRenderer.invoke('show-alert-dialog', options),

    // If you were to pass Firebase config from main to renderer securely:
    // getFirebaseConfig: () => ipcRenderer.invoke('get-firebase-config'),
    // getAppId: () => ipcRenderer.invoke('get-app-id'),
    // getInitialAuthToken: () => ipcRenderer.invoke('get-initial-auth-token'),
});
