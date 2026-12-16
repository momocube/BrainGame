// Usage: PLAYWRIGHT_MODULE=<installed playwright> node scripts/audit-field-wall.mjs [count ...]
// Uses the real engine, stage DOM and stylesheet; only the transport is replaced in the test server.
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import {createRequire} from 'node:module';
import {GameEngine} from '../src/game-engine.mjs';import {createStageSnapshot} from '../src/stage-view.mjs';
import {pokerTiming} from '../public/poker-timing.mjs';import {answerAt} from '../public/cup-layout.mjs';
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
try{const page=await b.newPage({viewport:{width:1344,height:1920},reducedMotion:'reduce'});page.on('pageerror',x=>errors.push(String(x)));
await page.goto('http://127.0.0.1:'+host.address().port+'/?audio=off');await page.waitForFunction(()=>typeof window.auditPaint==='function');
for(const count of (process.argv.slice(2).length?process.argv.slice(2).map(Number):[1,2,3,4,5,6,7,8,9,10])){
 e=new GameEngine({rules,zones,seedFactory:()=>97});e.startSession({initialPlayerCount:count});
 const tick=ms=>{while(ms>0){const n=Math.min(1000,ms);e.tick(n);ms-=n;}};
 async function inspect(game,phase){const s=snap();const result=await page.evaluate(({s,phase})=>{window.auditPaint(s);
 const issues=[], geometries=[];const sel='.number-pad .key:not(.key-spacer),.numeric-confirm,.model-rotate-button,.model-auto-rotate,.puzzle-confirm,.mine-tool,.slither-clear,.slither-undo,.maze-locate-confirm,.maze-heading-button,.poker-confirm,.cup-confirm,.zone-result-heading,.zone-result-detail,.round-completion-label,.personal-answer-title,.slither-result-key,.maze-answer-caption,.zone-result-identity .scientist-name,.player-total-score,.zone-detail,.keypad-heading,.choice-tile strong,.floor-subtitle,.sum-grid-question .floor-title,.cup-caption,.cup-footnote,.game-countdown,.poker-type,.poker-place';
 const valid=(x)=>x.width>.1&&x.height>.1;
 const angleOf=n=>{const z=n.closest('.zone'),m=(n.closest('.zone-content')?.style.transform??'').match(/rotate\((-?\d+)deg\)/);return Number(m?.[1]??z?.dataset.rotation??0)};
 const ink=(r,n)=>{const a=angleOf(n),c=getComputedStyle(n),fs=parseFloat(c.fontSize)||16,lh=parseFloat(c.lineHeight)||fs*1.2,d=Math.max(0,(lh-fs)*.18);return a===90||a===270?{...r,left:r.left+d,right:r.right-d}:{...r,top:r.top+d,bottom:r.bottom-d}};
 for(const z of document.querySelectorAll('.zone[data-zone-id]')){if (!s.playerViews[z.dataset.zoneId]?.joined)continue;const w=z.getBoundingClientRect(),id=z.dataset.zoneId;
 const outside=(inner,outer,t=.8)=>inner.left<outer.left-t||inner.right>outer.right+t||inner.top<outer.top-t||inner.bottom>outer.bottom+t;
 for(const n of z.querySelectorAll(sel)){const box=n.getBoundingClientRect();if(!valid(box))continue;
 const problem=(where,t)=>issues.push([id,typeof n.className==='string'?n.className:n.getAttribute('class'),n.textContent.trim().slice(0,25),where,t]);
 if(outside(box,w))problem('outside station','');
 const walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);while(walker.nextNode()){const node=walker.currentNode;if(!node.textContent.trim())continue;
 const range=document.createRange();range.selectNodeContents(node);for(const r of range.getClientRects()){if(!valid(r))continue;const ir=ink(r,n);if(outside(ir,box))problem('text outside control',node.textContent.trim().slice(0,12));let a=n.parentElement;while(a&&a!==z.parentElement){if(/hidden|clip/.test(getComputedStyle(a).overflow)&&outside(ir,a.getBoundingClientRect())){problem('cropped by '+a.className,node.textContent.trim().slice(0,12));break;}a=a.parentElement;}}}
 }
 for(const n of z.querySelectorAll('.maze-select-map,.maze-personal-view,.slither-svg,.number-pad,.mine-board,.puzzle-answer-svg,.cube-player-model,.solid-player-model,.sum-grid-board,.poker-grid,.sequence-board-wrap,.cup-board')){let a=n.parentElement;const nr=n.getBoundingClientRect();while(a&&a!==z.parentElement){if(/hidden|clip/.test(getComputedStyle(a).overflow)&&outside(nr,a.getBoundingClientRect(),1.6)){issues.push([id,n.getAttribute('class'),'board','cropped by '+a.className,'']);break;}a=a.parentElement;}}
 if(id==='P10'){const body=z.querySelector('.zone-body'),r=body.getBoundingClientRect();geometries.push([phase,Math.round((r.width/w.width)*100),Math.round(body.clientHeight)]);}
 }return {issues,geometries};},{s,phase});
 phases++;stations+=count;if(count===10)samples.push([game,...result.geometries]);for(const [id,cls,label,reason,detail] of result.issues){const k=[count,game,phase,cls,reason].join('|');if(!issues.has(k))issues.set(k,[id,label,detail]);}
 }
 for(const game of Object.keys(rules.games)){e.selectGame(game);e.confirmGameSelection();if(game==='cup_shuffle')e.state.gameRoundIndex=4;e.startAfterTutorial();await inspect(game,'countdown');tick(3000);await inspect(game,'playing');
 const r=e.state.currentRound;if(game==='cup_shuffle'){tick(answerAt(r.question));await inspect(game,'select');}if(game==='memory_poker'){const t=pokerTiming(rules.games[game]);tick(t.memoryEnd+2);for(const id of e.state.participantIds){for(const i of [0,1])e.act(id,{type:'toggle_card',index:i});e.act(id,{type:'confirm'});}await inspect(game,'select');}
 e.finishRound('deadline');await inspect(game,'reveal');e.returnToLobby();}
}
console.log(JSON.stringify({phases,stations,errors,issues:Object.fromEntries(issues),samples},null,2));if(issues.size||errors.length)process.exitCode=1;
}finally{await b.close();host.closeAllConnections();host.close();}
