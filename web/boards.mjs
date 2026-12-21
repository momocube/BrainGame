import {sumGridBoardSvg} from '../public/sum-grid-board.mjs';
import {slitherlinkBoardSvg,slitherlinkEdgeEndpoints} from '../public/slitherlink-board.mjs';
import {cupBoard,syncCupAnimation} from '../public/cup-board.mjs';
import {createRotationView,updateRotationView} from '../public/spatial-rotation.mjs';
import {cellLabel} from '../public/maze-locate/maze-map.mjs';
import {pieces} from 'game-media';

const heads={north:'↑ 北',east:'→ 東',south:'↓ 南',west:'← 西'};
const button=(label,attrs='',cls='',disabled=false)=>`<button ${attrs} class="${cls}" ${disabled?'disabled':''}>${label}</button>`;
const confirm=disabled=>button('確認作答','data-type="confirm"','start submit',disabled);
const active=b=>b?'chosen':'';
const grid=(n,items,cls='')=>`<div class="board ${cls}" style="--n:${n}">${items.join('')}</div>`;
const cell=(type,i)=>`data-type="${type}" data-index="${i}"`;
function keypad(entry){
  const keys=['1','2','3','4','5','6','7','8','9','clear','0','backspace'];
  return `<div class="keypad"><output>${entry||'輸入答案'}</output>${grid(3,keys.map(k=>button(({clear:'清除',backspace:'⌫'})[k]||k,`data-key="${k}"`)))}${button('確認作答','data-key="confirm"','start submit',!entry)}</div>`;
}
function slither(q,s){
  const {cols,rows}=q;
  const sides=s.edges.map((v,i)=>{
    const [[x,y],[u,w]]=slitherlinkEdgeEndpoints(i,cols,rows);
    const size=100/(cols+.8);
    const style=`left:${((x+u)/2+.4)*size}%;top:${((y+w)/2+.4)*size}%;width:${(y===w?.75:.44)*size}%;height:${(x===u?.75:.44)*size}%`;
    return button('',`style="${style}" ${cell('mark_edge',i)} aria-label="邊 ${i+1} ${['空白','線','叉'][v]}"`,'edge');
  });
  return `<div class="slither"><div class="loop">${slitherlinkBoardSvg({...q,edges:s.edges})}${sides.join('')}</div>
    <div class="actions">${button('畫線','data-type="set_edge_mode" data-mode="line"',active(s.mode==='line'))}
    ${button('打叉','data-type="set_edge_mode" data-mode="cross"',active(s.mode==='cross'))}
    ${button('復原','data-type="undo"','',!s.canUndo)}${button('清空','data-type="clear_edges"')}</div></div>`;
}
function maze(q,p,a){
  const selected=a?.correct||p.selection;
  const map=grid(q.layout[0].length,q.layout.flatMap((line,y)=>[...line].map((ch,x)=>{
    const label=cellLabel(y,x);
    if(ch==='#')return '<span></span>';
    const here=selected?.cell===label;
    return button(here?(heads[selected.heading]?.[0]||'●'):'',`aria-label="${label}" data-type="select_position" data-cell="${label}"`,active(here));
  })),'maze');
  return `<div class="split"><div class="view">${q.viewSvg}<p>上方為北，請對照左右兩側的岔路。</p></div><div>${map}
    <div class="actions">${Object.entries(heads).map(([h,text])=>button(text,`data-type="select_heading" data-heading="${h}"`,active(h===selected?.heading),!selected)).join('')}</div>
    ${confirm(!selected?.heading)}</div></div>`;
}
function poker(q,p){
  const card=c=>`<span class="card ${/[♥♦]/.test(c)?'red':''}">${c}</span>`;
  return `<div class="poker"><div class="community">${q.community?q.community.map(card).join(''):'蓋牌後揭曉三張公共牌'}</div>
    ${grid(4,Array.from({length:16},(_,i)=>button(q.cards?card(q.cards[i]):'◆',cell('toggle_card',i)+` aria-label="第 ${i+1} 張"`,active(p.selected.includes(i)),p.locked||q.stage==='memory')))}
    ${confirm(p.locked||p.selected.length!==2)}</div>`;
}
function mines(q,p,answer){
  const m=p.mine;
  const tiles=Array.from({length:q.rows*q.cols},(_,i)=>{
    const hit=m.hits.includes(i),flag=m.flags.includes(i),shown=m.revealed.includes(i);
    const bomb=answer?.mines?.includes(i);
    return button(hit?'✹':bomb&&!flag?'✹':flag?'⚑':(m.numbers[i]||''),cell('reveal',i)+` aria-label="第 ${i+1} 格"`,
      hit||bomb&&!flag?'hit':flag?'flag':shown?'open n'+m.numbers[i]:'',shown);
  });
  return `<div class="mines"><div class="actions">${button('翻格','data-type="set_mode" data-mode="reveal"',active(m.mode==='reveal'))}
    ${button('⚑ 插旗','data-type="set_mode" data-mode="flag"',active(m.mode==='flag'))}</div>${grid(q.cols,tiles)}</div>`;
}
export function drawBoard(root,view,act,canvas){
  const r=view.currentRound ?? view.round;
  const p=view.playerViews?.P1 ?? view.player;
  const a=view.results?.[0]?.answer ?? view.answer ?? null;
  if(!r || !p) return canvas;
  const q=r.question;
  root.onclick=e=>{
    const b=e.target.closest('button[data-type],button[data-key],[data-slot],.cup-confirm');
    if(!b||b.disabled||a)return;
    if(b.matches('.cup-confirm'))return act({type:'confirm'});
    if(b.hasAttribute('data-slot'))return act({type:'pick_cup',index:Number(b.dataset.slot)});
    const action={...b.dataset};
    if('index' in action)action.index=Number(action.index);
    act(action);
  };
  switch(r.gameId){
    case 'cup_shuffle':{
      const board=cupBoard(q,p.cups,r.elapsedMs);
      root.replaceChildren(board);
      syncCupAnimation(null,false);
      break;
    }
    case 'memory_sequence':{
      const s=p.sequence;
      root.innerHTML=grid(q.cols,s.values.map((v,i)=>button(v||(s.covered[i]?'?':''),cell('sequence',i),
        s.covered[i]?'covered':v?'number':'empty',(!v&&!s.covered[i])||r.elapsedMs<q.memorySeconds*1000)),'sequence');
      break;
    }
    case 'slitherlink':root.innerHTML=slither(q,p.slither);break;
    case 'minesweeper':root.innerHTML=mines(q,p,a);break;
    case 'map_view':root.innerHTML=maze(q,p,a);break;
    case 'memory_poker':root.innerHTML=poker(q,p);break;
    case 'zero_sum_grid':
      root.innerHTML=`<div class="split"><div class="sum">${sumGridBoardSvg(q,a?.blocks)}</div>${a?`<div class="solutions">${a.blocks.map(b=>sumGridBoardSvg(q,[b])).join('')}</div>`:keypad(p.entry)}</div>`;break;
    case 'cube_count':case 'solid_puzzle':{
      const time={elapsedMs:r.elapsedMs,active:!a};
      if(!canvas)canvas=createRotationView(q,p,{width:420,height:330},time);
      else updateRotationView(canvas,p,time);
      const controls=['left','up','down','right'].map((dir,i)=>button('←↑↓→'[i],`data-type="rotate_model" data-direction="${dir}"`)).join('');
      const options=r.gameId==='cube_count'?keypad(p.entry):`<div>${grid(3,p.choiceOrder.map(id=>button(
        `<b>${id}</b><img src="${pieces[q.bankId+id]}" alt="零件 ${id}">`,`data-type="select" data-id="${id}"`,active((a?.correctId||p.selection)===id))),'pieces')}${confirm(!p.selection)}</div>`;
      root.innerHTML=`<div class="split"><div class="model"><div class="actions">${controls}${button('自轉','data-type="toggle_auto_rotate"',active(p.autoRotation?.startedAtMs!=null))}</div></div>${options}</div>`;
      root.querySelector('.model').prepend(canvas);break;
    }
  }
  return canvas;
}

