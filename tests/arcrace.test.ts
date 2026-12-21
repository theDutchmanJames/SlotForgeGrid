'use strict';
// Scalextric Pro (ARC Pro): the race and the powerbase (renderer/arcrace.ts, the device's bind(ctx)), with the real link on the virtual powerbase
// in virtual time and a fake race screen. The countdown holds the cars, green races them, laps go to the right car with the base's lap time, a
// car ID that is not in the race joins it; car control and the holds become power multipliers; the flags cut or cap the power; Stop all cars;
// a lost link pauses the race with the banner, the reconnect stops the cars first and the race stays paused; a lap that may have been missed
// waits for the Race Director (Add the missed lap / It was a slow lap); the pit zone and the pit lane around the powerbase.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeClock } = require('./support/arcclock.js');
const { createSim } = require('../renderer/arcsim.js');
const { createLink } = require('../renderer/arclink.js');
const R = require('../renderer/arcrace.js');

type Car = { lane: number; address?: number; laps: number[]; driverName: string; started?: boolean; [k: string]: unknown };

function rig(o: { cars?: any[]; race?: Car[]; pit?: string; ghost?: any; joins?: boolean } = {}) {
  // any: the sim's cars and the ghost hook (tests)
  const clock = fakeClock();
  const sim = createSim({ clock, cars: o.cars || [{ lapMs: 6000 }, { lapMs: 6400, lane: 2 }] });
  const link = createLink(sim, { clock });
  const cars: Car[] = o.race || [
    { lane: 0, laps: [], driverName: 'Anna' },
    { lane: 1, laps: [], driverName: 'Ben' }
  ];
  const r = {
    phase: 'ready',
    flag: '',
    notices: [] as string[],
    logs: [] as [string, number, Record<string, unknown>][],
    pits: [] as [number, boolean][],
    stands: [] as [number, boolean][],
    passes: [] as [number, number][],
    doubts: [] as [number, number][],
    joins: [] as number[],
    adjust: [] as [number, unknown][],
    faults: [] as string[],
    actions: [] as string[],
    redraws: 0
  };
  const eng = {
    cars,
    adjust: (i: number, a: unknown) => {
      r.adjust.push([i, a]);
      return true;
    }
  };
  let binding: any = null; // any: the binding (SF.DeviceBinding and its test hooks)
  const ctx = {
    eng: () => eng,
    phase: () => r.phase,
    flag: () => r.flag,
    lights: () => 0,
    setup: {},
    slotIndex: (slot: number) => cars.findIndex(c => c.lane === slot),
    addressIndex: (a: number) => cars.findIndex(c => c.address === a),
    ...(o.joins === undefined ? {} : { joins: () => o.joins }),
    joinCar: (a: number) => {
      if (o.joins === false) return -1;
      r.joins.push(a);
      cars.push({ lane: a - 1, address: a, laps: [], driverName: 'Car ID ' + a });
      return cars.length - 1;
    },
    crossCar: (i: number, _at?: number, _h?: boolean, m?: { measuredMs?: number; doubt?: boolean }) => {
      if (r.phase !== 'running') return false;
      const c = cars[i]!;
      if (m && m.doubt) r.doubts.push([i, c.laps.length + 1]);
      if (!c.started) {
        c.started = true;
        if (!m) return true;
      }
      c.laps.push(m && m.measuredMs ? m.measuredMs : 0);
      return true;
    },
    pitEdge: (i: number, on: boolean) => r.pits.push([i, on]),
    pitPass: (i: number) => r.passes.push([i, cars[i]!.laps.length]),
    pitStand: (i: number, on: boolean) => r.stands.push([i, on]),
    trackcall: () => {},
    timingFault: (_n: string, m: string) => r.faults.push(m),
    notice: (t: string) => r.notices.push(t),
    log: (k: string, i: number, d: Record<string, unknown>) => r.logs.push([k, i, d]),
    redraw: () => r.redraws++,
    minLapMs: () => 0,
    now: () => clock.now(),
    actions: {
      pause: () => {
        r.actions.push('pause');
        r.phase = r.phase === 'running' ? 'paused' : r.phase === 'paused' ? 'running' : r.phase;
        binding && binding.sync();
      },
      red: () => {
        r.actions.push('red');
        r.flag = 'red';
        binding && binding.sync();
      }
    },
    ghost: o.ghost || null
  };
  const set = (phase: string, flag = r.flag) => {
    r.phase = phase;
    r.flag = flag;
    binding.sync();
  };
  return {
    clock,
    sim,
    link,
    cars,
    r,
    ctx,
    set,
    async connect() {
      const p = link.connect();
      await clock.advance(1000);
      assert.equal(await p, true);
      binding = R.bind(link, ctx, { pit: () => o.pit || 'zone' });
      return binding;
    },
    get b() {
      return binding;
    },
    async start() {
      set('countdown');
      await clock.advance(3000);
      set('running');
      await clock.advance(300);
    }
  };
}
const states = (sim: any) => sim.writes.map((w: Uint8Array) => w[0]); // any: the sim

test('the countdown holds the cars at power 0; green races them; laps go to their cars with the base lap time', async () => {
  const t = rig();
  await t.connect();
  t.set('countdown');
  await t.clock.advance(2000);
  assert.equal(t.sim.currentState, 1, 'state 1: the clock zeroed and held');
  assert.equal(t.sim.anyCarMoving(), false, 'held at power 0 during the lights');
  t.set('running');
  await t.clock.advance(40000);
  assert.equal(t.sim.currentState, 3);
  assert.ok(t.cars[0]!.laps.length >= 5, 'Anna: ' + t.cars[0]!.laps.length);
  // (the first crossing after green starts the car's timing, as on Carrera; every lap after it has the base's lap time)
  for (const ms of t.cars[0]!.laps) assert.ok(Math.abs(ms - 6000) <= 20, 'a lap of ' + ms);
  for (const ms of t.cars[1]!.laps) assert.ok(Math.abs(ms - 6400) <= 20, 'a lap of ' + ms);
  assert.equal(
    t.cars[0]!.laps.every(ms => ms % 10 === 0),
    true,
    'the base resolution: 10 ms'
  );
});

test('a car ID that is not in the race joins it at its first crossing', async () => {
  const t = rig({ cars: [{ lapMs: 6000 }, undefined, undefined, { lapMs: 5000 }] });
  await t.connect();
  await t.start();
  await t.clock.advance(20000);
  assert.deepEqual(t.r.joins, [4]);
  const joined = t.cars.find(c => c.address === 4)!;
  assert.ok(joined.laps.length >= 2, 'it races on: ' + joined.laps.length);
});

test('car control: the limit becomes the multiplier, a held car stands at 0, the yellow flag caps every car', async () => {
  const t = rig();
  t.cars[0]!.ccManual = { max: 50 };
  await t.connect();
  await t.start();
  await t.clock.advance(500);
  let w = t.sim.writes.at(-1);
  assert.equal(w[0], 3);
  assert.equal(w[1], 32, '50 % of 63');
  assert.equal(w[2], 63);
  t.cars[1]!.pitHold = true; // (a held Service Stop / stop-go: the car stands while the clock runs)
  t.b.sync();
  await t.clock.advance(500);
  w = t.sim.writes.at(-1);
  assert.equal(w[2], 0, 'car 2 held at 0');
  assert.equal(w[0], 3, 'the clock runs');
  delete t.cars[1]!.pitHold;
  t.set('running', 'yellow');
  await t.clock.advance(500);
  w = t.sim.writes.at(-1);
  assert.deepEqual([w[1], w[2]], [32, 32], 'the yellow cap: half power');
  t.set('running', '');
  await t.clock.advance(500);
  assert.equal(t.sim.writes.at(-1)[2], 63);
});

test('red flag, pause and the end of the race cut the power (state 4); resume goes on with the same clock', async () => {
  const t = rig();
  await t.connect();
  await t.start();
  await t.clock.advance(5000);
  t.set('running', 'red');
  await t.clock.advance(500);
  assert.deepEqual(states(t.sim).slice(-2), [3, 4], 'hold, then the power off');
  assert.equal(t.sim.anyCarMoving(), false);
  const ticks = t.sim.clockValueTicks;
  t.set('running', '');
  await t.clock.advance(500);
  assert.equal(t.sim.currentState, 3);
  assert.ok(t.sim.clockValueTicks > ticks && t.sim.clockValueTicks < ticks + 100, 'the clock goes on');
  t.set('paused');
  await t.clock.advance(500);
  assert.equal(t.sim.currentState, 4);
  t.set('running');
  await t.clock.advance(500);
  t.set('review');
  await t.clock.advance(500);
  assert.equal(t.sim.currentState, 4, 'the race is over: the power off');
  assert.ok(states(t.sim).every((s: number) => s <= 4));
});

test('Stop all cars: state 4 and every power 0 at once, and the race pauses', async () => {
  const t = rig();
  await t.connect();
  await t.start();
  await t.clock.advance(3000);
  assert.equal(t.b.act('stopAll'), true);
  await t.clock.advance(500);
  assert.equal(t.sim.currentState, 4);
  assert.equal(t.sim.anyCarMoving(), false);
  assert.ok(t.r.actions.includes('pause'));
  assert.equal(t.r.phase, 'paused');
  assert.ok(t.r.logs.some(([k]) => k === 'arc-stop-all'));
});

test('a lost link: the race pauses with the banner; back, the cars are stopped first and the race stays paused', async () => {
  const t = rig();
  await t.connect();
  await t.start();
  await t.clock.advance(15000);
  t.sim.available = false;
  t.sim.dropLink();
  assert.equal(t.r.phase, 'paused', 'the clock stopped');
  const a = t.b.alarm();
  assert.equal(a.kind, 'lost');
  assert.equal(a.text, 'Powerbase link lost: the cars may still be running. Switch the power off at the powerbase.');
  assert.equal(t.sim.anyCarMoving(), true, 'the cars keep going over a dead link');
  assert.equal(t.b.ready(), false, 'the race cannot resume without the link');
  const before = t.sim.writes.length;
  t.sim.available = true;
  await t.clock.advance(6000);
  assert.equal(t.link.phase, 'paused');
  assert.deepEqual(states(t.sim).slice(before, before + 2), [3, 4], 'the first writes back: state 3 with every power 0, then state 4');
  assert.deepEqual(Array.from(t.sim.writes[before].slice(1, 7)), [0, 0, 0, 0, 0, 0]);
  assert.equal(t.sim.anyCarMoving(), false);
  assert.equal(t.b.alarm(), null, 'the banner goes');
  assert.equal(t.r.phase, 'paused', 'paused until the Race Director resumes');
  const laps = t.cars[0]!.laps.length;
  t.set('running');
  await t.clock.advance(300);
  assert.ok(t.cars[0]!.laps.length >= laps, 'the crossings held through the drop are counted when the race runs again');
  assert.equal(t.sim.currentState, 3);
});

test('silence: 1.5 s "link unstable" on the banner, 3 s lost', async () => {
  const t = rig();
  await t.connect();
  await t.start();
  t.sim.silence();
  await t.clock.advance(1700);
  assert.equal(t.b.alarm().kind, 'unstable');
  await t.clock.advance(1600);
  assert.equal(t.b.alarm().kind, 'lost');
  assert.equal(t.r.phase, 'paused');
});

test('a lap that may have been missed waits for the Race Director: Add the missed lap gives a lap, a slow lap changes nothing', async () => {
  const t = rig();
  await t.connect();
  await t.start();
  await t.clock.advance(20000);
  t.sim.skipReports(1, 5); // (the round-robin leaves car 1 out for 9 s: one of its crossings is lost, as around a link drop)
  await t.clock.advance(20000);
  const m = t.b.missed();
  assert.equal(m.length, 1, 'one lap asked about');
  assert.equal(m[0].i, 0);
  assert.deepEqual(t.r.doubts, [[0, m[0].lap]], 'the race knows it is in doubt: no estimated deslot');
  const card = t.b.card();
  assert.match(card, /Anna, lap \d+ took 1[0-9]\.\d\d s \(usually 6\.0 s\): a lap may be missing\./);
  assert.match(card, /Add the missed lap/);
  assert.match(card, /It was a slow lap/);
  assert.equal((t.cars[0]!.dev as any).missed, m[0].lap, 'the "missed lap?" flag on the car'); // any: car.dev, set by the binding
  assert.equal(t.r.adjust.length, 0, 'nothing changes the count until the Race Director decides');
  assert.equal(t.b.act('missedAdd', m[0].id), true);
  assert.deepEqual(t.r.adjust, [[0, { laps: 1 }]]);
  assert.equal(t.b.missed().length, 0);
  assert.equal((t.cars[0]!.dev as any).missed, undefined, 'the flag goes'); // any: car.dev
  t.sim.skipReports(2, 6);
  await t.clock.advance(20000);
  const n = t.b.missed();
  assert.equal(n.length, 1);
  assert.equal(t.b.act('missedSlow', n[0].id), true);
  assert.equal(t.r.adjust.length, 1, 'a slow lap: no lap given');
});

test('the pit zone: a car that stops after the line is in the pits until the second sensor', async () => {
  const t = rig();
  await t.connect();
  await t.start();
  await t.clock.advance(5000);
  t.sim.pitStop(1, 6000);
  await t.clock.advance(15000);
  assert.deepEqual(
    t.r.pits.filter(([i]) => i === 0),
    [
      [0, true],
      [0, false]
    ]
  );
  assert.deepEqual(
    t.r.stands.filter(([i]) => i === 0),
    [
      [0, true],
      [0, false]
    ]
  );
});

test('the pit lane around the powerbase: a pass of the second sensor alone is a whole pit stop (pitPass), then the lap', async () => {
  const t = rig({ pit: 'around', cars: [{ lapMs: 6000 }] });
  await t.connect();
  await t.start();
  await t.clock.advance(10000);
  t.sim.pitLane(1);
  await t.clock.advance(9000);
  assert.equal(t.link.laps.options.pit, 'around');
  assert.ok(
    t.r.logs.some(([k]) => k === 'arc-pit-lap'),
    'a lap through the pit lane'
  );
  assert.deepEqual(t.r.pits, [], 'no pit entry and exit at one instant');
  assert.equal(t.r.passes.length, 1);
  assert.ok(t.cars[0]!.laps.length > t.r.passes[0]![1], 'the stop first, then the lap that is its pit lap');
  await t.clock.advance(4000);
  assert.ok(
    t.cars[0]!.laps.length >= t.sim.trueLaps[0] - 2,
    `every lap counted, the pit lap too: ${t.cars[0]!.laps.length} of ${t.sim.trueLaps[0]}`
  );
});

test('a lap that may hold a missed crossing is no estimated deslot: no damage and no penalty; Add gives the lap only, a slow lap counts the deslot', () => {
  const E = require('../renderer/engine.js'),
    Dm = require('../renderer/damage.js'),
    PR = require('../renderer/penaltyrules.js'),
    PEN = { name: 'P', types: [], deslotLimit: 'on', deslotFree: 0, deslotPenPoints: 1 };
  const mk = () => {
    const R = E.createRace({
      type: 'race',
      laps: 50,
      deviceLaps: true,
      deslotMs: 10000,
      damage: Dm.clean(Dm.defaults(), 10),
      penalty: E.penaltyConfig(PEN),
      pr: PR.options({ penalty: PEN, setup: {}, device: 'arcpro' }),
      entries: [{ lane: 0, driverName: 'A' }]
    });
    R.start(0);
    R.cross(0, 0);
    for (let k = 1; k <= 3; k++) R.cross(0, k * 6000, { measuredMs: 6000 });
    return R;
  };
  const plain = mk();
  plain.cross(0, 30000, { measuredMs: 12000 });
  assert.ok(plain.cars[0].dmg > 0, 'a slow lap without the flag: an estimated deslot, as before');
  const R = mk();
  assert.equal(R.cross(0, 30000, { measuredMs: 12000, doubt: true }), true, 'counted');
  assert.equal(R.cars[0].dmg, 0, 'flagged: no damage');
  assert.equal(R.cars[0].points, 0);
  assert.equal(R.slowLap(0, 3, 31000), true, 'it was a slow lap: the deslot now');
  assert.equal(R.cars[0].dmg, plain.cars[0].dmg);
  assert.equal(R.cars[0].points, plain.cars[0].points);
  assert.equal(R.slowLap(0, 3, 31000), false, 'once');
});

test('a session that takes no car that joins: the other car IDs stand while it runs, said once in the race log', async () => {
  const cars = [{ lapMs: 6000 }, { lapMs: 6400, lane: 2 }, { lapMs: 6200 }];
  const t = rig({ cars, joins: false });
  await t.connect();
  await t.start();
  const powers = () => Array.from(t.sim.writes[t.sim.writes.length - 1].slice(1, 7)).map((v: unknown) => Number(v) & 63);
  assert.deepEqual(powers().slice(0, 3), [63, 63, 0], 'car ID 3 stands');
  await t.clock.advance(10000);
  assert.deepEqual(
    t.r.logs.filter(l => l[0] === 'arc-outside').map(l => l[2].car),
    [3]
  );
  assert.equal(t.r.notices.length, 0, 'no alarm');
  // the next heat has car ID 3
  t.set('between');
  t.cars[0]!.lane = 2;
  await t.start();
  assert.deepEqual(powers().slice(0, 3), [0, 63, 63]);
  const j = rig({ cars, joins: true });
  await j.connect();
  await j.start();
  assert.equal(Number(j.sim.writes[j.sim.writes.length - 1][3]) & 63, 63, 'a session with joining cars: it drives');
});

test('the pit zone: a slow pass serves a drive-through; without one it is a lap as any; the driver is told how when it is given', async () => {
  const t = rig();
  await t.connect();
  await t.start();
  await t.clock.advance(5000);
  t.sim.pitStop(1, 1500);
  await t.clock.advance(12000);
  assert.deepEqual(t.r.pits, [], 'nothing to serve: no pit visit');
  t.cars[0]!.pending = [{ kind: 'drivethrough', name: 'Drive-through' }];
  t.set('running');
  t.set('running');
  const said = t.r.notices.filter(n => /drive-through/.test(n));
  assert.equal(said.length, 1);
  assert.match(said[0]!, /Anna, drive-through: cross the line, brake, and take at least 1 second to the second sensor\./);
  await t.clock.advance(13000);
  assert.deepEqual(t.r.pits, [], 'passed at race speed: not served');
  t.sim.pitStop(1, 1500);
  await t.clock.advance(12000);
  assert.deepEqual(
    t.r.pits,
    [
      [0, true],
      [0, false]
    ],
    'rolled through in 1.5 s'
  );
});

test('the track power off while the race runs: every car stands, the base clock runs on and the lap keeps its whole time', async () => {
  const t = rig({ cars: [{ lapMs: 6000 }] });
  await t.connect();
  await t.start();
  await t.clock.advance(14000);
  const n = t.cars[0]!.laps.length,
    before = t.sim.writes.length;
  t.b.power(false);
  await t.clock.advance(4000);
  assert.deepEqual([...new Set(states(t.sim).slice(before))], [3], 'state 3, never 4 (the clock would stand)');
  assert.deepEqual(Array.from(t.sim.writes[t.sim.writes.length - 1].slice(1, 7)), [0, 0, 0, 0, 0, 0]);
  assert.equal(t.sim.anyCarMoving(), false);
  t.b.power(true);
  await t.clock.advance(9000);
  const lap = t.cars[0]!.laps[n]!;
  assert.ok(lap > 9500 && lap < 10700, `the lap across it: its 6 s and the 4 s it stood, ${lap}`);
  t.b.power(false);
  t.set('running', 'red');
  await t.clock.advance(500);
  assert.equal(t.sim.currentState, 4, 'a red flag pauses the clock, as before');
});

test('a session without start lights (Time Tokens) starts from a zeroed clock: no lap of the last session, no "missed lap?"', async () => {
  const t = rig();
  await t.connect();
  await t.start();
  await t.clock.advance(20000);
  t.set('finished');
  await t.clock.advance(60000); // (the break)
  t.cars.forEach(c => Object.assign(c, { laps: [], started: false }));
  const before = t.sim.writes.length;
  t.set('running'); // (Start: at once)
  t.set('running');
  await t.clock.advance(300);
  const st = states(t.sim).slice(before);
  assert.equal(st[0], 1, 'the clock zeroed');
  assert.ok(st.includes(3));
  await t.clock.advance(15000);
  assert.equal(t.b.missed().length, 0);
  assert.ok(t.cars[0]!.laps.length >= 1 && t.cars[0]!.laps.every(ms => ms < 7000), JSON.stringify(t.cars[0]!.laps));
});
