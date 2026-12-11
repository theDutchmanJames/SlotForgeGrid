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
  assert.ok(r.notices.some((n: string) => /car 3 crosses the line, but no car/.test(n)));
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
  assert.equal(r.notices.filter((n: string) => /car 6 crosses the line, but no car/.test(n)).length, 1);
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

test('the race follows the CU start lights and goes at its GO', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(lightsOf), [0, 0, 1, 2, 3, 4, 5, 5, 0, 0]);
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
  assert.deepEqual(link.presses(), [2, 2], 'START twice: all red, then the count');
  for (const [from, to] of [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 0]
  ]) {
    link.emit({ type: 'start-light', from, to });
    if (to === 0) link.emit({ type: 'go' });
  }
  assert.equal(went, 1, 'the race starts at the GO');
  assert.deepEqual(shown, [0, 0, 1, 2, 3, 4, 5, 5, 0, 0]);
  assert.ok(kinds(r).includes('cu-go'));
  // all red already: one START
  link.sent.length = 0;
  link.status.start = 1;
  b.startLights(
    () => true,
    () => {}
  );
  assert.deepEqual(link.presses(), [2]);
  // counting down already: nothing is pressed
  link.sent.length = 0;
  link.status.start = 4;
  b.startLights(
    () => true,
    () => {}
  );
  assert.deepEqual(link.presses(), []);
  // a GO the race did not ask for (START twice on the CU during a race) never lets a later start skip the lights
  r.phase = 'running';
  b.sync();
  link.emit({ type: 'start-light', from: 7, to: 0 });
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
  assert.equal(late, 0);
  assert.deepEqual(link.presses(), [2, 2]);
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

test('a false start: said and logged without a car, the countdown called off', () => {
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
  assert.ok(r.notices.some((n: string) => /jump start! The Control Unit does not say which car/.test(n)));
  // the next start presses START twice again (the CU wants it after a false start)
  link.sent.length = 0;
  link.status.start = 9;
  b.startLights(
    () => true,
    () => {}
  );
  assert.deepEqual(link.presses(), [2, 2]);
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
