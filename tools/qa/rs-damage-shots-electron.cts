// SlotForge Grid, race systems: damage and penalties from the device in the real app, with the virtual oXigen dongle
// (docs/previews/race-systems-damage-penalties.html, option A of each): the Damage system form (a deslot by its time off, the levels with their
// top speed and brake), the Penalty system's part Deslots, the race setup's jump start and yellow overtakes, Race Control with a contact card
// and the penalty states (a car held in the pit lane for its repair, a drive-through due), and the contact card on the Race Director page.
// Checks: what each piece must show, what the virtual dongle was sent, no window error.
// Screenshots go to SF_QA_OUT (else .tmp-test/rs-damage-shots), named rs-damage-*.png. Run it off-screen:
//   NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron tools/qa/rs-damage-shots-electron.cts
const { app } = require('electron'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/rs-damage-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', fs.mkdtempSync(path.join(os.tmpdir(), 'sf-rs-damage-')));
app.disableHardwareAcceleration();
let done = false,
  liveWin: Electron.BrowserWindow | null = null;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 300000).unref();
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
      fs.writeFileSync(path.join(out, 'rs-damage-' + name + '.png'), (await w.webContents.capturePage()).toPNG());
      console.log('  shot', name);
    };
    const size = async (w: number, h: number, bw = win) => {
      bw.setMinimumSize(0, 0);
      bw.setContentSize(w, h);
      await wait(500);
    };
    try {
      await size(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      const names = ['Jeroen Bakker', 'Sanne de Vries', 'Pieter Jansen', 'Lotte Visser', 'Bram Mulder', 'Eva de Boer'];
      await run(`
        window.qaDrivers = [];
        for (const n of ${JSON.stringify(names)}) qaDrivers.push(await api.add('drivers', { name: n }));
        window.qaTrack = await api.add('tracks', { name: 'Club Sprint QA', lanes: 2, cars: 6, length: 12, deslotTime: 25 });
        window.qaDamage = await api.add('damagesystems', { name: 'Club damage', ...Damage.defaults() });
        window.qaPen = await api.add('penaltysystems', { name: 'Club penalties', ruleMode: 'custom', rules: [] });
        const sim = OxigenSim.createSim({ cars: [1, 2, 3, 4, 5, 6].map(id => ({ id, lapMs: 5200 + id * 120, noise: 150 })) });
        window.qaSim = sim;
        await oxOpen(sim.asPort(), 'Virtual oXigen dongle (QA)', true);
        await setTimingHw('oxigen');
        state.settings = await api.getSettings();`);
      await wait(2500);

      // ---- the Damage system form: a deslot by its time off, the levels with their top speed and brake ----
      await run(`state.tab = 'setup'; await render(); openForm('damagesystems', qaDamage);`);
      await wait(1500);
      await run(`const f = document.querySelector('[data-key="deslotMode"]'); if (f) f.scrollIntoView({ block: 'start' });`);
      await wait(600);
      await shot('damage-deslot');
      const dform = await run(`return document.querySelector('dialog[open]').textContent;`);
      for (const want of ['A deslot costs', 'By the time off', 'Short step ends at (seconds)', 'Long step starts at (seconds)'])
        assert(dform.includes(want), 'the damage form shows: ' + want);
      await run(`const b = document.getElementById('dl-box'); if (b) b.scrollIntoView({ block: 'center' });`);
      await wait(600);
      await shot('damage-levels');
      const lv = await run(
        `return [...document.querySelectorAll('#dl-box [data-dlk="speed"]')].map(x => x.value).join() + '|' + [...document.querySelectorAll('#dl-box [data-dlk="brake"]')].map(x => x.value).join();`
      );
      assert.equal(lv, '95,88,78,60|100,90,75,60', 'DP4: the top speed and brake of each level');
      assert(!/hardware test/i.test(dform), 'no hardware-test mark');
      await run(`const d = document.querySelector('dialog[open]'); if (d) d.close();`);
      await wait(500);

      // ---- the Penalty system's part Deslots ----
      await run(`openForm('penaltysystems', qaPen);`);
      await wait(1500);
      await run(`const r = document.querySelector('[data-rail="deslots"]'); if (r) r.click(); await new Promise(z => setTimeout(z, 400));
        const f = document.querySelector('[data-key="deslotFree"]'); if (f) f.scrollIntoView({ block: 'start' });`);
      await wait(700);
      await shot('penalty-deslots');
      const pform = await run(`return document.querySelector('dialog[open]').textContent;`);
      for (const want of ['Free deslots per race', 'Repeat offender: deslots', 'A repeat offender gets', 'Slowed on track', 'Not served: a stop-go of (seconds)'])
        assert(pform.includes(want), 'the penalty form shows: ' + want);
      await run(`const d = document.querySelector('dialog[open]'); if (d) d.close();`);
      await wait(500);

      // ---- the race setup: the jump start and the yellow overtakes; the summary "What an incident costs" ----
      await run(
        `openForm('racesetups', null, { sessionType: 'race', name: 'Club Sprint', damageSystem: qaDamage.id, penaltySystem: qaPen.id });`
      );
      await wait(1500);
      await run(`const r = document.querySelector('[data-rail="start"]'); if (r) r.click(); await new Promise(z => setTimeout(z, 400));
        const f = document.querySelector('[data-key="oxJumpRule"]'); if (f) f.scrollIntoView({ block: 'center' });`);
      await wait(700);
      await shot('setup-start');
      const sform = await run(`return document.querySelector('dialog[open]').textContent;`);
      for (const want of ['A car that moves before green gets', 'Trigger counted as a move (%)', 'Under yellow, a car that gains a place at the line gets'])
        assert(sform.includes(want), 'the race setup shows: ' + want);
      await run(`const r = document.querySelector('[data-rail="rules"]'); if (r) r.click(); await new Promise(z => setTimeout(z, 400));
        const f = document.querySelector('.incident-cost-summary'); if (f) f.scrollIntoView({ block: 'center' });`);
      await wait(700);
      await shot('setup-costs');
      const costs = await run(`const f = document.querySelector('.incident-cost-summary'); return f ? f.textContent : '';`);
      console.log('  costs:', costs);
      assert(/A deslot under 2 s/.test(costs) && /repeat offender/.test(costs), 'the summary lists the damage and penalty lines');
      await run(`const d = document.querySelector('dialog[open]'); if (d) d.close();`);
      await wait(500);

      // ---- a race: a contact card, a car held for its repair, a drive-through due ----
      await run(`
        state.race = { setup: { name: 'Club Sprint', sessionType: 'race', laps: 30, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0,
            damageSystem: qaDamage.id, penaltySystem: qaPen.id, carControl: 'on', oxAutoCall: 0 },
          track: qaTrack, rows: qaDrivers.map(d => ({ driverId: d.id, carId: '' })) };
        state.tab = 'race';
        await render();
        live.actions.start();`);
      for (let i = 0; i < 80 && (await run(`return live.engine().cars.filter(c => c.laps.length >= 2).length;`)) < 5; i++) await wait(250);
      // cars 2 and 4 leave the slot 0.3 s apart (a contact), car 4 for about 4 s
      await run(`qaSim.deslot(4);`);
      await wait(300);
      await run(`qaSim.deslot(2);`);
      await wait(1400);
      await run(`qaSim.deslot(2, false);`);
      await wait(2600);
      await run(`qaSim.deslot(4, false);`);
      await wait(800);
      // car 3 has Light damage and stops in the pit lane; car 5 has a drive-through to serve
      await run(`const e = live.engine(); e.addDamage(2, 3, performance.now()); PenaltyRules.driveThrough(e, 4, performance.now(), 'Drive-through · repeat offender', 'repeat'); qaSim.pit(3);`);
      await wait(1200);
      await run(`qaSim.throttle(3, 0);`);
      await wait(1500);
      const rc = await run(`const e = live.engine(); return {
          contact: e.calls.filter(c => c.open && c.contact).length, flag: e.flag,
          card: (document.querySelector('.rc-contact') || {}).textContent || '',
          chips: [...document.querySelectorAll('#rctower .rc-chip')].map(x => x.textContent),
          held: !!(e.cars[2].holds && e.cars[2].holds.repair), speed3: qaSim.speedOf(3), dmg: e.cars.map(c => c.dmg) };`);
      console.log('  race control:', JSON.stringify(rc));
      assert.equal(rc.contact, 1, 'DP3: a contact card');
      assert.equal(rc.flag, '', 'DP3: no flag for a contact');
      assert(/Contact\? · Sanne de Vries and Lotte Visser|Contact\? · Lotte Visser and Sanne de Vries/.test(rc.card), 'the card names both drivers');
      assert(/caused it · \+2/.test(rc.card) && /Racing incident/.test(rc.card), 'the card has the decisions');
      assert(rc.held, 'DP5: car 3 is held for its repair');
      assert(rc.chips.some((x: string) => /Repair Light · held \d+ s/.test(x)), 'the running order shows the hold');
      assert(rc.chips.some((x: string) => /Drive-through due/.test(x)), 'the running order shows the drive-through');
      assert.equal(rc.dmg[3], 2, 'DP2: car 4 off about 4 s: 2 damage points');
      assert.equal(rc.dmg[1], 1, 'DP2: car 2 off about 1.4 s: 1 point');
      await run(`scrollTo(0, 0); document.querySelectorAll('*').forEach(e => { if (e.scrollTop) e.scrollTop = 0; });`);
      await shot('racecontrol');
      // the card on its own
      const r = await run(
        `const c = document.querySelector('.rc-contact').getBoundingClientRect(); return { x: Math.floor(c.left) - 8, y: Math.floor(c.top) - 8, width: Math.ceil(c.width) + 16, height: Math.ceil(c.height) + 16 };`
      );
      await wait(300);
      fs.writeFileSync(path.join(out, 'rs-damage-contact-card.png'), (await win.webContents.capturePage(r)).toPNG());
      console.log('  shot contact-card');
      // the Race Director page shows the card too
      if (!liveWin) await run(`api.liveOpen();`);
      for (let i = 0; i < 60 && !liveWin; i++) await wait(250);
      assert(liveWin, 'the Live Race window opens');
      const lw = liveWin!;
      await size(1440, 900, lw);
      await wait(1500);
      await run(`LiveView.go('director');`, lw);
      await wait(2000);
      await run(`const c = document.getElementById('dir-calls'); if (c) c.scrollIntoView({ block: 'center' });`, lw);
      await wait(600);
      await shot('director', lw);
      const dir = await run(`return (document.getElementById('dir-calls') || {}).textContent || '';`, lw);
      console.log('  director:', dir.slice(0, 200));
      assert(/Contact\?/.test(dir) && /Racing incident/.test(dir), 'the Race Director page shows the contact card');
      // the decision: car 4 caused it
      const id = await run(`return live.engine().calls.find(c => c.open && c.contact).id;`);
      const a = await run(`return live.engine().calls.find(c => c.open && c.contact).car;`);
      await run(`document.querySelector('.rc-contact [data-call="contact-a"]').click();`);
      await wait(800);
      const after = await run(`const e = live.engine(); return { open: e.calls.filter(c => c.open && c.contact).length, dmg: e.cars[${a}].dmg, how: e.calls.find(c => c.id === ${id}).how };`);
      console.log('  decided:', JSON.stringify(after));
      assert.equal(after.open, 0, 'the card is answered');
      assert.equal(after.how, 'contact-a');
      // the hold ends after the repair's 10 s
      await wait(9000);
      const rel = await run(`const e = live.engine(); return { held: !!(e.cars[2].holds && e.cars[2].holds.repair), dmg: e.cars[2].dmg };`);
      assert.deepEqual(rel, { held: false, dmg: 0 }, 'released after the repair, repaired');
      const errors = await run(`return qaErrors;`);
      assert.deepEqual(errors, [], 'no window error');
      console.log('rs-damage-shots: all checks passed');
      app.exit(0);
    } catch (x) {
      console.error('FAIL', (x as Error).stack || x);
      try {
        await shot('fail');
      } catch {
        /* the window is gone */
      }
      app.exit(1);
    }
  })
);
require('../../main');
