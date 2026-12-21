// Safety Car System (1.53.0): a few settings bundled in one record, chosen in the Rules and systems folder of a race setup.
// The Safety Car is out while the yellow flag is up (the flag buttons, the Trackcall button and a marshal call all raise it), so there is no button of its own. While it is out:
//   1. the lap times must be slower than a target (a lap that is too fast gets penalty points, and is called out, as under the plain yellow flag of a race setup),
//   2. the work in a pit stop (refuelling, a repair, changing tyres) takes a number of percent less time.
// A system replaces the Yellow flag fields of the race setup (target lap time and penalty points) in the races that choose it. No closing up of the gaps (a later release, if asked).
// Random flags (1.59.0): a system can also put the yellow flag (the Safety Car) up at random moments, as if other cars on the track caused it, whatever the drivers do. A plan is rolled when the race
// starts (how many flags, when, how long), kept in the snapshot, and engine.js raises and lifts the flags by it. The red flag is not part of it (parked).
// This file holds the rules and the words and nothing else (no screen, no clock), so they can be tested on their own; engine.js uses it.
// Race systems rework (docs/previews/race-systems-flags-safetycar.html, option A of each): the Safety Car is a package the cars obey.
//   FS1 under the Safety Car the lanes are locked (oXigen race state 15), every car runs at the pace (45 %, the dongle's pace speed), and a car
//       that gains a place at the line gets 2 penalty points, unless the car it passed was in the pit lane or off the slot. Pit work 50 %, as
//       before. The target lap only stays where the device does not hold the pace: Carrera's PACE CAR key, or no device at all
//   FS3 the Safety Car comes by itself: two cars off the slot within 3 s, or one off for over 10 s (Carrera: two slow Check Lanes sectors in
//       one lap, or a sector that lost over 10 s). An automatic call of one car off (O4) is a plain yellow, which the Safety Car replaces
//   FS4 "Safety Car in this lap" (Race Control), then green when the leader crosses the line: the pace lifts, the lanes unlock, push-to-pass
//       returns. FS5 Carrera: the virtual Safety Car by the speed word (J0) by default, the order checked from the tower (the race's standings,
//       which the position tower shows). FS2 (bunching) is option B: not built.
// attach() gives the engine these rules (engine.ts calls it with its race; the hooks below are the engine's R.hook).
const SafetyCarLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  const num = (v: string | number | null | undefined, d: number, lo: number, hi: number) => {
    const n = Number(v);
    return v === '' || v === null || v === undefined || !Number.isFinite(n) ? d : Math.min(hi, Math.max(lo, n));
  };
  const DF = (): typeof DeviceFactsLib => root.DeviceFacts || require!('./devicefacts.js');
  const MAX_PIT = 90; // a stop is never made shorter than a tenth of its time: 100% would be no stop at all
  // what a new system starts with: laps under 15 seconds are too fast (about twice a normal lap on a small track), 1 penalty point for it, the work in the pits takes half the time
  // (FS1, FS5) the package: the pace (45 %), the lanes locked, 2 points for a place gained at the line, Carrera's virtual Safety Car
  const DEFAULTS = {
    target: 15,
    points: 1,
    pitPercent: 50,
    pace: 45,
    lanes: 'locked',
    overtake: 'points',
    passPoints: 2,
    cuMode: 'vsc'
  };
  const OVERTAKE = [
    ['nothing', 'Nothing'],
    ['points', 'Points'],
    ['giveback', 'Give it back']
  ];
  const CU_MODES = [
    ['vsc', 'Virtual Safety Car (every car one speed level down)'],
    ['pace', 'The PACE CAR key']
  ];
  /** (FS1) the package of a record or a config, with the defaults for what it does not say (an older record gets the package too) */
  function packageOf(rec: Record<string, unknown> | null | undefined) {
    const r = rec || {};
    return {
      pace: Math.round(num(r.pace as number, DEFAULTS.pace, 5, 100)),
      lanes: (r.lanes === 'free' ? 'free' : 'locked') as 'free' | 'locked',
      overtake: pick(r.overtake as string, OVERTAKE, DEFAULTS.overtake) as 'nothing' | 'points' | 'giveback',
      passPoints: Math.floor(num(r.passPoints as number, DEFAULTS.passPoints, 0, 100)),
      cuMode: (r.cuMode === 'pace' ? 'pace' : 'vsc') as 'vsc' | 'pace'
    };
  }
  const defaults = () => ({ ...DEFAULTS });
  // ---- Random flags (1.59.0) ----
  const MAX_FLAGS = 20; // the most random flags in one race
  const RND_MODES = [
    ['exact', 'Exactly N flags'],
    ['range', 'From N to M flags'],
    ['atleast', 'At least N flags, maybe more']
  ];
  const RND_LENGTHS = [
    ['fixed', 'Always the same time'],
    ['range', 'Between two times']
  ];
  const RND_ENDS = [
    ['timer', 'By itself when the time is up'],
    ['director', 'Only when the Race Director lifts it']
  ];
  // what a new system starts with (the form keys are rnd + the name: rndOn, rndChance, rndMode, rndMin, rndMax, rndMore, rndLenMode, rndLen, rndLenMax, rndEnd, rndFrom, rndTo, rndGap, rndFree, rndWarn)
  const RND_DEFAULTS = {
    on: 'off',
    chance: 100,
    mode: 'atleast',
    min: 2,
    max: 4,
    more: 30,
    lenMode: 'fixed',
    len: 30,
    lenMax: 60,
    end: 'timer',
    from: 10,
    to: 90,
    gap: 30,
    free: 20,
    warn: 0
  };
  const pick = (v: string | undefined, list: string[][], d: string) => (list.some((x: string[]) => x[0] === v) ? v : d);
  // The random flags of a record (null: off). Times in milliseconds: lenMin, lenMax (never below lenMin), gap, warn, free (the minutes of a free practice that has no end). from <= to (typed the other way round, they swap).
  function cleanRandom(rec: any) {
    // any: parsed JSON, checked below (a record of the database)
    if (!rec || typeof rec !== 'object' || rec.rndOn !== 'on') return null;
    const D = RND_DEFAULTS,
      mode = pick(rec.rndMode, RND_MODES, D.mode),
      min = Math.floor(num(rec.rndMin, D.min, 0, MAX_FLAGS)),
      max = Math.max(min, Math.floor(num(rec.rndMax, D.max, 0, MAX_FLAGS)));
    const lenMin = Math.round(num(rec.rndLen, D.len, 5, 600) * 1000),
      lenRange = pick(rec.rndLenMode, RND_LENGTHS, D.lenMode) === 'range';
    const a = num(rec.rndFrom, D.from, 0, 100),
      b = num(rec.rndTo, D.to, 0, 100);
    const note = String(rec.rndNote || '')
      .trim()
      .slice(0, 180);
    return {
      chance: num(rec.rndChance, D.chance, 0, 100),
      mode,
      min,
      max: mode === 'range' ? max : min,
      more: mode === 'atleast' ? num(rec.rndMore, D.more, 0, 100) : 0,
      lenMin,
      lenMax: lenRange ? Math.max(lenMin, Math.round(num(rec.rndLenMax, D.lenMax, 5, 600) * 1000)) : lenMin,
      end: pick(rec.rndEnd, RND_ENDS, D.end),
      from: Math.min(a, b),
      to: Math.max(a, b),
      gap: Math.round(num(rec.rndGap, D.gap, 0, 600) * 1000),
      free: Math.round(num(rec.rndFree, D.free, 1, 240) * 60000),
      warn: Math.round(num(rec.rndWarn, D.warn, 0, 60) * 1000),
      ...(rec.rndPitExit === 'on' ? { pitExit: true } : {}),
      ...(note ? { note } : {})
    };
  }
  // The same from a config that was cleaned before (possibly sent to another window): the numbers made safe again. null: no random flags.
  function randomFromConfig(x: any) {
    // any: parsed JSON, checked below (a config cleaned before, maybe sent from another window)
    if (!x || typeof x !== 'object') return null;
    const D = RND_DEFAULTS,
      mode = pick(x.mode, RND_MODES, D.mode),
      min = Math.floor(num(x.min, D.min, 0, MAX_FLAGS)),
      lenMin = Math.round(num(x.lenMin, D.len * 1000, 5000, 600000));
    const a = num(x.from, D.from, 0, 100),
      b = num(x.to, D.to, 0, 100);
    const note = String(x.note || '')
      .trim()
      .slice(0, 180);
    return {
      chance: num(x.chance, D.chance, 0, 100),
      mode,
      min,
      max: mode === 'range' ? Math.max(min, Math.floor(num(x.max, D.max, 0, MAX_FLAGS))) : min,
      more: mode === 'atleast' ? num(x.more, D.more, 0, 100) : 0,
      lenMin,
      lenMax: Math.max(lenMin, Math.round(num(x.lenMax, lenMin, 5000, 600000))),
      end: pick(x.end, RND_ENDS, D.end),
      from: Math.min(a, b),
      to: Math.max(a, b),
      gap: Math.round(num(x.gap, D.gap * 1000, 0, 600000)),
      free: Math.round(num(x.free, D.free * 60000, 60000, 14400000)),
      warn: Math.round(num(x.warn, 0, 0, 60000)),
      ...(x.pitExit === true ? { pitExit: true } : {}),
      ...(note ? { note } : {})
    };
  }
  // Which way the moments are measured: by the laps of the leader (a race by laps or distance), else by the clock (a timed race, a qualifying, or a free practice: its length is rn.free).
  const unitOf = (span: { laps: number; ms: number } | null | undefined) => (span && span.laps > 0 ? 'laps' : 'ms');
  // The plan of one race: { unit, plan: [{ at, len }] } sorted by at. at is a place in the race in laps of the leader (4.37: a part of the fifth lap; never before lap 1, never after the last lap but one) or in
  // milliseconds of the race clock; len is how long it lasts (ms; the Race Director may lift it before). span: { laps, ms } the length of the race (0 for none). rand: a function giving a number from 0 up to 1.
  // The count comes first (a chance that the race has any at all, then exactly N, a number from N to M, or N and more with a chance for every one more), the lengths, and then the places: spread at random
  // over the part of the race between the earliest and the latest moment, at least the gap (in a race by laps: a lap) apart. When they do not fit, there are fewer flags.
  function roll(rn: SF.SafetyCarSettings['rnd'] | null, span: { laps: number; ms: number }, rand: (() => number) | null | undefined) {
    const unit = unitOf(span),
      none = { unit, plan: [] },
      rnd = typeof rand === 'function' ? rand : Math.random;
    if (!rn) return none;
    const total = unit === 'laps' ? span.laps : span && span.ms > 0 ? span.ms : rn.free;
    if (!(total > 0) || !(rnd() * 100 < rn.chance)) return none;
    let n = rn.min;
    if (rn.mode === 'range') n = rn.min + Math.floor(rnd() * (rn.max - rn.min + 1));
    else if (rn.mode === 'atleast') while (n < MAX_FLAGS && rnd() * 100 < rn.more) n++;
    n = Math.min(MAX_FLAGS, n);
    let lo = (total * rn.from) / 100,
      hi = (total * rn.to) / 100;
    if (unit === 'laps') {
      lo = Math.max(1, lo);
      hi = Math.min(total - 1, hi);
    }
    if (n <= 0 || !(hi >= lo)) return none;
    const lens = Array.from({ length: n }, () =>
      rn.lenMax > rn.lenMin ? Math.round((rn.lenMin + rnd() * (rn.lenMax - rn.lenMin)) / 100) * 100 : rn.lenMin
    );
    const width = (i: number) => (unit === 'laps' ? 1 : lens[i] + rn.gap),
      need = (k: number) => {
        let w = 0;
        for (let i = 0; i < k - 1; i++) w += width(i);
        return w;
      };
    while (n > 0 && need(n) > hi - lo) n--;
    if (n <= 0) return none;
    const room = hi - lo - need(n),
      off = Array.from({ length: n }, () => rnd() * room).sort((p, q) => p - q),
      plan = [];
    let before = 0;
    for (let i = 0; i < n; i++) {
      const at = lo + off[i] + before;
      plan.push({ at: unit === 'laps' ? Math.round(at * 100) / 100 : Math.round(at), len: lens[i] });
      before += width(i);
    }
    return { unit, plan };
  }
  // the random flags in one line (the race log, the Help): "random yellow flags: 2 to 4, 30 s each (between 10% and 90% of the race)"
  function randomText(rn: SF.SafetyCarSettings['rnd'] | null) {
    if (!rn) return '';
    const count = rn.mode === 'exact' ? `${rn.min}` : rn.mode === 'range' ? `${rn.min} to ${rn.max}` : `at least ${rn.min}`;
    const len =
      rn.end === 'director'
        ? 'until the Race Director lifts them'
        : rn.lenMax > rn.lenMin
          ? `${secText(rn.lenMin)} to ${secText(rn.lenMax)} each`
          : `${secText(rn.lenMin)} each`;
    const condition = [rn.pitExit ? 'pit exit held' : '', rn.note ? `Director: ${rn.note}` : ''].filter(Boolean).join('; ');
    return `random yellow flags: ${count}${rn.chance < 100 ? ` (${Math.round(rn.chance * 10) / 10}% chance in a race)` : ''}, ${len}${condition ? `; ${condition}` : ''}`;
  }
  // what the race log says about them: the events 'randomflag' { n, of, len (ms, or null: until the Race Director lifts it) }, 'randomend' { n, by: 'time' | 'hand' } and 'randomsoon' { n }
  function randomEventText(e: SF.RaceEvent | null | undefined) {
    if (!e) return '';
    if (e.type === 'randomsoon') return `Random yellow flag ${e.n} is about to come`;
    if (e.type === 'randomend') return `Random yellow flag ${e.n} is over${e.by === 'time' ? ' (the time was up)' : ' (lifted by hand)'}`;
    return `Random yellow flag ${e.n} of ${e.of}${e.len ? ` (${secText(e.len)})` : ' (until the Race Director lifts it)'}${e.note ? ` — Director: ${e.note}` : ''}`;
  }

  // The settings the engine uses, from a record of the database (null: there is no system). target in milliseconds (0 = no limit on the lap time), points a whole number, pit a whole number of percent from 0 to 90.
  function clean(rec: any) {
    // any: parsed JSON, checked below (a record of the database)
    if (!rec || typeof rec !== 'object') return null;
    const target = rec.targetOn === 'off' ? 0 : Math.round(num(rec.target, DEFAULTS.target, 0, 3600) * 1000);
    const rnd = cleanRandom(rec);
    return {
      target,
      points: target > 0 && rec.pointsOn !== 'off' ? Math.floor(num(rec.points, DEFAULTS.points, 0, 100)) : 0,
      pit: rec.pitOn === 'off' ? 0 : Math.round(num(rec.pitPercent, DEFAULTS.pitPercent, 0, MAX_PIT)),
      ...packageOf(rec),
      ...(rnd ? { rnd } : {})
    };
  }
  // The settings of an engine from a config that was cleaned before (clean(), possibly sent to another window): the same numbers, made safe again. null: no system.
  function fromConfig(x: any) {
    // any: parsed JSON, checked below (a config cleaned before, maybe sent from another window)
    if (!x || typeof x !== 'object') return null;
    const target = Math.max(0, Math.round(Number(x.target) || 0));
    const rnd = randomFromConfig(x.rnd);
    return {
      target,
      points: target > 0 ? Math.max(0, Math.floor(Number(x.points) || 0)) : 0,
      pit: Math.min(MAX_PIT, Math.max(0, Math.round(Number(x.pit) || 0))),
      ...packageOf(x),
      ...(rnd ? { rnd } : {})
    };
  }
  // how long the work in a stop takes, as a part of the usual time (1 = as usual): 50% less is 0.5
  const factor = (sc: SF.SafetyCarSettings | null | undefined) =>
    sc && sc.pit > 0 ? Math.round((100 - Math.min(MAX_PIT, sc.pit)) * 100) / 10000 : 1;
  const secText = (ms: number) => `${Math.round(ms / 100) / 10} s`;
  const pointsText = (n: number) => `${n} penalty point${n === 1 ? '' : 's'}`;
  // the rules in one line (the Rules of this race card, the race log): "Safety Car: laps slower than 15 s (1 penalty point for a faster lap), pit work 50% shorter"
  function rulesText(sc: SF.SafetyCarSettings | null | undefined) {
    if (!sc) return '';
    const parts = [];
    if (sc.target > 0)
      parts.push(`laps slower than ${secText(sc.target)}${sc.points > 0 ? ` (${pointsText(sc.points)} for a faster lap)` : ''}`);
    if (sc.pit > 0) parts.push(`pit work ${sc.pit}% shorter`);
    return 'Safety Car: ' + (parts.length ? parts.join(', ') : 'no rules, only the flag');
  }
  // what the log says about the Safety Car (the events 'safetycar': { out: true | false, laps: the laps the leader had driven })
  function eventText(e: any) {
    // any: a race event (its laps are compared with a check)
    if (!e) return '';
    const at = e.laps > 0 ? ` (after lap ${e.laps})` : '';
    return (e.out ? 'Safety Car out' : 'Safety Car in') + at;
  }

  // ---- (FS1) the target lap only where the device does not hold the pace ----
  /** does the lap target apply on this device? One that caps the cars while they drive holds the pace (no target); one that only programs them
   * (Carrera) with the PACE CAR key (the VSC holds it); a device that does neither, or none: yes */
  const targetApplies = (sc: SF.SafetyCarSettings | null | undefined, device: string | null | undefined) => {
    if (!sc || !(sc.target > 0)) return false;
    const how = DF().of(device).topSpeed;
    return how === 'live' ? false : how === 'program' ? sc.cuMode === 'pace' : true;
  };

  /** the Safety Car as it acts on this device and setup: on Carrera the virtual Safety Car writes speed words, so without "Reprogram the speed
   * during a race" (setup.cuSlow) the PACE CAR key holds the field (its words, pills and the target lap follow) */
  const onDevice = (
    sc: SF.SafetyCarSettings | null,
    device: string | null | undefined,
    setup: Record<string, unknown> | null | undefined
  ) =>
    sc && sc.cuMode === 'vsc' && !(setup && setup.cuSlow === 'on') && DF().of(device).topSpeed === 'program'
      ? { ...sc, cuMode: 'pace' as const }
      : sc;

  // ---- (FS3) the Safety Car comes by itself ----
  const AUTO_DEFAULTS = { offS: 10, cars: 2, withinS: 3, then: 'flag' };
  const AUTO_THEN = [
    ['flag', 'The Safety Car comes by itself'],
    ['card', 'A call card only']
  ];
  /** the automatic Safety Car of a race setup (Start and flags): null when the race has no Safety Car system or it is switched off */
  function autoConfig(setup: Record<string, unknown> | null | undefined, sc: SF.SafetyCarSettings | null | undefined) {
    const s = setup || {};
    if (!sc || s.scAuto === 'off') return null;
    return {
      offMs: Math.round(num(s.scAutoOff as number, AUTO_DEFAULTS.offS, 1, 600) * 1000),
      cars: Math.round(num(s.scAutoCars as number, AUTO_DEFAULTS.cars, 2, 20)),
      withinMs: Math.round(num(s.scAutoWithin as number, AUTO_DEFAULTS.withinS, 0.2, 60) * 1000),
      then: pick(s.scAutoThen as string, AUTO_THEN, AUTO_DEFAULTS.then) as 'flag' | 'card'
    };
  }
  type Auto = NonNullable<ReturnType<typeof autoConfig>>;
  /** the same from a config cleaned before (the race config, a snapshot): the numbers made safe again; null: none */
  function autoFromConfig(x: any): Auto | null {
    // any: parsed JSON, checked below
    if (!x || typeof x !== 'object') return null;
    return {
      offMs: Math.round(num(x.offMs, AUTO_DEFAULTS.offS * 1000, 1000, 600000)),
      cars: Math.round(num(x.cars, AUTO_DEFAULTS.cars, 2, 20)),
      withinMs: Math.round(num(x.withinMs, AUTO_DEFAULTS.withinS * 1000, 200, 60000)),
      then: x.then === 'card' ? 'card' : 'flag'
    };
  }
  type LedgerCar = { ledger?: SF.CarLedger; done?: boolean; retired?: boolean; scAutoAt?: number; best?: number | null } | null | undefined;
  const deslotsOf = (c: LedgerCar) => (c && c.ledger && Array.isArray(c.ledger.e) ? c.ledger.e.filter(x => x.k === 'deslot') : []);
  /**
   * A deslot of car i began at t: does it bring the Safety Car? The cars off the slot within the window before it (device deslots: withinMs;
   * Carrera's slow sectors: within win, one lap of the field) are counted with it. Gives { cars, why: 'cars' } or null
   */
  function autoAfterDeslot(cars: LedgerCar[], i: number, t: number, a: Auto | null, o: { estimate?: boolean; win?: number } = {}) {
    if (!a || !cars[i]) return null;
    const span = o.estimate ? Math.max(a.withinMs, Number(o.win) || 0) : a.withinMs;
    const with_: number[] = [i];
    cars.forEach((c, j) => {
      if (j === i || !c || c.done || c.retired) return;
      if (
        deslotsOf(c).some(
          x => (o.estimate ? x.src === 'estimate' && x.how === 'sector' : x.src === 'device') && x.at <= t && x.at >= t - span
        )
      )
        with_.push(j);
    });
    return with_.length >= a.cars ? { cars: with_.sort((p, q) => p - q), why: 'cars' } : null;
  }
  /** one car off the slot for longer than offMs (an open device deslot; a slow sector that lost that much): { car, at, why: 'long' } or null */
  function autoLong(cars: LedgerCar[], t: number, a: Auto | null) {
    if (!a) return null;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || c.done || c.retired) continue;
      const x = deslotsOf(c).pop();
      if (!x || c.scAutoAt === x.at) continue;
      const long = x.open ? t - x.at >= a.offMs : x.src === 'estimate' && x.how === 'sector' && Number(x.ms) >= a.offMs && t - x.at < 2000;
      if (long) return { car: i, at: x.at, why: 'long' };
    }
    return null;
  }

  // ---- (FS1) no overtaking under the Safety Car, checked at the line ----
  /**
   * The places car `me` gained at its crossing: before (each car's place at the last look, by index; 0 or absent: not known) and now (each
   * car's place now). The cars it passed are those that were ahead of it and are behind it now; excused(j) says a car that does not count (in
   * the pit lane, off the slot, out). Gives the indexes of the cars it passed that count
   */
  function passed(before: (number | undefined)[], now: number[], me: number, excused: (j: number) => boolean) {
    const was = before[me],
      is = now[me];
    if (!(was && was > 0) || !(is > 0) || is >= was) return [];
    const out: number[] = [];
    before.forEach((p, j) => {
      if (j === me || !(p && p > 0) || p >= was) return;
      if (now[j] > is && !excused(j)) out.push(j);
    });
    return out;
  }

  // ---- the engine: the rules above on a race (engine.ts createRace calls it) ----
  function attach(R: any, cfg: any) {
    // any: the engine's race, given its Safety Car methods here; any: the race config, read by name
    const SC = fromConfig(cfg.safetycar);
    if (!SC) return;
    const AUTO = autoFromConfig(cfg.scAuto);
    const IL = (): typeof IncidentLedgerLib => (typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger);
    const on = () => R.systemEnabled('safetycar');
    // (review FS1) the order on the track: the laps driven, then who crossed the line first; a time penalty or an adjustment is no place
    // lost on the track
    const placeOf = () => {
      const now: number[] = new Array(R.cars.length).fill(0);
      R.cars
        .map((c: SF.Car, j: number) => ({ c, j }))
        .filter(({ c }: { c: SF.Car }) => c && !c.done && !c.retired && !c.dq)
        .sort(
          (a: { c: SF.Car; j: number }, b: { c: SF.Car; j: number }) =>
            b.c.laps.length - a.c.laps.length || (Number(a.c.last) || 0) - (Number(b.c.last) || 0) || a.j - b.j
        )
        .forEach(({ j }: { j: number }, k: number) => (now[j] = k + 1));
      return now;
    };
    const remember = (now: number[]) => R.cars.forEach((c: SF.Car, j: number) => (c.scPos = now[j] || 0));
    // (FS1) a car that was passed is excused in the pit lane, off the slot, or with a deslot or a pit-lane pass since the passer's lap began;
    // and a car takes back for free a place a car took from it under this Safety Car (me.scBy: the cars that passed it)
    // (review FS2) the same overlap as the yellow overtakes (penaltyrules.ts excused): one that began before the passer's lap and ended in it
    const excusedFrom = (from: number, me: number, t: number) => (j: number) => {
      const o = R.cars[j];
      if (!o || o.done || o.retired || o.dq || o.blockAt !== null) return true;
      if ((R.cars[me].scBy || []).includes(j)) return true;
      const L = IL();
      if (L.offSince(o) !== null || L.inPitSince(o) !== null) return true;
      return L.awayBetween(o, from, t);
    };
    const owe = (i: number, j: number, t: number) => {
      const c = R.cars[i];
      R.cars[j].scBy = [...new Set([...(R.cars[j].scBy || []), i])];
      if (SC.overtake === 'points') {
        const added = SC.passPoints > 0 && R.addPoints(i, SC.passPoints, t, 'scpass');
        R.logEvent('scpass', i, t, {
          passed: j,
          passedName: R.cars[j].driverName || '',
          passedLane: R.cars[j].lane,
          points: added ? SC.passPoints : 0
        });
      } else if (SC.overtake === 'giveback') {
        c.scOwe = [...new Set([...(c.scOwe || []), j])];
        R.logEvent('scpass', i, t, {
          passed: j,
          passedName: R.cars[j].driverName || '',
          passedLane: R.cars[j].lane,
          giveback: true,
          points: 0
        });
      }
    };
    // ---- the hooks ----
    R.hook('sc', (out: boolean, t: number) => {
      if (out) {
        remember(placeOf());
        R.scSuggest = null;
        R.scAt = t; // (review FS4: a lap that began before this is not judged)
        return;
      }
      R.scAt = null;
      R.scEnding = false;
      R.scWhy = null;
      // (give it back) a place not given back by the green costs the points
      R.cars.forEach((c: SF.Car, i: number) => {
        for (const j of c.scOwe || []) {
          const added = SC.passPoints > 0 && R.addPoints(i, SC.passPoints, t, 'scpass');
          R.logEvent('scpass', i, t, {
            passed: j,
            passedName: R.cars[j].driverName || '',
            passedLane: R.cars[j].lane,
            kept: true,
            points: added ? SC.passPoints : 0
          });
        }
        delete c.scOwe;
        delete c.scPos;
        delete c.scBy;
      });
    });
    R.hook('lap', (i: number, t: number, x: { lapStart: number }) => {
      if (!on() || !R.scOut()) return;
      const now = placeOf(),
        before = R.cars.map((c: SF.Car) => c.scPos);
      // (review FS5) a race only: in practice and qualifying a better lap is no pass. (FS4) a lap that began under green, before the Safety
      // Car came out, is not judged: its crossing is the new reference
      const judged = (R.type === 'race' || R.type === 'timed') && !(Number.isFinite(R.scAt) && x.lapStart < R.scAt);
      if (SC.overtake !== 'nothing' && judged) for (const j of passed(before, now, i, excusedFrom(x.lapStart, i, t))) owe(i, j, t);
      // a place given back: the car it passed is ahead of it again
      R.cars.forEach((c: SF.Car) => {
        if (c.scOwe && c.scOwe.length) c.scOwe = c.scOwe.filter((j: number) => !(now[j] > 0 && now[j] < now[R.cars.indexOf(c)]));
      });
      remember(now);
      // (FS4) green when the leader crosses the line after "in this lap": the leader of the cars still racing (review FS7)
      const lead = R.standings().find((s: { car: SF.Car }) => !s.car.done && !s.car.retired && !s.car.dq);
      if (R.scEnding && lead && lead.index === i) R.scFlag(false, t, 'sc-restart');
    });
    const fire = (cars: number[], why: string, t: number) => {
      if (!AUTO || !on() || R.status !== 'running' || R.flag === 'red' || R.scOut()) return false;
      if (AUTO.then === 'card') {
        if (R.scSuggest) return false;
        R.scSuggest = { cars, why, t };
        R.logEvent('scsuggest', cars[0] ?? -1, t, { cars, lanes: cars.map(j => R.cars[j] && R.cars[j].lane), why });
        return true;
      }
      R.logEvent('scauto', cars[0] ?? -1, t, { cars, lanes: cars.map(j => R.cars[j] && R.cars[j].lane), why });
      R.scWhy = { cars, why };
      if (R.flag === 'yellow') {
        R.scPlain = false; // (the plain yellow of an automatic call becomes the Safety Car)
        R.scEdgeNow(t);
      } else R.scFlag(true, t, 'auto-sc');
      return true;
    };
    R.hook('deslot', (i: number, t: number, entry: SF.LedgerEntry) => {
      if (!AUTO || !entry) return;
      const est = entry.src === 'estimate';
      if (est && entry.how !== 'sector') return;
      const bests = R.cars.map((c: SF.Car) => Number(c.best)).filter((v: number) => v > 0);
      const win = bests.length ? bests.sort((a: number, b: number) => a - b)[Math.floor(bests.length / 2)] : 0;
      const got = autoAfterDeslot(R.cars, i, entry.at, AUTO, { estimate: est, win });
      if (got) fire(got.cars, 'cars', t);
      else if (est) {
        const long = autoLong(R.cars, t, AUTO);
        if (long && long.car === i) {
          R.cars[i].scAutoAt = long.at;
          fire([i], 'long', t);
        }
      }
    });
    R.hook('tick', (t: number) => {
      if (!AUTO || R.status !== 'running') return;
      const long = autoLong(
        R.cars.map((c: SF.Car) => (c && IL().offSince(c) !== null ? c : null)),
        t,
        AUTO
      );
      if (long) {
        R.cars[long.car].scAutoAt = long.at;
        fire([long.car], 'long', t);
      }
    });
    // ---- what Race Control presses ----
    /** "Only a yellow": the Safety Car goes, the yellow stays (the cars are no longer held at the pace, the lanes follow the race rules) */
    R.scDown = (t: number) => {
      if (!R.scOut()) return false;
      R.scPlain = true;
      R.scEnding = false;
      R.logEvent('scdown', -1, t, {});
      R.scEdgeNow(t);
      return true;
    };
    /** the Safety Car (from a plain yellow, or a suggestion of the call card) */
    R.scUp = (t: number) => {
      if (!on() || R.scOut() || R.flag === 'red' || !['running', 'paused'].includes(R.status)) return false;
      R.scSuggest = null;
      R.scWhy = null;
      if (R.flag === 'yellow') {
        R.scPlain = false;
        R.scEdgeNow(t);
      } else R.scFlag(true, t, 'director');
      return true;
    };
    /** a suggestion of the call card that is not taken */
    R.scDismiss = (t: number) => {
      if (!R.scSuggest) return false;
      R.scSuggest = null;
      R.logEvent('scsuggestend', -1, t, {});
      return true;
    };
    /** (FS4) "Safety Car in this lap": green when the leader next crosses the line */
    R.scInThisLap = (t: number) => {
      if (!R.scOut() || R.scEnding) return false;
      R.scEnding = true;
      R.logEvent('scinlap', -1, t, {});
      return true;
    };
    /** what the screens show of the Safety Car: out, why, the package, ending */
    R.scState = () => {
      const out = R.scOut();
      return {
        out,
        plain: R.flag === 'yellow' && !!R.scPlain,
        ending: !!R.scEnding,
        auto: out && R.scWhy ? { cars: R.scWhy.cars || [], why: R.scWhy.why || '' } : null,
        suggest: R.scSuggest || null,
        pace: SC.pace,
        lanes: SC.lanes,
        overtake: SC.overtake,
        passPoints: SC.passPoints,
        pit: SC.pit,
        device: String(cfg.device || ''),
        cuMode: SC.cuMode,
        target: targetApplies(SC, cfg.device) ? SC.target : 0
      };
    };
  }

  // ---- words ----
  /** the package in one line: "pace 45 %, lanes locked, a place gained at the line costs 2 points" */
  function packageText(sc: SF.SafetyCarSettings | null | undefined, device?: string) {
    if (!sc) return '';
    const p = packageOf(sc as unknown as Record<string, unknown>),
      f = DF().of(device);
    const parts = [
      f.topSpeed === 'program'
        ? p.cuMode === 'pace'
          ? 'the PACE CAR key holds the field'
          : 'the virtual Safety Car: every car one speed level down'
        : `every car at ${p.pace} %`,
      // (no device given: the package as it is set)
      DF().isDevice(device) && !f.lockLanes ? '' : p.lanes === 'locked' ? 'lanes locked' : 'lane changes allowed',
      p.overtake === 'points'
        ? `a place gained at the line costs ${p.passPoints} penalty point${p.passPoints === 1 ? '' : 's'}`
        : p.overtake === 'giveback'
          ? `a place gained at the line must be given back (${p.passPoints} point${p.passPoints === 1 ? '' : 's'} if not)`
          : 'overtaking is not checked'
    ];
    return parts.filter(Boolean).join(', ');
  }
  /** the new events of the race log, in words */
  function moreEventText(e: (SF.RaceEvent & Record<string, any>) | null | undefined) {
    // any: a race event of this file (its fields are read by name)
    if (!e) return '';
    // (review FS13) a car by its lane, as every screen names it (the event's lane, lanes, passedLane)
    const who = (lane: unknown) => (Number.isInteger(lane) && (lane as number) >= 0 ? `car ${(lane as number) + 1}` : '');
    const cars = () => ((Array.isArray(e.lanes) ? e.lanes : e.cars) || []).map(who).join(' and ');
    const pts = (n: number) => ` (${n} penalty point${n === 1 ? '' : 's'})`;
    switch (e.type) {
      case 'scauto':
        return e.why === 'long' ? `Safety Car: ${who(e.lane)} off the slot too long` : `Safety Car: ${cars()} off together`;
      case 'scsuggest':
        return `Safety Car suggested: ${e.why === 'long' ? who(e.lane) + ' off the slot too long' : cars() + ' off together'}`;
      case 'scsuggestend':
        return 'Safety Car suggestion dismissed';
      case 'scdown':
        return 'Only a yellow: the Safety Car goes in, the yellow stays';
      case 'scinlap':
        return 'Safety Car in this lap: green when the leader crosses the line';
      case 'scpass':
        return e.giveback
          ? `${e.driverName || who(e.lane)} passed ${e.passedName || who(e.passedLane)} under the Safety Car: give the place back`
          : e.kept
            ? `${e.driverName || who(e.lane)} kept the place taken from ${e.passedName || who(e.passedLane)} under the Safety Car${e.points ? pts(e.points) : ''}`
            : `${e.driverName || who(e.lane)} passed ${e.passedName || who(e.passedLane)} under the Safety Car${e.points ? pts(e.points) : ''}`;
      default:
        return '';
    }
  }

  // (the race setup's summary "What an incident costs", incidentledger.ts) the lines of the Safety Car: a place gained under it, and the
  // incident that brings it by itself
  const IL0 = typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger;
  if (IL0 && IL0.costs)
    IL0.costs.add('safetycar', 'Safety Car', (o: SF.IncidentCostInput) => {
      const rec = o.setup && o.setup.safetyCar ? o.find('safetycarsystems', o.setup.safetyCar) : null,
        sc = rec ? clean(rec) : null;
      if (!sc) return null;
      const out: SF.IncidentCostLine[] = [];
      if (sc.overtake !== 'nothing')
        out.push({
          system: 'Safety Car',
          incident: 'A place gained at the line under the Safety Car',
          cost:
            sc.overtake === 'points'
              ? `${sc.passPoints} penalty point${sc.passPoints === 1 ? '' : 's'}`
              : `give it back, or ${sc.passPoints} penalty point${sc.passPoints === 1 ? '' : 's'}`
        });
      const a = autoConfig(o.setup as Record<string, unknown>, sc);
      if (a)
        out.push({
          system: 'Safety Car',
          incident: `${a.cars} cars off within ${a.withinMs / 1000} s, or one off over ${a.offMs / 1000} s`,
          cost: a.then === 'flag' ? 'the Safety Car comes out' : 'a call card suggests the Safety Car'
        });
      return out;
    });

  const api = {
    DEFAULTS,
    OVERTAKE,
    CU_MODES,
    AUTO_DEFAULTS,
    AUTO_THEN,
    packageOf,
    targetApplies,
    onDevice,
    autoConfig,
    autoFromConfig,
    autoAfterDeslot,
    autoLong,
    passed,
    attach,
    packageText,
    moreEventText,
    MAX_PIT,
    defaults,
    clean,
    fromConfig,
    factor,
    rulesText,
    eventText,
    secText,
    MAX_FLAGS,
    RND_MODES,
    RND_LENGTHS,
    RND_ENDS,
    RND_DEFAULTS,
    cleanRandom,
    randomFromConfig,
    unitOf,
    roll,
    randomText,
    randomEventText
  };
  root.SafetyCar = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SafetyCar: typeof SafetyCarLib;
