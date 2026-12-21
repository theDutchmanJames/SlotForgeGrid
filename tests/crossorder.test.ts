'use strict';
// SlotForge Grid: who crossed the line first where a device reports crossings later than they happened (renderer/crossorder.ts), and everything that
// asks it: the yellow overtakes and the Safety Car's own on Scalextric Pro (reports up to 1.8 s late, exact times) and oXigen (stamped as they
// arrive, about 0.3 s), the end of a race whose last crossings are still on their way, close finishes, and push-to-pass within a second.
const test = require('node:test');
const assert = require('node:assert/strict');
const RE = require('../renderer/engine.js');
const PR = require('../renderer/penaltyrules.js');
const Sc = require('../renderer/safetycar.js');
const OR = require('../renderer/oxigenrules.js');
const DW = require('../renderer/devicewords.js');
const CR = require('../renderer/carrerarace.js');

type Rec = Record<string, any>; // any: the race and its cars, read by name
const PEN = { name: 'Points', ruleMode: 'custom', rules: [] };
const ev = (R: Rec, type: string, car?: number) => R.events.filter((e: Rec) => e.type === type && (car === undefined || e.car === car));

/** a race of cars A, B (and C) on a device, all under yellow from 16 s: A leads B by `gap` ms at every line until then */
function race(device: string, o: { gap?: number; rule?: string; sc?: Rec | null; cars?: number; cfg?: Rec } = {}) {
  const gap = o.gap ?? 1000;
  const R = RE.createRace({
    type: 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    deviceLaps: true,
    deviceDeslots: device === 'oxigen',
    device,
    penalty: RE.penaltyConfig(PEN),
    pr: PR.options({ penalty: PEN, setup: { yellowPass: o.rule || 'points' }, device }),
    ...(o.sc ? { safetycar: Sc.clean(o.sc) } : {}),
    entries: Array.from({ length: o.cars || 2 }, (_, i) => ({ lane: i, driverName: 'ABC'[i] })),
    ...(o.cfg || {})
  });
  R.start(0);
  for (let k = 1; k <= 3; k++) {
    R.cross(0, k * 5000);
    R.cross(1, k * 5000 + gap);
  }
  return R;
}
/** the lap from 15 s on is driven under yellow: both cross once under it, in order */
function yellow(R: Rec, gap = 1000) {
  R.setFlag('yellow', 16500);
  R.cross(0, 20000);
  R.cross(1, 20000 + gap);
  return R;
}

test('Scalextric Pro: a crossing reported first is no pass, the times of both decide (yellow and Safety Car)', () => {
  for (const sc of [null, {}]) {
    const type = sc ? 'scpass' : 'yellowpass';
    // B is reported first; A crossed a second before it and is reported 1.5 s later
    let R = yellow(race('arcpro', { sc }));
    R.cross(1, 26000);
    R.tick(26300);
    R.cross(0, 25000);
    R.tick(29000);
    assert.equal(ev(R, type).length, 0, 'A was ahead all the time');
    assert.equal(R.cars[1].points, 0);
    // the other way round: A is reported first, but B had crossed before it
    R = yellow(race('arcpro', { sc }));
    R.cross(0, 25000);
    R.cross(1, 24500);
    R.tick(28000);
    assert.equal(ev(R, type, 1).length, 1, 'B passed A, though A was reported first');
    assert.equal(R.cars[1].points, 2);
    assert.equal(R.cars[0].points, 0);
    // B passes A, which is far behind now: judged once A's crossing could have come, not before
    R = yellow(race('arcpro', { sc }));
    R.cross(1, 25000);
    R.tick(26700);
    assert.equal(R.cars[1].points, 0, 'A may still be reported');
    R.tick(27000);
    assert.equal(R.cars[1].points, 2);
    R.cross(0, 29000);
    assert.equal(R.cars[1].points, 2, 'once');
  }
});

test('oXigen: a pass closer than its 0.3 s is not judged, a clear one is (yellow and Safety Car)', () => {
  for (const sc of [null, {}]) {
    let R = yellow(race('oxigen', { sc }));
    R.cross(1, 25000);
    R.cross(0, 25250);
    R.tick(30000);
    assert.equal(R.cars[1].points, 0, '0.25 s apart: nobody can tell');
    R = yellow(race('oxigen', { sc }));
    R.cross(1, 25000);
    R.cross(0, 25400);
    assert.equal(R.cars[1].points, 2, '0.4 s apart: a pass');
    // side by side a lap ago: no place was gained
    R = yellow(race('oxigen', { sc, gap: 200 }), 200);
    R.cross(1, 24000);
    R.cross(0, 25000);
    assert.equal(R.cars[1].points, 0);
  }
});

test('"give it back" on Scalextric Pro: a place given back counts, whichever crossing is reported first', () => {
  const R = yellow(race('arcpro', { rule: 'back' }));
  R.cross(1, 24500);
  R.cross(0, 25000); // (B passed A)
  assert.equal(ev(R, 'yellowpass', 1)[0].back, true);
  R.cross(1, 30000); // (B is reported first; A crossed before it)
  R.cross(0, 29400);
  R.tick(33000);
  assert.equal(R.cars[1].points, 0, 'given back');
  const K = yellow(race('arcpro', { rule: 'back' }));
  K.cross(1, 24500);
  K.cross(0, 25000);
  K.cross(1, 29500);
  K.cross(0, 30000);
  assert.equal(K.cars[1].points, 2, 'kept');
  // the Safety Car's own: a place taken back clears the debt, a crossing that is only reported first does not
  const S = yellow(race('arcpro', { sc: { overtake: 'giveback' } }));
  S.cross(1, 24500);
  S.cross(0, 25000);
  assert.deepEqual(S.cars[1].scOwe, [0]);
  S.cross(0, 30000);
  S.cross(1, 29500);
  S.tick(33000);
  assert.deepEqual(S.cars[1].scOwe, [0], 'B still leads A: not given back');
  S.setFlag('yellow', 34000);
  assert.equal(S.cars[1].points, 2);
});

test('a place still waited for when the yellow goes in, or when a pause comes, is judged all the same', () => {
  let R = yellow(race('arcpro'));
  R.cross(1, 25000);
  R.setFlag('yellow', 25500);
  R.tick(27000);
  assert.equal(R.cars[1].points, 2);
  R = yellow(race('arcpro', { sc: { overtake: 'giveback' } }));
  R.cross(1, 25000);
  R.setFlag('yellow', 25500);
  R.tick(27000);
  assert.equal(R.cars[1].points, 2, 'the Safety Car is in: it cannot be given back any more');
  R = yellow(race('arcpro'));
  R.cross(1, 25000);
  R.pause(25500);
  R.resume(60000);
  R.tick(60500);
  assert.equal(R.cars[1].points, 0, 'the pause is not part of the wait');
  R.tick(62000);
  assert.equal(R.cars[1].points, 2);
});

test('without a device a place is judged at the crossing, as before', () => {
  const R = yellow(race('none', { sc: { targetOn: 'off' }, cfg: { deviceLaps: false, device: 'none' } }));
  assert.deepEqual(R.crossClock, { late: 0, close: 0 });
  R.cross(1, 25000);
  assert.equal(R.cars[1].points, 2);
});

/** a race of 3 laps that ends with the leader */
function toFlag(device: string) {
  const R = RE.createRace({
    type: 'race',
    laps: 3,
    endRule: 'leader',
    minLap: 800,
    deviceLaps: true,
    device,
    entries: [0, 1, 2].map(i => ({ lane: i, driverName: 'ABC'[i] }))
  });
  R.start(0);
  for (let k = 1; k <= 2; k++) for (let i = 0; i < 3; i++) R.cross(i, k * 5000 + i * 300);
  return R;
}
test('Scalextric Pro: the race ends with the leader, and a crossing from before that is still counted', () => {
  const R = toFlag('arcpro');
  R.cross(1, 15200); // (B is reported first, and seems to win)
  assert.equal(R.status, 'running', 'the last crossings are on their way');
  assert.equal(R.elapsed(16000), 15200, 'the race clock stands at the finish');
  R.tick(16000);
  R.cross(0, 15000); // (A crossed before it)
  assert.equal(R.cross(2, 15600), false, 'C crossed after the finish: not a lap of the race');
  R.tick(16800);
  assert.equal(R.status, 'running');
  R.tick(17100);
  assert.equal(R.status, 'finished');
  assert.equal(R.endAt, 15000, 'the end is the winner’s crossing');
  assert.deepEqual(
    R.standings().map((s: Rec) => [s.index, s.car.laps.length]),
    [
      [0, 3],
      [1, 3],
      [2, 2]
    ]
  );
  assert.deepEqual([R.cars[0].place, R.cars[1].place], [1, 2], 'the places by the crossings');
  // a lapped car's crossing just before the finish
  const L = toFlag('arcpro');
  L.cross(0, 15000);
  L.tick(15500);
  L.cross(1, 14900);
  assert.equal(L.cars[1].laps.length, 3);
  assert.equal(L.standings()[0].index, 1);
  // Stop and a pause while they are awaited: the race is over at its finish
  const S = toFlag('arcpro');
  S.cross(0, 15000);
  S.stop(15800);
  assert.deepEqual([S.status, S.endAt, S.endedBy], ['finished', 15000, 'The lead car finished']);
  const P = toFlag('arcpro');
  P.cross(0, 15000);
  P.setFlag('red', 15800);
  assert.equal(P.status, 'finished');
  // crash recovery in that moment
  const C = toFlag('arcpro');
  C.cross(0, 15000);
  const C2 = RE.createRace(C.cfg);
  assert.equal(C2.restore(JSON.parse(JSON.stringify(C.snapshot(15500)))), true);
  C2.resume(90000);
  C2.tick(92000);
  assert.equal(C2.status, 'finished');
  assert.equal(C2.endAt - C2.t0, 15000);
});

test('a timed race: a crossing from before the end, reported after it, is a lap and not the finish', () => {
  const R = RE.createRace({
    type: 'timed',
    duration: 0.5,
    minLap: 800,
    deviceLaps: true,
    device: 'arcpro',
    entries: [0, 1].map(i => ({ lane: i, driverName: 'AB'[i] }))
  });
  R.start(0);
  for (let k = 1; k <= 5; k++) {
    R.cross(0, k * 5000);
    R.cross(1, k * 5000 + 400);
  }
  R.tick(30500);
  R.cross(0, 30100); // (after the time: its finish)
  R.tick(31000);
  R.cross(1, 29900); // (before the time, reported 1.1 s later)
  assert.equal(R.cars[1].done, false);
  assert.equal(R.status, 'running');
  R.cross(1, 35000);
  assert.equal(R.cars[1].laps.length, 7);
  assert.equal(R.status, 'finished');
});

test('oXigen: a crossing is stamped as it arrives, so the race ends at once; a finish closer than 0.3 s is said, not changed', () => {
  const R = toFlag('oxigen');
  R.cross(0, 15000);
  assert.equal(R.status, 'finished');
  const T = RE.createRace({ type: 'race', laps: 2, deviceLaps: true, device: 'oxigen', minLap: 800, entries: [0, 1].map(i => ({ lane: i, driverName: 'AB'[i] })) }); // prettier-ignore
  T.start(0);
  T.cross(0, 5000);
  T.cross(1, 6000);
  T.cross(1, 10000);
  T.cross(0, 10120);
  assert.equal(T.status, 'finished');
  assert.deepEqual(T.closeFinish(), [{ a: 1, b: 0, ms: 120 }]);
  assert.match(DW.closeFinish(T), /^Too close to call: B and A \(0\.12 s\)\. The dongle times a crossing to about 0\.3 s/);
  assert.equal(T.standings()[0].index, 1, 'the result stays as reported');
  const A = race('arcpro', { gap: 120, cfg: { type: 'race', laps: 3, duration: 0 } });
  assert.match(
    DW.finalNotes(T),
    /<span class="dvt">OX<\/span><b>Too close to call: B and A \(0\.12 s\)\.<\/b><p>The dongle times a crossing/,
    'over the final check'
  );
  assert.deepEqual(A.closeFinish(), [], 'the base clock tells 0.12 s apart');
});

test('push-to-pass: of two cars less than 0.3 s apart both get the push; behind that only the one behind', () => {
  const o = OR.options({ oxP2p: 'gap' }),
    cars = (a: number, b: number, la = 3, lb = 3) => [
      { laps: Array(la).fill(5000), last: a },
      { laps: Array(lb).fill(5000), last: b }
    ];
  assert.deepEqual(OR.pushersAtLine(cars(10000, 10200), 1, 10200, o, 0, 300), [1, 0], 'nobody can tell who is behind');
  assert.deepEqual(OR.pushersAtLine(cars(10000, 10500), 1, 10500, o, 0, 300), [1]);
  assert.deepEqual(OR.pushersAtLine(cars(10000, 11500), 1, 11500, o, 0, 300), [], 'more than a second');
  assert.deepEqual(OR.pushersAtLine(cars(10000, 10200, 4, 3), 1, 10200, o, 0, 300), [1], 'a lapped car: only the car behind');
});

test('Carrera: two crossings close together keep the distance the Control Unit gave them, also when its clock is fitted again', () => {
  // (the offset is the least of the last two buckets: it moves up 20 ms when a new bucket begins between the two reports)
  const at = CR.hostClock({ bucketMs: 1000 });
  at(0, 10000, 5000);
  at(0, 11000, 5980);
  const a = at(0, 11990, 6900),
    b = at(0, 12000, 6910);
  assert.equal(b - a, 10, 'the second car crossed 10 ms after the first');
});

test('Scalextric Pro: two crossings close together keep the powerbase’s own distance on the host clock', async () => {
  const { fakeClock } = require('./support/arcclock.js'),
    clock = fakeClock(),
    link = require('../renderer/arclink.js').createLink(require('../renderer/arcsim.js').createSim({ clock, cars: [{ lapMs: 6000 }] }), {
      clock
    });
  const on = link.connect();
  await clock.advance(3000);
  await on;
  link.beginCountdown();
  await clock.advance(1000);
  link.go();
  await clock.advance(5000);
  const a = link.hostOf(400);
  assert.equal(link.hostOf(401) - a, 10);
  assert.equal(link.hostOf(399) - a, -10);
});
