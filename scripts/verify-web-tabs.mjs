// Windows browser smoke test. Uses an isolated Chrome profile and game data.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { webPages } from '../src/web-browser.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), '704-web-test-'));
const profile = path.join(tmp, 'browser');
process.env.GAME_MODE = 'web-tabs';
process.env.GAME_HOST = '127.0.0.1';
process.env.GAME_PORT = '0';
process.env.GAME_DATA_DIR = path.join(tmp, 'game');
const server = await import('../src/server.mjs');
const urls = webPages((await server.serverReady).port);
const state = () => fetch(urls[0] + 'api/state').then(r => r.json());
async function until(label, check) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) { const value = await check(); if (value) return value; await sleep(150); }
  throw Error(label);
}
const sockets = [];
async function connect(url) {
  const ws = new WebSocket(url); sockets.push(ws);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  let seq = 0; const pending = new Map();
  ws.onmessage = ({data}) => {
    const m = JSON.parse(data), callback = pending.get(m.id); if (!callback) return;
    pending.delete(m.id); m.error ? callback.reject(Error(m.error.message)) : callback.resolve(m.result);
  };
  return (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq; pending.set(id, {resolve,reject}); ws.send(JSON.stringify({id,method,params}));
  });
}
const evalJS = async (cdp, expression) => {
  const r = await cdp('Runtime.evaluate', {expression, returnByValue: true});
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description);
  return r.result.value;
};
async function click(cdp, selector, hold = 0) {
  const mouse = await until(selector, () => evalJS(cdp, '(() => { const el=document.querySelector(' + JSON.stringify(selector) + '); if(!el || el.disabled) return null; const r=el.getBoundingClientRect();return r.width && {x:r.left+r.width/2,y:r.top+r.height/2}; })()'));
  await cdp('Input.dispatchMouseEvent', {type:'mousePressed', button:'left', buttons:1, clickCount:1, ...mouse});
  if (hold) await sleep(hold);
  await cdp('Input.dispatchMouseEvent', {type:'mouseReleased', button:'left', clickCount:1, ...mouse});
}
let browser, chrome;
try {
  chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ['--user-data-dir=' + profile, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-search-engine-choice-screen', '--mute-audio', '--new-window', ...urls], {stdio:'ignore'});
  const active = path.join(profile, 'DevToolsActivePort');
  const [port, socket] = (await until('Chrome debugging endpoint', () => fs.existsSync(active) && fs.readFileSync(active, 'utf8').trim())).split(/\r?\n/);
  browser = await connect('ws://127.0.0.1:' + port + socket);
  const pages = () => fetch('http://127.0.0.1:' + port + '/json/list').then(r=>r.json());
  const [staff, stage] = await until('both pages', async () => {
    const list = await pages(), pair = urls.map(url => list.find(t => t.url === url));
    return pair.every(Boolean) && pair;
  });
  const bounds = await Promise.all([staff, stage].map(t=>browser('Browser.getWindowForTarget',{targetId:t.id})));
  assert.equal(bounds[0].windowId, bounds[1].windowId); assert.notEqual(bounds[0].bounds.windowState,'fullscreen');
  const control = await connect(staff.webSocketDebuggerUrl), game = await connect(stage.webSocketDebuggerUrl);
  await control('Page.bringToFront');
  await until('game initialized in background', async () => (await state()).output.stageReady);
  assert.equal(await evalJS(game, 'document.visibilityState'), 'hidden');
  await sleep(5000);
  assert.equal((await state()).output.stageReady, true);
  await evalJS(control, "document.querySelector('#opening-mode').value='skip'");
  await click(control, '#start-session');
  await until('session started', async () => (await state()).phase === 'lobby');
  await sleep(5200);
  assert.equal((await state()).phase,'lobby');
  await game('Page.bringToFront');
  await click(game, '[data-game-id="minesweeper"].shared-game-tile');
  await click(game, '.shared-preview-wall-confirm');
  await click(game, '.shared-tutorial-complete', 1400);
  await until('playing', async () => (await state()).phase === 'playing');
  await click(game, '.mine-board .answer-cell');
  await until('real mouse revealed the board', () => evalJS(game, 'document.querySelectorAll(".mine-board .open").length > 0'));
  await browser('Target.closeTarget', {targetId:stage.id});
  await until('closed game pauses session', async () => (await state()).phase === 'paused');
  await control('Page.bringToFront');
  await click(control, '#open-stage');
  await until('replacement ready', async () => (await state()).output.stageReady);
  await control('Page.bringToFront');
  await click(control, '#resume-session');
  await until('session resumed', async () => (await state()).phase === 'playing');
  console.log('PASS: two tabs in one non-fullscreen window, hidden-tab start, game selection, tutorial hold, mouse answer, close/pause, reopen/resume.');
} finally {
  if (browser) await browser('Browser.close').catch(()=>{});
  else chrome?.kill();
  for (const ws of sockets) ws.close();
  await server.closeGameServer();
  await sleep(600);
  try { fs.rmSync(tmp, {recursive:true,force:true,maxRetries:5,retryDelay:200}); } catch { console.warn('測試暫存目錄：', tmp); }
}
