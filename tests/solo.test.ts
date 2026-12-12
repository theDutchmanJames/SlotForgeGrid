'use strict';
// 2.5.2 Solo; SlotForge Digital phase 6: single-car practice, one driver and one car on car slot 0 (Car 1), no lane switch (renderer/engine/solo.js,
// landing.js, race.js, liveview.js, editor.js Followed, report.js and database/results.js "By car").
const test = require('node:test'),
  assert = require('node:assert/strict');
const So = require('../renderer/engine/solo.js');
const { code, has } = require('./source.cjs');
/** A row of what solo.js table gives: a car with its laps, best and average. */
interface SoloTestRow {
  lane: number;
  laps: number;
  best: number;
  avg: number;
}

test('a Solo setup runs as a Free practice that knows it is solo', () => {
  assert.equal(So.on({ sessionType: 'solo' }), true);
  assert.equal(So.on({ sessionType: 'practice' }), false);
  const eff = So.effective({ sessionType: 'solo', name: 'Evening test', soloSwitch: 'auto', fuelRules: 'f1', penaltySystem: 'p1' });
  assert.equal(eff.sessionType, 'practice');
  assert.equal(eff.solo, true);
  assert.equal(eff.name, 'Evening test');
  assert.equal(eff.soloSwitch, 'auto', 'an old setting is kept in the setup, and not read');
  assert.equal(eff.fuelRules, '', 'audit 2026-11: a race system left from another kind is not used');
  assert.equal(eff.penaltySystem, '');
  assert.equal(So.on(So.effective({ sessionType: 'solo' })), true);
  const race = { sessionType: 'race' };
  assert.equal(So.effective(race), race, 'any other setup is given back as it is');
  assert.equal(So.auto, undefined, 'phase 6: no lane switch, by button or by itself');
  const f = require('../schema.js').racesetups.fields;
  assert.deepEqual(
    f.find((x: SF.SchemaFieldDef) => x.key === 'sessionType').options.map((o: string[]) => o[0]),
    ['practice', 'qualifying', 'shootout', 'race', 'heats', 'endurance', 'tokens', 'solo']
  );
  assert.equal(
    f.find((x: SF.SchemaFieldDef) => x.key === 'soloSwitch'),
    undefined,
    'phase 6: "Which lane the car is on" is gone'
  );
});

test('one car on car slot 0, and a followed widget shows that car', () => {
  assert.equal(So.SLOT, 0);
  assert.equal(So.rows, undefined, 'no entry per lane any more');
  assert.equal(So.next, undefined, 'no lane switch');
  const lay = { name: 'Mine', widgets: [{ type: 'laptime', lane: 3, follow: true }, { type: 'laptime', lane: 1 }, { type: 'clock' }] };
  const on = So.layout(lay, So.SLOT);
  assert.deepEqual(
    on.widgets.map((w: { lane?: number }) => w.lane),
    [0, 1, undefined]
  );
  assert.equal(lay.widgets[0].lane, 3, 'the layout itself is not changed');
  const plain = { widgets: [{ type: 'laptime', lane: 0 }] };
  assert.equal(So.layout(plain, 0), plain, 'a layout without followed widgets is the same');
});

test('by car: laps driven, the best and the average of the laps that count, and all laps together', () => {
  const t = So.table([
    {
      lane: 0,
      carId: 'c1',
      carName: 'NSR Mosler',
      laps: [9100, 9031, 15000, 9200],
      bad: [false, false, true, false],
      invalid: [],
      pitLaps: [],
      removed: []
    },
    { lane: 1, carId: 'c1', carName: 'NSR Mosler', laps: [9180, 9300], bad: [false, false], invalid: [1], pitLaps: [], removed: [] },
    { lane: 2, carId: 'c1', carName: 'NSR Mosler', laps: [], bad: [] }
  ]);
  assert.deepEqual(
    t.rows.map((r: SoloTestRow) => [r.lane, r.laps, r.best, r.avg]),
    [
      [1, 4, 9031, 9110],
      [2, 2, 9180, 9180]
    ]
  );
  assert.deepEqual(t.all, { laps: 6, best: 9031, avg: 9128 });
  const h = So.tableHtml(
    t,
    (s: string | number) => String(s),
    (ms: number) => (ms / 1000).toFixed(3),
    'James, all laps'
  );
  assert(h.includes('<td>NSR Mosler</td><td>4</td><td>9.031</td><td>9.110</td>') && h.includes('<b>James, all laps</b>'));
  assert(!h.includes('<th>Lane</th>'), 'phase 6: no lane column (a saved Solo of before still shows, by car)');
});

test('Home, the race, the second screen and the results are wired', () => {
  const home = code('renderer/landing.js');
  assert(has(home, 'const solo = typeof Solo !== '));
  assert(!has(home, 'data-solo-lane='), 'phase 6: no lane to start on');
  assert(has(home, 'rows: (solo ? go.slice(0, 1) : go).map('), 'one entry, on car slot 0');
  const race = code('renderer/race.js');
  assert(has(race, 'Solo.effective(Shootout.effective(Endurance.effective(r.setup)))'));
  assert(!has(race, 'live.soloSwitch'), 'phase 6: no lane switch by the call button or Tab');
  assert(has(race, 'live.soloLane = solo ? Solo.SLOT : null;'), 'the followed car is car slot 0');
  assert(has(race, 'session.soloTable = Solo.table(eng.cars);'));
  assert(has(race, 'follow: solo ? live.soloLane : null,'), 'the second screen and the phones are told the car');
  assert(has(code('renderer/liveshare.js'), 'follow: Number.isInteger(c.follow) ? c.follow : null,'));
  assert(has(code('renderer/liveview.js'), 'if (!nodes || fresh || follow !== followBuilt) {'));
  assert(has(code('renderer/editor.js'), 'data-lanebtn="follow"'));
  assert(has(code('renderer/database/results.js'), "'<h4>By car</h4>' + Solo.tableHtml(s.soloTable"));
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'renderer', 'index.html'), 'utf8');
  assert(html.includes('<script src="engine/solo.js"></script>'));
});
