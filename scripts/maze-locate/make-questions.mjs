// Build the 迷宮定位 question bank from content/maze-locate/map.json.
// Every distinct scene (see below) whose end wall is 2..VIEW_DEPTH cells ahead
// becomes one question; its 6 options contain exactly one place with that picture:
//   qNN-view.svg     first-person view (the question)
//   qNN-options.svg  answer map with 6 numbered position+heading markers
// plus questions.json (answers, difficulty) and review.html (one-page check).
// Usage: node scripts/maze-locate/make-questions.mjs [--seed 4]
//        node scripts/maze-locate/make-questions.mjs --rerender   (redraw existing bank)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allViews, mulberry32 } from '../../public/maze-locate/maze-map.mjs';
import { HEADING_LABEL, VIEW_DEPTH, renderMapSvg, renderViewSvg } from '../../public/maze-locate/render.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? Number(args[index + 1]) : fallback;
};
const random = mulberry32(option('seed', 4));
const OPTION_COUNT = 6;
const MIN_AHEAD = 2;
const MIN_MARKER_DISTANCE = 3;
const NEAR_WEIGHT = 0.35;

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const contentDir = join(root, 'content', 'maze-locate');
const outDir = join(contentDir, 'questions');
const map = JSON.parse(readFileSync(join(contentDir, 'map.json'), 'utf8'));
const grid = map.layout.map((line) => [...line].map((ch) => (ch === '#' ? 1 : 0)));

const parseCell = (cell) => ({ row: cell.charCodeAt(0) - 65, column: Number(cell.slice(1)) - 1 });
const clueText = (q) => (q.decisiveDepth ? `關鍵線索在第 ${q.decisiveDepth} 格` : '看前方格數就能分辨');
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
  <h2>第 ${i + 1} 題 <small>${q.id}・${DIFFICULTY_LABEL[q.difficulty]}・前方 ${q.view.ahead} 格・${clueText(q)}</small></h2>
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
<p>地圖 ${bank.mapId}；只出盡頭牆在 ${bank.viewDepth} 格內的位置；每題的 6 個選項中只有一個位置看得到這個畫面；同一條走廊只有在看到的景象不同時才會重複出題。</p>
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

答案 **${q.answer.option}**：${q.answer.cell} 朝${HEADING_LABEL[q.answer.heading]}（前方 ${q.view.ahead} 格，${clueText(q)}）

</details>
`).join('\n');
  writeFileSync(join(outDir, 'README.md'), `# 迷宮定位題庫檢查（${bank.questions.length} 題）

${counts}。每題左邊是玩家看到的畫面，右邊是答題選項圖；答案收在「看答案」裡，請先自己作答再點開。

- 地圖：${bank.mapId}（23×23，列 A–W、欄 1–23，北方朝上）
- 只出前方盡頭牆在 ${bank.viewDepth} 格內的位置
- 每題的 6 個選項中，只有一個位置看得到這個畫面（地圖上其他沒列為選項的地方可能長得一樣）
- 同一條走廊、同一個方向，只有在看到的景象不同（多看到一個岔路）時才會出不同的題目
- 有問題請記下題號（例如「第 12 題」）回報

${sections}`);
}

// Runtime copy for the game: map layout and answers only, no images. The
// stage draws the view and the option map itself from this data.
function runtimeBank(bank) {
  return {
    mapId: bank.mapId,
    layout: map.layout,
    viewDepth: bank.viewDepth,
    optionCount: bank.optionCount,
    questions: bank.questions.map(({ id, difficulty, answer, options }) => ({ id, difficulty, answer, options }))
  };
}
const writeRuntimeBank = (bank) => writeFileSync(join(root, 'config', 'maze-locate.v1.json'), `${JSON.stringify(runtimeBank(bank), null, 2)}
`);

mkdirSync(outDir, { recursive: true });

// --rerender: redraw the images of the existing questions.json (same answers
// and options) after a renderer change, then stop.
if (args.includes('--rerender')) {
  const bank = JSON.parse(readFileSync(join(outDir, 'questions.json'), 'utf8'));
  bank.questions.forEach((q, i) => writeQuestionImages(q.id, i + 1, q.answer, q.options));
  writeReviewPage(bank);
  writeReviewReadme(bank);
  writeRuntimeBank(bank);
  console.log(`re-rendered ${bank.questions.length} questions`);
  process.exit(0);
}

const views = allViews(grid);
const inRange = (entry) => entry.view.ahead >= MIN_AHEAD && entry.view.ahead <= VIEW_DEPTH;
const sideOpen = (entry, depth) => Boolean(entry.view.left[depth] || entry.view.right[depth]);
const hasVisibleOpening = (entry) => entry.view.left.slice(1).some(Boolean) || entry.view.right.slice(1).some(Boolean);
const STEP = { north: [-1, 0], east: [0, 1], south: [1, 0], west: [0, -1] };
const corridorKey = (entry) => {
  const [dr, dc] = STEP[entry.heading];
  return `${entry.row + dr * entry.view.ahead},${entry.column + dc * entry.view.ahead},${entry.heading}`;
};

// Scenes. In one corridor facing one way, stepping back a cell only makes a
// different picture if the cell stepped over has a side opening (it becomes
// visible at depth 1). Otherwise the picture is the same scene pushed further
// away, like E14 west and E15 west. Each scene gives one question. The same
// picture in two different corridors is fine: options never include a twin.
const corridors = new Map();
for (const entry of views.filter(inRange)) {
  const key = corridorKey(entry);
  if (!corridors.has(key)) corridors.set(key, []);
  corridors.get(key).push(entry);
}
const scenes = [];
for (const list of corridors.values()) {
  list.sort((a, b) => a.view.ahead - b.view.ahead);
  list.forEach((entry, i) => {
    const startsScene = i === 0 || entry.view.ahead !== list[i - 1].view.ahead + 1 || sideOpen(entry, 1);
    if (startsScene) scenes.push([entry]);
    else scenes.at(-1).push(entry);
  });
}
// A scene with no side opening at all is just a dead end and gives no clue.
const usableScenes = scenes.filter((scene) => hasVisibleOpening(scene[0]));
const distractorPool = views.filter(inRange);

// How different two views look to the player (own-cell openings ignored);
// small = easy to confuse, a good distractor. 0 = identical picture.
// A difference close to the player is big on screen and easy to spot, so it
// weighs more than one far away.
function difference(a, b) {
  let score = Math.abs(a.ahead - b.ahead) * 1.5;
  const length = Math.max(a.left.length, b.left.length);
  for (let i = 1; i < length; i += 1) {
    const weight = 1 + (VIEW_DEPTH - i) * NEAR_WEIGHT;
    if (Boolean(a.left[i]) !== Boolean(b.left[i])) score += weight;
    if (Boolean(a.right[i]) !== Boolean(b.right[i])) score += weight;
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
    // Never offer a place that shows exactly the same picture: one correct answer only.
    .filter((entry) => entry.cell !== answer.cell && difference(answer.view, entry.view) > 0)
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

// Difficulty: the deepest side opening the player must check to rule out
// every wrong option with the same corridor length (0 = length alone decides).
function decisiveAmong(answer, others) {
  let worst = 0;
  for (const other of others) {
    if (other.view.ahead !== answer.view.ahead) continue;
    let depth = 1;
    while (answer.view.left[depth] === other.view.left[depth] && answer.view.right[depth] === other.view.right[depth]) depth += 1;
    worst = Math.max(worst, depth);
  }
  return worst;
}
const difficultyOf = (depth) => (depth <= 2 ? 'easy' : depth <= 4 ? 'medium' : 'hard');
const ORDER = ['easy', 'medium', 'hard'];

// One question per scene; within a scene pick a random standing cell.
const rated = usableScenes.map((scene) => {
  const entry = scene[Math.floor(random() * scene.length)];
  const others = pickDistractors(entry);
  const depth = decisiveAmong(entry, others);
  return { entry, others, depth, difficulty: difficultyOf(depth) };
});
// Shortest corridors (end wall MIN_AHEAD cells ahead) can only open at their
// last cell, so they show just three pictures (left, right or both). Keep as
// many of them as there are medium questions, split evenly over the three
// pictures, so easy no longer outweighs the rest.
const pictureOf = ({ entry }) => `L${entry.view.left.slice(1).map(Number).join('')} R${entry.view.right.slice(1).map(Number).join('')}`;
const shortOnes = rated.filter(({ entry }) => entry.view.ahead === MIN_AHEAD);
const shortPictures = new Map();
for (const q of shuffle(shortOnes)) {
  if (!shortPictures.has(pictureOf(q))) shortPictures.set(pictureOf(q), []);
  shortPictures.get(pictureOf(q)).push(q);
}
const shortTarget = rated.filter((q) => q.difficulty === 'medium').length;
const perPicture = Math.ceil(shortTarget / Math.max(1, shortPictures.size));
const keptShort = new Set([...shortPictures.values()].flatMap((list) => list.slice(0, perPicture)));
const kept = rated.filter((q) => q.entry.view.ahead !== MIN_AHEAD || keptShort.has(q));
const ordered = ORDER.flatMap((level) => shuffle(kept.filter((q) => q.difficulty === level)));

// Spread the correct option evenly over positions 1..6.
const correctSlots = shuffle(ordered.map((_, i) => i % OPTION_COUNT));
const idWidth = String(ordered.length).length < 2 ? 2 : String(ordered.length).length;

const questions = ordered.map(({ entry, others, depth, difficulty }, index) => {
  const shuffled = shuffle(others);
  const slot = correctSlots[index];
  const placed = [...shuffled.slice(0, slot), entry, ...shuffled.slice(slot)];
  const options = placed.map((o, i) => ({ label: String(i + 1), cell: o.cell, heading: o.heading }));
  const id = `q${String(index + 1).padStart(idWidth, '0')}`;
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
const bank = { mapId: map.id, shortCorridorPerPicture: perPicture, viewDepth: VIEW_DEPTH, optionCount: OPTION_COUNT, difficultyCounts, questions };
writeFileSync(join(outDir, 'questions.json'), `${JSON.stringify(bank, null, 2)}\n`);
writeReviewPage(bank);
writeReviewReadme(bank);
writeRuntimeBank(bank);
console.log(`${questions.length} questions: ${JSON.stringify(difficultyCounts)}`);
