// Race systems rework, BC3 (docs/previews/race-systems-bop-classes-endurance.html, section 1, option A "Earn your speed"): rookie protection.
// It works for every driver whose level is Kid or Rookie (the driver record, or the level chosen on the Home grid row: car.ccLevel).
//   - the speed is earned during the race: a rookie starts at 75 %, earns +2 % per clean lap up to 88 %, and loses 5 % per deslot (never below
//     the start). A level whose own top speed is under the start (a Kid at 50 %) has both scaled to that top speed, so a Kid earns 43 to
//     50 % and never goes faster than its level; a Rookie (75 %) keeps the full 75 to 88 % (the preview's numbers). "Fixed at the level" (option B) keeps the level's own top speed; the mistakes are forgiven either way
//   - the mistakes: the Damage System's deslot points are halved and 2 more deslots are free (the damage builder reads factors()), and the car
//     has a minimum speed of 6 % so it never stalls in a corner
//   - Carrera: no live speed per car. Between heats a rookie whose heat had no more than 1 (guessed) deslot goes up one speed level, up to the
//     Club level (cuStep, the "Program the field" card of the break, bopcarrera.ts)
// car control (carcontrol.ts) reads the car's state (car.rook): a source 'rookie' instead of the driver level's cap, and the minimum speed.
// Pure functions and attach(R, cfg) for the engine; tested in Node (tests/fairracing.test.ts).
const RookieLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const num = (v: unknown, d: number, lo: number, hi: number) =>
    v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Math.max(lo, Math.min(hi, Number(v)));
  const DEFAULTS = { mode: 'earn', start: 75, max: 88, up: 2, down: 5, deslotPoints: 0.5, free: 2, min: 6 };
  const MODES = [
    ['fixed', 'Fixed at the level'],
    ['earn', 'Earned with clean laps']
  ];
  /** the levels it protects (carcontrol.ts LEVELS keys) */
  const PROTECTED = ['kid', 'rookie'];
  type Cfg = ReturnType<typeof clean>;
  /** rookie protection of a race setup (Race systems › Rookie protection): null when it is off */
  function config(setup: Record<string, unknown> | null | undefined) {
    const s = setup || {};
    if (s.rookie !== 'on') return null;
    return clean({
      mode: s.rookieMode,
      start: s.rookieStart,
      max: s.rookieMax,
      up: s.rookieUp,
      down: s.rookieDown,
      deslotPoints: s.rookieDeslot,
      free: s.rookieFree,
      min: s.rookieMin
    });
  }
  /** a config cleaned (again): the numbers made safe */
  function clean(x: Record<string, unknown> | null | undefined) {
    const o = x || {};
    const start = Math.round(num(o.start, DEFAULTS.start, 10, 100));
    return {
      mode: (o.mode === 'fixed' ? 'fixed' : 'earn') as 'fixed' | 'earn',
      start,
      max: Math.max(start, Math.round(num(o.max, DEFAULTS.max, 10, 100))),
      up: num(o.up, DEFAULTS.up, 0, 20),
      down: num(o.down, DEFAULTS.down, 0, 50),
      deslotPoints: num(o.deslotPoints, DEFAULTS.deslotPoints, 0, 1),
      free: Math.round(num(o.free, DEFAULTS.free, 0, 20)),
      min: Math.round(num(o.min, DEFAULTS.min, 0, 30))
    };
  }
  const fromConfig = (x: unknown) => (x && typeof x === 'object' ? clean(x as Record<string, unknown>) : null);
  /** is the driver of car c protected (a Kid or a Rookie)? */
  const isProtected = (c: { ccLevel?: SF.CarLevel | null } | null | undefined) => !!(c && c.ccLevel && PROTECTED.includes(c.ccLevel.key));
  /** what protection may give a driver: the setup's start and most; a level whose own cap is under the start (a Kid at 50 %) has both scaled
   * to that cap, so it never goes faster than its level (about 43 to 50 %); a Rookie (75 %) keeps the setup's numbers (75 to 88 %) */
  const rangeOf = (c: { ccLevel?: SF.CarLevel | null }, cfg: Cfg) => {
    const cap = c.ccLevel && Number.isFinite(c.ccLevel.pct) ? Number(c.ccLevel.pct) : null,
      f = cap !== null && cap < cfg.start ? cap / cfg.max : 1;
    return { start: Math.round(cfg.start * f), max: Math.round(cfg.max * f) };
  };
  /** the speed a protected driver starts at: earned, the start (scaled to its level); fixed, the level's own top speed */
  const startOf = (c: { ccLevel?: SF.CarLevel | null }, cfg: Cfg) =>
    cfg.mode === 'fixed' && c.ccLevel && Number.isFinite(c.ccLevel.pct) ? Math.round(c.ccLevel.pct) : rangeOf(c, cfg).start;
  /** a new driver at the wheel (the start, a swap): a protected one starts at the start, another has no state */
  function reset(c: SF.Car | null | undefined, x: unknown) {
    const cfg = fromConfig(x);
    if (!c) return;
    if (!cfg || !isProtected(c)) {
      delete c.rook;
      return;
    }
    c.rook = {
      d: String(c.driverId || ''),
      pct: startOf(c, cfg),
      clean: 0,
      deslots: 0,
      lap: Array.isArray(c.laps) ? c.laps.length : 0,
      min: cfg.min
    };
  }
  /** lap k of car c closed: clean (true), with deslots (n), or neither (a pit lap, not judged): the speed it earns or loses. The new state */
  function lap(c: SF.Car, k: number, x: unknown, o: { clean: boolean; deslots: number }) {
    const cfg = fromConfig(x);
    if (!cfg || !isProtected(c)) return null;
    if (!c.rook || c.rook.d !== String(c.driverId || '')) reset(c, cfg);
    const r = c.rook!,
      rg = rangeOf(c, cfg);
    r.lap = k + 1;
    if (o.deslots > 0) {
      r.deslots += o.deslots;
      if (cfg.mode === 'earn') r.pct = Math.max(rg.start, Math.round((r.pct - cfg.down * o.deslots) * 10) / 10);
    } else if (o.clean) {
      r.clean++;
      if (cfg.mode === 'earn') r.pct = Math.min(rg.max, Math.round((r.pct + cfg.up) * 10) / 10);
    }
    return r;
  }
  /** what the Damage System reads (DP1, DP2): deslot points × deslotPoints, freeDeslots more free deslots; 1 and 0 for a driver not protected */
  function factors(c: { ccLevel?: SF.CarLevel | null } | null | undefined, x: unknown) {
    const cfg = fromConfig(x);
    return cfg && isProtected(c) ? { deslotPoints: cfg.deslotPoints, freeDeslots: cfg.free } : { deslotPoints: 1, freeDeslots: 0 };
  }
  /** car c's protection for the screens: its speed now, from and up to, the minimum, the factors; null when not protected */
  function view(c: SF.Car | null | undefined, x: unknown): SF.RookieView | null {
    const cfg = fromConfig(x);
    if (!c || !cfg || !isProtected(c)) return null;
    const f = factors(c, cfg);
    return {
      protected: true,
      pct: c.rook ? c.rook.pct : startOf(c, cfg),
      from: startOf(c, cfg),
      to: cfg.mode === 'earn' ? rangeOf(c, cfg).max : startOf(c, cfg),
      min: cfg.min,
      deslotPoints: f.deslotPoints,
      freeDeslots: f.freeDeslots
    };
  }
  /** (Carrera) the speed level for the next heat: one up after a clean heat (at most 1 deslot), never above the Club level */
  const cuStep = (level: number, deslots: number, club: number) =>
    Number.isInteger(level) && deslots <= 1 && level < club ? Math.min(club, level + 1) : level;

  // ---- the engine ----
  function attach(R: any, cfg: any) {
    // any: the engine's race, given rookieOf here; any: the race config, read by name
    const RC = fromConfig(cfg.rookie);
    R.rookieOf = (i: number) => view(R.cars[i], RC);
    if (!RC) return;
    const IL = (): typeof IncidentLedgerLib => (typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger);
    R.cars.forEach((c: SF.Car) => reset(c, RC));
    R.hook('lap', (i: number, t: number, x: { k: number }) => {
      const c: SF.Car = R.cars[i];
      if (!c || !isProtected(c)) return;
      const n = IL().deslotsOfLap(c, x.k).length,
        judged = IL().cleanLap(c, x.k),
        pit = (c.pitLaps || []).includes(x.k),
        cleanLap = judged !== null ? judged : !c.bad[x.k] && !pit;
      const was = c.rook ? c.rook.pct : null,
        r = lap(c, x.k, RC, { clean: cleanLap && !pit, deslots: n });
      if (r && was !== null && r.pct !== was)
        R.logEvent('rookie', i, t, { pct: r.pct, was, lap: x.k + 1, why: n > 0 ? 'deslot' : 'clean' });
    });
  }

  // ---- words ----
  function rulesText(x: unknown) {
    const cfg = fromConfig(x);
    if (!cfg) return '';
    return `Rookie protection: ${
      cfg.mode === 'earn'
        ? `a Kid or Rookie starts at ${cfg.start} %, earns +${cfg.up} % a clean lap up to ${cfg.max} % and loses ${cfg.down} % a deslot (a Kid: scaled to the Kid level's top speed)`
        : 'a Kid or Rookie keeps the level’s own top speed'
    }; deslot points × ${cfg.deslotPoints}, ${cfg.free} more free deslot${cfg.free === 1 ? '' : 's'}, a minimum speed of ${cfg.min} %`;
  }
  // (the race setup's summary "What an incident costs", incidentledger.ts) the line of rookie protection
  const IL0 = typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger;
  if (IL0 && IL0.costs)
    IL0.costs.add('rookie', 'Rookie protection', (o: SF.IncidentCostInput) => {
      const cfg = config(o.setup as Record<string, unknown>);
      if (!cfg) return null;
      return {
        system: 'Rookie protection',
        incident: 'A deslot (Kid or Rookie)',
        cost: `${cfg.mode === 'earn' ? `−${cfg.down} % top speed, ` : ''}deslot points × ${cfg.deslotPoints}, ${cfg.free} more free`
      };
    });

  const api = { DEFAULTS, MODES, PROTECTED, config, clean, fromConfig, isProtected, reset, lap, factors, view, cuStep, attach, rulesText };
  root.Rookie = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Rookie: typeof RookieLib;
