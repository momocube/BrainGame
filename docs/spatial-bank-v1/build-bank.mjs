// Offline editorial tool. No runtime dependency or change to the game.
import fs from 'node:fs';
import {cubeColumnsAreReadable} from '../../src/cube-visibility.mjs';
const dir=new URL('./',import.meta.url);
const save=(f,v)=>fs.writeFileSync(new URL(f,dir),v);
const N=(n)=>Array.from({length:n},(_,i)=>i);
let seed=7041207;
function rnd(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n);}
const pick=a=>a[rnd(a.length)], sum=a=>a.reduce((x,y)=>x+y,0);
const sub=(a,b)=>a.map((v,i)=>v-b[i]), add=(a,b)=>a.map((v,i)=>v+b[i]);
const axes=[0,1,2], dirs=axes.flatMap(k=>[-1,1].map(v=>axes.map(i=>i===k?v:0)));
const box=d=>N(d[0]).flatMap(x=>N(d[1]).flatMap(y=>N(d[2]).map(z=>[x,y,z])));
const cmp=(a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2];
const key=a=>a.map(p=>p.join(',')).sort().join(';');
const dims=a=>axes.map(k=>Math.max(...a.map(p=>p[k]))+1);
const norm=a=>{const m=axes.map(k=>Math.min(...a.map(p=>p[k])));return a.map(p=>sub(p,m)).sort(cmp);};
const rotations=[];
for(const perm of [[0,1,2],[1,2,0],[2,0,1],[1,0,2],[2,1,0],[0,2,1]]){
  const parity=perm.reduce((n,a,i)=>n+perm.slice(i+1).filter(b=>a>b).length,0)%2?-1:1;
  for(const i of [-1,1])for(const j of [-1,1])rotations.push(p=>[p[perm[0]]*i,p[perm[1]]*j,p[perm[2]]*i*j*parity]);
}
const forms=a=>[...new Map(rotations.map(f=>{const q=norm(a.map(f));return [key(q),q];})).values()];
const canon=a=>forms(a).map(key).sort()[0];
function connected(a){
  const s=new Set(a.map(String)), stack=[a[0]];s.delete(String(a[0]));
  while(stack.length){const p=stack.pop();for(const d of dirs){const q=add(p,d);if(s.delete(String(q)))stack.push(q);}}
  return s.size===0;
}
const shapes={1:[[[0,0,0]]]}; 
for(let n=2;n<=6;n++){
  const bank=new Map();
  for(const s of shapes[n-1]){const used=new Set(s.map(String));const tested=new Set();
    for(const p of s)for(const d of dirs){const q=add(p,d);if(used.has(String(q))||tested.has(String(q)))continue;tested.add(String(q));
      const a=norm([...s,q]),k=canon(a);if(!bank.has(k))bank.set(k,a);}}
  shapes[n]=[...bank.values()];
}
const catalog=Object.fromEntries([4,5,6].map(n=>[n,shapes[n].map(a=>({k:canon(a),ori:forms(a)}))]));
const bands=['easy','medium','hard'], qty=[30,40,30], D=[[3,3,2],[3,3,3],[4,3,3]];
const camera={projection:'orthographic',azimuthDegrees:45,elevationDegrees:35,orbitStepDegrees:90};
const cam=(az,el)=>{az*=Math.PI/180;el*=Math.PI/180;return [Math.cos(az)*Math.cos(el),Math.sin(az)*Math.cos(el),Math.sin(el)];};
const eye=cam(45,35), orbit=[35,-55].flatMap(e=>[45,135,225,315].map(a=>cam(a,e)));
function see(p,model,c){const o=p.map(x=>x+.5);return !model.some(b=>{const lo=[],hi=[];for(const k of axes){const t=(b[k]-o[k])/c[k],u=(b[k]+1-o[k])/c[k];lo.push(Math.min(t,u));hi.push(Math.max(t,u));}return Math.min(...hi)>Math.max(0,...lo)+1e-7;});}
const holesSeen=new Set(),pieceUses=new Map(),puzzles=[];
for(let level=0;level<3;level++)for(let i=0;i<qty[level];i++){
  const target=D[level],full=box(target),volume=level===0?4:level===1?(i%4===0?4:5):(i%3===0?5:6);
  const shapeType=level===0?['平面缺角','直立缺口','跨層轉折'][i%3]:level===1?['跨層轉折','直立缺口','平面缺角','跨層轉折'][i%4]:'跨層轉折';
  const pool=catalog[volume].map(s=>({...s,usable:s.ori.filter(o=>dims(o).every((x,j)=>x<=target[j]))})).filter(s=>s.usable.length);
  let best=null;
  for(let attempt=0;attempt<2200;attempt++){
    if(best && attempt===900)break;
    const s=pick(pool),o=pick(s.usable),ds=dims(o),kind=ds[2]===1?'平面缺角':Math.min(...ds)===1?'直立缺口':'跨層轉折';if(kind!==shapeType&&(attempt<900||level===2))continue;
    const delta=target.map((n,k)=>rnd(n-ds[k]+1)),missing=o.map(p=>add(p,delta)).sort(cmp),set=new Set(missing.map(String));
    const remaining=full.filter(p=>!set.has(String(p)));if(!connected(remaining))continue;
    if(!missing.every(p=>dirs.some(d=>{let q=p;while(q.every((n,k)=>n>=0&&n<target[k])){if(!set.has(String(q)))return false;q=add(q,d);}return true;})))continue;
    const vis=missing.filter(p=>see(p,remaining,eye)).length;
    if(vis<(level===0?(attempt<1850?volume-1:2):level===1?2:1)||!missing.every(p=>orbit.some(c=>see(p,remaining,c))))continue;
    const mk=canon(remaining);if(holesSeen.has(mk))continue;
    const score=(pieceUses.get(level+s.k)||0)*3+Math.abs(vis-(level===0?volume:level===1?volume-1:Math.ceil(volume/2)))+rnd(4)*.25;
    if(!best||score<best.score)best={s,missing,mk,vis,score,kind};
    if(score===0)break;
  }
  if(!best)throw Error('no puzzle '+level+'/'+i);
  const {s,missing,mk}=best;holesSeen.add(mk);pieceUses.set(level+s.k,(pieceUses.get(level+s.k)||0)+1);
  const orderedDims=o=>dims(o).sort((a,b)=>a-b),sd=orderedDims(norm(missing));
  const mirrorKey=level===2?canon(missing.map(([x,y,z])=>[-x,y,z])):null;
  const others=pool.filter(p=>p.k!==s.k).map(p=>({p,rank:(p.k===mirrorKey?-5:0)+sum(orderedDims(p.usable[0]).map((x,j)=>Math.abs(x-sd[j])))*(level===2?4:level)+rnd(100)/100})).sort((a,b)=>a.rank-b.rank).slice(0,5).map(t=>t.p);
  const correctIndex=(puzzles.length*5+Math.floor(puzzles.length/6))%6;others.splice(correctIndex,0,s);
  const id='P'+String(puzzles.length+1).padStart(3,'0'),choices=others.map((p,j)=>{
    const scores=p.usable.map(o=>o.filter(cell=>see(cell,o.filter(v=>v!==cell),eye)).length),best=Math.max(...scores);
    return {id:'ABCDEF'[j],cells:pick(p.usable.filter((o,i)=>scores[i]===best))};
  });
  puzzles.push({id,difficulty:bands[level],family:best.kind,kind:'rotatable_notch',target,volume,missing,choices,correctId:choices[correctIndex].id});
}
function convex(indices,n){
  if(!indices.length)return false;
  for(const swap of [false,true]){const lines=new Map();
    for(const i of indices){const x=i%n,y=Math.floor(i/n),a=swap?y:x,b=swap?x:y;const line=lines.get(a)||[];line.push(b);lines.set(a,line);}
    for(const l of lines.values())if(Math.max(...l)-Math.min(...l)+1!==l.length)return false;}
  return connected(indices.map(i=>[i%n,Math.floor(i/n),0]));
}
const cubeSeen=new Set(),cubes=[];
for(let level=0;level<3;level++)for(let i=0;i<qty[level];i++){
  const n=3+level,maxHeight=[3,4,6][level],kind=i%4;
  let q;
  for(let attempt=0;attempt<3000&&!q;attempt++){
    const maxZ=[2+rnd(2),3+rnd(2),4+rnd(3)][level],heights=Array(n*n).fill(1);
    for(let z=2;z<=maxZ;z++){
      let pool=N(n*n).filter(j=>heights[j]===z-1);
      const limit=z===maxZ?Math.min(pool.length,kind===0?1:kind===1?2+rnd(n-1):kind===2?4+rnd(4):3+rnd(4)):Math.max(4,Math.floor(pool.length*(.55+rnd(40)/100)));
      while(pool.length>limit){const movable=pool.filter(j=>convex(pool.filter(k=>k!==j),n));if(!movable.length)break;const drop=pick(movable);pool=pool.filter(k=>k!==drop);}
      pool.forEach(j=>heights[j]++);
    }
    const top=N(n*n).filter(j=>heights[j]===maxZ),xs=top.map(j=>j%n),ys=top.map(j=>Math.floor(j/n)),w=Math.max(...xs)-Math.min(...xs)+1,h=Math.max(...ys)-Math.min(...ys)+1;
    const actual=top.length===1?0:Math.min(w,h)===1?1:top.length===w*h?2:3;if(actual!==kind)continue;
    const total=sum(heights);if(total< [11,24,55][level]||total>[23,54,115][level])continue;
    if(!cubeColumnsAreReadable(heights,n,n,[45,135,225,315],35)||!cubeColumnsAreReadable(heights,n,n,[45,165,285],35))continue;
    const model=heights.flatMap((v,j)=>N(v).map(z=>[j%n,Math.floor(j/n),z])),k=canon(model);if(cubeSeen.has(k))continue;cubeSeen.add(k);
    q={id:'C'+String(cubes.length+1).padStart(3,'0'),difficulty:bands[level],family:['單格峰頂','直線稜脊','矩形平台','轉折平台'][kind],cols:n,rows:n,maxHeight,heights,total,layers:N(maxZ).map(z=>heights.filter(h=>h>z).length)};
  }
  if(!q)throw Error('no count '+level+'/'+i);cubes.push(q);
}
for(const [gameId,questions] of [['solid_puzzle',puzzles],['cube_count',cubes]]){
  const contents=JSON.stringify({bankVersion:1,gameId,camera,questions},null,0)
    .replace('"questions":[','"questions":[\n').replaceAll('},{"id":"P','},\n{"id":"P').replaceAll('},{"id":"C0','},\n{"id":"C0');
  save(gameId+'.json',contents+'\n');
}
console.log('Wrote',puzzles.length,cubes.length);
