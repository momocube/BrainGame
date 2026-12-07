import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {svg,eachBox} from './illustrate.mjs';
import {createIsometricSvg} from '../../public/isometric-model.mjs';
function svgElement(name) {
 const attributes = new Map(), children = [];
 if (name === 'svg') attributes.set('xmlns', 'http://www.w3.org/2000/svg');
 return {
  setAttribute(key, value) { attributes.set(key, value); },
  append(child) { children.push(child); },
  toString() {
   const attrs = [...attributes].map(([k,v]) => k+'="'+v+'"').join(' ');
   return '<'+name+' '+attrs+'>'+children.join('')+'</'+name+'>';
  }
 };
}
const root=fileURLToPath(new URL('../../',import.meta.url)), scratch=path.join(root,'tmp/spatial-source'),bundle=path.join(root,'public/spatial-bank/v1');
const load=f=>JSON.parse(fs.readFileSync(new URL(f+'.json',import.meta.url)));
const games = process.argv.slice(2);
for(const game of games.length ? games : ['cube_count','solid_puzzle']){
 if(!['cube_count','solid_puzzle'].includes(game)) throw Error('Unknown game: '+game);
 const b=load(game),p=game==='solid_puzzle';
 fs.mkdirSync(path.join(root,'config/spatial-bank'),{recursive:true});fs.writeFileSync(path.join(root,'config/spatial-bank',game+'.v1.json'),JSON.stringify(b)+'\n');
 for(const q of b.questions){
 const dir=path.join(scratch,game,q.id),dest=path.join(bundle,game,q.id);fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(dest,{recursive:true});
 const write=(name,v)=>fs.writeFileSync(path.join(dir,name+'.svg'),v);
 const d=p?q.target:[q.cols,q.rows,Math.max(...q.heights)],all=eachBox(d),missing=new Set((q.missing||[]).map(String)),model=p?all.filter(x=>!missing.has(String(x))):all.filter(([x,y,z])=>z<q.heights[x+y*q.cols]);
 const frames=[];
 for(let a=0;a<4;a++)for(let e=0;e<4;e++){
 const az=45+a*90,el=b.camera.elevationDegrees+e*90,opts={az,el,w:440,h:288,m:8},v='v'+a+'-'+e;
 if(p){
  const view={bounds:d,azimuthDegrees:az,elevationDegrees:el,viewWidth:440,viewHeight:288,margin:16,edgeWidth:1.1,outlineBounds:true};
  write(v,String(createIsometricSvg(model,view,svgElement)));
  write('fit-'+v,String(createIsometricSvg(all,{...view,highlight:missing},svgElement)));
 } else write(v,svg(model,d,opts));
 frames.push({azimuthDegrees:az,elevationDegrees:el,image:v+'.png',...(p?{assembled:'fit-'+v+'.png'}:{})});
 }
 if(p) for(const c of q.choices){
  write('piece-'+c.id,String(createIsometricSvg(c.cells,{azimuthDegrees:-55,elevationDegrees:30,viewWidth:145,viewHeight:94,margin:8,edgeWidth:1.2},svgElement)));
 }
 fs.writeFileSync(path.join(dest,'views.json'),JSON.stringify({id:q.id,difficulty:q.difficulty,initial:'v0-0.png',frames,...(p?{pieces:q.choices.map(c=>({id:c.id,image:'piece-'+c.id+'.png'}))}:{})},null,2)+'\n');
 }
}
console.log('SVG export complete. Rasterize with rasterize.py.');
