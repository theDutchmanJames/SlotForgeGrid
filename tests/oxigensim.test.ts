'use strict';
// The virtual oXigen dongle (renderer/oxigensim.ts) through the real protocol: sim -> Framer -> decodeRecord -> CarTrackers.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../renderer/oxigenprotocol.js');
const { createSim } = require('../renderer/oxigensim.js');
type Ev = { type: string; id: number; [k: string]: unknown };

// a sim on a hand-driven clock, wired to a framer and trackers as the link will be
function rig(o: Record<string, unknown> = {}) {
  let T = 0;
  let seed = 1;
  const random = () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);
  const sim = createSim({ now: () => T, random, ...o });
  const framer = new P.Framer({ layout: o.layout || 'v4' }),
    trackers = new P.CarTrackers({ layout: o.layout || 'v4' });
  const items: { kind: string; [k: string]: unknown }[] = [],
    events: Ev[] = [],
    chunks: Uint8Array[] = [];
  sim.onData((b: Uint8Array) => {
    chunks.push(b);
    for (const it of framer.push(b)) {
      items.push(it);
      if (it.kind === 'record') events.push(...trackers.push(P.decodeRecord(it.bytes, { layout: o.layout || 'v4' }), T));
    }
  });
  const send = (state: Record<string, unknown>) => {
    if (state.race) trackers.setRaceState(state.race);
    sim.write(P.encodeTx(state));
  };
  const run = (ms: number) => {
    const end = T + ms;
    while (T < end) {
      T = Math.min(end, T + 10);
      sim.tick(T);
    }
    events.push(...trackers.tick(T));
  };
  const laps = (id: number) => events.filter(e => e.type === 'lap' && e.id === id);
  return { sim, framer, trackers, items, events, chunks, send, run, laps, now: () => T };
}
// connect, sync, stop, then start: as the link will do it
function racing(o: Record<string, unknown> = {}) {
  const r = rig(o);
  r.framer.expectVersion();
  r.sim.write(P.versionQuery());
  r.sim.write(P.syncFrame());
  r.send({ race: 'stop' });
  r.run(50);
  r.send({ race: 'run', maxSpeed: 200 });
  return r;
}

test('silent until the sync frame; answers the version query', () => {
  const r = rig();
  r.run(500);
  assert.equal(r.chunks.length, 0, 'no records before sync');
  r.framer.expectVersion();
  r.sim.write(P.versionQuery());
  assert.deepEqual(
    r.items.map(i => [i.kind, i.text]),
    [['version', '4.14']] // (the newest published dongle, 4.14a)
  );
  r.send({ race: 'stop' });
  r.run(500);
  assert.equal(r.chunks.length, 1, 'a state frame is not the sync');
  r.sim.write(P.syncFrame());
  assert.equal(r.sim.synced, true);
  r.run(100);
  assert.equal(r.chunks.length, 11, 'then one record every 10 ms');
  const v = rig({ version: [4, 18] });
  v.framer.expectVersion();
  v.sim.write(P.versionQuery());
  assert.equal(v.items[0].text, '4.18');
});
test('not activated: ACTIVENOT, and nothing after sync', () => {
  const r = rig({ activated: false });
  r.framer.expectVersion();
  r.sim.write(P.versionQuery());
  assert.deepEqual(r.items, [{ kind: 'activenot' }]);
  r.sim.write(P.syncFrame());
  r.run(200);
  assert.equal(r.items.length, 1);
});
test('the 0x61 stop-with-pit-bits frame also syncs', () => {
  const r = rig();
  r.sim.write(P.encodeTx({ race: 'stop', pit: 'none' }));
  assert.equal(r.sim.synced, true);
  assert.equal(r.sim.state, 'stop');
});
test('records every 10 ms, the cars in turn (round robin), each about every 10 ms x cars', () => {
  const r = rig({ cars: 4 });
  r.sim.write(P.syncFrame());
  r.run(400);
  const ids = r.items.filter(i => i.kind === 'record').map(i => (i.bytes as Uint8Array)[1]);
  assert.equal(ids.length, 40);
  assert.deepEqual(ids.slice(0, 8), [1, 2, 3, 4, 1, 2, 3, 4]);
  assert.equal(r.framer.stats.resyncs, 0);
  assert.equal(r.sim.cars.length, 4);
  assert.equal(createSim({ cars: 50 }).cars.length, 39, 'at most 39 cars');
});
test('a race round trip: laps from the totals, timed by the dongle race timer, no glitches', () => {
  const r = racing({ cars: 3 });
  r.run(60000);
  for (const c of r.sim.cars) {
    const laps = r.laps(c.id);
    assert.ok(c.laps >= 9, `car ${c.id} drove ${c.laps} laps`);
    assert.equal(laps.length, c.laps, 'one lap event per lap');
    assert.deepEqual(
      laps.map(e => e.laps),
      Array.from({ length: c.laps }, (_, i) => i + 1)
    );
    for (const e of laps) {
      assert.equal(e.source, 'timer');
      assert.ok((e.lapMs as number) >= 4000 && (e.lapMs as number) <= 7000, `lap time ${e.lapMs}`);
      assert.ok(Math.abs((e.fieldMs as number) - (e.lapMs as number)) <= 20, 'the lap field agrees with the timer');
      assert.equal(e.raceState, 'run');
      assert.equal(e.missed, 0);
    }
    assert.equal(r.trackers.get(c.id).status().laps, c.laps);
  }
  assert.equal(r.events.filter(e => e.type === 'glitch').length, 0);
  assert.equal(r.sim.maxSpeed, 200);
});
test('STOP: the cars stop counting; the stream goes on; Start after Stop zeroes laps and timer', () => {
  const r = racing({ cars: 2 });
  r.run(20000);
  r.send({ race: 'stop' });
  const frozen = r.sim.cars.map((c: { laps: number }) => c.laps),
    sent = r.sim.sent,
    timer = r.sim.timerCs;
  r.run(20000);
  assert.deepEqual(
    r.sim.cars.map((c: { laps: number }) => c.laps),
    frozen
  );
  assert.ok(r.sim.sent > sent + 1000, 'records keep coming');
  assert.equal(r.sim.timerCs, timer, 'the race timer stands');
  const before = r.events.length;
  r.send({ race: 'run' });
  assert.equal(r.sim.timerCs, 0);
  assert.deepEqual(
    r.sim.cars.map((c: { laps: number }) => c.laps),
    [0, 0]
  );
  r.run(12000);
  const after = r.events.slice(before).filter(e => e.type === 'lap');
  assert.ok(after.length >= 2);
  assert.equal(after.find(e => e.id === 1)?.laps, 1, 'the trackers restarted with the dongle');
  assert.equal(r.events.slice(before).filter(e => e.type === 'glitch' || e.type === 'rebaseline').length, 0);
});
test('PAUSE: cars and timer stand; a lap in the pause arrives as a burst on resume', () => {
  const r = racing({ cars: 1 });
  r.run(12000);
  r.send({ race: 'pause' });
  const laps = r.sim.car(1).laps,
    timer = r.sim.timerCs;
  r.run(10000);
  assert.equal(r.sim.car(1).laps, laps);
  assert.equal(r.sim.timerCs, timer);
  r.sim.lap(1);
  r.sim.lap(1);
  r.run(1000);
  assert.equal(r.laps(1).length, laps, 'held by the dongle');
  r.send({ race: 'run' });
  r.run(500);
  const burst = r.laps(1).at(-1)!;
  assert.equal(burst.step, 2);
  assert.equal(burst.burst, true);
  assert.equal(burst.lapMs, null);
  // the other hypothesis: laps in a pause sent at once
  const live = racing({ cars: 1, pauseLaps: 'live' });
  live.run(6000);
  live.send({ race: 'pause' });
  live.run(100);
  live.sim.lap(1);
  live.run(500);
  assert.equal(live.laps(1).at(-1)!.raceState, 'pause');
});
test('flag states keep the cars driving; the frame commands are recorded', () => {
  const r = racing({ cars: 2 });
  r.send({ race: 'flag-nolane', maxSpeed: 90, global: { code: 'minLap', value: 40 }, individual: { id: 2, code: 'maxSpeed', value: 120 } });
  assert.equal(r.sim.state, 'flag-nolane');
  assert.equal(r.sim.maxSpeed, 90);
  assert.equal(r.sim.commands['7'], 40);
  assert.equal(r.sim.commands['2:2'], 120);
  r.run(12000);
  assert.ok(r.laps(1).length >= 1);
  assert.equal(r.sim.txLog.at(-1).race, 'flag-nolane');
  assert.equal(r.sim.txLog[0].kind, 'version-query');
});
test('injections: pit, deslot, battery, track call, link', () => {
  const r = racing({ cars: 2 });
  r.run(1000);
  r.sim.pit(1);
  r.run(100);
  r.sim.pit(1, false);
  r.run(100);
  r.sim.deslot(2);
  r.run(100);
  r.sim.deslot(2, false);
  r.sim.battery(2);
  r.run(100);
  r.sim.trackCall(1);
  r.sim.link(2);
  r.run(3000);
  const kinds = (id: number) => r.events.filter(e => e.id === id && e.type !== 'lap' && e.type !== 'online').map(e => e.type);
  assert.deepEqual(kinds(1), ['pit-in', 'pit-out', 'trackcall', 'round']);
  assert.deepEqual(kinds(2), ['off-track', 'battery-low', 'on-track', 'link'], '(battery and on-track came in one record)');
});
test('injections: a controller reset gives a reset event and a lap with time 0', () => {
  const r = racing({ cars: 1 });
  r.run(7000);
  r.sim.reset(1);
  r.run(7000);
  assert.equal(r.events.filter(e => e.type === 'reset').length, 1);
  const reset = r.laps(1).find(e => e.resetLap);
  assert.ok(reset, 'a lap with lap time 0');
  assert.equal(reset!.lapMs, null);
  assert.equal(r.laps(1).length, r.sim.car(1).laps, 'it still counts');
});
test('injections: missed laps, a corrupt record, a short lap', () => {
  const r = racing({ cars: 1 });
  r.run(6000);
  r.sim.miss(1, 2);
  r.run(6000);
  const missed = r.laps(1).find(e => (e.missed as number) > 0)!;
  assert.equal(missed.step, 3);
  assert.equal(missed.lapMs, null);
  assert.equal(r.trackers.get(1).status().laps, r.sim.car(1).laps);
  r.sim.glitch(1, 500);
  r.run(100);
  assert.equal(r.events.filter(e => e.type === 'glitch').length, 1);
  assert.equal(r.trackers.get(1).status().laps, r.sim.car(1).laps, 'the corrupt total was not believed');
  r.sim.shortLap(1);
  r.run(6000);
  assert.equal(r.laps(1).at(-1)!.shortLaps, true);
});
test('injections: a controller offline for 15 s, then back', () => {
  const r = racing({ cars: 2 });
  r.run(1000);
  r.sim.offline(2);
  r.run(16000);
  assert.ok(r.events.some(e => e.type === 'offline' && e.id === 2));
  assert.ok(!r.events.some(e => e.type === 'offline' && e.id === 1));
  r.sim.offline(2, false);
  r.run(100);
  assert.equal(r.events.filter(e => e.type === 'online' && e.id === 2).length, 2);
});
test('the yellow dongle: records only after each PC frame, up to 3 behind a length byte', () => {
  const r = rig({ cars: 4, yellow: true });
  r.sim.write(P.syncFrame());
  r.run(500);
  const n = r.chunks.length;
  assert.equal(n, 1, 'the sync frame was answered; nothing pushed');
  assert.equal(r.chunks[0][0], 39);
  assert.equal(r.chunks[0].length, 40);
  r.send({ race: 'stop' });
  assert.equal(r.items.filter(i => i.kind === 'record').length, 6);
  assert.equal(r.framer.stats.prefixes, 2);
  assert.equal(r.framer.stats.resyncs, 0);
});
test('the 4.01/4.10a CRC mode is reported by the framer', () => {
  const r = rig({ crc: true });
  r.sim.write(P.syncFrame());
  r.run(200);
  assert.ok(r.items.some(i => i.kind === 'crc-suspected'));
  assert.equal(r.framer.stats.crcSuspected, true);
});
test('oXigen 3 layout round trip', () => {
  const r = racing({ cars: 2, layout: 'v3' });
  r.run(15000);
  assert.ok(r.laps(1).length >= 2);
  assert.equal(r.trackers.get(2).status().firmware.text, '3.16');
});
test('asPort: a Web Serial look-alike (VID 1FEE, PID 0002) carrying frames both ways', async () => {
  const sim = createSim({ cars: 2 });
  const port = sim.asPort(5);
  assert.deepEqual(port.getInfo(), { usbVendorId: 0x1fee, usbProductId: 0x0002, virtual: true });
  assert.equal(port.readable, null);
  await port.open({ baudRate: 9600 });
  await port.setSignals({ dataTerminalReady: true });
  assert.equal((await port.getSignals()).clearToSend, true);
  const writer = port.writable.getWriter();
  const framer = new P.Framer();
  framer.expectVersion();
  await writer.write(P.versionQuery());
  await writer.write(P.syncFrame());
  const reader = port.readable.getReader();
  const got: { kind: string }[] = [];
  const deadline = Date.now() + 3000;
  while (got.filter(i => i.kind === 'record').length < 4 && Date.now() < deadline) {
    const { value, done } = await reader.read();
    if (done) break;
    got.push(...framer.push(value));
  }
  assert.equal(got[0].kind, 'version');
  assert.ok(got.filter(i => i.kind === 'record').length >= 4);
  await writer.write(P.encodeTx({ race: 'stop' }));
  assert.equal(sim.state, 'stop');
  reader.releaseLock();
  writer.releaseLock();
  await port.close();
  assert.equal(port.readable, null);
  assert.equal(port.writable, null);
  assert.equal(port.sim, sim);
});
