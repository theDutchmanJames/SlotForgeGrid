// SlotForge Grid, oXigen (docs/previews/oxigen-on-the-track.html, options 1A and 2A and section 3): the real app on the virtual dongle.
// - the setup guide's controllers step: "On the track" in the step bar, the controllers that are switched on as chips (no Pair)
// - Home "On the track" with 3 controllers: cards for controllers 1 and 4 (named) and 7 (New); a press of the round button of 4 lights its card
// - a race: every controller that is on races (Car N is controller N); controller 5 is switched on during the race with a lap total of 30 and
//   joins, counted from its first crossing; the Race Director names its driver; the review and the saved result know the lap it joined
// - Home with 12 controllers: a table, a row each
// Off-screen only: NODE_OPTIONS="--require <worktree>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron
// tools/qa/oxigen-join-electron.cts. Screenshots go to SF_QA_OUT (else .tmp-test/oxigen-join-shots).
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/oxigen-join-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/oxigen-join-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 300000).unref();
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
      // a 2-lane track without "Cars that race at once" and four drivers; the virtual dongle with controllers 1, 4 and 7 switched on
      await run(`
        window.qaTrack = await api.add('tracks', { name: 'Club track', lanes: 2, length: 14 });
        window.qaDrivers = [];
        for (const n of ['Anna', 'Ben', 'Cleo', 'Dan']) qaDrivers.push(await api.add('drivers', { name: n }));
        await setTimingHw('oxigen');
        await oxOpen(OxigenSim.createSim({ cars: [{ id: 1, lapMs: 3200, noise: 60 }, { id: 4, lapMs: 3400, noise: 60 }, { id: 7, lapMs: 3600, noise: 60 }] }).asPort(), 'Virtual oXigen dongle', true);
        await api.setSettings({ setupGuide: { v: SetupWizard.VERSION, step: 3, trackId: qaTrack.id } });
        state.settings = await api.getSettings(); state.tab = 'home'; await render();`);
      assert(await until(`return Devices.get('oxigen').connected() && Devices.get('oxigen').controllers().filter(c => c.online).length === 3;`), 'the virtual dongle reports 3 controllers');
      await run(`state.tab = 'home'; await render();`);
      await wait(1500);
      // ---- the setup guide's controllers step ----
      await shot('1-guide-on-the-track');
      assert(await run(`return /3. On the track/.test(document.querySelector('.wz-steps').textContent) && !/Controllers/.test(document.querySelector('.wz-steps').textContent);`), 'the step bar says On the track');
      assert(await run(`return /Switch each controller on/.test(document.body.innerText) && !document.querySelector('#wz-pairs') && !document.querySelector('[data-pair-press]');`), 'the step says to switch the controllers on; no Pair');
      assert(await run(`return document.querySelectorAll('#wz-oxseen .cu-chip').length === 3;`), 'the three controllers that are on show');
      // ---- 1A: Home with 3 controllers ----
      await run(`
        window.qaSetup = await api.add('racesetups', { ...SetupWizard.setupRecord(state.schema, qaTrack.id), name: 'Club race', laps: 60 });
        await api.setSettings({ setupGuide: 'skipped', lastSetupId: qaSetup.id, oxControllers: { '1': { driverId: qaDrivers[0].id, level: 'pro' }, '4': { driverId: qaDrivers[1].id } } });
        state.settings = await api.getSettings(); state.tab = 'home'; homeLists = null; await render();`);
      await wait(1200);
      assert.equal(await run(`return document.querySelectorAll('#cu-ontrack .cu-card').length;`), 3, 'three cards: 1, 4 and 7');
      assert(await run(`return /New/.test(document.querySelector('[data-cu-card="7"]').innerText) && /Races as Controller 7/.test(document.querySelector('[data-cu-card="7"]').innerText);`), 'controller 7 is New');
      assert(await run(`return document.querySelector('[data-cu-card="1"] [data-cu-k="level"]').value === 'pro';`), 'controller 1 keeps its level');
      assert(await run(`return !document.querySelector('#hmc-start [data-pair-addr]') && !document.querySelector('[data-pair-press]');`), 'no pairing on this Home');
      // the round button of controller 4: its card lights up
      await run(`oxu.port.sim.press(4, 'round', 700);`);
      assert(await until(`return document.querySelector('[data-cu-card="4"]').classList.contains('flash');`, 5000), 'a press lights the card');
      await shot('2-home-3-controllers');
      assert(await run(`return /button pressed/.test(document.querySelector('[data-cu-card="4"]').innerText);`), 'it says so');
      assert(await run(`return !document.getElementById('start').disabled;`), 'Start race is ready');
      // ---- 2A and section 3: the race; controller 5 is switched on during it with a lap total of 30 ----
      await run(`document.getElementById('start').click();`);
      assert(await until(`return typeof live !== 'undefined' && !!live && state.tab === 'race';`, 15000), 'the race opened');
      assert.deepEqual(await run(`return live.engine().cars.map(c => [c.address, c.lane, c.driverName]);`), [
        [1, 0, 'Anna'],
        [4, 3, 'Ben'],
        [7, 6, 'Controller 7']
      ], 'every controller that is on races; Car N is controller N; one without a driver races as Controller N');
      assert.equal(await run(`return live.engine().cars[0].ccLevel && live.engine().cars[0].ccLevel.key;`), 'pro', 'the level picked on Home');
      await run(`live.actions.start();`);
      assert(await until(`return live.phase === 'running' && live.engine().cars.some(c => c.laps.length >= 2);`, 60000), 'the race runs, laps count');
      await run(`oxu.port.sim.switchOn(5, { laps: 30, lapMs: 3000, noise: 60 });`);
      assert(await until(`return live.engine().cars.some(c => c.address === 5 && c.laps.length >= 2);`, 40000), 'controller 5 joined and is timed');
      await wait(1200);
      await shot('3-race-joined');
      const joined = await run(`const c = live.engine().cars.find(c => c.address === 5); return { name: c.driverName, lap: c.joined && c.joined.lap, lane: c.lane, laps: c.laps.length };`);
      assert.equal(joined.name, 'Controller 5');
      assert(joined.lap >= 2, 'it keeps the lap it joined on: ' + joined.lap);
      assert.equal(joined.lane, 4, 'Car 5');
      assert(joined.laps <= 4, 'counted from its first crossing, not from the total of 30: ' + joined.laps);
      assert(await run(`return /Joined lap/.test(document.getElementById('joincard').textContent) && /Controller 5 joined on lap/.test(document.getElementById('joincard').textContent);`), 'the join card shows');
      assert(!(await run(`return /no car in this race is paired/.test(document.body.innerText);`)), 'no lap was dropped');
      const rows = await run(`const vis = n => n.el.isConnected && n.el.style.visibility !== 'hidden' && n.el.getBoundingClientRect().height > 0;
        return { names: live.nodes.filter(n => n.w.type === 'name' && vis(n)).map(n => n.w.lane), cars: live.engine().cars.map(c => c.lane) };`);
      assert.deepEqual([...rows.names].sort(), [...rows.cars].sort(), 'a name row for each car of the race: ' + JSON.stringify(rows));
      // the Race Director names it: Cleo
      await run(`const s = document.querySelector('[data-join-driver]'); s.value = qaDrivers[2].id; document.querySelector('[data-join-name]').click();`);
      assert(await until(`return live.engine().cars.find(c => c.address === 5).driverName === 'Cleo';`, 5000), 'named Cleo');
      await wait(800);
      await shot('3-race-named');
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
      const mem = await run(`return state.settings.oxControllers;`);
      assert.equal(mem['5'] && mem['5'].driverId, await run(`return qaDrivers[2].id;`), 'controller 5 is remembered as Cleo');
      // ---- Home with 12 controllers: the table ----
      await run(`if (live && live.leave) { live.leave(); live.alive = false; } state.race = null;
        for (const id of [2, 3, 6, 8, 9, 10, 11, 12]) oxu.port.sim.switchOn(id, { lapMs: 60000 });`);
      assert(await until(`return Devices.get('oxigen').controllers().filter(c => c.online).length === 12;`), '12 controllers on');
      await run(`state.tab = 'home'; homeLists = null; await render();`);
      await wait(1500);
      await run(`oxu.port.sim.press(9, 'round', 700);`);
      assert(await until(`return !!document.querySelector('tr.flash[data-cu-row="9"]');`, 5000), 'a press lights its row');
      await shot('4-home-12-controllers');
      assert.equal(await run(`return document.querySelectorAll('#cu-ontrack .ot-table tbody tr').length;`), 12, 'a table, a row each');
      assert.equal(await run(`return document.querySelectorAll('#cu-ontrack .cu-card').length;`), 0, 'no cards');
      assert(await run(`return /Cleo/.test(document.querySelector('[data-cu-row="5"] [data-cu-k="driverId"]').selectedOptions[0].textContent);`), 'controller 5 offers Cleo again');
      // Leave out: controller 12 stays off Home while it reports (all the time); its row comes back when it is switched off and on again
      await run(`document.querySelector('[data-cu-out="12"]').click();`);
      assert(await until(`return !document.querySelector('[data-cu-row="12"]') && document.querySelectorAll('#cu-ontrack .ot-table tbody tr').length === 11;`, 5000), 'left out');
      await wait(2500);
      assert(!(await run(`return !!document.querySelector('[data-cu-row="12"]');`)), 'it stays out while it reports');
      await run(`oxu.port.sim.switchOff(12);`);
      assert(await until(`return !Devices.get('oxigen').controllers().find(c => c.address === 12).online;`, 25000), 'switched off (15 s without a record)');
      await wait(1500); // (Home looks once a second: it sees the controller off)
      await run(`oxu.port.sim.switchOn(12);`);
      assert(await until(`return !!document.querySelector('[data-cu-row="12"]');`, 8000), 'back when it is switched on again');
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('OXIGEN JOIN PASSED: ' + JSON.stringify({ joined, saved }));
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
