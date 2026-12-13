// Keeps the real-app checks off the person's screen. Load it in every Electron process of a check with
//   NODE_OPTIONS="--require <this file>"
// - every window is kept far off-screen, out of the taskbar, and is shown without taking the focus;
// - an uncaught main-process error ends the check (exit 1) instead of opening Electron's modal error box.
// The windows still paint, so capturePage and the page's own checks work as before.
'use strict';
// - the shared library (normally under %LOCALAPPDATA%\SlotForge) is opened in a fresh temporary folder, never the person's real one;
//   set SF_QA_REAL_LOCALAPPDATA=1 only for a check that must use the real library (none should).
if (process.env.SF_QA_REAL_LOCALAPPDATA !== '1' && !process.env.SF_QA_LOCALAPPDATA) {
  const fs = require('node:fs'),
    os = require('node:os'),
    path = require('node:path');
  process.env.SF_QA_LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-qa-localappdata-'));
}
if (process.env.SF_QA_LOCALAPPDATA) process.env.LOCALAPPDATA = process.env.SF_QA_LOCALAPPDATA;
// - no automatic backups: they would go to the person's real Documents folder (set SF_QA_AUTO_BACKUP=1 for a check that tests them)
if (process.env.SF_QA_AUTO_BACKUP !== '1') process.env.SF_NO_AUTO_BACKUP = '1';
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
