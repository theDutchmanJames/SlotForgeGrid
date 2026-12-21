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
    if (lc) {
      let most = 0;
      for (const n of lc.perLap || []) if (Number(n) > most) most = Number(n); // (the list has holes: laps without a press)
      return { up: lc.up || 0, down: lc.down || 0, most };
    }
    return c.dev &&
      (typeof module !== 'undefined' ? (require!('./devicefacts.js') as typeof DeviceFactsLib) : root.DeviceFacts).of(c.dev.kind)
        .laneChanges
      ? { up: 0, down: 0, most: 0 }
      : null;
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
      const counted = C ? C.counted(s) : false;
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

  // ---- the statistics (preview §1 A and §2) ----
  type Fig = ReturnType<typeof figures>;
  const num1 = (v: number | null) => (v === null ? '–' : v.toLocaleString('en-GB', { maximumFractionDigits: 1, minimumFractionDigits: 1 }));
  const int = (v: number) => v.toLocaleString('en-GB');
  /** "device 14 · estimated 3" under the one number of the deslots ('' when there is nothing to say) */
  function sourceHtml(seen: number, guessed: number) {
    return [
      seen ? `<span class="src dev">device</span> ${int(seen)}` : '',
      guessed ? `<span class="src est">estimated</span> ${int(guessed)}` : ''
    ]
      .filter(Boolean)
      .join(' · ');
  }
  /**
   * The "From the controllers" block of a driver's or a car's page: the deslots (one number, the source under it) and, from the oXigen
   * races, the trigger and the lane changes. '' when there is nothing to show (no deslot, and no race with a device).
   */
  function sectionHtml(f: Fig, o: { who?: string } = {}) {
    const tile = (k: string, v: string, sub: string, cls = '') =>
      `<div class="ds-tile${cls ? ' ' + cls : ''}"><small>${esc(k)}</small><b>${v}</b><em>${sub}</em></div>`;
    const d = f.deslots,
      tiles: string[] = [];
    if (d.total || d.seen || f.ox.races)
      tiles.push(tile('Deslots', int(d.total), sourceHtml(d.seen, d.guessed) || (f.ox.races ? 'none seen by the device' : '—'), 'wide'));
    if (f.ox.races && f.ox.laps)
      tiles.push(tile('Per 100 laps', num1(per100(f.ox.deslots, f.ox.laps)), `deslots seen in ${int(f.ox.laps)} laps`));
    const t = f.trigger;
    if (t) {
      tiles.push(tile('Mean trigger', `${Math.round(t.mean)} %`, `over ${int(t.laps)} laps`));
      tiles.push(tile('Full throttle', `${Math.round(t.full)} %`, 'of the time'));
      tiles.push(tile('Lifts / lap', num1(liftsPerLap(t)), 'falls from flat out'));
      if (Number.isFinite(t.fuel)) tiles.push(tile('Fuel from the trigger', `${t.fuel} %`, 'of the normal use per lap'));
    }
    const l = f.lanes;
    if (l)
      tiles.push(
        tile('Lane changes', num1(l.laps ? round1(l.n / l.laps) : null) + ' <i>a lap</i>', `≥ ${int(l.n)} in ${int(l.laps)} laps`)
      );
    if (!tiles.length) return '';
    const spark =
      t && f.recent.length > 1
        ? `<div class="ds-sparkrow"><small>Mean trigger, last ${f.recent.length} races</small>${sparkHtml(f.recent, 220, 34)}<span class="mono">${Math.round(f.recent[f.recent.length - 1])} %</span></div>`
        : '';
    const sub = f.ox.races
      ? `oXigen races: ${int(f.ox.races)} · ${int(f.ox.laps)} laps${o.who ? ' · ' + esc(o.who) : ''}`
      : 'deslots from slow laps: no race with an oXigen dongle yet';
    return `<section class="ds-sec"><div class="ds-hd"><b>From the controllers</b><span>${sub}</span></div><div class="ds-tiles">${tiles.join('')}</div>${spark}${l ? '<p class="ds-note">Lane changes count each press of an arrow button: a floor, a very short press can fall between two records.</p>' : ''}</section>`;
  }
  /**
   * The drivers' table of Statistics › Drivers (preview §2): per driver the laps, deslots, mean trigger, full throttle, lifts per lap, lane
   * changes and the mean trigger of the last 10 races, from the oXigen races only. per: 'p100' (deslots and lane changes per 100 laps) or
   * 'tot'. rows: { who (safe html: the helmet and name), f (figures) }, only drivers with an oXigen race. '' for none.
   */
  function driverTableHtml(rows: { who: string; f: Fig }[], per: string) {
    const list = rows.filter(r => r.f.ox.races > 0).sort((a, b) => b.f.ox.laps - a.f.ox.laps);
    if (!list.length) return '';
    const p100 = per !== 'tot',
      laps = list.reduce((a, r) => a + r.f.ox.laps, 0);
    const v = (n: number, l: number) => (p100 ? num1(per100(n, l)) : int(n));
    const lanesOn = list.some(r => r.f.lanes),
      trigOn = list.some(r => r.f.trigger);
    const head = `<tr><th>Driver</th><th class="n">Laps</th><th class="n">Deslots</th>${trigOn ? '<th class="n">Mean trigger</th><th class="n">Full throttle</th><th class="n">Lifts / lap</th>' : ''}${lanesOn ? '<th class="n">Lane changes</th>' : ''}${trigOn ? '<th>Trigger, last 10 races</th>' : ''}</tr>`;
    const body = list
      .map(({ who, f }) => {
        const t = f.trigger,
          l = f.lanes;
        return `<tr><td>${who}</td><td class="n">${int(f.ox.laps)}</td><td class="n">${v(f.ox.deslots, f.ox.laps)}</td>${
          trigOn
            ? `<td class="n">${t ? Math.round(t.mean) + ' %' : '–'}</td><td class="n">${t ? Math.round(t.full) + ' %' : '–'}</td><td class="n">${t ? num1(liftsPerLap(t)) : '–'}</td>`
            : ''
        }${lanesOn ? `<td class="n">${l ? `${v(l.n, l.laps)}<span class="src est" title="A floor: a very short press can fall between two records">≥</span>` : '–'}</td>` : ''}${trigOn ? `<td>${sparkHtml(f.recent)}</td>` : ''}</tr>`;
      })
      .join('');
    return `<section class="ds-drv"><div class="ds-hd"><b>From the controllers</b><span>oXigen races only · ${int(laps)} laps${p100 ? ' · per 100 laps' : ''}</span><span class="ds-seg" role="group" aria-label="Show"><button type="button" class="btn sm" data-st-per="p100" aria-pressed="${p100}">Per 100 laps</button><button type="button" class="btn sm" data-st-per="tot" aria-pressed="${!p100}">Totals</button></span></div><div class="ds-wrap"><table class="ds-table"><thead>${head}</thead><tbody>${body}</tbody></table></div></section>`;
  }
  /**
   * (the race report, preview §2 and §4) "From the controllers": per car the deslots, the trigger, the lane changes and how the trigger
   * drove the fuel. Only the columns that some car has; '' when no car has trigger or lane figures (a Carrera race).
   */
  function reportHtml(rows: (Row | null | undefined)[], o: { title?: string; device?: string } = {}) {
    const list = (rows || []).filter((r): r is Row => !!r && !r.virtual && !!(r.trigger || r.lanes));
    if (!list.length) return '';
    const trig = list.some(r => r.trigger),
      lanesOn = list.some(r => r.lanes),
      fuelOn = list.some(r => r.trigger && Number.isFinite(r.trigger.fuel));
    const cols: [string, (r: Row) => string][] = [
      ['Pos', r => esc(r.pos ?? '')],
      ['Driver', r => esc(r.driverName || '')],
      ['Laps', r => esc(r.laps ?? '')],
      ['Deslots', r => String(Number(r.incidents && r.incidents.deslots) || 0)]
    ];
    if (trig)
      cols.push(
        ['Mean trigger', r => (r.trigger ? Math.round(r.trigger.mean) + ' %' : '–')],
        ['Full throttle', r => (r.trigger ? Math.round(r.trigger.full) + ' %' : '–')],
        ['Lifts / lap', r => (r.trigger ? num1(liftsPerLap(r.trigger)) : '–')]
      );
    if (lanesOn)
      cols.push(
        ['Lane changes', r => (r.lanes ? int(laneTotal(r.lanes)) : '–')],
        ['A lap', r => (r.lanes && Number(r.laps) > 0 ? num1(round1(laneTotal(r.lanes) / Number(r.laps))) : '–')],
        ['Most in a lap', r => (r.lanes ? int(r.lanes.most || 0) : '–')]
      );
    if (fuelOn) cols.push(['Fuel from the trigger', r => (r.trigger && Number.isFinite(r.trigger.fuel) ? r.trigger.fuel + ' %' : '–')]);
    return `<section class="page2 rp-device"><span class="rp-k">${esc(o.device || 'oXigen')}</span><h1>From the controllers</h1><p class="meta">${esc(o.title || 'Race')}: how each driver used the trigger (the mean of the records, the share at full trigger, the lifts) and the lane-change presses (a floor: a very short press can fall between two records).${fuelOn ? ' Fuel from the trigger: the fuel each lap used against the normal use, as the trigger drove it.' : ''}</p><table class="rp-tbl"><thead><tr>${cols.map(([h], k) => `<th${k > 1 ? ' class="r"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${list
      .map(r => `<tr>${cols.map(([, f], k) => `<td${k > 1 ? ' class="r"' : ''}>${f(r)}</td>`).join('')}</tr>`)
      .join('')}</tbody></table></section>`;
  }
  /** a result row's trigger in words: "71 % · flat out 58 % · 3.1 lifts a lap" ('' for none) */
  const triggerWords = (t: SF.TriggerUse | null | undefined) =>
    t && t.n > 0
      ? `${Math.round(t.mean)} % · flat out ${Math.round(t.full)} %${liftsPerLap(t) !== null ? ` · ${num1(liftsPerLap(t))} lifts a lap` : ''}`
      : '';
  /** a result row's lane changes in words: "9 · 0.2 a lap" */
  const laneWords = (l: SF.LaneUse | null | undefined, laps?: unknown) =>
    l ? `${int(laneTotal(l))}${Number(laps) > 0 ? ` · ${num1(round1(laneTotal(l) / Number(laps)))} a lap` : ''}` : '';

  // ---- the widgets (Driver data folder of the Layout Editor): what every screen gets with the cars (car.thr, car.thrLap) ----
  const roundelOf = (c: SF.Car) => {
    const cs = root.Cars || (node ? require!('./cars.js') : null);
    return cs ? cs.roundel(c.lane, null) : `<span class="thw-num">${esc(c.lane + 1)}</span>`;
  };
  const reported = (c: SF.Car | null | undefined) => !!c && typeof c.thr === 'number' && Number.isFinite(c.thr);
  /** Throttle (every car): the trigger now as a bar, its %, and the mean of the last lap; opt.rows cars, in the order of the race */
  function widgetTowerHtml(
    eng: { cars?: SF.Car[]; standings?: () => { car: SF.Car }[] } | null | undefined,
    opt: Record<string, unknown> = {}
  ) {
    let cars = ((eng && eng.cars) || []).filter(Boolean);
    try {
      if (eng && typeof eng.standings === 'function')
        cars = eng
          .standings()
          .map(x => x.car)
          .filter(c => cars.includes(c));
    } catch {
      /* the order of the cars */
    }
    const n = Math.max(1, Math.min(39, Math.round(Number(opt.rows)) || 8)),
      list = cars.filter(c => !c.virtual).slice(0, n);
    if (!list.some(reported)) {
      // (devicefacts.ts: does the device of these cars report the trigger)
      const c = cars.find(x => x.dev),
        f = c
          ? (typeof module !== 'undefined' ? (require!('./devicefacts.js') as typeof DeviceFactsLib) : root.DeviceFacts).of(c.dev!.kind)
          : null;
      return `<div class="thw-empty">${f && !f.trigger ? esc(f.unit.charAt(0).toUpperCase() + f.unit.slice(1)) + ' reports no trigger' : 'The trigger shows when the controllers report it'}</div>`;
    }
    return `<div class="thw-t">${list
      .map(c => {
        const v = reported(c) ? Math.round(c.thr as number) : null;
        return `<div class="thw-r${v === 0 ? ' zero' : ''}">${roundelOf(c)}<span class="thw-n">${esc(c.driverName || 'Car ' + (c.lane + 1))}</span><span class="thw-bar"><span style="width:${v ?? 0}%;--tc:${barColor(v ?? 0)}"></span></span><b class="thw-p">${v === null ? '–' : v}</b><span class="thw-l">${Number.isFinite(c.thrLap) ? `lap ${c.thrLap} %` : ''}</span></div>`;
      })
      .join('')}</div>`;
  }
  /** Throttle (one car): the trigger now, big, its bar, the mean of the last lap and, on the race screen, the trace of the last lap */
  function widgetCarHtml(_eng: unknown, c: SF.Car | null | undefined) {
    if (!c) return '<div class="thw-empty">–</div>';
    const v = reported(c) ? Math.round(c.thr as number) : null,
      tr = c.thrTrace;
    return `<div class="thw-c${v === 0 ? ' zero' : ''}"><b class="thw-big">${v === null ? '–' : v + '%'}</b><span class="thw-bar"><span style="width:${v ?? 0}%;--tc:${barColor(v ?? 0)}"></span></span><small>${Number.isFinite(c.thrLap) ? `last lap ${c.thrLap} %` : v === null ? 'no trigger reported' : 'trigger now'}</small>${tr && tr.last ? traceSvg(tr.last, tr.best, { w: 300, h: 70 }) : ''}</div>`;
  }

  const api = {
    widgetTowerHtml,
    widgetCarHtml,
    sourceHtml,
    sectionHtml,
    driverTableHtml,
    reportHtml,
    triggerWords,
    laneWords,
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
