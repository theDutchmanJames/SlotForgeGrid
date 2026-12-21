// SlotForge Grid: a club night in the real app (docs/previews/practice-time-and-no-car.html), without one car in the database:
//   setup      a free practice in the race setup: "The practice is over" and its duration
//   choose     Home, heats: "Choose drivers…" with 30 drivers (search, All, None), then the rows without a car
//   heats      the heats are raced and saved without a car; the results
//   practice   a free practice with a time counts down on Race Control and ends by itself
// Screenshots go to SF_QA_OUT (else .tmp-test/club-night). Off-screen only:
//   NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron tools/qa/club-night-electron.cts
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/club-night');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/club-night-app-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 240000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const until = async (code: string, ms = 30000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await run(code)) return true;
        await wait(150);
      }
      return false;
    };
    const both = async (name: string) => {
      for (const m of ['light', 'dark']) {
        await run(`state.settings.theme = '${m}'; applyTheme();`);
        await wait(300);
        fs.writeFileSync(path.join(out, `${name}-${m}.png`), (await win.webContents.capturePage()).toPNG());
      }
    };
    const home = (id: string) =>
      run(`if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; } state.race = null;
        await api.setSettings({ lastSetupId: '${id}' }); state.settings = await api.getSettings(); homeLists = null; state.tab = 'home'; await render();`);
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(700);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      const ids = await run(`await api.setSettings({ setupGuide: 'skipped' }); state.settings = await api.getSettings();
        const t = await api.add('tracks', { name: 'Club track', lanes: 8, cars: 8, length: 40 });
        const names = 'Anna Ben Cleo Dan Eva Finn Gijs Hanna Iris Joost Kim Lars Mia Noah Olga Piet Quinn Rosa Sven Tess Umar Vera Wim Xena Yara Zoe Bram Daan Emma Luuk'.split(' ');
        for (const n of names) await api.add('drivers', { name: n });
        const base = SetupWizard.setupRecord(state.schema, t.id);
        const heats = await api.add('racesetups', { ...base, name: 'Club heats', sessionType: 'heats', heatBy: 'laps', laps: 2, heatPlan: 'perdriver', heatsEach: 1 });
        const practice = await api.add('racesetups', { ...base, name: 'Free practice', sessionType: 'practice', practiceBy: 'time', duration: 30 });
        window.qaTrack = t; return { heats: heats.id, practice: practice.id };`);
      // ---- the race setup
      await run(
        `state.tab = 'setup'; state.setupSub = 'racesetups'; await render(); openForm('racesetups', (await api.list('racesetups')).find(s => s.id === '${ids.practice}'));`
      );
      await wait(600);
      const seen = (key: string) =>
        run(
          `const f = [...document.querySelectorAll('#dlg [data-key="${key}"]')].find(e => e.offsetParent); if (f) f.scrollIntoView({ block: 'center' }); return !!f;`
        );
      assert.equal(await seen('practiceBy'), true);
      assert.equal(await seen('duration'), true);
      await both('setup');
      await run(
        `[...document.querySelectorAll('#dlg [data-key="practiceBy"] button')].find(b => /When I stop it/.test(b.textContent)).click();`
      );
      await wait(200);
      assert.equal(await seen('duration'), false, 'no time asked for a practice that has none');
      await run(`document.getElementById('dlg').close();`);
      // ---- choose the drivers
      await home(ids.heats);
      await until(`return !!document.getElementById('chooserows');`);
      await run(`document.getElementById('chooserows').click();`);
      assert(await until(`return !!document.querySelector('dialog.appdlg-many[open]');`, 5000), 'the window opens');
      const ok = `document.querySelector('dialog.appdlg-many .btn.primary')`;
      assert.equal(await run(`return ${ok}.disabled;`), true, 'nobody chosen yet');
      await run(`const f = document.querySelector('.appdlg-find'); f.value = 'an'; f.dispatchEvent(new Event('input'));
        [...document.querySelectorAll('.appdlg-mhead button')].find(b => b.textContent === 'All').click(); f.value = ''; f.dispatchEvent(new Event('input'));`);
      const some = await run(`return document.querySelectorAll('.appdlg-tick.on').length;`);
      assert(some > 1 && some < 10, 'All takes what the search shows: ' + some);
      await both('choose');
      await run(`[...document.querySelectorAll('.appdlg-mhead button')].find(b => b.textContent === 'All').click();`);
      assert.equal(await run(`return ${ok}.textContent;`), 'Use these 30 drivers');
      await run(`${ok}.click();`);
      assert(await until(`return document.querySelectorAll('[data-row]').length === 30;`, 8000), '30 rows');
      assert.equal(await run(`return document.querySelectorAll('.lane.need').length;`), 0);
      assert.equal(await run(`return document.getElementById('start').disabled;`), false, 'ready without a car');
      await both('heats');
      await run(`document.getElementById('chooserows').scrollIntoView({ block: 'center' });`);
      assert((await run(`return document.getElementById('chooserows').offsetWidth;`)) < 220, 'a button, not a bar');
      await both('buttons');
      // ---- a practice that ends by itself (6 seconds)
      await run(`await api.update('racesetups', '${ids.practice}', { duration: 0.1 });
        await api.setSettings({ assignments: { ...(state.settings.assignments || {}), ['${ids.practice}']: (state.settings.assignments['${ids.heats}'] || []).slice(0, 8) } });`);
      await home(ids.practice);
      assert(await until(`const b = document.getElementById('start'); return !!b && !b.disabled;`, 8000), 'the practice can start');
      await run(`document.getElementById('start').click();`);
      assert(await until(`return typeof live !== 'undefined' && live && live.phase === 'ready';`), 'on the race page');
      const clock = `return document.querySelector('.rc-clock').innerText;`;
      console.log('  before:', JSON.stringify(await run(clock)));
      await run(
        `const s = document.getElementById('sim'); if (s && !s.checked) { s.checked = true; s.dispatchEvent(new Event('change')); } live.actions.start();`
      );
      assert(await until(`return live.phase === 'running' && live.engine().elapsed(performance.now()) > 1500;`), 'it runs');
      const text: string = await run(clock);
      console.log('  running:', JSON.stringify(text));
      assert(/left of/i.test(text), 'the clock says what is left: ' + text);
      await both('practice');
      assert(await until(`return live.phase === 'review';`, 90000), 'the practice ends by itself: ' + (await run('return live.phase;')));
      await run(`live.actions.finalize();`);
      await wait(1200);
      await both('results');
      const saved = await run(
        `return (await api.list('sessions')).map(s => ({ t: s.sessionType, n: (s.standings || []).length, best: (s.standings || []).filter(x => x.best > 0).length }));`
      );
      console.log('  saved:', JSON.stringify(saved));
      assert(
        saved.some((s: { t: string; best: number }) => s.t === 'practice' && s.best === 8),
        'saved with a best lap each'
      );
      await home(ids.heats);
      assert(await until(`const b = document.getElementById('start'); return !!b && !b.disabled;`, 8000), 'the heats can start');
      // ---- the first heats, without a car
      await run(`document.getElementById('start').click();`);
      assert(await until(`return typeof live !== 'undefined' && live && live.phase === 'ready';`), 'on the race page');
      await run(
        `const s = document.getElementById('sim'); if (s && !s.checked) { s.checked = true; s.dispatchEvent(new Event('change')); } live.actions.start();`
      );
      assert(await until(`return ['between', 'review'].includes(live.phase);`, 60000), 'a heat ends: ' + (await run('return live.phase;')));
      assert.equal(await run(`return live.engine().cars.some(c => c.carId);`), false);
      await both('after-heat');
      const errors = await run('return qaErrors;');
      assert.deepEqual(errors, []);
      console.log('CLUB NIGHT PASSED');
      app.exit(0);
    } catch (error) {
      console.error('CLUB NIGHT FAILED', error);
      fs.writeFileSync(path.join(out, 'failure.png'), (await win.webContents.capturePage()).toPNG());
      app.exit(1);
    }
  })
);
require('../../main');
