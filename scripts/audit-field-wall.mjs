// Usage: PLAYWRIGHT_MODULE=<installed playwright> node scripts/audit-field-wall.mjs [count ...]
// Uses the real engine, stage DOM and stylesheet; only the transport is replaced in the test server.
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import {createRequire} from 'node:module';
import {GameEngine} from '../src/game-engine.mjs';import {createStageSnapshot} from '../src/stage-view.mjs';
import {pokerTiming} from '../public/poker-timing.mjs';import {answerAt} from '../public/cup-layout.mjs';
import {sumGridQuestion} from '../src/sum-grid.mjs';
import {auditRectangleBank} from './audit-rectangle-gallery.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const json=f=>JSON.parse(fs.readFileSync('config/'+f+'.json'));const rules=json('game-rules.v1'),zones={...json('player-zones.704'),profilePlan:json('player-layouts.704')};
let e=new GameEngine({rules,zones});const snap=()=>createStageSnapshot(e,e.rules,zones);
const host=http.createServer((req,res)=>{const p=new URL(req.url,'http://localhost').pathname;
 if(p==='/api/events'){res.writeHead(200,{'content-type':'text/event-stream'});res.write(': audit\n\n');return;}
 if(p.startsWith('/api/')){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(p==='/api/state'?snap():{}));return;}
 const f=path.join('public',p==='/'?'stage.html':decodeURIComponent(p.slice(1)));if(!fs.existsSync(f)){res.writeHead(404).end();return;}
 const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.svg':'image/svg+xml','.png':'image/png'};res.writeHead(200,{'content-type':mime[path.extname(f)]||'application/octet-stream'});
 if(p==='/stage.js'){res.end(fs.readFileSync(f,'utf8')+'\nwindow.auditPaint=renderNow;');return;}fs.createReadStream(f).pipe(res);
});await new Promise(r=>host.listen(0,'127.0.0.1',r));
const b=await chromium.launch({headless:true,channel:'chrome'});let phases=0,stations=0;const issues=new Map(),samples=[],errors=[];
const proof=process.env.WALL_PROOF_DIR;
if(proof)fs.mkdirSync(proof,{recursive:true});
try{const page=await b.newPage({viewport:{width:1344,height:1920},deviceScaleFactor:proof?2:1,reducedMotion:'reduce'});page.on('pageerror',x=>errors.push(String(x)));
await page.goto('http://127.0.0.1:'+host.address().port+'/?audio=off');await page.waitForFunction(()=>typeof window.auditPaint==='function');
for(const count of (process.argv.slice(2).length?process.argv.slice(2).map(Number):[1,2,3,4,5,6,7,8,9,10])){
 e=new GameEngine({rules,zones,seedFactory:()=>97});e.startSession({initialPlayerCount:count});
 const tick=ms=>{while(ms>0){const n=Math.min(1000,ms);e.tick(n);ms-=n;}};
 async function inspect(game,phase){const s=snap();const result=await page.evaluate(({s,phase})=>{window.auditPaint(s);
 const issues=[], geometries=[];const sel='.number-pad .key:not(.key-spacer),.numeric-confirm,.model-rotate-button,.model-auto-rotate,.puzzle-confirm,.mine-tool,.slither-clear,.slither-undo,.maze-locate-confirm,.maze-heading-button,.poker-confirm,.cup-confirm,.zone-result-heading,.zone-result-detail,.round-completion-label,.personal-answer-title,.slither-result-key,.maze-answer-caption,.zone-result-identity .scientist-name,.player-total-score,.zone-detail,.keypad-heading,.choice-tile strong,.floor-subtitle,.sum-grid-question .floor-title,.cup-caption,.cup-footnote,.game-countdown,.poker-type,.poker-place';
 const headers=['.player-game-title','.player-round-progress','.player-time-label','.player-time-value','.zone-player-identity .scientist-name','.zone-result-identity .scientist-name','.zone-result-heading','.zone-result-detail'];
 const fields=headers.concat('.sequence-hearts','.personal-poker-row .scientist-name','.personal-poker-hand .round-completion-label','.personal-community>strong','.slither-rule-note','.rectangle-results-title','.solution-number');
 const valid=(x)=>x.width>.1&&x.height>.1;
 const scaledSize=n=>{let f=parseFloat(getComputedStyle(n).fontSize);for(let p=n;p&&p.id!=='zones';p=p.parentElement){const t=getComputedStyle(p).transform;if(t!=='none'){const m=new DOMMatrix(t);f*=Math.hypot(m.a,m.b);}}return f;};
 const ref=document.querySelector('.zone[data-zone-id="P4"]');
 const shape=n=>[n.offsetLeft,n.offsetTop,n.offsetWidth,n.offsetHeight];
 const angleOf=n=>{const z=n.closest('.zone'),m=(n.closest('.zone-content')?.style.transform??'').match(/rotate\((-?\d+)deg\)/);return Number(m?.[1]??z?.dataset.rotation??0)};
 const ink=(r,n)=>{const a=angleOf(n),c=getComputedStyle(n),fs=parseFloat(c.fontSize)||16,lh=parseFloat(c.lineHeight)||fs*1.2,d=Math.max(0,(lh-fs)*.18);return a===90||a===270?{...r,left:r.left+d,right:r.right-d}:{...r,top:r.top+d,bottom:r.bottom-d}};
 for(const z of document.querySelectorAll('.zone[data-zone-id]')){if (!s.playerViews[z.dataset.zoneId]?.joined)continue;const w=z.getBoundingClientRect(),id=z.dataset.zoneId;
 const outside=(inner,outer,t=.8)=>inner.left<outer.left-t||inner.right>outer.right+t||inner.top<outer.top-t||inner.bottom>outer.bottom+t;
 if(s.participantIds.length>=9&&ref){
   for(const key of headers){const n=z.querySelector(key),b=ref.querySelector(key);
     const rendered=n&&b?Math.min(n.getBoundingClientRect().width/640,n.getBoundingClientRect().height/640):1;
     if(n&&b&&Math.abs(scaledSize(n)*rendered-scaledSize(b)*rendered)>.05)issues.push([id,key,'header font size differs',String(scaledSize(n)),String(scaledSize(b))]);}
   if(['P8','P9'].includes(id))for(const key of ['.zone-content','.zone-header','.zone-body','.number-pad','.mine-board','.poker-grid','.personal-community','.numeric-confirm','.maze-select-map','.puzzle-confirm','.cup-board','.sequence-board-wrap','.slither-svg','.personal-poker-table']){
     const n=z.querySelector(key),b=ref.querySelector(key);if(n instanceof HTMLElement&&b instanceof HTMLElement&&shape(n).some((v,i)=>Math.abs(v-shape(b)[i])>1))issues.push([id,key,'door layout differs from side wall',JSON.stringify(shape(n)),JSON.stringify(shape(b))]);
   }
 }
 const note=z.querySelector('.slither-rule-note');
 if(note){
   const desc=note.getBoundingClientRect(),overlaps=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left)+.3 && Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+.3;
   for(const target of z.querySelectorAll('.slither-clear,.slither-undo,.slither-mode,.slither-svg circle'))if(overlaps(desc,target.getBoundingClientRect())){issues.push([id,'slither-rule-note',target.className?.baseVal??target.className,'overlapping instruction','']);break;}
 }
 if(s.currentRound?.question?.kind==='target_sum_rectangles'){
   const cards=[...z.querySelectorAll('.rectangle-example')],expected=s.results[0]?.answer?.blocks??[];
   if(s.phase==='round_results'){
     const seen=new Set();if(cards.length!==expected.length||cards.some((n,i)=>{
       const mark=n.querySelector('.sum-grid-match'),box=n.getBoundingClientRect();
       if(!mark||outside(box,w)||seen.has(n.dataset.box)||!valid(box))return true;
       seen.add(n.dataset.box);
       const x=+mark.getAttribute('x'),y=+mark.getAttribute('y'),r=x+(+mark.getAttribute('width')),b=y+(+mark.getAttribute('height'));
       return String(expected[i])!==String([Math.floor(x/80),Math.floor(y/80),Math.ceil(r/80),Math.ceil(b/80)])||!valid(mark.getBoundingClientRect())||outside(mark.getBoundingClientRect(),box);
     }))issues.push([id,'rectangle gallery','missing, wrong or cropped rectangle','reveal','']);
   }else if(cards.length)issues.push([id,'rectangle gallery','answer visible early','playing','']);
 }
 if(s.phase==='round_results'&&s.currentRound?.gameId==='memory_poker'){
   const expected=s.results[0].rows.slice().sort((a,b)=>(a.rank??Infinity)-(b.rank??Infinity));
   const rows=[...z.querySelectorAll('.personal-poker-row')];
   if(s.questionPanels.length||rows.length!==expected.length||rows.some((row,i)=>row.dataset.player!==expected[i].zoneId||row.classList.contains('own-hand')!==(expected[i].zoneId===id)||row.querySelector('.poker-type').textContent!==(expected[i].pokerHand?.name??'未選滿')||row.querySelectorAll('.hand-card').length!==(expected[i].pokerHand?5:0)))issues.push([id,'personal-poker-table','roster, hands or order differs from engine','results','']);
 }
 for(const n of z.querySelectorAll([sel,...fields].join(','))){const box=n.getBoundingClientRect();if(!valid(box))continue;
 const problem=(where,t)=>issues.push([id,typeof n.className==='string'?n.className:n.getAttribute('class'),n.textContent.trim().slice(0,25),where,t]);
 if(outside(box,w))problem('outside station','');
 const walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);while(walker.nextNode()){const node=walker.currentNode;if(!node.textContent.trim())continue;
 const range=document.createRange();range.selectNodeContents(node);for(const r of range.getClientRects()){if(!valid(r))continue;const ir=ink(r,n);if(outside(ir,box))problem('text outside control',node.textContent.trim().slice(0,12));let a=n.parentElement;while(a&&a!==z.parentElement){if(/hidden|clip/.test(getComputedStyle(a).overflow)&&outside(ir,a.getBoundingClientRect())){problem('cropped by '+a.className,node.textContent.trim().slice(0,12));break;}a=a.parentElement;}}}
 }
 for(const n of z.querySelectorAll('.maze-select-map,.maze-personal-view,.slither-svg,.number-pad,.mine-board,.puzzle-answer-svg,.cube-player-model,.solid-player-model,.sum-grid-board,.poker-grid,.sequence-board-wrap,.cup-board')){let a=n.parentElement;const nr=n.getBoundingClientRect();while(a&&a!==z.parentElement){if(/hidden|clip/.test(getComputedStyle(a).overflow)&&outside(nr,a.getBoundingClientRect(),1.6)){issues.push([id,n.getAttribute('class'),'board','cropped by '+a.className,'']);break;}a=a.parentElement;}}
 if(z.querySelector('.long-station .maze-personal-view img')&&z.querySelector('.maze-select-map')){
   const view=z.querySelector('.maze-personal-view'),map=z.querySelector('.maze-select-map'),button=z.querySelector('.maze-locate-confirm,.maze-personal-caption');
   const scale=z.offsetWidth/640,imgHeight=Math.min(view.offsetWidth*.6,view.offsetHeight);
   const gap=(map.offsetTop-view.offsetTop-(view.offsetHeight+imgHeight)/2)*scale;
   const width=imgHeight/.6*scale,height=imgHeight*scale;
   if(width<275||height<165||gap<3||gap>8||button.offsetLeft<view.offsetLeft+view.offsetWidth||button.offsetWidth>=button.offsetHeight)issues.push([id,'maze geometry','image / gap / confirm',JSON.stringify({width,height,gap}),phase]);
   if(id==='P10')geometries.push(['corridor wall px',Math.round(width),Math.round(height),Number(gap.toFixed(1)),Number((button.offsetWidth*scale).toFixed(1)),Number((button.offsetHeight*scale).toFixed(1))]);
 }
 if(id==='P10'){const body=z.querySelector('.zone-body'),r=body.getBoundingClientRect();geometries.push([phase,Math.round((r.width/w.width)*100),Math.round(body.clientHeight)]);}
 }return {issues,geometries};},{s,phase});
 if(proof&&count===10&&((game==='slitherlink'&&phase==='playing')||(game==='zero_sum_grid'&&phase==='reveal')||(['cube_count','solid_puzzle'].includes(game)&&phase==='playing')||(game==='memory_poker'&&['select','reveal'].includes(phase))||(game==='minesweeper'&&phase==='playing')||(game==='map_view'&&['playing','reveal'].includes(phase)))){
   for(const id of ['P1','P4','P8']){
     const img=await page.locator('.zone[data-zone-id="'+id+'"]').screenshot(),inverse=90-s.zones.find(z=>z.id===id).rotationDegrees;
     const upright=await page.evaluate(async({src,degrees})=>{const im=new Image();im.src=src;await im.decode();const canvas=document.createElement('canvas'),side=degrees%180!==0;canvas.width=side?im.height:im.width;canvas.height=side?im.width:im.height;const c=canvas.getContext('2d');c.translate(canvas.width/2,canvas.height/2);c.rotate(degrees*Math.PI/180);c.drawImage(im,-im.width/2,-im.height/2);return canvas.toDataURL('image/png').split(',')[1];},{src:'data:image/png;base64,'+img.toString('base64'),degrees:inverse});
     fs.writeFileSync(path.join(proof,[game,phase,id].join('-')+'.png'),Buffer.from(upright,'base64'));
   }
 }
 phases++;stations+=count;if(count===10)samples.push([game,...result.geometries]);for(const [id,cls,label,reason,detail] of result.issues){const k=[count,game,phase,cls,reason].join('|');if(!issues.has(k))issues.set(k,[id,label,detail]);}
 }
 for(const game of Object.keys(rules.games)){e.selectGame(game);e.confirmGameSelection();if(game==='cup_shuffle')e.state.gameRoundIndex=4;e.startAfterTutorial();await inspect(game,'countdown');tick(3000);
 if(game==='zero_sum_grid'&&count===10&&process.env.AUDIT_RECTANGLES){
   const most=json('sum-grid-bank.v2').questions.reduce((a,b)=>a.count>b.count?a:b);
   e.state.currentRound.question=sumGridQuestion(most.round,()=>0,{sumGridSet:most.set});
 }
 await inspect(game,'playing');
 const r=e.state.currentRound;
 if(game==='cup_shuffle'){tick(answerAt(r.question));await inspect(game,'select');}
 if(game==='memory_sequence'){tick(r.question.memorySeconds*1000+1);await inspect(game,'answer');}
 if(game==='memory_poker'){
   const t=pokerTiming(rules.games[game]);tick(t.communityEnd+1);await inspect(game,'memorize');tick(t.memoryEnd-t.communityEnd);await inspect(game,'select');
   for(const [index,id] of e.state.participantIds.entries()){
     for(const i of [index%8,15-index%8])e.act(id,{type:'toggle_card',index:i});
     e.act(id,{type:'confirm'});
   }
   await inspect(game,'locked');
 }
 e.finishRound('deadline');await inspect(game,'reveal');
 if(game==='zero_sum_grid'&&count===10&&process.env.AUDIT_RECTANGLES)samples.push(['full rectangle bank',await auditRectangleBank(page,snap(),json('sum-grid-bank.v2').questions)]);
 e.returnToLobby();}
}
console.log(JSON.stringify({phases,stations,errors,issues:Object.fromEntries(issues),samples},null,2));if(issues.size||errors.length)process.exitCode=1;
}finally{await b.close();host.closeAllConnections();host.close();}
