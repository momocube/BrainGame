// All rectangles are expressed in player-facing coordinates, before projection rotation.
const rect=(x,y,width,height)=>({x,y,width,height});
export function stationViewport(zone) {
  const sideways=zone.rotationDegrees%180!==0;
  const w=sideways?zone.rect.height:zone.rect.width,h=sideways?zone.rect.width:zone.rect.height;
  const scale=Math.min(1,w/640,h/640),long=w===448&&h===640&&zone.rotationDegrees===0;
  const top=long?32:0;
  return {scale,top,long,height:h/scale-top};
}
export function stationGameConfig(game,cfg,zone,count=0){
  const {scale,height,long}=stationViewport(zone),bottom=Math.floor(height)-12;
  if(game==='cup_shuffle')return {...cfg,cupExtra:scale<1?height-640:0};
  if(game==='memory_sequence'&&long)return {...cfg,sequenceBoardRect:rect(8,180,624,bottom-208)};
  if(game==='memory_poker'&&long)return {...cfg,cardGridRect:rect(54,378,532,bottom-378),selectionInfoRect:rect(20,215,600,150),confirmRect:rect(24,134,592,76)};
  if((game==='solid_puzzle'||game==='cube_count')&&cfg.modelRect){
    const confirm=rect(444,134,188,64);
    const legacyButtons=(cfg.modelRotateButtons.find(b=>b.direction==='up')?.rect.y??999)<190;
    const controls={...cfg,[game==='cube_count'?'numericConfirmRect':'confirmRect']:confirm,
      modelRotateButtons:legacyButtons?cfg.modelRotateButtons.map(b=>({...b,rect:{...b.rect,y:b.rect.y+66}})):cfg.modelRotateButtons,
      autoRotateRect:rect(575,344,63,70)};
    if(long){
      controls.modelRect=rect(6,211,430,309);
      controls.autoRotateRect=rect(444,448,188,66);
      if(game==='cube_count'){controls.numericEntryRect=rect(8,134,425,64);controls.numericKeypadRect=rect(8,538,624,bottom-538);}
      else controls.choiceGridRect=rect(8,532,624,bottom-532);
    }else if(scale<1&&game==='cube_count')controls.numericKeypadRect={...cfg.numericKeypadRect,height:bottom-cfg.numericKeypadRect.y};
    return controls;
  }
  if(game==='map_view'&&cfg.mazeMapRect){
    if(scale>=1&&count<9)return cfg;
    const size=Math.ceil((long?324:306)/scale),y=bottom-size,x=(640-size)/2,side=x-8;
    return {...cfg,mazeMapRect:rect(x,y,size,size),mazeViewRect:rect(12,134,422,Math.min(180,y-142)),
      mazeHeadingButtons:cfg.mazeHeadingButtons.map(({heading})=>{
        const right=['east','west'].includes(heading),upper=['north','east'].includes(heading);
        return {heading,rect:rect(right?640-side-3:3,y+size*(upper ? .13 : .55),side,size*.25)};
      }),mazeConfirmRect:rect(451,146,178,86)};
  }
  if(scale>=1)return cfg;
  if(game==='slitherlink'){
    const size=long?490:Math.ceil(335/scale),top=long?256:217,tools=top+size+24;
    return {...cfg,boardViewHeight:height-128,boardRect:rect((640-size)/2,top,size,size),clearRect:rect(48,tools,223,65),undoRect:rect(369,tools,223,65)};
  }
  if(game==='minesweeper')return {...cfg,boardRect:long?rect(42,252,556,556):rect(80,205,480,480),
    toolbarRect:long?rect(42,148,556,80):cfg.toolbarRect};
  return cfg;
}
export function sumStationLayout(layout,zone){
  if(zone&&stationViewport(zone).long){
    const height=Math.floor(stationViewport(zone).height);
    return {...layout,numericKeypadRect:rect(8,649,624,height-661),numericEntryRect:rect(8,136,410,78),numericConfirmRect:rect(429,136,202,78),
      sumQuestionRect:rect(8,223,624,416)};
  }
  return {...layout,numericKeypadRect:rect(334,238,302,394),numericEntryRect:rect(330,137,147,93),numericConfirmRect:rect(482,137,152,93)};
}
