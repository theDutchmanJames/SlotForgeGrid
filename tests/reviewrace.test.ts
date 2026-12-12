'use strict';
// Review findings of the race logic, each reproduced before its fix: the device ghost's speed held on a lap under a flag, a pause, red or a
// deslot (virtualrival.ts R.ghostLap); the device ghost and the sector bests after a crash recovery (R.snapshot / R.restore, sectortimes.ts);
// a lap after a dropped sub-minimum crossing (engine.ts R.cross); the incidents and sector bests of a heat event (engine/heats.ts); an
// Endurance Race by heats (endurance.ts); the device fuel cell with the fuel system off (timing.ts).
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../renderer/virtualrival.js');
const E = require('../renderer/engine.js');

type Rec = Record<string, any>; // any: the races and stand-ins of these tests, read back by name

// a race with a device ghost on oXigen: its laps come from R.ghostLap
const ghostRace = (format = 'pacer') => {
  const g = V.ghostOptions({ ghost: format, sessionType: 'race', ghostCar: 'device', ghostLap: 8, ghostSafe: 64 }, 'oxigen');
  return E.createRace({ type: 'race', laps: 100, entries: [{ lane: 0, driverName: 'A' }], virtualRivals: [V.ghostEntry(g)] });
};

test('the device ghost holds its speed on a lap under a flag, across a pause or red, or with a deslot', () => {
  // a lap of 12 s with a target of 8 s would raise the speed: under yellow the ghost follows the field, so that lap teaches nothing
  const lapsUnder = (spoil: (r: Rec, t: number) => void, clear: (r: Rec, t: number) => void) => {
    const r = ghostRace();
    r.start(0);
    r.ghostLap(0); // (its first crossing starts its clock)
    r.ghostLap(8000);
    const before = r.ghost.speed();
    spoil(r, 9000);
    r.ghostLap(20000); // a slow lap that began clean and ended spoiled
    const during = r.ghost.speed();
    clear(r, 21000);
    r.ghostLap(33000); // a lap that began spoiled and ended clean
    return [before, during, r.ghost.speed()];
  };
  const [b1, d1, a1] = lapsUnder(
    (r, t) => r.setFlag('yellow', t),
    (r, t) => r.setFlag('yellow', t)
  );
  assert.equal(d1, b1, 'a lap that ended under yellow: the speed is held');
  assert.equal(a1, b1, 'a lap that began under yellow: the speed is held');
  // a yellow that came and went within one lap
  const r = ghostRace();
  r.start(0);
  r.ghostLap(0);
  r.ghostLap(8000);
  const s0 = r.ghost.speed();
  r.setFlag('yellow', 9000);
  r.setFlag('yellow', 10000);
  r.ghostLap(20000);
  assert.equal(r.ghost.speed(), s0, 'a yellow within the lap: held');
  // a pause in the lap
  const p = ghostRace();
  p.start(0);
  p.ghostLap(0);
  p.ghostLap(8000);
  const s1 = p.ghost.speed();
  p.pause(9000);
  p.resume(30000);
  p.ghostLap(45000);
  assert.equal(p.ghost.speed(), s1, 'a lap across a pause: held');
  // red
  const q = ghostRace();
  q.start(0);
  q.ghostLap(0);
  q.ghostLap(8000);
  const s2 = q.ghost.speed();
  q.setFlag('red', 9000);
  q.setFlag('red', 30000);
  q.ghostLap(45000);
  assert.equal(q.ghost.speed(), s2, 'a lap across red: held');
  // a deslot
  const d = ghostRace();
  d.start(0);
  d.ghostLap(0);
  d.ghostLap(8000);
  const s3 = d.ghost.speed();
  d.ghostDeslot(true, 9000);
  d.ghostDeslot(false, 11000);
  d.ghostLap(22000);
  assert.equal(d.ghost.speed(), s3, 'a lap with a deslot: held');
  // a clean lap still moves the speed
  d.ghostLap(34000);
  assert.ok(d.ghost.speed() > s3, 'the next clean slow lap raises the speed');
});

test('crash recovery: the device ghost keeps its laps, speed, target and the laps the drivers beat it on', () => {
  const r = ghostRace('beat');
  r.start(0);
  r.ghostLap(0);
  r.cross(0, 0);
  for (let k = 1; k <= 5; k++) {
    r.ghostLap(k * 8000 + k * 300);
    r.cross(0, k * 7000);
  }
  const before = r.ghostSummary(),
    speed = r.ghost.speed(),
    pace = r.ghost.pace();
  assert.equal(before.laps, 5);
  assert.ok(before.beaten[0].laps > 0);
  const snap = JSON.parse(JSON.stringify(r.snapshot(41000)));
  const b = ghostRace('beat');
  assert.equal(b.restore(snap), true);
  const after = b.ghostSummary();
  assert.equal(after.laps, 5, 'the ghost laps');
  assert.deepEqual(after.beaten, before.beaten, 'the laps each driver beat it on');
  b.resume(50000);
  assert.equal(b.ghost.speed(), speed, 'its speed');
  assert.equal(b.ghost.pace(), pace, 'its target');
  b.cross(0, 57000);
  assert.equal(b.ghostSummary().beaten[0].driven, before.beaten[0].driven + 1, 'the count goes on from where it was');
  b.ghostLap(58000); // (the first crossing after the recovery is a lap: its clock was restored)
  assert.equal(b.ghostSummary().laps, 6);
});

test('crash recovery: a new sector tracker starts from the restored sector bests', () => {
  const ST = require('../renderer/sectortimes.js');
  const t = ST.createTracker({ count: 3, bests: [[2000, 3000, 2500]] });
  assert.deepEqual(t.car(0)?.best, [2000, 3000, 2500], 'the bests of car 0 before its first lap');
  // a slower lap after the recovery keeps the faster restored bests
  t.cross(0, 1, 10000);
  t.cross(0, 2, 12500);
  t.cross(0, 3, 16000);
  t.cross(0, 1, 19000);
  assert.deepEqual(t.car(0).best, [2000, 3000, 2500]);
  // a faster one replaces them
  t.cross(0, 2, 20900);
  assert.equal(t.car(0).best[0], 1900);
  const race = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'renderer', 'race.ts'), 'utf8');
  assert.match(race, /createTracker\(\{ count: sec \? sec\.count : 0, bests: /, 'race.ts seeds the tracker from the cars (c.splits)');
});
