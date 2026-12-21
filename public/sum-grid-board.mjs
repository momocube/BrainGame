// Use the same numbered tiles on the question wall, in lessons and in the review booklet.
export function sumGridBoardSvg({cols,rows,cells}, boxes = []) {
  const unit = 80, pad = 5, width = cols*unit, height = rows*unit;
  const tiles = cells.map((n,i) => {
    if(n===null)return ''; // A hole has neither a tile nor a numeral; keep its board coordinate.
    const x = i%cols*unit, y = Math.floor(i/cols)*unit;
    return '<rect x="'+(x+2)+'" y="'+(y+2)+'" width="76" height="76" rx="8" fill="#183c48" stroke="#5d9ba0" stroke-width="2"/>'+
      '<text x="'+(x+40)+'" y="'+(y+41)+'" fill="#f3fffb" dominant-baseline="central" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="48">'+n+'</text>';
  }).join('');
  // Give rectangles sharing a stretch of the same border separate tracks.
  const tracks=[];
  const sharesSide=([l,t,r,b],[x,y,z,w])=>
    ((l===x||r===z)&&Math.max(t,y)<Math.min(b,w))||((t===y||b===w)&&Math.max(l,x)<Math.min(r,z));
  boxes.forEach((box,i)=>{
    const used=new Set(tracks.filter((_,j)=>sharesSide(box,boxes[j])));
    let lane=0;while(used.has(lane))lane++;tracks[i]=lane;
  });
  const step=Math.min(6,15/Math.max(1,...tracks));
  const colors=['#ffda63','#72e9ef','#ff98ba','#a9f287','#bdacff','#ffab77','#93baff','#fff2db','#fda8fa','#a1edd1'];
  const outlines = boxes.map(([x,y,r,b],i) => {
    const inset = 3 + tracks[i]*step, color = colors[i%colors.length];
    return '<rect class="sum-grid-match" x="'+(x*unit+inset)+'" y="'+(y*unit+inset)+'" width="'+((r-x)*unit-2*inset)+'" height="'+((b-y)*unit-2*inset)+'" rx="9" fill="none" stroke="'+color+'" stroke-width="'+Math.min(4,step*.78)+'"><title>解 '+(i+1)+'：第 '+(y+1)+' 列第 '+(x+1)+' 格至第 '+b+' 列第 '+r+' 格</title></rect>';
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" class="sum-grid-board" role="img" aria-label="數字盤：'+Array.from({length:rows},(_,i)=>cells.slice(i*cols,(i+1)*cols).map(n=>n===null?'空缺':n).join('、')).join('；')+'" viewBox="-'+pad+' -'+pad+' '+(width+2*pad)+' '+(height+2*pad)+'">'+tiles+outlines+'</svg>';
}
