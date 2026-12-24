// SlotForge Grid: the Carrera features of the firmware study in the real app, with the virtual Control Unit (which models the firmware: the
// pending key, phase 7, the false starter's lamp, the CU's fuel 0-14, J6091). Screenshots of:
//   carrera-device-program   the device page: Program the field (drivers' levels), the CU keys, Code a car
//   carrera-device-cu        the device page: the Control Unit section (keep awake, read-back, power-up menus), the sensor test, firmware
//   carrera-jump-card        Race Control after a jump start: the jump-start card with the lamps and a button per car
//   carrera-widgets          the race screen with the Carrera Control Unit widgets (CU Fuel Strategy, Box Call, Jump Start, Held Cars)
//   carrera-live-fuel        Live Race, the classic board with the CU fuel (EMPTY · no laps, the Limit column: held)
//   carrera-setup            the race setup form: Car control on a Carrera track (holds, slow-downs) and Red (hold every car)
// Screenshots go to SF_QA_OUT (else .tmp-test/carrera-shots). Run it off-screen with a temporary appData (app.setPath below):
//   NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron tools/qa/carrera-shots-electron.cts
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/carrera-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/carrera-shots-' + process.pid));
app.disableHardwareAcceleration();
let done = false,
  liveWin: Electron.BrowserWindow | null = null;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 300000).unref();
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
      await wait(400);
      fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG());
      console.log('  shot', name);
    };
    const size = async (w: number, h: number, bw = win) => {
      bw.setMinimumSize(0, 0);
      bw.setContentSize(w, h);
      await wait(500);
    };
    const until = async (code: string, ms = 20000) => {
      for (let t = 0; t < ms / 100; t++) {
        if (await run(code)) return true;
        await wait(100);
      }
      return false;
    };
    try {
      await size(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      await run(`
        window.qaDrivers = [];
        for (const n of ['Jeroen Bakker', 'Sanne de Vries', 'Pieter Jansen', 'Lotte Visser', 'Bram Mulder', 'Eva de Boer']) qaDrivers.push(await api.add('drivers', { name: n }));
        window.qaTrack = await api.add('tracks', { name: 'Carrera QA', lanes: 2, cars: 6, length: 12 });
        await api.setSettings({ cuOptions: { fuelSource: 'cu', tower: true, fill: 'new' } }); state.settings = await api.getSettings();
        await Devices.get('carrera').useVirtual();`);
      await wait(2000);
      await run(
        `CarreraUi.sim.setMode(5); await setTimingHw('carrera'); state.settings = await api.setSettings({ cuOptions: { ...(state.settings.cuOptions || {}), startWait: false } }); state.tab='settings'; state.settingsSub='hardware'; state.hwSub='carrera'; await render();`
      );
      await wait(1500);
      // ---- the device page ----
      const open = async (id: string) => {
        await run(
          `const b = document.querySelector('[data-sr-sec="${id}"]') || document.querySelector('[data-interface-go="${id}"]'); if (b) b.click();`
        );
        await wait(400);
      };
      await open('program');
      for (const [a, l] of [
        [1, 'kid'],
        [2, 'rookie'],
        [3, 'club'],
        [4, 'pro']
      ]) {
        const n = await run(
          `const all = [...document.querySelectorAll('[data-cu-level="${a}"]')]; all.forEach(s => { s.value = '${l}'; s.dispatchEvent(new Event('change', { bubbles: true })); }); return all.length;`
        );
        if (n !== 1) console.log('  level selects for address', a, n);
        await wait(150);
      }
      await open('program');
      await shot('carrera-device-program');
      const prog = await run(`return [...document.querySelectorAll('.cu-field tbody tr')].map(r => r.textContent);`);
      assert.match(prog[0], /Kid.*6.*8.*7/, 'Program the field: the Kid values');
      assert.match(prog[4], /–.*–.*–/, 'address 5: not written');
      // write the field to the virtual Control Unit: it records what each car was programmed to
      await run(
        `await CarreraUi.programField([[1,'kid'],[2,'rookie'],[3,'club'],[4,'pro']].map(([address, level]) => ({ address, level })));`
      );
      const programmed = await run(`return CarreraUi.sim.state && JSON.stringify(Object.keys(Devices.get('carrera').info()))`);
      console.log('  programmed (info keys):', programmed);
      await wait(2500);
      await open('cu');
      await shot('carrera-device-cu');
      assert(
        await run(`return !!document.querySelector('#cu-awake') && document.querySelectorAll('.cu-powerup tr').length === 6;`),
        'the Control Unit section'
      );
      assert.equal(await run(`return /hardware test/i.test(document.body.textContent);`), false, 'no hardware-test words in the app');
      // ---- a race on the Control Unit's fuel, with the widgets ----
      const layout = await run(`
        const W = Widgets, w = (t, x, y, o = {}, lane = null) => Object.assign(W.newWidget(t, lane, x, y), { opt: o });
        const widgets = [w('cufuel', 10, 10), w('cubox', 440, 10, {}, 0), w('cubox', 440, 100, {}, 2), w('cujump', 650, 10), w('cuhold', 650, 130)];
        const rec = await api.add('layouts', { name: 'QA Carrera widgets', ratioW: 16, ratioH: 9, laneColors: [], widgets });
        return rec.id;`);
      await run(`
        if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
        state.race = { setup: { name: 'Club night', sessionType: 'race', laps: 40, endRule: 'all', firstLap: 'count', layout: '${layout}', cuHold: 'on', cuJumpRule: 'time', cuJumpSecs: 5 },
          track: qaTrack, rows: qaDrivers.map(d => ({ driverId: d.id, carId: '' })) };
        state.tab = 'race';
        await render();
        live.actions.start();`);
      // the start walk: START, all red, START; then a jump start by car 3 during the count
      assert(
        await until(`return CarreraUi.link.status && CarreraUi.link.status.start >= 2 && CarreraUi.link.status.start <= 6;`),
        'the CU counts down'
      );
      await run(`CarreraUi.sim.falseStart(3);`);
      assert(await until(`return CarreraUi.link.status && CarreraUi.link.status.start === 9;`), 'phase 9: the false start');
      assert.equal(await run(`return CarreraUi.sim.state.lamp;`), 4, 'car 3 blinks L4');
      await wait(800);
      await run(`if (typeof rcGhostDraw === 'function') rcGhostDraw();`);
      await shot('carrera-jump-card');
      assert(await run(`return !!document.querySelector('.cu-jump [data-cu-jump="3"]');`), 'the jump-start card with car 3');
      await run(`document.querySelector('.cu-jump [data-cu-jump="3"]').click();`);
      await wait(300);
      assert.equal(await run(`return live.engine().cars[2].extraMs || 0;`), 5000, 'car 3: 5 s added');
      // start again: the walk arms (phase 9 → 1) and counts; the race goes at phase 7
      await run(`live.actions.start();`);
      assert(await until(`return live.phase === 'running';`, 30000), 'the race runs after the restart');
      // drive a while; then car 2 runs dry and car 4 waits in a held Service Stop
      for (let t = 0; t < 60 && !(await run(`return live.engine().cars.filter(c => c.laps.length >= 3).length >= 5;`)); t++)
        await wait(250);
      await run(`CarreraUi.sim.setFuel(2, 0); CarreraUi.sim.setFuel(3, 3); live.engine().cars[3].pitHold = true;`);
      await wait(2000);
      await run(`const b = document.querySelector('[data-rc="fullscreen"]'); if (b) b.click();`);
      await wait(1200);
      await shot('carrera-widgets');
      await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
      const dev = await run(`return live.engine().cars.map(c => c.dev);`);
      console.log('  car.dev:', JSON.stringify(dev).slice(0, 600));
      assert.equal(dev[1].fuel, 0, 'car 2: empty');
      assert.equal(dev[1].box, 'empty');
      assert.equal(dev[3].held, 'Service Stop', 'car 4: held by host throttle');
      assert((await run(`return CarreraUi.sim.host;`))[3] === 0, 'the virtual CU holds address 4 at 0');
      // Live Race, the classic board with the Control Unit's fuel and the Limit column
      if (!liveWin) await run(`api.liveOpen();`);
      for (let i = 0; i < 60 && !liveWin; i++) await wait(250);
      const lw = liveWin!;
      await wait(1500);
      await run(
        `const G = LiveGrid; let g = G.gridOf(state.settings); g = G.resize(g, 1, 1); if (!g.boards.length) g = G.add(g, 1, 1, { design: '' });
         g = G.setOpt(g, 0, { design: '', devId: true, devPit: true, devLimit: true, devFuel: true, devSpecial: true });
         state.settings = await api.setSettings({ liveGrid: g }); LiveView.go('timing'); await new Promise(r => setTimeout(r, 200)); LiveView.go('board');`,
        lw
      );
      await size(1440, 900, lw);
      await wait(1500);
      await shot('carrera-live-fuel', lw);
      const board = await run(`return document.querySelector('#lv-board') ? document.querySelector('#lv-board').textContent : '';`, lw);
      assert.match(board, /EMPTY · no laps/, 'Live Race: the empty tank');
      await run(`live.engine().cars[3].pitHold = false; live.actions.stop(true);`);
      for (let i = 0; i < 100 && !(await run(`return live.phase === 'review';`)); i++) await wait(50);
      await run(`live.actions.finalize();`);
      await wait(1500);
      await run(`if (live && live.leave) { live.leave(); live.alive = false; } state.race = null; state.tab = 'home'; await render();`);
      // ---- the race setup form: Car control on a Carrera track ----
      await run(`state.tab = 'database'; await render(); openForm('racesetups', null);`);
      await wait(1200);
      await run(`
        const kind = document.querySelector('[data-kind="race"]'); if (kind) kind.click();
        document.querySelectorAll('details.fgroup').forEach(d => d.open = ['trackmate', 'start'].includes(d.dataset.fg));
        const leaf = [...document.querySelectorAll('#dlg *')].find(e => e.children.length === 0 && e.textContent.trim() === 'Car control');
        if (leaf) (leaf.closest('button,a,[role="button"],[data-rail]') || leaf.parentElement).click();
        await new Promise(r => setTimeout(r, 400));
        const t = document.querySelector('[data-key="cuHold"]'); if (t) t.scrollIntoView({ block: 'start' });`);
      await wait(800);
      await shot('carrera-setup');
      assert(
        await run(`return !!document.querySelector('[data-key="cuHold"]') && !!document.querySelector('[data-key="cuSlow"]');`),
        'the Carrera car control settings'
      );
      await run(`const c = document.querySelector('#dlg [data-act="cancel"], #dlg .btn-cancel'); if (c) c.click();`);
      await run(`await Devices.get('carrera').close(); await setTimingHw('none');`);
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('CARRERA SHOTS PASSED');
      app.exit(0);
    } catch (e) {
      console.error(e);
      try {
        await shot('carrera-failure');
        console.error('window errors:', await run('return window.qaErrors||[];'));
      } catch {
        /* the window may be gone */
      }
      app.exit(1);
    }
  })
);
require('../../main');
