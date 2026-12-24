// SlotForge Grid: the design docs/previews/ghost-speed-level.html ("15 steps, all A") in the real app, with the virtual Carrera Control Unit.
// The person at the track teaches the ghost car 7 on the Control Unit (the virtual CU's programGhost: a lap of 60 s / level), SlotForge times it:
//   1. the race setup's Ghost car box before any laps, a first session at level 12 (the Ghost Car widget while it is timed, Race Control's pill and
//      its one notice, the widget with the advice, the card after the session), the setup box with laps at one level (Rough)
//   2. "How to program it" from the setup: the how-to window; "I've done it" enters the level; a second session at that level, the setup box Good
//   3. a third session with the level not known (Not sure): the setup box says how many levels to add
// Checks: what each piece must say, what is kept per track, no window error. Screenshots go to SF_QA_OUT (else .tmp-test/ghost-speed-level).
// Run it off-screen: NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs".
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/ghost-speed-level');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/ghost-level-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 480000).unref();
type Rect = { x: number; y: number; width: number; height: number };
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const until = async (code: string, ms = 60000) => {
      for (let t = 0; t < ms / 250; t++) {
        if (await run(code)) return true;
        await wait(250);
      }
      throw Error('waited in vain: ' + code);
    };
    /** a picture of the part of the window that the elements of `sel` cover (with a margin), or of the whole window */
    const shot = async (name: string, sel = '', pad = 12) => {
      await wait(400);
      let rect: Rect | undefined;
      if (sel) {
        const r: Rect | null = await run(`
          let els = [...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
          if (${JSON.stringify(sel)}.includes(':has(.gc)')) { const area = e => { const r = e.getBoundingClientRect(); return r.width * r.height; }; els = els.sort((a, b) => area(b) - area(a)).slice(0, 1); } // (the widget on the full screen, not its copy in the monitor)
          if (!els.length) return null;
          const b = els.map(e => e.getBoundingClientRect());
          const x = Math.max(0, Math.min(...b.map(r => r.left)) - ${pad}), y = Math.max(0, Math.min(...b.map(r => r.top)) - ${pad});
          return { x: Math.floor(x), y: Math.floor(y), width: Math.ceil(Math.min(innerWidth, Math.max(...b.map(r => r.right)) + ${pad}) - x), height: Math.ceil(Math.min(innerHeight, Math.max(...b.map(r => r.bottom)) + ${pad}) - y) };`);
        assert(r && r.width > 0 && r.height > 0, name + ': ' + sel + ' is on the page');
        rect = r!;
      }
      const img = rect ? await win.webContents.capturePage(rect) : await win.webContents.capturePage();
      fs.writeFileSync(path.join(out, 'ghost-speed-level-' + name + '.png'), img.toPNG());
      console.log('  shot', name);
    };
    const text = (sel: string) =>
      run(`const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : '';`);
    // the race setup form at Car control › Ghost car, its box in view
    const openSetup = async () => {
      await run(
        `state.tab = 'setup'; state.setupSub = 'setups'; await render(); qaSetup = (await api.list('racesetups')).find(x => x.id === qaSetup.id); openForm('racesetups', qaSetup);`
      );
      await wait(800);
      await run(`document.querySelector('[data-rail="advanced"]')?.click();`);
      await wait(600);
      await run(`document.querySelector('.field[data-key="ghostAdvice"]').scrollIntoView({ block: 'center' });`);
      await wait(400);
    };
    const ghostBox = '#frm .field[data-key="ghost"], #frm .field[data-key="ghostAdvice"], #frm .field[data-key="ghostLevel"]';
    const closeSetup = () => run(`const d = document.querySelector('dialog[open] #cancel'); if (d) d.click();`);
    // a session: the ghost taught at `level` on the Control Unit, timed until the race has said its advice (or the laps are there)
    const session = async (name: string, level: number) => {
      await run(`CarreraUi.sim.programGhost(${level});`);
      await run(`
        if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
        state.race = { setup: qaSetup, track: qaTrack, rows: qaDrivers.map(d => ({ driverId: d.id, carId: '' })) };
        state.tab = 'race';
        await render();
        live.actions.start();`);
      await until(`return live.phase === 'running';`);
      console.log(name);
    };
    const ghostLaps = () => run(`return live.engine().events.filter(e => e.type === 'ghost-lap').length;`);
    const finish = async () => {
      await run(`live.actions.stop(true);`);
      await until(`return live.phase === 'review';`);
      await wait(800);
    };
    const finalize = async () => {
      await run(`live.actions.finalize();`);
      await until(`return !(live && live.alive && ['review','running','paused'].includes(live.phase));`);
      await wait(600);
      await run(`if (live && live.leave) { live.leave(); live.alive = false; } state.race = null; state.tab = 'home'; await render();`);
    };
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      await run(`
        window.qaTrack = await api.add('tracks', { name: 'Club circuit', lanes: 2, cars: 8, length: 12 });
        window.qaDrivers = [await api.add('drivers', { name: 'Sanne de Vries' }), await api.add('drivers', { name: 'Pieter Jansen' })];
        await Devices.get('carrera').useVirtual();`);
      await wait(2500);
      await run(
        `await setTimingHw('carrera'); state.settings = await api.setSettings({ cuOptions: { ...(state.settings.cuOptions || {}), startWait: false } });`
      );
      await wait(800);
      // a layout with the Ghost Car widget on the race screen
      const layout = await run(`
        const w = Object.assign(Widgets.newWidget('ghostcar', null, 10, 10), { opt: {} });
        const rec = await api.add('layouts', { name: 'QA ghost level', ratioW: 16, ratioH: 9, laneColors: [], widgets: [w] });
        return rec.id;`);
      await run(`
        window.qaSetup = await api.add('racesetups', { name: 'Club Night · Practice', sessionType: 'race', laps: 500, endRule: 'all', firstLap: 'count',
          lightsMin: 0, lightsMax: 0, layout: '${layout}', track: qaTrack.id, ghost: 'pacer', ghostLap: 4.5, ghostCar: 'device', ghostCu: 'cu', ghostLevel: 12, ghostLevelKnown: 'on' });`);

      // ======== the setup before any laps ========
      await openSetup();
      const empty = await text('#f-ghostAdvice');
      console.log('  setup, no laps:', empty);
      assert.match(empty, /No laps of the ghost on this track yet/);
      assert.equal(await run(`return document.querySelector('#f-ghostLevel').value;`), '12');
      await shot('setup-empty', ghostBox);
      await closeSetup();

      // ======== session 1: the ghost taught at level 12 (5.0 s a lap), the target 4.500 s ========
      await session('session 1, level 12', 12);
      await until(`return live.engine().events.filter(e => e.type === 'ghost-lap').length >= 2;`, 40000);
      await run(`const b = document.querySelector('[data-rc="fullscreen"]'); if (b) b.click();`);
      await wait(1200);
      const timing = await text('.lw-val > .gc');
      console.log('  widget, timing:', timing);
      assert.match(timing, /Pacer · ghost car 7 · level 12/);
      assert.match(timing, /Level 12 · timing it/);
      await shot('widget-collecting', '.lw:has(.gc)', 4);
      await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
      await until(`return !!document.querySelector('#rcghost .gl-notice');`, 60000);
      await wait(400);
      const notice = await text('#rcghost');
      const pill = await text('.rc-pill.gl-pill');
      console.log('  notice:', notice, '| pill:', pill, '| ghost laps:', await ghostLaps());
      assert.match(notice, /Ghost car: level 12 laps in 5\.0\d s, the target is 4\.50 s\. Program level 15 before the next session/);
      assert.match(pill, /Ghost 5\.0\d · level 12 → 15/);
      console.log('  status line:', await text('#msg'));
      await run(`scrollTo(0, 0);`);
      await shot('racecontrol', '#rcbar, #rcghost');
      await run(`const b = document.querySelector('[data-rc="fullscreen"]'); if (b) b.click();`);
      await wait(1200);
      const ready = await text('.lw-val > .gc');
      console.log('  widget, advice:', ready);
      assert.match(ready, /Last \(median\)/);
      assert.match(ready, /Level 12 → about 1\d\.\d % slow\s*Program 15/);
      await shot('widget', '.lw:has(.gc)', 4);
      await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
      await finish();
      const card = await text('#finishreview .gl-card');
      console.log('  card:', card);
      assert.match(
        card,
        /Ghost car · before the next session\s*Level 12 lapped in 5\.0\d s \(median of \d+ clean laps\); the target is 4\.50 s\. Program level 15/
      );
      await shot('review-card', '#finishreview .gl-card');
      await finalize();
      const kept = await run(`return (await api.getSettings()).ghostLevels[qaTrack.id];`);
      console.log('  kept for the track:', JSON.stringify(kept).slice(0, 300));
      assert.equal(kept.level, 12);
      assert.deepEqual(
        kept.levels.map((x: { level: number }) => x.level),
        [12]
      );
      await run(`state.settings = await api.getSettings();`);
      await openSetup();
      const rough = await text('#f-ghostAdvice');
      console.log('  setup, one level:', rough);
      assert.match(rough, /Program level 15\s*14 to 15\s*Rough/);
      await shot('setup-rough', ghostBox);

      // ======== the how-to window from the setup; "I've done it: level 15" fills the setup field ========
      await run(`document.querySelector('#f-ghostAdvice [data-ghosthow]').click();`);
      await until(`return !!document.querySelector('dialog.gl-dlg[open]');`, 5000);
      const how = await text('dialog.gl-dlg');
      console.log('  how-to:', how.slice(0, 300));
      assert.match(how, /Program the ghost car · level 15/);
      assert.match(how, /Press CODE twice/);
      assert.match(how, /Hold the trigger at level 15/);
      assert.match(how, /15 of 15/);
      await shot('howto', 'dialog.gl-dlg', 0);
      await run(`document.querySelector('dialog.gl-dlg [data-gldlg="done"]').click();`);
      await wait(500);
      assert.equal(await run(`return document.querySelector('#f-ghostLevel').value;`), '15', "I've done it: the level in the setup");
      await run(`document.querySelector('#frm').requestSubmit();`);
      await until(`return !document.querySelector('dialog[open] #frm');`, 10000).catch(() => closeSetup());
      await run(`qaSetup = (await api.list('racesetups')).find(x => x.id === qaSetup.id);`);
      assert.equal(Number(await run(`return qaSetup.ghostLevel;`)), 15, 'saved with the setup');

      // ======== session 2: taught at level 15 (4.0 s a lap) ========
      await session('session 2, level 15', 15);
      await until(`return !!document.querySelector('#rcghost .gl-notice');`, 60000);
      await run(`const b = document.querySelector('[data-rc="fullscreen"]'); if (b) b.click();`);
      await wait(1200);
      const good = await text('.lw-val > .gc');
      console.log('  widget, two levels:', good);
      assert.match(good, /Level 15 → about 1\d\.\d % fast\s*Program 1[34]/);
      await shot('widget-good', '.lw:has(.gc)', 4);
      await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
      await finish();
      await shot('review-card-good', '#finishreview .gl-card');
      await finalize();
      await run(`state.settings = await api.getSettings();`);
      await openSetup();
      const two = await text('#f-ghostAdvice');
      console.log('  setup, two levels:', two);
      assert.match(two, /Program level 1[34]\s*about 4\.\d\d s\s*Good/);
      assert.match(two, /Learned on Club circuit\s*level 12 5\.0\d s · \d+ laps\s*level 15 4\.0\d s · \d+ laps/);
      await shot('setup', ghostBox);

      // ======== session 3: Not sure (the ghost taught again, at 14) ========
      await run(`document.querySelector('[data-pick="ghostLevelKnown"]').click();`);
      await wait(400);
      assert.equal(await run(`return document.querySelector('#f-ghostLevelKnown').value;`), 'off');
      await run(`document.querySelector('#frm').requestSubmit();`);
      await until(`return !document.querySelector('dialog[open] #frm');`, 10000).catch(() => closeSetup());
      await run(`qaSetup = (await api.list('racesetups')).find(x => x.id === qaSetup.id);`);
      await session('session 3, level not known', 14);
      await until(`return !!document.querySelector('#rcghost .gl-notice');`, 60000);
      const unkPill = await text('.rc-pill.gl-pill');
      console.log('  pill, not known:', unkPill);
      assert.match(unkPill, /level \?/);
      await finish();
      await finalize();
      await run(`state.settings = await api.getSettings();`);
      await openSetup();
      const unk = await text('#f-ghostAdvice');
      console.log('  setup, not known:', unk);
      assert.match(unk, /About 1 level slower than now/);
      await shot('setup-unknown', ghostBox);
      await closeSetup();

      // the light theme: the setup box
      await run(`document.documentElement.dataset.theme = 'light';`);
      await openSetup();
      await shot('setup-unknown-light', ghostBox);
      await closeSetup();
      await run(`document.documentElement.dataset.theme = state.settings.theme || 'dark';`);

      await run(`await Devices.get('carrera').close(); await setTimingHw('none');`);
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('GHOST SPEED LEVEL SHOTS PASSED');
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
