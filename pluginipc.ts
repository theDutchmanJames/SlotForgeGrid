import type { validate as validatePlugin } from './pluginpackage.ts';
const fs = require('node:fs'),
  path = require('node:path'),
  P = require('./pluginpackage');
const { Store } = require('./pluginstore'),
  { Runtime } = require('./pluginruntime');
function register({
  ipcMain,
  dialog,
  BrowserWindow,
  app,
  utilityProcess,
  getMain,
  isRacing,
  appVersion,
  compatVersion,
  root,
  launch
}: {
  ipcMain: import('electron').IpcMain;
  dialog: any; // any: Electron's dialog (showOpenDialog is given a window that may be null, which its typings do not allow)
  BrowserWindow: typeof import('electron').BrowserWindow;
  app: import('electron').App;
  utilityProcess: typeof import('electron').utilityProcess;
  getMain: () => import('electron').BrowserWindow | null | undefined;
  isRacing: () => boolean;
  appVersion: string;
  /** the SlotForge version plugins are checked against (minAppVersion); Grid 1.x runs the plugins of SlotForge Timing 2.7. Without it, appVersion */
  compatVersion?: string;
  root: string;
  launch?: (init: { dataDir: string; manifest: SF.PluginStoredManifest }) => unknown;
}) {
  const level = compatVersion || appVersion;
  const store = new Store(root, level);
  const runtime = new Runtime(
    store,
    launch ||
      ((init: { dataDir: string; manifest: SF.PluginStoredManifest }) =>
        utilityProcess.fork(path.join(__dirname, 'pluginworker.js'), [], {
          cwd: init.dataDir,
          stdio: 'pipe',
          serviceName: 'SlotForge plugin: ' + init.manifest.id
        })),
    { disabled: process.argv.includes('--disable-plugins'), canStart: () => !isRacing() }
  );
  const display = new (require('./plugindisplayhost').DisplayHost)(runtime);
  runtime.displays = display;
  const rules = new (require('./pluginrulehost').RuleHost)(runtime);
  let pending: Awaited<ReturnType<typeof validatePlugin>> | null = null, // (the plugin package under review)
    busy = false;
  const idle = () => {
    if (isRacing()) throw Error('Finish the race and finalise its results before changing or running plugins.');
    if (runtime.closing) throw Error('SlotForge is shutting down.');
  };
  const handle = (name: string, fn: (e: import('electron').IpcMainInvokeEvent, ...args: any[]) => unknown, mutation = false) =>
    // any: untrusted IPC payload (each handler checks its own)
    ipcMain.handle('plugins:' + name, async (e: import('electron').IpcMainInvokeEvent, ...args: unknown[]) => {
      const win = getMain();
      if (!win || win.isDestroyed() || e.sender !== win.webContents || e.senderFrame !== win.webContents.mainFrame)
        throw Error('Manage plugins in the main app window.');
      if (mutation) {
        idle();
        if (busy) throw Error('Another plugin operation is in progress.');
        busy = true;
      }
      try {
        return await fn(e, ...args);
      } finally {
        if (mutation) busy = false;
      }
    });
  handle('list', () => ({ ...runtime.list(), raceLocked: isRacing(), appVersion, compatVersion: level }));
  handle('displayCatalog', () => display.catalog());
  handle('ruleCatalog', () => rules.catalog());
  handle('rulePrepare', (_e: unknown, id: unknown, saved: unknown) => rules.prepare(id, saved), true);
  handle('displayRender', (_e: unknown, snapshot: unknown, requests: unknown) => display.render(snapshot, requests));
  handle('displayTool', (_e: unknown, request: unknown) => display.tool(request), true);
  handle(
    'open',
    async (e: import('electron').IpcMainInvokeEvent) => {
      pending = null;
      const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
        properties: ['openFile'],
        filters: [{ name: 'SlotForge code plugin', extensions: ['slotforge-plugin'] }]
      });
      idle();
      if (r.canceled || !r.filePaths.length) return { canceled: true };
      const file = r.filePaths[0];
      P.ok(fs.statSync(file).size <= P.MAX_BYTES, 'Plugin exceeds 32 MB.');
      const candidate = P.validate(JSON.parse(fs.readFileSync(file, 'utf8')), level),
        previousVersion =
          store.state.plugins.find((r: SF.PluginStoreRecord) => r.current.manifest.id === candidate.manifest.id)?.current.manifest
            .version || '';
      P.ok(!previousVersion || P.compare(candidate.manifest.version, previousVersion) > 0, 'Choose a newer version, or use Roll back.');
      pending = candidate;
      return { ...P.summary(pending), previousVersion };
    },
    true
  );
  handle('cancel', () => {
    pending = null;
  });
  handle(
    'install',
    async () => {
      P.ok(pending, 'Choose and review a plugin first.');
      const reviewed = pending!, // (checked just above)
        id = reviewed.manifest.id;
      if (store.state.plugins.some((r: SF.PluginStoreRecord) => r.current.manifest.id === id)) await runtime.stop(id);
      idle();
      const result = store.install(reviewed);
      pending = null;
      return result;
    },
    true
  );
  handle(
    'start',
    async (_e: unknown, id: string, digest: string, trust: boolean) => {
      P.ok(trust === true, 'Confirm that you trust this plugin to run with your operating-system access.');
      P.ok(store.get(id).current.digest === digest, 'Plugin changed. Review it again.');
      return runtime.start(id);
    },
    true
  );
  handle('stop', (_e: unknown, id: unknown) => runtime.stop(id), true);
  handle(
    'settings',
    (_e: unknown, id: unknown, values: unknown) => {
      P.ok(!runtime.workers.has(id), 'Stop the plugin before changing its settings.');
      store.saveSettings(id, values);
    },
    true
  );
  handle(
    'command',
    (_e: unknown, id: unknown, command: unknown) => {
      return runtime.command(id, command);
    },
    true
  );
  handle(
    'rollback',
    async (_e: unknown, id: unknown) => {
      await runtime.stop(id);
      idle();
      store.rollback(id);
    },
    true
  );
  handle(
    'remove',
    async (_e: unknown, id: string, deleteData: unknown) => {
      P.ok(typeof deleteData === 'boolean', 'Choose whether to remove saved plugin data.');
      await runtime.stop(id);
      idle();
      store.remove(id, deleteData);
    },
    true
  );
  handle('disableAll', () => runtime.disableAll(), true);
  handle(
    'restartSafe',
    () => {
      app.relaunch({ args: [...process.argv.slice(1).filter(a => a !== '--disable-plugins'), '--disable-plugins'] });
      app.quit();
    },
    true
  );

  runtime.boot().catch((e: unknown) => {
    runtime.error = 'Plugin startup failed: ' + (e as Error).message;
  });
  return runtime;
}
module.exports = { register };
export type { register }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3; the names are exported as types for the files that require them)
