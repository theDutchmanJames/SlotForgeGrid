// SlotForge Grid: the settings that moved or changed in round 4b of the race review (docs/previews/race-review-controls.html, sections 9 to 13), in
// the real app, dark and light:
//   track-<device>          the track form, Lap timing: "Laps in the pit lane (oXigen)" with oXigen, not with the others
//   setup-<section>-<device>  a new race setup: a car that joins (The race), the pace speed (Start and flags), Car control's default, "Under red
//                           the Control Unit" on Carrera
//   settings-oxigen         App Settings › Timing Hardware › oXigen, Race settings: without the pit rule and the pace
//   check-track             the check on Home: a track that does not count laps in the pit lane meets fuel stops
//   race-pace               an oXigen race under yellow: Race Control's pace and the Pace widget follow the setup
//   red-default             a default Carrera race on the virtual Control Unit through a pause, a red flag and their restarts
//   sectors-<theme>-<device>  the sector widgets in every widget theme, on oXigen (no sectors) and on Carrera (three)
//   editor-<device>         the Layout Editor's note on a Sector widget
// Screenshots go to SF_QA_OUT (else .tmp-test/round4b). SF_QA_ONLY: a word of the parts to run (forms, race, sectors). Off-screen only:
//   NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron tools/qa/race-review-4b-electron.cts
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/round4b'),
  only = process.env.SF_QA_ONLY || '';
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/round4b-app-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 900000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const shot = async (name: string) => {
      await wait(350);
      fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
      console.log('  shot', name);
    };
    const until = async (code: string, ms = 30000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await run(code)) return true;
        await wait(200);
      }
      return false;
    };
    const mode = (m: 'dark' | 'light') => run(`state.settings.theme = '${m}'; applyTheme();`);
    const both = async (name: string, before?: () => Promise<unknown>) => {
      for (const m of ['dark', 'light'] as const) {
        await mode(m);
        if (before) await before();
        await shot(`${name}-${m}`);
      }
      await mode('dark');
    };
    const hw = async (d: string) => {
      await run(
        `await setTimingHw('${d}'); state.settings = await api.setSettings({ cuOptions: { ...(state.settings.cuOptions || {}), startWait: false } });`
      );
    };
    const toField = (key: string) =>
      run(
        `const f = [...document.querySelectorAll('#dlg [data-key="${key}"]')].find(e => e.offsetParent); if (!f) return false; f.scrollIntoView({ block: 'center' }); return true;`
      );
    const close = () => run(`const d = document.getElementById('dlg'); if (d && d.open) d.close();`);
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message+' @ '+String(e.error && e.error.stack).slice(0,300)));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      await run(`await api.setSettings({ setupGuide: 'skipped' }); state.settings = await api.getSettings();
        window.qaTrack = await api.add('tracks', { name: 'Garage oval', lanes: 2, cars: 6, length: 12, oxPitLaps: 'none' });
        window.qaDrivers = []; for (const n of ['Anna', 'Ben', 'Cleo']) qaDrivers.push(await api.add('drivers', { name: n }));
        window.qaFuel = await api.add('fuelrules', { name: 'Club fuel', tank: 10, perLap: 1, rate: 2, empty: 'warn' });`);
      await mode('dark');
      // ---------------------------------------------------------------- the forms
      if (!only || 'forms'.includes(only)) {
        for (const d of ['oxigen', 'carrera', 'arcpro']) {
          await hw(d);
          await run(`state.tab = 'database'; state.sub = 'tracks'; await render(); openForm('tracks', qaTrack);`);
          await wait(500);
          assert.equal(await toField('oxPitLaps'), d === 'oxigen', 'the pit-lane rule on the track: ' + d);
          if (d === 'oxigen') {
            assert.equal(await run(`return document.querySelector('#dlg [data-key="oxPitLaps"] .on').textContent.trim();`), 'Do not count');
            await both('track-' + d, () => toField('oxPitLaps'));
            // a track of the setup guide has no rule of its own: the form shows what the race does
            await close();
            await run(`openForm('tracks', { ...qaTrack, oxPitLaps: undefined });`);
            await wait(300);
            assert.equal(
              await run(`return document.querySelector('#dlg [data-key="oxPitLaps"] .on').textContent.trim();`),
              'Count at the pit entry'
            );
            // the choice is taken by a click, and saved
            await run(
              `[...document.querySelectorAll('#dlg [data-key="oxPitLaps"] button')].find(b => /exit/.test(b.textContent)).click();`
            );
            await wait(200);
            assert.equal(await run(`return document.getElementById('f-oxPitLaps').value;`), 'exit');
          } else {
            await toField('deslotTime');
            await shot('track-' + d + '-dark');
          }
          await close();
          // a new race setup
          await run(
            `state.tab = 'setup'; state.setupSub = 'racesetups'; await render(); openForm('racesetups', null, { track: qaTrack.id });`
          );
          await wait(700);
          assert.equal(await toField('cuJoin'), true);
          await both('setup-join-' + d, () => toField('cuJoin'));
          assert.equal(
            await run(`return document.getElementById('f-carControl').value;`),
            d === 'carrera' ? 'off' : 'on',
            'Car control: ' + d
          );
          assert.equal(await run(`return document.getElementById('f-cuRed').value;`), 'start');
          if (d !== 'carrera') await both('setup-carcontrol-' + d, () => toField('carControl'));
          assert.equal(await toField('oxYellowPace'), d === 'oxigen');
          if (d === 'oxigen') await both('setup-yellow-' + d, () => toField('oxYellowPace'));
          if (d === 'carrera') {
            await both('setup-red-' + d, () => toField('cuRed'));
            await both('setup-flags-' + d, () => toField('cuFlagsNote'));
          }
          await close();
        }
        // App Settings › Timing Hardware › oXigen
        await hw('oxigen');
        await run(`state.tab = 'settings'; state.settingsSub = 'hardware'; state.hwSub = 'oxigen'; await render();`);
        await wait(600);
        await run(
          `const b = [...document.querySelectorAll('button,a')].find(b => b.offsetParent && /^\\s*Race settings/.test(b.textContent)); if (!b) throw Error('no race settings'); b.click();`
        );
        await wait(400);
        assert.equal(await run(`return !!(document.getElementById('ox-pit') || document.getElementById('ox-pace'));`), false, 'moved away');
        await both('settings-oxigen');
        // the check on Home
        await run(`window.qaSetup = await api.add('racesetups', { ...SetupWizard.setupRecord(state.schema, qaTrack.id), name: 'Club race', laps: 30, fuelRules: qaFuel.id, serviceStop: 'on' });
          await api.setSettings({ lastSetupId: qaSetup.id }); state.settings = await api.getSettings(); homeLists = null; state.tab = 'home'; await render();`);
        await wait(900);
        await run(
          `const b = document.querySelector('[data-open-status]') || document.getElementById('mb-st'); if (!b) throw Error('no check'); b.click();`
        );
        await wait(500);
        assert(
          await run(`return /Every pit stop costs a lap in this race/.test(document.getElementById('mb-status').textContent);`),
          'the check says it'
        );
        await both('check-track', async () =>
          run(`if (!document.getElementById('mb-status')) document.querySelector('[data-open-status],#mb-st').click();`)
        );
        await run(`[...document.querySelectorAll('#mb-status button')].find(b => /Open Tracks/.test(b.textContent)).click();`);
        await wait(500);
        assert.equal(await run(`return state.tab + '/' + state.sub;`), 'database/tracks', 'its button opens the tracks');
      }
      const race = async (setup: string, rows = 3) => {
        await run(`if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
          state.race = { setup: ${setup}, track: qaTrack, rows: qaDrivers.slice(0, ${rows}).map(d => ({ driverId: d.id, carId: '' })) };
          state.tab = 'race'; await render(); live.actions.start();`);
        assert(await until(`return live.phase === 'running';`, 40000), 'the race runs');
      };
      const over = async () => {
        await run(`if (live && ['running', 'paused', 'between'].includes(live.phase)) await live.actions.stop(true);`);
        assert(await until(`return ['review', 'finished'].includes(live.phase);`, 10000), 'the race is over');
      };
      const leave = async () => {
        await over();
        await run(`if (live.phase === 'review') live.actions.finalize();`);
        await until(`return !live || !live.alive || live.phase === 'finished';`, 15000);
        await wait(700);
        await run(`if (live && live.leave) { live.leave(); live.alive = false; } state.race = null; state.tab = 'home'; await render();`);
      };
      // ---------------------------------------------------------------- the races
      if (!only || 'race'.includes(only)) {
        await run(`await Devices.get('oxigen').useVirtual();`);
        await wait(1500);
        await hw('oxigen');
        await run(`const W = Widgets, w = (t, x, y, ww, h, o = {}) => Object.assign(W.newWidget(t, null, x, y), { w: ww, h, opt: o });
          window.qaPace = await api.add('layouts', { name: 'QA pace', ratioW: 16, ratioH: 9, laneColors: [], widgets: [w('ghostcar', 20, 20, 480, 260, { car: 'pace' }), w('leaderboard', 520, 20, 460, 500)] });`);
        await race(
          `{ ...SetupWizard.setupRecord(state.schema, qaTrack.id), name: 'Pace 40', laps: 60, oxYellowPace: 40, lightsMin: 0, lightsMax: 0, layout: qaPace.id }`
        );
        assert.equal(await run(`return oxLink().tx.pit;`), 'none', "the track's pit-lane rule goes to the dongle");
        await wait(1500);
        await run(`live.actions.yellow();`);
        assert(await until(`return oxLink().tx.maxSpeed === 102;`, 5000), '40 % of the maximum');
        await wait(800);
        await both('race-pace');
        await run(`live.actions.yellow();`);
        await leave();
        await run(`await Devices.get('oxigen').close();`);
        // a default race on the virtual Control Unit
        await run(`await Devices.get('carrera').useVirtual();`);
        await wait(2000);
        await hw('carrera');
        await run(`CarreraUi.sim.setCars([1, 2, 3].map((address, i) => ({ address, lapMs: 2600 + i * 200, noise: 60 })));`);
        await race(`{ ...SetupWizard.setupRecord(state.schema, qaTrack.id), name: 'Default race', laps: 200 }`);
        const start = () => run(`return CarreraUi.link.status.start;`);
        const laps = () => run(`return live.engine().cars.reduce((n, c) => n + c.laps.length, 0);`);
        for (const [how, stop, go] of [
          ['pause', 'pause', 'pause'],
          ['red', 'red', 'red'],
          ['red-space', 'red', 'pause']
        ]) {
          assert(
            await until(`return live.phase === 'running' && CarreraUi.link.status.start === 0;`, 20000),
            how + ': the race runs, the cars have power'
          );
          const before = await laps();
          assert(
            await until(`return live.engine().cars.reduce((n, c) => n + c.laps.length, 0) > ${before};`, 15000),
            how + ': laps come in'
          );
          await run(`live.actions.${stop}();`);
          assert(await until(`return CarreraUi.link.status.start === 1;`, 8000), how + ': all red, every car held');
          await wait(300);
          const held = await laps();
          await wait(3500);
          assert.equal(await laps(), held, how + ': no lap while held');
          assert.equal(await run(`return live.phase;`), 'paused');
          assert.equal(await run(`return live.device.paceOut();`), false, how + ': no pace car');
          if (how !== 'red-space') await both('red-default-' + how);
          const clock = await run(`return live.engine().elapsed(performance.now());`);
          await run(`live.actions.${go}();`);
          assert(await until(`return CarreraUi.link.status.start > 1;`, 8000), how + ': its lights run');
          assert.equal(await run(`return live.phase;`), 'countdown');
          assert(Math.abs((await run(`return live.engine().elapsed(performance.now());`)) - clock) < 50, 'the race clock waits');
          assert(await until(`return live.phase === 'running';`, 20000), how + ': the race goes on at the GO');
          console.log('  default race:', how, 'held at', held, 'laps, start', await start());
        }
        // stopped under red: held, and the screen says how to drive them in; leaving gives the power back
        await run(`live.actions.red();`);
        assert(await until(`return CarreraUi.link.status.start === 1;`, 8000));
        await run(`await live.actions.stop(true);`);
        assert(await until(`return ['review', 'finished'].includes(live.phase);`, 8000), 'the race is over');
        await wait(600);
        assert.equal(await start(), 1, 'the cars stay held');
        assert(await run(`return /The cars still stand at all red/.test(document.body.textContent);`), 'the final check says so');
        await both('red-default-stopped');
        await leave();
        assert(await until(`return CarreraUi.link.status.start === 0;`, 5000), 'left: the power is back');
        await run(`await Devices.get('carrera').close();`);
      }
      // ---------------------------------------------------------------- the sector widgets
      if (!only || 'sectors'.includes(only)) {
        const themes = await run(`return WidgetThemes.THEMES.map(t => t[0]);`);
        const layout = (theme: string) =>
          run(`const W = Widgets, w = (t, x, y, ww, h, lane, o = {}) => Object.assign(W.newWidget(t, lane, x, y), { w: ww, h, opt: { ...(W.newWidget(t, lane, 0, 0).opt || {}), ...o } });
            const widgets = [
              w('sector', 10, 10, 220, 100, 0, { sector: 2 }), w('bestsector', 240, 10, 220, 100, 1, { sector: 2 }), w('lastlap', 470, 10, 220, 100, 0),
              w('sector', 700, 10, 120, 60, 2, { sector: 1 }), w('sector', 830, 10, 160, 200, 2, { sector: 3 }),
              w('aiosectors', 10, 120, 440, 190, 0), w('aiobestsectors', 10, 320, 440, 230, 1), w('aiosectortower', 460, 230, 530, 320, null),
              w('aiodriver', 460, 120, 360, 100, 0, { cell1: 'ideal' })];
            widgets.forEach(x => { if (['sector', 'bestsector', 'lastlap'].includes(x.type)) x.showTitle = true; });
            return (await api.add('layouts', { name: 'QA ${theme || 'classic'}', ratioW: 16, ratioH: 9, laneColors: [], widgets, widgetTheme: '${theme}' })).id;`);
        win.setContentSize(1600, 960);
        for (const d of ['oxigen', 'carrera']) {
          await run(`await Devices.get('${d}').useVirtual();`);
          await wait(2000);
          await hw(d);
          if (d === 'carrera')
            await run(`CarreraUi.sim.setCars([1, 2, 3].map((address, i) => ({ address, lapMs: 2600 + i * 200, noise: 160 })));`);
          for (const t of themes) {
            await race(
              `{ ...SetupWizard.setupRecord(state.schema, qaTrack.id), name: 'Sectors', laps: 200, lightsMin: 0, lightsMax: 0, layout: '${await layout(t)}' }`
            );
            assert(await until(`return live.engine().cars.every(c => c.laps.length >= 2);`, 60000), 'laps');
            await run(`const b = document.querySelector('[data-rc="fullscreen"]'); if (b) b.click();`);
            await wait(1000);
            const single = await run(
              `return live.nodes.filter(n => ['sector', 'bestsector'].includes(n.w.type)).map(n => n.el.textContent.trim());`
            );
            assert(
              single.every((x: string) => (d === 'oxigen' ? /No sectors$/.test(x) : !/No sectors/.test(x))),
              t + ' ' + d + ': ' + single
            );
            await shot(`sectors-${t || 'classic'}-${d}`);
            await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
            await leave();
          }
          // the Layout Editor
          for (const m of ['dark', 'light'] as const) {
            await mode(m);
            for (const [k, name] of [
              [0, 'sector'],
              [6, 'card']
            ] as [number, string][]) {
              await run(`const L = (await api.list('layouts')).find(l => l.name === 'QA classic');
                const draft = JSON.parse(JSON.stringify(L)); delete draft.id; draft.guides = { v: [], h: [] };
                state.tab = 'custom'; state.customSub = 'layouts'; state.sideOpen = new Set(['opts']); state.sideSubs = { open: {}, more: new Set() };
                state.editing = { id: null, draft, sel: [draft.widgets[${k}]], snap: false, dirty: false, drivers: [], cars: [], teams: [], customWidgets: [], imageSets: [], rowDesigns: [], chartDesigns: [] };
                await render();`);
              await wait(700);
              assert.equal(
                await run(`return !!document.querySelector('#side .ed-secnote');`),
                d === 'oxigen',
                'the note in the editor: ' + d
              );
              await run(`const n = document.querySelector('#side .ed-secnote'); if (n) n.scrollIntoView({ block: 'center' });`);
              await shot(`editor-${name}-${d}-${m}`);
            }
          }
          await run(
            `editorLeave(); state.tab = 'home'; await render(); state.settings.theme = 'dark'; applyTheme(); await Devices.get('${d}').close();`
          );
        }
      }
      assert.equal(await run(`return /hardware test/i.test(document.body.textContent);`), false, 'no hardware-test words');
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('RACE REVIEW 4B PASSED');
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
