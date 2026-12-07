import { el, positionPlayerRect, setTextIfChanged } from './stage-dom.mjs';

// Each game uses one corridor and one map image, shared by all player walls.
const imageUrl = svg => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
let lastPicture, pictureUrl, lastMap, mapUrl;
function mapImage(layout) {
  const key = layout.join('/');
  if (lastMap !== key) {
    const tile = 40, size = layout.length * tile;
    const cells = layout.flatMap((line, y) => [...line].map((ch, x) => {
      const open = ch === '.';
      return `<rect x="${x*tile+0.5}" y="${y*tile+0.5}" width="39" height="39" fill="${open?'#dce7ed':'#1d2c3b'}" stroke="${open?'#91a6b4':'#32465b'}"/>`;
    }));
    mapUrl = imageUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${cells.join('')}</svg>`);
    lastMap = key;
  }
  return mapUrl;
}
const headings = { north: ['北', '↑'], east: ['東', '→'], south: ['南', '↓'], west: ['西', '←'] };
const selectionDetail = (chosen, chosenHeading) => chosen ? `${chosen}${chosenHeading ? `・朝${headings[chosenHeading]?.[0] ?? ''}` : '・選方向'}` : '選位置\n與方向';

export function appendMazeView(body, q, config) {
  if (!config.mazeViewRect || !q.viewSvg) return;
  const view = el('div', 'maze-personal-view');
  positionPlayerRect(view, config.mazeViewRect);
  if (lastPicture !== q.viewSvg) {
    pictureUrl = imageUrl(q.viewSvg);
    lastPicture = q.viewSvg;
  }
  const image = el('img');
  image.src = pictureUrl;
  image.alt = '迷宮第一人稱走廊';
  view.append(image);
  body.append(view);
}

export function renderMazeLocatePlayer(body, q = {}, selection = null, config = {}, answer = null) {
  body.classList.add('maze-locate-player-body');
  appendMazeView(body, q, config);
  const rect = config.mazeMapRect;
  const size = q.layout.length;
  const map = el('div', 'maze-select-map');
  map.style.cssText = `position:absolute;left:${rect.x}px;top:${rect.y - 128}px;width:${rect.width}px;height:${rect.height}px;grid-template-columns:repeat(${size},minmax(0,1fr));grid-template-rows:repeat(${size},minmax(0,1fr))`;
  map.style.backgroundImage = 'url("' + mapImage(q.layout) + '")';
  map.setAttribute('aria-label', '俯視地圖：深色是牆，淺色是走道');
  const chosen = answer?.correct?.cell ?? selection?.cell;
  const chosenHeading = answer?.correct?.heading ?? selection?.heading;
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const cellName = `${String.fromCharCode(65 + row)}${column + 1}`;
    const open = q.layout[row][column] === '.';
    if (!open || (answer && cellName !== chosen)) continue;
    const cell = el('div', `maze-select-cell${open ? ' open' : ''}${cellName === chosen ? ' selected' : ''}${answer && cellName === chosen ? ' solution' : ''}`);
    cell.setAttribute('aria-label', `${cellName}，${open ? '走道' : '牆'}${cellName === chosen && chosenHeading ? `，朝${headings[chosenHeading]?.[0] ?? ''}${answer ? '，正確答案' : ''}` : ''}`);
    cell.dataset.cell = cellName;
    cell.style.gridArea = (row + 1) + '/' + (column + 1);
    if (cellName === chosen) cell.append(el('span', 'maze-select-marker', headings[chosenHeading]?.[1] ?? '•'));
    map.append(cell);
  }
  body.append(map);
  if (answer) {
    const caption = el('div', 'maze-answer-caption');
    const direction = `朝${headings[chosenHeading]?.[0] ?? ''} ${headings[chosenHeading]?.[1] ?? ''}`;
    if (config.mazeViewRect) {
      caption.classList.add('maze-personal-caption');
      positionPlayerRect(caption, config.mazeConfirmRect);
      caption.append(el('small', '', '正確位置'), el('strong', '', chosen), el('span', '', direction));
    } else caption.textContent = `正確位置：${chosen}・${direction}`;
    body.append(caption);
    return;
  }
  for (const control of config.mazeHeadingButtons ?? []) {
    const [name, arrow] = headings[control.heading] ?? [control.heading, ''];
    const button = el('div', `maze-heading-button${selection?.heading === control.heading ? ' selected' : ''}`);
    button.dataset.heading = control.heading;
    button.setAttribute('role', 'button');
    button.setAttribute('aria-label', `選擇朝${name}`);
    button.append(el('span', 'maze-heading-arrow', arrow), el('span', '', name));
    positionPlayerRect(button, control.rect);
    body.append(button);
  }
  const detail = selectionDetail(chosen, chosenHeading);
  const confirmRect = config.mazeConfirmRect;
  const confirm = el('div', 'ready-button confirm-button maze-locate-confirm');
  confirm.setAttribute('role', 'button');
  confirm.setAttribute('aria-label', `確定迷宮答案：${detail}`);
  confirm.append(el('strong', '', '確定'), el('span', 'maze-confirm-detail', detail));
  positionPlayerRect(confirm, confirmRect);
  body.append(confirm);
}


// A change of direction or cell only moves the marker and changes the confirmation label.
export function updateMazeSelection(zone, selection) {
  const map = zone.querySelector('.maze-select-map');
  if (!map) return;
  const previous = map.querySelector('.selected');
  const chosen = selection?.cell;
  const heading = selection?.heading;
  const next = chosen ? map.querySelector('[data-cell="' + CSS.escape(chosen) + '"]') : null;
  if (previous && previous !== next) {
    previous.classList.remove('selected');
    previous.replaceChildren();
    previous.setAttribute('aria-label', previous.dataset.cell + '，走道');
  }
  if (next) {
    next.classList.add('selected');
    const marker = next.firstElementChild ?? next.appendChild(el('span', 'maze-select-marker'));
    setTextIfChanged(marker, headings[heading]?.[1] ?? '•');
    next.setAttribute('aria-label', chosen + '，走道' + (heading ? '，朝' + headings[heading][0] : ''));
  }
  for (const button of zone.querySelectorAll('.maze-heading-button'))
    button.classList.toggle('selected', button.dataset.heading === heading);
  const detail = selectionDetail(chosen, heading);
  const button = zone.querySelector('.maze-locate-confirm');
  button.setAttribute('aria-label', '確定迷宮答案：' + detail);
  setTextIfChanged(button.lastElementChild, detail);
}
