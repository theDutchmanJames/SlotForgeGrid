// SlotForge Grid (plan §3 "Effective limit per car", §4): the race systems act on the cars. Every car gets the lowest top speed its sources
// allow, with every source kept, so the Race Director and the audio can say why:
//   retired (by the Race Director, damage or a failure) → 0 % (the car stops)
//   an empty tank → ccEmpty % until it refuels
//   damage level k (0, 1, 2 …) → 100 − ccDamage × (k + 1) %, never below 20 %
//   a failure → ccFailure %
//   Balance of Power, the weather and the tyres (the engine's signed percentages; negative = hindered) → the field cap + their sum, each with
//   its own chip ('bop', 'weather', 'tyres'). (oXigen speed effects, preview option A) when Balance of Power works through the top speed, the
//   field runs at 100 − room % ('headroom') and a helped car rises above it, up to 100 %; no car goes below 100 − the most a car is hindered
//   a rule plugin's speed cap (ruleplugin.ts speedCap, kept with the car's last counted lap) → that %
//   (O8) the driver's level (Kid, Rookie, Club, Pro; car.ccLevel from the driver record or the Home grid row) → its % ('driver')
//   (O9) fuel weight: a full tank costs ccFuelWeight %, fading to 0 as the tank empties ('fuelweight')
//   (R5) the Race Director's own value for the car (car.ccManual.max, the Race Control car panel) → that % ('manual'), also with car control off
//   a held Service Stop (engine.ts car.pitHold) → 0 % until the stop is released, also with car control off: the car stays in the pit lane
//   (race systems DP4) a damage level with its own top speed and brake (damage.ts capOf, car.dmgCap) → that %, else the step below
//   a Time Token Session (tokens.ts): a car with no time bought, or whose time is up → 0 % until time is added, also with car control off
//   (race systems, Service Stop) a hold of the shared hold API (pithold.ts, car.holds: a driver swap, the spare engine, a repair, a refuel, a
//   stop-and-go, a tyre change; the device holds the pit work, penaltyrules.ts, and the refuelling, engine.ts FF3) → 0 % ('pithold') while
//   any lasts, also with car control off, as a held Service Stop: one source however many kinds of work, so the car moves when the last ends
//   (BC3) a protected Kid or Rookie (rookie.ts, car.rook): the speed earned with clean laps ('rookie') instead of the level's cap, and its minimum
//   (BC4) the car's class (multiclass.ts, car.classCap): its top speed ('class'), its brake and its pit-lane speed
//   (BC10) a used-up engine (resources.ts, car.engWorn): 90 % ('engine') until the next stop fits the spare
// Beside the top speed (command 2) a car has a minimum speed (command 3: the Race Director's traffic car, a Kid's level), a brake (command 5:
// a brake failure, a wet track, the Race Director's value; O13, waits for hardware test T15) and a pit-lane speed (command 1, the Race
// Director's value; T23). settingsOf() gives all four as device values; the oXigen binding sends them (oxigenlink.ts).
// The limit is a percentage of the top speed the device is set to (oXigen: the dongle's Max speed). Only a device that caps a car while it drives
// (devicefacts.ts topSpeed 'live') is sent it.
// Pure functions over the engine's cars and the race setup, so they are tested in Node.
const CarControlLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const DEFAULTS = {
      empty: 30,
      damage: 15,
      failure: 60,
      fuelWeight: 4, // (race systems rework FF4: fuel weight on by default)
      brakeFail: 50,
      brakeWet: 80,
      brakeAll: 100,
      room: 6,
      maxHinder: 15
    },
    FLOOR = 20, // (the lowest a damaged car goes: it can still limp to the pits)
    ENGINE_WORN = 90; // (BC10: a used-up engine runs on at this top speed until the spare is fitted)
  const DF = (): typeof DeviceFactsLib => root.DeviceFacts || require!('./devicefacts.js');
  /** (race systems rework WT6) a cold out-lap brakes this much lower (%) */
  const TYRE_COLD = 10;
  // (race systems rework FF5, FF7) what a car's failure does to it now (failureacts.ts), with the setup's numbers for a failure that does not say
  const FAL = (): typeof FailureActsLib | null => root.FailureActs || (typeof module !== 'undefined' ? require!('./failureacts.js') : null);
  function failAct(car: Partial<SF.Car>, o: { failure: number; brakeFail: number; pitSide: string }) {
    const fa = FAL();
    if (fa) return fa.act(car, { flat: o.failure, brakeFlat: o.brakeFail, pitSide: o.pitSide });
    if (!car.fail) return null;
    return {
      pct: o.failure,
      brake: /brake/i.test(String(car.fail.name || '')) ? o.brakeFail : 100,
      min: 0,
      lane: '' as const,
      phase: 'flat',
      does: 'flat'
    };
  }
  /** (O8) the driver levels: top speed and minimum speed (%); App Settings › Timing Hardware › oXigen can change them (settings.ccLevelTable) */
  const LEVELS: [string, string, number, number][] = [
    ['kid', 'Kid', 50, 8],
    ['rookie', 'Rookie', 75, 0],
    ['club', 'Club', 90, 0],
    ['pro', 'Pro', 100, 0]
  ];
  const num = (v: unknown, d: number, lo: number, hi: number) =>
    v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Math.max(lo, Math.min(hi, Number(v)));
  /** the level table: [{ key, name, pct, min }], with App Settings' own numbers where it has them */
  function levelTable(settings?: Record<string, unknown> | null) {
    const own = ((settings && settings.ccLevelTable) || {}) as Record<string, { pct?: unknown; min?: unknown }>;
    return LEVELS.map(([key, name, pct, min]) => ({
      key,
      name,
      pct: Math.round(num(own[key]?.pct, pct, 10, 100)),
      min: Math.round(num(own[key]?.min, min, 0, 50))
    }));
  }
  /** what a car of a driver at this level carries (car.ccLevel), or null for no level */
  function levelEntry(level: unknown, settings?: Record<string, unknown> | null): SF.CarLevel | null {
    const l = levelTable(settings).find(x => x.key === level);
    return l ? { key: l.key, name: l.name, pct: l.pct, min: l.min } : null;
  }
  /** the car-control settings of a race setup, with the defaults for anything missing. bop: the race's Balance of Power settings (the engine's
   * cfg.bop, bop.ts clean) when the race has it: whether it acts through the top speed, the room for helped cars and the most a car is hindered */
  function options(setup: Record<string, unknown> | null | undefined, bopIn?: object | null) {
    const s = setup || {},
      bop = (bopIn || null) as Record<string, unknown> | null,
      n = (v: unknown, d: number, max: number) => num(v, d, 0, max);
    const via = bop ? (bop.via === 'fuel' || bop.via === 'speed' ? String(bop.via) : 'both') : '',
      speedBop = !!bop && s.ccBop !== 'off' && via !== 'fuel';
    return {
      on: s.carControl === 'on',
      empty: n(s.ccEmpty, DEFAULTS.empty, 100),
      damage: n(s.ccDamage, DEFAULTS.damage, 50),
      failure: n(s.ccFailure, DEFAULTS.failure, 100),
      bop: s.ccBop !== 'off',
      fuelWeight: n(s.ccFuelWeight, DEFAULTS.fuelWeight, 50),
      levels: s.ccLevels === 'on',
      brakeFail: n(s.ccBrakeFail, DEFAULTS.brakeFail, 100),
      brakeWet: n(s.ccBrakeWet, DEFAULTS.brakeWet, 100),
      brakeAll: n(s.ccBrakeAll, DEFAULTS.brakeAll, 100),
      /** (race systems rework FF5) the lane that leads to the pit lane (oXigen race rules: oxPitSide), for a failure that limps in */
      pitSide: s.oxPitSide === 'up' ? 'up' : 'down',
      /** '' (no Balance of Power settings given: a hindered car is capped, as before), 'fuel', 'speed' or 'both' */
      via,
      speedBop,
      // (a race that only hinders needs no room for helped cars)
      room: speedBop && bop!.who !== 'hinder' ? Math.round(num(bop!.room, DEFAULTS.room, 0, 30)) : 0,
      maxHinder: speedBop ? Math.round(num(bop!.maxHinder, DEFAULTS.maxHinder, 1, 80)) : 100
    };
  }
  type Opts = ReturnType<typeof options>;
  /** (O1) does the race's Balance of Power, weather and tyres act through the top speed (a device that does it, car control on, ccBop on)?
   * device: the timing hardware */
  const speedFx = (setup: Record<string, unknown> | null | undefined, device: string | null | undefined) =>
    !!setup && setup.carControl === 'on' && setup.ccBop !== 'off' && DF().use(device, 'speedFx');
  // the speed cap a rule plugin asked for after the car's last counted lap (engine.ts keeps it in car.pluginLaps; ruleplugin.ts capOf), or null.
  // On Live Race and the phones the car has no pluginLaps: the race window sends the latest cap as car.ruleCap (liveshare.ts)
  const ruleCap = (car: Partial<SF.Car>) => {
    const v = Array.isArray(car.pluginLaps) ? car.pluginLaps[car.pluginLaps.length - 1]?.speedCap : car.ruleCap;
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  type Source = SF.CarControlSource;
  const pctOf = (x: number) => Math.max(0, Math.min(100, Math.round(x)));
  /** the Race Director's own values for a car (car.ccManual), cleaned: each null when not set */
  function manualOf(car: Partial<SF.Car> | null | undefined) {
    const m = ((car && car.ccManual) || {}) as SF.CarManual,
      v = (x: unknown) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : pctOf(Number(x)));
    const min = v(m.min);
    return {
      max: v(m.max),
      min: min && min > 0 ? Math.min(min, 60) : null,
      brake: v(m.brake),
      pit: v(m.pit),
      lane: (min && (m.lane === 'up' || m.lane === 'down') ? m.lane : '') as '' | 'up' | 'down'
    };
  }
  /** the limit of one car: { pct, why } (why: every source that acts on it, lowest first; a source at 100 % is a helped car, kept to say so).
   * token: the car's Time Token state in a Time Token Session ('idle', 'running', 'warning', 'out'; tokens.ts stateOf), nothing in any other
   * race. more.tank: the car's tank now (the engine's tankOf), for the fuel weight. more.pushing: the car is on a push (oXigen race rules
   * O14): free of the field caps, the push-to-pass cap (car.ruleSlow) and Balance of Power's room for helped cars alike */
  function limitOf(
    car: Partial<SF.Car> | null | undefined,
    o: Opts,
    token?: string | null,
    more: { tank?: number | null; pushing?: boolean } = {}
  ): { pct: number; why: Source[] } {
    const why: Source[] = [];
    if (token === 'idle' || token === 'out') why.push({ src: 'token', pct: 0 });
    if (car && (car.pitHold || (car.holds && Object.keys(car.holds).length)) && !car.done) {
      const keys = !car.pitHold && car.holds ? Object.keys(car.holds) : [],
        PH = root.PitHold || (typeof module !== 'undefined' ? require!('./pithold.js') : null);
      why.push({ src: 'pithold', pct: 0, ...(keys.length ? { name: keys.map(k => (PH ? PH.holdText(k) : k)).join(', ') } : {}) });
    }
    const man = manualOf(car);
    if (man.max !== null && man.max < 100) why.push({ src: 'manual', pct: man.max });
    // (oXigen race rules, oxigenrules.ts) a slow-down penalty or the push-to-pass field cap (car.ruleSlow), also with car control off
    if (car && car.ruleSlow && car.ruleSlow.pct < 100 && !car.done) why.push({ src: car.ruleSlow.src, pct: pctOf(car.ruleSlow.pct) });
    // a car out of the race (retired, disqualified, put out by damage or a failure) stops, also with car control off
    if (car && (car.retired || car.dmgOut || car.failOut === 'retire')) why.push({ src: 'retired', pct: 0 });
    // (car control off: only these act, a held Service Stop, a Time Token car without time, a car out of the race, the Race Director's own
    // value and the race rules' slow-downs; the car gets the lowest of them)
    if (!car || !o.on) {
      why.sort((a, b) => a.pct - b.pct);
      return { pct: why.length ? why[0].pct : 100, why };
    }
    if (car.outOfFuel) why.push({ src: 'fuel', pct: pctOf(o.empty) });
    const cap = car.dmgCap && car.dmgCap.level === car.dmgLvl ? car.dmgCap : null;
    if (cap && cap.speed !== null) {
      if (cap.speed < 100) why.push({ src: 'damage', pct: pctOf(cap.speed), name: cap.name });
    } else if (Number.isInteger(car.dmgLvl) && (car.dmgLvl as number) >= 0 && o.damage > 0)
      why.push({ src: 'damage', pct: Math.max(FLOOR, pctOf(100 - o.damage * ((car.dmgLvl as number) + 1))) });
    // (race systems rework FF5, FF7) a failure acts in its own way (failureacts.ts): a cap, a fade, a limp; the warning lap costs 3 %
    const fa = failAct(car, o);
    if (fa && fa.pct < 100) why.push({ src: 'failure', pct: fa.pct, ...(fa.phase === 'warn' ? { name: 'warning' } : {}) });
    const rule = ruleCap(car);
    if (rule !== null && rule < 100) why.push({ src: 'rule', pct: pctOf(rule) });
    const lv = car.ccLevel as SF.CarLevel | null | undefined,
      rook = car.rook as SF.RookieState | null | undefined;
    if (rook && Number.isFinite(rook.pct)) {
      if (rook.pct < 100) why.push({ src: 'rookie', pct: pctOf(rook.pct), name: lv ? lv.name : 'Rookie' }); // (BC3: earned, instead of the level's cap)
    } else if (o.levels && lv && Number.isFinite(lv.pct) && lv.pct < 100) why.push({ src: 'driver', pct: pctOf(lv.pct), name: lv.name });
    const cls = car.classCap as SF.ClassCap | null | undefined;
    if (cls && cls.speed < 100) why.push({ src: 'class', pct: pctOf(cls.speed), name: cls.name });
    if (car.engWorn) why.push({ src: 'engine', pct: ENGINE_WORN });
    const tank = Number(more.tank);
    if (o.fuelWeight > 0 && tank > 0 && Number.isFinite(Number(car.fuel))) {
      const cost = (o.fuelWeight * Math.max(0, Math.min(tank, Number(car.fuel)))) / tank,
        p = pctOf(100 - cost);
      if (p < 100) why.push({ src: 'fuelweight', pct: p, delta: -Math.round(cost) });
    }
    if (o.bop) {
      // the field cap (option A) and the signed percentages on top of it; '' (no BoP settings known) keeps the old rule: only a hindrance caps
      const base = 100 - (more.pushing ? 0 : o.room),
        comps: [string, number][] = [
          ['bop', o.via === 'fuel' ? 0 : Number(car.bop) || 0],
          ['weather', Number(car.wxs ?? car.wx) || 0], // (race systems rework WT1: the weather's share of the speed; an older car: its handicap)
          ['tyres', Number(car.tw) || 0]
        ].filter(([, v]) => v !== 0) as [string, number][],
        sum = comps.reduce((a, [, v]) => a + v, 0);
      // (review WT2) the most BoP may hinder (maxHinder) floors its own share only: the weather and the tyres take grip below it
      const bopV = o.via === 'fuel' ? 0 : Number(car.bop) || 0,
        withBop = o.speedBop ? Math.max(100 - o.maxHinder, base + bopV) : base + bopV,
        pct = Math.max(0, pctOf(withBop + sum - bopV));
      if (o.speedBop) {
        if (o.room > 0 && !more.pushing && !((Number(car.bop) || 0) > 0)) why.push({ src: 'headroom', pct: base });
        for (const [src, v] of comps) why.push({ src, pct: Math.min(100, pct), delta: v });
      } else if (sum < 0) for (const [src, v] of comps) why.push({ src, pct, delta: v });
    }
    why.sort((a, b) => a.pct - b.pct);
    return { pct: why.length ? why[0].pct : 100, why };
  }
  /** the limits of every car of a race, by car index */
  const limits = (cars: Partial<SF.Car>[] | null | undefined, setup: Record<string, unknown> | null | undefined) => {
    const o = options(setup);
    return (cars || []).map(c => limitOf(c, o));
  };
  /** (O13) the brake of one car (command 5; 100 = no limit): the Race Director's value, a brake failure, a wet track. more.wet: the weather is wet */
  function brakeOf(car: Partial<SF.Car> | null | undefined, o: Opts, more: { wet?: boolean } = {}): { pct: number; why: Source[] } {
    const why: Source[] = [],
      man = manualOf(car);
    if (man.brake !== null && man.brake < 100) why.push({ src: 'manual', pct: man.brake });
    if (car && o.on) {
      // (race systems rework FF5) a brake failure drops the brake to its own number (an older one: the setup's)
      const fa = failAct(car, o);
      if (fa && fa.brake < 100) why.push({ src: 'failure', pct: fa.brake });
      // (WT1) the brake of the car's tyre in this weather (the grip table); without one, the setup's wet brake while it is wet
      const wb = Number.isFinite(Number(car.wxBrake)) ? pctOf(Number(car.wxBrake)) : more.wet ? pctOf(o.brakeWet) : 100;
      if (wb < 100) why.push({ src: 'weather', pct: wb });
      // (WT5, WT6) a worn set loses the brake with its grip, a cold out-lap brakes 10 lower
      const tb = Math.min(Number.isFinite(Number(car.twBrake)) ? pctOf(Number(car.twBrake)) : 100, car.twOut ? 100 - TYRE_COLD : 100);
      if (tb < 100) why.push({ src: 'tyres', pct: tb });
      const cls = car.classCap as SF.ClassCap | null | undefined;
      if (cls && cls.brake < 100) why.push({ src: 'class', pct: pctOf(cls.brake), name: cls.name }); // (BC4)
      const cap = car.dmgCap && car.dmgCap.level === car.dmgLvl ? car.dmgCap : null; // (race systems DP4: the damage level's brake)
      if (cap && cap.brake !== null && cap.brake < 100) why.push({ src: 'damage', pct: pctOf(cap.brake), name: cap.name });
    }
    why.sort((a, b) => a.pct - b.pct);
    return { pct: why.length ? why[0].pct : 100, why };
  }
  /** the minimum speed of one car (command 3; 0 = none) and the lane change it forces: the Race Director's traffic car, else a Kid's level */
  function minOf(car: Partial<SF.Car> | null | undefined, o: Opts): { pct: number; src: string; lane: '' | 'up' | 'down' } {
    const man = manualOf(car);
    if (man.min !== null) return { pct: man.min, src: 'manual', lane: man.lane };
    // (race systems rework FF5) a failure that limps in: it drives itself into the pit lane, the pit-side lane forced
    const fa = car && o.on ? failAct(car, o) : null;
    if (fa && fa.min > 0) return { pct: Math.min(50, fa.min), src: 'failure', lane: fa.lane };
    const lv = car && (car.ccLevel as SF.CarLevel | null | undefined),
      rook = car && (car.rook as SF.RookieState | null | undefined);
    // (BC3) a protected driver's minimum speed (6 %: the car never stalls in a corner), or the level's own when that is higher
    if (car && o.on && rook && Number(rook.min) > 0)
      return { pct: Math.min(50, pctOf(Math.max(Number(rook.min), lv && lv.min > 0 ? lv.min : 0))), src: 'rookie', lane: '' };
    if (car && o.on && o.levels && lv && lv.min > 0) return { pct: Math.min(50, pctOf(lv.min)), src: 'driver', lane: '' };
    return { pct: 0, src: '', lane: '' };
  }
  /** the device value for a limit: pct of the top speed (0–255) */
  const speedValue = (pct: number, top = 255) =>
    Math.max(0, Math.min(255, Math.round((Math.max(0, Math.min(255, Number(top) || 0)) * pctOf(pct)) / 100)));
  /** command 3's speed (0–127, the scale the dongle halves) for a minimum speed in % of full speed */
  const minSpeedOf = (pct: number) => Math.max(0, Math.min(127, Math.round((127 * pctOf(pct)) / 100)));
  /** everything one car is sent, as device values (255 / 0 = neutral) and the percentages they come from. more: tank (fuel weight), wet (brakes);
   * top: the track's own top speed (0-255: "Maximum speed while racing", the live track power), of which the car gets its share: pct is what the
   * car really gets, cap its own limit without the track power */
  function settingsOf(
    car: Partial<SF.Car> | null | undefined,
    o: Opts,
    token?: string | null,
    more: { tank?: number | null; wet?: boolean; pushing?: boolean; top?: number } = {}
  ): SF.CarControlState {
    const limit = limitOf(car, o, token, more),
      top = more.top === undefined ? 255 : Math.max(0, Math.min(255, more.top)),
      power = pctOf((top / 255) * 100),
      brake = brakeOf(car, o, more),
      min = minOf(car, o),
      cls = car && o.on ? (car.classCap as SF.ClassCap | null | undefined) : null,
      // (DP8) a drive-through to serve limits the pit-lane speed when the Race Director set none
      own = manualOf(car).pit ?? (car && Number(car.dtPit) > 0 && !car.done ? pctOf(Number(car.dtPit)) : null),
      // (BC4) the class's pit-lane speed: the lower of it and the one above
      pit = cls && cls.pit < 100 ? (own === null ? pctOf(cls.pit) : Math.min(own, pctOf(cls.pit))) : own;
    // (a car that must stand never drives itself)
    const minPct = limit.pct === 0 ? 0 : min.pct;
    return {
      pct: pctOf((limit.pct * top) / 255),
      why: power < 100 && limit.pct > 0 ? [...limit.why, { src: 'power', pct: power }].sort((a, b) => a.pct - b.pct) : limit.why,
      cap: limit.pct,
      brake: brake.pct,
      brakeWhy: brake.why,
      min: minPct,
      minSrc: minPct ? min.src : '',
      lane: minPct ? min.lane : '',
      pit: pit === null ? 100 : pit,
      values: {
        maxSpeed: speedValue(limit.pct, top),
        minSpeed: minPct ? minSpeedOf(minPct) : 0,
        brake: speedValue(brake.pct),
        pitSpeed: speedValue(pit === null ? 100 : pit)
      }
    };
  }
  /** (R5) the Race Director sets a car by hand (patch: max, min, brake, pit, lane; null clears one); true when anything changed */
  function setManual(car: Partial<SF.Car> | null | undefined, patch: Partial<SF.CarManual> | null) {
    if (!car) return false;
    const was = JSON.stringify(manualOf(car));
    if (patch === null) delete car.ccManual;
    else {
      const next: SF.CarManual = { ...((car.ccManual || {}) as SF.CarManual) };
      for (const k of ['max', 'min', 'brake', 'pit'] as const)
        if (k in patch) {
          const v = patch[k];
          if (v === null || v === undefined || !Number.isFinite(Number(v))) delete next[k];
          else next[k] = pctOf(Number(v));
        }
      if ('lane' in patch) next.lane = patch.lane === 'up' || patch.lane === 'down' ? patch.lane : '';
      if ((next.max ?? 100) >= 100) delete next.max;
      if (!next.min) {
        delete next.min;
        next.lane = '';
      }
      if ((next.brake ?? 100) >= 100) delete next.brake;
      if ((next.pit ?? 100) >= 100) delete next.pit;
      if (!next.lane) delete next.lane;
      if (Object.keys(next).length) car.ccManual = next;
      else delete car.ccManual;
    }
    return JSON.stringify(manualOf(car)) !== was;
  }
  const WORDS: Record<string, string> = {
    retired: 'retired',
    fuel: 'empty tank',
    damage: 'damage',
    failure: 'failure',
    bop: 'Balance of Power',
    weather: 'weather',
    tyres: 'tyres',
    headroom: 'field cap',
    rule: 'race rules',
    pithold: 'Service Stop',
    token: 'time is up',
    manual: 'set by the Race Director',
    driver: 'driver level',
    fuelweight: 'fuel weight',
    penalty: 'slow-down penalty',
    push: 'push-to-pass',
    rookie: 'rookie protection',
    class: 'class',
    engine: 'engine used up',
    power: 'track power'
  };
  /** for a person: "70 % (damage, failure)", or "" at full speed */
  const words = (l: { pct: number; why: Source[] }) =>
    l.pct >= 100 ? '' : `${l.pct} % (${[...new Set(l.why.filter(w => w.pct < 100).map(w => WORDS[w.src] || w.src))].join(', ')})`;
  const signed = (v: number) => (v < 0 ? '−' : '+') + Math.abs(Math.round(v)) + ' %';
  /** one source as a chip of the "why" view: "BoP −8 %", "Field 94 %", "Rookie 75 %", "Manual 80 %" */
  function chipText(w: Source) {
    const d = typeof w.delta === 'number' ? w.delta : null;
    switch (w.src) {
      case 'bop':
        return d !== null ? `BoP ${signed(d)}${d > 0 ? ' (helped)' : ''}` : `BoP ${w.pct} %`;
      case 'weather':
        return d !== null ? `Weather ${signed(d)}` : `Wet ${w.pct} %`;
      case 'tyres':
        return `Tyres ${d !== null ? signed(d) : w.pct + ' %'}`;
      case 'headroom':
        return `Field ${w.pct} %`;
      case 'driver':
        return `${w.name || 'Level'} ${w.pct} %`;
      case 'fuelweight':
        return `Fuel weight ${d !== null ? signed(d) : w.pct + ' %'}`;
      case 'manual':
        return `Manual ${w.pct} %`;
      case 'damage':
        return w.name ? `${String(w.name).replace(/ damage$/i, '')} damage ${w.pct} %` : `Damage ${w.pct} %`;
      case 'penalty':
        return `Slow-down ${w.pct} %`; // (O7, and the repeat offender DP7)
      case 'failure':
        return w.name === 'warning' ? `Sounds rough ${w.pct} %` : `Failure ${w.pct} %`;
      case 'fuel':
        return `Empty tank ${w.pct} %`;
      case 'rule':
        return `Race rules ${w.pct} %`;
      case 'rookie':
        return `${w.name || 'Rookie'} ${w.pct} % (earned)`;
      case 'class':
        return `${w.name || 'Class'} ${w.pct} %`;
      case 'engine':
        return `Engine used up ${w.pct} %`;
      case 'power':
        return `Track power ${w.pct} %`;
      case 'retired':
        return 'Retired';
      case 'pithold':
        return w.name ? `Held · ${w.name}` : 'Service Stop';
      case 'token':
        return 'Time is up';
      default:
        return `${w.src} ${w.pct} %`;
    }
  }
  const api = {
    DEFAULTS,
    FLOOR,
    ENGINE_WORN,
    LEVELS,
    levelTable,
    levelEntry,
    options,
    speedFx,
    manualOf,
    limitOf,
    limits,
    brakeOf,
    minOf,
    settingsOf,
    setManual,
    speedValue,
    minSpeedOf,
    words,
    chipText,
    WORDS
  };
  root.CarControl = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarControl: typeof CarControlLib;
