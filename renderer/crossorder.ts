// SlotForge Grid: who crossed the line first, where the timing device reports a crossing later than it happened. A report comes up to `late` ms after
// its crossing (devicefacts.ts lateMs: the powerbase reports one car every 300 ms, six in turn), and two crossings less than `close` ms apart cannot
// be put in order at all (precisionMs: an oXigen crossing is stamped as its record arrives). So a place gained at the line (the yellow overtakes,
// penaltyrules.ts DP11; the Safety Car's own, safetycar.ts FS1) is never judged from the order the reports came in:
//   note()    every crossing of a car is kept (the last KEEP: how many laps it had then, and when)
//   gained()  car i crossed the line for its lap n: each car that was clearly ahead of it a lap ago and has not crossed for lap n clearly before or
//             beside it is a place that may be gained. The question waits on that car (car.xw) until it can be answered
//   crossed() / passed() / due()  the answer: that car's own crossing of lap n came (its time decides, not its report), it closed a sector after
//             the pass (Carrera), or its report could have come by now and did not: the place was gained
// Each kind of question has its own judge (R.placeJudge[kind]), registered by the rules that ask. Without a device late and close are 0, and a place
// is answered at once, as before. Times are the race's clock; a pause moves them (shift). Plain data on the car, so a crash recovery keeps it.
const CrossOrderLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  // any: the race engine (engine.ts createRace), read as it is
  type Eng = any;
  type Wait = SF.PlaceWait;
  const KEEP = 4,
    /** a report on the edge of its time is still waited for (ms) */
    SLACK = 100;
  const DF = (): typeof DeviceFactsLib => root.DeviceFacts || require!('./devicefacts.js');
  /** how late a crossing can be reported and how close two crossings can be told apart, for a race on this device (deviceLaps: it counts the laps) */
  function clockOf(cfg: { device?: string; deviceLaps?: boolean } | null | undefined): SF.CrossClock {
    if (!cfg || !cfg.deviceLaps) return { late: 0, close: 0 };
    const f = DF().of(cfg.device);
    return { late: f.lateMs, close: f.precisionMs };
  }
  const clock = (R: Eng): SF.CrossClock => (R && R.crossClock) || { late: 0, close: 0 };
  const list = (c: SF.Car | null | undefined): [number, number][] => (c && Array.isArray(c.xt) ? c.xt : []);
  /** car c crossed the line at t and has now driven `laps` laps */
  function note(c: SF.Car, laps: number, t: number) {
    c.xt = [...list(c).filter(x => x[0] < laps), [laps, t] as [number, number]].slice(-KEEP);
  }
  /** when car c crossed the line for its lap `laps`, null: not known (not yet, or long ago) */
  const at = (c: SF.Car | null | undefined, laps: number): number | null => {
    const x = list(c).find(k => k[0] === laps);
    return x ? x[1] : null;
  };
  /** a pause of d ms is not part of the race's clock */
  function shift(c: SF.Car, d: number) {
    for (const x of list(c)) x[1] += d;
    for (const w of c.xw || []) {
      w.t += d;
      w.from += d;
    }
  }
  /** lap k (0-based) left the race: the crossings after it are one lap fewer */
  function removeLap(c: SF.Car, k: number) {
    if (!c.xt) return;
    const seen = new Set<number>();
    c.xt = list(c)
      .map(([n, t]): [number, number] => [n > k ? n - 1 : n, t])
      .reverse()
      .filter(([n]) => !seen.has(n) && !!seen.add(n))
      .reverse();
  }
  const judge = (R: Eng, j: number, w: Wait, gained: boolean) => {
    const f = R.placeJudge && R.placeJudge[w.k];
    if (f) f(w.by, j, w, gained);
  };
  /** the question w about car j: answered by its own crossing of that lap when it is known ('' : not known yet) */
  const byTime = (R: Eng, j: number, w: Wait): boolean | null => {
    const x = at(R.cars[j], w.n);
    return x === null ? null : x > w.t + clock(R).close;
  };
  /** ask whether car i is ahead of car j at its lap n, crossed at t: answered now when it is known, else when it is */
  function ask(R: Eng, j: number, w: Wait) {
    const k = clock(R),
      known = byTime(R, j, w);
    if (known !== null) return judge(R, j, w, known);
    if (!w.wait && k.late <= 0 && k.close <= 0) return judge(R, j, w, true);
    const c = R.cars[j];
    (c.xw || (c.xw = [])).push(w);
  }
  /**
   * Car i crossed the line for its lap n at t (its lap began at `from`): the cars it may have passed in that lap are asked about, each a question of
   * kind k. A car that was within `close` of it a lap ago was beside it, not ahead: no question. wait: the answer needs that car's next sector or
   * crossing, however long it takes (a deslot known only from a slow sector). more: what the judge wants to know again
   */
  function gained(R: Eng, k: string, i: number, n: number, t: number, from: number, o: { wait?: boolean; more?: Partial<Wait> } = {}) {
    const close = clock(R).close;
    R.cars.forEach((c: SF.Car, j: number) => {
      if (j === i || !c || c.retired || c.dq) return;
      const before = at(c, n - 1);
      if (before === null || !(before < from - close)) return;
      if (c.done && at(c, n) === null) return;
      ask(R, j, { k, by: i, n, t, from, ...(o.wait ? { wait: true } : {}), ...o.more });
    });
  }
  /** the questions about car j that `ready` lets through are answered: take the answer of each */
  function settle(R: Eng, j: number, answer: (w: Wait) => boolean | null) {
    const c = R.cars[j];
    if (!c || !c.xw || !c.xw.length) return;
    const keep: Wait[] = [],
      now: [Wait, boolean][] = [];
    for (const w of c.xw as Wait[]) {
      const a = answer(w);
      if (a === null) keep.push(w);
      else now.push([w, a]);
    }
    if (keep.length) c.xw = keep;
    else delete c.xw;
    for (const [w, a] of now) judge(R, j, w, a);
  }
  /** car j crossed the line (noted): what waited for that crossing */
  const crossed = (R: Eng, j: number) => settle(R, j, w => byTime(R, j, w));
  /** car j closed a sector at t: it was still in the lap it was passed in, so a pass before t stands */
  const sector = (R: Eng, j: number, t: number) => settle(R, j, w => byTime(R, j, w) ?? (w.wait && t >= w.t ? true : null));
  /** it is t: a crossing before a question's own would have been reported by now */
  const due = (R: Eng, t: number) => {
    const k = clock(R),
      ms = Math.max(k.late, k.close) + (k.late || k.close ? SLACK : 0);
    R.cars.forEach((c: SF.Car, j: number) => {
      if (c && c.xw) settle(R, j, w => (!w.wait && t - w.t >= ms ? true : null));
    });
  };
  const api = { KEEP, SLACK, clockOf, note, at, shift, removeLap, ask, gained, crossed, sector, due };
  root.CrossOrder = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CrossOrder: typeof CrossOrderLib;
