// Tyre Wear (1.40.0): a tyre loses life from 100% to 0% while a car drives, and a pit stop gives it a fresh set.
// The rules live here and nothing else (no screen, no clock of its own), so they can be tested on their own. The race engine (engine.js) keeps the life of the tyres of every car and calls these
// functions; the Tyre Wear Systems form (database.js) uses the defaults and the texts; the widgets, cells and the Tyre Change folder show what view() and the engine give.
//
// A Tyre Wear System (a record of Race Setup > Tyre Wear Systems) has, for every tyre (Hard, Medium, Soft, Supersoft, Intermediate, Wet), four numbers that you can change:
//   wear   the % of life it loses in a lap (or in 100 m / 100 ft, when the system counts per distance),
//   bonus  the % it helps the car while it is new (any tyre can have one, not only the Soft),
//   cliff  the life (%) at which the bonus is gone and the tyre starts to hinder the car,
//   hind   the % it hinders the car when it is worn out (0% life).
// The grip curve is a straight line from +bonus at 100% life to 0 at the cliff, and from 0 at the cliff to -hind at 0% life. It works through the fuel levers (the fuel used in a lap, the refuelling
// speed, the size of the tank), the ones that Balance of Power and the weather use too, so it needs a Fuel system. A rule for 0% life works without fuel. Measured lap times are never changed.
// Release 2 (1.41.0): the sets. A system can say how many sets of each tyre a car (or a team) has: a stop takes one set out of the box, a set that was taken off is not used again, and a tyre with no sets left
// can not be fitted or queued. The Race Director queues a tyre for the next stop; the weather's Intermediate or Wet tyres come before a queued tyre. Without a limit a stop gives a fresh set of the same tyre, as in 1.40.0.
// Mandatory stops (1.52.0): a system can ask for a number of stops for tyres and/or two different dry tyres in a race. A car is judged when it finishes (or when the race ends), and a rule that was not kept costs
// seconds, penalty points or the car's place in the race (mandCheck / mandText / mandNote). Rain tyres count: a stop for them is a stop, and a car that raced on Intermediate or Wet tyres has used two kinds of tyres.
const TyreWearLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const Weather = typeof module !== 'undefined' ? require!('./weather.js') : root.Wx;
  const Temperature = typeof module !== 'undefined' ? require!('./tyretemperature.js') : root.TyreTemperature;
  const contexts = new WeakMap();
  function create(Wx: any) {
    // any: the weather module (or one with the custom tyres of a system), untyped in weather.ts: withTyres and its wrapped functions are added by name
    const CODES = Wx.TYRES.map((t: SF.TyreDef) => t.code);
    const STATE_KEYS = Wx.STATES.map((s: string[]) => s[0]);
    const CLASSES = Wx.CLASSES;
    const NUMS: ['wear' | 'bonus' | 'cliff' | 'hind', string][] = [
      ['wear', 'Wear per lap (%)'],
      ['bonus', 'Fresh bonus (%)'],
      ['cliff', 'Grip drops from (% life left)'],
      ['hind', 'Hindrance at 0% (%)']
    ];
    const LIMITS = { wear: [0, 100], bonus: [0, 90], cliff: [0, 99], hind: [0, 90] };
    const MAXP = 90; // the most a car can be hindered (the same limit as Balance of Power)
    const FT = 0.3048;

    // my defaults (a Hard tyre lasts long and gives nothing, a Supersoft is fast and gone in 14 laps)
    const row = (wear: number, bonus: number, cliff: number, hind: number) => ({ wear, bonus, cliff, hind });
    const PRESETS: Record<string, SF.TyreWearPreset> = {
      standard: {
        name: 'Standard',
        note: 'in between',
        tyres: {
          H: row(2, 0, 20, 25),
          M: row(3, 2, 25, 25),
          S: row(4.5, 5, 30, 30),
          SS: row(7, 8, 35, 35),
          INT: row(3, 0, 25, 25),
          W: row(2.5, 0, 25, 25)
        }
      },
      sprint: {
        name: 'Sprint',
        note: 'wears the tyres quickly: short races, many stops',
        tyres: {
          H: row(3.5, 0, 20, 25),
          M: row(5, 2, 25, 25),
          S: row(8, 5, 30, 30),
          SS: row(12, 8, 35, 35),
          INT: row(5, 0, 25, 25),
          W: row(4.5, 0, 25, 25)
        }
      },
      endurance: {
        name: 'Endurance',
        note: 'wears the tyres slowly',
        tyres: {
          H: row(1, 0, 20, 25),
          M: row(1.5, 2, 25, 25),
          S: row(2.2, 5, 30, 30),
          SS: row(3.5, 8, 35, 35),
          INT: row(1.5, 0, 25, 25),
          W: row(1.2, 0, 25, 25)
        }
      }
    };
    const PRESET_KEYS = Object.keys(PRESETS);
    // SlotForge defaults, not a simulation of real F1 lap-time performance. Existing compounds retain their numbers.
    const HISTORICAL: Record<string, Record<string, SF.TyreWearCurve>> = {
      standard: { SH: row(1.3, 0, 15, 20), US: row(9, 10, 40, 40), HS: row(12, 12, 45, 45) },
      sprint: { SH: row(2.5, 0, 15, 20), US: row(16, 10, 40, 40), HS: row(20, 12, 45, 45) },
      endurance: { SH: row(0.7, 0, 15, 20), US: row(4.5, 10, 40, 40), HS: row(6, 12, 45, 45) }
    };
    PRESET_KEYS.forEach(k => {
      Object.assign(PRESETS[k].tyres, HISTORICAL[k]);
      PRESETS[k].tyres = Object.fromEntries(
        CODES.map((code: string) => [code, PRESETS[k].tyres[code] || { ...PRESETS[k].tyres[Wx.tyreOf(code).icon] }])
      );
    });
    const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const DEFAULT_TYRES = PRESETS.standard.tyres;
    // how much more or less a tyre wears in a weather (x1 = normal): the weather state by the kind of tyre. Slicks in the rain wear fast, Intermediate and Wet tyres wear slower there.
    const MULT: Record<string, Record<string, number>> = {
      dry: { dry: 1, inter: 2, wet: 3 },
      cloudy: { dry: 1, inter: 1.5, wet: 2 },
      wet: { dry: 2.5, inter: 0.7, wet: 0.5 },
      clearing: { dry: 1.5, inter: 0.8, wet: 1.5 }
    };
    // what a car gets when it has not kept the mandatory stop rules (1.52.0)
    const MAND_PENALTIES = [
      ['none', 'Nothing, only noted in the results'],
      ['time', 'Seconds added to the race time'],
      ['points', 'Penalty points (needs a penalty system)'],
      ['dq', 'The car is disqualified']
    ];
    const ZERO = [
      ['none', 'Nothing, only show it'],
      ['points', 'Penalty points every lap'],
      ['lap', 'The lap does not count until the car pits'],
      ['retire', 'The car retires']
    ];
    // the sets: how many sets of each tyre a car (or a team) has, the one it starts on counted; 0 = that tyre is not allowed in the race. setsMode: none (no limit, as in 1.40.0), car, team
    const DEFAULT_SETS: Record<string, number> = { H: 2, M: 2, S: 2, SS: 1, US: 1, HS: 1, SH: 2, INT: 2, W: 2 };
    Wx.TYRES.filter((t: SF.TyreDef) => t.custom).forEach((t: SF.TyreDef & { icon: string }) => {
      DEFAULT_SETS[t.code] = DEFAULT_SETS[t.icon];
    });
    const SETS_MODES = [
      ['none', 'No limit: every stop gives fresh tyres'],
      ['car', 'Each car has its own sets'],
      ['team', 'The team shares its sets']
    ];
    const DEFAULTS = {
      setsMode: 'car',
      unit: 'lap',
      practice: 'off',
      qualifying: 'off',
      effect: 'on',
      eUse: 'on',
      eRate: 'on',
      eTank: 'off',
      zero: 'points',
      zeroPoints: 2,
      changeSeconds: 4,
      stop: 'overlap',
      warn: 25,
      crit: 10,
      call1: 50,
      call2: 25,
      call3: 10,
      mandStops: 0,
      mandTwo: 'off',
      mandPenalty: 'time',
      mandSeconds: 30,
      mandPoints: 3,
      tempOn: 'off',
      // (race systems rework WT4, option A) what wears a tyre: 'car' (what the car did: the trigger, the lane changes and the deslots of the lap,
      // where the device reports them) or 'laps' (laps only, as before); the trigger scales the base wear from wearLow (no time at full
      // throttle) to wearHigh (full throttle all lap); each lane change and each deslot of the lap adds its own % of life
      wearFrom: 'car',
      wearLow: 0.7,
      wearHigh: 1.3,
      wearLane: 0.5,
      wearDeslot: 2,
      // (WT5, option A) a worn set loses the brake too: 'curve' (the grip curve sets the brake, twice its effect) or 'stays'
      wornBrake: 'curve'
    };

    const num = (v: unknown, d: number, lo: number, hi: number) => {
      const n = typeof v === 'string' && v.trim() !== '' ? Number(v.replace(',', '.')) : v;
      return typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
    };
    const pick = (v: string | undefined, list: (string | undefined)[], d: string) => (list.includes(v) ? v : d);
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const clone = (x: unknown) => JSON.parse(JSON.stringify(x));

    // the table of tyres of a record, cleaned: every tyre has the four numbers (a number that is missing, or is not a number, is the default of the Standard system)
    function cleanTyres(t: any) {
      // any: a record's table of tyres as it is saved: every number is checked below
      const out: Record<string, Partial<SF.TyreWearCurve>> = {};
      CODES.forEach((code: string) => {
        const src = (t && typeof t === 'object' && t[code]) || {},
          d = DEFAULT_TYRES[code];
        const definition = Wx.tyreOf(code);
        out[code] = definition.custom ? { name: definition.name, icon: definition.icon, cls: definition.cls } : {};
        NUMS.forEach(([k]) => {
          const n = num(src[k], d[k], LIMITS[k][0], LIMITS[k][1]);
          out[code][k] = k === 'wear' ? Math.round(n * 1e6) / 1e6 : r1(n);
        });
      });
      return out as Record<string, SF.TyreWearCurve>; // (every tyre has its four numbers now)
    }
    // The ready-made system whose numbers a table of tyres holds (1.75.0): its key (standard, sprint, endurance), or '' when the numbers are the ones of none of them
    const presetOf = (tyres: unknown) => {
      const c = cleanTyres(tyres);
      return PRESET_KEYS.find(k => sameJson(cleanTyres(PRESETS[k].tyres), c)) || '';
    };
    // the sets of a record, cleaned: every tyre has a whole number from 0 to 99 (missing: the default)
    function cleanSets(sets: any) {
      // any: a record's sets as they are saved: every number is checked below
      const out: Record<string, number> = {};
      CODES.forEach((code: string) => {
        out[code] = Math.round(num(sets && typeof sets === 'object' ? sets[code] : undefined, DEFAULT_SETS[code], 0, 99));
      });
      return out;
    }
    // the weather table of a record, cleaned: x0 to x20
    function cleanMult(m: any) {
      // any: a record's weather table as it is saved: every number is checked below
      const out: Record<string, Record<string, number>> = {};
      STATE_KEYS.forEach((s: string) => {
        out[s] = {};
        CLASSES.forEach((c: string) => {
          out[s][c] = Math.round(num(m && m[s] && m[s][c], MULT[s][c], 0, 20) * 100) / 100;
        });
      });
      return out;
    }
    // what a new record starts with: the Standard system
    const defaults = () => ({ ...DEFAULTS, tyres: clone(DEFAULT_TYRES), mult: clone(MULT), sets: clone(DEFAULT_SETS) });

    // The wear levels at which the audio set calls (1.42.0): the life the tyres have left, in whole percents from 1 to 99, highest first. A box that is left empty is no call; a record from before 1.42.0 has the three levels of the form (50, 25 and 10).
    function cleanCalls(rec: SF.TyreWearSystem | null | undefined) {
      const out: number[] = [];
      (['call1', 'call2', 'call3'] as const).forEach(k => {
        const v = rec ? rec[k] : undefined;
        if (v === '' || v === null || (typeof v === 'string' && v.trim() === '')) return; // (empty: no call at this level)
        const n = Math.round(Number(v === undefined ? DEFAULTS[k] : v));
        if (Number.isFinite(n) && n >= 1 && n <= 99 && !out.includes(n)) out.push(n);
      });
      return out.sort((a, b) => b - a);
    }
    // The settings of a record, cleaned into what the engine gets. ctx: { laneLen: [metres of every lane], disp: 'm' | 'ft' (the distance unit of the app) }. Gives null when there is no record.
    function clean(rec: SF.TyreWearSystem | null | undefined, ctx: { laneLen?: unknown; disp?: string } | null | undefined) {
      if (!rec || typeof rec !== 'object') return null;
      const c = ctx || {},
        unit = rec.unit === 'distance' ? 'distance' : 'lap';
      return {
        on: true,
        unit,
        disp: c.disp === 'ft' ? 'ft' : 'm',
        laneLen: (Array.isArray(c.laneLen) ? c.laneLen : []).map((n: string | number) =>
          Number.isFinite(Number(n)) && Number(n) > 0 ? Number(n) : 0
        ),
        practice: rec.practice === 'on',
        qualifying: rec.qualifying === 'on',
        tyres: cleanTyres(rec.tyres),
        mult: cleanMult(rec.mult),
        temperature: rec.tempOn === 'on' ? Temperature.clean(rec.temperature, CODES) : null,
        sets: { mode: rec.setsMode === 'car' || rec.setsMode === 'team' ? rec.setsMode : 'none', n: cleanSets(rec.sets) }, // (a record from before 1.41.0 has no sets: no limit)
        effect: rec.effect !== 'off',
        levers: { use: rec.eUse !== 'off', rate: rec.eRate !== 'off', tank: rec.eTank === 'on' },
        zero: pick(
          rec.zero,
          ZERO.map(z => z[0]),
          DEFAULTS.zero
        ),
        zeroPoints: Math.round(num(rec.zeroPoints, DEFAULTS.zeroPoints, 0, 100)),
        changeMs: Math.round(num(rec.changeSeconds, DEFAULTS.changeSeconds, 0, 600) * 1000),
        stop: rec.stop === 'add' ? 'add' : 'overlap',
        // New races use Push & Save as the only pace-wear source. Frozen legacy
        // race configurations retain their original factors when recovered by the engine.
        pace: { on: false, response: { combine: 'pushsave' } },
        warn: Math.round(num(rec.warn, DEFAULTS.warn, 0, 100)),
        crit: Math.round(num(rec.crit, DEFAULTS.crit, 0, 100)),
        calls: cleanCalls(rec),
        mand: cleanMand(rec),
        drive: cleanDrive(rec)
      };
    }
    // (WT4, WT5) what wears a tyre and what a worn set does to the brake, cleaned (a record from before the rework: what the car did, the curve)
    function cleanDrive(rec: Partial<SF.TyreWearSystem> | null | undefined) {
      const r: Record<string, unknown> = (rec || {}) as Record<string, unknown>;
      const low = Math.round(num(r.wearLow, DEFAULTS.wearLow, 0, 3) * 100) / 100;
      return {
        car: r.wearFrom !== 'laps',
        low,
        high: Math.max(low, Math.round(num(r.wearHigh, DEFAULTS.wearHigh, 0, 3) * 100) / 100),
        lane: Math.round(num(r.wearLane, DEFAULTS.wearLane, 0, 20) * 100) / 100,
        deslot: Math.round(num(r.wearDeslot, DEFAULTS.wearDeslot, 0, 50) * 100) / 100,
        brake: r.wornBrake === 'stays' ? 'stays' : 'curve'
      };
    }

    // ---- the mandatory stops (1.52.0) ----
    // The rule of a record, cleaned: null when it asks for nothing (no stops and no second tyre). stops: whole number of stops for tyres (0 to 20), two: two different dry tyres must be used,
    // penalty: none | time | points | dq, with seconds (to 1 hour) or points (to 100) for the first two. A record from before 1.52.0 has none of it, so it asks for nothing.
    function cleanMand(rec: SF.TyreWearSystem | null | undefined) {
      const r: Partial<SF.TyreWearSystem> = rec || {},
        stops = Math.round(num(r.mandStops, DEFAULTS.mandStops, 0, 20)),
        two = r.mandTwo === 'on';
      if (!stops && !two) return null;
      return {
        stops,
        two,
        penalty: pick(
          r.mandPenalty,
          MAND_PENALTIES.map(z => z[0]),
          DEFAULTS.mandPenalty
        ),
        seconds: Math.round(num(r.mandSeconds, DEFAULTS.mandSeconds, 0, 3600) * 10) / 10,
        points: Math.round(num(r.mandPoints, DEFAULTS.mandPoints, 0, 100))
      };
    }
    // Has a car kept the rule? stops: the stops it made for tyres (a stop counts when tyres were fitted); used: the tyres it drove laps on. Two different dry tyres are kept by two dry kinds,
    // and by any Intermediate or Wet tyre (a wet race is not held to the rule, as in Formula 1). missed: what was not kept ('stops', 'tyres').
    function mandCheck(mand: SF.TyreWearSettings['mand'] | undefined, stops: number, used: unknown) {
      const dry = new Set();
      let wet = false;
      (Array.isArray(used) ? used : []).forEach(code => {
        if (Wx.classOf(code) === 'dry') dry.add(Wx.cleanTyre(code));
        else wet = true;
      });
      const stopsOk = !mand || (Number(stops) || 0) >= mand.stops,
        tyresOk = !mand || !mand.two || wet || dry.size >= 2;
      return {
        stopsOk,
        tyresOk,
        ok: stopsOk && tyresOk,
        dry: dry.size,
        wet,
        missed: [...(stopsOk ? [] : ['stops']), ...(tyresOk ? [] : ['tyres'])]
      };
    }
    const secText = (n: number) => `${Math.round(n * 10) / 10} s`;
    const pointsText = (n: number) => `${n} penalty point${n === 1 ? '' : 's'}`;
    // the rule in words, for the form, the Home tab and the Help
    function mandText(m: SF.TyreWearSettings['mand'] | undefined) {
      if (!m) return '';
      const parts = [];
      if (m.stops > 0) parts.push(`at least ${m.stops} stop${m.stops === 1 ? '' : 's'} for tyres`);
      if (m.two) parts.push('two different dry tyres');
      const pen =
        m.penalty === 'time'
          ? `${secText(m.seconds)} added to the race time`
          : m.penalty === 'points'
            ? pointsText(m.points)
            : m.penalty === 'dq'
              ? 'the car is disqualified'
              : 'only noted in the results';
      return `Mandatory: ${parts.join(' and ')} (${pen} if not)`;
    }
    // where a car stands with the rule, in words, for the Tyre Change folder (v: what the engine's mandOf gives)
    function mandStateText(v: ReturnType<SF.Race['mandOf']> | undefined) {
      if (!v) return '';
      if (v.judged) return v.ok ? 'kept the rule' : 'did not keep the rule';
      if (v.ok) return 'done';
      const out = [];
      if (!v.stopsOk) out.push(`stops ${v.stops} of ${v.need}`);
      if (!v.tyresOk) out.push(`dry tyres ${Math.min(2, v.dry)} of 2`);
      return out.join(', ');
    }
    // what a car that did not keep the rule is told, from the 'mandatory' events of the race (empty when it kept it, or was not judged)
    function mandNote(events: SF.RaceEvent[] | null | undefined, car: number) {
      const out: string[] = [];
      (events || []).forEach((e: any) => {
        // any: an event of the race: a 'mandatory' one has ms or points only for its penalty, and they are compared as they are (undefined > 0 is false)
        if (!e || e.type !== 'mandatory' || e.car !== car || e.ok) return;
        const what = [];
        if ((e.missed || []).includes('stops'))
          what.push(`${Number(e.stops) || 0} of ${Number(e.need) || 0} mandatory stop${e.need === 1 ? '' : 's'} made`);
        if ((e.missed || []).includes('tyres')) what.push('two different dry tyres not used');
        const pen =
          e.how === 'time' && e.ms > 0
            ? `, ${secText(e.ms / 1000)} added`
            : e.how === 'points' && e.points > 0
              ? `, ${pointsText(e.points)}`
              : e.how === 'dq'
                ? ', disqualified'
                : '';
        out.push(what.join(' and ') + pen);
      });
      return out.join(', ');
    }

    // ---- the numbers ----
    const tyreOf = (cfg: SF.TyreWearSettings, code: string) => cfg.tyres[Wx.cleanTyre(code)];
    const unitM = (cfg: SF.TyreWearSettings) => (cfg.disp === 'ft' ? 100 * FT : 100); // the distance the wear is counted over, in metres: 100 m, or 100 ft
    // the % of life a tyre loses in one lap: its wear, times how much more or less it wears in this weather (a system that counts per distance: for the length of the lane of the car, in metres; without a length the lap counts as the distance)
    function wearPerLap(cfg: SF.TyreWearSettings, code: string, state: string, laneM: number) {
      const t = tyreOf(cfg, code),
        cls = Wx.classOf(code),
        m = (cfg.mult[STATE_KEYS.includes(state) ? state : 'dry'] || cfg.mult.dry)[cls];
      const per = t.wear * m;
      if (cfg.unit !== 'distance') return per;
      return per * (laneM > 0 ? laneM / unitM(cfg) : 1);
    }
    // how many percent a car is helped (+) or hindered (-) by its tyre at this life (0 to 100): +bonus when new, 0 at the cliff, -hindrance when worn out
    function effectPct(cfg: SF.TyreWearSettings, code: string, life: string | number) {
      const t = tyreOf(cfg, code),
        L = Math.max(0, Math.min(100, Number(life) || 0));
      if (L > t.cliff) return (t.bonus * (L - t.cliff)) / (100 - t.cliff);
      return t.cliff > 0 ? (-t.hind * (t.cliff - L)) / t.cliff : L <= 0 ? -t.hind : 0;
    }
    // the whole percentage the fuel levers get (a car is never helped or hindered by more than 90%)
    const effectLever = (cfg: SF.TyreWearSettings, code: string, life: number) =>
      Math.max(-MAXP, Math.min(MAXP, Math.round(effectPct(cfg, code, life))));
    // the colour of the life: ok, warn (the warning level and below), crit (the critical level and below), out (0%)
    function levelOf(cfg: SF.TyreWearSettings, life: number) {
      const L = Number(life) || 0;
      return L <= 0 ? 'out' : L <= cfg.crit ? 'crit' : L <= cfg.warn ? 'warn' : 'ok';
    }
    // how much a tyre has left: laps (at the pace of wear now), and the distance in the unit of the app (metres or feet)
    function left(cfg: SF.TyreWearSettings, code: string, state: string, life: number, laneM: number) {
      const per = wearPerLap(cfg, code, state, laneM),
        L = Math.max(0, Number(life) || 0),
        laps = per > 0 ? L / per : Infinity;
      const lap = laneM > 0 ? laneM : unitM(cfg),
        dist = Number.isFinite(laps) ? (laps * lap) / (cfg.disp === 'ft' ? FT : 1) : Infinity;
      return { laps, dist };
    }
    // what a new set lasts (the "Lasts about" of the form): laps, or metres (feet) when the record counts per distance
    function lasts(rec: { tyres?: unknown } | null | undefined, code: string) {
      const t = cleanTyres(rec && rec.tyres)[Wx.cleanTyre(code)];
      if (!(t.wear > 0)) return Infinity;
      return 100 / t.wear;
    }
    // The form edits a useful target lifetime, then keeps the proven stored representation
    // (percentage wear) underneath. A 50 lap target is 2% wear; 1,000 laps is 0.1%.
    function wearForLife(unit: string, _disp: string, life: number) {
      const n = Number(life);
      if (!(n > 0)) return 0;
      return Math.max(0, Math.min(100, Math.round(((unit === 'distance' ? 10000 : 100) / n) * 1e6) / 1e6));
    }
    function lifeForWear(unit: string, _disp: string, wear: number) {
      const w = Number(wear);
      return w > 0 ? (unit === 'distance' ? 10000 : 100) / w : Infinity;
    }
    const median = (values: unknown) => {
      const a = (Array.isArray(values) ? values : [])
        .map(Number)
        .filter(n => Number.isFinite(n) && n > 0)
        .sort((x, y) => x - y);
      if (!a.length) return 0;
      const mid = Math.floor(a.length / 2);
      return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
    };
    // Legacy frozen-race support only; new race configurations disable this factor.
    // Faster laps (smaller times) wear more. The pace history deliberately excludes the
    // current lap, so the lap cannot move the benchmark before its own wear is judged.
    function paceReference(cfg: { pace?: SF.TyreWearLegacyPace } | null | undefined, history: unknown) {
      const p = (cfg && cfg.pace) || {},
        Ps = typeof module !== 'undefined' ? require!('./pushsave.js') : root.PushSave;
      return Ps.benchmark(p.benchmark, history, p.trackTarget, p.pacePolicy);
    }
    function paceMultiplier(cfg: { pace?: SF.TyreWearLegacyPace } | null | undefined, history: unknown, lapMs: number) {
      const reference = paceReference(cfg, history);
      if (!cfg || !cfg.pace || !cfg.pace.on || !Number.isFinite(Number(lapMs)) || Number(lapMs) <= 0 || !(reference > 0))
        return { multiplier: 1, median: reference || median(history), ready: false };
      const Ps = typeof module !== 'undefined' ? require!('./pushsave.js') : root.PushSave,
        response = Ps.responsePolicy(cfg.pace.response || {});
      const med = reference,
        strength = response.custom ? response.strength : cfg.pace.strength === 'gentle' ? 0.5 : cfg.pace.strength === 'strong' ? 1.5 : 1;
      const raw = med > 0 ? med / Number(lapMs) : 1;
      return {
        multiplier: Math.max(
          response.custom ? response.minimum : 0.5,
          Math.min(response.custom ? response.maximum : 1.5, 1 + (raw - 1) * strength)
        ),
        median: med,
        ready: med > 0
      };
    }

    // what a new set lasts, in words (the "Lasts about" column of the form): "50 laps", or "333 m" ("1094 ft") when the system counts per distance (the wear is then per 100 m / 100 ft: 100 / wear of them)
    function lastsText(unit: string, disp: string, wear: number) {
      const w = Number(wear);
      if (!(w > 0)) return 'no wear';
      if (unit === 'distance') return `${Math.round(10000 / w)} ${disp === 'ft' ? 'ft' : 'm'}`;
      const n = Math.max(1, Math.round(100 / w));
      return `${n} ${n === 1 ? 'lap' : 'laps'}`;
    }
    // the grip curve of one tyre as a picture (SVG text): +bonus when new, 0 at the cliff, -hindrance at 0% life. t: { bonus, cliff, hind } (cleaned numbers)
    function curveSvg(t: Partial<SF.TyreWearCurve> | null | undefined) {
      const bonus = Math.max(0, Number(t && t.bonus) || 0),
        hind = Math.max(0, Number(t && t.hind) || 0),
        cliff = Math.max(0, Math.min(99, Number(t && t.cliff) || 0));
      const W = 440,
        H = 235,
        L = 44,
        R = 14,
        T = 26,
        B = 40,
        top = Math.max(10, Math.ceil(bonus / 10) * 10),
        bot = -Math.max(10, Math.ceil(hind / 10) * 10);
      const X = (life: number) => L + ((100 - life) / 100) * (W - L - R),
        Y = (v: number) => T + ((top - v) / (top - bot)) * (H - T - B);
      const grid = [];
      for (let v = bot; v <= top; v += 10)
        grid.push(
          `<line x1="${L}" y1="${Y(v).toFixed(1)}" x2="${W - R}" y2="${Y(v).toFixed(1)}" stroke="${v === 0 ? '#5b616c' : '#343b47'}" stroke-width="1"/><text x="${L - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#98a0ab">${v > 0 ? '+' + v : v < 0 ? MINUS + -v : 0}</text>`
        );
      const ticks = [100, 75, 50, 25, 0]
        .map(
          l =>
            `<text x="${X(l).toFixed(1)}" y="${H - B + 16}" text-anchor="${l === 100 ? 'start' : l === 0 ? 'end' : 'middle'}" font-size="11" fill="#98a0ab">${l}%</text>`
        )
        .join('');
      const p = (l: number, v: number) => `${X(l).toFixed(1)},${Y(v).toFixed(1)}`;
      const up = bonus > 0 ? `<polygon points="${p(100, 0)} ${p(100, bonus)} ${p(cliff, 0)}" fill="rgba(62,207,142,.28)"/>` : '';
      const down = hind > 0 ? `<polygon points="${p(cliff, 0)} ${p(0, -hind)} ${p(0, 0)}" fill="rgba(229,72,77,.32)"/>` : '';
      const dot = (l: number, v: number, c: string) => `<circle cx="${X(l).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="4.5" fill="${c}"/>`;
      const lab = (l: number, v: number, text: string, c: string, anchor: string, dy: number) =>
        `<text x="${X(l).toFixed(1)}" y="${(Y(v) + dy).toFixed(1)}" text-anchor="${anchor}" font-size="12" font-weight="700" fill="${c}">${text}</text>`;
      return (
        `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Grip curve: ${effectText(bonus)} when new, 0% at ${cliff}% life left, ${effectText(-hind)} at 0% life" style="max-width:100%;height:auto">${grid.join('')}${up}${down}` +
        `<polyline points="${p(100, bonus)} ${p(cliff, 0)} ${p(0, -hind)}" fill="none" stroke="#e8e6e1" stroke-width="2.5" stroke-linejoin="round"/>${dot(100, bonus, '#3ecf8e')}${dot(cliff, 0, '#ffb84d')}${dot(0, -hind, '#e5484d')}` +
        `${lab(100, bonus, `${effectText(bonus)} new`, '#6fe0ae', 'start', -9)}${lab(cliff, 0, `cliff at ${cliff}%`, '#ffc870', cliff < 12 ? 'end' : 'middle', -9)}${lab(0, -hind, `${effectText(-hind)} at 0%`, '#ff8a8e', 'end', -9)}${ticks}` +
        `<text x="${(L + (W - L - R) / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="#98a0ab">tyre life left</text></svg>`
      );
    }

    // ---- the sets (1.41.0) ----
    // Which set goes on at a stop. pool: the sets that are left in the box ({ H: 2, ... }), or null when there is no limit; ask: the tyre that is wanted (the weather's, the one the Race Director queued, or the same tyre);
    // own: the tyre the car races on; forced: the weather asks for it (Intermediate or Wet), so there is nothing else to take; anyTyre: the race has no weather, so every tyre can be fitted.
    // Gives { code } (and asked: the tyre that was wanted, when another one goes on because there is no set of it left), or null: no set can go on, the car keeps its worn tyres.
    function pickFit(pool: Record<string, number> | null | undefined, ask: string, own: string, forced: boolean, anyTyre: boolean) {
      const want = Wx.cleanTyre(ask);
      if (!pool) return { code: want };
      const has = (c: string) => (Number(pool[c]) || 0) > 0;
      if (has(want)) return { code: want };
      if (forced) return null; // (no Intermediate or Wet set: the car stays on the tyres it has)
      const order = [Wx.cleanTyre(own)].concat(CODES.filter((c: string) => anyTyre || Wx.classOf(c) === 'dry'));
      const code = order.find(c => c !== want && has(c));
      return code ? { code, asked: want } : null;
    }
    // how many sets are left in all (a pool, or null for no limit)
    const setsTotal = (pool: Record<string, number> | null | undefined) =>
      pool ? CODES.reduce((n: number, c: string) => n + Math.max(0, Number(pool[c]) || 0), 0) : null;
    // what the sets of a system say in words (the Help, the Home tab)
    function setsText(cfg: SF.TyreWearSettings | null | undefined) {
      if (!cfg || !cfg.sets || cfg.sets.mode === 'none') return 'no limit on the sets';
      const n = CODES.filter((c: string) => cfg.sets.n[c] > 0)
        .map((c: string) => `${cfg.sets.n[c]} ${Wx.tyreOf(c).name}`)
        .join(', ');
      return `sets ${cfg.sets.mode === 'team' ? 'shared by the team' : 'per car'}: ${n || 'none'}`;
    }

    // The choices of the "Next stop" list of a car in the Tyre Change folder: "Same (the tyre it races on)" first, then the tyres with their sets. row: a row of view(); weather: the race has weather
    // (the rain's tyres come from the weather, so only dry tyres can be queued). A tyre with no sets left can not be picked (but a tyre that is queued stays in the list); the tyre the car races on is the first choice, so it is left out.
    function nextChoices(row: SF.TyreWearViewRow | null | undefined, weather: boolean) {
      const lim = !!(row && row.sets),
        nm = (n: number | null) => `${n} ${n === 1 ? 'set' : 'sets'}`,
        own = (row && row.own) || Wx.DEFAULT_TYRE;
      const out = [
        {
          value: '',
          text: `Same (${Wx.tyreName(own)}${lim ? ` \u00b7 ${nm(Math.max(0, Number(row!.sets![own]) || 0))}` : ''})`,
          disabled: false,
          hidden: false
        }
      ];
      Wx.TYRES.forEach((t: SF.TyreDef) => {
        const n = lim ? Math.max(0, Number(row!.sets![t.code]) || 0) : null;
        out.push({
          value: t.code,
          text: `${t.name}${lim ? ` (${nm(n)})` : ''}`,
          disabled: (!!weather && t.cls !== 'dry' && !t.custom) || (lim && n! <= 0 && row!.queued !== t.code),
          hidden: t.code === own
        });
      });
      return out;
    }
    // what is said under the "Next stop" list: who decided what goes on at the next stop
    function nextNote(row: SF.TyreWearViewRow | null | undefined) {
      if (!row) return '';
      if (row.fitting) return 'The tyres are being changed now';
      const n: { code?: string; kind?: string } = row.next || {};
      if (n.kind === 'weather') return `${Wx.tyreName(n.code)} from the weather${row.queued ? `, then ${Wx.tyreName(row.queued)}` : ''}`;
      if (n.kind === 'queued') return 'Queued by the Race Director';
      return 'Nothing queued';
    }

    // ---- words ----
    const MINUS = '−';
    const lapsWord = (n: number) => `${n} ${n === 1 ? 'lap' : 'laps'}`;
    const effectText = (pct: number) => {
      const n = Math.round(Number(pct) || 0);
      return n > 0 ? `+${n}%` : n < 0 ? `${MINUS}${-n}%` : '0%';
    };
    const shownLife = (life: number) => {
      const L = Number(life) || 0;
      return L <= 0 ? 0 : Math.max(1, Math.min(100, Math.round(L)));
    };
    // "14 laps" / "205 m", for what is left; a tyre that does not wear says so
    function leftText(cfg: SF.TyreWearSettings, l: ReturnType<typeof left>) {
      if (!Number.isFinite(l.laps)) return 'no wear';
      if (cfg.unit === 'distance') return `${Math.max(0, Math.round(l.dist))} ${cfg.disp === 'ft' ? 'ft' : 'm'}`;
      const n = Math.max(0, Math.ceil(l.laps - 1e-9));
      return lapsWord(n);
    }
    const zeroText = (cfg: SF.TyreWearSettings) =>
      cfg.zero === 'points'
        ? `${cfg.zeroPoints} penalty point${cfg.zeroPoints === 1 ? '' : 's'} a lap at 0%`
        : cfg.zero === 'lap'
          ? 'the lap does not count at 0% until the car pits'
          : cfg.zero === 'retire'
            ? 'the car retires at 0%'
            : 'nothing happens at 0%';
    // one line for the Home tab and the Help
    function rulesText(cfg: SF.TyreWearSettings | null | undefined) {
      if (!cfg) return '';
      return `Wear per ${cfg.unit === 'distance' ? (cfg.disp === 'ft' ? '100 ft' : '100 m') : 'lap'}; ${cfg.effect ? 'the grip helps and hinders through the fuel rules' : 'no effect on the fuel rules'}; ${zeroText(cfg)}; changing tyres takes ${cfg.changeMs / 1000} s${cfg.changeMs ? '' : ' (no time)'}${cfg.sets && cfg.sets.mode !== 'none' ? `; ${setsText(cfg)}` : ''}${cfg.mand ? `; ${mandText(cfg.mand).replace(/^Mandatory: /, 'mandatory: ')}` : ''}${cfg.temperature ? '; simulated temperature adds wear outside the working range' : ''}.`;
    }

    // what a car is doing with its tyres, in words, for the Tyre Change folder: the tyre that goes on while the tyres are being changed, "Box now" at 0%, "Box soon" at the critical level. cls: fit, out, crit, ok
    function stateOf(r: SF.TyreWearViewRow | null | undefined) {
      if (!r) return { text: '', cls: '' };
      if (r.fitting) {
        const sec = Number.isFinite(r.fitLeft) ? ` · ${(Math.max(0, r.fitLeft!) / 1000).toFixed(1)} s` : '';
        return { text: `Fitting ${(Wx.tyreOf(r.fitting) || {}).name || ''}${sec}`.trim(), cls: 'fit' };
      }
      if (r.level === 'out') return { text: 'Box now', cls: 'out' };
      if (r.level === 'crit') return { text: 'Box soon', cls: 'crit' };
      return { text: 'Driving', cls: 'ok' };
    }

    // ---- what the screens show (the Tyre Change folder, the widgets, the grids) ----
    // eng: the engine (the race window's, or the one a viewer follows); lanes: the lane numbers (0...); t: the clock of the screen (as performance.now()).
    // Gives { on, cfg, rows: [{ lane, who, code, tyre, color, life, shown, level, effect, effectText, leftText, lapsLeft, fitting, fitText, stops }] }.
    function view(eng: any, lanes: number[], t: number) {
      // any: the race (engine.ts R): its twOf row is typed loosely in race.d.ts (SF.TyreView: level a number, left unknown); it is levelOf's word and left's figures
      const cfg = eng && eng.tyrewear;
      if (!cfg) return { on: false, cfg: null, rows: [] };
      const rows: SF.TyreWearViewRow[] = [];
      (lanes || []).forEach((l: number) => {
        const i = eng.cars.findIndex((c: SF.Car) => c.lane === l);
        if (i < 0) return;
        const c = eng.cars[i],
          d = eng.twOf(i, t);
        if (!d) return;
        const ty = Wx.tyreOf(d.tyre) || Wx.tyreOf(Wx.DEFAULT_TYRE);
        const setsMode = d.setsMode || cfg.sets.mode;
        const team = d.sets && setsMode === 'team' && c.teamId ? eng.cars.filter((x: SF.Car) => x.teamId === c.teamId) : null; // (the cars that share the sets)
        rows.push({
          ...(Wx.TYRES.some((t: SF.TyreDef) => t.custom) ? { icon: ty.icon || ty.code, catalog: Wx.TYRES } : {}),
          lane: l,
          who: c.teamName ? `${c.teamName} · ${c.driverName}` : c.driverName || '',
          code: ty.code,
          tyre: ty.name,
          color: ty.color,
          life: d.life,
          shown: shownLife(d.life),
          level: d.level,
          temperature: d.temperature || null,
          effect: d.effect,
          effectText: d.effect === null ? '' : effectText(d.effect),
          leftText: leftText(cfg, d.left),
          lapsLeft: d.left.laps,
          fitting: d.fitting,
          fitLeft: d.fitLeft,
          stops: d.stops,
          // (race systems rework WT4, WT5) the brake of the set and where the wear of the last lap came from
          brake: d.brake ?? 100,
          whyText: d.why && root.TyreDrive ? root.TyreDrive.whyText(d.why, cfg.drive) : '',
          own: d.own,
          next: d.next,
          queued: d.queued || '',
          sets: d.sets,
          setsStart: d.sets ? d.setsStart || cfg.sets.n : null,
          setsTotal: setsTotal(d.sets),
          setsMode,
          teamName: team ? c.teamName || '' : '',
          teamDrivers: team ? team.map((x: SF.Car) => x.driverName || `Car ${x.lane + 1}`) : [],
          mand: eng.mandOf ? eng.mandOf(i) : null
        });
      });
      return { on: true, cfg, rows };
    }

    const api = {
      Temperature,
      presetOf,
      MAND_PENALTIES,
      cleanMand,
      cleanDrive,
      mandCheck,
      mandText,
      mandNote,
      mandStateText,
      cleanCalls,
      nextChoices,
      nextNote,
      DEFAULT_SETS,
      SETS_MODES,
      cleanSets,
      pickFit,
      setsTotal,
      setsText,
      CODES,
      NUMS,
      LIMITS,
      MAXP,
      PRESETS,
      PRESET_KEYS,
      DEFAULT_TYRES,
      MULT,
      ZERO,
      DEFAULTS,
      defaults,
      cleanTyres,
      cleanMult,
      clean,
      wearPerLap,
      effectPct,
      effectLever,
      levelOf,
      left,
      lasts,
      wearForLife,
      lifeForWear,
      median,
      paceReference,
      paceMultiplier,
      effectText,
      shownLife,
      leftText,
      zeroText,
      rulesText,
      view,
      unitM,
      lastsText,
      curveSvg,
      stateOf
    };
    return api;
  }
  const api: any = create(Weather); // any: the module: its functions are wrapped by name below, and withTyres is added
  const withTyres = (tyres: unknown) => {
    const weather = Weather.withTyres(tyres);
    if (weather === Weather) return api;
    if (!contexts.has(weather)) contexts.set(weather, create(weather));
    return contexts.get(weather);
  };
  // Public callers can supply a record/config; the engine binds a context once.
  for (const key of ['clean', 'wearPerLap', 'effectPct', 'effectLever', 'left', 'lasts', 'rulesText', 'setsText']) {
    const base = api[key];
    api[key] = (cfg: { tyres?: unknown } | null | undefined, ...rest: unknown[]) => {
      const local = withTyres(cfg?.tyres);
      return (local === api ? base : local[key])(cfg, ...rest);
    };
  }
  for (const key of ['cleanTyres', 'presetOf']) {
    const base = api[key];
    api[key] = (tyres: unknown, ...rest: unknown[]) => {
      const local = withTyres(tyres);
      return (local === api ? base : local[key])(tyres, ...rest);
    };
  }
  const baseView = api.view;
  // (review QA3) one race update asks for the view from several places (the Tyre Change folder, the lane cards, the widgets): within 100 ms
  // of the screen's clock, for the same lanes and nothing new in the race log, the view made last is given again
  const viewMemo = new WeakMap<object, { key: string; t: number; out: unknown; fns: unknown[] }>();
  api.view = (eng: SF.Race, ...rest: unknown[]) => {
    const local = withTyres(eng?.cfg?.tyrewear?.tyres || eng?.tyrewear?.tyres);
    const make = () => (local === api ? baseView : local.view)(eng, ...rest);
    if (!eng || typeof eng !== 'object') return make();
    const lanes = rest[0],
      t = Number(rest[1]),
      key = [
        Array.isArray(lanes) ? lanes.join(',') : '',
        eng.status,
        Array.isArray(eng.events) ? eng.events.length : 0,
        // (what a row is made of: the tyre fields of each car, its stop, the mandatory stops, and the race's tyre sets)
        JSON.stringify(
          Array.isArray(eng.cars)
            ? eng.cars.map((c: SF.Car) =>
                c
                  ? [
                      c.tyre,
                      c.blockAt,
                      !!c.pit,
                      c.msUsed,
                      c.msDone,
                      Object.keys(c)
                        .filter(k => k.startsWith('tw'))
                        .map(k => [k, (c as unknown as Record<string, unknown>)[k]])
                    ]
                  : null
              )
            : null
        ),
        JSON.stringify((eng as unknown as { twTeams?: unknown }).twTeams ?? null),
        (eng as unknown as { resources?: { revision?: number } }).resources?.revision ?? ''
      ].join('|'),
      m = viewMemo.get(eng),
      fns = [(eng as unknown as Record<string, unknown>).twOf, (eng as unknown as Record<string, unknown>).mandOf];
    if (m && m.key === key && m.fns[0] === fns[0] && m.fns[1] === fns[1] && Number.isFinite(t) && t >= m.t && t - m.t < 100)
      return m.out as ReturnType<typeof baseView>;
    const out = make();
    if (Number.isFinite(t)) viewMemo.set(eng, { key, t, out, fns });
    return out;
  };
  api.withTyres = withTyres;
  root.TyreWear = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var TyreWear: typeof TyreWearLib;
