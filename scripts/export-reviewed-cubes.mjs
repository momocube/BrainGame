// Rebuild the 100 approved cube models. Run from the project root, then run
// python scripts/rasterize-reviewed-cubes.py. No graphics dependencies at runtime.
import fs from 'node:fs';
import path from 'node:path';
import { createIsometricSvg } from '../public/isometric-model.mjs';

function element(name) {
  const attrs = new Map(name === 'svg' ? [['xmlns','http://www.w3.org/2000/svg']] : []);
  const children = [];
  return { setAttribute: (k,v) => attrs.set(k,v), append: n => children.push(n),
    toString: () => '<'+name+' '+[...attrs].map(([k,v])=>k+'="'+v+'"').join(' ')+'>'+children.join('')+'</'+name+'>' };
}

const {questions} = JSON.parse(fs.readFileSync('config/spatial-bank/cube_count.v2.json'));
for (const q of questions) {
  const scratch = path.join('tmp/reviewed-cubes', q.id);
  const dest = path.join('public/spatial-bank/v2/cube_count', q.id);
  fs.mkdirSync(scratch,{recursive:true}); fs.mkdirSync(dest,{recursive:true});
  const cells = q.heights.flatMap((h,i) => Array.from({length:h},(_,z)=>[i%q.cols,Math.floor(i/q.cols),z]));
  const frames = [];
  for (let a=0;a<4;a++) for (let e=0;e<4;e++) {
    const azimuthDegrees=45+90*a, elevationDegrees=30+90*e, name='v'+a+'-'+e;
    const svg=createIsometricSvg(cells,{bounds:[q.cols,q.rows,q.maxHeight], azimuthDegrees,elevationDegrees,
      viewWidth:440,viewHeight:288,margin:16,edgeWidth:1.1},element);
    fs.writeFileSync(path.join(scratch,name+'.svg'),String(svg));
    frames.push({azimuthDegrees,elevationDegrees,image:name+'.png'});
  }
  fs.writeFileSync(path.join(dest,'views.json'),JSON.stringify({id:q.id,initial:'v0-0.png',frames})+'\n');
}
