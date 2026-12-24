// SlotForge Grid: the three designs of docs/previews in the real app, with the virtual oXigen dongle and the virtual Carrera Control Unit.
//   1. Live Race, the classic Leaderboard with the device columns (devicefields.ts): 20 oXigen cars, 39 oXigen cars (two tables, folded),
//      6 Carrera cars with the ghost car and the pace car, a phone, the light theme, and the switches under Customize
//   2. The car table's Filter Strip (carfilter.ts, lanecards.ts): 20 and 39 cars, a state filter, a search
//   3. The Ghost and Pace Car widgets (ghostview.ts) on the race screen: the Carrera ghost car 7 and pace car 8, an oXigen ghost and the pace speed
// The virtual devices drive the races (laps, the pit lane, the link, the battery, the Control Unit's fuel, the ghost car 7); what the preview
// shows beyond that (a damaged car, an empty tank, classes) is set on the cars of the race. Checks: what each piece must show, no window error.
// Screenshots go to SF_QA_OUT (else .tmp-test/device-ui-shots). Run it off-screen: NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs".
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/device-ui-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/device-ui-' + process.pid));
app.disableHardwareAcceleration();
let done = false,
  liveWin: Electron.BrowserWindow | null = null;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 420000).unref();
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
      fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG());
      console.log('  shot', name);
    };
    const size = async (w: number, h: number, bw = win) => {
      bw.setMinimumSize(0, 0);
      bw.setContentSize(w, h);
      await wait(500);
    };
    const live2 = async () => {
      if (!liveWin) await run(`api.liveOpen();`);
      for (let i = 0; i < 60 && !liveWin; i++) await wait(250);
      assert(liveWin, 'the Live Race window opens');
      await wait(1200);
      return liveWin!;
    };
    // the classic board of Live Race with these options (one board, the whole page)
    const board = async (opt: Record<string, unknown>) => {
      const lw = await live2();
      await run(
        `const G = LiveGrid; let g = G.gridOf(state.settings); g = G.resize(g, 1, 1); if (!g.boards.length) g = G.add(g, 1, 1, { design: '' });
         g = G.setOpt(g, 0, { design: '', devId: false, devLink: false, devPit: false, devLimit: false, devFuel: false, devSpecial: false, ...${JSON.stringify(opt)} });
         state.settings = await api.setSettings({ liveGrid: g }); LiveView.go('timing'); await new Promise(r => setTimeout(r, 200)); LiveView.go('board');`,
        lw
      );
      await wait(1500);
      return lw;
    };
    // the end of a race: stopped, reviewed, saved
    const finish = async () => {
      await run(`live.actions.stop(true);`);
      for (let i = 0; i < 100 && !(await run(`return live.phase === 'review';`)); i++) await wait(50);
      await run(`live.actions.finalize();`);
      for (let i = 0; i < 100 && (await run(`return !!live && live.alive && ['review','running','paused'].includes(live.phase);`)); i++)
        await wait(50);
      await wait(500);
      await run(`if (live && live.leave) { live.leave(); live.alive = false; } state.race = null; state.tab = 'home'; await render();`);
    };
    const laps = async (n: number, min: number) => {
      let k = 0;
      for (let t = 0; t < 160 && k < min; t++) {
        await wait(250);
        k = await run(`return live.engine().cars.filter(c => c.laps.length >= ${n}).length;`);
      }
      return k;
    };
    // a layout with the three ghost widgets (and the pace car) on top of the race screen
    const ghostLayout = async (lane: number) =>
      run(`
        const W = Widgets, w = (t, x, y, o = {}, lane = null) => Object.assign(W.newWidget(t, lane, x, y), { opt: o });
        const widgets = [w('ghostcar', 10, 10), w('ghostcar', 10, 165, { car: 'pace' }), w('ghostfield', 280, 10), w('ghostdelta', 610, 10, {}, ${lane}), w('ghostdelta', 610, 130, {}, ${lane + 2}), w('ghostcar', 805, 10, { third: 'gap' })];
        widgets[5].w = 185; widgets[5].textSize = 7;
        const rec = await api.add('layouts', { name: 'QA ghost widgets', ratioW: 16, ratioH: 9, laneColors: [], widgets });
        return rec.id;`);
    try {
      await size(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      const names =
        'Jeroen Bakker|Sanne de Vries|Pieter Jansen|Lotte Visser|Bram Mulder|Eva de Boer|Daan Smit|Fleur Meijer|Thijs Bos|Noor Peters|Ruben Hendriks|Iris van Dijk|Lars Dekker|Femke Kok|Sem Vermeulen|Julia Brouwer|Luuk de Graaf|Anouk Willems|Milan van Leeuwen|Tess Koster|Joris Prins|Roos Huisman|Stijn Kuipers|Maud Postma|Niels Verhoeven|Lieke Schouten|Koen van Wijk|Esmee Kramer|Wouter Bosman|Sophie Molenaar|Teun Hoekstra|Lisa Kuiper|Mats Veenstra|Isa van der Meer|Gijs Dijkstra|Vera Boersma|Hugo Scholten|Yara Bakker|Ties de Jong'.split(
          '|'
        );
      await run(`
        window.qaDrivers = [];
        for (const n of ${JSON.stringify(names)}) qaDrivers.push(await api.add('drivers', { name: n }));
        window.qaTrack = await api.add('tracks', { name: 'Digital QA', lanes: 2, cars: 39, length: 12 });`);

      // ======== 1 + 2 + 3 on oXigen: 20 cars, an oXigen ghost (controller 21), the dongle's pace speed under yellow ========
      for (const n of [20, 39]) {
        console.log(`oXigen, ${n} cars`);
        await run(`
          if (OxigenLink.link.connected) await oxClose();
          await oxOpen(OxigenSim.createSim({ cars: ${n === 20 ? 21 : 39} }).asPort(), 'Virtual oXigen dongle (QA)', true);
          await setTimingHw('oxigen');
          // car 3 drives with controller 17 and car 17 with controller 3 (paired by hand)
          await api.setSettings({ controllerPairings: { oxigen: { '2': 17, '16': 3 } } }); state.settings = await api.getSettings();`);
        await wait(1500);
        const layout = n === 20 ? await ghostLayout(2) : '';
        await run(`
          if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
          state.race = { setup: { name: 'oXigen Cup ${n}', sessionType: 'race', laps: 200, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0, layout: '${layout}', carControl: 'on',
              ${n === 20 ? "ghost: 'smart', ghostLap: 6, ghostPct: 102, ghostCar: 'device', ghostId: 21, ghostSafe: 64," : ''} },
            track: qaTrack, rows: qaDrivers.slice(0, ${n}).map(d => ({ driverId: d.id, carId: '' })) };
          state.tab = 'race';
          await render();
          live.actions.start();`);
        const got = await laps(2, n - 2);
        console.log('  cars with 2 laps:', got);
        // what the preview shows: car 7 held at 70 % by damage, car 15 dry (30 %), car 20 out; car 12's battery low, car 18 silent; 10 and 15 in the pit
        await run(`
          const e = live.engine(), sim = oxu.port.sim;
          e.cars[6].dmgLvl = 1; e.cars[6].dmg = 9; e.cars[6].dmgTotal = 9; e.cars[14].outOfFuel = true; e.cars[${n - 1}].retired = true; e.cars[${n - 1}].retiredBy = 'director';
          ${n === 39 ? 'e.cars[23].dmgLvl = 0; e.cars[30].fail = { name: "Slow Puncture" };' : ''}
          sim.battery(12); ${n === 39 ? 'sim.battery(28);' : ''} sim.pit(10); sim.pit(15); ${n === 39 ? 'sim.pit(26);' : ''}
          sim.offline(18); ${n === 39 ? 'sim.offline(34);' : ''}
          // three classes, for the class chips of the Filter Strip
          const cls = [['GT3', '#e5484d'], ['LMP', '#4c9aff'], ['Classic', '#c6a5f0']];
          e.cars.forEach((c, i) => Object.assign(c, { className: cls[i % 3][0], classColor: cls[i % 3][1] }));`);
        await wait(16500); // (the dongle calls a controller lost after 15 s of silence)
        if (n === 20) {
          // the pace speed: a yellow flag holds every car at the dongle's pace speed
          await run(`live.actions.yellow();`);
          await wait(2500);
          await run(`const b = document.querySelector('[data-rc="fullscreen"]'); if (b) b.click();`);
          await wait(1200);
          await shot('ghost-widgets-oxigen');
          const card = await run(`return [...document.querySelectorAll('.gc')].map(x => x.textContent).join(' | ');`);
          console.log('  ghost widgets:', card.slice(0, 400));
          assert.match(card, /Smart ghost \(102 %\) · controller 21/, 'oxigen: the ghost card says what drives it');
          assert.match(card, /Pace speed.*Active.*128 \/ 255/, 'oxigen: the pace speed under yellow');
          await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); live.actions.yellow();`);
          await wait(800);
        }
        const dev = await run(`return live.engine().cars.map(c => c.dev && [c.dev.link, c.dev.low]);`);
        assert.deepEqual(dev[11], ['on', true], `${n}: car 12's battery is low (the dongle's flag)`);
        assert.deepEqual(dev[17], ['off', false], `${n}: car 18's controller is silent`);
        // ---- 1: Live Race, the classic board with the device columns ----
        const lw = await board({ devId: true, devLink: true, devPit: true, devLimit: true });
        await size(1440, 1000, lw);
        await wait(800);
        await shot(`live-device-oxigen-${n}`, lw);
        const lb = await run(
          `const t = document.querySelector('#lv-board table.lb'); return { th: [...document.querySelectorAll('#lv-board table.lb th.lb-dv')].map(x => x.textContent), low: document.querySelectorAll('#lv-board .dv-batt.low').length, off: document.querySelectorAll('#lv-board .dv-link.off').length, pit: document.querySelectorAll('#lv-board .dv-pit').length, lim: [...document.querySelectorAll('#lv-board .dv-lim')].map(x => x.textContent), swap: [...document.querySelectorAll('#lv-board .dv-id.swap')].map(x => x.textContent), tables: document.querySelectorAll('#lv-board table.lb').length };`,
          lw
        );
        console.log('  live board:', JSON.stringify(lb));
        assert.deepEqual(
          lb.th.slice(0, n === 20 ? 5 : 2),
          n === 20 ? ['Ctrl', 'Link', 'Batt', 'Pit', 'Limit'] : ['Ctrl', 'Device'],
          `${n}: the device columns`
        );
        assert(lb.low >= 1 && lb.off >= 1 && lb.pit >= 2, `${n}: LOW, Off and PIT marks`);
        assert(
          lb.lim.some((x: string) => /70\s%/.test(x)) && lb.lim.some((x: string) => /30\s%/.test(x)),
          `${n}: the limits of car control`
        );
        assert(lb.swap.includes('17') && lb.swap.includes('3'), `${n}: the controllers paired by hand are outlined`);
        if (n === 39) assert.equal(lb.tables, 2, '39: two tables side by side');
        if (n === 20) {
          // the switches under Customize, then the light theme and a phone
          await run(`document.querySelector('details.lv-opts').open = true;`, lw);
          await wait(500);
          await run(`const d = document.querySelector('.lv-devopts'); if (d) d.scrollIntoView({ block: 'center' });`, lw);
          await shot('live-device-customize', lw);
          const sw = await run(`return [...document.querySelectorAll('.lv-devopts label')].map(x => x.textContent.trim());`, lw);
          assert.deepEqual(
            sw,
            [
              'Controller ID / address',
              'Pit lane',
              'Speed limit (oXigen)',
              'Controller link and battery (oXigen)',
              'Ghost car and pace car rows (Carrera)'
            ],
            'the oXigen switches (the Carrera fuel hidden; the ghost row because this race has a ghost)'
          );
          await run(
            `document.querySelector('details.lv-opts').open = false; scrollTo(0, 0); document.documentElement.dataset.theme = 'light';`,
            lw
          );
          await wait(600);
          await shot('live-device-oxigen-20-light', lw);
          await run(`document.documentElement.dataset.theme = state.settings.theme || 'dark';`, lw);
          await size(390, 844, lw);
          await wait(1200);
          await shot('live-device-phone', lw);
          const ph = await run(
            `return [...document.querySelector('#lv-board table.lb tr[data-lap-lane]').children].map(td => td.className.split(' ')[0]);`,
            lw
          );
          assert.deepEqual(ph, ['lb-pos', 'lb-car', 'lb-name', 'lb-gap', 'lb-dv'], 'a phone: place, car, driver, gap and the Device cell');
          await size(1440, 1000, lw);
        }
        // ---- 2: the car table's Filter Strip ----
        await run(`live.actions.pause && live.actions.pause();`);
        await wait(500);
        const top = `const d = document.querySelector('.rdeck'); if (d) { const bar = document.querySelector('.rc-bar'), off = (bar ? bar.getBoundingClientRect().height + 61 : 0) + 12; d.scrollIntoView({ block: 'start' }); scrollBy(0, -off); document.querySelectorAll('*').forEach(e => { if (e.scrollTop && e.contains(d)) e.scrollTop -= off; }); }`;
        await run(top);
        await shot(`car-table-filters-${n}`);
        const cf = await run(
          `return { states: [...document.querySelectorAll('.cf [data-cf-st]')].map(b => b.textContent), chips: document.querySelectorAll('.cf .clchip').length, count: document.querySelector('.cf-count').textContent };`
        );
        console.log('  filter strip:', JSON.stringify(cf));
        assert.equal(cf.states.length, 6, `${n}: the six states`);
        assert.equal(cf.chips, 3, `${n}: a chip per class`);
        assert.equal(cf.count, `${n} cars`);
        // In the pit
        await run(`document.querySelector('.cf [data-cf-st="pit"]').click();`);
        await wait(600);
        await run(top);
        await shot(`car-table-filters-${n}-pit`);
        const pit = await run(
          `return { count: document.querySelector('.cf-count').textContent, rows: [...document.querySelectorAll('.lc-card:not([hidden])')].length };`
        );
        assert.equal(pit.count, `Showing ${n === 20 ? 2 : 3} of ${n} cars`, `${n}: in the pit`);
        // a search with the / key
        await run(
          `document.querySelector('.cf [data-cf-clear]').click(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));`
        );
        await wait(300);
        assert(
          await run(`return document.activeElement && document.activeElement.matches('.cf input[type=search]');`),
          `${n}: / puts the cursor in the search`
        );
        await run(`const q = document.activeElement; q.value = 'bak'; q.dispatchEvent(new Event('input', { bubbles: true }));`);
        await wait(600);
        await run(top);
        await shot(`car-table-filters-${n}-search`);
        const found = await run(`return [...document.querySelectorAll('.lc-card:not([hidden]) .lc-who')].map(x => x.textContent);`);
        assert.deepEqual(
          found.sort(),
          n === 39 ? ['Jeroen Bakker', 'Yara Bakker'] : ['Jeroen Bakker'],
          `${n}: the search finds the drivers`
        );
        await run(
          `const q = document.querySelector('.cf input[type=search]'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true }));`
        );
        await finish();
      }

      // ======== Carrera: 6 cars, the ghost car 7 (a Pacer at 8.400), the pace car 8, the Control Unit's fuel ========
      console.log('Carrera, 6 cars');
      await run(`
        if (OxigenLink.link.connected) await oxClose();
        await api.setSettings({ cuOptions: { fuelSource: 'cu', tower: true } }); state.settings = await api.getSettings();
        await Devices.get('carrera').useVirtual();`);
      await wait(2500);
      await run(
        `CarreraUi.sim.setMode(5); CarreraUi.sim.programGhost(8); await setTimingHw('carrera'); state.settings = await api.setSettings({ cuOptions: { ...(state.settings.cuOptions || {}), startWait: false } });`
      );
      await wait(1500);
      const layout = await ghostLayout(2);
      await run(`
        if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
        state.race = { setup: { name: 'Club night', sessionType: 'race', laps: 200, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0, layout: '${layout}',
            ghost: 'pacer', ghostLap: 8.4, ghostCar: 'device' },
          track: qaTrack, rows: qaDrivers.slice(0, 6).map(d => ({ driverId: d.id, carId: '' })) };
        state.tab = 'race';
        await render();
        live.actions.start();`);
      await laps(3, 6);
      for (let t = 0; t < 80 && !(await run(`return (live.engine().events || []).filter(e => e.type === 'ghost-lap').length >= 2;`)); t++)
        await wait(250);
      // car 4 into the pit lane; a yellow flag: the pace car goes out (the Control Unit's key), it crosses the line
      await run(`live.actions.yellow();`);
      await wait(1500);
      await run(
        `const e = live.engine(), t = performance.now(); [0, 11204, 22401, 33598].forEach((cuMs, k) => e.logEvent('cu-pace', -1, t, { address: 8, cuMs: 900000 + cuMs }));`
      );
      await wait(800);
      await run(`const b = document.querySelector('[data-rc="fullscreen"]'); if (b) b.click();`);
      await wait(1200);
      await shot('ghost-widgets-carrera');
      await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
      const cards = await run(
        `return [...document.querySelectorAll('.lw-val > .gc, .lw-val > .gt, .lw-val > .yd')].map(x => x.textContent);`
      );
      console.log('  widgets:', JSON.stringify(cards).slice(0, 700));
      assert.match(cards[0], /Pacer · ghost car 7 · level \?/, 'carrera: the ghost card (no level in the setup)');
      assert.match(cards[0], /Level \? · timing it|Level \? → /, 'carrera: the level to program (ghost speed level)');
      assert.match(cards[1], /Pace car.*Out.*Laps out\s*3/, 'carrera: the pace car is out');
      assert.match(cards[2], /Pacer · lap \d+.*Ghost car\s*target\s*8\.400/, 'carrera: the tower');
      const dv = await run(`return live.engine().cars.map(c => c.dev && c.dev.fuel);`);
      console.log('  CU fuel:', JSON.stringify(dv));
      assert(
        dv.every((f: number | null) => Number.isInteger(f)),
        'carrera: the Control Unit fuel of every car'
      );
      const lw = await board({ devId: true, devFuel: true, devPit: true, devSpecial: true });
      await size(1440, 1000, lw);
      await run(`CarreraUi.sim.pit(4);`); // (refuelling: the Control Unit's pit lane holds it a few seconds)
      await wait(1200);
      await shot('live-device-carrera-6', lw);
      const cb = await run(
        `return { th: [...document.querySelectorAll('#lv-board th.lb-dv')].map(x => x.textContent), ghost: !!document.querySelector('#lv-board tr.special .car-roundel.ghost'), pace: !!document.querySelector('#lv-board tr.special .car-roundel.pace'), fuel: document.querySelectorAll('#lv-board .dv-fuel').length, pit: document.querySelectorAll('#lv-board .dv-pit').length };`,
        lw
      );
      console.log('  live board:', JSON.stringify(cb));
      assert.deepEqual(cb.th, ['Addr', 'Fuel', 'Pit'], 'carrera: the device columns');
      assert(cb.ghost && cb.pace, 'carrera: the ghost and the pace car rows');
      assert.equal(cb.fuel, 6, 'carrera: the fuel of every car');
      await run(
        `document.documentElement.dataset.theme = 'light'; const b = document.querySelector('[data-rc="fullscreen"]'); if (b) b.click();`,
        win
      );
      await wait(1200);
      await shot('ghost-widgets-carrera-light');
      await run(
        `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); document.documentElement.dataset.theme = state.settings.theme || 'dark';`,
        win
      );
      await run(`live.actions.yellow();`);
      await finish();
      await run(`await Devices.get('carrera').close(); await setTimingHw('none');`);
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      if (liveWin) assert.deepEqual(await run('return window.qaErrors || [];', liveWin), [], 'no errors in the Live Race window');
      console.log('DEVICE UI SHOTS PASSED');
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
