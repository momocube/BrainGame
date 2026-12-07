import { CAD_SCENE } from './projection-layout.mjs';
import { createIdleSimulation, IDLE_WALLS, IDLE_FLOOR, IDLE_WALL_LENGTH, IDLE_WALL_HEIGHT, idleWallCopies, idleNumberOpacity } from './idle-model.mjs';

/** All wall effects share one panorama; each physical face displays its own slice. */
export function createIdleParticles(canvas, flashCanvas) {
  const ctx = canvas.getContext('2d', { alpha: true });
  const flashCtx = flashCanvas.getContext('2d', { alpha: true });
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const width = CAD_SCENE.width, height = CAD_SCENE.height;
  canvas.width = width / 2;
  canvas.height = height / 2;
  flashCanvas.width = width / 2;
  flashCanvas.height = height / 2;
  let seed = 704;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const particles = Array.from({ length: 210 }, () => ({
    x: random() * width, y: random() * height, radius: 2 + random() * 4,
    vx: (random() - .5) * 14, vy: -8 - random() * 18,
    phase: random() * Math.PI * 2, gold: random() < .25
  }));
  const wallParticles = Array.from({ length: 180 }, () => ({
    x: random() * IDLE_WALL_LENGTH, y: random() * IDLE_WALL_HEIGHT, radius: 2 + random() * 4,
    vx: 16 + random() * 22, vy: -8 - random() * 18,
    phase: random() * Math.PI * 2, gold: random() < .25
  }));
  const simulation = createIdleSimulation(random);
  let active = false, numbersOnly = false, frameId = null, previousPaint = null, hadFlashes = false;
  let excluded = [], exclusionKey = '[]';
  // Cache the expensive gradients and text shadows; frames only move images.
  function radialSprite(stops, core = false) {
    const image = document.createElement('canvas'); image.width = image.height = 128;
    const context = image.getContext('2d');
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [offset, color] of stops) gradient.addColorStop(offset, color);
    context.fillStyle = gradient; context.fillRect(0, 0, 128, 128);
    if (core) {
      context.beginPath(); context.arc(64, 64, 64 / 6, 0, Math.PI * 2);
      context.fillStyle = stops[0][1]; context.fill();
    }
    return image;
  }
  const particleSprites = [
    radialSprite([[0, '#45e3da'], [1, '#45e3da00']], true),
    radialSprite([[0, '#ffd256'], [1, '#ffd25600']], true)
  ];
  const stepGlow = radialSprite([[0, '#f5fffa'], [.18, '#cefff4cc'], [.5, '#76e7d94d'], [1, '#76e7d900']]);
  const stepRipple = radialSprite([[0, '#b9fff000'], [.80, '#b9fff000'], [.86, '#b9fff026'], [.9, '#ecfffec9'], [.94, '#b9fff038'], [1, '#b9fff000']]);
  const glyphs = new Map();
  function textSprite(text, color, small = false) {
    const key = `${small}:${color}:${text}`;
    if (glyphs.has(key)) return glyphs.get(key);
    const image = document.createElement('canvas');
    const w = small ? 272 : 220, h = small ? 56 : 184;
    image.width = w / 2; image.height = h / 2;
    const context = image.getContext('2d'); context.scale(.5, .5);
    context.textAlign = 'center'; context.textBaseline = 'middle';
    context.font = small ? '700 36px "Segoe UI", sans-serif' : '900 112px "Segoe UI", "Microsoft JhengHei", sans-serif';
    context.fillStyle = color;
    if (!small) { context.shadowColor = color; context.shadowBlur = 20; }
    context.fillText(text, w / 2, h / 2, small ? 250 : 142);
    if (glyphs.size >= 128) glyphs.delete(glyphs.keys().next().value);
    glyphs.set(key, image);
    return image;
  }
  const wrap = (value, size) => ((value % size) + size) % size;
  function wallTransform(context, wall) {
    context.translate(wall.x, wall.y); context.rotate(wall.angle);
    context.translate(-wall.width / 2, -wall.height / 2);
    context.beginPath(); context.rect(0, 0, wall.width, wall.height); context.clip();
  }
  function paintFlashes() {
    if (!flashCtx) return;
    if (!simulation.flashes.length && !hadFlashes) return;
    hadFlashes = simulation.flashes.length > 0;
    flashCtx.setTransform(.5, 0, 0, .5, 0, 0);
    flashCtx.clearRect(0, 0, width, height);
    for (const flash of simulation.flashes) {
      const progress = Math.min(1, flash.age / .75);
      const eased = 1 - (1 - progress) ** 3, radius = 48 + eased * 140;
      const draw = (x, y) => {
        const fade = (1 - progress) ** 1.5;
        flashCtx.globalAlpha = .42 * fade;
        flashCtx.drawImage(stepGlow, x - radius, y - radius, radius * 2, radius * 2);
        flashCtx.globalAlpha = .72 * fade;
        flashCtx.drawImage(stepRipple, x - radius, y - radius, radius * 2, radius * 2);
        const inner = radius * .72;
        flashCtx.globalAlpha = .24 * fade * Math.sin(Math.PI * progress);
        flashCtx.drawImage(stepRipple, x - inner, y - inner, inner * 2, inner * 2);
        flashCtx.globalAlpha = 1;
      };
      if (flash.face === 2) {
        flashCtx.save();
        flashCtx.beginPath(); flashCtx.rect(IDLE_FLOOR.x, IDLE_FLOOR.y, IDLE_FLOOR.width, IDLE_FLOOR.height); flashCtx.clip();
        draw(flash.x, flash.y);
        flashCtx.restore();
      } else {
        for (const wall of IDLE_WALLS) {
          flashCtx.save(); wallTransform(flashCtx, wall);
          for (const x of idleWallCopies(wall, flash.wallPoint.x, radius)) draw(x, flash.wallPoint.y);
          flashCtx.restore();
        }
      }
    }
  }
  function drawParticle(p, x, y, seconds) {
    const opacity = .35 + .2 * Math.sin(seconds * .8 + p.phase);
    ctx.globalAlpha = opacity;
    ctx.drawImage(particleSprites[Number(p.gold)], x - p.radius * 6, y - p.radius * 6, p.radius * 12, p.radius * 12);
    ctx.globalAlpha = 1;
  }
  function paint(time) {
    if (!ctx) return;
    ctx.setTransform(.5, 0, 0, .5, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const seconds = time / 1000;
    // The lobby and games need only faint white numbers. Skip standby particles and
    // glows, and blend each glyph directly instead of filtering a full canvas.
    if (!numbersOnly) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(640, 0, 2048, height);
      ctx.rect(0, 640, width, 1408);
      ctx.clip();
      ctx.fillStyle = '#02050c';
      ctx.fillRect(0, 0, width, height);
      ctx.beginPath(); ctx.rect(IDLE_FLOOR.x, IDLE_FLOOR.y, IDLE_FLOOR.width, IDLE_FLOOR.height); ctx.clip();
      for (const p of particles) {
        const x = wrap(p.x + p.vx * seconds + Math.sin(seconds * .16 + p.phase) * 26, width);
        const y = wrap(p.y + p.vy * seconds, height);
        drawParticle(p, x, y, seconds);
      }
      ctx.restore();
    }
    for (const wall of IDLE_WALLS) {
      ctx.save(); wallTransform(ctx, wall);
      if (!numbersOnly) for (const p of wallParticles) {
        const wallX = p.x + p.vx * seconds + Math.sin(seconds * .16 + p.phase) * 26;
        const y = wrap(p.y + p.vy * seconds, IDLE_WALL_HEIGHT);
        for (const x of idleWallCopies(wall, wallX, p.radius * 6)) drawParticle(p, x, y, seconds);
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const n of simulation.numbers) {
        ctx.globalAlpha = (numbersOnly ? .14 : 1) * (reducedMotion.matches ? 1 : idleNumberOpacity(n.age, n.value));
        const glyph = textSprite(String(n.value), n.color);
        for (const x of idleWallCopies(wall, n.x, 110)) ctx.drawImage(glyph, x - 110, n.y - 92, 220, 184);
      }
      ctx.shadowBlur = 0;
      if (!numbersOnly) for (const burst of simulation.bursts) {
        ctx.globalAlpha = 1 - burst.age / 1.2;
        const radius = 80 + burst.age * 80;
        for (const x of idleWallCopies(wall, burst.x, Math.max(130, radius + 4))) {
          ctx.beginPath(); ctx.arc(x, burst.y, radius, 0, Math.PI * 2);
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.stroke();
          ctx.drawImage(textSprite(burst.label, '#ffffff', true), x - 136, Math.max(28, burst.y - 100 - burst.age * 20) - 28, 272, 56);
        }
      }
      ctx.restore();
    }
    // Back in global CAD coordinates: clear the full station, including any
    // transparent UI and an 8px gutter. Overlapping clear regions stay empty.
    for (const r of excluded) ctx.clearRect(r.x - 8, r.y - 8, r.width + 16, r.height + 16);
    if (!numbersOnly) paintFlashes();
  }
  function animate(time) {
    frameId = null;
    if (!active || document.hidden) { simulation.clearFlashes(); return; }
    // Follow display refresh: comparing rounded RAF timestamps with 1/30 s
    // skipped extra frames and often turned the former 30 fps limit into 20 fps.
    {
      const dt = previousPaint === null ? 0 : Math.max(0, (time - previousPaint) / 1000);
      if (!reducedMotion.matches) simulation.step(dt);
      else {
        for (const flash of simulation.flashes) flash.age += dt;
        for (let i = simulation.flashes.length - 1; i >= 0; i--) if (simulation.flashes[i].age >= .75) simulation.flashes.splice(i, 1);
      }
      paint(reducedMotion.matches ? 0 : time); previousPaint = time;
    }
    if (!reducedMotion.matches || simulation.flashes.length) frameId = requestAnimationFrame(animate);
  }
  function refresh() {
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    previousPaint = null;
    if (!active || document.hidden) { simulation.clearFlashes(); return; }
    paint(reducedMotion.matches ? 0 : performance.now());
    if (!reducedMotion.matches || simulation.flashes.length) frameId = requestAnimationFrame(animate);
  }
  reducedMotion.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  return {
    flash(x, y) {
      if (!active || numbersOnly || document.hidden) return;
      if (simulation.flash(x, y) && frameId === null) refresh();
    },
    setActive(value, presentation = 'standby', protectedRects = []) {
      const background = presentation !== 'standby';
      const key = JSON.stringify(protectedRects);
      if (active === value && numbersOnly === background && exclusionKey === key) return;
      active = value;
      numbersOnly = background;
      excluded = protectedRects;
      exclusionKey = key;
      canvas.hidden = !active;
      flashCanvas.hidden = !active || numbersOnly;
      simulation.clearFlashes();
      refresh();
    }
  };
}
