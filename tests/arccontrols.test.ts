'use strict';
// Scalextric Pro (ARC Pro) uses what its powerbase offers (docs/previews/race-review-controls.html 1 to 6), in a whole race on the virtual
// powerbase (support/arcrig.ts): car control by hand and its folder, Balance of Power and the weather through the power, the jump start rule, the
// controllers' buttons, the trigger (fuel, a held refuelling, Push & Save, a slow-down) and the speed trap; each also switched off, and oXigen and
// Carrera as they were. The throttle curves and the pace car: arcpace.test.ts.
const test = require('node:test');
const assert = require('node:assert/strict');
const { race, PEN } = require('./support/arcrig.js');
type Rec = Record<string, any>; // any: the modules, the engine and its cars, read by name
const g = globalThis as Rec;
const P = require('../renderer/arcprotocol.js'),
  F = require('../renderer/devicefacts.js'),
  FD = require('../renderer/fueldrive.js'),
  PR = require('../renderer/penaltyrules.js'),
  PS = require('../renderer/pushsave.js'),
  CC = require('../renderer/carcontrol.js'),
  UI = require('../renderer/carcontrolui.js'),
  Bop = require('../renderer/bop.js'),
  St = require('../renderer/stats.js'),
  schema = require('../schema.js');

// ---- 1: car control ----
test('one car by hand: its maximum becomes its power, the lowest source wins, back to the driver; nothing but the power can be set', async () => {
  const r = await race();
  await r.go();
  assert.equal(r.b.carControl.setManual(0, { max: 80 }), true);
  await r.run(500);
  assert.deepEqual([r.power(1), r.power(2)], [50, 63]);
  assert.equal(r.b.carControl.setManual(0, { min: 20 }), false, 'no minimum speed');
  assert.equal(r.b.carControl.setManual(0, { brake: 20 }), false, 'no brake');
  assert.equal(r.eng.cars[0].ccManual.max, 80, 'the maximum stays');
  const l = r.eng.cars[0].ccLimit;
  assert.deepEqual([l.brake, l.min, l.pit], [100, 0, 100]);
  assert.equal(r.b.carControl.setBrakeAll, undefined);
  assert.equal(r.b.carControl.slotsOf(0).id, 1);
  assert.equal(r.b.carControl.setManual(0, null), true);
  await r.run(500);
  assert.equal(r.power(1), 63);
});

test('the Car control folder: the reasons, "power N of 63", every car under yellow, one line for the rest; oXigen as it was', () => {
  const setup = { carControl: 'on' },
    cars = [
      { lane: 0, driverName: 'Kim', laps: [], ccManual: { max: 80 } },
      { lane: 1, driverName: 'Ravi', laps: [], outOfFuel: true }
    ],
    dc = { setManual: () => true, yellow: () => 45, slotsOf: () => ({ used: 0, codes: [], id: 1 }) },
    was = g.Hardware.timingChosen;
  g.Devices = { get: (id: string) => ({ facts: () => F.LIST[id]({}) }) };
  g.Hardware.timingChosen = () => 'arcpro';
  const h = UI.html({ cars }, { setup, dc }, 0);
  assert.match(h, /Scalextric Pro powerbase · Car control on/);
  assert.match(h, /power 50 of 63/);
  assert.match(h, /power 19 of 63/);
  assert.match(h, /Empty tank 30 %/);
  assert.match(h, /Every car under yellow<small>the Safety Car's pace while it is out<\/small>[\s\S]*45 %/);
  assert.match(
    h,
    /The powerbase sets a car's power, nothing else\.<\/b> Braking, lane changes and the speed in the pit lane stay with the driver\./
  );
  assert.match(h, /car ID 1/);
  assert.doesNotMatch(h, /Minimum speed|Pit-lane speed|Force|Dongle|command \d|data-cc-set="brake"|data-cc-set="all"/);
  g.Hardware.timingChosen = () => 'oxigen';
  const x = UI.html({ cars }, { setup, dc: { ...dc, brakeAll: () => 90 } }, 0);
  assert.match(x, /oXigen dongle · Car control on/);
  assert.match(x, /Brakes of every car/);
  assert.match(x, /Minimum speed[\s\S]*Brake[\s\S]*Pit-lane speed[\s\S]*Lane changes/);
  assert.doesNotMatch(x, /of 63|Every car under yellow/);
  g.Hardware.timingChosen = was;
});

test('a lap driven slowed is not asked about as a missed lap: a yellow flag, one car held down; a crossing missed under yellow still is', async () => {
  const r = await race();
  await r.go();
  await r.run(20000);
  const laps = () => r.eng.cars[0].laps.length,
    long = () => r.eng.cars[0].laps.some((ms: number) => ms > 6000 * 1.8);
  r.yellow();
  await r.run(30000);
  assert(long(), 'laps at half the power: ' + r.eng.cars[0].laps.join());
  assert.deepEqual(r.b.missed(), []);
  assert(r.kinds('arc-slowed-lap').length > 0);
  r.sim.skipReports(1, 13);
  const n = laps();
  await r.run(45000);
  assert(laps() > n);
  assert.equal(r.b.missed().filter((m: Rec) => m.i === 0).length, 1, 'the crossing that was missed: ' + r.eng.cars[0].laps.join());
  const one = await race();
  await one.go();
  await one.run(20000);
  one.b.carControl.setManual(0, { max: 40 });
  await one.run(40000);
  assert(one.eng.cars[0].laps.some((ms: number) => ms > 6000 * 1.8));
  assert.deepEqual(one.b.missed(), []);
});

// ---- 2: Balance of Power, the weather and the tyres ----
test('Balance of Power acts through the power once, not through the fuel as well, without fuel too; with car control off nowhere', async () => {
  const set = { carControl: 'on' },
    fx = (d: string, s: Rec = set) => CC.speedFx(s, d);
  g.Devices = null;
  assert.deepEqual(
    [fx('arcpro'), fx('oxigen'), fx('carrera'), fx('arcpro', { ...set, ccBop: 'off' }), fx('arcpro', {})],
    [true, true, false, false, false]
  );
  const via = (source: Rec, s: Rec = set) => Bop.deviceVia(Bop.engineConfig(source), source, fx('arcpro', s)).via;
  assert.equal(via({}), 'speed', 'never chosen: the top speed');
  assert.equal(via({ bopVia: 'both' }), 'both', 'chosen: as chosen');
  assert.equal(via({}, {}), 'both', 'car control off: as before');
  const r = await race({ setup: { ...set, ccFuelWeight: 0 }, cfg: { bop: { ...Bop.engineConfig({}), via: 'speed' } } });
  await r.go();
  r.eng.cars[0].bop = -8;
  await r.run(500);
  assert.equal(r.power(1), P.powerOf(86), 'the field at 94 %, 8 % less for car 1');
  assert.equal(r.power(2), P.powerOf(94));
});

test('the weather slows the car through its power; its wet brake is not said: the powerbase has none', async () => {
  const r = await race({ setup: { carControl: 'on' } });
  await r.go();
  Object.assign(r.eng.cars[0], { wxs: -20, wxBrake: 60 });
  await r.run(500);
  assert.equal(r.power(1), P.powerOf(80));
  assert.equal(r.eng.cars[0].ccLimit.brake, 100);
  assert.equal(r.power(2), 63);
});

// ---- 3: the jump start ----
const eager = [
  { lapMs: 6000, eager: true, throttle: 40 },
  { lapMs: 6400, lane: 2, eager: true, throttle: 6 }
];
test('a jump start: a trigger over the threshold in the lights adds the time by default, once; a finger resting on it nothing', async () => {
  const r = await race({ cars: eager });
  await r.lights();
  assert.equal(r.eng.cars[0].extraMs || 0, 0, 'given when the race starts');
  await r.green();
  assert.equal(r.eng.cars[0].extraMs, 5000);
  assert.equal(r.eng.cars[1].extraMs || 0, 0, '6 of 63 is under 15 %');
  assert.equal(r.kinds('arc-jump-start').length, 1);
  assert(
    r.notices.includes('Jump start · Anna (car ID 1) pressed the trigger in the lights: 5 s added to the race time.'),
    r.notices.join('|')
  );
  const low = await race({ cars: eager, setup: { oxJumpPct: 5 } });
  await low.go();
  assert.equal(low.eng.cars[1].extraMs, 5000, 'a lower threshold');
});

test('the restart lights after a red flag are checked too', async () => {
  const r = await race();
  await r.go();
  await r.run(8000);
  assert.equal(r.eng.cars[0].extraMs || 0, 0);
  r.red();
  await r.clock.advance(1000);
  r.sim.cars[0].eager = true;
  await r.lights();
  assert.equal(r.sim.anyCarMoving(), false, 'no power in the restart lights');
  await r.green();
  assert.equal(r.eng.cars[0].extraMs, 5000);
  assert.equal(r.eng.cars[1].extraMs || 0, 0);
});

test('the jump start rule: a drive-through only with pit stops; "Nothing" only says it; a practice has no rule', async () => {
  const drive = { setup: { oxJumpRule: 'drive' }, cars: eager };
  const off = await race({ ...drive, pit: 'none' });
  await off.go();
  assert.equal(off.eng.cars[0].extraMs, 5000, 'no pit stops: time added instead');
  const on = await race(drive);
  await on.go();
  assert.equal(on.eng.cars[0].extraMs || 0, 0);
  assert.equal(on.eng.cars[0].pending[0].kind, 'drivethrough');
  const none = await race({ cars: eager, setup: { oxJumpRule: 'none' } });
  await none.go();
  assert.equal(none.eng.cars[0].extraMs || 0, 0);
  assert.match(none.notices.join(' '), /car ID 1 pulled the trigger before green/);
  const practice = await race({ cars: eager, cfg: { type: 'practice', laps: 0 } });
  await practice.go();
  assert.match(practice.notices.join(' '), /pulled the trigger before green/);
  assert.doesNotMatch(practice.notices.join(' '), /added to the race time/);
  // oXigen keeps its drive-through, Carrera its own rule
  g.Devices = null;
  const rule = (device: string) => PR.options({ setup: {}, device }).jump.rule;
  assert.deepEqual(['oxigen', 'carrera', 'arcpro'].map(rule), ['drive', 'none', 'time']);
});

// ---- 4: the buttons ----
test('a double-tap of the lane-change button calls, once a press; a single press never does; "Not at all" switches it off', async () => {
  const r = await race();
  await r.go();
  for (let k = 0; k < 4; k++) {
    r.sim.press(1, 'lane', 400);
    await r.run(900);
  }
  assert.deepEqual(r.calls, [], 'a single press changes lanes and nothing else');
  r.sim.press(2, 'double', 1000); // (held over three reports: one call)
  await r.run(2000);
  assert.deepEqual(r.calls, [1]);
  assert.equal(r.eng.events.find((e: Rec) => e.type === 'arc-trackcall').car, 1, 'the race log names the car that called');
  r.sim.press(2, 'double', 400);
  await r.run(1000);
  assert.deepEqual(r.calls, [1, 1], 'a second double-tap');
  const off = await race({ setup: { arcCallWith: 'none' } });
  await off.go();
  off.sim.press(1, 'double', 400);
  await off.run(1000);
  assert.deepEqual(off.calls, []);
});

const FUEL = { on: true, tank: 20, perLap: 2, rate: 2, empty: 'warn', pitHold: 2000 };
test('a held refuelling: the car stands at power 0 until the tank is full; the driver ends it with the trigger', async () => {
  for (const early of [false, true]) {
    const r = await race({ cfg: { fuel: { ...FUEL } } });
    await r.go();
    r.eng.cars[0].fuel = 6;
    r.sim.pitStop(1, early ? 4000 : 15000);
    assert.equal(await r.run(15000, () => !!r.eng.cars[0].holds?.refuel), true, 'held');
    await r.run(300);
    assert.equal(r.power(1), 0, 'the powerbase holds it');
    if (early) {
      assert.equal(await r.run(4000, () => !r.eng.cars[0].holds?.refuel), true, 'the trigger pulled: ended');
      await r.run(700);
      assert.equal(r.power(1), 63);
      await r.run(4000);
      const f = r.eng.cars[0].fuel;
      assert(f < 18 && f > 5, 'it leaves with what is in: ' + f);
      assert.equal(r.kinds('oxigen-push').length, 0);
    } else {
      assert.equal(await r.run(14000, () => !r.eng.cars[0].holds?.refuel), true, 'released');
      const e = r.eng.events.filter((x: Rec) => x.type === 'refuelfull').at(-1);
      assert.equal(Math.round(e.fuel), 20, 'the tank is full');
      assert.equal(r.link.laps.inPit(1), true, 'the brake is still held');
      await r.run(9000);
      assert.equal(r.link.laps.inPit(1), false);
      assert.equal(r.power(1), 63);
    }
  }
  const off = await race({ setup: { refuelHold: 'off' }, cfg: { fuel: { ...FUEL } } });
  await off.go();
  off.sim.pitStop(1, 6000);
  await off.run(14000);
  assert(
    off.eng.events.some((x: Rec) => x.type === 'pitstart'),
    'a stop'
  );
  assert(!off.eng.events.some((x: Rec) => x.type === 'refuelhold'), 'switched off: nothing holds it');
  assert.equal(F.use({ ...F.DEFAULTS, ...F.LIST.arcpro({ options: { pit: 'none' } }) }, 'refuelHold'), false);
});

test('push-to-pass by a double-tap: a push frees a car for its seconds, so many a race, never in a pit stop or under yellow, and no call', async () => {
  const r = await race({ setup: { oxP2p: 'button', oxP2pField: 90, oxP2pPush: 3, oxP2pCount: 2 } });
  await r.go();
  await r.run(500);
  assert.deepEqual([r.power(1), r.power(2)], [P.powerOf(90), P.powerOf(90)]);
  assert.equal(r.eng.cars[0].dev.pushes, 2);
  r.sim.press(1, 'double', 400);
  await r.run(800);
  assert.deepEqual([r.power(1), r.power(2)], [63, P.powerOf(90)]);
  assert(r.eng.cars[0].dev.push > 0);
  await r.run(3500);
  assert.equal(r.power(1), P.powerOf(90), 'over');
  assert.equal(r.eng.cars[0].dev.push, undefined);
  for (let k = 0; k < 3; k++) {
    r.sim.press(1, 'double', 400);
    await r.run(4500);
  }
  assert.equal(r.kinds('oxigen-push').length, 2, 'two a race');
  r.sim.pitStop(2, 6000);
  assert.equal(await r.run(15000, () => r.link.laps.inPit(2)), true);
  r.sim.press(2, 'double', 400);
  await r.run(800);
  assert.equal(r.kinds('oxigen-push').length, 2, 'none in a pit stop');
  await r.run(5000);
  r.yellow();
  r.sim.press(2, 'double', 400);
  await r.run(800);
  assert.equal(r.kinds('oxigen-push').length, 2, 'none under yellow');
  assert.deepEqual(r.calls, [], 'a push is no Track Call');
  // off (the default): the brake button brakes
  const off = await race();
  await off.go();
  off.sim.press(1, 'brake', 400);
  await off.run(800);
  assert.equal(off.kinds('oxigen-push').length, 0);
  assert.equal(off.power(1), 63);
});

test('the yellow flag slows the cars to the pace speed of the setup, 50 % by itself, down to 5 %', async () => {
  for (const [setup, pct] of [
    [{}, 50],
    [{ oxYellowPace: 5 }, 5]
  ] as const) {
    const r = await race({ setup });
    await r.go();
    r.yellow();
    await r.run(800);
    assert.equal(r.power(1), P.powerOf(pct));
    assert.equal(F.of('arcpro', setup).yellowPace, pct);
  }
});

test('push-to-pass within a second at the line: the car behind gets it, also when the car ahead is reported after it', async () => {
  // (car 1 half a second ahead of car 2 over the line, and the other way round: the round-robin reports car 1 first)
  for (const [ahead, behind] of [
    [0, 1],
    [1, 0]
  ]) {
    const at = [0.42, 0.42];
    at[ahead!] = 0.5;
    const r = await race({
      setup: { oxP2p: 'gap', oxP2pField: 90, oxP2pPush: 1 },
      cars: [
        { lapMs: 6000, position: at[0] },
        { lapMs: 6000, position: at[1], lane: 2 }
      ]
    });
    await r.go();
    await r.run(20000);
    const got = r.kinds('oxigen-push').map((l: unknown[]) => l[1]);
    assert.equal(got[0], behind, 'the car behind: ' + got);
    assert(got.length >= 1);
  }
});

// ---- 5: the trigger ----
test('the mean trigger of a lap goes with the lap, by when the car crossed, not when it was reported', async () => {
  const seen: Rec[] = [];
  const r = await race();
  const cross = r.eng.cross;
  r.eng.cross = (i: number, t: number, m: Rec) => {
    if (i === 0 && m) seen.push(m);
    return cross(i, t, m);
  };
  await r.go();
  await r.run(16000);
  r.sim.setThrottle(1, 42);
  await r.run(30000);
  assert(seen.length >= 4);
  assert(Math.abs(seen[0]!.throttle - 1) < 0.01, 'full trigger: ' + seen[0]!.throttle);
  assert(Math.abs(seen.at(-1)!.throttle - 42 / 63) < 0.01, 'two thirds: ' + seen.at(-1)!.throttle);
});

test('fuel by trigger: full trigger burns 120 % of a lap, 75 % its 100 %; "Once a lap" from the mean; off: the fixed use', async () => {
  const used = async (level: number, setup: Rec = {}) => {
    const r = await race({ setup, cars: [{ lapMs: 6000, throttle: level }], names: ['Anna'], cfg: { fuel: { ...FUEL, tank: 100 } } });
    await r.go();
    await r.run(20000);
    const c = r.eng.cars[0],
      n = c.laps.length,
      at = c.fuel;
    await r.run(40000);
    return (at - c.fuel) / (c.laps.length - n) / FUEL.perLap;
  };
  const near = (a: number, b: number) => assert(Math.abs(a - b) < 0.03, `${a} is not about ${b}`);
  near(await used(63), 1.2);
  near(await used(47), 1);
  near(await used(63, { fuelCount: 'lap' }), 1.2);
  near(await used(63, { fuelThrottle: 'off' }), 1);
});

test('a crossing reported late: what the car burnt after the line belongs to the next lap (fueldrive.ts cut)', () => {
  const c: Rec = { thr: 100 };
  FD.reset(c, 0);
  for (let t = 100; t <= 7500; t += 100) FD.step(c, t, false, true);
  const next = FD.cut(c, 6000);
  assert.deepEqual([c.fd.ms, next.ms, next.at], [6000, 1500, 7500]);
  assert.deepEqual([Math.round(c.fd.s), Math.round(next.s)], [7200, 1800]);
  c.fd = next;
  FD.step(c, 7000, false, true); // (the race's clock taken back to another car's late crossing)
  assert.equal(c.fd.at, 7500, 'nothing counted twice');
  assert.equal(FD.cut(c, 7600), null);
  g.Devices = null;
  assert.equal(FD.raceConfig({}, 'oxigen').fuelLate, undefined, 'oXigen reports at once: as before');
});

test('Push & Save reads the effort from the trigger on Scalextric Pro, from the lap time on Carrera', async () => {
  const cfg = PS.fromConfig({ on: true, name: 'PS', effort: 'trigger' });
  g.Devices = null;
  assert.match(PS.effortText(cfg, 'arcpro'), /effort from the trigger/);
  assert.match(PS.effortText(cfg, 'carrera'), /effort from the lap time/);
  const r = await race({ cfg: { pushsave: cfg } });
  await r.go();
  await r.run(30000);
  const t = r.eng.cars[0].psTrig || [];
  assert(t.length >= 2 && t.every((v: number) => Math.abs(v - 100) < 1), JSON.stringify(t));
});

test('a slow-down penalty takes the power down for its laps, with car control off too; Carrera keeps its drive-through', async () => {
  const r = await race();
  await r.go();
  await r.run(10000);
  assert.equal(r.eng.assign(0, 0, r.clock.now()), true);
  await r.run(500);
  assert.equal(r.power(1), P.powerOf(60));
  assert.equal(r.power(2), 63);
  assert.equal(r.eng.cars[0].ruleSlow.src, 'penalty');
  assert.equal(await r.run(40000, () => r.power(1) === 63), true, 'over after two laps');
  g.Devices = null;
  const slows = (device: string) => PR.options({ penalty: PEN, setup: {}, device }).slowCar;
  assert.deepEqual(['oxigen', 'arcpro', 'carrera'].map(slows), [true, true, false]);
});

// ---- 6: the speed trap ----
test('the speed trap: each lap the speed at the line; a lap that ends with a stop has none; an empty distance: nothing', async () => {
  const r = await race({ trapM: 0.3, sensor2: 0.02, cars: [{ lapMs: 6000 }, { lapMs: 8000, lane: 2 }] });
  await r.go();
  await r.run(40000);
  const [a, b] = r.eng.cars;
  assert(Math.abs(a.trap.last - 2.5) < 0.3, '0.3 m in 0.12 s: ' + a.trap.last);
  assert(b.trap.best < a.trap.best);
  assert.equal(a.trapLaps.filter((v: number) => v > 0).length, a.trap.n);
  assert(a.trapLaps.length >= a.laps.length - 1, 'one a lap');
  r.sim.pitStop(1, 5000);
  assert.equal(await r.run(20000, () => r.link.laps.inPit(1)), true);
  const k = a.laps.length - 1;
  await r.run(5000);
  assert.equal(a.trapLaps[k], undefined);
  const none = await race({ sensor2: 0.02 });
  await none.go();
  await none.run(20000);
  assert.deepEqual([none.eng.cars[0].trap, none.eng.cars[0].trapLaps], [undefined, undefined]);
});

test('the speed trap in the results: a Top speed column when a race has one, as a real car', () => {
  const s = {
      id: 's',
      trackId: 't',
      standings: [
        { driverId: 'a', carId: 'c', topSpeed: 2 },
        { driverId: 'b', carId: 'c' }
      ]
    },
    tracks = [{ id: 't', length: 14, scale: '1:32' }],
    figs = St.forSession(s, [], tracks, []);
  assert.equal(St.text('topspeed', figs[0], 'kmh'), '230 km/h');
  assert.equal(St.text('topspeed', figs[1], 'kmh'), '–');
  const has = (x: Rec) => St.sessionColumns(x, St.forSession(x, [], tracks, [])).some((c: Rec) => c.label === 'Top speed');
  assert.equal(has(s), true);
  assert.equal(has({ ...s, standings: [{ driverId: 'a' }] }), false, 'no trap: no column');
  assert.equal(St.lapTrapText({ trackId: 't', trap: 2 }, tracks, [], 'kmh'), '230 km/h');
  assert.equal(St.lapTrapText({ trackId: 't' }, tracks, []), '');
  assert.equal(St.lapTrapText({ trackId: 'x', trap: 2 }, tracks, [], 'kmh'), '7.2 km/h (real)', 'no scale known');
});

// ---- the settings ----
test('the settings are asked on Scalextric Pro in its own words, and on oXigen in its own', () => {
  g.Devices = null;
  const f = (k: string, e = 'racesetups') => schema[e].fields.find((x: Rec) => x.key === k),
    on = (k: string, d: string, v: Rec = {}, e = 'racesetups') =>
      F.shown(f(k, e), (x: string) => ({ sessionType: 'race', ...v })[x as 'sessionType'], d),
    arc = (k: string) => F.forDevice(f(k), 'arcpro'),
    ox = (k: string) => F.forDevice(f(k), 'oxigen');
  assert.equal(on('arcCallWith', 'arcpro'), true);
  assert.equal(on('arcCallWith', 'oxigen'), false);
  assert.equal(on('trackCallAction', 'arcpro', { arcCallWith: 'none' }), false, 'Not at all: nothing more to ask');
  assert.equal(on('trackCallAction', 'oxigen', { arcCallWith: 'none' }), true);
  assert.equal(arc('trackCallAction').label, 'When a driver calls');
  assert.equal(ox('trackCallAction').label, 'When a driver presses the call button');
  assert.equal(arc('oxP2p').options[2][1], 'The driver double-taps lane change');
  assert.equal(ox('oxP2p').options[2][1], 'The driver presses');
  assert.deepEqual([arc('oxJumpRule').default, arc('oxJumpRule').disable], ['time', undefined]);
  assert.equal(on('arcCallWith', 'arcpro', { oxP2p: 'button' }), false, 'the double-tap is the push');
  assert.equal(on('trackCallAction', 'arcpro', { oxP2p: 'button' }), false);
  assert.equal(on('trackCallAction', 'oxigen', { oxP2p: 'button' }), true);
  assert.equal(on('oxYellowPace', 'arcpro'), true);
  assert.match(arc('oxYellowPace').hint, /5 %/);
  assert.deepEqual([ox('oxJumpRule').default, ox('oxJumpRule').disable], ['drive', undefined]);
  assert.equal(on('refuelHold', 'arcpro'), true);
  g.Devices = { get: () => ({ facts: () => F.LIST.arcpro({ options: { pit: 'none' } }) }) };
  assert.deepEqual([arc('oxJumpRule').default, arc('oxJumpRule').disable], ['time', ['drive']], 'no pit stops: no drive-through');
  assert.equal(on('refuelHold', 'arcpro'), false);
  g.Devices = null;
  assert.match(arc('refuelHold').hint, /pulling the trigger/);
  assert.match(ox('refuelHold').hint, /round button/);
  const any = { safetyCar: 'any' };
  assert.equal(on('arcPace', 'arcpro'), false, 'without a Safety Car System');
  assert.deepEqual(
    ['arcpro', 'oxigen', 'carrera'].map(d => on('arcPace', d, any)),
    [true, false, false]
  );
  assert.equal(on('arcPaceId', 'arcpro', { ...any, arcPace: 'off' }), false);
  assert.deepEqual(
    ['arcpro', 'oxigen', 'carrera'].map(d => on('trapCm', d, {}, 'tracks')),
    [false, false, false],
    'offered once a second sensor gave a time'
  );
});
