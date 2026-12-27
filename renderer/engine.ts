// The race rules, kept free of any screen code so they can be tested on their own. This file holds the race itself (createRace);
// the basics are in renderer/engine/basics.js and heat-based events in renderer/engine/heats.js. RaceEngine offers all of them.
// Times are in milliseconds; the caller passes the current time `t` into every call.
// (TypeScript, phase 2) the race, its cars, the setup and the systems are typed in a later step, when the files that use the engine are converted:
// until then they are untyped (the race object R is any)
const RaceEngineLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const B = typeof module !== 'undefined' ? require!('./bop.js') : root.Bop; // Balance of Power: percentages and the way they change the fuel rules of a car
  const W = typeof module !== 'undefined' ? require!('./weather.js') : root.Wx; // Weather: the states, the tyres and what wrong tyres cost
  const En = typeof module !== 'undefined' ? require!('./endurance.js') : root.Endurance; // Endurance Race: the swaps of drivers
  const Dm = typeof module !== 'undefined' ? require!('./damage.js') : root.Damage; // Damage System: the levels of damage and the repair
  const Fl = typeof module !== 'undefined' ? require!('./failures.js') : root.Failures; // Car Failures (1.43.0): the random failures of a Damage System
  const Sc = typeof module !== 'undefined' ? require!('./safetycar.js') : root.SafetyCar; // Safety Car (1.53.0): the lap target and the shorter pit work while the yellow flag is up
  const Ps = typeof module !== 'undefined' ? require!('./pushsave.js') : root.PushSave; // Push and Save (1.54.0): the wear of the tyres and the fuel follows how hard a driver drives
  const Tw = typeof module !== 'undefined' ? require!('./tyrewear.js') : root.TyreWear; // Tyre Wear (1.40.0): the life of the tyres, the grip curve and the rules at 0%
  const WeatherBase = W,
    TyreBase = Tw;
  const Dist = () => (typeof module !== 'undefined' ? require!('./distance.js') : root.Distance); // Distance Racing: the lap time to estimate with (looked up when it is needed: distance.js is loaded after this file in the page)
  const Ph = typeof module !== 'undefined' ? require!('./pithold.js') : root.PitHold;
  const Sys = typeof module !== 'undefined' ? require!('./racesystems.js') : root.RaceSystems;
  const Res = typeof module !== 'undefined' ? require!('./resources.js') : root.Resources;
  const MC = typeof module !== 'undefined' ? require!('./multiclass.js') : root.MultiClass;
  const Rival = typeof module !== 'undefined' ? require!('./virtualrival.js') : root.VirtualRival;
  const Rules = typeof module !== 'undefined' ? require!('./ruleplugin.js') : root.RulePlugin;
  const Basics = typeof module !== 'undefined' ? require!('./engine/basics.js') : root.RaceEngineBasics;
  const Heats = typeof module !== 'undefined' ? require!('./engine/heats.js') : root.RaceEngineHeats;
  // (race systems) the incident ledger of each car (incidentledger.ts): deslots, contacts, pit-lane passes and standstills, the trigger per lap
  const IL = (): typeof IncidentLedgerLib => (typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger);
  // (race systems, BC3) rookie protection: a Kid or Rookie earns speed with clean laps (rookie.ts; looked up when needed: loaded after this file)
  const Rk = (): typeof RookieLib | null => (typeof module !== 'undefined' ? require!('./rookie.js') : root.Rookie) || null;
  // (race systems DP3–DP11) the penalty rules that read the ledger and the device: the deslot limit, the repeat offender, the drive-through's
  // pass, the jump start, the yellow overtakes and the device's hold in the pit lane (penaltyrules.ts)
  // what the timing device of the race can do (devicefacts.ts)
  const DF = (): typeof DeviceFactsLib => (typeof module !== 'undefined' ? require!('./devicefacts.js') : root.DeviceFacts);
  const CO = (): typeof CrossOrderLib => (typeof module !== 'undefined' ? require!('./crossorder.js') : root.CrossOrder); // who crossed first
  const Pr = (): typeof PenaltyRulesLib | null =>
    (typeof module !== 'undefined' ? require!('./penaltyrules.js') : root.PenaltyRules) || null;
  // (race systems rework WT, FF) the weather as grip, tyres that wear from what the car did, fuel from the trigger, failures that act
  const WG = (): typeof WeatherGripLib => (typeof module !== 'undefined' ? require!('./weathergrip.js') : root.WeatherGrip);
  const TD = (): typeof TyreDriveLib => (typeof module !== 'undefined' ? require!('./tyredrive.js') : root.TyreDrive);
  const FD = (): typeof FuelDriveLib => (typeof module !== 'undefined' ? require!('./fueldrive.js') : root.FuelDrive);
  const FA = (): typeof FailureActsLib => (typeof module !== 'undefined' ? require!('./failureacts.js') : root.FailureActs);
  const {
    fmtTime,
    num,
    fuelConfig: _fuelConfig,
    yellowConfig: _yellowConfig,
    fuelUse,
    penaltyConfig: _penaltyConfig,
    penaltyEffects,
    penaltyMs,
    goodLaps,
    averageLaps: _averageLaps,
    stampOf: _stampOf,
    memoStep: _memoStep,
    MIN_LAP
  } = Basics;

  // the tyre state of a car, and penalty points
  function engineTyresAndPoints({
    P,
    R,
    SETS,
    TWC,
    TWH,
    Tw,
    W,
    checkEnd,
    heldPits,
    holdPenalty,
    log,
    penOf,
    serveCheck,
    systemOn,
    twAt,
    twNextOf,
    twPool,
    twWill
  }: any) {
    // any: createRace's state and closures, passed in by name (R.resources' accounts are not typed)
    R.twOf = (i: number, t: number) => {
      const c = R.cars[i];
      if (!TWC || !c) return null;
      const resourceSets = R.resources?.profile.tyresOn;
      const initial = resourceSets
        ? R.resources.accounts[Res.key(R.resources, c, R.resourceHeat)]?.initial || Res.limits(R.resources.profile)
        : null;
      const at = twAt(c),
        te = R.status === 'paused' ? R.pausedAt : R.status === 'finished' ? R.endAt : t,
        busy = at !== null && R.status !== 'finished';
      return {
        temperature: R.temperatureOf(i, t),
        tyre: c.tyre,
        life: c.twLife,
        level: Tw.levelOf(TWC, c.twLife),
        effect: TWH ? c.tw || 0 : null,
        left: Tw.left(TWC, c.tyre, systemOn('weather') ? R.wxState : 'dry', c.twLife, TWC.laneLen[c.lane] || 0),
        pace: c.twPaceNow ? { ...c.twPaceNow, samples: (c.twPace || []).length } : null,
        stops: c.twStops,
        brake: Number.isFinite(Number(c.twBrake)) ? Number(c.twBrake) : 100, // (race systems rework WT5)
        why: c.twWhy || null, // (WT4: where the wear of the last lap came from)
        ...(resourceSets
          ? {
              setsMode: R.resources.profile.owner,
              setsStart: Object.fromEntries(
                Object.entries(initial)
                  .filter(([k]) => k.startsWith('tyre:'))
                  .map(([k, n]) => [k.slice(5), n])
              )
            }
          : {}),
        fitting: busy ? twWill(c) : null,
        fitLeft: busy && Number.isFinite(te) ? Math.max(0, at - te) : null,
        own: W.cleanTyre(c.tyreOwn),
        next: twNextOf(c),
        queued: c.twNext || '',
        sets: SETS || R.resources?.profile.tyresOn ? { ...twPool(c) } : null
      };
    };
    // ---- penalty points ----
    R.penMs = penOf;
    R.penaltyEffects = (c: SF.Car) => penaltyEffects(P, c && c.points);
    // Adds (or with a negative n takes back) penalty points. Reaching the disqualify limit puts the car out of the race.
    // (no pit lane, cfg.devicePit 'none') what only a stop in the pits could have prevented costs no points: nobody can make one
    const PITLESS = ['tyres', 'damagelate', 'failurelate', 'mandatory', 'existing-penalty'];
    R.addPoints = (i: number, n: number, t: number, why?: string, quiet?: boolean) => {
      const c = R.cars[i];
      if (R.cfg?.devicePit === 'none' && n > 0 && why && PITLESS.includes(why)) return false;
      if (!P.on || (!systemOn('penalty') && why !== 'existing-penalty') || !c || R.status === 'ready' || !Number.isFinite(n) || n === 0)
        return false;
      const before = c.points;
      c.points = Math.max(0, c.points + n);
      if (c.points === before) return false;
      const effect = penaltyEffects(P, c.points),
        beforeEffect = penaltyEffects(P, before);
      log('penalty', i, t, {
        delta: c.points - before,
        points: c.points,
        ms: penaltyMs(P, c.points),
        laps: effect.laps,
        ...(why ? { why } : {}),
        ...(quiet ? { quiet } : {}) // (a correction in the review: not called)
      });
      // A ladder's pit row is mandatory once when its threshold is crossed. Higher rows
      // replace the former duration; they do not queue both durations.
      if (effect.pit > 0 && effect.from > beforeEffect.from && !(c.penaltyPitTiers || []).some((tier: number) => tier >= effect.from)) {
        if (R.status === 'running') serveCheck(i, t);
        const previousTier = (p: SF.PendingPenalty) =>
          p.ladderTier ||
          (p.mandatory &&
          /^Penalty points · (\d+) points$/.test(p.name) &&
          R.events.some((e: SF.RaceEvent) => e.type === 'assigned' && e.automatic && e.car === i && e.t === p.at && e.name === p.name)
            ? Number(/^Penalty points · (\d+) points$/.exec(p.name)![1])
            : 0);
        const replaceAt = c.pending.findIndex((p: SF.PendingPenalty) => previousTier(p) > 0 && previousTier(p) < effect.from);
        // (2.2.5: a higher tier takes the place of a lower one; it can be served from the moment the first of them was given, so it is only beyond reach when all of them came after the flag)
        const replaced = c.pending.filter((p: SF.PendingPenalty) => previousTier(p) > 0 && previousTier(p) < effect.from),
          since = Math.min(t, ...replaced.map((p: SF.PendingPenalty) => p.since ?? p.at));
        c.pending = c.pending.filter((p: SF.PendingPenalty) => !(previousTier(p) > 0 && previousTier(p) < effect.from));
        c.penaltyPitTiers = c.penaltyPitTiers || [];
        c.penaltyPitTiers.push(effect.from);
        c.pending.splice(replaceAt < 0 ? c.pending.length : replaceAt, 0, {
          name: `Penalty points · ${effect.from} points`,
          kind: 'stopgo',
          seconds: effect.pit,
          extra: 0,
          unserved: 0,
          mandatory: true,
          ladderTier: effect.from,
          at: t,
          ...(since < t ? { since } : {}),
          ...(c.done && replaced.every((p: SF.PendingPenalty) => p.afterFinish) ? { afterFinish: true } : {})
        }); // (afterFinish: given after the car took the flag, so it cannot be served; it does not disqualify, and the review still shows it)
        if (heldPits) holdPenalty(c);
        log('assigned', i, t, { name: `Penalty points · ${effect.from} points`, automatic: true });
      }
      // (points taken back never put a car out, nor does a correction in the review when the Race Director had reinstated the car above the limit)
      if (P.dq && c.points >= P.dq && !c.dq && n > 0 && (!quiet || before < P.dq)) {
        c.dq = true;
        c.dqPoints = true;
        c.dqWasDone = c.done;
        c.dqWasRetired = c.retired;
        c.done = true;
        c.retired = true;
        log('disqualified', i, t);
        checkEnd(t);
      } else if (c.dq && !c.msDq && !c.dmgOut && !c.failOut && (!P.dq || c.points < P.dq) && R.status !== 'finished') {
        // a mistaken point can still be taken back (not for a car that damage put out: that is for the damage points; nor for one the mandatory stops disqualified, c.msDq)
        c.dq = false;
        c.dqPoints = false;
        c.done = !!c.dqWasDone;
        c.retired = !!c.dqWasRetired;
        log('reinstated', i, t);
      }
      return true;
    };
    R.goodLaps = goodLaps;
  }

  function createRace(cfg: SF.Race['cfg']) {
    const rulePlugin = cfg.rulePlugin ? Rules.snapshot(cfg.rulePlugin) : null;
    if (rulePlugin) cfg = { ...cfg, rulePlugin };
    if (Rival && cfg.virtualRivals?.some((e: SF.RivalEntry) => e.grid)) cfg = { ...cfg, ...Rival.bindGrid(cfg.entries, cfg.virtualRivals) };
    const W = WeatherBase.withTyres(cfg.tyrewear?.tyres),
      Tw = TyreBase.withTyres(cfg.tyrewear?.tyres);
    let systemsOff = new Set<string>(Sys ? Sys.clean(cfg.systemsDisabled) : []);
    const systemOn = (key: string) => !systemsOff.has(key);
    const pitJob = (c: SF.Car, key: string) => (c.pit && c.pit.systemJobs ? !!c.pit.systemJobs[key] : systemOn(key));
    const PH = Ph && cfg.pitControl && Ph.clean(cfg.pitControl),
      heldPits = PH && PH.mode !== 'follow';
    const skipFirst = !!cfg.skipFirst,
      partialFirst = !skipFirst && !!cfg.firstLapPartial, // (race.ts: the cars start behind the line, so a first lap timed from the start is a part of a lap)
      type = cfg.type,
      minLap = cfg.minLap ?? MIN_LAP,
      maxLap = Number(cfg.maxLap) > 0 ? Number(cfg.maxLap) : 0;
    const P = {
      on: false,
      mode: 'every',
      every: 5,
      seconds: 5,
      steps: [],
      rules: null,
      dq: 0,
      dqUnserved: false,
      types: [],
      fuelPoints: 0,
      ...(cfg.penalty || {})
    };
    const penOf = (c: SF.Car) => (c.virtualRival ? 0 : penaltyMs(P, c.points) + (c.extraMs || 0)); // time penalty: from the points, plus any time the Race Director added
    // What the Race Director corrects in the review (R.adjust): race time (ms), laps and championship points, added to or taken off what the race gave. They are signed amounts, kept apart from the penalties.
    const addOf = (c: SF.Car) => penOf(c) + (c.adjMs || 0) + (rulePlugin ? Rules.timeOf(c) : 0); // Plugin adjustments never rewrite raw laps or director adjustments.
    // (2.4.0 review) the laps that count towards the finish: driven, plus a lap the Race Director gave or took (a missed or doubled crossing), less the
    // endurance loss; the laps a penalty deducts are not in it (the car still drives the distance)
    const finLaps = (c: SF.Car) => c.laps.length + (c.adjLaps || 0) - (c.swapLost || 0);
    const lapsOf = (c: SF.Car) =>
      c.virtualRival
        ? c.laps.length
        : Math.max(0, c.laps.length + (c.adjLaps || 0) - (c.swapLost || 0) - penaltyEffects(P, c.points).laps - (c.specialLaps || 0)); // scoring laps: driven, review adjustment, endurance loss and penalty deductions; never below zero
    // Sectors (1.66.0, cfg.sectors = { count, names }, from the track): in the review after a race or a heat a car that did not finish gets the sector of the track it was last seen in (car.sector, 1 = the sector that starts at the timing line).
    // Among cars that did not finish and have the same laps (the same distance in a race by distance) the later sector ranks higher; two cars in the same sector are put in order by the Race Director (car.secOrder, valid
    // while the laps and the sector are still the ones it was set for: car.secAt); a car without a sector ranks behind those with one, and with no sector at all the order is how it was: who crossed the line first. Only races (laps, distance, time).
    const SEC =
      (type === 'race' || type === 'timed') && cfg.sectors && Math.floor(Number(cfg.sectors.count)) >= 2
        ? {
            count: Math.min(12, Math.floor(Number(cfg.sectors.count))),
            names: (Array.isArray(cfg.sectors.names) ? cfg.sectors.names : []).map((x: string | number | null) =>
              String(x === null || x === undefined ? '' : x).trim()
            )
          }
        : null;
    const F = {
      on: false,
      tank: 0,
      perLap: 0,
      rate: 0,
      target: 0,
      extra: 0,
      saving: 0,
      empty: 'retire',
      pitHold: 2000,
      ...(cfg.fuel || {})
    };
    // Balance of Power (cfg.bop, see bop.js): only in a race or a timed race that has fuel, because it works through the fuel rules. Every car has its own percentage (car.bop: negative = hindered, positive = helped).
    // (SlotForge Grid, oXigen speed effects O1) cfg.speedFx: the race runs on oXigen with car control on: Balance of Power, the weather and the tyres
    // also act as a top-speed cap (carcontrol.ts), so their percentages exist without fuel too. BP.via 'speed' keeps BoP off the fuel rules.
    const SPD = !!cfg.speedFx;
    const BP = cfg.bop && (F.on || SPD) && (type === 'race' || type === 'timed') ? B.clean(cfg.bop) : null,
      ONE = { use: 1, rate: 1, tank: 1 };
    const bopLive = () => systemOn('bop') && (systemOn('fuel') || SPD); // (BoP works: through the fuel, or through the top speed)
    // Weather (cfg.weather, see weather.js): only in a race or a timed race. The tyres and the penalty points need no fuel; hurting a car on the wrong tyres (WXH) works through the fuel rules, like Balance of Power.
    const WXC = cfg.weather && (type === 'race' || type === 'timed') ? cfg.weather : null,
      WXH = WXC && (F.on || SPD) && WXC.hinder ? WXC : null;
    // (WT1) Hinder through: the speed (car control on oXigen), the fuel, or both; 'auto' (and an older config) is the speed where the cars are
    // controlled, else the fuel. The brake of the grip table acts with car control whatever this says
    const WXV = !WXC ? '' : ['speed', 'fuel', 'both'].includes(WXC.via) ? WXC.via : SPD ? 'speed' : 'fuel',
      wxFuel = WXV === 'fuel' || WXV === 'both',
      wxSpeed = SPD && (WXV === 'speed' || WXV === 'both');
    // (FF1, FF3) fuel from the trigger as the car drives, and the held refuelling (fueldrive.ts raceConfig: oXigen)
    const GR: { fuelDrive?: boolean; fuelLate?: boolean; refuelHold?: boolean } = cfg.grip || {};
    // (a new lap of the fuel from the trigger: a crossing the device reported late leaves what was burnt since it to the next lap)
    const fuelLap = (c: SF.Car, t: number) => {
      const next = GR.fuelLate ? FD().cut(c, t) : null;
      return () => (next ? (c.fd = next) : FD().reset(c, t));
    };
    // Tyre Wear (cfg.tyrewear, see tyrewear.js): a race or a timed race (heats are those too), and a practice or qualifying when the system says so. The 0% rule and the display need no fuel; the grip curve (TWH) works through the fuel rules, like Balance of Power and the weather.
    const TWC =
        cfg.tyrewear &&
        cfg.tyrewear.on &&
        (type === 'race' ||
          type === 'timed' ||
          (type === 'practice' && cfg.tyrewear.practice) ||
          (type === 'qualifying' && cfg.tyrewear.qualifying))
          ? cfg.tyrewear
          : null,
      TWH = TWC && (F.on || SPD) && TWC.effect ? TWC : null;
    const MAND = TWC && TWC.mand && (type === 'race' || type === 'timed') && cfg.devicePit !== 'none' ? TWC.mand : null; // Tyre Wear mandatory stops (1.52.0): null = no rule (also in practice and qualifying)
    const SETS = TWC && TWC.sets && (TWC.sets.mode === 'car' || TWC.sets.mode === 'team') && TWC.sets.n ? TWC.sets : null; // Tyre Wear sets (1.41.0): null = no limit, every stop gives a fresh set
    const hasFx = (c: SF.Car) =>
      systemOn('fuel') &&
      !!(
        (BP && BP.via !== 'speed' && systemOn('bop') && c.bop) ||
        (WXH && systemOn('weather') && c.wx) ||
        (TWH && systemOn('tyrewear') && c.tw)
      );
    // what the car gets of the fuel rules now: from Balance of Power (car.bop), from the weather (car.wx) and from its tyres (car.tw), all signed whole percentages (negative: hindered), added up lever by lever
    const fx = (c: SF.Car) => {
      const bp = systemOn('bop') && BP && BP.via !== 'speed' ? BP : null,
        wx = systemOn('weather') ? WXH : null,
        tw = systemOn('tyrewear') ? TWH : null;
      return !hasFx(c)
        ? ONE
        : (wx && c.wx) || (tw && c.tw)
          ? B.mix([
              [bp && c.bop ? c.bop : 0, bp],
              [wx && c.wx ? c.wx : 0, wx && wx.levers],
              [tw && c.tw ? c.tw : 0, tw && tw.levers]
            ])
          : B.factors(c.bop, bp);
    };
    const tankOf = (c: SF.Car) => (hasFx(c) ? Math.round(F.tank * fx(c).tank * 1e6) / 1e6 : F.tank); // (rounded: 100 x 1.1 is not 110.00000000000001 on a screen)
    // Safety Car (1.53.0, cfg.safetycar, see safetycar.js): the yellow flag is the Safety Car. A race with a system uses ITS lap target and points instead of the Yellow flag fields of the race setup, and its pit work is shorter (R.block fixes it for the stop).
    const SCC = Sc.fromConfig(cfg.safetycar);
    // Random flags (1.59.0, SCC.rnd, see safetycar.js): the plan (the places and lengths of the yellow flags) is drawn when the race starts (rnRoll) and kept in the snapshot; rnCheck puts the yellow flag up and
    // takes it down by the plan, and sets R.rndSoon for the warning. It does not look at the drivers at all. RN.up: the flag that is up now because of the plan (yEl: where the flag went up on the race clock, liftAt: when it comes
    // down on the race clock, or null when only the Race Director lifts it).
    const RNC = SCC && SCC.rnd ? SCC.rnd : null,
      rnRnd = cfg.rnd || Math.random;
    const RN: SF.RandomFlagState | null = RNC
      ? { plan: null, unit: 'ms', i: 0, up: null, lastEnd: -1e9, soon: false, warnedFor: -1 }
      : null;
    // Push and Save: new systems compare a lap with this driver's rolling median;
    // records without mode retain the former reference-lap behaviour.
    const PSC = Ps.fromConfig(cfg.pushsave);
    const tyreCombination = Ps.responsePolicy(TWC?.pace?.response || {}).combine;
    // (FS1) the Safety Car's target lap only where the device does not hold the pace (Carrera's PACE CAR key, or no device)
    const scTarget0 = SCC && Sc.targetApplies(SCC, cfg.device) ? SCC.target : 0,
      scTarget = () => scTarget0;
    const Y = SCC ? { target: scTarget(), points: SCC.points } : { target: 0, points: 0, ...(cfg.yellow || {}) }; // the yellow flag target lap time (ms; 0 = none) and the penalty points for a full lap under yellow that is faster
    // Endurance Race (cfg.endurance, see endurance.js): only in a race or a timed race. A car whose entry has a roster of two drivers or more swaps drivers; the state of its swaps is car.en.
    const EN =
        cfg.endurance && cfg.endurance.on && ['race', 'timed', 'practice', 'qualifying'].includes(type)
          ? { ...cfg.endurance, ...(cfg.devicePit === 'none' ? { confirm: 'button' } : {}) } // (no pit lane: the Race Director confirms a swap)
          : null,
      enRnd = cfg.rnd || Math.random;
    // Damage System (cfg.damage, see damage.js): only in a race or a timed race. A car collects damage points (a hit by the Race Director, a deslot); the level they reach says how long it must stand in the pits.
    const DM = cfg.damage && cfg.damage.on && (type === 'race' || type === 'timed') ? cfg.damage : null;
    // Car Failures (cfg.damage.failures, see failures.js): a part of the Damage System. Every car is rolled for them when the race starts; a failure starts at its moment and the stop in the pits clears it.
    const FL = DM && DM.failures && DM.failures.on && DM.failures.list.length ? DM.failures : null,
      flRnd = cfg.rnd || Math.random;
    // Distance Racing (cfg.distance, see distance.js): a race by laps whose lanes drive the laps that make up a distance, so a lane may have to drive more laps than another. Only in a race.
    // DS.lanes[lane] = { length (metres), laps }. The longest time the race may take (DS.max, minutes; 0 = no limit) ends it like the time of a timed race: every car finishes on its next crossing.
    const DS = cfg.distance && type === 'race' && Array.isArray(cfg.distance.lanes) && cfg.distance.lanes.length ? cfg.distance : null;
    // 1.64.0: a timed race (a race, a heat or an Endurance Race limited by a time) whose cars are compared by the distance they drove (cfg.compare = { by: 'distance', lanes: [{ lane, length }] }, see distance.js):
    // the laps times the length of the lane decide the order, and with the same distance the lowest time. It needs the length of every lane: without, the cars are compared by laps. The race itself ends as before (when the time is up).
    const TDS =
      type === 'timed' &&
      cfg.compare &&
      cfg.compare.by === 'distance' &&
      Array.isArray(cfg.compare.lanes) &&
      cfg.compare.lanes.length &&
      cfg.compare.lanes.every((l: { length?: unknown } | null) => Number(l && l.length) > 0)
        ? cfg.compare
        : null;
    const LS = DS || TDS; // the lanes with a length: a Distance Race, or a timed race compared by distance
    const dsLane = (c: SF.Car) => (LS ? LS.lanes[Math.max(0, Math.min(LS.lanes.length - 1, c.lane | 0))] : null);
    const lenOf = (c: SF.Car) => {
      const d = dsLane(c);
      return d ? Number(d.length) || 0 : 0;
    };
    // (SlotForge Grid) a car that joins the running race (R.join): what it is in the result. Practice: it always races with its laps
    const JOIN: 'races' | 'after' | 'timed' =
      type !== 'practice' && (cfg.joinPolicy === 'after' || cfg.joinPolicy === 'timed') ? cfg.joinPolicy : 'races';
    const joinedOut = (c: SF.Car) => JOIN !== 'races' && !!c.joined; // (behind the cars that started: it never leads, nor holds the finish)
    const lapLimit =
      type === 'race'
        ? DS
          ? Math.max(0, ...DS.lanes.map((l: { laps?: unknown }) => Number(l.laps) || 0)) || Number(cfg.laps) || 0
          : Number(cfg.laps) || 0
        : 0;
    const limitOf = (c: SF.Car) => {
      const d = dsLane(c);
      return d && Number(d.laps) > 0 ? Number(d.laps) : lapLimit;
    }; // the laps this car has to drive (0: no limit)
    const timeLimit =
      type === 'timed' || type === 'qualifying' || (type === 'practice' && cfg.practiceBy === 'time')
        ? (Number(cfg.duration) || 0) * 60000
        : DS && Number(DS.max) > 0
          ? Number(DS.max) * 60000
          : 0;
    const PRACTICE_LAST_MS = 60000;
    let startingRules = JSON.parse(
      JSON.stringify({ ...cfg, entries: undefined, rnd: undefined }, (_, v) => (typeof v === 'function' ? undefined : v))
    );
    // what a car holds at the start of a race (a new token stint starts from this too, see R.restartCar)
    const carState = (e: SF.RaceEntry) => ({
      laps: [],
      bad: [],
      points: 0,
      undoPoints: 0,
      dq: false,
      pending: [],
      served: [],
      extraMs: 0,
      specialLaps: 0,
      penaltyPitTiers: [],
      adjMs: 0,
      adjLaps: 0,
      adjPoints: 0,
      invalid: [],
      removed: [],
      yellowFast: [],
      ps: [],
      psNow: null,
      fuelSamples: [],
      pitLaps: [],
      servedNow: false,
      last: 0,
      total: 0,
      best: null,
      done: false,
      place: 0,
      retired: false,
      sector: null,
      secOrder: null,
      secAt: '',
      fuel: F.on ? F.tank : 0,
      outOfFuel: false,
      bop: 0,
      bopHold: false,
      bopTo: null,
      tyreOwn: W.cleanTyre(e.tyre),
      tyre: W.cleanTyre(e.tyre),
      wx: 0,
      wxDue: null,
      twLife: 100,
      tw: 0,
      twStops: 0,
      tyTicks: 0, // (the tyre changes the Race Director ticked, raceextras.ts)
      twDoneAt: null,
      twPace: [],
      twPaceNow: null,
      blockAt: null,
      pit: null,
      pits: [],
      lastPit: null,
      outlap: false,
      rndPitExit: false,
      started: !skipFirst,
      swapLost: 0,
      swapLaps: [],
      psPace: [],
      dmg: 0,
      dmgTotal: 0,
      dmgLvl: -1,
      dmgDue: null,
      dmgOut: '',
      repairs: [],
      repairMs: 0,
      repairedAt: null,
      ...(FL ? { fail: null, failN: 0, failures: [], failMs: 0, failOut: '', flPlan: null } : {}),
      en: EN && Array.isArray(e.roster) && e.roster.length >= 2 ? En.newCar(EN, e.roster, e.driverId) : null
    });
    const R = {
      // (the race: its state and its methods, added below; typed when the files that use it are)
      cfg,
      rulesSnapshot: () => ({ version: 1, config: JSON.parse(JSON.stringify(startingRules)) }),
      fuel: F,
      penalty: P,
      type,
      status: 'ready',
      t0: 0,
      pausedAt: 0,
      endAt: 0,
      timeUp: false,
      finished: 0,
      leadInMs: null, // (endRule 'lap') how long after the start the winner finished: from then on every car finishes at its next crossing
      endedBy: '',
      yellow: Y,
      yellowAt: null, // yellowAt: when the yellow flag that is up now went up (a lap that started before that is not a lap under yellow)
      cars: cfg.entries.map((e: SF.RaceEntry) => ({ ...e, ...carState(e) })),
      events: [], // what happened, in order: { type, car, t } (outoffuel, retired, pitstart, fuelfull, pitend, call, callend...)
      calls: [] // calls from a lane to the Race Director: { id, car, t, open, how }; how a call ended: 'penalty' or 'dismiss'
    } as Partial<SF.Race> as SF.Race; // (the race gets its methods below: the object is a whole Race once createRace returns it)
    R.twTeams = {}; // the sets that are left of a team that shares them (Tyre Wear): { teamId: { H: 2, M: 1, ... } }
    let callId = 0,
      callYellow = false; // (2.4.0: the yellow flag that is out was raised by a call)
    const log = (type: string, i: number, t: number, data?: Record<string, unknown> | null): SF.RaceEvent => {
      const event = {
        type,
        car: i,
        t,
        ...(type === 'swapdone' && cfg.paddockClock ? { paddockAt: cfg.paddockClock(t) } : {}),
        raceMs: Math.max(0, R.elapsed ? R.elapsed(t) : 0),
        lane: R.cars[i]?.lane ?? -1,
        driverName: R.cars[i]?.driverName || '',
        ...data
      };
      R.events.push(event);
      if (type === 'raceflag') R.flagSeen = t; // (race systems: a flag was up at this moment, for the clean laps of the ledger)
      return event;
    };
    R.logEvent = log; // Attached systems use the same frozen driver identity and race clock.
    // (race systems) the moments an attached system acts on (safetycar.ts, rookie.ts, pushsave.ts, resources.ts attach): 'lap' (i, t, { lapStart,
    // k, dt }) after a lap counted, 'deslot' (i, t, entry) a deslot in the incident ledger, 'tick' (t) while running, 'sc' (out, t) the Safety
    // Car went out or in, 'stop' (i, start) a stop started, 'close' (i, t) it ended
    const hooks: Record<string, ((...a: any[]) => void)[]> = {}; // any: each kind of moment passes its own values
    R.hook = (kind: string, fn: (...a: any[]) => void) => {
      // any: as above
      (hooks[kind] = hooks[kind] || []).push(fn);
    };
    const fire = (kind: string, ...a: unknown[]) => {
      for (const f of hooks[kind] || []) f(...a);
    };
    R.systemOn = systemOn; // (race systems: penaltyrules.ts reads which systems are on)
    // (crossorder.ts) how late a crossing can be reported and how close two can be told apart on this device; who judges a place gained at the line
    R.crossClock = CO().clockOf(cfg);
    R.placeJudge = {};
    const LATE = R.crossClock.close < R.crossClock.late ? R.crossClock.late : 0; // (a crossing stamped as it arrives is never earlier than the last)

    const end = (t: number, why: string) => {
      // (audit 2026-11) a race stopped after its time was up or after a car finished is judged as a finished one: the mandatory stops and the DQ for an
      // unserved penalty count (Stop is the way out when one car never crosses again); a race stopped before that is not judged
      const judged = why !== 'Stopped' || !!R.timeUp || R.finished > 0;
      R.cars.forEach((c: SF.Car) => tempUpdate(c, t));
      R.cars.forEach((c: SF.Car, i: number) => {
        if (c.blockAt !== null) {
          pitCheck(i, t);
          holdPenalty(c);
          const pitEnd =
            heldPits && c.pitHold && PH.mode === 'auto' && !(c.rndPitExit && randomPitExit())
              ? Math.min(t, R.t0 + Math.max(Ph.due(c.pitHold, PH), c.pitHold.releaseNotBefore || 0))
              : t;
          serveCheck(i, pitEnd, true);
          repairCheck(i, pitEnd);
          twCheck(i, pitEnd);
          closePit(i, pitEnd);
        }
        if (MAND && judged) msJudge(c, i, t);
      });
      R.cars.forEach((_: SF.Car, i: number) => noPits(i, t)); // (no pit lane: a penalty given on the last lap is its time too)
      if (P.dqUnserved && judged)
        R.cars.forEach((c: SF.Car, i: number) => {
          if (!c.dq && c.pending.some(p => p.mandatory && !p.afterFinish)) {
            c.dq = true;
            c.dqWasDone = c.done;
            c.dqWasRetired = c.retired;
            c.done = true;
            c.retired = true;
            log('disqualified', i, t, { why: 'unserved' });
          }
        });
      R.status = 'finished';
      R.endAt = t;
      R.endedBy = why;
      R.flag = '';
      R.yellowAt = null;
      if (scWas) scEdge(t);
      R.calls.forEach((c: SF.RaceCall) => {
        c.open = false;
      });
      enEnd(t, why);
    };
    // (crossorder.ts) the race is over at t, but a device that reports its crossings later may still bring one from before t: they count, and
    // another car may turn out to have finished first. The race's clock stands at t meanwhile; ended when every report has come
    const endSoon = (t: number, why: string, last: number) => {
      if (LATE <= 0 || R.cars.every((c: SF.Car) => c.done)) return end(t, why);
      R.endDue = { t: Math.min(R.endDue ? R.endDue.t : t, last), why };
    };
    const endNow = () => {
      const d = R.endDue;
      R.endDue = null;
      if (d) end(d.t, d.why);
    };
    const lapRule = type === 'race' && cfg.endRule === 'lap'; // (the winner ends the race, the others finish the lap they are on)
    const checkEnd = (t: number) => {
      if (R.status !== 'running') return;
      if (R.endDue && t - R.endDue.t >= LATE + CO().SLACK) return endNow();
      if (type === 'race' && (cfg.endRule === 'leader' || (lapRule && R.leadInMs === null)) && R.finished > 0) {
        const lead = R.standings()[0]?.car;
        // (audit 2.2.5: the car that leads on scoring laps; a car that took the flag first but lost laps to penalties is not it. 2.4.0 review: and only
        // when no car still racing could pass it with its next crossing, as a car level on scoring laps with a penalised leader could; a race by distance
        // ranks by who drove the distance first, so there it ends at once)
        if (
          lead &&
          lead.done &&
          !(
            !TDS &&
            !DS &&
            R.cars.some((c: SF.Car) => c !== lead && !c.done && !c.retired && !c.dq && !joinedOut(c) && lapsOf(c) >= lapsOf(lead))
          )
        ) {
          if (cfg.endRule === 'leader') return endSoon(t, 'The lead car finished', lead.last);
          showFlag(lead.last);
        }
        R.endDue = null; // (a crossing that came later put a car that still races in the lead)
      }
      // (a practice waits a minute for the last laps: a car that was put aside does not keep it open)
      if (type === 'practice' && R.timeUp && t - R.t0 >= timeLimit + PRACTICE_LAST_MS) return end(t, 'The time is up');
      const limited = lapLimit || timeLimit;
      if (limited && R.cars.every((c: SF.Car) => c.done || joinedOut(c)) && (type === 'race' || R.timeUp)) end(t, 'Every car finished');
    };

    R.elapsed = (t: number) =>
      R.status === 'running'
        ? (R.endDue ? Math.min(t, R.endDue.t) : t) - R.t0
        : R.status === 'paused'
          ? R.pausedAt - R.t0
          : R.status === 'finished'
            ? R.endAt - R.t0
            : 0;
    const systemAvailable = {
      penalty: P.on,
      damage: !!DM,
      fuel: F.on,
      bop: !!BP,
      weather: !!WXC,
      tyrewear: !!TWC,
      safetycar: !!SCC,
      pushsave: !!PSC
    };
    const jobFlags = () =>
      Object.fromEntries(Object.keys(systemAvailable).map(k => [k, !!(systemAvailable as Record<string, boolean>)[k] && systemOn(k)]));
    const systemMark = (t: number) => ({
      elapsed: R.elapsed(t),
      leader: leaderLaps(),
      random: RN && R.status !== 'ready' ? rnPos(t).pos : 0,
      laps: R.cars.map((c: SF.Car) => c.laps.length)
    });
    R.systemEnabled = (key: string) => !!(systemAvailable as Record<string, boolean>)[key] && systemOn(key);
    R.systemsOf = () =>
      Object.fromEntries(
        Object.entries(systemAvailable).map(([key, available]) => [
          key,
          {
            available: !!available,
            enabled: !!available && systemOn(key),
            effective: !!available && systemOn(key) && (key !== 'bop' || systemOn('fuel') || SPD)
          }
        ])
      );
    R.syncSystems = (state: SF.SystemState | null | undefined) => {
      if (state) R.systemState = state;
      systemsOff = new Set<string>(Sys ? Sys.clean(state ? state.disabled : cfg.systemsDisabled) : []);
      R.fuel = systemOn('fuel') ? F : { ...F, on: false };
      R.penalty = systemOn('penalty') ? P : { ...P, on: false };
      R.bop = bopLive() ? BP : null;
      R.weather = systemOn('weather') ? WXC : null;
      R.tyrewear = systemOn('tyrewear') ? TWC : null;
      R.damage = systemOn('damage') ? DM : null;
      R.failures = systemOn('damage') ? FL : null;
      R.safetyCar = systemOn('safetycar') ? SCC : null;
      R.randomFlags = systemOn('safetycar') ? RNC : null;
      R.pushSave = systemOn('pushsave') ? PSC : null;
      Object.assign(
        Y,
        systemOn('safetycar') && SCC ? { target: scTarget(), points: SCC.points } : { target: 0, points: 0, ...(cfg.yellow || {}) }
      );
      if (state && state.weatherPlan) R.wxPlan = state.weatherPlan;
    };
    R.setSystem = (key: string, enabled: string | boolean, t: number) => {
      if (
        !(systemAvailable as Record<string, boolean>)[key] ||
        typeof enabled !== 'boolean' ||
        systemOn(key) === enabled ||
        !['ready', 'running', 'paused'].includes(R.status) ||
        !Number.isFinite(t)
      )
        return false;
      if (R.status === 'running') R.tick(t);
      if (!['ready', 'running', 'paused'].includes(R.status)) return false;
      // Settle the old thermal state before changing its enabled/ambient policy.
      R.cars.forEach((c: SF.Car) => tempUpdate(c, t));
      R.cars.forEach((c: SF.Car) => {
        if (c.pit && !c.pit.systemJobs) c.pit.systemJobs = jobFlags();
      });
      const state = R.systemState || (R.systemState = { disabled: [], marks: {} });
      state.marks = state.marks || {};
      if (!enabled) {
        state.marks[key] = systemMark(t);
        systemsOff.add(key);
        if (key === 'safetycar') {
          R.rndSoon = false;
          if (RN) RN.soon = false;
          clearRandomPitExit(t);
        }
      } else {
        const m = state.marks[key] || { elapsed: 0, leader: 0, random: 0, laps: R.cars.map(() => 0) },
          elapsed = Math.max(0, R.elapsed(t) - m.elapsed),
          lead = Math.max(0, leaderLaps() - m.leader);
        if (key === 'weather' && R.wxPlan) {
          R.wxPlan.stages.slice(R.wxStage).forEach(s => {
            s.at += R.wxPlan!.unit === 'laps' ? lead : elapsed;
          });
          state.weatherPlan = R.wxPlan;
        }
        R.cars.forEach((c: SF.Car, i: number) => {
          const laps = Math.max(0, c.laps.length - ((m.laps || [])[i] || 0));
          if (key === 'weather' && c.wxDue) c.wxDue.lap += laps;
          if (key === 'damage') {
            if (c.dmgDue !== null) c.dmgDue += laps;
            if (c.fail && c.fail.due !== null) c.fail.due += laps;
            (c.flPlan || []).forEach(p => {
              p.at += limitOf(c) > 0 ? laps : elapsed;
            });
          }
        });
        if (key === 'safetycar' && RN && RN.plan) {
          const shift = RN.unit === 'laps' ? Math.max(0, rnPos(t).pos - m.random) : elapsed;
          RN.plan.slice(RN.i).forEach((p: { at: number; len: number }) => {
            p.at += shift;
          });
          if (RN.up && RN.up.liftAt !== null) RN.up.liftAt += elapsed;
          RN.lastEnd += elapsed;
        }
        systemsOff.delete(key);
        delete state.marks[key];
      }
      state.disabled = [...systemsOff];
      R.syncSystems(state);
      // (WT1, WT5) a system switched off no longer takes speed or brake from the cars
      if (!enabled && key === 'weather')
        R.cars.forEach((c: SF.Car) => {
          c.wxs = 0;
          delete c.wxBrake;
        });
      if (!enabled && key === 'tyrewear')
        R.cars.forEach((c: SF.Car) => {
          delete c.twBrake;
          delete c.twOut;
        });
      if (enabled && ['fuel', 'weather', 'tyrewear'].includes(key))
        R.cars.forEach((c: SF.Car) => {
          wxRefresh(c);
          twRefresh(c);
        });
      if (key === 'fuel')
        R.cars.forEach((c: SF.Car) => {
          c.fuelSamples = [];
        });
      if (key === 'safetycar') scEdge(t);
      log('systemtoggle', -1, t, { system: key, enabled, at: R.elapsed(t) });
      return true;
    };
    R.temperatureRecovered = false;
    const tempWeather = () => (systemOn('weather') ? R.wxState : 'dry');
    function thermalConfig() {
      const cfg = TWC?.temperature;
      if (!cfg || cfg.ambientSource === 'manual' || !WXC || !systemOn('weather')) return cfg;
      return {
        ...cfg,
        ambient: Object.fromEntries(Object.keys(cfg.ambient).map(k => [k, W.conditionsFor(WXC, k, null, 'metric')?.air ?? cfg.ambient[k]]))
      };
    }
    function tempValue(c: SF.Car, t: number) {
      if (!TWC?.temperature) return null;
      const TC = TWC.temperature,
        s = Tw.Temperature.settings(TC, c.tyre),
        value = Number.isFinite(c.twTemp) ? c.twTemp : s.start;
      const cooling = R.status === 'paused' || (R.status === 'running' && (c.blockAt !== null || R.flag === 'yellow'));
      // Timer release is recorded at its deadline even when an update arrives
      // late. Pit cooling must stop there too; yellow flags still cool on track.
      if (
        R.status === 'running' &&
        heldPits &&
        PH.mode === 'auto' &&
        c.blockAt !== null &&
        R.flag !== 'yellow' &&
        !(c.rndPitExit && (R.sharedPitExitHeld ?? randomPitExit()))
      ) {
        const start = c.pit?.start ?? c.blockAt + F.pitHold,
          penalties = (c.pit?.penaltyMs || 0) + c.pending.reduce((n: number, p) => n + (p.kind === 'stopgo' ? p.seconds * 1000 : 0), 0);
        t = Math.min(t, Math.max(start + PH.seconds * 1000 + penalties, R.t0 + (c.pitHold?.releaseNotBefore || 0)));
      }
      return cooling && systemOn('tyrewear') && !c.done && !c.retired && !R.temperatureRecovered
        ? Tw.Temperature.cool(thermalConfig(), c.tyre, value, Math.max(0, t - (c.twTempAt ?? t)) / 1000, tempWeather())
        : value;
    }
    function tempUpdate(c: SF.Car, t: number) {
      if (!TWC?.temperature) return;
      t = Math.max(t, c.twTempAt ?? t);
      c.twTemp = tempValue(c, t);
      c.twTempAt = t;
    }
    function tempReset(c: SF.Car, t: number) {
      if (!TWC?.temperature) return;
      c.twTemp = Tw.Temperature.settings(TWC.temperature, c.tyre).start;
      c.twTempAt = t;
      c.twTempWear = 1;
    }
    R.start = (t: number): false | void => {
      if (R.resourceStart && !R.resourceStart()) return false;
      R.status = 'running';
      R.t0 = t;
      R.starts = (R.starts || 0) + 1; // (2.4.0 review: how often this race was started; a resume moves t0 but is not a start)
      R.cars.forEach((c: SF.Car) => {
        c.last = t;
        tempReset(c, t);
        twRefresh(c);
        if (F.on && hasFx(c)) c.fuel = tankOf(c);
        if (GR.fuelDrive) FD().reset(c, t); // (review WT1: the trigger is added up from the start)
      });
      wxEval(t);
      flRoll();
      rnRoll();
      Pr()?.start(R, t); // (race systems DP10: a jump start seen during the lights gets its rule)
    }; // (a car that has Balance of Power, or tyres that help or hinder it, before the start begins with a full tank of its own size)
    const redInterrupt = (t: number) =>
      R.cars.forEach((c: SF.Car, i: number) => {
        if (!c.done && c.started) {
          c.redInterrupted = true;
          c.resumed = true;
          const ms = Math.min(3600, num(cfg.redFlagSeconds, 0)) * 1000;
          if (ms) c.extraMs += ms;
          log('redlap', i, t, { lap: c.laps.length + 1, ms });
        }
      });
    R.pause = (t: number) => {
      if (R.status === 'running' && R.endDue) return endNow();
      if (R.status === 'running') {
        if (heldPits) R.tick(t);
        if (R.status !== 'running') return;
        if (R.flag === 'red') redInterrupt(t);
        R.cars.forEach((c: SF.Car) => tempUpdate(c, t));
        R.status = 'paused';
        R.pausedAt = t;
      }
    };
    R.resume = (t: number) => {
      if (R.status !== 'paused') return;
      if (R.temperatureRecovered)
        R.cars.forEach((c: SF.Car) => {
          if (c.twTempAt !== undefined && c.twTempAt !== null) c.twTempAt = t;
        }); // (audit 2.2.5: after a restore the clock of this app session starts again near zero; the saved temperature carries on from now, as the restore promises)
      R.cars.forEach((c: SF.Car) => tempUpdate(c, t));
      R.temperatureRecovered = false;
      const d = t - R.pausedAt; // the paused time does not count
      R.t0 += d;
      if (R.endDue) R.endDue.t += d; // (a race brought back while its last crossings were awaited)
      if (R.yellowAt !== null) R.yellowAt += d;
      if (R.flagSeen !== undefined && Number.isFinite(R.flagSeen)) R.flagSeen += d;
      if (typeof R.scAt === 'number' && Number.isFinite(R.scAt)) R.scAt += d; // (review FS4: when the Safety Car came out, on the race's clock)
      R.cars.forEach((c: any) => {
        // any: a running car whose optional fields (resourceBlocks ...) are read as set
        // (what is tied to the moment the car stopped moves with it: the swap and the repair of this stop)
        const rep = c.blockAt !== null && c.repairedAt === c.blockAt,
          sw = c.blockAt !== null && c.enSwapAt === c.blockAt,
          tyd = c.blockAt !== null && c.twDoneAt === c.blockAt;
        for (const job of Object.keys(c.resourceBlocks || {})) if (c.resourceBlocks[job] === c.blockAt) c.resourceBlocks[job] += d;
        if (c.started && !c.done) c.pausedLap = true; // (the lap in progress spans this pause: the lap list says so; its time leaves the pause out)
        c.last += d;
        CO().shift(c, d);
        IL().shift(c, d); // (race systems: a deslot, a pit-lane pass or a standstill that is still open: the pause is not part of it)
        const dh = c.blockAt !== null && !!c.dpen && c.dpen.held === c.blockAt; // (review DP7: the stop whose work is held moves with it)
        if (c.blockAt !== null) c.blockAt += d;
        if (dh) c.dpen.held = c.blockAt;
        if (rep) c.repairedAt = c.blockAt;
        if (tyd) c.twDoneAt = c.blockAt;
        if (sw) {
          c.enSwapAt = c.blockAt;
          if (c.enSwapDoneAt !== undefined) c.enSwapDoneAt += d;
        }
        if (c.pit) c.pit.start += d;
        if (c.pit && typeof c.pit.fuelEnd === 'number') c.pit.fuelEnd += d; // (FF3: a refuelling ended by the round button)
        // (Service Stop, race systems) the holds of the pit work are on the race's clock: the pause is not part of them
        if (c.holds)
          for (const h of Object.values(c.holds) as SF.CarHold[]) {
            h.at += d;
            if (Number.isFinite(h.until)) h.until = (h.until as number) + d;
          }
        // (2.4.0) a penalty waiting now was given before this crossing can come: after a restore its time is on the clock of the old app session
        (c.pending || []).forEach((p: SF.PendingPenalty) => {
          if (p) p.beforeResume = true;
        });
      });
      R.status = 'running';
      if (R.flag === 'red') {
        R.flag = '';
        log('raceflag', -1, t, { flag: '', by: 'resume' });
      } // resuming also clears a red flag
    };
    // Yellow: only a caution, timing carries on. Red: pauses the race until it is cleared or the race is resumed.
    // Pressing the same flag again clears it.
    R.flag = '';
    // The Safety Car is out while the yellow flag is up (only in a race that has a Safety Car system). Every time that changes it is logged (event 'safetycar': out, and the laps the leader had driven).
    R.safetyCar = SCC; // the settings (or null: this race has no Safety Car system)
    R.pushSave = PSC; // the Push and Save settings (or null: this race has none)
    R.psRef = (c: SF.Car) => (PSC && c ? psRef(c) : { ms: 0, src: '' }); // the pace benchmark of a car now
    // what the screens show of the pace of car c: the last lap's pace, what the tyres and the fuel are used up by now (a lap), what is usual, and how many laps they last at this pace; null without a system
    R.psInfo = (c: SF.Car) => {
      if (!PSC || !c) return null;
      const now = c.psNow || { p: null, k: 'normal', t: 1, f: 1, w: 'early' },
        ref = psRef(c);
      const tUsual =
          TWC && c.twLife > 0 ? Tw.wearPerLap(TWC, c.tyre, systemOn('weather') ? R.wxState : 'dry', TWC.laneLen[c.lane] || 0) : 0,
        fUsual = F.on ? F.perLap * fx(c).use : 0;
      const tNow = tUsual * now.t * (TWC?.temperature ? c.twTempWear || 1 : 1),
        fNow = fUsual * now.f;
      return {
        kind: now.k,
        p: now.p,
        why: now.w,
        tyres: now.t,
        fuel: now.f,
        ref: ref.ms,
        src: ref.src,
        tyreUsual: tUsual,
        tyreNow: tNow,
        fuelUsual: fUsual,
        fuelNow: fNow,
        tyreLaps: tNow > 0 ? c.twLife / tNow : null,
        fuelLaps: fNow > 0 ? c.fuel / fNow : null
      };
    };
    R.scOut = () => !!SCC && systemOn('safetycar') && R.flag === 'yellow' && !R.scPlain; // (FS3: a plain yellow is no Safety Car)
    let scWas = false;
    const scEdge = (t: number) => {
      const now = R.scOut();
      if (now === scWas) return;
      scWas = now;
      log('safetycar', -1, t, { out: now, laps: R.cars.reduce((m: number, c: SF.Car) => Math.max(m, c.laps.length), 0) });
      fire('sc', now, t);
    };
    R.scEdgeNow = (t: number) => scEdge(t);
    // (review FS6) a new flag: what Race Control chose for the last one ("Only a yellow", "in this lap") and why it came are done with
    const scReset = () => {
      R.scPlain = false;
      R.scEnding = false;
      R.scWhy = null;
    };
    // (FS3, FS4) the Safety Car system raises or lifts the yellow itself: by 'auto-sc' (cars off), 'sc-restart' (the leader crossed after
    // "in this lap") or 'director' (Race Control's Safety Car button on a suggestion)
    R.scFlag = (up: boolean, t: number, by: string) => {
      if (!['running', 'paused'].includes(R.status) || R.flag === 'red' || up === (R.flag === 'yellow')) return false;
      R.cars.forEach((c: SF.Car) => tempUpdate(c, t));
      R.flag = up ? 'yellow' : '';
      R.yellowAt = up ? (R.status === 'paused' ? R.pausedAt : t) : null;
      callYellow = false;
      R.scPlain = false;
      R.scEnding = false;
      log('raceflag', -1, t, { flag: R.flag, by });
      scEdge(t);
      return true;
    };
    // A Random Flag can keep a Service Stop open at the pit exit. It deliberately has no effect without the Service Stop system: a timing interface can observe a sensor, but cannot safely hold a real car on its own.
    const randomPitExit = () => !!(RN && RN.up && RNC && RNC.pitExit && heldPits && systemOn('safetycar'));
    const clearRandomPitExit = (t: number) =>
      R.cars.forEach((c: SF.Car, i: number) => {
        if (c.rndPitExit) {
          c.rndPitExit = false;
          if (c.pitHold && R.status === 'running') {
            c.pitHold.releaseNotBefore = R.elapsed(t);
            holdCheck(i, t);
          }
        }
      });
    const scFactor = () => (R.scOut() ? Sc.factor(SCC) : 1); // how long the work of a stop that begins now takes, as a part of the usual time
    R.setFlag = (kind: string, t: number) => {
      if (['running', 'paused'].includes(R.status)) R.cars.forEach((c: SF.Car) => tempUpdate(c, t));
      if (R.status === 'finished' || R.status === 'ready') return;
      const was = R.flag;
      if (kind === 'red') {
        if (R.flag === 'red') {
          R.flag = '';
          R.resume(t);
        } else {
          R.flag = 'red';
          R.yellowAt = null;
          if (R.status === 'paused') redInterrupt(t);
          else R.pause(t);
        } // (audit 2.2.5: a red flag over a pause still makes the interrupted laps invalid and adds its result time)
      } else if (kind === 'yellow' && R.flag !== 'red') {
        if (R.flag === 'yellow') {
          R.flag = '';
          R.yellowAt = null;
        } else {
          R.flag = 'yellow';
          R.yellowAt = R.status === 'paused' ? R.pausedAt : t; // (2.4.0: raised in a pause it starts when the race does; the resume moves it with the clock)
        }
      }
      if (R.flag !== was) callYellow = false; // (the Race Director set the flag himself: a call no longer takes it in)
      if (R.flag !== was) {
        R.scPlain = false; // (FS3, FS4: the Race Director's own flag is the Safety Car, and ends an "in this lap")
        R.scEnding = false;
        R.scWhy = null;
      }
      if (R.flag !== was) log('raceflag', -1, t, { flag: R.flag, by: 'director' });
      scEdge(t);
    };
    // A call from the lane of car i (a marshal call button): the yellow flag goes up, unless a flag is already up (a yellow is never switched off by a call), and the call waits for the
    // Race Director. A lane that calls again while its call is still waiting does not make a second call. Returns the call, or null when the race is not running.
    // by (SlotForge Grid): who made the call: a controller's own call button (oXigen, the controller's ID in the call), or the Race Director
    R.call = (i, t, by?: SF.RaceCallBy) => {
      if (!R.cars[i] || !['running', 'paused'].includes(R.status)) return null;
      if (R.flag === '') {
        R.cars.forEach((c: SF.Car) => tempUpdate(c, t));
        R.flag = 'yellow';
        R.yellowAt = R.status === 'paused' ? R.pausedAt : t;
        callYellow = true; // (the yellow of a call: settling the last call can take it in again, see resolveCall)
        R.scPlain = !!(by && by.kind === 'auto' && cfg.scAuto); // (FS3: one car off is a yellow; the Safety Car comes for a bigger incident)
        log('raceflag', -1, t, { flag: 'yellow', by: 'call' });
        scEdge(t);
      }
      let c = R.calls.find(x => x.open && x.car === i && !x.contact);
      if (!c) {
        c = { id: ++callId, car: i, t, open: true, how: '', lap: lapsOf(R.cars[i]) + 1, ...(by ? { by } : {}) }; // (review QA4: the lap it came on)
        R.calls.push(c);
        log('call', i, t, { id: c.id, ...(by ? { by: by.kind, ...(by.controller ? { controller: by.controller } : {}) } : {}) });
      }
      return c;
    };
    // The Race Director decides: how = 'penalty' (one penalty point for that car; only with a penalty system) or 'dismiss'. A call that cannot be settled stays waiting.
    // (2.4.0, Race Control) more decisions: 'lapplus' / 'lapminus' (a lap given or taken, as the Laps pad does), 'red' (the red flag goes out), 'resume'
    // (nothing else); o.note: what happened, in words (kept with the call and in the log); o.resume: when no other call waits and the yellow came from
    // a call, the yellow goes in again (racing resumes). Without o.resume a decision leaves the flag as it is (the Race Director page, as before).
    R.resolveCall = (id, how, t, o: SF.ResolveCallOptions = {}) => {
      const c = R.calls.find(x => x.id === id && x.open);
      if (!c) return false;
      if (c.contact) return contactResolve(c, how, t, o);
      if (!['penalty', 'dismiss', 'resume', 'lapplus', 'lapminus', 'red'].includes(how)) return false;
      if (how === 'penalty' && !R.addPoints(c.car, 1, t)) return false;
      if ((how === 'lapplus' || how === 'lapminus') && !R.adjust(c.car, { laps: how === 'lapplus' ? 1 : -1 }, t)) return false;
      c.open = false;
      c.how = how;
      const note = typeof o.note === 'string' ? o.note.trim().slice(0, 120) : '';
      if (note) c.note = note;
      log('callend', c.car, t, { id, how, ...(note ? { note } : {}) });
      if (how === 'red') {
        if (R.flag !== 'red') R.setFlag('red', t);
      } else if (
        // (Scalextric Pro) a real pace car leads: resuming takes it in at the line first, then comes the green
        o.resume &&
        R.flag === 'yellow' &&
        callYellow &&
        R.scPaceLeads &&
        !R.calls.some(x => x.open && !x.contact) &&
        R.scInThisLap?.(t)
      )
        callYellow = false;
      else if (o.resume && R.flag === 'yellow' && callYellow && !R.calls.some(x => x.open && !x.contact)) {
        R.cars.forEach((x: SF.Car) => tempUpdate(x, t));
        R.flag = '';
        R.yellowAt = null;
        callYellow = false;
        R.scPlain = false;
        R.scEnding = false;
        log('raceflag', -1, t, { flag: '', by: 'call' });
        scEdge(t);
      }
      return true;
    };
    // (race systems DP3) two cars off the slot within 0.6 s: a contact card in the call list (it raises no flag). The Race Director picks who
    // caused it: that car gets the Damage System's contact points; a racing incident gives nothing more (each keeps its own deslot points)
    R.contactCall = (i: number, j: number, t: number) => {
      if (!R.cars[i] || !R.cars[j] || i === j || !['running', 'paused'].includes(R.status)) return null;
      if (R.calls.some(x => x.open && x.contact && ((x.car === i && x.contact.with === j) || (x.car === j && x.contact.with === i))))
        return null;
      const jAt = IL().offSince(R.cars[j]) ?? t;
      const c: SF.RaceCall = {
        id: ++callId,
        car: j,
        t: jAt,
        open: true,
        how: '',
        contact: { with: i, lap: R.cars[j].laps.length + 1, apart: Math.round(Math.abs(t - jAt)) }
      };
      R.calls.push(c);
      log('contactcard', j, t, { id: c.id, with: i });
      return c;
    };
    function contactResolve(c: SF.RaceCall, how: string, t: number, o: SF.ResolveCallOptions) {
      if (!['contact-a', 'contact-b', 'incident', 'dismiss'].includes(how)) return false;
      const who = how === 'contact-a' ? c.car : how === 'contact-b' ? c.contact!.with : -1;
      let points = 0;
      if (who >= 0) {
        const n = DM ? DM.contactPoints : 0;
        if (n > 0 && R.addDamage(who, n, t, 'contact')) points = n;
      }
      c.open = false;
      c.how = how;
      const note = typeof o.note === 'string' ? o.note.trim().slice(0, 120) : '';
      if (note) c.note = note;
      log('callend', c.car, t, { id: c.id, how, contact: true, ...(who >= 0 ? { caused: who, points } : {}), ...(note ? { note } : {}) });
      return true;
    }
    // (race systems DP10) the device saw car i move before green: the race setup's jump-start rule, applied when the race starts
    R.jumpStart = (i: number, t: number) => !!Pr()?.jump(R, i, t);
    // running time of the current lap for car i
    R.lapElapsed = (i: number, t: number) =>
      R.status === 'running' ? t - R.cars[i].last : R.status === 'paused' ? R.pausedAt - R.cars[i].last : 0;
    R.stop = (t: number) => {
      if (R.status === 'running' && R.endDue) return endNow();
      if (R.status === 'running' || R.status === 'paused') {
        R.cars.forEach((c: SF.Car) => tempUpdate(c, t));
        end(R.status === 'paused' ? R.pausedAt : t, 'Stopped');
      }
    }; // (a race stopped while it is paused ends where its clock stands: the pause is not racing time)
    // (2.7.1) Finish practice: a free practice ends as finished, not stopped; as Stop, a pause is not practice time
    R.finish = (t: number) => {
      if (R.status === 'running' || R.status === 'paused') {
        R.cars.forEach((c: SF.Car) => tempUpdate(c, t));
        end(R.status === 'paused' ? R.pausedAt : t, 'Practice finished');
      }
    };
    R.tick = (t: number) => {
      if (R.status === 'running') R.cars.forEach((c: SF.Car) => tempUpdate(c, t));
      if (R.status === 'running')
        R.cars.forEach((_: SF.Car, i: number) => {
          noPits(i, t);
          pitCheck(i, t);
          if (heldPits) holdCheck(i, t);
          serveCheck(i, t);
          enEval(i, t);
          flCheck(R.cars[i], i, t);
          repairCheck(i, t);
          twCheck(i, t);
          refuelCheck(i, t);
          if (Ph) {
            // (Service Stop: a hold whose time is up; the work of the stop is done when the last one ends)
            const had = Ph.heldBy(R.cars[i]).length;
            Ph.expire(R.cars[i], t);
            if (had && !Ph.heldBy(R.cars[i]).length && R.cars[i].blockAt !== null) log('workheld', i, t, { why: 'done' });
          }
          if (GR.fuelDrive && F.on) FD().step(R.cars[i], t, IL().offSince(R.cars[i]) !== null, !!GR.fuelLate); // (FF1: the trigger, added up as the car drives)
        });
      if (R.status === 'running') fire('tick', t);
      if (R.status === 'running') CO().due(R, t); // (a place gained at the line, once no earlier crossing can come any more)
      Pr()?.tick(R, t); // (race systems DP4, DP5, DP9: the damage cap, the device's hold in the pit lane)
      rnCheck(t);
      if (R.status === 'running' && timeLimit && !R.timeUp && t - R.t0 >= timeLimit) R.timeUp = true;
      wxEval(t);
      if (R.status === 'running') R.cars.forEach((_: SF.Car, i: number) => fuelNotice(i, t));
      checkEnd(t);
    };
    // (O10) the fuel factor of a lap from its mean trigger t (0–1): 40 % at idle, 100 % at 75 %, 120 % at full trigger
    const throttleFactor = (t: number) => Math.round(Math.max(0.4, Math.min(1.2, 0.4 + 0.8 * t)) * 1000) / 1000;
    /** the neighbours in the result of a race whose last crossings are closer together than the device can tell apart: { a, b, ms }, a ahead of b */
    R.closeFinish = () => {
      if (type !== 'race' && type !== 'timed') return [];
      const rows = R.standings().map((s: { index: number }) => s.index);
      return rows.slice(1).flatMap((b: number, k: number) => {
        const x = R.cars[rows[k]],
          y = R.cars[b],
          ms = Math.abs(y.last - x.last);
        return !x.done || !y.done || x.retired || y.retired || lapsOf(x) !== lapsOf(y) || !(ms < R.crossClock.close)
          ? []
          : [{ a: rows[k], b, ms: Math.round(ms) }];
      });
    };
    // the cars that finished, in the order they crossed (not the order their crossings were reported in)
    const placeByTime = () =>
      R.cars
        .filter((c: SF.Car) => c.place > 0 && c.done)
        .sort((a: SF.Car, b: SF.Car) => a.last - b.last || a.place - b.place)
        .forEach((c: SF.Car, k: number) => (c.place = k + 1));
    /** car c has taken the flag at t: it is done, and the penalties given from then on come after its finish */
    const flagged = (c: SF.Car, t: number) => {
      c.done = true;
      /* (audit 2.2.5: the time of the crossing decides, not whether the timer has already noticed time-up) */ c.place = ++R.finished;
      placeByTime();
      c.pending.forEach((p: SF.PendingPenalty) => {
        if (!p.beforeResume && (p.since ?? p.at) >= t) p.afterFinish = true; // (one that was there before a resume was given before this crossing, whatever clock it was timed on)
      });
    };
    /** (endRule 'lap') the winner has finished at `at`: from then on every other car finishes at its next crossing. A car that crossed after the
     * winner but was reported before it has taken the flag there already */
    const showFlag = (at: number) => {
      if (R.leadInMs !== null) return;
      R.leadInMs = at - R.t0;
      log('chequered', -1, at);
      R.cars.forEach((c: SF.Car, i: number) => {
        if (c.done || c.dq || !c.laps.length || !(c.last >= at)) return;
        flagged(c, c.last);
        if (MAND) msJudge(c, i, c.last);
      });
    };
    R.flagByRival = (t: number) => showFlag(t);
    // After the time is up, each car finishes on its next crossing, and that lap still counts.
    R.cross = (i: number, t: number, o?: SF.CrossOptions) => {
      if (R.status !== 'running') return false;
      const c = R.cars[i];
      if (!c || c.done) return false;
      if (R.endDue && t > R.endDue.t) return false; // (the race was over when it crossed)
      if (heldPits && (c.pitHold || c.pitRearm)) return false;
      const fuelOn = F.on && systemOn('fuel');
      if (!c.started || (o && o.startOnly === true)) {
        c.started = true;
        c.last = t;
        CO().note(c, 0, t);
        if (GR.fuelDrive) fuelLap(c, t)(); // (review WT1: the trigger of the first lap is added up from its start)
        return false;
      } // the car starts just behind the line: its first crossing only starts the timing
      // The device supplies a measured lap time only for consecutive, uninterrupted crossings.
      // Keep crossing timestamps on Timing's clock for flags, deadlines and pit services.
      const measured = o && o.measuredMs;
      // (review) after a dropped crossing the device's next lap starts at that crossing: the dropped part (c.dropMs) is added to it
      // (performance review) a lap of the host clock is rounded to the microsecond: no float noise (1785.4000000059605) in the lap, the best lap
      // and the library, and the saved rows (lapRowMs) are the same numbers as the race's
      const dt = Number.isFinite(measured) && measured! > 0 ? measured! + (c.dropMs || 0) : Math.round((t - c.last) * 1000) / 1000,
        lapStart = c.last;
      if (dt < minLap) {
        if (cfg.deviceLaps) log('lap-dropped', i, t, { ms: Math.round(dt), min: Math.round(minLap) }); // (a device counted it: a double count or a glitch, kept in the race log)
        c.dropMs = dt; // (the time since the last lap that counted; the race clock's t - c.last spans it by itself)
        return false;
      }
      c.dropMs = 0;
      const ruleInput = rulePlugin
        ? Rules.context(c, dt, {
            lap: c.laps.length + 1,
            totalMs: t - R.t0,
            wet: +(R.wxState === 'wet'),
            yellow: +(R.flag === 'yellow'),
            pit: +!!c.outlap,
            valid: +(!c.outlap && !c.resumed && !c.redInterrupted && !(maxLap > 0 && dt > maxLap)),
            ...Rules.device(rulePlugin, c, R.events, i, cfg.carControl) // (SlotForge Grid: the device's incident counts and car control's limit)
          })
        : null;
      const ruleFuel = rulePlugin ? Rules.multiplier(rulePlugin, 'fuelMultiplier', ruleInput) : 1,
        ruleTyres = rulePlugin ? Rules.multiplier(rulePlugin, 'tyreMultiplier', ruleInput) : 1;
      R.tick(t);
      // (BC8) the lap's mean trigger (oXigen, 0-100 %): Push & Save reads the effort from it against the driver's own median
      const trigPct = o && Number.isFinite(o.throttle) ? Math.round((o.throttle as number) * 1000) / 10 : null;
      const pse = PSC && systemOn('pushsave') ? psLap(c, dt, lapStart, trigPct) : null; // (what the pace of this lap does to the wear)
      const use = fx(c).use,
        baseNeed = !fuelOn
          ? 0
          : PSC
            ? Math.round(F.perLap * (pse ? pse.fuel : 1) * use * 1e6) / 1e6
            : use === 1
              ? fuelUse(F, dt)
              : Math.round(fuelUse(F, dt) * use * 1e6) / 1e6;
      // (SlotForge Grid, O10) the fuel of a lap follows its mean trigger on oXigen (cfg.fuelThrottle; o.throttle 0–1 from the dongle): a lap at 75 %
      // trigger uses the fuel per lap, full trigger 120 %, a lap at idle 40 % (carcontrol.ts throttleFactor)
      // (race systems rework FF1) on oXigen the fuel of the lap is the trigger as the car drove it (the samples added up: fueldrive.ts); where
      // they do not cover the lap, its mean trigger (O10)
      if (GR.fuelDrive && fuelOn) FD().step(c, t, IL().offSince(c) !== null, !!GR.fuelLate);
      const nextFuel = GR.fuelDrive ? fuelLap(c, t) : null;
      const driven = GR.fuelDrive && fuelOn ? FD().lapRate(c.fd, dt, fuelRef(c, dt)) : null; // (review WT1: against the car's usual lap)
      if (nextFuel) nextFuel();
      const thrOn = driven !== null || !!(fuelOn && cfg.fuelThrottle && o && Number.isFinite(o.throttle)),
        thr = driven !== null ? driven : thrOn ? throttleFactor(o!.throttle as number) : 1;
      if (thr !== 1 && o && Number.isFinite(o.throttle)) c.lastThrottle = Math.round((o.throttle as number) * 100);
      if (thrOn) {
        // (O10, devicestats.ts) the factors the trigger gave the laps, for "how the trigger drove the fuel" in the results
        const f = (c.thrFuel = c.thrFuel || { sum: 0, n: 0 });
        f.sum += thr;
        f.n++;
      }
      const need0 = rulePlugin ? Math.round(baseNeed * ruleFuel * 1e6) / 1e6 : baseNeed,
        need = thr === 1 ? need0 : Math.round(need0 * thr * 1e6) / 1e6;
      const fuelShort = fuelOn && c.fuel < need - 1e-9; // the tank did not hold enough for this lap
      if (fuelShort) {
        // not enough fuel to have driven this lap
        if (!c.outOfFuel) {
          c.outOfFuel = true;
          log('outoffuel', R.cars.indexOf(c), t);
        }
        if (F.empty === 'retire') {
          c.done = true;
          c.retired = true;
          log('retired', R.cars.indexOf(c), t);
          checkEnd(t);
          return false;
        }
        if (F.empty === 'stop') log('lapvoid', i, t, { why: 'fuel' });
        if (F.empty === 'stop') return false; // the lap does not count until the car has refuelled
      }
      const twGone = !!TWC && systemOn('tyrewear') && c.twLife <= 0; // the tyres were worn out when this lap began
      if (twGone && TWC.zero === 'lap') return false; // the lap does not count until the car has pitted and has new tyres
      if (twGone && TWC.zero === 'retire') {
        c.done = true;
        c.retired = true;
        log('retired', i, t, { why: 'tyres' });
        checkEnd(t);
        return false;
      }
      if (fuelOn) c.fuel = Math.max(0, Math.round((c.fuel - need) * 1e6) / 1e6);
      fuelNotice(i, t);
      const pitLap = c.outlap;
      c.outlap = false; // (the lap in which the car stood in the pits)
      // (performance review) "the first crossing counts as a lap": the first lap is timed from the start, a part of a lap from a standing start.
      // It counts as a lap, but is left out of best laps and records as a slow lap is
      const fromStart = partialFirst && c.laps.length === 0 && lapStart === R.t0 && !Number.isFinite(measured);
      const wasResumed = !!c.resumed,
        slow = (maxLap > 0 && dt > maxLap) || wasResumed || fromStart;
      c.resumed = false; // too slow to be a real lap time: it counts as a lap, but is left out of best laps and averages
      if (fuelShort && F.empty === 'warn' && P.fuelPoints > 0 && cfg.devicePit !== 'none') R.addPoints(R.cars.indexOf(c), P.fuelPoints, t); // a car that carries on with an empty tank gets the points of the penalty system for every such lap
      if (pitLap) c.pitLaps.push(c.laps.length);
      // (race systems) the incident ledger (incidentledger.ts). Without a device that says when a car leaves the slot (R.deslot), a lap slower
      // than the track's deslot time is an estimated deslot, unless the car has Check Lanes: then a slow sector says it (R.ledgerSector). A lap
      // with a stop in the pits, or the first lap after a resume, is slow for other reasons. The lap closes in the ledger: a deslot, a contact,
      // a pit-lane pass or a flag make it not clean, where the device or the Check Lanes judge it (DP1)
      const k = c.laps.length,
        slowLapMs = Number.isFinite(cfg.deslotMs) ? Math.max(0, cfg.deslotMs) : DM ? DM.deslotMs : 0,
        slowOne = !cfg.deviceDeslots && slowLapMs > 0 && dt > slowLapMs && !pitLap && !wasResumed && !(c.splits && c.splits.n > 0),
        over = c.best !== null ? dt - c.best : null,
        // (a lap that may hold a missed crossing is two laps long, not a deslot: the Race Director says what it was, R.slowLap)
        doubt = !!(o && o.doubt),
        guessed = slowOne && !doubt ? IL().estimate(c, t, { how: 'lap', lap: k, ms: over }) : null;
      if (slowOne && doubt) (c.doubtLaps = c.doubtLaps || {})[k] = over;
      if (cfg.deviceDeslots) IL().ensure(c, 'device'); // (the device judges every lap of every car, also of one that never left the slot)
      if (o && Array.isArray(o.powers)) IL().trigger(c, k, o.powers);
      IL().lapClosed(c, k, { flag: R.flag !== '' || (R.flagSeen !== undefined && R.flagSeen > lapStart), from: lapStart });
      const devClean = !IL().notClean(c, k),
        deslot = guessed && DM && !c.dmgOut ? guessed : null; // (the Damage System's points for it: damageLap)
      if (guessed) Pr()?.deslot(R, i, t); // (race systems DP6, DP7: the deslot limit and the repeat offender)
      const wasRedInterrupted = !!c.redInterrupted;
      if (c.redInterrupted) {
        c.invalid.push(c.laps.length);
        (c.redLaps || (c.redLaps = [])).push(c.laps.length);
        c.redInterrupted = false;
      } else if (wasResumed || c.pausedLap) (c.resumedLaps || (c.resumedLaps = [])).push(c.laps.length); // (the first lap after a pause: the lap list says so)
      c.pausedLap = false;
      // Keep bounded, actual consumption samples for the range display. Never reconstruct
      // historical use from today's fuel/weather/pace settings.
      if (fuelOn && !fuelShort && !pitLap && !slow && !wasRedInterrupted && need > 0) {
        c.fuelSamples = (c.fuelSamples || []).concat({ lap: c.laps.length, used: need }).slice(-20);
      }
      ensurePaceEligibility(c);
      const paceClean =
        devClean && !pitLap && !slow && !wasRedInterrupted && !(R.flag === 'yellow' && R.yellowAt !== null && lapStart >= R.yellowAt);
      c.paceEligibility!.push({ ps: !!PSC && PSC.mode === 'median' && paceClean, tw: !!TWC && systemOn('tyrewear') && paceClean });
      c.laps.push(dt);
      c.bad.push(slow);
      c.last = t;
      c.total = t - R.t0;
      CO().note(c, c.laps.length, t);
      CO().crossed(R, i); // (the places other cars may have gained on this one)
      Pr()?.lap(R, i, t, lapStart); // (race systems DP8, DP11: a drive-through's last lap, a place gained under yellow)
      if (rulePlugin) {
        const timeMs = ruleInput.valid
          ? Math.round(Math.max(0, Math.min(3600000, Rules.evaluate(rulePlugin.plan.lapTimeMs, ruleInput))))
          : 0;
        const speedCap = Rules.speedCap(rulePlugin, ruleInput); // (SlotForge Grid: the top speed the rule asks for; car control applies it, carcontrol.ts 'rule')
        (c.pluginLaps || (c.pluginLaps = [])).push({
          timeMs,
          fuelMultiplier: ruleFuel,
          tyreMultiplier: ruleTyres,
          ...(speedCap === null ? {} : { speedCap })
        });
        if (timeMs) log('pluginrule', i, t, { plugin: rulePlugin.id, lap: c.laps.length, timeMs });
      }
      if (pse) {
        c.psNow = { p: pse.p, k: pse.kind, t: pse.tyres, f: pse.fuel, w: pse.why };
        (c.ps || (c.ps = [])).push(c.psNow);
      } // (kept for every lap: the lap review and the folder)
      if (PSC && !pse) {
        c.psNow = null;
        c.ps.push(null);
      }
      // The current lap never moves its own pace benchmark. Only clean green laps are kept.
      if (PSC && PSC.mode === 'median' && paceClean) (c.psPace || (c.psPace = [])).push(dt);
      if (PSC && trigPct !== null && paceClean) c.psTrig = (c.psTrig || []).concat(trigPct).slice(-20); // (BC8: the driver's own trigger median)
      if (c.en && c.en.lost) {
        c.swapLost++;
        c.swapLaps.push(c.laps.length - 1);
      } // a swap that was refused: this lap is driven, but it does not count
      if (!slow && !wasRedInterrupted && devClean && (c.best === null || dt < c.best)) c.best = dt; // (race systems: not a lap the ledger judges not clean)
      // the yellow flag target: a lap that began after the yellow flag went up, and ended with it still up, must not be faster than the target (a lap that was part green does not count)
      // (FS1, DP11) under the Safety Car its own package decides (the target only where the device does not hold the pace: scTarget); a
      // plain yellow's target (cfg.yellow, no Safety Car system) gives way to the yellow overtakes judged at the line (penaltyrules.ts)
      if (
        Y.target > 0 &&
        R.flag === 'yellow' &&
        (SCC ? R.scOut() : !Pr()?.yellowByPlaces(R)) &&
        R.yellowAt !== null &&
        lapStart >= R.yellowAt &&
        dt < Y.target
      ) {
        const i = R.cars.indexOf(c),
          e = log('yellowfast', i, t, { lap: c.laps.length, ms: dt, target: Y.target, points: 0 }); // (logged before the penalty, so it is called out first)
        c.yellowFast.push(c.laps.length - 1);
        if (Y.points > 0 && R.addPoints(i, Y.points, t)) e.points = Y.points;
      }
      if (
        !c.dq &&
        ((limitOf(c) && finLaps(c) >= limitOf(c)) ||
          (timeLimit && t - R.t0 >= timeLimit) ||
          (R.leadInMs !== null && t - R.t0 >= R.leadInMs))
      )
        flagged(c, t); // (a penalty stop given on the finishing lap can no longer be served) // a car disqualified on this lap (fuel points) has not finished
      if (DM) {
        damageLap(c, R.cars.indexOf(c), t, deslot);
        flCheck(c, i, t);
        flLap(c, i, t, dt);
      }
      if (TWC && systemOn('tyrewear')) twLap(c, i, t, twGone, dt, paceClean);
      if (TWC && !systemOn('tyrewear')) {
        const st = twStint(c);
        st.laps++;
        st.m += TWC.laneLen[c.lane] || 0;
        st.life = c.twLife;
      }
      if (MAND && c.done) msJudge(c, i, t); // (a car that has finished is judged for the mandatory stops, after its last lap was counted; the end of the race is checked at the end of this crossing)
      wxEval(t);
      if (!wxEntering) wxDueCheck(c, i, t); // (a car that comes into the pits on this crossing is judged by its stop, or by its next crossing)
      enEval(R.cars.indexOf(c), t); // (the laps of a stint are counted: a swap that is due by laps, or a swap by the sensor, may come with this crossing)
      bopEval(t);
      if (guessed) fire('deslot', i, t, guessed);
      fire('lap', i, t, { lapStart, k, dt });
      checkEnd(t);
      return true;
    };

    // A new stint on a lane (time tokens): the car of this lane starts again with nothing driven (and, when given, for another driver). Its first crossing only starts the timing.
    // The car object stays the same one, so everything that points to it keeps working.
    R.restartCar = (i: number, t: number, who?: Partial<SF.RaceEntry>) => {
      const c = R.cars[i];
      if (!c) return false;
      if (c.redInterrupted !== undefined) c.redInterrupted = false;
      if (c.redLaps) c.redLaps = [];
      if (c.resumedLaps) c.resumedLaps = [];
      c.pausedLap = false;
      if (c.resumed !== undefined) c.resumed = false;
      // (a new stint is a fresh car, as at the start of a race: tyre wear and temperature, the mandatory stops, swaps, damage and failures start again too. What belongs to the track or the lane stays: the Balance of Power, the weather, the sector and the count of tyre sets)
      [
        'msDone',
        'msDq',
        'msUsed',
        'twTemp',
        'twTempAt',
        'twTempWear',
        'twNext',
        'twCalled',
        'twS',
        'twMs',
        'dqWasDone',
        'dqWasRetired',
        'dmgWas',
        'failWas',
        'enSwapAt',
        'enSwapDoneAt',
        'pitHold',
        'pitSensor',
        'pitSensorAt',
        'pitRearm',
        'dropMs',
        'scf',
        'ledger',
        'holds',
        'rook',
        'xt',
        'xw',
        'scOwe',
        'scBy',
        'scAutoAt',
        'engMs',
        'engWorn',
        'psTrig',
        // (review WT7) the warning of a failure, the failures had, the brake of a worn or cold set, the trigger added up, the share of a point
        'failWarn',
        'flHad',
        'twBrake',
        'twOut',
        'fd',
        'wxRest'
      ].forEach(k => {
        delete c[k];
      });
      const keep = {
        bop: c.bop,
        bopHold: c.bopHold,
        bopTo: c.bopTo,
        wx: c.wx,
        wxDue: c.wxDue,
        sector: c.sector,
        secOrder: c.secOrder,
        secAt: c.secAt
      };
      Object.assign(c, who || {});
      Object.assign(c, carState({ ...c, tyre: who && 'tyre' in who ? who.tyre : c.tyreOwn }), keep, {
        ...(rulePlugin ? { pluginLaps: [] } : {}),
        last: t,
        pitFuelLevel: 0,
        paceEligibility: [],
        started: false
      });
      return true;
    };
    // (SlotForge Grid, docs/previews/carrera-connect-and-join.html 3A) a car that hops in: the timing device saw a car that is not in the race
    // cross the line. It is added at once (R.cars grows by one; nothing else moves) and its timing starts at that crossing, so its first lap is
    // the next one. Before the start it is simply one more car of the grid; once the race runs it keeps the lap it joined on (car.joined.lap:
    // the lap the leader was on). cfg.joinPolicy, what such a car is in the result: 'races' (it races with its laps; practice always),
    // 'after' (classified behind the cars that started), 'timed' (timed, not classified). A car added here is marked added, so a recovery
    // checkpoint brings it back (R.restore)
    R.join = (e: Partial<SF.RaceEntry>, t: number) => {
      if (!['ready', 'running', 'paused'].includes(R.status) || !e) return -1;
      const ready = R.status === 'ready',
        lap = ready ? 0 : Math.max(0, ...R.cars.map((x: SF.Car) => (x.virtualRival ? 0 : x.laps.length))) + 1;
      const c = { ...e, ...carState(e as SF.RaceEntry), added: true, ...(ready ? {} : { joined: { lap, at: t } }) } as SF.Car;
      if (!ready) {
        c.started = false; // (its first crossing starts the timing)
        c.last = t;
        tempReset(c, t);
        twRefresh(c);
        if (F.on && hasFx(c)) c.fuel = tankOf(c);
        if (GR.fuelDrive) FD().reset(c, t);
      }
      R.cars.push(c);
      const i = R.cars.length - 1;
      log('joined', i, t, { lap, ready, ...(Number.isInteger(e.address) ? { address: e.address } : {}) });
      return i;
    };
    R.joinPolicy = JOIN;

    // ---- pit stops ----
    // A car stopping on the sensor breaks the beam: that counts as a normal crossing. Once the sensor has been
    // blocked for pitHold, the pit stop starts (refuelling begins). The stop lasts until the car leaves.
    // (race systems rework FF3) a held refuelling: on oXigen (fueldrive.ts raceConfig) without a Service Stop, while the fuel system is on
    const refuelHeld = () => !!GR.refuelHold && !heldPits && F.on && systemOn('fuel');
    R.refuelHeld = refuelHeld; // (penaltyrules.ts: the device then holds the rest of the pit work too)
    function pitCheck(i: number, t: number) {
      const c = R.cars[i];
      if (c.blockAt === null || c.pit) return;
      // (Service Stop, race systems; FF3 the held refuelling) with a device that reports a standstill in the pit lane the held stop starts
      // there (PitHold.stopStart); else after the pit hold time on the sensor, as before
      const stood = IL().standingSince(c);
      const startAt = Ph
        ? Ph.stopStart({
            blockAt: c.blockAt,
            standing: stood === null ? null : Math.max(c.blockAt, stood),
            device: !!((heldPits && cfg.deviceStand) || refuelHeld()),
            block: F.pitHold,
            t
          })
        : t - c.blockAt >= F.pitHold
          ? c.blockAt + F.pitHold
          : null;
      if (startAt === null || startAt > t) return;
      c.resourceBlocks = {};
      c.resourceBlocked = ''; // Blocked work belongs to this stop, not a previous visit.
      const quick = !!TWC && systemOn('tyrewear') && TWC.changeMs <= 0; // Tyre Wear without a time to change tyres: the fresh set is on from the start of the stop
      const tyres = TWC && systemOn('tyrewear') ? null : wxTyres(c, startAt); // (the tyres are changed when the stop starts; with Tyre Wear: at once when it takes no time, else when the time is up: twCheck)
      const fit = quick ? twFit(c, startAt) : null;
      if (quick) tempUpdate(c, t); // (the new set is on before the stop works out the refuelling speed and the tank)
      c.pit = {
        start: startAt,
        fuel0: c.fuel,
        full: false,
        ...(hasFx(c) ? { rate: F.rate * fx(c).rate, tank: tankOf(c) } : {})
      }; // (the refuelling speed and the tank of a car with Balance of Power are fixed for the whole stop)
      if (R.systemState) c.pit.systemJobs = jobFlags();
      if ((c.scf || 1) !== 1) c.pit.rate = (c.pit.rate ?? F.rate) / c.scf!; // (under the Safety Car the tank fills faster: the work takes less time)
      if (heldPits) {
        c.pitHold = Ph.begin(c.pit.start - R.t0, c.pitSensor);
        const rate = c.pit.rate ?? F.rate,
          need = Math.max(0, (c.pit.tank ?? F.tank) - c.fuel),
          lv = dmgLevel(c),
          fj = flJob(c);
        c.pit.work = Ph.servicePlan({
          fuel: F.on && pitJob(c, 'fuel') && need > 0 ? (rate > 0 ? (need / rate) * 1000 : Infinity) : 0,
          repair: pitJob(c, 'damage') ? Math.max(lv ? lv.ms : 0, fj ? fj.ms : 0) * (c.scf || 1) : 0,
          repairAdd: PH.work === 'add' || (PH.work === 'systems' && !!DM && DM.stop === 'add'),
          tyres: TWC && pitJob(c, 'tyrewear') ? TWC.changeMs * (c.scf || 1) : 0,
          tyreAdd: PH.work === 'add' || (PH.work === 'systems' && !!TWC && TWC.stop === 'add')
        });
        holdPenalty(c);
      }
      log('pitstart', i, c.pit.start);
      if (tyres) log('tyres', i, c.pit.start, tyres);
      if (fit) twFitLog(i, c.pit.start, 0, fit);
      if (refuelHeld() && Ph) {
        // (FF3) held at 0 % until the tank is full, or the round button ends the refuelling: the shared hold 'refuel' (pithold.ts); the other work
        // of the stop (a repair, the tyres, a swap, a stop-go) holds the car under its own key, and the car moves when the last one is freed
        Ph.hold(c, 'refuel', c.pit.start, { why: 'refuelling' });
        log('refuelhold', i, c.pit.start, { fuel: Math.round(c.fuel * 10) / 10, tank: c.pit.tank ?? F.tank });
        refuelCheck(i, t);
      }
      fire('stop', i, c.pit.start);
    }
    // (review WT1) the lap a car's burn of the trigger is counted against, at the line and on the gauge alike: the median of its clean laps
    const fuelRef = (c: SF.Car, fallback = 0) => FD().refLap(c, (k: number) => !IL().notClean(c, k), fallback);
    function fuelAt(i: number, t: number) {
      const c = R.cars[i];
      if (!F.on || (!systemOn('fuel') && !(c.pit && pitJob(c, 'fuel')))) return null;
      // (FF1) out of the pits the tank falls while the car drives: what this lap has burnt so far comes off
      if (!c.pit || !pitJob(c, 'fuel'))
        return GR.fuelDrive && systemOn('fuel') && !c.done ? Math.max(0, c.fuel - FD().burnt(c, F.perLap * fx(c).use, fuelRef(c))) : c.fuel;
      const te = Math.min(R.status === 'paused' ? R.pausedAt : R.status === 'finished' ? R.endAt : t, c.pit.fuelEnd ?? Infinity); // (FF3: the round button ended it)
      return Math.min(c.pit.tank ?? F.tank, c.pit.fuel0 + ((c.pit.rate ?? F.rate) * Math.max(0, te - c.pit.start)) / 1000);
    }
    // (FF3) a held refuelling: the car is released when the tank is full (or the refuelling was ended), the repair is done and the tyres are on
    function refuelCheck(i: number, t: number) {
      const c = R.cars[i];
      if (!Ph || !c.holds || !c.holds.refuel) return;
      if (!c.pit || c.blockAt === null || c.done || !refuelHeld()) {
        Ph.free(c, 'refuel');
        return;
      }
      const tank = c.pit.tank ?? F.tank,
        fuelDone = !pitJob(c, 'fuel') || c.pit.fuelEnd !== undefined || (fuelAt(i, t) ?? tank) >= tank - 1e-9;
      if (!fuelDone) return;
      Ph.free(c, 'refuel');
      log('refuelfull', i, t, { fuel: Math.round((fuelAt(i, t) ?? c.fuel) * 10) / 10, tank, ended: c.pit.fuelEnd !== undefined });
    }
    // (FF3) the refuelling of car i ends now (the round button of its controller, or the Race Director): it leaves with what is in
    R.refuelEnd = (i: number, t: number, by = 'button') => {
      const c = R.cars[i];
      if (!c || !c.holds || !c.holds.refuel || !c.pit || R.status !== 'running' || c.pit.fuelEnd !== undefined) return false;
      c.pit.fuelEnd = Math.max(c.pit.start, t);
      log('refuelend', i, t, { by, fuel: Math.round((fuelAt(i, t) ?? c.fuel) * 10) / 10 });
      refuelCheck(i, t);
      return true;
    };
    function fuelNotice(i: number, t: number) {
      const c = R.cars[i];
      if (!systemOn('fuel') || !F.on || c.virtualRival || c.virtual) return;
      const fuel = fuelAt(i, t),
        tank = tankOf(c),
        percent = tank > 0 && fuel !== null ? (fuel / tank) * 100 : NaN;
      if (!Number.isFinite(percent)) return;
      const level = percent <= 10 ? 2 : percent <= 25 ? 1 : 0,
        before = c.pitFuelLevel || 0;
      if (level === before) return;
      c.pitFuelLevel = level;
      log(level > before ? 'fuelwarning' : 'fuelrecovered', i, t, { level, percent });
    }
    function closePit(i: number, t: number) {
      const c = R.cars[i];
      if (c.blockAt === null) return;
      const wasHeld = heldPits && !!c.pitHold;
      if (c.pit) {
        const fuelWork = F.on && pitJob(c, 'fuel'),
          fuel = fuelWork ? fuelAt(i, t)! : c.fuel,
          got = fuelWork ? fuel - c.pit.fuel0 : 0;
        if (fuelWork) {
          c.fuel = fuel;
          if (c.fuel >= F.perLap * (1 - (F.saving || 0)) * fx(c).use - 1e-9) c.outOfFuel = false;
        }
        if (fuelWork) fuelNotice(i, t); // A sensor exit can refill between two timer ticks.
        // (2.4.0) a car lifted off the sensor during a pause: its stop ended when the race stopped, the pause is not pit time
        const end = R.status === 'paused' && Number.isFinite(R.pausedAt) ? Math.max(c.blockAt, Math.min(t, R.pausedAt)) : t;
        c.lastPit = { at: c.blockAt, duration: end - c.blockAt, refuelled: Math.round(got * 1000) / 1000 };
        c.pits.push(c.lastPit);
        c.outlap = true;
        log('pitend', i, t, { duration: c.lastPit.duration, refuelled: c.lastPit.refuelled });
      }
      c.blockAt = null;
      c.pit = null;
      if (Ph) Ph.freeAll(c); // (Service Stop: every hold ends with the stop)
      fire('close', i, t);
      if (wasHeld) {
        c.pitHold = null;
        // (review) a device counts the laps itself, and its line can be in the pit lane: a car released there is not rearmed, or its next lap is lost
        c.pitRearm = !cfg.deviceLaps && c.pitSensor !== false;
      }
    }
    R.fuelOf = fuelAt;
    R.factorsOf = (i: number) => (R.cars[i] ? fx(R.cars[i]) : ONE); // how much more or less fuel car i uses, how much slower or faster it refuels, and how big its tank is (Balance of Power and the weather together)
    R.tankOf = (i: number) => (R.cars[i] ? tankOf(R.cars[i]) : F.tank); // the size of the tank of car i (smaller or bigger with Balance of Power)

    // ---- Balance of Power ----
    R.bop = BP; // the settings (or null: this race has no Balance of Power)
    R.bopActive = false;
    R.bopSpread = 0; // at the last look: was the difference between the fastest and slowest car big enough, and how big (seconds)
    // Give car i a percentage (negative: hindered, positive: helped, 0: none). It counts from the next lap and the next pit stop. Every change is in the race log.
    R.bopSet = (i: number, pct: string | number | undefined, t: number, by?: string) => {
      const c = R.cars[i];
      if (!BP || !c || !bopLive() || R.status === 'finished') return false;
      const n = Math.round(Math.max(-B.MAXP, Math.min(B.MAXP, Number(pct) || 0))),
        was = c.bop || 0;
      if (n === was) return false;
      c.bop = n === 0 ? 0 : n;
      if (F.on && !c.pit) c.fuel = Math.min(c.fuel, tankOf(c)); // a tank that gets smaller keeps only what fits
      log(!was ? 'bopon' : !n ? 'bopoff' : 'bopchange', i, t || 0, {
        pct: c.bop,
        lap: c.laps.length,
        by: by || 'director',
        ...(was && n ? { was } : {})
      });
      return true;
    };
    // What the Race Director presses for a lane: hinder, help, off (these stay until he says auto), auto (the system decides again), accept (take over the suggestion)
    R.bopPress = (i: number, how: string | undefined, t: number) => {
      const c = R.cars[i];
      if (!BP || !c || !bopLive()) return false;
      if (how === 'hinder' || how === 'help' || how === 'off') {
        c.bopHold = true;
        return R.bopSet(i, how === 'off' ? 0 : how === 'hinder' ? -BP.percent : BP.percent, t, 'director');
      }
      if (how === 'auto') {
        c.bopHold = false;
        return BP.mode === 'auto' && typeof c.bopTo === 'number' ? R.bopSet(i, c.bopTo, t, 'auto') : false;
      }
      if (how === 'accept') return typeof c.bopTo === 'number' && R.bopSet(i, c.bopTo, t, 'accepted');
      return false;
    };
    // After every lap: the pace of every car still racing, who should get how much (suggested, or applied in automatic mode). Not under a flag, and not before two cars have enough laps.
    function bopEval(t: number) {
      if (!systemOn('bop')) return;
      if (!BP || !bopLive() || BP.mode === 'manual' || R.status !== 'running' || R.flag) return;
      const paces = R.cars.map((c: SF.Car) => (c.done || c.retired || c.dq ? null : B.paceOf(c, BP))),
        p = B.plan(paces, BP, R.bopActive);
      R.bopActive = p.active;
      R.bopSpread = p.spread;
      R.cars.forEach((c: SF.Car, i: number) => {
        if (paces[i] === null) {
          c.bopTo = null;
          return;
        } // (a car that has no pace yet, or has finished, gets no suggestion)
        c.bopTo = p.pct[i];
        if (BP.mode === 'auto' && !c.bopHold) R.bopSet(i, p.pct[i], t, 'auto');
      });
    }
    R.bopNoteOf = (i: number) => B.noteOf(B.periodsOf(R.events, i)); // what BoP did to car i in this race, in words (empty when nothing)
    // ---- Weather ----
    R.weather = WXC; // the settings (or null: this race has no weather)
    let wxEntering = false; // true while a car that stopped on the sensor is counted as having crossed
    R.wxState = 'dry';
    R.wxStage = 0; // the weather now, and how many of the states of the forecast have begun
    R.wxPlan = WXC ? W.plan(WXC, WXC.seed) : null; // the forecast: { unit, director, stages: [{ state, at }] }
    const leaderLaps = () => R.cars.reduce((m: number, c: SF.Car) => Math.max(m, c.laps.length), 0);
    // The forecast: a state begins when the leader has completed its laps, or when its time has gone (when the Race Director decides, nothing happens by itself)
    function wxEval(t: number) {
      if (!systemOn('weather')) return;
      if (!WXC || R.status !== 'running') return;
      if (R.wxPlan && !R.wxPlan.director) {
        const x = R.wxPlan.unit === 'laps' ? leaderLaps() : t - R.t0,
          st = R.wxPlan.stages;
        while (R.wxStage < st.length && x >= st[R.wxStage].at) R.wxSet(st[R.wxStage++].state, t, 'forecast');
      }
      wxDrying(t);
    }
    // (race systems rework WT3) during Clearing the track dries in equal steps: the grip moves from the wet row to the dry row (weather.ts
    // dryFrac); where Clearing began comes from the race log (also after a restore)
    let wxFrom: { lap: number; at: number } | null = null;
    function wxDrying(t: number) {
      if (R.wxState !== 'clearing') {
        if (R.wxDry !== null && R.wxDry !== undefined) R.wxDry = null;
        wxFrom = null;
        return;
      }
      if (!wxFrom) wxFrom = WG().clearingFrom(R.events);
      const d = wxFrom
        ? W.dryFrac(WXC, WXC.unit === 'laps' ? wxFrom.lap : wxFrom.at, WXC.unit === 'laps' ? leaderLaps() : R.elapsed(t))
        : null;
      if (d === (R.wxDry ?? null)) return;
      R.wxDry = d;
      R.cars.forEach((c: SF.Car) => wxRefresh(c));
    }
    R.wxDry = null;
    // (WT2) the wet factors every race system reads (Damage: the deslot points, Penalties: the free deslot limit): 1 and 1 unless it is Wet
    R.wetFactors = () => (WXC && systemOn('weather') ? W.wetFactors(WXC, R.wxState) : { on: false, points: 1, free: 1 });
    // The weather becomes state ('dry' | 'cloudy' | 'wet' | 'clearing'). Cars that have to change tyres now get the reaction time (the laps they have to pit in); the cars are hindered, or not, for their tyres.
    R.wxSet = (state, t, by?: string) => {
      if (!systemOn('weather') || !WXC || !W.STATES.some((s: string[]) => s[0] === state) || state === R.wxState || R.status === 'finished')
        return false;
      if (['running', 'paused'].includes(R.status)) R.cars.forEach((c: SF.Car) => tempUpdate(c, t));
      const was = R.wxState;
      R.wxState = state;
      // (review WT4) at: the race clock, a pause left out (Clearing set during a pause dries from where the race stood, also after a restore)
      log('weather', -1, t || 0, { state, was, lap: leaderLaps(), at: R.status === 'ready' ? 0 : R.elapsed(t || 0), by: by || 'director' });
      // (WT3) Clearing begins as wet as it was: it dries in steps from here
      wxFrom = state === 'clearing' ? { lap: leaderLaps(), at: R.status === 'ready' ? 0 : R.elapsed(t || 0) } : null;
      R.wxDry = state === 'clearing' ? W.dryFrac(WXC, 0, 0) : null;
      R.cars.forEach((c: SF.Car) => {
        c.wxDue = null;
        const k = W.need(state, c.tyre, c.tyreOwn);
        if (k) c.wxDue = { kind: k, lap: c.laps.length + WXC.react };
        wxRefresh(c);
      });
      return true;
    };
    // the percentage the weather takes from a car on its tyres (negative: hindered); a tank that gets smaller keeps only what fits
    function wxRefresh(c: SF.Car) {
      if (!systemOn('weather')) return;
      // (race systems rework WT1) the grip of the car's tyre in this weather (drying in steps during Clearing, WT3): its brake (car control
      // reads it), its top speed when the weather hinders through the speed, the fuel handicap when it hinders through the fuel
      const g = WXC && WXC.hinder ? W.gripOf(WXC, R.wxState, c.tyre, R.wxDry ?? null) : null;
      // (review WT5) the brake only where it can be sent (oXigen with car control): elsewhere no brake is shown that never acts
      if (g && SPD) c.wxBrake = g.brake;
      if (!WXH || (!systemOn('fuel') && !SPD)) return;
      const spd = wxSpeed && g ? g.speed - 100 : 0;
      c.wxs = spd === 0 ? 0 : spd;
      const pct = wxFuel && g ? -g.hinder : 0;
      if (pct === (c.wx || 0)) return;
      c.wx = pct === 0 ? 0 : pct;
      if (F.on && !c.pit) c.fuel = Math.min(c.fuel, tankOf(c));
    }
    // A pit stop starts: the car gets the tyres the weather asks for. (A stop is the only way to change tyres.)
    function wxTyres(c: SF.Car, at: number) {
      // (gives what the log says when the tyres changed, so that it comes after the pit stop in the log)
      if (!WXC || !systemOn('weather')) return null;
      const to = W.tyreFor(WXC, R.wxState, c.tyreOwn);
      let said = null;
      if (to !== c.tyre && R.resourceCost && !R.resourceCost(c, 'tyre:' + to, at)) return null;
      if (to !== c.tyre) {
        const was = c.tyre;
        c.tyre = to;
        said = { tyre: to, was, state: R.wxState, lap: c.laps.length };
      }
      if (c.wxDue && !W.need(R.wxState, c.tyre, c.tyreOwn)) c.wxDue = null;
      wxRefresh(c);
      return said;
    }
    // (SlotForge Grid, raceextras.ts) the Race Director ticks a tyre change that was made by hand; past the number the race asks for: 0 again
    R.tickTyres = (i: number, t: number) => {
      const c = R.cars[i],
        need = Number(cfg.tyreChanges) || 0;
      if (!c || !need || R.status === 'ready') return false;
      c.tyTicks = (c.tyTicks || 0) >= need ? 0 : (c.tyTicks || 0) + 1;
      log('tyretick', i, t, { n: c.tyTicks, need });
      return true;
    };
    // The Race Director gives a car another tyre (1.31.0; in every race since 1.32.0): the driver took off one set and fitted another, for example Soft for Hard in an Endurance Race.
    // It is the tyre the car races on, and in a race with weather the tyre it goes back to when the track is dry: a car that is on its own tyres is on the new ones now, a car on Wet or Intermediate tyres keeps them until it changes.
    // In a race with weather only a dry compound can be chosen (Wet and Intermediate come from the weather); without weather every tyre can. Only for this race: the Slotcar in the Database is not changed here (the race screen does that when he asks).
    R.setTyre = (i: number, code: string | null | undefined, t?: number) => {
      const c = R.cars[i],
        to = W.tyreOf(code);
      if (!c || !to || R.status === 'finished' || (WXC && to.cls !== 'dry')) return false;
      const was = W.cleanTyre(c.tyreOwn);
      if (to.code === was) return false;
      const onOwn = W.cleanTyre(c.tyre) === was;
      if (onOwn && R.resources?.profile.tyresOn && c.resourceStarted) {
        if (!R.resourceCorrectTyre!(c, was, to.code, t || 0)) return false;
      }
      c.tyreOwn = to.code;
      if (onOwn) c.tyre = to.code;
      if (onOwn && SETS && !R.resources?.profile.tyresOn) {
        twGive(c, was);
        twTake(c, to.code);
      } // (a correction: the set on the car was another one than the box said)
      if (c.twNext === to.code) c.twNext = '';
      if (WXC) {
        const k = W.need(R.wxState, c.tyre, c.tyreOwn); // (a car whose own tyre was a Wet one is on a dry one now: in the rain it has to change, like any car on the wrong tyres when the rain starts)
        if (!k) c.wxDue = null;
        else if (!c.wxDue) c.wxDue = { kind: k, lap: c.laps.length + WXC.react };
        wxRefresh(c);
      }
      if (TWC && onOwn) twTyre(c); // (the stint of the results: the tyre is another one now, the life stays)
      twRefresh(c); // (the life stays as it is: this is a correction, not a new set)
      log('tyreset', i, t || 0, { tyre: to.code, was, lap: c.laps.length, state: R.wxState, onOwn, by: 'director' });
      return true;
    };
    // After the reaction time a car that is still on the wrong tyres gets the penalty points (once, or every lap), and it is logged even when there are no points
    function wxDueCheck(c: SF.Car, i: number, t: number) {
      if (!systemOn('weather')) return;
      const d = c.wxDue;
      if (!WXC || !d || c.laps.length < d.lap) return;
      if (!W.need(R.wxState, c.tyre, c.tyreOwn)) {
        c.wxDue = null;
        return;
      }
      const pts = d.kind === 'wet' ? WXC.wetPoints : WXC.dryPoints,
        added = pts > 0 && R.addPoints(i, pts, t, 'tyres');
      log('tyredue', i, t, { kind: d.kind, points: added ? pts : 0, lap: c.laps.length, tyre: c.tyre });
      if (WXC.repeat === 'every') d.lap = c.laps.length + 1;
      else c.wxDue = null;
    }
    // what a screen needs to know of car i: its tyre, its own tyre, whether it should change tyres now ('wet' | 'dry' | ''), how many percent the weather hinders it
    R.wxOf = (i: number) => {
      const c = R.cars[i];
      return c ? { tyre: c.tyre, own: c.tyreOwn, need: WXC ? W.need(R.wxState, c.tyre, c.tyreOwn) : '', hinder: -(c.wx || 0) } : null;
    };
    const tickNote = (i: number) => (cfg.tyreChanges ? `tyre changes ${R.cars[i]?.tyTicks || 0} of ${cfg.tyreChanges}` : '');
    R.tyreNoteOf = (i: number) => [W.noteOf(R.events, i), Tw.mandNote(R.events, i), tickNote(i)].filter(Boolean).join(', '); // what the tyres did to car i in this race, in words (empty when nothing), with a mandatory stop that was missed
    R.weatherNote = () => (WXC ? W.forecastNote(R.events, WXC.unit) : ''); // what the weather did in this race, in words

    // ---- Tyre Wear (see tyrewear.js) ----
    // The life of the tyres of a car (car.twLife, 100 to 0) goes down with every lap that counts, by the wear of the tyre it is on in the weather it is racing in. The grip curve (what the life does to the car) works through the fuel levers
    // as car.tw, a signed whole percentage, added to Balance of Power and the weather. A pit stop gives a fresh set: when the tyre change time (TWC.changeMs) is up, from the moment the car stops (at the same time as the other work)
    // or after the other work (one after the other). A car that leaves before that keeps its worn tyres. At 0% the rule of the system applies on every following lap: penalty points, a lap that does not count until the car has
    // pitted, or the car retires. Nothing here changes a measured lap time.
    R.tyrewear = TWC;
    // the percentage the tyres of a car give it now (negative: hinder); a tank that gets smaller keeps only what fits
    function twRefresh(c: SF.Car) {
      if (!systemOn('tyrewear')) return;
      // (race systems rework WT5) the grip curve sets the brake too, twice its effect (car control reads it)
      if (TWC && TWC.effect && SPD) c.twBrake = TD().brakeOf(TWC.drive, Tw.effectPct(TWC, c.tyre, c.twLife)); // (review WT5: where it can be sent)
      if (!TWH || (!systemOn('fuel') && !SPD)) return;
      const pct = Tw.effectLever(TWC, c.tyre, c.twLife);
      if (pct === (c.tw || 0)) return;
      c.tw = pct === 0 ? 0 : pct;
      if (F.on && !c.pit) c.fuel = Math.min(c.fuel, tankOf(c));
    }
    // The tyre stints of a car, for the results (1.42.0): one for every set that was on the car, with the laps driven, the metres of lane, the laps driven on worn out tyres and the life at the end (the last one is the set on the car now)
    const twStint = (c: SF.Car) => {
      if (!c.twS) c.twS = [];
      if (!c.twS.length) c.twS.push({ tyre: W.cleanTyre(c.tyre), laps: 0, m: 0, worn: 0, life: c.twLife });
      return c.twS[c.twS.length - 1];
    };
    // the tyre of the car is another one now (a new set, or a correction by the Race Director): a stint with no laps is only renamed, else a new stint begins on the life the car has now
    function twTyre(c: any) {
      // any: a car under Tyre Wear: its stints (twS) are set
      const s = twStint(c),
        code = W.cleanTyre(c.tyre);
      if (s.laps === 0) {
        s.tyre = code;
        s.life = c.twLife;
        return;
      }
      c.twS.push({ tyre: code, laps: 0, m: 0, worn: 0, life: c.twLife });
    }
    // what the results need to know of the tyres of car i: the stints (with laps), the stops, the time the tyres took in the pits, the laps on worn out tyres and the tyre at the flag; null when the race has no tyre wear or the car drove no lap
    R.twStintsOf = (i: number) => {
      const c = R.cars[i];
      if (!TWC || !c) return null;
      const list = (c.twS || [])
        .filter(q => q.laps > 0)
        .map(q => ({ tyre: q.tyre, laps: q.laps, m: Math.round(q.m), life: Tw.shownLife(q.life), worn: q.worn }));
      if (!list.length) return null;
      return {
        unit: TWC.unit,
        warn: TWC.warn,
        crit: TWC.crit,
        stints: list,
        stops: c.twStops || 0,
        ms: Math.round(c.twMs || 0),
        worn: list.reduce((n: number, q: SF.TyreStint) => n + q.worn, 0),
        last: W.cleanTyre(c.tyre)
      };
    };
    // a wear level that the audio set calls (1.42.0): the first level of the system that the life has gone down to; every level once for every set (a life that falls past several levels at once says the lowest)
    function twLevels(c: SF.Car, i: number, t: number) {
      const calls = Array.isArray(TWC.calls) ? TWC.calls : []; // (a race that was interrupted before 1.42.0 has no levels)
      if (!calls.length) return;
      const done = c.twCalled || (c.twCalled = []),
        hit = calls.filter((L: number) => c.twLife <= L && !done.includes(L));
      if (!hit.length) return;
      hit.forEach((L: number) => done.push(L));
      if (c.twLife <= 0) return; // (a set that is worn out has its own call)
      const lf = Tw.left(TWC, c.tyre, systemOn('weather') ? R.wxState : 'dry', c.twLife, TWC.laneLen[c.lane] || 0);
      log('tyrelevel', i, t, {
        tyre: c.tyre,
        level: Math.min(...hit),
        life: Tw.shownLife(c.twLife),
        lap: c.laps.length,
        laps: Number.isFinite(lf.laps) ? Math.max(0, Math.ceil(lf.laps - 1e-9)) : null,
        dist: Number.isFinite(lf.dist) ? Math.max(0, Math.round(lf.dist)) : null
      });
    }
    // ---- Push and Save (1.54.0) ----
    // New-model systems use the App Settings pace calculation over this driver's
    // own clean green laps. The legacy reader stays below for existing saved systems.
    const psRef = (c: SF.Car, extra?: any) => {
      // any: a lap time or nothing, compared with 0 as it is
      if (PSC && PSC.mode === 'median') {
        const kind = Ps.benchmarkOf(PSC.benchmark),
          laps = c.psPace || [];
        return { ms: Ps.benchmark(kind, laps, PSC.trackTarget, PSC.pacePolicy), src: kind };
      }
      if (!F.legacyPace && F.paceTarget > 0 && (F.paceSource === 'track' || F.paceSource === 'manual'))
        return { ms: F.paceTarget, src: F.paceSource };
      const rec = Number(c.psRec) > 0 ? Number(c.psRec) : Infinity,
        race = Math.min(c.best === null || c.best === undefined ? Infinity : c.best, extra > 0 ? extra : Infinity);
      return rec === Infinity && race === Infinity
        ? { ms: 0, src: '' }
        : rec <= race
          ? { ms: rec, src: 'record' }
          : { ms: race, src: 'race' };
    };
    // The current lap is compared before it joins the rolling pace history.
    const psEstimate = (c: SF.Car, lapMs: number) => {
      const slowMs = Number.isFinite(cfg.deslotMs) ? Math.max(0, cfg.deslotMs) : DM ? DM.deslotMs : 0;
      return !cfg.deviceDeslots && slowMs > 0 && lapMs > slowMs && !c.outlap && !c.resumed && !(c.splits && c.splits.n > 0);
    };
    function psLap(c: SF.Car, lapMs: number, lapStart: number, trig: number | null = null) {
      const slowLap = maxLap > 0 && lapMs > maxLap;
      const ref = psRef(c, slowLap ? 0 : lapMs);
      const effect = Ps.lapEffect(PSC, {
        trig,
        trigRef: Ps.medianOf(c.psTrig || []),
        lapMs,
        ref: ref.ms,
        lapNo: c.laps.length + 1,
        pit: !!c.outlap,
        resumed: !!c.resumed,
        red: !!c.redInterrupted,
        yellow: R.flag === 'yellow' && R.yellowAt !== null && lapStart >= R.yellowAt,
        // (review FS9) a lap with a deslot, or one the ledger does not call clean, wears as usual: from the device, a slow sector, or (no device
        // that sees deslots, no sectors) a lap slower than the track's deslot time, which the ledger estimates as a deslot just after this
        deslot: IL().incidentIn(c, c.laps.length, lapStart) || psEstimate(c, lapMs)
      });
      if (tyreCombination === 'tyres') effect.tyres = 1;
      return effect;
    }
    // after a lap that counted: the penalty points of a car that drove it on worn out tyres, then the wear of the lap
    function twLap(c: SF.Car, i: number, t: number, gone: boolean, lapMs: number, paceValid: boolean) {
      if (gone && TWC.zero === 'points' && TWC.zeroPoints > 0) R.addPoints(i, TWC.zeroPoints, t, 'tyres');
      const st = twStint(c);
      st.laps++;
      st.m += TWC.laneLen[c.lane] || 0;
      if (gone) st.worn++;
      if (MAND && !(c.msUsed || (c.msUsed = [])).includes(st.tyre)) c.msUsed.push(st.tyre); // (the tyres that laps were driven on, for the mandatory stop rule)
      const pace =
        paceValid && tyreCombination !== 'pushsave'
          ? Tw.paceMultiplier(TWC, c.twPace || [], lapMs)
          : { multiplier: 1, median: Tw.paceReference(TWC, c.twPace || []), ready: false };
      c.twPaceNow = { ...pace, valid: !!paceValid, lap: lapMs };
      // (race systems rework WT4, WT6) what the car did in this lap, from the incident ledger: its trigger (oXigen), its lane changes and its
      // deslots (device or estimated); wear counted by laps only leaves them out
      const lapK = c.laps.length - 1,
        drv = TWC.drive,
        lapTr = drv && drv.car ? IL().triggerOfLap(c, lapK) : null,
        lapLanes = IL().lanesOfLap(c, lapK),
        lapDeslots = IL().deslotsOfLap(c, lapK).length;
      let thermalWear = 1;
      if (TWC.temperature) {
        const before = Number.isFinite(c.twTemp) ? c.twTemp : Tw.Temperature.settings(TWC.temperature, c.tyre).start;
        const heat = drv && drv.car ? TD().heat(lapTr, lapLanes) : null; // (WT6: the heat from the trigger, where it is known)
        const kind = heat !== null ? heat : systemOn('pushsave') ? Tw.Temperature.intensity(PSC, c.psNow) : 0;
        if (paceValid && R.flag !== 'yellow' && !c.pit) c.twTemp = Tw.Temperature.lap(thermalConfig(), c.tyre, before, kind, tempWeather());
        thermalWear = Tw.Temperature.view(TWC.temperature, c.tyre, (before + (c.twTemp ?? before)) / 2).multiplier;
        c.twTempWear = thermalWear;
        c.twTempAt = t;
      }
      if (c.twLife > 0) {
        const base = Tw.wearPerLap(TWC, c.tyre, systemOn('weather') ? R.wxState : 'dry', TWC.laneLen[c.lane] || 0);
        // (WT4) base × 0.7–1.3 by the time at full throttle (where the trigger is known it replaces Push & Save's lap-time factor), + per
        // lane change, + per deslot
        const w = TD().lapWear(drv, {
          base,
          mult: pace.multiplier * thermalWear * (rulePlugin ? (c.pluginLaps?.[c.laps.length - 1]?.tyreMultiplier ?? 1) : 1),
          ps: PSC && c.psNow ? c.psNow.t : 1,
          tr: lapTr,
          lanes: lapLanes,
          deslots: lapDeslots
        });
        c.twWhy = {
          base: Math.round(base * 1000) / 1000,
          trigger: w.trigger,
          lanes: w.lanes,
          deslots: w.deslots,
          extra: w.extra,
          wear: Math.round(w.wear * 1000) / 1000
        };
        c.twLife = Math.max(0, Math.round((c.twLife - w.wear) * 1e6) / 1e6);
        if (c.twLife <= 0) log('tyreworn', i, t, { tyre: c.tyre, lap: c.laps.length, rule: TWC.zero });
        twLevels(c, i, t);
      }
      if (paceValid) (c.twPace || (c.twPace = [])).push(lapMs);
      st.life = c.twLife;
      if (c.twOut && !c.pit) c.twOut = false; // (WT6: the out-lap is over)
      twRefresh(c);
    }
    // the moment the tyres of the car on the sensor are changed (null: no change is under way: no stop yet, the change is done, or it takes no time)
    function twAt(c: SF.Car) {
      if (!TWC || !pitJob(c, 'tyrewear') || TWC.changeMs <= 0 || c.blockAt === null || !c.pit || c.twDoneAt === c.blockAt) return null;
      if (heldPits && c.pit.work) return c.pit.start + (c.pit.work.tyres ?? Infinity);
      let from = c.blockAt;
      if (TWC.stop === 'add') {
        // one after the other: after the refuelling and a driver swap, and after a repair of damage
        from = Math.max(from, otherDoneAt(c));
        const rep = c.repairedAt === c.blockAt ? c.blockAt + ((c.repairs[c.repairs.length - 1] || {}).ms || 0) : repairAt(c);
        if (rep !== null) from = Math.max(from, rep);
      }
      return Math.max(c.pit.start, from + Math.round(TWC.changeMs * (c.scf || 1)));
    }
    // ---- the sets (1.41.0): the box of a car or a team, the tyre queued for the next stop, and which set goes on ----
    const twKey = (c: SF.Car) => (SETS && SETS.mode === 'team' && c.teamId ? String(c.teamId) : null);
    // the sets that are left in the box of car c (the box of its team when the team shares them); null: no limit
    function twPool(c: SF.Car) {
      if (R.resources?.profile.tyresOn)
        return Object.fromEntries(
          W.TYRES.map((k: SF.TyreDef) => [k.code, Res.available(R.resources, c, R.resourceHeat, 'tyre:' + k.code)])
        );
      if (!SETS) return null;
      const k = twKey(c);
      if (k) return R.twTeams[k] || (R.twTeams[k] = { ...SETS.n });
      return c.twSets || (c.twSets = { ...SETS.n });
    }
    const twTake = (c: SF.Car, code: string) => {
      const p = twPool(c);
      if (p) p[code] = Math.max(0, (Number(p[code]) || 0) - 1);
    };
    const twGive = (c: SF.Car, code: string) => {
      const p = twPool(c);
      if (p) p[code] = (Number(p[code]) || 0) + 1;
    };
    // the tyre the weather asks for at the next stop (Intermediate or Wet), or '' when it asks for none (a dry compound goes on: the one that was queued, or the same one)
    function twForced(c: SF.Car) {
      if (!WXC || !pitJob(c, 'weather')) return '';
      const to = W.tyreFor(WXC, R.wxState, c.tyreOwn);
      if (W.classOf(to) === 'dry') return '';
      const queued = c.twNext ? W.tyreOf(c.twNext) : W.tyreOf(c.tyre);
      return queued?.custom && queued.cls === W.classOf(to) ? queued.code : to;
    }
    // what goes on at the next stop of car c: { code, kind: 'weather' | 'queued' | 'same' }
    function twNextOf(c: SF.Car) {
      const f = twForced(c);
      if (f) return { code: f, kind: 'weather' };
      if (c.twNext && (!WXC || W.classOf(c.twNext) === 'dry')) return { code: c.twNext, kind: 'queued' };
      return { code: W.cleanTyre(c.tyreOwn), kind: 'same' };
    }
    // the tyre that goes on when the tyres are changed now (null: there is no set to fit)
    function twWill(c: SF.Car) {
      const f = twForced(c),
        pk = Tw.pickFit(twPool(c), twNextOf(c).code, c.tyreOwn, !!f, !WXC);
      return pk ? pk.code : null;
    }
    // The Race Director queues a tyre for the next stop ('' or the tyre the car races on: nothing queued, the same tyre goes on). With weather only a dry compound can be queued (the rain's tyres come from the weather),
    // and with sets only a tyre that has a set left. The weather's Intermediate or Wet tyres go on before a queued tyre, which stays queued for the stop after that.
    R.twQueue = (i: number, code: string, t: number) => {
      const c = R.cars[i];
      if (!TWC || !c || R.status === 'finished') return false;
      const was = c.twNext || '';
      const to = code ? W.tyreOf(code) : null;
      if (code && (!to || (WXC && to.cls !== 'dry' && !to.custom))) return false;
      const want = !to || to.code === W.cleanTyre(c.tyreOwn) ? '' : to.code; // (queueing the tyre it is on is the same as nothing queued)
      const p = twPool(c);
      if (want && p && (Number(p[want]) || 0) <= 0) return false; // (no set left of it)
      if (want === was) return false;
      c.twNext = want;
      log('tyrequeue', i, t || 0, { tyre: want, was, lap: c.laps.length, by: 'director' });
      return true;
    };
    // The set goes on: the tyre that is wanted (weather first, then the queued one, then the same tyre), or one that is left when there is none of it. Gives what the log says (null: nothing changed).
    function twFit(c: SF.Car, at: number) {
      const forced = twForced(c),
        ask = twNextOf(c).code,
        p = twPool(c);
      const pick = Tw.pickFit(p, ask, c.tyreOwn, !!forced, !WXC);
      if (!pick) {
        c.twDoneAt = c.blockAt;
        if (R.resources?.profile.tyresOn) c.resourceBlocked = 'tyre:' + ask;
        return { none: true, asked: ask, tyre: c.tyre };
      } // An exhausted stop does not count as a tyre change.
      let said = null;
      if (R.resources?.profile.tyresOn) {
        if (!R.resourceCost!(c, 'tyre:' + pick.code, at)) return { none: true, asked: ask, tyre: c.tyre };
        p[pick.code] = Res.available(R.resources, c, R.resourceHeat, 'tyre:' + pick.code);
      } else if (p) p[pick.code] = Math.max(0, (Number(p[pick.code]) || 0) - 1);
      if (pick.code !== c.tyre) {
        const was = c.tyre;
        c.tyre = pick.code;
        said = { tyre: pick.code, was, state: R.wxState, lap: c.laps.length };
      }
      if (!forced) {
        c.tyreOwn = pick.code;
        if (!c.twNext || !WXC || W.classOf(c.twNext) === 'dry') c.twNext = '';
      } else if (c.twNext === pick.code && W.tyreOf(pick.code)?.custom) c.twNext = '';
      if (WXC) {
        if (c.wxDue && !W.need(R.wxState, c.tyre, c.tyreOwn)) c.wxDue = null;
        wxRefresh(c);
      }
      tempReset(c, at ?? c.twTempAt);
      // (race systems rework WT6) a fresh set that is cold brakes 10 lower on its out-lap (car control reads it)
      if (TWC.temperature) c.twOut = Tw.Temperature.view(TWC.temperature, c.tyre, c.twTemp ?? 0).state === 'cold';
      c.twLife = 100;
      c.twStops++;
      c.twDoneAt = c.blockAt;
      c.twCalled = [];
      twTyre(c);
      twRefresh(c);
      return {
        tyre: c.tyre,
        said,
        ...(p ? { sets: Number(p[pick.code]) || 0 } : {}),
        ...(p && !(Number(p[pick.code]) > 0) ? { last: pick.code } : {}),
        ...(pick.asked ? { asked: pick.asked } : {})
      };
    }
    function twFitLog(i: number, at: number, ms: number, fit: SF.TyreFit) {
      const c = R.cars[i];
      if (fit.none) {
        log('tyrenone', i, at, { tyre: fit.tyre, asked: fit.asked, lap: c.laps.length });
        return;
      }
      if (fit.said) log('tyres', i, at, fit.said);
      c.twMs = (c.twMs || 0) + ms; // (the time the tyre changes took, for the results)
      log('tyrefresh', i, at, {
        tyre: fit.tyre,
        lap: c.laps.length,
        ms,
        ...(fit.sets !== undefined ? { sets: fit.sets } : {}),
        ...(fit.asked ? { asked: fit.asked } : {})
      });
      if (fit.last) log('tyrelast', i, at, { tyre: fit.last, lap: c.laps.length });
    }
    // ---- mandatory stops (1.52.0, see tyrewear.js) ----
    // The rule is judged once for a car: when it finishes, or when the race ends (a race that the Race Director stops by hand is not judged). A car that retired or was disqualified is out of the race and is not judged,
    // nor is a car that drove no lap. What it gets is the system's choice: seconds on its race time, penalty points (when the race has a penalty system), or the car is out of the race. The 'mandatory' event says what happened.
    function msJudge(c: SF.Car, i: number, t: number) {
      if (!systemOn('tyrewear')) return;
      if (!MAND || c.msDone || c.dq || c.retired || !c.laps.length) return;
      c.msDone = true;
      const chk = Tw.mandCheck(MAND, c.twStops || 0, c.msUsed || []);
      const e: { ms?: number; points?: number; noSystem?: boolean; [field: string]: unknown } = {
        ok: chk.ok,
        stops: c.twStops || 0,
        need: MAND.stops,
        two: MAND.two,
        dry: chk.dry,
        wet: chk.wet,
        missed: chk.missed,
        how: chk.ok ? '' : MAND.penalty
      };
      if (!chk.ok && MAND.penalty === 'time' && MAND.seconds > 0) {
        e.ms = Math.round(MAND.seconds * 1000);
        c.extraMs = (c.extraMs || 0) + e.ms;
      }
      if (!chk.ok && MAND.penalty === 'points' && MAND.points > 0) {
        if (P.on) e.points = MAND.points;
        else e.noSystem = true;
      }
      log('mandatory', i, t, e);
      if (e.points) R.addPoints(i, e.points, t, 'mandatory');
      if (!chk.ok && MAND.penalty === 'dq') {
        c.dq = true;
        c.msDq = true;
        c.dqWasDone = c.done;
        c.dqWasRetired = c.retired;
        c.done = true;
        c.retired = true;
        log('disqualified', i, t);
      }
    }
    // what a screen needs to know of the mandatory stops of car i (null: this race has no such rule)
    R.mandOf = (i: number) => {
      const c = R.cars[i];
      if (!MAND || !c) return null;
      const chk = Tw.mandCheck(MAND, c.twStops || 0, c.msUsed || []);
      return {
        stops: c.twStops || 0,
        need: MAND.stops,
        two: MAND.two,
        dry: chk.dry,
        wet: chk.wet,
        stopsOk: chk.stopsOk,
        tyresOk: chk.tyresOk,
        ok: chk.ok,
        judged: !!c.msDone,
        rule: Tw.mandText(MAND)
      };
    };
    // the car stands in the pits and the time has come: the fresh set goes on
    function twCheck(i: number, t: number) {
      const c = R.cars[i],
        at = twAt(c);
      if (at === null || t < at) return;
      twFitLog(i, at, at - c.blockAt!, twFit(c, at));
      tempUpdate(c, t);
    }
    if (SETS && !cfg.resources?.profile.tyresOn) R.cars.forEach((c: SF.Car) => twTake(c, W.cleanTyre(c.tyre))); // every car starts on a set of its tyre (a restored race brings its own boxes back)
    // what a screen needs to know of the tyres of car i: the tyre, its life, the level (ok, warn, crit, out), what it does to the car (null: not through the fuel rules), what is left, the stops, and while the tyres are being changed the tyre that goes on and the time that is left
    R.temperatureOf = (i: number, t: number) =>
      TWC?.temperature && R.cars[i] ? Tw.Temperature.view(TWC.temperature, R.cars[i].tyre, tempValue(R.cars[i], t)) : null;
    engineTyresAndPoints({
      P,
      R,
      SETS,
      TWC,
      TWH,
      Tw,
      W,
      checkEnd,
      heldPits,
      holdPenalty,
      log,
      penOf,
      serveCheck,
      systemOn,
      twAt,
      twNextOf,
      twPool,
      twWill
    });
    // the car goes into the pit lane. crossed: no crossing is counted (a device counts the laps itself), t is that moment, and only the stop is started; else the Pit button is also the line
    R.block = (i: number, t: number, crossed?: boolean) => {
      if (R.status !== 'running') return false;
      const c = R.cars[i];
      if (!c || c.done || c.blockAt !== null || (heldPits && (c.pitHold || c.pitRearm))) return false;
      if (!crossed) {
        wxEntering = true;
        R.cross(i, t);
        wxEntering = false;
      }
      if (c.done) return true;
      tempUpdate(c, t);
      c.blockAt = t;
      c.pit = null;
      c.servedNow = false;
      c.scf = scFactor();
      if (randomPitExit()) c.rndPitExit = true; // (a stop is as short as the Safety Car makes it at the moment the car comes in)
      return true;
    };
    // the car leaves; a block shorter than pitHold is no pit stop
    R.unblock = (i, t, release?: boolean) => {
      const c = R.cars[i];
      if (!c || c.blockAt === null) return false;
      tempUpdate(c, t);
      if (c.rndPitExit && randomPitExit()) {
        if (R.status === 'running') {
          pitCheck(i, t);
          serveCheck(i, t);
          repairCheck(i, t);
          twCheck(i, t);
        }
        return false;
      }
      if (heldPits && !release) {
        if (R.status === 'running') pitCheck(i, t);
        if (c.pitHold) return false;
      }
      if (R.status === 'running') {
        pitCheck(i, t);
        serveCheck(i, t, true);
        enSensor(i, t);
        repairCheck(i, t);
        twCheck(i, t);
      }
      if (TWC && pitJob(c, 'tyrewear') && R.status === 'running' && c.pit && TWC.changeMs > 0 && c.twDoneAt !== c.blockAt)
        log('tyreearly', i, t, { tyre: c.tyre, life: Math.round(c.twLife), lap: c.laps.length }); // left before the tyres were changed: the car keeps its worn tyres
      if (c.pending.length && (heldPits || !c.servedNow) && R.status === 'running') {
        // left before the penalty was served
        const p = c.pending[0];
        log('leftearly', i, t, { name: p.name, extra: p.extra });
        if (p.extra) R.addPoints(i, p.extra, t, 'existing-penalty');
      }
      if (
        DM &&
        pitJob(c, 'damage') &&
        R.status === 'running' &&
        c.pit &&
        !c.dmgOut &&
        !c.failOut &&
        c.repairedAt !== c.blockAt &&
        (Dm.levelOf(DM, c.dmg) || flJob(c))
      ) {
        // left before the repair was done (a stop that was no pit stop is not counted)
        const lv = Dm.levelOf(DM, c.dmg),
          fj = flJob(c),
          extra = DM.earlyPoints; // (the penalty points are given once, also when the damage and a failure were both left unrepaired)
        if (lv) log('repairearly', i, t, { name: lv.name, points: c.dmg, extra });
        if (fj) log('failureearly', i, t, { name: fj.name, extra: lv ? 0 : extra });
        if (extra > 0) R.addPoints(i, extra, t, lv ? 'damage' : 'failure');
      }
      closePit(i, t);
      return true;
    };
    // (Scalextric Pro without a pit lane: race.ts devicePit 'none') no car can stop, so a stop-go or a drive-through cannot be served: it is its
    // time at once (a stop-go its seconds, a drive-through the stop-go it would turn into), never extra points or a disqualification
    function noPits(i: number, t: number) {
      const c = R.cars[i];
      if (cfg.devicePit !== 'none' || !c || !c.pending.length) return;
      const keep: SF.PendingPenalty[] = [];
      for (const p of c.pending as SF.PendingPenalty[]) {
        if (p.kind !== 'stopgo' && p.kind !== 'drivethrough') {
          keep.push(p);
          continue;
        }
        const ms = Math.round((p.kind === 'stopgo' ? p.seconds : cfg.pr ? cfg.pr.dt.stopgo : 5) * 1000);
        c.extraMs = (c.extraMs || 0) + ms;
        c.served.push({ ...p, servedAt: t });
        log('penaltytime', i, t, { name: p.name, kind: p.kind, ms });
      }
      if (keep.length !== c.pending.length) c.pending = keep;
    }
    // Only the race consumes these observations; hardware monitors and protocol event streams stay live.
    function holdPenalty(c: SF.Car) {
      if (!c.pitHold) return;
      c.pitHold.extraMs =
        ((c.pit && c.pit.penaltyMs) || 0) + c.pending.reduce((n: number, p) => n + (p.kind === 'stopgo' ? p.seconds * 1000 : 0), 0);
    }
    function holdCheck(i: number, t: number) {
      const c = R.cars[i];
      if (!c.pitHold || c.done || R.status !== 'running') return;
      if (c.rndPitExit && randomPitExit()) return;
      holdPenalty(c);
      const at = Ph.advance(c.pitHold, PH, R.elapsed(t));
      if (at !== null) R.pitRelease(i, R.t0 + at, false, 'timer');
    }
    R.pitControl = PH;
    R.pitExitHeld = () => randomPitExit();
    R.pitHoldOf = (i: number, t: number) => {
      const c = R.cars[i];
      if (!heldPits || !c) return null;
      const view = Ph.view(c.pitHold, PH, R.elapsed(t));
      return c.rndPitExit && (R.sharedPitExitHeld ?? randomPitExit())
        ? { ...view, ready: false, canRelease: false, randomHold: true, text: 'Held at pit exit until the Random Flag ends' }
        : view;
    };
    R.pitSensor = (i: number, on: boolean | null, t: number) => {
      const c = R.cars[i];
      if (!heldPits || !c || !['running', 'paused'].includes(R.status) || (on !== null && typeof on !== 'boolean') || !Number.isFinite(t))
        return false;
      const at = R.elapsed(t);
      if (c.pitSensorAt !== undefined && at < c.pitSensorAt) return false;
      if (R.status === 'running') pitCheck(i, t);
      c.pitSensor = on;
      c.pitSensorAt = at;
      if (c.pitHold) {
        holdPenalty(c);
        if (on === null || R.status === 'paused') Ph.resetSensor(c.pitHold, on);
        else Ph.observe(c.pitHold, PH, at, on);
        holdCheck(i, t);
      } else if (on === false) c.pitRearm = false;
      return true;
    };
    R.pitRelease = (i: number, t: number, early = false, by = 'button') => {
      const c = R.cars[i];
      if (!heldPits || !c || c.done || R.status !== 'running' || !c.pitHold) return false;
      if (c.rndPitExit && randomPitExit()) return false;
      holdPenalty(c);
      const remaining = Ph.due(c.pitHold, PH) - R.elapsed(t);
      if (by !== 'button' && !early && remaining > 1e-6) return false;
      if (by === 'button' && c.pitSensor == null) c.pitSensor = false; // button-only pits: Release car is the director's confirmation
      if (!R.unblock(i, t, true)) return false;
      log('pitrelease', i, t, { mode: PH.mode, early: remaining > 1e-6, by });
      return true;
    };
    // ---- Endurance Race: the swaps of drivers ----
    // A car with a roster of two drivers or more has a state (car.en, see endurance.js): who is at the wheel, the stints, when the swap is due. The swap is made when the car stands on the sensor long enough
    // (the Stop-and-Go way) or when the Race Director presses Swap done; the driver at the wheel is then another one, in the car (driverId, driverName, nickname... are his), and the log says so.
    R.endurance = EN;
    const enBusy = (i: number) =>
      new Set(R.cars.filter((o: SF.Car, j: number) => j !== i && o.driverId && !o.done).map((o: SF.Car) => o.driverId)); // (drivers who are at the wheel of another car now)
    const enClock = (t: number) => (R.status === 'paused' ? R.pausedAt : R.status === 'finished' ? R.endAt : t) - R.t0;
    // 1.35.1: the distance (metres) a car has driven, for swaps counted in distance: its laps times the length of its lane (cfg.laneLengths, else the lanes of a distance race; a lane with no known length has driven nothing).
    // At the line: as of the last crossing. Anywhere: between two crossings it goes on, estimated from the time since the last crossing and the lap time to expect (never past the next crossing).
    const enLen = (c: SF.Car) => Number((cfg.laneLengths || [])[c.lane]) || lenOf(c) || 0;
    const enOdo = (c: SF.Car, t: number) => {
      if (!EN || EN.unit !== 'distance') return 0;
      const L = enLen(c);
      if (!(L > 0)) return 0;
      const exact = c.laps.length * L;
      if (EN.where !== 'anywhere' || c.done || R.status === 'finished') return exact;
      const lap = Dist().expectedLap(c.laps, c.bad),
        since = enClock(t) - c.total;
      return lap && since > 0 ? exact + Math.min(since / lap, 0.99) * L : exact;
    };
    R.enOdo = enOdo;
    const enName = (c: SF.Car, id: string) => {
      const r = (c.roster || []).find(x => x.id === id);
      return r ? r.name || '' : '';
    };
    const enWheel = (c: SF.Car, id: string) => {
      const r = (c.roster || []).find(x => x.id === id);
      if (r) {
        Object.assign(c, {
          driverId: r.id,
          driverName: r.name || '',
          nickname: r.nickname || '',
          callsign: r.callsign || '',
          flag: r.flag || '',
          avatar: r.avatar || ''
        });
        // (BC6) the car takes the incoming driver's level (race.ts gives each roster driver his own), and a rookie's earned speed starts again
        const rr = r as { ccLevel?: SF.CarLevel | null };
        if ('ccLevel' in rr) c.ccLevel = rr.ccLevel || null;
        if (Rk()) Rk()!.reset(c, cfg.rookie);
        c.psTrig = []; // (BC8: the effort is against the driver's own median)
      }
    };
    // the swap is made (by: 'sensor' or 'button'); gives the result of Endurance.swap, or null when it can not be made
    function enSwap(i: number, t: number, by: string, to?: string) {
      const c = R.cars[i],
        el = enClock(t),
        laps = c.laps.length,
        m = enOdo(c, t);
      const was = c.driverId,
        wasName = c.driverName,
        res = En.swap(EN, c.en, { el, laps, m, to, by, roster: c.roster, busy: enBusy(i), rnd: enRnd });
      if (!res.ok) return null;
      if (Ph) Ph.free(c, 'swap'); // (BC5: the car moves again)
      enWheel(c, res.to);
      if (c.blockAt !== null) {
        c.enSwapAt = c.blockAt;
        c.enSwapDoneAt = t;
      } // (one swap in a stop; the repair of damage can wait for it)
      log('swapdone', i, t, {
        from: was,
        fromName: wasName,
        to: res.to,
        toName: enName(c, res.to),
        by,
        early: res.early,
        over: res.over,
        stintMs: res.stintMs,
        stintLaps: res.stintLaps,
        stintM: res.stintM,
        m,
        lap: laps
      });
      if (res.early && EN.early === 'penalty') R.addPoints(i, EN.penalty, t, 'swap');
      En.plan(EN, c.en, c.roster, enBusy(i), el, laps, enRnd, m);
      enFig(i); // (also in a pause)
      return res;
    }
    // the sensor: the car stands still for the swap time, and a swap is wanted (it is due; in a free swap also when the shortest stint is over)
    // (BC5) a swap is a held standstill in the pit lane: with a device, a car in the pit lane while its swap is due is held at once (oXigen 0 %,
    // Carrera host throttle 0: PitHold 'swap'), so it stands, and the swap seconds count from that moment (its standstill, when the device saw
    // it stand first); without a device, from the stop on the sensor, as before
    const enFrom = (c: SF.Car) => {
      if (c.blockAt === null) return null;
      if (!cfg.deviceStand) return c.blockAt;
      return c.holds && c.holds.swap ? c.holds.swap.at : null;
    };
    function enSensor(i: number, t: number) {
      const c = R.cars[i];
      if (!c.en || EN.confirm === 'button' || c.blockAt === null || c.done || c.enSwapAt === c.blockAt) return; // (the caller looks at a race that is running)
      const l = En.look(EN, c.en, enClock(t), c.laps.length, enOdo(c, t));
      if (!(l.due || (EN.mode === 'free' && l.allowed))) return void (Ph && Ph.free(c, 'swap'));
      if (cfg.deviceStand && Ph) {
        const st = IL().standingSince(c),
          stood = st !== null && st >= c.blockAt;
        // (review FS11) a swap that is due holds the car at once; in free mode a swap that is only allowed holds it once it stands still of
        // its own accord (a pass of the pit lane is no swap)
        if (!l.due && !stood && !enFrom(c)) return;
        const at = enFrom(c) ?? (stood ? (st as number) : t);
        Ph.hold(c, 'swap', at, { until: at + EN.seconds * 1000, why: `${enName(c, c.en.nextId) || 'the next driver'} takes over` });
      }
      const from = enFrom(c);
      if (from !== null && t - from >= EN.seconds * 1000) enSwap(i, t, 'sensor');
    }
    // every look at a car: the swap that is due (once), the penalty for a swap that is refused, the laps that stop counting, who is next, and the sensor
    // the average and the off-tracks of the driver at the wheel, for Race Control (also on the other screens: they go with car.en); worked out
    // again only when a lap, a swap, an off-track or a correction came in
    const enFigKey: string[] = [];
    const enFig = (i: number) => {
      const c = R.cars[i],
        en = c.en!,
        key = [c.laps.length, en.stints.length, c.ledger?.e.length || 0, c.invalid.length, c.removed.length].join();
      if (enFigKey[i] === key && en.fig) return;
      enFigKey[i] = key;
      en.fig = En.figures(c, !!cfg.deviceDeslots);
    };
    function enEval(i: number, t: number) {
      const c = R.cars[i];
      if (!c.en || c.done || R.status !== 'running') return;
      enFig(i);
      const el = enClock(t),
        laps = c.laps.length,
        m = enOdo(c, t),
        res = En.step(EN, c.en, el, laps, m);
      En.plan(EN, c.en, c.roster, enBusy(i), el, laps, enRnd, m);
      res.events.forEach((e: { type: string; why?: string; n: number; total?: number }) => {
        const base = { driver: c.driverId, driverName: c.driverName, next: c.en!.nextId, nextName: enName(c, c.en!.nextId) };
        if (e.type === 'soon') log('swapsoon', i, t, base);
        else if (e.type === 'due') log('swapdue', i, t, { ...base, why: e.why });
        else if (e.type === 'late') {
          const pts = EN.penalty * e.n,
            added = R.addPoints(i, pts, t, 'swaplate'); // (no points, or no penalty system: nothing is added)
          log('swaplate', i, t, { ...base, n: e.n, total: e.total, points: added ? pts : 0, stop: EN.late === 'stop' });
        }
      });
      enSensor(i, t);
    }
    // The Race Director says the swap is made (the button). to: the driver who steps in (else the one that was picked, or the one in turn). Not when the setup wants the sensor.
    R.swap = (i: number, t: number, to?: string) => {
      const c = R.cars[i];
      if (!c || !c.en || c.done || (R.status !== 'running' && R.status !== 'paused') || EN.confirm === 'sensor') return null;
      return enSwap(i, t, 'button', EN.next === 'chosen' ? to : undefined);
    };
    // The Race Director picks who steps in next (only when the setup lets him choose). Gives true when it was taken.
    R.swapNext = (i: number, id: string) => {
      const c = R.cars[i];
      if (!c || !c.en || EN.next !== 'chosen' || c.done || R.status === 'finished') return false;
      const ok = En.pick(EN, c.en, c.roster, id, enBusy(i));
      if (ok) log('swappick', i, 0, { to: id, toName: enName(c, id) });
      return ok;
    };
    // The race is over: every stint at the wheel ends where its car finished (or where the race was stopped), and a driver who drove less than the shortest total is told (and gets his penalty points)
    function enEnd(t: number, why: string) {
      R.cars.forEach((c: SF.Car, i: number) => {
        if (!c.en) return;
        const el = c.done && c.laps.length ? c.total : t - R.t0,
          m = EN.unit === 'distance' ? enLen(c) * c.laps.length : 0; // (a race is over at a crossing of the line, or stopped: the exact distance)
        En.close(EN, c.en, el, c.laps.length, m);
        if (why === 'Stopped') return; // a race that was stopped early: nobody can be short
        En.short(EN, c.en, c.roster, el, c.laps.length, m).forEach((x: { id: string; ms: number; laps: number; m: number }) => {
          enShort(i, x, t);
        });
      });
    }
    // a driver drove less than the shortest total: told, with the penalty points of the race setup (quiet: found in the review, nothing is called)
    function enShort(i: number, x: { id: string; ms: number; laps: number; m: number }, t: number, quiet = false) {
      const pts = EN.minPenalty,
        added = quiet ? swapPoints(i, pts, 'swap') : R.addPoints(i, pts, t, 'swap');
      log('swapshort', i, t, {
        driver: x.id,
        driverName: enName(R.cars[i], x.id),
        ms: x.ms,
        laps: x.laps,
        m: x.m,
        points: added ? pts : 0,
        ...(quiet ? { quiet } : {})
      });
    }
    // Points a correction of a swap gives or takes back in the review. Points the Race Director cleared stay cleared: only what Restore gives back
    // changes. A car that only its points put out, and a stop those points asked for after the finish, go when the points no longer reach them.
    function swapPoints(i: number, n: number, why: string) {
      const c = R.cars[i];
      if (c.undoPoints) {
        c.undoPoints = Math.max(0, c.undoPoints + n);
        return true;
      }
      if (!R.addPoints(i, n, R.endAt, why, true)) return false;
      if (n > 0) return true;
      const beyond = (p: SF.PendingPenalty) => !!p.afterFinish && Number(p.ladderTier) > c.points;
      const gone = c.pending.filter(beyond).map((p: SF.PendingPenalty) => p.ladderTier);
      c.pending = c.pending.filter((p: SF.PendingPenalty) => !beyond(p));
      if (c.penaltyPitTiers) c.penaltyPitTiers = c.penaltyPitTiers.filter((tier: number) => !gone.includes(tier));
      const unserved = P.dqUnserved && c.pending.some((p: SF.PendingPenalty) => !p.afterFinish);
      if (c.dq && c.dqPoints && c.points < P.dq && !c.msDq && !c.dmgOut && !c.failOut && !unserved) {
        c.dq = c.dqPoints = false;
        c.done = !!c.dqWasDone;
        c.retired = !!c.dqWasRetired;
        log('reinstated', i, R.endAt);
      }
      return true;
    }
    const SWAP_KEEP = [
      'points',
      'undoPoints',
      'lateMoved',
      'swapLost',
      'swapLaps',
      'pending',
      'penaltyPitTiers',
      'dq',
      'dqPoints',
      'dqWasDone',
      'dqWasRetired',
      'done',
      'retired'
    ];
    R.swapKeep = (i: number) => {
      const c = R.cars[i] as any; // any: the car's own fields, by name
      return JSON.parse(
        JSON.stringify({
          ...Object.fromEntries(SWAP_KEEP.map(key => [key, c[key]])),
          told: R.events.flatMap((e: SF.RaceEvent, n: number) => (e.type === 'swapshort' && e.car === i && !e.undone ? [n] : []))
        })
      );
    };
    // The review: swap k of car i (from 1) was made at another lap. Who drove less than the shortest total is looked at again: a driver who now
    // drove enough gets the penalty points back, one who is now short gets them.
    // The penalties for a late swap, and the laps that did not count for it, are looked at again too. A race of a set number of laps keeps those laps:
    // the car drove more of them to reach the finish.
    // back: undo, everything as it was (swapKeep).
    R.moveSwap = (i: number, k: number, lap: number, back?: { ms: number; m: number; keep?: Record<string, unknown> }) => {
      const c = R.cars[i];
      if (!c || !c.en || R.status !== 'finished') return false;
      const was = c.en.stints[k]?.l0,
        wasMs = c.en.stints[k]?.ms0,
        start = Math.max(0, c.total - c.laps.reduce((n, ms) => n + ms, 0)),
        lateNow = () => En.lateOf(EN, c.en!.stints, c.laps, start, EN.unit === 'distance' ? enLen(c) : 0, c.en!.cut),
        before = lateNow();
      if (!En.moveSwap(c.en, k, lap, c.laps, EN.unit === 'distance' ? enLen(c) : 0, back, start)) return false;
      const ev = R.events.filter((e: SF.RaceEvent) => e.type === 'swapdone' && e.car === i)[k - 1];
      if (ev) {
        if (Number.isFinite(ev.paddockAt)) ev.paddockAt = (ev.paddockAt as number) + c.en.stints[k].ms0 - wasMs;
        ev.lap = lap;
      }
      log('swapmove', i, R.endAt, { from: was, lap, toName: enName(c, c.en.stints[k].d) });
      if (back?.keep) {
        const { told, ...keep } = JSON.parse(JSON.stringify(back.keep)) as { told: number[] };
        SWAP_KEEP.forEach(key => delete (c as any)[key]); // any: the car's own fields, by name
        Object.assign(c, keep);
        R.events.forEach((e: SF.RaceEvent, n: number) => {
          if (e.type === 'swapshort' && e.car === i) e.undone = !told.includes(n);
        });
        return true;
      }
      const after = lateNow();
      if (EN.late === 'stop' && !(limitOf(c) > 0)) {
        c.swapLaps = c.swapLaps
          .filter((n: number) => !before.lost.includes(n) || after.lost.includes(n))
          .concat(after.lost.filter((n: number) => !before.lost.includes(n) && !c.swapLaps.includes(n)))
          .sort((a: number, b: number) => a - b);
        c.swapLost = c.swapLaps.length;
      }
      if (after.n !== before.n && EN.penalty) {
        const given = R.events.reduce(
            (n: number, e: SF.RaceEvent) => (e.type === 'swaplate' && e.car === i ? n + (Number(e.points) || 0) : n),
            0
          ),
          was = c.lateMoved || 0, // (what earlier corrections gave or took back)
          diff = Math.max(-(given + was), EN.penalty * (after.n - before.n));
        if (diff && swapPoints(i, diff, 'swaplate')) c.lateMoved = was + diff;
      }
      if (R.endedBy === 'Stopped') return true;
      const el = c.done && c.laps.length ? c.total : R.endAt - R.t0,
        now = En.short(EN, c.en, c.roster, el, c.laps.length, EN.unit === 'distance' ? enLen(c) * c.laps.length : 0),
        told = R.events.filter((e: SF.RaceEvent) => e.type === 'swapshort' && e.car === i && !e.undone);
      told.forEach((e: SF.RaceEvent) => {
        if (now.some((x: { id: string }) => x.id === e.driver)) return;
        e.undone = true;
        if (e.points) swapPoints(i, -(e.points as number), 'swap');
      });
      now.forEach((x: { id: string; ms: number; laps: number; m: number }) => {
        if (!told.some((e: SF.RaceEvent) => e.driver === x.id)) enShort(i, x, R.endAt, true);
      });
      return true;
    };
    // What a screen needs to show of the swaps of car i: the look at the stint ({ state, left, why, allowed, ... }), who is at the wheel and next, and the totals and stints. Null for a car that does not swap.
    R.enLook = (i: number, t: number) => {
      const c = R.cars[i];
      if (!EN || !c || !c.en) return null;
      const el = R.status === 'ready' ? 0 : enClock(t),
        laps = c.laps.length,
        m = enOdo(c, t),
        from = enFrom(c),
        standing = from !== null && R.status === 'running' ? Math.max(0, EN.seconds * 1000 - (t - from)) : null; // (standing: how long the car has to stand still for a swap by the sensor)
      return {
        ...En.look(EN, c.en, el, laps, m),
        dist: m,
        driver: c.driverId,
        next: c.en.nextId,
        picked: c.en.picked,
        swaps: c.en.swaps,
        choices: En.choices(EN, c.en, c.roster, enBusy(i), el, laps, m),
        totals: En.totals(c.en, c.roster, el, laps, m),
        stints: En.stints(c.en, el, laps, m),
        lost: !!c.en.lost,
        lostLaps: c.swapLost || 0,
        standLeft: standing
      };
    };

    R.cars.forEach((c: SF.Car) => {
      if (c.en && c.driverId !== c.en.d) enWheel(c, c.en.d);
    }); // (a team that has no starting driver, or one who is not of the roster, starts with the first of the roster)

    // ---- special penalties (Drivethrough, Stop-and-Go) ----
    // A penalty is served by stopping on the sensor: a Drivethrough once the pit stop starts (the pit hold time), a Stop-and-Go once the car has stood still for its seconds.
    // out: the car leaves the pit lane now (a drive-through on a device is served by the whole pass, review DP1)
    function serveCheck(i: number, t: number, out = false) {
      const c = R.cars[i];
      if (c.blockAt === null || !c.pending.length) return;
      if (heldPits) {
        if (!c.pit || !c.pitHold) return;
        holdPenalty(c);
        while (c.pending.length) {
          const p = c.pending[0],
            ms = p.kind === 'stopgo' ? p.seconds * 1000 : 0,
            at = c.pit.start + PH.seconds * 1000 + (c.pit.penaltyMs || 0) + ms;
          if (t < at) break;
          c.pending.shift();
          c.pit.penaltyMs = (c.pit.penaltyMs || 0) + ms;
          c.served.push({ ...p, servedAt: at });
          c.servedNow = true;
          log('served', i, at, { name: p.name });
        }
        return;
      }
      // (race systems DP8) on a device a drive-through is served by the pass of the pit lane itself: at the pit exit, so oXigen keeps its
      // pit-lane speed limited for the whole pass (review DP1)
      const p = c.pending[0];
      if (p.kind === 'drivethrough' && cfg.deviceLaps && cfg.pr) {
        if (!out) return;
      } else {
        const need = p.kind === 'drivethrough' ? F.pitHold : p.seconds * 1000,
          // (review DP3) where the device holds the pit work a stop-go is served by standing still: from the standstill, or when its hold ends
          from = p.kind === 'stopgo' ? Pr()?.stopGoFrom(R, c) : undefined;
        if (from === undefined || from === null) {
          if (from === null || t - c.blockAt < need) return;
        } else {
          const h = c.holds && c.holds.stopgo;
          if (t < (h && Number.isFinite(h.until) ? (h.until as number) : from + need)) return;
        }
      }
      c.pending.shift();
      c.served.push({ ...p, servedAt: t });
      c.servedNow = true;
      log('served', i, t, { name: p.name });
    }
    // A named special penalty can either retain the legacy point-cost pit behaviour or
    // give points plus an immediate time, scoring-lap or mandatory-pit consequence.
    R.assign = (i: number, typeIndex: number, t: number) => {
      const c = R.cars[i],
        ty = P.types[typeIndex];
      const legacy = ty && (ty.legacy === true || ty.effect === undefined);
      if (
        !P.on ||
        !systemOn('penalty') ||
        !c ||
        !ty ||
        c.dq ||
        (R.status !== 'running' && R.status !== 'paused') ||
        (legacy && c.points < ty.cost)
      )
        return false;
      if (legacy) {
        if (ty.cost) R.addPoints(i, -ty.cost, t);
        c.pending.push({
          name: ty.name,
          kind: ty.kind,
          seconds: ty.seconds,
          extra: ty.extra,
          unserved: ty.unserved,
          at: t,
          // (race systems DP8) on a device a drive-through is served by a pass of the pit lane within the rules' laps, else a stop-go
          ...(ty.kind === 'drivethrough' && cfg.pr && cfg.pr.device && (type === 'race' || type === 'timed')
            ? { dueLap: c.laps.length + cfg.pr.dt.laps }
            : {})
        });
      } else {
        if (ty.points) R.addPoints(i, ty.points, t, 'special');
        if (ty.effect === 'time' && ty.amount) c.extraMs = (c.extraMs || 0) + ty.amount * 1000;
        if (ty.effect === 'laps' && ty.amount) c.specialLaps = (c.specialLaps || 0) + Math.round(ty.amount);
        // (SlotForge Grid, O7) slow to pct for amount laps: served on the track (car control holds the car, carcontrol.ts 'penalty')
        if (ty.effect === 'slow' && ty.amount)
          c.slowPen = { pct: Number(ty.pct) || 80, until: c.laps.length + Math.max(1, Math.round(ty.amount)), name: ty.name };
        // (penaltyrules.ts penaltyOn) a slow-down where the device cannot slow a car while it drives
        if (ty.effect === 'drive') Pr()?.driveThrough(R, i, t, ty.name, 'slow');
        if (ty.effect === 'pit' && ty.amount)
          c.pending.push({
            name: ty.name,
            kind: 'stopgo',
            seconds: ty.amount,
            extra: 0,
            unserved: 0,
            mandatory: true,
            at: t,
            ...(c.done ? { afterFinish: true } : {})
          });
      }
      if (heldPits) holdPenalty(c);
      log('assigned', i, t, { name: ty.name, points: legacy ? 0 : ty.points, effect: ty.effect, amount: ty.amount });
      return true;
    };

    // ---- Damage System (see damage.js) ----
    // A car collects damage points: the Race Director gives them (a hit, an incident of the Damage System) or a deslot does (a lap that is slower than the deslot time of the track). The highest level they
    // have reached says how long the car must stand still on the sensor in the pits; that repairs the damage (the points go back to 0), or retires or disqualifies the car. A level can have a deadline in laps:
    // a car that is not in the pits by then gets penalty points for every lap. A car that leaves the pits before the repair is done gets points too, and the damage stays.
    R.damage = DM;
    const dmgLevel = (c: SF.Car) => (DM ? Dm.levelOf(DM, c.dmg) : null);
    // when the other work of this stop is done (for a repair "one after the other"): the pit stop has started, the tank is full, and a driver swap by the sensor is made
    function otherDoneAt(c: any) {
      // any: a car in a stop: its blockAt is set
      let at = c.pit ? Math.max(c.blockAt, c.pit.start) : c.blockAt + F.pitHold;
      if (c.pit && F.on && pitJob(c, 'fuel')) {
        const rate = c.pit.rate ?? F.rate,
          tank = c.pit.tank ?? F.tank;
        if (rate > 0) at = Math.max(at, Math.min(c.pit.fuelEnd ?? Infinity, c.pit.start + (Math.max(0, tank - c.pit.fuel0) / rate) * 1000)); // (FF3: or when the refuelling was ended)
      }
      if (c.en && EN && EN.confirm !== 'button') {
        if (c.enSwapAt === c.blockAt) at = Math.max(at, c.enSwapDoneAt ?? at);
        else {
          const l = En.look(EN, c.en, enClock(c.blockAt), c.laps.length, enOdo(c, c.blockAt));
          if (l.due || (EN.mode === 'free' && l.allowed)) at = Math.max(at, c.blockAt + EN.seconds * 1000);
        }
      }
      return at;
    }
    // the failure of car c that asks something of the stop (null: it has none): its rules from the system (failures.js)
    const flJob = (c: SF.Car) => (FL && c.fail ? FL.list[c.fail.k] || null : null);
    // the moment the repair of the car on the sensor is done (null: nothing to repair). The damage and a failure are worked on at the same time: the longest of the two counts
    function repairAt(c: SF.Car) {
      if (!pitJob(c, 'damage')) return null;
      const lv = dmgLevel(c),
        fj = flJob(c);
      if (heldPits && c.pit && c.pit.work && (lv || fj) && !c.dmgOut && !c.failOut) return c.pit.start + (c.pit.work.repair ?? Infinity);
      return (lv || fj) && c.blockAt !== null && !c.dmgOut && !c.failOut
        ? Dm.doneAt(
            DM,
            { ms: Math.round(Math.max(lv ? lv.ms : 0, fj ? fj.ms : 0) * (c.scf || 1)) },
            c.blockAt,
            DM.stop === 'add' ? otherDoneAt(c) : undefined
          )
        : null;
    }
    // the car stands in the pits and the time has come: repair it, or retire or disqualify it
    function repairCheck(i: number, t: number) {
      const c = R.cars[i];
      if (!DM || c.blockAt === null || !c.pit || c.dmgOut || c.failOut || c.repairedAt === c.blockAt) return; // (a stop that has not started as a pit stop yet repairs nothing; one stop repairs once)
      const lv = dmgLevel(c),
        fj = flJob(c),
        at = repairAt(c);
      if ((!lv && !fj) || at === null || t < at) return;
      let blocked = false;
      const ms = Math.max(0, Math.round(at - c.blockAt)); // (whole milliseconds: the clock times leave a float error, 300.0000000000002)
      if (lv) {
        const info = { name: lv.name, points: c.dmg, level: Dm.levelAt(DM, c.dmg), ms };
        if (lv.action === 'repair' && R.resourceCost && !R.resourceCost(c, 'damage', t)) {
          blocked = true;
        } else if (lv.action === 'repair') {
          c.repairs.push({ at: c.blockAt, ms: info.ms, name: lv.name, points: c.dmg });
          c.repairMs += info.ms;
          c.dmg = 0;
          c.dmgLvl = -1;
          c.dmgCap = null;
          c.dmgDue = null;
          log('repaired', i, t, info);
        } else {
          c.repairs.push({ at: c.blockAt, ms: info.ms, name: lv.name, points: c.dmg, out: lv.action });
          c.repairMs += info.ms;
          c.dmgOut = lv.action;
          c.dmgWas = { done: c.done, retired: c.retired };
          if (lv.action === 'dq') {
            c.dq = true;
            c.dqWasDone = c.done;
            c.dqWasRetired = c.retired;
          }
          c.done = true;
          c.retired = true;
          log('damageout', i, t, { ...info, how: lv.action });
          checkEnd(t);
        }
      }
      if (fj?.action === 'repair' && R.resourceCost && !R.resourceCost(c, 'failure', t)) blocked = true;
      else if (fj) flRepair(c, i, t, fj, ms);
      if (!blocked) c.repairedAt = c.blockAt; // (a failure is cleared, or it ends the car, in the same stop as the damage)
    }
    // the damage points of a deslot: the Damage System's, × the wet factor while Wet (race systems rework WT2: halves add up to whole points)
    // (race systems) the one place a deslot's cost is worked out. The damage points: the Damage System's for its time off the slot (DP2,
    // damage.ts deslotCost) × the wet factor while Wet (WT2, 0.5) × the rookie factor of a protected Kid or Rookie (BC3, 0.5): a wet rookie
    // deslot costs a quarter, and the halves and quarters add up to whole points on the car (weathergrip.ts carry). The free deslot limit of
    // the penalties (DP6, penaltyrules.ts): the base × the wet factor (1.5) + the rookie's more free (2). Each factor is applied here once
    R.deslotRules = (i: number) => {
      const c = R.cars[i],
        wet = R.wetFactors!(),
        rk = c && Rk() ? Rk()!.factors(c, cfg.rookie) : { deslotPoints: 1, freeDeslots: 0 };
      return { points: wet.points * rk.deslotPoints, freeX: wet.free, freePlus: rk.freeDeslots };
    };
    function deslotPoints(c: SF.Car, entry: SF.LedgerEntry) {
      const n = Dm.deslotCost(DM, entry),
        f = R.deslotRules!(R.cars.indexOf(c)).points;
      return !(n > 0) || f === 1 ? n : WG().carry(c, n * f);
    }
    // after every lap: the automatic damage points of a deslot, and the penalty points of a car that is late for the pits
    function damageLap(c: SF.Car, i: number, t: number, deslot: SF.LedgerEntry | null) {
      if (!systemOn('damage')) return;
      if (c.dmgOut || c.failOut || c.done) return;
      const dn = deslot ? deslotPoints(c, deslot) : 0;
      if (dn > 0) R.addDamage(i, dn, t, 'deslot'); // (an estimated deslot of the ledger: a slow lap)
      if (c.dmg > 0 && c.dmgDue !== null && c.laps.length > c.dmgDue) {
        const lv = dmgLevel(c),
          added = DM.latePoints > 0 && R.addPoints(i, DM.latePoints, t, 'damagelate'); // (no points, or no penalty system: nothing is added)
        log('damagelate', i, t, { name: lv ? lv.name : '', points: added ? DM.latePoints : 0, lap: c.laps.length, due: c.dmgDue });
      }
      if (c.fail && c.fail.due !== null && c.laps.length > c.fail.due) {
        // a failure that is not repaired by its deadline costs penalty points for every lap, like a level
        const added = DM.latePoints > 0 && R.addPoints(i, DM.latePoints, t, 'failurelate');
        log('failurelate', i, t, { name: c.fail.name, points: added ? DM.latePoints : 0, lap: c.laps.length, due: c.fail.due });
      }
    }
    // (SlotForge Grid) the device saw car i leave the slot (oXigen "car on track"): a deslot in the incident ledger (with a contact when another
    // car left the slot within 0.6 s, logged as 'contact'), and the deslot points of the Damage System, as a slow lap gives them without such a
    // device. Gives whether the damage changed
    R.deslot = (i: number, t: number) => {
      const c = R.cars[i];
      if (R.status !== 'running' || !c || c.done) return false;
      // (review QA1) a car off the slot in the pit lane is no deslot: no contact, no automatic Safety Car, no points, nothing in the ledger
      if (c.blockAt !== null || IL().inPitSince(c) !== null) return false;
      const got = IL().deslotOff(R.cars, i, t);
      if (!got) return false;
      for (const j of got.contacts) log('contact', i, t, { with: j, lap: got.entry.lap + 1 });
      fire('deslot', i, t, got.entry);
      Pr()?.deslot(R, i, t); // (race systems DP6, DP7: the deslot limit and the repeat offender)
      if (DM && systemOn('damage') && DM.contactPoints > 0) for (const j of got.contacts) R.contactCall(i, j, t); // (DP3: the contact card)
      if (!DM || !systemOn('damage') || c.dmgOut || c.failOut || c.blockAt !== null) return false;
      const n = deslotPoints(c, got.entry);
      return n > 0 ? R.addDamage(i, n, t, 'deslot') : false;
    };
    R.slowLap = (i: number, k: number, t: number) => {
      const c = R.cars[i];
      if (!c || !c.doubtLaps || !(k in c.doubtLaps)) return false;
      const over = c.doubtLaps[k];
      delete c.doubtLaps[k];
      if ((R.status !== 'running' && R.status !== 'paused') || c.done) return false;
      const entry = IL().estimate(c, t, { how: 'lap', lap: k, ms: over });
      fire('deslot', i, t, entry);
      Pr()?.deslot(R, i, t);
      if (DM && systemOn('damage') && !c.dmgOut && !c.failOut) {
        const n = deslotPoints(c, entry);
        if (n > 0) R.addDamage(i, n, t, 'deslot');
      }
      return true;
    };
    // (race systems) the device saw car i back on the slot: its time off is known (a pause is not part of it)
    R.deslotEnd = (i: number, t: number) => {
      const c = R.cars[i];
      if (!c || !['running', 'paused', 'finished'].includes(R.status) || !Number.isFinite(t)) return false;
      const end = R.status === 'paused' ? Math.min(t, R.pausedAt) : R.status === 'finished' ? Math.min(t, R.endAt) : t;
      const x = IL().deslotOn(c, end);
      if (!x) return false;
      // (race systems DP3) a contact card keeps the time off of its cars, for the screens that have no ledger (the Race Director page)
      for (const k of R.calls)
        if (k.open && k.contact && (k.car === i || k.contact.with === i) && Math.abs(x.at - k.t) <= IL().CONTACT_MS + 50)
          k.contact.off = { ...(k.contact.off || {}), [i]: x.ms as number };
      // (race systems DP2) graded by the time off the slot: the cost is known now that the car is back
      if (DM && Dm.graded(DM) && systemOn('damage') && !c.done && !c.dmgOut && !c.failOut && c.blockAt === null) {
        const n = deslotPoints(c, x);
        if (n > 0) R.addDamage(i, n, end, 'deslot');
      }
      return true;
    };
    // (race systems) the end of a moment the race clock still counts: in a pause the moment it paused, after the race its end
    const ledgerEnd = (t: number) => (R.status === 'paused' ? Math.min(t, R.pausedAt) : R.status === 'finished' ? Math.min(t, R.endAt) : t);
    // (race systems) car i drove into (true) or out of (false) the pit lane, as the device reports it: a pit-lane pass in the ledger
    R.ledgerPit = (i: number, inPit: boolean, t: number) => {
      const c = R.cars[i];
      if (!c || !['running', 'paused', 'finished'].includes(R.status) || !Number.isFinite(t)) return false;
      if (inPit && (R.status !== 'running' || c.done)) return false;
      return !!IL().pit(c, inPit, inPit ? t : ledgerEnd(t));
    };
    // (race systems) car i stands still in the pit lane (true: oXigen the trigger at 0 or held at 0 %, Carrera the pit bit) or moves again
    R.ledgerStand = (i: number, on: boolean, t: number) => {
      const c = R.cars[i];
      if (!c || !['running', 'paused', 'finished'].includes(R.status) || !Number.isFinite(t)) return false;
      if (on && (R.status !== 'running' || c.done || IL().inPitSince(c) === null)) return false;
      const got = !!IL().stand(c, on, on ? t : ledgerEnd(t));
      if (got && on && R.status === 'running') {
        pitCheck(i, t); // (Service Stop: the stop starts when the car stands still in the pit lane)
        enEval(i, t); // (BC5: a swap that is due starts its hold now)
      }
      return got;
    };
    // (race systems, Carrera Check Lanes) car i closed a sector (IncidentLedger.sectorCheck): a sector over 3 × its best is an estimated deslot,
    // unless the car was in the pit lane in it. A sector that closed the car's lap belongs to that lap: it is no longer clean, and its best lap
    // and pace are made again without it. Gives whether the ledger changed
    R.ledgerSector = (i: number, t: number, chk: SF.LedgerSectorCheck | null) => {
      const got = ledgerSector(i, t, chk);
      if (chk && R.status === 'running') CO().sector(R, i, t); // (review DP2: a pass of this car under yellow waited for this sector)
      return got;
    };
    function ledgerSector(i: number, t: number, chk: SF.LedgerSectorCheck | null) {
      const c = R.cars[i];
      if (!chk || !c || R.status !== 'running' || c.done || chk.best === null) return false;
      IL().ensure(c, 'sector');
      if (!chk.slow) return false;
      const from = t - chk.ms;
      if (
        c.blockAt !== null ||
        IL()
          .pitPasses(c)
          .some(x => x.at <= t && (x.open || x.at + (x.ms || 0) >= from))
      )
        return false;
      const lap = chk.closed ? c.laps.length - 1 : c.laps.length;
      if (lap < 0) return false;
      const entry = IL().estimate(c, t, { how: 'sector', lap, ms: chk.ms - chk.best, sector: chk.sector });
      fire('deslot', i, t, entry);
      Pr()?.deslot(R, i, t); // (race systems DP6, DP7: the deslot limit and the repeat offender)
      if (chk.closed) {
        ensurePaceEligibility(c);
        if (c.paceEligibility![lap]) c.paceEligibility![lap] = { ps: false, tw: false };
        rebest(c);
        rebuildPace(c);
      }
      const sn = DM && systemOn('damage') && !c.dmgOut && !c.failOut ? deslotPoints(c, entry) : 0;
      if (sn > 0) R.addDamage(i, sn, t, 'deslot');
      return true;
    }
    // (race systems) the incident ledger of car i, with the questions a race system asks (IncidentLedger.view)
    R.ledgerOf = (i: number) => IL().view(R.cars[i]);
    // Adds (or with a negative n takes back) damage points to car i. A hit is made more or less by the damage factor of the car (a fragile car); points that are taken back are not. A level that is reached for
    // the first time is logged, and its deadline is worked out. Gives true when the damage changed.
    R.addDamage = (i: number, n: number, t: number, why?: string) => {
      if (!systemOn('damage')) return false;
      const c = R.cars[i];
      if (
        !DM ||
        !c ||
        !['running', 'paused'].includes(R.status) ||
        !Number.isFinite(n) ||
        n === 0 ||
        (c.done && !c.dmgOut) ||
        (c.dq && !c.dmgOut) ||
        (c.dmgOut && n > 0)
      )
        return false; // (a car that damage put out takes no more damage; only a hit that is taken back can bring it back)
      const pts = Dm.scale(n, c.damageFactor);
      if (!pts) return false;
      const before = c.dmg;
      c.dmg = Math.max(0, c.dmg + pts);
      if (c.dmg === before) return false;
      const delta = c.dmg - before,
        k = Dm.levelAt(DM, c.dmg),
        was = c.dmgLvl,
        lv = k >= 0 ? DM.levels[k] : null;
      if (delta > 0) c.dmgTotal += delta;
      log('damage', i, t, { delta, points: c.dmg, level: k, name: lv ? lv.name : '', ...(why ? { why } : {}) });
      c.dmgLvl = k;
      c.dmgCap = Dm.capOf(DM, k); // (race systems DP4: the level's top speed and brake, car control reads it)
      if (k > was && lv) {
        c.dmgDue = Dm.dueLap(c.dmgDue, c.laps.length, lv);
        log('damagelevel', i, t, {
          level: k,
          name: lv.name,
          points: c.dmg,
          urgent: lv.urgent,
          action: lv.action,
          seconds: lv.seconds,
          within: lv.within
        });
      } else if (k < 0) c.dmgDue = null;
      if (c.dmgOut && (!lv || lv.action === 'repair') && R.status !== 'finished') {
        // a mistaken hit can still be taken back: the car that damage put out is in the race again
        if (c.dmgOut === 'dq') c.dq = false;
        c.done = !!(c.dmgWas && c.dmgWas.done);
        c.retired = !!(c.dmgWas && c.dmgWas.retired);
        c.dmgOut = '';
        c.repairedAt = null;
        log('reinstated', i, t, { by: 'damage' });
      }
      return true;
    };
    // What a screen needs to know of the damage of car i: the points, the level and what it asks, the laps left to the deadline (negative: late), and while the car stands on the sensor how long the repair still takes.
    R.damageNoteOf = (i: number) => (DM && R.cars[i] ? Dm.noteOf(R.cars[i], R.events, i) : ''); // what the damage did to car i in this race, in words (empty when nothing)
    R.damageOf = (i: number, t: number) => {
      const c = R.cars[i];
      if (!DM || !c) return null;
      const lv = dmgLevel(c),
        at = repairAt(c),
        te = R.status === 'paused' ? R.pausedAt : R.status === 'finished' ? R.endAt : t;
      const pitAt = c.blockAt !== null && !c.pit ? c.blockAt + F.pitHold : null; // (the stop only starts as a pit stop after the pit hold time)
      const ready = at === null ? null : Math.max(at, pitAt ?? at);
      return {
        points: c.dmg,
        total: c.dmgTotal,
        level: c.dmgLvl,
        name: lv ? lv.name : '',
        urgent: !!(lv && lv.urgent),
        action: lv ? lv.action : '',
        seconds: lv ? lv.seconds : 0,
        within: lv ? lv.within : 0,
        tone: Dm.toneOf(lv, c.dmg),
        lapsLeft: c.dmgDue !== null && c.dmg > 0 ? c.dmgDue - c.laps.length : null,
        standLeft: ready !== null && c.repairedAt !== c.blockAt && R.status === 'running' ? Math.max(0, ready - te) : null,
        out: c.dmgOut,
        repairs: c.repairs.length,
        repairMs: c.repairMs
      };
    };

    // ---- Car Failures (see failures.js) ----
    // Every car is rolled when the race starts: which failures it will get (a chance for each, times the Failure factor of the slot car) and at which lap (or time) they come. A failure borrows the rules of a level
    // (pit whenever you can or as fast as you can, a deadline in laps, repair / retire / disqualify) and has its own seconds to stand still. It adds no damage points. The car is repaired by the stop in the pits,
    // together with its damage (the longest job counts). A failure that is not repaired by its deadline costs the penalty points of the system for every lap, like a level.
    R.failures = FL;
    // ---- Random flags (1.59.0) ----
    R.randomFlags = RNC; // the settings (or null: this race has no random flags)
    R.rndSoon = false; // a random flag is about to come (the warning): the Race Flag widget flashes, and the call is said
    R.rndInfo = () =>
      RN && RN.plan
        ? { unit: RN.unit, plan: RN.plan.map((p: { at: number; len: number }) => ({ ...p })), next: RN.i, up: RN.up ? { ...RN.up } : null }
        : null; // (for the tests: the plan is not shown on the screens)
    function rnRoll() {
      if (!RN || RN.plan) return;
      const r = Sc.roll(RNC, { laps: type === 'race' ? lapLimit : 0, ms: timeLimit }, rnRnd);
      RN.unit = r.unit;
      RN.plan = r.plan;
    }
    // where the race is now, in the unit of the plan: the laps of the leader and the part of his lap (from the time since his last crossing, by what his last laps took), or the milliseconds of the race clock
    function rnPos(t: number) {
      if (RN!.unit !== 'laps') return { pos: t - R.t0, lap: 0 };
      let lead = null as SF.Car | null;
      R.cars.forEach((c: SF.Car) => {
        if (!lead || c.laps.length > lead.laps.length) lead = c;
      });
      if (!lead) return { pos: 0, lap: 0 };
      const last = lead.laps.slice(-3),
        lap = last.length ? last.reduce((a: number, b: number) => a + b, 0) / last.length : 0;
      return { pos: lead.laps.length + (lap > 0 ? Math.min(0.999, Math.max(0, (t - lead.last) / lap)) : 0), lap };
    }
    function rnEnd(t: number, how: string) {
      log('randomend', -1, t, { n: RN!.up!.n, by: how });
      RN!.up = null;
      RN!.lastEnd = t - R.t0;
      clearRandomPitExit(t);
    }
    function rnCheck(t: number) {
      if (!systemOn('safetycar')) {
        R.rndSoon = false;
        return;
      }
      if (!RN || !RN.plan || R.status !== 'running') {
        R.rndSoon = !!(RN && RN.soon && R.status === 'paused');
        return;
      }
      const el = t - R.t0;
      if (RN.up) {
        if (!(R.flag === 'yellow' && R.yellowAt !== null && R.yellowAt - R.t0 === RN.up.yEl))
          rnEnd(t, 'hand'); // lifted by hand (or another flag went up): the plan is done with it
        else if (RN.up.liftAt !== null && el >= RN.up.liftAt) {
          R.flag = '';
          R.yellowAt = null;
          scReset(); // (review FS6: "Only a yellow" was for this flag)
          log('raceflag', -1, t, { flag: '', by: 'random' });
          scEdge(t);
          rnEnd(t, 'time');
        }
      }
      if (
        RN.up ||
        RN.i >= RN.plan.length ||
        R.timeUp ||
        (timeLimit > 0 && el >= timeLimit) ||
        R.cars.some((c: SF.Car) => c.done && !c.retired && !c.dq)
      ) {
        // (2.4.0 review: a car that took the flag; a retired or disqualified car is done too, and must not cancel the planned flags)
        RN.soon = false;
        R.rndSoon = false;
        return;
      } // (no new flag once the time is up, or a car has finished)
      const nx = RN.plan[RN.i],
        at = rnPos(t),
        toGo = nx.at - at.pos; // (toGo in laps, or in ms)
      if (toGo <= 0) {
        // its moment has come: it waits while any flag is up, and until the gap since the last flag has gone by
        if (R.flag === '' && el - RN.lastEnd >= RNC.gap) {
          R.flag = 'yellow';
          R.yellowAt = t;
          scReset(); // (review FS6: a new random flag is the Safety Car, whatever the last one became)
          log('raceflag', -1, t, { flag: 'yellow', by: 'random' });
          scEdge(t);
          RN.up = { yEl: el, liftAt: RNC.end === 'timer' ? el + nx.len : null, n: RN.i + 1, ...(RNC.note ? { note: RNC.note } : {}) };
          if (randomPitExit())
            R.cars.forEach((c: SF.Car) => {
              if (c.blockAt !== null) c.rndPitExit = true;
            });
          log('randomflag', -1, t, {
            n: RN.i + 1,
            of: RN.plan.length,
            len: RNC.end === 'timer' ? nx.len : null,
            ...(RNC.note ? { note: RNC.note } : {})
          });
          RN.i++;
          RN.soon = false;
          R.rndSoon = false;
          return;
        }
      }
      const ms = RN.unit === 'laps' ? (at.lap > 0 ? toGo * at.lap : Infinity) : toGo;
      RN.soon = RNC.warn > 0 && ms <= RNC.warn;
      if (RN.soon && RN.warnedFor !== RN.i) {
        RN.warnedFor = RN.i;
        log('randomsoon', -1, t, { n: RN.i + 1 });
      }
      R.rndSoon = RN.soon;
    }
    function flRoll() {
      if (!FL) return;
      R.cars.forEach((c: SF.Car) => {
        // (race systems rework FF6) with a chance that grows with abuse nothing is rolled at the start: each lap rolls (flLap)
        if (!c.flPlan)
          c.flPlan =
            FL.chance === 'abuse' ? [] : Fl.roll(FL, { laps: limitOf(c), ms: limitOf(c) > 0 ? 0 : timeLimit }, c.failureFactor, flRnd);
      });
    }
    // (race systems rework FF5–FF7) after a lap that counted: a warned failure strikes; an engine failure of a system whose retiring cars stop
    // where they are retires the car; the dice of a chance that grows with abuse (failureacts.ts lapRoll); the warning lap before a failure
    const devF = DF().of(cfg.device),
      noLimp = devF.laps && !devF.minSpeed;
    function flLap(c: SF.Car, i: number, t: number, lapMs: number) {
      if (!FL || !systemOn('damage') || R.status !== 'running' || c.done || c.dq || c.dmgOut || c.failOut) return;
      const fj = flJob(c);
      // (review WT3) a device that cannot make a car drive itself (Carrera, Scalextric Pro): no limping to the pit lane, the car is retired
      // where it is (and held there where the device can stop a car), as option B
      if (c.fail && fj && FA().stopsNow(c, fj, noLimp ? 'stop' : FL.retire)) {
        flRetire(c, i, t, fj);
        return;
      }
      if (c.fail || c.blockAt !== null) return;
      const w = c.failWarn;
      // (review WT6) the laps that count (a lap of a refused swap does not): the lap after the warning it strikes, and the plan's entry it
      // came from is used up, so it cannot strike a second time
      if (w && c.laps.length - (c.swapLost || 0) > w.lap) {
        if (c.flPlan && c.flPlan.length && c.flPlan[0].k === w.k) c.flPlan.shift();
        flStart(c, i, t, w.k); // (the lap after the warning: it strikes)
        return;
      }
      if (w) return;
      const k = FA().lapRoll(c, FL, {
        laps: c.laps.length - (c.swapLost || 0),
        limit: limitOf(c),
        elapsed: R.elapsed(t),
        timeMs: limitOf(c) > 0 ? 0 : timeLimit,
        lapMs,
        factor: c.failureFactor,
        had: c.flHad || [],
        count: c.failN || 0,
        rnd: flRnd
      });
      if (k >= 0) {
        if (FL.warn) flWarn(c, i, t, k);
        else flStart(c, i, t, k);
        return;
      }
      // (FF7, a chance that is fixed) the warning lap before the next failure of the start's plan
      const nx = FL.warn && c.flPlan && c.flPlan.length ? c.flPlan[0] : null;
      if (nx && (limitOf(c) > 0 ? c.laps.length - (c.swapLost || 0) >= nx.at - 1 : R.elapsed(t) + lapMs >= nx.at)) flWarn(c, i, t, nx.k);
    }
    function flWarn(c: SF.Car, i: number, t: number, k: number) {
      const f = FL.list[k];
      if (!f) return;
      c.failWarn = { k, lap: c.laps.length - (c.swapLost || 0) }; // (the laps that count, review WT6)
      log('failurewarn', i, t, { name: f.name, lap: c.laps.length });
    }
    // (FF5 option B) the car stops where it is: retired at once, as the stop in the pits would have done
    function flRetire(c: SF.Car, i: number, t: number, fj: SF.FailRule) {
      const rec = { at: t, ms: 0, name: fj.name, lap: c.fail!.lap };
      c.fail = null;
      c.failWarn = null;
      c.failures!.push({ ...rec, out: fj.action });
      c.failOut = fj.action;
      c.failWas = { done: c.done, retired: c.retired };
      if (fj.action === 'dq') {
        c.dq = true;
        c.dqWasDone = c.done;
        c.dqWasRetired = c.retired;
      }
      c.done = true;
      c.retired = true;
      log('failureout', i, t, { name: fj.name, ms: 0, how: fj.action, where: 'track' });
      checkEnd(t);
    }
    // the next failure of the car starts when its lap (or time) has come; not while the car stands in the pits, not while it has a failure already, and not for a car that is out
    function flCheck(c: SF.Car, i: number, t: number) {
      if (!systemOn('damage')) return;
      if (
        !FL ||
        R.status !== 'running' ||
        !c.flPlan ||
        !c.flPlan.length ||
        c.fail ||
        c.done ||
        c.dq ||
        c.dmgOut ||
        c.failOut ||
        c.blockAt !== null
      )
        return;
      const nx = c.flPlan[0];
      if (limitOf(c) > 0 ? c.laps.length - (c.swapLost || 0) < nx.at : !(R.elapsed(t) >= nx.at)) return;
      c.flPlan.shift();
      flStart(c, i, t, nx.k);
    }
    function flStart(c: SF.Car, i: number, t: number, k: number, by?: string) {
      if (!systemOn('damage')) return;
      const f = FL.list[k];
      if (!f) return;
      // (race systems rework FF5) what the failure does to the car, and how a car it retires leaves the track
      c.fail = {
        k,
        name: f.name,
        lap: c.laps.length,
        due: Dm.dueLap(null, c.laps.length, f),
        does: Fl.doesOf(f),
        ...(Number.isFinite(f.pct) ? { pct: f.pct } : {}),
        ...(FL.retire ? { retire: FL.retire } : {})
      };
      c.failWarn = null;
      (c.flHad || (c.flHad = [])).push(k);
      c.failN = (c.failN || 0) + 1;
      log('failure', i, t, {
        name: f.name,
        does: c.fail.does,
        level: f.level,
        lap: c.laps.length,
        seconds: f.seconds,
        urgent: f.urgent,
        within: f.within,
        action: f.action,
        due: c.fail.due,
        ...(by ? { by } : {})
      });
    }
    // the stop has done its time: the failure is cleared, or it ends the car (retire or disqualify), as the level it borrows its rules from says
    function flRepair(c: any, i: number, t: number, fj: SF.FailRule, ms: number) {
      // any: a car under Car Failures: its failure fields (optional on SF.Car) are all set
      const rec = { at: c.blockAt, ms, name: fj.name, lap: c.fail.lap };
      c.failMs += ms;
      c.fail = null;
      if (fj.action === 'repair') {
        c.failures.push(rec);
        log('failurerepaired', i, t, { name: fj.name, ms });
        return;
      }
      c.failures.push({ ...rec, out: fj.action });
      if (!c.dmgOut) {
        // (a car that the damage put out in this same stop is out already)
        c.failOut = fj.action;
        c.failWas = { done: c.done, retired: c.retired };
        if (fj.action === 'dq') {
          c.dq = true;
          c.dqWasDone = c.done;
          c.dqWasRetired = c.retired;
        }
        c.done = true;
        c.retired = true;
      }
      log('failureout', i, t, { name: fj.name, ms, how: fj.action });
      checkEnd(t);
    }
    // What a screen needs to know of the failure of car i: whether it has one, its name and what it asks, the laps left to the deadline (negative: late), and while the car stands on the sensor how long the repair still takes.
    R.failureOf = (i: number, t: number) => {
      const c = R.cars[i];
      if (!FL || !c) return null;
      const fj = flJob(c),
        at = repairAt(c),
        te = R.status === 'paused' ? R.pausedAt : R.status === 'finished' ? R.endAt : t;
      const pitAt = c.blockAt !== null && !c.pit ? c.blockAt + F.pitHold : null,
        ready = at === null ? null : Math.max(at, pitAt ?? at);
      const lapsLeft = fj && c.fail!.due !== null ? c.fail!.due - c.laps.length : null,
        last = c.failures && c.failures.length ? c.failures[c.failures.length - 1] : null;
      return {
        active: !!fj,
        name: fj ? fj.name : '',
        level: fj ? fj.level : '',
        urgent: !!(fj && fj.urgent),
        action: fj ? fj.action : '',
        seconds: fj ? fj.seconds : 0,
        within: fj ? fj.within : 0,
        lapsLeft,
        standLeft: fj && ready !== null && c.repairedAt !== c.blockAt && R.status === 'running' ? Math.max(0, ready - te) : null,
        tone: Fl.toneOf(fj, lapsLeft !== null && lapsLeft < 0),
        out: c.failOut || '',
        count: c.failN || 0,
        repaired: (c.failures || []).filter(x => !x.out).length,
        last: last ? last.name : ''
      };
    };

    // What the Race Director can do with the failure of car i right now: give it one (it is racing, has no failure and does not stand on the sensor) or clear the one it has (also a failure that put the car out).
    R.failureCan = (i: number) => {
      const c = R.cars[i];
      if (!FL || !c || !['running', 'paused'].includes(R.status)) return { give: false, clear: false };
      return { give: !c.fail && !c.failOut && !c.done && !c.dq && !c.dmgOut && c.blockAt === null, clear: !!c.fail || !!c.failOut };
    };
    // The Race Director gives car i a failure: k is its number in the list of the Damage System, or -1 (or nothing) for one at random (by the chances of the list; all alike when none has a chance).
    // It counts for the car like the ones that were rolled at the start (the limit for a car in a race is for those), and the failures of the plan that are left still come.
    R.giveFailure = (i, k, t) => {
      if (!systemOn('damage')) return false;
      const c = R.cars[i];
      if (!R.failureCan(i).give) return false;
      let n = Number.isInteger(k) && k >= 0 ? k : -1;
      if (n >= FL.list.length) return false;
      if (n < 0) {
        const total = FL.list.reduce((a: number, f: SF.FailRule) => a + f.chance, 0);
        if (total > 0) {
          let r = flRnd() * total;
          n = FL.list.findIndex((f: SF.FailRule) => (r -= f.chance) < 0);
          if (n < 0) n = FL.list.length - 1;
        } else n = Math.min(FL.list.length - 1, Math.floor(flRnd() * FL.list.length));
      }
      flStart(c, i, t, n, 'director');
      return true;
    };
    // The Race Director clears the failure of car i (a mistake, or a car that does not need to stop). A car that a failure put out is back in the race, as a car is when the damage that put it out is taken back.
    R.clearFailure = (i: number, t: number) => {
      const c = R.cars[i];
      if (c && c.failWarn) c.failWarn = null; // (FF7: a warned failure is cleared too)
      if (!R.failureCan(i).clear) return false;
      if (c.fail) {
        const name = c.fail.name;
        c.failures!.push({ at: t, ms: 0, name, lap: c.fail!.lap, cleared: true });
        c.fail = null;
        log('failurecleared', i, t, { name, by: 'director' });
        return true;
      }
      const rec = [...c.failures!].reverse().find(x => x.out),
        was = c.failWas || {};
      const stillDq = !!(P.dq && c.points >= P.dq); // (a car that has too many penalty points is out for that reason)
      if (rec) {
        delete rec.out;
        rec.cleared = true;
      }
      c.failOut = '';
      c.failWas = null;
      if (!stillDq) {
        c.dq = false;
        c.dqPoints = false;
        c.done = !!was.done;
        c.retired = !!was.retired;
        c.repairedAt = null;
      }
      log('failurecleared', i, t, { name: rec ? rec.name : '', by: 'director', out: true });
      if (!stillDq) log('reinstated', i, t, { by: 'failure' });
      return true;
    };
    // (2.5.2) Retire car: the Race Director takes a car that is out (broken, crashed, its driver gone) out of the race. It keeps its laps, is listed as
    // DNF and the race no longer waits for it. Undo, while the race runs, puts it back: its next crossing starts the timing again.
    R.retire = (i: number, t: number) => {
      const c = R.cars[i];
      if (!c || !['running', 'paused'].includes(R.status) || c.done || c.dq || c.retired) return false;
      c.done = true;
      c.retired = true;
      c.retiredBy = 'director';
      c.retiredAt = t;
      log('retired', i, t, { why: 'director', laps: lapsOf(c) });
      checkEnd(t);
      return true;
    };
    R.unretire = (i: number, t: number) => {
      const c = R.cars[i];
      if (!c || !['running', 'paused'].includes(R.status) || c.retiredBy !== 'director' || c.dq) return false;
      c.done = false;
      c.retired = false;
      c.retiredBy = '';
      c.retiredAt = null;
      c.started = false;
      log('reinstated', i, t, { by: 'retire' });
      return true;
    };
    // (2.5.2) the check of the results: a DNF given by the Race Director taken back (the car is classified by its laps), or given again
    R.setDnf = (i: number, on: boolean) => {
      const c = R.cars[i];
      if (!c || R.status !== 'finished' || c.dq) return false;
      if (on) {
        // (review: only the DNF the Race Director gave and took back can be given again here; a DNF of a car that raced on is not made in the check)
        if (c.retired || !c.dnfUndone) return false;
        c.retired = true;
        c.retiredBy = 'director';
        c.retiredAt = c.dnfUndone;
        c.dnfUndone = null;
        c.done = true;
        return true;
      }
      if (c.retiredBy !== 'director') return false;
      c.dnfUndone = c.retiredAt || true;
      c.retired = false;
      c.retiredBy = '';
      c.retiredAt = null;
      return true;
    };
    R.failureNoteOf = (i: number) => (FL && R.cars[i] ? Fl.noteOf(R.cars[i], R.events, i) : ''); // what the failures did to car i in this race, in words (empty when nothing)

    // ---- the end-of-race review: the Race Director corrects the result before it is saved ----
    const rebest = (c: SF.Car) => {
      const g =
        c.ledger && c.ledger.sig
          ? c.laps.filter((_ms: number, n: number) => !(c.bad || [])[n] && !(c.invalid || []).includes(n) && !IL().notClean(c, n))
          : goodLaps(c); // (race systems: a lap the ledger judges not clean is no best lap)
      c.best = g.length ? Math.min(...g) : null;
    };
    R.nullify = (i: number) => {
      const c = R.cars[i];
      if (!c || !c.points) return false;
      const was = c.points;
      c.points = 0;
      c.undoPoints = was;
      log('penalty', i, R.endAt, { delta: -was, points: 0, ms: 0 });
      return true;
    };
    R.restorePoints = (i: number) => {
      const c = R.cars[i];
      if (!c || !c.undoPoints) return false;
      c.points = c.undoPoints;
      c.undoPoints = 0;
      log('penalty', i, R.endAt, { delta: c.points, points: c.points, ms: penaltyMs(P, c.points) });
      return true;
    };
    R.forgive = (i: number, k: number) => {
      const c = R.cars[i];
      if (!c || !c.pending[k]) return false;
      const [p] = c.pending.splice(k, 1);
      log('forgiven', i, R.endAt, { name: p.name });
      return true;
    };
    // The adjustment of one car: how much race time (ms), how many laps and how many championship points are added (a positive number) or taken off (a negative one). It stacks with what was adjusted before.
    // The time cannot go below zero and the laps cannot go below none (a lap that was never driven has no lap time, so only the count changes). Returns true when something changed.
    R.adjust = (i: number, a: SF.RaceAdjustment, t) => {
      const c = R.cars[i];
      if (!c || !a) return false;
      const num = (v: unknown) => {
        const x = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
        return typeof x === 'number' && Number.isFinite(x) ? x : 0;
      }; // (a number, or a text with one in it: it comes from a field; nothing else is an amount)
      const ms = Math.round(num(a.ms)),
        laps = Math.round(num(a.laps)),
        pts = num(a.points);
      const was = [c.adjMs || 0, c.adjLaps || 0, c.adjPoints || 0];
      c.adjMs = Math.max(was[0] + ms, -(c.total + penOf(c)));
      c.adjLaps = Math.max(was[1] + laps, -c.laps.length);
      c.adjPoints = Math.round((was[2] + pts) * 100) / 100;
      const now = [c.adjMs, c.adjLaps, c.adjPoints];
      if (now.every((v, k) => v === was[k])) return false;
      log('adjusted', i, Number.isFinite(t) ? t : R.endAt, { ms: now[0] - was[0], laps: now[1] - was[1], points: now[2] - was[2] }); // (2.4.0: during the race at the moment it was given; in the review at the end)
      // (2.4.0 review) a lap given during the race that completes the distance finishes the car now (it would otherwise drive one lap too many)
      if (R.status === 'running' && Number.isFinite(t) && !c.done && !c.dq && !c.retired && limitOf(c) && finLaps(c) >= limitOf(c)) {
        c.done = true;
        c.place = ++R.finished;
        c.pending.forEach((p: SF.PendingPenalty) => {
          if (!p.beforeResume && (p.since ?? p.at) >= t) p.afterFinish = true;
        });
        if (MAND) msJudge(c, i, t);
        checkEnd(t);
      }
      return true;
    };
    R.adjustReset = (i: number) => {
      const c = R.cars[i];
      if (!c || !(c.adjMs || c.adjLaps || c.adjPoints)) return false;
      c.adjMs = 0;
      c.adjLaps = 0;
      c.adjPoints = 0;
      log('adjusted', i, R.endAt, { reset: true });
      return true;
    };
    R.lapsOf = lapsOf;
    R.adjOf = (c: SF.Car) => ({ ms: c.adjMs || 0, laps: c.adjLaps || 0, points: c.adjPoints || 0 });
    // The race time of a car: the time of its last crossing, plus time penalties and the adjustment of the review (what the standings call the effective time).
    R.timeOf = (c: SF.Car) => c.total + addOf(c);
    R.pluginTimeOf = (c: SF.Car) => (rulePlugin ? Rules.timeOf(c) : 0);
    R.pluginPointsOf = (c: SF.Car, pos: number) => (Rules ? Rules.points(rulePlugin, c, pos) : 0);
    // The time a car has been racing (the Total Time widget, 1.63.0). Before the car has finished it is the race clock, so it counts up; once the car is done it is the time of its last crossing
    // (a car that is out keeps the time of its last lap), and a car that is still racing when the race is stopped has the time the race lasted. t: the moment to read it at.
    // penalties: plus the time penalties and the corrections of the review (the time the results count); without them it is the time on the clock.
    R.spentOf = (c: SF.Car, t: number, penalties: boolean) => (c.done ? c.total : R.elapsed(t)) + (penalties ? addOf(c) : 0);
    R.compare = TDS;
    R.distOf = (c: SF.Car) => (TDS ? prog(c) : null); // (1.64.0: the settings of a timed race that is compared by distance, or null; the metres a car has driven in it, laps times the length of its lane)
    R.lapLimit = lapLimit;
    R.limitOf = limitOf;
    R.distance = DS; // (limitOf: the laps this car has to drive; distance: the settings of a Distance Race, or null)
    // Did the car finish a race by laps? It drove all the laps, and was not retired or disqualified.
    R.finishedLaps = (c: SF.Car) => limitOf(c) > 0 && c.done && !c.retired && !c.dq && finLaps(c) >= limitOf(c);
    // The time the car would have needed for all the laps: what it has, plus the laps it still had to drive at its own average lap (the laps that count for averages).
    // Null when it has no lap to average, or when it was retired or disqualified (such a car has no finish time to guess).
    R.estimateOf = (c: SF.Car) => {
      if (!(limitOf(c) > 0) || c.retired || c.dq) return null;
      if (R.finishedLaps(c)) return R.timeOf(c);
      const g = goodLaps(c);
      if (!g.length) return null;
      return R.timeOf(c) + Math.max(0, limitOf(c) - finLaps(c)) * (g.reduce((a: number, b: number) => a + b, 0) / g.length);
    };
    R.addTime = (i: number, ms: number) => {
      const c = R.cars[i];
      if (!c || !(ms > 0)) return false;
      c.extraMs = (c.extraMs || 0) + ms;
      log('timeadded', i, R.endAt, { ms });
      return true;
    };
    R.setDq = (i: number, on: boolean) => {
      const c = R.cars[i];
      if (!c || c.dq === !!on) return false;
      if (on) {
        c.dq = true;
        c.dqWasDone = c.done;
        c.dqWasRetired = c.retired;
        c.done = true;
        c.retired = true;
        log('disqualified', i, R.endAt);
      } else {
        c.dq = false;
        c.dqPoints = false;
        c.msDq = false;
        c.done = !!c.dqWasDone;
        c.retired = !!c.dqWasRetired;
        // (2.4.0 review) a car that damage or a failure disqualified is in the race again: not "out" for the result and the points either
        if (c.dmgOut === 'dq') {
          c.dmgOut = '';
          c.dmgWas = null;
        }
        if (c.failOut === 'dq') {
          c.failOut = '';
          c.failWas = null;
        }
        log('reinstated', i, R.endAt);
      }
      return true;
    };
    // Keep sample identity, not just lap times: review edits must change future
    // benchmarks without rewriting fuel or wear already consumed. Older snapshots
    // have only time arrays. Recover unambiguous groups; ambiguous equal-time
    // samples warm up again rather than guessing which yellow/off-system lap counts.
    function ensurePaceEligibility(c: any) {
      // any: its pace lists are read loosely (a key from a list of pairs)
      if (Array.isArray(c.paceEligibility) && c.paceEligibility.length === c.laps.length) return;
      c.paceEligibility = c.laps.map(() => ({ ps: false, tw: false }));
      const candidates = new Map();
      c.laps.forEach((ms: number, n: number) => {
        if ((c.bad || [])[n] || (c.pitLaps || []).includes(n) || (c.redLaps || []).includes(n)) return;
        if (!candidates.has(ms)) candidates.set(ms, []);
        candidates.get(ms).push(n);
      });
      for (const [key, history] of [
        ['ps', c.psPace],
        ['tw', c.twPace]
      ]) {
        const counts = new Map();
        (history || []).forEach((ms: number) => counts.set(ms, (counts.get(ms) || 0) + 1));
        counts.forEach((count, ms) => {
          const ns = candidates.get(ms) || [];
          if (ns.length === count)
            ns.forEach((n: number) => {
              c.paceEligibility[n][key] = true;
            });
        });
      }
    }
    function rebuildPace(c: any) {
      // any: its pace eligibility is set by ensurePaceEligibility
      ensurePaceEligibility(c);
      const excluded = new Set([...(c.invalid || []), ...(c.removed || []), ...(c.redLaps || [])]);
      const samples = (key: 'ps' | 'tw') =>
        c.laps.filter((ms: number, n: number) => ms > 0 && !excluded.has(n) && !(c.bad || [])[n] && c.paceEligibility[n]?.[key]);
      c.psPace = samples('ps');
      c.twPace = samples('tw');
    }
    R.setInvalid = (i: number, n: number, on: boolean) => {
      const c = R.cars[i];
      if (!c || !(n >= 0 && n < c.laps.length)) return false;
      if (!on && (c.redLaps || []).includes(n)) return false;
      const has = c.invalid.includes(n);
      if (!!on === has) return false;
      ensurePaceEligibility(c);
      c.invalid = on ? [...c.invalid, n].sort((a, b) => a - b) : c.invalid.filter((x: number) => x !== n);
      rebest(c);
      rebuildPace(c);
      if (c.en) enFig(i);
      return true;
    };
    // recalc: the lap also leaves the race (one lap fewer, less time); otherwise it only leaves the records
    R.removeLap = (i: number, n: number, recalc: boolean) => {
      const c = R.cars[i];
      if (!c || !(n >= 0 && n < c.laps.length)) return false;
      ensurePaceEligibility(c);
      if (!recalc) {
        if (!c.removed.includes(n)) c.removed = [...c.removed, n].sort((a, b) => a - b);
        rebuildPace(c);
        if (c.en) enFig(i);
        return true;
      }
      const gone = c.laps[n];
      if (c.en) En.removeLap(c.en, n, EN?.unit === 'distance' ? enLen(c) : 0, gone);
      c.laps.splice(n, 1);
      c.bad.splice(n, 1);
      IL().removeLap(c, n);
      CO().removeLap(c, n);
      c.paceEligibility!.splice(n, 1);
      if (c.ps) c.ps.splice(n, 1);
      if (c.pluginLaps) c.pluginLaps.splice(n, 1);
      const shift = (list: number[]) => list.filter((x: number) => x !== n).map((x: number) => (x > n ? x - 1 : x));
      c.invalid = shift(c.invalid);
      c.removed = shift(c.removed);
      c.yellowFast = shift(c.yellowFast || []);
      c.pitLaps = shift(c.pitLaps || []);
      if ((c.swapLaps || []).includes(n)) c.swapLost = Math.max(0, c.swapLost - 1); // (it did not count, so it is not taken off twice)
      c.swapLaps = shift(c.swapLaps || []);
      if (c.redLaps) c.redLaps = shift(c.redLaps);
      if (c.resumedLaps) c.resumedLaps = shift(c.resumedLaps);
      if (c.fuelSamples) c.fuelSamples = c.fuelSamples.filter(x => x.lap !== n).map(x => ({ ...x, lap: x.lap > n ? x.lap - 1 : x.lap }));
      c.total = Math.max(0, c.total - gone);
      rebest(c);
      rebuildPace(c);
      if (c.en) enFig(i);
      return true; // (every crossing after it comes that much sooner; the time before the first crossing, when the first lap is skipped, stays in the total)
    };

    // (2.4.0) a lap taken out of the records only goes back in (the review after the race: Back in the records)
    R.restoreLap = (i: number, n: number) => {
      const c = R.cars[i];
      if (!c || !c.removed.includes(n)) return false;
      ensurePaceEligibility(c);
      c.removed = c.removed.filter((x: number) => x !== n);
      rebuildPace(c);
      return true;
    };
    // the time of the pit stop in progress (or the last one): { live, ms } or null
    R.pitTime = (i: number, t: number) => {
      const c = R.cars[i];
      if (c.blockAt !== null && c.pit)
        return { live: true, ms: (R.status === 'paused' ? R.pausedAt : R.status === 'finished' ? R.endAt : t) - c.blockAt };
      return c.lastPit ? { live: false, ms: c.lastPit.duration } : null;
    };

    // (2.4.0 review, speed) the sum of the first n laps without copying the list (the same result as slice(0, n) and reduce; standings 5.5x faster in long races)
    const cum = (car: SF.Car, n: number) => {
      const L = car.laps,
        i = n === undefined ? L.length : Math.trunc(Number(n)) || 0,
        end = i < 0 ? Math.max(0, L.length + i) : Math.min(i, L.length);
      let s = 0;
      for (let k = 0; k < end; k++) s += L[k];
      return s;
    };
    // The race clock at the first crossing of the line, when the first lap is skipped (0 otherwise): a car that crossed 3 seconds later is 3 seconds behind with equal laps. The order is by the clock at the last crossing, so the gaps are too.
    const startOf = (c: SF.Car) => (Number.isFinite(c.total) && c.laps.length ? Math.max(0, c.total - cum(c, c.laps.length)) : 0);
    // The moment (on the race clock) at which a car set its best lap: the end of the first lap that is as fast as the best one and counts. Two cars with the same best lap:
    // the one that set it first ranks higher, as with the track records (the first to set a time keeps it).
    const bestAt = (c: SF.Car) => {
      const n = c.laps.findIndex(
        (t: number, k: number) => t === c.best && !(c.bad || [])[k] && !(c.invalid || []).includes(k) && !IL().notClean(c, k)
      );
      return n < 0 ? Infinity : c.total - c.laps.slice(n + 1).reduce((a: number, b: number) => a + b, 0);
    };
    // ---- A race that was interrupted (a crash, a power cut): keep it, and carry on later (1.9.0) ----
    // snapshot(t): everything that changes during a race, as plain data (t: the race page's clock now). restore(snap): puts it back into an engine made with the same settings. The race comes back
    // paused, with its clock standing where it was at t; resume() then shifts every time by the time that went by, as after any pause. A lap that was being driven is not counted for records: its time
    // includes the time that was lost.
    const STATE = [
      'status',
      't0',
      'pausedAt',
      'endAt',
      'timeUp',
      'finished',
      'endedBy',
      'yellowAt',
      'flag',
      'bopActive',
      'bopSpread',
      'wxState',
      'wxStage',
      'twTeams',
      'resumes',
      'systemState',
      'flagSeen',
      'scPlain',
      'scEnding',
      'scSuggest',
      'scWhy',
      'scAt',
      'endDue',
      'leadInMs'
    ];
    R.resumes = 0; // how many times this race was continued after an interruption
    // (a car is kept as what differs from its entry: the names, the pictures and the roster of the entry are made again from the entry, so a snapshot stays small)
    // 1.60.4: a field is the entry's own when it is the very same value (a picture is the same text as the entry's: it is not turned into text, twice, to see that). Only values that are not the same are compared as text, as before.
    const sameField = (a: unknown, b: unknown) =>
      a === b || (typeof a === 'string' && typeof b === 'string' ? false : JSON.stringify(a) === JSON.stringify(b));
    R.snapshot = (t: number) => {
      if (R.status === 'paused') R.cars.forEach((c: SF.Car) => tempUpdate(c, t));
      const cars = R.cars.map((c: SF.Car, i: number) => {
        const e = cfg.entries[i] || {},
          d = {};
        Object.keys(c).forEach(k => {
          if (!(k in e) || !sameField(c[k], e[k])) (d as Record<string, unknown>)[k] = c[k];
        });
        return d;
      });
      const snap: Record<string, unknown> = {
        ...(R.resources ? { resources: R.resources } : {}),
        v: 1,
        at: t,
        callId,
        cars,
        events: R.events,
        calls: R.calls,
        rulesSnapshot: R.rulesSnapshot()
      };
      STATE.forEach(k => {
        snap[k] = R[k];
      });
      if (RN && RN.plan)
        snap.rn = { plan: RN.plan, unit: RN.unit, i: RN.i, up: RN.up, lastEnd: RN.lastEnd, warnedFor: RN.warnedFor, soon: RN.soon };
      return JSON.parse(JSON.stringify(snap));
    };
    R.restore = (snap: any) => {
      // any: parsed snapshot, checked below
      if (
        !snap ||
        snap.v !== 1 ||
        !Array.isArray(snap.cars) ||
        snap.cars.length < R.cars.length ||
        snap.cars.slice(R.cars.length).some((c: SF.Car | null) => !c || !c.added) || // (SlotForge Grid: the cars that joined, R.join)
        !['running', 'paused', 'finished', ...(R.resources ? ['ready'] : [])].includes(snap.status)
      )
        return false;
      const x = JSON.parse(JSON.stringify(snap));
      if (JSON.stringify(x.rulesSnapshot?.config?.rulePlugin || null) !== JSON.stringify(rulePlugin)) return false;
      if (
        rulePlugin &&
        x.cars.some(
          (c: SF.Car) =>
            !Array.isArray(c.laps) ||
            !Array.isArray(c.pluginLaps || []) ||
            (c.pluginLaps || []).length !== c.laps.length ||
            (c.pluginLaps || []).some(
              (v: any) =>
                // any: parsed snapshot, checked below
                !v ||
                !Number.isInteger(v.timeMs) ||
                v.timeMs < 0 ||
                v.timeMs > 3600000 ||
                !['fuelMultiplier', 'tyreMultiplier'].every(k => Number.isFinite(v[k]) && v[k] >= 0 && v[k] <= 10) ||
                (v.speedCap !== undefined && !(Number.isInteger(v.speedCap) && v.speedCap >= 0 && v.speedCap <= 100))
            )
        )
      )
        return false;
      if (R.resources && x.resources) Object.assign(R.resources, x.resources);
      if (x.rulesSnapshot?.version === 1 && x.rulesSnapshot.config && typeof x.rulesSnapshot.config === 'object')
        startingRules = x.rulesSnapshot.config;
      STATE.forEach(k => {
        if (x[k] !== undefined) R[k] = x[k];
      });
      scWas = R.scOut(); // (the Safety Car that was out stays out, without a new line in the log)
      if (RN && x.rn && Array.isArray(x.rn.plan)) {
        // (the random flags go on by the same plan: the places that were passed stay passed)
        const q = x.rn,
          up =
            q.up && Number.isFinite(Number(q.up.yEl))
              ? {
                  yEl: Number(q.up.yEl),
                  liftAt: q.up.liftAt === null ? null : Number(q.up.liftAt),
                  n: Number(q.up.n) || 1,
                  ...(String(q.up.note || '').trim() ? { note: String(q.up.note).trim().slice(0, 180) } : {})
                }
              : null;
        RN.plan = q.plan
          .filter((p: any) => p && Number.isFinite(Number(p.at)) && Number.isFinite(Number(p.len))) // any: parsed snapshot, checked below
          .map((p: any) => ({ at: Number(p.at), len: Number(p.len) })); // any: parsed snapshot, checked below
        RN.unit = q.unit === 'laps' ? 'laps' : 'ms';
        RN.i = Math.max(0, Math.min(RN.plan!.length, Number(q.i) || 0));
        RN.up = up && (up.liftAt === null || Number.isFinite(up.liftAt)) ? up : null;
        RN.lastEnd = Number.isFinite(Number(q.lastEnd)) ? Number(q.lastEnd) : -1e9;
        RN.warnedFor = Number.isFinite(Number(q.warnedFor)) ? Number(q.warnedFor) : -1;
        RN.soon = !!q.soon;
        R.rndSoon = RN.soon;
      }
      R.cars.length = 0;
      R.cars.push(...x.cars.map((d: SF.Car, i: number) => ({ ...(cfg.entries[i] || {}), ...d })));
      R.events.length = 0;
      R.events.push(...(x.events || []));
      R.calls.length = 0;
      R.calls.push(...(x.calls || []));
      R.cars.forEach(rebuildPace);
      R.temperatureRecovered = true; // Offline time is not simulated; the saved temperature resumes unchanged.
      callId = Number(x.callId) || 0;
      R.resumes = (Number(x.resumes) || 0) + 1;
      if (R.status === 'running') {
        R.status = 'paused';
        R.pausedAt = Number.isFinite(x.at) ? x.at : R.pausedAt;
      } // (it was racing: it waits, with the clock where it was)
      if (R.systemState) R.syncSystems(R.systemState);
      if (R.status !== 'finished')
        R.cars.forEach((c: SF.Car) => {
          c.resumed = true;
          if (heldPits) {
            c.pitSensor = null;
            c.pitSensorAt = undefined;
            if (c.pitHold) {
              Ph.resetSensor(c.pitHold);
            } else if (c.pitRearm) c.pitRearm = true;
          }
        });
      return true;
    };
    // Distance Racing: the lanes differ in length, so the laps of two cars do not say who is ahead. A car that has driven its distance ranks first (the first to finish first); the others rank by the
    // distance they have driven (the laps times the length of their lane). A gap is the time between the two cars at the same distance, worked out between the crossings of the line.
    const reached = (c: SF.Car) => limitOf(c) > 0 && lapsOf(c) >= limitOf(c) && !c.dq;
    const prog = (c: SF.Car) => Math.round(lapsOf(c) * lenOf(c) * 1e6) / 1e6; // (rounded to a millionth of a metre: 5 laps of 8.2 m and 4 laps of 10.25 m are the same distance)
    const timeAt = (x: SF.Car, d: number) => {
      // the time (ms) at which car x had driven distance d, from the laps it has; null when it has not driven that far
      const L = lenOf(x);
      if (!(L > 0) || !(d >= 0)) return null;
      const full = Math.floor(d / L + 1e-9);
      if (full > x.laps.length) return null;
      if (full === x.laps.length || d / L - full < 1e-9) return cum(x, full);
      return cum(x, full) + (d / L - full) * x.laps[full];
    };
    const distGap = (c: SF.Car, ref: SF.Car) => {
      // how long after ref car c was at the same distance (null: ref has not driven that far)
      const n = c.laps.length,
        mine = cum(c, n) + startOf(c) + addOf(c);
      const theirs =
        reached(c) && reached(ref) ? cum(ref, ref.laps.length) : timeAt(ref, Math.min(n * lenOf(c), ref.laps.length * lenOf(ref)));
      return theirs === null ? null : Math.max(0, mine - (theirs + startOf(ref) + addOf(ref)));
    };
    R.distanceGapTo = (car: SF.Car, reference: SF.Car) => (LS && car.laps.length ? distGap(car, reference) : null);
    // ---- Sectors (1.66.0) ----
    // The places a group of cars (all that did not finish, are still in the race and have the same laps, or the same distance) take stay the same; the cars in them are put in order of the sector they were last seen in
    // (the later sector first), then the order the Race Director gave, then how they were (who crossed the line first). A total order, so the sort of the standings stays right.
    R.sectors = SEC;
    const secLive = (c: SF.Car) => !c.done && !c.retired && !c.dq; // a car that did not finish and is still in the race
    const secGroupKey = (c: SF.Car) => (LS ? prog(c) : lapsOf(c)) + ':' + (c.sector || 0);
    const secValid = (c: SF.Car) => Number.isFinite(c.secOrder) && c.secAt === secGroupKey(c);
    const secRefine = (order: number[]) => {
      const same = (a: SF.Car, b: SF.Car) => (LS ? prog(a) === prog(b) : lapsOf(a) === lapsOf(b));
      let i = 0;
      while (i < order.length) {
        let j = i;
        while (j + 1 < order.length && same(R.cars[order[j + 1]], R.cars[order[i]])) j++;
        const slots = [],
          list: number[] = [];
        for (let k = i; k <= j; k++)
          if (secLive(R.cars[order[k]])) {
            slots.push(k);
            list.push(order[k]);
          }
        if (list.length > 1) {
          const at = new Map(list.map((x, n) => [x, n]));
          list.sort((x, y) => {
            const a = R.cars[x],
              b = R.cars[y];
            return (
              (b.sector || 0) - (a.sector || 0) ||
              (secValid(a) ? a.secOrder! : 1e9) - (secValid(b) ? b.secOrder! : 1e9) ||
              at.get(x)! - at.get(y)!
            );
          });
          slots.forEach((k, n) => {
            order[k] = list[n];
          });
        }
        i = j + 1;
      }
    };
    R.sectorName = (n: number) => (SEC && n >= 1 && n <= SEC.count ? SEC.names[n - 1] || '' : '');
    // the sector a car was last seen in (a whole number from 1, or null for none): only in the review of a race, and only for a car that did not finish
    R.setSector = (i: number, n?: string | number | null) => {
      const c = R.cars[i];
      if (!SEC || !c || R.status !== 'finished' || !secLive(c)) return false;
      const v = n === null || n === undefined || n === '' || Number(n) === 0 ? null : Math.floor(Number(n));
      if (v !== null && !(v >= 1 && v <= SEC.count)) return false;
      if ((c.sector || null) === v) return false;
      c.sector = v;
      c.secOrder = null;
      c.secAt = '';
      return true;
    };
    // the cars that are in the same sector with the same laps as this car, in the order of the standings (the Race Director can put one ahead of the other); [] for a car with no sector
    R.sectorGroup = (i: number) => {
      const c = R.cars[i];
      if (!SEC || !c || !c.sector || !secLive(c)) return [];
      return R.standings()
        .map(x => x.index)
        .filter((k: number) => {
          const o = R.cars[k];
          return secLive(o) && secGroupKey(o) === secGroupKey(c);
        });
    };
    // dir -1: one place up in its group, 1: one place down
    R.moveSector = (i: number, dir: number) => {
      const g = R.sectorGroup(i),
        p = g.indexOf(i),
        q = p + dir;
      if (R.status !== 'finished' || (dir !== -1 && dir !== 1) || p < 0 || q < 0 || q >= g.length) return false;
      [g[p], g[q]] = [g[q], g[p]];
      g.forEach((k: number, n: number) => {
        const o = R.cars[k];
        o.secOrder = n + 1;
        o.secAt = secGroupKey(o);
      });
      return true;
    };
    R.standings = () => {
      const byBest = (a: SF.Car, b: SF.Car) =>
        (a.best ?? 1e12) - (b.best ?? 1e12) || (a.best !== null && b.best !== null ? bestAt(a) - bestAt(b) : 0);
      const eff = (c: SF.Car) => c.total + addOf(c); // total time including time penalties and the adjustment
      const byLaps = (a: SF.Car, b: SF.Car) => lapsOf(b) - lapsOf(a) || eff(a) - eff(b);
      const order = R.cars
        .map((_: SF.Car, i: number) => i)
        .sort((x: number, y: number) => {
          const a = R.cars[x],
            b = R.cars[y];
          if (joinedOut(a) !== joinedOut(b)) return joinedOut(a) ? 1 : -1; // (SlotForge Grid: a car that joined, by the setup's choice, after the others)
          if (a.retired !== b.retired) return a.retired ? 1 : -1; // retired cars rank behind the rest
          if (!!a.dq !== !!b.dq) return a.dq ? 1 : -1; // (2.4.0: a disqualified car ranks behind a car that only retired, so it takes no heat points from it)
          if (LS) {
            const ra = reached(a),
              rb = reached(b);
            if (ra !== rb) return ra ? -1 : 1;
            if (ra) return eff(a) - eff(b) || a.place - b.place || x - y;
            return prog(b) - prog(a) || eff(a) - eff(b) || x - y;
          }
          if (type === 'race' && (a.adjLaps || b.adjLaps) && lapsOf(a) !== lapsOf(b)) return lapsOf(b) - lapsOf(a); // (laps added or taken off in the review count before who finished first)
          if (type === 'race' && a.done !== b.done) return lapsOf(b) - lapsOf(a) || (lapRule ? eff(a) - eff(b) : 0) || (a.done ? -1 : 1); // (audit 2.2.5: a car that took the flag first but lost laps to penalties ranks behind a car with more scoring laps, whatever the end rule)
          if (type === 'race' && a.done && b.done) return lapsOf(b) - lapsOf(a) || eff(a) - eff(b) || a.place - b.place; // (a car that lost a lap in the review, or that retired early, ranks behind the cars that drove more laps: the time only decides between equal laps)
          return (type === 'practice' || type === 'qualifying' ? byBest(a, b) : byLaps(a, b)) || x - y;
        });
      if (SEC && R.cars.some((c: SF.Car) => c.sector)) secRefine(order); // (1.66.0: the cars that did not finish, with the same laps, by the sector they were last seen in; nothing changes until a sector is given)
      const lead = R.cars[order[0]];
      return order.map((i: number, p: number) => {
        const c = R.cars[i];
        let gap = '';
        if (c.dq) gap = 'DQ';
        else if (JOIN === 'timed' && c.joined)
          gap = 'NC'; // (SlotForge Grid: it joined during the race: timed, not classified)
        else if (c.retired) gap = 'Out';
        else if (p > 0) {
          if (type === 'practice' || type === 'qualifying') gap = c.best === null ? '' : '+' + fmtTime(c.best - lead.best!);
          // always a time: how long after the leader this car reached the lap it has completed (a lapped car is compared at its own lap count)
          else if (LS) {
            const g = c.laps.length ? distGap(c, lead) : null;
            if (g !== null) gap = '+' + fmtTime(g);
          } else if (c.laps.length)
            gap =
              '+' +
              fmtTime(
                Math.max(0, cum(c, c.laps.length) + startOf(c) + addOf(c) - cum(lead, sameLap(c, lead)) - startOf(lead) - addOf(lead))
              );
        }
        return { pos: p + 1, index: i, car: c, gap };
      });
    };
    // Numbers for the spoken calls (see announcer.js): for every car, by its index, the gap to the leader and to the car in front in milliseconds
    // (null when there is none, or the car is out), and how many full laps the car is behind the leader. Practice and qualifying compare best laps.
    // the raw lap of car L at which it had as many scoring laps as car c has now (audit 2.2.5: penalty or review laps shift the two counts; without them this is c's own lap count)
    const sameLap = (c: SF.Car, L: SF.Car) => Math.max(0, Math.min(L.laps.length, lapsOf(c) + L.laps.length - lapsOf(L)));
    R.gapInfo = () => {
      const st = R.standings(),
        byBest = type === 'practice' || type === 'qualifying',
        out = new Array(R.cars.length).fill(null);
      // (2.4.0) the running sums of every car's laps, made once for this call: the gaps of a lapped field no longer add up all laps again for every lap down
      const sums = new Map(),
        sumsOf = (c: SF.Car) => {
          let p = sums.get(c);
          if (!p) {
            p = new Array(c.laps.length + 1);
            p[0] = 0;
            for (let k = 0; k < c.laps.length; k++) p[k + 1] = p[k] + c.laps[k];
            sums.set(c, p);
          }
          return p;
        },
        sumTo = (c: SF.Car, k: number) => {
          const n = c.laps.length,
            m = k < 0 ? Math.max(0, n + k) : Math.min(n, k); // (as laps.slice(0, k))
          return sumsOf(c)[m];
        },
        start = (c: SF.Car) => (Number.isFinite(c.total) && c.laps.length ? Math.max(0, c.total - sumTo(c, c.laps.length)) : 0);
      const val = (c: SF.Car, k: number) => sumTo(c, k) + start(c) + addOf(c);
      st.forEach((row, p: number) => {
        const c = row.car;
        if (c.dq || c.retired) return;
        let lead = null,
          ahead = null,
          down = 0;
        if (p > 0) {
          const L = st[0].car,
            A = st[p - 1].car;
          if (byBest) {
            if (c.best !== null && L.best !== null) lead = Math.max(0, c.best - L.best);
            if (c.best !== null && A.best !== null) ahead = Math.max(0, c.best - A.best);
          } else if (LS) {
            if (c.laps.length) {
              lead = distGap(c, L);
              ahead = distGap(c, A);
              down = lenOf(L) > 0 ? Math.max(0, Math.floor((prog(L) - prog(c)) / lenOf(L) + 1e-9)) : 0;
            }
          } else if (c.laps.length) {
            const n = c.laps.length,
              mine = val(c, n),
              k = sameLap(c, L);
            lead = Math.max(0, mine - val(L, k));
            ahead = Math.max(0, mine - val(A, sameLap(c, A)));
            while (L.laps.length >= k + down + 1 && val(L, k + down + 1) <= mine) down++;
          }
        }
        out[row.index] = { pos: p + 1, lead, ahead, down };
      });
      return out;
    };
    if (systemsOff.size) {
      R.systemState = { disabled: [...systemsOff], marks: Object.fromEntries([...systemsOff].map(k => [k, systemMark(0)])) };
      R.syncSystems(R.systemState);
    }
    R.finishByRival = (t: number) => end(t, 'Virtual rival reached the finish');
    if (Rival)
      Rival.attach(
        R,
        cfg.multiclass
          ? {
              ...cfg,
              virtualRivals: (cfg.virtualRivals || []).map((e: SF.RivalEntry) => ({
                ...e,
                profile: { ...e.profile, mode: 'comparison', canFinish: false }
              }))
            }
          : cfg
      );
    if (Res) Res.attach(R, cfg);
    if (MC) MC.attach(R, cfg);
    // (race systems rework) the Safety Car package (FS1-FS5), rookie protection (BC3), the push-to-pass costs (BC9)
    Pr()?.attach(R);
    if (Sc.attach) Sc.attach(R, cfg);
    if (Rk()) Rk()!.attach(R, cfg);
    if (Ps.attach) Ps.attach(R, cfg);
    return R;
  }

  // (performance review) a lap time as it is saved to the library: rounded to the microsecond, so a lap of the host clock (performance.now)
  // has no float noise such as 1785.4000000059605
  const lapRowMs = (ms: number) => Math.round(ms * 1000) / 1000;
  const api = { ...Basics, ...Heats, createRace, lapRowMs };
  delete api.num; // (internal)
  root.RaceEngine = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RaceEngine: typeof RaceEngineLib;
