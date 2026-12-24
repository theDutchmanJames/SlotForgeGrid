// SlotForge Grid: a race opened from Results keeps its device data in shared-library mode (a fresh profile). The library keeps no incidents,
// sector times, trigger or lane changes; Grid adds them back from its own copy of the race. In the real app, off-screen:
//   - a race on the virtual oXigen dongle with drivers on the controllers (trigger, lane-change presses, one real deslot), finalised, opened
//     from Results: the incidents, Trigger use and Lane changes columns; its "Export to PDF" data has the controllers' pages
//   - a race on the virtual Carrera Control Unit with its two Check Lanes, finalised, opened from Results: the Best sectors column
//   - the Garage: the Deslots of a shared-library car, from Grid's own races
// Checks: what each screen must show, no hardware-test words, no window error. Screenshots go to SF_QA_OUT (else .tmp-test/results-device),
// named results-device-*.png. Run it off-screen:
//   NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron tools/qa/results-device-electron.cts
const { app } = require('electron'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/results-device');
fs.mkdirSync(out, { recursive: true });
// (a temporary app data folder of its own: a fresh profile, never the real one; remove it after the run)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grid-results-device-'));
console.log('app data:', tmp);
app.setPath('appData', tmp);
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 480000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    const url = win.webContents.getURL();
    if (done || !url.endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const shot = async (name: string) => {
      await wait(400);
      fs.writeFileSync(path.join(out, 'results-device-' + name + '.png'), (await win.webContents.capturePage()).toPNG());
      console.log('  shot', name);
    };
    const into = (sel: string, up = 90) =>
      run(
        `const e = document.querySelector(${JSON.stringify(sel)}); if (e) { e.scrollIntoView({ block: 'start' }); scrollBy(0, -${up}); document.querySelectorAll('*').forEach(x => { if (x.scrollTop && x.contains(e) && x !== document.documentElement && x !== document.body) x.scrollTop -= ${up}; }); } return !!e;`
      );
    const noTestWords = async (where: string) =>
      assert.doesNotMatch(
        await run(`return document.body.innerText;`),
        /hardware test|race-night test/i,
        where + ': no hardware-test words in the app'
      );
    // a race of the drivers on the chosen device, run to its review, finalised; its saved session (window.qaSaved)
    const race = async (name: string, rows: string, laps: number, during?: () => Promise<void>) => {
      const before = await run(`return (await api.list('sessions')).length;`);
      await run(`
        if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
        state.race = { setup: { name: ${JSON.stringify(name)}, sessionType: 'race', laps: ${laps}, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0 },
          track: qaTrack, rows: ${rows} };
        state.tab = 'race';
        await render();
        live.actions.start();`);
      if (during) await during();
      for (let i = 0; i < 600 && (await run(`return live.phase;`)) !== 'review'; i++) await wait(250);
      assert.equal(await run(`return live.phase;`), 'review', name + ': the race reached its review');
      await run(`live.actions.finalize();`);
      for (let i = 0; i < 60 && (await run(`return (await api.list('sessions')).length;`)) <= before; i++) await wait(250);
      return run(
        `const s = (await api.list('sessions')).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0]; window.qaSaved = s; return s.standings.map(r => ({ driver: r.driverName, incidents: r.incidents, sectors: r.sectors, trigger: r.trigger, lanes: r.lanes }));`
      );
    };
    // the saved race opened from Results (Database, Results: the Record Book opens it in place); its text
    const openFromResults = async () => {
      await run(
        `if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; } state.tab = 'database'; state.sub = 'results'; await render();`
      );
      for (let i = 0; i < 40 && !(await run(`return !!document.querySelector('[data-open-race="' + qaSaved.id + '"]');`)); i++)
        await wait(250);
      await wait(1500); // (the Record Book finishes drawing first)
      for (let k = 0; k < 4 && !(await run(`return !!document.querySelector('#subview .rb-race');`)); k++) {
        await run(`const b = document.querySelector('[data-open-race="' + qaSaved.id + '"]'); if (b) b.click();`);
        await wait(2500);
      }
      assert(await run(`return !!document.querySelector('#subview .rb-race');`), 'the race opened from Results');
      await run(`document.querySelectorAll('#subview details').forEach(d => (d.open = true));`);
      await wait(500);
      return run(`return document.getElementById('subview').innerText;`);
    };
    // what Export to PDF reads (renderer/database/results.ts fullSession: the whole race through the shared library), as the race report
    const pdf = () =>
      run(`
        const page = await api.historyPage('racing', {});
        const full = await api.historySession('racing', qaSaved.id, { revision: page.revision, exportAll: true });
        window.qaFull = full;
        return { readOnly: !!full.session.readOnly, rows: full.session.standings.map(r => ({ incidents: r.incidents, sectors: r.sectors, trigger: r.trigger, lanes: r.lanes })),
          html: Report.sessionHtml({ session: full.session, laps: full.laps, tracks: full.refs.tracks, cars: full.refs.slotcars, options: {}, unit: 'kmh', distUnit: 'm' }) };`);
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1500, 1000);
      await wait(1300);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      assert.equal(await run(`return (await api.libraryStatus()).available;`), true, 'a fresh profile runs on the shared library');
      await run(`
        const names = ['Jeroen Bakker', 'Sanne de Vries', 'Pieter Jansen', 'Lotte Visser'];
        const models = ['Porsche 962C', 'Jaguar XJR-9', 'Sauber C9', 'Lancia LC2'];
        window.qaDrivers = [];
        window.qaCars = [];
        const lib = await api.libraryStatus();
        for (let i = 0; i < 4; i++) {
          qaDrivers.push(await api.add('drivers', { name: names[i] }));
          const made = await api.librarySave({ databaseId: lib.databaseId, recoveryId: lib.recoveryId, action: 'create', set: { name: models[i], maker: 'Slot.it', model: models[i] } });
          if (made.state !== 'committed' || !made.receipt?.car?.id) throw Error('the library did not make the car: ' + JSON.stringify(made));
          qaCars.push({ ...made.receipt.car, model: made.receipt.car.model || models[i] });
        }
        window.qaTrack = await api.add('tracks', { name: 'Hobbyclub Oval', lanes: 4, cars: 4, length: 14, deslotTime: 9 });`);

      // ---- oXigen: the trigger, the lane changes, one real deslot ----
      console.log('oXigen');
      await run(`
        const specs = Array.from({ length: 4 }, (_, i) => ({ id: i + 1, lapMs: 3900 + i * 90, noise: 120 }));
        await oxOpen(OxigenSim.createSim({ cars: specs, drive: true }).asPort(), 'Virtual oXigen dongle (QA)', true);
        await setTimingHw('oxigen');`);
      await wait(1500);
      const ox = await race('Club night', `qaDrivers.map((d, i) => ({ driverId: d.id, carId: qaCars[i].id }))`, 6, async () => {
        for (let t = 0; t < 120 && (await run(`return live.engine().cars.filter(c => c.laps.length >= 2).length;`)) < 4; t++)
          await wait(250);
        await run(`oxu.port.sim.deslot(2, true);`);
        await wait(2000);
        await run(`oxu.port.sim.deslot(2, false);`);
      });
      console.log('  saved:', JSON.stringify(ox).slice(0, 500));
      assert(
        ox.every((r: { trigger?: SF.TriggerUse; lanes?: SF.LaneUse }) => r.trigger && r.trigger.n > 0 && r.lanes),
        'oXigen: every result saved its trigger and lane changes'
      );
      assert(
        ox.some((r: { incidents?: SF.CarIncidents }) => r.incidents?.deslots),
        'oXigen: the real deslot is saved'
      );
      const oxText = await openFromResults();
      console.log('  opened:', oxText.replace(/\s+/g, ' ').slice(0, 500));
      assert.match(oxText, /Trigger/i, 'oXigen: the opened race shows the trigger');
      assert.match(oxText, /Lane changes/i, 'oXigen: the opened race shows the lane changes');
      assert.match(oxText, /Deslot/i, 'oXigen: the opened race shows the incidents');
      await into('#subview table', 120);
      await shot('oxigen');
      await noTestWords('the oXigen race');
      const oxPdf = await pdf();
      // the shared library's stored copy of Grid's own race is current (its cars' empty technical details are kept): Grid's own full copy is read
      assert.equal(oxPdf.readOnly, false, "the stored copy is current: the PDF reads Grid's own full copy of the race");
      assert(
        oxPdf.rows.every((r: { trigger?: unknown; lanes?: unknown }) => r.trigger && r.lanes),
        'oXigen PDF: the trigger and lane changes'
      );
      assert.match(oxPdf.html, /Controller incidents/, 'oXigen PDF: the incidents page');
      assert.match(oxPdf.html, /From the controllers/, 'oXigen PDF: the controllers page');
      await run(
        `const f = document.createElement('iframe'); f.id = 'qa-report'; f.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99999;background:#fff;border:0'; f.srcdoc = ${JSON.stringify(oxPdf.html)}; document.body.appendChild(f); await new Promise(r => (f.onload = r)); f.contentDocument.querySelector('.rp-incidents').scrollIntoView({ block: 'start' });`
      );
      await shot('oxigen-pdf');
      await run(`document.getElementById('qa-report').remove();`);
      const oxCar = ox.findIndex((r: { incidents?: SF.CarIncidents }) => r.incidents?.deslots);

      // ---- Carrera: the Control Unit with its two Check Lanes, the sector times ----
      console.log('Carrera');
      await run(`await setTimingHw('none'); await Devices.get('carrera').useVirtual();`);
      await wait(2000);
      await run(
        `CarreraUi.sim.setMode(0); await setTimingHw('carrera'); state.settings = await api.setSettings({ cuOptions: { ...(state.settings.cuOptions || {}), startWait: false } });`
      );
      await wait(1500);
      const cu = await race('Carrera evening', `qaDrivers.slice(0, 2).map((d, i) => ({ driverId: d.id, carId: qaCars[i].id }))`, 4);
      console.log('  saved:', JSON.stringify(cu).slice(0, 500));
      assert(
        cu.every((r: { sectors?: SF.StandingSectors }) => r.sectors && r.sectors.best.length === 3),
        'Carrera: every result saved its sector times'
      );
      const cuText = await openFromResults();
      console.log('  opened:', cuText.replace(/\s+/g, ' ').slice(0, 500));
      assert.match(cuText, /sector/i, 'Carrera: the opened race shows the sector times');
      await into('#subview table', 120);
      await shot('carrera');
      await noTestWords('the Carrera race');
      const cuPdf = await pdf();
      assert(
        cuPdf.rows.every((r: { sectors?: unknown }) => r.sectors),
        'Carrera PDF: the sector times'
      );
      await run(`await Devices.get('carrera').close(); await setTimingHw('none');`);

      // ---- the Garage: the deslots of a shared-library car ----
      console.log('Garage');
      await run(`state.tab = 'database'; state.sub = 'slotcars'; state.focusCar = qaCars[${oxCar}].id; await render();`);
      await wait(2500);
      const des = await run(
        `const v = document.getElementById('vc_deslots') || document.getElementById('f-_deslots'); return v ? (v.innerText || v.value || v.innerHTML) : '';`
      );
      console.log('  garage deslots:', des.replace(/\s+/g, ' '));
      assert.doesNotMatch(des, /Not available/, 'the Garage has the deslots of the car');
      assert.match(des, /device/i, 'the deslots the device saw');
      await into('#vc_deslots, #f-_deslots', 260);
      await shot('garage');
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('RESULTS DEVICE CHECK PASSED');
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
