'use strict';
// (race systems rework) the real engine fed by the virtual oXigen dongle with its drivers (OxigenSim, through the real binding), with car
// control as the race sends it: what the BoP, rookie, class, endurance, Push & Save and resources tests drive. cfg: more of the race config;
// setup: the race setup the binding reads (car control, the race rules).
const RE = require('../../renderer/engine.js');
const OL = require('../../renderer/oxigenlink.js');
const OP = require('../../renderer/oxigenprotocol.js');
const OS = require('../../renderer/oxigensim.js');

type Rec = Record<string, any>; // any: the stand-ins and what they record, read back by name

function oxRig(o: { cars?: number; cfg?: Rec; setup?: Rec; entries?: Rec[]; seed?: number } = {}) {
  let t = 0,
    seed = o.seed || 11;
  const n = o.entries ? o.entries.length : o.cars || 2;
  const sim = OS.createSim({ cars: n, drive: true, now: () => t, random: () => (seed = (seed * 16807) % 2147483647) / 2147483647 });
  const trackers = new OP.CarTrackers(),
    listeners = new Set<(e: Rec) => void>(),
    commands: [number, string, number][] = [];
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
    carCommand: (id: number, code: string, v: number) => {
      commands.push([id, code, v]);
      return true;
    },
    globalCommand: () => true,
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
          reset: !!s.reset
        };
      })
  };
  sim.onData((bytes: Uint8Array) => {
    for (const e of trackers.push(OP.decodeRecord(bytes), t)) listeners.forEach(f => f(e));
  });
  const setup = { carControl: 'off', ...(o.setup || {}) };
  const cfg = {
    type: 'timed',
    duration: 3600,
    laps: 0,
    minLap: 800,
    device: 'oxigen',
    deviceLaps: true,
    deviceDeslots: true,
    deviceStand: true,
    ...(o.cfg || {}),
    entries: o.entries || Array.from({ length: n }, (_, i) => ({ lane: i, driverId: 'd' + i, driverName: 'D' + i }))
  };
  const R = RE.createRace(cfg);
  const ctx = {
    eng: () => R,
    phase: () => R.status,
    flag: () => R.flag,
    lights: () => 0,
    setup,
    slotIndex: (slot: number) => R.cars.findIndex((c: Rec) => c.lane === slot),
    addressIndex: () => -1,
    minLapMs: () => 0,
    crossCar: (i: number, at: number | undefined, _h: boolean, x?: Rec) => (R.status === 'running' ? R.cross(i, at ?? t, x) : false),
    deslot: (i: number, at: number, off = true) => (off ? R.deslot(i, at) : R.deslotEnd(i, at)),
    pitStand: (i: number, on: boolean, at: number) => R.ledgerStand(i, on, at),
    pitEdge: (i: number, inPit: boolean, at: number) => {
      R.ledgerPit(i, inPit, at);
      if (R.pitSensor) R.pitSensor(i, inPit, at);
      if (inPit) R.block(i, at, true);
      else R.unblock(i, at);
    },
    pushCharge: (i: number) => (typeof R.pushCharge === 'function' ? R.pushCharge(i, t) : true),
    trackcall() {},
    timingFault() {},
    notice() {},
    log: (kind: string, i: number, data: Rec) => R.logEvent(kind, i, t, data),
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
      if (t % 100 === 0) {
        R.tick(t);
        b.sync();
      }
      if (t % 250 === 0) b.tick(t);
    }
  };
  return {
    sim,
    R,
    b,
    link,
    cfg,
    commands,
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
module.exports = { oxRig };
