// SlotForge Grid: how much work the Race Screen is with 8, 12 and 19 cars, in the real app (off-screen). For each number of cars and each layout one
// race runs with simulated laps, full screen, and Chromium's own counters are read over a window of a few seconds: the share of one processor core the
// page needs, split in script, style and layout, how many layouts a second, and the frames drawn (the longest gap between two).
//   board      the built-in layout for that many cars (up to 8: a row of widgets each; more: the leaderboard)
//   rows       a row of widgets for every car, with a running lap time each: the heaviest thing a person builds
// views: full (full screen) and control (Race Control, the race screen as a picture in it)
// fonts: app (the app's own) and own (a font a person picks, with equally wide digits: Arial)
//   NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron tools/qa/perf/race-screen-electron.cts
// SF_PERF_CARS="8,12,19", SF_PERF_LABEL=before writes .tmp-test/race-screen-<label>.json. No limits: the numbers depend on the computer, so compare two runs on the same one.
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..'),
  counts = (process.env.SF_PERF_CARS || '8,12,19').split(',').map(Number),
  fonts = (process.env.SF_PERF_FONTS || 'app,own').split(','),
  kinds = (process.env.SF_PERF_KINDS || 'board,rows').split(','),
  views = (process.env.SF_PERF_VIEWS || 'full,control').split(','),
  label = process.env.SF_PERF_LABEL || 'now',
  WINDOW = Number(process.env.SF_PERF_MS) || 6000;
app.setPath('appData', path.join(root, '.tmp-test/race-screen-app-' + process.pid));
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 400000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const until = async (code: string, ms: number) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await run(code)) return true;
        await wait(100);
      }
      return false;
    };
    try {
      win.webContents.setMaxListeners(100);
      win.webContents.setBackgroundThrottling(false);
      win.setMinimumSize(0, 0);
      win.setContentSize(1920, 1080);
      await wait(800);
      win.webContents.debugger.attach('1.3');
      await win.webContents.debugger.sendCommand('Performance.enable');
      const counters = async () => {
        const { metrics } = await win.webContents.debugger.sendCommand('Performance.getMetrics');
        return Object.fromEntries(metrics.map((m: { name: string; value: number }) => [m.name, m.value])) as Record<string, number>;
      };
      await run(`await api.setSettings({ setupGuide: 'skipped' }); state.settings = await api.getSettings(); window.qaErrors = []; addEventListener('error', e => qaErrors.push(e.message));
        window.qaDrivers = []; for (let k = 1; k <= 19; k++) qaDrivers.push(await api.add('drivers', { name: 'Driver ' + k }));`);
      const rows: Record<string, unknown>[] = [];
      for (const n of counts)
        for (const kind of kinds)
          for (const font of fonts)
            for (const view of views) {
              await run(`
              if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
              const n = ${n}, L = JSON.parse(JSON.stringify(Widgets.defaultLayout('${kind}' === 'rows' ? 8 : n))); delete L.id; delete L.builtIn; L.name = 'QA';
              if ('${kind}' === 'rows') {
                delete L.placeRows;
                const row = L.widgets.filter(w => w.lane === 0), rest = L.widgets.filter(w => !Number.isInteger(w.lane)), step = Math.min(47, 380 / n);
                L.widgets = rest.concat(...Array.from({ length: n }, (_, k) => row.map(w => ({ ...w, id: 'r' + k + w.type, lane: k, y: 104 + k * step, h: Math.max(18, step - 3) }))));
              }
              if ('${font}' === 'own') L.widgetFonts = { value: 'local:Arial', title: 'local:Arial', support: 'local:Arial' };
              const rec = await api.add('layouts', L);
              const track = await api.add('tracks', { name: 'QA', lanes: 2, cars: n, length: 20 });
              state.race = { setup: { name: 'QA', sessionType: 'race', laps: 500, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0, layout: rec.id }, track, rows: qaDrivers.slice(0, n).map(d => ({ driverId: d.id, carId: '' })) };
              state.tab = 'race'; await render(); document.getElementById('sim').checked = true;
              let seed = 7; Math.random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; // (the same laps in every run)
              live.actions.start();`);
              assert(await until(`return live.phase === 'running';`, 20000), 'the race runs');
              if (view === 'full') await run(`const b = document.getElementById('fsbtn'); if (b) b.click();`);
              assert(await until(`return live.engine().cars.every(c => c.laps.length >= 1);`, 40000), 'every car has a lap');
              const used = await run(
                `return [...new Set([...document.querySelectorAll('.lw-val')].map(e => getComputedStyle(e).fontFamily.split(',')[0]))].join(' ');`
              );
              const a = await counters(),
                laps0 = await run(`return live.engine().cars.reduce((s, c) => s + c.laps.length, 0);`);
              await wait(WINDOW);
              const b = await counters(),
                laps = (await run(`return live.engine().cars.reduce((s, c) => s + c.laps.length, 0);`)) - laps0;
              // the frames, apart: counting them makes the page draw all the time, which is work of its own
              await run(
                `window.qaF = { n: 0, gap: 0, from: performance.now(), last: performance.now(), on: true }; const f = t => { if (!qaF.on) return; qaF.n++; qaF.gap = Math.max(qaF.gap, t - qaF.last); qaF.last = t; requestAnimationFrame(f); }; requestAnimationFrame(f);`
              );
              await wait(3000);
              const f = await run(`qaF.on = false; return { ...qaF, s: (performance.now() - qaF.from) / 1000 };`);
              const secs = b.Timestamp! - a.Timestamp!,
                pct = (k: string) => Math.round(((b[k]! - a[k]!) / secs) * 1000) / 10;
              const r = {
                cars: n,
                kind,
                font,
                total: pct('TaskDuration'),
                script: pct('ScriptDuration'),
                style: pct('RecalcStyleDuration'),
                layout: pct('LayoutDuration'),
                layouts: Math.round((b.LayoutCount! - a.LayoutCount!) / secs),
                styles: Math.round((b.RecalcStyleCount! - a.RecalcStyleCount!) / secs),
                fps: Math.round(f.n / f.s),
                gap: Math.round(f.gap),
                laps,
                used
              };
              rows.push(r);
              console.log(
                `${String(n).padStart(2)} cars  ${kind.padEnd(5)}  ${font}  ${view.padEnd(7)}  page ${String(r.total).padStart(5)} %  script ${r.script} %  style ${r.style} %  layout ${r.layout} %  ${r.layouts} layouts/s  ${r.styles} styles/s  ${r.fps} fps, longest gap ${r.gap} ms  (${laps} laps; ${used.slice(0, 60)})`
              );
              await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); live.actions.stop(true);`);
              await until(`return live.phase === 'review';`, 8000);
              await run(`live.leave(); live.alive = false; state.race = null; state.tab = 'home'; await render();`);
            }
      fs.mkdirSync(path.join(root, '.tmp-test'), { recursive: true });
      fs.writeFileSync(path.join(root, '.tmp-test', `race-screen-${label}.json`), JSON.stringify(rows, null, 1));
      assert.deepEqual(await run('return qaErrors;'), []);
      console.log('RACE SCREEN MEASURED');
      app.exit(0);
    } catch (error) {
      console.error('RACE SCREEN FAILED', error);
      app.exit(1);
    }
  })
);
require('../../../main');
