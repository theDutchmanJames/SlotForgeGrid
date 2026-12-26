'use strict';
// A car that is no longer counted (renderer/missingcars.ts): when it is named, when it is not, and what Race Control and the race screens show.
const test = require('node:test'),
  assert = require('node:assert/strict');
const M = require('../renderer/missingcars.js');
const car = (lane: number, last: number, laps: number[] = [5000, 5100, 4900], o: Record<string, unknown> = {}) => ({
  lane,
  last,
  laps,
  driverName: 'D' + (lane + 1),
  pit: false,
  retired: false,
  blockAt: null,
  ...o
});
const AUTO = M.options({});
const at = (cars: unknown[], t: number, o = AUTO, more = {}) => M.list(cars, t, o, more).map((m: { i: number }) => m.i);

test('by itself: after two and a half usual laps, at least ten seconds; twice that under a yellow flag', () => {
  const cars = [car(0, 100000), car(1, 80000)];
  assert.deepEqual(at(cars, 92400), []);
  assert.deepEqual(at(cars, 92600), [1]);
  assert.deepEqual(at(cars, 92600, AUTO, { slow: true }), []);
  assert.deepEqual(at(cars, 105100, AUTO, { slow: true }), [1]);
  assert.deepEqual(at([car(0, 0, [2000, 2000])], 9900), [], 'short laps: not within ten seconds');
  assert.deepEqual(at([car(0, 0, [2000, 2000])], 10000), [0]);
});

test('one long lap does not move the limit, and a car without a lap is compared with the others', () => {
  assert.deepEqual(at([car(0, 0, [5000, 40000, 5000, 5000])], 12600), [0]);
  assert.deepEqual(at([car(0, 9000), car(1, 0, [])], 13000), [1], 'it never came past');
  assert.deepEqual(at([car(0, 0, []), car(1, 0, [])], 60000), [], 'nobody has a lap yet');
});

test('a set time, and off', () => {
  const cars = [car(0, 0)];
  assert.deepEqual(at(cars, 19000, M.options({ missCars: 'seconds', missSeconds: 20 })), []);
  assert.deepEqual(at(cars, 20000, M.options({ missCars: 'seconds', missSeconds: 20 })), [0]);
  assert.deepEqual(at(cars, 900000, M.options({ missCars: 'off' })), []);
});

test('no warning for a car that has a reason: finished, out, in the pits, sent there, or without time', () => {
  for (const o of [
    { done: true },
    { retired: true },
    { dq: true },
    { outOfFuel: true },
    { pit: true },
    { blockAt: 5 },
    { dev: { pit: true } },
    { dev: { pitStop: true } },
    { dev: { send: true } },
    { dev: { sentIn: 'stop' } }
  ])
    assert.deepEqual(at([car(0, 0, [5000], o)], 60000), [], JSON.stringify(o));
  assert.deepEqual(at([car(0, 0)], 60000, AUTO, { idle: () => true }), []);
});

test('the time starts again after a pit stop, a retirement taken back and a yellow flag; a pause changes nothing', () => {
  const is = (w: { list: Function }, cars: unknown[], t: number, more = {}) => w.list(cars, t, more).map((m: { i: number }) => m.i);
  const w = M.watch(AUTO),
    c = car(0, 0);
  c.pit = true;
  assert.deepEqual(is(w, [c], 30000), []);
  c.pit = false;
  assert.deepEqual(is(w, [c], 30100), [], 'just let go');
  assert.deepEqual(is(w, [c], 42400), []);
  assert.deepEqual(is(w, [c], 42600), [0]);
  // seen: quiet, also after a pause (the engine moves the last crossing on), until its next lap
  w.seen(0);
  assert.deepEqual(is(w, [c], 60000), []);
  c.last += 100000;
  assert.deepEqual(is(w, [c], 170000), []);
  c.laps.push(5000);
  c.last = 171000;
  assert.deepEqual(is(w, [c], 172000), []);
  assert.deepEqual(is(w, [c], 184000), [0]);
  // a pause after a pit stop keeps the time that does not count
  const p = M.watch(AUTO),
    d = car(0, 0, undefined, { retired: true });
  is(p, [d], 30000);
  d.retired = false;
  d.last += 100000;
  assert.deepEqual(is(p, [d], 131000), []);
  assert.deepEqual(is(p, [d], 142600), [0]);
  // yellow, then green: a car that crawled is not named at once, one that was named stays named
  const y = M.watch(AUTO),
    f = [car(0, 5000), car(1, -10000)];
  assert.deepEqual(is(y, f, 20000, { slow: true }), [1]);
  assert.deepEqual(is(y, f, 20100), [1]);
  assert.deepEqual(is(y, f, 32700), [0, 1]);
});

test('the card says what the device knows, names every car once, and is safe with any name', () => {
  const cars = [
    car(0, 0, [5000], { dev: { track: 'on', link: 'on' }, driverName: '<b>Al' }),
    car(11, 0, [5000], { dev: { track: 'off' } }),
    car(2, 0, [5000], { dev: { link: 'off' } }),
    car(3, 0)
  ];
  const html = M.card(cars, M.list(cars, 60000, AUTO), (c: { lane: number }) => `[${c.lane + 1}]`);
  assert.match(html, /4 cars are not counted/);
  assert.match(
    html,
    /\[1\].*&lt;b&gt;Al.*no lap for 60 s.*Check its magnet sensor.*\[12\].*off the track.*controller is off.*the line does not see it/s
  );
  assert.equal(html.match(/data-miss-ok/g).length, 4);
  assert.equal(
    M.card(cars, [], () => ''),
    ''
  );
});

test('the rows of the car light up in every kind of leaderboard, and only those', () => {
  const css = M.css([11]);
  assert.match(css, /tr\[data-lap-lane="11"\]>td\{/);
  assert.match(css, /^\[data-lap-lane="11"\]:not\(tr\)\{/);
  assert.equal(M.css([]), '');
});
