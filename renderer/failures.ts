// Car Failures (1.43.0): a part of the Damage System. A failure is something that happens to a car at random during a race (a slow puncture, no brakes, an engine that gives up), not through a hit.
// This file holds the rules and nothing else (no screen, no clock of its own), so they can be tested on their own. The race engine (engine.js) rolls the failures of every car when the race starts,
// starts them at their moment and lets the stop in the pits clear them; the forms (database.js) use the defaults and the texts; the Car Failure widget (timing.js) shows the state.
//
// A failure has a name, a damage level it borrows its rules from (pit whenever you can or as fast as you can, a deadline in laps, and what the stop does: repair, retire or disqualify the car),
// a chance (the chance in percent that a car gets this failure at some point in the race) and its own seconds to stand still on the sensor in the pits. The failure does not add damage points.
// the race engine (engine.ts createRace) and a car of it, as the failures read them
type FailEngine = SF.Race;
type FailCar = SF.Car;
/** a failure as the engine uses it (cleaned) */
type FailRule = {
  name: string;
  level?: string;
  /** whether its level was found, and whether it kept the rules it borrowed before (clean) */
  levelFound?: boolean;
  rulesKept?: boolean;
  chance: number;
  seconds: number;
  ms?: number;
  urgent?: boolean;
  within?: number;
  action?: string;
  rules?: unknown;
  /** (race systems rework FF5) what the car does: 'cap', 'fade', 'brake', 'limp' or 'flat' (the setup's one top speed for every failure) */
  does?: string;
  /** its number: the top speed of a cap, the start of a fade, the brake of a brake failure, the first top speed of a limp (%) */
  pct?: number;
};
const FailuresLib = (function (root: any) {
  // any: the page's window or Node's globalThis: the module is set on it by name
  const num = (v: unknown, d: number): number =>
    v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Math.max(0, Number(v));
  const round2 = (x: number): number => Math.round(x * 100) / 100;

  // what a new Damage System starts with (they borrow the rules of the default levels of damage.js: Light, Heavy and Critical damage)
  // (race systems rework FF5, docs/previews/race-systems-fuel-failures.html) each failure acts in its own way (does, with its number pct):
  // Lift and Coast caps the car at 85 %, a puncture fades from 95 % by 5 % a lap to 80 %, the brakes drop to 40 %, an engine failure gives 70 %
  // and then the car limps to the pit lane at 15 % (or stops where it is: the system's choice)
  const DEFAULT_FAILURES = [
    { name: 'Lift and Coast', level: 'Light damage', chance: 10, seconds: 5, does: 'cap', pct: 85 },
    { name: 'Slow Puncture', level: 'Heavy damage', chance: 5, seconds: 10, does: 'fade', pct: 95 },
    { name: 'Brakes not working', level: 'Heavy damage', chance: 4, seconds: 15, does: 'brake', pct: 40 },
    { name: 'Engine Failure, Box to Retire', level: 'Critical damage', chance: 2, seconds: 0, does: 'limp', pct: 70 }
  ];
  /** (FF5) what a failure can do, with its number's default and its words */
  const DOES: [string, string, number | null][] = [
    ['cap', 'Top speed capped until the stop', 85],
    ['fade', 'Top speed fades 5 % a lap, to 80 %', 95],
    ['brake', 'The brake drops', 40],
    ['limp', 'Top speed drops, then the car limps to the pit lane', 70],
    ['flat', "The setup's top speed with a failure", null]
  ];
  const DOES_KEYS = DOES.map(d => d[0]);
  /** (FF5) what a failure does when it does not say (a system saved before the rework): from its name, else the setup's one top speed */
  function doesOf(f: { does?: unknown; name?: unknown } | null | undefined): string {
    if (f && typeof f.does === 'string' && DOES_KEYS.includes(f.does)) return f.does;
    const n = String((f && f.name) || '');
    if (/punct|\btyre|\btire/i.test(n)) return 'fade';
    if (/brake/i.test(n)) return 'brake';
    if (/engine|gearbox|motor/i.test(n)) return 'limp';
    if (/lift|coast/i.test(n)) return 'cap';
    return 'flat';
  }
  const pctDefault = (does: string) => (DOES.find(d => d[0] === does) || DOES[DOES.length - 1])[2];
  const DEFAULTS = { on: false, from: 10, to: 90, max: 1 };
  // (FF6, FF7, FF5 option A) the chance grows with abuse ('abuse') or stays as rolled at the start ('fixed'); an engine failure is × engineX
  // per 10 % of the race above 60 % at full throttle, a puncture + punctureAdd % per deslot; a warning lap first; a car that must retire limps
  // to the pit lane ('limp') or stops where it is ('stop')
  const ACT_DEFAULTS = { chance: 'abuse', engineX: 1.2, punctureAdd: 1.5, warn: true, retire: 'limp' };
  /** the act settings of a Damage System record (failChance, failEngineX, failPunctureAdd, failWarn, failRetire), for clean() */
  const actsOf = (s: Record<string, unknown> | null | undefined) => ({
    chance: s ? s.failChance : undefined,
    engineX: s ? s.failEngineX : undefined,
    punctureAdd: s ? s.failPunctureAdd : undefined,
    warn: s ? s.failWarn : undefined,
    retire: s ? s.failRetire : undefined
  });
  const defaults = () => ({ ...DEFAULTS, list: DEFAULT_FAILURES.map(f => ({ ...f })) });

  // The failures of a Damage System record, as the engine wants them. raw: { on, list: [{ name, level, chance, seconds }], from, to, max }; levels: the cleaned levels of the same system
  // (damage.js clean). Gives null when the failures are switched off or there are none. A failure whose level cannot be found (renamed or removed) keeps the rules it borrowed when the system was last
  // saved (f.rules: { urgent, within, action }), so "Engine Failure, Box to Retire" still retires the car; only a failure that never had a level asks the least: pit whenever you can, no deadline, a repair.
  function clean(
    raw: any,
    levels: any[] | null | undefined
  ): {
    on: true;
    from: number;
    to: number;
    max: number;
    list: FailRule[];
    chance: string;
    engineX: number;
    punctureAdd: number;
    warn: boolean;
    retire: string;
  } | null {
    // any: a stored Damage System (its failures are checked here); any: its levels, raw form rows or cleaned ones, read loosely
    if (!raw || typeof raw !== 'object' || !(raw.on === true || raw.on === 'on')) return null;
    const find = (name?: string | null) => {
      const n = String(name || '')
        .trim()
        .toLowerCase();
      return n
        ? (levels || []).find(
            l =>
              String(l.name || '')
                .trim()
                .toLowerCase() === n
          )
        : null;
    };
    const list = (Array.isArray(raw.list) ? raw.list : [])
      .filter((f: unknown) => f && typeof f === 'object')
      .map((f: any, i: number) => {
        // any: a stored failure, checked here
        const lv = find(f.level),
          seconds = round2(num(f.seconds, 0)),
          was = String(f.level || '').trim() && f.rules && typeof f.rules === 'object' ? f.rules : null,
          r = lv || was || {};
        const does = doesOf(f),
          pd = pctDefault(does);
        return {
          name: String(f.name || '').trim() || 'Failure ' + (i + 1),
          level: String(f.level || '').trim(),
          levelFound: !!lv,
          ...(!lv && was ? { rulesKept: true } : {}),
          chance: Math.min(100, round2(num(f.chance, 0))),
          seconds,
          ms: Math.round(seconds * 1000),
          urgent: !!r.urgent,
          within: Math.max(0, Math.floor(Number(r.within) || 0)),
          action: ['repair', 'retire', 'dq'].includes(r.action) ? r.action : 'repair',
          does,
          ...(pd === null ? {} : { pct: Math.round(Math.min(100, num(f.pct, pd))) })
        };
      });
    if (!list.length) return null;
    const from = Math.min(100, Math.floor(num(raw.from, DEFAULTS.from))),
      to = Math.max(from, Math.min(100, Math.floor(num(raw.to, DEFAULTS.to)))),
      max = Math.floor(num(raw.max, DEFAULTS.max)) >= 1 ? Math.floor(num(raw.max, DEFAULTS.max)) : DEFAULTS.max;
    const ex = Number(raw.engineX),
      pa = Number(raw.punctureAdd);
    return {
      on: true,
      from,
      to,
      max,
      list,
      chance: raw.chance === 'fixed' ? 'fixed' : ACT_DEFAULTS.chance,
      engineX:
        raw.engineX === '' || raw.engineX == null || !Number.isFinite(ex)
          ? ACT_DEFAULTS.engineX
          : Math.round(Math.max(1, Math.min(5, ex)) * 100) / 100,
      punctureAdd:
        raw.punctureAdd === '' || raw.punctureAdd == null || !Number.isFinite(pa)
          ? ACT_DEFAULTS.punctureAdd
          : Math.round(Math.max(0, Math.min(50, pa)) * 100) / 100,
      warn: raw.warn !== 'off' && raw.warn !== false,
      retire: raw.retire === 'stop' ? 'stop' : ACT_DEFAULTS.retire
    };
  }

  // the Failure factor of a slot car: 1 = like the others, 2 = twice the chance, 0 = it never has a failure
  const factorOf = (v: unknown): number =>
    v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? 1 : Math.max(0, Number(v));

  // The failures a car will get in this race, rolled once at the start. cfg: the cleaned failures; o: { laps: the laps the car has to drive (0 = no limit), ms: the time of the race (0 = none) };
  // factor: the Failure factor of the car; rnd: a function that gives a number from 0 up to 1. Every failure is rolled by itself: its chance (times the factor) is the chance that this car gets it.
  // When more come up than the system allows for one car, a random few are kept. The moment is random between `from` and `to` percent of the race: a lap number (a race with laps) or a time in
  // milliseconds (a race with a time). A failure never comes in the first lap or on the last one. Gives [{ k: index in the list, at }] in the order they come.
  function roll(
    cfg: { list: FailRule[]; from: number; to: number; max: number } | null | undefined,
    o: { laps?: unknown; ms?: unknown } | null | undefined,
    factor: unknown,
    rnd: () => number
  ): { k: number; at: number }[] {
    if (!cfg || !Array.isArray(cfg.list) || !cfg.list.length) return [];
    const laps = Math.floor(num(o && o.laps, 0)),
      ms = Math.floor(num(o && o.ms, 0));
    if (laps === 1 || (laps < 1 && ms < 1)) return [];
    const f = factorOf(factor),
      hits: number[] = [];
    cfg.list.forEach((x, k) => {
      const p = Math.min(100, x.chance * f);
      if (p > 0 && rnd() * 100 < p) hits.push(k);
    });
    if (hits.length > cfg.max)
      for (let i = hits.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [hits[i], hits[j]] = [hits[j], hits[i]];
      }
    return hits
      .slice(0, cfg.max)
      .map(k => {
        const p = (cfg.from + rnd() * (cfg.to - cfg.from)) / 100;
        return { k, at: laps > 0 ? Math.max(1, Math.min(laps - 1, Math.round(p * laps))) : Math.round(p * ms) };
      })
      .sort((a, b) => a.at - b.at || a.k - b.k);
  }

  // ---- words ----
  const secText = (s: number): string => `${Math.round(s * 10) / 10} second${Math.round(s * 10) / 10 === 1 ? '' : 's'}`;
  const lapsWord = (n: number): string => `${n} lap${n === 1 ? '' : 's'}`;
  const ACT = { repair: 'repaired', retire: 'retired', dq: 'disqualified' };
  // "Slow Puncture: pit as fast as you can, within 3 laps; stand still for at least 10 seconds, which repairs the car."
  function failureText(f: FailRule): string {
    if (!f) return '';
    const when = f.urgent ? 'as fast as you can' : 'whenever you can',
      within = f.within! > 0 ? `, within ${lapsWord(f.within!)}` : '';
    const what =
      f.action === 'repair'
        ? `stand still for at least ${secText(f.seconds)}, which repairs the car`
        : `${f.seconds > 0 ? `stand still for at least ${secText(f.seconds)} and ` : ''}the car is ${(ACT as Record<string, string>)[f.action!]}`;
    return `${f.name}: pit ${when}${within}; ${what}.`;
  }
  // one line for the Home tab and the Help: the failures and their chances in short
  const rulesText = (cfg: { list: FailRule[] } | null | undefined): string =>
    cfg && cfg.list.length ? cfg.list.map(f => `${f.name} ${f.chance}%`).join(', ') + '.' : '';
  // the colour a failure gets on a widget: 'amber' to pit for whenever you can, 'red' as fast as you can (or late), 'out' when it ends the car
  const toneOf = (f: FailRule | null | undefined, late?: boolean): 'ok' | 'out' | 'red' | 'amber' =>
    !f ? 'ok' : f.action !== 'repair' ? 'out' : late || f.urgent ? 'red' : 'amber';
  // what a failure asks, short, for the Car Failure widget and the texts: "Pit whenever you can", "Pit in 2 laps", "Pit now", "Pit now, 1 lap late"
  const whenText = (f: { urgent?: boolean } | null | undefined, lapsLeft?: number | null) =>
    lapsLeft === null || lapsLeft === undefined
      ? f && f.urgent
        ? 'Pit as fast as you can'
        : 'Pit whenever you can'
      : lapsLeft < 0
        ? `Pit now, ${lapsWord(-lapsLeft)} late`
        : lapsLeft === 0
          ? 'Pit now'
          : `Pit in ${lapsWord(lapsLeft)}`;

  // ---- the result: what the failures did to a car in a race, in words ("Slow Puncture (repaired, 10 seconds in the pits), Brakes not working (not repaired), late for the pits once") ----
  const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;
  const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
  const clock = (ms: number): string => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const OUT = { retire: 'retired', dq: 'disqualified' };
  // car: the car of the engine (failN, failures, fail, failOut); events: the log of the race; i: the number of the car in it. '' for a car that had no failure.
  function noteOf(car: FailCar, events: SF.RaceEvent[] | null | undefined, i: number): string {
    if (!car || !((car.failN as number) > 0 || car.failOut)) return ''; // (as: a car without failures has no failN, and undefined > 0 is false)
    const mine = (type: string) => (events || []).filter(e => e.car === i && e.type === type).length,
      out: string[] = [];
    (car.failures || []).forEach((r: { cleared?: boolean; out?: string; name: string; ms: number }) => {
      const how = r.cleared ? 'cleared by the Race Director' : r.out ? (OUT as Record<string, string>)[r.out] || 'out' : 'repaired';
      out.push(`${r.name} (${how}${!r.cleared && r.ms > 0 ? `, ${secText(Math.round(r.ms / 100) / 10)} in the pits` : ''})`);
    });
    if (car.fail) out.push(`${car.fail.name} (not repaired)`);
    const late = mine('failurelate'),
      early = mine('failureearly');
    if (late) out.push(`late for the pits ${times(late)}`);
    if (early) out.push(`left the pits too early ${times(early)}`);
    return out.join(', ');
  }
  // How many failures of a car were repaired (a failure that put it out, or that the Race Director cleared, is not a repair)
  const repairsOf = (car: FailCar): number =>
    ((car && car.failures) || []).filter((r: { out?: string; cleared?: boolean }) => !r.out && !r.cleared).length;
  // The failures of a driver in a heat-based race, added up: heats = the rows of the driver in the heats, final = its row in the final (or null), as the heat results give them (failures, failureRepairs, failureMs, failureOut).
  // "3 failures in 2 heats and the final, 2 repaired (25 seconds in the pits), retired by a failure in 1 heat"; '' when the driver had none.
  function totalNote(heats: SF.FailHeatRow[] | null | undefined, final: SF.FailHeatRow | null | undefined): string {
    const has = (r: SF.FailHeatRow | null | undefined) => !!r && (r.failures! > 0 || !!r.failureOut),
      fin = has(final) ? final : null,
      mine = (heats || []).filter(has).concat(fin ? [fin] : []);
    if (!mine.length) return '';
    const where = (list: SF.FailHeatRow[]) => {
      const h = list.filter((r: SF.FailHeatRow) => r !== fin).length,
        f = !!fin && list.includes(fin);
      return [h ? (h === 1 ? 'in 1 heat' : `in ${h} heats`) : '', f ? (h ? 'and the final' : 'in the final') : '']
        .filter(Boolean)
        .join(' ');
    };
    const sum = (k: string) => mine.reduce((n, r) => n + (Number(r[k]) || 0), 0),
      n = sum('failures'),
      rep = sum('failureRepairs'),
      ms = sum('failureMs'),
      out = [];
    if (n > 0) out.push(`${plural(n, 'failure')} ${where(mine)}`);
    if (rep) out.push(`${rep} repaired (${secText(Math.round(ms / 100) / 10)} in the pits)`);
    const ret = mine.filter(r => r.failureOut && r.failureOut !== 'dq'),
      dq = mine.filter(r => r.failureOut === 'dq');
    if (ret.length) out.push(`retired by a failure ${where(ret)}`);
    if (dq.length) out.push(`disqualified by a failure ${where(dq)}`);
    return out.join(', ');
  }

  // ---- what the Car Failures panel shows (race screen and Race Director page) ----
  // eng: the engine (the race window's, or the one a viewer follows); lanes: the lane numbers (0...); t: the clock of the screen; phase: the phase of the race screen.
  // Gives { on, info, failures: [{ k, name, chance }] (the ones the Race Director can give), rows: [{ lane, who, chip, kind, note, give, clear }] }; kind is the colour: ok, amber, red, out.
  function view(eng: FailEngine, lanes: number[] | null | undefined, t: number, phase: string) {
    const cfg = eng && eng.failures;
    if (!cfg || !cfg.list.length || !eng.failureOf) return { on: false, info: '', failures: [], rows: [] };
    const racing = phase === 'running' || phase === 'paused',
      rows: { lane: number; who: string; chip: string; kind: string; note: string; give: boolean; clear: boolean }[] = [];
    (lanes || []).forEach(l => {
      const i = eng.cars.findIndex((c: SF.Car) => c.lane === l);
      if (i < 0) return;
      const c = eng.cars[i],
        f = eng.failureOf(i, t);
      if (!f) return;
      const can = eng.failureCan ? eng.failureCan(i) : { give: false, clear: false };
      const chip = f.out ? (f.out === 'dq' ? 'Disqualified' : 'Retired') : f.active ? f.name : 'No failure';
      let note = '';
      if (f.out) note = 'Put out by a failure';
      else if (f.standLeft !== null) note = `Repairing: stand still for ${clock(f.standLeft)} more`;
      else if (f.active)
        note =
          whenText(f, f.lapsLeft) +
          (f.action === 'repair'
            ? `, ${secText(f.seconds)} in the pits`
            : f.action === 'retire'
              ? ': the car is retired'
              : ': the car is disqualified');
      else if (f.count) note = `${plural(f.count, 'failure')} so far`;
      rows.push({
        lane: l,
        who: c.teamName ? `${c.teamName} · ${c.driverName}` : c.driverName || '',
        chip,
        kind: f.out ? 'out' : f.active ? (f.lapsLeft !== null && (f.lapsLeft as number) < 0 ? 'red' : f.tone) : 'ok', // (as: no deadline leaves it undefined, and undefined < 0 is false)
        note,
        give: racing && can.give,
        clear: racing && can.clear
      });
    });
    return {
      on: true,
      info: rulesText(cfg),
      failures: cfg.list.map((f: FailRule, k: number) => ({ k, name: f.name, chance: f.chance })),
      rows
    };
  }

  // the rules a failure borrows from its level, kept with the failure when the system is saved (raw levels of the form, or cleaned ones; null: no such level)
  function rulesOf(level: unknown, levels: any[] | null | undefined): { urgent: boolean; within: number; action: string } | null {
    // any: the levels of the damage system, raw form rows or cleaned ones, read loosely
    const n = String(level || '')
        .trim()
        .toLowerCase(),
      l = n
        ? (levels || []).find(
            x =>
              x &&
              String(x.name || '')
                .trim()
                .toLowerCase() === n
          )
        : null;
    return l
      ? {
          urgent: l.urgent !== undefined ? !!l.urgent : l.urgency === 'asap',
          within: Math.max(0, Math.floor(Number(l.within) || 0)),
          action: ['repair', 'retire', 'dq'].includes(l.action) ? l.action : 'repair'
        }
      : null;
  }
  // the warning of the form for failures whose level no longer exists ('' when every level is found)
  const lostText = (list: { name?: unknown; level?: unknown }[] | null | undefined, levels: any[] | null | undefined): string => {
    // any: the levels (see rulesOf)
    const lost = (list || []).filter(f => f && String(f.name || '').trim() && String(f.level || '').trim() && !rulesOf(f.level, levels));
    return lost.length
      ? `No such level for ${lost.map(f => `${String(f.name).trim()} (${String(f.level).trim()})`).join(', ')}: ${lost.length === 1 ? 'it keeps' : 'they keep'} the rules of when the system was last saved, or ask the least (a repair) without them. Choose a level again.`
      : '';
  };
  const api = {
    DEFAULT_FAILURES,
    DEFAULTS,
    DOES,
    DOES_KEYS,
    doesOf,
    pctDefault,
    ACT_DEFAULTS,
    actsOf,
    defaults,
    clean,
    factorOf,
    roll,
    failureText,
    rulesText,
    toneOf,
    whenText,
    secText,
    noteOf,
    repairsOf,
    totalNote,
    view,
    rulesOf,
    lostText
  };
  root.Failures = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Failures: typeof FailuresLib;
