'use strict';
// (performance review) Live Race messages do not grow with the length of the race: every list that grows by a lap (the laps, their flags, the
// Push & Save list per lap, the invalid laps) goes as { from, tail } and the receivers build it again; the race log is compared without being
// written out again; the receiver adds to its lists instead of copying them. And the rule plugin's speed cap reaches the other screens.
const test = require('node:test');
const assert = require('node:assert/strict');
const RE = require('../renderer/engine.js');
const LS = require('../renderer/liveshare.js');

const wire = (m: unknown) => JSON.parse(JSON.stringify(m));
const entries = (n: number) => Array.from({ length: n }, (_, i) => ({ lane: i, driverId: 'd' + i, carId: 'c' + i, driverName: 'D' + i }));
const cx = (r: SF.Race, t: number) => ({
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
function pushSaveRace(cars: number, laps: number) {
  const r = RE.createRace({ type: 'practice', minLap: 800, pushsave: { mode: 'median' }, entries: entries(cars) });
  r.start(0);
  for (let k = 0; k < laps; k++) for (let i = 0; i < cars; i++) r.cross(i, 5000 + k * 6000 + i * 37);
  return r;
}

test('Push & Save on: a new lap makes a small message however long the race, and the receiver has the whole ps list', () => {
  const r = pushSaveRace(4, 600),
    S = LS.sender();
  let st = LS.applyDynamic(null, wire(S.pack(cx(r, 4e6), 4e6))).state;
  assert.equal(st.cars[0].ps.length, 600);
  r.cross(0, 4e6);
  const m = wire(S.pack(cx(r, 4e6 + 100), 4e6 + 100));
  // the same message after 20 laps a car: the size does not depend on how long the race is (it was 99 780 bytes here, 42 213 at 500 laps)
  const short = pushSaveRace(4, 20),
    S2 = LS.sender();
  S2.pack(cx(short, 200000), 200000);
  short.cross(0, 200000);
  const m2 = wire(S2.pack(cx(short, 200100), 200100));
  const size = JSON.stringify(m).length,
    size20 = JSON.stringify(m2).length;
  assert.ok(size < 6000 && size - size20 < 200, `one more lap: ${size} bytes after 600 laps, ${size20} after 20`);
  const a = LS.applyDynamic(st, m);
  assert.ok(a.ok);
  st = a.state;
  assert.deepEqual(st.cars[0].ps, wire(r.cars[0].ps));
  assert.equal(st.cars[0].ps.length, 601);
  assert.deepEqual(st.cars[1].ps, wire(r.cars[1].ps));
  // the whole state in one go has the whole list too
  assert.deepEqual(wire(LS.packDynamic(cx(r, 4e6 + 200))).cars[0].ps, wire(r.cars[0].ps));
});

test('the invalid laps go as an addition too, and a lap made valid again is a change', () => {
  const r = pushSaveRace(2, 20),
    S = LS.sender();
  let st = LS.applyDynamic(null, wire(S.pack(cx(r, 200000), 200000))).state;
  r.setInvalid(1, 4, true);
  r.setInvalid(1, 9, true);
  let a = LS.applyDynamic(st, wire(S.pack(cx(r, 200100), 200100)));
  assert.ok(a.ok);
  st = a.state;
  assert.deepEqual(st.cars[1].invalid, [4, 9]);
  r.setInvalid(1, 4, false);
  a = LS.applyDynamic(st, wire(S.pack(cx(r, 200200), 200200)));
  assert.ok(a.ok);
  assert.deepEqual(a.state.cars[1].invalid, [9]);
});

test('a race without Push & Save: ps is not invented on the receiver', () => {
  const r = RE.createRace({ type: 'practice', minLap: 800, entries: entries(2) });
  r.start(0);
  r.cross(0, 5000);
  r.cross(0, 11000);
  const S = LS.sender(),
    a = LS.applyDynamic(null, wire(S.pack(cx(r, 12000), 12000)));
  assert.ok(a.ok);
  assert.deepEqual(a.state.cars[0].ps ?? [], wire(r.cars[0].ps ?? []));
});

test('the receiver adds to its lists: it does not copy the race log or the laps for every message', () => {
  const r = pushSaveRace(2, 50),
    S = LS.sender();
  for (let k = 0; k < 300; k++) r.events.push({ type: 'call', car: 0, t: 400000 + k } as SF.RaceEvent);
  const a = LS.applyDynamic(null, wire(S.pack(cx(r, 500000), 500000)));
  const events = a.state.events,
    laps = a.state.cars[0].laps;
  r.cross(0, 500000);
  r.events.push({ type: 'call', car: 1, t: 500001 } as SF.RaceEvent);
  const b = LS.applyDynamic(a.state, wire(S.pack(cx(r, 500100), 500100)));
  assert.ok(b.ok);
  assert.equal(b.state.events, events, 'the same list, one entry longer');
  assert.equal(b.state.events.length, r.events.length);
  assert.equal(b.state.cars[0].laps, laps);
  assert.equal(b.state.cars[0].laps.length, 51);
  // a message that does not fit leaves the state as it was
  const n = b.state.events.length;
  r.events.push({ type: 'call', car: 1, t: 502100 } as SF.RaceEvent);
  r.cross(1, 502100);
  const d = wire(S.pack(cx(r, 502200), 502200));
  d.cars[1].laps.from = 9999; // (a list that does not fit)
  const e = LS.applyDynamic(b.state, d);
  assert.equal(e.ok, false);
  assert.equal(b.state.events.length, n, 'nothing was added to the state of before');
});

// (performance review, finding 2) a rule plugin's speed cap (the car's pluginLaps, which Live Race does not send) reaches Live Race and the
// phones as one number, and car control reads it there
test("a rule plugin's speed cap reaches the other screens, and car control shows it there", () => {
  const CC = require('../renderer/carcontrol.js');
  const r = RE.createRace({ type: 'practice', minLap: 800, entries: entries(2) });
  r.start(0);
  r.cross(0, 5000);
  r.cross(0, 11000);
  r.cars[0].pluginLaps = [
    { timeMs: 0, speedCap: 80 },
    { timeMs: 0, speedCap: 60 }
  ];
  const S = LS.sender(),
    a = LS.applyDynamic(null, wire(S.pack(cx(r, 12000), 12000)));
  assert.ok(a.ok);
  const there = a.state.cars[0];
  assert.equal(there.pluginLaps, undefined, 'the list itself is not sent');
  assert.equal(there.ruleCap, 60);
  const o = CC.options({ carControl: 'on' });
  const lim = CC.limitOf(there, o);
  assert.equal(lim.pct, 60);
  assert.ok(lim.why.some((w: { src: string }) => w.src === 'rule'));
  assert.equal(CC.limitOf(a.state.cars[1], o).pct, 100, 'a car without a cap has none');
  // the cap is lifted: the next message says so
  r.cars[0].pluginLaps.push({ timeMs: 0 });
  const b = LS.applyDynamic(a.state, wire(S.pack(cx(r, 12100), 12100)));
  assert.ok(b.ok);
  assert.equal(CC.limitOf(b.state.cars[0], o).pct, 100);
});

// (long-run check, 2026-12) the other lists that grow with the race: the pit stops, the pit laps, the stints of an Endurance Race and the fuel
// samples (a window of the last 20) were still sent whole in every message: 145 KB a message after 8 hours with 16 cars. Now a message is as big
// at the end of a long race as near its start, and the receiver, fed every message, has every list exactly as the race has it.
test('a long Endurance race with fuel, pit stops and swaps: the message stays the same size, and the receiver rebuilds every list', () => {
  const En = require('../renderer/endurance.js');
  const N = 4,
    HOURS = 3,
    roster = (i: number) => [
      { id: 'a' + i, name: 'A' + i },
      { id: 'b' + i, name: 'B' + i }
    ];
  const r = RE.createRace({
    type: 'timed',
    duration: HOURS * 60 + 10,
    minLap: 800,
    fuel: { on: true, tank: 100, perLap: 2, rate: 20, pitHold: 2000, empty: 'stop' },
    endurance: En.clean({ sessionType: 'endurance', swapEvery: 20, swapConfirm: 'button' }),
    entries: Array.from({ length: N }, (_, i) => ({
      lane: i,
      driverId: 'a' + i,
      driverName: 'A' + i,
      carId: 'c' + i,
      teamId: 'T' + i,
      roster: roster(i)
    }))
  });
  r.start(0);
  const S = LS.sender(),
    lap = (i: number) => 6000 + i * 37,
    next = Array.from({ length: N }, (_, i) => lap(i)),
    pitUntil = new Array(N).fill(0),
    sizes: [number, number][] = [];
  let st: { cars: Record<string, unknown>[] } | null = null,
    t = 0,
    msgs = 0;
  const feed = (at: number) => {
    const m = S.pack(cx(r, at), at);
    if (!m) return null;
    const a = LS.applyDynamic(st, wire(m));
    assert.ok(a.ok, 'every message fits on the one before');
    st = a.state;
    msgs++;
    return m;
  };
  while (t < HOURS * 3600e3) {
    t += 200;
    for (let i = 0; i < N; i++) {
      if (pitUntil[i]) {
        if (t >= pitUntil[i]) {
          r.unblock(i, t);
          pitUntil[i] = 0;
          next[i] = t + lap(i);
        }
        continue;
      }
      if (t < next[i]) continue;
      r.cross(i, t);
      next[i] = t + lap(i);
      if (r.cars[i].fuel < 30) {
        r.block(i, t, true);
        pitUntil[i] = t + 6000;
        const look = r.enLook(i, t);
        if (look && look.due) r.swap(i, t);
      }
    }
    if (t % 1000 === 0) {
      r.tick(t);
      const m = feed(t);
      if (m && t % 60e3 === 0) sizes.push([t / 3600e3, JSON.stringify(m).length]); // (the size of a message, every minute)
    }
  }
  // a lap taken out of the middle (a removed lap): the lists shift, the next message says so
  r.removeLap(0, 10, true);
  feed(t + 500);
  const car = r.cars[0];
  assert.ok(
    car.pits.length > 30 && car.en!.stints.length > 5 && car.pitLaps.length > 30,
    `a long race: ${car.pits.length} stops, ${car.en!.stints.length} stints`
  );
  // the usual message (the median of an hour: a swap or a stop makes one a little bigger) in the first hour and in the last
  const median = (from: number, to: number) => {
      const x = sizes.filter(s => s[0] > from && s[0] <= to).map(s => s[1]);
      return x.sort((a, b) => a - b)[x.length >> 1];
    },
    early = median(0, 1),
    late = median(HOURS - 1, HOURS),
    biggest = Math.max(...sizes.map(s => s[1]));
  assert.ok(late - early < 300, `the message does not grow: ${early} bytes in the first hour, ${late} in the last`);
  assert.ok(biggest < 2 * early, `no message is far bigger: ${biggest} bytes`);
  // the receiver has every list as the race has it
  r.cars.forEach((c: SF.Car, i: number) => {
    const there = st!.cars[i] as Record<string, unknown>;
    for (const k of ['laps', 'bad', 'pits', 'pitLaps', 'fuelSamples', 'swapLaps'])
      assert.deepEqual(there[k], wire((c as unknown as Record<string, unknown>)[k]), `car ${i}: ${k}`);
    assert.deepEqual((there.en as { stints: unknown }).stints, wire(c.en!.stints), `car ${i}: the stints`);
    assert.deepEqual(wire(there.en), wire(c.en), `car ${i}: the whole Endurance state`);
  });
  assert.ok(msgs > 1000);
  // and the whole state in one go has the same lists
  const whole = LS.applyDynamic(null, wire(LS.packDynamic(cx(r, t + 600)))).state;
  assert.deepEqual(whole.cars[0].pits, wire(car.pits));
  assert.deepEqual(whole.cars[0].en.stints, wire(car.en!.stints));
});

test('a stint closed in place, or a stop filled in after it was sent, reaches the receiver', () => {
  const En = require('../renderer/endurance.js');
  const roster = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' }
  ];
  const r = RE.createRace({
    type: 'timed',
    duration: 60,
    minLap: 800,
    endurance: En.clean({ sessionType: 'endurance', swapEvery: 5, swapConfirm: 'button' }),
    entries: [{ lane: 0, driverId: 'a', driverName: 'A', carId: 'c0', teamId: 'T0', roster }]
  });
  r.start(0);
  for (let k = 1; k <= 60; k++) r.cross(0, k * 6000);
  r.tick(360000);
  const S = LS.sender();
  let st = LS.applyDynamic(null, wire(S.pack(cx(r, 360000), 360000))).state;
  r.swap(0, 361000);
  let a = LS.applyDynamic(st, wire(S.pack(cx(r, 361100), 361100)));
  assert.ok(a.ok);
  st = a.state;
  assert.deepEqual(st.cars[0].en.stints, wire(r.cars[0].en!.stints));
  assert.equal(st.cars[0].en.stints[0].ms1, 361000, 'the first stint was closed in place');
  // the race is over: the open stint is closed in place, the same object
  r.cars[0].en!.stints[1].ms1 = 400000;
  a = LS.applyDynamic(st, wire(S.pack(cx(r, 361200), 361200)));
  assert.ok(a.ok);
  assert.equal(a.state.cars[0].en.stints[1].ms1, 400000);
});

test('the oXigen race rules: the short-lap and reset marks and the lane changes per lap go as additions, and the receiver puts them back', () => {
  const r = pushSaveRace(2, 300),
    S = LS.sender();
  const c = r.cars[0] as SF.Car & { oxShort?: number[]; oxReset?: number[] };
  c.oxShort = Array.from({ length: 150 }, (_, k) => k * 2);
  c.oxReset = [3, 40];
  c.laneChanges = { up: 300, down: 300, perLap: Array.from({ length: 300 }, () => 2) };
  let st = LS.applyDynamic(null, wire(S.pack(cx(r, 4e6), 4e6))).state;
  assert.deepEqual(st.cars[0].oxShort, c.oxShort);
  assert.deepEqual(st.cars[0].laneChanges, wire(c.laneChanges));
  // the lap being driven counts one more press, then a new lap with a short-lap mark: only that goes
  c.laneChanges.up++;
  c.laneChanges.perLap[299]++;
  r.cross(0, 4e6);
  c.oxShort.push(300);
  c.laneChanges.perLap[300] = 1;
  const m = wire(S.pack(cx(r, 4e6 + 100), 4e6 + 100));
  const car = m.cars[0];
  assert.deepEqual(car.oxShort, { from: 150, tail: [300] });
  assert.ok(car.lanePerLap.from >= 296 && car.lanePerLap.tail.length <= 5, JSON.stringify(car.lanePerLap));
  assert.equal(car.laneChanges.perLap, null, 'the totals go without the list');
  assert.ok(JSON.stringify(m).length < 3000, JSON.stringify(m).length + ' bytes');
  const a = LS.applyDynamic(st, m);
  assert.ok(a.ok);
  st = a.state;
  assert.deepEqual(st.cars[0].oxShort, c.oxShort);
  assert.deepEqual(st.cars[0].oxReset, [3, 40]);
  assert.deepEqual(st.cars[0].laneChanges, wire(c.laneChanges));
});

// (race systems) the incident ledger (incidentledger.ts) grows with the race: Live Race gets it in short, as scalars (ledgerLive), and the laps
// that are not clean as additions (unclean); the ledger itself never goes
test('the incident ledger: scalars and the laps that are not clean as additions, never the ledger itself', () => {
  const r = RE.createRace({ type: 'practice', minLap: 800, deviceLaps: true, deviceDeslots: true, entries: entries(2) });
  r.start(0);
  let t = 5000;
  for (let k = 0; k < 400; k++) {
    for (let i = 0; i < 2; i++) r.cross(i, t + i * 37);
    if (k % 4 === 1) {
      r.deslot(0, t + 1000);
      r.deslotEnd(0, t + 2500);
    }
    t += 6000;
  }
  const S = LS.sender();
  let st = LS.applyDynamic(null, wire(S.pack(cx(r, t), t))).state;
  assert.equal(st.cars[0].ledger, undefined, 'the ledger stays on the race screen');
  assert.deepEqual(st.cars[0].unclean, r.cars[0].ledger!.x);
  assert.equal(st.cars[0].ledgerLive.deslots, 100);
  assert.equal(st.cars[0].ledgerLive.offMs, 150000);
  // one more lap with a deslot still open: a small message, the open deslot as a scalar, the new lap that is not clean as an addition
  r.deslot(0, t + 500);
  r.cross(0, t + 1000);
  const m = wire(S.pack(cx(r, t + 1100), t + 1100));
  assert.ok(JSON.stringify(m).length < 3000, JSON.stringify(m).length + ' bytes');
  assert.deepEqual(m.cars[0].unclean, { from: 100, tail: [400] });
  const a = LS.applyDynamic(st, m);
  assert.ok(a.ok);
  st = a.state;
  assert.equal(st.cars[0].ledgerLive.off, true);
  assert.equal(st.cars[0].ledgerLive.deslots, 101);
  assert.deepEqual(st.cars[0].unclean, r.cars[0].ledger!.x);
  assert.equal(st.cars[1].unclean.length, 0, 'a car the device judges and never left the slot: all its laps clean');
});
