// All rectangles are expressed in player-facing coordinates, before projection rotation.
const rect=(x,y,width,height)=>({x,y,width,height});
export function stationViewport(zone,game) {
  const sideways=zone.rotationDegrees%180!==0;
  const w=sideways?zone.rect.height:zone.rect.width,h=sideways?zone.rect.width:zone.rect.height;
  const scale=Math.min(1,w/640,h/640),long=w===512&&h===640&&zone.rotationDegrees===0;
  // The body uses the original design coordinates (its first control is at y=128).
  // Reserve a full-size header above it without scaling labels or separating touch from artwork.
  // The maze uses only two header rows. Give the third row to the corridor.
  // Long-wall stations are the same 640px design height after scaling. Keep
  // the full header at the top so the banner and controls line up with the
  // other walls instead of leaving a blank lower strip.
  const inset=0, header=long?(['map_view','slitherlink'].includes(game)?128:144)/scale:128;
  const top=inset+header-128;
  return {scale,top,long,header,inset,height:h/scale-top};
}
export function stationGameConfig(game,cfg,zone,count=0){
  const {scale,height,long}=stationViewport(zone,game),bottom=Math.floor(height)-12;
  if(game==='cup_shuffle')return {...cfg,cupExtra:scale<1?height-640:0};
  if(game==='memory_sequence'&&long)return {...cfg,sequenceBoardRect:rect(8,180,624,bottom-208)};
  if(game==='memory_poker'&&long)return {...cfg,cardGridRect:rect(54,378,532,bottom-378),selectionInfoRect:rect(20,215,600,150),confirmRect:rect(24,134,592,76)};
  if((game==='solid_puzzle'||game==='cube_count')&&cfg.modelRect){
    const confirm=rect(444,134,188,64);
    const legacyButtons=(cfg.modelRotateButtons?.find(b=>b.direction==='up')?.rect.y??999)<190;
    const controls={...cfg,[game==='cube_count'?'numericConfirmRect':'confirmRect']:confirm,
      modelRotateButtons:legacyButtons?cfg.modelRotateButtons.map(b=>({...b,rect:{...b.rect,y:b.rect.y+66}})):cfg.modelRotateButtons,
      autoRotateRect:rect(575,344,63,70)};
    if(long){
      controls.modelRect=rect(14,174,422,320);
      // Keep the toggle above the answer area with a clear visual/touch gap.
      // The old y=448 placement ended at 514px and touched the 504/510px
      // choice/keypad rows on the ten-player long wall.
      controls.autoRotateRect=rect(444,420,188,66);
      if(game==='cube_count'){controls.numericEntryRect=rect(14,134,410,64);controls.numericKeypadRect=rect(8,510,624,bottom-510);}
      else controls.choiceGridRect=rect(8,504,624,bottom-504);
    }else if(scale<1&&game==='cube_count')controls.numericKeypadRect={...cfg.numericKeypadRect,height:bottom-cfg.numericKeypadRect.y};
    return controls;
  }
  if(game==='map_view'&&cfg.mazeMapRect){
    if(scale>=1&&count<9)return cfg;
    const mapBottom=Math.floor(height)-(long?4:12),size=Math.ceil((long?324:306)/scale),y=mapBottom-size,x=(640-size)/2,side=x-8;
    const view=long?rect(8,132,504,y-140):rect(12,134,422,Math.min(180,y-142));
    const confirm=long?rect(520,140,112,y-156):rect(451,146,178,86);
    return {...cfg,mazeMapRect:rect(x,y,size,size),mazeViewRect:view,
      mazeHeadingButtons:cfg.mazeHeadingButtons.map(({heading})=>{
        const right=['east','west'].includes(heading),upper=['north','east'].includes(heading);
        return {heading,rect:rect(right?640-side-3:3,y+size*(upper ? .13 : .55),side,size*.25)};
      }),mazeConfirmRect:confirm};
  }
  if(scale>=1)return cfg;
  if(game==='slitherlink'){
    // Leave room below the board for its endpoint circles. The rule note sits
    // between the three controls and must not cover a clue or board vertex.
    const size=long?470:Math.ceil(335/scale),top=long?200:217,tools=top+size+(long?28:20);
    if(long)return {...cfg,boardViewHeight:height-128,boardRect:rect((640-size)/2,top,size,size),
      clearRect:rect(8,tools,132,70),ruleNoteRect:rect(148,tools,344,70),undoRect:rect(500,tools,132,70)};
    return {...cfg,boardViewHeight:height-128,boardRect:rect((640-size)/2,top,size,size),clearRect:rect(48,tools,223,65),undoRect:rect(369,tools,223,65)};
  }
  if(game==='minesweeper')return {...cfg,boardRect:long?rect(114,228,412,412):rect(80,205,480,480),
    toolbarRect:long?rect(42,148,556,80):cfg.toolbarRect};
  return cfg;
}
export function sumStationLayout(layout,zone){
  if(zone&&stationViewport(zone).long){
    return {...layout,numericKeypadRect:rect(398,224,234,288),numericEntryRect:rect(398,134,234,80),numericConfirmRect:undefined,
      sumQuestionRect:rect(8,134,382,558)};
  }
  return {...layout,numericKeypadRect:rect(334,238,302,394),numericEntryRect:rect(330,137,147,93),numericConfirmRect:rect(482,137,152,93)};
}
