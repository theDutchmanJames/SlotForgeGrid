'use strict';
// Scalextric Pro (ARC Pro): the laps rebuilt from the round-robin "latest crossing" (renderer/arclaps.ts). Lane switches, round-robin repeats,
// gaps (a lap far longer than the best), epochs (the clock reset), the minimum lap time, the held crossings after a link drop, the pit
// stop with the brake button, and a pit lane around the powerbase (a lap missed in a lap with a stop).
const test = require('node:test');
const assert = require('node:assert/strict');
const { createTracker } = require('../renderer/arclaps.js');

const slot = (car: number, f1: number, f2 = 0, s1 = 0, s2 = 0) => ({ sequence: 0, car, finishTicks: [f1, f2], sensor2Ticks: [s1, s2] });
const laps = (ev: any[]) => ev.filter(e => e.type === 'lap'); // any: lap events

test('the first crossing after a zeroed start is lap 1, timed from green', () => {
  const t = createTracker();
  t.startRace(true);
  assert.deepEqual(t.onSlot(slot(1, 0)), []);
  const ev = laps(t.onSlot(slot(1, 512)));
  assert.equal(ev.length, 1);
  assert.equal(ev[0].lapTicks, 512);
  assert.equal(ev[0].bestTicks, null);
  assert.equal(ev[0].first, true, 'the first lap from green');
  assert.equal(t.bestLapTicksOf(1), null, 'it started where the car stood on the grid: never the best');
  assert.equal(laps(t.onSlot(slot(1, 1112)))[0].first, false);
  assert.equal(t.bestLapTicksOf(1), 600);
});

test('without a zeroed clock the first crossing only starts the timing', () => {
  const t = createTracker();
  t.startRace(false);
  assert.equal(t.onSlot(slot(2, 9000))[0].type, 'firstCrossing');
  assert.equal(laps(t.onSlot(slot(2, 9600)))[0].lapTicks, 600);
});

test('round-robin repeats and duplicate packets are not laps', () => {
  const t = createTracker();
  t.startRace(true);
  t.onSlot(slot(1, 600));
  for (let k = 0; k < 4; k++) assert.equal(laps(t.onSlot(slot(1, 600))).length, 0);
  assert.equal(t.lapsOf(1), 1);
});

test('lane switch: the newer of the two lanes is the crossing', () => {
  const t = createTracker();
  t.startRace(true);
  t.onSlot(slot(1, 600, 0));
  const ev = laps(t.onSlot(slot(1, 600, 1210)));
  assert.equal(ev.length, 1);
  assert.equal(ev[0].lapTicks, 610);
  assert.equal(ev[0].lane, 2);
  const ev2 = laps(t.onSlot(slot(1, 1815, 1210))); // (back to lane 1: lane 2 keeps its old value)
  assert.equal(ev2[0].lapTicks, 605);
  assert.equal(ev2[0].lane, 1);
});

test('short crossings are ignored and keep the earlier baseline', () => {
  const t = createTracker({ minLapMs: 2000 });
  t.startRace(true);
  t.onSlot(slot(1, 600));
  assert.equal(t.onSlot(slot(1, 650))[0].type, 'ignoredShortLap');
  assert.equal(laps(t.onSlot(slot(1, 1200)))[0].lapTicks, 600);
  t.setOptions({ minLapMs: 7000 });
  assert.equal(t.onSlot(slot(1, 1800))[0].type, 'ignoredShortLap', 'the minimum can change (the track)');
});

test('a clock going back is a new epoch, not a lap', () => {
  const t = createTracker();
  t.startRace(true);
  t.onSlot(slot(1, 600));
  assert.equal(t.onSlot(slot(1, 30))[0].type, 'clockReset');
  assert.equal(laps(t.onSlot(slot(1, 630))).length, 1);
});

test('a lap far longer than the best is flagged as possibly missing a crossing; it never becomes the best', () => {
  const t = createTracker();
  t.startRace(true);
  t.onSlot(slot(1, 600));
  t.onSlot(slot(1, 1200));
  const ev = laps(t.onSlot(slot(1, 2400))); // 12 s after a 6 s best
  assert.ok(ev[0].flags.includes('possibleMissedLap'));
  assert.equal(ev[0].bestTicks, 600, 'the best it is compared with');
  assert.equal(t.bestLapTicksOf(1), 600);
  assert.deepEqual(laps(t.onSlot(slot(1, 3000)))[0].flags, [], 'the next normal lap is clean');
});

test('held crossings after a link drop are counted against the old baselines, and flagged', () => {
  const t = createTracker();
  t.startRace(true);
  t.onSlot(slot(1, 600));
  t.onSlot(slot(2, 650)); // (the first lap from green: never the best)
  t.onSlot(slot(2, 1300));
  t.markLinkGap();
  // reconnected: one rotation brings each car's latest crossing, kept by the powerbase
  const a = laps(t.onSlot(slot(1, 1205)));
  assert.equal(a[0].lapTicks, 605, 'timed from the crossing before the drop');
  assert.ok(a[0].flags.includes('acrossLinkGap'));
  const b = laps(t.onSlot(slot(2, 2550))); // (car 2 drove two laps in the gap: one is lost and the long lap shows it)
  assert.ok(b[0].flags.includes('acrossLinkGap'));
  assert.ok(b[0].flags.includes('possibleMissedLap'), '12.5 s after a 6.5 s best: a lap may be missing');
  assert.deepEqual(laps(t.onSlot(slot(1, 1810)))[0].flags, [], 'the gap flag is for the one lap only');
});

test('the speed trap from the two sensors', () => {
  const t = createTracker({ sensorDistanceM: 0.3 });
  t.startRace(true);
  const s = t.onSlot(slot(1, 600, 0, 610, 0)).find((e: any) => e.type === 'speedTrap'); // any: an event
  assert.ok(s && Math.abs(s.metresPerSecond - 3) < 1e-9);
});

const GO = { level: 63, brake: false },
  BRAKE = { level: 0, brake: true },
  FREE = { level: 0, brake: false };
type Tracker = ReturnType<typeof createTracker>;
/** the Throttle packets of car 1 from one time to another, every 300 ms */
const pad = (t: Tracker, from: number, to: number, p: typeof GO, held = false) => {
  const out: any[] = []; // any: events
  for (let k = from; k <= to; k += 30) out.push(...t.updateClock(k, [p], [held]));
  return out;
};

test('the pit stop: the brake held for 2 seconds with the trigger released; it began with the brake, and the trigger ends it', () => {
  const t = createTracker();
  t.startRace(true);
  assert.deepEqual(pad(t, 0, 570, GO), []);
  assert.deepEqual(pad(t, 600, 780, BRAKE), [], '1.8 s: not yet');
  assert.equal(t.inPit(1), false);
  assert.deepEqual(pad(t, 810, 900, BRAKE), [{ type: 'pitStopStart', car: 1, sinceTicks: 600 }]);
  assert.equal(t.inPit(1), true);
  assert.deepEqual(pad(t, 930, 990, FREE), [], 'the brake let go: it still stands');
  assert.deepEqual(pad(t, 1020, 1020, GO), [{ type: 'pitStopEnd', car: 1, durationTicks: 420, atTicks: 1020 }]);
  assert.equal(t.inPit(1), false);
});

test('no pit stop: a short brake, a brake with the trigger pulled, a brake let go in between, and pit stops switched off', () => {
  const t = createTracker();
  t.startRace(true);
  assert.deepEqual(pad(t, 0, 180, BRAKE), []);
  assert.deepEqual(pad(t, 210, 210, FREE), []);
  assert.deepEqual(pad(t, 240, 420, BRAKE), [], 'counted from the second press');
  assert.deepEqual(pad(t, 450, 900, { level: 40, brake: true }), []);
  const n = createTracker({ pit: 'none' });
  n.startRace(true);
  assert.deepEqual(pad(n, 0, 900, BRAKE), []);
});

test('the pit stop: it goes on while Grid holds the car, whatever the driver presses', () => {
  const t = createTracker();
  t.startRace(true);
  pad(t, 0, 300, BRAKE);
  assert.deepEqual(pad(t, 330, 600, GO, true), []);
  assert.equal(t.inPit(1), true);
  assert.equal(pad(t, 630, 630, GO)[0].type, 'pitStopEnd');
});

test('the brake held in the lights does not count: the clock stands still, and a zeroed clock starts again', () => {
  const t = createTracker();
  for (let k = 0; k < 20; k++) assert.deepEqual(t.updateClock(5000, [BRAKE]), []);
  t.startRace(true);
  assert.deepEqual(pad(t, 0, 180, BRAKE), []);
  assert.equal(pad(t, 210, 210, BRAKE)[0].sinceTicks, 0);
});

test('a pit lane around the powerbase: the time in the stop comes off, and a lap that is still about two laps long missed one', () => {
  const t = createTracker();
  t.startRace(true);
  t.onSlot(slot(1, 600));
  t.onSlot(slot(1, 1200));
  // a stop of 20 s in a lap that crossed the line: one lap
  pad(t, 1230, 3210, BRAKE);
  pad(t, 3240, 3240, GO);
  let l = laps(t.onSlot(slot(1, 3850)))[0];
  assert.deepEqual([l.lapTicks, l.stoodTicks, l.flags], [2650, 2010, []]);
  // the same stop with the line passed by on the way: two laps
  pad(t, 4300, 6310, BRAKE);
  pad(t, 6340, 6340, GO);
  l = laps(t.onSlot(slot(1, 3850 + 1250 + 2040)))[0];
  assert.deepEqual([l.stoodTicks, l.flags], [2040, ['possibleMissedLap']]);
  assert.equal(t.bestLapTicksOf(1), 600, 'a lap with a stop is never the best');
  // a stop after the crossing that is reported late belongs to the next lap
  pad(t, 7800, 8100, BRAKE);
  l = laps(t.onSlot(slot(1, 7740)))[0];
  assert.equal(l.stoodTicks, undefined);
  pad(t, 8130, 8130, GO);
  assert.equal(laps(t.onSlot(slot(1, 8700)))[0].stoodTicks, 330);
});
