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
 engine.selectGame(game);engine.confirmGameSelection();if(game==='map_view'&&count===10)engine.state.gameRoundIndex=6;engine.startAfterTutorial();advance(3000);publish();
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
  assert.equal(q.layout.length,count===10?9:7);
  for(const id of count===10?['P1','P2','P3','P10','P8','P9']:['P8','P9']){
    const seat=page.locator('[data-zone-id="'+id+'"]');
    await click(seat.locator('.maze-select-cell[data-cell="'+q.correct.cell+'"]'));
    await click(seat.locator('[data-heading="'+q.correct.heading+'"]'));
    assert.deepEqual(r.players[id].selection,{cell:q.correct.cell,heading:q.correct.heading},id);
    if(count===10&&['P1','P2','P3','P10'].includes(id)){
      await click(seat.locator('.maze-personal-view'));assert.equal(r.players[id].doneAtMs,null,'picture cannot confirm '+id);
      // Long wall faces rotate -90° on the venue canvas: local height increases along screen X.
      const box=await seat.locator('.maze-locate-confirm').boundingBox(),frac=['P1','P3'].includes(id)?.2:.8,n=requests;
      await page.mouse.click(box.x+frac*box.width,box.y+box.height/2);await wait(()=>requests>=n+2);
    }else await click(seat.locator('.maze-locate-confirm'));
    assert.notEqual(r.players[id].doneAtMs,null,id);
  }
 }else if(game==='memory_poker'){
  const preview=rules.games[game].communityRevealSeconds;
  if(preview){await wall.locator('.poker-preview-message').waitFor();assert.equal(await page.locator('.personal-community .community-slot svg').count(),3*count);}
  advance(preview*1000+1);publish();
  await wall.locator('.poker-memorizing').waitFor();
  for(const id of engine.state.participantIds){
    const seat=page.locator('[data-zone-id="'+id+'"]');assert.equal(await seat.locator('.poker-memorizing .poker-slot svg').count(),16,'memorize '+id);
  }
  advance(rules.games[game].memorySeconds*1000);publish();
  await wall.locator('.poker-confirm').waitFor();
  for(const [i,id] of engine.state.participantIds.entries()){
    const seat=page.locator('[data-zone-id="'+id+'"]'),cards=seat.locator('.poker-slot'),confirm=seat.locator('.poker-confirm');
    assert.equal(await seat.locator('.personal-community .community-slot svg').count(),3,'select '+id);
    const first=i%5,second=15-first;await click(cards.nth(first));
    await wait(async()=>await confirm.getAttribute('data-ready')==='false');
    if(count===9&&id==='P2')continue; // One unfinished hand; ten-player run completes all hands, including ties.
    await click(cards.nth(second));await wait(async()=>await confirm.getAttribute('data-ready')==='true');
    assert.deepEqual(r.players[id].selected,[first,second],id);await click(confirm);assert.ok(r.players[id].locked,'confirm '+id);
  }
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
  const tapEdge=async()=>{const n=requests;await page.mouse.click(point.x,point.y);await wait(()=>requests>=n+2);};
  const tapControl=async(selector)=>{
    const loc=wall.locator(selector);await loc.waitFor({state:'visible'});
    const xy=await loc.evaluate(n=>{const b=n.getBoundingClientRect();return {x:(b.left+b.right)/2,y:(b.top+b.bottom)/2};});
    const n=requests;await page.mouse.click(xy.x,xy.y);await wait(()=>requests>=n+2);
  };
  const marked=()=>readPlayer().edges.findIndex(v=>v===2);
  await tapEdge();const target=marked();assert.ok(target>=0,'edge receives cross mark');
  await tapControl('.slither-rule-note');assert.equal(readPlayer().edges[target],2,'instruction is not a tool');
  await tapControl('.slither-undo[aria-disabled="false"]');assert.equal(readPlayer().edges[target],0,'undo');
  await tapEdge();await tapControl('.slither-clear');assert.ok(readPlayer().edges.every(v=>!v),'clear');
  await tapControl('.slither-undo[aria-disabled="false"]');assert.equal(readPlayer().edges[target],2,'undo restores cleared board');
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
 if(game==='memory_poker'){
   const result=createStageSnapshot(engine,engine.rules,zones),rows=result.results[0].rows.slice().sort((a,b)=>(a.rank??Infinity)-(b.rank??Infinity));
   assert.equal(result.questionPanels.length,0);assert.equal(await page.locator('.personal-poker-table').count(),count);
   for(const id of engine.state.participantIds){
     const seat=page.locator('[data-zone-id="'+id+'"]'),mine=rows.find(r=>r.zoneId===id);
     assert.equal(await seat.locator('.personal-poker-hand .round-completion-label').textContent(),mine.pokerHand?.name??'未選滿牌');
     assert.equal(await seat.locator('.personal-poker-hand svg').count(),mine.pokerHand?5:0);
     assert.equal(await seat.locator('.zone-result-heading').textContent(),mine.rank?'本輪第 '+mine.rank+' 名':'本輪未排名');
     assert.equal(await seat.locator('.zone-result-detail').textContent(),'本輪獲得 '+mine.score+' 分');
     const list=await seat.locator('.personal-poker-row').evaluateAll(nodes=>nodes.map(n=>[n.dataset.player,n.querySelector('.poker-type').textContent,n.querySelectorAll('.hand-card').length,n.classList.contains('own-hand')]));
     assert.deepEqual(list,rows.map(r=>[r.zoneId,r.pokerHand?.name??'未選滿',r.pokerHand?5:0,r.zoneId===id]),id+' sees the entire table');
   }
 }
 engine.returnToLobby();publish();await page.locator('.shared-game-tile').first().waitFor();
 console.log(count+' seats '+game+' OK');
}
engine.state.participants.P1.totalPoints=20;engine.endSession();publish();await page.locator('.final-results-wall').first().waitFor();assert.equal(await page.locator('.final-results-wall .final-wall-content > *').count(),count);
assert.equal(errors.length,0,errors.join('\n'));
const sizes=await page.locator('.final-player-zone').evaluateAll(ns=>ns.map(n=>[n.offsetWidth,n.offsetHeight]));
assert.ok(sizes.every(s=>s[0]===396&&s[1]===292),JSON.stringify(sizes));
console.log('Final walls equal size OK');
}finally{await browser.close();client?.end();server.closeAllConnections();server.close();}
