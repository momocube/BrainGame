// SVG draws exactly the same unit edges used by the judge. A single path keeps
// junctions uniform and leaves missing lines and concave corners unmistakable.
export function rectangleBoardSvg({cols, rows, horizontal, vertical, outline}, box) {
  const path = [];
  horizontal.forEach((line,y) => [...line].forEach((bit,x) => {
    if (bit === '1') path.push('M'+x+' '+y+'h1');
  }));
  vertical.forEach((line,y) => [...line].forEach((bit,x) => {
    if (bit === '1') path.push('M'+x+' '+y+'v1');
  }));
  const border = [];
  if (outline === 'right-triangle') {
    border.push('M0 0L'+cols+' '+rows);
    // Finish the partial cells where the grid meets the single sloping side.
    // None can close a rectangle: each fractional endpoint touches only the slope.
    for (let y=1;y<rows;y++) if (y*cols%rows) {
      const end=y*cols/rows; border.push('M'+Math.floor(end)+' '+y+'H'+end);
    }
    for (let x=1;x<cols;x++) if (x*rows%cols) {
      const end=x*rows/cols; border.push('M'+x+' '+Math.ceil(end)+'V'+end);
    }
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" class="rectangle-board" role="img" aria-label="矩形題圖" viewBox="-0.12 -0.12 '+(cols+.24)+' '+(rows+.24)+'"><g fill="none" stroke="#91f5e2" stroke-width=".068" stroke-linecap="round">'+
    '<path d="'+path.join(' ')+'"/>'+(border.length?'<path class="triangle-outline" d="'+border.join(' ')+'"/>':'')+'</g>'+
    (box?'<rect class="line-rectangle-match" x="'+box[0]+'" y="'+box[1]+'" width="'+(box[2]-box[0])+'" height="'+(box[3]-box[1])+'" stroke="#ffda68" stroke-width=".13" fill="#ffda68" fill-opacity=".3"/>':'')+'</svg>';
}
