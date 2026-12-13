// SlotForge Grid: the real app with the virtual oXigen dongle and the virtual Carrera Control Unit. For each: its page in App Settings ›
// Timing Hardware draws, the virtual device connects and the page says so, it can be the timing hardware in use, and it disconnects; the window
// reports no error. Screenshots go to the folder given as SF_QA_OUT (else .tmp-test/digital-devices-shots).
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/digital-devices-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/digital-devices-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 120000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const shot = async (name: string) => {
      await wait(200);
      fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
    };
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));window.ck=(v,m)=>{if(!v)throw Error(m)};`
      );
      assert.deepEqual(await run(`return Hardware.TIMING.map(t=>t[0]);`), ['none', 'oxigen', 'carrera'], 'both devices registered');
      await run(`state.tab='settings';state.settingsSub='hardware';state.hwSub='overview';await render();`);
      await shot('overview');
      assert(await run(`return ['oxigen','carrera'].every(id=>!!document.querySelector('[data-hd-use="'+id+'"]'));`), 'a card for each device');
      for (const id of ['oxigen', 'carrera']) {
        await run(`state.hwSub='${id}';await render();`);
        await shot(id + '-page');
        const ok = await run(`return await Devices.get('${id}').useVirtual();`);
        assert(ok, id + ': the virtual device connects');
        await wait(2500);
        assert(await run(`return Devices.get('${id}').connected();`), id + ': connected');
        await run(`await setTimingHw('${id}');state.hwSub='${id}';await render();`);
        await wait(1500);
        await shot(id + '-connected');
        assert.equal(await run(`return Hardware.timingChosen(state.settings);`), id, id + ': in use');
        const chip = await run(`return HomeStats.timing(Devices.chipContext(state.settings));`);
        assert.equal(chip.state, 'on', id + ': the status chip is green');
        // the track and the drivers of the checks below
        await run(`
          if (!window.qaTrack) {
            window.qaTrack = await api.add('tracks', { name: 'Digital QA', lanes: 2, cars: 4, length: 12 });
            window.qaDrivers = [];
            for (const n of ['Alex', 'Sam', 'Kim', 'Lee']) {
              qaDrivers.push(await api.add('drivers', { name: n }));
            }
          }`);
        // (pairing.ts) the device's page lists what it sees with the car each one drives
        if (id === 'carrera') assert(await run(`return Devices.get('carrera').simPress(1);`), id + ': a virtual car over the line');
        await wait(1500);
        assert(await run(`return Devices.get('${id}').controllers().length > 0;`), id + ': controllers or cars are seen');
        assert(
          await run(`return /Car 1/.test((document.getElementById('${id === 'oxigen' ? 'ox-cars' : 'cu-cars'}') || {}).innerHTML || '');`),
          id + ': its Controllers / Cars list says which car each one drives'
        );
        // the setup guide's controllers step (a guide at step 3 shows on Home)
        await run(`await api.setSettings({ setupGuide: { v: SetupWizard.VERSION, step: 3, trackId: qaTrack.id } }); state.settings = await api.getSettings(); state.tab = 'home'; await render();`);
        await wait(800);
        await shot(id + '-guide-controllers');
        assert(await run(`return document.querySelectorAll('#wz-pairs [data-pair-addr]').length === 4;`), id + ': the guide pairs the four cars');
        if (id === 'oxigen') {
          // a press pairs: Pair on Car 1, then the button of (virtual) controller 3
          await run(`document.querySelector('[data-pair-press="0"]').click();`);
          await wait(300);
          await shot(id + '-guide-listening');
          assert(await run(`return !!Pairing.listeningFor() && !!document.querySelector('[data-pair-sim="3"]');`), id + ': listening, with the virtual controllers to press');
          await run(`document.querySelector('[data-pair-sim="3"]').click();`);
          for (let t = 0; t < 40 && !(await run(`return (state.settings.controllerPairings || {}).oxigen?.['0'] === 3;`)); t++) await wait(100);
          assert.equal(await run(`return state.settings.controllerPairings.oxigen['0'];`), 3, id + ': controller 3 is paired with Car 1');
        } else {
          // the address list: Car 4 to the pace car and back to Auto
          await run(`const s = document.querySelector('[data-pair-addr="3"]'); s.value = '8'; s.dispatchEvent(new Event('change', { bubbles: true }));`);
          for (let t = 0; t < 40 && !(await run(`return (state.settings.controllerPairings || {}).carrera?.['3'] === 8;`)); t++) await wait(100);
          assert.equal(await run(`return state.settings.controllerPairings.carrera['3'];`), 8, id + ': Car 4 set to address 8');
          await run(`await api.setSettings({ controllerPairings: Pairing.withPair(state.settings, 'carrera', 3, null) }); state.settings = await api.getSettings();`);
        }
        // Home with a race setup: every row has its controller; the two cards of the device
        await run(`
          await api.setSettings({ setupGuide: 'skipped' });
          if (!window.qaSetup) window.qaSetup = await api.add('racesetups', SetupWizard.setupRecord(state.schema, qaTrack.id));
          await api.setSettings({ lastSetupId: qaSetup.id, assignments: { [qaSetup.id]: qaDrivers.map(d => ({ driverId: d.id, carId: '' })) },
            homeGrid: { cols: 2, rows: 1, boards: [{ c: 1, r: 1, w: 1, h: 1, opt: { card: 'controllers' } }, { c: 2, r: 1, w: 1, h: 1, opt: { card: 'device' } }] } });
          state.settings = await api.getSettings(); state.tab = 'home'; await render();`);
        await wait(1200);
        await shot(id + '-home');
        assert.equal(await run(`return document.querySelectorAll('#hmc-start [data-pair-addr]').length;`), 4, id + ': a controller on every row of Home');
        assert(await run(`return /Controllers &amp; batteries|Controllers & batteries/.test(document.getElementById('homegrid').innerHTML) && /Car 1 · Alex/.test(document.getElementById('homegrid').innerHTML);`), id + ': the Controllers & batteries card');
        // a race of four cars with the device: the laps come from the virtual device, with the time it measured
        await run(`
          if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
          state.race = { setup: { name: 'QA ${id}', sessionType: 'race', laps: 50, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0, layout: '' },
            track: qaTrack, rows: qaDrivers.map(d => ({ driverId: d.id, carId: '' })) };
          state.tab = 'race';
          await render();
          live.actions.start();`);
        // (pairing.ts) every car got the address of its slot; on the oXigen Car 1 was paired with controller 3 by a press (above)
        const addrs = await run(`return live.engine().cars.map(c => c.address ?? null);`);
        assert.deepEqual(addrs, id === 'oxigen' ? [3, 2, null, 4] : [1, 2, 3, 4], id + ': the addresses of the cars');
        let laps = 0;
        for (let t = 0; t < 60 && laps < 4; t++) {
          await wait(500);
          laps = await run(`return live.engine().cars.reduce((n, c) => n + c.laps.length, 0);`);
        }
        await shot(id + '-race');
        const phase = await run(`return live.phase;`);
        assert(laps >= 4, id + ': laps arrived in the race (' + laps + ' laps, phase ' + phase + ')');
        assert(await run(`return live.engine().cars.some(c => c.laps.some(ms => ms > 1000 && ms < 30000));`), id + ': the lap times are believable');
        if (id === 'carrera') {
          // (phase 7) the position tower of the virtual Control Unit shows the race: the leader's lap and a position for every car
          let tower: { lap: number | null; positions: Record<string, number> } = { lap: null, positions: {} };
          // (C13) the Control Unit also sends its own rank words, also for the cars 5/6 it saw before the mask went out after GO: the race's
          // four addresses carry P1-P4
          const mine = (x: typeof tower) => [1, 2, 3, 4].map(a => x.positions[a]).sort();
          for (let t = 0; t < 40 && !(tower.lap && mine(tower).join() === '1,2,3,4'); t++) {
            await wait(250);
            tower = await run(`return CarreraUi.sim.tower;`);
          }
          assert(tower.lap && tower.lap > 0, id + ': the lap display shows the leader lap (' + JSON.stringify(tower) + ')');
          assert.deepEqual(mine(tower), [1, 2, 3, 4], id + ': the tower shows P1-P4 for the race\'s cars');
          assert.match(await run(`return CarreraUi.programBlocked();`), /A race is on/, id + ': no car programming during a race');
        }
        // the race ends as a race does: stopped, reviewed and saved (so it is not open any more)
        await run(`live.actions.stop(true);`);
        for (let i = 0; i < 100 && !(await run(`return live.phase === 'review';`)); i++) await wait(50);
        await run(`live.actions.finalize();`);
        for (let i = 0; i < 100 && (await run(`return !!live && live.alive && ['review','running','paused'].includes(live.phase);`)); i++) await wait(50);
        await wait(500);
        if (id === 'oxigen') {
          // (phase 7) a practice with a Pacer ghost on controller 4: its laps reach the ghost, never a driver, and the race screen shows it
          await run(`
            if (live && live.leave) { live.leave(); live.alive = false; }
            state.race = { setup: { name: 'QA ghost', sessionType: 'practice', ghost: 'pacer', ghostLap: 6, ghostCar: 'device', ghostId: 4, ghostSafe: 64, firstLap: 'count', lightsMin: 0, lightsMax: 0, layout: '' },
              track: qaTrack, rows: qaDrivers.slice(0, 2).map(d => ({ driverId: d.id, carId: '' })) };
            state.tab = 'race';
            await render();
            live.actions.start();`);
          let ghostLaps = 0;
          for (let t = 0; t < 60 && ghostLaps < 1; t++) {
            await wait(500);
            ghostLaps = await run(`return (live.engine().rivals || []).filter(c => c.ghost).reduce((n, c) => n + c.laps.length, 0);`);
          }
          await shot('oxigen-ghost');
          assert(ghostLaps >= 1, 'oxigen: the ghost controller laps for the ghost');
          assert.equal(await run(`return live.engine().cars.length;`), 2, 'oxigen: the ghost is not a car of the race');
          assert(await run(`return /Ghost car/.test((document.getElementById('vr-live') || {}).innerHTML || '');`), 'oxigen: the race screen shows the ghost');
          await run(`live.actions.stop(true);`);
          for (let i = 0; i < 100 && !(await run(`return live.phase === 'review';`)); i++) await wait(50);
          await run(`live.actions.finalize();`);
          for (let i = 0; i < 100 && (await run(`return !!live && live.alive && ['review','running','paused'].includes(live.phase);`)); i++) await wait(50);
          await wait(500);
        }
        await run(`if (live && live.leave) { live.leave(); live.alive = false; } state.race = null; state.tab = 'settings'; state.settingsSub = 'hardware'; state.hwSub = '${id}'; await render();`);
        if (id === 'carrera') {
          // (phase 7) out of the race a car can be programmed: the virtual Control Unit takes speed, brake and tank for car 2
          assert.equal(await run(`return CarreraUi.programBlocked();`), '', id + ': programming allowed out of a race');
          const res = await run(`return await CarreraUi.program(2, { speed: 12, brake: 7, tank: 9 });`);
          assert(res.ok, id + ': programmed (' + JSON.stringify(res) + ')');
          assert.deepEqual(await run(`return CarreraUi.sim.programmed[2];`), { speed: 12, brake: 7, tank: 9 }, id + ': the virtual CU recorded it');
          assert.deepEqual(await run(`return CarreraUi.sim.violations;`), [], id + ': nothing off the allow-list');
        }
        await run(`await Devices.get('${id}').close();`);
        await wait(800);
        assert(!(await run(`return Devices.get('${id}').connected();`)), id + ': disconnected');
      }
      await run(`await setTimingHw('none');`);
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('DIGITAL DEVICES PASSED: both pages draw, both virtual devices connect, are in use, show green and disconnect; no window errors.');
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
