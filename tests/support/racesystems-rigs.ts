'use strict';
// The two virtual devices driving the real engine through the real bindings, for the race systems rework tests (racesystemsweather.test.ts,
// racesystemsfuel.test.ts): the oXigen dongle (OxigenSim with its drivers, oxigenlink.ts bindRace, every car command recorded) and the Carrera
// Control Unit (CarreraSim, carrerarace.ts bind, every word recorded). As tests/incidentledger.test.ts does, with the race config, the setup
// and the cars' tyres open to each test.
const RE = require('../../renderer/engine.js');
const OL = require('../../renderer/oxigenlink.js');
const OP = require('../../renderer/oxigenprotocol.js');
const OS = require('../../renderer/oxigensim.js');
const CP = require('../../renderer/carreraprotocol.js');
const CS = require('../../renderer/carrerasim.js');
const CR = require('../../renderer/carrerarace.js');

type Rec = Record<string, any>; // any: the stand-ins of these tests and what they record, read back by name

/** oXigen: n cars (controller i + 1 drives lane i), cfg on top of a timed race of an hour; setup is the race setup (car control) */
function oxRig(o: { cars?: number; cfg?: Rec; setup?: Rec; entries?: Rec[]; drive?: boolean; lapMs?: number[] } = {}) {
  let t = 0,
    seed = 11;
  const n = o.cars || 2;
  const sim = OS.createSim({
    cars: n,
    drive: o.drive !== false,
    now: () => t,
    random: () => (seed = (seed * 16807) % 2147483647) / 2147483647
  });
  if (o.lapMs) o.lapMs.forEach((ms, i) => (sim.car(i + 1).lapMs = ms));
  const trackers = new OP.CarTrackers(),
    listeners = new Set<(e: Rec) => void>();
  const cmds: [number, string, number][] = [],
    globals: [string, number][] = [];
  const link: Rec = {
    connected: true,
    synced: true,
    version: { major: 4, minor: 15, text: '4.15' },
    tx: { race: 'stop' },
    on: (cb: (e: Rec) => void) => (listeners.add(cb), () => listeners.delete(cb)),
    onStatus: () => () => {},
    setState(tx: Rec) {
      link.tx = { ...link.tx, ...tx };
      trackers.setRaceState(link.tx.race);
      sim.write(OP.encodeTx(link.tx));
      return true;
    },
    carCommand: (id: number, code: string, v: number) => (cmds.push([id, code, v]), true),
    globalCommand: (code: string, v: number) => (globals.push([code, v]), true),
    cars: () =>
      [...trackers.cars.values()].map((tr: Rec) => {
        const s = tr.status();
        return {
          id: s.id,
          online: !s.offline && s.lastSeenAt !== null,
          laps: s.laps,
          inPit: s.inPit,
          onTrack: s.onTrack,
          batteryLow: s.batteryLow,
          lastSeenAt: s.lastSeenAt,
          power: s.power,
          reset: !!s.reset,
          firmware: '',
          fwController: '',
          fwCar: '',
          lastLapMs: null,
          glitches: 0,
          resets: 0
        };
      })
  };
  sim.onData((bytes: Uint8Array) => {
    for (const e of trackers.push(OP.decodeRecord(bytes), t)) listeners.forEach(f => f(e));
  });
  const cfg = {
    type: 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    deviceLaps: true,
    deviceDeslots: true,
    deslotMs: 25000,
    entries: o.entries || Array.from({ length: n }, (_, i) => ({ lane: i, driverId: 'd' + i, carId: 'c' + i, driverName: 'D' + i })),
    ...(o.cfg || {})
  };
  const R = RE.createRace(cfg);
  const logs: Rec[] = [];
  const ctx = {
    eng: () => R,
    phase: () => R.status,
    flag: () => R.flag,
    lights: () => 0,
    setup: { carControl: 'on', ...(o.setup || {}) },
    slotIndex: (slot: number) => R.cars.findIndex((c: Rec) => c.lane === slot),
    addressIndex: () => -1,
    minLapMs: () => 0,
    crossCar: (i: number, at: number | undefined, _h: boolean, x?: Rec) => (R.status === 'running' ? R.cross(i, at ?? t, x) : false),
    deslot: (i: number, at: number, off = true) => (off ? R.deslot(i, at) : R.deslotEnd(i, at)),
    pitStand: (i: number, on: boolean, at: number) => R.ledgerStand(i, on, at),
    pitEdge: (i: number, inPit: boolean, at: number) => {
      R.ledgerPit(i, inPit, at);
      if (inPit) R.block(i, at, true);
      else R.unblock(i, at);
    },
    refuelEnd: (i: number) => R.refuelEnd(i, t, 'button'),
    trackcall() {},
    timingFault() {},
    notice() {},
    log: (kind: string, i: number, d: Rec) => logs.push({ kind, i, ...d }),
    actions: {},
    now: () => t
  };
  const b = OL.bindRace(link, ctx, () => ({}), { resendMs: 0, rulesMs: 0, now: () => t });
  sim.write(OP.encodeTx({ race: 'free' }));
  sim.write(OP.encodeTx({ race: 'stop' }));
  const run = (ms: number) => {
    for (const end = t + ms; t < end;) {
      t += 10;
      sim.tick(t);
      if (t % 100 === 0) R.tick(t);
      if (t % 250 === 0) {
        b.tick(t);
        b.sync();
      }
    }
  };
  /** the last value of a car command sent to controller id (code: maxSpeed, minSpeed, brake, pitSpeed), or the neutral value */
  const last = (id: number, code: string) => {
    for (let k = cmds.length - 1; k >= 0; k--) if (cmds[k][0] === id && cmds[k][1] === code) return cmds[k][2];
    return code === 'minSpeed' ? 0 : 255;
  };
  return {
    sim,
    R,
    b,
    cfg,
    cmds,
    globals,
    logs,
    ctx,
    last,
    run,
    get t() {
      return t;
    },
    start() {
      R.start(t);
      b.sync();
    }
  };
}

/** Carrera: two cars (addresses 1 and 2), firmware 3.39 (the speed word, host throttle); the race config and the setup open */
function cuRig(o: { cfg?: Rec; setup?: Rec; fuelSource?: 'cu' | 'slotforge'; entries?: Rec[]; simMode?: number } = {}) {
  let t = 1000;
  const sim = CS.createSim({
    now: () => t,
    random: () => 0.5,
    checkLanes: 0,
    pitMs: 9000,
    ...(o.simMode ? { mode: o.simMode } : {}),
    cars: [
      { address: 1, lapMs: 6000, noise: 0 },
      { address: 2, lapMs: 7500, noise: 0 }
    ]
  });
  const framer = CP.createFramer('serial'),
    events = new CP.EventTracker(),
    ev = new Set<(e: Rec) => void>();
  const sent: Rec[] = [];
  const link: Rec = {
    connected: true,
    lost: false,
    gap: null,
    versionInfo: CP.versionInfo('5339'),
    status: { start: 0, mode: 0, fuel: [15, 15, 15, 15, 15, 15, 0, 0], pitMask: 0 },
    on: (f: (e: Rec) => void) => (ev.add(f), () => ev.delete(f)),
    onStatus: () => () => {},
    send: (cmd: Rec) => (sent.push(cmd), Promise.resolve(true)),
    emit: (e: Rec) => ev.forEach(f => f(e))
  };
  const R = RE.createRace({
    type: 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    deviceLaps: true,
    deslotMs: 25000,
    entries: o.entries || [
      { lane: 0, driverName: 'A' },
      { lane: 1, driverName: 'B' }
    ],
    ...(o.cfg || {})
  });
  const ctx = {
    eng: () => R,
    phase: () => R.status,
    flag: () => R.flag,
    lights: () => 0,
    setup: { cuSlow: 'on', ...(o.setup || {}) },
    slotIndex: (slot: number) => R.cars.findIndex((c: Rec) => c.lane === slot),
    addressIndex: () => -1,
    crossCar: (i: number, at: number | undefined, _h: boolean, x?: Rec) => (R.status === 'running' ? R.cross(i, at ?? t, x) : false),
    sectorCross: () => {},
    pitEdge: (i: number, inPit: boolean, at: number) => {
      R.ledgerPit(i, inPit, at);
      if (inPit) R.block(i, at, true);
      else R.unblock(i, at);
    },
    pitStand: (i: number, on: boolean, at: number) => R.ledgerStand(i, on, at),
    trackcall() {},
    timingFault() {},
    notice() {},
    log() {},
    actions: {},
    now: () => t
  };
  const b = CR.bind(link, ctx, { fuelSource: () => o.fuelSource || 'slotforge' });
  let inFlight = false;
  sim.onData((bytes: Uint8Array) => {
    for (const f of framer.push(bytes)) {
      inFlight = false;
      for (const e of events.push(CP.decode(f), t)) link.emit(e);
    }
  });
  sim.start();
  R.start(t);
  const run = (ms: number) => {
    for (const end = t + ms; t < end;) {
      t += 10;
      sim.tick();
      if (t % 100 === 0) R.tick(t);
      if (t % 500 === 0) b.sync();
      if (!inFlight) {
        inFlight = true;
        sim.write(CP.frame({ cmd: 'poll' }));
      }
    }
  };
  /** the speed words written: [address (1-8), value] */
  const words = () => sent.filter(x => x.cmd === 'program' && x.setting === 'speed').map(x => [x.address + 1, x.value]);
  return {
    sim,
    R,
    b,
    link,
    sent,
    words,
    run,
    get t() {
      return t;
    }
  };
}

module.exports = { oxRig, cuRig };
