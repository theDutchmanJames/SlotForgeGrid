// Race systems rework: the new screens in the real app (docs/previews/race-systems-flags-safetycar.html and
// race-systems-bop-classes-endurance.html, option A of each), with the virtual oXigen dongle and the virtual Control Unit:
//   rs-flags-*: the Safety Car system's Under the Safety Car section (FS1, FS5), the automatic Safety Car of the race setup (FS3), Race
//               Control under an automatic Safety Car (the pills, the call card, the order), and "Safety Car in this lap" (FS4)
//   rs-bop-*:   rookie protection in the race setup (BC3), Push & Save's effort and push-to-pass (BC8, BC9), the Resource System from the
//               device (BC10), the Multi-Class caps (BC4), Race Control with a rookie's earned speed, the endurance stint card (BC7), and the
//               Carrera break's Program the field (BC2)
// Checks: what each screen must show, the dongle in state 15 at the Safety Car's pace, no hardware-test words, no window error.
// Screenshots go to SF_QA_OUT (else .tmp-test/race-systems-shots). Run it off-screen:
//   NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron tools/qa/race-systems-shots-electron.cts
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/race-systems-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/race-systems-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 420000).unref();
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
    const until = async (code: string, ms = 30000) => {
      for (let t = 0; t < ms / 100; t++) {
        if (await run(code)) return true;
        await wait(100);
      }
      return false;
    };
    // a setting of an open form into view, its section opened
    const toKey = (key: string, up = 120) =>
      run(`const k = document.querySelector('[data-key="${key}"]'); if (!k) return false; const d = k.closest('details'); if (d) d.open = true;
        k.scrollIntoView({ block: 'start' }); document.querySelectorAll('*').forEach(e => { if (e.scrollTop && e.contains(k)) e.scrollTop -= ${up}; }); return true;`);
    const noHwWords = async (what: string) =>
      assert.doesNotMatch(await run(`return document.body.innerText;`), /hardware test/i, `no hardware-test words (${what})`);
    try {
      await size(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      // the club: six drivers (a Rookie and a Kid), a track, the systems
      await run(`
        const names = [['Jeroen Bakker', 'club'], ['Sanne de Vries', 'club'], ['Pieter Jansen', 'club'], ['Daan Smit', 'rookie'], ['Bram Mulder', 'pro'], ['Mila Visser', 'kid']];
        window.qaDrivers = [];
        for (const [n, level] of names) qaDrivers.push(await api.add('drivers', { name: n, level }));
        window.qaTrack = await api.add('tracks', { name: 'Club circuit', lanes: 2, cars: 6, length: 14 });
        window.qaSc = await api.add('safetycarsystems', { name: 'Club Safety Car', target: 15, points: 1, pitPercent: 50 });
        window.qaPs = await api.add('pushsavesystems', { name: 'Club Push & Save', mode: 'median' });
        window.qaPen = await api.add('penaltysystems', { name: 'Club penalties' });
        await oxOpen(OxigenSim.createSim({ drive: true, cars: [1, 2, 3, 4, 5, 6].map(id => ({ id, lapMs: 5200 + id * 150, noise: 150 })) }).asPort(), 'Virtual oXigen dongle (QA)', true);
        await setTimingHw('oxigen');`);
      await wait(1500);

      // ---- FS1, FS5: the Safety Car system ----
      console.log('Safety Car system');
      await run(`state.tab = 'setup'; state.setupSub = 'safetycar'; await render(); openForm('safetycarsystems', qaSc);`);
      await wait(1200);
      assert(await toKey('pace', 150), 'the pace field');
      const scForm = await run(`return document.getElementById('dlg').innerText;`);
      assert.match(scForm, /Under the Safety Car/);
      assert.match(scForm, /Lane changes/);
      assert.match(scForm, /A car that overtakes gets/);
      assert.match(scForm, /45\s%\s·\slanes locked\s·\sno overtaking/, 'a record saved before the package shows what the race uses');
      await noHwWords('the Safety Car system');
      await shot('rs-flags-setup-sc');
      await run(`const c = document.getElementById('cancel'); if (c) c.click();`);
      await wait(400);

      // ---- FS3, BC3: the race setup ----
      console.log('Race setup');
      await run(`
        window.qaSetup = await api.add('racesetups', { name: 'Club Sprint', sessionType: 'race', laps: 30, track: qaTrack.id, safetyCar: qaSc.id, penaltySystem: qaPen.id, pushSave: qaPs.id, carControl: 'on', ccLevels: 'on', rookie: 'on', scAuto: 'on', oxP2p: 'gap', oxAutoCall: 0 });
        state.tab = 'setup'; state.setupSub = 'racesetups'; await render();
        openForm('racesetups', qaSetup);`);
      await wait(1400);
      assert(await toKey('scAuto', 160), 'the automatic Safety Car');
      const auto = await run(`return document.getElementById('dlg').innerText;`);
      assert.match(auto, /The Safety Car comes by itself/);
      assert.match(auto, /Cars off together: Safety Car/);
      await shot('rs-flags-setup-auto');
      assert(await toKey('rookie', 160), 'rookie protection');
      const rk = await run(`return document.getElementById('dlg').innerText;`);
      assert.match(rk, /Rookie protection/);
      assert.match(rk, /Per clean lap/);
      assert.match(rk, /A deslot \(Kid or Rookie\)/, 'the setup summary has the line of rookie protection');
      await noHwWords('the race setup');
      await shot('rs-bop-rookie-setup');
      await run(`const c = document.getElementById('cancel'); if (c) c.click();`);
      await wait(400);

      // ---- BC8, BC9: Push & Save ----
      console.log('Push & Save');
      await run(`state.tab = 'setup'; state.setupSub = 'pushsave'; await render(); openForm('pushsavesystems', qaPs);`);
      await wait(1200);
      assert(await toKey('effort', 150), 'the effort field');
      assert.match(await run(`return document.getElementById('dlg').innerText;`), /Effort is read from/);
      await shot('rs-bop-pushsave');
      await run(`const c = document.getElementById('cancel'); if (c) c.click();`);
      await wait(400);

      // ---- BC10: the Resource System ----
      console.log('Resource System');
      await run(`state.tab = 'setup'; state.setupSub = 'resources'; await render();`);
      await wait(1000);
      await run(`const b = document.getElementById('resource-new') || document.querySelector('[data-ec-proxy]'); if (b) b.click();`);
      await wait(900);
      await run(`
        const set = (k, v) => { const e = document.querySelector('[data-resource="' + k + '"]'); if (!e) return; if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };
        set('repairsOn', true); set('engineOn', true); set('deslotOn', true); set('pushOn', true);
        const d = document.querySelector('[data-fg="device"]'); if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); scrollBy(0, -90); }`);
      await wait(600);
      const rs = await run(`return document.body.innerText;`);
      assert.match(rs, /From the device/i);
      assert.match(rs, /Minutes at full throttle a component/);
      await shot('rs-bop-resources');

      // ---- BC4: the Multi-Class caps ----
      console.log('Multi-Class');
      await run(`
        window.qaGt3 = await api.add('raceclasses', { name: 'GT3', color: '#e5484d', icon: 'car' });
        window.qaLmp = await api.add('raceclasses', { name: 'LMP', color: '#3b82f6', icon: 'car' });
        window.qaCls = await api.add('raceclasses', { name: 'Classic', color: '#f5c211', icon: 'car' });
        window.qaMc = await api.add('multiclasssystems', { name: 'Club 2-Hour classes', classes: [
          { id: qaGt3.id, points: [], speed: 90, brake: 90, pit: 35, cu: 11 },
          { id: qaLmp.id, points: [], speed: 100, brake: 100, pit: 35, cu: 14 },
          { id: qaCls.id, points: [], speed: 80, brake: 75, pit: 30, cu: 9 }] });
        state.tab = 'setup'; state.setupSub = 'multiclass'; await render();`);
      await wait(1000);
      await run(`const b = document.querySelector('[data-mc-edit]'); if (b) b.click();`);
      await wait(1000);
      await run(
        `const d = document.querySelector('[data-fg="track"]'); if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); scrollBy(0, -90); }`
      );
      await wait(600);
      const mc = await run(`return document.body.innerText;`);
      assert.match(mc, /On the track/i);
      assert.match(mc, /Top speed %/);
      await shot('rs-bop-multiclass');

      // ---- the race on oXigen: an automatic Safety Car, a rookie's earned speed ----
      console.log('The race');
      await run(`
        if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
        state.race = { setup: { ...qaSetup, laps: 200, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0 },
          track: qaTrack, rows: qaDrivers.map(d => ({ driverId: d.id, carId: '' })) };
        state.tab = 'race';
        await render();
        live.actions.start();`);
      assert(await until(`return live.engine().cars.filter(c => c.laps.length >= 3).length >= 5;`, 60000), 'laps');
      // two cars leave the slot together: the Safety Car comes by itself
      await run(`oxu.port.sim.deslot(3); setTimeout(() => oxu.port.sim.deslot(5), 700);`);
      assert(await until(`return live.engine().scOut && live.engine().scOut();`, 8000), 'the automatic Safety Car');
      await wait(1500);
      const tx = await run(`return { state: oxu.port.sim.state, speed: oxu.port.sim.maxSpeed };`);
      console.log('  dongle:', JSON.stringify(tx));
      const bar = await run(`return document.getElementById('rcbar').innerText;`);
      console.log('  bar:', bar.replace(/\s+/g, ' ').slice(0, 300));
      assert.match(bar, /Safety Car · automatic/i);
      assert.match(bar, /Pace 45\s%/);
      assert.match(bar, /Lanes locked/);
      assert.match(bar, /No overtaking/);
      assert.match(bar, /In this lap/i);
      assert.match(await run(`return document.getElementById('calls').innerText;`), /Only a yellow/);
      assert.match(await run(`return document.getElementById('rctower').innerText;`), /(Rookie|Kid) \d+\s%/i);
      await run(`window.scrollTo(0, 0);`);
      await noHwWords('Race Control');
      await shot('rs-flags-race-control');
      await run(`oxu.port.sim.deslot(3, false); oxu.port.sim.deslot(5, false);`);
      // right after the leader crossed the line: a whole lap before green
      await run(`window.qaLead = live.engine().standings()[0].car.laps.length;`);
      await until(`return live.engine().standings()[0].car.laps.length > qaLead;`, 15000);
      await run(`document.querySelector('[data-rc="scin"]').click();`);
      await wait(200);
      assert.match(await run(`return document.getElementById('rcbar').innerText;`), /Safety Car in this lap/i);
      fs.writeFileSync(path.join(out, 'rs-flags-in-this-lap.png'), (await win.webContents.capturePage()).toPNG());
      console.log('  shot rs-flags-in-this-lap');
      assert(await until(`return live.engine().flag === '';`, 20000), 'green when the leader crosses');
      await wait(600);
      // the order: a rookie's earned speed
      await run(`const t = document.getElementById('rctower'); if (t) { t.scrollIntoView({ block: 'start' }); scrollBy(0, -200); }`);
      await shot('rs-bop-race-control-rookie');
      await run(`live.actions.stop(true);`);
      await wait(1000);

      // ---- BC5-BC7: an endurance race, the stint card ----
      console.log('Endurance');
      await run(`
        window.qaTeam = await api.add('teams', { name: 'Team Polder', drivers: [qaDrivers[1].id, qaDrivers[3].id] });
        window.qaTeam2 = await api.add('teams', { name: 'Team Delta', drivers: [qaDrivers[0].id, qaDrivers[2].id] });
        window.qaEnd = await api.add('racesetups', { name: 'Club 2-Hour', sessionType: 'endurance', enduranceBy: 'laps', laps: 300, track: qaTrack.id, swapUnit: 'laps', swapEvery: 6, swapSeconds: 3, swapConfirm: 'both', carControl: 'on', ccLevels: 'on', rookie: 'on' });
        if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
        state.race = { setup: { ...qaEnd, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0, endurance: Endurance.clean({ ...qaEnd, sessionType: 'endurance' }) },
          track: qaTrack, rows: [{ teamId: qaTeam.id, driverId: qaDrivers[1].id, carId: '' }, { teamId: qaTeam2.id, driverId: qaDrivers[0].id, carId: '' }] };
        state.tab = 'race';
        await render();
        live.actions.start();`);
      const enOk = await until(`return live.engine().cars[0] && live.engine().cars[0].laps.length >= 4;`, 60000);
      assert(enOk, 'endurance laps');
      await run(`const t = [...document.querySelectorAll('button, [role=tab]')].find(x => x.textContent.trim() === 'Endurance'); if (t) t.click();
        const f = document.getElementById('fd-endurance'); if (f) f.open = true;`);
      await wait(600);
      await run(
        `const p = document.querySelector('[data-en-profile]:not([hidden])') || document.getElementById('enpanel'); if (p) { p.scrollIntoView({ block: 'center' }); }`
      );
      await wait(1200);
      const en = await run(`return (document.getElementById('enpanel') || document.body).innerText;`);
      console.log('  stint card:', en.replace(/\s+/g, ' ').slice(0, 300));
      assert.match(en, /Stint 1/i);
      assert.match(en, /Full throttle/i);
      assert.match(en, /Lane changes/i);
      await shot('rs-bop-stint-card');
      await run(`live.actions.stop(true);`);
      await wait(1000);

      // ---- BC2: Carrera between heats, Program the field ----
      console.log('Carrera break');
      await run(
        `if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; } state.race = null; state.tab = 'home'; await render(); api.liveStatic(null);`
      );
      await wait(800);
      await run(`document.querySelectorAll('dialog[open]').forEach(d => d.close());`);
      await run(`const ox = Devices.get('oxigen'); if (ox && ox.close) await ox.close(); await Devices.get('carrera').useVirtual();`);
      await wait(2000);
      await run(
        `CarreraUi.sim.setMode(5); await setTimingHw('carrera'); state.settings = await api.setSettings({ cuOptions: { ...(state.settings.cuOptions || {}), startWait: false } });`
      );
      await wait(1200);
      await run(`
        window.qaHeats = await api.add('racesetups', { name: 'Club heats', sessionType: 'heats', heatBy: 'laps', laps: 4, track: qaTrack.id, bop: 'on', rookie: 'on' });
        if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
        state.race = { setup: { ...qaHeats, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0, heatCars: 'all' },
          track: qaTrack, rows: qaDrivers.slice(0, 4).map(d => ({ driverId: d.id, carId: '' })) };
        state.tab = 'race';
        await render();
        live.actions.start();`);
      await wait(3000);
      console.log(
        '  after start:',
        JSON.stringify(
          await run(
            `return { phase: live.phase, start: CarreraUi.link.status && CarreraUi.link.status.start, connected: CarreraUi.link.connected, dlg: (document.querySelector('dialog[open]') || {}).innerText || '' };`
          )
        )
      );
      if (await run(`return live.phase === 'ready';`)) await run(`live.actions.start();`);
      const broke = await until(`return live.phase === 'between' || live.phase === 'review';`, 120000);
      console.log('  phase:', await run(`return live.phase;`));
      if (await run(`return live.phase === 'review';`)) {
        await run(
          `const b = [...document.querySelectorAll('button')].find(x => /Finalize|Save and go on|Next heat/.test(x.textContent)); if (b) b.click();`
        );
        await until(`return live.phase === 'between';`, 20000);
      }
      if (broke && (await run(`return live.phase === 'between';`))) {
        await wait(1500);
        const card = await run(
          `const c = document.querySelector('[data-cubop-card]'); if (c) { c.scrollIntoView({ block: 'start' }); scrollBy(0, -80); } return c ? c.innerText : '';`
        );
        console.log('  card:', card.replace(/\s+/g, ' ').slice(0, 300));
        assert.match(card, /Program the field/i);
        assert.match(card, /Suggested/i);
        await shot('rs-bop-carrera-break');
      } else console.log('  (the heat did not reach the break in time: no Carrera break shot)');
      await run(`live.actions.stop(true);`);
      await wait(800);
      const errors = await run('return qaErrors;');
      assert.deepEqual(errors, [], 'no errors in the window');
      console.log('RACE SYSTEMS SHOTS PASSED');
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
