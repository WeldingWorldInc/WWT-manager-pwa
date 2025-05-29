// main.js
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');

// Keep a global reference of the window object, if you don't, the window will
// be closed automatically when the JavaScript object is garbage collected.
let mainWindow;

function createWindow() {
    // Create the browser window.
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            // contextIsolation is true by default and recommended for security
            // nodeIntegration: false, // false by default and recommended
            // worldSafeExecuteJavaScript: true, // Recommended for preload scripts
        },
        // icon: path.join(__dirname, 'assets', 'icon.png') // Optional: Create an 'assets' folder with an icon.png
    });

    // and load the index.html of the app.
    mainWindow.loadFile('index.html');

    // Open the DevTools.
    // mainWindow.webContents.openDevTools();

    // Emitted when the window is closed.
    mainWindow.on('closed', function () {
        // Dereference the window object, usually you would store windows
        // in an array if your app supports multi windows, this is the time
        // when you should delete the corresponding element.
        mainWindow = null;
    });
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.on('ready', createWindow);

// Quit when all windows are closed.
app.on('window-all-closed', function () {
    // On macOS it is common for applications and their menu bar
    // to stay active until the user quits explicitly with Cmd + Q
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (mainWindow === null) {
        createWindow();
    }
});

// IPC handlers for custom dialogs
ipcMain.handle('show-confirm-dialog', async (event, options) => {
    const result = await dialog.showMessageBox(mainWindow, {
        type: 'question',
        buttons: ['Cancel', 'OK'],
        defaultId: 1, // OK button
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

// Example IPC handlers for Firebase config (if you were not using __firebase_config directly in renderer)
// These are placeholders and depend on how you'd securely store/provide this info.
// For now, renderer.js directly defines firebaseConfig.
/*
ipcMain.handle('get-firebase-config', async () => {
    // In a real app, load this from a secure place or environment variables
    return {
        apiKey: "YOUR_API_KEY_FROM_MAIN_PROCESS",
        authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
        projectId: "YOUR_PROJECT_ID",
        storageBucket: "YOUR_PROJECT_ID.appspot.com",
        messagingSenderId: "YOUR_SENDER_ID",
        appId: "YOUR_APP_ID"
    };
});
ipcMain.handle('get-app-id', async () => {
    return "your-electron-app-specific-id-if-needed"; // Or from config
});
ipcMain.handle('get-initial-auth-token', async () => {
    // Logic to generate or retrieve a custom token if you use that flow
    return undefined; 
});
*/
