// SlotForge Grid, Scalextric Pro (ARC Pro) (docs/previews/arc-pro-in-grid.html: 1B, 2, 3B, 4A, 5, 6): the real app on the virtual powerbase.
// - the setup guide's Connect card (three steps, Connect, a virtual one), then connected with the firmware and the controllers that are on
// - the device page: the Connect card, the pit lane, the car ID tool, the capture log
// - Home "On the track": a card per car ID whose controller is on
// - a race: laps from the simulated Slot packets with the powerbase's lap times; a pit stop in the pit zone; Stop all cars (state 4); a lost
//   link: the red banner, the race paused, the reconnect stops the cars first (state 3 with every power 0, then state 4) and the race stays
//   paused; a lap that may have been missed: the "Missed lap?" flag and Race Control's card, and Add the missed lap gives the lap
// Off-screen only: NODE_OPTIONS="--require <worktree>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron
// tools/qa/arcpro-electron.cts. Screenshots go to SF_QA_OUT (else .tmp-test/arcpro-shots).
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/arcpro-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/arcpro-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 360000).unref();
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
    const states = () => run(`return ArcUi.sim.writes.map(w => w[0]);`) as Promise<number[]>;
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      await run(`
        window.qaTrack = await api.add('tracks', { name: 'Club track', lanes: 2, length: 14 });
        window.qaDrivers = [];
        for (const n of ['Anna', 'Ben', 'Cleo', 'Dan']) qaDrivers.push(await api.add('drivers', { name: n }));
        await setTimingHw('arcpro');
        await api.setSettings({ setupGuide: { v: SetupWizard.VERSION, step: 2, trackId: qaTrack.id } });
        state.settings = await api.getSettings(); state.tab = 'home'; await render();`);
      await wait(600);
      // ---- 1B: the guide's Connect card ----
      assert(await run(`return Hardware.TIMING.some(t => t[0] === 'arcpro' && t[1] === 'Scalextric Pro (ARC Pro)');`), 'a timing choice');
      assert(await run(`return !!document.querySelector('[data-arc-connect="guide"]');`), 'the guide shows the Connect card');
      const steps = await run(`return document.querySelector('[data-arc-connect="guide"]').innerText;`);
      assert(
        /Switch it on, in digital mode/.test(steps) &&
          /Close the Scalextric app/.test(steps) &&
          /switch the power off at the powerbase/.test(steps),
        'the three steps: ' + steps
      );
      assert(
        !/I know where/.test(steps) && !(await run(`return !!document.querySelector('[data-arc-connect] input[type=checkbox]');`)),
        'no tick box'
      );
      assert(/No track at hand: a virtual one/.test(steps), 'a virtual one is offered');
      assert(
        await run(`return /3. On the track/.test(document.querySelector('.wz-steps').textContent);`),
        'the step bar names the cars on the track'
      );
      await shot('1-guide-connect');
      // refused: analogue mode, an ARC Air (a stand-in Bluetooth that answers with them)
      const refused = await run(`
        const sim = ArcSim.createSim({ digital: false, cars: [{}] });
        const dev = ArcBle.fakeDevice(sim);
        await ArcUi.findConnect({ bluetooth: { requestDevice: async () => dev } });
        const a = document.querySelector('[data-arc-connect="guide"]').innerText;
        const sim2 = ArcSim.createSim({ model: 'Scalextric ARC AIR', cars: [{}] });
        const t = ArcLink.createLink(sim2); await t.connect();
        return { a, air: t.link.error };`);
      assert(
        /This powerbase is in analogue mode. Switch it to digital and connect again./.test(refused.a),
        'analogue refused: ' + refused.a
      );
      assert.equal(refused.air, 'Grid races the ARC Pro only.');
      await shot('1-guide-refused-analogue');
      // a virtual one: connected, with the firmware and the controllers that are on
      await run(`document.querySelector('[data-arc-c="virtual"]').click();`);
      assert(await until(`return Devices.get('arcpro').connected();`), 'the virtual powerbase connects');
      assert(await until(`return /Controller 1/.test(document.body.innerText);`, 5000), 'the controllers that are switched on');
      await shot('1-guide-connected');
      const conn = await run(`return document.querySelector('[data-arc-connect="guide"]').innerText;`);
      assert(/Connected: the virtual ARC Pro · Bluetooth 2\.6 · base 2\.4 · digital/.test(conn), 'connected, with the firmware: ' + conn);
      assert.equal((await states())[0], 1, 'the first write: state 1 (every car at 0)');
      // ---- the device page ----
      await run(
        `await api.setSettings({ setupGuide: 'skipped' }); state.settings = await api.getSettings(); state.tab='settings'; state.settingsSub='hardware'; state.hwSub='arcpro'; await render();`
      );
      await wait(1000);
      assert(await run(`return !!document.querySelector('[data-arc-connect="page"]');`), 'the device page has the Connect card');
      const page = await run(`return document.querySelector('.arc-setup').textContent;`);
      assert(
        /Pit zone after the line/.test(page) && /My pit lane goes around the powerbase/.test(page) && /No pit lane/.test(page),
        'the pit lane choices'
      );
      assert(/Write the car ID/.test(page), 'the car ID tool');
      assert(!/untested|hardware test/i.test(page), 'no word of hardware tests in the app');
      await shot('1-device-page');
      await run(
        `const b = [...document.querySelectorAll('button,[role=tab]')].find(x => x.textContent.trim() === 'Pit lane'); if (b) b.click();`
      );
      await wait(500);
      await shot('1-device-page-pit-lane');
      // ---- 2: Home "On the track" ----
      await run(`
        window.qaSetup = await api.add('racesetups', { ...SetupWizard.setupRecord(state.schema, qaTrack.id), name: 'Club race', laps: 60 });
        await api.setSettings({ lastSetupId: qaSetup.id, arcCars: { '1': { driverId: qaDrivers[0].id }, '2': { driverId: qaDrivers[1].id }, '3': { driverId: qaDrivers[2].id } } });
        state.settings = await api.getSettings(); state.tab = 'home'; homeLists = null; await render();`);
      await wait(1500);
      assert.equal(
        await run(`return document.querySelectorAll('#cu-ontrack .cu-card').length;`),
        4,
        'a card per car ID whose controller is on (1-4)'
      );
      const home = await run(`return document.getElementById('cu-ontrack').innerText;`);
      assert(/Car ID 1/.test(home) && /controller on/.test(home), 'the word is Car ID: ' + home.slice(0, 300));
      await shot('2-home-on-the-track');
      // ---- the race ----
      await run(`document.getElementById('start').click();`);
      assert(await until(`return typeof live !== 'undefined' && !!live && state.tab === 'race';`, 15000), 'the race opened');
      assert.deepEqual(
        await run(`return live.engine().cars.map(c => [c.address, c.lane, c.driverName]);`),
        [
          [1, 0, 'Anna'],
          [2, 1, 'Ben'],
          [3, 2, 'Cleo'],
          [4, 3, 'Car ID 4']
        ],
        'Car N on car ID N; a car without a driver races as its car ID'
      );
      assert(await run(`return !!document.querySelector('[data-rc="stopall"]');`), 'Stop all cars beside the flags');
      await run(`live.actions.start();`);
      assert(await until(`return live.phase === 'countdown';`, 10000), 'the lights');
      assert(
        await until(`return ArcUi.sim.currentState === 1 && !ArcUi.sim.anyCarMoving();`, 5000),
        'the cars held at power 0 in the lights'
      );
      assert(await until(`return live.phase === 'running';`, 20000), 'green');
      assert(await until(`return ArcUi.sim.currentState === 3;`, 5000), 'state 3');
      assert(await until(`return live.engine().cars.filter(c => c.laps.length >= 2).length >= 3;`, 60000), 'laps count');
      const laps = await run(`return live.engine().cars.map(c => c.laps.slice(0, 4));`);
      for (const [k, want] of [6200, 6500, 6800, 7100].entries())
        for (const ms of laps[k]) assert(Math.abs(ms - want) <= 40, `car ${k + 1}: a lap of ${ms} (powerbase clock ${want})`);
      await wait(800);
      await shot('3-race');
      // a pit stop in the zone after the line
      await run(`ArcUi.sim.pitStop(2, 5000);`);
      assert(await until(`return live.engine().events.some(e => e.type === 'arc-pit' && e.inPit === true);`, 20000), 'the pit stop seen');
      assert(await until(`return live.engine().events.some(e => e.type === 'arc-pit' && e.inPit === false);`, 20000), 'the pit stop ended');
      // Stop all cars: state 4 and every power 0, ahead of anything queued; the race pauses
      await run(`document.querySelector('[data-rc="stopall"]').click();`);
      assert(await until(`return ArcUi.sim.currentState === 4 && !ArcUi.sim.anyCarMoving();`, 5000), 'Stop all cars: state 4');
      assert(await until(`return live.phase === 'paused';`, 5000), 'the race paused');
      const st = await states();
      assert.deepEqual(st.slice(-2), [3, 4], 'hold (every power 0), then state 4');
      await run(`live.actions.pause();`); // (Resume)
      assert(await until(`return live.phase === 'running' && ArcUi.sim.currentState === 3;`, 5000), 'resumed');
      // a lost link: the banner, the race paused; the cars keep going
      await wait(4000);
      await run(`ArcUi.sim.available = false; ArcUi.sim.dropLink();`);
      assert(await until(`return !!document.getElementById('arc-alarm') && live.phase === 'paused';`, 5000), 'the banner, the race paused');
      const banner = await run(`return document.getElementById('arc-alarm').innerText;`);
      assert(/Powerbase link lost: the cars may still be running. Switch the power off at the powerbase./.test(banner), banner);
      assert(/Reconnect/.test(banner), 'with Reconnect');
      assert(await run(`return ArcUi.sim.anyCarMoving();`), 'the cars keep going over a dead link');
      assert(await run(`return live.device.alarm().kind === 'lost';`), 'the alarm the second screens get with the race (share: alarm)');
      await shot('4-link-lost-banner');
      // the full-screen view keeps the banner on top
      await run(`document.getElementById('fsbtn').click();`);
      await wait(800);
      assert(
        await run(
          `const a = document.getElementById('arc-alarm').getBoundingClientRect(); const el = document.elementFromPoint(a.left + 40, a.top + a.height / 2); return !!el && !!el.closest('#arc-alarm');`
        ),
        'the banner over the full-screen view'
      );
      await shot('4-link-lost-fullscreen');
      await run(`document.getElementById('fsbtn').click(); if (live.fsView) live.fsView.close();`);
      await wait(13000); // (two laps and more in the gap: a crossing is lost, as on the real powerbase)
      const before = (await states()).length;
      await run(
        `ArcUi.sim.available = true; document.querySelector('[data-arc-reconnect]') && document.querySelector('[data-arc-reconnect]').click();`
      );
      assert(
        await until(`return Devices.get('arcpro').connected() && !document.getElementById('arc-alarm');`, 15000),
        'reconnected, the banner gone'
      );
      const back = (await states()).slice(before);
      assert.deepEqual(back.slice(0, 2), [3, 4], 'first back: state 3 with every power 0, then state 4: ' + back.join(','));
      assert(await run(`return Array.from(ArcUi.sim.writes[${before}].slice(1, 7)).every(p => p === 0);`), 'every power 0');
      assert(await run(`return !ArcUi.sim.anyCarMoving() && live.phase === 'paused';`), 'the cars stopped, the race stays paused');
      // the lap that may have been missed: the flag and Race Control's card
      await run(`live.actions.pause();`); // (the Race Director resumes)
      assert(await until(`return live.phase === 'running' && ArcUi.sim.currentState === 3;`, 8000), 'resumed by the Race Director');
      assert(
        await until(
          `return /Missed lap\\?/i.test(document.getElementById('rctower').textContent) && !!document.querySelector('[data-arc-act="missedAdd"]');`,
          30000
        ),
        'the flag and the card'
      );
      const card = await run(`return document.querySelector('.arc-missed').innerText;`);
      assert(/, lap \d+ took \d+\.\d\d s (\(usually \d+\.\d s\)|across a lost link): a lap may be missing\./.test(card), card);
      assert(/Add the missed lap/.test(card) && /It was a slow lap/.test(card), 'the two answers');
      await shot('5-missed-lap');
      const who = await run(
        `const id = Number(document.querySelector('[data-arc-act="missedAdd"]').dataset.arcId); const m = live.device.missed().find(x => x.id === id); const c = live.engine().cars[m.i]; return { i: m.i, laps: live.engine().lapsOf(c) };`
      );
      await run(`document.querySelector('[data-arc-act="missedAdd"]').click();`);
      assert(
        await until(
          `return live.engine().lapsOf(live.engine().cars[${who.i}]) >= ${who.laps + 1} && !live.device.missed().some(m => m.i === ${who.i});`,
          5000
        ),
        'Add the missed lap gives the lap'
      );
      await wait(600);
      await shot('5-missed-lap-added');
      // the rest of the missed-lap cards: a slow lap
      while (await run(`return !!document.querySelector('[data-arc-act="missedSlow"]');`))
        await run(`document.querySelector('[data-arc-act="missedSlow"]').click();`);
      // red flag and the end cut the power
      await run(`live.actions.red();`);
      assert(await until(`return ArcUi.sim.currentState === 4;`, 5000), 'red: state 4');
      await run(`live.actions.red();`);
      await wait(3500);
      await run(`live.actions.stop(true);`);
      assert(await until(`return live.phase === 'review' && ArcUi.sim.currentState === 4;`, 15000), 'the end: state 4');
      assert(!(await states()).includes(5), 'state 5 never written');
      assert(await run(`return ArcUi.sim.writes.every(w => w.slice(1, 7).every(p => (p & 0x40) === 0));`), 'power bit 0x40 never written');
      const log = await run(`return ArcUi.link.lines.join('\\n');`);
      assert(/\[command\]/.test(log) && /\[slot\]/.test(log) && /link lost/.test(log), 'the capture log has it all');
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log(
        'ARC PRO PASSED: ' +
          JSON.stringify({ writes: (await states()).length, laps: await run(`return live.engine().cars.map(c => c.laps.length);`) })
      );
      app.exit(0);
    } catch (e) {
      console.error(e);
      try {
        console.error(
          'arc:',
          JSON.stringify(
            await run(
              `return { missed: live && live.device && live.device.missed ? live.device.missed() : null, flags: live ? live.engine().events.filter(e => /^arc-/.test(e.type)).slice(-30) : null };`
            )
          )
        );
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
