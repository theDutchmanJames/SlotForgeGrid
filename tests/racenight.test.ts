'use strict';
/** an entry of a heat in the race journal (paddockJournal heats entries): its car, its lane and its laps */
interface DsJournalEntry {
  carId: string;
  lane: number;
  laps: DsJournalLap[];
}
/** a lap of the race journal: the time, when it arrived, and whether the box measured it */
interface DsJournalLap {
  time: number;
  at: number;
  measured?: boolean;
}
/** a participant of the race Paddock is sent (paddock-rich-mapper.js measured bundle) */
interface RichParticipant {
  laps: RichLap[];
}
/** a lap of a participant Paddock is sent */
interface RichLap {
  number: number;
  lane: number;
  durationMs: number;
  endedAtMs: number;
}
// Phase 2 (race night, 2.3.0): the sensor test, the virtual DS box, the DS choice of what a pause does with laps that are driven during it,
// timing hardware that is found when it is plugged in, and the setup guide of a fresh install.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const ST = require('../renderer/sensortest.js'),
  HD = require('../renderer/hwdetect.js'),
  WZ = require('../renderer/setupwizard.js'),
  SCHEMA = require('../schema.js');

// ---- the sensor test ----
test('the sensor test counts crossings per lane, ignores a bouncing sensor, and names the lanes that saw no car', () => {
  const T = ST.createTally(4);
  assert.equal(ST.summary(T).text, 'No lane has seen a car yet. Drive a car over the line in every lane.');
  ST.hit(T, 0, 1000);
  ST.hit(T, 0, 1100); // (a bounce: 100 ms later)
  ST.hit(T, 0, 6200);
  ST.hit(T, 2, 1500);
  assert.deepEqual(T.hits, [2, 0, 1, 0]);
  assert.equal(T.lap[0], 5200, 'the lap time is from the first crossing, not the bounce');
  assert.deepEqual(ST.summary(T), { ok: false, text: 'Lanes 2 and 4 have not seen a car yet.' });
  ST.hit(T, 1, 2000);
  assert.equal(ST.summary(T).text, 'Lane 4 has not seen a car yet.');
  ST.hit(T, 3, 2500);
  ST.hit(T, 5, 2600); // (a sensor of a lane that this race does not have)
  const s = ST.summary(T);
  assert.equal(s.ok, true);
  assert.match(s.text, /Every lane has seen a car\..*lane 6, which this race does not have/);
});

test('a lap time the hardware measured itself (DS) is used as it is', () => {
  const T = ST.createTally(2);
  ST.hit(T, 1, 500, undefined);
  ST.hit(T, 1, 520, 5432.1); // (a DS frame can arrive right after the previous one: its own measured time counts)
  assert.equal(T.hits[1], 2);
  assert.equal(T.lap[1], 5432.1);
});

test('no timing interface yet: the sensor test has no source, also for retired analogue hardware', () => {
  for (const hw of ['none', 'trackmate', 'ds', undefined]) assert.equal(ST.source(hw, {}, {}), null, String(hw));
});

// ---- hardware found when it is plugged in ----
test('a plugged-in USB device is left alone while SlotForge Digital knows no device kinds (the oXigen and Carrera links of phase 3)', () => {
  const ch340 = { usbVendorId: 0x1a86, usbProductId: 0x7523 };
  assert.deepEqual(HD.decide({}, ch340, { chosen: 'none' }), { action: 'none' });
  assert.deepEqual(HD.decide({ hwIgnored: ['1A86:7523'] }, ch340, { chosen: 'none' }), { action: 'none' });
  assert.deepEqual(HD.decide({}, {}, { chosen: 'none' }), { action: 'none' }, 'a COM port without USB numbers cannot be told apart');
  assert.equal(HD.describe(ch340).name, 'CH340 USB serial (1A86:7523)');
});

// ---- the setup guide ----
test('the setup guide shows for a fresh install until it is finished or skipped, and comes back to the step it was at', () => {
  assert.equal(WZ.shouldShow({}, { setups: 0 }), true, 'a fresh install');
  assert.equal(WZ.shouldShow({}, { setups: 2 }), false, 'someone who already races');
  assert.equal(WZ.shouldShow({ setupGuide: 'skipped' }, { setups: 0 }), false);
  assert.equal(WZ.shouldShow({ setupGuide: 'done' }, { setups: 0 }), false);
  assert.equal(WZ.shouldShow({ setupGuide: { step: 3 } }, { setups: 5 }), true, 'started again from App Settings');
  // (SlotForge Digital: a guide of before version 3 at its timing hardware, step 4, is at the timing hardware still: now step 2)
  assert.deepEqual(WZ.progressOf({ setupGuide: { step: 4, trackId: 't', driverIds: ['a', '', 7], carIds: ['c'] } }), {
    step: 2,
    trackId: 't',
    driverIds: ['a'],
    carIds: ['c']
  });
  assert.equal(WZ.progressOf({ setupGuide: { step: 99 } }).step, WZ.STEPS.length - 1);
});

test('the test race is a 3-lap race on the track, with every other setting as a new race setup starts', () => {
  const r = WZ.setupRecord(SCHEMA, 't1');
  assert.equal(r.name, 'Test race (3 laps)');
  assert.equal(r.sessionType, 'race');
  assert.equal(r.raceBy, 'laps');
  assert.equal(r.laps, 3);
  assert.equal(r.track, 't1');
  const withDefault = SCHEMA.racesetups.fields.filter(
    (f: { key: string; default?: unknown }) => f.key && f.default !== undefined && !['name', 'sessionType', 'raceBy', 'laps', 'track'].includes(f.key)
  );
  assert(withDefault.length > 10);
  withDefault.forEach((f: { key: string; default?: unknown }) => assert.deepEqual(r[f.key], f.default, f.key));
});

test('the guide puts the drivers on their lanes in order, with their cars, and never adds a name twice', () => {
  assert.deepEqual(WZ.assignmentRows(4, ['a', 'b'], ['x']), [
    { driverId: 'a', carId: 'x' },
    { driverId: 'b', carId: '' }
  ]);
  assert.deepEqual(WZ.assignmentRows(2, ['a', 'b', 'c'], []).length, 2, 'more drivers than lanes: the first ones race');
  assert.deepEqual(WZ.namesOf([' Anna ', '', 'anna', 'Bjorn']), ['Anna', 'Bjorn']);
});

// ---- DS lap times that do not fit Timing's arrival moments (2.3.1) ----
const Mapper = require('../paddock-rich-mapper.js'),
  { s: dsBase, L: dsRows } = require('./fixtures/rich-mapper-rounding/keyboard-race.json');
const dsDb = Object.values<{ configuration: { databaseId: string } }>(dsBase.paddockJournal.captures)[0].configuration.databaseId;
function dsRace(edit: (e: DsJournalEntry, row: (n: number) => SF.LapFields) => void) {
  const s = structuredClone(dsBase),
    rows = structuredClone(dsRows),
    e = s.paddockJournal.heats[0].entries[0];
  e.laps.forEach((l: DsJournalLap) => (l.measured = true));
  edit(e, (n: number) => rows.find((r: SF.LapFields) => r.carId === e.carId && r.lapNumber === n));
  return { s, rows };
}
test('DS: a measured lap a little longer than the gap between two arrivals is accepted, with its time untouched and a note', () => {
  const { s, rows } = dsRace((e, row) => {
    e.laps[3].time += 25; // (the serial line delivered the crossing 25 ms early, relative to the one before)
    row(4).time = e.laps[3].time;
  });
  const { bundle } = Mapper.measured(s, rows, dsDb),
    p = bundle.race.participants.find((x: RichParticipant) => x.laps.some((l) => l.number === 4));
  assert.equal(p.laps.find((l: RichLap) => l.number === 4).durationMs, s.paddockJournal.heats[0].entries[0].laps[3].time, 'the measured time is kept');
  let prior = null;
  for (const l of p.laps) {
    if (prior !== null) assert(l.endedAtMs - l.durationMs >= prior);
    prior = l.endedAtMs;
  }
  assert(/moved forward to fit the lap times measured/.test(bundle.context.notes), 'the race says so');
});
test('DS: laps kept during a pause, all added at the resume, are accepted in order', () => {
  const { s, rows } = dsRace((e) => {
    const at = e.laps[5].at;
    e.laps[3].at = at;
    e.laps[4].at = at; // (laps 4, 5 and 6 arrive together when the race resumes)
  });
  const { bundle } = Mapper.measured(s, rows, dsDb),
    laps = bundle.race.participants.flatMap((p: RichParticipant) => p.laps).filter((l: RichLap) => l.lane === s.paddockJournal.heats[0].entries[0].lane);
  assert.deepEqual(
    laps.map((l: RichLap) => l.number),
    [...laps.map((l: RichLap) => l.number)].sort((a, b) => a - b)
  );
  const duration = Date.parse(bundle.race.endedAt) - Date.parse(bundle.race.startedAt);
  assert(
    laps.every((l: RichLap) => l.endedAtMs <= duration),
    'the session still covers its last crossing'
  );
});
test('DS: a mismatch of more than 15 minutes is no clock difference and stays refused; Timing-timed laps keep the 1 ms rule', () => {
  const { s, rows } = dsRace((e, row) => {
    e.laps[3].time += 16 * 60e3;
    row(4).time = e.laps[3].time;
  });
  assert.throws(() => Mapper.measured(s, rows, dsDb), /overlap or are incomplete/);
});
test('the race journal marks the laps whose time the hardware measured', () => {
  const PR = require('../renderer/paddockrace.js'),
    E = require('../renderer/engine.js');
  const r = E.createRace({ type: 'race', laps: 10, entries: [{ lane: 0, carId: 'c', driverId: 'd' }] }),
    journal = { heats: [] };
  PR.attach(
    r,
    journal,
    1,
    () => 0,
    (t: number) => t
  );
  r.start(0);
  r.cross(0, 100);
  r.cross(0, 5100);
  r.cross(0, 10150, { measuredMs: 5020 });
  const laps = r.paddockReview().entries[0].laps;
  assert.equal(laps[0].measured, undefined, 'a lap of Timing’s own clock');
  assert.equal(laps[1].measured, true);
});
// ---- (2.4.0) a DS race from before 2.3.1: its journal does not say which laps the box measured ----
test('a journal from before the marks (a DS race of then) is accepted, with the note; a journal with marks keeps the strict rule', () => {
  const old = () => {
    const s = structuredClone(dsBase),
      rows = structuredClone(dsRows),
      e = s.paddockJournal.heats[0].entries[0];
    e.laps.forEach((l: DsJournalLap) => delete l.measured); // (no lap says the box measured it)
    e.laps[3].time += 25;
    rows.find((r: SF.LapFields) => r.carId === e.carId && r.lapNumber === 4).time = e.laps[3].time;
    return { s, rows };
  };
  const a = old();
  delete a.s.paddockJournal.marks;
  const { bundle } = Mapper.measured(a.s, a.rows, dsDb);
  assert(/moved forward to fit the lap times measured/.test(bundle.context.notes));
  const b = old();
  b.s.paddockJournal.marks = 1;
  assert.throws(
    () => Mapper.measured(b.s, b.rows, dsDb),
    /overlap or are incomplete/,
    'a lap of Timing’s own clock that overlaps is a real contradiction'
  );
});
test('a new race journal carries the marks; a journal that has heats already is left as it is', () => {
  const PR = require('../renderer/paddockrace.js'),
    E = require('../renderer/engine.js');
  const mk = () => E.createRace({ type: 'race', laps: 10, entries: [{ lane: 0, carId: 'c', driverId: 'd' }] });
  const fresh: { heats: unknown[]; marks?: number } = { heats: [] };
  PR.attach(
    mk(),
    fresh,
    1,
    () => 0,
    (t: number) => t
  );
  assert.equal(fresh.marks, 1);
  const older: { heats: unknown[]; marks?: number } = { heats: [{ id: 1, name: 'Heat 1', startedAt: 0, endedAt: null, entries: [], crossings: {} }] };
  PR.attach(
    mk(),
    older,
    1,
    () => 0,
    (t: number) => t
  );
  assert.equal(older.marks, undefined, 'a race resumed after the update keeps what its journal could say');
});
