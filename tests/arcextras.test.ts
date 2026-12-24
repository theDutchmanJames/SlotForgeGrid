// The Scalextric Pro extras of docs/previews/kers-and-more.html: KERS that charges, the rumble of the controllers, the throttle curve of a driver,
// driving without a race, and the finish where the winner ends the race (every device), on the virtual powerbase in virtual time.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { race } = require('./support/arcrig.js');
const P = require('../renderer/arcprotocol.js'),
  OR = require('../renderer/oxigenrules.js'),
  RU = require('../renderer/arcrumble.js'),
  E = require('../renderer/engine.js'),
  Words = require('../renderer/setupwords.js');
type Rec = Record<string, any>; // any: the rig, the engine and its cars, read by name
const KERS = { oxP2p: 'button', oxP2pGets: 'kers', oxKersCharge: 6 };
const tap = async (r: Rec, n: number) => {
  r.sim.press(n, 'double', 400);
  await r.run(800);
};

test('KERS: 80 % without it, only a full one gives full power for 3 s, then it charges again', async () => {
  const r = await race({ setup: KERS });
  await r.go();
  await r.run(1500);
  assert.equal(r.power(1), P.powerOf(80));
  const c = r.eng.cars[0];
  assert(c.dev.kers > 0 && c.dev.kers < 100, 'it charges: ' + c.dev.kers);
  await tap(r, 1);
  assert.equal(r.power(1), P.powerOf(80), 'not full: nothing happens');
  await r.run(6000);
  assert.equal(c.dev.kers, 100);
  assert.equal(r.kinds('kers-full').length, 2, 'both cars, once');
  assert.match(OR.kersHtml(r.eng, c), /READY/);
  await tap(r, 1);
  assert.deepEqual([r.power(1), r.power(2)], [63, P.powerOf(80)]);
  assert.match(OR.kersHtml(r.eng, c), /BOOST [23] s/);
  assert.match(OR.kersTowerHtml(r.eng), /BOOST[\s\S]*READY|READY[\s\S]*BOOST/);
  await r.run(3000);
  assert.equal(r.power(1), P.powerOf(80), 'over');
  assert(c.dev.kers < 50, 'empty again');
  await r.run(7000);
  await tap(r, 1);
  assert.equal(r.kinds('oxigen-push').length, 2, 'as often as it is full');
  assert.deepEqual(r.calls, [], 'no Track Call');
});

test('KERS charges by lifting only with the trigger released, never under a flag, and can start full', async () => {
  const r = await race({ setup: { ...KERS, oxKersHow: 'lift' } });
  await r.go();
  await r.run(4000);
  assert(r.eng.cars[0].dev.kers <= 5, 'flat out (the trigger reads 0 for a moment at green)');
  r.sim.setThrottle(1, 0);
  await r.run(3000);
  const at = r.eng.cars[0].dev.kers;
  assert(at >= 30 && at <= 60, String(at));
  assert(r.eng.cars[1].dev.kers <= 5);
  r.yellow();
  await r.run(3000);
  assert(r.eng.cars[0].dev.kers - at <= 10, 'not under yellow');
  const full = await race({ setup: { ...KERS, oxKersStart: 'full' } });
  await full.go();
  await full.run(500);
  assert.equal(full.eng.cars[0].dev.kers, 100);
  assert.match(OR.kersHtml({ events: [], cars: [] }, null), /No KERS/);
});

test('the rumble: its steps, its strength, a signal that is off, and a new one in the place of the old', () => {
  const sent: number[][] = [],
    queue: { f: () => void; ms: number; id: number }[] = [];
  let id = 0,
    opt: Rec = {};
  const clock = {
    setTimeout: (f: () => void, ms: number) => (queue.push({ f, ms, id: ++id }), id),
    clearTimeout: (k: number) => {
      const i = queue.findIndex(x => x.id === k);
      if (i >= 0) queue.splice(i, 1);
    }
  };
  const p = RU.createPlayer({ clock, set: (n: number, v: number) => sent.push([n, v]), options: () => RU.options(opt) });
  const drain = () => {
    while (queue.length) queue.shift()!.f();
  };
  assert.equal(p.play(1, 'kers'), true);
  assert.equal(p.play(1, 'kers'), false, 'it plays already');
  drain();
  assert.deepEqual(
    sent,
    [
      [1, 143],
      [1, 0],
      [1, 143],
      [1, 0],
      [1, 0]
    ],
    '80 % of the strength 70'
  );
  assert.equal(p.play(1, 'rain'), false, 'off by itself');
  assert.equal(p.play(1, 'rain', true), true, 'but it can be tried');
  assert.equal(p.play(1, 'flag'), true);
  assert.equal(queue.length, 1, 'one signal at a time');
  p.stopAll();
  assert.equal(queue.length, 0);
  assert.deepEqual(sent.at(-1), [1, 0]);
  opt = { on: false };
  assert.equal(p.play(1, 'flag'), false);
  for (const s of RU.SIGNALS) for (const [v, ms] of s.steps) assert(v >= 0 && v <= 1 && ms >= 150, s.key);
});

test('the rumble in a race: green, a flag for everyone, a pit stop for its own driver; every controller is still at the end', async () => {
  const r = await race();
  const seen: number[][] = [];
  const write = r.sim.writeCommand;
  r.sim.writeCommand = async (b: Uint8Array) => {
    seen.push([...b.slice(7, 13)]);
    return write.call(r.sim, b);
  };
  const felt = (n: number) => seen.some(x => x[n - 1]! > 0);
  await r.go();
  await r.run(500);
  assert(felt(1) && felt(2) && !felt(3), 'green, only the controllers that are on');
  await r.run(4000);
  seen.length = 0;
  r.sim.pitStop(1, 5000);
  assert.equal(await r.run(15000, () => felt(1)), true, 'the pit stop');
  assert.equal(felt(2), false);
  await r.run(9000);
  seen.length = 0;
  r.yellow();
  await r.run(700);
  assert(felt(1) && felt(2), 'the yellow flag');
  await r.run(3000);
  assert.deepEqual(seen.at(-1)!.slice(0, 2), [0, 0]);
});

test('the throttle curve of a driver is on its car before the race, and gone after it', async () => {
  const r = await race({
    curves: true,
    cfg: {
      entries: [
        { lane: 0, driverId: 'a', driverName: 'Anna', address: 1, arcCurve: 'soft' },
        { lane: 1, driverId: 'b', driverName: 'Ben', address: 2 }
      ]
    }
  });
  await r.clock.advance(6000);
  assert.deepEqual(r.sim.curves[0], [...P.curveTable('soft')]);
  assert.deepEqual(r.sim.curves[1], [...P.STRAIGHT_CURVE]);
  const n = r.sim.curveWrites.length;
  await r.go();
  await r.run(3000);
  assert.equal(r.sim.curveWrites.length, n, 'nothing is written in the race');
  r.b.off();
  await r.clock.advance(6000);
  assert.deepEqual(r.sim.curves[0], [...P.STRAIGHT_CURVE]);
  for (const k of ['straight', 'gentle', 'soft', 'direct']) {
    const t = P.curveTable(k);
    assert.equal(t.length, 64);
    assert.equal(t[63], 255, k + ' ends at full power');
    assert(t.every((v: number, i: number) => i === 0 || v >= t[i - 1]!));
  }
  assert.equal(P.curveKey('toString'), 'straight');
});

test('drive without a race: every car at its own highest speed, and a race stops it', async () => {
  const r = await race({ curves: true });
  await r.clock.advance(6000);
  r.link.drive([{ min: 20, max: 60 }, null, null, null, null, null]);
  await r.clock.advance(500);
  assert.equal(r.link.driving, true);
  assert.deepEqual([r.power(1), r.power(2)], [P.powerOf(60), 63]);
  r.link.calibrate(2, 40);
  assert.equal(r.link.driving, false, 'a calibration ends it');
  r.link.calibrate(2, null);
  r.link.drive([null, null, null, null, null, null]);
  await r.lights();
  assert.equal(r.link.driving, false);
  assert.equal(r.power(1), 0, 'the cars stand in the lights');
  assert.throws(() => r.link.drive([]), /no race is on/);
  await r.green();
  assert.equal(r.power(1), 63);
});

test('the winner ends the race: everyone else finishes the lap they are on, ranked by their laps', () => {
  const mk = (endRule: string) => {
    const e = E.createRace({
      type: 'race',
      laps: 3,
      endRule,
      skipFirst: true,
      entries: [0, 1, 2].map(lane => ({ lane, driverName: 'D' + lane }))
    });
    e.start(0);
    for (let i = 0; i < 3; i++) e.cross(i, 100 + i);
    return e;
  };
  const r = mk('lap');
  for (const [i, t] of [
    [0, 5000],
    [1, 6000],
    [2, 9000],
    [0, 10000],
    [1, 12000],
    [0, 15000]
  ] as const)
    r.cross(i, t);
  assert.equal(r.status, 'running', 'the winner is in, the others are not');
  assert.equal(r.leadInMs, 15000);
  assert.deepEqual(
    r.cars.map((c: Rec) => !!c.done),
    [true, false, false]
  );
  const back = mk('lap');
  back.restore(r.snapshot(15500));
  assert.equal(back.leadInMs, 15000, 'kept across a restart of Grid');
  r.cross(2, 18000);
  assert.equal(r.status, 'running');
  r.cross(1, 18500);
  assert.equal(r.status, 'finished');
  assert.deepEqual(
    r.standings().map((s: Rec) => s.car.lane),
    [0, 1, 2]
  );
  assert.deepEqual(
    r.cars.map((c: Rec) => c.laps.length),
    [3, 3, 2]
  );
  // a car that crossed after the winner but was reported before it has taken the flag there
  const late = mk('lap');
  for (const [i, t] of [
    [0, 5000],
    [1, 6000],
    [0, 10000],
    [1, 15010],
    [0, 15000]
  ] as const)
    late.cross(i, t);
  assert.equal(late.cars[1].done, true);
  assert.equal(late.cars[2].done, false);
  const all = mk('all');
  for (const [i, t] of [
    [0, 5000],
    [1, 6000],
    [0, 10000],
    [0, 15000],
    [1, 16000]
  ] as const)
    all.cross(i, t);
  assert.equal(all.cars[1].done, false, 'every lap, as before');
  assert.equal(typeof Words, 'object');
});

test('the winner first: a restart of Grid, a pause, cars with equal laps and rivals', () => {
  const entries = [0, 1, 2].map(lane => ({ lane, driverName: 'D' + lane }));
  const mk = (over: Rec = {}) => {
    const e = E.createRace({ type: 'race', laps: 4, endRule: 'lap', skipFirst: false, entries, ...over });
    e.start(over.at || 0);
    e.cars.forEach((c: Rec) => (c.started = true));
    return e;
  };
  const drive = (e: Rec, list: number[][]) => list.forEach(([i, t]) => e.cross(i, t));
  // the clock of a new session starts lower than the one the race began on: the flag still counts
  const a = mk({ laps: 2, at: 900000 });
  drive(a, [
    [0, 905000],
    [1, 906000],
    [2, 909000],
    [0, 910000]
  ]);
  const b = mk({ laps: 2 });
  assert(b.restore(a.snapshot(911000)));
  b.resume(5000);
  drive(b, [
    [1, 7000],
    [2, 9000]
  ]);
  assert.equal(b.status, 'finished');
  // a lapped car that has finished is not ahead of one that drove the same laps sooner
  const c = mk();
  drive(c, [
    [0, 4000],
    [1, 5000],
    [0, 8000],
    [1, 10000],
    [0, 12000],
    [2, 13000],
    [0, 16000],
    [2, 17000]
  ]);
  assert.equal(c.cars[2].done, true);
  assert.equal(c.cars[1].laps.length, 2);
  assert.deepEqual(
    c.standings().map((s: Rec) => s.car.lane),
    [0, 1, 2]
  );
});

test('what Grid keeps of a shared car (colours, service log, calibration) is under the id its own lists and the calibration use', () => {
  const { looksId } = require('../renderer/paddockshared');
  const car = { id: 'library-id' };
  assert.equal(looksId({ car, timing: { originalId: 'old-car' } }, car), 'old-car', 'a car adopted from the own database');
  assert.equal(looksId({ car, timing: { originalId: 'other', binding: { localCarId: 'bound' } } }, car), 'bound');
  assert.equal(looksId({ car }, car), 'library-id');
  assert.equal(looksId({ car: null, timing: { originalId: 'unused' } }, car, {}), 'library-id', 'a new car without settings of its own');
  assert.equal(looksId({ car: null, timing: { originalId: 'made' } }, car, { timingExtras: { originalId: 'made' } }), 'made');
});
