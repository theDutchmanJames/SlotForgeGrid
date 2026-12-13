'use strict';
// Race systems rework, damage and penalties (docs/previews/race-systems-damage-penalties.html, DP1–DP11, option A of each): the rules on their
// own (damage.ts DP2/DP4, penaltyrules.ts), then the real engine fed by the two virtual devices through their real bindings: the oXigen dongle
// (OxigenSim with its drivers: the commands the binding sends, the points and the penalties given) and the Carrera Control Unit (CarreraSim with
// Check Lanes: the J0 speed words, the host-throttle frames, the drive-through and the stop-go); the contact cards, the jump start, the yellow
// overtakes, the setup summary, and crash recovery.
const test = require('node:test');
const assert = require('node:assert/strict');
const IL = require('../renderer/incidentledger.js');
const RE = require('../renderer/engine.js');
const Dm = require('../renderer/damage.js');
const PR = require('../renderer/penaltyrules.js');
const CC = require('../renderer/carcontrol.js');
const OL = require('../renderer/oxigenlink.js');
const OP = require('../renderer/oxigenprotocol.js');
const OS = require('../renderer/oxigensim.js');
const CP = require('../renderer/carreraprotocol.js');
const CS = require('../renderer/carrerasim.js');
const CR = require('../renderer/carrerarace.js');
const St = require('../renderer/sectortimes.js');

type Rec = Record<string, any>; // any: the stand-ins of these tests and what they record, read back by name
const PEN = { name: 'Points', ruleMode: 'custom', rules: [] };
const ev = (R: Rec, type: string, car?: number) => R.events.filter((e: Rec) => e.type === type && (car === undefined || e.car === car));

// ---- the rules on their own ----
test('DP2: a deslot graded by its time off the slot; an estimate costs the short step; an old record stays flat', () => {
  const g = Dm.clean(Dm.defaults(), 25);
  assert.equal(g.deslot.mode, 'graded');
  const dev = (ms: number | null, open = false) => ({ k: 'deslot', at: 0, lap: 0, src: 'device', ...(open ? { open: true } : { ms }) });
  assert.deepEqual(
    [500, 1999, 2000, 8000, 8001, 30000].map(ms => Dm.deslotCost(g, dev(ms))),
    [1, 1, 2, 2, 3, 3]
  );
  assert.deepEqual(
    [500, 4000, 9000].map(ms => Dm.deslotWord(g, ms)),
    ['Off', 'Crash', 'Heavy crash']
  );
  assert.equal(Dm.deslotCost(g, dev(null, true)), 0, 'an open deslot costs nothing until the car is back');
  assert.equal(Dm.deslotCost(g, { k: 'deslot', at: 0, lap: 0, src: 'estimate', ms: 9000 }), 1, 'an estimate: the short step');
  const old = Dm.clean({ deslotPoints: 3 }, 25);
  assert.equal(old.deslot.mode, 'flat', 'a record saved before the rework keeps its one number');
  assert.equal(Dm.deslotCost(old, dev(9000)), 3);
  assert.equal(Dm.deslotCost(old, dev(null, true)), 3, 'flat: charged as it leaves the slot, as before');
  const own = Dm.clean({ deslotMode: 'graded', deslotShort: 2, deslotMid: 4, deslotLong: 6, deslotShortS: 1, deslotLongS: 5 }, 0);
  assert.deepEqual(
    [900, 1000, 5000, 5001].map(ms => Dm.deslotCost(own, dev(ms))),
    [2, 4, 4, 6]
  );
  assert.equal(g.contactPoints, 2);
});

test('DP4: each damage level has its top speed and brake; Carrera J0 steps; car control reads them', () => {
  const g = Dm.clean(Dm.defaults(), 25);
  assert.deepEqual(
    g.levels.map((l: Rec) => [l.speed, l.brake]),
    [
      [95, 100],
      [88, 90],
      [78, 75],
      [60, 60]
    ]
  );
  assert.deepEqual(
    [0, 1, 2, 3].map(k => Dm.capOf(g, k).steps),
    [1, 1, 2, 4]
  );
  assert.equal(Dm.capOf(g, -1), null);
  const old = Dm.clean({ levels: [{ name: 'L', from: 3, seconds: 5 }] }, 0);
  assert.equal(Dm.capOf(old, 0).speed, null, 'an old level has no speed: the setup step (ccDamage) as before');
  const o = CC.options({ carControl: 'on' });
  const car = { laps: [], dmgLvl: 1, dmgCap: Dm.capOf(g, 1) };
  assert.deepEqual([CC.limitOf(car, o).pct, CC.brakeOf(car, o).pct], [88, 90]);
  assert.equal(CC.chipText(CC.limitOf(car, o).why[0]), 'Medium damage 88 %');
  const oldCar = { laps: [], dmgLvl: 0, dmgCap: Dm.capOf(old, 0) };
  assert.equal(CC.limitOf(oldCar, o).pct, 85, 'the old step: 100 − 15 × 1');
  assert.equal(CC.limitOf(car, CC.options({ carControl: 'off' })).pct, 100, 'car control off: no damage slow-down');
  const held = { laps: [], holds: { repair: { at: 0, until: 9 }, tyres: { at: 0, until: 5 } } };
  const hl = CC.limitOf(held, CC.options({ carControl: 'off' }));
  assert.equal(hl.pct, 0, 'the pit-work hold acts with car control off too');
  assert.equal(hl.why.filter((w: Rec) => w.pct === 0).length, 1, 'one hold however many kinds of work (the shared hold API)');
  assert.equal(CC.chipText(hl.why[0]), 'Held · Repair, Tyre change');
  assert.equal(CC.settingsOf({ laps: [], dtPit: 35 }, o).values.pitSpeed, CC.speedValue(35), 'DP8: the pit-lane speed of a drive-through');
});

test('the options: the preview defaults; nothing without a penalty system; per device', () => {
  const o = PR.options({ penalty: PEN, setup: {}, device: 'oxigen' });
  assert.deepEqual(o.deslots, { free: 3, points: 2, repeat: { count: 3, laps: 5, act: 'slow', pct: 85, for: 2 } });
  assert.deepEqual(o.dt, { laps: 3, stopgo: 5 });
  assert.deepEqual(o.jump, { rule: 'drive', secs: 5, pct: 15 });
  assert.deepEqual(o.yellow, { rule: 'points', points: 2 });
  assert.equal(o.hold, true);
  assert.equal(PR.options({ penalty: null, setup: {}, device: 'oxigen' }).deslots, null);
  const cu = PR.options({ penalty: PEN, setup: { cuJumpRule: 'drive' }, device: 'carrera' });
  assert.equal(cu.jump.rule, 'drive');
  assert.equal(cu.hold, false, 'Carrera holds a car with host throttle only (cuHold)');
  assert.equal(PR.options({ penalty: PEN, setup: { cuHold: 'on' }, device: 'carrera' }).hold, true);
  const an = PR.options({ penalty: PEN, setup: {}, device: 'none' });
  assert.deepEqual([an.yellow.rule, an.jump.rule, an.hold], ['none', 'none', false], 'an analogue track: no device rules');
});

test('the setup summary "What an incident costs": the damage and the penalty lines', () => {
  const recs: Rec = { damagesystems: [{ id: 'd', ...Dm.defaults() }], penaltysystems: [{ id: 'p', ...PEN }] };
  const find = (table: string, id: unknown) => (recs[table] || []).find((x: Rec) => x.id === id) || null;
  const lines = IL.costs.lines({ setup: { damageSystem: 'd', penaltySystem: 'p', oxJumpRule: 'drive' }, find });
  const text = lines.map((l: Rec) => `${l.system}: ${l.incident} = ${l.cost}`);
  assert.ok(text.includes('Damage: A deslot under 2 s (an off) = 1 damage point'), text.join('\n'));
  assert.ok(text.includes('Damage: A deslot over 8 s (a heavy crash) = 3 damage points'));
  assert.ok(text.includes('Damage: A contact (oXigen): the car the Race Director picks = 2 damage points'));
  assert.ok(text.includes('Penalties: A deslot after the first 3 of the race = 2 penalty points'));
  assert.ok(text.includes('Penalties: 3 deslots within 5 laps (repeat offender) = slowed to 85 % for 2 laps (Carrera: a drive-through)'));
  assert.ok(text.includes('Penalties: A drive-through not served within 3 laps = a stop-go of 5 s'));
  assert.ok(text.includes('Start: A jump start = a drive-through'));
  assert.ok(text.includes('Flags: A place gained at the line under yellow = 2 penalty points a place'));
  assert.equal(IL.costs.lines({ setup: { damageSystem: 'd', penaltySystem: 'p', disabledSystems: 'penalty' }, find }).length, 5);
});

// ---- the real engine and the oXigen dongle (OxigenSim with drivers, through the real binding) ----
function oxRig(o: { cars?: number; setup?: Rec; damage?: Rec | null; penalty?: Rec | null; type?: string } = {}) {
  let t = 0,
    seed = 11,
    phase = '';
  const n = o.cars || 2;
  const sim = OS.createSim({ cars: n, drive: true, now: () => t, random: () => (seed = (seed * 16807) % 2147483647) / 2147483647 });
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
  const setup = { carControl: 'on', ...(o.setup || {}) };
  const cfg = {
    type: o.type || 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    deviceLaps: true,
    deviceDeslots: true,
    deslotMs: 25000,
    device: 'oxigen',
    ...(o.damage === null ? {} : { damage: Dm.clean({ ...Dm.defaults(), ...(o.damage || {}) }, 25) }),
    ...(o.penalty === null ? {} : { penalty: RE.penaltyConfig(o.penalty || PEN) }),
    pr: PR.options({ penalty: o.penalty === null ? null : o.penalty || PEN, setup, device: 'oxigen' }),
    entries: Array.from({ length: n }, (_, i) => ({ lane: i, driverId: 'd' + i, carId: 'c' + i, driverName: 'D' + i }))
  };
  const R = RE.createRace(cfg);
  const ctx = {
    eng: () => R,
    phase: () => phase || R.status,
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
    jumpStart: (i: number, at: number) => R.jumpStart(i, at),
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
      if (t % 250 === 0) {
        b.tick(t);
        b.sync(); // (as race.ts: every update of the race screen syncs the device)
      }
    }
  };
  const lastCmd = (id: number, code: string) => {
    for (let k = cmds.length - 1; k >= 0; k--) if (cmds[k][0] === id && cmds[k][1] === code) return cmds[k][2];
    return null;
  };
  return {
    sim,
    R,
    b,
    cfg,
    cmds,
    lastCmd,
    run,
    set phase(p: string) {
      phase = p;
    },
    get t() {
      return t;
    },
    start() {
      phase = '';
      R.start(t);
      b.sync();
    }
  };
}
/** car id off the slot for ms (the marshal puts it back) */
const offFor = (x: Rec, id: number, ms: number) => {
  x.sim.deslot(id);
  x.run(ms);
  x.sim.deslot(id, false);
  x.run(100);
};

test('oXigen: a deslot costs damage by its time off (DP2), the car slows and brakes by its level (DP4): the commands sent', () => {
  const x = oxRig({ penalty: null });
  x.start();
  x.run(12000);
  const a = x.R.cars[0];
  offFor(x, 1, 1000);
  assert.equal(a.dmg, 1, 'under 2 s: 1 point');
  offFor(x, 1, 4000);
  assert.equal(a.dmg, 3, '2 to 8 s: 2 points more, Light damage');
  assert.equal(a.dmgLvl, 0);
  x.run(1000);
  assert.equal(x.lastCmd(1, 'maxSpeed'), CC.speedValue(95), 'Light: 95 % top speed sent (command 2)');
  assert.equal(x.lastCmd(1, 'brake'), null, 'Light leaves the brake at 100 %');
  offFor(x, 1, 9000);
  assert.equal(a.dmg, 6, 'over 8 s: 3 points, Medium damage');
  x.run(1000);
  assert.equal(x.lastCmd(1, 'maxSpeed'), CC.speedValue(88), 'Medium: 88 %');
  assert.equal(x.lastCmd(1, 'brake'), CC.speedValue(90), 'Medium: brake 90 % (command 5)');
  const dmgEv = ev(x.R, 'damage', 0).map((e: Rec) => e.delta);
  assert.deepEqual(dmgEv, [1, 2, 3]);
  assert.equal(x.lastCmd(2, 'maxSpeed'), null, 'the other car is not touched');
  x.b.off();
});

test('oXigen: a repair holds the car in the pit lane for exactly its time from the standstill (DP5); nobody leaves early', () => {
  const x = oxRig({ penalty: null });
  x.start();
  x.run(12000);
  const a = x.R.cars[0];
  x.R.addDamage(0, 3, x.t); // (Light damage: 10 s repair)
  x.run(500);
  x.sim.pit(1);
  x.run(1500); // (it drives through the pit lane for a moment)
  assert.equal(a.holds, undefined, 'driving in the pit lane: not held yet');
  x.sim.throttle(1, 0); // (the driver stops)
  const standAt = x.t;
  x.run(600);
  assert.ok(a.holds && a.holds.repair, 'standing: held for the repair');
  assert.equal(x.lastCmd(1, 'maxSpeed'), 0, 'held at 0 % (command 2)');
  assert.ok(a.ccLimit.why.some((w: Rec) => w.src === 'pithold'));
  x.sim.car(1).power = undefined; // (the driver pulls the trigger: the car cannot move)
  x.run(8000);
  assert.ok(a.holds, 'still held after 8 s');
  // (the hold never ends before the engine's repair: a car that stood at once is held until the stop's own time is up too)
  x.run(2000);
  assert.equal(a.holds, undefined, 'released after the 10 s');
  const held = ev(x.R, 'workheld', 0)[0];
  assert.ok(held && Math.abs(held.t - (standAt + 10000)) <= 400, `released 10 s after it stood: ${held && held.t - standAt}`);
  assert.equal(a.dmg, 0, 'repaired');
  assert.notEqual(x.lastCmd(1, 'maxSpeed'), 0, 'its speed back');
  x.sim.pit(1, false);
  x.run(2000);
  assert.equal(ev(x.R, 'repairearly').length, 0, '"left early" cannot happen');
  x.b.off();
});

test('oXigen: a car that stands at once is held until the repair is done, then leaves at once: never "left early"', () => {
  const x = oxRig({ penalty: null });
  x.start();
  x.run(12000);
  const a = x.R.cars[0];
  x.R.addDamage(0, 3, x.t);
  x.sim.pit(1);
  x.sim.throttle(1, 0); // (it stops the moment it enters)
  x.run(600);
  assert.ok(a.holds);
  x.sim.car(1).power = undefined;
  // the driver leaves the moment the hold ends
  for (let k = 0; k < 200 && a.holds; k++) x.run(100);
  x.sim.pit(1, false);
  x.run(1000);
  assert.equal(ev(x.R, 'repairearly').length, 0);
  assert.equal(a.dmg, 0, 'repaired');
  assert.equal(ev(x.R, 'repaired', 0).length, 1);
  x.b.off();
});

test('oXigen: the deslot limit (DP6) and the repeat offender slowed to 85 % for 2 laps (DP7): points and the commands', () => {
  const x = oxRig({ damage: { deslotMode: 'flat', deslotPoints: 0, levels: [] } });
  x.start();
  x.run(12000);
  const a = x.R.cars[0];
  for (let k = 0; k < 3; k++) offFor(x, 1, 300);
  assert.equal(a.points, 0, 'the first 3 deslots are free');
  const rep = ev(x.R, 'repeatoffender', 0)[0];
  assert.ok(rep, '3 deslots within 5 laps: the repeat offender');
  assert.deepEqual([rep.act, rep.pct, rep.for], ['slow', 85, 2]);
  assert.equal(a.slowPen.pct, 85);
  x.run(500);
  assert.equal(x.lastCmd(1, 'maxSpeed'), CC.speedValue(85), 'slowed to 85 % on the track');
  const lapsAt = a.laps.length;
  offFor(x, 1, 300);
  assert.equal(a.points, 2, 'the 4th deslot: 2 penalty points');
  assert.equal(ev(x.R, 'deslotlimit', 0)[0].points, 2);
  assert.equal(ev(x.R, 'repeatoffender', 0).length, 1, 'one more deslot is not a new repeat');
  while (a.laps.length < lapsAt + 2) x.run(500);
  x.run(1000);
  assert.notEqual(x.lastCmd(1, 'maxSpeed'), CC.speedValue(85), 'back after 2 laps');
  x.b.off();
});

test('oXigen: two cars off together raise a contact card (DP3): no flag; the car picked gets 2 points; a racing incident nothing', () => {
  const x = oxRig({ penalty: null, damage: { deslotMode: 'flat', deslotPoints: 0 } });
  x.start();
  x.run(12000);
  x.sim.deslot(1);
  x.run(300);
  x.sim.deslot(2);
  x.run(500);
  x.sim.deslot(1, false);
  x.sim.deslot(2, false);
  x.run(200);
  const card = x.R.calls.find((c: Rec) => c.contact && c.open);
  assert.ok(card, 'a contact card');
  assert.equal(x.R.flag, '', 'it raises no flag');
  assert.deepEqual([card.car, card.contact.with].sort(), [0, 1]);
  assert.ok(Math.abs(card.contact.apart - 300) <= 30, 'how far apart they left: ' + card.contact.apart);
  assert.equal(Object.keys(card.contact.off).length, 2, 'the card keeps both times off, for the Race Director page');
  const info = PR.contactInfo(x.R, card);
  assert.ok(info.a.off !== null && info.b.off !== null && Math.abs(info.apart - 300) <= 30);
  // a screen without the ledger (Live Race): the same words from the card itself
  const bare = { ...x.R, cars: x.R.cars.map((c: Rec) => ({ ...c, ledger: undefined })) };
  const info2 = PR.contactInfo(bare, card);
  assert.deepEqual([info2.a.off, info2.b.off, info2.apart], [info.a.off, info.b.off, card.contact.apart]);
  assert.equal(x.R.resolveCall(card.id, 'penalty', x.t), false, 'a contact card takes the contact decisions only');
  assert.equal(x.R.resolveCall(card.id, 'contact-b', x.t, { note: 'dive-bomb' }), true);
  const who = card.contact.with;
  assert.equal(x.R.cars[who].dmg, 2, 'the car picked: 2 damage points');
  assert.equal(x.R.cars[card.car].dmg, 0);
  assert.equal(ev(x.R, 'callend')[0].caused, who);
  // again: a racing incident
  x.run(3000);
  x.sim.deslot(1);
  x.sim.deslot(2);
  x.run(300);
  x.sim.deslot(1, false);
  x.sim.deslot(2, false);
  x.run(200);
  const c2 = x.R.calls.find((c: Rec) => c.contact && c.open);
  assert.equal(x.R.resolveCall(c2.id, 'incident', x.t), true);
  assert.deepEqual(
    x.R.cars.map((c: Rec) => c.dmg),
    who === 0 ? [2, 0] : [0, 2],
    'a racing incident gives nothing more'
  );
  // a contact card does not keep a call's yellow from going in
  x.R.call(0, x.t);
  assert.equal(x.R.flag, 'yellow');
  x.run(3000);
  x.sim.deslot(1);
  x.sim.deslot(2);
  x.run(100);
  x.sim.deslot(1, false);
  x.sim.deslot(2, false);
  x.run(100);
  const call = x.R.calls.find((c: Rec) => !c.contact && c.open);
  x.R.resolveCall(call.id, 'resume', x.t, { resume: true });
  assert.equal(x.R.flag, '', 'the yellow of the call goes in with a contact card still open');
  x.b.off();
});

test('oXigen: a jump start by car (trigger over 15 % at red) gives a drive-through at the start (DP10), served by a pass (DP8)', () => {
  const x = oxRig({ damage: null });
  x.phase = 'countdown';
  x.run(1000);
  x.sim.throttle(2, 40); // (car 2 squeezes the trigger: 31 %)
  x.sim.throttle(1, 10); // (car 1 rests a finger on it: 8 %)
  x.run(1000);
  assert.deepEqual(
    ev(x.R, 'jumpstart').map((e: Rec) => e.car),
    [1],
    'only car 2 moved'
  );
  x.sim.car(1).power = undefined;
  x.sim.car(2).power = undefined;
  x.start();
  const b = x.R.cars[1];
  assert.equal(b.pending.length, 1);
  assert.deepEqual([b.pending[0].kind, b.pending[0].why, b.pending[0].dueLap], ['drivethrough', 'jump', 3]);
  x.run(1000);
  assert.equal(x.lastCmd(2, 'pitSpeed'), CC.speedValue(35), 'its pit-lane speed is limited while it has one to serve');
  x.run(8000);
  x.sim.pit(2);
  x.run(1500);
  x.sim.pit(2, false);
  x.run(500);
  assert.equal(b.pending.length, 0, 'served by the pass');
  assert.equal(ev(x.R, 'served', 1).length, 1);
  x.run(1000);
  assert.equal(x.lastCmd(2, 'pitSpeed'), 255, 'the pit-lane speed back');
  x.b.off();
});

test('oXigen: a drive-through not served within 3 laps becomes a 5 s stop-go, held for its time (DP8, DP9)', () => {
  const x = oxRig({ damage: null });
  x.start();
  x.run(12000);
  const a = x.R.cars[0];
  PR.driveThrough(x.R, 0, x.t, 'Drive-through', 'test');
  const due = a.pending[0].dueLap;
  while (a.laps.length <= due) x.run(500);
  x.run(200);
  assert.equal(a.pending[0].kind, 'stopgo', 'not served: a stop-go');
  assert.equal(a.pending[0].seconds, 5);
  assert.equal(ev(x.R, 'dtunserved', 0).length, 1);
  x.sim.pit(1);
  x.run(1000);
  x.sim.throttle(1, 0);
  x.run(600);
  assert.ok(a.holds && a.holds.stopgo, 'held for the stop-go');
  assert.equal(x.lastCmd(1, 'maxSpeed'), 0);
  x.sim.car(1).power = undefined;
  x.run(5000);
  assert.equal(a.holds, undefined);
  assert.equal(a.pending.length, 0);
  assert.equal(ev(x.R, 'leftearly').length, 0);
  x.b.off();
});

test("the Race Director's named drive-through gets the same 3 laps on a device (DP8)", () => {
  const pen = { ...PEN, types: [{ name: 'Drive-through', kind: 'drivethrough', seconds: 0, cost: 0, extra: 1, unserved: 10 }] };
  const x = oxRig({ damage: null, penalty: pen });
  x.start();
  x.run(8000);
  const a = x.R.cars[0];
  assert.equal(x.R.assign(0, 0, x.t), true);
  assert.equal(a.pending[0].dueLap, a.laps.length + 3);
  x.b.off();
});

test('crash recovery: the contact card, the hold and the penalty state come back exactly', () => {
  const x = oxRig({ penalty: null, damage: { deslotMode: 'flat', deslotPoints: 0 } });
  x.start();
  x.run(12000);
  x.sim.deslot(1);
  x.sim.deslot(2);
  x.run(300);
  x.sim.deslot(1, false);
  x.sim.deslot(2, false);
  x.run(200);
  x.R.addDamage(0, 3, x.t);
  x.sim.pit(1);
  x.run(800);
  x.sim.throttle(1, 0);
  x.run(1000);
  assert.ok(x.R.cars[0].holds);
  const snap = JSON.parse(JSON.stringify(x.R.snapshot(x.t)));
  x.b.off();
  const R2 = RE.createRace(x.cfg);
  assert.equal(R2.restore(snap), true);
  assert.deepEqual(R2.cars[0].holds, x.R.cars[0].holds);
  assert.deepEqual(R2.cars[0].dmgCap, x.R.cars[0].dmgCap);
  const card = R2.calls.find((c: Rec) => c.contact && c.open);
  assert.ok(card, 'the open contact card');
  R2.resume(900000);
  assert.equal(R2.resolveCall(card.id, 'contact-a', 900001), true);
  assert.equal(R2.cars[card.car].dmg, card.car === 0 ? 5 : 2);
});

// ---- the yellow overtakes (DP11) and the Safety Car's lap target: the engine with a device's crossings ----
function yRig(rule = 'points') {
  const R = RE.createRace({
    type: 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    deviceLaps: true,
    device: 'oxigen',
    penalty: RE.penaltyConfig(PEN),
    pr: PR.options({ penalty: PEN, setup: { yellowPass: rule }, device: 'oxigen' }),
    yellow: { target: 9, points: 3 }, // (a plain yellow's lap target, no Safety Car system: the places are judged instead)
    entries: [0, 1, 2].map(i => ({ lane: i, driverName: 'D' + i }))
  });
  R.start(0);
  R.cars.forEach((c: Rec) => (c.started = true));
  return R;
}
test('yellow: a place gained at the line costs 2 points, unless the car passed was off the slot or in the pit lane (DP11)', () => {
  const R = yRig();
  R.cross(0, 5000);
  R.cross(1, 5300);
  R.cross(2, 5600);
  R.setFlag('yellow', 6000);
  R.cross(0, 11000);
  R.cross(1, 11300);
  R.cross(2, 11600); // (a lap all under yellow, in order)
  R.cross(1, 16000); // (car 2 crosses before car 1: it passed it)
  R.cross(0, 16500);
  assert.equal(R.cars[1].points, 2, 'car 2 passed car 1 under yellow');
  assert.equal(ev(R, 'yellowpass', 1)[0].passed, 0);
  assert.equal(ev(R, 'yellowfast').length, 0, "the yellow's lap target is left out: the places are judged instead");
  // car 3 passes car 1, which was off the slot in that lap
  R.cross(2, 21000);
  R.cross(1, 21300);
  IL.deslotOff(R.cars, 0, 22000);
  IL.deslotOn(R.cars[0], 23000);
  R.cross(2, 26000);
  R.cross(0, 26200);
  assert.equal(R.cars[2].points, 0, 'car 1 was off the slot: no points');
  R.setFlag('yellow', 27000); // (green)
  R.cross(1, 31000);
  R.cross(0, 31100);
  assert.equal(ev(R, 'yellowpass').length, 1, 'green: nothing');
});
test('yellow, "give it back": no points when the place is given back by the next crossing, else the points', () => {
  const R = yRig('back');
  R.cross(0, 5000);
  R.cross(1, 5300);
  R.setFlag('yellow', 6000);
  R.cross(0, 11000);
  R.cross(1, 11300);
  R.cross(1, 16000); // (car 2 passed car 1)
  R.cross(0, 16300);
  assert.equal(R.cars[1].points, 0, 'not yet: it can give it back');
  R.cross(0, 21000); // (car 1 is ahead again)
  R.cross(1, 21300);
  assert.equal(R.cars[1].points, 0, 'given back: no points');
  R.cross(1, 26000); // (passes again)
  R.cross(0, 26300);
  R.cross(1, 31000); // (and keeps it)
  assert.equal(R.cars[1].points, 2, 'kept: the points');
  assert.equal(ev(R, 'yellowpass', 1).filter((e: Rec) => e.kept).length, 1);
});

test('under the Safety Car a place gained is judged once: by its own package (FS1), not by the yellow rule (DP11)', () => {
  const R = RE.createRace({
    type: 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    deviceLaps: true,
    device: 'oxigen',
    penalty: RE.penaltyConfig(PEN),
    pr: PR.options({ penalty: PEN, setup: { yellowPass: 'points' }, device: 'oxigen' }),
    safetycar: { on: true, target: 9, points: 3 },
    entries: [0, 1, 2].map(i => ({ lane: i, driverName: 'D' + i }))
  });
  R.start(0);
  R.cars.forEach((c: Rec) => (c.started = true));
  R.cross(0, 5000);
  R.cross(1, 5300);
  R.cross(2, 5600);
  R.setFlag('yellow', 6000); // (the Race Director's yellow: the Safety Car)
  assert.equal(R.scOut(), true);
  R.cross(0, 11000);
  R.cross(1, 11300);
  R.cross(2, 11600);
  R.cross(1, 16000); // (car 2 passes car 1 at the line)
  R.cross(0, 16500);
  assert.equal(R.cars[1].points, 2, 'the package: 2 points, once');
  assert.equal(ev(R, 'scpass', 1).length, 1);
  assert.equal(ev(R, 'yellowpass').length, 0, 'the yellow rule leaves it to the Safety Car');
  assert.equal(ev(R, 'yellowfast').length, 0, 'oXigen holds the pace: no lap target');
});

// ---- the real engine and the Carrera Control Unit (CarreraSim with Check Lanes, through the real binding) ----
function cuRig(o: { setup?: Rec; checkLanes?: number; penalty?: Rec | null }) {
  let t = 1000;
  const sim = CS.createSim({
    now: () => t,
    random: () => 0.5,
    checkLanes: o.checkLanes ?? 2,
    pitMs: 9000,
    cars: [
      { address: 1, lapMs: 6000, noise: 0 },
      { address: 2, lapMs: 7500, noise: 0 }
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
  const setup = { carControl: 'on', ...(o.setup || {}) };
  const pen = o.penalty === null ? null : o.penalty || PEN;
  const R = RE.createRace({
    type: 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    deviceLaps: true,
    deslotMs: 25000,
    device: 'carrera',
    damage: Dm.clean(Dm.defaults(), 25),
    ...(pen ? { penalty: RE.penaltyConfig(pen) } : {}),
    pr: PR.options({ penalty: pen, setup, device: 'carrera' }),
    entries: [
      { lane: 0, driverName: 'A' },
      { lane: 1, driverName: 'B' }
    ]
  });
  let tracker: Rec | null = null,
    phase = '';
  const ctx = {
    eng: () => R,
    phase: () => phase || R.status,
    flag: () => R.flag,
    lights: () => 0,
    setup,
    slotIndex: (slot: number) => R.cars.findIndex((c: Rec) => c.lane === slot),
    addressIndex: () => -1,
    crossCar: (i: number, at: number | undefined, _h: boolean, x?: Rec) => (R.status === 'running' ? R.cross(i, at ?? t, x) : false),
    sectorCross: (i: number, sector: number, at: number, x?: Rec) => {
      tracker = tracker || St.createTracker({ count: o.checkLanes === 0 ? 0 : (o.checkLanes ?? 2) + 1 });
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
  const run = (ms: number) => {
    for (const end = t + ms; t < end;) {
      t += 10;
      sim.tick();
      if (t % 100 === 0) R.tick(t);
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
  return {
    sim,
    R,
    b,
    link,
    sent,
    run,
    set phase(p: string) {
      phase = p;
    },
    start() {
      phase = '';
      R.start(t);
      b.sync();
    },
    get t() {
      return t;
    }
  };
}
const speedWords = (sent: Rec[], address: number) =>
  sent.filter(c => c.cmd === 'program' && c.setting === 'speed' && c.address === address - 1).map(c => c.value);
const throttles = (sent: Rec[]) => sent.filter(c => c.cmd === 'throttle').map(c => c.slots);

test('Carrera: the damage levels slow the car by J0 steps (DP4); a repeat offender gets a drive-through (DP7), Grid drives it through', () => {
  const x = cuRig({ setup: { cuHold: 'on' } });
  x.start();
  x.run(20000);
  const a = x.R.cars[0];
  x.R.addDamage(0, 3, x.t); // (Light: 1 step)
  x.run(500);
  assert.deepEqual(speedWords(x.sent, 1).slice(-1), [CP.valueOfLevel(CP.levelOfValue(15, 'speed') - 1, 'speed')], 'Light: one J0 step');
  x.R.addDamage(0, 6, x.t); // (Heavy: 2 steps)
  x.run(500);
  assert.deepEqual(speedWords(x.sent, 1).slice(-1), [CP.valueOfLevel(CP.levelOfValue(15, 'speed') - 2, 'speed')], 'Heavy: two J0 steps');
  // three deslots (the Check Lanes guess them) within 5 laps: on Carrera a drive-through
  for (let k = 0; k < 3; k++) {
    x.sim.pit(1); // (the car stands 9 s in a sector: off the slot, put back)
    x.run(20000);
  }
  assert.equal(IL.deslotsSince(a).length, 3, 'three estimated deslots');
  const rep = ev(x.R, 'repeatoffender', 0)[0];
  assert.ok(rep, 'the repeat offender');
  assert.equal(rep.act, 'drive', 'Carrera cannot slow a car by a few per cent: a drive-through');
  const dt = a.pending.find((p: Rec) => p.kind === 'drivethrough');
  assert.ok(dt && Number.isInteger(dt.dueLap) && dt.dueLap - a.laps.length <= 3, 'with its last lap: ' + (dt && dt.dueLap));
  // the pass of the pit lane: Grid drives the car through (host throttle at the pit-lane speed), and it is served
  const before = throttles(x.sent).length;
  x.link.emit({ type: 'pit', address: 1, inPit: true });
  x.run(500);
  const frames = throttles(x.sent).slice(before);
  assert.ok(
    frames.some((s: Rec) => s[0] === 5),
    'driven through at level 5: ' + JSON.stringify(frames.slice(0, 3))
  );
  x.link.emit({ type: 'pit', address: 1, inPit: false });
  x.run(500);
  assert.equal(a.pending.filter((p: Rec) => p.kind === 'drivethrough').length, 0, 'served by the pass');
  x.b.off();
});

test('Carrera: a stop-go is held by host throttle for its seconds from the pit entry (DP9); a repair follows (DP5)', () => {
  const x = cuRig({ setup: { cuHold: 'on' }, checkLanes: 0 });
  x.start();
  x.run(15000);
  const a = x.R.cars[0];
  a.pending.push({ name: 'Stop-go', kind: 'stopgo', seconds: 10, extra: 0, unserved: 0, at: x.t });
  x.R.addDamage(0, 3, x.t); // (Light: 10 s repair after it)
  const inAt = x.t;
  x.link.emit({ type: 'pit', address: 1, inPit: true });
  x.run(500);
  assert.deepEqual(Object.keys(a.holds).sort(), ['repair', 'stopgo'], 'the stop-go and the repair, each its own key');
  assert.equal(ev(x.R, 'workhold', 0)[0].label, 'Stop-go 10 s, then Repair Light');
  assert.ok(throttles(x.sent).slice(-1)[0][0] === 0, 'address 1 held at 0 by host throttle');
  x.run(18500);
  assert.ok(a.holds && a.holds.repair && !a.holds.stopgo, 'the stop-go is over, the repair still holds it (20 s)');
  x.run(1500);
  assert.equal(a.holds, undefined);
  assert.ok(Math.abs(ev(x.R, 'workheld', 0)[0].t - (inAt + 20000)) <= 200);
  assert.equal(a.dmg, 0);
  assert.equal(a.pending.length, 0);
  assert.notEqual(throttles(x.sent).slice(-1)[0][0], 0, 'handed back');
  x.b.off();
});

test('Carrera: a jump start picked on the card with the rule "Drive-through" (DP10, cuJumpRule)', () => {
  const x = cuRig({ setup: { cuJumpRule: 'drive' } });
  x.phase = 'countdown';
  x.link.emit({ type: 'false-start' });
  assert.ok(x.b.card().includes('a drive-through, given when the race starts'), 'the jump-start card says the rule');
  assert.equal(x.b.jumpPick(2), true);
  assert.equal(ev(x.R, 'jumpstart', 1).length, 1);
  x.start();
  const b = x.R.cars[1];
  assert.deepEqual([b.pending.length, b.pending[0] && b.pending[0].kind], [1, 'drivethrough']);
  x.b.off();
});
