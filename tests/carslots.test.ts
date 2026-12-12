'use strict';
// SlotForge Digital: the screens show car slots (entry.lane 0..38), not analogue lanes. The Time Token layout for any number of cars, the
// colours of the charts and the Live Track, the car numbers the announcer says, the words "Car N" where a slot was called a lane, and the
// colours of the PDF report.
const test = require('node:test');
const assert = require('node:assert/strict');
const Cars = require('../renderer/cars.js');
(globalThis as Record<string, unknown>).Cars = Cars;
const W = require('../renderer/widgets.js');

type Rec = Record<string, any>; // any: layouts, widgets and models read back by the tests

const lanesOf = (L: Rec) => [...new Set(L.widgets.filter((w: Rec) => w.lane !== null && w.lane !== undefined).map((w: Rec) => w.lane))];
const insideCanvas = (L: Rec) => L.widgets.every((w: Rec) => w.x >= 0 && w.y >= 0 && w.x + w.w <= 1000 && w.y + w.h <= 562.5);

test('the Time Token layout has a row for every car of the session', () => {
  assert.deepEqual(lanesOf(W.tokenLayout()), [0, 1, 2, 3, 4, 5, 6, 7], 'no count: the eight rows as before');
  assert.deepEqual(lanesOf(W.tokenLayout(4)), [0, 1, 2, 3]);
  for (const n of [9, 12, 20, 21, 39]) {
    const L = W.tokenLayout(n);
    assert.deepEqual(
      lanesOf(L),
      Array.from({ length: n }, (_, i) => i),
      n + ' cars: a row each'
    );
    for (let l = 0; l < n; l++)
      assert.ok(
        L.widgets.some((w: Rec) => w.lane === l && w.type === 'tokenclock'),
        `${n} cars: car ${l + 1} has its Token Clock`
      );
    assert.ok(insideCanvas(L), n + ' cars: every widget on the screen');
    assert.ok(
      L.widgets.some((w: Rec) => w.type === 'textrace' && w.opt?.text === 'Token Clock'),
      n + ' cars: the tower names its Token Clock column'
    );
  }
  assert.deepEqual(lanesOf(W.tokenLayout(99)).length, Cars.MAX_CARS, 'never more than the most cars');
});

test('the rows of a big token session do not overlap', () => {
  for (const n of [20, 39]) {
    const rows = W.tokenLayout(n).widgets.filter((w: Rec) => w.type === 'tokenclock');
    for (const a of rows)
      for (const b of rows)
        if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${n} cars: rows apart`);
  }
});

test('a chart and the Live Track draw every car in its own colour, the colour of its roundel', () => {
  const CW = require('../renderer/chartwidgets.js');
  const cars = [0, 8, 1, 9, 20].map(l => ({ lane: l, driverName: 'D' + (l + 1), laps: [9000, 9100], bad: [] }));
  for (const style of ['line', 'track']) {
    const m = CW.model({ style }, { eng: { cars }, layout: { laneColors: [] } });
    for (const s of m.series) assert.equal(s.color, Cars.colourAt(Cars.APP, s.lane), `${style}: car ${s.lane + 1} as its roundel`);
    assert.notEqual(m.series.find((s: Rec) => s.lane === 8).color, m.series.find((s: Rec) => s.lane === 0).color, 'car 9 is not car 1');
  }
  const m = CW.model({ style: 'line' }, { eng: { cars }, layout: { laneColors: [{ bg: '#123456' }] } });
  assert.equal(m.series.find((s: Rec) => s.lane === 0).color, '#123456', "the layout's colour of the car first");
});

test("the Live Race Director's car table takes the layout's car colours", () => {
  const { code, flat } = require('./source.cts');
  const src = flat(code('renderer/liveview.js'));
  const at = src.indexOf(flat("LaneCards.build($('dir-cards'),"));
  assert.ok(at >= 0, 'the car table');
  const opts = src.slice(at, src.indexOf(flat('bind: false'), at));
  assert.ok(opts.includes(flat('color: l => HomeStats.laneColor(st.layout, l)')), 'its roundels in the colours of the layout');
});

test('the track page and the help say nothing of lane statistics: a digital car changes lanes, its slot is no lane', () => {
  const { code } = require('./source.cts');
  const C = require('../renderer/clubstats.js');
  const x = C.track([], [], { id: 't1', lanes: 2 }, {});
  assert.equal(x.verdict, undefined, 'no lane verdict');
  assert.equal(x.lanes, undefined, 'no lanes of laps');
  assert.equal(C.laneVerdict, undefined);
  const page = code('renderer/database/statisticsview.js');
  assert.ok(!page.includes('is every lane as quick?') && !page.includes('braid or the guide slot'), 'no Lanes box');
  assert.ok(!page.includes("['lanes', 'Lanes'"), 'no Lanes tab');
  const help = code('renderer/help.js');
  assert.ok(!help.includes('braid or the guide slot') && !help.includes("each lane's average lap"), 'the help does not promise it');
});

test('a car slot is called a car, not a lane', () => {
  const { code, has } = require('./source.cts');
  const live = code('renderer/liveview.js');
  assert.ok(
    !live.includes('>Lane ${lane + 1}</span>') && has(live, '>${esc(Cars.label(lane))}</span>'),
    'the driver card of the Live view'
  );
  assert.ok(!live.includes('Remember my lane on this device') && live.includes('Remember my car on this device'), 'the grid tool');
  assert.ok(!live.includes(', lane ${cur.lane + 1}.'), 'the grid tool says the car');
  assert.ok(has(code('renderer/editor.js'), '>${esc(Cars.label(l))}</option>'), 'the inspector of a widget');
  assert.ok(code('renderer/racedeck.js').includes('Tyre for the next stop of car ${lane + 1}'), 'the tyre box');
  assert.equal(W.TEXT_LANE_VARS.find((v: string[]) => v[0] === 'lane')[1], 'Car number', 'the {lane} of a text widget');
  const R = require('../renderer/report.js');
  const sheet = R.heatSheetHtml({
    title: 'T',
    list: [{ name: 'Heat 1', label: '', drivers: [{ lane: 0, name: 'A' }], rows: [] }],
    lanes: 2
  });
  assert.ok(sheet.includes('<th>Car 1</th><th>Car 2</th>') && sheet.includes('2 cars') && !sheet.includes('2 lanes'), 'the heat list');
});

test('the PDF race report colours every car as the app does', () => {
  const RR = require('../renderer/racereport.js');
  for (let slot = 0; slot < Cars.MAX_CARS; slot++) {
    assert.equal(RR.carColor(slot), Cars.colourAt(Cars.APP, slot), `car ${slot + 1}`);
    assert.equal(RR.laneColor(slot + 1), Cars.colourAt(Cars.APP, slot), `column ${slot + 1} of the heat list`);
  }
});
