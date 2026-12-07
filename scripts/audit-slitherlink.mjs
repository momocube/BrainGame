// Independent of the game's edge-based solver. Every simple lattice loop encloses
// a unique set of cells. Enumerate those sets row by row, including the full board.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { slitherlinkBoardSvg } from '../public/slitherlink-board.mjs';

export function auditLoopGrid(grid) {
  const rows = grid.length, cols = grid[0].length, masks = [0], solutions = [];
  const bit = (mask,x) => (mask >> x) & 1;
  function rowFits(y, above, row, below) {
    for (let x=0; x<cols; x++) {
      if (grid[y][x] === '.') continue;
      const v=bit(row,x);
      const count=(v^bit(above,x))+(v^bit(below,x))+(v^(x?bit(row,x-1):0))+(v^bit(row,x+1));
      if (count!==Number(grid[y][x])) return false;
    }
    return true;
  }
  function collect() {
    const graph = new Map(), edges=[];
    const link = (a,b,edge) => {
      if (!graph.has(a)) graph.set(a,[]);
      if (!graph.has(b)) graph.set(b,[]);
      graph.get(a).push(b); graph.get(b).push(a); edges.push(edge);
    };
    for (let y=0;y<=rows;y++) for (let x=0;x<=cols;x++) {
      const a=y*(cols+1)+x, row=masks[y+1]??0;
      if (x<cols && bit(masks[y]^row,x)) link(a,a+1,y*cols+x);
      if (y<rows && ((x?bit(row,x-1):0)^bit(row,x))) link(a,a+cols+1,(rows+1)*cols+y*(cols+1)+x);
    }
    if (!edges.length || [...graph.values()].some(adj=>adj.length!==2)) return;
    const start=graph.keys().next().value;
    let prev=-1, here=start, length=0;
    do {
      const [left,right]=graph.get(here), next=left===prev?right:left;
      prev=here; here=next; length++;
    } while (here!==start);
    if (length===edges.length) solutions.push(edges.sort((a,b)=>a-b));
  }
  function search(y) {
    if (solutions.length===2) return; // Enough to reject ambiguity.
    if (y===rows) {
      if (rowFits(y-1,masks[y-1],masks[y],0)) collect();
      return;
    }
    for (let row=0;row<2**cols;row++) {
      if (y && !rowFits(y-1,masks[y-1],masks[y],row)) continue;
      masks.push(row); search(y+1); masks.pop();
    }
  }
  search(0);
  return solutions;
}

const root=new URL('../',import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const bank=JSON.parse(fs.readFileSync(new URL('config/slitherlink-bank.v1.json',root),'utf8'));
  let questions=[...bank.questions];
  // Optional: read old session archives; never change them or export player data.
  const archiveDir=process.argv.slice(2).find(arg=>arg!=='--html');
  if (archiveDir) {
    const old=new Map();
    for (const name of fs.readdirSync(archiveDir).filter(f=>f.endsWith('.json'))) {
      const s=JSON.parse(fs.readFileSync(path.join(archiveDir,name),'utf8'));
      for (const rec of [...(s.results??[]),...(s.roundSnapshots??[])]) {
        if (rec.gameId!=='slitherlink') continue;
        const q=rec.question??rec.answer;
        const grid=Array.from({length:q.rows},(_,r)=>q.clues.slice(r*q.cols,(r+1)*q.cols).map(v=>v??'.').join(''));
        const key=JSON.stringify([grid,q.solution]);
        old.set(key,{id:'舊題 '+rec.questionSeed,round:rec.round,grid,solution:q.solution});
      }
    }
    questions=questions.concat([...old.values()]);
  }
  const cards=[];
  for (const {id,round,grid,solution} of questions) {
    assert.deepEqual(auditLoopGrid(grid),[solution],id+' 無解、多解或答案不符');
    console.log(id+'：唯一解，'+solution.length+' 邊');
    const clues=Array.from(grid.join(''),c=>c==='.'?null:Number(c)), cols=grid[0].length,rows=grid.length;
    const svg=key=>slitherlinkBoardSvg({cols,rows,clues,solution:key?solution:null,label:key?'標準答案':'玩家題面'});
    cards.push(`<article><h2>${id} <small>第 ${round} 輪</small></h2><p>${clues.filter(c=>c!==null).length} 個數字 · ${solution.length} 條邊 · 唯一解 ✓</p><div><figure>${svg(false)}<figcaption>玩家題面</figcaption></figure><figure>${svg(true)}<figcaption>正解</figcaption></figure></div></article>`);
  }
  if(process.argv.includes('--html')) {
    const page='<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>數迴逐題核對</title><style>*{box-sizing:border-box}body{font:16px/1.55 system-ui;color:#14283b;background:#f1f5f8;max-width:940px;margin:auto;padding:20px}article{background:white;margin:20px 0;padding:20px;border-radius:12px;break-inside:avoid}article div{display:flex;gap:16px}figure{width:50%;margin:0;text-align:center}svg{width:100%;max-height:340px}h2,p{margin:0 0 8px}small,figcaption{color:#506473}small{font-size:16px}@media print{body{background:white}article{border:1px solid #aaa}}</style><h1>數迴逐題核對</h1><p>依題號列出玩家題面和正解。相鄰格的共用邊兩邊都算；空白格沒有線數限制。</p>'+cards.join('')+'</html>';
    fs.writeFileSync(new URL('docs/數迴逐題核對.html',root),page);
  }
}
