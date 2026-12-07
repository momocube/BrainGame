import { guideRuns } from './voxel-guides.mjs';

export function createIsometricSvg(cells, options = {}, createNode = name => document.createElementNS("http://www.w3.org/2000/svg", name)) {
  const svg = createNode('svg');
  const width = options.viewWidth ?? 320, height = options.viewHeight ?? 300, margin = options.margin ?? 18;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  if (options.className) svg.setAttribute('class', options.className);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', options.label ?? '立體方塊模型');

  const azimuth = (options.azimuthDegrees ?? 45) * Math.PI / 180;
  const elevation = (options.elevationDegrees ?? 35) * Math.PI / 180;
  const camera = [Math.cos(elevation) * Math.cos(azimuth), Math.cos(elevation) * Math.sin(azimuth), Math.sin(elevation)];
  const right = [-Math.sin(azimuth), Math.cos(azimuth), 0];
  const up = [-Math.sin(elevation) * Math.cos(azimuth), -Math.sin(elevation) * Math.sin(azimuth), Math.cos(elevation)];
  const project = ([x, y, z]) => [x * right[0] + y * right[1], -(x * up[0] + y * up[1] + z * up[2])];
  const occupied = new Set(cells.map((cell) => cell.join(',')));
  const ghost = options.wireframeVoxels ?? [];
  const faces = [];
  const palette = options.palette ?? { top: '#79ddd0', sideX: '#31869b', sideY: '#24677f', edge: '#153249' };
  const has = (x, y, z) => occupied.has(`${x},${y},${z}`);
  const addFace = (corners, center, fill) => faces.push({
    points: corners.map(project), depth: center.reduce((sum,v,k)=>sum+v*Math.sign(camera[k]),0), fill
  });

  const defaultPalette=palette;
  for (const [x, y, z] of cells) {
    const palette=options.highlight?.has([x,y,z].join(","))?{top:"#ffe4a0",sideX:"#efad46",sideY:"#cf822d"}:defaultPalette;
    if (camera[2] >= 0 && !has(x, y, z + 1)) addFace(
      [[x,y,z+1],[x+1,y,z+1],[x+1,y+1,z+1],[x,y+1,z+1]], [x+.5,y+.5,z+1], palette.top
    );
    if (camera[2] < 0 && !has(x, y, z - 1)) addFace(
      [[x,y+1,z],[x+1,y+1,z],[x+1,y,z],[x,y,z]], [x+.5,y+.5,z], palette.top
    );
    if (camera[0] >= 0 && !has(x + 1, y, z)) addFace(
      [[x+1,y,z],[x+1,y+1,z],[x+1,y+1,z+1],[x+1,y,z+1]], [x+1,y+.5,z+.5], palette.sideX
    );
    if (camera[0] < 0 && !has(x - 1, y, z)) addFace(
      [[x,y+1,z],[x,y,z],[x,y,z+1],[x,y+1,z+1]], [x,y+.5,z+.5], palette.sideX
    );
    if (camera[1] >= 0 && !has(x, y + 1, z)) addFace(
      [[x,y+1,z],[x+1,y+1,z],[x+1,y+1,z+1],[x,y+1,z+1]], [x+.5,y+1,z+.5], palette.sideY
    );
    if (camera[1] < 0 && !has(x, y - 1, z)) addFace(
      [[x+1,y,z],[x,y,z],[x,y,z+1],[x+1,y,z+1]], [x+.5,y,z+.5], palette.sideY
    );
  }

  const bounds = options.bounds ?? (cells.length ? [
    Math.max(...cells.map(([x]) => x)) + 1,
    Math.max(...cells.map(([, y]) => y)) + 1,
    Math.max(...cells.map(([, , z]) => z)) + 1
  ] : [1, 1, 1]);
  const allCells = [...cells, ...ghost];
  const cornersOf = ([x, y, z]) => [[x,y,z],[x+1,y,z],[x,y+1,z],[x+1,y+1,z],
    [x,y,z+1],[x+1,y,z+1],[x,y+1,z+1],[x+1,y+1,z+1]];
  const points = allCells.flatMap(cornersOf);
  if (options.outlineBounds) points.push(
    [0,0,0],[bounds[0],0,0],[0,bounds[1],0],[bounds[0],bounds[1],0],
    [0,0,bounds[2]],[bounds[0],0,bounds[2]],[0,bounds[1],bounds[2]],[bounds[0],bounds[1],bounds[2]]
  );
  const projected = points.map(project);
  if (!projected.length) return svg;
  const minX = Math.min(...projected.map((point) => point[0]));
  const maxX = Math.max(...projected.map((point) => point[0]));
  const minY = Math.min(...projected.map((point) => point[1]));
  const maxY = Math.max(...projected.map((point) => point[1]));
  const scale = Math.min((width - margin * 2) / (maxX - minX || 1), (height - margin * 2) / (maxY - minY || 1));
  const offsetX = (width - (maxX - minX) * scale) / 2;
  const offsetY = (height - (maxY - minY) * scale) / 2;
  const place = (point) => {
    const [x, y] = project(point);
    return [offsetX + (x - minX) * scale, offsetY + (y - minY) * scale];
  };
  faces.sort((a, b) => a.depth - b.depth);
  for (const face of faces) {
    const polygon = createNode('polygon');
    polygon.setAttribute('points', face.points.map(([x, y]) => `${offsetX + (x - minX) * scale},${offsetY + (y - minY) * scale}`).join(' '));
    polygon.setAttribute('fill', face.fill); polygon.setAttribute('stroke', palette.edge); polygon.setAttribute('stroke-width', options.edgeWidth ?? '0.135');
    svg.append(polygon);
  }

  const edges = [[0,1],[0,2],[1,3],[2,3],[4,5],[4,6],[5,7],[6,7],[0,4],[1,5],[2,6],[3,7]];
  const drawEdges = (corners, stroke, widthValue, opacity = '1') => {
    for (const [a, b] of edges) {
      const onFacingSide = camera.some((direction, axis) => {
        const near = corners[direction > 0 ? 7 : 0][axis];
        return Math.abs(direction) > 1e-8 && corners[a][axis] === near && corners[b][axis] === near;
      });
      if (!onFacingSide) continue;
      const point=t=>corners[a].map((v,k)=>v+t*(corners[b][k]-v));
      for(const [start,end,hidden] of guideRuns(corners[a],corners[b],camera,cells)){
        if (hidden) continue;
        const line = createNode('line');
        const [x1, y1] = place(point(start)), [x2, y2] = place(point(end));
        line.setAttribute('x1', x1); line.setAttribute('y1', y1); line.setAttribute('x2', x2); line.setAttribute('y2', y2);
        line.setAttribute('stroke', stroke); line.setAttribute('stroke-width', widthValue);
        line.setAttribute('opacity', opacity);
        svg.append(line);
      }
    }
  };
  for (const cell of ghost) drawEdges(cornersOf(cell), '#ffcf32', '3.5');
  if (options.outlineBounds) {
    drawEdges([[0,0,0],[bounds[0],0,0],[0,bounds[1],0],[bounds[0],bounds[1],0],
      [0,0,bounds[2]],[bounds[0],0,bounds[2]],[0,bounds[1],bounds[2]],[bounds[0],bounds[1],bounds[2]]], '#ffffff', '1.5', '0.9');
  }
  return svg;
}
