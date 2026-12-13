// The Damage System: damage points that a car collects (a deslot, a hit), the levels they add up to, and the stop in the pits that repairs them.
// This file holds the rules and nothing else (no screen, no clock of its own), so they can be tested on their own. The race engine (engine.js) keeps the damage of every car and calls
// these functions; the forms (database.js) use the defaults and the texts.
//
// A level starts at a number of damage points ("from"). The highest level a car has reached is the one that counts. A level has a time to stand still on the sensor in the pits (a
// repair, which sets the damage back to 0), says whether the driver should pit whenever he can or as fast as he can, can have a deadline in laps, and says what the stop does:
// repair the car, retire it (the result stays) or disqualify it.
/// <reference path="./failures.ts" />
// the race engine (engine.ts createRace) and a car of it, as the damage reads them
type DamageEngine = SF.Race;
type DamageCar = SF.Car;
/** a level of damage, cleaned */
type DamageLevel = {
  name: string;
  from: number;
  seconds: number;
  urgent: boolean;
  within: number;
  action: string;
  ms: number;
  /** (race systems DP4) the top speed and the brake (%) a car at this level runs at; null: the race setup's damage step (ccDamage) */
  speed?: number | null;
  brake?: number | null;
};
const DamageLib = (function (root: any) {
  // any: the page's window (or Node's globalThis), read for the sibling modules by name
  const Fl: typeof FailuresLib = typeof module !== 'undefined' ? require!('./failures.js') : root.Failures; // Car Failures (1.43.0): the random failures of a Damage System (failures.js)
  const num = (v: unknown, d: number): number =>
    v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Math.max(0, Number(v));
  const pctOrNull = (v: unknown): number | null =>
    v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Math.max(0, Math.min(100, Math.round(Number(v))));
  const ACTIONS = ['repair', 'retire', 'dq'];

  // what a new Damage System starts with (the examples of the Help: light, medium, heavy and critical damage)
  const DEFAULT_LEVELS = [
    { name: 'Light damage', from: 3, seconds: 10, urgency: 'whenever', within: 0, action: 'repair', speed: 95, brake: 100 },
    { name: 'Medium damage', from: 6, seconds: 15, urgency: 'whenever', within: 0, action: 'repair', speed: 88, brake: 90 },
    { name: 'Heavy damage', from: 9, seconds: 20, urgency: 'asap', within: 3, action: 'repair', speed: 78, brake: 75 },
    { name: 'Critical damage', from: 10, seconds: 0, urgency: 'asap', within: 1, action: 'retire', speed: 60, brake: 60 }
  ];
  /** (race systems DP2) a deslot graded by its time off the slot: under 2 s, 2 to 8 s, over 8 s (points, and the steps in seconds) */
  const DESLOT_STEPS = { short: 1, mid: 2, long: 3, shortS: 2, longS: 8 };
  /** (DP3) the damage points of the car the Race Director picks on a contact card */
  const CONTACT_POINTS = 2;
  const DEFAULT_INCIDENTS = [
    { name: 'Deslot', points: 1 },
    { name: 'Contact', points: 2 },
    { name: 'Hard crash', points: 4 }
  ];
  const defaults = () => ({
    deslotMode: 'graded',
    deslotShort: DESLOT_STEPS.short,
    deslotMid: DESLOT_STEPS.mid,
    deslotLong: DESLOT_STEPS.long,
    deslotShortS: DESLOT_STEPS.shortS,
    deslotLongS: DESLOT_STEPS.longS,
    contactPoints: CONTACT_POINTS,
    levels: DEFAULT_LEVELS.map(l => ({ ...l })),
    incidents: DEFAULT_INCIDENTS.map(x => ({ ...x })),
    failures: Fl.defaults().list
  });

  // The rules of a Damage System record (and of the track: the time over which a lap is a deslot, in seconds, 0 = none). Gives null when there is no record.
  function clean(s: any, deslotSeconds?: unknown) {
    // any: a Damage System record as saved (an imported file's too), checked as it is read
    if (!s || typeof s !== 'object') return null;
    const seen = new Set<number>();
    const levels = (Array.isArray(s.levels) ? s.levels : [])
      .map(
        (l: any) =>
          // any: a level as saved
          l && {
            name: String(l.name || '').trim(),
            from: Math.floor(num(l.from, 0)),
            seconds: num(l.seconds, 0),
            urgent: l.urgency === 'asap',
            within: Math.floor(num(l.within, 0)),
            action: ACTIONS.includes(l.action) ? l.action : 'repair',
            speed: pctOrNull(l.speed),
            brake: pctOrNull(l.brake)
          }
      )
      .filter((l: Omit<DamageLevel, 'ms'>) => l && l.from >= 1)
      .sort((a: Omit<DamageLevel, 'ms'>, b: Omit<DamageLevel, 'ms'>) => a.from - b.from)
      .filter((l: Omit<DamageLevel, 'ms'>) => (seen.has(l.from) ? false : (seen.add(l.from), true)))
      .map((l: Omit<DamageLevel, 'ms'>, i: number) => ({ ...l, name: l.name || 'Level ' + (i + 1), ms: Math.round(l.seconds * 1000) }));
    const incidents = (Array.isArray(s.incidents) ? s.incidents : [])
      .filter((x: { name?: unknown; points?: unknown }) => x && String(x.name || '').trim() && Math.floor(num(x.points, 0)) >= 1)
      .map((x: { name?: unknown; points?: unknown }) => ({ name: String(x.name).trim(), points: Math.floor(num(x.points, 0)) }));
    // (race systems DP2) a deslot costs by its time off the slot ('graded'), or the same every time ('flat'). A record saved before has no mode:
    // it keeps its one number (flat); a new record starts graded (defaults, the form's default)
    const shortS = num(s.deslotShortS, DESLOT_STEPS.shortS),
      longS = Math.max(shortS, num(s.deslotLongS, DESLOT_STEPS.longS));
    const deslot = {
      mode: (s.deslotMode === 'graded' ? 'graded' : 'flat') as 'graded' | 'flat',
      short: Math.floor(num(s.deslotShort, DESLOT_STEPS.short)),
      mid: Math.floor(num(s.deslotMid, DESLOT_STEPS.mid)),
      long: Math.floor(num(s.deslotLong, DESLOT_STEPS.long)),
      shortMs: Math.round(shortS * 1000),
      longMs: Math.round(longS * 1000)
    };
    const failures = Fl.clean(
      { on: s.failuresOn, list: s.failures, from: s.failFrom, to: s.failTo, max: s.failMax, ...Fl.actsOf(s) },
      levels
    ); // (1.43.0: Car Failures; null when they are off)
    return {
      on: true,
      stop: s.stop === 'add' ? 'add' : 'overlap',
      levels,
      incidents,
      deslotPoints: Math.floor(num(s.deslotPoints, 1)),
      deslotMs: Math.round(num(deslotSeconds, 0) * 1000),
      latePoints: Math.floor(num(s.latePoints, 1)),
      earlyPoints: Math.floor(num(s.earlyPoints, 1)),
      deslot,
      contactPoints: Math.floor(num(s.contactPoints, CONTACT_POINTS)),
      ...(failures ? { failures } : {})
    };
  }

  // the index of the level that damage points have reached (-1: not even the first level)
  function levelAt(cfg: { levels: DamageLevel[] } | null | undefined, points: number): number {
    let k = -1;
    if (cfg)
      cfg.levels.forEach((l, i) => {
        if (points >= l.from) k = i;
      });
    return k;
  }
  const levelOf = (cfg: { levels: DamageLevel[] } | null | undefined, points: number): DamageLevel | null => {
    const k = levelAt(cfg, points);
    return k < 0 ? null : cfg!.levels[k];
  };

  // the damage points a hit gives to a car: its factor (1 = as the others; a fragile car has more, 0 = a car that takes no damage) makes it more or less; taking points back is never scaled
  const factorOf = (v: unknown): number =>
    v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? 1 : Math.max(0, Number(v));
  function scale(n: number, factor: unknown): number {
    if (!Number.isFinite(n) || n === 0) return 0;
    if (n < 0) return Math.round(n);
    const f = factorOf(factor);
    return f === 0 ? 0 : Math.max(1, Math.round(n * f));
  }

  // The lap by which a car should be in the pits. `due` is what it was (a lap number or null), `laps` is how many laps the car has driven, level is the level it has now reached.
  // A higher level with a deadline of its own can only make it sooner, never later; a level without a deadline leaves it as it was.
  function dueLap(due: number | null | undefined, laps: number, level: { within?: number } | null | undefined): number | null | undefined {
    const own = level && level.within! > 0 ? laps + level.within! : null;
    if (own === null) return due;
    return due === null || due === undefined ? own : Math.min(due, own);
  }

  // The moment (race clock) a repair is done. The car stands on the sensor from blockAt. With "at the same time" the seconds count from there, with "one after the other" from the moment the other work
  // in the stop (the refuelling, a driver swap) is done, which the engine works out (otherDoneAt).
  const doneAt = (
    cfg: SF.DamageSettings,
    level: { ms?: number } | null | undefined,
    blockAt: number,
    otherDoneAt?: number | null
  ): number => (cfg && cfg.stop === 'add' ? Math.max(blockAt, otherDoneAt ?? blockAt) : blockAt) + (level ? level.ms : 0)!;

  // ---- words ----
  const secText = (s: number): string => `${Math.round(s * 10) / 10} second${Math.round(s * 10) / 10 === 1 ? '' : 's'}`;
  const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;
  const ACT = { repair: 'repaired', retire: 'retired', dq: 'disqualified' };
  // "Light damage (from 3 points): pit whenever you can and stand still for at least 10 seconds."
  function levelText(l: DamageLevel): string {
    if (!l) return '';
    const when = l.urgent ? 'as fast as you can' : 'whenever you can',
      within = l.within > 0 ? `, within ${plural(l.within, 'lap')}` : '';
    const what =
      l.action === 'repair'
        ? `stand still for at least ${secText(l.seconds)}, which repairs the damage`
        : `${l.seconds > 0 ? `stand still for at least ${secText(l.seconds)} and ` : ''}the car is ${(ACT as Record<string, string>)[l.action]}`;
    return `${l.name} (from ${plural(l.from, 'point')}): pit ${when}${within}; ${what}.`;
  }
  // one line for the Home tab and the Help: the levels in short
  function rulesText(cfg: ReturnType<typeof clean>): string {
    if (!cfg || !cfg.levels.length) return cfg ? 'Damage points are counted, but no level repairs or ends anything.' : '';
    return (
      cfg.levels
        .map(
          (l: DamageLevel) =>
            `${l.from} = ${l.name} (${l.action === 'repair' ? secText(l.seconds) : l.action === 'retire' ? 'retires the car' : 'disqualifies the car'})`
        )
        .join('; ') + '.'
    );
  }
  // the colour a level gets on a widget: no damage 'ok', a level to pit for whenever you can 'amber', as fast as you can 'red', the end of the car 'out'
  function toneOf(level: DamageLevel | null | undefined, points: number): string {
    if (!level) return points > 0 ? 'minor' : 'ok';
    if (level.action !== 'repair') return 'out';
    return level.urgent ? 'red' : 'amber';
  }
  const secClock = (ms: number): string => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  // ---- the result: what the damage did to a car in a race, in words ("9 damage points, 2 repairs (30 seconds in the pits), late for the pits once, retired by damage") ----
  const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
  function noteOf(car: DamageCar, events: SF.RaceEvent[] | null | undefined, i: number): string {
    if (!car || !(car.dmgTotal > 0 || car.dmgOut)) return '';
    const out = [],
      fixed = (car.repairs || []).filter((r: SF.Repair) => !r.out),
      mine = (type: string) => (events || []).filter(e => e.car === i && e.type === type).length;
    if (car.dmgTotal > 0) out.push(plural(car.dmgTotal, 'damage point'));
    if (fixed.length)
      out.push(
        `${plural(fixed.length, 'repair')} (${secText(Math.round(fixed.reduce((n: number, r: SF.Repair) => n + r.ms, 0) / 100) / 10)} in the pits)`
      );
    if (car.dmg > 0 && !car.dmgOut) out.push(`${plural(car.dmg, 'damage point')} not repaired`);
    const late = mine('damagelate'),
      early = mine('repairearly');
    if (late) out.push(`late for the pits ${times(late)}`);
    if (early) out.push(`left the pits too early ${times(early)}`);
    if (car.dmgOut) out.push(car.dmgOut === 'dq' ? 'disqualified by damage' : 'retired by damage');
    return out.join(', ');
  }
  // The damage of a driver in a heat-based race, added up (1.23.0): heats = the rows of the driver in the heats, final = its row in the final (or null), as the heat results give them (damagePoints, repairs, repairMs, damageOut).
  // "9 damage points in 2 heats and the final, 3 repairs (45 seconds in the pits), retired by damage in 1 heat"; '' when the driver had no damage.
  function totalNote(heats: SF.DamageHeatRow[] | null | undefined, final: SF.DamageHeatRow | null | undefined): string {
    const has = (r: SF.DamageHeatRow | null | undefined) => !!r && ((r.damagePoints as number) > 0 || !!r.damageOut), // (no points: undefined > 0 is false)
      fin = has(final) ? final : null,
      mine = (heats || []).filter(has).concat(fin ? [fin] : []);
    if (!mine.length) return '';
    const where = (list: SF.DamageHeatRow[]) => {
      const h = list.filter((r: SF.DamageHeatRow) => r !== fin).length,
        f = !!fin && list.includes(fin);
      return [h ? (h === 1 ? 'in 1 heat' : `in ${h} heats`) : '', f ? (h ? 'and the final' : 'in the final') : '']
        .filter(Boolean)
        .join(' ');
    };
    const sum = (k: string) => mine.reduce((n, r) => n + (Number(r[k]) || 0), 0),
      pts = sum('damagePoints'),
      rep = sum('repairs'),
      ms = sum('repairMs'),
      out = [];
    if (pts > 0) out.push(`${plural(pts, 'damage point')} ${where(mine)}`);
    if (rep) out.push(`${plural(rep, 'repair')} (${secText(Math.round(ms / 100) / 10)} in the pits)`);
    const ret = mine.filter(r => r.damageOut && r.damageOut !== 'dq'),
      dq = mine.filter(r => r.damageOut === 'dq');
    if (ret.length) out.push(`retired by damage ${where(ret)}`);
    if (dq.length) out.push(`disqualified by damage ${where(dq)}`);
    return out.join(', ');
  }

  // ---- what the damage panel shows (race screen and Race Director page) ----
  // eng: the engine (the race window's, or the one a viewer follows); lanes: the lane numbers (0...); t: the clock of the screen (as performance.now()); phase: the phase of the race screen.
  // Gives { on, info, incidents, rows: [{ lane, who, points, chip, kind, note, give, take }] }; kind is the colour: ok, minor, amber, red, out.
  const lapsText = (n: number): string => `${Math.abs(n)} ${Math.abs(n) === 1 ? 'lap' : 'laps'}`;
  function view(eng: DamageEngine, lanes: number[] | null | undefined, t: number, phase: string) {
    const cfg = eng && eng.damage;
    if (!cfg) return { on: false, info: '', incidents: [], rows: [] };
    const racing = phase === 'running' || phase === 'paused',
      rows: SF.DamageViewRow[] = [];
    (lanes || []).forEach(l => {
      const i = eng.cars.findIndex((c: SF.Car) => c.lane === l);
      if (i < 0) return;
      const c = eng.cars[i],
        d = eng.damageOf(i, t);
      if (!d) return;
      const late = d.lapsLeft !== null && d.lapsLeft < 0;
      const chip =
        d.out === 'dq' ? 'Disqualified' : d.out ? 'Retired' : d.level >= 0 ? d.name : d.points > 0 ? 'Minor damage' : 'No damage';
      let note = '';
      if (d.out) note = 'Put out by damage';
      else if (c.holds && typeof PenaltyRules !== 'undefined' && PenaltyRules.holdView(c, t)) {
        const h = PenaltyRules.holdView(c, t)!; // (race systems DP5: the device holds the car for the work of its stop)
        note = `Held in the pit lane: ${h.label}${h.left === null ? '' : `, ${secClock(h.left)} more`}`;
      }
      else if (d.standLeft !== null) note = `Repairing: stand still for ${secClock(d.standLeft)} more`;
      else if (d.level >= 0) {
        const lv = cfg.levels[d.level];
        note =
          (lv.urgent ? 'Pit as fast as you can' : 'Pit whenever you can') +
          (lv.action === 'repair'
            ? `, ${secText(lv.seconds)} in the pits`
            : lv.action === 'retire'
              ? ': the car is retired'
              : ': the car is disqualified') +
          (d.lapsLeft === null
            ? ''
            : late
              ? `, late by ${lapsText(d.lapsLeft)}`
              : d.lapsLeft === 0
                ? ', pit now'
                : `, ${lapsText(d.lapsLeft)} left`);
      }
      rows.push({
        lane: l,
        who: c.teamName ? `${c.teamName} · ${c.driverName}` : c.driverName || '',
        points: d.points,
        chip,
        kind: late && !d.out ? 'red' : d.tone,
        note,
        give: racing && !d.out && !c.done,
        take: racing && d.points > 0
      });
    });
    return { on: true, info: rulesText(cfg), incidents: cfg.incidents, rows };
  }

  type DeslotCfg = { deslotPoints: number; deslot?: SF.DamageSettings['deslot'] } | null | undefined;
  /** (race systems DP2) a deslot is graded by its time off the slot */
  const graded = (cfg: DeslotCfg) => !!(cfg && cfg.deslot && cfg.deslot.mode === 'graded');
  /** the step of a time off the slot: 0 under the short step (an off), 1 to the long step (a crash), 2 over it (a heavy crash) */
  function deslotStep(cfg: DeslotCfg, ms: number | null | undefined): 0 | 1 | 2 {
    const d = (cfg && cfg.deslot) || null,
      shortMs = d ? d.shortMs : DESLOT_STEPS.shortS * 1000,
      longMs = d ? d.longMs : DESLOT_STEPS.longS * 1000;
    if (!Number.isFinite(ms)) return 0;
    return (ms as number) > longMs ? 2 : (ms as number) >= shortMs ? 1 : 0;
  }
  /** the word a deslot is called by, as the setup's table says (DP2): Off, Crash, Heavy crash */
  const deslotWord = (cfg: DeslotCfg, ms: number | null | undefined) => ['Off', 'Crash', 'Heavy crash'][deslotStep(cfg, ms)];
  /** (race systems) what one deslot of the incident ledger costs (incidentledger.ts: a device deslot, or an estimated one from a slow sector
   * or a slow lap). Flat: the system's deslot points. Graded (DP2): a device deslot by its time off the slot (under 2 s 1 point, 2 to 8 s 2,
   * over 8 s 3), known when the car is back (an open one costs 0 until then); an estimated deslot (Carrera) the short step's points */
  function deslotCost(cfg: DeslotCfg, entry?: SF.LedgerEntry | null) {
    if (!cfg) return 0;
    if (!graded(cfg)) return cfg.deslotPoints > 0 ? cfg.deslotPoints : 0;
    const d = cfg.deslot!;
    if (!entry || entry.src !== 'device') return d.short;
    if (entry.open) return 0;
    return [d.short, d.mid, d.long][deslotStep(cfg, entry.ms)];
  }
  /** (DP4) what a car at level k carries: its top speed and brake (%), null where the level has none (the setup's damage step), and on
   * Carrera the J0 steps below the car's programmed level (1 per 11 % lost, at least 1); null below the first level */
  function capOf(cfg: { levels: DamageLevel[] } | null | undefined, k: number | null | undefined): SF.DamageCap | null {
    if (!cfg || !Number.isInteger(k) || (k as number) < 0 || !cfg.levels[k as number]) return null;
    const l = cfg.levels[k as number],
      speed = l.speed ?? null,
      brake = l.brake ?? null;
    return {
      level: k as number,
      name: l.name,
      speed,
      brake,
      steps: speed === null ? null : speed >= 100 ? 0 : Math.max(1, Math.round((100 - speed) / 11))
    };
  }
  // (race systems) the race setup's summary "What an incident costs" (IncidentLedger.costs): the line of the Damage System
  const IL: typeof IncidentLedgerLib | null =
    (typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger) || null;
  const ptsText = (n: number) => `${n} damage point${n === 1 ? '' : 's'}`;
  const sText = (ms: number) => `${Math.round(ms / 100) / 10} s`;
  /** the lines of the race setup's summary "What an incident costs" for a cleaned system */
  function costLines(cfg: ReturnType<typeof clean>): SF.IncidentCostLine[] {
    if (!cfg) return [];
    const out: SF.IncidentCostLine[] = [];
    if (graded(cfg)) {
      const d = cfg.deslot;
      if (d.short) out.push({ system: 'Damage', incident: `A deslot under ${sText(d.shortMs)} (an off)`, cost: ptsText(d.short) });
      if (d.mid)
        out.push({ system: 'Damage', incident: `A deslot of ${sText(d.shortMs)} to ${sText(d.longMs)} (a crash)`, cost: ptsText(d.mid) });
      if (d.long) out.push({ system: 'Damage', incident: `A deslot over ${sText(d.longMs)} (a heavy crash)`, cost: ptsText(d.long) });
    } else if (cfg.deslotPoints > 0) out.push({ system: 'Damage', incident: 'A deslot', cost: ptsText(cfg.deslotPoints) });
    if (cfg.contactPoints > 0)
      out.push({ system: 'Damage', incident: 'A contact (oXigen): the car the Race Director picks', cost: ptsText(cfg.contactPoints) });
    const slow = cfg.levels.filter((l: DamageLevel) => l.speed !== null && l.speed !== undefined && l.speed < 100);
    if (slow.length)
      out.push({
        system: 'Damage',
        incident: 'A damage level',
        cost: slow.map((l: DamageLevel) => `${l.name} ${l.speed} %`).join(', ') + ' top speed until repaired'
      });
    return out;
  }
  if (IL)
    IL.costs.add('damage', 'Damage', o =>
      costLines(o.setup && o.setup.damageSystem ? clean(o.find('damagesystems', o.setup.damageSystem)) : null)
    );

  const api = {
    deslotCost,
    deslotStep,
    deslotWord,
    graded,
    capOf,
    costLines,
    DESLOT_STEPS,
    CONTACT_POINTS,
    noteOf,
    totalNote,
    ACTIONS,
    DEFAULT_LEVELS,
    DEFAULT_INCIDENTS,
    defaults,
    clean,
    levelAt,
    levelOf,
    factorOf,
    scale,
    dueLap,
    doneAt,
    secText,
    levelText,
    rulesText,
    toneOf,
    secClock,
    view
  };
  root.Damage = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Damage: typeof DamageLib;
