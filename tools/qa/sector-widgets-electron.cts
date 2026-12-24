// SlotForge Grid 1.1.2: the sector widgets and the Timing Colours in the real app (docs/previews/sector-widgets.html, 3A and 4A). Screenshots:
//   sectors-classic       a Carrera race on the virtual Control Unit (two Check Lanes: three sectors): Sector Bar, Best Sectors, Sector Tower
//                         and the Sectors folder (Sector 2, Best S3) in the Classic theme
//   sectors-nightrace     the same race layout in Night Race
//   sectors-carrera62     the built-in Carrera 6+2 layout (no layout of its own): the Sector Bar below the ghost and pace car rows
//   timing-colours        the Layout Editor: Widget Settings › Timing Colours set to My colours, the cards in those colours (the editor's
//                         sample race has four sectors)
//   sectors-none          an oXigen race (no sector times): the cards' one-line note
//   sectors-12            the same oXigen race with 12 sectors put on its cars by the check (oXigen never sets them): the narrow tiles and
//                         the smaller tower times
// Screenshots go to SF_QA_OUT (else .tmp-test/sector-widgets-shots). Off-screen only:
//   NODE_OPTIONS="--require <worktree>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron tools/qa/sector-widgets-electron.cts
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/sector-widgets-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/sector-widgets-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 360000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const shot = async (name: string) => {
      await wait(400);
      fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
      console.log('  shot', name);
    };
    const until = async (code: string, ms = 30000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await run(code)) return true;
        await wait(250);
      }
      return false;
    };
    // a race of the four drivers on the track with this layout ('' the built-in one); it runs until every car has `laps` laps
    const race = async (name: string, layout: string, laps: number) => {
      await run(`
        if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
        state.race = { setup: { name: '${name}', sessionType: 'race', laps: 60, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0, layout: '${layout}' },
          track: qaTrack, rows: qaDrivers.map(d => ({ driverId: d.id, carId: '' })) };
        state.tab = 'race';
        await render();
        live.actions.start();`);
      assert(await until(`return live.phase === 'running';`, 30000), name + ': the race runs');
      if (laps)
        assert(await until(`return live.engine().cars.every(c => c.laps.length >= ${laps});`, 90000), name + ': every car has laps');
    };
    const finish = async () => {
      await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
      await run(`live.actions.stop(true);`);
      await until(`return live.phase === 'review';`, 10000);
      await run(`live.actions.finalize();`);
      await until(`return !live || !live.alive || live.phase === 'finished';`, 15000);
      await wait(800);
      await run(`if (live && live.leave) { live.leave(); live.alive = false; } state.race = null; state.tab = 'home'; await render();`);
    };
    const fullscreen = async () => {
      await run(`const b = document.querySelector('[data-rc="fullscreen"]'); if (b) b.click();`);
      await wait(1500);
    };
    // what the race screen draws of the sector widgets
    const cards = () =>
      run(`const top = e => { const r = e.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0)) return false;
          const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!at && at.closest('.lw') === e.closest('.lw'); };
        const q = s => [...document.querySelectorAll(s)].filter(top);
        return { tiles: q('.aio-sector').filter(e => /S\\d+$/.test(e.querySelector('small').textContent)).length, cells: q('.aio-sec-c').length, notes: q('.aio-sec-none').length, run: q('.aio-tc-run').length,
          kinds: [...new Set(q('.aio-sector,.aio-sec-c').map(e => [...e.classList].find(c => c.startsWith('aio-tc-'))))].sort(),
          single: ['sector', 'bestsector'].map(t => { const n = live.nodes.find(n => n.w.type === t && top(n.el)) || live.nodes.find(n => n.w.type === t); return n ? n.el.textContent.trim() : null; }),
          heads: q('.aio-ro strong').map(e => e.textContent),
          roundels: q('.aio-box .car-roundel').length };`);
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1600, 960);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message+' @ '+String(e.error && e.error.stack).slice(0,400)));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      await run(`
        window.qaDrivers = [];
        for (const n of ['Anna', 'Ben', 'Cleo', 'Dirk']) qaDrivers.push(await api.add('drivers', { name: n }));
        window.qaTrack = await api.add('tracks', { name: 'Carrera QA', lanes: 2, cars: 6, length: 12 });
        await Devices.get('carrera').useVirtual();`);
      await wait(2000);
      await run(
        `await setTimingHw('carrera'); state.settings = await api.setSettings({ cuOptions: { ...(state.settings.cuOptions || {}), startWait: false } }); CarreraUi.sim.setCars([1, 2, 3, 4].map((address, i) => ({ address, lapMs: 4800 + i * 260, noise: 260 })));`
      );
      // the layout: the three cards and the Sectors folder
      const layoutOf = (theme: string) =>
        run(`
        const W = Widgets, w = (t, x, y, ww, h, lane, o = {}) => Object.assign(W.newWidget(t, lane, x, y), { w: ww, h, opt: o });
        const widgets = [
          w('aiosectors', 10, 10, 440, 170, 0), w('aiobestsectors', 10, 190, 440, 230, 1), w('aiosectortower', 460, 10, 530, 330, null),
          w('sector', 460, 350, 170, 90, 0, { sector: 2 }), w('bestsector', 640, 350, 170, 90, 2, { sector: 3 }),
          w('aiosectors', 10, 430, 440, 122, 3)];
        widgets.filter(x => ['sector', 'bestsector'].includes(x.type)).forEach(x => { x.showTitle = true; });
        const rec = await api.add('layouts', { name: 'QA sectors ${theme}', ratioW: 16, ratioH: 9, laneColors: [], widgets, widgetTheme: '${theme}' });
        return rec.id;`);
      // ---- a Carrera race, Classic ----
      await race('Club night', await layoutOf(''), 3);
      await fullscreen();
      await shot('sectors-classic');
      let c = await cards();
      console.log('  classic:', JSON.stringify(c));
      assert.equal(c.notes, 0, 'sector times: no note');
      assert.equal(c.tiles, 9, 'three tiles on each of the three per-car cards (3 sectors: two Check Lanes)');
      assert.equal(c.cells, 3 * 4, 'the tower: three columns for each of the four cars');
      assert(
        c.kinds.filter((k: string) => ['aio-tc-best', 'aio-tc-pb', 'aio-tc-slow'].includes(k)).length >= 2,
        'coloured chips: ' + c.kinds
      );
      assert(
        c.single.every((x: string | null) => x && /\d\.\d{3}/.test(x)),
        'the single widgets have times: ' + c.single
      );
      assert(
        ['Anna', 'Ben', 'Dirk'].every((n, k) => c.heads[k] === n),
        'cars by number and driver: ' + c.heads
      );
      assert(c.roundels >= 3 + 4, 'car roundels on the cards and in the tower');
      assert.deepEqual(
        c.single.map((x: string) => x.replace(/\d\.\d{3}$/, '')),
        ['Sector 2', 'Best S3'],
        'the single widgets name their sector'
      );
      await finish();
      // ---- the same in Night Race ----
      await race('Night race', await layoutOf('nightrace'), 2);
      await fullscreen();
      await shot('sectors-nightrace');
      c = await cards();
      assert.equal(c.notes, 0);
      assert(await run(`return !!document.querySelector('.lw.wt-nightrace .aio-sector');`), 'the Night Race theme');
      await finish();
      // ---- the built-in Carrera 6+2 layout ----
      await race('Built-in', '', 2);
      await fullscreen();
      await shot('sectors-carrera62');
      assert(
        await run(`return !!document.querySelector('.aio-box[data-aio=aiosectors] .aio-sector');`),
        'Carrera 6+2 has the Sector Bar, with sectors'
      );
      await finish();
      // ---- Timing Colours: My colours in the Layout Editor ----
      await run(`
        const L = (await api.list('layouts')).find(l => l.name === 'QA sectors ');
        const draft = JSON.parse(JSON.stringify(L)); delete draft.id; draft.name = 'QA My colours'; draft.guides = draft.guides || { v: [], h: [] };
        state.tab = 'custom'; state.customSub = 'layouts'; state.sideOpen = new Set(['status']); state.sideSubs = { open: { status: 'Lap time colours' }, more: new Set() };
        state.editing = { id: null, draft, sel: [draft.widgets[0]], snap: false, dirty: true, drivers: [], cars: [], teams: [], customWidgets: [], imageSets: [], rowDesigns: [], chartDesigns: [] };
        await render();`);
      await wait(800);
      const set = (key: string, value: string) =>
        run(`const el = document.querySelector('#side [data-key="${key}"]'); if (!el) throw Error('no setting ${key}');
          el.value = '${value}'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));`);
      assert(await run(`return !!document.querySelector('[data-sub="status|Lap time colours"]');`), 'the Lap time colours subject');
      assert(
        await run(
          `const g = [...document.querySelectorAll('.ws-sub')].map(s => s.dataset.sub); return g.indexOf('status|Lap time colours') === g.indexOf('status|Flash at every lap') + 1;`
        ),
        'after Flash at every lap'
      );
      // the whole layout's colours: select every widget first
      await run(`state.editing.sel = state.editing.draft.widgets.slice(); await render();`);
      await wait(500);
      await set('tcSource', 'custom');
      await wait(500);
      assert.equal(
        await run(`return document.querySelectorAll('[data-sub="status|Lap time colours"] input[type=color]').length;`),
        4,
        'four pickers'
      );
      await set('tcBestColor', '#ff2d95');
      await set('tcPbColor', '#00c2ff');
      await set('tcSlowColor', '#ff8a1f');
      await wait(400);
      await run(`const s = document.querySelector('[data-sub="status|Lap time colours"]'); if (s) s.scrollIntoView({ block: 'start' });`);
      await wait(800);
      await shot('timing-colours');
      const own = await run(
        `const el = document.querySelector('.lw .aio-tc-best'); return el ? getComputedStyle(el).backgroundColor : '';`
      );
      assert.equal(own, 'rgb(255, 45, 149)', 'the cards take My colours');
      // (the editor's own redraw after the last change first; then leave it as its Layouts button does)
      await wait(1500);
      await run(`editorLeave(); state.tab = 'home'; await render();`);
      await wait(500);
      // ---- oXigen: no sector times ----
      await run(`await Devices.get('carrera').close(); await Devices.get('oxigen').useVirtual();`);
      await wait(2500);
      await run(`await setTimingHw('oxigen');`);
      await race('oXigen', await layoutOf(''), 1);
      await fullscreen();
      await shot('sectors-none');
      c = await cards();
      assert.equal(c.notes, 4, 'the four cards say sector times need Check Lanes');
      assert.equal(c.tiles + c.cells, 0, 'no empty tiles');
      assert.deepEqual(c.single, ['Sector 2No sectors', 'Best S3No sectors'], 'the single widgets say why they are empty');
      assert(await run(`return /oXigen has no sectors: sector times need Carrera Check Lanes/.test(document.body.textContent);`));
      // 12 sectors put on the cars (the layout check: narrow tiles, smaller tower times)
      await run(`live.engine().cars.forEach((c, i) => { const best = Array.from({ length: 12 }, (_, k) => 400 + k * 7 + i * 3);
          c.splits = { n: 12, cur: best.map((x, k) => (k < 5 + i ? x + (k % 3) * 9 : null)), last: best.map((x, k) => (k === 6 && i === 1 ? null : x + (k % 2) * 11)), best, theo: best.reduce((a, b) => a + b, 0), laps: 3, run: null }; });`);
      await wait(1500);
      await shot('sectors-12');
      c = await cards();
      assert.equal(c.tiles, 3 * 12, '12 tiles on each per-car card');
      assert(
        await run(
          `return !!document.querySelector('.aio-sec-tower.aio-sec-dense') && new Set([...document.querySelectorAll('.fullview .aio-box[data-aio=aiosectors]')[0].querySelectorAll('.aio-sector')].map(e => Math.round(e.getBoundingClientRect().top))).size >= 2;`
        ),
        'the tiles on two rows, dense tower'
      );
      await finish();
      await run(`await Devices.get('oxigen').close(); await setTimingHw('none');`);
      assert.equal(await run(`return /hardware test/i.test(document.body.textContent);`), false, 'no hardware-test words');
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('SECTOR WIDGETS PASSED');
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
