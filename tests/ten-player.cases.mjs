import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {GameEngine} from '../src/game-engine.mjs';
import {createStageSnapshot} from '../src/stage-view.mjs';
import {stationViewport,stationGameConfig,sumStationLayout} from '../public/station-layout.mjs';
import {createStationCheck} from '../src/station-check.mjs';
import {createSessionArchiveStore,sessionToCsv} from '../src/session-archive.mjs';
import {slitherSample} from '../src/slitherlink-touch.mjs';
import {edgeCount} from '../src/slitherlink.mjs';
import {answerAt,slotPoint,confirmRect} from '../public/cup-layout.mjs';
const json=n=>JSON.parse(fs.readFileSync(new URL('../config/'+n+'.json',import.meta.url),'utf8'));
const rules=json('game-rules.v1'),zones={...json('player-zones.704'),profilePlan:json('player-layouts.704')},venue=json('venue-704');
const advance=(e,ms)=>{while(ms>0){const step=Math.min(1000,ms);e.tick(step);ms-=step;}};
const engine=(n,r=rules)=>{const e=new GameEngine({rules:r,zones,touchProfile:venue,seedFactory:()=>97,clock:()=>100000});e.startSession({initialPlayerCount:n});return e;};
function enter(e,id){e.selectGame(id);e.confirmGameSelection();e.startAfterTutorial();advance(e,3000);assert.equal(e.state.phase,'playing');}
const frame=(e,events)=>e.handleTouchFrame({v:1,venue:'704',events,alive:events.filter(x=>x.phase==='down').map(x=>x.id)});
function tapAll(e,point,ids=e.state.participantIds){
 const events=ids.map(id=>{const z=e.zoneById.get(id),{rect:r,rotationDegrees:a}=z,s=stationViewport(z).scale;
 const p=typeof point==='function'?point(z):point;
 const ow=a%180?r.height:r.width,oh=a%180?r.width:r.height;
 let u=(p.x*s+(ow-640*s)/2)/ow,v=((p.y+stationViewport(z,e.state.currentRound?.gameId).top)*s+(s===1?(oh-640)/2:0))/oh;
 if(a===90)[u,v]=[1-v,u];else if(a===180)[u,v]=[1-u,1-v];else if(a===270)[u,v]=[v,1-u];
 const x=r.x+u*r.width,y=r.y+v*r.height,source=z.sources.find(t=>x>=t.x&&x<t.x+t.width&&y>=t.y&&y<t.y+t.height);assert.ok(source,id);
 return {id,face:source.face,px:[y,3328-x],phase:'down'};});frame(e,events);frame(e,events.map(x=>({...x,phase:'up'})));
}
for(const n of [9,10]){
 test(n+' stations: all nine games play every configured round, return to lobby and keep complete rosters',()=>{
  for(const [id,cfg] of Object.entries(rules.games)){
   const e=engine(n);enter(e,id);
   for(let i=1;i<=cfg.rounds;i++){
    const r=e.state.currentRound,s=createStageSnapshot(e,e.rules,zones);
    assert.equal(r.round,i,id);assert.equal(r.participantIds.length,n);assert.equal(Object.keys(s.playerViews).length,n);assert.equal(s.questionPanels.length,0);
    assert.equal(e.state.phase,'playing',id);advance(e,r.limitMs-r.elapsedMs);
    assert.equal(e.state.phase,'round_results',id);assert.equal(e.state.results[0].rows.length,n);
    while(e.state.phase==='round_results'||e.state.phase==='countdown')e.tick(1000);
   }assert.equal(e.state.phase,'lobby',id);
  }
 });
 test(n+' simultaneous palms select cups and tie across all walls, scores survive resume and CSV',()=>{
  const e=engine(n);enter(e,'cup_shuffle');const q=e.state.currentRound.question;advance(e,answerAt(q));for(const i of q.solution)tapAll(e,z=>slotPoint(q.rows,i,stationGameConfig("cup_shuffle",rules.games.cup_shuffle,z,n).cupExtra));
  tapAll(e,{x:320,y:584});assert.equal(e.state.phase,'playing');tapAll(e,{x:320,y:confirmRect.y+confirmRect.height/2});assert.equal(e.state.phase,'round_results');const rows=e.state.results[0].rows;
  // A simultaneous first-place tie gives every tied player the full first-place score.
  assert.deepEqual(rows.map(x=>[x.rank,x.score]),Array.from({length:n},()=>[1,10]));
  const restored=new GameEngine({rules,zones});restored.restoreSession(structuredClone(e.state));assert.deepEqual(restored.state.results,e.state.results);assert.equal(restored.zones.length,n);
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'704-ten-csv-'));try{const store=createSessionArchiveStore({dataDir:d,zones:[],rules});store.save(e.state);const csv=sessionToCsv(store.get(e.state.sessionId));for(const id of e.state.participantIds)assert.ok(csv.includes(id),id);}finally{fs.rmSync(d,{recursive:true,force:true});}
 });
 test(n+' stations: sensor lattice covers 9×9 maze, 10×10 mines, and every loop edge on every wall',()=>{
  const e=engine(n);enter(e,'slitherlink');
  const loopEdges=edgeCount(e.state.currentRound.question.cols,e.state.currentRound.question.rows);
  // A touch must be interpreted with the active game's viewport, as it is at the venue.
  const mapEngine=engine(n),mineEngine=engine(n);enter(mapEngine,'map_view');enter(mineEngine,'minesweeper');
  const cells=new Map(e.zones.map(z=>[z.id,{map:new Set(),mine:new Set(),edge:new Set(),confirm:new Set()}]));
  for(const [face,f] of venue.faces.entries())for(let i=0;i<f.colCount;i++)for(let j=0;j<f.rowCount;j++){
    const px=[f.originX+Math.round(i*32*f.colCount/(f.colCount-1)),f.originY+Math.round(j*16*f.rowCount/(f.rowCount-1))];
    const p=e.canvasPosition(face,px);if(!cells.has(p?.zoneId))continue;const z=e.zoneById.get(p.zoneId),t=cells.get(z.id);
    for(const [key,id,name,size,active] of [['map','map_view','mazeMapRect',9,mapEngine],['mine','minesweeper','boardRect',10,mineEngine]]){
     const pos=active.canvasPosition(face,px);assert.equal(pos.zoneId,z.id);
     const cfg=stationGameConfig(id,rules.games[id],z,n),r=cfg[name],x=Math.floor((pos.u*640-r.x)*size/r.width),y=Math.floor((pos.v*640-r.y)*size/r.height);
     if(x>=0&&x<size&&y>=0&&y<size)t[key].add(y*size+x);
     if(key==='map'){
       const b=cfg.mazeConfirmRect,u=(pos.u*640-b.x)/b.width,v=(pos.v*640-b.y)/b.height;
       if(u>=0&&u<1&&v>=0&&v<1)t.confirm.add(v<.5?'top':'bottom');
     }
    }
    const cfg=rules.games.slitherlink,b=e.boardTouchPosition({face,px},cfg),k=slitherSample(stationGameConfig('slitherlink',cfg,z,n),rules.common.layout,b).target;if(Number.isInteger(k))t.edge.add(k);
  }
  for(const [id,t] of cells)assert.deepEqual([t.map.size,t.mine.size,t.edge.size,t.confirm.size],[81,100,loopEdges,2],id);
 });
 test(n+' station check: all player-facing corners are distinct, entrance never assigned',()=>{
  const e=engine(n),check=createStationCheck(zones,n);for(const z of e.zones){const hits=new Set();for(const u of [.125,.875])for(const v of [.125,.875]){
   const {x,y,width,height}=z.rect,p={x:x+width*u,y:y+height*v};check.record(p);const hit=check.snapshot().last;assert.equal(hit.id,z.id);hits.add(hit.row+':'+hit.col);
  }assert.equal(hits.size,4);}
  check.record({x:0,y:0});assert.equal(check.snapshot().last.id,null);assert.equal(Object.keys(check.snapshot().hits).length,n);
 });
}
test('eight-player saved sessions retain their capacity; new session can separately use ten',()=>{
 const old=structuredClone(rules);old.common.maxAnswerZones=8;old.rulesVersion='1.0.35';const oldEngine=engine(8,old);
 const current=new GameEngine({rules,zones});current.restoreSession(oldEngine.state);assert.throws(()=>current.joinFromZone('P1'),/8/);current.endSession();current.returnToStandby();current.startSession({initialPlayerCount:10});assert.equal(current.zones.length,10);assert.throws(()=>current.joinFromZone('P1'));current.endSession();current.returnToStandby();assert.throws(()=>current.startSession({initialPlayerCount:11}),/0 與 10/);
});

for(const n of [9,10])test(n+' players: last two confirmations in one physical frame both score before N-1 settlement',()=>{
  const e=engine(n);enter(e,'zero_sum_grid');const q=e.state.currentRound.question;
  for(const id of e.state.participantIds)for(const key of String(q.answers.length))e.act(id,{key});
  for(const id of e.state.participantIds.slice(0,-2))e.act(id,{key:'confirm'});
  assert.equal(e.state.phase,'playing');
  tapAll(e,z=>{const sum=sumStationLayout(rules.common.layout,z),confirm=sum.numericConfirmRect??sum.numericKeypadRect;
    if(sum.numericConfirmRect)return {x:confirm.x+confirm.width/2,y:confirm.y+confirm.height/2};
    const confirmIndex=sum.numericKeypadKeys.indexOf('confirm'),col=confirmIndex%sum.numericKeypadColumns,row=Math.floor(confirmIndex/sum.numericKeypadColumns);
    return {x:confirm.x+(col+.5)*confirm.width/sum.numericKeypadColumns,y:confirm.y+(row+.5)*confirm.height/sum.numericKeypadRows};
  },e.state.participantIds.slice(-2));
  assert.equal(e.state.phase,'round_results');assert.ok(e.state.results[0].rows.every(r=>r.completed));
});
