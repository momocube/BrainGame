import fs from 'node:fs';
const cache=new Map();
export function pickSpatialImageQuestion(gameId,band,randomInt,{round,puzzleSet,recentSets=[]}={}){
  if(!['cube_count','solid_puzzle'].includes(gameId))throw Error('未知的立體圖庫');
  if(!cache.has(gameId)){
    const data=JSON.parse(fs.readFileSync(new URL('../config/spatial-bank/'+gameId+'.v1.json',import.meta.url),'utf8'));
    if(data.bankVersion!==1||data.gameId!==gameId||data.questions.length!==100)throw Error('立體圖庫版本或題數不符');
    cache.set(gameId,data.questions);
  }
  const puzzle=gameId==='solid_puzzle';
  let pool=cache.get(gameId).filter(q=>puzzle
    ?q.round===round && (!puzzleSet || q.set===puzzleSet) && q.target.join()===band.targetDimensions.join()&&q.volume>=band.missingCubesMin&&q.volume<=band.missingCubesMax
    :q.cols===band.baseColumns&&q.rows===band.baseRows&&q.heights.every(h=>h>=band.heightMin&&h<=band.heightMax));
  if (puzzle && !puzzleSet) {
    const recent = [...new Set(recentSets)].slice(0,9);
    const fresh = pool.filter(q=>!recent.includes(q.set));
    if (fresh.length) pool=fresh;
  }
  if(!pool.length)throw Error('難度設定在固定圖庫內沒有對應題目');
  const q=structuredClone(pool[randomInt(pool.length)]);
  q.imageSet='v1';q.bankId=q.id;
  if(puzzle)q.choices=q.choices.map(c=>({...c,correct:c.id===q.correctId}));
  else q.size=q.cols;
  return q;
}
