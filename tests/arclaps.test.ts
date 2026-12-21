'use strict';
// Scalextric Pro (ARC Pro): the laps rebuilt from the round-robin "latest crossing" (renderer/arclaps.ts). Lane switches, round-robin repeats,
// gaps (a lap far longer than the best), epochs (the clock reset), the minimum lap time, the held crossings after a link drop, the pit zone,
// the pit lane around the powerbase and no pit lane.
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

test('pit zone: a car stopped between the line and the second sensor for 3 s is in the pits; the second sensor ends it', () => {
  const t = createTracker();
  t.startRace(true);
  t.onSlot(slot(1, 600, 0, 605, 0)); // (a normal pass)
  t.onSlot(slot(1, 1200, 0, 605, 0)); // crossed the line, not the second sensor yet
  assert.equal(t.updateClock(1490).length, 0, '2.9 s: not yet');
  const start = t.updateClock(1500);
  assert.equal(start[0].type, 'pitStopStart');
  assert.equal(t.inPit(1), true);
  const e = t.onSlot(slot(1, 1200, 0, 2000, 0)).find((x: any) => x.type === 'pitStopEnd'); // any: an event
  assert.ok(e && e.durationTicks === 800);
  assert.equal(t.inPit(1), false);
});

test('pit zone: a normal pass caught between the sensors by one snapshot is not a stop', () => {
  const t = createTracker();
  t.startRace(true);
  t.onSlot(slot(1, 600, 0, 0, 0)); // (the snapshot came between the line and the second sensor)
  assert.equal(t.updateClock(780).length, 0); // the next rotation, 1.8 s later
  t.onSlot(slot(1, 600, 0, 603, 0));
  assert.equal(t.updateClock(2000).length, 0);
});

test('pit lane around the powerbase: the second sensor without the line is a lap through the pit lane', () => {
  const t = createTracker({ pit: 'around' });
  t.startRace(true);
  t.onSlot(slot(1, 600));
  const ev = t.onSlot(slot(1, 600, 0, 1250, 0)); // (the car took the pit lane: the line did not see it)
  const pl = ev.find((e: any) => e.type === 'pitLap'); // any: an event
  assert.ok(pl, 'a lap through the pit lane');
  assert.equal(pl.lapTicks, 650);
  assert.equal(t.lapsOf(1), 2);
  assert.equal(laps(t.onSlot(slot(1, 1850, 0, 1250, 0)))[0].lapTicks, 600, 'the next lap is timed from the pit exit');
  // a normal pass through the powerbase (the second sensor just after the line) is no pit lap
  assert.equal(
    t.onSlot(slot(1, 2450, 0, 2453, 0)).some((e: any) => e.type === 'pitLap'), // any: an event
    false
  );
  assert.equal(t.updateClock(5000).length, 0, 'no pit-zone stops in this mode');
});

test('no pit lane: no pit events', () => {
  const t = createTracker({ pit: 'none' });
  t.startRace(true);
  t.onSlot(slot(1, 600, 0, 605, 0));
  t.onSlot(slot(1, 1200, 0, 605, 0));
  assert.equal(t.updateClock(3000).length, 0);
  assert.equal(
    t.onSlot(slot(1, 1200, 0, 2000, 0)).some((e: any) => e.type === 'pitLap' || e.type === 'pitStopEnd'), // any: an event
    false
  );
});

test('pit zone: a slow pass, 1 s or more from the line to the second sensor, is told from a lap; a stop that no report showed is a stop', () => {
  const kinds = (e: any[]) => e.map(x => x.type).filter(k => /pit|zone/.test(k)); // any: events
  const t = createTracker();
  t.startRace(true);
  assert.deepEqual(kinds(t.onSlot(slot(1, 600, 0, 612, 0))), [], 'race speed: 0.12 s');
  const pass = t.onSlot(slot(1, 1200, 0, 1310, 0)).find((e: any) => e.type === 'zonePass'); // any: an event
  assert.deepEqual([pass.sinceTicks, pass.atTicks], [1200, 1310], 'rolled through in 1.1 s');
  const stop = t.onSlot(slot(1, 1800, 0, 2150, 0)).filter((e: any) => /pit/.test(e.type)); // any: events
  assert.deepEqual(
    stop.map((e: any) => [e.type, e.sinceTicks ?? e.durationTicks]), // any: events
    [
      ['pitStopStart', 1800],
      ['pitStopEnd', 350]
    ],
    'stood 3.5 s between two reports'
  );
  assert.equal(t.inPit(1), false);
  // a line crossing the powerbase missed: the second sensor alone, six seconds after the last line, is no stop
  assert.deepEqual(kinds(t.onSlot(slot(1, 1800, 0, 2760, 0))), []);
  const n = createTracker({ pit: 'none' });
  n.startRace(true);
  assert.deepEqual(kinds(n.onSlot(slot(1, 600, 0, 800, 0))), []);
});
