'use strict';
// Fuel, tyre changes and off-tracks on the race screen by themselves, and the Race Director's boxes (renderer/raceextras.ts).
const test = require('node:test'),
  assert = require('node:assert/strict');
const X = require('../renderer/raceextras.js'),
  W = require('../renderer/widgets.js'),
  E = require('../renderer/engine.js');

test('the columns: what the race has, in a fixed order; off-tracks only where the device sees them and the setup wants them', () => {
  assert.deepEqual(X.wanted({}, {}), []);
  assert.deepEqual(X.wanted({ tyreChanges: 1 }, { fuel: true, offs: true }), ['fuel', 'tyres', 'offs']);
  assert.deepEqual(X.wanted({ offColumn: 'off' }, { offs: true }), []);
  assert.deepEqual(X.wanted({}, { mand: true }), ['tyres']);
  assert.equal(X.changesOf({ sessionType: 'qualifying', tyreChanges: 2 }), 0, 'a race only');
  assert.equal(X.changesOf({ sessionType: 'race', tyreChanges: 2 }), 2);
  assert.equal(X.changesOf({ sessionType: 'heats', ofType: 'shootout', tyreChanges: 2 }), 0, 'a Qualy Shootout is qualifying');
});

test('the cells: fuel in %, low, empty, the tick, the number of off-tracks', () => {
  const cell = (k: string, o: object) => X.cellHtml(k, X.of(o));
  assert.match(cell('fuel', { fuel: 0.62 }), /width:62%.*62 %/);
  assert.match(cell('fuel', { fuel: 0.2 }), /low/);
  assert.doesNotMatch(cell('fuel', { fuel: 0.21 }), /low/);
  assert.match(cell('fuel', { fuel: 0.004 }), /1 %/, 'not empty yet');
  assert.match(cell('fuel', { fuel: 0 }), /Empty/);
  assert.match(cell('fuel', { fuel: 0.01, empty: true }), /Empty/, 'not enough for a lap');
  assert.equal(cell('fuel', { fuel: null }), '–');
  assert.match(cell('tyres', { done: 1, need: 2 }), /1 of 2/);
  assert.match(cell('tyres', { done: 2, need: 2 }), /✓/);
  assert.equal(cell('offs', { offs: 0 }), '0');
  assert.equal(X.cellHtml('offs', undefined), '–');
});

test('the built-in screens make room: the lap time makes way, nothing overlaps, every car count and Carrera', () => {
  type G = { type: string; x: number; y: number; w: number; lane: number | null; opt?: { show?: string; colXfuel?: boolean } };
  const all = ['fuel', 'tyres', 'offs'];
  for (const extras of [all, ['fuel'], ['tyres', 'offs']])
    for (const L of [W.defaultLayout(8, 'oxigen', [0, 3], extras), W.defaultLayout(6, 'carrera', [0, 1], extras)]) {
      const row = (L.widgets as G[]).filter(g => g.lane === 0 && g.y < 140).sort((a, b) => a.x - b.x);
      assert.deepEqual(
        row.filter(g => g.type === 'raceextra').map(g => g.opt!.show),
        extras
      );
      assert.ok(!row.some(g => g.type === 'laptime') && row.some(g => g.type === 'lastlap'));
      row.forEach((g, k) => k && assert.ok(g.x >= row[k - 1]!.x + row[k - 1]!.w, `${g.type} is free`));
      assert.equal(row.at(-1)!.x + row.at(-1)!.w, 990);
    }
  const boards = (n: number) => (W.defaultLayout(n, 'oxigen', null, all).widgets as G[]).filter(g => g.type === 'leaderboard');
  assert.deepEqual(
    [12, 30].map(n => boards(n).map(g => g.opt!.colXfuel)),
    [[true], [true, true]]
  );
  assert.deepEqual(
    W.defaultLayout(8, 'oxigen', [0]).widgets.map((g: G) => g.type),
    W.defaultLayout(8, 'oxigen', [0], []).widgets.map((g: G) => g.type)
  );
});

test('the race: a ticked tyre change, too many clicks, and a lap that an empty tank does not count', () => {
  const R = E.createRace({
    type: 'race',
    laps: 50,
    tyreChanges: 2,
    fuel: { on: true, tank: 4, perLap: 2, rate: 1, target: 0, empty: 'stop' },
    entries: [{ lane: 0, driverName: 'Anna' }]
  });
  assert.equal(R.tickTyres(0, 0), false, 'not before the start');
  R.start(0);
  const n = () => R.cars[0].tyTicks;
  R.tickTyres(0, 100);
  assert.equal(n(), 1);
  assert.match(R.tyreNoteOf(0), /tyre changes 1 of 2/);
  R.tickTyres(0, 200);
  assert.equal(n(), 2);
  R.tickTyres(0, 300);
  assert.equal(n(), 0);
  for (let k = 1; k <= 6; k++) R.cross(0, k * 5000);
  const laps = R.cars[0].laps.length,
    voids = R.events.filter((e: SF.RaceEvent) => e.type === 'lapvoid').length;
  assert.ok(laps <= 3 && voids >= 2, `${laps} laps, ${voids} not counted`);
  assert.equal(R.events.filter((e: SF.RaceEvent) => e.type === 'outoffuel').length, 1, 'said once');
  const none = E.createRace({ type: 'race', laps: 5, entries: [{ lane: 0 }] });
  none.start(0);
  assert.equal(none.tickTyres(0, 100), false, 'no rule');
});

test("Race Control's boxes: who still has to, names are safe, and who finished without", () => {
  const who = [
    { i: 0, name: '<i>Al', num: 1, mark: '', done: 1 },
    { i: 1, name: 'Bo', num: 4, mark: '', done: 0 }
  ];
  const h = X.tickHtml(who, 1);
  assert.match(h, /1 of 2 cars still to do/);
  assert.match(h, /&lt;i&gt;Al/);
  assert.equal(X.tickHtml(who, 0), '');
  assert.match(X.missingHtml(who, 1), /A car has not made.*data-rx-late="1">Bo · 0 of 1/s);
  assert.equal(X.missingHtml(who, 0), '');
});

test('the radio link and the firmware: what stands out, and what to do', () => {
  const row = (i: number, o = {}) => ({ i, lost: 0, power: 0, ctl: '4.14', car: '4.15', ...o });
  const rows = [row(0), row(1, { lost: 3 }), row(2, { power: 1 }), row(3, { ctl: '4.09' }), row(4, { car: '' })];
  assert.deepEqual(
    X.judge(rows).map((r: { todo: string[] }) => r.todo.length),
    [0, 1, 1, 1, 0],
    'an unknown version is not another one'
  );
  const who = rows.map(r => ({ i: r.i, name: 'D' + r.i, num: r.i + 1, mark: '' }));
  assert.match(X.linkHtml(rows, who, false), /3 cars to check/);
  assert.match(X.linkHtml([row(0)], who, true), /<details[^>]* open>.*All fine/s);
  assert.equal(X.linkHtml(undefined, who, true), '');
  const fw = (id: number, ctl: string, car = '') => ({ id, ctl, car });
  assert.equal(X.firmwareNote([fw(1, '4.14'), fw(2, '4.14'), fw(3, '')]), '');
  assert.match(X.firmwareNote([fw(1, '4.14'), fw(7, '4.09'), fw(2, '4.14')]), /controller 7 \(4\.09\), the others have 4\.14/);
  assert.match(X.firmwareNote([fw(1, '4.09'), fw(7, '4.14')]), /controller 1 \(4\.09\)/, 'as many of each: the newest is the usual one');
});
