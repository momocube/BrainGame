import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = path.join(root, 'out/web/index.html');
if (!fs.existsSync(html)) throw new Error('請先執行 npm run build --prefix web');
const text = fs.readFileSync(html, 'utf8');
for (const marker of ['腦力激盪', 'v67', '1.0.42', '踩地雷', '數迴', '杯球戲法']) {
  if (!text.includes(marker)) throw new Error(`網頁包缺少標記：${marker}`);
}
if (text.includes('WebSocket') || text.includes('房主')) throw new Error('單人網頁包不應包含多人房間流程');
console.log(`OK static single-player web build: ${Buffer.byteLength(text)} bytes`);
