'use strict';
// Phase 7: the ghost car (impact study §13; renderer/virtualrival.ts). Its settings from a race setup, the formats on the race clock (Beat the
// Ghost, Pacer, the smart ghost), the results and the calls; then the ghost on the devices: an oXigen controller's car at a minimum speed SlotForge
// sets (the real link on the virtual dongle), the Carrera ghost car 7 and the smart ghost under host throttle (C) with a stand-in link, and the C
// frames on the virtual Control Unit.
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../renderer/virtualrival.js');
const E = require('../renderer/engine.js');
const A = require('../renderer/audiocalls.js');
const CP = require('../renderer/carreraprotocol.js');
const CS = require('../renderer/carrerasim.js');
const CR = require('../renderer/carrerarace.js');
const OL = require('../renderer/oxigenlink.js');
const OS = require('../renderer/oxigensim.js');

type Rec = Record<string, any>; // any: what the stand-ins record, read back by the tests

const human = { lane: 0, driverId: 'd', driverName: 'Alex', carId: 'c' };
const race = (g: Rec, extra: Rec = {}) => {
  const r = E.createRace({
    type: 'practice',
    entries: [human],
    virtualRivals: [V.ghostEntry({ format: 'beat', lapMs: 8000, ...g })],
    ...extra
  });
  r.start(100);
  return r;
};
const ghostEvents = (r: Rec) => r.events.filter((e: Rec) => e.type.startsWith('ghost-')).map((e: Rec) => e.type);

test('the settings of a race setup: the formats, the kinds of race, and what drives it on each device', () => {
  const s = {
    sessionType: 'practice',
    ghost: 'smart',
    ghostLap: 9.5,
    ghostPct: 102,
    ghostId: 12,
    ghostSafe: 70,
    ghostSlot: 4,
    ghostThrottle: 9
  };
  assert.deepEqual(V.ghostOptions(s, null), { format: 'smart', lapMs: 9500, pct: 102, drive: 'virtual', id: 12, safe: 70 });
  assert.equal(V.ghostOptions(s, 'oxigen').drive, 'oxigen');
  assert.deepEqual(
    V.ghostOptions(s, 'carrera'),
    { format: 'beat', lapMs: 9500, pct: 102, drive: 'cu', id: 12, safe: 70 },
    'the ghost car 7: Grid cannot set its speed, so it is no smart ghost'
  );
  assert.equal(V.ghostOptions({ ...s, ghostCar: 'virtual' }, 'carrera').format, 'smart');
  assert.equal(V.ghostOptions({ ...s, ghostCu: 'throttle' }, 'carrera').format, 'smart');
  const t = V.ghostOptions({ ...s, ghostCu: 'throttle' }, 'carrera');
  assert.deepEqual([t.drive, t.id, t.safe], ['throttle', 4, 9], 'host throttle: the driver address and the safe throttle');
  assert.equal(V.ghostOptions({ ...s, ghostCar: 'virtual' }, 'oxigen').drive, 'virtual', 'a virtual ghost on a device');
  assert.equal(V.ghostOptions({ ...s, ghost: 'off' }, null), null);
  for (const sessionType of ['heats', 'tokens', 'shootout']) assert.equal(V.ghostOptions({ ...s, sessionType }, null), null, sessionType);
  assert.equal(V.ghostOptions({ ...s, sessionType: 'race', ofType: 'endurance' }, null), null, 'not in an endurance race');
  assert.equal(V.ghostOptions({ ...s, sessionType: 'timed' }, null).format, 'smart', 'a race by time');
  const d = V.ghostOptions({ sessionType: 'race', ghost: 'pacer', ghostLap: '' }, 'oxigen');
  assert.deepEqual([d.lapMs, d.pct, d.id, d.safe], [8000, 100, 8, 64], 'the defaults');
  assert.equal(V.cleanGhost({ safe: 500, drive: 'throttle', id: 9 }).safe, 15, 'a safe throttle is at most 15');
  assert.equal(V.cleanGhost({ drive: 'throttle', id: 9 }).id, 6);
  // the ghost as a rival: never classified, no recording or track needed
  const e = V.ghostEntry(d);
  assert.equal(e.driverId, V.GHOST_ID);
  assert.equal(e.profile.mode, 'comparison');
  assert.deepEqual(V.issues(e.profile, 'any-track'), []);
  assert.equal(V.clean({ ...e.profile, mode: 'competitor', canFinish: true }).mode, 'comparison', 'a ghost is never a competitor');
  assert.equal(V.clean({ name: 'Replay' }).ghost, undefined, 'a replay has no ghost');
});

test('Beat the Ghost on the race clock: the ghost laps at its pace, a faster lap beats it, said once per run of beaten laps', () => {
  const r = race({ format: 'beat' });
  for (const t of [7100, 14100, 23100, 30000, 36000]) r.cross(0, t);
  r.tick(40100);
  assert.deepEqual(r.cars[0].laps, [7000, 7000, 9000, 6900, 6000]);
  assert.deepEqual(r.rivals[0].laps, [8000, 8000, 8000, 8000, 8000]);
  assert.equal(r.rivals[0].ghost, true);
  assert.deepEqual(
    r.events.filter((e: Rec) => e.type === 'ghost-beaten').map((e: Rec) => [e.car, e.lapMs, e.ghostMs, e.laps]),
    [
      [0, 7000, 8000, 1],
      [0, 6900, 8000, 3]
    ]
  );
  const rows = r.displayStandings();
  assert.deepEqual(
    rows.map((x: Rec) => [x.pos, x.car.driverName]),
    [
      [1, 'Alex'],
      ['—', 'Ghost car']
    ],
    'the ghost is shown, never classified'
  );
  assert.equal(r.standings().length, 1, 'the physical standings do not have it');
  r.stop(41000);
  assert.deepEqual(ghostEvents(r), ['ghost-out', 'ghost-beaten', 'ghost-beaten', 'ghost-in']);
  const sum = r.ghostSummary();
  assert.deepEqual(sum.beaten, [{ driverId: 'd', driverName: 'Alex', laps: 4, driven: 5 }]);
  const html = V.historyHtml({ virtualRivals: V.summary(r), ghost: sum });
  assert.match(html, /<h4>Ghost car<\/h4>/);
  assert.match(html, /Beat the Ghost<\/b> · 8\.000 s a lap · Alex beat it on 4 of 5 laps/);
  assert.match(html, /<td>Ghost car<\/td><td>Ghost<\/td>/);
  assert.equal(V.summary(r)[0].ghost, true);
});

test('Pacer: the ghost laps at the set pace for the field, and nobody is said to beat it', () => {
  const r = race({ format: 'pacer', lapMs: 6000 }, { type: 'race', laps: 3, endRule: 'all' });
  r.cross(0, 5100);
  r.tick(18200);
  assert.deepEqual(r.rivals[0].laps, [6000, 6000, 6000]);
  assert.equal(r.rivals[0].done, true, 'it stops at the race distance');
  assert.equal(r.status, 'running', 'it never finishes the race');
  assert.deepEqual(ghostEvents(r), ['ghost-out']);
  assert.deepEqual(r.ghostSummary().beaten, []);
});

test('the smart ghost: its pace follows the best lap of the drivers, at most 5 % a lap, as a share of it', () => {
  assert.equal(V.smartPace(10000, null, 100), 10000, 'no best yet: the pace stays');
  assert.equal(V.smartPace(10000, 7000, 100), 9500, 'at most 5 % a lap');
  assert.equal(V.smartPace(9600, 9500, 102), 9690, 'the share of the best');
  const r = race({ format: 'smart', lapMs: 10000, pct: 100 });
  r.tick(10050);
  assert.deepEqual(r.rivals[0].laps, [], 'its first lap is 10 s: no best yet');
  r.cross(0, 7100); // (Alex: 7.0 s, faster than the ghost's 10 s)
  r.cross(0, 14100); // (7.0 s, its second lap is 9.5 s)
  r.tick(80100);
  const laps = r.rivals[0].laps;
  assert.deepEqual(laps.slice(0, 2), [10000, 9500]);
  assert.ok(
    laps.slice(1).every((t: number, k: number) => t <= laps[k] && t >= laps[k] * 0.95 - 1),
    'faster each lap, by 5 % at most: ' + laps
  );
  assert.equal(laps[laps.length - 1], 7000, 'as fast as the best lap at 100 %, never faster');
  r.cross(0, 80100); // (a slow lap)
  r.cross(0, 86900); // 6.8 s: a new best beats it
  r.cross(0, 94000); // 7.1 s: slower than the ghost
  assert.deepEqual(r.ghostSummary().beaten[0], { driverId: 'd', driverName: 'Alex', laps: 3, driven: 5 });
  assert.equal(r.events.filter((e: Rec) => e.type === 'ghost-beaten').length, 2, 'said when a run of beaten laps begins');
});

test('the speed a ghost is driven at: towards the target, at most 15 % a lap, never above its safe ceiling', () => {
  assert.equal(V.nextSpeed(40, 8000, 8000, 64), 40);
  assert.equal(V.nextSpeed(40, 10000, 8000, 64), 46, 'too slow: faster, by 15 % at most');
  assert.equal(V.nextSpeed(40, 8400, 8000, 64), 42);
  assert.equal(V.nextSpeed(40, 6000, 8000, 64), 34, 'too fast: slower');
  assert.equal(V.nextSpeed(60, 20000, 8000, 64), 64, 'never above the safe speed');
  assert.equal(V.nextSpeed(1, 1000, 8000, 64), 1, 'never below 1');
  assert.equal(V.nextSpeed(5, 9000, 8000, 15), 6, 'at least one step');
});

test('a ghost on a device: its laps come from the device, its speed follows them; it stands before the start, under red and after a deslot', () => {
  const r = race({ format: 'beat', lapMs: 8000, drive: 'oxigen', id: 8, safe: 64 });
  const notices: string[] = [];
  const hook = V.ghostHook(
    () => r,
    () => 0,
    (t: string) => notices.push(t)
  );
  assert.deepEqual([hook.drive, hook.address], ['oxigen', 8]);
  r.tick(30000);
  assert.deepEqual(r.rivals[0].laps, [], 'no laps on the race clock');
  assert.equal(hook.speed(), 38, 'it starts at 60 % of its safe speed');
  assert.equal(hook.lap(2000), null, 'its first crossing starts its clock');
  assert.deepEqual(hook.lap(12000, 10000), { lapMs: 10000, targetMs: 8000 });
  assert.equal(hook.speed(), 44, 'too slow: faster');
  assert.deepEqual(hook.lap(20500), { lapMs: 8500, targetMs: 8000 }, 'without a device time: the race clock');
  assert.deepEqual(r.rivals[0].laps, [10000, 8500]);
  hook.deslot(true);
  assert.equal(hook.speed(), 0, 'a deslot: it stands');
  assert.match(notices[0], /left the slot/);
  hook.deslot(false);
  assert.ok(hook.speed() > 0);
  r.setFlag('red', 21000);
  assert.equal(hook.speed(), 0, 'a red flag: it stands');
  r.setFlag('red', 22000);
  r.stop(23000);
  assert.equal(hook.speed(), 0, 'the race is over');
  assert.equal(hook.lap(24000, 8000), null, 'no laps after the race');
  assert.ok(ghostEvents(r).includes('ghost-deslot') && ghostEvents(r).includes('ghost-ontrack'));
  // the Carrera ghost car (7): its speed is the Control Unit's, the race only advises
  const c = race({ format: 'pacer', lapMs: 8000, drive: 'cu', level: 6 });
  const said: string[] = [];
  const h7 = V.ghostHook(
    () => c,
    () => 0,
    (t: string) => said.push(t)
  );
  assert.equal(h7.address, 7);
  for (const t of [1000, 10000, 19000, 28000, 37000, 46000, 55000]) h7.lap(t, 9000);
  assert.equal(said.length, 1, 'once, when the advice is ready (ghost speed level: no repeat every 3 laps)');
  assert.match(said[0], /level 6 laps in 9\.00 s, the target is 8\.00 s\. Program level 9 before the next session/);
  assert.equal(
    V.ghostHook(
      () => race({ drive: 'virtual' }),
      () => 0,
      () => {}
    ),
    null,
    'a virtual ghost has no hook'
  );
});

test('the Carrera ghost car 7 is raced against the laps it really drives: the median of its last five clean ones', () => {
  assert.equal(V.measuredPace([]), 0);
  assert.equal(V.measuredPace([9000]), 9000);
  assert.equal(V.measuredPace([7000, 9000, 9100, 9050, 12000, 9200]), 9100, 'the last five, one wobble changes nothing');
  const r = race({ format: 'beat', lapMs: 8000, drive: 'cu', level: 6 });
  // (car 0's laps, car by car: 8.5 s is slower than the 8 s of the setup, but faster than the ghost, which laps in 9 s)
  r.cross(0, 8500);
  assert.equal(r.cars[0].ghostBeat, undefined, 'the ghost has no lap yet: nothing to judge');
  r.ghostLap(1000);
  r.ghostLap(10000, 9000);
  assert.equal(r.ghost.pace(), 9000);
  r.cross(0, 17000);
  assert.deepEqual([r.cars[0].ghostBeat.laps, r.cars[0].ghostBeat.driven], [1, 1], '8.5 s beats the car on the track');
  r.ghostLap(17500, 7500);
  r.ghostLap(25000, 7500);
  r.ghostLap(32500, 7500);
  r.cross(0, 33500 - 8000);
  assert.equal(r.ghost.pace(), 7500, 'taught a higher level: the pace follows its laps');
  assert.equal(r.cars[0].ghostBeat.laps, 1, '8.5 s does not beat 7.5 s');
  // a lap with a flag in it is not measured
  r.setFlag('yellow', 34000);
  r.ghostLap(47500, 15000);
  assert.equal(r.ghost.pace(), 7500);
  const back = race({ format: 'beat', lapMs: 8000, drive: 'cu', level: 6 });
  assert.equal(back.restore(JSON.parse(JSON.stringify(r.snapshot(48000)))), true);
  assert.equal(back.ghost.pace(), 7500, 'crash recovery keeps it');
});

test('the calls: ghostout at the start, ghostbeaten for the driver, ghostin when it is over', () => {
  const r = race({ format: 'beat' });
  const said: [string, Rec][] = [];
  const mon = A.monitor({ calls: { ghostout: {}, ghostin: {}, ghostbeaten: {} } });
  const who = (c: Rec) => ({ driver: c.driverName, controller: '' });
  mon(r, { phase: 'running' }, (id: string, v: Rec) => said.push([id, v]), who); // (the cursor starts after what was logged before it)
  r.events.push({ type: 'ghost-out', car: -1, t: 100 });
  r.cross(0, 7100);
  mon(r, { phase: 'running' }, (id: string, v: Rec) => said.push([id, v]), who);
  r.stop(9000);
  mon(r, { phase: 'review' }, (id: string, v: Rec) => said.push([id, v]), who);
  assert.deepEqual(
    said.map(([id, v]) => [id, v.driver || '']),
    [
      ['ghostout', ''],
      ['ghostbeaten', 'Alex'],
      ['ghostin', '']
    ]
  );
});

// ---- oXigen: the real link on the virtual dongle ----
const wait = (ms: number) => new Promise(res => setTimeout(res, ms));
async function until(f: () => boolean, ms = 5000) {
  const end = Date.now() + ms;
  while (!f()) {
    if (Date.now() > end) return false;
    await wait(5);
  }
  return true;
}

test('oXigen: the ghost controller drives at the minimum speed the race sets, its laps reach the ghost, and it stops', async () => {
  const t0 = Date.now(),
    fast = () => (Date.now() - t0) * 20; // (the dongle's time 20 times as fast: laps of 8 s in 0.4 s)
  const sim = OS.createSim({
      now: fast,
      random: () => 0.5,
      cars: [
        { id: 1, lapMs: 5000, noise: 0 },
        { id: 8, lapMs: 5000, noise: 0, ghost: true }
      ]
    }),
    port = sim.asPort(2),
    link = OL.createLink({ keepAliveMs: 0, minGapMs: 0 });
  const r = E.createRace({
    type: 'practice',
    entries: [{ ...human, address: 1 }],
    virtualRivals: [V.ghostEntry({ format: 'pacer', lapMs: 8000, drive: 'oxigen', id: 8, safe: 64 })]
  });
  let phase = 'ready';
  const logs: Rec[] = [];
  const ctx = {
    eng: () => r,
    phase: () => phase,
    flag: () => r.flag || '',
    lights: () => 0,
    setup: {},
    slotIndex: (slot: number) => r.cars.findIndex((c: Rec) => c.lane === slot),
    addressIndex: (a: number) => r.cars.findIndex((c: Rec) => c.address === a),
    crossCar: (i: number, at: number) => r.cross(i, at),
    pitEdge: () => {},
    trackcall: () => {},
    timingFault: () => {},
    notice: () => {},
    log: (kind: string, i: number, data: Rec) => logs.push({ kind, i, ...data }),
    actions: {},
    now: () => performance.now(),
    ghost: V.ghostHook(
      () => r,
      () => performance.now(),
      () => {}
    )
  };
  try {
    assert.equal(await link.open(port), true, link.error);
    const b = OL.bindRace(link, ctx, () => ({}));
    assert.equal(sim.commands['8:3'], undefined, 'nothing for the ghost before the start');
    r.start(performance.now());
    phase = 'running';
    b.sync();
    assert.ok(await until(() => sim.commands['8:3'] === 19), 'minimum speed 38 (sent halved)');
    assert.ok(await until(() => sim.commands['8:2'] === 255), 'its top speed free (the next frame)');
    assert.ok(await until(() => r.rivals[0].laps.length >= 3, 8000), 'the ghost laps: ' + r.rivals[0].laps);
    b.sync();
    const speeds = logs.filter(l => l.kind === 'ghost-speed').map(l => l.speed);
    assert.equal(speeds[0], 0, 'it stands before the start (top speed 0)');
    assert.ok(
      speeds.length >= 3 && speeds.slice(1).every((s: number) => s > 0 && s <= 64),
      'its speed changed, under the safe speed: ' + speeds
    );
    assert.ok(speeds[speeds.length - 1] > 38, 'it was too slow (lap ' + r.rivals[0].laps[0] + ' ms): faster');
    assert.equal(r.cars[0].laps.length > 0, true, 'controller 1 still drives Alex');
    // a red flag: the ghost stands (minimum speed 0, top speed 0)
    r.setFlag('red', performance.now());
    b.sync();
    assert.ok(await until(() => sim.commands['8:3'] === 0 && sim.commands['8:2'] === 0), 'it stands under red');
    // the race is left: its controller drives its car again
    b.off();
    assert.ok(await until(() => sim.commands['8:2'] === 255), 'its top speed back');
  } finally {
    await link.close();
  }
});

// ---- Carrera ----
function fakeLink(version = '5339') {
  const ev = new Set<(e: Rec) => void>(),
    st = new Set<() => void>();
  const link: Rec = {
    connected: true,
    lost: false,
    gap: null,
    versionInfo: CP.versionInfo(version),
    status: { start: 0, mode: 0, fuel: [15, 15, 15, 15, 15, 15, 0, 0], pitMask: 0 },
    sent: [] as Rec[],
    on(f: (e: Rec) => void) {
      ev.add(f);
      return () => ev.delete(f);
    },
    onStatus(f: () => void) {
      st.add(f);
      return () => st.delete(f);
    },
    send(cmd: Rec) {
      CP.encode(cmd);
      link.sent.push(cmd);
      return Promise.resolve(true);
    },
    emit(e: Rec) {
      ev.forEach(f => f(e));
    }
  };
  return link;
}
const crossing = (address: number, cuMs: number, hostMs: number, lapMs: number | null) => ({
  type: 'crossing',
  address,
  car: address === 7 ? 'ghost' : address === 8 ? 'pace' : 'driver',
  sector: 1,
  cuMs,
  epoch: 0,
  hostMs,
  lapMs,
  splitMs: null,
  spansEpoch: false,
  suspect: false
});
function carreraCtx(g: Rec) {
  const r = race(g, {
    entries: [
      { ...human, address: 1 },
      { ...human, lane: 5, driverId: 'e', driverName: 'Sam' }
    ]
  });
  const o: Rec = { phase: 'running', crossed: [] as number[], logs: [] as Rec[], notices: [] as string[], t: 0 };
  o.r = r;
  o.ctx = {
    eng: () => r,
    phase: () => o.phase,
    flag: () => r.flag || '',
    lights: () => 0,
    setup: {},
    slotIndex: (slot: number) => r.cars.findIndex((c: Rec) => c.lane === slot),
    addressIndex: (a: number) => r.cars.findIndex((c: Rec) => c.address === a),
    crossCar: (i: number) => o.crossed.push(i),
    pitEdge: () => {},
    trackcall: () => {},
    timingFault: () => {},
    notice: (t: string) => o.notices.push(t),
    log: (kind: string, i: number, data: Rec) => o.logs.push({ kind, i, ...data }),
    actions: {},
    now: () => o.t,
    ghost: V.ghostHook(
      () => r,
      () => o.t,
      (t: string) => o.notices.push(t)
    )
  };
  return o;
}

test('Carrera: the ghost car 7 laps for the ghost, with the time of the Control Unit, never for a driver', () => {
  const link = fakeLink(),
    o = carreraCtx({ format: 'pacer', drive: 'cu' }),
    b = CR.bind(link, o.ctx);
  b.sync();
  link.emit(crossing(7, 1000, 1000, null));
  link.emit(crossing(7, 9500, 9500, 8500));
  link.emit(crossing(1, 9600, 9600, null));
  assert.deepEqual(o.r.rivals[0].laps, [8500], 'the ghost: the Control Unit lap time');
  assert.deepEqual(o.crossed, [0], 'address 1 is still Alex');
  assert.equal(
    link.sent.some((c: Rec) => c.cmd === 'throttle'),
    false,
    'no host throttle for the ghost car 7'
  );
  b.off();
});

test('Carrera host throttle: a C frame every beat with the throttle the race asks for, held still when it must stand, handed back on leaving', () => {
  const link = fakeLink('5339'),
    o = carreraCtx({ format: 'beat', drive: 'throttle', id: 6, safe: 10 }),
    b = CR.bind(link, o.ctx);
  const frames = () => link.sent.filter((c: Rec) => c.cmd === 'throttle').map((c: Rec) => c.slots.join(','));
  // a driver address under host throttle is the ghost, not a car of the race (Sam is on slot 5: address 6 would be his)
  link.emit(crossing(6, 1000, 1000, null));
  link.emit(crossing(6, 9000, 9000, 8000));
  assert.deepEqual(o.crossed, [], 'never a driver lap');
  assert.deepEqual(o.r.rivals[0].laps, [8000]);
  b.heartbeat();
  assert.deepEqual(frames(), [',,,,,6'], 'its throttle: 60 % of its safe 10, and a lap on target keeps it');
  link.emit(crossing(6, 19000, 19000, 10000));
  b.heartbeat();
  assert.equal(frames()[1], ',,,,,7', 'a lap too slow: more throttle');
  o.r.setFlag('red', 19500);
  b.heartbeat();
  assert.equal(frames()[2], ',,,,,0', 'held still under red');
  o.phase = 'ready';
  b.heartbeat();
  assert.equal(frames().length, 4, 'between races: one frame hands the address back at once');
  assert.equal(frames()[3], ',,,,,');
  b.heartbeat();
  assert.equal(frames().length, 4, "then nothing: the Control Unit keeps it its controller's");
  o.phase = 'running';
  b.heartbeat();
  b.off();
  assert.equal(frames()[frames().length - 1], ',,,,,', 'leaving the race hands it back at once');
  assert.equal(CP.encode(link.sent[link.sent.length - 1]), 'C000000000000' + CP.checksum('000000000000'));
  // firmware before 3.38: said once, nothing sent
  const old = fakeLink('5337'),
    p = carreraCtx({ format: 'beat', drive: 'throttle', id: 6 }),
    c = CR.bind(old, p.ctx);
  c.heartbeat();
  c.heartbeat();
  assert.equal(old.sent.filter((x: Rec) => x.cmd === 'throttle').length, 0);
  assert.equal(p.notices.filter((t: string) => /3\.38 or 3\.39/.test(t)).length, 1);
  c.off();
});

test('the C frame: built from the allow-list, refused when wrong, and the virtual Control Unit drives, holds and gives back the address', () => {
  assert.equal(
    CP.encode({ cmd: 'throttle', slots: [8, null, null, null, null, null] }),
    'C800000000000' + '8',
    'the example of the protocol'
  );
  assert.equal(
    CP.encode({ cmd: 'throttle', slots: [0, null, null, null, null, 15], lane: [false, false, false, false, false, true] }).slice(0, 13),
    'CP000000000?1'
  );
  assert.throws(() => CP.encode({ cmd: 'throttle', slots: [16, null, null, null, null, null] }));
  assert.throws(() => CP.encode({ cmd: 'throttle', slots: [1, 2] }));
  assert.equal(CP.versionInfo('5338').throttle, true);
  assert.equal(CP.versionInfo('5337').throttle, false);
  assert.equal(CP.decode('C').kind, 'ack');
  let now = 0;
  const sim = CS.createSim({
    now: () => now,
    random: () => 0.5,
    levelMs: 6000,
    cars: [
      { address: 1, lapMs: 5000, noise: 0 },
      { address: 6, lapMs: 5000, noise: 0, controller: false }
    ]
  });
  sim.start();
  const send = (slots: (number | null)[]) => sim.write('"' + CP.encode({ cmd: 'throttle', slots }) + '$');
  const laps = (a: number) => sim.crossings.filter((c: Rec) => c.address === a).length;
  const run = (ms: number, beat?: (number | null)[]) => {
    for (let t = 0; t < ms; t += 50) {
      now += 50;
      if (beat && t % 250 === 0) send(beat);
      sim.tick();
    }
  };
  run(3000);
  assert.equal(laps(6), 0, 'no controller: it stands');
  run(3100, [null, null, null, null, null, 8]); // (throttle 8: 750 ms laps)
  assert.ok(laps(6) >= 3, 'under host throttle it laps: ' + laps(6));
  assert.deepEqual(sim.host, [null, null, null, null, null, 8]);
  assert.equal(sim.violations.length, 0, 'C is on the allow-list');
  const held = laps(6);
  run(2000, [null, null, null, null, null, 0]);
  assert.equal(laps(6), held, 'held still (P)');
  run(1000);
  assert.deepEqual(sim.host, [null, null, null, null, null, null], 'the frame ran out: the address is its controller’s');
  run(2000);
  assert.equal(laps(6), held, 'and without a controller it stands');
  assert.ok(laps(1) > 0, 'address 1 drives on its controller all along');
  // the ghost car 7, programmed on the CU: it laps at its speed
  sim.programGhost(12);
  run(3000);
  assert.ok(laps(7) >= 5, 'the ghost car laps at its programmed speed: ' + laps(7));
  // a firmware without host throttle does not know C
  const old = CS.createSim({ version: '5337', cars: [] });
  old.start();
  const out: string[] = [];
  old.onData((b: Uint8Array) => out.push(CP.toText(b)));
  old.write('"' + CP.encode({ cmd: 'throttle', slots: [8, null, null, null, null, null] }) + '$');
  assert.equal(out[0], '#');
});
