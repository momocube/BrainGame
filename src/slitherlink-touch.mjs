import { horizontalEdge, slitherlinkEdgeAt, verticalEdge } from './slitherlink.mjs';

// A clear down never waits. Only an ambiguous down near a vertex may settle onto
// an adjacent edge; a contact must not turn into a brush or operate a tool on move.
const SETTLE_MS = 800;
const SPLIT_DOWN_MS = 180;
const VERTEX_RADIUS = 0.4;
const SETTLE_TRAVEL = 0.7;

// The 704 RawToPixel mapping sends the first/last chip centres to the face
// boundaries. Undo that stretch before comparing a side-wall sensor to artwork.
export function sideWallChipPosition(face, px, profile) {
  const f = profile?.faces[face];
  if (![1,3].includes(face) || !f || f.orientation !== 'vertical' ||
      !(f.rawMinX < f.rawMaxX && f.rawMinY < f.rawMaxY)) return px;
  return px.map((p,i) => {
    const [origin,n,cell] = i ? [f.originY,f.rowCount,16] : [f.originX,f.colCount,32];
    return origin + cell/2 + (p-origin)*(n-1)/n;
  });
}

// Round 2/3 use 4x4 and 5x5 boards while the legacy config keeps a 3x3
// boardColumns/boardRows fallback. Always pass the live question dimensions
// so artwork, hit testing and edge indices refer to the same grid.
export function slitherTargetAt(config, x, y, cols = config.boardColumns, rows = config.boardRows) {
  const tool = slitherToolAt(config,x,y);
  if (tool) return tool;
  const b = config.boardRect;
  const edge = slitherlinkEdgeAt(x, y, b, cols, rows);
  if (edge != null) return edge;
  const gx = (x-b.x)*cols/b.width, gy = (y-b.y)*rows/b.height;
  const vx = Math.round(gx), vy = Math.round(gy);
  if (vx >= 0 && vx <= cols && vy >= 0 && vy <= rows && Math.hypot(gx-vx, gy-vy) <= VERTEX_RADIUS) return 'vertex';
  return null;
}

export function slitherToolAt(config,x,y) {
  const inside = r => r && x >= r.x && y >= r.y && x < r.x+r.width && y < r.y+r.height;
  if (inside(config.modeRect)) return x < config.modeRect.x + config.modeRect.width/2 ? 'line' : 'cross';
  if (inside(config.clearRect)) return 'clear';
  const r=config.undoRect;
  if (r && ((x-r.x-r.width/2)/(r.width/2))**2 + ((y-r.y-r.height/2)/(r.height/2))**2 <= 1) return 'undo';
  return null;
}

const near = (a, b) => Math.hypot(a.gx-b.gx, a.gy-b.gy) <= SETTLE_TRAVEL;

export function slitherSample(config, layout, pos, cols = config.boardColumns, rows = config.boardRows) {
  const x = pos.u*layout.localDesignWidth, y = pos.v*layout.localDesignHeight;
  const b = config.boardRect;
  const gx = (x-b.x)*cols/b.width, gy = (y-b.y)*rows/b.height;
  let target = slitherTargetAt(config, x, y, cols, rows);
  // A tap on a visible dot rarely lands exactly on the mathematical tie. Give
  // the dot its own small square before committing a line. Mid-edge taps stay immediate.
  if ((target == null || target === 'vertex' || Number.isInteger(target)) &&
      Math.round(gx)>=0 && Math.round(gx)<=cols && Math.round(gy)>=0 && Math.round(gy)<=rows &&
      Math.max(Math.abs(gx-Math.round(gx)),Math.abs(gy-Math.round(gy))) <= .25) target = 'vertex';
  return { target, gx, gy };
}

export function beginSlitherPress(contact, sample, active, config, cols = config.boardColumns, rows = config.boardRows) {
  if (!Number.isInteger(sample.target) && sample.target !== 'vertex') return;
  let group = null, continuation = null;
  for (const other of active) {
    const p = other.slitherPress;
    if (!p || other.zoneId !== contact.zoneId || other.source !== contact.source ||
        other.phaseRevision !== contact.phaseRevision) continue;
    // The service may open a second ID instead of moving the first. Only use
    // this as a stroke when the original, still-live contact started at a dot.
    if (p.maySettle && !p.group.closed && contact.started>other.started) {
      const probe={...other,slitherPress:{...p}};
      const edge=settleSlitherMove(probe,sample,contact.started,config,cols,rows);
      if (edge!=null) { group=p.group; continuation=edge; break; }
    }
    // A second sensor can report its down one service frame later.
    if ((Number.isInteger(sample.target) && p.group.edge === sample.target) ||
        (contact.started-other.started <= SPLIT_DOWN_MS && near(p.origin,sample))) {
      group = p.group;
      break;
    }
  }
  contact.slitherPress = { origin: sample, group: group ?? { closed: false, edge: null },
    maySettle: sample.target === 'vertex' };
  return continuation;
}

export function settleSlitherMove(contact, sample, now, config, cols = config.boardColumns, rows = config.boardRows) {
  const p = contact.slitherPress;
  if (!p?.maySettle || p.group.closed) return null;
  const vx = Math.round(p.origin.gx), vy = Math.round(p.origin.gy);
  const dx = sample ? sample.gx-vx : Infinity, dy = sample ? sample.gy-vy : Infinity;
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (now-contact.started > SETTLE_MS || !sample || Math.max(ax,ay)>1.26 || Math.min(ax,ay)>.48 ||
      (typeof sample.target === 'string' && sample.target !== 'vertex')) {
    p.maySettle = false;
    return null;
  }
  // Use direction from the original dot. A slow or coarse sensor may skip
  // the middle and report the next dot; intervening small jitter can be ignored.
  const horizontal = ax > ay;
  const major = horizontal ? dx : dy, minor = horizontal ? ay : ax;
  const start = horizontal ? p.origin.gx-vx : p.origin.gy-vy;
  if (Math.abs(major)<=.25 || minor>.33 || Math.abs(major)-minor<.12 ||
      (major-start)*Math.sign(major)<.18) return null;
  const c=vx-(horizontal && dx<0 ? 1 : 0), r=vy-(!horizontal && dy<0 ? 1 : 0);
  if (c<0 || r<0 || c >= cols+(horizontal?0:1) || r >= rows+(horizontal?1:0)) return null;
  p.maySettle = false;
  return horizontal ? horizontalEdge(r,c,cols) : verticalEdge(r,c,cols,rows);
}

// Resolve all reports for one player together. Keep unresolved contacts from a
// single frame linked until release, including when only one later reports a move.
export function resolveSlitherBatch(touches, active) {
  const board = touches.filter(t => t.slitherPress);
  if (!board.length) {
    // One palm may activate several sensors inside the same fixed mode button.
    const mode=touches[0]?.edge;
    if ((mode==='line' || mode==='cross') && touches.every(t=>t.edge===mode)) return touches[0];
    return undefined;
  }
  const groups = new Set(board.map(t => t.slitherPress.group));
  const edges = new Set(board.map(t => t.edge).filter(Number.isInteger));
  const wasClosed = [...groups].some(g => g.closed);
  const mixed = board.length !== touches.length;
  if (!wasClosed && !mixed && !edges.size) {
    if (groups.size > 1) {
      const shared = board[0].slitherPress.group;
      for (const c of active) if (groups.has(c.slitherPress?.group)) c.slitherPress.group = shared;
    }
    return null;
  }
  const choice = !wasClosed && !mixed && edges.size === 1 ? [...edges][0] : null;
  for (const g of groups) { if (!g.closed) g.edge = choice; g.closed = true; }
  return choice == null ? null : board.find(t => t.edge === choice);
}
