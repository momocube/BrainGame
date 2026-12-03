import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { GameEngine, preflightGameQuestions } from '../src/game-engine.mjs';
import { createStageSnapshot } from '../src/stage-view.mjs';
import { validateGameRules } from '../src/game-rules.mjs';
import { loadMazeBank, parseMazeCell, visibleMazePicture } from '../src/maze-bank.mjs';
import { renderViewSvg, mazeWallSpans } from '../public/maze-locate/render.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rules = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/game-rules.v1.json'), 'utf8'));
const zones = {
  ...JSON.parse(fs.readFileSync(path.join(ROOT, 'config/player-zones.704.json'), 'utf8')),
  profilePlan: JSON.parse(fs.readFileSync(path.join(ROOT, 'config/player-layouts.704.json'), 'utf8'))
};
const bandFor = (round) => rules.games.map_view.difficultyBands.find((b) => round >= b.firstRound && round <= b.lastRound);

test('all 102 maze ceilings follow the nearest real wall at every sampled viewing ray', () => {
  const bank = loadMazeBank();
  const directions = { north: [-1, 0], east: [0, 1], south: [1, 0], west: [0, -1] };
  for (const q of bank.questions) {
    const { row, column } = parseMazeCell(q.answer.cell);
    const [dr, dc] = directions[q.answer.heading];
    const spans = mazeWallSpans(bank.grid, row, column, q.answer.heading);
    assert.equal(spans[0].left, 0, q.id);
    assert.equal(spans.at(-1).right, 1000, q.id);
    for (let i = 1; i < spans.length; i++) assert.ok(Math.abs(spans[i - 1].right - spans[i].left) < 1e-6, `${q.id}: unpainted gap`);
    // Independent grid traversal; no renderer faces or painter order are used.
    for (let screenX = 1.37; screenX < 1000; screenX += 7.31) {
      const slope = (screenX - 500) / 320, sign = Math.sign(slope);
      let lateral = 0, forward = 0, sideZ = .5 / Math.abs(slope), frontZ = .5, hitZ;
      for (let step = 0; step < bank.grid.length * 3; step++) {
        if (sideZ < frontZ) { hitZ = sideZ; lateral += sign; sideZ += 1 / Math.abs(slope); }
        else { hitZ = frontZ; forward++; frontZ += .55; }
        const r = row + dr * forward + dc * lateral;
        const c = column + dc * forward - dr * lateral;
        if (bank.grid[r]?.[c] !== 0) break;
      }
      const span = spans.find((s) => screenX >= s.left && screenX <= s.right);
      const t = (screenX - span.left) / (span.right - span.left);
      const paintedCeiling = 300 - 160 * ((1 - t) / span.zLeft + t / span.zRight);
      assert.ok(Math.abs(paintedCeiling - (300 - 160 / hitZ)) < 1e-6, `${q.id}: ceiling at x=${screenX}`);
    }
  }
});

function advance(engine, milliseconds) {
  for (let left = milliseconds; left > 0; left -= 1_000) engine.tick(Math.min(1_000, left));
}

function startMazeGame(seed = 7) {
  let next = seed;
  const engine = new GameEngine({ rules, zones, onSave() {}, seedFactory: () => next++ });
  engine.setInputStatus(true, '測試 TouchService 已就緒');
  engine.startSession({ initialPlayerCount: 0 });
  engine.join('P1');
  engine.selectGame('map_view');
  engine.confirmGameSelection();
  engine.startAfterTutorial();
  advance(engine, 3_000);
  assert.equal(engine.state.phase, 'playing');
  return engine;
}

test('maze bank: every question has exactly one option showing the answer picture', () => {
  const bank = loadMazeBank();
  assert.equal(bank.optionCount, 6);
  assert.ok(bank.questions.length >= 60);
  for (const level of ['easy', 'medium', 'hard']) assert.ok(bank.byDifficulty[level].length >= 20, level);
  for (const q of bank.questions) {
    const target = visibleMazePicture(bank.grid, q.answer.cell, q.answer.heading);
    const matching = q.options.filter((o) => visibleMazePicture(bank.grid, o.cell, o.heading) === target);
    assert.deepEqual(matching.map((o) => o.label), [q.answer.option], q.id);
    for (const o of q.options) {
      const { row, column } = parseMazeCell(o.cell);
      assert.equal(bank.grid[row][column], 0, `${q.id} option ${o.label} must stand on floor`);
    }
  }
});

test('runtime maze bank matches the approved review bank exactly', () => {
  const review = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/maze-locate/questions/questions.json'), 'utf8'));
  const runtime = loadMazeBank();
  assert.equal(runtime.questions.length, 102);
  assert.equal(runtime.mapId, review.mapId);
  assert.deepEqual(runtime.questions, review.questions.map(({ id, difficulty, answer, options }) => ({ id, difficulty, answer, options })));
});

test('maze recovery preserves completed results and avoids repeating them', () => {
  const first = startMazeGame(19);
  const question = first.state.currentRound.question;
  first.act('P1', { type: 'select', id: question.correctId });
  first.act('P1', { type: 'confirm' });
  const recovered = new GameEngine({ rules, zones, initialState: structuredClone(first.state), seedFactory: () => 19, onSave() {} });
  recovered.setInputStatus(true, 'test');
  assert.equal(recovered.state.phase, 'round_results');
  assert.equal(createStageSnapshot(recovered, recovered.rules, zones).results[0].answer.mazeId, question.mazeId);
  advance(recovered, (rules.common.roundResultsSeconds + rules.common.countdownSeconds) * 1_000 + 1_000);
  assert.equal(recovered.state.currentRound.round, 2);
  assert.notEqual(recovered.state.currentRound.question.mazeId, question.mazeId);
});

test('saved object-view sessions keep their old mode with the new default bank', () => {
  const oldRules = structuredClone(rules);
  oldRules.rulesVersion = '1.0.19';
  oldRules.games.map_view.questionMode = 'object_views';
  const old = new GameEngine({ rules: oldRules, zones, seedFactory: () => 7, onSave() {} });
  old.setInputStatus(true, 'test'); old.startSession({ initialPlayerCount: 0 }); old.join('P1');
  old.selectGame('map_view'); old.confirmGameSelection(); old.startAfterTutorial(); advance(old, 3_000);
  const recovered = new GameEngine({ rules, zones, initialState: structuredClone(old.state), seedFactory: () => 8, onSave() {} });
  recovered.setInputStatus(true, 'test');
  assert.equal(recovered.rules.games.map_view.questionMode, 'object_views');
  recovered.startAfterTutorial(); advance(recovered, 3_000);
  assert.equal(createStageSnapshot(recovered, recovered.rules, zones).currentRound.question.kind, 'object_views');
});

test('direct maze rounds use only easy and medium maps and accept answers through all 20 rounds', () => {
  const engine = startMazeGame();
  const seen = [];
  for (let round = 1; round <= rules.games.map_view.rounds; round++) {
    const current = engine.state.currentRound;
    assert.equal(current.round, round);
    const q = current.question;
    assert.equal(q.kind, 'maze_locate');
    assert.equal(q.difficulty, bandFor(round).mazeDifficulty);
    assert.equal(q.difficulty, round <= 6 ? 'easy' : 'medium');
    assert.equal(q.mapSize, round <= 6 ? 7 : 9);
    assert.equal(q.layout.length, q.mapSize);
    assert.ok(q.layout.every((row) => row.length === q.mapSize));
    seen.push(q.mazeId);
    engine.act('P1', { type: 'select_position', cell: q.correct.cell });
    engine.act('P1', { type: 'select_heading', heading: q.correct.heading });
    engine.act('P1', { type: 'confirm' });
    assert.equal(engine.state.phase, 'round_results');
    assert.equal(engine.state.results[0].answer.mazeId, q.mazeId);
    assert.equal(engine.state.results[0].rows[0].completed, true);
    if (round < rules.games.map_view.rounds) {
      advance(engine, (rules.common.roundResultsSeconds + rules.common.countdownSeconds) * 1_000 + 1_000);
      assert.equal(engine.state.phase, 'playing');
    }
  }
  assert.equal(new Set(seen).size, seen.length, 'no question repeats within the 20 rounds');
});

test('maze projection shows the view and six positions but no answer until results', () => {
  const engine = startMazeGame(11);
  const q = engine.state.currentRound.question;
  const view = createStageSnapshot(engine, rules, zones).currentRound.question;
  assert.equal(view.kind, 'maze_locate');
  assert.equal(view.correctId, undefined);
  assert.equal(view.correct, undefined);
  assert.equal(view.mazeId, undefined);
  assert.ok(view.choices.every((c) => Object.keys(c).sort().join() === 'cell,heading,id'));
  assert.deepEqual(view.choices.map((c) => c.id), ['1', '2', '3', '4', '5', '6']);
  const { row, column } = parseMazeCell(q.correct.cell);
  assert.equal(view.viewSvg, renderViewSvg(loadMazeBank().grid, row, column, q.correct.heading));
  assert.equal(view.layout.length, 23);

  const wrong = q.choices.find((c) => !c.correct);
  engine.act('P1', { type: 'select', id: wrong.id });
  engine.act('P1', { type: 'confirm' });
  const player = engine.state.currentRound.players.P1;
  assert.equal(player.doneAtMs, null);
  assert.equal(player.selection, null, 'a wrong answer clears the selection');
  assert.ok(player.wrongUntilMs > engine.state.currentRound.elapsedMs, 'a wrong answer locks the player');

  advance(engine, rules.games.map_view.wrongAnswerLockSeconds * 1_000);
  engine.act('P1', { type: 'select', id: q.correctId });
  engine.act('P1', { type: 'confirm' });
  const results = createStageSnapshot(engine, rules, zones).results[0];
  assert.equal(results.answer.correctId, q.correctId);
  assert.deepEqual(results.answer.correct, q.correct);
});

test('maze preflight checks every round and rules reject an unknown difficulty', () => {
  let seed = 1;
  const report = preflightGameQuestions(rules, { gameIds: ['map_view'], seedFactory: () => seed++ });
  assert.equal(report.passed, true, JSON.stringify(report.games));
  assert.equal(report.checkedRounds, rules.games.map_view.rounds);
  const bad = structuredClone(rules);
  bad.games.map_view.difficultyBands[0].mazeDifficulty = 'insane';
  assert.throws(() => validateGameRules(bad), /easy、medium 或 hard/);
  const badMode = structuredClone(rules);
  badMode.games.map_view.questionMode = 'something_else';
  assert.throws(() => validateGameRules(badMode), /questionMode 設定不支援/);
});
