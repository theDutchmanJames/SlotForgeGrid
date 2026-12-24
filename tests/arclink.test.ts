'use strict';
// Scalextric Pro (ARC Pro): the link (renderer/arclink.ts) over the virtual powerbase (renderer/arcsim.ts), in virtual time. The writer (one write in
// flight, the newest frame wins, the stops first, the safe frame before the notifications), the model and mode checks, the countdown, laps from
// the base clock, car control by the power multiplier, pause and resume, Stop all cars, a lost link (the cars keep going; reconnect stops them
// first and stays paused; held crossings are counted and flagged), silence as a fault, a track fault, the ghost, the car ID and closing.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeClock } = require('./support/arcclock.js');
const { createSim } = require('../renderer/arcsim.js');
const { createLink } = require('../renderer/arclink.js');
const B = require('../renderer/arcble.js');

function setup(sim: any = {}, o: any = {}) {
  // any: the sim's options and the link's (tests)
  const clock = fakeClock();
  const base = createSim({ clock, cars: [{ lapMs: 6000 }, { lapMs: 6500, lane: 2 }], ...sim });
  const link = createLink(base, { clock, ...o });
  const events: any[] = []; // any: the link's events
  link.on((e: any) => events.push(e)); // any: an event
  const laps = (n?: number) =>
    events.flatMap(e => (e.type === 'lapEvent' ? [e.event] : [])).filter(e => e.type === 'lap' && (n === undefined || e.car === n));
  return { clock, base, link, events, laps };
}
async function connected(sim: any = {}, o: any = {}) {
  // any: options (tests)
  const s = setup(sim, o);
  const p = s.link.connect();
  await s.clock.advance(1000);
  assert.equal(await p, true);
  return s;
}
async function raceStarted(sim: any = {}) {
  // any: the sim's options (tests)
  const s = await connected(sim);
  s.link.beginCountdown();
  await s.clock.advance(3000);
  s.link.go();
  await s.clock.advance(200);
  return s;
}

test('connect: the safe frame is written before the notifications are switched on', async () => {
  const clock = fakeClock();
  const base = createSim({ clock, cars: [{}] });
  const order: string[] = [];
  const t = {
    ...base,
    virtual: true,
    canAutoReconnect: true,
    connect: base.connect,
    reconnect: base.reconnect,
    disconnect: base.disconnect,
    onDisconnect: base.onDisconnect,
    writeCarId: base.writeCarId,
    async writeCommand(f: Uint8Array) {
      order.push('write ' + f[0]);
      return base.writeCommand(f);
    },
    async startNotifications(h: any) {
      // any: the handlers
      order.push('notify');
      return base.startNotifications(h);
    }
  };
  const link = createLink(t, { clock });
  const p = link.connect();
  await clock.advance(1000);
  assert.equal(await p, true);
  assert.deepEqual(order.slice(0, 2), ['write 1', 'notify']);
  assert.deepEqual(Array.from(base.writes[0].slice(1, 7)), [0, 0, 0, 0, 0, 0], 'every car at power 0');
  assert.equal(link.phase, 'idle');
  assert.equal(base.anyCarMoving(), false);
  assert.match(link.firmwareText(), /ARC Pro · Bluetooth 2\.6 · base 2\.4 · digital/);
});

test('connect refuses an ARC One / ARC Air, and a powerbase in analogue mode', async () => {
  const a = setup({ model: 'Scalextric ARC AIR' });
  const p = a.link.connect();
  await a.clock.advance(1000);
  assert.equal(await p, false);
  assert.equal(a.link.link.refusal, 'unsupportedModel');
  assert.equal(a.link.link.error, 'Grid races the ARC Pro only.');
  assert.equal(a.base.writes.length, 0, 'nothing written to it');
  assert.equal(a.link.phase, 'disconnected');
  const b = setup({ digital: false });
  const q = b.link.connect();
  await b.clock.advance(4000);
  assert.equal(await q, false);
  assert.equal(b.link.link.refusal, 'analogueMode');
  assert.equal(b.link.link.error, 'This powerbase is in analogue mode. Switch it to digital and connect again.');
});

test('the writer: one write in flight, the newest frame replaces a queued one', async () => {
  const s = await raceStarted();
  let inFlight = 0,
    most = 0;
  const w = s.base.writeCommand;
  s.base.writeCommand = async (f: Uint8Array) => {
    inFlight++;
    most = Math.max(most, inFlight);
    try {
      return await w(f);
    } finally {
      inFlight--;
    }
  };
  const before = s.base.writes.length;
  for (let p = 10; p <= 60; p += 5) s.link.setLimit(1, p);
  await s.clock.advance(1000);
  assert.equal(most, 1, 'never two writes at once');
  assert.ok(s.base.writes.length - before <= 2, `coalesced: ${s.base.writes.length - before} writes for 11 changes`);
  assert.equal(s.base.writes.at(-1)[1], 60, 'the newest wins');
  assert.equal(s.link.setCars([{ limit: 60 }, {}, {}, {}, {}, {}]), false, 'nothing changed: nothing written');
});

test('Stop all cars jumps the queue: hold, then the power off; nothing queued goes after it', async () => {
  const s = await raceStarted();
  s.link.setLimit(1, 40); // (in flight)
  s.link.setLimit(2, 41); // (queued)
  const p = s.link.stopAll();
  await s.clock.advance(1000);
  assert.equal(await p, true);
  assert.equal(s.link.phase, 'paused');
  assert.deepEqual(
    s.base.writes.slice(-2).map((w: Uint8Array) => w[0]),
    [3, 4]
  );
  assert.deepEqual(Array.from(s.base.writes.at(-2).slice(1, 7)), [0, 0, 0, 0, 0, 0]);
  assert.equal(s.base.writes.filter((w: Uint8Array) => w[2] === 41).length, 0, 'the queued frame was dropped');
  assert.equal(s.base.anyCarMoving(), false);
});

test('countdown holds the cars and reports a jump start; green releases them', async () => {
  const s = await connected({
    cars: [
      { lapMs: 6000, eager: true },
      { lapMs: 6500, lane: 2 }
    ]
  });
  s.link.beginCountdown();
  await s.clock.advance(2000);
  assert.equal(s.base.currentState, 1);
  assert.equal(s.base.anyCarMoving(), false, 'held at power 0 during the countdown');
  assert.ok(s.events.some(e => e.type === 'jumpStart' && e.car === 1));
  assert.ok(!s.events.some(e => e.type === 'jumpStart' && e.car === 2), 'a driver who waits for green is no jump start');
  s.link.go();
  await s.clock.advance(500);
  assert.equal(s.base.currentState, 3);
  assert.equal(s.base.anyCarMoving(), true);
});

test('laps come from the base clock and match the real laps', async () => {
  const s = await raceStarted();
  const late: number[] = []; // (how long before it was reported each crossing was, on the host clock)
  s.link.on((e: any) => {
    // any: an event
    if (e.type === 'lapEvent' && e.event.type === 'lap') late.push(s.clock.now() - s.link.hostOf(e.event.atTicks));
  });
  await s.clock.advance(60000);
  const truth = s.base.trueLaps[0],
    counted = s.laps(1);
  assert.ok(truth >= 9);
  assert.ok(counted.length === truth || counted.length === truth - 1, `counted ${counted.length} of ${truth}`);
  for (const l of counted.slice(1)) assert.ok(Math.abs(l.lapTicks - 600) <= 2, `lap ${l.lapTicks} ticks`);
  assert.ok(s.laps(2).every((l: any) => l.lane === 2)); // any: a lap event
  // the host time of a crossing: never later than its report, and at most one rotation (1.8 s) before it
  assert.ok(late.length > 10 && late.every(d => d >= 0 && d <= 1900), 'mapped to the host clock: ' + late.join(', '));
});

test('a limit slows a car; holding a car stops it while the clock runs', async () => {
  const s = await raceStarted();
  s.link.setLimit(1, 32);
  await s.clock.advance(500);
  assert.equal(s.base.writes.at(-1)[1], 32);
  s.link.holdCar(1, true);
  await s.clock.advance(500);
  const ticks = s.base.clockValueTicks,
    pos = s.base.cars[0].position;
  await s.clock.advance(3000);
  assert.equal(s.base.cars[0].position, pos, 'car 1 held');
  assert.ok(s.base.clockValueTicks > ticks, 'the clock runs');
  assert.notEqual(s.base.cars[1].position, 0.5, 'car 2 races on');
});

test('pause holds and cuts the power; resume goes on with the same clock', async () => {
  const s = await raceStarted();
  await s.clock.advance(10000);
  const p = s.link.pause();
  await s.clock.advance(500);
  await p;
  assert.deepEqual(
    s.base.writes.slice(-2).map((w: Uint8Array) => w[0]),
    [3, 4]
  );
  const ticks = s.base.clockValueTicks;
  await s.clock.advance(5000);
  assert.equal(s.base.anyCarMoving(), false);
  assert.equal(s.base.clockValueTicks, ticks, 'the clock is paused');
  s.link.resume();
  await s.clock.advance(1000);
  assert.ok(s.base.clockValueTicks > ticks && s.base.clockValueTicks < ticks + 120, 'it continues, not reset');
});

test('a lost link while racing: the cars keep going, the link says so; reconnecting stops them first and stays paused', async () => {
  const s = await raceStarted();
  await s.clock.advance(20000);
  const before = s.laps(1).length;
  s.base.available = false;
  s.base.dropLink();
  const lost = s.events.find(e => e.type === 'linkLost');
  assert.ok(lost && lost.raceWasLive);
  assert.equal(s.link.phase, 'offline');
  await s.clock.advance(4000); // (less than one lap)
  assert.equal(s.base.anyCarMoving(), true, 'the real powerbase keeps the cars going over a dead link');
  s.base.available = true;
  await s.clock.advance(6000); // (the automatic reconnect, 1 s apart, then the wait for the held crossings)
  assert.ok(s.events.some(e => e.type === 'reconnected' && e.raceWasLive));
  assert.equal(s.link.phase, 'paused', 'paused for the Race Director');
  assert.equal(s.base.anyCarMoving(), false);
  const after = s.base.writes.slice(-2).map((w: Uint8Array) => w[0]);
  assert.deepEqual(after, [3, 4], 'hold (state 3, every power 0), then state 4, first thing');
  assert.deepEqual(Array.from(s.base.writes.at(-2).slice(1, 7)), [0, 0, 0, 0, 0, 0]);
  const back = s.laps(1).slice(before);
  assert.ok(
    back.some((l: any) => l.flags.includes('acrossLinkGap')),
    'the lap across the gap is flagged'
  ); // any: a lap event
  assert.equal(s.laps(1).length, s.base.trueLaps[0], 'no lap lost: the crossing held by the powerbase was counted');
});

test('a long drop loses laps, and the long lap is flagged', async () => {
  const s = await raceStarted();
  await s.clock.advance(20000);
  s.base.available = false;
  s.base.dropLink();
  await s.clock.advance(15000); // (two laps and more: only the latest crossing survives)
  s.base.available = true;
  await s.clock.advance(8000);
  assert.ok(s.laps(1).length < s.base.trueLaps[0], 'laps were lost, as on the real powerbase');
  assert.ok(s.laps(1).some((l: any) => l.flags.includes('possibleMissedLap'))); // any: a lap event
});

test('silence is a fault: 1.5 s unstable, 3 s lost; steady again when it talks', async () => {
  const s = await raceStarted();
  s.base.silence();
  await s.clock.advance(1700);
  assert.ok(s.events.some(e => e.type === 'linkUnstable'));
  assert.equal(s.link.unstable, true);
  await s.clock.advance(1600);
  assert.ok(s.events.some(e => e.type === 'linkLost'));
  await s.clock.advance(6000);
  assert.ok(
    s.events.some(e => e.type === 'reconnected'),
    'it reconnects by itself'
  );
});

test('a track fault: the fault phase, cleared, then resume', async () => {
  const s = await raceStarted();
  s.base.injectFault(1);
  await s.clock.advance(500);
  assert.equal(s.link.phase, 'fault');
  assert.equal(s.base.anyCarMoving(), false);
  assert.throws(() => s.link.resume(), /track fault/);
  const p = s.link.clearFault();
  await s.clock.advance(500);
  await p;
  assert.equal(s.link.phase, 'paused');
  s.link.resume();
  await s.clock.advance(500);
  assert.equal(s.base.anyCarMoving(), true);
});

test('the constant-speed ghost: app-driven, capped by the yellow flag', async () => {
  const s = await raceStarted();
  s.link.setGhost(2, 30);
  await s.clock.advance(400);
  assert.equal(s.base.writes.at(-1)[2], 0x80 | 30);
  s.link.setYellowCap(20);
  await s.clock.advance(400);
  assert.equal(s.base.writes.at(-1)[2], 0x80 | 20);
  assert.equal(s.base.writes.at(-1)[1], 20);
  s.link.setGhost(2, null);
  s.link.setYellowCap(null);
  await s.clock.advance(400);
  assert.equal(s.base.writes.at(-1)[2], 63);
});

test('car ID programming: only with no race on, the ID then 0', async () => {
  const s = await connected();
  const p = s.link.programCarId(4);
  await s.clock.advance(3000);
  await p;
  assert.deepEqual(s.base.carIdWrites, [4, 0]);
  s.link.beginCountdown();
  await assert.rejects(() => s.link.programCarId(2), /no race is on/);
});

test('car ID programming after a race: the power is on, every car held, before the ID is written', async () => {
  const s = await raceStarted();
  const f = s.link.finish();
  await s.clock.advance(500);
  await f;
  assert.equal(s.base.writes.at(-1)[0], 4, 'a race ends without power');
  const p = s.link.programCarId(4);
  await s.clock.advance(3000);
  await p;
  assert.deepEqual([...s.base.writes.at(-1).slice(0, 7)], [1, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(s.base.carIdWrites, [4, 0]);
});

test('car calibration: one car drives at the slider’s speed with no race on, the others stand; it ends with a stop and with a race', async () => {
  const s = await raceStarted();
  assert.throws(() => s.link.calibrate(1, 30), /no race is on/);
  const f = s.link.finish();
  await s.clock.advance(500);
  await f;
  s.link.calibrate(2, 30);
  await s.clock.advance(500);
  assert.deepEqual([...s.base.writes.at(-1).slice(0, 7)], [1, 0, 19, 0, 0, 0, 0], 'the power on again, only car 2 at 30 %');
  assert.equal(s.link.calibrating, 2);
  s.link.calibrate(2, null);
  await s.clock.advance(500);
  assert.equal(s.base.anyCarMoving(), false, 'stopped');
  s.link.calibrate(1, 50);
  await s.clock.advance(500);
  const p = s.link.stopAll();
  await s.clock.advance(500);
  await p;
  assert.equal(s.base.anyCarMoving(), false, 'Stop all cars stops it too');
  s.link.calibrate(1, 50);
  await s.clock.advance(500);
  assert.equal(s.base.anyCarMoving(), true);
  s.link.beginCountdown();
  await s.clock.advance(500);
  assert.equal(s.link.calibrating, 0);
  assert.equal(s.base.anyCarMoving(), false, 'a race starts: every car is held');
});

test('close: the cars held and the power off before disconnecting', async () => {
  const s = await raceStarted();
  const p = s.link.close();
  await s.clock.advance(1000);
  await p;
  assert.equal(s.link.phase, 'disconnected');
  assert.equal(s.base.anyCarMoving(), false);
  assert.deepEqual(
    s.base.writes.slice(-2).map((w: Uint8Array) => w[0]),
    [3, 4]
  );
});

test('the controllers that are switched on, per car ID; the capture log', async () => {
  const s = await connected({ cars: [{}, undefined, undefined, { lane: 2 }] });
  const on = s.link.controllers().filter((c: any) => c.online); // any: a controller row
  assert.deepEqual(
    on.map((c: any) => c.address), // any: a controller row
    [1, 4]
  );
  assert.ok(s.link.lines.some((l: string) => /->\s+20 B\s+01 00/.test(l) && l.includes('[command]')));
  assert.ok(s.link.lines.some((l: string) => /<-\s+20 B/.test(l) && l.includes('[throttle]')));
  // the capture saves as the other devices' (Hardware.capture) and reads back
  const H = require('../renderer/hardware.js');
  const text = H.capture({ device: 'Scalextric Pro (ARC Pro)', when: new Date(), omitted: 0 }, s.link.lines);
  const got = H.inspectCapture(text);
  assert.ok(got.chunks >= 3 && got.bytes >= 60, JSON.stringify(got));
});

test('state 5 and the power bit 0x40 are never written, whatever happens', async () => {
  const s = await raceStarted();
  s.link.setLimit(1, 10);
  s.link.holdCar(2, true);
  s.base.dropLink();
  await s.clock.advance(8000);
  const p = s.link.pause();
  await s.clock.advance(1000);
  await p;
  const q = s.link.stopAll();
  await s.clock.advance(1000);
  await q;
  assert.ok(s.base.writes.length > 5);
  for (const w of s.base.writes) {
    assert.equal(w.length, 20);
    assert.ok(w[0] <= 4, 'state ' + w[0]);
    for (let i = 1; i <= 6; i++) assert.equal(w[i] & 0x40, 0);
  }
});

test('over Web Bluetooth (a fake BluetoothDevice): connect, notifications, writes, a lost link and back', async () => {
  const clock = fakeClock();
  const sim = createSim({ clock, cars: [{}, {}] });
  const dev = B.fakeDevice(sim);
  const t = B.createTransport({ bluetooth: { requestDevice: async () => dev } });
  const link = createLink(t, { clock });
  const p = link.connect();
  await clock.advance(1500);
  assert.equal(await p, true);
  assert.equal(link.info.model, 'Scalextric ARC PRO');
  assert.equal(sim.writes[0][0], 1, 'the safe frame first');
  link.beginCountdown();
  await clock.advance(1000);
  link.go();
  await clock.advance(10000);
  assert.ok(link.controllers().filter((c: any) => c.online).length === 2); // any: a controller row
  assert.equal(dev.gattOps.max, 1, 'one GATT write at a time');
  sim.dropLink();
  assert.equal(link.phase, 'offline');
  await clock.advance(6000);
  assert.equal(link.phase, 'paused', 'back by itself, paused');
  assert.deepEqual(
    sim.writes.slice(-2).map((w: Uint8Array) => w[0]),
    [3, 4]
  );
  const refused = B.createTransport({ bluetooth: { requestDevice: async () => ({ ...dev, name: 'DfuArcBL' }) } });
  await assert.rejects(() => refused.connect(), /not a Scalextric ARC powerbase/);
});
