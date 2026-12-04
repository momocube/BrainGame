import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {GameEngine, preflightGameQuestions, solidLayers} from '../src/game-engine.mjs';
import {guideRuns} from '../public/voxel-guides.mjs';
import {allViews} from '../public/maze-locate/maze-map.mjs';
import {mazeWallSpans} from '../public/maze-locate/render.mjs';
import {createStageSnapshot} from '../src/stage-view.mjs';
const read=f=>JSON.parse(fs.readFileSync(new URL('../config/'+f,import.meta.url)));
const rules=read('game-rules.v1.json'),zones={...read('player-zones.704.json'),profilePlan:read('player-layouts.704.json')};
const start=(game,seed=704)=>{const e=new GameEngine({rules,zones,seedFactory:()=>seed});e.startSession({initialPlayerCount:4});e.selectGame(game);e.confirmGameSelection();e.startAfterTutorial();e.tick(3000);return e;};
test('ten complete sets pass model, solid-layer, unique-choice and maze audits, even with repeated starting seeds',()=>{
  for(let i=1;i<=10;i++){
    const r=preflightGameQuestions(rules,{gameIds:['solid_puzzle','cube_count','map_view'],seedFactory:()=>704*i});
    assert.equal(r.checkedRounds,50,JSON.stringify(r.games));
  }
  assert.equal(solidLayers([2,2,2,2,1,2,2,2,2],3,3),false);
  assert.equal(solidLayers([1,0,1],3,1),false);
});
test('all twenty actual puzzle models are distinct and no adjacent correct piece repeats',()=>{
  const e=start('solid_puzzle'), seen=new Set();let last;
  for(let i=0;i<20;i++){
    const r=e.state.currentRound;assert.ok(!seen.has(r.modelKey));assert.notEqual(r.pieceKey,last);last=r.pieceKey;seen.add(r.modelKey);
    e.finishRound('time');e.tick(5000);if(i<19)e.tick(3000);
  }
});
test('rendered maze walls identify just one position and heading in both sizes',()=>{
  const e=start('map_view');
  for(let n=0;n<20;n++){
    const q=e.state.currentRound.question,grid=q.layout.map(r=>[...r].map(c=>+(c==='#')));
    const pictures=allViews(grid).map(v=>{
      const spans=mazeWallSpans(grid,v.row,v.column,v.heading);
      const rays=Array.from({length:19},(_,i)=>{const x=50+i*50, s=spans.find(s=>x>=s.left && x<=s.right);
        return Math.round(100/(1/s.zLeft+(x-s.left)/(s.right-s.left)*(1/s.zRight-1/s.zLeft)));});
      return {id:v.cell+':'+v.heading,key:rays.join(',')};
    });
    const key=pictures.find(v=>v.id===q.correctId).key;
    assert.deepEqual(pictures.filter(v=>v.key===key).map(v=>v.id),[q.correctId]);
    e.finishRound('time');e.tick(5000);if(n<19)e.tick(3000);
  }
});
test('occluded portions of a guide are dashed; exposed portions and front surface stay solid',()=>{
  const cells=[[0,0,1]], eye=[0,0,1];
  const runs=guideRuns([-1,.5,0],[2,.5,0],eye,cells);
  assert.deepEqual(runs.map(r=>r[2]),[false,true,false]);
  assert.ok(Math.abs(runs[1][0]-1/3)<1e-5 && Math.abs(runs[1][1]-2/3)<1e-5);
  assert.deepEqual(guideRuns([0,0,2],[1,0,2],eye,cells),[[0,1,false]]);
});
test('real board coordinates switch marks, clear only one board, and undo the clear as one action',()=>{
  const e=start('slitherlink'), p=e.currentPlayer('P1'), other=e.currentPlayer('P2');
  const tap=(x,y,id='P1')=>e.coordinateAction(id,x/640,y/640);
  tap(186,216);tap(186,216,'P2');tap(480,160);tap(254,216);
  assert.equal(p.edges[0],1);assert.equal(p.edges[1],2);assert.equal(other.mode,'line');
  const before=[...p.edges];tap(64,384);assert.ok(p.edges.every(v=>v===0));assert.equal(other.edges[0],1);
  tap(568,384);assert.deepEqual(p.edges,before);tap(254,216);assert.equal(p.edges[1],0);
  assert.equal(createStageSnapshot(e,rules,zones).playerViews.P1.slither.mode,'cross');
});

test('closing a live main window quits once, reconfiguration does not, and both services are cleaned up even on error',async()=>{
  const {EventEmitter}=await import('node:events');
  const {quitOnUserClose,stopDesktopServices}=await import('../src/desktop/shutdown.mjs');
  const old=new EventEmitter(),live=new EventEmitter();let current=old, quits=0;
  quitOnUserClose(old,()=>current,()=>quits++);current=live;old.emit('closed');assert.equal(quits,0);
  quitOnUserClose(live,()=>current,()=>quits++);live.emit('closed');live.emit('closed');assert.equal(quits,1);
  let stopped=false;
  await assert.rejects(stopDesktopServices(Promise.resolve(),()=>{throw Error('server')},async()=>{stopped=true;}),/server/);
  assert.equal(stopped,true);
});

test('owned child process has exited before cleanup reports success',async()=>{
  const {spawn}=await import('node:child_process');
  const {once}=await import('node:events');
  const {stopManagedTouchService}=await import('../src/desktop/touch-service-manager.mjs');
  const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{windowsHide:true,stdio:'ignore'});
  await once(child,'spawn');
  try{await stopManagedTouchService(child);assert.ok(child.exitCode!=null || child.signalCode!=null);}
  finally{if(child.exitCode==null && child.signalCode==null)child.kill();}
});
