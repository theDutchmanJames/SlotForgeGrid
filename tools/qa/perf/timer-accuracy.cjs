'use strict';
// Timer accuracy: the lap-time path from the device clock to the engine (a permanent check; performance review 2026-12).
//  A. oXigen: the race timer's time of a lap (used after a pause; the lap time is the controller's own) across the 24-bit race-timer wrap (46.6 h), with the record's delay byte (instant = timer - delay) on both sides.
//  B. oXigen: a race in virtual time with the dongle's clock exact and 0.24 % slow (the drift a race log showed): measured lap times against
//     the true lap times (host clock), the host time of a lap against the true crossing time.
//  C. Carrera: a lap across the 32-bit CU clock wrap (49.7 days), a CU clock reset mid-race (a new epoch: that lap has no CU time).
//  D. Carrera: a race with the CU clock exact, 50 ppm, 500 ppm and 0.24 % slow and 0.24 % fast: the host time each crossing is given to the
//     race (carrerarace.ts hostClock) against the true crossing time, and the measured lap times against the true ones.
// Limits (pass/fail): every wrap and epoch case of A and C; B with the dongle exact: a lap time within one step of the controller's clock (99.25 a second: 5 ms
// either way); D: the host time of a crossing within
// DRIFT_MS of the true time in the last 5 minutes and never more than twice that late, at every clock rate.
// Run (npm run build first): npm run perf:timers   (node tools/qa/perf/timer-accuracy.cjs [--minutes 20] [--drift-ms 50])
const { createClock } = require('./lib/vclock.js');
const { createRaceScreen, req } = require('./lib/racectx.js');
const { serialPort } = require('./lib/cuport.js');
const { stats, table, limits } = require('./lib/probe.js');
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i >= 0 ? process.argv[i + 1] : d;
};
const MIN = Number(arg('minutes', 20)),
  DRIFT_MS = Number(arg('drift-ms', 50));
const L = limits('timer accuracy');
const OP = req('oxigenprotocol.js'),
  CP = req('carreraprotocol.js');
const ok = (name, cond, extra = '') => L.ok(name, cond, extra);

// ---- A ----
{
  const W = OP.WRAP_V4;
  for (const [t1, d1, t2, d2] of [
    [W - 300, 0, 250, 0],
    [W - 50, 0, 500, 0],
    [20, 40, 570, 30], // (instant of the first lap before the wrap: 20 - 40 < 0)
    [W - 10, 5, 540, 255]
  ]) {
    const tr = new OP.CarTracker(1);
    tr.setRaceState('run');
    const rec = (laps, timerCs, delayCs, ticks) => OP.decodeRecord(OP.encodeRecord({ id: 1, laps, timerCs, delayCs, lapTicks: ticks }));
    tr.push(rec(10, t1, d1, 500), 0); // (first record: the baseline is the instant of its last lap)
    const ev = tr.push(rec(11, t2, d2, 545), 1000).find(e => e.type === 'lap');
    const want = ((((t2 - d2 - (t1 - d1)) % W) + W) % W) * 10;
    ok(`oXigen 24-bit wrap: timer ${t1}-${d1} -> ${t2}-${d2}`, ev && ev.deltaMs === want, `deltaMs ${ev && ev.deltaMs}, want ${want}`);
  }
}
// ---- C ----
{
  const WR = 2 ** 32;
  const tr = new CP.EventTracker();
  const f = (addr, time) => CP.decode(CP.cuTimer(addr, time, 1));
  tr.push(f(1, WR - 3000));
  const e = tr.push(f(1, 4500)).find(x => x.type === 'crossing');
  ok('Carrera 32-bit wrap: a lap across the wrap', e && e.lapMs === 7500 && !e.spansEpoch, `lapMs ${e && e.lapMs}`);
  const tr2 = new CP.EventTracker();
  tr2.push(f(1, WR - 70000));
  const e2 = tr2.push(f(1, 5000));
  ok(
    'Carrera 32-bit wrap after a gap over 60 s near the wrap: read as a new epoch, the lap has no CU time (safe)',
    e2.some(x => x.type === 'epoch') && e2.find(x => x.type === 'crossing').lapMs === null
  );
  const tr3 = new CP.EventTracker();
  tr3.push(f(1, 100000));
  const e3 = tr3.push(f(1, 1200)); // (the CU clock was reset)
  const c3 = e3.find(x => x.type === 'crossing');
  ok(
    'Carrera clock reset: new epoch, the lap across it has no CU time and is marked',
    e3.some(x => x.type === 'epoch') && c3.lapMs === null && c3.spansEpoch === true
  );
  const tr4 = new CP.EventTracker();
  tr4.push(f(1, 100000));
  tr4.push(f(2, 100200));
  const e4 = tr4.push(f(1, 100100)); // (out of order by 100 ms: two cars in one rail cycle) — (same car twice: the debounce makes it impossible)
  ok('Carrera 100 ms out of order (within reorderMs 250) is not an epoch', !e4.some(x => x.type === 'epoch'));
}

function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// ---- B ----
async function oxDrift(rate) {
  const vc = createClock({ minDelay: 1 }).install();
  const OL = req('oxigenlink.js'),
    OS = req('oxigensim.js');
  const CARS = 20;
  // the dongle's clock runs at (1 + rate) of the host's: its 10 ms steps, its race timer and its records
  const simNow = () => vc.now() * (1 + rate);
  const sim = OS.createSim({ now: simNow, cars: CARS, random: mulberry(2) });
  const truth = sim.cars.map(() => []);
  const ot = sim.tick;
  sim.tick = t => {
    const b = sim.cars.map(c => c.laps);
    ot(t);
    sim.cars.forEach((c, i) => c.laps > b[i] && truth[i].push((c.lastCrossCs * 10) / (1 + rate))); // (the true host time of the crossing)
  };
  const link = OL.createLink({ now: vc.now });
  const port = sim.asPort(10);
  const screen = createRaceScreen({ now: vc.now, cars: CARS, minutes: MIN + 5 });
  const seen = [];
  screen.onCross = (i, at, m, okc) => okc && seen.push({ i, at, ms: m && m.measuredMs, n: screen.eng.cars[i].laps.length });
  if (!(await vc.until(link.open(port, { virtual: true })))) throw new Error(link.error);
  screen.bind(ctx => OL.bindRace(link, ctx, () => ({})));
  await vc.advance(200);
  screen.start();
  const t0 = vc.now(); // (the dongle's race timer starts about here: Start after Stop)
  await vc.advance(MIN * 60000);
  screen.stop();
  screen.device.off();
  await vc.until(link.close());
  vc.uninstall();
  // each counted lap: measured against true (host) lap time; the host time given against the true crossing time
  const err = [],
    hostLag = [],
    errFirst10 = [],
    errLast10 = [];
  const k = sim.cars.map(() => 0);
  for (const s of seen) {
    const tr = truth[s.i];
    // the crossing the race got: the latest true crossing at or before the host time
    let j = k[s.i];
    while (j + 1 < tr.length && tr[j + 1] + t0 <= s.at + 0.5) j++;
    k[s.i] = j;
    if (j < 1 || !s.ms) continue;
    const real = tr[j] - tr[j - 1];
    const e = s.ms - real;
    err.push(e);
    hostLag.push(s.at - (tr[j] + t0));
    if (s.at - t0 < 10 * 60000) errFirst10.push(e);
    if (s.at - t0 > (MIN - 10) * 60000) errLast10.push(e);
  }
  return {
    clock: rate === 0 ? 'dongle exact' : `dongle ${(rate * 100).toFixed(2)} %`,
    laps: err.length,
    lapErrMeanMs: +stats(err).mean.toFixed(1),
    lapErrMinMs: stats(err).min,
    lapErrMaxMs: stats(err).max,
    outliers50ms: err.filter(e => Math.abs(e - stats(err).mean) > 50).length,
    first10minMean: +stats(errFirst10).mean.toFixed(1),
    last10minMean: +stats(errLast10).mean.toFixed(1),
    hostAtLagP50ms: +stats(hostLag).p50.toFixed(0),
    hostAtLagMaxms: +stats(hostLag).max.toFixed(0)
  };
}
// ---- D ----
async function cuDrift(rate) {
  const vc = createClock({ minDelay: 1 }).install();
  const CL = req('carreralink.js'),
    CR = req('carrerarace.js'),
    CS = req('carrerasim.js');
  const simNow = () => vc.now() * (1 + rate);
  const sim = CS.createSim({ now: simNow, random: mulberry(8), checkLanes: 0 });
  // the true host time of each crossing (the sim's own clock runs at 1 + rate)
  const hostOf = new Map();
  let n = 0;
  const ot = sim.tick;
  sim.tick = () => {
    ot();
    const cr = sim.crossings, // (the newest 4096: sim.totals counts them all)
      total = sim.totals.crossings;
    for (; n < total; n++) {
      const x = cr[cr.length - (total - n)];
      if (x) hostOf.set(x.address + ':' + x.time, vc.now());
    }
  };
  const port = serialPort(sim);
  const link = CL.createLink({ now: vc.now });
  const screen = createRaceScreen({ now: vc.now, cars: 6, minutes: MIN + 5 });
  const lag = [],
    lapErr = [],
    lagEarly = [],
    lagLate = [];
  let lastCu = null;
  link.on(e => e.type === 'crossing' && (lastCu = e));
  const prevHost = new Map();
  screen.onCross = (i, at, m) => {
    const e = lastCu;
    if (!e) return;
    const h = hostOf.get(e.address + ':' + e.cuMs);
    if (h === undefined) return;
    const l = at - h;
    lag.push(l);
    if (h < 5 * 60000) lagEarly.push(l);
    if (h > (MIN - 5) * 60000) lagLate.push(l);
    const ph = prevHost.get(i);
    if (ph !== undefined && m && m.measuredMs) lapErr.push(m.measuredMs - (h - ph));
    prevHost.set(i, h);
  };
  if (!(await vc.until(link.open(port, {})))) throw new Error(link.error);
  screen.bind(ctx => CR.bind(link, ctx, {}));
  screen.start();
  await vc.advance(MIN * 60000);
  screen.stop();
  screen.device.off();
  await vc.until(link.close());
  vc.uninstall();
  return {
    clock: rate === 0 ? 'CU exact' : `CU ${rate > 0 ? '+' : ''}${(rate * 1e6).toFixed(0)} ppm`,
    laps: lag.length,
    atLagFirst5minMs: +stats(lagEarly).mean.toFixed(1),
    atLagLast5minMs: +stats(lagLate).mean.toFixed(1),
    atLagMinMs: +stats(lag).min.toFixed(1),
    atLagMaxMs: +stats(lag).max.toFixed(1),
    lapErrMeanMs: +stats(lapErr).mean.toFixed(2),
    lapErrMaxAbsMs: +Math.max(...lapErr.map(Math.abs)).toFixed(1)
  };
}

(async () => {
  console.log(`\nB. oXigen, 20 cars, ${MIN} min: measured lap time - true lap time, and host time given - true crossing time`);
  const b = [];
  for (const r of [0, -0.0024]) b.push(await oxDrift(r));
  table(b);
  console.log(`\nD. Carrera, 6 cars, ${MIN} min: host time given to the race (toHost) - true crossing time, and lap time error`);
  const d = [];
  for (const r of [0, -50e-6, -500e-6, -0.0024, 0.0024]) d.push(await cuDrift(r));
  table(d);
  const exact = b.find(x => x.clock === 'dongle exact');
  L.ok(
    'oXigen, the dongle clock exact: every lap time within one step of the controller’s clock',
    exact && exact.lapErrMinMs >= -6 && exact.lapErrMaxMs <= 6,
    exact && `${exact.lapErrMinMs}..${exact.lapErrMaxMs} ms`
  );
  for (const x of d) {
    L.ok(
      `Carrera, ${x.clock}: the host time of a crossing within ${DRIFT_MS} ms in the last 5 minutes`,
      Math.abs(x.atLagLast5minMs) <= DRIFT_MS,
      `${x.atLagLast5minMs} ms`
    );
    L.ok(
      `Carrera, ${x.clock}: never more than ${DRIFT_MS * 2} ms off`,
      Math.max(Math.abs(x.atLagMinMs), Math.abs(x.atLagMaxMs)) <= DRIFT_MS * 2,
      `${x.atLagMinMs}..${x.atLagMaxMs} ms`
    );
  }
  L.done();
})().catch(e => {
  console.error(e);
  process.exit(1);
});
