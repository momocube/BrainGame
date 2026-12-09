import path from 'node:path';
import { openWebTabs, webPages } from './web-browser.mjs';

process.env.GAME_HOST = '127.0.0.1';
process.env.GAME_MODE = 'web-tabs';
process.env.GAME_PORT ??= '7041';
process.env.GAME_DATA_DIR ??= path.resolve('data/web');
const { serverReady, closeGameServer } = await import('./server.mjs');
const { port } = await serverReady;
const pages = webPages(port);
console.log('控制台：' + pages[0] + '\n遊戲：' + pages[1] + '\n按 Ctrl+C 關閉網頁版服務。');
if (!process.argv.includes('--no-open')) {
  await openWebTabs(pages).catch(error => console.warn('請手動開啟以上兩個分頁：', error.message));
}
process.once('SIGINT', () => closeGameServer());
process.once('SIGTERM', () => closeGameServer());
