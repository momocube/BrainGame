// Independent check of the 迷宮定位 question bank. Re-walks the map from
// map.json with its own code (no shared view logic with the generator) and
// verifies every question: one correct option only, distinct scenes per corridor. Exits non-zero on any problem.
// Usage: node scripts/maze-locate/check-bank.mjs
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderViewSvg } from '../../public/maze-locate/render.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const contentDir = join(root, 'content', 'maze-locate');
const questionDir = join(contentDir, 'questions');
const map = JSON.parse(readFileSync(join(contentDir, 'map.json'), 'utf8'));
const bank = JSON.parse(readFileSync(join(questionDir, 'questions.json'), 'utf8'));
const rows = map.layout;
const size = rows.length;

const floor = (r, c) => r >= 0 && c >= 0 && r < size && c < size && rows[r][c] === '.';
// heading -> [forward dr, dc], right-hand [dr, dc]
const DIRS = { north: [[-1, 0], [0, 1]], east: [[0, 1], [1, 0]], south: [[1, 0], [0, -1]], west: [[0, -1], [-1, 0]] };
const parse = (cell) => [cell.charCodeAt(0) - 65, Number(cell.slice(1)) - 1];

// What the player can read: cells to the end wall, and side openings at
// depth 1..ahead (the opening beside the player's own cell is off-screen).
function seen(r, c, heading) {
  const [[fr, fc], [rr, rc]] = DIRS[heading];
  let ahead = 0;
  while (floor(r + fr * (ahead + 1), c + fc * (ahead + 1))) ahead += 1;
  let text = `${ahead}:`;
  for (let d = 1; d <= ahead; d += 1) {
    const cr = r + fr * d;
    const cc = c + fc * d;
    text += `${floor(cr - rr, cc - rc) ? 'L' : '-'}${floor(cr + rr, cc + rc) ? 'R' : '-'}`;
  }
  return { ahead, text };
}

const everyView = [];
for (let r = 0; r < size; r += 1) {
  for (let c = 0; c < size; c += 1) {
    if (!floor(r, c)) continue;
    for (const heading of Object.keys(DIRS)) everyView.push({ r, c, heading, ...seen(r, c, heading) });
  }
}

const problems = [];
const fail = (id, message) => problems.push(`${id}: ${message}`);
const answerSlots = new Map();
const answerKeys = new Set();
const corridorOwner = new Map();

for (const [index, q] of bank.questions.entries()) {
  const { id } = q;
  const [ar, ac] = parse(q.answer.cell);
  if (!floor(ar, ac)) { fail(id, `answer ${q.answer.cell} is not floor`); continue; }
  if (!DIRS[q.answer.heading]) { fail(id, `bad heading ${q.answer.heading}`); continue; }
  const key = `${q.answer.cell}-${q.answer.heading}`;
  if (answerKeys.has(key)) fail(id, `duplicate question ${key}`);
  answerKeys.add(key);
  // Same corridor + same heading is only allowed when the player sees a
  // different scene: the cells between the two standing spots must contain a
  // side opening, otherwise one picture is the other pushed further away.
  {
    const [[fr, fc], [rr, rc]] = DIRS[q.answer.heading];
    let ahead = 0;
    while (floor(ar + fr * (ahead + 1), ac + fc * (ahead + 1))) ahead += 1;
    const corridor = `${ar + fr * ahead},${ac + fc * ahead},${q.answer.heading}`;
    for (const other of corridorOwner.get(corridor) ?? []) {
      const [far, near] = other.ahead > ahead ? [other, { r: ar, c: ac, ahead }] : [{ r: ar, c: ac, ahead }, other];
      let newOpening = false;
      for (let d = 1; d <= far.ahead - near.ahead; d += 1) {
        const cr = far.r + fr * d;
        const cc = far.c + fc * d;
        if (floor(cr - rr, cc - rc) || floor(cr + rr, cc + rc)) newOpening = true;
      }
      if (!newOpening) fail(id, `same scene as ${other.id} (same corridor, nothing new in between)`);
    }
    if (!corridorOwner.has(corridor)) corridorOwner.set(corridor, []);
    corridorOwner.get(corridor).push({ id, r: ar, c: ac, ahead });
  }

  const view = seen(ar, ac, q.answer.heading);
  if (view.ahead < 2 || view.ahead > bank.viewDepth) fail(id, `end wall ${view.ahead} cells ahead (allowed 2..${bank.viewDepth})`);
  if (view.ahead !== q.view.ahead) fail(id, `stored ahead ${q.view.ahead} but map gives ${view.ahead}`);

  // The same picture elsewhere on the map is allowed, but at least one side
  // opening must be visible or the picture carries no clue.
  if (!/[LR]/.test(view.text)) fail(id, 'no visible side opening');

  if (q.options.length !== bank.optionCount) fail(id, `${q.options.length} options`);
  q.options.forEach((o, i) => { if (o.label !== String(i + 1)) fail(id, `option ${i} labelled ${o.label}`); });
  const correct = q.options.filter((o) => o.cell === q.answer.cell && o.heading === q.answer.heading);
  if (correct.length !== 1 || correct[0].label !== q.answer.option) fail(id, 'answer option missing, repeated or mislabelled');
  for (const o of q.options) {
    const [r, c] = parse(o.cell);
    if (!floor(r, c)) fail(id, `option ${o.label} ${o.cell} is not floor`);
    if (o !== correct[0] && seen(r, c, o.heading).text === view.text) fail(id, `option ${o.label} looks identical to the answer`);
  }
  for (let i = 0; i < q.options.length; i += 1) {
    for (let j = i + 1; j < q.options.length; j += 1) {
      const [r1, c1] = parse(q.options[i].cell);
      const [r2, c2] = parse(q.options[j].cell);
      if (Math.abs(r1 - r2) + Math.abs(c1 - c2) < 3) fail(id, `markers ${i + 1} and ${j + 1} closer than 3 cells`);
    }
  }

  for (const file of Object.values(q.files)) if (!existsSync(join(questionDir, file))) fail(id, `missing ${file}`);
  const grid = rows.map((line) => [...line].map((ch) => (ch === '#' ? 1 : 0)));
  if (existsSync(join(questionDir, q.files.view))
    && readFileSync(join(questionDir, q.files.view), 'utf8') !== renderViewSvg(grid, ar, ac, q.answer.heading)) {
    fail(id, 'view image does not match the answer position');
  }
  if (q.id !== `q${String(index + 1).padStart(Math.max(2, String(bank.questions.length).length), '0')}`) fail(id, 'ids out of order');
  answerSlots.set(q.answer.option, (answerSlots.get(q.answer.option) ?? 0) + 1);
}

// Shortest corridors only show three pictures; each may appear at most
// shortCorridorPerPicture times.
{
  const shortPictures = new Map();
  for (const q of bank.questions) {
    const [r, c] = parse(q.answer.cell);
    const v = seen(r, c, q.answer.heading);
    if (v.ahead === 2) shortPictures.set(v.text, (shortPictures.get(v.text) ?? 0) + 1);
  }
  for (const [picture, n] of shortPictures) {
    if (!(n <= bank.shortCorridorPerPicture)) problems.push(`2-cell picture ${picture} used ${n} times (limit ${bank.shortCorridorPerPicture})`);
  }
}
const slots = [...answerSlots.values()];
if (Math.max(...slots) - Math.min(...slots) > 1) problems.push(`answer positions unbalanced: ${JSON.stringify(Object.fromEntries(answerSlots))}`);

// The game reads config/maze-locate.v1.json; it must match this bank exactly.
{
  const runtimeFile = join(root, 'config', 'maze-locate.v1.json');
  if (!existsSync(runtimeFile)) problems.push('missing config/maze-locate.v1.json');
  else {
    const runtime = JSON.parse(readFileSync(runtimeFile, 'utf8'));
    const expected = bank.questions.map(({ id, difficulty, answer, options }) => ({ id, difficulty, answer, options }));
    if (runtime.mapId !== bank.mapId || JSON.stringify(runtime.layout) !== JSON.stringify(map.layout) ||
        runtime.viewDepth !== bank.viewDepth || JSON.stringify(runtime.questions) !== JSON.stringify(expected)) {
      problems.push('config/maze-locate.v1.json is out of date: run make-questions.mjs --rerender');
    }
  }
}

console.log(`checked ${bank.questions.length} questions against ${everyView.length} map views`);
console.log(`answer positions: ${JSON.stringify(Object.fromEntries([...answerSlots].sort()))}`);
if (problems.length) {
  console.log(`${problems.length} problem(s):\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('all checks passed');
