'use strict';
// Scalextric Pro (ARC Pro): the pit lane of the device page (arcOptions.pit) in the race. Around the powerbase ('through') the powerbase sees a
// lap through the pit lane, never a car standing in it: such a lap is a whole pit stop at once, its work time added to the race time
// (engine.ts pitPass). Without a pit lane ('none') no car can stop: a stop-go and a drive-through are their time at once, never extra points.
// The race check says what cannot happen (racecheck.ts, devicewords.ts raceNotes).
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../renderer/engine.js');
const Dm = require('../renderer/damage.js');
const Tw = require('../renderer/tyrewear.js');
const PR = require('../renderer/penaltyrules.js');

type Rec = Record<string, any>; // any: the race engine and its events, read back by name
const PEN = {
  name: 'Points',
  types: [
    { name: 'Drive-through', kind: 'drivethrough', cost: 0, extra: 3 },
    { name: 'Stop-go', kind: 'stopgo', seconds: 5, cost: 0, extra: 3 }
  ]
};
const ev = (R: Rec, type: string, car = 0) => R.events.filter((e: Rec) => e.type === type && e.car === car);
/** a race on a powerbase whose pit lane is `pit`; the setup's pit hold time 2 s */
function race(pit: 'through' | 'none' | 'zone', cfg: Rec = {}) {
  const setup = { pitHold: 2 };
  const R = E.createRace({
    type: 'race',
    laps: 50,
    deviceLaps: true,
    deviceStand: pit === 'zone',
    devicePit: pit,
    device: 'arcpro',
    fuel: E.fuelConfig(setup, { name: 'Fuel', tank: 100, perLap: 5, rate: 10, empty: 'stop' }),
    penalty: E.penaltyConfig(PEN),
    pr: PR.options({ penalty: PEN, setup, device: 'arcpro' }),
    entries: [
      { lane: 0, driverName: 'A' },
      { lane: 1, driverName: 'B' }
    ],
    ...cfg
  });
  let t = 1000;
  R.start(t);
  for (const i of [0, 1]) R.cross(i, t); // (the start: the first crossing)
  return {
    R,
    get t() {
      return t;
    },
    /** n laps of 5 s for both cars; the pit lap of car 0 is lap `pass` (0-based), as arcrace.ts sends it: the stop, then the lap */
    laps(n: number, pass = -1) {
      for (let k = 0; k < n; k++) {
        t += 5000;
        if (k === pass) assert.equal(R.pitPass(0, t), true, 'the lap through the pit lane is a stop');
        R.cross(0, t);
        R.cross(1, t + 1);
        R.tick(t + 2);
      }
    }
  };
}

test('around the powerbase: a pit lap fills the tank, repairs and changes the tyres; its work time is added to the race time', () => {
  const x = race('through', {
    damage: Dm.clean(Dm.defaults(), 25),
    tyrewear: Tw.clean(Tw.defaults())
  });
  const { R } = x,
    a = R.cars[0];
  x.laps(10);
  assert.ok(a.fuel > 45 && a.fuel < 55, '10 laps of about 5 (the tyres change it a little): half a tank, ' + a.fuel);
  const need = R.tankOf(0) - a.fuel;
  R.addDamage(0, 3, x.t); // (Light)
  const life = a.twLife;
  assert.ok(life < 100, 'the tyres are worn');
  const total = R.timeOf(a);
  x.laps(1, 0);
  assert.ok(a.fuel > 94 && a.fuel < 96, 'filled by the stop (the lap it closes burnt its share): ' + a.fuel);
  assert.equal(a.dmg, 0, 'repaired');
  assert.ok(a.twLife > life, 'a fresh set');
  assert.equal(ev(R, 'pitend').length, 1, 'a pit stop');
  assert.equal(a.pits.length, 1);
  const pass = ev(R, 'pitpass')[0];
  // (2 s of the pit hold time, then the refuelling at 10 a second; a Light repair and the tyre change run at the same time or longer)
  assert.ok(pass.ms >= 2000 + need * 100 - 1, 'the work time: ' + pass.ms);
  assert.ok(pass.ms < 60000, 'and no more than the work');
  assert.equal(R.timeOf(a) - total - 5000, pass.ms, 'added to the race time, and the lap itself');
  assert.equal(a.pitLaps.length, 1, 'the lap through the pit lane is the pit lap');
  assert.equal(ev(R, 'leftearly').length + ev(R, 'repairearly').length, 0, 'nothing is left early');
});

test('around the powerbase: a pit lap serves a stop-go with its seconds, and a drive-through; no extra points', () => {
  const x = race('through', { fuel: { on: false, pitHold: 2000 } });
  const { R } = x,
    a = R.cars[0];
  x.laps(2);
  assert.equal(R.assign(0, 1, x.t), true, 'a stop-go of 5 s');
  const before = R.timeOf(a);
  x.laps(1, 0);
  assert.deepEqual(a.pending, [], 'served');
  assert.equal(a.served.length, 1);
  assert.equal(R.timeOf(a) - before, 5000 + 5000, 'its 5 seconds and the lap');
  R.assign(0, 0, x.t); // (a drive-through)
  const b = R.timeOf(a);
  x.laps(1, 0);
  assert.equal(a.served.length, 2, 'a drive-through: any lap through the pit lane');
  assert.equal(R.timeOf(a) - b, 5000, 'no work: only the lap');
  assert.equal(a.points, 0, 'never extra points');
  assert.equal(ev(R, 'leftearly').length, 0);
});

test('without a pit lane: a stop-go and a drive-through are their time at once, a mandatory stop at the finish is no disqualification', () => {
  const x = race('none', { laps: 4, penalty: E.penaltyConfig({ ...PEN, dqUnserved: 'on' }) });
  const { R } = x,
    a = R.cars[0];
  x.laps(2);
  R.assign(0, 1, x.t);
  R.assign(0, 0, x.t);
  const before = R.timeOf(a);
  R.tick(x.t + 100);
  assert.deepEqual(a.pending, [], 'nothing left to serve');
  assert.equal(
    R.timeOf(a) - before,
    5000 + PR.DEFAULTS.dtStopGo * 1000,
    'the stop-go its seconds, the drive-through the stop-go it would become'
  );
  assert.equal(ev(R, 'penaltytime').length, 2);
  // a mandatory stop still open when the race ends by itself
  x.laps(1);
  a.pending.push({ name: 'Late', kind: 'stopgo', seconds: 3, extra: 0, unserved: 0, mandatory: true, at: x.t });
  x.laps(1);
  assert.equal(R.status, 'finished');
  assert.equal(a.dq, false, 'no disqualification for a stop nobody could make');
  assert.equal(a.points, 0);
});

test('without a pit lane: no points for what only a stop could prevent (late repair, worn tyres, an empty tank)', () => {
  for (const pit of ['zone', 'none'] as const) {
    const { R } = race(pit);
    for (const why of ['tyres', 'damagelate', 'failurelate', 'mandatory']) R.addPoints(0, 1, 2000, why);
    assert.equal(R.cars[0].points, pit === 'none' ? 0 : 4, pit);
    R.addPoints(0, 1, 2000, 'deslots');
    assert.equal(R.cars[0].points, pit === 'none' ? 1 : 5, 'a deslot costs as anywhere');
  }
});

test('a pit zone (the default) and a pit lane are as before: a stop is real time in the pits', () => {
  const x = race('zone');
  const { R } = x;
  x.laps(1);
  assert.equal(R.assign(0, 1, x.t), true);
  assert.equal(R.cars[0].pending.length, 1, 'kept until the car stops');
  R.tick(x.t + 200);
  assert.equal(R.cars[0].pending.length, 1);
});

test('the race check says what the pit lane cannot do, and what happens instead', () => {
  const DW = require('../renderer/devicewords.js'),
    RCk = require('../renderer/racecheck.js');
  const setup = { sessionType: 'race', fuelRules: 'f', tyreWear: 't', damageSystem: 'd', penaltySystem: 'p', serviceStop: 'on' };
  const f = (pit: string, fuel = 'grid') => ({ pit, fuel, minLap: true });
  const none = DW.raceNotes(f('none'), setup).join(' ');
  for (const re of [
    /refuelling, tyre changes, repairs and the Service Stop/,
    /a tank is never filled again/,
    /stop-and-go adds its seconds/
  ])
    assert.match(none, re);
  assert.match(DW.raceNotes(f('none'), { sessionType: 'endurance' }).join(' '), /driver swaps in the pits.*confirms each driver swap/);
  assert.match(
    DW.raceNotes(f('through'), setup).join(' '),
    /whole pit stop \(refuelling, tyre changes and repairs\).*Service Stop does not hold/
  );
  assert.deepEqual(DW.raceNotes(f('zone'), { ...setup, penaltySystem: '', pitHold: 3 }), [], 'a pit zone does it all');
  assert.equal(DW.raceNotes(f('zone'), setup).length, 2, 'a drive-through and a short stop have their own words (below)');
  assert.deepEqual(DW.raceNotes(f('none'), { sessionType: 'race' }), [], 'nothing that needs the pits');
  const cu = DW.raceNotes(f('lane', 'device'), setup);
  assert.equal(cu.length, 1, 'one line');
  assert.match(cu[0], /Control Unit's own fuel runs this race/);
  const c = RCk.build({ hasSetup: true, setupName: 'S', device: cu });
  assert.ok(c.sections[0].items.some((x: Rec) => x.level === 'warn' && x.sub === cu[0]));
  assert.equal(c.ready, true, 'said, not blocking');
});

test('the race setup form says whose fuel runs a Carrera race', () => {
  const DW = require('../renderer/devicewords.js');
  const note = (fuelRules: string, fuelSource?: string) =>
    DW.note('cufuel', {
      get: (k: string) => (k === 'fuelRules' ? fuelRules : ''),
      settings: fuelSource ? { cuOptions: { fuelSource } } : {}
    });
  assert.equal(note(''), '');
  assert.match(note('f'), /Not used: the Control Unit's own fuel/);
  assert.match(note('f', 'slotforge'), /This Fuel System runs the race/);
});

test('the pit zone in the race: a drive-through is served by a slow pass of it, and the race check says how, and the shortest stop', () => {
  const x = race('zone');
  const { R } = x;
  R.assign(0, 0, x.t);
  assert.equal(R.cars[0].pending[0].kind, 'drivethrough');
  assert.deepEqual(
    PR.chipsOf(R.cars[0], x.t, { zone: true }).map((c: Rec) => c.text),
    ['Drive-through due · slowly through the pit zone · 3 laps left']
  );
  x.laps(1);
  R.block(0, x.t, true);
  R.unblock(0, x.t + 1200);
  assert.equal(R.cars[0].pending.length, 0, 'served');
  assert.equal(ev(R, 'leftearly').length, 0);
  assert.equal(R.cars[0].points, 0);
  const DW = require('../renderer/devicewords.js'),
    DF = require('../renderer/devicefacts.js');
  const notes = (s: Rec) => DW.raceNotes(DF.of('arcpro'), { sessionType: 'race', ...s }).join(' ');
  assert.match(
    notes({ penaltySystem: 'p' }),
    /Drive-through in the pit zone: the car crosses the line, brakes and takes at least 1 second/
  );
  assert.match(notes({ fuelRules: 'f' }), /sees a stop in the pit zone from 3 s on.*refuelling.*pit hold time of 2 s/);
  assert.doesNotMatch(notes({ fuelRules: 'f', pitHold: 4 }), /pit zone/);
  const schema = require('../schema.js'),
    f = schema.racesetups.fields.find((k: Rec) => k.key === 'pitHold');
  assert.match(DF.forDevice(f, 'arcpro').hint, /from 3 s on/);
  assert.doesNotMatch(DF.forDevice(f, 'oxigen').hint, /3 s/);
});
