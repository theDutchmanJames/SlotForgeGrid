// SlotForge Grid, oXigen speed effects: the new screens in the real app, with the virtual oXigen dongle (docs/previews/oxigen-speed-effects.html
// and chrono-rms-comparison.html, option A of each):
//   - Timing Hardware › oXigen: Free driving and driver levels (R13, O8)
//   - Balance of Power settings: How it acts on the cars (O1)
//   - the race setup's Car control section (O8, O9, O10, O13) and Home with a level per row (O8)
//   - Race Control's Car control folder: why each car is at its speed, and the car panel of one car (R5), live on the virtual dongle
//   - the Speed Limits and Speed Limit widgets on the race screen
// Checks: what each screen must show, the commands the virtual dongle received, no window error.
// Screenshots go to SF_QA_OUT (else .tmp-test/oxigen-speed-shots), named oxigen-speed-*.png. Run it off-screen:
//   NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron tools/qa/oxigen-speed-shots-electron.cts
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/oxigen-speed-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/oxigen-speed-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 300000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    const url = win.webContents.getURL();
    if (done || !url.endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const shot = async (name: string) => {
      await wait(350);
      fs.writeFileSync(path.join(out, 'oxigen-speed-' + name + '.png'), (await win.webContents.capturePage()).toPNG());
      console.log('  shot', name);
    };
    const size = async (w: number, h: number) => {
      win.setMinimumSize(0, 0);
      win.setContentSize(w, h);
      await wait(500);
    };
    const into = (sel: string) =>
      run(`const e = document.querySelector(${JSON.stringify(sel)}); if (e) e.scrollIntoView({ block: 'start' }); return !!e;`);
    try {
      await size(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      // six drivers (two children with levels), a track, Balance of Power through fuel and top speed
      await run(`
        const names = [['Jeroen Bakker', ''], ['Sanne de Vries', 'club'], ['Mila Bakker', 'kid'], ['Thijs Bakker', 'rookie'], ['Bram Mulder', ''], ['Eva de Boer', '']];
        window.qaDrivers = [];
        for (const [n, level] of names) qaDrivers.push(await api.add('drivers', { name: n, level }));
        window.qaTrack = await api.add('tracks', { name: 'Speed QA', lanes: 2, cars: 6, length: 12 });
        state.settings = await api.setSettings({ bopMode: 'manual', bopPercent: 8, bopVia: 'both', bopRoom: 6, bopMaxHinder: 15 });
        await oxOpen(OxigenSim.createSim({ cars: 6 }).asPort(), 'Virtual oXigen dongle (QA)', true);
        await setTimingHw('oxigen');`);
      await wait(1500);

      // ---- Timing Hardware › oXigen: free driving and the driver levels ----
      console.log('Timing Hardware › oXigen');
      await run(`state.tab = 'settings'; state.settingsSub = 'hardware'; state.hwSub = 'oxigen'; await render();`);
      await wait(1200);
      const tab = () =>
        run(
          `const b = [...document.querySelectorAll('button, a, [role=tab]')].find(x => x.textContent.trim() === 'Free driving and driver levels'); if (b) b.click(); return !!b;`
        );
      assert(await tab(), 'the Free driving and driver levels tab');
      await wait(500);
      assert(await run(`return !!document.getElementById('ox-drive');`), 'the Let the cars drive button');
      await run(`document.getElementById('ox-drive').click();`);
      await wait(800);
      await tab();
      await wait(400);
      const simState = await run(`return oxu.port.sim.state;`);
      assert.equal(simState, 'free', 'Let the cars drive: the dongle is in free race');
      await into('.ox-free');
      await run(`scrollBy(0, -80);`);
      await shot('dongle-page');
      await run(`document.getElementById('ox-halt').click();`);
      await wait(600);
      assert.equal(await run(`return oxu.port.sim.state;`), 'stop', 'Stop the cars');

      // ---- Balance of Power settings: how it acts on the cars ----
      console.log('Balance of Power settings');
      await run(`state.tab = 'setup'; state.setupSub = 'bop'; await render();`);
      await wait(1200);
      await run(`const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Edit'); if (b) b.click();`);
      await wait(1200);
      await run(
        `const s = document.getElementById('bop-section-speed'); if (s) { s.open = true; s.scrollIntoView({ block: 'start' }); scrollBy(0, -90); }`
      );
      await wait(500);
      const bopText = await run(`return document.getElementById('bop-section-speed').textContent;`);
      assert.match(bopText, /Balance of Power works through/);
      assert.match(bopText, /The field 94 %/);
      await shot('bop-form');

      // ---- the race setup: the Car control section ----
      console.log('Race setup, Car control');
      await run(`
        window.qaSetup = await api.add('racesetups', { name: 'Family night', sessionType: 'race', laps: 40, track: qaTrack.id, bop: 'on', carControl: 'on', ccBop: 'on', ccLevels: 'on', ccFuelWeight: 5, ccBrakeFail: 50, ccBrakeWet: 80, ccBrakeAll: 100, oxSoftRestart: 3 });
        state.tab = 'setup'; state.setupSub = 'racesetups'; await render();
        openForm('racesetups', qaSetup);`);
      await wait(1200);
      await run(`document.querySelectorAll('details').forEach(d => { if (/Car control/.test(d.querySelector('summary')?.textContent || '')) d.open = true; });
        const k = document.querySelector('[data-key="ccLevels"]'); if (k) { k.scrollIntoView({ block: 'start' }); document.querySelectorAll('*').forEach(e => { if (e.scrollTop && e.contains(k)) e.scrollTop -= 140; }); }`);
      await wait(500);
      const form = await run(`return document.getElementById('dlg').innerHTML;`);
      assert.match(form, /Fuel weight: a full tank costs/);
      assert.match(form, /Use the drivers' levels/);
      assert.doesNotMatch(form, /hardware test/i, 'no hardware-test marks in the app (the user)');
      await shot('setup-form');
      await run(`const c = document.getElementById('cancel'); if (c) c.click();`);
      await wait(400);

      // ---- Home: a level per row, changed for this race ----
      console.log('Home, the levels');
      await run(`
        state.settings = await api.setSettings({ lastSetupId: qaSetup.id, assignments: { [qaSetup.id]: qaDrivers.map((d, i) => ({ driverId: d.id, carId: '', ...(i === 1 ? { level: 'pro' } : {}) })) } });
        state.tab = 'home'; await render();`);
      await wait(1500);
      const lv = await run(`return [...document.querySelectorAll('.cc-level .cc-lvtag')].map(x => x.textContent);`);
      console.log('  levels:', JSON.stringify(lv));
      assert.deepEqual(
        lv.slice(0, 4),
        ['Full speed', 'Pro 100 %', 'Kid 50 %', 'Rookie 75 %'],
        'the level of each row (row 2 changed to Pro for this race)'
      );
      await into('.cc-level');
      await run(`scrollBy(0, -260);`);
      await shot('home-levels');

      // ---- the race: Race Control's Car control folder and the widgets ----
      console.log('The race');
      const layout = await run(`
        const W = Widgets, w = (t, x, y, o = {}, lane = null) => Object.assign(W.newWidget(t, lane, x, y), { opt: o });
        const widgets = [w('speedlimits', 10, 10, { rows: 6 }), w('speedlimit', 370, 10, {}, 0), w('speedlimit', 370, 130, {}, 2), w('speedlimit', 580, 10, {}, 5)];
        widgets[0].h = 260;
        const rec = await api.add('layouts', { name: 'QA speed widgets', ratioW: 16, ratioH: 9, laneColors: [], widgets });
        return rec.id;`);
      await run(`
        if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
        state.race = { setup: { ...qaSetup, laps: 200, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0, layout: '${layout}', ccBrakeAll: 90 },
          track: qaTrack, rows: qaDrivers.map((d, i) => ({ driverId: d.id, carId: '' })) };
        state.tab = 'race';
        await render();
        live.actions.start();`);
      for (let t = 0; t < 80 && (await run(`return live.engine().cars.filter(c => c.laps.length >= 1).length;`)) < 5; t++) await wait(250);
      // what the preview shows: a hindered and a helped car, worn tyres, a damaged Rookie, a car held at a Service Stop; car 5 set by hand
      await run(`
        const e = live.engine();
        e.cars[0].bop = -8; e.cars[1].bop = 6; e.cars[4].tw = -3; e.cars[3].dmgLvl = 0; e.cars[5].pitHold = { start: performance.now() };
        live.device.carControl.setManual(4, { max: 80, min: 0, brake: 70, pit: 35 });`);
      await wait(1500);
      const sim = await run(`const s = oxu.port.sim; return { c: s.commands, q: s.queues, dropped: s.dropped };`);
      console.log('  dongle commands:', JSON.stringify(sim.c));
      assert.equal(sim.c['5'], 230, 'the brake of every car (90 %) reached the dongle');
      assert.equal(sim.c['5:5'], 179, 'car 5: brake 70 %');
      assert.equal(sim.c['5:1'], 89, 'car 5: pit-lane speed 35 %');
      assert.equal(sim.c['3:3'] & 0x3f, Math.round((127 * 8) / 100) >> 1, 'car 3 (Kid): its minimum speed');
      assert.equal(sim.c['1:2'], Math.round(2.55 * 86), 'car 1: BoP −8 % from the field of 94 %');
      assert.deepEqual(sim.dropped, [], 'the dongle dropped nothing');
      await run(
        `const f = document.getElementById('fd-carcontrol'); if (f) { f.open = true; f.querySelectorAll('details').forEach(d => (d.open = true)); }`
      );
      await wait(600);
      const why = await run(`return document.getElementById('ccpanel').textContent;`);
      console.log('  why:', why.slice(0, 500));
      assert.match(why, /BoP −8 %/);
      assert.match(why, /Field 94 %/);
      assert.match(why, /BoP \+6 % \(helped\)/);
      assert.match(why, /Kid 50 %/);
      assert.match(why, /Service Stop/);
      await into('#fd-carcontrol');
      await run(`scrollBy(0, -130);`);
      await shot('race-control');
      await run(`document.querySelector('[data-cc-car="4"]').click();`);
      await wait(600);
      const panel = await run(`return document.querySelector('.cc-panel').textContent;`);
      assert.match(panel, /Back to the driver/);
      assert.doesNotMatch(panel, /hardware test/i, 'no hardware-test marks in the app (the user)');
      assert.match(
        panel,
        /3 of 5/,
        'car 5 uses three slots: top speed, brake (also the global code) and pit-lane speed (no minimum lap time on this track)'
      );
      await run(`document.querySelector('.cc-panel').scrollIntoView({ block: 'end' });`);
      await shot('car-panel');
      await run(`const b = document.querySelector('[data-rc="fullscreen"]'); if (b) b.click();`);
      await wait(1200);
      const wtext = await run(`return [...document.querySelectorAll('.ccw-t, .ccw-c')].map(x => x.textContent).join(' | ');`);
      console.log('  widgets:', wtext.slice(0, 300));
      assert.match(wtext, /Jeroen Bakker/);
      assert.match(wtext, /STOP/);
      await shot('widgets');
      await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
      await run(`document.documentElement.dataset.theme = 'light';`);
      await into('#fd-carcontrol');
      await run(`scrollBy(0, -130);`);
      await shot('race-control-light');
      await run(`document.documentElement.dataset.theme = state.settings.theme || 'dark';`);
      await run(`live.actions.stop(true);`);
      await wait(800);
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('OXIGEN SPEED SHOTS PASSED');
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
