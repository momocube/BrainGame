// Generate sample 迷宮定位 questions from content/maze-locate/map.json.
// Each question gets: a first-person view (qNN-view.svg) and an answer
// option map (qNN-options.svg) with 6 numbered position+heading markers.
// Usage: node scripts/maze-locate/make-questions.mjs [--count 2] [--seed 4]
//        node scripts/maze-locate/make-questions.mjs --rerender   (redraw existing questions)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyseViews, mulberry32 } from './maze-map.mjs';
import { HEADING_LABEL, VIEW_DEPTH, renderMapSvg, renderViewSvg } from './render.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? Number(args[index + 1]) : fallback;
};
const count = option('count', 2);
const random = mulberry32(option('seed', 4));
const OPTION_COUNT = 6;

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const contentDir = join(root, 'content', 'maze-locate');
const outDir = join(contentDir, 'questions');
const map = JSON.parse(readFileSync(join(contentDir, 'map.json'), 'utf8'));
const grid = map.layout.map((line) => [...line].map((ch) => (ch === '#' ? 1 : 0)));

const parseCell = (cell) => ({ row: cell.charCodeAt(0) - 65, column: Number(cell.slice(1)) - 1 });

function writeQuestionImages(id, number, answer, options) {
  const { row, column } = parseCell(answer.cell);
  writeFileSync(join(outDir, `${id}-view.svg`), renderViewSvg(grid, row, column, answer.heading));
  writeFileSync(join(outDir, `${id}-options.svg`), renderMapSvg(grid, {
    title: `第 ${number} 題：畫面是從哪個位置、朝哪個方向看的？`,
    markers: options.map((o) => ({ ...o, ...parseCell(o.cell) })),
    footer: options.map((o) => `${o.label}．${o.cell} 朝${HEADING_LABEL[o.heading]}`)
  }));
}

mkdirSync(outDir, { recursive: true });

// --rerender: redraw the images of the existing questions.json (same answers
// and options) after a renderer change, then stop.
if (args.includes('--rerender')) {
  const bank = JSON.parse(readFileSync(join(outDir, 'questions.json'), 'utf8'));
  bank.questions.forEach((q, i) => {
    writeQuestionImages(q.id, i + 1, q.answer, q.options);
    console.log(`${q.id}: re-rendered ${q.answer.cell} facing ${q.answer.heading}`);
  });
  process.exit(0);
}

// Uniqueness is checked against every view on the map (full detail), then
// only views whose end wall is within VIEW_DEPTH cells may become answers.
const { unique, groups } = analyseViews(grid, { maxDepth: grid.length });
const withinRange = (entry) => entry.view.ahead <= VIEW_DEPTH;
const allViews = [...groups.values()].flat().filter(withinRange);
const openings = (view) => view.left.filter(Boolean).length + view.right.filter(Boolean).length;

// How different two views look; small = easy to confuse, a good distractor.
function difference(a, b) {
  let score = Math.abs(a.ahead - b.ahead) * 1.5;
  const length = Math.max(a.left.length, b.left.length);
  for (let i = 0; i < length; i += 1) {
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

function pickDistractors(answer, taken) {
  const ranked = allViews
    .filter((entry) => entry.cell !== answer.cell)
    .map((entry) => ({ entry, score: difference(answer.view, entry.view) + random() * 0.8 }))
    .sort((a, b) => a.score - b.score);
  const chosen = [];
  for (const { entry } of ranked) {
    const placed = [answer, ...chosen];
    // Keep markers apart so they never overlap on the option map.
    if (placed.some((other) => distance(other, entry) < 3)) continue;
    if (taken.has(entry.cell)) continue;
    chosen.push(entry);
    if (chosen.length === OPTION_COUNT - 1) break;
  }
  return chosen;
}

// Difficulty bands for the sample: question 1 short and clear, question 2 longer.
const bands = [
  { minAhead: 3, maxAhead: 5, minOpenings: 2 },
  { minAhead: 5, maxAhead: VIEW_DEPTH, minOpenings: 3 }
];

const usedCells = new Set();
const questions = [];
for (let index = 0; index < count; index += 1) {
  const band = bands[Math.min(index, bands.length - 1)];
  const pool = unique.filter(withinRange).filter((entry) => entry.view.ahead >= band.minAhead && entry.view.ahead <= band.maxAhead
    && openings(entry.view) >= band.minOpenings && !usedCells.has(entry.cell));
  const answer = pool[Math.floor(random() * pool.length)];
  usedCells.add(answer.cell);
  const options = shuffle([answer, ...pickDistractors(answer, usedCells)]).map((entry, i) => ({
    label: String(i + 1),
    cell: entry.cell,
    heading: entry.heading
  }));
  const id = `q${String(index + 1).padStart(2, '0')}`;
  const correct = options.find((o) => o.cell === answer.cell && o.heading === answer.heading).label;
  writeQuestionImages(id, index + 1, answer, options);
  questions.push({
    id,
    mapId: map.id,
    answer: { option: correct, cell: answer.cell, heading: answer.heading },
    view: { ahead: answer.view.ahead, left: answer.view.left, right: answer.view.right },
    options,
    files: { view: `${id}-view.svg`, options: `${id}-options.svg` }
  });
  console.log(`${id}: answer ${correct} = ${answer.cell} facing ${answer.heading}; options ${options.map((o) => `${o.label}:${o.cell}${o.heading[0].toUpperCase()}`).join(' ')}`);
}
writeFileSync(join(outDir, 'questions.json'), `${JSON.stringify({ mapId: map.id, questions }, null, 2)}\n`);
