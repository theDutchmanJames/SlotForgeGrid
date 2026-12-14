'use strict';
// Reconnect storms in virtual time, mid-race (a permanent check; performance review 2026-12), with the race reacting as race.ts does (a lost
// link while racing: red flag; reconnected: the Race Director restarts a few seconds later).
//  oXigen  --dev oxigen : the dongle unplugged and plugged in again N times (the port's stream ends; the virtual dongle keeps running and its
//                         records in the gap are lost, as a real one's would be). --clear-red-early: the red flag is taken off before the
//                         dongle is back (the reconnect then must not zero the dongle: no Stop then Start)
//  Carrera --dev carrera: the PC-Unit cable pulled N times
//  BLE     --dev ble    : AppConnect dropping, freezing (watchdog), and slow replies past the reply time (late replies, timeouts)
// Limits (pass/fail): no timer or listener left, every lap accounted for (counted, or held/dropped with a notice; none twice), no duplicate
// crossings, lap times right after a reconnect, the dongle never zeroed mid-race.
// Run (npm run build first): npm run perf:reconnect   (node --expose-gc tools/qa/perf/reconnect-storm.cjs --dev oxigen|carrera|ble [--cycles 12])
const { createClock } = require('./lib/vclock.js');
const { createRaceScreen, req } = require('./lib/racectx.js');
const { serialPort } = require('./lib/cuport.js');
const { heapMB, countListeners, stats, table, limits } = require('./lib/probe.js');
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i >= 0 ? process.argv[i + 1] : d;
};
const DEV = arg('dev', 'oxigen'),
  CYCLES = Number(arg('cycles', 12)),
  CLEAR_RED = process.argv.includes('--clear-red-early');

function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// race.ts timingFault: a red flag while running; the restart clears it later
function faultLikeRace(screen, vc) {
  screen.ctx.timingFault = (dev, text) => {
    screen.stats.faults.push([vc.now(), dev, text]);
    if (screen.phase === 'running' && screen.eng.flag !== 'red') {
      screen.eng.setFlag('red', vc.now());
      screen.device && screen.device.sync();
    }
  };
}

async function oxigen() {
  const vc = createClock({ minDelay: 1 }).install();
  const OP = req('oxigenprotocol.js'),
    OL = req('oxigenlink.js'),
    OS = req('oxigensim.js');
  const CARS = 20;
  const rnd = mulberry(3);
  const sim = OS.createSim({ now: vc.now, cars: CARS, random: mulberry(9) });
  // the true crossing times of each car (host clock), from the sim's lap counters
  const truth = sim.cars.map(() => []);
  const origTick = sim.tick;
  sim.tick = t => {
    const before = sim.cars.map(c => c.laps);
    origTick(t);
    sim.cars.forEach((c, i) => {
      if (c.laps > before[i]) truth[i].push({ at: vc.now(), laps: c.laps, timer: sim.timerCs });
    });
  };
  const keep = setInterval(() => sim.tick(vc.now()), 10); // (the dongle runs whether or not the PC is connected)
  const link = OL.createLink({ now: vc.now });
  const subs = countListeners(link);
  let cmdFrames = 0,
    stopFrames = 0,
    startAfterStop = 0,
    lastRace = null;
  const ow = sim.write;
  let unplugged = false;
  sim.write = b => {
    if (unplugged) return; // (unplugged: nothing the PC writes reaches the dongle, so the cars keep the last state they were sent)
    for (let i = 0; i + 11 <= b.length; i += 11) {
      const d = OP.decodeTx(b.slice(i, i + 11));
      if (d.individual) cmdFrames++;
      if (d.race === 'stop') stopFrames++;
      if (lastRace === 'stop' && d.race === 'run') startAfterStop++;
      if (d.race) lastRace = d.race;
    }
    return ow(b);
  };
  const port = sim.asPort(10);
  const screen = createRaceScreen({ now: vc.now, cars: CARS, minutes: 600, carControl: true, minLapMs: 2000 });
  faultLikeRace(screen, vc);
  const lapsSeen = []; // [car, at, measuredMs]
  screen.onCross = (i, at, m, ok) => ok && lapsSeen.push([i, at, m && m.measuredMs]);
  if (!(await vc.until(link.open(port, { virtual: true })))) throw new Error(link.error);
  screen.bind(ctx => OL.bindRace(link, ctx, () => ({})));
  screen.start();
  // five cars limited by damage, so there are limits to re-send
  for (let i = 0; i < 5; i++) screen.eng.cars[i].dmgLvl = i % 3;
  await vc.advance(30000);
  const rows = [];
  const h0 = heapMB();
  const perCycleCmd = [];
  for (let k = 1; k <= CYCLES; k++) {
    const gap = 1000 + Math.floor(rnd() * 8000);
    const c0 = cmdFrames;
    unplugged = true;
    await port.close(); // (unplugged: the stream ends, the link reads done and is lost)
    await vc.advance(gap);
    if (CLEAR_RED && screen.eng.flag === 'red') {
      screen.eng.setFlag('red', vc.now()); // (variant: the Race Director takes the red flag off before the dongle is back)
      screen.device.sync();
    }
    unplugged = false;
    const ok = await vc.until(link.open(port, { virtual: true }));
    if (!ok) throw new Error('reopen failed: ' + link.error);
    await vc.advance(3000);
    if (screen.eng.flag === 'red') {
      screen.eng.setFlag('red', vc.now()); // (the restart: the flag comes off)
      screen.device.sync();
    }
    await vc.advance(12000 + Math.floor(rnd() * 10000));
    perCycleCmd.push(cmdFrames - c0);
    if (k % 5 === 0 || k === 1) {
      const h = heapMB();
      rows.push({
        cycle: k,
        heapMB: h.heap,
        timers: vc.live,
        subs: subs.events + '/' + subs.statuses,
        capLines: link.lines.length,
        raceEvents: screen.eng.events.length,
        faults: screen.stats.faults.length,
        cmdFramesThisCycle: cmdFrames - c0,
        stopFrames,
        startAfterStop
      });
    }
  }
  // laps: every crossing the dongle counted against what the race counted, held and dropped
  const counts = screen.device.counts();
  const engLaps = screen.eng.cars.map(c => c.laps.length);
  const simLaps = sim.cars.map(c => c.laps);
  // lap times: each counted lap's measured time against the true interval of that car's crossings (host clock = dongle clock in the sim)
  const errs = [];
  const big = [];
  for (const [i, at, ms] of lapsSeen) {
    if (!ms) continue;
    const tr = truth[i];
    let j = -1;
    for (let q = tr.length - 1; q >= 0; q--)
      if (tr[q].at <= at + 1) {
        j = q;
        break;
      }
    if (j < 1) continue;
    const real = ((((tr[j].timer - tr[j - 1].timer) % 0x1000000) + 0x1000000) % 0x1000000) * 10; // (the dongle's own driving time: its timer stands in stop and pause)
    const e = ms - real;
    errs.push(Math.abs(e));
    if (Math.abs(e) > 20) big.push({ car: i + 1, at, measured: ms, real, err: e });
  }
  const spec = sim.cars.map(c => [c.lapMs - c.noise - 15, c.lapMs + c.noise + 15]);
  const implausible = lapsSeen.filter(([i, , ms]) => ms && (ms < spec[i][0] || ms > spec[i][1]));
  const dropped = screen.eng.events.filter(e => e.type === 'lap-dropped').length;
  const shortBest = screen.eng.cars.filter((c, i) => c.best !== null && c.best < spec[i][0]).length;
  screen.stop();
  screen.device.off();
  await vc.until(link.close());
  clearInterval(keep);
  await vc.advance(500);
  table(rows);
  console.log(
    JSON.stringify(
      {
        run: `oXigen ${CARS} cars, ${CYCLES} unplug/replug cycles (gap 1-9 s)${CLEAR_RED ? ', red flag cleared before the reconnect' : ''}`,
        heapStartMB: h0.heap,
        lapsSimMinusEngine: simLaps.map((s, i) => s - engLaps[i]),
        totalSim: simLaps.reduce((a, b) => a + b, 0),
        totalEngine: engLaps.reduce((a, b) => a + b, 0),
        holdCounts: counts,
        lapTimeAbsErrMs: stats(errs),
        lapTimesOff20ms: big.length,
        implausibleLapTimes: implausible.length,
        implausibleSample: implausible
          .filter(x => x[1] > 20000)
          .slice(0, 12)
          .map(([i, at, ms]) => ({ car: i + 1, at, ms })),
        engineLapDropped: dropped,
        carsWithImpossibleBest: shortBest,
        lapTimesOffSample: big.slice(0, 8),
        cmdFramesPerReconnect: stats(perCycleCmd),
        stopFrames,
        startAfterStop,
        timersAfterClose: vc.live,
        subsAfterOff: { ...subs },
        faults: screen.stats.faults.length
      },
      null,
      1
    )
  );
  vc.uninstall();
  const unaccounted = simLaps.reduce((a, b) => a + b, 0) - engLaps.reduce((a, b) => a + b, 0) - counts.dropped - counts.held;
  const L = limits(`oXigen reconnect storm (${CYCLES} cycles${CLEAR_RED ? ', red flag cleared early' : ''})`);
  L.ok('no timer left after close', vc.live === 0, vc.live);
  L.ok('no listener left after off()', subs.events === 0 && subs.statuses === 0, JSON.stringify(subs));
  L.ok(
    'every lap of the dongle accounted for: counted, or held or dropped with a notice (one in flight per car)',
    unaccounted >= 0 && unaccounted <= CARS,
    `${unaccounted} unaccounted; dropped ${counts.dropped}, held ${counts.held}`
  );
  L.ok(
    'no lap counted twice (the race never has more laps than the dongle)',
    simLaps.every((s, i) => engLaps[i] <= s),
    JSON.stringify(simLaps.map((s, i) => s - engLaps[i]))
  );
  L.ok('lap times right (none over 20 ms off the dongle)', big.length === 0, big.length);
  L.ok('the dongle is not zeroed mid-race (Stop then Start only at the start)', startAfterStop <= 1, startAfterStop);
  L.done();
}

async function carrera(ble) {
  const vc = createClock({ minDelay: 1 }).install();
  const P = req('carreraprotocol.js'),
    CL = req('carreralink.js'),
    CR = req('carrerarace.js'),
    CS = req('carrerasim.js'),
    CB = req('carrerable.js');
  const rnd = mulberry(4);
  const sim = CS.createSim({ now: vc.now, random: mulberry(6), checkLanes: 2, transport: ble ? 'ble' : 'serial' });
  sim.programGhost(8);
  let extraLate = 0; // (BLE: a reply held back this long, on top of the radio latency)
  let dev, port;
  if (ble) {
    // slow replies: wrap the sim's output so some notifications come late (past the 500 ms reply time) or very late
    // (a GATT link delivers in order: a late notification holds up the ones behind it)
    const on = sim.onData;
    let free = 0;
    sim.onData = f =>
      on(b => {
        const d = extraLate > 0 && rnd() < 0.3 ? extraLate * (0.5 + rnd()) : 0;
        const at = Math.max(vc.now() + d, free);
        free = at;
        if (at > vc.now()) setTimeout(() => f(b), at - vc.now());
        else f(b);
      });
    dev = CB.fakeDevice(sim, { latencyMs: 25 });
    port = CB.createPort(dev);
  } else port = serialPort(sim);
  const link = CL.createLink({ now: vc.now });
  // every crossing the link reports, to find one reported twice or one the CU kept that never came
  const linkCross = new Map();
  link.on(e => {
    if (e.type !== 'crossing') return;
    const k = e.address + ':' + e.sector + ':' + (e.cuMs - 0);
    linkCross.set(k, (linkCross.get(k) || 0) + 1);
  });
  const subs = countListeners(link);
  const screen = createRaceScreen({ now: vc.now, cars: 6, minutes: 600, sectors: 3 });
  faultLikeRace(screen, vc);
  const ghost = { drive: 'cu', address: 7, lap() {}, speed: () => 8, deslot() {} };
  screen.ctx.ghost = ghost;
  if (!(await vc.until(link.open(port, {})))) throw new Error(link.error);
  screen.bind(ctx => CR.bind(link, ctx, {}));
  screen.start();
  await vc.advance(20000);
  const rows = [];
  const h0 = heapMB();
  const modes = ble ? ['drop', 'freeze', 'slow', 'veryslow'] : ['cut'];
  const reconnect = async () => {
    for (let a = 0; a < 20 && !link.connected; a++) {
      if (await vc.until(link.open(port, {}), 5, 30000)) break;
      await vc.advance(1000);
    }
  };
  for (let k = 1; k <= CYCLES; k++) {
    const mode = modes[k % modes.length];
    if (mode === 'cut') {
      port.cut();
      await vc.advance(500 + Math.floor(rnd() * 6000));
      await reconnect();
    } else if (mode === 'drop') {
      dev.drop();
      await vc.advance(500 + Math.floor(rnd() * 3000));
      await reconnect();
    } else if (mode === 'freeze') {
      sim.stall(5000); // (AppConnect freezes with the link up: the 3.5 s watchdog)
      await vc.advance(6000);
      await reconnect();
    } else if (mode === 'slow') {
      extraLate = 450; // (30 % of replies 225-675 ms late: some past the 500 ms reply time)
      await vc.advance(15000);
      extraLate = 0;
    } else if (mode === 'veryslow') {
      extraLate = 2500; // (some replies 1.25-3.75 s late)
      await vc.advance(15000);
      extraLate = 0;
      if (!link.connected) await reconnect();
    }
    await vc.advance(2000);
    if (screen.eng.flag === 'red') {
      screen.eng.setFlag('red', vc.now());
      screen.device.sync();
    }
    await vc.advance(10000 + Math.floor(rnd() * 10000));
    if (k % 5 === 0 || k === 1) {
      const h = heapMB();
      rows.push({
        cycle: k,
        mode,
        heapMB: h.heap,
        timers: vc.live,
        subs: subs.events + '/' + subs.statuses,
        connected: link.connected,
        reconnects: link.reconnects,
        timeouts: link.counts.timeouts,
        late: link.counts.late,
        dup: link.tracker.state().counts.duplicates,
        ringFull: link.tracker.state().counts.ringFull,
        maxInFlight: link.maxInFlight,
        queued: link.queued,
        capLines: link.lines.length,
        raceEvents: screen.eng.events.length,
        maxGatt: dev ? dev.maxGatt : '-'
      });
    }
  }
  const cr = sim.crossings.filter(c => c.sector === 1 && c.address <= 6);
  const perCar = [1, 2, 3, 4, 5, 6].map(a => {
    const all = cr.filter(c => c.address === a);
    return {
      a,
      cu: all.length,
      lostInRing: all.filter(c => c.lost).length,
      debounced: all.filter(c => c.debounced).length,
      engine: screen.eng.cars[a - 1].laps.length
    };
  });
  const tr = link.tracker.state();
  // the CU's clock resets (epochs) make cuMs repeat across epochs only after a reset; none happens here, so cuMs is unique per car and sensor
  const kept = sim.crossings.filter(c => !c.lost && !c.debounced && !c.masked && !c.cleared); // (cleared: emptied by the = the start sends while armed, C12)
  const keyOf = c => c.address + ':' + c.sector + ':' + c.time;
  // (a timer record that was on the wire when the cable came out is gone with it: the cut, not the link, lost it)
  const onCut = new Set(
    ((port.stats && port.stats.lostOnCut) || [])
      .map(t => P.decode(t.replace(/\$$/, '')))
      .filter(d => d.kind === 'timer')
      .map(d => d.address + ':' + d.sector + ':' + d.time)
  );
  const never = kept.filter(c => !linkCross.has(keyOf(c)) && !onCut.has(keyOf(c)) && c.at < vc.now() - 2000);
  const twice = [...linkCross.values()].filter(n => n > 1).length;
  const ringLost = sim.crossings.filter(c => c.lost).length;
  screen.stop();
  screen.device.off();
  await vc.until(link.close());
  await vc.advance(500);
  table(rows);
  console.log(
    JSON.stringify({
      cuCrossingsKept: kept.length,
      reportedByLink: linkCross.size,
      neverReported: never.length,
      lostOnCut: onCut.size,
      writesOnCut: (port.stats && port.stats.writesOnCut) || 0, // (written after the cable came out: never reached the CU)
      neverSample: never.slice(0, 5),
      reportedTwice: twice,
      lostInCuRing: ringLost
    })
  );
  console.log(
    JSON.stringify(
      {
        run: `Carrera ${ble ? 'BLE' : 'serial'}: ${CYCLES} cycles (${modes.join(', ')})`,
        heapStartMB: h0.heap,
        perCar,
        tracker: tr.counts,
        link: link.counts,
        maxInFlight: link.maxInFlight,
        timersAfterClose: vc.live,
        subsAfterOff: { ...subs },
        faults: screen.stats.faults.length,
        simLog: sim.totals.log,
        bleWrites: dev ? dev.writesTotal : null,
        maxGatt: dev ? dev.maxGatt : null
      },
      null,
      1
    )
  );
  vc.uninstall();
  const L = limits(`Carrera ${ble ? 'BLE' : 'serial'} reconnect storm (${CYCLES} cycles)`);
  L.ok('no timer left after close', vc.live === 0, vc.live);
  L.ok('no listener left after off()', subs.events === 0 && subs.statuses === 0, JSON.stringify(subs));
  L.ok('no crossing reported twice by the link', twice === 0, twice);
  L.ok('no duplicate crossing in the tracker', tr.counts.duplicates === 0, tr.counts.duplicates);
  L.ok(
    'a crossing the CU kept but the link never reported is one of the full rings it said',
    never.length <= tr.counts.ringFull,
    `${never.length} never reported, ${tr.counts.ringFull} full rings`
  );
  L.ok(
    'no lap counted twice (the race never has more laps than the CU)',
    perCar.every(p => p.engine <= p.cu),
    JSON.stringify(perCar.map(p => p.cu - p.engine))
  );
  L.ok('one request in flight at a time', link.maxInFlight <= 1, link.maxInFlight);
  if (dev) L.ok('one GATT operation at a time', dev.maxGatt <= 1, dev.maxGatt);
  L.done();
}

(DEV === 'oxigen' ? oxigen() : carrera(DEV === 'ble')).catch(e => {
  console.error(e);
  process.exit(1);
});
