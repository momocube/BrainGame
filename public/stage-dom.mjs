export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function positionPlayerRect(node, rect, originY = 128) {
  node.style.cssText = `position:absolute;left:${rect.x}px;top:${rect.y - originY}px;width:${rect.width}px;height:${rect.height}px`;
}

export function setTextIfChanged(node, value) {
  if (node && node.textContent !== value) node.textContent = value;
}
