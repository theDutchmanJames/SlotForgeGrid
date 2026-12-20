// The settings panel of the Layout Editor and Copy / Paste the look in the real app: a Sector Bar that follows the leader, a Leaderboard, the
// Fuel Level and Speed Limits. Every folder opens, every option of the widget is in the panel, a change is drawn at once, and the look of one
// widget goes to another, also as a saved style: copied, linked, updated, exported and imported in another layout. A layout that still has removed widgets keeps them. Screenshots in SF_QA_OUT (else .tmp-test/widget-panel).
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
setTimeout(() => app.exit(2), 300000).unref();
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
    // Fuel Level and Tyre Life in every combination, drawn by the editor: no warning at a size with room, the value on its side of the bar, the bar
    // thick enough to read, nothing over the slanted side; and the warning where it really is too small
    let drawnGauges = 0;
    const gauges = async () => {
      const faults: string[] = [];
      for (const theme of ['classic', 'endurance', 'nightrace', 'heritage', 'grandprix'])
        for (const [size, w, h] of [
          ['large', 230, 110],
          ['small', 160, 58],
          ['tiny', 34, 16]
        ] as const) {
          const list: string[] = await run(`
            const ed = state.editing, keep = [ed.draft.widgets, ed.sel], made = [];
            const add = (type, name, opt, slant) => { const g = Widgets.newWidget(type, made.length % 4, 0, 0), k = made.length, cols = Math.floor(1000 / ${w + 8});
              made.push(Object.assign(g, { x: (k % cols) * ${w + 8}, y: (Math.floor(k / cols) * ${h + 6}) % 450, w: ${w}, h: ${h}, theme: '${theme}', slant, opt: { ...g.opt, ...opt }, qa: name + ' ' + slant })); };
            for (const slant of ['none', 'left', 'right', 'both'])
              for (const place of ['overlay', 'before', 'after', 'above']) {
                add('fuel', 'fuel ' + place, { valuePlacement: place }, slant);
                if ('${theme}' === 'classic') for (const barStyle of ['digital', 'scale']) add('fuel', 'fuel ' + barStyle + ' ' + place, { valuePlacement: place, barStyle, barValues: 'litres' }, slant);
              }
            for (const slant of ['none', 'left', 'right', 'both']) add('tyrelife', 'tyre', { look: 'bar' }, slant);
            ed.draft.widgets = made; ed.sel = []; await render(); await new Promise(r => setTimeout(r, 400));
            const out = [];
            for (const el of document.querySelectorAll('.canvas .lw[data-i]')) {
              const g = made[+el.dataset.i], v = el.querySelector('.lw-val'), b = el.getBoundingClientRect(), bad = [];
              if (!g) continue;
              const says = el.classList.contains('wf-crowded'), tiny = '${size}' === 'tiny';
              if (says !== (el.dataset.fitStatus === 'too-small')) bad.push('the mark and the fit differ');
              if (tiny) { if (!says) bad.push('too small, but does not say so'); }
              else {
                const num = v.querySelector('.fz-pct,.fg-value,.ftxt'), bar = v.querySelector('.fz-bar,.fg-meter,.fbar');
                if (!num || !bar) { if (says) bad.push('says it is too small'); if (g.type === 'fuel') bad.push('no value or no bar'); }
                else {
                  const range = document.createRange(); range.selectNodeContents(num);
                  const q = range.getBoundingClientRect(), m = bar.getBoundingClientRect(), share = (parseFloat(getComputedStyle(el).getPropertyValue('--wt-slant')) || 10) / 100 * b.width;
                  if (says) bad.push('says it is too small');
                  if (m.height < Math.max(6, g.type === 'fuel' ? b.height * .12 : 0) || m.width < b.width * .25) bad.push('bar only ' + m.width.toFixed() + ' x ' + m.height.toFixed(1) + ' px');
                  const place = /before|after|above/.exec(g.qa)?.[0] || ('${theme}' !== 'classic' && g.type === 'fuel' ? 'before' : '');
                  if (place === 'before' && q.right > m.left + 1) bad.push('the value is not before the bar');
                  if (place === 'after' && q.left < m.right - 1) bad.push('the value is not after the bar');
                  if (place === 'above' && num.getBoundingClientRect().bottom > m.top + 1) bad.push('the value is not above the bar');
                  const y = t => (t - b.top) / b.height;
                  if (/left|both/.test(g.slant) && q.left < b.left + share * (1 - y(q.top)) - 1) bad.push('the value runs over the left slant');
                  if (/right|both/.test(g.slant) && q.right > b.right - share * y(q.bottom) + 1) bad.push('the value runs over the right slant');
                  if (q.left < b.left || q.right > b.right || q.top < b.top - 2 || q.bottom > b.bottom + 2) bad.push('the value leaves the widget');
                }
              }
              for (const x of bad) out.push('${theme} ${size} ' + g.qa + ': ' + x);
            }
            window.qaGauges = made.length; window.qaKeep = keep;
            return out;`);
          faults.push(...list);
          drawnGauges += await run('return qaGauges;');
          await shot('gauges-' + theme + '-' + size);
          await run('[state.editing.draft.widgets, state.editing.sel] = qaKeep; await render();');
        }
      return faults;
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

      // saved styles: the whole look of a themed widget, for one of its kind (a copy) and for another kind (linked)
      const style = async (label: string) => {
        const list = await run(
          `const s = document.querySelector('#side [data-wd-style]'); if (s && qaStyle) s.value = qaStyle; return !!s;`
        );
        assert(list, 'the list of styles is in the panel');
        await press(label);
        await wait(500);
        return run(`return document.getElementById('e-msg').textContent;`);
      };
      const pick = (which: string) =>
        run(
          `const l = state.editing.draft.widgets; state.editing.sel = ${which}; await render(); await new Promise(r => setTimeout(r, 300)); document.querySelector('#side .sidegroup[data-side="advanced"]').open = true; await new Promise(r => setTimeout(r, 200));`
        );
      const looks = (which: string) =>
        run(
          `const l = state.editing.draft.widgets; return ${which}.map(w => ({ theme: w.theme || '', glow: w.glow || null, effects: w.effects || null, slant: w.slant || '', link: w.appearanceStyle || '', lane: w.lane, w: w.w, show: w.opt.mode || '', place: w.opt.valuePlacement || '', rules: (w.designRules || []).length }));`
        );
      const fuel = `l.filter(w => w.type === 'fuel')`,
        others = `[l.find(w => w.type === 'fuel' && w.lane === 1), l.find(w => w.type === 'speedlimits')]`;
      await run(`window.qaStyle = ''; const l = state.editing.draft.widgets; for (const w of l) WidgetSettings.resetLook(w);
        Object.assign(${fuel}[0], { theme: 'nightrace', glow: { text: true, textStrength: 80 }, effects: { trail: true, trailStrength: 70 }, slant: 'left', slantAngle: 20 });
        ${fuel}[0].opt = { ...${fuel}[0].opt, mode: 'litres', valuePlacement: 'after' };
        ${fuel}[1].designRules = [{ field: 'fuelpct', op: 'lt', value: '20', target: 'border', color: '#ffbd45', enabled: true }];`);
      await pick(`[${fuel}[0]]`);
      await run(
        `document.querySelector('#side button[data-wd-action="save-style"]').closest('.sub-b').querySelector('[data-wd-name]').value = 'Club night';`
      );
      assert.match(await style('Save'), /Saved style: Club night/);
      await run(`qaStyle = state.editing.draft.widgetStyles.find(s => s.name === 'Club night').id;`);
      const before = await looks(others);
      await pick(others);
      await style('Use it');
      const want = {
        theme: 'nightrace',
        glow: { text: true, textStrength: 80 },
        effects: { trail: true, trailStrength: 70 },
        slant: 'left'
      };
      const copied = await looks(others);
      for (const [i, w] of copied.entries()) {
        assert.deepEqual({ theme: w.theme, glow: w.glow, effects: w.effects, slant: w.slant }, want, 'the whole look went along');
        assert.deepEqual([w.lane, w.w, w.show, w.rules, w.link], [before[i].lane, before[i].w, before[i].show, before[i].rules, '']);
      }
      assert.equal(copied[0].place, 'after', 'of the same kind: its own look options too');
      await shot('7-style-used');
      const drawn = () =>
        run(
          `return [...document.querySelectorAll('#e-canvas .lw[data-i], .canvas .lw[data-i]')].filter((e, i, a) => a.indexOf(e) === i).map(e => [state.editing.draft.widgets[+e.dataset.i]?.type, e.className]).filter(([t]) => t === 'fuel' || t === 'speedlimits');`
        );
      assert.equal((await drawn()).length, 3, 'both fuel levels and the speed limits are on the page');
      for (const [t, c] of await drawn()) assert.match(c, /wt-nightrace/, t + ' is drawn in the theme of the style');
      // linked: an update of the style changes them
      await style('Use it and follow its changes');
      await run(
        `const l = state.editing.draft.widgets; Object.assign(${fuel}[0], { theme: 'grandprix', glow: { border: true }, slant: 'right' }); delete ${fuel}[0].effects;`
      );
      await pick(`[${fuel}[0]]`);
      await style('Update linked widgets');
      for (const w of await looks(others))
        assert.deepEqual(
          [w.theme, w.glow, w.effects, w.slant, !!w.link],
          ['grandprix', { border: true }, null, 'right', true],
          'the linked widgets follow'
        );
      assert.equal((await drawn()).length, 3, 'both fuel levels and the speed limits are on the page');
      for (const [t, c] of await drawn()) assert.match(c, /wt-grandprix/, t + ' is drawn in the new theme');
      // (the right side slants in: the last row of the list ends before the cut)
      const cut =
        await run(`const e = [...document.querySelectorAll('.canvas .lw[data-i]')].find(e => state.editing.draft.widgets[+e.dataset.i]?.type === 'speedlimits'), b = e.getBoundingClientRect(),
        share = parseFloat(getComputedStyle(e).getPropertyValue('--wt-slant')) / 100;
        return [...e.querySelectorAll('.ccw-w')].map(n => { const r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect(); return b.right - b.width * share * ((q.bottom - b.top) / b.height) - q.right; });`);
      assert(cut.length > 5 && cut.every((x: number) => x >= 0), 'the list is clear of the slanted side: ' + cut);
      await shot('8-style-updated');
      // exported: the file as it would be saved
      await run(`window.qaFile = ''; const real = URL.createObjectURL; URL.createObjectURL = b => { b.text().then(t => (qaFile = t)); return real.call(URL, b); };
        document.addEventListener('click', e => { if (e.target.download) e.preventDefault(); }, true);
        HTMLAnchorElement.prototype.click = function () {};`);
      await style('Export style');
      assert.equal(await run(`return JSON.parse(qaFile).kind;`), 'slotforge-widget-style');

      // the gauges of Fuel Level and Tyre Life: every place of the value, slant, theme and size
      const faults = await gauges();
      console.log('GAUGES', faults.length, 'of', drawnGauges);
      assert.deepEqual(faults, [], 'the gauges fit, with the value where it was asked for');

      // saving writes the removed widgets back
      await run(`document.getElementById('e-save').click();`);
      await wait(1200);
      const kept = await run(
        `return (await api.list('layouts')).find(l => l.id === qaId) && (await api.getRecord('layouts', qaId)).widgets.map(w => w.type);`
      );
      for (const t of ['aioresults', 'startgrid', 'lapvalidity', 'ideallap']) assert(kept.includes(t), t + ' is still in the saved layout');
      assert.equal(kept.length, 10);
      // the style file in another layout, which has another theme and a transparency of its own
      await run(`const g = Widgets.newWidget('bestlap', 2, 20, 20);
        const rec = await api.add('layouts', { name: 'QA other', ratioW: 16, ratioH: 9, laneColors: [], widgetTheme: 'heritage', widgetTransparency: 40, widgets: [Object.assign(g, { w: 400, h: 150 }), Object.assign(Widgets.newWidget('fuel', 1, 20, 220), { w: 400, h: 150 })] });
        state.editing = null; state.tab = 'custom'; state.customSub = 'layouts'; await render(); window.qaOther = rec.id;`);
      await wait(800);
      await run(`document.querySelector('[data-edit="' + qaOther + '"]').click();`);
      await wait(1500);
      await pick('[l[0]]');
      await run(
        `qaStyle = ''; const i = document.querySelector('#side [data-wd-import]'), d = new DataTransfer(); d.items.add(new File([qaFile], 'style.json', { type: 'application/json' })); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true }));`
      );
      await wait(700);
      assert.match(await run(`return document.getElementById('e-msg').textContent;`), /Imported style: Club night/);
      await run(`qaStyle = state.editing.draft.widgetStyles[0].id;`);
      await pick('l');
      await style('Use it');
      const there = await run(
        `return state.editing.draft.widgets.map(w => [w.theme, w.glow, w.slant, w.transparency, w.opt.valuePlacement || '']);`
      );
      assert.deepEqual(
        there.map((x: unknown[]) => x.slice(0, 4)),
        [0, 1].map(() => ['grandprix', { border: true }, 'right', 0]),
        'the look as it was in the first layout'
      );
      assert.equal(there[1][4], 'after');
      for (const c of await run(`return [...document.querySelectorAll('.canvas .lw[data-i]')].map(e => e.className);`))
        assert.match(c, /wt-grandprix/);
      await shot('9-style-in-another-layout');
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
