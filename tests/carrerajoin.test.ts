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
async function until(f: () => boolean, ms = 6000) {
  const end = Date.now() + ms;
  while (!f()) {
    if (Date.now() > end) return false;
    await wait(5);
  }
  return true;
}
async function hopIn(transport: 'serial' | 'ble') {
  const t0 = Date.now(),
    fast = () => (Date.now() - t0) * 20; // (the CU's time 20 times as fast: laps of 3 s in 0.15 s)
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
      r.cars[1].laps.every((ms: number) => Math.abs(ms - 3200) < 600), // (the virtual CU's clock steps at 20 times the speed)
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
