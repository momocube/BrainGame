// Authored in player-facing coordinates. The stage and TouchService use this same viewport.
export function stationViewport(zone) {
  const sideways=zone.rotationDegrees%180!==0;
  const w=sideways?zone.rect.height:zone.rect.width, h=sideways?zone.rect.width:zone.rect.height;
  const scale=Math.min(1,w/640,h/640);
  return {scale,height:h/scale};
}
export function stationGameConfig(game, cfg, zone, count=0){
  const {scale,height}=stationViewport(zone);
  if(scale>=1 && (count<9 || game!=='map_view'))return cfg;
  const rect=(x,y,width,height)=>({x,y,width,height});
  if(game==='map_view' && cfg.mazeMapRect){
    const size=Math.ceil(306/scale), y=Math.floor(height-size-6), x=(640-size)/2, side=x-8;
    return {...cfg,mazeMapRect:rect(x,y,size,size),mazeViewRect:rect(126,132,388,Math.min(228,y-140)),
      mazeHeadingButtons:cfg.mazeHeadingButtons.map(({heading})=>{
        const right=['east','west'].includes(heading), upper=['north','east'].includes(heading);
        return {heading,rect:rect(right?640-side-3:3,y+size*(upper ? .06 : .36),side,size*.23)};
      }),mazeConfirmRect:rect(640-side-3,y+size*.67,side,size*.23)};
  }
  if(game==='slitherlink'){
    const size=Math.ceil(335/scale),top=217,bottom=top+size+24;
    return {...cfg,boardViewHeight:height-128,boardRect:rect((640-size)/2,top,size,size),clearRect:rect(48,bottom,223,65),undoRect:rect(369,bottom,223,65)};
  }
  if(game==='minesweeper') return {...cfg,boardRect:rect(80,205,480,480)};
  if(game==='cube_count')return {...cfg,numericKeypadRect:{...cfg.numericKeypadRect,height:Math.floor(height)-cfg.numericKeypadRect.y-2}};
  return cfg;
}
export function sumStationLayout(layout){
  return {...layout,numericKeypadRect:{x:334,y:238,width:302,height:394},numericEntryRect:{x:330,y:137,width:147,height:93},
    numericConfirmRect:{x:482,y:137,width:152,height:93}};
}
