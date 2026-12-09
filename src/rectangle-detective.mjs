import { readFileSync } from '../online/banks.mjs';

export const RECTANGLE_ROUNDS = 5;
const banks = new Map([1,2].map(version => {
  const bank = JSON.parse(readFileSync(new URL(`../config/rectangle-bank.v${version}.json`,import.meta.url),'utf8'));
  const pools = Array.from({length:RECTANGLE_ROUNDS}, (_,i) => bank.questions.filter(q => q.round === i+1));
  if (bank.version !== version || String(pools.map(pool=>pool.length)) !== '1,24,25,25,25')
    throw new Error('矩形題庫版本或分級題數不正確');
  return ['v'+version,pools];
}));

export function countFrames({ horizontal, vertical, cols, rows }) {
  const frames = [];
  for (let top = 0; top < rows; top++) for (let bottom = top + 1; bottom <= rows; bottom++) {
    // A rectangle needs continuous left/right edges and an unbroken run on both horizontal lines.
    let starts = [];
    for (let x = 0; x <= cols; x++) {
      if (x && (horizontal[top][x-1] !== '1' || horizontal[bottom][x-1] !== '1')) starts = [];
      if (!vertical.slice(top, bottom).every(line => line[x] === '1')) continue;
      for (const left of starts) frames.push([left, top, x, bottom]);
      starts.push(x);
    }
  }
  return frames;
}

export function rectangleQuestion(round, randomInt, version='v2') {
  const pool = banks.get(version)?.[round-1];
  if (!pool) throw new RangeError('矩形偵探固定五輪');
  const {id,level,mapName,outline,cols,rows,horizontal,vertical,total,squares} = pool[pool.length === 1 ? 0 : randomInt(pool.length)];
  const board = {kind:'rectangle_detective',bankId:id,level,mapName,...(outline && {outline}),cols,rows,horizontal:[...horizontal],vertical:[...vertical]};
  const answers = countFrames(board);
  if (answers.length !== total || answers.filter(([x,y,r,b]) => r-x === b-y).length !== squares)
    throw new Error(`矩形題庫 ${id} 的線段與答案不一致`);
  return {...board,answers};
}
