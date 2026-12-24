'use strict';
// The race and the oXigen dongle (OxigenLink.bindRace, as the device's bind(ctx) in oxigenui.ts): laps to the right car with the dongle's lap time,
// the address pairing and the slot fallback, missed laps, pit edges, Track Call, the race state per phase and flag (protocol section 8), the track
// power, a lost link as a timing fault, and laps driven in a pause (held, then left out with a counter or added). A fake link and a fake race
// screen; the last test runs the real link on the virtual dongle.
const test = require('node:test');
const assert = require('node:assert/strict');
const OL = require('../renderer/oxigenlink.js');
const { createSim } = require('../renderer/oxigensim.js');
type Tx = { race: string; pit?: string; maxSpeed?: number };
type Car = { address?: number; lane: number; laps: number[]; started: boolean; last: number; pausedLap?: boolean };
type Ev = { type: string; id: number; atMs: number; laps: number; [k: string]: unknown };

function fakeLink() {
  const events = new Set<(e: Ev) => void>(),
    statuses = new Set<(on: boolean) => void>();
  let last = '';
  const link = {
    connected: true,
    synced: true,
    tx: { race: 'stop' } as Tx,
    sent: [] as Tx[],
    on(cb: (e: Ev) => void) {
      events.add(cb);
      return () => {
        events.delete(cb);
      };
    },
    onStatus(cb: (on: boolean) => void) {
      statuses.add(cb);
      return () => {
        statuses.delete(cb);
      };
    },
    setState(tx: Partial<Tx>) {
      link.tx = { ...link.tx, ...tx };
      const key = JSON.stringify(link.tx);
      if (key === last) return false;
      last = key;
      link.sent.push({ ...link.tx });
      return true;
    },
    emit(e: Partial<Ev> & { type: string; id: number }) {
      events.forEach(f => f({ atMs: 0, laps: 0, ...e }));
    },
    status(on: boolean) {
      link.connected = on;
      link.synced = on;
      statuses.forEach(f => f(on));
    }
  };
  return link;
}
// a race screen: car 0 has address 5, car 1 is on slot 1 without an address, car 2 on slot 2
function fakeRace(
  cars: Car[] = [
    { address: 5, lane: 0, laps: [], started: false, last: 0 },
    { lane: 1, laps: [], started: false, last: 0 },
    { lane: 2, laps: [], started: false, last: 0 }
  ]
) {
  const r = {
    phase: 'ready',
    flag: '',
    cars,
    minLap: 1000,
    crosses: [] as [number, number | undefined, boolean | undefined, { measuredMs?: number } | undefined][],
    pits: [] as [number, boolean, number][],
    calls: 0,
    faults: [] as [string, string][],
    notices: [] as string[],
    logs: [] as [string, number, Record<string, unknown>][],
    invalid: [] as [number, number][]
  };
  const ctx = {
    eng: () => ({ cars, setInvalid: (i: number, n: number, on: boolean) => on && r.invalid.push([i, n]) }),
    phase: () => r.phase,
    flag: () => r.flag,
    lights: () => 0,
    setup: {},
    slotIndex: (slot: number) => cars.findIndex(c => c.lane === slot),
    addressIndex: (a: number) => cars.findIndex(c => c.address === a),
    // (as the engine: the first crossing starts the timing; a lap shorter than the minimum is not counted)
    crossCar(i: number, at?: number, held?: boolean, o?: { measuredMs?: number }) {
      r.crosses.push([i, at, held, o]);
      if (r.phase !== 'running') return;
      const c = cars[i],
        t = at ?? 99999;
      if (!c.started) {
        c.started = true;
        c.last = t;
        return;
      }
      const dt = o && o.measuredMs ? o.measuredMs : t - c.last;
      if (dt < r.minLap) return;
      c.laps.push(dt);
      c.last = t;
    },
    pitEdge: (i: number, inPit: boolean, at: number) => r.pits.push([i, inPit, at]),
    trackcall: () => r.calls++,
    timingFault: (name: string, message: string) => r.faults.push([name, message]),
    notice: (text: string) => r.notices.push(text),
    log: (kind: string, i: number, data: Record<string, unknown>) => r.logs.push([kind, i, data]),
    actions: {},
    now: () => 0
  };
  return { r, ctx, cars };
}
function rig(options: Record<string, unknown> = {}, cars?: Car[]) {
  const link = fakeLink(),
    { r, ctx } = fakeRace(cars);
  const b = OL.bindRace(link, ctx, () => options);
  const go = (phase: string, flag = '') => {
    r.phase = phase;
    r.flag = flag;
    b.sync();
    return link.tx;
  };
  return { link, r, ctx, b, go };
}
const lapEv = (id: number, laps: number, atMs: number, more: Record<string, unknown> = {}) => ({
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
  raceState: 'run',
  ...more
});

test('a lap goes to the car paired with the controller (address), else to the slot of controller ID - 1, with the dongle lap time', () => {
  const { link, r, go } = rig();
  go('running');
  link.emit(lapEv(5, 1, 1000)); // controller 5 = the car with address 5 (index 0)
  link.emit(lapEv(2, 1, 1100)); // controller 2: no address 2, so slot 1 (index 1)
  link.emit(lapEv(5, 2, 6200, { lapMs: 5150 }));
  assert.deepEqual(r.crosses, [
    [0, 1000, false, { measuredMs: 5000 }],
    [1, 1100, false, { measuredMs: 5000 }],
    [0, 6200, false, { measuredMs: 5150 }]
  ]);
  assert.deepEqual(r.cars[0].laps, [5150]);
});

test('a controller paired with no car: nothing counted, said once', () => {
  const { link, r, go } = rig();
  go('running');
  link.emit(lapEv(9, 1, 1000));
  link.emit(lapEv(9, 2, 6000));
  assert.equal(r.crosses.length, 0);
  assert.equal(r.logs.filter(l => l[0] === 'oxigen-unpaired').length, 1);
  assert.equal(r.notices.length, 1);
  assert.match(r.notices[0], /controller 9.*no car/);
});

test('a lap after a controller reset has no lap time: the host clock times it, and the log says why', () => {
  const { link, r, go } = rig();
  go('running');
  link.emit(lapEv(2, 4, 3000, { lapMs: null, resetLap: true }));
  assert.deepEqual(r.crosses, [[1, 3000, false, undefined]]);
  assert.ok(r.logs.some(l => l[0] === 'oxigen-reset-lap' && l[1] === 1));
});

test('missed laps: credited, the last with the dongle lap time, the others share the rest and are marked invalid, and said', () => {
  const { link, r, go } = rig();
  go('running');
  link.emit(lapEv(3, 1, 1000)); // (starts the timing of the car on slot 2)
  link.emit(lapEv(3, 4, 17000, { step: 3, missed: 2, lapMs: null, fieldMs: 5000 }));
  assert.deepEqual(
    r.crosses.slice(1).map(c => c[3]),
    [{ measuredMs: 5500 }, { measuredMs: 5500 }, { measuredMs: 5000 }]
  );
  assert.deepEqual(r.cars[2].laps, [5500, 5500, 5000]);
  assert.deepEqual(r.invalid, [
    [2, 0],
    [2, 1]
  ]);
  assert.ok(r.logs.some(l => l[0] === 'oxigen-missed' && l[2].credited === 3));
  assert.match(r.notices[r.notices.length - 1], /controller 3: 2 laps came without a record/);
});

test('pit lane edges and the Track Call reach the race', () => {
  const { link, r, go } = rig();
  go('running');
  link.emit({ type: 'pit-in', id: 2, atMs: 400 });
  link.emit({ type: 'pit-out', id: 2, atMs: 900 });
  link.emit({ type: 'pit-in', id: 30, atMs: 950 }); // (no car)
  link.emit({ type: 'trackcall', id: 5, atMs: 1000 });
  assert.deepEqual(r.pits, [
    [1, true, 400],
    [1, false, 900]
  ]);
  assert.equal(r.calls, 1);
});

test('the race state for every phase and flag (protocol section 8), with the pit rule of the track and the speeds of the options', () => {
  const { go, ctx, link } = rig({ maxSpeed: 200, paceSpeed: 90, pit: 'exit' }); // (a pit rule and a pace left in App Settings are not read)
  let pitLaps = 'none';
  Object.assign(ctx, { pitLaps: () => pitLaps });
  const s = (phase: string, flag = '') => {
    const t = go(phase, flag);
    return [t.race, t.maxSpeed, t.pit].join(' ');
  };
  assert.equal(s('ready'), 'stop 200 none');
  assert.equal(s('countdown'), 'stop 200 none', 'STOP until the start: Start after Stop zeroes the dongle only then');
  assert.equal(s('running'), 'run 200 none');
  assert.equal(s('running', 'yellow'), 'flag 100 none', 'the pace speed: half the maximum');
  Object.assign(ctx.setup, { oxYellowPace: 45 });
  assert.equal(s('running', 'yellow'), 'flag 90 none');
  assert.equal(s('running', 'red'), 'pause 200 none');
  assert.equal(s('paused'), 'pause 200 none');
  assert.equal(s('countdown'), 'pause 200 none', 'the restart lights after a pause: no STOP, the laps stay');
  assert.equal(s('running'), 'run 200 none');
  assert.equal(s('finished'), 'stop 200 none');
  assert.equal(s('review'), 'stop 200 none');
  assert.equal(s('between'), 'stop 200 none');
  assert.equal(s('countdown'), 'stop 200 none', 'the next heat starts after a STOP again');
  // the next race is on a track with a rule of its own, and one on a track without a rule counts at the entry
  pitLaps = 'exit';
  assert.equal(s('ready'), 'stop 200 exit');
  const other = fakeRace(),
    b2 = OL.bindRace(link, other.ctx, () => ({}));
  b2.sync();
  assert.equal(link.tx.pit, 'entry');
  assert.equal(OL.stateFor('running', '', true, true), 'run');
  assert.equal(OL.stateFor('running', 'yellow', false, true), 'pause');
});

test('the frames are sent on change only; the defaults are pit entry and no speed limit', () => {
  const { link, go } = rig();
  go('ready');
  go('ready');
  go('running');
  go('running');
  assert.deepEqual(
    link.sent.map(t => t.race),
    ['stop', 'run']
  );
  assert.deepEqual(link.sent[1], { race: 'run', pit: 'entry', maxSpeed: 255 });
});

test('power(false) stops the cars where they are (pause); power(true) lets them run again', () => {
  const { link, b, go } = rig();
  go('running');
  b.power(false);
  assert.equal(link.tx.race, 'pause');
  go('running', 'yellow');
  assert.equal(link.tx.race, 'pause');
  b.power(true);
  assert.equal(link.tx.race, 'flag');
  go('ready');
  b.power(false);
  assert.equal(link.tx.race, 'stop');
});

test('a lost link during the countdown, the race or a pause is a timing fault; otherwise a notice; ready() follows the link', () => {
  for (const phase of ['countdown', 'running', 'paused']) {
    const { link, r, b, go } = rig();
    go(phase);
    assert.equal(b.ready(), true);
    link.status(false);
    assert.equal(b.ready(), false);
    assert.equal(r.faults.length, 1, phase);
    assert.equal(r.faults[0][0], 'oXigen dongle');
    assert.match(r.faults[0][1], /lost.*stop them at the track/);
  }
  const { link, r, go } = rig();
  go('ready');
  link.status(false);
  assert.equal(r.faults.length, 0);
  assert.match(r.notices[0], /not connected/);
  // connected again: the race state goes out at once
  go('paused');
  link.sent.length = 0;
  link.setState({ race: 'stop' }); // (a fresh link starts at STOP)
  link.status(true);
  assert.equal(link.tx.race, 'pause');
});

test('laps in a pause are held and, by default, left out on resume with a counter on the race screen', () => {
  const { link, r, b, go } = rig();
  go('running');
  link.emit(lapEv(2, 1, 1000));
  go('paused');
  link.emit(lapEv(2, 2, 6000));
  link.emit(lapEv(3, 1, 6100));
  assert.equal(r.crosses.length, 1, 'nothing counted in the pause');
  assert.deepEqual(b.counts(), { held: 2, dropped: 0, added: 0, missed: 0 });
  assert.match(r.notices[r.notices.length - 1], /2 laps driven while the race is paused will not be counted/);
  go('running');
  assert.equal(r.crosses.length, 1);
  assert.deepEqual(b.counts(), { held: 0, dropped: 2, added: 0, missed: 0 });
  assert.match(r.notices[r.notices.length - 1], /2 laps driven during the pause were not counted \(controller 2, 3\); 2 in this race/);
  assert.ok(r.logs.some(l => l[0] === 'oxigen-pause-laps-dropped' && l[2].laps === 2));
  // a red flag holds laps too
  go('running', 'red');
  link.emit(lapEv(2, 3, 9000));
  assert.equal(b.counts().held, 1);
  go('running');
  assert.equal(b.counts().dropped, 3);
});

test('laps in a pause added on resume when the options say so, with the dongle lap time', () => {
  const { link, r, b, go } = rig({ pauseLaps: 'count' });
  go('running');
  link.emit(lapEv(2, 1, 1000));
  go('paused');
  link.emit(lapEv(2, 2, 6000, { lapMs: 5050 }));
  go('running');
  assert.deepEqual(r.crosses[1], [1, undefined, false, { measuredMs: 5050 }]);
  assert.deepEqual(b.counts(), { held: 0, dropped: 0, added: 1, missed: 0 });
  assert.match(r.notices[r.notices.length - 1], /1 of 1 lap driven during the pause was added/);
});

test('a race that ends in the pause leaves the held laps out, and says so', () => {
  const { link, r, b, go } = rig({ pauseLaps: 'count' });
  go('running');
  go('paused');
  link.emit(lapEv(5, 3, 6000));
  go('finished');
  assert.equal(r.crosses.length, 0);
  assert.equal(b.counts().dropped, 1);
});

test('a burst of laps the dongle held through the pause: the lap now counts, the others are left out with the counter', () => {
  const { link, r, b, go } = rig();
  go('running');
  link.emit(lapEv(2, 1, 1000));
  go('paused');
  go('running');
  link.emit(lapEv(2, 4, 20000, { step: 3, missed: 2, lapMs: null, burst: true }));
  assert.deepEqual(r.crosses[1], [1, 20000, false, undefined]);
  assert.equal(r.crosses.length, 2);
  assert.deepEqual(b.counts(), { held: 0, dropped: 2, added: 0, missed: 0 });
  assert.match(r.notices[r.notices.length - 1], /controller 2: 2 laps driven during the pause were not counted/);
});

test('a lap before the start is not counted (only logged); off() stops listening and leaves the cars stopped', () => {
  const { link, r, b, go } = rig();
  go('countdown');
  link.emit(lapEv(2, 1, 500));
  assert.equal(r.crosses.length, 0);
  assert.ok(r.logs.some(l => l[0] === 'oxigen-lap-ignored'));
  go('running');
  b.off();
  assert.equal(link.tx.race, 'stop');
  link.emit(lapEv(2, 2, 6000));
  link.status(false);
  assert.equal(r.crosses.length, 0);
  assert.equal(r.faults.length, 0);
  const free = rig({ idle: 'free' });
  free.go('finished');
  free.b.off();
  assert.equal(free.link.tx.race, 'free');
});

test('controller offline, reset and a low battery are said on the race screen while racing', () => {
  const { link, r, go } = rig();
  go('running');
  link.emit({ type: 'offline', id: 2, atMs: 100 });
  link.emit({ type: 'reset', id: 2, atMs: 200 });
  link.emit({ type: 'battery-low', id: 3, atMs: 300 });
  link.emit({ type: 'battery-low', id: 3, atMs: 400 });
  assert.equal(r.notices.length, 3);
  assert.match(r.notices[0], /controller 2 sent nothing for 15 seconds/);
  assert.match(r.notices[1], /the car of controller 2 lost power/);
  assert.match(r.notices[2], /battery of controller 3 is low/);
});

test('the real link on the virtual dongle: the race runs the cars, and a lap of controller 1 reaches the car on slot 0', async () => {
  const sim = createSim({ cars: 2 }),
    port = sim.asPort(5),
    link = OL.createLink({ keepAliveMs: 0, minGapMs: 0 }),
    { r, ctx } = fakeRace([
      { lane: 0, laps: [], started: false, last: 0 },
      { lane: 1, laps: [], started: false, last: 0 }
    ]);
  try {
    assert.equal(await link.open(port), true, link.error);
    const b = OL.bindRace(link, ctx, () => ({ maxSpeed: 180 }));
    r.phase = 'countdown';
    b.sync();
    r.phase = 'running';
    b.sync();
    const end = Date.now() + 2000;
    while (sim.state !== 'run' && Date.now() < end) await new Promise(res => setTimeout(res, 5));
    assert.equal(sim.state, 'run');
    assert.equal(sim.maxSpeed, 180);
    await new Promise(res => setTimeout(res, 60));
    sim.lap(1);
    while (!r.crosses.length && Date.now() < end) await new Promise(res => setTimeout(res, 5));
    assert.equal(r.crosses.length, 1);
    assert.equal(r.crosses[0][0], 0);
    assert.ok((r.crosses[0][3]?.measuredMs || 0) > 0, 'with the dongle lap time');
    r.phase = 'paused';
    b.sync();
    while (sim.state !== 'pause' && Date.now() < end) await new Promise(res => setTimeout(res, 5));
    assert.equal(sim.state, 'pause');
    b.off();
  } finally {
    await link.close();
  }
  assert.equal(sim.state, 'stop');
});

test("the track's minimum lap time goes once to each car whose controller runs 4.15+ (command 7), on a 4.14a dongle; an older controller is named, the race drops its short laps", () => {
  const mk = (fw: Record<number, string>, minLap: number) => {
    const link = fakeLink() as ReturnType<typeof fakeLink> & Record<string, unknown>,
      { r, ctx } = fakeRace(),
      cmds: [number, string, number][] = [];
    link.version = { major: 4, minor: 14, text: '4.14' }; // (the newest published dongle, 4.14a: the letter is not sent)
    link.carCommand = (id: number, code: string, value: number) => (cmds.push([id, code, value]), true);
    link.cars = () => Object.entries(fw).map(([id, f]) => ({ id: Number(id), fwController: f }));
    const b = OL.bindRace(link, { ...ctx, minLapMs: () => minLap }, () => ({}));
    return { r, b, cmds, fw };
  };
  const a = mk({ 5: '4.16', 2: '4.15', 3: '4.14' }, 2500);
  a.b.sync();
  assert.deepEqual(a.cmds, [], 'not before the race');
  a.r.phase = 'running';
  a.b.sync();
  const mine = () => a.cmds.filter(c => c[1] === 'minLap');
  assert.deepEqual(
    mine()
      .map(c => c[0])
      .sort((x, y) => x - y),
    [2, 5],
    'the cars of the race whose controller runs 4.15 or later: 5 (4.16) and 2 (4.15), not 3 (4.14)'
  );
  assert.ok(
    mine().every(c => c[2] === 25),
    '2.5 s in tenths'
  );
  a.b.sync();
  assert.equal(mine().length, 2, 'once a race');
  assert.ok(a.r.logs.some(([k, , d]) => k === 'oxigen-minlap' && d.sent === true && d.value === 25));
  assert.equal(
    a.r.notices.filter(n => /controller 3 \(4\.14\) cannot hold a lap shorter than 2\.5 s itself.*Grid drops such a lap/.test(n)).length,
    1,
    'named once'
  );
  // a controller that has not said its version yet: decided when it does
  const b = mk({ 5: '4.16' }, 2500);
  b.r.phase = 'running';
  b.b.sync();
  assert.deepEqual(
    b.cmds.map(c => c[0]),
    [5]
  );
  b.fw[2] = '4.20';
  b.b.sync();
  assert.deepEqual(
    b.cmds.map(c => c[0]),
    [5, 2],
    'controller 2 said 4.20: sent'
  );
  // no minimum lap time: nothing (every code takes one of a car's five slots)
  const c = mk({ 5: '4.16', 2: '4.16', 3: '4.16' }, 0);
  c.r.phase = 'running';
  c.b.sync();
  assert.deepEqual(c.cmds, []);
});

test('a car that leaves the slot while the race runs is a deslot for the race (oXigen "car on track"), logged as before', () => {
  const { link, r, ctx } = rig();
  const seen: [number, number, boolean][] = [];
  const b = OL.bindRace(link, { ...ctx, deslot: (i: number, at: number, off: boolean) => seen.push([i, at, off]) }, () => ({}));
  r.phase = 'paused';
  b.sync();
  link.emit({ type: 'off-track', id: 2, atMs: 100 });
  assert.deepEqual(seen, [], 'not in a pause');
  // (race systems) back on the slot: the race hears it in any phase, for the time off in the incident ledger
  link.emit({ type: 'on-track', id: 2, atMs: 150 });
  r.phase = 'running';
  b.sync();
  link.emit({ type: 'off-track', id: 2, atMs: 200 });
  link.emit({ type: 'on-track', id: 2, atMs: 300 });
  link.emit({ type: 'off-track', id: 9, atMs: 400 });
  assert.deepEqual(
    seen,
    [
      [1, 150, false],
      [1, 200, true],
      [1, 300, false]
    ],
    'controller 2 is the car of slot 1; controller 9 is no car of the race'
  );
  assert.ok(r.logs.some(([k, i]) => k === 'oxigen-off-track' && i === 1));
});

// (performance review, finding 5) the dongle unplugged mid-race and plugged in again: the laps driven in the gap are not lost without a word
// (the trackers are kept over the reconnect, so they arrive as laps held under the red flag and are left out with the counter), and the
// reconnect does not zero the dongle (no Stop then Start: the link reopens in PAUSE, which stops the cars as STOP does)
test('a reconnect mid-race: laps driven in the gap are held and said, and the dongle is not zeroed', async () => {
  const sim = createSim({ cars: 2 }),
    port = sim.asPort(5),
    link = OL.createLink({ keepAliveMs: 0, minGapMs: 0 }),
    { r, ctx } = fakeRace([
      { lane: 0, laps: [], started: false, last: 0 },
      { lane: 1, laps: [], started: false, last: 0 }
    ]);
  const wait = (ms: number) => new Promise(res => setTimeout(res, ms));
  const until = async (f: () => boolean) => {
    const end = Date.now() + 3000;
    while (!f() && Date.now() < end) await wait(5);
    assert.ok(f(), 'timed out: ' + JSON.stringify(r.logs.map(l => l[0])));
  };
  // (unplugged: nothing the PC writes reaches the dongle, which keeps the last state it was sent)
  let unplugged = false,
    sawStop = false,
    zeroed = false,
    last = '';
  const write = sim.write;
  sim.write = (b: Uint8Array) => {
    if (unplugged) return;
    write(b);
    const s = sim.state as string;
    if (sawStop && last === 'stop' && s === 'run') zeroed = true;
    last = s;
  };
  ctx.timingFault = (name: string, message: string) => {
    r.flag = 'red'; // (race.ts: a red flag while racing)
    return r.faults.push([name, message]);
  };
  try {
    assert.equal(await link.open(port), true, link.error);
    const b = OL.bindRace(link, ctx, () => ({}));
    r.phase = 'countdown';
    b.sync();
    r.phase = 'running';
    b.sync();
    await until(() => sim.state === 'run');
    sawStop = true; // (the start was Stop then Start: from here on, that would zero the dongle)
    await wait(30);
    sim.lap(1);
    await until(() => r.crosses.length === 1);
    await wait(30);
    sim.lap(1);
    await until(() => r.crosses.length === 2);
    unplugged = true;
    await port.close();
    await until(() => r.faults.length === 1);
    for (let k = 0; k < 3; k++) {
      await wait(20);
      sim.lap(1); // (driven while the dongle is not connected)
    }
    unplugged = false;
    assert.equal(await link.open(port), true, link.error);
    await until(() => r.logs.some(l => l[0] === 'oxigen-pause-lap'));
    r.flag = ''; // (the restart)
    b.sync();
    await until(() => r.logs.some(l => l[0] === 'oxigen-pause-laps-dropped'));
    assert.equal(zeroed, false, 'the reconnect did not send Stop then Start');
    assert.equal(sim.cars[0].laps, 5, 'the dongle kept its laps');
    const dropped = r.logs.find(l => l[0] === 'oxigen-pause-laps-dropped')![2];
    assert.equal(dropped.laps, 3);
    assert.ok(
      r.notices.some(n => /3 laps driven during the pause were not counted/.test(n)),
      r.notices.join(' | ')
    );
    await wait(30);
    sim.lap(1); // (the race goes on: the next lap counts as one lap)
    await until(() => r.crosses.length === 3);
    b.off();
  } finally {
    await link.close();
  }
});
