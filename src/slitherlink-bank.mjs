import { readFileSync } from '../online/banks.mjs';
import { EDGE_LINE, countSolutions, solveByDeduction, verticalEdge } from './slitherlink.mjs';

const bank = JSON.parse(readFileSync(new URL('../config/slitherlink-bank.v1.json', import.meta.url), 'utf8'));
const pools = [[], [], []], seenGrids = new Set(), seenLoops = new Set();
if (bank.version !== 1 || !Array.isArray(bank.questions)) throw new Error('數迴題庫格式不符');
for (const { id, round, grid, solution } of bank.questions) {
  const fail = reason => { throw new Error(`數迴題庫 ${id}：${reason}`); };
  const pool = pools[round - 1];
  if (!pool || id !== `S${round}-${String(pool.length + 1).padStart(2, '0')}`) fail('題號錯誤');
  if (!Array.isArray(grid) || grid.length !== 5 || grid.some(row => typeof row !== 'string' || !/^[.0-3]{5}$/.test(row))) fail('題面必須為 5×5，僅可使用空格或 0–3');
  const gridKey = grid.join('');
  const clues = Array.from(gridKey, c => c === '.' ? null : Number(c));
  const trialDepth = round === 3 ? 1 : 0;
  const basic = solveByDeduction(5, 5, clues);
  if (trialDepth && basic.status !== 'stuck') fail('第三輪應需要單步假設');
  const solved = trialDepth ? solveByDeduction(5, 5, clues, { trialDepth }) : basic;
  if (solved.status !== 'solved' || countSolutions(5, 5, clues, 2) !== 1) fail('無法依指定難度推出唯一解');
  const lines = solved.edges.flatMap((v, i) => v === EDGE_LINE ? [i] : []);
  if (JSON.stringify(lines) !== JSON.stringify(solution)) fail('登錄正解與題面不符');
  if (seenGrids.has(gridKey) || seenLoops.has(lines.join(','))) fail('題面或迴圈重複');
  seenGrids.add(gridKey); seenLoops.add(lines.join(','));
  let area = 0;
  for (let r = 0; r < 5; r++) {
    let inside = false;
    for (let c = 0; c < 5; c++) {
      if (solved.edges[verticalEdge(r, c, 5, 5)] === EDGE_LINE) inside = !inside;
      if (inside) area++;
    }
  }
  pool.push({ bankId:id, cols:5, rows:5, clues, solution, clueCount:clues.filter(v => v !== null).length,
    loopLength:lines.length, trialDepth, regionCells:area });
}
if (pools.some(pool => pool.length !== 10)) throw new Error('數迴每輪必須有 10 題');

export function validateSlitherlinkBankRules(config) {
  if (config.boardColumns !== 5 || config.boardRows !== 5 || config.rounds !== pools.length)
    throw new Error('數迴固定題庫限 5×5、共三輪；難度級距必須完整覆蓋');
  for (const [i, pool] of pools.entries()) {
    const band = config.difficultyBands.find(b => b.firstRound <= i + 1 && b.lastRound >= i + 1);
    if (!band || pool.some(q => q.clueCount < band.cluesMin || q.clueCount > band.cluesMax ||
      q.regionCells < band.regionCellsMin || q.regionCells > band.regionCellsMax || q.trialDepth !== band.deductionTrialDepth))
      throw new Error(`數迴第 ${i+1} 輪題庫不符合難度級距`);
  }
}

export function pickSlitherlinkQuestion(round, randomInt) {
  const pool = pools[round - 1];
  return structuredClone(pool[randomInt(pool.length)]);
}
