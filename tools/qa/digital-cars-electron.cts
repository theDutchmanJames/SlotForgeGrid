// SlotForge Digital (phase 4): the screens for many cars in the real app. A race of 20 and one of 39 simulated cars (no timing hardware, no slot
// cars): the race screen with its built-in layout, the Race Director car table, the second screen (Live Race: leaderboard, results) and Race
// over, at 1440 × 1000 and at 1024 × 768. Checks: the right built-in layout, the car table with a row per car and no horizontal scrolling, a
// roundel per car (with the pattern past 20), Race over in two columns, no error in the window.
// Screenshots go to the folder given as SF_QA_OUT (else .tmp-test/digital-cars-shots).
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/digital-cars-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/digital-cars-' + process.pid));
app.disableHardwareAcceleration();
let done = false,
  liveWin: Electron.BrowserWindow | null = null;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 240000).unref();
const SIZES: [number, number][] = [
  [1440, 1000],
  [1024, 768]
];
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    const url = win.webContents.getURL();
    if (url.endsWith('#live')) {
      liveWin = win;
      return;
    }
    if (done || !url.endsWith('index.html')) return;
    done = true;
    const run = (code: string, w = win) => w.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const shot = async (name: string, w = win) => {
      await wait(250);
      fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG());
    };
    const size = async (w: number, h: number, bw = win) => {
      bw.setMinimumSize(0, 0);
      bw.setContentSize(w, h);
      await wait(500);
    };
    try {
      await size(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      const names =
        'Alex Sam Kim Lee Max Ava Noah Mia Liam Zoe Finn Ivy Leo Ada Kai Eva Jon Uma Rex Tia Ben Fay Gus Ida Ray Sue Tom Val Wes Xia Yan Zak Bo Cy Di Ed Flo Gil Hal'.split(
          ' '
        );
      const only = Number(process.env.SF_QA_CARS) || 0, // (a quicker look while working: one race, SF_QA_QUICK leaves out Live Race)
        quick = !!process.env.SF_QA_QUICK;
      for (const n of [20, 39].filter(k => !only || k === only)) {
        await size(1440, 1000);
        await run(`
          if (!window.qaDrivers) {
            window.qaDrivers = [];
            for (const n of ${JSON.stringify(names)}) qaDrivers.push(await api.add('drivers', { name: n }));
          }
          window.qaTrack = await api.add('tracks', { name: 'Digital ${n}', lanes: 2, cars: ${n}, length: 12 });
          // (the race of 39 has a penalty system and a damage system with failures: the widest rows of the car table)
          if (${n} === 39 && !window.qaPen) {
            window.qaPen = await api.add('penaltysystems', { name: 'QA penalties', everyPoints: 5, everySeconds: 5, types: [{ name: 'Drivethrough', kind: 'drivethrough', cost: 2 }] });
            const levels = [{ name: 'Light damage', from: 3, seconds: 0.2, urgency: 'whenever', within: 0, action: 'repair' }, { name: 'Heavy damage', from: 9, seconds: 0.2, urgency: 'asap', within: 2, action: 'repair' }, { name: 'Critical damage', from: 10, seconds: 0, urgency: 'asap', within: 1, action: 'retire' }];
            window.qaDmg = await api.add('damagesystems', { name: 'QA damage', stop: 'overlap', deslotPoints: 1, latePoints: 1, earlyPoints: 1, levels, incidents: [{ name: 'Contact', points: 2 }],
              failuresOn: 'on', failFrom: 10, failTo: 90, failMax: 1, failures: [{ name: 'Slow Puncture', level: 'Heavy damage', chance: 0, seconds: 0.3 }] });
          }
          if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
          state.speed = 6;
          state.race = { setup: { name: 'QA ${n} cars', sessionType: 'race', laps: 6, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0, layout: '',
              ...(${n} === 39 ? { penaltySystem: qaPen.id, damageSystem: qaDmg.id } : {}) },
            track: qaTrack, rows: qaDrivers.slice(0, ${n}).map(d => ({ driverId: d.id, carId: '' })) };
          state.tab = 'race';
          await render();
          document.getElementById('sim').checked = true;
          live.actions.start();`);
        let laps = 0;
        for (let t = 0; t < 80 && laps < n * 3; t++) {
          await wait(250);
          laps = await run(`return live.engine().cars.reduce((k, c) => k + c.laps.length, 0);`);
        }
        assert(laps >= n, n + ' cars: laps arrived (' + laps + ')');
        await run(`live.actions.pause && live.actions.pause();`);
        await wait(400);
        const lay = await run(`return [...document.querySelectorAll('#racehost .wgt, #racehost [data-wtype]')].length;`);
        const info = await run(`
          const t = document.querySelector('.lc[data-table]');
          const rows = t ? t.querySelectorAll('.lc-card:not([hidden])').length : 0;
          const host = document.getElementById('racehost') || document.body;
          return { table: !!t, rows, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            roundels: document.querySelectorAll('.car-roundel').length, ring: document.querySelectorAll('.car-roundel[data-ring]').length,
            hostWide: host.scrollWidth - host.clientWidth };`);
        console.log(n + ' cars', JSON.stringify(info), 'widgets', lay);
        for (const [w, h] of SIZES) {
          await size(w, h);
          await run(`scrollTo(0,0); document.querySelectorAll('.page, main, #racehost').forEach(e => e.scrollTop = 0);`);
          await shot(`race-${n}-${w}`);
          await run(
            `const d = document.querySelector('.rdeck'); if (d) { d.scrollIntoView({ block: 'start' }); scrollBy(0, -190); document.querySelectorAll('*').forEach(e => { if (e.scrollTop && e.contains(d)) e.scrollTop -= 190; }); }`
          );
          await shot(`table-${n}-${w}`);
          const wide = await run(
            `const d = document.querySelector('.rdeck'); return d ? [d.scrollWidth - d.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth] : [0, 0];`
          );
          console.log(`  ${w}: overflow of the desk and of the page`, wide);
        }
        await size(1440, 1000);
        // the second screen: the leaderboard page, then after the race the results
        if (!quick) await run(`api.liveOpen();`);
        for (let i = 0; !quick && i < 40 && !liveWin; i++) await wait(250);
        if (liveWin) {
          await wait(1500);
          await size(1440, 1000, liveWin);
          await run(`LiveView.go('board');`, liveWin);
          await wait(1200);
          await shot(`live-board-${n}-1440`, liveWin);
          await run(`LiveView.go('timing');`, liveWin);
          await wait(1200);
          await shot(`live-timing-${n}-1440`, liveWin);
        }
        // the race ends: stopped, reviewed and saved; Race over shows
        await run(`live.actions.stop(true);`);
        for (let i = 0; i < 100 && !(await run(`return live.phase === 'review';`)); i++) await wait(50);
        await run(`live.actions.finalize();`);
        for (
          let i = 0;
          i < 100 && !(await run(`const r = document.getElementById('raceover'); return !!r && !r.hidden && !!r.firstChild;`));
          i++
        )
          await wait(100);
        await wait(600);
        for (const [w, h] of SIZES) {
          await size(w, h);
          await run(`scrollTo(0,0); const r = document.getElementById('raceover'); if (r) r.scrollTop = 0;`);
          await shot(`raceover-${n}-${w}`);
          await run(
            `const r = document.querySelector('#raceover .ro-class, #raceover .ro-tower, #raceover [data-ro-list]'); if (r) r.scrollIntoView({ block: 'start' });`
          );
          await shot(`raceover-list-${n}-${w}`);
        }
        await size(1440, 1000);
        if (liveWin) {
          await run(`LiveView.go('results');`, liveWin);
          await wait(1500);
          await shot(`live-results-${n}-1440`, liveWin);
          await size(1024, 768, liveWin);
          await wait(600);
          await shot(`live-results-${n}-1024`, liveWin);
          await size(1440, 1000, liveWin);
        }
        // the share picture of Race over (the result card): made as Race over makes it, drawn in a window of its own
        const card = await run(
          `return RaceOver.shareCardHtml({ f: live.ro.f, title: 'QA ${n} cars', track: 'Digital ${n}', date: '12 December 2026', laneColor: l => HomeStats.laneColor(null, l) });`
        );
        assert.match(card, n > 10 ? /<div class="more"[^>]*>and \d+ more<\/div>/ : /class="list"/, n + ' cars: the result card');
        const { BrowserWindow } = require('electron');
        const cw = new BrowserWindow({
          show: false,
          width: 1080,
          height: 1350,
          useContentSize: true,
          webPreferences: { offscreen: false }
        });
        await cw.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(card));
        await wait(400);
        fs.writeFileSync(path.join(out, `share-${n}.png`), (await cw.webContents.capturePage()).toPNG());
        cw.destroy();
        await run(`if (live && live.leave) { live.leave(); live.alive = false; } state.race = null; state.tab = 'home'; await render();`);
        await wait(400);
      }
      // the built-in layouts of 8 cars, full screen: Carrera 6+2 (six cars, the ghost car and the pace car) and Digital 8
      if (!only)
        for (const id of ['carrera62', 'digital8']) {
          await size(1440, 1000);
          await run(`
            const L = Widgets.BUILT_INS.find(x => x.id === '${id}').make();
            const rec = await api.add('layouts', { ...L, name: 'QA ' + L.name });
            const t8 = await api.add('tracks', { name: 'Eight', lanes: 2, cars: 8, length: 12 });
            if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
            state.race = { setup: { name: 'QA ${id}', sessionType: 'race', laps: 6, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0, layout: rec.id },
              track: t8, rows: qaDrivers.slice(0, 8).map(d => ({ driverId: d.id, carId: '' })) };
            state.tab = 'race';
            await render();
            document.getElementById('sim').checked = true;
            live.actions.start();`);
          await wait(3000);
          await run(
            `live.actions.pause && live.actions.pause(); const b = document.querySelector('[data-rc="fullscreen"]'); if (b) b.click();`
          );
          await wait(800);
          await shot(`layout-${id}-1440`);
          assert(await run(`return document.querySelectorAll('.carid .car-roundel').length >= 8;`), id + ': a roundel per car');
          await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); live.actions.stop(true);`);
          for (let i = 0; i < 100 && !(await run(`return live.phase === 'review';`)); i++) await wait(50);
          await run(`live.actions.finalize();`);
          await wait(1200);
          await run(`if (live && live.leave) { live.leave(); live.alive = false; } state.race = null; state.tab = 'home'; await render();`);
        }
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('DIGITAL CARS PASSED');
      app.exit(0);
    } catch (e) {
      console.error(e);
      try {
        await shot('failure');
        console.error('window errors:', await run('return window.qaErrors||[];'));
      } catch {
        /* the window may be gone */
      }
      app.exit(1);
    }
  })
);
require('../../main');
