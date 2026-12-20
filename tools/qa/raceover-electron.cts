// SlotForge Grid: the screens after a race (SlotForgeRestyle.md "Chequered Flag", "Photo Finish") in the real app, with simulated cars. Races of 6,
// 12, 20 and 24 cars are driven and finalized; their Race over is drawn in every look. The break between two heats with 6, 8 and 20 cars, the second
// screen, the title fight, the photo finish, the race story, long names, retired cars, teams and races by time follow, at 1920 x 1080 and at
// 1366 x 768. On every screen: the page does not scroll, nothing is cut short or lies over something else, and every car is shown or can be
// scrolled to. Pictures go to SF_QA_OUT (else .tmp-test/raceover). SF_QA_ONLY: only the parts with these names (over,edge,title,break,shootout,screen).
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/raceover');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/raceover-data-' + process.pid));
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-device-scale-factor', '1');
const only = (process.env.SF_QA_ONLY || '').split(',').filter(Boolean),
  part = (name: string) => !only.length || only.includes(name);
let done = false,
  liveWin: Electron.BrowserWindow | null = null;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => {
  console.error('the check took too long');
  app.exit(2);
}, 900000).unref();
const LOOKS = ['classic', 'grandprix', 'endurance', 'heritage', 'nightrace'];
const NAMES =
  'Kim,Sven,Joanne,Marco,Elisabeth,Bjorn,Alexander,Lisa,Tom,Noah,Christina,Max,Ava,Liam,Zoe,Finn,Ivy,Leo,Ada,Kai,Eva,Jon,Uma,Rex,Tia,Ben,Fay,Gus,Ida,Ray'.split(
    ','
  );
// what is wrong with the screen that is shown, as a list of sentences (runs in the page). rows: how many cars the shown subject has to have
const CHECK = `window.roCheck = (rows) => {
  const bad = [], host = [...document.querySelectorAll('.ro-host')].find(e => !e.hidden && e.offsetWidth && !e.closest('[hidden]'));
  if (!host) return ['no screen after a race is shown'];
  const screen = host.querySelector('.ro-screen'), view = host.querySelector('.ro-view.on'), doc = document.documentElement;
  const S = screen.getBoundingClientRect(), name = e => (e.className || e.tagName) + ' "' + (e.textContent || '').trim().slice(0, 30) + '"';
  if (doc.scrollHeight > doc.clientHeight + 1 || doc.scrollWidth > doc.clientWidth + 1) bad.push('the page scrolls: ' + [doc.scrollWidth, doc.clientWidth, doc.scrollHeight, doc.clientHeight]);
  if (S.bottom > innerHeight + 1 || S.right > innerWidth + 1) bad.push('the screen is larger than the window');
  const shown = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  // a text: its glyphs' box
  const box = e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); };
  for (const e of screen.querySelectorAll('.ro-big,.ro-k,.ro-chip b,.ro-chip small,.ro-nm b,.ro-gap,.ro-best,.ro-st td b,.ro-st td,.ro-st th,.ro-lt b,.ro-lt .pt,.ro-pfr b,.ro-pfr em,.ro-pfr small,.ro-trk b,.ro-trk li>span,.ro-mom li>span,.ro-saved,.btn,.ro-tabs button,.ro-tvfoot>*,.ro-pfnote,h3')) {
    if (!shown(e) || !e.textContent.trim() || (e.closest('.ro-menuin') && !e.closest('details').open)) continue;
    const r = e.getBoundingClientRect(), t = box(e), css = getComputedStyle(e);
    if (css.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1) bad.push('cut short: ' + name(e) + ' ' + e.scrollWidth + '>' + e.clientWidth);
    const row = e.closest('.ro-row,.ro-lt,.ro-pfr,.ro-trk li,tr,.ro-chip,.ro-hero,.ro-bar,.ro-tvfoot');
    if (row) { const b = row.getBoundingClientRect(); if (t.left < b.left - 2 || t.right > b.right + 2 || t.top + t.height * .18 < b.top - 1 || t.bottom - t.height * .18 > b.bottom + 1) bad.push('out of its row: ' + name(e)); }
    if (t.left < S.left - 1 || t.right > S.right + 1) bad.push('out of the screen: ' + name(e));
  }
  // side by side, never over each other
  const apart = (list, what) => { const b = list.filter(shown).map(e => [e, e.matches('img,.car-roundel,.ro-car,.ro-pos,.ro-helm,.ro-chips,.btn') ? e.getBoundingClientRect() : box(e)]);
    for (let i = 0; i < b.length; i++) for (let k = i + 1; k < b.length; k++) { const x = b[i][1], y = b[k][1];
      const w = Math.min(x.right, y.right) - Math.max(x.left, y.left), h = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top);
      if (w > 2 && h > Math.min(x.height, y.height) * .25) bad.push(what + ' over each other: ' + name(b[i][0]) + ' and ' + name(b[k][0])); } };
  for (const r of view ? view.querySelectorAll('.ro-tower .ro-row,.ro-pfr .who') : []) apart([...r.children], 'in a row');
  for (const r of view ? view.querySelectorAll('.ro-pfr') : []) { const c = r.querySelector('.ro-pfcar'), e = r.querySelector('.who em'); if (c && e && c.getBoundingClientRect().left < box(e).right + 8) bad.push('the car touches its distance: ' + name(e)); }
  for (const r of view ? view.querySelectorAll('.ro-st tr') : []) apart([...r.querySelectorAll('.ro-pos,.ro-car,td:nth-child(2) b,td.r,td.h,td.c,.ro-pts')], 'in a row');
  for (const r of view ? view.querySelectorAll('.ro-many .ro-lt') : []) apart([...r.children], 'in a tile');
  apart([...screen.querySelectorAll('.ro-hero .ro-big,.ro-hero .ro-chips,.ro-hero .ro-helm')], 'in the band');
  apart([...screen.querySelectorAll('.ro-bar>.btn,.ro-bar>details>summary,.ro-bar>.ro-saved,.ro-bar>.ro-tabs')], 'in the bar');
  // the subject stays above the bar, and every car is there or can be scrolled to
  if (view) {
    const V = host.querySelector('.ro-views').getBoundingClientRect();
    for (const e of view.children) if (shown(e) && e.getBoundingClientRect().bottom > V.bottom + 1) bad.push('under the bar: ' + name(e));
    for (const l of view.querySelectorAll('.ro-list')) { const c = l.firstElementChild; if (c && shown(l) && c.getBoundingClientRect().width > l.clientWidth + 1) bad.push('a list wider than the screen: ' + name(c).slice(0, 60)); }
    if (rows) {
      const list = [...view.querySelectorAll('.ro-tower .ro-row,.ro-pfr')].concat([...view.querySelectorAll('.ro-tower,.ro-pfs').length ? [] : view.querySelectorAll('.ro-st tbody tr')]);
      if (list.length !== rows) bad.push(list.length + ' rows for ' + rows + ' cars');
      if (list.some(r => !r.querySelector(r.matches('tr') ? '.car-roundel,.ro-str' : '.car-roundel'))) bad.push('a row without the number of its car');
      const box = view.querySelector('.ro-list,.ro-pfs'), B = box.getBoundingClientRect(), under = list.filter(r => r.getBoundingClientRect().bottom > B.bottom + 1).length;
      if (under && getComputedStyle(box).overflowY !== 'auto' && !host.classList.contains('ro-tv')) bad.push(under + ' rows cannot be reached');
      if (under && box.scrollHeight <= box.clientHeight) bad.push(under + ' rows lie under the edge of the list');
    }
  }
  return [...new Set(bad)];
};
window.roSizes = () => { const v = document.querySelector('.ro-host:not([hidden]) .ro-view.on'), px = q => { const e = v && v.querySelector(q); return e ? Math.round(parseFloat(getComputedStyle(e).fontSize)) : 0; };
  const l = v && v.querySelector('.ro-list,.ro-pfs'); return { name: px('.ro-nm b,.ro-st td b,.ro-pfr b'), figure: px('.ro-gap,.ro-pts,.ro-pfr em'), scrolls: !!l && l.scrollHeight > l.clientHeight + 1 }; };`;
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    const url = win.webContents.getURL();
    if (url.endsWith('#live')) {
      liveWin = win;
      return;
    }
    if (done || !url.endsWith('index.html')) return;
    done = true;
    const problems: string[] = [];
    const run = (code: string, w = win) => w.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const until = async (code: string, ms: number) => {
      for (let t = 0; t < ms; t += 200) {
        if (await run(code)) return true;
        await wait(200);
      }
      return false;
    };
    const size = async (w: number, h: number, bw = win) => {
      bw.setMinimumSize(0, 0);
      bw.setContentSize(w, h);
      await wait(600);
    };
    // the screen as it is now: checked and photographed
    const shot = async (name: string, o: { rows?: number; scrolls?: boolean; w?: Electron.BrowserWindow } = {}) => {
      const w = o.w || win;
      await wait(350);
      const bad: string[] = await run(`return roCheck(${o.rows || 0});`, w),
        px = await run('return roSizes();', w);
      if (o.scrolls !== undefined && px.scrolls !== o.scrolls) bad.push(o.scrolls ? 'the list should scroll' : 'the list scrolls');
      bad.forEach(b => problems.push(`${name}: ${b}`));
      console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name} (names ${px.name} px, figures ${px.figure} px${px.scrolls ? ', scrolls' : ''})`);
      bad.forEach(b => console.log('       ' + b));
      fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG());
    };
    const view = (id: string) =>
      run(`const b = document.querySelector('.ro-host:not([hidden]) [data-ro="view:${id}"]'); if (b) b.click(); return !!b;`);
    const look = (id: string, which = 'over') =>
      run(`state.settings = await api.setSettings({ resultsLook: '${id}' }); live.roDraw('${which}');`);
    const leave = () =>
      run(
        `if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; } state.race = null; state.tab = 'home'; await render();`
      );
    const startRace = (setup: object, cars: number, drivers: number, name: string) =>
      run(`
        if (typeof live !== 'undefined' && live) { live.leave(); live.alive = false; }
        const track = await api.add('tracks', { name: 'Kingswood Raceway', lanes: 2, cars: ${cars}, length: 18.4, minLap: 0.5 });
        state.speed = 8;
        state.race = { setup: { name: ${JSON.stringify(name)}, endRule: 'all', firstLap: 'count', lightsMin: 0, lightsMax: 0, layout: '', ...${JSON.stringify(setup)} },
          track, rows: qaDrivers.slice(0, ${drivers}).map(d => ({ driverId: d.id, carId: '' })) };
        state.tab = 'race';
        await render();
        document.getElementById('sim').checked = true;
        live.actions.start();`);
    const finish = async () => {
      assert(await until(`return live.phase === 'review';`, 90000), 'the race ends: ' + (await run('return live.phase;')));
      await run(`live.actions.finalize();`);
      assert(
        await until(`const r = document.getElementById('raceover'); return !!r && !r.hidden && !!r.firstChild;`, 15000),
        'Race over is shown'
      );
      // (the cars of the check are not in the Garage: their names are put on the rows)
      await run(`live.ro.f.rows.forEach((x, i) => (x.car = qaCarNames[i % qaCarNames.length])); live.roDraw('over');`);
      await wait(500);
    };
    // made-up results on the screen of the race that was driven. cars: how many; o: long names, retired cars, a race by time, teams
    const madeUp = (cars: number, o: { long?: boolean; retired?: number; timed?: boolean; teams?: boolean; laps?: number } = {}) =>
      run(`
        const long = ['Maximiliano Fernandez', 'Anna-Sophie van den Berg', 'Christopher Montgomery', 'Bartholomew Featherstone', 'Jean-Baptiste Lefevre', 'Wilhelmina Oosterhuis'];
        const o = ${JSON.stringify(o)}, n = ${cars}, K = o.laps || 12, laps = [];
        const standings = Array.from({ length: n }, (_, i) => {
          const out = i >= n - (o.retired || 0), mine = out ? 3 + i % 4 : o.timed ? K - Math.floor(i / 3) : K, base = 4060 + i * 23;
          let total = 0, best = Infinity;
          for (let k = 0; k < mine; k++) { const t = base + ((k * 37 + i * 91) % 23) * 9 - 90 + (i === 0 && k === 8 ? -220 : 0); total += t; best = Math.min(best, t); laps.push({ driverId: 'd' + i, teamId: 't' + i, lapNumber: k + 1, lane: i + 1, time: t }); }
          const name = o.long ? long[i % long.length] : qaNames[i % qaNames.length];
          return { driverId: 'd' + i, driverName: name, carName: qaCarNames[i % qaCarNames.length], lane: (i * 7) % Math.max(n, 2) === 0 && i ? i : n % 7 ? (i * 7) % n : i, laps: mine, total, best, retired: out,
            ...(o.teams ? { asTeam: true, teamId: 't' + i, teamName: ['Team Polder', 'Delta Racing', 'Slotclub Zuid', 'Night Owls', 'Scuderia Bianchi', 'Team Wolvega'][i % 6] + (i > 5 ? ' ' + (1 + Math.floor(i / 6)) : '') } : {}) };
        });
        standings.sort((a, b) => (a.retired - b.retired) || b.laps - a.laps || a.total - b.total).forEach((x, i) => (x.pos = i + 1));
        // (the pace of the winner in this race: the photo finish, with the gaps of a close race)
        live.ro.f = RaceOver.figures({ id: 'made-up', sessionType: o.timed ? 'timed' : 'race', standings }, laps, { recordBefore: 4000, trackName: 'Kingswood Raceway' });
        live.ro.champ = null;
        live.roDraw('over');`);
    try {
      await size(1920, 1080);
      await wait(1000);
      await run(`window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));
        ${CHECK}
        window.qaNames = ${JSON.stringify(NAMES)}; window.qaDrivers = [];
        window.qaCarNames = ['Ford GT40', 'Ferrari 312PB', 'Porsche 917K', 'Lola T70', 'Alfa Romeo 33', 'Matra MS670', 'NSR Corvette C7R', 'BRM P160', 'McLaren M8D', 'Chaparral 2J'];
        for (const n of qaNames) qaDrivers.push(await api.add('drivers', { name: n }));
        document.querySelectorAll('dialog[open]').forEach(d => d.close());`);

      // ---- Race over: real races, in every look ----
      if (part('over'))
        for (const n of [6, 12, 20, 24]) {
          await startRace({ sessionType: 'race', laps: 5 }, n, n, 'Club Sprint');
          await finish();
          for (const l of n === 24 ? ['classic', 'grandprix'] : LOOKS) {
            await look(l);
            await shot(`over-${n}-${l}`, { rows: n, scrolls: n > 22 });
            if (n === 24 && l === 'classic') {
              await run(`const l = document.querySelector('#raceover .ro-view.on .ro-list'); l.scrollTop = 1e6;`);
              const seen = await run(
                `const l = document.querySelector('#raceover .ro-view.on .ro-list').getBoundingClientRect(); return [...document.querySelectorAll('#raceover .ro-tower .ro-row')].pop().getBoundingClientRect().bottom <= l.bottom + 1;`
              );
              assert(seen, 'the last of 24 cars can be scrolled to');
              await shot(`over-24-classic-scrolled`, { rows: 24 });
            }
            if (n === 6 || n === 20)
              for (const id of ['photo', 'story']) {
                assert(await view(id), `${n} cars, ${l}: the button of ${id}`);
                await shot(`${id}-${n}-${l}`, { rows: id === 'photo' ? Math.min(n, 12) : 0, scrolls: false });
              }
            await view('result');
          }
          await look('classic');
          for (const [w, h] of [
            [1366, 768],
            [1024, 768],
            [1600, 1200]
          ]) {
            await size(w, h);
            await shot(`over-${n}-classic-${w}`, { rows: n });
            if (w === 1366)
              for (const id of ['photo', 'story']) {
                await view(id);
                await shot(`${id}-${n}-classic-${w}`, { rows: id === 'photo' ? Math.min(n, 12) : 0 });
                await view('result');
              }
          }
          await size(1920, 1080);
          // (the Classic look in the app's light theme)
          const dark = await run(`const d = document.documentElement.dataset, was = d.theme || ''; d.theme = 'light'; return was;`);
          for (const id of ['result', 'photo', 'story']) {
            await view(id);
            await shot(`light-${id}-${n}`);
          }
          await run(`document.documentElement.dataset.theme = ${JSON.stringify(dark)};`);
          await leave();
        }

      // ---- long names, few and many cars, retired cars, teams, races by time; the title fight ----
      if (part('edge') || part('title')) {
        await startRace({ sessionType: 'race', laps: 3 }, 8, 8, 'Club Sprint');
        await finish();
        if (part('edge'))
          for (const l of LOOKS) {
            await look(l);
            for (const [name, n, o] of [
              ['two', 2, {}],
              ['eight-retired', 8, { retired: 2 }],
              ['eleven', 11, {}],
              ['teams', 6, { teams: true }],
              ['long-6', 6, { long: true }],
              ['long-20', 20, { long: true, retired: 3 }],
              ['two-long', 2, { long: true }],
              ['twenty-two', 22, {}]
            ] as [string, number, object][]) {
              await madeUp(n, o);
              await shot(`edge-${name}-${l}`, { rows: n, scrolls: false });
              if (/long|two$/.test(name)) {
                await view('photo');
                await shot(`edge-${name}-photo-${l}`, { rows: Math.min(n, 12), scrolls: false });
                await view('story');
                await shot(`edge-${name}-story-${l}`);
                await view('result');
              }
            }
          }
        if (part('title')) {
          // the title fight: a championship of 8 and one of 20 drivers (made up), before and after the points are counted
          const champ = (n: number, awarded: boolean) =>
            run(`
              const drivers = live.ro.f.rows.map((x, i) => ({ id: 'd' + i, name: x.name, total: 40 + (${n} - i) * 7 + ((i * 5) % 4) * 6 })).sort((a, b) => b.total - a.total).map((x, i) => ({ ...x, pos: i + 1 }));
              const view = { state: 'race', name: 'Winter Cup', round: 2, roundLabel: 'Round 2', total: 6, notes: [], rows: drivers.map((d, i) => ({ driverId: d.id, change: Math.max(0, 26 - i * 2), posBefore: i % 3 === 0 ? d.pos + 1 : i % 3 === 1 ? d.pos - 1 : d.pos })), after: { drivers, cols: [{ ri: 0 }, { ri: 1 }] } };
              live.ro.champ = { id: 'x', off: false, awarded: ${awarded}, name: 'Winter Cup', view, c: { id: 'c' }, s: {},
                next: { label: 'Round 3', short: 'round 3', track: 'Wizard Oval', date: 'Thu 3 Dec', cars: 20, sessions: ['Qualifying', 'Race'] } };
              live.roDraw('over');`);
          for (const l of LOOKS)
            for (const n of [6, 20]) {
              await look(l);
              await madeUp(n);
              await champ(n, true);
              await view('result');
              await shot(`champ-${n}-${l}`, { rows: n, scrolls: false });
              await view('title');
              await shot(`title-${n}-${l}`, { rows: n });
              if (l === 'classic') {
                await champ(n, false);
                await shot(`title-${n}-waiting-${l}`, { rows: n });
                await run(
                  `window.qaTheme = document.documentElement.dataset.theme || ''; document.documentElement.dataset.theme = 'light';`
                );
                await shot(`light-title-${n}`, { rows: n });
                await run(`document.documentElement.dataset.theme = qaTheme;`);
                await size(1366, 768);
                await shot(`title-${n}-${l}-1366`, { rows: n });
                await size(1920, 1080);
              }
              await view('result');
            }
        }
        await leave();
        if (part('edge')) {
          // a real race by time, and one by laps with a penalty and a retired car
          await startRace({ sessionType: 'timed', duration: 0.3 }, 12, 12, 'Half Hour Dash');
          await finish();
          await look('classic');
          await shot('edge-timed-12-classic', { rows: 12, scrolls: false });
          await leave();
        }
      }

      // ---- the break between two heats, and the second screen ----
      if (part('break') || part('screen'))
        for (const [cars, drivers] of [
          [6, 9],
          [8, 8],
          [20, 24]
        ]) {
          await startRace(
            { sessionType: 'heats', heatBy: 'laps', laps: 3, heatCars: 'all', heatScore: 'points' },
            cars,
            drivers,
            'Club Heats'
          );
          for (let i = 0; i < 2 && !(await until(`return ['between', 'review'].includes(live.phase);`, 60000)); i++);
          if (await run(`return live.phase === 'review';`)) await run(`live.actions.finalize();`);
          assert(
            await until(`return live.phase === 'between' && !document.getElementById('racebreak').hidden;`, 20000),
            cars + ' cars: the break is shown'
          );
          await wait(500);
          const n = await run(`return document.querySelectorAll('#racebreak .ro-lt').length;`);
          for (const l of LOOKS) {
            await look(l, 'break');
            await shot(`break-${n}-${l}`);
            if (l === 'classic' || cars === 20)
              for (const id of ['last', 'standings', 'heats'])
                if (await view(id)) await shot(`break-${n}-${l}-${id}`, { rows: id === 'last' ? n : id === 'standings' ? drivers : 0 });
          }
          await look('classic', 'break');
          await run(`window.qaTheme = document.documentElement.dataset.theme || ''; document.documentElement.dataset.theme = 'light';`);
          await shot(`light-break-${n}`);
          await run(`document.documentElement.dataset.theme = qaTheme;`);
          await size(1366, 768);
          await shot(`break-${n}-classic-1366`);
          await size(1920, 1080);
          if (part('screen')) {
            if (!liveWin) await run(`api.liveOpen();`);
            for (let i = 0; i < 60 && !liveWin; i++) await wait(250);
            assert(liveWin, 'the second screen opens');
            await wait(1500);
            await size(1920, 1080, liveWin!);
            await run(CHECK + `LiveView.go('results');`, liveWin!);
            await wait(1500);
            await shot(`screen-break-${n}`, { w: liveWin! });
          }
          if (part('break')) {
            // the other heats, then Event over
            for (let i = 0; i < 12 && (await run(`return live.phase === 'between';`)); i++) {
              await run(`live.actions.start();`);
              await until(`return live.phase !== 'between';`, 5000);
              await until(`return ['between', 'review', 'finished'].includes(live.phase);`, 60000);
              if (await run(`return live.phase === 'review';`)) await run(`live.actions.finalize();`);
              await wait(800);
            }
            assert(
              await until(`const r = document.getElementById('raceover'); return !!r && !r.hidden && !!r.firstChild;`, 20000),
              cars + ' cars: Event over is shown'
            );
            for (const l of LOOKS) {
              await look(l);
              await shot(`event-${cars}-${l}`, { rows: drivers });
            }
            await look('classic');
            for (const id of ['last', 'heats'])
              if (await view(id)) await shot(`event-${cars}-classic-${id}`, { rows: id === 'last' ? n : 0 });
          }
          await leave();
          await wait(500);
        }
      if (part('shootout')) {
        // a Qualy Shootout: the break between two rounds, and its end
        await startRace({ sessionType: 'shootout', shootRounds: '0.2, 0.2' }, 12, 12, 'Qualy Shootout');
        await until(`return ['between', 'review'].includes(live.phase);`, 60000);
        if (await run(`return live.phase === 'review';`)) await run(`live.actions.finalize();`);
        assert(
          await until(`return live.phase === 'between' && !document.getElementById('racebreak').hidden;`, 20000),
          'the break of the shootout: ' + (await run('return live.phase;'))
        );
        await look('classic', 'break');
        await shot('shootout-break-classic');
        for (const id of ['last', 'standings']) if (await view(id)) await shot(`shootout-break-classic-${id}`, { rows: 12 });
        await run(`live.actions.start();`);
        await until(`return live.phase === 'review';`, 60000);
        await finish();
        for (const l of ['classic', 'endurance']) {
          await look(l);
          await shot(`shootout-${l}`, { rows: 12 });
        }
        await leave();
      }
      if (part('screen')) {
        await startRace({ sessionType: 'race', laps: 5 }, 20, 20, 'Club Sprint');
        await finish();
        await look('classic');
        await wait(1500);
        await run(`LiveView.go('results');`, liveWin!);
        await wait(1000);
        // (a subject of the second screen, put on by hand; that they take turns is checked after it)
        const put = (id: string) =>
          run(`document.querySelectorAll('.ro-view').forEach(v => v.classList.toggle('on', v.dataset.view === '${id}'));`, liveWin!);
        for (const l of ['classic', 'nightrace']) {
          await look(l);
          await wait(1200);
          for (const id of ['result', 'photo', 'story']) {
            await put(id);
            await wait(700);
            await shot(`screen-20-${l}-${id}`, { w: liveWin!, rows: id === 'result' ? 20 : id === 'photo' ? 12 : 0, scrolls: false });
          }
        }
        assert.match(
          await run(`return getComputedStyle(document.querySelector('.ro-big')).fontFamily;`, liveWin!),
          /Chakra/,
          'the headline has the font of its look'
        );
        await size(1366, 768, liveWin!);
        await put('result');
        await shot('screen-20-1366', { w: liveWin!, rows: 20 });
        await madeUp(24);
        await wait(1200);
        await shot('screen-24-1366', { w: liveWin!, rows: 24 });
        await madeUp(39);
        await wait(1200);
        await shot('screen-39-1366', { w: liveWin!, rows: 39, scrolls: true });
        const which = () => run(`return (document.querySelector('.ro-view.on') || { dataset: {} }).dataset.view;`, liveWin!);
        assert.equal(await which(), 'result');
        await wait(26000);
        assert.notEqual(await which(), 'result', 'the subjects of the second screen take turns');
        await leave();
      }
      if (part('screen')) {
        // the preview of Customization › Race Results Screen
        await run(
          `state.settings = await api.setSettings({ resultsLook: 'endurance' }); state.tab = 'custom'; state.customSub = 'resultscreen'; await render();`
        );
        await wait(1200);
        assert.equal(
          await run(`return document.querySelectorAll('.rlk-host .ro-tower .ro-row .car-roundel').length;`),
          6,
          'the preview shows its six cars'
        );
        await run(`document.querySelector('.rlk-prev').scrollIntoView({ block: 'end' });`);
        await wait(400);
        fs.writeFileSync(path.join(out, 'customization-preview.png'), (await win.webContents.capturePage()).toPNG());
      }
      await run(`state.settings = await api.setSettings({ resultsLook: 'follow' });`);
      const errors = await run('return qaErrors;');
      if (errors.length) problems.push('errors in the window: ' + errors.join(' | '));
      if (problems.length) throw Error(problems.length + ' problems:\n' + problems.join('\n'));
      console.log('RACE OVER PASSED');
      app.exit(0);
    } catch (e) {
      console.error(e);
      try {
        fs.writeFileSync(path.join(out, 'failure.png'), (await win.webContents.capturePage()).toPNG());
        console.error('window errors:', await run('return window.qaErrors||[];'));
      } catch {
        /* the window may be gone */
      }
      app.exit(1);
    }
  })
);
require('../../main');
