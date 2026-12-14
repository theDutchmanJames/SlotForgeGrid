// SlotForge Grid, the race systems rework of the weather, the tyres, the fuel and the failures (docs/previews/race-systems-weather-tyres.html
// WT1–WT6, race-systems-fuel-failures.html FF1–FF7, option A of each): the new screens in the real app, raced on the virtual oXigen dongle:
//   - the Weather System form: the grip table (top speed and brake), Hinder through, wet tolerance, drying in steps
//   - the Tyre Wear System form: what wears a tyre, the brake of a worn set
//   - the Damage System form: what each failure does, the chance that grows with abuse, the warning lap, how a retiring car leaves
//   - the race setup: fuel from the trigger, counted as the car drives, the held refuelling, fuel weight 4 %
//   - Race Control in the rain: the grip pills, the cars on slicks, their top speed and brake on the virtual dongle; a car held for its
//     refuelling with Release; a failure that acts; the widgets Current Tyres, Weather Forecast and Tyre Wear with the grip
// Checks: what each screen must show, the commands the virtual dongle received, no hardware-test words, no window error.
// Screenshots go to SF_QA_OUT (else .tmp-test/racesystems-grip-shots), named rs-weather-*.png and rs-fuel-*.png. Run it off-screen:
//   NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron tools/qa/racesystems-grip-shots-electron.cts
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/racesystems-grip-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', process.env.SF_QA_APPDATA || path.resolve(__dirname, '../../.tmp-test/racesystems-grip-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 360000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    const url = win.webContents.getURL();
    if (done || !url.endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const shot = async (name: string) => {
      await wait(400);
      fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
      console.log('  shot', name);
    };
    const size = async (w: number, h: number) => {
      win.setMinimumSize(0, 0);
      win.setContentSize(w, h);
      await wait(500);
    };
    // a setting of an open form at the top of its scroll box
    const toKey = (key: string, up = 120) =>
      run(`document.querySelectorAll('details').forEach(d => (d.open = true));
        const k = document.querySelector('[data-key="${key}"]'); if (!k) return false; k.scrollIntoView({ block: 'start' });
        document.querySelectorAll('*').forEach(e => { if (e.scrollTop && e.contains(k)) e.scrollTop -= ${up}; }); return true;`);
    const noTestWords = async (where: string) =>
      assert.doesNotMatch(
        await run(`return document.body.innerText;`),
        /hardware test|race-night test/i,
        where + ': no hardware-test words'
      );
    const formOf = async (table: string, rec: string, key: string, name: string, must: RegExp[]) => {
      await run(`state.tab = 'setup'; state.setupSub = '${table}'; await render(); openForm('${table}', ${rec});`);
      await wait(1200);
      assert.ok(await toKey(key), name + ': ' + key);
      await wait(400);
      const html = await run(`return document.getElementById('dlg').innerHTML;`);
      for (const m of must) assert.match(html, m, name);
      await noTestWords(name);
      await shot(name);
      await run(`const c = document.getElementById('cancel'); if (c) c.click();`);
      await wait(400);
    };
    try {
      await size(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      // six drivers on six cars (four on Softs, two on Wets), a track, the four systems
      await run(`
        const names = ['Jeroen Bakker', 'Sanne de Vries', 'Pieter Jansen', 'Lotte Visser', 'Bram Mulder', 'Eva de Boer'];
        window.qaDrivers = [];
        for (let i = 0; i < 6; i++) qaDrivers.push(await api.add('drivers', { name: names[i] }));
        window.qaTrack = await api.add('tracks', { name: 'Club circuit', lanes: 2, cars: 6, length: 14 });
        window.qaWx = await api.add('weathersystems', { ...Wx.DEFAULTS, name: 'Club rain', startMode: 'director', clearingFor: 4 });
        window.qaTw = await api.add('tyrewearsystems', { ...TyreWear.defaults(), name: 'Club tyres', setsMode: 'none' });
        window.qaFuel = await api.add('fuelrules', { name: 'Club fuel', tank: 120, perLap: 2, rate: 10, empty: 'warn' });
        window.qaDm = await api.add('damagesystems', { ...Damage.defaults(), name: 'Club damage', failuresOn: 'on' });
        await oxOpen(OxigenSim.createSim({ cars: 6, drive: true }).asPort(), 'Virtual oXigen dongle (QA)', true);
        await setTimingHw('oxigen');`);
      await wait(1500);

      // ---- the forms ----
      console.log('The forms');
      await formOf('weathersystems', 'qaWx', 'wxGrip', 'rs-weather-grip-form', [
        /top speed \/ brake/,
        /id="f-wetOnDrySpeed"[^>]*value="78"/,
        /id="f-wetOnDryBrake"[^>]*value="55"/,
        /Hinder through/,
        /Deslots cost less in the wet/,
        /In steps over Clearing/
      ]);
      await formOf('tyrewearsystems', 'qaTw', 'wearFrom', 'rs-weather-tyre-form', [/What the car did/, /Per lane change/, /Per deslot/]);
      await formOf('tyrewearsystems', 'qaTw', 'wornBrake', 'rs-weather-tyre-brake-form', [/Follows the grip curve/]);
      await formOf('damagesystems', 'qaDm', 'failures', 'rs-fuel-failures-form', [
        /What the car does/,
        /Grows with abuse/,
        /Warn one lap before/,
        /Limps to the pit lane/
      ]);
      await run(`window.qaSetup = await api.add('racesetups', { name: 'Club Sprint', sessionType: 'race', laps: 30, track: qaTrack.id,
        weather: qaWx.id, tyreWear: qaTw.id, fuelRules: qaFuel.id, damageSystem: qaDm.id, carControl: 'on', ccBop: 'on' });`);
      await formOf('racesetups', 'qaSetup', 'fuelThrottle', 'rs-fuel-setup', [
        /Fuel use follows the trigger/,
        /As the car drives/,
        /Hold a car while it refuels/
      ]);

      // ---- the race in the rain on the virtual dongle ----
      console.log('The race');
      const layout = await run(`
        const W = Widgets, w = (t, x, y, o = {}, lane = null) => Object.assign(W.newWidget(t, lane, x, y), { opt: o });
        const widgets = [w('wxforecast', 10, 10, { showGrip: true }), w('tyre', 270, 10, { tyreGrip: true, tyreShow: 'both', tyreWarn: false }, 0),
          w('tyre', 270, 100, { tyreGrip: true, tyreShow: 'both', tyreWarn: false }, 1), w('tyrelife', 430, 10, { showBrake: true }, 3)];
        const rec = await api.add('layouts', { name: 'QA grip widgets', ratioW: 16, ratioH: 9, laneColors: [], widgets });
        return rec.id;`);
      await run(`
        if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
        state.race = { setup: { ...qaSetup, laps: 200, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0, layout: '${layout}' },
          track: qaTrack, rows: qaDrivers.map((d, i) => ({ driverId: d.id, carId: '' })) };
        state.tab = 'race';
        await render();
        live.actions.start();`);
      for (let t = 0; t < 80 && (await run(`return live.engine().cars.filter(c => c.laps.length >= 1).length;`)) < 5; t++) await wait(250);
      await run(
        `const e = live.engine(); e.cars.forEach((c, i) => { c.tyre = c.tyreOwn = i === 1 || i === 4 ? 'W' : 'S'; }); e.wxSet('wet', performance.now()); e.cars[3].twLife = 9; e.cars[3].twBrake = 58;`
      );
      await wait(1500);
      const sim = await run(`return oxu.port.sim.commands;`);
      console.log('  dongle commands:', JSON.stringify(sim));
      // car 3 on fresh slicks: 78 % from the weather, plus the fresh Soft's grip bonus (Tyre Wear); car 2 on wets: the fuel weight only
      const why = await run(`return live.engine().cars[2].ccLimit.why.map(w => w.src + ':' + w.pct + ':' + (w.delta ?? ''));`);
      console.log('  car 3 why:', JSON.stringify(why));
      assert.ok(
        why.some((w: string) => w.startsWith('weather:') && w.endsWith(':-22')),
        'car 3: the weather takes 22 %'
      );
      assert.ok(sim['3:2'] <= Math.round(2.55 * 82) && sim['3:2'] >= Math.round(2.55 * 78), 'car 3 on slicks: about 78 % top speed');
      assert.equal(sim['3:5'], Math.round(2.55 * 55), 'car 3 on slicks: brake 55');
      assert.equal(sim['2:5'], Math.round(2.55 * 85), 'car 2 on wets: brake 85');
      const bar = await run(`return document.querySelector('.rc-pills').textContent;`);
      assert.match(bar, /Grip: wet table/);
      assert.match(bar, /Deslots × 0\.5/);
      assert.match(bar, /4 cars on slicks/);
      const tower = await run(`return document.getElementById('rctower').textContent;`);
      assert.match(tower, /S 78 % · brake 55/);
      await noTestWords('race control');
      await run(`scrollTo(0, 0);`);
      await shot('rs-weather-race-control');
      // a car held for its refuelling, a failure that acts and one about to strike
      // (a tank with room: the refuelling is its own key of the stop's one hold, and ends when the tank is full)
      await run(`live.engine().cars[4].fuel = 60; const s = oxu.port.sim; s.pit(5); `);
      await wait(800);
      await run(`oxu.port.sim.throttle(5, 0);`);
      await wait(1200);
      const held = await run(`return !!(live.engine().cars[4].holds && live.engine().cars[4].holds.refuel);`);
      assert.equal(held, true, 'car 5 is held for its refuelling');
      await run(
        `const e = live.engine(); e.giveFailure(1, 1, performance.now()); e.cars[2].failWarn = { k: 3, lap: e.cars[2].laps.length };`
      );
      await wait(1500);
      const t2 = await run(`return document.getElementById('rctower').textContent;`);
      assert.match(t2, /Refuelling/);
      assert.match(t2, /Release/);
      assert.match(t2, /Slow Puncture \d+ %/);
      assert.match(t2, /Sounds rough|Engine Failure 70 %/);
      assert.equal(await run(`return oxu.port.sim.commands['5:2'];`), 0, 'held at 0 % on the dongle');
      await shot('rs-fuel-race-control');
      await run(`document.querySelector('[data-rc-chip="refuelend"]').click();`);
      await wait(800);
      assert.equal(
        await run(`return !!(live.engine().cars[4].holds && live.engine().cars[4].holds.refuel);`),
        false,
        'Release ends the refuelling'
      );
      await run(`oxu.port.sim.car(5).power = undefined; oxu.port.sim.pit(5, false);`);
      // the widgets on the race screen
      await run(`const b = document.querySelector('[data-rc="fullscreen"]'); if (b) b.click();`);
      await wait(1200);
      await shot('rs-weather-widgets');
      await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
      await run(`live.actions.stop(true);`);
      await wait(800);
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('RACE SYSTEMS GRIP SHOTS PASSED');
      app.exit(0);
    } catch (e) {
      console.error(e);
      try {
        await shot('rs-failure');
        console.error('window errors:', await run('return window.qaErrors||[];'));
      } catch {
        /* the window may be gone */
      }
      app.exit(1);
    }
  })
);
require('../../main');
