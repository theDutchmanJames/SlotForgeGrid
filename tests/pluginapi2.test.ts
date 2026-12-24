'use strict';
// SlotForge Grid, phase 7: Display API 2 (a display plugin reads up to 39 cars with their identity and device fields; an API 1 plugin keeps
// its eight lanes) and the Rules API for digital (the car, the device's incident counts, car control's limit, and a speed cap that car control
// applies to the oXigen car). docs/PLUGIN-DISPLAYS.md, docs/PLUGIN-RULES.md
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { fork } = require('node:child_process');
const D = require('../renderer/plugindisplay');
const Rules = require('../renderer/ruleplugin');
const E = require('../renderer/engine');
const CC = require('../renderer/carcontrol');
const OL = require('../renderer/oxigenlink');
const Cars = require('../renderer/cars');
const P = require('../pluginpackage');
const { Store } = require('../pluginstore');
const { Runtime } = require('../pluginruntime');
const { DisplayHost } = require('../plugindisplayhost');
const { make, makeCars } = require('../tools/fixtures/display-plugin.cjs');

type TestCar = {
  lane: number;
  address: number;
  driverName: string;
  laps: number[];
  invalid: number[];
  blockAt: number | null;
  [k: string]: unknown;
};

// a race of 39 cars as the widgets' drawing state gives it to the snapshot; Timing.composeValues stands in for the Widget Builder values
function field() {
  const cars: TestCar[] = Array.from({ length: Cars.MAX_CARS }, (_, slot) => ({
    lane: slot,
    address: slot + 1,
    driverName: 'Driver ' + (slot + 1),
    laps: Array.from({ length: 3 }, (_v, i) => 9000 + slot + i),
    invalid: [],
    blockAt: slot === 5 ? 1000 : null
  }));
  cars[12].dmgLvl = 1; // (car control: damage level 1 → 70 %)
  const events = [
    { type: 'oxigen-off-track', car: 12 },
    { type: 'oxigen-off-track', car: 12 },
    { type: 'oxigen-reset', car: 12 },
    { type: 'oxigen-off-track', car: 38 }
  ];
  return {
    cars,
    S: {
      raceId: 'digital-39',
      preview: false,
      phase: 'running',
      now: 5000,
      track: { name: 'Club oval' },
      setup: { carControl: 'on' },
      layout: { laneColors: { 3: { bg: '#123456' } } },
      eng: { cars, events, elapsed: (t: number) => t },
      carByLane: (slot: number) => cars.find(c => c.lane === slot) || null
    }
  };
}
const withValues = <T>(fn: () => T): T => {
  const g = globalThis as unknown as { Timing?: unknown };
  const was = g.Timing;
  g.Timing = {
    composeValues: (_S: unknown, c: TestCar | null) => (c ? { name: c.driverName, laps: c.laps.length } : { cars: Cars.MAX_CARS })
  };
  try {
    return fn();
  } finally {
    g.Timing = was;
  }
};

test('Display API 2: a plugin gets all 39 cars with their identity and device fields', () => {
  const { S } = field(),
    s = D.cleanSnapshot(withValues(() => D.snapshot(S)));
  assert.equal(s.api, 2);
  assert.equal(s.cars.length, 39, 'Cars.MAX_CARS, not the 20 of the plan or the 8 lanes of API 1');
  assert.deepEqual(
    s.cars.map((c: { slot: number }) => c.slot),
    Array.from({ length: 39 }, (_, i) => i)
  );
  const c12 = s.cars[12];
  assert.equal(c12.number, 13);
  assert.equal(c12.address, 13);
  assert.equal(c12.values.name, 'Driver 13');
  assert.deepEqual(c12.device, {
    deslots: 2,
    incidents: { deslots: 2, resets: 1 },
    inPitLane: false,
    speedLimit: 70,
    limitedBy: ['damage']
  });
  assert.equal(s.cars[3].colour, '#123456', "the layout's own colour for that car");
  assert.equal(s.cars[30].colour, Cars.colourAt(Cars.APP, 30), "else the app's car colour");
  assert.equal(s.cars[5].device.inPitLane, true, 'a car standing in the pit lane (engine blockAt)');
  assert.equal(s.cars[38].device.deslots, 1);
  assert.equal(s.cars[0].device.speedLimit, 100, 'car control on, nothing holds the car');
  const off = D.cleanSnapshot(withValues(() => D.snapshot({ ...S, setup: {} })));
  assert.equal(off.cars[12].device.speedLimit, null, 'car control off: no limit');
  // the checks of what leaves for a plugin
  for (const change of [
    (x: any) => x.cars.push({ ...x.cars[0], slot: 39 }), // any: a snapshot under test
    (x: any) => (x.cars[1].slot = 0), // any: a snapshot under test
    (x: any) => (x.cars[0].colour = 'red'), // any: a snapshot under test
    (x: any) => (x.cars[0].device.speedLimit = 101), // any: a snapshot under test
    (x: any) => (x.cars[0].device.extra = 1), // any: a snapshot under test
    (x: any) => (x.cars[0].device.incidents.deslots = -1), // any: a snapshot under test
    (x: any) => (x.lanes = []) // any: a snapshot under test
  ]) {
    const bad = structuredClone(s);
    change(bad);
    assert.throws(() => D.cleanSnapshot(bad));
  }
});

test('Display API 1 keeps its old shape: eight lanes, the same fields as before', () => {
  const { S } = field(),
    s = D.cleanSnapshot(withValues(() => D.snapshot(S))),
    one = D.cleanSnapshot(D.forApi(s, 1));
  assert.deepEqual(Object.keys(one), ['api', 'session', 'preview', 'phase', 'elapsedMs', 'track', 'race', 'lanes']);
  assert.equal(one.api, 1);
  assert.equal(one.lanes.length, 8, 'capped as before');
  assert.deepEqual(Object.keys(one.lanes[0]), ['lane', 'values', 'lapStartIndex', 'lapTimesMs', 'invalidLapIndices']);
  assert.deepEqual(one.lanes[7], {
    lane: 7,
    values: s.cars[7].values,
    lapStartIndex: 0,
    lapTimesMs: s.cars[7].lapTimesMs,
    invalidLapIndices: []
  });
  // and an API 1 snapshot given to an API 2 plugin: the cars it knows, without device fields
  const two = D.cleanSnapshot(D.forApi(one, 2));
  assert.equal(two.cars.length, 8);
  assert.deepEqual(two.cars[2].device, { deslots: null, incidents: {}, inPitLane: null, speedLimit: null, limitedBy: [] });
  assert.equal(D.forApi(s, 2), s, 'the same API: the same snapshot');
});

test('the manifest asks for its display API: 1 has lane widgets, 2 has car widgets', () => {
  const widget = (api: number, scope: string) => ({ api, widgets: [{ id: 'w', label: 'W', scope }] });
  assert.equal(D.descriptor(widget(1, 'lane')).api, 1);
  assert.equal(D.descriptor(widget(2, 'car')).widgets[0].scope, 'car');
  assert.equal(D.descriptor(widget(2, 'race')).api, 2);
  assert.throws(() => D.descriptor(widget(2, 'lane')), /car or race/);
  assert.throws(() => D.descriptor(widget(1, 'car')), /lane or race/);
  assert.throws(() => D.descriptor(widget(3, 'race')), /display API/);
  const pack = P.validate(makeCars());
  assert.equal(pack.manifest.display.api, 2);
  assert.equal(P.validate(make()).manifest.display.api, 1, 'the API 1 example is unchanged');
  assert.equal(D.lastSlot(1), 7);
  assert.equal(D.lastSlot(2), 38);
});

test('real workers: an API 2 plugin reads 39 cars, an API 1 plugin beside it still reads its eight lanes', async () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-plugin-api2-'))),
    store = new Store(path.join(root, 'plugins'), '1.99.2');
  const launch = (init: { dataDir: string }) => {
    const c = fork(path.resolve(__dirname, '../pluginworker.js'), [], { cwd: init.dataDir, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    c.postMessage = (m: unknown) => c.send(m);
    return c;
  };
  const runtime = new Runtime(store, launch),
    host = new DisplayHost(runtime);
  // probes: each widget says what it was given
  const probe1 = make();
  probe1.manifest.id = 'test.probe-lanes';
  probe1.files['index.cjs'] = Buffer.from(
    "exports.widgets={pace:(_c,i)=>({kind:'text',text:[i.snapshot.api,Object.keys(i.snapshot).join(),i.snapshot.lanes.length,Object.keys(i.snapshot.lanes[0]).join(),i.lane,'car' in i].join('|')}),field:()=>({kind:'text',text:'ok'})};exports.pages={overview:()=>({kind:'text',text:'ok'})};exports.tools={estimate:()=>({kind:'text',text:'ok'})};"
  ).toString('base64');
  const probe2 = makeCars();
  probe2.manifest.id = 'test.probe-cars';
  probe2.files['index.cjs'] = Buffer.from(
    "exports.widgets={car:(_c,i)=>{const c=i.snapshot.cars.find(x=>x.slot===i.car);return {kind:'text',text:[i.snapshot.api,i.snapshot.cars.length,i.car,i.lane,c.number,c.colour,c.address,c.values.name,c.device.deslots,c.device.speedLimit,c.device.inPitLane].join('|')};},field:()=>({kind:'text',text:'ok'})};exports.pages={incidents:()=>({kind:'text',text:'ok'})};"
  ).toString('base64');
  try {
    for (const p of [makeCars(), probe1, probe2]) {
      store.install(p);
      await runtime.start(p.manifest.id);
    }
    const { S } = field(),
      snapshot = withValues(() => D.snapshot(S));
    const req = (plugin: string, item: string, lane: number | null) => ({
      key: [plugin, item, lane].join('/'),
      plugin,
      item,
      lane,
      settings: {},
      kind: 'widgets'
    });
    const asks = [
      req('test.probe-cars', 'car', 12),
      req('test.probe-lanes', 'pace', 3),
      req('test.probe-lanes', 'pace', 12),
      req('example.car-monitor', 'car', 38),
      req('example.car-monitor', 'field', null)
    ];
    const views = await host.render(snapshot, asks);
    assert.equal(views[asks[0].key].view.text, `2|39|12|12|13|${Cars.colourAt(Cars.APP, 12)}|13|Driver 13|2|70|false`);
    assert.equal(
      views[asks[1].key].view.text,
      '1|api,session,preview,phase,elapsedMs,track,race,lanes|8|lane,values,lapStartIndex,lapTimesMs,invalidLapIndices|3|false'
    );
    assert.match(views[asks[2].key].error, /lane/, 'an API 1 lane widget keeps its eight lanes');
    assert.equal(views[asks[3].key].error, undefined, views[asks[3].key].error);
    assert.match(D.html(views[asks[3].key].view), /Car 39/);
    assert.match(D.html(views[asks[3].key].view), /Driver 39/);
    assert.match(D.html(views[asks[4].key].view), /39 cars/);
  } finally {
    await runtime.shutdown();
  }
});

// a rule plan as the race keeps it
const snap = (plan: unknown) =>
  Rules.snapshot({ api: 1, id: 'test.digital-rules', name: 'Digital rules', version: '1.0.0', digest: 'a'.repeat(64), settings: {}, plan });

test('Rules API: a rule sees the car (lane is its old name) and the device variables', () => {
  for (const v of ['car', 'lane', 'deslots', 'resets', 'linkLost', 'inPitLane', 'speedLimit', 'throttle', 'battery', 'deviceFuel'])
    assert.doesNotThrow(() => Rules.expression({ var: v }), v);
  const car = { lane: 12, laps: [9000], blockAt: 2000, outOfFuel: true } as unknown as Record<string, unknown>,
    ctx = Rules.context(car, 9000);
  assert.equal(ctx.car, 13);
  assert.equal(ctx.lane, 13, 'lane: the same number');
  assert.equal(ctx.inPitLane, 1);
  assert.equal(ctx.speedLimit, 100);
  assert.equal(ctx.deslots, 0);
  assert.equal(ctx.throttle, null, 'no source yet');
  assert.equal(ctx.battery, null);
  assert.equal(ctx.deviceFuel, null);
  assert.equal(Rules.evaluate({ var: 'throttle' }, ctx), 0, 'null reads as 0 in an expression');
  // the race log and car control, counted only for a plan that reads them
  const events = [
    { type: 'oxigen-off-track', car: 3 },
    { type: 'oxigen-off-track', car: 3 },
    { type: 'oxigen-offline', car: 3 },
    { type: 'oxigen-battery-low', car: 3 },
    { type: 'oxigen-pit', car: 3, inPit: true },
    { type: 'oxigen-off-track', car: 4 }
  ];
  const reads = snap({ points: { op: 'add', args: [{ var: 'deslots' }, { var: 'speedLimit' }] } });
  assert.deepEqual(Rules.device(reads, car, events, 3, CC.options({ carControl: 'on' })), {
    deslots: 2,
    resets: 0,
    linkLost: 1,
    batteryWarnings: 1,
    missedLaps: 0,
    pitLaneVisits: 1,
    trackCalls: 0,
    speedLimit: 30
  });
  assert.deepEqual(
    Rules.device(snap({}), car, events, 3, CC.options({ carControl: 'on' })),
    {},
    'a plan that reads none of them: nothing counted'
  );
  assert.deepEqual(Rules.device(null, car, events, 3), {});
});

test('the speed-cap output reaches car control and the oXigen car', () => {
  const plan = { speedCap: { op: 'if', args: [{ op: 'gt', args: [{ var: 'deslots' }, 1] }, 40, 100] } };
  assert.throws(() => Rules.plan({ speedCap: { var: 'unknown' } }), /variable/);
  assert.equal(Object.hasOwn(Rules.plan({}), 'speedCap'), false, 'a plan without a cap stays as API 1 made it');
  const rules = snap(plan),
    cfg = {
      type: 'race',
      laps: 20,
      entries: [
        { lane: 0, address: 5, driverId: 'a', driverName: 'James' },
        { lane: 1, address: 2, driverId: 'b', driverName: 'Sam' }
      ],
      carControl: CC.options({ carControl: 'on' }),
      rulePlugin: rules
    };
  const r = E.createRace(cfg);
  r.start(0);
  r.cross(0, 9000);
  assert.equal(r.cars[0].pluginLaps[0].speedCap, 100, 'no deslots yet: full speed');
  r.logEvent('oxigen-off-track', 0, 10000, { id: 5 });
  r.logEvent('oxigen-off-track', 0, 12000, { id: 5 });
  r.cross(0, 18000);
  r.cross(1, 18500);
  assert.equal(r.cars[0].pluginLaps[1].speedCap, 40, 'two deslots: the rule caps car 1');
  assert.equal(r.cars[1].pluginLaps[0].speedCap, 100);
  const on = CC.options({ carControl: 'on' });
  assert.deepEqual(CC.limitOf(r.cars[0], on), { pct: 40, why: [{ src: 'rule', pct: 40 }] });
  assert.equal(CC.words(CC.limitOf(r.cars[0], on)), '40 % (race rules)');
  assert.equal(CC.limitOf(r.cars[0], CC.options({})).pct, 100, 'car control off: the cap is not applied');
  // the oXigen binding sends it to the car's controller as its own top speed
  const cmds: [number, string, number][] = [],
    logs: [string, number, Record<string, unknown>][] = [];
  const link = {
    connected: true,
    synced: true,
    on: () => () => {},
    onStatus: () => () => {},
    setState: () => true,
    carCommand: (id: number, code: string, value: number) => (cmds.push([id, code, value]), true)
  };
  const ctx = {
    eng: () => r,
    phase: () => 'running',
    flag: () => '',
    lights: () => 0,
    setup: { carControl: 'on' },
    slotIndex: (slot: number) => r.cars.findIndex((c: { lane: number }) => c.lane === slot),
    addressIndex: (a: number) => r.cars.findIndex((c: { address?: number }) => c.address === a),
    crossCar() {},
    pitEdge() {},
    trackcall() {},
    timingFault() {},
    notice() {},
    log: (kind: string, i: number, data: Record<string, unknown>) => logs.push([kind, i, data]),
    actions: {},
    now: () => 0
  };
  const b = OL.bindRace(link, ctx, () => ({}));
  b.sync();
  assert.deepEqual(cmds, [[5, 'maxSpeed', CC.speedValue(40)]]);
  assert.deepEqual(
    logs.filter(l => l[0] === 'carcontrol-limit').map(([k, i, d]) => [k, i, d.pct, d.why]),
    [['carcontrol-limit', 0, 40, ['rule']]]
  );
  b.off();
  assert.deepEqual(cmds[1], [5, 'maxSpeed', 255], 'the race is over: full speed again');
  // the cap is kept by a saved race, and a broken one is refused
  const saved = r.snapshot(19000),
    again = E.createRace(cfg);
  assert(again.restore(saved));
  assert.equal(CC.limitOf(again.cars[0], on).pct, 40);
  const broken = structuredClone(saved);
  broken.cars[0].pluginLaps[1].speedCap = 101;
  assert(!E.createRace(cfg).restore(broken));
  // the speedLimit variable is car control's limit from the race systems, without the rule's own cap
  r.cars[0].outOfFuel = true;
  assert.equal(Rules.device(snap({ speedCap: { var: 'speedLimit' } }), r.cars[0], r.events, 0, on).speedLimit, 30);
});
