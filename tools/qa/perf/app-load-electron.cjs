'use strict';
// The real app under device load, off-screen, with a temporary appData and shared library (a permanent check; performance review 2026-12).
// oXigen 20 cars (a smart ghost on controller 21, car control, the ghost widgets layout) and oXigen 39 cars (the default layout), optionally the
// virtual Carrera CU (6 cars, two Check Lanes, the ghost car 7, CU fuel, the tower). For each, PERF_SECS seconds of racing, measured with
// the race screen's own PerfUI.watch() (update time, its parts and widgets, long tasks) and a probe (rAF frame gaps, long tasks, heap), the
// Live Race window (the classic board with the device columns), the Live Race server (one SSE client here: messages/s, bytes a message).
// Limits (pass/fail): the race screen's mean update time and its frames over 50 ms a minute, per config.
// Run (npm run build first): npm run perf:app-load   (node tools/node-ts.cts --electron tools/qa/perf/app-load-electron.cjs)
// Env: PERF_SECS (default 30), PERF_ONLY=ox20|ox39|cu (comma list; default ox20,ox39), PERF_OUT=<file> (the results as JSON),
//      PERF_UPDATE_MS_<ID>, PERF_FRAMES50_<ID> (the limits, e.g. PERF_UPDATE_MS_OX39=16)
require('../offscreen.cjs'); // (every window far off-screen and out of the taskbar; a temporary shared library)
const { app } = require('electron'),
  http = require('node:http'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { limits } = require('./lib/probe.js');
const ROOT = path.resolve(__dirname, '../../..');
const APPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-perf-appload-'));
app.setPath('appData', APPDATA);
app.disableHardwareAcceleration();
const SECS = Number(process.env.PERF_SECS || 30),
  ONLY = process.env.PERF_ONLY || 'ox20,ox39',
  PORT = 18000 + (process.pid % 1000);
// the limits: the mean time of a race screen update (ms), and frames over 50 ms in a minute (rAF gaps)
// (ox39, performance review 2026-12: the classic leaderboard's tables are patched in place (WidgetView.patchTable) and no :has() rule of the
// style sheets styles a bare tag inside its element (tests/hasinvalidation.test.js), so a redraw no longer restyles some 2,400 elements:
// about 8 ms an update and 50 frames over 50 ms a minute on a quiet machine (from 17 ms and 380), 10-11 ms and 200-320 on a busy one (from
// 25 ms and 450-480). Most of the slow frames left are the lap highlights' animations painted without a GPU (this check turns hardware
// acceleration off). The limits keep a margin above the busy machine and fail the old figures.)
const LIMIT = {
  ox20: { updateMs: 12, frames50PerMin: 60 },
  ox39: { updateMs: 14, frames50PerMin: 360 },
  cu: { updateMs: 6, frames50PerMin: 90 }
};
for (const id of Object.keys(LIMIT)) {
  const u = process.env['PERF_UPDATE_MS_' + id.toUpperCase()],
    f = process.env['PERF_FRAMES50_' + id.toUpperCase()];
  if (u) LIMIT[id].updateMs = Number(u);
  if (f) LIMIT[id].frames50PerMin = Number(f);
}
const wait = ms => new Promise(r => setTimeout(r, ms));
setTimeout(() => {
  console.error('timeout');
  app.exit(2);
}, 40 * 60000).unref();
let done = false,
  liveWin = null;
const PROBE = `
  if (!window.qaProbe) window.qaProbe = (() => {
    let longs = [], frames = 0, gaps = 0, gaps50 = 0, worst = 0, last = 0, on = false, t0 = 0;
    try { new PerformanceObserver(l => l.getEntries().forEach(e => on && longs.push(e.duration))).observe({ entryTypes: ['longtask'] }); } catch (x) {}
    const raf = t => { if (on) { frames++; if (last) { const g = t - last; if (g > 25) gaps++; if (g > 50) gaps50++; if (g > worst) worst = g; } last = t; } requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
    return {
      start() { longs = []; frames = 0; gaps = 0; gaps50 = 0; worst = 0; last = 0; on = true; t0 = performance.now(); },
      stop() { on = false; const s = (performance.now() - t0) / 1000;
        return { secs: +s.toFixed(1), fps: +(frames / s).toFixed(1), framesOver25ms: gaps, framesOver50ms: gaps50, worstFrameMs: Math.round(worst),
          longTasks: longs.length, longTaskMsPerSec: +(longs.reduce((a, b) => a + b, 0) / s).toFixed(1), longMaxMs: Math.round(Math.max(0, ...longs)),
          heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null, domNodes: document.getElementsByTagName('*').length }; }
    };
  })();`;

function sseClient(port) {
  const st = { bytes: 0, push: 0, stat: 0, statBytes: 0, sizes: [], t0: Date.now() };
  let buf = '';
  const req = http.get({ host: '127.0.0.1', port, path: '/events', headers: { Host: 'localhost:' + port } }, res => {
    st.status = res.statusCode;
    res.setEncoding('utf8');
    res.on('data', d => {
      st.bytes += Buffer.byteLength(d);
      buf += d;
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const m = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (m.startsWith('event: push')) {
          st.push++;
          st.sizes.push(Buffer.byteLength(m));
        } else if (m.startsWith('event: static')) {
          st.stat++;
          st.statBytes += Buffer.byteLength(m);
        }
      }
    });
  });
  req.on('error', e => (st.error = e.message));
  return {
    st,
    reset() {
      st.bytes = 0;
      st.push = 0;
      st.sizes = [];
      st.t0 = Date.now();
    },
    close: () => req.destroy()
  };
}
const cpuOf = () => {
  const m = app.getAppMetrics();
  const o = {};
  for (const p of m) o[p.type + ':' + p.pid] = p.cpu.percentCPUUsage;
  return o;
};

app.on('browser-window-created', (_e, win) =>
  win.webContents.on('did-finish-load', async () => {
    const url = win.webContents.getURL();
    if (url.endsWith('#live')) {
      liveWin = win;
      return;
    }
    if (done || !url.endsWith('index.html')) return;
    done = true;
    const run = (code, w = win) => w.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const results = [];
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(1000);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));` +
          PROBE
      );
      // the Live Race server on, then one browser (here) following it
      await run(`state.settings = await api.setSettings({ netOn: true, netPort: ${PORT} });`);
      await wait(1500);
      const names = Array.from({ length: 39 }, (_, i) => 'Driver ' + (i + 1));
      await run(`
        window.qaDrivers = [];
        for (const n of ${JSON.stringify(names)}) qaDrivers.push(await api.add('drivers', { name: n }));
        window.qaTrack = await api.add('tracks', { name: 'Perf QA', lanes: 2, cars: 39, length: 12 });
        const W = Widgets, w = (t, x, y, o = {}, lane = null) => Object.assign(W.newWidget(t, lane, x, y), { opt: o });
        const widgets = [w('ghostcar', 10, 10), w('ghostcar', 10, 165, { car: 'pace' }), w('ghostfield', 280, 10), w('ghostdelta', 610, 10, {}, 2), w('ghostdelta', 610, 130, {}, 4), w('ghostcar', 805, 10, { third: 'gap' })];
        window.qaGhostLayout = (await api.add('layouts', { name: 'Perf ghost widgets', ratioW: 16, ratioH: 9, laneColors: [], widgets })).id;`);
      const sse = sseClient(PORT);
      await wait(500);
      // the Live Race window with the classic board and the device columns
      await run(`api.liveOpen();`);
      for (let i = 0; i < 80 && !liveWin; i++) await wait(250);
      await wait(1500);
      if (liveWin) {
        liveWin.setMinimumSize(0, 0);
        liveWin.setContentSize(1440, 1000);
        await run(PROBE, liveWin);
        await run(`const G = LiveGrid; let g = G.gridOf(state.settings); g = G.resize(g, 1, 1); if (!g.boards.length) g = G.add(g, 1, 1, { design: '' });
          g = G.setOpt(g, 0, { design: '', devId: true, devLink: true, devPit: true, devLimit: true, devFuel: true, devSpecial: true });
          state.settings = await api.setSettings({ liveGrid: g });`);
        await run(`LiveView.go('timing'); await new Promise(r => setTimeout(r, 200)); LiveView.go('board');`, liveWin);
      }
      const configs = [
        { id: 'ox20', n: 20, dev: 'oxigen' },
        { id: 'ox39', n: 39, dev: 'oxigen' },
        { id: 'cu', n: 6, dev: 'carrera' }
      ].filter(c => ONLY.split(',').includes(c.id));
      for (const c of configs) {
        console.log(`== ${c.id}: ${c.n} cars, ${SECS} s`);
        if (c.dev === 'oxigen') {
          await run(`
            if (typeof CarreraLink !== 'undefined' && Devices.get('carrera').connected()) await Devices.get('carrera').close();
            if (OxigenLink.link.connected) await oxClose();
            await oxOpen(OxigenSim.createSim({ cars: ${c.n === 20 ? 21 : 39} }).asPort(), 'Virtual oXigen dongle (perf)', true);
            await setTimingHw('oxigen');`);
        } else {
          await run(`
            if (OxigenLink.link.connected) await oxClose();
            await api.setSettings({ cuOptions: { fuelSource: 'cu', tower: true } }); state.settings = await api.getSettings();
            await Devices.get('carrera').useVirtual();`);
          await wait(2500);
          await run(`CarreraUi.sim.setMode(5); CarreraUi.sim.programGhost(8); await setTimingHw('carrera');`);
          console.log(
            '  timing chosen:',
            await run(
              `return [Hardware.timingChosen(state.settings), (await api.getSettings()).timingHw, state.settings.timingHw, OxigenLink.link.connected, Devices.get('carrera').connected()];`
            )
          );
        }
        await wait(1500);
        const ghost =
          c.id === 'ox20'
            ? `ghost: 'smart', ghostLap: 6, ghostPct: 102, ghostCar: 'device', ghostId: 21, ghostSafe: 64,`
            : c.id === 'cu'
              ? `ghost: 'pacer', ghostLap: 8.4, ghostCar: 'device',`
              : '';
        const layout = c.id === 'ox39' ? '' : '${qaGhostLayout}';
        await run(`
          if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
          state.race = { setup: { name: 'Perf ${c.id}', sessionType: 'race', laps: 2000, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0,
              layout: \`${layout}\`, carControl: 'on', ${ghost} },
            track: qaTrack, rows: qaDrivers.slice(0, ${c.n}).map(d => ({ driverId: d.id, carId: '' })) };
          state.tab = 'race';
          await render();
          live.actions.start();
          window.qaPerfStop && qaPerfStop();
          window.qaPerfStop = PerfUI.watch();`);
        if (c.dev === 'carrera')
          console.log(
            '  after start:',
            JSON.stringify(
              await run(
                `return { phase: live.phase, flag: live.engine().flag, msg: (document.getElementById('msg') || {}).textContent, cu: CarreraUi.sim.state, connected: Devices.get('carrera').connected() };`
              )
            )
          );
        // warm up: every car has laps; on oXigen some limits (damage) so car control sends commands; a pit and a low battery
        await wait(12000);
        if (c.dev === 'oxigen')
          await run(`const e = live.engine(), sim = oxu.port.sim;
            e.cars[6].dmgLvl = 1; e.cars[8].dmgLvl = 0; e.cars[10].outOfFuel = true; sim.battery(12); sim.pit(5);`);
        if (c.dev === 'carrera')
          console.log(
            '  after warm-up:',
            JSON.stringify(
              await run(
                `return { phase: live.phase, laps: live.engine().cars.map(c => c.laps.length), msg: (document.getElementById('msg') || {}).textContent, cu: CarreraUi.sim.state };`
              )
            )
          );
        sse.reset();
        await run(`qaProbe.start();`);
        if (liveWin && !liveWin.isDestroyed()) await run(`qaProbe.start();`, liveWin);
        cpuOf();
        const snaps = [];
        const t0 = Date.now();
        const lapsAt0 = await run(`return live.engine().cars.reduce((n, c) => n + c.laps.length, 0);`);
        for (let k = 0; k < Math.ceil(SECS / 10); k++) {
          await wait(10000);
          if (c.dev === 'oxigen' && k === 2) await run(`live.actions.yellow();`);
          if (c.dev === 'oxigen' && k === 3) await run(`live.actions.yellow();`);
          if (c.dev === 'carrera' && k === 2) await run(`live.actions.yellow();`);
          if (c.dev === 'carrera' && k === 4) await run(`live.actions.yellow();`);
          snaps.push(
            await run(
              `const s = PerfUI.monitor().snapshot(); return { fps: s.fps, updates: s.updates, updateAvg: s.updateAvg, updateMax: s.updateMax, updateLoad: s.updateLoad, longCount: s.longCount, longMax: s.longMax, parts: s.parts.slice(0, 6), widgets: s.widgets.slice(0, 5), loaf: s.loaf && { count: s.loaf.count, avg: Math.round(s.loaf.avg), max: Math.round(s.loaf.max), script: Math.round(s.loaf.script), render: Math.round(s.loaf.render), top: s.loaf.top } };`
            )
          );
        }
        const cpu = cpuOf();
        const el = (Date.now() - t0) / 1000;
        const main = await run(`return qaProbe.stop();`);
        const lw = liveWin && !liveWin.isDestroyed() ? await run(`return qaProbe.stop();`, liveWin) : null;
        const extra =
          await run(`const e = live.engine(); return { laps: e.cars.reduce((n, c) => n + c.laps.length, 0), events: (e.events || []).length,
          oxLines: OxigenLink.link.lines.length, oxRecords: OxigenLink.link.records,
          cuPolls: typeof CarreraUi !== 'undefined' && CarreraUi.sim ? CarreraUi.sim.log.length : null,
          cuLink: typeof CarreraLink !== 'undefined' && Devices.get('carrera').connected() ? (() => { try { return Devices.get('carrera').link ? null : null; } catch (x) { return null; } })() : null,
          tableRows: document.querySelectorAll('#race tr, .lanecards .lc, [data-lane]').length };`);
        const sizes = sse.st.sizes;
        const avg = a => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0);
        const res = {
          id: c.id,
          cars: c.n,
          secs: Math.round(el),
          lapsPerSec: +((extra.laps - lapsAt0) / el).toFixed(2),
          raceScreen: {
            updatesPerSec: +(snaps.reduce((a, s) => a + (s.updates || 0), 0) / snaps.length).toFixed(1),
            updateAvgMs: +(snaps.reduce((a, s) => a + (s.updateAvg || 0), 0) / snaps.length).toFixed(2),
            updateMaxMs: Math.max(...snaps.map(s => s.updateMax || 0)),
            updateLoadPct: +(snaps.reduce((a, s) => a + (s.updateLoad || 0), 0) / snaps.length).toFixed(1),
            perfFps: Math.min(...snaps.map(s => s.fps || 0)),
            parts: snaps[snaps.length - 1].parts,
            widgets: snaps[snaps.length - 1].widgets,
            loaf: snaps[snaps.length - 1].loaf,
            probe: main
          },
          liveWindow: lw,
          server: {
            pushPerSec: +(sse.st.push / el).toFixed(2),
            avgBytes: avg(sizes),
            maxBytes: Math.max(0, ...sizes),
            kBPerSec: +(sse.st.bytes / el / 1024).toFixed(1),
            staticMsgs: sse.st.stat,
            staticBytes: sse.st.statBytes,
            status: sse.st.status,
            error: sse.st.error
          },
          cpuPct: cpu,
          extra
        };
        results.push(res);
        console.log(JSON.stringify(res));
        await run(`live.actions.stop(true);`);
        for (let i = 0; i < 100 && !(await run(`return live.phase === 'review';`)); i++) await wait(50);
        await run(`live.actions.finalize();`);
        for (let i = 0; i < 100 && (await run(`return !!live && live.alive && ['review','running','paused'].includes(live.phase);`)); i++)
          await wait(50);
        await wait(500);
        // (leave the race: a kept race refuses a change of timing hardware, setTimingHw / raceKept)
        await run(
          `if (typeof live !== 'undefined' && live && live.leave) { live.leave(); live.alive = false; } state.race = null; state.tab = 'home'; await render();`
        );
        await wait(500);
      }
      sse.close();
      const errs = await run('return qaErrors;');
      if (process.env.PERF_OUT)
        fs.writeFileSync(process.env.PERF_OUT, JSON.stringify({ secs: SECS, results, windowErrors: errs }, null, 1));
      console.log('window errors:', JSON.stringify(errs));
      const L = limits('app load');
      for (const r of results) {
        const lim = LIMIT[r.id],
          f50 = (r.raceScreen.probe.framesOver50ms / r.raceScreen.probe.secs) * 60;
        L.ok(
          `${r.id}: race screen update under ${lim.updateMs} ms on average`,
          r.raceScreen.updateAvgMs <= lim.updateMs,
          `${r.raceScreen.updateAvgMs} ms, ${r.raceScreen.updatesPerSec}/s`
        );
        L.ok(
          `${r.id}: at most ${lim.frames50PerMin} frames over 50 ms a minute`,
          f50 <= lim.frames50PerMin,
          `${f50.toFixed(0)} a minute, ${r.raceScreen.probe.longTasks} long tasks`
        );
      }
      L.ok('the window reported no error', !errs.length, errs.join(' | '));
      const pass = L.done();
      try {
        await run(
          `if (OxigenLink.link.connected) await oxClose(); if (Devices.get('carrera').connected()) await Devices.get('carrera').close(); await setTimingHw('none'); await api.setSettings({ netOn: false });`
        );
      } catch {}
      app.exit(pass ? 0 : 1);
    } catch (e) {
      console.error(e);
      try {
        console.error('window errors:', await run('return window.qaErrors||[];'));
      } catch {}
      app.exit(1);
    }
  })
);
app.on('quit', () => {
  try {
    fs.rmSync(APPDATA, { recursive: true, force: true });
  } catch {
    /* still in use: the temp folder is cleared later */
  }
});
require(ROOT + '/main');
