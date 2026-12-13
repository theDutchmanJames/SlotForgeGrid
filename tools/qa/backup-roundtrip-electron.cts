'use strict';
// The backup round trip, the Electron side (started by tools/qa/backup-roundtrip.cts; offscreen.cjs in NODE_OPTIONS). SF_BACKUP_QA (JSON):
// { phase, dir, appData, backup, fixtures }. Every phase writes <dir>/<phase>.json; dialogs are answered from a queue, app.relaunch is noted.
//   make:    a fresh profile gets a track, drivers, a car, settings and two races with laps; Back up writes a complete backup (a folder); the
//            Timing fixtures must be refused; then what the app holds is written down (dump-make.json)
//   restore: another fresh profile restores the backup the way the page does (Import and Export > Restore the shared library); the app asks to restart
//   after:   that profile after the restart: what it holds (dump-after.json), and the files the restore left in the profile
const { app, dialog } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path');
const C: { phase: 'make' | 'restore' | 'after'; dir: string; appData: string; backup: string; fixtures: string } = JSON.parse(
  process.env.SF_BACKUP_QA || '{}'
);
if (!C.dir) throw Error('Run this check through tools/qa/backup-roundtrip.cts.');
app.setPath('appData', C.appData);
app.setPath('documents', path.join(C.appData, 'Documents'));
app.disableHardwareAcceleration();
const result: Record<string, unknown> = { phase: C.phase, messageBoxes: [], errorBoxes: [], relaunch: false };
const save = () => fs.writeFileSync(path.join(C.dir, C.phase + '.json'), JSON.stringify(result, null, 1));
const q = { save: [] as string[], open: [] as string[], box: [] as number[] };
dialog.showSaveDialog = async () => (q.save.length ? { canceled: false, filePath: q.save.shift() } : { canceled: true, filePath: '' });
dialog.showOpenDialog = async () => (q.open.length ? { canceled: false, filePaths: [q.open.shift()!] } : { canceled: true, filePaths: [] });
dialog.showMessageBox = async (...a: unknown[]) => {
  const o = a.find(x => x && typeof x === 'object' && 'message' in (x as object)) as { title?: string; message?: string } | undefined;
  const response = q.box.length ? q.box.shift()! : 0;
  (result.messageBoxes as unknown[]).push({ title: o?.title, message: o?.message, response });
  return { response, checkboxChecked: false };
};
dialog.showMessageBoxSync = () => 0;
dialog.showErrorBox = (title: string, message: string) => {
  (result.errorBoxes as unknown[]).push({ title, message });
  console.error('[backup-qa] error box', title, message);
};
app.relaunch = () => {
  result.relaunch = true;
  save();
};
setTimeout(() => (console.error('[backup-qa] watchdog'), app.exit(3)), 10 * 60e3).unref();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
// what the app holds, read through the page's own api
const DUMP = `
  const out = { settings: await api.getSettings(), entities: {} };
  for (const e of Object.keys(state.schema)) { try { out.entities[e] = await api.list(e); } catch (x) { out.entities[e] = { error: x.message }; } }
  try { const h = await api.historyPage('racing', { limit: 500 }); out.history = Array.isArray(h && h.rows) ? h.rows.length : (h && h.total) ?? null; } catch (x) { out.history = { error: x.message }; }
  // (SlotForge Grid) each race as Results opens it (the device data of its results), and each car's deslots in the Garage
  try {
    const h = await api.historyPage('racing', {}), sessions = Array.isArray(out.entities.sessions) ? out.entities.sessions : [];
    out.device = [];
    for (const s of [...sessions].sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
      const d = await api.historySession('racing', s.id, { revision: h.revision, exportAll: true });
      out.device.push([s.id, d ? d.session.standings.map(r => [r.driverId, r.incidents || null, r.sectors || null, r.trigger || null, r.lanes || null]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))) : null]);
    }
    out.deslots = [];
    for (const c of Array.isArray(out.entities.slotcars) ? out.entities.slotcars : []) out.deslots.push([c.id, (await api.carStatistics(c.id))?.deslots ?? null]);
  } catch (x) { out.device = { error: x.message }; }
  return out;`;
function sizeOf(p: string): number {
  try {
    const st = fs.statSync(p);
    return st.isDirectory() ? fs.readdirSync(p).reduce((n: number, x: string) => n + sizeOf(path.join(p, x)), 0) : st.size;
  } catch {
    return 0;
  }
}
let started = false;
app.on('browser-window-created', (_e: Electron.Event, win: Electron.BrowserWindow) => {
  win.webContents.on('did-finish-load', async () => {
    if (started || !win.webContents.getURL().endsWith('index.html')) return;
    started = true;
    const run = <T = unknown,>(code: string): Promise<T> => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const attempt = async (code: string) => {
      try {
        return { ok: true, value: await run(code) };
      } catch (e) {
        return { ok: false, error: String((e as Error).message || e) };
      }
    };
    try {
      for (
        let i = 0;
        i < 600 && !(await run(`return typeof state !== 'undefined' && !!(state.schema && state.schema.slotcars);`).catch(() => false));
        i++
      )
        await wait(100);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      await wait(1500);
      if (C.phase === 'make') {
        result.seed = await run(`
          await api.setSettings({ setupGuide: 'skipped', qaBackupMarker: 'round-trip', units: 'metric' });
          const track = await api.add('tracks', { name: 'Backup QA Ring', lanes: 3, length: 14.2 });
          const lib = await api.libraryStatus(), made = await api.librarySave({ databaseId: lib.databaseId, recoveryId: lib.recoveryId, action: 'create', set: { name: 'QA Round Trip' } });
          if (made.state !== 'committed' || !made.receipt?.car?.id) throw Error('the library did not make the car: ' + JSON.stringify(made));
          const car = made.receipt.car;
          const drivers = [];
          for (const n of ['Ada', 'Bram', 'Cleo']) drivers.push(await api.add('drivers', { name: n + ' Backup', nickname: n }));
          const sessions = [];
          for (let s = 0; s < 2; s++) {
            const laps = [];
            const standings = drivers.map((d, i) => {
              const times = Array.from({ length: 10 + s * 5 }, (_, k) => 6000 + i * 150 + ((k * 37 + s * 11 + i * 7) % 400));
              times.forEach((t, k) => laps.push({ carId: car.id, driverId: d.id, driverName: d.name, lane: i + 1, lapNumber: k + 1, time: t, valid: true }));
              // (SlotForge Grid) what the timing device saw: the shared library keeps none of it, Grid's own copy of the race does
              const device = { incidents: { deslots: i + 1 }, sectors: { best: [2000 + i, 2100 + i, 2200 + i], theoretical: 6300 + 3 * i }, trigger: { mean: 70 + i, full: 40, lifts: 12, laps: times.length, n: 100 }, lanes: { up: i, down: 1, most: 1 } };
              return { carId: car.id, driverId: d.id, driverName: d.name, lane: i + 1, laps: times.length, total: times.reduce((a, b) => a + b, 0), best: Math.min(...times), ...device };
            }).sort((a, b) => b.laps - a.laps || a.total - b.total).map((r, i) => ({ ...r, pos: i + 1 }));
            sessions.push(await api.saveSession({ setupName: 'Backup QA race ' + (s + 1), sessionType: 'race', trackId: track.id, trackName: track.name, date: new Date(Date.UTC(2026, 11, 10 + s, 19)).toISOString(), standings }, laps));
          }
          return { track: track.id, car: car.id, drivers: drivers.map(d => d.id), sessions };`);
        await wait(8000); // (the races go to the library's history in the background)
        q.save.push(C.backup);
        result.backup = await attempt('return api.backupSave()');
        // Timing's backups are refused, with the words of a Timing backup
        const refused: Record<string, unknown> = {};
        for (const f of ['timing-json-backup.json', 'timing-old-json-backup.json']) {
          q.open.push(path.join(C.fixtures, f));
          refused[f] = await attempt('return api.backupOpen()');
        }
        q.open.push(path.join(C.fixtures, 'timing-shared.slotforge-backup'));
        q.box.push(0);
        refused['timing-shared.slotforge-backup'] = await attempt('return api.libraryRestore()');
        await run('return api.backupCancel()');
        result.refused = refused;
        fs.writeFileSync(path.join(C.dir, 'dump-make.json'), JSON.stringify(await run(DUMP)));
      } else if (C.phase === 'restore') {
        q.open.push(C.backup);
        q.box.push(1); // ('Restore shared library and restart')
        const reply = run('return api.libraryRestore()').catch(e => ({ error: String(e.message || e) }));
        for (let i = 0; i < 1200 && !result.relaunch; i++) await wait(50);
        result.reply = await Promise.race([reply, wait(3000).then(() => 'no reply (the app is quitting)')]);
        save();
        return; // (the app quits by itself after asking for the restart)
      } else {
        fs.writeFileSync(path.join(C.dir, 'dump-after.json'), JSON.stringify(await run(DUMP)));
        const profile = app.getPath('userData');
        result.leftovers = {
          sharedLibraryRestores: sizeOf(path.join(profile, 'shared-library-restores')),
          restoreInputs: fs.existsSync(path.join(profile, 'sqlite'))
            ? fs.readdirSync(path.join(profile, 'sqlite')).filter((n: string) => n.startsWith('restore-input-')).length
            : 0,
          backup: sizeOf(C.backup)
        };
      }
      result.errors = await run('return qaErrors');
      result.passed = true;
      save();
      app.quit();
    } catch (e) {
      result.failure = String((e as Error).stack || e);
      save();
      console.error('[backup-qa] FAILED', e);
      app.exit(1);
    }
  });
});
require('../../main');
