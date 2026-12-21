// SlotForge Grid: what the timing device reports about each car, as columns of the classic Leaderboard of Live Race (design preview
// "Live Race: device fields per car", option A). One small mark per field, the same on every screen; a field the device does not report is a
// dash, never a guess:
//   Ctrl / Addr  the controller ID (oXigen) or the car's address (Carrera), outlined when it differs from the car number (paired by hand)
//   Link         oXigen: a green dot while records come in, Off after 15 s without one (car.dev.link). oXigen has no signal strength: no bars
//   Batt         oXigen: LOW when the controller says so (car.dev.low). A yes/no flag: no battery level exists
//   Pit          in the pit lane (car.blockAt, from the dongle's pit bit or the Control Unit's pit mask)
//   Limit        oXigen with car control on: the speed the car is held at and why (CarControl.limitOf). Carrera: a car held still by host
//                throttle (C1, car.dev.held: "stop"), driven through the pit lane (the pit limiter) or slowed by a speed word (C21)
//   Info         oXigen (R11): ChronO2's INFO words (On track, Off the track 3 s, In the pit lane, Controller reset, Controller off), with the
//                race rules of the car: PUSH 4 s (push-to-pass), SLOW 80 % (a slow-down penalty)
//   Throttle     oXigen (O11, design preview device-statistics §3 A): the controller's trigger now as a live bar and its %, about three
//                times a second (car.thr); 0 in red (the car stands). Carrera reports no trigger: no such column
//   Fuel         Carrera: the Control Unit's fuel 0–14 (car.dev.fuel, full = 14 [FW §4.5]) when the race uses it, with EMPTY · no laps at 0
//                (C15: the CU drops an empty car's crossings), else SlotForge's fuel as a share of the tank
// The ghost car and the Carrera pace car are slim rows under the field, never classified (ghostview.ts reads them from the race log).
// Above 20 cars (two tables side by side) and on a phone the columns fold: the ID and one Device cell that shows only what is wrong.
// Pure, tested in Node (tests/devicefields.test.ts).
const DeviceFieldsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const node = typeof module !== 'undefined';
  const CC = () => (root.CarControl || (node ? require!('./carcontrol.js') : null)) as typeof CarControlLib | null;
  const GV = () => (root.GhostView || (node ? require!('./ghostview.js') : null)) as typeof GhostViewLib | null;
  const OXR = () => (root.OxigenRules || (node ? require!('./oxigenrules.js') : null)) as typeof OxigenRulesLib | null;
  const DS = () => (root.DeviceStats || (node ? require!('./devicestats.js') : null)) as typeof DeviceStatsLib | null;
  const DF = (): typeof DeviceFactsLib => root.DeviceFacts || require!('./devicefacts.js');
  const esc = (s: unknown) =>
    String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  /** the switches (classic options of the leaderboard): the key, its words, and the device it is for ('' both) */
  const SWITCHES: [string, string, string][] = [
    ['devId', 'Controller ID / address', ''],
    ['devThrottle', 'Throttle: the trigger now, a live bar (oXigen, Scalextric Pro)', 'oxigen arcpro'],
    ['devPit', 'Pit lane', ''],
    ['devLimit', 'Speed limit (oXigen, Scalextric Pro); held, pit limiter, slowed (Carrera)', ''],
    ['devLink', 'Controller link and battery (oXigen)', 'oxigen'],
    ['devInfo', 'Device state and race rules: on track, push, slow-down (oXigen)', 'oxigen'],
    ['devFuel', 'Fuel from the Control Unit (Carrera)', 'carrera'],
    ['devSpecial', 'Ghost car and pace car rows (Carrera)', 'carrera']
  ];
  /** the columns of each device, in their order, and the switch of each */
  const COLS: Record<string, string[]> = {
    oxigen: ['id', 'thr', 'link', 'batt', 'pit', 'lim', 'info'],
    carrera: ['id', 'fuel', 'pit', 'lim'],
    arcpro: ['id', 'thr', 'pit', 'lim'] // (Scalextric Pro: the car ID, the trigger, the pit lane, the power the car gets)
  };
  /** the number of a car on each device: the heading of its column, and the word */
  const ID_WORDS: Record<string, [string, string]> = {
    oxigen: ['Ctrl', 'Controller'],
    carrera: ['Addr', 'Address'],
    arcpro: ['ID', 'Car ID']
  };
  const SWITCH: Record<string, string> = {
    id: 'devId',
    thr: 'devThrottle',
    link: 'devLink',
    batt: 'devLink',
    pit: 'devPit',
    lim: 'devLimit',
    info: 'devInfo',
    fuel: 'devFuel'
  };
  const FOLD_FROM = 21; // (from this many cars the classic board is two tables side by side: the device columns fold)
  const LIMIT_WORDS: Record<string, string> = {
    retired: 'retired',
    fuel: 'empty tank',
    damage: 'damage',
    failure: 'failure',
    bop: 'BoP',
    weather: 'weather',
    tyres: 'tyres',
    headroom: 'field cap',
    rule: 'race rules',
    manual: 'Race Director',
    driver: 'level',
    fuelweight: 'fuel weight',
    pithold: 'Service Stop',
    token: 'time is up',
    penalty: 'slow-down',
    push: 'push-to-pass'
  };

  /** the device of the race, from what its binding put on the cars ('' none: no device, or not connected yet) */
  function kindOf(cars: (SF.Car | null | undefined)[] | null | undefined): '' | SF.CarDevice['kind'] {
    for (const c of cars || []) if (c && c.dev && COLS[c.dev.kind]) return c.dev.kind;
    return '';
  }
  /** how the columns are laid out: 'cols' every column, 'fold' (two tables) the ID and one Device cell, 'phone' only the Device cell */
  const foldOf = (cars: number, narrow: boolean) => (narrow ? 'phone' : cars >= FOLD_FROM ? 'fold' : 'cols');
  /** is the switch on (opt: the leaderboard's options; every switch is off unless it was switched on) */
  const on = (opt: Record<string, unknown> | null | undefined, key: string) => !!opt && opt[key] === true;
  /** the device columns to draw: [] when none is switched on. A Carrera ghost/pace row switch alone draws no column */
  function columns(opt: Record<string, unknown> | null | undefined, kind: string, mode: string): string[] {
    const list = (COLS[kind] || []).filter(c => on(opt, SWITCH[c]));
    if (!list.length) return [];
    if (mode === 'phone') return ['dev'];
    if (mode === 'fold') return list.includes('id') ? ['id', 'dev'] : ['dev'];
    return list;
  }
  /** the heading of a column */
  const headOf = (col: string, kind: string) =>
    (
      ({
        id: (ID_WORDS[kind] || ID_WORDS.oxigen)[0],
        thr: 'Throttle',
        link: 'Link',
        batt: 'Batt',
        pit: 'Pit',
        lim: 'Limit',
        fuel: 'Fuel',
        info: 'Info',
        dev: 'Device'
      }) as Record<string, string>
    )[col] || '';

  /** what is known of one car: ctx { setup (the race setup: car control), kind, fuel: { pct } (SlotForge fuel, 0-1) } */
  function stateOf(c: SF.Car, ctx: { setup?: Record<string, unknown> | null; kind: string; fuelPct?: number | null }) {
    const d = c.dev || null,
      id = Number.isInteger(c.address) ? (c.address as number) : c.lane + 1;
    const cc = CC(),
      live = DF().of(ctx.kind).topSpeed === 'live',
      o = cc && live ? cc.options(ctx.setup) : null,
      // (oXigen speed effects, ARC Pro's power) what the binding sent the car (car.ccLimit), else worked out from the setup
      l = live && c.ccLimit ? c.ccLimit : o && o.on && cc ? cc.limitOf(c, o) : null,
      // (Carrera) what the binding holds or drives (C1, the pit limiter, C21)
      cuLim = d
        ? d.held
          ? { pct: 0, why: [d.held] }
          : d.limiter
            ? { pct: 33, why: ['pit limiter'] }
            : d.slow
              ? { pct: d.slow * 10, why: [`slowed to level ${d.slow}`] }
              : null
        : null;
    return {
      id,
      swap: id !== c.lane + 1,
      link: d && d.kind === 'oxigen' ? d.link || '' : null, // (the Link and Batt columns are oXigen's)
      ago: d && Number.isFinite(d.ago) ? (d.ago as number) : null,
      low: d && d.kind === 'oxigen' ? !!d.low : null,
      pit: c.blockAt !== null && c.blockAt !== undefined,
      out: !!(c.retired || c.dq),
      lim:
        cuLim ||
        (l && l.pct < 100
          ? { pct: l.pct, why: [...new Set(l.why.filter(w => w.pct <= l.pct).map(w => LIMIT_WORDS[w.src] || w.src))] }
          : null),
      fuel: d && Number.isFinite(d.fuel) ? (d.fuel as number) : null,
      box: d ? d.box || '' : '',
      start: d && Number.isFinite(d.start) ? (d.start as number) : null,
      info: OXR() ? OXR()!.info(d, c.blockAt !== null && c.blockAt !== undefined) : { key: '', text: '' },
      push: d && Number(d.push) > 0 ? (d.push as number) : null,
      thr: d && DF().of(d.kind).trigger && typeof c.thr === 'number' && Number.isFinite(c.thr) ? c.thr : null,
      slow: c.ruleSlow && c.ruleSlow.src === 'penalty' ? { pct: c.ruleSlow.pct, left: c.ruleSlow.left || 0 } : null,
      fuelPct: ctx.fuelPct === null || ctx.fuelPct === undefined || !Number.isFinite(ctx.fuelPct) ? null : ctx.fuelPct
    };
  }
  type St = ReturnType<typeof stateOf>;
  /** what is wrong with a car, in the order the Device cell shows it: the pit lane, the limit, the battery, the link */
  const wrongOf = (s: St) =>
    [
      s.fuel === 0 ? 'empty' : '',
      s.pit ? 'pit' : '',
      s.lim ? 'lim' : '',
      s.low ? 'batt' : '',
      s.link === 'off' ? 'link' : '',
      ['off', 'rst', 'send'].includes(s.info.key) || s.push || s.slow ? 'info' : ''
    ].filter(Boolean) as string[];

  // ---- the marks ----
  const BATT = (full: boolean) =>
    `<svg viewBox="0 0 26 14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="1" y="1" width="21" height="12" rx="2.5"/><path d="M24.5 5v4"/><rect x="4" y="4" width="${full ? 15 : 4}" height="6" rx="1" fill="currentColor" stroke="none"/></svg>`;
  const DASH = '<span class="dv-dash">–</span>';
  const EMPTY =
    '<span class="dv-tag desl" title="Fuel 0 of 14: the Control Unit slows the car and does not count its laps until it refuels">EMPTY · no laps</span>';
  const idMark = (s: St, kind: string) =>
    `<span class="dv-id${s.swap ? ' swap' : ''}" title="${(ID_WORDS[kind] || ID_WORDS.oxigen)[1]} ${s.id}">${s.id}</span>`;
  const linkMark = (s: St, quiet: boolean) =>
    s.link === 'off'
      ? '<span class="dv-link off" title="Controller silent for 15 s"><i></i><span>Off</span></span>'
      : s.link === 'on'
        ? quiet
          ? ''
          : `<span class="dv-link" title="On: last record ${s.ago === null ? '' : s.ago < 1 ? 'under a second' : s.ago + ' s'} ago"><i></i></span>`
        : quiet
          ? ''
          : DASH;
  const battMark = (s: St, quiet: boolean) =>
    s.low
      ? `<span class="dv-batt low" title="Controller battery low">${BATT(false)}<span>LOW</span></span>`
      : quiet || s.low === null || s.link === ''
        ? quiet
          ? ''
          : DASH
        : `<span class="dv-batt ok" title="No battery warning">${BATT(true)}</span>`;
  // (R11 and the race rules) the INFO chip and the rules marks of a car
  const infoMark = (s: St, quiet: boolean) => {
    const chip =
      s.info.text && (!quiet || ['off', 'rst', 'send'].includes(s.info.key))
        ? `<span class="dv-info ${esc(s.info.key)}">${esc(s.info.text)}</span>`
        : '';
    const push = s.push ? `<span class="dv-rule push" title="Push-to-pass: free of the field's cap">PUSH ${s.push} s</span>` : '';
    const slow = s.slow
      ? `<span class="dv-rule slow" title="Slow-down penalty">SLOW ${s.slow.pct} %${s.slow.left ? ` · ${s.slow.left}` : ''}</span>`
      : '';
    return chip + push + slow || (quiet ? '' : DASH);
  };
  const pitMark = (s: St) => (s.pit ? '<span class="dv-pit">PIT</span>' : '');
  const limMark = (s: St) =>
    s.lim
      ? `<span class="dv-lim${s.lim.pct === 0 ? ' stop' : ''}" title="${esc(s.lim.pct + ' %: ' + s.lim.why.join(', '))}">${s.lim.pct === 0 ? 'stop' : s.lim.pct + '&nbsp;%'}<small>${esc(s.lim.why[0] || '')}</small></span>`
      : '';
  const fuelMark = (s: St) => {
    if (s.fuel !== null) {
      // (C15) the Control Unit's 0-14; an empty tank: the CU drops the car's crossings until it refuels
      const f = s.fuel,
        c = f <= 3 ? '#e5484d' : f <= 7 ? '#f5c211' : '#3ecf8e';
      if (f === 0) return EMPTY;
      const start =
        s.start !== null ? ` <span class="dv-tag" title="The starting fuel chosen on the grid">starts on ${s.start}/14</span>` : '';
      return `<span class="dv-fuel${f <= 3 ? ' low' : ''}" title="Fuel ${f} of 14 (Control Unit)"><span class="bar"><span style="width:${Math.round((f / 14) * 100)}%;--fc:${c}"></span></span>${f}</span>${start}`;
    }
    if (s.fuelPct !== null) {
      const p = Math.max(0, Math.min(100, Math.round(s.fuelPct * 100))),
        c = p <= 20 ? '#e5484d' : p <= 47 ? '#f5c211' : '#3ecf8e';
      return `<span class="dv-fuel${p <= 20 ? ' low' : ''}" title="Fuel ${p} % (SlotForge fuel)"><span class="bar"><span style="width:${p}%;--fc:${c}"></span></span>${p}%</span>`;
    }
    return DASH;
  };
  /** the Device cell: only what is wrong (the reason of a limit in its tooltip); all well: the ID on a phone, else nothing */
  function devMark(s: St, kind: string, phone: boolean) {
    const w = wrongOf(s);
    if (!w.length) return phone ? idMark(s, kind) : '';
    const html = w
      .map(k =>
        k === 'empty'
          ? EMPTY
          : k === 'pit'
            ? pitMark(s)
            : k === 'lim'
              ? limMark(s)
              : k === 'batt'
                ? `<span class="dv-batt low" title="Controller battery low">${BATT(false)}<span>LOW</span></span>`
                : k === 'info'
                  ? infoMark(s, true)
                  : linkMark(s, true)
      )
      .join('');
    return `<span class="dv-marks">${html}</span>`;
  }
  /** the html of one cell (safe) */
  function cellHtml(col: string, s: St, kind: string, mode: string) {
    switch (col) {
      case 'id':
        return idMark(s, kind);
      case 'thr':
        return DS() ? DS()!.barHtml(s.thr) : DASH; // (O11: the trigger now; a dash when the controller sends nothing)
      case 'link':
        return linkMark(s, false);
      case 'batt':
        return battMark(s, false);
      case 'pit':
        return pitMark(s);
      case 'lim':
        return limMark(s);
      case 'fuel':
        return fuelMark(s);
      case 'info':
        return infoMark(s, false);
      case 'dev':
        return devMark(s, kind, mode === 'phone');
      default:
        return '';
    }
  }

  // ---- the ghost car and the pace car ----
  const fmt = (ms: number) => {
    const m = Math.floor(ms / 60000),
      s = ((ms % 60000) / 1000).toFixed(3);
    return m ? m + ':' + s.padStart(6, '0') : s;
  };
  /** the ghost's row: its roundel, words and cells (null: no ghost in this race). The ghost of a Carrera Control Unit is car 7 */
  function ghostRow(eng: any, cols: string[]) {
    // any: the race engine (its events, its cfg and its rivals are read as they are)
    const G = GV();
    const g = G ? G.settings(eng) : null;
    if (!G || !g) return null;
    const laps = G.laps(eng),
      st = G.stateOf(eng),
      id = g.drive === 'cu' ? 7 : g.drive === 'oxigen' || g.drive === 'throttle' ? g.id : null,
      best = laps.length ? Math.min(...laps) : null;
    const cells: Record<string, string> = {};
    const tag = `<span class="dv-tag${st === 'on' ? ' ghost' : st === 'desl' ? ' desl' : ''}">${G.STATE_WORDS[st]}</span>`;
    cols.forEach((c, k) => {
      cells[c] = c === 'id' ? (id ? `<span class="dv-id">${id}</span>` : DASH) : k === (cols[0] === 'id' ? 1 : 0) ? tag : '';
    });
    return {
      roundel: `<span class="car-roundel ghost" data-car="${g.drive === 'cu' ? 7 : g.drive === 'throttle' ? g.id : 'G'}"></span>`,
      name: `Ghost car <span class="dv-sub">· ${esc(G.WORDS[g.format] || '')} ${g.format === 'smart' ? esc(g.pct) + ' %' : fmt(g.lapMs)}</span>`,
      laps: String(laps.length),
      best: best === null ? '–' : fmt(best),
      cells
    };
  }
  /** the pace car's row (Carrera only): Out or In */
  function paceRow(eng: any, cols: string[]) {
    // any: the race engine (its events are read)
    const G = GV();
    if (!G) return null;
    const p = G.paceCar(eng),
      cells: Record<string, string> = {};
    cols.forEach((c, k) => {
      cells[c] =
        c === 'id'
          ? '<span class="dv-id">8</span>'
          : k === (cols[0] === 'id' ? 1 : 0)
            ? `<span class="dv-tag${p.out ? ' out' : ''}">${p.out ? 'Out' : 'In'}</span>`
            : '';
    });
    return { roundel: '<span class="car-roundel pace" data-car="8"></span>', name: 'Pace car', laps: '', best: '', cells };
  }

  const api = {
    SWITCHES,
    COLS,
    SWITCH,
    FOLD_FROM,
    kindOf,
    foldOf,
    columns,
    headOf,
    stateOf,
    wrongOf,
    cellHtml,
    ghostRow,
    paceRow
  };
  root.DeviceFields = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DeviceFields: typeof DeviceFieldsLib;
