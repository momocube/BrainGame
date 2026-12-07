import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {GameEngine,preflightGameQuestions} from '../src/game-engine.mjs';import {createStageSnapshot} from '../src/stage-view.mjs';import {spatialImagePath} from '../public/spatial-images.mjs';
import {createHash} from 'node:crypto';
const json=f=>JSON.parse(fs.readFileSync(new URL('../'+f,import.meta.url)));const rules=json('config/game-rules.v1.json'),zones={...json('config/player-zones.704.json'),profilePlan:json('config/player-layouts.704.json')};
function advance(e,n){for(let i=0;i<n;i+=1000)e.tick(Math.min(1000,n-i));}
for(const game of ['cube_count','solid_puzzle'])test(game+' fixed images, rotations, scoring, recovery and no repeats through all rounds',()=>{
 let e=new GameEngine({rules,zones,seedFactory:()=>17,onSave(){}});e.setInputStatus(true,'test');e.startSession({initialPlayerCount:2});e.selectGame(game);e.confirmGameSelection();e.startAfterTutorial();
 let set;
 const ids=new Set(),p=game==='solid_puzzle',cfg=rules.games[game];
 for(let i=1;i<=cfg.rounds;i++){advance(e,3000);assert.equal(e.state.phase,'playing');const q=e.state.currentRound.question,b=q.bankId;assert.ok(b&&!ids.has(b));ids.add(b);
 if(p){set??=q.set;assert.equal(q.set,set);assert.equal(q.round,i);assert.equal(q.volume,i+3);}
 const snapshot=()=>createStageSnapshot(e,e.rules,zones),pub=snapshot().currentRound.question;assert.equal(pub.bankId,b);assert.ok(!('heights' in pub)&&!('missing' in pub)&&!('correctId' in pub)&&!('total' in pub));
 const img=id=>{const c=snapshot().playerViews[id].camera;return spatialImagePath(b,c.azimuthDegrees,c.elevationDegrees);};
 const initial=img('P2');e.act('P1',{type:'rotate_model',direction:'up'});assert.notEqual(img('P1'),initial);assert.equal(img('P2'),initial);
 if(i===1){const before=img('P1');e.pause('test');e.resume();advance(e,3000);assert.equal(img('P1'),before);}
 e.act('P1',{type:'rotate_model',direction:'down'});assert.equal(img('P1'),initial);
 if(p)e.act('P1',{type:'select',id:q.correctId});else for(const n of String(q.total))e.act('P1',{type:'key',key:n});
 e.act('P1',p?{type:'confirm'}:{type:'key',key:'confirm'});assert.equal(e.state.phase,'round_results');assert.equal(e.state.results[0].answer.bankId,b);if(i===1){e=new GameEngine({rules,zones,initialState:structuredClone(e.state),seedFactory:()=>17,onSave(){}});e.setInputStatus(true,'test');assert.equal(snapshot().currentRound.question.bankId,b);}if(i<cfg.rounds)advance(e,cfg.answerRevealSeconds*1000);}
});
test('every selectable view/answer points to a shipped PNG with the expected dimensions',()=>{
 for(const game of ['cube_count','solid_puzzle']){const b=json('config/spatial-bank/'+game+'.v1.json');for(const q of b.questions){const dir='public/spatial-bank/v1/'+game+'/'+q.id+'/',v=json(dir+'views.json'),seen=new Set();assert.equal(v.id,q.id);
 const file=(name,width,height)=>{const f=fs.readFileSync(new URL('../'+dir+name,import.meta.url));assert.equal(f.subarray(1,4).toString(),'PNG');assert.equal(f.readUInt32BE(16),width);assert.equal(f.readUInt32BE(20),height);};
 for(const f of v.frames){assert.equal(spatialImagePath(q.id,f.azimuthDegrees,f.elevationDegrees).split('/').pop(),f.image);file(f.image,660,432);seen.add(f.image);if(q.missing)file(f.assembled,660,432);}
 assert.equal(seen.size,16);if(q.missing){
   assert.deepEqual(v.pieces.map(p=>p.id),q.choices.map(c=>c.id));
   const pictures=new Set();
   for(const p of v.pieces){
     file(p.image,290,188);
     pictures.add(createHash('sha256').update(fs.readFileSync(new URL('../'+dir+p.image,import.meta.url))).digest('hex'));
   }
   assert.equal(pictures.size,6,q.id+' must show six visually distinct options');
 }
 } }
 assert.ok(preflightGameQuestions(rules,{gameIds:['cube_count','solid_puzzle'],seedFactory:()=>17}).passed);
});
