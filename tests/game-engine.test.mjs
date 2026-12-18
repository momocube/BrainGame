import './ten-player.cases.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { GameEngine, GAME_IDS, evaluateFiveCardHand, evaluateBestPokerHand, preflightGameQuestions } from '../src/game-engine.mjs';
import { cubeColumnsAreReadable } from '../src/cube-visibility.mjs';
import { createStageSnapshot } from '../src/stage-view.mjs';
import { handleMouseInput } from '../src/mouse-input.mjs';
import { EXIT_BUTTONS, EXIT_CONTROL_ZONE } from '../public/exit-control.mjs';
import { edgeEndpoints } from '../src/slitherlink.mjs';
import { SCIENTISTS } from '../public/scientists.mjs';
import {stationGameConfig,stationViewport} from '../public/station-layout.mjs';
import { answerAt, confirmRect as cupConfirmRect, slotPoint } from '../public/cup-layout.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rules = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/game-rules.v1.json'), 'utf8'));
const zones = {
  ...JSON.parse(fs.readFileSync(path.join(ROOT, 'config/player-zones.704.json'), 'utf8')),
  profilePlan: JSON.parse(fs.readFileSync(path.join(ROOT, 'config/player-layouts.704.json'), 'utf8'))
};
const venue = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/venue-704.json'), 'utf8'));

function startReadySession(engine) {
  engine.setInputStatus(true, '測試 TouchService 已就緒');
  engine.startSession({ initialPlayerCount: 0 });
}

function createEngine(gameId, { participants = ['P1'], round = 1, seed, gameRules = rules } = {}) {
  const engine = new GameEngine({ rules: gameRules, zones, onSave() {}, ...(seed === undefined ? {} : { seedFactory: () => seed }) });
  startReadySession(engine);
  for (const id of participants) engine.join(id);
  engine.selectGame(gameId);
  engine.confirmGameSelection();
  engine.state.gameRoundIndex = round - 1;
  engine.startAfterTutorial();
  advance(engine, 3_000);
  assert.equal(engine.state.phase, 'playing');
  return engine;
}

function advance(engine, milliseconds) {
  let remaining = milliseconds;
  while (remaining > 0) {
    const step = Math.min(1_000, remaining);
    engine.tick(step);
    remaining -= step;
  }
}

test('scientist roster starts with the first four and keeps all ten identities through layout changes and recovery', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  engine.startSession();
  assert.deepEqual(Object.values(engine.state.participants).map(player => player.name), ['愛因斯坦', '牛頓', '居禮夫人', '特斯拉']);
  engine.state.participants.P1.totalPoints = 7;
  for (const scientist of SCIENTISTS.slice(4)) {
    engine.join(scientist.zoneId);
    const stage = createStageSnapshot(engine, rules, zones);
    assert.equal(stage.playerViews[scientist.zoneId].name, scientist.name);
    assert.deepEqual(stage.playerViews[scientist.zoneId].character, scientist);
    assert.equal(stage.playerViews.P1.score, 7);
    assert.doesNotMatch(stage.notice, /\bP[1-8]\b/);
  }
  const saved = structuredClone(engine.state);
  for (const participant of Object.values(saved.participants)) participant.name = participant.zoneId;
  const restored = new GameEngine({ rules, zones, initialState: saved, onSave() {} });
  assert.deepEqual(Object.values(restored.state.participants).map(player => player.name), SCIENTISTS.map(scientist => scientist.name));
  assert.equal(restored.state.participants.P1.totalPoints, 7);
  assert.deepEqual(SCIENTISTS.slice(8).map(scientist => scientist.name), ['奧本海默', '伽利略']);
  for (const scientist of SCIENTISTS) {
    const image = fs.readFileSync(path.join(ROOT, 'public', scientist.avatar));
    if (scientist.avatar.endsWith('.svg')) { assert.match(image.toString(), /<svg[^>]+viewBox="0 0 128 128"/); assert.ok(image.toString().includes(scientist.name)); continue; }
    assert.equal(image.toString('ascii', 1, 4), 'PNG');
    assert.equal(image.readUInt32BE(16), image.readUInt32BE(20), 'avatar is square');
    assert.ok(image.readUInt32BE(16) >= 256);
  }
});

test('normal game sessions support mouse input without TouchService or a mode switch', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  assert.equal(engine.snapshot().input.ready, false, 'physical touch status stays truthful');
  assert.equal(engine.snapshot().input.mouseAvailable, true);
  engine.startSession();
  assert.equal(engine.state.phase, 'lobby');
  assert.deepEqual(engine.state.participantIds, ['P1', 'P2', 'P3', 'P4']);
  assert.equal(engine.joinFromZone('P1'), 'P5');
  assert.deepEqual(engine.state.participantIds, ['P1', 'P2', 'P3', 'P4', 'P5']);
  engine.setInputStatus(false, 'TouchService 正在重新連線');
  assert.equal(engine.state.phase, 'lobby', 'offline retries do not interrupt mouse play');
  engine.setInputStatus(true, 'TouchService v1 / venue 704');
  engine.setInputStatus(false, 'TouchService disconnected');
  assert.equal(engine.state.phase, 'paused', 'loss of an active physical input still pauses');
});

function submitNumber(engine, zoneId, value) {
  for (const digit of String(value)) engine.act(zoneId, { key: digit });
  engine.act(zoneId, { key: 'confirm' });
}

function completeRoundWithCorrectAnswer(engine) {
  const round = engine.state.currentRound;
  const gameId = round.gameId;
  const player = round.players.P1;

  if (gameId === 'minesweeper') {
    engine.act('P1', { type: 'reveal', index: 0 });
    const {numbers} = player.mineBoard;
    for (let index = 0; index < numbers.length; index++) {
      if (engine.state.phase === 'playing' && numbers[index] >= 0) {
        engine.act('P1', { type: 'reveal', index });
      }
    }
  } else if (gameId === 'zero_sum_grid') {
    submitNumber(engine, 'P1', round.question.answers.length);
  } else if (gameId === 'cube_count') {
    submitNumber(engine, 'P1', round.question.total);
  } else if (gameId === 'solid_puzzle') {
    engine.act('P1', { type: 'select', id: round.question.correctId });
    engine.act('P1', { type: 'confirm' });
  } else if (gameId === 'map_view') {
    engine.act('P1', { type: 'select_position', cell: round.question.correct.cell });
    engine.act('P1', { type: 'select_heading', heading: round.question.correct.heading });
    engine.act('P1', { type: 'confirm' });
  } else if (gameId === 'memory_poker') {
    advance(engine, (rules.games.memory_poker.communityRevealSeconds + rules.games.memory_poker.memorySeconds) * 1_000);
    engine.act('P1', { type: 'toggle_card', index: 0 });
    engine.act('P1', { type: 'toggle_card', index: 1 });
    engine.act('P1', { type: 'toggle_card', index: 2 });
    advance(engine, (rules.games.memory_poker.selectionSeconds + rules.games.memory_poker.revealCountdownSeconds) * 1_000);
  } else if (gameId === 'memory_sequence') {
    advance(engine, round.question.memorySeconds * 1_000);
    for (let number = 1; number <= round.question.count; number++) {
      engine.act('P1', { index: player.values.indexOf(number) });
    }
  } else if (gameId === 'cup_shuffle') {
    advance(engine, Math.max(0, answerAt(round.question) - round.elapsedMs));
    for (const index of round.question.solution) engine.act('P1', { type: 'pick_cup', index });
    engine.act('P1', { type: 'confirm' });
  } else if (gameId === 'slitherlink') {
    for (const index of round.question.solution) engine.act('P1', { type: 'cycle_edge', index });
  }
}

function p1TouchEvent(id, phase, u, v, zoneId = 'P1', engine = null) {
  const zone = engine?.zoneById.get(zoneId) ?? zones.players.find((item) => item.id === zoneId);
  return zoneTouchEvent(id, phase, u, v, zone, zoneId, engine?.state.currentRound?.gameId);
}

function menuTouchEvent(id, phase, u, v, zoneId, engine) {
  const zone = engine.menuZones.find((item) => item.id === zoneId);
  return zoneTouchEvent(id, phase, u, v, zone, zoneId);
}

function zoneTouchEvent(id, phase, u, v, zone, zoneId, game) {
  assert.ok(zone, `${zoneId} has a configured touch area`);
  const sideways = zone.rotationDegrees === 90 || zone.rotationDegrees === 270;
  const width = sideways ? zone.rect.height : zone.rect.width;
  const height = sideways ? zone.rect.width : zone.rect.height;
  const viewport=stationViewport(zone,game);
  const screenUDesign = viewport.scale<1 ? u : (u*640+(width-640)/2)/width;
  const screenVDesign = viewport.scale<1 ? (v*640+viewport.top)*viewport.scale/height : (v*640+(height-640)/2)/height;
  let screenU = screenUDesign, screenV = screenVDesign;
  if (zone.rotationDegrees === 90) { screenU = 1 - screenVDesign; screenV = screenUDesign; }
  else if (zone.rotationDegrees === 180) { screenU = 1 - screenUDesign; screenV = 1 - screenVDesign; }
  else if (zone.rotationDegrees === 270) { screenU = screenVDesign; screenV = 1 - screenUDesign; }
  const source = zone.sources.find((item) => {
    const start = item.uStart ?? 0, end = item.uEnd ?? 1;
    return screenU >= start && (screenU < end || (screenU === 1 && end === 1));
  });
  assert.ok(source, `${zoneId} has no source segment for screen position ${screenU}`);
  const sourceU = source.uStart == null ? screenU : (screenU - source.uStart) / (source.uEnd - source.uStart);
  const cadX = source.x + sourceU * source.width;
  const cadY = source.y + screenV * source.height;
  return { id, phase, face: source.face, px: [cadY, 3_328 - cadX] };
}

function floorTouchEvent(id, phase, u, v) {
  const { face, rect } = zones.profilePlan.floorRect;
  const cadX = rect.x + u * rect.width;
  const cadY = rect.y + v * rect.height;
  return { id, phase, face, px: [cadY, 3_328 - cadX] };
}

function touchFrame(events, alive) {
  return { v: 1, venue: '704', events, alive: alive.map(String) };
}

test('all seven game IDs are backed by the configured first round', () => {
  assert.deepEqual([...GAME_IDS].sort(), Object.keys(rules.games).sort());
  for (const gameId of GAME_IDS) {
    const engine = createEngine(gameId);
    assert.equal(engine.state.currentRound.gameId, gameId);
    assert.equal(engine.state.currentRound.round, 1);
    assert.ok(engine.state.currentRound.limitMs > 0);
  }
});

test('a round seed reproduces every game question and per-player variant', () => {
  const seed = 0x12345678;
  for (const gameId of GAME_IDS) {
    const options = { participants: ['P1', 'P2', 'P3'], seed };
    const first = createEngine(gameId, options).state.currentRound;
    const replay = createEngine(gameId, options).state.currentRound;

    assert.equal(first.seed, seed, `${gameId} records its seed`);
    assert.equal(first.rngAlgorithm, 'mulberry32-v1');
    assert.equal(first.generatorVersion, '1.1.0');
    assert.equal(first.rulesVersion, rules.rulesVersion);
    assert.equal(first.questionId, replay.questionId);
    assert.deepEqual(first.question, replay.question, `${gameId} question regenerates from its seed`);
    assert.deepEqual(first.players, replay.players, `${gameId} player-specific content regenerates from its seed`);

    const differentSeed = createEngine(gameId, { ...options, seed: seed + 1 }).state.currentRound;
    assert.notEqual(first.questionId, differentSeed.questionId, `${gameId} question IDs change with the seed`);
  }
});

test('memory sequence balances four mirror variants in join order without adjacent duplicates', () => {
  const participants = Array.from({ length: 8 }, (_, index) => `P${index + 1}`);
  const engine = createEngine('memory_sequence', { participants, seed: 0x2468ace0 });
  const { question, players } = engine.state.currentRound;
  const assigned = participants.map((id) => {
    const positions = players[id].values.map((value, index) => value ? [value, index] : null)
      .filter(Boolean).sort((a, b) => a[0] - b[0]).map(([, index]) => index);
    return question.variantPositions.findIndex((variant) => variant.join(',') === positions.join(','));
  });

  assert.ok(assigned.every((index) => index >= 0));
  assert.deepEqual(assigned.slice().sort(), [0, 0, 1, 1, 2, 2, 3, 3]);
  for (let index = 1; index < assigned.length; index++) {
    assert.notEqual(assigned[index], assigned[index - 1], `P${index} and P${index + 1} should use different variants`);
  }
});

test('solid puzzle uses a seeded per-player option order for both display and touch mapping', () => {
  const participants = ['P1', 'P2', 'P3', 'P4'];
  const engine = createEngine('solid_puzzle', { participants, seed: 0x13579bdf });
  const round = engine.state.currentRound;
  const choiceIds = round.question.choices.map(({ id }) => id);
  for (const id of participants) {
    const order = round.players[id].choiceOrder;
    assert.equal(order.length, rules.games.solid_puzzle.optionCount);
    assert.deepEqual(order.slice().sort(), choiceIds.slice().sort());
  }

  const player = round.players.P1;
  player.choiceOrder = [...choiceIds].reverse();
  const view = createStageSnapshot(engine, rules, zones);
  assert.deepEqual(view.playerViews.P1.choiceOrder, player.choiceOrder);

  const rect = rules.games.solid_puzzle.choiceGridRect;
  engine.coordinateAction('P1', (rect.x + rect.width / 4) / 640, (rect.y + rect.height / 6) / 640);
  assert.equal(player.selection, player.choiceOrder[0], 'the first visible option maps to its player-specific choice ID');
});

test('數方格 plays five shared target-sum boards, locks only the wrong player, and reveals matches after play', () => {
  const engine = createEngine('zero_sum_grid',{participants:['P1','P2','P3'],seed:704});
  for (let i=0;i<5;i++) {
    const q = createStageSnapshot(engine,rules,zones).currentRound.question;
    assert.deepEqual(Object.keys(q).sort(),['bankId','kind','cols','rows','cells','targetSum'].sort());
    assert.equal(q.kind,'target_sum_rectangles');
    let count=0;
    for(let y=0;y<q.rows;y++) for(let x=0;x<q.cols;x++)
      for(let h=1;y+h<=q.rows;h++) for(let w=1;x+w<=q.cols;w++){
        let sum=0;for(let j=y;j<y+h;j++)for(let k=x;k<x+w;k++)sum+=q.cells[j*q.cols+k] ?? NaN;
        if(sum===q.targetSum) count++;
      }
    submitNumber(engine,'P1',0); assert.ok(engine.currentPlayer('P1').wrongUntilMs>0);
    submitNumber(engine,'P2',count); assert.equal(engine.state.phase,'playing');
    submitNumber(engine,'P3',count); assert.equal(engine.state.phase,'round_results');
    const result=createStageSnapshot(engine,rules,zones).results[0];
    assert.equal(result.gameName,'數方格');assert.equal(result.answer.count,count);
    assert.equal(result.answer.blocks.length,count);assert.equal(result.answer.targetSum,q.targetSum);
    advance(engine,5000);if(i<4)advance(engine,3000);
  }
  assert.equal(engine.state.phase,'lobby');
});

test('rectangle detective judges every size in five distinct maps and reveals the breakdown only after submission', () => {
  const legacy=structuredClone(rules);
  Object.assign(legacy.games.zero_sum_grid,{displayName:'矩形偵探',questionMode:'rectangle_detective',questionBank:'v2'});
  const engine = createEngine('zero_sum_grid',{gameRules:legacy});
  const limits = [[36,36],[37,50],[51,65],[66,80],[81,99]], shapes = new Set();
  for (let i=0;i<5;i++) {
    const q = createStageSnapshot(engine,rules,zones).currentRound.question;
    shapes.add(JSON.stringify([q.horizontal,q.vertical]));
    assert.deepEqual(Object.keys(q).sort(),['kind','bankId','level','mapName','rows','cols','horizontal','vertical',...(i===2?['outline']:[])].sort());
    if(i===2)assert.equal(q.outline,'right-triangle');
    if (!i) { assert.deepEqual(q.horizontal,Array(4).fill('111')); assert.deepEqual(q.vertical,Array(3).fill('1111')); }
    // Independent enumeration by width/height from the lines actually sent to the display.
    let tally=0, square=0;const frames=[];
    for (let h=1;h<=q.rows;h++) for (let w=1;w<=q.cols;w++)
      for (let y=0;y+h<=q.rows;y++) for (let x=0;x+w<=q.cols;x++) {
        if ([y,y+h].some(row=>q.horizontal[row].slice(x,x+w)!=='1'.repeat(w))) continue;
        if ([x,x+w].some(col=>q.vertical.slice(y,y+h).some(line=>line[col]!=='1'))) continue;
        tally++; if (w===h) square++;frames.push([x,y,x+w,y+h].join(','));
      }
    assert.ok(tally>=limits[i][0] && tally<=limits[i][1]);
    submitNumber(engine,'P1',tally);
    assert.equal(engine.state.phase,'round_results');
    const result = createStageSnapshot(engine,rules,zones).results[0];
    assert.equal(result.gameName,'矩形偵探');
    const {blocks,...summary}=result.answer;
    assert.deepEqual(summary,{bankId:q.bankId,count:tally,squares:square});
    assert.deepEqual(blocks.map(b=>b.join(',')).sort(),frames.sort());
    if(!i){
      delete engine.state.results[0].answer.blocks; // Previously saved results held counts only.
      assert.deepEqual(createStageSnapshot(engine,rules,zones).results[0].answer.blocks,blocks);
    }
    advance(engine,5000);
    if(i<4) advance(engine,3000);
  }
  assert.equal(shapes.size,5);
  assert.equal(engine.state.phase,'lobby');
});

test('all ten sequence rounds increase memory and answer windows from five and twelve seconds', () => {
  const e=createEngine('memory_sequence',{seed:704});
  for(let i=0;i<10;i++){
    const round=e.state.currentRound, player=e.currentPlayer('P1'), memory=rules.games.memory_sequence.memorySecondsByRound[i];
    assert.equal(round.round,i+1);
    assert.deepEqual(player.values.filter(Boolean).sort((a,b)=>a-b),Array.from({length:4+i},(_,j)=>j+1));
    assert.equal(round.question.memorySeconds,memory);
    assert.equal(round.question.answerSeconds,rules.games.memory_sequence.answerSecondsByRound[i]);
    advance(e,memory*1000-1);
    e.act('P1',{type:'cell',index:player.values.indexOf(1)});assert.equal(player.progress,0);
    advance(e,1);
    e.act('P1',{type:'cell',index:player.values.indexOf(1)});assert.equal(player.progress,1);
    advance(e,round.question.answerSeconds*1000-1);assert.equal(e.state.phase,'playing');
    e.act('P1',{type:'cell',index:player.values.indexOf(2)});assert.equal(player.progress,2);
    advance(e,1);assert.equal(e.state.phase,'round_results');
    advance(e,5000);if(i<9)advance(e,3000);
  }
  assert.equal(e.state.phase,'lobby');
});

test('difficulty boundaries generate valid questions for every round band', () => {
  const samples = {
    minesweeper: [1, 2],
    zero_sum_grid: [1,2,3,4,5],
    cube_count: Array.from({length:10},(_,i)=>i+1),
    solid_puzzle: Array.from({length:10},(_,i)=>i+1),
    memory_poker: [1, 3, 5],
    map_view: [1, 7, 10],
    memory_sequence: Array.from({ length: 10 }, (_, index) => index + 1),
    cup_shuffle:[1,2,3,4,5]
  };

  for (const [gameId, rounds] of Object.entries(samples)) {
    for (const round of rounds) {
      const engine = createEngine(gameId, { round });
      const question = engine.state.currentRound.question;
      assert.equal(engine.state.currentRound.round, round, `${gameId} round ${round}`);

      if (gameId === 'minesweeper') {
        assert.equal(question.mineCount, rules.games.minesweeper.minesByRound[round - 1]);
        assert.equal(question.cols * question.rows, round === 1 ? 36 : 100);
      } else if (gameId === 'zero_sum_grid') {
        const publicQuestion = createStageSnapshot(engine, rules, zones).currentRound.question;
        assert.equal(publicQuestion.kind,'target_sum_rectangles');
        assert.equal(publicQuestion.answers,undefined);
        assert.ok(question.answers.length >= 1 && question.answers.length <= 99);
      } else if (gameId === 'cube_count') {
        assert.equal(question.total, question.heights.reduce((sum, height) => sum + height, 0));
        assert.ok(question.total >= 1 && question.total <= rules.games.cube_count.numericInputMaximum);
        assert.deepEqual(question.layerCounts,Array.from({length:question.maxHeight},(_,z)=>question.heights.filter(h=>h>z).length));
      } else if (gameId === 'solid_puzzle') {
        assert.equal(question.choices.length, rules.games.solid_puzzle.optionCount);
        assert.equal(new Set(question.choices.map((choice) => choice.cells.length)).size, 1);
        assert.equal(question.choices.filter((choice) => choice.correct).length, 1);
        assert.equal(question.choices.find((choice) => choice.id === question.correctId).correct, true);
      } else if (gameId === 'memory_poker') {
        const cards = [...question.cards, ...question.community];
        assert.equal(question.cards.length, 16);
        assert.equal(question.community.length, 3);
        assert.equal(new Set(cards.map((card) => card.label)).size, 19);
      } else if (gameId === 'map_view') {
        assert.match(question.mazeId,/^ML-\d{3}$/);
        assert.equal(question.mapSize,round<=6 ? 7 : 9);
        assert.equal(question.kind, 'maze_locate');
        assert.equal(question.difficulty, rules.games.map_view.difficultyBands.find((band) => round >= band.firstRound && round <= band.lastRound).mazeDifficulty);
        assert.equal(question.correct.id, question.correctId);
      } else if (gameId === 'cup_shuffle') {
        assert.equal(question.rows, [1,2,3,3,3][round-1]);
        assert.equal(question.balls, [1,2,3,2,3][round-1]);
      } else if (gameId === 'memory_sequence') {
        assert.equal(question.count, rules.games.memory_sequence.numberCountByRound[round - 1]);
        assert.equal(question.memorySeconds, rules.games.memory_sequence.memorySecondsByRound[round - 1]);
        assert.equal(question.variantPositions.length, 4);
        for (const variant of question.variantPositions) assert.equal(new Set(variant).size, question.count);
      }
    }
  }
});

test('3D cube generation rejects a short column hidden by taller surrounding columns', () => {
  const heights = Array.from({ length: 25 }, () => 6);
  heights[12] = 1;
  assert.equal(cubeColumnsAreReadable(heights, 5, 5, [45, 165, 285], 35), false);
  assert.equal(cubeColumnsAreReadable([1, 0, 0, 0], 2, 2, [45, 165, 285], 35), true);
});

test('legacy 3D cube generation finds readable models across difficulty bands and deterministic seeds', () => {
  const legacyCube=structuredClone(rules);
  Object.assign(legacyCube.games.cube_count,{cameraElevationDegrees:35,difficultyBands:[{"firstRound":1,"lastRound":3,"baseColumns":3,"baseRows":3,"heightMin":0,"heightMax":3},{"firstRound":4,"lastRound":7,"baseColumns":4,"baseRows":4,"heightMin":0,"heightMax":4},{"firstRound":8,"lastRound":10,"baseColumns":5,"baseRows":5,"heightMin":0,"heightMax":6}]});
  delete legacyCube.games.cube_count.imageBank;
  for (const round of [1, 4, 8]) {
    for (let seed = 0; seed < 12; seed++) {
      const question = createEngine('cube_count', { round, seed, gameRules:legacyCube }).state.currentRound.question;
      assert.equal(cubeColumnsAreReadable(
        question.heights, question.cols, question.rows,
        legacyCube.games.cube_count.cameraAzimuthDegrees, legacyCube.games.cube_count.cameraElevationDegrees
      ), true, `cube_count round ${round}, seed ${seed}`);
    }
  }
});

test('question preflight verifies every configured round without returning answer data', () => {
  let seed = 0x31415926;
  const report = preflightGameQuestions(rules, { seedFactory: () => seed++ >>> 0 });
  const failures = report.games.flatMap((game) => game.failures.map((failure) => ({ gameId: game.gameId, ...failure })));
  assert.equal(report.passed, true, JSON.stringify(failures));
  assert.equal(report.gameCount, 9);
  assert.equal(report.totalRounds, 50);
  assert.equal(report.checkedRounds, 50);
  assert.equal(report.failedRounds, 0);
  assert.deepEqual(report.games.map((game) => game.checkedRounds), [2, 5, 5, 5, 5, 10, 10, 3, 5]);

  const privateKeys = new Set(['question', 'answer', 'seed', 'correctId', 'solution']);
  const foundPrivateKeys = [];
  const visit = (value) => {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (privateKeys.has(key)) foundPrivateKeys.push(key);
      visit(child);
    }
  };
  visit(report);
  assert.deepEqual(foundPrivateKeys, []);
});

test('a player zone can join only in the lobby and is recorded once', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(engine);
  engine.join('P1');
  engine.join('P1');
  assert.deepEqual(engine.state.participantIds, ['P1']);
  engine.selectGame('zero_sum_grid');
  assert.throws(() => engine.join('P2'), /只能在大廳加入/);
});

test('player layouts follow the participant count while join-order IDs and scores stay stable', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(engine);
  assert.equal(engine.layout.profileCount, 4, 'one to four players use the four-player template');
  assert.equal(engine.zones.length, 4);
  assert.equal(engine.layout.questionPanels.length, 4);

  for (let count = 1; count <= 8; count++) {
    const zoneId = `P${count}`;
    engine.join(zoneId);
    if (count === 2) engine.state.participants.P1.totalPoints = 13;
    assert.deepEqual(engine.state.participantIds, Array.from({ length: count }, (_, index) => `P${index + 1}`));
    assert.equal(engine.layout.profileCount, Math.max(4, count));
    assert.equal(engine.zones.length, Math.max(4, count));
    assert.equal(engine.layout.questionPanels.length, count <= 4 ? 4 : 0);
    if (count === 5) assert.equal(engine.state.participants.P1.totalPoints, 13, 'changing the template keeps existing scores');
  }
  assert.equal(engine.layout.questionDisplayMode, 'floor');
  assert.equal(engine.snapshot().layout.profileCount, 8);
});

test('joining from any active lobby zone assigns the next player ID by arrival order', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(engine);
  assert.equal(engine.joinFromZone('P3'), 'P1');
  engine.join('P2');
  assert.equal(engine.joinFromZone('P4'), 'P3');
  assert.deepEqual(engine.state.participantIds, ['P1', 'P2', 'P3']);
});

test('staff closes final results to standby before starting the next session', () => {
  const savedStates = [];
  const engine = new GameEngine({ rules, zones, onSave: (state) => savedStates.push(structuredClone(state)) });
  startReadySession(engine);
  const endedSessionId = engine.state.sessionId;
  engine.join('P1');
  engine.endSession();

  assert.equal(engine.state.phase, 'final_results');
  assert.equal(engine.state.sessionId, endedSessionId);
  assert.throws(() => engine.startSession(), /返回待機/);

  engine.returnToStandby();
  assert.equal(engine.state.phase, 'idle');
  assert.equal(engine.state.sessionId, null);
  assert.deepEqual(engine.state.participantIds, []);
  assert.equal(savedStates.at(-2).phase, 'final_results');
  assert.equal(savedStates.at(-1).sessionId, null);

  startReadySession(engine);
  assert.equal(engine.state.phase, 'lobby');
  assert.notEqual(engine.state.sessionId, endedSessionId);
});

test('restart keeps the last settled round and replays only the interrupted round', () => {
  let nextSeed = 1;
  let persistedState = null;
  const save = (state) => { persistedState = structuredClone(state); };
  const firstProcess = new GameEngine({ rules, zones, seedFactory: () => nextSeed++, onSave: save });
  startReadySession(firstProcess);
  firstProcess.join('P1');
  firstProcess.selectGame('zero_sum_grid');
  firstProcess.confirmGameSelection();
  firstProcess.startAfterTutorial();
  advance(firstProcess, rules.common.countdownSeconds * 1_000);
  completeRoundWithCorrectAnswer(firstProcess);

  assert.equal(firstProcess.state.phase, 'round_results');
  assert.equal(firstProcess.state.results.length, 1);
  const sessionId = firstProcess.state.sessionId;
  const settledResult = structuredClone(firstProcess.state.results[0]);
  const scoreAfterSettledRound = firstProcess.state.participants.P1.totalPoints;

  const restartedForResults = new GameEngine({ rules, zones, initialState: persistedState, onSave: save });
  assert.equal(restartedForResults.state.phase, 'round_results', 'a crash during results keeps the completed result visible');
  assert.deepEqual(restartedForResults.state.results[0], settledResult);
  advance(restartedForResults, rules.common.roundResultsSeconds * 1_000);
  assert.equal(restartedForResults.state.phase, 'countdown');
  assert.equal(restartedForResults.state.currentRound.round, 2);
  const interruptedQuestionId = restartedForResults.state.currentRound.questionId;

  const changedRules = structuredClone(rules);
  changedRules.games.zero_sum_grid.playSeconds = 90;
  const recovered = new GameEngine({
    rules: changedRules, zones, initialState: persistedState,
    seedFactory: () => 0xabcdef01, onSave() {}
  });
  assert.equal(recovered.state.sessionId, sessionId);
  assert.equal(recovered.state.phase, 'tutorial');
  assert.equal(recovered.state.selectedGame, 'zero_sum_grid');
  assert.equal(recovered.state.gameRoundIndex, 1, 'the unfinished second round is retried rather than skipped or restarting the set');
  assert.equal(recovered.state.currentRound, null);
  assert.deepEqual(recovered.state.results, [settledResult]);
  assert.equal(recovered.state.participants.P1.totalPoints, scoreAfterSettledRound);
  assert.equal(recovered.state.participants.P1.roundsPlayed, 1);
  assert.equal(recovered.state.notice, '程式重新啟動；未完成第 2 輪已作廢，將重新開始該輪。');

  recovered.startAfterTutorial();
  advance(recovered, rules.common.countdownSeconds * 1_000);
  assert.equal(recovered.state.phase, 'playing');
  assert.equal(recovered.state.currentRound.round, 2);
  assert.equal(recovered.rules.games.zero_sum_grid.playSeconds, rules.games.zero_sum_grid.playSeconds,
    'an active session resumes with the rules snapshot saved when it started');
  assert.equal(recovered.state.currentRound.limitMs, rules.games.zero_sum_grid.playSeconds * 1_000);
  assert.notEqual(recovered.state.currentRound.questionId, interruptedQuestionId, 'the discarded attempt receives a fresh question');

  recovered.endSession();
  recovered.returnToStandby();
  assert.equal(recovered.rules.games.zero_sum_grid.playSeconds, 90,
    'the next session uses the latest configured rules after returning to standby');
  assert.equal(recovered.state.rulesSnapshot.games.zero_sum_grid.playSeconds, 90);
});

test('restart moves an active session to final results when its saved rules are invalid', () => {
  const active = createEngine('zero_sum_grid');
  active.state.participants.P1.totalPoints = 8;
  const invalidState = structuredClone(active.state);
  delete invalidState.rulesSnapshot.games.memory_sequence;

  const recovered = new GameEngine({ rules, zones, initialState: invalidState, onSave() {} });
  assert.equal(recovered.state.phase, 'final_results');
  assert.equal(recovered.state.currentRound, null);
  assert.equal(recovered.state.participants.P1.totalPoints, 8);
  assert.match(recovered.state.notice, /保存的場次規則無法通過目前版本驗證/);
});

test('restart after session expiry ends the session instead of replaying an unfinished round', () => {
  const engine = createEngine('zero_sum_grid');
  const expiredState = structuredClone(engine.state);
  expiredState.sessionExpired = true;
  expiredState.sessionElapsedMs = rules.common.sessionDurationSeconds * 1_000;

  const recovered = new GameEngine({ rules, zones, initialState: expiredState, onSave() {} });
  assert.equal(recovered.state.phase, 'final_results');
  assert.equal(recovered.state.sessionExpired, true);
  assert.equal(recovered.state.selectedGame, null);
  assert.equal(recovered.state.gameRoundIndex, 0);
  assert.equal(recovered.state.currentRound, null);
  assert.match(recovered.state.notice, /場次時間已到/);
});

test('minesweeper protects each first reveal, charges once and locks only the player who hit a mine', () => {
  const e = createEngine('minesweeper', {participants:['P1','P2'], seed:704});
  const p = e.currentPlayer('P1'), other = e.currentPlayer('P2');
  const tap = (id, index, t) => e.act(id, {type:'reveal', index}, t);
  const mode = (id, mode, t) => e.act(id, {type:'set_mode', mode}, t);
  mode('P1','flag',0); tap('P1',5,0); mode('P1','reveal',0); tap('P1',5,0);
  assert.deepEqual(p.flags,[5]); assert.equal(p.mineBoard,undefined);
  mode('P1','flag',0); tap('P1',5,0); mode('P1','reveal',0); tap('P1',5,0);
  const before = structuredClone(p.mineBoard);
  const hit = before.mines[0]; tap('P2',hit,0);
  assert.deepEqual(other.hits,[]); assert.ok(other.revealed.includes(hit));
  assert.deepEqual(p.mineBoard,before);
  tap('P1',hit,100); tap('P1',hit,200);
  const safe = before.numbers.findIndex((n,i)=>n>=0 && !p.revealed.includes(i));
  tap('P1',safe,3099); mode('P1','flag',3099);
  assert.ok(!p.revealed.includes(safe)); assert.equal(p.mode,'reveal');
  mode('P2','flag',500); assert.equal(other.mode,'flag');
  e.tick(3099);
  const view = createStageSnapshot(e,rules,zones);
  assert.equal(view.playerViews.P1.lockRemainingMs,1); assert.equal(view.playerViews.P2.lockRemainingMs,0);
  assert.equal(view.playerViews.P2.mine.numbers[hit],0);
  assert.equal(view.currentRound.question.mines,undefined); assert.equal(view.playerViews.P1.mineBoard,undefined);
  e.tick(1); tap('P1',hit,3100); tap('P1',safe,3100);
  assert.deepEqual(p.hits,[hit]); assert.equal(p.penaltyMs,3000); assert.ok(p.revealed.includes(safe));
  assert.equal(p.safeProgress,p.revealed.length-1);
  for (let i=0;i<before.numbers.length;i++) if (before.numbers[i]>=0) tap('P1',i,3101);
  assert.notEqual(p.doneAtMs,null); assert.equal(p.safeProgress,36-before.mines.length);
});

test('numeric answers reject out-of-range values without counting a wrong submission', () => {
  const engine = createEngine('cube_count');
  const player = engine.state.currentRound.players.P1;
  engine.act('P1', { key: '0' });
  engine.act('P1', { key: 'confirm' });

  assert.equal(player.submissions, 0);
  assert.equal(player.wrongUntilMs, 0);
  assert.equal(player.lastError, '答案需介於 1–150');
});

test('round deadline accepts an answer one millisecond before expiry but rejects it at expiry', () => {
  const before = createEngine('zero_sum_grid');
  const beforePlayer = before.state.currentRound.players.P1;
  const answer = String(before.state.currentRound.question.answers.length);
  const deadline = before.state.currentRound.limitMs;
  for (const key of answer) before.act('P1', { key }, deadline - 1);
  before.act('P1', { key: 'confirm' }, deadline - 1);
  assert.equal(beforePlayer.doneAtMs, deadline - 1);

  const at = createEngine('zero_sum_grid');
  const atPlayer = at.state.currentRound.players.P1;
  const atAnswer = String(at.state.currentRound.question.answers.length);
  for (const key of atAnswer) at.act('P1', { key }, at.state.currentRound.limitMs);
  at.act('P1', { key: 'confirm' }, at.state.currentRound.limitMs);
  assert.equal(atPlayer.doneAtMs, null);
  assert.equal(atPlayer.submissions, 0);
  assert.equal(atPlayer.entry, '');
});

test('engine clock preserves real delays longer than one second', () => {
  const engine = createEngine('zero_sum_grid');
  engine.tick(1_500);
  assert.equal(engine.state.currentRound.elapsedMs, 1_500);
});

test('wrong numeric answers clear input and apply only the configured player lock', () => {
  const engine = createEngine('zero_sum_grid', { participants: ['P1', 'P2'] });
  const player = engine.state.currentRound.players.P1;
  const correct = engine.state.currentRound.question.answers.length;
  const wrong = (correct + 1) % 64;
  submitNumber(engine, 'P1', wrong);
  assert.equal(player.entry, '');
  assert.equal(player.submissions, 1);
  assert.equal(player.wrongUntilMs, 5_000);

  engine.act('P1', { key: '1' });
  assert.equal(player.entry, '');
  assert.equal(engine.state.currentRound.players.P2.wrongUntilMs, 0);
});

test('all four locking games reject answers until exactly five active seconds have elapsed', () => {
  for (const gameId of ['zero_sum_grid', 'cube_count', 'solid_puzzle', 'map_view']) {
    const engine = createEngine(gameId);
    const question = engine.state.currentRound.question;
    const player = engine.state.currentRound.players.P1;
    const numeric = ['zero_sum_grid', 'cube_count'].includes(gameId);
    const wrong = numeric ? (gameId === 'zero_sum_grid' ? (question.answers.length + 1) % 17 : 0)
      : gameId==='map_view' ? (question.correct.heading==='north'?'south':'north')
      : question.choices.find(choice => choice.id !== question.correctId).id;
    const selectWrong = () => {
      if (gameId==='map_view') {
        engine.act('P1',{type:'select_position',cell:question.correct.cell});
        engine.act('P1',{type:'select_heading',heading:wrong});
      } else engine.act('P1',{type:'select',id:wrong});
    };
    if (numeric) submitNumber(engine, 'P1', wrong || 1);
    else { selectWrong(); engine.act('P1',{type:'confirm'}); }
    assert.equal(player.wrongUntilMs, 5000, gameId);
    advance(engine, 4999);
    if (numeric) { engine.act('P1',{key:'1'}); assert.equal(player.entry,''); }
    else { selectWrong(); assert.equal(player.selection,null); }
    advance(engine, 1);
    if (numeric) { engine.act('P1',{key:'1'}); assert.equal(player.entry,'1'); }
    else { selectWrong(); assert.deepEqual(player.selection,gameId==='map_view'?{cell:question.correct.cell,heading:wrong}:wrong); }
  }
});

test('round points use full occupied ranks with integer scores and leave unranked players at zero', () => {
  for (const count of [4, 5, 6, 7, 8]) {
    const participants = zones.players.slice(0, count).map((zone) => zone.id);
    const engine = createEngine('zero_sum_grid', { participants });
    const players = engine.state.currentRound.players;
    players.P1.doneAtMs = 1_000;
    players.P2.doneAtMs = 2_000;
    players.P3.doneAtMs = 2_000;
    for (let index = 3; index < count - 1; index++) {
      players[participants[index]].doneAtMs = 3_000 + index;
    }
    engine.finishRound('test');
    const rows = Object.fromEntries(engine.state.results[0].rows.map((row) => [row.zoneId, row]));

    assert.equal(rows.P1.rank, 1, `${count} players: first rank`);
    assert.equal(rows.P1.score, 10, `${count} players: first-place score`);
    assert.equal(rows.P2.rank, 2, `${count} players: first tied rank`);
    assert.equal(rows.P3.rank, 2, `${count} players: second tied rank`);
    const tiedSecond = 1 + 9 * (count - 2) / (count - 1);
    assert.equal(rows.P2.score, Math.round(tiedSecond), `${count} players: full tied second-place score`);
    assert.equal(rows.P3.score, Math.round(tiedSecond), `${count} players: full tied second-place score`);
    for (let index = 3; index < count - 1; index++) {
      const row = rows[participants[index]];
      assert.equal(row.rank, index + 1, `${count} players: rank after tie`);
      assert.equal(row.score, Math.round(1 + 9 * (count - (index + 1)) / (count - 1)),
        `${count} players: rank after tie score`);
    }
    const incomplete = rows[participants[count - 1]];
    assert.equal(incomplete.rank, null, `${count} players: incomplete rank`);
    assert.equal(incomplete.score, 0, `${count} players: incomplete score`);
  }
});

test('re-settling a completed round cannot duplicate results or award points twice', () => {
  const engine = createEngine('zero_sum_grid', { participants: ['P1', 'P2'] });
  submitNumber(engine, 'P1', engine.state.currentRound.question.answers.length);
  assert.equal(engine.state.phase, 'round_results');

  const resultBefore = structuredClone(engine.state.results[0]);
  const participantBefore = structuredClone(engine.state.participants.P1);
  const resultCountBefore = engine.state.results.length;
  engine.finishRound('duplicate_delivery');
  engine.checkRoundCompletion();

  assert.equal(engine.state.results.length, resultCountBefore);
  assert.deepEqual(engine.state.results[0], resultBefore);
  assert.equal(engine.state.participants.P1.totalPoints, participantBefore.totalPoints);
  assert.equal(engine.state.participants.P1.roundsPlayed, participantBefore.roundsPlayed);
});

test('eight same-frame correct submissions are all accepted before the round settles', () => {
  const participants = zones.players.map((zone) => zone.id);
  const engine = createEngine('zero_sum_grid', { participants });
  const answer = String(engine.state.currentRound.question.answers.length);
  const keypad = rules.common.layout;
  const keys = keypad.numericKeypadKeys;
  let id = 100;

  const tapForEveryone = (key) => {
    const index = keys.indexOf(key);
    const rect = keypad.numericKeypadRect ?? keypad.interactiveRect;
    const col = index % keypad.numericKeypadColumns, row = Math.floor(index / keypad.numericKeypadColumns);
    const u = (rect.x + (col + 0.5) * rect.width / keypad.numericKeypadColumns) / 640;
    const v = (rect.y + (row + 0.5) * rect.height / keypad.numericKeypadRows) / 640;
    const contacts = participants.map((zoneId) => p1TouchEvent(id++, 'down', u, v, zoneId, engine));
    engine.handleTouchFrame(touchFrame(contacts, contacts.map((event) => event.id)));
    engine.handleTouchFrame(touchFrame(contacts.map((event) => ({ ...event, phase: 'up' })), []));
  };

  for (const digit of answer) tapForEveryone(digit);
  tapForEveryone('confirm');

  assert.equal(engine.state.phase, 'round_results', JSON.stringify({ answer, players: Object.fromEntries(Object.entries(engine.state.currentRound.players).map(([zoneId, player]) => [zoneId, { entry: player.entry, submissions: player.submissions, doneAtMs: player.doneAtMs }])) }));
  const result = engine.state.results[0];
  assert.equal(result.rows.length, 8);
  assert.ok(result.rows.every((row) => row.completed));
  assert.ok(result.rows.every((row) => row.rank === 1));
  assert.ok(result.rows.every((row) => row.score === 10));
});

test('memory poker keeps memory and selection phases separate and locks two-card choices', () => {
  const engine = createEngine('memory_poker', { participants: ['P1', 'P2'] });
  const player = engine.state.currentRound.players.P1;
  engine.act('P1', { type: 'toggle_card', index: 0 });
  assert.deepEqual(player.selected, []);
  advance(engine, rules.games.memory_poker.communityRevealSeconds * 1_000 + 1_000);
  engine.act('P1', { type: 'toggle_card', index: 0 });
  engine.act('P1', { type: 'confirm' });
  assert.deepEqual(player.selected, [], 'the visible memory cards cannot be selected');
  assert.equal(player.locked, false);

  advance(engine, (rules.games.memory_poker.memorySeconds - 1) * 1_000);
  engine.act('P1', { type: 'toggle_card', index: 0 });
  engine.act('P1', { type: 'toggle_card', index: 1 });
  engine.act('P1', { type: 'toggle_card', index: 2 });
  engine.act('P1', { type: 'toggle_card', index: 3 });
  assert.deepEqual(player.selected, [0, 1]);
  engine.act('P1', { type: 'confirm' });
  engine.act('P1', { type: 'toggle_card', index: 0 });
  assert.equal(player.locked, true);
  assert.deepEqual(player.selected, [0, 1]);

  advance(engine, rules.games.memory_poker.selectionSeconds * 1_000 + rules.games.memory_poker.revealCountdownSeconds * 1_000);
  assert.equal(engine.state.phase, 'round_results');
  assert.equal(player.hand.labels.length, 5);
});

test('memory poker settles equivalent hands as ties and ranks a deadline one-card hand last', () => {
  const participants = ['P1', 'P2', 'P3', 'P4'];
  const engine = createEngine('memory_poker', { participants });
  const question = engine.state.currentRound.question;
  const card = (rank, suit) => ({ rank, suit, label: `${rank}${suit}` });
  const community = [card(2, 'clubs'), card(3, 'diamonds'), card(4, 'hearts')];
  const selectedCards = [
    card(14, 'spades'), card(5, 'clubs'),
    card(8, 'spades'), card(8, 'diamonds'),
    card(14, 'diamonds'), card(5, 'hearts'),
    card(7, 'clubs')
  ];
  const usedLabels = new Set([...community, ...selectedCards].map(({ label }) => label));
  const fillers = Array.from({ length: 52 }, (_, index) => card(Math.floor(index / 4) + 2, ['clubs', 'diamonds', 'hearts', 'spades'][index % 4]))
    .filter(({ label }) => !usedLabels.has(label));
  question.cards = [...selectedCards, ...fillers].slice(0, rules.games.memory_poker.memoryCards);
  question.community = community;

  advance(engine, (rules.games.memory_poker.communityRevealSeconds + rules.games.memory_poker.memorySeconds) * 1_000);
  for (const index of [0, 1]) engine.act('P1', { type: 'toggle_card', index });
  for (const index of [2, 3]) engine.act('P2', { type: 'toggle_card', index });
  for (const index of [4, 5]) engine.act('P3', { type: 'toggle_card', index });
  engine.act('P4', { type: 'toggle_card', index: 6 });
  for (const id of ['P1', 'P2', 'P3']) engine.act(id, { type: 'confirm' });

  advance(engine, (rules.games.memory_poker.selectionSeconds + rules.games.memory_poker.revealCountdownSeconds) * 1_000);
  const rows = Object.fromEntries(engine.state.results[0].rows.map((row) => [row.zoneId, row]));

  assert.equal(engine.state.phase, 'round_results');
  assert.equal(rows.P1.pokerHand.name, '順子');
  assert.equal(rows.P3.pokerHand.name, '順子');
  assert.equal(rows.P1.rank, 1);
  assert.equal(rows.P3.rank, 1);
  assert.equal(rows.P1.score, 10);
  assert.equal(rows.P3.score, 10);
  assert.equal(rows.P2.pokerHand.name, '一對');
  assert.equal(rows.P2.rank, 3);
  assert.equal(rows.P2.score, 4);
  assert.equal(rows.P4.completed, true, 'a one-card deadline submission is accepted and ranked below two-card hands');
  assert.equal(rows.P4.rank, 4);
  assert.equal(rows.P4.score, 1);
});

test('all seven game sets run every configured round and return to the lobby', () => {
  for (const gameId of GAME_IDS) {
    const engine = new GameEngine({ rules, zones, onSave() {} });
    startReadySession(engine);
    engine.join('P1');
    engine.selectGame(gameId);
    engine.confirmGameSelection();
    engine.startAfterTutorial();

    for (let roundNumber = 1; roundNumber <= rules.games[gameId].rounds; roundNumber++) {
      advance(engine, rules.common.countdownSeconds * 1_000);
      const round = engine.state.currentRound;
      assert.equal(engine.state.phase, 'playing', `${gameId} round ${roundNumber} begins after countdown`);
      assert.equal(round.round, roundNumber, `${gameId} round order is sequential`);
      completeRoundWithCorrectAnswer(engine);

      assert.equal(engine.state.phase, 'round_results', `${gameId} round ${roundNumber} settles after a correct round`);
      const result = engine.state.results[0];
      assert.equal(result.round, roundNumber, `${gameId} round ${roundNumber} records the right result`);
      assert.equal(result.roundId, round.id, `${gameId} round ${roundNumber} records the same round ID`);
      assert.equal(result.questionId, round.questionId, `${gameId} round ${roundNumber} preserves the question ID`);
      assert.equal(result.questionSeed, round.seed, `${gameId} round ${roundNumber} preserves the seed`);
      assert.equal(result.rngAlgorithm, round.rngAlgorithm, `${gameId} round ${roundNumber} preserves the RNG version`);
      assert.equal(result.generatorVersion, round.generatorVersion, `${gameId} round ${roundNumber} preserves the generator version`);
      assert.equal(result.rows[0].completed, true, `${gameId} round ${roundNumber} marks the answer complete`);
      const firstPlace = rules.games[gameId].firstPlacePointsByRound?.[roundNumber - 1]
        ?? rules.games[gameId].firstPlacePoints;
      assert.equal(result.rows[0].score, firstPlace, `${gameId} round ${roundNumber} awards the single-player first-place score`);
      advance(engine, engine.state.resultRemainingMs);
    }
    assert.equal(engine.state.phase, 'lobby', `${gameId} returns to lobby after its last round`);
    assert.equal(engine.state.results.length, rules.games[gameId].rounds, `${gameId} records every configured round exactly once`);
    assert.equal(engine.state.participants.P1.roundsPlayed, rules.games[gameId].rounds);
  }
});

test('all seven games accept correct inputs from every TouchService player zone', () => {
  const zoneIds = zones.players.map((zone) => zone.id);
  let nextTouchId = 10_000;
  const pointAt = (rect, col, row, columns, rows) => ({
    u: (rect.x + (col + 0.5) * rect.width / columns) / 640,
    v: (rect.y + (row + 0.5) * rect.height / rows) / 640
  });
  const tapBatch = (engine, pointsByZone) => {
    const events = pointsByZone.map(({ zoneId, u, v }) => p1TouchEvent(nextTouchId++, 'down', u, v, zoneId, engine));
    engine.handleTouchFrame(touchFrame(events, events.map((event) => event.id)));
    const releases = events.map((event) => ({ ...event, phase: 'up' }));
    engine.handleTouchFrame(touchFrame(releases, []));
  };
  const tapSharedPoint = (engine, rect, col, row, columns, rows) => {
    const point = pointAt(rect, col, row, columns, rows);
    tapBatch(engine, zoneIds.map((zoneId) => ({ zoneId, ...point })));
  };
  const tapNumericKey = (engine, key) => {
    const layout = rules.common.layout;
    if (engine.state.currentRound.gameId === 'cube_count') {
      const keys = rules.games.cube_count.numericKeypadKeys ?? layout.numericKeypadKeys;
      const index = key === 'confirm' ? 0 : keys.indexOf(key);
      assert.notEqual(index, -1, `cube numeric keypad includes ${key}`);
      tapBatch(engine, zoneIds.map((zoneId) => {
        const config = stationGameConfig('cube_count', rules.games.cube_count, engine.zoneById.get(zoneId), zoneIds.length);
        const target = key === 'confirm' ? config.numericConfirmRect : config.numericKeypadRect;
        const columns = key === 'confirm' ? 1 : rules.games.cube_count.numericKeypadColumns ?? layout.numericKeypadColumns;
        const rows = key === 'confirm' ? 1 : rules.games.cube_count.numericKeypadRows ?? layout.numericKeypadRows;
        const column = key === 'confirm' ? 0 : index % columns;
        const row = key === 'confirm' ? 0 : Math.floor(index / columns);
        return { zoneId, ...pointAt(target, column, row, columns, rows) };
      }));
      return;
    }
    const index = layout.numericKeypadKeys.indexOf(key);
    assert.notEqual(index, -1, `numeric keypad includes ${key}`);
    tapSharedPoint(engine, layout.numericKeypadRect ?? layout.interactiveRect, index % layout.numericKeypadColumns,
      Math.floor(index / layout.numericKeypadColumns), layout.numericKeypadColumns, layout.numericKeypadRows);
  };

  for (const gameId of GAME_IDS) {
    const engine = createEngine(gameId, { participants: zoneIds });
    const round = engine.state.currentRound;
    if (gameId === 'minesweeper') {
      const board = rules.games.minesweeper.boardRect;
      const col = 2, row = 1;
      tapSharedPoint(engine, board, col, row, round.question.cols, round.question.rows);
      for (const zoneId of zoneIds) assert.ok(round.players[zoneId].revealed.includes(2 + round.question.cols), zoneId);
      continue;
    }
    if (gameId === 'zero_sum_grid' || gameId === 'cube_count') {
      const answer = gameId === 'zero_sum_grid' ? round.question.answers.length : round.question.total;
      for (const digit of String(answer)) tapNumericKey(engine, digit);
      tapNumericKey(engine, 'confirm');
    } else if (gameId === 'solid_puzzle') {
      const config = rules.games[gameId];
      const columns = config.choiceGridColumns ?? 2, rows = config.choiceGridRows ?? 3;
      tapBatch(engine, zoneIds.map((zoneId) => {
        const order = round.players[zoneId].choiceOrder;
        const choiceIndex = order.indexOf(round.question.correctId);
        const point = pointAt(config.choiceGridRect, choiceIndex % columns,
          Math.floor(choiceIndex / columns), columns, rows);
        return { zoneId, ...point };
      }));
      tapSharedPoint(engine, rules.games[gameId].confirmRect, 0, 0, 1, 1);
    } else if (gameId === 'map_view') {
      tapBatch(engine, zoneIds.map((zoneId) => {
        const config = stationGameConfig('map_view', rules.games.map_view, engine.zoneById.get(zoneId), zoneIds.length);
        const row = round.question.correct.cell.charCodeAt(0) - 65;
        const column = Number(round.question.correct.cell.slice(1)) - 1;
        return { zoneId, ...pointAt(config.mazeMapRect, column, row, round.question.mapSize, round.question.mapSize) };
      }));
      tapBatch(engine, zoneIds.map((zoneId) => {
        const config = stationGameConfig('map_view', rules.games.map_view, engine.zoneById.get(zoneId), zoneIds.length);
        const heading = config.mazeHeadingButtons.find(item => item.heading === round.question.correct.heading);
        return { zoneId, u: (heading.rect.x + heading.rect.width / 2) / 640,
          v: (heading.rect.y + heading.rect.height / 2) / 640 };
      }));
      tapBatch(engine, zoneIds.map((zoneId) => {
        const config = stationGameConfig('map_view', rules.games.map_view, engine.zoneById.get(zoneId), zoneIds.length);
        return { zoneId, u: (config.mazeConfirmRect.x + config.mazeConfirmRect.width / 2) / 640,
          v: (config.mazeConfirmRect.y + config.mazeConfirmRect.height / 2) / 640 };
      }));
    } else if (gameId === 'memory_poker') {
      const config = rules.games.memory_poker;
      advance(engine, (config.communityRevealSeconds + config.memorySeconds) * 1_000);
      for (const cardIndex of [0, 1]) tapSharedPoint(engine, config.cardGridRect,
        cardIndex % config.memoryGridColumns, Math.floor(cardIndex / config.memoryGridColumns),
        config.memoryGridColumns, config.memoryGridRows);
      tapSharedPoint(engine, config.confirmRect, 0, 0, 1, 1);
      advance(engine, engine.state.currentRound.limitMs - engine.state.currentRound.elapsedMs);
    } else if (gameId === 'memory_sequence') {
      advance(engine, round.question.memorySeconds * 1_000);
      for (const number of Array.from({ length: round.question.count }, (_, index) => index + 1)) {
        const points = zoneIds.map((zoneId) => {
          const player = round.players[zoneId];
          const index = player.values.indexOf(number);
          return { zoneId, ...pointAt(rules.common.layout.interactiveRect,
            index % round.question.cols, Math.floor(index / round.question.cols),
            round.question.cols, round.question.rows) };
        });
        tapBatch(engine, points);
      }
    } else if (gameId === 'cup_shuffle') {
      advance(engine, answerAt(round.question) - round.elapsedMs);
      for (const index of round.question.solution) {
        const point = slotPoint(round.question.rows, index,
          stationGameConfig('cup_shuffle', rules.games.cup_shuffle, engine.zoneById.get(zoneIds[0]), zoneIds.length).cupExtra);
        tapBatch(engine, zoneIds.map((zoneId) => ({ zoneId, u: point.x / 640, v: point.y / 640 })));
      }
      tapBatch(engine, zoneIds.map((zoneId) => {
        return { zoneId, u: (cupConfirmRect.x + cupConfirmRect.width / 2) / 640,
          v: (cupConfirmRect.y + cupConfirmRect.height / 2) / 640 };
      }));
    } else if (gameId === 'slitherlink') {
      const { boardRect: rect } = rules.games.slitherlink;
      const { cols, rows } = round.question;
      for (const edge of round.question.solution) {
        const [[x1, y1], [x2, y2]] = edgeEndpoints(edge, cols, rows);
        const u = (rect.x + (x1 + x2) / 2 * rect.width / cols) / 640;
        const v = (rect.y + (y1 + y2) / 2 * rect.height / rows) / 640;
        tapBatch(engine, zoneIds.map((zoneId) => ({ zoneId, u, v })));
      }
    }

    assert.equal(engine.state.phase, 'round_results', `${gameId} settles after all eight zones answer`);
    assert.ok(engine.state.results[0].rows.every((row) => row.completed), `${gameId} records every zone as complete`);
  }
});

test('game engine reports normalized player inputs to the audit hook without raw coordinates', () => {
  const inputs = [];
  const engine = new GameEngine({ rules, zones, onSave() {}, onInput: (input) => inputs.push(input) });
  startReadySession(engine);
  engine.join('P1');
  engine.selectGame('zero_sum_grid');
  engine.confirmGameSelection();
  engine.startAfterTutorial();
  advance(engine, 3_000);
  engine.act('P1', { key: '4' });

  assert.equal(inputs.length, 1);
  assert.equal(inputs[0].sessionId, engine.state.sessionId);
  assert.equal(inputs[0].zoneId, 'P1');
  assert.equal(inputs[0].gameId, 'zero_sum_grid');
  assert.deepEqual(inputs[0].action, { key: '4' });
  assert.equal(Object.hasOwn(inputs[0], 'px'), false);
});

test('Texas-style five-card evaluation handles ace-low straights and ignores suits in ties', () => {
  const card = (rank, suit = '♣') => ({ rank, suit, label: `${rank}${suit}` });
  const wheel = [card(14, '♣'), card(2, '♦'), card(3, '♥'), card(4, '♠'), card(5, '♣')];
  const sixHigh = [card(2, '♦'), card(3, '♥'), card(4, '♠'), card(5, '♦'), card(6, '♥')];
  assert.deepEqual(evaluateFiveCardHand(wheel).key, [4, 5]);
  assert.ok(evaluateFiveCardHand(sixHigh).key[1] > evaluateFiveCardHand(wheel).key[1]);

  const samePairA = [card(14, '♣'), card(14, '♦'), card(13, '♣'), card(12, '♥'), card(2, '♣')];
  const samePairB = [card(14, '♥'), card(14, '♠'), card(13, '♠'), card(12, '♦'), card(2, '♥')];
  assert.deepEqual(evaluateFiveCardHand(samePairA).key, evaluateFiveCardHand(samePairB).key);
});

test('Texas five-card evaluator matches the exact category frequencies of all 52-card hands', () => {
  const suits = ['clubs', 'diamonds', 'hearts', 'spades'];
  const deck = Array.from({ length: 52 }, (_, index) => ({
    rank: Math.floor(index / suits.length) + 2,
    suit: suits[index % suits.length]
  }));
  const categoryCounts = Array(9).fill(0);

  for (let a = 0; a < 48; a++) {
    for (let b = a + 1; b < 49; b++) {
      for (let c = b + 1; c < 50; c++) {
        for (let d = c + 1; d < 51; d++) {
          for (let e = d + 1; e < 52; e++) {
            const hand = [deck[a], deck[b], deck[c], deck[d], deck[e]];
            categoryCounts[evaluateFiveCardHand(hand).category]++;
          }
        }
      }
    }
  }

  assert.deepEqual(categoryCounts, [
    1_302_540, // high card
    1_098_240, // one pair
    123_552,   // two pair
    54_912,    // three of a kind
    10_200,    // straight, excluding straight flush
    5_108,     // flush, excluding straight flush
    3_744,     // full house
    624,       // four of a kind
    40         // straight flush, including royal flushes
  ]);
});

test('Texas hand comparison keys use kickers for trips and two pair', () => {
  const hand = (ranks) => ranks.map((rank, index) => ({
    rank,
    suit: ['clubs', 'diamonds', 'hearts', 'spades', 'clubs'][index]
  }));

  assert.deepEqual(evaluateFiveCardHand(hand([13, 13, 13, 14, 10])).key, [3, 13, 14, 10]);
  assert.deepEqual(evaluateFiveCardHand(hand([13, 13, 13, 14, 9])).key, [3, 13, 14, 9]);
  assert.deepEqual(evaluateFiveCardHand(hand([10, 10, 8, 8, 14])).key, [2, 10, 8, 14]);
  assert.deepEqual(evaluateFiveCardHand(hand([10, 10, 8, 8, 12])).key, [2, 10, 8, 12]);
});

test('memory sequence ignores every black empty cell without changing hearts or progress', () => {
  const engine = createEngine('memory_sequence', { participants: ['P1', 'P2'] });
  const round = engine.state.currentRound;
  advance(engine, round.question.memorySeconds * 1_000);
  for (const id of ['P1', 'P2']) {
    const player = round.players[id];
    const first = player.values.indexOf(1);
    for (const progress of [0, 1]) {
      if (progress) engine.act(id, { index: first });
      const before = structuredClone(player);
      for (let repeat = 0; repeat < 4; repeat++) player.values.forEach((value, index) => {
        if (value === 0) engine.act(id, { index });
      });
      assert.deepEqual(player, before, 'black cells must not consume hearts, reset progress, or trigger feedback');
    }
    engine.act(id, { index: player.values.indexOf(3) });
    assert.equal(player.hearts, rules.games.memory_sequence.heartsPerRound - 1);
    assert.equal(player.progress, 1);
    assert.equal(player.bestProgress, 1);
    assert.equal(player.wrongCount, 1);
    advance(engine, Math.max(1, player.wrongUntilMs - round.elapsedMs));
    for (let value = player.progress + 1; value <= round.question.count; value++) engine.act(id, { index: player.values.indexOf(value) });
    assert.notEqual(player.doneAtMs, null);
  }
});

test('memory sequence keeps opened progress after an error and locks only for two seconds', () => {
  const engine = createEngine('memory_sequence');
  const player = engine.state.currentRound.players.P1;
  const values = player.values;
  const first = values.indexOf(1), second = values.indexOf(2), wrong = values.indexOf(1);
  advance(engine, engine.state.currentRound.question.memorySeconds * 1_000);

  engine.act('P1', { index: first });
  engine.act('P1', { index: second });
  assert.equal(player.progress, 2);
  engine.act('P1', { index: wrong });
  assert.equal(player.hearts, 2);
  assert.equal(player.progress, 2);
  assert.equal(player.bestProgress, 2);

  engine.act('P1', { index: first });
  assert.equal(player.progress, 2, 'input remains locked until two active seconds elapse');
  assert.equal(player.hearts, 2);
  advance(engine, rules.games.memory_sequence.wrongAnswerLockSeconds * 1_000);
  engine.act('P1', { index: player.values.indexOf(3) });
  assert.equal(player.progress, 3);
});

test('memory sequence exposes a changing wrong-press count for immediate visual feedback', () => {
  const engine = createEngine('memory_sequence');
  const player = engine.state.currentRound.players.P1;
  const wrong = player.values.indexOf(2);
  advance(engine, engine.state.currentRound.question.memorySeconds * 1_000);

  assert.equal(createStageSnapshot(engine, rules, zones).playerViews.P1.sequence.wrongCount, 0);
  engine.act('P1', { index: wrong });
  assert.equal(createStageSnapshot(engine, rules, zones).playerViews.P1.sequence.wrongCount, 1);
  advance(engine, rules.games.memory_sequence.wrongAnswerLockSeconds * 1_000);
  engine.act('P1', { index: wrong });
  assert.equal(createStageSnapshot(engine, rules, zones).playerViews.P1.sequence.wrongCount, 2,
    'each accepted mistake changes the stage structure so the red flash can replay');
});

test('pausing freezes the session and round clocks through the resume countdown', () => {
  const engine = createEngine('zero_sum_grid');
  advance(engine, 4_000);
  const sessionBefore = engine.state.sessionElapsedMs;
  const roundBefore = engine.state.currentRound.elapsedMs;
  engine.pause();
  assert.equal(engine.state.pauseInfo?.source, 'staff');
  assert.equal(engine.state.pauseInfo?.reason, '工作人員暫停');
  assert.equal(engine.state.notice, '工作人員暫停');
  advance(engine, 30_000);
  assert.equal(engine.state.sessionElapsedMs, sessionBefore);
  assert.equal(engine.state.currentRound.elapsedMs, roundBefore);

  engine.resume();
  advance(engine, rules.common.resumeCountdownSeconds * 1_000);
  assert.equal(engine.state.phase, 'playing');
  assert.equal(engine.state.sessionElapsedMs, sessionBefore);
  assert.equal(engine.state.currentRound.elapsedMs, roundBefore);
});

test('pausing during the resume countdown preserves the original resume target', () => {
  const engine = createEngine('zero_sum_grid');
  engine.pause();
  assert.equal(engine.state.resumeTarget, 'playing');
  engine.resume();
  advance(engine, 1_000);
  const sessionBefore = engine.state.sessionElapsedMs;
  const roundBefore = engine.state.currentRound.elapsedMs;

  engine.pause('遊戲畫面中斷');
  assert.equal(engine.state.pauseInfo?.source, 'staff');
  assert.equal(engine.state.pauseInfo?.reason, '遊戲畫面中斷');
  assert.equal(engine.state.phase, 'paused');
  assert.equal(engine.state.resumeTarget, 'playing');
  assert.equal(engine.state.countdownMs, null);
  advance(engine, 30_000);
  assert.equal(engine.state.sessionElapsedMs, sessionBefore);
  assert.equal(engine.state.currentRound.elapsedMs, roundBefore);

  engine.resume();
  advance(engine, rules.common.resumeCountdownSeconds * 1_000);
  assert.equal(engine.state.phase, 'playing');
  assert.equal(engine.state.sessionElapsedMs, sessionBefore);
  assert.equal(engine.state.currentRound.elapsedMs, roundBefore);
});

test('an accelerated 45-minute session survives a long pause and finishes its active round before final results', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(engine);
  engine.join('P1');
  // Include time spent picking a game so 45:00 falls inside play, not an inter-round screen.
  advance(engine, 5_000);

  let nextGameIndex = 0;
  const startNextGame = () => {
    const gameId = GAME_IDS[nextGameIndex++ % GAME_IDS.length];
    engine.selectGame(gameId);
    engine.confirmGameSelection();
    engine.startAfterTutorial();
  };

  startNextGame();
  advance(engine, rules.common.countdownSeconds * 1_000);
  advance(engine, 5_000);
  const elapsedBeforePause = engine.state.sessionElapsedMs;
  const roundBeforePause = engine.state.currentRound.elapsedMs;
  engine.pause();
  advance(engine, 10 * 60 * 1_000);
  assert.equal(engine.state.sessionElapsedMs, elapsedBeforePause);
  assert.equal(engine.state.currentRound.elapsedMs, roundBeforePause);

  engine.resume();
  advance(engine, rules.common.resumeCountdownSeconds * 1_000);
  assert.equal(engine.state.phase, 'playing');
  assert.equal(engine.state.sessionElapsedMs, elapsedBeforePause);
  assert.equal(engine.state.currentRound.elapsedMs, roundBeforePause);

  const sessionLimitMs = rules.common.sessionDurationSeconds * 1_000;
  let expiryObservedDuringPlay = false;
  let phaseSteps = 0;
  while (engine.state.phase !== 'final_results') {
    assert.ok(++phaseSteps < 1_000, 'the accelerated session must reach final results');
    if (engine.state.phase === 'lobby') {
      startNextGame();
    } else if (engine.state.phase === 'countdown') {
      advance(engine, engine.state.currentRound.countdownMs);
    } else if (engine.state.phase === 'playing') {
      const round = engine.state.currentRound;
      const remainingRoundMs = round.limitMs - round.elapsedMs;
      const remainingSessionMs = sessionLimitMs - engine.state.sessionElapsedMs;
      if (!engine.state.sessionExpired && remainingSessionMs > 0 && remainingSessionMs < remainingRoundMs) {
        advance(engine, remainingSessionMs);
        expiryObservedDuringPlay = engine.state.sessionExpired && engine.state.phase === 'playing';
      } else {
        advance(engine, remainingRoundMs);
      }
    } else if (engine.state.phase === 'round_results') {
      advance(engine, engine.state.resultRemainingMs);
    } else {
      assert.fail(`unexpected phase before final results: ${engine.state.phase}`);
    }
  }

  assert.equal(expiryObservedDuringPlay, true, 'the 45-minute limit is reached during an active game round');
  assert.equal(engine.state.sessionExpired, true);
  assert.ok(engine.state.sessionElapsedMs >= sessionLimitMs);
  assert.ok(engine.state.results.length > 0);
  assert.ok(new Set(engine.state.results.map((result) => result.gameId)).size >= 4,
    'the simulated session must run across multiple game sets before its 45-minute limit');
  assert.ok(engine.state.currentRound, 'the final view retains the last round snapshot');
  assert.equal(engine.state.currentRound.elapsedMs, engine.state.currentRound.limitMs);
  assert.equal(engine.state.results[0].roundId, engine.state.currentRound.id, 'the last round result is settled before final results');
  const finalStage = createStageSnapshot(engine, rules, zones);
  assert.equal(finalStage.currentRound.question, null, 'the public projection hides the retained question snapshot at final results');
});

test('session expiry during a game finishes that round and its results before final results', () => {
  const engine = createEngine('zero_sum_grid', { participants: ['P1', 'P2'] });
  const sessionLimit = rules.common.sessionDurationSeconds * 1_000;
  engine.state.sessionElapsedMs = sessionLimit - 1_000;
  engine.tick(1_000);

  assert.equal(engine.state.sessionExpired, true);
  assert.equal(engine.state.phase, 'playing');
  submitNumber(engine, 'P1', engine.state.currentRound.question.answers.length);
  assert.equal(engine.state.phase, 'round_results');
  advance(engine, rules.common.roundResultsSeconds * 1_000);
  assert.equal(engine.state.phase, 'final_results');
});

test('session expiry during the round countdown ends without starting the question', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(engine);
  engine.join('P1');
  engine.selectGame('zero_sum_grid');
  engine.confirmGameSelection();
  engine.startAfterTutorial();
  const sessionLimit = rules.common.sessionDurationSeconds * 1_000;
  engine.state.sessionElapsedMs = sessionLimit - 500;
  engine.tick(500);

  assert.equal(engine.state.phase, 'final_results');
  assert.equal(engine.state.currentRound, null);
  assert.equal(engine.state.results.length, 0);
});

test('704 player views face their users and keep the entrance clear', () => {
  const expectedRotation = {
    P1: 0, P2: 0, P3: 0, P4: 270, P5: 270, P6: 90, P7: 90, P8: 180
  };
  const expectedRects = {
    P1: { x: 704, y: 0, width: 640, height: 640 },
    P2: { x: 1344, y: 0, width: 640, height: 640 },
    P3: { x: 1984, y: 0, width: 640, height: 640 },
    P4: { x: 0, y: 704, width: 640, height: 640 },
    P5: { x: 0, y: 1344, width: 640, height: 640 },
    P6: { x: 2688, y: 704, width: 640, height: 640 },
    P7: { x: 2688, y: 1344, width: 640, height: 640 },
    P8: { x: 2048, y: 2048, width: 640, height: 640 }
  };
  const expectedFace = { P1: 0, P2: 0, P3: 0, P4: 1, P5: 1, P6: 3, P7: 3, P8: 4 };
  const reserved = zones.reservedRects.find((item) => item.id === 'entrance-clearance')?.rect;
  assert.ok(reserved, '704 entrance clearance is explicitly configured');
  const entranceFace = venue.faces.find((face) => face.name === 'Entrance');
  const cellSize = entranceFace.orientation === 'vertical' ? { width: 32, height: 16 } : { width: 16, height: 32 };
  const serviceRect = {
    x: entranceFace.originX,
    y: entranceFace.originY,
    width: entranceFace.colCount * cellSize.width,
    height: entranceFace.rowCount * cellSize.height
  };
  assert.deepEqual(reserved, {
    x: zones.canvas.width - serviceRect.y - serviceRect.height,
    y: serviceRect.x,
    width: serviceRect.height,
    height: serviceRect.width
  }, 'the reserved exit area is derived from the TouchService Entrance face');

  for (const zone of zones.players) {
    assert.equal(zone.rotationDegrees, expectedRotation[zone.id], `${zone.id} faces outward toward its player`);
    assert.deepEqual(zone.rect, expectedRects[zone.id], `${zone.id} matches the 180-degree-mapped 8-player plan`);
    assert.equal(zone.rect.width, 640, `${zone.id} is exactly 10 venue tiles wide`);
    assert.equal(zone.rect.height, 640, `${zone.id} is exactly 10 venue tiles high`);
    const overlapsEntrance = zone.rect.x < reserved.x + reserved.width &&
      zone.rect.x + zone.rect.width > reserved.x &&
      zone.rect.y < reserved.y + reserved.height &&
      zone.rect.y + zone.rect.height > reserved.y;
    assert.equal(overlapsEntrance, false, `${zone.id} stays outside the entrance clearance`);
    assert.ok(zone.rect.x % 32 === 0 && zone.rect.y % 32 === 0,
      `${zone.id} aligns to the 704 sensor-cell grid`);
    for (const source of zone.sources) {
      assert.notEqual(source.face, 5, `${zone.id} does not map controls onto the Entrance face`);
      assert.equal(source.face, expectedFace[zone.id], `${zone.id} uses its corresponding TouchService wall face`);
    }
    assert.equal(zone.sources.reduce((sum, source) => sum + source.width, 0), zone.rect.width,
      `${zone.id} input source widths cover its display region`);
    let nextX = zone.rect.x;
    for (const source of zone.sources) {
      assert.equal(source.x, nextX, `${zone.id} input slices stay contiguous with its display region`);
      assert.equal(source.y, zone.rect.y, `${zone.id} input slice top matches its display region`);
      assert.equal(source.height, zone.rect.height, `${zone.id} input slice height matches its display region`);
      nextX += source.width;
    }
  }

  for (let left = 0; left < zones.players.length; left++) {
    for (let right = left + 1; right < zones.players.length; right++) {
      const a = zones.players[left].rect, b = zones.players[right].rect;
      const overlaps = a.x < b.x + b.width && a.x + a.width > b.x &&
        a.y < b.y + b.height && a.y + a.height > b.y;
      assert.equal(overlaps, false, `${zones.players[left].id} and ${zones.players[right].id} do not overlap`);
    }
  }

  const zonesByWall = {
    oppositeLongWall: zones.players.filter((zone) => zone.rect.y === 0),
    leftWall: zones.players.filter((zone) => zone.rect.x === 0),
    rightWall: zones.players.filter((zone) => zone.rect.x === 2688),
    entranceSideAvailableWall: zones.players.filter((zone) => zone.rect.y === 2048)
  };
  assert.deepEqual(Object.fromEntries(Object.entries(zonesByWall).map(([wall, items]) => [wall, items.length])), {
    oppositeLongWall: 3, leftWall: 2, rightWall: 2, entranceSideAvailableWall: 1
  }, 'the eight player areas follow the plan after the agreed 180-degree mapping');

  const p8 = zones.players.find((zone) => zone.id === 'P8');
  assert.equal(p8.rect.x, reserved.x + reserved.width + 640,
    'P8 occupies the outer wall segment away from the entrance clearance');
  assert.equal(p8.rect.y, reserved.y, 'P8 shares the lower wall but stays outside the entrance face');
  assert.equal(p8.rect.x % 64, 0, 'P8 is aligned to the venue tile grid');
  const p1 = zones.players.find((zone) => zone.id === 'P1');
  const p3 = zones.players.find((zone) => zone.id === 'P3');
  const oppositeLongWall = { left: 640, right: 2688 };
  assert.equal(p1.rect.x, oppositeLongWall.left + 64,
    'the three-player group starts with an even 64 px wall margin');
  assert.equal(p3.rect.x + p3.rect.width, oppositeLongWall.right - 64,
    'the three-player group ends with an even 64 px wall margin');
  assert.equal(p8.rect.x - (reserved.x + reserved.width), 640,
    'the entrance-side player zone leaves a 640 px buffer after the entrance clearance');
});

test('all player-zone source segments map to the center of the correct facing view', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(engine);
  for (const zone of zones.players) engine.join(zone.id);
  assert.deepEqual(engine.touchCadPoint([320, 2_624]), { x: 704, y: 320 },
    'the diagnostic CAVE coordinate uses the same service-canvas rotation as hit testing');
  assert.equal(engine.touchCadPoint([Number.NaN, 2_624]), null);
  for (const zone of zones.players) {
    for (const source of zone.sources) {
      const cadX = source.x + source.width / 2;
      const cadY = source.y + source.height / 2;
      const result = engine.canvasPosition(source.face, [cadY, 3_328 - cadX]);
      const sourceU = source.uStart == null ? 0.5 : source.uStart + 0.5 * (source.uEnd - source.uStart);
      let expected = [sourceU, 0.5];
      if (zone.rotationDegrees === 90) expected = [0.5, 1 - sourceU];
      else if (zone.rotationDegrees === 180) expected = [1 - sourceU, 0.5];
      else if (zone.rotationDegrees === 270) expected = [0.5, sourceU];
      const sideways = zone.rotationDegrees === 90 || zone.rotationDegrees === 270;
      const orientedWidth = sideways ? zone.rect.height : zone.rect.width;
      const orientedHeight = sideways ? zone.rect.width : zone.rect.height;
      expected = [
        (expected[0] * orientedWidth - (orientedWidth - 640) / 2) / 640,
        (expected[1] * orientedHeight - (orientedHeight - 640) / 2) / 640
      ];

      assert.equal(result.zoneId, zone.id, `${zone.id} source face ${source.face}`);
      assert.ok(Math.abs(result.u - expected[0]) < 1e-9, `${zone.id} horizontal orientation`);
      assert.ok(Math.abs(result.v - expected[1]) < 1e-9, `${zone.id} vertical orientation`);
    }
  }
  const p1 = zones.players.find((zone) => zone.id === 'P1');
  assert.equal(engine.canvasPosition(0, [320, zones.canvas.width - (p1.rect.x - 2)]), null,
    'touches just outside the P1 area are ignored');
  assert.equal(engine.canvasPosition(5, [2_368, zones.canvas.width - 1_152]), null,
    'touches on the TouchService Entrance face are never assigned to a player');
});

test('CAVE player view corners and TouchService hits share the same orientation', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(engine);
  for (const zone of zones.players) engine.join(zone.id);
  const designSize = rules.common.layout.localDesignWidth;
  assert.equal(designSize, 640, 'the CAVE calibration uses the 640 px square player view');

  for (const zone of zones.players) {
    const { width, height } = zone.rect;
    const padX = (width - designSize) / 2;
    const padY = (height - designSize) / 2;
    for (const [u, v] of [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]]) {
      let x, y;
      if (zone.rotationDegrees === 0) {
        x = padX + u * designSize;
        y = padY + v * designSize;
      } else if (zone.rotationDegrees === 90) {
        x = (width + height) / 2 - padY - v * designSize;
        y = (height - width) / 2 + padX + u * designSize;
      } else if (zone.rotationDegrees === 180) {
        x = width - padX - u * designSize;
        y = height - padY - v * designSize;
      } else if (zone.rotationDegrees === 270) {
        x = (width - height) / 2 + padY + v * designSize;
        y = (height + width) / 2 - padX - u * designSize;
      } else {
        assert.fail(`${zone.id} has an unsupported CAVE orientation`);
      }

      const cadX = zone.rect.x + x;
      const cadY = zone.rect.y + y;
      const source = zone.sources.find((item) => item.x <= cadX && cadX < item.x + item.width &&
        item.y <= cadY && cadY < item.y + item.height);
      assert.ok(source, `${zone.id} view corner has a TouchService source`);
      const result = engine.canvasPosition(source.face, [cadY, zones.canvas.width - cadX]);
      assert.equal(result?.zoneId, zone.id, `${zone.id} corner maps back to itself`);
      assert.ok(Math.abs(result.u - u) < 1e-9, `${zone.id} corner horizontal hit alignment`);
      assert.ok(Math.abs(result.v - v) < 1e-9, `${zone.id} corner vertical hit alignment`);
    }
  }
});

test('every active head-count profile routes each TouchService source to its ordered player ID', () => {
  for (let count = 0; count <= 8; count++) {
    const engine = new GameEngine({ rules, zones, onSave() {} });
    startReadySession(engine);
    for (let player = 1; player <= count; player++) engine.join(`P${player}`);
    if (count > 0) {
      engine.selectGame('minesweeper');
      engine.confirmGameSelection();
    }
    if (count > 0) for (const zone of engine.zones) for (const source of zone.sources) {
      const cadX = source.x + source.width / 2;
      const cadY = source.y + source.height / 2;
      const result = engine.canvasPosition(source.face, [cadY, zones.canvas.width - cadX]);
      assert.equal(result?.zoneId, zone.id, `profile ${engine.layout.profileCount} maps ${zone.id}`);
      assert.ok(Math.abs(result.u - 0.5) < 1e-9);
      assert.ok(Math.abs(result.v - 0.5) < 1e-9);
    }
    assert.equal(engine.canvasPosition(5, [2_368, zones.canvas.width - 1_152]), null,
      'the entrance face remains outside every active input layout');
  }
});

test('stage projections keep active players active and withhold answer keys', () => {
  for (const gameId of GAME_IDS) {
    const engine = createEngine(gameId);
    const view = createStageSnapshot(engine, rules, zones);
    const player = view.playerViews.P1;

    assert.equal(player.done, false, `${gameId} starts unfinished`);
    assert.equal(player.eliminated, false, `${gameId} starts active`);
    assert.equal(view.currentRound.question?.correctId, undefined, `${gameId} hides the answer ID`);
    assert.equal(view.currentRound.question?.answers, undefined, `${gameId} hides computed answers`);
    assert.equal(Object.hasOwn(view.currentRound, 'seed'), false, `${gameId} never exposes the seed on the public stage`);
    assert.equal(Object.hasOwn(view.currentRound, 'questionId'), false, `${gameId} never exposes internal question metadata on the public stage`);
    if (gameId === 'minesweeper') assert.equal(view.currentRound.question.mines, undefined);
    if (gameId === 'memory_poker') {
      assert.equal(view.currentRound.question.community, null);
      assert.equal(view.currentRound.question.cards.length, 16);
      assert.equal(player.hand, undefined);
    }
    if (gameId === 'memory_sequence') {
      assert.equal(view.currentRound.question.variantPositions, undefined);
      assert.equal(player.sequence.values.filter((value) => value > 0).length, rules.games.memory_sequence.numberCountByRound[0]);
      advance(engine, engine.state.currentRound.question.memorySeconds * 1_000);
      const covered = createStageSnapshot(engine, rules, zones);
      assert.equal(covered.playerViews.P1.sequence.values.every((value) => value === 0), true);
    }
  }
});

test('stage snapshot exposes the active player template and output-only 4-player question panels', () => {
  const four = createEngine('zero_sum_grid', { participants: ['P1', 'P2', 'P3', 'P4'] });
  const fourView = createStageSnapshot(four, rules, zones);
  assert.equal(fourView.layout.profileCount, 4);
  assert.equal(fourView.layout.questionDisplayMode, 'player-panels');
  assert.equal(fourView.zones.length, 4);
  assert.equal(fourView.questionPanels.length, 4);
  assert.ok(fourView.questionPanels.every((panel, index) => panel.playerId === `P${index + 1}`));
  assert.ok(fourView.questionPanels.every((panel) => !Object.hasOwn(panel, 'sources')));

  const five = createEngine('zero_sum_grid', { participants: ['P1', 'P2', 'P3', 'P4', 'P5'] });
  const fiveView = createStageSnapshot(five, rules, zones);
  assert.equal(fiveView.layout.profileCount, 5);
  assert.equal(fiveView.layout.questionDisplayMode, 'player-panels');
  assert.equal(fiveView.zones.length, 5);
  assert.equal(fiveView.questionPanels.length, 1);
});

test('touch hit regions match the board, keypad, card and direct maze layouts', () => {
  const pointAt = (rect, col, row, columns, rows) => ({
    u: (rect.x + (col + 0.5) * rect.width / columns) / 640,
    v: (rect.y + (row + 0.5) * rect.height / rows) / 640
  });

  const mine = createEngine('minesweeper');
  const mineBoard = rules.games.minesweeper.boardRect;
  const anchor = 7;
  const { cols, rows } = mine.state.currentRound.question;
  const minePoint = pointAt(mineBoard, anchor % cols, Math.floor(anchor / cols), cols, rows);
  mine.coordinateAction('P1', minePoint.u, minePoint.v);
  assert.ok(mine.state.currentRound.players.P1.revealed.includes(anchor));
  const toolbar = rules.games.minesweeper.toolbarRect;
  const toolbarPoint = { u: 0.5, v: (toolbar.y + toolbar.height / 2) / 640 };
  mine.coordinateAction('P1', toolbarPoint.u, toolbarPoint.v);
  assert.equal(mine.state.currentRound.players.P1.mode, 'flag');

  const numeric = createEngine('zero_sum_grid');
  const correct = numeric.state.currentRound.question.answers.length;
  const wrong = (correct + 1) % 64;
  const keypad = rules.common.layout;
  const entryRect = keypad.numericEntryRect;
  numeric.coordinateAction('P1', (entryRect.x + entryRect.width / 2) / 640,
    (entryRect.y + entryRect.height / 2) / 640);
  assert.equal(numeric.state.currentRound.players.P1.entry, '', 'touches on the enlarged answer display do not become keypad input');
  const press = (key) => {
    const index = keypad.numericKeypadKeys.indexOf(key);
    assert.ok(index >= 0, `key ${key} is configured`);
    const point = pointAt(keypad.numericKeypadRect ?? keypad.interactiveRect, index % keypad.numericKeypadColumns,
      Math.floor(index / keypad.numericKeypadColumns), keypad.numericKeypadColumns, keypad.numericKeypadRows);
    numeric.coordinateAction('P1', point.u, point.v);
  };
  press('1'); press('2'); press('backspace');
  assert.equal(numeric.state.currentRound.players.P1.entry, '1');
  press('clear');
  assert.equal(numeric.state.currentRound.players.P1.entry, '');
  for (const digit of String(wrong)) press(digit);
  press('confirm');
  assert.equal(numeric.state.currentRound.players.P1.submissions, 1);

  const puzzle = createEngine('solid_puzzle');
  const choicePoint = pointAt(rules.games.solid_puzzle.choiceGridRect, 0, 0, 2, 3);
  puzzle.coordinateAction('P1', choicePoint.u, choicePoint.v);
  assert.equal(puzzle.state.currentRound.players.P1.selection, puzzle.state.currentRound.players.P1.choiceOrder[0]);

  const map = createEngine('map_view');
  const maze = map.state.currentRound.question;
  const mapConfig = stationGameConfig('map_view', rules.games.map_view, map.zoneById.get('P1'), 1);
  const row = maze.correct.cell.charCodeAt(0) - 65, column = Number(maze.correct.cell.slice(1)) - 1;
  const mapPoint = pointAt(mapConfig.mazeMapRect, column, row, maze.mapSize, maze.mapSize);
  map.coordinateAction('P1', mapPoint.u, mapPoint.v);
  const heading = mapConfig.mazeHeadingButtons.find(item => item.heading === maze.correct.heading);
  map.coordinateAction('P1', (heading.rect.x + heading.rect.width / 2) / 640, (heading.rect.y + heading.rect.height / 2) / 640);
  assert.deepEqual(map.state.currentRound.players.P1.selection, { cell: maze.correct.cell, heading: maze.correct.heading });

  const poker = createEngine('memory_poker');
  advance(poker, (rules.games.memory_poker.communityRevealSeconds + rules.games.memory_poker.memorySeconds) * 1_000);
  const cardPoint = pointAt(rules.games.memory_poker.cardGridRect, 0, 0, 4, 4);
  poker.coordinateAction('P1', cardPoint.u, cardPoint.v);
  assert.deepEqual(poker.state.currentRound.players.P1.selected, [0]);
  const pokerConfirm = pointAt(rules.games.memory_poker.confirmRect, 0, 0, 1, 1);
  poker.coordinateAction('P1', pokerConfirm.u, pokerConfirm.v);
  assert.equal(poker.state.currentRound.players.P1.locked, false, 'one card cannot be confirmed');
});

test('a TouchService reconnect can clear held contacts without generating an input', () => {
  const engine = createEngine('zero_sum_grid');
  engine.contacts.set('stale-touch', { zoneId: 'P1', u: 0.5, v: 0.5, started: 1 });
  engine.clearTouchContacts();
  assert.equal(engine.contacts.size, 0);
});

test('TouchService reconnect preserves joined players and settled scores until staff resumes', () => {
  const engine = createEngine('zero_sum_grid', { participants: ['P1', 'P2'] });
  const sessionId = engine.state.sessionId;
  completeRoundWithCorrectAnswer(engine);

  assert.equal(engine.state.phase, 'round_results');
  assert.equal(engine.state.participants.P1.totalPoints, 10);
  assert.equal(engine.state.participants.P1.roundsPlayed, 1);
  assert.equal(engine.state.participants.P2.totalPoints, 0);
  advance(engine, rules.common.roundResultsSeconds * 1_000);
  assert.equal(engine.state.phase, 'countdown');
  engine.cancelRound();
  assert.equal(engine.state.phase, 'lobby');

  const participantIds = [...engine.state.participantIds];
  const participantScores = Object.fromEntries(participantIds.map((id) => [id, {
    totalPoints: engine.state.participants[id].totalPoints,
    roundsPlayed: engine.state.participants[id].roundsPlayed
  }]));
  const sessionElapsedMs = engine.state.sessionElapsedMs;
  engine.contacts.set('held-before-disconnect', { zoneId: 'P1', u: 0.5, v: 0.5, started: 1 });

  engine.clearTouchContacts();
  engine.setInputStatus(false, 'TouchService 已中斷，正在重新連線');
  assert.equal(engine.state.phase, 'paused');
  assert.equal(engine.state.pauseInfo?.source, 'touch-service');
  assert.match(engine.state.notice, /^【系統異常】/);
  assert.equal(engine.state.resumeTarget, 'lobby');
  assert.equal(engine.contacts.size, 0);
  assert.equal(engine.state.sessionId, sessionId);
  assert.deepEqual(engine.state.participantIds, participantIds);
  assert.deepEqual(Object.fromEntries(participantIds.map((id) => [id, {
    totalPoints: engine.state.participants[id].totalPoints,
    roundsPlayed: engine.state.participants[id].roundsPlayed
  }])), participantScores);

  engine.setInputStatus(true, 'TouchService 已重新連線');
  assert.equal(engine.state.phase, 'paused', 'reconnection must not resume the session automatically');
  advance(engine, 10_000);
  assert.equal(engine.state.sessionElapsedMs, sessionElapsedMs, 'session time stays frozen while awaiting staff');
  engine.resume();
  advance(engine, rules.common.resumeCountdownSeconds * 1_000);

  assert.equal(engine.state.phase, 'lobby');
  assert.deepEqual(engine.state.participantIds, participantIds);
  assert.deepEqual(Object.fromEntries(participantIds.map((id) => [id, {
    totalPoints: engine.state.participants[id].totalPoints,
    roundsPlayed: engine.state.participants[id].roundsPlayed
  }])), participantScores);
  engine.join('P3');
  assert.deepEqual(engine.state.participantIds, ['P1', 'P2', 'P3']);
  assert.equal(engine.state.participants.P1.totalPoints, 10);
});

test('TouchService down events submit one tap immediately and up only releases it', () => {
  const engine = createEngine('minesweeper');
  const question = engine.state.currentRound.question;
  const board = rules.games.minesweeper.boardRect;
  const col = 3, row = 2;
  const u = (board.x + (col + 0.5) * board.width / question.cols) / 640;
  const v = (board.y + (row + 0.5) * board.height / question.rows) / 640;
  const down = p1TouchEvent(41, 'down', u, v, 'P1', engine);
  engine.handleTouchFrame(touchFrame([down], [41]));
  const player = engine.state.currentRound.players.P1;
  const revealedAfterDown = [...player.revealed];
  assert.ok(revealedAfterDown.includes(col + row * question.cols));

  engine.handleTouchFrame(touchFrame([p1TouchEvent(41, 'up', u, v, 'P1', engine)], []));
  assert.deepEqual(player.revealed, revealedAfterDown);
});

test('long-pressing an unjoined answer zone cannot add a player', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(engine);
  const down = p1TouchEvent(51, 'down', 0.5, 0.5);
  engine.handleTouchFrame(touchFrame([down], [51]));
  assert.equal(engine.state.participants.P1, undefined);

  engine.contacts.get('51').started -= 60_000;
  engine.handleTouchFrame(touchFrame([p1TouchEvent(51, 'up', 0.5, 0.5)], []));
  engine.coordinateAction('P1', 0.5, 0.5, 60_000);
  assert.equal(engine.state.participants.P1, undefined);
  assert.deepEqual(engine.state.participantIds, []);
});

test('only the staff join operation can add a player from the lobby', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(engine);
  engine.handleTouchFrame(touchFrame([p1TouchEvent(57, 'down', 0.5, 0.5)], [57]));
  engine.contacts.get('57').started -= 60_000;
  engine.handleTouchFrame(touchFrame([p1TouchEvent(57, 'up', 0.5, 0.5)], []));
  assert.deepEqual(engine.state.participantIds, []);

  engine.joinFromZone('P1');
  assert.deepEqual(engine.state.participantIds, ['P1']);
});

test('players cannot join by touching a wall, and tutorial holds are limited to the shared floor button', () => {
  const join = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(join);
  join.handleTouchFrame(touchFrame([p1TouchEvent(52, 'down', 0.5, 0.5, 'P1', join)], [52]));
  join.contacts.get('52').started -= 60_000;
  join.handleTouchFrame(touchFrame([p1TouchEvent(52, 'move', 0.5, 0.5, 'P2', join)], [52]));
  join.handleTouchFrame(touchFrame([p1TouchEvent(52, 'move', 0.5, 0.5, 'P1', join)], [52]));
  join.handleTouchFrame(touchFrame([p1TouchEvent(52, 'up', 0.5, 0.5, 'P1', join)], []));
  assert.deepEqual(join.state.participantIds, [], 'touches across unjoined areas never add players');

  const ready = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(ready);
  ready.join('P1');
  ready.selectGame('minesweeper');
  ready.confirmGameSelection();
  ready.handleTouchFrame(touchFrame([p1TouchEvent(53, 'down', 0.5, 0.7, 'P1', ready)], [53]));
  ready.contacts.get('53').started -= rules.common.readyHoldSeconds * 1_000 + 200;
  ready.handleTouchFrame(touchFrame([p1TouchEvent(53, 'up', 0.5, 0.9, 'P1', ready)], []));
  assert.equal(ready.state.participants.P1.ready, false, 'releasing outside the ready control cannot ready the player');
  assert.equal(ready.state.phase, 'tutorial');

  ready.handleTouchFrame(touchFrame([floorTouchEvent(54, 'down', 0.1, 0.85)], [54]));
  ready.contacts.get('54').started -= rules.common.readyHoldSeconds * 1_000 + 200;
  ready.handleTouchFrame(touchFrame([floorTouchEvent(54, 'up', 0.1, 0.85)], []));
  assert.equal(ready.state.phase, 'tutorial', 'floor touches outside the single shared button do nothing');
});

test('hold gestures are cancelled by a flow change even if the same phase returns before release', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(engine);
  engine.join('P1');
  engine.selectGame('minesweeper');
  engine.confirmGameSelection();

  engine.handleTouchFrame(touchFrame([floorTouchEvent(54, 'down', 0.5, 0.5)], [54]));
  engine.contacts.get('54').started -= rules.common.readyHoldSeconds * 1_000 + 200;
  engine.returnToLobby();
  engine.selectGame('minesweeper');
  engine.confirmGameSelection();
  engine.handleTouchFrame(touchFrame([floorTouchEvent(54, 'up', 0.5, 0.5)], []));

  assert.equal(engine.state.phase, 'tutorial');
  assert.equal(engine.state.participants.P1.ready, false,
    'a held contact from an earlier tutorial cannot ready a new tutorial instance');
});

test('staff joins a player, who can choose, prepare, start and answer through TouchService frames', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(engine);
  engine.joinFromZone('P1');

  engine.handleTouchFrame(touchFrame([menuTouchEvent(82, 'down', 0.5, 0.6, 'P1', engine)], [82]));
  assert.equal(engine.state.phase, 'game_preview');
  assert.equal(engine.state.selectedGame, 'minesweeper');
  const confirmZone = engine.menuZones[engine.gameOrder.indexOf(engine.state.selectedGame)];
  engine.handleTouchFrame(touchFrame([menuTouchEvent(83, 'down', 0.25, 0.6, confirmZone.id, engine)], [83]));
  assert.equal(engine.state.phase, 'tutorial');

  const readyPoint = { u: 0.5, v: 0.5 };
  engine.handleTouchFrame(touchFrame([floorTouchEvent(84, 'down', readyPoint.u, readyPoint.v)], [84]));
  engine.contacts.get('84').started -= rules.common.readyHoldSeconds * 1_000 + 200;
  engine.handleTouchFrame(touchFrame([floorTouchEvent(84, 'up', readyPoint.u, readyPoint.v)], []));
  assert.equal(engine.state.phase, 'countdown');
  advance(engine, rules.common.countdownSeconds * 1_000);
  assert.equal(engine.state.phase, 'playing');

  const board = rules.games.minesweeper.boardRect;
  const question = engine.state.currentRound.question;
  const u = (board.x + (2 + 0.5) * board.width / question.cols) / 640;
  const v = (board.y + (1 + 0.5) * board.height / question.rows) / 640;
  engine.handleTouchFrame(touchFrame([p1TouchEvent(85, 'down', u, v, 'P1', engine)], [85]));
  assert.ok(engine.state.currentRound.players.P1.revealed.includes(2 + question.cols));
});

test('lobby offers random selection and rejects conflicting choices from the same input batch', () => {
  const createLobby = () => {
    const engine = new GameEngine({ rules, zones, onSave() {} });
    startReadySession(engine);
    engine.join('P1');
    engine.join('P2');
    return engine;
  };
  const optionTouch = (engine, index, id, phase = 'down') =>
    menuTouchEvent(id, phase, 0.5, 0.6, engine.menuZones[index].id, engine);
  const empty = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(empty);
  empty.handleTouchFrame(touchFrame([optionTouch(empty, 0, 70)], [70]));
  assert.equal(empty.state.phase, 'lobby', 'the shared menu waits for at least one staff-added player');
  assert.equal(empty.snapshot().menuZones.length, 9, 'all fixed wall menu surfaces remain available as one room-wide menu');

  const fixedMenu = createLobby();
  for (const [index, zone] of fixedMenu.menuZones.entries()) {
    const touch = menuTouchEvent(700 + index, 'down', 0.5, 0.6, zone.id, fixedMenu);
    assert.equal(fixedMenu.canvasPosition(touch.face, touch.px)?.zoneId, zone.id,
      `shared menu surface ${zone.id} maps to its fixed wall position`);
  }
  assert.equal(fixedMenu.canvasPosition(5, [2_368, zones.canvas.width - 1_152]), null,
    'shared menu input never covers the entrance face');

  const conflict = createLobby();
  conflict.handleTouchFrame(touchFrame([
    optionTouch(conflict, 0, 71),
    optionTouch(conflict, 1, 72)
  ], [71, 72]));
  assert.equal(conflict.state.phase, 'lobby');
  assert.equal(conflict.state.selectedGame, null);
  assert.match(conflict.state.notice, /共同選擇一款/);

  const shared = createLobby();
  shared.handleTouchFrame(touchFrame([
    optionTouch(shared, 0, 73),
    optionTouch(shared, 0, 74)
  ], [73, 74]));
  assert.equal(shared.state.phase, 'game_preview');
  assert.equal(shared.state.selectedGame, 'minesweeper');

  const selectedWall = shared.menuZones[shared.gameOrder.indexOf(shared.state.selectedGame)];
  assert.equal(shared.gamePreviewActionAt(selectedWall.id, 0.25, 0.6), 'confirm');
  assert.equal(shared.gamePreviewActionAt(selectedWall.id, 0.75, 0.6), 'cancel');
  assert.equal(shared.gamePreviewActionAt(selectedWall.id, 0.40, 0.6), 'confirm', 'the enlarged confirm edge is interactive');
  assert.equal(shared.gamePreviewActionAt(selectedWall.id, 0.60, 0.6), 'cancel', 'the enlarged cancel edge is interactive');
  assert.equal(shared.gamePreviewActionAt(selectedWall.id, 0.40, 0.75), null, 'outside the enlarged circle stays inactive');
  assert.equal(shared.gamePreviewActionAt(shared.menuZones[1].id, 0.25, 0.6), null,
    'preview controls appear only on the selected game wall');
  assert.equal(shared.gamePreviewActionAt(selectedWall.id, 0.5, 0.6), null,
    'the darkened mask outside both circular buttons is not interactive');
  shared.coordinateAction('FLOOR', 0.25, 0.82);
  assert.equal(shared.state.phase, 'game_preview', 'the floor no longer confirms the selected game');
  shared.handleTouchFrame(touchFrame([menuTouchEvent(78, 'down', 0.25, 0.6, selectedWall.id, shared)], [78]));
  assert.equal(shared.state.phase, 'tutorial', 'the selected wall circle confirms the game before the tutorial begins');

  const secondWallGame = createLobby();
  const inactiveMenuIndex = secondWallGame.gameOrder.findIndex((_, index) =>
    !secondWallGame.zones.some((zone) => zone.id === secondWallGame.menuZones[index]?.id));
  assert.ok(inactiveMenuIndex >= 0, 'the active player layout leaves fixed menu surfaces for non-player walls');
  const inactiveMenuZone = secondWallGame.menuZones[inactiveMenuIndex];
  secondWallGame.handleTouchFrame(touchFrame([optionTouch(secondWallGame, inactiveMenuIndex, 79)], [79]));
  assert.equal(secondWallGame.state.selectedGame, secondWallGame.gameOrder[inactiveMenuIndex]);
  assert.equal(secondWallGame.zones.some((zone) => zone.id === inactiveMenuZone.id), false,
    `${inactiveMenuZone.id} is a menu wall outside the active player positions`);
  const secondWallConfirm = menuTouchEvent(80, 'down', 0.25, 0.6, inactiveMenuZone.id, secondWallGame);
  assert.equal(secondWallGame.canvasPosition(secondWallConfirm.face, secondWallConfirm.px)?.zoneId, inactiveMenuZone.id,
    'preview input continues to use all eight fixed menu walls');
  secondWallGame.handleTouchFrame(touchFrame([secondWallConfirm], [80]));
  assert.equal(secondWallGame.state.phase, 'tutorial');

  const noPlayerLobby = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(noPlayerLobby);
  noPlayerLobby.handleTouchFrame(touchFrame([optionTouch(noPlayerLobby, 2, 75)], [75]));
  noPlayerLobby.handleTouchFrame(touchFrame([optionTouch(noPlayerLobby, 2, 75, 'up')], []));
  assert.deepEqual(noPlayerLobby.state.participantIds, []);
  noPlayerLobby.joinFromZone('P1');
  noPlayerLobby.handleTouchFrame(touchFrame([optionTouch(noPlayerLobby, 2, 76)], [76]));
  assert.deepEqual(noPlayerLobby.state.participantIds, ['P1']);
  assert.equal(noPlayerLobby.state.selectedGame, 'cube_count');
  assert.equal(noPlayerLobby.state.phase, 'game_preview');

  const random = createLobby();
  random.handleTouchFrame(touchFrame([optionTouch(random, 8, 77)], [77]));
  assert.equal(random.state.phase, 'game_preview');
  assert.ok(GAME_IDS.includes(random.state.selectedGame));
  assert.match(random.state.notice, /隨機抽中/);
  const randomSelectionWall = random.menuZones[random.gameOrder.indexOf(random.state.selectedGame)];
  assert.equal(random.state.randomSelection.spinning, true);
  random.coordinateAction(randomSelectionWall.id, 0.25, 0.6);
  assert.equal(random.state.phase, 'game_preview', 'touches cannot skip the roulette');
  assert.throws(() => random.confirmGameSelection(), /隨機抽選中/);
  advance(random, 2799);
  assert.equal(random.state.randomSelection.spinning, true);
  advance(random, 1);
  assert.equal(random.state.randomSelection.spinning, false);
  random.coordinateAction(randomSelectionWall.id, 0.25, 0.6);
  assert.equal(random.state.phase, 'tutorial', 'the drawn game wall hosts the confirmation control');
});

test('game preview can be cancelled, and one player can complete the shared tutorial', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(engine);
  engine.join('P1');
  engine.join('P2');

  engine.selectGame('memory_poker');
  assert.equal(engine.state.phase, 'game_preview');
  const selectedWall = engine.menuZones[engine.gameOrder.indexOf('memory_poker')];
  engine.coordinateAction(selectedWall.id, 0.75, 0.6);
  assert.equal(engine.state.phase, 'lobby', 'cancel returns to the game menu');
  assert.equal(engine.state.selectedGame, null);

  engine.selectGame('memory_poker');
  engine.coordinateAction(selectedWall.id, 0.25, 0.6);
  assert.equal(engine.state.phase, 'tutorial', 'the circular control on the selected wall opens the fixed tutorial');
  engine.coordinateAction('P1', 0.5, 0.85, 5_000);
  assert.equal(engine.state.phase, 'tutorial', 'player walls no longer expose separate tutorial-complete buttons');
  engine.handleTouchFrame(touchFrame([floorTouchEvent(86, 'down', 0.5, 0.5)], [86]));
  engine.contacts.get('86').started -= rules.common.readyHoldSeconds * 1_000 + 200;
  engine.handleTouchFrame(touchFrame([floorTouchEvent(86, 'up', 0.5, 0.5)], []));
  assert.equal(engine.state.phase, 'countdown', 'one completed tutorial hold starts the three-second countdown');
  assert.equal(engine.state.currentRound.gameId, 'memory_poker');
  assert.deepEqual(engine.state.currentRound.participantIds, ['P1', 'P2'], 'one shared floor hold prepares every player');
});

test('two controls touched in one player zone batch are rejected together', () => {
  const engine = createEngine('minesweeper');
  const question = engine.state.currentRound.question;
  const board = rules.games.minesweeper.boardRect;
  const anchorCol = 2, anchorRow = 2;
  const anchorU = (board.x + (anchorCol + 0.5) * board.width / question.cols) / 640;
  const anchorV = (board.y + (anchorRow + 0.5) * board.height / question.rows) / 640;
  const otherU = (board.x + 0.5 * board.width / question.cols) / 640;
  const otherV = (board.y + 0.5 * board.height / question.rows) / 640;
  engine.handleTouchFrame(touchFrame([
    p1TouchEvent(61, 'down', anchorU, anchorV, 'P1', engine),
    p1TouchEvent(62, 'down', otherU, otherV, 'P1', engine)
  ], [61, 62]));

  assert.deepEqual(engine.state.currentRound.players.P1.revealed, []);
  assert.match(engine.state.notice, /同時觸碰多個按鍵/);
});

for (const phase of ['game_preview', 'tutorial', 'countdown', 'playing', 'round_results', 'paused', 'resume_countdown']) {
  test(`return to lobby from ${phase} preserves standings and starts the next game cleanly`, () => {
    const engine = createEngine('cube_count', { participants: ['P1', 'P2', 'P3'] });
    submitNumber(engine, 'P1', engine.state.currentRound.question.total);
    engine.tick(100);
    submitNumber(engine, 'P2', engine.state.currentRound.question.total);
    engine.finishRound('deadline');
    assert.equal(engine.state.phase, 'round_results');
    const rankings = engine.finalRankings();
    assert.ok(rankings[0].score > 0);
    const results = structuredClone(engine.state.results);
    const sessionId = engine.state.sessionId;
    if (phase !== 'round_results') {
      engine.returnToLobby();
      engine.selectGame('zero_sum_grid');
      if (phase !== 'game_preview') engine.confirmGameSelection();
      if (!['game_preview', 'tutorial'].includes(phase)) engine.startAfterTutorial();
      if (['playing', 'paused', 'resume_countdown'].includes(phase)) advance(engine, 3_000);
      if (['paused', 'resume_countdown'].includes(phase)) engine.pause();
      if (phase === 'resume_countdown') engine.resume();
    }
    assert.equal(engine.state.phase, phase);
    const elapsed = engine.state.sessionElapsedMs;
    engine.returnToLobby();
    assert.equal(engine.state.phase, 'lobby');
    assert.equal(engine.state.sessionId, sessionId);
    assert.equal(engine.state.sessionElapsedMs, elapsed);
    assert.deepEqual(engine.finalRankings(), rankings);
    assert.deepEqual(engine.state.results, results);
    assert.deepEqual(engine.state.participantIds, ['P1', 'P2', 'P3']);
    assert.equal(engine.state.currentRound, null);
    assert.equal(engine.state.resumeTarget, null);
    assert.equal(engine.state.pauseInfo, null);
    assert.equal(engine.contacts.size, 0);
    assert.ok(Object.values(engine.state.participants).every((p) => !p.ready));
    engine.tick(6_000);
    assert.equal(engine.state.phase, 'lobby', 'stale countdowns must not start another round');
    const restored = new GameEngine({ rules, zones, initialState: structuredClone(engine.state), onSave() {} });
    assert.equal(restored.state.phase, 'lobby');
    assert.deepEqual(restored.finalRankings(), rankings);
    engine.selectGame('cube_count');
    engine.confirmGameSelection();
    engine.startAfterTutorial();
    advance(engine, 3_000);
    assert.equal(engine.state.currentRound.round, 1);
    assert.deepEqual(engine.finalRankings(), rankings);
  });
}

test('return to lobby rejects inactive and expired sessions without changing scores', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  assert.throws(() => engine.returnToLobby(), /進行中的場次/);
  startReadySession(engine);
  assert.throws(() => engine.returnToLobby(), /進行中的場次/);
  engine.join('P1');
  engine.selectGame('cube_count');
  engine.state.sessionElapsedMs = rules.common.sessionDurationSeconds * 1000;
  const before = structuredClone(engine.state);
  assert.throws(() => engine.returnToLobby(), /場次時間已到/);
  assert.deepEqual(engine.state, before);
  engine.endSession();
  assert.throws(() => engine.returnToLobby(), /進行中的場次/);
});

test('normal stage mouse input selects any shared wall and handles real-duration holds and cancelled drags', () => {
  let now = 0;
  const engine = new GameEngine({ rules, zones, clock: () => now, onSave() {} });
  startReadySession(engine);
  engine.join('P1');
  const mouse = (event, revision = engine.phaseRevision) => handleMouseInput(engine, { ...event, phaseRevision: revision }, 'test');
  const choice = menuTouchEvent(1, 'down', 0.5, 0.6, 'P3', engine);
  mouse(choice);
  assert.equal(engine.state.selectedGame, engine.gameOrder[2], 'unoccupied walls remain usable in the shared menu');
  mouse(menuTouchEvent(1, 'down', 0.25, 0.6, 'P3', engine));
  // Release before another press; one mouse has one active contact.
  mouse({ phase: 'cancel' });
  mouse(menuTouchEvent(1, 'down', 0.25, 0.6, 'P3', engine));
  assert.equal(engine.state.phase, 'tutorial');
  mouse({ phase: 'cancel' });
  const hold = floorTouchEvent(1, 'down', 0.5, 0.5);
  engine.touchReleaseTimeoutMs = 170;
  mouse(hold); now += 500; mouse({ ...hold, phase: 'up' });
  assert.equal(engine.state.phase, 'tutorial', 'short clicks do not complete teaching');
  mouse(hold); now += 1500;
  mouse(floorTouchEvent(1, 'move', 0.1, 0.3));
  mouse({ ...hold, phase: 'up' });
  assert.equal(engine.state.phase, 'tutorial', 'dragging out cancels a hold');
  mouse(hold); now += rules.common.readyHoldSeconds * 1000;
  mouse({ ...hold, phase: 'up' });
  assert.equal(engine.state.phase, 'countdown', 'mouse holds have no physical release-delay subtraction');
  assert.equal(engine.touchReleaseTimeoutMs, 170);
});

test('mouse input hits numeric keys across player layouts and ignores stale phases', () => {
  for (const count of [1, 4, 5, 6, 7, 8]) {
    const engine = createEngine('cube_count', { participants: Array.from({ length: count }, (_, i) => `P${i + 1}`) });
    for (const zoneId of engine.state.participantIds) {
      const layout = {...rules.common.layout,...stationGameConfig('cube_count',rules.games.cube_count,engine.zoneById.get(zoneId),count)}, rect=layout.numericKeypadRect;
      const index = layout.numericKeypadKeys.indexOf('7');
      const u = (rect.x + (index % layout.numericKeypadColumns + 0.5) * rect.width / layout.numericKeypadColumns) / 640;
      const v = (rect.y + (Math.floor(index / layout.numericKeypadColumns) + 0.5) * rect.height / layout.numericKeypadRows) / 640;
      const event = p1TouchEvent(1, 'down', u, v, zoneId, engine);
      handleMouseInput(engine, { ...event, phaseRevision: engine.phaseRevision }, 'test');
      handleMouseInput(engine, { ...event, phase: 'up', phaseRevision: engine.phaseRevision }, 'test');
      assert.equal(engine.state.currentRound.players[zoneId].entry, '7', `${count} players / ${zoneId}`);
    }
    const revision = engine.phaseRevision;
    engine.returnToLobby();
    handleMouseInput(engine, { ...menuTouchEvent(1, 'down', 0.5, 0.6, 'P1', engine), phaseRevision: revision }, 'test');
    assert.equal(engine.state.phase, 'lobby');
    assert.throws(() => handleMouseInput(engine, { phase: 'down', px: [NaN, 1], phaseRevision: engine.phaseRevision }, 'test'), /位置/);
  }
});

function exitTouchEvent(id, phase, action, u = 0.5) {
  const r = zones.sharedExitControl.rect;
  const button = EXIT_BUTTONS[action];
  const v = button.y + button.height / 2;
  const rotated = zones.sharedExitControl.rotationDegrees === 180;
  return { id, phase, face: zones.sharedExitControl.face,
    px: [r.y + (rotated ? 1 - v : v) * r.height, 3328 - (r.x + (rotated ? 1 - u : u) * r.width)] };
}

test('east small wall requires a continuous two-second hold, adds once and stops at ten', () => {
  let now=1000;const engine = new GameEngine({ rules, zones, clock:()=>now, onSave() {} });
  engine.setInputStatus(true, 'test');
  engine.startSession();
  const press = exitTouchEvent(901, 'down', 'request');
  assert.equal(engine.canvasPosition(6, press.px).zoneId, EXIT_CONTROL_ZONE);
  engine.coordinateAction(EXIT_CONTROL_ZONE, .5, .1);
  assert.equal(engine.state.participantIds.length, 4, 'portrait is not the add button');
  engine.handleTouchFrame(touchFrame([press], [901]));
  now+=500;engine.handleTouchFrame(touchFrame([{...press,phase:'up'}],[]));
  assert.equal(engine.state.participantIds.length,4,'quick tap does not join');
  engine.handleTouchFrame(touchFrame([press],[901]));
  now+=1000;engine.handleTouchFrame(touchFrame([{...press,phase:'move',px:[0,0]}],[901]));
  now+=1500;engine.handleTouchFrame(touchFrame([{...press,phase:'up'}],[]));
  assert.equal(engine.state.participantIds.length,4,'sliding away cancels the hold');
  engine.handleTouchFrame(touchFrame([press],[901]));
  now+=1999;engine.tick();assert.equal(engine.state.participantIds.length,4);
  now+=1+engine.touchReleaseTimeoutMs;engine.tick();
  now+=2500;engine.tick();
  assert.equal(engine.state.participantIds.length,5,'one addition even before release');
  engine.handleTouchFrame(touchFrame([{ ...press, phase: 'up' }], []));
  assert.equal(engine.state.participants.P5.name, '高斯');
  assert.equal(engine.state.participantIds.length, 5, 'holding and releasing does not add twice');
  const touches = [902, 903].map(id => exitTouchEvent(id, 'down', 'request'));
  engine.handleTouchFrame(touchFrame(touches, [902, 903]));
  now+=2300+engine.touchReleaseTimeoutMs;engine.tick();
  engine.handleTouchFrame(touchFrame(touches.map(touch => ({ ...touch, phase: 'up' })), []));
  assert.equal(engine.state.participantIds.length, 6, 'multiple fingers on the same button add one player');
  for (let i = 0; i < 5; i++) {
    for (const phase of ['down','up']) {if (phase==='up') now+=2000;handleMouseInput(engine,
      { ...exitTouchEvent(1, phase, 'request'), phaseRevision: engine.phaseRevision }, 'roster-test');}
  }
  assert.deepEqual(Object.values(engine.state.participants).map(player => player.name), SCIENTISTS.map(scientist => scientist.name));
  assert.equal(engine.state.phase, 'lobby');
  assert.equal(engine.state.exitConfirmation, null);
});

test('east small wall exit rejects the old wall and reverses touch coordinates to match its text', () => {
  const engine = createEngine('cube_count');
  assert.equal(engine.canvasPosition(0, [320, 3328 - 672]), null);
  const point = exitTouchEvent(1, 'down', 'confirm', 0.25);
  const mapped = engine.canvasPosition(6, point.px);
  assert.equal(mapped.zoneId, EXIT_CONTROL_ZONE);
  assert.equal(mapped.u, 0.25);
  assert.equal(mapped.v, EXIT_BUTTONS.confirm.y + EXIT_BUTTONS.confirm.height / 2);
  assert.equal(engine.canvasPosition(5, point.px), null);
});

test('tutorial circle reports hold duration and cancels on leaving the circle, release or mouse blur', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(engine); engine.join('P1'); engine.selectGame('minesweeper'); engine.confirmGameSelection();
  let now = 0; engine.clock = () => now; engine.lastTick = now;
  engine.touchReleaseTimeoutMs = 170;
  const send = (phase, u, v) => engine.handleTouchFrame(touchFrame([floorTouchEvent(91, phase, u, v)], phase === 'up' ? [] : [91]));
  send('down', 0.5, 0.5); now = 670;
  assert.deepEqual(engine.snapshot().tutorialHold, { active: true, heldMs: 670, requiredMs: rules.common.readyHoldSeconds * 1000 });
  send('move', 0.37, 0.31); // Inside the circle's bounding box, outside its round boundary.
  assert.equal(engine.snapshot().tutorialHold.active, false);
  send('move', 0.5, 0.5); now = 4000; send('up', 0.5, 0.5);
  assert.equal(engine.state.phase, 'tutorial', 'moving back into the circle cannot restore a cancelled hold');
  send('down', 0.5, 0.85); now += 2000; send('up', 0.5, 0.85);
  assert.equal(engine.state.phase, 'tutorial', 'the previous rectangular button is no longer interactive');
  const mouse = (phase) => handleMouseInput(engine, { ...floorTouchEvent(1, phase, 0.5, 0.5), phaseRevision: engine.phaseRevision }, 'progress-test');
  mouse('down'); now += 500;
  assert.equal(engine.snapshot().tutorialHold.heldMs, 500, 'mouse progress has no physical sensor release delay');
  mouse('cancel');
  assert.equal(engine.snapshot().tutorialHold.active, false);
  assert.equal(engine.snapshot().tutorialHold.heldMs, 0);
  mouse('down'); now += 200; mouse('up');
  assert.equal(engine.state.phase, 'tutorial', 'short press resets progress');
  mouse('down'); now += rules.common.readyHoldSeconds * 1000; engine.tick();
  assert.equal(engine.state.phase, 'countdown', 'a held pointer starts the game without release');
  mouse('up');
  assert.equal(engine.state.phase, 'countdown');
  assert.equal(engine.snapshot().tutorialHold.active, false);
});

for (const gameId of GAME_IDS) {
  test(`${gameId}: shared wall exit needs confirmation and keeps settled rankings`, () => {
    const engine = createEngine('cube_count', { participants: ['P1', 'P2', 'P3'] });
    submitNumber(engine, 'P1', engine.state.currentRound.question.total);
    engine.finishRound('deadline');
    const standings = engine.finalRankings(), results = structuredClone(engine.state.results);
    engine.returnToLobby(); engine.selectGame(gameId); engine.confirmGameSelection(); engine.startAfterTutorial(); advance(engine, 3000);
    let now = 0; engine.clock = () => now; engine.lastTick = now; engine.touchReleaseTimeoutMs = 170;
    let id = 100;
    const gesture = (action, duration = 200) => {
      const touchId = id++;
      engine.handleTouchFrame(touchFrame([exitTouchEvent(touchId, 'down', action)], [touchId]));
      now += duration;
      engine.handleTouchFrame(touchFrame([exitTouchEvent(touchId, 'up', action)], []));
    };
    gesture('request');
    assert.equal(engine.state.phase, 'playing');
    assert.equal(engine.state.exitConfirmation.roundId, engine.state.currentRound.id);
    gesture('cancel');
    assert.equal(engine.state.exitConfirmation, null);
    assert.equal(engine.state.phase, 'playing');
    gesture('request');
    gesture('confirm', 30);
    assert.equal(engine.state.phase, 'lobby');
    assert.equal(engine.state.exitConfirmation, null);
    assert.equal(engine.state.currentRound, null);
    assert.deepEqual(engine.finalRankings(), standings);
    assert.deepEqual(engine.state.results, results);
    assert.deepEqual(engine.state.participantIds, ['P1', 'P2', 'P3']);
  });
}

test('exit confirmation freezes all clocks and gameplay; cancellation and phase changes clear it safely', () => {
  const engine = createEngine('cube_count', { participants: ['P1', 'P2'] });
  let now = 0; engine.clock = () => now; engine.lastTick = now;
  const send = (id, phase, action) => engine.handleTouchFrame(touchFrame([exitTouchEvent(id, phase, action)], phase === 'up' ? [] : [id]));
  send(1, 'down', 'request'); send(1, 'up', 'request');
  const session = engine.state.sessionElapsedMs, elapsed = engine.state.currentRound.elapsedMs;
  engine.act('P1', { key: '7' }); now += 15000; engine.tick();
  assert.equal(engine.state.currentRound.players.P1.entry, '', 'confirmation blocks answers');
  assert.equal(engine.state.sessionElapsedMs, session); assert.equal(engine.state.currentRound.elapsedMs, elapsed);
  assert.equal(engine.activeElapsedAt(now), elapsed);
  send(2, 'down', 'cancel'); send(2, 'up', 'cancel');
  assert.equal(engine.state.exitConfirmation, null);
  now += 100; engine.tick();
  assert.equal(engine.state.currentRound.elapsedMs, elapsed + 100, 'cancel resumes without charging paused time');
  send(3, 'down', 'request'); send(3, 'up', 'request');
  engine.pause(); assert.equal(engine.state.exitConfirmation, null);
  send(4, 'down', 'request'); send(4, 'up', 'request');
  send(5, 'down', 'cancel'); send(5, 'up', 'cancel');
  assert.equal(engine.state.phase, 'paused', 'cancel preserves a staff or system pause');
  send(6, 'down', 'request'); send(6, 'up', 'request');
  const restored = new GameEngine({ rules, zones, initialState: structuredClone(engine.state), onSave() {} });
  assert.equal(restored.state.exitConfirmation, null);
  engine.returnToLobby();
  send(7, 'down', 'request'); send(7, 'up', 'request');
  assert.equal(engine.state.exitConfirmation, null, 'lobby exit control stays inactive');
});

for (const phase of ['game_preview','tutorial','countdown','playing','round_results','paused','resume_countdown']) {
  test(`exit prompt freezes and cancels cleanly in ${phase}`, () => {
    const engine = createEngine('cube_count');
    if (phase === 'round_results') engine.finishRound('deadline');
    else if (phase === 'paused' || phase === 'resume_countdown') { engine.pause(); if (phase === 'resume_countdown') engine.resume(); }
    else if (phase !== 'playing') { engine.returnToLobby(); engine.selectGame('cube_count'); if(phase !== 'game_preview') engine.confirmGameSelection(); if(phase === 'countdown') engine.startAfterTutorial(); }
    let now = 0; engine.clock = () => now; engine.lastTick = now;
    engine.requestPlayerExit();
    assert.ok(engine.state.exitConfirmation);
    const session = engine.state.sessionElapsedMs, round = structuredClone(engine.state.currentRound), resultTime=engine.state.resultRemainingMs, countdown=engine.state.countdownMs;
    now += 20000; engine.tick();
    assert.equal(engine.state.sessionElapsedMs, session); assert.deepEqual(engine.state.currentRound,round);
    assert.equal(engine.state.resultRemainingMs,resultTime); assert.equal(engine.state.countdownMs,countdown);
    engine.cancelPlayerExit(); assert.equal(engine.state.phase,phase);
    engine.requestPlayerExit();
    engine.coordinateAction(EXIT_CONTROL_ZONE, .5, EXIT_BUTTONS.confirm.y + EXIT_BUTTONS.confirm.height / 2);
    assert.equal(engine.state.phase,'lobby');
  });
}

test('mouse uses the same fixed exit strip and tap confirmation as TouchService', () => {
  const engine = createEngine('cube_count');
  let now = 0; engine.clock = () => now; engine.lastTick = now;
  const send = (phase, action, revision = engine.phaseRevision) =>
    handleMouseInput(engine, { ...exitTouchEvent(1, phase, action), phaseRevision: revision }, 'exit-test');
  send('down', 'request'); send('up', 'request');
  assert.ok(engine.state.exitConfirmation);
  send('down', 'confirm'); assert.equal(engine.state.phase, 'lobby'); send('up', 'confirm');
  assert.equal(engine.state.phase, 'lobby');
});


test('sequence covers only unanswered numbered cells, hides values and preserves opened numbers after a mistake', () => {
  const engine = createEngine('memory_sequence');
  const round = engine.state.currentRound, player = round.players.P1;
  const read = () => createStageSnapshot(engine, rules, zones).playerViews.P1.sequence;
  assert.equal(read().covered.some(Boolean), false);
  assert.deepEqual(read().values, player.values);
  advance(engine, round.question.memorySeconds * 1000);
  assert.deepEqual(read().covered, player.values.map(value => value > 0));
  assert.ok(read().values.every(value => value === 0), 'covers must not expose the hidden digits');
  const first = player.values.indexOf(1), empty = player.values.indexOf(0);
  engine.act('P1', { index: first });
  assert.equal(read().values[first], 1);
  assert.equal(read().covered[first], false);
  assert.equal(read().covered.filter(Boolean).length, round.question.count - 1);
  assert.equal(read().covered[empty], false);
  engine.act('P1', { index: empty });
  assert.equal(read().hearts, rules.games.memory_sequence.heartsPerRound);
  assert.equal(read().values[first], 1);
  assert.equal(read().covered[first], false);
  engine.act('P1', { index: first });
  assert.equal(read().hearts, rules.games.memory_sequence.heartsPerRound - 1);
  assert.equal(read().covered[first], false, 'a wrong press locks input but keeps opened numbers visible');
  assert.equal(read().covered[empty], false);
  assert.equal(read().values[first], 1, 'opened numbers remain visible after a mistake');
  engine.finishRound('deadline');
  assert.deepEqual(read().values, player.values);
  assert.equal(read().covered.some(Boolean), false);
});

test('two independent mine controls select rather than toggle, using the same hit areas in both rounds', () => {
  for (const round of [1,2]) {
    const e=createEngine('minesweeper',{round,seed:42});
    const {boardRect:b, toolbarRect:t}=rules.games.minesweeper, q=e.state.currentRound.question, p=e.currentPlayer('P1');
    const touch=(x,y)=>e.coordinateAction('P1',x/640,y/640);
    const select=frac=>touch(t.x+t.width*frac,t.y+t.height/2);
    touch(b.x-1,b.y+4); assert.equal(p.safeProgress,0);
    select(.75); select(.75); touch(b.x+b.width-1,b.y+b.height-1);
    assert.equal(p.mode,'flag'); assert.deepEqual(p.flags,[q.cols*q.rows-1]);
    touch(b.x+b.width-1,b.y+b.height-1); select(.25); select(.25);
    touch(b.x+b.width-1,b.y+b.height-1);
    assert.equal(p.mode,'reveal'); assert.ok(p.revealed.includes(q.cols*q.rows-1)); assert.deepEqual(p.hits,[]);
  }
});

test('every mine cell is reachable from a real sensor center on all eight player walls', () => {
  const ids=Array.from({length:8},(_,i)=>'P'+(i+1)), b=rules.games.minesweeper.boardRect;
  for (const [round,size] of [[1,6],[2,10]]) {
    const e=createEngine('minesweeper',{round,participants:ids,seed:704});
    for (const id of ids) e.act(id,{type:'set_mode',mode:'flag'});
    let touchId=1;
    for (const id of ids) for (let cell=0;cell<size**2;cell++) {
      const x=b.x+(cell%size+.5)*b.width/size, y=b.y+(Math.floor(cell/size)+.5)*b.height/size;
      const touch=p1TouchEvent(touchId++,'down',x/640,y/640,id,e), face=venue.faces[touch.face];
      // Quantize the projected center to the actual discrete 704 sensor lattice.
      touch.px=[face.originX+(Math.floor((touch.px[0]-face.originX)/32)+.5)*32,
        face.originY+(Math.floor((touch.px[1]-face.originY)/16)+.5)*16];
      for(let i=0;i<2;i++){
        e.handleTouchFrame(touchFrame([touch],[touch.id]));
        assert.deepEqual(e.currentPlayer(id).flags,i===0?[cell]:[],`round ${round}: ${id} cell ${cell}`);
        e.handleTouchFrame(touchFrame([{...touch,phase:'up'}],[]));
      }
    }
  }
});

test('poker hides community during memory, gates selection, and reveals community after covering cards', () => {
  const engine = createEngine('memory_poker');
  const view = () => createStageSnapshot(engine, engine.rules, zones).currentRound.question;
  const config = rules.games.memory_poker;
  const community = engine.state.currentRound.question.community.map(card => card.label);
  assert.equal(view().stage, 'memory');
  assert.equal(view().cards.length, 16);
  assert.equal(view().community, null);
  engine.act('P1', { type: 'toggle_card', index: 0 });
  assert.deepEqual(engine.state.currentRound.players.P1.selected, []);
  advance(engine, config.memorySeconds * 1000 - 1);
  engine.act('P1', { type: 'toggle_card', index: 0 });
  assert.deepEqual(engine.state.currentRound.players.P1.selected, []);
  advance(engine, 1);
  assert.equal(view().stage, 'selection');
  assert.equal(view().cards, null);
  assert.deepEqual(view().community, community);
  engine.act('P1', { type: 'toggle_card', index: 0 });
  engine.act('P1', { type: 'toggle_card', index: 1 });
  engine.act('P1', { type: 'toggle_card', index: 2 });
  advance(engine, config.selectionSeconds * 1000);
  assert.equal(view().stage, 'reveal');
  assert.equal(engine.state.currentRound.players.P1.locked, true);
  advance(engine, config.revealCountdownSeconds * 1000);
  assert.equal(engine.state.phase, 'round_results');
  assert.equal(view().cards.length, 16);
});

test('mine and loop boards stay personal; every maze also has a separate physical right wall', () => {
  for (const gameId of ['minesweeper', 'slitherlink', 'map_view']) for (let count = 1; count <= 8; count++) {
    const engine = new GameEngine({ rules, zones, onSave() {}, seedFactory: () => 1234 });
    startReadySession(engine);
    for (let i = 1; i <= count; i++) engine.join(`P${i}`);
    engine.selectGame(gameId);
    const check = () => {
      const view = createStageSnapshot(engine, rules, zones);
      if (gameId==='map_view') {
        assert.equal(view.questionPanels.length,1);
        const [right]=view.questionPanels;
        assert.equal(right.face,4);assert.equal(right.rotationDegrees,180);
        const a=right.rect;
        for(const {rect:b} of [...view.zones,...view.reservedRects,view.sharedExitControl])
          assert.ok(a.x+a.width<=b.x || b.x+b.width<=a.x || a.y+a.height<=b.y || b.y+b.height<=a.y);
      } else {assert.deepEqual(view.questionPanels, []);assert.equal(view.layout.questionDisplayMode,'player-only');}
      assert.equal(view.layout.floorRole, 'roster');
      assert.equal(view.zones.length, Math.max(4, count));
      assert.equal(engine.layout.questionPanels.length, count <= 4 ? 4 : 0, 'base geometry is not mutated');
    };
    check();
    engine.confirmGameSelection(); check();
    engine.startAfterTutorial(); check();
    advance(engine, 3000); check();
    engine.pause(); check();
    engine.resume(); check();
    advance(engine, rules.common.resumeCountdownSeconds * 1000); check();
    engine.finishRound('deadline'); check();
    const view = createStageSnapshot(engine, rules, zones);
    assert.ok(view.currentRound.question, 'player result boards keep their question');
    assert.equal(view.results[0].rows.length, count);
  }
});

test('1–8 player positions, rotations and touch sources stay fixed across games, rounds and rankings', () => {
  for (let count = 1; count <= 8; count++) {
    const engine = new GameEngine({ rules, zones, onSave() {}, seedFactory: () => 1234 });
    engine.startSession({ initialPlayerCount: count });
    const positions = structuredClone(engine.zones);
    const displayed = engine.snapshot().zones;
    const check = () => {
      assert.deepEqual(engine.zones, positions, `${count} players / ${engine.state.phase}: input geometry`);
      assert.deepEqual(createStageSnapshot(engine, rules, zones).zones, displayed, `${count} players / ${engine.state.phase}: display geometry`);
    };
    for (const game of GAME_IDS) {
      engine.selectGame(game); check();
      engine.confirmGameSelection(); check();
      engine.startAfterTutorial(); check();
      advance(engine, 3000); check();
      engine.pause(); check();
      engine.resume(); check();
      advance(engine, rules.common.resumeCountdownSeconds * 1000); check();
      engine.finishRound('deadline'); check();
      advance(engine, rules.common.roundResultsSeconds * 1000); check();
      engine.returnToLobby(); check();
    }
    for (const [index, id] of engine.state.participantIds.entries()) engine.state.participants[id].totalPoints = index * 7;
    engine.endSession(); check();
    assert.equal(engine.finalRankings()[0].zoneId, `P${count}`, 'ranking order differs from physical positions');
    const restored = new GameEngine({ rules, zones, initialState: structuredClone(engine.state), onSave() {} });
    assert.deepEqual(restored.zones, positions);
  }
});

test('random selection pauses and resumes without rerolling, and a new manual selection clears animation', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  engine.startSession();
  const selected = engine.selectRandomGame();
  advance(engine, 600);
  engine.pause();
  advance(engine, 5000);
  assert.equal(engine.state.randomSelection.elapsedMs, 600);
  engine.resume();
  advance(engine, rules.common.resumeCountdownSeconds * 1000);
  assert.equal(engine.state.randomSelection.elapsedMs, 600);
  advance(engine, 2200);
  assert.equal(engine.state.selectedGame, selected);
  assert.equal(engine.state.randomSelection.spinning, false);
  engine.returnToLobby();
  engine.selectGame('zero_sum_grid');
  assert.equal(engine.state.randomSelection, null);
  engine.confirmGameSelection();
  assert.equal(engine.state.phase, 'tutorial');
});

test('games needing a shared question retain their normal wall or floor display', () => {
  for (const count of [4, 8]) {
    const participants = Array.from({ length: count }, (_, i) => `P${i+1}`);
    const engine = createEngine('zero_sum_grid', { participants });
    const view = createStageSnapshot(engine, rules, zones);
    assert.equal(view.layout.questionDisplayMode, 'player-panels');
    assert.equal(view.questionPanels.length, count === 4 ? 4 : 1);
  }
});


test('seven-card poker chooses the strongest five, including two triples and low aces', () => {
  const cards = (ranks, suits = []) => ranks.map((rank, i) => ({ rank, suit: suits[i] ?? ['♠','♥','♦','♣'][i % 4], label: String(rank) }));
  assert.deepEqual(evaluateBestPokerHand(cards([14,14,14,13,13,13,2])).key, [6,14,13]);
  assert.deepEqual(evaluateBestPokerHand(cards([14,2,3,4,5,9,12])).key, [4,5]);
  const flush = evaluateBestPokerHand(cards([14,13,12,11,10,2,3], ['♥','♥','♥','♥','♥','♠','♦']));
  assert.deepEqual(flush.key, [8,14]);
  assert.equal(flush.cards.length, 5);
  assert.deepEqual(evaluateBestPokerHand(cards([9,9,9,9,14,13,2])).key, [7,9,14]);
});

test('poker requires two distinct cards, allows deselection, and rejects incomplete confirmation', () => {
  const engine = createEngine('memory_poker');
  const config = rules.games.memory_poker;
  advance(engine, (config.communityRevealSeconds + config.memorySeconds) * 1000);
  const player = engine.currentPlayer('P1');
  for (const index of [0]) engine.act('P1', { type: 'toggle_card', index });
  engine.act('P1', { type: 'confirm' });
  assert.equal(player.locked, false);
  engine.act('P1', { type: 'toggle_card', index: 0 });
  assert.deepEqual(player.selected, []);
  for (const index of [1,2,3]) engine.act('P1', { type: 'toggle_card', index });
  assert.deepEqual(player.selected, [1,2]);
  engine.act('P1', { type: 'confirm' });
  assert.equal(player.locked, true);
});

test('slitherlink undo restores consecutive states, stays private, and resets each round', () => {
  const engine = createEngine('slitherlink', { participants: ['P1','P2'] });
  const player = engine.currentPlayer('P1');
  const view = () => createStageSnapshot(engine, engine.rules, zones).playerViews.P1.slither;
  engine.act('P1', { type: 'undo' });
  assert.equal(player.moves, 0);
  for (const index of [0,0,1]) engine.act('P1', { type: 'cycle_edge', index });
  assert.deepEqual(player.edges.slice(0,2), [2,1]);
  assert.equal(view().canUndo, true);
  assert.equal(Object.hasOwn(view(), 'history'), false);
  assert.equal(engine.currentPlayer('P2').history.length, 0);
  const r = rules.games.slitherlink.undoRect;
  assert.equal(r.width, r.height, 'undo button is circular');
  assert.ok(r.x > rules.games.slitherlink.boardRect.x + rules.games.slitherlink.boardRect.width);
  assert.equal(r.y + r.height / 2, rules.games.slitherlink.boardRect.y + rules.games.slitherlink.boardRect.height / 2);
  engine.coordinateAction('P1', (r.x + 1) / 640, (r.y + 1) / 640);
  assert.deepEqual(player.edges.slice(0,2), [2,1], 'outside the circular button does not undo');
  engine.coordinateAction('P1', (r.x+r.width/2)/640, (r.y+r.height/2)/640);
  assert.deepEqual(player.edges.slice(0,2), [2,0]);
  engine.act('P1', { type: 'undo' });
  assert.equal(player.edges[0], 1);
  engine.act('P1', { type: 'undo' });
  assert.equal(player.edges[0], 0);
  assert.equal(view().canUndo, false);
  engine.act('P1', { type: 'cycle_edge', index: 0 });
  engine.restartRound();
  assert.deepEqual(engine.currentPlayer('P1').history, []);
  assert.ok(engine.currentPlayer('P1').edges.every(x => x === 0));
});


test('slitherlink cannot undo after completion or deadline', () => {
  const engine = createEngine('slitherlink', { participants: ['P1','P2','P3'] });
  const round = engine.state.currentRound;
  for (const index of round.question.solution) engine.act('P1', {type:'cycle_edge',index});
  const edges = [...round.players.P1.edges];
  engine.act('P1', {type:'undo'});
  assert.deepEqual(round.players.P1.edges, edges);
  assert.equal(createStageSnapshot(engine, engine.rules, zones).playerViews.P1.slither.canUndo, false);
  engine.act('P2', {type:'cycle_edge',index:0});
  engine.act('P2', {type:'undo'}, round.limitMs);
  assert.equal(round.players.P2.edges[0], 1);
});


function legacyPuzzleRules() {
  const gameRules = structuredClone(rules);
  Object.assign(gameRules.games.solid_puzzle, {rounds:20, difficultyBands:[
    {firstRound:1,lastRound:6,targetDimensions:[3,3,2],missingCubesMin:4,missingCubesMax:4},
    {firstRound:7,lastRound:14,targetDimensions:[3,3,3],missingCubesMin:4,missingCubesMax:5},
    {firstRound:15,lastRound:20,targetDimensions:[4,3,3],missingCubesMin:5,missingCubesMax:6}
  ]});
  delete gameRules.games.solid_puzzle.imageBank;
  return gameRules;
}

test('legacy solid puzzles avoid distractors with identical orthographic views', async () => {
  const {orthographicSignature} = await import('../public/solid-views.mjs');
  const gameRules = legacyPuzzleRules();
  delete gameRules.games.solid_puzzle.questionMode;
  for (const round of [1,7,14,20]) for (const seed of [1,2,3,4,5]) {
    const engine = createEngine('solid_puzzle', {round,seed,gameRules});
    const q = engine.state.currentRound.question;
    const target = orthographicSignature(q.missing);
    assert.equal(q.choices.filter(c => orthographicSignature(c.cells) === target).length, 1);
  }
});

// Independent proper-rotation enumeration: choose perpendicular x/y axes,
// then their cross product fixes z (reflections are deliberately excluded).
function solidTestRotations(cells) {
  const axes = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  const dot = (a,b) => a.reduce((sum,n,i) => sum+n*b[i],0);
  const rotations = [];
  for (const x of axes) for (const y of axes) {
    if (dot(x,y)) continue;
    const z = [x[1]*y[2]-x[2]*y[1], x[2]*y[0]-x[0]*y[2], x[0]*y[1]-x[1]*y[0]];
    const points = cells.map(cell => [dot(cell,x),dot(cell,y),dot(cell,z)]);
    const min = [0,1,2].map(axis => Math.min(...points.map(cell => cell[axis])));
    rotations.push(points.map(cell => cell.map((n,axis) => n-min[axis])));
  }
  assert.equal(rotations.length,24);
  return [...new Map(rotations.map(points => [JSON.stringify(points.toSorted((a,b) => a[0]-b[0] || a[1]-b[1] || a[2]-b[2])),points])).values()];
}

function solidTestConnected(cells) {
  const reached = [cells[0]], rest = cells.slice(1);
  for (let index=0; index<reached.length; index++) {
    for (let i=rest.length-1; i>=0; i--) {
      if (rest[i].reduce((sum,n,axis) => sum+Math.abs(n-reached[index][axis]),0) === 1) reached.push(...rest.splice(i,1));
    }
  }
  return cells.length > 0 && !rest.length;
}

function solidTestSignature(cells) {
  return [[0,1],[0,2],[1,2]].map(axes => [...new Set(cells.map(c => axes.map(axis => c[axis]).join(',')))].sort().join(';')).join('|');
}

function solidTestMatchingIds(q, remainingSolidCells) {
  const wanted = solidTestSignature(remainingSolidCells(q.target,q.missing));
  return q.choices.filter(choice => solidTestRotations(choice.cells).some(rotated => {
    const size = [0,1,2].map(axis => Math.max(...rotated.map(c => c[axis]))+1);
    for (let x=0; x<=q.target[0]-size[0]; x++) for (let y=0; y<=q.target[1]-size[1]; y++) for (let z=0; z<=q.target[2]-size[2]; z++) {
      const placed = rotated.map(c => [c[0]+x,c[1]+y,c[2]+z]);
      if (solidTestSignature(remainingSolidCells(q.target,placed)) === wanted) return true;
    }
    return false;
  })).map(choice => choice.id);
}

test('remaining-solid questions expose every missing voxel and have one solution over all rotations/translations', async () => {
  const {remainingSolidCells} = await import('../public/solid-views.mjs');
  const gameRules = legacyPuzzleRules();
  gameRules.games.solid_puzzle.questionMode = 'remaining_solid_views';
  const volumes = new Set();
  for (const round of [1,7,15,20]) for (let seed=1; seed<=12; seed++) {
    const q = createEngine('solid_puzzle',{round,seed,gameRules}).state.currentRound.question;
    assert.equal(q.kind,'remaining_solid_views');
    assert.equal(q.choices.length,6);
    volumes.add(q.volume);
    const remaining = remainingSolidCells(q.target,q.missing);
    assert.equal(remaining.length+q.volume,q.target.reduce((a,b) => a*b,1));
    assert.ok(solidTestConnected(remaining),'remaining solid must stay connected');
    assert.ok(solidTestConnected(q.missing),'piece must stay connected');
    for (const cell of q.missing) {
      assert.ok([0,1,2].some(axis => !remaining.some(c => c.every((n,i) => i===axis || n===cell[i]))), 'a whole empty projection ray must expose each missing voxel');
    }
    assert.deepEqual(solidTestMatchingIds(q,remainingSolidCells),[q.correctId]);
  }
  assert.deepEqual([...volumes].sort(),[4,5,6]);
  const report = preflightGameQuestions(gameRules,{gameIds:['solid_puzzle'],seedFactory:()=>12345});
  assert.equal(report.passed,true,JSON.stringify(report.games));
  assert.equal(report.checkedRounds,20);
});

test('remaining-solid preflight rejects impossible visible holes instead of generating an occluded question', () => {
  const gameRules = structuredClone(rules);
  gameRules.games.solid_puzzle.questionMode = 'remaining_solid_views';
  gameRules.games.solid_puzzle.rounds = 1;
  gameRules.games.solid_puzzle.difficultyBands = [{firstRound:1,lastRound:1,targetDimensions:[3,3,3],missingCubesMin:4,missingCubesMax:4}];
  const result = preflightGameQuestions(gameRules,{gameIds:['solid_puzzle'],seedFactory:()=>1});
  assert.equal(result.passed,false);
  assert.match(result.games[0].failures[0].message,/無法產生可由現有物件三視圖推斷/);
});

test('remaining-solid matching detects occluded ambiguity and permits translated rotated pieces', async () => {
  const {remainingSolidCells} = await import('../public/solid-views.mjs');
  const hidden = { target:[3,3,3], missing:[[0,0,0],[1,0,0],[0,1,0],[0,0,1]], choices:[
    {id:'A',cells:[[0,0,0],[1,0,0],[0,1,0],[0,0,1]]},
    {id:'B',cells:[[0,0,0],[1,0,0],[1,1,0],[1,1,1]]}
  ]};
  assert.deepEqual(solidTestMatchingIds(hidden,remainingSolidCells),['A','B']);
  const translated = {target:[3,3,2],missing:[[2,1,0],[2,1,1],[2,2,0],[2,2,1]],choices:[
    {id:'A',cells:[[0,0,0],[1,0,0],[0,1,0],[1,1,0]]},
    {id:'B',cells:[[0,0,0],[1,0,0],[2,0,0],[2,1,0]]}
  ]};
  assert.deepEqual(solidTestMatchingIds(translated,remainingSolidCells),['A']);
});

test('saved legacy solid sessions retain old generation rules when replaying interrupted rounds', () => {
  const legacyRules = structuredClone(rules);
  delete legacyRules.games.solid_puzzle.questionMode;
  const old = createEngine('solid_puzzle',{seed:22,gameRules:legacyRules});
  const newRules = structuredClone(rules);
  newRules.games.solid_puzzle.questionMode = 'remaining_solid_views';
  const restored = new GameEngine({rules:newRules,zones,initialState:structuredClone(old.state),onSave(){}});
  assert.equal(restored.rules.games.solid_puzzle.questionMode,undefined);
  assert.equal(restored.state.phase,'tutorial');
  restored.startAfterTutorial();
  advance(restored,3_000);
  assert.equal(restored.state.currentRound.question.kind,undefined);
  restored.restartRound();
  assert.equal(restored.state.currentRound.question.kind,undefined);
});

test('both five-minute rounds: every opening cell is safe, bounded, reproducible and carries at most eight mines', () => {
  for (const [round,size,low,high] of [[1,6,14,18],[2,10,9,14]]) {
    for (let cell=0;cell<size*size;cell++) {
      const e=createEngine('minesweeper',{round,seed:100+cell,participants:['P1','P2']});
      assert.equal(e.state.currentRound.limitMs,150000);
      for (const id of ['P2','P1']) {
        e.act(id,{type:'reveal',index:cell});
        const p=e.currentPlayer(id), b=p.mineBoard;
        assert.deepEqual([b.cols,b.rows],[size,size]);
        assert.equal(b.mines.length,rules.games.minesweeper.minesByRound[round-1]);
        assert.ok(b.mines.length<=8 && new Set(b.mines).size===b.mines.length);
        assert.equal(b.numbers[cell],0); assert.ok(p.revealed.includes(cell));
        assert.ok(p.revealed.every(i=>!b.mines.includes(i)));
        assert.ok(p.safeProgress>=low && p.safeProgress<=high); assert.equal(p.wrongUntilMs,0);
      }
      assert.deepEqual(e.currentPlayer('P1').mineBoard,e.currentPlayer('P2').mineBoard);
    }
  }
});
test('object-view snapshots hide answer flags and the six choices accept confirmation', () => {
  const objectRules=structuredClone(rules);objectRules.games.map_view.questionMode='object_views';
  const engine=createEngine('map_view',{seed:83,gameRules:objectRules});
  const q=engine.state.currentRound.question;
  const view=createStageSnapshot(engine,objectRules,zones);
  assert.equal(view.currentRound.question.kind,'object_views');
  assert.equal(view.currentRound.question.correctId,undefined);
  assert.ok(view.currentRound.question.choices.every(c=>c.correct===undefined));
  engine.act('P1',{type:'select',id:q.correctId});
  engine.act('P1',{type:'confirm'});
  assert.equal(engine.state.phase,'round_results');
  assert.equal(engine.state.results[0].answer.correctId,q.correctId);
});
test('legacy map snapshots retain old geometry and generation mode', () => {
  const legacy=structuredClone(rules);
  delete legacy.games.map_view.questionMode;
  Object.assign(legacy.games.map_view,{answerIncludesPositionAndHeading:true,choiceGridColumns:3,choiceGridRows:2,
    choiceGridRect:{x:0,y:384,width:640,height:192},confirmRect:{x:0,y:576,width:640,height:64}});
  const engine=new GameEngine({rules:legacy,zones,onSave(){},seedFactory:()=>51});
  startReadySession(engine);engine.join('P1');engine.selectGame('map_view');engine.confirmGameSelection();engine.startAfterTutorial();advance(engine,3000);
  const view=createStageSnapshot(engine,legacy,zones);
  assert.ok(view.currentRound.question.firstPersonView.length>=2);
  assert.equal(view.currentRound.question.kind,undefined);
  assert.equal(view.currentRound.question.choices[0].object,undefined);
});

test('mouse and physical contacts coexist without cancelling each other or other stage clients', () => {
  let now = 0;
  const engine = new GameEngine({ rules, zones, clock: () => now, onSave() {} });
  startReadySession(engine); engine.join('P1'); engine.selectGame('cube_count'); engine.confirmGameSelection();
  engine.touchReleaseTimeoutMs = 170;
  const floor = floorTouchEvent(42, 'down', 0.5, 0.5);
  const frame = (events, alive) => engine.handleTouchFrame({v:1,venue:'704',events,alive});
  const mouse = (phase, client='a') => handleMouseInput(engine, {...floor,phase,phaseRevision:engine.phaseRevision},client);
  frame([floor],[42]);
  mouse('down'); mouse('down','b');
  assert.equal(engine.contacts.size,3);
  assert.equal(engine.contacts.get('42').releaseDelayMs,170);
  assert.equal(engine.contacts.get('mouse:a').releaseDelayMs,0);
  frame([], [42]);
  assert.equal(engine.contacts.size,3, 'physical heartbeats keep mouse holds');
  mouse('up','b');
  assert.equal(engine.contacts.size,2, 'one mouse release preserves the other mouse and physical touch');
  mouse('cancel');
  assert.ok(engine.contacts.has('42'), 'mouse blur/cancel preserves physical touch');
  mouse('down');
  engine.clearTouchContacts();
  assert.equal(engine.contacts.size,1, 'physical reconnect clears only physical contacts');
  assert.ok(engine.contacts.has('mouse:a'));
  frame([],[]);
  now += rules.common.readyHoldSeconds*1000;
  engine.tick();
  assert.equal(engine.state.phase,'countdown', 'normal mouse hold survives empty physical frames');
});

test('disconnecting a stage client cancels only its mouse hold', () => {
  const engine = new GameEngine({ rules, zones, onSave() {} });
  startReadySession(engine); engine.join('P1'); engine.selectGame('cube_count'); engine.confirmGameSelection();
  const payload={...floorTouchEvent(1,'down',0.5,0.5),phaseRevision:engine.phaseRevision};
  handleMouseInput(engine,payload,'a'); handleMouseInput(engine,payload,'b');
  engine.clearTouchContacts('mouse:a');
  assert.deepEqual([...engine.contacts.keys()],['mouse:b']);
});


test('five to seven players leave the middle left-wall slot inactive during gameplay', () => {
  for(const count of [5,6,7]) {
    const engine=createEngine('cube_count',{participants:Array.from({length:count},(_,i)=>`P${i+1}`)});
    const oldCenter=[320,3328-(1344+320)];
    assert.equal(engine.canvasPosition(0,oldCenter),null);
    const nextCenter=[320,3328-(1984+320)];
    assert.equal(engine.canvasPosition(0,nextCenter)?.zoneId,'P2');
  }
});

test('mine bonuses use final correct flags on personal boards, settle once and end at N−1',()=>{
  const e=createEngine('minesweeper',{participants:['P1','P2','P3','P4'],seed:704});
  const flag=(id,cell)=>{e.act(id,{type:'set_mode',mode:'flag'});e.act(id,{type:'reveal',index:cell});};
  const reveal=(id,index)=>{e.act(id,{type:'set_mode',mode:'reveal'});e.act(id,{type:'reveal',index});};
  for(const [i,id] of ['P1','P2','P3','P4'].entries()) reveal(id,[0,6,17,35][i]);
  const players=e.state.currentRound.players;
  const board=id=>players[id].mineBoard;
  // P1 keeps two correct flags; P2 removes its only correct flag; P4 leaves one correct and one wrong.
  for(const cell of board('P1').mines.slice(0,2)) flag('P1',cell);
  flag('P2',board('P2').mines[0]);flag('P2',board('P2').mines[0]);
  flag('P4',board('P4').mines[0]);
  flag('P4',board('P4').numbers.findIndex((v,i)=>v!==-1&&!players.P4.revealed.includes(i)));
  const finish=id=>board(id).numbers.forEach((v,index)=>{if(v>=0&&!players[id].revealed.includes(index)) reveal(id,index);});
  finish('P1');finish('P2');assert.equal(e.state.phase,'playing');finish('P3');
  assert.equal(e.state.phase,'round_results');
  const result=e.state.results[0];assert.equal(result.reason,'n_minus_one_correct');
  assert.deepEqual(result.rows.map(r=>r.correctFlags),[2,0,0,1]);
  assert.deepEqual(result.rows.map(r=>r.completed),[true,true,true,false]);
  assert.ok(result.rows[0].score>result.rows[1].score);
  for(const row of result.rows){
    assert.equal(row.score,row.basePoints+row.correctFlags);
    assert.equal(row.points,row.score);
    assert.equal(row.rank,1+result.rows.filter(other=>other.score>row.score).length);
    assert.equal(e.finalRankings().find(r=>r.zoneId===row.zoneId).score,row.score);
  }
  e.finishRound('deadline');assert.equal(e.state.results.length,1);
  const restored=new GameEngine({rules,zones,initialState:structuredClone(e.state)});
  assert.deepEqual(restored.finalRankings(),e.finalRankings());
});

test('mine completion waits for the solo player and preserves the previous all-finished rule for a saved session',()=>{
  for(const [n,old,expected] of [[1,false,'single_player_complete'],[2,false,'n_minus_one_correct'],[2,true,'all_finished']]){
    const gameRules=structuredClone(rules);if(old){delete gameRules.games.minesweeper.pointsPerCorrectFlag;gameRules.games.minesweeper.endCondition='all_finished_or_deadline';}
    const e=createEngine('minesweeper',{gameRules,participants:['P1','P2'].slice(0,n)});
    assert.equal(e.state.phase,'playing');e.checkRoundCompletion();assert.equal(e.state.phase,'playing');
    e.currentPlayer('P1').doneAtMs=100;e.checkRoundCompletion();
    if(old){assert.equal(e.state.phase,'playing');e.currentPlayer('P2').doneAtMs=200;e.checkRoundCompletion();}
    assert.equal(e.state.results[0].reason,expected);
  }
});
