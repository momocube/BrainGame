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

  const CEILING = '#eef0f2';
  const FLOOR = '#e2e5e8';
  const SEAM = '#a9b0b8';
  const EDGE = '#1c2026';
  // Walls fade from deep grey up close to near black at the far end, so
  // distance reads from brightness as well as size. Near walls stay deep
  // grey (a lighter grey made the corridor look wider than it is).
  const NEAR_WALL = [92, 100, 110];
  const FAR_WALL = [26, 28, 32];
  const FAR_DEPTH = VIEW_DEPTH + 1;
  const SIDE = 1;
  const FRONT = 0.84; // walls facing the player sit a step darker than side walls
  const wall = (facing, depth) => {
    const t = Math.min(depth / FAR_DEPTH, 1) ** 0.8;
    return `rgb(${NEAR_WALL.map((near, i) => Math.round((near + (FAR_WALL[i] - near) * t) * facing)).join(',')})`;
  };

  const quad = (points, fill, stroke, width = 1.5) => polygon(points.map(([x, y, z]) => project(x, y, z)), fill, stroke, width);
  const frontFace = (x1, x2, z, fill, stroke = EDGE) => quad([[x1, -0.5, z], [x2, -0.5, z], [x2, 0.5, z], [x1, 0.5, z]], fill, stroke);
  const sideFace = (x, z1, z2, fill, stroke = EDGE) => quad([[x, -0.5, z1], [x, -0.5, z2], [x, 0.5, z2], [x, 0.5, z1]], fill, stroke);
  const flat = (y, x1, x2, z1, z2, fill, stroke) => quad([[x1, y, z1], [x2, y, z1], [x2, y, z2], [x1, y, z2]], fill, stroke, 1.2);

  // Floors and ceilings never hide a wall, so they all go underneath first;
  // walls are then painted far to near. Drawing them interleaved let the
  // ceiling outline nibble the top edge of far walls (a visible step).
  const flats = [];
  const walls = [];
  const endZ = farEdge(view.visible);
  walls.push(frontFace(-0.5, 0.5, endZ, wall(FRONT, view.visible + 1)));

  for (let depth = view.visible; depth >= 0; depth -= 1) {
    const z1 = depth === 0 ? zNear : farEdge(depth - 1);
    const z2 = farEdge(depth);
    flats.push(flat(0.5, -0.5, 0.5, z1, z2, FLOOR, SEAM));
    for (const [sideName, sign] of [['left', -1], ['right', 1]]) {
      if (!view[sideName][depth]) {
        walls.push(sideFace(sign * 0.5, z1, z2, wall(SIDE, depth)));
        continue;
      }
      // Side passage: follow it sideways (up to 3 cells) to its far wall.
      let reach = 1;
      while (reach < 3 && isFloorRelative(grid, row, column, heading, depth, sign * (reach + 1))) reach += 1;
      for (let lateral = reach; lateral >= 1; lateral -= 1) {
        const inner = sign * (lateral - 0.5);
        const outer = sign * (lateral + 0.5);
        flats.push(flat(-0.5, inner, outer, z1, z2, CEILING, CEILING));
        flats.push(flat(0.5, inner, outer, z1, z2, FLOOR, SEAM));
        // The face of the cell just beyond this passage cell, facing the player.
        walls.push(isFloorRelative(grid, row, column, heading, depth + 1, sign * lateral)
          ? frontFace(inner, outer, z2, CEILING, CEILING)
          : frontFace(inner, outer, z2, wall(FRONT, depth + lateral)));
      }
      const end = sign * (reach + 0.5);
      walls.push(isFloorRelative(grid, row, column, heading, depth, sign * (reach + 1))
        ? sideFace(end, z1, z2, CEILING, CEILING)
        : sideFace(end, z1, z2, wall(SIDE, depth + reach)));
    }
  }
  const parts = [
    `<rect width="${W}" height="${H / 2}" fill="${CEILING}"/>`,
    `<rect y="${H / 2}" width="${W}" height="${H / 2}" fill="${FLOOR}"/>`,
    ...flats,
    ...walls
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="第一人稱走廊畫面">${parts.join('')}</svg>\n`;
}
