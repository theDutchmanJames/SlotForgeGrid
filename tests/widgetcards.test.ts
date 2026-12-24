// The widgets drawn as cells (widgetcards.ts): when a widget is a card, what its cells say, the user's own title, the buttons and the leaderboard.
const assert = require('node:assert/strict'),
  test = require('node:test');
const RE = require('../renderer/engine'),
  Dm = require('../renderer/damage'),
  Tm = require('../renderer/timing'),
  W = require('../renderer/widgets'),
  C = require('../renderer/widgetcards');

const entries = [
  { lane: 0, driverId: 'a', driverName: 'James <b>' },
  { lane: 1, driverId: 'b', driverName: 'Bo' },
  { lane: 2, driverId: 'c', driverName: 'Maximiliano Wolfeschlegel' }
];
const race = (extra: Record<string, unknown> = {}) => {
  const e = RE.createRace({ type: 'race', laps: 20, minLap: 100, entries, ...extra });
  e.start(0);
  for (let lap = 1; lap <= 5; lap++) entries.forEach((_, i) => e.cross(i, lap * (10000 + i * 300)));
  return e;
};
const heat = {
  idx: 1,
  count: 3,
  by: 'laps',
  list: [
    { name: 'Heat 1', drivers: [{ lane: 0, name: 'Anna' }, { lane: 1, name: 'Kim' }], rows: [{ pos: 1, name: 'Kim', laps: 41, points: 10 }, { pos: 2, name: 'Anna', laps: 40, points: 8 }] },
    { name: 'Heat 2', drivers: [{ lane: 0, name: 'Sven' }, { lane: 1, name: 'Bo' }], rows: [] },
    { name: 'Heat 3', drivers: [{ lane: 1, name: 'Marco' }, { lane: 0, name: 'Kim' }], rows: [] }
  ]
};
const state = (eng: SF.Race, more: Record<string, unknown> = {}) => {
  const rows = () => eng.standings();
  return {
    eng,
    now: 55000,
    phase: 'running',
    setup: { sessionType: 'race', laps: 20 },
    heat: null,
    layout: { widgets: [], laneColors: [{ bg: '#e5484d' }, { bg: '#3b82f6' }, { bg: '#f5b700' }] },
    flashOf: () => null,
    standings: rows,
    rowOf: (c: SF.Car) => rows().find((x: { car: SF.Car }) => x.car === c),
    carByLane: (l: number) => eng.cars.find((c: SF.Car) => c.lane === l) || null,
    laneColorsOf: () => ({ bg: '#e5484d', color: '#ffffff' }),
    trackRecord: () => ({ time: 3861, name: 'Anna' }),
    sessionRecord: () => null,
    ...more
  };
};
const draw = (S: unknown, type: string, opt: Record<string, unknown> = {}, more: Record<string, unknown> = {}) =>
  Tm.content({ ...W.newWidget(type, 0, 0, 0), opt, ...more }, S);

test('only a placed widget is a card: a cell of a row design and a part of a widget keep the plain text', () => {
  const S = state(race({ damage: Dm.clean({ ...Dm.defaults() }, 0) }));
  assert.match(draw(S, 'damage').html, /^<div class="aio-box[^>]*data-cut=/);
  assert.equal(draw(S, 'damage', {}, { rowCell: true }).html, 'No damage');
  assert.equal(Tm.content({ type: 'damage', lane: 0, opt: {} }, S).html, 'No damage');
});

test('a state fills its own cell, in the colour the user chose, and not the whole widget', () => {
  const e = race({ damage: Dm.clean({ ...Dm.defaults() }, 0) }),
    S = state(e);
  e.addDamage(0, 3, 51000);
  const d = draw(S, 'damage', { amberColor: '#00aa00' });
  assert.equal(d.bg, undefined);
  assert.match(d.html, /--st:#00aa00/);
  assert.match(d.html, />Light<.*>Points<\/small><b>3</);
  assert.doesNotMatch(draw(S, 'damage', { show: 'points' }).html, /Light/);
  assert.match(draw(S, 'repairtimer').html, /Pit for repair/);
  assert.equal(draw(S, 'repairtimer', { show: 'clock' }, { lane: 1 }).html, '', 'nothing to repair: the clock shows nothing, as before');
});

test("the user's own title is the label of the first cell; without one the labels say what there is", () => {
  const S = state(race());
  const own = draw(S, 'trackrecord', {}, { title: 'Club <record>' }).html;
  assert.match(own, /<small>Club &lt;record&gt;<\/small><b>3\.861</);
  assert.match(draw(S, 'trackrecord').html, /<small>Track record<\/small>/);
  const off = draw(S, 'trackrecord', {}, { title: 'Hidden', showTitle: false }).html;
  assert.doesNotMatch(off, /Hidden|Track record/, 'title off: no label that only names the widget');
  assert.match(off, /<small>Set by<\/small>/);
  const late = C.titled('Box', false, () => C.repair({ points: 4, level: 1, lapsLeft: -2, standLeft: null, action: 'repair', seconds: 10 }, {}, { contrast: () => '#000' }));
  assert.match(late, /<small>Box · Pit for repair · 2 laps late<\/small>/, 'a label that says something stays');
  assert.match(draw(S, 'racelaps').html, /Race laps/, 'a title does not stay for the next widget');
});

test('race info, the endurance clock and the race control banner', () => {
  const e = race();
  assert.match(draw(state(e, { heat }), 'info').html, />Heat<\/small><b>2<i>\/ 3<\/i>.*>Laps to go<\/small><b>15</);
  assert.match(draw(state(e, { heat: { ...heat, breakLeft: 95 }, phase: 'between' }), 'info').html, />Next heat in<\/small><b>1:35</);
  assert.match(draw(state(e), 'enduroclock').html, />Lap<\/small><b>6<i>\/ 20<.*aio-dn/);
  assert.doesNotMatch(draw(state(e), 'enduroclock', { daynight: false }).html, /aio-dn/);
  assert.match(draw(state(e), 'rcbanner').html, /GREEN FLAG.*Lap 6 \/ 20/);
  assert.equal(draw(state(e), 'rcbanner', { quiet: true }).html, '');
  assert.match(C.banner('chequer', 'CHEQUERED FLAG', 'Bo wins'), /aio-chq/);
});

test('the heats: drivers on their lane colour, the winner marked in the heat, the next heat with its countdown', () => {
  const S = state(race(), { heat }),
    list = draw(S, 'heatlist').html;
  assert.match(list, /aio-won[^>]*"[^>]*><small>Winner · 41<\/small><i class="aio-ln"[^>]*>2<\/i><b>Kim</);
  assert.match(list, />Racing now</);
  assert.doesNotMatch(draw(S, 'heatlist', { detail: 'none' }).html, /Winner/);
  assert.match(draw(S, 'heatlist', { detail: 'all' }).html, />P1<\/i><b>Kim</);
  const next = draw(state(race(), { heat: { ...heat, breakLeft: 30 }, phase: 'between' }), 'nextheat').html;
  assert.match(next, /Heat 2<i>of 3<\/i>.*>Starts in<\/small><b>0:30</);
  assert.ok(next.indexOf('>Sven<') < next.indexOf('>Bo<'), 'by lane');
  assert.match(draw(state(race(), { heat: { ...heat, idx: 2 } }), 'nextheat').html, /Last heat/);
});

test('the leaderboard: a row per car with its lane for the lap flash, the fastest lap marked, names escaped, the headings a switch', () => {
  const S = state(race()),
    h = draw(S, 'leaderboard').html;
  assert.equal((h.match(/class="aio-lbr/g) || []).length, 3);
  assert.match(h, /data-lap-lane="0"/);
  assert.equal((h.match(/aio-lb-fast/g) || []).length, 1);
  assert.match(h, /James &lt;b&gt;/);
  assert.match(h, />Leader</);
  assert.match(h, /aio-lbh/);
  assert.doesNotMatch(draw(S, 'leaderboard', { colHead: false }).html, /aio-lbh/);
  assert.doesNotMatch(draw(S, 'leaderboard', { colBest: false }).html, /lb-best/);
  assert.doesNotMatch(h, /lb-flag/, 'no room for flags nobody has');
  assert.match(Tm.content({ type: 'leaderboard', opt: {} }, S).html, /^<table class="lb">/, 'a board of the Live Race grid keeps its table');
});

test('(Grid) the leaderboard: the car numbers, the device columns, a retired car and the ghost and pace car keep their place', () => {
  const S = state(race());
  const h = draw(S, 'leaderboard').html;
  assert.equal((h.match(/class="aio-lb-car lb-car"><span class="car-roundel" data-car="\d"/g) || []).length, 3, 'a roundel in every row');
  assert.doesNotMatch(draw(S, 'leaderboard', { colCar: false }).html, /car-roundel/);
  // 39 cars: every one its own number
  const many = race({ entries: Array.from({ length: 39 }, (_, i) => ({ lane: i, driverId: 'd' + i, driverName: 'Car ' + (i + 1) })) });
  const all = draw(state(many), 'leaderboard').html;
  assert.equal(new Set([...all.matchAll(/data-car="(\d+)"/g)].map(m => m[1])).size, 39);
  // the marks of the device columns come with their headings
  const dev = race();
  dev.cars.forEach((c: SF.Car, i: number) => (c.dev = { kind: 'carrera', fuel: 12 - i, address: i + 1 } as unknown as SF.Car['dev']));
  dev.retire(2, 54000);
  const d = draw(state(dev), 'leaderboard', { devId: true, devFuel: true, devPit: true, devSpecial: true }).html,
    cols = (d.match(/class="aio-lb-dv /g) || []).length;
  assert.ok(cols > 0, 'device cells');
  assert.equal(cols % (d.match(/class="aio-lbr/g) || []).length, 0, 'in every row');
  assert.match(d, /aio-lb-special"[^>]*>[\s\S]*car-roundel pace[\s\S]*<b>Pace car<\/b>/, 'the pace car under the field');
  assert.ok(d.indexOf('Pace car') > d.indexOf('James'));
  assert.match(d, /aio-lb-out/, 'a car that is out');
  // sorted or not, a board drawn as cells makes no table
  assert.equal(Tm.content({ ...W.newWidget('leaderboard', undefined, 0, 0), rowCell: true }, S).html.startsWith('<table'), true);
});

test('(Grid) a Safety Car the device holds says who holds the field; a car held for its repair says Held', () => {
  const pace = C.safetyTarget({ value: 'PACE CAR', note: 'Held by the Control Unit · no overtaking' }, true);
  assert.match(pace, /Safety Car<\/small><b>PACE CAR/);
  assert.match(pace, /Held by · no overtaking<\/small><b><span>Control <\/span><span>Unit/);
  assert.doesNotMatch(pace, /Minimum lap/);
  assert.match(C.safetyTarget({ value: '12.000 s', note: 'Last lap −0.250 s · too fast' }, true), /Minimum lap<\/small><b>12\.000/);
  const h = { contrast: () => '#000' },
    d = { out: null, standLeft: null, points: 0, level: -1 };
  assert.match(C.repair(d, {}, h, { left: 5000 }), /Held in the pit lane<\/small><b>[\d:.]*5/);
  assert.match(C.repair(d, {}, h, { left: null }), />Held</);
  assert.equal(C.repair(d, { show: 'clock' }, h, { left: null }), '');
});

test('(Grid) the widgets of the timing hardware and the ghost are fitted to their widget, each car in its own colour', () => {
  const seen: unknown[] = [],
    g = globalThis as unknown as Record<string, unknown>,
    before = g.Frame;
  try {
    g.Frame = { fitBlock: (v: unknown) => seen.push(v) };
    const V = require('../renderer/widgetview');
    const types = ['ghostcar', 'ghostfield', 'ghostdelta', 'speedlimits', 'speedlimit', 'throttles', 'throttle', 'kersall', 'kers', 'oxrules', 'oxpush', 'oxcar', 'cufuel', 'cubox', 'cujump', 'cuhold'];
    for (const type of types) V.adapters[V.kind({ type })]({ val: type, w: { type } });
    assert.deepEqual(seen, types);
  } finally {
    g.Frame = before;
  }
  const held = require('../renderer/carreraview').holdHtml({
    cars: [0, 1].map(lane => ({ lane, driverName: 'D' + lane, dev: { kind: 'carrera', held: 'penalty' } }))
  });
  assert.equal(new Set([...held.matchAll(/--car:(#[0-9a-f]+)/g)].map(m => m[1])).size, 2);
});

test('the buttons: an icon and the word, resume is green, an active flag fills the button; they stay buttons', () => {
  const S = state(race());
  const pause = draw(S, 'pause');
  assert.equal(pause.button, true);
  assert.equal(pause.disabled, false);
  assert.match(pause.html, /<svg.*>Pause</);
  assert.match(draw({ ...S, phase: 'paused' }, 'pause').html, />Resume</);
  assert.equal(draw(S, 'start').disabled, true);
  const e = race();
  assert.equal((draw(state(e), 'yellow').html.match(/aio-act/g) || []).length, 1);
  e.setFlag('yellow', 52000);
  assert.equal((draw(state(e), 'yellow').html.match(/aio-act/g) || []).length, 2);
});

test('the lap times list has up to six columns', () => {
  const e = race(),
    h = Tm.content({ type: 'lastlap', lane: 0, opt: { columns: 6, lapsPerColumn: 1 } }, state(e)).html;
  assert.equal(W.def('lastlap').options.find((o: SF.WidgetOptionSpec) => o.key === 'columns').max, 6);
  assert.equal((h.match(/10\.000/g) || []).length, 5, 'all five laps, each in a column of its own');
});

test('the Class widget is the class in its colour, without an icon', () => {
  const h = C.raceClass('classname', { className: 'GT', classColor: '#d8a21a', classIcon: 'car' }, { contrast: () => '#000' });
  assert.match(h, /--st:#d8a21a.*<small>Class<\/small><b>GT</);
  assert.equal((h.match(/class="aio-cell/g) || []).length, 1);
  assert.doesNotMatch(h, /<svg/);
});
