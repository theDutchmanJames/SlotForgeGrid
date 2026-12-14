// SlotForge Grid, the README's pictures (docs/screenshots): the real app on a fresh profile of its own, a club night of ten drivers on the
// virtual oXigen dongle. No personal database and no timing hardware are used. The pictures:
//   home.png          Home: the race, the grid of ten cars with their drivers, controllers and cars
//   race.png          the race screen during the race
//   race-control.png  Race Control: the car table (trigger, pit, calls) and the race director's tools
//   oxigen.png        App Settings → Timing Hardware → oXigen, the dongle connected
//   race-setup.png    a Race Setup's Car control and race systems
//   results.png       the saved race in Results, with the controller columns
//   help.png          Help
// Checks: every picture is taken, no hardware-test words, no window error. Pictures go to SF_QA_OUT (else docs/screenshots). Run it off-screen:
//   NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron tools/qa/readme-shots-electron.cts
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../docs/screenshots');
fs.mkdirSync(out, { recursive: true });
const tmp = path.resolve(__dirname, '../../.tmp-test/readme-shots-' + process.pid);
app.setPath('appData', tmp);
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 480000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    const url = win.webContents.getURL();
    if (done || !url.endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const shot = async (name: string) => {
      await wait(700);
      fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
      console.log('  shot', name);
    };
    const size = async (w: number, h: number) => {
      win.setMinimumSize(0, 0);
      win.setContentSize(w, h);
      await wait(500);
    };
    const top = () => run(`scrollTo(0, 0); document.querySelectorAll('*').forEach(x => { if (x.scrollTop) x.scrollTop = 0; });`);
    const into = (sel: string, up = 90) =>
      run(
        `const e = document.querySelector(${JSON.stringify(sel)}); if (e) { e.scrollIntoView({ block: 'start' }); scrollBy(0, -${up}); document.querySelectorAll('*').forEach(x => { if (x.scrollTop && x.contains(e) && x !== document.documentElement && x !== document.body) x.scrollTop -= ${up}; }); } return !!e;`
      );
    const toKey = (key: string, up = 120) =>
      run(`const k = document.querySelector('[data-key="${key}"]'); if (!k) return false; const d = k.closest('details'); if (d) d.open = true;
        k.scrollIntoView({ block: 'start' }); document.querySelectorAll('*').forEach(e => { if (e.scrollTop && e.contains(k)) e.scrollTop -= ${up}; }); return true;`);
    const clean = async (where: string) =>
      assert.doesNotMatch(await run(`return document.body.innerText;`), /hardware test|race-night test|\bQA\b/i, where + ': no test words');
    try {
      await size(1440, 1040);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      // the club: ten drivers and their cars, the track, the races of the weeks before
      await run(`
        const names = ['Jeroen Bakker', 'Sanne de Vries', 'Pieter Jansen', 'Lotte Visser', 'Bram Mulder', 'Eva de Boer', 'Daan Smit', 'Fleur Meijer', 'Thijs Bos', 'Noor Peters'];
        const levels = ['pro', 'club', 'club', 'club', 'pro', 'club', 'rookie', 'club', 'club', 'kid'];
        const models = ['Porsche 962C', 'Jaguar XJR-9', 'Sauber C9', 'Lancia LC2', 'Nissan R89C', 'Toyota 88C', 'Mazda 787B', 'Peugeot 905', 'Aston Martin AMR1', 'Mercedes C11'];
        window.qaDrivers = [];
        window.qaCars = [];
        const lib = await api.libraryStatus();
        for (let i = 0; i < 10; i++) {
          qaDrivers.push(await api.add('drivers', { name: names[i], level: levels[i] }));
          const made = await api.librarySave({ databaseId: lib.databaseId, recoveryId: lib.recoveryId, action: 'create', set: { name: models[i], maker: 'Slot.it', model: models[i] } });
          if (made.state !== 'committed' || !made.receipt?.car?.id) throw Error('the library did not make the car: ' + JSON.stringify(made));
          qaCars.push({ ...made.receipt.car, model: made.receipt.car.model || models[i] });
        }
        window.qaTrack = await api.add('tracks', { name: 'Hobbyclub Oval', lanes: 4, cars: 10, length: 14, deslotTime: 9 });
        const day = d => new Date(Date.UTC(2026, 10, d, 19)).toISOString();
        for (const [d, k] of [[8, 1], [15, 2], [22, 3]]) {
          const standings = qaDrivers.map((dr, i) => {
            const laps = 38 - ((i + k) % 5);
            return { pos: i + 1, driverId: dr.id, driverName: dr.name, carId: qaCars[i].id, carName: qaCars[i].model, laps, best: 3900 + i * 80, total: laps * 4100,
              incidents: (i + k) % 3 === 0 ? { deslots: 1 + ((i + k) % 2) } : { pitLane: 1 },
              trigger: { mean: 62 + ((i * 7 + k * 3) % 16), full: 38 + ((i * 11 + k * 5) % 28), lifts: laps * (3 + ((i + k) % 3)), laps, n: laps * 38 },
              lanes: { up: (i + k) % 4, down: (i * 3 + k) % 3, most: 1 } };
          });
          const laps = [];
          standings.forEach((r, i) => { for (let n = 1; n <= 4; n++) laps.push({ driverId: r.driverId, carId: r.carId, trackId: qaTrack.id, lane: (i % 4) + 1, lapNumber: n, time: 4000 + i * 60 + n * 7, date: day(d) }); });
          await api.saveSession({ setupName: 'Club night', sessionType: 'race', date: day(d), trackId: qaTrack.id, trackName: qaTrack.name, standings }, laps);
        }
        const specs = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, lapMs: 3900 + i * 70, noise: 120 }));
        await oxOpen(OxigenSim.createSim({ cars: specs, drive: true }).asPort(), 'oXigen dongle', true);
        await setTimingHw('oxigen');
        window.qaSetup = await api.add('racesetups', { name: 'Club night', sessionType: 'race', laps: 12, track: qaTrack.id, carControl: 'on', ccLevels: 'on', rookie: 'on' });
        state.settings = await api.setSettings({ lastSetupId: qaSetup.id, assignments: { [qaSetup.id]: qaDrivers.map((d, i) => ({ driverId: d.id, carId: qaCars[i].id })) } });`);
      await wait(1500);

      // ---- Home ----
      console.log('Home');
      await run(`state.tab = 'home'; await render();`);
      await wait(2500);
      await top();
      await clean('Home');
      await shot('home');

      // ---- the oXigen page ----
      console.log('oXigen');
      await run(`state.tab = 'settings'; state.settingsSub = 'hardware'; state.hwSub = 'oxigen'; await render();`);
      await wait(2000);
      await top();
      await clean('the oXigen page');
      await shot('oxigen');

      // ---- the Race Setup: car control and the race systems ----
      console.log('Race setup');
      await run(`state.tab = 'setup'; state.setupSub = 'racesetups'; await render(); openForm('racesetups', qaSetup);`);
      await wait(1500);
      assert(await toKey('carControl', 140), 'car control in the race setup');
      await clean('the race setup');
      await shot('race-setup');
      await run(`const c = document.getElementById('cancel'); if (c) c.click();`);
      await wait(500);

      // ---- the race: the race screen, Race Control ----
      console.log('The race');
      await run(`
        state.race = { setup: { ...qaSetup, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0 }, track: qaTrack,
          rows: qaDrivers.map((d, i) => ({ driverId: d.id, carId: qaCars[i].id })) };
        state.tab = 'race';
        await render();
        live.actions.start();`);
      for (let t = 0; t < 160 && (await run(`return live.engine().cars.filter(c => c.laps.length >= 4).length;`)) < 9; t++) await wait(250);
      await run(`oxu.port.sim.deslot(3, true);`);
      await wait(2000);
      await run(`oxu.port.sim.deslot(3, false);`);
      for (let t = 0; t < 80 && (await run(`return live.engine().cars.filter(c => c.laps.length >= 6).length;`)) < 9; t++) await wait(250);
      await top();
      await clean('the race screen');
      await shot('race');
      assert(await into('.lc[data-table]', 120), 'the car table');
      await shot('race-control');
      for (let i = 0; i < 480 && (await run(`return live.phase;`)) !== 'review'; i++) await wait(250);
      assert.equal(await run(`return live.phase;`), 'review', 'the race reached its review');
      await run(`live.actions.finalize();`);
      for (let i = 0; i < 60 && (await run(`return (await api.list('sessions')).length;`)) < 4; i++) await wait(250);
      await run(`window.qaSaved = (await api.list('sessions')).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];`);

      // ---- Results ----
      console.log('Results');
      await run(
        `if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; } state.tab = 'database'; state.sub = 'results'; await render();`
      );
      for (let i = 0; i < 40 && !(await run(`return !!document.querySelector('[data-open-race="' + qaSaved.id + '"]');`)); i++)
        await wait(250);
      await wait(1500);
      for (let k = 0; k < 4 && !(await run(`return !!document.querySelector('#subview .rb-race');`)); k++) {
        await run(`const b = document.querySelector('[data-open-race="' + qaSaved.id + '"]'); if (b) b.click();`);
        await wait(2500);
      }
      await top();
      await clean('the results');
      await shot('results');

      // ---- Help ----
      console.log('Help');
      await run(`state.tab = 'settings'; state.settingsSub = 'help'; await render();`);
      await wait(1500);
      await top();
      await clean('Help');
      await shot('help');

      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('README SHOTS PASSED');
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
