'use strict';
// SlotForge Grid 1.1.2: the sector widgets and the Timing Colours, from SlotForge Timing 2.10.0, on Grid's own sector times (the Carrera
// Check Lanes, renderer/sectortimes.ts): the colour kinds (a missed Check Lane has no time, never "slower"), 1 to 12 sectors, the three
// All-in-One cards (allinone.ts) with and without sectors, the Sectors folder (one Sector widget with a sector setting, Best Sector, Ideal
// Lap), the second screen (liveshare.ts), the Timing Colours (frame.ts), and the Sector Bar in place of the old Sector Times widget.
const test = require('node:test');
const assert = require('node:assert/strict');
const St = require('../renderer/sectortimes.js');
const A = require('../renderer/allinone.js');
const Wd = require('../renderer/widgets.js');
const Tm = require('../renderer/timing.js');
const E = require('../renderer/engine.js');
const Share = require('../renderer/liveshare.js');
const F = require('../renderer/frame.js');

type Rec = Record<string, any>; // any: the stand-ins and what they record, read back by the tests

// a lap of car i from t through sensors 2..n (the Check Lanes), each sector `ms` long; skip: a Check Lane that missed the car
function lap(tr: Rec, i: number, t: number, ms: number[], skip: number[] = []) {
  let at = t;
  ms.forEach((x, k) => {
    at += x;
    if (k < ms.length - 1) {
      if (!skip.includes(k + 2)) tr.cross(i, k + 2, at);
    } else tr.cross(i, 1, at);
  });
  return at;
}
// a race of two cars with sector times (n sectors) on the engine, and the timing screen's view of it at `now`
function race(n = 4) {
  const e = E.createRace({
    type: 'race',
    laps: 50,
    minLap: 100,
    entries: [
      { lane: 0, driverName: 'Anna', driverId: 'a' },
      { lane: 1, driverName: 'Ben', driverId: 'b' }
    ]
  });
  e.start(0);
  const tr = St.createTracker({ count: n });
  const a = Array.from({ length: n }, (_, k) => 1000 + k * 10),
    b = Array.from({ length: n }, (_, k) => 1005 + k * 10 - (k === 1 ? 20 : 0));
  let ta = 0,
    tb = 0;
  tr.cross(0, 1, 0);
  tr.cross(1, 1, 0);
  for (let l = 0; l < 3; l++) {
    const na = lap(
        tr,
        0,
        ta,
        a.map(x => x + l * 3)
      ),
      nb = lap(tr, 1, tb, b);
    e.cross(0, na);
    e.cross(1, nb);
    ta = na;
    tb = nb;
  }
  tr.cross(0, 2, ta + 1000); // (car 1 is in sector 2 of its lap)
  e.cars.forEach((c: SF.Car, i: number) => {
    c.splits = tr.car(i);
  });
  return { e, tr, now: ta + 1400 };
}
const context = (eng: SF.Race, now: number) => ({
  raceId: 'sec',
  eng,
  now,
  phase: eng.status,
  setup: { name: 'Club night', sessionType: 'race', laps: 50 },
  track: { name: 'Club track' },
  layout: { widgets: [], laneColors: [] },
  base: { personal: new Map(), track: Infinity },
  flash: new Map(),
  bestBy: new Map(),
  bestAll: Infinity
});
const draw = (e: SF.Race, now: number, type: string, opt: Rec = {}, lane = 0) =>
  Tm.content({ ...Wd.newWidget(type, lane, 0, 0), opt }, Share.makeShared(context(e, now))).html;

test('the colour kinds: purple the session best, green the own best, yellow slower, grey no time', () => {
  assert.equal(St.kindOf(1000, 1000, 1000), 'best');
  assert.equal(St.kindOf(1010, 1010, 1000), 'pb');
  assert.equal(St.kindOf(1020, 1010, 1000), 'slow');
  assert.equal(St.kindOf(null, 1010, 1000), 'none');
  assert.equal(St.kindOf(undefined, null, null), 'none');
});

test('a missed Check Lane: its two sectors have no time (none), never slower', () => {
  const tr = St.createTracker({ count: 4 });
  tr.cross(0, 1, 0);
  let t = lap(tr, 0, 0, [1000, 1100, 1200, 1300]);
  t = lap(tr, 0, t, [1050, 1150, 1250, 1350], [3]);
  const c = { lane: 0, laps: [4600, 4800], best: 4600, splits: tr.car(0) };
  assert.deepEqual(c.splits.last, [1050, null, null, 1350]);
  const v = St.view(c, [c], t + 10);
  assert.deepEqual(
    v.last.map((x: Rec) => x.kind),
    ['slow', 'none', 'none', 'slow']
  );
  assert.equal(v.last[1].ms, null);
});

test('the session best leaves out virtual and disqualified cars; their own bests stay green', () => {
  const mk = (best: number[], o: Rec = {}) => ({
    lane: 0,
    laps: [],
    splits: { n: 3, cur: [null, null, null], last: best, best, theo: null, laps: 1, run: null },
    ...o
  });
  const a = mk([1000, 1000, 1000]),
    dq = mk([900, 1100, 1100], { dq: true }),
    ghost = mk([800, 800, 800], { virtual: true });
  const cars = [a, dq, ghost];
  assert.deepEqual(St.bestOfCars(cars), [1000, 1000, 1000]);
  assert.deepEqual(
    St.view(a, cars, 0).last.map((x: Rec) => x.kind),
    ['best', 'best', 'best']
  );
  assert.deepEqual(
    St.view(dq, cars, 0).last.map((x: Rec) => x.kind),
    ['pb', 'pb', 'pb'],
    'a disqualified car is never purple'
  );
});

test('N sectors: 4 and 12 Check Lane sectors, the sector being driven runs against the own best', () => {
  for (const n of [4, 12]) {
    const { e, now } = race(n);
    const v = St.view(e.cars[0], e.cars, now);
    assert.equal(v.n, n);
    assert.equal(v.now.length, n);
    assert.equal(v.best.length, n);
    assert.deepEqual([v.now[0].ms, v.now[0].kind], [1000, 'best'], 'sector 1 of the lap being driven is done');
    assert.equal(v.now[1].kind, 'run');
    assert.equal(v.now[1].ms, 400);
    assert.ok(v.now[1].progress > 0.35 && v.now[1].progress < 0.45, 'against the own best of sector 2');
    assert.ok(v.now.slice(2).every((x: Rec) => x.kind === 'none'));
    assert.equal(v.ideal, e.cars[0].splits.theo);
    const bar = draw(e, now, 'aiosectors');
    const tiles = (h: string) => [...h.matchAll(/<div class="aio-cell aio-sector [^"]*" style="([^"]*)"><small>(?:Best )?S(\d+)</g)];
    for (const type of ['aiosectors', 'aiobestsectors']) {
      const t = tiles(draw(e, now, type));
      assert.deepEqual(
        t.map(x => Number(x[2])),
        Array.from({ length: n }, (_, k) => k + 1),
        type + ': a cell for every sector'
      );
      // (a standard card: one row for up to 4 sectors, two for 12)
      const tops = new Set(t.map(x => /--is:([\d.]+)%/.exec(x[1])![1]));
      assert.equal(tops.size, n > 4 ? 2 : 1, type + ' rows');
    }
    assert.match(bar, /<small>S1</);
    const tower = draw(e, now, 'aiosectortower');
    assert.equal((tower.match(/class="aio-sec-c /g) || []).length, n * 2, n + ' columns for each car');
    assert.match(tower, new RegExp(`<span>S${n}</span>`));
    if (n >= 7) assert.match(tower, /aio-sec-tower aio-sec-dense/, 'a smaller font from 7');
    else assert.doesNotMatch(tower, /aio-sec-dense/);
  }
});

test('the cards: tiles in the Timing Colours, cars by roundel and name, the tower in race order', () => {
  for (const type of ['aiosectors', 'aiobestsectors', 'aiosectortower']) assert.ok(A.TYPES.has(type), type);
  assert.equal(Wd.def('aiosectortower').perLane, false);
  assert.ok(Wd.def('aiosectors').perLane && Wd.def('aiobestsectors').perLane);
  const { e, now } = race(4);
  const bar = draw(e, now, 'aiosectors');
  assert.match(bar, /class="car-roundel[^"]*" data-car="1"/, "the car's roundel");
  assert.match(bar, /<strong>Anna<\/strong>/);
  assert.match(bar, /aio-sector aio-tc-best"[^>]*><small>S1<\/small><b>1\.000/, 'S1 of the lap being driven: the session best');
  assert.match(bar, /aio-tc-run" style="[^"]*;--p:\d+(\.\d)?%"><small>S2<\/small><b>0\.4</);
  assert.match(bar, /<small>Last lap<\/small>/);
  const alone = draw(e, now, 'aiosectors', { sectorwho: false });
  assert.doesNotMatch(alone, /car-roundel|Anna/, 'Car and driver switched off');
  const best = draw(e, now, 'aiobestsectors', {}, 1);
  assert.match(best, /data-car="2"[\s\S]*<strong>Ben<\/strong>/);
  assert.match(best, /aio-tc-pb"[^>]*><small>Best S1<\/small><b>1\.005/, "Ben's own best");
  assert.match(best, /aio-tc-best"[^>]*><small>Best S2<\/small><b>0\.995/, 'the session best');
  assert.match(best, /<small>Ideal lap<\/small>/);
  const tower = draw(e, now, 'aiosectortower');
  assert.ok(tower.indexOf('Anna') > 0 && tower.indexOf('Ben') > 0);
  assert.match(tower, /data-car="2"[\s\S]*Ben[\s\S]*data-car="1"[\s\S]*Anna/, 'race order: Ben leads');
  assert.doesNotMatch(tower, /aio-sec-none/);
  assert.match(draw(e, now, 'aiosectortower', { sectorlap: false }), /<span>S4<\/span><\/div>/, 'no Last column');
});

test('without sector times (oXigen, no Check Lanes): a one-line note', () => {
  const { e, now } = race(4);
  e.cars.forEach((c: SF.Car) => delete c.splits);
  const note = /Sector times need Carrera Check Lanes on the track \(Tracks › Sectors\)\./;
  for (const type of ['aiosectors', 'aiobestsectors', 'aiosectortower']) {
    const h = draw(e, now, type);
    assert.match(h, note, type);
    assert.doesNotMatch(h, /<small>(Best )?S1<|aio-sec-c /, type + ': no empty tiles');
  }
  assert.match(String(Wd.sampleOf(Wd.def('aiosectors'), 0, {})), /<small>S3</, 'the editor sample has sectors');
  // a car that has not crossed the line yet, in a race with sector times: its sectors without a time, not the note
  const r = race(3);
  delete r.e.cars[1].splits;
  const waits = draw(r.e, r.now, 'aiosectors', {}, 1);
  assert.doesNotMatch(waits, note);
  assert.equal((waits.match(/aio-sector aio-tc-none"[^>]*><small>S\d<\/small><b>—</g) || []).length, 3);
});

test('a device without sectors (oXigen, Scalextric Pro): the widgets say so quietly; with sectors, on Carrera and without hardware nothing changes', () => {
  const { e, now } = race(3);
  const splits = e.cars.map((c: SF.Car) => c.splits),
    types = ['sector', 'bestsector', 'aiosectors', 'aiobestsectors', 'aiosectortower'],
    all = () => types.map(t => draw(e, now, t)),
    on = (device: string) => {
      e.cfg.device = device;
      return all();
    };
  const plain = all();
  for (const d of ['none', 'carrera', 'oxigen', 'arcpro']) assert.deepEqual(on(d), plain, d + ': a race with sector times');
  e.cars.forEach((c: SF.Car) => delete c.splits);
  delete e.cfg.device;
  const empty = all();
  assert.equal(empty[0], '–');
  for (const d of ['none', 'carrera']) assert.deepEqual(on(d), empty, d + ': as before');
  for (const [d, name] of [
    ['oxigen', 'oXigen'],
    ['arcpro', 'Scalextric Pro']
  ]) {
    const h = on(d);
    for (const k of [0, 1]) assert.equal(h[k], '<span class="sec-none"><b>No sectors</b></span>', d);
    for (const k of [2, 3, 4]) {
      assert.ok(h[k].includes(`${name} has no sectors: sector times need Carrera Check Lanes.`), d + ' ' + types[k]);
      assert.doesNotMatch(h[k], /on the track \(Tracks/, 'nothing you could add');
    }
    assert.doesNotMatch(h[3], /Ideal lap|To find/);
    assert.match(h[3], /<small>Best/, 'the best lap keeps its place');
    // a card whose own choice is the ideal lap
    const card = draw(e, now, 'aiodriver', { cell0: 'ideal', cell1: 'tofind' });
    assert.equal((card.match(/<b[^>]*>No sectors<\/b>/g) || []).length, 2, d);
  }
  // one car without sector times in a race that has them (it has not crossed the line yet): a dash, not "No sectors"
  e.cars[0].splits = splits[0];
  assert.equal(draw(e, now, 'sector', {}, 1), '–');
});

test('the Layout Editor: a note on a sector widget while the timing hardware has no sectors', () => {
  const DW = require('../renderer/devicewords.js');
  assert.match(
    DW.sectorNote('oxigen'),
    /<span class="dvt">OX<\/span><b>No sector times on oXigen<\/b><p>Sector times come from Carrera Check Lanes\. With oXigen as the timing hardware this widget has nothing to show; in a race it says "No sectors"\.<\/p>/
  );
  assert.match(
    DW.sectorNote('arcpro', true),
    /<span class="dvt">ARC<\/span><b>No sector times on Scalextric Pro<\/b>.*in a race it says why/
  );
  for (const d of ['none', '', undefined, 'carrera']) assert.equal(DW.sectorNote(d), '');
});

test('the Sectors folder: one Sector widget with a sector setting, Best Sector', () => {
  const { e, now } = race(4);
  assert.deepEqual(
    Wd.def('sector').options.map((o: Rec) => [o.key, o.min, o.max, o.default]),
    [['sector', 1, 12, 1]]
  );
  assert.equal(Wd.titleOf({ type: 'sector', opt: { sector: 3 } }), 'Sector 3');
  assert.equal(Wd.titleOf({ type: 'bestsector', opt: { sector: 12 } }), 'Best S12');
  assert.equal(Wd.titleOf({ type: 'sector', opt: { sector: 40 } }), 'Sector 12');
  const one = (type: string, opt: Rec, lane = 0) => Tm.content({ type, lane, opt }, Share.makeShared(context(e, now)));
  assert.equal(one('sector', { sector: 1 }).html, '1.000', 'sector 1 of the lap being driven');
  const s3 = e.cars[0].splits.last[2];
  assert.equal(one('sector', { sector: 3 }).html, E.fmtTime(s3), 'not reached yet: of the last lap');
  assert.equal(one('bestsector', { sector: 1 }, 1).html, '1.005');
  assert.equal(
    one('bestsector', { sector: 1 }, 1).color,
    'var(--tc-text-green,#2bd94a)',
    'green: the own best (the theme shade, through --tc-text-green)'
  );
  assert.equal(one('bestsector', { sector: 2 }, 1).color, 'var(--tc-text-purple,#b36bff)', 'purple: the session best');
  assert.equal(one('sector', { sector: 9 }).html, '–', 'a sector the track does not have');
  // My colours colour the single widgets too
  const own = Tm.content(
    { type: 'bestsector', lane: 1, opt: { sector: 2 }, appearance: { tcSource: 'custom', tcBestColor: '#123456' } },
    Share.makeShared(context(e, now))
  );
  assert.equal(own.color, '#123456');
});

test('the second screen gets the splits (and the sector being driven): the cards draw the same', () => {
  const { e, now } = race(4);
  const ctx = context(e, now),
    v = Share.viewer();
  v.feedStatic(JSON.parse(JSON.stringify(Share.packStatic(ctx))));
  v.feedDynamic(JSON.parse(JSON.stringify(Share.packDynamic(ctx))), now);
  const remote = v.shared(now);
  assert.deepEqual(remote.eng.cars[0].splits.run, e.cars[0].splits.run);
  for (const type of ['aiosectors', 'aiobestsectors', 'aiosectortower', 'sector', 'bestsector']) {
    const w = { ...Wd.newWidget(type, 0, 0, 0), opt: { sector: 2 } };
    const here = Tm.content(w, Share.makeShared(ctx)).html;
    assert.equal(Tm.content(w, remote).html, here, type);
  }
});

test('Timing Colours: theme colours add nothing; My colours put the four colours (and text that reads on them) on the widget', () => {
  assert.equal(F.timingColours({}, {}), '');
  const css = F.timingColours({ appearance: { tcSource: 'custom', tcSlowColor: '#ff8a1f', tcBestColor: 'red;}' } }, {});
  assert.match(css, /--tc-slow:#ff8a1f;--tc-slow-ink:#0b0d10/);
  assert.match(css, /--tc-best:#a44bf5;--tc-best-ink:#ffffff/, 'a damaged colour falls back to the default');
  assert.match(css, /--tc-pb:#2bd94a/);
  assert.match(css, /--tc-none:#5b6470/);
  assert.match(F.timingColours({}, { widgetAppearance: { tcSource: 'custom', tcPbColor: '#00ff00' } }), /--tc-pb:#00ff00/);
  assert.equal(F.timingColours({ appearance: { tcSource: 'theme' } }, {}), '');
  const a = F.appearance({}, {});
  assert.deepEqual(
    [a.tcSource, a.tcBestColor, a.tcPbColor, a.tcSlowColor, a.tcNoneColor],
    ['theme', '#a44bf5', '#2bd94a', '#ffd600', '#5b6470']
  );
  assert.equal(F.modern({ appearance: { tcSource: 'custom' } }, {}), false, "setting them keeps a widget's original frame");
  const fs = require('fs'),
    path = require('path');
  const css2 = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'allinone.css'), 'utf8');
  for (const k of ['best', 'pb', 'slow', 'none']) assert.match(css2, new RegExp(`var\\(--tc-${k},#`), 'the theme colour as fallback: ' + k);
});

test('the folder after Lap Times and Records; Sector Times is gone; the Carrera layout has the Sector Bar', () => {
  const groups = [...new Set(Wd.REGISTRY.map((d: SF.WidgetKind) => d.group))];
  assert.equal(groups[groups.indexOf('Lap Times and Records') + 1], 'Sectors');
  assert.deepEqual(
    Wd.REGISTRY.filter((d: SF.WidgetKind) => d.group === 'Sectors').map((d: SF.WidgetKind) => d.label),
    ['Sector', 'Best Sector']
  );
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'renderer', 'editor.js'), 'utf8');
  const order = (src.match(/const GROUP_ORDER = \[([^\]]*)\]/) || [, ''])[1].split(',').map((x: string) => x.trim().replace(/^'|'$/g, ''));
  assert.equal(order[order.indexOf('Lap Times and Records') + 1], 'Sectors');
  assert.ok(!Wd.REGISTRY.some((d: SF.WidgetKind) => d.type === 'sectortimes'), 'the old Sector Times widget is gone');
  const L = Wd.defaultLayout(6, 'carrera');
  const bar = L.widgets.filter((w: SF.Widget) => w.type === 'aiosectors');
  assert.equal(bar.length, 1, 'the Carrera layout has a Sector Bar');
  assert.ok(
    bar.every((w: SF.Widget) => w.x! + w.w <= Wd.U && w.y! + w.h <= Wd.heightOf(L)),
    'inside the page'
  );
  const box = (w: SF.Widget) => [w.x!, w.y!, w.x! + w.w, w.y! + w.h];
  const [x0, y0, x1, y1] = box(bar[0]);
  const overlaps = L.widgets.filter((w: SF.Widget) => {
    if (w === bar[0]) return false;
    const [a0, b0, a1, b1] = box(w);
    return a0 < x1 && a1 > x0 && b0 < y1 && b1 > y0;
  });
  assert.deepEqual(
    overlaps.map((w: SF.Widget) => w.type),
    [],
    'it covers no other widget'
  );
});
