import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import {spawn} from 'node:child_process';
import {GameEngine} from '../src/game-engine.mjs';import {createStageSnapshot} from '../src/stage-view.mjs';
const read=f=>JSON.parse(fs.readFileSync('config/'+f)),rules=read('game-rules.v1.json'),zones={...read('player-zones.704.json'),profilePlan:read('player-layouts.704.json')};
const start=(id,count=8)=>{const e=new GameEngine({rules,zones,seedFactory:()=>704});e.startSession({initialPlayerCount:count});e.selectGame(id);e.confirmGameSelection();e.startAfterTutorial();e.tick(3000);return e;};
const snap=e=>createStageSnapshot(e,rules,zones), seq=start('memory_sequence'), poker=start('memory_poker'), solid=start('solid_puzzle');
seq.tick(6000);seq.act('P1',{type:'cell',index:seq.currentPlayer('P1').values.indexOf(2)});
poker.tick(20000);poker.act('P1',{type:'toggle_card',index:0});poker.act('P1',{type:'toggle_card',index:1});poker.tick(13000);
const final=start('slitherlink');final.endSession();
const ranked=snap(final);ranked.finalRankings.forEach((p,i)=>{p.rank=i+1;p.score=8-i});
const data=[snap(seq),snap(poker),snap(solid),snap(start('slitherlink')),ranked,snap(final)];
const probe=async function(){
  try{
    const data=await(await fetch('/fixtures')).json(), found=[];
    const check=(ok,msg)=>{if(!ok)throw Error(msg);found.push(msg)};
    const contained=(a,b)=>a.left>=b.left-.5 && a.top>=b.top-.5 && a.right<=b.right+.5 && a.bottom<=b.bottom+.5;
    renderNow(data[0]);const msg=document.querySelector('.sequence-error-detail');const range=document.createRange();range.selectNodeContents(msg);
    check(contained(range.getBoundingClientRect(),msg.closest('.zone-header').getBoundingClientRect()),'wrong-answer text fits player header');
    renderNow(data[1]);check(document.querySelector('[data-zone-id="P1"] .round-completion-label').textContent.includes(data[1].results[0].rows.find(r=>r.zoneId==='P1').pokerHand.name),'poker winner sees evaluated hand');
    check(document.querySelector('[data-zone-id="P2"] .round-completion-label').textContent.includes('未選滿'),'incomplete poker hand labelled');
    // Compare SVG painter order with independent ray/box intersections, including a view from below.
    const cube={cols:3,rows:3,maxHeight:3,heights:[1,1,1,2,3,2,1,2,1]};
    const voxels=cube.heights.flatMap((h,i)=>Array.from({length:h},(_,z)=>[i%3,Math.floor(i/3),z]));
    for(const [az,el] of [[45,35],[135,35],[225,35],[315,35],[45,305],[165,35],[285,35]]){
      const svg=createCubeViewSvg(cube,az,el), polygons=[...svg.querySelectorAll('polygon')];
      const A=az*Math.PI/180,E=el*Math.PI/180,eye=[Math.cos(E)*Math.cos(A),Math.cos(E)*Math.sin(A),Math.sin(E)];
      const right=[-Math.sin(A),Math.cos(A),0],down=[Math.sin(E)*Math.cos(A),Math.sin(E)*Math.sin(A),-Math.cos(E)];
      const dot=(p,v)=>p.reduce((s,n,i)=>s+n*v[i],0);
      const corners=voxels.flatMap(p=>Array.from({length:8},(_,i)=>p.map((v,k)=>v+((i>>k)&1))));
      const limits=v=>[Math.min(...corners.map(p=>dot(p,v))),Math.max(...corners.map(p=>dot(p,v)))];
      const [xmin,xmax]=limits(right),[ymin,ymax]=limits(down),scale=Math.min(284/(xmax-xmin),314/(ymax-ymin));
      const painted=(x,y)=>polygons.findLast(poly=>{
        const pts=[...poly.points], cross=pts.map((u,i)=>{const v=pts[(i+1)%pts.length];return (v.x-u.x)*(y-u.y)-(v.y-u.y)*(x-u.x);});
        return cross.every(v=>v>=0)||cross.every(v=>v<=0);
      })?.getAttribute('fill');
      let samples=0;
      for(let x=22.7;x<300;x+=23)for(let y=24.3;y<330;y+=21){
        const u=(x-160)/scale+(xmin+xmax)/2,v=(y-175)/scale+(ymin+ymax)/2;
        const origin=eye.map((_,i)=>u*right[i]+v*down[i]);let nearest=-Infinity,axis;
        for(const cell of voxels){
          const slab=cell.map((n,k)=>[(n-origin[k])/eye[k],(n+1-origin[k])/eye[k]].sort((a,b)=>a-b));
          const exit=Math.min(...slab.map(t=>t[1]));
          if(exit>=Math.max(...slab.map(t=>t[0])) && exit>nearest){
            nearest=exit;axis=slab.findIndex(t=>t[1]===exit);
          }
        }
        if(painted(x,y)!==['#31869b','#24677f','#79ddd0'][axis])throw Error('cube visibility mismatch '+[az,el,x,y]);
        samples++;
      }
      check(samples>150,'cube faces match ray tracing at '+az+' / '+el+' degrees');
    }
    renderNow(data[2]);check(document.querySelector('.solid-player-model [stroke-dasharray]') && document.querySelector('.solid-player-model line:not([stroke-dasharray])'),'partially hidden bounding frame has two line styles');
    renderNow(data[3]);check(document.querySelectorAll('.slither-mode').length===8 && document.querySelectorAll('.slither-clear').length===8,'all eight boards show mode and clear controls');
    for(const d of data.slice(4)){
      renderNow(d);
      const cards=[...document.querySelectorAll('.final-player-zone')];
      check(cards.length===8 && new Set(cards.map(x=>x.style.width)).size===1,'all eight cards equal size');
      check(cards.every(c=>contained(c.getBoundingClientRect(),c.closest('.final-results-wall').getBoundingClientRect())),'all cards inside assigned walls');
      const center=document.querySelector('[data-wall="left"]'),rect=center.getBoundingClientRect(),rr=[...center.querySelectorAll('.final-player-zone')].map(c=>c.getBoundingClientRect());
      check(Math.abs((Math.min(...rr.map(r=>r.left))+Math.max(...rr.map(r=>r.right)))-(rect.left+rect.right))<1,'champion group centered');
    }
    await fetch('/report',{method:'POST',body:JSON.stringify(found)});
  }catch(e){await fetch('/report',{method:'POST',body:JSON.stringify({error:e.stack})});}
};
let report;const done=new Promise(r=>report=r);
const server=http.createServer((req,res)=>{
  if(req.url==='/report'){let v='';req.on('data',s=>v+=s);req.on('end',()=>{res.end('ok');report(JSON.parse(v));});return;}
  if(req.url==='/fixtures'){res.end(JSON.stringify(data));return;}
  if(req.url.startsWith('/api/')){res.end('null');return;}
  const file=path.resolve('public','.'+(req.url==='/'?'/stage.html':req.url.split('?')[0]));
  if(!file.startsWith(path.resolve('public')+path.sep)||!fs.existsSync(file)){res.writeHead(404).end();return;}
  const mt={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.svg':'image/svg+xml','.wav':'audio/wav'};
  res.setHeader('content-type',mt[path.extname(file)]??'application/octet-stream');if(req.url==='/stage.js')res.end(fs.readFileSync(file,'utf8')+'\n;('+probe.toString()+')();');else fs.createReadStream(file).pipe(res);
});await new Promise(r=>server.listen(0,'127.0.0.1',r));
fs.mkdirSync('tmp',{recursive:true});const profile=fs.mkdtempSync(path.resolve('tmp','chrome-stage-'));const browser=spawn(process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless','--no-first-run','--disable-gpu','--disable-extensions','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],{windowsHide:true,stdio:'ignore'});
browser.once('error',err=>report({error:err.message}));const timeout=setTimeout(()=>report({error:'browser timeout'}),30000);try{const result=await done;console.log(result);if(result.error)process.exitCode=1;}finally{clearTimeout(timeout);browser.kill();server.closeAllConnections();server.close();}
