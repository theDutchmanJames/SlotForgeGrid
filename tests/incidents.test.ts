'use strict';
// SlotForge Grid: the device incidents of a car (renderer/incidents.ts), counted from the race log the device bindings write, and the race
// report's "Controller incidents" page (racereport.ts incidentsPage).
const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../renderer/incidents.js');
const RR = require('../renderer/racereport.js');

const ev = (type: string, car: number, more: Record<string, unknown> = {}) => ({
  type,
  car,
  t: 0,
  raceMs: 0,
  lane: car,
  driverName: '',
  ...more
});
const log = [
  ev('oxigen-off-track', 0),
  ev('oxigen-off-track', 0),
  ev('oxigen-on-track', 0),
  ev('oxigen-reset', 0),
  ev('oxigen-offline', 1),
  ev('oxigen-online', 1),
  ev('oxigen-battery-low', 1),
  ev('oxigen-missed', 1, { step: 3 }),
  ev('oxigen-pit', 0, { inPit: true }),
  ev('oxigen-pit', 0, { inPit: false }),
  ev('cu-pit', 2, { inPit: true }),
  ev('oxigen-trackcall', 0),
  ev('carcontrol-limit', 0, { pct: 70 }),
  ev('carcontrol-limit', 0, { pct: 30 }),
  ev('carcontrol-limit', 0, { pct: 100 }),
  ev('oxigen-glitch', 1),
  ev('cu-duplicate', 2),
  ev('lap', 0),
  ev('oxigen-off-track', -1)
];

test('each kind is counted for its own car; the end of a limit and plain race events are not incidents', () => {
  assert.deepEqual(I.of(log, 0), { deslots: 2, resets: 1, pitLane: 1, trackCalls: 1, limited: 2, lowest: 30 });
  assert.deepEqual(I.of(log, 1), { linkLost: 1, battery: 1, missed: 2, filtered: 1 });
  assert.deepEqual(I.of(log, 2), { pitLane: 1, filtered: 1 });
  assert.equal(I.of(log, 3), null, 'nothing happened to car 3');
  assert.equal(I.of(null, 0), null);
});

test('a speed limit is an incident only when something happened in the race: damage, a failure, an empty tank, a penalty, the Race Director', () => {
  const limits = [
    // a Club driver's level (90 %), a Rookie's protection, a class cap, Balance of Power, weather: what the race was set up with, no incident
    ev('carcontrol-limit', 0, { pct: 90, src: [['driver', 90]] }),
    ev('carcontrol-limit', 1, {
      pct: 80,
      src: [
        ['rookie', 80],
        ['class', 95],
        ['bop', 92],
        ['weather', 85],
        ['tyres', 97],
        ['fuelweight', 98]
      ]
    }),
    // damage on top of the level: an incident, at the damage's own speed (not the level's lower one)
    ev('carcontrol-limit', 2, {
      pct: 90,
      src: [
        ['driver', 90],
        ['damage', 95]
      ]
    }),
    ev('carcontrol-limit', 2, {
      pct: 70,
      src: [
        ['failure', 70],
        ['driver', 90]
      ]
    }),
    ev('carcontrol-limit', 3, { pct: 0, src: [['fuel', 0]] }),
    ev('carcontrol-limit', 3, { pct: 60, src: [['penalty', 60]] }),
    ev('carcontrol-limit', 3, { pct: 50, src: [['manual', 50]] }),
    ev('carcontrol-limit', 3, { pct: 40, src: [['engine', 40]] })
  ];
  assert.equal(I.of(limits, 0), null, 'a driver level is no incident');
  assert.equal(I.of(limits, 1), null, 'nor protection, a class, BoP, weather, tyres or fuel weight');
  assert.deepEqual(I.of(limits, 2), { limited: 2, lowest: 70 });
  assert.deepEqual(I.of(limits, 3), { limited: 4, lowest: 0 });
});

test('in words, the columns a table needs, and added up over races', () => {
  assert.equal(I.words(I.of(log, 0)), '2 deslots, 1 reset, 1 pit-lane visit, 1 track call, slowed to 30 %');
  assert.equal(I.words({ linkLost: 1, missed: 2 }), '1 link drop, 2 missed laps');
  assert.equal(I.words(null), '');
  assert.deepEqual(
    I.columns([I.of(log, 1), null]).map((c: string[]) => c[0]),
    ['linkLost', 'battery', 'missed', 'filtered']
  );
  assert.deepEqual(I.sum([{ deslots: 2, lowest: 70, limited: 1 }, null, { deslots: 1, resets: 1, limited: 1, lowest: 30 }]), {
    deslots: 3,
    resets: 1,
    limited: 2,
    lowest: 30
  });
  assert.equal(I.sum([null, {}]), null);
});

test('the race report page: a row per car with incidents, only the columns that happened, nothing without incidents', () => {
  const rows = [
    { pos: 1, driverName: 'Alex', incidents: I.of(log, 0) },
    { pos: 2, driverName: 'Sam <b>', incidents: I.of(log, 1) },
    { pos: 3, driverName: 'Kim' },
    { pos: 4, driverName: 'Ghost', virtual: true, incidents: { deslots: 9 } }
  ];
  const h = RR.incidentsPage({ setupName: 'Friday' }, rows, { device: 'oXigen dongle' });
  assert.match(h, /<h1>Controller incidents<\/h1>/);
  assert.match(h, /oXigen dongle/);
  assert.ok(
    h.includes('<th class="r">Deslots</th>') &&
      h.includes('<th class="r">Speed limits</th>') &&
      !h.includes('Track calls</th><th class="r">Track calls')
  );
  assert.ok(h.includes('<td>Alex</td><td class="r">2</td>'), 'Alex: 2 deslots');
  assert.ok(h.includes('<td class="r">2 (30 %)</td>'), 'two speed limits, the lowest 30 %');
  assert.ok(h.includes('Sam &lt;b&gt;'), 'a name cannot break the page');
  assert.ok(!h.includes('Kim') && !h.includes('Ghost'), 'no row without incidents, no virtual rival');
  assert.equal(RR.incidentsPage({ setupName: 'x' }, [{ pos: 1, driverName: 'A' }]), '');
});

test('the statistics: a race saved with incidents has a Controller incidents column, in words; a race without has none', () => {
  const St = require('../renderer/stats.js');
  const session = {
    id: 's',
    trackId: '',
    standings: [{ driverId: 'a', incidents: { deslots: 2, limited: 1, lowest: 70 } }, { driverId: 'b' }]
  };
  const figs = St.forSession(session, [], [], []);
  assert.equal(St.text('incidents', figs[0]), '2 deslots, slowed to 70 %');
  assert.equal(St.valueOf('incidents', figs[1]), undefined);
  assert.ok(St.SESSION_COLUMNS.some((c: { key: string }) => c.key === 'incidents'));
});
