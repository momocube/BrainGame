import {LEVELS,identity,applyBeat,phaseAt} from '../public/cup-layout.mjs';
const sorted=xs=>[...xs].sort((a,b)=>a-b);
const same=(a,b)=>a.length===b.length && a.every((x,i)=>x===b[i]);
function solutionFor(q){
  const order=identity(3*q.rows);for(const pairs of q.steps)applyBeat(order,pairs);
  return sorted(q.start.map(id=>order.indexOf(id)));
}
export function makeCupQuestion(round,rng){
  const level=LEVELS[round-1],n=level.rows*3,ids=identity(n);
  for(let attempt=0;attempt<60;attempt++){
    const steps=[],order=[...ids],crossed=new Set();
    for(let beat=0;beat<level.beats;beat++){
      // In mixed play, alternating horizontal and vertical exchanges link the whole grid.
      const vertical=!level.lanes && beat%2===1;
      const pairs=Array.from({length:level.rows},(_,lane)=>{
        const first=attempt===59 ? (level.lanes ? Number(beat===level.beats-1 && level.beats%2===0) : Math.floor(beat/2)%2) : rng(2);
        const a=vertical?first*3+lane:lane*3+first, b=a+(vertical?3:1);
        if(vertical){crossed.add(order[a]);crossed.add(order[b]);}
        return [a,b];
      });
      applyBeat(order,pairs);steps.push(pairs);
    }
    const moved=ids.filter(id=>order.indexOf(id)!==id && (level.lanes||crossed.has(id)));
    const pools=level.lanes?Array.from({length:level.rows},(_,r)=>moved.filter(id=>Math.floor(id/3)===r)):[moved];
    if(pools.some(p=>p.length<(level.lanes?1:level.balls)))continue;
    const start=level.lanes?pools.map(p=>p[rng(p.length)]):Array.from({length:level.balls},()=>moved.splice(rng(moved.length),1)[0]);
    const q={...level,start:sorted(start),steps};q.solution=solutionFor(q);return q;
  }
  throw new Error('杯球換位未成功');
}
export function validCupQuestion(q,round){
  const l=LEVELS[round-1];if(!l || !q || Object.entries(l).some(([k,v])=>q[k]!==v))return false;
  const n=q.rows*3,valid=i=>Number.isInteger(i)&&i>=0&&i<n;
  if(!Array.isArray(q.start)||q.start.length!==q.balls||new Set(q.start).size!==q.balls||!q.start.every(valid)||
    !Array.isArray(q.steps)||q.steps.length!==l.beats||!Array.isArray(q.solution))return false;
  if(q.lanes&&new Set(q.start.map(i=>Math.floor(i/3))).size!==q.rows)return false;
  const order=identity(n),crossed=new Set();
  for(const pairs of q.steps){
    if(!Array.isArray(pairs)||pairs.length!==q.rows||new Set(pairs.flat()).size!==2*pairs.length)return false;
    for(const pair of pairs){
      if(!Array.isArray(pair)||pair.length!==2||!pair.every(valid))return false;
      const [a,b]=pair,dy=Math.abs(Math.floor(a/3)-Math.floor(b/3));
      if(Math.abs(a%3-b%3)+dy!==1 || (q.lanes&&dy))return false;
      if(dy){crossed.add(order[a]);crossed.add(order[b]);}
    }
    applyBeat(order,pairs);
  }
  return q.start.every(id=>order.indexOf(id)!==id&&(q.lanes||crossed.has(id))) && same(solutionFor(q),q.solution);
}
export function cupAction(player,action,q,ms,lockSeconds){
  if(phaseAt(q,ms)!=='answer'||ms<player.wrongUntilMs)return false;
  if(action.type==='pick_cup'){
    const i=action.index;
    if(!Number.isInteger(i)||i<0||i>=q.rows*3)return false;
    if(player.selected.includes(i))player.selected=player.selected.filter(v=>v!==i);
    else {
      if(q.lanes)player.selected=player.selected.filter(v=>Math.floor(v/3)!==Math.floor(i/3));
      if(player.selected.length>=q.balls)return false;
      player.selected.push(i);
    }
    return true;
  }
  if(action.type!=='confirm'||player.selected.length!==q.balls)return false;
  if(same(sorted(player.selected),q.solution))player.doneAtMs=ms;
  else {player.selected=[];player.wrongUntilMs=ms+lockSeconds*1000;}
  return true;
}
export function cupPublic(q,ms,result){
  const phase=result?'result':phaseAt(q,ms);
  return {rows:q.rows,balls:q.balls,lanes:q.lanes,beats:q.beats,beatMs:q.beatMs,phase,
    ...(['show','cover'].includes(phase)&&{start:[...q.start]}),
    ...(phase==='shuffle'&&{steps:q.steps}),
    ...(result&&{solution:[...q.solution]})};
}
