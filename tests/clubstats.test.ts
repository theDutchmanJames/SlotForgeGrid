'use strict';
// 2.5.5: Database › Statistics (renderer/clubstats.js, database/statisticsview.js, SlotForgeRestyle.md "Statistics"): the club at a glance, a car's figures,
// a track's figures with its record history and its lanes, Time Token Sessions left out, and the section wired into the Database.
const test = require('node:test'),
  assert = require('node:assert/strict');
const C = require('../renderer/clubstats.js');

/** A driver of a car (ClubStats.car drivers). */
interface ClubTestDriver {
  driverId: string;
  races: number;
  wins: number;
  best: number;
}
/** A track of a car (ClubStats.car tracks). */
interface ClubTestTrack {
  trackId: string;
  races: number;
  wins: number;
  best: number;
  record: number;
  holds: boolean;
}
/** A race of a car or a track (ClubStats rows). */
interface ClubTestRow {
  s: SF.Session;
  x: SF.Standing;
}
/** A car of a track (ClubStats.track cars). */
interface ClubTestCar {
  carId: string;
  races: number;
  wins: number;
  best: number;
}
const { code, has } = require('./source.cjs');

const row = (pos: number, driverId: string, carId: string, lane: number, best: number, o: Partial<SF.Standing> = {}) =>
  ({ pos, driverId, carId, lane, laps: 10, best, ...o }) as SF.Standing;
const S = (id: string, date: string, type: string, trackId: string, standings: SF.Standing[]) =>
  ({ id, date, sessionType: type, trackId, setupName: 'Club night', standings }) as SF.Session;
const L = (
  sessionId: string,
  trackId: string,
  driverId: string,
  carId: string,
  lane: number,
  time: number,
  date: string,
  o: Partial<SF.LapFields> = {}
) => ({ sessionId, trackId, driverId, carId, lane, time, date, ...o }) as SF.LapFields;

const sessions = [
  S('s1', '2026-11-01T19:00:00Z', 'race', 't1', [row(1, 'a', 'c1', 0, 6000), row(2, 'b', 'c2', 1, 6200)]),
  S('s2', '2026-11-08T19:00:00Z', 'race', 't1', [row(1, 'b', 'c1', 1, 5900), row(2, 'a', 'c2', 0, 6100)]),
  S('s3', '2026-11-15T19:00:00Z', 'practice', 't2', [row(1, 'a', 'c1', 0, 4000)]),
  S('s4', '2026-11-22T19:00:00Z', 'race', 't1', [row(0, 'a', 'c1', 0, 5800, { dq: true }), row(1, 'b', 'c2', 1, 6050)]),
  S('tok', '2026-11-29T19:00:00Z', 'tokens', 't1', [row(1, 'a', 'c1', 0, 3000)])
];
const laps = [
  // s1: lane 1 quicker than lane 2
  ...[6000, 6050, 6100, 6080, 6020].map((t, i) => L('s1', 't1', 'a', 'c1', 1, t, `2026-11-01T19:0${i}:00Z`)),
  ...[6200, 6250, 6300, 6280, 6220].map((t, i) => L('s1', 't1', 'b', 'c2', 2, t, `2026-11-01T19:0${i}:10Z`)),
  L('s1', 't1', 'b', 'c2', 2, 9000, '2026-11-01T19:06:00Z', { pit: true }), // a pit lap counts as a lap, not in the averages
  L('s1', 't1', 'b', 'c2', 2, 0, '2026-11-01T19:07:00Z'), // no time: not a lap
  // s2: a new record by b in c1
  L('s2', 't1', 'b', 'c1', 2, 5900, '2026-11-08T19:01:00Z'),
  L('s2', 't1', 'a', 'c2', 1, 6100, '2026-11-08T19:01:10Z'),
  L('s2', 't1', 'a', 'c2', 1, 5850, '2026-11-08T19:02:10Z', { invalid: true }), // an invalid lap is no lap
  // s3 on the other track
  L('s3', 't2', 'a', 'c1', 1, 4000, '2026-11-15T19:01:00Z'),
  // s4: a quicker lap taken out of the track records
  L('s4', 't1', 'a', 'c1', 1, 5800, '2026-11-22T19:01:00Z', { noTrackRecord: true }),
  L('s4', 't1', 'b', 'c2', 2, 6050, '2026-11-22T19:01:10Z'),
  // a Time Token Session: never counted
  L('tok', 't1', 'a', 'c1', 1, 3000, '2026-11-29T19:01:00Z'),
  L('', 't1', 'a', 'c1', 1, 3100, '2026-11-29T19:02:00Z', { token: true })
];
const lenOf = (t: string, lane: number | null) => (t === 't1' ? (lane === 0 ? 10 : 11) : 5);

test('the club: races, laps, distance, since when, and who and what raced most (Time Token Sessions left out)', () => {
  const c = C.club(sessions, laps, { lenOf });
  assert.equal(c.races, 4, 'the token session does not count');
  assert.equal(c.laps, 16, 'no-time, invalid and token laps are not laps; a pit lap is');
  assert.equal(c.metres, 5 * 10 + 6 * 11 + 11 + 10 + 5 + 10 + 11);
  assert.equal(c.since, '2026-11-01T19:00:00Z');
  assert.deepEqual(c.topDriver, ['b', 2], 'b won s2 and s4 (a practice win is no win)');
  assert.deepEqual(c.topCar, ['c1', 4]);
  assert.deepEqual(c.topTrack, ['t1', 3]);
  assert.deepEqual(C.club([], [], {}), { races: 0, laps: 0, metres: 0, since: '', topDriver: null, topCar: null, topTrack: null });
});

test('a car: races, wins and podiums from races only, its form, its best lap, its drivers and its tracks against the record', () => {
  const records = [L('s2', 't1', 'b', 'c1', 2, 5900, '2026-11-08T19:01:00Z')];
  const x = C.car(sessions, laps, 'c1', { records, lenOf });
  assert.equal(x.races, 4, 'the practice counts as a race driven, the token session does not');
  assert.equal(x.racing, 3);
  assert.equal(x.wins, 2);
  assert.equal(x.podiums, 2, 'a disqualified result is no podium');
  assert.deepEqual(x.form, [1, 1], 'a disqualified result has no place');
  assert.equal(x.avgPlace, 1);
  assert.equal(x.laps, 8);
  assert.equal(x.best!.time, 4000);
  assert.equal(x.best!.trackId, 't2');
  assert.equal(x.first!.id, 's1');
  assert.equal(x.last!.id, 's4');
  assert.equal(x.firstWin!.s.id, 's1');
  assert.deepEqual(x.recordsHeld, ['t1']);
  assert.deepEqual(
    x.drivers.map((d: ClubTestDriver) => [d.driverId, d.races, d.wins, d.best]),
    [
      ['a', 3, 1, 4000],
      ['b', 1, 1, 5900]
    ]
  );
  const t1 = x.tracks.find((t: ClubTestTrack) => t.trackId === 't1')!;
  assert.deepEqual([t1.races, t1.wins, t1.best, t1.record, t1.holds], [3, 2, 5800, 5900, true]);
  assert.deepEqual(
    x.rows.map((r: ClubTestRow) => r.s.id),
    ['s4', 's3', 's2', 's1'],
    'every race, newest first'
  );
  const none = C.car(sessions, laps, 'zz', {});
  assert.deepEqual([none.races, none.wins, none.best, none.first, none.avgPlace], [0, 0, null, null, 0]);
});

test("a track: its record and how it fell, the record's history without a lap taken out, the fastest drivers, the lanes and the cars", () => {
  const x = C.track(sessions, laps, { id: 't1', lanes: 2 }, { lenOf });
  assert.equal(x.races, 3);
  assert.equal(x.laps, 15, 'the laps of its races, not those of the token session');
  assert.deepEqual(
    x.history.map((l: SF.LapFields) => l.time),
    [6000, 5900],
    'the 5.800 taken out of the track records is not in the history'
  );
  assert.equal(x.record!.time, 5900, 'without the records of the book, the last of the history');
  assert.equal(x.beaten, 1);
  assert.deepEqual(
    x.fastest.map((l: SF.LapFields) => [l.driverId, l.time]),
    [
      ['a', 5800],
      ['b', 5900]
    ],
    'a lap out of the track records still counts for the driver'
  );
  assert.equal(x.lanes, undefined, 'SlotForge Digital: no lane statistics (the lane of a lap is its car slot)');
  assert.equal(x.drivers, 2);
  assert.deepEqual(
    x.cars.map((c: ClubTestCar) => [c.carId, c.races, c.wins, c.best]),
    [
      ['c1', 3, 2, 5800],
      ['c2', 3, 1, 6050]
    ]
  );
  const fair = laps.filter((l: SF.LapFields) => C.clean(l) && l.trackId === 't1' && l.sessionId && l.sessionId !== 'tok');
  assert.equal(fair.length, 14);
  assert.ok(
    Math.abs(x.avgLap - fair.reduce((a: number, l: SF.LapFields) => a + l.time, 0) / 14) < 1e-9,
    'the average lap of the clean laps'
  );
  const rec = C.track(sessions, laps, { id: 't1', lanes: 2 }, { records: [L('s9', 't1', 'z', 'c9', 1, 5000, '2026-10-01')] });
  assert.equal(rec.record!.time, 5000, "the Record Book's record wins");
});

test('a lap that counts, and a clean lap', () => {
  assert.ok(
    C.lapOk({ time: 5 } as SF.LapFields) &&
      !C.lapOk({ time: 5, token: true } as SF.LapFields) &&
      !C.clean({ time: 5, redFlag: true } as SF.LapFields)
  );
});

test('the section: Statistics under Racing in the Database, its pages, its links from the Record Book and the view cards', () => {
  const basics = code('renderer/database/basics.js'),
    view = code('renderer/database/statisticsview.js'),
    book = code('renderer/database/recordbookview.js'),
    viewer = code('renderer/database/viewer.js'),
    html = code('renderer/index.html');
  assert.ok(has(basics, "['statistics', 'Statistics']") && has(basics, "if (state.sub === 'statistics') return renderStatistics(box);"));
  assert.ok(html.indexOf('clubstats.js') > -1 && html.indexOf('database/statisticsview.js') < html.indexOf('"database.js"'));
  assert.ok(
    html.indexOf('database/recordbookview.js') < html.indexOf('database/statisticsview.js'),
    'the view uses the driver page of the Record Book'
  );
  assert.ok(has(html, '<link rel="stylesheet" href="statistics.css">'));
  assert.ok(has(view, "backLabel: backText('Statistics · Drivers'),"));
  assert.ok(has(view, 'const prev = stView.trail.pop();'), '(2.6.1) Back goes to the page a link was followed from');
  assert.ok(has(view, 'box.onclick = onClick;'), 'the driver page sets its own clicks: the other pages put theirs back');
  assert.ok(has(view, 'Time Token Sessions keep their own records'));
  assert.ok(has(book, "openStatistics('drivers', id, 'results')"), 'a driver in the Record Book opens their statistics');
  assert.ok(has(book, "${esc(o.backLabel || 'Record book')}"));
  assert.ok(has(viewer, 'return openStatistics(statsKind, item.id);'));
  assert.ok(has(code('renderer/database/manager.js'), "if (e === 'tracks' && state.focusTrack) {"));
});

test('(2.6.1 review) a heat race (no lane) is not a win from Lane 1; a track with 200,000 laps; the same lists are prepared once', () => {
  const ss = [
    {
      id: 'h1',
      trackId: 'tH',
      sessionType: 'race',
      date: '2026-11-01T20:00:00Z',
      standings: [{ pos: 1, driverId: 'a', carId: 'c1', lane: null }]
    },
    {
      id: 'h2',
      trackId: 'tH',
      sessionType: 'race',
      date: '2026-11-02T20:00:00Z',
      standings: [{ pos: 1, driverId: 'a', carId: 'c1', lane: 1 }]
    }
  ] as unknown as SF.Session[];
  const many: SF.LapFields[] = [];
  for (let i = 0; i < 200000; i++)
    many.push({
      sessionId: 'h2',
      trackId: 'tH',
      driverId: 'a',
      carId: 'c1',
      lane: 1 + (i % 2),
      lapNumber: i + 1,
      time: 5000 + (i % 97),
      date: '2026-11-02T20:00:00Z'
    } as SF.LapFields);
  const x = C.track(ss, many, { id: 'tH', lanes: 2 }, {});
  assert.equal(x.record!.time, 5000, 'the best of 200,000 laps, without Math.min(...)');
  assert.equal(x.cleanLaps.length, 200000);
  // the same lists: prepared once (the car of every card); a list that grew: prepared again
  const a1 = C.car(ss, many, 'c1', {}),
    a2 = C.car(ss, many, 'c1', {});
  assert.equal(a1.laps, a2.laps);
  many.push({
    sessionId: 'h2',
    trackId: 'tH',
    driverId: 'a',
    carId: 'c1',
    lane: 1,
    lapNumber: 200001,
    time: 4000,
    date: '2026-11-02T20:00:00Z'
  } as SF.LapFields);
  assert.equal(C.car(ss, many, 'c1', {}).laps, a1.laps + 1, 'a lap added: the lists are read again');
});
