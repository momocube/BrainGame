import fs from 'node:fs';import assert from 'node:assert/strict';import test from 'node:test';
import {GameEngine,evaluateFiveCardHand}from'../src/game-engine.mjs';import{variedPokerDeal}from'../src/poker-deal.mjs';import{validateGameRules}from'../src/game-rules.mjs';import{createStageSnapshot}from'../src/stage-view.mjs';import{getGameTutorial}from'../public/tutorial-content.mjs';
const rules=JSON.parse(fs.readFileSync(new URL('../config/game-rules.v1.json',import.meta.url)));
const zones={...JSON.parse(fs.readFileSync(new URL('../config/player-zones.704.json',import.meta.url))),profilePlan:JSON.parse(fs.readFileSync(new URL('../config/player-layouts.704.json',import.meta.url)))};
const start=(game,count=4)=>{const e=new GameEngine({rules,zones,seedFactory:()=>704});e.startSession({initialPlayerCount:count});e.selectGame(game);e.confirmGameSelection();e.startAfterTutorial();e.tick(3000);return e;};
const overlap=(a,b)=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height;
test('four controls surround each model, avoid input areas and every player rotates exactly 90 degrees',()=>{
 validateGameRules(rules);
 for(const game of ['cube_count','solid_puzzle']){
  const c=rules.games[game],m=c.modelRect,controls=Object.fromEntries(c.modelRotateButtons.map(x=>[x.direction,x.rect]));
  assert.ok(controls.left.x+controls.left.width<=m.x);assert.ok(controls.right.x>=m.x+m.width);assert.ok(controls.up.y+controls.up.height<=m.y);assert.ok(controls.down.y>=m.y+m.height);
  for(const b of c.modelRotateButtons)for(const r of [m,c.numericEntryRect,c.numericKeypadRect,c.choiceGridRect,c.confirmRect].filter(Boolean))assert.ok(!overlap(b.rect,r));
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
 const poker=getGameTutorial('memory_poker',rules.games.memory_poker).steps.join('');assert.match(poker,/不顯示公共牌/);assert.match(poker,/3 張公共牌/);assert.match(poker,/選 2 個位置/);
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

test('invalid poker category weights cannot reach the deal generator',()=>{
 for(const weights of [[0,0,100],Array(9).fill(0),[1,0,14,10,30,25,15,3,2],[0,0,15.5,9.5,30,25,15,3,2]]){
  const changed=structuredClone(rules);changed.games.memory_poker.dealCategoryWeights=weights;assert.throws(()=>validateGameRules(changed),/權重/);
 }
});
