'use strict';
// SlotForge Digital, phase 7: sector times from the Carrera Check Lanes (renderer/sectortimes.ts): the splits, the bests and the theoretical
// best; the virtual Control Unit's Check Lanes reaching the tracker through the Carrera binding (carrerarace.ts); the Sector times widget
// (timing.ts); what a result keeps and the race report's "Sector times" page (racereport.ts sectorsPage).
const test = require('node:test');
const assert = require('node:assert/strict');
const St = require('../renderer/sectortimes.js');
const P = require('../renderer/carreraprotocol.js');
const { createSim } = require('../renderer/carrerasim.js');
const { bind } = require('../renderer/carrerarace.js');
const Tm = require('../renderer/timing.js');
const Wd = require('../renderer/widgets.js');
const RR = require('../renderer/racereport.js');

type Rec = Record<string, any>; // any: the stand-ins and what they record, read back by the tests

// a lap of car i from t: finish, then the Check Lanes after s1 and s1 + s2, the next finish after s1 + s2 + s3. skip: a sensor left out
function lap(tr: Rec, i: number, t: number, [s1, s2, s3]: number[], skip: number[] = []) {
  if (!skip.includes(2)) tr.cross(i, 2, t + s1);
  if (!skip.includes(3)) tr.cross(i, 3, t + s1 + s2);
  tr.cross(i, 1, t + s1 + s2 + s3);
  return t + s1 + s2 + s3;
}

test('normal laps: the splits of the last lap and of the lap that runs, the bests and the theoretical best', () => {
  const tr = St.createTracker();
  assert.equal(tr.cross(0, 1, 1000), 'start');
  assert.equal(tr.car(0), null, 'no Check Lane seen yet: no sectors');
  let t = lap(tr, 0, 1000, [3000, 3500, 4000]);
  assert.equal(tr.count(), 3, 'the highest sensor seen: 3 sectors');
  assert.deepEqual(tr.car(0).last, [3000, 3500, 4000]);
  t = lap(tr, 0, t, [2900, 3600, 3900]);
  const c = tr.car(0);
  assert.deepEqual(c.last, [2900, 3600, 3900]);
  assert.deepEqual(c.best, [2900, 3500, 3900]);
  assert.equal(c.theo, 10300);
  assert.equal(c.laps, 2);
  // the lap that runs: sector 1 is known once the first Check Lane is crossed (and counts for the best at once)
  assert.equal(tr.cross(0, 2, t + 2800), 'split');
  assert.deepEqual(tr.car(0).cur, [2800, null, null]);
  assert.equal(tr.car(0).best[0], 2800);
  // the session best and whose it is
  tr.cross(1, 1, 500);
  lap(tr, 1, 500, [3100, 3400, 4100]);
  assert.deepEqual(tr.best(), [
    { ms: 2800, car: 0 },
    { ms: 3400, car: 1 },
    { ms: 3900, car: 0 }
  ]);
});

test('a missed Check Lane: the two sectors around it have no split, the others stand, and the theoretical best waits for a measured one', () => {
  const tr = St.createTracker({ count: 3 });
  tr.cross(0, 1, 0);
  let t = lap(tr, 0, 0, [3000, 3500, 4000], [3]); // (Check Lane 3 missed: sectors 2 and 3 of this lap have no time)
  assert.equal(tr.count(), 3, 'the track says 3 sectors, though only sensor 2 was seen');
  assert.deepEqual(tr.car(0).last, [3000, null, null]);
  assert.deepEqual(tr.car(0).best, [3000, null, null]);
  assert.equal(tr.car(0).theo, null);
  t = lap(tr, 0, t, [3100, 3400, 4100], [2]); // (Check Lane 2 missed: sectors 1 and 2)
  assert.deepEqual(tr.car(0).last, [null, null, 4100]);
  assert.deepEqual(tr.car(0).best, [3000, null, 4100]);
  assert.equal(tr.car(0).theo, null);
  lap(tr, 0, t, [3200, 3450, 4200]);
  assert.deepEqual(tr.car(0).best, [3000, 3450, 4100]);
  assert.equal(tr.car(0).theo, 10550);
});

test('out of order: a late Check Lane goes into its own lap, an older finish is left out; fresh drops the lap that runs', () => {
  const tr = St.createTracker({ count: 3 });
  tr.cross(0, 1, 0);
  tr.cross(0, 2, 3000);
  tr.cross(0, 1, 10000); // (Check Lane 3 at 6500 comes after this finish)
  assert.deepEqual(tr.car(0).last, [3000, null, null]);
  assert.equal(tr.cross(0, 3, 6500), 'late');
  assert.deepEqual(tr.car(0).last, [3000, 3500, 3500]);
  assert.equal(tr.car(0).theo, 10000);
  // two Check Lanes that arrive swapped within the lap that runs
  tr.cross(0, 3, 16400);
  tr.cross(0, 2, 12900);
  assert.deepEqual(tr.car(0).cur, [2900, 3500, null]);
  assert.equal(tr.cross(0, 1, 9000), 'ignored', 'a finish older than the lap it would close');
  assert.equal(tr.cross(0, 1, 20000), 'lap');
  assert.deepEqual(tr.car(0).last, [2900, 3500, 3600]);
  // a pause: the next crossing is fresh, the time across the pause is no split
  assert.equal(tr.cross(0, 2, 60000, true), 'ignored');
  assert.equal(tr.cross(0, 1, 70000), 'start');
  assert.equal(tr.car(0).laps, 2);
  assert.equal(tr.cross(0, 2, 72000), 'split');
  // a Check Lane before the car's first finish has no start
  assert.equal(tr.cross(5, 2, 1000), 'ignored');
});

test('one Check Lane: 2 sectors; a second one seen later makes it 3 and the bests are worked out again', () => {
  const tr = St.createTracker();
  tr.cross(0, 1, 0);
  tr.cross(0, 2, 4000);
  tr.cross(0, 1, 10000);
  assert.equal(tr.count(), 2);
  assert.deepEqual(tr.car(0).best, [4000, 6000]);
  tr.cross(0, 2, 14000);
  tr.cross(0, 3, 17000);
  tr.cross(0, 1, 20000);
  assert.equal(tr.count(), 3);
  assert.deepEqual(tr.car(0).best, [4000, 3000, 3000], 'sector 2 is now Check Lane 2 to 3: the 6 s of the first lap spanned two');
  tr.reset();
  assert.equal(tr.count(), 0);
  assert.equal(tr.car(0), null);
});

test('the helpers: the theoretical best, the session best, the colour of a split, what a result keeps', () => {
  assert.equal(St.theoretical([1000, 2000, 3000]), 6000);
  assert.equal(St.theoretical([1000, null, 3000]), null);
  assert.equal(St.theoretical([]), null);
  assert.deepEqual(St.sessionBest([[1000, 2100], null, [1100, 2000]]), [
    { ms: 1000, car: 0 },
    { ms: 2000, car: 2 }
  ]);
  assert.equal(St.colourOf(1000, 1000, 1000), 'sb');
  assert.equal(St.colourOf(1050, 1050, 1000), 'pb');
  assert.equal(St.colourOf(1100, 1050, 1000), '');
  assert.equal(St.colourOf(null, 1050, 1000), '');
  assert.deepEqual(St.saved({ n: 3, cur: [], last: null, best: [3000, 3500, 4000], theo: 10500, laps: 3 }), {
    best: [3000, 3500, 4000],
    theoretical: 10500
  });
  assert.deepEqual(St.saved({ n: 3, cur: [], last: null, best: [3000, null, null], theo: null, laps: 1 }), {
    best: [3000, null, null],
    theoretical: null
  });
  assert.equal(St.saved({ n: 3, cur: [], last: null, best: [null, null, null], theo: null, laps: 0 }), null);
  assert.equal(St.saved(undefined), null);
});

// the virtual Control Unit with two Check Lanes, read as the link reads it (framer, decode, the event tracker), its events to the binding
// through a stand-in link, the binding's sector crossings to a real tracker
function fakeLink(version = '5339') {
  const ev = new Set<(e: Rec) => void>();
  const link: Rec = {
    connected: true,
    lost: false,
    gap: null,
    versionInfo: P.versionInfo(version),
    status: { start: 0, mode: 0, fuel: [15, 15, 15, 15, 15, 15, 0, 0], pitMask: 0 },
    on(f: (e: Rec) => void) {
      ev.add(f);
      return () => ev.delete(f);
    },
    onStatus: () => () => {},
    send: () => Promise.resolve(true),
    emit(e: Rec) {
      ev.forEach(f => f(e));
    }
  };
  return link;
}
test('the virtual Control Unit with 2 Check Lanes: its crossings reach the sector times through the Carrera binding', () => {
  let t = 1000;
  const sim = createSim({
    now: () => t,
    random: () => 0.5,
    checkLanes: 2,
    cars: [
      { address: 1, lapMs: 6000, noise: 0 },
      { address: 2, lapMs: 7500, noise: 0 }
    ]
  });
  const framer = P.createFramer('serial'),
    events = new P.EventTracker(),
    link = fakeLink(),
    tracker = St.createTracker(),
    cars = [
      { lane: 0, address: null },
      { lane: 1, address: null }
    ],
    logs: Rec[] = [],
    got: Rec[] = [];
  let phase = 'running',
    inFlight = false;
  const eng = { cars, fuel: { on: false } };
  const ctx = {
    eng: () => eng,
    phase: () => phase,
    flag: () => 'green',
    lights: () => 0,
    setup: {},
    slotIndex: (slot: number) => cars.findIndex(c => c.lane === slot),
    addressIndex: () => -1,
    crossCar: () => {},
    sectorCross: (i: number, sector: number, at: number, o?: Rec) => {
      got.push({ i, sector, at, fresh: !!(o && o.fresh) });
      tracker.cross(i, sector, at, !!(o && o.fresh));
    },
    pitEdge: () => {},
    trackcall: () => {},
    timingFault: () => {},
    notice: () => {},
    log: (kind: string, i: number, data: Rec) => logs.push({ kind, i, ...data }),
    actions: {},
    now: () => t
  };
  const b = bind(link, ctx);
  sim.onData((bytes: Uint8Array) => {
    for (const f of framer.push(bytes)) {
      inFlight = false;
      for (const e of events.push(P.decode(f), t)) link.emit(e);
    }
  });
  sim.start();
  for (const end = t + 40000; t < end;) {
    t += 10;
    sim.tick();
    if (!inFlight) {
      inFlight = true;
      sim.write(P.frame({ cmd: 'poll' }));
    }
  }
  assert.deepEqual([...new Set(got.map(g => g.sector))].sort(), [1, 2, 3], 'the finish line and both Check Lanes');
  assert.ok(got[0].fresh && got.filter(g => g.fresh).length === 2, 'the first crossing of each car is fresh');
  assert.ok(
    logs.some(l => l.kind === 'cu-sector' && l.sector === 2 && l.i === 0),
    'a Check Lane is logged as cu-sector'
  );
  assert.equal(tracker.count(), 3);
  const c0 = tracker.car(0),
    c1 = tracker.car(1);
  // (each leg is a third of the lap, to the poll's 10 ms)
  for (const ms of c0.last) assert.ok(Math.abs(ms - 2000) <= 20, 'car 1: ' + c0.last);
  for (const ms of c1.last) assert.ok(Math.abs(ms - 2500) <= 20, 'car 2: ' + c1.last);
  assert.ok(Math.abs(c0.theo - 6000) <= 40);
  assert.equal(tracker.best()[0].car, 0, 'car 1 has the fastest sector 1');
  // a pause: the binding says the next crossing is fresh
  const n = got.length;
  phase = 'paused';
  b.sync();
  phase = 'running';
  b.sync();
  link.emit({
    type: 'crossing',
    address: 1,
    car: 'driver',
    sector: 2,
    cuMs: 99000,
    epoch: 0,
    hostMs: 99000,
    lapMs: null,
    splitMs: 1,
    spansEpoch: false,
    suspect: false
  });
  assert.equal(got[n].fresh, true);
  // the ghost car's Check Lanes are not timed
  link.emit({
    type: 'crossing',
    address: 7,
    car: 'ghost',
    sector: 2,
    cuMs: 99100,
    epoch: 0,
    hostMs: 99100,
    lapMs: null,
    splitMs: 1,
    spansEpoch: false,
    suspect: false
  });
  assert.equal(got.length, n + 1);
  b.off();
});

// the Sector times widget, drawn by timing.ts from the cars' splits
function frame(cars: Rec[]) {
  return {
    eng: { cars },
    now: 0,
    phase: 'running',
    setup: { sessionType: 'race' },
    standings: () => [],
    rowOf: () => undefined,
    carByLane: (l: number) => cars.find(c => c.lane === l) || null,
    flashOf: () => undefined,
    personalBest: () => Infinity
  };
}
test('the Sector times widget: the last lap coloured (purple the session best, green the car best), the theoretical best, its options', () => {
  const d = Wd.def('sectortimes');
  assert.ok(d && d.perLane && d.group === 'Lap Times and Records' && d.label === 'Sector Times');
  assert.deepEqual(
    d.options.map((o: Rec) => o.key),
    ['show', 'colours', 'theoretical', 'labels', 'direction']
  );
  const cars = [
    {
      lane: 0,
      laps: [],
      splits: { n: 3, cur: [2900, null, null], last: [3000, 3600, 4000], best: [3000, 3500, 4000], theo: 10500, laps: 2 }
    },
    {
      lane: 1,
      laps: [],
      splits: { n: 3, cur: [null, null, null], last: [3100, 3400, 4200], best: [3100, 3400, 4100], theo: 10600, laps: 2 }
    },
    { lane: 2, laps: [] }
  ];
  const S = frame(cars),
    html = (lane: number, opt: Rec = {}) => Tm.content({ type: 'sectortimes', lane, opt }, S).html;
  const h = html(0);
  assert.match(h, /^<span class="sectimes sct-row">/);
  assert.match(
    h,
    /<span class="sct llc llc-purple"><small class="sct-k">S1<\/small><span class="sct-t">3\.000<\/span><\/span>/,
    'S1 is the session best'
  );
  assert.match(h, /<span class="sct"><small class="sct-k">S2<\/small><span class="sct-t">3\.600<\/span><\/span>/, 'S2: neither');
  assert.match(h, /<span class="sct llc llc-purple"><small class="sct-k">S3<\/small><span class="sct-t">4\.000<\/span>/);
  assert.match(h, /<span class="sct sct-theo"><small class="sct-k">Best<\/small><span class="sct-t">10\.500<\/span>/);
  const h1 = html(1);
  assert.match(
    h1,
    /<span class="sct llc llc-green"><small class="sct-k">S1<\/small><span class="sct-t">3\.100/,
    "car 2's S1 is its own best"
  );
  assert.match(h1, /llc-purple"><small class="sct-k">S2<\/small><span class="sct-t">3\.400/);
  assert.match(h1, /<span class="sct"><small class="sct-k">S3<\/small><span class="sct-t">4\.200/, 'S3 slower than its best');
  assert.match(html(0, { show: 'current' }), /S1<\/small><span class="sct-t">2\.900<\/span>.*S2<\/small><span class="sct-t">–/);
  assert.match(html(1, { show: 'best' }), /S3<\/small><span class="sct-t">4\.100/);
  const plain = html(0, { colours: false, theoretical: false, labels: false, direction: 'column' });
  assert.equal(
    plain,
    '<span class="sectimes sct-col"><span class="sct"><span class="sct-t">3.000</span></span><span class="sct"><span class="sct-t">3.600</span></span><span class="sct"><span class="sct-t">4.000</span></span></span>'
  );
  assert.equal(html(2), '–', 'a car without sector times');
  assert.ok(String(Wd.sampleOf(d, 0, {})).includes('sectimes'), 'the editor shows a sample with sectors');
});

test('the saved bests: the race report has a "Sector times" page, the session best of each sector in bold', () => {
  const rows = [
    {
      pos: 1,
      driverName: 'Ann',
      best: 10400,
      sectors: St.saved({ n: 3, cur: [], last: null, best: [3000, 3500, 4000], theo: 10500, laps: 3 })
    },
    { pos: 2, driverName: 'Bo', best: 10700, sectors: { best: [3100, 3400, null], theoretical: null } },
    { pos: 3, driverName: 'Cy', best: 11000 }
  ];
  const h = RR.sectorsPage({ setupName: 'Friday' }, rows);
  assert.match(h, /<h1>Sector times<\/h1>/);
  assert.match(h, /<th class="r">S1<\/th><th class="r">S2<\/th><th class="r">S3<\/th><th class="r">Theoretical<\/th>/);
  assert.match(
    h,
    /<td>Ann<\/td><td class="r"><b>3\.000<\/b><\/td><td class="r">3\.500<\/td><td class="r"><b>4\.000<\/b><\/td><td class="r">10\.500<\/td><td class="r">10\.400<\/td>/
  );
  assert.match(h, /<td>Bo<\/td><td class="r">3\.100<\/td><td class="r"><b>3\.400<\/b><\/td><td class="r">·<\/td><td class="r">·<\/td>/);
  assert.doesNotMatch(h, /Cy/, 'a car without sector times is not listed');
  assert.equal(RR.sectorsPage({ setupName: 'x' }, [{ pos: 1, driverName: 'A' }]), '');
});

test('the statistics: a race saved with sector times has Best sectors and Theoretical best lap columns; a race without has neither', () => {
  const Sts = require('../renderer/stats.js');
  const session = {
    id: 's',
    trackId: '',
    standings: [
      { driverId: 'a', sectors: St.saved({ n: 3, cur: [], last: null, best: [3000, 3500, 4000], theo: 10500, laps: 3 }) },
      { driverId: 'b', sectors: { best: [3100, 3400, null], theoretical: null } },
      { driverId: 'c' },
      { driverId: 'd', sectors: { best: [null, null], theoretical: null } }
    ]
  };
  const figs = Sts.forSession(session, [], [], []);
  assert.equal(Sts.text('sectors', figs[0]), 'S1 3.000 · S2 3.500 · S3 4.000');
  assert.equal(Sts.text('theoretical', figs[0]), '10.500');
  assert.equal(Sts.valueOf('theoretical', figs[0]), 10500);
  assert.equal(Sts.text('sectors', figs[1]), 'S1 3.100 · S2 3.400 · S3 –', 'a sector without a time is a dash');
  assert.equal(Sts.valueOf('theoretical', figs[1]), undefined, 'no theoretical best while a sector has no time');
  assert.equal(Sts.valueOf('sectors', figs[2]), undefined, 'a car without sector times shows nothing');
  assert.equal(Sts.valueOf('sectors', figs[3]), undefined, 'nor one whose sectors have no time at all');
  const keys = Sts.sessionColumns(session, figs).map((c: { key: string }) => c.key);
  assert.ok(keys.includes('sectors') && keys.includes('theoretical'), 'the columns are in the table');
  // a race without sector data: neither column
  const plain = {
      id: 'p',
      trackId: '',
      standings: [
        { driverId: 'a', best: 5000 },
        { driverId: 'b', sectors: { best: 'x' } }
      ]
    },
    plainKeys = Sts.sessionColumns(plain, Sts.forSession(plain, [], [], [])).map((c: { key: string }) => c.key);
  assert.ok(!plainKeys.includes('sectors') && !plainKeys.includes('theoretical'), 'no sector columns without sector data');
  assert.ok(Sts.SESSION_COLUMNS.some((c: { key: string }) => c.key === 'sectors') && Sts.FIGURE_KEYS.includes('theoretical'));
});
