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
