// SlotForge Grid, oXigen: the pit lane and the missing car (Henri's points, 2026-12) in the real app on the virtual dongle. A car sent to the pit
// lane drives at the speed of Race Control, stops past the entry and is let go; a car that is no longer counted is named on Race Control and lights
// up on the race screen and on the second screen until it crosses again. Screenshots go to .tmp-test/pit-missing-shots.
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = path.resolve(__dirname, '../../.tmp-test/pit-missing-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/pit-missing-' + process.pid));
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 150000).unref();
let done = false,
  second: Electron.BrowserWindow | null = null;
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  win.webContents.setAudioMuted(true);
  win.webContents.on('did-finish-load', async () => {
    if (win.webContents.getURL().endsWith('#live')) {
      second = win;
      return;
    }
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string, w = win) => w.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const until = async (code: string, ms = 10000, w = win) => {
      for (let t = 0; t < ms; t += 150) {
        if (await run(code, w)) return true;
        await wait(150);
      }
      return false;
    };
    const shot = async (name: string, w = win) => {
      await wait(300);
      fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG());
    };
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(800);
      await run(`
        window.qaErrors = []; addEventListener('error', e => qaErrors.push(e.message)); addEventListener('unhandledrejection', e => qaErrors.push(String(e.reason)));
        window.qaDrivers = []; for (const n of ['Anna', 'Ben', 'Cleo', 'Dirk']) qaDrivers.push(await api.add('drivers', { name: n }));
        window.qaTrack = await api.add('tracks', { name: 'Club track', lanes: 2, length: 14 });
        await setTimingHw('oxigen');
        await oxOpen(OxigenSim.createSim({ cars: [1, 4, 12, 39].map((id, k) => ({ id, lapMs: 3000 + 100 * k, noise: 60 })) }).asPort(), 'Virtual oXigen dongle', true);
        window.qaSetup = await api.add('racesetups', { ...SetupWizard.setupRecord(state.schema, qaTrack.id), name: 'Club race', laps: 200, audioSet: '' });
        await api.setSettings({ setupGuide: 'skipped', lastSetupId: qaSetup.id, oxControllers: Object.fromEntries([1, 4, 12, 39].map((id, k) => [id, { driverId: qaDrivers[k].id }])) });
        state.settings = await api.getSettings(); state.tab = 'home'; homeLists = null; await render();`);
      assert(
        await until(`return !!document.getElementById('start') && !document.getElementById('start').disabled;`),
        'Start race is ready'
      );
      await wait(1200);
      await run(`document.getElementById('start').click();`);
      assert(await until(`return typeof live !== 'undefined' && !!live && state.tab === 'race';`, 15000), 'the race opened');
      await run(`live.actions.start(); window.qaSim = oxu.port.sim; api.liveOpen();`);
      assert(await until(`return live.phase === 'running' && live.engine().cars.every(c => c.laps.length >= 2);`, 40000), 'the race runs');
      // ---- Send to the pit lane ----
      const chip = (n: number) =>
        run(
          `const r = [...document.querySelectorAll('.rc-tr')].find(x => x.textContent.includes('${['Anna', 'Ben', 'Cleo', 'Dirk'][n]}')); return r ? r.querySelector('.rc-chips').innerText : '';`
        );
      await run(`const s = document.querySelector('[data-oxr="car"]'); s.value = String(live.engine().cars.findIndex(c => c.lane === 3)); document.querySelector('button[data-oxr="send"]').click();
        const f = document.querySelector('[data-oxr="sendpct"]'); f.focus(); f.value = '15'; f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true }));`);
      assert(
        await until(`return qaSim.speedOf(4) === Math.round(255 * 0.15);`, 4000),
        'no faster than 15 %: ' + (await run(`return qaSim.speedOf(4);`))
      );
      assert(await until(`return qaSim.car(4).inPit;`, 15000), 'it turns into the pit lane');
      assert(await until(`return qaSim.speedOf(4) === 0;`, 5000), 'it stops there');
      assert(await until(`return !!document.querySelector('button[data-oxr="letgo"]');`, 3000), 'Race Control can let it go');
      assert.match(await chip(1), /stopped in the pits/i);
      await wait(1500);
      assert.equal(await run(`return qaSim.speedOf(4);`), 0, 'it stays there');
      await run(`document.querySelector('.oxr-rc').scrollIntoView({ block: 'center' });`);
      assert.match(await run(`return document.querySelector('button[data-oxr="letgo"]').textContent;`), /Let car 4 go/);
      await shot('1-stopped-in-the-pits');
      await run(`document.querySelector('button[data-oxr="letgo"]').click();`);
      assert(
        await until(`return qaSim.speedOf(4) === Math.round(255 * 0.35);`, 4000),
        'it leaves at the pit-lane speed: ' + (await run(`return qaSim.speedOf(4);`))
      );
      await run(`qaSim.pit(4, false);`);
      assert(await until(`return qaSim.speedOf(4) > 200;`, 5000), 'out of the pit lane: full speed again');
      // ---- a car that is no longer counted ----
      assert.equal(await run(`return document.querySelectorAll('.miss-r').length;`), 0, 'no warning while all are counted');
      await run(`qaSim.car(12).next = null;`);
      assert(await until(`return document.querySelectorAll('.miss-r').length === 1;`, 20000), 'Race Control names it');
      assert.match(await run(`return document.querySelector('.miss-card').innerText;`), /Cleo[\s\S]*no lap for 10 s[\s\S]*magnet sensor/i);
      assert.match(await chip(2), /not counted/i);
      const lit = `const e = [...document.querySelectorAll('[data-lap-lane="11"],.car-missing')].filter(x => x.getClientRects().length); return e.length ? e.every(x => /255, 122, 61/.test(getComputedStyle(x.tagName === 'TR' ? x.children[0] : x).boxShadow)) : null;`;
      const others = `return [...document.querySelectorAll('[data-lap-lane="0"]')].some(x => /255, 122, 61/.test(getComputedStyle(x.tagName === 'TR' ? x.children[0] : x).boxShadow));`;
      console.log('race screen lit', await run(lit), 'others', await run(others));
      assert.equal(await run(lit), true, 'the race screen lights up');
      assert.equal(await run(others), false);
      await run(`scrollTo(0, 0);`);
      await shot('2-not-counted');
      win.setContentSize(1024, 768);
      await wait(600);
      await shot('3-not-counted-narrow');
      assert(await run(`return document.documentElement.scrollWidth <= document.documentElement.clientWidth;`), 'no sideways scrolling');
      win.setContentSize(1440, 1000);
      if (second) {
        second.setContentSize(1280, 720);
        await run(`(document.querySelector('[data-go="board"]') || document.querySelector('[data-go="timing"]'))?.click();`, second);
        await wait(1500);
        assert.equal(await run(lit, second), true, 'the second screen lights up');
        await shot('4-second-screen', second);
      } else assert.fail('no second screen');
      // Seen: quiet until it crosses again; then the next time it is named again
      await run(`document.querySelector('[data-miss-ok]').click();`);
      assert(await until(`return !document.querySelector('.miss-r') && !live.engine().cars.some(c => c.missing);`, 3000), 'Seen');
      await run(`qaSim.lap(12);`);
      await wait(1500);
      await run(`qaSim.car(12).next = null;`);
      assert(await until(`return document.querySelectorAll('.miss-r').length === 1;`, 20000), 'named again');
      await run(`qaSim.lap(12);`);
      assert(await until(`return !document.querySelector('.miss-r');`, 5000), 'gone when it is counted');
      assert.deepEqual(await run(`return qaErrors;`), []);
      app.exit(0);
    } catch (e) {
      console.error((e as Error).stack || e);
      await shot('failed').catch(() => {});
      app.exit(1);
    }
  });
});
require('../../main');
