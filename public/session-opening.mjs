export const OPENING_FADE_MS = 2000;
export const OPENING_DURATION_MS = 53000;
export const LOBBY_FLOOR_FIRST_MS = 2000;
export const LOBBY_ARRIVAL_MS = 3000;
export const OPENING_PAGES = [
  { id: 'welcome', start: 2000, end: 7000, eyebrow: '光域 704', title: '腦力競賽', subtitle: '一起觀察、記憶、推理，迎接你的腦力挑戰。' },
  { id: 'introduction', start: 7000, end: 17000, eyebrow: '遊戲介紹', title: '動動腦，也動動腳', lines: [
    '一起在牆上選遊戲、看玩法，再到自己的站位作答。',
    '看完教學，任一人按住地板中央的「長按開始」就能開始。',
    '遊戲中，站位旁的地板顯示你的累積總分。'
  ] },
  { id: 'safety', start: 17000, end: 35000, eyebrow: '場地安全須知 1／2', title: '輕踩、輕觸，保護自己也保護設備', prohibitions: [
    { image: './icons/safety/no-striking.png', label: '禁止拍打・拳打' },
    { image: './icons/safety/no-liquids.png', label: '禁止潑灑液體' },
    { image: './icons/safety/no-stomping.png', label: '禁止跳躍・重踩' }
  ] },
  { id: 'safety-environment', start: 35000, end: 53000, eyebrow: '場地安全須知 2／2', title: '留意周圍，有狀況立即停下', lines: [
    '不要跳躍落地、奔跑或推擠；慢步移動，避免跌倒與碰撞。',
    '與其他玩家保持距離，不拉扯他人，不跨越他人的作答區。',
    '勿踢踹、倚靠或攀爬設備，不坐臥地板，保持出入口暢通。',
    '發現燈磚鬆動、破損或地板濕滑，請停止使用並通知工作人員。',
    '感到不適、疼痛或受傷時，立即停止遊戲並告知工作人員。'
  ] }
];
const clamp = (value) => Math.max(0, Math.min(1, value));
const smooth = (value) => { const t = clamp(value); return t * t * (3 - 2 * t); };

export function lobbyArrivalFrame(elapsedMs) {
  return {
    floorOpacity: smooth(elapsedMs / 500),
    wallOpacity: smooth((elapsedMs - LOBBY_FLOOR_FIRST_MS) / (LOBBY_ARRIVAL_MS - LOBBY_FLOOR_FIRST_MS))
  };
}

export function openingFrame(elapsedMs) {
  const elapsed = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0);
  const page = OPENING_PAGES.find(item => elapsed >= item.start && elapsed < item.end);
  return {
    idleOpacity: 1 - smooth(elapsed / OPENING_FADE_MS),
    page: page?.id ?? null,
    pageOpacity: page ? Math.min(smooth((elapsed - page.start) / 1000), smooth((page.end - elapsed) / 700)) : 0
  };
}

/** Server-owned progress keeps all screens and late reconnects at the same page. */
export function createSessionOpening(venue, root) {
  const pages = new Map();
  for (const page of OPENING_PAGES) {
    const section = document.createElement('section');
    section.className = `opening-page opening-${page.id}`;
    const logo = document.createElement('img');
    logo.src = './icons/logo-704.png'; logo.alt = '腦力競賽・光域 704'; logo.className = 'opening-logo';
    const copy = document.createElement('div'); copy.className = 'opening-copy';
    const eyebrow = document.createElement('div'); eyebrow.className = 'opening-eyebrow'; eyebrow.textContent = page.eyebrow;
    const title = document.createElement('h1'); title.textContent = page.title;
    copy.append(eyebrow, title);
    if (page.subtitle) {
      const subtitle = document.createElement('p'); subtitle.textContent = page.subtitle; copy.append(subtitle);
    }
    if (page.prohibitions) {
      const signs = document.createElement('div'); signs.className = 'opening-prohibitions';
      for (const prohibition of page.prohibitions) {
        const figure = document.createElement('figure');
        const image = document.createElement('img'); image.src = prohibition.image; image.alt = prohibition.label;
        const caption = document.createElement('figcaption'); caption.textContent = prohibition.label;
        figure.append(image, caption); signs.append(figure);
      }
      copy.append(signs);
    }
    if (page.lines) {
      const list = document.createElement('ol');
      for (const line of page.lines) { const item = document.createElement('li'); item.textContent = line; list.append(item); }
      copy.append(list);
    }
    if (page.id === 'welcome') section.append(logo);
    section.append(copy); root.append(section); pages.set(page.id, section);
  }
  let active = false, arriving = false, running = false, elapsed = 0, receivedAt = 0, frameId = null;
  function paint(now) {
    frameId = null;
    const progress = elapsed + (running ? Math.min(250, Math.max(0, now - receivedAt)) : 0);
    if (arriving) {
      const frame = lobbyArrivalFrame(progress);
      venue.style.setProperty('--lobby-floor-opacity', String(frame.floorOpacity));
      venue.style.setProperty('--lobby-wall-opacity', String(frame.wallOpacity));
      if (progress < LOBBY_ARRIVAL_MS && !document.hidden) frameId = requestAnimationFrame(paint);
      return;
    }
    const frame = openingFrame(progress);
    venue.style.setProperty('--opening-idle-opacity', String(frame.idleOpacity));
    for (const [id, section] of pages) {
      section.hidden = id !== frame.page;
      section.style.opacity = id === frame.page ? String(frame.pageOpacity) : '0';
    }
    if (active && running && !document.hidden) frameId = requestAnimationFrame(paint);
  }
  return {
    update(data) {
      const isOpening = data.phase === 'opening' ||
        (['paused', 'resume_countdown'].includes(data.phase) && data.resumeTarget === 'opening');
      arriving = data.phase === 'lobby' && data.lobbyArrivalElapsedMs != null;
      venue.classList.toggle('lobby-arrival', arriving);
      active = isOpening; running = data.phase === 'opening' || arriving;
      root.hidden = !active; venue.classList.toggle('opening-mode', active);
      if (frameId !== null) cancelAnimationFrame(frameId);
      frameId = null;
      if (!active) venue.style.removeProperty('--opening-idle-opacity');
      if (!active && !arriving) return false;
      elapsed = arriving ? data.lobbyArrivalElapsedMs : data.openingElapsedMs ?? 0;
      receivedAt = performance.now();
      paint(receivedAt);
      return active;
    }
  };
}
