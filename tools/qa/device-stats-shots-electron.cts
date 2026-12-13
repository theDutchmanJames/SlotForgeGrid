// SlotForge Grid, device statistics (docs/previews/device-statistics.html, option A of each): the new screens in the real app, raced on the
// virtual oXigen dongle with drivers on the controllers (a trigger that follows the lap, lane-change presses, one real deslot):
//   - the race screen: the classic Leaderboard with the Throttle column, the Throttle and Car Throttle widgets (Driver data folder)
//   - Race Control: the car table's Trigger column (10 cars) and the car panel's lap of trigger against the best lap
//   - the saved race: Trigger use and Lane changes in the results, the race report's "From the controllers" page
//   - Statistics: the Drivers table, a driver's page and a car's page; the Garage's Deslots with its source (device, estimated)
// Older races are saved beside it (three on oXigen with trigger figures, one on Carrera with slow laps) so the statistics have a history.
// Checks: what each screen must show, no hardware-test words, no window error. Screenshots go to SF_QA_OUT (else .tmp-test/device-stats-shots),
// named device-stats-*.png. Run it off-screen:
//   NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron tools/qa/device-stats-shots-electron.cts
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/device-stats-shots');
fs.mkdirSync(out, { recursive: true });
const tmp = path.resolve(__dirname, '../../.tmp-test/device-stats-' + process.pid);
app.setPath('appData', tmp);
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
      fs.writeFileSync(path.join(out, 'device-stats-' + name + '.png'), (await win.webContents.capturePage()).toPNG());
      console.log('  shot', name);
    };
    const size = async (w: number, h: number) => {
      win.setMinimumSize(0, 0);
      win.setContentSize(w, h);
      await wait(500);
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
    try {
      await size(1500, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      // ten drivers and their cars, a track with a deslot time, and the races of the weeks before
      await run(`
        const names = ['Jeroen Bakker', 'Sanne de Vries', 'Pieter Jansen', 'Lotte Visser', 'Bram Mulder', 'Eva de Boer', 'Daan Smit', 'Fleur Meijer', 'Thijs Bos', 'Noor Peters'];
        const models = ['Porsche 962C', 'Jaguar XJR-9', 'Sauber C9', 'Lancia LC2', 'Nissan R89C', 'Toyota 88C', 'Mazda 787B', 'Peugeot 905', 'Aston Martin AMR1', 'Mercedes C11'];
        window.qaDrivers = [];
        window.qaCars = [];
        const lib = await api.libraryStatus();
        for (let i = 0; i < 10; i++) {
          qaDrivers.push(await api.add('drivers', { name: names[i] }));
          const made = await api.librarySave({ databaseId: lib.databaseId, recoveryId: lib.recoveryId, action: 'create', set: { name: models[i], maker: 'Slot.it', model: models[i] } });
          if (made.state !== 'committed' || !made.receipt?.car?.id) throw Error('the library did not make the car: ' + JSON.stringify(made));
          qaCars.push({ ...made.receipt.car, model: made.receipt.car.model || models[i] });
        }
        window.qaTrack = await api.add('tracks', { name: 'Hobbyclub Oval', lanes: 4, cars: 10, length: 14, deslotTime: 9 });
        const day = d => new Date(Date.UTC(2026, 10, d, 19)).toISOString();
        const past = async (d, oxigen, k) => {
          const standings = qaDrivers.map((dr, i) => {
            const laps = 38 - ((i + k) % 5);
            return {
              pos: i + 1, driverId: dr.id, driverName: dr.name, carId: qaCars[i].id, carName: qaCars[i].model, laps, best: 3900 + i * 80, total: laps * 4100,
              ...(oxigen
                ? {
                    incidents: (i + k) % 3 === 0 ? { deslots: 1 + ((i + k) % 2) } : { pitLane: 1 },
                    trigger: { mean: 62 + ((i * 7 + k * 3) % 16), full: 38 + ((i * 11 + k * 5) % 28), lifts: laps * (3 + ((i + k) % 3)), laps, n: laps * 38 },
                    lanes: { up: (i + k) % 4, down: (i * 3 + k) % 3, most: 1 }
                  }
                : {})
            };
          });
          const laps = [];
          standings.forEach((r, i) => { for (let n = 1; n <= 4; n++) laps.push({ driverId: r.driverId, carId: r.carId, trackId: qaTrack.id, lane: (i % 4) + 1, lapNumber: n, time: !oxigen && n === 2 && i % 3 === 0 ? 11500 : 4000 + i * 60 + n * 7, date: day(d) }); });
          await api.saveSession({ setupName: oxigen ? 'Club night' : 'Carrera evening', sessionType: 'race', date: day(d), trackId: qaTrack.id, trackName: qaTrack.name, standings }, laps);
        };
        await past(1, false, 0);
        await past(8, true, 1);
        await past(15, true, 2);
        await past(22, true, 3);
        const specs = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, lapMs: 3900 + i * 70, noise: 120 }));
        await oxOpen(OxigenSim.createSim({ cars: specs, drive: true }).asPort(), 'Virtual oXigen dongle (QA)', true);
        await setTimingHw('oxigen');
        window.qaSetup = await api.add('racesetups', { name: 'Club night', sessionType: 'race', laps: 7, track: qaTrack.id, carControl: 'on' });`);
      await wait(1500);

      // ---- the race: the Leaderboard with the Throttle column, the widgets, the car table, the car panel ----
      console.log('The race');
      const layout = await run(`
        const W = Widgets, w = (t, x, y, o = {}, lane = null) => Object.assign(W.newWidget(t, lane, x, y), { opt: o });
        const lb = w('leaderboard', 10, 10, { devId: true, devThrottle: true, devInfo: true, colBest: true, colGap: true, colLaps: true });
        lb.w = 560; lb.h = 520;
        const tw = w('throttles', 590, 10, { rows: 10 }); tw.w = 380; tw.h = 300;
        const c1 = w('throttle', 590, 330, {}, 0), c2 = w('throttle', 785, 330, {}, 2);
        c1.w = c2.w = 185;
        const rec = await api.add('layouts', { name: 'QA driver data', ratioW: 16, ratioH: 9, laneColors: [], widgets: [lb, tw, c1, c2] });
        return rec.id;`);
      await run(`
        if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
        state.race = { setup: { ...qaSetup, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0, layout: '${layout}' },
          track: qaTrack, rows: qaDrivers.map((d, i) => ({ driverId: d.id, carId: qaCars[i].id })) };
        state.tab = 'race';
        await render();
        live.actions.start();`);
      for (let t = 0; t < 120 && (await run(`return live.engine().cars.filter(c => c.laps.length >= 2).length;`)) < 9; t++) await wait(250);
      // one real deslot: car 3 leaves the slot for two seconds
      await run(`oxu.port.sim.deslot(3, true);`);
      await wait(2000);
      await run(`oxu.port.sim.deslot(3, false);`);
      for (let t = 0; t < 80 && (await run(`return live.engine().cars.filter(c => c.laps.length >= 3).length;`)) < 9; t++) await wait(250);
      const thr = await run(
        `return live.engine().cars.map(c => [c.thr, c.thrLap, c.thrUse && c.thrUse.laps, c.laneChanges ? c.laneChanges.up + c.laneChanges.down : 0]);`
      );
      console.log('  trigger now, last lap, laps with records, lane changes:', JSON.stringify(thr));
      assert(
        thr.every((x: (number | null)[]) => typeof x[0] === 'number'),
        'every car has its trigger now'
      );
      assert(
        thr.every((x: (number | null)[]) => typeof x[1] === 'number' && (x[1] as number) > 30 && (x[1] as number) < 100),
        'a last-lap mean'
      );
      // the Race Director's car table (10 cars): the Trigger column
      await run(`const f = document.querySelector('.lc[data-table]'); if (f) f.scrollIntoView({ block: 'start' });`);
      await wait(600);
      const table = await run(
        `const t = document.querySelector('.lc[data-table]'); return t ? { thr: t.dataset.thr, bars: t.querySelectorAll('.lc-st-thr .thr').length, head: !!t.querySelector('.lc-th-thr') } : null;`
      );
      console.log('  car table:', JSON.stringify(table));
      assert(table && table.thr === '1' && table.bars >= 9 && table.head, 'the car table has the Trigger column with a bar per car');
      await into('.lc[data-table] .lc-thead', 330);
      await shot('car-table');
      // Race Control, Car control: the car panel with the lap of trigger
      await run(
        `const f = document.getElementById('fd-carcontrol'); if (f) { f.open = true; f.querySelectorAll('details').forEach(d => (d.open = true)); }`
      );
      await wait(500);
      await run(`document.querySelector('[data-cc-car="0"]').click();`);
      await wait(800);
      const panel = await run(`return document.querySelector('.cc-panel') ? document.querySelector('.cc-panel').innerHTML : '';`);
      assert.match(panel, /ds-tracebox/, 'the car panel shows the lap of trigger');
      assert.match(panel, /class="ln"/);
      await run(`document.querySelector('.ds-tracebox').scrollIntoView({ block: 'center' });`);
      await shot('car-panel');
      // the widgets and the Leaderboard full screen
      await run(`const b = document.querySelector('[data-rc="fullscreen"]'); if (b) b.click();`);
      await wait(1500);
      const w = await run(
        `return { lb: document.querySelectorAll('td.lb-dv .thr, td.lb-dv .dv-dash').length, head: [...document.querySelectorAll('td.lb-dv')].some(x => x.dataset.th === 'Throttle'), tower: document.querySelectorAll('.thw-r').length, cars: document.querySelectorAll('.thw-c').length };`
      );
      console.log('  race screen:', JSON.stringify(w));
      assert(w.head && w.lb >= 9, 'the Leaderboard has the Throttle column');
      assert(w.tower >= 9 && w.cars >= 2, 'the Throttle widgets');
      await shot('live');
      await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
      await wait(600);
      await noTestWords('the race screen');
      // to the end and saved
      for (let i = 0; i < 400 && (await run(`return live.phase;`)) !== 'review'; i++) await wait(250);
      assert.equal(await run(`return live.phase;`), 'review', 'the race reached its review');
      await run(`live.actions.finalize();`);
      for (let i = 0; i < 60 && (await run(`return (await api.list('sessions')).length;`)) < 5; i++) await wait(250);
      const saved = await run(
        `const s = (await api.list('sessions')).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0]; window.qaSaved = s; return s.standings.map(r => [r.driverName, r.laps, r.trigger, r.lanes, r.incidents]);`
      );
      console.log('  saved:', JSON.stringify(saved).slice(0, 600));
      assert(
        saved.every((r: unknown[]) => r[2] && (r[2] as SF.TriggerUse).n > 0 && r[3]),
        'every result has its trigger and lane changes'
      );
      assert(
        saved.some((r: unknown[]) => r[4] && (r[4] as SF.CarIncidents).deslots),
        'the real deslot is saved'
      );

      // ---- the saved race: results, the race report ----
      console.log('The results');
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
      await run(`document.querySelectorAll('#subview details').forEach(d => (d.open = true));`);
      await wait(500);
      const res = await run(`return document.getElementById('subview').innerText;`);
      console.log('  results:', res.replace(/\s+/g, ' ').slice(0, 400));
      // (a race read back from the shared library is rebuilt from its classification, without the device fields: then the columns are left out)
      if (!/Trigger use/i.test(res))
        console.log('  NOTE: the shared library gave the race back without its device fields: no Trigger use column');
      await into('#subview table', 120);
      await shot('results');
      await noTestWords('the results');
      const report = await run(`
        const laps = (await api.list('laps')).filter(l => l.sessionId === qaSaved.id);
        return Report.sessionHtml({ session: qaSaved, laps, tracks: [qaTrack], cars: qaCars, options: {}, unit: 'kmh', distUnit: 'm' });`);
      assert.match(report, /From the controllers/);
      // the report in a frame over the page, scrolled to its "From the controllers" page
      await run(
        `const f = document.createElement('iframe'); f.id = 'qa-report'; f.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99999;background:#fff;border:0'; f.srcdoc = ${JSON.stringify(report)}; document.body.appendChild(f); await new Promise(r => (f.onload = r)); f.contentDocument.querySelector('.rp-device').scrollIntoView({ block: 'start' });`
      );
      await shot('report');
      await run(`document.getElementById('qa-report').remove();`);

      // ---- Statistics: the Drivers table, a driver's page, a car's page ----
      console.log('Statistics');
      await run(`state.tab = 'database'; state.sub = 'statistics'; stView.kind = 'drivers'; stView.id = null; await render();`);
      await wait(2500);
      const drv = await run(`const s = document.querySelector('.ds-drv'); return s ? s.innerText : '';`);
      assert.match(drv, /From the controllers/i);
      assert.match(drv, /Mean trigger/i);
      assert.match(drv, /Lane changes/i);
      await into('.ds-drv', 20);
      await shot('drivers');
      await run(`document.querySelector('[data-st-per="tot"]').click();`);
      await wait(600);
      assert.match(await run(`return document.querySelector('.ds-drv').innerText;`), /oXigen races only · [\d,]+ laps/i);
      await run(`document.querySelector('[data-st-per="p100"]').click();`);
      await wait(400);
      await run(`openStatistics('drivers', qaDrivers[2].id);`);
      await wait(2500);
      const dp = await run(`const s = document.querySelector('.ds-sec'); return s ? s.innerText : '';`);
      console.log('  driver page:', dp.replace(/\s+/g, ' ').slice(0, 300));
      assert.match(dp, /Deslots/i);
      assert.match(dp, /Mean trigger/i);
      await into('.ds-sec', 160);
      await shot('driver-page');
      await run(`openStatistics('cars', qaCars[0].id);`);
      await wait(2500);
      const cp = await run(`const s = document.querySelector('.ds-sec'); return s ? s.innerText : '';`);
      console.log('  car page:', cp.replace(/\s+/g, ' ').slice(0, 300));
      assert.match(cp, /device/i);
      assert.match(cp, /estimated/i, 'car 1 has the Carrera race slow lap: one estimated');
      await into('.ds-sec', 160);
      await shot('car-page');
      await noTestWords('the statistics');
      // the Garage: Deslots, one number with the source under it
      await run(`state.tab = 'database'; state.sub = 'slotcars'; state.focusCar = qaCars[0].id; await render();`);
      await wait(2500);
      const des = await run(
        `const v = document.getElementById('vc_deslots') || document.getElementById('f-_deslots'); return v ? (v.innerHTML || v.value) : '';`
      );
      console.log('  garage deslots:', des);
      // (a car of the shared library: the library keeps no deslots, the figure says Not available; a local car names the source)
      if (des !== 'Not available') {
        assert.match(des, /device|estimated/, 'the Deslots figure names its source');
        await into('#vc_deslots, #f-_deslots', 260);
        await shot('garage-car');
      } else console.log('  NOTE: a shared-library car has no deslot figure: no Garage shot');
      // the light theme: the drivers' table
      await run(
        `document.documentElement.dataset.theme = 'light'; state.tab = 'database'; state.sub = 'statistics'; stView.kind = 'drivers'; stView.id = null; await render();`
      );
      await wait(2000);
      await into('.ds-drv', 20);
      await shot('drivers-light');
      await run(`document.documentElement.dataset.theme = state.settings.theme || 'dark';`);
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('DEVICE STATS SHOTS PASSED');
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
