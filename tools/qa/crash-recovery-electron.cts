'use strict';
// The crash and recovery check, the Electron side (started by tools/qa/crash-recovery.cts, which reads the files this one writes; offscreen.cjs in NODE_OPTIONS).
// A 16-car Endurance race on the virtual oXigen dongle, with fuel stops and driver swaps, its clock sped up K times.
//   phase 'race':    races until crashAtHour, then writes <dir>/crash-now: the launcher kills the whole app there (a crash);
//   phase 'recover': the same profile again: Home must offer the race, Resume must bring back exactly the last checkpoint, the race runs to
//                    its end and is saved; <dir>/result-recover.json says what was found.
// SF_CRASH_QA (JSON): { dir, phase, K, hours, cars, crashAtHour }. Everything stays in <dir>: the profile (appData), Documents and the shared library.
const { app, ipcMain, dialog } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path');
const S: { dir: string; phase: 'race' | 'recover'; K: number; hours: number; cars: number; crashAtHour: number } = JSON.parse(
  process.env.SF_CRASH_QA || '{}'
);
if (!S.dir) throw Error('Run this check through tools/qa/crash-recovery.cts.');
app.setPath('appData', path.join(S.dir, 'appData'));
app.setPath('documents', path.join(S.dir, 'Documents'));
app.disableHardwareAcceleration();
const log = (...a: unknown[]) => console.log('[crash-qa]', ...a);
const write = (name: string, o: unknown) => fs.writeFileSync(path.join(S.dir, name), JSON.stringify(o, null, 1));
dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false });
dialog.showMessageBoxSync = () => 0;
dialog.showErrorBox = (t: string, m: string) => log('error box', t, m);
setTimeout(() => (log('watchdog'), app.exit(3)), 40 * 60e3).unref();

// ---- what the recovery checkpoints cost on the main side (every one is written, as in a real race)
const cp = { n: 0, bytes: 0, lastBytes: 0, maxBytes: 0, ms: 0, maxMs: 0 };
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (ch: string, fn: (e: Electron.IpcMainInvokeEvent, ...a: unknown[]) => unknown) =>
  handle(
    ch,
    ch !== 'resume:save'
      ? fn
      : async (e: Electron.IpcMainInvokeEvent, snap: unknown) => {
          const t = Date.now(),
            r = await fn(e, snap),
            d = Date.now() - t,
            b = Buffer.byteLength(JSON.stringify(snap));
          Object.assign(cp, {
            n: cp.n + 1,
            bytes: cp.bytes + b,
            lastBytes: b,
            maxBytes: Math.max(cp.maxBytes, b),
            ms: cp.ms + d,
            maxMs: Math.max(cp.maxMs, d)
          });
          return r;
        }
  );

// a script in the page before any app script: a clock that can be sped up (performance.now runs K times as fast)
const PRELUDE = `(() => {
  const P = window.__crashQa = { K: 1, a: 0, ra: 0 };
  const orig = performance.now.bind(performance);
  performance.now = () => { const t = orig(); return P.K === 1 ? t : P.a + (t - P.ra) * P.K; };
  P.speed = K => { const t = performance.now(); P.a = t; P.ra = orig(); P.K = K; };
})();`;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
let done = false;
app.on('browser-window-created', async (_e: Electron.Event, win: Electron.BrowserWindow) => {
  const dbg = win.webContents.debugger;
  try {
    dbg.attach('1.3');
    await dbg.sendCommand('Page.enable');
    await dbg.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: PRELUDE });
  } catch (x) {
    log('debugger', (x as Error).message);
  }
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = <T = unknown,>(code: string): Promise<T> => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1600, 1000);
      await wait(1500);
      if (!(await run('return !!window.__crashQa;'))) await run(PRELUDE);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(String(e.message)));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason && (e.reason.stack||e.reason))));`
      );
      const N = S.cars;
      await run(`
        const specs = Array.from({ length: ${N} }, (_, i) => ({ id: i + 1, lapMs: OxigenSim.BASE[i % 8] + (i >> 3) * 120, noise: 250 }));
        window.qaSim = OxigenSim.createSim({ cars: specs });
        await oxOpen(qaSim.asPort(), 'Virtual check dongle', true);`);
      for (let t = 0; t < 40 && !(await run(`return Devices.get('oxigen').connected();`)); t++) await wait(250);
      await run(`await setTimingHw('oxigen');`);
      if (S.phase === 'race') {
        await run(`
          await api.setSettings({ setupGuide: 'skipped' }); state.settings = await api.getSettings();
          const N = ${N};
          const track = await api.add('tracks', { name: 'Check Speedway', lanes: 2, cars: N, length: 14, minLap: 2 });
          const ds = [];
          for (let i = 0; i < 2 * N; i++) ds.push(await api.add('drivers', { name: 'Driver ' + (i + 1), nickname: 'D' + (i + 1) }));
          const teams = [];
          for (let i = 0; i < N; i++) teams.push(await api.add('teams', { name: 'Team ' + (i + 1), drivers: [ds[2 * i].id, ds[2 * i + 1].id] }));
          const fuel = await api.add('fuelrules', { name: 'Check fuel', tank: 120, perLap: 2, rate: 10, empty: 'stop' });
          state.race = { setup: { name: 'Check ${S.hours} h', sessionType: 'endurance', enduranceBy: 'time', duration: ${Math.round(S.hours * 60)}, swapUnit: 'minutes', swapMode: 'every', swapEvery: 10, swapWarn: 1, swapConfirm: 'both', swapSeconds: 2, swapNext: 'order', swapGrace: 600, swapLate: 'count', firstLap: 'count', lightsMin: 0, lightsMax: 0, layout: '', fuelRules: fuel.id },
            track, rows: teams.map((t, i) => ({ teamId: t.id, carId: '', driverId: ds[2 * i].id })) };
          state.tab = 'race';
          await render();
          __crashQa.speed(${S.K});
          live.actions.start();`);
        log('race started, K =', S.K);
      } else {
        // ---- after the crash: Home offers the race, and Resume brings back exactly what the last checkpoint holds
        const before = await run<{ laps: number[] | null; elapsed: number } | null>(
          `state.tab = 'home'; await render(); await new Promise(r => setTimeout(r, 1500)); const r = await api.getResume(); window.__cpCars = r && r.eng ? JSON.stringify(r.eng.cars.map(c => [c.laps, c.bad, c.pits, c.en ? c.en.stints : null, c.best, c.total, c.fuel, c.ledger ?? null])) : ''; window.__cpEvents = r && r.eng ? JSON.stringify(r.eng.events) : ''; return r && { elapsed: r.elapsed, laps: r.eng ? r.eng.cars.map(c => c.laps.length) : null, best: r.eng ? r.eng.cars.map(c => c.best ?? null) : null, swaps: r.eng ? r.eng.cars.map(c => c.en ? c.en.swaps : null) : null, pits: r.eng ? r.eng.cars.map(c => (c.pits || []).length) : null, events: r.eng ? r.eng.events.length : null };`
        );
        const card = await run<boolean>(`return !!document.getElementById('resumecard') && !!document.getElementById('resumego');`);
        const pulse = JSON.parse(fs.readFileSync(path.join(S.dir, 'pulse.json'), 'utf8'));
        const res: Record<string, unknown> = { card, before, pulseBeforeCrash: pulse };
        if (!card || !before) throw Error('Home offers no race to resume after the crash');
        await run(`document.getElementById('resumego').click();`);
        for (
          let t = 0;
          t < 120 && !(await run(`return typeof live !== 'undefined' && !!live && live.phase === 'paused' && !!live.engine();`));
          t++
        )
          await wait(250);
        const after = await run<{ laps: number[]; phase: string; sameCars: boolean; sameEvents: boolean }>(
          `const e = live.engine(); return { phase: live.phase, laps: e.cars.map(c => c.laps.length), best: e.cars.map(c => c.best ?? null), swaps: e.cars.map(c => c.en ? c.en.swaps : null), pits: e.cars.map(c => (c.pits || []).length), events: e.events.length, ledgers: e.cars.filter(c => c.ledger && c.ledger.sig === 'device' && c.ledger.e.length).length, sameCars: JSON.stringify(e.cars.map(c => [c.laps, c.bad, c.pits, c.en ? c.en.stints : null, c.best, c.total, c.fuel, c.ledger ?? null])) === window.__cpCars, sameEvents: JSON.stringify(e.events.slice(0, JSON.parse(window.__cpEvents || '[]').length)) === window.__cpEvents };`
        );
        res.after = after;
        // (every lap, flag, pit stop and stint of every car, its incident ledger, and the race log as the checkpoint has it: the race goes on from there, so one entry may follow)
        res.exact = after.sameCars && after.sameEvents && JSON.stringify(after.laps) === JSON.stringify(before.laps);
        res.lapsLostVsPulse = (pulse.laps as number[]).map((n, i) => n - (after.laps[i] || 0));
        write('result-resumed.json', res);
        log('resumed', JSON.stringify({ exact: res.exact, lost: res.lapsLostVsPulse }));
        await run(`__crashQa.speed(${S.K}); live.actions.pause();`); // (Space: the race goes on)
      }
      // ---- the pit bot: a car goes in when its tank is low or its swap is due, and stays ~25 s of race time
      await run(`
        window.qaBot = { stops: 0 };
        const pit = new Map();
        setInterval(() => {
          try {
            if (!live || live.phase !== 'running') return;
            const e = live.engine(), t = performance.now();
            e.cars.forEach((c, i) => {
              const id = c.address ?? i + 1, sc = qaSim.car ? qaSim.car(id) : null, p = pit.get(i);
              if (p) { if (t >= p) { pit.delete(i); if (qaSim.pit) qaSim.pit(id, false); if (sc) { sc.next = t + 4000; sc.power = undefined; } } return; }
              const low = typeof c.fuel === 'number' && c.fuel < e.tankOf(i) * 0.25, due = e.enLook ? (e.enLook(i) || {}).state === 'due' : false;
              if (low || due) { pit.set(i, t + 26000); qaBot.stops++; if (qaSim.pit) qaSim.pit(id, true); if (sc) { sc.next = null; sc.power = 0; } } // (the driver lets go of the trigger: the car stands in the pit lane, so its held refuelling starts)
            });
          } catch (x) { qaBot.err = String(x && x.stack || x); }
        }, 100);`);
      // ---- a light pulse every second; the crash at crashAtHour (race phase); the end of the race
      for (;;) {
        await wait(1000);
        const st = await run<{ phase: string; status: string; el: number; laps: number[] }>(
          `const e = live.engine(); return { phase: live.phase, status: e.status, el: e.elapsed(performance.now()), laps: e.cars.map(c => c.laps.length), stops: qaBot.stops, errs: qaErrors.length };`
        );
        fs.writeFileSync(path.join(S.dir, 'pulse.json'), JSON.stringify({ at: Date.now(), cp, ...st }));
        if (S.phase === 'race' && st.el >= S.crashAtHour * 3600e3) {
          write('cp-race.json', cp);
          fs.writeFileSync(path.join(S.dir, 'crash-now'), String(Date.now()));
          log('ready to be killed at', (st.el / 3600e3).toFixed(2), 'h');
          await wait(60e3); // (the launcher kills the app now)
          throw Error('the launcher did not kill the app');
        }
        if (st.phase === 'review' || st.status === 'finished') break;
      }
      // ---- the end: wait for the review (the race is over only when every car has crossed the line), then Finalize, then the save
      for (let i = 0; i < 600 && (await run<string>(`return live.phase;`)) !== 'review'; i++) await wait(250);
      const phase = await run<string>(`return live.phase;`);
      if (phase !== 'review') throw Error('the race did not reach its review: ' + phase);
      const t0 = Date.now();
      await run(`live.actions.finalize();`);
      let saveMsg = '';
      for (let i = 0; i < 1200; i++) {
        saveMsg = await run<string>(`return (document.getElementById('msg')||{}).textContent || '';`);
        if (/Saved \d+ laps|Could not save/.test(saveMsg) && !(await run<boolean>(`return !!live.saving;`))) break;
        await wait(250);
      }
      const end = await run(
        `const e = live.engine(); const ss = await api.list('sessions'); return { saveMsg: ((document.getElementById('msg')||{}).textContent || ''), engineLaps: e.cars.reduce((a, c) => a + c.laps.length, 0), sessions: ss.length, laps: (await api.list('laps')).length, resume: !!(await api.getResume()), errors: qaErrors, bot: qaBot };`
      );
      write('result-recover.json', { saveMs: Date.now() - t0, end, cp });
      log('finished; saved in', Date.now() - t0, 'ms', JSON.stringify(end).slice(0, 300));
      app.exit(0);
    } catch (e) {
      console.error('[crash-qa] FAILED', e);
      try {
        fs.writeFileSync(
          path.join(S.dir, 'failure-' + S.phase + '.txt'),
          String((e as Error).stack) +
            '\n' +
            JSON.stringify(await run(`return { errors: window.qaErrors, msg: (document.getElementById('msg')||{}).textContent }`))
        );
        fs.writeFileSync(path.join(S.dir, 'failure-' + S.phase + '.png'), (await win.webContents.capturePage()).toPNG());
      } catch {
        /* the page is gone */
      }
      app.exit(1);
    }
  });
});
require('../../main');
