// SVG renderers for the 迷宮定位 game: the top-down map (optionally with
// numbered answer markers) and the first-person corridor view.
import { describeView, isFloorRelative, rowLabel } from './maze-map.mjs';

const FONT = 'font-family="Segoe UI, Microsoft JhengHei, sans-serif" font-weight="700"';
export const HEADING_LABEL = { north: '北', east: '東', south: '南', west: '西' };
const HEADING_ANGLE = { north: 0, east: 90, south: 180, west: 270 };

const point = ([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`;
const polygon = (points, fill, stroke = '#5b636d', width = 1.5) =>
  `<polygon points="${points.map(point).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"/>`;

/**
 * Top-down map. `markers` = [{ row, column, heading, label, highlight }] draws a numbered
 * disc on the cell with an arrow pointing in the heading.
 */
export function renderMapSvg(grid, { markers = [], title = '', footer = [] } = {}) {
  const n = grid.length;
  const cell = 32;
  const margin = 44;
  const frame = 10;
  const inner = n * cell;
  const width = inner + 2 * (margin + frame);
  const top = title ? 56 : 0;
  const footerHeight = footer.length ? 24 + Math.ceil(footer.length / 3) * 34 : 0;
  const height = width + top + footerHeight;
  const ox = margin + frame;
  const oy = top + margin + frame;
  const parts = [];
  parts.push(`<rect width="${width}" height="${height}" fill="#f3efe6"/>`);
  if (title) parts.push(`<text x="${width / 2}" y="38" ${FONT} font-size="24" fill="#2b2f36" text-anchor="middle">${title}</text>`);
  parts.push(`<rect x="${margin}" y="${top + margin}" width="${inner + 2 * frame}" height="${inner + 2 * frame}" fill="#2b2f36"/>`);
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (grid[r][c] === 0) parts.push(`<rect x="${ox + c * cell}" y="${oy + r * cell}" width="${cell}" height="${cell}" fill="#ffffff"/>`);
    }
  }
  for (let i = 0; i <= n; i += 1) {
    const px = ox + i * cell;
    const py = oy + i * cell;
    parts.push(`<line x1="${px}" y1="${oy}" x2="${px}" y2="${oy + inner}" stroke="#9aa3ad" stroke-width="0.6" stroke-opacity="0.55"/>`);
    parts.push(`<line x1="${ox}" y1="${py}" x2="${ox + inner}" y2="${py}" stroke="#9aa3ad" stroke-width="0.6" stroke-opacity="0.55"/>`);
  }
  const label = `${FONT} font-size="16" fill="#2b2f36" text-anchor="middle"`;
  for (let i = 0; i < n; i += 1) {
    const cx = ox + i * cell + cell / 2;
    const cy = oy + i * cell + cell / 2;
    parts.push(`<text x="${cx}" y="${top + margin - 14}" ${label}>${i + 1}</text>`);
    parts.push(`<text x="${cx}" y="${top + width - margin + 28}" ${label}>${i + 1}</text>`);
    parts.push(`<text x="${margin - 20}" y="${cy + 6}" ${label}>${rowLabel(i)}</text>`);
    parts.push(`<text x="${width - margin + 20}" y="${cy + 6}" ${label}>${rowLabel(i)}</text>`);
  }
  parts.push(`<text x="${width - 24}" y="${top + 26}" ${FONT} font-size="18" fill="#2b2f36" text-anchor="middle">N↑</text>`);

  for (const marker of markers) {
    // The correct option on the results screen is green; the rest stay orange.
    const colour = marker.highlight ? '#1a9e6e' : '#d9480f';
    const cx = ox + marker.column * cell + cell / 2;
    const cy = oy + marker.row * cell + cell / 2;
    // Arrow: a wedge sticking out of the disc toward the heading.
    parts.push(`<g transform="translate(${cx} ${cy}) rotate(${HEADING_ANGLE[marker.heading]})">`
      + `<polygon points="0,-27 -9,-10 9,-10" fill="${colour}" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/>`
      + '</g>');
    parts.push(`<circle cx="${cx}" cy="${cy}" r="13" fill="${colour}" stroke="#ffffff" stroke-width="2.5"/>`);
    parts.push(`<text x="${cx}" y="${cy + 6}" ${FONT} font-size="17" fill="#ffffff" text-anchor="middle">${marker.label}</text>`);
  }

  footer.forEach((text, index) => {
    const column = index % 3;
    const line = Math.floor(index / 3);
    const x = margin + column * ((width - 2 * margin) / 3);
    const y = top + width + 22 + line * 34;
    parts.push(`<text x="${x}" y="${y}" ${FONT} font-size="20" fill="#2b2f36">${text}</text>`);
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="迷宮定位俯視地圖">${parts.join('')}</svg>\n`;
}


/**
 * Questions only use views whose end wall is at most this many cells ahead:
 * further away, side openings shrink to a few pixels and cannot be read.
 */
export const VIEW_DEPTH = 6;

/** Visible wall spans, split at projected corners and resolved by nearest depth.
 * Resolve side-passage occlusion before painting the ceiling/wall boundary,
 * including corners beyond the main corridor's direct line of sight.
 */
export function mazeWallSpans(grid, row, column, heading) {
  const faces = [];
  const farEdge = (depth) => 0.5 + depth * 0.55;
  const add = (x1, z1, x2, z2, facing, depth) => {
    const a = 500 + x1 / z1 * 320, b = 500 + x2 / z2 * 320;
    const left = Math.max(0, Math.min(a, b)), right = Math.min(1000, Math.max(a, b));
    if (right - left > 1e-7) faces.push({ x1, z1, x2, z2, left, right, facing, depth });
  };
  for (let depth = 0; depth < grid.length; depth++) {
    const z1 = Math.max(0.001, farEdge(depth - 1)), z2 = farEdge(depth);
    for (let lateral = -grid.length; lateral <= grid.length; lateral++) {
      if (!isFloorRelative(grid, row, column, heading, depth, lateral)) continue;
      if (!isFloorRelative(grid, row, column, heading, depth + 1, lateral)) {
        add(lateral - 0.5, z2, lateral + 0.5, z2, 0.84, depth + 1 + Math.abs(lateral));
      }
      for (const sign of [-1, 1]) {
        const x = lateral + sign * 0.5;
        if (x * sign > 0 && !isFloorRelative(grid, row, column, heading, depth, lateral + sign)) {
          add(x, z1, x, z2, 1, depth + Math.abs(lateral));
        }
      }
    }
  }
  const edges = [...new Set([0, 1000, ...faces.flatMap((face) => [face.left, face.right])])].sort((a, b) => a - b);
  const distance = (face, screenX) => face.z1 === face.z2 ? face.z1 : face.x1 * 320 / (screenX - 500);
  const spans = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const left = edges[i], right = edges[i + 1];
    if (right - left < 1e-7) continue;
    const mid = (left + right) / 2;
    let nearest = null, z = Infinity;
    for (const face of faces) {
      if (mid < face.left || mid > face.right) continue;
      const candidate = distance(face, mid);
      if (candidate > 0 && candidate < z) { nearest = face; z = candidate; }
    }
    if (!nearest) continue;
    const previous = spans.at(-1);
    if (previous?.face === nearest) previous.right = right;
    else spans.push({ left, right, face: nearest });
  }
  return spans.map(({ left, right, face }) => ({
    left, right, zLeft: distance(face, left), zRight: distance(face, right),
    facing: face.facing, depth: face.depth
  }));
}

/**
 * First-person corridor view from (row, column) facing `heading`.
 * Colours follow the map: walls are dark, floor (walkable space) is light.
 * A side passage is a gap in the dark wall where the light floor carries on
 * sideways until the passage's own dark wall. The whole corridor is drawn up
 * to its end wall; callers keep that wall within VIEW_DEPTH cells.
 */
export function renderViewSvg(grid, row, column, heading) {
  const W = 1000;
  const H = 600;
  const f = 320;
  const zNear = 0.5 * f / (W / 2);
  const project = (x, y, z) => [W / 2 + (x / z) * f, H / 2 + (y / z) * f];
  const view = describeView(grid, row, column, heading, grid.length);
  // Cells are drawn shorter than they are wide so far cells stay large
  // enough to count; the player's own cell starts at the near plane.
  const cellLength = 0.55;
  const farEdge = (depth) => 0.5 + depth * cellLength;

  const CEILING = '#dce4eb';
  const FLOOR = '#e2e5e8';
  const SEAM = '#000000';
  const EDGE = '#000000';
  // Walls fade from deep grey up close to near black at the far end, so
  // distance reads from brightness as well as size. Near walls stay deep
  // grey (a lighter grey made the corridor look wider than it is).
  const NEAR_WALL = [92, 100, 110];
  const FAR_WALL = [26, 28, 32];
  const FAR_DEPTH = VIEW_DEPTH + 1;
  const wall = (facing, depth) => {
    const t = Math.min(depth / FAR_DEPTH, 1) ** 0.8;
    return `rgb(${NEAR_WALL.map((near, i) => Math.round((near + (FAR_WALL[i] - near) * t) * facing)).join(',')})`;
  };

  const quad = (points, fill, stroke, width = 1.5) => polygon(points.map(([x, y, z]) => project(x, y, z)), fill, stroke, width);
  const flat = (y, x1, x2, z1, z2, fill, stroke) => quad([[x1, y, z1], [x2, y, z1], [x2, y, z2], [x1, y, z2]], fill, stroke, 3.6);

  // Continuous ceiling/floor backgrounds stay behind the nearest visible walls.
  const flats = [];

  for (let depth = view.visible; depth >= 0; depth -= 1) {
    const z1 = depth === 0 ? zNear : farEdge(depth - 1);
    const z2 = farEdge(depth);
    flats.push(flat(-0.5, -0.5, 0.5, z1, z2, CEILING, SEAM));
    flats.push(flat(0.5, -0.5, 0.5, z1, z2, FLOOR, SEAM));
    for (const [sideName, sign] of [['left', -1], ['right', 1]]) {
      if (!view[sideName][depth]) continue;
      // Side passage: follow it sideways (up to 3 cells) to its far wall.
      let reach = 1;
      while (reach < 3 && isFloorRelative(grid, row, column, heading, depth, sign * (reach + 1))) reach += 1;
      for (let lateral = reach; lateral >= 1; lateral -= 1) {
        const inner = sign * (lateral - 0.5);
        const outer = sign * (lateral + 0.5);
        flats.push(flat(-0.5, inner, outer, z1, z2, CEILING, SEAM));
        flats.push(flat(0.5, inner, outer, z1, z2, FLOOR, SEAM));
      }
    }
  }
  const walls = mazeWallSpans(grid, row, column, heading).map(({ left, right, zLeft, zRight, facing, depth }) =>
    polygon([[left, 300 - 160 / zLeft], [right, 300 - 160 / zRight],
      [right, 300 + 160 / zRight], [left, 300 + 160 / zLeft]], wall(facing, depth), EDGE, 3));
  const parts = [
    `<rect width="${W}" height="${H / 2}" fill="${CEILING}"/>`,
    `<rect y="${H / 2}" width="${W}" height="${H / 2}" fill="${FLOOR}"/>`,
    ...flats,
    ...walls
  ];
  // The outer SVG can be letterboxed inside a wide/rotated question panel.
  // Its viewport clip includes those margins: projected off-screen polygons
  // would leak into them as detached ceiling/floor triangles. Clip in the
  // scene's own coordinates with a nested viewport (no shared DOM clip IDs).
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="第一人稱走廊畫面"><svg x="0" y="0" width="${W}" height="${H}" overflow="hidden">${parts.join('')}</svg></svg>\n`;
}
