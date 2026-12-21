// Generate a static edition. Only the assets and modules needed by the
// browser are published; never include venue data or operator session files.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const out = path.join(root, 'out/pages');
const at = (...parts) => path.join(root, ...parts);
const put = (name, value) => { const file = path.join(out,name); fs.mkdirSync(path.dirname(file), {recursive:true}); fs.writeFileSync(file,value); };
const copy = (from,to) => {
  if(fs.statSync(at(from)).isDirectory()) {
    fs.mkdirSync(path.join(out,to),{recursive:true});
    for(const item of fs.readdirSync(at(from))) copy(path.join(from,item),path.join(to,item));
  } else {
    fs.mkdirSync(path.dirname(path.join(out,to)),{recursive:true});
    fs.copyFileSync(at(from),path.join(out,to));
  }
};
const read = p => fs.readFileSync(at(p),'utf8').replaceAll('\r\n','\n');
for (const dir of ['audio','avatars','icons','spatial-bank','maze-locate']) copy('public/'+dir,'public/'+dir);
for (const name of fs.readdirSync(at('public')).filter(s=>/\.(js|mjs|css|html)$/.test(s) && !s.startsWith('display-'))) {
  let code=read('public/'+name);
  code=code.replace(/(["'`])\/(icons|avatars|audio|spatial-bank)\//g,'$1./$2/')
    .replace(/(src|href)="\/(?=[^/])/g,'$1="./')
    .replace("window.open('/stage',", "window.open('./stage.html',");
  if (['stage.js','staff.js','mouse-input.mjs'].includes(name)) code="import { localFetch as fetch, LocalEvents as EventSource } from '../online/client.mjs';\n"+code;
  if(name==='staff.js') code=code.replace('function downloadSelectedSession(extension)', 'async function downloadSelectedSession(extension)')
    .replace('link.href = `/api/sessions/${encodeURIComponent(sessionId)}.${extension}`;','const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}.${extension}`);\n  if (!response.ok) return;\n  link.href = URL.createObjectURL(await response.blob());')
    .replace('  link.click();','  link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 30000);');
  put('public/'+name,code);
}
const modules=['game-engine','stage-view','game-rules','idle-input','mouse-input','audio-output','game-audio','sum-grid','rectangle-detective','slitherlink-bank','slitherlink-touch','slitherlink','poker-deal','cube-visibility','player-layouts','spatial-image-bank','cup-shuffle','maze-bank'];
for(const name of modules){
  let code=read('src/'+name+'.mjs').replaceAll("'node:crypto'","'../online/crypto.mjs'").replaceAll("'node:fs'","'../online/banks.mjs'")
    .replace("import { fileURLToPath } from 'node:url';","const fileURLToPath = url => url;")
    .replaceAll('process.hrtime.bigint()','BigInt(Math.round(performance.now()*1e6))');
  put('src/'+name+'.mjs',code);
}
const archive=read('src/session-archive.mjs');
put('src/archive.mjs', archive.split('\n')[0]+'\nexport '+archive.slice(archive.indexOf('function archiveFromState'),archive.indexOf('export function createSessionArchiveStore')));
const control=read('src/server.mjs');
put('online/controls.mjs','export function performControl(engine, stageReadyClients, body) {\n'+control.slice(control.indexOf('  switch (body.action)'),control.indexOf('  operationalLog.write({',control.indexOf('function performControl')))+'}\n');
for(const name of ['game-rules.v1','venue-704','player-zones.704','player-layouts.704','maze-locate.v1','maze-locate.fixed.v1','rectangle-bank.v1','rectangle-bank.v2','slitherlink-bank.v1','sum-grid-bank.v1','sum-grid-bank.v2']) copy('config/'+name+'.json','config/'+name+'.json');
copy('config/spatial-bank','config/spatial-bank');
for(const name of ['client','worker','banks','crypto']) copy('hosting/'+name+'.mjs','online/'+name+'.mjs');
copy('node_modules/es-toolkit/dist/util/hash/sha256.mjs','online/sha256.mjs');
copy('node_modules/es-toolkit/LICENSE','online/es-toolkit-LICENSE.txt');
put('.nojekyll','');
put('index.html',read('hosting/index.html'));
console.log(out);
