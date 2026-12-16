import {el} from './stage-dom.mjs';
import {sumGridBoardSvg} from './sum-grid-board.mjs';
import {rectangleBoardSvg} from './rectangle-board.mjs';

// Keep each solution on its own copy of the board, even when two share edges.
export function rectangleResults(question,answer){
  const boxes=answer.blocks, sum=question.kind==='target_sum_rectangles';
  const wrap=el('section','rectangle-results'), grid=el('div','rectangle-solution-grid');
  const cols=Math.max(1,Math.ceil(Math.sqrt(boxes.length)));
  grid.style.setProperty('--cols',cols);
  grid.style.setProperty('--rows',Math.max(1,Math.ceil(boxes.length/cols)));
  if(boxes.length>20)grid.classList.add('many-solutions');
  const title=el('strong','rectangle-results-title','共 '+boxes.length+' 個矩形');
  if(sum)title.append(el('small','','目標數 '+question.targetSum));
  for(const [i,box] of boxes.entries()){
    const item=el('div','rectangle-example');
    item.dataset.box=box.join(',');
    const [x,y,r,b]=box;
    item.setAttribute('aria-label','解 '+(i+1)+'：第 '+(y+1)+' 列第 '+(x+1)+' 格至第 '+b+' 列第 '+r+' 格');
    item.innerHTML=sum?sumGridBoardSvg(question,[box]):rectangleBoardSvg(question,box);
    item.prepend(el('span','solution-number',String(i+1)));grid.append(item);
  }
  wrap.append(title,grid);return wrap;
}
