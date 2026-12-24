'use strict';
// A fixed controller for every driver (renderer/fixedids.ts, docs/previews/fixed-controller-id.html): whose number is it, the lock on Home's
// cards, two drivers with one number, and heats on everyone's own controller.
const { test, beforeEach } = require('node:test'),
  assert = require('node:assert/strict');
const F = require('../renderer/fixedids.js');
type Rec = Record<string, any>; // any: records of a test, read by field

const D = [
  { id: 'anna', name: 'Anna', oxigenId: '7' },
  { id: 'ben', name: 'Ben', oxigenId: '7' },
  { id: 'cleo', name: 'Cleo', oxigenId: '2', carreraId: '4' },
  { id: 'dan', name: 'Dan' },
  { id: 'eva', name: 'Eva', oxigenId: '14', retired: 'retired' }
];
const by = (id: string) => D.find(d => d.id === id)!;
beforeEach(() => F.reset());

test('the number of a driver: per system, only one the system has; a retired or a virtual driver owns none', () => {
  assert.deepEqual(
    [F.of(by('cleo'), 'oxigen'), F.of(by('cleo'), 'carrera'), F.of(by('cleo'), 'arcpro'), F.of(by('dan'), 'oxigen')],
    [2, 4, 0, 0]
  );
  assert.equal(F.saved({ id: 'x', carreraId: '7' }, 'carrera'), 0, 'Carrera has six addresses for drivers');
  assert.equal(F.saved({ id: 'x', oxigenId: '5', driverType: 'virtual' }, 'oxigen'), 0);
  assert.equal(F.of(by('cleo'), 'none'), 0);
  assert.deepEqual(
    F.owners(D, 'oxigen', 7).map((d: Rec) => d.id),
    ['anna', 'ben']
  );
  assert.deepEqual(F.owners(D, 'oxigen', 14), []);
});

test('a number taken for now: it ends when the database changes, and is never the saved one', () => {
  F.take('oxigen', by('ben'), 12);
  assert.deepEqual([F.of(by('ben'), 'oxigen'), F.saved(by('ben'), 'oxigen')], [12, 7]);
  assert.equal(F.of({ ...by('ben'), oxigenId: '9' }, 'oxigen'), 9);
  F.setLoose('oxigen', 'ben', true);
  assert.equal(F.rowId(by('ben'), 'oxigen'), 0, 'an open lock: the number of the place');
  F.setLoose('oxigen', 'ben', false);
  F.take('oxigen', by('ben'), 7);
  assert.equal(F.of(by('ben'), 'oxigen'), 7);
});

test('heats keep two drivers with one number apart: everyone keeps their number of heats, every heat its size', () => {
  const H = require('../renderer/heats.js'),
    setup = { sessionType: 'heats', heatPlan: 'perdriver', heatsEach: 3, heatCount: 6 };
  for (const [count, lanes, doubles] of [
    [30, 8, 8],
    [24, 6, 10],
    [12, 6, 3],
    [9, 4, 2]
  ] as number[][])
    for (let seed = 1; seed <= 15; seed++) {
      // the last ones have the number of the first ones
      const ids = Array.from({ length: count! }, (_, p) => (p < count! - doubles! ? p + 1 : p - (count! - doubles!) + 1)),
        was = H.plan({ count, lanes, setup, seed }),
        plan = H.plan({ count, lanes, setup, seed, ids }),
        groups = plan.map((h: Rec[]) => h.map(e => e.p));
      assert.deepEqual(F.clashes(groups, ids), [], `${count} drivers, ${lanes} cars, seed ${seed}`);
      assert.deepEqual(
        plan.map((h: Rec[]) => h.length),
        was.map((h: Rec[]) => h.length)
      );
      const per = (s: Rec[][]) => Array.from({ length: count! }, (_, p) => s.filter(h => h.some(e => e.p === p)).length);
      assert.deepEqual(per(plan), per(was));
      assert(H.fits(plan, count, lanes));
    }
  // nobody has a number: the plan is the one it always was
  assert.deepEqual(H.plan({ count: 9, lanes: 4, setup, seed: 3, ids: Array(9).fill(0) }), H.plan({ count: 9, lanes: 4, setup, seed: 3 }));
  // everyone in one heat: they cannot be kept apart, and it says so
  assert.deepEqual(F.clashes(F.apart([[0, 1, 2]], [7, 7, 2]), [7, 7, 2]), [{ id: 7, ps: [0, 1] }]);
});

test('the numbers of a race: the own ones, and for the others one that nobody has', () => {
  const plan = [
    [
      { p: 0, lane: 0 },
      { p: 1, lane: 1 }
    ],
    [
      { p: 2, lane: 0 },
      { p: 1, lane: 1 }
    ]
  ];
  assert.deepEqual(
    F.numbers(plan, [2, 0, 14], (p: number) => p + 1, 39),
    [2, 1, 14],
    "controller 2 is somebody's"
  );
  // a final: the better placed keeps the number, the other takes the one of its place, or the lowest free one
  assert.deepEqual(
    F.seat([{ lane: 0, address: 7 }, { lane: 1, address: 7 }, { lane: 2 }, { lane: 6 }], (e: Rec) => e.lane + 1, 39).map(
      (e: Rec) => e.address
    ),
    [7, 2, 3, 1]
  );
  assert.equal(F.seat([{ lane: 0, address: 1 }, { lane: 0 }], () => 1, 1)[1].address, undefined, 'no number is left');
});

test('two drivers with one number: the panel names them, offers the free numbers and never uses one twice', () => {
  const list = [
      {
        id: 7,
        people: [
          { id: 'anna', name: 'Anna' },
          { id: 'ben', name: 'Ben <b>' }
        ]
      }
    ],
    free = F.free('oxigen', D, [7]);
  assert.deepEqual(free.slice(0, 3), [1, 3, 4], 'a number of somebody comes last');
  assert.equal(free.at(-1), 2);
  const h = F.clashHtml(list, free, 'Controller');
  assert.match(h, /Anna and Ben &lt;b&gt; both have controller 7/);
  assert.match(h, /data-fx-num="anna"[^>]*><option value="7" selected>/);
  assert.match(h, /data-fx-num="ben"[\s\S]*<option value="1" selected>1 · free/);
  const pick = (id: string, value: string) => F.onChange({ dataset: { fxNum: id }, value });
  pick('ben', '7');
  assert.equal(F.use(list, free, 'oxigen', D, 'Controller'), false);
  assert.match(F.clashHtml(list, free, 'Controller'), /Controller 7 is still chosen twice/);
  pick('ben', '4');
  assert.equal(F.use(list, free, 'oxigen', D, 'Controller'), true);
  assert.deepEqual([F.of(by('anna'), 'oxigen'), F.of(by('ben'), 'oxigen')], [7, 4]);
  assert.match(F.clashHtml(list, [], 'Controller'), /No other number is free/);
});

test("the driver's form: a field for the system in use, and every number says who has it", () => {
  const schema = require('../schema'),
    DF = require('../renderer/devicefacts.js');
  const f = (key: string) => schema.drivers.fields.find((x: Rec) => x.key === key),
    shown = (dev: string) =>
      Object.values(F.KEY).filter(k => DF.shown(f(k as string), (x: string) => (x === 'driverType' ? 'human' : undefined), dev));
  assert.deepEqual([shown('oxigen'), shown('carrera'), shown('arcpro')], [['oxigenId'], ['carreraId'], ['arcproId']]);
  for (const dev of ['oxigen', 'carrera', 'arcpro']) assert.equal(f(F.KEY[dev]).options.length, F.MAX[dev] + 1);
  const c = new Map(F.choices(f('oxigenId').options, 'oxigenId', D, 'ben'));
  assert.deepEqual([c.get('7'), c.get('2'), c.get('3'), c.get('14')], ['7 · Anna', '2 · Cleo', '3', '14']);
});

// ---- Home "On the track", with the app's api and a device that reports its controllers ----
const O = require('../renderer/ontrack.js'),
  G = globalThis as Rec;
const settings: Rec = {};
let on: number[] = [],
  saved: Rec[] = [];
const seen = () => on.map(address => ({ address, online: true, lastSeenAt: performance.now(), firstSeenAt: 0, laps: 0 }));
const home = (people: Rec[] = D) => {
  O.driversFor(people);
  return O.homeCards(settings) as Rec[];
};
const at = (a: number) => home().find(c => c.address === a)!,
  click = (key: string, value: string | number) =>
    O.onClick({ closest: (q: string) => (q.includes('data-fx') ? { dataset: { [key]: String(value) } } : null) }, () => {}),
  pick = (a: number, k: string, value: string) => O.onChange({ dataset: { cuAddr: String(a), cuK: k }, value }, () => {});
function start(controllers: number[], memory: Rec = {}) {
  on = controllers;
  saved = [];
  for (const k of Object.keys(settings)) delete settings[k];
  settings.oxControllers = memory;
  G.state = { settings };
  G.api = {
    setSettings: async (s: Rec) => Object.assign(settings, s),
    update: async (e: string, id: string, patch: Rec) => (saved.push({ e, id, patch }), { ...by(id), ...patch })
  };
  G.Hardware = { timingChosen: () => 'oxigen' };
  G.Devices = { get: () => ({ connected: () => true, controllers: seen }) };
  O.resetLocks();
  O.left.clear();
}

test('a controller that is switched on has its driver; an open lock lends it, without changing the memory or the database', async () => {
  start([2, 5], { 2: { driverId: 'cleo', carId: 'c2' } });
  assert.deepEqual([at(2).driverId, O.lockOf(at(2)).on, at(5).driverId, O.lockOf(at(5)).on], ['cleo', true, '', false]);
  await click('fxCard', 2);
  assert.deepEqual([at(2).driverId, at(2).carId, O.lockOf(at(2)).on], ['cleo', 'c2', false]);
  await pick(2, 'driverId', 'dan');
  await pick(2, 'carId', 'c9');
  assert.deepEqual([at(2).driverId, at(2).carId], ['dan', 'c9']);
  assert.match(O.lockOf(at(2)).why, /For now: the database keeps Cleo/);
  // (a race that starts keeps what Cleo drove)
  await O.started(O.raceRows(home()));
  assert.deepEqual(settings.oxControllers[2], { driverId: 'cleo', carId: 'c2' });
  assert.equal(O.driverAt(2, D), 'dan');
  await click('fxCard', 2);
  assert.deepEqual([at(2).driverId, at(2).carId, O.lockOf(at(2)).on, saved.length], ['cleo', 'c2', true, 0]);
  assert.equal(O.driverAt(2, D), 'cleo');
});

test('closing the lock on a number nobody has saves it, once; a driver with a number of their own keeps that one', async () => {
  start([5, 9]);
  home();
  await click('fxCard', 5);
  assert.match(O.lockOf(at(5)).why, /Choose the driver first/);
  await pick(5, 'driverId', 'dan');
  await click('fxCard', 5);
  assert.deepEqual(saved, [{ e: 'drivers', id: 'dan', patch: { oxigenId: '5' } }]);
  await pick(9, 'driverId', 'cleo');
  assert.equal(at(9).driverId, 'cleo', 'on another controller for now');
  assert.equal(settings.oxControllers[9], undefined, 'and only for now');
  await click('fxCard', 9);
  assert.match(O.lockOf(at(9)).why, /Cleo has controller 2\. Change it in the Database/);
  assert.equal(saved.length, 1);
});

test('two drivers on one controller: whoever is here is picked; both chosen for one race stops the start until one takes another number', async () => {
  start([7]);
  assert.equal(at(7).driverId, '');
  assert.match(O.lockOf(at(7)).why, /Anna and Ben have this controller: who drives\?/);
  await pick(7, 'driverId', 'ben');
  assert.deepEqual([at(7).driverId, O.lockOf(at(7)).on], ['ben', true]);
  home();
  await O.chooseDrivers(['anna', 'ben', 'cleo', 'dan']);
  home();
  assert.deepEqual(O.clashList(), [
    {
      id: 7,
      people: [
        { id: 'ben', name: 'Ben' },
        { id: 'anna', name: 'Anna' }
      ]
    }
  ]);
  assert.match(O.clashHtml(), /Ben and Anna both have controller 7/);
  await click('fxUse', '');
  home();
  assert.deepEqual(O.clashList(), []);
  assert.deepEqual(
    O.raceRows(home()).map((r: Rec) => [r.address, r.driverId]),
    [
      [1, 'dan'],
      [2, 'cleo'],
      [3, 'anna'],
      [7, 'ben']
    ]
  );
  assert.match(O.lockOf(at(3)).why, /For now: the database keeps controller 7/);
  assert.equal(saved.length, 0);
});

test('Choose drivers: the controller of someone who does not race is left out and given to nobody', async () => {
  start([2, 5]);
  home();
  await O.chooseDrivers(['dan']);
  assert.deepEqual(
    O.raceRows(home()).map((r: Rec) => [r.address, r.driverId]),
    [[5, 'dan']]
  );
  await O.chooseDrivers(['dan', 'cleo']);
  assert.deepEqual(
    O.raceRows(home()).map((r: Rec) => [r.address, r.driverId]),
    [
      [2, 'cleo'],
      [5, 'dan']
    ],
    'chosen again: back'
  );
});

test('the card: the name behind a closed lock, a list with an open one', () => {
  start([2, 5]);
  const html = O.homeHtml({
    cards: home(),
    drivers: D,
    cars: [],
    colour: () => '#123456',
    roundel: () => '',
    now: 0,
    connected: true,
    device: '',
    dev: 'oxigen',
    lock: (c: Rec) => O.lockOf(c)
  }) as string;
  assert.match(html, /data-fx-name="2">Cleo<\/span><button type="button" class="fx-lock on" data-fx-card="2" aria-pressed="true"/);
  assert.doesNotMatch(html, /data-cu-addr="2" data-cu-k="driverId"/);
  assert.match(html, /data-cu-addr="5" data-cu-k="driverId"/);
  assert.match(html, /class="fx-lock" data-fx-card="5" aria-pressed="false"/);
});
