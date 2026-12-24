// SlotForge Grid (plan §3 sector events, §7 the "Sector times" widget, §8 sectors in the result, §10 item 10): the sector times of the cars
// from the sensors of the track. A sensor is numbered as the Carrera Control Unit numbers its timer records: 1 is the finish line, 2 and 3
// are Check Lanes (30371). Sector k runs from sensor k to sensor k + 1, the last sector from the last Check Lane to the finish line: with two
// Check Lanes a lap has 3 sectors. The number of sectors is the track's (Database, Tracks, Sectors) or, without one, the highest sensor seen.
// Per car: the split of each sector of the lap that runs and of the last lap, the personal best of each sector, the session best of each sector
// (and whose it is) and the theoretical best lap (the sum of the best sectors).
// - a missed Check Lane: the time from the sensor before it to the sensor after it spans two sectors, so neither gets a split; the other splits
//   of the lap stand, and the theoretical best only has what was measured
// - a crossing out of order (an older time than the car's last finish): a Check Lane goes into the lap it belongs to; an older finish is left out
// - fresh: the race was not running in between (a pause, a lost link): the car's lap in progress is dropped, its next finish starts a new one
// Pure, tested in Node (tests/sectortimes.test.ts).
const SectorTimesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  type Point = { s: number; at: number };
  type Lap = { start: number; end: number; marks: Point[] };
  type CarState = { start: number | null; marks: Point[]; laps: Lap[]; best: (number | null)[]; seed?: (number | null)[] };
  const MAX = 12; // (the most sectors a track can have: distance.ts MAX_SECTORS)
  // the most sectors a Carrera Control Unit can time: it reports the finish line (sensor group 1) and at most two Check Lanes (groups 2 and 3)
  // [Carrera_PC_Protocol.md, the timer reply's G]. A track may keep more (the Race Director's "last seen in sector N", any device)
  const CARRERA_MAX = 3;
  const byTime = (a: Point, b: Point) => a.at - b.at;

  // the sector times of a stretch from the finish at start to the finish at end (null: the lap still runs): [sector (1-based), ms] for every two
  // crossings in a row of sensors that follow each other. A missed sensor leaves its two sectors out
  function pairsOf(start: number, end: number | null, marks: Point[], n: number): [number, number][] {
    const pts: Point[] = [{ s: 1, at: start }, ...marks.filter(m => m.at > start && (end === null || m.at < end)).sort(byTime)];
    if (end !== null) pts.push({ s: n + 1, at: end });
    const out: [number, number][] = [];
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1],
        b = pts[k];
      if (b.s === a.s + 1 && a.s >= 1 && a.s <= n && b.at > a.at) out.push([a.s, Math.round(b.at - a.at)]);
    }
    return out;
  }
  /** the split of each sector of a stretch (null: not measured) */
  function splitsOf(start: number, end: number | null, marks: Point[], n: number): (number | null)[] {
    const out: (number | null)[] = Array.from({ length: n }, () => null);
    for (const [k, ms] of pairsOf(start, end, marks, n)) out[k - 1] = ms;
    return out;
  }
  /** the theoretical best lap: the sum of the best sectors, null while a sector has no time */
  const theoretical = (best: (number | null)[] | null | undefined) =>
    Array.isArray(best) && best.length && best.every(x => typeof x === 'number' && x > 0)
      ? (best as number[]).reduce((a, b) => a + b, 0)
      : null;
  /** the best of each sector over several cars' bests (the session best): [{ ms, car }] (car: the index in the list), null where none */
  function sessionBest(bests: ((number | null)[] | null | undefined)[]) {
    const n = Math.max(0, ...bests.map(b => (Array.isArray(b) ? b.length : 0)));
    return Array.from({ length: n }, (_, k) => {
      let out: { ms: number; car: number } | null = null;
      bests.forEach((b, i) => {
        const v = Array.isArray(b) ? b[k] : null;
        if (typeof v === 'number' && v > 0 && (!out || v < out.ms)) out = { ms: v, car: i };
      });
      return out as { ms: number; car: number } | null;
    });
  }
  /** how a split is shown: 'sb' the session best (purple), 'pb' the car's best (green), '' else */
  function colourOf(ms: number | null | undefined, pb: number | null | undefined, sb: number | null | undefined) {
    if (typeof ms !== 'number') return '';
    if (typeof sb === 'number' && ms <= sb) return 'sb';
    if (typeof pb === 'number' && ms <= pb) return 'pb';
    return '';
  }
  /** what a result keeps of a car's sector times (standing.sectors): its best sectors and their sum; null when it has none */
  function saved(sp: SF.CarSplits | null | undefined): SF.StandingSectors | null {
    if (!sp || !Array.isArray(sp.best) || !sp.best.some(x => typeof x === 'number')) return null;
    return { best: sp.best.slice(), theoretical: theoretical(sp.best) };
  }

  /** o.count: the track's sectors; o.bests: (review, a crash recovery) per car index the bests it had before (the restored c.splits.best),
   * which its laps from now on can only beat */
  function createTracker(o: { count?: number | null; bests?: ((number | null)[] | null | undefined)[] | null } = {}) {
    const given = Math.max(0, Math.min(CARRERA_MAX, Math.floor(Number(o.count)) || 0)); // (the Check Lanes give 3 at most, whatever the track says)
    let seen = 0; // the highest Check Lane seen
    const cars = new Map<number, CarState>();
    const count = () => (seen >= 2 ? Math.max(given, seen) : 0);
    let n = count();
    const carOf = (i: number) => {
      let c = cars.get(i);
      if (!c) cars.set(i, (c = { start: null, marks: [], laps: [], best: [] }));
      return c;
    };
    const take = (c: CarState, pairs: [number, number][]) => {
      for (const [k, ms] of pairs) if (c.best[k - 1] === null || c.best[k - 1] === undefined || ms < c.best[k - 1]!) c.best[k - 1] = ms;
    };
    // the bests of a car from all it drove (when the number of sectors changed, what a sector is changed with it)
    const rebuild = (c: CarState) => {
      c.best = Array.from({ length: n }, (_, k) => (c.seed && typeof c.seed[k] === 'number' ? c.seed[k] : null));
      for (const l of c.laps) take(c, pairsOf(l.start, l.end, l.marks, n));
      if (c.start !== null) take(c, pairsOf(c.start, null, c.marks, n));
    };
    // the restored bests: the sectors they have count as seen, so the number of sectors is the one they were measured with
    (o.bests || []).forEach((b, i) => {
      if (!Array.isArray(b) || !b.some(x => typeof x === 'number' && x > 0)) return;
      const seed = b.slice(0, MAX).map(x => (typeof x === 'number' && x > 0 ? x : null));
      carOf(i).seed = seed;
      if (seed.length > seen) seen = seed.length;
    });
    n = count();
    cars.forEach(rebuild);
    /** car i crossed sensor s (1 the finish line, 2.. a Check Lane) at time at (ms). What became of it:
     * 'start' the car's first finish, 'split' a Check Lane, 'lap' a lap closed, 'late' a Check Lane of an earlier lap, 'ignored' */
    function cross(i: number, s: number, at: number, fresh = false): 'start' | 'split' | 'lap' | 'late' | 'ignored' {
      if (!(i >= 0) || !Number.isFinite(at) || !(s >= 1 && s <= MAX)) return 'ignored';
      s = Math.floor(s);
      const c = carOf(i);
      if (fresh) {
        c.start = null;
        c.marks = [];
      }
      if (s > seen) {
        seen = s;
        if (count() !== n) {
          n = count();
          cars.forEach(rebuild);
        }
      }
      if (s === 1) {
        if (c.start === null) {
          c.start = at;
          c.marks = [];
          return 'start';
        }
        if (at <= c.start) return 'ignored'; // (an older finish than the lap's own start: out of order)
        const lap: Lap = { start: c.start, end: at, marks: c.marks.filter(m => m.at < at) };
        c.laps.push(lap);
        if (n) take(c, pairsOf(lap.start, lap.end, lap.marks, n));
        c.marks = c.marks.filter(m => m.at > at); // (a Check Lane that came before this finish but is later: the next lap's)
        c.start = at;
        return 'lap';
      }
      if (c.start === null) return 'ignored'; // (no finish yet: the sector it ends has no start)
      if (at > c.start) {
        c.marks.push({ s, at });
        c.marks.sort(byTime);
        if (n) take(c, pairsOf(c.start, null, c.marks, n));
        return 'split';
      }
      // older than the lap that runs: the lap it belongs to (a few back at most)
      for (let k = c.laps.length - 1; k >= 0 && k >= c.laps.length - 3; k--) {
        const l = c.laps[k];
        if (at > l.start && at < l.end) {
          l.marks.push({ s, at });
          l.marks.sort(byTime);
          if (n) take(c, pairsOf(l.start, l.end, l.marks, n));
          return 'late';
        }
      }
      return 'ignored';
    }
    /** what car i shows: its splits now (cur), of the last lap (last), its bests and the theoretical best; null while it has none */
    function car(i: number): SF.CarSplits | null {
      const c = cars.get(i);
      if (!c || !n) return null;
      const l = c.laps.length ? c.laps[c.laps.length - 1] : null;
      const best = Array.from({ length: n }, (_, k) => (typeof c.best[k] === 'number' ? c.best[k] : null));
      // (1.1.2) the sector the car drives now: from the last sensor it crossed in the lap that runs (the sector cards' running time)
      const at = c.start === null ? null : c.marks.filter(m => m.at > c.start! && m.s <= n).pop() || { s: 1, at: c.start };
      return {
        run: at ? { k: at.s - 1, at: at.at } : null,
        n,
        cur: c.start === null ? Array.from({ length: n }, () => null) : splitsOf(c.start, null, c.marks, n),
        last: l ? splitsOf(l.start, l.end, l.marks, n) : null,
        best,
        theo: theoretical(best),
        laps: c.laps.length
      };
    }
    /** the session best of each sector: [{ ms, car }] (car: the index of the car), null where none */
    function best() {
      const ids = [...cars.keys()];
      const sb = sessionBest(ids.map(i => (car(i) || { best: [] }).best));
      return Array.from({ length: n }, (_, k) => (sb[k] ? { ms: sb[k]!.ms, car: ids[sb[k]!.car] } : null));
    }
    function reset() {
      cars.clear();
      seen = 0;
      n = count();
    }
    return { cross, car, best, count: () => n, cars: () => [...cars.keys()], reset };
  }

  // ---- (1.1.2, from SlotForge Timing 2.10.0) the sector widgets: a time's kind for the Timing Colours, and what a car shows ----
  type Kind = 'best' | 'pb' | 'slow' | 'none';
  type Cell = { ms: number | null; kind: Kind | 'run'; progress?: number | null };
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
  /** the kind of a sector time: 'best' the session's best of the sector, 'pb' the car's own best, 'slow' slower, 'none' no time (not driven
   * yet, or a missed Check Lane). own: the car's best of the sector; all: the session's */
  const kindOf = (ms: number | null | undefined, own: number | null | undefined, all: number | null | undefined): Kind =>
    !ok(ms) ? 'none' : ok(all) && ms <= all ? 'best' : ok(own) && ms > own ? 'slow' : 'pb';
  /** the session best of each sector over the race's cars: a virtual car and a disqualified car never set it */
  const bestOfCars = (cars: SF.Car[] | null | undefined) =>
    sessionBest((cars || []).filter(c => c && !c.virtual && !c.dq).map(c => c.splits?.best)).map(x => (x ? x.ms : null));
  /** does any car have sector times? (a card without them says what they need) */
  const any = (cars: SF.Car[] | null | undefined) => (cars || []).some(c => !!c?.splits && c.splits.n > 0);
  /** (docs/previews/race-review-controls.html 13 A) why a race on this device has no sector times, null where it can have them (Carrera) and without
   * timing hardware: short, what a small widget says in place of a time; note, the line of a card */
  function noneOn(device: string | null | undefined) {
    const f = ((root.DeviceFacts || require!('./devicefacts.js')) as typeof DeviceFactsLib).of(device);
    return f.laps && !f.sectors
      ? { short: 'No sectors', note: `${f.system || 'This timing hardware'} has no sectors: sector times need Carrera Check Lanes.` }
      : null;
  }
  /** What the sector widgets show for car c at time t (the race's time: its pause or its end when it is not running), null without sectors:
   *   now: the sectors of the lap being driven (the ones done, coloured; the one being driven as 'run', with its time so far and how far it
   *   is against the car's best of it); last: the last lap's; best: the car's bests; ideal: their sum (the theoretical best); bestLap */
  function view(c: SF.Car | null | undefined, cars: SF.Car[] | null | undefined, t: number) {
    const sp = c?.splits;
    if (!c || !sp || !(sp.n > 0)) return null;
    const all = c.virtual || c.dq ? [] : bestOfCars(cars),
      own = sp.best || [];
    const cell = (v: number | null | undefined, k: number): Cell => ({ ms: ok(v) ? v : null, kind: kindOf(v, own[k], all[k]) });
    const now = Array.from({ length: sp.n }, (_, k) => cell(sp.cur?.[k], k));
    const run = sp.run;
    if (run && run.k >= 0 && run.k < sp.n && now[run.k].ms === null && !c.done && c.blockAt == null && Number.isFinite(t)) {
      const so = Math.max(0, t - run.at),
        b = own[run.k];
      now[run.k] = { ms: so, kind: 'run', progress: ok(b) ? Math.min(1, so / b) : null };
    }
    return {
      n: sp.n,
      now,
      last: sp.last ? sp.last.map(cell) : null,
      best: Array.from({ length: sp.n }, (_, k) => cell(own[k], k)),
      ideal: ok(sp.theo) ? sp.theo : null,
      bestLap: ok(c.best) ? c.best : null
    };
  }

  const api = {
    createTracker,
    splitsOf,
    theoretical,
    sessionBest,
    colourOf,
    saved,
    MAX,
    CARRERA_MAX,
    kindOf,
    bestOfCars,
    any,
    noneOn,
    view
  };
  root.SectorTimes = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SectorTimes: typeof SectorTimesLib;
