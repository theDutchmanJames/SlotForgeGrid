'use strict';
// SlotForge Grid 1.1.3: the built-in rows layouts (Carrera 6+2, Digital 8) follow the race. Each row is one car; once the lights are out it
// moves to that car's place, so the leader's row is at the top. Before the start the rows stay in car order. The ghost car and the pace car
// (Carrera 6+2) are not in the classification and keep their slim rows. A layout of your own is never moved (it has no placeRows).
const test = require('node:test');
const assert = require('node:assert/strict');
const Wd = require('../renderer/widgets.js');
const LC = require('../renderer/canvas.js');

type Rec = Record<string, any>; // any: the stand-ins of the race state

// the frame a canvas paints: the phase and the standings, best first (lanes: the car slots in race order)
const frame = (phase: string, lanes: number[]): Rec => ({
  phase,
  standings: () => lanes.map((lane, k) => ({ pos: k + 1, index: lane, car: { lane } }))
});

test('Carrera 6+2 and Digital 8 name their rows, the leaderboards and token layout do not', () => {
  assert.deepEqual(Wd.carreraLayout([0, 2, 4]).placeRows, { lanes: [0, 2, 4], top: 104, step: 46 });
  assert.deepEqual(Wd.carreraLayout().placeRows, { lanes: [0, 1, 2, 3, 4, 5], top: 104, step: 46 });
  assert.deepEqual(Wd.defaultLayout(8, 'oxigen', [3, 1, 7]).placeRows, { lanes: [1, 3, 7], top: 104, step: 47 });
  assert.equal(Wd.defaultLayout(12).placeRows, undefined);
  assert.equal(Wd.tokenLayout(4).placeRows, undefined);
});

test("a row moves to its car's place once the race runs", () => {
  const L = Wd.carreraLayout([0, 1, 2]);
  const s = LC.placeShift(L, frame('running', [2, 0, 1]));
  assert.equal(s.get(2), -2 * 46); // (the leader, car 3, from the third row to the first)
  assert.equal(s.get(0), 46);
  assert.equal(s.get(1), 46);
  assert.equal(LC.placeShift(L, frame('review', [1, 0, 2])).get(1), -46); // (the result stays in place order)
});

test('before the start, and in a layout of your own, nothing moves', () => {
  const L = Wd.carreraLayout([0, 1, 2]);
  assert.equal(LC.placeShift(L, frame('ready', [2, 0, 1])).size, 0);
  assert.equal(LC.placeShift(L, frame('countdown', [2, 0, 1])).size, 0);
  const own = { ...L, placeRows: undefined };
  assert.equal(LC.placeShift(own, frame('running', [2, 0, 1])).size, 0);
});

test('the ghost car and the pace car keep their rows; a car without a row is passed over', () => {
  const L = Wd.carreraLayout([0, 1]);
  const s = LC.placeShift(L, frame('running', [6, 7, 1, 5, 0])); // (6, 7: ghost and pace car; 5: no row)
  assert.equal(s.has(6), false);
  assert.equal(s.has(7), false);
  assert.equal(s.get(1), -46);
  assert.equal(s.get(0), 46);
});

test('only the widgets of a row move: the Sector Bar of car 1 stays below the rows', () => {
  const L = Wd.carreraLayout([0, 1, 2]);
  const ofCar0 = L.widgets.filter((w: Rec) => w.lane === 0);
  const bar = ofCar0.find((w: Rec) => w.type === 'aiosectors');
  assert.ok(bar, 'Carrera 6+2 has the Sector Bar of the first car');
  assert.equal(LC.inRows(bar, L.placeRows), false);
  assert.ok(
    ofCar0.filter((w: Rec) => w.type !== 'aiosectors').every((w: Rec) => LC.inRows(w, L.placeRows)),
    'every other widget of car 1 is in its row'
  );
  assert.equal(LC.inRows({ lane: 6, y: 382 }, L.placeRows), false); // (the ghost car's slim row)
});

const Aio = require('../renderer/allinone.js');

test('the Sector Bar and Best Sectors follow their car, or the leader', () => {
  const S = frame('running', [4, 2, 0]);
  assert.equal(Aio.followLane({ type: 'aiosectors', lane: 0, opt: {} }, S), null); // (its own car)
  assert.equal(Aio.followLane({ type: 'aiosectors', lane: 0, opt: { follow: 'leader' } }, S), 4);
  assert.equal(Aio.followLane({ type: 'aiobestsectors', lane: 0, opt: { follow: 'leader' } }, S), 4);
  assert.equal(Aio.followLane({ type: 'aiolane', lane: 0, opt: { follow: 'leader' } }, S), null); // (only the sector cards)
  assert.equal(Aio.clean({ follow: 'leader' }).follow, 'leader');
  assert.equal(Aio.clean({}).follow, 'lane');
  for (const type of ['aiosectors', 'aiobestsectors']) {
    const f = Aio.options(type).find((o: Rec) => o.key === 'follow');
    assert.deepEqual(
      f.choices.map((c: string[]) => c[0]),
      ['lane', 'leader']
    );
    assert.equal(f.default, 'lane');
  }
  // (1.1.5) the card takes the leader's colours too, and gives them back when its own car leads
  const g = globalThis as unknown as Rec,
    before = { AllInOne: g.AllInOne, Widgets: g.Widgets, Frame: g.Frame };
  try {
    Object.assign(g, { AllInOne: Aio, Widgets: Wd, Frame: require('../renderer/frame.js') });
    const w = { ...Wd.newWidget('aiosectors', 0, 0, 0), opt: { follow: 'leader' } },
      layout = { laneColors: Array.from({ length: 6 }, (_, i) => ({ bg: '#00000' + i, text: '#ffffff' })) },
      n: Rec = { w, layout, base: Wd.colorsOf(w, layout), last: ['x'], el: { classList: { add() {} }, style: { setProperty() {} } } };
    assert.equal(n.base.bg, '#000000');
    LC.follow(n, S);
    assert.deepEqual([n.w.lane, n.base.bg, n.last], [4, '#000004', null], "car 5's colours");
    n.last = ['y'];
    LC.follow(n, S);
    assert.deepEqual(n.last, ['y'], 'the same leader: nothing drawn again');
    LC.follow(n, frame('running', [0, 4, 2]));
    assert.deepEqual([n.w.lane, n.base.bg], [0, '#000000'], 'the lead changes');
    const fixed: Rec = { w: { ...w, opt: {} }, layout };
    LC.follow(fixed, S);
    assert.equal(fixed.w.lane, 0, 'a card of one car stays with its car');
  } finally {
    Object.assign(g, before);
  }
  const bar = Wd.carreraLayout([0, 1, 2]).widgets.find((w: Rec) => w.type === 'aiosectors');
  assert.equal(bar.opt.follow, 'leader', "Carrera 6+2 shows the leader's sectors");
  assert.equal(LC.emptySlot({ ...bar, lane: 3 }, { carByLane: () => null }), false, 'drawn even when its own slot has no car');
});
