import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GameEngine } from '../src/game-engine.mjs';

const rules = JSON.parse(fs.readFileSync(new URL('../config/game-rules.v1.json', import.meta.url)));
const zones = {
  ...JSON.parse(fs.readFileSync(new URL('../config/player-zones.704.json', import.meta.url))),
  profilePlan: JSON.parse(fs.readFileSync(new URL('../config/player-layouts.704.json', import.meta.url)))
};
const start = (gameId, count = 1) => {
  const engine = new GameEngine({ rules, zones, seedFactory: () => 704 });
  engine.startSession({ initialPlayerCount: count });
  engine.selectGame(gameId); engine.confirmGameSelection(); engine.startAfterTutorial(); engine.tick(3_000);
  return engine;
};
const advance = (engine, ms) => { while (ms > 0) { const step = Math.min(1_000, ms); engine.tick(step); ms -= step; } };

test('v66 uses the requested progressive sequence and poker windows', () => {
  assert.deepEqual(rules.games.memory_sequence.memorySecondsByRound, [5, 6, 7, 8, 9, 11, 12, 13, 14, 15]);
  assert.deepEqual(rules.games.memory_sequence.answerSecondsByRound, [12, 14, 16, 18, 20, 22, 24, 26, 28, 30]);
  assert.equal(rules.games.memory_poker.selectionSeconds, 30);
  assert.equal(rules.games.memory_poker.revealCountdownSeconds, 0);
  assert.equal(rules.games.memory_poker.answerRevealSeconds, 10);
  assert.equal(rules.rulesVersion, '1.0.42');
});

test('sequence round ends at the configured full answer deadline', () => {
  const engine = start('memory_sequence');
  const round = engine.state.currentRound;
  assert.equal(round.limitMs, (round.question.memorySeconds + round.question.answerSeconds) * 1_000);
  advance(engine, round.question.memorySeconds * 1_000 + round.question.answerSeconds * 1_000 - 1);
  assert.equal(engine.state.phase, 'playing');
  engine.tick(1);
  assert.equal(engine.state.phase, 'round_results');
});

test('sequence elimination does not end a solo round before the full answer deadline', () => {
  const engine = start('memory_sequence');
  const round = engine.state.currentRound;
  advance(engine, round.question.memorySeconds * 1_000);
  const player = round.players.P1;
  // Three wrong presses consume all hearts, but the clock must continue.
  for (let i = 0; i < 3; i++) {
    engine.act('P1', { index: player.values.indexOf(2) });
    advance(engine, rules.games.memory_sequence.wrongAnswerLockSeconds * 1_000);
  }
  assert.equal(player.hearts, 0);
  assert.notEqual(player.eliminatedAtMs, null);
  assert.equal(engine.state.phase, 'playing');
  const remaining = round.limitMs - round.elapsedMs;
  advance(engine, remaining - 1);
  assert.equal(engine.state.phase, 'playing');
  engine.tick(1);
  assert.equal(engine.state.phase, 'round_results');
});

test('ties receive the full occupied-rank integer score and later ranks remain occupied', () => {
  const engine = start('zero_sum_grid', 4);
  const players = engine.state.currentRound.players;
  players.P1.doneAtMs = 1_000; players.P2.doneAtMs = 2_000; players.P3.doneAtMs = 2_000; players.P4.doneAtMs = 3_000;
  engine.finishRound('test');
  const rows = Object.fromEntries(engine.state.results[0].rows.map(row => [row.zoneId, row]));
  assert.deepEqual([rows.P1.rank, rows.P2.rank, rows.P3.rank, rows.P4.rank], [1, 2, 2, 4]);
  assert.deepEqual([rows.P1.score, rows.P2.score, rows.P3.score, rows.P4.score], [10, 7, 7, 1]);
  for (const row of Object.values(rows)) assert.equal(Number.isInteger(row.score), true);
});

test('equal poker hands use confirmation time as the tie breaker', () => {
  const engine = start('memory_poker', 2);
  const round = engine.state.currentRound;
  const [p1, p2] = [round.players.P1, round.players.P2];
  p1.selected = [0, 1]; p2.selected = [0, 1];
  p1.doneAtMs = 1_000; p2.doneAtMs = 2_000;
  p1.locked = true; p2.locked = true;
  engine.finishRound('test');
  const rows = Object.fromEntries(engine.state.results[0].rows.map(row => [row.zoneId, row]));
  assert.equal(rows.P1.rank, 1);
  assert.equal(rows.P2.rank, 2);
  assert.equal(Number.isInteger(rows.P1.score), true);
  assert.equal(Number.isInteger(rows.P2.score), true);
});
