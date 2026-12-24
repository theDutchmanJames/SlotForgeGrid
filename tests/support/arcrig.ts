'use strict';
// A race as the race screen runs it (race.ts) for the Scalextric Pro (ARC Pro) tests: the real engine (engine.ts) and the device's race binding
// (arcrace.ts) with the real link on the virtual powerbase, in virtual time (arcclock.ts).
type Rec = Record<string, any>; // any: the modules, the engine and its cars, read by name
const g = globalThis as Rec;
g.state = g.state || { settings: {} };
g.Hardware = g.Hardware || require('../../renderer/hardware.js');
const assert = require('node:assert/strict');
const { fakeClock } = require('./arcclock.js');
const { createSim } = require('../../renderer/arcsim.js');
const { createLink } = require('../../renderer/arclink.js');
const R = require('../../renderer/arcrace.js'),
  E = require('../../renderer/engine.js'),
  F = require('../../renderer/devicefacts.js'),
  FD = require('../../renderer/fueldrive.js'),
  PR = require('../../renderer/penaltyrules.js'),
  CC = require('../../renderer/carcontrol.js');

/** a penalty system with one special penalty: slowed to 60 % for 2 laps */
const PEN = { name: 'P', types: [{ name: 'Slow', points: 0, effect: 'slow', amount: 2, pct: 60 }] };
type Opt = {
  /** the cars on the virtual powerbase (arcsim.ts), car ID 1 first */
  cars?: (Rec | undefined)[];
  setup?: Rec;
  /** more of the engine's settings */
  cfg?: Rec;
  pit?: string;
  names?: string[];
  trapM?: number | null;
  curves?: boolean;
  /** where the second sensor is after the line, as a share of the lap */
  sensor2?: number;
};
async function race(o: Opt = {}): Promise<Rec> {
  const clock = fakeClock(),
    sim = createSim({
      clock,
      cars: o.cars || [{ lapMs: 6000 }, { lapMs: 6400, lane: 2 }],
      ...(o.sensor2 ? { sensor2Fraction: o.sensor2 } : {})
    }),
    link = createLink(sim, { clock, ...(o.curves === undefined ? {} : { curves: () => o.curves }) }),
    setup: Rec = { sessionType: 'race', ...o.setup },
    pit = o.pit || 'brake';
  // (the pit lane is the device page's: the list reads it through the device)
  g.Devices = { get: () => ({ facts: () => F.LIST.arcpro({ setup, options: { pit } }) }) };
  const facts = F.of('arcpro', setup);
  const eng: Rec = E.createRace({
    type: 'race',
    laps: 200,
    device: 'arcpro',
    deviceLaps: true,
    devicePit: facts.pit,
    deviceStand: facts.pitStand !== 'none',
    speedFx: CC.speedFx(setup, 'arcpro'),
    fuelThrottle: F.use(facts, 'fuelTrigger') && setup.fuelThrottle !== 'off',
    grip: FD.raceConfig(setup, 'arcpro'),
    penalty: PR.penaltyOn(E.penaltyConfig(PEN), 'arcpro'),
    pr: PR.options({ penalty: PEN, setup, device: 'arcpro' }),
    skipFirst: true,
    entries: (o.names || ['Anna', 'Ben']).map((driverName, lane) => ({ lane, driverId: 'd' + lane, driverName, address: lane + 1 })),
    ...o.cfg
  });
  const r: Rec = { phase: 'ready', clock, sim, link, eng, setup, notices: [], calls: [], logs: [] };
  const now = () => clock.now();
  const ctx: Rec = {
    eng: () => eng,
    phase: () => r.phase,
    flag: () => eng.flag,
    lights: () => 0,
    setup,
    slotIndex: (l: number) => eng.cars.findIndex((c: Rec) => c.lane === l),
    addressIndex: (a: number) => eng.cars.findIndex((c: Rec) => c.address === a),
    minLapMs: () => 0,
    trapM: () => o.trapM ?? null,
    crossCar: (i: number, at = now(), _held = false, m?: Rec) => {
      if (r.phase === 'running') eng.cross(i, Math.min(at, now()), m);
    },
    pitEdge: (i: number, on: boolean, at: number) => {
      const t = Math.min(at, now());
      eng.ledgerPit(i, on, t);
      eng.pitSensor(i, on, t);
      if (on) eng.block(i, t, true);
      else eng.unblock(i, t);
    },
    pitStand: (i: number, on: boolean, at: number) => eng.ledgerStand(i, on, Math.min(at, now())),
    pitPass: (i: number, at: number) => eng.pitPass(i, Math.min(at, now())),
    jumpStart: (i: number) => eng.jumpStart(i, now()),
    refuelEnd: (i: number) => eng.refuelEnd(i, now(), 'button'),
    pushCharge: (i: number) => eng.pushCharge(i, now()),
    trackcall: (i: number) => r.calls.push(i),
    timingFault: () => {},
    notice: (t: string) => r.notices.push(t),
    log: (k: string, i: number, d: Rec) => {
      r.logs.push([k, i, d]);
      eng.logEvent(k, i, now(), d);
    },
    now,
    actions: { pause: () => r.pause(), red: () => r.red() },
    ghost: null
  };
  r.sync = () => r.b.sync();
  r.pause = () => {
    if (eng.status === 'running') eng.pause(now());
    else eng.resume(now());
    r.phase = eng.status;
    r.sync();
  };
  r.red = () => {
    eng.setFlag('red', now());
    r.phase = 'paused';
    r.sync();
  };
  r.yellow = () => {
    eng.setFlag('yellow', now());
    r.sync();
  };
  /** the lights, for ms (also those of a restart after a red flag) */
  r.lights = async (ms = 3000) => {
    r.phase = 'countdown';
    r.sync();
    await clock.advance(ms);
  };
  r.green = async () => {
    if (eng.status === 'paused') eng.resume(now());
    else eng.start(now());
    r.phase = 'running';
    r.sync();
    await clock.advance(200);
  };
  r.go = async () => {
    await r.lights();
    await r.green();
  };
  /** the race runs for ms (or until until()): its clock ticks and the binding follows, as race.ts update() does */
  r.run = async (ms: number, until?: () => boolean) => {
    for (let t = 0; t < ms; t += 100) {
      await clock.advance(100);
      if (r.phase === 'running') eng.tick(now());
      r.sync();
      if (until && until()) return true;
    }
    return !until;
  };
  /** what the powerbase was last sent for car ID n: its power, and whether Grid drives it */
  r.power = (n: number) => sim.writes.at(-1)[n] & 63;
  r.driven = (n: number) => (sim.writes.at(-1)[n] & 128) !== 0;
  r.kinds = (k: string) => r.logs.filter((l: unknown[]) => l[0] === k);
  const p = link.connect();
  await clock.advance(1000);
  assert.equal(await p, true);
  r.b = R.bind(link, ctx, { pit: () => pit });
  return r;
}
module.exports = { race, PEN };
