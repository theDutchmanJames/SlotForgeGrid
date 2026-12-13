'use strict';
// A race screen for the device bindings, as renderer/race.ts gives it (its dev.bind({...}) block): a real engine (engine.ts createRace), the
// device's laps through crossCar -> eng.cross, the sector times through SectorTimes as race.ts does, the race log through eng.logEvent, and
// update() after every crossing and on the 100 ms race timer, which calls device.sync() as race.ts updateNow does. No DOM.
const path = require('node:path');
// the compiled renderer of this checkout (npm run build first), or SF_APP
const APP = process.env.SF_APP || path.resolve(__dirname, '../../../../app/renderer');
const req = m => require(path.join(APP, m));

function createRaceScreen(o) {
  const { createRace } = req('engine.js');
  const ST = req('sectortimes.js');
  const now = o.now;
  const entries = Array.from({ length: o.cars }, (_, i) => ({
    lane: i,
    driverId: 'd' + i,
    carId: 'c' + i,
    driverName: 'Driver ' + (i + 1),
    ...(o.addresses ? { address: o.addresses[i] } : {})
  }));
  const eng = createRace({
    type: 'timed',
    duration: o.minutes || 60,
    entries,
    minLap: 800,
    deviceLaps: true,
    ...(o.engine || {})
  });
  const screen = {
    eng,
    phase: 'ready',
    device: null,
    sectorTracker: null,
    stats: { crosses: 0, counted: 0, updates: 0, syncs: 0, syncMs: 0, crossMs: 0, maxCrossMs: 0, notices: 0, faults: [], lastNotice: '' },
    lapLatency: [], // [hostAt of the crossing given by the device, now() when counted]
    onCross: null
  };
  const setup = { carControl: o.carControl ? 'on' : 'off', ...(o.setup || {}) };
  const update = () => {
    screen.stats.updates++;
    if (screen.device) {
      const t0 = performance.now();
      screen.device.sync();
      const d = performance.now() - t0;
      screen.stats.syncs++;
      screen.stats.syncMs += d;
    }
  };
  const crossCar = (i, at, m) => {
    if (screen.phase !== 'running') return false;
    const c = eng.cars[i],
      tAt = at !== undefined ? at : now();
    const before = c.laps.length,
      wasStarted = !!c.started;
    screen.stats.crosses++;
    const t0 = performance.now();
    const ok = eng.cross(i, tAt, m);
    const d = performance.now() - t0;
    screen.stats.crossMs += d;
    if (d > screen.stats.maxCrossMs) screen.stats.maxCrossMs = d;
    if (ok && c.laps.length > before) screen.stats.counted++;
    if (screen.onCross) screen.onCross(i, tAt, m, ok);
    update();
    if (!ok) return !wasStarted && !!c.started;
    return true;
  };
  screen.ctx = {
    eng: () => eng,
    phase: () => screen.phase,
    flag: () => eng.flag,
    lights: () => 0,
    setup,
    slotIndex: slot => eng.cars.findIndex(c => c.lane === slot),
    addressIndex: a => eng.cars.findIndex(c => c.address === a),
    minLapMs: () => o.minLapMs || 0,
    deslot: (i, at) => {
      if (i < 0 || screen.phase !== 'running') return;
      if (eng.deslot && eng.deslot(i, Math.min(at, now()))) update();
    },
    crossCar: (i, at, _held, m) => crossCar(i, at, m),
    sectorCross: (i, sector, at, so) => {
      if (!eng.cars[i]) return;
      if (!screen.sectorTracker) screen.sectorTracker = ST.createTracker({ count: o.sectors || 0 });
      if (screen.phase !== 'running') return;
      const tr = screen.sectorTracker;
      tr.cross(i, sector, at, !!(so && so.fresh));
      for (const k of tr.cars()) {
        const sp = tr.car(k);
        if (sp && eng.cars[k]) eng.cars[k].splits = sp;
      }
    },
    pitEdge: (i, inPit, at) => {
      if (i < 0) return;
      const t = Math.min(at, now());
      eng.pitSensor(i, inPit, t);
      if (inPit) {
        if (screen.phase === 'running') eng.block(i, t, true);
      } else eng.unblock(i, t);
      update();
    },
    trackcall: () => {},
    timingFault: (dev, text) => screen.stats.faults.push([now(), dev, text]),
    notice: text => {
      screen.stats.notices++;
      screen.stats.lastNotice = text;
    },
    log: (kind, i, data) => {
      try {
        if (eng.logEvent) eng.logEvent(kind, i, now(), data);
      } catch {
        /* a record only */
      }
    },
    actions: { start() {}, pause() {}, red() {}, stop() {} },
    now,
    ghost: o.ghost || null
  };
  let timer = null;
  screen.bind = bindFn => {
    screen.device = bindFn(screen.ctx);
    return screen.device;
  };
  screen.start = () => {
    screen.phase = 'running';
    eng.start(now());
    if (screen.device && screen.device.power) screen.device.power(true);
    update();
    timer = setInterval(() => {
      eng.tick(now());
      if (eng.status === 'finished') screen.phase = 'finished';
      update();
    }, 100);
  };
  screen.stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
    if (eng.status === 'running' || eng.status === 'paused') eng.stop(now());
    screen.phase = 'finished';
    update();
  };
  screen.pause = () => {
    eng.pause(now());
    screen.phase = 'paused';
    update();
  };
  screen.resume = () => {
    eng.resume(now());
    screen.phase = 'running';
    update();
  };
  return screen;
}
module.exports = { createRaceScreen, APP, req };
