// The only bridge between the app window and the database.
// It carries the database, the live race, the serial port permission list and the import, export and backup files.
const { contextBridge, ipcRenderer, webFrame } = require('electron');
const thumbnailListeners = new Set();
ipcRenderer.on('library:thumbnail-job', (_e, job) => thumbnailListeners.forEach(fn => fn(job)));
const listeners = {
  static: new Set(),
  push: new Set(),
  command: new Set(),
  resync: new Set(),
  closed: new Set(),
  home: new Set(),
  settings: new Set()
};
ipcRenderer.on('live:command', (_e, c) => listeners.command.forEach(f => f(c)));
ipcRenderer.on('live:static', (_e, s) => listeners.static.forEach(f => f(s)));
ipcRenderer.on('live:push', (_e, d) => listeners.push.forEach(f => f(d)));
ipcRenderer.on('live:resync', () => listeners.resync.forEach(f => f()));
ipcRenderer.on('live:closed', () => listeners.closed.forEach(f => f()));
ipcRenderer.on('home:changed', () => listeners.home.forEach(f => f()));
ipcRenderer.on('settings:changed', () => listeners.settings.forEach(f => f()));
// (while the app closes, the main process answers with a marker rather than an error, so its log stays readable; the caller still gets the error)
// (audit 2026-11) counts the writes of this window (before and after each): a page that read the results keeps them until this changes
const WRITES =
  /^(db:editor-save|db:merge-drivers|session:save|transfer:apply|backup:restore|backup:native-restore|library:restore|library:results-remove|backups:pick|library:save|paddock:shared-save|packs:(?:install|remove|enable|rollback|recover)|paddock:(?:link|transfer-accept|keep|shared-resolve|shared-retry|refresh|prepare|collection-migration|connect|disconnect|retry)|library:(?:resolve|retry|results-retry|service)|storage:activate|session:remove|custom:(?:add|remove|group))$/;
let writeEpoch = 0;
/** @param {string} channel @param {...any} args (the types of this file: checkJs, docs/typescript-plan.md phase 6) */
const call = async (channel, ...args) => {
  const writes = WRITES.test(channel);
  if (writes) writeEpoch++;
  let value;
  try {
    value = await ipcRenderer.invoke(channel, ...args);
  } finally {
    if (writes) writeEpoch++;
  }
  if (value && value.__sfAppClosing === true)
    throw Object.assign(Error('Grid is closing. Reopen it before trying again.'), { code: 'APP_CLOSING' });
  return value;
};
/** @param {string} channel @param {...any} args */
const catalogueCall = async (channel, ...args) => {
  const value = await call(channel, ...args);
  if (value?.catalogueStale)
    throw Object.assign(Error('The catalogue changed. Refresh the list before continuing.'), { code: 'CATALOGUE_CHANGED' });
  return value;
};

// Sandboxed preload: Web Crypto and browser storage only. Persist identifiers,
// never save payloads or media. An entry is removed only after an acknowledgement.
const editorFlights = new Map(),
  editorPrefix = 'slotforge-editor-save-v1:',
  editorSending = new Set(); // (editorSending: keys whose save has been sent and not answered yet)
/** @param {any} value @returns {string} */
const editorCanonical = value =>
  Array.isArray(value)
    ? '[' + value.map(editorCanonical).join(',') + ']'
    : value && typeof value === 'object'
      ? '{' +
        Object.keys(value)
          .sort()
          .map(k => JSON.stringify(k) + ':' + editorCanonical(value[k]))
          .join(',') +
        '}'
      : JSON.stringify(value);
/** @param {any} operation @param {string} channel @param {...any} values */
async function editorSave(operation, channel, ...values) {
  const args = JSON.parse(JSON.stringify(values)); // Freeze the intent before any awaits.
  const flight = editorCanonical({ operation, args });
  if (editorFlights.has(flight)) return editorFlights.get(flight);
  // Deferring the body lets the in-flight map be set before any write begins.
  writeEpoch++; // (follow-up audit 2026-11: every add, update and remove is a write, in JSON storage too, so a page that keeps what it read reads again)
  const job = Promise.resolve()
    .then(async () => {
      const scope = await call('db:editor-scope');
      if (!scope) return call(channel, ...(channel === 'session:remove' ? [args[1]] : args)); // Existing JSON storage is unchanged.
      const bytes = new TextEncoder().encode(editorCanonical({ scope, operation, args }));
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join(
        ''
      );
      const key = editorPrefix + digest;
      // (audit 2.2.5) What the save is about (the operation and the record), so that a later save of the same record that was confirmed can let go of an
      // unconfirmed one: repeating that older edit afterwards is then a new edit, not a retry that the database answers with the old receipt.
      const target = typeof args[0] === 'string' && typeof args[1] === 'string' ? editorCanonical({ ref: args.slice(0, 2) }) : null; // (only a save of one known record: an add or a whole-collection change keeps its retry)
      let id;
      try {
        const kept = localStorage.getItem(key);
        if (kept) {
          let v = kept;
          if (kept.startsWith('{')) {
            try {
              v = JSON.parse(kept).id;
            } catch {
              v = '';
            }
          }
          id = v;
        }
        if (id && !/^[0-9a-f-]{36}$/.test(id)) throw Error('Invalid pending save identity.');
        if (!id) {
          let count = 0;
          for (let n = 0; n < localStorage.length; n++) if (localStorage.key(n)?.startsWith(editorPrefix)) count++;
          if (count >= 128) throw Error('Too many unconfirmed saves.');
          id = crypto.randomUUID();
          localStorage.setItem(key, JSON.stringify({ id, target }));
        }
      } catch (/** @type {any} */ error) {
        throw Error('Cannot safely remember this save. ' + error.message + ' No save was sent.');
      }
      let reply;
      editorSending.add(key);
      try {
        reply = await call('db:editor-save', { id, scope, operation, args });
      } catch (/** @type {any} */ error) {
        throw Error('The save could not be confirmed. Retry the same save to check it safely. ' + error.message);
      } finally {
        editorSending.delete(key);
      }
      if (!reply || typeof reply.ok !== 'boolean') throw Error('Save acknowledgement was lost. Retry the same save to check it safely.');
      if (!reply.ok && reply.retain) throw Object.assign(Error(reply.error), { code: reply.code });
      // Never silently treat a later identical action as a retry after cleanup
      // fails. Explain the known outcome and retain the safe identity.
      try {
        localStorage.removeItem(key);
        if (reply.ok && target) {
          const keys = [];
          for (let n = 0; n < localStorage.length; n++) {
            const k = localStorage.key(n);
            if (k?.startsWith(editorPrefix) && k !== key && !editorSending.has(k)) keys.push(k);
          }
          for (const k of keys) {
            let t = null;
            try {
              t = JSON.parse(/** @type {string} */ (localStorage.getItem(k))).target;
            } catch {}
            if (t === target) localStorage.removeItem(k);
          }
        }
      } catch {
        throw Error(
          reply.ok
            ? 'The save succeeded, but its retry tracking could not be cleared. Retry the same save to clear it safely.'
            : 'The save was rejected and its retry tracking could not be cleared. ' + reply.error
        );
      }
      if (!reply.ok) throw Error(reply.error || 'The save was rejected.');
      return reply.value;
    })
    .finally(() => {
      editorFlights.delete(flight);
      writeEpoch++; // (and after it, so a read made while it was on its way is not kept either)
    });
  editorFlights.set(flight, job);
  return job;
}

contextBridge.exposeInMainWorld(
  'api',
  /** @type {Record<string, (...args: any[]) => any>} */ ({
    startupReady: () => ipcRenderer.send('startup:ready'),
    onThumbnailJob: fn => {
      thumbnailListeners.add(fn);
    },
    thumbnailReady: () => ipcRenderer.send('library:thumbnail-ready'),
    thumbnailResult: (id, data) => ipcRenderer.send('library:thumbnail-result', id, data),
    paddockStatus: () => call('paddock:status'),
    paddockKeep: action => call('paddock:keep', action),
    libraryStatus: () => call('library:status'),
    libraryCar: id => call('library:car', id),
    librarySave: input => call('library:save', input),
    libraryService: input => call('library:service', input),
    librarySaves: () => call('library:saves'),
    libraryOriginalHistory: options => call('library:original-history', options),
    libraryRestore: backupId => call('library:restore', backupId),
    libraryRetry: id => call('library:retry', id),
    libraryResults: () => call('library:results'),
    libraryResultsRetry: () => call('library:results-retry'),
    libraryResultsRemove: id => call('library:results-remove', id),
    libraryResolve: id => call('library:resolve', id),
    paddockCollectionMigration: options => call('paddock:collection-migration', options),
    paddockHistoricalReview: options => call('paddock:historical-review', options),
    paddockHistory: options => call('paddock:history', options),
    paddockDiscover: () => call('paddock:discover'),
    paddockSharedCar: id => call('paddock:shared-car', id),
    paddockSharedSave: input => call('paddock:shared-save', input),
    paddockSharedSaves: () => call('paddock:shared-saves'),
    paddockSharedResolve: id => call('paddock:shared-resolve', id),
    paddockSharedRetry: id => call('paddock:shared-retry', id),
    paddockLocalStart: () => call('paddock:local-start'),
    paddockLocalDiscover: () => call('paddock:local-discover'),
    paddockTransfers: () => call('paddock:transfers'),
    paddockTransferCreate: items => call('paddock:transfer-create', items),
    paddockTransferRefresh: id => call('paddock:transfer-refresh', id),
    paddockTransferCancel: id => call('paddock:transfer-cancel', id),
    paddockTransferPreview: id => call('paddock:transfer-preview', id),
    paddockTransferOrigin: id => call('paddock:transfer-origin', id),
    paddockTransferAccept: (id, expected) => call('paddock:transfer-accept', id, expected),
    paddockConnect: value => call('paddock:connect', value),
    paddockDisconnect: forget => call('paddock:disconnect', forget),
    paddockBrowse: () => call('paddock:browse'),
    paddockCatalogue: (force = false) => call('paddock:catalogue', force),
    paddockPicture: (id, key) => call('paddock:picture', id, key),
    paddockLocalCars: () => call('paddock:locals'),
    paddockLink: (id, localId) => call('paddock:link', id, localId),
    paddockRefresh: () => call('paddock:refresh'),
    paddockPrepare: ids => call('paddock:prepare', ids),
    paddockRetry: () => call('paddock:retry'),
    paddockCheckReceipt: id => call('paddock:receipt', id),
    pluginDisplayCatalog: () => call('plugins:displayCatalog'),
    pluginRuleCatalog: () => call('plugins:ruleCatalog'),
    pluginRulePrepare: (id, saved) => call('plugins:rulePrepare', id, saved),
    pluginDisplayRender: (snapshot, requests) => call('plugins:displayRender', snapshot, requests),
    pluginDisplayTool: request => call('plugins:displayTool', request),
    pluginsList: () => call('plugins:list'),
    pluginsOpen: () => call('plugins:open'),
    pluginsCancel: () => call('plugins:cancel'),
    pluginsInstall: () => call('plugins:install'),
    pluginsStart: (id, digest, trust) => call('plugins:start', id, digest, trust),
    pluginsStop: id => call('plugins:stop', id),
    pluginsSettings: (id, values) => call('plugins:settings', id, values),
    pluginsCommand: (id, command) => call('plugins:command', id, command),
    pluginsRollback: id => call('plugins:rollback', id),
    pluginsRemove: (id, deleteData = false) => call('plugins:remove', id, deleteData),
    pluginsDisableAll: () => call('plugins:disableAll'),
    pluginsRestartSafe: () => call('plugins:restartSafe'),
    packsList: () => call('packs:list'),
    packsOpen: () => call('packs:open'),
    packsCancel: () => call('packs:cancel'),
    packsInstall: () => call('packs:install'),
    packsEnable: (id, on) => call('packs:enable', id, on),
    packsRemove: id => call('packs:remove', id),
    packsRollback: id => call('packs:rollback', id),
    packsDisableAll: () => call('packs:disableAll'),
    packsRecover: () => call('packs:recover'),
    packsCopy: id => call('packs:copy', id),
    packsTheme: (id, theme) => call('packs:theme', id, theme),
    packsExport: id => call('packs:export', id),
    packsCreate: (picks, manifest, themes) => call('packs:create', picks, manifest, themes),
    schema: () => call('schema'),
    dbPath: () => call('db:path'),
    voicePack: id => call('voices:pack', id), // the recordings of a recorded voice (renderer/voices)
    voiceReport: () => call('voices:report'), // the voice lists of Windows, as text lines (Audio Settings > Voice report)
    list: entity => call('db:list', entity),
    getRecord: (entity, id) => call('db:get', entity, id),
    homeStatistics: options => catalogueCall('db:home-statistics', options),
    homeSessions: options => catalogueCall('db:home-sessions', options),
    raceSeason: options => catalogueCall('db:race-season', options),
    raceCharts: ids => catalogueCall('db:race-charts', ids),
    raceInputs: options => catalogueCall('db:race-inputs', options),
    editorRead: (kind, entity, value) => catalogueCall('db:editor-read', kind, entity, value),
    referencePage: (entity, options) => catalogueCall('db:reference-page', entity, options),
    referenceDetails: (entity, ids, revision) => catalogueCall('db:reference-details', entity, ids, revision),
    historyPage: (pool, options) => catalogueCall('db:history-page', pool, options),
    historySession: (pool, id, options) => catalogueCall('db:history-session', pool, id, options),
    carStatistics: id => call('db:car-statistics', id),
    driverProgress: id => call('db:driver-progress', id),
    catalogue: (entity, options) => catalogueCall('db:catalogue', entity, options),
    cataloguePicture: (entity, id, revision) => catalogueCall('db:catalogue-picture', entity, id, revision),
    add: (entity, item) => editorSave('add', 'db:add', entity, item),
    update: (entity, id, patch) => editorSave('update', 'db:update', entity, id, patch),
    remove: (entity, id) => editorSave('remove', 'db:remove', entity, id),
    mergeDrivers: (from, into) => call('db:merge-drivers', from, into),
    linkedLaps: (entity, id) => call('db:linked', entity, id),
    saveSession: (session, laps) => call('session:save', session, laps),
    removeSession: id => editorSave('remove', 'session:remove', 'sessions', id),
    exportDeps: picks => call('transfer:deps', picks),
    transferChoices: () => call('transfer:choices'),
    nativeBackup: () => call('backup:native-save'),
    nativeRestore: () => call('backup:native-restore'),
    exportData: (picks, extras, fileName) => call('transfer:export', picks, extras, fileName),
    importOpen: () => call('transfer:open'),
    importApply: choices => call('transfer:apply', choices),
    importCancel: () => call('transfer:cancel'),
    storageStatus: () => call('storage:status'),
    activateSqlite: () => call('storage:activate'),
    backupSave: () => call('backup:save'),
    backupOpen: () => call('backup:open'),
    backupRestore: () => call('backup:restore'),
    backupCancel: () => call('backup:cancel'),
    autoBackupStatus: () => call('autobackup:status'),
    autoBackupNow: () => call('autobackup:now'),
    backupList: () => call('backups:list'),
    backupSummary: id => call('backups:summary', id),
    backupMake: o => call('backups:make', o),
    backupShow: id => call('backups:show', id),
    backupPick: id => call('backups:pick', id),
    autoBackupFolder: () => call('autobackup:folder'),
    autoBackupOpen: () => call('autobackup:open'),
    onAutoBackup: f => {
      ipcRenderer.removeAllListeners('autobackup:status');
      ipcRenderer.on('autobackup:status', (_e, st) => f(st));
    },
    exportPdf: (html, name) => call('pdf:export', html, name),
    exportPng: (html, name) => call('png:export', html, name),
    shareSave: (text, name, kind) => call('share:save', text, name, kind),
    customFields: entity => call('custom:list', entity),
    addCustomField: (entity, field) => editorSave('addCustomField', 'custom:add', entity, field),
    removeCustomField: (entity, id) => editorSave('removeCustomField', 'custom:remove', entity, id),
    setCustomFieldGroup: (entity, id, group) => editorSave('setCustomFieldGroup', 'custom:group', entity, id, group),
    setZoom: factor => {
      const k = Number(factor);
      if (k >= 0.5 && k <= 3) webFrame.setZoomFactor(k);
    }, // the size of the interface of this window (App Settings > General > Display)
    getSettings: () => call('settings:get'),
    setSettings: patch => call('settings:set', patch),
    // a race that is running is kept in a file, so that a crash or a power cut does not lose it (1.9.0)
    perfStats: () => call('perf:stats'), // how the computer and the app are doing (App Settings > General > Performance)
    resourceBegin: (id, context) => call('resources:begin', id, context),
    resourceLedger: () => call('resources:ledger'),
    getResume: () => call('resume:get'),
    saveResume: snap => call('resume:save', snap),
    clearResume: () => call('resume:clear'),
    // (2.4.0) the update check of every SlotForge app (update-ui.js: App Settings › General › Updates and the update window); resolves to
    // { ok, value } or { error }. One listener at a time: Settings is drawn again and again, and each time starts the update interface anew.
    updateCheck: (action, payload) => call('update:action', String(action), payload),
    onUpdateChange: callback => {
      ipcRenderer.removeAllListeners('update:changed');
      ipcRenderer.on('update:changed', () => callback());
    },
    diagnosticsSave: () => call('diagnostics:save'), // one text file for a bug report (App Settings > General)
    // the running race, shared with the Live Race window
    liveStatic: s => ipcRenderer.send('live:static', s),
    livePush: d => ipcRenderer.send('live:push', d),
    liveCommand: c => ipcRenderer.send('live:command', c),
    onCommand: f => {
      listeners.command.add(f);
      return () => listeners.command.delete(f);
    },
    liveGet: () => call('live:get'),
    raceAwake: on => call('race:awake', !!on), // (2.5.2: no sleep while a race is on)
    rescueResults: (session, laps, name) => call('results:rescue', session, laps, name), // (2.5.2: the results to a file when saving failed)
    writeEpoch: () => writeEpoch,
    liveClosed: () => ipcRenderer.send('live:closed'), // (2.5.0: the race computer left its race)
    homeChanged: () => ipcRenderer.send('home:changed'), // (2.5.0: Home was drawn again; the second screen follows)
    onLiveClosed: f => {
      listeners.closed.add(f);
      return () => listeners.closed.delete(f);
    },
    onSettingsChanged: f => {
      listeners.settings.add(f);
      return () => listeners.settings.delete(f);
    },
    onHomeChanged: f => {
      listeners.home.add(f);
      return () => listeners.home.delete(f);
    },
    liveFullscreen: on => call('live:fullscreen', on),
    windowFullscreen: on => call('win:fullscreen', on),
    liveOpen: () => call('live:open'),
    netStatus: () => call('net:status'),
    netPair: () => call('net:pair'),
    // choosing a USB device (the main process lists them, this window shows the list)
    onHwChoose: f => {
      ipcRenderer.removeAllListeners('hw:choose');
      ipcRenderer.on('hw:choose', (_e, kind, list) => f(kind, list));
    },
    hwChosen: id => ipcRenderer.send('hw:chosen', id),
    // (Carrera Connect) the next port request is picked by itself when one port of this USB chip matches (main.ts, serial-pick.ts)
    hwAutoPick: wish => ipcRenderer.send('hw:auto-pick', wish),
    // the window is about to close: f() names the editors with changes that are not saved (the main process asks before it quits)
    onUnsavedQuery: f => {
      ipcRenderer.removeAllListeners('app:unsaved-query');
      ipcRenderer.on('app:unsaved-query', (_e, token) => {
        let list = [];
        try {
          list = (f() || []).map(String);
        } catch {
          list = [];
        }
        ipcRenderer.send('app:unsaved-reply', token, list);
      });
    },
    onLiveStatic: f => {
      listeners.static.add(f);
      return () => listeners.static.delete(f);
    },
    onLive: f => {
      listeners.push.add(f);
      return () => listeners.push.delete(f);
    },
    onLiveResync: f => {
      listeners.resync.add(f);
      return () => listeners.resync.delete(f);
    } // the app asks the race window to send the whole state again
  })
);
