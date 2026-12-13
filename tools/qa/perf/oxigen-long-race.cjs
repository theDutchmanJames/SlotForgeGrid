'use strict';
// A long oXigen race in virtual time (a permanent check; performance review 2026-12): the real link (oxigenlink.ts createLink) on the virtual
// dongle (oxigensim.ts asPort), bound to a real engine race (OxigenLink.bindRace + lib/racectx.js, as race.ts binds it), with car control on
// (damage levels change, so limits are sent), a Pacer ghost on its own controller, a yellow flag and a pause, the Push & Save system on (its
// per-lap list once made every Live Race message grow), and Live Race sharing (LiveShare.sender as the race window, LiveShare.applyDynamic as
// main.ts). Every 5 minutes: heap, timers, capture log, race log, command latency, message size.
// Limits (pass/fail): Live Race messages under MSG_KB and not growing with the race, no resync, every lap of the dongle counted, no timer or
// listener left after close, the heap not growing, the sender fast enough.
// Run (npm run build first): npm run perf:oxigen-long   (node --expose-gc tools/qa/perf/oxigen-long-race.cjs [--minutes 20] [--cars 20]
//   [--tick 10] [--no-pushsave] [--json out.json])
const { createClock } = require('./lib/vclock.js');
const { createRaceScreen, req } = require('./lib/racectx.js');
const { heapMB, countListeners, stats, table, jsonBytes, limits } = require('./lib/probe.js');
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i >= 0 ? process.argv[i + 1] : d;
};
const MIN = Number(arg('minutes', 20)),
  PUSHSAVE = !process.argv.includes('--no-pushsave'),
  MSG_KB = Number(arg('msg-kb', 40)),
  CARS = Number(arg('cars', 20)),
  TICK = Number(arg('tick', 10)),
  GHOST_ID = CARS < 39 ? CARS + 1 : 0;

(async () => {
  const vc = createClock({ minDelay: 1 }).install();
  const OP = req('oxigenprotocol.js'),
    OL = req('oxigenlink.js'),
    OS = req('oxigensim.js'),
    LS = req('liveshare.js');
  const specs = Array.from({ length: CARS }, (_, i) => ({ id: i + 1, lapMs: 5200 + ((i * 97) % 900), noise: 250 }));
  if (GHOST_ID) specs.push({ id: GHOST_ID, lapMs: 6000, noise: 60, ghost: true });
  const sim = OS.createSim({ now: vc.now, cars: specs, random: mulberry(7) });
  const link = OL.createLink({ now: vc.now });
  const subs = countListeners(link);
  // command latency: carCommand() -> the frame that carries it reaching the dongle
  const pend = new Map(),
    cmdLat = [],
    cmdCalls = { n: 0, superseded: 0 };
  const origCmd = link.carCommand;
  link.carCommand = (id, code, value) => {
    cmdCalls.n++;
    const k = id + ':' + code;
    if (pend.has(k)) cmdCalls.superseded++;
    pend.set(k, { value, t: vc.now() });
    return origCmd(id, code, value);
  };
  let frames = 0,
    cmdFrames = 0,
    stateFrames = 0;
  const origWrite = sim.write;
  sim.write = bytes => {
    for (let i = 0; i + 11 <= bytes.length; i += 11) {
      const d = OP.decodeTx(bytes.slice(i, i + 11));
      frames++;
      if (d.individual) {
        cmdFrames++;
        const k = d.individual.id + ':' + OP.COMMANDS_NAME?.[d.individual.code];
        const name = d.individual.name;
        const p = pend.get(d.individual.id + ':' + name);
        if (p && p.value === d.individual.value) {
          cmdLat.push(vc.now() - p.t);
          pend.delete(d.individual.id + ':' + name);
        }
        void k;
      } else stateFrames++;
    }
    return origWrite(bytes);
  };
  const port = sim.asPort(TICK);
  const ghostLaps = [];
  const ghost = GHOST_ID
    ? { drive: 'oxigen', address: GHOST_ID, lap: (at, ms) => ghostLaps.push([at, ms]), speed: () => 64, deslot() {} }
    : null;
  const screen = createRaceScreen({
    now: vc.now,
    cars: CARS,
    minutes: MIN + 5,
    carControl: true,
    minLapMs: 2000,
    ghost,
    engine: PUSHSAVE ? { pushsave: { mode: 'median' } } : {}
  });
  const opened = await link.open(port, { name: 'virtual', virtual: true });
  if (!opened) throw new Error('open failed: ' + link.error);
  screen.bind(ctx => OL.bindRace(link, ctx, () => ({ pit: 'entry' })));
  await vc.advance(500);
  screen.start();

  // Live Race: as race.ts share() — at most every 80 ms, from update(); here every engine update that is 80 ms after the last
  const sender = LS.sender();
  let dyn = null,
    lastShare = -1e9;
  const share = { n: 0, bytes: [], packMs: [], applyMs: [], resync: 0 };
  const flash = new Map(),
    bestBy = new Map();
  const doShare = () => {
    const t = vc.now();
    if (t - lastShare < 80) return;
    lastShare = t;
    const t0 = performance.now();
    const msg = sender.pack(
      {
        eng: screen.eng,
        raceId: 'r1',
        phase: screen.phase,
        calling: false,
        lights: 0,
        heat: null,
        flash,
        bestAll: null,
        bestAllName: '',
        bestBy,
        now: t,
        layout: null,
        notice: screen.stats.lastNotice,
        acks: [],
        pluginViews: {},
        champ: null,
        season: null,
        review: null,
        tokens: null,
        after: null,
        follow: null
      },
      t
    );
    const t1 = performance.now();
    if (!msg) return;
    share.packMs.push(t1 - t0);
    const t2 = performance.now();
    const r = LS.applyDynamic(dyn, msg);
    share.applyMs.push(performance.now() - t2);
    if (!r.ok) {
      share.resync++;
      dyn = null;
      sender.reset();
    } else if (!r.stale) dyn = r.state;
    share.n++;
    share.bytes.push(jsonBytes(msg));
  };
  const origSync = screen.device.sync;
  screen.device.sync = () => {
    origSync();
    doShare();
  };

  // the race systems: every 3 s one car's damage level changes (car control sends its limit), a yellow at 20 min, a pause at 40 min
  const rnd = mulberry(11);
  let dmgChanges = 0;
  const dmgTimer = setInterval(() => {
    const c = screen.eng.cars[Math.floor(rnd() * CARS)];
    const lv = Math.floor(rnd() * 5) - 1;
    c.dmgLvl = lv < 0 ? undefined : lv;
    dmgChanges++;
  }, 3000);

  const rows = [];
  const cpu0 = process.cpuUsage(),
    wall0 = performance.now();
  const h0 = heapMB();
  let lastCpu = process.cpuUsage(),
    lastWall = performance.now();
  for (let m = 1; m <= MIN; m++) {
    if (m === 20) screen.eng.setFlag('yellow', vc.now());
    if (m === 22) screen.eng.setFlag('yellow', vc.now()); // (lifts it)
    if (m === 40) screen.pause();
    await vc.advance(m === 40 ? 0 : 0);
    if (m === 41) screen.resume();
    await vc.advance(60000);
    const cpu = process.cpuUsage(lastCpu);
    const wall = performance.now() - lastWall;
    lastCpu = process.cpuUsage();
    lastWall = performance.now();
    if (m % 5 === 0 || m === 1) {
      const h = heapMB();
      const lapsEng = screen.eng.cars.reduce((n, c) => n + c.laps.length, 0);
      rows.push({
        min: m,
        heapMB: h.heap,
        rssMB: h.rss,
        timers: vc.live,
        subs: subs.events + '/' + subs.statuses,
        capLines: link.lines.length,
        capOmit: link.omitted,
        raceEvents: screen.eng.events.length,
        lapsEng,
        recs: link.records,
        framesOut: link.framesOut,
        cmdPend: pend.size,
        cmdLatMaxMs: cmdLat.length ? Math.max(...cmdLat.slice(-500)) : 0,
        shareKB: share.bytes.length ? +(share.bytes[share.bytes.length - 1] / 1024).toFixed(1) : 0,
        packMs: share.packMs.length ? +stats(share.packMs.slice(-200)).p50.toFixed(2) : 0,
        applyMs: share.applyMs.length ? +stats(share.applyMs.slice(-200)).p50.toFixed(2) : 0,
        cpuPerVsec: +((cpu.user + cpu.system) / 1000 / 60).toFixed(2),
        wallS: +(wall / 1000).toFixed(1)
      });
    }
  }
  clearInterval(dmgTimer);
  // laps: what the dongle counted against what the race counted (the first crossing only starts a car's timing)
  const simLaps = sim.cars.filter(c => !c.ghost).map(c => c.laps);
  const engLaps = screen.eng.cars.map(c => c.laps.length);
  const diff = simLaps.map((s, i) => s - engLaps[i]);
  const counts = screen.device.counts();
  screen.stop();
  screen.device.off();
  await link.close();
  await vc.advance(1000);
  const cpuAll = process.cpuUsage(cpu0);
  const out = {
    run: `oXigen ${CARS} cars${GHOST_ID ? ' + ghost' : ''}, ${MIN} min virtual, tick ${TICK} ms${PUSHSAVE ? ', Push & Save on' : ''}`,
    wallS: +((performance.now() - wall0) / 1000).toFixed(1),
    cpuMsPerVirtualSec: +((cpuAll.user + cpuAll.system) / 1000 / (MIN * 60)).toFixed(2),
    heapStartMB: h0.heap,
    rows,
    lapsDiffSimMinusEngine: diff,
    holdCounts: counts,
    engine: {
      crosses: screen.stats.crosses,
      counted: screen.stats.counted,
      crossMsMean: +(screen.stats.crossMs / Math.max(1, screen.stats.crosses)).toFixed(3),
      crossMsMax: +screen.stats.maxCrossMs.toFixed(2),
      syncs: screen.stats.syncs,
      syncMsMean: +(screen.stats.syncMs / Math.max(1, screen.stats.syncs)).toFixed(3)
    },
    commands: {
      calls: cmdCalls.n,
      superseded: cmdCalls.superseded,
      delivered: cmdLat.length,
      pendingAtEnd: pend.size,
      latency: stats(cmdLat),
      dmgChanges,
      cmdFrames,
      stateFrames,
      frames,
      framesPerSec: +(frames / (MIN * 60)).toFixed(2)
    },
    share: {
      msgs: share.n,
      perSec: +(share.n / (MIN * 60)).toFixed(2),
      bytes: stats(share.bytes),
      packMs: stats(share.packMs),
      applyMs: stats(share.applyMs),
      resync: share.resync,
      lastKB: +(share.bytes[share.bytes.length - 1] / 1024).toFixed(1)
    },
    ghostLaps: ghostLaps.length,
    timersAfterClose: vc.live,
    subsAfterOff: { ...subs },
    framer: link.framerStats(),
    vclock: vc.stats
  };
  table(rows);
  const { rows: _r, ...rest } = out;
  console.log(JSON.stringify(rest, null, 1));
  if (arg('json')) require('node:fs').writeFileSync(arg('json'), JSON.stringify(out, null, 1));
  vc.uninstall();
  const L = limits('oXigen long race'),
    early = rows.find(r => r.min >= 5) || rows[0],
    last = rows[rows.length - 1],
    kb = share.bytes.map(b => b / 1024);
  L.ok(
    `Live Race messages under ${MSG_KB} KB (95 % of them)`,
    stats(kb).p95 <= MSG_KB,
    `p95 ${stats(kb).p95.toFixed(1)} KB, max ${stats(kb).max.toFixed(1)} KB`
  );
  L.ok(
    'Live Race messages do not grow with the race (the last within 30 % of the one at 5 minutes)',
    last.shareKB <= early.shareKB * 1.3 + 1,
    `${early.shareKB} KB at ${early.min} min, ${last.shareKB} KB at ${last.min} min`
  );
  L.ok('no message refused (no resync)', share.resync === 0, share.resync);
  L.ok('the sender packs a message in under 10 ms (95 %)', stats(share.packMs).p95 <= 10, `p95 ${stats(share.packMs).p95} ms`);
  L.ok(
    'every lap the dongle counted is in the race (one in flight at the end)',
    diff.every(d => d >= 0 && d <= 1),
    JSON.stringify(diff)
  );
  L.ok('no timer left after close', out.timersAfterClose === 0, out.timersAfterClose);
  L.ok('no listener left after off()', subs.events === 0 && subs.statuses === 0, JSON.stringify(subs));
  L.ok(
    'the heap does not grow (under 10 MB from 5 minutes to the end)',
    last.heapMB - early.heapMB <= 10,
    `${early.heapMB} -> ${last.heapMB} MB`
  );
  L.done();
})().catch(e => {
  console.error(e);
  process.exit(1);
});
function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
