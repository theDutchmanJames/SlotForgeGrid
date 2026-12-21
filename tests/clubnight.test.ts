'use strict';
// A club night (docs/previews/practice-time-and-no-car.html): a free practice with a time, drivers without a car, and "Choose drivers…" on Home.
const test = require('node:test');
const assert = require('node:assert/strict');
type Rec = Record<string, any>; // any: the engine, its cars and the modules, read by name
const E = require('../renderer/engine.js'),
  H = require('../renderer/homestats.js'),
  W = require('../renderer/setupwords.js'),
  Solo = require('../renderer/engine/solo.js'),
  schema = require('../schema.js');
const MIN = 60000;
const entries = (n: number) =>
  Array.from({ length: n }, (_, lane) => ({ lane, driverId: 'd' + lane, driverName: 'Driver ' + lane, carId: '', carName: '' }));
const practice = (o: Rec = {}, n = 2): Rec => {
  const R = E.createRace({ type: 'practice', duration: 30, practiceBy: 'time', entries: entries(n), ...o });
  R.start(0);
  return R;
};

test('a practice with a time ends once every car has finished the lap it was driving, ranked by the best lap', () => {
  const R = practice();
  R.cross(0, 6000);
  R.cross(1, 5000);
  R.tick(30 * MIN - 1);
  assert.equal(R.status, 'running');
  R.tick(30 * MIN);
  R.cross(0, 30 * MIN + 2000);
  assert.equal(R.status, 'running', 'car 2 is still on its lap');
  R.cross(1, 30 * MIN + 3000);
  assert.equal(R.status, 'finished');
  assert.equal(R.standings()[0].index, 1);
});

test('a car that was put aside does not keep the practice open: it is over a minute after its time', () => {
  const R = practice({}, 3);
  R.cross(0, 6000);
  R.tick(30 * MIN + 100);
  R.cross(0, 30 * MIN + 2000);
  R.tick(31 * MIN - 1);
  assert.equal(R.status, 'running');
  R.tick(31 * MIN);
  assert.equal(R.status, 'finished');
  assert.equal(R.endedBy, 'The time is up');
});

test('a pause is no practice time', () => {
  const R = practice();
  R.pause(10 * MIN);
  R.resume(20 * MIN);
  R.tick(35 * MIN);
  assert.equal(R.status, 'running');
  R.tick(41 * MIN);
  assert.equal(R.status, 'finished');
});

test('a practice without a time runs until it is stopped, whatever duration the setup still has; so does Solo', () => {
  const R = practice({ practiceBy: 'none' });
  R.tick(300 * MIN);
  assert.equal(R.status, 'running');
  assert.equal(Solo.effective({ sessionType: 'solo', practiceBy: 'time', duration: 5 }).practiceBy, '');
});

test('the race setup: the time is asked only for a practice that has one, and the words follow', () => {
  const by = (k: string) => schema.racesetups.fields.find((f: Rec) => f.key === k),
    shown = (k: string, v: Rec) =>
      by(k).showIf.some((rule: Rec) => Object.entries(rule).every(([key, list]) => (list as string[]).includes(String(v[key] ?? ''))));
  assert.equal(by('practiceBy').default, 'none');
  assert.equal(shown('duration', { sessionType: 'practice', practiceBy: 'none' }), false);
  assert.equal(shown('duration', { sessionType: 'practice', practiceBy: 'time' }), true);
  assert.equal(shown('practiceBy', { sessionType: 'race' }), false);
  const d = (s: Rec) => W.describe({ sessionType: 'practice', ...s }, { track: { name: 'Club', cars: 8 }, dist: String });
  assert.equal(d({}).ends, 'Runs until you stop it.');
  assert.equal(d({ practiceBy: 'time', duration: 30 }).ends, 'After 30 minutes.');
  assert.match(W.plain(d({ practiceBy: 'time', duration: 30 }).say), /^A free practice session of 30 minutes on Club/);
  assert.equal(d({ practiceBy: 'time', duration: '' }).ready.ok, false, 'a time that is not filled in');
  assert.equal(W.limitMissing({ sessionType: 'practice', practiceBy: 'none' }), '');
});

test('a row is ready with its driver, with or without a car', () => {
  assert.equal(H.rowReady({ driverId: 'a', carId: '' }), true);
  assert.equal(H.rowReady({ driverId: '', carId: 'c' }), false);
  assert.equal(H.lights([{ driverId: 'a' }, { driverId: 'b', carId: 'c' }], {}, 'participant').text, 'All 2 participants are ready.');
});

test('Choose drivers: who stays keeps his place, car and class; who is not ticked goes, the new ones come last', () => {
  const rows = [
    { driverId: 'a', carId: 'c1', raceClass: 'gt3' },
    { driverId: '', carId: '' },
    { driverId: 'b', carId: '' },
    { driverId: 'ghost', carId: '', rivalProfileId: 'r1' }
  ];
  const out = H.chooseRows(rows, 'driverId', ['c', 'a', 'd'], (r: Rec) => !!r.rivalProfileId);
  assert.deepEqual(
    out.map((r: Rec) => [r.driverId, r.carId]),
    [
      ['a', 'c1'],
      ['ghost', ''],
      ['c', ''],
      ['d', '']
    ]
  );
  assert.equal(out[0].raceClass, 'gt3');
  assert.deepEqual(H.chooseRows([{ driverId: '', carId: '' }], 'teamId', ['t1']), [{ driverId: '', carId: '', teamId: 't1' }]);
});

test('a setting saved after Home read its lists (the draw of the heats, a row just chosen) does not stop the race; a changed driver does', () => {
  const Race = require('../race-read.js'),
    ask = (unchanged: boolean) => {
      const seen: string[][] = [];
      let code = '';
      try {
        Race.read(
          {
            revision: () => 'b',
            unchangedSince: (entities: string[]) => (seen.push(entities), unchanged),
            meta: () => [],
            get: () => null,
            laps: () => []
          },
          { trackId: 't', championship: false, revision: 'a', setup: { sessionType: 'heats' }, rows: [{ driverId: 'd', carId: '' }] }
        );
      } catch (error) {
        code = String((error as Rec).code || (error as Error).message);
      }
      return { code, seen };
    };
  assert.equal(ask(true).code, '');
  assert.equal(ask(false).code, 'CATALOGUE_CHANGED');
  const from = ask(true).seen[0],
    schema = require('../schema');
  assert.deepEqual(from, require('../race-read').MADE_FROM);
  from.forEach(e => assert(schema[e], e + ' is a list of records'));
  // (Home reads the championship, the classes and the virtual rivals itself: a change in one of them still stops the start)
  for (const e of ['drivers', 'racesetups', 'championships', 'multiclasssystems', 'raceclasses', 'virtualrivalsystems'])
    assert(from.includes(e), e);
});

test('Choose drivers on the controller list: who is on a card stays, the others take the controllers that are on, then the lowest free numbers', () => {
  const O = require('../renderer/ontrack.js'),
    seen = (address: number) => ({ address, online: true, lastSeenAt: 900, firstSeenAt: 100, laps: 0 }),
    memory = {
      1: { prepared: true, driverId: '' },
      2: { driverId: 'ben', carId: 'c2' },
      5: { driverId: 'old', level: 'kid' },
      7: { driverId: 'dan', prepared: true },
      9: { driverId: 'cleo' }
    },
    out = new Map(),
    list = O.cards([seen(2), seen(5)], memory, 1000, out, 'oxigen'),
    next = O.withDrivers(memory, list, ['anna', 'ben', 'cleo', 'dan', 'eva'], 'oxigen', 3);
  assert.deepEqual(next, {
    1: { driverId: 'cleo', prepared: true },
    2: { driverId: 'ben', carId: 'c2' },
    4: { driverId: 'eva', prepared: true },
    5: { driverId: 'anna', level: 'kid' },
    7: { driverId: 'dan', prepared: true }
  });
  const rows = O.raceRows(O.cards([seen(2), seen(5)], next, 1000, out, 'oxigen'));
  assert.deepEqual(
    rows.map((r: Rec) => r.driverId),
    ['cleo', 'ben', 'eva', 'anna', 'dan']
  );
  // nobody: the prepared cards go, a controller that is on stays without a driver
  const none = O.withDrivers(next, O.cards([seen(2)], next, 1000, out, 'oxigen'), [], 'oxigen');
  assert.deepEqual(
    O.raceRows(O.cards([seen(2)], none, 1000, out, 'oxigen')).map((r: Rec) => [r.address, r.driverId]),
    [[2, '']]
  );
});

test('the controller list: no more than the device races at once', () => {
  const O = require('../renderer/ontrack.js');
  assert.deepEqual([O.most('oxigen'), O.most('carrera'), O.most('arcpro')], [20, 6, 6]);
  const memory = Object.fromEntries(Array.from({ length: 20 }, (_, k) => [k + 1, { driverId: 'd' + k, prepared: true }])),
    html = (m: Rec) =>
      O.homeHtml({
        cards: O.cards(null, m, 1000, new Map(), 'oxigen'),
        drivers: [],
        cars: [],
        colour: () => '#123456',
        roundel: () => '',
        now: 1000,
        connected: false,
        device: 'oXigen dongle',
        dev: 'oxigen'
      });
  assert.match(html(memory), /20 cars is the most at once/);
  assert.doesNotMatch(html(memory), /data-cu-prepsel/);
  assert.match(html(memory), /id="cu-choose"/);
  const { 20: _one, ...fewer } = memory;
  assert.match(html(fewer), /data-cu-prepsel/);
});

test('the page of a Qualy Shootout: the rounds on one line with their breaks, every name once, the groups as cards when there are more', () => {
  const HP = require('../renderer/heatpage.js'),
    S = require('../renderer/heats/shootout.js'),
    page = (n: number, pause = 120) =>
      HP.html({
        people: Array.from({ length: n }, (_, k) => ({ name: 'D' + k })),
        noun: 'driver',
        schedule: S.plan(n, 8, [1]),
        rounds: { minutes: [5, 5, 3], pause },
        lanes: 8,
        colour: () => '#123456',
        ink: () => '#fff'
      }) as string,
    names = (h: string) => [...h.matchAll(/class="hp-n">(\d+)<\/span><span class="hp-t">([^<]+)/g)].map(m => m[1] + m[2]);
  const six = page(6);
  assert.deepEqual(names(six), ['1D0', '2D1', '3D2', '4D3', '5D4', '6D5']);
  assert.equal((six.match(/<b>Round \d<\/b>/g) || []).length, 3);
  assert.equal((six.match(/break<br>2:00/g) || []).length, 2);
  assert.match(six, /everyone drives every round · the fastest lap counts/);
  assert.doesNotMatch(six, /Group 1|id="reshuffle"|id="heatedit"/);
  const twelve = page(12, 0);
  assert.equal(new Set(names(twelve)).size, 12);
  assert.equal(names(twelve).length, 12, 'each name once');
  assert.match(twelve, /<h4>Group 1<em>drives first in every round<\/em>/);
  assert.match(twelve, /<h4>Group 2<em>after group 1<\/em>/);
  assert.doesNotMatch(twelve, /break/);
});
