import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export function webPages(port) {
  const base = 'http://127.0.0.1:' + port;
  return [base + '/', base + '/stage'];
}

function launch(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

export async function openWebTabs(urls, openDefault) {
  if (process.platform === 'win32') {
    const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
    for (const executable of ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe']) {
      const browser = roots.map(root => path.join(root, executable)).find(file => fs.existsSync(file));
      if (browser) { await launch(browser, ['--new-window', ...urls]); return; }
    }
  }
  for (const url of urls) {
    if (openDefault) await openDefault(url);
    else if (process.platform === 'win32') await launch('rundll32.exe', ['url.dll,FileProtocolHandler', url]);
    else await launch(process.platform === 'darwin' ? 'open' : 'xdg-open', [url]);
  }
}
