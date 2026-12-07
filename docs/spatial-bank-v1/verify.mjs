// Check the frozen banks, independently of the offline item generator.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {cubeColumnsAreReadable} from '../../src/cube-visibility.mjs';
const read=f=>JSON.parse(fs.readFileSync(new URL(f,import.meta.url)));
const xyz=[0,1,2],rng=n=>Array.from({length:n},(_,i)=>i),normalize=a=>{const low=xyz.map(i=>Math.min(...a.map(p=>p[i])));return a.map(p=>p.map((v,k)=>v-low[k]).join(',')).sort().join(';');};
function orientations(cells){
 const queue=[cells],keys=new Set();
 while(queue.length){const a=queue.pop(),k=normalize(a);if(keys.has(k))continue;keys.add(k);
   queue.push(a.map(([x,y,z])=>[x,-z,y]),a.map(([x,y,z])=>[-y,x,z]));}return keys;
}
const directions=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const box=d=>rng(d[0]).flatMap(x=>rng(d[1]).flatMap(y=>rng(d[2]).map(z=>[x,y,z])));
function checkConnected(a){const s=new Set(a.map(String)),st=[a[0]];assert.equal(s.size,a.length);s.delete(String(a[0]));while(st.length){const p=st.pop();for(const v of directions){const next=p.map((n,i)=>n+v[i]);if(s.delete(String(next)))st.push(next);}}assert.equal(s.size,0);}
function inBox(p,d){return p.length===3&&p.every((v,i)=>Number.isInteger(v)&&v>=0&&v<d[i]);}
for(const game of ['solid_puzzle','cube_count']){
 const bank=read(game+'.json'),seen=new Set();assert.equal(bank.questions.length,100);assert.deepEqual(bank.camera,{projection:'orthographic',azimuthDegrees:45,elevationDegrees:game==='solid_puzzle'?30:35,orbitStepDegrees:90});
 bank.questions.forEach((q,i)=>{
   const l=game==='solid_puzzle'?(i%10<3?0:i%10<7?1:2):i<30?0:i<70?1:2,lv=['easy','medium','hard'][l],pz=game==='solid_puzzle';assert.equal(q.difficulty,lv);assert.equal(q.id,(pz?'P':'C')+String(i+1).padStart(3,'0'));let cells;
   if(pz){const round=i%10+1, band=read('../../config/game-rules.v1.json').games.solid_puzzle.difficultyBands[round-1];
     const d=band.targetDimensions, layers=[2,2,2,3,3,3,3,3,4,4][round-1];
     assert.equal(q.set,Math.floor(i/10)+1); assert.equal(q.round,round);
     assert.deepEqual(q.target,d); if(round>=8)assert.deepEqual(d,[4,4,4]);
     assert.equal(q.missing.length,q.volume); assert.equal(q.volume,round+3);
     assert.equal(q.volume,band.missingCubesMin); assert.equal(q.volume,band.missingCubesMax);
     assert.equal(q.layers,layers); assert.equal(new Set(q.missing.map(p=>p[2])).size,layers);
     assert.ok(q.missing.every(p=>inBox(p,d)));checkConnected(q.missing);
     const hole=new Set(q.missing.map(String));cells=box(d).filter(p=>!hole.has(String(p)));checkConnected(cells);
     assert.ok(q.missing.every(p=>directions.some(v=>{let t=p;while(inBox(t,d)){if(!hole.has(String(t)))return false;t=t.map((n,k)=>n+v[k]);}return true;})));
     const fits=[],choiceKinds=new Set(),h=normalize(q.missing);
     assert.deepEqual(q.choices.map(v=>v.id),[...'ABCDEF']);
     for(const c of q.choices){assert.equal(new Set(c.cells.map(p=>p[2])).size,q.layers);assert.equal(c.cells.length,q.volume);assert.ok(c.cells.every(p=>inBox(p,d)));checkConnected(c.cells);
       const os=orientations(c.cells);choiceKinds.add([...os].sort()[0]);if(os.has(h))fits.push(c.id);}
     assert.equal(choiceKinds.size,6);assert.deepEqual(fits,[q.correctId]);
     const holeCells=new Set(h.split(';'));
     const layerProfile=cells=>cells.reduce((counts,cell)=>{
       const z=Number(cell.split(',')[2]); counts[z]=(counts[z]??0)+1; return counts;
     },[]).join(',');
     const profile=layerProfile([...holeCells]);
     const lookalikes=q.choices.filter(c=>c.id!==q.correctId && [...orientations(c.cells)].some(view=>{
       const cells=view.split(';');
       return cells.filter(cell=>holeCells.has(cell)).length===q.volume-1 &&
         (round!==10 || layerProfile(cells)===profile);
     }));
     assert.ok(lookalikes.length >= [0,0,1,1,2,2,3,3,4,5][round-1],q.id+' distractor similarity');
   }else{
     const n=l+3;assert.equal(q.rows,n);assert.equal(q.cols,n);assert.equal(q.heights.length,n*n);assert.equal(q.maxHeight,[3,4,6][l]);assert.ok(q.heights.every(v=>Number.isInteger(v)&&v>0&&v<=q.maxHeight));
     cells=box([n,n,q.maxHeight]).filter(([x,y,z])=>z<q.heights[y*n+x]);assert.equal(cells.length,q.total);assert.ok(q.total<=150);
     const counts=[];for(const z of rng(Math.max(...q.heights))){const layer=cells.filter(p=>p[2]===z);checkConnected(layer);counts.push(layer.length);
       for(const ax of [0,1])for(const v of rng(n)){const line=layer.filter(p=>p[ax]===v).map(p=>p[1-ax]);if(line.length)assert.equal(Math.max(...line)-Math.min(...line)+1,line.length);}}
     assert.deepEqual(counts,q.layers);assert.ok(cubeColumnsAreReadable(q.heights,n,n,[45,135,225,315],35));}
   const canonical=[...orientations(cells)].sort()[0];assert.ok(!seen.has(canonical),q.id+' duplicates another model');seen.add(canonical);
 });
 console.log(game+': 100 distinct models; 30 / 40 / 30; all answers and geometric checks passed.');
}
const encoded=fs.readFileSync(new URL('題庫預覽.html',import.meta.url),'utf8').match(/<script type="application\/json" id="bank">([^<]+)<\/script>/);
assert.deepEqual(JSON.parse(encoded[1]),['solid_puzzle','cube_count'].map(g=>read(g+'.json')));
console.log('Offline viewer matches both source banks.');

const review=fs.readFileSync(new URL('立體拼圖審題本.html',import.meta.url),'utf8');
const {questions}=JSON.parse(review.match(/<script id="bank" type="application\/json">([^<]+)<\/script>/)[1]);
const live=read('../../config/spatial-bank/solid_puzzle.v1.json');
assert.deepEqual(live,read('solid_puzzle.json'));
questions.forEach((q,i)=>{
 const row=live.questions[i];
 assert.equal(row.reviewId,q.id);
 for(const field of ['set','round','kind','target','volume','missing','choices','correctId'])assert.deepEqual(row[field],q[field]);
});
console.log('All 100 live puzzles and solutions match the approved review.');
