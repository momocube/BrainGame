import { cupPublic } from './cup-shuffle.mjs';
import { pokerTiming, pokerStage } from '../public/poker-timing.mjs';
import { scientistForPlayer, playerName } from '../public/scientists.mjs';
import { remainingSolidCells } from '../public/solid-views.mjs';
import { renderViewSvg } from '../public/maze-locate/render.mjs';
import { loadMazeBank, parseMazeCell } from './maze-bank.mjs';

// The first-person picture is drawn here so the answer position never leaves
// the server before results; cache it per maze question.
const mazeViewCache = new Map();
function mazeViewSvg(question) {
  const cacheKey = JSON.stringify([question.mazeId, question.layout ?? null, question.correct]);
  if (!mazeViewCache.has(cacheKey)) {
    if (mazeViewCache.size >= 128) mazeViewCache.clear();
    // Older six-choice rounds share a single map; current direct-input rounds carry their own.
    const grid = question.layout
      ? question.layout.map((line) => [...line].map((cell) => cell === '#' ? 1 : 0))
      : loadMazeBank('legacy-v1').grid;
    const { row, column } = parseMazeCell(question.correct.cell);
    mazeViewCache.set(cacheKey, renderViewSvg(grid, row, column, question.correct.heading));
  }
  return mazeViewCache.get(cacheKey);
}

/**
 * Build the public projection for the shared game display.
 * Keep answer keys and private player state inside the game engine until results.
 */
export function createStageSnapshot(engine, rules, zones) {
  const snapshot = engine.snapshot({ includeRound: false });
  snapshot.finalRankings = engine.finalRankings();
  snapshot.gameRules = rules;
  snapshot.reservedRects = structuredClone(zones.reservedRects ?? []);
  const sourceRound = engine.state.currentRound;
  // These games contain the question on each player's interactive board.
  // Apply this before the paused/tutorial early return so spare walls stay clear.
  const sourceGameId = sourceRound?.gameId ?? snapshot.selectedGame;
  const individual3dQuestion = sourceGameId === 'cube_count' && rules.games.cube_count.modelRect ||
    sourceGameId === 'solid_puzzle' && rules.games.solid_puzzle.modelRect;
  const maze = rules.games.map_view;
  const personalMaze = sourceGameId === 'map_view' && maze.mazeViewRect &&
    (sourceRound ? sourceRound.question?.kind === 'maze_locate' && sourceRound.question.layout
      : maze.questionMode === 'maze_locate' && maze.answerMode === 'direct_map_cell');
  if (['slitherlink', 'minesweeper', 'cup_shuffle'].includes(sourceGameId) || individual3dQuestion || personalMaze) {
    snapshot.questionPanels = [];
    snapshot.layout.questionDisplayMode = 'player-only';
  }
  const door=zones.profilePlan?.questionPanelSlots?.['entrance-question'];
  // CAD is rotated: physical Wall Right Big is face 4, shared with the entrance-side stations.
  if (snapshot.participantIds.length>=9 || sourceGameId==='memory_poker'){
    snapshot.questionPanels=[];
    snapshot.layout.questionDisplayMode='player-only';
  } else if (personalMaze && door) {
    snapshot.questionPanels=[{...door,id:'right-maze-question',role:'maze-question'}];
    snapshot.layout.questionDisplayMode='player-panels';
  }else if(door && !snapshot.questionPanels?.length && snapshot.layout.questionDisplayMode==='floor' && ['zero_sum_grid','map_view','cube_count','solid_puzzle'].includes(sourceGameId)){
    snapshot.questionPanels=[{...door,id:'door-question'}];snapshot.layout.questionDisplayMode='player-panels';
  }
  snapshot.layout.floorRole='roster';
  const playerViews = Object.fromEntries(engine.zones.map((zone) => {
    const participant = engine.state.participants[zone.id];
    return [zone.id, {
      zoneId: zone.id, name: playerName(zone.id), character: scientistForPlayer(zone.id), joined: Boolean(participant),
      ready: Boolean(participant?.ready), score: (participant?.totalHalfPoints ?? 0) / 2
    }];
  }));
  if (!sourceRound || ['paused', 'resume_countdown'].includes(engine.state.phase)) {
    snapshot.currentRound = null;
    snapshot.playerViews = playerViews;
    return snapshot;
  }

  const { gameId, question, players, elapsedMs, round } = sourceRound;
  const animatedModel = question?.imageSet === 'v2';
  const resultPhase = engine.state.phase === 'round_results';
  // Already-settled line puzzles from older builds saved only the count.
  if(resultPhase && question.kind==='rectangle_detective' && snapshot.results[0]?.answer && !snapshot.results[0].answer.blocks){
    snapshot.results[0]={...snapshot.results[0],answer:{...snapshot.results[0].answer,blocks:question.answers.map(b=>[...b])}};
  }
  for (const zoneId of sourceRound.participantIds) {
    const player = players[zoneId];
    if (!player) continue;
    const view = Object.assign(playerViews[zoneId], {
      done: player.doneAtMs !== null,
      eliminated: player.eliminatedAtMs != null,
      error: player.lastError ?? null
    });
    if(animatedModel && player.autoRotation)view.autoRotation={...player.autoRotation};
    if (animatedModel && player.rotationAngles) {
      view.rotationAngles = {...player.rotationAngles};
      view.rotationTrail = structuredClone(player.rotationTrail ?? []);
    }
    if (gameId === 'minesweeper') {
      view.lockRemainingMs = Math.max(0, (player.wrongUntilMs ?? 0) - elapsedMs);
      const board = player.mineBoard ?? question;
      view.mine = {
        revealed: [...player.revealed], flags: [...player.flags], hits: [...player.hits],
        numbers: Object.fromEntries(player.revealed.map((index) => [index, board.numbers[index]])),
        safeProgress: player.safeProgress, mode: player.mode, penaltyMs: player.penaltyMs
      };
    } else if (gameId === 'zero_sum_grid' || gameId === 'cube_count') {
      view.entry = player.entry;
      view.lockRemainingMs = Math.max(0, player.wrongUntilMs - elapsedMs);
      if (gameId === 'cube_count') view.camera = structuredClone(player.camera);
    } else if (gameId === 'solid_puzzle' || gameId === 'map_view') {
      view.selection = player.selection;
      view.lockRemainingMs = Math.max(0, player.wrongUntilMs - elapsedMs);
      if (gameId === 'solid_puzzle') {
        view.choiceOrder = [...player.choiceOrder];
        view.camera = structuredClone(player.camera);
      }
    } else if (gameId === 'cup_shuffle') {
      view.cups=[...player.selected];view.lockRemainingMs=Math.max(0,player.wrongUntilMs-elapsedMs);
    } else if (gameId === 'memory_poker') {
      view.selected = [...player.selected];
      view.locked = player.locked;
      if (resultPhase && player.hand) view.hand = player.hand;
    } else if (gameId === 'memory_sequence') {
      const memoryMs = rules.games.memory_sequence.memorySecondsByRound[round - 1] * 1000;
      const memoryPhase = engine.state.phase === 'playing' && elapsedMs < memoryMs;
      view.lockRemainingMs = Math.max(0, (player.wrongUntilMs ?? 0) - elapsedMs);
      const showSolution = resultPhase;
      view.sequence = {
        hearts: player.hearts, progress: player.progress, bestProgress: player.bestProgress,
        lockRemainingMs: Math.max(0, (player.wrongUntilMs ?? 0) - elapsedMs),
        wrongCount: player.wrongCount ?? 0,
        covered: player.values.map((value) => !memoryPhase && !showSolution && value > player.progress),
        values: memoryPhase || showSolution ? [...player.values]
          : player.values.map((value) => value > 0 && value <= player.progress ? value : 0)
      };
    } else if (gameId === 'slitherlink') {
      view.slither = { mode: player.mode ?? 'line', edges: [...player.edges], moves: player.moves,
        canUndo: snapshot.phase === 'playing' && player.doneAtMs === null && Boolean(player.history?.length) };
    }
    playerViews[zoneId] = view;
  }

  let publicQuestion = null;
  const questionVisible = engine.state.phase === 'playing' || resultPhase;
  if (!questionVisible) {
    publicQuestion = null;
  } else if (['v1','v2'].includes(question.imageSet) && ['cube_count','solid_puzzle'].includes(gameId)) {
    publicQuestion = {bankId:question.bankId, imageSet:question.imageSet, difficulty:question.difficulty,
      ...(gameId==='solid_puzzle' && {kind:question.kind,choices:question.choices.map(({id})=>({id,bankId:question.bankId}))})};
    if (animatedModel) {
      const puzzle = gameId === 'solid_puzzle';
      publicQuestion.rotationModel = {
        bounds: puzzle ? [...question.target] : [question.cols,question.rows,question.maxHeight],
        cells: puzzle ? remainingSolidCells(question.target,question.missing) : question.heights.flatMap(
          (height,i) => Array.from({length:height}, (_,z) => [i % question.cols, Math.floor(i/question.cols), z])),
        outline: puzzle
      };
    }
  } else if (gameId === 'cup_shuffle') {
    publicQuestion=cupPublic(question,elapsedMs,resultPhase);
  } else if (gameId === 'minesweeper') {
    publicQuestion = { cols: question.cols, rows: question.rows, mineCount: question.mineCount ?? question.mines.length,
      ...(question.anchor != null && { legacyStart: question.anchor }) };
  } else if (gameId === 'zero_sum_grid') {
    publicQuestion = question.kind === 'rectangle_detective'
      ? {kind:question.kind, bankId:question.bankId, level:question.level, mapName:question.mapName, rows:question.rows, cols:question.cols,
         horizontal:[...question.horizontal], vertical:[...question.vertical], ...(question.outline && {outline:question.outline})}
      : {cells:[...question.cells], cols:question.cols, rows:question.rows,
         ...(question.kind === 'target_sum_rectangles' && {kind:question.kind, bankId:question.bankId, targetSum:question.targetSum})};
  } else if (gameId === 'cube_count') {
    publicQuestion = { size: question.size, cols:question.cols, rows:question.rows, maxHeight: question.maxHeight, heights: [...question.heights] };
  } else if (gameId === 'solid_puzzle') {
    publicQuestion = {
      kind: question.kind, volume: question.volume, target: [...question.target], missing: question.missing,
      choices: question.choices.map(({ id, cells }) => ({ id, cells }))
    };
  } else if (gameId === 'memory_poker') {
    const config = rules.games.memory_poker;
    const memoryPhase = engine.state.phase === 'playing' && pokerStage(elapsedMs, config) === 'memory';
    publicQuestion = {
      stage: pokerStage(elapsedMs, config),
      cardLocations: question.cardLocations,
      cards: (memoryPhase || resultPhase) ? question.cards.map((card) => card.label) : null,
      community: (config.communityCardsVisibleDuringMemory || elapsedMs >= pokerTiming(config).memoryEnd || resultPhase) ? question.community.map((card) => card.label) : null
    };
  } else if (gameId === 'map_view') {
    publicQuestion = question.kind === 'maze_locate' ? {
      kind: question.kind, directMapInput: Boolean(question.layout),
      layout: question.layout ?? loadMazeBank('legacy-v1').layout, difficulty: question.difficulty,
      viewSvg: mazeViewSvg(question),
      choices: (question.choices ?? []).map(({ id, cell, heading }) => ({ id, cell, heading }))
    } : question.kind === 'object_views' ? {
      kind: question.kind, object: structuredClone(question.object),
      choices: question.choices.map(({ id, object }) => ({ id, object: structuredClone(object) }))
    } : {
      size: question.size, grid: question.grid, landmarks: question.landmarks,
      firstPersonView: question.firstPersonView,
      choices: question.choices.map(({ id, x, y, heading }) => ({ id, x, y, heading }))
    };
  } else if (gameId === 'memory_sequence') {
    publicQuestion = { count: question.count, memorySeconds: question.memorySeconds, cols: question.cols, rows: question.rows };
  } else if (gameId === 'slitherlink') {
    publicQuestion = { cols: question.cols, rows: question.rows, clues: [...question.clues] };
    if (resultPhase) publicQuestion.solution = [...question.solution];
  }

  snapshot.currentRound = {
    id: sourceRound.id, gameId, round, elapsedMs, limitMs: sourceRound.limitMs,
    countdownMs: sourceRound.countdownMs, question: publicQuestion,
    participantIds: [...sourceRound.participantIds]
  };
  snapshot.playerViews = playerViews;
  return snapshot;
}
