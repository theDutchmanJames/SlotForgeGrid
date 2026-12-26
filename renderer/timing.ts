// Works out what each widget shows on the live timing page. Pure: it only reads the state it is given,
// so it can be tested without a screen. The widgets made in the Widget Builder are drawn here too.
const TimingLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const Cw = typeof module !== 'undefined' ? require!('./chartwidgets.js') : root.ChartWidgets;
  const Aio = typeof module !== 'undefined' ? require!('./allinone.js') : root.AllInOne;
  const Cards = () => (typeof module !== 'undefined' ? require!('./widgetcards.js') : root.WidgetCards); // (the widgets drawn as cells: a page without them draws plain text)
  const Stw = typeof module !== 'undefined' ? require!('./strategywidgets.js') : root.StrategyWidgets;
  const Pcw = typeof module !== 'undefined' ? require!('./pitwidgets.js') : root.PitWidgets;
  const E = typeof module !== 'undefined' ? require!('./engine.js') : root.RaceEngine;
  const Bp = typeof module !== 'undefined' ? require!('./bop.js') : root.Bop; // Balance of Power (bop.js)
  const Sp = typeof module !== 'undefined' ? require!('./speed.js') : root.Speed;
  const Wd = typeof module !== 'undefined' ? require!('./widgets.js') : root.Widgets;
  const F = typeof module !== 'undefined' ? require!('./frame.js') : root.Frame;
  const CarsM: typeof CarsLib = typeof module !== 'undefined' ? require!('./cars.js') : root.Cars; // (SlotForge Grid) the car roundel
  const themesModule = () => root.WidgetThemes || (typeof module !== 'undefined' ? require!('./widgetthemes.js') : null); // (2026-12: the leaderboard's theme, for its rows)
  const Tk = typeof module !== 'undefined' ? require!('./tokens.js') : root.Tokens;
  const Dl = typeof module !== 'undefined' ? require!('./delta.js') : root.Delta; // the Delta Timers (delta.js)
  const Av = typeof module !== 'undefined' ? require!('./avatars.js') : root.Avatars; // the standard avatars of the lanes (avatars.js)
  const Ww = typeof module !== 'undefined' ? require!('./weatherwidgets.js') : root.WxW; // the weather widgets (weatherwidgets.js)
  const Tyw = typeof module !== 'undefined' ? require!('./tyrewidgets.js') : root.TyreWidgets; // the Tyre Degradation widget and the Tyres cell (tyrewidgets.js, 1.40.0)
  const Pw = typeof module !== 'undefined' ? require!('./pacewidgets.js') : root.PaceW; // the Pace meter widget and the Pace cells (pacewidgets.js, 1.54.0)
  const Tw = typeof module !== 'undefined' ? require!('./tyrewear.js') : root.TyreWear;
  const En = typeof module !== 'undefined' ? require!('./endurance.js') : root.Endurance; // the Endurance Race (endurance.js)
  const Dm = typeof module !== 'undefined' ? require!('./damage.js') : root.Damage; // the Damage System (damage.js)
  const Fl = typeof module !== 'undefined' ? require!('./failures.js') : root.Failures; // Car Failures (failures.js)
  const Ds = typeof module !== 'undefined' ? require!('./distance.js') : root.Distance; // Distance Racing: the distance driven and to go (distance.js)
  const Bo = typeof module !== 'undefined' ? require!('./boardorder.js') : root.BoardOrder; // the order of a leaderboard (boardorder.js)
  const esc = (s?: string) =>
    String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  const mean = (a: number[]) => a.reduce((x: number, y: number) => x + y, 0) / a.length;
  const median = (a: number[]) => {
    const s = [...a].sort((x, y) => x - y),
      m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  // A cache belongs to one synchronous paint, never to lap-count or wall time.
  // The next paint sees lap edits, invalidations, removal, pit changes and restores.
  const FRAME = Symbol('widget-frame');
  const gapBenchmarks = new WeakMap();
  const beginFrame = (S: SF.TimingFrame) => ({ ...S, [FRAME]: new WeakMap() });
  // (2.4.0) the gaps of every car, worked out once for a paint: every gap widget of the frame shares them
  const gapsOf = (S: SF.TimingFrame) => {
    const m = S && S[FRAME];
    if (!m) return S.eng.gapInfo() || [];
    let g = m.get(S.eng);
    if (!g) {
      g = { gaps: S.eng.gapInfo() || [] };
      m.set(S.eng, g);
    }
    return g.gaps;
  };
  // (2.4.0) what the laps of a car are now, cheaply: their number and sum and the marks on them. The median of a long race is sorted again only when it changes.
  const lapKey = (c: SF.Car) => {
    let sum = 0;
    for (const t of c.laps) sum += t;
    const marks = (a: unknown) => (Array.isArray(a) ? a.join(',') : a ? JSON.stringify(a) : '');
    return c.laps.length + '|' + sum + '|' + marks(c.bad) + '|' + marks(c.invalid) + '|' + marks(c.pitLaps) + '|' + marks(c.removed);
  };
  const medianCache = new WeakMap();
  const medianOf = (c: SF.Car, kind: string, laps: number[]) => {
    const key = kind + '#' + lapKey(c);
    const hit = medianCache.get(c);
    if (hit && hit.key === key) return hit.value;
    const value = median(laps);
    medianCache.set(c, { key, value });
    return value;
  };
  function lapStats(S: SF.TimingFrame | null | undefined, c: SF.Car, kind = 'average'): SF.TimingLapStats {
    let byKind = S?.[FRAME]?.get(c);
    if (!byKind) {
      byKind = {};
      S?.[FRAME]?.set(c, byKind);
    }
    if (!byKind[kind]) {
      const laps = Object.freeze((kind === 'good' ? E.goodLaps(c) : E.averageLaps(c)).slice());
      let avg: number | undefined, med: number | undefined;
      byKind[kind] = Object.freeze({
        laps,
        get mean() {
          return avg ?? (avg = mean(laps));
        },
        get median() {
          return med ?? (med = medianOf(c, kind, laps));
        }
      });
    }
    return byKind[kind];
  }
  function contentKey(w: SF.TimingWidget, S: SF.TimingFrame) {
    if (Wd.def(w.type)?.updates !== 'identity' || Object.keys(w.opt || {}).length) return null;
    const c = S.carByLane(w.lane);
    if (c?.virtual || c?.virtualRival) return null;
    const field = ({ name: 'driverName', nickname: 'nickname', callsign: 'callsign', carname: 'carName' } as Record<string, string>)[
      w.type
    ];
    const token = S.tokens && c ? S.tokens.stateOf(w.lane!, S.eng.elapsed(S.now)) : null;
    return JSON.stringify([w.type, w.lane, !!c, c?.[field], c?.driverName, token, S.tokens?.outColor]);
  }
  const clockText = (ms: number) => {
    const d = Math.max(0, Math.floor(ms / 100)),
      p2 = (n: number) => String(n).padStart(2, '0');
    return `${p2(Math.floor(d / 600))}:${p2(Math.floor(d / 10) % 60)}.${d % 10}`;
  }; // always 00:00.0
  const mmss = (ms: number) => {
    const s = Math.ceil(ms / 1000);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }; // time remaining
  const contrast = Dl.onColor; // black or white text, whichever reads better on a colour

  // A finished lap is a track record if it beats every earlier lap on the track, a personal best if it beats
  // the driver's earlier laps. The very first lap ever set is neither, so nothing flashes for it.
  function classifyLap(time: number, prevPersonal: number, prevTrack: number) {
    if (Number.isFinite(prevTrack) && time < prevTrack) return 'record';
    if (Number.isFinite(prevPersonal) && time < prevPersonal) return 'pb';
    return '';
  }

  // the name of the race for the widgets: "Heat 2 of 3", or "Final A" (a heat race with finals; S.heat.final is also set after the last final)
  const heatLabel = (h: SF.TimingHeat) => (h.final ? `Final ${h.final}` : `Heat ${Math.min(h.idx + 1, h.count)} of ${h.count}`);
  const lapLimitOf = (setup: SF.TimingSetup) =>
    (setup.sessionType === 'race' && setup.raceBy !== 'time') || (setup.sessionType === 'heats' && setup.heatBy !== 'time')
      ? Number(setup.laps) || 0
      : 0; // (1.62.0: a Race limited by a time has no laps to drive)
  // (2026-12) the widget theme of a widget (its own, else its layout's), for the theme's lights, flag and clock
  const themeOfWidget = (w: { theme?: unknown }, S: SF.TimingFrame) => {
    const T = root.WidgetThemes || (typeof module !== 'undefined' ? require!('./widgetthemes.js') : null);
    return T ? T.of(w, S.layout) : '';
  };
  const timeLimitOf = (setup: SF.TimingSetup) =>
    setup.sessionType === 'timed' ||
    (setup.sessionType === 'race' && setup.raceBy === 'time') ||
    setup.sessionType === 'qualifying' ||
    (setup.sessionType === 'practice' && setup.practiceBy === 'time' && !setup.solo) ||
    (setup.sessionType === 'heats' && setup.heatBy === 'time')
      ? (Number(setup.duration) || 0) * 60000
      : 0;
  // The laps a car has to drive: in a Distance Race the laps of its own lane, else the laps of the race. 0: no limit.
  const limitFor = (S: SF.TimingFrame, c: SF.Car) => (S.eng.distance && S.eng.limitOf ? S.eng.limitOf(c) : lapLimitOf(S.setup));
  // The laps of the race as a whole: the lap the leader is on, and the laps the leader has to drive (in a Distance Race the leader's lane may have more or fewer laps than another)
  function raceLaps(S: SF.TimingFrame) {
    if (S.eng.distance && S.eng.limitOf) {
      const lead = (S.standings()[0] || {}).car;
      if (lead) return { total: S.eng.limitOf(lead), most: lead.laps.length, cur: lead.done ? lead.laps.length : lead.laps.length + 1 };
    }
    const total = lapLimitOf(S.setup),
      most = Math.max(0, ...S.eng.cars.map((x: SF.Car) => x.laps.length));
    return { total, most, cur: S.eng.cars.some((x: SF.Car) => x.done && x.laps.length === most) ? most : most + 1 };
  }
  // The look at the distance of a car (distance.js look): its lane in metres from the race (a Distance Race) or from the track, the laps that count, the laps it has to drive, and for a smooth distance the part of the lap it is in
  function distLook(S: SF.TimingFrame, c: SF.Car, smooth: boolean) {
    const d = S.eng.distance,
      ln = d && d.lanes[Math.min(d.lanes.length - 1, c.lane | 0)],
      len = ln && ln.length > 0 ? ln.length : Sp.laneLength(S.track || {}, c.lane) || 0;
    const i = S.eng.cars.indexOf(c),
      laps = S.eng.lapsOf ? S.eng.lapsOf(c) : c.laps.length,
      lap = smooth && !c.done ? Ds.expectedLap(c.laps, c.bad) : null;
    const l = Ds.look(len, laps, limitFor(S, c), lap ? { lapMs: lap, sinceMs: i >= 0 ? S.eng.lapElapsed(i, S.now) : 0 } : null);
    return homeEarly(S, c) ? { ...l, left: l.left === null ? null : 0, lapsLeft: l.lapsLeft === null ? null : 0 } : l;
  }
  /** (endRule 'lap') a car that has finished has nothing left to drive, also when it was lapped */
  const homeEarly = (S: SF.TimingFrame, c: SF.Car) => !!c.done && S.eng.leadInMs != null;
  const distUnit = (S: SF.TimingFrame, opt: SF.WidgetOptions) => Ds.unitOf(opt, S.distUnit);
  const distLaneVars = (S: SF.TimingFrame, c: SF.Car) => {
    const l = distLook(S, c, true),
      u = distUnit(S, {});
    return {
      distance: l.driven === null ? '\u2013' : Ds.text(l.driven, u),
      distleft: l.left === null ? '\u2013' : Ds.text(l.left, u),
      lapstogo: l.lapsLeft === null ? '\u2013' : l.lapsLeft
    };
  };
  const sessionLabel: Record<string, string> = {
    practice: 'Free practice',
    qualifying: 'Qualifying',
    race: 'Race',
    timed: 'Timed race',
    heats: 'Heats',
    endurance: 'Endurance',
    tokens: 'Time tokens',
    solo: 'Solo'
  };
  const flagText = { ready: 'Ready', running: 'Racing', paused: 'Paused', between: 'Heat finished', finished: 'Finished' };

  // Endurance Race: the look at the swaps of a car (nothing for a car that does not swap), and the name of a driver of its team as the widget wants it
  const swapLook = (S: SF.TimingFrame, c: SF.Car, t: number) => {
    const i = S.eng.cars.indexOf(c);
    return c && c.en && S.eng.endurance && S.eng.enLook && i >= 0 ? S.eng.enLook(i, t) : null;
  };
  const rosterName = (c: SF.Car, id: string, how?: string) => {
    const r = (c.roster || []).find(x => x.id === id);
    return r ? (how === 'nickname' ? r.nickname || r.name : how === 'callsign' ? r.callsign || r.name : r.name) || '' : '';
  };
  function swapVars(S: SF.TimingFrame, c: SF.Car, t: number) {
    const l = swapLook(S, c, t);
    if (!l) return { nextdriver: '–', swap: '–', stint: '–' };
    return { nextdriver: esc(rosterName(c, l.next) || '–'), swap: esc(En.chipOf(S.eng.endurance, l).text), stint: En.clock(l.stintMs) };
  }

  // Damage System: the look at the damage of a car (null: the race has no damage rules), and what the custom texts can say of it
  const damageLook = (S: SF.TimingFrame, c: SF.Car, t: number) => {
    const i = S.eng.cars.indexOf(c);
    return c && S.eng.damage && S.eng.damageOf && i >= 0 ? S.eng.damageOf(i, t) : null;
  };
  const damageName = (d: SF.DamageView) =>
    d.out ? (d.out === 'dq' ? 'Disqualified' : 'Retired') : d.level >= 0 ? d.name : d.points > 0 ? 'Minor damage' : 'No damage';
  function damageVars(S: SF.TimingFrame, c: SF.Car, t: number) {
    const d = damageLook(S, c, t);
    if (!d) return { damage: '–', damagelevel: '–', repairs: '–' };
    return { damage: d.points, damagelevel: esc(damageName(d)), repairs: d.repairs };
  }
  // Car Failures: the look at the failure of a car (null: the race has none), and what the custom texts can say of it
  const failureLook = (S: SF.TimingFrame, c: SF.Car, t: number) => {
    const i = S.eng.cars.indexOf(c);
    return c && S.eng.failures && S.eng.failureOf && i >= 0 ? S.eng.failureOf(i, t) : null;
  };
  function failureVars(S: SF.TimingFrame, c: SF.Car, t: number) {
    const f = failureLook(S, c, t);
    if (!f) return { failure: '\u2013', failures: '\u2013' };
    return { failure: esc(f.out ? (f.out === 'dq' ? 'Disqualified' : 'Retired') : f.active ? f.name : 'No failure'), failures: f.count };
  }
  const lapsWord = (n: number) => `${n} lap${n === 1 ? '' : 's'}`;

  // A timing gap can be expressed as a share of a lap without pretending that we
  // know a car's exact position between sensors. The engine's adjusted gap is
  // converted at the leader's median valid pace, so penalties and review changes
  // remain part of the estimate. Practice and qualifying compare best laps, not
  // race position, and stay in time.
  function gapLaps(S: SF.TimingFrame | null | undefined, c: SF.TimingCar | null | undefined) {
    if (!S || !c || ['practice', 'qualifying'].includes(S.setup && S.setup.sessionType) || !S.eng || typeof S.eng.gapInfo !== 'function')
      return '';
    const rows = S.standings() || [],
      row = S.rowOf(c),
      leader = rows[0] && rows[0].car,
      index = S.eng.cars.indexOf(c);
    if (!row || row.pos <= 1 || !leader) return '';
    const info = Number.isFinite(row.gapMs) ? { lead: row.gapMs } : index >= 0 && !leader.virtualRival ? gapsOf(S)[index] : null,
      stats = lapStats(S, leader),
      laps = stats.laps;
    const Ps = typeof module !== 'undefined' ? require!('./pushsave.js') : globalThis.PushSave;
    const policy = Ps?.estimatePolicy(S.eng.cfg?.calculations?.estimates || {});
    // The statistics object lasts for this paint only; non-frame calls get a fresh object.
    const key = policy ? JSON.stringify([policy.gapMethod, policy.gapWindow]) : 'median';
    let estimates = gapBenchmarks.get(stats);
    if (!estimates) {
      estimates = new Map();
      gapBenchmarks.set(stats, estimates);
    }
    if (!estimates.has(key))
      estimates.set(
        key,
        policy ? Ps.benchmark(policy.gapMethod, laps, 0, { window: policy.gapWindow, minimum: 1 }) : laps.length ? stats.median : NaN
      );
    const pace = estimates.get(key);
    if (!info || !Number.isFinite(info.lead) || !(pace > 0)) return '';
    const value = Math.round((info.lead / pace) * 10) / 10;
    if (!(value > 0)) return '';
    return `+${value.toFixed(1)} ${value === 1 ? 'lap' : 'laps'}`;
  }
  // (2026-12) the interval: the time to the car one place ahead ('' for the leader, so the leader's gap reads LEADER in a theme); a car a lap
  // or more behind the one ahead shows its gap as the gap to the leader does
  function intervalText(S: SF.TimingFrame, c: SF.TimingCar) {
    const row = S.rowOf(c),
      g = gapsOf(S)[S.eng.cars.indexOf(c)];
    if (!row || row.pos === 1 || !c.laps.length) return '';
    if (g && Number.isFinite(g.ahead)) return '+' + E.fmtTime(g.ahead);
    return row.gap || '';
  }
  // (2026-12) the fastest lap of the session, of every car; and the colour of a lap as on a Grand Prix timing screen: purple the fastest of
  // the session, green the car's own best, yellow slower
  function sessionBest(S: SF.TimingFrame) {
    return Math.min(
      ...S.eng.cars.filter((x: SF.Car) => !x.virtual).map((x: SF.Car) => (Number.isFinite(x.best) ? (x.best as number) : Infinity))
    );
  }
  // (SlotForge Grid) the device columns of the classic leaderboard (devicefields.ts): which columns, their headings, and whether the ghost
  // car and the pace car get rows of their own. opt.devMode: 'fold' (Live Race, two tables side by side) or 'phone' (Live Race on a phone)
  const DF = (typeof module !== 'undefined' ? require!('./devicefields.js') : root.DeviceFields) as typeof DeviceFieldsLib;
  const GV = (typeof module !== 'undefined' ? require!('./ghostview.js') : root.GhostView) as typeof GhostViewLib;
  // (oXigen speed effects) the Speed Limit widgets
  const CCU = () => (root.CarControlUI || (typeof module !== 'undefined' ? require!('./carcontrolui.js') : null)) as typeof CarControlUILib;
  // (O11) the Throttle widgets
  const DSt = () => (root.DeviceStats || (typeof module !== 'undefined' ? require!('./devicestats.js') : null)) as typeof DeviceStatsLib;
  const RX = () => (typeof module !== 'undefined' ? require!('./raceextras.js') : root.RaceExtras) as typeof RaceExtrasLib; // (loaded after this file)
  const OXR = (typeof module !== 'undefined' ? require!('./oxigenrules.js') : root.OxigenRules) as typeof OxigenRulesLib;
  const CV = (typeof module !== 'undefined' ? require!('./carreraview.js') : root.CarreraView) as typeof CarreraViewLib; // (SlotForge Grid: the Carrera Control Unit widgets)
  // a pace car of the device's own (the Control Unit's, devicefacts.ts paceCar): it has a row
  const paceKey = (kind: string) =>
    (typeof module !== 'undefined' ? (require!('./devicefacts.js') as typeof DeviceFactsLib) : DeviceFacts).of(kind).paceCar === 'key';
  function deviceColumns(S: SF.TimingFrame, opt: SF.WidgetOptions) {
    const kind = DF.kindOf(S.eng.cars),
      mode = opt.devMode === 'phone' || opt.devMode === 'fold' ? String(opt.devMode) : 'cols',
      cols = DF.columns(opt, kind, mode),
      special = opt.devSpecial === true && (paceKey(kind) || !!GV.settings(S.eng as never));
    const o: Record<string, unknown> = { dvCols: cols, devMode: mode };
    cols.forEach(c => {
      o['dvHead_' + c] = DF.headOf(c, kind);
    });
    return { kind, mode, cols, special, opt: o };
  }
  const specialRow = (x: { roundel: string; name: string; laps: string; best: string; cells: Record<string, string> }) => {
    const r: SF.LeaderboardRow = {
      special: 1,
      pos: '–',
      roundel: x.roundel,
      nameHtml: x.name,
      name: '',
      nickname: '',
      callsign: '',
      laps: x.laps,
      best: x.best,
      last: '',
      current: '',
      fuel: '',
      gap: '',
      rowCls: 'special',
      lane: -1
    };
    Object.keys(x.cells).forEach(k => {
      r['dv_' + k] = x.cells[k];
    });
    return r;
  };
  // the device cells of one row (rc: the car on track, null for a rival; ri its index). The ghost's row is made from the race log
  function deviceCells(
    S: SF.TimingFrame,
    opt: SF.WidgetOptions,
    dv: ReturnType<typeof deviceColumns>,
    rc: SF.Car | null | undefined,
    ri: number,
    car: SF.Car
  ): Record<string, string | number> {
    if (!dv.cols.length && !dv.special) return {};
    if (car.virtualRival) {
      if (!(car as SF.Car & { ghost?: boolean }).ghost || !dv.special) return {};
      const g = DF.ghostRow(S.eng, dv.cols);
      return g ? { ...specialRow(g), ghostRow: 1 } : {};
    }
    if (!rc || !dv.cols.length) return {};
    const E_ = S.eng,
      tank = E_.fuel && E_.fuel.on ? (E_.tankOf ? E_.tankOf(ri) : E_.fuel.tank) : 0,
      fuelPct = tank > 0 && opt.devFuel === true && ri >= 0 ? E_.fuelOf(ri, S.now) / tank : null;
    const st = DF.stateOf(rc, { setup: S.setup as Record<string, unknown>, kind: dv.kind, fuelPct });
    const out: Record<string, string | number> = {};
    dv.cols.forEach(c => {
      out['dv_' + c] = DF.cellHtml(c, st, dv.kind, dv.mode);
    });
    if (st.out) out.rowCls = 'out';
    return out;
  }
  // (1.1.2) Timing Colours: the text colour of a coloured time (purple, green or yellow), the widget's own colours when it has them (frame.ts)
  // (from SlotForge Timing a3a3c4b) the theme's own shade comes through a CSS variable: a theme with light lane cells (Endurance, Heritage) sets
  // darker ones that stay readable; the person's own Timing Colours (a colour code) still win
  const TC_TEXT: Record<string, string> = {
    purple: 'var(--tc-text-purple,#b36bff)',
    green: 'var(--tc-text-green,#2bd94a)',
    yellow: 'var(--tc-text-yellow,#ffd600)'
  };
  const tcText = (w: SF.TimingWidget, S: SF.TimingFrame, colour: string) => {
    const a = F?.appearance?.(w, S.layout) as Record<string, unknown> | undefined;
    const own =
      a?.tcSource === 'custom'
        ? ({ purple: a.tcBestColor, green: a.tcPbColor, yellow: a.tcSlowColor } as Record<string, unknown>)[colour]
        : '';
    return (typeof own === 'string' && /^#[0-9a-fA-F]{6}$/.test(own) ? own : TC_TEXT[colour]) || '';
  };
  const SEC_COLOUR: Record<string, string> = { best: 'purple', pb: 'green', slow: 'yellow' };
  const lapColour = (t: number, best: number | null | undefined, fastest: number) =>
    !Number.isFinite(t)
      ? ''
      : Number.isFinite(fastest) && t <= fastest
        ? 'purple'
        : best !== null && best !== undefined && t <= best
          ? 'green'
          : 'yellow';
  // (2026-12) places gained (+) or lost (-) over the car's last lap: its place when it last crossed the line, against its place now (kept
  // for each race engine, so a new race starts clean)
  const MOVES = new WeakMap<object, Map<SF.Car, { laps: number; at: number; moved: number }>>();
  function placesMoved(S: SF.TimingFrame, c: SF.Car, pos: number) {
    let m = MOVES.get(S.eng);
    if (!m) MOVES.set(S.eng, (m = new Map()));
    const n = c.laps.length,
      r = m.get(c);
    if (!r) {
      m.set(c, { laps: n, at: pos, moved: 0 });
      return 0;
    }
    if (n !== r.laps) {
      r.moved = n > r.laps ? r.at - pos : 0;
      r.laps = n;
      r.at = pos;
    }
    return r.moved;
  }
  function gapText(S: SF.TimingFrame, c: SF.TimingCar, opt: SF.WidgetOptions | null | undefined) {
    const time = (S.rowOf(c) || {}).gap || '',
      display = opt && (['time', 'laps', 'both'] as (string | undefined)[]).includes(opt.display) ? opt.display : 'time';
    if (display === 'time' || !time || !time.startsWith('+')) return time;
    const laps = gapLaps(S, c);
    return display === 'laps' ? laps || time : laps ? `${time} · ${laps}` : time;
  }

  // The {variables} of the custom text widgets. Values are already safe to put in HTML.
  function laneVars(S: SF.TimingFrame, c: SF.Car, t: number) {
    const E_ = S.eng,
      i = E_.cars.indexOf(c),
      row = S.rowOf(c)!,
      laps = c.laps.length,
      g = lapStats(S, c, 'good').laps,
      F = E_.fuel,
      P = E_.penalty,
      track: Partial<SF.Track> = S.track || {},
      ch = S.champ;
    const speedOf = (scaled: boolean) => {
      const ms = laps ? c.laps[laps - 1] : null,
        base = Sp.kmh(Sp.laneLength(track, c.lane), ms),
        f = scaled ? Sp.scaleFactor(c.carScale) || Sp.scaleFactor(track.scale) : 1;
      return base === null || !f ? '–' : (base * f).toFixed(scaled ? 0 : 1);
    };
    const pit = E_.pitTime(i, t),
      sec = P && P.on ? E_.penMs(c) / 1000 : 0,
      best = S.personalBest(c.driverId);
    let champ: string | number = '–';
    if (ch && ch.on) {
      champ = ch.done.get(c.asTeam ? c.teamId : c.driverId) || 0;
      if (['running', 'paused', 'review'].includes(S.phase) && E_.cars.some((x: SF.Car) => x.laps.length))
        champ += ch.list[(row.physicalPos || row.pos) - 1] || 0;
    }
    return {
      name: esc(c.driverName),
      team: esc(c.teamName || ''),
      nickname: esc(c.nickname || c.driverName),
      callsign: esc(c.callsign || ''),
      car: esc(c.carName || ''),
      lane: c.lane + 1,
      position: row.pos,
      lap: c.done ? laps : laps + 1,
      laps,
      laptime: c.done ? '–' : E.fmtTime(E_.lapElapsed(i, S.now)),
      last: laps ? E.fmtTime(c.laps[laps - 1]) : '–',
      best: c.best === null ? '–' : E.fmtTime(c.best),
      avg: g.length ? E.fmtTime(lapStats(S, c, 'good').mean) : '–',
      median: g.length ? E.fmtTime(lapStats(S, c, 'good').median) : '–',
      record: Number.isFinite(best) ? E.fmtTime(best) : '–',
      gap: esc(row.gap),
      fuel: F && F.on ? `${(Math.floor(E_.fuelOf(i, t) * 10 + 1e-9) / 10).toFixed(1).replace(/\.0$/, '')} L` : '–',
      fuelpct: F && F.on && F.tank ? Math.round((E_.fuelOf(i, t) / (E_.tankOf ? E_.tankOf(i) : F.tank)) * 100) + '%' : '–',
      bop: c.bop ? Bp.signed(c.bop) : '–',
      penpoints: P && P.on ? (c.dq ? 'DQ' : c.points) : '–',
      pentime: P && P.on ? `+${Number.isInteger(sec) ? sec : sec.toFixed(1)} s` : '–',
      champ,
      pits: c.pits ? c.pits.length : 0,
      pit: pit ? E.fmtTime(pit.ms) : '–',
      speed: speedOf(true),
      speedreal: speedOf(false),
      ...swapVars(S, c, t),
      ...damageVars(S, c, t),
      ...failureVars(S, c, t),
      ...distLaneVars(S, c),
      ...Ww.laneVars(c, E_),
      ...OXR.laneVars(c), // (SlotForge Grid: the oXigen race rules of the car)
      ...GV.laneVars(E_, c) // (SlotForge Grid, phase 7: the car against the ghost)
    };
  }
  function raceVars(S: SF.TimingFrame, t: number) {
    const rl = raceLaps(S),
      laps = rl.total,
      time = timeLimitOf(S.setup),
      lead = S.standings()[0],
      most = rl.most,
      sr = S.sessionRecord ? S.sessionRecord() : null,
      tr = S.trackRecord ? S.trackRecord() : null;
    const st = flagStateOf(S);
    const rec = (r: SF.TimingRecordLap | null) => (r && Number.isFinite(r.time) ? E.fmtTime(r.time) : '–'),
      by = (r: SF.TimingRecordLap | null) => (r && Number.isFinite(r.time) && r.name ? esc(r.name) : '');
    return {
      clock: clockText(S.eng.elapsed(t)),
      timeleft: time ? mmss(Math.max(0, time - S.eng.elapsed(t))) : '–',
      lapsleft: laps ? Math.max(0, laps - most) : '–',
      lapstotal: laps || '–',
      racedistance: S.eng.distance ? Ds.text(S.eng.distance.distance, distUnit(S, {})) : '–',
      leader: lead && lead.car ? esc(lead.car.driverName) : '–',
      flag:
        st === 'red'
          ? 'Red flag'
          : st === 'yellow'
            ? S.eng.safetyCar
              ? 'Safety Car'
              : 'Yellow flag'
            : (flagText as Record<string, string>)[st] || '',
      heat: S.heat ? esc(heatLabel(S.heat)) : '',
      track: esc((S.track && S.track.name) || ''),
      session: esc(S.setup.name || ''),
      type: esc(
        sessionLabel[
          (S.setup.solo && 'solo') ||
            S.setup.ofType ||
            (S.setup.sessionType === 'race' && S.setup.raceBy === 'time' ? 'timed' : S.setup.sessionType)
        ] || ''
      ), // (1.62.0: a Race limited by a time is a Timed race, as the race screen says)
      sessionrecord: rec(sr),
      sessionrecordby: by(sr),
      trackrecord: rec(tr),
      trackrecordby: by(tr),
      yellowtarget: S.eng.yellow && S.eng.yellow.target > 0 ? E.fmtTime(S.eng.yellow.target) : '',
      ...OXR.raceVars(S.eng), // (SlotForge Grid: the oXigen race rules)
      ...GV.raceVars(S.eng, t), // (SlotForge Grid, phase 7: the ghost car and the pace car)
      ...Ww.raceVars(S.eng, t)
    };
  }

  // Total Time (1.63.0): how long the car has been racing, in milliseconds: { heat: in this race or heat, all: in all heats so far }, with the time penalties and the corrections of the review (penalties)
  // or without. t: the moment to read it at. The heats that are done come with the heat info (before: [[participant, ms with penalties, ms without]], see the engine's spentBy). Once the last heat is
  // recorded, or the event was stopped after a heat, the engine on the screen is that heat and it is in those figures already, so it is not added a second time. A race that is not a heat race has no heats before it.
  function totalTimes(c: SF.Car, S: SF.TimingFrame, t: number, penalties: boolean) {
    const E_ = S.eng,
      h = S.heat,
      now = E_.spentOf ? E_.spentOf(c, t, penalties) : NaN;
    const mine =
        h && Array.isArray(h.before) && c.participant !== undefined
          ? h.before.find((x: (string | number)[] | number[]) => x && x[0] === c.participant)
          : null,
      prior = mine ? Number(penalties ? mine[1] : mine[2]) || 0 : 0;
    const recorded = !!h && !!mine && (S.phase === 'finished' || h.idx >= (h.total || h.count || 0));
    return { heat: now, all: recorded ? prior : prior + now };
  }
  // ---------- 1.67.0: a leaderboard that counts over all heats ----------
  // The leaderboard setting "Count over: All heats so far" draws every participant of a heat race, in the order of the overall result, from a state of its own: the real state, with the cars
  // replaced by "overall cars" (virtual: true). An overall car holds who the participant is (S.roster), what the heats that are done left behind (S.prior: laps, points, best lap, metres and the lap
  // times that count) and the car that is racing now (real; none for a driver who is not on track): its laps are the lap times that count in all heats, its best lap the best of all heats, so the
  // widgets that show a lap time, the average or the median work as they are. What cannot be added up (the lap that runs, fuel, tyres, penalties...) is the real car's, a dash for a driver who is not racing.
  const OVER_FIELDS = new Set([
    'classname',
    'classposition',
    'classgap',
    'classpoints',
    'classbest',
    'position',
    'gap',
    'name',
    'nickname',
    'callsign',
    'avatar',
    'driverflag',
    'carname',
    'carpicture',
    'makelogo',
    'teamname',
    'teampicture',
    'lanecolor',
    'carid',
    'bestlap',
    'avglap',
    'medlap',
    'lastlap',
    'recordlap'
  ]); // (from the fields of the overall car)
  const finiteMin = (a: number | null | undefined, b: number | null | undefined) => {
    const x = Number.isFinite(a) ? a! : Infinity,
      y = Number.isFinite(b) ? b! : Infinity,
      m = Math.min(x, y);
    return m === Infinity ? null : m;
  };
  function overallState(S: SF.TimingFrame): SF.TimingFrame | null {
    if (S.__over !== undefined) return S.__over;
    const se = S.season && Array.isArray(S.season.order) && S.season.order.length ? S.season : null,
      h = se || S.heat,
      ro = S.roster,
      pr = Array.isArray(S.prior) ? S.prior : [],
      pa = Array.isArray(S.past) ? S.past : []; // (1.68.0: in a race of a championship the order is that of the standings of the championship, if the race ended now)
    let res = null;
    if (h && Array.isArray(h.order) && h.order.length && Array.isArray(ro) && ro.length) {
      const kind = h.ovBy || 'laps',
        lead = h.order[0] ? h.order[0][1] : null,
        real = new Map(S.eng.cars.map((c: SF.Car) => [c.participant, c])),
        cars = new Map();
      // once the last heat is recorded (or the event was stopped after a heat) the engine on the screen is that heat and its laps are in what the heats left behind already: they are not counted a second time (1.68.0; 1.67.0 counted them twice)
      const recorded = !!S.heat && S.phase === 'finished';
      const gapOf = (score: number) => {
        // how far behind the leader of the overall result, in what the result counts
        if (!Number.isFinite(score) || !Number.isFinite(lead)) return '';
        const d = kind === 'time' ? score - lead! : lead! - score;
        if (!(d > 1e-9)) return '';
        return kind === 'time'
          ? '+' + E.fmtTime(d)
          : kind === 'points'
            ? '−' + Math.round(d * 100) / 100
            : kind === 'distance'
              ? '+' + Ds.text(d, S.distUnit === 'ft' ? 'ft' : 'm')
              : '+' + d + (d === 1 ? ' lap' : ' laps');
      };
      const rows = h.order.map(([p, score]: [number, number], i: number) => {
        const id = ro[p] || {},
          rc = real.get(p) || null,
          rl = rc && !recorded ? rc : null,
          pri = pr.find((x: SF.TimingPriorEntry) => x && x.p === p) || null,
          pst = pa.find((x: SF.TimingPriorEntry) => x && x.p === p) || null,
          pv = (pst && Array.isArray(pst.valid) ? pst.valid : []).concat(pri && Array.isArray(pri.valid) ? pri.valid : []),
          k = pv.length,
          shift = (a: number[] | undefined) => (Array.isArray(a) ? a.map(n => n + k) : []); // (the lap times of the earlier rounds, then those of the earlier heats)
        const vc = {
          raceClass: id.raceClass || '',
          virtual: true,
          real: rc,
          participant: p,
          lane: rc ? rc.lane : 1000 + p,
          prior: pri,
          past: pst,
          driverId: id.driverId || '',
          carId: id.carId || '',
          driverName: id.driverName || '',
          nickname: id.nickname || '',
          callsign: id.callsign || '',
          flag: id.flag || '',
          avatar: id.avatar || '',
          carName: id.carName || '',
          carPicture: id.carPicture || '',
          carMake: id.carMake || '',
          makeLogo: id.makeLogo || '',
          carScale: id.carScale || '',
          teamId: id.teamId || '',
          teamName: id.teamName || '',
          teamPicture: id.teamPicture || '',
          asTeam: !!id.asTeam,
          recorded,
          laps: pv.concat(rl ? rl.laps : []),
          bad: pv.map(() => false).concat(rl ? rl.bad || [] : []),
          invalid: rl ? shift(rl.invalid) : [],
          removed: rl ? shift(rl.removed) : [],
          pitLaps: rl ? shift(rl.pitLaps) : [],
          best: finiteMin(finiteMin(pst && pst.best, pri && pri.best), rl && rl.best),
          lapsAll:
            (pst ? Number(pst.laps) || 0 : 0) +
            (pri ? Number(pri.laps) || 0 : 0) +
            (rl ? (S.eng.lapsOf ? S.eng.lapsOf(rl) : rl.laps.length) : 0),
          retired: !!(rc && rc.retired),
          dq: !!(rc && rc.dq),
          outOfFuel: !!(rc && rc.outOfFuel),
          blockAt: rc ? rc.blockAt : null,
          pending: rc ? rc.pending : []
        };
        cars.set(vc.lane, vc);
        return {
          ...(S.season?.classRows || S.heat?.classRows || []).find((x: SF.TimingClassRow) => x.participant === p),
          pos: i + 1,
          index: i,
          car: vc,
          gap: i === 0 ? '' : gapOf(score)
        };
      });
      rows.forEach(r => {
        if (!r.raceClass) return;
        const best = rows.filter(x => x.raceClass === r.raceClass && Number.isFinite(x.car.best)).map(x => x.car.best!);
        r.classBest = best.length ? Math.min(...best) : null;
      });
      res = Object.assign(Object.create(S), {
        base: S,
        over: true,
        standings: () => rows,
        carByLane: (lane: number) => cars.get(lane) || null,
        rowOf: (c: SF.TimingCar | null | undefined) => (c && c.virtual ? rows.find(x => x.car === c) : S.rowOf(c))
      });
    }
    try {
      Object.defineProperty(S, '__over', { value: res, enumerable: false, configurable: true, writable: true });
    } catch (e) {
      /* (a state that cannot be written to is made again at every look) */
    }
    return res;
  }
  // the time a participant has raced in all heats so far (and in this one): { heat, all }, the same as totalTimes; a driver who is not racing now has only the heats that are done
  function overallTotals(c: SF.TimingCar, S0: SF.TimingFrame, t: number, penalties: boolean) {
    const add = c.past ? Number(penalties ? c.past.t0 : c.past.t1) || 0 : 0; // (1.68.0: the time of the earlier rounds of the championship)
    if (c.real) {
      const v = totalTimes(c.real, S0, t, penalties);
      return { heat: v.heat, all: Number.isFinite(v.all) ? v.all + add : v.all };
    }
    const h = S0.heat,
      mine = h && Array.isArray(h.before) ? h.before.find((x: number[]) => x && x[0] === c.participant) : null,
      v = mine ? Number(penalties ? mine[1] : mine[2]) : NaN;
    return { heat: NaN, all: Number.isFinite(v) ? v + add : add > 0 ? add : NaN };
  }
  // the championship points of a participant as the widget shows them: the heats that are done, and what the place of the car in the race that is racing now is worth
  function overallPoints(c: SF.TimingCar, S0: SF.TimingFrame, live?: boolean) {
    if (S0.season && Array.isArray(S0.season.pts)) {
      // (1.68.0: a race of a championship: the points of the championship, with this race counted as if it ended now; without the live part: before this race)
      const x = S0.season.pts.find((q: number[]) => q && q[0] === c.participant),
        v = x ? x[live === false ? 2 : 1] : null;
      return Number.isFinite(v) ? v : null;
    }
    const ch = S0.champ;
    if (!ch || !ch.on) return null;
    let pts = ch.done.get(c.asTeam ? c.teamId : c.driverId) || 0;
    if (
      live !== false &&
      (c.real || !c.virtual) &&
      ['running', 'paused', 'review'].includes(S0.phase) &&
      S0.eng.cars.some((x: SF.Car) => x.laps.length)
    )
      pts += ch.list[(S0.rowOf(c.real || c)!.physicalPos || S0.rowOf(c.real || c)!.pos) - 1] || 0; // (2.4.0 review: the place without a virtual rival, as the Champ Points widget)
    return pts;
  }
  // what a widget of an overall car shows; null: it is made from the fields of the car, as for any car
  function overallContent(
    w: SF.TimingWidget,
    type: string,
    opt: SF.WidgetOptions,
    c: SF.TimingCar,
    S: SF.TimingFrame,
    t: number
  ): SF.TimingContent | null {
    const S0 = S.base || S;
    if (OVER_FIELDS.has(type)) return null;
    switch (type) {
      case 'lap':
        return { html: String(c.lapsAll) }; // (the laps driven in all heats so far)
      case 'totaltime':
        return {
          html: Wd.totalTimeHtml(overallTotals(c, S0, t, Wd.ttPenalties(opt)), Wd.ttScope(opt) === 'heat' ? { ...opt, scope: 'all' } : opt)
        }; // (in this board a total is a total: "this race or heat" counts as all heats; "both" shows both)
      case 'champpoints': {
        const v = overallPoints(c, S0, opt.live);
        return { html: v === null ? '–' : String(v) };
      }
      case 'distance': {
        const pri = c.prior,
          pst = c.past,
          cur = c.real && !c.recorded ? distLook(S0, c.real, Ds.smoothOn(opt)).driven : 0;
        if ((pri && !Number.isFinite(pri.dist)) || (pst && !Number.isFinite(pst.dist)) || cur === null || (!pri && !pst && !c.real))
          return { html: '–' }; // (a heat or a round without metres: the total cannot be added up)
        return { html: esc(Ds.text((pri ? pri.dist! : 0) + (pst ? pst.dist! : 0) + cur, distUnit(S0, opt), opt.decimals)) };
      }
      default:
        return c.real ? widgetContent({ ...w, lane: c.real.lane }, S0) : { html: '–' }; // (the car that is racing now; a driver who is not on track has nothing)
    }
  }

  // The value a leaderboard is ordered by (see boardorder.js), as a number (or the name as text); null when the car has none yet: no lap, or the race has no such rule.
  // Times are in milliseconds. t: the moment the values are read at.
  function orderValue(key: string, c: SF.TimingCar, S: SF.TimingFrame, t: number): number | string | null | undefined {
    if (c.virtualRival && !['best', 'last', 'avg', 'median', 'laps', 'totaltime', 'totaltimeall', 'name'].includes(key)) return null;
    if (c.virtual) {
      // (1.67.0, a leaderboard that counts over all heats: the values of the overall car; what cannot be added up is the real car's)
      const S0 = S.base || S;
      switch (key) {
        case 'laps':
          return c.lapsAll;
        case 'totaltime':
        case 'totaltimeall': {
          if (c.real && (!c.real.done || c.real.retired || c.real.dq)) return null;
          const v = overallTotals(c, S0, t, true).all;
          return Number.isFinite(v) ? v : null;
        }
        case 'champ':
          return overallPoints(c, S0);
        case 'best':
        case 'last':
        case 'avg':
        case 'median':
        case 'record':
        case 'name':
          break;
        case 'lane':
          return c.real ? c.real.lane : null;
        default:
          return c.real ? orderValue(key, c.real, S0, t) : null;
      }
    }
    const E_ = S.eng,
      i = E_.cars.indexOf(c),
      n = c.laps.length,
      P = E_.penalty,
      F = E_.fuel,
      ch = S.champ;
    const good = () => lapStats(S, c).laps; // (the average and the median are those of the saved result: without the laps with a pit stop)
    switch (key) {
      case 'best':
        return c.best === null || c.best === undefined ? null : c.best;
      case 'last':
        return n ? c.laps[n - 1] : null;
      case 'avg':
        return good().length ? lapStats(S, c).mean : null;
      case 'median':
        return good().length ? lapStats(S, c).median : null;
      case 'record': {
        const b = S.personalBest(c.driverId);
        return Number.isFinite(b) ? b : null;
      }
      case 'laps':
        return n;
      case 'totaltime':
      case 'totaltimeall': {
        // (1.63.0) the shortest time is the best; a car that is still racing, or is out of the race, has none yet and stays below the cars that finished
        if (!c.done || c.retired || c.dq) return null;
        const v = totalTimes(c, S, t, true)[key === 'totaltime' ? 'heat' : 'all'];
        return Number.isFinite(v) ? v : null;
      }
      case 'speed': {
        // the speed of the last lap, as the Speed widget shows it by default (scaled)
        const track: Partial<SF.Track> = S.track || {},
          base = n ? Sp.kmh(Sp.laneLength(track, c.lane), c.laps[n - 1]) : null,
          f = Sp.scaleFactor(c.carScale) || Sp.scaleFactor(track.scale);
        return base === null || !f ? null : base * f;
      }
      case 'champ': {
        // the championship points of the heat race, as the widget shows them (with the points of the place the car is in while the race runs)
        if (!(ch && ch.on)) return null;
        let v = ch.done.get(c.asTeam ? c.teamId : c.driverId) || 0;
        if (['running', 'paused', 'review'].includes(S.phase) && E_.cars.some((x: SF.Car) => x.laps.length))
          v += ch.list[(S.rowOf(c)!.physicalPos || S.rowOf(c)!.pos) - 1] || 0;
        return v;
      }
      case 'penpoints':
        return P && P.on ? (c.dq ? Infinity : c.points) : null; // (a disqualified car is the worst there is)
      case 'pentime':
        return P && P.on ? E_.penMs(c) : null;
      case 'damage': {
        const d = damageLook(S, c, t);
        return d ? d.points : null;
      }
      case 'pits':
        return c.pits ? c.pits.length : 0;
      case 'fuel':
        return F && F.on && i >= 0 ? E_.fuelOf(i, t) : null;
      case 'lane':
        return c.lane;
      case 'name':
        return c.driverName || '';
      default:
        return null;
    }
  }
  // the standings of a leaderboard in the order it asks for (opt.orderBy, opt.orderDir); the standings themselves when it follows the race
  function ordered(list: SF.TimingRow[], opt: SF.WidgetOptions, S: SF.TimingFrame) {
    if (!Bo.isOrdered(opt)) return list;
    const t = S.eng.endAt && S.eng.status === 'finished' ? S.eng.endAt : S.now,
      key = Bo.keyOf(opt);
    return Bo.order(list, opt, (x: SF.TimingRow | null | undefined) => (x && x.car ? orderValue(key, x.car, S, t) : null));
  }

  const stateOf = (S: SF.TimingFrame) =>
    S.phase === 'countdown'
      ? 'countdown'
      : S.eng.flag === 'red'
        ? 'red'
        : S.eng.flag === 'yellow'
          ? 'yellow'
          : S.phase === 'review'
            ? 'finished'
            : S.phase; // the state of the race for the flag and lights widgets; a start (or restart) countdown comes first

  // the flag to show: always a flag, never the countdown. Before the start (and during its countdown) Ready; during a restart after a red flag the red flag stays up until lights out.
  const flagStateOf = (S: SF.TimingFrame) =>
    S.eng.flag === 'red'
      ? 'red'
      : S.eng.flag === 'yellow'
        ? 'yellow'
        : S.phase === 'countdown'
          ? 'ready'
          : S.phase === 'review'
            ? 'finished'
            : S.phase;

  // S: { eng, now, phase, lights, setup, heat: {idx, count} | null, carByLane(lane), rowOf(car), flashOf(car), personalBest(driverId) }
  // The Token Clock turns amber in its warning; and when a lane's time is up, everything on that lane turns the "time is up" colour (it wins over the widget's own
  // background and the lane colours), with text that can be read on it. S.tokens: the token clocks (see tokens.js), only in a Time Token Session.
  // What a car has to have repaired, for the All-in-One cards: its damage (as the Repair Timer says it, the urgency by the colour it gives) or
  // its failure, the more urgent of the two. null: neither system is on; no tone: nothing to repair.
  function repairOf(w: SF.TimingWidget, S: SF.TimingFrame, c: SF.Car, t: number) {
    const found: { tone: string; clock: string; when: string; why: string }[] = [],
      damage = !!S.eng.systemEnabled?.('damage'),
      f = failureLook(S, c, t);
    if (!damage && !f) return null;
    if (damage) {
      const part = (show: string) =>
          widgetContent({ ...w, type: 'repairtimer', opt: { show, standColor: '#00aa01', soonColor: '#00aa02', dueColor: '#00aa03' } }, S),
        now = part('text'),
        tone = ({ '#00aa01': 'ok', '#00aa02': 'warn', '#00aa03': 'bad' } as Record<string, string>)[now.bg || ''] || '';
      // (SlotForge Grid: the device holds the car until its work is done: no clock)
      if (tone)
        found.push({
          tone,
          clock: part('clock').html || (tone === 'ok' ? 'Held' : ''),
          when: String(now.html).split(' · ')[0],
          why: 'repair'
        });
    }
    if (f && f.active && !f.out) {
      const standing = f.standLeft !== null,
        late = f.lapsLeft !== null && f.lapsLeft < 0;
      found.push({
        tone: standing ? 'ok' : late || f.tone === 'red' || f.tone === 'out' ? 'bad' : 'warn',
        clock: standing ? Dm.secClock(f.standLeft) : f.action === 'repair' && f.seconds > 0 ? Dm.secClock(f.seconds * 1000) : '',
        when: Fl.whenText(f, f.lapsLeft),
        why: f.action === 'repair' ? 'repair' : 'failure'
      });
    }
    const rank = ['ok', 'warn', 'bad'];
    return found.sort((a, b) => rank.indexOf(b.tone) - rank.indexOf(a.tone))[0] || { tone: '', clock: '', when: '', why: '' };
  }
  function allInOneContent(w: SF.TimingWidget, S: SF.TimingFrame, c: SF.Car | null, opt: SF.WidgetOptions, t: number): SF.TimingContent {
    const part = (type: string, options: SF.WidgetOptions = {}) => widgetContent({ ...w, type, opt: options }, S).html;
    const vars = raceVars(S, t),
      o = Aio.clean(opt),
      row = c ? S.rowOf(c) : null;
    let points = null;
    if (c) {
      if (S.season && Array.isArray(S.season.pts)) {
        const p = S.season.pts.find((x: number[]) => x[0] === c.participant);
        points = p && Number.isFinite(p[1]) ? p[1] : null;
      } else if (S.champ?.on) points = part('champpoints');
    }
    const max = timeLimitOf(S.setup),
      laps = raceLaps(S),
      finished = S.phase === 'finished';
    if (w.type === 'aiorace') {
      // (2026-12) the race board: the flag (and the race's moments), the countdown, the leader and the gap to P2, the fastest lap, every car on
      // the progress line
      const st = flagStateOf(S),
        rows = S.standings(),
        lead = rows[0]?.car || null,
        second = rows[1] || null,
        lapsOf = (x: SF.Car) => (S.eng.lapsOf ? S.eng.lapsOf(x) : x.laps.length),
        leadLaps = lead ? lapsOf(lead) : 0,
        elapsed = S.eng.elapsed(t),
        race = S.eng.type === 'race',
        // (a race, also one by time: a winner; practice and qualifying: the fastest)
        competitive = S.eng.type !== 'practice' && S.eng.type !== 'qualifying';
      // (the lead over P2: the laps when P2 is a lap or more down, else its time gap; nothing when P2 is out or disqualified)
      const leadByOf = (r: { car: SF.Car; gap?: string }) => {
        const down = race ? gapsOf(S)[S.eng.cars.indexOf(r.car)]?.down || 0 : 0;
        if (down > 0) return `${down} ${down === 1 ? 'lap' : 'laps'}`;
        const g = String(r.gap || '');
        return /^\+/.test(g) ? g.slice(1) : '';
      };
      // (practice and qualifying rank by best lap: the dots go by the most laps driven, not by the leader's)
      const topLaps = race ? leadLaps : S.eng.cars.reduce((n: number, x: SF.Car) => (x.virtual ? n : Math.max(n, lapsOf(x))), 0);
      const finalLap = race && st === 'running' && laps.total > 0 && leadLaps === laps.total - 1;
      const moment =
        st === 'red'
          ? 'red'
          : st === 'yellow'
            ? 'yellow'
            : st === 'finished' || st === 'between' || (competitive && !!lead?.done)
              ? 'chequered'
              : st === 'ready' || st === 'countdown'
                ? 'ready'
                : st === 'paused'
                  ? 'paused'
                  : finalLap
                    ? 'final'
                    : 'green';
      const share = laps.total > 0 ? leadLaps / laps.total : max ? Math.min(1, elapsed / max) : null; // (timeLimitOf: milliseconds)
      const cars =
        share === null
          ? []
          : S.eng.cars
              .filter((x: SF.Car) => !x.virtual)
              .map((x: SF.Car) => ({
                colour: root.Frame?.laneColour?.({ lane: x.lane }, S.layout) || '',
                at: Math.max(
                  0,
                  Math.min(1, laps.total > 0 ? lapsOf(x) / (limitFor(S, x) || laps.total) : topLaps ? (share * lapsOf(x)) / topLaps : 0)
                ), // (a lane's own limit: a Distance Race)
                lead: x === lead
              }));
      const sr = S.sessionRecord ? S.sessionRecord() : null;
      const model = Aio.read(w.type, null, S, {
        moment,
        safetyCar: !!S.eng.safetyCar,
        finished: moment === 'chequered',
        competitive,
        session: vars.session,
        track: vars.track,
        type: vars.type,
        heat: vars.heat,
        weather: S.eng.systemEnabled?.('weather') ? vars.weather : '',
        clock: vars.clock,
        countdown: !race
          ? max
            ? { value: vars.timeleft, label: 'time left' }
            : { value: vars.clock, label: 'session time', clock: false }
          : moment === 'chequered' && competitive
            ? { value: laps.total ? String(laps.total) : String(leadLaps), label: 'laps raced' }
            : laps.total
              ? { value: String(vars.lapsleft), label: Number(vars.lapsleft) === 1 ? 'lap to go' : 'laps to go' }
              : max
                ? { value: vars.timeleft, label: 'time left' }
                : { value: vars.clock, label: 'race time', clock: false },
        leader: lead ? lead.driverName || '—' : '',
        leaderLane: lead ? lead.lane + 1 : null,
        leaderColour: lead ? root.Frame?.laneColour?.({ lane: lead.lane }, S.layout) || '' : '',
        leaderAvatar: lead && o.avatar !== false ? widgetContent({ ...w, type: 'avatar', lane: lead.lane, opt: {} }, S).html : '',
        leadBy: lead && second && leadLaps ? leadByOf(second) : '',
        fastest: sr && Number.isFinite(sr.time) ? { time: E.fmtTime(sr.time), name: sr.name || '' } : null,
        progress: share === null ? null : { at: Math.max(0, Math.min(1, share)), cars }
      });
      return { html: Aio.html(w.type, model, opt) };
    }
    // (1.1.2) the car's roundel (cars.ts), in the layout's colour of the car: the sector cards name cars by it
    const roundelOf = (x: SF.Car) => CarsM.roundel(x.lane, (S.laneColorsOf ? S.laneColorsOf(x.lane)?.bg : '') || '');
    if (w.type === 'aiosectortower') {
      // (1.1.2) every car in race order, with its place and roundel (the ghost and the pace car have no sector times: left out)
      const ranked = S.eng.cars
        .filter((x: SF.Car) => !x.virtual && S.rowOf(x))
        .sort((x: SF.Car, y: SF.Car) => (S.rowOf(x)!.pos || 99) - (S.rowOf(y)!.pos || 99));
      const model = Aio.read(w.type, null, S, {
        cars: ranked,
        positions: ranked.map((x: SF.Car) => S.rowOf(x)!.pos ?? null),
        roundels: ranked.map(roundelOf)
      });
      return { html: Aio.html(w.type, model, opt) };
    }
    if (w.type === 'aiohead') {
      // (the two cars: those in a place and the one behind it, or two lanes; their pictures and lane colours)
      const ranked = S.eng.cars
        .filter((x: SF.Car) => !x.virtual && S.rowOf(x))
        .sort((x: SF.Car, y: SF.Car) => (S.rowOf(x)!.pos || 99) - (S.rowOf(y)!.pos || 99));
      const at = { p1: 0, p2: 1, p3: 2 }[o.pair as 'p1' | 'p2' | 'p3'];
      const pair =
        o.pair === 'lanes'
          ? [S.carByLane(o.laneA - 1) || null, S.carByLane(o.laneB - 1) || null]
          : [ranked[at!] || null, ranked[at! + 1] || null];
      const model = Aio.read(w.type, null, S, {
        pair,
        label: o.pair === 'lanes' ? `Car ${o.laneA} v car ${o.laneB}` : `Head to head · for P${at! + 1}`,
        limit: pair[0] ? limitFor(S, pair[0]) : 0,
        avatars: pair.map(x => (x && o.avatar ? widgetContent({ ...w, type: 'avatar', lane: x.lane, opt: {} }, S).html : '')),
        colours: pair.map(x => (x ? root.Frame?.laneColour?.({ lane: x.lane }, S.layout) || '' : '')),
        // (the laps a car is down on the leader, as the gaps count them: the leader that has just crossed the line has not lapped the car behind)
        downOf: (x: SF.Car) => gapsOf(S)[S.eng.cars.indexOf(x)]?.down || 0
      });
      return { html: Aio.html(w.type, model, opt) };
    }
    const keys: string[] = Aio.keysOf(w.type, opt);
    const model = Aio.read(w.type, c, S, {
      keys,
      position: row?.pos,
      roundel: c && ['aiosectors', 'aiobestsectors'].includes(w.type) ? roundelOf(c) : '',
      limit: c ? limitFor(S, c) : 0,
      timeLeft: max ? vars.timeleft : '',
      repair: c && keys.includes('repair') ? repairOf(w, S, c, t) : null,
      avatarHtml: c && o.avatar && ['aiolane', 'aiodriver'].includes(w.type) ? part('avatar') : '',
      current: c ? part('laptime') : '—',
      gap: c ? (row?.pos === 1 ? 'Leader' : esc(gapText(S, c, {})) || '—') : '—',
      ahead: c ? (row?.pos === 1 ? 'Leader' : esc(Stw.read('gapnext', c, S).value)) : '—',
      total: c && keys.includes('total') ? part('totaltime', { scope: 'heat', penalties: true }) : '—',
      points,
      final: finished,
      session: vars.session,
      track: vars.track,
      clock: vars.clock,
      remainingLabel: max ? 'Time remaining' : laps.total ? 'Laps remaining' : 'Session',
      remaining: max ? vars.timeleft : laps.total ? vars.lapsleft : vars.type,
      flag: vars.flag,
      weather: S.eng.systemEnabled?.('weather') ? vars.weather : 'Off',
      leader: vars.leader
    });
    return { html: Aio.html(w.type, model, opt) };
  }
  // (a widget on a page: it has a width of its own; a cell of a row design, a part of a widget and the grids do not count)
  const isPlaced = (w: SF.TimingWidget) => Number.isFinite((w as SF.Widget).w) && !(w as { rowCell?: boolean }).rowCell;
  // (2026-12, the widget review) the widgets drawn as cells (widgetcards.ts): only a placed widget, which has a width of its own; a cell of a row
  // design, a part of a Widget Studio widget and the grids keep the plain text. null: this widget is not one of them, or has nothing to lay out.
  function cardContent(w: SF.TimingWidget, S: SF.TimingFrame, plain: SF.TimingContent): string | null {
    const C = Cards();
    if (!C || !isPlaced(w)) return null;
    const type = w.type,
      d = Wd.def(type),
      opt = Wd.resolveOpt(w, S.imageSets, S.clubLogo),
      c = d?.perLane ? S.carByLane(w.lane) : null;
    if (d?.perLane && (!c || c.virtual || c.virtualRival)) return null;
    const t = S.eng.endAt && S.eng.status === 'finished' ? S.eng.endAt : S.now,
      off = (w as SF.Widget).showTitle === false,
      title = off || d?.button ? '' : String((w as SF.Widget).title || '').trim(),
      h = {
        contrast,
        mmss,
        raceLaps,
        timeLimit: timeLimitOf,
        swapLook,
        rosterName,
        laneColour: (lane: number) => root.Frame?.laneColour?.({ lane }, S.layout) || F?.laneColour?.({ lane }, S.layout) || '',
        figure: (r: SF.HeatLiteRow) => Wd.hlFigure(r, S.heat?.by || 'laps'),
        clockSecs: Wd.clockSecs
      };
    return C.titled(title, off, () => {
      switch (type) {
        case 'start':
        case 'pause':
        case 'stop':
        case 'yellow':
        case 'red':
          return C.button(type, plain.html, { on: !!plain.bg, resume: type === 'pause' && S.phase === 'paused' });
        case 'racelaps': {
          const { total, most, cur } = raceLaps(S);
          if (Wd.lapCountOf(opt) === 'down') return total ? C.raceLaps(Math.max(0, total - most), 0, 'Laps to go') : null;
          return C.raceLaps(total ? Math.min(cur, total) : cur, total && Wd.lapTotalOn(opt) ? total : 0, 'Race laps');
        }
        case 'info':
          return C.info(S, t, h);
        case 'enduroclock':
          return C.enduro(S, opt, t, h);
        case 'rcbanner': {
          const m = /^<span class="rcb rcb-(\w+)"><b>(.*?)<\/b>(?:<span>(.*?)<\/span>)?<\/span>$/.exec(plain.html);
          return m ? C.banner(m[1], m[2], m[3] || '') : null;
        }
        case 'safetycartarget':
          return C.safetyTarget(Stw.read(type, c!, S), opt.details !== false);
        case 'heatlist':
          return S.heat
            ? C.heatList(
                S.heat,
                S.phase,
                {
                  show: Wd.hlOn(opt, 'show'),
                  detail: Wd.hlOn(opt, 'detail'),
                  nums: Wd.hlOn(opt, 'lanes') !== false,
                  figures: Wd.hlOn(opt, 'figures') !== false
                },
                h
              )
            : null;
        case 'nextheat':
          return S.heat
            ? C.nextHeat(
                S.heat,
                S.phase,
                {
                  many: Math.max(1, Math.min(3, Math.floor(Number(Wd.nhOn(opt, 'howmany'))) || 1)),
                  title: Wd.nhOn(opt, 'title') !== false,
                  nums: Wd.nhOn(opt, 'lanes') !== false,
                  line: Wd.nhOn(opt, 'layout') === 'line',
                  countdown: Wd.nhOn(opt, 'countdown') !== false
                },
                h
              )
            : null;
        case 'trackrecord': {
          const r = S.trackRecord!();
          return r && Number.isFinite(r.time)
            ? C.record(E.fmtTime(r.time), opt.showName !== false ? r.name || '' : '', 'Track record')
            : null;
        }
        case 'stints':
          return C.stints(S, opt, t, h);
        case 'damage': {
          const x = damageLook(S, c!, t);
          return C.damage(x, x ? damageName(x) : '', opt, h);
        }
        case 'repairtimer':
          // (SlotForge Grid, race systems DP5: the device may hold the car in the pit lane for its work)
          return C.repair(damageLook(S, c!, t), opt, h, typeof PenaltyRules !== 'undefined' ? PenaltyRules.holdView(c, t) : null);
        case 'carfailure':
          return C.failure(failureLook(S, c!, t), opt, h);
        case 'bop':
          return C.balance(c!.bop || 0, opt, h);
        case 'pace':
          return S.eng.pushSave && S.eng.psInfo ? C.pace(S.eng.psInfo(c!), S.eng.pushSave, opt, h) : null;
        case 'classname':
        case 'classposition':
          return C.raceClass(type, S.rowOf(c!) || c, h);
        case 'leaderboard':
          return plain.rows
            ? C.leaderboard(plain.rows, Wd.leaderCols(plain.boardOpt || opt, plain.rows), {
                head: opt.colHead !== false,
                cell: (r: SF.LeaderboardRow, k: string) => Wd.leaderCell(r, k, String(opt.driverBy || 'name')),
                contrast
              })
            : null;
      }
      return null;
    });
  }
  const designValueFrames = new WeakMap();
  function content(w: SF.TimingWidget, S: SF.TimingFrame) {
    let out = widgetContent(w, S);
    const d = Wd.def(w.type);
    const card = cardContent(w, S, out);
    // (a card shows its state in its own cells: the widget keeps its own colour)
    if (card !== null) out = { html: card, ...(out.button ? { button: true, disabled: out.disabled } : {}) };
    if (w.designRules?.length) {
      const design = typeof module !== 'undefined' ? require!('./widgetdesign.js') : root.WidgetDesign;
      const car = d?.perLane ? S.carByLane(w.lane) : null;
      let cache = S[FRAME] ? designValueFrames.get(S) : null;
      if (!cache) {
        cache = new Map();
        if (S[FRAME]) designValueFrames.set(S, cache);
      }
      let values = cache.get(car);
      if (!values) {
        values = composeValues(S, car, S.eng.endAt && S.eng.status === 'finished' ? S.eng.endAt : S.now);
        values.pending = car && !car.virtualRival ? (car.pending || []).length : null;
        if (car && !car.dq && !car.retired && (S.eng.status === 'finished' || S.phase === 'finished' || S.phase === 'review'))
          values.driverstatus = 'Finished';
        if (S.phase === 'countdown') values.flag = 'Countdown';
        cache.set(car, values);
      }

      out = { ...out, designRule: design.evaluate(w.designRules, values) };
    }
    if (S.tokens && d && d.perLane && S.carByLane(w.lane) && S.tokens.stateOf(w.lane!, S.eng.elapsed(S.now)) === 'out')
      return { ...out, designRule: null, bg: S.tokens.outColor, color: contrast(S.tokens.outColor) };
    return out;
  }
  function composedContent(
    C: any, // any: widgetcompose.ts, read from the page by name
    composition: unknown,
    w: SF.TimingWidget,
    S: SF.TimingFrame,
    values: Record<string, unknown>,
    scope: string
  ) {
    const components: SF.WidgetComponentDescriptor[] = [];
    const html = C.render(composition, values, {
      scope,
      components,
      part: (n: SF.ComposeBlock) => themesModule()?.partLook(n, w, S.layout) || null,
      component: (n: { component: string; options?: SF.WidgetOptions }) => {
        const child = { ...w, type: n.component, opt: n.options };
        return n.component === 'racechart'
          ? { html: '', state: S, render: (size: { width: number; height: number }) => widgetContent({ ...child, chartSize: size }, S) }
          : widgetContent(child, S);
      }
    });
    return { html, components };
  }
  function widgetContent(w: SF.TimingWidget, S: SF.TimingFrame): SF.TimingContent {
    if (w.type === 'pluginlane' || w.type === 'pluginrace')
      return (
        (typeof module !== 'undefined' ? require!('./plugindisplay') : root.PluginDisplay)?.content(w, S) || { html: 'Plugin unavailable' }
      );
    // (1.1.3) a Sector Bar or Best Sectors set to follow the leader draws the leader's car
    const led = Aio.followLane(w, S);
    if (led !== null && led !== w.lane) return widgetContent({ ...w, lane: led }, S);
    const type = w.type,
      opt = Wd.resolveOpt(w, S.imageSets, S.clubLogo); // the widget's own settings, with a chosen picture set (or the club logo) filled in
    const perLane = !!(Wd.def(type) && Wd.def(type).perLane); // a widget that shows one lane's car
    // (c! below: the widgets of one lane that read their car always have one, the return after this line)
    const c = perLane ? S.carByLane(w.lane) : null;
    if (perLane && !c && !((type === 'teamname' || type === 'teampicture') && opt.team)) return { html: '' }; // (a widget that shows one chosen team needs no car)
    const t = S.eng.endAt && S.eng.status === 'finished' ? S.eng.endAt : S.now;
    if (['classname', 'classposition', 'classgap', 'classpoints', 'classbest'].includes(type)) {
      const M = typeof module !== 'undefined' ? require!('./multiclass.js') : root.MultiClass;
      const x = S.rowOf(c),
        values = {
          classname: x?.className || c?.className,
          classposition: x?.classPos,
          classgap: x?.classGap?.kind === 'leader' ? 'Leader' : M?.gapText(x?.classGap), // (short, as Gap to Leader: the title says the class)
          classpoints: S.over
            ? x?.classPoints
            : (S.season?.classRows?.find((r: SF.TimingClassRow) => r.participant === c!.participant)?.classPoints ?? x?.classPoints),
          classbest: Number.isFinite(x?.classBest) ? E.fmtTime(x!.classBest) : '—'
        };
      return { html: type === 'classname' && x?.className ? M.badge(x) : esc((values as Record<string, string | undefined>)[type] ?? '—') };
    }
    if (c?.virtualRival) {
      const row = S.rowOf(c),
        current = E.fmtTime(Math.max(0, S.eng.elapsed(t) - c.total));
      const values = {
        name: esc(c.driverName),
        nickname: esc(c.nickname || c.driverName),
        callsign: esc(c.callsign),
        carname: esc(c.carName),
        position: String(row?.pos ?? '—'),
        lane: c.lane >= 0 ? String(c.lane + 1) : 'Virtual',
        lap: String(c.laps.length),
        laptime: c.done ? '–' : current,
        bestlap: c.best === null ? '–' : E.fmtTime(c.best),
        get avglap() {
          const stats = lapStats(S, c);
          return stats.laps.length ? E.fmtTime(stats.mean) : '–';
        },
        get medlap() {
          const stats = lapStats(S, c);
          return stats.laps.length ? E.fmtTime(stats.median) : '–';
        },
        gap: esc(row?.gap || ''),
        totaltime: E.fmtTime(c.done ? c.total : S.eng.elapsed(t))
      };
      if (opt.composition && type === 'textlane') {
        const C = typeof module !== 'undefined' ? require!('./widgetcompose.js') : root.WidgetCompose;
        return composedContent(C, opt.composition, w, S, composeValues(S, c, t), 'lane');
      }
      if (Aio.TYPES.has(type)) {
        const model = Aio.read(type, c, S, {
          position: row?.pos,
          limit: S.eng.type === 'race' && !S.eng.cfg.distance ? Number(S.eng.cfg.laps) || 0 : 0,
          avatarHtml: c.avatar ? Wd.avatarHtml(c.avatar, opt) : esc(c.driverName!.slice(0, 1)),
          current: values.laptime,
          gap: row?.pos === 1 ? 'Leader' : values.gap || '–',
          ahead: '–',
          total: values.totaltime,
          points: null,
          keys: Aio.keysOf(type, opt),
          timeLeft: timeLimitOf(S.setup) ? raceVars(S, t).timeleft : '',
          final: S.phase === 'finished'
        });
        model.virtualRival = true;
        return { html: Aio.html(type, model, opt) };
      }
      if (type === 'avatar') return { html: c.avatar ? Wd.avatarHtml(c.avatar, opt) : esc(c.driverName!.slice(0, 1)) };
      if (type === 'gap') return { html: esc(gapText(S, c, opt)) };
      // Replays restart each heat; no cumulative rival heat total is recorded.
      if (type === 'totaltime') {
        const heat = c.done ? c.total : S.eng.elapsed(t);
        return { html: Wd.totalTimeHtml({ heat, all: S.heat ? NaN : heat }, opt) };
      }
      if (type === 'lastlap') {
        const count = Wd.clampInt(opt.lapsPerColumn, 1, 30, 1) * Wd.clampInt(opt.columns, 1, 6, 1),
          start = Math.max(0, c.laps.length - count);
        return {
          html: Wd.lapListHtml(
            c.laps
              .slice(start)
              .map((v: number, i: number) => ({ n: start + i + 1, t: E.fmtTime(v) }))
              .reverse(),
            opt.lapsPerColumn,
            opt.columns,
            opt.lapNumbers !== false,
            opt
          )
        };
      }
      if (type === 'textlane')
        return {
          // (2.4.0 review) the same text and words as a car on track: {lap} is the lap it is on, a word a rival has no value for is a dash
          html: Wd.fillText(opt.text ?? Wd.TEXT_LANE_DEFAULT, {
            ...Object.fromEntries(Wd.TEXT_LANE_VARS.map(([k]: string[]) => [k, '–'])),
            name: values.name,
            car: values.carname,
            lane: c.lane >= 0 ? String(c.lane + 1) : 'Virtual',
            position: values.position,
            laps: c.laps.length,
            lap: c.done ? c.laps.length : c.laps.length + 1,
            laptime: values.laptime,
            last: c.laps.length ? E.fmtTime(c.laps.at(-1)) : '–',
            best: values.bestlap,
            avg: values.avglap,
            median: values.medlap,
            gap: values.gap,
            nickname: values.nickname,
            callsign: values.callsign
          })
        };
      return { html: (values as Record<string, string>)[type] ?? '–' };
    }
    if (opt.composition && ['textlane', 'textrace'].includes(type)) {
      const C = typeof module !== 'undefined' ? require!('./widgetcompose.js') : root.WidgetCompose;
      if (C) return composedContent(C, opt.composition, w, S, composeValues(S, c, t), c ? 'lane' : 'race');
    }
    if (c && c.virtual) {
      const v = overallContent(w, type, opt, c, S, t);
      if (v) return v;
    } // (a leaderboard that counts over all heats, 1.67.0)
    if (Aio.TYPES.has(type)) return allInOneContent(w, S, c, opt, t);
    if (Pcw.TYPES.has(type)) return Pcw.content(type, S, opt);
    if (Stw.TYPES.has(type)) return { html: Stw.html(Stw.read(type, c, S, opt), opt) };
    if (type === 'racechart') return Cw.content(w, S);
    switch (type) {
      case 'tokenclock': {
        const K = S.tokens;
        if (!K) return { html: '–' };
        const T = S.eng.elapsed(t),
          st = K.stateOf(c!.lane, T),
          html = Tk.clockText(K.left(c!.lane, T));
        if (st === 'warning' && opt.warnColour !== false) return { html, bg: K.warnColor, color: contrast(K.warnColor) };
        if (st === 'idle') return { html, color: 'var(--muted)' }; // nothing bought on this lane: dimmed
        return { html };
      }
      case 'dlaplap':
      case 'dlaptime':
      case 'davglap':
      case 'dmedlap':
      case 'dbestlap':
      case 'drecordlap':
      case 'dpitstop':
      case 'dsessionrecord':
      case 'dtrackrecord': {
        // a Delta Timer: the ordinary widget, with the difference beside it (delta.js)
        const res = Dl.compute(type, opt, c, S, t),
          left = Dl.leftOf(type, opt, c, res);
        if (left) {
          // the left side shows the value it is compared with (another lane's, a record...): only the value, never the colours of that lane's flash
          const v = left.blank
            ? { html: '–' }
            : widgetContent(
                {
                  ...w,
                  type: left.type,
                  lane: left.car ? left.car.lane : w.lane,
                  opt: left.record ? { ...(w.opt || {}), showName: false } : w.opt
                },
                S
              );
          return { html: Dl.wrap(v.html, res, opt, left.blank ? '' : left.who) };
        }
        if (Dl.KINDS[type].steady) {
          // Lap to Lap Delta: the last lap that was set stays on the left for the whole lap (the Laptime widget runs a clock instead), in the colour of a personal best or a record for a moment
          const last = c!.laps.length ? c!.laps[c!.laps.length - 1] : null;
          return { html: Dl.wrap(Number.isFinite(last) ? E.fmtTime(last) : '–', res, opt) };
        }
        const base = widgetContent({ ...w, type: Dl.baseOf(type) }, S);
        return { ...base, html: Dl.wrap(base.html, res, opt) };
      }
      case 'lanecolor':
      case 'carid': {
        // (SlotForge Grid, phase 4) Car Identity: the car's number on its colour (renderer/cars.ts roundel), with the pattern from car 21. The
        // Lane Colour widget of an older layout is dropped from the widget list and shows the same.
        // (the colour: the layout's own for the car, else the app's car colours, the same as the race screen's)
        const lc = S.laneColorsOf ? S.laneColorsOf(c!.lane) : {};
        return { html: `<span class="carid">${CarsM.roundel(c!.lane, (lc && lc.bg) || '')}</span>` };
      }
      case 'nickname':
        return { html: esc(c!.nickname || c!.driverName) };
      case 'speed': {
        const track: Partial<SF.Track> = S.track || {},
          ms = !c!.laps.length
            ? null
            : opt.source === 'best'
              ? c!.best
              : opt.source === 'average'
                ? lapStats(S, c!).laps.length
                  ? lapStats(S, c!).mean
                  : null
                : c!.laps[c!.laps.length - 1];
        // (Scalextric Pro) the speed trap: the car's speed at the line, of the last lap, its fastest pass or the mean of them
        const trap = c!.trap,
          atLine = opt.mode === 'trap' || opt.mode === 'trapreal';
        const base = atLine
            ? trap && trap.n > 0
              ? (opt.source === 'best' ? trap.best : opt.source === 'average' ? trap.sum / trap.n : trap.last) * 3.6
              : null
            : Sp.kmh(Sp.laneLength(track, c!.lane), ms),
          scaled = opt.mode !== 'real' && opt.mode !== 'trapreal',
          f = scaled ? Sp.scaleFactor(c!.carScale) || Sp.scaleFactor(track.scale) : 1;
        if (base === null || !f) return { html: '–' };
        const v = Sp.toUnit(base * f, opt.unit);
        return { html: v.toFixed(scaled || atLine ? 0 : 1) + (opt.showUnit === false ? '' : opt.unit === 'mph' ? ' mph' : ' km/h') };
      }
      case 'carpicture':
        return { html: c!.carPicture ? Wd.avatarHtml(c!.carPicture, { frame: opt.frame, avatarMirror: !!opt.carMirror }) : '' }; // (the picture in its frame; 1.30.1: mirror flips it left to right inside the frame, as for the Avatar)
      case 'makelogo': {
        // (2026-12) the logo of the car make of the car (one for every car of the make: renderer/carmakers.ts); without one its name, or nothing
        const logo = c!.makeLogo,
          tone = opt.tone === 'light' || opt.tone === 'dark' ? ' mk-' + opt.tone : '';
        if (logo) return { html: `<span class="mklogo${tone}">${Wd.imageHtml(logo, opt.fit)}</span>` };
        return { html: opt.noLogo === 'none' || !c!.carMake ? '' : `<span class="mkname">${esc(c!.carMake)}</span>` };
      }
      // (1.1.2) the Sectors folder: a sector's latest time (of the lap being driven once the car has passed it, else of the last lap), a
      // sector's best; coloured with the Timing Colours
      case 'sector':
      case 'bestsector': {
        const Sec = (typeof module !== 'undefined' ? require!('./sectortimes.js') : root.SectorTimes) as typeof SectorTimesLib | undefined,
          v = Sec ? Sec.view(c!, S.eng.cars, t) : null;
        if (!v) {
          const none = Sec && !Sec.any(S.eng.cars) ? Sec.noneOn(S.eng.cfg?.device) : null;
          return { html: none ? `<span class="sec-none"><b>${none.short}</b></span>` : '–' }; // (a device without sectors says so, quietly)
        }
        const k = Wd.sectorOf(opt) - 1,
          now = v.now[k],
          x = type === 'bestsector' ? v.best[k] : now && now.ms != null && now.kind !== 'run' ? now : v.last?.[k];
        if (!x || x.ms == null) return { html: '–' };
        const colour = SEC_COLOUR[x.kind];
        return colour ? { html: E.fmtTime(x.ms), color: tcText(w, S, colour) } : { html: E.fmtTime(x.ms) };
      }
      case 'oxpush':
        return { html: OXR.pushHtml(S.eng, c, t) }; // (SlotForge Grid, O14: push-to-pass of the car)
      case 'kers':
        return { html: OXR.kersHtml(S.eng, c) }; // (KERS of the car: its charge, READY, BOOST)
      case 'raceextra':
        return { html: RX().cellHtml(opt.show, c!.rx) }; // (SlotForge Grid: fuel, tyre changes or off-tracks, raceextras.ts)
      case 'oxcar':
        return { html: OXR.carHtml(S.eng, c) }; // (SlotForge Grid: the INFO word, the pit limiter, a slow-down penalty)
      case 'ghostdelta':
        return { html: GV.deltaHtml(S.eng, c) }; // (SlotForge Grid, phase 7: You vs the ghost, ghostview.ts)
      case 'speedlimit':
        return { html: CCU().widgetCarHtml(S.eng as never, c) }; // (oXigen speed effects: the car's top speed and why)
      case 'throttle':
        return { html: DSt().widgetCarHtml(S.eng, c) }; // (O11: the car's trigger now, the last lap's mean and trace)
      case 'cubox':
        return { html: CV.boxHtml(c) }; // (SlotForge Grid, Carrera C2: the box call of one car, carreraview.ts)
      case 'textlane':
        return { html: Wd.fillText(opt.text ?? Wd.TEXT_LANE_DEFAULT, laneVars(S, c!, t)) };
      case 'imagelane':
        return { html: Wd.imageHtml(Wd.pickImage(opt, laneVars(S, c!, t)), opt.fit) };
      case 'logo':
        return { html: Wd.imageHtml(opt.image, opt.fit) };
      case 'imagerace':
        return { html: Wd.imageHtml(Wd.pickImage(opt, raceVars(S, t)), opt.fit) };
      case 'textrace':
        return { html: Wd.fillText(opt.text ?? Wd.TEXT_RACE_DEFAULT, raceVars(S, t)) };
      case 'teamname':
      case 'teampicture': {
        // the team of the lane, or the team that was chosen in the widget (Database > Teams)
        const t = opt.team
          ? (S.teams || []).find((x: { id: string }) => x.id === opt.team)
          : c && c.teamName
            ? { name: c.teamName, picture: c.teamPicture }
            : null;
        if (!t) return { html: '' };
        return type === 'teamname'
          ? { html: esc(t.name || '') }
          : { html: t.picture ? Wd.avatarHtml(t.picture, { frame: opt.frame }) : '' }; // (the picture's text is built once: 1.60.2)
      }
      case 'carname':
        return { html: esc(c!.carName || '') };
      case 'callsign':
        return { html: esc(c!.callsign || '') };
      case 'name':
        return { html: esc(opt.code === true ? Wd.codeOf(c) : c!.driverName) };
      case 'avatar': {
        // the driver's own picture; without one the avatar of the lane; with "no avatars" the first letter of the name
        const pic = c!.avatar || Av.forLane(opt, c!.lane);
        return { html: pic ? Wd.avatarHtml(pic, opt) : `<span class="av">${esc((c!.driverName || '?')[0])}</span>` };
      }
      case 'driverflag':
        return { html: c!.flag ? `<span class="fi fi-${esc(String(c!.flag).toLowerCase())}"></span>` : '' };
      case 'position': {
        const p = S.rowOf(c)!.pos;
        if (opt.arrows !== true) return { html: String(p) };
        const d = placesMoved(S, c!, p);
        return {
          html: `<span class="pnum">${p}</span>${d ? `<small class="pmv ${d > 0 ? 'pmv-up' : 'pmv-down'}">${d > 0 ? '\u25B2' : '\u25BC'}${Math.abs(d)}</small>` : ''}`
        };
      }
      case 'lap': {
        const total = limitFor(S, c!),
          n = c!.laps.length,
          cur = c!.done ? n : n + 1;
        return { html: total ? `${Math.min(cur, total)}/${total}` : String(cur) };
      }
      case 'racelaps': {
        // the laps of the race as a whole: the lap the leader is on (up, with the number of laps of the race when it has one), or the laps left (down: nothing to count when the race has no number of laps)
        const { total, most, cur } = raceLaps(S);
        if (Wd.lapCountOf(opt) === 'down') return { html: total ? String(Math.max(0, total - most)) : '–' };
        return { html: total ? (Wd.lapTotalOn(opt) ? `${Math.min(cur, total)}/${total}` : String(Math.min(cur, total))) : String(cur) };
      }
      case 'distance': {
        // Distance Racing: the distance the car has driven (smoothly between two crossings of the line, or exactly), with the distance of the race or as a percentage
        const l = distLook(S, c!, Ds.smoothOn(opt)),
          u = distUnit(S, opt);
        if (l.driven === null) return { html: '\u2013' };
        if (opt.show === 'percent') return { html: l.pct === null ? '\u2013' : Math.round(l.pct) + '%' };
        return {
          html: esc(
            Ds.text(l.driven, u, opt.decimals) + (opt.show === 'both' && l.target > 0 ? ' of ' + Ds.text(l.target, u, opt.decimals) : '')
          )
        };
      }
      case 'distleft': {
        // Distance Racing: the distance still to drive until the finish line (a race with laps or a distance)
        const l = distLook(S, c!, Ds.smoothOn(opt)),
          u = distUnit(S, opt);
        return { html: l.left === null ? '\u2013' : esc(Ds.text(l.left, u, opt.decimals) + (opt.words === true ? ' to go' : '')) };
      }
      case 'lapstogo': {
        // the laps the car still has to drive; "Last lap" when it is on its last one
        const n = limitFor(S, c!) > 0 ? Math.max(0, limitFor(S, c!) - (S.eng.lapsOf ? S.eng.lapsOf(c!) : c!.laps.length)) : null;
        if (n === null) return { html: '\u2013' };
        if (homeEarly(S, c!)) return { html: opt.show === 'number' ? '0' : 'Finished' };
        if (opt.show === 'number') return { html: String(n) };
        return { html: n === 0 ? 'Finished' : n === 1 && opt.lastLap !== false ? 'Last lap' : `${n} ${n === 1 ? 'lap' : 'laps'} to go` };
      }
      case 'totaltime':
        return { html: Wd.totalTimeHtml(totalTimes(c!, S, t, Wd.ttPenalties(opt)), opt) }; // (1.63.0)
      case 'laptime': {
        const f = S.flashOf(c!);
        if (f && S.now - f.at < (opt.holdSeconds ?? 3) * 1000) {
          return { html: E.fmtTime(f.time) };
        }
        return { html: c!.done ? '–' : E.fmtTime(S.eng.lapElapsed(S.eng.cars.indexOf(c!), S.now)) };
      }
      case 'lastlap': {
        const count = Wd.clampInt(opt.lapsPerColumn, 1, 30, 1) * Wd.clampInt(opt.columns, 1, 6, 1);
        const start = Math.max(0, c!.laps.length - count);
        const fastest = opt.lapColours === true ? sessionBest(S) : Infinity;
        const shown = c!.laps
          .slice(start)
          .map((t: number, i: number) => ({
            n: start + i + 1,
            t: E.fmtTime(t),
            c: opt.lapColours === true ? lapColour(t, c!.best, fastest) : ''
          }))
          .reverse();
        const html = Wd.lapListHtml(shown, opt.lapsPerColumn, opt.columns, opt.lapNumbers !== false, opt);
        // (one lap: its colour is the widget's text colour, so it is fitted as any other value)
        return count === 1 && shown[0]?.c ? { html, color: tcText(w, S, shown[0].c) } : { html };
      }
      case 'avglap':
        return { html: lapStats(S, c!).laps.length ? E.fmtTime(lapStats(S, c!).mean) : '–' };
      case 'medlap':
        return { html: lapStats(S, c!).laps.length ? E.fmtTime(lapStats(S, c!).median) : '–' };
      case 'bestlap':
        return { html: c!.best === null ? '–' : E.fmtTime(c!.best) };
      case 'gap':
        return { html: esc(opt.to === 'ahead' ? intervalText(S, c!) : gapText(S, c!, opt)) };
      case 'recordlap': {
        const b = S.personalBest(c!.driverId);
        return { html: Number.isFinite(b) ? E.fmtTime(b) : '–' };
      }
      case 'sessionrecord':
      case 'trackrecord': {
        const r = type === 'sessionrecord' ? S.sessionRecord!() : S.trackRecord!(); // (liveshare.ts makeShared, which makes the frames of the race and of the previews, gives both)
        if (!r || !Number.isFinite(r.time)) return { html: '–' };
        return {
          html:
            opt.showName !== false && r.name
              ? `<span class="record-line"><span class="record-value">${E.fmtTime(r.time)}</span><small class="rn">${esc(r.name)}</small></span>`
              : E.fmtTime(r.time)
        };
      }
      case 'heatlist':
        return { html: S.heat ? Wd.heatListHtml(S.heat, S.phase, opt) : '\u2013' }; // every heat of a heat-based race, with who won it
      case 'nextheat':
        return { html: S.heat ? Wd.nextHeatHtml(S.heat, S.phase, opt) : '\u2013' }; // 1.62.0: the drivers of the next heat, by lane
      case 'leaderboard': {
        const design = opt.design && (S.rowDesigns || []).find((x: SF.RowDesign) => x.id === opt.design); // a row design you made, instead of the classic table
        const RowsM = typeof module !== 'undefined' ? require!('./rows.js') : root.Rows;
        const laneMode = F ? F.laneStyle(w, S.layout) : 'full',
          laneTransparency = F ? F.transparency(w, S.layout) : 0;
        if (design) {
          const components: SF.WidgetComponentDescriptor[] = [];
          return {
            html: RowsM.html(design, S, undefined, {
              components,
              scale: opt.scale,
              gaps: opt.gaps,
              fill: opt.fill,
              from: opt.from,
              to: opt.to,
              orderBy: opt.orderBy,
              orderDir: opt.orderDir,
              countOver: opt.countOver,
              laneColorStyle: laneMode,
              laneTransparency,
              theme: themesModule()?.of(w, S.layout) || '' // (2026-12: the rows take the leaderboard's widget theme)
            }),
            components
          };
        }
        const SS = opt.countOver === 'all' ? overallState(S) || S : S,
          ES = SS.eng; // (1.67.0: a board that counts over all heats lists every participant; what only the car on track has is read from that car)
        const dv = deviceColumns(SS, opt);
        const fastest = Math.min(
          ...SS.standings().map((x: SF.TimingRow) => (x.car.virtualRival || x.car.dq || x.car.best === null ? Infinity : x.car.best))
        );
        const rows = RowsM.range(ordered(SS.standings(), opt, SS), opt).map((x: SF.TimingRow) => {
          // (orderBy: the board in the order of a value; from and to: only some of the places, for a board that shows part of the field)
          const car = x.car,
            rc = car.virtualRival ? null : car.virtual ? car.real : car,
            lc = SS.laneColorsOf ? SS.laneColorsOf(car.lane) : {},
            ri = rc ? ES.cars.indexOf(rc) : -1;
          const raw = S.layout ? (S.layout.laneColors || [])[car.lane]?.bg || '' : lc.bg || '',
            expired = SS.tokens && SS.tokens.stateOf(car.lane, SS.eng.elapsed(SS.now)) === 'out';
          return {
            lane: car.virtual ? car.real?.lane : car.lane,
            pos: x.pos,
            flag: car.flag,
            name: car.driverName,
            nickname: car.nickname || car.driverName,
            callsign: car.callsign || '',
            laps: String(car.virtual ? car.lapsAll : car.laps.length),
            best: car.best === null ? '–' : E.fmtTime(car.best),
            fastest: !car.virtualRival && car.best !== null && Number.isFinite(car.best) && car.best === fastest ? 1 : undefined,
            last: car.laps.length ? E.fmtTime(car.laps[car.laps.length - 1]) : '–',
            current: car.virtualRival
              ? car.done
                ? '–'
                : E.fmtTime(Math.max(0, ES.elapsed(SS.now) - car.total))
              : !rc || rc.done
                ? '–'
                : E.fmtTime(ES.lapElapsed(ri, SS.now)),
            fuel:
              rc && ES.fuel && ES.fuel.on
                ? `${(Math.floor(ES.fuelOf(ri, SS.now) * 10 + 1e-9) / 10).toFixed(1).replace(/\.0$/, '')} L`
                : '–',
            tyres:
              rc && opt.colTyres === true && ES.tyrewear ? Tyw.cellHtml(Tw.view(ES, [rc.lane], SS.now).rows[0], themeOfWidget(w, S)) : '–',
            pace: rc && opt.colPace === true && ES.pushSave ? Pw.rowHtml(ES.psInfo(rc), ES.pushSave, { look: 'cell' }).html : '–',
            ...(opt.colXfuel === true ? { x_fuel: RX().cellHtml('fuel', rc?.rx) } : {}),
            ...(opt.colXtyres === true ? { x_tyres: RX().cellHtml('tyres', rc?.rx) } : {}),
            ...(opt.colXoffs === true ? { x_offs: RX().cellHtml('offs', rc?.rx) } : {}),
            gap: x.gap,
            carColor: raw || lc.bg || '', // (the roundel: the layout's colour of the car, else the app's car colours)
            color: lc.color,
            bg: lc.bg,
            ...(laneMode !== 'full'
              ? { color: expired ? lc.color : '', bg: expired ? lc.bg : '', laneBg: raw, laneColorStyle: laneMode, laneTransparency }
              : {}),
            ...deviceCells(SS, opt, dv, rc, ri, car)
          } as SF.LeaderboardRow;
        });
        if (dv.special) {
          // (SlotForge Grid) the ghost car (it is among the rows already, as a car that is not classified) and the Carrera pace car: slim rows
          // under the field. A board of the first places only (two tables: places 1-20) leaves them to the other table
          const last = !(Number(opt.to) > 0);
          const gi = rows.findIndex((r: SF.LeaderboardRow) => r.ghostRow);
          const gr = gi >= 0 ? rows.splice(gi, 1)[0] : null;
          if (gr) rows.push(gr);
          if (last && paceKey(String(dv.kind))) {
            const p = DF.paceRow(ES, dv.cols);
            if (p) rows.push(specialRow(p));
          }
          const first = rows.findIndex((r: SF.LeaderboardRow) => r.special);
          if (first >= 0) rows[first].rowCls = 'special firstspecial';
        }
        // (a placed board is drawn as rows of cells from its rows: widgetcards.ts, so its table is not made)
        const boardOpt = dv.cols.length ? { ...opt, ...dv.opt } : opt,
          card = rows.length > 0 && isPlaced(w) && !!Cards();
        return { html: card ? '' : Wd.leaderHtml(rows, boardOpt), rows, boardOpt };
      }
      case 'fuel': {
        const F = S.eng.fuel,
          i = S.eng.cars.indexOf(c!);
        const fuelNow = F && F.on ? S.eng.fuelOf(i, t) : 0;
        return {
          html:
            F && F.on
              ? Wd.fuelHtml(fuelNow, S.eng.tankOf ? S.eng.tankOf(i) : F.tank, opt, {
                  theme: themeOfWidget(w, S)
                })
              : '–'
        };
      }
      case 'tyre':
        return Ww.tyreContent(opt, c, S, themeOfWidget(w, S)); // the tyre of the car (the weather: a pit stop changes it); a theme draws its own
      case 'tyrelife':
        return Tyw.content(opt, c, S, t, themeOfWidget(w, S)); // how much life the tyres of the car have left (Tyre Wear)
      case 'pace':
        return Pw.content(opt, c, S); // how hard the car is driven, and what it does to the tyres and the fuel (Push and Save)
      case 'tyresets':
        return Tyw.setsContent(opt, c, S, t, themeOfWidget(w, S)); // the sets that are left of every tyre (Tyre Wear with sets)
      case 'wxforecast':
        return Ww.forecastContent(opt, S, t, themeOfWidget(w, S)); // the weather now, and what comes next; a theme draws its own
      case 'wxconditions':
        return Ww.conditionsContent(opt, S); // track and air temperature, wind speed and direction
      case 'currentdriver': {
        // Endurance Race: the driver at the wheel (any race: the driver of the car), and how long he has been there
        const name =
            opt.show === 'nickname' ? c!.nickname || c!.driverName : opt.show === 'callsign' ? c!.callsign || c!.driverName : c!.driverName,
          l = opt.stint === true ? swapLook(S, c!, t) : null;
        return { html: esc(name || '') + (l ? ` \u00b7 ${En.clock(l.stintMs)}` : '') };
      }
      case 'nextdriver': {
        // Endurance Race: the driver who steps in at the next swap
        const l = swapLook(S, c!, t);
        if (!l) return { html: '' };
        const n = rosterName(c!, l.next, opt.show);
        return { html: n ? (opt.prefix === true ? 'Next: ' : '') + esc(n) : '\u2013' };
      }
      case 'swaptimer': {
        // Endurance Race: the time to the swap, amber in the warning and red when the swap is due
        const l = swapLook(S, c!, t);
        if (!l) return { html: '' };
        const cfg = S.eng.endurance,
          chip = En.chipOf(cfg, l),
          stand = l.standLeft === null || l.standLeft === undefined ? '' : ` \u00b7 stand still ${Math.ceil(l.standLeft / 1000)} s`;
        const late = chip.kind === 'due' || chip.kind === 'overdue',
          text =
            opt.show === 'clock'
              ? late
                ? 'NOW'
                : l.left === null || l.left === undefined
                  ? ''
                  : En.leftText(cfg, l.left)
              : chip.text + stand;
        const bg = chip.kind === 'soon' ? opt.soonColor || '#ffb000' : late ? opt.dueColor || '#e03131' : '';
        return bg ? { html: esc(text), bg, color: contrast(bg) } : { html: esc(text) };
      }
      case 'swapsignal': {
        // Endurance Race (1.35.1): the signal that a driver swap is needed: the word, flashing, with who comes out and who steps in; it stays until the swap is made (or only the warning before it: amber)
        const l = swapLook(S, c!, t);
        if (!l) return { html: '' };
        const late = l.state === 'due' || l.state === 'overdue',
          soon = l.state === 'soon' && opt.when === 'soon';
        if (!late && !soon) return { html: '' };
        const cfg = S.eng.endurance,
          word = late ? String(opt.text ?? '').trim() || 'SWAP' : En.chipOf(cfg, l).text;
        const names =
          opt.names === false
            ? ''
            : `<small>${esc(rosterName(c!, l.driver, opt.show) || c!.driverName || '?')} \u2192 ${esc(rosterName(c!, l.next, opt.show) || '?')}</small>`;
        const sub = l.state === 'overdue' ? `<small>${Math.round(l.over)} s late</small>` : '';
        const on = opt.flash === false || Math.floor((S.now || 0) / 500) % 2 === 0,
          bg = late ? (on ? opt.dueColor || '#e03131' : opt.offColor || '#6b1414') : opt.soonColor || '#ffb000';
        return { html: `<span class="swsig"><b>${esc(word)}</b>${names}${sub}</span>`, bg, color: contrast(bg) };
      }
      case 'damage': {
        // Damage System: the level and the points of the car, amber for a level to pit for whenever you can, red for as fast as you can (or a car that is late)
        const d = damageLook(S, c!, t);
        if (!d) return { html: '\u2013' };
        if (d.out) {
          const bg = d.out === 'dq' ? '#d62828' : opt.outColor || '#555b66';
          return { html: d.out === 'dq' ? 'DQ' : 'RETIRED', bg, color: contrast(bg) };
        }
        if (!d.points) return { html: opt.showNone === false ? '' : opt.show === 'points' ? '0' : 'No damage' };
        const text =
          opt.show === 'points' ? String(d.points) : opt.show === 'level' ? damageName(d) : `${damageName(d)} \u00b7 ${d.points}`;
        const late = d.lapsLeft !== null && d.lapsLeft < 0,
          bg =
            late || d.tone === 'red' || d.tone === 'out'
              ? opt.redColor || '#e03131'
              : d.tone === 'amber'
                ? opt.amberColor || '#ffb000'
                : '';
        return bg ? { html: esc(text), bg, color: contrast(bg) } : { html: esc(text) };
      }
      case 'repairtimer': {
        // Damage System: when the car should pit and for how long, and while it stands on the sensor how long the repair still takes
        const d = damageLook(S, c!, t);
        if (!d) return { html: '\u2013' };
        if (d.out) return { html: opt.show === 'clock' ? '' : d.out === 'dq' ? 'DQ' : 'OUT' };
        // (race systems DP5) the device holds the car in the pit lane for its work: the seconds it is still held
        const hold = typeof PenaltyRules !== 'undefined' ? PenaltyRules.holdView(c, t) : null;
        if (hold) {
          const bg = opt.standColor || '#3ddc84',
            clock = hold.left === null ? '' : Dm.secClock(hold.left); // (a hold until its work is done, the refuelling: no clock)
          return { html: esc(opt.show === 'clock' ? clock : clock ? `Held · ${clock}` : 'Held'), bg, color: contrast(bg) };
        }
        if (d.standLeft !== null) {
          const bg = opt.standColor || '#3ddc84',
            clock = Dm.secClock(d.standLeft);
          return { html: opt.show === 'clock' ? clock : `Repairing ${clock}`, bg, color: contrast(bg) };
        }
        if (!(d.points > 0) || d.level < 0) return { html: opt.show === 'clock' ? '' : '\u2013' };
        const late = d.lapsLeft !== null && d.lapsLeft < 0,
          hasTime = d.action === 'repair' && d.seconds > 0,
          clock = hasTime ? Dm.secClock(d.seconds * 1000) : '';
        const when =
          d.lapsLeft === null
            ? d.urgent
              ? 'Pit as fast as you can'
              : 'Pit whenever you can'
            : late
              ? `Pit now, ${lapsWord(-d.lapsLeft)} late`
              : d.lapsLeft === 0
                ? 'Pit now'
                : `Pit in ${lapsWord(d.lapsLeft)}`;
        const bg = late || d.urgent ? opt.dueColor || '#e03131' : opt.soonColor || '#ffb000';
        return { html: esc(opt.show === 'clock' ? clock : when + (clock ? ` \u00b7 ${clock}` : '')), bg, color: contrast(bg) };
      }
      case 'carfailure': {
        // Car Failures: the failure the car has now and what it asks: amber to pit for whenever you can, red as fast as you can (or late or a failure that ends the car), green while it is repaired
        const f = failureLook(S, c!, t);
        if (!f) return { html: '\u2013' };
        if (f.out) {
          const bg = f.out === 'dq' ? '#d62828' : opt.outColor || '#555b66';
          return { html: f.out === 'dq' ? 'DQ' : 'RETIRED', bg, color: contrast(bg) };
        }
        if (!f.active) return { html: opt.showNone === false ? '' : esc(String(opt.noneText ?? '').trim() || 'No failure') };
        if (f.standLeft !== null) {
          const bg = opt.standColor || '#3ddc84';
          return {
            html: esc(opt.show === 'name' ? f.name : `${f.name} \u00b7 Repairing ${Dm.secClock(f.standLeft)}`),
            bg,
            color: contrast(bg)
          };
        }
        const late = f.lapsLeft !== null && f.lapsLeft < 0,
          bg = late || f.tone === 'red' || f.tone === 'out' ? opt.redColor || '#e03131' : opt.amberColor || '#ffb000';
        return { html: esc(opt.show === 'name' ? f.name : `${f.name} \u00b7 ${Fl.whenText(f, f.lapsLeft)}`), bg, color: contrast(bg) };
      }
      case 'bop': {
        // Balance of Power: off, hindered (an arrow down) or helped (an arrow up), with the percentage
        const pct = c!.bop || 0;
        if (!pct) return { html: opt.showOff === false ? '' : 'BoP off' };
        const bg = pct < 0 ? opt.hinderColor || '#ff8c00' : opt.helpColor || '#3ddc84',
          text = opt.showPercent === false ? `BoP ${pct < 0 ? '\u25BC' : '\u25B2'}` : Bp.shortText(pct);
        return { html: esc(text), bg, color: contrast(bg) };
      }
      case 'champpoints': {
        // points from the heats finished so far, plus (optionally) what the current heat's positions are worth right now
        const ch = S.champ;
        if (!ch || !ch.on) return { html: '–' };
        let pts = ch.done.get(c!.asTeam ? c!.teamId : c!.driverId) || 0;
        const going = ['running', 'paused', 'review'].includes(S.phase) && S.eng.cars.some((x: SF.Car) => x.laps.length);
        if (opt.live !== false && going) pts += ch.list[(S.rowOf(c)!.physicalPos || S.rowOf(c)!.pos) - 1] || 0;
        return { html: String(pts) };
      }
      case 'penalty': {
        if (!S.eng.penalty || !S.eng.penalty.on) return { html: '–' };
        if (c!.dq) return { html: 'DQ', bg: '#d62828', color: '#fff' };
        const sec = S.eng.penMs(c!) / 1000,
          secText = `+${Number.isInteger(sec) ? sec : sec.toFixed(1)} s`;
        const main = opt.show === 'time' ? secText : opt.show === 'both' ? `${c!.points} (${secText})` : String(c!.points);
        // (race systems DP8, DP9) a drive-through with its laps left, a stop-go, a car held in the pit lane: its state, else the names
        const state = typeof PenaltyRules !== 'undefined' ? PenaltyRules.chipsOf(c, t).map(x => x.text) : [];
        return {
          html:
            main +
            (state.length
              ? `<small class="rn">${esc(state.join(', '))}</small>`
              : c!.pending && c!.pending.length
                ? `<small class="rn">${esc(c!.pending.map((p: SF.PendingPenalty) => p.name).join(', '))}</small>`
                : '')
        }; // a penalty still to be served is shown under the points
      }
      case 'pitstop': {
        const p = S.eng.pitTime(S.eng.cars.indexOf(c!), t);
        return { html: p ? E.fmtTime(p.ms) : '–' };
      }
      case 'clock': {
        const lim = opt.countdown !== false ? timeLimitOf(S.setup) : 0,
          time = clockText(lim ? lim - S.eng.elapsed(t) : S.eng.elapsed(t));
        const rl = raceLaps(S);
        const st = S.eng.status === 'finished' || S.phase === 'review' ? 'finished' : stateOf(S),
          html = Wd.clockHtml(w, time, st, !!lim, {
            theme: themeOfWidget(w, S),
            share: lim ? S.eng.elapsed(t) / lim : undefined,
            lap: rl.total ? Math.min(rl.most + 1, rl.total) : 0,
            laps: rl.total || 0,
            // (the last 10 seconds of a timed race, the last lap of a lap race)
            final: lim ? lim - S.eng.elapsed(t) <= 10000 : !!rl.total && rl.most + 1 >= rl.total
          });
        return {
          html,
          ...(opt.flagColour !== false
            ? {
                color:
                  st === 'red'
                    ? 'var(--clock-red)'
                    : st === 'yellow'
                      ? 'var(--clock-yellow)'
                      : st === 'running'
                        ? 'var(--clock-green)'
                        : 'var(--ink)'
              }
            : {})
        };
      }
      case 'lights': {
        // counting down: the lights come on one by one; otherwise the choice for the state of the race
        // a picture set gives a picture per light and per race state (a set from before the grid has only Countdown and Lights off)
        const st = stateOf(S),
          imgs = opt.lightImages || {},
          pics = { pick: (i: number, lit: boolean) => Wd.lightPic(imgs, st, i, lit) };
        // (a Light style of its own counts down in red, as the start lights of a grid do)
        const style = Wd.lightStyleIn(opt, themeOfWidget(w, S)),
          board = ['ledbeam', 'scoreboard', 'neongate'].includes(style);
        if (st === 'countdown')
          return {
            html: Wd.lightsHtml(
              S.lights,
              pics,
              style === 'classic' ? undefined : '#d62828',
              style,
              board ? ((S.lights || 0) >= 5 ? 'HOLD' : `${S.lights || 0} / 5`) : ''
            )
          };
        // (2026-12) the theme boards: for 3 s after the start, the start's own moment (lights out, green, they're off)
        if (st === 'running' && Wd.lightsGoHtml(style) && !Object.values(imgs).some(Boolean) && S.eng.elapsed(t) < 3000)
          return { html: Wd.lightsGoHtml(style) };
        // the widget's own choice for this state wins; the standard Race Settings behaviour is to follow the racing flags after the start.
        const own = opt['lights_' + st] !== undefined && opt['lights_' + st] !== '',
          follow = ['running', 'yellow', 'red'].includes(st);
        return {
          html: Wd.lightsHtml(
            own ? Wd.lightCount(opt, st) : follow ? 5 : 0,
            pics,
            board
              ? ({ running: '#2bff6e', yellow: '#ffd400', red: '#ff3b3b' } as Record<string, string>)[st] || Wd.lightColor(opt, st)
              : Wd.lightColor(opt, st),
            style,
            board ? ({ running: 'GREEN', yellow: 'YELLOW', red: 'RED', paused: 'PAUSED' } as Record<string, string>)[st] || '' : ''
          )
        };
      }
      case 'info': {
        const parts = [];
        if (S.heat) parts.push(heatLabel(S.heat));
        const rl = raceLaps(S),
          laps = rl.total,
          time = timeLimitOf(S.setup);
        if (laps) {
          const left = Math.max(0, laps - rl.most);
          parts.push(`${left} ${left === 1 ? 'lap' : 'laps'} left`);
        } else if (time) parts.push(`${mmss(Math.max(0, time - S.eng.elapsed(t)))} left`);
        else if (!S.heat) parts.push(S.setup.sessionType === 'tokens' ? 'Time tokens' : 'Free practice');
        if (S.heat && S.phase === 'between' && (S.heat.breakLeft as number) > 0)
          // (breakLeft is missing when there is no break left: undefined > 0 is false)
          parts.push(`next ${S.heat.final ? 'final ' + S.heat.final : 'heat'} in ${mmss(S.heat.breakLeft! * 1000)}`);
        return { html: esc(parts.join(' · ')) };
      }
      case 'oxrules':
        return { html: OXR.rulesCardHtml(S.eng) }; // (SlotForge Grid: the oXigen race rules of the race)
      case 'kersall':
        return { html: OXR.kersTowerHtml(S.eng, opt) }; // (KERS of every car)
      case 'throttles':
        return { html: DSt().widgetTowerHtml(S.eng as never, opt) }; // (O11: every car's trigger now)
      case 'cufuel':
        return { html: CV.fuelHtml(S.eng as never, opt) }; // (SlotForge Grid, Carrera C2: the CU fuel strategy)
      case 'cujump':
        return { html: CV.jumpHtml(S.eng as never) }; // (Carrera C20: the jump start)
      case 'cuhold':
        return { html: CV.holdHtml(S.eng as never) }; // (Carrera C1, C21, the pit limiter: held cars)
      case 'ghostcar':
        return { html: GV.ghostCardHtml(S.eng, t, opt) }; // (SlotForge Grid, phase 7: the ghost car, or the pace car; ghostview.ts)
      case 'speedlimits':
        return { html: CCU().widgetTowerHtml(S.eng as never, opt) }; // (oXigen speed effects: every car's top speed and why)
      case 'ghostfield':
        return { html: GV.towerHtml(S.eng, opt) }; // (SlotForge Grid, phase 7: Ghost vs the field)
      case 'rcbanner': {
        // (2026-12) the Race Control banner: the race state as a coloured block and a message, as on a Grand Prix broadcast
        const st = flagStateOf(S),
          rl = raceLaps(S),
          lead = S.standings()[0],
          leader = lead && lead.car && lead.car.laps.length ? lead.car.driverName || '' : '',
          last = st === 'running' && rl.total > 0 && rl.most === rl.total - 1;
        const say = (k: string, word: string, msg: string) =>
          `<span class="rcb rcb-${k}"><b>${esc(word)}</b>${msg ? `<span>${esc(msg)}</span>` : ''}</span>`;
        if (st === 'running' && S.eng.rndSoon)
          return { html: say('yellow', S.eng.safetyCar ? 'SAFETY CAR SOON' : 'YELLOW FLAG SOON', 'Be ready to slow down') };
        if (st === 'running' && !last && opt.quiet === true) return { html: '' };
        if (st === 'yellow') {
          const target =
            S.eng.yellow && S.eng.yellow.target > 0 ? 'Target lap ' + E.fmtTime(S.eng.yellow.target) : 'Slow down · no overtaking';
          return { html: say('yellow', S.eng.safetyCar ? 'SAFETY CAR' : 'YELLOW FLAG', target) };
        }
        if (st === 'red') return { html: say('red', 'RED FLAG', 'Race stopped') };
        if (st === 'paused') return { html: say('grey', 'RACE PAUSED', 'Track power off') };
        if (st === 'finished') return { html: say('chequer', 'CHEQUERED FLAG', leader ? leader + ' wins' : 'Race finished') };
        if (st === 'between')
          return {
            html: say('chequer', S.heat && S.heat.final ? 'FINAL FINISHED' : 'HEAT FINISHED', leader ? leader + ' wins the heat' : '')
          };
        if (st === 'ready') return { html: say('blue', 'RACE CONTROL', 'The race starts soon') };
        if (last) return { html: say('white', 'LAST LAP', leader ? leader + ' leads' : '') };
        return { html: say('green', 'GREEN FLAG', rl.total > 0 ? `Lap ${Math.min(rl.most + 1, rl.total)} / ${rl.total}` : 'Track clear') };
      }
      case 'fastlap': {
        // (2026-12) the Fastest Lap banner: who has the fastest lap of the session, and the time
        const cars = S.eng.cars.filter((x: SF.Car) => !x.virtual && Number.isFinite(x.best));
        const f = cars.reduce((a: SF.Car | null, x: SF.Car) => (!a || (x.best as number) < (a.best as number) ? x : a), null);
        if (!f) return { html: opt.recent === true ? '' : '\u2013' };
        if (opt.recent === true) {
          const fl = S.flashOf?.(f);
          if (!fl || fl.time !== f.best || !(S.now - fl.at < 15000)) return { html: '' }; // (its newest lap is the fastest, set in the last 15 s)
        }
        const who = opt.code === false ? f.driverName || '' : Wd.codeOf(f);
        return {
          html: `<span class="flb"><i class="flb-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/></svg></i><span class="flb-t"><small>Fastest lap</small><b>${esc(who)} ${E.fmtTime(f.best)}</b></span></span>`
        };
      }
      case 'enduroclock': {
        // (2026-12) the Endurance Clock: the hour of the race (or its minute, under an hour), the time left and a bar from day into night
        const limit = timeLimitOf(S.setup),
          el = Math.max(0, S.eng.elapsed(t));
        if (!limit) {
          const rl = raceLaps(S);
          return {
            html: rl.total
              ? `<span class="enc"><span class="enc-h"><b>LAP ${Math.min(rl.most + 1, rl.total)}</b><small>OF ${rl.total}</small></span></span>`
              : '\u2013'
          };
        }
        const hours = limit > 3600000,
          unit = hours ? 3600000 : 60000,
          n = Math.min(Math.ceil(limit / unit), Math.floor(el / unit) + 1),
          of = Math.ceil(limit / unit),
          left = Math.max(0, limit - el),
          share = Math.max(0, Math.min(1, el / limit));
        const clockText = En && En.clock ? En.clock(left) : mmss(left);
        return {
          html: `<span class="enc"><span class="enc-h"><b>${hours ? 'HOUR' : 'MINUTE'} ${n}</b><small>OF ${of}</small></span><span class="enc-t"><small>Time left</small><b>${esc(clockText)}</b></span>${opt.daynight !== false ? `<span class="enc-bar"><i style="left:${(share * 100).toFixed(1)}%"></i></span>` : ''}</span>`
        };
      }
      case 'stints': {
        // (2026-12) the Stint Timeline: per team that swaps drivers, its stints so far (the one at the wheel marked) and who is next
        if (!S.eng.endurance) return { html: '<span class="stl-none">No driver swaps in this race</span>' };
        const el = Math.max(0, S.eng.elapsed(t)),
          span = Math.max(timeLimitOf(S.setup), el, 1);
        const lines = S.eng.cars
          .filter((x: SF.Car) => x.en && !x.virtual)
          .map((x: SF.Car) => {
            const all = En.stints(x.en, el, x.laps.length),
              look = swapLook(S, x, t),
              col = root.Frame?.laneColour?.({ lane: x.lane }, S.layout) || '#8f98a3';
            const bars = all
              .map(
                (s: { d: string; ms: number; now?: boolean }, k: number) =>
                  `<i class="stl-s${s.now ? ' stl-now' : ''}${k % 2 ? ' stl-alt' : ''}" style="flex:${Math.max(0.5, (s.ms / span) * 100).toFixed(2)}"><span>${esc(rosterName(x, s.d) || '?')}</span></i>`
              )
              .join('');
            const rest = Math.max(0, span - el),
              next = opt.next !== false && look && look.next ? rosterName(x, look.next) : '';
            return `<span class="stl-row" style="--c:${esc(col)}"><b class="stl-team">${esc(x.teamName || x.driverName || '')}</b><span class="stl-bars">${bars}${rest > 0 ? `<i class="stl-s stl-rest" style="flex:${((rest / span) * 100).toFixed(2)}"><span>${next ? 'Next: ' + esc(next) : ''}</span></i>` : ''}</span></span>`;
          });
        return {
          html: lines.length ? `<span class="stl">${lines.join('')}</span>` : '<span class="stl-none">No driver swaps in this race</span>'
        };
      }
      case 'gapline': {
        // (2026-12) the Gap Line: every car placed on one line by its gap to the leader (a car laps behind at the end, with its laps); two
        // cars closer than opt.battle seconds are marked as a battle
        const gaps = gapsOf(S),
          rows = S.eng.cars
            .map((x: SF.Car, i: number) => ({ c: x, g: gaps[i], p: (S.rowOf(x) || {}).pos || 99 }))
            .filter((r: { c: SF.Car; g: unknown }) => !r.c.virtual && r.c.laps.length && r.g && !r.c.dq && !r.c.retired) // (a car out of the race is not on the line)
            .sort((a: { p: number }, b: { p: number }) => a.p - b.p);
        if (!rows.length) return { html: '\u2013' };
        const secs = (r: { p: number; g: { lead?: number; down?: number } | null }) =>
          r.p === 1 ? 0 : r.g && !(r.g.down! > 0) && Number.isFinite(r.g.lead) ? (r.g.lead as number) / 1000 : NaN;
        const max = Math.max(1, ...rows.map(secs).filter((x: number) => Number.isFinite(x)));
        const battle = Math.max(0, Math.min(10, Number(opt.battle ?? 1) || 0));
        let prev: { x: number; s: number } | null = null;
        const out = rows.map((r: { c: SF.Car; p: number; g: { down?: number } | null }, k: number) => {
          const s = secs(r as never),
            x = Number.isFinite(s) ? 3 + (s / max) * 90 : 97,
            col = root.Frame?.laneColour?.({ lane: r.c.lane }, S.layout) || '#8f98a3',
            name = opt.code === true ? Wd.codeOf(r.c) : r.c.driverName || '',
            tag =
              r.p === 1
                ? 'Leader'
                : Number.isFinite(s)
                  ? '+' + s.toFixed(3)
                  : `+${r.g?.down || 1} ${(r.g?.down || 1) === 1 ? 'lap' : 'laps'}`;
          const fight = battle > 0 && prev && Number.isFinite(s) && s - prev.s <= battle && s - prev.s >= 0;
          const mark = fight
            ? `<span class="gpl-b" style="left:${prev!.x - 1.5}%;width:${x - prev!.x + 3}%"><small>${(s - prev!.s).toFixed(3)}</small></span>`
            : '';
          prev = Number.isFinite(s) ? { x, s } : prev;
          return `${mark}<span class="gpl-d${r.p === 1 ? ' gpl-lead' : ''}" style="left:${x}%;--c:${esc(col)}"></span><span class="gpl-l${k % 2 && !fight ? ' gpl-up' : ''}" style="left:${x}%"><b>${esc(name)}</b><small>${esc(tag)}</small></span>`;
        });
        return { html: `<span class="gpl"><i class="gpl-line"></i>${out.join('')}</span>` };
      }
      case 'flag': {
        // the race state as a flag, an LED, text or a picture of a picture set (the widget's Flag style)
        const st = flagStateOf(S),
          style = Wd.flagStyleIn(opt, themeOfWidget(w, S));
        if (['chip', 'band', 'cloth', 'flood'].includes(style)) {
          const rl = raceLaps(S),
            soon = st === 'running' && S.eng.rndSoon,
            html = Wd.themeFlagHtml(
              style,
              soon ? 'yellow' : st,
              !!S.eng.safetyCar && !S.eng.scPlain, // (FS3: a plain yellow is no Safety Car)
              !!rl.total && rl.most + 1 >= rl.total
            );
          // (from SlotForge Timing 2.10.3) the warning of a random yellow flag flashes here too, twice a second: it looked like the yellow flag itself
          return { html: soon && Math.floor((S.now || 0) / 500) % 2 === 1 ? html.replace(/^<span /, '<span style="opacity:.25" ') : html };
        }
        if (st === 'running' && S.eng.rndSoon) {
          // 1.59.0: a random yellow flag is about to come (the warning of the Safety car system): the yellow flag flashes, twice a second, in whatever the widget shows
          const dim = Math.floor((S.now || 0) / 500) % 2 === 1,
            fade = (h: string) =>
              !dim
                ? h
                : /^<(svg|img) [^>]*style="/.test(h)
                  ? h.replace(/^(<(?:svg|img) [^>]*style=")/, '$1opacity:.25;')
                  : h.replace(/^<(svg|img) /, '<$1 style="opacity:.25" ');
          const yimg = style === 'images' ? opt.img_yellow : '';
          if (style === 'flags') return { html: fade(Wd.flagHtml('yellow', { mirror: !!opt.flagMirror })) };
          if (style === 'leds') return { html: fade(Wd.ledHtml('yellow')) };
          if (yimg) return { html: fade(Wd.flagImgHtml(yimg, 'Yellow flag soon', !!opt.imageMirror)) };
          return {
            html: S.eng.safetyCar ? 'SAFETY CAR SOON' : 'YELLOW FLAG SOON',
            bg: dim ? '#8a7400' : '#ffd400',
            color: dim ? '#fff' : '#000'
          };
        }
        if (style === 'flags') return { html: Wd.flagHtml(st, { mirror: !!opt.flagMirror }) };
        if (style === 'leds') return { html: Wd.ledHtml(st) };
        const img = style === 'images' ? opt['img_' + st] : '';
        if (img) return { html: Wd.flagImgHtml(img, (flagText as Record<string, string>)[st] || st, !!opt.imageMirror) };
        if (st === 'red') return { html: 'RED FLAG', bg: '#d62828', color: '#fff' }; // text, also for a state a picture set has no picture for
        if (st === 'yellow')
          return {
            html: S.eng.safetyCar && !S.eng.scPlain ? (S.eng.scEnding ? 'SAFETY CAR IN THIS LAP' : 'SAFETY CAR') : 'YELLOW FLAG',
            bg: '#ffd400',
            color: '#000'
          }; // (a race with a safety car system: the yellow flag is the Safety Car, 1.53.0; FS3 a plain yellow, FS4 in this lap)
        return { html: (flagText as Record<string, string>)[st] || '' };
      }
      case 'start':
        return {
          html: S.phase === 'between' && S.heat ? (S.heat.final ? `Start final ${S.heat.final}` : `Start heat ${S.heat.idx + 1}`) : 'Start',
          button: true,
          disabled: !(S.phase === 'ready' || S.phase === 'between') || !!S.calling
        };
      case 'pause':
        return {
          html: S.phase === 'paused' ? 'Resume' : 'Pause',
          button: true,
          disabled: !(S.phase === 'running' || S.phase === 'paused')
        };
      case 'stop':
        return { html: 'Stop', button: true, disabled: !(S.phase === 'running' || S.phase === 'paused' || S.phase === 'between') };
      case 'yellow':
        return {
          html: S.eng.safetyCar ? 'Safety Car' : 'Yellow flag',
          button: true,
          disabled: !(S.phase === 'running' || S.eng.flag === 'yellow') || S.eng.flag === 'red',
          ...(S.eng.flag === 'yellow' ? { bg: '#ffd400', color: '#000' } : {})
        };
      case 'red':
        return {
          html: 'Red flag',
          button: true,
          disabled: !(S.phase === 'running' || S.phase === 'paused'),
          ...(S.eng.flag === 'red' ? { bg: '#d62828', color: '#fff' } : {})
        };
      default:
        return { html: '' };
    }
  }

  // Typed data for compositions: calculations remain owned by the race engine.
  function composeValues(S: SF.TimingFrame, c: SF.TimingCar | null, t: number): Record<string, any> {
    // any: the readings (numbers, text, yes and no); widgetstudio.ts hands them to widgetcompose.ts format, whose type has no yes and no
    const C = typeof module !== 'undefined' ? require!('./widgetcompose.js') : root.WidgetCompose,
      e = S.eng;
    if (c?.virtualRival) {
      const values = { ...Object.fromEntries(C.catalog('lane').map((v: { key: string }) => [v.key, null])), ...composeValues(S, null, t) },
        good = lapStats(S, c).laps,
        secs = (v: number | null | undefined) => (Number.isFinite(v) ? v! / 1000 : null);
      return {
        ...values,
        name: c.driverName,
        nickname: c.nickname,
        callsign: c.callsign,
        car: c.carName,
        position: Number.isFinite(S.rowOf(c)?.pos) ? S.rowOf(c)!.pos : null,
        laps: c.laps.length,
        lap: c.laps.length,
        lane: c.lane >= 0 ? c.lane + 1 : null,
        best: secs(c.best),
        last: secs(c.laps.at(-1)),
        avg: good.length ? secs(lapStats(S, c).mean) : null,
        median: good.length ? secs(lapStats(S, c).median) : null,
        laptime: c.done ? null : secs(Math.max(0, e.elapsed(t) - c.total)),
        total: secs(c.done ? c.total : e.elapsed(t)),
        gap: S.rowOf(c)?.gap || '',
        driverstatus: c.done ? 'Finished' : e.status === 'paused' ? 'Paused' : 'Virtual replay'
      };
    }
    if (c?.virtual) {
      const base = S.base || S,
        values: Record<string, unknown> = c.real
          ? composeValues(base, c.real, t)
          : Object.fromEntries(C.catalog('lane').map((v: { key: string }) => [v.key, null]));
      const good = lapStats(S, c).laps,
        seconds = (v: number | null | undefined) => (Number.isFinite(v) ? v! / 1000 : null);
      Object.assign(values, {
        ...Object.fromEntries(Object.entries(raceVars(base, t)).map(([k, v]) => [k, typeof v === 'string' ? C.decode(v) : v])),
        name: c.driverName,
        car: c.carName,
        nickname: c.nickname,
        callsign: c.callsign,
        team: c.teamName,
        lane: c.real ? c.real.lane + 1 : null,
        position: S.rowOf(c)?.pos ?? null,
        laps: c.lapsAll,
        best: seconds(c.best),
        last: seconds(c.laps.at(-1)),
        avg: good.length ? seconds(lapStats(S, c).mean) : null,
        median: good.length ? seconds(lapStats(S, c).median) : null,
        gap: S.rowOf(c)?.gap || '',
        total: seconds(overallTotals(c, base, t, true).all),
        champ: overallPoints(c, base)
      });
      const race = composeValues(base, null, t);
      for (const v of C.catalog('race')) values[v.key] = race[v.key];
      return values;
    }
    const values = Object.fromEntries(
      Object.entries({ ...raceVars(S, t), ...(c ? laneVars(S, c, t) : {}) }).map(([k, v]) => [k, typeof v === 'string' ? C.decode(v) : v])
    );
    // Legacy text variables contain display dashes. Compositions expose absence as null
    // so availability rules work; identity strings remain exactly as entered.
    for (const [key, value] of Object.entries(values))
      if (!['name', 'nickname', 'callsign', 'team', 'car', 'track', 'session'].includes(key) && ['', '–', '—'].includes(value))
        values[key] = null;
    for (const key of ['champ', 'speed', 'speedreal', 'damage', 'repairs', 'failures', 'lapstogo'])
      if (values[key] != null) values[key] = Number.isFinite(Number(values[key])) ? Number(values[key]) : null;
    const seconds = (v: number | undefined) => (Number.isFinite(v) ? v! / 1000 : null);
    Object.assign(values, {
      sessionrecord: seconds(S.sessionRecord?.()?.time),
      trackrecord: seconds(S.trackRecord?.()?.time),
      yellowtarget: e.yellow?.target > 0 ? seconds(e.yellow.target) : null
    });
    const time = timeLimitOf(S.setup),
      rl = raceLaps(S);
    Object.assign(values, {
      clock: e.elapsed(t) / 1000,
      timeleft: time ? Math.max(0, time - e.elapsed(t)) / 1000 : null,
      lapsleft: rl.total ? Math.max(0, rl.total - rl.most) : null,
      lapstotal: rl.total || null
    });
    if (!c) return values;
    const i = e.cars.indexOf(c),
      physical = i >= 0 && !c.virtual,
      good = lapStats(S, c).laps,
      enabled = (key: string, fallback: unknown) => physical && (e.systemEnabled ? e.systemEnabled(key) : !!fallback),
      fuel = enabled('fuel', e.fuel?.on),
      tyres = enabled('tyrewear', e.tyrewear),
      pace = enabled('pushsave', e.pushSave),
      p = pace ? e.psInfo(c) : null,
      tw = tyres ? Tw.view(e, [c.lane], t).rows[0] : null,
      pit = physical ? e.pitTime(i, t) : null;
    const secs = (v: number | null | undefined) => (Number.isFinite(v) ? v! / 1000 : null),
      service = physical ? Stw.read('servicestop', c, { ...S, now: t }) : null;
    Object.assign(values, {
      lane: c.lane + 1,
      position: S.rowOf(c)?.pos ?? null,
      lap: c.done ? c.laps.length : c.laps.length + 1,
      laps: e.lapsOf ? e.lapsOf(c) : c.laps.length,
      laptime: physical && !c.done ? secs(e.lapElapsed(i, t)) : null,
      last: secs(c.laps.at(-1)),
      best: secs(c.best),
      avg: good.length ? secs(lapStats(S, c).mean) : null,
      median: good.length ? secs(lapStats(S, c).median) : null,
      record: secs(S.personalBest(c.driverId)),
      fuel: fuel ? e.fuelOf(i, t) : null,
      fuelpct: fuel ? (e.fuelOf(i, t) / (e.tankOf ? e.tankOf(i) : e.fuel.tank)) * 100 : null,
      penpoints: c.points ?? 0,
      pentime: e.penMs ? secs(e.penMs(c)) : 0,
      pits: c.pits?.length || 0,
      pit: pit ? secs(pit.ms) : null,
      tyrelife: tw?.shown ?? null,
      tyrelaps: tw?.lapsLeft ?? null,
      pace: p ? PsKind(p.kind) : null,
      pacedelta: Number.isFinite(p?.p) ? p!.p : null,
      fuelmult: p?.fuel ?? null,
      tyremult: p?.tyres ?? null,
      service:
        e.pitControl && ['auto', 'manual'].includes(e.pitControl.mode)
          ? ['—', '–'].includes(service?.value)
            ? service.note
            : (service?.value ?? null)
          : null,
      serviceprogress: Number.isFinite(service?.progress) ? service.progress * 100 : null,
      inpit: c.blockAt != null || !!c.pitHold,
      driverstatus: c.dq
        ? 'Disqualified'
        : c.retired
          ? 'Retired'
          : c.done
            ? 'Finished'
            : c.blockAt != null || c.pitHold
              ? 'In pits'
              : e.status === 'ready'
                ? 'Ready'
                : e.status === 'paused'
                  ? 'Paused'
                  : 'On track',
      gaplaps: gapLaps(S, c) || null,
      total: secs(totalTimes(c, S, t, true).heat)
    });
    values.champ = overallPoints(c, S);
    return values;
  }
  const PsKind = (k: string) => (({ push: 'Push', normal: 'Normal', save: 'Save' }) as Record<string, string>)[k] || 'Normal';
  const api = {
    beginFrame,
    gapsOf,
    lapStats,
    contentKey,
    content,
    ordered,
    orderValue,
    overallState,
    classifyLap,
    mean,
    median,
    contrast,
    gapLaps,
    gapText,
    composeValues
  };
  root.Timing = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Timing: typeof TimingLib;
