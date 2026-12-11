import type { TransferModule } from './transfer.ts';
import type { createServer as createNetServer } from './server.ts';
import type { ResourceStore } from './resource-store.ts';
import type { register as registerPlugins } from './pluginipc.ts';
import type { create as createStartupFeedback } from './startup-feedback.ts';
import type { createCollector, createWatcher } from './perfstats.ts';
import type { BackupModule } from './backup.ts';
import type { QrModule } from './qr.ts';
import type { SqliteRuntime } from './sqlite-runtime.ts';
import type { StorageLifecycle } from './storage-lifecycle.ts';
import type { Database as JsonDatabase } from './db.ts';
import type { PaddockKeep } from './paddock-keep.ts';
import type { SharedLibraryClient } from './shared-library-client.ts';
import type { UpdateCheck } from './update-check.cts';
const { app, BrowserWindow, ipcMain, dialog, screen, safeStorage } = require('electron');
// (2.4.0, "Paddock Pit Lane") the Dealership password remembered on this computer (paddock-keep.js), and reconnecting by itself every minute while
// the Dealership is offline (never during a race)
let paddockKeepStore: PaddockKeep | null = null,
  paddockReconnectTimer: any = null; // any: a Node interval, null until set (Node's clearInterval takes no null)
function paddockKeep() {
  if (!paddockKeepStore)
    paddockKeepStore = new (require('./paddock-keep').PaddockKeep)(path.join(app.getPath('userData'), 'paddock-dealership.json'), {
      available: () => safeStorage.isEncryptionAvailable(),
      encrypt: (text: string) => safeStorage.encryptString(text),
      decrypt: (buf: Buffer) => safeStorage.decryptString(buf)
    }) as PaddockKeep;
  return paddockKeepStore;
}
function paddockKeepState() {
  return { canRemember: paddockKeep().available(), remembered: paddockKeep().has() };
}
function paddockAutoReconnect() {
  clearInterval(paddockReconnectTimer);
  const go = () => {
    if (!paddock || paddock.stopped || !paddockKeep().has()) return;
    require('./paddock-keep')
      .reconnect(paddock, paddockKeep(), () => require('./paddock').discover())
      .catch(() => {});
  };
  setTimeout(go, 5000).unref?.();
  paddockReconnectTimer = setInterval(go, 60000);
  paddockReconnectTimer.unref?.();
}
const fs = require('fs');
const path = require('path');
let Database: typeof JsonDatabase,
  schema: unknown, // (schema.ts: given to the page and the server as it is)
  createServer: typeof createNetServer,
  QR: QrModule,
  transfer: TransferModule,
  backup: BackupModule,
  LiveShare: any, // any: renderer/liveshare.ts, a script of the page (not a module, and not in this project), so no type of it can be imported here
  parallel: any; // any: the parallel-port controller (parallelport.ts createController): main hands its methods the page's values as they come, and their parameter types (a pin as a number, a switch as a boolean) do not take unknown values; the methods compare them, so a wrong kind matches nothing
const os = require('os');
// Recent errors and warnings of the main process and the main window, in memory only, for "Save diagnostics" (diagnostics.js)
const errorLog = require('./diagnostics').createErrorLog();
for (const level of ['error', 'warn'] as const) {
  const original = console[level].bind(console);
  console[level] = (...args: unknown[]) => {
    try {
      errorLog.add(
        level.toUpperCase(),
        args.map(a => (a instanceof Error ? a.stack || a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ')
      );
    } catch {
      /* the log is a help only */
    }
    original(...args);
  };
}

// One place for the data, whether the app is started from the folder, installed or run as the portable .exe
const normalProfile = path.join(app.getPath('appData'), 'slotforge-digital');
const testProfileArgs = process.argv.filter(a => a.startsWith('--sqlite-test-profile='));
let sqliteTestProfile: string | null = null,
  profileError = null;
try {
  if (testProfileArgs.length > 1) throw Error('Choose one SQLite test profile.');
  if (testProfileArgs.length)
    sqliteTestProfile = require('./sqlite-runtime').validateProfile(
      testProfileArgs[0].slice('--sqlite-test-profile='.length),
      normalProfile,
      app.isPackaged
    );
} catch (error) {
  profileError = error;
}
app.setPath('userData', sqliteTestProfile || normalProfile);
// Only one copy at a time: two copies would write to the same database file and fight over the network port
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
else
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) {
      if (w.isMinimized()) w.restore();
      w.focus();
    }
  });

let db: JsonDatabase | undefined, // (the JSON database; none on SQLite)
  sqliteRuntime: SqliteRuntime | undefined, // (the SQLite store, when the profile has one)
  records: any, // any: one of three repositories used by method name (data-repository.ts, sqlite-app-repository.ts, or either wrapped by shared-library-records.ts wrap), which share no class or interface
  bulkStorage: any, // any: one of the bulk storages used by method name (bulk-storage.ts JsonBulkStorage or SqliteBulkStorage, or either wrapped by shared-library-bulk.ts wrap), which share no class or interface
  lifecycle: StorageLifecycle,
  mainWin: Electron.BrowserWindow | undefined,
  resourceStore: ResourceStore,
  pluginHost: ReturnType<typeof registerPlugins>,
  paddock: any, // any: the Paddock (paddock.ts): main calls the methods it gets from Object.assign of paddock-local.ts and the other method files, which its class does not list
  sharedLibrary: any; // any: the shared library client (shared-library-client.ts) or undefined when it is off; main reads it inside callbacks and after try blocks, where a SharedLibraryClient | undefined type is not narrowed by the checks before them
let startupClosing = false,
  startupFeedback: ReturnType<typeof createStartupFeedback> | null = null;
const { WorkGate, Shutdown } = require('./work-gate'),
  appWork = new WorkGate();
// Includes registrations made by feature modules; their existing ownership
// checks and channel contracts remain inside the accepted operation.
const registerIpc = ipcMain.handle.bind(ipcMain);
// Once closing has begun, a request from a page that is still polling is answered with a marker instead of an error: the preload turns it back into the
// same "Timing is closing" error for the caller, and the log is not filled with "Error occurred in handler" lines while the app shuts down.
// (for developers: SF_IPC_TRACE=<file> writes every request of the window with how long the core took for it, one JSON line each)
const ipcTrace = process.env.SF_IPC_TRACE
  ? (channel: string, ms: number) =>
      fs.appendFile(
        process.env.SF_IPC_TRACE,
        JSON.stringify({ at: Math.round(performance.now()), channel, ms: Math.round(ms * 10) / 10 }) + '\n',
        () => {}
      )
  : null;
ipcMain.handle = (channel: string, handler: (...args: unknown[]) => unknown) =>
  registerIpc(channel, (...args: unknown[]) => {
    if (appWork.closing) return { __sfAppClosing: true };
    if (!ipcTrace) return appWork.run(() => handler(...args));
    const t = performance.now();
    return Promise.resolve(appWork.run(() => handler(...args))).finally(() => ipcTrace(channel, performance.now() - t));
  });
let pendingRestore: any = null; // any: parsed JSON, checked by backup.check; a backup file chosen for restoring, waiting for the user to confirm
let pendingRestoreSource: { file: string; sha256: string } | null = null;
let pendingImport: any = null; // any: parsed JSON, checked by transfer.check; a file chosen for import, waiting for the user to confirm
let pendingImportList: ReturnType<TransferModule['matches']> | null = null; // (2.4.0) its items with the ones of mine they are (transfer.matches)

// The app windows only ever show index.html: a link, a dropped file or injected markup may not take a window to another page or open a new one
function guardWindow(w: Electron.BrowserWindow) {
  const page = (u: string | null | undefined) =>
    String(u || '')
      .split('#')[0]
      .split('?')[0];
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // (the page it was opened on is compared as Electron wrote its address, so the drive letter and characters such as % in the install folder need no decoding)
  w.webContents.on('will-navigate', (event: Electron.Event, url: string) => {
    if (page(url) !== page(w.webContents.getURL())) event.preventDefault();
  });
}
// The PDF window may read only the report file it was given (and inline data): no other file, no network
const pdfFiles = new Set<string>();
// (2.4.0) the fonts and the wordmark of SlotForge in a report: the print window loads nothing but the file and inline data, so they go in as data
let pdfAssetCache: { fonts: string; mark: string } | null = null;
function pdfAssets(html: string) {
  if (!html.includes('/*SF-PDF-FONTS*/') && !html.includes('<!--SF-PDF-WORDMARK-->')) return html;
  if (!pdfAssetCache) {
    const read = (...p: string[]) => {
      try {
        return fs.readFileSync(path.join(__dirname, 'renderer', ...p));
      } catch {
        return null;
      }
    };
    const face = (family: string, file: string[], weight: number | string, style: string) => {
      const b = read('fonts', ...file);
      return b
        ? `@font-face{font-family:'${family}';src:url(data:font/ttf;base64,${b.toString('base64')}) format('truetype');font-weight:${weight};font-style:${style}}`
        : '';
    };
    const mark = read('assets', 'brand', 'slotforge-wordmark-light.svg');
    pdfAssetCache = {
      fonts:
        face('SF Barlow', ['barlowcondensed', 'BarlowCondensed-BoldItalic.ttf'], 700, 'italic') +
        face('SF Barlow', ['barlowcondensed', 'BarlowCondensed-Bold.ttf'], 700, 'normal') +
        face('SF Mono', ['robotomono', 'RobotoMono[wght].ttf'], '100 700', 'normal'),
      mark: mark ? mark.toString('utf8').replace(/<?xml[^>]*>/, '') : 'SlotForge'
    };
  }
  return html.split('/*SF-PDF-FONTS*/').join(pdfAssetCache.fonts).split('<!--SF-PDF-WORDMARK-->').join(pdfAssetCache.mark);
}
function pdfRequest(d: Electron.OnBeforeRequestListenerDetails, done: (response: Electron.CallbackResponse) => void) {
  let ok = /^(data|blob):/i.test(d.url);
  if (!ok && /^file:/i.test(d.url)) {
    try {
      ok = pdfFiles.has(path.resolve(require('url').fileURLToPath(d.url.split('#')[0].split('?')[0])).toLowerCase());
    } catch {
      ok = false;
    }
  }
  done({ cancel: !ok });
}
// Before the main window closes: the page says which editors hold changes that are not saved. A page that does not answer within 2 s (hung, still loading) does not keep the app open.
let unsavedSeq = 0;
function unsavedDrafts(win: Electron.BrowserWindow) {
  return new Promise<string[]>(resolve => {
    if (win.isDestroyed() || win.webContents.isCrashed() || win.webContents.isLoading()) return resolve([]);
    const token = ++unsavedSeq;
    let timer: any = null; // any: a Node timer, null until set (Node's clearTimeout takes no null)
    const done = (list: unknown) => {
      clearTimeout(timer);
      ipcMain.removeListener('app:unsaved-reply', reply);
      resolve(Array.isArray(list) ? list.slice(0, 20).map((x: unknown) => String(x).slice(0, 80)) : []);
    };
    const reply = (e: Electron.IpcMainEvent, t: unknown, list: unknown) => {
      if (!win.isDestroyed() && e.sender === win.webContents && t === token) done(list);
    };
    ipcMain.on('app:unsaved-reply', reply);
    timer = setTimeout(() => done([]), 2000);
    try {
      win.webContents.send('app:unsaved-query', token);
    } catch {
      done([]);
    }
  });
}
function closeGuard(win: Electron.BrowserWindow) {
  let asking = false,
    confirmed = false;
  win.on('close', (event: Electron.Event) => {
    if (shutdown.ready) return;
    event.preventDefault();
    // (a quit that is already on its way, from a relaunch, a restore or a second close, is not asked about again)
    if (confirmed || quitWaiting || startupClosing) {
      app.quit();
      return;
    }
    if (asking) return;
    asking = true;
    unsavedDrafts(win)
      .then(async (list: string[]) => {
        if (list.length && !win.isDestroyed()) {
          const r = await dialog.showMessageBox(win, {
            type: 'warning',
            buttons: ['Quit without saving', 'Cancel'],
            defaultId: 1,
            cancelId: 1,
            noLink: true,
            title: 'Unsaved changes',
            message: 'Some changes are not saved.',
            detail: 'Not saved: ' + list.join(', ') + '.\nQuit anyway and lose these changes?'
          });
          if (r.response !== 0) return;
        }
        confirmed = true;
        app.quit();
      })
      .catch(() => {
        confirmed = true;
        app.quit();
      })
      .finally(() => {
        asking = false;
      });
  });
}
async function createWindow() {
  const win = new BrowserWindow({
    icon: path.join(__dirname, 'build', 'icon.png'),
    width: 1200,
    height: 800,
    minWidth: 760,
    minHeight: 520,
    show: false,
    autoHideMenuBar: true, // press Alt to show the menu (View > Toggle Full Screen)
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false // the box needs its keep-alive every second, also when this window is minimized
    }
  });
  mainWin = win;
  guardWindow(win);
  closeGuard(win); // (closing asks about unsaved editor changes, then quits through the shutdown below)
  // warnings and errors of the page go into the diagnostics log too (newer Electron passes one event object, older ones the level as a number)
  win.webContents.on(
    'console-message',
    (
      event: Electron.Event<Electron.WebContentsConsoleMessageEventParams>,
      level: number,
      message: string,
      line: number,
      source: string
    ) => {
      const lv = typeof event?.level === 'string' ? event.level : ['verbose', 'info', 'warning', 'error'][level] || 'info';
      if (lv === 'warning' || lv === 'error')
        errorLog.add(
          'PAGE ' + lv.toUpperCase(),
          `${event?.message ?? message} (${String(event?.sourceId ?? source ?? '')
            .split('/')
            .pop()}:${event?.lineNumber ?? line ?? ''})`
        );
    }
  );
  win.webContents.on('render-process-gone', (_e: Electron.Event, details: Electron.RenderProcessGoneDetails) =>
    errorLog.add('PAGE GONE', JSON.stringify(details || {}))
  );
  win.webContents.on('render-process-gone', () => {
    parallel.shutdown();
    pluginHost?.timing?.reset().catch(() => {});
  });
  win.webContents.on('did-start-navigation', (_event: Electron.Event, _url: string, inPlace: boolean, isMainFrame: boolean) => {
    if (isMainFrame && !inPlace) {
      parallel.shutdown();
      pluginHost?.timing?.reset().catch(() => {});
    }
  });
  // USB timing hardware: Electron lets the page use COM ports and HID devices once the app allows it and the user has chosen one
  let pick: ((id: string) => void) | null = null; // the callback waiting for the user's choice
  const ask = (kind: string, list: unknown, callback: (id: string) => void) => {
    if (pick) pick('');
    pick = callback;
    win.webContents.send('hw:choose', kind, list);
  };
  // (2.4.0) only what the app uses: COM ports and HID devices, the clipboard and full screen; no camera, microphone, location or notifications
  const ALLOWED = new Set<string>(['serial', 'hid', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen']);
  win.webContents.session.setPermissionCheckHandler((_wc: Electron.WebContents | null, permission: string) => ALLOWED.has(permission));
  win.webContents.session.setPermissionRequestHandler(
    (_wc: Electron.WebContents, permission: string, callback: (granted: boolean) => void) => callback(ALLOWED.has(permission))
  );
  win.webContents.session.setDevicePermissionHandler(
    (d: Electron.DevicePermissionHandlerHandlerDetails) => d.deviceType === 'serial' || d.deviceType === 'hid'
  );
  win.webContents.session.on(
    'select-serial-port',
    (event: Electron.Event, list: Electron.SerialPort[], _wc: Electron.WebContents, callback: (portId: string) => void) => {
      event.preventDefault();
      ask(
        'serial',
        list.map((p: Electron.SerialPort) => ({
          portId: p.portId,
          displayName: p.displayName,
          portName: p.portName,
          vendorId: p.vendorId ? Number(p.vendorId) : undefined,
          productId: p.productId ? Number(p.productId) : undefined
        })),
        callback
      );
    }
  );
  win.webContents.on(
    'select-hid-device',
    (event: Electron.Event, details: Electron.SelectHidDeviceDetails, callback: (deviceId?: string | null) => void) => {
      event.preventDefault();
      ask(
        'hid',
        details.deviceList.map((d: Electron.HIDDevice) => ({
          deviceId: d.deviceId,
          name: d.name,
          vendorId: d.vendorId,
          productId: d.productId
        })),
        callback
      );
    }
  );
  ipcMain.removeAllListeners('hw:chosen');
  ipcMain.on('hw:chosen', (_e: Electron.IpcMainEvent, id: any) => {
    // any: untrusted IPC payload
    if (pick) {
      const cb = pick;
      pick = null;
      cb(id || '');
    }
  });
  win.on('closed', () => app.quit()); // closing the main window also closes the Live Race window
  const screenReady = require('./startup-screen').waitForScreen({ win, ipcMain, app });
  try {
    await Promise.all([screenReady.ready, win.loadFile(path.join(__dirname, 'renderer', 'index.html'))]);
  } finally {
    screenReady.cancel();
  }
  if (!startupClosing && !win.isDestroyed()) {
    win.show();
    startupFeedback?.dispose();
    startupFeedback = null;
  }
}

async function openingFailed(error: any) {
  // any: a thrown value (its message is read)
  const closing = startupClosing;
  startupClosing = true;
  startupFeedback?.dispose();
  startupFeedback = null;
  if (mainWin && !mainWin.isDestroyed()) mainWin.hide();
  if (!closing) dialog.showErrorBox('SlotForge Digital could not finish opening', String(error?.message || error));
  // The same shutdown coordinator drains accepted work after bootstrap settles.
}

// The Live Race pages in their own window, on a second screen when there is one.
// The race window pushes snapshots here; they are kept (so a window opened late catches up) and passed on.
let liveWin: Electron.BrowserWindow | null = null;
let perfCollector: ReturnType<typeof createCollector> | null = null; // (the Performance report, 1.60.1: it is told when the Live Race window opens and how long that took)
const live: SF.LiveRelay = { stat: null, dyn: null };
function relay(channel: string, payload: unknown, from: Electron.WebContents | null) {
  BrowserWindow.getAllWindows().forEach((w: Electron.BrowserWindow) => {
    if (!w.isDestroyed() && w.webContents !== from) w.webContents.send(channel, payload);
  });
}
// the date of today on this computer, 2026-10-18 (toISOString is the date in London: after midnight in Amsterdam it is still yesterday)
const localDate = () => {
  const d = new Date(),
    p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
// a handler that throws must not become the dialog "A JavaScript error occurred in the main process": it is logged and the app goes on
const safe =
  <A extends unknown[], R>(name: string, f: (...a: A) => R) =>
  (...a: A): R | void => {
    if (appWork.closing) return;
    try {
      return f(...a);
    } catch (x) {
      console.error('[' + name + ']', x);
    }
  };
// Network access: other devices on the wifi follow the race in a browser (App Settings > Network access)
const net: { server: ReturnType<typeof createNetServer> | null; port: number; error: string } = { server: null, port: 0, error: '' };
let netChain = Promise.resolve();
const netTokens = new Map<string, SF.RaceDirectorLogin>(); // (audit 2026-11) the Race Director logins outlive a restart of the server (a changed password still logs everyone out)
function applyNet() {
  const run = netChain.then(applyNetNow, applyNetNow);
  netChain = run.catch(() => {});
  return run;
} // (one at a time: a second change of the port or the PIN waits for the first)
async function applyNetNow() {
  if (net.server) {
    await net.server.close();
    net.server = null;
  }
  net.error = '';
  net.port = 0;
  const s = lifecycle.settings();
  if (!s.netOn) netTokens.clear(); // (follow-up audit: sharing turned off logs every device out)
  if (!s.netOn || appWork.closing) return;
  const port = Math.max(1, Math.min(65535, Number(s.netPort) || 8787));
  const server = createServer({
    root: path.join(__dirname, 'renderer'),
    appRoot: __dirname,
    schema,
    getSettings: () => lifecycle.settings(),
    list: (e: string) => records.list(e),
    customFields: (e: string) => records.customFields(e),
    getLive: () => ({ stat: live.stat, dyn: live.dyn }),
    onCommand: (c: unknown) => relay('live:command', c, null),
    tokens: netTokens
  });
  try {
    net.port = await server.listen(port);
    net.server = server;
    if (appWork.closing) server.quiesce();
  } catch (e: unknown) {
    server.close().catch(() => {}); // (2.4.0 review) a server that could not start lets go of its timer
    net.error =
      (e as NodeJS.ErrnoException).code === 'EADDRINUSE'
        ? `Port ${port} is already in use. Choose another port.`
        : `Could not start: ${(e as Error).message}`;
  }
}
function netStatus() {
  const addrs: string[] = [];
  Object.values<import('os').NetworkInterfaceInfo[] | undefined>(os.networkInterfaces()).forEach(list =>
    (list || []).forEach((i: import('os').NetworkInterfaceInfo) => {
      if (i.family === 'IPv4' && !i.internal) addrs.push(i.address);
    })
  );
  return {
    on: !!net.server,
    port: net.port,
    error: net.error,
    passwordSet: !!lifecycle.settings().netPassword,
    urls: net.server
      ? addrs.map(ip => {
          const url = `http://${ip}:${net.port}/`;
          return { url, svg: QR.svg(url) };
        })
      : []
  };
}
// (2.3.0) a QR code per address of this computer that logs one phone in to the Race Director, once, within 10 minutes
function netPairing() {
  if (!net.server || !net.server.pairing) return { error: 'Turn on "Share on my network" first.' };
  const p = net.server.pairing();
  if (!p) return { error: 'Set a password for the Race Director first.' };
  const st = netStatus();
  return {
    expiresAt: p.expiresAt,
    urls: st.urls.map(u => {
      const url = u.url + '#pair=' + p.code;
      return { url, svg: QR.svg(url) };
    })
  };
}
function openLiveWindow() {
  if (liveWin && !liveWin.isDestroyed()) {
    liveWin.focus();
    return false;
  }
  const opened = Date.now();
  const displays = screen.getAllDisplays(),
    primary = screen.getPrimaryDisplay();
  const other = displays.find((d: Electron.Display) => d.id !== primary.id);
  const b = (other || primary).workArea;
  liveWin = new BrowserWindow({
    icon: path.join(__dirname, 'build', 'icon.png'),
    x: b.x + 40,
    y: b.y + 40,
    width: Math.min(1200, b.width - 80),
    height: Math.min(800, b.height - 80),
    minWidth: 600,
    minHeight: 400,
    title: 'Live Race',
    autoHideMenuBar: true,
    // (2.4.0) backgroundThrottling off: the second screen keeps its clock and timers at full speed when Windows thinks it is covered or it has no focus
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  }) as Electron.BrowserWindow;
  guardWindow(liveWin);
  if (other) liveWin.maximize(); // press F11 for full screen
  liveWin.loadFile(path.join(__dirname, 'renderer', 'index.html'), { hash: 'live' });
  liveWin.on('closed', () => {
    liveWin = null;
    if (perfCollector) perfCollector.mark('Live Race window closed');
  });
  if (perfCollector) perfCollector.mark(`Live Race window opened (${Date.now() - opened} ms in the core)`);
  return !!other;
}

// ---- the steps of the start of the app (called in this order by startupTask below) ----
// (locals that several steps share)
let watch: ReturnType<typeof createWatcher>,
  backgroundOn: (s: SF.Settings | null | undefined) => boolean,
  paddockOwner: (e: Electron.IpcMainInvokeEvent) => void,
  paddockIdle: (e: Electron.IpcMainInvokeEvent) => void,
  library: () => SharedLibraryClient,
  resourceOwner: (e: Electron.IpcMainInvokeEvent) => void,
  parallelOwner: (e: Electron.IpcMainInvokeEvent) => void;
// the core modules
function loadCore() {
  // Load application modules only after the small startup window is visible.
  Database = require('./db');
  schema = require('./schema');
  ({ createServer } = require('./server'));
  QR = require('./qr');
  transfer = require('./transfer');
  backup = require('./backup');
  LiveShare = require('./renderer/liveshare.js');
  parallel = require('./parallelport').createController({
    onEvent: (event: unknown) => {
      if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('parallel:event', event);
    }
  });
}
// the storage lifecycle, the Paddock, and the shared library when it is enabled
async function openStorageAndPaddock() {
  // what keeps the core busy and is worth a note in the Performance report (1.61.1): a full save of the database, a list sent to the window (each from 20 ms)
  watch = require('./perfstats').createWatcher({
    mark: (t: unknown) => {
      if (perfCollector) perfCollector.mark(t);
    },
    sizeOf: Database.approxSize
  });
  if (db) db.onSave = (info: SF.DbSaveReport) => watch.saved(info);
  // since 1.61.2 a change to the database is written to its file in the background: the core goes on while the disk is busy, and the answer to the window comes when the file has the
  // change. The tickbox 'Save changes to the database in the background' (App Settings > General > Performance) switches it off: then the core waits for the disk, as before.
  backgroundOn = (s: SF.Settings | null | undefined) => !(s && typeof s === 'object' && s.backgroundSave === false);
  const Life = require('./storage-lifecycle');
  if (!sqliteRuntime) {
    lifecycle = new Life.StorageLifecycle(new Life.JsonLifecycleBackend(db));
    await lifecycle.initialize();
    db!.bg = backgroundOn(lifecycle.settings());
    bulkStorage = new (require('./bulk-storage').JsonBulkStorage)(db);
    records = new (require('./data-repository'))(db, { getResourceStore: () => resourceStore });
  }
  ipcMain.handle('schema', () => schema);
  paddock = sqliteRuntime ? sqliteRuntime.createPaddock() : new (require('./paddock').Paddock)(db);
  paddock.isRacing = () => !!live.dyn && ['countdown', 'running', 'paused', 'between'].includes(live.dyn.phase);
  paddockAutoReconnect();
  if (require('./shared-library-activation').enabled) {
    const descriptor = require('./integration/timing-legacy/index.cjs').describe(app.getPath('userData'));
    const sourceId = await paddock.storage.localRead({ kind: 'source' });
    if (!sourceId && !descriptor?.originKey) throw Error('Cannot identify this Timing profile for shared library adoption.');
    const thumbnailEncoder = require('./shared-thumbnail-encoder')({ ipcMain, getMain: () => mainWin });
    const libraryOptions = {
      thumbnailEncoder,
      installationId: sourceId || 'legacy-' + descriptor.originKey,
      storage: paddock.storage,
      appData: app.getPath('appData'),
      originKey: descriptor?.originKey,
      // (2.4.0) the first start with a large history copies every race into the car library: the opening screen says how far it is
      onProgress: (p: unknown) => startupFeedback?.status?.(libraryProgressText(p))
    };
    sharedLibrary = await require('./shared-library-client').SharedLibraryClient.open(libraryOptions);
    const recovery = require('./shared-library-restore');
    const pendingLibraryRestore = recovery.read(app.getPath('userData'));
    if (pendingLibraryRestore && !['complete', 'held'].includes(pendingLibraryRestore.phase)) {
      let held = false;
      // (2.4.0) a restore of a large history takes minutes: the opening screen says what it is doing (it showed nothing for 10 minutes)
      startupFeedback?.status?.('Restoring the car library from your backup. With a large race history this takes several minutes…');
      try {
        await recovery.run(sharedLibrary, app.getPath('userData'));
      } catch (error: unknown) {
        const answer = await dialog.showMessageBox({
          type: 'warning',
          title: 'Shared library restore needs attention',
          message: String((error as Error).message),
          detail:
            'No request will be retried against a newer database revision. Close to retry the exact retained request next time, or keep the library currently on disk and hold this restore. Holding is not an undo: if a reply was lost, the restore may already have committed. The exact request, selected backup and before-restore safety copy remain available for reconciliation.',
          buttons: ['Close and retain request', 'Keep current library and hold restore'],
          defaultId: 0,
          cancelId: 0
        });
        if (answer.response !== 1) throw error;
        recovery.hold(app.getPath('userData'), error);
        held = true;
      }
      libraryOptions.installationId = sharedLibrary.installationId;
      startupFeedback?.status?.('Opening the restored car library…');
      await sharedLibrary.close();
      sharedLibrary = await require('./shared-library-client').SharedLibraryClient.open(libraryOptions);
      if (!held) await recovery.complete(sharedLibrary, app.getPath('userData'));
    }
    const imports = require('./shared-library-import');
    if (imports.read(app.getPath('userData'))?.phase === 'prepared') await imports.resume(sharedLibrary, records, app.getPath('userData'));
    records = require('./shared-library-records').wrap(records, sharedLibrary, {
      cacheFile: path.join(app.getPath('userData'), 'library-car-cache.json')
    });
    bulkStorage = require('./shared-library-bulk').wrap(bulkStorage, records, sharedLibrary, app.getPath('userData'));
    // (audit 2.2.5, #14) remember the library's current restore generation: corrections of races from before a restore are written for it
    try {
      const now = await sharedLibrary.status();
      await paddock.storage.setSharedLibraryGuard({ databaseId: now.databaseId, recoveryId: now.recoveryId });
    } catch (error) {
      console.error('[shared library] generation', (error && (error as Error).message) || error);
    }
    sharedLibrary.startDelivery(paddock.deliveryStore, () => paddock.isRacing());
  }
  const selectedConnection = (await paddock.connection()).connection;
  if (!sharedLibrary || (selectedConnection && selectedConnection.mode !== 'local')) paddock.startLocal();
}
// the shared library and Paddock: what the pages may ask
function registerLibraryHandlers() {
  paddockOwner = (e: Electron.IpcMainInvokeEvent) => {
    if (!mainWin || e.sender !== mainWin.webContents || e.senderFrame !== mainWin.webContents.mainFrame)
      throw Error('Use the main Timing window.');
  };
  paddockIdle = (e: Electron.IpcMainInvokeEvent) => {
    paddockOwner(e);
    if (paddock.isRacing()) throw Error('Finish the race before changing Paddock connections or cars.');
  };
  library = () => {
    if (!sharedLibrary) throw Error('Shared database activation is not enabled.');
    return sharedLibrary;
  };
  ipcMain.handle('library:status', (e: Electron.IpcMainInvokeEvent) => {
    paddockOwner(e);
    return sharedLibrary
      ? sharedLibrary.status().then((s: Record<string, unknown>) => ({
          available: true,
          ...s,
          deliveryError: sharedLibrary.deliveryError || '',
          restoreRecovery:
            require('./shared-library-restore').read(app.getPath('userData'))?.phase === 'held'
              ? { held: true, folder: path.dirname(require('./shared-library-restore').read(app.getPath('userData')).request.source) }
              : null
        }))
      : { available: false };
  });
  ipcMain.handle('library:car', async (e: Electron.IpcMainInvokeEvent, id: unknown) => {
    paddockIdle(e);
    return library().editor(id as string, await records.list('tyrewearsystems'));
  });
  ipcMain.handle('library:save', (e: Electron.IpcMainInvokeEvent, input: unknown) => {
    paddockIdle(e);
    return library().save(input);
  });
  ipcMain.handle('library:service', (e: Electron.IpcMainInvokeEvent, input: unknown) => {
    paddockIdle(e);
    return library().stateSave('serviceWrite', input);
  });
  ipcMain.handle('library:saves', (e: Electron.IpcMainInvokeEvent) => {
    paddockOwner(e);
    return library().operations();
  });
  ipcMain.handle('library:original-history', (e: Electron.IpcMainInvokeEvent, options: unknown) => {
    paddockOwner(e);
    return library().originalHistory(options);
  });
  ipcMain.handle('library:retry', (e: Electron.IpcMainInvokeEvent, id: unknown) => {
    paddockIdle(e);
    return library().retry(id as string); // (an id the page was given; send() finds nothing for another)
  });
  // (audit 2.2.5, #14) App Settings > Connections > Shared Library: the race results that need attention, and their Retry
  ipcMain.handle('library:results', async (e: Electron.IpcMainInvokeEvent) => {
    paddockOwner(e);
    const c = library(),
      all = (await paddock.storage.summary()).deliveries;
    return {
      deliveryError: c.deliveryError || '',
      results: all
        .filter(
          (d: { transport?: string; status?: string; error?: string }) =>
            d.transport === 'engine' && (d.status === 'attention' || (d.status === 'pending' && d.error))
        )
        .map((d: { name?: string; sessionId: string; status?: string; error?: string; neverShared?: boolean }) => ({
          name: d.name,
          sessionId: d.sessionId,
          status: d.status,
          error: d.error,
          removable: !!d.neverShared
        }))
    };
  });
  // (2.4.0) Retry first prepares the races whose conversion failed again (a later version may convert them), then offers every result again
  ipcMain.handle('library:results-retry', async (e: Electron.IpcMainInvokeEvent) => {
    paddockIdle(e);
    const c = library();
    let converted = 0,
      failed = 0;
    for (const d of (await paddock.storage.summary()).deliveries)
      if (d.transport === 'engine' && d.convertFailed && d.sessionId) {
        await records.libraryResult(d.sessionId, 'reconvert');
        const now = (await paddock.storage.summary()).deliveries.find(
          (x: { sessionId: string; transport?: string }) => x.sessionId === d.sessionId && x.transport === 'engine'
        );
        if (now?.convertFailed) failed++;
        else converted++;
      }
    // (a delivery that is already running, or a library that does not answer, must not leave the button without an answer: after 20 s the page is
    // told that sending goes on by itself)
    let timer: ReturnType<typeof setTimeout> | undefined;
    const r = await Promise.race([
      c.retryResults(),
      new Promise<{ background: boolean; offered: number; sent: number }>(res => {
        timer = setTimeout(() => res({ background: true, offered: 0, sent: 0 }), 20000);
      })
    ]).finally(() => clearTimeout(timer));
    return { ...r, converted, failed };
  });
  ipcMain.handle('library:results-remove', async (e: Electron.IpcMainInvokeEvent, sessionId: unknown) => {
    paddockIdle(e);
    if (typeof sessionId !== 'string' || !sessionId) throw Error('Not a race result.');
    const d = (await paddock.storage.summary()).deliveries.find(
      (x: { sessionId: string; transport?: string }) => x.sessionId === sessionId && x.transport === 'engine'
    );
    if (!d?.neverShared) throw Error('This race is already in the shared library. Correct or delete the race in Timing instead.');
    await records.libraryResult(sessionId, 'remove');
    return { removed: true };
  });
  ipcMain.handle('library:resolve', async (e: Electron.IpcMainInvokeEvent, id: unknown) => {
    paddockIdle(e);
    const c = library();
    if (!(await c.operations()).some((r: { id: unknown }) => r.id === id)) throw Error('Not a shared database save.');
    return c.storage.sharedChange({ action: 'resolve', operationId: id });
  });
  ipcMain.handle('paddock:collection-migration', (e: Electron.IpcMainInvokeEvent, options: any) => {
    // any: untrusted IPC payload
    if (options?.action === 'status') paddockOwner(e);
    else paddockIdle(e);
    return paddock.collectionMigration(options);
  });
  ipcMain.handle('paddock:historical-review', (e: Electron.IpcMainInvokeEvent, options: any) => {
    // any: untrusted IPC payload
    if (options?.action === 'list') paddockOwner(e);
    else paddockIdle(e);
    return paddock.historicalReview(options);
  });
  ipcMain.handle('paddock:history', (e: Electron.IpcMainInvokeEvent, options: unknown) => {
    paddockOwner(e);
    return sharedLibrary ? sharedLibrary.history(options) : paddock.historyRead(options);
  });
  ipcMain.handle('paddock:status', (e: Electron.IpcMainInvokeEvent) => {
    paddockOwner(e);
    return paddock.status();
  });
  ipcMain.handle('paddock:discover', (e: Electron.IpcMainInvokeEvent) => {
    paddockIdle(e);
    return require('./paddock').discover();
  });
  ipcMain.handle('paddock:shared-car', (e: Electron.IpcMainInvokeEvent, id: unknown) => {
    paddockIdle(e);
    return paddock.sharedCar(id);
  });
  ipcMain.handle('paddock:shared-save', (e: Electron.IpcMainInvokeEvent, input: unknown) => {
    paddockIdle(e);
    return paddock.sharedSave(input);
  });
  ipcMain.handle('paddock:shared-saves', (e: Electron.IpcMainInvokeEvent) => {
    paddockOwner(e);
    return paddock.sharedOperations();
  });
  ipcMain.handle('paddock:shared-resolve', (e: Electron.IpcMainInvokeEvent, id: unknown) => {
    paddockIdle(e);
    return paddock.sharedResolve(id);
  });
  ipcMain.handle('paddock:shared-retry', (e: Electron.IpcMainInvokeEvent, id: unknown) => {
    paddockIdle(e);
    return paddock.sharedRetry(id);
  });
  ipcMain.handle('paddock:local-start', async (e: Electron.IpcMainInvokeEvent) => {
    paddockIdle(e);
    await paddock.startSharedLibrary(true);
    return paddock.status();
  });
  ipcMain.handle('paddock:local-discover', (e: Electron.IpcMainInvokeEvent) => {
    paddockIdle(e);
    return paddock.discoverLocal();
  });
  ipcMain.handle('paddock:transfers', (e: Electron.IpcMainInvokeEvent) => {
    paddockOwner(e);
    return paddock.localTransfers();
  });
  ipcMain.handle('paddock:transfer-create', (e: Electron.IpcMainInvokeEvent, items: unknown) => {
    paddockIdle(e);
    return paddock.createLocalTransfers(items);
  });
  ipcMain.handle('paddock:transfer-refresh', (e: Electron.IpcMainInvokeEvent, id: unknown) => {
    paddockIdle(e);
    return paddock.refreshLocalTransfer(id);
  });
  ipcMain.handle('paddock:transfer-cancel', (e: Electron.IpcMainInvokeEvent, id: unknown) => {
    paddockIdle(e);
    return paddock.cancelLocalTransfer(id);
  });
  ipcMain.handle('paddock:transfer-preview', (e: Electron.IpcMainInvokeEvent, id: unknown) => {
    paddockIdle(e);
    return paddock.previewLocalTransfer(id);
  });
  ipcMain.handle('paddock:transfer-origin', (e: Electron.IpcMainInvokeEvent, id: unknown) => {
    paddockIdle(e);
    return paddock.findLocalOrigin(id);
  });
  ipcMain.handle('paddock:transfer-accept', (e: Electron.IpcMainInvokeEvent, id: unknown, expected: unknown) => {
    paddockIdle(e);
    return paddock.acceptLocalTransfer(id, expected);
  });
  ipcMain.handle('paddock:connect', async (e: Electron.IpcMainInvokeEvent, input: any) => {
    // any: untrusted IPC payload
    paddockIdle(e);
    const status = await paddock.connect(input);
    // (2.4.0, "Paddock Pit Lane") Remember it on this computer: the password kept encrypted by Windows, for reconnecting by itself
    if (input && input.mode !== 'local' && typeof input.remember === 'boolean') {
      if (input.remember) paddockKeep().remember(status.connection, input.code);
      else paddockKeep().forget();
    }
    return { ...status, remembered: paddockKeep().has(status.connection?.databaseId) };
  });
  ipcMain.handle('paddock:disconnect', async (e: Electron.IpcMainInvokeEvent, forget: unknown) => {
    paddockIdle(e);
    const status = await paddock.disconnect(forget);
    if (forget) paddockKeep().forget();
    return status;
  });
  // (2.4.0) is a password remembered, can it be (Windows encryption), and connect again now (Fix it)
  ipcMain.handle('paddock:keep', async (e: Electron.IpcMainInvokeEvent, action: unknown) => {
    paddockOwner(e);
    if (action === 'forget') paddockKeep().forget();
    if (action === 'reconnect') {
      paddockIdle(e);
      return {
        ...(await require('./paddock-keep').reconnect(paddock, paddockKeep(), () => require('./paddock').discover())),
        ...paddockKeepState()
      };
    }
    return paddockKeepState();
  });
  ipcMain.handle('paddock:browse', (e: Electron.IpcMainInvokeEvent) => {
    paddockIdle(e);
    return paddock.browse();
  });
  ipcMain.handle('paddock:catalogue', (e: Electron.IpcMainInvokeEvent, force: unknown) => {
    paddockOwner(e);
    return paddock.catalogue(force, false);
  });
  ipcMain.handle('paddock:picture', (e: Electron.IpcMainInvokeEvent, id: unknown, key: unknown) => {
    paddockOwner(e);
    return paddock.picture(id, key);
  });
  ipcMain.handle('paddock:locals', (e: Electron.IpcMainInvokeEvent) => {
    paddockOwner(e);
    return records.localCars();
  });
  ipcMain.handle('paddock:link', (e: Electron.IpcMainInvokeEvent, id: unknown, local: unknown) => {
    paddockIdle(e);
    return paddock.link(id, local);
  });
  ipcMain.handle('paddock:refresh', (e: Electron.IpcMainInvokeEvent) => {
    paddockIdle(e);
    return paddock.refresh();
  });
  ipcMain.handle('paddock:prepare', (e: Electron.IpcMainInvokeEvent, ids: unknown) => {
    paddockIdle(e);
    return sharedLibrary ? sharedLibrary.prepare(ids) : paddock.prepare(ids);
  });
  ipcMain.handle('paddock:retry', (e: Electron.IpcMainInvokeEvent) => {
    paddockIdle(e);
    return paddock.retry();
  });
  ipcMain.handle('paddock:receipt', (e: Electron.IpcMainInvokeEvent, id: unknown) => {
    paddockIdle(e);
    return paddock.checkReceipt(id);
  });
}
// content packs and plugins
function registerPluginHandlers() {
  require('./packipc').register({
    ipcMain,
    dialog,
    BrowserWindow,
    db,
    lifecycle,
    records,
    bulk: bulkStorage,
    packFile: path.join(app.getPath('userData'), 'slotforge-timing.packs.json'),
    waitStorage: () => lifecycle.idle(),
    getMain: () => mainWin,
    isRacing: () => !!live.dyn && ['countdown', 'running', 'paused', 'between', 'review'].includes(live.dyn.phase),
    appVersion: require('./package.json').version
  });
  pluginHost = require('./pluginipc').register({
    ipcMain,
    dialog,
    BrowserWindow,
    app,
    utilityProcess: require('electron').utilityProcess,
    getMain: () => mainWin,
    isRacing: () => !!live.dyn && ['countdown', 'running', 'paused', 'between', 'review'].includes(live.dyn.phase),
    appVersion: require('./package.json').version,
    root: path.join(app.getPath('userData'), 'plugins'),
    getSettings: () => lifecycle.settings(),
    onTiming: (event: unknown) => {
      if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('plugins:timing-event', event);
    }
  });
}
// reading and writing the database
function registerDatabaseHandlers() {
  ipcMain.handle('voices:report', () => require('./voicereport').collect()); // what this computer offers for text to speech (Audio Settings > Voice report)
  ipcMain.handle('db:path', () => sqliteRuntime?.file || db!.file);
  ipcMain.handle('storage:status', async () => ({
    backend: sqliteRuntime ? 'sqlite' : 'json',
    testProfile: !!sqliteTestProfile,
    usage: sqliteRuntime
      ? await (lifecycle.diagnostics() as Promise<{ database: unknown }>) // (SQLite's: the worker's report)
          .then((v: { database: unknown }) => v.database)
          .catch(() => null)
      : null
  }));
  ipcMain.handle('storage:activate', async (e: Electron.IpcMainInvokeEvent) => {
    paddockOwner(e);
    const idle = () => {
      if (
        sqliteRuntime ||
        (live.dyn && ['countdown', 'running', 'paused', 'between', 'review'].includes(live.dyn.phase)) ||
        paddock?.busy ||
        pluginHost?.timing?.reservation
      )
        throw Error('Finish the race and Paddock operations before changing storage.');
    };
    idle();
    const answer = await dialog.showMessageBox(mainWin, {
      type: 'question',
      title: 'Switch to SQLite',
      message: 'Convert a verified copy and restart Timing?',
      detail:
        'Your JSON database and recovery files will be kept. After conversion, new changes go to SQLite only. Older builds will not see them; export a current backup before downgrading. Conversion may take time and needs space for both copies.',
      buttons: ['Cancel', 'Convert and restart'],
      defaultId: 0,
      cancelId: 0
    });
    if (answer.response !== 1) return { restarting: false };
    idle();
    await lifecycle.idle();
    idle();
    require('./storage-activation').request(app.getPath('userData'));
    app.relaunch();
    app.quit();
    return { restarting: true };
  });
  ipcMain.handle('db:list', async (_e: Electron.IpcMainInvokeEvent, entity: string) => {
    const rows = await records.list(entity);
    watch.sent(entity, rows);
    return rows;
  });
  ipcMain.handle('db:get', (_e: Electron.IpcMainInvokeEvent, entity: string, id: string) => records.get(entity, id));
  const catalogueRead = async (work: () => unknown) => {
    try {
      return await work();
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === 'CATALOGUE_CHANGED') return { catalogueStale: true };
      throw error;
    }
  };
  ipcMain.handle('db:home-statistics', (_e: Electron.IpcMainInvokeEvent, options: unknown) =>
    catalogueRead(() => records.homeStatistics(options))
  );
  ipcMain.handle('db:home-sessions', (_e: Electron.IpcMainInvokeEvent, options: unknown) =>
    catalogueRead(() => records.homeSessions(options))
  );
  ipcMain.handle('db:race-season', (_e: Electron.IpcMainInvokeEvent, options: unknown) => catalogueRead(() => records.raceSeason(options)));
  ipcMain.handle('db:race-charts', (_e: Electron.IpcMainInvokeEvent, ids: unknown) => catalogueRead(() => records.raceCharts(ids)));
  ipcMain.handle('db:race-inputs', (_e: Electron.IpcMainInvokeEvent, options: unknown) => catalogueRead(() => records.raceInputs(options)));
  ipcMain.handle('db:editor-read', (_e: Electron.IpcMainInvokeEvent, kind: unknown, entity: unknown, value: unknown) =>
    catalogueRead(() => records.editorRead(kind, entity, value))
  );
  ipcMain.handle('db:reference-page', (_e: Electron.IpcMainInvokeEvent, entity: unknown, options: unknown) =>
    catalogueRead(() => records.referencePage(entity, options))
  );
  ipcMain.handle('db:reference-details', (_e: Electron.IpcMainInvokeEvent, entity: unknown, ids: unknown, revision: unknown) =>
    catalogueRead(() => records.referenceDetails(entity, ids, revision))
  );
  ipcMain.handle('db:history-page', (_e: Electron.IpcMainInvokeEvent, pool: unknown, options: unknown) =>
    catalogueRead(() => records.historyPage(pool, options))
  );
  ipcMain.handle('db:history-session', (_e: Electron.IpcMainInvokeEvent, pool: unknown, id: unknown, options: unknown) =>
    catalogueRead(() => records.historySession(pool, id, options))
  );
  ipcMain.handle('db:car-statistics', (_e: Electron.IpcMainInvokeEvent, id: unknown) => records.carStatistics(id));
  ipcMain.handle('db:driver-progress', (_e: Electron.IpcMainInvokeEvent, id: unknown) =>
    records.driverProgress ? records.driverProgress(id) : null
  ); // (2.3.0)
  ipcMain.handle('db:catalogue', (_e: Electron.IpcMainInvokeEvent, entity: unknown, options: unknown) =>
    catalogueRead(() => records.catalogue(entity, options))
  );
  ipcMain.handle('db:catalogue-picture', (_e: Electron.IpcMainInvokeEvent, entity: unknown, id: unknown, revision: unknown) =>
    catalogueRead(() => records.cataloguePicture(entity, id, revision))
  );
  ipcMain.handle('db:add', (_e: Electron.IpcMainInvokeEvent, entity: string, item: unknown) => records.add(entity, item));
  ipcMain.handle('db:editor-scope', () => (sqliteRuntime ? records.editorScope() : null));
  ipcMain.handle('db:editor-save', (e: Electron.IpcMainInvokeEvent, request: unknown) => {
    if (!mainWin || e.sender !== mainWin.webContents || e.senderFrame !== e.sender.mainFrame)
      throw Error('Editor saves belong to the main app window.');
    if (!sqliteRuntime) throw Error('The database backend changed. Reopen the editor before saving.');
    return records.editorSave(request);
  });
  ipcMain.handle('db:update', (_e: Electron.IpcMainInvokeEvent, entity: string, id: string, patch: unknown) =>
    records.update(entity, id, patch)
  );
  ipcMain.handle('db:remove', (_e: Electron.IpcMainInvokeEvent, entity: string, id: string) => records.remove(entity, id));
  ipcMain.handle('db:merge-drivers', (_e: Electron.IpcMainInvokeEvent, from: string, into: string) =>
    typeof records.mergeDrivers === 'function'
      ? records.mergeDrivers(from, into)
      : { unsupported: true, reason: 'Merging drivers needs the standard database. It is not available with SQLite storage yet.' }
  );
  ipcMain.handle('db:linked', (_e: Electron.IpcMainInvokeEvent, entity: string, id: string) => records.linkedLaps(entity, id));
}
// resource events, and saving or removing a session
function registerResourceAndSessionHandlers() {
  if (!sqliteRuntime) resourceStore = new (require('./resource-store'))(db);
  lifecycle.resources = resourceStore;
  resourceOwner = (e: Electron.IpcMainInvokeEvent) => {
    if (!mainWin || mainWin.isDestroyed() || e.sender !== mainWin.webContents || e.senderFrame !== e.sender.mainFrame)
      throw Error('Resource controls belong to the main app window.');
  };
  ipcMain.handle('resources:begin', (e: Electron.IpcMainInvokeEvent, id: unknown, context: unknown) => {
    resourceOwner(e);
    return resourceStore.begin(id as string, context); // (the page's profile id: another finds no profile)
  });
  ipcMain.handle('resources:ledger', (e: Electron.IpcMainInvokeEvent) => {
    resourceOwner(e);
    return resourceStore.read();
  });
  ipcMain.handle('session:save', async (_e: Electron.IpcMainInvokeEvent, session: unknown, laps: unknown) => {
    const id = await records.saveSession(session, laps);
    paddock?.schedule(0);
    return id;
  });
  ipcMain.handle('session:remove', (_e: Electron.IpcMainInvokeEvent, id: string) => records.removeSession(id));
}
// saving results as a web page, CSV or text, and as a PDF
function registerExportHandlers() {
  // (2.3.0) the results as a web page, a CSV file or a text: asks where, then writes the text as it is. Only these three kinds, and only text.
  ipcMain.handle('share:save', async (event: Electron.IpcMainInvokeEvent, text: unknown, name: unknown, kind: any) => {
    // any: untrusted IPC payload
    const kinds: Record<string, string[]> = {
      html: ['Web page', 'html'],
      csv: ['CSV (spreadsheet)', 'csv'],
      txt: ['Text', 'txt'],
      ics: ['Calendar', 'ics']
    }; // (2.4.0: a championship's calendar)
    if (!kinds[kind] || typeof text !== 'string' || text.length > 64 * 1024 * 1024) throw Error('Nothing to save.');
    const { canceled, filePath } = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
      defaultPath: path.basename(String(name || 'results.' + kinds[kind][1])),
      filters: [{ name: kinds[kind][0], extensions: [kinds[kind][1]] }]
    });
    if (canceled || !filePath) return { saved: false };
    Database.writeAtomic(filePath, text);
    return { saved: true, path: filePath };
  });
  // Turns a report (HTML) into a PDF: print it in a hidden window, then ask where to save it.
  ipcMain.handle('pdf:export', async (event: Electron.IpcMainInvokeEvent, html: unknown, name: unknown) => {
    const tmp = path.join(app.getPath('temp'), `slotforge-digital-${require('node:crypto').randomUUID()}.html`); // (2.4.0 review: two exports at once each have their own)
    fs.writeFileSync(tmp, pdfAssets(String(html)));
    // The report is static HTML: no script, no node, its own memory-only session that may load nothing but this file and inline data, and no navigation or new windows
    const printWin = new BrowserWindow({
      show: false,
      webPreferences: {
        sandbox: true,
        javascript: false,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        partition: 'slotforge-pdf-export'
      }
    });
    guardWindow(printWin);
    pdfFiles.add(path.resolve(tmp).toLowerCase());
    printWin.webContents.session.webRequest.onBeforeRequest(pdfRequest);
    try {
      await printWin.loadFile(tmp);
      const pdf = await printWin.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true });
      const parent = BrowserWindow.fromWebContents(event.sender);
      const { canceled, filePath } = await dialog.showSaveDialog(parent, {
        defaultPath: name,
        filters: [{ name: 'PDF', extensions: ['pdf'] }]
      });
      if (canceled || !filePath) return { saved: false };
      Database.writeAtomic(filePath, pdf);
      return { saved: true, path: filePath };
    } finally {
      printWin.destroy();
      pdfFiles.delete(path.resolve(tmp).toLowerCase());
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* already gone */
      }
    }
  });
}
// (2026-12) the result card as a PNG: the static page (no script) in a window that may load nothing but itself, drawn off screen at
// 1080 x 1350 and saved where the person chooses. The fonts go in as data (/*SF-CARD-FONTS*/).
let cardFontCache = '';
function cardAssets(html: string) {
  if (!html.includes('/*SF-CARD-FONTS*/')) return html;
  if (!cardFontCache)
    cardFontCache = (
      [
        ['TitilliumWeb-SemiBold.ttf', 600],
        ['TitilliumWeb-Bold.ttf', 700],
        ['TitilliumWeb-Black.ttf', 900]
      ] as [string, number][]
    )
      .map(([file, weight]) => {
        try {
          const b = fs.readFileSync(path.join(__dirname, 'renderer', 'fonts', 'titilliumweb', file));
          return `@font-face{font-family:'SF Titillium';src:url(data:font/ttf;base64,${b.toString('base64')}) format('truetype');font-weight:${weight};font-style:normal}`;
        } catch {
          return '';
        }
      })
      .join('');
  return html.split('/*SF-CARD-FONTS*/').join(cardFontCache);
}
function registerCardHandler() {
  ipcMain.handle('png:export', async (event: Electron.IpcMainInvokeEvent, html: unknown, name: unknown) => {
    const tmp = path.join(app.getPath('temp'), `slotforge-card-${require('node:crypto').randomUUID()}.html`);
    fs.writeFileSync(tmp, cardAssets(String(html)));
    const cardWin = new BrowserWindow({
      show: false,
      width: 1080,
      height: 1350,
      useContentSize: true,
      webPreferences: {
        offscreen: true,
        sandbox: true,
        javascript: false,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        partition: 'slotforge-card-export'
      }
    });
    guardWindow(cardWin);
    pdfFiles.add(path.resolve(tmp).toLowerCase());
    cardWin.webContents.session.webRequest.onBeforeRequest(pdfRequest);
    try {
      await cardWin.loadFile(tmp);
      await new Promise(r => setTimeout(r, 400)); // (the fonts and the picture, which are data, are drawn)
      const png = (await cardWin.webContents.capturePage({ x: 0, y: 0, width: 1080, height: 1350 })).toPNG();
      const parent = BrowserWindow.fromWebContents(event.sender);
      const { canceled, filePath } = await dialog.showSaveDialog(parent, {
        defaultPath: String(name || 'result.png'),
        filters: [{ name: 'PNG picture', extensions: ['png'] }]
      });
      if (canceled || !filePath) return { saved: false };
      Database.writeAtomic(filePath, png);
      return { saved: true, path: filePath };
    } finally {
      cardWin.destroy();
      pdfFiles.delete(path.resolve(tmp).toLowerCase());
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* already gone */
      }
    }
  });
}
// export, import, backups (by hand and automatic) and restores
function registerBackupHandlers() {
  const bulkAccess = require('./bulk-access')({
    ipcMain,
    getMain: () => mainWin,
    isRacing: () => !!live.dyn && ['countdown', 'running', 'paused', 'between', 'review'].includes(live.dyn.phase)
  });
  // Export and import of items as a file
  bulkAccess.handle('transfer:deps', (_e: Electron.IpcMainInvokeEvent, picks: unknown) => bulkStorage.dependencies(picks));
  bulkAccess.handle('transfer:choices', async () => {
    const items: Record<string, unknown> = {};
    for (const entity of transfer.ORDER) if (entity !== 'laps') items[entity] = await records.transferChoices(entity);
    return items;
  });
  bulkAccess.handle('transfer:export', async (e: Electron.IpcMainInvokeEvent, picks: unknown, extras: unknown, fileName: unknown) => {
    // picks: the ticked items; extras: the ticked things they use
    const all: Record<string, unknown[]> = {};
    [picks, extras].forEach(src =>
      // any: untrusted IPC payload
      Object.entries<any>(src || {}).forEach(([k, ids]) => {
        all[k] = [...new Set<unknown>([...(all[k] || []), ...ids])];
      })
    );
    const bundle = await bulkStorage.collect(all, false, { version: app.getVersion() });
    const c = transfer.check(bundle);
    if (!c.ok) return { saved: false, error: c.error };
    const { canceled, filePath } = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
      defaultPath:
        typeof fileName === 'string' && fileName.trim()
          ? fileName
              .replace(/[\\/:*?"<>|]/g, ' ')
              .trim()
              .replace(/(\.json)?$/i, '.json')
          : 'slotforge-digital-export.json', // (2.4.0: a name made from what is in it)
      filters: [{ name: 'SlotForge export', extensions: ['json'] }]
    });
    if (canceled || !filePath) return { saved: false };
    bulkStorage.assertExportTarget(filePath);
    Database.writeAtomic(filePath, JSON.stringify(bundle));
    return {
      saved: true,
      path: filePath,
      counts: Object.fromEntries(Object.entries<{ count: number }>(c.summary!).map(([k, v]) => [k, v.count]))
    };
  });
  bulkAccess.handle('transfer:open', async (e: Electron.IpcMainInvokeEvent) => {
    pendingImport = null;
    const { canceled, filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      properties: ['openFile'],
      filters: [{ name: 'SlotForge export', extensions: ['json'] }]
    });
    bulkAccess.idle();
    if (canceled || !filePaths.length) return { canceled: true };
    pendingImport = null;
    try {
      if (fs.statSync(filePaths[0]).size > 500 * 1024 * 1024) return { ok: false, error: 'The file is too big.' };
      const bundle = JSON.parse(fs.readFileSync(filePaths[0], 'utf8')),
        c = transfer.check(bundle);
      if (!c.ok) return { ...c, file: path.basename(filePaths[0]) };
      pendingImport = bundle;
      // (2.4.0, Backup Vault) every item with the one of mine that it is (the same identity, or the same name)
      const existing: Record<string, SF.RecordBase[] | undefined> = {};
      for (const e of transfer.ORDER) if (e !== 'laps' && bundle.items[e]?.length) existing[e] = await records.transferChoices(e);
      pendingImportList = transfer.matches(bundle, existing);
      return {
        ...c,
        file: path.basename(filePaths[0]),
        made: bundle.date || '',
        app: bundle.app || '',
        appVersion: bundle.appVersion || '',
        items: pendingImportList
      };
    } catch {
      return { ok: false, error: 'The file could not be read: it is not an export file from this app.' };
    }
  });
  bulkAccess.handle('transfer:apply', async (_e: Electron.IpcMainInvokeEvent, choices: Record<string, string> | null) => {
    // (an untrusted IPC payload: the page's choice for each item, which plan() only reads by its key and compares)
    if (!pendingImport) throw new Error('No file chosen.');
    await lifecycle.idle();
    bulkAccess.idle();
    if (!pendingImport) throw new Error('No file chosen.');
    // (2.4.0) added as copies, or replacing the item that is already here, or skipped
    const p = transfer.plan(pendingImport, pendingImportList || transfer.matches(pendingImport, {}), choices || {});
    const has = Object.values<unknown>(p.bundle.items || {}).some(l => Array.isArray(l) && l.length);
    // (2.4.0 review) an item to replace that is gone since the file was opened stops the import before anything is added
    for (const r of p.replace)
      if (!(await records.get(r.e, r.id))) throw Error('An item to replace is no longer here. Open the file again. Nothing was imported.');
    // (audit 2026-11) the items to replace first (each replace is a plain update, so doing it again is harmless), then the copies in one go, and only then is
    // the file let go: a failure on the way leaves the import open, so Import can be pressed again
    for (const r of p.replace)
      try {
        await records.update(r.e, r.id, r.row);
      } catch (x: unknown) {
        throw Error(
          `Could not replace "${(r.row && (r.row.name || r.row.model)) || r.id}": ${(x as Error).message} Nothing was added; press Import to try again.`
        );
      }
    const counts = has ? await bulkStorage.importItems(p.bundle) : {};
    // (2.4.0 review) once the copies are in, the file is applied: Import again would add them a second time
    pendingImport = null;
    pendingImportList = null;
    return { ...counts, ...(p.replace.length ? { _replaced: p.replace.length } : {}), ...(p.skipped ? { _skipped: p.skipped } : {}) };
  }); // (1.61.2: nothing is being written to the database file while the import is saved)
  bulkAccess.handle('transfer:cancel', () => {
    pendingImport = null;
    pendingImportList = null;
  });
  // Complete backup: the whole database in one file, and restoring it
  const sharedBackup = async (e: Electron.IpcMainInvokeEvent) => {
    bulkAccess.idle();
    const choice = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
      title: 'Create a complete shared-library backup folder',
      defaultPath: `SlotForge-Digital-${localDate()}.slotforge-backup`
    });
    if (choice.canceled || !choice.filePath) return { saved: false };
    bulkStorage.assertExportTarget(choice.filePath);
    await resourceStore.idle();
    await lifecycle.idle();
    bulkAccess.idle();
    return require('./shared-library-backup').create({
      client: sharedLibrary,
      profile: app.getPath('userData'),
      destination: choice.filePath,
      backend: sqliteRuntime ? 'sqlite' : 'json',
      version: app.getVersion(),
      privateBackup: (target: unknown) =>
        sqliteRuntime
          ? sqliteRuntime.client.backupSnapshot(target, { version: app.getVersion() })
          : bulkStorage.backup(target, { version: app.getVersion() })
    });
  };
  bulkAccess.handle('library:restore', async (e: Electron.IpcMainInvokeEvent, backupId: unknown) => {
    paddockIdle(e);
    // (2.4.0) a backup of the list (the page showed what it holds and asked); otherwise a folder is chosen and the question asked here
    const picked = typeof backupId === 'string' && backupId ? backupById(backupId) : null;
    if (backupId && (!picked || !picked.folder)) throw Error('That backup is not there any more.');
    const client = library(),
      choice = picked
        ? { canceled: false, filePaths: [picked.path] }
        : await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
            title: 'Choose a complete shared-library backup folder',
            properties: ['openDirectory']
          });
    if (choice.canceled || !choice.filePaths?.length) return { canceled: true };
    bulkAccess.idle();
    await require('./shared-library-backup').verify(choice.filePaths[0]);
    const answer = picked
      ? { response: 1 }
      : await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender), {
          type: 'warning',
          title: 'Restore the shared car library',
          message: 'Replace the car library and racing history used by both apps?',
          detail:
            'This restores all Paddock library data from this backup. Timing settings, drivers and current recovery data stay as they are. A complete before-restore backup is retained. Old pending saves will be held for review, never automatically replayed into the restored library. Timing will restart to perform the restore.',
          buttons: ['Cancel', 'Restore shared library and restart'],
          defaultId: 0,
          cancelId: 0
        });
    if (answer.response !== 1) return { canceled: true };
    paddockIdle(e);
    if (appWork.jobs.size !== 1) throw Error('Wait for the other Timing operations to finish before restoring.');
    appWork.stop();
    net.server?.quiesce();
    paddock.quiesce();
    try {
      backupRunner?.stop();
      await backupRunner?.idle(); // (2.4.0 review) a backup that is being made finishes before the library is paused
      await client.pause();
      await net.server?.close();
      await paddock.idle();
      await resourceStore.idle();
      await lifecycle.idle();
      if ((await resourceStore.read()).checkpoint) throw Error('Finish or discard the unfinished resource event before restoring.');
      await require('./shared-library-restore').prepare({
        client,
        profile: app.getPath('userData'),
        directory: choice.filePaths[0],
        backend: sqliteRuntime ? 'sqlite' : 'json',
        privateBackup: (target: unknown) =>
          sqliteRuntime
            ? sqliteRuntime.client.backupSnapshot(target, { version: app.getVersion() })
            : bulkStorage.backup(target, { version: app.getVersion() })
      });
    } catch (error: unknown) {
      dialog.showErrorBox(
        'Shared-library restore was not scheduled',
        String((error as Error).message) + '\nTiming will restart. Retained recovery files have not been deleted.'
      );
    }
    app.relaunch();
    app.quit();
    return { restarting: true };
  });
  bulkAccess.handle('backup:save', async (e: Electron.IpcMainInvokeEvent) => {
    if (sharedLibrary) {
      const r = await sharedBackup(e);
      if (r && r.saved && r.path) await noteBackup(r.path, { kind: 'hand', outside: true }).catch(() => {});
      return r;
    }
    const { canceled, filePath } = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
      defaultPath: `slotforge-digital-backup-${localDate()}.json`,
      filters: [{ name: 'SlotForge backup', extensions: ['json'] }]
    });
    if (canceled || !filePath) return { saved: false };
    await resourceStore.idle();
    await lifecycle.idle();
    // (audit 2026-11) the dialog asked about replacing a file that is there: it is moved aside, the backup written, and only then removed (the SQLite export never
    // writes over a file; a backup that fails puts the old file back)
    if (typeof bulkStorage.assertExportTarget === 'function') bulkStorage.assertExportTarget(filePath); // (follow-up audit: before anything is moved)
    const aside = fs.existsSync(filePath) ? filePath + '.replaced-' + Date.now() : '';
    if (aside) fs.renameSync(filePath, aside);
    try {
      await bulkStorage.backup(filePath, { version: app.getVersion() });
    } catch (x) {
      if (aside) {
        try {
          fs.rmSync(filePath, { force: true });
          fs.renameSync(aside, filePath);
        } catch {
          /* the old file stays next to it under its other name */
        }
      }
      throw x;
    }
    if (aside) fs.rmSync(aside, { force: true });
    await noteBackup(filePath, { kind: 'hand', outside: true }).catch(() => {}); // (2.4.0: it shows in the list of backups)
    return { saved: true, path: filePath };
  });
  bulkAccess.handle('backup:open', async (e: Electron.IpcMainInvokeEvent) => {
    pendingRestore = null;
    pendingRestoreSource = null;
    const { canceled, filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      properties: ['openFile'],
      filters: [{ name: 'SlotForge backup', extensions: ['json'] }]
    });
    bulkAccess.idle();
    if (canceled || !filePaths.length) return { canceled: true };
    pendingRestore = null;
    try {
      if (fs.statSync(filePaths[0]).size > 1024 * 1024 * 1024) return { ok: false, error: 'The file is too big.' };
      const bytes = fs.readFileSync(filePaths[0]),
        bundle = JSON.parse(bytes.toString('utf8')),
        c = backup.check(bundle);
      if (c.ok) {
        pendingRestore = bundle;
        pendingRestoreSource = { file: filePaths[0], sha256: require('node:crypto').createHash('sha256').update(bytes).digest('hex') };
      }
      return { ...c, file: path.basename(filePaths[0]) };
    } catch {
      return { ok: false, error: 'The file could not be read: it is not a backup file from this app.' };
    }
  });
  bulkAccess.handle('backup:restore', async () => {
    if (sharedLibrary)
      throw Error('Use a coordinated shared-library backup restore. A Timing-only backup must not replace shared cars or history.');
    if (sqliteTestProfile) throw Error('Restore into a separate working copy with the SQLite tools for a test profile.');
    if (paddock?.busy) throw Error('Wait for the Paddock operation before restoring a backup.');
    if (pluginHost?.timing?.reservation) throw Error('Finish or leave the race before restoring a backup.');
    await pluginHost?.timing?.reset();
    await resourceStore.idle();
    if ((await resourceStore.read()).checkpoint)
      throw Error('Finish or discard the unfinished resource event before restoring a database backup.');
    if (!pendingRestore) throw new Error('No backup file chosen.');
    if (sqliteRuntime) {
      await lifecycle.idle();
      bulkAccess.idle();
      if (!pendingRestoreSource || paddock?.busy) throw Error('Reopen the backup and wait for Paddock before restoring.');
      const source = pendingRestoreSource;
      await require('./storage-activation').requestRestore(app.getPath('userData'), source.file, source.sha256, {
        beforePublish: () => {
          bulkAccess.idle();
          if (pendingRestoreSource !== source || paddock?.busy || pluginHost?.timing?.reservation)
            throw Error('Restore was cancelled or Paddock or timing hardware became busy. Open the backup again.');
        }
      });
      app.relaunch();
      app.quit();
      return { restarting: true };
    }
    await lifecycle.idle(); // (1.61.2: a change that is still on its way to the file is in the safety copy too)
    if (!pendingRestore) throw new Error('No backup file chosen.');
    await lifecycle.idle();
    const safety = await bulkStorage.safetyCopy();
    bulkAccess.idle();
    if (!pendingRestore) throw Error('Backup restore was cancelled.');
    if (paddock?.busy) throw Error('Wait for the Paddock operation before restoring a backup.');
    paddock.stop();
    try {
      await bulkStorage.restore(pendingRestore);
      await lifecycle.refreshSettings();
      pendingRestore = null;
    } finally {
      paddock = sqliteRuntime ? (sqliteRuntime as SqliteRuntime).createPaddock() : new (require('./paddock').Paddock)(db); // (SQLite's restore returned above, so TypeScript sees no store here)
      paddock.isRacing = () => !!live.dyn && ['countdown', 'running', 'paused', 'between'].includes(live.dyn.phase);
      paddock.startLocal();
    }
    applyNet().finally(() =>
      BrowserWindow.getAllWindows().forEach((w: Electron.BrowserWindow) => {
        if (!w.isDestroyed()) w.webContents.reload();
      })
    );
    return { safety };
  });
  // ---- (2.4.0, SlotForgeRestyle.md "Backup Vault") the index of the backups (backup-index.js) and what the app holds now ----
  const BackupIndex = require('./backup-index');
  const backupIndexFile = path.join(app.getPath('userData'), 'backup-index.json');
  const holdsNow = async () => {
    const out: Record<string, number> = {};
    for (const e of BackupIndex.KEYS) out[e] = ((await records.transferChoices(e).catch(() => [])) || []).length;
    return out;
  };
  const noteBackup = async (target: string, o: { kind: string; note?: unknown; outside?: boolean }) => {
    // (2.4.0 review) the counts first, then read and write the index in one go: a note written meanwhile is not lost
    const counts = await holdsNow().catch(() => null);
    const ix = BackupIndex.read(backupIndexFile);
    BackupIndex.record(ix, target, { ...o, counts });
    BackupIndex.write(backupIndexFile, ix);
  };
  // ---- automatic backups (2.3.0, auto-backup.js): the same backup as Back up, by itself, every day or week the app is used ----
  const autoBackup = require('./auto-backup').createAutoBackup({
    settings: () => lifecycle.settings(),
    defaultFolder: path.join(app.getPath('documents'), 'SlotForge Digital backups'),
    stateFile: path.join(app.getPath('userData'), 'auto-backup.json'),
    busy: () =>
      live.dyn && ['countdown', 'running', 'paused', 'between', 'review'].includes(live.dyn.phase)
        ? 'a race is open'
        : bulkAccess.busy()
          ? 'an import or restore is running'
          : paddock?.busy
            ? 'Paddock is busy'
            : '',
    folderKind: () => !!sharedLibrary,
    make: async (target: unknown, folderKind: unknown) => {
      await resourceStore.idle();
      await lifecycle.idle();
      if (folderKind)
        return require('./shared-library-backup').create({
          client: sharedLibrary,
          profile: app.getPath('userData'),
          destination: target,
          backend: sqliteRuntime ? 'sqlite' : 'json',
          version: require('./package.json').version,
          privateBackup: (t: unknown) =>
            sqliteRuntime
              ? sqliteRuntime.client.backupSnapshot(t, { version: require('./package.json').version })
              : bulkStorage.backup(t, { version: require('./package.json').version })
        });
      return bulkStorage.backup(target, { version: require('./package.json').version });
    },
    afterMake: (target: string, o: { kind: string; note?: unknown; outside?: boolean }) =>
      noteBackup(target, { kind: o.kind, note: o.note }).catch(() => {}),
    onChange: (st: unknown) => {
      if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('autobackup:status', st);
    }
  });
  backupRunner = autoBackup;
  bulkAccess.handle('autobackup:status', () => autoBackup.status());
  bulkAccess.handle('autobackup:now', () => autoBackup.run('by hand'));
  // (2.4.0) every backup in a list, newest first, with what it holds; a backup by hand or for safety; one picked to restore
  const backupEntries = () => {
    const ix = BackupIndex.tidy(BackupIndex.read(backupIndexFile));
    return BackupIndex.entries(ix, require('./auto-backup').list(autoBackup.status().folder));
  };
  const backupById = (id: unknown) => backupEntries().find((x: { id: string; path: string }) => x.id === id) || null;
  const sizeOf = (p: string): number => {
    try {
      const st = fs.statSync(p);
      if (!st.isDirectory()) return st.size;
      return fs.readdirSync(p).reduce((n: number, x: string) => n + sizeOf(path.join(p, x)), 0);
    } catch {
      return 0;
    }
  };
  bulkAccess.handle('backups:list', async () => {
    const st = autoBackup.status(),
      list = backupEntries().map((x: { id: string; path: string }) => ({ ...x, bytes: sizeOf(x.path) }));
    return {
      status: st,
      list,
      now: await holdsNow(),
      sameDrive: BackupIndex.sameDrive(st.folder, app.getPath('userData')),
      shared: !!sharedLibrary
    };
  });
  // what an older backup without counts holds (a backup file of one piece is read; a folder says only what its manifest says)
  bulkAccess.handle('backups:summary', async (_e: Electron.IpcMainInvokeEvent, id: unknown) => {
    const b = backupById(id);
    if (!b) throw Error('That backup is not there any more.');
    if (b.folder) {
      try {
        const m = JSON.parse(fs.readFileSync(path.join(b.path, 'manifest.json'), 'utf8'));
        return { folder: true, appVersion: m.appVersion || '', date: m.createdAt || b.date };
      } catch {
        return { folder: true };
      }
    }
    if (fs.statSync(b.path).size > 1024 * 1024 * 1024) return { error: 'The file is too big to read.' };
    const c = backup.check(JSON.parse(fs.readFileSync(b.path, 'utf8')));
    if (!c.ok) return { error: c.error };
    const counts = Object.fromEntries(BackupIndex.KEYS.map((k: string) => [k, c.counts![k] || 0]));
    const ix = BackupIndex.read(backupIndexFile);
    BackupIndex.record(ix, b.path, {
      kind: b.kind,
      note: b.note,
      counts,
      date: c.date || b.date,
      outside: !!(ix.items[b.id] && ix.items[b.id].outside)
    });
    BackupIndex.write(backupIndexFile, ix);
    return { counts, appVersion: c.appVersion, date: c.date || b.date, laps: c.laps };
  });
  bulkAccess.handle('backups:make', async (_e: Electron.IpcMainInvokeEvent, o: any) => {
    // any: untrusted IPC payload
    const kind = o && ['hand', 'safety'].includes(o.kind) ? o.kind : 'hand';
    return autoBackup.run(kind === 'safety' ? 'for safety' : 'by hand', { kind, note: o && o.note });
  });
  bulkAccess.handle('backups:show', async (_e: Electron.IpcMainInvokeEvent, id: unknown) => {
    const b = backupById(id);
    if (!b) throw Error('That backup is not there any more.');
    require('electron').shell.showItemInFolder(b.path);
    return true;
  });
  // a backup of the list to restore: read and checked as with Restore from a backup (a folder of the shared library is restored with library:restore)
  bulkAccess.handle('backups:pick', async (_e: Electron.IpcMainInvokeEvent, id: unknown) => {
    pendingRestore = null;
    pendingRestoreSource = null;
    const b = backupById(id);
    if (!b) return { ok: false, error: 'That backup is not there any more.' };
    const sessions = (await records.transferChoices('sessions').catch(() => [])) || [];
    const since = sessions
      .filter((x: { date?: string }) => String(x.date || '') > String(b.date || ''))
      .sort((x: any, y: any) => (x.date < y.date ? 1 : -1)); // any: a race of transferChoices; any: another (a date may be missing, compared as it is)
    const lost = { races: since.length, last: since[0] ? { name: since[0].setupName || '', date: since[0].date } : null };
    if (b.folder) return { ok: true, folder: true, shared: !!sharedLibrary, entry: b, lost, now: await holdsNow() };
    try {
      if (fs.statSync(b.path).size > 1024 * 1024 * 1024) return { ok: false, error: 'The file is too big.' };
      const bytes = fs.readFileSync(b.path),
        c = backup.check(JSON.parse(bytes.toString('utf8')));
      if (c.ok) {
        pendingRestore = JSON.parse(bytes.toString('utf8'));
        pendingRestoreSource = { file: b.path, sha256: require('node:crypto').createHash('sha256').update(bytes).digest('hex') };
      }
      return { ...c, file: b.name, entry: b, lost, now: await holdsNow(), shared: !!sharedLibrary };
    } catch {
      return { ok: false, error: 'The file could not be read: it is not a backup file from this app.' };
    }
  });
  bulkAccess.handle('autobackup:folder', async (e: Electron.IpcMainInvokeEvent) => {
    const choice = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: 'Choose the folder for the automatic backups',
      defaultPath: autoBackup.status().folder,
      properties: ['openDirectory', 'createDirectory']
    });
    return choice.canceled || !choice.filePaths?.length ? null : choice.filePaths[0];
  });
  bulkAccess.handle('autobackup:open', async () => {
    const folder = autoBackup.status().folder;
    fs.mkdirSync(folder, { recursive: true });
    const error = await require('electron').shell.openPath(folder);
    if (error) throw Error(error);
    return true;
  });
  if (!process.env.SF_UI_QA_RUN_ID && !process.env.SF_NO_AUTO_BACKUP) autoBackup.start();
  bulkAccess.handle('backup:cancel', () => {
    pendingRestore = null;
    pendingRestoreSource = null;
  });
  bulkAccess.handle('backup:native-save', async (e: Electron.IpcMainInvokeEvent) => {
    if (sharedLibrary) return sharedBackup(e);
    if (!sqliteRuntime) throw Error('Native backups require SQLite storage.');
    const choice = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
      title: 'Create a new native SQLite backup folder',
      defaultPath: 'SlotForge-Digital-' + localDate() + '.sqlite-backup'
    });
    if (choice.canceled || !choice.filePath) return { canceled: true };
    bulkAccess.idle();
    bulkStorage.assertExportTarget(choice.filePath);
    await lifecycle.idle();
    bulkAccess.idle();
    await sqliteRuntime.client.backupSnapshot(choice.filePath, { version: app.getVersion() });
    return { saved: true, path: choice.filePath };
  });
  bulkAccess.handle('backup:native-restore', async (e: Electron.IpcMainInvokeEvent) => {
    if (sharedLibrary)
      throw Error('Use a coordinated shared-library backup restore. This older Timing-only restore cannot replace the common database.');
    if (!sqliteRuntime || sqliteTestProfile) throw Error('Use a production SQLite profile for native restore.');
    const idle = () => {
      bulkAccess.idle();
      if (paddock?.busy || pluginHost?.timing?.reservation) throw Error('Finish Paddock and timing operations before restoring.');
    };
    idle();
    const choice = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: 'Choose a native SQLite backup folder',
      properties: ['openDirectory']
    });
    if (choice.canceled || !choice.filePaths?.length) return { canceled: true };
    idle();
    const answer = await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender), {
      type: 'question',
      title: 'Restore native SQLite backup',
      message: 'Replace the database with this backup on restart?',
      detail:
        'Timing will copy and verify the backup before switching. The current database and a before-restore snapshot are kept. Allow disk space for all copies. This backup is for SQLite-capable builds.',
      buttons: ['Cancel', 'Restore and restart'],
      defaultId: 0,
      cancelId: 0
    });
    if (answer.response !== 1) return { canceled: true };
    await lifecycle.idle();
    idle();
    await resourceStore.idle();
    if ((await resourceStore.read()).checkpoint) throw Error('Finish or discard the unfinished resource event before restoring.');
    await require('./storage-activation').requestNativeRestore(app.getPath('userData'), choice.filePaths[0], {
      beforePublish: async () => {
        idle();
        if ((await resourceStore.read()).checkpoint)
          throw Error('An unfinished resource event appeared. Finish or discard it before restoring.');
        idle();
      }
    });
    app.relaunch();
    app.quit();
    return { restarting: true };
  });
}
// custom fields, performance figures and the settings
function registerCustomAndPerfHandlers() {
  ipcMain.handle('custom:list', (_e: Electron.IpcMainInvokeEvent, entity: string) => records.customFields(entity));
  ipcMain.handle('custom:add', (_e: Electron.IpcMainInvokeEvent, entity: string, field: unknown) => records.addCustomField(entity, field));
  ipcMain.handle('custom:remove', (_e: Electron.IpcMainInvokeEvent, entity: string, id: string) => records.removeCustomField(entity, id));
  ipcMain.handle('custom:group', (_e: object, entity: string, id: string, group: string) => records.setCustomFieldGroup(entity, id, group));
  // how the computer and the app are doing (the Performance line, 1.60.0): it only looks while somebody asks
  const perf = (perfCollector = require('./perfstats').createCollector({
    app,
    screen,
    os,
    process,
    db,
    storage: lifecycle,
    version: app.getVersion(),
    readText: (p: string) => fs.promises.readFile(p, 'utf8'),
    windows: () =>
      BrowserWindow.getAllWindows()
        .filter((w: Electron.BrowserWindow) => !w.isDestroyed())
        .map((w: Electron.BrowserWindow) => {
          try {
            return {
              title: w.getTitle(),
              pid: w.webContents.getOSProcessId(),
              visible: w.isVisible(),
              minimized: w.isMinimized(),
              focused: w.isFocused(),
              live: w === liveWin
            };
          } catch {
            return null;
          }
        })
        .filter(Boolean)
  }));
  ipcMain.handle('perf:stats', () => perf.collect());
  ipcMain.handle('settings:get', () => lifecycle.settings());
}
// the parallel port
function registerParallelHandlers() {
  // A Live Race window or a subframe cannot open a port or drive its pins.
  parallelOwner = (e: Electron.IpcMainInvokeEvent) => {
    if (!mainWin || mainWin.isDestroyed() || e.sender !== mainWin.webContents || e.senderFrame !== e.sender.mainFrame)
      throw Error('Parallel-port access belongs to the main app window.');
  };
  ipcMain.handle('parallel:alive', (e: Electron.IpcMainInvokeEvent) => {
    parallelOwner(e);
    return parallel.alive();
  });
  ipcMain.handle('parallel:state', (e: Electron.IpcMainInvokeEvent) => {
    parallelOwner(e);
    return parallel.state();
  });
  ipcMain.handle('parallel:check', (e: Electron.IpcMainInvokeEvent, value: unknown) => {
    parallelOwner(e);
    return parallel.check(value);
  });
  ipcMain.handle('parallel:open', (e: Electron.IpcMainInvokeEvent, value: unknown) => {
    parallelOwner(e);
    return parallel.open(value);
  });
  ipcMain.handle('parallel:close', (e: Electron.IpcMainInvokeEvent) => {
    parallelOwner(e);
    return parallel.close();
  });
  ipcMain.handle('parallel:arm', (e: Electron.IpcMainInvokeEvent, on: unknown) => {
    parallelOwner(e);
    return parallel.armTests(on);
  });
  ipcMain.handle('parallel:test', (e: Electron.IpcMainInvokeEvent, pin: unknown, on: unknown) => {
    parallelOwner(e);
    return parallel.test(pin, on);
  });
  ipcMain.handle('parallel:race', (e: Electron.IpcMainInvokeEvent, on: boolean | undefined, lanes: number | undefined, lease: unknown) => {
    parallelOwner(e);
    if (on && lifecycle.settings().timingHw !== 'parallel') throw Error('Parallel Port is not the timing hardware in use.');
    return parallel.setRace(on, lanes, lease);
  });
  ipcMain.handle('parallel:outputs', (e: Electron.IpcMainInvokeEvent, value: unknown, lease: unknown) => {
    parallelOwner(e);
    if (lifecycle.settings().timingHw !== 'parallel') throw Error('Parallel Port is not the timing hardware in use.');
    return parallel.outputs(value, lease);
  });
}
// an interrupted race, the live race data and the windows
function registerResumeAndLiveHandlers() {
  // the race save is written in the background (1.60.0): the program does not wait for the disk, a read waits for a save that is on its way
  ipcMain.handle('resume:get', () => lifecycle.resume());
  // (2.5.2) while a race is on, the computer and its screen do not go to sleep (Windows power saving would stop the timing and the screens)
  let awakeId: number | null = null;
  const letSleep = () => {
    const { powerSaveBlocker } = require('electron');
    if (awakeId !== null && powerSaveBlocker.isStarted(awakeId)) powerSaveBlocker.stop(awakeId);
    awakeId = null;
  };
  ipcMain.handle('race:awake', (e: Electron.IpcMainInvokeEvent, on: unknown) => {
    const { powerSaveBlocker } = require('electron');
    if (on && awakeId === null) {
      awakeId = powerSaveBlocker.start('prevent-display-sleep');
      // (review) the window that asked reloads or goes away: nothing is racing any more
      const wc = e.sender;
      const off = () => {
        letSleep();
        wc.removeListener('render-process-gone', off);
        wc.removeListener('did-start-navigation', nav);
        wc.removeListener('destroyed', off);
      };
      const nav = (_ev: Electron.Event, _url: string, inPage: boolean, isMain: boolean) => {
        if (isMain !== false && !inPage) off();
      };
      wc.on('render-process-gone', off);
      wc.on('did-start-navigation', nav);
      wc.on('destroyed', off);
    } else if (!on) letSleep();
    return awakeId !== null;
  });
  ipcMain.handle('resume:save', (e: Electron.IpcMainInvokeEvent, snap: unknown) => {
    resourceOwner(e);
    return lifecycle.saveResume(snap);
  });
  // (2.5.2) the results could not be saved: they go to a file instead, an export file that Import reads back (the race with its laps, and what it
  // uses when the database can still tell). In Documents\SlotForge Digital rescued results; the folder is shown. -> { saved, path, error }
  ipcMain.handle('results:rescue', async (e: Electron.IpcMainInvokeEvent, session: any, laps: unknown, name: unknown) => {
    // any: untrusted IPC payload
    resourceOwner(e);
    if (!session || typeof session !== 'object' || !Array.isArray(session.standings))
      return { saved: false, error: 'There is no result to save.' };
    const s = JSON.parse(JSON.stringify(session)),
      list = Array.isArray(laps) ? JSON.parse(JSON.stringify(laps)) : [];
    s.id = typeof s.id === 'string' && s.id ? s.id : 'rescued-' + Date.now().toString(36);
    if (typeof s.saveKey === 'string' && s.saveKey) s.rescueKey = s.saveKey; // (an import skips it when the race was saved here after all)
    list.forEach((l: any, i: number) => {
      // any: parsed JSON, checked here
      if (l && typeof l === 'object') {
        l.sessionId = s.id;
        if (typeof l.id !== 'string' || !l.id) l.id = s.id + '-' + i;
      }
    });
    let bundle = null;
    const picks: Record<string, Set<string>> = {};
    try {
      for (const row of [s, ...list.slice(0, 5000)])
        transfer.refsOf(row === s ? 'sessions' : 'laps', row).forEach((r: { entity: string; get: () => unknown }) => {
          const id = r.get();
          if (typeof id === 'string' && id) (picks[r.entity] = picks[r.entity] || new Set<string>()).add(id);
        });
      bundle = await bulkStorage.collect(Object.fromEntries(Object.entries(picks).map(([k, v]) => [k, [...v]])), true, {
        version: app.getVersion()
      });
    } catch (x) {
      bundle = null; // (the database cannot tell: the race alone, with its names)
    }
    if (!bundle || typeof bundle !== 'object' || !bundle.items)
      bundle = {
        format: transfer.FORMAT,
        fileVersion: 1,
        app: 'SlotForge Digital',
        appVersion: app.getVersion(),
        exported: new Date().toISOString(),
        items: {},
        customFields: {},
        // (follow-up audit) the database could not tell: the drivers, cars and track keep their ids, so on this computer the race links to them again
        keep: Object.fromEntries(Object.entries(picks).map(([k, v]) => [k, Object.fromEntries([...v].map(id => [id, id]))]))
      };
    bundle.items.sessions = [s];
    bundle.items.laps = list.filter((l: unknown) => l && typeof l === 'object');
    const c = transfer.check(bundle);
    if (!c.ok) return { saved: false, error: c.error };
    const folder = path.join(app.getPath('documents'), 'SlotForge Digital rescued results'),
      base =
        String(name || s.setupName || 'Race')
          .replace(/[\\/:*?"<>|]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 80) || 'Race';
    try {
      fs.mkdirSync(folder, { recursive: true });
      const day = String(s.date || '').slice(0, 10) || localDate();
      let file = path.join(folder, `${base} ${day}.json`);
      for (let n = 2; fs.existsSync(file); n++) file = path.join(folder, `${base} ${day} (${n}).json`);
      Database.writeAtomic(file, JSON.stringify(bundle));
      require('electron').shell.showItemInFolder(file);
      return { saved: true, path: file };
    } catch (x: unknown) {
      return { saved: false, error: (x as Error).message || String(x) };
    }
  });
  ipcMain.handle('resume:clear', (e: Electron.IpcMainInvokeEvent) => {
    resourceOwner(e);
    return lifecycle.clearResume();
  });
  ipcMain.on(
    'live:static',
    safe('live:static', (e: Electron.IpcMainEvent, s: unknown) => {
      live.stat = s;
      live.dyn = null;
      live.closed = false;
      relay('live:static', s, e.sender); // (audit 2026-11: not back to the race window that sent it)
      if (net.server) net.server.broadcast('static', s);
    })
  );
  ipcMain.on(
    'live:push',
    safe('live:push', (e: Electron.IpcMainEvent, d: unknown) => {
      // the race window sends what changed; the whole state is kept here for a window or phone that opens late
      const r = LiveShare.applyDynamic(live.dyn, d);
      if (!r.ok) {
        live.dyn = null;
        e.sender.send('live:resync');
      } else if (!r.stale) live.dyn = r.state; // a message that does not fit: the race window is asked to send everything again
      relay('live:push', d, e.sender);
      if (net.server) net.server.broadcast('push', d);
    })
  );
  ipcMain.on(
    'live:command',
    safe('live:command', (_e: Electron.IpcMainEvent, c: unknown) => relay('live:command', c, null))
  ); // Include the sender: the main window can show Race Director while its race is parked.
  ipcMain.handle('live:get', () => ({ stat: live.stat, dyn: live.dyn, ...(live.closed ? { closed: true } : {}) }));
  // (2.5.0) the race computer left its race (back to Home): the second screen shows Home again; a window that opens later is told so by live:get
  ipcMain.on(
    'live:closed',
    safe('live:closed', (e: Electron.IpcMainEvent) => {
      if (!mainWin || e.sender !== mainWin.webContents) return;
      live.closed = true;
      relay('live:closed', null, e.sender);
    })
  );
  // (2.5.0) Home was drawn again on the race computer (another setup, a driver or car picked, a race saved): the second screen draws its Home again
  ipcMain.on(
    'home:changed',
    safe('home:changed', (e: Electron.IpcMainEvent) => {
      if (!mainWin || e.sender !== mainWin.webContents) return;
      if (liveWin && !liveWin.isDestroyed()) liveWin.webContents.send('home:changed');
    })
  );
  // The window that asks (the main window with the race screen, for the fullscreen widget view) goes full screen or back; the answer is how it is now and how it was
  ipcMain.handle('win:fullscreen', (e: Electron.IpcMainInvokeEvent, on: unknown) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    if (!w || w.isDestroyed()) return { on: false, was: false };
    const was = w.isFullScreen();
    w.setFullScreen(on === undefined ? !was : !!on);
    return { on: w.isFullScreen(), was };
  });
  ipcMain.handle('live:fullscreen', (_e: Electron.IpcMainInvokeEvent, on: unknown) => {
    if (!liveWin || liveWin.isDestroyed()) return false;
    liveWin.setFullScreen(on === undefined ? !liveWin.isFullScreen() : !!on);
    return liveWin.isFullScreen();
  });
  ipcMain.handle('live:open', () => ({ second: openLiveWindow() }));
}
// changing settings, and the local network
function registerSettingsAndNetHandlers() {
  // a setting is written to the settings file in the background (1.61.0): the core does not wait for the disk, the answer comes when the file is written
  ipcMain.handle('settings:set', async (_e: Electron.IpcMainInvokeEvent, patch: any) => {
    // any: untrusted IPC payload
    if (patch && ('pluginTiming' in patch || 'timingHw' in patch)) {
      if (!mainWin || _e.sender !== mainWin.webContents || _e.senderFrame !== mainWin.webContents.mainFrame)
        throw Error('Change timing settings in the main app window.');
      const timing = pluginHost?.timing;
      if (
        live.dyn &&
        ['countdown', 'running', 'paused', 'between', 'review'].includes(live.dyn.phase) &&
        ('pluginTiming' in patch || (patch.timingHw && patch.timingHw !== lifecycle.settings().timingHw))
      )
        throw Error('Finish or leave the race before changing timing settings.');
      if (timing?.reservation && ('pluginTiming' in patch || ('timingHw' in patch && patch.timingHw !== 'plugin')))
        throw Error('Finish or leave the race before changing plugin timing.');
      if ('pluginTiming' in patch) {
        if (timing?.connected || timing?.connection) throw Error('Disconnect before changing plugin lane assignments.');
        patch = { ...patch, pluginTiming: timing.validate(patch.pluginTiming) };
      }
      if ('timingHw' in patch && patch.timingHw !== 'plugin' && timing?.connected) await timing.disconnect();
    }
    if (Object.prototype.hasOwnProperty.call(patch || {}, 'parallelPort')) {
      parallelOwner(_e);
      if (parallel.state().connected) throw Error('Disconnect before changing parallel-port assignments.');
      const P = require('./renderer/parallel'),
        errors = P.validate(P.config(patch.parallelPort));
      if (errors.length) throw Error(errors[0].text);
    }
    if (
      parallel.state().race &&
      (Object.prototype.hasOwnProperty.call(patch || {}, 'parallelPort') ||
        (Object.prototype.hasOwnProperty.call(patch || {}, 'timingHw') && patch.timingHw !== 'parallel'))
    )
      throw Error('Finish or leave the race before changing its parallel-port setup.');
    const s = await lifecycle.updateSettings(patch);
    if (db) db.bg = backgroundOn(s);
    // (audit 2026-11) the second screen follows the theme, the depth and the layers without being reopened
    if (liveWin && !liveWin.isDestroyed() && _e.sender !== liveWin.webContents) liveWin.webContents.send('settings:changed');
    if (Object.keys(patch || {}).some(k => k.startsWith('net'))) await applyNet();
    return s;
  });
  ipcMain.handle('net:status', () => netStatus());
  // (2.4.0 review) this process's clock, the one the parallel port and the timing plugin stamp their inputs with: the window measures its offset to it
  ipcMain.handle('clock:now', () => performance.timeOrigin + performance.now());
  ipcMain.handle('net:pair', (e: Electron.IpcMainInvokeEvent) => {
    if (!mainWin || e.sender !== mainWin.webContents) throw Error('Pair a phone from the main app window.');
    return netPairing();
  });
}
// the check for a newer release on GitHub (2.4.0: the update check of every SlotForge app, update-check.cjs, as in docs/update-check-handoff.md):
// once, about 5 seconds after the start; a newer version opens a window with What's new, Skip and Download (into Downloads, checked, never run)
let updateCheck: UpdateCheck | null = null,
  updateTimer: ReturnType<typeof setTimeout> | null = null;
function startUpdateCheck() {
  {
    const { UpdateCheck } = require('./update-check.cjs');
    const profile = app.getPath('userData'),
      automated = !!(process.env.SF_UI_QA_RUN_ID || process.env.SLOTFORGE_UI_TESTS);
    // (the update check of Timing before 2.4.0 kept its own answer in the same file, and its switch in the settings: an older answer is read as
    // nothing, and a switch that was off stays off)
    let fresh = true;
    try {
      fresh = JSON.parse(fs.readFileSync(path.join(profile, 'update-check.json'), 'utf8'))?.version !== 1;
    } catch {
      fresh = true;
    }
    updateCheck = new UpdateCheck({
      profile,
      current: require('./package.json').version, // (not app.getVersion(): a copy started through another script reports Electron's own)
      homepage: require('./package.json').homepage,
      appName: 'Digital',
      artifactPrefix: 'SlotForgeDigital',
      userAgent: 'SlotForge-Digital',
      fetch: (url: unknown, init: unknown) => require('electron').net.fetch(url, init),
      // a development copy, an automated run and SF_NO_UPDATE_CHECK only check when asked
      automatic: app.isPackaged && !automated && !process.env.SF_NO_UPDATE_CHECK && !process.env.SLOTFORGE_NO_UPDATE_CHECK,
      edition: {
        platform: process.platform,
        arch: process.arch,
        portable: !!process.env.PORTABLE_EXECUTABLE_FILE,
        appImage: !!process.env.APPIMAGE
      },
      downloads: app.getPath('downloads'),
      onChange: () => {
        if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('update:changed');
      }
    }) as UpdateCheck;
    if (fresh && lifecycle.settings().updateCheck === false) {
      try {
        updateCheck.setEnabled(false);
      } catch {
        /* the switch stays as the new check has it: Settings shows it */
      }
    }
    updateTimer = setTimeout(() => {
      if (!startupClosing) void updateCheck!.startupCheck();
    }, 5 * 1000);
    updateTimer.unref?.();
    ipcMain.handle('update:action', async (e: Electron.IpcMainInvokeEvent, action: unknown, payload: any) => {
      // any: untrusted IPC payload
      // only the app's own page in the main window may ask
      if (!mainWin || mainWin.isDestroyed() || e.sender !== mainWin.webContents || e.senderFrame !== e.sender.mainFrame)
        return { error: 'Unknown page.' };
      try {
        if (action === 'status') return { ok: true, value: updateCheck!.status() };
        if (action === 'check') return { ok: true, value: await updateCheck!.check() };
        if (action === 'enable') return { ok: true, value: updateCheck!.setEnabled(payload?.enabled) };
        if (action === 'skip') return { ok: true, value: updateCheck!.skip(payload?.version) };
        if (action === 'download') {
          // not awaited: the progress and the result reach the window through update:changed. A refusal before the download starts (no file,
          // no Downloads folder, no repository) is answered here, so the window says why nothing happened.
          const run = updateCheck!.startDownload();
          run.catch(() => {});
          if (updateCheck!.status().download.state !== 'downloading') await run;
          return { ok: true, value: updateCheck!.status() };
        }
        if (action === 'cancel') return { ok: true, value: updateCheck!.cancelDownload() };
        if (action === 'show') {
          require('electron').shell.showItemInFolder(updateCheck!.downloadedFile());
          return { ok: true, value: { shown: true } };
        }
        if (action === 'open') {
          await require('electron').shell.openExternal(updateCheck!.releaseUrl());
          return { ok: true, value: { opened: true } };
        }
        throw Error('Unknown update action.');
      } catch (error: unknown) {
        return { error: (error as Error).message, code: (error as NodeJS.ErrnoException).code };
      }
    });
    // Save diagnostics: one text file for a bug report (diagnostics.js leaves out passwords, names, pictures and the user's folder name)
    ipcMain.handle('diagnostics:save', async (e: Electron.IpcMainInvokeEvent) => {
      const when = new Date(),
        p2 = (n: number) => String(n).padStart(2, '0');
      const name = `SlotForge-Digital-diagnostics-${when.getFullYear()}${p2(when.getMonth() + 1)}${p2(when.getDate())}-${p2(when.getHours())}${p2(when.getMinutes())}.txt`;
      const choice = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender) || mainWin, {
        defaultPath: path.join(app.getPath('documents'), name),
        filters: [{ name: 'Text', extensions: ['txt'] }]
      });
      if (choice.canceled || !choice.filePath) return { saved: false };
      const safe = async (f: () => unknown) => {
        try {
          return await f();
        } catch (error: unknown) {
          return { error: String((error as Error | null | undefined)?.message || error) };
        }
      };
      const net = safe(() => {
        const s = netStatus();
        return { on: s.on, port: s.port, error: s.error, passwordSet: s.passwordSet, addresses: s.urls.length };
      });
      const info = {
        when,
        app: {
          version: require('./package.json').version,
          packaged: app.isPackaged,
          profile: app.getPath('userData'),
          locale: app.getLocale()
        },
        versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
        system: {
          platform: process.platform,
          release: os.release(),
          arch: process.arch,
          cpus: os.cpus().length,
          memoryGB: Math.round(os.totalmem() / 1073741824)
        },
        storage: await safe(async () => ({
          backend: sqliteRuntime ? 'sqlite' : 'json',
          file: sqliteRuntime?.file || db!.file,
          usage: sqliteRuntime
            ? await (lifecycle.diagnostics() as Promise<{ database: unknown }>).then((v: { database: unknown }) => v.database)
            : null
        })),
        timing: await safe(() => {
          const s = lifecycle.settings();
          return { inUse: s.timingHw || 'trackmate (default)', dsModel: s.dsType || '', arduinoVirtual: !!s.abVirtual };
        }),
        network: await net,
        library: await safe(async () =>
          sharedLibrary ? { ...(await sharedLibrary.status()), deliveryError: sharedLibrary.deliveryError || '' } : { available: false }
        ),
        plugins: await safe(async () => (pluginHost?.list ? await pluginHost.list() : 'not available')),
        update: await safe(() => updateCheck!.status()), // (null only when the check failed to start: safe() reports that)
        settings: lifecycle.settings(),
        errors: errorLog.lines()
      };
      const text = require('./diagnostics').report(info, os.homedir());
      Database.writeAtomic(choice.filePath, text);
      return { saved: true, path: choice.filePath };
    });
  }
}

// (2.4.0) "Copying your race history into the car library: 340 of 2,500 races"
function libraryProgressText(p: any) {
  // any: progress of the shared library client (its fields are checked here)
  if (!p || typeof p !== 'object' || !Number.isFinite(p.done)) return '';
  const n = (x: number) => Math.round(x).toLocaleString('en-GB'),
    of = Number.isFinite(p.total) && p.total > 0 ? ' of ' + n(p.total) : '';
  if (p.phase === 'cars') return `Copying your cars into the car library: ${n(p.done)}${of}`;
  if (p.phase === 'sessions') return `Copying your race history into the car library: ${n(p.done)}${of} races`;
  if (p.phase === 'laps') return 'Checking for laps without a race…';
  if (p.phase === 'service') return `Setting the service counters of your cars: ${n(p.done)}${of}`;
  return '';
}
const startupTask = app.whenReady().then(async () => {
  if (!gotLock) return;
  try {
    startupFeedback = require('./startup-feedback').create({ BrowserWindow, quit: () => app.quit() }) as ReturnType<
      typeof createStartupFeedback
    >;
    await startupFeedback.ready;
    if (startupClosing) return;
    loadCore();
    try {
      if (profileError) throw profileError;
      const profile = app.getPath('userData');
      // (Digital starts with its own data folder; it never copies an older app's folder. Timing data comes in through Import.)
      const selection = sqliteTestProfile
        ? null
        : await require('./storage-rollout').startup(profile, {
            ask: (options: Electron.MessageBoxOptions) => dialog.showMessageBox(options)
          });
      if (sqliteTestProfile || selection) {
        sqliteRuntime = (await require('./sqlite-runtime').open(sqliteTestProfile || selection.directory, {
          profileRoot: profile
        })) as SqliteRuntime;
        ({ records, bulk: bulkStorage, lifecycle, resources: resourceStore } = sqliteRuntime);
      } else db = new Database(path.join(profile, 'slotforge-timing.json'));
    } catch (x: unknown) {
      // (a database that cannot be read or kept is not started with an empty one: the next save would destroy it)
      const activation = require('./storage-activation');
      if (!testProfileArgs.length && activation.canCancel(app.getPath('userData'))) {
        const answer = await dialog.showMessageBox({
          type: 'error',
          title: 'Storage conversion could not finish',
          message: String((x as Error | null | undefined)?.message || x),
          detail:
            'Your previously selected database and recovery copies are retained. Close to retry on the next launch, or cancel the pending conversion/restore and reopen the previous database.',
          buttons: ['Close', 'Cancel pending change and reopen'],
          defaultId: 0,
          cancelId: 0
        });
        if (answer.response === 1) {
          activation.cancel(app.getPath('userData'));
          app.relaunch();
        }
        app.exit(1);
        return;
      }
      dialog.showErrorBox('SlotForge Digital cannot open its data', String((x && (x as Error).message) || x));
      app.exit(1);
      return;
    }
    if (startupClosing) return;
    await openStorageAndPaddock();
    registerLibraryHandlers();
    registerPluginHandlers();
    registerDatabaseHandlers();
    registerResourceAndSessionHandlers();
    registerExportHandlers();
    registerBackupHandlers();
    registerCardHandler();
    registerCustomAndPerfHandlers();
    registerParallelHandlers();
    registerResumeAndLiveHandlers();
    registerSettingsAndNetHandlers();
    startUpdateCheck();
    await applyNet();
    if (startupClosing) return;
    // QA profiles never discover or launch a user's real library. Joint tests opt in with an isolated LOCALAPPDATA.
    if (!sharedLibrary && (!process.env.SF_UI_QA_RUN_ID || process.env.SF_UI_QA_LOCAL_LIBRARY === '1')) await paddock.startSharedLibrary();
    await createWindow();
    app.on('activate', () => {
      if (!startupClosing && BrowserWindow.getAllWindows().length === 0)
        createWindow().catch(async error => {
          await openingFailed(error);
          app.quit();
        });
    });
  } catch (error) {
    await openingFailed(error);
  } finally {
    if (startupClosing) {
      startupFeedback?.dispose();
      startupFeedback = null;
      app.quit();
    }
  }
});

app.on('window-all-closed', () => app.quit());
const shutdown = new Shutdown({
  gate: appWork,
  quiesce() {
    paddock?.quiesce();
    net.server?.quiesce();
  },
  async drain() {
    await startupTask; // Preparation may still be constructing the storage worker.
    paddock?.quiesce();
    net.server?.quiesce();
    await pluginSafety;
    await appWork.idle();
    backupRunner?.stop();
    await backupRunner?.idle(); // (2.4.0 review) a backup that is being made finishes before the storage closes
    await netChain;
    await net.server?.close();
    parallel?.shutdown();
    await paddock?.idle();
    paddock?.stop();
    await sharedLibrary?.close();
    await pluginHost?.shutdown();
    await resourceStore?.idle();
    const storage = lifecycle || sqliteRuntime?.lifecycle;
    if (storage) await storage.shutdown();
    else await db?.writesIdle();
    startupFeedback?.dispose();
    startupFeedback = null;
  }
});
let quitWaiting = false,
  pluginSafety = Promise.resolve();
let backupRunner: { stop(): void; idle(): Promise<unknown> } | null = null; // (2.4.0 review) the automatic backups: closing and a shared-library restore wait for a backup that is being made
app.on('before-quit', (e: Electron.Event) => {
  if (shutdown.ready || !gotLock) return;
  e.preventDefault();
  startupClosing = true;
  if (updateTimer) clearTimeout(updateTimer);
  updateCheck?.stop(); // (a check or a download in progress is abandoned)
  appWork.stop();
  // Hardware safety is immediate, independent of potentially slow storage.
  parallel?.shutdown();
  if (quitWaiting) return;
  quitWaiting = true;
  pluginSafety = Promise.resolve().then(() => pluginHost?.timing?.reset());
  pluginSafety.catch(() => {}); // Report any failure through the shutdown coordinator.
  shutdown.run().then(
    () => {
      quitWaiting = false;
      app.quit();
    },
    (error: Error | null | undefined) => {
      quitWaiting = false;
      dialog.showErrorBox(
        'SlotForge Digital could not finish closing',
        String(error?.message || error) + '\nPending work was not forcibly stopped. Close the window again to retry.'
      );
      if (mainWin && !mainWin.isDestroyed()) mainWin.show();
    }
  );
});
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
