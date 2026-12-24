'use strict';
// Phase 3 of the Carrera plan: a Carrera Control Unit races (renderer/carrerarace.ts bind, which carreraui.ts registers as the device's bind):
// a stand-in link sends the events the real one makes, a stand-in race context records what the race is told and asked.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../renderer/carreraprotocol.js');
const { bind, lightsOf, fuelWarning } = require('../renderer/carrerarace.js');

type Rec = Record<string, any>; // any: what the stand-ins record, read back by the tests

function fakeLink(version = '5339') {
  const ev = new Set<(e: Rec) => void>(),
    st = new Set<() => void>();
  const link: Rec = {
    connected: true,
    lost: false,
    gap: null,
    versionInfo: P.versionInfo(version),
    status: { start: 0, mode: 0, fuel: [15, 15, 15, 15, 15, 15, 0, 0], pitMask: 0 },
    sent: [] as { cmd: Rec; key: string }[],
    on(f: (e: Rec) => void) {
      ev.add(f);
      return () => ev.delete(f);
    },
    onStatus(f: () => void) {
      st.add(f);
      return () => st.delete(f);
    },
    send(cmd: Rec, key = '') {
      P.encode(cmd);
      link.sent.push({ cmd, key });
      return Promise.resolve(true);
    },
    emit(e: Rec) {
      ev.forEach(f => f(e));
    },
    status_(on: boolean, gap: Rec | null = null) {
      link.connected = on;
      link.lost = !on;
      link.gap = gap;
      st.forEach(f => f());
    },
    presses: () => link.sent.filter((s: Rec) => s.cmd.cmd === 'press').map((s: Rec) => s.cmd.key)
  };
  return link;
}
// three cars in slots 0-2; car 1 (slot 2) is paired with address 5
function fakeCtx() {
  const cars: Rec[] = [
    { lane: 0, address: null, done: false },
    { lane: 1, address: null, done: false },
    { lane: 2, address: 5, done: false }
  ];
  const r: Rec = {
    phase: 'ready',
    flag: 'green',
    t: 100000,
    cars,
    eng: { cars, fuel: { on: false } },
    crossed: [] as Rec[],
    pits: [] as Rec[],
    notices: [] as string[],
    logs: [] as Rec[],
    faults: [] as string[],
    calls: [] as string[]
  };
  r.ctx = {
    eng: () => r.eng,
    phase: () => r.phase,
    flag: () => r.flag,
    lights: () => 0,
    setup: {},
    slotIndex: (slot: number) => cars.findIndex(c => c.lane === slot),
    addressIndex: (a: number) => cars.findIndex(c => c.address === a),
    crossCar: (i: number, at: number, held: boolean, o?: Rec) => r.crossed.push({ i, at, held, o }),
    pitEdge: (i: number, inPit: boolean, at: number) => r.pits.push({ i, inPit, at }),
    trackcall: () => {},
    timingFault: (name: string, message: string) => r.faults.push(name + ': ' + message),
    notice: (text: string) => r.notices.push(text),
    log: (kind: string, i: number, data: Rec) => r.logs.push({ kind, i, ...data }),
    actions: {
      start: () => r.calls.push('start'),
      red: () => r.calls.push('red'),
      pause: () => r.calls.push('pause')
    },
    now: () => r.t
  };
  return r;
}
const cross = (address: number, cuMs: number, hostMs: number, lapMs: number | null, more: Rec = {}) => ({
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
  suspect: false,
  ...more
});
const kinds = (r: Rec) => r.logs.map((l: Rec) => l.kind);

test('crossings: the right car, the CU lap time as measuredMs, the CU time on the host clock', () => {
  const link = fakeLink(),
    r = fakeCtx(),
    b = bind(link, r.ctx);
  r.phase = 'running';
  b.sync();
  link.emit(cross(1, 1000, 50000, null));
  link.emit(cross(1, 6100, 55150, 5100));
  link.emit(cross(2, 7000, 56000, null)); // (address 2 → slot 1)
  link.emit(cross(5, 7200, 56200, null)); // (address 5 is paired with the car in slot 2)
  link.emit(cross(3, 7300, 56300, null)); // (slot 2's car is paired with address 5: address 3 is no car's)
  assert.deepEqual(
    r.crossed.map((c: Rec) => [c.i, c.at, c.held, c.o && c.o.measuredMs]),
    [
      [0, 50000, false, undefined],
      [0, 55100, false, 5100],
      [1, 56000, false, undefined],
      [2, 56200, false, undefined]
    ]
  );
  assert.ok(r.notices.some((n: string) => /car 3 crosses the line, but this race takes no car that joins/.test(n)));
  // a Check Lane sensor is not a lap
  link.emit({ ...cross(1, 8000, 57000, null), sector: 2, splitMs: 1900 });
  assert.equal(r.crossed.length, 4);
});

test('the ghost and the pace car are logged, not raced, unless a car has their address; an unknown address is said once', () => {
  const link = fakeLink(),
    r = fakeCtx(),
    b = bind(link, r.ctx);
  r.phase = 'running';
  b.sync();
  link.emit(cross(7, 1000, 50000, null));
  link.emit(cross(8, 1100, 50100, null));
  assert.equal(r.crossed.length, 0);
  assert.deepEqual(
    kinds(r).filter((k: string) => k === 'cu-ghost' || k === 'cu-pace'),
    ['cu-ghost', 'cu-pace']
  );
  r.cars[1].address = 7;
  link.emit(cross(7, 6000, 55000, 5000));
  assert.equal(r.crossed[0].i, 1, 'a car with address 7 races');
  r.cars.pop(); // (no car in slot 2 any more, and none with address 5)
  link.emit(cross(6, 1000, 50000, null));
  link.emit(cross(6, 6000, 55000, 5000));
  assert.equal(r.crossed.length, 1);
  assert.equal(r.notices.filter((n: string) => /car 6 crosses the line, but this race takes no car/.test(n)).length, 1);
  assert.equal(kinds(r).filter((k: string) => k === 'cu-unpaired').length, 2);
});

test('no CU lap time over a pause, a lost link or a clock reset; suspect laps are said and kept', () => {
  const link = fakeLink(),
    r = fakeCtx(),
    b = bind(link, r.ctx);
  r.phase = 'running';
  b.sync();
  link.emit(cross(1, 1000, 50000, null));
  link.emit(cross(1, 6000, 55000, 5000));
  r.phase = 'paused';
  b.sync();
  r.phase = 'running';
  b.sync();
  link.emit(cross(1, 16000, 65000, 10000));
  link.emit(cross(1, 21000, 70000, 5000));
  link.emit(cross(1, 1000, 80000, null, { epoch: 1, spansEpoch: true }));
  link.emit(cross(1, 16000, 95000, 15000, { epoch: 1, suspect: true }));
  assert.deepEqual(
    r.crossed.map((c: Rec) => c.o && c.o.measuredMs),
    [undefined, 5000, undefined, 5000, undefined, 15000]
  );
  assert.equal(r.crossed[4].at, 80000, 'a new epoch maps the CU clock again');
  assert.ok(kinds(r).includes('cu-suspect'));
  assert.ok(r.notices.some((n: string) => /far longer than its usual/.test(n)));
});

test('the pit lane: edges of the pit mask', () => {
  const link = fakeLink(),
    r = fakeCtx();
  bind(link, r.ctx);
  link.emit({ type: 'pit', address: 2, inPit: true });
  link.emit({ type: 'pit', address: 2, inPit: false });
  link.emit({ type: 'pit', address: 6, inPit: true }); // (no car)
  assert.deepEqual(
    r.pits.map((p: Rec) => [p.i, p.inPit, p.at]),
    [
      [1, true, 100000],
      [1, false, 100000]
    ]
  );
});

const flush = async (n = 20) => {
  for (let k = 0; k < n; k++) await new Promise(res => setImmediate(res));
};
const light = (link: Rec, from: number, to: number) => {
  link.status.start = to;
  link.emit({ type: 'start-light', from, to });
};

test('the race follows the CU start lights and goes at its GO, phase 7 (C8); the start walk: START, all red, =, START (C7, C12)', async () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(lightsOf), [0, 0, 1, 2, 3, 4, 5, 0, 0, 0, 0, 0]);
  const link = fakeLink(),
    r = fakeCtx(),
    b = bind(link, r.ctx);
  const shown: number[] = [];
  let went = 0;
  r.phase = 'countdown';
  b.sync();
  b.startLights(
    (n: number) => (shown.push(n), true),
    () => went++
  );
  await flush();
  assert.deepEqual(link.presses(), [2], 'one START: the second only once the light shows all red');
  light(link, 0, 1);
  await flush();
  assert.deepEqual(link.presses(), [2, 2]);
  const reset = link.sent.find((x: Rec) => x.cmd.cmd === 'reset');
  assert.deepEqual(reset.cmd, { cmd: 'reset', clear: true, best: false }, 'a fresh CU clock while armed, race ranking');
  assert.ok(link.sent.indexOf(reset) < link.sent.length - 1, 'before the second START');
  for (const [from, to] of [
    [1, 2],
    [2, 3],
    [3, 4],
    [4, 5],
    [5, 6],
    [6, 7]
  ]) {
    light(link, from, to);
    if (to === 7) link.emit({ type: 'go' });
  }
  assert.equal(went, 1, 'the race starts at the GO (phase 7)');
  assert.deepEqual(shown, [0, 0, 1, 2, 3, 4, 5, 0, 0]);
  assert.ok(kinds(r).includes('cu-go'));
  // (3A) no ignore mask after GO: every driver address is timed, so a car can hop in (addresses 3, 4 and 6 have no car here)
  assert.equal(link.sent.filter((x: Rec) => x.cmd.cmd === 'mask').length, 0, 'no ignore mask');
  // all red already: = and one START
  link.sent.length = 0;
  link.status.start = 1;
  b.startLights(
    () => true,
    () => {}
  );
  await flush();
  assert.deepEqual(link.presses(), [2]);
  // counting down already: nothing is pressed
  link.sent.length = 0;
  link.status.start = 4;
  b.startLights(
    () => true,
    () => {}
  );
  await flush();
  assert.deepEqual(link.presses(), []);
  // a GO the race did not ask for (START twice on the CU during a race) never lets a later start skip the lights
  r.phase = 'running';
  b.sync();
  light(link, 6, 7);
  link.emit({ type: 'go' });
  r.phase = 'countdown';
  b.sync();
  link.sent.length = 0;
  link.status.start = 0;
  let late = 0;
  b.startLights(
    () => true,
    () => late++
  );
  await flush();
  assert.equal(late, 0);
  assert.deepEqual(link.presses(), [2]);
  b.off();
  assert.equal(link.sent.filter((x: Rec) => x.cmd.cmd === 'mask').length, 0, 'never an ignore mask, nor one to clear');
});

test('the first start waits at all red: Go or START on the Control Unit runs the lights; a start that is called off gives the power back', async () => {
  const wait = async (o: Rec = {}) => {
    const link = fakeLink(),
      r = fakeCtx(),
      b = bind(link, r.ctx, { wait: () => true, ...o });
    r.phase = 'countdown';
    b.sync();
    b.startLights(
      () => r.phase === 'countdown',
      () => {}
    );
    await flush();
    light(link, 0, 1);
    await flush();
    return { link, r, b };
  };
  const a = await wait();
  assert.equal(a.b.waitsGo(), true);
  assert.deepEqual(a.link.presses(), [2], 'all red, and no further');
  assert.equal(a.b.act('go'), true);
  await flush();
  assert.deepEqual(a.link.presses(), [2, 2]);
  assert.equal(a.b.waitsGo(), false);
  assert.equal(a.b.act('go'), false);
  a.b.off();
  // START on the Control Unit
  const c = await wait();
  light(c.link, 1, 2);
  await new Promise(res => setTimeout(res, 300));
  assert.equal(c.b.waitsGo(), false);
  assert.deepEqual(c.link.presses(), [2], 'nothing is pressed for it');
  c.b.off();
  // called off
  const d = await wait();
  d.r.phase = 'ready';
  d.b.sync();
  await new Promise(res => setTimeout(res, 300));
  assert.deepEqual(d.link.presses(), [2, 1], 'ESC');
  d.b.off();
  // the race left
  const e = await wait();
  e.b.off();
  assert.deepEqual(e.link.presses(), [2, 1]);
  // the quick start
  const q = await wait({ wait: () => false });
  assert.deepEqual(q.link.presses(), [2, 2]);
  q.b.off();
});

test('a track without a pace car: yellow slows every car by the speed word, red holds them, PACE CAR is never pressed', async () => {
  const link = fakeLink(),
    r = fakeCtx();
  r.ctx.setup = { cuRed: 'pace' };
  const b = bind(link, r.ctx, { pace: () => false });
  r.phase = 'running';
  r.flag = 'yellow';
  b.sync();
  await flush();
  assert.deepEqual(link.presses(), []);
  assert.ok(
    link.sent.some((x: Rec) => x.cmd.cmd === 'program' && x.cmd.setting === 'speed'),
    'the speed word'
  );
  r.flag = 'green';
  b.sync();
  await flush();
  r.flag = 'red';
  b.sync();
  await flush();
  assert.deepEqual(link.presses(), [2], 'START holds every car');
  b.off();
});

test('REAL fuel alone (mode bit 2) is fuel mode too', () => {
  assert.equal(fuelWarning('cu', 2 | 4, false), '');
  assert.notEqual(fuelWarning('slotforge', 2 | 4, true), '');
});

test('C7: START again when the light does not move; C25: the pace car in before START; C12: best-lap ranking in qualifying', async () => {
  const link = fakeLink(),
    r = fakeCtx();
  r.ctx.setup = { sessionType: 'qualifying' };
  const b = bind(link, r.ctx, { startRetryMs: 20 });
  r.phase = 'running';
  r.flag = 'yellow';
  b.sync();
  await flush();
  assert.deepEqual(link.presses(), [1], 'the yellow flag: pace car out');
  r.flag = 'green';
  r.phase = 'countdown';
  link.sent.length = 0;
  b.startLights(
    () => true,
    () => {}
  );
  await flush();
  assert.deepEqual(link.presses(), [1, 2], 'the pace car in first: START is not read while it is out');
  for (let t = 0; t < 200 && link.presses().length < 3; t++) await new Promise(res => setTimeout(res, 10));
  assert.ok(link.presses().length >= 3 && link.presses()[2] === 2, 'START again: the light did not move');
  assert.ok(kinds(r).includes('cu-start-again'));
  light(link, 0, 1);
  // (a loaded machine, such as a CI runner, can take longer than a few turns of the event loop: wait for the reset itself, up to 2 s)
  const reset = () => link.sent.find((x: Rec) => x.cmd && x.cmd.cmd === 'reset');
  for (let t = 0; t < 200 && !reset(); t++) await new Promise(res => setTimeout(res, 10));
  assert.ok(reset(), 'the reset is sent once the light moves');
  assert.deepEqual(reset().cmd, { cmd: 'reset', clear: true, best: true });
  b.off();
});

test('START on the CU starts the race; its GO during the pre-race call starts it at once; ESC calls it off', () => {
  const link = fakeLink(),
    r = fakeCtx(),
    b = bind(link, r.ctx);
  link.emit({ type: 'start-light', from: 0, to: 1 });
  assert.deepEqual(r.calls, ['start']);
  link.emit({ type: 'start-light', from: 7, to: 0 });
  link.emit({ type: 'go' });
  let went = 0;
  r.phase = 'countdown';
  b.sync();
  b.startLights(
    () => true,
    () => went++
  );
  assert.equal(went, 1, 'the CU went already');
  assert.deepEqual(link.presses(), [], 'nothing pressed');
  // called off at all red on the CU
  r.calls.length = 0;
  link.status.start = 1;
  b.startLights(
    () => true,
    () => went++
  );
  link.emit({ type: 'start-light', from: 1, to: 0 });
  assert.deepEqual(r.calls, ['red'], 'the countdown is called off');
  assert.equal(went, 1);
  // a restart after a red flag, from the CU
  r.calls.length = 0;
  r.phase = 'paused';
  r.flag = 'red';
  b.sync();
  link.emit({ type: 'start-light', from: 0, to: 1 });
  assert.deepEqual(r.calls, ['red']);
});

test('a false start: said and logged without a car, the countdown called off', async () => {
  const link = fakeLink(),
    r = fakeCtx(),
    b = bind(link, r.ctx);
  let went = 0;
  r.phase = 'countdown';
  b.sync();
  b.startLights(
    () => true,
    () => went++
  );
  link.emit({ type: 'start-light', from: 4, to: 8 });
  link.emit({ type: 'false-start' });
  assert.deepEqual(r.calls, ['red']);
  assert.equal(went, 0);
  assert.ok(kinds(r).includes('cu-false-start'));
  assert.ok(r.notices.some((n: string) => /jump start! The blinking lamp of the Control Unit shows the car/.test(n)));
  // the next start walks again: START (back to all red), then the count (the CU wants it twice after a false start)
  link.sent.length = 0;
  link.status.start = 9;
  b.startLights(
    () => true,
    () => {}
  );
  await flush();
  assert.deepEqual(link.presses(), [2]);
  light(link, 9, 1);
  await flush();
  assert.deepEqual(link.presses(), [2, 2]);
  b.off();
});

test('sync: the pace car under a yellow and a red flag, a pause and the power off; finished cars light the tower once', () => {
  const link = fakeLink(),
    r = fakeCtx(),
    b = bind(link, r.ctx);
  r.phase = 'running';
  b.sync();
  assert.deepEqual(link.presses(), [], 'green: nothing');
  r.flag = 'yellow';
  b.sync();
  b.sync();
  assert.deepEqual(link.presses(), [1], 'yellow: the pace car out, once');
  r.flag = 'green';
  b.sync();
  assert.deepEqual(link.presses(), [1, 1], 'green: in again');
  r.flag = 'red';
  b.sync();
  assert.deepEqual(link.presses(), [1, 1, 1]);
  assert.ok(r.notices.some((n: string) => /stop the cars/.test(n)));
  r.flag = 'green';
  r.phase = 'paused';
  b.sync();
  assert.deepEqual(link.presses(), [1, 1, 1], 'paused: it stays out');
  r.phase = 'running';
  b.sync();
  assert.deepEqual(link.presses(), [1, 1, 1, 1]);
  b.power(false);
  assert.deepEqual(link.presses(), [1, 1, 1, 1, 1], 'power off: out');
  b.power(true);
  assert.deepEqual(link.presses(), [1, 1, 1, 1, 1, 1]);
  // not while the CU is not racing (its lights are on)
  link.status.start = 1;
  r.flag = 'yellow';
  b.sync();
  assert.equal(link.presses().length, 6);
  link.status.start = 0;
  r.flag = 'green';
  // finished: J word 7 for the car's address, once
  r.cars[0].done = true;
  r.cars[2].done = true;
  b.sync();
  b.sync();
  const words = link.sent.filter((s: Rec) => s.cmd.cmd === 'word');
  assert.deepEqual(
    words.map((w: Rec) => [w.cmd.word, w.cmd.address, w.cmd.value, w.key]),
    [
      [7, 0, 1, 'J7:1'],
      [7, 4, 1, 'J7:5']
    ]
  );
  // leaving the race takes the pace car in
  r.flag = 'yellow';
  b.sync();
  const n = link.presses().length;
  b.off();
  assert.equal(link.presses().length, n + 1);
  link.emit(cross(1, 1000, 50000, null));
  assert.equal(r.crossed.length, 0, 'nothing after off');
});

test('firmware without PC keys: nothing is pressed, the person is told to press START', () => {
  const link = fakeLink('5330'),
    r = fakeCtx(),
    b = bind(link, r.ctx);
  r.phase = 'countdown';
  b.sync();
  b.startLights(
    () => true,
    () => {}
  );
  r.phase = 'running';
  r.flag = 'red';
  b.sync();
  assert.deepEqual(link.presses(), []);
  assert.ok(r.notices.some((n: string) => /press START on the Control Unit/.test(n)));
});

test('a lost link while racing is a timing fault; while paused it is said; back again, the gap is said', () => {
  const link = fakeLink(),
    r = fakeCtx(),
    b = bind(link, r.ctx);
  assert.equal(b.ready(), true);
  r.phase = 'running';
  b.sync();
  link.status_(false);
  assert.equal(r.faults.length, 1);
  assert.match(r.faults[0], /^Carrera Control Unit: the link was lost/);
  assert.equal(b.ready(), false);
  link.status_(true, { from: 1000, to: 4500 });
  assert.ok(r.notices.some((n: string) => /without the link may have been lost/.test(n) && /3\.500 s/.test(n)));
  r.phase = 'paused';
  b.sync();
  link.status_(false);
  assert.equal(r.faults.length, 1);
  assert.ok(r.notices.some((n: string) => /Reconnect it before the race goes on/.test(n)));
});

test('the fuel source: the CU mode bits are checked before the start', () => {
  assert.equal(fuelWarning('slotforge', 0, true), '');
  assert.match(fuelWarning('slotforge', 1 | 4, false), /fuel mode of the Control Unit is on/);
  assert.match(fuelWarning('cu', 0, false), /fuel mode is off/);
  assert.match(fuelWarning('cu', 1, false), /no pit-lane adapter/);
  assert.match(fuelWarning('cu', 1 | 4, true), /SlotForge fuel is on/);
  assert.equal(fuelWarning('cu', 1 | 4, false), '');
  assert.equal(fuelWarning('cu', null, false), '');
  const link = fakeLink(),
    r = fakeCtx(),
    b = bind(link, r.ctx, { fuelSource: () => 'cu' });
  r.phase = 'countdown';
  b.sync();
  b.startLights(
    () => true,
    () => {}
  );
  assert.ok(r.notices.some((n: string) => /fuel mode is off/.test(n)));
  assert.ok(kinds(r).includes('cu-fuel-mismatch'));
});

test('repeats, crossings out of order and a full ring are said and logged, never silent', () => {
  const link = fakeLink(),
    r = fakeCtx();
  bind(link, r.ctx);
  link.emit({ type: 'duplicate', address: 2, time: 5000, sector: 1 });
  link.emit({ type: 'out-of-order', address: 3, time: 4900, sector: 1 });
  link.emit({ type: 'ring-full', hostMs: 1 });
  assert.deepEqual(kinds(r), ['cu-duplicate', 'cu-out-of-order', 'cu-ring-full']);
  assert.equal(r.notices.length, 3);
  assert.equal(r.logs[0].i, 1);
});

// ---- phase 7: the position tower and the lap display ----
const settle = async () => {
  for (let k = 0; k < 20; k++) await new Promise(res => setImmediate(res));
};
// the race's standings (engine.ts standings): the car indexes in order, each with its laps
function standings(r: Rec, order: number[], laps: number[]) {
  r.cars.forEach((c: Rec, i: number) => (c.laps = Array.from({ length: laps[i] }, () => 5000)));
  r.eng.standings = () => order.map((i, p) => ({ pos: p + 1, index: i, car: r.cars[i], gap: '' }));
}
const towerWords = (link: Rec) =>
  link.sent.filter((s: Rec) => s.cmd.cmd === 'word' && s.cmd.word !== 7).map((s: Rec) => [s.cmd.word, s.cmd.address, s.cmd.value]);

test('phase 7: the tower shows the race: the leader lap (high, then low nibble), then P1, P2… by CU address; only what changed', async () => {
  const link = fakeLink(),
    r = fakeCtx(),
    b = bind(link, r.ctx, { towerGapMs: 0 });
  standings(r, [2, 0, 1], [3, 3, 2]);
  b.sync();
  await settle();
  assert.deepEqual(towerWords(link), [], 'nothing before the race runs');
  r.phase = 'running';
  b.sync();
  await settle();
  // car 2 (paired with address 5) leads on lap 3, then slot 0 (address 1), then slot 1 (address 2); addresses are 0-based on the wire
  assert.deepEqual(towerWords(link), [
    [17, 7, 0],
    [18, 7, 3],
    [6, 4, 1],
    [6, 0, 2],
    [6, 1, 3]
  ]);
  assert.ok(
    link.sent.every((s: Rec) => s.key),
    'every tower word has its key (coalesced in the link)'
  );
  link.sent.length = 0;
  b.sync();
  await settle();
  assert.deepEqual(towerWords(link), [], 'nothing changed: nothing sent');
  // slot 0 takes the lead on lap 4: the low nibble only, then the two positions that changed, P1 first
  standings(r, [0, 2, 1], [4, 3, 3]);
  b.sync();
  await settle();
  assert.deepEqual(towerWords(link), [
    [18, 7, 4],
    [6, 0, 1],
    [6, 4, 2]
  ]);
  // lap 16: the high nibble changes too
  link.sent.length = 0;
  standings(r, [0, 2, 1], [16, 15, 15]);
  b.sync();
  await settle();
  assert.deepEqual(towerWords(link), [
    [17, 7, 1],
    [18, 7, 0]
  ]);
  // a new race (a new engine): the tower is cleared (6/0/9) before anything else
  link.sent.length = 0;
  r.eng = { cars: r.cars, fuel: { on: false }, standings: r.eng.standings };
  r.phase = 'ready';
  b.sync();
  await settle();
  assert.deepEqual(towerWords(link), [[6, 0, 9]]);
  b.off();
});

test('phase 7: the tower is an option (on by default), never sent to hardware 8, sent again after START on the CU or a reconnect', async () => {
  // switched off on the device page
  let on = false;
  const link = fakeLink(),
    r = fakeCtx(),
    b = bind(link, r.ctx, { towerGapMs: 0, tower: () => on });
  standings(r, [0, 1, 2], [2, 1, 1]);
  r.phase = 'running';
  b.sync();
  await settle();
  assert.deepEqual(towerWords(link), []);
  on = true;
  b.sync();
  await settle();
  assert.equal(towerWords(link).length, 5);
  // START on the CU clears the tower itself: everything is sent again
  link.sent.length = 0;
  link.emit({ type: 'start-light', from: 0, to: 1 });
  b.sync();
  await settle();
  assert.deepEqual(towerWords(link), [
    [17, 7, 0],
    [18, 7, 2],
    [6, 0, 1],
    [6, 1, 2],
    [6, 4, 3]
  ]);
  // a lost link and back: sent again
  link.sent.length = 0;
  link.status_(false);
  link.status_(true, { from: 1, to: 2 });
  b.sync();
  await settle();
  assert.equal(towerWords(link).length, 5);
  b.off();
  // hardware 8 ignores J words: nothing goes
  const l8 = fakeLink('8339'),
    r8 = fakeCtx(),
    b8 = bind(l8, r8.ctx, { towerGapMs: 0 });
  standings(r8, [0, 1, 2], [2, 1, 1]);
  r8.phase = 'running';
  b8.sync();
  await settle();
  assert.deepEqual(towerWords(l8), []);
  b8.off();
});

test('phase 7: the tower words go one at a time, towerGapMs apart; an unanswered word is tried again, never in a loop', async () => {
  const link = fakeLink(),
    r = fakeCtx();
  let answer = false,
    calls = 0;
  const send = link.send;
  link.send = (cmd: Rec, key = '') => {
    calls++;
    send(cmd, key);
    return Promise.resolve(answer);
  };
  const b = bind(link, r.ctx, { towerGapMs: 20 });
  standings(r, [0, 1, 2], [2, 1, 1]);
  r.phase = 'running';
  b.sync();
  await settle();
  assert.equal(calls, 1, 'one word, not answered: no loop');
  await new Promise(res => setTimeout(res, 1100));
  assert.equal(calls, 2, 'tried again after a second');
  answer = true;
  await new Promise(res => setTimeout(res, 1100));
  const n = calls;
  assert.ok(n >= 3 && n <= 7, 'then one word every 20 ms until the tower is right: ' + n);
  b.off();
});

test('phase 7: the Control Unit page has the tower option, on by default, and the race binds with it', () => {
  const { code } = require('./source.cjs');
  const ui = code('renderer/carreraui.ts');
  assert.match(ui, /tower: true, \.\.\.\(settings\(\)\.cuOptions/);
  assert.match(ui, /tower: \(\) => options\(\)\.tower !== false/);
  assert.match(ui, /id="cu-tower"/);
});

// (C14) with SlotForge connected START neither refills the tanks nor resets the clock [FW §3.1]: J6091 before START does. A restart after a red
// flag runs the CU's lights (the old soft restart is gone) and keeps the fuel; a new race fills the tanks
test('C14: a red-flag restart with the CU fuel runs the CU lights and keeps the fuel; J6091 fills the tanks at a new race or every start', async () => {
  const { createSim } = require('../renderer/carrerasim.js');
  for (const fill of ['new', 'every']) {
    let now = 0;
    const sim = createSim({ now: () => now, random: () => 0.5, mode: 5, cars: [{ address: 1, lapMs: 1000, noise: 0 }] });
    sim.start();
    const run = (ms: number) => {
      for (let t = 0; t < ms; t += 25) {
        now += 25;
        sim.tick();
      }
    };
    const link = fakeLink();
    Object.defineProperty(link, 'status', { get: () => ({ ...sim.state, mode: 5 }) });
    link.send = (cmd: Rec, key = '') => {
      link.sent.push({ cmd, key });
      sim.write('"' + P.encode(cmd) + '$');
      if (cmd.cmd === 'press') run(250); // (the real link spaces the keys 250 ms apart: carreralink.ts)
      return Promise.resolve(true);
    };
    const r = fakeCtx(),
      b = bind(link, r.ctx, { fuelSource: () => 'cu', fill: () => fill });
    run(6000);
    const drained = sim.state.fuel[0];
    assert.ok(drained < 14, 'car 1 used fuel: ' + drained);
    link.emit({ type: 'go' }); // (the race went once: the next start is a restart)
    r.phase = 'paused';
    r.flag = 'red';
    b.sync();
    await flush();
    run(200);
    assert.equal(sim.state.paceCar, true, 'the red flag puts the pace car out');
    r.phase = 'countdown';
    b.sync();
    const before = sim.state.fuel[0];
    b.startLights(
      () => true,
      () => {}
    );
    for (let k = 0; k < 40 && sim.state.sm !== 'count'; k++) {
      run(100);
      link.status_(true);
      await flush();
    }
    assert.equal(sim.state.paceCar, false, 'the pace car went in before START');
    assert.equal(sim.state.sm, 'count', 'the CU counts down');
    const filled = link.sent.some((x: Rec) => x.cmd.cmd === 'word' && x.cmd.word === 6 && x.cmd.value === 9);
    assert.equal(filled, fill === 'every', 'J6091 only when every start fills');
    assert.ok(
      fill === 'every' ? sim.state.fuel[0] === 14 : sim.state.fuel[0] <= before,
      fill === 'every' ? 'refilled' : 'no tank was refilled'
    );
    b.off();
  }
});

// (performance review, finding 4) a CU clock that runs slow or fast: the host time of a crossing follows the drift (the offset's rate is
// fitted), it does not fall seconds behind over an hour as the least offset of the whole epoch did
test('a drifting CU clock: the host time of each crossing stays within 50 ms of the true time over an hour', () => {
  for (const rate of [-0.0024, -0.0005, 0, 0.0024]) {
    const link = fakeLink(),
      r = fakeCtx(),
      b = bind(link, r.ctx);
    r.phase = 'running';
    b.sync();
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    let worst = 0;
    for (let t = 1000; t < 3600000; t += 5000 + Math.floor(rnd() * 400)) {
      const cuMs = Math.round(t * (1 + rate)),
        hostMs = t + 5 + Math.floor(rnd() * 40); // (the poll: 5-45 ms after the true crossing)
      link.emit(cross(1, cuMs, hostMs, null));
      const at = r.crossed[r.crossed.length - 1].at;
      if (t > 60000) worst = Math.max(worst, Math.abs(at - t));
    }
    assert.ok(worst <= 50, `CU at ${rate * 1e6} ppm: the host time was up to ${worst.toFixed(0)} ms off`);
  }
});

test('hostClock: never later than the arrival, one bucket gives the window minimum', () => {
  const { hostClock } = require('../renderer/carrerarace.js');
  const h = hostClock();
  assert.equal(h(0, 1050, 1000), 1050);
  assert.equal(h(0, 2030, 2000), 2030); // (offset 50 → 2050, but never later than its arrival 2030)
  assert.equal(h(0, 3100, 3000), 3030); // (offset 30 now)
});

// ---- the Carrera features of the firmware study (C1, C2, C11, C15, C20, C21, C27, the pit limiter) ----
test('C20: the jump-start card names the car from the lamp and applies the rule (5 s added)', async () => {
  const link = fakeLink(),
    r = fakeCtx();
  r.ctx.setup = { cuJumpRule: 'time', cuJumpSecs: 5 };
  const added: number[][] = [];
  r.eng.addTime = (i: number, ms: number) => (added.push([i, ms]), true);
  r.cars.forEach((c: Rec, k: number) => (c.driverName = ['Ann', 'Bob', 'Cas'][k]));
  const b = bind(link, r.ctx);
  r.phase = 'countdown';
  b.sync();
  assert.equal(b.card(), '', 'no card before a jump start');
  link.emit({ type: 'start-light', from: 4, to: 8 });
  link.emit({ type: 'false-start' });
  const html = b.card();
  assert.match(html, /Jump start/);
  assert.match(html, /data-cu-jump="1"[^>]*>L1 · Ann/);
  assert.match(html, /data-cu-jump="5"[^>]*>L3 · Cas/, 'address 5 (paired) blinks L3');
  assert.match(html, /5 s added/);
  assert.equal(b.jumpPick(5), true);
  assert.deepEqual(added, [[2, 5000]]);
  assert.equal(b.card(), '', 'the card closes');
  assert.ok(r.logs.some((l: Rec) => l.kind === 'cu-false-starter' && l.address === 5 && l.lamp === 3));
  b.off();
});

test('C1: host throttle holds a held Service Stop, a retired car and a Time Token car without time; red "hold" holds all six', async () => {
  const link = fakeLink('5339'),
    r = fakeCtx();
  r.ctx.setup = { cuHold: 'on' };
  r.ctx.tokenState = (i: number) => (i === 1 ? 'out' : 'running');
  r.cars[0].pitHold = true;
  const b = bind(link, r.ctx);
  r.phase = 'running';
  b.sync();
  b.heartbeat();
  const frames = () => link.sent.filter((x: Rec) => x.cmd.cmd === 'throttle').map((x: Rec) => x.cmd.slots);
  assert.deepEqual(frames().at(-1), [0, 0, null, null, null, null], 'addresses 1 (Service Stop) and 2 (time is up) held');
  assert.equal(r.cars[0].dev.held, 'Service Stop');
  assert.equal(r.cars[1].dev.held, 'time is up');
  r.cars[0].pitHold = false;
  r.ctx.tokenState = () => 'running';
  b.heartbeat();
  assert.deepEqual(frames().at(-1), [null, null, null, null, null, null], 'nothing held any more: handed back at once');
  const n = frames().length;
  b.heartbeat();
  assert.equal(frames().length, n, 'then quiet');
  r.ctx.setup.cuRed = 'hold';
  r.flag = 'red';
  b.sync();
  b.heartbeat();
  assert.deepEqual(frames().at(-1), [0, 0, 0, 0, 0, 0], 'red: all six held');
  assert.deepEqual(link.presses(), [], 'no pace car under a held red');
  b.off();
  assert.deepEqual(frames().at(-1), [null, null, null, null, null, null], 'leaving the race hands every car back');
  // firmware below 3.38: said once, nothing sent
  const old = fakeLink('5337'),
    r2 = fakeCtx();
  r2.ctx.setup = { cuHold: 'on' };
  const b2 = bind(old, r2.ctx);
  b2.heartbeat();
  b2.heartbeat();
  assert.equal(r2.notices.filter((t: string) => /holding cars needs host throttle/.test(t)).length, 1);
  b2.off();
});

test('C11: the START hold under red (behind CU_POWER_OFF): START holds at all red; resume by ESC goes at once', async () => {
  const link = fakeLink(),
    r = fakeCtx();
  r.ctx.setup = { cuRed: 'start', cuResume: 'esc' };
  const b = bind(link, r.ctx);
  r.phase = 'running';
  b.sync();
  r.flag = 'red';
  r.phase = 'paused';
  b.sync();
  await flush();
  assert.deepEqual(link.presses(), [2], 'START: every car held, no pace car');
  light(link, 0, 1);
  assert.deepEqual(r.calls, [], 'its own START is not START pressed on the CU');
  let went = 0;
  r.phase = 'countdown';
  b.sync();
  b.startLights(
    () => true,
    () => went++
  );
  await flush();
  assert.deepEqual(link.presses(), [2, 1], 'resume: ESC');
  assert.equal(went, 1, 'the race goes at once');
  b.off();
});

test('C11: the START hold after a pause (resume by ESC): Resume presses ESC, the cars go at once', async () => {
  const link = fakeLink(),
    r = fakeCtx();
  r.ctx.setup = { cuRed: 'start', cuResume: 'esc' };
  const b = bind(link, r.ctx);
  r.phase = 'running';
  b.sync();
  r.phase = 'paused';
  b.sync();
  await flush();
  assert.deepEqual(link.presses(), [2], 'START: every car held at all red');
  light(link, 0, 1);
  assert.equal(b.resumeLights(), false, 'ESC needs no lights: the race goes on at once');
  r.phase = 'running';
  b.sync();
  await flush();
  assert.deepEqual(link.presses(), [2, 1], 'Resume: ESC gives the power back');
  assert.ok(r.logs.some((l: Rec) => l.kind === 'cu-start-hold' && l.on === false && l.how === 'esc'));
  light(link, 1, 0);
  b.sync();
  await flush();
  assert.deepEqual(link.presses(), [2, 1], 'nothing more');
  b.off();
});

test('C11: the START hold, resumed by START: Resume and a red flag lifted with "Start immediately" run the CU lights first; the race goes at its GO', async () => {
  for (const how of ['pause', 'red']) {
    const link = fakeLink(),
      r = fakeCtx();
    r.ctx.setup = { cuRed: 'start', restartAfterRed: 'resume' };
    const b = bind(link, r.ctx);
    r.phase = 'running';
    b.sync();
    if (how === 'red') r.flag = 'red';
    r.phase = 'paused';
    b.sync();
    await flush();
    assert.deepEqual(link.presses(), [2], how + ': START holds every car');
    light(link, 0, 1);
    assert.equal(b.resumeLights(), true, how + ': going on needs the CU lights (race.ts restartCountdown)');
    // the race counts down on the CU's lights (race.ts runLights → startLights)
    r.phase = 'countdown';
    b.sync();
    let went = 0;
    b.startLights(
      () => true,
      () => went++
    );
    await flush();
    assert.deepEqual(link.presses(), [2, 2], how + ': START runs the lights');
    assert.equal(b.resumeLights(), false, 'the hold is over');
    assert.equal(went, 0, how + ': the race waits for the GO');
    for (const [from, to] of [
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 7]
    ])
      light(link, from, to);
    link.emit({ type: 'go' });
    assert.equal(went, 1, how + ': the race goes at the GO');
    r.flag = '';
    r.phase = 'running';
    b.sync();
    await flush();
    assert.deepEqual(link.presses(), [2, 2], how + ': nothing more pressed');
    b.off();
  }
});

test('C11: the START hold is never left on while the race runs: a race that goes on without the lights presses START', async () => {
  const link = fakeLink(),
    r = fakeCtx();
  r.ctx.setup = { cuRed: 'start' };
  const b = bind(link, r.ctx);
  r.phase = 'running';
  b.sync();
  r.phase = 'paused';
  b.sync();
  await flush();
  light(link, 0, 1);
  r.phase = 'running';
  b.sync();
  await flush();
  assert.deepEqual(link.presses(), [2, 2], 'START again: the CU runs its lights');
  assert.ok(r.notices.some((t: string) => /runs its start lights/.test(t)));
  b.off();
});

test('C21: slow-downs by the speed word: VSC under yellow, a dry car, a finished car; never during the lights; restored at the end', async () => {
  const link = fakeLink(),
    r = fakeCtx();
  r.ctx.setup = { cuSlow: 'on' };
  r.cars[0].carreraSpeed = 13;
  const b = bind(link, r.ctx);
  r.phase = 'running';
  b.sync();
  const words = () => link.sent.filter((x: Rec) => x.cmd.cmd === 'program').map((x: Rec) => [x.cmd.address + 1, x.cmd.value]);
  assert.deepEqual(words(), [], 'green: nothing');
  r.flag = 'yellow';
  b.sync();
  assert.deepEqual(link.presses(), [], 'VSC instead of the pace car');
  assert.deepEqual(
    words(),
    [
      [1, 11],
      [2, 13],
      [5, 13]
    ],
    'every car one level below its own (review FS12): 13 (level 9) → 11, 15 (level 10) → 13'
  );
  b.sync();
  assert.equal(words().length, 3, 'coalesced: written once');
  r.flag = 'green';
  r.cars[1].done = true;
  b.sync();
  assert.deepEqual(
    words().slice(3),
    [
      [1, 13],
      [2, 2],
      [5, 15]
    ],
    'back to their own speed; the finished car to level 2'
  );
  // the lights are on: nothing is written
  link.status.start = 1;
  r.flag = 'yellow';
  b.sync();
  assert.equal(words().length, 6);
  link.status.start = 0;
  r.flag = 'green';
  b.sync();
  b.off();
  assert.deepEqual(words().at(-1), [2, 15], 'restored when the race is left');
  assert.ok(r.logs.some((l: Rec) => l.kind === 'cu-slow'));
});

test('C21: with "Reprogram the speed during a race" off no speed word is written: rain, worn tyres, a failure, damage, the virtual Safety Car', async () => {
  for (const cuSlow of ['off', 'on']) {
    const link = fakeLink(),
      r = fakeCtx();
    r.ctx.setup = { cuSlow, carControl: 'on' };
    let scOut = false;
    Object.assign(r.eng, {
      weather: { hinder: true },
      wxState: 'wet',
      tyrewear: {},
      failures: { list: [] },
      scState: () => ({ out: scOut, cuMode: 'vsc' })
    });
    r.cars[0].twLife = 5;
    r.cars[1].fail = { k: 3, name: 'Engine', lap: 0, does: 'limp' };
    Object.assign(r.cars[2], { dmgLvl: 1, dmgCap: { level: 1, steps: 1, speed: null, brake: null, name: 'Heavy' } });
    const b = bind(link, r.ctx);
    r.phase = 'running';
    b.sync();
    r.flag = 'yellow';
    scOut = true;
    b.sync();
    await flush();
    const words = link.sent.filter((x: Rec) => x.cmd.cmd === 'program');
    if (cuSlow === 'off') {
      assert.deepEqual(words, [], 'off: no speed word during the race');
      assert.deepEqual(link.presses(), [1], 'off: the Safety Car is the PACE CAR key');
    } else {
      assert.ok(words.length >= 3, 'on: rain, tyres, the failure and damage write speed words');
      assert.deepEqual(link.presses(), [], 'on: the virtual Safety Car, no pace car');
    }
    b.off();
  }
});

test('C2, C15: the fuel strategy on the car: drop per lap, laps left, the box call, an empty tank said once', async () => {
  const link = fakeLink(),
    r = fakeCtx();
  link.status.mode = 5;
  r.eng.lapLimit = 40;
  const b = bind(link, r.ctx, { fuelSource: () => 'cu' });
  r.phase = 'running';
  b.sync();
  const fuel = (f: number) => {
    link.status.fuel = [f, 14, 14, 14, 14, 14, 0, 0];
    link.emit({ type: 'fuel', fuel: link.status.fuel.slice() });
  };
  const laps = r.cars[0];
  laps.laps = [];
  r.ctx.crossCar = (i: number) => {
    r.cars[i].laps.push(5000);
    return true;
  };
  for (let k = 0; k < 6; k++) {
    fuel(12 - k);
    link.emit(cross(1, 1000 + k * 5000, 50000 + k * 5000, k ? 5000 : null));
  }
  const s = b.fuelOf(1);
  assert.equal(s.drop, 1);
  assert.equal(s.lapsLeft, 7);
  assert.equal(s.box, 'ok');
  assert.equal(r.cars[0].dev.lapsLeft, 7);
  fuel(3);
  link.emit(cross(1, 40000, 89000, 5000));
  assert.equal(b.fuelOf(1).box, 'now');
  assert.ok(r.logs.some((l: Rec) => l.kind === 'cu-box' && l.box === 'now'));
  fuel(0);
  fuel(0);
  assert.equal(r.notices.filter((t: string) => /car 1 ran dry/.test(t)).length, 1);
  assert.equal(r.cars[0].dev.box, 'empty');
  b.off();
});

test('SlotForge fuel with the fuel mode of the Control Unit on: a car it ran dry is still named (its laps are dropped); off: nothing', () => {
  for (const mode of [5, 4]) {
    const link = fakeLink(),
      r = fakeCtx();
    link.status.mode = mode;
    const b = bind(link, r.ctx, { fuelSource: () => 'slotforge' });
    r.phase = 'running';
    b.sync();
    for (let k = 0; k < 2; k++) link.emit({ type: 'fuel', fuel: [0, 9, 9, 9, 9, 9, 0, 0] });
    assert.equal(
      r.notices.filter((t: string) => /car 1 ran dry on the Control Unit's own fuel.*does not count its laps/.test(t)).length,
      mode & 1,
      'mode ' + mode
    );
    b.off();
  }
});

test('C27: a fuel-switch flicker is not a warning; a mode that stays 250 ms is', async () => {
  const link = fakeLink(),
    r = fakeCtx();
  const b = bind(link, r.ctx, { fuelSource: () => 'cu' });
  link.status.mode = 0;
  link.emit({ type: 'mode', mode: 0 });
  link.status.mode = 5;
  link.emit({ type: 'mode', mode: 5 });
  await new Promise(res => setTimeout(res, 300));
  assert.equal(r.notices.filter((t: string) => /fuel mode is off/.test(t)).length, 0, 'the flicker passed');
  link.status.mode = 0;
  link.emit({ type: 'mode', mode: 0 });
  await new Promise(res => setTimeout(res, 300));
  assert.equal(r.notices.filter((t: string) => /fuel mode is off/.test(t)).length, 1);
  b.off();
});

test('the pit limiter (behind CU_PIT_LIMITER): SlotForge drives the car through the pit lane, then hands it back', async () => {
  const link = fakeLink(),
    r = fakeCtx();
  r.ctx.setup = { cuPitLimit: 'on', cuPitSpeed: 4, cuPitMs: 1000 };
  const b = bind(link, r.ctx);
  r.phase = 'running';
  b.sync();
  link.emit({ type: 'pit', address: 2, inPit: true });
  const frames = () => link.sent.filter((x: Rec) => x.cmd.cmd === 'throttle').map((x: Rec) => x.cmd.slots);
  assert.deepEqual(frames().at(-1), [null, 4, null, null, null, null]);
  assert.equal(r.cars[1].dev.limiter, true);
  r.t += 1500;
  b.heartbeat();
  assert.deepEqual(frames().at(-1), [null, null, null, null, null, null], 'handed back');
  b.off();
});
