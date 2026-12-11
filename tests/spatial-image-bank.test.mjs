import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {GameEngine,preflightGameQuestions} from '../src/game-engine.mjs';import {createStageSnapshot} from '../src/stage-view.mjs';import {spatialImagePath} from '../public/spatial-images.mjs';
const json=f=>JSON.parse(fs.readFileSync(new URL('../'+f,import.meta.url)));const rules=json('config/game-rules.v1.json'),zones={...json('config/player-zones.704.json'),profilePlan:json('config/player-layouts.704.json')};
function advance(e,n){for(let i=0;i<n;i+=1000)e.tick(Math.min(1000,n-i));}
for(const game of ['cube_count','solid_puzzle'])test(game+' fixed images, rotations, scoring, recovery and no repeats through all rounds',()=>{
 let e=new GameEngine({rules,zones,seedFactory:()=>17,onSave(){}});e.setInputStatus(true,'test');e.startSession({initialPlayerCount:2});e.selectGame(game);e.confirmGameSelection();e.startAfterTutorial();
 const ids=new Set(),p=game==='solid_puzzle',cfg=rules.games[game];
 for(let i=1;i<=cfg.rounds;i++){advance(e,3000);assert.equal(e.state.phase,'playing');const q=e.state.currentRound.question,b=q.bankId;assert.ok(b&&!ids.has(b));ids.add(b);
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
 assert.equal(seen.size,16);if(q.missing){assert.deepEqual(v.pieces.map(p=>p.id),q.choices.map(c=>c.id));for(const p of v.pieces)file(p.image,290,188);}
 } }
 assert.ok(preflightGameQuestions(rules,{gameIds:['cube_count','solid_puzzle'],seedFactory:()=>17}).passed);
});

import {createHash} from 'node:crypto';
import {applySavedRuleSettings,getEditableRuleSettings} from '../src/game-rules.mjs';

for (const [game,book] of [['cube_count','數格子'],['solid_puzzle','立體拼圖']]) {
  test(game+' plays all 100 reviewed questions in ten distinct sets with matching answers and views',()=>{
    const html=fs.readFileSync(new URL('../docs/spatial-bank-v1/'+book+'審題本.html',import.meta.url),'utf8');
    const reviewed=JSON.parse(html.split('<script id="bank" type="application/json">')[1].split('</script>')[0]).questions;
    const e=new GameEngine({rules,zones,seedFactory:()=>704});
    e.startSession({initialPlayerCount:1});
    const sets=new Set(),played=new Set();
    for(let run=0;run<10;run++){
      e.selectGame(game);e.confirmGameSelection();e.startAfterTutorial();
      let previous=0,set;
      for(let round=1;round<=10;round++){
        advance(e,3000);
        const q=e.state.currentRound.question, ref=reviewed.find(r=>r.id===q.bankId);
        if (round===1) {set=q.set;assert.ok(!sets.has(set));sets.add(set);}
        assert.equal(q.set,set);assert.equal(q.round,round);assert.equal(q.imageSet,'v2');
        assert.ok(!played.has(q.bankId));played.add(q.bankId);
        assert.equal(ref.set,set);assert.equal(ref.round,round);
        const dir='/spatial-bank/v2/'+game+'/'+q.id+'/';
        const views=json('public'+dir+'views.json');
        const png=(frame,kind,name,w,h)=>{
          const url=spatialImagePath(q.bankId,frame.azimuthDegrees,frame.elevationDegrees,kind);
          assert.equal(url,dir+name);
          const data=fs.readFileSync(new URL('../public'+url,import.meta.url));assert.equal(data.subarray(1,4).toString(),'PNG');
          assert.equal(data.readUInt32BE(16),w);assert.equal(data.readUInt32BE(20),h);return data;
        };
        assert.equal(views.frames.length,16);assert.equal(new Set(views.frames.map(f=>f.image)).size,16);
        for (const f of views.frames){
          png(f,'view',f.image,660,432);if(q.missing)png(f,'fit',f.assembled,660,432);
        }
        if(game==='cube_count'){
          assert.deepEqual(q.heights,ref.heights);assert.equal(q.cols,ref.cols);assert.equal(q.rows,ref.rows);
          assert.equal(q.total,ref.heights.reduce((a,b)=>a+b));assert.ok(q.total>previous);previous=q.total;
          assert.deepEqual(q.layerCounts,Array.from({length:q.maxHeight},(_,z)=>q.heights.filter(h=>h>z).length));
          for(const key of String(q.total)) e.act('P1',{type:'key',key});
          e.act('P1',{type:'key',key:'confirm'});
        }else{
          for(const prop of ['target','choices','missing','correctId'])assert.deepEqual(q[prop],ref[prop]);
          assert.equal(q.missing.length,round+3);
          assert.deepEqual(views.pieces.map(p=>p.id),q.choices.map(c=>c.id));
          assert.equal(new Set(views.pieces.map(p=>createHash('sha256').update(png({},'piece-'+p.id,p.image,290,188)).digest('hex'))).size,6);
          e.act('P1',{type:'select',id:ref.correctId});e.act('P1',{type:'confirm'});
        }
        assert.equal(e.state.phase,'round_results');assert.equal(e.state.results[0].answer.bankId,ref.id);
        advance(e,5000);
      }
      assert.equal(e.state.phase,'lobby');
    }
    assert.equal(played.size,100);assert.equal(sets.size,10);
  });
  test(game+' replays its interrupted reviewed round even with a different seed',()=>{
    let e=new GameEngine({rules,zones,seedFactory:()=>17});e.startSession({initialPlayerCount:1});
    e.selectGame(game);e.confirmGameSelection();e.startAfterTutorial();advance(e,3000);
    e.finishRound('time');advance(e,5000);advance(e,3000);
    const before=e.state.currentRound.question.bankId;
    e=new GameEngine({rules,zones,initialState:structuredClone(e.state),seedFactory:()=>888});
    assert.equal(e.state.phase,'tutorial');e.startAfterTutorial();advance(e,3000);
    assert.equal(e.state.currentRound.question.bankId,before);
  });

  test(game+' animates every reviewed model and preserves signed rotations for independent players',()=>{
    const engine = new GameEngine({rules,zones,seedFactory:()=>901});
    engine.startSession({initialPlayerCount:2});
    const played = new Set();
    for (let run=0;run<10;run++) {
      engine.selectGame(game); engine.confirmGameSelection(); engine.startAfterTutorial();
      for (let round=1;round<=10;round++) {
        advance(engine,3000);
        const question = engine.state.currentRound.question;
        assert.ok(!played.has(question.bankId));
        played.add(question.bankId);
        for (let i=0;i<4;i++) engine.act('P1',{type:'rotate_model',direction:'left'});
        engine.act('P2',{type:'rotate_model',direction:'down'});
        const stage = createStageSnapshot(engine,engine.rules,zones);
        assert.deepEqual(stage.playerViews.P1.camera,{azimuthDegrees:45,elevationDegrees:30});
        assert.deepEqual(stage.playerViews.P1.rotationAngles,{azimuthDegrees:-315,elevationDegrees:30});
        assert.deepEqual(stage.playerViews.P2.rotationAngles,{azimuthDegrees:45,elevationDegrees:-60});
        assert.deepEqual(stage.playerViews.P1.rotationTrail.map(t=>t.azimuthDegrees),[-45,-135,-225,-315]);
        const model = stage.currentRound.question.rotationModel;
        const puzzle = game==='solid_puzzle';
        assert.deepEqual(model.bounds,puzzle ? question.target : [question.cols,question.rows,question.maxHeight]);
        const occupied = new Set(model.cells.map(cell=>cell.join(',')));
        const missing = new Set(question.missing?.map(cell=>cell.join(',')));
        for (let x=0;x<model.bounds[0];x++) for (let y=0;y<model.bounds[1];y++) for (let z=0;z<model.bounds[2];z++) {
          const key = [x,y,z].join(',');
          assert.equal(occupied.has(key),puzzle ? !missing.has(key) : z<question.heights[x+y*question.cols]);
        }
        const expected = game==='solid_puzzle' ? question.target.reduce((a,b)=>a*b)-question.volume : question.total;
        assert.equal(model.cells.length,expected);
        assert.equal(new Set(model.cells.map(cell=>cell.join(','))).size,expected);
        assert.equal(model.outline,game==='solid_puzzle');
        engine.finishRound('time'); advance(engine,5000);
      }
    }
    assert.equal(played.size,100);
  });
}

for(const game of ['cube_count','solid_puzzle'])test(game+' toggles clockwise motion per player, keeps manual turns, freezes pause time and resets each question',()=>{
  const e=new GameEngine({rules,zones,seedFactory:()=>23});
  e.startSession({initialPlayerCount:3});e.selectGame(game);e.confirmGameSelection();e.startAfterTutorial();advance(e,3000);
  const button=rules.games[game].autoRotateRect, tap=id=>e.coordinateAction(id,(button.x+button.width/2)/640,(button.y+button.height/2)/640);
  const view=id=>createStageSnapshot(e,e.rules,zones).playerViews[id];
  advance(e,300);tap('P1');advance(e,1200);assert.deepEqual(view('P1').autoRotation,{startedAtMs:300,accumulatedMs:0});
  assert.equal(view('P2').autoRotation,undefined);e.act('P1',{type:'rotate_model',direction:'up'});
  assert.equal(view('P1').camera.elevationDegrees,120);assert.equal(view('P2').camera.elevationDegrees,30);
  e.pause();advance(e,5000);e.resume();advance(e,3000);advance(e,400);tap('P1');
  assert.deepEqual(view('P1').autoRotation,{startedAtMs:null,accumulatedMs:1600});
  advance(e,500);tap('P1');advance(e,100);tap('P1');assert.equal(view('P1').autoRotation.accumulatedMs,1700);
  tap('P2');assert.ok(view('P2').autoRotation.startedAtMs!==null);
  e.finishRound('deadline');advance(e,8000);assert.equal(e.state.phase,'playing');
  assert.equal(view('P1').autoRotation,undefined);assert.equal(view('P2').autoRotation,undefined);
});
const v46Spatial={"cube_count":{"imageBank":"v1","rounds":10,"difficultyBands":[{"firstRound":1,"lastRound":3,"baseColumns":3,"baseRows":3,"heightMin":0,"heightMax":3},{"firstRound":4,"lastRound":7,"baseColumns":4,"baseRows":4,"heightMin":0,"heightMax":4},{"firstRound":8,"lastRound":10,"baseColumns":5,"baseRows":5,"heightMin":0,"heightMax":6}],"cameraElevationDegrees":35},"solid_puzzle":{"imageBank":"v1","rounds":20,"difficultyBands":[{"firstRound":1,"lastRound":6,"targetDimensions":[3,3,2],"missingCubesMin":4,"missingCubesMax":4},{"firstRound":7,"lastRound":14,"targetDimensions":[3,3,3],"missingCubesMin":4,"missingCubesMax":5},{"firstRound":15,"lastRound":20,"targetDimensions":[4,3,3],"missingCubesMin":5,"missingCubesMax":6}]}};
test('v46 recovery keeps old models while staff time settings migrate to the reviewed schedule',()=>{
  const old=structuredClone(rules);old.rulesVersion='1.0.31';
  for(const [game,config] of Object.entries(v46Spatial))Object.assign(old.games[game],config);
  const preferences=getEditableRuleSettings(old);
  preferences.games.solid_puzzle.playSeconds=45;preferences.games.cube_count.playSeconds=70;
  const migrated=applySavedRuleSettings(rules,preferences);
  for(const game of Object.keys(v46Spatial)){
    assert.equal(migrated.games[game].imageBank,'progressive_v2');assert.equal(migrated.games[game].rounds,10);
    assert.equal(migrated.games[game].playSeconds,preferences.games[game].playSeconds);
    let e=new GameEngine({rules:old,zones,seedFactory:()=>17});e.startSession({initialPlayerCount:1});
    e.selectGame(game);e.confirmGameSelection();e.startAfterTutorial();advance(e,3000);e.finishRound('time');
    const id=e.state.currentRound.question.bankId;
    e=new GameEngine({rules:migrated,zones,initialState:structuredClone(e.state),seedFactory:()=>17});
    assert.equal(e.rules.games[game].imageBank,'v1');assert.equal(e.state.currentRound.question.bankId,id);
    assert.ok(spatialImagePath(id).startsWith('/spatial-bank/v1/'));advance(e,5000);advance(e,3000);
    assert.equal(e.state.currentRound.question.imageSet,'v1');
  }
});
