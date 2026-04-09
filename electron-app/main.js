'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('node:path');
const { runPipeline } = require('./src/pipeline');

function createWindow() {
  const win = new BrowserWindow({
    width: 800,
    height: 640,
    minWidth: 640,
    minHeight: 500,
    title: 'wxapkg 解密解包工具',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  return win;
}

app.whenReady().then(() => {
  const win = createWindow();

  // Open directory picker
  ipcMain.handle('dialog:openDirectory', async () => {
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory'],
      title: '选择包含 .wxapkg 的目录',
    });
    return result.canceled ? null : result.filePaths[0];
  });

  // Start pipeline (run in setImmediate to not block IPC reply)
  ipcMain.handle('pipeline:start', (event, { wxid, inputDir, resDir }) => {
    setImmediate(async () => {
      try {
        // askMainDir: called by pipeline when a subpackage needs the main package dir
        const askMainDir = (subpkgNames) => new Promise((resolve) => {
          win.webContents.send('pipeline:needMainDir', { subpkgNames });
          ipcMain.once('pipeline:mainDirReply', (_, mainDir) => resolve(mainDir));
        });
        const result = await runPipeline({
          wxid,
          inputDir,
          resDir,
          app,
          askMainDir,
          log: (msg) => win.webContents.send('pipeline:log', msg),
        });
        win.webContents.send('pipeline:done', { success: true, result });
      } catch (err) {
        win.webContents.send('pipeline:done', { success: false, error: err.message });
      }
    });
    return { success: true };
  });

  // Show in Finder/Explorer
  ipcMain.handle('shell:showInFinder', async (_, dirPath) => {
    shell.showItemInFolder(dirPath);
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
