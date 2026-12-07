import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {GameEngine} from '../src/game-engine.mjs';
import {createStageSnapshot} from '../src/stage-view.mjs';
const config=n=>JSON.parse(fs.readFileSync('config/'+n,'utf8')),rules=config('game-rules.v1.json'),zones={...config('player-zones.704.json'),profilePlan:config('player-layouts.704.json')};
// Run from the repository root. Measures synchronous rendering + layout separately from frame intervals.
const engine=new GameEngine({rules,zones,seedFactory:()=>704});
engine.startSession({initialPlayerCount:8});engine.selectGame('map_view');engine.confirmGameSelection();engine.startAfterTutorial();engine.tick(3000);
const snap=()=>createStageSnapshot(engine,rules,zones), examples={initial:snap(), steps:[]};
const take=kind=>examples.steps.push({kind,data:snap()});
const cell=engine.state.currentRound.question.correct.cell;
for(const id of engine.state.participantIds)engine.act(id,{type:'select_position',cell});
examples.initial=snap();
const heading=(id,value)=>{
  engine.act(id,{type:'select_heading',heading:value});
  if(engine.currentPlayer(id).selection?.heading!==value) throw Error('Input fixture did not select '+value+' for '+id);
};
for(let i=0;i<8;i++){engine.tick(200);take('clock');}
for(let i=0;i<24;i++){
  heading('P'+(1+i%8),['north','east','south'][Math.floor(i/8)]);
  engine.tick(200);take('single');
}
for(let i=0;i<8;i++){
  for(const id of [1+i%4,5+i%4])heading('P'+id,i<4?'west':'north');
  engine.tick(200);take('pair');
}
engine.finishRound('deadline');take('results');engine.tick(5000);take('countdown');engine.tick(3000);take('newRound');
const root = path.resolve('public'), tmpDir = path.resolve('tmp');
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
if (!fs.existsSync(chrome)) throw Error('Set CHROME_PATH to your Chrome executable.');
fs.mkdirSync(tmpDir, { recursive: true });
const profile = fs.mkdtempSync(path.join(tmpDir, 'perf-stage-chrome-'));
const server=http.createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname==='/fixtures'){res.setHeader('content-type','application/json');return res.end(JSON.stringify(examples));}
  if(pathname.startsWith('/api/'))return res.end('null');
  const p=path.resolve(root,'.'+(pathname==='/'?'/stage.html':pathname));
  if(!p.startsWith(root+path.sep)||!fs.existsSync(p))return res.writeHead(404).end();
  res.setHeader('content-type',({'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.svg':'image/svg+xml'})[path.extname(p)]??'application/octet-stream');
  if(pathname==='/stage.js')return res.end(fs.readFileSync(p,'utf8')+'\nwindow.renderSample=renderNow;');
  fs.createReadStream(p).pipe(res);
});server.listen(0,'127.0.0.1');await once(server,'listening');
const child=spawn(chrome,['--headless','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let sock;
try{
 for(let i=0;!fs.existsSync(path.join(profile,'DevToolsActivePort'))&&i<120;i++)await sleep(100);
 const port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];
 const targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();sock=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await once(sock,'open');
 let seq=0;const pending=new Map();sock.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}};
 const cmd=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});sock.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await cmd('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 await cmd('Emulation.setDeviceMetricsOverride',{width:1344,height:1920,deviceScaleFactor:2,mobile:false});
 await cmd('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/?audio=off'});
 for(let i=0;i<80&&!await evaluate('!!window.renderSample');i++)await sleep(100);
 await evaluate("fetch('/fixtures').then(r=>r.json()).then(x=>{window.samples=x})");
 const metrics=await evaluate(`(async()=>{
    renderSample(samples.initial); await document.fonts.ready;
    await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));await new Promise(r=>setTimeout(r,400));
    const zones=document.querySelector('#zones'), rotor=document.querySelector('.roster-orbit'), spin=rotor.getAnimations()[0];
    const frames=[],groups={};let last,frame;
    function sample(ts){if(last!=null)frames.push(ts-last);last=ts;frame=requestAnimationFrame(sample);}frame=requestAnimationFrame(sample);
    for(const {kind,data} of samples.steps){
      await new Promise(r=>setTimeout(r,200));
      const walls=[...zones.querySelectorAll('.zone[data-zone-id]')];
      const start=performance.now();
      renderSample(data);zones.lastElementChild.getBoundingClientRect();
      const duration=performance.now()-start;
      (groups[kind]??=[]).push({duration,rebuilt:walls.filter(w=>!w.isConnected).length});
    }
    await new Promise(r=>setTimeout(r,200));cancelAnimationFrame(frame);
    const stat=(xs,p)=>Math.round(xs.slice().sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1]*100)/100;
    for(const [k,rows] of Object.entries(groups)){
      const times=rows.map(r=>r.duration);
      groups[k]={updates:rows.length,rebuilt:rows.reduce((s,r)=>s+r.rebuilt,0),medianMs:stat(times,.5),p95Ms:stat(times,.95),maxMs:stat(times,1)};
    }
    return {groups,rafP95Ms:stat(frames,.95),rafOver25ms:frames.filter(t=>t>25).length,frames:frames.length,sameSpin:rotor.getAnimations()[0]===spin};
  })()`);
 console.log(JSON.stringify(metrics,null,2));
} finally {
  sock?.close();
  server.closeAllConnections();
  server.close();
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  }
  // Remove only the dedicated profile this run created; never touch a personal Chrome profile.
  if (path.dirname(profile) === tmpDir && path.basename(profile).startsWith('perf-stage-chrome-')) {
    await fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
      .catch(err => console.error('Temporary profile retained:', profile, err.code));
  }
}
