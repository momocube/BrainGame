import { app, dialog, Menu, nativeImage, shell, Tray } from 'electron';
import path from 'node:path';
import { openWebTabs, webPages } from '../web-browser.mjs';

// Keep the browser game's records and single-instance lock separate from the venue app.
app.setPath('userData', path.join(app.getPath('appData'), '704-BrainGame-Web'));
let tray, pages, runtime;
async function showPages() {
  if (!pages) return;
  try { await openWebTabs(pages, url => shell.openExternal(url)); }
  catch (error) { dialog.showErrorBox('請手動開啟兩個遊戲分頁', pages.join('\n') + '\n' + error.message); }
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', showPages);
  app.on('before-quit', event => {
    if (!runtime) return;
    event.preventDefault();
    const closing = runtime;
    runtime = null;
    closing.closeGameServer().finally(() => app.exit());
  });
  app.whenReady().then(async () => {
    process.env.GAME_HOST = '127.0.0.1';
    process.env.GAME_PORT = '0';
    process.env.GAME_MODE = 'web-tabs';
    process.env.GAME_DATA_DIR = path.join(app.getPath('userData'), 'data');
    runtime = await import('../server.mjs');
    pages = webPages((await runtime.serverReady).port);
    const icon = nativeImage.createFromPath(path.join(app.getAppPath(), 'public/icons/logo-704.png')).resize({ width: 32, height: 32 });
    tray = new Tray(icon);
    tray.setToolTip('704 腦力競賽｜網頁版');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '開啟控制台', click: () => shell.openExternal(pages[0]) },
      { label: '開啟遊戲畫面', click: () => shell.openExternal(pages[1]) },
      { type: 'separator' },
      { label: '結束網頁版服務', click: () => app.quit() }
    ]));
    await showPages();
  }).catch(error => { dialog.showErrorBox('網頁版無法啟動', error.message); app.quit(); });
}
