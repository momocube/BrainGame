// Windows browser smoke test. Uses an isolated Chrome profile and game data.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';


const tmp = fs.mkdtempSync(path.join(os.tmpdir(), '704-web-test-'));
const profile = path.join(tmp, 'browser');
const base=process.argv[2]||'http://127.0.0.1:18174/';
const urls=['public/staff.html','public/stage.html'].map(p=>new URL(p,base).href);
let state;
async function until(label, check) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) { const value = await check(); if (value) { console.log('OK',label); return value; } await sleep(150); }
  throw Error(label);
}
const sockets = [];
let debugStage;
async function connect(url) {
  const ws = new WebSocket(url); sockets.push(ws);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  let seq = 0; const pending = new Map();
  ws.onclose=()=>{for(const cb of pending.values())cb.reject(Error('Chrome debugging session closed'));pending.clear();};
  ws.onmessage = ({data}) => {
    const m = JSON.parse(data), callback = pending.get(m.id); if (!callback) return;
    pending.delete(m.id); m.error ? callback.reject(Error(m.error.message)) : callback.resolve(m.result);
  };
  return (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq; pending.set(id, {resolve,reject}); ws.send(JSON.stringify({id,method,params}));
  });
}
const evalJS = async (cdp, expression) => {
  const r = await cdp('Runtime.evaluate', {expression, returnByValue: true, awaitPromise:true});
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description);
  return r.result.value;
};
async function click(cdp, selector, hold = 0) {
  const mouse = await until(selector, () => evalJS(cdp, '(() => { const el=document.querySelector(' + JSON.stringify(selector) + '); if(!el || el.disabled) return null; el.scrollIntoView({block:"nearest",inline:"nearest"}); const r=el.getBoundingClientRect();return r.width && {x:r.left+r.width/2,y:r.top+r.height/2}; })()'));
  await cdp('Input.dispatchMouseEvent', {type:'mousePressed', button:'left', buttons:1, clickCount:1, ...mouse});
  if (hold) await sleep(hold);
  await cdp('Input.dispatchMouseEvent', {type:'mouseReleased', button:'left', clickCount:1, ...mouse});
}
let browser, chrome;
try {
  chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ['--headless=new','--window-size=1440,1000','--disable-gpu','--disable-background-timer-throttling','--user-data-dir=' + profile, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-search-engine-choice-screen', '--mute-audio', '--new-window', base], {stdio:['ignore','ignore','pipe']});
  chrome.stderr.on('data',chunk=>{if(/FATAL|out of memory|CHECK failed/i.test(chunk))console.error(String(chunk));});
  chrome.on('exit',(code,signal)=>console.log('Chrome exit',code,signal));
  const active = path.join(profile, 'DevToolsActivePort');
  const [port, socket] = (await until('Chrome debugging endpoint', () => fs.existsSync(active) && fs.readFileSync(active, 'utf8').trim())).split(/\r?\n/);
  browser = await connect('ws://127.0.0.1:' + port + socket);
  const pages = () => fetch('http://127.0.0.1:' + port + '/json/list').then(r=>r.json());
  const landing=await until('landing',async()=>(await pages()).find(t=>t.url===base));
  const initial=await connect(landing.webSocketDebuggerUrl);
  await initial('Page.bringToFront');
  await until('landing button ready',()=>evalJS(initial,"Boolean(document.querySelector('#play:not(:disabled)'))"));
  await click(initial,'#play');
  await sleep(250);
  const [staff, stage] = await until('both pages', async () => {
    const list = await pages(), pair = urls.map(url => list.find(t => t.url === url));
    return pair.every(Boolean) && pair;
  });
  const bounds = await Promise.all([staff, stage].map(t=>browser('Browser.getWindowForTarget',{targetId:t.id})));
  assert.equal(bounds[0].windowId, bounds[1].windowId); assert.notEqual(bounds[0].bounds.windowState,'fullscreen');
  const control = await connect(staff.webSocketDebuggerUrl), game = await connect(stage.webSocketDebuggerUrl);
  state=()=>evalJS(control,"import('../online/client.mjs').then(m=>m.localFetch('/api/state')).then(r=>r.json()).then(s=>({phase:s.phase,output:s.output,selectedGame:s.selectedGame}))");
  debugStage=game;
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
  const menu = await evalJS(game, `({zones:Array.from(document.querySelectorAll('[data-menu-zone-id]')).map(e=>({id:e.dataset.menuZoneId,tiles:e.querySelectorAll('.shared-game-tile').length})),tiles:Array.from(document.querySelectorAll('.shared-game-tile')).map(e=>({id:e.dataset.gameId,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}))})`);
  assert.equal(menu.zones.length,9);
  assert.equal(menu.tiles.length,10);
  assert.deepEqual(menu.tiles.map(item => item.id).sort(), ['cup_shuffle','cube_count','map_view','memory_poker','memory_sequence','minesweeper','random','slitherlink','solid_puzzle','zero_sum_grid'].sort());
  assert.ok(menu.tiles.every(item => item.width > 0 && item.height > 0));
  assert.equal(menu.zones.find(item => item.id === 'random-menu')?.tiles, 2);
  for(const id of ['slitherlink','cup_shuffle']){
    await click(game, '[data-game-id="'+id+'"]');
    await until('selected '+id,async()=>(await state()).selectedGame===id);
    await click(game,'.shared-preview-wall-cancel');
    await until('cancelled '+id,async()=>(await state()).phase==='lobby');
    await until('preview removed',()=>evalJS(game,"!document.querySelector('.shared-preview-wall-cancel')"));
    await sleep(900);
  }
  await click(game, '[data-game-id="minesweeper"].shared-game-tile');
  await click(game, '.shared-preview-wall-confirm');
  await click(game, '.shared-tutorial-complete', 1400);
  await until('playing', async () => (await state()).phase === 'playing');
  await click(game, '.mine-board .answer-cell');
  await until('real mouse revealed the board', () => evalJS(game, 'document.querySelectorAll(".mine-board .open").length > 0'));
  const operate = async (action,gameId) => {
    const request={method:'POST',body:JSON.stringify({action,gameId})};
    const r=await evalJS(control,"import('../online/client.mjs').then(m=>m.localFetch('/api/control',"+JSON.stringify(request)+")).then(r=>r.json())"); assert.equal(r.ok,true,r.error);
  };
  for (const id of ['cube_count','solid_puzzle']){
    await operate('return-to-lobby');await operate('select-game',id);await operate('confirm-game-selection');await operate('start-after-tutorial');
    const modelClass=id==='cube_count'?'.cube-player-body':'.solid-player-body';
    await until(id+' ready',()=>evalJS(game,"!!document.querySelector("+JSON.stringify(modelClass+' .model-auto-rotate')+")"));
    const pixels=()=>evalJS(game,"document.querySelector('.spatial-rotation').toDataURL()");
    await click(game,'.model-auto-rotate');
    await until('rotation enabled',()=>evalJS(game,"document.querySelector('.model-auto-rotate')?.getAttribute('aria-pressed')==='true'"));
    const a=await pixels();await sleep(450);assert.notEqual((await pixels())===a,true);
    await click(game,'.model-auto-rotate');
    await until('rotation stopped',()=>evalJS(game,"document.querySelector('.model-auto-rotate')?.getAttribute('aria-pressed')==='false'"));
    const b=await pixels();await sleep(450);assert.equal((await pixels())===b,true);
    console.log('OK',id,'mouse toggle moves then freezes the canvas');
  }
  await browser('Target.closeTarget', {targetId:stage.id});
  await until('closed game pauses session', async () => (await state()).phase === 'paused');
  await control('Page.bringToFront');
  await click(control, '#open-stage');
  await until('replacement ready', async () => (await state()).output.stageReady);
  await control('Page.bringToFront');
  await click(control, '#resume-session');
  await sleep(350); console.log('Resume:', (await state()).phase,await evalJS(control,"document.querySelector('#error:not([hidden])')?.textContent"));
  await until('session resumed', async () => (await state()).phase === 'playing');
  console.log('PASS: two tabs in one non-fullscreen window, hidden-tab start, game selection, tutorial hold, mouse answer, close/pause, reopen/resume.');
} catch(error) { if(debugStage)console.error('Last state',await state().catch(()=>null));console.error(error); throw error; } finally {
  if (browser) await Promise.race([browser('Browser.close').catch(()=>{}),sleep(1200)]);
  else chrome?.kill();
  for (const ws of sockets) ws.close();

  await sleep(600);
  try { fs.rmSync(tmp, {recursive:true,force:true,maxRetries:5,retryDelay:200}); } catch { console.warn('測試暫存目錄：', tmp); }
}
