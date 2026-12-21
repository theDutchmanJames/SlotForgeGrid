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

test('C21: on Carrera the virtual Safety Car needs "Reprogram the speed during a race"; without it the PACE CAR key holds the field', () => {
  const sc = Sc.clean({ target: 15 });
  assert.equal(Sc.onDevice(sc, 'carrera', {}).cuMode, 'pace', 'cuSlow off (the default)');
  assert.equal(Sc.onDevice(sc, 'carrera', { cuSlow: 'on' }).cuMode, 'vsc');
  assert.equal(Sc.onDevice(sc, 'oxigen', {}), sc, 'other devices: as it is');
  assert.equal(Sc.onDevice(null, 'carrera', {}), null);
  assert.equal(Sc.targetApplies(Sc.onDevice(sc, 'carrera', {}), 'carrera'), true, 'the PACE CAR key: the target lap applies');
  assert.deepEqual(
    ScUi.pills({ ...Sc.onDevice(sc, 'carrera', {}), out: true, device: 'carrera', overtake: 'points', target: 0, pit: 0 }).map(
      (p: Rec) => p.text
    )[0],
    'PACE CAR key'
  );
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
function cuRig(o: { sc?: Rec; checkLanes?: number; setup?: Rec }) {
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
    safetycar: Sc.onDevice(sc, 'carrera', o.setup || {}), // (as race.ts: the virtual Safety Car only with cuSlow on)
    scAuto: Sc.autoConfig({}, sc),
    entries: [0, 1, 2].map(i => ({ lane: i, driverName: 'C' + i }))
  });
  let tracker: Rec | null = null;
  const ctx = {
    eng: () => R,
    phase: () => R.status,
    flag: () => R.flag,
    lights: () => 0,
    setup: o.setup || {},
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

test('FS5 on Carrera: the virtual Safety Car by the speed word by default when the speed is reprogrammed during a race (no PACE CAR key, no target lap); the order checked from the tower', () => {
  const x = cuRig({ setup: { cuSlow: 'on' } });
  x.run(20000);
  x.sent.length = 0;
  x.R.setFlag('yellow', x.t);
  x.b.sync();
  const speed = x.sent.filter(c => c.cmd === 'program' && c.setting === 'speed');
  assert.equal(speed.length, 3, 'every car one speed level down (J0)');
  assert.ok(
    speed.every(c => c.value === CP.valueOfLevel(9, 'speed')),
    'each car one level below its own (10: 9, review FS12)'
  );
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

// ---- the review of the combined race systems: each finding reproduced, then fixed ----
const CC = require('../renderer/carcontrol.js');
const Rk = require('../renderer/rookie.js');
const Ps = require('../renderer/pushsave.js');
const BC = require('../renderer/bopcarrera.js');
const En = require('../renderer/endurance.js');
const { oxRig: fairRig } = require('./support/racesystems-rig');

test('review FS1: a time penalty is no place lost on the track: the overtaking check judges the track order', () => {
  const R = duel();
  assert.equal(R.addPoints(0, 5, 17000), true, 'A gets 5 points (5 s) from the Race Director under the Safety Car');
  R.cross(0, 20000); // (A crosses first, still ahead on the track)
  R.cross(1, 21000); // (B follows a second behind)
  assert.equal(R.cars[1].points, 0, 'B passed nobody');
  assert.equal(evs(R, 'scpass').length, 0);
});

test("review FS2: a pit-lane pass or a deslot that began before the passer's lap and ended in it excuses the car passed", () => {
  let R = duel();
  R.ledgerPit(0, true, 15800);
  R.ledgerPit(0, false, 19000); // (A in the pit lane from before B's lap began, 16000, until 19000)
  R.cross(1, 20000);
  R.cross(0, 21000);
  assert.equal(R.cars[1].points, 0, 'the pit lane');
  R = duel();
  R.deslot(0, 15900);
  R.deslotEnd(0, 18000);
  R.cross(1, 20000);
  R.cross(0, 21000);
  assert.equal(R.cars[1].points, 0, 'off the slot');
});

test('review FS3: the Carrera break card works in speed levels: the presets as levels, the Club level 7', () => {
  assert.deepEqual(BC.PRESET, { kid: 5, rookie: 6, club: 7, pro: 9 });
  assert.equal(BC.CLUB, 7);
  const mk = (lane: number, key: string, ms: number) => ({
    lane,
    address: lane + 1,
    driverName: 'D' + lane,
    ccLevel: { key, name: key, pct: 90, min: 0 },
    laps: [ms, ms, ms],
    bad: [],
    pitLaps: [],
    invalid: []
  });
  const rows = BC.plan([mk(0, 'club', 5000), mk(1, 'club', 5300), mk(2, 'pro', 5200), mk(3, 'rookie', 6000)], {
    bop: true,
    rookie: { mode: 'earn' },
    known: {}
  });
  assert.deepEqual(
    rows.map((r: Rec) => r.now),
    [7, 7, 9, 6],
    'the level of each preset'
  );
  assert.equal(rows[3].to, 7, 'a clean rookie heat: one level up, to the Club level');
  assert.ok(rows.every((r: Rec) => r.to >= 1 && r.to <= 10));
});

test('review FS4: a pass under green in the lap the Safety Car came out is not judged', () => {
  const R = duel();
  // (duel's yellow came at 16000; this race gets it later) lap 4 under green: B passes A at about 18000, the Safety Car at 19500
  const S = RE.createRace({ ...R.cfg });
  S.start(0);
  S.cars.forEach((c: Rec) => (c.started = true));
  for (let k = 1; k <= 3; k++) {
    S.cross(0, k * 5000);
    S.cross(1, k * 5000 + 1000);
  }
  S.setFlag('yellow', 19500);
  S.cross(1, 20000);
  S.cross(0, 20400);
  assert.equal(S.cars[1].points, 0, 'B passed before the Safety Car came out');
  assert.equal(evs(S, 'scpass').length, 0);
  // the crossing is the new reference: a pass in the next lap counts
  S.cross(0, 25000);
  S.cross(1, 25500);
  assert.equal(S.cars[0].points, 2, 'A passes B under the Safety Car');
});

test('review FS5: practice and qualifying run no overtaking check (a better lap is no pass)', () => {
  for (const type of ['qualifying', 'practice']) {
    const R = RE.createRace({
      type,
      laps: 0,
      timeMs: 600000,
      device: 'oxigen',
      entries: [0, 1, 2].map(i => ({ lane: i, driverName: 'ABC'[i] })),
      safetycar: Sc.clean({}),
      penalty: PEN
    });
    R.start(0);
    R.cars.forEach((c: Rec) => (c.started = true));
    R.cross(0, 5000);
    R.cross(1, 5500);
    R.cross(2, 6000);
    R.cross(0, 10000);
    R.cross(1, 10600);
    R.cross(2, 11200);
    R.setFlag('yellow', 12000);
    R.cross(2, 16100);
    R.cross(0, 21000);
    R.cross(1, 21600);
    assert.deepEqual(
      R.cars.map((c: Rec) => c.points),
      [0, 0, 0],
      type
    );
    assert.equal(evs(R, 'scpass').length, 0, type);
  }
});

test('review FS6: after "Only a yellow" the next random flag is the Safety Car again', () => {
  let s = 1;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const sc = Sc.clean({ rndOn: 'on', rndMode: 'exact', rndMin: 2, rndLen: 30, rndFrom: 10, rndTo: 90, rndGap: 10 });
  const R = RE.createRace({
    type: 'timed',
    duration: 15,
    device: 'oxigen',
    entries: [0, 1].map(i => ({ lane: i, driverName: 'AB'[i] })),
    safetycar: sc,
    penalty: PEN,
    rnd
  });
  R.start(0);
  R.cars.forEach((c: Rec) => (c.started = true));
  let did = 0,
    second: boolean | null = null;
  for (let t = 0; t < 900000 && R.status === 'running' && second === null; t += 100) {
    R.tick(t);
    if (t % 5000 === 0 && t > 0) R.cross(0, t);
    if (t % 5000 === 1000 && t > 1000) R.cross(1, t);
    if (did === 0 && R.rndInfo().up && R.scOut()) {
      did = 1;
      R.scDown(t); // ("Only a yellow")
    } else if (did === 1 && !R.rndInfo().up && R.flag === '') did = 2;
    else if (did === 2 && R.flag === 'yellow') second = R.scOut();
  }
  assert.equal(did, 2, 'the first random flag went');
  assert.equal(second, true, 'the second random flag is the Safety Car');
});

test('review FS7: "Safety Car in this lap" ends at the crossing of the leader of the cars still racing', () => {
  const R = RE.createRace({
    type: 'race',
    laps: 4,
    device: 'oxigen',
    entries: [0, 1, 2].map(i => ({ lane: i, driverName: 'ABC'[i] })),
    safetycar: Sc.clean({})
  });
  R.start(0);
  R.cars.forEach((c: Rec) => (c.started = true));
  for (let k = 1; k <= 4; k++) R.cross(0, k * 5000);
  R.cross(1, 6000);
  R.cross(2, 6500);
  assert.equal(R.cars[0].done, true, 'A has finished');
  R.setFlag('yellow', 21000);
  R.scInThisLap(21500);
  R.cross(1, 24000);
  assert.equal(R.scOut(), false, 'green when B, the leader of the cars still racing, crosses');
});

test('review FS8: rookie protection never makes a Kid faster than its level (at or under 50 %); a Rookie keeps 75 to 88 %', () => {
  const o = CC.options({ carControl: 'on', ccLevels: 'on' }, {});
  const kid: Rec = { ccLevel: CC.levelEntry('kid', {}), laps: [], bad: [], driverId: 'k' };
  const cfg = Rk.config({ rookie: 'on' });
  Rk.reset(kid, cfg);
  assert.ok(CC.limitOf(kid, o).pct <= 50, 'at the start: ' + CC.limitOf(kid, o).pct);
  for (let k = 0; k < 30; k++) {
    kid.laps.push(7000);
    Rk.lap(kid, k, cfg, { clean: true, deslots: 0 });
  }
  assert.equal(kid.rook.pct, 50, 'earned up to the Kid level, no further');
  assert.equal(Rk.view(kid, cfg).to, 50);
  const rookie: Rec = { ccLevel: CC.levelEntry('rookie', {}), laps: [], bad: [], driverId: 'r' };
  Rk.reset(rookie, cfg);
  assert.ok(rookie.rook.pct === 75 && Rk.view(rookie, cfg).to === 88, "a Rookie keeps the preview's 75 to 88 %");
});

test('review FS9: Push & Save gives a lap with a deslot the usual wear, not "saving"', () => {
  assert.equal(Ps.lapEffect(Ps.clean({ mode: 'median' }), { lapMs: 5500, ref: 5000, lapNo: 5, deslot: true }).why, 'deslot');
  const R = RE.createRace({
    type: 'race',
    laps: 30,
    device: 'oxigen',
    deviceLaps: true,
    deviceDeslots: true,
    entries: [{ lane: 0, driverName: 'A' }],
    pushsave: Ps.clean({ mode: 'median', effort: 'time' })
  });
  R.start(0);
  for (let k = 1; k <= 5; k++) R.cross(0, k * 5000);
  R.deslot(0, 27000);
  R.deslotEnd(0, 27500);
  R.cross(0, 30500); // (a lap 10 % slower: the deslot)
  assert.deepEqual([R.cars[0].psNow.k, R.cars[0].psNow.w], ['normal', 'deslot']);
});

test('review FS10: the Carrera break card plans per driver, each at the address of the next heat', () => {
  const mk = (lane: number, id: string, ms: number) => ({
    lane,
    driverId: id,
    driverName: id,
    ccLevel: { key: 'club', name: 'Club', pct: 90, min: 0 },
    laps: [ms, ms, ms],
    bad: [],
    pitLaps: [],
    invalid: []
  });
  // (Swap Seats: the address goes with the lane) the next heat seats the drivers the other way round
  const next: Record<string, number> = { a: 2, b: 1 };
  const rows = BC.plan([mk(0, 'a', 5000), mk(1, 'b', 5400)], { bop: true, known: { 1: 7, 2: 8 }, seat: (c: Rec) => next[c.driverId] });
  const a = rows.find((r: Rec) => r.name === 'a'),
    b = rows.find((r: Rec) => r.name === 'b');
  assert.deepEqual([a.address, a.now, a.at], [2, 7, 8], 'a: its own level (7, at address 1), written to address 2, which holds 8');
  assert.deepEqual([b.address, b.now, b.at], [1, 8, 7]);
});

test('review FS11: in free mode a pass of the pit lane is no swap: held only once the car stands still', () => {
  const x = fairRig({
    entries: [
      {
        lane: 0,
        driverId: 'a',
        driverName: 'Sanne',
        teamId: 'T',
        teamName: 'Polder',
        roster: [
          { id: 'a', name: 'Sanne' },
          { id: 'b', name: 'Thijs' }
        ]
      },
      { lane: 1, driverId: 'z', driverName: 'Solo' }
    ],
    cfg: {
      endurance: En.clean({
        sessionType: 'endurance',
        swapMode: 'free',
        swapUnit: 'laps',
        swapEvery: 20,
        stintMin: 1,
        swapSeconds: 3,
        swapConfirm: 'sensor'
      })
    },
    setup: { carControl: 'on' }
  });
  const a = x.R.cars[0];
  x.start();
  for (let n = 0; n < 400 && a.laps.length < 3; n++) x.run(100);
  const l = x.R.enLook(0, x.t) as Rec;
  assert.equal(l.due, false, 'not due');
  x.sim.pit(1);
  x.run(600);
  assert.ok(!(a.holds && a.holds.swap), 'rolling through the pit lane: not held');
  x.sim.throttle(1, 0); // (it stops of its own accord)
  x.run(600);
  assert.ok(a.holds && a.holds.swap, 'standing still: the swap holds it');
  x.b.off();
});

test('review FS12: the virtual Safety Car drops each car one level below its own', () => {
  const x = cuRig({ setup: { cuSlow: 'on' } });
  x.run(20000);
  x.R.cars[0].carreraSpeed = CP.valueOfLevel(7, 'speed');
  x.sent.length = 0;
  x.R.setFlag('yellow', x.t);
  x.b.sync();
  const speed = x.sent.filter(c => c.cmd === 'program' && c.setting === 'speed');
  assert.equal(speed.find(c => c.address === 0)!.value, CP.valueOfLevel(6, 'speed'), 'level 7: 6');
  assert.equal(speed.find(c => c.address === 1)!.value, CP.valueOfLevel(9, 'speed'), 'level 10: 9');
  x.b.off();
});

test('review FS13: the race log names the cars by their lane', () => {
  const sc = Sc.clean({});
  const R = RE.createRace({
    type: 'race',
    laps: 30,
    device: 'oxigen',
    deviceDeslots: true,
    entries: [
      { lane: 3, driverName: '' },
      { lane: 5, driverName: '' }
    ],
    safetycar: sc,
    scAuto: Sc.autoConfig({}, sc),
    penalty: PEN
  });
  R.start(0);
  R.cars.forEach((c: Rec) => (c.started = true));
  R.cross(0, 5000);
  R.cross(1, 5500);
  R.deslot(0, 6000);
  R.deslot(1, 6500);
  const e = evs(R, 'scauto')[0] || evs(R, 'scsuggest')[0];
  assert.ok(e, 'the Safety Car came');
  assert.match(Sc.moreEventText(e), /car 4 and car 6/);
  assert.match(
    Sc.moreEventText({ type: 'scpass', car: 0, lane: 3, passed: 1, passedLane: 5, points: 1 }),
    /^car 4 passed car 6 under the Safety Car \(1 penalty point\)$/
  );
});

// ---- the fourth review (all systems together in the real app) ----
test('review QA1: cars off the slot in the pit lane bring no Safety Car, no contact card, no automatic call, no deslot', () => {
  const x = oxRig({ setup: { oxAutoCall: 2000 } });
  x.start();
  x.run(9000);
  x.sim.pit(1);
  x.sim.pit(2);
  x.run(600);
  x.sim.throttle(1, 0);
  x.sim.throttle(2, 0);
  x.run(1000);
  assert.ok(x.R.cars[0].blockAt !== null && x.R.cars[1].blockAt !== null, 'both stand in the pit lane');
  x.sim.deslot(1);
  x.run(300);
  x.sim.deslot(2); // (0.3 s apart: a contact on the track)
  x.run(12000); // (longer than the automatic call and the automatic Safety Car's 10 s)
  assert.equal(x.R.flag, '', 'no automatic call, no Safety Car');
  assert.equal(evs(x.R, 'scauto').length + evs(x.R, 'scsuggest').length, 0);
  assert.equal(x.R.calls.length, 0, 'no contact card, no call');
  assert.equal(evs(x.R, 'contact').length, 0);
  assert.equal(IL.deslotsSince(x.R.cars[0]).length + IL.deslotsSince(x.R.cars[1]).length, 0, 'no deslot in the ledger');
  assert.equal(IL.contactsOf(x.R.cars[0]).length, 0);
  x.b.off();
});

test('review QA4: under the Safety Car a Track Call says both; the calls redraw with the Safety Car; a call keeps the lap it came on', () => {
  const R = duel(); // (the Safety Car is out from 16000)
  const v = R.scState();
  const S0 = { key: 'yellow', kicker: 'Yellow flag', title: 'Track call · Car 1', sub: 'A called. Decide below.' };
  assert.deepEqual(ScUi.withCall(S0, v), { ...S0, kicker: 'Safety Car' }, 'the headline: the Safety Car and the call');
  assert.equal(ScUi.withCall(S0, null), S0, 'a plain yellow: as it was');
  assert.notEqual(ScUi.keyOf(v), ScUi.keyOf(null), "the Safety Car is part of the calls' key");
  assert.notEqual(ScUi.keyOf(v), ScUi.keyOf({ ...v, pace: 60 }), 'and its pace');
  const c = R.call(0, 17000);
  assert.equal(c.lap, R.lapsOf(R.cars[0]) + 1, 'the lap of the call');
  R.cross(0, 20000);
  assert.equal(R.calls.find((x: Rec) => x.id === c.id).lap, 4, 'still the lap it was called on, not the lap now');
});
