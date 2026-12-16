import fs from 'node:fs';import assert from 'node:assert/strict';import test from 'node:test';
import {GameEngine,evaluateFiveCardHand}from'../src/game-engine.mjs';import{variedPokerDeal}from'../src/poker-deal.mjs';import{validateGameRules}from'../src/game-rules.mjs';import{createStageSnapshot}from'../src/stage-view.mjs';import{getGameTutorial}from'../public/tutorial-content.mjs';
const rules=JSON.parse(fs.readFileSync(new URL('../config/game-rules.v1.json',import.meta.url)));
const zones={...JSON.parse(fs.readFileSync(new URL('../config/player-zones.704.json',import.meta.url))),profilePlan:JSON.parse(fs.readFileSync(new URL('../config/player-layouts.704.json',import.meta.url)))};
const start=(game,count=4)=>{const e=new GameEngine({rules,zones,seedFactory:()=>704});e.startSession({initialPlayerCount:count});e.selectGame(game);e.confirmGameSelection();e.startAfterTutorial();e.tick(3000);return e;};
const overlap=(a,b)=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height;
test('four controls beside each model avoid input areas and every player rotates exactly 90 degrees',()=>{
 validateGameRules(rules);
 for(const game of ['cube_count','solid_puzzle']){
  const c=rules.games[game],m=c.modelRect,controls=Object.fromEntries(c.modelRotateButtons.map(x=>[x.direction,x.rect]));
  assert.ok(m.height>=288);for(const rect of Object.values(controls))assert.ok(rect.x>=m.x+m.width);
  for(const b of c.modelRotateButtons)for(const r of [m,c.numericEntryRect,c.numericKeypadRect,c.numericConfirmRect,c.choiceGridRect,c.confirmRect].filter(Boolean))assert.ok(!overlap(b.rect,r));
  for(let count=1;count<=8;count++){
   const e=start(game,count);
   for(const id of e.state.participantIds){const p=e.currentPlayer(id),initial=structuredClone(p.camera);
    for(const direction of ['left','right','up','down']){const before=structuredClone(p.camera),r=controls[direction];e.coordinateAction(id,(r.x+r.width/2)/640,(r.y+r.height/2)/640);
     const axis=['left','right'].includes(direction)?'azimuthDegrees':'elevationDegrees',delta=['left','down'].includes(direction)?270:90;
     assert.equal(p.camera[axis],(before[axis]+delta)%360);
    }assert.deepEqual(p.camera,initial);for(let i=0;i<4;i++)e.act(id,{type:'rotate_model',direction:'up'});assert.deepEqual(p.camera,initial);
   }
  }
 }
});
test('memory poker hides community until cards are covered and accepts exactly two different selections',()=>{
 const e=start('memory_poker'),c=rules.games.memory_poker;assert.equal(c.communityCards,3);assert.equal(c.selectedCardsRequired,2);
 let s=createStageSnapshot(e,rules,zones);assert.equal(s.currentRound.question.community,null);assert.equal(s.currentRound.question.cards.length,16);
 e.act('P1',{type:'toggle_card',index:0});assert.deepEqual(e.currentPlayer('P1').selected,[]);
 e.tick(c.memorySeconds*1000);s=createStageSnapshot(e,rules,zones);assert.equal(s.currentRound.question.community.length,3);assert.equal(s.currentRound.question.cards,null);
 for(const index of [0,1,2])e.act('P1',{type:'toggle_card',index});assert.deepEqual(e.currentPlayer('P1').selected,[0,1]);e.act('P1',{type:'confirm'});assert.equal(e.currentPlayer('P1').locked,true);
 e.tick((c.selectionSeconds+c.revealCountdownSeconds)*1000);assert.equal(e.state.results[0].rows.find(r=>r.zoneId==='P1').pokerHand.labels.length,5);
});
test('varied deals have 19 unique cards, two-card solutions and the configured best-hand distribution',()=>{
 const deck=['♣','♦','♥','♠'].flatMap(suit=>Array.from({length:13},(_,i)=>({rank:i+2,suit,label:`${i+2}${suit}`})));
 const weights=rules.games.memory_poker.dealCategoryWeights,histogram=Array(9).fill(0);let seed=260704;
 const random=max=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*max);};
 for(let n=0;n<1000;n++){
  const q=variedPokerDeal(deck,random,weights,evaluateFiveCardHand);assert.equal(q.cards.length,16);assert.equal(new Set([...q.cards,...q.community].map(c=>c.label)).size,19);
  let best=0;for(let a=0;a<16;a++)for(let b=a+1;b<16;b++)best=Math.max(best,evaluateFiveCardHand([...q.community,q.cards[a],q.cards[b]]).category);histogram[best]++;
 }
 for(let category=2;category<=8;category++)assert.ok(Math.abs(histogram[category]/10-weights[category])<5,`category ${category}: ${histogram[category]}`);
 assert.ok(histogram[4]+histogram[5]>=500);fs.writeFileSync(new URL('../tmp/revision26-poker-distribution.json',import.meta.url),JSON.stringify({samples:1000,weights,histogram},null,2));
});
test('all eight tutorial rules are three complete steps and current memory-first poker is explicit',()=>{
 for(const [id,c]of Object.entries(rules.games))assert.equal(getGameTutorial(id,c).steps.length,3,id);
 const poker=getGameTutorial('memory_poker',rules.games.memory_poker).steps.join('');assert.match(poker,/灰牌顯示【即將揭曉公共牌】/);assert.match(poker,/公共牌原地亮起/);assert.match(poker,/3 張公共牌/);assert.match(poker,/選 2 個位置/);
 for(const id of ['cube_count','solid_puzzle'])assert.match(getGameTutorial(id,rules.games[id]).steps.join(''),/90 度/);
});

test('poker plays five complete rounds and accumulates each player score',()=>{
 const e=start('memory_poker'),c=rules.games.memory_poker,scores=Object.fromEntries(e.state.participantIds.map(id=>[id,0]));
 for(let round=1;round<=c.rounds;round++){
  assert.equal(e.state.currentRound.round,round);e.tick(c.memorySeconds*1000);
  for(const id of e.state.participantIds){for(const index of [0,1])e.act(id,{type:'toggle_card',index});e.act(id,{type:'confirm'});}
  e.tick((c.selectionSeconds+c.revealCountdownSeconds)*1000);assert.equal(e.state.phase,'round_results');
  for(const row of e.state.results[0].rows){assert.equal(row.completed,true);assert.equal(row.pokerHand.labels.length,5);scores[row.zoneId]+=row.score;}
  e.tick(rules.common.roundResultsSeconds*1000);
  if(round<c.rounds)e.tick(rules.common.countdownSeconds*1000);
 }
 assert.equal(e.state.phase,'lobby');assert.equal(e.state.results.length,c.rounds);
 for(const id of e.state.participantIds){assert.equal(e.state.participants[id].roundsPlayed,c.rounds);assert.equal(e.state.participants[id].totalHalfPoints / 2,scores[id]);}
});

test('personal answers stay hidden until results, then remain for exactly five seconds',()=>{
 for(const game of ['cube_count','solid_puzzle'])for(const count of [1,4,8]){
  const e=start(game,count),q=e.state.currentRound.question;
  const before=createStageSnapshot(e,rules,zones);
  assert.equal(before.currentRound.question.total,undefined);assert.equal(before.currentRound.question.correctId,undefined);
  for(const id of e.state.participantIds.slice(0,Math.max(1,count-1))){
   if(game==='cube_count'){for(const key of String(q.total))e.act(id,{key});}
   else e.act(id,{type:'select',id:q.correctId});
   e.coordinateAction(id,542/640,235/640);
   assert.equal(e.currentPlayer(id).doneAtMs,null,'old cross center must not submit');
   const r=game==='cube_count'?rules.games[game].numericConfirmRect:rules.games[game].confirmRect;
   e.coordinateAction(id,(r.x+r.width/2)/640,(r.y+r.height/2)/640);
  }
  assert.equal(e.state.phase,'round_results',game);
  const after=createStageSnapshot(e,rules,zones);assert.ok(after.results[0].answer);
  assert.equal(e.state.resultRemainingMs,5000);e.tick(4999);assert.equal(e.state.phase,'round_results');e.tick(1);assert.equal(e.state.phase,'countdown');
 }
});
test('raised confirm regions and maze side controls do not overlap other inputs',()=>{
 for(const game of ['cube_count','solid_puzzle','memory_poker','map_view']){
  const c=rules.games[game];
  const rects=game==='cube_count'?[c.modelRect,...c.modelRotateButtons.map(b=>b.rect),c.numericEntryRect,c.numericKeypadRect,c.numericConfirmRect]:game==='solid_puzzle'?[c.modelRect,...c.modelRotateButtons.map(b=>b.rect),c.choiceGridRect,c.confirmRect]:game==='memory_poker'?[c.selectionInfoRect,c.confirmRect,c.cardGridRect]:[c.mazeMapRect,...c.mazeHeadingButtons.map(b=>b.rect),c.mazeConfirmRect];
  if(game==='map_view')assert.ok(c.mazeViewRect.y+c.mazeViewRect.height<=Math.min(c.mazeMapRect.y,...c.mazeHeadingButtons.map(b=>b.rect.y),c.mazeConfirmRect.y));
  for(const r of rects){assert.ok(r.x>=0&&r.y>=128&&r.x+r.width<=640&&r.y+r.height<=640);}
  for(let a=0;a<rects.length;a++)for(let b=a+1;b<rects.length;b++)assert.ok(!overlap(rects[a],rects[b]),game);
  const confirm=c.numericConfirmRect??c.mazeConfirmRect??c.confirmRect;assert.ok(confirm.y>=128 && confirm.y+confirm.height/2<=464);
 }
});
test('blank numeric keypad confirm slot no longer submits an answer',()=>{
 const e=start('cube_count'),c=rules.games.cube_count;
 for(const key of String(e.state.currentRound.question.total))e.act('P1',{key});
 const layout=rules.common.layout,columns=layout.numericKeypadColumns,rows=layout.numericKeypadRows;
 const index=layout.numericKeypadKeys.indexOf('confirm'),r=c.numericKeypadRect;
 assert.ok(index>=0);
 e.coordinateAction('P1',(r.x+(index%columns+.5)*r.width/columns)/640,(r.y+(Math.floor(index/columns)+.5)*r.height/rows)/640);
 assert.equal(e.currentPlayer('P1').doneAtMs,null);assert.equal(e.state.phase,'playing');
});

test('maze side controls and raised poker confirm accept input for all player counts',()=>{
 const tap=(e,id,r)=>e.coordinateAction(id,(r.x+r.width/2)/640,(r.y+r.height/2)/640);
 for(let count=1;count<=8;count++){
  const maze=start('map_view',count),q=maze.state.currentRound.question,c=rules.games.map_view;
  for(const id of maze.state.participantIds.slice(0,Math.max(1,count-1))){
   const row=q.correct.cell.charCodeAt(0)-65,column=Number(q.correct.cell.slice(1))-1,m=c.mazeMapRect,size=q.layout.length;
   maze.coordinateAction(id,(m.x+(column+.5)*m.width/size)/640,(m.y+(row+.5)*m.height/size)/640);
   tap(maze,id,c.mazeHeadingButtons.find(b=>b.heading===q.correct.heading).rect);tap(maze,id,c.mazeConfirmRect);
   assert.notEqual(maze.currentPlayer(id).doneAtMs,null);
  }
  assert.equal(maze.state.phase,'round_results');
  const poker=start('memory_poker',count),p=rules.games.memory_poker;poker.tick(p.memorySeconds*1000);
  for(const id of poker.state.participantIds){const r=p.cardGridRect;
   for(const col of [0,1])poker.coordinateAction(id,(r.x+(col+.5)*r.width/4)/640,(r.y+.5*r.height/4)/640);
   tap(poker,id,p.confirmRect);assert.equal(poker.currentPlayer(id).locked,true);
  }
 }
});

test('invalid poker category weights cannot reach the deal generator',()=>{
 for(const weights of [[0,0,100],Array(9).fill(0),[1,0,14,10,30,25,15,3,2],[0,0,15.5,9.5,30,25,15,3,2]]){
  const changed=structuredClone(rules);changed.games.memory_poker.dealCategoryWeights=weights;assert.throws(()=>validateGameRules(changed),/權重/);
 }
});

test('settled poker artwork orders printed ranks and highlights the requested cards for every category',async()=>{
 const {displayHand}=await import('../public/field-controls.mjs');
 const pairs=displayHand({name:'兩對',labels:['3♠','3♥','4♣','5♠','4♦']});
 assert.deepEqual(pairs.map(c=>c.rank),[3,3,4,4,5]);assert.equal(pairs.filter(c=>c.highlight).length,5);
 for(const [name,labels,expected] of [
  ['高牌',['A♥','2♠','3♦','8♣','J♠'],[14]],
  ['一對',['A♥','3♥','3♣','8♦','J♠'],[3,3]],
  ['三條',['3♠','3♥','3♦','8♣','J♠'],[3,3,3]],
  ['鐵支',['3♠','3♥','3♦','3♣','J♠'],[3,3,3,3]],
  ['順子',['A♣','2♥','3♠','4♦','5♥'],[2,3,4,5,14]],
  ['葫蘆',['3♠','3♥','3♦','8♣','8♠'],[3,3,3,8,8]],
  ['同花',['A♠','2♠','3♠','8♠','J♠'],[2,3,8,11,14]],
  ['同花順',['3♠','4♠','5♠','6♠','7♠'],[3,4,5,6,7]]
 ])assert.deepEqual(displayHand({name,labels}).filter(c=>c.highlight).map(c=>c.rank),expected);
 assert.deepEqual(displayHand(null),[]);
});
