'use strict';
// Scalextric Pro (ARC Pro) uses what its powerbase offers (docs/previews/race-review-controls.html 7 and 8), on the virtual powerbase in virtual
// time: the straight throttle curves Grid writes on connect (arclink.ts writeCurves) and the real pace car under the Safety Car (arcrace.ts pace).
const test = require('node:test');
const assert = require('node:assert/strict');
const { race } = require('./support/arcrig.js');
const { fakeClock } = require('./support/arcclock.js');
type Rec = Record<string, any>; // any: the modules, the engine and its cars, read by name
const g = globalThis as Rec;
const { createSim } = require('../renderer/arcsim.js'),
  { createLink } = require('../renderer/arclink.js'),
  P = require('../renderer/arcprotocol.js'),
  R = require('../renderer/arcrace.js'),
  F = require('../renderer/devicefacts.js'),
  SC = require('../renderer/safetycar.js'),
  DW = require('../renderer/devicewords.js');

// ---- 7: the throttle curves ----
const BENT = Array.from({ length: 64 }, (_, i) => Math.round((i / 63) ** 2 * 200));
test("a throttle curve is four blocks of 20 bytes; the straight one is the powerbase's own", () => {
  const b = P.encodeCurve(P.STRAIGHT_CURVE);
  assert.equal(P.toHex(b[0]), '00 03 07 0b 0f 13 17 1b 1f 23 27 2b 2f 33 37 3b 3f 00 00 00');
  assert.equal(P.toHex(b[3]), '03 c3 c7 cb cf d3 d7 db df e3 e7 eb ef f3 f7 fb ff 00 00 00');
  assert.throws(() => P.encodeCurve(P.STRAIGHT_CURVE.slice(1)), /64 values/);
  assert.throws(() => P.encodeCurve(BENT.map(v => v + 100)), /0\.\.255/);
  assert.deepEqual([P.curveUuid(1), P.curveUuid(6)], [0xff01, 0xff06]);
  assert.throws(() => P.curveUuid(7));
});

async function bare(o: { on?: boolean; fail?: number; wait?: number } = {}) {
  const clock = fakeClock(),
    sim = createSim({ clock, cars: [{ lapMs: 6000 }] });
  sim.curves[0] = BENT.slice();
  sim.failCurves = o.fail || 0;
  const link = createLink(sim, { clock, curves: () => o.on !== false });
  const states: string[] = [];
  link.on((e: Rec) => e.type === 'curves' && states.push(e.state));
  const p = link.connect();
  await clock.advance(o.wait ?? 6000);
  assert.equal(await p, true);
  return { clock, sim, link, states };
}
test('on connect every car ID gets the straight curve; "Write them again"; switched off nothing is written', async () => {
  const s = await bare();
  assert.deepEqual(s.states, ['writing', 'done']);
  assert.equal(s.sim.curveWrites.length, 24);
  assert(
    s.sim.curveWrites.every((w: Rec) => w.state === 1),
    'the cars held'
  );
  assert.deepEqual(s.sim.curves[0], [...P.STRAIGHT_CURVE], 'the curve another app left is gone');
  assert(s.link.link.curves.at > 0);
  assert.equal(s.link.lines.filter((l: string) => /curve 1/.test(l)).length, 4, 'in the capture log');
  const again = s.link.writeCurves();
  await s.clock.advance(4000);
  assert.equal(await again, true);
  assert.equal(s.sim.curveWrites.length, 48);
  s.link.beginCountdown();
  await s.clock.advance(500);
  assert.equal(await s.link.writeCurves(), false, 'not in a race');
  const off = await bare({ on: false });
  assert.deepEqual([off.states, off.sim.curveWrites.length], [[], 0]);
  assert.deepEqual(off.sim.curves[0], BENT);
});

test('a race that begins first is not held up: no curve while the cars race, the rest after it', async () => {
  const s = await bare({ wait: 1000 });
  s.link.beginCountdown();
  await s.clock.advance(1500);
  assert.equal(s.sim.currentState, 1);
  assert.equal(s.link.phase, 'countdown', 'the lights are not held up');
  assert.equal(s.link.link.curves.state, 'waiting');
  assert.equal(s.sim.curveWrites.length % 4, 0, 'no car has half a curve');
  s.link.go();
  await s.clock.advance(5000);
  assert(s.sim.curveWrites.length < 24);
  void s.link.finish();
  await s.clock.advance(6000);
  assert.equal(s.link.link.curves.state, 'done');
  assert.equal(new Set(s.sim.curveWrites.map((w: Rec) => w.car)).size, 6);
  assert(
    s.sim.curveWrites.every((w: Rec) => w.state !== 3),
    'never while racing'
  );
});

test('a curve that cannot be written is said and blocks nothing; a bad write is tried again', async () => {
  const s = await bare({ fail: 100 });
  assert.equal(s.link.link.curves.state, 'failed');
  assert.match(s.link.link.curves.error, /GATT/);
  s.link.beginCountdown();
  await s.clock.advance(1000);
  s.link.go();
  await s.clock.advance(500);
  assert.equal(s.sim.currentState, 3, 'the race goes on');
  assert.deepEqual((await bare({ fail: 2 })).states, ['writing', 'done']);
  const r = await race();
  r.sim.failCurves = 100;
  void r.link.writeCurves();
  await r.clock.advance(4000);
  assert.match(r.notices.join(' '), /the throttle curves could not be written\. The race can go on/);
});

test('the curves over Bluetooth: one characteristic a car, one operation at a time', async () => {
  const clock = fakeClock(),
    sim = createSim({ clock, cars: [{}] }),
    B = require('../renderer/arcble.js'),
    dev = B.fakeDevice(sim),
    link = createLink(B.createTransport({ bluetooth: { requestDevice: async () => dev } }), { clock, curves: () => true });
  const p = link.connect();
  await clock.advance(8000);
  assert.equal(await p, true);
  assert.equal(link.link.curves.state, 'done', link.link.curves.error);
  assert.deepEqual([...new Set(sim.curveWrites.map((w: Rec) => w.car))], [1, 2, 3, 4, 5, 6]);
  assert.equal(dev.gattOps.max, 1);
});

// ---- 8: the pace car ----
const SCSYS = { on: true, name: 'SC', pace: 50, overtake: 'nothing' };
const withPace = (setup: Rec = {}, sys: Rec = SCSYS) =>
  race({
    cars: [{ lapMs: 6000 }, { lapMs: 6400, lane: 2 }, undefined, undefined, undefined, { lapMs: 4000, position: 0.6 }],
    setup: { safetyCar: 'sc', arcPace: 'on', arcPacePower: 25, ...setup },
    cfg: { safetycar: SC.fromConfig(sys) }
  });
test('the pace car stands until the Safety Car is out, leads at its own power, and is never a car of the race', async () => {
  const r = await withPace({ arcPaceId: 6 }, { ...SCSYS, pace: 30 });
  await r.go();
  await r.run(8000);
  assert.equal(r.power(6), 0);
  assert.equal(r.b.paceCar(), null);
  r.yellow();
  await r.run(500);
  assert.deepEqual([r.power(6), r.driven(6)], [25, true], "not held to the field's cap");
  assert.equal(r.power(1), P.powerOf(30), "the field at the Safety Car's pace");
  assert.deepEqual(r.b.paceCar(), { id: 6, state: 'out', waits: true });
  await r.run(25000);
  assert.equal(r.eng.cars.length, 2, 'it never joins');
  assert(r.sim.trueLaps[5] >= 2, 'it drove laps');
});

test('the pace car comes in: it stops at its next crossing and the green flag waits for it', async () => {
  const r = await withPace();
  await r.go();
  await r.run(8000);
  r.yellow();
  await r.run(9000);
  r.eng.scInThisLap(r.clock.now());
  r.sync();
  assert.equal(r.b.paceCar().state, 'coming');
  assert.equal(await r.run(60000, () => !r.eng.flag), true, 'green');
  assert.equal(r.b.paceCar(), null, 'it had stopped');
  await r.run(500);
  assert.equal(r.power(6), 0);
  assert.deepEqual(
    r.kinds('arc-pace-car').map((l: Rec) => l[2].state),
    ['out', 'coming', 'in']
  );
  // Resume racing on the card of a Track Call takes it in the same way
  const call = await withPace();
  await call.go();
  await call.run(8000);
  assert(call.eng.call(0, call.clock.now(), { kind: 'controller' }));
  await call.run(9000);
  assert.equal(call.b.paceCar().state, 'out', "the call's yellow is the Safety Car");
  call.eng.resolveCall(call.eng.calls[0].id, 'resume', call.clock.now(), { resume: true });
  call.sync();
  assert.deepEqual([call.eng.flag, call.b.paceCar().state], ['yellow', 'coming']);
  assert.equal(await call.run(60000, () => !call.eng.flag), true);
  assert.equal(call.b.paceCar(), null);
  // the leader is at the line before the pace car: the flag stays yellow until it stands
  const slow = await withPace({ arcPacePower: 4 });
  await slow.go();
  await slow.run(8000);
  slow.yellow();
  await slow.run(3000);
  slow.eng.scInThisLap(slow.clock.now());
  slow.sync();
  assert.equal(await slow.run(40000, () => !!slow.eng.scWaits), true, 'the leader crossed first');
  assert.equal(slow.eng.flag, 'yellow');
  assert.equal(slow.b.act('paceStop'), true, 'the Race Director stops it');
  assert.equal(slow.eng.flag, '', 'then it is green');
});

test('"Laps on until you stop it": the flag does not wait, and it laps until the Race Director stops it', async () => {
  const r = await withPace({ arcPaceIn: 'laps' });
  await r.go();
  await r.run(8000);
  r.yellow();
  await r.run(5000);
  r.eng.scInThisLap(r.clock.now());
  assert.equal(await r.run(20000, () => !r.eng.flag), true);
  await r.run(20000);
  assert.deepEqual(r.b.paceCar(), { id: 6, state: 'laps', waits: false });
  assert.equal(r.power(6), 25);
  assert.equal(r.b.act('paceStop'), true);
  await r.run(500);
  assert.equal(r.power(6), 0);
});

test('red, a pause, Stop all cars, the track power off, a lost link and the end: the pace car stops as every other car', async () => {
  const out = async () => {
    const r = await withPace();
    await r.go();
    await r.run(8000);
    r.yellow();
    await r.run(3000);
    assert.equal(r.power(6), 25);
    return r;
  };
  let r = await out();
  r.red();
  await r.clock.advance(500);
  assert.equal(r.sim.anyCarMoving(), false, 'red');
  r = await out();
  r.pause();
  await r.clock.advance(500);
  assert.equal(r.sim.anyCarMoving(), false, 'a pause');
  r.pause();
  await r.run(500);
  assert.equal(r.power(6), 25, 'on after it');
  r.b.power(false);
  await r.clock.advance(300);
  assert.equal(r.power(6), 0, 'the track power off');
  r.b.power(true);
  await r.run(500);
  r.b.act('stopAll');
  await r.clock.advance(500);
  assert.equal(r.sim.anyCarMoving(), false, 'Stop all cars');
  r = await out();
  const n = r.sim.writes.length;
  r.sim.dropLink();
  assert.equal(r.phase, 'paused');
  await r.clock.advance(6000);
  assert.deepEqual([...r.sim.writes[n]].slice(0, 7), [3, 0, 0, 0, 0, 0, 0], 'the first frame back stops it too');
  assert.equal(r.sim.anyCarMoving(), false);
  r = await out();
  r.phase = 'finished';
  r.sync();
  await r.clock.advance(500);
  assert.equal(r.sim.anyCarMoving(), false, 'the end');
  assert.equal(r.b.paceCar(), null);
});

test("the car ID of the pace car is a driver's or the ghost's: they keep it, there is no pace car, and it is said", async () => {
  const r = await withPace({ arcPaceId: 2 });
  assert.match(r.notices.join(' '), /car ID 2 is Ben, so there is no pace car in this race/);
  await r.go();
  await r.run(9000);
  r.yellow();
  await r.run(5000);
  assert.equal(r.driven(2), false);
  assert(r.eng.cars[1].laps.length > 0, 'Ben races');
  const s = { sessionType: 'race', safetyCar: 'sc', arcPace: 'on', ghost: 'beat', ghostCar: 'device' };
  assert.equal(DW.paceClash(s), true, 'both on their standard car ID 6');
  assert.equal(DW.paceClash({ ...s, arcPaceId: 5 }), false);
  assert.equal(DW.paceClash({ ...s, ghost: 'off' }), false);
  g.Devices = null;
  const note = (x: Rec, ids: number[] = []) => DW.raceNotes(F.of('arcpro', x), x, { ids }).join(' ');
  assert.match(note(s), /Car ID 6 of the pace car is the ghost car/);
  assert.match(note({ ...s, ghost: 'off' }, [1, 6]), /has a driver in this race/);
  assert.equal(note({ ...s, ghost: 'off' }, [1, 2]), '');
  assert.equal(DW.raceNotes(F.of('oxigen', s), s, { ids: [6] }).join(' '), '', 'oXigen has no such pace car');
  // no Safety Car System, or the switch off: no pace car
  assert.equal(R.paceOptions({ arcPace: 'on' }), null);
  assert.equal(R.paceOptions({ safetyCar: 'sc' }), null);
  assert.deepEqual(R.paceOptions({ safetyCar: 'sc', arcPace: 'on' }), { id: 6, power: 18, after: 'stop' });
});
