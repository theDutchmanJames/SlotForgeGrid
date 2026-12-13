'use strict';
// Throughput of the protocol layers (a permanent check; performance review 2026-12). Pure Node on the compiled app/renderer/*.js (npm run build
// first; SF_APP=<folder> for another build).
//  - oXigen: Framer -> decodeRecord -> CarTrackers for 20 and 39 cars, one record per USB transfer (13 B) and four (52 B)
//  - Carrera: SerialFramer / BleFramer -> decode -> EventTracker for a mix of poll answers (mostly status, some timer records)
// Prints ns per record and the records/s of one core. Limits (pass/fail): the records/s each path must keep, far above what the hardware sends
// (oXigen: 39 cars at 100 records/s; Carrera: about 100 polls/s), so a slow-down by an order of magnitude fails, not machine noise.
// Run: npm run perf:protocol   (node tools/qa/perf/protocol-throughput.cjs [--json])
const { req } = require('./lib/racectx.js');
const OP = req('oxigenprotocol.js');
const CP = req('carreraprotocol.js');

const { limits } = require('./lib/probe.js');
const JSON_OUT = process.argv.includes('--json');
const results = [];
const out = (name, n, ms, extra = {}) => {
  const ns = (ms * 1e6) / n;
  const r = { name, n, ms: +ms.toFixed(1), nsPer: +ns.toFixed(0), perSec: Math.round(1e9 / ns), ...extra };
  results.push(r);
  if (!JSON_OUT) console.log(`${name.padEnd(58)} ${String(r.nsPer).padStart(7)} ns/rec  ${String(r.perSec).padStart(10)} rec/s`);
};
const bench = (fn, reps = 3) => {
  let best = Infinity;
  for (let k = 0; k < reps; k++) {
    const t0 = performance.now();
    fn();
    best = Math.min(best, performance.now() - t0);
  }
  return best;
};

// ---- oXigen: a byte stream of N records, cars in turn, each car laps about every 5.5 s (one record per car every cars*10 ms) ----
function oxStream(cars, n) {
  const st = Array.from({ length: cars }, (_, i) => ({ id: i + 1, laps: 0, next: 5000 + i * 37, last: 0 }));
  const recs = [];
  let t = 0;
  for (let k = 0; k < n; k++) {
    t += 10;
    const c = st[k % cars];
    const cs = Math.floor(t / 10);
    if (t >= c.next) {
      c.laps++;
      c.lastLap = Math.round(((t - c.last) / 1000) * 99.25);
      c.last = t;
      c.next = t + 5500 + ((k * 7919) % 500);
    }
    recs.push(
      OP.encodeRecord({ id: c.id, laps: c.laps, lapTicks: c.lastLap || 0, timerCs: Math.floor(c.last / 10), power: 80, onTrack: true })
    );
    void cs;
  }
  return recs;
}
function chunks(recs, per) {
  const out = [];
  for (let i = 0; i < recs.length; i += per) {
    const a = new Uint8Array(13 * Math.min(per, recs.length - i));
    for (let k = 0; k < per && i + k < recs.length; k++) a.set(recs[i + k], 13 * k);
    out.push(a);
  }
  return out;
}
for (const cars of [20, 39]) {
  const N = 300000;
  const recs = oxStream(cars, N);
  for (const per of [1, 4]) {
    const cks = chunks(recs, per);
    let laps = 0;
    const ms = bench(() => {
      const f = new OP.Framer(),
        tr = new OP.CarTrackers();
      tr.setRaceState('stop');
      tr.setRaceState('run');
      laps = 0;
      let t = 0;
      for (const ch of cks) {
        t += 10 * per;
        for (const it of f.push(ch)) {
          if (it.kind !== 'record') continue;
          const r = OP.decodeRecord(it.bytes);
          for (const e of tr.push(r, t)) if (e.type === 'lap') laps++;
        }
      }
    });
    out(`oXigen framer+decode+tracker  ${cars} cars, ${per} rec/transfer`, N, ms, { laps });
  }
  // the parts on their own
  const ck1 = chunks(recs, 1);
  out(
    `oXigen   Framer.push only     ${cars} cars`,
    N,
    bench(() => {
      const f = new OP.Framer();
      for (const ch of ck1) f.push(ch);
    })
  );
  out(
    `oXigen   decodeRecord only    ${cars} cars`,
    N,
    bench(() => {
      for (const r of recs) OP.decodeRecord(r);
    })
  );
}
// the Framer on garbage (a wrong port, a noisy cable): it drops one byte at a time, buf.slice per push
{
  const N = 2000;
  const g = new Uint8Array(4096).map((_, i) => (i * 131) & 0x7f); // (bit 7 clear: never a record head)
  const ms = bench(() => {
    const f = new OP.Framer();
    for (let k = 0; k < N; k++) f.push(g);
  });
  out('oXigen   Framer on garbage (4 KB chunks, per byte)', N * 4096, ms);
}
// Hardware.line: the capture-log line the link writes for every chunk received (oxigenlink.ts:262)
{
  const H = req('hardware.js');
  const r = oxStream(20, 1)[0];
  const N = 200000;
  out(
    'oXigen   Hardware.line per 13 B chunk (capture log)',
    N,
    bench(() => {
      for (let k = 0; k < N; k++) H.line(k * 10, '<-', r);
    })
  );
}

// ---- Carrera: poll answers. 6 cars + ghost 7 + pace 8, two Check Lanes: 3 sensors per lap of ~5.5 s; at 100 polls/s about 4 % are timer records ----
function cuStream(n, timerShare) {
  const frames = [];
  const st = { fuel: [15, 15, 15, 15, 15, 15, 0, 0], start: 0, mode: 0, pitMask: 0, display: 8, extra: 0 };
  let t = 0,
    car = 0;
  for (let k = 0; k < n; k++) {
    t += 10;
    if ((k * 2654435761) % 1000 < timerShare * 1000) {
      car = (car % 8) + 1;
      frames.push(CP.cuTimer(car, t, (k % 3) + 1));
    } else frames.push(CP.cuStatus(st));
  }
  return frames;
}
for (const share of [0.04, 0.5, 1]) {
  const N = 300000;
  const fr = cuStream(N, share);
  const serial = fr.map(f => CP.text(f + '$'));
  const ble = fr.map(f => CP.text(f.slice(1) + '$'));
  out(
    `Carrera  serial framer+decode+tracker (${share * 100}% timers)`,
    N,
    bench(() => {
      const fm = new CP.SerialFramer(),
        tr = new CP.EventTracker();
      let t = 0;
      for (const b of serial) for (const f of fm.push(b)) tr.push(CP.decode(f), (t += 10));
    })
  );
  out(
    `Carrera  BLE    framer+decode+tracker (${share * 100}% timers)`,
    N,
    bench(() => {
      const fm = new CP.BleFramer(),
        tr = new CP.EventTracker();
      let t = 0;
      for (const b of ble) for (const f of fm.push(b)) tr.push(CP.decode(f), (t += 10));
    })
  );
}
{
  const N = 300000;
  out(
    'Carrera  encode/frame of "?" poll',
    N,
    bench(() => {
      for (let k = 0; k < N; k++) CP.frame({ cmd: 'poll' }, 'serial');
    })
  );
}
if (JSON_OUT) console.log(JSON.stringify(results, null, 1));
// the limits: records a second on one core
const MIN_PER_SEC = {
  'oXigen framer+decode+tracker  39 cars, 1 rec/transfer': 200000,
  'oXigen framer+decode+tracker  39 cars, 4 rec/transfer': 200000,
  'oXigen framer+decode+tracker  20 cars, 1 rec/transfer': 200000,
  'oXigen   Framer on garbage (4 KB chunks, per byte)': 1000000,
  'oXigen   Hardware.line per 13 B chunk (capture log)': 50000,
  'Carrera  serial framer+decode+tracker (4% timers)': 100000,
  'Carrera  BLE    framer+decode+tracker (4% timers)': 100000,
  'Carrera  serial framer+decode+tracker (100% timers)': 100000
};
const L = limits('protocol throughput');
for (const [name, min] of Object.entries(MIN_PER_SEC)) {
  const r = results.find(x => x.name === name);
  L.ok(`${name.replace(/\s+/g, ' ')}: at least ${min} records/s`, r && r.perSec >= min, r ? r.perSec + ' records/s' : 'not measured');
}
L.done();
