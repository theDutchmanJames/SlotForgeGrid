// Replays three real oXigen races, recorded by Slot.it's own Chrono software, through Grid's oXigen decoder (oxigenprotocol.ts: decodeRecord,
// CarTrackers) and its race engine, and compares what Grid counts with what Chrono recorded: every car's lap total, its best lap and the final
// order. A local check only: the logs are public on GitHub (the RazManager repository) and are downloaded into .tmp-test/chronolog (never
// committed, never shipped); without them the check says SKIPPED and passes. Team names are read but never printed.
//   node tools/node-ts.cts tools/qa/chronolog-replay.cts [--download]
// RevoSlot260315.txt carries the dongle's own first 9 bytes of every record (b0-b8): those bytes go through the decoder as they came. The two
// GT logs have no bytes: each lap is made into a record from its fields (car, lap total, lap time). Chrono's lap column is the dongle's total
// minus 1 (its first crossing starts lap 1; the bytes of RevoSlot show it, car 3: 1017 in the column, 1018 in b5-b6), so the k-th row of a
// car is the dongle's lap total k. The dongle race timer (b10-b12) is the
// log's "Last event" time in both. Each record is sent twice, 300 ms apart, as the dongle repeats a car about every 300 ms.
const fs = require('node:fs'),
  path = require('node:path');
const root = path.resolve(__dirname, '../..');
const P = require(path.join(root, 'renderer/oxigenprotocol.js'));
const E = require(path.join(root, 'renderer/engine.js'));
const DIR = path.join(root, '.tmp-test', 'chronolog');
const FILES = ['RevoSlot260315.txt', 'GT31.txt', 'GT32.txt'];
const SOURCE = 'https://raw.githubusercontent.com/RazManager/RazManager/HEAD/dotnet/RazManager.IO/';

/** what the tracker reports (types/renderer/oxigen.d.ts OxigenEvent, the fields read here: the renderer types are not in this tool's build) */
interface TrackerEvent {
  type: string;
  id: number;
  atMs: number;
  step?: number;
  missed?: number;
  lapMs?: number | null;
  resetLap?: boolean;
}
interface Row {
  id: number;
  laps: number;
  lastMs: number | null;
  bestMs: number | null;
  atMs: number;
  bytes: number[] | null;
}

const time = (s: string) => {
  const m = /(\d+):(\d+):(\d+),(\d+)/.exec(String(s || '').trim());
  return m ? ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * 1000 + +m[4].padEnd(3, '0').slice(0, 3) : null;
};
function parse(text: string): Row[] {
  const rows: Row[] = [];
  for (const line of text.split(/\r?\n/)) {
    const c = line.split('\t');
    if (c.length < 8 || !/^\s*\d+\s*$/.test(c[0])) continue;
    const hex = c.find(x => /^[0-9A-F]{18}$/i.test(x.trim()));
    rows.push({
      id: +c[0],
      laps: +c[1],
      lastMs: time(c[3]),
      bestMs: time(c[4]),
      atMs: time(c[5]) ?? 0,
      bytes: hex
        ? hex
            .trim()
            .match(/../g)!
            .map((h: string) => parseInt(h, 16))
        : null
    });
  }
  return rows.sort((a, b) => a.atMs - b.atMs);
}
function record(r: Row, dongleLaps: number) {
  const b = r.bytes
    ? Uint8Array.from([...r.bytes, 0, 0, 0, 0])
    : P.encodeRecord({ id: r.id, laps: dongleLaps, lapTicks: Math.round(((r.lastMs || 0) * 99.25) / 1000), onTrack: true });
  const cs = Math.round(r.atMs / 10);
  b[9] = 0; // (no battery, call or buttons in the log)
  b[10] = (cs >> 16) & 255;
  b[11] = (cs >> 8) & 255;
  b[12] = cs & 255;
  return b;
}

function replay(name: string, rows: Row[]) {
  const out: string[] = [];
  let fails = 0;
  const check = (ok: boolean, what: string, detail = '') => {
    out.push(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '  (' + detail + ')' : ''}`);
    if (!ok) fails++;
  };
  const trackers = new P.CarTrackers({ lapTime: 'field' });
  trackers.setRaceState('run');
  const ids = [...new Set(rows.map(r => r.id))].sort((a, b) => a - b);
  const race = E.createRace({
    type: 'race',
    laps: 100000,
    entries: ids.map((id, lane) => ({ lane, driverId: 'd' + id, driverName: 'Car ' + id }))
  });
  race.start(0);
  const idx = new Map<number, number>(ids.map((id, i) => [id, i]));
  const got = new Map<number, { laps: number; best: number | null; missed: number; glitch: number }>();
  for (const id of ids) got.set(id, { laps: 0, best: null, missed: 0, glitch: 0 });
  // (oxigenlink.ts lap(): laps credited together are spread over the time since the car's last crossing, as the binding does)
  const lastCross = new Map<number, number>();
  const take = (events: TrackerEvent[]) => {
    for (const e of events) {
      const g = got.get(e.id);
      if (!g) continue;
      if (e.type === 'lap') {
        const n = Math.max(1, e.step || 1);
        g.laps += n;
        g.missed += e.missed || 0;
        if (e.lapMs && e.lapMs > 0 && !e.missed && !e.resetLap) g.best = g.best === null ? e.lapMs : Math.min(g.best, e.lapMs);
        const from = lastCross.get(e.id) ?? 0,
          share = (e.atMs - from) / n;
        for (let k = 1; k <= n; k++) race.cross(idx.get(e.id)!, Math.round(from + share * k));
        lastCross.set(e.id, e.atMs);
      } else if (e.type === 'glitch') g.glitch++;
    }
  };
  const decode = (b: Uint8Array) => P.decodeRecord(b, { layout: 'v4' });
  // every record now, and again 300 ms later (the dongle's round robin)
  const timeline: { at: number; b: Uint8Array }[] = [],
    seen = new Map<number, number>();
  for (const r of rows) {
    seen.set(r.id, (seen.get(r.id) || 0) + 1);
    const b = record(r, seen.get(r.id)!);
    timeline.push({ at: r.atMs, b }, { at: r.atMs + 300, b });
  }
  timeline.sort((a, b) => a.at - b.at);
  for (const t of timeline) take(trackers.push(decode(t.b), t.at));
  take(trackers.tick((timeline.at(-1)?.at || 0) + 1000));

  // what Chrono recorded at the end
  const last = new Map<number, Row>(),
    best = new Map<number, number>();
  for (const r of rows) {
    last.set(r.id, r);
    if (r.bestMs) best.set(r.id, r.bestMs);
  }
  const lapDiff = ids.filter(id => got.get(id)!.laps !== last.get(id)!.laps);
  check(
    lapDiff.length === 0,
    `every car's lap total matches Chrono (${ids.length} cars, ${rows.length} lap rows)`,
    lapDiff.map(id => `car ${id}: Grid ${got.get(id)!.laps}, Chrono ${last.get(id)!.laps}`).join('; ')
  );
  const bestDiff = ids.filter(id => {
    const a = got.get(id)!.best,
      b = best.get(id);
    return b !== undefined && (a === null || Math.abs(a - b) > 15);
  });
  check(
    bestDiff.length === 0,
    "every car's best lap matches Chrono (within 15 ms)",
    bestDiff.map(id => `car ${id}: Grid ${got.get(id)!.best}, Chrono ${best.get(id)}`).join('; ')
  );
  const chronoOrder = ids.slice().sort((a, b) => last.get(b)!.laps - last.get(a)!.laps || last.get(a)!.atMs - last.get(b)!.atMs);
  const gridOrder = race.standings().map((s: { car: { driverName: string } }) => +s.car.driverName.replace('Car ', ''));
  check(
    JSON.stringify(gridOrder) === JSON.stringify(chronoOrder),
    "the final order matches Chrono's",
    `Grid ${gridOrder.join(',')} · Chrono ${chronoOrder.join(',')}`
  );
  const missed = [...got.values()].reduce((s, g) => s + g.missed, 0),
    glitches = [...got.values()].reduce((s, g) => s + g.glitch, 0);
  out.push(`info  laps credited without their own record (missed): ${missed} · records refused as glitches: ${glitches}`);
  return { name, out, fails };
}

async function main() {
  fs.mkdirSync(DIR, { recursive: true });
  if (process.argv.includes('--download'))
    for (const f of FILES) {
      if (fs.existsSync(path.join(DIR, f))) continue;
      const res = await fetch(SOURCE + f, { headers: { 'User-Agent': 'SlotForge-Grid-tests' } });
      if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
      fs.writeFileSync(path.join(DIR, f), Buffer.from(await res.arrayBuffer()));
      console.log('downloaded', f);
    }
  const have = FILES.filter(f => fs.existsSync(path.join(DIR, f)));
  if (!have.length) {
    console.log('CHRONOLOG REPLAY SKIPPED: the logs are not downloaded (run with --download)');
    return;
  }
  let fails = 0;
  for (const f of have) {
    const r = replay(f, parse(fs.readFileSync(path.join(DIR, f), 'latin1')));
    console.log('== ' + r.name);
    r.out.forEach(l => console.log(l));
    fails += r.fails;
  }
  console.log(fails ? `CHRONOLOG REPLAY: ${fails} check(s) FAILED` : 'CHRONOLOG REPLAY PASSED');
  process.exitCode = fails ? 1 : 0;
}
main().catch((e: Error) => {
  console.error(e);
  process.exitCode = 1;
});
