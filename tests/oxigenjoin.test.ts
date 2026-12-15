'use strict';
// oXigen: the controllers on the track (docs/previews/oxigen-on-the-track.html, options 1A and 2A and section 3). The race binding no longer
// drops a lap of a controller that is in no car of the race: the car joins (ctx.joinCar, shared with Carrera), counted from its first crossing
// whatever the dongle's lap total, and it gets its own settings at once; the ghost car's controller stays out. Home's "On the track"
// (ontrack.ts) shows a card per controller that is switched on, a table from 9, the ghost as a chip, and Start race takes every controller
// that is on. The virtual dongle (oxigensim.ts) switches controllers on and off.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../renderer/engine.js');
const OL = require('../renderer/oxigenlink.js');
const CC = require('../renderer/carcontrol.js');
const { createSim } = require('../renderer/oxigensim.js');
const G = require('../renderer/ontrack.js');

type Rec = Record<string, any>; // any: the race, the stand-ins and the sim, read back by the tests

const entry = (lane: number, name: string, address?: number) => ({
  lane,
  driverId: name ? 'd' + lane : '',
  driverName: name,
  carId: '',
  carName: '',
  ...(address ? { address } : {})
});
const wait = (ms: number) => new Promise(res => setTimeout(res, ms));
async function until(f: () => boolean, ms = 20000) {
  const end = Date.now() + ms;
  while (!f()) {
    if (Date.now() > end) return false;
    await wait(5);
  }
  return true;
}
// a race screen around a real engine: joinCar as race.ts does it (Car N on slot N - 1, "Controller N", the level Home keeps for it)
function screen(r: Rec, o: Rec = {}) {
  const st = { phase: 'ready', joins: [] as number[], logs: [] as Rec[], notices: [] as string[] };
  const ctx: Rec = {
    eng: () => r,
    phase: () => st.phase,
    flag: () => r.flag || '',
    lights: () => 0,
    setup: o.setup || { sessionType: 'race' },
    slotIndex: (slot: number) => r.cars.findIndex((c: Rec) => c.lane === slot),
    addressIndex: (a: number) => r.cars.findIndex((c: Rec) => c.address === a),
    joinCar: (address: number, at: number) => {
      if (o.noJoin) return -1;
      st.joins.push(address);
      return r.join({ lane: address - 1, address, driverName: 'Controller ' + address, ...(o.level ? { ccLevel: o.level } : {}) }, at);
    },
    crossCar: (i: number, at: number, _h: boolean, x?: Rec) => r.cross(i, at, x),
    minLapMs: () => o.minLapMs || 0,
    pitEdge: () => {},
    trackcall: () => {},
    timingFault: () => {},
    notice: (t: string) => st.notices.push(t),
    log: (kind: string, i: number, data: Rec) => st.logs.push({ kind, i, ...data }),
    actions: {},
    now: () => performance.now(),
    ...(o.ghost ? { ghost: o.ghost } : {})
  };
  return { st, ctx };
}

// ---- the binding with a stand-in link: what a lap or a switch-on of a controller that is not in the race does ----
function fakeLink() {
  const events = new Set<(e: Rec) => void>();
  return {
    connected: true,
    synced: true,
    tx: { race: 'stop' } as Rec,
    commands: [] as [number, string, number][],
    on(cb: (e: Rec) => void) {
      events.add(cb);
      return () => events.delete(cb);
    },
    onStatus: () => () => {},
    setState(tx: Rec) {
      Object.assign(this.tx, tx);
      return true;
    },
    carCommand(id: number, code: string, v: number) {
      this.commands.push([id, code, v]);
      return true;
    },
    emit(e: Rec) {
      events.forEach(f => f({ atMs: 0, laps: 0, step: 1, ...e }));
    }
  };
}
const lapEv = (id: number, laps: number, atMs: number, more: Rec = {}) => ({
  type: 'lap',
  id,
  laps,
  atMs,
  step: 1,
  missed: 0,
  lapMs: 5000,
  fieldMs: 5000,
  resetLap: false,
  burst: false,
  ...more
});

test('a lap of a controller that is not in the race: its car joins, and that crossing only starts its timing (no burst of laps)', () => {
  const r = E.createRace({ type: 'race', laps: 50, minLap: 500, entries: [entry(0, 'Anna', 1)] });
  const link = fakeLink(),
    { st, ctx } = screen(r),
    b = OL.bindRace(link, ctx, () => ({}), { resendMs: 0 });
  r.start(0);
  st.phase = 'running';
  b.sync();
  // controller 5 comes with a step of 7 (its total jumped from what the dongle had of it): it joins, and no lap is counted from that
  link.emit(lapEv(5, 47, 20000, { step: 7, missed: 6, lapMs: null }));
  assert.deepEqual(st.joins, [5]);
  assert.equal(r.cars.length, 2);
  assert.equal(r.cars[1].address, 5);
  assert.equal(r.cars[1].lane, 4, 'Car 5 is controller 5');
  assert.equal(r.cars[1].driverName, 'Controller 5');
  assert.deepEqual(r.cars[1].laps, [], 'its first crossing starts the timing');
  assert.ok(r.cars[1].started);
  link.emit(lapEv(5, 48, 25200, { lapMs: 5200 }));
  assert.deepEqual(r.cars[1].laps, [5200], 'then every lap counts');
  assert.ok(st.logs.some(l => l.kind === 'oxigen-join' && l.id === 5 && l.i === 1));
  assert.ok(!st.notices.some(t => /no car/.test(t)), 'nothing said about a lap without a car');
  b.off();
});

test("a controller switched on during the session joins at once; the ghost car's controller never joins", () => {
  const r = E.createRace({ type: 'race', laps: 50, minLap: 500, entries: [entry(0, 'Anna', 1)] });
  const link = fakeLink(),
    ghostLaps: number[] = [],
    ghost = { drive: 'oxigen', address: 9, lap: (at: number) => (ghostLaps.push(at), null), speed: () => 0, deslot: () => {} },
    { st, ctx } = screen(r, { ghost }),
    b = OL.bindRace(link, ctx, () => ({}), { resendMs: 0 });
  b.sync();
  link.emit({ type: 'online', id: 3, atMs: 10 });
  assert.equal(r.cars.length, 2, 'before the start: one more car of the grid');
  assert.equal(r.cars[1].joined, undefined);
  link.emit({ type: 'online', id: 9, atMs: 20 });
  r.start(100);
  st.phase = 'running';
  b.sync();
  link.emit(lapEv(9, 1, 5000));
  link.emit(lapEv(9, 2, 10000));
  assert.deepEqual(st.joins, [3], 'the ghost controller is never a car of the race');
  assert.equal(r.cars.length, 2);
  assert.equal(ghostLaps.length, 2, 'its laps go to the ghost');
  b.off();
});

test('a race that takes no car that joins (heats, Time Tokens): the lap is not counted, said once', () => {
  const r = E.createRace({ type: 'race', laps: 50, minLap: 500, entries: [entry(0, 'Anna', 1)] });
  const link = fakeLink(),
    { st, ctx } = screen(r, { noJoin: true }),
    b = OL.bindRace(link, ctx, () => ({}), { resendMs: 0 });
  r.start(0);
  st.phase = 'running';
  b.sync();
  link.emit(lapEv(7, 1, 1000));
  link.emit(lapEv(7, 2, 6000));
  assert.equal(r.cars.length, 1);
  assert.equal(st.notices.filter(t => /controller 7 .*takes no car that joins/.test(t)).length, 1);
  b.off();
});

// ---- the real link on the virtual dongle ----
async function onDongle(f: (o: Rec) => Promise<void>, o: Rec = {}) {
  const sim = createSim({ cars: o.cars || [{ id: 1, lapMs: 1600, noise: 0 }], random: () => 0.5 }),
    port = sim.asPort(5),
    link = OL.createLink({ keepAliveMs: 0, minGapMs: 0 });
  const r = E.createRace({ type: 'race', laps: 500, minLap: 500, entries: o.entries || [entry(0, 'Anna', 1)] });
  const { st, ctx } = screen(r, o);
  try {
    assert.equal(await link.open(port), true, link.error);
    const b = OL.bindRace(link, ctx, () => ({}), { resendMs: 0 });
    await f({ sim, link, r, st, b });
    b.off();
  } finally {
    await link.close();
  }
}
async function go(x: Rec) {
  x.r.start(performance.now());
  x.st.phase = 'countdown';
  x.b.sync();
  x.st.phase = 'running';
  x.b.sync();
  assert.ok(await until(() => x.sim.state === 'run', 3000), 'the dongle runs');
}

test('the virtual dongle: a controller switched on mid-race with a lap total of 25 joins and counts from its first crossing', () =>
  onDongle(async x => {
    await go(x);
    x.sim.switchOn(4, { laps: 25, lapMs: 1500, noise: 0 });
    assert.ok(await until(() => x.r.cars.length === 2, 3000), 'it joined when it was switched on');
    assert.equal(x.r.cars[1].address, 4);
    assert.equal(x.r.cars[1].driverName, 'Controller 4');
    assert.ok(await until(() => x.r.cars[1].laps.length >= 2, 15000), 'its laps count');
    assert.ok(x.r.cars[1].laps.length <= 3, 'no burst from the total of 25: ' + x.r.cars[1].laps.length);
    assert.ok(
      x.r.cars[1].laps.every((ms: number) => Math.abs(ms - 1500) < 600),
      'its laps are the dongle lap times: ' + x.r.cars[1].laps
    );
  }));

test('the virtual dongle: a controller left out at the start, off, then on again with 40 laps from practice: no burst either', () =>
  onDongle(
    async x => {
      assert.ok(await until(() => !!x.link.cars().find((c: Rec) => c.id === 3 && c.online), 3000), 'controller 3 is on before the start');
      x.sim.switchOff(3);
      await go(x);
      await wait(100);
      x.sim.switchOn(3, { laps: 40 });
      assert.ok(await until(() => x.r.cars.length === 2 && x.r.cars[1].laps.length >= 2, 15000), 'it joined at its first lap, then counts');
      assert.equal(x.r.cars[1].address, 3);
      assert.ok(x.r.cars[1].laps.length <= 3, 'no burst from the total of 40: ' + x.r.cars[1].laps.length);
    },
    {
      cars: [
        { id: 1, lapMs: 1600, noise: 0 },
        { id: 3, lapMs: 1500, noise: 0 }
      ]
    }
  ));

test('the virtual dongle: a car that joins gets its driver level, minimum lap time and brake at once, before the next update', () => {
  const kid = CC.levelEntry('kid', {});
  return onDongle(
    async x => {
      await go(x);
      await wait(200);
      const before = x.sim.txLog.length;
      x.sim.switchOn(6, { lapMs: 60000 });
      assert.ok(await until(() => x.r.cars.length === 2, 3000), 'it joined');
      // (no sync() after the join: the binding sends them itself)
      assert.ok(await until(() => x.sim.commands['6:2'] !== undefined && x.sim.commands['6:7'] !== undefined, 2000), 'sent at once');
      assert.ok(x.sim.commands['6:2'] < 255, 'its top speed is the Kid level: ' + x.sim.commands['6:2']);
      assert.ok((x.sim.minSpeedOf(6).speed || 0) > 0, 'with the Kid minimum speed');
      assert.equal(x.sim.commands['6:7'], 12, 'the minimum lap time (1.2 s)');
      assert.equal(x.sim.commands['6:5'], undefined, 'no brake of its own (the brake of every car is global)');
      assert.equal(x.sim.commands['5'], CC.speedValue(70), 'the brake of every car went out again for it');
      assert.ok(x.sim.txLog.length > before);
      assert.equal(x.r.cars[1].ccLevel.key, 'kid');
    },
    {
      level: kid,
      minLapMs: 1200,
      setup: { sessionType: 'race', carControl: 'on', ccLevels: 'on', ccBrakeAll: 70 }
    }
  );
});

// ---- Home: "On the track" (ontrack.ts) for the oXigen ----
const seen = (id: number, more: Rec = {}) => ({ address: id, online: true, lastSeenAt: 99000, laps: 0, onTrack: true, ...more });

test('Home: a card per controller that is on, New without a driver, a greyed card for one switched off; the ghost is a chip', () => {
  const list = G.cards(
    [
      seen(1, { laps: 12 }),
      seen(4, { inPit: true }),
      seen(7, { onTrack: false, batteryLow: true }),
      seen(12),
      seen(3, { online: false, lastSeenAt: 99000 - 2 * 60000 }),
      seen(20, { online: false, lastSeenAt: 99000 - 20 * 60000 })
    ],
    {
      '1': { driverId: 'anna', level: 'pro' },
      '4': { driverId: 'ben' },
      '9': { driverId: 'cleo' },
      '15': { driverId: 'dan', prepared: true }
    },
    100000,
    new Map(),
    'oxigen',
    12
  );
  assert.deepEqual(
    list.map((c: Rec) => [c.address, c.state, c.isNew]),
    [
      [1, 'on', false],
      [3, 'idle', false],
      [4, 'on', false],
      [7, 'on', true],
      [9, 'off', false],
      [15, 'waiting', false],
      [20, 'off', false]
    ],
    '12 is the ghost; 20 was switched off too long ago; 9 is remembered (a chip); 15 is prepared'
  );
  assert.deepEqual(G.raceRows(list), [
    { lane: 0, address: 1, driverId: 'anna', carId: '', level: 'pro' },
    { lane: 3, address: 4, driverId: 'ben', carId: '' },
    { lane: 6, address: 7, driverId: '', carId: '' },
    { lane: 14, address: 15, driverId: 'dan', carId: '' }
  ]);
  const html = G.homeHtml({
    cards: list,
    drivers: [
      { id: 'anna', name: 'Anna', level: 'pro' },
      { id: 'ben', name: 'Ben' },
      { id: 'cleo', name: 'Cleo' }
    ],
    cars: [],
    colour: () => '#3b82f6',
    roundel: (s: number) => `<i data-slot="${s}"></i>`,
    now: 100000,
    connected: true,
    device: 'oXigen dongle · 4.15',
    dev: 'oxigen',
    levels: CC.levelTable({}).map((l: Rec) => ({ key: l.key, name: l.name })),
    ghostId: 12,
    ghost: 'on',
    flash: new Set([4])
  });
  assert.equal((html.match(/class="cu-card /g) || []).length, 5, 'cards for 1, 3, 4, 7 and 15');
  assert.match(html, /data-cu-card="7"[^>]*>[\s\S]*?switched on · not on the track yet[\s\S]*?ot-bat low[\s\S]*?New/);
  assert.match(html, /class="cu-card on flash" data-cu-card="4"[\s\S]*?button pressed · in the pit lane/);
  assert.match(html, /class="cu-card idle" data-cu-card="3"[\s\S]*?last seen 2 min ago/);
  assert.match(html, /Ghost car · controller 12 · on/);
  assert.match(html, /data-cu-prep="9"[^>]*>Controller 9 · Cleo/);
  assert.doesNotMatch(html, /data-cu-card="12"/, 'the ghost controller is never a card');
  assert.match(html, /data-cu-k="level"[\s\S]*?<option value="pro" selected>Pro<\/option>/);
  assert.match(html, /Races as Controller 7/);
  assert.match(html, /3 controllers on<\/b> · 1 waiting · anyone can join during the session/);
  assert.doesNotMatch(html, /data-pair/, 'no Pair button');
  assert.doesNotMatch(html, /ot-table/, 'cards below 9 controllers');
});

test('Home: from 9 controllers the same list is a table, a row each', () => {
  const many = G.cards(
    Array.from({ length: 12 }, (_, k) => seen(k + 1)),
    {},
    100000,
    new Map(),
    'oxigen'
  );
  const html = G.homeHtml({
    cards: many,
    drivers: [],
    cars: [],
    colour: () => '#e5484d',
    roundel: () => '',
    now: 100000,
    connected: true,
    device: 'Virtual oXigen dongle',
    dev: 'oxigen',
    levels: [],
    flash: new Set([5])
  });
  assert.match(html, /class="ot-table"/);
  assert.equal((html.match(/data-cu-row="/g) || []).length, 12);
  assert.doesNotMatch(html, /class="cu-card /);
  assert.match(html, /<tr class="on new flash" data-cu-row="5">/);
  assert.equal(
    G.cards(
      Array.from({ length: 8 }, (_, k) => seen(k + 1)),
      {},
      100000,
      new Map(),
      'oxigen'
    ).length,
    8
  );
});

test('Home: Leave out, the level remembered with the driver and car, the word of a car without a driver', () => {
  // (oXigen: out holds the controller's lap total when it was left out; it reports all the time, so only a lap brings it back here, and
  // Home forgets it once it is switched off)
  const out = new Map([[2, 14]]);
  assert.equal(G.cards([seen(2, { laps: 14 })], {}, 100000, out, 'oxigen')[0].state, 'off', 'left out while it stands');
  assert.equal(G.cards([seen(2, { laps: 15 })], {}, 100000, out, 'oxigen')[0].state, 'on', 'back when it drives a lap');
  let m = G.withPick({}, 7, 'level', 'kid');
  assert.deepEqual(m, { '7': { level: 'kid' } });
  m = G.withPick(m, 7, 'driverId', 'eva');
  assert.deepEqual(
    G.afterStart(m, [{ address: 7, driverId: 'eva', carId: 'c1', level: 'kid' }]),
    { '7': { driverId: 'eva', carId: 'c1', level: 'kid' } },
    'driver, car and level per controller'
  );
  assert.equal(G.word('oxigen'), 'Controller');
  assert.equal(G.word('carrera'), 'Address');
});

test('oXigen races at most 20 cars on one track (Slot.it: 40 cars on 2 tracks with 2 dongles), any controller ID 1-39', () => {
  const Cars = require('../renderer/cars.js');
  // Car N is controller N: a controller with ID 35 keeps its slot, while the dongle carries at most 20 cars at once
  assert.equal(Cars.gridOf({ lanes: 2 }, 20, 39), 39, 'On the track: a slot for every controller ID');
  assert.equal(Cars.gridOf({ lanes: 2, cars: 30 }, 20, 39), 20, "a track's own number is capped at 20");
  assert.equal(Cars.gridOf({ lanes: 2, cars: 6 }, 20, 39), 6);
  assert.equal(Cars.gridOf({ lanes: 2, cars: 30 }, 20, 0), 20, 'heats: capped at 20 too');
  // what the device says about itself
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../renderer/oxigenui.ts'), 'utf8');
  assert.match(src, /cars: \(\) => 20,/, 'the device: 20 cars at most');
  assert.doesNotMatch(src, /(?:up to|Up to) 39 cars/, 'no claim of 39 cars');
  assert.match(src, /up to 20 cars/i);
});

test('the grid: on oXigen "On the track" the 39 controller IDs, not the lanes; "Cars that race at once" stays a limit', () => {
  const Cars = require('../renderer/cars.js');
  assert.equal(Cars.gridOf({ lanes: 2 }, 20, 39), 39);
  assert.equal(Cars.gridOf({ lanes: 2, cars: 6 }, 20, 39), 6);
  assert.equal(Cars.gridOf({ lanes: 2 }, 20, 0), 2, 'heats and the other sessions: the lanes as before');
  // the race screen: Digital 8 with a row for each car of the race; from 9 cars the leaderboards
  const W = require('../renderer/widgets.js');
  const rows = (L: Rec) => L.widgets.filter((w: Rec) => w.type === 'name').map((w: Rec) => w.lane);
  assert.deepEqual(rows(W.defaultLayout(39, 'oxigen', [0, 6, 11])), [0, 6, 11]);
  assert.equal(
    W.defaultLayout(
      39,
      'oxigen',
      Array.from({ length: 10 }, (_, k) => k)
    ).id,
    'digital20'
  );
  assert.equal(rows(W.defaultLayout(4, 'oxigen')).length, 8, 'no cars given: Digital 8 as before');
});
