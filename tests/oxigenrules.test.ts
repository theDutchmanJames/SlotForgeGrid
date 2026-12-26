'use strict';
// The oXigen race rules (renderer/oxigenrules.ts, the race-rules functions of OxigenLink.bindRace) against a fake link and the virtual dongle:
// O3 lanes locked under yellow (state 15), O4 the automatic call, O5 the pit-lane speed (command 1, global and per car), O7 the slow-down
// penalty, O14 push-to-pass (B at the line, A the round button), O15 lane-change counts, O16 bring the cars in, O17 the short-lap mark,
// R1 the firmware of controller and car apart, R2 the restart, R3 the radio power (command 4), R4 live power, R6 send to the pit lane, R7 the
// lane-change buttons off, R9 a call with both lane buttons, R10 a yellow ended from the controller, R11 the device state, R12 start under yellow.
const test = require('node:test');
const assert = require('node:assert/strict');
const OL = require('../renderer/oxigenlink.js');
const OR = require('../renderer/oxigenrules.js');
const P = require('../renderer/oxigenprotocol.js');
const CC = require('../renderer/carcontrol.js');
const { createSim } = require('../renderer/oxigensim.js');
type Tx = { race: string; pit?: string; maxSpeed?: number };
type Car = {
  address?: number;
  lane: number;
  laps: number[];
  started: boolean;
  last: number;
  dev?: Record<string, unknown>;
  ruleSlow?: { src: string; pct: number; left?: number } | null;
  slowPen?: { pct: number; until: number; name: string } | null;
  oxShort?: number[];
  oxReset?: number[];
  laneChanges?: { up: number; down: number; perLap: number[] };
  blockAt?: number | null;
  holds?: Record<string, { at: number }>;
};
type Ev = { type: string; id: number; atMs: number; laps: number; [k: string]: unknown };
type Row = {
  id: number;
  online: boolean;
  onTrack: boolean;
  inPit: boolean;
  lastSeenAt: number | null;
  reset: boolean;
  batteryLow: boolean;
};

function fakeLink() {
  const events = new Set<(e: Ev) => void>(),
    statuses = new Set<(on: boolean) => void>();
  const link = {
    connected: true,
    synced: true,
    tx: { race: 'stop' } as Tx,
    sent: [] as Tx[],
    cmds: [] as [number, string, number][],
    globals: [] as [string, number][],
    rows: [] as Row[],
    version: { major: 4, minor: 15, text: '4.15' },
    on(cb: (e: Ev) => void) {
      events.add(cb);
      return () => events.delete(cb);
    },
    onStatus(cb: (on: boolean) => void) {
      statuses.add(cb);
      return () => statuses.delete(cb);
    },
    setState(tx: Partial<Tx>) {
      link.tx = { ...link.tx, ...tx };
      link.sent.push({ ...link.tx });
      return true;
    },
    carCommand(id: number, code: string, value: number) {
      link.cmds.push([id, code, value]);
      return true;
    },
    globalCommand(code: string, value: number) {
      link.globals.push([code, value]);
      return true;
    },
    cars: () => link.rows.map(r => ({ firmware: '', fwController: '', fwCar: '', laps: 0, lastLapMs: null, glitches: 0, resets: 0, ...r })),
    emit(e: Partial<Ev> & { type: string; id: number }) {
      events.forEach(f => f({ atMs: 0, laps: 0, ...e }));
    }
  };
  return link;
}
function rig(setup: Record<string, unknown> = {}, options: Record<string, unknown> = {}) {
  const link = fakeLink();
  const cars: Car[] = [0, 1, 2].map(lane => ({ lane, laps: [], started: false, last: 0 }));
  const r = {
    phase: 'ready',
    flag: '',
    t: 0,
    logs: [] as [string, number, Record<string, unknown>][],
    calls: [] as number[],
    autos: [] as [number, string][],
    resumed: [] as [number, string][],
    refuels: [] as number[],
    lapLimit: 0
  };
  const stands: [number, boolean][] = [];
  const ctx = {
    eng: () => ({ cars, lapLimit: r.lapLimit, setInvalid() {} }),
    phase: () => r.phase,
    flag: () => r.flag,
    lights: () => 0,
    setup: { carControl: 'off', ...setup },
    slotIndex: (slot: number) => cars.findIndex(c => c.lane === slot),
    addressIndex: (a: number) => cars.findIndex(c => c.address === a),
    crossCar(i: number, at?: number, _held?: boolean, o?: { measuredMs?: number }) {
      const c = cars[i],
        t = at ?? 0;
      if (!c.started) {
        c.started = true;
        c.last = t;
        return;
      }
      c.laps.push(o && o.measuredMs ? o.measuredMs : t - c.last);
      c.last = t;
    },
    pitEdge() {},
    pitStand: (i: number, on: boolean) => stands.push([i, on]),
    trackcall: (i: number) => r.calls.push(i),
    autoCall: (i: number, act: string) => r.autos.push([i, act]),
    refuelEnd: (i: number) => (delete cars[i].holds, r.refuels.push(i), true),
    resumeCall: (i: number, mode: string) => (r.resumed.push([i, mode]), true),
    timingFault() {},
    notice() {},
    log: (kind: string, i: number, data: Record<string, unknown>) => r.logs.push([kind, i, data]),
    actions: {},
    now: () => r.t
  };
  const b = OL.bindRace(link, ctx, () => options, { resendMs: 0, rulesMs: 0, now: () => r.t });
  const go = (phase: string, flag = '') => {
    r.phase = phase;
    r.flag = flag;
    b.sync();
    return link.tx;
  };
  const logs = (kind: string) => r.logs.filter(l => l[0] === kind);
  return { link, r, b, go, cars, logs, stands, ctx };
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
  shortLaps: false,
  burst: false,
  raceState: 'run',
  ...more
});

// ---- the protocol and the virtual dongle ----
test('protocol: the buttons as events (rising edges of each arrow, both arrows, the round button) and the firmware of each owner kept apart (R1)', () => {
  const t = new P.CarTracker(1);
  const rec = (f: Record<string, unknown>) => P.decodeRecord(P.encodeRecord({ id: 1, laps: 0, ...f }));
  t.push(rec({ firmware: { major: 4, minor: 17, owner: 'controller' } }), 0);
  const a = t.push(rec({ arrowUp: true, firmware: { major: 4, minor: 14, owner: 'car' } }), 300).map((e: Ev) => e.type);
  assert.deepEqual(a, ['lane-up']);
  const b = t.push(rec({ arrowUp: true, arrowDown: true }), 600).map((e: Ev) => e.type);
  assert.deepEqual(b, ['lane-down', 'lanes-both']);
  assert.deepEqual(
    t.push(rec({ roundButton: true }), 900).map((e: Ev) => e.type),
    ['round']
  );
  assert.deepEqual(t.push(rec({ roundButton: true }), 1200), [], 'a held button is one press');
  const s = t.status();
  assert.equal(s.fwController.text, '4.17');
  assert.equal(s.fwCar.text, '4.14');
});

test('the virtual dongle models state 15, command 1, command 3 with a forced lane, command 4 and the buttons', () => {
  const sim = createSim({ cars: 2, now: () => 0 });
  const frame = (tx: Record<string, unknown>) => sim.write(P.encodeTx(tx));
  frame({ race: 'free' });
  frame({ race: 'stop' });
  frame({ race: 'run', maxSpeed: 200 });
  sim.press(1, 'up');
  assert.equal(sim.car(1).laneChanges, 1);
  frame({ race: 'flag-nolane', maxSpeed: 100 });
  assert.equal(sim.lanesLocked, true);
  sim.press(1, 'down');
  assert.equal(sim.car(1).laneChanges, 1, 'state 15: the lane-change press changes no lane');
  frame({ race: 'run', maxSpeed: 200, global: { code: 'pitSpeed', value: 80 }, individual: { id: 2, code: 'pitSpeed', value: 40 } });
  assert.equal(sim.pitSpeedOf(1), 80);
  assert.equal(sim.pitSpeedOf(2), 40, 'the lower of the global and the car value');
  sim.pit(2, true);
  assert.equal(sim.speedOf(2), 40);
  assert.equal(sim.speedOf(1), 200);
  frame({ race: 'run', maxSpeed: 200, global: { code: 'rfPower', value: 1 } });
  assert.equal(sim.rfPower, 1);
  frame({ race: 'run', maxSpeed: 200, individual: { id: 1, code: 'minSpeed', value: P.minSpeedValue(30, { down: true }) } });
  assert.deepEqual(sim.minSpeedOf(1), { speed: 30, lane: 'down' });
});

// ---- the link: global commands and the restart (R2 A) ----
test('the link sends a global command beside a car command (one v4 frame), keeps the radio power for the next connect (R3), and restarts with the documented start-up only (R2 A)', async () => {
  const sim = createSim({ cars: 2, carFirmware: undefined }),
    port = sim.asPort(5),
    link = OL.createLink({ keepAliveMs: 0, minGapMs: 0 });
  assert.equal(await link.open(port), true);
  link.setState({ race: 'run', maxSpeed: 255 });
  link.carCommand(1, 'maxSpeed', 128);
  link.globalCommand('pitSpeed', 90);
  await new Promise(res => setTimeout(res, 40));
  const both = sim.txLog.find((d: { global: { name: string } | null; individual: { name: string } | null }) => d.global && d.individual);
  assert.ok(both, 'a frame with both commands');
  assert.equal(sim.pitSpeedOf(1), 90);
  link.globalCommand('rfPower', 2);
  await new Promise(res => setTimeout(res, 30));
  assert.equal(sim.rfPower, 2);
  assert.equal(link.rf, 2);
  // the restart: no ASCII command is ever written; version query, sync and the state again; the radio power again
  const before = sim.txLog.length;
  assert.equal(await link.restart(), true);
  const after = sim.txLog
    .slice(before)
    .map((d: { kind: string; race: string | null; sync: boolean }) => d.kind + ':' + (d.sync ? 'sync' : d.race));
  assert.ok(after.includes('version-query:null'));
  assert.ok(after.includes('state:sync'));
  assert.ok(
    after.some((x: string) => x === 'state:pause'),
    'mid-race it halts with PAUSE, not STOP'
  );
  await new Promise(res => setTimeout(res, 40));
  assert.equal(sim.rfPower, 2);
  // R1: the rows carry the controller and car firmware apart
  sim.tick(sim.car(1) ? performance.now() + 100 : 0);
  await new Promise(res => setTimeout(res, 60));
  const row = link.cars().find((x: { id: number }) => x.id === 1);
  assert.equal(row.fwController, '4.16');
  assert.equal(row.fwCar, '4.16');
  // R2 B: the dongle's own reset, then the documented start-up again; the laps go on
  assert.equal(await link.reboot(20), true);
  assert.equal(sim.reboots, 1);
  assert.equal(link.connected, true);
  await new Promise(res => setTimeout(res, 40));
  assert.equal(sim.rfPower, 2, 'the radio power is sent again after the reset');
  await link.close();
});

// ---- the race state with the rules ----
test('O3: lanes locked under yellow send state 15 at the pace speed, logged for the lanelock / laneunlock calls; R7: the buttons off while racing', () => {
  const { link, b, go, logs } = rig({ oxLanes: 'locked', oxYellowPace: 40 });
  go('countdown');
  go('running');
  assert.equal(link.tx.race, 'run');
  go('running', 'yellow');
  assert.deepEqual([link.tx.race, link.tx.maxSpeed], ['flag-nolane', 102]);
  go('running');
  assert.equal(link.tx.race, 'run');
  assert.deepEqual(
    logs('oxigen-lanelock').map(l => l[2].locked),
    [true, false]
  );
  b.act('laneButtons', false);
  assert.deepEqual([link.tx.race, link.tx.maxSpeed], ['flag-nolane', 255], 'R7: state 15 at full speed');
  assert.equal(b.rules().lanesLocked, true);
});

test('R7: with the lane-change buttons off from the start, the first green frame is a plain Run (Start after Stop zeroes the dongle), then state 15', () => {
  const { link, b, go } = rig({ oxLaneButtons: 'off' });
  go('countdown');
  assert.equal(link.tx.race, 'stop');
  go('running');
  assert.deepEqual([link.tx.race, link.tx.maxSpeed], ['run', 255], 'the start frame: stop -> run');
  b.tick(10);
  assert.deepEqual([link.tx.race, link.tx.maxSpeed], ['flag-nolane', 255], 'then the buttons locked');
  const races = link.sent.map(t => t.race);
  assert.ok(races.indexOf('stop') < races.indexOf('run') && races.indexOf('run') < races.indexOf('flag-nolane'), races.join(' '));
  b.tick(20);
  assert.equal(link.tx.race, 'flag-nolane', 'stays locked');
});

test('R12: a start under yellow is a plain Run at the pace speed (Start after Stop), then flagged until the first crossing', () => {
  const { link, b, go, logs } = rig({ oxStart: 'yellow', oxYellowPace: 40 });
  go('countdown');
  go('running');
  assert.deepEqual([link.tx.race, link.tx.maxSpeed], ['run', 102]);
  b.tick(10);
  assert.deepEqual([link.tx.race, link.tx.maxSpeed], ['flag', 102]);
  assert.equal(b.rules().startYellow, true);
  link.emit(lapEv(1, 1, 1000));
  assert.deepEqual([link.tx.race, link.tx.maxSpeed], ['run', 255]);
  assert.deepEqual(
    logs('oxigen-startyellow').map(l => l[2].on),
    [true, false]
  );
});

test("R4: the live track power goes into every car's own value and is logged with the lap; back to the setting", () => {
  const { link, b, go, logs } = rig({}, { maxSpeed: 200 });
  const speeds = () => [1, 2, 3].map(id => link.cmds.filter(c => c[0] === id && c[1] === 'maxSpeed').pop()![2]);
  go('running');
  b.act('power', 80);
  assert.deepEqual([link.tx.maxSpeed, ...speeds()], [255, 160, 160, 160]);
  assert.equal(logs('oxigen-power')[0][2].pct, 80);
  assert.equal(logs('carcontrol-limit').length, 0, 'no car has a limit of its own');
  b.act('power', null);
  assert.deepEqual([link.tx.maxSpeed, ...speeds()], [255, 200, 200, 200]);
  assert.equal(b.rules().power, 100);
});

test('O4: a car off the track for 2000 ms (the default) brings the automatic call once; switched off live it does not', () => {
  const { link, r, b, go, logs } = rig({ oxLanes: 'free' }); // (a setup saved with the rules: the rules are in the log)
  go('running');
  assert.equal(logs('oxigen-autocall')[0][2].ms, 2000);
  link.emit({ type: 'off-track', id: 2, atMs: 100 });
  b.tick(1500);
  assert.equal(r.autos.length, 0);
  b.tick(2200);
  b.tick(2600);
  assert.deepEqual(r.autos, [[1, 'yellow']]);
  link.emit({ type: 'on-track', id: 2, atMs: 3000 });
  b.act('auto', false);
  link.emit({ type: 'off-track', id: 2, atMs: 4000 });
  b.tick(9000);
  assert.equal(r.autos.length, 1);
  assert.equal(b.rules().auto.on, false);
});

test('O5: the pit-lane speed goes to every car at the start (command 1, global) and in the re-send; a car can get its own (individual)', () => {
  const { link, b, go, logs } = rig({ oxPitLimit: 'on', oxPitSpeed: 40 });
  go('countdown');
  go('running');
  assert.deepEqual(link.globals.at(-1), ['pitSpeed', OR.value(40)]);
  assert.equal(logs('oxigen-pitlimit')[0][2].pct, 40);
  b.act('carPit', { i: 0, pct: 20 });
  assert.deepEqual(link.cmds.at(-1), [1, 'pitSpeed', OR.value(20)]);
  b.act('carPit', { i: 0, pct: null });
  // (cleared: the car's own value is neutral again, so the dongle's lower-of-the-two leaves the race value; car control and the race rules
  // send one pit-lane speed per car, oxigenlink.ts limitCars)
  assert.deepEqual(link.cmds.at(-1), [1, 'pitSpeed', 255], 'cleared: the race value again');
});

test('R6: a car sent to the pit lane drives itself, no faster than its speed, and stops past the entry until Race Control lets it go', () => {
  const { link, b, go, logs, cars } = rig({ oxSendSpeed: 30, oxPitSide: 'down', oxPitSpeed: 25, oxSendRoll: 0.5 });
  const sent = (code: string) => link.cmds.filter((c: unknown[]) => c[0] === 2 && c[1] === code).at(-1)?.[2];
  go('running');
  assert.equal(b.act('send', { i: 1 }), true);
  assert.equal(sent('minSpeed'), P.minSpeedValue(OR.minSpeed(30), { down: true }));
  assert.equal(sent('maxSpeed'), OR.value(30), 'its driver cannot go faster');
  assert.equal(cars[1].dev && cars[1].dev.send, true);
  // the speed on Race Control works at once
  b.act('sendPct', 18);
  assert.equal(sent('minSpeed'), P.minSpeedValue(OR.minSpeed(18), { down: true }));
  assert.equal(sent('maxSpeed'), OR.value(18));
  assert.equal(b.rules().sendPct, 18);
  // past the entry: it rolls on for half a second, then it stands
  link.emit({ type: 'pit-in', id: 2, atMs: 100 });
  assert.equal(logs('oxigen-sendpit').at(-1)![2].why, 'pit-in');
  assert.deepEqual(b.rules().sent, []);
  assert.equal(sent('maxSpeed'), OR.value(18));
  b.tick(100000);
  assert.deepEqual([sent('minSpeed'), sent('maxSpeed')], [0, 0], 'stopped');
  assert.equal(cars[1].dev!.sentIn, 'stop');
  assert.deepEqual(b.rules().held, [{ i: 1, leaving: false }]);
  b.tick(200000);
  assert.equal(sent('maxSpeed'), 0, 'and it stays there');
  // let go: at the pit-lane speed until it is out
  assert.equal(b.act('letgo', { i: 1 }), true);
  assert.equal(sent('maxSpeed'), OR.value(25));
  assert.equal(b.act('letgo', { i: 1 }), false, 'once');
  link.emit({ type: 'pit-out', id: 2, atMs: 300 });
  assert.equal(sent('maxSpeed'), 255);
  assert.deepEqual(b.rules().held, []);
  assert.equal(cars[1].dev!.sentIn, undefined);
});

test('R6: a car that rolls out of a short pit lane is not left standing on the track; the setup can hand it back at the entry', () => {
  const short = rig({});
  short.go('running');
  short.b.act('send', { i: 1 });
  short.link.emit({ type: 'pit-in', id: 2, atMs: 100 });
  short.b.tick(100000);
  short.link.emit({ type: 'pit-out', id: 2, atMs: 200 });
  assert.deepEqual(short.link.cmds.filter((c: unknown[]) => c[0] === 2 && c[1] === 'maxSpeed').at(-1), [2, 'maxSpeed', 255]);
  const drive = rig({ oxSendThen: 'drive', oxPitSpeed: 25 });
  drive.go('running');
  drive.b.act('send', { i: 1 });
  drive.link.emit({ type: 'pit-in', id: 2, atMs: 100 });
  drive.b.tick(100000);
  assert.deepEqual(drive.link.cmds.filter((c: unknown[]) => c[0] === 2 && c[1] === 'maxSpeed').at(-1), [2, 'maxSpeed', OR.value(25)]);
  // lifted out of the pit lane: its exit is never seen, so Race Control frees it
  const lift = rig({ oxPitSpeed: 25 });
  lift.go('running');
  lift.b.act('send', { i: 1 });
  lift.link.emit({ type: 'pit-in', id: 2, atMs: 100 });
  lift.b.tick(100000);
  lift.b.act('letgo', { i: 1 });
  assert.equal(lift.b.act('sendback', { i: 1 }), true);
  assert.deepEqual(lift.link.cmds.filter((c: unknown[]) => c[0] === 2 && c[1] === 'maxSpeed').at(-1), [2, 'maxSpeed', 255]);
  assert.deepEqual(lift.b.rules().held, []);
  // the race ends while a car stands there: it is free for the next one
  short.b.act('send', { i: 1 });
  short.link.emit({ type: 'pit-in', id: 2, atMs: 300 });
  short.b.tick(300000);
  short.go('review');
  assert.deepEqual([short.b.rules().sent, short.b.rules().held], [[], []]);
});

test('O16: bring the cars in only after the finish with every car on the track: Run at the pace speed with a global minimum speed and lane', () => {
  const { link, b, go } = rig({ oxBringSpeed: 12, oxYellowPace: 40 });
  link.rows = [1, 2, 3].map(id => ({ id, online: true, onTrack: true, inPit: false, lastSeenAt: 0, reset: false, batteryLow: false }));
  go('running');
  assert.equal(b.rules().bringIn.can, false, 'not while racing');
  go('review');
  assert.equal(b.rules().bringIn.can, true);
  b.act('bring');
  assert.deepEqual([link.tx.race, link.tx.maxSpeed], ['run', 102]);
  assert.deepEqual(link.globals.at(-1), ['minSpeed', P.minSpeedValue(OR.minSpeed(12), { down: true })]);
  link.rows.forEach(x => (x.inPit = true));
  b.tick(100);
  assert.equal(link.tx.race, 'stop');
  assert.deepEqual(link.globals.at(-1), ['minSpeed', 0]);
});

test('O14 B: a car within a second of the car ahead at the line gets a push: free of the field cap for its seconds', () => {
  const { link, r, b, go, cars } = rig({ oxP2p: 'gap', oxP2pField: 95, oxP2pPush: 5 });
  go('running');
  link.emit(lapEv(1, 1, 1000));
  link.emit(lapEv(2, 1, 1500));
  link.emit(lapEv(1, 2, 6000));
  r.t = 6000;
  link.emit(lapEv(2, 2, 6600)); // 0.6 s behind car 1
  assert.equal(cars[1].ruleSlow, null, 'pushing: no cap');
  assert.deepEqual(cars[0].ruleSlow, { src: 'push', pct: 95 });
  assert.equal(CC.limitOf(cars[0], CC.options({})).pct, 95, 'car control holds the field at the cap, also with car control off');
  b.tick(12000);
  assert.deepEqual(cars[1].ruleSlow, { src: 'push', pct: 95 });
  assert.equal(OR.pushAtLine(cars, 1, 6600, OR.options({ oxP2p: 'gap' }), 2), false, 'not in the last laps');
});

test('O14 A: a short press of the round button pushes after 600 ms, a long press (the track call) does not; the pushes run out', () => {
  const { link, r, b, go, cars } = rig({ oxP2p: 'button', oxP2pCount: 1 });
  go('running');
  link.emit({ type: 'round', id: 1, atMs: 0 });
  link.emit({ type: 'trackcall', id: 1, atMs: 500 });
  b.tick(700);
  assert.deepEqual(cars[0].ruleSlow, { src: 'push', pct: 95 }, 'a call, not a push');
  assert.equal(r.calls.length, 1);
  r.t = 1000;
  link.emit({ type: 'round', id: 1, atMs: 1000 });
  b.tick(1700);
  assert.equal(cars[0].ruleSlow, null);
  assert.equal(cars[0].dev && cars[0].dev.pushes, 0);
});

test('KERS on oXigen: a short press uses a full one, it charges again, not for a car off the track', () => {
  const { link, b, go, cars, logs } = rig({ oxP2p: 'button', oxP2pGets: 'kers', oxKersCharge: 4, oxKersPush: 2 });
  go('running');
  const run = (from: number, to: number) => {
    for (let t = from; t <= to; t += 250) b.tick(t);
  };
  run(0, 2000);
  assert.deepEqual(cars[0]!.ruleSlow, { src: 'push', pct: 80 });
  assert.equal(cars[0]!.dev!.kers, 50);
  link.emit({ type: 'round', id: 1, atMs: 2000 });
  run(2250, 4000);
  assert.deepEqual(cars[0]!.ruleSlow, { src: 'push', pct: 80 }, 'not full: nothing happens');
  assert.equal(cars[0]!.dev!.kers, 100);
  assert(logs('kers-full').length > 0);
  assert.equal(cars[0]!.dev!.pushes, undefined);
});

test("a red flag ended from the controller: only where the setup allows it, and never the Race Director's by the caller", () => {
  for (const [setup, asked] of [
    [{}, []],
    [{ oxRedEnds: 'caller' }, [[0, 'caller']]],
    [{ oxRedEnds: 'any' }, [[0, 'any']]]
  ] as const) {
    const { link, r, ctx, go } = rig(setup);
    const got: unknown[] = [];
    (ctx as Record<string, unknown>).resumeRed = (i: number, mode: string) => (got.push([i, mode]), 'yes');
    go('running');
    go('paused', 'red');
    link.emit({ type: 'trackcall', id: 1, atMs: 9000 });
    assert.deepEqual(got, asked);
    assert.equal(r.calls.length, asked.length ? 0 : 1, 'the press is used up by the restart');
  }
});

test('FF3: the press of the round button that ends a refuelling does nothing more: no call, no push, whichever bit comes first', () => {
  const { link, r, b, go, cars } = rig({ oxP2p: 'button', oxP2pCount: 3 });
  go('running');
  const held = () => (cars[0].holds = { refuel: { at: 0 } });
  // pressed, and held long enough to be a track call as well
  held();
  link.emit({ type: 'round', id: 1, atMs: 1000 });
  link.emit({ type: 'trackcall', id: 1, atMs: 1600, round: true });
  assert.deepEqual([r.refuels, r.calls], [[0], []], 'the refuelling ends, no yellow flag');
  // both bits in one record: the call comes first
  held();
  link.emit({ type: 'trackcall', id: 1, atMs: 9000, round: true });
  link.emit({ type: 'round', id: 1, atMs: 9000 });
  r.t = 9700;
  b.tick(9700);
  assert.deepEqual([r.refuels.length, r.calls.length], [2, 0]);
  assert.equal(cars[0].dev && cars[0].dev.pushes, 3, 'and no push');
  // the next press is a press again
  link.emit({ type: 'round', id: 1, atMs: 11000 });
  link.emit({ type: 'trackcall', id: 1, atMs: 11600, round: true });
  assert.deepEqual(r.calls, [0], 'a call');
  // a held press whose two bits come in one record is a call, not a push too
  r.calls.length = 0;
  link.emit({ type: 'trackcall', id: 2, atMs: 20000, round: true });
  link.emit({ type: 'round', id: 2, atMs: 20000 });
  r.t = 21000;
  b.tick(21000);
  assert.deepEqual(r.calls, [1]);
  assert.equal(cars[1].dev && cars[1].dev.pushes, 3);
});

test('the Power Amplifier module: its round button arrives only as a track call, seen in the records; it ends a refuelling and starts a push', () => {
  // the records of the virtual dongle: a normal controller held, one with the module pressed
  const events: Ev[] = [];
  let t = 0;
  const sim = createSim({
      cars: [
        { id: 1, lapMs: 6000, noise: 0 },
        { id: 2, lapMs: 6000, noise: 0, pa: true }
      ],
      now: () => t
    }),
    trackers = new P.CarTrackers();
  sim.onData((x: Uint8Array) => events.push(...trackers.push(P.decodeRecord(x), t)));
  sim.write(P.encodeTx({ race: 'free' }));
  const run = (ms: number) => {
    for (const end = t + ms; t < end;) sim.tick((t += 10));
  };
  run(1500);
  sim.trackCall(1);
  sim.press(2, 'round', 700);
  sim.battery(2);
  run(2500);
  assert.deepEqual(
    events
      .filter(e => ['trackcall', 'round', 'battery-low'].includes(e.type))
      .map(e => [e.type, e.id, e.round ?? null])
      .sort(),
    [
      ['round', 1, null],
      ['trackcall', 1, true],
      ['trackcall', 2, false]
    ]
  );
  // the race
  const { link, r, go, cars, logs } = rig({ oxP2p: 'button', oxP2pCount: 1 });
  go('running');
  cars[1].holds = { refuel: { at: 0 } };
  link.emit({ type: 'trackcall', id: 2, atMs: 1000, round: false });
  assert.deepEqual([r.refuels, r.calls], [[1], []]);
  link.emit({ type: 'trackcall', id: 2, atMs: 9000, round: false });
  assert.equal(logs('oxigen-push').length, 1, 'its press is the push');
  assert.equal(r.calls.length, 0);
  link.emit({ type: 'trackcall', id: 2, atMs: 20000, round: false });
  assert.deepEqual(r.calls, [1], 'no push left: a call');
  assert.equal(logs('oxigen-pa').length, 1, 'said once in the log');
});

test('O7: a slow-down penalty slows the car for its laps (car control source "penalty", also with car control off)', () => {
  const o = OR.options({});
  const car = { laps: [1, 2], slowPen: { pct: 80, until: 4, name: 'Contact' } };
  assert.deepEqual(OR.slowOf(car, o, { pushing: false, racing: true, green: true }), { src: 'penalty', pct: 80, left: 2 });
  car.laps.push(3, 4);
  assert.equal(OR.slowOf(car, o, { pushing: false, racing: true, green: true }), null);
  assert.equal(CC.limitOf({ ruleSlow: { src: 'penalty', pct: 80 } }, CC.options({})).pct, 80);
  assert.match(CC.words(CC.limitOf({ ruleSlow: { src: 'penalty', pct: 80 } }, CC.options({}))), /slow-down penalty/);
});

test('O15, O17, R11: lane-change presses counted per lap, the short-lap and reset-lap marks, the device state on car.dev', () => {
  const { link, go, cars, logs } = rig();
  link.rows = [{ id: 1, online: true, onTrack: false, inPit: false, lastSeenAt: 0, reset: true, batteryLow: false }];
  go('running');
  link.emit(lapEv(1, 1, 1000));
  link.emit(lapEv(1, 2, 6000, { shortLaps: true }));
  link.emit(lapEv(1, 3, 11000, { resetLap: true, lapMs: null }));
  assert.deepEqual(cars[0].oxShort, [0]);
  assert.deepEqual(cars[0].oxReset, [1]);
  link.emit({ type: 'lane-up', id: 1, atMs: 12000 });
  link.emit({ type: 'lane-down', id: 1, atMs: 12500 });
  assert.deepEqual(cars[0].laneChanges, { up: 1, down: 1, perLap: [, , 2] });
  assert.equal(logs('oxigen-lane').length, 2);
  link.emit({ type: 'off-track', id: 1, atMs: 13000 });
  assert.equal(cars[0].dev!.track, 'off');
  assert.equal(cars[0].dev!.reset, true);
  assert.equal(OR.info(cars[0].dev).key, 'rst');
  assert.deepEqual(OR.lapMarks(cars[0], 0)[0], ['flag', 'Holds a short lap (oXigen)']);
});

test('R9: a call with both lane-change buttons when set; R10: under yellow the caller ends the call', () => {
  const a = rig({ oxCallWith: 'lanes' });
  a.go('running');
  a.link.emit({ type: 'trackcall', id: 1, atMs: 0 });
  assert.equal(a.r.calls.length, 0, 'the round button is not the call now');
  a.link.emit({ type: 'lanes-both', id: 1, atMs: 100 });
  assert.deepEqual(a.r.calls, [0]);
  const b = rig({ oxCallEnds: 'caller' });
  b.go('running', 'yellow');
  b.link.emit({ type: 'trackcall', id: 2, atMs: 0 });
  assert.deepEqual(b.r.resumed, [[1, 'caller']]);
  assert.equal(b.r.calls.length, 0);
});

test('a car in the pit lane calls nobody (the round button is the hand brake too), and with "off the track" only a car that is off calls', () => {
  const at = (o: Partial<Row>) => [{ id: 1, inPit: false, onTrack: true, online: true, power: 0, lastSeenAt: 0, ...o } as unknown as Row];
  const { link, r, go, logs } = rig({});
  link.rows = at({ inPit: true });
  go('running');
  link.emit({ type: 'trackcall', id: 1, atMs: 0 });
  assert.deepEqual(r.calls, []);
  assert.equal(logs('oxigen-trackcall-pit').length, 1);
  link.rows = at({});
  link.emit({ type: 'trackcall', id: 1, atMs: 5000 });
  assert.deepEqual(r.calls, [0], 'on the track: as in ChronO2');
  const b = rig({ oxCallFrom: 'off' });
  b.link.rows = at({});
  b.go('running');
  b.link.emit({ type: 'trackcall', id: 1, atMs: 0 });
  assert.deepEqual(b.r.calls, []);
  b.link.rows = at({ onTrack: false });
  b.link.emit({ type: 'trackcall', id: 1, atMs: 5000 });
  assert.deepEqual(b.r.calls, [0]);
});

test('a car stands in the pit lane after a second with the trigger released: a short lift is no stop', () => {
  const { link, r, b, go, stands } = rig({});
  const row = (power: number, inPit = true) =>
    (link.rows = [{ id: 1, inPit, onTrack: true, online: true, power, lastSeenAt: 0 } as unknown as Row]);
  const tick = (t: number) => b.tick((r.t = t));
  go('running');
  row(0);
  tick(1000);
  tick(1600);
  row(40);
  tick(1900);
  row(0);
  tick(2200);
  tick(3100);
  assert.deepEqual(stands, [], 'lifted twice, never for a second');
  tick(3200);
  assert.deepEqual(stands, [[0, true]]);
  row(40);
  tick(3500);
  assert.deepEqual(stands.at(-1), [0, false]);
});

test('the pit-lane speed is sent in every race: 35 % unless set, and full speed when the limit is off', () => {
  const a = rig({});
  a.go('running');
  assert.deepEqual(a.link.globals.filter((g: unknown[]) => g[0] === 'pitSpeed').at(-1), ['pitSpeed', OR.value(35)]);
  const b = rig({ oxPitLimit: 'off' });
  b.go('running');
  assert.deepEqual(b.link.globals.filter((g: unknown[]) => g[0] === 'pitSpeed').at(-1), ['pitSpeed', 255]);
});

test('R3: the radio power is sent at the start when it is not full; the Race Control row shows the rules and their hardware marks', () => {
  const { link, b, go } = rig({ oxPitLimit: 'on' }, { rfPower: 1 });
  go('countdown');
  go('running');
  assert.ok(link.globals.some(g => g[0] === 'rfPower' && g[1] === 1));
  const html = OR.rcHtml(b.rules(), [{ i: 0, name: 'Ann', num: 1 }]);
  assert.match(html, /data-oxr="power" data-v="90"/);
  assert.match(html, /Pit limit 35 %/);
  assert.doesNotMatch(html, /hardware test/, 'no hardware-test mark in the app');
  assert.match(OR.rulesCardHtml({ events: [{ type: 'oxigen-lanelock', locked: true, why: 'yellow' }] }), /Locked/);
});

test('O7 in the engine: a named penalty with the effect "slow" puts the slow-down on the car (served on the track, no stop)', () => {
  const { createRace, penaltyConfig } = require('../renderer/engine.js');
  const P2 = penaltyConfig({ types: [{ name: 'Contact', points: 0, effect: 'slow', amount: 2, pct: 80 }] });
  const race = createRace({ type: 'race', laps: 20, minLap: 800, penalty: P2, entries: [{ lane: 0, driverId: 'a', driverName: 'Alex' }] });
  race.start(0);
  race.cross(0, 1000);
  race.cross(0, 2000);
  assert.equal(race.assign(0, 0, 2100), true);
  assert.deepEqual(race.cars[0].slowPen, { pct: 80, until: race.cars[0].laps.length + 2, name: 'Contact' });
  assert.equal(race.cars[0].pending.length, 0);
  assert.deepEqual(OR.slowOf(race.cars[0], OR.options({}), { pushing: false, racing: true, green: true }), {
    src: 'penalty',
    pct: 80,
    left: 2
  });
});

test('the widgets (oXigen Race Rules): Track Rules from the race log, Push-to-Pass and Car Rules from the car, as every screen gets them', () => {
  const eng = {
    events: [
      { type: 'oxigen-autocall', on: true, ms: 2000 },
      { type: 'oxigen-p2p', mode: 'button', field: 95 },
      { type: 'oxigen-pitlimit', pct: 35 },
      { type: 'oxigen-power', pct: 90, lap: 12 }
    ]
  };
  const card = OR.rulesCardHtml(eng);
  assert.match(card, /Track power<\/span><b>90 %/);
  assert.match(card, /Automatic call<\/span><b>2.0 s/);
  assert.match(card, /Pit limit<\/span><b>35 %/);
  assert.match(OR.pushHtml(eng, { dev: { kind: 'oxigen', push: 4, pushes: 3 } }), /PUSH 4 s.*3 left/);
  assert.match(OR.pushHtml(eng, { dev: { kind: 'oxigen', pushes: 3 } }), /95 %/);
  const car = OR.carHtml(eng, { dev: { kind: 'oxigen', link: 'on', pit: true }, ruleSlow: { src: 'penalty', pct: 80, left: 1 } });
  assert.match(car, /In the pit lane/);
  assert.match(car, /LIM 35 %/);
  assert.match(car, /Slow 80 % · 1 lap</);
  assert.match(OR.rulesCardHtml({ events: [] }), /No oXigen race rules/);
  const W = require('../renderer/widgets.js');
  assert.deepEqual(
    W.REGISTRY.filter((d: { group: string }) => d.group === 'oXigen Race Rules').map(
      (d: { type: string; layout: string }) => d.type + ':' + d.layout
    ),
    ['oxrules:oxrules', 'oxpush:oxrules', 'oxcar:oxrules']
  );
});

test('the radio link of each car: one fault counts once, an off-track, the pit lane and switching on do not count, and a new heat starts again', () => {
  const { link, r, b, go, cars, ctx } = rig();
  let engine = { cars, lapLimit: 0, setInvalid() {} };
  ctx.eng = () => engine;
  link.rows = [{ id: 1 }, { id: 2 }] as typeof link.rows;
  go('running');
  const of = (i: number) => {
    const x = b.rules().radio.find((y: { i: number }) => y.i === i);
    return x ? [x.lost, x.power] : null;
  };
  const at = (t: number, ...types: string[]) => {
    r.t = t;
    types.forEach(type => link.emit({ type, id: 1, atMs: t }));
  };
  at(10000, 'link');
  assert.deepEqual(of(0), [1, 0]);
  at(20000, 'reset', 'link');
  assert.deepEqual(of(0), [1, 1], 'a chip that starts again finds its controller too: one fault');
  at(30000, 'link', 'reset');
  assert.deepEqual(of(0), [1, 2], 'in the other order too');
  at(40000, 'link', 'off-track');
  at(41000, 'reset', 'link');
  at(45000, 'on-track', 'reset', 'link');
  assert.deepEqual(of(0), [1, 2], 'an off-track says nothing about the link');
  at(60000, 'offline');
  at(80000, 'online', 'reset', 'link');
  assert.deepEqual(of(0), [2, 2], 'silent for 15 seconds: once');
  go('finished');
  assert.deepEqual(of(0), [2, 2], 'it stays for the final check');
  engine = { ...engine };
  assert.deepEqual(of(0), [0, 0], 'the next heat');
});
