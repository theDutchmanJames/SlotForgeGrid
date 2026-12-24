// SlotForge Grid: the oXigen race rules in the real app, with the virtual dongle (docs/previews race-rules-devices.html and
// chrono-rms-comparison.html, option A of each): the race setup (Start and flags, Pits and service, Push-to-pass), the slow-down penalty,
// the Dongle section (firmware of controller and car apart, restart, radio power), Race Control's oXigen row under yellow with the lanes locked
// and an automatic call, the Info column of Live Race, the oXigen Race Rules widgets and Bring the cars in after the flag.
// Checks: what each piece must show, what the virtual dongle was sent, no window error.
// Screenshots go to SF_QA_OUT (else .tmp-test/oxigen-rules-shots), named oxigen-rules-*.png. Run it off-screen:
//   NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron tools/qa/oxigen-rules-shots-electron.cts
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/oxigen-rules-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/oxigen-rules-' + process.pid));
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
      await wait(300);
      fs.writeFileSync(path.join(out, 'oxigen-rules-' + name + '.png'), (await w.webContents.capturePage()).toPNG());
      console.log('  shot', name);
    };
    const size = async (w: number, h: number, bw = win) => {
      bw.setMinimumSize(0, 0);
      bw.setContentSize(w, h);
      await wait(500);
    };
    try {
      await size(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      const names = ['Jeroen Bakker', 'Sanne de Vries', 'Pieter Jansen', 'Lotte Visser', 'Bram Mulder', 'Eva de Boer'];
      // the virtual dongle: six cars, controllers 4.12 to 4.17, the car of controller 6 never reports its firmware
      await run(`
        window.qaDrivers = [];
        for (const n of ${JSON.stringify(names)}) qaDrivers.push(await api.add('drivers', { name: n }));
        window.qaTrack = await api.add('tracks', { name: 'Rules QA', lanes: 2, cars: 6, length: 12 });
        const sim = OxigenSim.createSim({ cars: [1, 2, 3, 4, 5, 6].map(id => ({ id, lapMs: 5200 + id * 120, noise: 200, ...(id === 6 ? { carFirmware: null } : id === 4 ? { carFirmware: { major: 4, minor: 14 } } : {}) })) });
        [17, 17, 15, 17, 12, 17].forEach((m, i) => (sim.cars[i].firmware.minor = m));
        window.qaSim = sim;
        await oxOpen(sim.asPort(), 'Virtual oXigen dongle (QA)', true);
        await setTimingHw('oxigen');
        state.settings = await api.getSettings();`);
      await wait(2500);

      // ---- the Dongle section (R1, R2, R3) ----
      await run(`state.tab = 'settings'; state.settingsSub = 'hardware'; state.hwSub = 'oxigen'; await render();`);
      await wait(1200);
      // (the sections of the dongle page as the page draws them, on a panel over the page: the page shows one section at a time)
      const tab = (id: string) =>
        run(`document.getElementById('qa-panel')?.remove(); const d = document.createElement('div'); d.id = 'qa-panel';
          d.style.cssText = 'position:fixed;inset:70px 40px 40px 520px;overflow:auto;z-index:9999;padding:24px;border-radius:14px;background:var(--panel,#1b1f26);box-shadow:0 10px 40px #0008';
          d.innerHTML = '<h2 style="margin:0 0 12px">' + (${JSON.stringify(id)} === 'dongle' ? 'Dongle' : 'Controllers') + '</h2>' + (${JSON.stringify(id)} === 'dongle' ? '<div id="ox-dongle-qa">' + oxDongleHtml() + '</div>' : oxCarsHtml());
          document.body.appendChild(d);`);
      await tab('cars');
      await wait(1200);
      await shot('dongle');
      const dg = await run(
        `return { th: [...document.querySelectorAll('.ox-cars th')].map(x => x.textContent), old: document.querySelectorAll('.ox-cars .ox-old').length, tiles: [...document.querySelectorAll('.ox-tile')].map(x => x.textContent), restart: !!document.getElementById('ox-restart'), radio: document.querySelectorAll('[data-ox-rf]').length };`
      );
      console.log('  dongle:', JSON.stringify(dg));
      assert(dg.th.includes('Controller fw') && dg.th.includes('Car fw'), 'R1: the firmware of controller and car apart');
      assert(dg.old >= 3, 'R1: controllers 4.15 and 4.12 and car 4.14 are older than 4.16');
      assert(dg.restart && dg.radio === 4, 'R2 and R3 in the Dongle section');
      // the radio power: Low (1) goes to the dongle as command 4
      await run(
        `document.getElementById('qa-panel')?.remove(); oxLink().globalCommand('rfPower', 1); await api.setSettings({ oxOptions: { ...oxOptions(), rfPower: 1 } }); state.settings = await api.getSettings();`
      );
      await wait(1200);
      assert.equal(await run(`return qaSim.rfPower;`), 1, 'R3: command 4 reached the virtual dongle');
      await tab('dongle');
      await wait(600);
      await shot('dongle-radio');

      // ---- the race setup: Start and flags, Pits and service, Push-to-pass ----
      await run(
        `document.getElementById('qa-panel')?.remove(); state.tab = 'setup'; await render(); openForm('racesetups', null, { sessionType: 'race', name: 'Club Sprint', oxLanes: 'locked', oxPitLimit: 'on', oxP2p: 'gap' });`
      );
      await wait(1500);
      for (const [name, key] of [
        ['setup-start', 'oxStart'],
        ['setup-pits', 'oxPitLimit'],
        ['setup-push', 'oxP2p']
      ]) {
        const rail = key === 'oxStart' ? 'start' : key === 'oxPitLimit' ? 'service' : 'rules';
        await run(`const r = document.querySelector('[data-rail="${rail}"]'); if (r) r.click(); await new Promise(z => setTimeout(z, 400));
          const f = document.querySelector('[data-key="${key}"]'); if (f) f.scrollIntoView({ block: 'start' });`);
        await wait(700);
        await shot(name);
      }
      const formText = await run(
        `return document.querySelector('dialog[open]') ? document.querySelector('dialog[open]').textContent : document.body.textContent;`
      );
      for (const want of [
        'Lane changes under yellow',
        'A car off the track calls after (ms)',
        'Limit the speed in the pit lane',
        'A push starts when'
      ])
        assert(formText.includes(want), 'the race setup shows: ' + want);
      assert(!/hardware test/i.test(formText), 'no hardware-test mark in the race setup');
      await run(`const d = document.querySelector('dialog[open]'); if (d) d.close();`);
      await wait(500);

      // ---- the slow-down penalty in a penalty system ----
      await run(
        `const ps = await api.add('penaltysystems', { name: 'Club rules 2026', types: [{ name: 'Contact', points: 0, effect: 'slow', amount: 2, pct: 80 }, { name: 'Unsafe rejoin', points: 1, effect: 'pit', amount: 10 }] }); openForm('penaltysystems', ps);`
      );
      await wait(1500);
      await run(`const b = document.getElementById('pt-box'); if (b) b.scrollIntoView({ block: 'center' });`);
      await wait(600);
      await shot('penalty-slow');
      assert(
        await run(`return !!document.querySelector('#pt-box option[value="slow"][selected], #pt-box .ptslow');`),
        'O7: the slow-down effect'
      );
      await run(`const d = document.querySelector('dialog[open]'); if (d) d.close();`);
      await wait(500);

      // ---- a race with the rules: Race Control under yellow with the lanes locked, an automatic call, push-to-pass, a slow-down ----
      const layout = await run(`
        const W = Widgets, w = (t, x, y, lane = null) => W.newWidget(t, lane, x, y);
        const widgets = [w('oxrules', 10, 10), w('oxpush', 280, 10, 0), w('oxpush', 470, 10, 1), w('oxcar', 280, 120, 2), w('oxcar', 530, 120, 3), w('leaderboard', 10, 200)];
        const rec = await api.add('layouts', { name: 'QA oXigen rules', ratioW: 16, ratioH: 9, laneColors: [], widgets });
        return rec.id;`);
      await run(`
        state.race = { setup: { name: 'Club Sprint', sessionType: 'race', laps: 30, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0, layout: '${layout}',
            oxLanes: 'locked', oxPitLimit: 'on', oxPitSpeed: 35, oxP2p: 'gap', oxP2pGap: 3, oxAutoCall: 2000 },
          track: qaTrack, rows: qaDrivers.map(d => ({ driverId: d.id, carId: '' })) };
        state.tab = 'race';
        await render();
        live.actions.start();`);
      for (let i = 0; i < 80 && (await run(`return live.engine().cars.filter(c => c.laps.length >= 2).length;`)) < 5; i++) await wait(250);
      // car 3 gets a slow-down penalty (set on the car as the engine does), car 4 leaves the slot: after 2 s the yellow comes by itself
      await run(
        `const e = live.engine(); e.cars[2].slowPen = { pct: 80, until: e.cars[2].laps.length + 20, name: 'Contact' }; qaSim.deslot(4); qaSim.pit(2);`
      );
      await wait(3200);
      const rc = await run(
        `return { flag: live.engine().flag, calls: live.engine().calls.filter(c => c.open).map(c => c.car), pills: [...document.querySelectorAll('.oxr-pill')].map(x => x.textContent), state: qaSim.state, lanes: qaSim.lanesLocked, pit: qaSim.pitSpeedOf(1) };`
      );
      console.log('  race control:', JSON.stringify(rc));
      assert.equal(rc.flag, 'yellow', 'O4: the automatic call raised the yellow flag');
      assert.deepEqual(rc.calls, [3], 'O4: the call names car 4');
      assert.equal(rc.state, 'flag-nolane', 'O3: state 15 under yellow');
      assert(rc.pills.includes('Lanes locked'), 'O3: the pill on Race Control');
      assert.equal(rc.pit, OxigenRulesLibPit(), 'O5: command 1 at 35 %');
      await run(`scrollTo(0, 0); document.querySelectorAll('*').forEach(e => { if (e.scrollTop) e.scrollTop = 0; });`);
      await shot('racecontrol-yellow');
      // the live track power at 80 %, then back to green
      await run(`document.querySelector('[data-oxr="power"][data-v="80"]').click();`);
      await wait(600);
      assert.equal(
        await run(`return qaSim.maxSpeed;`),
        102 /* the pace speed is a share (50 %) of the track power: a yellow is never faster than green */,
        'R4: under yellow the pace follows the track power'
      );
      await run(
        `qaSim.deslot(4, false); live.engine().calls.filter(c => c.open).forEach(c => live.actions.callResolve(c.id, 'resume', { resume: true }));`
      );
      await wait(1500);
      // (the track power is in each car's own limit while the race is green; the dongle's own maximum is back at full then)
      assert.deepEqual(
        await run(`return [qaSim.maxSpeed, qaSim.speedOf(1)];`),
        [255, 194],
        'R4: green at 80 % of 255, less the 95 % of the push-to-pass field, in the car itself'
      );
      await shot('racecontrol-green');
      // the Info column of Live Race
      if (!liveWin) await run(`api.liveOpen();`);
      for (let i = 0; i < 60 && !liveWin; i++) await wait(250);
      assert(liveWin, 'the Live Race window opens');
      const lw = liveWin!;
      await wait(1500);
      await run(
        `const G = LiveGrid; let g = G.gridOf(state.settings); g = G.resize(g, 1, 1); if (!g.boards.length) g = G.add(g, 1, 1, { design: '' });
         g = G.setOpt(g, 0, { design: '', devId: true, devLink: true, devPit: true, devLimit: true, devInfo: true });
         state.settings = await api.setSettings({ liveGrid: g }); LiveView.go('timing'); await new Promise(r => setTimeout(r, 200)); LiveView.go('board');`,
        lw
      );
      await size(1440, 900, lw);
      await wait(2000);
      await shot('live-info', lw);
      const info = await run(
        `return [...document.querySelectorAll('#lv-board .dv-info, #lv-board .dv-rule')].map(x => x.textContent);`,
        lw
      );
      console.log('  live info:', JSON.stringify(info));
      assert(
        info.some((x: string) => /On track/.test(x)),
        'R11: On track'
      );
      assert(
        info.some((x: string) => /In the pit lane/.test(x)),
        'R11: In the pit lane'
      );
      assert(
        info.some((x: string) => /SLOW 80/.test(x)),
        'O7: the slow-down'
      );
      // the widgets on the race screen
      await run(`const b = document.querySelector('[data-rc="fullscreen"]'); if (b) b.click();`);
      await wait(1500);
      await shot('widgets');
      const wtext = await run(`return [...document.querySelectorAll('.oxw')].map(x => x.textContent).join(' | ');`);
      console.log('  widgets:', wtext.slice(0, 300));
      assert(/Track power\s*80 %/.test(wtext), 'Track Rules: the live track power');
      await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
      await wait(800);
      // after the flag: bring the cars in
      await run(`qaSim.pit(2, false); live.actions.stop(true);`);
      for (let i = 0; i < 100 && !(await run(`return live.phase === 'review';`)); i++) await wait(50);
      await wait(1500);
      await run(`scrollTo(0, 0); document.querySelectorAll('*').forEach(e => { if (e.scrollTop) e.scrollTop = 0; });`);
      const can = await run(`const b = document.querySelector('#rcoxfin [data-oxr="bring"]'); return !!b && b.offsetParent !== null;`);
      assert(can, 'O16: Bring the cars in after the flag, every car on the track');
      await shot('bringin');
      await run(`document.querySelector('#rcoxfin [data-oxr="bring"]').click();`);
      await wait(1500);
      const br = await run(`return { state: qaSim.state, min: qaSim.minSpeedOf(1) };`);
      console.log('  bring in:', JSON.stringify(br));
      assert.equal(br.state, 'run', 'O16: the cars drive');
      assert(br.min.speed > 0 && br.min.lane === 'down', 'O16: a global minimum speed with the lane towards the pit lane');
      await wait(2500);
      await shot('bringin-on');
      const errors = await run(`return qaErrors;`);
      assert.deepEqual(errors, [], 'no window error');
      console.log('oxigen-rules-shots: all checks passed');
      app.exit(0);
    } catch (x) {
      console.error('FAIL', (x as Error).stack || x);
      try {
        await shot('fail');
      } catch {
        /* the window is gone */
      }
      app.exit(1);
    }
  })
);
// O5: the pit-lane speed of 35 % as the dongle's 0-255
function OxigenRulesLibPit() {
  return Math.round((255 * 35) / 100);
}
require('../../main');
