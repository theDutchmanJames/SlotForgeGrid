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
