// SlotForge Grid (docs/previews/fixed-controller-id.html): a fixed controller for every driver, in the real app on the virtual oXigen dongle.
// - Home "On the track": the driver of a controller behind a closed lock; open, someone else; closed again; a new link saved by the lock
// - the driver's form; two drivers with one number, the panel and the start; a race in which a known controller joins with its driver's name
// - heats of 10 drivers with two doubles: apart, on their own numbers, and the first heat races on them; a timed race with a row per car
// Off-screen only: NODE_OPTIONS="--require <worktree>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron
// tools/qa/fixed-ids-electron.cts. Screenshots go to SF_QA_OUT (else .tmp-test/fixed-ids-shots).
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/fixed-ids-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/fixed-ids-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 150000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const shot = async (name: string) => {
      await wait(300);
      fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
    };
    const until = async (code: string, ms = 15000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await run(code)) return true;
        await wait(200);
      }
      return false;
    };
    const card = (n: number) =>
      run(
        `const c = document.querySelector('[data-cu-card="${n}"]'); if (!c) return null; const s = c.querySelector('[data-cu-k="driverId"]'); return { locked: !!c.querySelector('.fx-lock.on'), who: s ? s.selectedOptions[0].textContent : c.querySelector('.fx-name').textContent, why: c.querySelector('.fx-why').textContent };`
      );
    const lock = async (n: number) => {
      const was = (await card(n)).locked;
      await run(`document.querySelector('[data-fx-card="${n}"]').click();`);
      const end = Date.now() + 15000;
      while (Date.now() < end && (await card(n)).locked === was) await wait(100);
    };
    const choose = async (n: number, name: string) => {
      await run(
        `const s = document.querySelector('[data-cu-card="${n}"] [data-cu-k="driverId"]'); s.value = [...s.options].find(o => o.textContent === '${name}').value; s.dispatchEvent(new Event('change', { bubbles: true })); window.qaOld = s;`
      );
      await until(`return !window.qaOld.isConnected;`);
    };
    const saved = (name: string) => run(`return (await api.list('drivers')).find(d => d.name === '${name}').oxigenId || '';`);
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      await run(`
        window.qaTrack = await api.add('tracks', { name: 'Club track', lanes: 2, length: 14, cars: 5 });
        window.qa = {};
        for (const [n, id] of [['Anna', '7'], ['Ben', '7'], ['Cleo', '2'], ['Dan', ''], ['Marc', '14'], ['Lisa', '21'], ['Tom', '2'], ['Eva', ''], ['Koen', '9'], ['Sara', '']])
          qa[n] = (await api.add('drivers', { name: n, ...(id ? { oxigenId: id } : {}) })).id;
        await setTimingHw('oxigen');
        await oxOpen(OxigenSim.createSim({ cars: [{ id: 2, lapMs: 3200, noise: 60 }, { id: 14, lapMs: 3400, noise: 60 }, { id: 5, lapMs: 3600, noise: 60 }] }).asPort(), 'Virtual oXigen dongle');
        window.qaBase = { ...SetupWizard.setupRecord(state.schema, qaTrack.id), laps: 60 };
        const s = await api.add('racesetups', { ...qaBase, name: 'Club race' });
        await api.setSettings({ setupGuide: 'skipped', lastSetupId: s.id, oxControllers: {} });
        state.settings = await api.getSettings(); state.tab = 'home'; homeLists = null; await render();`);
      assert(await until(`return Devices.get('oxigen').controllers().filter(c => c.online).length === 3;`), 'three controllers are on');
      await run(`await render();`);
      await wait(900);
      // ---- the lock ----
      assert.deepEqual(await card(14), { locked: true, who: 'Marc', why: "Marc's own controller" });
      assert.equal((await card(2)).locked, false, 'Cleo and Tom both have 2');
      await choose(2, 'Cleo');
      assert.deepEqual([(await card(2)).locked, (await card(2)).who], [true, 'Cleo']);
      await lock(14);
      await choose(14, 'Eva');
      assert.deepEqual(await card(14), { locked: false, who: 'Eva', why: 'For now: the database keeps Marc' });
      await choose(5, 'Dan');
      await shot('1-locks');
      await lock(5);
      assert.deepEqual([(await card(5)).locked, await saved('Dan')], [true, '5'], 'the closed lock saved the number');
      await lock(14);
      assert.deepEqual([(await card(14)).who, await saved('Marc'), await saved('Eva')], ['Marc', '14', ''], 'the database is as it was');
      // ---- the form ----
      await run(`openForm('drivers', (await api.list('drivers')).find(d => d.name === 'Ben'));`);
      assert(
        await until(`const s = document.getElementById('f-oxigenId'); return !!s && [...s.options].some(o => o.text === '7 · Anna');`),
        'the form names Anna'
      );
      assert.equal(await run(`return document.getElementById('f-oxigenId').value;`), '7');
      assert(await run(`return document.querySelector('[data-key="carreraId"]').hidden;`), 'only the system in use');
      await run(`document.getElementById('f-oxigenId').scrollIntoView({ block: 'center' });`);
      await shot('2-form');
      await run(`document.querySelectorAll('dialog[open]').forEach(d => d.close()); await render();`);
      await wait(600);
      // ---- two with one number ----
      await run(
        `OnTrack.driversFor(await api.list('drivers')); await OnTrack.chooseDrivers([qa.Anna, qa.Ben, qa.Cleo, qa.Dan]); await render();`
      );
      await wait(600);
      assert(
        await run(
          `return /Anna and Ben both have controller 7/.test(document.querySelector('.fx-dup').textContent) && document.getElementById('start').disabled;`
        ),
        'the start waits'
      );
      await shot('3-same-number');
      await run(`document.querySelector('[data-fx-use]').click();`);
      assert(await until(`return !document.querySelector('.fx-dup') && !document.getElementById('start').disabled;`), 'the start is free');
      const ben = await run(
        `return Number([...document.querySelectorAll('[data-cu-card]')].find(c => /Ben/.test(c.textContent)).dataset.cuCard);`
      );
      assert(![2, 5, 7, 14, 21, 9].includes(ben), 'Ben is on a free number: ' + ben);
      assert.equal(await saved('Ben'), '7');
      await shot('4-solved');
      // ---- a race: Lisa's controller joins ----
      await run(`oxu.port.sim.switchOn(7, { lapMs: 3100, noise: 60 }); document.getElementById('start').click();`);
      assert(await until(`return typeof live !== 'undefined' && !!live && state.tab === 'race';`), 'the race opened');
      await run(`live.actions.start();`);
      assert(await until(`return live.phase === 'running' && live.engine().cars.some(c => c.laps.length >= 1);`, 40000), 'the race runs');
      await run(`oxu.port.sim.switchOn(21, { lapMs: 2500, noise: 30 });`);
      assert(
        await until(`return live.engine().cars.some(c => c.address === 21 && c.driverName === 'Lisa');`, 20000),
        'Lisa joined by name'
      );
      assert(
        await run(`return document.getElementById('joincard').hidden || !/Lisa/.test(document.getElementById('joincard').textContent);`),
        'and is not asked for'
      );
      await shot('5-joined');
      await run(`live.actions.stop(true);`);
      await until(`return live.phase === 'review';`);
      await run(`live.actions.finalize();`);
      assert(await until(`return !live || !live.alive || live.phase === 'finished';`), 'saved');
      assert(
        await until(`return ((await api.list('sessions')).at(-1)?.standings || []).some(x => x.driverName === 'Lisa');`),
        'the result has Lisa'
      );
      await run(
        `if (live && live.leave) { live.leave(); live.alive = false; } state.race = null; for (const d of document.querySelectorAll('dialog[open]')) d.close();`
      );
      // ---- heats: 10 drivers, 5 cars, everyone twice ----
      await run(`FixedIds.reset(); OnTrack.resetLocks();
        const s = await api.add('racesetups', { ...qaBase, name: 'Club heats', sessionType: 'heats', heatBy: 'laps', laps: 5, heatPlan: 'perdriver', heatsEach: 2 });
        state.settings = await api.setSettings({ lastSetupId: s.id, assignments: { [s.id]: Object.values(qa).map(driverId => ({ driverId, carId: '' })) } });
        state.tab = 'home'; homeLists = null; await render();`);
      assert(await until(`return document.querySelectorAll('.hp-heat').length === 4;`), 'four heats');
      const heats = await run(
        `return [...document.querySelectorAll('.hp-heat')].map(h => [...h.querySelectorAll('.hp-who')].map(w => [Number(w.querySelector('.hp-n').textContent), w.querySelector('.hp-t').firstChild.textContent]));`
      );
      const own: Record<string, number> = { Anna: 7, Ben: 7, Cleo: 2, Tom: 2, Marc: 14, Lisa: 21, Koen: 9, Dan: 5 };
      for (const h of heats as [number, string][][]) {
        assert.equal(new Set(h.map(x => x[0])).size, h.length, 'every number once in a heat: ' + JSON.stringify(h));
        for (const [n, who] of h) assert(who in own ? own[who] === n : ![7, 2, 14, 21, 9, 5].includes(n), who + ' on ' + n);
      }
      assert(await run(`return !document.getElementById('start').disabled && !document.querySelector('.fx-dup');`), 'nothing to solve');
      await run(`[...document.querySelectorAll('.hp-name')].find(b => /Marc/.test(b.textContent)).click();`);
      await wait(600);
      assert(
        await run(
          `return /Controller\\s*14/.test(document.querySelector('.hp-pop .fx-pair').textContent) && !!document.querySelector('.hp-pop .fx-lock.on');`
        ),
        'the card of Marc: 14, locked'
      );
      assert(
        await run(
          `const l = document.querySelector('.hp-pop .fx-lock'); l.scrollIntoView({ block: 'center' }); const r = l.getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!e && l.contains(e);`
        ),
        'the lock of the last driver of a heat can be clicked (nothing cuts the card off)'
      );
      await shot('6-heats');
      await run(`document.querySelector('.hp-pop .fx-lock').click();`);
      assert(await until(`return !!document.querySelector('.hp-pop .fx-lock') && !document.querySelector('.hp-pop .fx-lock.on');`), 'open');
      await shot('7-heats-open');
      await run(`document.querySelector('.hp-pop .fx-lock').click();`);
      assert(await until(`return !!document.querySelector('.hp-pop .fx-lock.on');`), 'closed again');
      await run(`document.getElementById('start').click();`);
      assert(
        await until(`return typeof live !== 'undefined' && !!live && live.alive !== false && state.tab === 'race';`),
        'the heats opened'
      );
      const cars = await run(`return live.engine().cars.map(c => [c.address, c.driverName]);`);
      assert.deepEqual([...cars].sort(), [...heats[0]].sort(), 'heat 1 races on those numbers');
      await shot('8-heat-race');
      await run(`if (live && live.leave) { live.leave(); live.alive = false; } state.race = null;`);
      // ---- a timed race: a row per car ----
      await run(`const s = await api.add('racesetups', { ...qaBase, name: 'Timed', sessionType: 'timed', duration: 5 });
        state.settings = await api.setSettings({ lastSetupId: s.id, assignments: { [s.id]: ['Anna', 'Ben', 'Marc', 'Eva', 'Koen'].map(n => ({ driverId: qa[n], carId: '' })) } });
        state.tab = 'home'; homeLists = null; await render();`);
      await wait(900);
      assert(
        await run(
          `return /Anna and Ben both have controller 7/.test(document.querySelector('.fx-dup').textContent) && document.getElementById('start').disabled;`
        ),
        'rows ask too'
      );
      await shot('9-rows');
      await run(`document.querySelector('[data-fx-use]').click();`);
      assert(await until(`return !document.querySelector('.fx-dup') && !document.getElementById('start').disabled;`), 'solved');
      await shot('10-rows-solved');
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the page');
      console.log('FIXED IDS PASSED: screenshots in ' + out);
      app.exit(0);
    } catch (error) {
      await shot('failed').catch(() => {});
      console.error(error);
      console.error('page errors', await run('return qaErrors;').catch(() => ''));
      app.exit(1);
    }
  })
);
require('../../main');
