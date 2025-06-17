// main.js
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');

// Keep a global reference of the window object.
let mainWindow;

function createWindow() {
    // Create the browser window.
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        webPreferences: {
            // This is the correct and secure configuration for your project.
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true, // MUST be true for preload to work securely
            nodeIntegration: false // Recommended to be false for security
        },
    });

    // and load the index.html of the app.
    mainWindow.loadFile('index.html');

    // Open the DevTools for debugging if you want
    mainWindow.webContents.openDevTools();

    // Emitted when the window is closed.
    mainWindow.on('closed', function () {
        mainWindow = null;
    });
}

// This method will be called when Electron has finished initialization.
app.whenReady().then(createWindow);

// Quit when all windows are closed.
app.on('window-all-closed', function () {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});

// IPC handlers for custom dialogs, exposed via preload.js
ipcMain.handle('show-confirm-dialog', async (event, options) => {
    const result = await dialog.showMessageBox(mainWindow, {
        type: 'question',
        buttons: ['Cancel', 'OK'],
        defaultId: 1,
        title: options.title || 'Confirm',
        message: options.message,
    });
    return result.response === 1; // True if OK was clicked
});

ipcMain.handle('show-alert-dialog', async (event, options) => {
    await dialog.showMessageBox(mainWindow, {
        type: options.type || 'info', 
        title: options.title || 'Alert',
        message: options.message,
    });
});