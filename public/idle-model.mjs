// One unfolded wall strip follows the room clockwise. The 512 px entrance lies
// between face 4 and face 6; objects travel through it but no pixels are projected there.
export const IDLE_WALL_HEIGHT = 640;
export const IDLE_WALL_LENGTH = 6912;
export const IDLE_WALLS = [
  { face: 0, offset: 0, x: 1664, y: 320, width: 2048, height: 640, angle: 0 },
  { face: 3, offset: 2048, x: 3008, y: 1344, width: 1408, height: 640, angle: Math.PI / 2 },
  { face: 4, offset: 3456, x: 2048, y: 2368, width: 1280, height: 640, angle: Math.PI },
  { face: 6, offset: 5248, x: 768, y: 2368, width: 256, height: 640, angle: Math.PI },
  { face: 1, offset: 5504, x: 320, y: 1344, width: 1408, height: 640, angle: -Math.PI / 2 }
];
export const IDLE_FLOOR = { x: 640, y: 640, width: 2048, height: 1408 };
export const NUMBER_COLORS = ['#ffffff'];
// A fixed speed per value keeps smaller numbers faster, including merged sums.
export const idleNumberSpeed = (value) => 22 + 110 / (1 + Math.max(1, value) / 14);
export function idleNumberOpacity(age, value) {
  const lifespan = value > 99 ? 2.4 : 45;
  const entering = Math.max(0, Math.min(1, age / .8));
  return entering * entering * (3 - 2 * entering) * Math.max(0, Math.min(1, (lifespan - age) / .6));
}
export const wrapWallX = (x) => ((x % IDLE_WALL_LENGTH) + IDLE_WALL_LENGTH) % IDLE_WALL_LENGTH;
const wallDistance = (from, to) => wrapWallX(to - from + IDLE_WALL_LENGTH / 2) - IDLE_WALL_LENGTH / 2;

/** Draw both halves of a glyph/glow when it straddles a corner, including the wrap seam. */
export function idleWallCopies(wall, x, extent) {
  const local = wrapWallX(x) - wall.offset;
  return [local - IDLE_WALL_LENGTH, local, local + IDLE_WALL_LENGTH]
    .filter((value) => value + extent > 0 && value - extent < wall.width);
}

export function idleWallPoint(x, y, face) {
  const wall = IDLE_WALLS.find((item) => item.face === face);
  if (!wall) return null;
  const dx = x - wall.x, dy = y - wall.y;
  return {
    x: wrapWallX(wall.offset + wall.width / 2 + dx * Math.cos(wall.angle) + dy * Math.sin(wall.angle)),
    y: wall.height / 2 - dx * Math.sin(wall.angle) + dy * Math.cos(wall.angle)
  };
}

export function idleSurfaceAt(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const floor = IDLE_FLOOR;
  if (x >= floor.x && x < floor.x + floor.width && y >= floor.y && y < floor.y + floor.height) return 2;
  for (const wall of IDLE_WALLS) {
    const dx = x - wall.x, dy = y - wall.y;
    const u = dx * Math.cos(wall.angle) + dy * Math.sin(wall.angle);
    const v = -dx * Math.sin(wall.angle) + dy * Math.cos(wall.angle);
    if (u >= -wall.width / 2 && u < wall.width / 2 && v >= -wall.height / 2 && v < wall.height / 2) return wall.face;
  }
  return null;
}

export function createIdleSimulation(random = Math.random) {
  let nextId = 0, refill = 0;
  const target = Math.floor(IDLE_WALLS.reduce((total, wall) => total + wall.width, 0) / 240);
  const numbers = [], bursts = [], flashes = [];
  function spawn() {
    const radius = 76;
    for (let attempt = 0; attempt < 40; attempt++) {
      const x = random() * IDLE_WALL_LENGTH;
      const y = radius + random() * (IDLE_WALL_HEIGHT - radius * 2);
      if (!IDLE_WALLS.some((wall) => x >= wall.offset && x < wall.offset + wall.width)) continue;
      if (numbers.some((n) => Math.hypot(wallDistance(n.x, x), n.y - y) < radius + n.radius + 12)) continue;
      const angle = random() * Math.PI * 2;
      const value = random() < .45 ? 1 + Math.floor(random() * 9) : 10 + Math.floor(random() * 90);
      const speed = idleNumberSpeed(value);
      numbers.push({ id: nextId++, x, y, radius, value,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        color: NUMBER_COLORS[Math.floor(random() * NUMBER_COLORS.length)], age: 0, cooldown: .8 });
      return;
    }
  }
  for (let i = 0; i < target; i++) spawn();
  return {
    numbers, bursts, flashes, target,
    flash(x, y) {
      const face = idleSurfaceAt(x, y);
      if (face === null) return false;
      flashes.push({ x, y, face, wallPoint: idleWallPoint(x, y, face), age: 0 });
      if (flashes.length > 64) flashes.shift();
      return true;
    },
    clearFlashes() { flashes.length = 0; },
    step(seconds) {
      const elapsed = Math.max(0, seconds), dt = Math.min(.05, elapsed);
      for (const flash of flashes) flash.age += elapsed;
      for (let i = flashes.length - 1; i >= 0; i--) if (flashes[i].age >= .75) flashes.splice(i, 1);
      for (const burst of bursts) burst.age += elapsed;
      for (let i = bursts.length - 1; i >= 0; i--) if (bursts[i].age >= 1.2) bursts.splice(i, 1);
      for (let i = numbers.length - 1; i >= 0; i--) if (numbers[i].age >= (numbers[i].value > 99 ? 2.4 : 45)) numbers.splice(i, 1);
      for (const n of numbers) {
        n.age += elapsed; n.cooldown = Math.max(0, n.cooldown - elapsed);
        n.x = wrapWallX(n.x + n.vx * dt); n.y += n.vy * dt;
        if (n.y < n.radius || n.y > IDLE_WALL_HEIGHT - n.radius) n.vy *= -1;
        n.y = Math.max(n.radius, Math.min(IDLE_WALL_HEIGHT - n.radius, n.y));
      }
      const consumed = new Set(), merged = [];
      for (let i = 0; i < numbers.length; i++) {
        const a = numbers[i];
        if (consumed.has(a.id) || a.cooldown > 0 || a.value > 99) continue;
        for (let j = i + 1; j < numbers.length; j++) {
          const b = numbers[j], dx = wallDistance(a.x, b.x);
          if (consumed.has(b.id) || b.cooldown > 0 || b.value > 99 || Math.hypot(dx, a.y - b.y) > a.radius + b.radius) continue;
          const x = wrapWallX(a.x + dx / 2), y = (a.y + b.y) / 2, value = a.value + b.value;
          const angle = Math.atan2(a.vy + b.vy || -1, a.vx + b.vx || 1);
          const speed = idleNumberSpeed(value);
          merged.push({ ...a, id: nextId++, x, y, value, age: 0, cooldown: 1.2,
            vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
          bursts.push({ x, y, age: 0, label: `${a.value} + ${b.value} = ${value}` });
          consumed.add(a.id); consumed.add(b.id);
          break;
        }
      }
      for (let i = numbers.length - 1; i >= 0; i--) if (consumed.has(numbers[i].id)) numbers.splice(i, 1);
      numbers.push(...merged);
      refill += dt;
      if (refill >= 1.5) {
        refill = 0;
        if (numbers.length < target) spawn();
      }
    }
  };
}
