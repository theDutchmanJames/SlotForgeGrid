'use strict';
// Wait for the first application render, not just index.html's load event.
// Only this window's main frame can complete the handoff.
function waitForScreen({
  win,
  ipcMain,
  app,
  timeout = 180000
}: {
  win: import('electron').BrowserWindow;
  ipcMain: import('electron').IpcMain;
  app: import('electron').App;
  timeout?: number;
}) {
  let finish: (error?: Error) => void;
  // (kept from the start: once the window is closed, reading win.webContents throws "Object has been destroyed")
  const wc = win.webContents;
  const ready = new Promise<void>((resolve, reject) => {
    let settled = false;
    const clean = () => {
      clearTimeout(timer);
      ipcMain.removeListener('startup:ready', onReady);
      app.removeListener('before-quit', onQuit);
      win.removeListener('closed', onQuit);
      wc.removeListener('render-process-gone', onGone);
      wc.removeListener('preload-error', onPreloadError);
    };
    finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clean();
      error ? reject(error) : resolve();
    };
    const onReady = (event: import('electron').IpcMainEvent) => {
      if (event.sender === wc && event.senderFrame === wc.mainFrame) finish();
    };
    const onQuit = () => finish();
    const onGone = () => finish(Error('The application screen stopped before it could open.'));
    const onPreloadError = (_event: import('electron').Event, _file: string, error: Error | null | undefined) =>
      finish(Error('The application screen could not connect to SlotForge Digital. ' + String(error?.message || error)));
    const timer = setTimeout(
      () => finish(Error('The first screen is taking too long to open. Close SlotForge Digital and try again.')),
      timeout
    );
    ipcMain.on('startup:ready', onReady);
    app.once('before-quit', onQuit);
    win.once('closed', onQuit);
    wc.once('render-process-gone', onGone);
    wc.once('preload-error', onPreloadError);
  });
  return { ready, cancel: () => finish() };
}
module.exports = { waitForScreen };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
