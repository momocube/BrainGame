/** Competition ranks (1, 2, 2, 4); derive the rank from the score displayed in the same row. */
export function rankScores(rows) {
  const sorted=rows.map(row=>({...row,score:Number(row.score)})).sort((a,b)=>b.score-a.score);
  sorted.forEach((row,i)=>{ row.rank = i && row.score===sorted[i-1].score ? sorted[i-1].rank : i+1; });
  return sorted;
}

export function settledStandings(state) {
  return rankScores((state.participantIds??[]).map(zoneId=>{
    const player=state.participants?.[zoneId];
    return {zoneId,score:Number(player?.totalHalfPoints??0)/2,roundsPlayed:Number(player?.roundsPlayed??0)};
  }));
}
