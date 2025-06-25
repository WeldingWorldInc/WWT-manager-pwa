// main.js
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs'); // Import the Node.js file system module

// Keep a global reference of the window object.
let mainWindow;

function createWindow() {
    // Create the browser window.
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        },
    });

    // and load the index.html of the app.
    mainWindow.loadFile('index.html');

    // Open the DevTools for debugging
    mainWindow.webContents.openDevTools();

    mainWindow.on('closed', function () {
        mainWindow = null;
    });
}

app.whenReady().then(createWindow);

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

// This handler reads the style.css file and sends its content to the renderer
ipcMain.handle('get-style-css', async () => {
    const filePath = path.join(__dirname, 'style.css');
    return fs.readFileSync(filePath, 'utf-8');
});

// This handler receives the print command from the renderer
ipcMain.handle('print-label', async (event, options) => {
    // You can customize print options here if needed
    mainWindow.webContents.print(options, (success, errorType) => {
        if (!success) console.log(`Printing failed: ${errorType}`);
    });
});

// Existing IPC handlers for dialogs
ipcMain.handle('show-confirm-dialog', async (event, options) => {
    const result = await dialog.showMessageBox(mainWindow, {
        type: 'question',
        buttons: ['Cancel', 'OK'],
        defaultId: 1,
        title: options.title || 'Confirm',
        message: options.message,
    });
    return result.response === 1;
});

ipcMain.handle('show-alert-dialog', async (event, options) => {
    await dialog.showMessageBox(mainWindow, {
        type: options.type || 'info', 
        title: options.title || 'Alert',
        message: options.message,
    });
});