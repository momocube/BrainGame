/** One settled total per player; round awards never decide the current leader. */
export function cumulativeStandings(data) {
  const totals = new Map((data.finalRankings ?? []).map(row => [row.zoneId, row.score]));
  const ids = data.participantIds ?? [...totals.keys()];
  const rows = ids.map(zoneId => ({
    zoneId,
    score: totals.get(zoneId) ?? data.playerViews?.[zoneId]?.score ?? (data.participants?.[zoneId]?.totalHalfPoints ?? 0) / 2
  })).sort((a, b) => b.score - a.score);
  const highest = rows[0]?.score;
  const tied = rows.filter(row => row.score === highest).length > 1;
  return rows.map(row => ({ ...row, leading: row.score === highest,
    label: row.score === highest ? (tied ? '並列領先' : '目前領先') : '累積總分' }));
}

/** Physical left = 0°, top = 90°, bottom = 270°, right = 180° in the CAD scene. */
export function finalResultWalls(rankings, walls) {
  const sorted = [...rankings].sort((a, b) => a.rank - b.rank || a.zoneId.localeCompare(b.zoneId));
  const lastRank = Math.max(0, ...sorted.map(row => row.rank));
  const groups = { left: [], top: [], bottom: [], right: [] };
  let middleIndex = 0;
  for (const row of sorted) {
    if (row.rank <= 3) groups.left.push(row);
    else if (row.rank === lastRank) groups.right.push(row);
    else groups[middleIndex++ % 2 ? 'bottom' : 'top'].push(row);
  }
  const names = { 0: 'left', 90: 'top', 270: 'bottom', 180: 'right' };
  return walls.map(wall => {
    const name = names[wall.rotationDegrees];
    const rows = groups[name] ?? [];
    const width = wall.rotationDegrees % 180 ? wall.rect.height : wall.rect.width;
    const height = wall.rotationDegrees % 180 ? wall.rect.width : wall.rect.height;
    const columns = Math.max(1, Math.min(rows.length, Math.floor(width / 480)));
    const gridRows = Math.max(1, Math.ceil(rows.length / columns));
    return { ...wall, name, rows, width, height, columns, gridRows,
      cardScale: Math.min(width / columns / 640, height / gridRows / 640, 1) };
  }).filter(wall => wall.rows.length);
}

/** Vector artwork inherits the gold, silver, bronze or participation color. */
export function trophySvg() {
  return `<svg viewBox="0 0 200 180" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
    <ellipse cx="100" cy="166" rx="66" ry="9" fill="currentColor" opacity=".12"/>
    <path d="M57 31H27v22c0 31 19 48 43 48M143 31h30v22c0 31-19 48-43 48" fill="none" stroke="currentColor" stroke-width="12" stroke-linejoin="round"/>
    <path d="M55 19h90v39c0 34-19 56-45 56S55 92 55 58Z" fill="currentColor"/>
    <path d="M65 29h12v34c0 15 5 28 14 37-17-6-26-22-26-42Z" fill="#fff" opacity=".35"/>
    <path d="m100 39 6 13 15 2-11 10 3 15-13-7-13 7 3-15-11-10 15-2Z" fill="#293448" opacity=".72"/>
    <path d="M94 109h12v27l19 9H75l19-9Z" fill="currentColor"/>
    <rect x="65" y="145" width="70" height="16" rx="5" fill="currentColor"/>
    <path d="m32 113 5 8 9 2-6 7 1 9-9-4-8 4 1-9-6-7 9-2Zm136-7 4 7 8 1-6 6 2 8-8-4-7 4 1-8-5-6 8-1Z" fill="currentColor" opacity=".7"/>
  </svg>`;
}

export function finalConfettiParticles(count = 20) {
  return Array.from({ length: count }, (_, index) => ({
    left: (index * 37 + 11) % 100,
    drift: (index % 2 ? 1 : -1) * (20 + index % 5 * 13),
    duration: 5 + index % 5 * .6,
    delay: -(index * .73 % 7),
    rotation: (index % 2 ? 1 : -1) * (360 + index % 4 * 180),
    color: ['#ffdc67', '#70dcca', '#ff8fb4', '#8dcaff', '#f5f8ff'][index % 5]
  }));
}
