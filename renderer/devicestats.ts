// SlotForge Grid (O2, O10, O11, O12, O15; docs/previews/device-statistics.html): what the controllers tell about the drivers.
// oXigen reports about three times a second per controller the mean trigger since its last record (b7, 0-127) and the lane-change buttons
// (b9.5/6). This module turns them into figures:
//   - live: the trigger of the last record (car.thr, %) and the mean trigger of the last lap (car.thrLap, %), scalars Live Race gets;
//   - per race (saved with the result, Standing.trigger): the mean trigger, the share of the records at full trigger, the lifts (a fall
//     from high to low trigger: a corner, a save) and, when the fuel followed the trigger (O10), the mean fuel factor it gave the laps;
//     the lane changes (Standing.lanes): up, down, the most in one lap;
//   - the trace of a lap (the trigger of each record), of the last lap and of the best one, for the car panel of Race Control;
//   - over many races (the statistics): per driver or per car the deslots the device saw and the ones guessed from slow laps where no
//     device counted (Carrera, hand counting, older results), and the trigger and lane figures of the oXigen races.
// Carrera reports no trigger and no lane changes: its races have none of these, and the screens leave the columns out.
// Pure, tested in Node (tests/devicestats.test.ts).
const DeviceStatsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const node = typeof module !== 'undefined';
  const CS = () => (root.CarStats || (node ? require!('./carstats.js') : null)) as typeof CarStatsLib | null;
  /** the trigger's range, and the thresholds: full trigger (95 %), high (the next fall is a lift) and low (a fall below it is one) */
  const MAX = 127,
    FULL = 120,
    HIGH = 100,
    LOW = 64;
  /** the most records a trace keeps (a lap of a minute at three a second is 180) */
  const TRACE_MAX = 240;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  const pctOf = (p: number) => Math.max(0, Math.min(100, (p / MAX) * 100));
  /** the trigger now as the live column shows it: % in steps of 5 (calm on a big screen, and fewer Live Race messages) */
  const liveOf = (power: number) => Math.round(pctOf(power) / 5) * 5;
  const emptyAcc = (): SF.TriggerAcc => ({ n: 0, sum: 0, full: 0, lifts: 0, laps: 0, armed: false });
  const clean = (list: unknown): number[] =>
    Array.isArray(list)
      ? list.filter(v => typeof v === 'number' && Number.isFinite(v)).map(v => Math.max(0, Math.min(MAX, Math.round(v))))
      : [];
  /** add records to a race's figures; the lifts carry over from one lap to the next (a corner can straddle the line) */
  function addSamples(acc: SF.TriggerAcc, powers: readonly number[]) {
    for (const p of powers) {
      acc.n++;
      acc.sum += p;
      if (p >= FULL) acc.full++;
      if (p >= HIGH) acc.armed = true;
      else if (p < LOW && acc.armed) {
        acc.lifts++;
        acc.armed = false;
      }
    }
    return acc;
  }
  /** the mean trigger of records, in % (one decimal); null for none */
  const meanOf = (powers: readonly number[]) => (powers.length ? round1(pctOf(powers.reduce((a, b) => a + b, 0) / powers.length)) : null);
  /**
   * The records of a lap car c drove (o.lap: its index, o.ms its time, o.clean it counts for the best lap; o.trace false: laps credited
   * without a record of their own, whose records cover more than one lap): its figures, its mean (car.thrLap) and its traces.
   */
  function lap(
    c: SF.Car | null | undefined,
    list: unknown,
    o: { lap?: number; ms?: number | null; clean?: boolean; trace?: boolean } = {}
  ) {
    if (!c) return;
    const p = clean(list);
    if (!p.length) return;
    const acc = (c.thrUse = c.thrUse || emptyAcc());
    addSamples(acc, p);
    acc.laps++;
    c.thrLap = meanOf(p) === null ? null : Math.round(meanOf(p)!);
    if (o.trace === false || p.length < 3) return;
    const t: SF.TriggerTrace = {
      lap: Number.isInteger(o.lap) ? (o.lap as number) : 0,
      ms: Number(o.ms) > 0 ? Math.round(Number(o.ms)) : 0,
      p: p.slice(0, TRACE_MAX)
    };
    const tr = (c.thrTrace = c.thrTrace || { last: null, best: null });
    tr.last = t;
    if (o.clean !== false && t.ms > 0 && (!tr.best || t.ms < tr.best.ms)) tr.best = t;
  }
  /** (O10) the fuel factor the trigger gave a lap (engine.ts) */
  function fuel(c: SF.Car | null | undefined, factor: number) {
    if (!c || !Number.isFinite(factor)) return;
    const f = (c.thrFuel = c.thrFuel || { sum: 0, n: 0 });
    f.sum += factor;
    f.n++;
  }
  /** how car c used the trigger in the race, to save with its result; null when no record came (Carrera, no device) */
  function use(c: { thrUse?: SF.TriggerAcc; thrFuel?: { sum: number; n: number } } | null | undefined): SF.TriggerUse | null {
    const a = c && c.thrUse;
    if (!a || !(a.n > 0)) return null;
    const f = c!.thrFuel;
    return {
      mean: round1(pctOf(a.sum / a.n)),
      full: round1((a.full / a.n) * 100),
      lifts: a.lifts,
      laps: a.laps,
      n: a.n,
      ...(f && f.n > 0 ? { fuel: Math.round((f.sum / f.n) * 100) } : {})
    };
  }
  /** the lane changes of car c, to save with its result: an oXigen car without a press has 0 (it could have); null on Carrera */
  function lanes(c: SF.Car | null | undefined): SF.LaneUse | null {
    if (!c) return null;
    const lc = c.laneChanges;
    if (lc) return { up: lc.up || 0, down: lc.down || 0, most: Math.max(0, ...(lc.perLap || []).map(n => Number(n) || 0)) };
    return c.dev && c.dev.kind === 'oxigen' ? { up: 0, down: 0, most: 0 } : null;
  }
  /** races added up (a heat race's heats, a driver's season): the mean and full trigger weighted by the records */
  function sumUse(list: (SF.TriggerUse | null | undefined)[]): SF.TriggerUse | null {
    let n = 0,
      mean = 0,
      full = 0,
      lifts = 0,
      laps = 0,
      fuelW = 0,
      fuelN = 0;
    for (const t of list) {
      if (!t || !(t.n > 0)) continue;
      n += t.n;
      mean += t.mean * t.n;
      full += t.full * t.n;
      lifts += t.lifts || 0;
      laps += t.laps || 0;
      if (Number.isFinite(t.fuel)) {
        fuelW += (t.fuel as number) * (t.laps || 1);
        fuelN += t.laps || 1;
      }
    }
    if (!n) return null;
    return { mean: round1(mean / n), full: round1(full / n), lifts, laps, n, ...(fuelN ? { fuel: Math.round(fuelW / fuelN) } : {}) };
  }
  function sumLanes(list: (SF.LaneUse | null | undefined)[]): SF.LaneUse | null {
    const l = list.filter(Boolean) as SF.LaneUse[];
    if (!l.length) return null;
    return {
      up: l.reduce((a, x) => a + (x.up || 0), 0),
      down: l.reduce((a, x) => a + (x.down || 0), 0),
      most: Math.max(0, ...l.map(x => x.most || 0))
    };
  }
  const laneTotal = (l: SF.LaneUse | null | undefined) => (l ? (l.up || 0) + (l.down || 0) : 0);
  const liftsPerLap = (t: SF.TriggerUse | null | undefined) => (t && t.laps > 0 ? round1(t.lifts / t.laps) : null);

  // ---- over many races (the statistics) ----
  type Row = SF.Standing;
  type Ses = Pick<SF.Session, 'id' | 'date' | 'trackId' | 'standings'> & Partial<SF.Session>;
  /** the figures of the rows `pick` chooses in the sessions; o.laps (the saved laps) and o.trackOf give the guessed deslots */
  function figures(
    sessions: (Ses | null | undefined)[] | null | undefined,
    pick: (r: Row) => boolean,
    lapPick: (l: SF.LapFields) => boolean,
    o: { laps?: SF.LapFields[] | null; trackOf?: (id: string | undefined) => Partial<SF.Track> | null | undefined } = {}
  ) {
    const C = CS();
    let races = 0,
      laps = 0,
      seen = 0,
      guessed = 0,
      oxRaces = 0,
      oxLaps = 0,
      oxDeslots = 0,
      laneLaps = 0,
      guessable = false;
    const uses: SF.TriggerUse[] = [],
      lanesList: SF.LaneUse[] = [],
      recent: { at: number; mean: number }[] = [];
    // the laps of each session, once (only when they are asked for: the guess)
    const bySession = new Map<string | undefined, SF.LapFields[]>();
    if (o.laps)
      for (const l of o.laps)
        if (l && !l.token && lapPick(l)) (bySession.get(l.sessionId) || bySession.set(l.sessionId, []).get(l.sessionId)!).push(l);
    for (const s of sessions || []) {
      if (!s || s.sessionType === 'tokens') continue;
      const rows = (s.standings || []).filter(r => r && !r.virtual && pick(r));
      if (!rows.length) continue;
      races++;
      const counted = C ? C.deviceDeslots(s) !== null : false;
      let n = 0;
      for (const r of rows) n += Number(r.laps) || 0;
      laps += n;
      if (counted) for (const r of rows) seen += Number(r.incidents && r.incidents.deslots) || 0;
      else if (o.laps && C) {
        guessable = true;
        for (const l of bySession.get(s.id) || [])
          if (Number(l.time) > 0 && C.guessDeslot(l, o.trackOf ? o.trackOf(l.trackId) : null)) guessed++;
      }
      const t = sumUse(rows.map(r => r.trigger)),
        ln = sumLanes(rows.map(r => r.lanes));
      if (t || ln || counted) {
        oxRaces++;
        oxLaps += n;
        if (counted) for (const r of rows) oxDeslots += Number(r.incidents && r.incidents.deslots) || 0;
      }
      if (t) {
        uses.push(t);
        const at = Date.parse(String(s.date || ''));
        recent.push({ at: Number.isFinite(at) ? at : 0, mean: t.mean });
      }
      if (ln) {
        lanesList.push(ln);
        laneLaps += n;
      }
    }
    recent.sort((a, b) => a.at - b.at);
    const trigger = sumUse(uses),
      ln = sumLanes(lanesList);
    return {
      races,
      laps,
      /** every deslot: the ones the device saw and, where none counted, the slow laps (only with the laps) */
      deslots: { seen, guessed, total: seen + guessed, guessable },
      /** the races where the controllers reported (oXigen) */
      ox: { races: oxRaces, laps: oxLaps, deslots: oxDeslots },
      trigger,
      lanes: ln ? { ...ln, n: laneTotal(ln), laps: laneLaps } : null,
      /** the mean trigger of the last 10 races with trigger figures, oldest first */
      recent: recent.slice(-10).map(x => x.mean)
    };
  }
  /** a driver's figures (a team's row counts for nobody: who drove which lap is not in it) */
  const driver = (sessions: Parameters<typeof figures>[0], id: string, o: Parameters<typeof figures>[3] = {}) =>
    figures(
      sessions,
      r => r.driverId === id && !r.asTeam,
      l => l.driverId === id,
      o
    );
  /** a car's figures */
  const car = (sessions: Parameters<typeof figures>[0], id: string, o: Parameters<typeof figures>[3] = {}) =>
    figures(
      sessions,
      r => r.carId === id,
      l => l.carId === id,
      o
    );
  /** per 100 laps (one decimal), for figures of long and short races side by side; null without laps */
  const per100 = (v: number, laps: number) => (laps > 0 ? round1((v / laps) * 100) : null);
  /** does any of these rows (one race, or a season) have figures from the controllers? (Carrera has none: the columns are left out) */
  const hasTrigger = (rows: (Row | null | undefined)[] | null | undefined) => (rows || []).some(r => r && r.trigger && r.trigger.n > 0);
  const hasLanes = (rows: (Row | null | undefined)[] | null | undefined) => (rows || []).some(r => r && r.lanes);

  // ---- drawing ----
  const esc = (s: unknown) =>
    String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  /** the colour of a trigger bar: full green, half light green, below amber */
  const barColor = (pct: number) => (pct > 90 ? '#3ecf8e' : pct > 50 ? '#9fd8b8' : '#f0b04a');
  /** the live bar (preview §3 A): a bar and the %; 0 in red (the car stands: a deslot, a stop) */
  function barHtml(pct: number | null | undefined) {
    if (pct === null || pct === undefined || !Number.isFinite(pct)) return '<span class="dv-dash">–</span>';
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    return p === 0
      ? '<span class="thr" title="Trigger 0 %"><span class="tb"></span><span class="z">0</span></span>'
      : `<span class="thr" title="Trigger ${p} %"><span class="tb"><span style="width:${p}%;--tc:${barColor(p)}"></span></span>${p}</span>`;
  }
  /** a small line of values (the mean trigger of the last races), oldest on the left */
  function sparkHtml(values: number[], w = 110, h = 22) {
    if (!values || values.length < 2) return '<span class="muted">–</span>';
    const lo = Math.min(...values) - 2,
      hi = Math.max(...values) + 2,
      y = (v: number) => (h - 3 - ((v - lo) / Math.max(1, hi - lo)) * (h - 6)).toFixed(1),
      x = (i: number) => (1 + (i * (w - 2)) / (values.length - 1)).toFixed(1);
    return `<svg class="ds-spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Mean trigger of the last ${values.length} races: ${values.map(v => Math.round(v)).join(', ')} %"><path d="M${values.map((v, i) => `${x(i)},${y(v)}`).join(' L')}"/></svg>`;
  }
  /** the trace of one lap against the best lap (preview §3, the car panel): 0-127 per record */
  function traceSvg(
    last: SF.TriggerTrace | null | undefined,
    best: SF.TriggerTrace | null | undefined,
    o: { w?: number; h?: number } = {}
  ) {
    const W = o.w || 600,
      H = o.h || 120;
    if (!last || !last.p.length) return '';
    const y = (v: number) => (H - 14 - (v / MAX) * (H - 24)).toFixed(1),
      path = (p: number[]) => {
        const n = Math.max(1, p.length - 1);
        return 'M' + p.map((v, i) => `${(30 + (i * (W - 40)) / n).toFixed(1)},${y(v)}`).join(' L');
      };
    const same = best && best.lap === last.lap && best.ms === last.ms;
    return `<svg class="ds-trace" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Trigger of lap ${last.lap + 1}${best && !same ? ` against the best lap, lap ${best.lap + 1}` : ''}"><line class="ax" x1="30" y1="${y(0)}" x2="${W - 10}" y2="${y(0)}"/><line class="ax" x1="30" y1="${y(MAX)}" x2="${W - 10}" y2="${y(MAX)}"/><text x="2" y="${Number(y(MAX)) + 3}">127</text><text x="12" y="${Number(y(0)) + 3}">0</text>${best && !same ? `<path class="ln2" d="${path(best.p)}"/>` : ''}<path class="ln" d="${path(last.p)}"/></svg>`;
  }
  /** the car panel's block (preview §3): one lap of trigger against the best lap; '' before a lap with records */
  function traceHtml(c: SF.Car | null | undefined) {
    const tr = c && c.thrTrace;
    if (!tr || !tr.last) return '';
    const l = tr.last,
      b = tr.best,
      sec = (ms: number) => (ms > 0 ? (ms / 1000).toFixed(2) + ' s' : '');
    return `<div class="ds-tracebox"><h4>Trigger, lap ${l.lap + 1} <small>${esc([sec(l.ms), `${l.p.length} records`, `mean ${meanOf(l.p)} %`].filter(Boolean).join(' · '))}</small></h4>${traceSvg(l, b)}<div class="ds-legend"><span><i></i>this lap</span>${b && b !== l ? `<span><i class="d"></i>best lap (${l.lap === b.lap ? 'this one' : 'lap ' + (b.lap + 1)}${b.ms ? ', ' + esc(sec(b.ms)) : ''})</span>` : ''}<span>0–127 = the trigger of each record</span></div></div>`;
  }

  const api = {
    MAX,
    FULL,
    HIGH,
    LOW,
    liveOf,
    pctOf,
    emptyAcc,
    addSamples,
    meanOf,
    lap,
    fuel,
    use,
    lanes,
    sumUse,
    sumLanes,
    laneTotal,
    liftsPerLap,
    figures,
    driver,
    car,
    per100,
    hasTrigger,
    hasLanes,
    barHtml,
    sparkHtml,
    traceSvg,
    traceHtml
  };
  root.DeviceStats = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DeviceStats: typeof DeviceStatsLib;
