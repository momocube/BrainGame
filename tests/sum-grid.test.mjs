import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {matchingRectangles,sumGridQuestion} from '../src/sum-grid.mjs';
import {illustratedTutorial} from '../public/tutorial-presentation.mjs';
import {sumGridBoardSvg} from '../public/sum-grid-board.mjs';
import {GameEngine} from '../src/game-engine.mjs';
import {createStageSnapshot} from '../src/stage-view.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../config/'+name,import.meta.url),'utf8'));
const rules=read('game-rules.v1.json'), zones={...read('player-zones.704.json'),profilePlan:read('player-layouts.704.json')};
const bank = JSON.parse(readFileSync(new URL('../config/sum-grid-bank.v2.json',import.meta.url),'utf8')).questions;
// Independent: enumerate by size and add every printed cell directly.
function oracle({cols,rows,cells,targetSum}) {
  const out=[];
  for(let h=1;h<=rows;h++) for(let w=1;w<=cols;w++)
    for(let y=0;y+h<=rows;y++) for(let x=0;x+w<=cols;x++){
      let sum=0;
      for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){const v=cells[j*cols+i];sum=v===null?NaN:sum+v;}
      if(sum===targetSum)out.push([x,y,x+w,y+h]);
    }
  return out;
}
test('all 100 playable questions match direct enumeration, including their borders and overlapping cells',()=>{
  assert.equal(bank.length,100);assert.equal(new Set(bank.map(q=>q.id)).size,100);
  for(let round=1;round<=5;round++) bank.filter(q=>q.round===round).forEach((src,i)=>{
    const q=sumGridQuestion(round,n=>{assert.equal(n,20);return i;});
    assert.equal(q.bankId,src.id);assert.equal(q.answers.length,src.count);
    assert.deepEqual(q.answers.toSorted(),src.answers.toSorted(),q.bankId);
    assert.deepEqual(q.answers.toSorted(),oracle(q).sort(),q.bankId);
  });
});
test('each revealed outline maps to the exact cells of a distinct solution across the whole bank',()=>{
  for(const q of bank){
    const svg=sumGridBoardSvg(q,matchingRectangles(q));
    const rects=[...svg.matchAll(/<rect class="sum-grid-match" x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g)];
    const coords=rects.map(m=>m.slice(1).map(Number)).map(([x,y,w,h])=>
      [Math.floor(x/80),Math.floor(y/80),Math.ceil((x+w)/80),Math.ceil((y+h)/80)]);
    assert.deepEqual(coords.sort(),oracle(q).sort(),q.id);
    const text=[...svg.matchAll(/<text x="(\d+)" y="(\d+)"[^>]*>(-?\d+)<\/text>/g)];
    const painted=text.map(([,x,y,n])=>[(Number(y)-41)/80*q.cols+(Number(x)-40)/80,Number(n)]);
    assert.deepEqual(painted,q.cells.flatMap((n,i)=>n===null?[]:[[i,n]]),q.id);
    assert.equal((svg.match(/fill="#183c48"/g)??[]).length,painted.length);
    assert.ok(!svg.includes('>null<')&&!sumGridBoardSvg(q).includes('sum-grid-match'));
  }
});
const play=(engine)=>{engine.selectGame('zero_sum_grid');engine.confirmGameSelection();engine.startAfterTutorial();engine.tick(3000);};
function first(seed,settings=rules){
  const engine=new GameEngine({rules:settings,zones,seedFactory:()=>seed});
  engine.startSession({initialPlayerCount:1});play(engine);return engine;
}
test('all twenty sets play five authored rounds without cross-draws; submissions and reveals match every source rectangle',()=>{
  const seen=new Set();
  for(let seed=1;seed<=300 && seen.size<20;seed++){
    const engine=first(seed),set=engine.state.currentRound.question.sumGridSet;
    if(seen.has(set))continue;seen.add(set);
    for(let round=1;round<=5;round++){
      const q=bank.find(q=>q.set===set&&q.round===round),stage=createStageSnapshot(engine,engine.rules,zones);
      assert.equal(stage.currentRound.round,round);assert.equal(stage.currentRound.question.bankId,q.id);
      assert.deepEqual(stage.currentRound.question.cells,q.cells);assert.equal(stage.currentRound.question.answers,undefined);
      for(const key of String(q.count))engine.act('P1',{key});engine.act('P1',{key:'confirm'});
      assert.equal(engine.state.phase,'round_results');const result=engine.state.results[0].answer;
      assert.equal(result.count,q.count);assert.deepEqual(result.blocks,q.answers);assert.equal(result.sumGridSet,set);
      engine.tick(5000);if(round<5)engine.tick(3000);
    }
    assert.equal(engine.state.phase,'lobby');play(engine);assert.notEqual(engine.state.currentRound.question.sumGridSet,set);
  }
  assert.equal(seen.size,20);
});
test('a paused or interrupted game retains its set and round; v1 saved sessions use their old bank',()=>{
  for(const legacy of [false,true]){
    const cfg=structuredClone(rules);if(legacy)cfg.games.zero_sum_grid.questionBank='v1';
    let engine=first(303,cfg);
    for(let i=0;i<2;i++){engine.finishRound('deadline');engine.tick(5000);engine.tick(3000);}
    const current=structuredClone(engine.state.currentRound.question);
    engine.pause();engine.resume();engine.tick(3000);assert.deepEqual(engine.state.currentRound.question,current);
    engine=new GameEngine({rules,zones,initialState:structuredClone(engine.state),seedFactory:()=>765});
    assert.equal(engine.state.phase,'tutorial');engine.startAfterTutorial();engine.tick(3000);
    assert.equal(engine.state.currentRound.round,3);
    if(legacy){assert.equal(engine.rules.games.zero_sum_grid.questionBank,'v1');assert.match(engine.state.currentRound.question.bankId,/^SG3-/);}
    else assert.deepEqual(engine.state.currentRound.question,current);
  }
});
test('holes stop a rectangle, zero remains a tile, and a later negative can bring the sum back to target',()=>{
  const row={cols:5,rows:1,cells:[5,-2,0,null,3],targetSum:3};
  assert.deepEqual(matchingRectangles(row).sort(),[[0,0,2,1],[0,0,3,1],[4,0,5,1]].sort());
  assert.deepEqual(matchingRectangles({...row,targetSum:0}),[[2,0,3,1]]);
  assert.deepEqual(matchingRectangles({cols:2,rows:2,cells:[1,null,1,-1],targetSum:1}).sort(),[[0,0,1,1],[0,1,1,2]].sort());
});
test('teaching board has exactly the illustrated row, column and single cell; corners cannot wrap',()=>{
  const q={cols:3,rows:2,cells:[1,2,6,2,5,3],targetSum:3};
  assert.deepEqual(matchingRectangles(q).sort(),[[0,0,2,1],[0,0,1,2],[2,1,3,2]].sort());
  assert.deepEqual(matchingRectangles({...q,cells:[1,8,8,8,2,8]}),[]);
  const story=illustratedTutorial('zero_sum_grid',{questionMode:'target_sum_rectangles'});
  assert.deepEqual(story.frames.map(f=>(f.svg.match(/class="sum-grid-match"/g)||[]).length),[1,2,3]);
});
test('entire board, inner squares, horizontal and vertical strips count separately',()=>{
  const q={cols:4,rows:4,cells:Array(16).fill(1),targetSum:4};
  assert.equal(matchingRectangles(q).length,17); // 4 rows + 4 columns + 9 squares
  assert.deepEqual(matchingRectangles({...q,targetSum:16}),[[0,0,4,4]]);
  assert.deepEqual(matchingRectangles({...q,targetSum:17}),[]);
});
