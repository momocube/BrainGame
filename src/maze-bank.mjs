// Question bank for the map_view game's maze_locate mode (迷宮定位).
// Built offline by scripts/maze-locate/make-questions.mjs and verified by
// scripts/maze-locate/check-bank.mjs; the game only reads it.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describeView } from '../public/maze-locate/maze-map.mjs';

const BANK_FILE = fileURLToPath(new URL('../config/maze-locate.v1.json', import.meta.url));
export const MAZE_DIFFICULTIES = ['easy', 'medium', 'hard'];

let cached = null;

/** The bank with a parsed grid (1 = wall) and questions indexed by id. */
export function loadMazeBank() {
  if (cached) return cached;
  const raw = JSON.parse(fs.readFileSync(BANK_FILE, 'utf8'));
  const grid = raw.layout.map((line) => [...line].map((ch) => (ch === '#' ? 1 : 0)));
  cached = Object.freeze({
    ...raw,
    grid,
    byId: new Map(raw.questions.map((question) => [question.id, question])),
    byDifficulty: Object.fromEntries(MAZE_DIFFICULTIES.map((level) => [level, raw.questions.filter((q) => q.difficulty === level)]))
  });
  return cached;
}

export function parseMazeCell(cell) {
  return { row: cell.charCodeAt(0) - 65, column: Number(cell.slice(1)) - 1 };
}

/** What the player can read on screen: distance to the end wall and side openings from depth 1. */
export function visibleMazePicture(grid, cell, heading) {
  const { row, column } = parseMazeCell(cell);
  const view = describeView(grid, row, column, heading, grid.length);
  const bits = (list) => list.slice(1).map((open) => (open ? '1' : '0')).join('');
  return `${view.ahead}|${bits(view.left)}|${bits(view.right)}`;
}
