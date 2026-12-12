'use strict';
// SlotForge Digital: the Filter Strip of the car table (renderer/carfilter.ts, design preview "Filters for the car table (9–39 cars)", option
// A): the states and their live counts, the class chips of a multiclass race, the search by name or number, the sorts, a car that leaves the
// filter (3 s), the picked car that stays, and then the strip in the Race Director's table (renderer/lanecards.ts) on a small page
// (tests/minidom.js): the counts, a filter, rows that hold while the mouse is over them, Clear, the / key, Enter, and a new race at All.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm'),
  fs = require('node:fs'),
  path = require('node:path');
const CF = require('../renderer/carfilter.js');
const { Dom } = require('./minidom.js');

type Rec = Record<string, any>; // any: the stand-ins and what they record, read back by the tests
const fact = (lane: number, more: Rec = {}) => ({
  lane,
  num: lane + 1,
  addr: null,
  name: 'Driver ' + (lane + 1),
  team: '',
  cls: '',
  clsColor: '',
  pos: lane + 1,
  best: 8000 + lane * 10,
  last: 8100 + lane * 10,
  pit: false,
  lim: false,
  att: false,
  ret: false,
  ...more
});
// the preview's race: 24 cars in three classes, three in the pit lane, two limited, two retired (one disqualified), three that need attention
function field() {
  const names = [
    'Jeroen Bakker',
    'Sanne de Vries',
    'Pieter Jansen',
    'Lotte Visser',
    'Bram Mulder',
    'Eva de Boer',
    'Daan Smit',
    'Fleur Meijer',
    'Thijs Bos',
    'Noor Peters',
    'Ruben Hendriks',
    'Iris van Dijk',
    'Lars Dekker',
    'Femke Kok',
    'Sem Vermeulen',
    'Julia Brouwer',
    'Luuk de Graaf',
    'Anouk Willems',
    'Milan van Leeuwen',
    'Tess Koster',
    'Joris Prins',
    'Roos Huisman',
    'Stijn Kuipers',
    'Maud Postma'
  ];
  const order = [4, 11, 0, 15, 7, 2, 18, 9, 13, 1, 21, 5, 16, 8, 3, 22, 10, 19, 6, 14, 23, 12, 17, 20];
  const cls = (s: number) => (s % 3 === 0 ? ['LMP', '#4c9aff'] : s % 3 === 1 ? ['GT3', '#e5484d'] : ['Classic', '#c6a5f0']);
  const list = order.map((s, p) =>
    fact(s, { name: names[s], cls: cls(s)[0], clsColor: cls(s)[1], pos: p + 1, best: 7620 + ((s * 37) % 110) * 10 })
  );
  const C = (s: number) => list.find(x => x.lane === s)!;
  [9, 14, 21].forEach(s => (C(s).pit = true));
  [6, 14].forEach(s => (C(s).lim = true));
  [20, 12].forEach(s => (C(s).ret = true));
  [1, 16, 8, 12].forEach(s => (C(s).att = true));
  (C(2) as Rec).addr = 17;
  return list;
}

test('the states: their live counts (a count of 0 stays), Running / In the pit / Limited / Needs attention / Retired', () => {
  const f = field();
  assert.deepEqual(CF.counts(f), { all: 24, run: 19, pit: 3, lim: 2, att: 4, ret: 2 });
  assert.deepEqual(
    CF.STATES.map((s: string[]) => s[1]),
    ['All', 'Running', 'In the pit', 'Limited', 'Needs attention', 'Retired']
  );
  const st = CF.statesOf(fact(0, { pit: true, lim: true, ret: true }));
  assert.deepEqual(
    [st.run, st.pit, st.lim, st.ret],
    [false, false, false, true],
    'a retired car is only Retired (and maybe Needs attention)'
  );
  assert.equal(CF.counts([fact(0)]).pit, 0);
});

test('the class chips: only in a multiclass race, in the order of the race, each with its colour and count', () => {
  assert.deepEqual(
    CF.classes(field()).map((c: Rec) => [c.name, c.color, c.n]),
    [
      ['GT3', '#e5484d'],
      ['Classic', '#c6a5f0'],
      ['LMP', '#4c9aff']
    ].map(([n, c]) => [n, c, 8])
  );
  assert.deepEqual(CF.classes([fact(0, { cls: 'GT3' }), fact(1, { cls: 'GT3' })]), [], 'one class: no class row');
  assert.deepEqual(CF.classes([fact(0), fact(1)]), []);
});

test('the search: a number finds the car number or the controller (the exact one first), letters any part of the driver or team', () => {
  const f = field(),
    s = (q: string, sort = 'race') => CF.sorted(f, { ...CF.fresh(), q, sort }).filter((x: Rec) => CF.match(x, { ...CF.fresh(), q }));
  assert.deepEqual(
    s('14').map((x: Rec) => x.num),
    [14]
  );
  assert.deepEqual(
    s('17').map((x: Rec) => x.num),
    [3, 17],
    'controller 17 drives car 3: both found, the exact ones first'
  );
  assert.deepEqual(
    s('1')
      .map((x: Rec) => x.num)
      .slice(0, 1),
    [1],
    'car 1 first, then the cars whose number starts with 1'
  );
  assert.ok(s('1').every((x: Rec) => String(x.num).startsWith('1')));
  assert.deepEqual(
    s('bak').map((x: Rec) => x.name),
    ['Jeroen Bakker']
  );
  assert.equal(s('VAN').length, 2, 'any case: Iris van Dijk, Milan van Leeuwen');
  assert.ok(CF.found(fact(0, { team: 'Red Bull Racing' }), 'bull'), 'the team too');
  assert.equal(CF.marked('Jeroen Bakker', 'bak'), 'Jeroen <mark>Bak</mark>ker');
  assert.equal(CF.marked('A<b>', 'x'), 'A&lt;b&gt;', 'safe html');
  assert.equal(CF.only(f, { ...CF.fresh(), q: 'bak' }), 0, 'Enter with one match picks that car');
  assert.equal(CF.only(f, { ...CF.fresh(), q: 'van' }), null);
});

test('the sorts: race order, car number, driver A-Z, best lap, last lap, class then race order', () => {
  const f = field(),
    by = (sort: string) => CF.sorted(f, { ...CF.fresh(), sort }).map((x: Rec) => x.lane);
  assert.deepEqual(by('race').slice(0, 3), [4, 11, 0]);
  assert.deepEqual(by('num').slice(0, 3), [0, 1, 2]);
  assert.equal(CF.sorted(f, { ...CF.fresh(), sort: 'name' })[0].name, 'Anouk Willems');
  const best = CF.sorted(f, { ...CF.fresh(), sort: 'best' }).map((x: Rec) => x.best);
  assert.deepEqual(
    best,
    [...best].sort((a: number, b: number) => a - b)
  );
  const cls = CF.sorted(f, { ...CF.fresh(), sort: 'class' });
  assert.deepEqual([...new Set(cls.map((x: Rec) => x.cls))], ['GT3', 'Classic', 'LMP'], 'the classes in the order they come in the race');
  assert.ok(
    cls.filter((x: Rec) => x.cls === 'GT3').every((x: Rec, i: number, a: Rec[]) => !i || a[i - 1].pos < x.pos),
    'then race order'
  );
  assert.deepEqual(
    CF.sorted([fact(0, { best: null }), fact(1)], { ...CF.fresh(), sort: 'best' }).map((x: Rec) => x.lane),
    [1, 0],
    'no lap yet: last'
  );
  assert.deepEqual(
    CF.SORTS.map((s: string[]) => s[1]),
    ['Race order', 'Car number', 'Driver A–Z', 'Best lap', 'Last lap', 'Class, then race order']
  );
});

test('a car that leaves the filter stays 3 s (leaving), then goes; a filter change applies at once; the picked car stays', () => {
  const f = field(),
    flt = { ...CF.fresh(), state: 'pit' },
    mem = CF.memory();
  let r = CF.apply(f, flt, mem, 0, null);
  assert.deepEqual(
    r.rows.filter((x: Rec) => x.how === 'in').map((x: Rec) => x.lane),
    [9, 21, 14],
    'in race order'
  );
  assert.deepEqual([r.count, r.total, r.on], [3, 24, true]);
  assert.equal(CF.countText(r.count, r.total, r.on), 'Showing 3 of 24 cars');
  assert.equal(CF.countText(24, 24, false), '24 cars');
  // car 10 drives out of the pit lane
  f.find(x => x.lane === 9)!.pit = false;
  r = CF.apply(f, flt, mem, 1000, null);
  assert.equal(r.rows.find((x: Rec) => x.lane === 9).how, 'leaving');
  assert.equal(r.count, 2);
  r = CF.apply(f, flt, mem, 3900, null);
  assert.equal(r.rows.find((x: Rec) => x.lane === 9).how, 'leaving', 'still there 2.9 s later');
  r = CF.apply(f, flt, mem, 4000, null);
  assert.equal(r.rows.find((x: Rec) => x.lane === 9).how, 'out', 'gone after 3 s');
  // back into the pit lane before its time is up: in again
  f.find(x => x.lane === 14)!.pit = false;
  CF.apply(f, flt, mem, 5000, null);
  f.find(x => x.lane === 14)!.pit = true;
  assert.equal(CF.apply(f, flt, mem, 5500, null).rows.find((x: Rec) => x.lane === 14).how, 'in');
  // the person changes the filter: nothing leaves slowly
  f.find(x => x.lane === 21)!.pit = false;
  r = CF.apply(f, { ...CF.fresh(), state: 'ret' }, mem, 6000, null);
  assert.ok(!r.rows.some((x: Rec) => x.how === 'leaving'));
  // the picked car stays, at the top
  r = CF.apply(f, { ...CF.fresh(), state: 'ret' }, mem, 6100, 4);
  assert.deepEqual(r.rows[0], { lane: 4, how: 'pick' });
  assert.equal(
    CF.apply(f, CF.fresh(), CF.memory(), 0, 4).rows.find((x: Rec) => x.lane === 4).how,
    'in',
    'nothing filtered: no special place'
  );
  assert.equal(CF.apply(f, { ...CF.fresh(), classes: ['GT3'] }, CF.memory(), 0, null).count, 8);
  assert.equal(CF.active({ ...CF.fresh(), sort: 'best' }), false, 'a sort is not a filter');
  assert.deepEqual(CF.valid({ state: 'x', sort: 'y', classes: 'z', q: 5 }), CF.fresh(), 'a damaged filter is the fresh one');
});

// ---- the strip in the Race Director's table ----
const R = (f: string) => path.join(__dirname, '../renderer', f);
const RE = require(R('engine.js')),
  Dm = require(R('damage.js')),
  Fl = require(R('failures.js')),
  Bp = require(R('bop.js')),
  Wx = require(R('weather.js')),
  Pad = require(R('adjustpad.js'));
const SafetyCar = require(R('safetycar.js')),
  TyreWear = require(R('tyrewear.js'));
const SRC =
  ['carcontrol.js', 'carfilter.js', 'adjustui.js', 'penaltyui.js', 'lanecards.js'].map(f => fs.readFileSync(R(f), 'utf8')).join('\n') +
  '\n;({ LaneCards, CarFilter })';
function table(n = 12, memory?: Rec) {
  const eng = RE.createRace({
    type: 'race',
    laps: 20,
    endRule: 'all',
    entries: Array.from({ length: n }, (_, i) => ({
      lane: i,
      driverId: 'd' + i,
      driverName: i === 3 ? 'Jeroen Bakker' : 'Driver ' + (i + 1),
      address: i === 2 ? 17 : undefined
    })),
    penalty: { on: false }
  });
  eng.start(0);
  for (let k = 1; k <= 2; k++) for (let i = n - 1; i >= 0; i--) eng.cross(i, k * 8000 + (n - i) * 10);
  const dom = new Dom(),
    box = dom.root(),
    w: Rec = { eng, dom, box, t: 20000, setup: { carControl: 'on' }, session: 'race 1' };
  const ctx = vm.createContext({
    AdjustPad: Pad,
    Damage: Dm,
    Failures: Fl,
    Bop: Bp,
    Wx,
    SafetyCar,
    TyreWear,
    Cars: require(R('cars.js')),
    performance,
    console,
    document: dom.document,
    state: { settings: {} },
    api: {}
  });
  const { LaneCards } = vm.runInContext(SRC, ctx);
  w.cards = LaneCards.build(box, {
    eng: () => eng,
    lanes: Array.from({ length: n }, (_, i) => i),
    phase: () => 'running',
    now: () => w.t,
    settings: () => ({}),
    penalty: () => false,
    champ: () => false,
    setup: () => w.setup,
    sessionKey: () => w.session,
    refresh: () => w.cards.update(),
    raceKey: () => w.key || 'h1',
    memory
  });
  w.cards.update();
  w.strip = () => box.querySelector('.cf');
  w.card = (lane: number) => box.querySelector(`[data-lc-lane="${lane}"]`);
  w.btn = (k: string) => box.querySelector(`[data-cf-st="${k}"]`);
  w.count = () => box.querySelector('.cf-count').textContent;
  w.shown = () =>
    box
      .querySelectorAll('[data-lc-lane]')
      .filter((c: Rec) => !c.hidden)
      .sort((a: Rec, b: Rec) => Number(a.style.order) - Number(b.style.order))
      .map((c: Rec) => Number(c.dataset.lcLane));
  return w;
}

test('the strip in the table: live counts, a state filter, Clear; nothing changes while the mouse is over the rows', () => {
  const w = table(12);
  assert.ok(w.strip(), 'a table of 12 cars has the strip');
  assert.equal(w.box.querySelectorAll('[data-cf-st]').length, 6);
  assert.equal(w.btn('all').querySelector('.n').textContent, '12');
  assert.equal(w.btn('lim').hidden, false, 'car control on: Limited is there');
  assert.equal(w.count(), '12 cars');
  assert.deepEqual(w.shown().slice(0, 3), [11, 10, 9], 'race order (the last car crossed first: it leads)');
  // car 5 into the pit lane, car 8 retired
  w.eng.block(4, 19000, true);
  w.eng.cars[7].retired = true;
  w.cards.update();
  assert.equal(w.btn('pit').querySelector('.n').textContent, '1');
  assert.equal(w.btn('ret').querySelector('.n').textContent, '1');
  w.cards.click(w.btn('pit'));
  assert.deepEqual(w.shown(), [4]);
  assert.equal(w.count(), 'Showing 1 of 12 cars');
  assert.equal(w.btn('pit').getAttribute('aria-pressed'), 'true');
  assert.equal(w.box.querySelector('[data-cf-clear]').hidden, false);
  // the mouse is over the rows: car 5 drives out, its row stays as it is until the mouse leaves; then it stays 3 s, dimmed
  const rows = w.box.querySelector('.lc-cards');
  rows.matches = (s: string) => s === ':hover' || false;
  w.eng.unblock?.(4, 19500);
  w.eng.cars[4].blockAt = null;
  w.cards.update();
  assert.deepEqual(w.shown(), [4], 'held while the mouse is over the table');
  rows.matches = () => false;
  w.cards.update();
  assert.deepEqual(w.shown(), [4]);
  assert.ok(w.card(4).classList.contains('leaving'), 'left the filter: dimmed');
  w.t += 3100;
  w.cards.update();
  assert.deepEqual(w.shown(), [], 'gone after 3 s');
  assert.equal(w.box.querySelector('.lc-empty').hidden, false, 'No car matches. Show all cars');
  w.cards.click(w.box.querySelector('.lc-empty').querySelector('[data-cf-clear]'));
  assert.equal(w.shown().length, 12);
  assert.equal(w.count(), '12 cars');
  // car control off: no Limited
  w.setup = {};
  w.cards.update();
  assert.equal(w.btn('lim').hidden, true);
});

test('the strip: the search (with /, Enter and Escape), the sort, and a new race starts at All while the next heat keeps it', () => {
  const memory: Rec = {};
  const w = table(12, memory);
  const q = w.box.querySelector('[data-cf-q]');
  // the / key puts the cursor in the search
  w.dom.fire('keydown', { key: '/', target: { tagName: 'BODY' }, preventDefault() {} });
  assert.equal(w.dom.active, q);
  q.value = 'bak';
  q.oninput();
  assert.deepEqual(w.shown(), [3]);
  assert.match(w.card(3).querySelector('.lc-who').innerHTML, /Jeroen <mark>Bak<\/mark>ker/);
  q.onkeydown({ key: 'Enter', preventDefault() {}, stopPropagation() {} });
  assert.equal(memory.pick, 3, 'Enter with one match picks that car');
  q.value = '17';
  q.oninput();
  assert.deepEqual(w.shown(), [3, 2], 'controller 17 drives car 3 (the car Enter picked stays, at the top)');
  q.onkeydown({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(q.value, '');
  assert.equal(w.shown().length, 12);
  // the sort
  const sel = w.box.querySelector('[data-cf-sort]');
  sel.value = 'num';
  sel.onchange();
  assert.deepEqual(w.shown().slice(0, 3), [0, 1, 2]);
  w.cards.click(w.btn('ret'));
  // the next heat keeps the filter; a new race starts at All
  w.key = 'h2';
  w.cards.update();
  assert.equal(memory.filter.state, 'ret');
  w.session = 'race 2';
  w.cards.update();
  assert.equal(JSON.stringify(memory.filter), JSON.stringify(CF.fresh()));
  assert.equal(w.btn('all').getAttribute('aria-pressed'), 'true');
});

test('no strip with 8 cars or fewer (the cards), and the class row only in a multiclass race', () => {
  const w = table(8);
  assert.equal(w.strip(), null);
  const m = table(10);
  assert.equal(m.box.querySelector('.cf-clsrow').hidden, true);
  m.eng.cars.forEach((c: Rec, i: number) =>
    Object.assign(c, { className: i % 2 ? 'GT3' : 'LMP', classColor: i % 2 ? '#e5484d' : '#4c9aff' })
  );
  m.cards.update();
  assert.equal(m.box.querySelector('.cf-clsrow').hidden, false);
  assert.equal(m.box.querySelectorAll('.clchip').length, 2);
  const chip = m.box.querySelectorAll('.clchip')[0].querySelector('input');
  chip.checked = true;
  m.box.querySelector('.cf-classes').onchange({ target: chip });
  assert.equal(m.shown().length, 5);
});
