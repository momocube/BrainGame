import fs from 'node:fs';
import { sumGridBoardSvg } from '../../public/sum-grid-board.mjs';
import { matchingRectangles, sameRectangles } from '../../src/sum-grid.mjs';

const root = new URL('../../', import.meta.url);
const {questions} = JSON.parse(fs.readFileSync(new URL('config/sum-grid-bank.v2.json',root),'utf8'));
function viewer(questions, draw) {
  const id = s => document.getElementById(s), group = id('group'), picker = id('question');
  let index = -1;
  for (let n=1;n<=20;n++) group.add(new Option('第 '+n+' 組',n));
  const q = () => questions.find(item => item.id === picker.value);
  function render() {
    const item = q(), box = item.boxes[index];
    id('target').textContent = '目標數：' + item.targetSum;
    id('board').innerHTML = draw(item, box ? [box] : []);
    id('toggle').textContent = box ? '收起答案' : '查看答案';
    id('answer').hidden = !box;
    if (!box) return;
    const [x,y,r,b] = box, values=[];
    for (let j=y;j<b;j++) for(let i=x;i<r;i++) values.push(item.cells[j*item.cols+i]);
    id('position').textContent = '第 '+(index+1)+' 個／共 '+item.boxes.length+' 個長方形';
    id('equation').textContent = values.map(n=>n<0?'('+n+')':n).join(' ＋ ')+' ＝ '+item.targetSum;
  }
  function list() {
    picker.replaceChildren(); index=-1;
    questions.filter(item=>item.set===Number(group.value)).sort((a,b)=>a.round-b.round).forEach(item=>picker.add(new Option('第 '+item.round+' 關・'+item.id,item.id)));
    render();
  }
  group.onchange=list; picker.onchange=()=>{index=-1;render();};
  id('toggle').onclick=()=>{index=index<0?0:-1;render();};
  for (const [name,dir] of [['prev',-1],['next',1]]) id(name).onclick=()=>{
    const n=q().boxes.length;index=(index+dir+n)%n;render();
  };
  list();
}
const pages=questions.map(({answers,...q})=>{if(answers.length!==q.count||!sameRectangles(matchingRectangles(q),answers))throw Error(q.id);return {...q,boxes:answers};});
const html=`<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>數方格｜100 題逐框核對</title>
<style>*{box-sizing:border-box}body{margin:0;background:#0a1b23;color:#eaf7f2;font:18px/1.6 system-ui,sans-serif}main{width:min(92%,820px);margin:36px auto}small{color:#8fd2c7;letter-spacing:.12em}h1{font-size:clamp(32px,6vw,56px);margin:.12em 0}p{margin:0 0 1em}article{background:#122c36;border:1px solid #32505a;border-radius:18px;padding:clamp(16px,4vw,32px);text-align:center}nav,footer{display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap}button,select{color:#f1fffa;background:#214653;border:1px solid #65a7a6;border-radius:8px;padding:8px 16px;font:inherit}button{cursor:pointer}button:focus-visible,select:focus-visible{outline:3px solid #ffcf55}h2{color:#ffcf55;margin:16px 0 6px}#board svg{width:100%;height:min(42vh,400px);display:block;margin:8px auto 20px}#answer{margin:14px auto 0}#equation{color:#ffdf81;overflow-wrap:anywhere;margin-top:8px;font-weight:bold}</style>
<main><small>光域 704　／　腦力競賽</small><h1>數方格</h1><p>沿格線找出總和等於目標數的長方形。單格也算；位置或大小不同就各算一個，即使共用格子也不例外。空缺不能入框；0 與負數照常加總。每局玩同一組的五關。</p><article><nav><label>題組 <select id="group"></select></label><label>題號 <select id="question"></select></label></nav><h2 id="target"></h2><div id="board"></div><button id="toggle" aria-controls="answer">查看答案</button><section id="answer" hidden><footer><button id="prev">上一個</button><strong id="position"></strong><button id="next">下一個</button></footer><div id="equation"></div></section></article></main><script>(${viewer})(${JSON.stringify(pages)},${sumGridBoardSvg});</script></html>`;
fs.writeFileSync(new URL('docs/數方格題庫.html',root),html);
