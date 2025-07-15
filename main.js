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

// --- THIS IS THE FIX ---
// This handler now correctly implements silent printing by using a hidden window.
ipcMain.handle('print-label', async (event, content, options) => {
    // 1. Create a new, hidden browser window.
    const printWindow = new BrowserWindow({ show: false });

    // 2. Load the HTML content (the QR code label) into the hidden window.
    // Using data URI to load HTML content directly.
    await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURI(content)}`);

    // 3. Wait for the content to fully load before printing.
    return new Promise((resolve, reject) => {
        printWindow.webContents.on('did-finish-load', () => {
            // 4. Execute the print command with the specified options.
            printWindow.webContents.print(options, (success, errorType) => {
                if (!success) {
                    const errorMsg = `Printing failed: ${errorType}`;
                    console.error(errorMsg);
                    reject(errorMsg);
                } else {
                    resolve('Printing process started successfully.');
                }
                // 5. Close the hidden window after the print job is done.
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
