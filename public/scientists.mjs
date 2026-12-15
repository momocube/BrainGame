// Joining order is also the default roster: the first four start every session.
export const SCIENTISTS = Object.freeze([
  ['01_einstein', '愛因斯坦', '#7dd3fc', '#163b63'],
  ['02_newton', '牛頓', '#bef264', '#304f19'],
  ['03_curie', '居禮夫人', '#f9a8d4', '#662c54'],
  ['04_tesla', '特斯拉', '#c4b5fd', '#443174'],
  ['05_gauss', '高斯', '#fcd34d', '#6b4613'],
  ['06_euler', '歐拉', '#fdba74', '#733519'],
  ['07_turing', '圖靈', '#67e8f9', '#125267'],
  ['08_archimedes', '阿基米德', '#fda4af', '#702b3d'],
  ['09_lovelace', '洛夫萊斯', '#f5bdff', '#573263'],
  ['10_galileo', '伽利略', '#92e0ff', '#204963']
].map(([id, name, arrivalAccent, arrivalBackground], index) => Object.freeze({
  id, name, arrivalAccent, arrivalBackground, zoneId: `P${index + 1}`, avatar: "/avatars/"+id+(index<8?".png":".svg"), icon: "/avatars/"+id+(index<8?".png":".svg")
})));

export function scientistForPlayer(zoneId) {
  return SCIENTISTS.find(scientist => scientist.zoneId === zoneId) ?? null;
}

export function playerName(zoneId) {
  return scientistForPlayer(zoneId)?.name ?? '玩家';
}

// Also translate notices restored from sessions saved before character names existed.
export function characterText(text = '') {
  return String(text).replace(/\bP(?:10|[1-9])\b/g, playerName);
}

export function createPlayerIdentity(document, zoneId, { variant = 'portrait', className = '' } = {}) {
  const scientist = scientistForPlayer(zoneId);
  const identity = document.createElement('div');
  identity.className = `player-identity player-identity-${variant}${className ? ` ${className}` : ''}`;
  if (scientist) {
    identity.dataset.characterId = scientist.id;
    const avatar = document.createElement('img');
    avatar.className = 'scientist-avatar';
    avatar.src = variant === 'icon' ? scientist.icon : scientist.avatar;
    avatar.alt = '';
    avatar.draggable = false;
    identity.append(avatar);
  }
  const name = document.createElement('span');
  name.className = 'scientist-name';
  name.textContent = playerName(zoneId);
  identity.append(name);
  return identity;
}
