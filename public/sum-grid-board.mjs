// Use the same numbered tiles on the question wall, in lessons and in the review booklet.
export function sumGridBoardSvg({cols,rows,cells}, boxes = []) {
  const unit = 80, pad = 5, width = cols*unit, height = rows*unit;
  const tiles = cells.map((n,i) => {
    const x = i%cols*unit, y = Math.floor(i/cols)*unit;
    return '<rect x="'+(x+2)+'" y="'+(y+2)+'" width="76" height="76" rx="8" fill="#183c48" stroke="#5d9ba0" stroke-width="2"/>'+
      '<text x="'+(x+40)+'" y="'+(y+41)+'" fill="#f3fffb" dominant-baseline="central" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="48">'+n+'</text>';
  }).join('');
  const outlines = boxes.map(([x,y,r,b],i) => {
    const inset = 2 + i%3*3, color = ['#ffcf55','#72e9e5','#ff9dbb'][i%3];
    return '<rect class="sum-grid-match" x="'+(x*unit+inset)+'" y="'+(y*unit+inset)+'" width="'+((r-x)*unit-2*inset)+'" height="'+((b-y)*unit-2*inset)+'" rx="9" fill="none" stroke="'+color+'" stroke-width="5"/>';
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" class="sum-grid-board" role="img" aria-label="數字盤：'+Array.from({length:rows},(_,i)=>cells.slice(i*cols,(i+1)*cols).join('、')).join('；')+'" viewBox="-'+pad+' -'+pad+' '+(width+2*pad)+' '+(height+2*pad)+'">'+tiles+outlines+'</svg>';
}
