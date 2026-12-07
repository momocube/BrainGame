import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {svg,eachBox,dims,sharedScale} from './illustrate.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)), scratch=path.join(root,'tmp/spatial-source'),bundle=path.join(root,'public/spatial-bank/v1');
const load=f=>JSON.parse(fs.readFileSync(new URL(f+'.json',import.meta.url)));
for(const game of ['cube_count','solid_puzzle']){
 const b=load(game),p=game==='solid_puzzle';
 fs.mkdirSync(path.join(root,'config/spatial-bank'),{recursive:true});fs.writeFileSync(path.join(root,'config/spatial-bank',game+'.v1.json'),JSON.stringify(b)+'\n');
 for(const q of b.questions){
 const dir=path.join(scratch,game,q.id),dest=path.join(bundle,game,q.id);fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(dest,{recursive:true});
 const write=(name,v)=>fs.writeFileSync(path.join(dir,name+'.svg'),v);
 const d=p?q.target:[q.cols,q.rows,Math.max(...q.heights)],all=eachBox(d),missing=new Set((q.missing||[]).map(String)),model=p?all.filter(x=>!missing.has(String(x))):all.filter(([x,y,z])=>z<q.heights[x+y*q.cols]);
 const frames=[];
 for(let a=0;a<4;a++)for(let e=0;e<4;e++){
 const az=45+a*90,el=35+e*90,opts={az,el,w:440,h:288,m:8},v='v'+a+'-'+e;
 write(v,svg(model,d,{...opts,guide:p}));if(p)write('fit-'+v,svg(all,d,{...opts,guide:false,highlight:q.missing}));
 frames.push({azimuthDegrees:az,elevationDegrees:el,image:v+'.png',...(p?{assembled:'fit-'+v+'.png'}:{})});
 }
 if(p){const ds=q.choices.map(c=>dims(c.cells)),scale=sharedScale(ds,145,94,5);for(const [i,c] of q.choices.entries())write('piece-'+c.id,svg(c.cells,ds[i],{w:145,h:94,scale,guide:false}));}
 fs.writeFileSync(path.join(dest,'views.json'),JSON.stringify({id:q.id,difficulty:q.difficulty,initial:'v0-0.png',frames,...(p?{pieces:q.choices.map(c=>({id:c.id,image:'piece-'+c.id+'.png'}))}:{})},null,2)+'\n');
 }
}
console.log('All 200 folders authored. Rasterize with rasterize.py.');
