// SlotForge Grid: one event of practice, qualifying and the race in one race setup (renderer/raceevent.ts), in the real app on a virtual device,
// started from Home and carried on with the button of the finish screen. QA_SYS: oxigen (default), carrera, arcpro, or teams (an Endurance Race on
// oXigen with a swap in the practice). Screenshots and the PDF page: .tmp-test/race-event-shots.
const { app, BrowserWindow } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const sys = process.env.QA_SYS || 'oxigen',
  dev = sys === 'teams' ? 'oxigen' : sys;
const out = path.resolve(__dirname, '../../.tmp-test/race-event-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/race-event-' + process.pid));
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 240000).unref();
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
      fs.writeFileSync(path.join(out, sys + '-' + name + '.png'), (await win.webContents.capturePage()).toPNG());
    };
    const click = (sel: string) => run(`document.querySelector(${JSON.stringify(sel)}).click();`);
    const now = () => run(`return document.querySelector('.ev-part.now')?.dataset.evpart || '';`);
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(800);
      await run(`
        window.qaErrors = []; addEventListener('error', e => qaErrors.push(e.message)); addEventListener('unhandledrejection', e => qaErrors.push(String(e.reason)));
        window.qaIds = []; for (const name of ['Anna', 'Ben', 'Cleo', 'Dirk']) qaIds.push((await api.add('drivers', { name })).id);
        window.qaTeams = []; for (const [name, a, b] of [['Slotworks', 0, 1], ['Night Shift', 2, 3]]) qaTeams.push((await api.add('teams', { name, drivers: [qaIds[a], qaIds[b]] })).id);
        window.qaTrack = await api.add('tracks', { name: 'Club track', lanes: 2, length: 14 });
        window.qaSetup = await api.add('racesetups', { name: 'Club event', track: qaTrack.id, laps: 5, endRule: 'all', evPractice: 0.25, evQualifying: 0.25,
          ...(${sys === 'teams'} ? { sessionType: 'endurance', enduranceBy: 'laps', swapUnit: 'laps', swapMode: 'every', swapEvery: 3, swapConfirm: 'button', swapGrace: 60 } : { sessionType: 'race', raceBy: 'laps' }) });
        await setTimingHw(${JSON.stringify(dev)});
        await api.setSettings({ setupGuide: { v: SetupWizard.VERSION, step: 2, trackId: qaTrack.id } });
        state.settings = await api.getSettings(); state.tab = 'home'; await render();`);
      if (dev === 'oxigen')
        await run(
          `await oxOpen(OxigenSim.createSim({ cars: [1, 2].map((id, k) => ({ id, lapMs: 2200 + 150 * k, noise: 60 })) }).asPort(), 'Virtual oXigen dongle', true);`
        );
      else {
        const b = dev === 'carrera' ? '[data-cu-c="virtual"]' : '[data-arc-c="virtual"]';
        assert(await until(`return !!document.querySelector('${b}');`), 'the Connect card');
        await click(b);
      }
      assert(await until(`return Devices.get('${dev}').connected();`), 'connected');
      await run(`
        state.settings = await api.setSettings({ setupGuide: 'skipped', lastSetupId: qaSetup.id,
          assignments: { [qaSetup.id]: ${sys === 'teams'} ? qaTeams.map((teamId, k) => ({ teamId, driverId: qaIds[k * 2], carId: '' })) : [] } });
        state.settings = await api.setSettings({ [${JSON.stringify(dev === 'oxigen' ? 'oxControllers' : dev === 'carrera' ? 'cuAddresses' : 'arcCars')}]: { 1: { driverId: qaIds[0] }, 2: { driverId: qaIds[1] } } });
        state.tab = 'home'; await render();`);
      if (process.env.QA_DEBUG)
        console.log(
          JSON.stringify(
            await run(
              `const g = await readReferenceGroups(['teams']); return [g[0].items, document.querySelector('[data-k="teamId"]')?.outerHTML, state.settings.assignments];`
            )
          )
        );
      assert(
        await until(`return !!document.querySelector('#start:not(:disabled)');`, 20000),
        'Home can start: ' + (await run(`return document.getElementById('hmc-start').innerText;`))
      );
      assert.equal(await now(), 'practice');
      await shot('1-home');
      assert.match(await run(`return document.getElementById('start').textContent;`), /Start practice/);
      const part = async (kind: string, next: string, onRace?: () => Promise<void>) => {
        assert(await until(`return !!document.querySelector('#start:not(:disabled)');`), kind + ': Start');
        if (kind === 'race') {
          // (Start cannot go ahead by itself: it was just pressed again by itself, or the new Home offers another race. It says so, and no race starts)
          for (const other of [false, true]) {
            await run(
              `window.qaSaid = ''; window.qaAlert ??= Dialog.alert; Dialog.alert = m => ((window.qaSaid = m), Promise.resolve()); window.qaTags ??= state.settings.eventTags; ${other ? `state.settings = await api.setSettings({ eventTags: {} });` : ''} const b = document.getElementById('start'); homeStartRetry = ${other ? '0' : 'Date.now()'}; renderHome(); b.click();`
            );
            assert(await until(`return /did not start/.test(window.qaSaid);`), 'Start says why: ' + other);
            assert.equal(await run(`return state.tab;`), 'home', 'no race started');
          }
          await run(
            `Dialog.alert = window.qaAlert; homeStartRetry = 0; state.settings = await api.setSettings({ eventTags: window.qaTags }); await renderHome();`
          );
          assert(await until(`return !!document.querySelector('#start:not(:disabled)');`), 'Start again');
        }
        // (the qualifying: Home draws itself again at the very moment Start is pressed; Start still counts)
        await run(
          kind === 'qualifying'
            ? `const b = document.getElementById('start'); renderHome(); b.click();`
            : `document.getElementById('start').click();`
        );
        assert(
          await until(
            `return state.tab === 'race' && typeof live !== 'undefined' && !!live && !!live.actions && live.phase !== 'finished';`
          ),
          kind + ': the race page'
        );
        await wait(500);
        await run(`if (live.phase !== 'running') live.actions.start();`);
        // (Carrera: all red first, the cars are placed; Go runs the lights)
        if (dev === 'carrera' && (await until(`return live.phase === 'countdown' && !!live.device?.waitsGo?.();`, 6000)))
          await run(`live.actions.start();`);
        assert(
          await until(`return live.phase === 'running' && live.engine().type === '${kind}';`, 30000),
          kind + ' runs: ' + (await run(`return live.phase + ' ' + live.engine().type;`))
        );
        if (onRace) await onRace();
        assert(await until(`return live.phase === 'review' || !document.getElementById('raceover').hidden;`, 100000), kind + ' ends');
        await run(`document.querySelector('[data-rv="finalize"]')?.click();`);
        assert(
          await until(`return !!document.querySelector('#raceover .ro-screen');`, 15000),
          kind + ': the finish screen: ' + (await run(`return document.getElementById('msg')?.textContent || '';`))
        );
        const go = await run(`return document.querySelector('[data-ro="event-next"]')?.textContent || '';`);
        assert.equal(go, next, kind + ' goes on');
        assert.equal(await run(`return !!document.querySelector('[data-ro="again"]');`), false, 'no Race again');
      };
      await part('practice', 'Go to qualifying', async () => {
        if (sys !== 'teams') return;
        await until(`return live.engine().cars[0].laps.length >= 2;`, 15000);
        await run(`document.querySelector('#enpanel button[data-en="swap"]').click();`);
        assert(await until(`return live.engine().cars[0].driverId === qaIds[1];`, 4000), 'a swap in the practice');
        await shot('2-swap');
      });
      await shot('3-practice-over');
      await click('[data-ro="event-next"]');
      assert(await until(`return document.querySelector('.ev-part.now')?.dataset.evpart === 'qualifying';`), 'Home is at the qualifying');
      assert.equal(await run(`return !!document.getElementById('hm-grid');`), false, 'no grid yet');
      await part('qualifying', 'Go to race');
      await click('[data-ro="event-next"]');
      assert(await until(`return document.querySelector('.ev-part.now')?.dataset.evpart === 'race';`), 'Home is at the race');
      const grid = await run(`return document.getElementById('hm-grid')?.innerText || '';`);
      if (sys !== 'teams')
        assert(
          /this event/.test(grid) ||
            !(await run(`return Object.values(state.settings.eventTags[qaSetup.id].before[1].rows).some(r => r.driverId);`)),
          'the grid: ' + grid
        );
      else assert(/this event/.test(grid) && /Slotworks/.test(grid), 'the grid of the teams: ' + grid);
      await shot('4-home-race');
      const first = () => run(`return document.querySelector('#hm-grid [data-grid-pos="1"]')?.innerText || '';`);
      const was = await first();
      await run(
        `const q = (await api.list('sessions')).find(x => x.sessionType === 'qualifying'); window.qaRows = q.standings; await api.update('sessions', q.id, { standings: [...q.standings].reverse() }); await render();`
      );
      if (was)
        assert(
          await until(`return (document.querySelector('#hm-grid [data-grid-pos="1"]')?.innerText || '') !== ${JSON.stringify(was)};`),
          'the grid follows a corrected qualifying'
        );
      win.setContentSize(390, 844);
      await run(`document.getElementById('hm-event').scrollIntoView({ block: 'start' });`);
      await shot('5-home-narrow');
      assert(await run(`return document.documentElement.scrollWidth <= innerWidth + 1;`), 'nothing wider than the window');
      win.setContentSize(1440, 1000);
      await wait(300);
      // another part and back
      await click('[data-evpart="practice"]');
      assert(await until(`return document.querySelector('.ev-part.now')?.dataset.evpart === 'practice';`), 'the practice again');
      await click('[data-evpart="race"]');
      assert(
        await until(
          `return document.querySelector('.ev-part.now')?.dataset.evpart === 'race' && !!document.querySelector('#start:not(:disabled)');`
        ),
        'back to the race'
      );
      await part(sys === 'teams' ? 'race' : 'race', '');
      assert.deepEqual(await run(`return state.settings.eventTags;`), {}, 'the event is over');
      const s = await run(
        `return (await api.list('sessions')).map(x => [x.sessionType, x.raceEvent.id, x.raceEvent.part, x.raceEvent.before.length]);`
      );
      assert.deepEqual(s.map((x: unknown[]) => x[2]).sort(), ['practice', 'qualifying', 'race'], JSON.stringify(s));
      assert.equal(new Set(s.map((x: unknown[]) => x[1])).size, 1, 'one event');
      assert.equal(s.find((x: unknown[]) => x[2] === 'race')[3], 2);
      await run(`roQa = null; document.querySelector('[data-ro="results"]')?.click();`.replace('roQa = null; ', ''));
      assert(await until(`return document.querySelectorAll('.evr-part').length === 2;`), 'the parts on the results page');
      await run(`document.querySelector('.evr').scrollIntoView({ block: 'center' });`);
      await shot('6-results');
      await click('[data-evopen]');
      assert(
        await until(`return !document.querySelector('.evr') && /practice/i.test(document.querySelector('main, #view').innerText);`),
        'the practice opens'
      );
      const pdf = await run(
        `const r = (await api.list('sessions')).find(x => x.raceEvent.part === 'race'); return Report.sessionHtml({ session: r, laps: (await api.list('laps')).filter(l => l.sessionId === r.id), tracks: [qaTrack], cars: [] });`
      );
      fs.writeFileSync(path.join(out, sys + '-report.html'), pdf);
      const w = new BrowserWindow({ show: false, width: 900, height: 1200 });
      await w.loadFile(path.join(out, sys + '-report.html'));
      await wait(400);
      fs.writeFileSync(path.join(out, sys + '-7-pdf.png'), (await w.webContents.capturePage()).toPNG());
      assert.deepEqual(await run(`return qaErrors.filter(e => !/ResizeObserver loop/.test(e));`), []);
      console.log('RACE EVENT PASSED ' + sys);
      app.exit(0);
    } catch (e) {
      console.error(e);
      await shot('fail').catch(() => {});
      app.exit(1);
    }
  });
});
require('../../main');
