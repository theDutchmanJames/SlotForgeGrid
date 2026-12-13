import type { validate as validatePack } from './contentpacks.ts';
// A narrow, main-window-only bridge for inert content packs.
const fs = require('node:fs'),
  path = require('node:path');
const Packs = require('./contentpacks'),
  Database = require('./db'),
  schema = require('./schema');
function register({
  ipcMain,
  dialog,
  BrowserWindow,
  db,
  lifecycle,
  records,
  bulk,
  packFile,
  waitStorage,
  getMain,
  isRacing,
  appVersion,
  compatVersion
}: {
  ipcMain: import('electron').IpcMain;
  dialog: import('electron').Dialog;
  BrowserWindow: typeof import('electron').BrowserWindow;
  db: { file: string; fileIdle(): Promise<unknown>; setSettingsAsync(patch: SF.Settings): Promise<unknown> };
  lifecycle?: { updateSettings(patch: unknown): Promise<unknown> } | null;
  records?: { choices(entity: string): Promise<unknown> };
  bulk?: {
    importItems(file: unknown, options: { commandId: string }): Promise<unknown>;
    createPack(
      picks: unknown,
      manifest: unknown,
      themes: unknown,
      appVersion: string
    ): Promise<{ manifest: { id: string; version: string } }>;
  };
  packFile?: string;
  waitStorage?: () => Promise<unknown>;
  getMain: () => import('electron').BrowserWindow | null;
  isRacing: () => boolean;
  appVersion: string;
  /** the SlotForge version packs are checked against (minAppVersion); Grid 1.x reads the packs of SlotForge Timing 2.7. Without it, appVersion */
  compatVersion?: string;
}) {
  const level = compatVersion || appVersion;
  bulk ||= new (require('./bulk-storage').JsonBulkStorage)(db);
  records ||= new (require('./data-repository'))(db);
  packFile ||= db.file.replace(/\.json$/, '') + '.packs.json';
  waitStorage ||= () => db.fileIdle();
  const store = new Packs.Store(packFile, level);
  let pending: ReturnType<typeof validatePack> | null = null, // (the pack under review)
    busy = false;
  const owner = (e: import('electron').IpcMainInvokeEvent) => {
    const win = getMain();
    if (
      !win ||
      win.isDestroyed() ||
      e.sender !== win.webContents ||
      (e.senderFrame !== undefined && e.senderFrame !== win.webContents.mainFrame)
    )
      throw Error('Content packs are managed from the main app window.');
  };
  const idle = () => {
    if (isRacing()) throw Error('Finish the race and finalise its results before changing content packs.');
  };
  const handle = (
    name: string,
    fn: (e: import('electron').IpcMainInvokeEvent, ...args: any[]) => unknown, // any: untrusted IPC payload (each handler checks its own)
    mutation = false
  ) =>
    ipcMain.handle('packs:' + name, async (e: import('electron').IpcMainInvokeEvent, ...args: unknown[]) => {
      owner(e);
      if (mutation) {
        idle();
        if (busy) throw Error('Another pack operation is in progress.');
        busy = true;
      }
      try {
        return await fn(e, ...args);
      } finally {
        if (mutation) busy = false;
      }
    });
  handle('list', async () => {
    const choices = [];
    for (const entity of Packs.ENTITIES) choices.push([entity, { label: schema[entity].plural, items: await records!.choices(entity) }]);
    return { ...store.list(), appVersion, compatVersion: level, raceLocked: isRacing(), choices: Object.fromEntries(choices) };
  });
  handle(
    'open',
    async (e: import('electron').IpcMainInvokeEvent) => {
      pending = null;
      const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender)!, {
        properties: ['openFile'],
        filters: [{ name: 'SlotForge content pack', extensions: ['slotforge-pack'] }]
      });
      idle();
      if (r.canceled || !r.filePaths.length) return { canceled: true };
      const file = r.filePaths[0];
      if (fs.statSync(file).size > Packs.MAX_BYTES) throw Error('Pack exceeds 32 MB.');
      let raw;
      try {
        raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch {
        throw Error('This is not a readable JSON content pack.');
      }
      pending = Packs.validate(raw, level);
      const existing = store.state.packs.find((p: { pack: { manifest: { id: string } } }) => p.pack.manifest.id === pending!.manifest.id); // (just set)
      return {
        ...Packs.summary(pending),
        file: path.basename(file),
        previousVersion: existing?.pack.manifest.version || '',
        previousAuthor: existing?.pack.manifest.author || ''
      };
    },
    true
  );
  handle('cancel', () => {
    pending = null;
  });
  handle(
    'install',
    () => {
      if (!pending) throw Error('Choose and review a pack first.');
      const result = store.install(pending);
      pending = null;
      return result;
    },
    true
  );
  handle('enable', (_e: import('electron').IpcMainInvokeEvent, id: unknown, on: unknown) => store.enable(id, on), true);
  handle('remove', (_e: import('electron').IpcMainInvokeEvent, id: string) => store.remove(id), true);
  handle('rollback', (_e: import('electron').IpcMainInvokeEvent, id: unknown) => store.rollback(id), true);
  handle('disableAll', () => store.disableAll(), true);
  handle('recover', () => store.recover(), true);
  handle(
    'copy',
    async (_e: import('electron').IpcMainInvokeEvent, id: string) => {
      await waitStorage();
      idle();
      const p = store.available(id);
      if (!Object.values<unknown[]>(p.items).some(a => a.length)) throw Error('This pack contains themes only. Use Apply theme.');
      return bulk!.importItems(
        { format: require('./transfer').FORMAT, fileVersion: 1, items: p.items, customFields: {} },
        { commandId: require('node:crypto').randomUUID() }
      );
    },
    true
  );
  handle(
    'theme',
    async (_e: import('electron').IpcMainInvokeEvent, id: unknown, theme: unknown) => {
      const patch = store.theme(id, theme);
      idle();
      return lifecycle ? lifecycle.updateSettings(patch) : db.setSettingsAsync(patch);
    },
    true
  );
  async function save(e: import('electron').IpcMainInvokeEvent, pack: { manifest: { id: string; version: string } }) {
    const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender)!, {
      defaultPath: pack.manifest.id + '-' + pack.manifest.version + '.slotforge-pack',
      filters: [{ name: 'SlotForge content pack', extensions: ['slotforge-pack'] }]
    });
    idle();
    if (r.canceled || !r.filePath) return { saved: false };
    Database.writeAtomic(r.filePath, JSON.stringify(pack, null, 2));
    return { saved: true, file: path.basename(r.filePath) };
  }
  handle(
    'export',
    async (e: import('electron').IpcMainInvokeEvent, id: unknown) => save(e, Packs.validate(store.get(id).pack, level)),
    true
  );
  handle(
    'create',
    async (e: import('electron').IpcMainInvokeEvent, picks: unknown, manifest: unknown, themes: unknown) => {
      const pack = await bulk!.createPack(picks, manifest, themes, level);
      idle();
      return save(e, pack);
    },
    true
  );
  return store;
}
module.exports = { register };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
