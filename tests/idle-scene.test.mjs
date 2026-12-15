import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { createIdleSimulation, idleSurfaceAt, idleWallCopies, idleWallPoint, IDLE_WALLS, IDLE_WALL_LENGTH, IDLE_WALL_HEIGHT, wrapWallX, idleNumberSpeed, idleNumberOpacity } from '../public/idle-model.mjs';
import { createIdleInput } from '../src/idle-input.mjs';
import { handleMouseInput } from '../src/mouse-input.mjs';
import { GameEngine } from '../src/game-engine.mjs';
import { openingFrame, lobbyArrivalFrame, OPENING_DURATION_MS, LOBBY_ARRIVAL_MS } from '../public/session-opening.mjs';
import { stageStructureKey } from '../public/stage-rendering.mjs';

const read = (file) => JSON.parse(fs.readFileSync(new URL(`../config/${file}`, import.meta.url), 'utf8'));
function engine() {
  return new GameEngine({ rules: read('game-rules.v1.json'), zones: {
    ...read('player-zones.704.json'), profilePlan: read('player-layouts.704.json')
  } });
}
function random() {
  let seed = 704;
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}

test('opening fades standby for exactly two seconds then introduces the game and safety', () => {
  assert.deepEqual(openingFrame(0), { idleOpacity: 1, page: null, pageOpacity: 0 });
  assert.equal(openingFrame(1000).idleOpacity, .5);
  assert.equal(openingFrame(1999).page, null);
  assert.deepEqual(openingFrame(2000), { idleOpacity: 0, page: 'welcome', pageOpacity: 0 });
  assert.equal(openingFrame(3000).pageOpacity, 1);
  assert.equal(openingFrame(8000).page, 'introduction');
  assert.equal(openingFrame(18000).page, 'safety');
  assert.equal(openingFrame(34000).page, 'safety');
  assert.equal(openingFrame(36000).page, 'safety-environment');
  assert.equal(openingFrame(52000).page, 'safety-environment');
  assert.equal(openingFrame(OPENING_DURATION_MS).page, null);
});

test('opening blocks play, does not consume session time and automatically enters the lobby', () => {
  const game = engine(); game.startSession({ opening: true });
  assert.equal(game.state.phase, 'opening');
  assert.throws(() => game.selectGame('memory_poker'));
  game.handleTouchFrame({ v: 1, venue: '704', events: [{ id: 1, phase: 'down', face: 0, px: [320, 2176] }], alive: [1] });
  assert.equal(game.contacts.size, 0);
  const first = game.snapshot(); game.tick(17000);
  assert.equal(game.state.sessionElapsedMs, 0);
  assert.equal(game.state.openingElapsedMs, 17000);
  assert.equal(stageStructureKey(first), stageStructureKey(game.snapshot()));
  game.tick(OPENING_DURATION_MS - 17000);
  assert.equal(game.state.phase, 'lobby');
  assert.equal(game.state.sessionElapsedMs, 0);
  assert.equal(game.state.openingElapsedMs, null);
  assert.deepEqual(game.state.participantIds, ['P1', 'P2', 'P3', 'P4']);
  game.tick(1000); assert.equal(game.state.sessionElapsedMs, 1000);
});

test('opening pauses and resumes at the same point and staff can enter the lobby', () => {
  const game = engine(); game.startSession({ opening: true }); game.tick(9500);
  game.pause(); game.tick(5000);
  assert.equal(game.state.openingElapsedMs, 9500);
  game.resume(); game.tick(game.rules.common.resumeCountdownSeconds * 1000);
  assert.equal(game.state.phase, 'opening');
  assert.equal(game.state.openingElapsedMs, 9500);
  assert.equal(game.state.sessionElapsedMs, 0);
  game.tick(500); assert.equal(game.state.openingElapsedMs, 10000);
  game.returnToLobby();
  assert.equal(game.state.phase, 'lobby');
  assert.equal(game.state.openingElapsedMs, null);
  game.selectGame('memory_poker'); assert.equal(game.state.phase, 'game_preview');
});

test('idle effects cover floor and physical walls, excluding entrance and blank corners', () => {
  assert.equal(idleSurfaceAt(1664, 1344), 2);
  for (const [x, y, face] of [[1664, 320, 0], [320, 1344, 1], [3008, 1344, 3], [2048, 2368, 4], [768, 2368, 6]]) {
    assert.equal(idleSurfaceAt(x, y), face);
  }
  for (const point of [[1100, 2368], [100, 100], [3300, 2600], [NaN, 100], [-1, 700]]) assert.equal(idleSurfaceAt(...point), null);
});

test('staff can add players throughout opening, preserves progress and stops at capacity', () => {
  const game = engine(); game.startSession({ opening: true }); game.tick(18000);
  for (let count = 5; count <= 10; count++) assert.equal(game.joinFromZone('P1'), `P${count}`);
  assert.equal(game.state.phase, 'opening');
  assert.equal(game.state.openingElapsedMs, 18000);
  assert.equal(game.state.sessionElapsedMs, 0);
  game.returnToLobby();
  assert.equal(game.snapshot().layout.participantCount, 10);
  assert.throws(() => game.joinFromZone('P1'));
  game.selectGame('memory_poker');
  assert.throws(() => game.joinFromZone('P1'), /只能在大廳加入/);
});

test('lobby reveals floor first and prevents touches selecting invisible games; pause and reconnect keep progress', () => {
  const game = engine(); game.startSession({ opening: true }); game.returnToLobby();
  const zone = game.menuSlots()[0].zoneId;
  const first = game.snapshot();
  game.tick(1500);
  assert.deepEqual(lobbyArrivalFrame(game.state.lobbyArrivalElapsedMs), { floorOpacity: 1, wallOpacity: 0 });
  assert.equal(game.lobbyGameAt(zone, .5, .6), null);
  assert.equal(stageStructureKey(first), stageStructureKey(game.snapshot()));
  game.joinFromZone('P1');
  assert.equal(game.state.lobbyArrivalElapsedMs, 1500, 'adding a player does not restart the entrance');
  game.pause(); game.tick(10000);
  assert.equal(game.state.lobbyArrivalElapsedMs, 1500);
  game.resume(); game.tick(game.rules.common.resumeCountdownSeconds * 1000);
  assert.equal(game.state.lobbyArrivalElapsedMs, 1500);
  game.tick(1000);
  assert.deepEqual(lobbyArrivalFrame(game.snapshot().lobbyArrivalElapsedMs), { floorOpacity: 1, wallOpacity: .5 });
  assert.equal(game.lobbyGameAt(zone, .5, .6), null);
  game.tick(LOBBY_ARRIVAL_MS - 2500);
  const gameId = game.lobbyGameAt(zone, .5, .6);
  assert.ok(gameId);
  game.selectGame(gameId); game.returnToLobby();
  assert.equal(game.state.lobbyArrivalElapsedMs, 0, 'returning to lobby repeats the floor-first entrance');
});

test('colliding idle numbers merge once, preserve the sum and replenish within bounds', () => {
  const scene = createIdleSimulation(random());
  const original = scene.numbers[0];
  scene.numbers.splice(0, scene.numbers.length,
    { ...original, id: -1, x: 500, y: 300, value: 8, vx: 20, vy: 0, cooldown: 0 },
    { ...original, id: -2, x: 640, y: 300, value: 17, vx: -20, vy: 0, cooldown: 0 }
  );
  scene.step(.03);
  assert.deepEqual(scene.numbers.map((n) => n.value), [25]);
  assert.ok(Math.abs(Math.hypot(scene.numbers[0].vx, scene.numbers[0].vy) - idleNumberSpeed(25)) < 1e-8);
  assert.equal(idleNumberOpacity(scene.numbers[0].age, 25), 0);
  assert.equal(scene.bursts[0].label, '8 + 17 = 25');
  scene.step(.03);
  assert.equal(scene.numbers[0].value, 25);
  for (let i = 0; i < 2400; i++) {
    scene.step(.05);
    assert.ok(scene.numbers.length <= scene.target);
    for (const n of scene.numbers) {
      assert.ok(n.value >= 1 && n.value <= 198);
      assert.ok(n.x >= 0 && n.x < IDLE_WALL_LENGTH);
      assert.ok(n.y >= n.radius && n.y <= IDLE_WALL_HEIGHT - n.radius);
    }
  }
  assert.ok(scene.numbers.length > 0);
});

test('idle numbers are white, smaller values move faster, and new numbers fade in', () => {
  const scene = createIdleSimulation(random());
  for (const number of scene.numbers) {
    assert.equal(number.color, '#ffffff');
    assert.ok(Math.abs(Math.hypot(number.vx, number.vy) - idleNumberSpeed(number.value)) < 1e-8);
  }
  for (let value = 1; value < 198; value++) assert.ok(idleNumberSpeed(value) > idleNumberSpeed(value + 1));
  for (const value of [1, 99, 198]) {
    assert.equal(idleNumberOpacity(0, value), 0);
    assert.equal(idleNumberOpacity(.4, value), .5);
    assert.equal(idleNumberOpacity(.8, value), 1);
    assert.equal(idleNumberOpacity(value > 99 ? 2.4 : 45, value), 0);
  }
});

test('numbers cross each wall edge without bouncing, including the panorama wrap', () => {
  for (const wall of IDLE_WALLS) {
    const scene = createIdleSimulation(random()), n = scene.numbers[0];
    Object.assign(n, { x: wall.offset + wall.width - 1, y: 300, vx: 60, vy: 0 });
    scene.numbers.splice(1);
    scene.step(.05);
    assert.ok(Math.abs(n.x - wrapWallX(wall.offset + wall.width + 2)) < 1e-8);
    assert.equal(n.vx, 60, `face ${wall.face} must not reflect a number at its edge`);
    assert.equal(scene.numbers.length, 1);
  }
});

test('numbers and their collision glow continue across adjoining faces and the wrap seam', () => {
  for (const [beforeFace, afterFace] of [[0, 3], [3, 4], [6, 1], [1, 0]]) {
    const before = IDLE_WALLS.find(w => w.face === beforeFace), after = IDLE_WALLS.find(w => w.face === afterFace);
    const seam = before.offset + before.width;
    assert.deepEqual(idleWallCopies(before, seam + 10, 110), [before.width + 10]);
    assert.deepEqual(idleWallCopies(after, seam + 10, 110), [10]);
    const scene = createIdleSimulation(random()), original = scene.numbers[0];
    scene.numbers.splice(0, scene.numbers.length,
      { ...original, id: -1, x: wrapWallX(seam - 40), y: 300, value: 8, vx: 20, vy: 0, cooldown: 0 },
      { ...original, id: -2, x: wrapWallX(seam + 40), y: 300, value: 17, vx: -20, vy: 0, cooldown: 0 });
    scene.step(.03);
    assert.deepEqual(scene.numbers.map(n => n.value), [25]);
    assert.ok(Math.abs(scene.numbers[0].x - wrapWallX(seam)) < 1e-8);
    assert.equal(scene.bursts.length, 1);
    assert.equal(idleWallCopies(before, scene.bursts[0].x, 160).length, 1);
    assert.equal(idleWallCopies(after, scene.bursts[0].x, 160).length, 1);
  }
});

test('wall touches share panorama height and spread onto the next physical wall', () => {
  const scene = createIdleSimulation(random());
  scene.flash(2680, 320);
  assert.deepEqual(scene.flashes[0].wallPoint, { x: 2040, y: 320 });
  assert.deepEqual(idleWallCopies(IDLE_WALLS.find(w => w.face === 3), 2040, 150), [-8]);
  for (const wall of IDLE_WALLS) {
    const u = wall.width * .4, v = 240;
    const x = wall.x + (u - wall.width / 2) * Math.cos(wall.angle) - (v - 320) * Math.sin(wall.angle);
    const y = wall.y + (u - wall.width / 2) * Math.sin(wall.angle) + (v - 320) * Math.cos(wall.angle);
    const point = idleWallPoint(x, y, wall.face);
    assert.ok(Math.abs(point.x - wall.offset - u) < 1e-8);
    assert.ok(Math.abs(point.y - v) < 1e-8);
  }
});

test('the physical entrance stays blank rather than connecting non-adjacent wall edges', () => {
  assert.ok(IDLE_WALLS.every(wall => idleWallCopies(wall, 4992, 200).length === 0));
  assert.equal(idleSurfaceAt(1100, 2368), null);
  const right = IDLE_WALLS.find(w => w.face === 4), left = IDLE_WALLS.find(w => w.face === 6);
  assert.equal(left.offset - (right.offset + right.width), 512);
});

test('white footstep flashes are bounded and expire', () => {
  const scene = createIdleSimulation(random());
  assert.equal(scene.flash(1100, 2368), false);
  for (let i = 0; i < 100; i++) scene.flash(1500, 1200);
  assert.equal(scene.flashes.length, 64);
  for (let i = 0; i < 16; i++) scene.step(.05);
  assert.equal(scene.flashes.length, 0);
  scene.flash(1500, 1200);
  scene.step(1);
  assert.equal(scene.flashes.length, 0, 'a delayed render frame must not extend the flash lifetime');
});

test('idle TouchService contacts emit once per step without changing game state', () => {
  const game = engine(), emitted = [], relay = createIdleInput(game, (point) => emitted.push(point));
  const before = structuredClone(game.state);
  const contact = { id: 1, phase: 'down', face: 2, px: [1000, 1800] };
  const frame = (events, alive = [1]) => relay.frame({ events, alive });
  frame([contact]); frame([contact]); frame([{ ...contact, phase: 'move' }]);
  assert.deepEqual(emitted, [{ x: 1528, y: 1000, phaseRevision: game.phaseRevision }]);
  frame([{ ...contact, phase: 'up' }], []); frame([contact]);
  assert.equal(emitted.length, 2);
  frame([{ ...contact, id: 2, face: 0 }], [1, 2]);
  assert.equal(emitted.length, 2, 'mismatched physical face is ignored');
  assert.deepEqual(game.state, before);
  game.startSession(); frame([{ ...contact, id: 3 }], [3]);
  assert.equal(emitted.length, 2, 'gameplay cannot emit standby feedback');
});

test('idle mouse feedback validates revision and coordinates and supports floor clicks', () => {
  const game = engine(), emitted = [], relay = createIdleInput(game, (point) => emitted.push(point));
  const payload = { phase: 'down', px: [1000, 1800], phaseRevision: game.phaseRevision };
  handleMouseInput(game, payload, 'test', relay.pointer);
  handleMouseInput(game, { ...payload, phase: 'move' }, 'test', relay.pointer);
  handleMouseInput(game, { ...payload, phaseRevision: -1 }, 'test', relay.pointer);
  handleMouseInput(game, { ...payload, px: [2368, 2228] }, 'test', relay.pointer);
  assert.equal(emitted.length, 1);
  assert.equal(game.state.phase, 'idle');
  assert.throws(() => handleMouseInput(game, { ...payload, px: [-1, 0] }, 'test', relay.pointer));
});
