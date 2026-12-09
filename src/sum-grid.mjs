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
    const columns = Array(cols).fill(0);
    for (let bottom = top + 1; bottom <= rows; bottom++) {
      for (let x = 0; x < cols; x++) columns[x] += cells[(bottom-1)*cols+x];
      for (let left = 0; left < cols; left++) {
        let sum = 0;
        for (let right = left + 1; right <= cols; right++) {
          sum += columns[right-1];
          if (sum === targetSum) matches.push([left, top, right, bottom]);
        }
      }
    }
  }
  return matches;
}

export function sumGridQuestion(round, randomInt) {
  const pool = pools[round - 1];
  if (!pool) throw new RangeError('數方格固定五輪');
  const {id, cols, rows, cells, targetSum, count} = pool[randomInt(pool.length)];
  const question = {kind:'target_sum_rectangles', bankId:id, cols, rows, cells:[...cells], targetSum};
  const answers = matchingRectangles(question);
  if (answers.length !== count) throw new Error('數方格 ' + id + ' 的答案與盤面不符');
  return {...question, answers};
}
