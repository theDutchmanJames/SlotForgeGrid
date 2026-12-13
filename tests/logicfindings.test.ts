'use strict';
// SlotForge Grid: logic findings of the 1.0 review, one test (or a few) for each. Every screen and limit counts the cars a race can have
// (Cars.MAX_CARS, 39), not the eight lanes of the analogue timer the app came from.
const test = require('node:test');
const assert = require('node:assert/strict');
const Cars = require('../renderer/cars.js');
(globalThis as Record<string, unknown>).Cars = Cars;

type Rec = Record<string, any>; // any: models, layouts and replies read back by the tests

test('finding 1: the plugin display host draws three car widgets for every car, and refuses more', async () => {
  const D = require('../renderer/plugindisplay.js');
  const { DisplayHost } = require('../plugindisplayhost.js');
  assert.equal(D.maxRequests(), Cars.MAX_CARS * 3);
  assert.ok(D.maxBytes() >= (128000 * D.maxRequests()) / 32, 'the total grows with the requests');
  const manifest = { id: 'demo.cars', display: { api: 2, widgets: [{ id: 'carw', scope: 'car', settings: [] }] } };
  const runtime = {
    store: { get: () => ({ current: { manifest } }), state: { plugins: [] } },
    state: () => ({ state: 'running' }),
    display: async (_id: string, p: Rec) => p.requests.map(() => ({ kind: 'text', text: 'ok' }))
  };
  const host = new DisplayHost(runtime);
  const keep = { clean: D.cleanSnapshot, forApi: D.forApi };
  D.cleanSnapshot = (x: unknown) => x; // (the snapshot is not under test here: plugindisplay.test.js checks it)
  D.forApi = (x: unknown) => x;
  test.after(() => Object.assign(D, { cleanSnapshot: keep.clean, forApi: keep.forApi }));
  const reqs = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      key: 'k' + i,
      kind: 'widgets',
      plugin: 'demo.cars',
      item: 'carw',
      lane: i % Cars.MAX_CARS,
      settings: {}
    }));
  const out = await host.render({}, reqs(D.maxRequests()));
  assert.equal(Object.values(out as Record<string, Rec>).filter(v => v.view).length, D.maxRequests(), 'every car has its three widgets');
  host.last = 0;
  await assert.rejects(() => host.render({}, reqs(D.maxRequests() + 1)), /request limit/);
});

test('finding 2: a custom avatar set covers every car: car 9 takes the set picture of car 1, as it takes the standard helmet of car 1', () => {
  const Av = require('../renderer/avatars.js');
  const o = { laneAvatars: { 1: 'data:image/png;base64,ONE', 3: 'data:image/png;base64,THREE', 12: 'data:image/png;base64,TWELVE' } };
  assert.equal(Av.forLane(o, 8), 'data:image/png;base64,ONE', 'car 9: the picture of car 1');
  assert.equal(Av.forLane(o, 34), 'data:image/png;base64,THREE', 'car 35: the picture of car 3');
  assert.equal(Av.forLane(o, 11), 'data:image/png;base64,TWELVE', 'a picture of its own first');
  assert.equal(Av.forLane(o, 9), Av.STANDARD[1], 'car 10: the set has no car 2, so the standard helmet of car 2');
  assert.equal(Av.slotOf(16), '1');
});
