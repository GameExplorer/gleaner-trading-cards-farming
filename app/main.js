'use strict';

const path = require('node:path');
const { app, BrowserWindow, ipcMain, safeStorage } = require('electron');
const QRCode = require('qrcode');

const { createAuth } = require('../src/auth.js');
const { fetchGamesWithDrops } = require('../src/badges.js');
const { createClient } = require('../src/client.js');
const { Controller } = require('../src/controller.js');
const { Settings } = require('../src/settings.js');
const { appStore, configDir } = require('../src/token-store.js');

const PAGE = path.join(__dirname, 'index.html');

let window = null;
let controller = null;

function createWindow() {
  window = new BrowserWindow({
    width: 1000,
    height: 800,
    minWidth: 640,
    minHeight: 500,
    title: 'Gleaner',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#1e2023',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.on('closed', () => { window = null; });
  window.loadFile(PAGE);
}

async function start() {
  controller = new Controller({
    auth: createAuth(await appStore(safeStorage)),
    settings: new Settings(path.join(configDir(), 'settings.json')),
    createClient,
    fetchGames: fetchGamesWithDrops,
    qrImage: (url) => QRCode.toDataURL(url, { margin: 2, width: 440 }),
  });
  controller.on('change', () => window?.webContents.send('state', controller.snapshot()));

  ipcMain.handle('getState', () => controller.snapshot());
  ipcMain.handle('signIn', () => controller.signIn());
  ipcMain.handle('start', (_, appId) => controller.start(appId ?? null));
  ipcMain.handle('stop', () => controller.stop());
  ipcMain.handle('refresh', () => controller.refresh());
  ipcMain.handle('setCheckMinutes', (_, minutes) => controller.setCheckMinutes(minutes));
  ipcMain.handle('signOut', () => controller.signOut());

  createWindow();
  controller.resume();
}

// Two copies would fight over the same Steam account.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(start);
  app.on('window-all-closed', () => app.quit());

  // Give Steam a moment to hear that the games have stopped.
  let closing = false;
  app.on('will-quit', (event) => {
    if (closing || !controller) return;
    closing = true;
    event.preventDefault();
    controller.close();
    setTimeout(() => app.quit(), 1000);
  });
}
