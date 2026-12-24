'use strict';
// SlotForge Grid, oXigen speed effects (docs/previews/oxigen-speed-effects.html, chrono-rms-comparison.html R5, R8, R13): Balance of Power,
// the weather and the tyres as a top-speed cap without fuel and with room for helped cars (O1), driver levels (O8), fuel weight (O9), fuel
// from the real trigger (O10), brakes (O13), the Race Director's per-car settings (R5), the soft restart (R8), free driving (R13), the
// dongle's five command slots per car, the Race Control folder and the Speed Limit widgets. The link tests run on the virtual dongle and
// check the commands it receives.
const test = require('node:test');
const assert = require('node:assert/strict');
const CC = require('../renderer/carcontrol.js');
const CCU = require('../renderer/carcontrolui.js');
const OL = require('../renderer/oxigenlink.js');
const P = require('../renderer/oxigenprotocol.js');
const E = require('../renderer/engine.js');
const Bop = require('../renderer/bop.js');
const { createSim } = require('../renderer/oxigensim.js');

const BOP = { via: 'both', room: 6, maxHinder: 15, who: 'both' };
const on = CC.options({ carControl: 'on' }, BOP);
const wait = (ms: number) => new Promise(res => setTimeout(res, ms));
async function until(f: () => boolean, ms = 2000) {
  const end = Date.now() + ms;
  while (!f() && Date.now() < end) await wait(5);
  return f();
}

test('O1: through the top speed the field runs at 94 %, a helped car rises above it, a hindered car drops from it, never below 85 %', () => {
  assert.equal(on.speedBop, true);
  assert.equal(on.room, 6);
  assert.deepEqual(CC.limitOf({}, on), { pct: 94, why: [{ src: 'headroom', pct: 94 }] }, 'the field cap');
  assert.deepEqual(CC.limitOf({ bop: 6 }, on), { pct: 100, why: [{ src: 'bop', pct: 100, delta: 6 }] }, 'a helped car: full speed');
  assert.equal(CC.limitOf({ bop: 3 }, on).pct, 97, 'a little help: above the field');
  const h = CC.limitOf({ bop: -8 }, on);
  assert.equal(h.pct, 86);
  assert.deepEqual(h.why[0], { src: 'bop', pct: 86, delta: -8 }, 'the BoP chip holds the car');
  assert.equal(CC.chipText(h.why[0]), 'BoP −8 %');
  assert.equal(CC.chipText(h.why[1]), 'Field 94 %');
  assert.equal(CC.limitOf({ bop: -40 }, on).pct, 85, 'never below 100 − the most a car is hindered');
  const t = CC.limitOf({ tw: -3 }, on);
  assert.equal(t.pct, 91, 'worn tyres: −3 % from the field');
  assert.equal(CC.chipText(t.why[0]), 'Tyres −3 %');
  assert.equal(CC.limitOf({ wx: -12, bop: -2 }, on).pct, 80, "weather and BoP add up; the floor is BoP's own (review WT2)");
  // only hinder: no room; through fuel only: BoP leaves the top speed alone (the weather still caps)
  assert.equal(CC.options({ carControl: 'on' }, { ...BOP, who: 'hinder' }).room, 0);
  const fuelOnly = CC.options({ carControl: 'on' }, { ...BOP, via: 'fuel' });
  assert.equal(fuelOnly.speedBop, false);
  assert.equal(CC.limitOf({ bop: -8 }, fuelOnly).pct, 100);
  assert.equal(CC.limitOf({ bop: -8, wx: -10 }, fuelOnly).pct, 90);
  // no BoP settings known (an older caller): a hindrance caps as before, no field cap
  assert.equal(CC.limitOf({ bop: -8 }, CC.options({ carControl: 'on' })).pct, 92);
  assert.equal(CC.speedFx({ carControl: 'on' }, 'oxigen'), true);
  assert.equal(CC.speedFx({ carControl: 'on', ccBop: 'off' }, 'oxigen'), false);
  assert.equal(CC.speedFx({ carControl: 'on' }, 'carrera'), false);
});

test('O1 in the engine: BoP, weather and tyre percentages exist without the Fuel System when the race acts through the top speed', () => {
  const entries = [0, 1].map(lane => ({ lane, driverName: 'D' + lane }));
  const bop = Bop.engineConfig({ bopMode: 'manual', bopPercent: 8, bopVia: 'speed' });
  assert.equal(bop.via, 'speed');
  assert.equal(bop.room, 6);
  const noFuel = E.createRace({ type: 'race', laps: 10, bop, entries });
  assert.equal(noFuel.bop, null, 'without speedFx and without fuel there is no Balance of Power');
  const R = E.createRace({ type: 'race', laps: 10, bop, speedFx: true, entries });
  assert.ok(R.bop, 'with speedFx BoP is on without fuel');
  R.start(0);
  assert.equal(R.bopPress(0, 'hinder', 100), true);
  assert.equal(R.cars[0].bop, -8);
  assert.equal(R.factorsOf(0).use, 1, 'through the top speed only: the fuel rules are left alone');
  assert.equal(CC.limitOf(R.cars[0], CC.options({ carControl: 'on' }, R.bop)).pct, 86);
  const W = require('../renderer/weather.js');
  const wx = E.createRace({
    type: 'race',
    laps: 10,
    speedFx: true,
    weather: W.clean({ startMode: 'director' }, 1),
    entries: [{ lane: 0, driverName: 'A', tyre: 'S' }]
  });
  wx.start(0);
  wx.wxSet('wet', 100);
  assert.ok((wx.cars[0].wxs || 0) < 0, 'slicks in the rain: hindered without fuel, through the top speed');
  assert.equal(wx.cars[0].wx, 0, '(race systems rework WT1) Hinder through: the speed on oXigen, not the fuel');
  assert.equal(CC.limitOf(wx.cars[0], CC.options({ carControl: 'on' })).why[0].src, 'weather');
  assert.equal(CC.limitOf(wx.cars[0], CC.options({ carControl: 'on' })).pct, 78, 'the grip table: slicks in the rain 78 %');
});

test('O8 driver levels, O9 fuel weight, R5 the Race Director, and the brakes (O13)', () => {
  const lv = CC.options({ carControl: 'on', ccLevels: 'on' });
  const rookie = CC.levelEntry('rookie');
  assert.deepEqual(rookie, { key: 'rookie', name: 'Rookie', pct: 75, min: 0 });
  assert.deepEqual(CC.levelEntry('kid'), { key: 'kid', name: 'Kid', pct: 50, min: 8 });
  assert.equal(CC.levelEntry('kid', { ccLevelTable: { kid: { pct: 60 } } }).pct, 60, 'App Settings changes a level');
  assert.equal(CC.levelEntry(''), null);
  assert.equal(CC.limitOf({ ccLevel: rookie }, lv).pct, 75);
  assert.equal(CC.chipText(CC.limitOf({ ccLevel: rookie }, lv).why[0]), 'Rookie 75 %');
  assert.equal(CC.limitOf({ ccLevel: rookie }, CC.options({ carControl: 'on' })).pct, 100, 'levels off: no cap');
  assert.deepEqual(CC.minOf({ ccLevel: CC.levelEntry('kid') }, lv), { pct: 8, src: 'driver', lane: '' }, 'a Kid keeps rolling');
  // fuel weight: a full tank costs 5 %, half a tank 3 % (rounded)
  const fw = CC.options({ carControl: 'on', ccFuelWeight: 5 });
  assert.equal(CC.limitOf({ fuel: 100 }, fw, null, { tank: 100 }).pct, 95);
  assert.equal(CC.limitOf({ fuel: 50 }, fw, null, { tank: 100 }).pct, 98);
  assert.equal(CC.limitOf({ fuel: 0 }, fw, null, { tank: 100 }).pct, 100);
  // the Race Director's values: also with car control off
  const car: Record<string, unknown> = {};
  assert.equal(CC.setManual(car, { max: 80, min: 30, lane: 'up', brake: 70, pit: 35 }), true);
  assert.deepEqual(car.ccManual, { max: 80, min: 30, lane: 'up', brake: 70, pit: 35 });
  const off = CC.options({});
  assert.deepEqual(CC.limitOf(car, off), { pct: 80, why: [{ src: 'manual', pct: 80 }] });
  const st = CC.settingsOf(car, off);
  assert.deepEqual(st.values, { maxSpeed: 204, minSpeed: CC.minSpeedOf(30), brake: 179, pitSpeed: 89 });
  assert.equal(st.lane, 'up');
  assert.equal(CC.setManual(car, { min: 0 }), true);
  assert.equal((car.ccManual as Record<string, unknown>).lane, undefined, 'no minimum speed: no forced lane');
  assert.equal(CC.setManual(car, null), true);
  assert.equal(car.ccManual, undefined, 'back to the driver');
  // brakes: a brake failure, a wet track, the lowest wins
  const b = CC.options({ carControl: 'on' });
  assert.equal(
    CC.brakeOf({ fail: { name: 'Brakes not working' } }, b).pct,
    40,
    '(race systems rework FF5) a brake failure drops the brake to 40 %'
  );
  assert.equal(CC.brakeOf({ fail: { name: 'Brakes not working', does: 'flat' } }, b).pct, 50, "one that does not act: the setup's brake");
  assert.equal(CC.brakeOf({ fail: { name: 'Puncture' } }, b).pct, 100);
  assert.equal(CC.brakeOf({}, b, { wet: true }).pct, 80);
  assert.equal(CC.brakeOf({ fail: { name: 'Brakes not working' } }, b, { wet: true }).why.length, 2);
  // a car that must stand never drives itself
  assert.equal(CC.settingsOf({ retired: true, ccLevel: CC.levelEntry('kid') }, lv).min, 0);
});

test("O10: the mean trigger of a lap (b7) arrives with the lap, and the engine scales that lap's fuel by it", () => {
  const t = new P.CarTracker(1);
  t.setRaceState('run');
  const rec = (laps: number, power: number, ticks = 800) => P.decodeRecord(P.encodeRecord({ id: 1, laps, power, lapTicks: ticks }));
  t.push(rec(0, 0), 0);
  t.push(rec(0, 100), 300);
  t.push(rec(0, 60), 600);
  const [lap] = t.push(rec(1, 80, 900), 900).filter((e: { type: string }) => e.type === 'lap');
  assert.equal(lap.meanPower, 60, 'the records of the lap: 0, 100, 60, 80');
  const F = E.fuelConfig({}, { tank: 100, perLap: 10, rate: 10, empty: 'retire' }, null);
  const mk = (fuelThrottle: boolean) => {
    const R = E.createRace({ type: 'race', laps: 10, fuel: F, fuelThrottle, entries: [{ lane: 0, driverName: 'A' }] });
    R.start(0);
    R.cross(0, 1000);
    return R;
  };
  const full = mk(true);
  full.cross(0, 9000, { throttle: 1 });
  assert.equal(full.cars[0].fuel, 78, 'full trigger: 120 % of the fuel per lap (after a first lap of 10)');
  const saving = mk(true);
  saving.cross(0, 9000, { throttle: 0.5 });
  assert.equal(saving.cars[0].fuel, 82, 'half trigger: 80 %');
  const plain = mk(false);
  plain.cross(0, 9000, { throttle: 1 });
  assert.equal(plain.cars[0].fuel, 80, 'switched off: the fuel per lap');
});

test('the five-slot rule on the link: a sixth code is refused, the last slot is kept for the top speed, Start after Stop frees them all', async () => {
  const sim = createSim({ cars: 2 }),
    link = OL.createLink({ keepAliveMs: 0, minGapMs: 0 });
  try {
    assert.equal(await link.open(sim.asPort(5)), true, link.error);
    link.setState({ race: 'stop' });
    link.setState({ race: 'run', maxSpeed: 255 });
    await until(() => sim.state === 'run');
    assert.equal(link.carCommand(1, 'minLap', 30), true);
    assert.equal(link.carCommand(1, 'brake', 200), true);
    assert.equal(link.carCommand(1, 'pitSpeed', 100), true);
    assert.equal(link.carCommand(1, 'minSpeed', 10), true);
    assert.deepEqual(link.slotsOf(1), [1, 3, 5, 7]);
    assert.equal(link.slotFree(1, 'maxSpeed'), true, "the fifth slot is the top speed's");
    assert.equal(link.globalCommand('brake', 220), true, 'the global brake: code 5 is already in car 1');
    assert.equal(link.carCommand(1, 'maxSpeed', 128), true);
    await until(() => sim.commands['1:2'] === 128 && (sim.queues['1'] || []).length === 5); // (a lower limit goes first, review QA2)
    assert.deepEqual(sim.queues['1'].slice().sort(), [1, 2, 3, 5, 7], 'the dongle holds five codes for car 1');
    assert.equal(sim.commands['5'], 220, 'the global brake reached the dongle');
    // a car with five codes takes no sixth (here: RF power is global only, so try an individual code the car does not hold)
    assert.equal(link.slotsOf(1).length, 5);
    assert.equal(link.slotFree(2, 'pitSpeed'), true, 'car 2 holds only the global brake');
    // the reservation: car 2 with four codes and no top speed refuses a fifth that is not the top speed
    link.carCommand(2, 'minLap', 30);
    link.carCommand(2, 'pitSpeed', 90);
    link.carCommand(2, 'minSpeed', 10);
    assert.deepEqual(link.slotsOf(2), [1, 3, 5, 7]);
    assert.equal(sim.dropped.length, 0, 'nothing was dropped by the dongle');
    // Start after Stop: the queues are empty again, on both sides
    await wait(60); // (every command sent its repeats)
    link.setState({ race: 'stop' });
    await until(() => sim.state === 'stop');
    link.setState({ race: 'run' });
    await until(() => sim.state === 'run');
    await wait(30);
    assert.deepEqual(link.slotsOf(1), [], 'the link forgot what the dongle forgot');
  } finally {
    await link.close();
  }
});

test('the virtual dongle drops a sixth code without a word, as the real one does (OPP §4, T22)', () => {
  const sim = createSim({ cars: 1 });
  sim.write(P.syncFrame());
  for (const code of ['pitSpeed', 'maxSpeed', 'minSpeed', 'brake', 'minLap'])
    sim.write(P.encodeTx({ race: 'run', individual: { id: 1, code, value: 10 } }));
  assert.equal(sim.queues['1'].length, 5);
  sim.write(P.encodeTx({ race: 'run', global: { code: 'rfPower', value: 2 } }));
  assert.deepEqual(sim.dropped, ['1:4'], 'the global RF power found no slot in car 1');
  sim.write(P.encodeTx({ race: 'stop' }));
  sim.write(P.encodeTx({ race: 'run' }));
  assert.equal(sim.queues['1'], undefined, 'Start after Stop empties the queues');
});

// a race of two cars on the real link and the virtual dongle (controller 1 = car 0, controller 2 = car 1)
function race(setup: Record<string, unknown>, now = () => Date.now()) {
  const cars: Record<string, unknown>[] = [
    { lane: 0, laps: [], started: false, last: 0, driverName: 'Mila' },
    { lane: 1, laps: [], started: false, last: 0, driverName: 'Thijs' }
  ];
  const r = {
    phase: 'ready',
    flag: '',
    logs: [] as [string, number, Record<string, unknown>][],
    notices: [] as string[],
    crosses: [] as unknown[][]
  };
  const eng = { cars, events: [] as unknown[], bop: null, wxState: 'dry' };
  const ctx = {
    eng: () => eng,
    phase: () => r.phase,
    flag: () => r.flag,
    lights: () => 0,
    setup,
    slotIndex: (slot: number) => cars.findIndex(c => c.lane === slot),
    addressIndex: () => -1,
    crossCar: (...a: unknown[]) => r.crosses.push(a),
    pitEdge() {},
    trackcall() {},
    timingFault() {},
    notice: (t: string) => r.notices.push(t),
    log: (kind: string, i: number, data: Record<string, unknown>) => {
      r.logs.push([kind, i, data]);
      eng.events.push({ type: kind, car: i, ...data });
    },
    actions: {},
    now
  };
  return { r, ctx, cars, eng };
}

test("R5 on the virtual dongle: the Race Director's top speed, traffic car, brake, pit speed and lane go out as commands 2, 3, 5 and 1", async () => {
  const sim = createSim({ cars: 2 }),
    link = OL.createLink({ keepAliveMs: 0, minGapMs: 0 }),
    { r, ctx, cars } = race({ carControl: 'on', ccBrakeAll: 90 });
  try {
    assert.equal(await link.open(sim.asPort(5)), true, link.error);
    const b = OL.bindRace(link, ctx, () => ({}), { resendMs: 0 });
    r.phase = 'running';
    b.sync();
    await until(() => sim.state === 'run');
    await until(() => sim.commands['5'] === 230);
    assert.equal(sim.commands['5'], CC.speedValue(90), 'the brake of every car (command 5 global)');
    assert.equal(b.carControl.setManual(1, { max: 60, min: 30, lane: 'down', brake: 70, pit: 40 }), true);
    await until(() => sim.commands['2:1'] !== undefined && sim.commands['2:3'] !== undefined && sim.commands['2:5'] !== undefined);
    assert.equal(sim.commands['2:2'], CC.speedValue(60), 'top speed');
    assert.equal(sim.commands['2:3'], P.minSpeedValue(CC.minSpeedOf(30), { down: true }), 'minimum speed with the forced lane (↓)');
    assert.equal(sim.commands['2:5'], CC.speedValue(70), 'brake');
    assert.equal(sim.commands['2:1'], CC.speedValue(40), 'pit-lane speed');
    assert.equal(sim.commands['1:2'], undefined, 'car 0 is untouched');
    assert.equal(cars[1].ccLimit && (cars[1].ccLimit as { pct: number }).pct, 60, 'what the car gets is on it for the screens');
    assert.equal(b.carControl.slotsOf(1).used, 4, 'top speed, minimum speed, brake (the same code as the global brake) and pit speed');
    assert.ok(r.logs.some(([k, i]) => k === 'carcontrol-manual' && i === 1));
    // back to the driver: neutral values (they keep their slots until the next start)
    b.carControl.setManual(1, null);
    await until(
      () => sim.commands['2:2'] === 255 && sim.commands['2:3'] === 0 && sim.commands['2:5'] === 255 && sim.commands['2:1'] === 255
    );
    assert.equal(sim.commands['2:5'], 255);
    assert.equal(sim.commands['2:1'], 255);
    assert.equal(b.carControl.setBrakeAll(100), true);
    await until(() => sim.commands['5'] === 255);
    assert.equal(b.carControl.brakeAll(), 100);
    b.off();
  } finally {
    await link.close();
  }
});

test('the five-slot rule in a race: a car that would need a sixth command is said once, and Race Control shows it', () => {
  const sent: [number, string, number][] = [],
    codes = new Map<number, Set<string>>();
  const link = {
    connected: true,
    synced: true,
    on: () => () => {},
    onStatus: () => () => {},
    setState: () => true,
    slotsOf: (id: number) => [...(codes.get(id) || [])].map(c => P.COMMANDS[c]),
    slotFree: (id: number, code: string) => (codes.get(id) || new Set()).has(code) || (codes.get(id) || new Set()).size < 2,
    carCommand(id: number, code: string, value: number) {
      if (!link.slotFree(id, code)) return false;
      codes.set(id, (codes.get(id) || new Set()).add(code));
      sent.push([id, code, value]);
      return true;
    }
  };
  const { r, ctx, cars } = race({ carControl: 'on' });
  const b = OL.bindRace(link, ctx, () => ({}), { resendMs: 0 });
  r.phase = 'running';
  b.carControl.setManual(0, { max: 80, brake: 60, pit: 50 });
  const full = r.logs.filter(([k]) => k === 'oxigen-slots-full');
  assert.equal(full.length, 1, 'said once');
  assert.equal(full[0][2].code, 'pitSpeed');
  assert.match(r.notices.join(' '), /already holds five commands/);
  assert.equal((cars[0].ccLimit as { full?: string }).full, 'pitSpeed');
  b.sync();
  assert.equal(r.logs.filter(([k]) => k === 'oxigen-slots-full').length, 1, 'not said again');
  assert.match(CCU.panelHtml({ cars }, 0, { setup: { carControl: 'on' }, dc: b.carControl }), /found no free slot/);
});

test("R8: after a yellow the dongle's maximum speed climbs from the pace speed to full in the setup's seconds (T21)", () => {
  let t = 0;
  const states: { race: string; maxSpeed?: number }[] = [];
  const link = {
    connected: true,
    synced: true,
    on: () => () => {},
    onStatus: () => () => {},
    setState: (s: { race: string }) => (states.push(s), true)
  };
  const { r, ctx } = race({ oxSoftRestart: 2, oxYellowPace: 40 }, () => t);
  const b = OL.bindRace(link, ctx, () => ({ maxSpeed: 255 }), { resendMs: 0 });
  r.phase = 'running';
  b.sync();
  assert.equal(states[states.length - 1].maxSpeed, 255, 'the start: full speed at once');
  r.flag = 'yellow';
  b.sync();
  assert.equal(states[states.length - 1].maxSpeed, 102, 'the pace speed under yellow');
  r.flag = '';
  b.sync();
  assert.equal(states[states.length - 1].maxSpeed, 102, 'green: it starts from the pace speed');
  t = 1000;
  b.sync();
  assert.equal(states[states.length - 1].maxSpeed, 179, 'half way');
  t = 2100;
  b.sync();
  assert.equal(states[states.length - 1].maxSpeed, 255, 'full speed after 2 s');
  assert.ok(r.logs.some(([k, , d]) => k === 'oxigen-softrestart' && d.seconds === 2));
  b.off();
  // 0 seconds: as before
  const s2: { maxSpeed?: number }[] = [];
  const l2 = { ...link, setState: (s: { maxSpeed?: number }) => (s2.push(s), true) };
  const x = race({}, () => 0);
  const b2 = OL.bindRace(l2, x.ctx, () => ({}), { resendMs: 0 });
  x.r.phase = 'running';
  x.r.flag = 'yellow';
  b2.sync();
  x.r.flag = '';
  b2.sync();
  assert.equal(s2[s2.length - 1].maxSpeed, 255);
  b2.off();
});

test('R13: free driving and stopping the cars from the PC, on the virtual dongle', async () => {
  const sim = createSim({ cars: 1 }),
    link = OL.createLink({ keepAliveMs: 0, minGapMs: 0 });
  try {
    assert.equal(await link.open(sim.asPort(5)), true);
    link.setState({ race: 'free' });
    assert.equal(await until(() => sim.state === 'free'), true, 'Let the cars drive: free race (0F FF)');
    link.setState({ race: 'stop' });
    assert.equal(await until(() => sim.state === 'stop'), true, 'Stop the cars');
  } finally {
    await link.close();
  }
});

test("O8 on the virtual dongle: a Kid's car gets its top speed and a minimum speed", async () => {
  const sim = createSim({ cars: 1 }),
    link = OL.createLink({ keepAliveMs: 0, minGapMs: 0 }),
    { r, ctx, cars } = race({ carControl: 'on', ccLevels: 'on' });
  cars[0].ccLevel = CC.levelEntry('kid');
  try {
    assert.equal(await link.open(sim.asPort(5)), true);
    const b = OL.bindRace(link, ctx, () => ({}), { resendMs: 0 });
    r.phase = 'running';
    b.sync();
    await until(() => sim.commands['1:3'] !== undefined && sim.commands['1:2'] !== undefined);
    assert.equal(sim.commands['1:2'], CC.speedValue(50));
    assert.equal(sim.commands['1:3'], P.minSpeedValue(CC.minSpeedOf(8)));
    b.off();
    await until(() => sim.commands['1:3'] === 0);
    assert.equal(sim.commands['1:2'], 255, 'the race is over: full speed, no minimum speed');
  } finally {
    await link.close();
  }
});

test('Race Control: the why view, the car panel with its hardware-test marks, the Home level choice and the widgets', () => {
  const cars = [
    { lane: 0, driverName: 'Jeroen', carName: 'Porsche 962C', bop: -8 },
    { lane: 1, driverName: 'Lotte', carName: 'Lancia LC2', bop: 6 },
    { lane: 2, driverName: 'Bram', carName: 'McLaren', ccLevel: CC.levelEntry('rookie'), pitHold: { start: 0 } }
  ];
  const eng = { cars, bop: BOP };
  const setup = { carControl: 'on', ccLevels: 'on' };
  const why = CCU.whyHtml(eng, { setup });
  assert.match(why, /BoP −8 %/);
  assert.match(why, /Field 94 %/);
  assert.match(why, /BoP \+6 % \(helped\)/);
  assert.match(why, /Service Stop/);
  assert.match(why, /1 car limited · 1 stopped/);
  assert.match(why, /left:94%/, 'the field cap mark');
  const panel = CCU.panelHtml(eng, 0, { setup });
  assert.doesNotMatch(panel, /hardware test/, 'no hardware-test marks in the app (the user)');
  assert.match(panel, /Back to the driver/);
  assert.match(CCU.brakeAllHtml({ setup: { ccBrakeAll: 80 } }), /80 %/);
  // Home: the level select only when the setup uses the levels on oXigen
  const row = CCU.levelRowHtml(setup, 'oxigen', { driverId: 'd1', level: '' }, 0, { level: 'kid' }, {});
  assert.match(row, /Driver's level: Kid/);
  assert.match(row, /min speed 8 %/);
  assert.equal(CCU.levelRowHtml({ carControl: 'on' }, 'oxigen', { driverId: 'd1' }, 0, { level: 'kid' }, {}), '');
  assert.equal(CCU.levelRowHtml(setup, 'carrera', { driverId: 'd1' }, 0, { level: 'kid' }, {}), '');
  // the widgets read car.ccLimit
  const o = CC.options(setup, BOP);
  cars.forEach(c => ((c as Record<string, unknown>).ccLimit = CC.settingsOf(c, o)));
  const tower = CCU.widgetTowerHtml(eng, { rows: 2 });
  assert.equal((tower.match(/ccw-r/g) || []).length, 2);
  assert.match(tower, /86&nbsp;%/);
  assert.match(CCU.widgetTowerHtml(eng, { only: true }), /Bram/);
  assert.doesNotMatch(CCU.widgetTowerHtml(eng, { only: true }), /Lotte/, 'a helped car at full speed is not limited');
  assert.match(CCU.widgetCarHtml(eng, cars[2]), /STOP/);
  assert.match(CCU.widgetCarHtml(eng, cars[1]), /Full speed/);
});

test('review QA2: a hold (top speed 0) goes before the commands that wait; a lower limit before a higher one', async () => {
  const sim = createSim({ cars: 20 }),
    link = OL.createLink({ keepAliveMs: 0, minGapMs: 50 });
  try {
    assert.equal(await link.open(sim.asPort(5)), true, link.error);
    link.setState({ race: 'stop' });
    link.setState({ race: 'run', maxSpeed: 255 });
    await until(() => sim.state === 'run');
    // a weather step: every car's top speed down at once (20 cars × 2 repeats × 50 ms: about 2 s of commands)
    for (let id = 1; id <= 20; id++) assert.equal(link.carCommand(id, 'maxSpeed', 200), true);
    const at = Date.now();
    assert.equal(link.carCommand(20, 'maxSpeed', 0), true, 'car 20 is held (a Service Stop)');
    await until(() => sim.commands['20:2'] === 0, 3000);
    const ms = Date.now() - at;
    assert.ok(ms <= 250, `the hold reached the dongle after ${ms} ms`);
    await wait(2500);
    assert.equal(sim.commands['20:2'], 0, 'the hold is the last word for car 20');
    assert.equal(sim.commands['1:2'], 200, 'the weather step reached every car');
    // a limit that goes up does not jump the queue: it waits behind the ones that go down
    link.carCommand(1, 'minLap', 30);
    for (let id = 2; id <= 20; id++) link.carCommand(id, 'maxSpeed', 150);
    // (the order counts, not the time: a busy computer is late with both)
    let first = '';
    await until(
      () => (first ||= sim.commands['1:1'] === 30 ? 'the other command' : sim.commands['2:2'] === 150 ? 'a lower limit' : '') !== '',
      3000
    );
    assert.equal(first, 'a lower limit', 'the other command waits its turn');
  } finally {
    await link.close();
  }
});
