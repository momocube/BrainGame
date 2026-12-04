import assert from 'node:assert/strict';
import test from 'node:test';
import { compareStageStateFreshness, scoreboardColumnCount, stageStructureKey } from '../public/stage-rendering.mjs';
import { cumulativeStandings, finalResultWalls } from '../public/results-presentation.mjs';
import { RANDOM_SELECTION_MS, rouletteGameId } from '../public/random-selection.mjs';
import { sharedTutorialWalls } from '../public/tutorial-presentation.mjs';

test('final ranking walls center all champions and share one card size across both side walls', () => {
  const walls = [
    { rotationDegrees: 0, rect: { x: 640, y: 0, width: 2048, height: 640 } },
    { rotationDegrees: 90, rect: { x: 2688, y: 640, width: 640, height: 1408 } },
    { rotationDegrees: 270, rect: { x: 0, y: 640, width: 640, height: 1408 } },
    { rotationDegrees: 180, rect: { x: 1408, y: 2048, width: 1280, height: 640 } }
  ];
  for (let count = 1; count <= 8; count++) {
    const rows = Array.from({ length: count }, (_, i) => ({ zoneId: `P${count-i}`, rank: i+1 }));
    const result = finalResultWalls(rows, walls);
    assert.deepEqual(result.flatMap(w=>w.rows.map(r=>r.zoneId)).sort(), rows.map(r=>r.zoneId).sort());
    assert.deepEqual(result.find(w=>w.name==='left').rows.map(r=>r.rank), [2,1,3].filter(rank=>rank<=count));
    assert.equal(new Set(result.map(w=>w.cardScale)).size,1);
    assert.deepEqual(result.filter(w=>w.name!=='left').flatMap(w=>w.rows.map(r=>r.rank)).sort((a,b)=>a-b),rows.slice(3).map(r=>r.rank));
    for(const wall of result) {
      assert.ok(wall.cardScale*640 <= wall.width/wall.columns);
      assert.ok(wall.cardScale*640 <= wall.height/wall.gridRows);
    }
  }
  const thirdTie=finalResultWalls([1,2,3,3,5].map((rank,i)=>({rank,zoneId:'P'+(i+1)})),walls);
  assert.deepEqual(thirdTie.find(w=>w.name==='left').rows.map(r=>r.rank),[2,1]);
  assert.equal(thirdTie.filter(w=>w.name!=='left').flatMap(w=>w.rows).filter(r=>r.rank===3).length,2);
  // Enumerate every possible pattern of rank ties among 1–8 entrants.
  for(let n=1;n<=8;n++)for(let mask=0;mask<2**(n-1);mask++){
    let rank=1;
    const rows=Array.from({length:n},(_,i)=>({zoneId:'P'+(i+1),rank:rank=i && (mask & (1<<(i-1)))?i+1:rank}));
    const out=finalResultWalls(rows,walls),main=out[0];
    const ids=rs=>rs.map(r=>r.zoneId),gold=rows.filter(r=>r.rank===1),silver=rows.filter(r=>r.rank===2),bronze=rows.filter(r=>r.rank===3);
    const expected=gold.length>1?gold.slice(0,3):silver.length>2?gold:[silver[0],gold[0],silver[1]??(bronze.length===1?bronze[0]:null)].filter(Boolean);
    assert.deepEqual(ids(main.rows),ids(expected));
    assert.deepEqual(out.flatMap(w=>ids(w.rows)).sort(),ids(rows).sort());
    if(gold.length===1)assert.equal(main.offsets[main.rows.indexOf(gold[0])],0);
    for(const w of out){
      assert.equal(w.cardScale*640,336);
      w.offsets.forEach((x,i)=>{assert.ok(Math.abs(x)+168<=w.width/2);if(i)assert.ok(x-w.offsets[i-1]>=336);});
    }
  }
  const lastTie = finalResultWalls([{zoneId:'P1',rank:1},{zoneId:'P2',rank:2},{zoneId:'P3',rank:3},{zoneId:'P4',rank:4},{zoneId:'P5',rank:4}],walls);
  assert.equal(lastTie.filter(w=>w.name!=='left').flatMap(w=>w.rows).filter(r=>r.rank===4).length,2);
});

test('preview dimmers span complete wall margins without covering the entrance or overlapping', () => {
  const zones = [
    { rotationDegrees: 0, rect: { x: 704, y: 0, width: 1920, height: 640 } },
    { rotationDegrees: 90, rect: { x: 2688, y: 704, width: 640, height: 1280 } },
    { rotationDegrees: 270, rect: { x: 0, y: 704, width: 640, height: 1280 } },
    { rotationDegrees: 180, rect: { x: 1408, y: 2048, width: 1280, height: 640 } }
  ];
  const walls = sharedTutorialWalls(zones,{x:640,y:640,width:2048,height:1408});
  assert.deepEqual(walls[0].rect,{x:640,y:0,width:2048,height:640});
  assert.equal(walls[1].rect.y,640);assert.equal(walls[1].rect.height,1408);
  assert.equal(walls[3].rect.x,1408,'entrance and exit control remain unobscured');
  for(let i=0;i<walls.length;i++)for(let j=i+1;j<walls.length;j++){
    const a=walls[i].rect,b=walls[j].rect;
    assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);
  }
});

test('roulette visits every available game and settles on every possible server choice within three seconds', () => {
  assert.ok(RANDOM_SELECTION_MS <= 3000);
  for (const ids of [['only'], ['a', 'b', 'c'], ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']]) {
    for (const selected of ids) {
      const visited = new Set();
      for (let elapsed = 0; elapsed <= RANDOM_SELECTION_MS; elapsed += 10) visited.add(rouletteGameId(ids, selected, elapsed));
      assert.deepEqual([...visited].sort(), [...ids].sort());
      assert.equal(rouletteGameId(ids, selected, 2450), selected);
      assert.equal(rouletteGameId(ids, selected, RANDOM_SELECTION_MS), selected);
      assert.equal(rouletteGameId(ids, selected, 10000), selected);
    }
  }
  assert.equal(rouletteGameId([], 'missing', 0), null);
});

test('roulette ticks preserve menu nodes and completing the spin reveals confirmation', () => {
  const state = { phase: 'game_preview', selectedGame: 'a', randomSelection: { elapsedMs: 0, spinning: true } };
  const tick = structuredClone(state);
  tick.randomSelection.elapsedMs = 1200;
  assert.equal(stageStructureKey(state), stageStructureKey(tick));
  tick.randomSelection.spinning = false;
  assert.notEqual(stageStructureKey(state), stageStructureKey(tick));
});

test('round results compare settled cumulative totals rather than round points or round ranks', () => {
  const data = { participantIds: ['P1', 'P2', 'P3'],
    finalRankings: [{ zoneId: 'P1', score: 21.5 }, { zoneId: 'P2', score: 10 }, { zoneId: 'P3', score: 21.5 }],
    results: [{ rows: [{ zoneId: 'P2', score: 7, rank: 1 }, { zoneId: 'P1', score: 0, rank: null }] }] };
  const before = structuredClone(data);
  assert.deepEqual(cumulativeStandings(data), [
    { zoneId: 'P1', score: 21.5, leading: true, label: '並列領先' },
    { zoneId: 'P3', score: 21.5, leading: true, label: '並列領先' },
    { zoneId: 'P2', score: 10, leading: false, label: '累積總分' }
  ]);
  assert.deepEqual(data, before);
  data.finalRankings[0].score = 22;
  assert.equal(cumulativeStandings(data)[0].label, '目前領先');
  assert.equal(cumulativeStandings(data).filter(row => row.leading).length, 1);
  assert.deepEqual(cumulativeStandings({ participantIds: [] }), []);
});

test('round totals retain exact half points and handle all-zero, single-player and restored snapshots', () => {
  assert.deepEqual(cumulativeStandings({participantIds:['P1'],playerViews:{P1:{score:1000.5}}}),
    [{zoneId:'P1',score:1000.5,leading:true,label:'目前領先'}]);
  assert.ok(cumulativeStandings({participantIds:['P1','P2']}).every(row=>row.label==='並列領先'&&row.score===0));
  assert.equal(cumulativeStandings({participantIds:['P1'],participants:{P1:{totalHalfPoints:17}}})[0].score,8.5);
});

test('stage structure key ignores timer-only updates but detects player and question changes', () => {
  const initial = {
    phase: 'playing', sessionElapsedMs: 1_000, updatedAt: 'first',
    currentRound: { gameId: 'zero_sum_grid', elapsedMs: 1_000, countdownMs: null, question: { cells: [1, -1] } },
    playerViews: { P1: { entry: '', score: 0, lockRemainingMs: 0 } }
  };
  const timerUpdate = structuredClone(initial);
  timerUpdate.sessionElapsedMs = 2_000;
  timerUpdate.updatedAt = 'second';
  timerUpdate.currentRound.elapsedMs = 2_000;
  timerUpdate.playerViews.P1.lockRemainingMs = 500;
  timerUpdate.tutorialHold = { active: true, heldMs: 500, requiredMs: 1000 };

  assert.equal(stageStructureKey(initial), stageStructureKey(timerUpdate));

  const playerUpdate = structuredClone(timerUpdate);
  playerUpdate.playerViews.P1.entry = '42';
  assert.notEqual(stageStructureKey(initial), stageStructureKey(playerUpdate));

  const questionUpdate = structuredClone(timerUpdate);
  questionUpdate.currentRound.question.cells[0] = 9;
  assert.notEqual(stageStructureKey(initial), stageStructureKey(questionUpdate));
});

test('stage structure key changes for each memory-sequence mistake so the error flash replays', () => {
  const firstMistake = {
    phase: 'playing', currentRound: { gameId: 'memory_sequence', elapsedMs: 5_000 },
    playerViews: { P1: { sequence: { wrongCount: 1 } } }
  };
  const nextMistake = structuredClone(firstMistake);
  nextMistake.currentRound.elapsedMs = 6_000;
  nextMistake.playerViews.P1.sequence.wrongCount = 2;
  assert.notEqual(stageStructureKey(firstMistake), stageStructureKey(nextMistake));
});

test('stage snapshot freshness rejects a late HTTP state after a newer server state', () => {
  const older = { phase: 'paused', updatedAt: '2026-11-24T05:00:00.000Z' };
  const newer = { phase: 'playing', updatedAt: '2026-11-24T05:00:02.000Z' };
  assert.equal(compareStageStateFreshness(newer, older), 1);
  assert.equal(compareStageStateFreshness(older, newer), -1);
  assert.equal(compareStageStateFreshness(newer, { updatedAt: newer.updatedAt }), 0);
});

test('enlarged scoreboards choose enough columns to keep score entries readable', () => {
  assert.equal(scoreboardColumnCount(0), 1);
  assert.equal(scoreboardColumnCount(1), 1);
  assert.equal(scoreboardColumnCount(4), 2);
  assert.equal(scoreboardColumnCount(8), 3);
});


import { orthographicViews, orthographicSignature, orthographicSvg, orthographicLayout, remainingSolidCells } from '../public/solid-views.mjs';
test('orthographic views project front, right side and top with correct axes', () => {
  const cells = [[0,0,0],[1,0,0],[1,0,1],[1,1,1]];
  const views = orthographicViews(cells);
  assert.deepEqual(views.map(v => [v.label,v.cols,v.rows]), [['前',2,2],['側',2,2],['上',2,2]]);
  assert.deepEqual(views[0].cells, [[1,0],[0,1],[1,1]]);
  assert.deepEqual(views[1].cells, [[0,0],[1,0],[0,1]]);
  assert.deepEqual(views[2].cells, [[1,0],[0,1],[1,1]]);
  assert.equal(orthographicSignature(cells), orthographicSignature(cells.map(c => c.map(n => n+4))));
  const svg = orthographicSvg(cells, { bounds: [3,3,3], target: true });
  assert.equal((svg.match(/aria-label="[前側上]視圖"/g) ?? []).length, 3);
  assert.ok(!svg.includes('<polygon'));
});

test('remaining solid subtracts the hole without translating target coordinates', () => {
  const target = [3,2,2], missing = [[0,0,0],[0,0,1],[0,1,0],[0,1,1]];
  const before = structuredClone({target,missing});
  const cells = remainingSolidCells(target,missing);
  assert.equal(cells.length,8);
  assert.ok(cells.every(cell => cell[0] > 0));
  assert.deepEqual({target,missing},before);
  assert.equal(orthographicViews(cells,target)[0].cols,3);
  assert.notEqual(orthographicSignature(cells,target),orthographicSignature(cells));
  assert.equal(remainingSolidCells(target,[]).length,12);
  assert.deepEqual(remainingSolidCells(target,remainingSolidCells(target,[])),[]);
});

test('orthographic silhouettes merge filled cells into outlines without grid or internal edges', () => {
  const cells = remainingSolidCells([3,2,2],[]);
  const svg = orthographicSvg(cells,{bounds:[3,2,2]});
  assert.equal((svg.match(/<path /g) ?? []).length,3);
  assert.ok(!/<rect|<line|<polygon|<pattern/.test(svg));
  const paths = [...svg.matchAll(/<path d="([^"]*)"/g)].map(match => match[1]);
  assert.deepEqual(paths,['M0,0L3,0L3,2L0,2Z','M0,0L2,0L2,2L0,2Z','M0,0L3,0L3,2L0,2Z']);
});

test('silhouette outlines preserve holes, concavity and diagonal components', () => {
  const ring = remainingSolidCells([3,3,1],[[1,1,0]]);
  const svg = orthographicSvg(ring);
  const top = [...svg.matchAll(/<path d="([^"]*)"/g)][2][1];
  assert.equal((top.match(/M/g) ?? []).length,2,'inner void needs its own contour');
  assert.match(svg,/fill-rule="evenodd"/);
  const diagonal = orthographicSvg([[0,0,0],[1,1,0]]);
  assert.equal(([...diagonal.matchAll(/<path d="([^"]*)"/g)][2][1].match(/M/g) ?? []).length,2);
  const concave = orthographicSvg([[0,0,0],[1,0,0],[0,1,0]]);
  assert.equal(([...concave.matchAll(/<path d="([^"]*)"/g)][2][1].match(/L/g) ?? []).length,5);
});

test('L-shaped orthographic silhouettes align front/top columns and front/right rows at a common scale', () => {
  const views = orthographicViews([[0,0,0],[2,1,3]], [3,2,4]);
  const [front,right,top] = orthographicLayout(views);
  assert.equal(front.x, top.x);
  assert.equal(front.y, right.y);
  assert.equal(front.size, top.size);
  assert.equal(front.size, right.size);
  assert.ok(top.y + views[2].rows * top.size < front.y);
  assert.ok(front.x + views[0].cols * front.size < right.x);
});
