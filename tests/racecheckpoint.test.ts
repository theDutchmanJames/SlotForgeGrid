'use strict';
// (long-run check, 2026-12) the recovery checkpoint of a running race is the whole race: 5.8 MB and about 450 ms to build, send and write after
// 8 hours with 16 cars, and it was made every 2 seconds whatever it cost (a quarter of the time; saves queued behind each other and took 5 to 13 s).
// race/checkpoint.ts: the time between two grows with what the last one cost, and a checkpoint never waits behind the one before.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const RC = require('../renderer/race/checkpoint.js');

test('a cheap checkpoint keeps the 2 seconds; a dear one is made less often, at most 30 seconds apart', () => {
  assert.equal(RC.gap(0), 2000);
  assert.equal(RC.gap(20), 2000, 'a short race: as before');
  assert.equal(RC.gap(450), 11250, 'at 8 hours (450 ms): every 11 s, 4 % of the time');
  assert.equal(RC.gap(5000), 30000, 'a spike: at most 30 s');
  assert.equal(RC.gap(undefined), 2000);
  assert.equal(RC.sameGap(0), 5000, 'nothing changed: every 5 s, as before');
  assert.equal(RC.sameGap(450), 11250);
});

test('due: forced always; never while one is being written; after the gap when something changed', () => {
  const o = { now: 10000, last: 9000, sig: 'a', lastSig: 'b', costMs: 0 };
  assert.equal(RC.due({ ...o, last: undefined }), true, 'the first one');
  assert.equal(RC.due(o), false, 'within 2 s');
  assert.equal(RC.due({ ...o, now: 11000 }), true);
  assert.equal(RC.due({ ...o, now: 11000, sig: 'b' }), false, 'nothing changed: 5 s');
  assert.equal(RC.due({ ...o, now: 14000, sig: 'b' }), true);
  assert.equal(RC.due({ ...o, now: 11000, costMs: 450 }), false, 'a dear one: not yet');
  assert.equal(RC.due({ ...o, now: 9000 + 11250, costMs: 450 }), true);
  assert.equal(RC.due({ ...o, now: 20000, busy: true }), false, 'the one before is still being written');
  assert.equal(RC.due({ ...o, now: 20000, busy: true, force: true }), true, 'a forced one goes anyway');
  assert.equal(RC.due({ ...o, now: 9000 + 60000, busy: true }), true, 'a write that never answers does not stop them for good');
  assert.equal(RC.due({ ...o, now: 9600, speed: 4 }), true, 'a test that speeds the race up');
});

test('an 8-hour race: the share of the time that goes to checkpoints stays small, and a crash loses at most 30 s', () => {
  // the cost of one grows with the race as measured (450 ms at 8 hours), and a save that waits behind another adds to it
  const costAt = (ms: number) => 20 + (430 * ms) / (8 * 3600e3);
  const run = (pace: (cost: number) => number) => {
    let t = 0,
      busyUntil = 0,
      spent = 0,
      n = 0,
      maxGap = 0,
      last = 0,
      cost = 0;
    while (t < 8 * 3600e3) {
      t += 100; // (the race screen updates about ten times a second)
      if (t - last < pace(cost)) continue;
      const c = costAt(t) + Math.max(0, busyUntil - t); // (queued behind the one before)
      busyUntil = Math.max(busyUntil, t) + costAt(t);
      cost = c;
      spent += costAt(t);
      maxGap = Math.max(maxGap, t - last);
      last = t;
      n++;
    }
    return { n, share: spent / (8 * 3600e3), maxGap };
  };
  const before = run(() => 2000),
    after = run(cost => RC.gap(cost));
  assert.ok(before.share > 0.1, `every 2 s: ${(before.share * 100).toFixed(1)} % of the time`);
  assert.ok(after.share < 0.04, `now: ${(after.share * 100).toFixed(1)} % of the time`);
  assert.ok(after.maxGap <= 30000);
  console.log(
    `checkpoints in 8 h: ${before.n} -> ${after.n}; share of the time: ${(before.share * 100).toFixed(1)} % -> ${(after.share * 100).toFixed(1)} %`
  );
  assert.ok(after.n < before.n / 2, `${after.n} checkpoints instead of ${before.n}`);
});

test('the race screen uses it, and the page loads it before race.js', () => {
  const R = path.join(__dirname, '..', 'renderer');
  const race = fs.readFileSync(path.join(R, 'race.ts'), 'utf8'),
    html = fs.readFileSync(path.join(R, 'index.html'), 'utf8');
  assert.ok(race.includes('RaceCheckpoint.due({'));
  assert.ok(/L\.cpBusy = true;/.test(race) && race.includes('.finally(settle)'));
  assert.ok(html.indexOf('<script src="race/checkpoint.js"></script>') > 0);
  assert.ok(html.indexOf('race/checkpoint.js') < html.indexOf('<script src="race.js"></script>'));
});

test('review QA3: spent supplies (a push charge, a repair credit) are kept soon, not at once: at most one checkpoint every 2 s for them', () => {
  const o = { now: 10000, last: 9000, sig: 'a', lastSig: 'a', costMs: 400, busy: false, speed: 1 };
  assert.equal(RC.due({ ...o, soon: true }), false, '1 s after the last one: not yet (a push every second did a checkpoint every second)');
  assert.equal(RC.due({ ...o, now: 11000, soon: true }), true, '2 s after: kept, though the cost alone would wait 10 s');
  assert.equal(RC.due({ ...o, now: 11000 }), false, 'without supplies spent: the gap of its cost');
  assert.equal(RC.due({ ...o, now: 11000, soon: true, busy: true }), false, 'never behind one that is being written');
  assert.equal(RC.due({ ...o, force: true }), true, 'a forced one is always made');
});
