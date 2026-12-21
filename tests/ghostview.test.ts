'use strict';
// SlotForge Grid, phase 7: the ghost car and pace car widgets (renderer/ghostview.ts, design preview "Ghost car and pace car widgets", option
// A of each): the ghost's pace, its gap to the leader, the pace car's laps, the hint for the Carrera ghost car 7, the speed it is driven at, the
// laps each car beat it on (virtualrival.ts puts them on the car, liveshare.ts sends them), and the three widgets in the widget list.
const test = require('node:test');
const assert = require('node:assert/strict');
const GV = require('../renderer/ghostview.js');
const V = require('../renderer/virtualrival.js');
const E = require('../renderer/engine.js');
const Wd = require('../renderer/widgets.js');
const Tm = require('../renderer/timing.js');
const LS = require('../renderer/liveshare.js');
const WP = require('../renderer/widgetpreview.js');

type Rec = Record<string, any>; // any: the races and what the widgets draw, read back by the tests
const strip = (h: string) =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const ev = (type: string, raceMs: number, more: Rec = {}) => ({ type, car: -1, t: raceMs, raceMs, lane: -1, driverName: '', ...more });

test('the gap of the ghost to the leader: laps apart, else the time between their crossings of the same lap', () => {
  assert.deepEqual(GV.gap(12, 100000, 13, 99000), { laps: 1, ms: null, text: '+1 lap' }, 'a lap down');
  assert.equal(GV.gap(10, 1, 13, 1).text, '+3 laps');
  assert.equal(GV.gap(14, 1, 13, 1).text, '−1 lap', 'the ghost ahead');
  assert.deepEqual(GV.gap(13, 101512, 13, 101000), { laps: 0, ms: 512, text: '+0.512' });
  assert.equal(GV.gap(13, 100700, 13, 101000).text, '−0.300');
  assert.equal(GV.gap(0, null, 0, null).text, '–', 'no laps yet');
  // from a race: the ghost's laps in the log (ghost-lap, at its race time), the leader's from its car
  const eng: Rec = {
    events: [ev('ghost-lap', 8500, { lapMs: 8500 }), ev('ghost-lap', 17100, { lapMs: 8600 })],
    cfg: { virtualRivals: [V.ghostEntry({ format: 'pacer', lapMs: 8400, drive: 'oxigen', id: 12 })] },
    cars: [
      { lane: 0, laps: [8000, 8000], total: 16000 },
      { lane: 1, laps: [8200, 8300, 8100], total: 24600 }
    ]
  };
  assert.equal(GV.gapToLeader(eng).text, '+1 lap', 'car 2 leads with 3 laps');
  eng.cars[1].laps = [8200, 8300];
  eng.cars[1].total = 16500;
  assert.equal(
    GV.gapToLeader(eng).text,
    '+1.100',
    'the same laps: the leader is the first over the line (car 1, 16.000), the ghost 17.100'
  );
});

test('the pace car: its laps from its crossings, out for how long, the leader lap it came out on; the oXigen pace speed', () => {
  const list = [
    ev('cu-pace', 0, { cuMs: 5000 }),
    ev('cu-pace', 0, { cuMs: 16204 }),
    ev('cu-pace', 0, { cuMs: 27400 }),
    ev('cu-pace', 0, { cuMs: 300 })
  ];
  assert.deepEqual(GV.paceLaps(list), [11204, 11196], 'the difference of two crossings; a reset clock is no lap');
  const eng: Rec = {
    events: [ev('cu-pace-car', 30000, { out: true, flag: 'yellow' }), ...list.slice(0, 3)],
    cars: [{ lane: 0, laps: [9000, 9000, 9000, 9000], total: 36000 }],
    elapsed: (t: number) => t
  };
  const p = GV.paceNow(eng, 72000);
  assert.deepEqual([p.out, p.outFor, p.laps, p.last, p.leaderLap, p.flag], [true, 42000, 2, 11196, 4, 'yellow']);
  assert.equal(GV.clock(p.outFor), '0:42');
  eng.events.push(ev('cu-pace-car', 80000, { out: false }));
  assert.deepEqual([GV.paceNow(eng, 90000).out, GV.paceNow(eng, 90000).laps], [false, 0]);
  assert.equal(GV.oxPace({ events: [] }, 0), null, 'no pace speed seen');
  const ox = GV.oxPace({ events: [ev('oxigen-pace', 10000, { on: true, speed: 128 })], elapsed: (t: number) => t }, 28000);
  assert.deepEqual(ox, { on: true, speed: 128, since: 18000 });
});

test('the ghost: its pace now (a smart ghost follows the field), the hint for the Carrera ghost car 7, the speed it is driven at', () => {
  const cu: Rec = { events: [], cfg: { virtualRivals: [V.ghostEntry({ format: 'pacer', lapMs: 8400, drive: 'cu', level: 6 })] }, cars: [] };
  assert.equal(GV.target(cu), 8400);
  assert.equal(GV.hint(cu), '', 'no lap yet');
  // (ghost speed level) the hint names the level to program once it has 3 clean laps (the first after the start does not count)
  cu.events.push(ev('ghost-out', 0), ev('ghost-lap', 8712, { lapMs: 8712, targetMs: 8400, level: 6 }));
  for (let k = 1; k <= 2; k++) cu.events.push(ev('ghost-lap', 8712 * (k + 1), { lapMs: 8712, targetMs: 8400, level: 6 }));
  assert.equal(GV.hint(cu), '', 'two clean laps: still timing it');
  cu.events.push(ev('ghost-lap', 8712 * 4, { lapMs: 8712, targetMs: 8400, level: 6 }));
  assert.equal(
    GV.hint(cu),
    'Ghost car: level 6 laps in 8.71 s, the target is 8.40 s. Program level 7 before the next session: about 8.41 s.'
  );
  assert.equal(GV.levelAdvice(cu).advice.tier, 'rough');
  assert.equal(GV.speed(cu), null, 'the Control Unit knows its speed, SlotForge does not');
  const smart: Rec = {
    events: [ev('ghost-lap', 8000, { lapMs: 8000, targetMs: 8000 })],
    cfg: { virtualRivals: [V.ghostEntry({ format: 'smart', lapMs: 8000, pct: 102, drive: 'oxigen', id: 12, safe: 64 })] },
    cars: [{ lane: 0, laps: [7800], best: 7800, total: 7800 }]
  };
  assert.equal(GV.target(smart), V.smartPace(8000, 7800, 102), "the drivers' best × 102 %, at most 5 % a lap");
  assert.deepEqual(GV.speed(smart), { value: 0, max: 127, safe: 64, kind: 'oxigen' });
  smart.events.push(ev('ghost-speed', 8100, { id: 12, speed: 54 }));
  assert.equal(GV.speed(smart).value, 54, 'what the dongle was sent last');
  const thr: Rec = {
    events: [ev('cu-ghost-throttle', 100, { throttle: 9 })],
    cfg: { virtualRivals: [V.ghostEntry({ format: 'beat', drive: 'throttle', id: 6, safe: 12 })] }
  };
  assert.deepEqual(GV.speed(thr), { value: 9, max: 15, safe: 12, kind: 'throttle' });
});

test('the laps a car beat the ghost on: on the car (car.ghostBeat), with the last ones, and shared with the other screens', () => {
  const r = E.createRace({
    type: 'practice',
    entries: [{ lane: 0, driverId: 'd', driverName: 'Alex' }],
    virtualRivals: [V.ghostEntry({ format: 'beat', lapMs: 8000 })]
  });
  r.start(0);
  [0, 7900, 16100, 23900, 31800].forEach(t => r.cross(0, t)); // 7.9 (beaten), 8.2, 7.8 (beaten), 7.9 (beaten)
  assert.deepEqual(r.cars[0].ghostBeat, { laps: 3, driven: 4, recent: '1011' });
  const st = LS.packDynamic({ eng: r, raceId: 'r', now: 32000, phase: 'running', flash: new Map(), bestBy: new Map(), bestAll: Infinity });
  assert.deepEqual(st.cars[0].ghostBeat, { laps: 3, driven: 4, recent: '1011' });
  const d = GV.deltaOf(r, r.cars[0]);
  assert.deepEqual([d.last, d.delta, d.target], [7900, -100, 8000], 'the last lap against the ghost now');
  const rows = GV.tower(r);
  assert.deepEqual([rows.length, rows[0].best, rows[0].delta], [1, 7800, -200], 'the ghost is not in the field');
  assert.deepEqual(GV.laneVars(r, r.cars[0]), { ghostdelta: '−0.100', ghostbeaten: '3/4' });
  const rv = GV.raceVars(r, 32000);
  assert.equal(rv.ghosttarget, '8.000');
  assert.equal(rv.ghostlaps, '3', 'a virtual ghost: its laps on the race clock');
  assert.equal(rv.ghoststate, 'On track');
});

test('the three widgets: a group of their own, each drawn as the preview (option A)', () => {
  const kinds = Wd.REGISTRY.filter((d: Rec) => d.group === 'Ghost and Pace Car');
  assert.deepEqual(
    kinds.map((d: Rec) => [d.type, d.label, !!d.perLane, d.layout]),
    [
      ['ghostcar', 'Ghost Car', false, 'ghost'],
      ['ghostfield', 'Ghost vs the Field', false, 'ghost'],
      ['ghostdelta', 'You vs the Ghost', true, 'ghost']
    ]
  );
  assert.deepEqual(
    Wd.def('ghostcar').options.map((o: Rec) => o.key),
    ['car', 'third']
  );
  assert.equal(Wd.titleOf({ type: 'ghostcar', title: '', opt: { car: 'pace' } }), 'Pace car');
  assert.equal(Wd.titleOf({ type: 'ghostcar', title: '' }), 'Ghost car');
  // the samples of the Layout Editor: a Beat the Ghost race with the Carrera ghost car 7, a little slow
  const card = WP.content({ type: 'ghostcar', opt: {} }).html;
  assert.equal(
    strip(card),
    'Ghost car Beat the Ghost · ghost car 7 · level 6 On track Target 10.150 Last (median) 10.490 +0.340 Laps 7 Level 6 → about 3.3 % slow Program 7'
  );
  assert.match(card, /car-roundel ghost" data-car="7"/);
  assert.match(card, /gw-d down">\+0.340/);
  assert.equal(strip(WP.content({ type: 'ghostcar', opt: { third: 'gap' } }).html).includes('Gap'), true);
  const pace = WP.content({ type: 'ghostcar', opt: { car: 'pace' } }).html;
  assert.equal(
    strip(pace),
    "Pace car Carrera pace car (8) · yellow flag Out Out for 0:42 Last lap 11.200 Laps out 3 Out since the leader's lap 5"
  );
  const tower = WP.content({ type: 'ghostfield', opt: { rows: 3 } }).html;
  assert.equal((tower.match(/class="gt-row/g) || []).length, 5, 'the head, the ghost, 3 cars');
  assert.match(
    strip(tower),
    /^Beat the Ghost · lap 5 Best vs ghost Beaten – Ghost car laps in 10.490 1 James 10.000 −0.490 5 \/5 2 Bjornie/,
    'the ghost car 7: the laps it really drives, not the target'
  );
  assert.match(tower, /gt-row beat"><span class="p">1<\/span>.*gw-d best/);
  const delta = WP.content({ type: 'ghostdelta', lane: 7, opt: {} }).html;
  assert.equal(strip(delta), '+0.021 Last 10.511 Beaten 0/5');
  assert.equal(
    require('../renderer/widgets.js').titleOf({ type: 'ghostdelta', lane: 3 }),
    'Car 4 vs ghost',
    "the widget's title names the car"
  );
  assert.equal(require('../renderer/widgets.js').newWidget('ghostdelta', 3, 0, 0).showTitle, true);
  assert.equal((delta.match(/<i>/g) || []).length, 5, 'a bar per lap, none beaten');
  // no ghost in the race
  const plain = { eng: { cars: [], events: [] }, now: 0, setup: {}, standings: () => [], rowOf: () => undefined, carByLane: () => null };
  assert.match(Tm.content({ type: 'ghostcar', opt: {} }, plain).html, /No ghost car in this race/);
  assert.match(Tm.content({ type: 'ghostfield', opt: {} }, plain).html, /No ghost car in this race/);
  assert.match(Tm.content({ type: 'ghostcar', opt: { car: 'pace' } }, plain).html, /No pace car in this race/);
});

test('the pace speed on oXigen: the same widget, set to the pace car', () => {
  const eng: Rec = {
    events: [ev('oxigen-pace', 10000, { on: true, speed: 128 })],
    cars: [{ lane: 0, laps: [], dev: { kind: 'oxigen', link: 'on', ago: 0, low: false } }],
    elapsed: (t: number) => t
  };
  assert.equal(
    strip(GV.ghostCardHtml(eng, 28000, { car: 'pace' })),
    'Pace speed oXigen · yellow flag · every car Active Cap 50 % Dongle 128 / 255 Since 0:18 oXigen has no pace car: under yellow the dongle holds every car at the pace speed.'
  );
  eng.events.push(ev('oxigen-pace', 30000, { on: false, speed: 128 }));
  assert.match(GV.ghostCardHtml(eng, 31000, { car: 'pace' }), /gw-pill in">Off/);
});
