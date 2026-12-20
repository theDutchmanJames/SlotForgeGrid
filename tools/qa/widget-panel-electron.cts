// The settings panel of the Layout Editor and Copy / Paste the look in the real app: a Sector Bar that follows the leader, a Leaderboard, the
// Fuel Level and Speed Limits. Every folder opens, every option of the widget is in the panel, a change is drawn at once, and the look of one
// widget goes to another. A layout that still has removed widgets keeps them. Screenshots in SF_QA_OUT (else .tmp-test/widget-panel).
// Off-screen only: NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron
// tools/qa/widget-panel-electron.cts
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/widget-panel');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/widget-panel-app-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 180000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const shot = async (name: string) => {
      await wait(400);
      fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
    };
    // selects one widget and opens a folder with one subject
    const open = async (type: string, folder: string, sub: string) => {
      await run(`state.editing.sel = [state.editing.draft.widgets.find(w => w.type === '${type}')]; await render();`);
      await wait(300);
      // (as a click on the two lines does)
      await run(`const f = document.querySelector('#side .sidegroup[data-side="${folder}"]'); f.open = true; await new Promise(r => setTimeout(r, 150));
        const s = document.querySelector('[data-sub="${folder}|${sub}"]'); if (s) s.open = true;`);
      await wait(500);
      assert(await run(`return !!document.querySelector('[data-sub="${folder}|${sub}"][open]');`), `${type}: ${folder}, ${sub} is open`);
    };
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1500, 1000);
      await wait(1000);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message+' '+String(e.error&&e.error.stack).slice(0,300)));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      await run(`
        const w = (t, x, y, ww, h, lane, o = {}) => { const g = Widgets.newWidget(t, lane, x, y); return Object.assign(g, { w: ww, h, opt: { ...g.opt, ...o } }); };
        const gone = ['aioresults', 'startgrid', 'lapvalidity', 'ideallap'].map(type => ({ id: 'gone-' + type, type, lane: 0, x: 0, y: 0, w: 100, h: 60 }));
        const rec = await api.add('layouts', { name: 'QA panel', ratioW: 16, ratioH: 9, laneColors: [], widgetTheme: '', widgets: [
          w('leaderboard', 10, 10, 560, 300, null), w('aiosectors', 580, 10, 410, 170, 0, { follow: 'leader' }), w('fuel', 580, 190, 200, 120, 0), w('fuel', 790, 190, 200, 120, 1),
          w('speedlimits', 10, 320, 400, 230, null), w('aiolane', 420, 320, 340, 175, 2), ...gone] });
        state.settings = { ...state.settings, setupGuide: 'skipped' }; state.tab = 'custom'; state.customSub = 'layouts'; await render();
        window.qaId = rec.id;`);
      await wait(800);
      await run(`document.querySelector('[data-edit="' + qaId + '"]').click();`);
      await wait(1500);
      assert.equal(await run(`return state.editing.draft.widgets.length;`), 6, 'the removed widgets are not on the page');
      assert.equal(await run(`return state.editing.unknown.length;`), 4, 'they are kept for the save');

      // every option of every widget of the page has its control in the panel
      const lost = await run(`
        const out = [];
        state.sideOpen = new Set(['opts']);
        for (const w of state.editing.draft.widgets) {
          state.editing.sel = [w]; await render();
          for (const o of Widgets.def(w.type).options || []) if (o.type !== 'note' && (!o.show || o.show(w.opt || {})) && !document.querySelector('#side [data-opt="' + o.key + '"]')) out.push(w.type + '.' + o.key);
        }
        return out;`);
      assert.deepEqual(
        lost.filter((k: string) => !/^leaderboard\.(scale|gaps|fill)$/.test(k)), // (only with a row design)
        [],
        'no option is lost'
      );

      await open('aiosectors', 'opts', 'Which car');
      await shot('1-sector-bar');
      const car = () =>
        run(
          `return document.querySelector('#e-canvas [data-aio=aiosectors] .car-roundel, .canvas [data-aio=aiosectors] .car-roundel')?.dataset.car;`
        );
      assert(await car(), 'the card names its car');
      await run(
        `const s = document.querySelector('#o-follow'); s.value = 'lane'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true }));`
      );
      await wait(500);
      assert.equal(await run(`return state.editing.draft.widgets.find(w => w.type === 'aiosectors').opt.follow;`), 'lane');
      assert.match(
        await run(`return document.querySelector('[data-sub="opts|Which car"] .sub-s').textContent;`),
        /Its own car/,
        'the line says it'
      );
      await run(
        `const s = document.querySelector('#o-follow'); s.value = 'leader'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true }));`
      );

      await open('leaderboard', 'opts', 'Timing hardware');
      await shot('2-leaderboard');
      await open('leaderboard', 'opts', 'Driver');
      await shot('2-leaderboard-driver');
      await open('fuel', 'opts', 'Figure');
      await shot('3-fuel');
      await open('speedlimits', 'frame', 'Background');
      await shot('4-speed-limits');

      // Copy and Paste the look: from the first Fuel Level to the second, and to the Car Card
      await run(`const f = state.editing.draft.widgets.find(w => w.type === 'fuel');
        Object.assign(f, { theme: 'heritage', glow: { border: true }, fonts: { value: 'Courier Prime' }, opt: { ...f.opt, valuePlacement: 'after' } });
        f.appearance = { ...(f.appearance || {}), border: 'custom', borderColor: '#ff2d95', borderWidth: 4 };`);
      await open('fuel', 'advanced', 'Copy to other widgets');
      await shot('5-copy-the-look');
      const press = (label: string) =>
        run(`[...document.querySelectorAll('#side button')].find(b => b.textContent.trim() === '${label}').click();`);
      await press('Copy the look');
      await wait(300);
      await run(
        `const f = state.editing.draft.widgets.filter(w => w.type === 'fuel')[1]; state.editing.sel = [f, state.editing.draft.widgets.find(w => w.type === 'aiolane')]; await render();`
      );
      await wait(400);
      await press('Paste the look');
      await wait(700);
      const pasted = await run(
        `const l = state.editing.draft.widgets, f = l.filter(w => w.type === 'fuel')[1], c = l.find(w => w.type === 'aiolane'); return [f, c].map(w => [w.type, w.theme, w.appearance.borderColor, !!w.glow.border, w.lane, w.w]);`
      );
      assert.deepEqual(
        pasted,
        [
          ['fuel', 'heritage', '#ff2d95', true, 1, 200],
          ['aiolane', 'heritage', '#ff2d95', true, 2, 340]
        ],
        'the look went along, the car and the size stay'
      );
      await shot('6-paste-the-look');

      // saving writes the removed widgets back
      await run(`document.getElementById('e-save').click();`);
      await wait(1200);
      const kept = await run(
        `return (await api.list('layouts')).find(l => l.id === qaId) && (await api.getRecord('layouts', qaId)).widgets.map(w => w.type);`
      );
      for (const t of ['aioresults', 'startgrid', 'lapvalidity', 'ideallap']) assert(kept.includes(t), t + ' is still in the saved layout');
      assert.equal(kept.length, 10);
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('WIDGET PANEL PASSED');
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
