// SlotForge Grid, race systems rework FF5–FF7 (docs/previews/race-systems-fuel-failures.html, option A): failures that act, earned by abuse,
// with a warning first.
//   FF5 each failure changes the car the way the real fault would (failures.ts DOES): Lift and Coast caps it at 85 %, a puncture fades from
//       95 % by 5 % a lap to 80 %, the brakes drop to 40 %, an engine failure gives 70 % for a lap and then the car limps to the pit lane at
//       15 % (a minimum speed with the pit-side lane forced, so it drives itself in) and is held there; or, as the system chooses, it stops
//       where it is (retired at once). A failure saved before the rework does what its name says, else the setup's one top speed. On Carrera:
//       one J0 step (two for an engine failure; the lap after it struck the car is held where it is by host throttle and retired: it cannot
//       limp to the pit lane by itself, review WT3)
//   FF6 the dice stay, but the chance grows with abuse: re-rolled each lap, an engine failure × 1.2 per 10 % of the race above 60 % at full
//       throttle, a puncture +1.5 % per deslot (Carrera: the guessed deslots only). The chance of a failure over a race driven normally is the
//       chance in the list, spread over the laps (or the time) between its earliest and latest moment
//   FF7 one lap before a failure strikes the commentary warns ("Car 3 sounds rough", event 'failurewarn') and the car loses 3 % (Carrera:
//       the call only)
// Pure functions over a car and the cleaned failures (failures.ts clean); the engine (engine.ts flLap) and car control (carcontrol.ts) call
// them. Tested in Node (tests/racesystemsfuel.test.ts).
const FailureActsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const Fl = (): typeof FailuresLib => (typeof module !== 'undefined' ? require!('./failures.js') : root.Failures);
  const IL = (): typeof IncidentLedgerLib => (typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger);
  /** a puncture loses this much a lap, down to FADE_TO */
  const FADE_STEP = 5,
    FADE_TO = 80;
  /** a limping car drives itself into the pit lane at this speed (top and minimum, %) */
  const LIMP_PCT = 15;
  /** the warning lap costs this much (%) */
  const WARN_DROP = 3;
  /** an engine failure grows above this share of the race at full throttle (%), per this much */
  const ABUSE_FROM = 60,
    ABUSE_PER = 10;
  type ActOpts = { flat?: number; brakeFlat?: number; pitSide?: string };
  type Act = { pct: number; brake: number; min: number; lane: '' | 'up' | 'down'; phase: string; does: string };
  /**
   * (FF5, FF7) what the failure of a car does to it now, or null when it has none. o: { flat (the setup's top speed with a failure, for a
   * failure that does not say), brakeFlat (its brake for a brake failure that does not say), pitSide ('up' or 'down': the lane that leads to the
   * pit lane) }. phase: warn, cap, fade, brake, flat, limp (driving itself to the pit lane) or held (a limping car in the pit lane)
   */
  function act(car: Partial<SF.Car> | null | undefined, o: ActOpts = {}): Act | null {
    if (!car || car.done || car.retired) return null;
    const f = car.fail;
    if (!f) {
      return car.failWarn ? { pct: 100 - WARN_DROP, brake: 100, min: 0, lane: '', phase: 'warn', does: '' } : null;
    }
    const does = Fl().doesOf(f),
      base = Number.isFinite(Number(f.pct)) ? Math.max(0, Math.min(100, Number(f.pct))) : Fl().pctDefault(does),
      since = Math.max(0, (Array.isArray(car.laps) ? car.laps.length : 0) - (Number(f.lap) || 0)),
      out = (pct: number, brake: number, phase: string, min = 0, lane: '' | 'up' | 'down' = ''): Act => ({
        pct: Math.max(0, Math.min(100, Math.round(pct))),
        brake: Math.max(0, Math.min(100, Math.round(brake))),
        min,
        lane,
        phase,
        does
      });
    switch (does) {
      case 'cap':
        return out(base ?? 85, 100, 'cap');
      case 'fade': {
        const start = base ?? 95;
        return out(Math.max(Math.min(start, FADE_TO), start - FADE_STEP * since), 100, 'fade');
      }
      case 'brake':
        return out(100, base ?? 40, 'brake');
      case 'limp':
        if (since < 1) return out(base ?? 70, 100, 'limp-first');
        if (car.blockAt !== null && car.blockAt !== undefined) return out(0, 100, 'held');
        return out(LIMP_PCT, 100, 'limp', LIMP_PCT, o.pitSide === 'up' ? 'up' : 'down');
      default: {
        const brake = /brake/i.test(String(f.name || '')) ? (o.brakeFlat ?? 50) : 100;
        return out(o.flat ?? 60, brake, 'flat');
      }
    }
  }
  /** (FF5 option B) an engine failure of a system whose retiring car stops where it is: the lap after it struck, it retires on the spot */
  const stopsNow = (car: Partial<SF.Car> | null | undefined, rule: SF.FailRule | null | undefined, retire: string | undefined) =>
    !!car &&
    !!car.fail &&
    !!rule &&
    retire === 'stop' &&
    rule.action !== 'repair' &&
    Fl().doesOf(car.fail) === 'limp' &&
    (Array.isArray(car.laps) ? car.laps.length : 0) - (Number(car.fail.lap) || 0) >= 1;

  // ---- FF6 the chance grows with abuse ----
  /** what a car has done so far that loads the dice: its share of the race at full throttle (%, from the trigger of its laps; null without
   * the trigger) and its deslots */
  function abuseOf(car: Partial<SF.Car> | null | undefined) {
    const tr = car && car.ledger && Array.isArray(car.ledger.tr) ? car.ledger.tr.filter(Array.isArray) : [];
    const full = tr.length ? Math.round((tr.reduce((a, v) => a + (v as [number, number])[1], 0) / tr.length) * 10) / 10 : null;
    return { full, deslots: IL().deslotsSince(car as SF.Car | null | undefined).length };
  }
  /** (FF6) the chance (%) of failure rule f over a race for a car that did `a`: × engineX per 10 % above 60 % at full throttle (an engine),
   * + punctureAdd per deslot (a puncture); fixed: the chance as it is */
  function chanceOf(
    f: SF.FailRule,
    cfg: { chance?: string; engineX?: number; punctureAdd?: number } | null | undefined,
    a: { full: number | null; deslots: number },
    factor = 1
  ) {
    let p = Math.max(0, Number(f.chance) || 0);
    if (cfg && cfg.chance === 'abuse') {
      const does = Fl().doesOf(f);
      if (does === 'limp' && a.full !== null && a.full > ABUSE_FROM) p *= Math.pow(cfg.engineX ?? 1.2, (a.full - ABUSE_FROM) / ABUSE_PER);
      if (does === 'fade') p += (cfg.punctureAdd ?? 1.5) * Math.max(0, a.deslots);
    }
    return Math.min(100, Math.round(p * Math.max(0, factor) * 100) / 100);
  }
  /** the chance of one lap that is `share` (0–1) of the window, for a chance p (%) over the whole window */
  function lapChance(p: number, share: number) {
    const q = Math.max(0, Math.min(1, p / 100)),
      s = Math.max(0, Math.min(1, share));
    return q >= 1 ? (s > 0 ? 1 : 0) : 1 - Math.pow(1 - q, s);
  }
  /**
   * (FF6) the lap a car just finished: which failure (index in the list) strikes next, or -1. o: { laps (the car's laps now), limit (the laps
   * of the race, 0: by time), elapsed and timeMs (the race clock and the race's time, ms), lapMs (this lap), factor (the car's Failure
   * factor), had (the failures it had), count (how many it had), rnd }. Window: from–to % of the race; never so late it would come on the
   * last lap, never in the first
   */
  function lapRoll(
    car: Partial<SF.Car>,
    cfg: SF.FailureSettings | null | undefined,
    o: {
      laps: number;
      limit: number;
      elapsed: number;
      timeMs: number;
      lapMs: number;
      factor?: unknown;
      had?: number[];
      count?: number;
      rnd: () => number;
    }
  ) {
    if (!cfg || cfg.chance !== 'abuse' || !Array.isArray(cfg.list) || !cfg.list.length) return -1;
    if ((o.count || 0) >= cfg.max) return -1;
    let share = 0;
    if (o.limit > 0) {
      const lo = Math.max(1, Math.ceil((cfg.from / 100) * o.limit) - 1),
        hi = Math.min(o.limit - 2, Math.floor((cfg.to / 100) * o.limit) - 1);
      if (o.limit < 3 || o.laps < lo || o.laps > hi || hi < lo) return -1;
      share = 1 / (hi - lo + 1);
    } else if (o.timeMs > 0) {
      const lo = (cfg.from / 100) * o.timeMs,
        hi = (cfg.to / 100) * o.timeMs;
      if (o.elapsed < lo || o.elapsed > hi || !(o.lapMs > 0)) return -1;
      share = Math.min(1, o.lapMs / Math.max(1, hi - lo));
    } else return -1;
    const a = abuseOf(car),
      factor = Fl().factorOf(o.factor),
      had = o.had || [];
    for (let k = 0; k < cfg.list.length; k++) {
      if (had.includes(k)) continue;
      const p = chanceOf(cfg.list[k], cfg, a, factor);
      if (p > 0 && o.rnd() < lapChance(p, share)) return k;
    }
    return -1;
  }
  /** (Carrera) the J0 steps of a car's failure: one, two for an engine failure (the call only for the warning lap) */
  function cuSteps(car: Partial<SF.Car> | null | undefined) {
    if (!car || !car.fail || car.done || car.retired) return 0;
    return Fl().doesOf(car.fail) === 'limp' ? 2 : 1;
  }
  /** (Race Control) the chance of each failure for a car now, in words: "Engine 3.4 % · Puncture 11 %" */
  function riskText(car: Partial<SF.Car> | null | undefined, cfg: SF.FailureSettings | null | undefined) {
    if (!car || !cfg || !Array.isArray(cfg.list)) return '';
    const a = abuseOf(car),
      factor = Fl().factorOf(car.failureFactor);
    return cfg.list
      .filter(f => Fl().doesOf(f) === 'limp' || Fl().doesOf(f) === 'fade')
      .map(f => `${f.name.replace(/,.*$/, '')} ${chanceOf(f, cfg, a, factor)} %`)
      .join(' · ');
  }
  /** a failure's act in words, for the form and the help: "Top speed 85 % until the stop", "95 % → −5 % a lap, to 80 %" */
  function doesText(f: Partial<SF.FailRule> | null | undefined, retire?: string) {
    if (!f) return '';
    const does = Fl().doesOf(f),
      p = Number.isFinite(Number(f.pct)) ? Number(f.pct) : Fl().pctDefault(does);
    switch (does) {
      case 'cap':
        return `Top speed ${p} % until the stop`;
      case 'fade':
        return `${p} % → −${FADE_STEP} % a lap, to ${Math.min(Number(p), FADE_TO)} %`;
      case 'brake':
        return `Brake ${p} %`;
      case 'limp':
        return retire === 'stop' ? `${p} %, then stops where it is` : `${p} %, then limps to the pit lane at ${LIMP_PCT} %`;
      default:
        return "The setup's top speed with a failure";
    }
  }

  // ---- the race setup's summary "What an incident costs" (incidentledger.ts costs) ----
  const ILc: typeof IncidentLedgerLib | null =
    (typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger) || null;
  const Dm = () => (typeof module !== 'undefined' ? require!('./damage.js') : root.Damage);
  if (ILc)
    ILc.costs.add('damage', 'Car failures', o => {
      const rec = o.setup && o.setup.damageSystem ? o.find('damagesystems', o.setup.damageSystem) : null,
        cfg = rec ? (Dm().clean(rec) as { failures?: SF.FailureSettings } | null) : null,
        F = cfg && cfg.failures;
      if (!F || F.chance !== 'abuse') return null;
      const out: SF.IncidentCostLine[] = [];
      if (F.list.some(f => Fl().doesOf(f) === 'fade') && F.punctureAdd > 0)
        out.push({ system: 'Car failures', incident: 'A deslot', cost: `+${F.punctureAdd} % chance of a puncture` });
      if (F.list.some(f => Fl().doesOf(f) === 'limp') && F.engineX > 1)
        out.push({
          system: 'Car failures',
          incident: 'Full throttle over 60 % of the race (oXigen)',
          cost: `engine failure chance × ${F.engineX} per 10 %`
        });
      return out;
    });

  const api = {
    FADE_STEP,
    FADE_TO,
    LIMP_PCT,
    WARN_DROP,
    ABUSE_FROM,
    ABUSE_PER,
    act,
    stopsNow,
    abuseOf,
    chanceOf,
    lapChance,
    lapRoll,
    cuSteps,
    riskText,
    doesText
  };
  root.FailureActs = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var FailureActs: typeof FailureActsLib;
