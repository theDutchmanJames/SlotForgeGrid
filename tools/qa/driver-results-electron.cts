// SlotForge Grid: the results per driver in a team (renderer/driverresults.ts), in the real app on the virtual oXigen dongle: three teams that swap
// drivers, Race Control's figures, a swap that was pressed late put on the right lap in the final check, the results page and the PDF.
// Screenshots and the PDF: .tmp-test/driver-results-shots.
const { app, BrowserWindow } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = path.resolve(__dirname, '../../.tmp-test/driver-results-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/driver-results-' + process.pid));
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 200000).unref();
let done = false;
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  win.webContents.setAudioMuted(true);
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const until = async (code: string, ms = 10000) => {
      for (let t = 0; t < ms; t += 150) {
        if (await run(code)) return true;
        await wait(150);
      }
      return false;
    };
    const shot = async (name: string) => {
      await wait(300);
      fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
    };
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(800);
      await run(`
        window.qaErrors = []; addEventListener('error', e => qaErrors.push(e.message)); addEventListener('unhandledrejection', e => qaErrors.push(String(e.reason)));
        window.qaTeams = []; const cast = { 'Slotworks': ['Anna','Ben','Cleo'], 'Night Shift': ['Dirk','Eva'], 'Magnet Club': ['Gina','Hugo'] };
        for (const [name, ds] of Object.entries(cast)) { const ids = []; for (const n of ds) ids.push((await api.add('drivers', { name: n })).id); qaTeams.push({ t: await api.add('teams', { name, drivers: ids }), ids }); }
        window.qaTrack = await api.add('tracks', { name: 'Club track', lanes: 2, length: 14 });
        await setTimingHw('oxigen');
        await oxOpen(OxigenSim.createSim({ cars: [4, 7, 12].map((id, k) => ({ id, lapMs: 1500 + 40 * k, noise: 60 })) }).asPort(), 'Virtual oXigen dongle', true);
        state.settings = await api.setSettings({ setupGuide: 'skipped' });
        window.qaSim = oxu.port.sim;
        state.race = { setup: { name: 'Club enduro', sessionType: 'endurance', enduranceBy: 'laps', laps: 36, endRule: 'all', firstLap: 'count', swapUnit: 'laps', swapMode: 'every', swapEvery: 8, swapWarn: 1, swapConfirm: 'button', swapNext: 'chosen', totalMin: 6 },
          track: qaTrack, onTrack: true, rows: qaTeams.map((q, k) => ({ teamId: q.t.id, driverId: q.ids[0], carId: '', lane: [3, 6, 11][k], address: [4, 7, 12][k] })) };
        state.tab = 'race'; await render(); live.actions.start();`);
      assert(
        await until(`return live.phase === 'running' && live.engine().cars.every(c => c.laps.length >= 4);`, 60000),
        'the race runs: ' +
          (await run(`return live.phase + ' ' + JSON.stringify(live.engine().cars.map(c => [c.lane, c.laps.length, !!c.en]));`))
      );
      await run(`qaSim.deslot(4);`);
      await wait(700);
      await run(`qaSim.deslot(4, false);`);
      const swap = (k: number) => run(`document.querySelector('#enpanel tr[data-lane="${k}"] button[data-en="swap"]').click();`);
      const at = (n: number) => until(`return live.engine().cars.every(c => c.laps.length >= ${n});`, 40000);
      assert(await at(8), 'eight laps');
      await swap(3);
      await swap(6);
      await run(`[...document.querySelectorAll('button,[role=tab]')].find(b => b.textContent.trim() === 'Endurance').click();`);
      assert(await at(11), 'eleven laps');
      await swap(11); // (three laps late)
      assert(
        await until(`return /Still has to drive: /.test(document.getElementById('enpanel').innerText);`, 4000),
        'who still has to drive'
      );
      assert.equal(
        await run(`return [...document.querySelectorAll('#enpanel [data-en="avg"]')].some(x => /\\d/.test(x.textContent));`),
        true
      );
      await run(`document.getElementById('enpanel').scrollIntoView({ block: 'center' });`);
      await shot('1-race-control');
      win.setContentSize(390, 844);
      await wait(500);
      await run(`document.getElementById('enpanel').scrollIntoView({ block: 'start' }); scrollBy(0, -400);`);
      await shot('2-race-control-narrow');
      win.setContentSize(1440, 1000);
      assert(await until(`return live.phase === 'review';`, 60000), 'the final check');
      // ---- the late swap ----
      const team = await run(`return live.engine().cars.findIndex(c => c.lane === 11);`);
      const l0 = () => run(`return live.engine().cars[${team}].en.stints[1].l0;`);
      const was = await l0();
      assert(was >= 11, 'pressed late: ' + was);
      await run(`document.querySelector('.rf-spark[data-car="${team}"]').click();`);
      assert(await until(`return !!document.querySelector('.rx-swap input');`, 3000), 'the swaps of the team');
      await run(`document.querySelector('.rx-swap input').value = '9'; document.querySelector('.rx-swap .btn').click();`);
      assert(await until(`return live.engine().cars[${team}].en.stints[1].l0 === 8;`, 3000), 'moved');
      await run(`document.querySelector('.rx-swaps').scrollIntoView({ block: 'center' });`);
      await shot('3-late-swap');
      await run(`document.querySelector('[data-rv="undo"]').click();`);
      assert(await until(`return live.engine().cars[${team}].en.stints[1].l0 === ${was};`, 3000), 'undone');
      await run(`document.querySelector('.rx-swap input').value = '9'; document.querySelector('.rx-swap .btn').click();`);
      assert(await until(`return live.engine().cars[${team}].en.stints[1].l0 === 8;`, 3000), 'moved again');
      await run(`document.querySelector('[data-rv="finalize"]').click();`);
      // ---- the results ----
      let id = '';
      for (let k = 0; k < 40 && !id; k++) {
        await wait(250);
        id = await run(`const s = (await api.list('sessions'))[0]; return s ? s.id : '';`);
      }
      assert(id, 'saved');
      const saved = await run(
        `const s = (await api.list('sessions'))[0], l = await api.list('laps'); return { off: s.offTracks, offs: l.reduce((n, x) => n + (x.offs || 0), 0), first: l.filter(x => x.lane === 12).sort((a, b) => a.lapNumber - b.lapNumber).map(x => x.driverId), gina: qaTeams[2].ids[0] };`
      );
      assert.equal(saved.off, true);
      assert.equal(saved.offs, 1, 'one off-track is saved');
      assert.equal(saved.first.filter((x: string) => x === saved.gina).length, 8, 'eight laps for the driver who left');
      await run(
        `state.focusSession = '${id}'; if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; } state.tab = 'database'; state.sub = 'results'; state.resultsSub = 'racing'; await render();`
      );
      if (!(await until(`return !!document.querySelector('.dr-team');`, 4000)))
        assert.fail('the block: ' + (await run(`return state.tab + ' ' + document.body.innerText.slice(0, 600);`)));
      // the page shows 100 lap times at a time, the drivers have all 108
      const counted = `return [...document.querySelectorAll('.dr-table')].flatMap(t => [...t.tBodies[0].rows].map(r => Number(r.cells[3].textContent))).reduce((a, b) => a + b, 0);`;
      assert.equal(await run(counted), 108, 'every lap of the race');
      assert(await run(`return /of 108/.test(document.querySelector('.history-laps').innerText);`), 'one page of lap times');
      await run(`document.querySelector('[data-laps-next]').click();`);
      assert(await until(`return /101.108 of 108/.test(document.querySelector('.history-laps')?.innerText || '');`, 4000), 'the next page');
      assert.equal(await run(counted), 108, 'still every lap');
      await run(`document.querySelector('.dr').scrollIntoView({ block: 'start' });`);
      await shot('4-per-team');
      await run(`document.querySelector('[data-dr-open]').click();`);
      assert(await until(`return !!document.querySelector('.dr-detail svg');`, 3000), 'one driver');
      await shot('5-one-driver');
      await run(`document.querySelector('[data-dr-view="all"]').click();`);
      assert.equal(await run(`return document.querySelectorAll('.dr-table')[0].tBodies[0].rows.length;`), 6);
      await run(`document.querySelector('.dr').scrollIntoView({ block: 'start' });`);
      await shot('6-all-drivers');
      win.setContentSize(390, 844);
      await wait(500);
      await run(`document.querySelector('.dr').scrollIntoView({ block: 'start' });`);
      await shot('7-narrow');
      assert(await run(`return document.documentElement.scrollWidth <= document.documentElement.clientWidth;`), 'no sideways scrolling');
      // ---- the PDF ----
      const html = await run(
        `const s = (await api.list('sessions'))[0]; return Report.sessionHtml({ session: s, laps: await api.list('laps'), tracks: [qaTrack], cars: [], options: { results: true, drivers: true } });`
      );
      fs.writeFileSync(path.join(out, 'report.html'), html);
      const paper = new BrowserWindow({ show: false });
      await paper.loadFile(path.join(out, 'report.html'));
      fs.writeFileSync(
        path.join(out, 'report.pdf'),
        await paper.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true })
      );
      assert.deepEqual(await run(`return qaErrors;`), []);
      console.log('DRIVER RESULTS PASSED');
      app.exit(0);
    } catch (e) {
      console.error((e as Error).stack || e);
      await shot('failed').catch(() => {});
      app.exit(1);
    }
  });
});
require('../../main');
