'use strict';
// SlotForge Grid, car control (renderer/carcontrol.ts and the oXigen race binding): every car gets the lowest top speed its race systems allow,
// with the reasons; the binding sends it to the dongle as that car's own top speed when it changes, logs it, and gives every car full speed
// again when the race is over. The last test runs the real link on the virtual dongle.
const test = require('node:test');
const assert = require('node:assert/strict');
const CC = require('../renderer/carcontrol.js');
const OL = require('../renderer/oxigenlink.js');
const { createSim } = require('../renderer/oxigensim.js');

const on = CC.options({ carControl: 'on' });

test('off (the default): every car keeps full speed, whatever happens to it', () => {
  const o = CC.options({});
  assert.equal(o.on, false);
  assert.deepEqual(CC.limitOf({ outOfFuel: true, dmgLvl: 2, fail: { k: 1, name: 'Brakes', lap: 3, due: null } }, o), { pct: 100, why: [] });
});

test('off: a car out of the race (retired, disqualified, out by damage or a failure) still stops', () => {
  const o = CC.options({});
  for (const c of [{ retired: true }, { retired: true, dq: true }, { dmgOut: 'retire' }, { failOut: 'retire' }])
    assert.deepEqual(CC.limitOf(c, o), { pct: 0, why: [{ src: 'retired', pct: 0 }] }, JSON.stringify(c));
  assert.equal(CC.settingsOf({ retired: true }, o).values.maxSpeed, 0, 'the device value: stopped');
});

test('the settings: the defaults, and numbers out of range kept in range', () => {
  const more = {
    fuelWeight: 4, // (race systems rework FF4: on by default)
    levels: false,
    brakeFail: 50,
    brakeWet: 80,
    brakeAll: 100,
    pitSide: 'down',
    via: '',
    speedBop: false,
    room: 0,
    maxHinder: 100
  };
  assert.deepEqual(CC.options({ carControl: 'on' }), { on: true, empty: 30, damage: 15, failure: 60, bop: true, ...more });
  assert.deepEqual(CC.options({ carControl: 'on', ccEmpty: 140, ccDamage: -5, ccFailure: '', ccBop: 'off' }), {
    on: true,
    empty: 100,
    damage: 0,
    failure: 60,
    bop: false,
    ...more
  });
});

test('each source and the lowest wins, with every reason kept (lowest first)', () => {
  assert.deepEqual(CC.limitOf({}, on), { pct: 100, why: [] });
  assert.equal(CC.limitOf({ outOfFuel: true }, on).pct, 30);
  assert.equal(CC.limitOf({ dmgLvl: -1 }, on).pct, 100, 'no damage level');
  assert.equal(CC.limitOf({ dmgLvl: 0 }, on).pct, 85);
  assert.equal(CC.limitOf({ dmgLvl: 1 }, on).pct, 70);
  assert.equal(CC.limitOf({ dmgLvl: 9 }, on).pct, CC.FLOOR, 'never below the floor: the car can limp to the pits');
  assert.equal(
    CC.limitOf({ fail: { k: 0, name: 'Mystery fault', lap: 2, due: null } }, on).pct,
    60,
    "a failure that does not say what it does: the setup's top speed"
  );
  assert.equal(CC.limitOf({ bop: -8 }, on).pct, 92);
  assert.equal(CC.limitOf({ bop: -5, wx: -10, tw: -3 }, on).pct, 82, 'Balance of Power, weather and tyres add up');
  assert.equal(CC.limitOf({ bop: 10 }, on).pct, 100, 'a helped car stays at full speed');
  assert.equal(CC.limitOf({ bop: -8 }, { ...on, bop: false }).pct, 100, 'Balance of Power can be left out');
  for (const c of [{ retired: true }, { dmgOut: 'retire' }, { failOut: 'retire' }])
    assert.equal(CC.limitOf(c, on).pct, 0, 'a retired car stops');
  const l = CC.limitOf({ dmgLvl: 1, outOfFuel: true, bop: -8 }, on);
  assert.deepEqual(l, {
    pct: 30,
    why: [
      { src: 'fuel', pct: 30 },
      { src: 'damage', pct: 70 },
      { src: 'bop', pct: 92, delta: -8 }
    ]
  });
  assert.equal(CC.words(l), '30 % (empty tank, damage, Balance of Power)');
  assert.equal(CC.words({ pct: 100, why: [] }), '');
});

test('limits for a race, and the device value', () => {
  assert.deepEqual(
    CC.limits([{}, { outOfFuel: true }], { carControl: 'on', ccEmpty: 50 }).map((l: { pct: number }) => l.pct),
    [100, 50]
  );
  assert.equal(CC.speedValue(100), 255);
  assert.equal(CC.speedValue(50), 128);
  assert.equal(CC.speedValue(0), 0);
  assert.equal(CC.speedValue(150), 255);
  assert.equal(CC.speedValue(50, 180), 90);
});

// a fake link that takes car commands, and a race of three cars (controller 5 = car 0; controllers 2 and 3 = slots 1 and 2)
function rig(setup: Record<string, unknown>) {
  const cmds: [number, string, number][] = [],
    logs: [string, number, Record<string, unknown>][] = [];
  const link = {
    connected: true,
    synced: true,
    on: () => () => {},
    onStatus: () => () => {},
    setState: () => true,
    carCommand: (id: number, code: string, value: number) => (cmds.push([id, code, value]), true)
  };
  const cars: Record<string, unknown>[] = [
    { address: 5, lane: 0, laps: [] },
    { lane: 1, laps: [] },
    { lane: 2, laps: [] }
  ];
  let phase = 'ready';
  const ctx = {
    eng: () => ({ cars }),
    phase: () => phase,
    flag: () => '',
    lights: () => 0,
    setup,
    slotIndex: (slot: number) => cars.findIndex(c => c.lane === slot),
    addressIndex: (a: number) => cars.findIndex(c => c.address === a),
    crossCar() {},
    pitEdge() {},
    trackcall() {},
    timingFault() {},
    notice() {},
    log: (kind: string, i: number, data: Record<string, unknown>) => logs.push([kind, i, data]),
    actions: {},
    now: () => 0
  };
  const b = OL.bindRace(link, ctx, () => ({}));
  return {
    cmds,
    logs,
    cars,
    b,
    go(p: string) {
      phase = p;
      b.sync();
    }
  };
}

test('the binding: a car command when a limit changes, a log line with the reasons, full speed again at the end', () => {
  const t = rig({ carControl: 'on' });
  t.go('running');
  assert.deepEqual(t.cmds, [], 'every car at full speed: nothing to send');
  t.cars[0].dmgLvl = 1;
  t.cars[2].outOfFuel = true;
  t.go('running');
  assert.deepEqual(t.cmds, [
    [3, 'maxSpeed', 77],
    [5, 'maxSpeed', 179]
  ]);
  assert.deepEqual(
    t.logs.filter(l => l[0] === 'carcontrol-limit').map(([k, i, d]) => [k, i, d.id, d.pct, d.why, d.was]),
    [
      ['carcontrol-limit', 2, 3, 30, ['fuel'], 100],
      ['carcontrol-limit', 0, 5, 70, ['damage'], 100]
    ]
  );
  t.go('running');
  assert.equal(t.cmds.length, 2, 'the same limits are not sent again');
  t.cars[2].outOfFuel = false;
  t.go('running');
  assert.deepEqual(t.cmds[2], [3, 'maxSpeed', 255], 'refuelled: full speed');
  assert.equal(t.logs[3][2].pct, 100);
  t.go('done');
  assert.deepEqual(t.cmds[3], [5, 'maxSpeed', 255], 'the race is over: the last limited car gets full speed');
  assert.equal(t.cmds.length, 4);
});

test('the binding: with car control off nothing is sent, and off() gives limited cars full speed', () => {
  const off = rig({});
  off.cars[0].dmgLvl = 2;
  off.go('running');
  assert.deepEqual(off.cmds, []);
  const t = rig({ carControl: 'on' });
  t.cars[1].fail = { k: 0, name: 'Mystery fault', lap: 1, due: null };
  t.go('running');
  assert.deepEqual(t.cmds, [[2, 'maxSpeed', 153]]);
  t.b.off();
  assert.deepEqual(t.cmds[1], [2, 'maxSpeed', 255]);
});

test('a held Service Stop holds the car at 0 %, also with car control off, and lets it go when the stop ends', () => {
  assert.deepEqual(CC.limitOf({ pitHold: { start: 0 } }, CC.options({})), { pct: 0, why: [{ src: 'pithold', pct: 0 }] });
  assert.equal(CC.limitOf({ pitHold: { start: 0 }, dmgLvl: 1 }, on).pct, 0);
  assert.equal(CC.words(CC.limitOf({ pitHold: { start: 0 } }, on)), '0 % (Service Stop)');
  const t = rig({});
  t.go('running');
  t.cars[0].pitHold = { start: 0 };
  t.cars[1].dmgLvl = 2;
  t.go('running');
  assert.deepEqual(t.cmds, [[5, 'maxSpeed', 0]], 'only the held car: car control is off');
  assert.deepEqual(
    t.logs.filter(l => l[0] === 'carcontrol-limit').map(([k, i, d]) => [k, i, d.why]),
    [['carcontrol-limit', 0, ['pithold']]]
  );
  t.cars[0].pitHold = null;
  t.go('running');
  assert.deepEqual(t.cmds[1], [5, 'maxSpeed', 255], 'released: full speed');
});

test('the real link on the virtual dongle: the car command reaches the dongle in its own frames, beside the race state', async () => {
  const sim = createSim({ cars: 2 }),
    port = sim.asPort(5),
    link = OL.createLink({ keepAliveMs: 0, minGapMs: 0 });
  try {
    assert.equal(await link.open(port), true, link.error);
    const end = Date.now() + 2000;
    while (!link.synced && Date.now() < end) await new Promise(res => setTimeout(res, 5));
    link.setState({ race: 'run', maxSpeed: 200 });
    assert.equal(link.carCommand(2, 'maxSpeed', 128), true);
    while (sim.commands['2:2'] === undefined && Date.now() < end) await new Promise(res => setTimeout(res, 5));
    assert.equal(sim.commands['2:2'], 128, 'controller 2, command 2 (top speed), value 128');
    assert.equal(sim.maxSpeed, 200, 'the race state goes with it');
    while (sim.state !== 'run' && Date.now() < end) await new Promise(res => setTimeout(res, 5));
    assert.equal(sim.state, 'run');
    assert.equal(OL.createLink().carCommand(1, 'maxSpeed', 100), false, 'a link that is not connected keeps nothing');
  } finally {
    await link.close();
  }
});
