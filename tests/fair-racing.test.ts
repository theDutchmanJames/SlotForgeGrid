'use strict';
// Race systems rework, fair racing (docs/previews/race-systems-bop-classes-endurance.html, option A of each, and the Service Stop row of
// race-systems-overview.html): BC1 BoP through the top speed by default on oXigen, BC2 Carrera BoP between heats, BC3 rookie protection, BC4
// class caps, BC5-BC7 endurance swaps by a held standstill, the level that follows the driver and the stint profile, BC8 Push & Save from the
// trigger, BC9 what a push costs, BC10 resources from the device, and the Service Stop that starts at the standstill with one hold API for every
// kind of pit work. The rules on their own, then the real engine fed by the virtual oXigen dongle (OxigenSim, tests/support/racesystems-rig.ts)
// and the virtual Control Unit (CarreraSim).
const test = require('node:test');
const assert = require('node:assert/strict');
const RE = require('../renderer/engine.js');
const IL = require('../renderer/incidentledger.js');
const B = require('../renderer/bop.js');
const BC = require('../renderer/bopcarrera.js');
const Rk = require('../renderer/rookie.js');
const MC = require('../renderer/multiclass.js');
const CC = require('../renderer/carcontrol.js');
const En = require('../renderer/endurance.js');
const Ps = require('../renderer/pushsave.js');
const Res = require('../renderer/resources.js');
const PH = require('../renderer/pithold.js');
const CP = require('../renderer/carreraprotocol.js');
const CS = require('../renderer/carrerasim.js');
const CR = require('../renderer/carrerarace.js');
const { oxRig } = require('./support/racesystems-rig');

type Rec = Record<string, any>; // any: the stand-ins of these tests and what they record, read back by name
const evs = (R: Rec, type: string) => R.events.filter((e: Rec) => e.type === type);
const ROOKIE = CC.levelEntry('rookie'),
  KID = CC.levelEntry('kid'),
  CLUB = CC.levelEntry('club');

// ---- BC1: BoP through the top speed by default on oXigen ----
test('BC1: a profile that never chose acts through the top speed on oXigen with car control; one that chose keeps it', () => {
  const via = (src: Rec, fx: boolean) => B.deviceVia(B.engineConfig(src), src, fx).via;
  assert.equal(via({}, true), 'speed');
  assert.equal(via({ bopVia: 'fuel' }, true), 'fuel');
  assert.equal(via({ bopVia: 'both' }, true), 'both');
  assert.equal(via({}, false), 'both', 'Carrera and no device: as before');
  assert.equal(B.engineConfig({}).via, 'both');
});

// ---- the shared hold (Service Stop) ----
test('one hold for every kind of pit work: hold, free, expire, and the start of a stop at the standstill', () => {
  const c: Rec = {};
  assert.equal(PH.held(c), false);
  assert.equal(PH.hold(c, 'swap', 1000, { until: 4000, why: 'Bea takes over' }), true);
  assert.equal(PH.hold(c, 'swap', 1000, { until: 4000, why: 'Bea takes over' }), false, 'the same hold again');
  PH.hold(c, 'repair', 1000);
  assert.deepEqual(PH.heldBy(c), ['swap', 'repair']);
  assert.equal(PH.left(c, 'swap', 2500), 1500);
  assert.equal(PH.left(c, 'repair', 2500), null, 'until freed');
  assert.deepEqual(PH.expire(c, 4000), ['swap']);
  assert.equal(PH.held(c), true);
  assert.equal(PH.free(c, 'repair'), true);
  assert.equal(c.holds, undefined, 'nothing left');
  PH.hold(c, 'engine', 0);
  assert.deepEqual(PH.freeAll(c), ['engine']);
  assert.equal(PH.holdText('swap'), 'Driver swap');
  // car control: a hold is 0 %, also with car control off
  assert.equal(CC.limitOf({ holds: { swap: { at: 0 } } }, CC.options({})).pct, 0);
  assert.equal(CC.chipText(CC.limitOf({ holds: { swap: { at: 0 } } }, CC.options({})).why[0]), 'Held · Driver swap', 'the hold says why');
  // the start of a stop
  assert.equal(PH.stopStart({ blockAt: 1000, standing: null, device: true, block: 2000, t: 9000 }), null, 'a device: not until it stands');
  assert.equal(PH.stopStart({ blockAt: 1000, standing: 1700, device: true, block: 2000, t: 1800 }), 1700, 'at the standstill');
  assert.equal(
    PH.stopStart({ blockAt: 1000, standing: 500, device: true, block: 2000, t: 1800 }),
    null,
    'a standstill from before it drove in'
  );
  assert.equal(PH.stopStart({ blockAt: 1000, standing: null, device: false, block: 2000, t: 2999 }), null);
  assert.equal(PH.stopStart({ blockAt: 1000, standing: null, device: false, block: 2000, t: 3000 }), 3000, 'no device: the 2 s block');
});

test('Service Stop on oXigen: the stop starts when the car stands still in the pit lane, not at the pit entry', () => {
  const x = oxRig({ cfg: { pitControl: { mode: 'auto', seconds: 5 }, fuel: { on: false, tank: 0, perLap: 0, rate: 0, pitHold: 2000 } } });
  x.start();
  x.run(9000);
  const a = x.R.cars[0];
  x.sim.pit(1);
  x.run(4000); // (it rolls in the pit lane: no stop yet)
  assert.notEqual(a.blockAt, null, 'in the pit lane');
  assert.equal(a.pit, null, 'no stop while it rolls');
  x.sim.throttle(1, 0);
  const standAt = x.t;
  x.run(1500);
  assert.ok(a.pit, 'the stop started');
  assert.ok(Math.abs(a.pit.start - standAt) <= 400, `at the standstill: ${a.pit.start} vs ${standAt}`);
  assert.ok(a.pitHold, 'the Service Stop holds it');
  x.run(6000);
  assert.equal(a.pitHold, null, 'released by the timer');
  assert.equal(evs(x.R, 'pitrelease')[0].by, 'timer');
  x.b.off();
});

// ---- BC3: rookie protection ----
test('BC3: the settings, the factors the Damage System reads, and the Carrera step', () => {
  assert.equal(Rk.config({}), null);
  const cfg = Rk.config({ rookie: 'on' });
  assert.deepEqual(cfg, { mode: 'earn', start: 75, max: 88, up: 2, down: 5, deslotPoints: 0.5, free: 2, min: 6 });
  assert.deepEqual(Rk.factors({ ccLevel: ROOKIE }, cfg), { deslotPoints: 0.5, freeDeslots: 2 });
  assert.deepEqual(Rk.factors({ ccLevel: KID }, cfg), { deslotPoints: 0.5, freeDeslots: 2 });
  assert.deepEqual(Rk.factors({ ccLevel: CLUB }, cfg), { deslotPoints: 1, freeDeslots: 0 }, 'a Club driver is not protected');
  assert.deepEqual(Rk.factors({ ccLevel: ROOKIE }, null), { deslotPoints: 1, freeDeslots: 0 }, 'protection off');
  assert.equal(Rk.cuStep(8, 1, 10), 9, 'a clean heat: one level up');
  assert.equal(Rk.cuStep(8, 2, 10), 8, '2 deslots: no');
  assert.equal(Rk.cuStep(10, 0, 10), 10, 'never above the Club level');
  // the speed earned: the preview's Daan Smit, deslots on laps 9 and 21, ends at the cap
  const c: Rec = { driverId: 'd', ccLevel: ROOKIE, laps: [], bad: [] };
  Rk.reset(c, cfg);
  const seen: number[] = [];
  for (let k = 0; k < 30; k++) {
    c.laps.push(7000);
    Rk.lap(c, k, cfg, { clean: k !== 8 && k !== 20, deslots: k === 8 || k === 20 ? 1 : 0 });
    seen.push(c.rook.pct);
  }
  // a Rookie keeps the preview's 75 to 88 %
  assert.deepEqual(seen.slice(0, 9), [77, 79, 81, 83, 85, 87, 88, 88, 83]);
  assert.equal(seen[29], 88);
  // a Kid (50 %, under the start) is scaled to its level: about 43 up to 50, never faster than its level
  const kd: Rec = { driverId: 'kd', ccLevel: KID, laps: [], bad: [] };
  Rk.reset(kd, cfg);
  assert.equal(kd.rook.pct, 43);
  for (let k = 0; k < 10; k++) Rk.lap(kd, k, cfg, { clean: true, deslots: 0 });
  assert.equal(kd.rook.pct, 50);
  // fixed at the level: the level's own top speed
  const f: Rec = { driverId: 'k', ccLevel: KID, laps: [] };
  Rk.reset(f, { ...cfg, mode: 'fixed' });
  Rk.lap(f, 0, { ...cfg, mode: 'fixed' }, { clean: true, deslots: 0 });
  assert.equal(f.rook.pct, 50);
  assert.match(Rk.rulesText(cfg), /starts at 75 %, earns \+2 % a clean lap up to 88 % and loses 5 % a deslot/);
});

test('BC3 on oXigen: a rookie earns speed with clean laps and loses it with a deslot; car control sends it with a 6 % minimum', () => {
  const x = oxRig({
    entries: [
      { lane: 0, driverId: 'r', driverName: 'Daan', ccLevel: ROOKIE },
      { lane: 1, driverId: 'p', driverName: 'Pro', ccLevel: CC.levelEntry('pro') }
    ],
    cfg: { rookie: Rk.config({ rookie: 'on' }) },
    setup: { carControl: 'on', ccLevels: 'on' }
  });
  const a = x.R.cars[0];
  assert.equal(a.rook.pct, 75, 'a Rookie starts at 75 %');
  assert.equal(x.R.cars[1].rook, undefined, 'a Pro is not protected');
  x.start();
  x.run(30000);
  const laps = a.laps.length;
  assert.ok(laps >= 3, 'laps: ' + laps);
  assert.equal(a.rook.pct, Math.min(88, 75 + 2 * laps), 'earned with every clean lap, up to 88 %');
  assert.ok(evs(x.R, 'rookie').length >= 1);
  // car control: the earned speed instead of the level's 75 %, and the minimum
  const st = a.ccLimit;
  assert.equal(st.pct, Math.round(a.rook.pct));
  assert.equal(st.why[0].src, 'rookie');
  assert.equal(st.min, 6);
  assert.equal(CC.chipText(st.why[0]), `Rookie ${Math.round(a.rook.pct)} % (earned)`);
  // a deslot: −5 % at the end of its lap
  const before = a.rook.pct;
  x.sim.deslot(1);
  x.run(1500);
  x.sim.deslot(1, false);
  const k0 = a.laps.length;
  for (let n = 0; n < 200 && a.laps.length <= k0; n++) x.run(100);
  assert.equal(a.rook.pct, Math.max(75, before - 5));
  assert.equal(x.R.rookieOf(0).deslotPoints, 0.5);
  assert.equal(x.R.rookieOf(1), null);
  x.b.off();
});

// ---- BC4: class caps ----
test('BC4: the caps of a class, on the car, and in car control (the lowest source wins); the Carrera speed per class', () => {
  const prof = MC.clean({
    classes: [
      { id: 'gt3', name: 'GT3', speed: 90, brake: 90, pit: 35, cu: 11 },
      { id: 'lmp', name: 'LMP', speed: 100, brake: 100, pit: 35 },
      { id: 'old', name: 'Classic' }
    ]
  });
  assert.deepEqual(MC.capOf(prof, 'gt3'), { name: 'GT3', speed: 90, brake: 90, pit: 35, cu: 11 });
  assert.deepEqual(MC.capOf(prof, 'lmp'), { name: 'LMP', speed: 100, brake: 100, pit: 35 });
  assert.equal(MC.capOf(prof, 'old'), null, 'no caps: none');
  assert.deepEqual(MC.suggestCaps('Classic 1970s'), { speed: 80, brake: 75, pit: 30, cu: 9 });
  const R = RE.createRace({
    type: 'race',
    laps: 10,
    multiclass: prof,
    entries: [
      { lane: 0, driverName: 'A', raceClass: 'gt3' },
      { lane: 1, driverName: 'B', raceClass: 'lmp' }
    ]
  });
  assert.equal(R.cars[0].classCap.speed, 90);
  const o = CC.options({ carControl: 'on' });
  const s = CC.settingsOf(R.cars[0], o);
  assert.deepEqual([s.pct, s.brake, s.pit], [90, 90, 35]);
  assert.equal(CC.chipText(s.why[0]), 'GT3 90 %');
  // with damage the lower one wins
  R.cars[0].dmgLvl = 1;
  assert.equal(CC.limitOf(R.cars[0], { ...o, damage: 15 }).pct, 70);
  // the LMP has only the pit-lane cap
  assert.deepEqual([CC.settingsOf(R.cars[1], o).pct, CC.settingsOf(R.cars[1], o).pit], [100, 35]);
  // Carrera: the classes programmed at the start
  const plan = BC.classPlan(R.cars);
  assert.deepEqual(plan, [{ lane: 0, address: 1, name: 'A', cls: 'GT3', speed: 11, brake: 9 }]);
  assert.match(BC.classCardHtml(plan, {}), /Program the classes.*Program 1 car/s);
});

// ---- BC2: Carrera BoP between heats ----
function cuHeat(ms = 40000) {
  let t = 1000;
  const sim = CS.createSim({
    now: () => t,
    random: () => 0.5,
    checkLanes: 2,
    cars: [
      { address: 1, lapMs: 5600, noise: 0 },
      { address: 2, lapMs: 6000, noise: 0 },
      { address: 3, lapMs: 6400, noise: 0 }
    ]
  });
  const framer = CP.createFramer('serial'),
    events = new CP.EventTracker(),
    ev = new Set<(e: Rec) => void>();
  const link: Rec = {
    connected: true,
    lost: false,
    gap: null,
    versionInfo: CP.versionInfo('5339'),
    status: { start: 0, mode: 0, fuel: [15, 15, 15, 15, 15, 15, 0, 0], pitMask: 0 },
    on: (f: (e: Rec) => void) => (ev.add(f), () => ev.delete(f)),
    onStatus: () => () => {},
    send: () => Promise.resolve(true),
    emit: (e: Rec) => ev.forEach(f => f(e))
  };
  const R = RE.createRace({
    type: 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    device: 'carrera',
    deviceLaps: true,
    entries: [
      { lane: 0, driverName: 'Fast', ccLevel: CLUB },
      { lane: 1, driverName: 'Mid', ccLevel: CLUB },
      { lane: 2, driverName: 'Rookie', ccLevel: ROOKIE }
    ]
  });
  const ctx = {
    eng: () => R,
    phase: () => R.status,
    flag: () => R.flag,
    lights: () => 0,
    setup: {},
    slotIndex: (slot: number) => R.cars.findIndex((c: Rec) => c.lane === slot),
    addressIndex: () => -1,
    crossCar: (i: number, at: number | undefined, _h: boolean, x?: Rec) => (R.status === 'running' ? R.cross(i, at ?? t, x) : false),
    sectorCross() {},
    pitEdge() {},
    pitStand() {},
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
  R.start(t);
  for (const end = t + ms; t < end;) {
    t += 10;
    sim.tick();
    if (t % 100 === 0) R.tick(t);
    if (!inFlight) {
      inFlight = true;
      sim.write(CP.frame({ cmd: 'poll' }));
    }
  }
  R.stop(t);
  b.off();
  return R;
}
test('BC2 on Carrera: levels suggested from the last heat’s clean pace; a rookie with a clean heat goes up one level', () => {
  const R = cuHeat();
  assert.ok(
    R.cars.every((c: Rec) => c.laps.length >= 5),
    'a heat of laps'
  );
  const rows = BC.plan(R.cars, { bop: true, rookie: Rk.config({ rookie: 'on' }) });
  const by = (name: string) => rows.find((r: Rec) => r.name === name);
  assert.ok(by('Fast').pace < by('Mid').pace, 'the clean pace');
  assert.equal(by('Fast').now, 7, 'the Club preset: speed value 10 is level 7 (review FS3)');
  assert.equal(by('Fast').to, 5, 'about 6.7 % faster than the middle: two levels down (3.5 % a level)');
  assert.equal(by('Fast').why, 'bop');
  assert.equal(by('Mid').to, 7, 'the middle of the field');
  assert.deepEqual(
    [by('Rookie').now, by('Rookie').to, by('Rookie').why],
    [6, 7, 'rookie'],
    'a clean heat: one level up, to the Club level'
  );
  const html = BC.cardHtml(rows, { heat: 'heat 3' });
  assert.match(html, /Program the field.*before heat 3.*Program 2 cars/s);
  // the levels programmed in this event are the levels now
  assert.equal(BC.plan(R.cars, { bop: true, known: { 1: 9 } })[0].now, 9);
  // BoP off: only the rookie
  assert.equal(BC.plan(R.cars, { bop: false, rookie: Rk.config({ rookie: 'on' }) }).filter((r: Rec) => r.why).length, 1);
});

// ---- BC5, BC6, BC7: endurance ----
const roster = [
  { id: 'a', name: 'Sanne', ccLevel: CLUB },
  { id: 'b', name: 'Thijs', ccLevel: ROOKIE }
];
test('BC5, BC6 on oXigen: a swap is a held standstill in the pit lane; the car takes the incoming driver’s level', () => {
  const x = oxRig({
    entries: [
      { lane: 0, driverId: 'a', driverName: 'Sanne', teamId: 'T', teamName: 'Polder', roster, ccLevel: CLUB },
      { lane: 1, driverId: 'z', driverName: 'Solo' }
    ],
    cfg: {
      endurance: En.clean({ sessionType: 'endurance', swapUnit: 'laps', swapEvery: 2, swapSeconds: 3, swapConfirm: 'sensor' }),
      rookie: Rk.config({ rookie: 'on' })
    },
    setup: { carControl: 'on', ccLevels: 'on' }
  });
  const a = x.R.cars[0];
  x.start();
  for (let n = 0; n < 400 && a.laps.length < 3; n++) x.run(100);
  assert.equal((x.R.enLook(0, x.t) as Rec).state, 'due', 'the swap is due');
  x.sim.pit(1);
  x.run(400);
  assert.ok(a.holds && a.holds.swap, 'in the pit lane with a swap due: held at once, so it stands');
  x.run(300);
  assert.equal(a.ccLimit.pct, 0, 'at 0 %');
  assert.match(PH.holdText('swap'), /Driver swap/);
  x.sim.car(1).power = undefined; // (the driver presses the trigger: the hold keeps the car still)
  x.run(1500);
  assert.equal(a.driverId, 'a', 'not yet');
  x.run(1500);
  assert.equal(a.driverId, 'b', 'swapped after 3 s');
  assert.equal(evs(x.R, 'swapdone')[0].by, 'sensor');
  assert.equal(a.holds, undefined, 'released by itself');
  assert.equal(a.ccLevel.key, 'rookie', 'the level of the incoming driver');
  assert.equal(a.rook.pct, 75, 'with rookie protection');
  x.run(400);
  assert.equal(a.ccLimit.why[0].src, 'rookie');
  x.b.off();
});

test('BC7: the stint profile from the ledger: full throttle, deslots, lane changes, fuel a lap, the clean pace', () => {
  const c: Rec = {
    laps: [6000, 6100, 9000, 6050],
    bad: [],
    pitLaps: [],
    laneChanges: { up: 3, down: 1, perLap: [1, 2, 0, 1] },
    dev: { kind: 'oxigen' }
  };
  IL.ensure(c, 'device');
  [0, 1, 2, 3].forEach(k => IL.trigger(c, k, [127, 127, 127, 0]));
  IL.deslotOff([c], 0, 13000);
  c.ledger.e[0].lap = 2;
  IL.deslotOn(c, 14000);
  IL.lapClosed(c, 2);
  c.fuelSamples = [
    { lap: 0, used: 2 },
    { lap: 1, used: 2.2 },
    { lap: 3, used: 1.6 }
  ];
  c.twLife = 41.6;
  const p = En.stintProfile(c, { l0: 0, l1: 4, now: true });
  assert.deepEqual(p, { laps: 4, full: 75, fullTeam: 75, deslots: 1, perDeslot: 4, lanes: 1, fuel: 1.93, pace: 6050, tyre: 42 });
  const html = En.stintTilesHtml(p, { title: 'Stint 3 · Sanne' });
  assert.match(
    html,
    /Full throttle<\/span><b>75 %.*Deslots<\/span><b>1<\/b><small>1 per 4 laps.*Lane changes<\/span><b>1<\/b>.*Fuel a lap<\/span><b>1.93.*Clean pace<\/span><b>6.05/s
  );
  // Carrera: no trigger, no lane changes
  const cu: Rec = { laps: [6000, 6100], bad: [], pitLaps: [] };
  const q = En.stintProfile(cu, { l0: 0, l1: 2 });
  assert.equal(q.full, null);
  assert.equal(q.lanes, null);
  assert.doesNotMatch(En.stintTilesHtml(q), /Full throttle|Lane changes/);
});

// ---- BC8, BC9: Push & Save ----
test('BC8: effort from the trigger against the driver’s own median: 8 % above pushes, 10 % below saves', () => {
  const cfg = Ps.clean({ mode: 'median' });
  assert.equal(cfg.effort, 'trigger');
  const lap = (trig: number | null, trigRef: number | null) => Ps.lapEffect(cfg, { lapMs: 7000, ref: 7000, lapNo: 5, trig, trigRef });
  assert.deepEqual([lap(65, 60).kind, lap(65, 60).tyres, lap(65, 60).fuel], ['push', 1.4, 1.25], '8.3 % above');
  assert.equal(lap(64, 60).kind, 'normal', '6.7 % above');
  assert.deepEqual([lap(53, 60).kind, lap(53, 60).tyres], ['save', 0.7], '11.7 % below');
  assert.equal(lap(65, 60).src, 'trigger');
  assert.equal(lap(null, 60).src, undefined, 'no trigger (Carrera): the lap time decides');
  assert.equal(lap(65, null).src, undefined, 'no median yet: the lap time');
  assert.equal(
    Ps.lapEffect(Ps.clean({ mode: 'median', effort: 'lap' }), { lapMs: 7000, ref: 7000, lapNo: 5, trig: 80, trigRef: 60 }).kind,
    'normal'
  );
  assert.equal(Ps.medianOf([3, 1, 2]), 2);
  assert.equal(Ps.medianOf([]), null);
});
test('BC8, BC9 on oXigen: the engine reads the trigger; a push-to-pass costs 0.5 fuel and 1 % tyre', () => {
  const ps = { ...Ps.clean({ mode: 'median' }), ...Ps.policyFromSettings({}) };
  const x = oxRig({
    cfg: {
      pushsave: ps,
      fuel: { on: true, tank: 100, perLap: 1, rate: 10, target: 0, extra: 0, saving: 0, empty: 'warn', pitHold: 2000 },
      fuelThrottle: true
    }
  });
  const a = x.R.cars[0];
  x.start();
  x.run(40000);
  assert.ok((a.psTrig || []).length >= 3, 'the driver’s own trigger median grows with the clean laps');
  assert.ok(
    a.ps.some((p: Rec) => p && p.k),
    'the laps are judged'
  );
  const fuel = a.fuel;
  assert.equal(x.R.pushCharge(0, x.t), true);
  assert.equal(Math.round((fuel - a.fuel) * 10) / 10, 0.5);
  assert.deepEqual(evs(x.R, 'pushcost')[0].fuel, 0.5);
  x.b.off();
});

// ---- BC10: resources from the device ----
function resources(p: Rec) {
  const prof = { id: 'rs', ...Res.clean(p) };
  return Res.prepare(prof, { runId: 'run1', eventName: 'Club 2-Hour' });
}
test('BC10: push charges for the event: each push takes one; none left, no push', () => {
  const x = oxRig({ cfg: { resources: resources({ owner: 'driver', tyresOn: false, pushOn: true, pushes: 2 }) } });
  x.start();
  x.run(3000);
  assert.equal(x.R.pushCharge(0, x.t), true);
  assert.equal(x.R.pushCharge(0, x.t), true);
  assert.equal(x.R.pushCharge(0, x.t), false, 'no charge left');
  assert.equal(evs(x.R, 'resourceblocked')[0].job, 'push');
  assert.equal(x.R.resourceBalance(x.R.cars[0]).push, 0);
  assert.equal(x.R.resourceBalance(x.R.cars[1]).push, 2, 'per owner');
  x.b.off();
});
test('BC10 on oXigen: a repair credit for every deslot over the free deslots (a rookie has 2 more)', () => {
  const x = oxRig({
    entries: [
      { lane: 0, driverId: 'a', driverName: 'A', ccLevel: CLUB },
      { lane: 1, driverId: 'r', driverName: 'R', ccLevel: ROOKIE }
    ],
    cfg: {
      resources: resources({ owner: 'driver', tyresOn: false, repairsOn: true, repairs: 5, deslotOn: true, deslotFree: 1 }),
      rookie: Rk.config({ rookie: 'on' })
    }
  });
  x.start();
  x.run(6000);
  for (let k = 0; k < 3; k++) {
    x.sim.deslot(1);
    x.sim.deslot(2);
    x.run(700);
    x.sim.deslot(1, false);
    x.sim.deslot(2, false);
    x.run(3000);
  }
  assert.equal(x.R.resourceBalance(x.R.cars[0]).repair, 3, '3 deslots, 1 free: 2 credits');
  assert.equal(x.R.resourceBalance(x.R.cars[1]).repair, 5, 'a rookie: 3 free');
  assert.equal(evs(x.R, 'deslotcredit').filter((e: Rec) => e.car === 0).length, 2);
  x.b.off();
});
test('BC10: engine life in minutes at full throttle: used up, 90 %; the next stop fits the spare (+15 s standing)', () => {
  const x = oxRig({
    cfg: { resources: resources({ owner: 'driver', tyresOn: false, engineOn: true, engineMinutes: 1, componentsOn: true, components: 1 }) },
    setup: { carControl: 'on' }
  });
  const a = x.R.cars[0];
  x.start();
  for (let n = 0; n < 4000 && !a.engWorn; n++) x.run(100);
  assert.equal(a.engWorn, true, 'a minute at full throttle');
  assert.ok(a.engMs >= 60000);
  assert.equal(evs(x.R, 'engineworn').filter((e: Rec) => e.car === 0).length, 1);
  x.run(300);
  assert.equal(a.ccLimit.pct, 90);
  assert.equal(CC.chipText(a.ccLimit.why[0]), 'Engine used up 90 %');
  assert.deepEqual(x.R.resourceEngine(a), { used: Math.round((a.engMs / 60000) * 10) / 10, life: 1, worn: true });
  // the stop: the spare (a component), held 15 s
  x.sim.pit(1);
  x.run(2600);
  assert.ok(a.pit, 'a stop (2 s on the sensor, no Service Stop)');
  assert.equal(a.engWorn, false);
  assert.equal(a.engMs, 0);
  assert.ok(a.holds && a.holds.engine, 'held while the spare is fitted');
  assert.equal(x.R.resourceBalance(a).component, 0);
  x.run(15500);
  assert.equal(a.holds, undefined, 'fitted');
  x.b.off();
});

test('the setup summary: each system adds its line', () => {
  const recs: Rec = {
    safetycarsystems: [{ id: 'sc', target: 15 }],
    pushsavesystems: [{ id: 'ps', mode: 'median' }],
    resourcesystems: [
      { id: 'rs', deslotOn: true, repairsOn: true, deslotFree: 4, pushOn: true, pushes: 18, engineOn: true, engineMinutes: 40 }
    ]
  };
  const find = (table: string, id: unknown) => (recs[table] || []).find((x: Rec) => x.id === id) || null;
  const lines = IL.costs.lines({ setup: { safetyCar: 'sc', pushSave: 'ps', resourceSystem: 'rs', rookie: 'on' }, find });
  const has = (system: string, incident: RegExp, cost: RegExp) =>
    assert.ok(
      lines.some((l: Rec) => l.system === system && incident.test(l.incident) && cost.test(l.cost)),
      `${system}: ${JSON.stringify(lines)}`
    );
  has('Safety Car', /A place gained at the line/, /^2 penalty points$/);
  has('Safety Car', /2 cars off within 3 s, or one off over 10 s/, /the Safety Car comes out/);
  has('Rookie protection', /A deslot \(Kid or Rookie\)/, /−5 % top speed, deslot points × 0.5, 2 more free/);
  has('Push & Save', /A push-to-pass/, /0.5 fuel and 1 % tyre/);
  has('Resources', /A deslot over 4/, /1 repair credit/);
  has('Resources', /A push-to-pass/, /1 of 18 push charges/);
  has('Resources', /40 minutes at full throttle/, /spare is fitted/);
  // a system switched off at the start has no line
  assert.ok(
    !IL.costs.lines({ setup: { safetyCar: 'sc', disabledSystems: 'safetycar' }, find }).some((l: Rec) => l.system === 'Safety Car')
  );
});
