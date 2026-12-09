import fs from '../online/banks.mjs';
const cache=new Map();
export function pickSpatialImageQuestion(gameId,band,randomInt){
  if(!['cube_count','solid_puzzle'].includes(gameId))throw Error('未知的立體圖庫');
  if(!cache.has(gameId)){
    const data=JSON.parse(fs.readFileSync(new URL('../config/spatial-bank/'+gameId+'.v1.json',import.meta.url),'utf8'));
    if(data.bankVersion!==1||data.gameId!==gameId||data.questions.length!==100)throw Error('立體圖庫版本或題數不符');
    cache.set(gameId,data.questions);
  }
  const puzzle=gameId==='solid_puzzle';
  const pool=cache.get(gameId).filter(q=>puzzle
    ?q.target.join()===band.targetDimensions.join()&&q.volume>=band.missingCubesMin&&q.volume<=band.missingCubesMax
    :q.cols===band.baseColumns&&q.rows===band.baseRows&&q.heights.every(h=>h>=band.heightMin&&h<=band.heightMax));
  if(!pool.length)throw Error('難度設定在固定圖庫內沒有對應題目');
  const q=structuredClone(pool[randomInt(pool.length)]);
  q.imageSet='v1';q.bankId=q.id;
  if(puzzle)q.choices=q.choices.map(c=>({...c,correct:c.id===q.correctId}));
  else q.size=q.cols;
  return q;
}

/** Select one authored set at the start of play, then advance within that set. */
export function pickReviewedSpatialQuestion(gameId, round, randomInt, {spatialSet, recentSets=[]}={}) {
  if (!['cube_count','solid_puzzle'].includes(gameId)) throw Error('未知的立體圖庫');
  const key = gameId+'.v2';
  if (!cache.has(key)) {
    const data=JSON.parse(fs.readFileSync(new URL('../config/spatial-bank/'+key+'.json',import.meta.url),'utf8'));
    const puzzle=gameId==='solid_puzzle', sets=new Map(), ids=new Set();
    for (const q of data.questions) {
      const id=puzzle?q.reviewId:q.id;
      const expected=(puzzle?'SP-':'CC-')+String((q.set-1)*10+q.round).padStart(3,'0');
      if (![q.set,q.round].every(n=>Number.isInteger(n)&&n>=1&&n<=10) || id!==expected || ids.has(id))
        throw Error('立體題庫組別、輪次或題號錯誤：'+id);
      ids.add(id);
      if (!sets.has(q.set)) sets.set(q.set,new Map());
      sets.get(q.set).set(q.round,q);
    }
    if (data.gameId!==gameId || ids.size!==100) throw Error('立體題庫遊戲或題數不符');
    cache.set(key,sets);
  }
  const sets=cache.get(key);
  if (spatialSet==null) {
    const recent=new Set([...new Set(recentSets)].slice(0,9));
    const candidates=[...sets.keys()].filter(set=>!recent.has(set));
    spatialSet=candidates[randomInt(candidates.length)];
  }
  const source=sets.get(spatialSet)?.get(round);
  if (!source) throw Error('立體題庫無對應的組別與輪次');
  return {...structuredClone(source),bankId:source.reviewId??source.id,imageSet:'v2',progressionVersion:2};
}
