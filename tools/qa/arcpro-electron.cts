// SlotForge Grid, Scalextric Pro (ARC Pro) (docs/previews/arc-pro-in-grid.html: 1B, 2, 3B, 4A, 5, 6): the real app on the virtual powerbase.
// - the setup guide's Connect card (three steps, Connect, a virtual one), then connected with the firmware and the controllers that are on
// - the device page: the Connect card, the pit lane, the car ID tool, the capture log
// - Home "On the track": a card per car ID whose controller is on
// - a race: laps from the simulated Slot packets with the powerbase's lap times; a pit stop with the brake button; Stop all cars (state 4); a lost
//   link: the red banner, the race paused, the reconnect stops the cars first (state 3 with every power 0, then state 4) and the race stays
//   paused; a lap that may have been missed: the "Missed lap?" flag and Race Control's card, and Add the missed lap gives the lap
// - what the powerbase offers (docs/previews/race-review-controls.html 1 to 8), with a picture of each control in the dark and the light theme:
//   the throttle curves on the device page, the race setup's parts, the track's distance, and a second race with a jump start, Car control, a
//   double-tap call, the pace car, a held refuelling, a slow-down, the speed trap on the screen and in the results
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
setTimeout(() => app.exit(2), 900000).unref();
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
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message+' '+((e.error&&e.error.stack)||'')));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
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
        /With the brake button/.test(page) && /No pit stops/.test(page) && !/Pit zone|goes around the powerbase/.test(page),
        'the pit stop choices'
      );
      await run(`const b = document.getElementById('arc-pit-brake'); b.value = '1'; b.onchange();`);
      assert(
        await until(`return state.settings.arcOptions?.pitBrakeS === 1 && document.getElementById('arc-pit-brake').value === '1';`, 5000),
        'the brake time is kept'
      );
      await run(`document.getElementById('arc-pit-beside').click();`);
      assert(
        await until(`return state.settings.arcOptions?.pitBeside === true && document.getElementById('arc-pit-beside').checked;`, 5000),
        'beside the powerbase'
      );
      assert(/Write the car ID/.test(page), 'the car ID tool');
      assert(!/untested|hardware test/i.test(page), 'no word of hardware tests in the app');
      await shot('1-device-page');
      await run(
        `const b = [...document.querySelectorAll('button,[role=tab]')].find(x => x.textContent.trim() === 'Pit lane'); if (b) b.click();`
      );
      await wait(500);
      await shot('1-device-page-pit-lane');
      // ---- Car calibration: only the chosen car drives, at the slider's speed; saved with the car; leaving the page stops it ----
      await run(`const lib = libraryEditorApi(), sc = (await lib.paddockSharedCar(null)).schema;
        const made = await lib.paddockSharedSave({ databaseId: sc.databaseId, recoveryId: sc.recoveryId, action: 'create', set: { name: 'Calibration GT' }, clear: [] });
        if (made.state !== 'committed') throw new Error(JSON.stringify(made));
        window.qaCalCar = made.receipt.car;
        state.tab = 'home'; await render(); state.tab = 'settings'; await render();`);
      await wait(800);
      await run(
        `const b = [...document.querySelectorAll('button,[role=tab]')].find(x => x.textContent.trim() === 'Car calibration'); if (b) b.click(); else document.querySelectorAll('details').forEach(d => { if (d.querySelector('#arc-cal')) d.open = true; });`
      );
      await wait(500);
      const last = () => run(`return [...ArcUi.sim.writes.at(-1).slice(0, 7)];`);
      assert(await run(`return document.getElementById('arc-cal').getClientRects().length > 0;`), 'the calibration section is open');
      await run(`document.querySelector('[data-arc-cal="2"]').click();`);
      await wait(300);
      assert(
        (await last()).slice(1).every((v: number) => v === 0),
        'no car chosen: every car stands'
      );
      await run(`const s = document.getElementById('arc-cal-car'); s.value = qaCalCar.id; s.onchange();`);
      assert(await until(`return ArcUi.sim.writes.at(-1)[2] === 16;`, 4000), 'it drives at 25 %');
      await run(`const s = document.getElementById('arc-cal-min'); s.value = '30'; s.oninput();`);
      assert(await until(`return ArcUi.sim.writes.at(-1)[2] === 19;`, 4000), 'it follows the slider');
      assert.deepEqual(await last(), [1, 0, 19, 0, 0, 0, 0], 'only car 2, with the power on');
      await run(`const s = document.getElementById('arc-cal-max'); s.value = '80'; s.oninput();`);
      assert(await until(`return ArcUi.sim.writes.at(-1)[2] === 50;`, 4000), 'the highest speed');
      await shot('1-device-page-calibration');
      await run(`document.getElementById('arc-cal-save').click();`);
      assert(await until(`return /Saved with this car/.test(document.getElementById('arc-cal-msg').textContent);`, 4000), 'saved');
      const kept = await run(`const a = GarageLooks.of(qaCalCar.id).arc; return [a.min, a.max];`);
      assert.deepEqual(kept, [30, 80], 'kept with the car');
      assert(
        await until(
          `return /30% to 80%/.test(document.querySelector('[data-arc-cal="2"]').textContent) || !document.querySelector('[data-arc-cal="2"]').textContent.includes('Calibration');`,
          3000
        ),
        'the list says it'
      );
      // (the car's form shows them, and changes them)
      await run(`void PaddockShared.open(libraryEditorApi(), qaCalCar.id, () => {});`);
      assert(
        await until(
          `return document.getElementById('bs-arc-min')?.value === '30' && document.getElementById('bs-arc-max').value === '80';`,
          8000
        ),
        'the car form has both speeds'
      );
      await run(`document.getElementById('bs-arc-min').scrollIntoView({ block: 'center' });`);
      await wait(500);
      await shot('1-car-form-speeds');
      await run(
        `document.querySelector('.bs-looks [data-look]').click(); const i = document.getElementById('bs-arc-min'); i.value = '28'; i.dispatchEvent(new Event('input', { bubbles: true })); i.closest('form').requestSubmit();`
      );
      assert(
        await until(
          `return GarageLooks.of(qaCalCar.id).arc.min === 28 && GarageLooks.of(qaCalCar.id).colors?.length === 1 && !document.getElementById('bs-arc-min');`,
          8000
        ),
        'the speed and a livery colour are saved from the form'
      );
      await run(`state.tab = 'home'; await render();`);
      assert(await until(`return [...ArcUi.sim.writes.at(-1).slice(1, 7)].every(v => v === 0);`, 4000), 'leaving the page stops the car');
      // ---- 2: Home "On the track" ----
      await run(`
        window.qaSetup = await api.add('racesetups', { ...SetupWizard.setupRecord(state.schema, qaTrack.id), name: 'Club race', laps: 60 });
        await api.setSettings({ lastSetupId: qaSetup.id, arcCars: { '1': { driverId: qaDrivers[0].id }, '2': { driverId: qaDrivers[1].id }, '3': { driverId: qaDrivers[2].id }, '4': { carId: qaCalCar.id } } });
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
      assert(await until(`return ArcUi.sim.writes.at(-1)[4] === 50;`, 4000), 'the calibrated car races at its highest speed, 80 %');
      assert(await until(`return ArcUi.sim.currentState === 3;`, 5000), 'state 3');
      assert(await until(`return live.engine().cars.filter(c => c.laps.length >= 2).length >= 3;`, 60000), 'laps count');
      const laps = await run(`return live.engine().cars.map(c => c.laps.slice(0, 4));`);
      // (car 4 is the calibrated one: 80 % of its power)
      for (const [k, want] of [6200, 6500, 6800, Math.round((7100 * 63) / 50)].entries())
        for (const ms of laps[k]) assert(Math.abs(ms - want) <= 40, `car ${k + 1}: a lap of ${ms} (powerbase clock ${want})`);
      await wait(800);
      await shot('3-race');
      // a pit stop with the brake button
      await run(`ArcUi.sim.pitStop(2, 5000);`);
      assert(await until(`return live.engine().events.some(e => e.type === 'arc-pit' && e.inPit === true);`, 20000), 'the pit stop seen');
      assert(await until(`return live.engine().events.some(e => e.type === 'arc-pit' && e.inPit === false);`, 20000), 'the pit stop ended');
      assert.equal(await run(`return live.engine().cars[1].adjLaps;`), 1, 'the stop counted the lap beside the powerbase');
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
      assert(
        /, lap \d+ took \d+\.\d\d s (with a pit stop in it )?(\(usually \d+\.\d s\)|across a lost link)(: a lap may be missing|\. Does .* a lap is missing)\./.test(
          card
        ),
        card
      );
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
      // ================ what the powerbase offers (docs/previews/race-review-controls.html 1 to 8): pictures and checks of every control
      const themed = async (name: string) => {
        for (const theme of ['dark', 'light']) {
          await run(`state.settings = await api.setSettings({ theme: '${theme}' }); applyTheme();`);
          await shot(name + '-' + theme);
        }
      };
      const into = (sel: string, block = 'start') =>
        run(
          `const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw Error('missing ' + ${JSON.stringify(sel)}); el.scrollIntoView({ block: '${block}' });`
        );
      await run(`live.actions.finalize();`);
      assert(
        await until(`return !live || !live.alive || !['review', 'running', 'paused'].includes(live.phase);`, 15000),
        'the first race saved'
      );
      // ---- 7: the straight throttle curves on the device page ----
      // (on connect, and after the race the lost link was in)
      assert(await until(`return ArcUi.link.link.curves.state === 'done';`, 20000), 'the curves written');
      const curves = Number(await run(`return ArcUi.sim.curveWrites.length;`));
      assert.equal(curves % 24, 0, 'a straight curve to all six car IDs: ' + curves);
      assert(await run(`return ArcUi.sim.curveWrites.every(w => w.state !== 3);`), 'never while the cars race');
      await run(`state.tab='settings'; state.settingsSub='hardware'; state.hwSub='arcpro'; await render();`);
      await wait(800);
      assert.match(
        await run(`return document.getElementById('arc-curves').textContent;`),
        /Grid sets the throttle curves[\s\S]*Last written at \d\d:\d\d\.[\s\S]*Write them again/
      );
      await run(
        `const b = [...document.querySelectorAll('button,[role=tab]')].find(x => x.textContent.trim() === 'Connection'); if (b) b.click();`
      );
      await wait(400);
      await into('#arc-curves', 'center');
      await themed('7-settings-throttle-curves');
      await run(`document.getElementById('arc-curves-write').click();`);
      assert(await until(`return ArcUi.sim.curveWrites.length === ${curves + 24};`, 15000), 'Write them again');
      await run(`document.getElementById('arc-curves-on').click();`);
      assert(
        await until(`return state.settings.arcOptions && state.settings.arcOptions.curves === false;`, 5000),
        'switched off, and remembered'
      );
      await run(`document.getElementById('arc-curves-on').click();`);
      assert(await until(`return state.settings.arcOptions.curves === true;`, 5000), 'on again');
      // ---- the rumble page, and Drive without a race (on the device page and on Home) ----
      const deviceTab = async (name: string) => {
        await run(`[...document.querySelectorAll('button,[role=tab]')].find(x => x.textContent.trim() === '${name}').click();`);
        await wait(400);
      };
      assert.equal(await run(`return document.querySelectorAll('[data-arc-feel]').length;`), 10, 'ten signals');
      await deviceTab('Rumble');
      await run(`window.qaRum = []; const wc = ArcUi.sim.writeCommand; ArcUi.sim.writeCommand = function (b) { qaRum.push([...b.slice(7, 13)]); return wc.call(this, b); };
        document.querySelector('[data-arc-feel="green"]').click();`);
      assert(await until(`return qaRum.some(x => x.some(v => v > 100));`, 5000), 'the controllers rumble');
      assert(await until(`return qaRum.length > 3 && qaRum.at(-1).every(v => v === 0);`, 6000), 'and stop again');
      await into('#arc-rumble', 'center');
      await themed('8-settings-rumble');
      await run(`document.querySelector('[data-arc-rumble="rain"]').click();`);
      assert(
        await until(`return state.settings.arcOptions.rumble && !state.settings.arcOptions.rumble.off.includes('rain');`, 5000),
        'the rain is on'
      );
      await run(`const s = document.getElementById('arc-rumble-on'); s.checked = false; s.onchange();`);
      assert(
        await until(`return state.settings.arcOptions.rumble.on === false && document.querySelector('[data-arc-feel]').disabled;`, 5000),
        'off'
      );
      await run(`const s = document.getElementById('arc-rumble-on'); s.checked = true; s.onchange();`);
      assert(await until(`return state.settings.arcOptions.rumble.on === true;`, 5000), 'on again');
      assert(await until(`return ArcUi.link.link.curves.state === 'done';`, 20000), 'the curves are written');
      await deviceTab('Cars');
      await run(`document.querySelector('[data-arc-drive-go]').click();`);
      assert(
        await until(`return ArcUi.link.driving && /Stop the cars/.test(document.querySelector('[data-arc-drive]').textContent);`, 20000),
        'the cars drive'
      );
      await into('[data-arc-drive]', 'center');
      await themed('8-settings-drive');
      await run(`state.tab = 'home'; await render();`);
      await wait(800);
      assert(await run(`return ArcUi.link.driving && !!document.querySelector('[data-arc-drive-go]');`), 'the same on Home');
      await into('[data-arc-drive]', 'center');
      await themed('8-home-drive');
      await run(`document.querySelector('[data-arc-drive-go]').click();`);
      assert(
        await until(
          `return !ArcUi.link.driving && /Let the cars drive/.test(document.querySelector('[data-arc-drive]').textContent);`,
          5000
        ),
        'stopped'
      );
      // ---- the race setup ----
      await run(`
        await api.update('tracks', qaTrack.id, { ...qaTrack, scale: '1:32', minLap: 2.5, maxLap: 30 });
        window.qaFuel = await api.add('fuelrules', { name: 'Club fuel', tank: 60, perLap: 3, rate: 12, empty: 'warn' });
        window.qaPen = await api.add('penaltysystems', { name: 'Club rules', types: [{ name: 'Slow down', points: 0, effect: 'slow', amount: 2, pct: 60 }] });
        window.qaSc = await api.add('safetycarsystems', { name: 'Club Safety Car', pace: 50 });
        window.qaPs = await api.add('pushsavesystems', { name: 'Club push and save' });
        qaSetup = await api.update('racesetups', qaSetup.id, { ...qaSetup, name: 'Club GT', laps: 200, fuelRules: qaFuel.id, penaltySystem: qaPen.id, safetyCar: qaSc.id, carControl: 'on', bop: 'on',
          arcPace: 'on', arcPacePower: 30, lightsMin: 1, lightsMax: 1 }) || (await api.list('racesetups')).find(x => x.id === qaSetup.id);
        state.tab = 'setup'; state.setupSub = 'setups'; await render(); openForm('racesetups', (await api.list('racesetups')).find(x => x.id === qaSetup.id));`);
      await wait(800);
      const shown = (key: string) =>
        run(`const el = document.querySelector('[data-key="${key}"]'); return !!el && !el.closest('[hidden]') && !el.hidden;`);
      const rail = async (id: string) => {
        await run(`const b = document.querySelector('[data-rail="${id}"]'); if (b) b.click();`);
        await wait(500);
      };
      await rail('start');
      for (const k of [
        'arcCallWith',
        'trackCallAction',
        'trackcallWindow',
        'trackCallName',
        'trackCallYellowPower',
        'oxJumpRule',
        'oxJumpPct',
        'oxJumpSecs'
      ])
        assert(await shown(k), k + ' is asked');
      assert(!(await shown('oxCallWith')) && !(await shown('oxStart')), 'nothing of the dongle');
      assert.equal(await run(`return document.getElementById('f-oxJumpRule').value;`), 'time', 'time added by default');
      assert(
        !(await run(`return document.querySelector('[data-pick="oxJumpRule"][data-val="drive"]').disabled;`)),
        'a drive-through can be chosen'
      );
      assert(await shown('oxYellowPace'), 'the speed under yellow is asked');
      await into('[data-key="arcCallWith"]', 'start');
      await themed('4-setup-track-call');
      await into('[data-key="oxJumpRule"]', 'center');
      await themed('3-setup-jump-start');
      await run(`document.querySelector('[data-pick="arcCallWith"][data-val="none"]').click();`);
      assert(!(await shown('trackCallAction')) && !(await shown('trackCallYellowPower')), 'Not at all: nothing more is asked');
      await run(`document.querySelector('[data-pick="arcCallWith"][data-val="double"]').click();`);
      await rail('rules');
      await run(`document.querySelector('[data-pick="oxP2p"][data-val="button"]').click();`);
      assert(await shown('oxP2pCount'), 'the pushes a race');
      await into('[data-key="oxP2p"]', 'center');
      await themed('4-setup-push-to-pass');
      await run(`document.querySelector('[data-pick="oxP2pGets"][data-val="kers"]').click();`);
      for (const k of ['oxKersField', 'oxKersPush', 'oxKersHow', 'oxKersCharge', 'oxKersStart']) assert(await shown(k), k + ' is asked');
      assert(!(await shown('oxP2pCount')), 'KERS has no number of pushes');
      await into('[data-key="oxP2pGets"]', 'center');
      await themed('8-setup-kers');
      await run(`document.querySelector('[data-pick="oxP2pGets"][data-val="count"]').click();`);
      await run(`document.querySelector('[data-pick="oxP2p"][data-val="off"]').click();`);
      await rail('advanced');
      for (const k of [
        'carControl',
        'ccEmpty',
        'ccBop',
        'fuelThrottle',
        'fuelCount',
        'refuelHold',
        'arcPace',
        'arcPaceId',
        'arcPacePower',
        'arcPaceIn'
      ])
        assert(await shown(k), k + ' is asked');
      for (const k of ['ccBrakeFail', 'ccBrakeAll', 'ghostId']) assert(!(await shown(k)), k + ' is not');
      await into('[data-key="carControl"]', 'start');
      await themed('2-setup-car-control');
      await into('[data-key="fuelThrottle"]', 'start');
      await themed('5-setup-trigger-and-refuelling');
      await into('[data-key="arcPaceIn"]', 'end');
      await themed('8-setup-pace-car');
      await run(`document.getElementById('cancel') ? document.getElementById('cancel').click() : dlg.close();`);
      // ---- Balance of Power, the weather, Push & Save ----
      await run(`state.setupSub = 'bop'; await render();`);
      await wait(600);
      await run(`document.querySelector('[data-pf-edit]').click();`);
      assert(
        await until(`return !!document.getElementById('bop-pick-via-speed') && !!document.querySelector('.rsform.sy-pop');`, 10000),
        'the settings'
      );
      await run(`document.querySelector('#bop-section-speed').open = true;`);
      await into('#bop-pick-via-speed', 'center');
      await themed('2-balance-of-power-works-through');
      await run(`document.getElementById('sy-close-back').click();`);
      await run(`openForm('weathersystems', null);`);
      await wait(500);
      await run(
        `document.querySelectorAll('dialog details.rssec').forEach(d => (d.open = true)); const el = document.querySelector('[data-key="hVia"]'); if (el) el.scrollIntoView({ block: 'center' });`
      );
      await themed('2-weather-hinder-through');
      await run(`dlg.close(); openForm('pushsavesystems', qaPs);`);
      await wait(500);
      await run(`document.querySelectorAll('dialog details.rssec').forEach(d => (d.open = true));`);
      assert(await shown('trigPush'), 'the trigger thresholds are asked');
      await into('[data-key="effort"]', 'center');
      await themed('5-push-and-save-effort');
      await run(`dlg.close();`);
      // ---- 6: the track's distance ----
      await run(`state.tab = 'database'; await render(); openForm('tracks', (await api.list('tracks')).find(t => t.id === qaTrack.id));`);
      await wait(600);
      await rail('laps');
      await run(`document.querySelectorAll('dialog details.rssec').forEach(d => (d.open = true));`);
      assert(await shown('trapCm'), 'the distance to the second sensor is asked: this powerbase showed one');
      await run(
        `const i = document.getElementById('f-trapCm'); i.value = '14'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true }));`
      );
      await into('[data-key="trapCm"]', 'center');
      await themed('6-track-second-sensor');
      await run(`await document.getElementById('frm').onsubmit({ preventDefault() {} });`);
      await wait(500);
      await run(`qaTrack = (await api.list('tracks')).find(t => t.id === qaTrack.id);`);
      assert.equal(Number(await run(`return qaTrack.trapCm;`)), 14, 'saved');
      // ---- the race: cars 1-4, and car ID 6 without a controller: the pace car ----
      await run(`
        const layout = Widgets.defaultLayout(6, 'arcpro', [0, 1, 2, 3]);
        const w = (id, y, lane, mode) => ({ ...layout.widgets[0], id, type: 'speed', lane, x: y, y: 360, w: 400, h: 150, z: 90, opt: { mode, unit: 'kmh', source: 'last' }, title: '' });
        window.qaLayout = await api.add('layouts', { name: 'Speed trap', ...layout, widgets: [...layout.widgets, w('qa1', 180, 0, 'trap'), w('qa2', 600, 0, 'scaled')] });
        ArcUi.sim.setCar(6, { lapMs: 5200, position: 0.7, pad: false });
        ArcUi.sim.cars[2].eager = true;
        if (live) { live.leave && live.leave(); live.alive = false; }
        const setup = { ...(await api.list('racesetups')).find(x => x.id === qaSetup.id), layout: qaLayout.id };
        await api.update('racesetups', setup.id, setup);
        state.race = { setup, track: qaTrack, rows: qaDrivers.map(d => ({ driverId: d.id, carId: '' })) };
        state.tab = 'race'; await render(); live.actions.start();`);
      assert(await until(`return live.phase === 'running';`, 25000), 'the second race runs');
      await wait(700);
      assert.match(
        await run(`return document.querySelector('[data-rc-msg]').textContent + document.getElementById('msg').textContent;`),
        /Jump start · Cleo \(car ID 3\) pressed the trigger in the lights: 5 s added to the race time\./
      );
      assert.equal(await run(`return live.engine().cars[2].extraMs;`), 5000);
      await themed('3-race-jump-start');
      assert(await until(`return live.engine().cars.every(c => c.laps.length >= 2);`, 60000), 'laps');
      assert.equal(await run(`return live.engine().cars.length;`), 4, 'the pace car is no car of the race');
      assert(
        await until(`return [...document.querySelectorAll('.rd-fr-thr .rd-num')].some(x => /^100 %$/.test(x.textContent));`, 5000),
        'the trigger of each car on its card'
      );
      // ---- 1: Car control ----
      await run(
        `live.engine().cars[3].outOfFuel = true; live.engine().bopPress(0, 'hinder', performance.now()); document.getElementById('fd-carcontrol').open = true;`
      );
      await wait(600);
      await run(`document.querySelector('#ccpanel [data-cc-car="1"]').click();`);
      await run(
        `const r = document.querySelector('#ccpanel [data-cc-set="max"]'); r.value = '80'; r.dispatchEvent(new Event('change', { bubbles: true }));`
      );
      assert(await until(`return (ArcUi.sim.writes.at(-1)[2] & 63) === 50;`, 5000), 'car 2 by hand: power 50');
      const cc = await run(`return document.getElementById('ccpanel').innerText;`);
      assert(
        /power 50 of 63/.test(cc) && /Every car under yellow/.test(cc) && /nothing else/.test(cc) && !/Minimum speed|Dongle/.test(cc),
        cc
      );
      await into('#fd-carcontrol', 'start');
      await run(`window.scrollBy(0, -170);`); // (below the bar that stays on top)
      await themed('1-race-control-car-control');
      await run(`live.engine().cars[3].outOfFuel = false; document.querySelector('#ccpanel [data-cc-clear]').click();`);
      assert(await until(`return (ArcUi.sim.writes.at(-1)[2] & 63) > 50;`, 5000), 'back to the driver');
      // ---- 6: the widget ----
      assert(await until(`return live.engine().cars[0].trap && live.engine().cars[0].trap.n >= 1;`, 15000), 'a trap speed');
      await run(`window.scrollTo(0, 0); document.getElementById('canvas').scrollIntoView({ block: 'center' });`);
      await wait(400);
      assert.match(await run(`return document.getElementById('canvas').innerText;`), /\d{3} km\/h/);
      await themed('6-widget-speed-trap');
      // ---- 4: the buttons ----
      await run(`window.scrollTo(0, 0); ArcUi.sim.press(1, 'lane', 400);`);
      await wait(1200);
      assert.equal(await run(`return live.engine().flag;`), '', 'a single press never calls');
      await run(`ArcUi.sim.press(1, 'double', 400);`);
      assert(
        await until(`return live.engine().flag === 'yellow' && live.engine().calls.some(c => c.open && c.car === 0);`, 4000),
        'a double-tap calls, with the car'
      );
      await wait(600);
      await themed('4-race-track-call');
      // ---- 8: the pace car (the call\'s yellow is the Safety Car) ----
      assert(
        await until(
          `return live.device.paceCar() && live.device.paceCar().state === 'out' && (ArcUi.sim.writes.at(-1)[6] & 191) === (128 | 30);`,
          5000
        ),
        'the pace car leads'
      );
      await run(`live.actions.callResolve(live.engine().calls.find(c => c.open).id, 'dismiss');`);
      await wait(600);
      assert.match(await run(`return document.querySelector('[data-rc-part="pills"]').textContent;`), /Pace car · car ID 6 · out/);
      await themed('8-race-pace-car-out');
      await wait(6000);
      await run(`document.querySelector('[data-rc="yellow"]').click();`);
      assert.equal(await run(`return live.engine().flag;`), 'yellow', 'green waits for the pace car');
      await wait(400);
      assert.match(
        await run(`return document.querySelector('[data-rc-part="pills"]').textContent;`),
        /goes in at the line[\s\S]*Stop the pace car/
      );
      await themed('8-race-pace-car-goes-in');
      assert(await until(`return live.engine().flag === '';`, 60000), 'then green');
      await wait(500);
      assert(!/pace car goes in/.test(await run(`return document.getElementById('msg').textContent;`)), 'its message is gone');
      assert(await run(`return !live.device.paceCar() && (ArcUi.sim.writes.at(-1)[6] & 63) === 0;`), 'the pace car stands');
      // ---- 5: a held refuelling, ended by the driver; a slow-down ----
      await run(`live.engine().cars[1].fuel = 10; ArcUi.sim.pitStop(2, 6000);`);
      assert(await until(`return !!(live.engine().cars[1].holds && live.engine().cars[1].holds.refuel);`, 25000), 'held while it refuels');
      await wait(500);
      await themed('5-race-refuelling');
      assert(await until(`return !(live.engine().cars[1].holds && live.engine().cars[1].holds.refuel);`, 8000), 'the trigger ends it');
      await run(`live.actions.assign(2, 0);`);
      assert(await until(`return (ArcUi.sim.writes.at(-1)[3] & 63) === 38;`, 4000), 'a slow-down: 60 % power');
      await wait(9000);
      // ---- 6: the results ----
      await run(`live.actions.stop(true);`);
      assert(await until(`return live.phase === 'review';`, 15000), 'the review');
      await run(`live.actions.finalize();`);
      assert(await until(`return !live || !live.alive || live.phase === 'finished';`, 15000), 'saved');
      await wait(800);
      await run(`state.tab = 'database'; state.sub = 'results'; state.resultsSub = 'racing'; await render();`);
      await wait(1200);
      // (the record book finishes drawing first, then the row of the race opens it)
      for (let k = 0; k < 8 && !(await run(`return !!document.querySelector('#subview .rr-class');`)); k++) {
        await wait(1500);
        await run(`const b = document.querySelector('[data-open-race]'); if (b) b.click();`);
        await until(`return !!document.querySelector('#subview .rr-class');`, 8000);
      }
      await run(`document.querySelectorAll('#subview details').forEach(d => (d.open = true));`);
      assert(
        await until(
          `return [...document.querySelectorAll('.rr-class th')].some(x => x.textContent === 'Top speed') && !!document.querySelector('.rr-trap');`,
          10000
        ),
        'the Top speed column, and a speed under the lap times'
      );
      await into('.rr-classwrap', 'start');
      await themed('6-results-top-speed');
      await into('.rr-laps', 'start');
      await themed('6-results-lap-speeds');
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log(
        'ARC PRO PASSED: ' + JSON.stringify({ writes: (await states()).length, curves: await run(`return ArcUi.sim.curveWrites.length;`) })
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
