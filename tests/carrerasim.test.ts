'use strict';
// Phase 0 of the Carrera plan: the fake Control Unit (renderer/carrerasim.ts) driven as Timing will drive the real one: a poll loop, one
// request in flight, the framer, decode and the event tracker (renderer/carreraprotocol.ts). The fake keeps a log of every crossing it saw,
// so what the host read can be checked against what happened on the track, including the laps a stalled poll lost to the ring.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../renderer/carreraprotocol.js');
const { createSim } = require('../renderer/carrerasim.js');

type Ev = { type: string; [k: string]: unknown };
type Crossing = { address: number; time: number; sector: number; at: number; masked: boolean; lost: boolean; debounced: boolean };
type SimCar = { address: number; lapMs: number; noise: number };
type SimOptions = {
  version?: string;
  cars?: SimCar[];
  transport?: string;
  mode?: number;
  checkLanes?: boolean;
  bleVersionLetter?: boolean;
  pitMs?: number;
  fuelPerLap?: number;
};

// a fixed sequence of "random" numbers, so every run is the same
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

// a host as Timing's scheduler will be: '?' whenever nothing is in flight, a command waits for the poll's answer
function rig(o: SimOptions & { split?: boolean } = {}) {
  let t = 1000;
  const transport = o.transport || 'serial';
  const sim = createSim({ ...o, now: () => t, random: seeded(7) });
  const framer = P.createFramer(transport),
    tracker = new P.EventTracker(),
    events: Ev[] = [],
    frames: string[] = [];
  let inFlight = 0;
  const read = (chunk: Uint8Array) => {
    for (const f of framer.push(chunk)) {
      frames.push(f);
      events.push(...tracker.push(P.decode(f), t));
      inFlight = 0;
    }
  };
  // Bluetooth may split a notification: here every one is cut in two
  sim.onData((b: Uint8Array) => {
    if (o.split && b.length > 2) {
      read(b.slice(0, 3));
      read(b.slice(3));
    } else read(b);
  });
  const send = (c: object) => {
    inFlight = t;
    sim.write(P.frame(c, transport));
  };
  const run = (ms: number, poll = true) => {
    for (const end = t + ms; t < end;) {
      t += 10;
      sim.tick();
      if (inFlight && t - inFlight > 100) inFlight = 0; // (no answer: asleep or stalled)
      if (poll && !inFlight) send({ cmd: 'poll' });
    }
  };
  // START twice and wait for the lights
  const startRace = () => {
    send({ cmd: 'press', key: 2 });
    run(500);
    send({ cmd: 'press', key: 2 });
    run(7000);
  };
  sim.start();
  send({ cmd: 'version' });
  run(100);
  return { sim, tracker, events, frames, send, run, startRace, now: () => t };
}
const ofType = (ev: Ev[], type: string) => ev.filter(e => e.type === type);
const versionOf = (ev: Ev[]) => ofType(ev, 'version')[0].info as { version: string; readOnly: boolean; duplicateBug: boolean };
const seen = (c: Crossing) => !c.lost && !c.masked && !c.debounced;

test('a race over the serial link: every crossing the CU saw is read, with the lap times of its clock', () => {
  const r = rig();
  assert.equal(versionOf(r.events).version, '5339');
  r.startRace();
  assert.equal(ofType(r.events, 'go').length, 1);
  assert.deepEqual(
    ofType(r.events, 'start-light').map(e => e.to),
    [0, 1, 2, 3, 4, 5, 6, 7, 0]
  );
  const go = r.now();
  r.run(60000);
  const truth = r.sim.crossings.filter((c: Crossing) => c.at >= go);
  const read = ofType(r.events, 'crossing');
  assert.ok(truth.length > 50, 'six cars drove a minute');
  assert.equal(truth.filter((c: Crossing) => !seen(c)).length, 0, 'nothing lost while polling');
  assert.deepEqual(
    read.map(e => [e.address, e.cuMs]),
    truth.map((c: Crossing) => [c.address, c.time])
  );
  // lap times are the differences of the CU clock, per car
  for (let a = 1; a <= 6; a++) {
    const times = truth.filter((c: Crossing) => c.address === a).map((c: Crossing) => c.time);
    const laps = read.filter(e => e.address === a).map(e => e.lapMs);
    assert.deepEqual(laps, [null, ...times.slice(1).map((x: number, i: number) => x - times[i])]);
  }
  assert.equal(ofType(r.events, 'ring-full').length, 0);
  assert.equal(ofType(r.events, 'link-error').length, 0);
  assert.equal(ofType(r.events, 'epoch').length, 1, 'one epoch: START (light 1) reset the clock');
  // everything the host sent was on the allow-list, with right checksums
  assert.deepEqual(r.sim.violations, []);
  assert.ok(r.sim.log.every((l: { checksumOk: boolean }) => l.checksumOk));
});

test('a stalled poll: the ring of 8 overwrites the oldest laps, and the host sees that it lost some', () => {
  const r = rig();
  r.startRace();
  r.run(25000);
  const before = ofType(r.events, 'crossing').length;
  r.run(20000, false); // no polls for 20 s: six cars cross about 22 times
  assert.ok(r.sim.state.overwritten > 0, 'the CU overwrote events');
  assert.equal(r.sim.state.unread, 8);
  r.run(15000);
  const lost = r.sim.crossings.filter((c: Crossing) => c.lost);
  assert.equal(lost.length, r.sim.state.overwritten);
  // detected: the ring came back full, and the laps that hold a lost one are flagged
  assert.equal(ofType(r.events, 'ring-full').length, 1);
  const crossings = ofType(r.events, 'crossing');
  const suspect = crossings.filter(e => e.suspect);
  const carsLost = new Set(lost.map((c: Crossing) => c.address));
  assert.ok(suspect.length >= 1);
  for (const e of suspect) assert.ok(carsLost.has(e.address), 'only cars that lost a lap are flagged');
  for (const a of carsLost)
    assert.ok(
      suspect.some(e => e.address === a),
      `car ${a}: its long lap is flagged`
    );
  // everything not lost was read, once
  assert.equal(crossings.length, r.sim.crossings.filter(seen).length);
  assert.ok(crossings.length > before);
});

test('firmware 3.36: two laps between polls come back with the same time; one is dropped and the long lap flagged', () => {
  const r = rig({ version: '5336', cars: [{ address: 1, lapMs: 5000, noise: 0 }] });
  assert.equal(versionOf(r.events).duplicateBug, true);
  r.startRace();
  r.run(21000);
  r.run(10500, false);
  r.run(6000);
  assert.equal(ofType(r.events, 'duplicate').length, 1);
  const laps = ofType(r.events, 'crossing').map(e => [e.lapMs, e.suspect]);
  assert.ok(
    laps.some(([ms, s]) => s === true && (ms as number) >= 10000),
    JSON.stringify(laps)
  );
  assert.equal(r.sim.crossings.filter((c: Crossing) => c.lost).length, 1);
});

test('Bluetooth through the fake: repaired replies, split notifications, both version forms', () => {
  for (const bleVersionLetter of [false, true]) {
    const r = rig({ transport: 'ble', split: true, bleVersionLetter, version: '5337' });
    assert.equal(versionOf(r.events).version, '5337');
    r.startRace();
    r.run(20000);
    assert.equal(ofType(r.events, 'go').length, 1);
    assert.ok(ofType(r.events, 'crossing').length > 15);
    assert.equal(ofType(r.events, 'link-error').length, 0);
    // 3.37 sends the 18-character status
    assert.ok(r.frames.some(f => f.startsWith('?:') && f.length === 18));
    assert.deepEqual(r.sim.violations, []);
  }
});

test('the status: 16 characters before 3.37, 18 from it; fuel only with fuel mode and a pit-lane adapter', () => {
  const r16 = rig({ version: '5321' });
  assert.ok(r16.frames.some(f => f.startsWith('?:') && f.length === 16));
  assert.ok(!r16.frames.some(f => f.startsWith('?:') && f.length === 18));
  const r0 = rig({ version: '5339', mode: 0 });
  assert.deepEqual(ofType(r0.events, 'fuel')[0].fuel, [0, 0, 0, 0, 0, 0, 0, 0]);
  const r5 = rig({ version: '5339', mode: 5 });
  assert.deepEqual(ofType(r5.events, 'fuel')[0].fuel, [14, 14, 14, 14, 14, 14, 0, 0], 'a full tank is 14 [FW §4.5]');
});

test('firmware below 3.31 ignores the START key; the host reads it as read-only', () => {
  const r = rig({ version: '5321' });
  assert.equal(versionOf(r.events).readOnly, true);
  r.startRace();
  assert.equal(r.sim.state.start, 0);
  assert.equal(ofType(r.events, 'go').length, 0);
});

test('a false start: 8 then 9 and no car; START twice restarts', () => {
  const r = rig();
  r.send({ cmd: 'press', key: 2 });
  r.run(500);
  r.send({ cmd: 'press', key: 2 });
  r.run(2500);
  assert.ok(r.sim.falseStart());
  r.run(1200); // (phase 8 lasts 0.98 s after the next 75 ms step)
  assert.equal(r.sim.state.start, 9);
  assert.deepEqual(ofType(r.events, 'false-start'), [{ type: 'false-start' }]);
  assert.equal(ofType(r.events, 'go').length, 0);
  r.startRace();
  assert.equal(ofType(r.events, 'go').length, 1);
});

test('pit lane and fuel: pit-mask edges in and out, fuel used per lap and filled in the pit', () => {
  const r = rig({ mode: 5, pitMs: 3000 });
  r.startRace();
  r.run(12000);
  const low = r.sim.state.fuel[1];
  assert.ok(low < 15, 'fuel goes down with each lap');
  r.sim.pit(2);
  r.run(1000);
  r.run(4000);
  assert.deepEqual(
    ofType(r.events, 'pit').map(e => [e.address, e.inPit]),
    [
      [2, true],
      [2, false]
    ]
  );
  assert.ok(
    ofType(r.events, 'fuel').some(e => (e.fuel as number[])[1] > low),
    'refuelled in the pit'
  );
});

test('the ignore mask: a masked car gives no records; the start light clears the mask', () => {
  const r = rig();
  r.startRace();
  r.send({ cmd: 'mask', mask: 0b10 });
  r.run(100);
  assert.equal(r.sim.state.mask, 2);
  const from = ofType(r.events, 'crossing').length;
  r.run(20000);
  const after = ofType(r.events, 'crossing').slice(from);
  assert.ok(after.length > 10);
  assert.ok(after.every(e => e.address !== 2));
  assert.ok(r.sim.crossings.some((c: Crossing) => c.masked && c.address === 2));
  r.startRace();
  assert.equal(r.sim.state.mask, 0, 'START cleared it: Timing must send it again');
});

test('"=101" resets the clock: the tracker starts an epoch, no lap spans it', () => {
  const r = rig({ cars: [{ address: 1, lapMs: 5000, noise: 0 }] });
  r.startRace();
  r.run(16000);
  r.send({ cmd: 'reset' });
  r.tracker.noteClockReset();
  r.run(12000);
  const epochs = ofType(r.events, 'epoch');
  assert.equal(epochs.length, 2);
  const crossings = ofType(r.events, 'crossing');
  const first = crossings.find(e => e.epoch === epochs[1].epoch)!;
  assert.equal(first.lapMs, null);
  assert.equal(first.spansEpoch, true);
  assert.ok(crossings.filter(e => e.epoch === epochs[1].epoch && e.lapMs !== null).every(e => e.lapMs === 5000));
});

test('ghost and pace car: the pace car drives only after PACE CAR (T1)', () => {
  const r = rig({
    cars: [
      { address: 1, lapMs: 5000, noise: 100 },
      { address: 7, lapMs: 6000, noise: 100 },
      { address: 8, lapMs: 7000, noise: 100 }
    ]
  });
  r.startRace();
  r.run(15000);
  const cars = () => new Set(ofType(r.events, 'crossing').map(e => e.car));
  assert.deepEqual([...cars()].sort(), ['driver', 'ghost']);
  r.send({ cmd: 'press', key: 1 });
  r.run(15000);
  assert.deepEqual([...cars()].sort(), ['driver', 'ghost', 'pace']);
});

test('Check Lanes: sensors 2 and 3 give sector times', () => {
  const r = rig({ checkLanes: true, cars: [{ address: 3, lapMs: 6000, noise: 0 }] });
  r.startRace();
  r.run(20000);
  const c = ofType(r.events, 'crossing');
  assert.deepEqual([...new Set(c.map(e => e.sector))].sort(), [1, 2, 3]);
  assert.ok(c.filter(e => e.sector !== 1 && e.splitMs !== null).every(e => e.splitMs === 2000));
  assert.ok(c.filter(e => e.lapMs !== null).every(e => e.lapMs === 6000));
});

test('the fake logs what it was sent: an unknown letter gets "#", a word off the allow-list is caught; hardware 8 ignores J', () => {
  const r = rig();
  r.sim.write(P.text('"X$'));
  assert.equal(ofType(r.events, 'unknown-command').length, 1);
  // a car-programming word off the allow-list (speed of the ghost car, address 6, which only the CU keys may set): acknowledged by the CU,
  // flagged by the fake. (Programming the cars 0-5 from the Garage is on the list: phase 7, below)
  r.sim.write(P.text('"J0<52' + P.checksum('0<52') + '$'));
  assert.equal(r.sim.violations.length, 2);
  r.sim.write(P.frame({ cmd: 'word', word: 6, address: 0, value: 9 }));
  assert.equal(r.sim.violations.length, 2);
  assert.deepEqual(r.sim.words.at(-1), { word: 6, address: 0, value: 9, repeat: 1 });
  // a wrong checksum is still carried out (the firmware does not check it) but logged
  r.sim.write(P.text('"T21$'));
  assert.equal(r.sim.log.at(-1).checksumOk, false);
  const h8 = rig({ version: '8001' });
  h8.sim.write(P.frame({ cmd: 'word', word: 6, address: 0, value: 9 }));
  assert.deepEqual(h8.sim.words, []);
  assert.ok(h8.frames.includes('J'), 'still acknowledged');
});

test('asleep: no answers, the host sees silence', () => {
  const r = rig();
  const n = r.frames.length;
  r.sim.sleep();
  r.run(2000);
  assert.equal(r.frames.length, n);
  r.sim.wake();
  r.run(100);
  assert.ok(r.frames.length > n);
});

test('asPort(): a Web Serial port of the PC-Unit (FTDI 0403:6001), virtual', async () => {
  const sim = createSim({ version: '5337' });
  const port = sim.asPort(5);
  assert.deepEqual(port.getInfo(), { usbVendorId: 0x0403, usbProductId: 0x6001, virtual: true });
  await port.open(P.SERIAL);
  assert.deepEqual(port.openedWith, P.SERIAL);
  const reader = port.readable.getReader(),
    writer = port.writable.getWriter();
  const framer = P.createFramer('serial');
  const ask = async (c: object) => {
    await writer.write(P.frame(c));
    for (;;) {
      const { value } = await reader.read();
      const f = framer.push(value);
      if (f.length) return P.decode(f[0]);
    }
  };
  assert.equal((await ask({ cmd: 'version' })).version, '5337');
  const st = await ask({ cmd: 'poll' });
  assert.equal(st.kind, 'status');
  assert.equal(st.extra, 0);
  assert.equal((await ask({ cmd: 'press', key: 2 })).kind, 'ack');
  await new Promise(res => setTimeout(res, 150)); // (the pending key is read at the CU's next 75 ms step)
  assert.equal((await ask({ cmd: 'poll' })).start, 1);
  reader.releaseLock();
  writer.releaseLock();
  await port.close();
  assert.equal(port.readable, null);
});

// ---- phase 7: car programming and the position tower ----
test('phase 7: the fake records car programming (J words 0/1/2): per car, acknowledged, on the allow-list; the pace car goes in', () => {
  const r = rig({ cars: [...[1, 2, 3, 4, 5, 6].map(a => ({ address: a, lapMs: 5000, noise: 0 })), { address: 8, lapMs: 6000, noise: 0 }] });
  r.sim.press(1); // (the pace car out)
  assert.equal(r.sim.state.paceCar, true);
  r.send({ cmd: 'program', setting: 'speed', address: 2, value: 12 });
  r.send({ cmd: 'program', setting: 'brake', address: 2, value: 7 });
  r.send({ cmd: 'program', setting: 'tank', address: 2, value: 10 });
  r.send({ cmd: 'program', setting: 'speed', address: 0, value: 3 });
  assert.deepEqual(r.sim.programmed, { 1: { speed: 3 }, 3: { speed: 12, brake: 7, tank: 10 } });
  assert.deepEqual(r.sim.violations, [], 'car programming from the Garage is on the allow-list');
  assert.ok(r.sim.log.every((l: { checksumOk: boolean }) => l.checksumOk));
  assert.deepEqual(r.sim.words.at(-1), { word: 0, address: 0, value: 3, repeat: 2 }, 'sent twice on the rails');
  assert.ok(r.frames.filter((f: string) => f === 'J').length >= 4, 'each one acknowledged');
  assert.equal(r.sim.state.paceCar, false, 'programming sends the pace car back to the pits');
  // the tank of cars 5 and 6 (addresses 4/5) is not taken from firmware 3.36; 3.31 takes it
  r.send({ cmd: 'program', setting: 'tank', address: 5, value: 4 });
  r.send({ cmd: 'program', setting: 'speed', address: 5, value: 9 });
  assert.deepEqual(r.sim.programmed[6], { speed: 9 });
  assert.deepEqual(r.sim.ignored, [{ address: 6, setting: 'tank', value: 4 }]);
  const old = rig({ version: '5331' });
  old.send({ cmd: 'program', setting: 'tank', address: 4, value: 4 });
  assert.deepEqual(old.sim.programmed, { 5: { tank: 4 } });
  // hardware 8 ignores J: nothing is programmed
  const h8 = rig({ version: '8001' });
  h8.send({ cmd: 'program', setting: 'speed', address: 0, value: 5 });
  assert.deepEqual(h8.sim.programmed, {});
});

test('phase 7: the fake shows the position tower: positions, the leader lap (the low nibble shows it), finished, cleared by 6/0/9, not by START with a host', () => {
  const r = rig();
  r.send({ cmd: 'word', word: 6, address: 2, value: 1 });
  r.send({ cmd: 'word', word: 6, address: 0, value: 2 });
  for (const w of P.lapWords(37)) r.send(w);
  r.send({ cmd: 'word', word: 7, address: 2, value: 1 });
  assert.deepEqual(r.sim.tower, { positions: { 3: 1, 1: 2 }, lap: 37, finished: [3] });
  // the high nibble alone does not change what is shown
  r.send(P.lapWords(52)[0]);
  assert.equal(r.sim.tower.lap, 37);
  r.send(P.lapWords(52)[1]);
  assert.equal(r.sim.tower.lap, 52);
  r.send({ cmd: 'word', word: 6, address: 0, value: 9 });
  assert.deepEqual(r.sim.tower, { positions: {}, lap: null, finished: [] });
  r.send({ cmd: 'word', word: 6, address: 4, value: 3 });
  r.send({ cmd: 'press', key: 2 });
  r.run(100);
  assert.deepEqual(r.sim.tower.positions, { 5: 3 }, 'START keeps the tower once a host has spoken [FW §3.1 step 3]');
  assert.deepEqual(r.sim.violations, []);
});

// (performance review, finding 6) a long session: the fake's records are rings of the newest entries (a log entry per poll was 28 MB an hour),
// a word off the allow-list is still kept, and the totals still count every entry
test('a long session: the log, the crossings and the words stay bounded, violations and totals are kept', () => {
  const r = rig();
  r.startRace();
  r.sim.write(P.text('"J0<52' + P.checksum('0<52') + '$')); // (a word off the allow-list)
  r.run(30 * 60000); // (30 minutes: about 180 000 polls)
  for (let i = 0; i < 6000; i++) r.sim.write(P.frame({ cmd: 'word', word: 6, address: 0, value: 1 + (i % 8) }));
  assert.ok(r.sim.log.length <= 5000, `log: ${r.sim.log.length} entries`);
  assert.ok(r.sim.crossings.length <= 5000, `crossings: ${r.sim.crossings.length}`);
  assert.ok(r.sim.words.length <= 5000, `words: ${r.sim.words.length}`);
  assert.ok(
    r.sim.totals.log > 100000 && r.sim.totals.crossings >= r.sim.crossings.length && r.sim.totals.words > r.sim.words.length,
    JSON.stringify(r.sim.totals)
  );
  assert.ok(r.sim.violations.length >= 1, 'the word off the allow-list is still in the violations');
});

// ---- what the firmware study [FW] (firmware/hw8/docs/v339-logic.md) says the CU does, modelled by the fake ----
test('[FW] one pending key read every 75 ms: two START back to back only arm (C7); 250 ms apart they arm and count', () => {
  const r = rig();
  r.send({ cmd: 'press', key: 2 });
  r.send({ cmd: 'press', key: 2 }); // (replaces the first before the CU's next step)
  r.run(1000);
  assert.equal(r.sim.state.start, 1, 'only armed: the start hangs at all red');
  r.send({ cmd: 'press', key: 1 });
  r.run(200);
  assert.equal(r.sim.state.start, 0, 'ESC releases');
  r.send({ cmd: 'press', key: 2 });
  r.run(250);
  r.send({ cmd: 'press', key: 2 });
  r.run(300);
  assert.equal(r.sim.state.sm, 'count');
});

test('[FW] the start: lights 1.05 s apart, phase 7 (lights out) 1.05 s, the mask 0xFF while armed and 0 at lights out (C8, C26)', () => {
  const r = rig();
  r.send({ cmd: 'mask', mask: 0b100 });
  r.run(50);
  r.send({ cmd: 'press', key: 2 });
  r.run(300);
  assert.equal(r.sim.state.mask, 0xff, 'arming ignores every crossing');
  r.send({ cmd: 'press', key: 2 });
  const t0 = r.now();
  const at: Record<number, number> = {};
  for (let k = 0; k < 800 && r.sim.state.start !== 0; k++) {
    r.run(10);
    at[r.sim.state.start] ??= r.now() - t0;
  }
  assert.ok(Math.abs(at[7] - at[6] - 1050) <= 100 && Math.abs(at[3] - at[2] - 1050) <= 100, JSON.stringify(at));
  assert.equal(r.sim.state.mask, 0, 'lights out zeroed the mask');
  const go = ofType(r.events, 'go');
  assert.equal(go.length, 1);
});

test('[FW] a false start: the lowest address with throttle; its lamp blinks in phase 9 (C20); START arms again', () => {
  const r = rig();
  r.send({ cmd: 'press', key: 2 });
  r.run(300);
  r.send({ cmd: 'press', key: 2 });
  r.run(1500);
  r.sim.throttle(5, 3);
  r.sim.throttle(3, 9);
  r.run(1200);
  assert.equal(r.sim.state.start, 9);
  assert.equal(r.sim.state.falseStarter, 3);
  assert.equal(r.sim.state.lamp, 4, 'car 3 blinks L4');
  r.send({ cmd: 'press', key: 2 });
  r.run(200);
  assert.equal(r.sim.state.start, 1, 'armed again');
});

test('[FW] with a host: arming keeps the clock; J6091 then START fills the tanks; the lane button sets the starting fuel (C14, C16)', () => {
  const r = rig({ mode: 5, cars: [{ address: 1, lapMs: 1000, noise: 0 }] });
  r.startRace();
  r.run(5000);
  const used = r.sim.state.fuel[0];
  assert.ok(used < 14);
  const clock = r.sim.state.clock;
  r.send({ cmd: 'press', key: 2 });
  r.run(300);
  assert.equal(r.sim.state.start, 1);
  assert.ok(r.sim.state.clock >= clock, 'the clock ran on');
  assert.equal(r.sim.state.fuel[0], used, 'no refill without J6091');
  r.send({ cmd: 'press', key: 1 });
  r.run(300);
  r.send({ cmd: 'word', word: 6, address: 0, value: 9 });
  r.send({ cmd: 'press', key: 2 });
  r.run(300);
  assert.equal(r.sim.state.fuel[0], 14, 'J6091: filled at arming');
  assert.ok(r.sim.lane(1));
  assert.ok(r.sim.lane(1));
  assert.equal(r.sim.state.fuel[0], 10, 'two presses: 14 → 12 → 10');
});

test('[FW] an empty tank: the car is slowed and its crossings are dropped until it refuels (C15)', () => {
  const r = rig({ mode: 5, fuelPerLap: 7, cars: [{ address: 2, lapMs: 1000, noise: 0 }] });
  r.startRace();
  r.run(3000);
  assert.equal(r.sim.state.fuel[1], 0);
  const n = ofType(r.events, 'crossing').length;
  r.run(5000);
  assert.equal(ofType(r.events, 'crossing').length, n, 'no crossings while empty');
  assert.ok(r.sim.crossings.some((c: Crossing & { empty?: boolean }) => c.empty));
});

test('[FW] the CU ranks the cars itself and sends its own tower words (C13); = 2x ranks by best lap (C12)', () => {
  const r = rig({
    cars: [
      { address: 1, lapMs: 2000, noise: 0 },
      { address: 2, lapMs: 1500, noise: 0 }
    ]
  });
  r.startRace();
  r.run(9000);
  const own = r.sim.words.filter((w: { own?: boolean }) => w.own);
  assert.ok(own.length >= 2 && own.every((w: { word: number }) => w.word === 6));
  assert.equal(r.sim.tower.positions[2], 1, 'the faster car leads on the tower');
  r.send({ cmd: 'reset', clear: false, best: true });
  assert.equal(r.sim.state.rankBest, true);
});

test('[FW] a saving word aborts a start and takes the pace car in; a T sent meanwhile acts afterwards; hardware 8 short circuit 10, 11', () => {
  const r = rig();
  r.send({ cmd: 'press', key: 2 });
  r.run(300);
  r.sim.write(P.frame({ cmd: 'program', setting: 'speed', address: 1, value: 9 }));
  r.run(100);
  assert.equal(r.sim.state.sm, 'save');
  assert.equal(r.sim.state.start, 0, 'the start is aborted');
  r.send({ cmd: 'press', key: 1 });
  r.run(600);
  assert.equal(r.sim.state.paceCar, false, 'not read during the save');
  r.run(1200);
  assert.equal(r.sim.state.paceCar, true, 'the pending key acts after the save');
  const h8 = rig({ version: '8001' });
  h8.sim.short();
  h8.run(100);
  assert.equal(h8.sim.state.start, 10);
  h8.run(3200);
  assert.equal(h8.sim.state.start, 11);
  h8.run(1000);
  assert.equal(h8.sim.state.start, 0);
  assert.deepEqual(
    ofType(h8.events, 'short').map(e => e.on),
    [true, false]
  );
  assert.equal(ofType(h8.events, 'link-error').length, 0, 'start light 10/11 is not a broken frame');
});

test('[FW] the CU keys: FUEL opens on car 1 tank level, steps, START writes all six (C17); CODE and a lane button code a car (C18)', () => {
  const r = rig();
  r.send({ cmd: 'program', setting: 'tank', address: 0, value: 2 }); // (car 1's tank to level 1)
  r.run(1700);
  r.send({ cmd: 'cukey', key: 7 });
  r.run(250);
  assert.deepEqual(r.sim.state.level, { kind: 'tank', k: 0 });
  for (let k = 0; k < 4; k++) {
    r.send({ cmd: 'cukey', key: 7 });
    r.run(250);
  }
  r.send({ cmd: 'press', key: 2 });
  r.run(250);
  assert.deepEqual(r.sim.state.tankValue, [6, 6, 6, 6, 6, 6], 'level 5: k + 2 = 6 on every car, 5 and 6 too');
  assert.equal(r.sim.state.sm, 'save');
  r.run(1600);
  r.send({ cmd: 'cukey', key: 8 });
  r.run(250);
  r.send({ cmd: 'cukey', key: 8 });
  r.run(250);
  assert.ok(r.sim.lane(4));
  r.run(4000);
  assert.deepEqual(r.sim.state.coded, [{ address: 4, reps: 2 }]);
  assert.deepEqual(r.sim.violations, []);
});
