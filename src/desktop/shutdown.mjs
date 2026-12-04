// Reconfiguration clears the owner's reference before closing the old window.
export function quitOnUserClose(window, current, quit) {
  window.once('closed', () => { if (current() === window) quit(); });
}
export async function stopDesktopServices(started, closeServer, stopTouch) {
  try { await started; } finally {
    const results = await Promise.allSettled([closeServer, stopTouch].map(fn => Promise.resolve().then(fn)));
    for (const r of results) if (r.status === 'rejected') throw r.reason;
  }
}
