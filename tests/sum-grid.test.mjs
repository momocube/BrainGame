import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {matchingRectangles,sumGridQuestion} from '../src/sum-grid.mjs';
import {illustratedTutorial} from '../public/tutorial-presentation.mjs';
import {sumGridBoardSvg} from '../public/sum-grid-board.mjs';
const bank = JSON.parse(readFileSync(new URL('../config/sum-grid-bank.v1.json',import.meta.url),'utf8')).questions;
// Independent: enumerate by size and add every printed cell directly.
function oracle({cols,rows,cells,targetSum}) {
  const out=[];
  for(let h=1;h<=rows;h++) for(let w=1;w<=cols;w++)
    for(let y=0;y+h<=rows;y++) for(let x=0;x+w<=cols;x++){
      let sum=0;
      for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)sum+=cells[j*cols+i];
      if(sum===targetSum)out.push([x,y,x+w,y+h]);
    }
  return out;
}
test('all 100 playable questions match direct enumeration, including their borders and overlapping cells',()=>{
  assert.equal(bank.length,100);assert.equal(new Set(bank.map(q=>q.id)).size,100);
  for(let round=1;round<=5;round++) bank.filter(q=>q.round===round).forEach((src,i)=>{
    const q=sumGridQuestion(round,n=>{assert.equal(n,20);return i;});
    assert.equal(q.bankId,src.id);assert.equal(q.answers.length,src.count);
    assert.deepEqual(q.answers.sort(),oracle(q).sort(),q.bankId);
  });
});
test('each revealed outline maps to the exact cells of a distinct solution across the whole bank',()=>{
  for(const q of bank){
    const svg=sumGridBoardSvg(q,matchingRectangles(q));
    const rects=[...svg.matchAll(/<rect class="sum-grid-match" x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g)];
    const coords=rects.map(m=>m.slice(1).map(Number)).map(([x,y,w,h])=>
      [Math.floor(x/80),Math.floor(y/80),Math.ceil((x+w)/80),Math.ceil((y+h)/80)]);
    assert.deepEqual(coords.sort(),oracle(q).sort(),q.id);
    assert.ok(!sumGridBoardSvg(q).includes('sum-grid-match'));
  }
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
