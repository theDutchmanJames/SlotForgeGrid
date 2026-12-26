// SlotForge Grid: fuel, tyre changes and off-tracks on the race screen by themselves, the Race Director's ticks, the radio link and the firmware
// (renderer/raceextras.ts), in the real app on the virtual oXigen dongle, with 4 cars and with 12 (QA_MANY=1), and on the
// virtual Control Unit (QA_CARRERA=1). Screenshots: .tmp-test/race-extras-shots.
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = path.resolve(__dirname, '../../.tmp-test/race-extras-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/race-extras-' + process.pid));
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 150000).unref();
let done = false,
  second: Electron.BrowserWindow | null = null;
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  win.webContents.setAudioMuted(true);
  win.webContents.on('did-finish-load', async () => {
    if (win.webContents.getURL().endsWith('#live')) {
      second = win;
      return;
    }
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string, w = win) => w.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const until = async (code: string, ms = 10000, w = win) => {
      for (let t = 0; t < ms; t += 150) {
        if (await run(code, w)) return true;
        await wait(150);
      }
      return false;
    };
    const shot = async (name: string, w = win) => {
      await wait(300);
      fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG());
    };
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(800);
      // ---- Carrera with real fuel on the Control Unit (mode bit 2): Fuel and Tyres on the built-in screen, no Off-tracks ----
      if (process.env.QA_CARRERA) {
        await run(`
          window.qaErrors = []; addEventListener('error', e => qaErrors.push(e.message)); addEventListener('unhandledrejection', e => qaErrors.push(String(e.reason)));
          window.qaDrivers = []; for (const n of ['Anna', 'Ben', 'Cleo', 'Dirk', 'Eva', 'Finn']) qaDrivers.push(await api.add('drivers', { name: n }));
          window.qaTrack = await api.add('tracks', { name: 'Carrera QA', lanes: 2, cars: 6, length: 12 });
          state.settings = await api.setSettings({ setupGuide: 'skipped', cuOptions: { fuelSource: 'cu', fill: 'new', startWait: false } });
          await Devices.get('carrera').useVirtual();`);
        await wait(1500);
        await run(`
          CarreraUi.sim.setMode(6); await setTimingHw('carrera'); state.settings = await api.getSettings();`);
        assert(await until(`return ((CarreraUi.link.status?.mode ?? 0) & 3) === 2;`), 'real fuel only');
        await run(`
          state.race = { setup: { name: 'Club night', sessionType: 'race', laps: 40, endRule: 'all', firstLap: 'count', tyreChanges: 2 }, track: qaTrack, rows: qaDrivers.map(d => ({ driverId: d.id, carId: '' })) };
          state.tab = 'race'; await render(); live.actions.start();`);
        assert(
          await until(`return live.phase === 'running' && live.engine().cars.every(c => c.laps.length >= 1);`, 60000),
          'the race runs'
        );
        assert.deepEqual(await run(`return Object.keys(live.engine().cars[0].rx).filter(k => k !== 'low').sort();`), ['f', 't']);
        assert.equal(await run(`return document.querySelectorAll('.rx-fuel').length >= 6;`), true, 'the fuel column');
        await run(`document.querySelector('[data-rx-tyre="0"]').click();`);
        await wait(500);
        await shot('carrera');
        assert.deepEqual(await run(`return qaErrors;`), []);
        return app.exit(0);
      }
      const cast = process.env.QA_MANY ? Array.from({ length: 12 }, (_, k) => k + 1) : [1, 4, 12, 39];
      await run(`
        window.qaErrors = []; addEventListener('error', e => qaErrors.push(e.message)); addEventListener('unhandledrejection', e => qaErrors.push(String(e.reason)));
        window.qaBeeps = 0; const vs = RaceExtras.voidSound; RaceExtras.voidSound = v => { qaBeeps++; vs(v); };
        const ids = ${JSON.stringify(cast)}, names = ['Anna','Ben','Cleo','Dirk','Eva','Finn','Gina','Hugo','Iris','Jan','Kim','Leo'];
        window.qaDrivers = []; for (const k in ids) qaDrivers.push(await api.add('drivers', { name: names[k] }));
        window.qaTrack = await api.add('tracks', { name: 'Club track', lanes: 2, length: 14 });
        const fuel = await api.add('fuelrules', { name: 'Short tank', tank: 12, perLap: 2, rate: 5, empty: 'stop' });
        await setTimingHw('oxigen');
        await oxOpen(OxigenSim.createSim({ cars: ids.map((id, k) => ({ id, lapMs: 2600 + 60 * k, noise: 60 })) }).asPort(), 'Virtual oXigen dongle', true);
        window.qaSetup = await api.add('racesetups', { ...SetupWizard.setupRecord(state.schema, qaTrack.id), name: 'Club race', laps: 14, audioSet: '', fuelRules: fuel.id, tyreChanges: 1 });
        await api.setSettings({ setupGuide: 'skipped', lastSetupId: qaSetup.id, oxControllers: Object.fromEntries(ids.map((id, k) => [id, { driverId: qaDrivers[k].id }])) });
        state.settings = await api.getSettings(); state.tab = 'home'; homeLists = null; await render();`);
      assert(
        await until(`return !!document.getElementById('start') && !document.getElementById('start').disabled;`),
        'Start race is ready'
      );
      await wait(1200);
      await run(`document.getElementById('start').click();`);
      assert(await until(`return typeof live !== 'undefined' && !!live && state.tab === 'race';`, 15000), 'the race opened');
      await run(`live.actions.start(); window.qaSim = oxu.port.sim; api.liveOpen();`);
      assert(await until(`return live.phase === 'running' && live.engine().cars.every(c => c.laps.length >= 2);`, 40000), 'the race runs');
      // ---- an off-track, a lost link; what an off-track does to the radio does not count ----
      await run(`qaSim.deslot(4); qaSim.reset(4); qaSim.link(4);`);
      await wait(900);
      await run(`qaSim.deslot(4, false); qaSim.link(1);`);
      assert(await until(`return live.engine().cars.find(c => c.lane === 3).rx.o === 1;`, 5000), 'the off-track is counted');
      await run(`document.querySelector('#rcrx summary').click();`);
      assert(
        await until(`return /1 car to check/.test(document.getElementById('rcrx').innerText);`, 5000),
        'one car to check: ' + (await run(`return document.getElementById('rcrx').innerText;`))
      );
      await run(`document.querySelector('#rcrx summary').focus(); document.querySelector('#rcrx summary').click();`);
      assert.equal(
        await run(`return document.activeElement.tagName + (document.querySelector('#rcrx details').open ? ' open' : ' closed');`),
        'SUMMARY closed',
        'the focus stays'
      );
      await run(`document.querySelector('#rcrx summary').click();`);
      // ---- the tick ----
      await run(`document.querySelector('[data-rx-tyre="0"]').click();`);
      assert(await until(`return live.engine().cars[0].rx.t[0] === 1;`, 3000), 'ticked');
      const cells = `return [...document.querySelectorAll('.rx-fuel,.rx-ok,.rx-todo')].filter(x => x.getClientRects().length && !x.closest('#rcrx')).length;`;
      assert((await run(cells)) >= 2 * cast.length, 'the race screen shows them: ' + (await run(cells)));
      await shot((process.env.QA_MANY ? 'many-' : '') + '1-race-control');
      assert(second, 'the second screen');
      second!.setContentSize(1280, 720);
      await run(`(document.querySelector('[data-go="board"]') || document.querySelector('[data-go="timing"]'))?.click();`, second!);
      assert(
        await until(`return document.querySelectorAll('.rx-fuel').length >= ${cast.length};`, 5000, second!),
        'the second screen shows them'
      );
      await wait(800);
      await shot((process.env.QA_MANY ? 'many-' : '') + '2-second-screen', second!);
      await run(`document.getElementById('rcrx').scrollIntoView({ block: 'start' });`);
      win.setContentSize(1024, 768);
      await wait(500);
      await shot((process.env.QA_MANY ? 'many-' : '') + '3-narrow');
      assert(await run(`return document.documentElement.scrollWidth <= document.documentElement.clientWidth;`), 'no sideways scrolling');
      win.setContentSize(1440, 1000);
      // ---- an empty tank: the laps stop, each gives the sound ----
      assert(await until(`return live.engine().cars[0].outOfFuel && qaBeeps >= 2;`, 40000), 'laps that do not count are heard');
      assert.equal(await run(`return live.engine().cars[0].laps.length;`), 6);
      await run(`scrollTo(0, 0);`);
      await shot((process.env.QA_MANY ? 'many-' : '') + '4-empty');
      await run(`live.actions.stop(true);`);
      assert(
        await until(`return /not made the tyre change/.test(document.getElementById('finishreview')?.innerText || '');`, 8000),
        'the final check names who did not change tyres'
      );
      await shot((process.env.QA_MANY ? 'many-' : '') + '5-final');
      await run(`document.querySelector('[data-rx-late="1"]').click();`);
      assert(
        await until(
          `return live.engine().cars[1].tyTicks === 1 && !document.querySelector('[data-rx-late="1"]') && !!document.querySelector('[data-rx-late="2"]');`,
          5000
        ),
        'a forgotten tick after the finish'
      );
      assert.deepEqual(await run(`return qaErrors;`), []);
      app.exit(0);
    } catch (e) {
      console.error((e as Error).stack || e);
      await shot('failed').catch(() => {});
      app.exit(1);
    }
  });
});
require('../../main');
