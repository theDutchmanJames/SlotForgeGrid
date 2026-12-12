'use strict';
// SlotForge Digital (phase 4): the cars of a race and how a car is told apart (renderer/cars.js): the 20 colours, and the car roundel (the car's
// number on its colour) with a pattern from car 21, where a colour comes back. And where the screens use the roundel.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path');
const C = require('../renderer/cars.js');
const src = (f: string) => fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8');

test('39 cars, 20 colours: the first 8 of a palette stay, car 21 takes the colour of car 1 again', () => {
  assert.equal(C.MAX_CARS, 39);
  assert.equal(C.PALETTE_SIZE, 20);
  assert.equal(C.APP.length, 20);
  assert.equal(new Set(C.APP).size, 20, 'twenty different colours');
  assert.equal(C.colourAt(C.APP, 20), C.colourAt(C.APP, 0));
  assert.equal(C.colourAt(C.APP, 38), C.APP[18]);
  assert.ok(!C.repeats(19) && C.repeats(20) && C.repeats(38));
});

test('the roundel: the number on the colour, a label that names the car, readable ink', () => {
  const r = C.roundel(2, '#3b82f6');
  assert.match(
    r,
    /^<span class="car-roundel" data-car="3" style="--car:#3b82f6;--car-ink:#[0-9a-f]{6}" role="img" aria-label="Car 3" title="Car 3"><\/span>$/
  );
  assert.ok(!r.includes('data-ring'), 'cars 1-20 have no pattern');
  assert.equal(C.inkOn('#f5c211'), '#111418', 'dark number on yellow');
  assert.equal(C.inkOn('#1d3a8a'), '#ffffff', 'white number on dark blue');
  assert.match(C.roundel(0, ''), /--car:#e5484d/, 'without a colour: the app’s car colours (car 1 red)');
  assert.match(C.roundel(4, 'red;x:1'), /--car:#a46bff/, 'a colour that is not a hex colour is not used');
  assert.match(
    C.roundel(5, '#fff', { size: 'sm', title: 'Alex <b>' }),
    /class="car-roundel car-roundel-sm".*aria-label="Car 6 · Alex &lt;b&gt;"/
  );
});

test('the roundel past 20: the same colour as the car 20 places before, with the pattern (data-ring) and its own number', () => {
  const a = C.roundel(0, ''),
    b = C.roundel(20, '');
  assert.equal(/--car:(#[0-9a-f]+)/.exec(a)![1], /--car:(#[0-9a-f]+)/.exec(b)![1]);
  assert.ok(!a.includes('data-ring') && b.includes(' data-ring="1"'));
  assert.match(b, / data-car="21" data-ring="1"/);
  assert.ok(
    Array.from({ length: 39 }, (_, i) => C.roundel(i, '')).every(
      (x: string, i: number) => x.includes(`data-car="${i + 1}"`) && x.includes('data-ring') === i >= 20
    )
  );
});

test('no roundel for what is not a car', () => {
  assert.equal(C.roundel(-1, ''), '');
  assert.equal(C.roundel(39, ''), '');
  assert.equal(C.roundel(1.5, ''), '');
  assert.equal(C.roundel(null, ''), '');
});

test('the pattern is in the style sheet, and the screens show the roundel', () => {
  const css = src('styles.css');
  assert.match(css, /\.car-roundel\{/);
  assert.match(
    css,
    /\.car-roundel::before\{content:attr\(data-car\)\}/,
    'the number is drawn from data-car (a picture with a label, not text read with the row)'
  );
  assert.match(css, /\.car-roundel\[data-ring\]\{background:repeating-linear-gradient/);
  assert.match(src('widgets.ts'), /CarsM\.roundel\(r\.lane/, 'the Leaderboard');
  assert.match(src('racecontrol.ts'), /C\.roundel\(r\.lane, r\.color\)/, 'the order on the race screen');
  assert.match(src('raceover.ts'), /C\.roundel\(lane, colorOf\(o, lane\)/, 'Race over');
  assert.match(src('resultsview.ts'), /CarsM\.roundel\(c\.lane/, 'the Results Wall');
  assert.match(src('lanecards.ts'), /CarsM\.roundel\(lane/, 'the car table');
  assert.match(
    src('timing.ts'),
    /case 'lanecolor':\s*case 'carid':/,
    'the Car Identity widget, and the Lane Colour widget of an older layout'
  );
});
