import {handleMouseInput} from '../src/mouse-input.mjs';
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
// Four-player integration fixtures use the venue build's timing and wall geometry.
const fieldPoker=start('memory_poker',4), timing=rules.games.memory_poker;
fieldPoker.tick(timing.memorySeconds*1000);
const stages=[snap(fieldPoker)];
fieldPoker.tick(timing.selectionSeconds*1000);
stages.push(snap(fieldPoker));
fieldPoker.tick(timing.revealCountdownSeconds*1000);
stages.push(snap(fieldPoker));
const field={stages,results:{}};
for(const game of ['cube_count','solid_puzzle','map_view']){
  const engine=start(game,4);
  field[game]=snap(engine);
  engine.tick(engine.state.currentRound.limitMs);
  field.results[game]=snap(engine);
}
const interactive=Object.fromEntries(['cube_count','map_view'].map(game=>[game,start(game,4)]));
const probe=async function(){
  if(window.parent!==window){window.previewField=renderNow;return;}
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
    const field=await(await fetch('/field')).json();
    const byZone=(id,sel)=>document.querySelector('[data-zone-id="'+id+'"] '+sel);
    for(const game of ['cube_count','solid_puzzle','map_view']){
      const playing=field[game],result=field.results[game],cfg=playing.gameRules.games[game];
      renderNow(playing);
      // CSS coordinates are relative to the player body; engine rectangles include the 128px header.
      const matchesRect=(node,r)=>node && node.offsetLeft===r.x && node.offsetTop===r.y-128 && node.offsetWidth===r.width && node.offsetHeight===r.height;
      for(const row of result.results[0].rows){
        const id=row.zoneId;
        if(game==='map_view'){
          check([...byZone(id,'.maze-heading-button').parentElement.querySelectorAll('.maze-heading-button')].every((b,i)=>matchesRect(b,cfg.mazeHeadingButtons[i].rect)) && matchesRect(byZone(id,'.maze-locate-confirm'),cfg.mazeConfirmRect),id+' maze side controls match touch rectangles');
        }else{
          check(matchesRect(byZone(id,game==='cube_count'?'.cube-player-model':'.solid-player-model'),cfg.modelRect) && cfg.modelRect.width===440 && cfg.modelRect.height===288 && cfg.modelRotateButtons.every(b=>matchesRect(byZone(id,'.rotate-'+b.direction),b.rect)),id+' '+game+' model and rotations fit venue geometry');
        }
      }
      renderNow(result);
      const answer=result.results[0].answer;
      check(result.results[0].rows.length===4 && result.results[0].rows.every(row=>{
        const id=row.zoneId;
        if(!byZone(id,'.zone-result-detail')?.textContent.includes('本輪獲得 '+row.score+' 分'))return false;
        if(game==='cube_count')return byZone(id,'.personal-answer-title').textContent.includes(answer.total+' 個小方塊') && byZone(id,'.player-answer-panel svg');
        if(game==='solid_puzzle')return byZone(id,'.puzzle-answer-svg').dataset.choiceId===answer.correctId;
        const cell=byZone(id,'.maze-select-cell.solution');
        return cell?.getAttribute('aria-label').startsWith(answer.correct.cell+'，') && cell.textContent===({north:'↑',south:'↓',east:'→',west:'←'})[answer.correct.heading] && !byZone(id,'.maze-heading-button');
      }),'all four '+game+' walls reveal their score and correct answer');
    }
    let previous;
    for(const [i,stage] of field.stages.entries()){
      renderNow(stage);
      const sizes=[...document.querySelectorAll('.poker-public-display .public-card')].map(c=>[c.offsetWidth,c.offsetHeight]);
      check(sizes.length>=3 && sizes.every(([w,h])=>w>0 && Math.abs(w/h-2/3)<.01) && (!previous||JSON.stringify(sizes)===JSON.stringify(previous)),'public cards retain size and 2:3 ratio in '+['selection','reveal','result'][i]);
      previous=sizes;
    }
    // Read the center of the button after the actual rotated wall and viewport transforms.
    const point=async(game,node)=>{
      const [b,v]=[node,document.querySelector('#venue')].map(n=>n.getBoundingClientRect());
      const px=[(b.x+b.width/2-v.x)*2688/v.width,(b.y+b.height/2-v.y)*3328/v.height];
      const res=await fetch('/field-point',{method:'POST',body:JSON.stringify({game,px})});
      if(!res.ok)throw Error(await res.text());return res.json();
    };
    renderNow(field.cube_count);
    const before=field.cube_count.playerViews;
    const rotated=await point('cube_count',byZone('P1','.rotate-left'));
    check(rotated.playerViews.P1.camera.azimuthDegrees===(before.P1.camera.azimuthDegrees+270)%360 && rotated.playerViews.P2.camera.azimuthDegrees===before.P2.camera.azimuthDegrees,'rendered left control rotates only the intended player');
    renderNow(field.map_view);
    const correct=field.results.map_view.results[0].answer.correct;
    await point('map_view',byZone('P1','.maze-select-cell[aria-label^="'+correct.cell+'，"]'));
    const headingIndex=field.map_view.gameRules.games.map_view.mazeHeadingButtons.findIndex(b=>b.heading===correct.heading);
    await point('map_view',document.querySelectorAll('[data-zone-id="P1"] .maze-heading-button')[headingIndex]);
    const answered=await point('map_view',byZone('P1','.maze-locate-confirm'));
    check(answered.playerViews.P1.done===true && !answered.playerViews.P2.done,'rendered maze cell, heading and confirm reach the engine for player one');
    const frame=document.createElement('iframe');frame.width='375';frame.height='812';frame.style.border='0';frame.src='/stage.html';
    await new Promise(resolve=>{frame.onload=resolve;document.body.append(frame);});
    const mobile=frame.contentWindow;mobile.previewField(field.solid_puzzle);
    check(mobile.innerWidth===375 && mobile.document.documentElement.scrollWidth===375,'375px mobile stage fits without horizontal overflow');
    frame.remove();
    await fetch('/report',{method:'POST',body:JSON.stringify(found)});
  }catch(e){await fetch('/report',{method:'POST',body:JSON.stringify({error:e.stack})});}
};
let report;const done=new Promise(r=>report=r);
const server=http.createServer((req,res)=>{
  if(req.url==='/report'){let v='';req.on('data',s=>v+=s);req.on('end',()=>{res.end('ok');report(JSON.parse(v));});return;}
  if(req.url==='/field-point' && req.method==='POST'){
    let body='';req.on('data',c=>body+=c);req.on('end',()=>{try{
      const {game,px}=JSON.parse(body),engine=interactive[game];
      for(const phase of ['down','up'])handleMouseInput(engine,{px,phase,phaseRevision:engine.phaseRevision},'integration');
      res.end(JSON.stringify(snap(engine)));
    }catch(err){res.writeHead(400).end(err.message);}});return;
  }
  if(req.url==='/field'){res.end(JSON.stringify(field));return;}
  if(req.url==='/fixtures'){res.end(JSON.stringify(data));return;}
  if(req.url.startsWith('/api/')){res.end('null');return;}
  const file=path.resolve('public','.'+(req.url==='/'?'/stage.html':req.url.split('?')[0]));
  if(!file.startsWith(path.resolve('public')+path.sep)||!fs.existsSync(file)){res.writeHead(404).end();return;}
  const mt={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.svg':'image/svg+xml','.wav':'audio/wav'};
  res.setHeader('content-type',mt[path.extname(file)]??'application/octet-stream');if(req.url==='/stage.js')res.end(fs.readFileSync(file,'utf8')+'\n;('+probe.toString()+')();');else fs.createReadStream(file).pipe(res);
});await new Promise(r=>server.listen(0,'127.0.0.1',r));
fs.mkdirSync('tmp',{recursive:true});const profile=fs.mkdtempSync(path.resolve('tmp','chrome-stage-'));const browser=spawn(process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless','--no-first-run','--disable-gpu','--disable-extensions','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],{windowsHide:true,stdio:'ignore'});
browser.once('error',err=>report({error:err.message}));const timeout=setTimeout(()=>report({error:'browser timeout'}),30000);try{const result=await done;console.log(result);if(result.error)process.exitCode=1;}finally{clearTimeout(timeout);browser.kill();server.closeAllConnections();server.close();}
