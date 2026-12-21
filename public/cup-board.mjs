import {SHOW_MS,COVER_MS,SHUFFLE_AT,slotPoint,identity,applyBeat,confirmRect} from './cup-layout.mjs';
const ns='http://www.w3.org/2000/svg';
export const cupArt='<path d="M-47 18 L-33 -28 Q-32 -33 -25 -34 Q0 -38 25 -34 Q32 -33 33 -28 L47 18Z" fill="#387abb" stroke="#a3d6fc" stroke-width="3"/><path d="M-28 -23 L-36 12" stroke="#8ac1e7" stroke-width="5" stroke-linecap="round"/><ellipse cy="-31" rx="30" ry="6" fill="#234863" stroke="#9cc8e4" stroke-width="2"/><path d="M-48 16 Q0 23 48 16 L49 23 Q0 34 -49 23Z" fill="#f5ca70" stroke="#634526" stroke-width="2"/>';
export const ballArt='<circle r="13" fill="#ff695e" stroke="#ffe4c8" stroke-width="3"/><circle cx="-4" cy="-4" r="3.5" fill="#fff2ce"/>';
const elem=(tag,attrs={},label)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(label!=null)n.textContent=label;return n;};
const translate=(x,y)=>'translate('+x+' '+y+')';
const positions=new WeakMap(), plans=new WeakMap(), movingBoards=new Set();
function motionPlan(q,extra){
  let variants=plans.get(q);if(!variants){variants=new Map();plans.set(q,variants);}if(variants.has(extra))return variants.get(extra);
  const order=identity(q.rows*3),points=order.map(i=>slotPoint(q.rows,i,extra)),beats=[];
  for(const pairs of [...(q.steps??[]),[]]){
    const source=[...order];applyBeat(order,pairs);
    const paths=[];
    for(let i=0;i<source.length;i++){
      const a=points[i],b=points[order.indexOf(source[i])];
      paths[source[i]]={a,dx:b.x-a.x,dy:b.y-a.y};
    }
    beats.push(paths);
  }
  const plan={beats};variants.set(extra,plan);return plan;
}
export function cupBoard(q,selected=[],elapsed=0,extra=0){
  const root=elem('svg',{class:'cup-board','data-phase':q.phase,viewBox:'0 128 640 '+(512+extra),role:'img','aria-label':'杯球戲法個人作答盤'});
  const result=q.phase==='result',answer=q.phase==='answer',open=q.phase==='show'||q.phase==='cover'||result;
  const title=result?'球的位置':answer?(q.lanes&&q.rows>1?'每排選 1 杯':'選出藏球的杯子'):open?'記住紅球的位置':q.lanes&&q.rows>1?'每排獨立換杯':'看清杯子換位';
  if(!answer)root.append(elem('text',{x:320,y:164,class:'cup-caption'},title));
  const n=q.rows*3,cups=[];
  if(q.lanes)for(let row=1;row<q.rows;row++){
    const y=(slotPoint(q.rows,row*3,extra).y+slotPoint(q.rows,row*3-3,extra).y)/2;
    root.append(elem('line',{class:'cup-lane-divider',x1:28,x2:612,y1:y,y2:y,stroke:'#83c7d3','stroke-width':3}));
  }
  for(let i=0;i<n;i++){
    const {x,y}=slotPoint(q.rows,i,extra);
    const pad=elem('g',{transform:translate(x,y),'data-slot':i});
    const marked=!result&&selected.includes(i),win=result&&q.solution.includes(i);
    if(answer||result)pad.append(elem('rect',{x:-85,y:-51,width:170,height:102,rx:16,class:win?'cup-hit win':marked?'cup-hit selected':'cup-hit'}));
    else pad.append(elem('ellipse',{cx:0,cy:26,rx:59,ry:7,fill:'#172c40'}));
    if(open&&(result?win:q.start.includes(i))){
      const ball=elem('g',{transform:translate(0,21),class:'cup-ball'});ball.innerHTML=ballArt;pad.append(ball);
    }
    root.append(pad);
  }
  for(let i=0;i<n;i++){
    const g=elem('g',{class:'cup-piece'});g.innerHTML=cupArt;root.append(g);cups.push(g);
  }
  if(answer){
    const r=confirmRect,ready=selected.length===q.balls;
    const control=elem('g',{class:'cup-confirm','data-ready':String(ready),'aria-label':'確定 '+selected.length+'/'+q.balls});
    control.append(elem('rect',{...r,rx:15}),elem('text',{x:320,y:r.y+r.height/2+1},'確定　'+selected.length+' / '+q.balls));root.append(control);
  }else{
    const note=result?'亮框與紅球標出正解':q.lanes&&q.rows>1?'每排 3 杯，各藏 1 球':q.rows===1?'3 杯藏 1 球':'九宮格換位・共 '+q.balls+' 顆球';
    root.append(elem('text',{x:320,y:596+extra,class:'cup-footnote'},note));
  }
  positions.set(root,{q,plan:motionPlan(q,extra),cups,last:[],selection:selected.join(',')});
  if(q.phase==='cover'||q.phase==='shuffle')movingBoards.add(root);
  paintCups(root,elapsed);return root;
}
// Highlight in place: quick taps on adjacent cups must keep the same mounted board.
export function updateCupSelection(root,selected=[]){
  const view=positions.get(root);if(!view||view.q.phase!=='answer')return;
  const key=selected.join(',');if(key===view.selection)return;view.selection=key;
  for(const slot of root.querySelectorAll('[data-slot]'))slot.firstElementChild.classList.toggle('selected',selected.includes(Number(slot.dataset.slot)));
  const button=root.querySelector('.cup-confirm'),count=selected.length+' / '+view.q.balls;
  button.dataset.ready=String(selected.length===view.q.balls);
  button.setAttribute('aria-label','確定 '+count);button.querySelector('text').textContent='確定　'+count;
}
export function paintCups(root,ms){
  const {q,plan,cups,last}=positions.get(root);
  // The eight walls share one trajectory calculation for each animation frame.
  if(plan.at!==ms){
    const t=q.phase==='shuffle'?Math.max(0,(ms-SHUFFLE_AT)/q.beatMs):0;
    const k=Math.min(plan.beats.length-1,Math.floor(t)),u=Math.min(1,t-k),p=u*u*(3-2*u),arc=Math.sin(Math.PI*p);
    const lift=q.phase==='show'||q.phase==='result'?37:q.phase==='cover'?37*Math.max(0,Math.min(1,1-(ms-SHOW_MS)/COVER_MS)):0;
    plan.transforms=plan.beats[k].map(({a,dx,dy})=>translate(a.x+dx*p-Math.sign(dy)*50*arc,a.y+dy*p+Math.sign(dx)*34*arc-lift));
    plan.at=ms;
  }
  plan.transforms.forEach((pose,id)=>{if(last[id]!==pose){cups[id].setAttribute('transform',pose);last[id]=pose;}});
}
let clock=null,raf=0;
// Never stop between snapshots or move backwards to match a late packet.
const elapsedAt=now=>clock.ms+Math.max(0,now-clock.at)+clock.drift*Math.min(1,Math.max(0,now-clock.at)/800);
export function syncCupAnimation(round,active){
  const q=round?.question,phase=q?.phase;
  if(!active||round?.gameId!=='cup_shuffle'||!['cover','shuffle'].includes(phase)){
    clock=null;if(raf)cancelAnimationFrame(raf);raf=0;movingBoards.clear();return;
  }
  const now=performance.now(),ms=round.elapsedMs;
  if(!clock||clock.id!==round.id||clock.phase!==phase){
    clock={id:round.id,phase,ms,at:now,sample:ms,drift:0};
  }else if(ms>clock.sample){
    const local=elapsedAt(now),error=ms-local;
    Object.assign(clock,{at:now,sample:ms,ms:error>1000?ms:local,drift:error>1000?0:Math.max(-100,Math.min(100,error))});
  }
  clock.end=phase==='cover'?SHUFFLE_AT:SHUFFLE_AT+q.beats*q.beatMs;
  if(raf)return;
  const frame=now=>{
    const end=clock.end,ms=Math.min(end,elapsedAt(now));
    for(const board of movingBoards){
      if(!board.isConnected){movingBoards.delete(board);continue;}
      if(positions.get(board).q.phase===clock.phase)paintCups(board,ms);
    }
    raf=ms<end?requestAnimationFrame(frame):0;
  };
  raf=requestAnimationFrame(frame);
}
