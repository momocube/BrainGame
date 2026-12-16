// Repaint the released bank through the production stage, using the engine's result schema.
export async function auditRectangleBank(page,base,questions){
  return page.evaluate(({base,questions})=>{
    let rectangles=0,walls=0;
    for(const q of questions){
      const s={...base,currentRound:{...base.currentRound,question:{kind:'target_sum_rectangles',bankId:q.id,cols:q.cols,rows:q.rows,cells:q.cells,targetSum:q.targetSum}},
        results:[{...base.results[0],answer:{bankId:q.id,count:q.count,targetSum:q.targetSum,blocks:q.answers}}]};
      window.auditPaint(s);
      for(const zone of document.querySelectorAll('.zone[data-zone-id]')){
        const cards=[...zone.querySelectorAll('.rectangle-example')];if(cards.length!==q.count)throw Error(q.id+' missing diagrams');
        const bounds=zone.getBoundingClientRect(), seen=[];
        for(const [i,card] of cards.entries()){
          const mark=card.querySelector('.sum-grid-match'),tile=card.getBoundingClientRect();
          const x=+mark.getAttribute('x'),y=+mark.getAttribute('y'),r=x+(+mark.getAttribute('width')),b=y+(+mark.getAttribute('height'));
          const a=[Math.floor(x/80),Math.floor(y/80),Math.ceil(r/80),Math.ceil(b/80)];
          const digits=[...card.querySelectorAll('svg text')].map(t=>Number(t.textContent));
          if(a.join()!==q.answers[i].join()||digits.join()!==q.cells.filter(n=>n!==null).join()||card.querySelector('.solution-number').textContent!==String(i+1))throw Error(q.id+' wrong diagram '+i);
          if(tile.width<2||tile.height<2||tile.left<bounds.left-1||tile.right>bounds.right+1||tile.top<bounds.top-1||tile.bottom>bounds.bottom+1||seen.some(t=>Math.min(t.right,tile.right)-Math.max(t.left,tile.left)>.5&&Math.min(t.bottom,tile.bottom)-Math.max(t.top,tile.top)>.5))throw Error(q.id+' hidden or overlapping diagram');
          seen.push(tile);
        }
        walls++;
      }
      rectangles+=q.count;
    }
    return {questions:questions.length,rectangles,walls};
  },{base,questions});
}
