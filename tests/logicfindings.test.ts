'use strict';
// SlotForge Grid: logic findings of the 1.0 review, one test (or a few) for each. Every screen and limit counts the cars a race can have
// (Cars.MAX_CARS, 39), not the eight lanes of the analogue timer the app came from.
const test = require('node:test');
const assert = require('node:assert/strict');
const Cars = require('../renderer/cars.js');
(globalThis as Record<string, unknown>).Cars = Cars;

type Rec = Record<string, any>; // any: models, layouts and replies read back by the tests

test('finding 1: the plugin display host draws three car widgets for every car, and refuses more', async () => {
  const D = require('../renderer/plugindisplay.js');
  const { DisplayHost } = require('../plugindisplayhost.js');
  assert.equal(D.maxRequests(), Cars.MAX_CARS * 3);
  assert.ok(D.maxBytes() >= (128000 * D.maxRequests()) / 32, 'the total grows with the requests');
  const manifest = { id: 'demo.cars', display: { api: 2, widgets: [{ id: 'carw', scope: 'car', settings: [] }] } };
  const runtime = {
    store: { get: () => ({ current: { manifest } }), state: { plugins: [] } },
    state: () => ({ state: 'running' }),
    display: async (_id: string, p: Rec) => p.requests.map(() => ({ kind: 'text', text: 'ok' }))
  };
  const host = new DisplayHost(runtime);
  const keep = { clean: D.cleanSnapshot, forApi: D.forApi };
  D.cleanSnapshot = (x: unknown) => x; // (the snapshot is not under test here: plugindisplay.test.js checks it)
  D.forApi = (x: unknown) => x;
  test.after(() => Object.assign(D, { cleanSnapshot: keep.clean, forApi: keep.forApi }));
  const reqs = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      key: 'k' + i,
      kind: 'widgets',
      plugin: 'demo.cars',
      item: 'carw',
      lane: i % Cars.MAX_CARS,
      settings: {}
    }));
  const out = await host.render({}, reqs(D.maxRequests()));
  assert.equal(Object.values(out as Record<string, Rec>).filter(v => v.view).length, D.maxRequests(), 'every car has its three widgets');
  host.last = 0;
  await assert.rejects(() => host.render({}, reqs(D.maxRequests() + 1)), /request limit/);
});

test('finding 2: a custom avatar set covers every car: car 9 takes the set picture of car 1, as it takes the standard helmet of car 1', () => {
  const Av = require('../renderer/avatars.js');
  const o = { laneAvatars: { 1: 'data:image/png;base64,ONE', 3: 'data:image/png;base64,THREE', 12: 'data:image/png;base64,TWELVE' } };
  assert.equal(Av.forLane(o, 8), 'data:image/png;base64,ONE', 'car 9: the picture of car 1');
  assert.equal(Av.forLane(o, 34), 'data:image/png;base64,THREE', 'car 35: the picture of car 3');
  assert.equal(Av.forLane(o, 11), 'data:image/png;base64,TWELVE', 'a picture of its own first');
  assert.equal(Av.forLane(o, 9), Av.STANDARD[1], 'car 10: the set has no car 2, so the standard helmet of car 2');
  assert.equal(Av.slotOf(16), '1');
});

test('finding 3: the Home Head to head card counts every driver of the grid, not the first eight', () => {
  const H = require('../renderer/homestats.js');
  const ids = Array.from({ length: 12 }, (_, i) => 'd' + i);
  const sessions = [
    { sessionType: 'race', date: '2026-11-01', standings: ids.map((driverId, i) => ({ driverId, pos: i + 1, best: 9000 + i })) }
  ];
  const h = H.headToHead({ sessions, driverIds: ids, driverName: (id: string) => id.toUpperCase() });
  assert.equal(h.ids.length, 12, 'driver 9 and up are on the card');
  assert.equal(h.wins[0][11], 1, 'driver 1 was ahead of driver 12');
  assert.equal(h.met[10][11], 1);
  const all = Array.from({ length: 50 }, (_, i) => 'x' + i);
  assert.equal(H.headToHead({ sessions: [], driverIds: all }).ids.length, Cars.MAX_CARS, 'never more than a race can have');
});

test('finding 4: the Recent Events widget keeps the events of car 9 and up, with their car number', () => {
  const P = require('../renderer/pitwidgets.js');
  const cars = Array.from({ length: 12 }, (_, i) => ({ lane: i, driverName: 'D' + (i + 1) }));
  const eng = { status: 'running', cars, events: [3, 10, 11].map((car, i) => ({ type: 'pitstart', car, raceMs: 1000 * (i + 1) })) };
  const m = P.recent({ eng }, {});
  assert.deepEqual(
    m.rows.map((r: Rec) => r.lane),
    [11, 10, 3],
    'car 11 and 12 keep their slot'
  );
  assert.equal(P.recent({ eng }, { lanes: '10' }).total, 1, 'a widget for car 11 shows its event');
  assert.match(P.html('recentevents', m, {}), /<span class="pcw-lane">12<\/span>/);
});

test('finding 5: Try it in the Layout Editor runs the cars it says, and offers 2/4/8/12/20 up to the cars of the layout', () => {
  const W = require('../renderer/widgets.js');
  (globalThis as Rec).Widgets = W;
  const P = require('../renderer/widgetpreview.js');
  const LT = require('../renderer/layouttry.js');
  assert.equal(P.play({ lanes: 20, t: 30000, moment: 'racing' }).shared.eng.cars.length, 20, 'a sample race of 20 cars has 20 cars');
  assert.equal(P.play({ lanes: 12 }).shared.track.lanes, 12);
  const names = P.play({ lanes: 20 }).shared.eng.cars.map((c: Rec) => c.driverName);
  assert.equal(new Set(names).size, 20, 'every car has a name of its own');
  const layout = (n: number) => ({ widgets: Array.from({ length: n }, (_, lane) => ({ type: 'aiolane', lane })) });
  assert.equal(LT.lanesOf(layout(20)), 20);
  assert.deepEqual(LT.carChoices(20), [2, 4, 8, 12, 20]);
  assert.deepEqual(LT.carChoices(10), [2, 4, 8, 10], "up to the layout's own count");
  assert.deepEqual(LT.carChoices(4), [2, 4]);
  const ed: Rec = { draft: layout(12) };
  LT.start(ed);
  assert.equal(ed.play.lanes, 12);
  assert.match(LT.barHtml(ed), /Sample race · 12 cars/);
  assert.match(LT.barHtml(ed), /data-lt-lanes="12"/);
  assert.doesNotMatch(LT.barHtml(ed), /data-lt-lanes="20"/);
});

test('finding 6: a widget theme keeps the car look (number and colour) for car 9 and up', () => {
  const WT = require('../renderer/widgetthemes.js');
  for (const lane of [0, 8, 20, 38]) {
    const a = WT.attrs({ type: 'name', lane, theme: 'nightrace' }, {});
    assert.equal(a.data.wtLane, String(lane + 1), `car ${lane + 1} has its number`);
  }
  assert.equal(WT.attrs({ type: 'name', lane: 39, theme: 'nightrace' }, {}).data.wtLane, undefined, 'no car 40');
  assert.equal(WT.attrs({ type: 'clock', lane: null, theme: 'nightrace' }, {}).data.wtLane, undefined, 'a race widget has no car');
});

test('finding 7: the All-in-One Head to Head picks any two cars, and the widgets say car where a car is meant', () => {
  const A = require('../renderer/allinone.js');
  const o = A.options('aiohead');
  const pair = o.find((x: Rec) => x.key === 'pair');
  assert.deepEqual(pair.choices.at(-1), ['lanes', 'Two cars']);
  for (const [key, label] of [
    ['laneA', 'First car'],
    ['laneB', 'Second car']
  ]) {
    const f = o.find((x: Rec) => x.key === key);
    assert.equal(f.label, label);
    assert.equal(f.max, Cars.MAX_CARS, label + ': up to car 39');
  }
  const W = require('../renderer/widgets.js');
  assert.equal(W.def('pluginlane').label, 'Plugin car widget');
  assert.equal(W.def('textlane').label, 'Custom text (per car)');
  const P = require('../renderer/pitwidgets.js');
  const labels = P.options('recentevents').map((x: Rec) => x.label);
  assert.ok(labels.includes('Show cars') && labels.includes('Show car numbers'), 'Recent Events: cars');
});

test('finding 8: car statistics count the deslots the device saw, and guess from slow laps only where it saw nothing', () => {
  const C = require('../renderer/carstats.js');
  const T = [{ id: 't1', name: 'Oval', length: 20, lanes: 2, deslotTime: 3 }];
  const lap = (sessionId: string, time: number) => ({ carId: 'c1', trackId: 't1', time, sessionId, date: '2026-01-01T10:00:00Z' });
  const S = [
    // an oXigen race: the dongle saw 3 deslots of c1 (and c1 had one slow lap that was no deslot)
    { id: 'ox', sessionType: 'race', date: '2026-01-01', standings: [{ carId: 'c1', pos: 1, incidents: { deslots: 3, battery: 1 } }] },
    // an oXigen race where another car deslotted: the device counted, c1 had none
    {
      id: 'ox2',
      sessionType: 'race',
      date: '2026-01-02',
      standings: [
        { carId: 'c1', pos: 1 },
        { carId: 'c2', pos: 2, incidents: { deslots: 1 } }
      ]
    },
    // a Carrera race: nothing saved about deslots, so the slow laps are the guess
    { id: 'cu', sessionType: 'race', date: '2026-01-03', standings: [{ carId: 'c1', pos: 1, incidents: { pitLane: 1 } }] }
  ];
  const laps = [lap('ox', 2500), lap('ox', 4000), lap('ox2', 5000), lap('cu', 2500), lap('cu', 4500), lap('cu', 3500)];
  assert.equal(C.details({ id: 'c1' }, laps, S, T).deslots, 3 + 0 + 2, 'oXigen: 3 seen + 0 seen; Carrera: 2 slow laps');
  assert.equal(C.details({ id: 'c1' }, laps, S, T).deslotsSeen, 3, 'the source line: 3 seen by the device (the other 2 estimated)');
  assert.equal(C.details({ id: 'c1' }, laps, [], T).deslots, 4, 'without the sessions: every slow lap is the guess, as before');
});

test('finding 9: a Time Token car whose time is up (or that has none) stops: 0 %, also with car control off', () => {
  const CC = require('../renderer/carcontrol.js');
  const off = CC.options({});
  for (const st of ['idle', 'out']) assert.deepEqual(CC.limitOf({ lane: 0 }, off, st), { pct: 0, why: [{ src: 'token', pct: 0 }] }, st);
  for (const st of ['running', 'warning', undefined]) assert.equal(CC.limitOf({ lane: 0 }, off, st).pct, 100, String(st));
  assert.equal(CC.words(CC.limitOf({}, off, 'out')), '0 % (time is up)');
  assert.equal(CC.limitOf({ dmgLvl: 1 }, CC.options({ carControl: 'on' }), 'out').pct, 0, 'the lowest source wins');
});

test('finding 9: on the virtual oXigen dongle a car whose token time runs out gets top speed 0, and 255 again when time is added', async () => {
  const OL = require('../renderer/oxigenlink.js');
  const Tk = require('../renderer/tokens.js');
  const { createSim } = require('../renderer/oxigensim.js');
  const sim = createSim({ cars: 3 }),
    link = OL.createLink({ keepAliveMs: 0, minGapMs: 0 });
  const tokens = Tk.create({ lanes: 3 });
  let T = 0;
  const cars = [0, 1, 2].map(lane => ({ lane, laps: [] }));
  const ctx = {
    eng: () => ({ cars }),
    phase: () => 'running',
    flag: () => '',
    lights: () => 0,
    setup: {},
    slotIndex: (slot: number) => cars.findIndex(c => c.lane === slot),
    addressIndex: () => -1,
    crossCar() {},
    pitEdge() {},
    trackcall() {},
    timingFault() {},
    notice() {},
    log() {},
    actions: {},
    now: () => 0,
    tokenState: (i: number) => tokens.stateOf(cars[i].lane, T)
  };
  const wait = async (ok: () => boolean, what: string) => {
    const end = Date.now() + 3000;
    while (!ok() && Date.now() < end) await new Promise(res => setTimeout(res, 5));
    assert.ok(ok(), what);
  };
  try {
    assert.equal(await link.open(sim.asPort(5)), true, link.error);
    await wait(() => link.synced, 'the link syncs');
    tokens.add(0, 60000, T);
    tokens.add(1, 300000, T);
    const b = OL.bindRace(link, ctx, () => ({}));
    b.sync();
    await wait(() => sim.commands['3:2'] === 0, 'car 3 has no time: top speed 0');
    assert.equal(sim.commands['1:2'], undefined, 'car 1 has time: no limit sent');
    T = 61000;
    b.sync();
    await wait(() => sim.commands['1:2'] === 0, "car 1's time ran out: top speed 0");
    tokens.add(0, 60000, T);
    b.sync();
    await wait(() => sim.commands['1:2'] === 255, 'time added: full speed again');
    b.off();
  } finally {
    await link.close();
  }
});

test('finding 9: the token words say what each device does when the time is up', () => {
  const Tk = require('../renderer/tokens.js');
  assert.match(Tk.endText('oxigen'), /stops until time is added/);
  assert.match(Tk.endText('carrera'), /the car's laps no longer count\..*switch on Hold cars that must stand/);
  assert.match(Tk.endText('carrera', { cuHold: 'on' }), /stops until time is added/);
  assert.match(Tk.endText('arcpro'), /stops until time is added/);
  assert.doesNotMatch(Tk.endText('carrera'), /stop(s|ped)? (the|until)/);
  assert.doesNotMatch(Tk.endText(''), /switch/);
});

test('finding 10a: "Replace mine" with a track from a Timing file brings it in as a digital track, and keeps the Grid-only fields', () => {
  const T = require('../transfer.js');
  const bundle = {
    format: 'slotforge-timing-export',
    fileVersion: 1,
    items: { tracks: [{ id: 'tt', name: 'Club', lanes: 4, laneLengths: [30, 32, 34, 36], laneModifier: 'measured', outsideLane: 2 }] }
  };
  const list = T.matches(bundle, { tracks: [{ id: 'mine', name: 'Club' }] });
  const p = T.plan(bundle, list, { 'tracks:tt': 'replace' });
  const row = p.replace[0].row;
  assert.equal(p.replace[0].id, 'mine');
  assert.equal(row.length, 33, 'the mean of the lane lengths, as a copy gets');
  for (const k of ['laneLengths', 'laneModifier', 'outsideLane']) assert.ok(!Object.hasOwn(row, k), k + ' stays out');
  assert.ok(!Object.hasOwn(row, 'cars'), 'Cars that race at once (Grid only) is not emptied');
  const grid = { format: T.FORMAT, fileVersion: 1, items: { tracks: [{ id: 'gt', name: 'Club', lanes: 4, length: 30 }] } };
  const g = T.plan(grid, T.matches(grid, { tracks: [{ id: 'mine', name: 'Club' }] }), { 'tracks:gt': 'replace' }).replace[0].row;
  assert.equal(g.cars, '', 'a Grid file without the field still empties it (it is empty there)');
});

test('finding 10b: a slotcar of a Timing file that is already here by name is skipped unless chosen, and a copy never takes a library car name', () => {
  const T = require('../transfer.js');
  const car = { id: 'c1', brand: 'Slot.it', model: 'Porsche 962' };
  const bundle = { format: 'slotforge-timing-export', fileVersion: 1, items: { slotcars: [car] } };
  const list = T.matches(bundle, { slotcars: [{ id: 'lib1', brand: 'Slot.it', model: 'Porsche 962' }] });
  assert.equal(list[0].suggest, 'skip');
  const p = T.plan(bundle, list, {});
  assert.equal(p.skipped, 1, 'skipped without a choice');
  assert.equal(p.bundle.items.slotcars.length, 0);
  const grid = { ...bundle, format: T.FORMAT };
  assert.equal(
    T.matches(grid, { slotcars: [{ id: 'lib1', brand: 'Slot.it', model: 'Porsche 962' }] })[0].suggest,
    undefined,
    'a Grid file: as before'
  );
  // the shared library imports against an empty table: the library's cars are given for the clash check
  const data: Record<string, any> = { customFields: {} }; // any: the tables of an import by entity
  for (const e of T.ORDER) ((data[e] = []), (data.customFields[e] = []));
  T.apply({ data, saveNow() {} }, bundle, { others: { slotcars: [{ id: 'lib1', brand: 'Slot.it', model: 'Porsche 962' }] } });
  assert.equal(data.slotcars[0].model, 'Porsche 962 (imported)');
});

test('finding 10c: the note on a Timing file names the lane rotations it leaves out', () => {
  const T = require('../transfer.js');
  const c = T.check({
    format: 'slotforge-timing-export',
    fileVersion: 1,
    items: { tracks: [{ id: 't', name: 'Club' }], rotationsetups: [{ id: 'r', name: 'Rot' }] }
  });
  assert.ok(c.ok);
  assert.match(c.note, /lane rotations/);
});

test('finding 11: without a release address the update check says so plainly, offers no Check now, and never calls a release newer', async () => {
  const fs = require('node:fs'),
    os = require('node:os'),
    path = require('node:path'),
    vm = require('node:vm');
  const U = require('../update-check.cjs');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'grid-update-'));
  try {
    // a profile that remembers a release (from a copy that knew its address), opened by one that does not
    fs.writeFileSync(
      path.join(profile, 'update-check.json'),
      JSON.stringify({
        version: 1,
        enabled: true,
        lastCheck: 1,
        latest: { version: '9.0.0', tag: 'v9.0.0', publishedAt: '', notes: [], assets: [] }
      })
    );
    const u = new U.UpdateCheck({ profile, current: '1.0.0', homepage: undefined, appName: 'Grid', fetch: async () => ({}) });
    const s = u.status();
    assert.ok(s.unavailable, 'status says the check is unavailable');
    assert.equal(s.latest, null, 'no newer release without a repository');
    assert.equal(s.notify, false);
    // the Updates card, drawn with a minimal page
    type Node = Rec;
    const make = (tag: string): Node => {
      const n: Node = { tag, children: [], dataset: {}, className: '', textContent: '', attrs: {} };
      n.append = (...c: Node[]) => n.children.push(...c);
      n.replaceChildren = (...c: Node[]) => (n.children = [...c]);
      n.setAttribute = (k: string, v: string) => (n.attrs[k] = v);
      n.insertBefore = (c: Node) => n.children.push(c);
      n.querySelector = (sel: string) => {
        const want = sel.replace(/^\./, ''),
          walk = (x: Node): Node | null => {
            for (const c of x.children || []) {
              if (typeof c === 'object' && String(c.className).split(' ').includes(want)) return c;
              const f = typeof c === 'object' ? walk(c) : null;
              if (f) return f;
            }
            return null;
          };
        return walk(n);
      };
      return n;
    };
    const text = (n: Node): string =>
      typeof n === 'string' ? n : [n.textContent || '', ...(n.children || []).map(text)].filter(Boolean).join(' ');
    const ids = (n: Node): string[] => (typeof n === 'object' ? [n.id || '', ...(n.children || []).flatMap(ids)].filter(Boolean) : []);
    const host = make('div');
    const ctx: Rec = {
      document: { createElement: make, getElementById: () => null, querySelector: () => null, body: make('body') },
      api: { updateCheck: async (action: string) => ({ value: action === 'status' ? s : null }), onUpdateChange: () => {} },
      console
    };
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'update-ui.js'), 'utf8'), ctx);
    ctx.UpdateUI.start({ settings: host, appName: 'Grid' });
    await new Promise(res => setTimeout(res, 20));
    const all = text(host);
    assert.match(all, /Grid has no published releases yet; update checks start with the first public release\./);
    assert.doesNotMatch(all, /does not know where its releases are published/);
    assert.ok(!ids(host).includes('update-check-now'), 'no Check now');
    assert.ok(!ids(host).includes('update-toggle'), 'no switch');
  } finally {
    fs.rmSync(profile, { recursive: true, force: true });
  }
});

test('finding 13a: on a race display (the Live Race page on a phone) a crowded widget keeps its value visible; only the Layout Editor hides it', () => {
  const fs = require('node:fs'),
    path = require('node:path');
  const css = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'widgetsettings.css'), 'utf8');
  assert.match(css, /\.lw\.wf-crowded>\.lw-val\{visibility:hidden\}/, 'the editor still hides it, with its hint');
  assert.match(css, /\.canvas\.live \.lw\.wf-crowded>\.lw-val\{visibility:visible\}/, 'a live canvas shows the value');
  assert.match(css, /\.canvas\.live \.lw\.wf-crowded::before\{display:none\}/, 'without the editor hint');
  // (the live canvases are "canvas live": the race screen, the Live Race page and the second screen; the editor's is "canvas")
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'liveview.ts'), 'utf8'), /class="canvas live" id="lv-canvas"/);
});
