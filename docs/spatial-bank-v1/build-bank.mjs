// Offline editorial tool. No runtime dependency or change to the game.
import fs from 'node:fs';
import {cubeColumnsAreReadable} from '../../src/cube-visibility.mjs';
const dir=new URL('./',import.meta.url);
const save=(f,v)=>fs.writeFileSync(new URL(f,dir),v);
const N=(n)=>Array.from({length:n},(_,i)=>i);
// RNG state at the start of the original cube-count bank.
let seed=564316235;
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
const bands=["easy","medium","hard"],qty=[30,40,30];
const camera={projection:"orthographic",azimuthDegrees:45,elevationDegrees:35,orbitStepDegrees:90};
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
for(const [gameId,questions] of [['cube_count',cubes]]){
  const contents=JSON.stringify({bankVersion:1,gameId,camera,questions},null,0)
    .replace('"questions":[','"questions":[\n').replaceAll('},{"id":"P','},\n{"id":"P').replaceAll('},{"id":"C0','},\n{"id":"C0');
  save(gameId+'.json',contents+'\n');
}
console.log('Wrote',cubes.length,'cube-count questions.');
