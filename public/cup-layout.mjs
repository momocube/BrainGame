// Coordinates are in the same 640 x 640 player wall used by TouchService.
export const SHOW_MS=2400, COVER_MS=550, SHUFFLE_AT=SHOW_MS+COVER_MS;
export const LEVELS=[
  {rows:1,balls:1,lanes:true,beats:4,beatMs:1100},
  {rows:2,balls:2,lanes:true,beats:5,beatMs:1050},
  {rows:3,balls:3,lanes:true,beats:6,beatMs:1000},
  {rows:3,balls:2,lanes:false,beats:8,beatMs:900},
  {rows:3,balls:3,lanes:false,beats:10,beatMs:820}
];
export const answerAt=q=>SHUFFLE_AT+q.beats*q.beatMs+280;
export const phaseAt=(q,ms)=>ms<SHOW_MS?'show':ms<SHUFFLE_AT?'cover':ms<answerAt(q)?'shuffle':'answer';
export function slotPoint(rows,i,extra=0){return {x:126+194*(i%3),y:407+extra*.48+(111+extra*.23)*(Math.floor(i/3)-(rows-1)/2)};}
export const confirmRect={x:144,y:138,width:352,height:74};
export function cupTarget(rows,x,y,extra=0){
  const r=confirmRect;
  if(x>=r.x && x<r.x+r.width && y>=r.y && y<r.y+r.height)return {type:'confirm'};
  for(let i=0;i<rows*3;i++){
    const c=slotPoint(rows,i,extra);
    if(Math.abs(x-c.x)<=86 && Math.abs(y-c.y)<=52)return {type:'pick_cup',index:i};
  }
  return null;
}
export function applyBeat(order,pairs){for(const [a,b] of pairs)[order[a],order[b]]=[order[b],order[a]];return order;}
export const identity=n=>Array.from({length:n},(_,i)=>i);
