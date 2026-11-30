// Generate the top-down map for the 迷宮定位 game.
// Usage: node scripts/maze-locate/make-map.mjs [--size 23] [--tries 400] [--seed N]
// Writes content/maze-locate/map.json (layout + stats) and map.svg (printable map).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyseViews, carveMaze, mapStats, mulberry32, rowLabel } from '../../public/maze-locate/maze-map.mjs';
import { renderMapSvg } from '../../public/maze-locate/render.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? Number(args[index + 1]) : fallback;
};
const size = option('size', 23);
const tries = option('tries', 400);
const fixedSeed = option('seed', NaN);

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = join(root, 'content', 'maze-locate');

function score(grid) {
  const { candidates, unique } = analyseViews(grid);
  const stats = mapStats(grid);
  // Prefer maps where many views have exactly one answer, with a healthy
  // amount of dead ends (they make strong, recognisable clues).
  return { value: unique.length + stats.deadEnds * 0.5, candidates, unique: unique.length, stats };
}

let best = null;
const seeds = Number.isFinite(fixedSeed) ? [fixedSeed] : Array.from({ length: tries }, (_, i) => 7040 + i);
for (const seed of seeds) {
  const grid = carveMaze(size, mulberry32(seed));
  const result = score(grid);
  if (!best || result.value > best.result.value) best = { seed, grid, result };
}

const { seed, grid, result } = best;

mkdirSync(outDir, { recursive: true });
const map = {
  id: `maze-${size}-${seed}`,
  size,
  seed,
  rows: Array.from({ length: size }, (_, r) => rowLabel(r)),
  columns: Array.from({ length: size }, (_, c) => c + 1),
  legend: { floor: '.', wall: '#' },
  layout: grid.map((row) => row.map((v) => (v ? '#' : '.')).join('')),
  stats: { ...result.stats, viewCandidates: result.candidates, uniqueViews: result.unique }
};
writeFileSync(join(outDir, 'map.json'), `${JSON.stringify(map, null, 2)}\n`);
writeFileSync(join(outDir, 'map.svg'), renderMapSvg(grid));
console.log(JSON.stringify({ seed, ...map.stats }));
console.log(map.layout.join('\n'));
