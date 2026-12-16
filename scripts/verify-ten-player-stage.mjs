import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {GameEngine} from '../src/game-engine.mjs';
import {createStageSnapshot} from '../src/stage-view.mjs';
import {handleMouseInput} from '../src/mouse-input.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const rules=json('config/game-rules.v1.json'), zones={...json('config/player-zones.704.json'),profilePlan:json('config/player-layouts.704.json')};
const engine=new GameEngine({rules,zones,seedFactory:()=>97});engine.setInputStatus(true,'fixture');engine.startSession({initialPlayerCount:Number(process.env.SEATS||10)});
let client,requests=0,trace=[];
let simTime=engine.clock();engine.clock=()=>simTime;
function advance(ms){for(let d=0;d<ms;d+=1000){const step=Math.min(1000,ms-d);simTime+=step;engine.tick(step);}}
function publish(){if(client)client.write('id: test\ndata: '+JSON.stringify(createStageSnapshot(engine,engine.rules,zones))+'\n\n');}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/api/events'){res.writeHead(200,{'Content-Type':'text/event-stream'});client=res;publish();return;}
 if(url.pathname==='/api/state'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(createStageSnapshot(engine,engine.rules,zones)));return;}
 if(url.pathname==='/api/mouse-input'){let body='';for await(const chunk of req)body+=chunk;const payload=JSON.parse(body);const cad=engine.touchCadPoint(payload.px);handleMouseInput(engine,payload,'test');requests++;const rr=engine.state.currentRound;trace.push({req:requests,cad,xy:payload.px,p:payload.phase,pr:payload.phaseRevision,er:engine.phaseRevision,selected:rr?.players.P8?.selected,done:rr?.players.P8?.doneAtMs});trace=trace.slice(-8);publish();}
 if(url.pathname.startsWith('/api/')){res.writeHead(200,{'Content-Type':'application/json'});res.end('{}');return;}
 const file=path.join('public',url.pathname==='/'?'stage.html':decodeURIComponent(url.pathname).slice(1));
 if(!fs.existsSync(file)){res.writeHead(404);res.end();return;}
 const mime={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.wav':'audio/wav'};
 res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
import {answerAt,SHUFFLE_AT,SHOW_MS,slotPoint} from '../public/cup-layout.mjs';
advance(5000);
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
const page=await browser.newPage({viewport:{width:1344,height:1920}}),errors=[];
page.on('pageerror',e=>errors.push(String(e)));
page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))errors.push(m.text());});

await page.goto('http://127.0.0.1:'+server.address().port+'/?audio=off');page.setDefaultTimeout(6000);

const count=engine.state.participantIds.length,player='P'+count;
const wall=page.locator('[data-zone-id="'+player+'"]'), readPlayer=()=>engine.state.currentRound.players[player];
const click=async loc=>{await loc.first().waitFor();const n=requests;await loc.first().click({force:true});await wait(()=>requests>=n+2);};
async function wait(fn){for(let i=0;i<100;i++){if(await fn())return;await new Promise(r=>setTimeout(r,50));}throw Error('condition not reached '+JSON.stringify({trace,errors}));}
await page.locator('.shared-game-tile').first().waitFor();
for(const game of Object.keys(rules.games)){
 engine.selectGame(game);engine.confirmGameSelection();engine.startAfterTutorial();advance(3000);publish();
 await wall.locator('.player-game-title').waitFor();
 const r=engine.state.currentRound,q=r.question;
 assert.equal(await page.locator('.zone[data-zone-id]').count(),count);
 if(game==='zero_sum_grid'){
  assert.equal(await page.locator('.zone .sum-grid-target').count(),count);
  await click(wall.locator('.number-pad .key').filter({hasText:/^3$/}));assert.equal(readPlayer().entry,'3');
 }else if(game==='cube_count'||game==='solid_puzzle'){
  await click(wall.locator('.model-auto-rotate'));assert.ok(readPlayer().autoRotation?.startedAtMs!=null);
  if(game==='cube_count'){await click(wall.locator('.number-pad .key').filter({hasText:/^0$/}));assert.equal(readPlayer().entry,'0');}
 }else if(game==='minesweeper'){
  await click(wall.locator('.mode-flag'));await click(wall.locator('.mine-board .answer-cell').last());assert.ok(readPlayer().flags.includes(q.cols*q.rows-1));
 }else if(game==='map_view'){
  await click(wall.locator('.maze-select-cell[data-cell="'+q.correct.cell+'"]'));
  await click(wall.locator('[data-heading="'+q.correct.heading+'"]'));
  assert.deepEqual(readPlayer().selection,{cell:q.correct.cell,heading:q.correct.heading});
  await click(wall.locator('.maze-locate-confirm'));assert.notEqual(readPlayer().doneAtMs,null);
 }else if(game==='memory_poker'){
  advance((rules.games[game].memorySeconds+rules.games[game].communityRevealSeconds)*1000+100);publish();
  await click(wall.locator('.poker-grid').locator(':scope > *').last());assert.ok(readPlayer().selected.includes(15));
  }else if(game==='memory_sequence'){
  advance(q.memorySeconds*1000+40);publish();const i=readPlayer().values.indexOf(1);await click(wall.locator('.sequence-grid .answer-cell').nth(i));assert.equal(readPlayer().progress,1);
 }else if(game==='slitherlink'){
  await click(wall.locator('[data-mode="cross"]'));assert.equal(readPlayer().mode,'cross');
  // The mode update replaces the previous board. Measure the two painted endpoints on the live wall.
  await wall.locator('[data-mode="cross"][aria-pressed="true"]').waitFor();
  const point=await page.evaluate(id=>{
    const seat=document.querySelector('[data-zone-id="'+id+'"]');
    const dots=[...seat.querySelectorAll('.slither-svg circle')].slice(-2).map(el=>el.getBoundingClientRect());
    const x=dots.reduce((s,b)=>s+b.left+b.width/2,0)/2,y=dots.reduce((s,b)=>s+b.top+b.height/2,0)/2;
    if(!dots.every(b=>b.width>0)||document.elementFromPoint(x,y)?.closest('.zone')!==seat)throw Error('edge midpoint outside live player wall');
    return {x,y};
  },player);
  const n=requests;await page.mouse.click(point.x,point.y);await wait(()=>requests>=n+2);assert.equal(readPlayer().edges[29],2,JSON.stringify({point,trace,changed:readPlayer().edges.flatMap((v,i)=>v?[i]:[])}));
 }else if(game==='cup_shuffle'){
   advance(answerAt(q));publish();await wall.locator('.cup-confirm').waitFor();
   for (const id of engine.state.participantIds) {
     const seat=page.locator('[data-zone-id="'+id+'"]'),p=r.players[id];
     await click(seat.locator('.cup-hit').nth(q.solution[0]));
     assert.ok(p.selected.includes(q.solution[0]),'cup selection at '+id);
     await click(seat.locator('.cup-confirm rect'));
     assert.notEqual(p.doneAtMs,null,'upper confirm at '+id);
   }
 }
 if(errors.length)throw Error(errors.join('; '));
 engine.finishRound('deadline');publish();
 await wall.locator('.zone-result-heading').waitFor();
 if(game==='zero_sum_grid')assert.equal(await wall.locator('.sum-grid-match').count(),q.answers.length);
 if(game==='memory_poker'){assert.equal(await page.locator('.door-poker-summary .poker-standing').count(),count);const outside=await page.locator('.door-poker-summary .poker-standing').evaluateAll(ns=>ns.filter(n=>{const p=n.closest('.zone').getBoundingClientRect(),c=n.getBoundingClientRect();return c.left<p.left-1||c.right>p.right+1||c.top<p.top-1||c.bottom>p.bottom+1;}).length);assert.equal(outside,0);}
 engine.returnToLobby();publish();await page.locator('.shared-game-tile').first().waitFor();
 console.log(count+' seats '+game+' OK');
}
engine.state.participants.P1.totalHalfPoints=20;engine.endSession();publish();await page.locator('.final-results-wall').first().waitFor();assert.equal(await page.locator('.final-results-wall .final-wall-content > *').count(),count);
assert.equal(errors.length,0,errors.join('\n'));
const sizes=await page.locator('.final-player-zone').evaluateAll(ns=>ns.map(n=>[n.offsetWidth,n.offsetHeight]));
assert.ok(sizes.every(s=>s[0]===396&&s[1]===292),JSON.stringify(sizes));
console.log('Final walls equal size OK');
}finally{await browser.close();client?.end();server.closeAllConnections();server.close();}
