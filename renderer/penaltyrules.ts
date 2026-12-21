// SlotForge Grid, race systems rework (docs/previews/race-systems-damage-penalties.html, option A of each): the penalty rules that read the
// incident ledger (incidentledger.ts) and the device, so Race Control does the policing with nobody watching:
//   DP5 / DP9  the device holds a car in the pit lane for its work: a stop-go, a repair (and a failure), a tyre change. oXigen: from
//              the moment it stands (the trigger at 0 in the pit lane), Carrera (host throttle, cuHold): from the pit entry. Each kind of work
//              is a key of the shared hold API (pithold.ts, beside the swap, the refuelling and the spare engine); car control holds the car
//              while any is on (its 'pithold' source, 0 %, also with car control off), so "left early" cannot happen
//   DP6        the deslot limit: the first deslots of a race are free, then each costs penalty points
//   DP7        the repeat offender: N deslots within M laps slow the car (the slow-down penalty O7), or give a drive-through (a device that
//              cannot slow a car while it drives, devicefacts.ts 'slowCar', or the setup's choice)
//   DP8        a drive-through is served by a pass of the pit lane (pit in → out) within N laps of the call; not served, it becomes a stop-go
//              of a few seconds. oXigen limits the car's pit-lane speed while it has one to serve; Carrera drives it through (carrerarace.ts)
//   DP10       a jump start by car: oXigen a trigger over N % while the lights are red (oxigenlink.ts); Carrera the CU's lamp, picked on the
//              jump-start card (cuJumpRule). The rule is applied when the race starts
//   DP11       a place gained at the line under a plain yellow costs points (or must be given back by the next crossing), unless the car
//              passed was in the pit lane or off the slot. Judged by the times of both crossings once both can have been reported, and not at all
//              when they are too close to tell apart on this device (crossorder.ts); it replaces the plain yellow's lap-time target where a device times the laps. Under
//              the Safety Car its own package judges the places instead (safetycar.ts FS1), so a pass is penalised once
// The contact cards (DP3) live in the engine's call list (engine.ts R.contactCall); their points are the Damage System's (damage.ts).
// The engine calls these with itself (R) at its moments (a deslot, a crossing, its tick, the start), so the rules stay here, small edits there.
// Pure over the engine's state; tested in Node with the virtual devices (tests/penaltyrules.test.ts).
const PenaltyRulesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const IL = (): typeof IncidentLedgerLib => (typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger);
  const Dm = (): typeof DamageLib => (typeof module !== 'undefined' ? require!('./damage.js') : root.Damage);
  // any: the race engine (engine.ts createRace): its cars, events and methods, read and called as they are
  type Eng = any;
  type Opts = SF.PenaltyRules;
  const num = (v: unknown, d: number, lo: number, hi: number) =>
    v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Math.max(lo, Math.min(hi, Number(v)));
  const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
  const DF = (): typeof DeviceFactsLib => root.DeviceFacts || require!('./devicefacts.js');
  /** the defaults of the preview (option A) */
  const DEFAULTS = {
    free: 3,
    points: 2,
    repeatCount: 3,
    repeatLaps: 5,
    repeatPct: 85,
    repeatFor: 2,
    dtLaps: 3,
    dtStopGo: 5,
    stopGo: 10,
    jumpPct: 15,
    jumpSecs: 5,
    yellowPoints: 2,
    pitPct: 35
  };

  /** the jump start rule of a setup on a device: a drive-through where a pit lane sees a car drive through it (the default there); on a pit zone
   * or without a pit lane time added, also for a setup made for other hardware (Scalextric Pro; around the powerbase it can be chosen) */
  function jumpRuleOf(v: unknown, f: SF.DeviceRaceFacts) {
    const rule = pick(v, ['none', 'time', 'drive', 'points'] as const, f.pit === 'lane' ? 'drive' : 'time');
    return rule === 'drive' && (f.pit === 'zone' || f.pit === 'none') ? 'time' : rule;
  }

  // ---- the setup ----
  /**
   * The rules of a race. penalty: the race's penalty system record (null: none, so no deslot limit and no repeat offender); setup: the race
   * setup (the jump start, the yellow overtakes, the device's holds); device: the timing device of the race ('' or 'none': none). What the
   * device does comes from its list (devicefacts.ts)
   */
  function options(o: { penalty?: Record<string, unknown> | null; setup?: Record<string, unknown> | null; device?: string | null }): Opts {
    const p = o.penalty && typeof o.penalty === 'object' ? o.penalty : null,
      s = o.setup || {},
      f = DF().of(o.device, s),
      device = f.laps ? String(o.device) : '';
    const deslots = p
      ? {
          free: Math.round(num(p.deslotFree, DEFAULTS.free, 0, 999)),
          points: Math.round(num(p.deslotPenPoints, DEFAULTS.points, 0, 99)),
          repeat: {
            count: Math.round(num(p.repeatCount, DEFAULTS.repeatCount, 0, 99)),
            laps: Math.round(num(p.repeatLaps, DEFAULTS.repeatLaps, 1, 999)),
            act: pick(p.repeatAct, ['slow', 'drive', 'points'] as const, 'slow'),
            pct: Math.round(num(p.repeatPct, DEFAULTS.repeatPct, 5, 100)),
            for: Math.round(num(p.repeatFor, DEFAULTS.repeatFor, 1, 99))
          }
        }
      : null;
    const jump = DF().use(f, 'jumpRule')
      ? {
          rule: jumpRuleOf(s.oxJumpRule, f),
          secs: num(s.oxJumpSecs, DEFAULTS.jumpSecs, 1, 60),
          pct: num(s.oxJumpPct, DEFAULTS.jumpPct, 1, 100)
        }
      : f.jumpStart === 'device'
        ? {
            rule: pick(s.cuJumpRule, ['none', 'time', 'drive', 'points'] as const, 'none'),
            secs: num(s.cuJumpSecs, DEFAULTS.jumpSecs, 1, 60),
            pct: DEFAULTS.jumpPct
          }
        : { rule: 'none' as const, secs: DEFAULTS.jumpSecs, pct: DEFAULTS.jumpPct };
    return {
      device,
      deslots,
      dt: {
        laps: Math.round(num(p && p.dtLaps, DEFAULTS.dtLaps, 1, 99)),
        stopgo: num(p && p.dtStopGo, DEFAULTS.dtStopGo, 1, 600)
      },
      jump,
      yellow: device
        ? { rule: pick(s.yellowPass, ['none', 'points', 'back'] as const, 'points'), points: Math.round(num(s.yellowPassPoints, 2, 0, 99)) }
        : { rule: 'none', points: 0 },
      hold: f.stopCar,
      stand: f.pitStand === 'seen' ? 'seen' : 'entry',
      slowCar: DF().use(f, 'slowCar'),
      pitLimit: f.pitSpeed === 'limit',
      // (review DP2) deslots known only from the sectors: a pass waits for the next one
      waits: !f.deslots && f.sectors > 0,
      pitPct: num(s.oxPitSpeed, DEFAULTS.pitPct, 5, 100)
    };
  }
  /** the rules of a race engine (cfg.pr), null in a race that has none (a practice, a qualifying, an old saved race) */
  const of = (R: Eng): Opts | null => (R && R.cfg && R.cfg.pr && (R.type === 'race' || R.type === 'timed') ? R.cfg.pr : null);
  const stateOf = (c: SF.Car): SF.CarPenaltyState => c.dpen || (c.dpen = {});
  const penOn = (R: Eng) => !!(R.penalty && R.penalty.on) && (!R.systemOn || R.systemOn('penalty'));

  /** a penalty system on this device: a special penalty that slows the car down is a drive-through where a car cannot be slowed while it drives */
  function penaltyOn<T extends { types?: SF.PenaltyType[] } | null | undefined>(pen: T, device: string | null | undefined): T {
    if (!pen || !Array.isArray(pen.types) || !pen.types.some(t => t.effect === 'slow') || DF().use(device, 'slowCar')) return pen;
    return { ...pen, types: pen.types.map(t => (t.effect === 'slow' ? { ...t, effect: 'drive' as const } : t)) };
  }

  // ---- a drive-through (DP8) ----
  /** car i gets a drive-through, served by a pass of the pit lane within the rules' laps. why: 'repeat', 'jump' */
  function driveThrough(R: Eng, i: number, t: number, name: string, why: string) {
    const c = R.cars[i],
      P = of(R);
    if (!c || c.done || !P) return false;
    c.pending.push({
      name,
      kind: 'drivethrough',
      seconds: 0,
      extra: 0,
      unserved: 0,
      mandatory: true,
      at: t,
      why,
      ...(P.device ? { dueLap: c.laps.length + P.dt.laps } : {})
    });
    R.logEvent('assigned', i, t, { name, automatic: true, kind: 'drivethrough', why });
    return true;
  }
  /** a drive-through that was not served by its lap becomes a stop-go (the car crossed the line: laps driven now) */
  function dtCheck(R: Eng, i: number, t: number) {
    const c = R.cars[i],
      P = of(R);
    if (!c || !P) return;
    for (const p of c.pending as SF.PendingPenalty[])
      if (p.kind === 'drivethrough' && Number.isInteger(p.dueLap) && c.laps.length > (p.dueLap as number) && c.blockAt === null) {
        const was = p.name;
        p.kind = 'stopgo';
        p.seconds = P.dt.stopgo;
        p.name = `${was} · not served: stop-go ${P.dt.stopgo} s`;
        delete p.dueLap;
        R.logEvent('dtunserved', i, t, { name: was, seconds: P.dt.stopgo, lap: c.laps.length });
      }
  }
  /** the laps left to serve a drive-through of car c (0: this lap), null when it has none due */
  function dtLeft(c: SF.Car | null | undefined): number | null {
    if (!c || !Array.isArray(c.pending)) return null;
    const p = c.pending.find(x => x.kind === 'drivethrough' && Number.isInteger(x.dueLap));
    return p ? Math.max(0, (p.dueLap as number) - c.laps.length) : null;
  }

  // ---- the deslot limit and the repeat offender (DP6, DP7) ----
  /** the free deslots of car i now: the setup's base × the wet factor (WT2) + a protected rookie's more (BC3), from the engine's one place
   * for a deslot's cost (engine.ts deslotRules). A share (4.5) is fine: the count is whole, so the 5th deslot is the first that costs */
  function freeOf(R: Eng, i: number, base: number) {
    const f = typeof R.deslotRules === 'function' ? R.deslotRules(i) : null;
    return f ? base * f.freeX + f.freePlus : base;
  }
  /** car i had a deslot at t (a device deslot as it left the slot, or an estimated one): the limit's points and the repeat offender */
  function deslot(R: Eng, i: number, t: number) {
    const P = of(R),
      c = R.cars[i];
    if (!P || !P.deslots || !c || c.done || R.status !== 'running' || !penOn(R)) return;
    const all = IL().deslotsSince(c),
      n = all.length,
      D = P.deslots,
      free = freeOf(R, i, D.free);
    if (n > free && D.points > 0) {
      const added = R.addPoints(i, D.points, t, 'deslots');
      R.logEvent('deslotlimit', i, t, { n, free, points: added ? D.points : 0 });
    }
    const rp = D.repeat;
    if (rp.count > 0) {
      const st = stateOf(c),
        lapNow = c.laps.length,
        recent = all.filter((x, k) => k >= (st.rep || 0) && x.lap > lapNow - rp.laps);
      if (recent.length >= rp.count) {
        st.rep = n;
        const act = rp.act === 'slow' && !P.slowCar ? 'drive' : rp.act; // (a car that cannot be slowed while it drives: a drive-through)
        if (act === 'slow') c.slowPen = { pct: rp.pct, until: lapNow + rp.for, name: 'Repeat offender' };
        else if (act === 'drive') driveThrough(R, i, t, 'Drive-through · repeat offender', 'repeat');
        R.logEvent('repeatoffender', i, t, {
          n: recent.length,
          laps: rp.laps,
          act,
          ...(act === 'slow' ? { pct: rp.pct, for: rp.for } : {})
        });
      }
    }
  }

  // ---- the line: the drive-through's lap, the yellow overtakes (DP8, DP11) ----
  const CO = (): typeof CrossOrderLib => (typeof module !== 'undefined' ? require!('./crossorder.js') : root.CrossOrder);
  /** car j was in the pit lane or off the slot at some time from `from` to t (its ledger), or stood in the pits then */
  function excused(c: SF.Car, from: number, t: number) {
    if (c.blockAt !== null && c.blockAt !== undefined && c.blockAt <= t) return true;
    return IL().awayBetween(c, from, t);
  }
  /** car i crossed the line at t and its lap counted (lapStart: when the lap began): the drive-through's lap, and the yellow overtakes. Who was
   * ahead is told by the times of the crossings, never by the order a device reported them in (crossorder.ts) */
  function lap(R: Eng, i: number, t: number, lapStart: number) {
    const P = of(R),
      c = R.cars[i];
    if (!P || !c) return;
    dtCheck(R, i, t);
    const st = stateOf(c),
      n = c.laps.length;
    if (P.yellow.rule === 'none' || !penOn(R)) return;
    // a place to give back: given back when the car passed crossed this lap before this car did
    if (st.back && st.back.length) {
      const list = st.back;
      delete st.back;
      for (const b of list) {
        const o = R.cars[b.car];
        // (judged at the next crossing only)
        if (o && !o.retired && !o.dq && n <= b.lap + 1 && !(o.done && CO().at(o, n) === null))
          CO().ask(R, b.car, { k: 'back', by: i, n, t, from: lapStart, lap: b.lap });
      }
    }
    // (one rule for a place gained under yellow) while the Safety Car is out its own package judges the places at the line (safetycar.ts FS1:
    // points, give it back, or nothing); this rule judges a plain yellow. A pass is never judged twice
    if (!(R.flag === 'yellow' && R.yellowAt !== null && lapStart >= R.yellowAt) || (typeof R.scOut === 'function' && R.scOut())) return;
    // (review DP2) Carrera knows a deslot only from a slow sector or lap, which ends after the car passed was passed: the verdict waits for its
    // next sector or crossing (P.waits)
    CO().gained(R, 'yellow', i, n, t, lapStart, { wait: P.waits });
  }
  /** car i may have gained a place on car j under a plain yellow in its lap w.n: give it back, or the points, unless car j was in the pit lane or
   * off the slot in that lap (a deslot estimated in the lap it was passed in too) */
  function yellowVerdict(R: Eng, i: number, j: number, w: SF.PlaceWait, gained: boolean) {
    const P = of(R),
      c = R.cars[i],
      o = R.cars[j],
      { n, t } = w;
    if (!gained || !P || !c || c.retired || c.dq || P.yellow.rule === 'none' || !penOn(R)) return;
    if (excused(o, w.from, t)) return;
    if (
      IL()
        .entriesOf(o)
        .some(x => x.k === 'deslot' && x.lap === n - 1)
    )
      return;
    const st = stateOf(c);
    if (P.yellow.rule === 'back') {
      (st.back || (st.back = [])).push({ car: j, lap: n });
      R.logEvent('yellowpass', i, t, { passed: j, lap: n, points: 0, back: true });
    } else if (P.yellow.points > 0) {
      const added = R.addPoints(i, P.yellow.points, t, 'yellowpass');
      R.logEvent('yellowpass', i, t, { passed: j, lap: n, points: added ? P.yellow.points : 0 });
    }
  }
  /** a place to give back: car i is still ahead of car j at its next crossing (kept), or not */
  function backVerdict(R: Eng, i: number, j: number, w: SF.PlaceWait, kept: boolean) {
    const P = of(R),
      c = R.cars[i];
    if (!kept || !P || !c || c.retired || c.dq || P.yellow.rule === 'none' || !penOn(R)) return;
    const added = R.addPoints(i, P.yellow.points, w.t, 'yellowpass');
    R.logEvent('yellowpass', i, w.t, { passed: j, lap: w.lap, points: added ? P.yellow.points : 0, kept: true });
  }
  /** a plain yellow's lap-time target is left out: a device times the laps and the yellow overtakes are judged instead (DP11; the Safety
   * Car's own target follows its package, safetycar.ts targetApplies) */
  const yellowByPlaces = (R: Eng) => {
    const P = of(R);
    return !!P && P.yellow.rule !== 'none' && penOn(R); // (review DP8: without a penalty system the yellow keeps its lap-time target)
  };

  /** the race engine asks these rules about a place gained at the line (engine.ts R.placeJudge, crossorder.ts) */
  function attach(R: Eng) {
    R.placeJudge.yellow = (by: number, j: number, w: SF.PlaceWait, gained: boolean) => yellowVerdict(R, by, j, w, gained);
    R.placeJudge.back = (by: number, j: number, w: SF.PlaceWait, gained: boolean) => backVerdict(R, by, j, w, gained);
  }

  // ---- the jump start (DP10) ----
  /** car i moved before green (the device saw it); the rule is applied when the race starts (now when it already runs). Once a start */
  function jump(R: Eng, i: number, t: number) {
    const P = of(R),
      c = R.cars[i];
    if (!P || !c || P.jump.rule === 'none') return false;
    const st = stateOf(c);
    const restart = R.status === 'paused'; // (Carrera: the restart lights after a pause or a red flag run on its own lights, which catch a jump start)
    if (st.jump && !(restart && st.jumpDone)) return false;
    st.jump = true;
    if (restart) delete st.jumpDone;
    R.logEvent('jumpstart', i, t, { rule: P.jump.rule, ...(P.jump.rule === 'time' ? { secs: P.jump.secs } : {}) });
    if (R.status === 'running' || restart) applyJump(R, i, t);
    return true;
  }
  function applyJump(R: Eng, i: number, t: number) {
    const P = of(R)!,
      c = R.cars[i],
      st = stateOf(c);
    if (st.jumpDone) return;
    st.jumpDone = true;
    if (P.jump.rule === 'time') c.extraMs = (c.extraMs || 0) + P.jump.secs * 1000;
    else if (P.jump.rule === 'drive') driveThrough(R, i, t, 'Drive-through · jump start', 'jump');
    else if (P.jump.rule === 'points' && penOn(R)) R.addPoints(i, 1, t, 'jump');
  }
  /** (review DP6) the start lights were aborted: the jump starts seen in them are forgotten, the next lights catch them again */
  function cancelStart(R: Eng) {
    if (!R || !Array.isArray(R.cars)) return;
    R.cars.forEach((c: SF.Car) => {
      if (c && c.dpen) {
        delete c.dpen.jump;
        delete c.dpen.jumpDone;
      }
    });
  }
  /** the race starts: the jump starts seen during the lights get their rule */
  function start(R: Eng, t: number) {
    if (!of(R)) return;
    R.cars.forEach((c: SF.Car, i: number) => {
      if (c.dpen && c.dpen.jump && !c.dpen.jumpDone) applyJump(R, i, t);
    });
  }

  // ---- the work holds (DP5, DP9) and the car's damage cap (DP4) ----
  // The device holds the car under the shared hold API (pithold.ts, car.holds), one key per kind of work: 'stopgo', 'repair' (a damage
  // level or a failure), 'tyres'. The driver swap holds under 'swap' (engine.ts enSensor), the held refuelling under 'refuel' (engine.ts
  // FF3), the spare engine under 'engine' (resources.ts): car control holds the car once (its 'pithold' source) while any key is on, and the
  // car moves when the last one is freed. The times are on the race's clock (t), as every hold's
  const PH = (): typeof PitHoldLib => (typeof module !== 'undefined' ? require!('./pithold.js') : root.PitHold);
  /** what holds car i in the pit lane, from `from` (the moment it stood, race clock): the keys and until when, or [] */
  function holdNeed(R: Eng, i: number, t: number, from: number) {
    const c = R.cars[i],
      out: { key: string; until: number; label: string; out?: boolean }[] = [];
    const stopGo = (c.pending as SF.PendingPenalty[])
      .filter(p => p.kind === 'stopgo' && !p.afterFinish)
      .reduce((a, p) => a + p.seconds * 1000, 0);
    if (stopGo > 0) out.push({ key: 'stopgo', until: from + stopGo, label: `Stop-go ${Math.round(stopGo / 100) / 10} s` });
    // the repair comes after the stop-go (one after the other, as the preview says)
    let rms = 0,
      rlabel = '';
    const d = R.damageOf ? R.damageOf(i, t) : null;
    // (review DP5) a level (or a failure) that puts the car out: it is held from the pit entry until it is put out, also when it does not stop
    const fo = c.fail && R.failures ? R.failures.list[c.fail.k] : null,
      outBy =
        d && (d.action === 'retire' || d.action === 'dq')
          ? d.name
          : fo && (fo.action === 'retire' || fo.action === 'dq')
            ? fo.name || c.fail!.name
            : '';
    if (outBy && d && d.standLeft !== null && d.standLeft > 0 && !d.out) {
      out.push({ key: 'repair', until: t + d.standLeft, label: String(outBy || 'Out'), out: true });
    } else if (outBy) {
      /* (put out already, or no time known yet) */
    } else if (d && d.standLeft !== null && d.standLeft > 0 && d.action === 'repair') {
      const lv = R.damage.levels[d.level];
      rms = lv ? lv.ms : d.standLeft;
      rlabel = `Repair ${d.name.replace(/ damage$/i, '')}`;
    } else if (c.fail && R.failures && c.repairedAt !== c.blockAt) {
      const fj = R.failures.list[c.fail.k];
      if (fj && fj.ms > 0 && (fj.action || 'repair') === 'repair') {
        rms = fj.ms;
        rlabel = `Repair ${c.fail.name || 'failure'}`;
      }
    }
    if (rms > 0) {
      // (never before the engine's own repair is done: it counts from the pit entry plus the pit hold time, and a car let go before that
      // would leave with its damage)
      const until = Math.max(from + stopGo + rms, d && d.standLeft !== null && d.standLeft > 0 ? t + d.standLeft : 0);
      out.push({ key: 'repair', until, label: rlabel });
    }
    const tw = R.twOf ? R.twOf(i, t) : null;
    if (tw && tw.fitting && Number(tw.fitLeft) > 0) out.push({ key: 'tyres', until: t + Number(tw.fitLeft), label: 'Tyre change' });
    return out.filter(x => x.until > t);
  }
  /** the device holds the pit work: oXigen (and Carrera with host throttle holds) by the rules, or a held refuelling (FF3) on its own */
  const holdsWork = (R: Eng, P: Opts | null) => !!((P && P.hold) || (typeof R.refuelHeld === 'function' && R.refuelHeld()));
  /** every car: the device's holds in the pit lane (car.holds), the damage cap (car.dmgCap) and a drive-through's pit-lane speed (car.dtPit) */
  /** (review DP3) where the device holds the pit work: the moment a stop-go of car c counts from (oXigen the standstill in the pit lane, Carrera
   * the pit entry), null while it does not stand; undefined where the device does not hold the work (a stop-go counts from the pit entry) */
  function stopGoFrom(R: Eng, c: SF.Car): number | null | undefined {
    const P = of(R);
    if ((R.pitControl && R.pitControl.mode && R.pitControl.mode !== 'follow') || !holdsWork(R, P)) return undefined;
    if (!c || c.blockAt === null || c.blockAt === undefined) return null;
    if (P && P.stand !== 'seen') return c.blockAt; // (no rules: a held refuelling, which sees the car stand)
    const s = IL().standingSince(c);
    return s === null || s === undefined ? null : Math.max(c.blockAt, s);
  }
  function tick(R: Eng, t: number) {
    const P = of(R);
    const held = !!(R.pitControl && R.pitControl.mode && R.pitControl.mode !== 'follow'); // (a Service Stop holds the car itself)
    const work = !held && holdsWork(R, P);
    R.cars.forEach((c: SF.Car, i: number) => {
      if (!c) return;
      const cap = R.damage ? Dm().capOf(R.damage, c.dmgLvl) : null;
      if (JSON.stringify(cap) !== JSON.stringify(c.dmgCap ?? null)) c.dmgCap = cap;
      if (P) {
        const dt = P.pitLimit && dtLeft(c) !== null && !c.done ? P.pitPct : null;
        if (dt !== (c.dtPit ?? null)) c.dtPit = dt;
      }
      if (!work || R.status !== 'running') return; // (a pause keeps the holds: they move with the race's clock)
      if (c.blockAt === null || c.done) return; // (the stop's end frees every hold: engine.ts closePit)
      const st = stateOf(c);
      // (review DP4) the work of a stop is looked at every tick: work that starts later in the stop (the tyre change after the pit hold
      // time) is held too. Each kind once a stop (st.hk): a hold that ended is not made again
      if (st.held !== c.blockAt) {
        st.held = c.blockAt;
        st.hk = [];
      }
      // oXigen: from the moment the car stands (the trigger at 0 in the pit lane); Carrera: from the pit entry
      const standAt = !P || P.stand === 'seen' ? IL().standingSince(c) : c.blockAt;
      const from = standAt === null || standAt === undefined ? null : Math.min(t, standAt);
      const had = st.hk || (st.hk = []);
      const need = holdNeed(R, i, t, from ?? c.blockAt).filter(x => (x.out || from !== null) && !had.includes(x.key));
      if (!need.length) return;
      for (const x of need) {
        had.push(x.key);
        PH().hold(c, x.key, x.out ? c.blockAt : (from as number), { until: x.until, why: x.label });
      }
      const at = need[0].out ? c.blockAt : (from as number),
        until = Math.max(...need.map(x => x.until));
      R.logEvent('workhold', i, t, {
        why: need[0].key,
        label: need.map(x => x.label).join(', then '),
        ms: Math.round(until - at)
      });
    });
  }
  /** what a screen shows of the holds of car c at t (race clock): the words, the seconds left (of the longest), null when it is not held.
   * skip: keys another chip shows (Race Control's refuelling chip, with its Release button) */
  function holdView(c: SF.Car | null | undefined, t: number, skip: string[] = []) {
    if (!c || !c.holds) return null;
    const keys = PH()
      .heldBy(c)
      .filter(k => !skip.includes(k));
    if (!keys.length) return null;
    const lefts = keys.map(k => PH().left(c, k, t)),
      known = lefts.filter((x): x is number => x !== null),
      left = known.length === lefts.length ? Math.max(...known) : null;
    // (review DP10) a repair says its level as the hold stored it ("Repair Light")
    const label = keys
      .map(k => {
        const why = c.holds && c.holds[k] && c.holds[k].why;
        return k === 'repair' && why ? why : PH().holdText(k);
      })
      .join(', ');
    return { why: keys[0], keys, label, left, text: left === null ? `${label} · held` : `${label} · held ${Math.ceil(left / 1000)} s` };
  }

  // ---- what Race Control and the widgets show: the penalty state of a car ----
  /** the chips of a car's penalty state (Race Control's running order, the Race Director page, the penalty widget). t: the race's clock; zone: the pits
   * are a zone after the line (Scalextric Pro), where a drive-through is a slow pass of it */
  function chipsOf(c: SF.Car | null | undefined, t: number, o: { skip?: string[]; zone?: boolean } = {}): { text: string; kind: string }[] {
    if (!c) return [];
    const out: { text: string; kind: string }[] = [];
    const h = holdView(c, t, o.skip || []);
    if (h) out.push({ text: h.text, kind: 'slow' });
    const dt = (c.pending || []).find(p => p.kind === 'drivethrough');
    if (dt) {
      const left = dtLeft(c);
      out.push(
        c.blockAt !== null && c.blockAt !== undefined
          ? { text: 'Drive-through · in the pit lane', kind: 'pit' }
          : {
              text: `Drive-through due${o.zone ? ' · slowly through the pit zone' : ''}${left === null ? '' : left === 0 ? ' · this lap' : ` · ${left} lap${left === 1 ? '' : 's'} left`}`,
              kind: 'call'
            }
      );
    }
    const sg = (c.pending || []).find(p => p.kind === 'stopgo' && !p.afterFinish);
    if (sg && !h) out.push({ text: `Stop-go ${sg.seconds} s due`, kind: 'call' });
    return out;
  }

  // ---- the contact card (DP3): what Race Control and the Race Director page show of it ----
  /** the two cars of a contact card, their time off the slot and their deslot points, and how far apart they left: null for another call */
  function contactInfo(R: Eng, call: SF.RaceCall | null | undefined) {
    if (!R || !call || !call.contact) return null;
    const one = (i: number) => {
      const c = R.cars[i];
      if (!c) return null;
      let best: SF.LedgerEntry | null = null;
      for (const x of IL().deslotsSince(c)) if (Math.abs(x.at - call.t) <= IL().CONTACT_MS + 50 && (!best || x.at > best.at)) best = x;
      // (a screen without the ledger, the Race Director page: the time off the card kept)
      const kept = call.contact!.off && Number.isFinite(call.contact!.off[i]) ? call.contact!.off[i] : null;
      const ms = best ? IL().offTimeOf(best) : kept;
      const entry: SF.LedgerEntry | null = best || (ms !== null ? { k: 'deslot', at: call.t, lap: 0, src: 'device', ms } : null);
      return {
        i,
        lane: c.lane as number,
        name: String(c.driverName || ''),
        at: best ? best.at : null,
        off: ms,
        // (the deslot's damage points as the engine counts them: × the wet and the rookie factors, engine.ts deslotRules)
        points:
          entry && R.damage
            ? Math.round(Dm().deslotCost(R.damage, entry) * (typeof R.deslotRules === 'function' ? R.deslotRules(i).points : 1) * 100) / 100
            : 0,
        word: entry && R.damage ? Dm().deslotWord(R.damage, ms) : ''
      };
    };
    const a = one(call.car),
      b = one(call.contact.with);
    if (!a || !b) return null;
    const apart = a.at !== null && b.at !== null ? Math.abs(a.at - b.at) : Number(call.contact.apart) || 0;
    return { a, b, apart, lap: call.contact.lap, points: R.damage ? R.damage.contactPoints : 0 };
  }

  // ---- the race setup's summary "What an incident costs" (IncidentLedger.costs) ----
  function costLines(o: SF.IncidentCostInput): SF.IncidentCostLine[] {
    const s = o.setup || {},
      penRec = s.penaltySystem ? o.find('penaltysystems', s.penaltySystem) : null,
      out: SF.IncidentCostLine[] = [],
      // (the timing hardware in use: what a repeat offender gets there; none chosen: as the system says)
      device = DF().chosen(),
      slows = !DF().isDevice(device) || DF().use(device, 'slowCar');
    const P = options({ penalty: penRec, setup: s as Record<string, unknown>, device });
    const pl = (n: number) => `${n} penalty point${n === 1 ? '' : 's'}`;
    if (P.deslots) {
      const D = P.deslots;
      if (D.points > 0) out.push({ system: 'Penalties', incident: `A deslot after the first ${D.free} of the race`, cost: pl(D.points) });
      if (D.repeat.count > 0)
        out.push({
          system: 'Penalties',
          incident: `${D.repeat.count} deslots within ${D.repeat.laps} laps (repeat offender)`,
          cost:
            D.repeat.act === 'slow' && slows
              ? `slowed to ${D.repeat.pct} % for ${D.repeat.for} lap${D.repeat.for === 1 ? '' : 's'}${DF().isDevice(device) ? '' : ' (a drive-through where a car cannot be slowed)'}`
              : D.repeat.act !== 'points'
                ? 'a drive-through'
                : 'the deslot points only'
        });
      out.push({
        system: 'Penalties',
        incident: `A drive-through not served within ${P.dt.laps} laps`,
        cost: `a stop-go of ${P.dt.stopgo} s`
      });
    }
    const jd = DF().of(device, s as Record<string, unknown>),
      jr = s.oxJumpRule && DF().use(jd, 'jumpRule') ? jumpRuleOf(s.oxJumpRule, jd) : String(s.oxJumpRule || s.cuJumpRule || '');
    if (jr === 'time' || jr === 'drive' || jr === 'points')
      out.push({
        system: 'Start',
        incident: 'A jump start',
        cost: jr === 'time' ? `${num(s.oxJumpSecs ?? s.cuJumpSecs, 5, 1, 60)} s added` : jr === 'drive' ? 'a drive-through' : pl(1)
      });
    if (penRec && s.yellowPass !== 'none') {
      const back = s.yellowPass === 'back',
        n = Math.round(num(s.yellowPassPoints, 2, 0, 99));
      if (n > 0)
        out.push({
          system: 'Flags',
          incident: s.safetyCar
            ? 'A place gained at the line under a yellow (the Safety Car has its own line)'
            : 'A place gained at the line under yellow',
          cost: back ? `${pl(n)} unless given back by the next crossing` : `${pl(n)} a place`
        });
    }
    return out;
  }
  try {
    if (IL()) IL().costs.add('penalty', 'Penalties', costLines);
  } catch {
    /* the ledger is loaded after this file in a page that has no race setup */
  }

  const api = {
    DEFAULTS,
    options,
    of,
    attach,
    penaltyOn,
    driveThrough,
    dtCheck,
    dtLeft,
    deslot,
    lap,
    yellowByPlaces,
    jump,
    cancelStart,
    start,
    stopGoFrom,
    tick,
    holdView,
    chipsOf,
    contactInfo,
    costLines
  };
  root.PenaltyRules = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PenaltyRules: typeof PenaltyRulesLib;
