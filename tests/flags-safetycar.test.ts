'use strict';
// Race systems rework, flags and Safety Car (docs/previews/race-systems-flags-safetycar.html, option A of each): FS1 the field held (lanes
// locked, the pace, no overtaking at the line, the target lap only where the device does not hold the pace), FS3 the Safety Car that comes by
// itself, FS4 the restart in order, FS5 Carrera's virtual Safety Car and the PACE CAR key. The rules on their own, then the real engine fed by
// the virtual oXigen dongle with its drivers (OxigenSim, through the real binding) and the virtual Control Unit with Check Lanes (CarreraSim,
// through the real binding), and the Race Control words (safetycarui.ts).
const test = require('node:test');
const assert = require('node:assert/strict');
const Sc = require('../renderer/safetycar.js');
const ScUi = require('../renderer/safetycarui.js');
const IL = require('../renderer/incidentledger.js');
const RE = require('../renderer/engine.js');
const OL = require('../renderer/oxigenlink.js');
const OP = require('../renderer/oxigenprotocol.js');
const OR = require('../renderer/oxigenrules.js');
const OS = require('../renderer/oxigensim.js');
const CP = require('../renderer/carreraprotocol.js');
const CS = require('../renderer/carrerasim.js');
const CR = require('../renderer/carrerarace.js');
const St = require('../renderer/sectortimes.js');

type Rec = Record<string, any>; // any: the stand-ins of these tests and what they record, read back by name
const PEN = { on: true, mode: 'every', every: 5, seconds: 5, steps: [], dq: 0, types: [], fuelPoints: 0 };
const evs = (R: Rec, type: string) => R.events.filter((e: Rec) => e.type === type);

// ---- the rules on their own ----
test('FS1: the package, with the defaults for an older record (pace 45 %, lanes locked, 2 points a place, the virtual Safety Car)', () => {
  const c = Sc.clean({ target: 15 });
  assert.deepEqual(
    { pace: c.pace, lanes: c.lanes, overtake: c.overtake, passPoints: c.passPoints, cuMode: c.cuMode },
    { pace: 45, lanes: 'locked', overtake: 'points', passPoints: 2, cuMode: 'vsc' }
  );
  const d = Sc.clean({ pace: 300, lanes: 'free', overtake: 'giveback', passPoints: -2, cuMode: 'pace' });
  assert.deepEqual([d.pace, d.lanes, d.overtake, d.passPoints, d.cuMode], [100, 'free', 'giveback', 0, 'pace']);
  assert.deepEqual(Sc.fromConfig(JSON.parse(JSON.stringify(d))), d, 'a config sent on is the same');
  assert.equal(Sc.clean({ overtake: 'x' }).overtake, 'points');
});

test('FS1, FS5: the target lap only where the device does not hold the pace', () => {
  const sc = Sc.clean({ target: 15 });
  assert.equal(Sc.targetApplies(sc, 'oxigen'), false, 'oXigen holds the pace');
  assert.equal(Sc.targetApplies(sc, 'carrera'), false, 'Carrera with the virtual Safety Car');
  assert.equal(Sc.targetApplies({ ...sc, cuMode: 'pace' }, 'carrera'), true, 'Carrera with the PACE CAR key');
  assert.equal(Sc.targetApplies(sc, 'none'), true, 'no device');
  assert.equal(Sc.targetApplies({ ...sc, target: 0 }, 'none'), false);
  // in the engine: the yellow target is the Safety Car's only where it applies
  const mk = (device: string) =>
    RE.createRace({ type: 'race', laps: 10, device, entries: [{ lane: 0, driverName: 'A' }], safetycar: sc, penalty: PEN });
  assert.equal(mk('oxigen').yellow.target, 0);
  assert.equal(mk('none').yellow.target, 15000);
});

test('FS3: the automatic Safety Car settings, and its judges', () => {
  const sc = Sc.clean({});
  assert.equal(Sc.autoConfig({}, null), null, 'no Safety Car system: nothing comes by itself');
  assert.equal(Sc.autoConfig({ scAuto: 'off' }, sc), null);
  assert.deepEqual(Sc.autoConfig({}, sc), { offMs: 10000, cars: 2, withinMs: 3000, then: 'flag' });
  assert.deepEqual(Sc.autoConfig({ scAutoOff: 5, scAutoCars: 3, scAutoWithin: 1.5, scAutoThen: 'card' }, sc), {
    offMs: 5000,
    cars: 3,
    withinMs: 1500,
    then: 'card'
  });
  assert.deepEqual(Sc.autoFromConfig({ offMs: -4, cars: 99, withinMs: 'x', then: 'z' }), {
    offMs: 1000,
    cars: 20,
    withinMs: 3000,
    then: 'flag'
  });
  const a = Sc.autoConfig({}, sc);
  const car = (e: Rec[]) => ({ ledger: { e, x: [] } });
  const off = (at: number, more: Rec = {}) => ({ k: 'deslot', at, lap: 3, src: 'device', ...more });
  const cars = [car([off(10000)]), car([off(12500)]), car([off(2000)])];
  assert.deepEqual(Sc.autoAfterDeslot(cars, 1, 12500, a), { cars: [0, 1], why: 'cars' }, '2.5 s apart');
  assert.equal(Sc.autoAfterDeslot([car([off(9000)]), car([off(12500)])], 1, 12500, a), null, '3.5 s apart');
  // Carrera: two slow sectors within a lap of the field
  const est = (at: number) => ({ k: 'deslot', at, lap: 3, src: 'estimate', how: 'sector', ms: 4000 });
  assert.deepEqual(Sc.autoAfterDeslot([car([est(10000)]), car([est(15000)])], 1, 15000, a, { estimate: true, win: 6000 }), {
    cars: [0, 1],
    why: 'cars'
  });
  assert.equal(Sc.autoAfterDeslot([car([est(10000)]), car([est(17000)])], 1, 17000, a, { estimate: true, win: 6000 }), null);
  // one car off too long: an open device deslot over 10 s, once per deslot
  const long = [car([off(1000, { open: true })])];
  assert.equal(Sc.autoLong(long, 10500, a), null);
  assert.deepEqual(Sc.autoLong(long, 11000, a), { car: 0, at: 1000, why: 'long' });
  assert.equal(Sc.autoLong([{ ...long[0], scAutoAt: 1000 }], 20000, a), null, 'it already brought the Safety Car');
});

test('FS1: the places gained at the line, minus the cars that were in the pit lane or off', () => {
  // before: car 0 P1, car 1 P2, car 2 P3; now car 2 is P1
  assert.deepEqual(
    Sc.passed([1, 2, 3], [2, 3, 1], 2, () => false),
    [0, 1]
  );
  assert.deepEqual(
    Sc.passed([1, 2, 3], [2, 3, 1], 2, (j: number) => j === 0),
    [1],
    'car 0 was in the pit lane'
  );
  assert.deepEqual(
    Sc.passed([1, 2, 3], [1, 2, 3], 2, () => false),
    [],
    'no place gained'
  );
  assert.deepEqual(
    Sc.passed([0, 2, 3], [2, 1, 3], 1, () => false),
    [],
    'no place known before'
  );
});

// ---- overtaking under the Safety Car in the engine ----
function duel(rec: Rec = {}) {
  const R = RE.createRace({
    type: 'race',
    laps: 50,
    device: 'oxigen',
    entries: [
      { lane: 0, driverName: 'A' },
      { lane: 1, driverName: 'B' }
    ],
    safetycar: Sc.clean(rec),
    penalty: PEN
  });
  R.start(0);
  R.cars.forEach((c: Rec) => (c.started = true));
  // A leads B by a second, lap after lap
  for (let k = 1; k <= 3; k++) {
    R.cross(0, k * 5000);
    R.cross(1, k * 5000 + 1000);
  }
  R.setFlag('yellow', 16000);
  return R;
}
test('FS1: a car that gains a place at the line under the Safety Car gets 2 penalty points', () => {
  const R = duel();
  // B passes A on the track: it reaches the line first
  R.cross(1, 20000);
  R.cross(0, 20500);
  assert.equal(R.cars[1].points, 2);
  const e = evs(R, 'scpass')[0];
  assert.deepEqual([e.car, e.passed, e.points], [1, 0, 2]);
  assert.match(Sc.moreEventText(e), /B passed A under the Safety Car \(2 penalty points\)/);
  assert.equal(R.cars[0].points, 0, 'the car that was passed, and then follows, is not charged');
  assert.deepEqual(ScUi.chipsOf(R, 1, R.scState()), [{ text: 'Passed car 1 · 2 pts', kind: 'call' }]);
  // green: the race goes on, a pass is free again
  R.setFlag('yellow', 21000);
  R.cross(0, 25000);
  R.cross(1, 25100);
  assert.equal(evs(R, 'scpass').length, 1);
});
test('FS1: the car passed was in the pit lane, or off the slot: the place is free', () => {
  const R = duel();
  R.block(0, 18000, true); // (A drives into the pit lane)
  R.cross(1, 20000);
  assert.equal(R.cars[1].points, 0, 'in the pit lane');
  const S = duel();
  S.deslot(0, 18000); // (A leaves the slot, the device says)
  S.deslotEnd(0, 19000);
  S.cross(1, 20000);
  S.cross(0, 21000);
  assert.equal(S.cars[1].points, 0, 'off the slot in the lap');
  const N = duel({ overtake: 'nothing' });
  N.cross(1, 20000);
  assert.equal(N.cars[1].points, 0, 'overtaking not checked');
});
test('FS1: give it back: the points only for a place not given back by the green', () => {
  const R = duel({ overtake: 'giveback' });
  R.cross(1, 20000);
  assert.deepEqual(R.cars[1].scOwe, [0]);
  assert.equal(R.cars[1].points, 0);
  assert.match(ScUi.chipsOf(R, 1, R.scState())[0].text, /give it back/);
  R.cross(0, 20500);
  R.cross(0, 24000); // (A ahead again at the line: B let it by, and A takes its place back for free)
  R.cross(1, 25500);
  assert.equal(R.cars[0].points, 0);
  assert.equal(evs(R, 'scpass').length, 1);
  assert.deepEqual(R.cars[1].scOwe, []);
  R.setFlag('yellow', 26000);
  assert.equal(R.cars[1].points, 0, 'given back');
  const K = duel({ overtake: 'giveback' });
  K.cross(1, 20000);
  K.setFlag('yellow', 21000);
  assert.equal(K.cars[1].points, 2, 'kept: the points at the green');
  assert.equal(evs(K, 'scpass').pop().kept, true);
});

// ---- the real engine and the oXigen dongle ----
function oxRig(o: { cars?: number; sc?: Rec; setup?: Rec; auto?: boolean } = {}) {
  let t = 0,
    seed = 7;
  const n = o.cars || 3;
  const sim = OS.createSim({ cars: n, drive: true, now: () => t, random: () => (seed = (seed * 16807) % 2147483647) / 2147483647 });
  const trackers = new OP.CarTrackers(),
    listeners = new Set<(e: Rec) => void>();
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
    carCommand: () => true,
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
  const setup = { carControl: 'off', ...(o.setup || {}) };
  const sc = Sc.clean(o.sc || {});
  const cfg = {
    type: 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    device: 'oxigen',
    deviceLaps: true,
    deviceDeslots: true,
    deviceStand: true,
    penalty: PEN,
    safetycar: sc,
    ...(o.auto === false ? {} : { scAuto: Sc.autoConfig(setup, sc) }),
    entries: Array.from({ length: n }, (_, i) => ({ lane: i, driverId: 'd' + i, driverName: 'D' + i }))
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
    // (race.ts) an automatic call (O4) names the car
    autoCall: (i: number) => R.call(i, t, { kind: 'auto' }),
    trackcall() {},
    timingFault() {},
    notice() {},
    log: (kind: string, i: number, data: Rec) => R.logEvent(kind, i, t, data),
    actions: {},
    now: () => t
  };
  const b = OL.bindRace(link, ctx, () => ({}), { resendMs: 0, rulesMs: 0, now: () => t });
  sim.write(OP.encodeTx({ race: 'free' }));
  sim.write(OP.encodeTx({ race: 'stop' }));
  const run = (ms: number) => {
    for (const end = t + ms; t < end;) {
      t += 10;
      sim.tick(t);
      if (t % 100 === 0) {
        R.tick(t);
        b.sync();
      }
      if (t % 250 === 0) b.tick(t);
    }
  };
  return {
    sim,
    R,
    b,
    link,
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

test('FS1 on oXigen: under the Safety Car the dongle locks the lanes (state 15) and holds every car at 45 %; no target lap', () => {
  const x = oxRig({ auto: false });
  x.start();
  x.run(9000);
  assert.equal(x.link.tx.race, 'run');
  x.R.setFlag('yellow', x.t);
  x.run(300);
  assert.equal(x.link.tx.race, 'flag-nolane', 'the lanes locked');
  assert.equal(x.link.tx.maxSpeed, OR.value(45), 'the pace: 45 %');
  assert.equal(x.R.yellow.target, 0, 'the device holds the pace: no target lap');
  assert.ok(
    x.R.events.some((e: Rec) => e.type === 'oxigen-lanelock' && e.locked),
    'the lane lock is in the log'
  );
  // Race Control's pills say what holds the field
  assert.deepEqual(
    ScUi.pills(x.R.scState()).map((p: Rec) => p.text),
    ['Pace 45 %', 'Lanes locked', 'No overtaking', 'Pit work 50 %']
  );
  // "Only a yellow": the yellow stays, the Safety Car goes: the race rules' yellow (lanes free by default, the dongle's own pace speed)
  assert.equal(x.R.scDown(x.t), true);
  x.run(300);
  assert.equal(x.R.flag, 'yellow');
  assert.equal(x.R.scOut(), false);
  assert.equal(x.link.tx.race, 'flag');
  assert.equal(x.link.tx.maxSpeed, OL.options({}).paceSpeed);
  assert.equal(x.R.scUp(x.t), true, 'the Safety Car again');
  x.run(300);
  assert.equal(x.link.tx.race, 'flag-nolane');
  x.b.off();
});

test('FS1: lane changes allowed and another pace in the system', () => {
  const x = oxRig({ auto: false, sc: { pace: 60, lanes: 'free' } });
  x.start();
  x.run(6000);
  x.R.setFlag('yellow', x.t);
  x.run(300);
  assert.equal(x.link.tx.race, 'flag');
  assert.equal(x.link.tx.maxSpeed, OR.value(60));
  x.b.off();
});

test('FS3 on oXigen: two cars off the slot within 3 s bring the Safety Car by itself', () => {
  const x = oxRig();
  x.start();
  x.run(9000);
  x.sim.deslot(1);
  x.run(800);
  assert.equal(x.R.flag, '', 'one car off: no Safety Car');
  x.sim.deslot(3);
  x.run(300);
  assert.equal(x.R.flag, 'yellow');
  assert.equal(x.R.scOut(), true);
  const e = evs(x.R, 'scauto')[0];
  assert.deepEqual([e.cars, e.why], [[0, 2], 'cars']);
  assert.equal(evs(x.R, 'raceflag').pop().by, 'auto-sc');
  assert.equal(x.link.tx.race, 'flag-nolane');
  // Race Control: the bar and the call card say why
  const v = x.R.scState();
  assert.deepEqual(v.auto, { cars: [0, 2], why: 'cars' });
  const words = ScUi.stateOf(v, { names: x.R.cars.map((c: Rec) => c.driverName) });
  assert.equal(words.kicker, 'Safety Car · automatic');
  assert.equal(words.title, 'D0 and D2 off together');
  assert.match(
    ScUi.cardHtml(v, { names: x.R.cars.map((c: Rec) => c.driverName) }),
    /Safety Car · 2 cars off.*data-sc="down">Only a yellow/
  );
  x.sim.deslot(1, false);
  x.sim.deslot(3, false);
  x.b.off();
});

test('FS3 on oXigen: one car off the slot for over 10 s brings the Safety Car; the automatic call before it is a plain yellow', () => {
  const x = oxRig({ setup: { oxAutoCall: 2000 } });
  x.start();
  x.run(9000);
  x.sim.deslot(2);
  x.run(2600);
  assert.equal(x.R.flag, 'yellow', 'the automatic call (O4)');
  assert.equal(x.R.scPlain, true, 'one car off is a yellow, not the Safety Car');
  assert.equal(x.R.scOut(), false);
  assert.equal(x.link.tx.race, 'flag', "the race rules' yellow");
  x.run(8000);
  assert.equal(x.R.scOut(), true, 'over 10 s: the Safety Car');
  assert.equal(evs(x.R, 'scauto')[0].why, 'long');
  assert.equal(x.R.cars[1].scAutoAt, IL.deslotsSince(x.R.cars[1]).pop().at);
  assert.equal(x.link.tx.race, 'flag-nolane');
  assert.equal(evs(x.R, 'scauto').length, 1, 'once per deslot');
  x.run(3000);
  assert.equal(evs(x.R, 'scauto').length, 1);
  x.b.off();
});

test('FS3: a call card only: the race suggests the Safety Car and waits', () => {
  const x = oxRig({ setup: { scAutoThen: 'card' } });
  x.start();
  x.run(9000);
  x.sim.deslot(1);
  x.run(500);
  x.sim.deslot(2);
  x.run(300);
  assert.equal(x.R.flag, '');
  assert.deepEqual(x.R.scSuggest.cars, [0, 1]);
  assert.match(ScUi.cardHtml(x.R.scState(), {}), /Safety Car suggested.*data-sc="up">Safety Car/);
  assert.equal(x.R.scUp(x.t), true);
  assert.equal(x.R.scOut(), true);
  assert.equal(x.R.scSuggest, null);
  x.b.off();
});

test('FS4: "Safety Car in this lap", then green when the leader crosses the line: the lanes unlock', () => {
  const x = oxRig({ auto: false });
  x.start();
  x.run(9000);
  x.R.setFlag('yellow', x.t);
  x.run(4000);
  assert.equal(x.R.scInThisLap(x.t), true);
  assert.equal(x.R.scInThisLap(x.t), false, 'called once');
  const v = x.R.scState();
  assert.equal(v.ending, true);
  assert.equal(ScUi.stateOf(v, {}).kicker, 'Safety Car in this lap');
  assert.deepEqual(ScUi.controls(v, true)[0], { act: 'scin', label: 'In this lap · called', key: '', cls: 'primary', disabled: true });
  assert.equal(x.link.tx.race, 'flag-nolane', 'still locked until the leader crosses');
  const lead = x.R.standings()[0].index,
    laps = x.R.cars[lead].laps.length;
  for (let k = 0; k < 400 && x.R.flag === 'yellow'; k++) x.run(50);
  assert.equal(x.R.flag, '');
  assert.equal(x.R.cars[lead].laps.length, laps + 1, "green at the leader's crossing");
  assert.equal(evs(x.R, 'raceflag').pop().by, 'sc-restart');
  assert.equal(evs(x.R, 'safetycar').pop().out, false);
  x.run(300);
  assert.equal(x.link.tx.race, 'run');
  x.b.off();
});

test('crash recovery keeps the Safety Car state: a plain yellow, "in this lap", the places under it', () => {
  const x = oxRig({ auto: false });
  x.start();
  x.run(9000);
  x.R.setFlag('yellow', x.t);
  x.run(2000);
  x.R.scInThisLap(x.t);
  const snap = JSON.parse(JSON.stringify(x.R.snapshot(x.t)));
  x.b.off();
  const R2 = RE.createRace({ ...x.R.cfg, entries: x.R.cfg.entries });
  assert.equal(R2.restore(snap), true);
  assert.equal(R2.scEnding, true);
  assert.equal(R2.scOut(), true);
  assert.deepEqual(
    R2.cars.map((c: Rec) => c.scPos),
    x.R.cars.map((c: Rec) => c.scPos)
  );
});

// ---- the real engine and the Carrera Control Unit (FS5) ----
function cuRig(o: { sc?: Rec; checkLanes?: number }) {
  let t = 1000;
  const sim = CS.createSim({
    now: () => t,
    random: () => 0.5,
    checkLanes: o.checkLanes ?? 2,
    pitMs: 6000,
    cars: [
      { address: 1, lapMs: 6000, noise: 0 },
      { address: 2, lapMs: 6400, noise: 0 },
      { address: 3, lapMs: 7000, noise: 0 }
    ]
  });
  const framer = CP.createFramer('serial'),
    events = new CP.EventTracker(),
    ev = new Set<(e: Rec) => void>(),
    sent: Rec[] = [];
  const link: Rec = {
    connected: true,
    lost: false,
    gap: null,
    versionInfo: CP.versionInfo('5339'),
    status: { start: 0, mode: 0, fuel: [15, 15, 15, 15, 15, 15, 0, 0], pitMask: 0 },
    on: (f: (e: Rec) => void) => (ev.add(f), () => ev.delete(f)),
    onStatus: () => () => {},
    send: (cmd: Rec) => {
      sent.push(cmd);
      return Promise.resolve(true);
    },
    emit: (e: Rec) => ev.forEach(f => f(e))
  };
  const sc = Sc.clean(o.sc || {});
  const R = RE.createRace({
    type: 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    device: 'carrera',
    deviceLaps: true,
    deviceStand: true,
    deslotMs: 25000,
    penalty: PEN,
    safetycar: sc,
    scAuto: Sc.autoConfig({}, sc),
    entries: [0, 1, 2].map(i => ({ lane: i, driverName: 'C' + i }))
  });
  let tracker: Rec | null = null;
  const ctx = {
    eng: () => R,
    phase: () => R.status,
    flag: () => R.flag,
    lights: () => 0,
    setup: {},
    slotIndex: (slot: number) => R.cars.findIndex((c: Rec) => c.lane === slot),
    addressIndex: () => -1,
    crossCar: (i: number, at: number | undefined, _h: boolean, x?: Rec) => (R.status === 'running' ? R.cross(i, at ?? t, x) : false),
    sectorCross: (i: number, sector: number, at: number, x?: Rec) => {
      tracker = tracker || St.createTracker({ count: (o.checkLanes ?? 2) + 1 });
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
  R.start(t);
  const run = (ms: number) => {
    for (const end = t + ms; t < end;) {
      t += 10;
      sim.tick();
      if (t % 100 === 0) R.tick(t);
      if (!inFlight) {
        inFlight = true;
        sim.write(CP.frame({ cmd: 'poll' }));
      }
    }
  };
  return {
    sim,
    R,
    b,
    sent,
    run,
    get t() {
      return t;
    }
  };
}

test('FS5 on Carrera: the virtual Safety Car by the speed word by default (no PACE CAR key, no target lap); the order checked from the tower', () => {
  const x = cuRig({});
  x.run(20000);
  x.sent.length = 0;
  x.R.setFlag('yellow', x.t);
  x.b.sync();
  const speed = x.sent.filter(c => c.cmd === 'program' && c.setting === 'speed');
  assert.equal(speed.length, 3, 'every car one speed level down (J0)');
  assert.ok(speed.every(c => c.value === CP.valueOfLevel(CR.SLOW_LEVEL.vsc, 'speed')));
  assert.equal(x.sent.filter(c => c.cmd === 'press').length, 0, 'no PACE CAR key');
  assert.equal(x.R.yellow.target, 0);
  assert.deepEqual(
    ScUi.pills(x.R.scState()).map((p: Rec) => p.text),
    ['Virtual Safety Car', 'No overtaking', 'Pit work 50 %']
  );
  // green: the speed back
  x.R.setFlag('yellow', x.t + 100);
  x.sent.length = 0;
  x.b.sync();
  assert.ok(x.sent.filter(c => c.cmd === 'program' && c.setting === 'speed').every(c => c.value === 15));
  x.b.off();
});

test('FS5 on Carrera: the PACE CAR key when the system says so, and then the target lap applies', () => {
  const x = cuRig({ sc: { cuMode: 'pace' } });
  x.run(20000);
  x.sent.length = 0;
  x.R.setFlag('yellow', x.t);
  x.b.sync();
  assert.deepEqual(
    x.sent.filter(c => c.cmd === 'press').map(c => c.key),
    [1]
  );
  assert.equal(x.sent.filter(c => c.cmd === 'program').length, 0);
  assert.equal(x.R.yellow.target, 15000);
  x.b.off();
});

test('FS3 on Carrera: two slow Check Lanes sectors in one lap bring the Safety Car', () => {
  const x = cuRig({});
  x.run(30000);
  assert.equal(x.R.flag, '');
  x.sim.pit(1);
  x.sim.pit(2);
  x.run(20000);
  assert.equal(x.R.scOut(), true);
  const e = evs(x.R, 'scauto')[0];
  assert.deepEqual([e.cars, e.why], [[0, 1], 'cars']);
  x.b.off();
});
