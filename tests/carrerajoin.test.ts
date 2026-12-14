'use strict';
// Carrera: anyone can hop in (docs/previews/carrera-connect-and-join.html, options A). The engine takes a car that joins during a session
// (engine.ts R.join, the setup's "A car that joins during a race"), the race binding never sends an ignore mask for the driver addresses and
// adds a car on an address that is not in the race at its first crossing (carrerarace.ts, ctx.joinCar), over the cable and over Bluetooth on
// the virtual Control Unit, and a recovery checkpoint brings a car that joined back.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../renderer/engine.js');
const { createSim } = require('../renderer/carrerasim.js');
const { createLink } = require('../renderer/carreralink.js');
const CR = require('../renderer/carrerarace.js');
const B = require('../renderer/carrerable.js');

type Rec = Record<string, any>; // any: the race and the stand-ins, read back by the tests

const entry = (lane: number, name: string, address?: number) => ({
  lane,
  driverId: name ? 'd' + lane : '',
  driverName: name,
  carId: '',
  carName: '',
  ...(address ? { address } : {})
});
const race = (o: Rec = {}) =>
  E.createRace({ type: 'race', laps: 20, minLap: 500, entries: [entry(0, 'Anna', 1), entry(1, 'Ben', 2)], ...o });
// car i drives laps of ms from t, n times
function drive(r: Rec, i: number, from: number, ms: number, n: number) {
  for (let k = 1; k <= n; k++) r.cross(i, from + k * ms);
}

test('engine: a car joins the running race, its timing starts at its first crossing, it keeps the lap it joined on', () => {
  const r = race();
  r.start(0);
  drive(r, 0, 0, 5000, 4);
  drive(r, 1, 0, 5200, 3);
  const i = r.join({ lane: 4, address: 5, driverName: 'Address 5' }, 21000);
  assert.equal(i, 2);
  assert.equal(r.cars.length, 3);
  assert.deepEqual(r.cars[2].joined, { lap: 5, at: 21000 }, 'joined on the lap the leader is on');
  assert.equal(r.cars[2].added, true);
  assert.equal(r.cross(2, 21000), false, 'its first crossing starts the timing');
  assert.equal(r.cross(2, 27000), true);
  assert.deepEqual(r.cars[2].laps, [6000]);
  assert.ok(r.events.some((e: Rec) => e.type === 'joined' && e.car === 2 && e.lap === 5 && e.address === 5));
  // (races, the default) it races with its laps: behind the cars with more laps, no tag in the gap
  const st = r.standings();
  assert.deepEqual(
    st.map((x: Rec) => x.index),
    [0, 1, 2]
  );
  assert.notEqual(st[2].gap, 'NC');
  // before the start a car that hops in is one more car of the grid, without a joined lap
  const q = race();
  const k = q.join({ lane: 2, address: 3, driverName: 'Address 3' }, 10);
  assert.equal(q.cars[k].joined, undefined);
  assert.equal(q.cars[k].added, true);
  q.start(100);
  assert.equal(q.cross(k, 5100), true, 'a starter: its first crossing is a lap (no skipFirst)');
  const f = race();
  f.start(0);
  f.stop(1000);
  assert.equal(f.join({ lane: 3, address: 4 }, 2000), -1, 'a finished race takes no car');
});

test('engine: "A car that joins during a race": classified after the others, or timed and not classified', () => {
  for (const policy of ['after', 'timed']) {
    const r = race({ joinPolicy: policy, laps: 6 });
    r.start(0);
    drive(r, 0, 0, 5000, 2);
    drive(r, 1, 0, 9000, 1);
    const j = r.join({ lane: 2, address: 3, driverName: 'Address 3' }, 10000);
    r.cross(j, 10000);
    drive(r, j, 10000, 1000, 5); // (a fast car: more laps than Ben)
    assert.equal(r.cars[j].laps.length, 5);
    const st = r.standings();
    assert.equal(st[2].index, j, policy + ': behind the cars that started, though it has more laps than Ben');
    assert.equal(st[2].gap === 'NC', policy === 'timed', policy + ': NC only when it is not classified');
    // it never leads nor holds the finish: Anna and Ben finish, the race ends without the car that joined
    drive(r, 0, 10000, 5000, 4);
    drive(r, 1, 9000, 9000, 5);
    assert.equal(r.status, 'finished', policy + ': every car that started finished');
  }
  // practice: always races with its laps
  const p = race({ type: 'practice', joinPolicy: 'timed' });
  assert.equal(p.joinPolicy, 'races');
  // races (the default): its laps decide
  const r = race({ laps: 50 });
  r.start(0);
  drive(r, 1, 0, 9000, 1);
  const j = r.join({ lane: 2, address: 3 }, 10000);
  r.cross(j, 10000);
  drive(r, j, 10000, 1000, 5);
  assert.equal(r.standings()[0].index, j, 'it leads by its laps');
});

test('engine: a recovery checkpoint brings a car that joined back; a snapshot with an extra car that was not added does not fit', () => {
  const r = race();
  r.start(0);
  drive(r, 0, 0, 5000, 3);
  const j = r.join({ lane: 5, address: 6, driverName: 'Address 6' }, 15500);
  r.cross(j, 15500);
  drive(r, j, 15500, 6000, 2);
  const snap = r.snapshot(30000);
  const back = race();
  assert.equal(back.restore(snap), true);
  assert.equal(back.cars.length, 3);
  assert.equal(back.cars[2].driverName, 'Address 6');
  assert.equal(back.cars[2].address, 6);
  assert.equal(back.cars[2].lane, 5);
  assert.deepEqual(back.cars[2].joined, { lap: 4, at: 15500 });
  assert.deepEqual(back.cars[2].laps, [6000, 6000]);
  const bad = JSON.parse(JSON.stringify(snap));
  delete bad.cars[2].added;
  assert.equal(race().restore(bad), false);
});

// ---- the race binding on the virtual Control Unit: the cable and Bluetooth ----
const wait = (ms: number) => new Promise(res => setTimeout(res, ms));
async function until(f: () => boolean, ms = 20000) {
  const end = Date.now() + ms;
  while (!f()) {
    if (Date.now() > end) return false;
    await wait(5);
  }
  return true;
}
async function hopIn(transport: 'serial' | 'ble') {
  const t0 = Date.now(),
    fast = () => (Date.now() - t0) * 10; // (the CU's time 10 times as fast: laps of 3 s in 0.3 s)
  const sim = createSim({
    now: fast,
    random: () => 0.5,
    transport,
    cars: [
      { address: 1, lapMs: 3000, noise: 0 },
      { address: 3, lapMs: 3200, noise: 0 } // (the car on Home is address 1; address 3 hops in)
    ]
  });
  const port = transport === 'ble' ? B.createPort(B.fakeDevice(sim)) : sim.asPort(2),
    link = createLink();
  const r = E.createRace({ type: 'race', laps: 500, minLap: 500, entries: [entry(0, 'Anna', 1)] });
  let phase = 'ready';
  const logs: Rec[] = [],
    sent: Rec[] = [];
  const ctx = {
    eng: () => r,
    phase: () => phase,
    flag: () => r.flag || '',
    lights: () => 0,
    setup: { sessionType: 'race' },
    slotIndex: (slot: number) => r.cars.findIndex((c: Rec) => c.lane === slot),
    addressIndex: (a: number) => r.cars.findIndex((c: Rec) => c.address === a),
    joinCar: (address: number, at: number) => r.join({ lane: address - 1, address, driverName: 'Address ' + address }, at),
    crossCar: (i: number, at: number, _h: boolean, o?: Rec) => r.cross(i, at, o),
    pitEdge: () => {},
    trackcall: () => {},
    timingFault: () => {},
    notice: () => {},
    log: (kind: string, i: number, data: Rec) => logs.push({ kind, i, ...data }),
    actions: { start() {}, red() {}, pause() {} },
    now: () => performance.now()
  };
  try {
    assert.equal(await link.open(port), true, link.error);
    const send = link.send.bind(link);
    link.send = (cmd: Rec, key?: string) => {
      sent.push(cmd);
      return send(cmd, key);
    };
    const b = CR.bind(link, ctx, { tower: () => false });
    r.start(performance.now());
    phase = 'running';
    b.sync();
    assert.ok(await until(() => r.cars.length === 2 && r.cars[1].laps.length >= 3), transport + ': address 3 hopped in and is timed');
    assert.equal(r.cars[1].address, 3);
    assert.equal(r.cars[1].driverName, 'Address 3');
    assert.ok(r.cars[1].joined && r.cars[1].joined.lap >= 1);
    assert.ok(r.cars[0].laps.length >= 3, 'address 1 is timed as before');
    assert.ok(
      r.cars[1].laps.every((ms: number) => Math.abs(ms - 3200) < 1500), // (the virtual CU's clock runs 10 times as fast: a busy test machine moves its steps)
      transport + ': its laps are the CU lap times: ' + r.cars[1].laps
    );
    assert.ok(logs.some(l => l.kind === 'cu-join' && l.address === 3));
    assert.equal(sent.filter(c => c.cmd === 'mask').length, 0, transport + ': no ignore mask');
    b.off();
    assert.equal(sent.filter(c => c.cmd === 'mask').length, 0, transport + ': none when the race is left either');
  } finally {
    await link.close();
  }
}
test('the virtual Control Unit over the cable: a car on an address that is not on Home is timed and joins; no ignore mask', () =>
  hopIn('serial'));
test('the virtual Control Unit over Bluetooth (AppConnect): the same', () => hopIn('ble'));

// ---- Home's "On the track" (ontrack.ts) and the grid of a Carrera race (cars.ts) ----
const G = require('../renderer/ontrack.js');
const Cars = require('../renderer/cars.js');

test('the grid: on Carrera the six driver addresses, not the lanes; "Cars that race at once" stays a limit', () => {
  assert.equal(Cars.gridOf({ lanes: 2 }, 8, 6), 6, 'a 2-lane track races the six addresses');
  assert.equal(Cars.gridOf({ lanes: 2, cars: 4 }, 8, 6), 4, 'cars that race at once: a limit');
  assert.equal(Cars.gridOf({ lanes: 2 }, 39), 2, 'another device: the lanes as before');
  assert.equal(Cars.gridOf(null, 8, 6), 0, 'no track: no grid');
});

test('On the track: a card per seen address, prepared ones wait, the rest are chips; Start uses seen and prepared', () => {
  const seen = [
    { address: 1, online: true, lastSeenAt: 97000, firstSeenAt: 10000, laps: 4 },
    { address: 3, online: true, lastSeenAt: 99000, firstSeenAt: 60000, laps: 2 },
    { address: 5, online: true, lastSeenAt: 99900, firstSeenAt: 99000, laps: 1 },
    { address: 7, online: true, lastSeenAt: 99000, laps: 9 }
  ];
  const memory = {
    '1': { driverId: 'anna' },
    '3': { driverId: 'ben', carId: 'c2' },
    '4': { driverId: 'cleo', prepared: true },
    '6': { driverId: 'dan' }
  };
  const list = G.cards(seen, memory, 100000, new Map());
  assert.deepEqual(
    list.map((c: Rec) => [c.address, c.state, c.isNew, c.driverId]),
    [
      [1, 'on', false, 'anna'],
      [2, 'off', false, ''],
      [3, 'on', false, 'ben'],
      [4, 'waiting', false, 'cleo'],
      [5, 'on', true, ''],
      [6, 'off', false, 'dan']
    ],
    'address 5 is new (no driver, first seen a moment ago); 6 is remembered but not prepared: a chip until it shows'
  );
  assert.deepEqual(G.raceRows(list), [
    { lane: 0, address: 1, driverId: 'anna', carId: '' },
    { lane: 2, address: 3, driverId: 'ben', carId: 'c2' },
    { lane: 3, address: 4, driverId: 'cleo', carId: '' },
    { lane: 4, address: 5, driverId: '', carId: '' }
  ]);
  // Leave out: the card goes until the car crosses the line again
  const out = new Map([[3, 99500]]);
  assert.equal(G.cards(seen, memory, 100000, out)[2].state, 'off');
  assert.equal(G.cards([{ ...seen[1], lastSeenAt: 99800 }], memory, 100000, out)[2].state, 'on', 'back when it crosses again');
  // the html: cards, chips for 2 and 6, the ghost and the pace car
  const html = G.homeHtml({
    cards: list,
    drivers: [{ id: 'anna', name: 'Anna' }],
    cars: [],
    colour: () => '#3b82f6',
    roundel: (s: number) => `<i data-slot="${s}"></i>`,
    now: 100000,
    connected: true,
    device: 'Control Unit 5337 · AppConnect',
    ghost: 'on the track'
  });
  assert.match(html, /data-cu-card="5"[^>]*>[\s\S]*?New/);
  assert.match(html, /data-cu-prep="2"/);
  assert.match(html, /data-cu-prep="6"/);
  assert.match(html, /Ghost car 7 · on the track/);
  assert.match(html, /Pace car 8 · in the pit lane/);
  assert.match(html, /3 cars on the track<\/b> · 1 waiting · anyone can join during the session/);
  assert.match(html, /Races as Address 5/);
});

test('On the track: picks are remembered per address; a race keeps who drove and ends the prepared cards', () => {
  let m = G.withPick({}, 4, 'driverId', 'cleo', true);
  assert.deepEqual(m, { '4': { driverId: 'cleo', prepared: true } });
  m = G.withPick(m, 4, 'carId', 'c9');
  assert.deepEqual(m, { '4': { driverId: 'cleo', prepared: true, carId: 'c9' } });
  assert.deepEqual(G.withPick(G.withPick(m, 4, 'driverId', ''), 4, 'carId', ''), {}, 'nothing left: the address is forgotten');
  const after = G.afterStart(m, [
    { address: 1, driverId: 'anna', carId: '' },
    { address: 5, driverId: '', carId: '' }
  ]);
  assert.deepEqual(after, { '1': { driverId: 'anna' }, '4': { driverId: 'cleo', carId: 'c9' } }, 'who drove, without "prepared"');
  assert.equal(G.on(null, { sessionType: 'race' }), false, 'not without the Carrera Control Unit');
});

test('the second screens: a car that joined goes with the entries, and a viewer that has no car for it yet asks for the whole state', () => {
  const Share = require('../renderer/liveshare.js');
  const r = race();
  r.start(0);
  drive(r, 0, 0, 5000, 3);
  const j = r.join({ lane: 4, address: 5, driverName: 'Address 5' }, 15500);
  r.cross(j, 15500);
  r.cross(j, 21500);
  const ctx = {
    raceId: 'join',
    eng: r,
    now: 22000,
    phase: 'running',
    setup: { name: 'Club night', sessionType: 'race', laps: 20 },
    track: { name: 'Club track' },
    layout: { widgets: [], laneColors: [] },
    base: { personal: new Map(), track: Infinity },
    flash: new Map(),
    bestBy: new Map(),
    bestAll: Infinity,
    lanes: 6
  };
  const stat = JSON.parse(JSON.stringify(Share.packStatic(ctx)));
  assert.equal(stat.cfg.entries.length, 3);
  const { lane, address, driverName, added, joined } = stat.cfg.entries[2];
  assert.deepEqual(
    { lane, address, driverName, added, joined },
    { lane: 4, address: 5, driverName: 'Address 5', added: true, joined: { lap: 4, at: 15500 } }
  );
  const v = Share.viewer();
  v.feedStatic(stat);
  assert.equal(v.feedDynamic(JSON.parse(JSON.stringify(Share.packDynamic(ctx))), 22000), true);
  assert.deepEqual(v.engine().cars[2].laps, [6000]);
  assert.deepEqual(v.engine().cars[2].joined, { lap: 4, at: 15500 });
  // a static part from before the car joined: the dynamic part does not fit; the viewer asks for everything again, without an error
  const old = Share.viewer();
  old.feedStatic({ ...stat, cfg: { ...stat.cfg, entries: stat.cfg.entries.slice(0, 2) } });
  old.feedDynamic(JSON.parse(JSON.stringify(Share.packDynamic(ctx))), 22000);
  assert.equal(old.needsSync(), true);
});

test('the race screen: the built-in Carrera layout has a row for each car only, and a slot with no car draws nothing', () => {
  const W = require('../renderer/widgets.js');
  const LC = require('../renderer/canvas.js');
  const rowsOf = (L: Rec) =>
    [...new Set(L.widgets.filter((w: Rec) => w.type === 'name').map((w: Rec) => w.y + ':' + w.lane))].map((x: unknown) => String(x));
  // addresses 1, 3, 5 and 4: four rows from the top, in slot order (a row is its car's slot: the position column says the place)
  // (1.1.2: rows 46 apart, so the Sector Bar fits below the ghost and pace car rows)
  assert.deepEqual(rowsOf(W.defaultLayout(6, 'carrera', [0, 2, 4, 3])), ['104:0', '150:2', '196:3', '242:4']);
  assert.equal(rowsOf(W.defaultLayout(6, 'carrera')).length, 6, 'no cars given: all six, as before');
  const L = W.defaultLayout(6, 'carrera', [0, 2]);
  assert.ok(
    L.widgets.filter((w: Rec) => w.type === 'carid').length === 4,
    'two cars, and the ghost and pace car rows (they draw nothing without a car)'
  );
  const S = { carByLane: (l: number) => (l === 0 || l === 2 ? { lane: l } : null) };
  const of = (type: string, lane?: number, opt?: Rec) => ({ type, lane, ...(opt ? { opt } : {}) });
  assert.equal(LC.emptySlot(of('name', 1), S), true, 'slot 2 has no car: nothing drawn');
  assert.equal(LC.emptySlot(of('name', 2), S), false);
  assert.equal(LC.emptySlot(of('clock'), S), false, 'a widget of the race is always drawn');
  assert.equal(LC.emptySlot(of('teamname', 5, { team: 't1' }), S), false, 'a widget of one chosen team needs no car');
});

test('the setup guide: on Carrera the step after the hardware is "The cars on the track", not Controllers', () => {
  const SW = require('../renderer/setupwizard.js');
  assert.equal(SW.stepTitle('sensors', 'Controllers', 'carrera'), 'On the track'); // (the step bar's short name of "The cars on the track")
  assert.equal(SW.stepTitle('sensors', 'Controllers', 'oxigen'), 'On the track', 'oXigen too: switch the controllers on, they appear');
  assert.equal(SW.stepTitle('sensors', 'Controllers', 'none'), 'Controllers');
  assert.equal(SW.stepTitle('drivers', 'Drivers', 'carrera'), 'Drivers');
});
