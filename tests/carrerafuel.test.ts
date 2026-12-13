'use strict';
// SlotForge Grid (C2, C15, C16): the fuel strategy of a race on the Carrera Control Unit's fuel (renderer/carrerafuel.ts), and the Carrera
// Control Unit widgets that show it (renderer/carreraview.ts): CU Fuel Strategy, Box Call, Jump Start, Held Cars.
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../renderer/carrerafuel.js');
const V = require('../renderer/carreraview.js');

type Rec = Record<string, any>; // any: the cars and race logs the tests build

test('the drop per lap, the laps left and the box call; refuelling in the pit lane starts the measure again', () => {
  const s = F.create();
  assert.deepEqual(s.of(1), { fuel: null, drop: null, lapsLeft: null, box: '', boxIn: null, refuel: null, start: null });
  s.reading(1, 14, false, true);
  assert.equal(s.of(1).start, 14, 'the starting fuel on the armed grid (C16)');
  s.reading(1, 14, false, false);
  for (let lap = 1; lap <= 4; lap++) {
    s.reading(1, 14 - lap, false, false);
    s.lap(1, lap);
  }
  assert.deepEqual((({ fuel, drop, lapsLeft, box, boxIn }) => ({ fuel, drop, lapsLeft, box, boxIn }))(s.of(1)), {
    fuel: 10,
    drop: 1,
    lapsLeft: 10,
    box: 'ok',
    boxIn: 8
  });
  assert.equal(s.of(1, 6).box, 'end', 'six laps to go: enough to the end');
  for (let lap = 5; lap <= 10; lap++) {
    s.reading(1, 14 - lap, false, false);
    s.lap(1, lap);
  }
  assert.equal(s.of(1).box, 'soon');
  assert.equal(F.words(s.of(1)), 'Box in 2 laps');
  s.reading(1, 2, false, false);
  s.lap(1, 12);
  assert.equal(s.of(1).box, 'now');
  assert.equal(F.words(s.of(1)), 'Box now');
  s.reading(1, 0, false, false);
  assert.equal(F.words(s.of(1)), 'EMPTY · no laps', 'C15: an empty tank, no laps count');
  s.reading(1, 0, true, false);
  s.reading(1, 4, true, false);
  assert.deepEqual(s.of(1).refuel, { from: 0, to: 4 });
  assert.equal(F.words(s.of(1)), 'Refuelling 0 → 4');
  s.reading(1, 14, false, false);
  assert.equal(s.of(1).drop, null, 'after refuelling the drop is measured again');
});

test('the widgets: CU Fuel Strategy, Box Call, Jump Start, Held Cars read car.dev and the race log', () => {
  const dev = (d: Rec) => ({ kind: 'carrera', fuel: 9, drop: 0.5, lapsLeft: 18, box: 'ok', boxIn: 16, refuel: null, start: null, ...d });
  const eng: Rec = {
    cars: [
      { lane: 0, driverName: 'Jeroen', dev: dev({}) },
      { lane: 1, driverName: 'Sanne', dev: dev({ fuel: 0, box: 'empty', drop: null, lapsLeft: null }) },
      { lane: 2, driverName: 'Pieter', dev: dev({ fuel: 7, box: 'refuel', refuel: { from: 2, to: 7 }, held: 'Service Stop' }) }
    ],
    events: []
  };
  const fuel = V.fuelHtml(eng);
  assert.equal((fuel.match(/class="cuw-row"/g) || []).length, 3);
  assert.match(fuel, /9\/14/);
  assert.match(fuel, /EMPTY · no laps/);
  assert.match(fuel, /Refuelling 2 → 7/);
  assert.match(V.fuelHtml(eng, { rows: 1 }), /Jeroen/);
  assert.doesNotMatch(V.fuelHtml(eng, { rows: 1 }), /Sanne/);
  assert.match(V.fuelHtml({ cars: [{ lane: 0, dev: { kind: 'carrera', fuel: null } }] }), /does not use the fuel of the Control Unit/);
  assert.match(V.boxHtml(eng.cars[1]), /cuw-call empty.*EMPTY · no laps/);
  assert.match(V.boxHtml(eng.cars[0]), /OK.*18 laps of fuel/);
  assert.match(V.holdHtml(eng), /Pieter.*Held: Service Stop/);
  assert.equal((V.holdHtml(eng).match(/cuw-row/g) || []).length, 1);
  assert.match(V.jumpHtml(eng), /No jump start/);
  eng.events.push({ type: 'cu-false-start', car: -1 });
  assert.match(V.jumpHtml(eng), /Look at the blinking lamp/);
  eng.events.push({ type: 'cu-false-starter', car: 2, address: 3, rule: 'time' });
  assert.match(V.jumpHtml(eng), /<i class="blink">L4<\/i>.*Pieter \(lamp L4\)/);
  eng.events.push({ type: 'cu-go', car: -1 });
  assert.match(V.jumpHtml(eng), /No jump start/, 'the next GO clears it');
});
