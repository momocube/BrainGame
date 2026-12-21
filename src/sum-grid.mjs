import { readFileSync } from '../online/banks.mjs';

const bank = JSON.parse(readFileSync(new URL('../config/sum-grid-bank.v1.json', import.meta.url), 'utf8'));
export const SUM_GRID_ROUNDS = 5;
const pools = Array.from({length: SUM_GRID_ROUNDS}, (_, i) => bank.questions.filter(q => q.round === i + 1));
if (bank.version !== 1 || pools.some(pool => pool.length !== 20)) throw new Error('數方格題庫不完整');

// Each [left, top, right, bottom] has exclusive right and bottom edges.
// With the top/bottom fixed, each column contributes the sum of its included cells.
export function matchingRectangles({cols, rows, cells, targetSum}) {
  const matches = [];
  for (let top = 0; top < rows; top++) {
    const columns = Array(cols).fill(0), blocked = Array(cols).fill(false);
    for (let bottom = top + 1; bottom <= rows; bottom++) {
      for (let x=0; x<cols; x++) {
        const n=cells[(bottom-1)*cols+x];
        if (n===null) blocked[x]=true;
        else columns[x]+=n;
      }
      for (let left = 0; left < cols; left++) {
        let sum = 0;
        for (let right = left + 1; right <= cols; right++) {
          if (blocked[right-1]) break;
          sum += columns[right-1];
          if (sum === targetSum) matches.push([left, top, right, bottom]);
        }
      }
    }
  }
  return matches;
}

export function sameRectangles(first,second) {
  if(!Array.isArray(first)||!Array.isArray(second)||first.length!==second.length)return false;
  const keys=new Set(first.map(rect=>JSON.stringify(rect)));
  return keys.size===first.length && second.every(rect=>keys.delete(JSON.stringify(rect)));
}

// Preserve the old round pools for sessions with a saved v1 rules snapshot.
const reviewed=JSON.parse(readFileSync(new URL('../config/sum-grid-bank.v2.json',import.meta.url),'utf8'));
const setIds=Array.from({length:20},(_,i)=>i+1), ids=new Set(), bySet=new Map(setIds.map(id=>[id,new Map()]));
if(reviewed.gameId!=='zero_sum_grid'||reviewed.questionMode!=='target_sum_rectangles'||reviewed.schemaVersion!==1||
   reviewed.sets!==20||reviewed.roundsPerSet!==5||reviewed.questions.length!==100)throw Error('數方格題組規格不符');
for(const q of reviewed.questions){
  const group=bySet.get(q.set);
  if(!group||!Number.isInteger(q.round)||q.round<1||q.round>5||group.has(q.round)||!q.id||ids.has(q.id)||
     ![q.cols,q.rows].every(n=>Number.isInteger(n)&&n>0)||q.cells.length!==q.rows*q.cols||
     !q.cells.every(n=>n===null||Number.isSafeInteger(n))||!Number.isSafeInteger(q.targetSum)||
     q.count!==q.answers.length||q.count<1||q.count>99||!sameRectangles(matchingRectangles(q),q.answers))
    throw Error('數方格題組、盤面或正解位置不符：'+q.id);
  group.set(q.round,q);ids.add(q.id);
}

export function sumGridQuestion(round, randomInt, {version='v2',sumGridSet,lastSet}={}) {
  if(version==='v2'){
    if(sumGridSet==null){
      const available=setIds.filter(id=>id!==lastSet);
      sumGridSet=available[randomInt(available.length)];
    }
    const q=bySet.get(sumGridSet)?.get(round);
    if(!q)throw Error('數方格無此題組或關卡：'+sumGridSet+'/'+round);
    return {kind:'target_sum_rectangles',bankId:q.id,sumGridSet,cols:q.cols,rows:q.rows,cells:[...q.cells],
      targetSum:q.targetSum,answers:q.answers.map(rect=>[...rect])};
  }
  if(version!=='v1')throw Error('未知的數方格題庫：'+version);
  const pool = pools[round - 1];
  if (!pool) throw new RangeError('數方格固定五輪');
  const {id, cols, rows, cells, targetSum, count} = pool[randomInt(pool.length)];
  const question = {kind:'target_sum_rectangles', bankId:id, cols, rows, cells:[...cells], targetSum};
  const answers = matchingRectangles(question);
  if (answers.length !== count) throw new Error('數方格 ' + id + ' 的答案與盤面不符');
  return {...question, answers};
}
