'use strict';
// SlotForge Grid: the oXigen speed effects and the oXigen race rules together in one race on the virtual dongle. A per-car brake (R5) and
// Balance of Power through the top speed (O1) beside the pit limiter (O5, command 1 global and per car), push-to-pass (O14 A, the round
// button), the radio power (R3, command 4), send to the pit lane (R6) and the lanes locked under yellow (O3, state 15). It checks what the
// dongle receives, that the rules' commands count in each car's five command slots like car control's, and that the round-robin re-send
// covers both.
const test = require('node:test');
const assert = require('node:assert/strict');
const CC = require('../renderer/carcontrol.js');
const OL = require('../renderer/oxigenlink.js');
const OR = require('../renderer/oxigenrules.js');
const P = require('../renderer/oxigenprotocol.js');
const { createSim } = require('../renderer/oxigensim.js');

const wait = (ms: number) => new Promise(res => setTimeout(res, ms));
async function until(f: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!f() && Date.now() < end) await wait(5);
  return f();
}
type TxCmd = { code: number; name: string; value: number; id?: number } | null;
type TxFrame = { kind: string; race: string | null; global: TxCmd; individual: TxCmd };

test('speed effects and race rules in one race on the virtual dongle: brake, BoP, pit limiter, push-to-pass, lane lock, five slots, re-send', async () => {
  const sim = createSim({ cars: 3 }),
    link = OL.createLink({ keepAliveMs: 0, minGapMs: 0 });
  // three cars on controllers 1-3 (the default pairing): Balance of Power through the top speed hinders car 0, helps car 1, leaves car 2
  const cars: Record<string, unknown>[] = [0, 1, 2].map(lane => ({ lane, laps: [], started: false, last: 0, bop: [-8, 6, 0][lane] }));
  const eng = { cars, events: [] as unknown[], bop: { via: 'both', room: 6, maxHinder: 15, who: 'both' }, wxState: 'dry', lapLimit: 0 };
  const r = { phase: 'ready', flag: '', logs: [] as [string, number, Record<string, unknown>][], notices: [] as string[] };
  const setup = {
    carControl: 'on',
    oxPitLimit: 'on',
    oxPitSpeed: 40,
    oxP2p: 'button',
    oxP2pField: 95,
    oxP2pPush: 5,
    oxP2pCount: 2,
    oxLanes: 'locked',
    oxSendSpeed: 30,
    oxYellowPace: 40,
    oxPitSide: 'down'
  };
  const ctx = {
    eng: () => eng,
    phase: () => r.phase,
    flag: () => r.flag,
    lights: () => 0,
    setup,
    slotIndex: (slot: number) => cars.findIndex(c => c.lane === slot),
    addressIndex: () => -1,
    crossCar() {},
    pitEdge() {},
    trackcall() {},
    timingFault() {},
    notice: (t: string) => r.notices.push(t),
    log: (kind: string, i: number, data: Record<string, unknown>) => {
      r.logs.push([kind, i, data]);
      eng.events.push({ type: kind, car: i, ...data });
    },
    actions: {},
    now: () => performance.now()
  };
  const seen = new Set<string>(), // the commands the dongle received since mark(), as "g:code" (global) and "id:code"
    old = new WeakSet<TxFrame>();
  const mark = () => {
    for (const d of sim.txLog as TxFrame[]) old.add(d);
    seen.clear();
  };
  const collect = () => {
    for (const d of sim.txLog as TxFrame[]) {
      if (old.has(d)) continue;
      old.add(d);
      if (d.global) seen.add('g:' + d.global.code);
      if (d.individual) seen.add(d.individual.id + ':' + d.individual.code);
    }
  };
  try {
    assert.equal(await link.open(sim.asPort(5)), true, link.error);
    const b = OL.bindRace(link, ctx, () => ({ rfPower: 2 }), { resendMs: 30, rulesMs: 0 });
    r.phase = 'countdown';
    b.sync();
    r.phase = 'running';
    b.sync();
    assert.equal(await until(() => sim.state === 'run'), true, 'Start after Stop: the race runs');

    // ---- the start: the pit limiter (global command 1), the radio power (global command 4), BoP and the push field cap per car (command 2)
    const v = (pct: number) => CC.speedValue(pct);
    assert.equal(
      await until(() => sim.commands['1'] === OR.value(40) && sim.commands['4'] === 2 && sim.commands['1:2'] === v(86)),
      true,
      JSON.stringify(sim.commands)
    );
    await until(() => sim.commands['2:2'] === v(95) && sim.commands['3:2'] === v(94));
    assert.equal(sim.commands['1:2'], v(86), 'car 0: BoP −8 % holds it under the field');
    assert.equal(sim.commands['2:2'], v(95), 'car 1: helped by BoP to 100 %, held at the push-to-pass field cap (95 %)');
    assert.equal(sim.commands['3:2'], v(94), "car 2: Balance of Power's field cap (94 %) is lower than push-to-pass's");
    assert.equal(sim.rfPower, 2);

    // ---- a per-car brake (speed effects, R5) and a car's own pit-lane speed (race rules, O5): car commands 5 and 1
    assert.equal(b.carControl.setManual(0, { brake: 60 }), true);
    assert.equal(b.act('carPit', { i: 1, pct: 20 }), true);
    assert.equal(await until(() => sim.commands['1:5'] === v(60) && sim.commands['2:1'] === OR.value(20)), true);
    sim.pit(2, true);
    assert.equal(sim.pitSpeedOf(2), OR.value(20), "car 1 in the pit lane: the lower of the race's 40 % and its own 20 %");
    assert.equal(sim.pitSpeedOf(1), OR.value(40), "car 0: the race's pit limit");
    assert.ok(sim.speedOf(2) <= OR.value(20));
    sim.pit(2, false);

    // ---- push-to-pass by the round button (O14 A): car 2 on a push is free of both field caps (the push one and BoP's room)
    sim.press(3, 'round', 150);
    assert.equal(
      await until(() => {
        b.tick();
        return r.logs.some(([k, i]) => k === 'oxigen-push' && i === 2);
      }),
      true,
      'the short press became a push'
    );
    assert.equal(await until(() => sim.commands['3:2'] === 255), true, 'car 2 pushing: full speed');
    assert.equal((cars[2].ccLimit as { pct: number }).pct, 100);
    assert.equal(sim.commands['1:2'], v(86), 'car 0 is not pushing');

    // ---- the five slots: the race rules' commands count beside car control's
    // car 0 (controller 1): pit limit 1 (global), top speed 2, radio power 4 (global), brake 5
    assert.deepEqual(link.slotsOf(1), [1, 2, 4, 5]);
    assert.deepEqual(b.carControl.slotsOf(0), { used: 4, codes: [1, 2, 4, 5], id: 1 });
    assert.deepEqual(link.slotsOf(2), [1, 2, 4], 'car 1: its own pit-lane speed shares code 1 with the global limit');
    // a minimum speed by hand (command 3) is the fifth for car 0; sending it to the pit lane (R6) uses the same code
    assert.equal(b.carControl.setManual(0, { min: 20 }), true);
    assert.equal(await until(() => sim.commands['1:3'] === P.minSpeedValue(CC.minSpeedOf(20))), true);
    assert.deepEqual(link.slotsOf(1), [1, 2, 3, 4, 5]);
    assert.equal(b.act('send', { i: 0 }), true);
    const sendValue = P.minSpeedValue(OR.minSpeed(30), { down: true });
    assert.equal(await until(() => sim.commands['1:3'] === sendValue), true, 'sent to the pit lane: over the minimum speed by hand');
    assert.deepEqual(sim.minSpeedOf(1), { speed: (sendValue & 0x3f) * 2, lane: 'down' });
    assert.equal(link.slotFree(1, 'minLap'), false, 'a sixth code is refused');
    assert.equal(link.carCommand(1, 'minLap', 30), false);
    assert.equal(link.slotFree(2, 'minLap'), true, 'car 1 holds four codes and has its top speed: one more fits');
    assert.equal(b.act('sendback', { i: 0 }), true);
    assert.equal(await until(() => sim.commands['1:3'] === P.minSpeedValue(CC.minSpeedOf(20))), true, 'back: the minimum speed by hand');
    assert.deepEqual(sim.queues['1'].slice().sort(), [1, 2, 3, 4, 5], 'the dongle holds the same five codes for car 0');
    assert.deepEqual(sim.dropped, [], 'the dongle dropped nothing');

    // ---- the lanes locked under yellow (O3): state 15 at the pace speed; a lane-change press changes no lane
    r.flag = 'yellow';
    b.sync();
    assert.equal(await until(() => sim.state === 'flag-nolane'), true);
    assert.equal(sim.lanesLocked, true);
    assert.equal(sim.maxSpeed, 102, 'the pace speed');
    const before = sim.car(2).laneChanges;
    sim.press(2, 'up', 100);
    assert.equal(sim.car(2).laneChanges, before, 'state 15: no lane change');
    assert.ok(r.logs.some(([k, , d]) => k === 'oxigen-lanelock' && d.locked === true));
    assert.equal(sim.commands['1:5'], v(60), 'the per-car brake holds under yellow');
    assert.equal(sim.commands['1'], OR.value(40), 'and so does the pit limit');
    r.flag = '';
    b.sync();
    assert.equal(await until(() => sim.state === 'run'), true);
    assert.equal(sim.lanesLocked, false);

    // ---- the round-robin re-send (one command every 30 ms here) covers both sides' commands: once every command sent its repeats, each
    // comes again: car control's (top speed, brake, minimum speed, the global brake) and the race rules' (pit limit, radio power, own pit speed)
    assert.equal(b.carControl.setBrakeAll(80), true); // (the global brake of speed effects: command 5 for every car)
    assert.equal(await until(() => sim.commands['5'] === v(80)), true);
    await wait(100);
    mark();
    const want = ['g:1', 'g:4', 'g:5', '1:2', '1:3', '1:5', '2:1', '2:2'];
    assert.equal(
      await until(() => {
        collect();
        return want.every(k => seen.has(k));
      }, 4000),
      true,
      'missing in the re-send: ' + want.filter(k => !seen.has(k)).join(', ')
    );
    b.off();
    assert.equal(await until(() => sim.commands['1:2'] === 255 && sim.commands['1:5'] === 255), true, 'after the race: neutral again');
  } finally {
    await link.close();
  }
});
