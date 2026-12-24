// SlotForge Grid, Carrera (docs/previews/carrera-connect-and-join.html, options A): the real app on the virtual Control Unit.
// - the setup guide's Connect card: the question, nothing found (checklist, Try again, Choose it myself), connected with the firmware
// - the device page's Connect card
// - Home "On the track" on a 2-lane track without "Cars that race at once": a card for addresses 1 and 3 (named), 5 (New), chips for the rest
// - a race: no ignore mask; address 4 hops in during the race and joins (Joined lap K); the Race Director names its driver on its card;
//   the review and the saved results know the lap it joined
// Off-screen only: NODE_OPTIONS="--require <worktree>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron
// tools/qa/carrera-join-electron.cts. Screenshots go to SF_QA_OUT (else .tmp-test/carrera-join-shots).
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/carrera-join-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/carrera-join-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 240000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const shot = async (name: string) => {
      await wait(300);
      fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
    };
    const until = async (code: string, ms = 30000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await run(code)) return true;
        await wait(250);
      }
      return false;
    };
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      // a 2-lane track without "Cars that race at once" (the race-night test) and three drivers
      await run(`
        window.qaTrack = await api.add('tracks', { name: 'Club track', lanes: 2, length: 14 });
        window.qaDrivers = [];
        for (const n of ['Anna', 'Ben', 'Cleo']) qaDrivers.push(await api.add('drivers', { name: n }));
        await setTimingHw('carrera');
        await api.setSettings({ setupGuide: { v: SetupWizard.VERSION, step: 2, trackId: qaTrack.id } });
        state.settings = await api.getSettings(); state.tab = 'home'; await render();`);
      await wait(600);
      // ---- 1A: the Connect card in the guide ----
      await shot('1-guide-connect');
      assert(await run(`return /3. On the track/.test(document.querySelector('.wz-steps').textContent) && !/Controllers/.test(document.querySelector('.wz-steps').textContent);`), 'the step bar names the cars on the track');
      assert(await run(`return !!document.querySelector('[data-cu-connect="guide"]');`), 'the guide shows the Connect card');
      assert(await run(`return /How is the Control Unit connected/.test(document.body.innerText);`), 'it asks how');
      assert(!(await run(`return /Choose its port/.test(document.body.innerText);`)), 'no "Choose its port" any more');
      // Bluetooth chosen, then nothing found (a stand-in scan that finds nothing)
      await run(`const r = document.querySelector('input[name="cu-how"][value="ble"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));`);
      await until(`return (state.settings.cuOptions || {}).link === 'ble';`, 5000);
      await run(`await CarreraUi.findConnect({ bluetooth: { requestDevice: async () => { throw Object.assign(new Error('none'), { name: 'NotFoundError' }); } } });`);
      await shot('1-guide-none-bluetooth');
      assert(await run(`return /No Control Unit found over Bluetooth/.test(document.body.innerText) && /Choose it myself/.test(document.body.innerText);`), 'nothing found: the checklist');
      // a virtual one: connected, with the firmware
      await run(`document.querySelector('[data-cu-c="virtual"]').click();`);
      assert(await until(`return Devices.get('carrera').connected();`), 'the virtual Control Unit connects');
      await run(`CarreraUi.sim.setCars([{ address: 1, lapMs: 5200, noise: 60 }, { address: 3, lapMs: 5500, noise: 60 }]);`);
      await wait(800);
      await shot('1-guide-connected');
      assert(await run(`return /Connected: the virtual Control Unit, firmware/.test(document.body.innerText);`), 'connected, with the firmware');
      // the device page's Connect card
      await run(`await api.setSettings({ setupGuide: 'skipped' }); state.settings = await api.getSettings(); state.tab='settings'; state.settingsSub='hardware'; state.hwSub='carrera'; await render();`);
      await wait(800);
      await shot('1-device-page');
      assert(await run(`return !!document.querySelector('[data-cu-connect="page"]');`), 'the device page has the Connect card');
      // ---- 2A: Home "On the track" ----
      await run(`
        window.qaSetup = await api.add('racesetups', { ...SetupWizard.setupRecord(state.schema, qaTrack.id), name: 'Club race', laps: 40 });
        await api.setSettings({ lastSetupId: qaSetup.id, cuAddresses: { '1': { driverId: qaDrivers[0].id }, '3': { driverId: qaDrivers[1].id } } });
        state.settings = await api.getSettings(); state.tab = 'home'; await render();`);
      assert(await until(`return [1, 3].every(a => Devices.get('carrera').controllers().some(c => c.address === a));`), 'addresses 1 and 3 seen');
      // address 5 hops on the track before the race
      await run(`CarreraUi.sim.setCars([{ address: 1, lapMs: 5200, noise: 60 }, { address: 3, lapMs: 5500, noise: 60 }, { address: 5, lapMs: 5800, noise: 60 }]);`);
      assert(await until(`return Devices.get('carrera').controllers().some(c => c.address === 5);`), 'address 5 seen');
      await run(`homeLists = null; await render();`);
      await wait(1200);
      await shot('2-home-on-the-track');
      assert.equal(await run(`return document.querySelectorAll('#cu-ontrack .cu-card').length;`), 3, 'three cards: 1, 3 and 5');
      assert(await run(`return /New/.test(document.querySelector('[data-cu-card="5"]').innerText);`), 'address 5 is New');
      assert(await run(`return !!document.querySelector('[data-cu-prep="2"]') && !!document.querySelector('[data-cu-prep="4"]');`), 'chips for 2, 4 and 6');
      assert(await run(`return !document.getElementById('start').disabled;`), 'Start race is ready');
      // ---- 3A: the race; address 4 hops in ----
      await run(`document.getElementById('start').click();`);
      assert(await until(`return typeof live !== 'undefined' && !!live && state.tab === 'race';`, 15000), 'the race opened');
      assert.deepEqual(await run(`return live.engine().cars.map(c => [c.address, c.lane, c.driverName]);`), [
        [1, 0, 'Anna'],
        [3, 2, 'Ben'],
        [5, 4, 'Address 5']
      ], 'Car N on address N; a car without a driver races as its address');
      // the start waits at all red: Race Control says so, with a Go button
      await run(`live.actions.start();`);
      assert(await until(`return /place the cars/i.test(document.getElementById('rcbar').innerText);`, 20000), 'the start waits for Go');
      await shot('4-start-waits');
      assert.equal(await run(`return live.phase;`), 'countdown');
      assert.match(await run(`return document.querySelector('#rcbar [data-rc="start"]').innerText.trim();`), /^go/i);
      await run(`document.querySelector('#rcbar [data-rc="start"]').click();`);
      assert(await until(`return live.phase === 'running' && live.engine().cars.some(c => c.laps.length >= 2);`, 60000), 'the race runs, laps count');
      await run(`CarreraUi.sim.setCars([{ address: 1, lapMs: 5200, noise: 60 }, { address: 3, lapMs: 5500, noise: 60 }, { address: 5, lapMs: 5800, noise: 60 }, { address: 4, lapMs: 4900, noise: 60 }]);`);
      assert(await until(`return live.engine().cars.some(c => c.address === 4 && c.laps.length >= 1);`, 30000), 'address 4 joined and is timed');
      await wait(1200);
      await shot('3-race-joined');
      const joined = await run(`const c = live.engine().cars.find(c => c.address === 4); return { name: c.driverName, lap: c.joined && c.joined.lap, lane: c.lane };`);
      assert.equal(joined.name, 'Address 4');
      assert(joined.lap >= 2, 'it keeps the lap it joined on: ' + joined.lap);
      assert.equal(joined.lane, 3, 'Car 4');
      assert(await run(`return /Joined lap/.test(document.getElementById('joincard').textContent);`), 'the join card shows');
      // the race screen: a row for each car of the race, none for an address without a car
      const rows = await run(`const vis = n => n.el.isConnected && n.el.style.visibility !== 'hidden' && n.el.getBoundingClientRect().height > 0;
        return { names: live.nodes.filter(n => n.w.type === 'name' && vis(n)).map(n => n.w.lane), empty: live.nodes.filter(n => n.w.lane != null && vis(n) && !live.engine().cars.some(c => c.lane === n.w.lane)).length, cars: live.engine().cars.map(c => c.lane) };`);
      assert.deepEqual([...rows.names].sort(), [...rows.cars].sort(), 'a name row for each car: ' + JSON.stringify(rows));
      assert.equal(rows.empty, 0, 'no widget drawn for a slot without a car');
      const log = await run(`return CarreraUi.link.lines.join('\\n');`);
      assert(!/-> +:/.test(log), 'no ignore mask was sent');
      // the Race Director names it: Cleo
      await run(`const s = document.querySelector('[data-join-driver]'); s.value = qaDrivers[2].id; document.querySelector('[data-join-name]').click();`);
      assert(await until(`return live.engine().cars.find(c => c.address === 4).driverName === 'Cleo';`, 5000), 'named Cleo');
      await wait(800);
      await shot('3-race-named');
      // the review and the saved result
      await run(`live.actions.stop(true);`);
      assert(await until(`return live.phase === 'review';`, 10000), 'in review');
      await wait(800);
      await shot('3-review');
      await run(`live.actions.finalize();`);
      assert(await until(`return !live || !live.alive || live.phase === 'finished';`, 15000), 'saved');
      await wait(1500);
      await shot('3-saved');
      const saved = await run(`const s = (await api.list('sessions')).at(-1); return s ? s.standings.map(x => [x.driverName, x.joinedLap || null]) : null;`);
      assert(saved && saved.some((x: [string, number | null]) => x[0] === 'Cleo' && Number(x[1]) >= 2), 'the result keeps the lap it joined: ' + JSON.stringify(saved));
      assert.deepEqual(await run(`return CarreraUi.sim.violations;`), [], 'nothing off the allow-list');
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('CARRERA JOIN PASSED: ' + JSON.stringify({ joined, saved }));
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
