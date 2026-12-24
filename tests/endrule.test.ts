// The end rule 'lap': when the leader has finished, every other car finishes on its next crossing of the line, and that lap counts.
const { test } = require('node:test') as typeof import('node:test');
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const E = require('../renderer/engine.js');
const Words = require('../renderer/setupwords.js');
const schema = require('../schema.js');

const people = [0, 1, 2].map(lane => ({ lane, driverId: 'd' + lane, driverName: 'D' + lane }));
const race = (over: Record<string, unknown> = {}): SF.Race => {
  const r = E.createRace({ type: 'race', laps: 4, endRule: 'lap', skipFirst: false, entries: people, ...over });
  r.start(0);
  r.cars.forEach((c: SF.Car) => (c.started = true));
  return r;
};
const drive = (r: SF.Race, list: [number, number][]) => list.forEach(([lane, t]) => r.cross(lane, t));
const order = (r: SF.Race) => r.standings().map((x: SF.RaceStanding) => x.car.lane).join('');

test('the others complete the lap they are on, and are ranked by laps and then time', () => {
  const r = race();
  drive(r, [[0, 5000], [1, 6000], [2, 9000], [0, 10000], [1, 12000], [0, 15000], [1, 18000], [2, 18000]]);
  assert.equal(r.leadInMs, null);
  r.cross(0, 20000);
  assert.equal(r.status, 'running');
  assert.equal(r.leadInMs, 20000);
  r.cross(1, 24000);
  assert.equal(r.cars[1].done, true);
  assert.equal(r.status, 'running');
  r.cross(2, 27000);
  assert.equal(r.status, 'finished');
  assert.equal(r.endedBy, 'Every car finished');
  assert.deepEqual(r.cars.map((c: SF.Car) => c.laps.length), [4, 4, 3]);
  assert.equal(order(r), '012');
  assert.equal(r.finishedLaps(r.cars[2]), false);
});

test('the other two rules are as they were', () => {
  const all = race({ endRule: 'all', laps: 2 }), lead = race({ endRule: 'leader', laps: 2 });
  for (const r of [all, lead]) drive(r, [[0, 5000], [1, 6000], [2, 9000], [0, 10000]]);
  assert.equal(lead.status, 'finished');
  assert.equal(lead.endedBy, 'The lead car finished');
  drive(all, [[1, 12000], [2, 18000]]);
  assert.equal(all.status, 'finished');
  assert.equal(all.cars[2].laps.length, 2);
  assert.equal(all.leadInMs, null);
});

test('a lapped car that is done does not pass one that did the same laps sooner', () => {
  const r = race();
  drive(r, [[0, 4000], [1, 5000], [0, 8000], [1, 10000], [0, 12000], [2, 13000], [0, 16000], [2, 17000]]);
  assert.equal(r.cars[2].done, true);
  assert.equal(r.cars[1].laps.length, 2);
  assert.equal(order(r), '012');
});

test('a car that is out is not waited for; one that never comes can be retired', () => {
  const r = race({ laps: 2 });
  drive(r, [[0, 5000], [1, 6000], [2, 7000]]);
  r.retire(2, 8000);
  r.cross(0, 10000);
  assert.equal(r.status, 'running');
  r.retire(1, 30000);
  assert.equal(r.status, 'finished');
});

test('added time counts: a car on its last lap can still win from the leader', () => {
  const r = race({ laps: 3 });
  drive(r, [[0, 4000], [1, 5000], [2, 9000], [0, 8000], [1, 10000]]);
  r.adjust(0, { laps: 0, ms: 60000 }, 10500);
  r.cross(0, 12000);
  assert.equal(r.leadInMs, 12000);
  r.cross(1, 15000);
  assert.equal(r.cars[1].laps.length, 3);
  assert.equal(order(r).slice(0, 2), '10'); // (3 laps each: the added minute decides)
});

test('a race that was interrupted after the leader finished goes on in the same way, over a pause too', () => {
  const r = race({ laps: 2 });
  drive(r, [[0, 5000], [1, 6000], [2, 9000], [0, 10000]]);
  const snap = r.snapshot(11000), back = race({ laps: 2 });
  assert(back.restore(snap));
  assert.equal(back.leadInMs, 10000);
  back.resume(50000);
  drive(back, [[1, 52000], [2, 54000]]);
  assert.equal(back.status, 'finished');
  const old = JSON.parse(JSON.stringify(snap));
  delete old.leadInMs; // (kept by an older version)
  assert(race({ laps: 2 }).restore(old));
});

test('a Distance Race: every lane its own laps, the others the lap they are on', () => {
  const lanes = [{ length: 10, laps: 3 }, { length: 12, laps: 3 }, { length: 10, laps: 3 }];
  const r = race({ laps: 0, distance: { mode: 'same', distance: 30, lanes } });
  drive(r, [[0, 4000], [1, 5000], [2, 9000], [0, 8000], [0, 12000], [1, 13000], [2, 18000]]);
  assert.equal(r.status, 'finished');
  assert.equal(order(r), '012');
});

test('virtual rivals: one that finishes lets the others complete their lap, and rivals follow the same rule', () => {
  const V = require('../renderer/virtualrival.js');
  const rival = (name: string, ms: number) => ({
    driverId: name,
    driverName: name,
    profile: V.clean({ name, trackId: 't', trackName: 'T', laneLength: 20, recording: [{ time: ms, lap: 1 }], end: 'repeat', mode: 'competitor', canFinish: true })
  });
  const r = race({ laps: 3, virtualRivals: [rival('fast', 4000), rival('slow', 5000)] });
  drive(r, [[0, 6000], [1, 6500], [2, 7000]]);
  r.tick(60000); // (one late tick, long after both rivals)
  assert.equal(r.status, 'running');
  assert.equal(r.leadInMs, 12000);
  assert.deepEqual((r.rivals as SF.Car[]).map(c => [c.laps.length, c.done]), [[3, true], [3, true]]); // (the slow one was on its third lap)
  drive(r, [[0, 61000], [1, 62000], [2, 63000]]);
  assert.equal(r.status, 'finished');
  assert.deepEqual(r.cars.map((c: SF.Car) => c.laps.length), [2, 2, 2]);
  // a real leader: the rivals complete their lap too
  const q = race({ laps: 3, virtualRivals: [rival('late', 9000)] });
  drive(q, [[0, 3000], [0, 6000], [0, 9500]]);
  q.tick(40000);
  assert.deepEqual((q.rivals as SF.Car[]).map(c => [c.laps.length, c.done]), [[2, true]]);
});

test('the time of the crossing decides, not the moment it was handled', () => {
  const r = race();
  drive(r, [[2, 9000], [0, 4000], [0, 8000], [0, 12000], [0, 16000]]);
  r.cross(2, 15990); // (over the line just before the leader)
  assert.equal(r.cars[2].done, false);
  r.cross(2, 21000);
  assert.equal(r.cars[2].laps.length, 3);
});

for (const endRule of ['lap', 'leader'])
  test(`a rival that finished just before the app stopped still counts after the restore (${endRule})`, () => {
    const V = require('../renderer/virtualrival.js');
    const profile = V.clean({ name: 'R', trackId: 't', trackName: 'T', laneLength: 20, recording: [{ time: 4000, lap: 1 }], end: 'repeat', mode: 'competitor', canFinish: true });
    const over = { laps: 3, endRule, virtualRivals: [{ driverId: 'r', driverName: 'R', profile }] };
    const r = race(over), back = race(over);
    r.tick(11990);
    assert(back.restore(r.snapshot(12010)));
    back.resume(50000);
    back.tick(50100);
    if (endRule === 'lap') assert.equal(back.leadInMs, 12000);
    else assert.equal(back.status, 'finished');
  });

test('a lapped car that is done has no laps to go in the widget', () => {
  (global as Record<string, unknown>).RaceEngine = E;
  (global as Record<string, unknown>).Stats = require('../renderer/stats.js');
  (global as Record<string, unknown>).Icons = require('../renderer/icons.js');
  (global as Record<string, unknown>).Avatars = require('../renderer/avatars.js');
  const Timing = require('../renderer/timing.js');
  const r = race();
  drive(r, [[0, 4000], [2, 7000], [0, 8000], [0, 12000], [0, 16000], [2, 17000]]);
  const S = require('../renderer/liveshare.js').makeShared({ eng: r, now: 17000, phase: r.status, track: { id: 't', length: 20 }, setup: { sessionType: 'race', laps: 4 }, layout: { laneColors: [] }, base: { personal: new Map(), track: Infinity, trackName: '' }, flash: new Map(), bestBy: new Map(), bestAll: Infinity, bestAllName: '', raceId: 'r' });
  const show = (lane: number, opt = {}) => Timing.content({ type: 'lapstogo', lane, opt }, S).html;
  assert.equal(show(2), 'Finished');
  assert.equal(show(2, { show: 'number' }), '0');
  assert.equal(show(1), '4 laps to go');
});

test('the setup offers the rule and says it in words', () => {
  const field = schema.racesetups.fields.find((f: SF.SchemaFieldDef) => f.key === 'endRule');
  assert.deepEqual(field.options.map((o: string[]) => o[0]), ['all', 'lap', 'leader']);
  const text = JSON.stringify(Words.describe({ sessionType: 'race', raceBy: 'laps', laps: 10, endRule: 'lap' }, {}));
  assert.match(text, /When the leader has finished, every other car finishes the lap it is on/);
});
