import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GameEngine } from '../src/game-engine.mjs';
import { createStageSnapshot } from '../src/stage-view.mjs';
import { makeCupQuestion,validCupQuestion } from '../src/cup-shuffle.mjs';
import { answerAt,slotPoint,SHUFFLE_AT,confirmRect } from '../public/cup-layout.mjs';
import { validateGameRules,applySavedRuleSettings } from '../src/game-rules.mjs';
const read=f=>JSON.parse(fs.readFileSync(new URL('../config/'+f,import.meta.url),'utf8'));
const rules=read('game-rules.v1.json'),zones={...read('player-zones.704.json'),profilePlan:read('player-layouts.704.json')};
const next=seed=>n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32*n)|0;
const advance=(e,ms)=>{while(ms>0){const d=Math.min(1000,ms);e.tick(d);ms-=d;}};
function start(round=1,players=1){const e=new GameEngine({rules,zones,seedFactory:()=>155});
  e.startSession({initialPlayerCount:players});e.selectGame('cup_shuffle');e.confirmGameSelection();e.state.gameRoundIndex=round-1;e.startAfterTutorial();advance(e,3000);return e;}
const pub=e=>createStageSnapshot(e,rules,zones);
const tap=(e,p,i)=>{const q=e.state.currentRound.question;const {x,y}=slotPoint(q.rows,i);e.coordinateAction(p,x/640,y/640);};
const confirm=(e,p)=>e.coordinateAction(p,(confirmRect.x+confirmRect.width/2)/640,(confirmRect.y+30)/640);
test('five tiers conserve balls, separate lanes, and really carry each mixed-grid ball across a row',()=>{
  for(let round=1;round<=5;round++){
    const shapes=new Set(),destinations=new Set();
    for(let seed=0;seed<300;seed++){
      const q=makeCupQuestion(round,next(seed));assert.ok(validCupQuestion(q,round));assert.deepEqual(q,makeCupQuestion(round,next(seed)));
      assert.equal(q.rows,[1,2,3,3,3][round-1]);assert.equal(q.balls,[1,2,3,2,3][round-1]);assert.equal(q.lanes,round<=3);
      const pos=[...q.start],crossed=new Set();
      for(const beat of q.steps){
        const flat=beat.flat();assert.equal(flat.length,new Set(flat).size);
        for(const [a,b] of beat){for(let i=0;i<pos.length;i++){const v=pos[i];pos[i]=v===a?b:v===b?a:v;if(Math.floor(v/3)!==Math.floor(pos[i]/3))crossed.add(i);}}
        if(q.lanes)assert.deepEqual(pos.map(i=>Math.floor(i/3)),q.start.map(i=>Math.floor(i/3)));
      }
      if(!q.lanes)assert.equal(crossed.size,q.balls);
      assert.deepEqual(pos.sort((a,b)=>a-b),q.solution);q.solution.forEach(i=>destinations.add(i));shapes.add(q.solution.join(','));
    }
    assert.equal(destinations.size,[3,6,9,9,9][round-1]);assert.ok(shapes.size>=3);
    assert.ok(validCupQuestion(makeCupQuestion(round,()=>0),round),'finite fallback with constant RNG');
  }
});
test('projection reveals start balls, hides them while shuffling, and ignores input until stopped',()=>{
  const e=start(5,2),r=e.state.currentRound,q=r.question,p=r.players.P1;
  assert.deepEqual(pub(e).currentRound.question.start,q.start);tap(e,'P1',0);assert.deepEqual(p.selected,[]);
  advance(e,SHUFFLE_AT+57);const s=pub(e);assert.equal(s.currentRound.question.phase,'shuffle');
  assert.ok(s.currentRound.question.steps);assert.ok(!('start' in s.currentRound.question));assert.ok(!('solution' in s.currentRound.question));
  advance(e,answerAt(q)-r.elapsedMs-1);tap(e,'P1',0);assert.deepEqual(p.selected,[]);
  advance(e,1);assert.equal(pub(e).currentRound.question.phase,'answer');assert.ok(!('steps' in pub(e).currentRound.question));
  const [a,b,c]=q.solution;tap(e,'P1',a);confirm(e,'P1');assert.equal(p.doneAtMs,null);
  tap(e,'P1',a);assert.deepEqual(p.selected,[]);for(const i of [c,a,b])tap(e,'P1',i);
  assert.deepEqual(r.players.P2.selected,[]);confirm(e,'P1');assert.equal(e.state.phase,'playing');assert.ok(p.doneAtMs);
  advance(e,rules.games.cup_shuffle.playSeconds*1000);assert.equal(e.state.phase,'round_results');assert.deepEqual(pub(e).currentRound.question.solution,q.solution);
  assert.deepEqual(e.state.results[0].rows.map(x=>x.score),[10,0]);
});
test('lane repicks, wrong-answer lock, tied finishes, and the last correct player earns points',()=>{
  const e=start(2,3),r=e.state.currentRound,q=r.question;
  advance(e,answerAt(q));const [a,b]=q.solution,wrong=(a+1)%3;
  tap(e,'P1',a);tap(e,'P1',wrong);assert.deepEqual(r.players.P1.selected,[wrong]);
  tap(e,'P1',b);confirm(e,'P1');assert.deepEqual(r.players.P1.selected,[]);assert.equal(r.players.P1.wrongUntilMs,r.elapsedMs+5000);
  for(const p of ['P2','P3']){tap(e,p,a);tap(e,p,b);confirm(e,p);}assert.equal(e.state.phase,'playing');
  advance(e,4999);tap(e,'P1',a);assert.deepEqual(r.players.P1.selected,[]);
  advance(e,1);tap(e,'P1',b);tap(e,'P1',a);confirm(e,'P1');
  assert.equal(e.state.phase,'round_results');assert.deepEqual(e.state.results[0].rows.map(r=>r.score),[1,10,10]);
});
test('a palm on a physical side-wall cup counts once until lifted, and ambiguous or simultaneous answers are handled per player',()=>{
  const e=start(4,8),r=e.state.currentRound,q=r.question;advance(e,answerAt(q));
  const profile=read('venue-704.json'),alive=new Set();
  const sensor=(seat,id,phase,point)=>{
    const face=seat===4?1:3,f=profile.faces[face],{x,y}=point;
    const target=face===1?[704+640-x,3328-y]:[704+x,y];
    const px=target.map((v,i)=>{const [o,cell,n]=i?[f.originY,16,f.rowCount]:[f.originX,32,f.colCount];return o+Math.round(Math.round((v-o)/cell-.5)*n*cell/(n-1));});
    return {id,phase,face,px};
  };
  const send=(...events)=>{for(const ev of events)if(ev.phase==='down')alive.add(ev.id);else alive.delete(ev.id);
    e.handleTouchFrame({v:1,venue:'704',events,alive:[...alive]});};
  const s=slotPoint(3,4),neighbor={x:s.x+31,y:s.y};
  send(sensor(4,1,'down',s),sensor(4,2,'down',neighbor));send(sensor(4,3,'down',s));assert.deepEqual(r.players.P4.selected,[4]);
  send(sensor(4,1,'up',s),sensor(4,2,'up',neighbor),sensor(4,3,'up',s));
  send(sensor(4,4,'down',s));send(sensor(4,4,'up',s));assert.deepEqual(r.players.P4.selected,[]);
  send(sensor(4,5,'down',s),sensor(4,6,'down',slotPoint(3,2)));assert.deepEqual(r.players.P4.selected,[]);
  send(sensor(4,5,'up',s),sensor(4,6,'up',slotPoint(3,2)));
  let id=6;
  for(const point of [...q.solution.map(i=>slotPoint(3,i)),{x:320,y:confirmRect.y+confirmRect.height/2}]){
    id+=2;send(sensor(4,id,'down',point),sensor(6,id+1,'down',point));
    send(sensor(4,id,'up',point),sensor(6,id+1,'up',point));
  }
  assert.ok(r.players.P4.doneAtMs);assert.equal(r.players.P4.doneAtMs,r.players.P6.doneAtMs);
});

test('slow packets never freeze or rewind active swaps; lanes only divide independent rows',async()=>{
  // Move the browser clock by hand: a 510ms packet gap used to strand the cups at 250ms.
  const {mock}=await import('node:test');
  const {cupBoard,syncCupAnimation}=await import('../public/cup-board.mjs');
  let now=0,callback=null;
  const globals={document:{createElementNS:()=>({attrs:{},children:[],isConnected:true,setAttribute(k,v){this.attrs[k]=v;},append(...nodes){this.children.push(...nodes);}})},
    requestAnimationFrame:fn=>{callback=fn;return 1;},cancelAnimationFrame:()=>{callback=null;}};
  const descriptors=Object.fromEntries(Object.keys(globals).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  const clock=mock.method(performance,'now',()=>now);
  try{
    Object.assign(globalThis,globals);
    for(let level=1;level<=5;level++){
      const q=makeCupQuestion(level,next(31)),r={gameId:'cup_shuffle',id:level,elapsedMs:SHUFFLE_AT,question:{...q,phase:'shuffle'}};
      syncCupAnimation(r,true);const board=cupBoard(r.question,[],r.elapsedMs);
      assert.equal(board.children.filter(n=>n.attrs.class==='cup-lane-divider').length,[0,1,2,0,0][level-1]);
      const pose=()=>board.children.filter(n=>n.attrs.class==='cup-piece').map(n=>n.attrs.transform).join('|');
      now+=300;callback(now);let a=pose();now+=170;callback(now);assert.notEqual(pose(),a);
      const b=pose();r.elapsedMs+=330;syncCupAnimation(r,true);callback(now);assert.equal(pose(),b,'late snapshot does not move the cups backwards');
      syncCupAnimation(null,false);assert.equal(callback,null);
    }
  }finally{syncCupAnimation(null,false);clock.mock.restore();for(const [k,d] of Object.entries(descriptors)){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}}
});

test('five playable rounds end in the lobby, and old eight-game sessions remain valid',()=>{
  const e=start(),scores=[];
  for(let i=1;i<=5;i++){const r=e.state.currentRound;assert.equal(r.round,i);advance(e,answerAt(r.question));
    for(const slot of r.question.solution)tap(e,'P1',slot);confirm(e,'P1');scores.push(e.state.results[0].rows[0].score);
    advance(e,5000);if(i<5)advance(e,3000);}
  assert.equal(e.state.phase,'lobby');assert.deepEqual(scores,[10,10,10,10,10]);
  const older=structuredClone(rules);older.rulesVersion='1.0.34';delete older.games.cup_shuffle;assert.ok(validateGameRules(older));
  const updated=applySavedRuleSettings(rules,{rulesVersion:'1.0.34',games:{minesweeper:{enabled:false}}});
  assert.equal(updated.games.minesweeper.enabled,false);assert.equal(updated.games.cup_shuffle.rounds,5);
});
