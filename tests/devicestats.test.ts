'use strict';
// SlotForge Grid (O2, O10, O11, O12, O15; docs/previews/device-statistics.html): what the controllers tell about the drivers
// (renderer/devicestats.ts): the trigger figures of a race and their sums, the lap trace, the lane changes, the statistics over many races
// (the deslots seen and guessed), the tracker's records of a lap, the binding's live trigger and the virtual dongle's drivers.
const test = require('node:test');
const assert = require('node:assert/strict');
const DS = require('../renderer/devicestats.js');
const P = require('../renderer/oxigenprotocol.js');
const OL = require('../renderer/oxigenlink.js');
const E = require('../renderer/engine.js');
const { createSim } = require('../renderer/oxigensim.js');

test('the trigger figures of a race: mean, full trigger, lifts (with hysteresis, across the line) and laps', () => {
  const a = DS.emptyAcc();
  DS.addSamples(a, [127, 127, 120, 30, 20, 110, 127]);
  assert.equal(a.n, 7);
  assert.equal(a.full, 4, 'records at 120 or more');
  assert.equal(a.lifts, 1, 'one fall from high (100+) to low (under 64)');
  DS.addSamples(a, [60, 50, 40]);
  assert.equal(a.lifts, 2, 'the trigger was high at the end of the last lap: the fall in this one is a lift');
  DS.addSamples(a, [70, 30, 80, 20]);
  assert.equal(a.lifts, 2, 'a wobble below high is no lift: the trigger must be high again first');
  const c: Record<string, unknown> = {};
  DS.lap(c, [127, 127, 20, 127], { lap: 0, ms: 7000 });
  DS.lap(c, [127, 63.6, 0, 127], { lap: 1, ms: 6800 });
  const u = DS.use(c);
  assert.equal(u.laps, 2);
  assert.equal(u.n, 8);
  assert.equal(u.full, 62.5, '5 of the 8 records');
  assert.equal(u.lifts, 2);
  assert.equal(u.mean, Math.round(((127 * 5 + 20 + 64 + 0) / 8 / 127) * 1000) / 10);
  assert.equal(c.thrLap, 63, 'the mean of the last lap, %');
  assert.equal(DS.use({}), null, 'no record: nothing to save (Carrera)');
  assert.equal(DS.liftsPerLap(u), 1);
});

test("a lap's trace: the last lap and the best clean lap; laps credited without records of their own leave the trace alone", () => {
  const c: Record<string, any> = {}; // any: a car as the race has it
  DS.lap(c, [100, 120, 30, 127], { lap: 0, ms: 7000 });
  assert.equal(c.thrTrace.last.lap, 0);
  assert.equal(c.thrTrace.best.ms, 7000);
  DS.lap(c, [127, 127, 127, 127], { lap: 1, ms: 6500, clean: false });
  assert.equal(c.thrTrace.last.lap, 1);
  assert.equal(c.thrTrace.best.lap, 0, 'an invalid lap is never the best');
  DS.lap(c, [127, 60, 127, 127], { lap: 2, ms: 6600 });
  assert.equal(c.thrTrace.best.lap, 2);
  DS.lap(c, [127, 127, 127, 127, 127], { lap: 4, ms: 0, trace: false });
  assert.equal(c.thrTrace.last.lap, 2, 'missed laps: their records are counted, not traced');
  assert.equal(c.thrUse.laps, 4);
  assert.match(DS.traceHtml(c), /Trigger, lap 3/);
  assert.doesNotMatch(DS.traceHtml(c), /class="ln2"/, 'the last lap is the best: one line');
  DS.lap(c, [127, 30, 127, 127], { lap: 5, ms: 7100 });
  const html = DS.traceHtml(c);
  assert.match(html, /Trigger, lap 6/);
  assert.match(html, /class="ln2"/, 'the best lap drawn under it when it is another lap');
  assert.match(html, /best lap \(lap 3, 6\.60 s\)/);
  assert.equal(DS.traceHtml({}), '', 'no trace before a lap with records');
});

test('the lane changes saved: up, down, the most in one lap; an oXigen car without a press has 0, a Carrera car none', () => {
  assert.deepEqual(DS.lanes({ laneChanges: { up: 3, down: 2, perLap: [1, 0, 3, 1] } }), { up: 3, down: 2, most: 3 });
  const holes: number[] = [];
  holes[2] = 2;
  holes[5] = 1;
  assert.deepEqual(
    DS.lanes({ laneChanges: { up: 2, down: 1, perLap: holes } }),
    { up: 2, down: 1, most: 2 },
    'laps without a press are holes'
  );
  assert.deepEqual(DS.lanes({ dev: { kind: 'oxigen' } }), { up: 0, down: 0, most: 0 });
  assert.equal(DS.lanes({ dev: { kind: 'carrera' } }), null);
  assert.equal(DS.lanes({}), null);
  assert.deepEqual(DS.sumLanes([{ up: 1, down: 2, most: 2 }, null, { up: 4, down: 0, most: 3 }]), { up: 5, down: 2, most: 3 });
  assert.equal(DS.laneTotal({ up: 5, down: 2, most: 3 }), 7);
});

test('races added up: the trigger weighted by the records, the lifts and laps summed, the fuel factor weighted by the laps', () => {
  const s = DS.sumUse([
    { mean: 80, full: 60, lifts: 30, laps: 10, n: 300, fuel: 110 },
    null,
    { mean: 60, full: 20, lifts: 10, laps: 10, n: 100, fuel: 90 }
  ]);
  assert.deepEqual(s, { mean: 75, full: 50, lifts: 40, laps: 20, n: 400, fuel: 100 });
  assert.equal(DS.sumUse([null, undefined]), null);
});

test('O10 in the engine: the fuel factors the trigger gave the laps are kept and saved as the mean fuel factor', () => {
  const F = E.fuelConfig({}, { tank: 100, perLap: 10, rate: 10, empty: 'retire' }, null);
  const R = E.createRace({ type: 'race', laps: 10, fuel: F, fuelThrottle: true, entries: [{ lane: 0, driverName: 'A' }] });
  R.start(0);
  R.cross(0, 1000);
  R.cross(0, 9000, { throttle: 1 });
  R.cross(0, 17000, { throttle: 0.5 });
  const c = R.cars[0];
  assert.deepEqual(c.thrFuel, { sum: 2, n: 2 }, '120 % and 80 %');
  c.thrUse = { n: 10, sum: 1000, full: 4, lifts: 3, laps: 2, armed: false };
  assert.equal(DS.use(c).fuel, 100);
});

test('the statistics: per driver the deslots the device saw, and the slow laps where no device counted; trigger and lanes of the oXigen races', () => {
  const sessions = [
    {
      id: 'ox1',
      date: '2026-03-01',
      sessionType: 'race',
      trackId: 't',
      standings: [
        {
          driverId: 'a',
          carId: 'c1',
          laps: 40,
          incidents: { deslots: 2 },
          trigger: { mean: 70, full: 50, lifts: 120, laps: 40, n: 1200 },
          lanes: { up: 3, down: 1, most: 2 }
        },
        {
          driverId: 'b',
          carId: 'c2',
          laps: 38,
          incidents: { resets: 1 },
          trigger: { mean: 60, full: 40, lifts: 150, laps: 38, n: 1100 },
          lanes: { up: 0, down: 0, most: 0 }
        }
      ]
    },
    {
      id: 'cu1',
      date: '2026-02-01',
      sessionType: 'race',
      trackId: 't',
      standings: [{ driverId: 'a', carId: 'c1', laps: 20 }]
    },
    {
      id: 'ox2',
      date: '2026-04-01',
      sessionType: 'race',
      trackId: 't',
      standings: [
        {
          driverId: 'a',
          carId: 'c1',
          laps: 60,
          incidents: { deslots: 1 },
          trigger: { mean: 76, full: 60, lifts: 180, laps: 60, n: 1800 },
          lanes: { up: 2, down: 2, most: 1 }
        }
      ]
    },
    { id: 'tk', sessionType: 'tokens', standings: [{ driverId: 'a', laps: 99 }] }
  ];
  const laps = [
    { sessionId: 'cu1', driverId: 'a', carId: 'c1', trackId: 't', time: 9000 },
    { sessionId: 'cu1', driverId: 'a', carId: 'c1', trackId: 't', time: 21000 },
    { sessionId: 'cu1', driverId: 'a', carId: 'c1', trackId: 't', time: 22000, pit: true },
    { sessionId: 'ox1', driverId: 'a', carId: 'c1', trackId: 't', time: 25000 } // (a slow lap in a race the device counted: not guessed)
  ];
  const f = DS.driver(sessions, 'a', { laps, trackOf: () => ({ deslotTime: 15 }) });
  assert.equal(f.races, 3, 'a Time Token Session is not counted');
  assert.equal(f.laps, 120);
  assert.deepEqual(f.deslots, { seen: 3, guessed: 1, total: 4, guessable: true }, 'the pit lap is no deslot');
  assert.deepEqual(f.ox, { races: 2, laps: 100, deslots: 3 });
  assert.equal(f.trigger.mean, 73.6, '(70 × 1200 + 76 × 1800) / 3000');
  assert.equal(f.trigger.lifts, 300);
  assert.deepEqual(f.lanes, { up: 5, down: 3, most: 2, n: 8, laps: 100 });
  assert.deepEqual(f.recent, [70, 76], 'oldest first');
  assert.equal(DS.per100(f.lanes.n, f.lanes.laps), 8);
  // the second driver: the device counted the race (a reset), so no deslot is a real 0
  const b = DS.driver(sessions, 'b', { laps, trackOf: () => ({ deslotTime: 15 }) });
  assert.deepEqual(b.deslots, { seen: 0, guessed: 0, total: 0, guessable: false });
  // without the laps nothing is guessed, and a car is counted by its own rows
  assert.equal(DS.driver(sessions, 'a').deslots.guessed, 0);
  assert.equal(DS.car(sessions, 'c2').trigger.mean, 60);
  assert.equal(DS.hasTrigger(sessions[0].standings), true);
  assert.equal(DS.hasTrigger(sessions[1].standings), false, 'a Carrera race: no trigger column');
});

test('the drawing: the live bar, 0 in red, a dash when not reported; the spark line', () => {
  assert.match(DS.barHtml(85), /width:85%/);
  assert.match(DS.barHtml(0), /class="z">0</);
  assert.match(DS.barHtml(null), /dv-dash/);
  assert.match(DS.sparkHtml([70, 72, 68]), /<path d="M/);
  assert.equal(DS.liveOf(127), 100);
  assert.equal(DS.liveOf(64), 50);
  assert.equal(DS.liveOf(70), 55, 'steps of 5');
});

test("the tracker gives each record's trigger with the lap (the trace), cleared for the next lap", () => {
  const t = new P.CarTracker(1);
  t.setRaceState('run');
  const rec = (laps: number, power: number, ticks = 800) => P.decodeRecord(P.encodeRecord({ id: 1, laps, power, lapTicks: ticks }));
  t.push(rec(0, 0), 0);
  t.push(rec(0, 100), 300);
  const [l1] = t.push(rec(1, 80, 900), 600).filter((e: { type: string }) => e.type === 'lap');
  assert.deepEqual(l1.powers, [0, 100, 80]);
  t.push(rec(1, 127), 900);
  const [l2] = t.push(rec(2, 120, 900), 1200).filter((e: { type: string }) => e.type === 'lap');
  assert.deepEqual(l2.powers, [127, 120]);
});

test('the binding: a lap with records gives the car its trigger figures and trace; the trigger now goes on the car as a scalar', () => {
  const events = new Set<(e: Record<string, unknown>) => void>();
  const rows = [{ id: 1, online: true, onTrack: true, inPit: false, lastSeenAt: 0, reset: false, batteryLow: false, power: 96 }];
  const link = {
    connected: true,
    synced: true,
    version: { major: 4, minor: 15, text: '4.15' },
    on: (cb: (e: Record<string, unknown>) => void) => (events.add(cb), () => events.delete(cb)),
    onStatus: () => () => {},
    setState: () => true,
    carCommand: () => true,
    globalCommand: () => true,
    cars: () => rows.map(r => ({ firmware: '', fwController: '', fwCar: '', laps: 0, lastLapMs: null, glitches: 0, resets: 0, ...r }))
  };
  const cars: Record<string, any>[] = [0, 1].map(lane => ({ lane, laps: [], started: false, last: 0, invalid: [], bad: [] })); // any: cars as the race has them
  let phase = 'running';
  const ctx = {
    eng: () => ({ cars, lapLimit: 0, setInvalid() {} }),
    phase: () => phase,
    flag: () => '',
    lights: () => 0,
    setup: { carControl: 'off' },
    slotIndex: (slot: number) => cars.findIndex(c => c.lane === slot),
    addressIndex: () => -1,
    crossCar(i: number, at?: number, _h?: boolean, o?: { measuredMs?: number }) {
      const c = cars[i];
      if (c.started) c.laps.push(o && o.measuredMs ? o.measuredMs : (at ?? 0) - c.last);
      c.started = true;
      c.last = at ?? 0;
    },
    pitEdge() {},
    trackcall() {},
    timingFault() {},
    notice() {},
    log() {},
    actions: {},
    now: () => 0
  };
  const b = OL.bindRace(link, ctx, () => ({}), { resendMs: 0, rulesMs: 0, now: () => 0 });
  const lap = (laps: number, atMs: number, powers: number[]) =>
    events.forEach(f =>
      f({
        type: 'lap',
        id: 1,
        laps,
        atMs,
        step: 1,
        missed: 0,
        lapMs: 6000,
        fieldMs: 6000,
        resetLap: false,
        shortLaps: false,
        burst: false,
        raceState: 'run',
        powers
      })
    );
  lap(0, 0, [127]);
  lap(1, 6000, [127, 127, 30, 127, 110]);
  assert.equal(cars[0].laps.length, 1);
  assert.equal(cars[0].thrUse.laps, 1, 'the start crossing is no lap: the records before it are not counted');
  assert.equal(cars[0].thrTrace.last.lap, 0);
  assert.equal(cars[0].thrTrace.last.ms, 6000);
  assert.equal(cars[0].thrLap, 82);
  b.tick(0);
  assert.equal(cars[0].thr, 75, '96 of 127, in steps of 5');
  assert.equal(cars[1].thr ?? null, null, 'no controller for car 2');
  rows[0].online = false;
  b.tick(0);
  assert.equal(cars[0].thr, null, 'a silent controller: not reported');
  phase = 'finished';
  b.off();
});

test('the virtual dongle with drivers: the trigger follows the lap (lifts, full trigger) and the lane-change buttons are pressed', () => {
  let t = 0;
  const sim = createSim({
    cars: 2,
    drive: true,
    now: () => t,
    random: (() => {
      let s = 7;
      return () => (s = (s * 16807) % 2147483647) / 2147483647;
    })()
  });
  const frame = (tx: Record<string, unknown>) => sim.write(P.encodeTx(tx));
  frame({ race: 'free' });
  frame({ race: 'stop' });
  frame({ race: 'run', maxSpeed: 255 });
  const seen: number[] = [];
  let presses = 0;
  sim.onData((bytes: Uint8Array) => {
    const r = P.decodeRecord(bytes);
    if (r && r.id === 1) {
      seen.push(r.power);
      if (r.arrowUp || r.arrowDown) presses++;
    }
  });
  for (t = 10; t <= 120000; t += 10) sim.tick(t);
  const a = DS.addSamples(DS.emptyAcc(), seen);
  assert.ok(seen.length > 1000, `records of car 1: ${seen.length}`);
  assert.ok(a.full / a.n > 0.3 && a.full / a.n < 0.9, `full trigger share ${a.full / a.n}`);
  assert.ok(a.lifts >= 15, `lifts in two minutes: ${a.lifts}`);
  assert.ok(sim.car(1).laneChanges > 0 && presses > 0, `lane changes: ${sim.car(1).laneChanges}`);
});

test('the results table and the race report: Trigger use and Lane changes on an oXigen race, left out on a Carrera race', () => {
  const St = require('../renderer/stats.js');
  const RP = require('../renderer/report.js');
  const ox = {
    id: 's',
    sessionType: 'race',
    setupName: 'Club night',
    standings: [
      {
        pos: 1,
        driverId: 'a',
        driverName: 'Anna',
        laps: 40,
        incidents: { deslots: 2 },
        trigger: { mean: 71.2, full: 58.4, lifts: 124, laps: 40, n: 1700, fuel: 96 },
        lanes: { up: 5, down: 3, most: 2 }
      },
      {
        pos: 2,
        driverId: 'b',
        driverName: 'Ben',
        laps: 39,
        trigger: { mean: 64, full: 40, lifts: 160, laps: 39, n: 1650 },
        lanes: { up: 0, down: 0, most: 0 }
      }
    ]
  };
  const figs = St.forSession(ox, [], [], []);
  const keys = St.sessionColumns(ox, figs).map((c: { key: string }) => c.key);
  assert.ok(keys.includes('trigger') && keys.includes('lanechanges'));
  assert.equal(St.text('trigger', figs[0]), '71 % · flat out 58 % · 3.1 lifts a lap');
  assert.equal(St.text('lanechanges', figs[0]), '8 · 0.2 a lap');
  assert.equal(St.text('lanechanges', figs[1]), '0 · 0.0 a lap', 'an oXigen driver who never changed lane: 0, not a dash');
  const cu = { id: 'c', sessionType: 'race', standings: [{ pos: 1, driverName: 'Cas', laps: 30, incidents: { pitLane: 2 } }] };
  const cuKeys = St.sessionColumns(cu, St.forSession(cu, [], [], [])).map((c: { key: string }) => c.key);
  assert.ok(!cuKeys.includes('trigger') && !cuKeys.includes('lanechanges'), 'Carrera reports neither: no empty columns');
  // the race report's page
  const page = DS.reportHtml(ox.standings, { title: 'Club night' });
  assert.match(page, /From the controllers/);
  assert.match(page, /<th class="r">Mean trigger<\/th>/);
  assert.match(page, /Fuel from the trigger/);
  assert.match(page, /96 %/);
  assert.equal(DS.reportHtml(cu.standings), '', 'no page for a Carrera race');
  const doc = RP.sessionHtml({ session: ox, laps: [], tracks: [], cars: [], options: {}, unit: 'kmh', distUnit: 'm' });
  assert.match(doc, /rp-device/, 'the report carries the page');
});

test("the statistics screens: a driver's block (one number for the deslots, the source under it) and the drivers' table", () => {
  const f = DS.figures(
    [
      {
        id: 'o',
        date: '2026-05-01',
        standings: [
          {
            driverId: 'a',
            laps: 100,
            incidents: { deslots: 4 },
            trigger: { mean: 70, full: 55, lifts: 300, laps: 100, n: 3000 },
            lanes: { up: 6, down: 4, most: 2 }
          }
        ]
      },
      { id: 'c', date: '2026-04-01', standings: [{ driverId: 'a', laps: 50 }] }
    ],
    (r: { driverId?: string }) => r.driverId === 'a',
    (l: { driverId?: string }) => l.driverId === 'a',
    { laps: [{ sessionId: 'c', driverId: 'a', trackId: 't', time: 30000 }], trackOf: () => ({ deslotTime: 10 }) }
  );
  const html = DS.sectionHtml(f);
  assert.match(html, /<b>5<\/b>/, 'one number');
  assert.match(html, /<span class="src dev">device<\/span> 4 · <span class="src est">estimated<\/span> 1/);
  assert.match(html, /Mean trigger/);
  assert.match(html, /Lane changes/);
  // a driver with only Carrera races: the deslots, no trigger or lane tiles
  const cu = DS.figures(
    [{ id: 'c', standings: [{ driverId: 'x', laps: 20 }] }],
    () => true,
    () => true,
    {
      laps: [{ sessionId: 'c', trackId: 't', time: 30000 }],
      trackOf: () => ({ deslotTime: 10 })
    }
  );
  const cuHtml = DS.sectionHtml(cu);
  assert.match(cuHtml, /estimated/);
  assert.doesNotMatch(cuHtml, /Mean trigger|Lane changes/);
  assert.equal(
    DS.sectionHtml(
      DS.figures(
        [{ id: 'c', standings: [{ driverId: 'x', laps: 20 }] }],
        () => true,
        () => true
      )
    ),
    '',
    'nothing to say: no empty box'
  );
  const table = DS.driverTableHtml([{ who: 'Anna', f }], 'p100');
  assert.match(table, /oXigen races only · 100 laps · per 100 laps/);
  assert.match(table, /<td class="n">4\.0<\/td>/, 'deslots per 100 laps of the oXigen races');
  assert.match(table, /10\.0<span class="src est"/, 'lane changes per 100 laps, a floor');
  assert.match(DS.driverTableHtml([{ who: 'Anna', f }], 'tot'), /<td class="n">10<span/);
  assert.equal(DS.driverTableHtml([{ who: 'Cas', f: cu }], 'p100'), '', 'no oXigen race: no table');
});

test('Live Race: the trigger now and the last lap mean go as scalars; the trace and the race figures stay on the race screen', () => {
  const LS = require('../renderer/liveshare.js');
  const r = E.createRace({ type: 'practice', minLap: 800, entries: [0, 1].map(i => ({ lane: i, driverName: 'D' + i })) });
  r.start(0);
  r.cars[0].dev = { kind: 'oxigen', link: 'on' };
  r.cars[0].thr = 85;
  r.cars[0].thrLap = 71;
  DS.lap(
    r.cars[0],
    Array.from({ length: 40 }, (_, k) => (k % 10 < 2 ? 30 : 127)),
    { lap: 0, ms: 7000 }
  );
  r.cars[0].thrLap = 71;
  const cx = (t: number) => ({
    raceId: 'x',
    eng: r,
    phase: 'running',
    calling: false,
    lights: 5,
    heat: null,
    flash: new Map(),
    bestAll: Infinity,
    bestAllName: '',
    bestBy: new Map(),
    now: t,
    champ: null
  });
  const S = LS.sender();
  const m1 = JSON.parse(JSON.stringify(S.pack(cx(1000), 1000)));
  assert.equal(m1.cars[0].thr, 85);
  assert.equal(m1.cars[0].thrLap, 71);
  assert.equal(m1.cars[0].thrTrace, undefined, 'the trace is not sent');
  assert.equal(m1.cars[0].thrUse, undefined, 'the race figures are not sent');
  assert.equal('thr' in m1.cars[1], false, 'a car without a trigger sends none');
  r.cars[0].thr = 90;
  const m2 = JSON.stringify(S.pack(cx(1100), 1100));
  assert.ok(m2.length < 4000, `a new trigger value is a small message: ${m2.length} bytes`);
  const st = LS.applyDynamic(LS.applyDynamic(null, m1).state, JSON.parse(m2)).state;
  assert.equal(st.cars[0].thr, 90, 'the receiver has the new value');
});

test('the Throttle widgets (Driver data): every car in race order, one car with its last lap; a Carrera race says the trigger is not reported', () => {
  const Wd = require('../renderer/widgets.js');
  const r = E.createRace({ type: 'race', laps: 20, minLap: 800, entries: [0, 1, 2].map(i => ({ lane: i, driverName: 'D' + i })) });
  r.start(0);
  [0, 1, 2].forEach(i => r.cross(i, 1000 + i));
  [0, 1, 2].forEach(i => r.cross(i, 8000 + i));
  r.cross(1, 14000);
  r.cars[0].thr = 100;
  r.cars[1].thr = 0;
  r.cars[1].thrLap = 64;
  DS.lap(r.cars[1], [127, 127, 20, 127], { lap: 0, ms: 6000 });
  r.cars[1].thrLap = 64;
  const tower = DS.widgetTowerHtml(r, { rows: 2 });
  assert.equal((tower.match(/class="thw-r/g) || []).length, 2, 'two cars shown');
  assert.ok(tower.indexOf('D1') < tower.indexOf('D0'), 'the leader first');
  assert.match(tower, /thw-r zero/, 'a car at 0');
  assert.match(tower, /lap 64 %/);
  const one = DS.widgetCarHtml(r, r.cars[1]);
  assert.match(one, /thw-big">0%/);
  assert.match(one, /last lap 64 %/);
  assert.match(one, /class="ds-trace"/, 'the last lap trace on the race screen');
  assert.match(DS.widgetCarHtml(r, r.cars[2]), /no trigger reported/);
  [0, 1, 2].forEach(i => (r.cars[i].thr = null));
  assert.match(DS.widgetTowerHtml(r, {}), /thw-empty/, 'nothing reported (Carrera): one line, no empty bars');
  assert.equal(Wd.def('throttles').group, 'Driver data');
  assert.equal(Wd.def('throttle').perLane, true);
  assert.equal(Wd.def('throttles').layout, 'carcontrol', 'laid out as blocks in em, like the Speed Limit widgets');
  assert.match(String(Wd.sampleOf(Wd.def('throttles'), 0)), /thw-/);
});
