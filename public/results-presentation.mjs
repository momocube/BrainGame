import {rankScores} from './standings.mjs';
/** One settled total per player; round awards never decide the current leader. */
export function cumulativeStandings(data) {
  const rows = stageStandings(data);
  const tied=rows.filter(row=>row.rank===1).length>1;
  return rows.map(({zoneId,score,rank})=>({zoneId,score,rank,leading:rank===1,
    label:rank===1 ? (tied?'並列領先':'目前領先') : '累積總分'}));
}

// The same settled score/rank pair feeds the orbit, fixed seats and final walls.
export function stageStandings(data) {
  const totals=new Map((data.finalRankings??[]).map(row=>[row.zoneId,row]));
  return rankScores((data.participantIds??[...totals.keys()]).map(zoneId=>{
    const row=totals.get(zoneId), player=data.participants?.[zoneId];
    return {zoneId,score:row?.score??data.playerViews?.[zoneId]?.score??(player?.totalHalfPoints??0)/2,
      roundsPlayed:row?.roundsPlayed??player?.roundsPlayed??0};
  }));
}

/** Physical left = 0°, top = 90°, bottom = 270°, right = 180° in the CAD scene. */
export function finalResultWalls(rankings, walls) {
  const sorted = [...rankings].sort((a, b) => a.rank - b.rank || Number(a.zoneId.slice(1)) - Number(b.zoneId.slice(1)));
  const champions=sorted.filter(r=>r.rank===1);
  const seconds=sorted.filter(r=>r.rank===2), thirds=sorted.filter(r=>r.rank===3);
  const alone=champions.length===1;
  // Shared gold keeps its rank even when four or more champions need the side walls.
  const wings=alone && seconds.length<=2 ? [...seconds,...(seconds.length===1 && thirds.length===1 ? thirds : [])] : [];
  const main=alone ? [wings[0],champions[0],wings[1]].filter(Boolean) : champions.slice(0,3);
  const remaining=sorted.filter(r=>!main.includes(r));
  const groups={left:main,top:remaining.filter((_,i)=>i%2===0),bottom:remaining.filter((_,i)=>i%2===1)};
  return walls.flatMap(wall=>{
    const name=({0:'left',90:'top',270:'bottom'})[wall.rotationDegrees],rows=groups[name];
    if(!rows?.length)return [];
    const sideways=wall.rotationDegrees%180!==0;
    const width=sideways?wall.rect.height:wall.rect.width,height=sideways?wall.rect.width:wall.rect.height;
    // With one runner-up, extend the champion's backdrop into the unused flank;
    // keep their name, trophy and score in the physical middle third.
    const extendChampion = name === 'left' && alone && rows.length === 2;
    return [{...wall, name, width, height, rows, columns: extendChampion ? 3 : rows.length, extendChampion}];
  });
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
