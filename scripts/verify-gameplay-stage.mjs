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
const extreme=structuredClone(ranked);extreme.finalRankings.forEach((r,i)=>{r.rank=i?2:1;r.score=i?5:8;});
const finalCount=n=>{const e=start('slitherlink',n);e.endSession();const d=snap(e);d.finalRankings.forEach((r,i)=>{r.rank=i+1;r.score=17-i;});return d;};
const data=[snap(seq),snap(poker),snap(solid),snap(start('slitherlink')),ranked,snap(final),extreme,finalCount(4),finalCount(2),finalCount(1)];
// Four-player integration fixtures use the venue build's timing and wall geometry.
const fieldPoker=start('memory_poker',4), timing=rules.games.memory_poker;
const beforeReveal=snap(fieldPoker);
fieldPoker.tick(timing.memorySeconds*1000);
const stages=[snap(fieldPoker)];
fieldPoker.tick(timing.selectionSeconds*1000);
stages.push(snap(fieldPoker));
fieldPoker.tick(timing.revealCountdownSeconds*1000);
stages.push(snap(fieldPoker));
const field={stages,results:{},memory:snap(start('memory_poker',8)),maze8:snap(start('map_view',8)),grid8:snap(start('zero_sum_grid',8))};
const openingRun=new GameEngine({rules,zones});
openingRun.startSession({initialPlayerCount:4,opening:true});
field.opening=[snap(openingRun)];
for(const ms of [3000,5000,10000,18000]){openingRun.tick(ms);field.opening.push(snap(openingRun));}
openingRun.join('P5');field.opening.push(snap(openingRun));
openingRun.pause();field.opening.push(snap(openingRun));
openingRun.resume();field.opening.push(snap(openingRun));
openingRun.tick(rules.common.resumeCountdownSeconds*1000);openingRun.tick(16999);field.opening.push(snap(openingRun));
openingRun.tick(1);field.arrival=[snap(openingRun)];
for(const ms of [250,250,1500,1000]){openingRun.tick(ms);field.arrival.push(snap(openingRun));}
field.rectangleRounds=[];
const detective=start('zero_sum_grid',1);
for(let i=0;i<5;i++){
  const total=detective.state.currentRound.question.answers.length;
  const playing=snap(detective);
  for(const key of String(total)) detective.act('P1',{key});
  detective.act('P1',{key:'confirm'});
  field.rectangleRounds.push([playing,snap(detective)]);
  detective.tick(5000);if(detective.state.phase==='countdown')detective.tick(3000);
}
field.beforeReveal=beforeReveal;
field.intros=Object.keys(rules.games).map(id=>{
  const e=new GameEngine({rules,zones,seedFactory:()=>704});
  e.startSession({initialPlayerCount:8});e.selectGame(id);
  const preview=snap(e);e.confirmGameSelection();return [preview,snap(e)];
});
const batch=start('cube_count',8);field.wallBatch=[snap(batch)];
for(const id of ['P2','P7']) batch.act(id,{type:'rotate_model',direction:'left'});
field.wallBatch.push(snap(batch));
const scoreEngine=start('slitherlink',8),scorePlayers=Object.values(scoreEngine.state.participants);
field.scoreStates=[snap(scoreEngine)];
for(const totals of [[2469,42,37,30,23,18,8,0],[12,42,37,37,23,18,8,2470]]){
  scorePlayers.forEach((player,i)=>{player.totalHalfPoints=totals[i];player.roundsPlayed++;});
  field.scoreStates.push(snap(scoreEngine));
}
const tickPoker=start('memory_poker',8);field.timerProbe=[snap(tickPoker)];tickPoker.tick(1000);field.timerProbe.push(snap(tickPoker));
const maze9=start('map_view',8);
while(maze9.state.currentRound.round<7){maze9.finishRound('deadline');maze9.tick(5000);maze9.tick(3000);}
const lockedMaze=start('map_view',4),target=lockedMaze.state.currentRound.question.correct;
lockedMaze.act('P1',{type:'select_position',cell:target.cell});
lockedMaze.act('P1',{type:'select_heading',heading:target.heading==='north'?'south':'north'});
lockedMaze.act('P1',{type:'confirm'});field.lockedMaze=snap(lockedMaze);lockedMaze.tick(5000);field.unlockedMaze=snap(lockedMaze);
field.maze9=snap(maze9);field.maze9Answer=maze9.state.currentRound.question.correct;field.maze1=snap(start('map_view',1));
field.floorGames=Object.keys(rules.games).map((game,i)=>{
  const engine=start(game,i+1);
  Object.values(engine.state.participants).forEach((p,j)=>{p.totalHalfPoints=[25,22,17,17,8,4,3,0][j];p.roundsPlayed=3;});
  return snap(engine);
});
for(const game of ['cube_count','solid_puzzle','map_view']){
  const engine=start(game,4);
  field[game]=snap(engine);
  engine.tick(engine.state.currentRound.limitMs);
  field.results[game]=snap(engine);
}
const interactive=Object.fromEntries(['cube_count','solid_puzzle','map_view'].map(game=>[game,start(game,4)]));
const slitherReview=start('slitherlink',4);
const loop=slitherReview.state.currentRound.question.solution;
slitherReview.act('P1',{type:'mark_edge',index:loop[0]});
slitherReview.act('P1',{type:'mark_edge',index:Array.from({length:60},(_,i)=>i).find(i=>!loop.includes(i))});
slitherReview.finishRound('deadline');field.slitherReview=snap(slitherReview);
interactive.maze9=maze9;field.map_view=snap(interactive.map_view);
const menu=new GameEngine({rules,zones,seedFactory:()=>704});
menu.startSession({initialPlayerCount:8});field.lobby=snap(menu);menu.selectGame('cube_count');field.preview=snap(menu);
const cancelMenu=new GameEngine({rules,zones});cancelMenu.startSession({initialPlayerCount:8});cancelMenu.selectGame('cube_count');interactive.menuCancel=cancelMenu;interactive.menu=menu;interactive.slither=start('slitherlink',8);interactive.selection=start('memory_poker',4);interactive.selection.tick(20000);
const round2=start('cube_count',4);round2.finishRound('deadline');round2.tick(5000);field.countdown=snap(round2);field.countdowns=['map_view','memory_poker'].flatMap(id=>[4,8].map(n=>{const e=start(id,n);e.finishRound('deadline');e.tick(5000);return snap(e);}));
const players=start('memory_poker',8);players.tick(20000);
for(let i=0;i<7;i++)for(const index of [i,i+6])players.act('P'+(i+1),{type:'toggle_card',index});
players.tick(13000);field.rankedPoker=snap(players);
for (const round of [1,2]) {
  const e=start('minesweeper',4);
  if (round===2) { e.finishRound('deadline'); e.tick(5000); e.tick(3000); }
  const key='mine'+round; interactive[key]=e;
  field[key]=snap(e);
  const open=e.state.currentRound.question.cols**2-1;
  e.act('P2',{type:'reveal',index:open});
  const mine=e.currentPlayer('P2').mineBoard.mines[0];
  e.act('P2',{type:'reveal',index:mine});
  field[key+'Locked']=snap(e);e.tick(2999);field[key+'LastMs']=snap(e);
  e.tick(1);field[key+'Unlocked']=snap(e);
}
const probe=async function(){
  if(window.parent!==window){window.previewField=renderNow;return;}
  try{
    const data=await(await fetch('/fixtures')).json(), found=[];
    const check=(ok,msg)=>{if(!ok)throw Error(msg);found.push(msg)};
    const contained=(a,b)=>a.left>=b.left-.5 && a.top>=b.top-.5 && a.right<=b.right+.5 && a.bottom<=b.bottom+.5;
    if(location.search==='?reduced=1') {
      check(matchMedia('(prefers-reduced-motion: reduce)').matches,'Chrome preference is reduced motion');
      const f=await(await fetch('/field')).json(), c=document.querySelector('#idle-particles'),ctx=c.getContext('2d');
      const pixels=()=>ctx.getImageData(0,0,c.width,c.height).data;
      renderNow(f.maze1);const a=pixels();
      await new Promise(r=>setTimeout(r,160));const b=pixels();
      check(!c.hidden && a.some((v,i)=>i%4===3 && v>0) && a.every((v,i)=>b[i]===v),'reduced motion shows static numbers on spare walls');
      renderNow(f.grid8);const next=pixels();check(next.some((v,i)=>v!==a[i]),'static wall artwork updates for a new layout');
      check(f.grid8.zones.every(({rect:r})=>!ctx.getImageData(r.x/2,r.y/2,r.width/2,r.height/2).data.some((v,i)=>i%4===3 && v>0)),'reduced motion masks all eight new stations immediately');
      await fetch('/report',{method:'POST',body:JSON.stringify(found)});return;
    }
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
    renderNow(data[2]);const png=document.querySelector('.solid-player-model img');await png.decode();
    check(png.naturalWidth===660 && png.src.endsWith('/v0-0.png'),'puzzle wall decodes the baked initial frame');
    const pieces=[...document.querySelectorAll('[data-zone-id="P1"] .choice-tile img')];await Promise.all(pieces.map(im=>im.decode()));check(pieces.length===6&&pieces.every(im=>im.naturalWidth===290),'six baked answer pieces decode');
    renderNow(data[3]);check(document.querySelectorAll('.slither-mode [data-mode=line]').length===8 && document.querySelectorAll('.slither-mode [data-mode=cross]').length===8 && document.querySelectorAll('.slither-clear').length===8,'each of eight boards shows both mode buttons and clear');
    for(const d of data.slice(4)){
      renderNow(d);
      const cards=[...document.querySelectorAll('.final-player-zone')];
      check(cards.length===d.finalRankings.length && [...document.querySelectorAll('.final-results-wall')].every(w=>{
        const box=w.getBoundingClientRect(),areas=[...w.querySelectorAll('.final-player-content')].map(n=>n.getBoundingClientRect());
        return areas.every(r=>contained(r,box)) && Math.abs(areas.reduce((s,r)=>s+r.width*r.height,0)/(box.width*box.height)-1)<.005;
      }),'rank cards fill every occupied wall edge to edge for '+cards.length+' players');
      check(cards.every(c=>[...c.querySelectorAll('.scientist-name,.final-player-award,.result-score-value')].every(n=>{
        const range=document.createRange();range.selectNodeContents(n);return contained(range.getBoundingClientRect(),c.getBoundingClientRect());
      })),'names, ranks and scores fit in every full-height card');
      check(cards.every(c=>contained(c.getBoundingClientRect(),c.closest('.final-results-wall').getBoundingClientRect())),'all cards inside assigned walls');
      const center=document.querySelector('[data-wall="left"]'),rect=center.getBoundingClientRect(),rr=[...center.querySelectorAll('.final-player-zone')].map(c=>c.getBoundingClientRect());
      if(d.finalRankings.filter(r=>r.rank===1).length===1){
        const medal=center.querySelector('[data-rank="1"] .final-trophy').getBoundingClientRect();
        const delta=rect.width>rect.height?medal.left+medal.right-rect.left-rect.right:medal.top+medal.bottom-rect.top-rect.bottom;
        check(Math.abs(delta)<1,'sole champion trophy centered along the main wall');
      }
      check(rr.length<=3 && (d!==data[6] || (rr.length===1 && cards.filter(c=>c.dataset.rank==='2').length===7)),'central wall caps the podium; overflow retains rank');
      check(Math.abs((Math.min(...rr.map(r=>r.left))+Math.max(...rr.map(r=>r.right)))-(rect.left+rect.right))<1,'champion group centered');
    }
    const field=await(await fetch('/field')).json();
    for(const f of field.opening){
      renderNow(f);check(!document.querySelector('#floor .roster-orbit,.player-arrival-toast') && document.querySelector('#floor .idle-logo') && !document.querySelector('#session-opening').hidden,'no avatars during '+f.phase+' '+f.openingElapsedMs);
    }
    for(const [i,f] of field.arrival.entries()){
      renderNow(f);
      const opacity=Number(getComputedStyle(document.querySelector('#floor')).opacity);
      check(f.phase==='lobby' && document.querySelectorAll('#floor .roster-marker').length===5 &&
        Math.abs(opacity-[0,.5,1,1,1][i])<.01 && Number(getComputedStyle(document.querySelector('#zones')).opacity)===(i===4?1:0),
        'floor fades in ahead of menu at '+f.lobbyArrivalElapsedMs+' ms');
    }
    const canvas=document.querySelector('#idle-particles'), ctx=canvas.getContext('2d');
    const pixels=()=>ctx.getImageData(0,0,canvas.width,canvas.height).data;
    const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    for(const f of [field.rectangleRounds[0][0],field.beforeReveal,field.grid8]){
      renderNow(f);await delay(160);
      const a=pixels(), scale=canvas.width/3328;
      check(!canvas.hidden && getComputedStyle(canvas).pointerEvents==='none' && document.querySelector('#idle-flashes').hidden,'background is visible behind play, with no hit area or flash canvas: '+f.participantIds.length);
      const protectedRects=[...f.zones,...f.questionPanels,...f.reservedRects,f.sharedExitControl].filter(Boolean).map(x=>x.rect).concat(f.layout.floorRect);
      for(const r of protectedRects) for(let y=Math.ceil(r.y*scale);y<(r.y+r.height)*scale;y++) for(let x=Math.ceil(r.x*scale);x<(r.x+r.width)*scale;x++){
        if(a[(y*canvas.width+x)*4+3])throw Error('number over protected CAD rectangle '+JSON.stringify(r));
      }
      check(true,'every player, question, floor, exit and reserved pixel is transparent: '+f.participantIds.length);
      if(f.participantIds.length===1){
        await delay(250);const b=pixels();
        check(a.some((v,i)=>i%4===3 && v>0) && b.some((v,i)=>i%4===3 && v!==a[i]),'white numbers visibly move across free wall space');
      }
    }
    renderNow({...field.grid8,phase:'paused',resumeTarget:'playing',currentRound:null});
    check(canvas.hidden,'game background suspends when paused');
    renderNow(field.grid8);check(!canvas.hidden,'game background returns after pause');
    const byZone=(id,sel)=>document.querySelector('[data-zone-id="'+id+'"] '+sel);
    for(const game of ['cube_count','solid_puzzle','map_view']){
      const playing=field[game],result=field.results[game],cfg=playing.gameRules.games[game];
      renderNow(playing);
      if(game!=='map_view'){
        const images=[...document.querySelectorAll('.zone img.spatial-bank-image')];
        await Promise.all(images.map(img=>img.decode()));
        check(images.length>=4 && images.every(img=>img.src.includes('/spatial-bank/v2/') && img.naturalWidth>0),game+' reviewed images load on every player wall');
      }
      // CSS coordinates are relative to the player body; engine rectangles include the 128px header.
      const matchesRect=(node,r)=>node && node.offsetLeft===r.x && node.offsetTop===r.y-128 && node.offsetWidth===r.width && node.offsetHeight===r.height;
      for(const row of result.results[0].rows){
        const id=row.zoneId;
        if(game==='map_view'){
          check(matchesRect(byZone(id,'.maze-personal-view'),cfg.mazeViewRect) && matchesRect(byZone(id,'.maze-select-map'),cfg.mazeMapRect),id+' upper corridor and smaller map fit configured rectangles');
          check([...byZone(id,'.maze-heading-button').parentElement.querySelectorAll('.maze-heading-button')].every((b,i)=>matchesRect(b,cfg.mazeHeadingButtons[i].rect)) && matchesRect(byZone(id,'.maze-locate-confirm'),cfg.mazeConfirmRect),id+' maze side controls match touch rectangles');
        }else{
          check(matchesRect(byZone(id,game==='cube_count'?'.cube-player-model':'.solid-player-model'),cfg.modelRect) && cfg.modelRect.width===440 && cfg.modelRect.height===288 && cfg.modelRotateButtons.every(b=>matchesRect(byZone(id,'.rotate-'+b.direction),b.rect)),id+' '+game+' model and rotations fit venue geometry');
        }
      }
      renderNow(result);
      const answer=result.results[0].answer;
      if(game==='map_view')check(result.participantIds.every(id=>{
        const h=byZone(id,'.zone-header'),v=byZone(id,'.maze-personal-view'),caption=byZone(id,'.maze-answer-caption');
        return h.offsetHeight===128 && v.offsetTop>=0 && [...h.children].every(c=>contained(c.getBoundingClientRect(),h.getBoundingClientRect())) &&
          caption.offsetLeft>=byZone(id,'.maze-select-map').offsetLeft+byZone(id,'.maze-select-map').offsetWidth;
      }),'result header and score fit above the corridor; correct cell and heading fit beside the map');
      check(result.results[0].rows.length===4 && result.results[0].rows.every(row=>{
        const id=row.zoneId;
        if(!byZone(id,'.zone-result-detail')?.textContent.includes('本輪獲得 '+row.score+' 分'))return false;
        if(game==='cube_count')return byZone(id,'.personal-answer-title').textContent.includes(answer.total+' 個小方塊') && byZone(id,'.player-answer-panel img.spatial-bank-image');
        if(game==='solid_puzzle')return byZone(id,'.puzzle-answer-svg').dataset.choiceId===answer.correctId;
        const cell=byZone(id,'.maze-select-cell.solution');
        return cell?.getAttribute('aria-label').startsWith(answer.correct.cell+'，') && cell.textContent===({north:'↑',south:'↓',east:'→',west:'←'})[answer.correct.heading] && !byZone(id,'.maze-heading-button');
      }),'all four '+game+' walls reveal their score and correct answer');
    }
    renderNow(field.timerProbe[0]);
    const liveWall=byZone('P1','.zone-content'), liveClock=byZone('P1','.player-time-value'), firstTime=Number(liveClock.textContent);
    const liveSpin=document.querySelector('.roster-orbit').getAnimations()[0];
    renderNow(field.timerProbe[1]);
    check(liveWall===byZone('P1','.zone-content') && Number(liveClock.textContent)===firstTime-1 && liveSpin===document.querySelector('.roster-orbit').getAnimations()[0],'timer advances without replacing player walls or restarting the floor rotation');
    renderNow(field.memory);
    const checkFaces=(selector,description)=>{
      const cards=[...document.querySelectorAll(selector)];
      check(cards.length>0 && cards.every(c=>{
        const glyphs=[...c.querySelectorAll('svg text')].map(n=>n.textContent);
        return glyphs.length===2 && /^(?:[2-9]|10|[AJQK])$/.test(glyphs[0]) && /^[♠♥♦♣]$/.test(glyphs[1]) &&
          c.textContent===glyphs.join('') && /^(黑桃|紅心|方塊|梅花)/.test(c.getAttribute('aria-label'));
      }),description);
    };
    checkFaces('.poker-grid .public-card','memory cards show only rank and suit');
    const slots=[...byZone('P1','.poker-grid').children];
    const communityCentered=row=>{
      const strip=row.querySelector('.community-slots'), cards=Array.from(strip.children);
      const box=n=>n.getBoundingClientRect(),mid=r=>[(r.left+r.right)/2,(r.top+r.bottom)/2];
      const first=mid(box(cards[0])),last=mid(box(cards.at(-1))),center=mid(box(strip));
      // Compare projected positions (walls may be rotated), and the strip's local center against the whole player wall.
      return center.every((v,i)=>Math.abs(v-(first[i]+last[i])/2)<.5) &&
        Math.abs(row.offsetLeft+(row.clientWidth/2)-row.closest('.zone-body').clientWidth/2)<1 &&
        strip.clientWidth>=row.clientWidth-20 && row.firstElementChild.offsetTop<strip.offsetTop;
    };
    check(slots.length===16 && new Set(slots.map(n=>n.offsetTop)).size===4 && new Set(slots.map(n=>n.offsetLeft)).size===4 && slots.every(n=>n.querySelector('svg')),'sixteen face cards in four rows of four');
    check([...document.querySelectorAll('.personal-community')].every(row=>row.offsetTop+row.offsetHeight<=row.parentNode.querySelector('.poker-grid').offsetTop),'community cards fit above all eight player grids');
    check(!field.memory.currentRound.question.community && document.querySelectorAll('.personal-community[data-state="pending"]').length===8 &&
      [...document.querySelectorAll('.personal-community')].every(r=>r.textContent==='【即將揭曉公共牌】' && r.querySelectorAll('.community-slot:empty').length===3 && !r.querySelector('svg,[aria-label]')),'eight walls show three neutral placeholders without disclosing a card');
    check([...document.querySelectorAll('.personal-community')].every(communityCentered),'gray cards center as a group below the centered prompt on all eight walls');
    renderNow(field.beforeReveal);
    const hiddenSlots=[...document.querySelectorAll('.community-slot')],boxes=hiddenSlots.map(s=>s.getBoundingClientRect());
    for(const stage of field.stages.slice(0,2)){
      renderNow(stage);const hands=[...document.querySelectorAll('.personal-community')];
      checkFaces('.community-slot .public-card','community cards show only rank and suit');
      check(hands.length===4 && hands.every(h=>h.dataset.state==='open' && h.querySelectorAll('.public-card').length===3 &&
        [...h.querySelectorAll('.community-slot')].every((c,i)=>Math.abs(c.offsetWidth/c.offsetHeight-2/3)<.02 && c.dataset.card===stage.currentRound.question.community[i])) && !document.querySelector('#floor .public-card'),'three proportional community cards per player after memory');
      check([...document.querySelectorAll('.community-slot')].every((s,i)=>s===hiddenSlots[i] && contained(s.getBoundingClientRect(),boxes[i]) && contained(boxes[i],s.getBoundingClientRect())),'same twelve card slots and bounds through reveal and countdown');
      check(hands.every(communityCentered),'revealed group remains centered on each wall: '+stage.currentRound.question.stage);
    }
    for(const f of field.floorGames){
      renderNow(f);const logo=document.querySelector('.floor-game-logo');await logo.decode();
      const game=f.currentRound.gameId, floor=document.getElementById('floor').getBoundingClientRect(),center=logo.getBoundingClientRect();
      check(logo.dataset.game===game && logo.src.endsWith('/'+GAME_ICONS[game]+'.png') && logo.naturalWidth>0 &&
        Math.abs(center.left+center.right-floor.left-floor.right)<1 && Math.abs(center.top+center.bottom-floor.top-floor.bottom)<1,'matching centered logo: '+game);
      const cards=[...document.querySelectorAll('.station-score')];
      check(cards.length===f.participantIds.length && cards.every(c=>{
        const id=c.dataset.player,zone=f.zones.find(z=>z.id===id),r=f.finalRankings.find(r=>r.zoneId===id);
        return contained(c.getBoundingClientRect(),floor) && c.style.transform.includes('rotate('+zone.rotationDegrees+'deg)') &&
          c.querySelector('strong').textContent===r.score+' 分' && c.querySelector('.station-player').textContent===zone.name;
      }),'fixed scores match total, position orientation and active roster: '+game+' / '+cards.length);
    }
    const medalStyle=id=>{const spoke=document.querySelector('.roster-spoke[data-id="'+id+'"]');return [getComputedStyle(spoke.querySelector('.orbit-rank')).fontSize,getComputedStyle(spoke.querySelector('img')).boxShadow];};
    const medals=['P1','P2','P3','P4','P5'].map(medalStyle);
    check(medals.slice(0,3).every(([font,glow],i)=>glow!=='none' && parseFloat(font)>parseFloat(medals[[1,2,4][i]][0])) &&
      new Set(medals.slice(0,3).map(m=>m[1])).size===3 && medals[2].join()===medals[3].join() && medals[4][1]==='none','podium glows and type distinguish all three ranks and preserve ties');
    const rgb=s=>s.match(/[\d.]+/g).slice(0,3).map(Number);
    const luminance=rgb=>rgb.map(n=>n/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
    const podium=['P1','P2','P3'].map(id=>getComputedStyle(document.querySelector('.roster-spoke[data-id="'+id+'"] .orbit-rank')));
    const [gold,ice,copper]=podium.map(p=>rgb(p.color));
    check(gold[1]-gold[2]>100 && ice[2]-ice[0]>100 && copper[0]-copper[1]>100 && luminance(gold)>luminance(ice) && luminance(ice)>luminance(copper) &&
      podium.every(p=>p.backgroundColor==='rgba(0, 0, 0, 0)' && p.backgroundImage==='none'),'gold, ice silver and copper keep distinct hues and ordered luminance with no background on rank text');
    const fixed=id=>document.querySelector('.station-score[data-player="'+id+'"]');
    const paint=c=>[getComputedStyle(c).backgroundColor,getComputedStyle(c).borderTopColor,getComputedStyle(c.querySelector('strong')).color];
    const [unranked,ordered,changed]=field.scoreStates;
    renderNow(unranked);
    const seats=unranked.participantIds.map(fixed),neutral=paint(seats[0]);
    const noRanks=()=>seats.every(c=>c.dataset.rank==='0' && c.querySelector('.station-total-label').textContent==='總分' && paint(c).join()===neutral.join());
    check(noRanks(),'before the first settlement every fixed total is neutral');
    renderNow(ordered);
    const colors=new Map(seats.map(c=>[Number(c.dataset.rank),paint(c)]));
    const textBounds=n=>{const range=document.createRange();range.selectNodeContents(n);return range.getBoundingClientRect();};
    check(seats.every(c=>{
      const a=textBounds(c.querySelector('.station-total-label')),b=textBounds(c.querySelector('strong'));
      return contained(b,c.getBoundingClientRect()) && (a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top);
    }),'rank labels and half-point totals fit without overlapping, including a four-digit score');
    check(colors.size===8 && new Set([...colors.values()].map(p=>p[0])).size===8 && new Set([...colors.values()].map(p=>p[2])).size===8 &&
      [...colors.values()].every(([bg,border,ink])=>border===ink && (luminance(rgb(ink))+.05)/(luminance(rgb(bg))+.05)>=4.5),'all eight ranks have distinct readable score and panel colors');
    renderNow(changed);
    check(changed.finalRankings.every(r=>{
      const c=fixed(r.zoneId);
      return seats.includes(c) && c.dataset.rank===String(r.rank) && c.querySelector('.station-total-label').textContent==='總分 · 第'+r.rank+'名' &&
        c.querySelector('strong').textContent===r.score+' 分' && paint(c).join()===colors.get(r.rank).join();
    }) && fixed('P3').dataset.rank===fixed('P4').dataset.rank && fixed('P8').dataset.rank==='1','winner change and tied third recolor the existing fixed boards by total rank');
    const staleLabels=structuredClone(changed);
    staleLabels.finalRankings.forEach(r=>r.rank=1);
    renderNow(staleLabels);
    check(changed.finalRankings.every(r=>fixed(r.zoneId).dataset.rank===String(r.rank) &&
      fixed(r.zoneId).dataset.rank===document.querySelector('.roster-spoke[data-id="'+r.zoneId+'"]').dataset.rank),
      'floor boards and orbit use identical competition ranks even when cached labels disagree with the scores');
    renderNow(unranked);check(noRanks(),'a fresh game clears all previous rank colors');
    renderNow(data[4]);
    check([...document.querySelectorAll('.final-player-zone')].every(c=>getComputedStyle(c.querySelector('.final-player-points .result-score-value')).color===colors.get(Number(c.dataset.rank))[2]),
      'full-wall final totals match the fixed board colors for all eight ranks');
    for(const phase of ['round_results','paused','resume_countdown']){
      const f=field.rankedPoker;renderNow(phase==='round_results'?f:{...f,phase,resumeTarget:'playing',currentRound:null});
      check(document.querySelector('.floor-game-logo')?.dataset.game==='memory_poker' && f.finalRankings.every(r=>
        document.querySelector('.station-score[data-player="'+r.zoneId+'"] strong')?.textContent===r.score+' 分'),'fixed cumulative totals survive '+phase);
    }
    renderNow(field.grid8);
    check(document.querySelector('.question-panel .sum-grid-board') && !document.querySelector('#floor .question-body'),'eight-player number grid uses the free wall');
    for (const [play,solved] of field.rectangleRounds) {
      renderNow(play);
      const q=play.currentRound.question,panel=document.querySelector('.question-panel .sum-grid-question');
      const digits=node=>[...node.querySelectorAll('.sum-grid-board text')].map(t=>Number(t.textContent));
      check(String(digits(panel))===String(q.cells.filter(n=>n!==null)) && panel.textContent.includes('目標數：'+q.targetSum) &&
        !panel.querySelector('.sum-grid-match') && !panel.textContent.includes('答案'),'printed numbers and target only: '+q.bankId);
      renderNow(solved);
      const answer=solved.results[0].answer,shown=document.querySelector('.question-panel .sum-grid-question');
      check(String(digits(shown))===String(q.cells.filter(n=>n!==null)) && shown.textContent.includes(answer.count+' 個長方形') &&
        shown.querySelectorAll('.sum-grid-match').length===answer.count,'correct count and all solutions on unchanged board: '+q.bankId);
    }
    for(const [preview,tutorial] of field.intros.filter(([p])=>p.selectedGame==='zero_sum_grid')) {
      renderNow(preview);
      check(document.body.textContent.includes('框內總和等於目標數'),'selection preview explains the target sum');
      renderNow(tutorial);
      const img=document.querySelector('.tutorial-wall-icon');await img.decode();
      check(img.src.endsWith('/02_sum_grid.png') && img.naturalWidth===1024 && document.querySelector('.tutorial-frame .sum-grid-match'),'new game icon and illustrated tutorial');
    }
    const apart=(a,b)=>a.right<=b.left+.5 || b.right<=a.left+.5 || a.bottom<=b.top+.5 || b.bottom<=a.top+.5;
    for(const d of [field.maze1,field.map_view,field.maze8,field.maze9,field.lockedMaze,field.results.map_view]){
      renderNow(d);
      const pics=[...document.querySelectorAll('.maze-personal-view>img')];
      await Promise.all(pics.map(img=>img.decode()));
      const shared=document.querySelector('.question-panel[data-panel="right-maze-question"]');
      const picture=shared?.querySelector('.maze-view svg'), map=shared?.querySelector('.maze-map svg');
      check(shared && picture && map && contained(picture.getBoundingClientRect(),shared.getBoundingClientRect()) &&
        contained(map.getBoundingClientRect(),shared.getBoundingClientRect()) &&
        !document.querySelector('#floor .maze-question') && pics.length===d.participantIds.length &&
        d.participantIds.every(id=>{const v=byZone(id,'.maze-personal-view'),m=byZone(id,'.maze-select-map');
          const h=byZone(id,'.zone-header'),vr=v.getBoundingClientRect();
          return v.offsetTop>=24 && apart(h.getBoundingClientRect(),vr) &&
            [...h.querySelectorAll('.scientist-name,.player-game-title,.player-game-clock,.zone-result-heading,.zone-result-detail')].every(n=>{
              const range=document.createRange();range.selectNodeContents(n);
              return [...range.getClientRects()].every(r=>apart(r,vr) && contained(r,h.getBoundingClientRect()));
            }) && v.querySelector('img').naturalWidth>0 && m.style.backgroundImage.includes('image/svg+xml') &&
              m.children.length===(d.phase==='round_results'?1:d.currentRound.question.layout.join('').split('.').length-1) && v.offsetTop+v.offsetHeight<=m.offsetTop;}),
        d.participantIds.length+' personal maze views plus one shared picture on physical right wall: '+d.currentRound.question.layout.length+'×'+d.currentRound.question.layout.length+' '+d.phase);
    }
    renderNow(field.lockedMaze);
    const lockedOverlay=byZone('P1','.answer-error-overlay');
    check(lockedOverlay && apart(lockedOverlay.getBoundingClientRect(),byZone('P1','.maze-personal-view').getBoundingClientRect()) && !byZone('P2','.answer-error-overlay'),'wrong-answer countdown covers only the answering area of the affected player');
    renderNow(field.unlockedMaze);
    check(!byZone('P1','.answer-error-overlay') && byZone('P1','.maze-locate-confirm'),'lock expires and the maze controls remain available');
    for(const [preview,tutorial] of field.intros){
      const id=preview.selectedGame, guide=getGameTutorial(id,preview.gameRules.games[id]);
      renderNow(preview);
      const intro=document.querySelector('.shared-preview-intro'), actions=document.querySelector('.shared-preview-actions');
      const range=document.createRange();range.selectNodeContents(intro);
      const textRects=[...range.getClientRects()].filter(r=>r.width&&r.height);
      check(intro.querySelector('p').textContent===guide.goal && intro.querySelector('small').textContent===guide.schedule &&
        textRects.every(r=>contained(r,actions.getBoundingClientRect()) &&
          [...actions.querySelectorAll('.shared-preview-wall-action')].every(b=>apart(r,b.getBoundingClientRect()))), id+' preview shows objective and timing clear of both live buttons');
      renderNow(tutorial);
      check([...document.querySelectorAll('.tutorial-wall')].length===4 &&
        [...document.querySelectorAll('.tutorial-wall')].every(w=>
          [...w.querySelectorAll('.tutorial-step-copy>span')].every((span,i)=>span.textContent===guide.steps[i] &&
            contained(span.getBoundingClientRect(),w.getBoundingClientRect())) &&
          w.querySelector('.tutorial-schedule-label').textContent===guide.schedule),id+' tutorial displays matching rules on four walls');
    }
    renderNow(field.wallBatch[0]);const batchWalls=[...document.querySelectorAll('.zone[data-zone-id]')];
    renderNow(field.wallBatch[1]);
    check(batchWalls.length===8 && batchWalls.every(w=>w.isConnected!==['P2','P7'].includes(w.dataset.zoneId)) &&
      ['P2','P7'].every(id=>byZone(id,'.cube-player-model img').src.endsWith('v3-0.png')),'simultaneous model rotations change only the two active walls');
    // Read the center of the button after the actual rotated wall and viewport transforms.
    const point=async(game,node)=>{
      const [b,v]=[node,document.querySelector('#venue')].map(n=>n.getBoundingClientRect());
      const px=[(b.x+b.width/2-v.x)*2688/v.width,(b.y+b.height/2-v.y)*3328/v.height];
      const res=await fetch('/field-point',{method:'POST',body:JSON.stringify({game,px})});
      if(!res.ok)throw Error(await res.text());return res.json();
    };
    for (const [round,size] of [[1,6],[2,10]]) {
      const key='mine'+round, rulesFromField=field[key].gameRules.games.minesweeper;
      renderNow(field[key]);
      const pboard=()=>byZone('P1','.mine-board'), tool=m=>byZone('P1','.mine-tool.mode-'+m);
      check(pboard().children.length===size*size && !pboard().textContent && tool('flag').querySelector('svg') &&
        tool('reveal').querySelector('svg') && tool('flag').offsetWidth===rulesFromField.toolbarRect.width/2 &&
        tool('reveal').offsetHeight===rulesFromField.toolbarRect.height && apart(tool('flag').getBoundingClientRect(),tool('reveal').getBoundingClientRect()),
        key+' opens with a blank square board and two separate illustrated buttons');
      let d=await point(key,tool('flag'));renderNow(d);
      check(tool('flag').getAttribute('aria-pressed')==='true',key+' visible flag button selects flag mode');
      d=await point(key,tool('reveal'));renderNow(d);
      d=await point(key,pboard().lastElementChild);renderNow(d);
      check(d.playerViews.P1.mine.revealed.includes(size*size-1) && !d.playerViews.P1.mine.hits.length &&
        pboard().querySelectorAll('.open').length===d.playerViews.P1.mine.safeProgress,key+' last cell on the rotated wall is reachable and safe');
      const board=pboard(), glyphs=[...board.querySelectorAll('.open .mine-cell-glyph')].filter(n=>/^[1-8]$/.test(n.textContent));
      const checkScale=shape=>check(glyphs.length>0 && glyphs.every(n=>{
        const cell=n.parentElement, cs=getComputedStyle(cell);
        const shortSide=Math.min(parseFloat(cs.width),parseFloat(cs.height));
        return Math.abs(parseFloat(getComputedStyle(n).fontSize)-shortSide*0.75)<0.05 &&
          contained(n.getBoundingClientRect(),cell.getBoundingClientRect());
      }),key+' scales and contains every clue on a '+shape+' board');
      checkScale('square');
      const original=board.style.cssText;
      board.style.width='300px';checkScale('narrow');
      board.style.width='448px';board.style.height='260px';checkScale('short');
      board.style.cssText=original;
      for(const phase of ['Locked','LastMs','Unlocked']){
        renderNow(field[key+phase]);
        const mask=byZone('P2','.mine-lock');
        check(!byZone('P1','.mine-lock') && (phase==='Unlocked' ? !mask :
          mask?.textContent.includes(phase==='LastMs'?'1s':'3s')),key+' personal red lock '+phase);
      }
    }
    renderNow(field.cube_count);
    const entry=byZone('P1','.numeric-entry-display');check(entry.offsetWidth===180 && entry.offsetTop>byZone('P1','.cube-player-model').offsetHeight,'double-width cube answer clears the full model');
    const before=field.cube_count.playerViews;
    const rotated=await point('cube_count',byZone('P1','.rotate-left'));
    renderNow(rotated);const turnedImage=byZone('P1','.cube-player-model img'),steadyImage=byZone('P2','.cube-player-model img');await Promise.all([turnedImage.decode(),steadyImage.decode()]);
    check(turnedImage.src.endsWith('v3-0.png') && steadyImage.src.endsWith('v0-0.png') && turnedImage.naturalWidth===660,'rotating player 1 swaps the baked PNG only on that wall');
    check(rotated.playerViews.P1.camera.azimuthDegrees===(before.P1.camera.azimuthDegrees+270)%360 && rotated.playerViews.P2.camera.azimuthDegrees===before.P2.camera.azimuthDegrees,'rendered left control rotates only the intended player');
    renderNow(field.solid_puzzle);
    for(const tile of document.querySelectorAll('[data-zone-id="P1"] .choice-tile')){
      const selected=await point('solid_puzzle',tile);
      check(selected.playerViews.P1.selection===tile.querySelector('strong').textContent,'displayed puzzle tile '+tile.querySelector('strong').textContent+' selects the matching piece');
    }
    const expectedPiece=field.results.solid_puzzle.results[0].answer.correctId;
    await point('solid_puzzle',[...document.querySelectorAll('[data-zone-id="P1"] .choice-tile')].find(t=>t.querySelector('strong').textContent===expectedPiece));
    check((await point('solid_puzzle',byZone('P1','.puzzle-confirm'))).playerViews.P1.done,'pressing the separate upper-right puzzle confirm submits the selected piece');
    renderNow(field.map_view);
    const correct=field.results.map_view.results[0].answer.correct;
    const mapWall=byZone('P1','.maze-select-map'),neighbour=byZone('P2','.maze-select-map');
    const picked=await point('map_view',byZone('P1','.maze-select-cell[aria-label^="'+correct.cell+'，"]'));
    renderNow(picked);
    check(mapWall===byZone('P1','.maze-select-map') && neighbour===byZone('P2','.maze-select-map') && mapWall.querySelector('.selected')?.dataset.cell===correct.cell,'picking a cell moves only the marker on the existing map');
    const headingIndex=field.map_view.gameRules.games.map_view.mazeHeadingButtons.findIndex(b=>b.heading===correct.heading);
    await point('map_view',document.querySelectorAll('[data-zone-id="P1"] .maze-heading-button')[headingIndex]);
    const answered=await point('map_view',byZone('P1','.maze-locate-confirm'));
    check(answered.playerViews.P1.done===true && !answered.playerViews.P2.done,'rendered maze cell, heading and confirm reach the engine for player one');
    renderNow(answered);
    check(byZone('P1','.maze-complete-note') && byZone('P1','.maze-personal-view') && byZone('P2','.maze-select-map'),'finished player keeps their picture while others can keep answering');
    renderNow(field.maze9);
    const id='P8',q9=field.maze9Answer;
    const untouched=await point('maze9',byZone(id,'.maze-personal-view'));
    check(JSON.stringify(untouched.playerViews[id].selection)===JSON.stringify(field.maze9.playerViews[id].selection),'touching the upper corridor does not select a cell');
    await point('maze9',byZone(id,'.maze-select-cell[aria-label^="'+q9.cell+'，"]'));
    await point('maze9',byZone(id,'.maze-heading-button[aria-label="選擇朝'+({north:'北',east:'東',south:'南',west:'西'}[q9.heading])+'"]'));
    const answer9=await point('maze9',byZone(id,'.maze-locate-confirm'));
    check(field.maze9.currentRound.question.layout.length===9 && answer9.playerViews[id].done && !answer9.playerViews.P1.done,'9×9 cell, direction and confirm submit independently for the eighth player');
    renderNow(field.lobby);
    check(document.querySelectorAll('.roster-marker').length===8 && getComputedStyle(document.querySelector('.roster-orbit')).animationName!=='none' && !document.querySelector('.lobby-join-hint,.lobby-player-circles'),'eight avatars orbit without the old two lines');
    check([...document.querySelectorAll('.roster-marker')].every(n=>n.querySelector('.orbit-rank')?.getClientRects().length===0 && !n.textContent.includes('分')),'unranked avatars have no rank badge or total');
    const tiles=[...document.querySelectorAll('.shared-game-tile')];
    check(tiles.length===9 && ['.shared-game-icon-glow','strong','small','.shared-game-prompt'].every(sel=>new Set(tiles.map(t=>t.querySelector(sel).offsetTop)).size===1),'icons, names and instructions align on all nine choices');
    const joinState=structuredClone(field.lobby);joinState.participantIds.pop();renderNow(joinState);
    const join=document.querySelector('.shared-join-button'),labels=[...join.children];check(labels.map(n=>n.textContent).join('/')==='按2秒/新增玩家' && labels.every(n=>contained(n.getBoundingClientRect(),join.getBoundingClientRect())),'two lines fit join button');
    renderNow(field.lobby);
    check(field.lobby.participantIds.every(id=>document.querySelector('.station-score[data-player="'+id+'"] strong')?.textContent==='0 分'),'each lobby player sees their floor station before playing');
    const rotor=document.querySelector('.roster-orbit'),marker=rotor.firstElementChild,spin=rotor.getAnimations()[0];
    check(!document.querySelector('.lobby-heading-roster') && document.querySelector('.lobby-menu-title'),'wall heading without duplicate avatars');
    renderNow(field.preview);
    check(!document.querySelector('.floor-game-layer'),'floor clears game logo on return to selection');
    check(rotor===document.querySelector('.roster-orbit') && marker===rotor.firstElementChild && spin===rotor.getAnimations()[0] && !document.querySelector('.orbit-caption,.orbit-confirm'),'selection retains live orbit animation and empty center');
    check((await point('menu',rotor)).phase===field.preview.phase,'floor center does not confirm');
    check((await point('menuCancel',document.querySelector('.shared-preview-wall-cancel'))).phase==='lobby','original wall cancel returns to lobby');
    const tutorial=await point('menu',document.querySelector('.shared-preview-wall-confirm'));renderNow(tutorial);
    check(!document.querySelector('.floor-game-layer'),'tutorial hold has the center to itself');
    check(tutorial.phase==='tutorial' && document.querySelector('#floor .shared-tutorial-complete') && rotor===document.querySelector('.roster-orbit'),'wall confirm opens tutorial with centered hold inside same live ring');
    for(const f of [field.countdown,...field.countdowns]){
      renderNow(f);const all=[...document.querySelectorAll('.game-countdown')];
      check(all.length>=f.participantIds.length && !document.querySelector("#floor .game-countdown") && all.every(n=>getComputedStyle(n).fontSize==='320px' && n.offsetHeight<=n.parentElement.clientHeight),'all rendered countdown digits match 320px and fit '+f.currentRound.gameId+' / '+f.participantIds.length);
    }
    renderNow(field.stages[0]);
    const sixteen=[...document.querySelectorAll('[data-zone-id="P1"] .poker-slot')];
    for(let i=0;i<sixteen.length;i++){
      const hit=await point('selection',sixteen[i]);if(hit.playerViews.P1.selected.join(',')!==String(i))throw Error('Incorrect poker index: '+i);
      await point('selection',sixteen[i]);
    }
    check(sixteen.length===16,'all 16 actual hit centers select and deselect the correct index across four rows');
    for(const step of [0,1,2]){
      const btn=byZone('P1','.poker-confirm');
      check(btn.textContent.endsWith(step+'/2') && btn.dataset.ready===String(step===2) && !byZone('P1','.selection-count'),'count and enabled state match '+step+' selected cards');
      if(step<2)renderNow(await point('selection',document.querySelectorAll('[data-zone-id="P1"] .poker-grid > div')[step]));
    }
    check((await point('selection',byZone('P1','.poker-confirm'))).playerViews.P1.locked,'raised ready button locks the chosen two cards');
    renderNow(field.rankedPoker);
    checkFaces('.poker-hand-strip .public-card','result cards show only rank and suit on personal and ranking walls');
    check(document.querySelector(".door-poker-wall .poker-standings") && !document.querySelector("#floor .poker-standings") && [...document.querySelectorAll(".poker-standing")].every(n=>contained(n.getBoundingClientRect(),n.closest(".door-poker-wall").getBoundingClientRect())),"eight hands fit the free doorway wall");
    const avatars=[...document.querySelectorAll('.poker-standing .scientist-avatar')].map(a=>a.getBoundingClientRect());
    check(avatars.length===8 && Math.max(...avatars.map(r=>r.top))-Math.min(...avatars.map(r=>r.top))<1,'eight avatar centers line up independent of name width');
    for(const row of field.rankedPoker.finalRankings){
      const spoke=rotor.querySelector('[data-id="'+row.zoneId+'"]');
      const label=spoke.querySelector('.orbit-rank'), style=getComputedStyle(label);
      check(spoke.dataset.rank===String(row.rank) && label.textContent==='第 '+row.rank+' 名' && !spoke.textContent.includes('分') &&
        style.borderBottomWidth==='0px' && !style.textDecorationLine.includes('underline'),'orbit shows rank only without an underline: '+row.zoneId);
    }
    const rows=field.rankedPoker.results[0].rows.slice().sort((a,b)=>(a.rank??99)-(b.rank??99));
    check([...document.querySelectorAll('.poker-standing')].every((r,i)=>r.dataset.player===rows[i].zoneId && r.querySelector('.poker-type').textContent===(rows[i].pokerHand?.name??'未選滿')) && document.querySelectorAll('.poker-standing').length===8,'eight door-wall hands in settled rank order, incomplete last');
    check(rows.filter(r=>r.pokerHand).every(r=>byZone(r.zoneId,'.poker-hand-strip').querySelectorAll('svg').length===5 && byZone(r.zoneId,'.poker-hand-strip').innerHTML===document.querySelector('[data-player="'+r.zoneId+'"] .poker-hand-strip').innerHTML),'every completed player sees the same five card pictures and outlines on personal and comparison walls');
    renderNow({...field.map_view,phase:'paused'});const pause=document.querySelector('#overlay').getBoundingClientRect(),ring=document.querySelector('#floor').getBoundingClientRect();
    check(rotor===document.querySelector('.roster-orbit') && (pause.right<=ring.left+1 || pause.left>=ring.right-1 || pause.bottom<=ring.top+1 || pause.top>=ring.bottom-1),'pause notice stays on wall and does not cover score ring');
    renderNow(data[4]);const first=document.querySelector('.final-results-wall [data-rank="1"].final-player-zone'),wall=first.closest('.final-results-wall');
    const c=first.getBoundingClientRect(),w=wall.getBoundingClientRect();
    check(wall.querySelectorAll('.final-player-zone').length===3 && Math.abs((c.top+c.bottom)-(w.top+w.bottom))<1 && Math.abs((c.left+c.right)-(w.left+w.right))<1,'actual champion card centered between runner-up and third');
    renderNow(data[3]);
    for(const expected of ['cross','cross','line','line']){
      const selected=await point('slither',byZone('P1','.slither-mode [data-mode='+expected+']'));renderNow(selected);
      const active='.slither-mode [aria-pressed=true]';
      check(byZone('P1',active).dataset.mode===expected && byZone('P2',active).dataset.mode==='line','dedicated '+expected+' button selects only its own player and mode');
    }
    renderNow(field.slitherReview);
    const slitherKey=field.slitherReview.currentRound.question.solution.length;
    check([...document.querySelectorAll('.zone .slither-svg')].length===4 &&
      [...document.querySelectorAll('.zone .slither-svg')].every(svg=>svg.querySelectorAll('.slither-solution').length===slitherKey),
      'all four result boards show the complete gold answer');
    check(byZone('P1','.slither-line.slither-wrong') && byZone('P1','.slither-line:not(.slither-wrong)') &&
      !byZone('P2','.slither-line') && !document.querySelector('#floor .slither-svg,.zone .slither-mode'),
      'result overlays belong to each player and no editing controls or floor answer remain');
    renderNow(field.cube_count);
    for(const action of ['backspace','clear']){
      const keys=field.cube_count.gameRules.games.cube_count.numericKeypadKeys;
      const rendered=[...document.querySelectorAll('[data-zone-id="P1"] .number-pad .key')];
      for(const digit of ['1','2'])await point('cube_count',rendered[keys.indexOf(digit)]);
      const next=await point('cube_count',rendered[keys.indexOf(action)]);
      check(next.playerViews.P1.entry===(action==='backspace'?'1':''),'raised keypad '+action+' works from the rendered position');
    }
    const correctCount=String(field.results.cube_count.results[0].answer.total);
    const keys=field.cube_count.gameRules.games.cube_count.numericKeypadKeys;
    const rendered=[...document.querySelectorAll('[data-zone-id="P4"] .number-pad .key')];
    for(const digit of correctCount)await point('cube_count',rendered[keys.indexOf(digit)]);
    check((await point('cube_count',byZone('P4','.numeric-confirm'))).playerViews.P4.done,'door-side player submits correct count using relocated keypad and separate confirm');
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
  const file=path.resolve('public','.'+(req.url.split('?')[0]==='/'?'/stage.html':req.url.split('?')[0]));
  if(!file.startsWith(path.resolve('public')+path.sep)||!fs.existsSync(file)){res.writeHead(404).end();return;}
  const mt={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.svg':'image/svg+xml','.wav':'audio/wav'};
  res.setHeader('content-type',mt[path.extname(file)]??'application/octet-stream');if(req.url==='/stage.js')res.end(fs.readFileSync(file,'utf8')+'\n;('+probe.toString()+')();');else fs.createReadStream(file).pipe(res);
});await new Promise(r=>server.listen(0,'127.0.0.1',r));
fs.mkdirSync('tmp',{recursive:true});const profile=fs.mkdtempSync(path.resolve('tmp','chrome-stage-'));const browser=spawn(process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless',...(process.env.STAGE_REDUCED_MOTION?['--force-prefers-reduced-motion']:[]),'--no-first-run','--disable-gpu','--disable-extensions','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+(process.env.STAGE_REDUCED_MOTION?'/?reduced=1':'/stage.html')],{windowsHide:true,stdio:'ignore'});
browser.once('error',err=>report({error:err.message}));const timeout=setTimeout(()=>report({error:'browser timeout'}),30000);try{const result=await done;console.log(result.error ?? `Chrome: ${result.length} checks passed`);if(result.error)process.exitCode=1;}finally{clearTimeout(timeout);browser.kill();server.closeAllConnections();server.close();}
