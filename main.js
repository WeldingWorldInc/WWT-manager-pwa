// main.js
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
// --- NEW: Add require statements for auto-updater ---
const { autoUpdater } = require('electron-updater');
const log = require('electron-log');

// --- NEW: Configure logging for the auto-updater ---
autoUpdater.logger = log;
autoUpdater.logger.transports.file.level = 'info';
log.info('App starting...');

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

    // --- NEW: Check for updates once the window is ready ---
    mainWindow.once('ready-to-show', () => {
        autoUpdater.checkForUpdatesAndNotify();
    });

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

// This handler correctly implements silent printing by using a hidden window.
ipcMain.handle('print-label', async (event, content, options) => {
    const printWindow = new BrowserWindow({ show: false });
    await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURI(content)}`);
    return new Promise((resolve, reject) => {
        printWindow.webContents.on('did-finish-load', () => {
            printWindow.webContents.print(options, (success, errorType) => {
                if (!success) {
                    const errorMsg = `Printing failed: ${errorType}`;
                    console.error(errorMsg);
                    reject(errorMsg);
                } else {
                    resolve('Printing process started successfully.');
                }
                printWindow.close();
            });
        });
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

// --- NEW: Event handlers for the auto-update process ---
autoUpdater.on('update-available', () => {
    log.info('update_available');
    dialog.showMessageBox({
        type: 'info',
        title: 'Update Available',
        message: 'A new version is available. Do you want to download and install it now?',
        buttons: ['Yes', 'No']
    }).then(result => {
        if (result.response === 0) {
            autoUpdater.downloadUpdate();
        }
    });
});

autoUpdater.on('update-downloaded', () => {
    log.info('update_downloaded');
    dialog.showMessageBox({
        title: 'Install Updates',
        message: 'Updates downloaded. The application will now quit to install the new version.'
    }).then(() => {
        setImmediate(() => autoUpdater.quitAndInstall());
    });
});

autoUpdater.on('error', (err) => {
    log.error('Error in auto-updater. ' + err);
});
