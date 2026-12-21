'use strict';
// Race systems rework, the foundation (docs/previews/race-systems-overview.html, "the core idea"): one incident ledger per car that every race
// system reads (renderer/incidentledger.ts). The ledger on its own (deslots with their time off, contacts, pit-lane passes, standstills, the
// trigger per lap, clean laps, the summary and the setup's cost lines); then the real engine fed by the two virtual devices: the oXigen dongle
// (OxigenSim with its drivers, through the real binding) and the Carrera Control Unit with Check Lanes (CarreraSim, through the real binding);
// the Damage System, the best lap and the BoP pace reading it; and crash recovery (the snapshot keeps it exactly).
const test = require('node:test');
const assert = require('node:assert/strict');
const IL = require('../renderer/incidentledger.js');
const RE = require('../renderer/engine.js');
const Dm = require('../renderer/damage.js');
const B = require('../renderer/bop.js');
const OL = require('../renderer/oxigenlink.js');
const OP = require('../renderer/oxigenprotocol.js');
const OS = require('../renderer/oxigensim.js');
const CP = require('../renderer/carreraprotocol.js');
const CS = require('../renderer/carrerasim.js');
const CR = require('../renderer/carrerarace.js');
const St = require('../renderer/sectortimes.js');

type Rec = Record<string, any>; // any: the stand-ins of these tests and what they record, read back by name
const car = (laps: number[] = []) => ({ laps }) as Rec;
const near = (v: number | null, want: number, tol: number, what: string) =>
  assert.ok(v !== null && Math.abs(v - want) <= tol, `${what}: ${v}, want ${want} ± ${tol}`);

// ---- the ledger on its own ----
test('deslots: the time off the slot from the off and on edges; a second off while off is the same deslot', () => {
  const cars = [car([5000, 5100]), car()];
  const a = IL.deslotOff(cars, 0, 12000);
  assert.equal(a.entry.lap, 2, 'the lap being driven');
  assert.equal(a.entry.src, 'device');
  assert.equal(IL.offSince(cars[0]), 12000);
  assert.equal(IL.deslotOff(cars, 0, 12500), null, 'already off');
  assert.equal(IL.offTimeOf(a.entry, 13000), 1000, 'open: until now');
  assert.equal(IL.offTimeOf(a.entry), null, 'open, no now: not known yet');
  IL.deslotOn(cars[0], 14250);
  assert.equal(IL.offTimeOf(a.entry), 2250);
  assert.equal(IL.offSince(cars[0]), null);
  assert.equal(IL.deslotOn(cars[0], 15000), null, 'not off');
  assert.equal(cars[0].ledger.sig, 'device');
  assert.deepEqual(
    IL.deslotsSince(cars[0]).map((x: Rec) => x.lap),
    [2]
  );
  assert.equal(IL.deslotsSince(cars[0], 3).length, 0);
});

test('contacts: two cars off within 0.6 s, on both cars; 0.7 s apart is none', () => {
  const cars = [car([1]), car([1, 2]), car()];
  IL.deslotOff(cars, 0, 10000);
  const b = IL.deslotOff(cars, 1, 10550);
  assert.deepEqual(b.contacts, [0]);
  assert.equal(IL.contactsOf(cars[0])[0].with, 1);
  assert.equal(IL.contactsOf(cars[1])[0].with, 0);
  assert.equal(IL.contactsOf(cars[1])[0].lap, 2);
  const c = IL.deslotOff(cars, 2, 11250);
  assert.deepEqual(c.contacts, [], '0.7 s after the last one');
  // an estimated deslot never makes a contact
  const d = [car(), car()];
  IL.estimate(d[0], 5000, { how: 'lap', ms: 4000 });
  assert.deepEqual(IL.deslotOff(d, 1, 5100).contacts, []);
});

test('pit-lane passes and standstills; leaving the pit lane ends a standstill', () => {
  const c = car([5000]);
  assert.equal(IL.stand(c, false, 1), null);
  IL.pit(c, true, 20000);
  assert.equal(IL.pit(c, true, 20100), null, 'already in');
  IL.stand(c, true, 21000);
  assert.equal(IL.standingSince(c), 21000);
  IL.stand(c, false, 23500);
  IL.stand(c, true, 24000);
  IL.pit(c, false, 25000);
  assert.equal(IL.inPitSince(c), null);
  assert.equal(IL.pitPasses(c).length, 1);
  assert.equal(IL.offTimeOf(IL.pitPasses(c)[0]), 5000);
  assert.equal(IL.standstills(c).length, 2);
  assert.equal(IL.standstillMs(c), 3500, '2.5 s and the 1 s cut short by the pit exit');
});

test('the trigger per lap, the lane changes per lap', () => {
  const c = car([1, 2, 3]);
  IL.trigger(c, 2, [127, 127, 0, 64]);
  assert.deepEqual(IL.triggerOfLap(c, 2), { mean: 62.6, full: 50 });
  assert.equal(IL.triggerOfLap(c, 1), null);
  assert.equal(IL.trigger(c, 3, []), null);
  c.laneChanges = { up: 2, down: 1, perLap: [1, , 2] };
  assert.equal(IL.lanesOfLap(c, 2), 2);
  assert.equal(IL.lanesOfLap(c, 1), 0, 'a lap without a press');
  assert.equal(IL.lanesOfLap(car(), 0), null, 'no lane changes reported (Carrera)');
});

test('clean laps: a deslot, a contact, a flag, a pit-lane pass; without a signal null (the older rules decide)', () => {
  const c = car();
  for (let k = 0; k < 3; k++) {
    assert.equal(IL.lapClosed(c, k), true);
    c.laps.push(5000);
  }
  assert.equal(IL.cleanLap(c, 0), null, 'nothing judges the laps yet');
  IL.ensure(c, 'device');
  assert.equal(IL.cleanLap(c, 0), true);
  IL.deslotOff([c], 0, 1);
  IL.deslotOn(c, 2);
  assert.equal(IL.lapClosed(c, 3), false);
  c.laps.push(9000);
  // a deslot still open when the lap closes makes this lap and the next not clean
  IL.deslotOff([c], 0, 3);
  assert.equal(IL.lapClosed(c, 4), false);
  c.laps.push(9000);
  IL.deslotOn(c, 4);
  assert.equal(IL.lapClosed(c, 5, { from: 3.5 }), false, 'the deslot was open in it');
  c.laps.push(5000);
  assert.equal(IL.lapClosed(c, 6, { flag: true }), false, 'a yellow flag in the lap');
  c.laps.push(5000);
  IL.pit(c, true, 10);
  assert.equal(IL.lapClosed(c, 7), false, 'a pass through the pit lane');
  c.laps.push(5000);
  IL.pit(c, false, 11);
  c.laps.push(5000);
  assert.equal(IL.lapClosed(c, 9, { from: 12 }), true, 'the pass ended before it began');
  c.laps.push(5000);
  assert.deepEqual(c.ledger.x, [3, 4, 5, 6, 7]);
  assert.equal(IL.cleanLap(c, 9), true);
  assert.equal(IL.notClean(c, 4), true);
  // a sector that closed an earlier lap marks it afterwards (Carrera's last sector comes after the lap)
  IL.estimate(c, 50, { how: 'sector', lap: 9, ms: 4000, sector: 3 });
  assert.equal(IL.cleanLap(c, 9), false);
  // the review takes lap 4 out of the race: the laps after it come one sooner
  IL.removeLap(c, 4);
  assert.deepEqual(c.ledger.x, [3, 4, 5, 6, 8]);
  assert.equal(c.ledger.e.find((x: Rec) => x.how === 'sector').lap, 8);
});

test('the resume moves what is open with the clock; the view asks the same questions', () => {
  const c = car([1]);
  IL.deslotOff([c], 0, 1000);
  IL.shift(c, 5000);
  assert.equal(IL.offSince(c), 6000);
  IL.deslotOn(c, 7000);
  const v = IL.view(c);
  assert.equal(v.offTimeOf(v.deslotsSince(0)[0]), 1000);
  assert.equal(v.judged(), true);
  assert.equal(v.cleanLap(0), true);
});

test('Check Lanes: the sector a crossing closed, its best, and whether it is over 3 × the best', () => {
  const sp = { n: 3, cur: [2000, 7000, null], last: [2000, 2100, 6900], best: [1900, 2000, 2050], theo: 5950, laps: 2 };
  assert.deepEqual(IL.sectorCheck(sp, 3, 'split'), { sector: 2, ms: 7000, best: 2000, closed: false, slow: true });
  assert.deepEqual(IL.sectorCheck(sp, 2, 'split'), { sector: 1, ms: 2000, best: 1900, closed: false, slow: false });
  assert.deepEqual(IL.sectorCheck(sp, 1, 'lap'), { sector: 3, ms: 6900, best: 2050, closed: true, slow: true });
  assert.equal(IL.sectorCheck(sp, 1, 'start'), null);
  assert.equal(IL.sectorCheck({ ...sp, cur: [null, null, null] }, 2, 'split'), null, 'a missed Check Lane');
  assert.equal(IL.sectorCheck({ ...sp, best: [null, null, null] }, 3, 'split').slow, false, 'no best yet: nothing to judge');
});

test('the summary saved with a result, added up over heats, the scalars for Live Race, in words', () => {
  const cars = [car([1]), car([1])];
  IL.deslotOff(cars, 0, 1000);
  IL.deslotOn(cars[0], 3500);
  IL.deslotOff(cars, 1, 1200);
  IL.estimate(cars[0], 9000, { how: 'lap', ms: 4000 });
  IL.pit(cars[0], true, 10000);
  IL.stand(cars[0], true, 10500);
  IL.lapClosed(cars[0], 1);
  const s = IL.summary(cars[0], 12000);
  assert.deepEqual(s, {
    deslots: 2,
    estimated: 1,
    offMs: 6500,
    longestMs: 4000,
    contacts: 1,
    pits: 1,
    stands: 1,
    standMs: 1500,
    notClean: 1
  });
  assert.deepEqual(IL.summary(cars[1], 2000), { deslots: 1, offMs: 800, longestMs: 800, contacts: 1 });
  assert.equal(IL.summary(car()), null);
  assert.deepEqual(IL.sum([s, null, { deslots: 1, longestMs: 9000 }]), { ...s, deslots: 3, longestMs: 9000 });
  const l = IL.live(cars[0]);
  assert.equal(l.inPit, true);
  assert.equal(l.standing, true);
  assert.equal(l.off, undefined);
  assert.ok(
    Object.values(l).every(v => typeof v === 'number' || v === true),
    'scalars only'
  );
  assert.equal(
    IL.words(s),
    '2 deslots (1 estimated), 6.5 s off the slot, 1 contact, 1 pit-lane pass, 1.5 s standing in the pit lane, 1 lap not clean'
  );
});

test('the race setup summary: each system adds its line, a system switched off at the start has none', () => {
  const recs: Rec = { damagesystems: [{ id: 'd1', ...Dm.defaults(), deslotMode: 'flat', contactPoints: 0, levels: [], deslotPoints: 2 }] };
  const find = (table: string, id: unknown) => (recs[table] || []).find((x: Rec) => x.id === id) || null;
  const input = (setup: Rec) => ({ setup, find });
  assert.deepEqual(IL.costs.lines(input({ damageSystem: 'd1' })), [{ system: 'Damage', incident: 'A deslot', cost: '2 damage points' }]);
  assert.deepEqual(IL.costs.lines(input({ damageSystem: 'd1', disabledSystems: 'damage' })), []);
  assert.deepEqual(IL.costs.lines(input({})), [], 'no Damage System chosen');
  assert.match(IL.costs.html(input({})), /No system that is on charges anything/);
  // a system builder's line: added to the end, replaced when added again, one that fails leaves the others
  IL.costs.add('penalty', 'Penalties', () => ({ system: 'Penalties', incident: 'A deslot over the limit', cost: '1 penalty point' }));
  IL.costs.add('fuel', 'Fuel', () => {
    throw Error('broken');
  });
  const html = IL.costs.html(input({ damageSystem: 'd1' }));
  assert.match(html, /<td>A deslot<\/td><td>2 damage points<\/td><td>Damage<\/td>.*A deslot over the limit/);
  IL.costs.add('penalty', 'Penalties', () => null);
  assert.equal(IL.costs.lines(input({ damageSystem: 'd1' })).length, 1);
});

// ---- the real engine and the oXigen dongle (OxigenSim with drivers, through the real binding) ----
function oxRig(o: { cars?: number; damage?: boolean } = {}) {
  let t = 0,
    seed = 11;
  const n = o.cars || 2;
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
          reset: !!s.reset,
          firmware: '',
          fwController: '',
          fwCar: '',
          lastLapMs: null,
          glitches: 0,
          resets: 0
        };
      })
  };
  sim.onData((bytes: Uint8Array) => {
    for (const e of trackers.push(OP.decodeRecord(bytes), t)) listeners.forEach(f => f(e));
  });
  const cfg = {
    type: 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    deviceLaps: true,
    deviceDeslots: true,
    deslotMs: 25000,
    ...(o.damage === false ? {} : { damage: Dm.clean({ ...Dm.defaults(), deslotMode: 'flat' }, 25) }),
    entries: Array.from({ length: n }, (_, i) => ({ lane: i, driverId: 'd' + i, carId: 'c' + i, driverName: 'D' + i }))
  };
  const R = RE.createRace(cfg);
  const ctx = {
    eng: () => R,
    phase: () => R.status,
    flag: () => R.flag,
    lights: () => 0,
    setup: { carControl: 'off' },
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
    trackcall() {},
    timingFault() {},
    notice() {},
    log() {},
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
      if (t % 100 === 0) R.tick(t);
      if (t % 250 === 0) b.tick(t);
    }
  };
  return {
    sim,
    R,
    b,
    cfg,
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

test('oXigen (virtual dongle with drivers): deslot timing, contacts, the trigger and lane changes per lap, damage and clean laps', () => {
  const x = oxRig();
  x.start();
  x.run(20000);
  const [a, b] = x.R.cars;
  assert.ok(a.laps.length >= 3, 'laps: ' + a.laps.length);
  // the trigger of each lap comes with it; the lane changes are the binding's
  const k = a.laps.length - 1,
    tr = IL.triggerOfLap(a, k);
  assert.ok(tr && tr.mean > 30 && tr.mean < 100 && tr.full > 0, 'trigger of lap ' + k + ': ' + JSON.stringify(tr));
  assert.equal(typeof IL.lanesOfLap(a, k), 'number');
  assert.equal(IL.cleanLap(a, 1), true, 'the device judges every lap');
  // two cars off within 0.6 s: a contact on both; their time off from the on-track edge
  const offAt = x.t;
  x.sim.deslot(1);
  x.run(300);
  x.sim.deslot(2);
  x.run(700);
  x.sim.deslot(2, false);
  x.run(1500);
  x.sim.deslot(1, false);
  x.run(100);
  const da = IL.deslotsSince(a).pop(),
    db = IL.deslotsSince(b).pop();
  near(da.at, offAt, 30, 'car 1 off');
  near(IL.offTimeOf(da), 2500, 50, 'car 1 time off');
  near(IL.offTimeOf(db), 700, 50, 'car 2 time off');
  assert.equal(IL.contactsOf(a).length, 1);
  assert.equal(IL.contactsOf(a)[0].with, 1);
  assert.equal(IL.contactsOf(b)[0].with, 0);
  assert.ok(
    x.R.events.some((e: Rec) => e.type === 'contact' && e.car === 1 && e.with === 0),
    'logged as a contact'
  );
  assert.equal(a.dmg, 1, 'the Damage System reads the deslot: its deslot points');
  assert.equal(b.dmg, 1);
  // 0.8 s apart: no contact
  x.sim.deslot(1);
  x.run(800);
  x.sim.deslot(2);
  x.run(500);
  x.sim.deslot(1, false);
  x.sim.deslot(2, false);
  x.run(12000);
  assert.equal(IL.contactsOf(a).length, 1);
  assert.equal(IL.deslotsSince(a).length, 2);
  // the laps with a deslot are not clean: no best lap, no BoP pace, no pace reference
  const dirty = a.ledger.x;
  assert.ok(dirty.includes(da.lap), `lap ${da.lap} of the deslot is not clean: ${dirty}`);
  assert.ok(!dirty.includes(0) && IL.cleanLap(a, 0), 'lap 1 was clean');
  const bopCfg = { window: 50, minLaps: 1, measure: 'average' };
  const cleanLaps = a.laps.filter((_: number, n: number) => !dirty.includes(n) && !a.bad[n] && !a.pitLaps.includes(n));
  near(B.paceOf(a, bopCfg), cleanLaps.reduce((s: number, v: number) => s + v, 0) / cleanLaps.length, 0.001, 'BoP pace of the clean laps');
  // make a dirty lap the fastest: it is no best lap
  a.laps[da.lap] = 100;
  x.R.setInvalid(0, 0, true);
  x.R.setInvalid(0, 0, false);
  assert.notEqual(a.best, 100, 'a lap with a deslot is no best lap');
  // the summary saved with the result
  const s = IL.summary(a, x.t);
  assert.equal(s.deslots, 2);
  assert.equal(s.contacts, 1);
  assert.ok(s.notClean >= 2);
  x.b.off();
});

test('oXigen: a pit-lane pass and a standstill (trigger 0 in the pit lane)', () => {
  const x = oxRig({ damage: false });
  x.start();
  x.run(12000);
  const a = x.R.cars[0];
  const inAt = x.t;
  x.sim.pit(1);
  x.run(1000);
  x.sim.throttle(1, 0);
  const standAt = x.t;
  x.run(3000);
  x.sim.car(1).power = undefined; // (the driver drives again)
  x.run(1000);
  x.sim.pit(1, false);
  x.run(6000);
  const p = IL.pitPasses(a);
  assert.equal(p.length, 1);
  near(p[0].at, inAt, 30, 'pit in');
  near(IL.offTimeOf(p[0]), 5000, 50, 'time in the pit lane');
  const st = IL.standstills(a);
  assert.equal(st.length, 1);
  near(st[0].at, standAt, 300, 'standstill from');
  near(IL.standstillMs(a), 3000, 300, 'standing still');
  assert.ok(a.ledger.x.includes(p[0].lap), 'the lap with the pass is not clean');
  assert.equal(IL.pitPasses(x.R.cars[1]).length, 0);
  x.b.off();
});

test('crash recovery: the ledger comes back exactly, and an open deslot goes on without the time the race stood', () => {
  const x = oxRig();
  x.start();
  x.run(15000);
  x.sim.deslot(1);
  x.run(1200);
  const snap = x.R.snapshot(x.t),
    at = x.t;
  const before = JSON.stringify(x.R.cars.map((c: Rec) => c.ledger));
  x.b.off();
  const R2 = RE.createRace(x.cfg);
  assert.equal(R2.restore(JSON.parse(JSON.stringify(snap))), true);
  assert.equal(JSON.stringify(R2.cars.map((c: Rec) => c.ledger)), before, 'exactly the same ledgers');
  const open = IL.deslotsSince(R2.cars[0]).pop(),
    offAt = open.at;
  assert.equal(open.open, true);
  assert.equal(R2.status, 'paused');
  // the app starts again much later: its clock is elsewhere; the race resumes and the car is back on the slot a second later
  const t2 = 500000;
  R2.resume(t2);
  assert.equal(R2.deslotEnd(0, t2 + 1000), true);
  assert.equal(IL.offTimeOf(open), at - offAt + 1000, 'the time off before the crash and after the resume, not the time between');
  near(IL.offTimeOf(open), 2200, 40, 'about 1.2 s before the crash and 1 s after');
  // the flag moment is kept too
  R2.setFlag('yellow', t2 + 2000);
  assert.equal(R2.flagSeen, t2 + 2000);
  const s2 = R2.snapshot(t2 + 3000);
  assert.equal(s2.flagSeen, t2 + 2000);
});

test('the engine: a flag makes the lap not clean on oXigen; on an analogue track nothing judges the laps (the older rules decide)', () => {
  const R = RE.createRace({
    type: 'practice',
    minLap: 800,
    deviceLaps: true,
    deviceDeslots: true,
    entries: [{ lane: 0, driverName: 'A' }]
  });
  R.start(0);
  R.cross(0, 100);
  R.cross(0, 5100);
  R.setFlag('yellow', 6000);
  R.setFlag('yellow', 7000);
  R.cross(0, 10100);
  R.cross(0, 15100);
  assert.deepEqual(R.cars[0].ledger.x, [1], 'the yellow came and went in lap 2');
  assert.equal(R.ledgerOf(0).cleanLap(2), true);
  assert.equal(R.cars[0].best, 5000);
  // a pause in a yellow: the laps around it stay not clean, the time moves with the resume
  const A = RE.createRace({ type: 'practice', minLap: 800, entries: [{ lane: 0, driverName: 'A' }] });
  A.start(0);
  A.cross(0, 100);
  A.cross(0, 5100);
  A.setFlag('yellow', 6000);
  A.cross(0, 10100);
  assert.equal(A.ledgerOf(0).cleanLap(1), null, 'analogue: not judged');
  assert.equal(A.cars[0].best, 5000, 'the yellow lap is no faster, and counts by the older rules');
});

test('the slow-lap guess reads the ledger: an estimated deslot, the same Damage points as before', () => {
  const R = RE.createRace({
    type: 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    deslotMs: 9000,
    damage: Dm.clean(Dm.defaults(), 9),
    entries: [{ lane: 0, driverName: 'A' }]
  });
  R.start(0);
  R.cross(0, 100);
  R.cross(0, 5100);
  R.cross(0, 17100);
  const d = R.ledgerOf(0).deslotsSince(0);
  assert.equal(d.length, 1);
  const L = R.cars[0].laps;
  assert.deepEqual({ src: d[0].src, how: d[0].how, lap: d[0].lap, ms: d[0].ms }, { src: 'estimate', how: 'lap', lap: 1, ms: L[1] - L[0] });
  assert.equal(R.cars[0].dmg, 1);
  assert.equal(R.ledgerOf(0).cleanLap(1), null, 'a guess judges no lap: the older rules decide');
  // a lap with a pit stop is slow for other reasons
  R.block(0, 18000);
  R.unblock(0, 30000);
  R.cross(0, 31000);
  assert.equal(R.ledgerOf(0).deslotsSince(0).length, 1);
});

// ---- the real engine and the Carrera Control Unit with Check Lanes (CarreraSim, through the real binding) ----
function cuRig(o: { checkLanes: number; deslotMs?: number; pitMs?: number }) {
  let t = 1000;
  const sim = CS.createSim({
    now: () => t,
    random: () => 0.5,
    checkLanes: o.checkLanes,
    pitMs: o.pitMs ?? 9000,
    cars: [
      { address: 1, lapMs: 6000, noise: 0 },
      { address: 2, lapMs: 7500, noise: 0 }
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
    deviceLaps: true,
    deslotMs: o.deslotMs ?? 25000,
    damage: Dm.clean(Dm.defaults(), 25),
    entries: [
      { lane: 0, driverName: 'A' },
      { lane: 1, driverName: 'B' }
    ]
  });
  let tracker: Rec | null = null;
  // (as race.ts: the sector tracker, its splits on the cars, and a closed sector to the ledger)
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
      tracker = tracker || St.createTracker({ count: o.checkLanes ? o.checkLanes + 1 : 0 });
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
    link,
    run,
    get t() {
      return t;
    }
  };
}

test('Carrera with Check Lanes: a sector over 3 × its best is an estimated deslot; the lap is not clean; Damage reads it', () => {
  const x = cuRig({ checkLanes: 2 });
  x.run(30000);
  const a = x.R.cars[0];
  assert.ok(a.splits && a.splits.n === 3, 'three sectors');
  assert.equal(IL.deslotsSince(a).length, 0, 'no deslot in steady laps');
  assert.equal(a.ledger.sig, 'sector', 'the Check Lanes judge the laps');
  // the car stands 9 s in a sector (off the slot, the marshal puts it back)
  x.sim.pit(1);
  const lapOf = a.laps.length;
  x.run(25000);
  const d = IL.deslotsSince(a);
  assert.equal(d.length, 1, 'one estimated deslot');
  assert.equal(d[0].src, 'estimate');
  assert.equal(d[0].how, 'sector');
  assert.equal(d[0].lap, lapOf);
  // (the sector's time over its best: the 9 s stop and the part of the leg it had driven, which it drives again)
  assert.ok(d[0].ms >= 9000 && d[0].ms <= 11100, 'the time it lost: ' + d[0].ms);
  assert.equal(IL.cleanLap(a, lapOf), false);
  assert.equal(IL.cleanLap(a, 1), true);
  assert.equal(a.dmg, 1, 'the Damage System reads the estimated deslot');
  assert.equal(IL.contactsOf(a).length, 0, 'an estimate makes no contact');
  assert.ok(a.best !== null && a.best < 7000, 'the slow lap is no best lap');
  assert.equal(IL.deslotsSince(x.R.cars[1]).length, 0);
  x.b.off();
});

test('Carrera without Check Lanes: the slow-lap guess, once the Race Director says it was a slow lap (a crossing may have been missed), marked as estimated', () => {
  const x = cuRig({ checkLanes: 0, deslotMs: 9000, pitMs: 6000 });
  x.run(20000);
  const a = x.R.cars[0];
  x.sim.pit(1);
  x.run(20000);
  assert.equal(IL.deslotsSince(a).length, 0, 'not by itself: the lap is about two laps long');
  const card = x.b.card();
  assert.match(card, /Missed lap\?/);
  assert.equal(x.b.act('missedSlow', Number(/data-arc-id="(\d+)"/.exec(card)![1])), true);
  const d = IL.deslotsSince(a);
  assert.equal(d.length, 1);
  assert.deepEqual([d[0].src, d[0].how], ['estimate', 'lap']);
  assert.equal(d[0].ms, Math.round(a.laps[d[0].lap] - Math.min(...a.laps.slice(0, d[0].lap))), 'the time the lap lost');
  assert.ok(d[0].ms >= 6000, 'the 6 s stop at least: ' + d[0].ms);
  assert.equal(a.dmg, 1);
  assert.equal(IL.cleanLap(a, d[0].lap), null, 'no device signal: the older rules decide');
  x.b.off();
});

test('Carrera: the pit bit is a pass through the pit lane and a standstill, cleared on throttle', () => {
  const x = cuRig({ checkLanes: 0 });
  x.run(10000);
  const inAt = x.t;
  x.link.emit({ type: 'pit', address: 1, inPit: true });
  x.run(4000);
  x.link.emit({ type: 'pit', address: 1, inPit: false });
  x.run(1000);
  const a = x.R.cars[0];
  const p = IL.pitPasses(a);
  assert.equal(p.length, 1);
  near(p[0].at, inAt, 10, 'in');
  near(IL.offTimeOf(p[0]), 4000, 10, 'in the pit lane');
  near(IL.standstillMs(a), 4000, 10, 'the pit bit stands for the stop');
  assert.equal(IL.standstills(a)[0].src, 'device');
  x.b.off();
});
