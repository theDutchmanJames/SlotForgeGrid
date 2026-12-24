'use strict';
// Race systems rework, fuel from the trigger and failures that bite (docs/previews/race-systems-fuel-failures.html FF1–FF7, option A): the fuel
// added up from the trigger as the car drives, the Control Unit's tank on Carrera, the held refuelling ended by the round button, fuel weight by
// default, failures that act in their own way, a chance that grows with abuse, and a warning lap. Each rule on its own, then the real engine
// fed by the virtual oXigen dongle (OxigenSim, the car commands checked) and the virtual Carrera Control Unit (the speed words).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const FD = require('../renderer/fueldrive.js');
const FA = require('../renderer/failureacts.js');
const Fl = require('../renderer/failures.js');
const RE = require('../renderer/engine.js');
const CC = require('../renderer/carcontrol.js');
const Dm = require('../renderer/damage.js');
const IL = require('../renderer/incidentledger.js');
const { oxRig, cuRig } = require('./support/racesystems-rigs');

type Rec = Record<string, any>; // any: the races and cars of these tests, read back by name
const FUEL = (o: Rec = {}) => RE.fuelConfig({}, { tank: 120, perLap: 2, rate: 10, empty: 'warn', ...o }, null);
const near = (v: number, want: number, tol: number, what: string) =>
  assert.ok(Math.abs(v - want) <= tol, `${what}: ${v}, want ${want} ± ${tol}`);

// ---- FF1 fuel from the trigger, added up as the car drives ----
test('FF1: the rate of a trigger, the samples added up, off the slot burns nothing, a lap not covered falls back', () => {
  assert.deepEqual([0, 0.5, 0.75, 1].map(FD.rateOf), [0.4, 0.8, 1, 1.2], 'coasting 0.8 a lap, average 2.0, flat out 2.4 (perLap 2)');
  assert.deepEqual(FD.raceConfig({}, 'oxigen'), { fuelDrive: true, refuelHold: true }, 'on by default on oXigen');
  assert.deepEqual(FD.raceConfig({ fuelThrottle: 'off', refuelHold: 'off' }, 'oxigen'), { fuelDrive: false, refuelHold: false });
  assert.deepEqual(FD.raceConfig({ fuelCount: 'lap' }, 'oxigen').fuelDrive, false, 'once a lap: the lap mean (O10)');
  assert.deepEqual(FD.raceConfig({}, 'carrera'), { fuelDrive: false, refuelHold: false });
  const c: Rec = { thr: 100, laps: [8000] };
  FD.reset(c, 0);
  for (let t = 100; t <= 4000; t += 100) FD.step(c, t, false);
  c.thr = 0;
  for (let t = 4100; t <= 8000; t += 100) FD.step(c, t, true); // (off the slot)
  assert.equal(c.fd.ms, 8000);
  assert.equal(FD.lapRate(c.fd, 8000), 0.6, 'half the lap flat out, half off the slot');
  near(FD.burnt(c, 2), 1.2, 1e-9, 'burnt so far: 2 × 0.6');
  const gap: Rec = { thr: 50 };
  FD.reset(gap, 0);
  FD.step(gap, 100, false);
  FD.step(gap, 5000, false); // (a gap of 4.9 s: not covered)
  assert.equal(FD.lapRate(gap.fd, 8000), null, 'less than half of the lap covered: the lap mean instead');
  assert.equal(FD.lapRate(null, 8000), null);
});

test('FF1 on the virtual oXigen dongle: flat out uses 2.4 a lap, half trigger 1.6; the gauge falls while the car drives; a deslot burns nothing', () => {
  const x = oxRig({ cfg: { fuel: FUEL(), fuelThrottle: true, grip: { fuelDrive: true } }, setup: { carControl: 'off' } });
  x.sim.throttle(1, 127);
  x.sim.throttle(2, 64);
  x.start();
  x.run(40000);
  const [a, b] = x.R.cars;
  assert.ok(a.fuelSamples.length >= 3, 'laps with fuel: ' + a.fuelSamples.length);
  // (review WT1: the burn counts against the car's usual lap, so a lap a little slower than usual at the same trigger uses a little more)
  for (const s of a.fuelSamples.slice(1)) near(s.used, 2.4, 0.15, 'flat out, lap ' + (s.lap + 1));
  for (const s of b.fuelSamples.slice(1)) near(s.used, 1.6, 0.1, 'half trigger, lap ' + (s.lap + 1));
  assert.equal(a.thrFuel.n > 0, true, 'the factors the trigger gave the laps, for the results');
  // the gauge: between two crossings the tank falls
  const n = a.laps.length;
  while (a.laps.length === n) x.run(10);
  const full = a.fuel;
  x.run(3000);
  assert.ok(x.R.fuelOf(0, x.t) < full - 0.3, `mid-lap ${x.R.fuelOf(0, x.t)} below ${full}`);
  assert.equal(a.fuel, full, 'the tank itself takes the lap at the line');
  // a lap with a deslot of 3 s uses less: no current reaches a car off the slot
  x.sim.deslot(1);
  x.run(3000);
  x.sim.deslot(1, false);
  const dk = IL.deslotsSince(a).pop().lap;
  while (a.laps.length <= dk) x.run(10);
  const used = full - a.fuel;
  assert.ok(used < 2.2, `the lap with the deslot used ${used}`);
  x.b.off();
});

// ---- FF2 the Control Unit's tank on Carrera ----
test('FF2: on Carrera the fuel of the Control Unit is the default; FF4 its fuel weight (one J0 step at 10 or more) is on by default', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'carreraui.ts'), 'utf8');
  assert.match(ui, /const options = \(\) => \(\{ fuelSource: 'cu' as/, 'the default fuel source');
  const x = cuRig({ fuelSource: 'cu', simMode: 5 });
  x.run(1000);
  assert.deepEqual(
    x.words(),
    [
      [1, 13],
      [2, 13]
    ],
    'a full tank (14): one level less'
  );
  x.b.off();
});

// ---- FF3 the held refuelling ----
test('FF3 on the virtual oXigen dongle: the stop starts at standstill, the car is held until full; the round button ends it early', () => {
  const x = oxRig({ cfg: { fuel: FUEL(), grip: { refuelHold: true } }, setup: { carControl: 'off' } });
  x.start();
  x.run(60000);
  const a = x.R.cars[0];
  const before = a.fuel;
  assert.ok(before < 115, 'some fuel used: ' + before);
  x.sim.pit(1);
  x.run(1500);
  assert.equal(a.pit, null, 'in the pit lane, still rolling: no stop yet (no 2 s block)');
  x.sim.throttle(1, 0);
  x.run(1500);
  assert.ok(a.pit, 'standing still for a second: the stop starts');
  assert.ok(a.holds && a.holds.refuel, 'held for the refuelling (the shared hold API)');
  assert.equal(x.last(1, 'maxSpeed'), 0, 'held at 0 % (also with car control off)');
  assert.ok(x.R.events.some((e: Rec) => e.type === 'refuelhold' && e.car === 0));
  const need = (120 - a.pit.fuel0) / 10;
  x.run(need * 1000 + 600);
  assert.equal(a.holds, undefined, 'full: released');
  assert.equal(x.last(1, 'maxSpeed'), 255);
  near(x.R.fuelOf(0, x.t), 120, 1e-6, 'a full tank');
  assert.ok(x.R.events.some((e: Rec) => e.type === 'refuelfull' && e.car === 0 && !e.ended));
  x.sim.car(1).power = undefined;
  x.sim.pit(1, false);
  x.run(8000);
  // again, ended early with the round button
  x.run(60000);
  x.sim.pit(1);
  x.run(1000);
  x.sim.throttle(1, 0);
  x.run(1500);
  assert.ok(a.holds && a.holds.refuel);
  const at = a.fuel;
  x.sim.press(1, 'round', 200);
  x.run(500);
  assert.equal(a.holds, undefined, 'the round button: released at once');
  assert.ok(x.R.events.some((e: Rec) => e.type === 'refuelend' && e.by === 'button'));
  assert.ok(x.logs.some((l: Rec) => l.kind === 'oxigen-refuelend'));
  x.sim.car(1).power = undefined;
  x.sim.pit(1, false);
  x.run(1500);
  assert.ok(a.fuel < 119 && a.fuel > at, `it left with what was in: ${a.fuel}`);
  x.b.off();
});

test('FF3: with a Service Stop the Service Stop holds; without the fuel system nothing is held', () => {
  const r = RE.createRace({ type: 'race', laps: 30, grip: { refuelHold: true }, entries: [{ lane: 0 }] });
  r.start(0);
  r.cross(0, 1000);
  r.block(0, 5000);
  r.tick(8000);
  assert.ok(r.cars[0].pit, 'the 2 s block, as before');
  assert.equal(r.cars[0].holds, undefined);
  assert.equal(r.refuelEnd(0, 9000), false);
  assert.deepEqual(CC.limitOf({ holds: { refuel: { at: 0 } } }, CC.options({})), {
    pct: 0,
    why: [{ src: 'pithold', pct: 0, name: 'Refuelling' }]
  });
  assert.equal(CC.chipText({ src: 'pithold', pct: 0, name: 'Refuelling' }), 'Held · Refuelling');
});

// ---- FF4 fuel weight by default ----
test('FF4: a full tank costs 4 % top speed by default, fading as it empties', () => {
  const o = CC.options({ carControl: 'on' });
  assert.equal(o.fuelWeight, 4);
  assert.equal(CC.limitOf({ fuel: 120 }, o, null, { tank: 120 }).pct, 96);
  assert.equal(CC.limitOf({ fuel: 60 }, o, null, { tank: 120 }).pct, 98);
  assert.equal(CC.limitOf({ fuel: 0 }, o, null, { tank: 120 }).pct, 100);
  assert.equal(CC.options({ carControl: 'on', ccFuelWeight: 0 }).fuelWeight, 0, '0 = off, kept');
});

// ---- FF5 failures that act ----
test('FF5: each failure acts its own way: Lift and Coast 85 %, a puncture 95 → 80 %, brakes 40 %, an engine 70 % then limps in at 15 %', () => {
  const C = Fl.clean({ on: 'on', list: Fl.DEFAULT_FAILURES }, Dm.clean(Dm.defaults(), 0).levels);
  assert.deepEqual(
    C.list.map((f: Rec) => [f.does, f.pct]),
    [
      ['cap', 85],
      ['fade', 95],
      ['brake', 40],
      ['limp', 70]
    ]
  );
  assert.equal(Fl.doesOf({ name: 'Slow puncture' }), 'fade', 'a failure saved before: from its name');
  assert.equal(Fl.doesOf({ name: 'Wobbly bits' }), 'flat', "else the setup's one top speed");
  const car = (k: number, laps: number, more: Rec = {}) => ({
    laps: Array(laps).fill(5000),
    fail: { ...C.list[k], k, lap: 10 },
    blockAt: null,
    ...more
  });
  const act = (c: Rec) => FA.act(c, { flat: 60, brakeFlat: 50, pitSide: 'down' });
  assert.equal(act(car(0, 10)).pct, 85);
  assert.equal(act(car(0, 14)).pct, 85, 'until the stop');
  assert.deepEqual(
    [10, 11, 12, 13, 14, 15].map(n => act(car(1, n)).pct),
    [95, 90, 85, 80, 80, 80],
    'the puncture fades'
  );
  assert.deepEqual([act(car(2, 10)).pct, act(car(2, 10)).brake], [100, 40], 'the brakes, the speed stays');
  assert.deepEqual(act(car(3, 10)), { pct: 70, brake: 100, min: 0, lane: '', phase: 'limp-first', does: 'limp' });
  assert.deepEqual(act(car(3, 11)), { pct: 15, brake: 100, min: 15, lane: 'down', phase: 'limp', does: 'limp' }, 'it drives itself in');
  assert.equal(act(car(3, 11, { blockAt: 5000 })).pct, 0, 'in the pit lane: held');
  assert.equal(FA.doesText(C.list[1]), '95 % → −5 % a lap, to 80 %');
  assert.equal(FA.doesText(C.list[3]), '70 %, then limps to the pit lane at 15 %');
  assert.equal(FA.doesText(C.list[3], 'stop'), '70 %, then stops where it is');
  // car control: the speed, the brake, the minimum speed with the pit-side lane
  const o = CC.options({ carControl: 'on', oxPitSide: 'up' });
  assert.equal(CC.limitOf(car(1, 12), o).pct, 85);
  assert.equal(CC.brakeOf(car(2, 10), o).pct, 40);
  assert.deepEqual(CC.minOf(car(3, 11), o), { pct: 15, src: 'failure', lane: 'up' });
  assert.equal(CC.settingsOf(car(3, 11), o).lane, 'up');
  assert.equal(CC.limitOf(car(0, 10), CC.options({})).pct, 100, 'car control off: nothing');
});

test('FF5 on the virtual oXigen dongle: an engine failure gives 70 %, then the car limps into the pit lane at 15 % and retires at the stop', () => {
  const dm = Dm.clean({ ...Dm.defaults(), failuresOn: 'on', failChance: 'fixed', failWarn: 'off', failures: Fl.DEFAULT_FAILURES }, 25);
  const x = oxRig({ cfg: { damage: dm, rnd: () => 0.99 }, cars: 1 });
  x.start();
  x.run(8000);
  const a = x.R.cars[0];
  assert.equal(x.R.giveFailure(0, 3, x.t), true);
  assert.equal(a.fail.does, 'limp');
  x.run(300);
  assert.equal(x.last(1, 'maxSpeed'), CC.speedValue(70), '70 % on the lap it struck');
  const n = a.laps.length;
  while (a.laps.length === n) x.run(10);
  x.run(300);
  assert.equal(x.last(1, 'maxSpeed'), CC.speedValue(15), 'then 15 %');
  assert.ok(x.last(1, 'minSpeed') > 0, 'a minimum speed: it drives itself');
  assert.equal(x.R.cars[0].ccLimit.lane, 'down', 'the pit-side lane forced (oxPitSide: down)');
  x.sim.pit(1);
  x.run(500);
  assert.equal(x.last(1, 'maxSpeed'), 0, 'in the pit lane: held');
  x.run(3000);
  assert.equal(a.failOut, 'retire', 'retired at the stop (Critical damage)');
  assert.equal(a.retired, true);
  x.b.off();
});

test('FF5 option B: a system whose retiring cars stop where they are retires the engine failure the lap after it struck', () => {
  const dm = Dm.clean(
    { ...Dm.defaults(), failuresOn: 'on', failChance: 'fixed', failWarn: 'off', failRetire: 'stop', failures: Fl.DEFAULT_FAILURES },
    25
  );
  const r = RE.createRace({ type: 'race', laps: 30, damage: dm, rnd: () => 0.99, entries: [{ lane: 0, driverName: 'A' }] });
  r.start(0);
  r.cross(0, 5000);
  r.giveFailure(0, 3, 6000);
  assert.equal(r.cars[0].fail.retire, 'stop');
  r.cross(0, 10000);
  assert.equal(r.cars[0].failOut, 'retire');
  assert.ok(r.events.some((e: Rec) => e.type === 'failureout' && e.where === 'track'));
});

test('FF5 on Carrera: a failure is one J0 step, an engine failure two', () => {
  const dm = Dm.clean({ ...Dm.defaults(), failuresOn: 'on', failChance: 'fixed', failWarn: 'off', failures: Fl.DEFAULT_FAILURES }, 25);
  const x = cuRig({ cfg: { damage: dm, rnd: () => 0.99 } });
  x.run(1000);
  x.R.giveFailure(0, 1, x.t);
  x.R.giveFailure(1, 3, x.t);
  x.run(1000);
  assert.deepEqual(x.words(), [
    [1, 13],
    [2, 11]
  ]);
  assert.deepEqual(FA.cuSteps(x.R.cars[1]), 2);
  x.b.off();
});

// ---- FF6 the chance grows with abuse ----
test('FF6: an engine × 1.2 per 10 % above 60 % at full throttle, a puncture + 1.5 % per deslot (the preview: 11 %, 9.5 %, 6.5 %, 5 %)', () => {
  const C = Fl.clean({ on: 'on', list: Fl.DEFAULT_FAILURES }, Dm.clean(Dm.defaults(), 0).levels);
  assert.equal(C.chance, 'abuse');
  const [lc, pu, br, en] = C.list;
  assert.deepEqual(
    [4, 3, 1, 0].map(d => FA.chanceOf(pu, C, { full: 50, deslots: d })),
    [11, 9.5, 6.5, 5]
  );
  assert.equal(FA.chanceOf(en, C, { full: 60, deslots: 9 }), 2, 'at 60 % no more');
  assert.equal(FA.chanceOf(en, C, { full: 70, deslots: 0 }), 2.4, '70 %: × 1.2');
  assert.equal(FA.chanceOf(en, C, { full: 80, deslots: 0 }), 2.88);
  assert.equal(FA.chanceOf(en, C, { full: null, deslots: 0 }), 2, 'Carrera: no trigger');
  assert.equal(FA.chanceOf(lc, C, { full: 99, deslots: 9 }), 10, 'Lift and Coast: as it is');
  assert.equal(FA.chanceOf(br, { ...C, chance: 'fixed' }, { full: 99, deslots: 9 }), 4);
  assert.equal(FA.chanceOf(pu, { ...C, chance: 'fixed' }, { full: 0, deslots: 9 }), 5, 'fixed: as it is');
  // over a window of 20 laps a chance of 5 % is 5 % in all
  const per = FA.lapChance(5, 1 / 20);
  near(1 - Math.pow(1 - per, 20), 0.05, 1e-9, 'spread over the laps');
  assert.equal(FA.lapChance(100, 0.1), 1);
  // the window: from 10 % to 90 % of a 30-lap race; never so late that it would strike on the last lap
  const car = { laps: [], ledger: { e: [], x: [] } };
  const roll = (laps: number, r: number) => FA.lapRoll(car, C, { laps, limit: 30, elapsed: 0, timeMs: 0, lapMs: 5000, rnd: () => r });
  assert.equal(roll(1, 0), -1, 'before the window');
  assert.equal(roll(5, 0), 0, 'in it: the first one the dice give');
  assert.equal(roll(28, 0), -1, 'never on the last lap');
  assert.equal(roll(10, 0.999), -1, 'the dice say no');
  assert.equal(
    FA.lapRoll(car, { ...C, chance: 'fixed' }, { laps: 5, limit: 30, elapsed: 0, timeMs: 0, lapMs: 5000, rnd: () => 0 }),
    -1,
    'fixed: the start roll'
  );
  assert.equal(
    FA.lapRoll(car, C, { laps: 5, limit: 30, elapsed: 0, timeMs: 0, lapMs: 5000, count: 1, rnd: () => 0 }),
    -1,
    'the most for a car'
  );
  assert.equal(FA.lapRoll(car, C, { laps: 5, limit: 30, elapsed: 0, timeMs: 0, lapMs: 5000, had: [0], rnd: () => 0 }), 1, 'not one it had');
  assert.equal(
    FA.lapRoll(car, C, { laps: 0, limit: 0, elapsed: 120000, timeMs: 600000, lapMs: 5000, rnd: () => 0 }),
    0,
    'a timed race: by time'
  );
  assert.equal(
    FA.lapRoll(car, C, { laps: 0, limit: 0, elapsed: 30000, timeMs: 600000, lapMs: 5000, rnd: () => 0 }),
    -1,
    '...before its window'
  );
  // Race Control: the chance of each car now
  const abused = {
    laps: [1, 2],
    ledger: {
      e: [0, 1, 2, 3].map(n => ({ k: 'deslot', at: n, lap: n, src: 'device' })),
      x: [],
      tr: [
        [90, 80],
        [90, 76]
      ]
    }
  };
  assert.equal(FA.riskText(abused, C), 'Slow Puncture 11 % · Engine Failure 2.78 %');
});

test('FF6, FF7 in the engine: re-rolled each lap; one lap before it strikes the car is warned (−3 %, "sounds rough"), then it strikes', () => {
  const dm = Dm.clean(
    { ...Dm.defaults(), failuresOn: 'on', failures: [{ name: 'Slow Puncture', level: 'Heavy damage', chance: 100, seconds: 5 }] },
    25
  );
  assert.equal(dm.failures.chance, 'abuse');
  const r = RE.createRace({ type: 'race', laps: 30, damage: dm, rnd: () => 0, entries: [{ lane: 0, driverName: 'A' }] });
  r.start(0);
  assert.deepEqual(r.cars[0].flPlan, [], 'nothing rolled at the start');
  let t = 0;
  const lap = () => r.cross(0, (t += 5000));
  for (let k = 0; k < 2; k++) lap(); // (the window of 10–90 % of 30 laps opens after lap 2)
  const c = r.cars[0];
  assert.ok(c.failWarn, 'warned: ' + JSON.stringify(c.failWarn));
  assert.equal(c.fail, null, 'not yet');
  const warn = r.events.find((e: Rec) => e.type === 'failurewarn');
  assert.equal(warn.name, 'Slow Puncture');
  assert.equal(CC.limitOf(c, CC.options({ carControl: 'on' })).pct, 97, 'the warning lap costs 3 %');
  assert.equal(CC.chipText(CC.limitOf(c, CC.options({ carControl: 'on' })).why[0]), 'Sounds rough 97 %');
  lap();
  assert.equal(c.fail.name, 'Slow Puncture', 'the lap after: it strikes');
  assert.equal(c.failWarn, null);
  assert.equal(c.fail.lap, warn.lap + 1);
  // without the warning it strikes at once; a fixed chance warns before the planned lap
  const noWarn = RE.createRace({
    type: 'race',
    laps: 30,
    damage: Dm.clean({ ...Dm.defaults(), failuresOn: 'on', failWarn: 'off', failures: [{ name: 'X', chance: 100 }] }, 25),
    rnd: () => 0,
    entries: [{ lane: 0 }]
  });
  noWarn.start(0);
  for (let k = 1; k <= 3; k++) noWarn.cross(0, k * 5000);
  assert.ok(noWarn.cars[0].fail, 'struck without a warning');
  assert.equal(noWarn.events.filter((e: Rec) => e.type === 'failurewarn').length, 0);
  const fixed = RE.createRace({
    type: 'race',
    laps: 30,
    damage: Dm.clean(
      { ...Dm.defaults(), failuresOn: 'on', failChance: 'fixed', failFrom: 0, failTo: 100, failures: [{ name: 'X', chance: 100 }] },
      25
    ),
    rnd: () => 0.2,
    entries: [{ lane: 0 }]
  });
  fixed.start(0);
  const at = fixed.cars[0].flPlan[0].at;
  for (let k = 1; k < at; k++) fixed.cross(0, k * 5000);
  assert.ok(fixed.cars[0].failWarn, 'warned one lap before the planned lap ' + at);
  fixed.cross(0, at * 5000);
  assert.ok(fixed.cars[0].fail);
  // the commentary: "Car 3 sounds rough"
  const A = require('../renderer/announcer.js');
  assert.ok(
    A.CALLS.some((x: Rec) => x.id === 'failurewarn'),
    'an audio call'
  );
});

// ---- the setup summary ----
test('the setup summary: the fuel on oXigen and the failures earned by abuse', () => {
  const recs: Rec = { damagesystems: [{ id: 'd', ...Dm.defaults(), failuresOn: 'on' }] };
  const find = (table: string, id: unknown) => (recs[table] || []).find((x: Rec) => x.id === id) || null;
  const lines = IL.costs.lines({ setup: { fuelRules: 'f', damageSystem: 'd' }, find });
  const pick = (sys: string) => lines.filter((l: Rec) => l.system === sys);
  assert.deepEqual(pick('Fuel'), [
    { system: 'Fuel', incident: 'Time off the slot (oXigen)', cost: 'no fuel: the tank follows the trigger' },
    { system: 'Fuel', incident: 'A refuelling stop (oXigen)', cost: 'held until the tank is full; the round button ends it' }
  ]);
  assert.deepEqual(pick('Car failures'), [
    { system: 'Car failures', incident: 'A deslot', cost: '+1.5 % chance of a puncture' },
    { system: 'Car failures', incident: 'Full throttle over 60 % of the race (oXigen)', cost: 'engine failure chance × 1.2 per 10 %' }
  ]);
  assert.equal(
    IL.costs.lines({ setup: { fuelRules: 'f', fuelThrottle: 'off', refuelHold: 'off' }, find }).filter((l: Rec) => l.system === 'Fuel')
      .length,
    0
  );
});

// ---- the forms ----
test('the forms: the setup fields of the rework, with their defaults (fuel from the trigger, the held refuelling, fuel weight 4 %, the failures)', () => {
  require('../tools/ts-sources.cts');
  const schema = require('../schema.js');
  const f = (e: string, k: string) => schema[e].fields.find((x: Rec) => x.key === k);
  assert.equal(f('racesetups', 'fuelThrottle').default, 'on');
  assert.deepEqual(
    f('racesetups', 'fuelCount').options.map((o: string[]) => o[0]),
    ['drive', 'lap']
  );
  assert.equal(f('racesetups', 'refuelHold').default, 'on');
  assert.equal(f('racesetups', 'ccFuelWeight').default, 4);
  assert.equal(f('racesetups', 'cuSlowWeight').default, 'on');
  assert.deepEqual(
    ['cuSlowRain', 'cuSlowTyres', 'cuSlowFail'].map(k => f('racesetups', k).default),
    ['on', 'on', 'on']
  );
  assert.equal(f('damagesystems', 'failChance').default, 'abuse');
  assert.equal(f('damagesystems', 'failRetire').default, 'limp');
  assert.equal(f('damagesystems', 'failWarn').default, 'on');
  assert.equal(f('weathersystems', 'wetOnDrySpeed').default, 78);
  assert.equal(f('weathersystems', 'wetOnDryBrake').default, 55);
  assert.equal(f('tyrewearsystems', 'wearFrom').default, 'car');
  assert.equal(f('tyrewearsystems', 'wornBrake').default, 'curve');
  // an old saved setup without the new fields loads with the rework's defaults
  assert.deepEqual(FD.raceConfig({ name: 'Old', fuelRules: 'f' }, 'oxigen'), { fuelDrive: true, refuelHold: true });
  assert.equal(
    Dm.clean({ name: 'Old', failuresOn: 'on', failures: [{ name: 'Slow Puncture', chance: 5 }] }, 0).failures.list[0].does,
    'fade'
  );
});

// ---- the review of the combined race systems: each finding reproduced, then fixed ----
test("review WT1: a lap burns the trigger against the car's usual lap: standing still costs fuel, the gauge and the line agree", () => {
  const fuel = RE.fuelConfig({}, { tank: 120, perLap: 2, rate: 10, empty: 'warn' }, null);
  const r = RE.createRace({
    type: 'race',
    laps: 50,
    minLap: 500,
    device: 'oxigen',
    fuel,
    fuelThrottle: true,
    grip: { fuelDrive: true },
    entries: [{ lane: 0 }]
  });
  r.start(0);
  const c = r.cars[0];
  let t = 0;
  const drive = (ms: number, thr: number) => {
    c.thr = thr;
    for (const e = t + ms; t < e;) {
      t += 100;
      r.tick(t);
    }
  };
  drive(5000, 100);
  r.cross(0, t);
  drive(5000, 100);
  r.cross(0, t);
  near(c.fuel, 115.2, 1e-6, 'two flat laps of 5 s: 2.4 each');
  // a lap of 35 s: 5 s flat out, 30 s standing still at no trigger (idle, 40 %)
  drive(4000, 100);
  drive(30000, 0);
  drive(1000, 100);
  const gauge = r.fuelOf(0, t);
  r.cross(0, t);
  near(115.2 - c.fuel, (2 * (1.2 * 5 + 0.4 * 30)) / 5, 1e-6, 'the lap costs its flat-out time and its idle time against the usual 5 s lap');
  assert.ok(115.2 - c.fuel > 2.4, 'standing still is not cheaper than driving');
  near(gauge, c.fuel, 1e-6, 'the gauge just before the line is what the line takes');
  assert.equal(
    FD.refLap({ laps: [5000, 9000, 5200, 4800], bad: [false, true, false, false], pitLaps: [] }),
    5000,
    'the median of the clean laps'
  );
  assert.equal(FD.refLap({ laps: [9000], bad: [true], pitLaps: [] }), 9000, 'none clean: the last lap');
});

test('review WT6: a warned failure strikes after the laps that count, and only once (a refused swap in between)', () => {
  const dm = Dm.clean({ ...Dm.defaults(), failuresOn: 'on', failChance: 'fixed', failWarn: 'on', failures: Fl.DEFAULT_FAILURES }, 25);
  const r = RE.createRace({ type: 'race', laps: 30, damage: dm, rnd: () => 0.99, entries: [{ lane: 0, driverName: 'A' }] });
  r.start(0);
  const c = r.cars[0];
  c.flPlan = [{ k: 1, at: 5 }];
  for (let k = 1; k <= 4; k++) r.cross(0, k * 5000);
  assert.ok(c.failWarn, 'warned the lap before');
  c.swapLost = 1; // (the next lap is one of a refused swap: driven, but it does not count)
  r.cross(0, 25000);
  assert.equal(c.fail, null, 'a lap that does not count: not yet');
  r.cross(0, 30000);
  assert.equal(c.fail && c.fail.k, 1, 'it strikes');
  assert.deepEqual(c.flPlan, [], 'its entry of the plan is used up');
  assert.equal(r.events.filter((e: Rec) => e.type === 'failure').length, 1);
});

test('review WT7: a new Time Token stint starts without the warning, the failures, the worn brake, the trigger and the share of a point', () => {
  const r = RE.createRace({ type: 'race', laps: 30, entries: [{ lane: 0, driverName: 'A' }] });
  r.start(0);
  const c = r.cars[0];
  Object.assign(c, { failWarn: { k: 1, lap: 3 }, flHad: [1], twBrake: 60, twOut: true, fd: { at: 1, s: 2, ms: 3 }, wxRest: 0.5 });
  r.restartCar(0, 9000);
  for (const k of ['failWarn', 'flHad', 'twBrake', 'twOut', 'fd', 'wxRest'])
    assert.ok(c[k] === undefined || c[k] === null, k + ': ' + JSON.stringify(c[k]));
});
