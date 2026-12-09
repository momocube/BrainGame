import { sumGridBoardSvg } from './sum-grid-board.mjs';
import { cupArt,ballArt } from './cup-board.mjs';
import { mineModeIcon } from './mine-controls.mjs';
import { slitherlinkBoardSvg } from './slitherlink-board.mjs';
import { generateObjectQuestion, objectOrthographicSvg, objectPerspectiveSvg } from './object-views.mjs';

/** Group adjacent fixed menu regions into one shared tutorial per physical wall. */
export function sharedTutorialWalls(zones, floorRect = null) {
  const groups = new Map();
  for (const zone of zones) {
    const angle = zone.rotationDegrees;
    const key = `${angle}:${angle % 180 ? zone.rect.x : zone.rect.y}`;
    if (!groups.has(key)) groups.set(key, { id: `tutorial-${key}`, rotationDegrees: angle, rect: { ...zone.rect } });
    else {
      const r = groups.get(key).rect, z = zone.rect;
      const x = Math.min(r.x, z.x), y = Math.min(r.y, z.y);
      Object.assign(r, { x, y, width: Math.max(r.x + r.width, z.x + z.width) - x, height: Math.max(r.y + r.height, z.y + z.height) - y });
    }
  }
  const walls = [...groups.values()];
  // Include the 64px margins between the menu cards and physical wall edges.
  if (floorRect) for (const wall of walls) {
    if (wall.rotationDegrees === 0) Object.assign(wall.rect, { x: floorRect.x, width: floorRect.width });
    if (wall.rotationDegrees % 180) Object.assign(wall.rect, { y: floorRect.y, height: floorRect.height });
  }
  return walls;
}

const text = (x,y,value,size=28,color='#f5f8ff') => `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" fill="${color}" font-size="${size}" font-weight="700">${value}</text>`;
const rect = (x,y,w,h,fill,stroke='#536b88') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" fill="${fill}" stroke="${stroke}" stroke-width="3"/>`;
const svg = content => `<svg viewBox="0 0 640 420" xmlns="http://www.w3.org/2000/svg" role="img">${content}</svg>`;
const pointer = (x,y) => `<circle class="tutorial-tap-ring" cx="${x}" cy="${y}" r="27" fill="none" stroke="#ffdf70" stroke-width="6"/>`;
const confirm = label => rect(200,338,240,62,'#147d70','#63e3ca')+text(320,370,label,30);
function grid(values,cols,{x=145,y=28,size=70,colors=[],highlight=[]}={}) {
  return values.map((value,i)=>{const cx=x+i%cols*size,cy=y+Math.floor(i/cols)*size;return rect(cx,cy,size-4,size-4,colors[i]??'#edf3fa',highlight.includes(i)?'#ffcf4f':'#647995')+text(cx+(size-4)/2,cy+(size-4)/2,value,28,colors[i]==='#000'?'#fff':'#142338');}).join('');
}
function mine(step) {
  const values=step===0?Array(9).fill(''):['','','','','1',step===1?'':'1','','1','flag'];
  const cellSize=102, pitch=cellSize+4;
  const board=values.map((value,index)=>{
    const x=163+(index%3)*pitch,y=76+Math.floor(index/3)*pitch;
    const flagged=value==='flag',covered=step===0||flagged||(step===1&&index===5);
    const cell=rect(x,y,cellSize,cellSize,flagged?'#ffce3a':covered?'#26384f':'#edf3fa','#8ba4bf');
    const mark=flagged
      ? `<path d="M${x+36} ${y+78}V${y+23}L${x+77} ${y+37}L${x+36} ${y+51}M${x+24} ${y+79}H${x+50}" fill="#172536" stroke="#172536" stroke-width="5" stroke-linejoin="round"/>`
      : text(x+cellSize/2,y+cellSize/2,value,cellSize*0.75,covered?'#fff':'#142338');
    return cell+mark;
  }).join('');
  const tools = [['reveal','揭露','#1262b5'], ['flag','標記','#bb9124']].map(([mode,label,color],i)=>{
    const x=139+i*185, selected=i===(step===1?1:0);
    return rect(x,10,176,54,selected?color:'#223248',selected?'#fff':'#73879c')+
      `<g transform="translate(${x+12} 20) scale(1.4)" color="white">${mineModeIcon(mode).replace('<svg ', '<svg width="24" height="24" ')}</g>`+text(x+109,37,label,30);
  }).join('');
  return svg(tools+board+(step<2?pointer(step===0?214:426,step===0?127:339):''));
}
// Two adjacent squares teach the combined rectangle without giving away round one.
function rectangleLesson(step) {
  const outline = '<path d="M160 115H480V275H160ZM320 115V275" fill="none" stroke="#91f5e2" stroke-width="9" stroke-linejoin="round"/>';
  const highlight = step === 0
    ? '<g fill="#36b69a" opacity=".35"><rect x="165" y="120" width="150" height="150"/><rect x="325" y="120" width="150" height="150"/></g>'
    : '<rect x="160" y="115" width="320" height="160" fill="none" stroke="#ffcf53" stroke-width="12"/>';
  return svg(outline + highlight + (step === 2 ? confirm('輸入 3 → 確定') :
    text(320,355,step === 0 ? '先數出 2 個正方形' : '外框也是 1 個矩形',30,'#ffdf70')));
}
function sumGridLesson(step) {
  const board = {cols:3, rows:2, cells:[1,2,6,2,5,3]};
  const boxes = [[0,0,2,1], [0,0,1,2], [2,1,3,2]].slice(0,step+1);
  const graphic = sumGridBoardSvg(board,boxes).replace('<svg ', '<svg x="137" y="59" width="366" height="247" ');
  return svg(text(320,31,'目標數：3',34,'#ffdf70') + graphic + (step === 2 ? confirm('共 3 個 → 輸入 3') :
    text(320,362,step === 0 ? '橫向：1＋2＝3' : '縱向也有 1＋2；共用同一格也算',30,'#ffdf70')));
}
function zero(step) {
  const values=Array(25).fill(9);Object.assign(values,{6:1,7:-1,11:-1,12:1});
  return svg(grid(values,5,{x:165,y:15,size:62,highlight:step>0?[6,7,11,12]:[]})+(step===0?text(320,370,'找總和為 0 的 2×2 方格',26):step===1?text(320,370,'1 − 1 − 1 + 1 = 0',32,'#ffdf70'):confirm('輸入 1 → 確定')));
}
const community=['A♥','K♥','Q♥'];
const cards=['J♥','10♥','3♣','4♦','5♠','6♥','7♣','8♦','9♠','2♥','3♦','4♠','5♣','6♦','7♠','8♣'];
function poker(step, config = {}) {
  const count=config.selectedCardsRequired??2;
  const pending = step === 0;
  let content = '';
  if(step===2) {
    const hand=['A♥','K♥','Q♥','J♥','10♥'];
    content+=hand.map((v,i)=>rect(75+i*100,145,90,100,'#fff7e9')+text(120+i*100,195,v,29,'#b12c49')).join('');
    content+=text(320,290,'3 張公共牌 ＋ 2 張自選牌',28)+text(320,355,'同花順・依牌型與點數比較',27,'#ffdf70');
  } else {
    const legacy = config.memoryGridColumns === 8;
    content+=grid(pending?cards:cards.map((_,i)=>String.fromCharCode(65+i)),legacy?8:4,
      legacy?{x:64,y:18,size:64,highlight:pending?[]:[0,1]}:{x:218,y:122,size:52,highlight:pending?[]:[0,1]});
    content+=text(320,legacy?190:18,pending?'【即將揭曉公共牌】':'公共牌',26);
    const top=legacy?217:40;
    content+=community.map((v,i)=>rect(226+i*70,top,48,72,pending?'#53616f':'#fff7e9')+
      (pending?'':text(250+i*70,top+36,v,23,'#b12c49'))).join('');
    content+=pending?text(320,365,'先記憶牌面與位置',26):confirm('選 '+count+' 張 → 確定');
  }
  return svg(content);
}
function sequence(step) {
  const values=[1,'',4,'',2,'',5,'',3];
  const labels=values.map(v=>step===0?v:step===2&&v&&v<=2?v:'');
  const colors=values.map(v=>step===0||!v||step===2&&v<=2?'#000':'#fff');
  return svg(rect(188,15,264,264,'#000','#000')+grid(labels,3,{x:194,y:21,size:86,colors})+text(320,330,step===0?'記住 1 → 2 → 3 → 4 → 5':step===1?'白格蓋住數字':'照順序點，從 1 開始',28)+(step===2?pointer(237,64):''));
}
let objectDemo;
function objectViews(step) {
  objectDemo ??= generateObjectQuestion(1, max => max - 1);
  const model = objectDemo.object;
  const graphic = step === 0 ? objectOrthographicSvg(model) : objectPerspectiveSvg(model);
  return svg(`<svg x="80" y="0" width="480" height="320">${graphic}</svg>` +
    (step === 2 ? confirm('選出物件 → 確定') : text(320,365,step === 0 ? '上方是上視圖，右方是右側視圖' : '比對輪廓、圓弧與斜角',25)));
}
function map(step) {
  if(step===0)return svg('<path d="M100 320 L240 160 L400 160 L540 320Z" fill="#203d59" stroke="#8eb4d1" stroke-width="3"/><path d="M180 250 L220 170 L260 250Z" fill="#42c9ff"/>'+rect(380,174,70,76,'#ffc84f')+text(320,365,'前方：左邊藍三角、右邊黃方塊',25));
  return svg(rect(160,20,320,290,'#17344c')+'<path d="M210 150 L240 80 L270 150Z" fill="#42c9ff"/>'+rect(370,80,60,70,'#ffc84f')+text(320,247,'A ↑',40,step===2?'#70e4ce':'#fff')+text(320,55,'B ↓',30)+(step===1?pointer(320,247):confirm('選 A → 確定')));
}
// 迷宮定位: read the corridor picture, choose a walkable map cell and heading, then confirm.
function maze(step) {
  if(step===0)return svg('<rect x="120" y="20" width="400" height="300" fill="#e2e5e8"/><path d="M120 20 L250 120 L250 220 L120 320Z" fill="#5c6470"/><path d="M520 20 L390 120 L390 220 L520 320Z" fill="#5c6470"/><rect x="250" y="120" width="140" height="100" fill="#2e333b"/><path d="M190 73 L250 120 L250 220 L190 267Z" fill="#e2e5e8"/>'+text(320,370,'深色是牆・缺口是岔路',28));
  const cells=['#######','#.....#','#.###.#','#...#.#','###.#.#','#.....#','#######'];
  let content='';
  cells.forEach((line,r)=>[...line].forEach((ch,c)=>{content+=`<rect x="${194+c*36}" y="${16+r*36}" width="36" height="36" fill="${ch==='#'?'#2b2f36':'#ffffff'}" stroke="#9aa3ad"/>`;}));
  content+='<circle cx="284" cy="142" r="14" fill="#087f8c" stroke="#fff" stroke-width="3"/><path d="M284 132L278 144H290Z" fill="#fff"/>';
  for(const [label,x,y] of [['北 ↑',64,24],['南 ↓',64,100],['東 →',456,24],['西 ←',456,100]])
    content+=rect(x,y,116,58,step>1&&label==='北 ↑'?'#147d70':'#183c4b','#63c9bc')+text(x+58,y+29,label,24);
  content+=rect(456,183,116,68,step===2?'#147d70':'#183c4b','#63c9bc')+text(514,217,'確定',26);
  content+=step===1?pointer(284,142)+text(320,355,'點走道位置，再選面向',26,'#ffdf70'):pointer(514,217)+text(320,355,'按右側「確定」送出',26);
  return svg(content);
}
function slither(step) {
  const edges=Array(24).fill(0), clues=[null,3,null,3,2,0,null,null,null];
  for(const i of (step===2?[0,1,4,6,12,14,16,17]:[1,4,14])) edges[i]=1;
  if(step===1) edges[5]=2; // Top edge of the zero.
  const board=slitherlinkBoardSvg({cols:3,rows:3,clues,edges,rect:{x:182,y:20,width:276,height:276},viewBox:'0 0 640 420'});
  return board.replace('</svg>',text(320,353,[
    '3 的四邊，剛好畫三條','0 的四邊都不畫；叉可不打','數字全對，所有線剛好連成一圈'
  ][step],28)+'</svg>');
}
const stories={
  minesweeper:{steps:['任選一格，首揭安全','按旗子標記地雷','翻開所有安全格'],draw:mine},
  zero_sum_grid:{steps:['找總和符合的長方形','換個位置，重疊也算','單格 3 也算，輸入總數'],draw:sumGridLesson},
  cube_count:{steps:['四向轉 90°，或點自動旋轉','觀察實心柱，數全部方塊','輸入總數，按確定']},
  solid_puzzle:{steps:['自動旋轉，再點一次停止','比對六個 3D 零件','點選答案，按確定']},
  memory_poker:{steps:['先記憶 16 張牌','公開三張，再選兩張','五張比牌型，多輪累積'],draw:poker},
  map_view:{steps:['記住前方景象','比對位置與朝向','點選答案，按確定'],draw:map},
  memory_sequence:{steps:['記住數字與位置','蓋牌後從 1 開始','依序點完全部數字'],draw:sequence},
  cup_shuffle:{steps:['先記住藏球的杯子','盯住杯子交換位置','選出全部藏球杯，按確定'],draw:step=>svg(
    [145,320,495].map((x,i)=>'<g transform="translate('+x+' 200)">'+
      (step===2&&i===1?rect(-70,-72,140,142,'#19554d','#78e3c3'):'')+
      (step===0&&i===0?'<g transform="translate(0 18)">'+ballArt+'</g>':'')+
      '<g transform="translate(0 '+(step===0?-40:0)+')">'+cupArt+'</g></g>').join('')+
    (step===1?'<path d="M150 132 Q225 60 310 126 M302 110 L311 128 L291 126 M310 265 Q235 325 155 268 M160 286 L153 267 L173 269" fill="none" stroke="#f5ca70" stroke-width="7"/>':'')+
    (step===2?confirm('確定　1 / 1'):text(320,353,step===0?'記住紅球的位置':'眼睛跟著杯子移動')))},
  slitherlink:{steps:['看數字決定邊數','左側畫線，右側打叉','連成一個封閉圈'],draw:slither}
};
export function illustratedTutorial(gameId, config = {}) {
  const story = gameId === 'zero_sum_grid' && config.boardColumns && !config.questionMode
    ? {steps:['找 2×2 方格','四個數字相加為 0','輸入總數，按確定'],draw:zero}
    : gameId === 'zero_sum_grid' && config.questionMode === 'rectangle_detective'
    ? {steps:['先數小框','合起來的大框也算','輸入總數，按確定'],draw:rectangleLesson}
    : gameId === 'map_view' && config.questionMode === 'maze_locate'
    ? {steps:[config.mazeViewRect?'看右大牆或自己的走廊':'看走廊畫面','點地圖位置並選朝向','按確定送出答案'],draw:maze}
    : gameId === 'map_view' && config.questionMode === 'object_views'
    ? {steps:['看 L 型三視圖','比對六個立體物件','點選答案，按確定'],draw:objectViews} : stories[gameId];
  if(!story)throw new Error(`沒有圖解教學：${gameId}`);
  return {steps:[...story.steps],frames:story.steps.map((label,index)=>({label,svg:story.draw?.(index, config)??null}))};
}
