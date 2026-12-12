// Keeps the real-app checks off the person's screen. Load it in every Electron process of a check with
//   NODE_OPTIONS="--require <this file>"
// - every window is kept far off-screen, out of the taskbar, and is shown without taking the focus;
// - an uncaught main-process error ends the check (exit 1) instead of opening Electron's modal error box.
// The windows still paint, so capturePage and the page's own checks work as before.
'use strict';
if (process.versions.electron && process.type === 'browser') {
  const AWAY = -32000;
  process.on('uncaughtException', e => {
    console.error('[offscreen] uncaughtException:', (e && e.stack) || e);
    try {
      require('electron').app.exit(1);
    } catch {
      process.exit(1);
    }
  });
  const away = win => {
    try {
      if (win.isDestroyed()) return;
      const [x, y] = win.getPosition();
      if (x !== AWAY || y !== AWAY) win.setPosition(AWAY, AWAY);
    } catch {
      /* a window that is closing */
    }
  };
  // (Electron's modules are not there yet while this file loads: hook in once they are)
  const hook = () => {
    const { app } = require('electron');
    if (!app) return setTimeout(hook, 0);
    app.on('browser-window-created', (_e, win) => {
      try {
        win.setSkipTaskbar(true);
      } catch {
        /* not every platform */
      }
      win.show = () => win.showInactive(); // (never takes the focus)
      away(win);
      for (const ev of ['show', 'resize', 'move', 'ready-to-show']) win.on(ev, () => away(win));
    });
  };
  setTimeout(hook, 0);
}
