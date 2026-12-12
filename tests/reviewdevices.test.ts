'use strict';
// Review findings of the device links, each reproduced before its fix: the oXigen limits and minimum lap after Start after Stop and a
// reconnect, with their round-robin re-send (oxigenlink.ts, OPP §4; the virtual dongle clears its command queues as the real one does); the
// Carrera pace car across a reconnect (carrerarace.ts: T1 is a toggle and the Control Unit keeps its state); a late Carrera reply taken as the
// answer to the next request (carreralink.ts).
const test = require('node:test');
const assert = require('node:assert/strict');

type Rec = Record<string, any>; // any: the stand-ins of these tests and what they record, read back by name
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// ---- oXigen ----
const OL = require('../renderer/oxigenlink.js');
const OS = require('../renderer/oxigensim.js');
require('../renderer/carcontrol.js');

async function oxRace(resendMs = 0) {
  const sim = OS.createSim({ cars: 2 });
  const link = OL.createLink({ keepAliveMs: 0 });
  assert.equal(await link.open(sim.asPort(), { virtual: true }), true);
  const r: Rec = { phase: 'ready', flag: '', logs: [] as Rec[] };
  const cars = [
    { lane: 0, address: 1, laps: [], bop: -20 }, // (hindered by Balance of Power: its top speed is limited)
    { lane: 1, address: 2, laps: [] }
  ];
  const eng = { cars };
  const ctx = {
    addressIndex: (a: number) => cars.findIndex(c => c.address === a),
    slotIndex: (s: number) => cars.findIndex(c => c.lane === s),
    eng: () => eng,
    notice: () => {},
    log: (kind: string, i: number, d: Rec) => r.logs.push({ kind, i, ...d }),
    phase: () => r.phase,
    flag: () => r.flag,
    crossCar() {},
    pitEdge() {},
    trackcall() {},
    timingFault() {},
    now: () => performance.now(),
    setup: { carControl: 'on' },
    minLapMs: () => 3000
  };
  const b = OL.bindRace(link, ctx, () => ({}), resendMs ? { resendMs } : undefined);
  return { sim, link, r, b };
}
// the individual commands the dongle saw from the first run frame on
const afterRun = (sim: Rec) => {
  const seq = sim.txLog.filter((d: Rec) => d.kind === 'state');
  const k = seq.findIndex((d: Rec) => d.race === 'run');
  return k < 0
    ? []
    : seq
        .slice(k)
        .filter((d: Rec) => d.individual)
        .map((d: Rec) => `${d.individual.id}:${d.individual.name}`);
};

test('oXigen: the limits and the minimum lap sent in the countdown are sent again after Start after Stop', async () => {
  const { sim, link, r, b } = await oxRace();
  try {
    await sleep(50);
    r.phase = 'countdown';
    b.sync();
    await sleep(300);
    const sent = sim.txLog.filter((d: Rec) => d.individual).map((d: Rec) => `${d.individual.id}:${d.individual.name}`);
    assert.ok(sent.includes('1:maxSpeed'), 'the limit goes out in the countdown');
    r.phase = 'running';
    b.sync();
    await sleep(300);
    const after = afterRun(sim);
    assert.ok(after.includes('1:maxSpeed'), 'the limit again after the run frame: ' + after.join(', '));
    assert.ok(after.includes('1:minLap') && after.includes('2:minLap'), 'the minimum lap again after the run frame');
    assert.ok(sim.commands['1:2'] > 0 && sim.commands['1:2'] < 255, 'the dongle holds the limit after the start');
    assert.ok(sim.commands['1:7'] > 0, 'the dongle holds the minimum lap after the start');
  } finally {
    b.off();
    await link.close();
  }
});

test('oXigen: the virtual dongle clears its command queues on Start after Stop, as the real one does (OPP §4)', async () => {
  const sim = OS.createSim({ cars: 1 });
  const link = OL.createLink({ keepAliveMs: 0 });
  await link.open(sim.asPort(), { virtual: true });
  try {
    link.carCommand(1, 'maxSpeed', 100);
    await sleep(200);
    assert.equal(sim.commands['1:2'], 100);
    link.setState({ race: 'run' });
    await sleep(100);
    assert.equal(sim.commands['1:2'], undefined, 'Start after Stop: the queues are empty');
  } finally {
    await link.close();
  }
});

test('oXigen: a reconnect sends the limits again, and they are re-sent round robin', async () => {
  const { sim, link, r, b } = await oxRace(150);
  try {
    r.phase = 'running';
    b.sync();
    await sleep(300);
    const n = (id: string) => sim.txLog.filter((d: Rec) => d.individual && `${d.individual.id}:${d.individual.name}` === id).length;
    const first = n('1:maxSpeed');
    assert.ok(first > 0);
    await sleep(700);
    assert.ok(n('1:maxSpeed') > first, 'the limit is re-sent by itself (round robin)');
    // a reconnect: the dongle starts from STOP, its queues empty
    await link.close();
    const sim2 = OS.createSim({ cars: 2 });
    assert.equal(await link.open(sim2.asPort(), { virtual: true }), true);
    await sleep(300);
    assert.ok(afterRun(sim2).includes('1:maxSpeed'), 'the limit after the reconnect: ' + afterRun(sim2).join(', '));
    assert.ok(afterRun(sim2).includes('1:minLap'), 'the minimum lap after the reconnect');
  } finally {
    b.off();
    await link.close();
  }
});
