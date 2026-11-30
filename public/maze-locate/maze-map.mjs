// Maze map for the 迷宮定位 (maze localisation) game.
// The map is a block grid: every cell is either floor (0) or wall (1).
// Rows are labelled A.., columns 1.., matching the coordinate style "E18".

export const HEADINGS = ['north', 'east', 'south', 'west'];
const STEP = {
  north: [-1, 0],
  east: [0, 1],
  south: [1, 0],
  west: [0, -1]
};
const LEFT_OF = { north: 'west', east: 'north', south: 'east', west: 'south' };
const RIGHT_OF = { north: 'east', east: 'south', south: 'west', west: 'north' };

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rowLabel(row) {
  return String.fromCharCode(65 + row);
}

export function cellLabel(row, column) {
  return `${rowLabel(row)}${column + 1}`;
}

/**
 * Carve a block maze of size x size (size must be odd).
 * Rooms sit on even indices, connectors on odd ones, so rows A and the last
 * row both contain floor and the outer frame is drawn outside the grid.
 * `branchBias` mixes depth-first (long corridors) with random-cell growth
 * (more branches and short dead ends).
 */
export function carveMaze(size, random, { branchBias = 0.35, braid = 0.15 } = {}) {
  if (size % 2 === 0) throw new Error('size must be odd');
  const grid = Array.from({ length: size }, () => Array(size).fill(1));
  const rooms = (size + 1) / 2;
  const visited = Array.from({ length: rooms }, () => Array(rooms).fill(false));
  const roomSteps = [[-1, 0], [0, 1], [1, 0], [0, -1]];

  const start = [Math.floor(random() * rooms), Math.floor(random() * rooms)];
  visited[start[0]][start[1]] = true;
  grid[start[0] * 2][start[1] * 2] = 0;
  const active = [start];

  while (active.length) {
    const index = random() < branchBias ? Math.floor(random() * active.length) : active.length - 1;
    const [r, c] = active[index];
    const options = roomSteps
      .map(([dr, dc]) => [r + dr, c + dc, dr, dc])
      .filter(([nr, nc]) => nr >= 0 && nc >= 0 && nr < rooms && nc < rooms && !visited[nr][nc]);
    if (!options.length) {
      active.splice(index, 1);
      continue;
    }
    const [nr, nc, dr, dc] = options[Math.floor(random() * options.length)];
    visited[nr][nc] = true;
    grid[r * 2 + dr][c * 2 + dc] = 0;
    grid[nr * 2][nc * 2] = 0;
    active.push([nr, nc]);
  }

  // Braid: open a wall at some dead ends to create loops.
  for (let r = 0; r < rooms; r += 1) {
    for (let c = 0; c < rooms; c += 1) {
      const gr = r * 2;
      const gc = c * 2;
      const inBounds = roomSteps.filter(([dr, dc]) => {
        const nr = r + dr;
        const nc = c + dc;
        return nr >= 0 && nc >= 0 && nr < rooms && nc < rooms;
      });
      const closed = inBounds.filter(([dr, dc]) => grid[gr + dr][gc + dc] === 1);
      const openCount = inBounds.length - closed.length;
      if (openCount === 1 && closed.length && random() < braid) {
        const [dr, dc] = closed[Math.floor(random() * closed.length)];
        grid[gr + dr][gc + dc] = 0;
      }
    }
  }
  return grid;
}

function isFloor(grid, r, c) {
  return r >= 0 && c >= 0 && r < grid.length && c < grid[0].length && grid[r][c] === 0;
}

/** Is the cell `forward` steps ahead and `lateral` steps to the right (negative = left) floor? */
export function isFloorRelative(grid, row, column, heading, forward, lateral) {
  const [dr, dc] = STEP[heading];
  const [rr, rc] = STEP[RIGHT_OF[heading]];
  return isFloor(grid, row + dr * forward + rr * lateral, column + dc * forward + rc * lateral);
}

/**
 * What a player standing on (row, column) facing `heading` can see:
 * how many floor cells are ahead, and at each depth whether the left/right
 * wall has an opening. Depth 0 is the player's own cell.
 */
export function describeView(grid, row, column, heading, maxDepth = 8) {
  const [dr, dc] = STEP[heading];
  const [lr, lc] = STEP[LEFT_OF[heading]];
  const [rr, rc] = STEP[RIGHT_OF[heading]];
  let ahead = 0;
  while (isFloor(grid, row + dr * (ahead + 1), column + dc * (ahead + 1))) ahead += 1;
  const visible = Math.min(ahead, maxDepth);
  const left = [];
  const right = [];
  for (let depth = 0; depth <= visible; depth += 1) {
    const r = row + dr * depth;
    const c = column + dc * depth;
    left.push(isFloor(grid, r + lr, c + lc));
    right.push(isFloor(grid, r + rr, c + rc));
  }
  return { ahead, visible, endVisible: ahead <= maxDepth, left, right };
}

export function viewSignature(view) {
  const bits = (list) => list.map((open) => (open ? '1' : '0')).join('');
  return `${view.endVisible ? view.ahead : `>${view.visible}`}|${bits(view.left)}|${bits(view.right)}`;
}

/** Count how many (cell, heading) views identify a single answer. */
export function analyseViews(grid, { maxDepth = 8, minAhead = 2 } = {}) {
  const groups = new Map();
  let candidates = 0;
  for (let r = 0; r < grid.length; r += 1) {
    for (let c = 0; c < grid[0].length; c += 1) {
      if (grid[r][c] !== 0) continue;
      for (const heading of HEADINGS) {
        const view = describeView(grid, r, c, heading, maxDepth);
        if (view.ahead < minAhead) continue;
        candidates += 1;
        const key = viewSignature(view);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ cell: cellLabel(r, c), heading, row: r, column: c, view });
      }
    }
  }
  const unique = [...groups.values()].filter((list) => list.length === 1).map(([entry]) => entry);
  return { candidates, unique, groups };
}

/**
 * Clues a player can actually read in the first-person view: the distance to
 * the end wall and the side openings from depth 1 onward. The opening beside
 * the player's own cell (depth 0) falls almost entirely outside the frame, so
 * it never counts as a clue.
 */
export function visibleSignature(view) {
  const bits = (list) => list.slice(1).map((open) => (open ? '1' : '0')).join('');
  return `${view.ahead}|${bits(view.left)}|${bits(view.right)}`;
}

/** Every (cell, heading) on the map with its full view (no depth cap). */
export function allViews(grid) {
  const views = [];
  for (let r = 0; r < grid.length; r += 1) {
    for (let c = 0; c < grid[0].length; c += 1) {
      if (grid[r][c] !== 0) continue;
      for (const heading of HEADINGS) {
        views.push({ cell: cellLabel(r, c), heading, row: r, column: c, view: describeView(grid, r, c, heading, grid.length) });
      }
    }
  }
  return views;
}

/**
 * The deepest side opening a player must inspect to tell this view apart
 * from every other view with the same corridor length. Higher = the deciding
 * clue is further away and smaller on screen = harder.
 */
export function decisiveDepth(entry, views) {
  let worst = 0;
  for (const other of views) {
    if (other === entry || other.view.ahead !== entry.view.ahead) continue;
    let depth = 1;
    while (depth <= entry.view.ahead
      && entry.view.left[depth] === other.view.left[depth]
      && entry.view.right[depth] === other.view.right[depth]) depth += 1;
    worst = Math.max(worst, depth);
  }
  return worst;
}

export function mapStats(grid) {
  let floor = 0;
  let deadEnds = 0;
  for (let r = 0; r < grid.length; r += 1) {
    for (let c = 0; c < grid[0].length; c += 1) {
      if (grid[r][c] !== 0) continue;
      floor += 1;
      const exits = HEADINGS.filter((h) => isFloor(grid, r + STEP[h][0], c + STEP[h][1])).length;
      if (exits === 1) deadEnds += 1;
    }
  }
  return { size: grid.length, floor, wall: grid.length * grid.length - floor, deadEnds };
}
