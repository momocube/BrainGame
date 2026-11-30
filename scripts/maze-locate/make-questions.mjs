// Build the 迷宮定位 question bank from content/maze-locate/map.json.
// Every (cell, heading) whose end wall is 2..VIEW_DEPTH cells ahead and whose
// visible clues match no other place on the map becomes one question with:
//   qNN-view.svg     first-person view (the question)
//   qNN-options.svg  answer map with 6 numbered position+heading markers
// plus questions.json (answers, difficulty) and review.html (one-page check).
// Usage: node scripts/maze-locate/make-questions.mjs [--seed 4]
//        node scripts/maze-locate/make-questions.mjs --rerender   (redraw existing bank)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allViews, decisiveDepth, mulberry32, visibleSignature } from './maze-map.mjs';
import { HEADING_LABEL, VIEW_DEPTH, renderMapSvg, renderViewSvg } from './render.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? Number(args[index + 1]) : fallback;
};
const random = mulberry32(option('seed', 4));
const OPTION_COUNT = 6;
const MIN_AHEAD = 2;
const MIN_MARKER_DISTANCE = 3;

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const contentDir = join(root, 'content', 'maze-locate');
const outDir = join(contentDir, 'questions');
const map = JSON.parse(readFileSync(join(contentDir, 'map.json'), 'utf8'));
const grid = map.layout.map((line) => [...line].map((ch) => (ch === '#' ? 1 : 0)));

const parseCell = (cell) => ({ row: cell.charCodeAt(0) - 65, column: Number(cell.slice(1)) - 1 });
const DIFFICULTY_LABEL = { easy: '簡單', medium: '中等', hard: '困難' };

function writeQuestionImages(id, number, answer, options) {
  const { row, column } = parseCell(answer.cell);
  writeFileSync(join(outDir, `${id}-view.svg`), renderViewSvg(grid, row, column, answer.heading));
  writeFileSync(join(outDir, `${id}-options.svg`), renderMapSvg(grid, {
    title: `第 ${number} 題：畫面是從哪個位置、朝哪個方向看的？`,
    markers: options.map((o) => ({ ...o, ...parseCell(o.cell) })),
    footer: options.map((o) => `${o.label}．${o.cell} 朝${HEADING_LABEL[o.heading]}`)
  }));
}

function writeReviewPage(bank) {
  const cards = bank.questions.map((q, i) => `
<section>
  <h2>第 ${i + 1} 題 <small>${q.id}・${DIFFICULTY_LABEL[q.difficulty]}・前方 ${q.view.ahead} 格・關鍵線索在第 ${q.decisiveDepth} 格</small></h2>
  <div class="pair"><img src="${q.files.view}" alt="${q.id} 題目畫面"><img src="${q.files.options}" alt="${q.id} 選項圖"></div>
  <details><summary>看答案</summary><p>答案 <b>${q.answer.option}</b>：${q.answer.cell} 朝${HEADING_LABEL[q.answer.heading]}</p></details>
</section>`).join('');
  const counts = Object.entries(bank.difficultyCounts).map(([k, v]) => `${DIFFICULTY_LABEL[k]} ${v} 題`).join('・');
  writeFileSync(join(outDir, 'review.html'), `<!doctype html>
<html lang="zh-Hant"><meta charset="utf-8"><title>迷宮定位題庫檢查</title>
<style>
body{font-family:"Microsoft JhengHei","Segoe UI",sans-serif;margin:24px;background:#f3efe6;color:#2b2f36}
section{background:#fff;border-radius:8px;padding:16px;margin:0 0 24px}
h2{margin:0 0 12px;font-size:22px} small{font-weight:400;color:#68707a;font-size:15px}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start} img{width:100%;border:1px solid #d5d8dc}
details{margin-top:8px;font-size:18px}
</style>
<h1>迷宮定位題庫（${bank.questions.length} 題，${counts}）</h1>
<p>地圖 ${bank.mapId}；只出盡頭牆在 ${bank.viewDepth} 格內的位置；每題的可見線索在整張地圖上只對應一個位置和方向。</p>
${cards}
</html>
`);
}

// README.md: GitHub renders it when the folder is opened, so reviewers can
// check the bank from a link without downloading anything.
function writeReviewReadme(bank) {
  const counts = Object.entries(bank.difficultyCounts).map(([k, v]) => `${DIFFICULTY_LABEL[k]} ${v} 題`).join('、');
  const sections = bank.questions.map((q, i) => `### 第 ${i + 1} 題（${DIFFICULTY_LABEL[q.difficulty]}）

<img src="${q.id}-view.png" width="49%" alt="${q.id} 題目畫面"> <img src="${q.id}-options.png" width="49%" alt="${q.id} 選項圖">

<details><summary>看答案</summary>

答案 **${q.answer.option}**：${q.answer.cell} 朝${HEADING_LABEL[q.answer.heading]}（前方 ${q.view.ahead} 格，關鍵線索在第 ${q.decisiveDepth} 格）

</details>
`).join('\n');
  writeFileSync(join(outDir, 'README.md'), `# 迷宮定位題庫檢查（${bank.questions.length} 題）

${counts}。每題左邊是玩家看到的畫面，右邊是答題選項圖；答案收在「看答案」裡，請先自己作答再點開。

- 地圖：${bank.mapId}（23×23，列 A–W、欄 1–23，北方朝上）
- 只出前方盡頭牆在 ${bank.viewDepth} 格內的位置
- 每題畫面上看得到的線索，在整張地圖上只對應一個位置和方向
- 有問題請記下題號（例如「第 12 題」）回報

${sections}`);
}

mkdirSync(outDir, { recursive: true });

// --rerender: redraw the images of the existing questions.json (same answers
// and options) after a renderer change, then stop.
if (args.includes('--rerender')) {
  const bank = JSON.parse(readFileSync(join(outDir, 'questions.json'), 'utf8'));
  bank.questions.forEach((q, i) => writeQuestionImages(q.id, i + 1, q.answer, q.options));
  writeReviewPage(bank);
  writeReviewReadme(bank);
  console.log(`re-rendered ${bank.questions.length} questions`);
  process.exit(0);
}

const views = allViews(grid);
const signatureCount = new Map();
for (const entry of views) {
  const key = visibleSignature(entry.view);
  signatureCount.set(key, (signatureCount.get(key) ?? 0) + 1);
}
const inRange = (entry) => entry.view.ahead >= MIN_AHEAD && entry.view.ahead <= VIEW_DEPTH;
const answers = views.filter((entry) => inRange(entry) && signatureCount.get(visibleSignature(entry.view)) === 1);
const distractorPool = views.filter(inRange);

// How different two views look to the player (own-cell openings ignored);
// small = easy to confuse, a good distractor.
function difference(a, b) {
  let score = Math.abs(a.ahead - b.ahead) * 1.5;
  const length = Math.max(a.left.length, b.left.length);
  for (let i = 1; i < length; i += 1) {
    if (Boolean(a.left[i]) !== Boolean(b.left[i])) score += 1;
    if (Boolean(a.right[i]) !== Boolean(b.right[i])) score += 1;
  }
  return score;
}

const shuffle = (list) => {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const distance = (a, b) => Math.abs(a.row - b.row) + Math.abs(a.column - b.column);

function pickDistractors(answer) {
  const ranked = distractorPool
    .filter((entry) => entry.cell !== answer.cell)
    .map((entry) => ({ entry, score: difference(answer.view, entry.view) + random() * 0.8 }))
    .sort((a, b) => a.score - b.score);
  const chosen = [];
  for (const { entry } of ranked) {
    // Keep markers apart so they never overlap on the option map.
    if ([answer, ...chosen].some((other) => distance(other, entry) < MIN_MARKER_DISTANCE)) continue;
    chosen.push(entry);
    if (chosen.length === OPTION_COUNT - 1) break;
  }
  if (chosen.length !== OPTION_COUNT - 1) throw new Error(`not enough distractors for ${answer.cell}`);
  return chosen;
}

// Difficulty from how far away the deciding side opening is.
const difficultyOf = (depth) => (depth <= 4 ? 'easy' : depth === 5 ? 'medium' : 'hard');
const ORDER = ['easy', 'medium', 'hard'];
const allRated = answers.map((entry) => {
  const depth = decisiveDepth(entry, views);
  return { entry, depth, difficulty: difficultyOf(depth) };
});

// Standing a few steps forward or back in the same corridor, facing the same
// way, gives nearly the same picture. Keep one question per corridor
// (identified by its end wall and heading), choosing whichever difficulty is
// least represented so far.
const corridorKey = ({ entry }) => {
  const [dr, dc] = { north: [-1, 0], east: [0, 1], south: [1, 0], west: [0, -1] }[entry.heading];
  return `${entry.row + dr * entry.view.ahead},${entry.column + dc * entry.view.ahead},${entry.heading}`;
};
const corridors = new Map();
for (const q of allRated) {
  const key = corridorKey(q);
  if (!corridors.has(key)) corridors.set(key, []);
  corridors.get(key).push(q);
}
const tally = { easy: 0, medium: 0, hard: 0 };
const rated = [...corridors.values()]
  .sort((a, b) => a.length - b.length)
  .map((group) => {
    const pick = shuffle(group).sort((a, b) => tally[a.difficulty] - tally[b.difficulty])[0];
    tally[pick.difficulty] += 1;
    return pick;
  });
const ordered = ORDER.flatMap((level) => shuffle(rated.filter((q) => q.difficulty === level)));

// Spread the correct option evenly over positions 1..6.
const correctSlots = shuffle(ordered.map((_, i) => i % OPTION_COUNT));

const questions = ordered.map(({ entry, depth, difficulty }, index) => {
  const others = shuffle(pickDistractors(entry));
  const slot = correctSlots[index];
  const placed = [...others.slice(0, slot), entry, ...others.slice(slot)];
  const options = placed.map((o, i) => ({ label: String(i + 1), cell: o.cell, heading: o.heading }));
  const id = `q${String(index + 1).padStart(2, '0')}`;
  writeQuestionImages(id, index + 1, entry, options);
  return {
    id,
    difficulty,
    decisiveDepth: depth,
    answer: { option: String(slot + 1), cell: entry.cell, heading: entry.heading },
    view: { ahead: entry.view.ahead, left: entry.view.left, right: entry.view.right },
    options,
    files: { view: `${id}-view.svg`, options: `${id}-options.svg` }
  };
});

const difficultyCounts = Object.fromEntries(ORDER.map((level) => [level, questions.filter((q) => q.difficulty === level).length]));
const bank = { mapId: map.id, viewDepth: VIEW_DEPTH, optionCount: OPTION_COUNT, difficultyCounts, questions };
writeFileSync(join(outDir, 'questions.json'), `${JSON.stringify(bank, null, 2)}\n`);
writeReviewPage(bank);
writeReviewReadme(bank);
console.log(`${questions.length} questions: ${JSON.stringify(difficultyCounts)}`);
for (const q of questions) {
  console.log(`${q.id} ${q.difficulty.padEnd(6)} answer ${q.answer.option} = ${q.answer.cell} ${q.answer.heading}`);
}
