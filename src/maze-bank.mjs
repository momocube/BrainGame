// Question bank for the map_view game's maze_locate mode (迷宮定位).
// New games use the 2026-12-14 review bank. The earlier six-choice
// book shares one map and is kept for saved sessions.
import fs from '../online/banks.mjs';
const fileURLToPath = url => url;
import { describeView } from '../public/maze-locate/maze-map.mjs';

const BANK_FILE = fileURLToPath(new URL('../config/maze-locate.fixed.v1.json', import.meta.url));
const LEGACY_BANK_FILE = fileURLToPath(new URL('../config/maze-locate.v1.json', import.meta.url));
export const MAZE_DIFFICULTIES = ['easy', 'medium', 'hard'];

const cached = new Map();
const files = new Map([['fixed-v1', BANK_FILE], ['legacy-v1', LEGACY_BANK_FILE]]);

export function loadMazeBank(version = 'fixed-v1') {
  if (cached.has(version)) return cached.get(version);
  if (!files.has(version)) throw new Error('未知的迷宮題庫：' + version);
  const raw = JSON.parse(fs.readFileSync(files.get(version), 'utf8'));
  const bank = {
    ...raw,
    byId: new Map(raw.questions.map(q => [q.id, q])),
    byDifficulty: Object.fromEntries(MAZE_DIFFICULTIES.map(level => [level, raw.questions.filter(q => q.difficulty === level)]))
  };
  if (version === 'legacy-v1') bank.grid = raw.layout.map(line => [...line].map(ch => ch === '#' ? 1 : 0));
  cached.set(version, Object.freeze(bank));
  return bank;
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

// Sample the wall distances visible across the middle of the actual camera.
// Ignore hairline slivers and sub-tile depth differences as unique clues.
export function readableMazeProfile(grid, row, column, heading) {
  const [dr,dc]=({north:[-1,0],east:[0,1],south:[1,0],west:[0,-1]})[heading];
  const depths=[];
  for(let x=50;x<1000;x+=50){
    const slope=(x-500)/320, lateralStep=Math.sign(slope);
    let side=0,front=0, sideZ=slope===0?Infinity:0.5/Math.abs(slope), frontZ=0.5;
    for(let i=0;i<=grid.length*3;i++){
      let depth;
      if(sideZ<frontZ){depth=sideZ;side+=lateralStep;sideZ+=1/Math.abs(slope);}
      else{depth=frontZ;front++;frontZ+=0.55;}
      if(grid[row+dr*front+dc*side]?.[column+dc*front-dr*side]!==0){depths.push(Math.round(depth*2));break;}
    }
  }
  return depths.join(',');
}
