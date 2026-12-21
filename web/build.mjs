import fs from 'node:fs';
import path from 'node:path';
import {build} from 'esbuild';
import sharp from 'sharp';
import {fileURLToPath} from 'node:url';

const here=fileURLToPath(new URL('.',import.meta.url));
const root=path.resolve(here,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const out=path.join(root,'out/web');
const icons={}, pieces={}, banks={};
for(const file of fs.readdirSync(path.join(root,'public/icons'))){
  if(!/^0[1-9]_/.test(file)||file.includes('rectangle')) continue;
  const art=await sharp(path.join(root,'public/icons',file)).trim().resize(512,512,{fit:'inside'}).webp({quality:91}).toBuffer();
  icons[Number(file.slice(0,2))]='data:image/webp;base64,'+art.toString('base64');
}
for(let i=1;i<=100;i++){
  const n=String(i).padStart(3,'0');
  for(const id of 'ABCDEF'){
    const file='public/spatial-bank/v2/solid_puzzle/P'+n+'/piece-'+id+'.png';
    pieces['SP-'+n+id]='data:image/png;base64,'+fs.readFileSync(path.join(root,file),'base64');
  }
}
for(const dir of ['config','config/spatial-bank']){
  for(const file of fs.readdirSync(path.join(root,dir))){
    if(/^(maze-locate|rectangle-bank|sum-grid-bank|slitherlink-bank|cube_count|solid_puzzle).*\.json$/.test(file)){
      banks[file]=JSON.parse(read(dir+'/'+file));
    }
  }
}
// Supply the original synchronous question loaders with only the game data.
// The file URL is a lookup key. Nothing is fetched at runtime.
const browser={
  name:'offline',
  setup(b){
    b.onResolve({filter:/^node:(fs|url|crypto)$/},args=>({path:args.path==='node:crypto'?path.join(here,'random.mjs') : path.join(here,'data.mjs')}));
    b.onResolve({filter:/^game-media$/},()=>({path:'media',namespace:'embedded'}));
    b.onLoad({filter:/.*/,namespace:'embedded'},()=>({contents:JSON.stringify({icons,pieces,banks}),loader:'json'}));
  }
};
const {outputFiles}=await build({entryPoints:[path.join(here,'app.mjs')],bundle:true,platform:'browser',target:'es2022',
  format:'iife',charset:'utf8',write:false,minify:true,plugins:[browser],
  define:{'import.meta.url':'"file:///src/module.mjs"','process.hrtime.bigint':'browserClock'},
  inject:[path.join(here,'clock.mjs')]});
const html=read('web/index.html').replace('/*style*/',()=>read('web/style.css'))
  .replace('/*app*/',()=>outputFiles[0].text.replace(/<\/script/gi,'<\\/script'))
  .replace('<!--license-->',()=> '<!-- es-toolkit SHA-256\n'+read('web/node_modules/es-toolkit/LICENSE')+'-->');
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'index.html'),html);
console.log(path.join(out,'index.html'),Buffer.byteLength(html),'bytes');

