import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GameEngine } from '../src/game-engine.mjs';

const read = file => JSON.parse(fs.readFileSync(new URL('../config/' + file, import.meta.url)));
const rules = read('game-rules.v1.json');
const zones = { ...read('player-zones.704.json'), profilePlan: read('player-layouts.704.json') };
const start = (gameId, count = 1) => {
  const engine = new GameEngine({ rules, zones, seedFactory: () => 704 });
  engine.startSession({ initialPlayerCount: count });
  engine.selectGame(gameId); engine.confirmGameSelection(); engine.startAfterTutorial(); engine.tick(3_000);
  return engine;
};
const advance = (engine, ms) => { while (ms > 0) { const step = Math.min(1_000, ms); engine.tick(step); ms -= step; } };

test('v65 uses the balanced round schedules and 50-point first-place totals', () => {
  assert.deepEqual(rules.games.solid_puzzle.firstPlacePointsByRound, [10, 10, 10, 10, 10]);
  assert.deepEqual(rules.games.slitherlink.playSecondsByRound, [60, 120, 180]);
  assert.deepEqual(rules.games.slitherlink.firstPlacePointsByRound, [10, 15, 25]);
  assert.deepEqual(rules.games.minesweeper.firstPlacePointsByRound, [20, 30]);
  assert.equal(rules.games.memory_poker.memorySeconds + rules.games.memory_poker.selectionSeconds, 50);
  assert.equal(rules.games.memory_poker.answerRevealSeconds, 10);
  assert.deepEqual(rules.games.memory_sequence.memorySecondsByRound, [5, 6, 7, 8, 9, 11, 12, 13, 14, 15]);
  assert.deepEqual(rules.games.memory_sequence.answerSecondsByRound, [12, 14, 16, 18, 20, 22, 24, 26, 28, 30]);
  for (const config of Object.values(rules.games)) assert.equal((config.firstPlacePointsByRound ?? []).reduce((a, b) => a + b, 0), 50);
});

test('deadline auto-submits a complete numeric answer that was not confirmed', () => {
  const engine = start('zero_sum_grid', 2);
  const player = engine.state.currentRound.players.P1;
  for (const key of String(engine.state.currentRound.question.answers.length)) engine.act('P1', { key });
  assert.equal(player.doneAtMs, null);
  advance(engine, engine.state.currentRound.limitMs);
  const row = engine.state.results[0].rows.find(item => item.zoneId === 'P1');
  assert.equal(row.completed, true);
  assert.equal(row.elapsedMs, engine.state.results[0].elapsedMs);
});

test('poker accepts one selected card only at deadline and ranks it below two-card hands', () => {
  const engine = start('memory_poker', 2);
  advance(engine, rules.games.memory_poker.memorySeconds * 1_000);
  engine.act('P1', { type: 'toggle_card', index: 0 });
  engine.act('P2', { type: 'toggle_card', index: 1 });
  engine.act('P2', { type: 'toggle_card', index: 2 });
  assert.equal(engine.state.currentRound.players.P1.locked, false);
  advance(engine, engine.state.currentRound.limitMs - engine.state.currentRound.elapsedMs);
  const rows = Object.fromEntries(engine.state.results[0].rows.map(row => [row.zoneId, row]));
  assert.equal(rows.P1.deadlineOneCard, true);
  assert.equal(rows.P1.pokerHand.labels.length, 4);
  assert.equal(rows.P2.pokerHand.labels.length, 5);
  assert.ok(rows.P1.rank > rows.P2.rank);
});

test('sequence wrong answers keep progress and lock the player for two seconds', () => {
  const engine = start('memory_sequence');
  const player = engine.state.currentRound.players.P1;
  advance(engine, engine.state.currentRound.question.memorySeconds * 1_000);
  const indexOf = value => player.values.indexOf(value);
  engine.act('P1', { index: indexOf(1) }); engine.act('P1', { index: indexOf(2) });
  engine.act('P1', { index: indexOf(1) });
  assert.equal(player.progress, 2);
  assert.equal(player.hearts, 2);
  assert.equal(player.wrongUntilMs, engine.state.currentRound.elapsedMs + 2_000);
  engine.act('P1', { index: indexOf(3) });
  assert.equal(player.progress, 2, 'input during the lock is ignored');
  engine.tick(2_000);
  engine.act('P1', { index: indexOf(3) });
  assert.equal(player.progress, 3);
});

test('linear round scoring gives the configured first and last points and averages ties', () => {
  const engine = start('zero_sum_grid', 4);
  const players = engine.state.currentRound.players;
  players.P1.doneAtMs = 1_000; players.P2.doneAtMs = 2_000; players.P3.doneAtMs = 2_000; players.P4.doneAtMs = 3_000;
  engine.finishRound('test');
  const rows = Object.fromEntries(engine.state.results[0].rows.map(row => [row.zoneId, row]));
  assert.deepEqual([rows.P1.score, rows.P2.score, rows.P3.score, rows.P4.score], [10, 7, 7, 1]);
});
