import fs from 'node:fs';
import {rectangleBoardSvg} from '../../public/rectangle-board.mjs';
import {countFrames} from '../../src/rectangle-detective.mjs';

const root = new URL('../../',import.meta.url);
const {questions} = JSON.parse(fs.readFileSync(new URL('config/rectangle-bank.v2.json',root),'utf8'));
const out = new URL('docs/矩形偵探題庫.html',root);
function viewer(questions,draw,frames) {
  const $=s=>document.querySelector(s);
  let tier='全部', selected=questions[0], revealed=false, index=0;
  const filters=['全部',...new Set(questions.map(q=>q.level))];
  const fine=(el)=>{for(const node of el.querySelectorAll('[aria-pressed]')) node.classList.toggle('on',node.getAttribute('aria-pressed')==='true');};
  const button=(label,fn,pressed)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;if(pressed!==undefined)b.setAttribute('aria-pressed',String(pressed));return b;};
  function list() {
    const pool=questions.filter(q=>tier==='全部'||q.level===tier);
    $('#filters').replaceChildren(...filters.map(t=>button(t+' '+(t==='全部'?questions.length:questions.filter(q=>q.level===t).length),()=>{
      tier=t;select(questions.find(q=>t==='全部'||q.level===t));
    },tier===t)));fine($('#filters'));
    $('#list').replaceChildren(...pool.map(q=>{
      const b=button('',()=>select(q),q===selected);b.innerHTML=draw(q)+'<span>'+q.id+'</span>';
      b.setAttribute('aria-label',q.id+' '+q.level+' '+q.mapName);return b;
    }));fine($('#list'));
    $('#pool').textContent=tier+' · '+pool.length+' 題';
  }
  function select(q) {selected=q;revealed=false;index=0;list();paint();}
  function paint() {
    const q=selected, parts=frames(q).sort((a,b)=>(a[2]-a[0])*(a[3]-a[1])-(b[2]-b[0])*(b[3]-b[1])||a[1]-b[1]||a[0]-b[0]);
    $('#eyebrow').textContent='第 '+q.round+' 輪　／　'+q.level+'　／　'+q.id;
    $('#name').textContent=q.mapName;
    $('#board').innerHTML=draw(q);
    $('#reveal').textContent=revealed?'隱藏解答':'查看解答';
    $('#reveal').setAttribute('aria-expanded',String(revealed));
    $('#answer').hidden=!revealed;
    if(revealed){
      $('#count').textContent=q.total+' 個矩形';
      $('#detail').textContent='正方形 '+q.squares+' 個 ＋ 其他矩形 '+(q.total-q.squares)+' 個';
      const [x,y,r,b]=parts[index],rect=document.createElementNS('http://www.w3.org/2000/svg','rect');
      for(const [k,v] of Object.entries({x,y,width:r-x,height:b-y,fill:'#ffce5b', 'fill-opacity':'.26',stroke:'#ffce5b','stroke-width':'.10'}))rect.setAttribute(k,v);
      $('#board svg').append(rect);
      $('#index').textContent='第 '+(index+1)+'／'+q.total+' 個 · '+(r-x)+' × '+(b-y);
    }
  }
  $('#reveal').onclick=()=>{revealed=!revealed;index=0;paint();};
  $('#before').onclick=()=>{index=(index+selected.total-1)%selected.total;paint();};
  $('#after').onclick=()=>{index=(index+1)%selected.total;paint();};
  select(selected);
}
const css=`
*{box-sizing:border-box}body{margin:0;background:#0b151b;color:#edf7f3;font:16px/1.5 system-ui,"Microsoft JhengHei",sans-serif}
main{max-width:1180px;padding:clamp(20px,4vw,48px);margin:auto}header{border-bottom:1px solid #39505c;padding-bottom:20px;margin-bottom:22px}
.kicker,small{font-size:12px;letter-spacing:.1em;color:#90e6d0}h1{font-size:clamp(30px,5vw,52px);line-height:1.15;margin:6px 0}header p{color:#bdcec9;margin:10px 0 0}
button{font:inherit;cursor:pointer;color:#dbece6;border:1px solid #3b555b;background:#13252a;border-radius:8px;padding:7px 12px}button:hover,button:focus-visible{border-color:#82e6c7}button.on{background:#163e37;border-color:#75e0bd;color:#b1f3db}
nav{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:20px}.layout{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(240px,.85fr);gap:20px}
article,aside{border-radius:15px;border:1px solid #31484e;background:#112126;padding:clamp(16px,2.5vw,28px)}h2{font-size:30px;margin:2px 0 12px}
#board{display:flex;justify-content:center;align-items:center;height:clamp(220px,32vw,355px);border-radius:10px;background:#0c181c;padding:15px;margin-bottom:16px}svg{width:100%;height:100%;display:block}
#reveal{background:#ffd172;border-color:#ffd172;color:#222417;font-weight:bold}#answer{margin-top:14px}#count{font-size:24px}#detail{color:#c5dbd4}
.pager{display:flex;gap:10px;align-items:center;margin-top:10px;flex-wrap:wrap}.pager button{min-width:42px}
#list{display:grid;grid-template-columns:repeat(auto-fill,minmax(58px,1fr));gap:7px;align-content:start;max-height:520px;overflow-y:auto;padding:3px}
#list button{padding:6px 4px 2px;font-size:12px}#list svg{height:34px}aside h2{font-size:18px;margin:0 0 10px}#list button.on{border-width:2px}
@media(max-width:700px){.layout{grid-template-columns:1fr}#list{max-height:260px}main{padding:15px}}
`;
const html='<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>矩形偵探｜100 題審題台</title><style>'+css+'</style><main><header><small>光域 704　／　腦力競賽</small><h1>矩形偵探</h1><p>100 題審題台。首輪是九宮格，第二輪是 U 字形，第三輪是三角形。進階與挑戰還有 T 字形、十字形與合併格。沿著線，找出四邊完整的矩形；正方形也算。</p></header><nav id="filters" aria-label="難度篩選"></nav><div class="layout"><article><div class="kicker" id="eyebrow"></div><h2 id="name"></h2><div id="board"></div><button id="reveal" aria-controls="answer"></button><section id="answer" hidden><strong id="count"></strong><div id="detail"></div><div class="pager"><button id="before" aria-label="上一個矩形">←</button><span id="index"></span><button id="after" aria-label="下一個矩形">→</button></div></section></article><aside><h2 id="pool"></h2><div id="list" aria-label="選擇題目"></div></aside></div></main><script>('+viewer.toString()+')('+JSON.stringify(questions)+','+rectangleBoardSvg.toString()+','+countFrames.toString()+');</script></html>';
fs.writeFileSync(out, html);
