'use strict';
// SlotForge Grid: where the Carrera Control Unit (CU) and a race can fight, on the binding (renderer/carrerarace.ts) and the virtual CU: a car held for its
// pit work is refuelled by the CU meanwhile; the pace car's state follows the track (a crossing by address 8), so PACE CAR, a toggle, is never
// pressed the wrong way; a race paused by START on the CU goes on with the CU's lights; a jump start in those lights has its card; no speed word
// reaches the CU between Grid's START and its start phase; a pass through the pit lane that lasts one status frame is still a pass.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../renderer/carreraprotocol.js');
const CS = require('../renderer/carrerasim.js');
const RE = require('../renderer/engine.js');
const PR = require('../renderer/penaltyrules.js');
const DF = require('../renderer/devicefields.js');
const { bind } = require('../renderer/carrerarace.js');
type Rec = Record<string, any>; // any: the stand-ins of the race and the link, read by name

function rig(setup: Rec = {}, o: { fuel?: 'cu' | 'slotforge'; retry?: number; tokens?: boolean } = {}) {
  const ev = new Set<(e: Rec) => void>(),
    sent: Rec[] = [];
  const link: Rec = {
    connected: true,
    lost: false,
    gap: null,
    versionInfo: P.versionInfo('5339'),
    status: { start: 0, mode: 5, fuel: [9, 9, 9, 9, 9, 9, 0, 0], pitMask: 0 },
    on: (f: (e: Rec) => void) => (ev.add(f), () => ev.delete(f)),
    onStatus: () => () => {},
    send: (cmd: Rec) => (P.encode(cmd), sent.push(cmd), Promise.resolve(true))
  };
  const R: Rec = RE.createRace({
    type: 'race',
    laps: 50,
    deviceLaps: true,
    device: 'carrera',
    penalty: RE.penaltyConfig({ name: 'P', ruleMode: 'custom', rules: [] }),
    pr: PR.options({ penalty: { name: 'P' }, setup, device: 'carrera' }),
    entries: [0, 1].map(i => ({ lane: i, driverName: 'AB'[i] }))
  });
  const r: Rec = { t: 100000, phase: '', flag: null, notices: [] as string[], acts: [] as string[], logs: [] as Rec[] };
  const ctx: Rec = {
    eng: () => R,
    phase: () => r.phase || R.status,
    flag: () => r.flag ?? R.flag,
    lights: () => 0,
    setup,
    ...(o.tokens ? { tokenState: () => 'running' } : {}),
    slotIndex: (s: number) => R.cars.findIndex((c: Rec) => c.lane === s),
    addressIndex: () => -1,
    crossCar: (i: number, at: number, _h: boolean, x?: Rec) => R.cross(i, at, x),
    pitEdge: (i: number, on: boolean, at: number) => {
      R.ledgerPit(i, on, at);
      if (on) R.block(i, at, true);
      else R.unblock(i, at);
    },
    pitStand: () => {},
    trackcall() {},
    timingFault() {},
    notice: (t: string) => r.notices.push(t),
    log: (kind: string, i: number, d: Rec) => (r.logs.push({ kind, i, ...d }), R.logEvent(kind, i, r.t, d)),
    actions: {
      start: () => r.acts.push('start'),
      pause: () => {
        r.acts.push('pause');
        if (r.phase !== 'paused') r.phase = 'paused';
      },
      red: () => {
        r.acts.push('red');
        r.phase = 'paused';
      }
    },
    now: () => r.t
  };
  const b = bind(link, ctx, { fuelSource: () => o.fuel || 'cu', tower: () => false, startRetryMs: o.retry ?? 1500 });
  const emit = (e: Rec) => ev.forEach(f => f(e));
  let cu = 0;
  return {
    b,
    ctx,
    link,
    R,
    r,
    sent,
    emit,
    flush: () => new Promise(res => setTimeout(res, 5)),
    presses: () => sent.filter(c => c.cmd === 'press').map(c => c.key),
    frames: () => sent.filter(c => c.cmd === 'throttle'),
    words: () => sent.filter(c => c.cmd === 'program'),
    light(from: number, to: number) {
      link.status.start = to;
      emit({ type: 'start-light', from, to });
    },
    /** address a crosses the line now */
    cross(address: number) {
      cu = r.t - 50000;
      emit({ type: 'crossing', address, car: address === 7 ? 'ghost' : address === 8 ? 'pace' : 'driver', sector: 1, cuMs: cu, epoch: 0, hostMs: r.t, lapMs: null, splitMs: null, spansEpoch: false, suspect: false }); // prettier-ignore
    },
    start() {
      R.start(r.t);
      b.sync();
    }
  };
}

test('a car held for its pit work is refuelled by the Control Unit meanwhile: the lane button as pressed, in the pit lane, until its tank is full', () => {
  const x = rig({ cuHold: 'on' });
  x.start();
  const last = () => x.frames().at(-1)!;
  x.R.cars[0].holds = { repair: { at: 0 } };
  x.b.heartbeat();
  assert.deepEqual([last().slots[0], (last().lane || [])[0] || false], [0, false], 'held on the track: the button is not pressed');
  x.link.status.pitMask = 1;
  x.b.heartbeat();
  assert.deepEqual([last().slots[0], last().lane[0]], [0, true], 'held in the pit lane: throttle 0 and the button');
  assert.equal(last().lane[1], false);
  assert.match(P.encode(last()), /^CP1/, 'the frame: held, with the lane button');
  x.link.status.fuel[0] = 14; // (the gauge says full from 13/14 on: a moment more)
  x.b.heartbeat();
  assert.equal(last().lane[0], true);
  x.r.t += 800;
  x.b.heartbeat();
  assert.deepEqual([last().slots[0], last().lane], [0, undefined], 'full: still held, the button let go');
  delete x.R.cars[0].holds;
  x.b.heartbeat();
  assert.deepEqual(last().slots, [null, null, null, null, null, null], 'the hold is over: its own controller');
  // a retired car, and a race on Grid's fuel: never
  x.R.cars[1].retired = true;
  x.link.status.pitMask = 2;
  x.b.heartbeat();
  assert.deepEqual([last().slots[1], last().lane], [0, undefined]);
  x.b.off();
  const g = rig({ cuHold: 'on' }, { fuel: 'slotforge' });
  g.start();
  g.R.cars[0].holds = { repair: { at: 0 } };
  g.link.status.pitMask = 1;
  g.b.heartbeat();
  assert.equal(g.frames().at(-1)!.lane, undefined);
  g.b.off();
});

test('the same on the virtual Control Unit: the tank fills while the car is held', () => {
  let now = 0;
  const sim = CS.createSim({ now: () => now, random: () => 0.5, mode: 5, cars: [{ address: 1, lapMs: 1000, noise: 0 }] });
  sim.start();
  const run = (ms: number, each: () => void = () => {}) => {
    for (let k = 0; k < ms; k += 25) {
      now += 25;
      if (k % 250 === 0) each();
      sim.tick();
    }
  };
  run(30000);
  const low = sim.state.fuel[0];
  assert.ok(low < 12, 'used: ' + low);
  const x = rig({ cuHold: 'on' });
  x.start();
  x.R.cars[0].holds = { stopgo: { at: 0 } };
  Object.defineProperty(x.link, 'status', { get: () => ({ start: 0, mode: 5, fuel: sim.state.fuel, pitMask: sim.state.pitMask }) });
  const beat = () => {
    x.b.heartbeat();
    sim.write(P.frame(x.frames().at(-1)));
  };
  sim.pit(1, true);
  run(9000, beat);
  assert.equal(sim.state.fuel[0], 14, 'full at the end of the hold');
  x.b.off();
});

test('PACE CAR pressed on the Control Unit: a crossing by address 8 says the pace car is out, and Grid’s next press means what it does', async () => {
  const x = rig({ cuSlow: 'off' });
  x.start();
  x.cross(8);
  await x.flush();
  assert.equal(x.b.paceOut(), true, 'the track corrected it');
  assert.match(DF.paceRow(x.R, ['id', 'fuel']).cells.fuel, /Out/, 'its row on the leaderboard too');
  assert.ok(x.r.notices.some((t: string) => /the pace car is on the track/.test(t)));
  x.b.sync();
  await x.flush();
  assert.deepEqual(x.presses(), [], 'a person put it out: Grid leaves it');
  x.R.setFlag('yellow', x.r.t);
  x.b.sync();
  await x.flush();
  assert.deepEqual(x.presses(), [], 'yellow wants it out: it is (a press would have taken it in)');
  x.R.setFlag('yellow', x.r.t);
  x.b.sync();
  await x.flush();
  assert.deepEqual(x.presses(), [1], 'green: it goes in');
  assert.equal(x.b.paceOut(), false);
  // on its way to the pit lane it crosses once more: that is no pace car that is out
  x.r.t += 6000;
  x.cross(8);
  assert.equal(x.b.paceOut(), false);
  x.r.t += 9000;
  x.cross(8);
  assert.equal(x.b.paceOut(), true, 'a second pass: it is');
  x.b.off();
});

test('taken in on the Control Unit under a yellow: it does not come round any more, and green does not send it out', async () => {
  const x = rig();
  x.start();
  x.R.setFlag('yellow', x.r.t);
  x.b.sync();
  await x.flush();
  assert.deepEqual(x.presses(), [1]);
  for (let k = 0; k < 3; k++) {
    x.r.t += 9000;
    x.cross(8);
    x.b.sync();
  }
  x.r.t += 20000; // (two laps without it)
  x.b.sync();
  assert.equal(x.b.paceOut(), true, 'not sure yet');
  x.r.t += 6000;
  x.b.sync();
  assert.equal(x.b.paceOut(), false);
  x.R.setFlag('yellow', x.r.t);
  x.b.sync();
  await x.flush();
  assert.deepEqual(x.presses(), [1], 'green: no press, it is in already');
  x.b.off();
});

test('a save takes the pace car in: Grid sends it out again while the race wants it, and says so once', async () => {
  const x = rig();
  x.start();
  x.R.setFlag('yellow', x.r.t);
  x.b.sync();
  await x.flush();
  x.emit({ type: 'save', address: 1, setting: 'speed' });
  assert.equal(x.b.paceOut(), false);
  x.b.sync();
  await x.flush();
  assert.deepEqual(x.presses(), [1, 1]);
  assert.equal(x.b.paceOut(), true);
  assert.deepEqual(
    x.r.logs.filter((l: Rec) => l.kind === 'cu-pace-car').map((l: Rec) => [l.out, l.why || '']),
    [
      [true, ''],
      [false, 'save'],
      [true, 'again']
    ]
  );
  x.b.off();
});

test('red by the START hold while the pace car is out: the pace car goes in first (START is not read while it is out), and a START that was missed goes again', async () => {
  const x = rig({ cuRed: 'start' });
  x.start();
  x.R.setFlag('yellow', x.r.t);
  x.b.sync();
  await x.flush();
  assert.deepEqual(x.presses(), [1]);
  x.R.setFlag('red', x.r.t);
  x.b.sync();
  await x.flush();
  assert.deepEqual(x.presses(), [1, 1, 2], 'PACE CAR in, then START');
  x.r.t += 1600;
  x.b.sync();
  assert.deepEqual(x.presses(), [1, 1, 2, 2], 'the light did not move: START again');
  x.light(0, 1);
  x.light(1, 0); // (a person let the cars go with ESC)
  x.r.t += 5000;
  x.b.sync();
  assert.deepEqual(x.presses(), [1, 1, 2, 2], 'and Grid does not hold them again');
  x.b.off();
});

test('START pressed on the Control Unit during a race: the race goes on with its lights, not five seconds before them', async () => {
  for (const choice of ['pause', 'red']) {
    const x = rig({ cuStartKey: choice, restartAfterRed: 'resume' });
    x.start();
    x.emit({ type: 'go' }); // (the race went at the CU's GO)
    if (choice === 'red') x.r.flag = '';
    x.light(0, 1);
    assert.deepEqual(x.r.acts, [choice]);
    if (choice === 'red') x.r.flag = 'red';
    x.b.sync();
    assert.equal(x.b.resumeLights(), true, choice + ': the race counts down on the CU (race.ts restartCountdown)');
    assert.equal(x.b.startPaused(), choice === 'pause', 'the red flag has its own words');
    x.r.phase = 'countdown';
    x.b.sync();
    let went = 0;
    const lights: number[] = [];
    x.b.startLights(
      (n: number) => (lights.push(n), true),
      () => went++
    );
    await x.flush();
    assert.deepEqual(x.presses(), [2], choice + ': START runs the lights');
    for (let n = 1; n < 7; n++) x.light(n, n + 1);
    assert.equal(went, 0);
    x.emit({ type: 'go' });
    assert.equal(went, 1, choice + ': the race goes at the GO');
    assert.ok(lights.includes(5));
    x.r.phase = 'running';
    x.r.flag = '';
    x.b.sync();
    await x.flush();
    assert.deepEqual(x.presses(), [2], 'nothing more pressed');
    x.b.off();
  }
  // START pressed on the CU a second time, instead of Resume on the screen
  const y = rig({ cuStartKey: 'pause' });
  y.start();
  y.light(0, 1);
  y.b.sync();
  y.light(1, 2);
  assert.deepEqual(y.r.acts, ['pause', 'pause'], 'the race resumes with the CU');
  assert.equal(y.b.resumeLights(), true, 'on its lights, which run already');
  y.b.off();
  // ESC on the CU gives the power back: Resume goes at once
  const z = rig({ cuStartKey: 'pause' });
  z.start();
  z.light(0, 1);
  z.b.sync();
  z.light(1, 0);
  assert.equal(z.b.resumeLights(), false);
  z.b.off();
});

test('a jump start in the lights of a restart: its card is shown, its rule applied at once, and Resume runs the lights again', async () => {
  const x = rig({ cuStartKey: 'pause', cuJumpRule: 'drive' });
  x.start();
  x.emit({ type: 'go' });
  x.light(0, 1);
  x.b.sync();
  x.R.pause(x.r.t);
  x.r.phase = 'countdown';
  x.b.sync();
  x.b.startLights(
    () => true,
    () => {}
  );
  await x.flush();
  x.light(1, 2);
  x.light(2, 8);
  x.emit({ type: 'false-start' });
  assert.deepEqual(x.r.acts, ['pause', 'red'], 'the countdown is called off');
  assert.match(x.b.card(), /Jump start/, 'the card, in the paused race');
  assert.equal(x.b.jumpPick(1), true);
  assert.equal(x.R.cars[0].pending[0].kind, 'drivethrough', 'given at once: the race has started long ago');
  assert.ok(x.r.notices.some((t: string) => /jump start by car 1: a drive-through\. Resume runs the lights again/.test(t)));
  x.b.sync();
  assert.equal(x.b.resumeLights(), true);
  x.b.off();
});

test('no speed word between Grid’s START and the start phase of the Control Unit: it would abort the start', async () => {
  const x = rig({ cuRed: 'start', cuSlow: 'on' });
  x.start();
  x.R.setFlag('red', x.r.t);
  x.b.sync();
  await x.flush();
  assert.deepEqual(x.presses(), [2]);
  x.link.status.fuel[0] = 0;
  x.emit({ type: 'fuel', fuel: x.link.status.fuel.slice() }); // (a car runs dry: a slow-down by the speed word)
  x.b.sync();
  assert.equal(x.words().length, 0, 'START is on its way');
  x.light(0, 1);
  x.b.sync();
  assert.equal(x.words().length, 0, 'and never in the lights');
  x.light(1, 0);
  x.b.sync();
  assert.equal(x.words().length, 1, 'after them it goes');
  x.b.off();
});

test('a full-throttle pass through the pit lane that shows in one status frame only is still a pass: a drive-through is served', () => {
  const x = rig();
  x.start();
  const tracker = new P.EventTracker();
  const status = (mask: number) => {
    x.r.t += 80;
    x.link.status.pitMask = mask;
    const f = { kind: 'status', fuel: [9, 9, 9, 9, 9, 9, 0, 0], start: 0, mode: 5, pitMask: mask, display: 8, extra: null };
    for (const e of tracker.push(f, x.r.t)) x.emit(e);
  };
  status(0);
  PR.driveThrough(x.R, 0, x.r.t, 'Drive-through', 'test');
  assert.equal(x.R.cars[0].pending.length, 1);
  status(1);
  status(0);
  assert.equal(x.R.cars[0].pending.length, 0, 'served by the pass');
  x.b.off();
});

test('behind the pace car a lap is long for that reason: not asked about, unless it is far too long for that too', () => {
  const x = rig();
  x.start();
  const tracker = new P.EventTracker();
  const lap = (ms: number) => {
    x.r.t += ms;
    for (const e of tracker.push({ kind: 'timer', address: 1, time: x.r.t - 90000, sector: 1 }, x.r.t)) x.emit(e);
  };
  for (let k = 0; k < 5; k++) lap(5000);
  x.R.setFlag('yellow', x.r.t);
  x.b.sync();
  lap(10100);
  assert.equal(x.b.card(), '', 'half the speed');
  lap(20200);
  assert.match(x.b.card(), /took 20\.20 s/, 'two laps of the pace car');
  x.b.off();
});

test('a lap that may hold a missed crossing is never an estimated deslot by itself: Race Control asks, as on Scalextric Pro', () => {
  const race = () => {
    const x = rig();
    x.R.cfg.deslotMs = 9000;
    x.start();
    const tracker = new P.EventTracker();
    /** car 1 crosses `ms` after its last crossing */
    const lap = (ms: number) => {
      x.r.t += ms;
      for (const e of tracker.push({ kind: 'timer', address: 1, time: x.r.t - 90000, sector: 1 }, x.r.t)) x.emit(e);
    };
    for (let k = 0; k < 5; k++) lap(5000);
    return { ...x, lap, deslots: () => (x.R.cars[0].ledger?.e || []).filter((e: Rec) => e.k === 'deslot') };
  };
  const x = race();
  const n = x.R.cars[0].laps.length;
  x.lap(10100);
  assert.equal(x.R.cars[0].laps.length, n + 1, 'the lap counts');
  assert.equal(x.deslots().length, 0, 'and brings no deslot');
  const card = x.b.card();
  assert.match(card, /Missed lap\? · A/);
  assert.match(card, /took 10\.10 s \(usually 5\.0 s\)/);
  const id = Number(/data-arc-id="(\d+)"/.exec(card)![1]);
  assert.equal(x.b.act('missedAdd', id), true);
  assert.equal(x.R.lapsOf(x.R.cars[0]), n + 2, 'the missed lap is given');
  assert.equal(x.deslots().length, 0);
  assert.equal(x.b.card(), '');
  x.b.off();
  // it was a slow lap after all: slower than the track's deslot time, a deslot now
  const y = race();
  y.lap(10100);
  y.b.act('missedSlow', Number(/data-arc-id="(\d+)"/.exec(y.b.card())![1]));
  assert.equal(y.deslots().length, 1);
  y.b.off();
  // a pause: the Control Unit's clock runs on, the race's does not. Nothing to ask
  const z = race();
  z.r.t += 2000;
  z.R.pause(z.r.t);
  z.b.sync();
  z.r.t += 30000;
  z.R.resume(z.r.t);
  z.b.sync();
  z.lap(3000);
  assert.equal(z.b.card(), '');
  z.b.off();
});

// ---- a race with the setup a new one starts with on a Carrera track ("Power off: hold START", through the start lights) ----
const defaults = (more: Rec = {}): Rec => ({
  ...require('../renderer/setupwizard.js').setupRecord(require('../schema.js'), 't1', 'carrera'),
  ...more
});
/** going on as the race screen does (race.ts pause, red): with the CU's lights first when the binding asks for them */
async function goOn(x: ReturnType<typeof rig>) {
  const lights = x.b.resumeLights();
  let went = !lights;
  if (lights) {
    x.r.phase = 'countdown';
    x.b.sync();
    x.b.startLights(
      () => true,
      () => (went = true)
    );
    await x.flush();
    for (let n = 1; n < 7; n++) x.light(n, n + 1);
    assert.equal(went, false, 'the race clock waits for the GO');
    x.emit({ type: 'go' });
    x.light(7, 0);
  }
  assert.equal(went, true);
  x.r.phase = 'running';
  x.r.flag = '';
  x.b.sync();
  await x.flush();
  return lights;
}

test('a default race: a pause, a red flag and a restart each hold every car by START and let them go through the lights; never the pace car', async () => {
  const setup = defaults();
  assert.deepEqual([setup.cuRed, setup.cuResume, setup.restartAfterRed], ['start', 'start', 'countdown']);
  const x = rig(setup);
  x.start();
  x.emit({ type: 'go' });
  assert.deepEqual(x.presses(), [], 'green: nothing pressed');
  for (const [k, how] of ['pause', 'red', 'pause'].entries()) {
    if (how === 'red') x.r.flag = 'red';
    x.r.phase = 'paused';
    x.b.sync();
    await x.flush();
    assert.deepEqual(x.presses().slice(k * 2), [2], how + ': START');
    x.light(0, 1);
    x.b.sync();
    x.r.t += 9000;
    x.b.sync();
    assert.equal(x.presses().length, k * 2 + 1, how + ': held, nothing pressed again');
    assert.equal(x.b.paceOut(), false);
    assert.equal(await goOn(x), true, how + ': through the lights');
    assert.deepEqual(x.presses().slice(k * 2), [2, 2], how + ': START runs them');
    assert.equal(x.link.status.start, 0, 'the cars have their power');
  }
  assert.ok(!x.r.notices.some((t: string) => /stop the cars at the track/.test(t)));
  assert.deepEqual(
    x.presses().filter((k: number) => k === 1),
    []
  );
  x.b.off();
  await x.flush();
  assert.equal(x.presses().length, 6, 'left while green: nothing pressed');
});

test('a default race on firmware that takes no keys from the PC: nothing pressed, and the words say to stop the cars at the track', async () => {
  const x = rig(defaults());
  x.link.versionInfo = { ...x.link.versionInfo, keys: false, throttle: false };
  x.start();
  x.r.flag = 'red';
  x.r.phase = 'paused';
  x.b.sync();
  await x.flush();
  assert.deepEqual(x.presses(), []);
  assert.ok(x.r.notices.some((t: string) => /stop the cars at the track/.test(t)));
  assert.equal(x.b.resumeLights(), false);
  x.b.off();
});

test('a default race that ends under the START hold: the cars stay held and the screen says how to drive them in; the next heat has its lights; leaving gives the power back', async () => {
  for (const cuResume of ['start', 'esc']) {
    const x = rig(defaults({ cuResume }));
    x.start();
    x.r.flag = 'red';
    x.r.phase = 'paused';
    x.b.sync();
    await x.flush();
    x.light(0, 1);
    x.r.phase = 'between';
    x.r.flag = '';
    x.b.sync();
    x.b.sync();
    await x.flush();
    assert.deepEqual(x.presses(), [2], 'the heat is over: no power by itself');
    assert.equal(x.r.notices.filter((t: string) => /press ESC on the Control Unit/.test(t)).length, 1, 'said once');
    // the next heat: a new engine
    x.b.sync();
    const next = RE.createRace({ type: 'race', laps: 5, deviceLaps: true, device: 'carrera', entries: [{ lane: 0, driverName: 'A' }] });
    x.ctx.eng = () => next;
    x.r.phase = 'countdown';
    x.b.sync();
    let went = 0;
    x.b.startLights(
      () => true,
      () => went++
    );
    await x.flush();
    assert.deepEqual([x.presses(), went], [[2, 2], 0], cuResume + ': the lights run from all red');
    for (let n = 1; n < 7; n++) x.light(n, n + 1);
    x.emit({ type: 'go' });
    x.light(7, 0);
    assert.equal(went, 1);
    // and a race left while it is paused
    x.r.phase = 'running';
    x.b.sync();
    x.r.phase = 'paused';
    x.b.sync();
    await x.flush();
    x.light(0, 1);
    x.b.off();
    await x.flush();
    assert.deepEqual(x.presses(), [2, 2, 2, 1], 'left: ESC');
  }
});

test('a default race stopped under red: the final check says the cars are held; saving the results gives the power back', async () => {
  const x = rig(defaults());
  x.start();
  x.r.flag = 'red';
  x.r.phase = 'paused';
  x.b.sync();
  await x.flush();
  assert.equal(x.b.heldNow(), null, 'the race is not over');
  x.light(0, 1);
  x.r.phase = 'review';
  x.b.sync();
  await x.flush();
  assert.deepEqual(x.presses(), [2]);
  const DW = require('../renderer/devicewords.js');
  assert.match(
    DW.finalNotes(x.R, x.b.heldNow()),
    /<span class="dvt">CU<\/span><b>The cars still stand at all red\.<\/b><p>To drive them in, press ESC/
  );
  x.r.phase = 'finished';
  x.b.sync();
  x.b.sync();
  await x.flush();
  assert.deepEqual(x.presses(), [2, 1], 'ESC, once');
  x.light(1, 0);
  x.b.off();
  await x.flush();
  assert.deepEqual(x.presses(), [2, 1]);
  // ESC pressed on the Control Unit meanwhile: no note, and nothing pressed at the end
  const y = rig(defaults());
  y.start();
  y.r.phase = 'paused';
  y.b.sync();
  await y.flush();
  y.light(0, 1);
  y.r.phase = 'review';
  y.b.sync();
  y.light(1, 0);
  assert.equal(y.b.heldNow(), null);
  assert.equal(DW.finalNotes(y.R, y.b.heldNow()), '');
  y.r.phase = 'finished';
  y.b.sync();
  y.b.off();
  await y.flush();
  assert.deepEqual(y.presses(), [2]);
});

test('a Time Token Session with a new setup: a pause holds every car by START, and Resume gives the power back at once (its clocks do not wait for lights)', async () => {
  const x = rig(defaults({ sessionType: 'tokens' }), { tokens: true });
  x.start();
  x.r.phase = 'paused';
  x.b.sync();
  await x.flush();
  x.light(0, 1);
  assert.equal(x.b.resumeLights(), false);
  x.r.phase = 'running';
  x.b.sync();
  await x.flush();
  assert.deepEqual(x.presses(), [2, 1], 'ESC');
  x.b.off();
});
