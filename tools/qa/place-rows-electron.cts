// SlotForge Grid 1.1.3: the built-in rows layouts follow the race (canvas.ts placeShift). The real app on the virtual Control Unit: three cars,
// the fastest with the highest number; before the start the rows are in car order, once the race runs the leader's row is at the top (the race
// screen, the full-screen view, the review).
// Off-screen only: NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron
// tools/qa/place-rows-electron.cts. Screenshots go to SF_QA_OUT (else .tmp-test/place-rows-shots).
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/place-rows-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/place-rows-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 240000).unref();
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
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      await run(`
        window.qaTrack = await api.add('tracks', { name: 'Club track', lanes: 2, length: 14 });
        window.qaDrivers = [];
        for (const n of ['Anna', 'Ben', 'Cleo']) qaDrivers.push(await api.add('drivers', { name: n }));
        await setTimingHw('carrera'); state.settings = await api.setSettings({ cuOptions: { ...(state.settings.cuOptions || {}), startWait: false } });
        window.qaSetup = await api.add('racesetups', { ...SetupWizard.setupRecord(state.schema, qaTrack.id), name: 'Club race', laps: 40 });
        await api.setSettings({ lastSetupId: qaSetup.id, cuAddresses: { '1': { driverId: qaDrivers[0].id }, '3': { driverId: qaDrivers[1].id }, '5': { driverId: qaDrivers[2].id } } });
        state.settings = await api.getSettings(); state.tab = 'home'; await render();`);
      // the virtual Control Unit
      await wait(600);
      await run(`await CarreraUi.useVirtual();`);
      assert(await until(`return Devices.get('carrera').connected();`), 'the virtual Control Unit connects');
      await run(
        `await api.setSettings({ setupGuide: 'skipped' }); state.settings = await api.getSettings(); state.tab = 'home'; await render();`
      );
      // car 1 is the slowest, car 5 the fastest: the race order becomes 5, 3, 1, the reverse of the car order
      await run(
        `CarreraUi.sim.setCars([{ address: 1, lapMs: 6400, noise: 40 }, { address: 3, lapMs: 5200, noise: 40 }, { address: 5, lapMs: 4200, noise: 40 }]);`
      );
      assert(
        await until(`return [1, 3, 5].every(a => Devices.get('carrera').controllers().some(c => c.address === a));`),
        'addresses 1, 3 and 5 seen'
      );
      await run(`homeLists = null; await render();`);
      await wait(800);
      await run(`document.getElementById('start').click();`);
      assert(await until(`return typeof live !== 'undefined' && !!live && state.tab === 'race';`, 15000), 'the race opened');
      // the name rows from the top, as drawn
      const drawn = `const vis = n => n.el.isConnected && n.el.style.visibility !== 'hidden';
        return live.nodes.filter(n => n.w.type === 'name' && vis(n)).sort((a, b) => a.el.getBoundingClientRect().top - b.el.getBoundingClientRect().top).map(n => n.w.lane);`;
      assert.deepEqual(await run(drawn), [0, 2, 4], 'before the start: car order');
      await shot('1-ready');
      await run(`live.actions.start();`);
      assert(await until(`return live.phase === 'running' && live.engine().cars.every(c => c.laps.length >= 3);`, 90000), 'the race runs');
      await wait(1200); // (the rows slide in 0.45 s)
      const order = await run(
        `return live.engine().displayStandings ? live.engine().displayStandings().map(x => x.car.lane) : live.engine().standings().map(x => x.car.lane);`
      );
      assert.deepEqual(order, [4, 2, 0], 'car 5 leads: ' + JSON.stringify(order));
      assert.deepEqual(await run(drawn), order, 'the rows follow the race');
      await shot('2-running');
      assert.equal(
        await run(
          `const n = live.nodes.find(n => n.w.type === 'aiosectors'); return n ? n.el.style.top === ((n.w.y / Widgets.heightOf(n.layout)) * 100 + '%') || !n.rowDy : 'none';`
        ),
        true,
        'the Sector Bar stays below the rows'
      );
      assert(
        await run(
          `const n = live.nodes.find(n => n.w.type === 'aiosectors'); return !!n && n.el.style.visibility !== 'hidden' && /Cleo/.test(n.el.textContent) && !!n.el.querySelector('.car-roundel[data-car="5"]');`
        ),
        "the Sector Bar shows the leader's sectors (car 5, Cleo)"
      );
      // the full-screen view follows too
      await run(`document.getElementById('fsbtn').click();`);
      if (await until(`return !!live.fsView;`, 3000)) {
        await wait(1200);
        const fs2 = await run(
          `return live.fsView.nodes.filter(n => n.w.type === 'name' && n.el.style.visibility !== 'hidden').sort((a, b) => a.el.getBoundingClientRect().top - b.el.getBoundingClientRect().top).map(n => n.w.lane);`
        );
        assert.deepEqual(fs2, order, 'the full-screen view follows the race');
        await shot('3-fullscreen');
        await run(`live.fsView.close();`);
      } else console.log('(no full-screen action found: skipped)');
      await run(`live.actions.stop(true);`);
      assert(await until(`return live.phase === 'review';`, 10000), 'in review');
      await wait(800);
      // (the review may cover the canvas: the rows are read from where they are placed)
      const placed = await run(
        `return live.nodes.filter(n => n.w.type === 'name' && n.el.style.visibility !== 'hidden').sort((a, b) => parseFloat(a.el.style.top) - parseFloat(b.el.style.top)).map(n => n.w.lane);`
      );
      assert.deepEqual(placed, order, 'the review keeps the places');
      await shot('4-review');
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('PLACE ROWS PASSED: ' + JSON.stringify(order));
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
