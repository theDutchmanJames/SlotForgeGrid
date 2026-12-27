// The Endurance Race: teams whose drivers swap in the pits, driving the same car. This file holds the rules and nothing else (no screen, no clock of its own),
// so they can be tested on their own. The race engine (engine.js) keeps one state per car and calls these functions with the time of the race.
//
// Every time is the race clock in milliseconds (the paused time is not in it) and every lap count is the number of laps the car has driven.
// A stint is the time one driver is at the wheel. "unit" is how the setup counts: in minutes, in laps or (1.35.1) in distance (metres: the laps of a car times the length of its lane; stints, swaps,
// the shortest and longest stint, the totals of a driver). The functions that look at the stint take the distance the car has driven (m, metres) as their last argument; only a count in distance uses it.
// (TypeScript, phase 2) the race engine, its state and the roster are typed when engine.js and race.js are converted: until then these functions take them untyped
const EnduranceLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): RaceLimit, Distance and Speed are read from it and Endurance is set on it
  const RaceLimit = typeof module !== 'undefined' ? require!('./racelimit.js') : root.RaceLimit; // (what limits a race)
  const num = (v: string | number | null | undefined, d: number) =>
    v === '' || v === null || !Number.isFinite(Number(v)) ? d : Math.max(0, Number(v));
  const MODES = ['every', 'moments', 'free'],
    NEXT = ['order', 'chosen', 'random'],
    CONFIRM = ['both', 'sensor', 'button'];
  const EPS = 1e-9;

  // "30, 1:30:00, 2:00:00" -> [30, 90, 120] minutes (a number is minutes, m:ss is minutes and seconds, h:mm:ss is hours, minutes and seconds). For laps only whole numbers count; for a distance (metres)
  // any number above zero, with a point or a comma for the decimals ("12.5").
  // The moments are sorted and each is there once; anything that is not a number above zero is left out.
  function parseMoments(text: string | null | undefined, unit: string) {
    const out: number[] = [];
    String(text ?? '')
      .split(/[;,\s]+/)
      .filter(Boolean)
      .forEach(tok => {
        let n = NaN;
        if (unit === 'laps') n = /^\d+$/.test(tok) ? Number(tok) : NaN;
        else if (unit === 'distance') n = /^\d+(?:\.\d+)?$/.test(tok) ? Number(tok) : NaN;
        else if (/^\d+(?:[.,]\d+)?$/.test(tok)) n = Number(tok.replace(',', '.'));
        else {
          const m = /^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/.exec(tok);
          if (m) n = m[3] === undefined ? Number(m[1]) + Number(m[2]) / 60 : Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) / 60;
        }
        if (Number.isFinite(n) && n > 0) out.push(Math.round(n * 1e6) / 1e6);
      });
    return Array.from(new Set(out)).sort((a, b) => a - b);
  }

  // The rules of a race setup (the fields of the Endurance folder). Gives null for a race setup that is not an Endurance Race.
  function clean(s: any) {
    // any: a race setup: its Endurance fields are read by name
    if (!s || s.sessionType !== 'endurance') return null;
    // 1.35.1: counted in distance, the lengths come from the fields of their own (swapEveryDist, ... in metres); where says whether a swap is due at the next crossing of the line ('line') or at the distance itself, anywhere ('anywhere')
    const unit = s.swapUnit === 'laps' ? 'laps' : s.swapUnit === 'distance' ? 'distance' : 'minutes',
      dist = unit === 'distance',
      dflt = dist ? 50 : unit === 'laps' ? 20 : 30,
      every = num(dist ? s.swapEveryDist : s.swapEvery, dflt);
    const of = (a: string, b: string) => num(dist ? s[b] : s[a], 0);
    return {
      on: true,
      unit,
      mode: MODES.includes(s.swapMode) ? s.swapMode : 'every',
      every: every > 0 ? every : dflt,
      moments: parseMoments(dist ? s.swapMomentsDist : s.swapMoments, unit),
      stintMin: of('stintMin', 'stintMinDist'),
      stintMax: of('stintMax', 'stintMaxDist'),
      totalMin: of('totalMin', 'totalMinDist'),
      totalMax: of('totalMax', 'totalMaxDist'),
      warn: num(dist ? s.swapWarnDist : s.swapWarn, dist ? 10 : 1),
      ...(dist ? { where: s.swapWhere === 'anywhere' ? 'anywhere' : 'line', disp: 'm' } : {}),
      confirm: CONFIRM.includes(s.swapConfirm) ? s.swapConfirm : 'both',
      seconds: num(s.swapSeconds, 10),
      next: NEXT.includes(s.swapNext) ? s.swapNext : 'order',
      grace: num(s.swapGrace, 30),
      penalty: Math.floor(num(s.swapPenalty, 0)),
      repeat: num(s.swapRepeat, 0),
      late: s.swapLate === 'stop' ? 'stop' : 'count',
      early: s.swapEarly === 'penalty' ? 'penalty' : 'allow',
      minPenalty: Math.floor(num(s.minPenalty, 0))
    };
  }

  // The race setup as the race screen works with it: an Endurance Race is raced as the kind of race it is made of (a race by laps, a timed race or heats),
  // with the rules of the swaps in setup.endurance; setup.ofType keeps what it really is. Any other setup is given back as it is.
  function effective(setup: any) {
    // any: a race setup, given back as the race screen works with it (with its Endurance rules)
    if (setup && setup.sessionType === 'race' && setup.raceBy === 'time') return RaceLimit.effective(setup); // (1.62.0: a Race limited by a time is raced as a Timed race)
    if (!setup || setup.sessionType !== 'endurance') return RaceLimit.scoring(setup); // (1.65.0: heats limited by a time have their own scoring choice)
    const by =
      setup.enduranceBy === 'laps' || setup.enduranceBy === 'distance' ? 'race' : setup.enduranceBy === 'heats' ? 'heats' : 'timed';
    return RaceLimit.scoring({
      ...setup,
      sessionType: by,
      ofType: 'endurance',
      endurance: clean(setup),
      raceBy: setup.enduranceBy === 'distance' ? 'distance' : 'laps',
      ...(by === 'heats' ? { participants: 'teams' } : {}) // (review: also a setup saved with a lane rotation, which is gone: heats.ts oldRotation)
    }); // (raceBy: a long race by distance is a race by distance)
  }

  const cur = (st: { stints: SF.EnduranceStint[] }) => st.stints[st.stints.length - 1];
  const isOpen = (s: SF.EnduranceStint) => s.ms1 === undefined; // (a stint that has not ended: the one at the wheel; after the end of the race every stint is closed)
  // the state of a car at the start of the race: the driver who starts (the first of the roster when the given one is not in it)
  function newCar(_cfg: SF.EnduranceSettings, roster: SF.RosterDriver[] | null | undefined, startId?: string) {
    const ids: (string | undefined)[] = (roster || []).map((r: SF.RosterDriver) => r.id),
      d = ids.includes(startId) ? startId : ids[0] || '';
    return {
      d,
      stints: [{ d, ms0: 0, l0: 0, m0: 0 }],
      tot: {},
      mi: 0,
      due: null,
      pen: 0,
      nextId: '',
      picked: false,
      swaps: 0,
      lost: false,
      warned: false
    };
  }
  const unitMs = (cfg: SF.EnduranceSettings, ms: number, laps: number, m?: number) =>
    cfg.unit === 'laps' ? laps : cfg.unit === 'distance' ? m || 0 : ms / 60000;
  // what a driver has driven in the stints that are over, and in the one that goes on
  const driven = (st: SF.EnduranceState, id: string, el: number, laps: number, m?: number) => {
    const t = st.tot[id] || { ms: 0, laps: 0, m: 0 },
      s = cur(st);
    return s.d === id && isOpen(s)
      ? { ms: t.ms + (el - s.ms0), laps: t.laps + (laps - s.l0), m: (t.m || 0) + ((m || 0) - (s.m0 || 0)) }
      : { ms: t.ms, laps: t.laps, m: t.m || 0 };
  };

  // How the stint is going: the progress, and whether a swap is due. Changes nothing.
  //   state: 'ok' | 'soon' (due within the warning) | 'due' (the swap has to be made) | 'overdue' (not made within the grace time)
  //   left: how much of the unit is left until the swap is due (negative when it is overdue; null when nothing makes a swap due, in a free swap without a longest stint)
  //   why: what makes the swap due ('interval', 'moment', 'max' or 'total'); allowed: the shortest stint is over, so a swap is fine; over: seconds since the swap was due
  function look(cfg: SF.EnduranceSettings, st: SF.EnduranceState, el: number, laps: number, m?: number) {
    const s = cur(st),
      ms = el - s.ms0,
      nl = laps - s.l0,
      nm = Math.max(0, (m || 0) - (s.m0 || 0));
    const meas = unitMs(cfg, ms, nl, nm),
      pos = unitMs(cfg, el, laps, m),
      mine = driven(st, s.d, el, laps, m),
      total = unitMs(cfg, mine.ms, mine.laps, mine.m);
    const reasons = [];
    if (cfg.mode === 'every') reasons.push({ why: 'interval', left: cfg.every - meas });
    if (cfg.mode === 'moments' && cfg.moments[st.mi] !== undefined) reasons.push({ why: 'moment', left: cfg.moments[st.mi] - pos });
    if (cfg.stintMax > 0) reasons.push({ why: 'max', left: cfg.stintMax - meas });
    if (cfg.totalMax > 0) reasons.push({ why: 'total', left: cfg.totalMax - total });
    const first = reasons.length ? reasons.reduce((a, b) => (b.left < a.left ? b : a)) : null;
    const due = !!st.due || (!!first && first.left <= EPS);
    // the moment it became due: exactly, when the unit is time (the swap was due before this look); for laps it is now
    const dueMs = st.due ? st.due.ms : due ? (cfg.unit === 'minutes' && first ? el + first.left * 60000 : el) : null;
    const over = due ? Math.max(0, (el - dueMs!) / 1000) : 0,
      overdue = due && over >= cfg.grace - EPS;
    const left = st.due ? (first ? first.left : 0) : first ? first.left : null;
    const soon = !due && first !== null && first.left <= cfg.warn + EPS;
    return {
      state: overdue ? 'overdue' : due ? 'due' : soon ? 'soon' : 'ok',
      due,
      overdue,
      soon,
      left,
      why: st.due ? st.due.why : first ? first.why : '',
      dueMs,
      over,
      meas,
      pos,
      total,
      allowed: due || meas + EPS >= cfg.stintMin,
      stintMs: ms,
      stintLaps: nl,
      stintM: nm
    };
  }

  // The look at a moment of the race, and what changed since the last one (the state is changed): { look, events }.
  //   events: { type: 'soon' } once per stint, { type: 'due', why } when the swap has to be made, { type: 'late', n, total } for every penalty that is owed (n new ones, total so far)
  // st.lost says that laps are not counted any more (the swap is overdue and the setup stops counting).
  function step(cfg: SF.EnduranceSettings, st: SF.EnduranceState, el: number, laps: number, m?: number) {
    let l = look(cfg, st, el, laps, m);
    const events = [];
    if (l.soon && !st.warned) {
      st.warned = true;
      events.push({ type: 'soon' });
    }
    if (l.due && !st.due) {
      st.due = { ms: l.dueMs!, laps, why: l.why };
      events.push({ type: 'due', why: l.why });
      l = look(cfg, st, el, laps, m);
    }
    if (l.overdue) {
      const owed = cfg.repeat > 0 ? 1 + Math.floor(Math.max(0, l.over - cfg.grace + EPS) / cfg.repeat) : 1;
      if (owed > st.pen) {
        events.push({ type: 'late', n: owed - st.pen, total: owed });
        st.pen = owed;
      }
      if (cfg.late === 'stop') st.lost = true;
    }
    return { look: l, events };
  }

  // Who may step in next: every driver of the roster, and whether he can. busy: ids of drivers who are at the wheel of another car in this race.
  function choices(
    cfg: SF.EnduranceSettings,
    st: SF.EnduranceState,
    roster: SF.RosterDriver[] | null | undefined,
    busy: Set<string> | string[] | null | undefined,
    el: number,
    laps: number,
    m?: number
  ) {
    const at = cur(st).d,
      b = busy instanceof Set ? busy : new Set(busy || []);
    return (roster || []).map((r: SF.RosterDriver) => {
      if (r.id === at) return { id: r.id, ok: false, why: 'is at the wheel' };
      if (b.has(r.id)) return { id: r.id, ok: false, why: 'drives for another team now' };
      const dr = cfg.totalMax > 0 ? driven(st, r.id, el, laps, m) : null;
      if (dr && unitMs(cfg, dr.ms, dr.laps, dr.m) + EPS >= cfg.totalMax)
        return { id: r.id, ok: false, why: 'has driven the longest total' };
      return { id: r.id, ok: true, why: '' };
    });
  }
  // The driver who steps in: in turn (the next in the roster who can), or by lot among those who can. When nobody can (everybody else is at the longest total), a driver who is free
  // steps in anyway; '' when there is nobody (a team with one driver, or the others are driving for other teams).
  function suggest(
    cfg: SF.EnduranceSettings,
    st: SF.EnduranceState,
    roster: SF.RosterDriver[] | null | undefined,
    busy: Set<string> | string[] | null | undefined,
    el: number,
    laps: number,
    rnd: (() => number) | null | undefined,
    m?: number
  ) {
    const list = roster || [],
      at = cur(st).d,
      k = choices(cfg, st, list, busy, el, laps, m),
      ok = k.filter(x => x.ok).map(x => x.id);
    const free = k.filter(x => x.why !== 'is at the wheel' && x.why !== 'drives for another team now').map(x => x.id);
    const pool = ok.length ? ok : free;
    if (!pool.length) return '';
    if (cfg.next === 'random') return pool[Math.min(pool.length - 1, Math.floor((rnd || Math.random)() * pool.length))];
    const from = Math.max(
      0,
      list.findIndex((r: SF.RosterDriver) => r.id === at)
    );
    for (let n = 1; n < list.length; n++) {
      const id = list[(from + n) % list.length].id;
      if (pool.includes(id)) return id;
    }
    return pool[0];
  }

  // The swap is made: the stint ends, the next driver starts. o: { el, laps, m (the distance driven, metres), to (the driver who steps in; else the one that was picked, else the suggestion), by ('sensor' | 'button'), busy, rnd, roster }
  // Gives { ok, from, to, early (before the shortest stint), over (the driver who steps in is past the longest total), stintMs, stintLaps, stintM, due (the swap was due) } or { ok: false, error }.
  function swap(cfg: SF.EnduranceSettings, st: SF.EnduranceState, o: SF.EnduranceSwapInput) {
    const roster = o.roster || [],
      s = cur(st),
      at = s.d,
      l = look(cfg, st, o.el, o.laps, o.m);
    const k = choices(cfg, st, roster, o.busy, o.el, o.laps, o.m);
    let to = o.to || (st.picked || cfg.next === 'random' ? st.nextId : '') || '',
      c = k.find(x => x.id === to); // (in turn, the driver is worked out now: who is free may have changed since he was planned)
    if (!c || to === at || c.why === 'drives for another team now') {
      // nobody was named, or the one who was meant cannot: the driver in turn (or by lot) who can
      to = suggest(cfg, st, roster, o.busy, o.el, o.laps, o.rnd, o.m);
      c = k.find(x => x.id === to);
      if (!to) return { ok: false, error: 'nobody to step in' };
    }
    const over = c!.why === 'has driven the longest total';
    const m1 = o.m || 0,
      stintM = Math.max(0, m1 - (s.m0 || 0));
    s.ms1 = o.el;
    s.l1 = o.laps;
    s.m1 = m1;
    s.by = o.by || 'button';
    const t = st.tot[at] || { ms: 0, laps: 0, m: 0 };
    st.tot[at] = { ms: t.ms + (o.el - s.ms0), laps: t.laps + (o.laps - s.l0), m: (t.m || 0) + stintM };
    st.stints.push({ d: to, ms0: o.el, l0: o.laps, m0: m1 });
    st.d = to;
    const pos = unitMs(cfg, o.el, o.laps, m1);
    while (cfg.moments[st.mi] !== undefined && cfg.moments[st.mi] <= pos + EPS) st.mi++;
    st.due = null;
    st.pen = 0;
    st.lost = false;
    st.warned = false;
    st.nextId = '';
    st.picked = false;
    st.swaps++;
    return { ok: true, from: at, to, early: !l.allowed, over, due: l.due, stintMs: o.el - s.ms0, stintLaps: o.laps - s.l0, stintM };
  }

  // The race is over: the stint at the wheel ends with it (what the driver drove is then in his total, and the stints no longer go on).
  function close(_cfg: SF.EnduranceSettings, st: SF.EnduranceState, el: number, laps: number, m?: number) {
    const s = cur(st);
    if (!isOpen(s)) return false;
    s.ms1 = el;
    s.l1 = laps;
    s.m1 = m || 0;
    s.by = s.by || 'end';
    const t = st.tot[s.d] || { ms: 0, laps: 0, m: 0 };
    st.tot[s.d] = { ms: t.ms + (el - s.ms0), laps: t.laps + (laps - s.l0), m: (t.m || 0) + Math.max(0, (m || 0) - (s.m0 || 0)) };
    return true;
  }

  // The Race Director picks the driver who steps in next (only a driver of the roster who is not at the wheel). Gives true when it was taken.
  function pick(
    _cfg: SF.EnduranceSettings,
    st: SF.EnduranceState,
    roster: SF.RosterDriver[] | null | undefined,
    id: string,
    busy: Set<string> | string[] | null | undefined
  ) {
    if (!(roster || []).some((r: SF.RosterDriver) => r.id === id) || id === cur(st).d) return false;
    if ((busy instanceof Set ? busy : new Set(busy || [])).has(id)) return false;
    st.nextId = id;
    st.picked = true;
    return true;
  }
  // Keeps the driver who is next up to date: in turn, a pick of the Race Director stays while it is possible; by lot the driver is drawn once the swap is due.
  function plan(
    cfg: SF.EnduranceSettings,
    st: SF.EnduranceState,
    roster: SF.RosterDriver[] | null | undefined,
    busy: Set<string> | string[] | null | undefined,
    el: number,
    laps: number,
    rnd: (() => number) | null | undefined,
    m?: number
  ) {
    const k = choices(cfg, st, roster, busy, el, laps, m),
      good = (id: string) => !!id && (k.find(x => x.id === id) || {}).ok === true;
    if (st.picked && good(st.nextId)) return st.nextId; // (the Race Director picked a driver, and he can step in)
    st.picked = false;
    if (cfg.next === 'random') {
      // nobody is drawn before the swap is due; the driver who was drawn stays while he can step in
      if (!st.due) st.nextId = '';
      else if (!good(st.nextId)) st.nextId = suggest(cfg, st, roster, busy, el, laps, rnd, m);
      return st.nextId;
    }
    st.nextId = suggest(cfg, st, roster, busy, el, laps, rnd, m);
    return st.nextId;
  }

  // The stints so far, the one that goes on included (it has no end yet): [{ d, ms0, l0, m0, ms1, l1, m1, ms, laps, m, by, now }] (m: the metres driven in the stint; 0 when the race has no lane lengths)
  function stints(st: { stints: SF.EnduranceStint[] }, el: number, laps: number, m?: number) {
    return st.stints.map((s: SF.EnduranceStint, n: number) => {
      const last = n === st.stints.length - 1 && isOpen(s),
        ms1 = last ? el : s.ms1!,
        l1 = last ? laps : s.l1!,
        m1 = last ? m || 0 : s.m1 || 0;
      return {
        d: s.d,
        ms0: s.ms0,
        l0: s.l0,
        m0: s.m0 || 0,
        ms1,
        l1,
        m1,
        ms: Math.max(0, ms1 - s.ms0),
        laps: Math.max(0, l1 - s.l0),
        m: Math.max(0, m1 - (s.m0 || 0)),
        by: s.by || '',
        now: last
      };
    });
  }
  // What every driver has driven in all: [{ id, ms, laps, m, now }] in the order of the roster (a driver who is not in it, but did drive, after them)
  function totals(st: SF.EnduranceState, roster: SF.RosterDriver[] | null | undefined, el: number, laps: number, m?: number) {
    const ids = (roster || []).map((r: SF.RosterDriver) => r.id);
    st.stints.forEach((s: SF.EnduranceStint) => {
      if (!ids.includes(s.d)) ids.push(s.d);
    });
    return ids.map((id: string) => {
      const x = driven(st, id, el, laps, m);
      return { id, ms: x.ms, laps: x.laps, m: x.m, now: cur(st).d === id };
    });
  }
  // The driver at the wheel for lap n (counted from 0): the laps that were driven before a swap belong to the driver who left.
  function driverAtLap(st: { stints: SF.EnduranceStint[] }, n: number) {
    for (let i = st.stints.length - 1; i > 0; i--) if (n >= st.stints[i].l0) return st.stints[i].d;
    return st.stints[0].d;
  }
  // Remove a reviewed lap from the count/distance coordinates, preserving actual swap times.
  function removeLap(st: SF.EnduranceState, n: number, length = 0, ms = 0) {
    const lap = (x: number) => (x > n ? x - 1 : x);
    const meters = (x: number) => (length > 0 ? x - Math.min(length, Math.max(0, x - n * length)) : x);
    st.stints.forEach((s: SF.EnduranceStint) => {
      s.l0 = lap(s.l0);
      s.m0 = meters(s.m0 || 0);
      if (s.l1 !== undefined) s.l1 = lap(s.l1);
      if (s.m1 !== undefined) s.m1 = meters(s.m1);
    });
    addUp(st);
    st.cut = (st.cut || []).map(x => ({ l: lap(x.l), ms: x.ms }));
    if (ms > 0) st.cut.push({ l: n, ms });
    if (st.due) st.due.laps = lap(st.due.laps);
  }
  // what every driver drove in the stints that are over, added up again
  function addUp(st: SF.EnduranceState) {
    st.tot = {};
    st.stints.forEach((s: SF.EnduranceStint) => {
      if (isOpen(s)) return;
      const t = st.tot[s.d] || (st.tot[s.d] = { ms: 0, laps: 0, m: 0 });
      t.ms += Math.max(0, s.ms1! - s.ms0);
      t.laps += Math.max(0, s.l1! - s.l0);
      t.m += Math.max(0, (s.m1 || 0) - (s.m0 || 0));
    });
  }
  // the laps swap k (from 1: between stint k and the one after it) can be put on in the review: each of the two drivers keeps at least one lap;
  // null when there is no other lap. laps: the laps of the car
  function swapRange(st: { stints: SF.EnduranceStint[] }, k: number, laps: number) {
    const a = st.stints[k - 1],
      b = st.stints[k];
    if (!a || !b) return null;
    const from = a.l0 + 1,
      to = (b.l1 ?? laps) - 1;
    return from > to || (from === to && b.l0 === from) ? null : { from, to };
  }
  // The review: swap k was really made at another lap (0-based: the first lap of the driver who stepped in), because Swap done was pressed late.
  // The time of the swap and its distance move with the laps in between. back: the time and the distance it had, to put it back as it was.
  function moveSwap(
    st: SF.EnduranceState,
    k: number,
    lap: number,
    laps: number[],
    length = 0,
    back?: { ms: number; m: number },
    start = 0
  ) {
    const a = st.stints[k - 1],
      b = st.stints[k],
      r = swapRange(st, k, laps.length);
    if (!a || !b || !Number.isInteger(lap) || lap === b.l0) return false;
    if (back ? lap < a.l0 || lap > (b.l1 ?? laps.length) : !r || lap < r.from || lap > r.to) return false;
    // the race clock when lap x began, with the laps that were taken out before it
    const at = (x: number) =>
      laps.slice(0, x).reduce((n, t) => n + t, start) + (st.cut || []).reduce((n, q) => n + (q.l < x ? q.ms : 0), 0);
    // (a lap taken out right at the swap was driven before it when the clock of the swap says so)
    const edge = (st.cut || []).reduce((n, q) => n + (q.l === b.l0 ? q.ms : 0), 0),
      from = at(b.l0) + (edge > 0 && b.ms0 >= at(b.l0) + edge ? edge : 0),
      ms = back ? back.ms : Math.max(a.ms0, Math.min(b.ms1 ?? Infinity, b.ms0 + at(lap) - from)),
      m = back ? back.m : length > 0 ? Math.max(a.m0 || 0, Math.min(b.m1 ?? Infinity, (b.m0 || 0) + (lap - b.l0) * length)) : b.m0 || 0;
    b.l0 = a.l1 = lap;
    b.ms0 = a.ms1 = ms;
    b.m0 = a.m1 = m;
    addUp(st);
    st.moved = true;
    return true;
  }
  // The swaps as they stand now, driven again: how many late-swap penalties they owe (n) and which laps were driven with a swap overdue (lost,
  // 0-based). The review compares it before and after a swap is moved, so what this does not know (the exact moment within a lap) falls away.
  // start: the race clock at the start of the first lap; length: metres a lap (swaps counted in distance)
  function lateOf(
    cfg: SF.EnduranceSettings,
    stints: SF.EnduranceStint[],
    laps: number[],
    start = 0,
    length = 0,
    cut: { l: number; ms: number }[] = []
  ) {
    const st = newCar(cfg, [{ id: stints[0]!.d }] as SF.RosterDriver[]) as SF.EnduranceState,
      lost: number[] = [];
    let n = 0,
      at = start;
    stints.forEach((s, k) => {
      const end = s.l1 ?? laps.length,
        until = s.ms1 ?? Infinity;
      for (let l = s.l0; l < end; l++) {
        at += (laps[l] || 0) + cut.reduce((x, q) => x + (q.l === l ? q.ms : 0), 0);
        const el = Math.min(at, until);
        step(cfg, st, el, l, l * length);
        if (st.lost) lost.push(l);
        step(cfg, st, el, l + 1, (l + 1) * length);
      }
      if (Number.isFinite(until)) step(cfg, st, until, end, s.m1 || 0);
      n += st.pen;
      const next = stints[k + 1];
      if (!next) return;
      const c = cur(st);
      Object.assign(c, { ms1: next.ms0, l1: next.l0, m1: next.m0 || 0 });
      const t = st.tot[c.d] || { ms: 0, laps: 0, m: 0 };
      st.tot[c.d] = { ms: t.ms + next.ms0 - c.ms0, laps: t.laps + next.l0 - c.l0, m: (t.m || 0) + (next.m0 || 0) - (c.m0 || 0) };
      st.stints.push({ d: next.d, ms0: next.ms0, l0: next.l0, m0: next.m0 || 0 });
      st.d = next.d;
      const pos = unitMs(cfg, next.ms0, next.l0, next.m0);
      while (cfg.moments[st.mi] !== undefined && cfg.moments[st.mi]! <= pos + EPS) st.mi++;
      Object.assign(st, { due: null, pen: 0, lost: false, warned: false });
    });
    return { n, lost };
  }
  // The driver at the wheel in this race so far: the average lap (without the first lap, laps through the pit lane, laps under a flag and laps
  // marked invalid, as driverresults.ts counts it) and the off-tracks (null when the device does not report them)
  function figures(c: SF.Car, known: boolean) {
    const L = IL(),
      st = c.en!;
    let sum = 0,
      n = 0,
      offs = 0;
    const at = (k: number) => driverAtLap(st, k) === st.d;
    c.laps.forEach((ms, k) => {
      if (k === 0 || !(ms > 0) || !at(k)) return;
      if (
        (c.pitLaps || []).includes(k) ||
        (c.redLaps || []).includes(k) ||
        c.invalid.includes(k) ||
        c.removed.includes(k) ||
        L?.underFlag(c, k) ||
        L?.inPitLane(c, k)
      )
        return;
      sum += ms;
      n++;
    });
    if (known && L) L.deslotsSince(c, 0).forEach(x => x.src === 'device' && at(x.lap) && !c.removed.includes(x.lap) && offs++);
    return { avg: n ? sum / n : null, offs: known ? offs : null };
  }
  // Drivers of the roster who have driven less than the shortest total at the end of the race: [{ id, ms, laps }]. A driver who did not drive at all counts too.
  function short(
    cfg: SF.EnduranceSettings,
    st: SF.EnduranceState,
    roster: SF.RosterDriver[] | null | undefined,
    el: number,
    laps: number,
    m?: number
  ) {
    return totals(st, roster, el, laps, m).filter(
      x => (roster || []).some((r: SF.RosterDriver) => r.id === x.id) && unitMs(cfg, x.ms, x.laps, x.m) + EPS < cfg.totalMin
    );
  }

  // ---- words for the screens ----
  const Dst = () => (typeof module !== 'undefined' ? require!('./distance.js') : root.Distance),
    Spd = () => (typeof module !== 'undefined' ? require!('./speed.js') : root.Speed);
  // a distance (metres) as the setup counts it, in metres or feet as App Settings say (cfg.disp): "50 m", "7.5 m", "164 ft"; one decimal only for a number under 100 that is not a whole one in that unit
  const distText = (cfg: { disp?: string } | null | undefined, v: number) => {
    const ft = cfg && cfg.disp === 'ft',
      x = ft ? v / Spd().M_PER_FT : v,
      whole = Math.abs(x - Math.round(x)) < 0.05;
    return Dst().text(v, ft ? 'ft' : 'm', whole || x >= 100 ? 0 : 1);
  };
  const clock = (ms: number) => {
    const s = Math.max(0, Math.round(ms / 1000)),
      h = Math.floor(s / 3600),
      m = Math.floor((s % 3600) / 60),
      x = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
  };
  // how much is left, as the setup counts it: "12:30" (minutes) or "3 laps"
  const leftText = (cfg: SF.EnduranceSettings, left: number | null) =>
    left === null || left === undefined
      ? ''
      : cfg.unit === 'distance'
        ? distText(cfg, Math.max(0, left))
        : cfg.unit === 'laps'
          ? `${Math.max(0, Math.ceil(left - EPS))} ${Math.max(0, Math.ceil(left - EPS)) === 1 ? 'lap' : 'laps'}`
          : clock(Math.max(0, left) * 60000);
  // how long the setup counts, spoken: "30 minutes", "1 lap"
  const spanText = (cfg: { unit: string; disp?: string }, n: number) => {
    if (cfg.unit === 'distance') return distText(cfg, n);
    const v = Math.round(n * 100) / 100;
    return cfg.unit === 'laps' ? `${v} ${v === 1 ? 'lap' : 'laps'}` : `${v} ${v === 1 ? 'minute' : 'minutes'}`;
  };
  // the rules of a setup in a few words, for under the title of the race: "a swap every 30 minutes", "swaps at 30 minutes, 90 minutes", "a swap when the team chooses (stints of 10 to 40 minutes)"
  function rulesText(cfg: SF.EnduranceSettings | null | undefined) {
    if (!cfg || !cfg.on) return '';
    const sp = (n: number) => spanText(cfg, n),
      bound = (lo: number, hi: number) =>
        lo > 0 && hi > 0
          ? ` (stints of ${sp(lo).replace(/\s*[A-Za-z]+\.?$/, '')} to ${sp(hi)})`
          : hi > 0
            ? ` (a stint of ${sp(hi)} at most)`
            : lo > 0
              ? ` (a stint of ${sp(lo)} at least)`
              : '';
    const where = cfg.unit === 'distance' ? (cfg.where === 'anywhere' ? ' anywhere on the track' : ' at the line') : ''; // (a swap by distance: at the next crossing of the line, or at the distance itself)
    if (cfg.mode === 'every') return `a swap every ${sp(cfg.every)}${where}`;
    if (cfg.mode === 'moments') return cfg.moments.length ? `swaps after ${cfg.moments.map(sp).join(', ')}${where}` : 'no swaps planned';
    return 'a swap when the team chooses' + bound(cfg.stintMin, cfg.stintMax) + where;
  }
  // The progress of the stint of one car, in words, for a screen: { kind: 'ok'|'soon'|'due'|'overdue', text } (look: what Endurance.look gave, or the engine's enLook)
  function chipOf(
    cfg: SF.EnduranceSettings,
    l: { state: string; over: number; lost?: boolean; left: number | null | undefined; allowed: boolean; meas: number }
  ) {
    if (l.state === 'overdue')
      return { kind: 'overdue', text: `SWAP NOW: ${Math.round(l.over)} s late${l.lost ? ', laps not counted' : ''}` };
    if (l.state === 'due') return { kind: 'due', text: 'SWAP NOW' };
    if (l.left === null || l.left === undefined)
      return { kind: l.state, text: l.allowed ? 'Swap when you like' : `Swap from ${leftText(cfg, cfg.stintMin - l.meas)}` };
    if (cfg.mode === 'free' && !l.allowed) return { kind: l.state, text: `Swap from ${leftText(cfg, cfg.stintMin - l.meas)}` };
    return { kind: l.state, text: `Swap in ${leftText(cfg, l.left)}` };
  }
  // The time a driver has driven, as the setup counts it
  // A span as it is said aloud (the audio calls): "5 metres", "1 foot", "16.4 feet"; minutes and laps as spanText has them.
  const WORD = { m: ['metre', 'metres'], ft: ['foot', 'feet'], km: ['kilometre', 'kilometres'], mi: ['mile', 'miles'] };
  const spokenSpan = (cfg: SF.EnduranceSettings, n: number) => {
    const t = spanText(cfg, n);
    if (cfg.unit !== 'distance') return t;
    const q = /^([\d.]+) (m|ft|km|mi)$/.exec(t);
    return q ? `${q[1]} ${(WORD as Record<string, string[]>)[q[2]][Number(q[1]) === 1 ? 0 : 1]}` : t;
  };
  const spentText = (cfg: SF.EnduranceSettings, ms: number, laps: number, m: number) =>
    cfg.unit === 'laps' ? `${laps} ${laps === 1 ? 'lap' : 'laps'}` : cfg.unit === 'distance' ? distText(cfg, m || 0) : clock(ms);

  // What the swap panel shows (the race screen and the Race Director page): one row per car that swaps. eng: a race engine (the real one, or the copy a viewer follows), t: the time of the screen, phase: the phase of the race screen.
  function view(eng: any, lanes: number[], t: number, phase: string) {
    // any: a race engine (the real one, or the copy a viewer follows): its enLook is read as it is
    const cfg = eng && eng.endurance;
    if (!cfg) return { on: false, info: '', rows: [] };
    const racing = phase === 'running' || phase === 'paused',
      rows: SF.EnduranceViewRow[] = [];
    eng.cars.forEach((c: SF.Car, i: number) => {
      if (!c.en || (lanes && !lanes.includes(c.lane))) return;
      const l = eng.enLook(i, t);
      if (!l) return;
      const nameOf = (id: string) => {
          const r = (c.roster || []).find((x: SF.RosterDriver) => x.id === id);
          return r ? r.name || '' : '';
        },
        chip = chipOf(cfg, l);
      rows.push({
        lane: c.lane,
        team: c.teamName || '',
        driver: c.driverName || '',
        next: l.next || '',
        nextName: nameOf(l.next),
        picked: !!l.picked,
        chosen: cfg.next === 'chosen',
        stint: `${clock(l.stintMs)} · ${l.stintLaps} ${l.stintLaps === 1 ? 'lap' : 'laps'}${cfg.unit === 'distance' ? ' · ' + distText(cfg, l.stintM || 0) : ''}`,
        kind: chip.kind,
        chip: chip.text,
        why: l.state === 'due' || l.state === 'overdue' ? whyText(l.why) : '',
        standing: l.standLeft === null || l.standLeft === undefined ? null : Math.ceil(l.standLeft / 1000),
        swaps: l.swaps || 0,
        lost: !!l.lost,
        choices: (l.choices || []).map((x: { id: string; ok: boolean; why: string }) => ({
          id: x.id,
          name: nameOf(x.id),
          ok: x.ok,
          why: x.why
        })),
        totals: (l.totals || []).map((x: { id: string; ms: number; laps: number; m: number; now: boolean }) => ({
          id: x.id,
          name: nameOf(x.id) || '?',
          text: spentText(cfg, x.ms, x.laps, x.m),
          now: !!x.now
        })),
        avg: c.en.fig?.avg ?? null,
        offs: c.en.fig?.offs ?? null,
        // (the shortest total of the race setup: who has not driven it yet, and how much is left)
        todo: !(cfg.totalMin > 0)
          ? []
          : (l.totals || []).flatMap((x: { id: string; ms: number; laps: number; m: number }) => {
              const left = cfg.totalMin - unitMs(cfg, x.ms, x.laps, x.m);
              return left > EPS && (c.roster || []).some((y: SF.RosterDriver) => y.id === x.id)
                ? [{ name: nameOf(x.id) || '?', text: leftText(cfg, left) }]
                : [];
            }),
        least: cfg.totalMin > 0,
        button: { show: cfg.confirm !== 'sensor', disabled: !racing || !l.next, text: l.allowed ? 'Swap done' : 'Swap done (too early)' }
      });
    });
    return { on: rows.length > 0, info: rulesText(cfg), rows };
  }

  const WHY = {
    interval: 'the stint is over',
    moment: 'it is time for the swap',
    max: 'the longest stint is over',
    total: 'the longest total of the driver is reached'
  };
  const whyText = (why: string) => (WHY as Record<string, string>)[why] || '';

  // ---- (race systems rework, BC5-BC7: docs/previews/race-systems-bop-classes-endurance.html, section 4) ----
  // BC5 a swap is a held standstill in the pit lane (engine.ts enSensor: the car stops while a swap is due and is held for the swap seconds,
  // PitHold 'swap'); BC6 the car takes the incoming driver's level (engine.ts enWheel). BC7 the stint profile: what a driver did with the car in
  // one stint, from the incident ledger: the share at full throttle, the deslots, the lane changes a lap, the fuel a lap, the clean pace, the
  // tyre at the end. Null figures: the device does not report them (Carrera: no trigger, no lane changes)
  const IL = (): typeof IncidentLedgerLib | null =>
    (typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger) || null;
  function stintProfile(c: SF.Car | null | undefined, st: { l0: number; l1: number; now?: boolean } | null | undefined) {
    if (!c || !st || !Array.isArray(c.laps)) return null;
    const L = IL(),
      from = Math.max(0, st.l0),
      to = Math.min(c.laps.length, st.l1),
      laps = Math.max(0, to - from);
    const full = (a: number, b: number) => {
      let w = 0,
        sum = 0;
      for (let k = a; k < b; k++) {
        const tr = L ? L.triggerOfLap(c, k) : null;
        if (tr && c.laps[k] > 0) {
          w += c.laps[k];
          sum += c.laps[k] * tr.full;
        }
      }
      return w > 0 ? Math.round(sum / w) : null;
    };
    let lanes: number | null = 0;
    for (let k = from; k < to; k++) {
      const n = L ? L.lanesOfLap(c, k) : null;
      if (n === null) {
        lanes = null;
        break;
      }
      lanes += n;
    }
    const deslots = L ? L.deslotsSince(c, from).filter(x => x.lap < to || (st.now && x.lap >= to)).length : 0;
    const fuel = (c.fuelSamples || []).filter(x => x.lap >= from && x.lap < to);
    const clean: number[] = [];
    for (let k = from; k < to; k++)
      if (c.laps[k] > 0 && !(c.bad && c.bad[k]) && !(c.pitLaps || []).includes(k) && !(L && L.notClean(c, k))) clean.push(c.laps[k]);
    clean.sort((a, b) => a - b);
    const mid = clean.length
      ? clean.length % 2
        ? clean[(clean.length - 1) / 2]
        : (clean[clean.length / 2 - 1] + clean[clean.length / 2]) / 2
      : null;
    return {
      laps,
      full: full(from, to),
      fullTeam: full(0, c.laps.length),
      deslots,
      perDeslot: deslots > 0 ? Math.round(laps / deslots) : null,
      lanes: lanes === null || !laps ? null : Math.round((lanes / laps) * 10) / 10,
      fuel: fuel.length ? Math.round((fuel.reduce((a, x) => a + x.used, 0) / fuel.length) * 100) / 100 : null,
      pace: mid,
      tyre: st.now && Number.isFinite(c.twLife) ? Math.round(c.twLife) : null
    };
  }
  /** the stint card's tiles (BC7): Full throttle, Deslots, Lane changes, Fuel a lap, Clean pace, Tyre at the end */
  function stintTilesHtml(p: ReturnType<typeof stintProfile>, o: { title?: string } = {}) {
    if (!p) return '';
    const esc = (x: unknown) =>
      String(x ?? '').replace(/[&<>"]/g, ch => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[ch]);
    const tile = (label: string, v: string, small: string) =>
      `<div class="stt"><span>${esc(label)}</span><b>${esc(v)}</b><small>${esc(small)}</small></div>`;
    return `<div class="stc en-stint">${o.title ? `<div class="stc-h"><h3>${esc(o.title)}</h3><small>${p.laps} lap${p.laps === 1 ? '' : 's'}</small></div>` : ''}<div class="stc-tiles">${[
      p.full !== null ? tile('Full throttle', `${p.full} %`, `of the time${p.fullTeam !== null ? ` · car ${p.fullTeam} %` : ''}`) : '',
      tile('Deslots', String(p.deslots), p.perDeslot ? `1 per ${p.perDeslot} laps` : p.deslots ? '' : 'none'),
      p.lanes !== null ? tile('Lane changes', String(p.lanes), 'a lap') : '',
      p.fuel !== null ? tile('Fuel a lap', String(p.fuel), p.full !== null ? 'from the trigger' : '') : '',
      p.pace !== null ? tile('Clean pace', (p.pace / 1000).toFixed(2), 'median') : '',
      p.tyre !== null ? tile('Tyre now', `${p.tyre} %`, 'from 100 %') : ''
    ].join('')}</div></div>`;
  }

  const api = {
    stintProfile,
    stintTilesHtml,
    clean,
    effective,
    parseMoments,
    newCar,
    look,
    step,
    choices,
    suggest,
    swap,
    close,
    pick,
    plan,
    stints,
    totals,
    driverAtLap,
    removeLap,
    swapRange,
    moveSwap,
    lateOf,
    figures,
    short,
    clock,
    leftText,
    spanText,
    spokenSpan,
    whyText,
    rulesText,
    chipOf,
    spentText,
    distText,
    view,
    cur,
    MODES,
    NEXT,
    CONFIRM
  };
  root.Endurance = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Endurance: typeof EnduranceLib;
