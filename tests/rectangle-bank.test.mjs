import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rectangleQuestion} from '../src/rectangle-detective.mjs';
const {questions}=JSON.parse(readFileSync(new URL('../config/rectangle-bank.v2.json',import.meta.url),'utf8'));

// Independent geometry oracle. Only consider rectangles whose four sides exist
// in the unit-segment set; an interior gap does not invalidate an intact perimeter.
function geometry(q){
  const edges=[], set=new Set();
  const add=(x,y,r,b)=>{edges.push([x,y,r,b]);set.add([x,y,r,b].join());};
  q.horizontal.forEach((s,y)=>[...s].forEach((c,x)=>{if(c==='1') add(x,y,x+1,y);}));
  q.vertical.forEach((s,y)=>[...s].forEach((c,x)=>{if(c==='1') add(x,y,x,y+1);}));
  if(q.outline==='right-triangle') {
    assert.ok(edges.every(([x,y,r,b]) => x*q.rows<=y*q.cols && r*q.rows<=b*q.cols),'no segment outside triangle');
    // The only non-axial side has no parallel partner, so no tilted rectangle can close.
    edges.push([0,0,q.cols,q.rows]);
  }
  const frames=[];
  for(let y=0;y<q.rows;y++)for(let x=0;x<q.cols;x++)for(let b=y+1;b<=q.rows;b++)for(let r=x+1;r<=q.cols;r++){
    let whole=true;
    for(let i=x;i<r;i++)for(const j of [y,b])whole &&= set.has([i,j,i+1,j].join());
    for(let j=y;j<b;j++)for(const i of [x,r])whole &&= set.has([i,j,i,j+1].join());
    if(whole)frames.push([x,y,r,b].join());
  }
  const symmetries=[];
  for(const swap of [false,true]) for(const sx of [-1,1]) for(const sy of [-1,1]){
    const pt=(x,y)=>[sx*(swap?y:x),sy*(swap?x:y)];
    const points=edges.map(([x,y,r,b])=>[pt(x,y),pt(r,b)]);
    const ox=Math.min(...points.flat().map(p=>p[0])),oy=Math.min(...points.flat().map(p=>p[1]));
    symmetries.push(points.map(pair=>pair.map(([x,y])=>[x-ox,y-oy].join()).sort().join(':')).sort().join('|'));
  }
  return {frames,signature:symmetries.sort()[0]};
}

test('all 100 bank entries are reachable, distinct under rotation/reflection, independently counted and ordered by tier',()=>{
  const signatures=new Set(),ids=new Set(), sizes=[1,24,25,25,25];
  const bounds=[[36,36],[37,50],[51,65],[66,80],[81,99]];
  assert.equal(questions.length,100);
  for(let round=1;round<=5;round++){
    const pool=questions.filter(q=>q.round===round);assert.equal(pool.length,sizes[round-1]);
    for(const [i,stored] of pool.entries()){
      const q=rectangleQuestion(round,n=>{assert.equal(n,pool.length);return i;});
      assert.equal(q.bankId,stored.id);
      if(round===2) {
        const topRuns=q.horizontal[0].match(/1+/g);
        assert.equal(q.mapName,'U 字形');assert.equal(topRuns.length,2);
        assert.equal(q.horizontal.at(-1),'1'.repeat(q.cols));
      }
      if(round===3) assert.equal(q.outline,'right-triangle');
      assert.equal(q.horizontal.length,q.rows+1);assert.equal(q.vertical.length,q.rows);
      assert.ok(q.horizontal.every(s=>s.length===q.cols&&/^[01]+$/.test(s)));
      assert.ok(q.vertical.every(s=>s.length===q.cols+1&&/^[01]+$/.test(s)));
      const {frames,signature}=geometry(q);
      assert.deepEqual(frames.sort(),q.answers.map(rect=>rect.join()).sort(),q.bankId);
      assert.equal(frames.length,stored.total);
      assert.equal(q.answers.filter(([x,y,r,b])=>r-x===b-y).length,stored.squares);
      assert.ok(frames.length>=bounds[round-1][0]&&frames.length<=bounds[round-1][1]);
      assert.ok(!signatures.has(signature),'duplicate geometry '+q.bankId);signatures.add(signature);
      assert.ok(!ids.has(q.bankId));ids.add(q.bankId);
    }
  }
});

test('resumed v1 games keep the original round pools',()=>{
  assert.equal(rectangleQuestion(3,()=>0,'v1').mapName,'L 形');
  assert.equal(rectangleQuestion(3,()=>0,'v2').mapName,'直角三角形');
});
