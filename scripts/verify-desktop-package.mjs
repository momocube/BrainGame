import { listPackage, extractFile } from '@electron/asar';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { SCIENTISTS } from '../public/scientists.mjs';
import { AUDIO_IDS } from '../public/audio-policy.mjs';

const archive = process.argv[2];
const touchServiceRoot = process.argv[3];
const sourceManual = process.argv[4];
if (!archive || !touchServiceRoot || !sourceManual) {
  throw new Error('請提供 app.asar、TouchService 資源目錄與來源操作手冊路徑。');
}
const entries = listPackage(archive).map((entry) => entry.replace(/\\/g, '/'));
const included = (name) => entries.some((entry) => entry.replace(/^\//, '') === name);
const audioManifest = JSON.parse(extractFile(archive, path.normalize('public/audio/provenance.json')).toString('utf8').replace(/^\uFEFF/, ''));
for (const id of AUDIO_IDS) {
  const data = extractFile(archive, path.normalize(`public/audio/${id}.wav`));
  const expected = audioManifest.find(item => item.id === id);
  if (!expected || data.length !== expected.bytes || createHash('sha256').update(data).digest('hex') !== expected.sha256) {
    throw new Error(`音訊素材 ${id} 與已交付原檔不一致。`);
  }
}
const forbidden = entries.filter((entry) => /^\/(?:docs|tests|tmp|data|scripts|content)(?:\/|$)/.test(entry) || entry === '/README.md');
if (forbidden.length) throw new Error(`桌面 package 混入非執行資源：${forbidden.slice(0, 5).join(', ')}`);
for (const required of [
  'public/stage-audio.mjs', 'public/audio-policy.mjs', 'public/tutorial-hold-audio.mjs', 'src/game-audio.mjs', 'src/audio-output.mjs',
  'public/audio/provenance.json', ...AUDIO_IDS.map(id => `public/audio/${id}.wav`),
  'public/audio/GeneralUser-GS-LICENSE.txt', 'public/audio/soundbank-provenance.json',
  'public/scientists.mjs', 'public/scientists.css', 'public/results-presentation.mjs', 'public/random-selection.mjs', 'public/staff.html',
  ...SCIENTISTS.map(scientist => `public${scientist.avatar}`),
  ...['no-striking', 'no-liquids', 'no-stomping'].map(name => `public/icons/safety/${name}.png`),
  'src/mouse-input.mjs', 'public/mouse-input.mjs',
  'public/exit-control.mjs', 'public/solid-views.mjs', 'public/object-views.mjs', 'public/player-feedback.mjs',
  'public/stage-dom.mjs', 'public/stage-maze.mjs', 'public/stage-update-keys.mjs', 'public/stage-rendering.mjs', 'public/spatial-rotation.mjs',
  'public/tutorial-control.mjs', 'public/idle-scene.mjs', 'public/idle-model.mjs', 'public/session-opening.mjs', 'public/icons/logo-704.png', 'src/idle-input.mjs',
  'config/rectangle-bank.v1.json', 'config/rectangle-bank.v2.json', 'src/rectangle-detective.mjs', 'public/rectangle-board.mjs', 'public/icons/02_rectangle_detective.png',
  'config/sum-grid-bank.v1.json', 'config/sum-grid-bank.v2.json', 'src/sum-grid.mjs', 'public/sum-grid-board.mjs', 'public/icons/02_sum_grid.png',
  'config/slitherlink-bank.v1.json', 'src/slitherlink-bank.mjs', 'src/slitherlink.mjs', 'public/slitherlink-board.mjs',
  'src/cup-shuffle.mjs', 'public/cup-board.mjs', 'public/cup-layout.mjs', 'public/icons/09_cup_shuffle.png',
  'src/maze-bank.mjs', 'config/maze-locate.v1.json', 'config/maze-locate.fixed.v1.json',
  'public/maze-locate/maze-map.mjs', 'public/maze-locate/render.mjs',
  'src/poker-deal.mjs', 'src/server.mjs', 'src/game-engine.mjs', 'src/cube-visibility.mjs', 'src/player-layouts.mjs', 'src/player-zone-geometry.mjs',
  'src/touch-protocol.mjs', 'src/desktop/main.mjs', 'src/desktop/display-layout.mjs', 'src/desktop/instance-handoff.mjs',
  'src/desktop/operation-manual.mjs', 'src/desktop/touch-service-manager.mjs', 'src/desktop/preload.cjs', 'src/touch-service-status.mjs',
  'public/stage.html', 'public/stage.js', 'public/voxel-guides.mjs', 'src/desktop/shutdown.mjs', 'public/stage.css', 'public/map-scene.mjs', 'public/tutorial-content.mjs', 'public/projection-layout.mjs', 'public/staff.js',
  'config/venue-704.json', 'config/player-zones.704.json', 'config/player-layouts.704.json',
  'config/spatial-bank/cube_count.v2.json', 'config/spatial-bank/solid_puzzle.v2.json',
  'config/game-rules.v1.json', 'node_modules/ws/package.json'
]) {
  if (!included(required)) throw new Error(`桌面 package 缺少執行所需檔案：${required}`);
}
for (const relativePath of ['config.json', 'PROVENANCE.json', 'publish/win-x64/TouchService.exe', 'venues/704.json']) {
  const file = path.join(touchServiceRoot, relativePath);
  if (!fs.existsSync(file)) throw new Error(`桌面 package 缺少隨附 TouchService 資源：${relativePath}`);
}
const serviceExecutable = path.join(touchServiceRoot, 'publish/win-x64/TouchService.exe');
if (fs.statSync(serviceExecutable).size < 30_000_000) {
  throw new Error('隨附 TouchService.exe 小於 30 MB；預期為不需另裝 .NET 的自包含版本。');
}
const provenanceText = fs.readFileSync(path.join(touchServiceRoot, 'PROVENANCE.json'), 'utf8').replace(/^\uFEFF/, '');
const provenance = JSON.parse(provenanceText);
const actualSha256 = createHash('sha256').update(fs.readFileSync(serviceExecutable)).digest('hex');
if (provenance.runtime !== 'win-x64 self-contained single-file' || provenance.sha256 !== actualSha256) {
  throw new Error('隨附 TouchService 執行檔與自包含版本／來源雜湊紀錄不符。');
}
const operationManual = path.join(path.dirname(archive), '704-operation-manual.md');
  if (!fs.existsSync(operationManual)) throw new Error('桌面 package 缺少隨附現場操作手冊。');
const manualText = fs.readFileSync(operationManual, 'utf8').replace(/^\uFEFF/, '');
for (const heading of ['# 704 腦力競賽｜現場操作手冊 v1', '## 3. 開始場次與玩家流程', '## 5. 異常處理']) {
  if (!manualText.includes(heading)) throw new Error(`現場操作手冊缺少必要章節：${heading}`);
}
const packagedManualSha256 = createHash('sha256').update(fs.readFileSync(operationManual)).digest('hex');
const sourceManualSha256 = createHash('sha256').update(fs.readFileSync(sourceManual)).digest('hex');
if (packagedManualSha256 !== sourceManualSha256) throw new Error('桌面 package 內手冊與專案來源版本不一致。');
// Check the entire runtime tree, including data files that can change without a filename change.
const root = path.resolve(path.dirname(sourceManual), '..');
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const file = path.join(dir, entry.name);
  return entry.isDirectory() ? walk(file) : [file];
});
const files = ['config', 'src', 'public'].flatMap(dir => walk(path.join(root, dir)));
for (const file of files) {
  const name = path.relative(root, file);
  if (!fs.readFileSync(file).equals(extractFile(archive, name))) throw new Error('封裝與原始檔不一致：' + name);
}
console.log('已逐檔比對封裝內的程式、素材與設定：' + files.length + ' 個檔案。');
console.log(`package 驗證完成：${entries.length} 個 app.asar 項目；另含自包含 TouchService、704 profile、來源雜湊與現場操作手冊。`);
