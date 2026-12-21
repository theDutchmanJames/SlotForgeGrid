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

test('what the device does for a race (facts): its pit choice of App Settings, and it drops a short lap itself', () => {
  const g = globalThis as unknown as { state?: { settings: Record<string, unknown> } },
    was = g.state;
  try {
    g.state = { settings: {} };
    const { pit, minLap } = U.def.facts();
    assert.deepEqual([pit, minLap], ['zone', true], 'the pit zone after the line (the default)');
    g.state = { settings: { arcOptions: { pit: 'around' } } };
    assert.equal(U.def.facts().pit, 'through', 'a pit lane around the powerbase: driven through');
    g.state = { settings: { arcOptions: { pit: 'none' } } };
    assert.equal(U.def.facts().pit, 'none');
  } finally {
    g.state = was;
  }
  // (devices.ts) the race reads them through Devices.factsOf; a device that says nothing has a pit lane, and the race drops a short lap
  const gl = globalThis as unknown as { Hardware?: unknown };
  const hadHw = gl.Hardware;
  gl.Hardware = require('../renderer/hardware.js');
  try {
    const D = require('../renderer/devices.js');
    D.register({ ...U.def });
    D.register({ id: 'plain', name: 'Plain', sub: '', connected: () => true, connect() {}, close() {}, renderPage() {} });
    const DF = require('../renderer/devicefacts.js'),
      plain = D.factsOf({ timingHw: 'plain' });
    assert.deepEqual([plain.pit, plain.minLap, plain.fuel], ['lane', false, 'grid']);
    assert.deepEqual(plain, DF.DEFAULTS);
    assert.deepEqual(D.factsOf({ timingHw: 'none' }), { ...DF.DEFAULTS, laps: false }, 'no device: the keys');
    assert.equal(D.factsOf({ timingHw: 'arcpro' }).minLap, true);
  } finally {
    gl.Hardware = hadHw;
  }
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
