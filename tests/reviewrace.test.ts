'use strict';
// Review findings of the race logic, each reproduced before its fix: the device ghost's speed held on a lap under a flag, a pause, red or a
// deslot (virtualrival.ts R.ghostLap); the device ghost and the sector bests after a crash recovery (R.snapshot / R.restore, sectortimes.ts);
// a lap after a dropped sub-minimum crossing (engine.ts R.cross); the incidents and sector bests of a heat event (engine/heats.ts); an
// Endurance Race by heats (endurance.ts); the device fuel cell with the fuel system off (timing.ts).
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../renderer/virtualrival.js');
const E = require('../renderer/engine.js');

type Rec = Record<string, any>; // any: the races and stand-ins of these tests, read back by name

// a race with a device ghost on oXigen: its laps come from R.ghostLap
const ghostRace = (format = 'pacer') => {
  const g = V.ghostOptions({ ghost: format, sessionType: 'race', ghostCar: 'device', ghostLap: 8, ghostSafe: 64 }, 'oxigen');
  return E.createRace({ type: 'race', laps: 100, entries: [{ lane: 0, driverName: 'A' }], virtualRivals: [V.ghostEntry(g)] });
};

test('the device ghost holds its speed on a lap under a flag, across a pause or red, or with a deslot', () => {
  // a lap of 12 s with a target of 8 s would raise the speed: under yellow the ghost follows the field, so that lap teaches nothing
  const lapsUnder = (spoil: (r: Rec, t: number) => void, clear: (r: Rec, t: number) => void) => {
    const r = ghostRace();
    r.start(0);
    r.ghostLap(0); // (its first crossing starts its clock)
    r.ghostLap(8000);
    const before = r.ghost.speed();
    spoil(r, 9000);
    r.ghostLap(20000); // a slow lap that began clean and ended spoiled
    const during = r.ghost.speed();
    clear(r, 21000);
    r.ghostLap(33000); // a lap that began spoiled and ended clean
    return [before, during, r.ghost.speed()];
  };
  const [b1, d1, a1] = lapsUnder(
    (r, t) => r.setFlag('yellow', t),
    (r, t) => r.setFlag('yellow', t)
  );
  assert.equal(d1, b1, 'a lap that ended under yellow: the speed is held');
  assert.equal(a1, b1, 'a lap that began under yellow: the speed is held');
  // a yellow that came and went within one lap
  const r = ghostRace();
  r.start(0);
  r.ghostLap(0);
  r.ghostLap(8000);
  const s0 = r.ghost.speed();
  r.setFlag('yellow', 9000);
  r.setFlag('yellow', 10000);
  r.ghostLap(20000);
  assert.equal(r.ghost.speed(), s0, 'a yellow within the lap: held');
  // a pause in the lap
  const p = ghostRace();
  p.start(0);
  p.ghostLap(0);
  p.ghostLap(8000);
  const s1 = p.ghost.speed();
  p.pause(9000);
  p.resume(30000);
  p.ghostLap(45000);
  assert.equal(p.ghost.speed(), s1, 'a lap across a pause: held');
  // red
  const q = ghostRace();
  q.start(0);
  q.ghostLap(0);
  q.ghostLap(8000);
  const s2 = q.ghost.speed();
  q.setFlag('red', 9000);
  q.setFlag('red', 30000);
  q.ghostLap(45000);
  assert.equal(q.ghost.speed(), s2, 'a lap across red: held');
  // a deslot
  const d = ghostRace();
  d.start(0);
  d.ghostLap(0);
  d.ghostLap(8000);
  const s3 = d.ghost.speed();
  d.ghostDeslot(true, 9000);
  d.ghostDeslot(false, 11000);
  d.ghostLap(22000);
  assert.equal(d.ghost.speed(), s3, 'a lap with a deslot: held');
  // a clean lap still moves the speed
  d.ghostLap(34000);
  assert.ok(d.ghost.speed() > s3, 'the next clean slow lap raises the speed');
});

test('crash recovery: the device ghost keeps its laps, speed, target and the laps the drivers beat it on', () => {
  const r = ghostRace('beat');
  r.start(0);
  r.ghostLap(0);
  r.cross(0, 0);
  for (let k = 1; k <= 5; k++) {
    r.ghostLap(k * 8000 + k * 300);
    r.cross(0, k * 7000);
  }
  const before = r.ghostSummary(),
    speed = r.ghost.speed(),
    pace = r.ghost.pace();
  assert.equal(before.laps, 5);
  assert.ok(before.beaten[0].laps > 0);
  const snap = JSON.parse(JSON.stringify(r.snapshot(41000)));
  const b = ghostRace('beat');
  assert.equal(b.restore(snap), true);
  const after = b.ghostSummary();
  assert.equal(after.laps, 5, 'the ghost laps');
  assert.deepEqual(after.beaten, before.beaten, 'the laps each driver beat it on');
  b.resume(50000);
  assert.equal(b.ghost.speed(), speed, 'its speed');
  assert.equal(b.ghost.pace(), pace, 'its target');
  b.cross(0, 57000);
  assert.equal(b.ghostSummary().beaten[0].driven, before.beaten[0].driven + 1, 'the count goes on from where it was');
  b.ghostLap(58000); // (the first crossing after the recovery is a lap: its clock was restored)
  assert.equal(b.ghostSummary().laps, 6);
});

test('crash recovery: a new sector tracker starts from the restored sector bests', () => {
  const ST = require('../renderer/sectortimes.js');
  const t = ST.createTracker({ count: 3, bests: [[2000, 3000, 2500]] });
  assert.deepEqual(t.car(0)?.best, [2000, 3000, 2500], 'the bests of car 0 before its first lap');
  // a slower lap after the recovery keeps the faster restored bests
  t.cross(0, 1, 10000);
  t.cross(0, 2, 12500);
  t.cross(0, 3, 16000);
  t.cross(0, 1, 19000);
  assert.deepEqual(t.car(0).best, [2000, 3000, 2500]);
  // a faster one replaces them
  t.cross(0, 2, 20900);
  assert.equal(t.car(0).best[0], 1900);
  const race = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'renderer', 'race.ts'), 'utf8');
  assert.ok(race.includes('createTracker({ count: sec ? sec.count : 0, bests: '), 'race.ts seeds the tracker from the cars (c.splits)');
});

test('a dropped sub-minimum crossing: the next lap keeps the dropped part, and a rejected crossing is no sector time', () => {
  const r = E.createRace({ type: 'race', laps: 50, deviceLaps: true, entries: [{ lane: 0, driverName: 'A' }] });
  r.start(0);
  r.cross(0, 100, { startOnly: true }); // (the car starts behind the line: its first crossing starts its timing)
  assert.equal(r.cross(0, 5100, { measuredMs: 5000 }), true);
  assert.equal(r.cross(0, 5300, { measuredMs: 200 }), false, 'a double count of the device: dropped');
  assert.equal(r.cross(0, 10100, { measuredMs: 4800 }), true);
  assert.deepEqual(r.cars[0].laps, [5000, 5000], 'the lap after the drop is the whole lap, not 4.8 s');
  assert.ok(r.events.some((e: Rec) => e.type === 'lap-dropped'));
  // without a device time the race clock already spans the dropped part
  const c = E.createRace({ type: 'race', laps: 50, deviceLaps: true, entries: [{ lane: 0, driverName: 'A' }] });
  c.start(0);
  c.cross(0, 100, { startOnly: true });
  c.cross(0, 5100);
  c.cross(0, 5300);
  c.cross(0, 10100);
  assert.deepEqual(c.cars[0].laps, [5000, 4800 + 200]);
  // Carrera: a finish-line crossing the race rejected does not close a lap of sector times
  const CR = require('../renderer/carrerarace.js');
  const P = require('../renderer/carreraprotocol.js');
  const ev = new Set<(e: Rec) => void>();
  const sectors: Rec[] = [];
  let accept = true;
  const link = {
    connected: true,
    lost: false,
    gap: null,
    versionInfo: P.versionInfo('5339'),
    status: { start: 0, mode: 0, fuel: [], pitMask: 0 },
    on: (f: (e: Rec) => void) => (ev.add(f), () => ev.delete(f)),
    onStatus: () => () => {},
    send: () => Promise.resolve(true)
  };
  const cars = [{ lane: 0, address: null, laps: [] }];
  const b = CR.bind(
    link,
    {
      eng: () => ({ cars }),
      phase: () => 'running',
      flag: () => '',
      lights: () => 0,
      setup: {},
      slotIndex: () => 0,
      addressIndex: () => -1,
      crossCar: () => accept,
      sectorCross: (i: number, sector: number, at: number) => sectors.push({ i, sector, at }),
      pitEdge: () => {},
      trackcall: () => {},
      timingFault: () => {},
      notice: () => {},
      log: () => {},
      actions: {},
      now: () => 0
    },
    { tower: () => false }
  );
  const x = (cuMs: number, lapMs: number | null) => ({
    type: 'crossing',
    address: 1,
    car: 'driver',
    sector: 1,
    cuMs,
    epoch: 0,
    hostMs: cuMs,
    lapMs,
    splitMs: null,
    spansEpoch: false,
    suspect: false
  });
  ev.forEach(f => f(x(1000, null)));
  ev.forEach(f => f(x(6000, 5000)));
  accept = false;
  ev.forEach(f => f(x(6200, 200)));
  assert.deepEqual(
    sectors.map(s => s.at),
    [1000, 6000],
    'the rejected crossing at 6.2 s went to the sector times'
  );
  b.off();
});

test('a heat event keeps the incidents and the sector bests of every heat, added up in the overall rows', () => {
  const people = [0, 1].map(i => ({ driverId: 'd' + i, carId: 'c' + i, driverName: ['Alex', 'Sam'][i] }));
  const schedule = [
    [
      { p: 0, lane: 0 },
      { p: 1, lane: 1 }
    ],
    [
      { p: 1, lane: 0 },
      { p: 0, lane: 1 }
    ]
  ];
  const H = E.createHeatRace({ participants: people, schedule, resultBy: 'laps', points: [], lanes: 2 });
  const heat = (deslots: number, best: (number | null)[]) => {
    const r = E.createRace({ type: 'race', laps: 3, entries: H.entries() });
    r.start(0);
    [0, 1].forEach(i => r.cross(i, 100 + i));
    [0, 1].forEach(i => r.cross(i, 5100 + i * 300));
    for (let k = 0; k < deslots; k++) r.logEvent('oxigen-off-track', 0, 3000 + k, { id: 1 }); // (car 0 of this heat)
    r.cars[0].splits = { n: 3, cur: [null, null, null], last: null, best, theo: null, laps: 1 };
    H.record(r);
    return r.cars[0].participant;
  };
  const p1 = heat(2, [2000, 3000, 2500]),
    p2 = heat(1, [1900, 3100, null]);
  const rows = H.results.map((hr: Rec) => hr.rows.find((x: Rec) => x.participant === p1) || hr.rows.find((x: Rec) => x.participant === p2));
  assert.deepEqual(rows[0].incidents, { deslots: 2 }, 'the incidents of the heat are in its row');
  assert.deepEqual(rows[0].sectors, { best: [2000, 3000, 2500], theoretical: 7500 }, 'the sector bests of the heat are in its row');
  const all = H.overall();
  const o0 = all.find((o: Rec) => o.participant === p1),
    o1 = all.find((o: Rec) => o.participant === p2);
  assert.deepEqual(o0.incidents, { deslots: 2 });
  assert.deepEqual(o1.incidents, { deslots: 1 });
  assert.deepEqual(o0.sectors, { best: [2000, 3000, 2500], theoretical: 7500 });
  assert.deepEqual(o1.sectors, { best: [1900, 3100, null], theoretical: null });
  // two heats of the same driver: the incidents added up, the best of each sector
  const H2 = E.createHeatRace({ participants: people, schedule, resultBy: 'laps', points: [], lanes: 2 });
  for (const [n, b] of [
    [2, [2000, 3000, 2500]],
    [1, [1900, 3100, 2600]]
  ] as [number, number[]][]) {
    const r = E.createRace({ type: 'race', laps: 3, entries: H2.entries() });
    r.start(0);
    [0, 1].forEach(i => r.cross(i, 100 + i));
    [0, 1].forEach(i => r.cross(i, 5100 + i * 300));
    const i = r.cars.findIndex((c: Rec) => c.participant === 0);
    for (let k = 0; k < n; k++) r.logEvent('oxigen-off-track', i, 3000 + k, { id: 1 });
    r.cars[i].splits = { n: 3, cur: [null, null, null], last: null, best: b, theo: null, laps: 1 };
    H2.record(r);
  }
  const a = H2.overall().find((o: Rec) => o.participant === 0);
  assert.deepEqual(a.incidents, { deslots: 3 });
  assert.deepEqual(a.sectors, { best: [1900, 3000, 2500], theoretical: 7400 });
  // race.ts saves them in the overall rows
  const race = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'renderer', 'race.ts'), 'utf8');
  assert.ok(race.includes('...(o.incidents ? { incidents: o.incidents } : {})'), 'race.ts saves the incidents of the overall row');
  assert.ok(race.includes('...(o.sectors ? { sectors: o.sectors } : {})'), 'race.ts saves the sector bests of the overall row');
});

test('an Endurance Race by heats races teams, also for a setup saved with a lane rotation', () => {
  const En = require('../renderer/endurance.js');
  const base = { sessionType: 'endurance', enduranceBy: 'heats' };
  assert.equal(En.effective(base).participants, 'teams');
  assert.equal(En.effective({ ...base, rotation: 'old-rotation-id' }).participants, 'teams', 'a rotation setup from before lane rotations');
});

// (review finding 8, not reproduced: the engine's fuel is { on: false } whenever fuelOf gives null, so timing.ts has no tank and no fuel cell;
// kept as a guard)
test('the device fuel cell: with the fuel system switched off it shows no fuel, not 0 %', () => {
  require('../renderer/carcontrol.js');
  const Tm = require('../renderer/timing.js');
  const LS = require('../renderer/liveshare.js');
  const eng = E.createRace({
    type: 'race',
    laps: 50,
    entries: [0, 1].map(i => ({ lane: i, driverId: 'd' + i, driverName: ['Alex', 'Sam'][i], address: i + 1 })),
    fuel: { on: true, tank: 100, perLap: 2, rate: 1, pitHold: 2000 }
  });
  eng.start(0);
  [0, 1].forEach(i => eng.cross(i, 100 + i));
  [0, 1].forEach(i => eng.cross(i, 8100 + i * 300));
  eng.cars.forEach((c: Rec) => (c.dev = { kind: 'carrera', fuel: null })); // (SlotForge fuel: the CU's own fuel is not used)
  const draw = () => {
    const S = LS.makeShared({
      eng,
      layout: { widgets: [] },
      base: { personal: new Map(), track: Infinity, trackName: '' },
      flash: new Map(),
      bestBy: new Map(),
      now: 9500,
      phase: 'running',
      setup: { sessionType: 'race' }
    });
    return Tm.content({ type: 'leaderboard', opt: { devFuel: true } }, S).html as string;
  };
  assert.match(draw(), /dv-fuel" title="Fuel 98 % \(SlotForge fuel\)"/, 'the fuel system on: the SlotForge fuel');
  assert.equal(eng.setSystem('fuel', false, 9000), true);
  assert.equal(eng.fuelOf(0, 9500), null, 'the fuel system off: no fuel');
  assert.doesNotMatch(draw(), /SlotForge fuel/, 'no "0 %" fuel cell');
});
