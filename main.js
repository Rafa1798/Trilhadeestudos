'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { createStore, findLegacy } = require('./electron/store');
const { createCrew } = require('./electron/crew');

// Mantém a pasta de dados antiga mesmo com o nome novo do app (não perde nada do que já foi salvo)
app.setPath('userData', path.join(app.getPath('appData'), 'Diario de Bordo'));

if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null, store = null;
const crew = createCrew();

function initStore() {
  store = createStore(app.getPath('userData'));
  if (!fs.existsSync(store.file)) {
    // Primeira execução: traz os dados do app antigo (cópia, o original não é tocado).
    const legacy = findLegacy(app.getPath('appData'), store.dir);
    if (legacy) { try { store.save(legacy.data); console.log('Dados antigos importados de', legacy.path, '(' + legacy.n + ' sessões)'); } catch (e) { console.error(e); } }
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1100, minHeight: 700, backgroundColor: '#080C18', title: 'Trilha', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  // Protege contra fechar com o cronômetro rodando (o app expõe window.__timerRunning).
  let confirmed = false;
  win.on('close', async (e) => {
    if (confirmed) return;
    let running = false;
    try { running = await win.webContents.executeJavaScript('!!window.__timerRunning'); } catch (err) { /* ignora */ }
    if (!running) return;
    e.preventDefault();
    const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Continuar estudando', 'Fechar e descartar'], defaultId: 0, cancelId: 0,
      title: 'Cronômetro em andamento', message: 'Há um cronômetro em andamento.', detail: 'Se fechar agora, o tempo da sessão atual será perdido. Finalize a sessão antes para salvar.' });
    if (r.response === 1) { confirmed = true; win.close(); }
  });
  win.on('closed', () => { win = null; });
}

// ── Atualização automática (GitHub Releases) ──
let upd = null;
const sendUpd = (d) => { if (win && !win.isDestroyed()) win.webContents.send('update:status', d); };
function setupUpdater() {
  if (!app.isPackaged) return;
  try {
    const { autoUpdater } = require('electron-updater');
    upd = autoUpdater;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('update-available', i => sendUpd({ state: 'available', version: i.version }));
    autoUpdater.on('download-progress', p => sendUpd({ state: 'downloading', percent: Math.round(p.percent || 0) }));
    autoUpdater.on('update-downloaded', i => sendUpd({ state: 'ready', version: i.version }));
    autoUpdater.on('update-not-available', () => sendUpd({ state: 'none' }));
    autoUpdater.on('error', () => sendUpd({ state: 'error' }));
    const check = () => autoUpdater.checkForUpdates().catch(() => {});
    setTimeout(check, 4000);
    setInterval(check, 4 * 3600 * 1000);
  } catch (e) {}
}
ipcMain.handle('update:install', () => { if (upd) upd.quitAndInstall(); });
ipcMain.handle('update:check', () => { if (upd) return upd.checkForUpdates().then(() => true).catch(() => false); return false; });

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  initStore();
  createWindow();
  setupUpdater();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => { crew.stop().finally(() => app.quit()); });

// ── dados ──
ipcMain.handle('data:load', () => store.load());
ipcMain.handle('data:save', (_e, data) => { store.save(data); return true; });
ipcMain.handle('data:path', () => store.file);
ipcMain.handle('data:open-folder', () => shell.openPath(store.dir));
ipcMain.handle('data:export', async (_e, data) => {
  const r = await dialog.showSaveDialog(win, { title: 'Exportar backup', defaultPath: 'trilha-backup-' + new Date().toISOString().slice(0, 10) + '.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return { ok: false };
  fs.writeFileSync(r.filePath, JSON.stringify(data, null, 2), 'utf8');
  return { ok: true, path: r.filePath };
});
ipcMain.handle('data:import', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Importar backup', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const f = r.filePaths[0];
  if (fs.statSync(f).size > 60 * 1024 * 1024) throw new Error('arquivo grande demais');
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  return d && typeof d === 'object' ? d : null;
});

// ── tripulação (Radmin) ──
ipcMain.handle('crew:start', (_e, o) => crew.start({ port: o && o.port, token: o && o.token }));
ipcMain.handle('crew:stop', () => crew.stop());
ipcMain.handle('crew:request', (_e, cfg, p, body) => crew.request(cfg, p, body));
