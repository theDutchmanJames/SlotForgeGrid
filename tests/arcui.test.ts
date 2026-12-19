'use strict';
// Scalextric Pro (ARC Pro): the device's words (renderer/arcui.ts, ontrack.ts; docs/previews/arc-pro-in-grid.html 1B and 2). The Connect card
// has the three steps, Connect and a virtual one, and no tick box; the refusals say what to do; Home's On the track has a card per car ID whose
// controller is switched on, with the word "Car ID".
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../renderer/arclink.js');
const U = require('../renderer/arcui.js');
const OT = require('../renderer/ontrack.js');

test('the Connect card: three steps, Connect and a virtual one, no tick box', () => {
  const html = U.connectHtml({ guide: true });
  assert.match(html, /Connect your ARC Pro powerbase/);
  assert.match(html, /Switch it on, in digital mode\./);
  assert.match(html, /Close the Scalextric app: only one app can connect\./);
  assert.match(html, /If Grid loses the connection during a race, the cars keep going: switch the power off at the powerbase\./);
  assert.match(html, /data-arc-c="connect"/);
  assert.match(html, /No track at hand: a virtual one/);
  assert.doesNotMatch(html, /type="checkbox"/, 'no tick box');
  assert.doesNotMatch(U.connectHtml({ guide: true }) + U.connectHtml(), /untested|hardware test/i);
});

test('the refusals say what to do', () => {
  assert.equal(L.REFUSAL.analogueMode, 'This powerbase is in analogue mode. Switch it to digital and connect again.');
  assert.equal(L.REFUSAL.unsupportedModel, 'Grid races the ARC Pro only.');
});

test('the device: 6 cars by their car ID', () => {
  assert.equal(U.def.id, 'arcpro');
  assert.equal(U.def.name, 'Scalextric Pro (ARC Pro)');
  assert.equal(U.def.cars(), 6);
  assert.equal(U.def.grid(), 6);
  assert.equal(U.def.pairing.word, 'Car ID');
});

test("Home's On the track: a card per car ID whose controller is on, the word Car ID", () => {
  assert.equal(OT.word('arcpro'), 'Car ID');
  const now = 100000;
  const seen = [
    { address: 1, online: true, lastSeenAt: now - 300, firstSeenAt: now - 50000, laps: 0 },
    { address: 3, online: true, lastSeenAt: now - 300, firstSeenAt: now - 1000, laps: 2 },
    { address: 5, online: false, lastSeenAt: now - 30 * 60000, firstSeenAt: now - 40 * 60000, laps: 0 }
  ];
  const cards = OT.cards(seen, { '1': { driverId: 'd1' } }, now, new Map(), 'arcpro');
  assert.deepEqual(
    cards.map((c: any) => [c.address, c.state]), // any: a card
    [
      [1, 'on'],
      [3, 'on'],
      [5, 'off']
    ]
  );
  assert.equal(cards[1].isNew, true, 'a car without a driver is New');
  assert.deepEqual(
    OT.raceRows(cards).map((r: any) => [r.lane, r.address]), // any: a row
    [
      [0, 1],
      [2, 3]
    ],
    'Car N on car ID N'
  );
  const html = OT.homeHtml({
    cards,
    drivers: [{ id: 'd1', name: 'Anna' }],
    cars: [],
    colour: () => '#e5484d',
    roundel: () => '',
    now,
    connected: true,
    device: 'Virtual ARC Pro',
    dev: 'arcpro',
    levels: [{ key: 'kid', name: 'Kid' }]
  });
  assert.match(html, /Car ID 1/);
  assert.match(html, /controller on/);
  assert.match(html, /Switch a controller on to add its car/);
  assert.match(html, /data-cu-k="level"/, 'a driver level picker, as on oXigen');
  assert.doesNotMatch(html, /Address \d|Controller \d/);
});
