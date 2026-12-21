'use strict';
// The race systems together: one race on the virtual oXigen dongle (OxigenSim with its drivers, through the real binding) and one on the
// virtual Carrera Control Unit (CarreraSim with Check Lanes, through the real binding), each with every system on at once: damage and
// penalties from the device, weather that turns wet and clears, tyres, fuel from the trigger, failures, the Safety Car, Balance of Power, a
// class, a rookie, endurance swaps and Push & Save. What the three builders made separately has to work as one:
//   - a pit stop with a repair, a refuel, a tyre change and a swap is one hold (the shared hold API, pithold.ts), released when all are done
//   - a wet rookie's deslot costs a quarter of its points (wet × 0.5, rookie × 0.5, each once) and the free deslots combine (3 × 1.5 + 2)
//   - a place gained under the Safety Car is penalised once (its own package), under a plain yellow once (the yellow rule)
//   - the speed and brake the dongle gets are the lowest of every source
//   - crash recovery brings it all back exactly
const test = require('node:test');
const assert = require('node:assert/strict');
const RE = require('../renderer/engine.js');
const IL = require('../renderer/incidentledger.js');
const Dm = require('../renderer/damage.js');
const Fl = require('../renderer/failures.js');
const PR = require('../renderer/penaltyrules.js');
const PH = require('../renderer/pithold.js');
const CC = require('../renderer/carcontrol.js');
const W = require('../renderer/weather.js');
const Tw = require('../renderer/tyrewear.js');
const FD = require('../renderer/fueldrive.js');
const Sc = require('../renderer/safetycar.js');
const B = require('../renderer/bop.js');
const MC = require('../renderer/multiclass.js');
const Rk = require('../renderer/rookie.js');
const En = require('../renderer/endurance.js');
const Ps = require('../renderer/pushsave.js');
const OL = require('../renderer/oxigenlink.js');
const OP = require('../renderer/oxigenprotocol.js');
const OS = require('../renderer/oxigensim.js');
const CP = require('../renderer/carreraprotocol.js');
const CS = require('../renderer/carrerasim.js');
const CR = require('../renderer/carrerarace.js');
const St = require('../renderer/sectortimes.js');

type Rec = Record<string, any>; // any: the races, cars and stand-ins of these tests, read back by name
const ev = (R: Rec, type: string, car?: number) => R.events.filter((e: Rec) => e.type === type && (car === undefined || e.car === car));
const CLUB = CC.levelEntry('club'),
  ROOKIE = CC.levelEntry('rookie');
// the penalty system: the deslot limit (3 free, then 2 points), no repeat offender (so the deslots below stay a test of the limit)
const PEN = { name: 'Points', ruleMode: 'custom', rules: [], deslotFree: 3, deslotPenPoints: 2, repeatCount: 0 };
const roster = [
  { id: 'a', name: 'Sanne', ccLevel: CLUB },
  { id: 'b', name: 'Thijs', ccLevel: ROOKIE }
];

/** every system of a race on `device`, as race.ts gives the engine (the setup's choices: the defaults of each system) */
function systems(device: 'oxigen' | 'carrera', setup: Rec) {
  const sc = Sc.clean({ name: 'SC' });
  return {
    device,
    damage: Dm.clean({ ...Dm.defaults(), failuresOn: 'on', failChance: 'fixed', failWarn: 'off', failures: Fl.DEFAULT_FAILURES }, 25),
    rnd: () => 0.99, // (no failure by chance: the one below is given)
    penalty: RE.penaltyConfig(PEN),
    pr: PR.options({ penalty: PEN, setup, device }),
    weather: W.clean({ startMode: 'director' }, 1),
    tyrewear: Tw.clean({ ...Tw.defaults(), changeSeconds: 6 }, { laneLen: [], disp: 'm' }),
    fuel: RE.fuelConfig({}, { tank: 100, perLap: 3, rate: 5, empty: 'warn' }, null),
    grip: FD.raceConfig(setup, device),
    fuelThrottle: device === 'oxigen',
    speedFx: CC.speedFx(setup, device),
    safetycar: sc,
    scAuto: Sc.autoConfig(setup, sc),
    bop: B.deviceVia(B.engineConfig({}), {}, device === 'oxigen'),
    multiclass: MC.clean({
      classes: [
        { id: 'gt3', name: 'GT3', speed: 92, brake: 90, pit: 40, cu: 12 },
        { id: 'lmp', name: 'LMP', speed: 100, brake: 100, pit: 40 }
      ]
    }),
    rookie: Rk.config({ rookie: 'on' }),
    endurance: En.clean({ sessionType: 'endurance', swapUnit: 'laps', swapEvery: 4, swapSeconds: 3, swapConfirm: 'sensor' }),
    pushsave: { ...Ps.clean({ mode: 'median' }), ...Ps.policyFromSettings({}) }
  };
}
const ENTRIES = [
  { lane: 0, driverId: 'a', driverName: 'Sanne', teamId: 'T', teamName: 'Polder', roster, ccLevel: CLUB, raceClass: 'gt3', tyre: 'S' },
  { lane: 1, driverId: 'r', driverName: 'Rook', ccLevel: ROOKIE, raceClass: 'lmp', tyre: 'S' },
  { lane: 2, driverId: 'c', driverName: 'Club', ccLevel: CLUB, raceClass: 'lmp', tyre: 'S' }
];

/** a snapshot as it should come back: a restored race waits paused (status, pausedAt, resumes, resumed are the restore's own) */
function settled(snap: Rec) {
  const o = JSON.parse(JSON.stringify(snap));
  for (const k of ['status', 'pausedAt', 'resumes']) delete o[k];
  for (const c of o.cars || []) delete c.resumed;
  return o;
}
const diff = (p: string, u: any, v: any): string[] =>
  // any: two JSON values compared, key by key
  JSON.stringify(u) === JSON.stringify(v)
    ? []
    : u && v && typeof u === 'object' && typeof v === 'object'
      ? [...new Set([...Object.keys(u), ...Object.keys(v)])].flatMap(k => diff(p + '.' + k, u[k], v[k]))
      : [`${p}: ${JSON.stringify(u)} / ${JSON.stringify(v)}`];

// ---- the virtual oXigen dongle, its drivers driving (OxigenSim drive), the real binding ----
function oxRace() {
  let t = 0;
  const sim = OS.createSim({
    cars: [
      { id: 1, lapMs: 5200, noise: 0 },
      { id: 2, lapMs: 5600, noise: 0 },
      { id: 3, lapMs: 6000, noise: 0 }
    ],
    drive: true,
    now: () => t,
    random: (() => {
      let s = 7;
      return () => (s = (s * 16807) % 2147483647) / 2147483647;
    })()
  });
  const trackers = new OP.CarTrackers(),
    listeners = new Set<(e: Rec) => void>(),
    cmds: [number, string, number][] = [];
  const link: Rec = {
    connected: true,
    synced: true,
    version: { major: 4, minor: 15, text: '4.15' },
    tx: { race: 'stop' },
    on: (cb: (e: Rec) => void) => (listeners.add(cb), () => listeners.delete(cb)),
    onStatus: () => () => {},
    setState(tx: Rec) {
      link.tx = { ...link.tx, ...tx };
      trackers.setRaceState(link.tx.race);
      sim.write(OP.encodeTx(link.tx));
      return true;
    },
    carCommand: (id: number, code: string, v: number) => (cmds.push([id, code, v]), true),
    globalCommand: () => true,
    cars: () =>
      [...trackers.cars.values()].map((tr: Rec) => {
        const s = tr.status();
        return {
          id: s.id,
          online: !s.offline && s.lastSeenAt !== null,
          laps: s.laps,
          inPit: s.inPit,
          onTrack: s.onTrack,
          batteryLow: s.batteryLow,
          lastSeenAt: s.lastSeenAt,
          power: s.power,
          reset: !!s.reset
        };
      })
  };
  sim.onData((bytes: Uint8Array) => {
    for (const e of trackers.push(OP.decodeRecord(bytes), t)) listeners.forEach(f => f(e));
  });
  const setup = { carControl: 'on', ccLevels: 'on', yellowPass: 'points' };
  const cfg = {
    type: 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    deviceLaps: true,
    deviceDeslots: true,
    deviceStand: true,
    deslotMs: 25000,
    ...systems('oxigen', setup),
    entries: ENTRIES.map(e => ({ ...e }))
  };
  const R = RE.createRace(cfg);
  const ctx = {
    eng: () => R,
    phase: () => R.status,
    flag: () => R.flag,
    lights: () => 0,
    setup,
    slotIndex: (slot: number) => R.cars.findIndex((c: Rec) => c.lane === slot),
    addressIndex: () => -1,
    minLapMs: () => 0,
    crossCar: (i: number, at: number | undefined, _h: boolean, x?: Rec) => (R.status === 'running' ? R.cross(i, at ?? t, x) : false),
    deslot: (i: number, at: number, off = true) => (off ? R.deslot(i, at) : R.deslotEnd(i, at)),
    pitStand: (i: number, on: boolean, at: number) => R.ledgerStand(i, on, at),
    pitEdge: (i: number, inPit: boolean, at: number) => {
      R.ledgerPit(i, inPit, at);
      if (inPit) R.block(i, at, true);
      else R.unblock(i, at);
    },
    refuelEnd: (i: number) => R.refuelEnd(i, t, 'button'),
    pushCharge: (i: number) => (typeof R.pushCharge === 'function' ? R.pushCharge(i, t) : true),
    trackcall() {},
    timingFault() {},
    notice() {},
    log: (kind: string, i: number, d: Rec) => R.logEvent(kind, i, t, d),
    actions: {},
    now: () => t
  };
  const b = OL.bindRace(link, ctx, () => ({}), { resendMs: 0, rulesMs: 0, now: () => t });
  sim.write(OP.encodeTx({ race: 'free' }));
  sim.write(OP.encodeTx({ race: 'stop' }));
  const run = (ms: number, each?: () => void) => {
    for (const end = t + ms; t < end;) {
      t += 10;
      sim.tick(t);
      if (t % 100 === 0) {
        R.tick(t);
        b.sync();
        if (each) each();
      }
      if (t % 250 === 0) b.tick(t);
    }
  };
  const last = (id: number, code: string) => {
    for (let k = cmds.length - 1; k >= 0; k--) if (cmds[k][0] === id && cmds[k][1] === code) return cmds[k][2];
    return code === 'minSpeed' ? 0 : 255;
  };
  return {
    sim,
    R,
    b,
    cfg,
    cmds,
    last,
    run,
    get t() {
      return t;
    },
    start() {
      R.start(t);
      b.sync();
    }
  };
}

test('oXigen, every system on: one hold for the whole stop, a wet rookie deslot, one yellow-pass rule, the lowest speed, crash recovery', () => {
  const x = oxRace();
  const { R } = x;
  const [a, rk, club] = R.cars;
  x.start();
  assert.ok(R.safetyCar && R.weather && R.tyrewear && R.damage && R.failures && R.penalty && R.bop && R.pushSave, 'every system is on');
  assert.equal(a.classCap.name, 'GT3');
  assert.ok(rk.rook && !a.rook && !club.rook, 'the rookie is protected');
  x.run(30000);
  assert.ok(rk.laps.length >= 4 && club.laps.length >= 4, 'the cars drive');
  assert.ok(a.fuel < 100, 'the fuel follows the trigger: ' + a.fuel);

  // ---- the speed and brake the dongle gets are the lowest source ----
  R.bopSet(2, -10, x.t); // (Balance of Power hinders the Club car)
  R.addDamage(2, 6, x.t); // (Medium damage: 88 %, brake 90)
  R.giveFailure(0, 0, x.t); // (a failure of the list for the GT3)
  R.wxSet('wet', x.t); // (the rain: slicks 78 %, brake 55)
  x.run(1500);
  for (const [i, c] of [
    [0, a],
    [1, rk],
    [2, club]
  ] as [number, Rec][]) {
    const l = c.ccLimit;
    assert.ok(l && l.why.length >= 2, `car ${i + 1}: several sources at once (${l && l.why.map((w: Rec) => w.src).join()})`);
    const low = Math.min(...l.why.map((w: Rec) => w.pct));
    assert.equal(l.pct, low, `car ${i + 1}: the lowest source wins`);
    assert.equal(x.last(i + 1, 'maxSpeed'), CC.speedValue(low), `car ${i + 1}: the dongle gets the lowest top speed`);
    const br = CC.brakeOf(c, CC.options({ carControl: 'on', ccLevels: 'on' }, R.bop), { wet: true });
    assert.equal(x.last(i + 1, 'brake'), CC.speedValue(br.pct), `car ${i + 1}: the dongle gets the lowest brake`);
    assert.equal(new Set(l.why.map((w: Rec) => w.src)).size, l.why.length, `car ${i + 1}: each source once (no weather twice)`);
  }
  assert.ok(club.ccLimit.why.some((w: Rec) => w.src === 'damage') && club.ccLimit.why.some((w: Rec) => w.src === 'weather'));
  assert.ok(rk.ccLimit.why.some((w: Rec) => w.src === 'rookie'));

  // ---- a wet rookie deslot: points × 0.25, and the free deslots ----
  assert.deepEqual(R.deslotRules(1), { points: 0.25, freeX: 1.5, freePlus: 2 }, 'wet × rookie');
  assert.deepEqual(R.deslotRules(2), { points: 0.5, freeX: 1.5, freePlus: 0 }, 'wet only');
  const dm0 = rk.dmg,
    rest0 = rk.wxRest || 0;
  const deslot = (id: number, ms: number) => {
    x.sim.deslot(id);
    x.run(ms);
    x.sim.deslot(id, false);
    x.run(1500);
  };
  deslot(2, 4000); // (a crash: 2 points by the time off × 0.25 = 0.5)
  assert.equal(rk.dmg, dm0 + Math.floor(rest0 + 0.5), 'half a point waits on the car');
  deslot(2, 4000);
  assert.equal(rk.dmg - dm0, Math.floor(rest0 + 1), 'two wet rookie crashes: one point (4 × 0.25)');
  const n0 = IL.deslotsSince(rk).length;
  for (let k = 0; k < 10 && IL.deslotsSince(rk).length < 6; k++) deslot(2, 500);
  assert.equal(IL.deslotsSince(rk).length, 6);
  assert.equal(ev(R, 'deslotlimit', 1).length, 0, `6 deslots: still free (3 × 1.5 + 2 = 6.5), from ${n0}`);
  deslot(2, 500);
  const lim = ev(R, 'deslotlimit', 1);
  assert.equal(lim.length, 1, 'the 7th costs');
  assert.equal(lim[0].free, 6.5);
  assert.equal(lim[0].points, 2);

  // ---- the weather clears: the factors are 1 again ----
  R.wxSet('clearing', x.t);
  x.run(500);
  assert.deepEqual(R.deslotRules(1), { points: 0.5, freeX: 1, freePlus: 2 }, 'not wet: the rookie factor only');
  R.wxSet('dry', x.t);
  R.clearFailure(0, x.t);

  // ---- one pit stop: a repair, a refuel, tyres and a swap are one hold, released when all are done ----
  for (let n = 0; n < 200 && !['due', 'overdue'].includes((R.enLook(0, x.t) as Rec).state); n++) x.run(500);
  assert.ok(['due', 'overdue'].includes((R.enLook(0, x.t) as Rec).state), 'the swap is due');
  R.addDamage(0, 3, x.t); // (Light damage: a 10 s repair)
  assert.ok(a.fuel < 95, 'room in the tank: ' + a.fuel);
  x.sim.pit(1);
  x.run(1200);
  x.sim.throttle(1, 0); // (the driver stops in the pit lane)
  const stoodAt = x.t;
  let maxKeys: string[] = [],
    zeroSources = 0,
    moved = false,
    releasedAt: number | null = null;
  const watch = () => {
    const keys = PH.heldBy(a);
    if (keys.length > maxKeys.length) maxKeys = keys;
    if (a.ccLimit) zeroSources = Math.max(zeroSources, a.ccLimit.why.filter((w: Rec) => w.pct === 0).length);
    if (keys.length && x.last(1, 'maxSpeed') !== 0 && x.t - stoodAt > 600) moved = true;
    if (!keys.length && releasedAt === null && x.t - stoodAt > 600) releasedAt = x.t;
  };
  x.run(800, watch);
  assert.ok(a.pit, 'the stop started at the standstill');
  assert.deepEqual(PH.heldBy(a).sort(), ['refuel', 'repair', 'swap', 'tyres'], 'every kind of work holds under its own key');
  // (review DP4) the device's work hold takes up each kind of work of the stop, once: the repair and the tyre change, each logged once
  const wh = ev(R, 'workhold', 0).filter((e: Rec) => e.t >= stoodAt - 2000);
  assert.ok(
    wh.some((e: Rec) => /Repair/.test(e.label)) && wh.some((e: Rec) => /Tyre change/.test(e.label)),
    wh.map((e: Rec) => e.label).join(' | ')
  );
  assert.equal(
    wh
      .map((e: Rec) => e.label)
      .join(', ')
      .match(/Tyre change/g)!.length,
    1,
    'the tyres held once'
  );
  x.sim.car(1).power = undefined; // (the driver pulls the trigger: the hold keeps the car still)
  snapDuring = JSON.parse(JSON.stringify(R.snapshot(x.t)));
  const snapT = x.t,
    atSnap = JSON.parse(JSON.stringify({ rest: rk.wxRest, rook: rk.rook, holds: a.holds }));
  x.run(30000, watch);
  assert.equal(zeroSources, 1, 'one hold (car control: a single 0 % source) however many kinds of work');
  assert.equal(moved, false, 'held without a gap until the last work was done');
  assert.ok(releasedAt !== null, 'released');
  const fullAt = ev(R, 'refuelfull', 0).pop(),
    repaired = ev(R, 'repaired', 0).pop(),
    swapped = ev(R, 'swapdone', 0).pop(),
    tyred = ev(R, 'tyrechange', 0).pop() || ev(R, 'tyres', 0).pop();
  assert.ok(fullAt && repaired && swapped, 'the refuel, the repair and the swap are done');
  const lastDone = Math.max(fullAt.t, repaired.t, swapped.t, tyred ? tyred.t : 0);
  assert.ok(releasedAt! >= lastDone && releasedAt! - lastDone <= 200, `released with the last work (${releasedAt! - lastDone} ms after)`);
  assert.equal(ev(R, 'workheld', 0).length, 1, 'the end of the hold is logged once');
  assert.notEqual(x.last(1, 'maxSpeed'), 0, 'its speed back');
  assert.equal(a.driverId, 'b', 'the rookie took over');
  assert.equal(a.dmg, 0, 'repaired');
  x.sim.pit(1, false);
  x.run(3000);
  assert.equal(ev(R, 'repairearly').length + ev(R, 'leftearly').length, 0, '"left early" cannot happen');

  // ---- crash recovery: the snapshot taken during the stop comes back exactly, and the holds end as they would have ----
  const R2 = RE.createRace(x.cfg);
  assert.equal(R2.restore(snapDuring), true);
  assert.deepEqual(diff('', settled(R2.snapshot(snapT)), settled(snapDuring)), [], 'the same race, exactly');
  assert.ok(R2.cars[0].holds && R2.cars[0].holds.repair && R2.cars[0].holds.refuel, 'the holds of the stop');
  assert.deepEqual(R2.cars[0].holds, atSnap.holds, 'the holds, as they were');
  const left = PH.left(R2.cars[0], 'repair', snapT);
  R2.resume(500000);
  assert.equal(PH.left(R2.cars[0], 'repair', 500000), left, 'the pause is not part of a hold');
  assert.equal(R2.cars[1].wxRest, atSnap.rest, 'the part of a point a wet deslot left over');
  assert.deepEqual(R2.cars[1].rook, atSnap.rook, 'the rookie state');

  // ---- a place gained under the Safety Car is penalised once; under a plain yellow once ----
  R.setFlag('yellow', x.t); // (the Race Director's yellow: the Safety Car)
  assert.equal(R.scOut(), true);
  x.sim.car(3).lapMs = 2600; // (the Club car, behind, now laps much faster: it passes at the line)
  const ev0 = R.events.length;
  for (let n = 0; n < 120 && !ev(R, 'scpass').length; n++) x.run(500);
  const sc = ev(R, 'scpass');
  assert.ok(sc.length >= 1, 'a place gained under the Safety Car');
  assert.equal(ev(R, 'yellowpass').length, 0, 'not judged twice: the yellow rule leaves it to the Safety Car');
  // (the points each place cost, as the penalty log has them: one penalty for each scpass, none from the yellow rule)
  const pens = (why: string) => R.events.slice(ev0).filter((e: Rec) => e.type === 'penalty' && e.why === why);
  assert.ok(
    sc.every((e: Rec) => e.points === 2),
    'the package: 2 points a place'
  );
  assert.equal(pens('scpass').length, sc.length, 'each place costs its points once');
  assert.equal(pens('yellowpass').length, 0);
  R.scDown(x.t); // ("Only a yellow")
  assert.equal(R.scOut(), false);
  const sc1 = ev(R, 'scpass').length;
  x.sim.car(3).lapMs = 9000; // (the Club car now crawls: the others pass it by far more than the 0.3 s the dongle can tell apart)
  for (let n = 0; n < 160 && !ev(R, 'yellowpass').length; n++) x.run(500);
  assert.ok(ev(R, 'yellowpass').length >= 1, 'a place gained under a plain yellow: the yellow rule');
  assert.equal(ev(R, 'scpass').length, sc1, 'and not the Safety Car');
  assert.equal(pens('yellowpass').length, ev(R, 'yellowpass').filter((e: Rec) => e.points > 0).length, 'once each');
  x.b.off();
});
let snapDuring: Rec = {};

// ---- the virtual Carrera Control Unit with Check Lanes, host-throttle holds, the real binding ----
function cuRace() {
  let t = 1000;
  const sim = CS.createSim({
    now: () => t,
    random: () => 0.5,
    checkLanes: 2,
    pitMs: 9000,
    cars: [
      { address: 1, lapMs: 6000, noise: 0 },
      { address: 2, lapMs: 6600, noise: 0 },
      { address: 3, lapMs: 7200, noise: 0 }
    ]
  });
  const framer = CP.createFramer('serial'),
    events = new CP.EventTracker(),
    evs = new Set<(e: Rec) => void>(),
    sent: Rec[] = [];
  const link: Rec = {
    connected: true,
    lost: false,
    gap: null,
    versionInfo: CP.versionInfo('5339'),
    status: { start: 0, mode: 0, fuel: [15, 15, 15, 15, 15, 15, 0, 0], pitMask: 0 },
    on: (f: (e: Rec) => void) => (evs.add(f), () => evs.delete(f)),
    onStatus: () => () => {},
    send: (cmd: Rec) => (sent.push(cmd), Promise.resolve(true)),
    emit: (e: Rec) => evs.forEach(f => f(e))
  };
  const setup = { carControl: 'on', cuHold: 'on', cuSlow: 'on' };
  const cfg = {
    type: 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    deviceLaps: true,
    deviceStand: true,
    deslotMs: 25000,
    ...systems('carrera', setup),
    entries: ENTRIES.map(e => ({ ...e }))
  };
  const R = RE.createRace(cfg);
  let tracker: Rec | null = null;
  const ctx = {
    eng: () => R,
    phase: () => R.status,
    flag: () => R.flag,
    lights: () => 0,
    setup,
    slotIndex: (slot: number) => R.cars.findIndex((c: Rec) => c.lane === slot),
    addressIndex: () => -1,
    crossCar: (i: number, at: number | undefined, _h: boolean, x?: Rec) => (R.status === 'running' ? R.cross(i, at ?? t, x) : false),
    sectorCross: (i: number, sector: number, at: number, x?: Rec) => {
      tracker = tracker || St.createTracker({ count: 3 });
      if (R.status !== 'running') return;
      const made = tracker!.cross(i, sector, at, !!(x && x.fresh));
      for (const k of tracker!.cars()) if (tracker!.car(k)) R.cars[k].splits = tracker!.car(k);
      if (made === 'split' || made === 'lap') R.ledgerSector(i, at, IL.sectorCheck(tracker!.car(i), sector, made));
    },
    pitEdge: (i: number, inPit: boolean, at: number) => {
      R.ledgerPit(i, inPit, at);
      if (inPit) R.block(i, at, true);
      else R.unblock(i, at);
    },
    pitStand: (i: number, on: boolean, at: number) => R.ledgerStand(i, on, at),
    trackcall() {},
    timingFault() {},
    notice() {},
    log() {},
    actions: {},
    now: () => t
  };
  const b = CR.bind(link, ctx);
  let inFlight = false;
  sim.onData((bytes: Uint8Array) => {
    for (const f of framer.push(bytes)) {
      inFlight = false;
      for (const e of events.push(CP.decode(f), t)) link.emit(e);
    }
  });
  sim.start();
  const run = (ms: number, each?: () => void) => {
    for (const end = t + ms; t < end;) {
      t += 10;
      sim.tick();
      if (t % 100 === 0) {
        R.tick(t);
        if (each) each();
      }
      if (t % 250 === 0) {
        b.sync();
        b.heartbeat();
      }
      if (!inFlight) {
        inFlight = true;
        sim.write(CP.frame({ cmd: 'poll' }));
      }
    }
  };
  /** the host-throttle value of address a (1-8) in the last throttle frame, or null */
  const throttleOf = (address: number) => {
    const f = sent.filter(c => c.cmd === 'throttle').pop();
    return f ? f.slots[address - 1] : null;
  };
  return {
    sim,
    R,
    b,
    link,
    cfg,
    sent,
    run,
    throttleOf,
    get t() {
      return t;
    },
    start() {
      R.start(t);
      b.sync();
    }
  };
}

test('Carrera, every system on: one host-throttle hold for the whole stop, a wet rookie deslot, the lowest speed word, crash recovery', () => {
  const x = cuRace();
  const { R } = x;
  const [a, rk] = R.cars;
  x.start();
  x.run(30000);
  assert.ok(rk.laps.length >= 3, 'the cars drive');
  assert.equal(R.refuelHeld(), false, 'Carrera refuels by itself: no held refuelling');

  // ---- a wet rookie: points × 0.25 (an estimated deslot from a slow Check Lanes sector) ----
  R.wxSet('wet', x.t);
  x.run(200);
  assert.deepEqual(R.deslotRules(1), { points: 0.25, freeX: 1.5, freePlus: 2 });
  // the speed word: the rain (one J0 step) and Heavy damage (two) on the Club car: the lowest, not the sum
  R.addDamage(2, 9, x.t);
  x.run(1000);
  const words = x.sent.filter((c: Rec) => c.cmd === 'program' && c.setting === 'speed' && c.address === 2).map((c: Rec) => c.value);
  assert.equal(words.slice(-1)[0], CP.valueOfLevel(CP.levelOfValue(15, 'speed') - 2, 'speed'), 'two steps down: the lowest source');
  // (review WT8) a failure is a source of its own, as on oXigen: the rain (one step) and a failure (one) on the rookie are one step, not two
  R.giveFailure(1, 0, x.t);
  x.run(1000);
  const rw = x.sent.filter((c: Rec) => c.cmd === 'program' && c.setting === 'speed' && c.address === 1).map((c: Rec) => c.value);
  assert.equal(rw.slice(-1)[0], CP.valueOfLevel(CP.levelOfValue(15, 'speed') - 1, 'speed'), 'the rain and a failure: the lowest, one step');
  R.clearFailure(1, x.t);
  const dm0 = rk.dmg,
    rest0 = rk.wxRest || 0,
    est = IL.deslotsSince(rk).length;
  // four slow Check Lanes sectors (each an estimated deslot of the short step, 1 point) cost one point together: 4 × 0.25
  for (let k = 0; k < 4; k++) {
    assert.equal(R.ledgerSector(1, x.t, { slow: true, ms: 12000, best: 3000, sector: 1, closed: false }), true);
    x.run(300);
  }
  assert.equal(IL.deslotsSince(rk).length, est + 4);
  assert.equal(rk.dmg - dm0, Math.floor(rest0 + 1 + 1e-9), 'four wet rookie estimates: one damage point');
  R.wxSet('clearing', x.t);
  R.wxSet('dry', x.t);

  // ---- one stop: a repair, tyres and a swap held once by host throttle, from the pit entry ----
  for (let n = 0; n < 200 && !['due', 'overdue'].includes((R.enLook(0, x.t) as Rec).state); n++) x.run(500);
  assert.ok(['due', 'overdue'].includes((R.enLook(0, x.t) as Rec).state), 'the swap is due');
  R.addDamage(0, 3, x.t); // (Light: 10 s)
  const inAt = x.t;
  x.link.emit({ type: 'pit', address: 1, inPit: true });
  let released: number | null = null,
    gaps = 0,
    maxKeys: string[] = [];
  const watch = () => {
    const keys = PH.heldBy(a);
    if (keys.length > maxKeys.length) maxKeys = keys;
    if (keys.length && x.t - inAt > 800 && x.throttleOf(1) !== 0) gaps++;
    if (!keys.length && released === null && x.t - inAt > 800) released = x.t;
  };
  x.run(800);
  assert.ok(a.holds && a.holds.repair, 'held for the repair from the pit entry');
  assert.equal(x.throttleOf(1), 0, 'address 1 held at 0 by host throttle');
  assert.equal(a.ccLimit ? a.ccLimit.why.filter((w: Rec) => w.pct === 0).length : 1, 1, 'one hold source');
  const snap = JSON.parse(JSON.stringify(R.snapshot(x.t))),
    snapT = x.t;
  x.run(25000, watch);
  assert.ok(maxKeys.includes('repair') && maxKeys.includes('swap'), 'the repair and the swap: ' + maxKeys.join());
  assert.equal(gaps, 0, 'no gap in the hold');
  assert.ok(released !== null, 'released');
  const lastDone = Math.max(ev(R, 'repaired', 0).pop().t, ev(R, 'swapdone', 0).pop().t);
  assert.ok(released! >= lastDone && released! - lastDone <= 200, 'released with the last work');
  assert.notEqual(x.throttleOf(1), 0, 'handed back');
  x.link.emit({ type: 'pit', address: 1, inPit: false });
  x.run(2000);

  // ---- crash recovery ----
  const R2 = RE.createRace(x.cfg);
  assert.equal(R2.restore(snap), true);
  assert.deepEqual(diff('', settled(R2.snapshot(snapT)), settled(snap)), [], 'the same race, exactly');
  x.b.off();
});
