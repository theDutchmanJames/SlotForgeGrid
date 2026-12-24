'use strict';
// SlotForge Grid, the race calls of the digital devices (product plan §6): what the oXigen dongle (OxigenLink.bindRace) and the Carrera
// Control Unit (CarreraRace.bind) report goes into the race log as race.ts does it (ctx.log → eng.logEvent), and the announcer (with
// AudioCalls.monitor) makes the right call of it, with the right words. A stand-in link for each device, the real engine and the real announcer.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRace } = require('../renderer/engine.js');
const A = require('../renderer/announcer.js');
const S = require('../renderer/sound.js');
const OL = require('../renderer/oxigenlink.js');
const CR = require('../renderer/carrerarace.js');
const CP = require('../renderer/carreraprotocol.js');

type Rec = Record<string, any>; // any: what the stand-ins record and the announcer gives, read back by the tests

// an audio set with every call on (the sentences are the ready-made ones)
const allOn = () => {
  const set = S.defaultSet('Every call');
  Object.values(set.calls as Record<string, Rec>).forEach(c => {
    c.on = true;
  });
  return set;
};
// the race screen as race.ts gives it to a device: the engine, its phase and flag, and the log into the engine's race log
function screen(entries: Rec[]) {
  const eng = createRace({ type: 'race', laps: 50, minLap: 1000, entries });
  const r: Rec = { phase: 'ready', flag: '', t: 0, eng, hardware: null, notices: [] as string[], faults: [] as string[] };
  r.ctx = {
    eng: () => eng,
    phase: () => r.phase,
    flag: () => r.flag,
    lights: () => 0,
    setup: {},
    slotIndex: (slot: number) => eng.cars.findIndex((c: Rec) => c.lane === slot),
    addressIndex: (a: number) => eng.cars.findIndex((c: Rec) => c.address === a),
    crossCar: (i: number, at?: number) => eng.cross(i, at ?? r.t),
    pitEdge: () => {},
    trackcall: () => {},
    timingFault: (name: string, message: string) => r.faults.push(name + ': ' + message),
    notice: (text: string) => r.notices.push(text),
    log: (kind: string, i: number, data: Rec) => eng.logEvent(kind, i, r.t, data),
    actions: { start: () => {}, red: () => {}, pause: () => {} },
    now: () => r.t
  };
  const set = allOn(),
    an = A.create({ ...set });
  // what the announcer says now: [call, the sentence of its first line, or of the line n]
  r.look = (line = 0) =>
    an
      .observe(eng, { phase: r.phase, now: r.t, hardware: r.hardware })
      .map((e: Rec) => [e.call, (S.choose(set, e.call, e.vars, () => line / 2 + 0.01, e.facts) || {}).text || '', e.vars]);
  r.calls = (line = 0) => r.look(line).map((x: Rec) => x[0] + ': ' + x[1]);
  r.start = () => {
    r.look();
    eng.start(0);
    eng.cars.forEach((c: Rec) => (c.started = true));
    r.phase = 'running';
    r.look();
  };
  return r;
}

// ---- oXigen ----
function oxLink() {
  const events = new Set<(e: Rec) => void>(),
    statuses = new Set<(on: boolean) => void>();
  return {
    connected: true,
    synced: true,
    tx: {},
    on(cb: (e: Rec) => void) {
      events.add(cb);
      return () => events.delete(cb);
    },
    onStatus(cb: (on: boolean) => void) {
      statuses.add(cb);
      return () => statuses.delete(cb);
    },
    setState() {
      return true;
    },
    emit(e: Rec) {
      events.forEach(f => f({ atMs: 0, laps: 0, ...e }));
    }
  };
}
// Alex drives controller 5 (paired), Sam has no pairing: his slot 1 is controller 2
const oxRig = () => {
  const r = screen([
      { lane: 0, driverId: 'a', driverName: 'Alex', address: 5 },
      { lane: 1, driverId: 's', driverName: 'Sam' }
    ]),
    link = oxLink();
  OL.bindRace(link, r.ctx, () => ({}));
  r.start();
  return { r, link };
};

test('oXigen: a Track Call names the driver and the controller (the paired ID, else the slot + 1)', () => {
  const { r, link } = oxRig();
  link.emit({ type: 'trackcall', id: 5 });
  assert.deepEqual(r.calls(), ['trackcall: Marshal, please! Alex needs help.']);
  r.t = 5000;
  link.emit({ type: 'trackcall', id: 5 });
  assert.deepEqual(r.calls(1), ['trackcall: Track call from Alex. Marshal, please!']);
  link.emit({ type: 'trackcall', id: 2 });
  const [[call, text, vars]] = r.look(1);
  assert.equal(call, 'trackcall');
  assert.equal(text, 'Track call from Sam. Marshal, please!');
  assert.equal(vars.controller, 2);
  assert.equal(vars.carno, 2);
  assert.equal(vars.lane, 2, '{lane} is kept as the old name of {controller}');
});

test('{carno} is the number of the car on the screen (its slot + 1); {controller} is the controller that drives it', () => {
  const { r, link } = oxRig();
  link.emit({ type: 'trackcall', id: 5 });
  const [[, , vars]] = r.look();
  assert.equal(vars.controller, 5, 'Alex drives controller 5');
  assert.equal(vars.carno, 1, 'Alex is Car 1 on the screen');
});

test('oXigen: the controller battery is said once per stint', () => {
  const { r, link } = oxRig();
  link.emit({ type: 'battery-low', id: 5 });
  assert.deepEqual(r.calls(), ['ctrlbattery: Alex, the battery of your controller is almost empty.']);
  link.emit({ type: 'battery-ok', id: 5 });
  link.emit({ type: 'battery-low', id: 5 });
  assert.deepEqual(r.calls(), [], 'not again in the same stint');
  assert.ok(r.eng.events.filter((e: Rec) => e.type === 'oxigen-battery-low').length === 2, 'every warning is in the race log');
  link.emit({ type: 'pit-in', id: 5 });
  r.calls();
  link.emit({ type: 'battery-low', id: 5 });
  assert.deepEqual(r.calls(), ['ctrlbattery: Alex, the battery of your controller is almost empty.'], 'again after a pit stop');
});

test('oXigen: a controller lost and back, a car reset, a deslot and back on track', () => {
  const { r, link } = oxRig();
  link.emit({ type: 'offline', id: 5 });
  assert.deepEqual(r.calls(), ['ctrllost: Alex, your controller has no connection!']);
  link.emit({ type: 'online', id: 5 });
  assert.deepEqual(r.calls(), ['ctrlback: The controller of Alex works again.']);
  link.emit({ type: 'online', id: 2 });
  assert.deepEqual(r.calls(), [], 'a controller that was not lost is not "back"');
  link.emit({ type: 'reset', id: 2 });
  assert.deepEqual(r.calls(), ['carreset: Sam lost power for a moment.']);
  link.emit({ type: 'off-track', id: 2 });
  assert.deepEqual(r.calls(), ['deslot: Sam is off!']);
  link.emit({ type: 'on-track', id: 2 });
  assert.deepEqual(r.calls(), ['ontrack: Sam is back in the slot.']);
  link.emit({ type: 'on-track', id: 2 });
  assert.deepEqual(r.calls(), [], 'on track only after a deslot');
});

test('oXigen: the pit lane in and out, and a missed lap that was counted', () => {
  const { r, link } = oxRig();
  link.emit({ type: 'pit-in', id: 5 });
  assert.deepEqual(r.calls(), ['pitlanein: Alex drives into the pit lane.']);
  link.emit({ type: 'pit-out', id: 5 });
  assert.deepEqual(r.calls(), ['pitlaneout: Alex drives out of the pit lane.']);
  r.t = 9000;
  link.emit({ type: 'lap', id: 2, laps: 2, atMs: 9000, step: 2, missed: 1, lapMs: null, fieldMs: null });
  const said = r.look().filter((x: Rec) => x[0] === 'lapmissed');
  assert.equal(said.length, 1);
  assert.equal(said[0][1], 'A missed lap is added for Sam.');
  assert.equal(said[0][2].missedlaps, 1);
});

test('oXigen: nothing is said before the start, and a deslot only while racing', () => {
  const r = screen([{ lane: 0, driverId: 'a', driverName: 'Alex', address: 5 }]),
    link = oxLink();
  OL.bindRace(link, r.ctx, () => ({}));
  r.look();
  link.emit({ type: 'offline', id: 5 });
  link.emit({ type: 'reset', id: 5 });
  link.emit({ type: 'off-track', id: 5 });
  assert.deepEqual(r.calls(), []);
});

test('oXigen: the dongle lost, back, and refused for old firmware (named as the device)', () => {
  const { r } = oxRig();
  r.hardware = { id: 'oxigen', name: 'oXigen dongle', connected: true };
  r.calls();
  r.hardware = { ...r.hardware, connected: false };
  assert.deepEqual(r.calls(), ['hardwarelost: We lost the oXigen dongle! Laps are not counted.']);
  r.hardware = { ...r.hardware, connected: true };
  assert.deepEqual(r.calls(), ['hardwareback: The oXigen dongle is connected again.']);
  const before = screen([{ lane: 0, driverId: 'a', driverName: 'Alex' }]);
  before.hardware = { id: 'oxigen', name: 'oXigen dongle', connected: false, firmwareOld: true };
  assert.ok(before.calls().includes('dongleold: The oXigen dongle needs a firmware update.'));
  assert.deepEqual(before.calls(), [], 'once');
});

// ---- Carrera ----
function cuLink() {
  const ev = new Set<(e: Rec) => void>(),
    st = new Set<() => void>();
  const link: Rec = {
    connected: true,
    lost: false,
    gap: null,
    versionInfo: CP.versionInfo('5339'),
    status: { start: 0, mode: 0, fuel: [15, 15, 15, 15, 15, 15, 0, 0], pitMask: 0 },
    on(f: (e: Rec) => void) {
      ev.add(f);
      return () => ev.delete(f);
    },
    onStatus(f: () => void) {
      st.add(f);
      return () => st.delete(f);
    },
    send: () => Promise.resolve(true),
    emit(e: Rec) {
      ev.forEach(f => f(e));
    },
    status_(on: boolean) {
      link.connected = on;
      link.lost = !on;
      st.forEach(f => f());
    }
  };
  return link;
}
// Alex's car has address 3 (paired), Sam's car is address 2 (his slot 1, not paired)
const cuRig = (fuelSource: 'cu' | 'slotforge' = 'slotforge') => {
  const r = screen([
      { lane: 0, driverId: 'a', driverName: 'Alex', address: 3 },
      { lane: 1, driverId: 's', driverName: 'Sam' }
    ]),
    link = cuLink(),
    b = CR.bind(link, r.ctx, { fuelSource: () => fuelSource });
  return { r, link, b };
};

test('Carrera: the start is ready (all red), and a false start without a name', () => {
  const { r, link } = cuRig();
  r.look();
  r.phase = 'countdown';
  link.emit({ type: 'start-light', from: 0, to: 1 });
  assert.deepEqual(r.calls(), ['custart: The start is ready.']);
  link.emit({ type: 'false-start' });
  assert.deepEqual(r.calls(1), ['falsestart: Too early! We start again.'], 'without a name: the CU does not say which car');
});

test('Carrera: the pace car out and in follows the flag', () => {
  const { r, b } = cuRig();
  r.start();
  r.flag = 'yellow';
  b.sync();
  assert.deepEqual(r.calls(), ['paceout: The pace car is out. Hold your positions.']);
  r.flag = '';
  b.sync();
  assert.deepEqual(r.calls(), ['pacein: The pace car is in. Get ready to race.']);
});

test('Carrera: the pit lane in and out, named by the car address', () => {
  const { r, link } = cuRig();
  r.start();
  link.emit({ type: 'pit', address: 3, inPit: true });
  const [[call, text, vars]] = r.look();
  assert.equal(call + ': ' + text, 'pitlanein: Alex drives into the pit lane.');
  assert.equal(vars.controller, 3);
  link.emit({ type: 'pit', address: 2, inPit: false });
  assert.deepEqual(r.calls(), ['pitlaneout: Sam drives out of the pit lane.']);
});

test('Carrera: the fuel of the Control Unit: low, empty and refuelled', () => {
  const { r, link } = cuRig('cu');
  r.start();
  const fuel = (alex: number) => link.emit({ type: 'fuel', fuel: [15, 15, alex, 15, 15, 15, 0, 0] });
  fuel(15);
  fuel(8);
  assert.deepEqual(r.calls(), []);
  fuel(3);
  const low = r.look();
  assert.deepEqual(
    low.map((x: Rec) => x[0] + ': ' + x[1]),
    ['cufuellow: Alex, you are low on fuel.']
  );
  assert.equal(low[0][2].cufuel, 3);
  fuel(2);
  assert.deepEqual(r.calls(), [], 'low once');
  fuel(0);
  assert.deepEqual(r.calls(), ['cufuelempty: Alex is out of fuel!']);
  link.emit({ type: 'pit', address: 3, inPit: true });
  fuel(6);
  fuel(12);
  assert.deepEqual(r.calls(), ['pitlanein: Alex drives into the pit lane.']);
  link.emit({ type: 'pit', address: 3, inPit: false });
  assert.deepEqual(r.calls(), ['pitlaneout: Alex drives out of the pit lane.', 'curefuel: The tank of Alex is full again.']);
  const { r: sf, link: sfLink } = cuRig('slotforge');
  sf.start();
  sfLink.emit({ type: 'fuel', fuel: [15, 15, 15, 15, 15, 15, 0, 0] });
  sfLink.emit({ type: 'fuel', fuel: [15, 15, 0, 15, 15, 15, 0, 0] });
  assert.deepEqual(sf.calls(), [], 'SlotForge fuel: the fuel of the CU says nothing');
});

test('Carrera: a Control Unit that stops answering is asleep (instead of the connection lost call)', () => {
  const { r } = cuRig();
  r.start();
  r.hardware = { id: 'carrera', name: 'Carrera Control Unit', connected: true };
  r.calls();
  r.hardware = { ...r.hardware, connected: false };
  assert.deepEqual(r.calls(), ['cuasleep: The Control Unit does not answer. Laps are not counted.']);
  r.hardware = { ...r.hardware, connected: true };
  assert.deepEqual(r.calls(), ['hardwareback: The Carrera Control Unit is connected again.']);
});

test('the line-up names each driver with the controller', () => {
  const eng = createRace({ type: 'race', laps: 5, minLap: 1000, entries: [{ lane: 0, driverId: 'a', driverName: 'Alex' }] }),
    an = A.create({ ...allOn() });
  an.observe(eng, { phase: 'finished' });
  const out = an.observe(eng, {
    phase: 'between',
    heat: { idx: 1, count: 3 },
    lineup: [
      { name: 'Alex', lane: 0, controller: 5 },
      { name: 'Sam', lane: 1 }
    ]
  });
  assert.equal(out.find((e: Rec) => e.call === 'lineup').vars.lineup, 'Alex on controller 5 and Sam on controller 2');
});

test('the device calls: urgent where they cannot wait, in the Essential preset, and in their subject', () => {
  ['falsestart', 'paceout', 'pacein', 'ctrllost', 'cuasleep'].forEach(id => {
    assert.ok(A.catalogue.rank(id) === 1, id + ' is said right away');
    assert.equal(S.profile(S.defaultSet(), 'Essential').calls[id].on, true, id + ' is in the Essential preset');
  });
  const C = A.catalogue,
    call = (id: string) => A.CALLS.find((c: Rec) => c.id === id);
  ['trackcall', 'ctrlbattery', 'ctrllost', 'ctrlback', 'carreset', 'deslot', 'ontrack', 'lapmissed'].forEach(id =>
    assert.equal(C.category(call(id)), 'Controllers & Control Unit', id)
  );
  assert.equal(C.TONES['Controllers & Control Unit'], 'controllers');
  ['ontrack', 'lapmissed', 'pitlanein', 'pitlaneout', 'carreset'].forEach(id =>
    assert.equal(S.defaultSet().calls[id].on, false, id + ' is off in a new set')
  );
  ['speedlimit', 'speedfree'].forEach(id =>
    assert.equal(S.defaultSet().calls[id].on, true, id + ' is on in a new set (it speaks only when a race has Car control on)')
  );
  assert.ok(!call('lanecall'), 'the lane call became the track call');
});

test('calls nothing can make are not in the audio set editor: the pairing has no source yet (the lane-change lock has: the race rules)', () => {
  ['lanelock', 'laneunlock'].forEach(id => {
    assert.ok(
      A.CALLS.some((c: Rec) => c.id === id),
      id + ' is a call of the editor again (O3, R7: oxigen-lanelock)'
    );
    assert.equal(S.defaultSet().calls[id].on, true, id + ' is on in a new set');
  });
  assert.ok(!A.CALLS.some((c: Rec) => c.id === 'paired'), 'paired is not a call of the editor');
  assert.equal(S.defaultSet().calls.paired, undefined);
});

test('a set from before: the lane call and the lane sentences become the track call and the controller / car number', () => {
  const d = S.normalize({
    name: 'Old',
    calls: {
      lanecall: { on: true, lines: [{ text: 'Marshal call from car {lane}' }, { text: 'Help {driver} in lane {lane}' }] },
      tokenout: { on: true, lines: [{ text: 'Time is up on car {lane}' }] }
    }
  });
  assert.equal(d.calls.lanecall, undefined);
  assert.equal(d.calls.trackcall.on, true);
  assert.equal(
    d.calls.trackcall.lines[0].text,
    'Marshal call from controller {controller}',
    'a call with a sentence of its own keeps its list'
  );
  assert.equal(d.calls.tokenout.lines[0].text, 'Car {carno}, your time is up. Please stop.');
  // a sentence of its own with {lane} still works: {lane} is the controller
  assert.equal(S.choose(d, 'trackcall', { driver: 'Sam', controller: 2, lane: 2 }, () => 0.9).text, 'Help Sam in lane 2');
});

test('oXigen, car control: a car slowed by an empty tank is said with its limit and reason, and its full speed again', () => {
  const r = screen([
      { lane: 0, driverId: 'a', driverName: 'Alex', address: 5 },
      { lane: 1, driverId: 's', driverName: 'Sam' }
    ]),
    link = { ...oxLink(), carCommand: () => true };
  r.ctx.setup = { carControl: 'on' };
  const b = OL.bindRace(link, r.ctx, () => ({}));
  r.start();
  b.sync();
  assert.deepEqual(r.calls(), []);
  r.eng.cars[0].outOfFuel = true;
  b.sync();
  assert.deepEqual(r.calls(), ['speedlimit: Alex is slowed to 30 percent. Empty tank.']);
  r.eng.cars[0].outOfFuel = false;
  b.sync();
  assert.deepEqual(r.calls(), ['speedfree: Full speed again for Alex.']);
});

test('oXigen race rules: the lane-change lock is said when the dongle locks the lanes under yellow (state 15) and when they are free again', () => {
  const r = screen([{ lane: 0, driverId: 'a', driverName: 'Alex', address: 5 }]),
    link = oxLink();
  r.ctx.setup = { oxLanes: 'locked' };
  const b = OL.bindRace(link, r.ctx, () => ({}), { resendMs: 0, rulesMs: 0 });
  r.start();
  b.sync();
  r.calls();
  r.flag = 'yellow';
  b.sync();
  assert.deepEqual(r.calls(), ['lanelock: Lane changes are locked.']);
  r.flag = '';
  b.sync();
  assert.deepEqual(r.calls(), ['laneunlock: You can change lanes again.']);
});

// ---- the moments that only a digital device has ----
const kinds = (r: Rec) => r.look().map((x: Rec) => x[0]);
test('a track call of a controller is said once, also when the race makes a call of it; the next press is a new call', () => {
  const { r, link } = oxRig();
  r.ctx.trackcall = (i: number) => r.eng.call(i, r.t);
  r.t = 1000;
  link.emit({ type: 'trackcall', id: 5 });
  r.eng.call(0, 1010);
  assert.equal(kinds(r).filter((k: string) => k === 'trackcall').length, 1);
  r.eng.resolveCall(r.eng.calls[0].id, 'dismiss', 5000);
  kinds(r);
  r.t = 9000;
  r.eng.call(0, 9000);
  assert.equal(kinds(r).filter((k: string) => k === 'trackcall').length, 1);
});

test('ARC Pro: a track fault and power back, all cars stopped (and not "paused" as well), the pit lane', () => {
  const { r } = oxRig(),
    log = (type: string, i = -1, x: Rec = {}) => r.eng.logEvent(type, i, r.t, x);
  log('arc-track-fault');
  assert.deepEqual(kinds(r), ['trackfault']);
  log('arc-track-fault-cleared');
  assert.deepEqual(kinds(r), ['trackfaultclear']);
  log('arc-pit', 0, { inPit: true });
  assert.deepEqual(kinds(r), ['pitlanein']);
  log('arc-pit', 0, { inPit: false });
  assert.deepEqual(kinds(r), ['pitlaneout']);
  log('arc-stop-all');
  r.eng.pause(r.t);
  r.phase = 'paused';
  assert.deepEqual(kinds(r), ['stopall']);
  r.eng.resume(r.t);
  r.phase = 'running';
  assert.deepEqual(kinds(r), ['resumed']);
  r.eng.pause(r.t);
  r.phase = 'paused';
  assert.deepEqual(kinds(r), ['paused'], 'the next pause is a normal one');
});

test('oXigen: called in, all cars in, lifted out; KERS and boosts', () => {
  const { r } = oxRig(),
    log = (type: string, i = -1, x: Rec = {}) => r.eng.logEvent(type, i, r.t, x);
  const one = (type: string, i: number, x: Rec, id: string[]) => {
    log(type, i, x);
    assert.deepEqual(kinds(r), id, type + JSON.stringify(x));
  };
  one('oxigen-sendpit', 0, { on: true }, ['sendin']);
  one('oxigen-sendpit', 0, { on: false }, []);
  one('oxigen-bringin', -1, { on: true }, ['allin']);
  one('oxigen-lifted', 0, {}, ['liftedout']);
  one('kers-full', 0, {}, ['kersfull']);
  one('oxigen-push', 0, { s: 5, by: 'button', left: 2 }, ['boost']);
  one('oxigen-push', 0, { s: 5, by: 'button', left: 0 }, ['boostlast']);
  one('oxigen-push', 0, { s: 5, by: 'drs' }, ['boost']);
  one('cu-short', -1, { on: true }, ['trackfault']);
  one('cu-short', -1, { on: false }, ['trackfaultclear']);
});

test('Carrera with the Safety Car on: the Safety Car says it, the pace car of the Control Unit does not say it again', () => {
  const r = screen([
    { lane: 0, driverId: 'a', driverName: 'Alex', address: 3 },
    { lane: 1, driverId: 's', driverName: 'Sam' }
  ]);
  r.start();
  r.eng.logEvent('safetycar', -1, 100, { out: true });
  r.eng.logEvent('cu-pace-car', -1, 100, { out: true });
  assert.deepEqual(kinds(r), ['safetyout']);
  r.eng.logEvent('safetycar', -1, 200, { out: false });
  r.eng.logEvent('cu-pace-car', -1, 200, { out: false });
  assert.deepEqual(kinds(r), ['safetyin']);
  r.eng.logEvent('cu-pace-car', -1, 300, { out: true });
  assert.deepEqual(kinds(r), ['paceout']);
});
