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
