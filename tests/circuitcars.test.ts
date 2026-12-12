'use strict';
// SlotForge Digital, Circuit Artwork with more cars than lanes (docs/previews/circuit-artwork-cars.html, option A): a design saves the route
// every car is drawn on (carRoute: the centre line, the default for a new design, or a lane); the centre line is the mean of the lane routes;
// the Live Track widget draws every car as a dot in its roundel colour with its number on that route, bunched dots pushed sideways, a car in
// the pit lane faint; a car slot beyond the mapped lanes no longer makes the chart fall back.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const D = require('../renderer/trackdesign.js'),
  X = require('../renderer/chartextras.js');

const read = (n: string) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/trackbuilder', n), 'utf8'));
const doc = D.normalize(read('01-two-lane.slotforge.json')),
  ids: string[] = doc.track.lanes.map((l: { id: string }) => l.id);

test('the centre line: the lanes averaged at the same fraction of the circuit', () => {
  const inner = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0]
    ],
    outer = [
      [-2, -2],
      [12, -2],
      [12, 12],
      [-2, 12],
      [-2, -2]
    ];
  const c = D.centreLine([inner, outer], 4);
  assert.deepEqual(c, [
    [-1, -1],
    [11, -1],
    [11, 11],
    [-1, 11],
    [-1, -1]
  ]);
  assert.deepEqual(D.centreLine([inner, outer], 8)[1], [5, -1], 'resampled between the points');
  assert.deepEqual(D.centreLine([], 4), []);
});

test('a design saves the route the cars are drawn on; the centre line lies between the lanes and takes their mean time', () => {
  const centre = D.configure(doc, ids, true, 'centre'),
    lane2 = D.configure(doc, ids, true, ids[1]),
    old = D.configure(doc, ids, true);
  assert.equal(centre.carRoute, 'centre');
  assert.equal(lane2.carRoute, ids[1]);
  assert.equal(old.carRoute, undefined, 'none chosen: nothing saved (a design from before)');
  assert.equal(D.configure(doc, ids, true, 'nonsense').carRoute, undefined, 'an unknown route is not saved');
  assert.deepEqual(D.validateSaved(JSON.parse(JSON.stringify(centre))), centre, 'save and reopen');
  const rt = D.runtime(centre, 2),
    a = rt.plans.find((p: { route: { id: string } }) => p.route.id === ids[0]),
    b = rt.plans.find((p: { route: { id: string } }) => p.route.id === ids[1]);
  assert.equal(rt.car.id, 'centre');
  assert(Math.abs(rt.car.total - (a.total + b.total) / 2) < 1e-6, 'the centre line takes the mean lap of the lanes');
  for (const f of [0, 0.13, 0.4, 0.77]) {
    const q = D.pose(rt, 5, f),
      la = a.pts[Math.round(f * (a.pts.length - 1))],
      lb = b.pts[Math.round(f * (b.pts.length - 1))];
    const mid = [(la[0] + lb[0]) / 2, (la[1] + lb[1]) / 2],
      half = Math.hypot(la[0] - lb[0], la[1] - lb[1]) / 2;
    assert([q.x, q.y, q.heading].every(Number.isFinite));
    assert(Math.hypot(q.x - mid[0], q.y - mid[1]) <= half + 25, 'between the lanes at ' + f);
  }
  assert.equal(D.runtime(lane2, 2).car.id, ids[1]);
  assert.equal(D.runtime(old, 2).car.id, ids[0], 'a design from before: its first lane, as it was drawn');
  assert.deepEqual(D.pose(rt, 0, 0.3), D.pose(rt, 7, 0.3), 'every car slot on the same route');
  assert.notDeepEqual(D.lanePose(rt, 0, 0.3), D.lanePose(rt, 1, 0.3), 'the lanes keep their own routes (the lane numbers of the window)');
});

test('bunched dots are pushed sideways in the order of their progress; dots apart stay on the route', () => {
  const dots = [
    { x: 100, y: 50, angle: 0, p: 0.31 },
    { x: 104, y: 50, angle: 0, p: 0.32 },
    { x: 300, y: 50, angle: 0, p: 0.5 },
    { x: 98, y: 50, angle: 0, p: 0.3 }
  ];
  const out = D.spreadDots(dots, 10);
  assert.deepEqual(out[3], { x: 98, y: 50 }, 'the first of the bunch stays');
  assert.deepEqual(out[0], { x: 100, y: 50 - 19 }, 'the second goes to one side (the normal of the route)');
  assert.deepEqual(out[1], { x: 104, y: 50 + 19 }, 'the third to the other side');
  assert.deepEqual(out[2], { x: 300, y: 50 }, 'a dot apart stays');
  const turned = D.spreadDots(
    [
      { x: 0, y: 0, angle: 90, p: 0 },
      { x: 0, y: 1, angle: 90, p: 0.01 }
    ],
    10
  );
  assert(Math.abs(turned[1].x - 19) < 1e-9 && Math.abs(turned[1].y - 1) < 1e-9, 'sideways to the heading');
});

test('the Live Track widget: 6 cars on a 2-lane design, every car a dot with its number, a car in the pit lane faint', () => {
  const saved = D.configure(doc, ids, true, 'centre'),
    cars = Array.from({ length: 6 }, (_, lane) => ({
      lane,
      driverName: 'Driver ' + (lane + 1),
      laps: [10000],
      bad: [],
      started: true,
      total: 10000,
      last: 0
    })),
    S: Record<string, any> = {
      track: { lanes: 2, trackDesign: saved },
      eng: { cars, rivals: [], status: 'running', lapElapsed: () => 2500 },
      now: 2500,
      preview: true
    }; // any: the chart's state, as the widget gives it
  const series = cars.map(c => ({
    lane: c.lane,
    name: c.driverName,
    color: ['#e5484d', '#3b82f6', '#f5c211', '#3ecf8e', '#a46bff', '#ff7a3d'][c.lane],
    points: []
  }));
  const m = X.model({ style: 'track', trackDrawing: 'design', legend: true, name: 'Live Track' }, series, cars, S);
  assert(m.design && !m.designNote, 'no "no mapped design route" with 6 cars on 2 lanes');
  const html = X.html({ ...m, d: { style: 'track', trackDrawing: 'design', legend: true, name: 'Live Track' }, series }, 640, 420);
  assert.equal([...html.matchAll(/data-track-marker="\d+" transform="translate\([-\d.]+ [-\d.]+\)">/g)].length, 6, 'six dots, not turned');
  for (let n = 1; n <= 6; n++) assert.match(html, new RegExp(`<text class="track-carnum"[^>]*>${n}</text>`));
  assert.match(html, /<circle r="12" fill="#a46bff" stroke="var\(--bg\)" stroke-width="2"\/>/, 'the roundel colour');
  assert.match(html, /data-track-ref="centre"/, 'the centre line is drawn as the reference');
  assert.match(html, /cars on the centre line/);
  assert(!/NaN|Infinity/.test(html));
  // 20 cars: the legend keeps the first drivers, the rest are named on hover; from car 21 a ring
  const many = Array.from({ length: 22 }, (_, lane) => ({ lane, name: 'D' + lane, color: '#3b82f6', points: [] }));
  const m22 = X.model(
    { style: 'track', trackDrawing: 'design' },
    many,
    many.map(s => ({ ...cars[0], lane: s.lane })),
    S
  );
  const h22 = X.html({ ...m22, d: { style: 'track', trackDrawing: 'design', legend: true, name: 'Live Track' }, series: many }, 640, 420);
  assert.match(h22, /\+ 16 more drivers \(hover a dot for the name\)/);
  assert.match(h22, /<circle r="6.5" fill="none" stroke="#fff"/, 'car 21 and up: the ring');
  // a car in the pit lane is faint at the line (the update of the frame)
  const pit = { ...cars[3], blockAt: 2000 };
  assert.equal(X.progress(m.track[3], pit, S, m.d).state, 'In pits');
});
