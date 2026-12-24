// SlotForge Grid: a Scalextric Pro (ARC Pro) powerbase races. arcui.ts registers the device; its bind(ctx) is ArcRace.bind with the one link
// (arclink.ts). What the race and the powerbase each own (docs/previews/arc-pro-in-grid.html, the choices 1B, 2, 3B, 4A, 5 and 6):
// - the laps: every lap the lap tracker rebuilds from the round-robin Slot packets → ctx.crossCar(i, host time, false, { measuredMs }) with the
//   lap time of the base clock (10 ms ticks: the lap time keeps its 0.01 s). A car ID with no car of the race hops in (ctx.joinCar) and its
//   crossing starts its timing. Laps that arrive while the race does not run (a pause, the crossings the powerbase kept through a lost link) are
//   held and counted when it runs again: the base timed them
// - the start lights are Grid's: the countdown holds every car at power 0 (state 1 zeroes the clock), green is state 3. A restart after a red
//   flag or a pause keeps the clock (the countdown stays at state 4)
// - the power follows the flags: red, pause and the end of the race cut it (hold every car, then state 4); a yellow flag caps every car at
//   the setup's pace speed. Stop all cars (Race Control) cuts it at once, ahead of anything queued, and pauses the race
// - the cars: each car's power multiplier (0..63) is its car-control limit (carcontrol.ts: Balance of Power, damage, a failure, fuel, the Race
//   Director's own value, a driver level…); a car that must stand (a held Service Stop, a stop-go, a Time Token car without time) is held at 0
//   while the clock runs. The ghost (ctx.ghost, drive 'arcpro') is app-driven at its constant speed. Race Control sets one car's maximum by hand
//   (carControl.setManual); a slow-down penalty and push-to-pass act through the power too (car.ruleSlow, oxigenrules.ts slowOf)
// - the controllers (the Throttle packet, about every 0.3 s): the trigger of each car (c.thr), its mean over a lap for the fuel and Push & Save
//   (crossCar throttle); a trigger over the setup's % in the lights is a jump start (ctx.jumpStart), in the restart lights after a red flag too;
//   a double-tap of the lane-change button is a push where the race has push-to-pass by the button (as KERS in Scalextric's own app), else a Track
//   Call; a single press only changes lanes. The brake button is the pit stop (below); the trigger pulled in a held refuelling ends it
//   (ctx.refuelEnd): the car leaves with what is in
// - the speed trap: the track says how far the second sensor is from the line (ctx.trapM); each lap gets the car's speed there (car.trap, trapLaps)
// - the pace car (arcPace, with a Safety Car system): a car ID the powerbase drives while the Safety Car is out. It is never a car of the race and
//   its laps never count; when the Safety Car comes in it stops at its next crossing, and the green flag waits for that (eng.scPaceCarOut), or it
//   laps on until the Race Director stops it (act 'paceStop'). Red, a pause, Stop all cars and the track power off stop it as every other car
// - the pit stop (arclaps.ts, as in Scalextric's own app): the brake held for 2 s with the trigger released → ctx.pitEdge / ctx.pitStand, anywhere
//   on the track; brake off and trigger pulled ends it. A pit lane beside the powerbase takes the car around the line: a lap with a stop in it that
//   is still about two laps long, without the stop, holds that missed lap, and it is added at once. With "My pit lane runs beside the powerbase"
//   (the device page) every stop gives that lap as it starts, one a lap. Pit stops off: nothing
// - a lost link: the race is paused (its clock stopped) and a red banner says the cars may still be running (alarm(): over the race screen, the
//   full-screen view and the second screens), with Reconnect. The link reconnects by itself; back, it has stopped every car first, and the race
//   stays paused until the Race Director resumes. 1.5 s of silence: "link unstable"
// - a lap that may have been missed (4A): longer than 1.8 × the car's best clean lap, or across a link drop when it is long (1.5 ×) or the car has
//   no best yet: a "missed lap?" flag on the car (car.dev.missed) and a card on Race Control: "Add the missed lap" (a lap given, as Race Control's
//   Give a lap: eng.adjust) or "It was a slow lap". Nothing changes the count until the Race Director decides
// - a track fault (the powerbase cut the power itself): a red flag and the words; the red lifted clears it
const ArcRaceLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const P: typeof ArcProtocolLib = typeof module !== 'undefined' ? require!('./arcprotocol.js') : root.ArcProtocol;
  const CCl = (): typeof CarControlLib | null =>
    root.CarControl || (typeof module !== 'undefined' ? (require!('./carcontrol.js') as typeof CarControlLib) : null);
  const AL: typeof ArcLapsLib = typeof module !== 'undefined' ? require!('./arclaps.js') : root.ArcLaps;
  const OR: typeof OxigenRulesLib = typeof module !== 'undefined' ? require!('./oxigenrules.js') : root.OxigenRules;
  const PRl = (): typeof PenaltyRulesLib => root.PenaltyRules || require!('./penaltyrules.js');
  const NAME = 'Scalextric Pro (ARC Pro)';
  const DF = (): typeof DeviceFactsLib => root.DeviceFacts || require!('./devicefacts.js');
  /** a lap across a link drop is asked about when it is this much longer than the car's best clean lap (or the car has no best yet) */
  const GAP_FACTOR = 1.5;
  const RACING = ['countdown', 'running', 'paused'];
  /** (push-to-pass at the line) a crossing this long ago can still turn out to be close behind another: the powerbase's latest report (ms) */
  const RECENT_MS = 2500;
  /** the share of the tank at which the controller says that the fuel is low */
  const LOW_FUEL = 0.2;
  const ArcR = (): typeof ArcRumbleLib => root.ArcRumble || (typeof module !== 'undefined' ? require!('./arcrumble.js') : null);
  type Link = ReturnType<typeof ArcLinkLib.createLink>;
  /** pit, beside, brakeS: the device page's pit lane (arcOptions); beside: every pit stop is a lap the powerbase does not see */
  type Options = {
    pit?: () => SF.ArcPitMode;
    beside?: () => boolean;
    brakeS?: () => number;
    rumble?: () => SF.ArcRumbleOptions | null | undefined;
    name?: string;
  };
  const ML: typeof MissedLapsLib = typeof module !== 'undefined' ? require!('./missedlaps.js') : root.MissedLaps;
  /** how a drive-through is served (said to the driver when it is given) */
  const through = (s: number) => `stop in the pit lane, hold the brake for ${s} second${s === 1 ? '' : 's'}, then drive on`;
  /** the pace car of a race setup: its car ID, its power, and what it does when the Safety Car comes in; null when the setup has none */
  function paceOptions(setup: Record<string, unknown> | null | undefined) {
    const s = setup || {},
      n = (v: unknown, d: number, hi: number) =>
        v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Math.max(1, Math.min(hi, Math.round(Number(v))));
    if (s.arcPace !== 'on' || !s.safetyCar) return null;
    return {
      id: n(s.arcPaceId, 6, P.CAR_COUNT),
      power: n(s.arcPacePower, 18, P.POWER_MAX),
      after: s.arcPaceIn === 'laps' ? 'laps' : 'stop'
    };
  }
  const FAULT =
    'track fault: the powerbase cut the power itself (a short circuit or a crash?). Clear the track, then press Clear on Race Control.';
  /** what the banner says (alarm) */
  const ALARM = {
    lost: 'Powerbase link lost: the cars may still be running. Switch the power off at the powerbase.',
    unstable:
      'Powerbase link unstable: nothing heard for a moment. If it is lost, the cars keep going: switch the power off at the powerbase.'
  };

  function bind(link: Link, ctx: SF.DeviceRaceContext, o: Options = {}) {
    const name = o.name || NAME;
    const pitMode = o.pit ? o.pit() : 'brake';
    let stopped = false,
      raced = false,
      started = false, // (the laps of this race have begun: green was given to the powerbase)
      power = true,
      lastPhase = '',
      lastEngine: unknown = null,
      redForFault = false;
    const held: { n: number; i: number; ms: number | null; doubt: boolean }[] = [],
      unknownSaid = new Set<number>(),
      outsideSaid = new Set<number>(),
      jumpSaid = new Set<number>(),
      /** (a pit lane beside the powerbase) the cars whose stop gave its lap, and when that stop began (ticks), until their next crossing after it */
      gave = new Map<number, number>();
    const log = (kind: string, i: number, data: Record<string, unknown>) => ctx.log('arc-' + kind, i, data);
    const say = (text: string) => ctx.notice(name + ': ' + text);
    const redraw = () => {
      if (ctx.redraw) ctx.redraw();
    };
    /** the laps the Race Director is asked about (missedlaps.ts) */
    const missed = ML.create({
      eng: () => eng(),
      now: () => ctx.now(),
      log,
      changed: () => {
        devices();
        redraw();
      }
    });
    const eng = () => {
      try {
        return ctx.eng();
      } catch {
        return null;
      }
    };
    const carAt = (i: number): SF.Car | null => {
      const e = eng();
      return e && Array.isArray(e.cars) ? e.cars[i] || null : null;
    };
    // (phase 7) the ghost car: a car ID the app drives at a constant speed; never a car of the race
    const ghost = ctx.ghost && ctx.ghost.drive === 'arcpro' ? ctx.ghost : null;
    let ghostSent: number | null = null;
    // the pace car: a car ID that is the ghost's or a car's of this race stays with that one, and there is no pace car (said once, below)
    const paceSet = paceOptions(ctx.setup);
    let paceState: 'in' | SF.DevicePaceCar['state'] = 'in',
      paceBlocked = '';
    const paceId = () => (paceSet && !paceBlocked ? paceSet.id : 0);
    // a car ID → the index of its car in the race (-1: none): the car paired with it, else Car N for car ID N when that car has no other
    const carOf = (n: number) => (n === paceId() ? -1 : racerOf(n));
    const racerOf = (n: number) => {
      if (ghost && n === ghost.address) return -1;
      const a = ctx.addressIndex(n);
      if (a >= 0) return a;
      const i = ctx.slotIndex(n - 1),
        c = i >= 0 ? carAt(i) : null;
      return i >= 0 && !(c && Number.isInteger(c.address) && c.address !== n) ? i : -1;
    };
    const idOf = (i: number) => {
      for (let n = 1; n <= P.CAR_COUNT; n++) if (carOf(n) === i) return n;
      return 0;
    };
    // (the track power off while the race runs holds the cars, but the race and the base clock go on: a crossing counts)
    const running = () => ctx.phase() === 'running' && ctx.flag() !== 'red';

    // ---- the laps ----
    /** doubt: a crossing may have been missed in this lap, or the link was gone: never an estimated deslot (the card asks what it was) */
    function count(i: number, at: number, ms: number | null, doubt = false, trigger: number | null = null) {
      const o = {
        ...(ms !== null && ms > 0 ? { measuredMs: ms, ...(doubt ? { doubt: true } : {}) } : {}),
        ...(trigger !== null ? { throttle: trigger } : {})
      };
      return ctx.crossCar(i, at, false, Object.keys(o).length ? o : undefined);
    }
    // ---- the trigger of a lap: the samples of each car ID since its last crossing, on the powerbase's clock (a crossing is reported up to 1.8 s
    // late: what came after it belongs to the next lap)
    const samples: { ticks: number; level: number }[][] = Array.from({ length: P.CAR_COUNT + 1 }, () => []);
    const forgetTriggers = () => samples.forEach(x => (x.length = 0));
    /** the mean trigger (0-1) of car ID n up to a crossing at these ticks; null when too few samples say it */
    function lapTrigger(n: number, atTicks: number) {
      const list = samples[n]!,
        mine = list.filter(x => x.ticks <= atTicks);
      samples[n] = list.filter(x => x.ticks > atTicks);
      return mine.length < 3 ? null : mine.reduce((a, x) => a + x.level, 0) / mine.length / P.POWER_MAX;
    }
    /** a crossing of car ID n: its car (or a car that hops in); held while the race does not run */
    function crossing(n: number, atTicks: number, ms: number | null, ev: SF.ArcLapEvent) {
      const at = link.hostOf(atTicks),
        doubt = 'flags' in ev && ev.flags.length > 0,
        trigger = lapTrigger(n, atTicks);
      if (n === paceId()) {
        paceCrossed();
        return -1;
      }
      if (ghost && n === ghost.address) {
        if (ctx.phase() === 'running') ghost.lap(at, ms ?? undefined);
        return -1;
      }
      let i = carOf(n);
      if (i < 0 && ctx.joinCar && RACING.includes(ctx.phase())) {
        i = ctx.joinCar(n, at);
        if (i >= 0) {
          log('join', i, { car: n });
          unknownSaid.delete(n);
          devices();
          if (running()) count(i, at, null); // (the crossing starts its timing)
          return -1;
        }
      }
      if (i < 0) {
        if (!unknownSaid.has(n)) {
          unknownSaid.add(n);
          log('unpaired', -1, { car: n });
          if (RACING.includes(ctx.phase()))
            say(`car ID ${n} crossed the line, but this race takes no car that joins: its laps are not counted.`);
        }
        return -1;
      }
      if (!running()) {
        if (RACING.includes(ctx.phase())) {
          held.push({ n, i, ms, doubt });
          log('held-lap', i, { car: n, ms, type: ev.type });
        } else log('lap-ignored', i, { car: n, phase: ctx.phase() });
        return -1;
      }
      const c = carAt(i),
        before = c && Array.isArray(c.laps) ? c.laps.length : 0;
      count(i, at, ms, doubt, ms !== null ? trigger : null);
      const after = c && Array.isArray(c.laps) ? c.laps.length : 0;
      if (after > before) pushAtLine();
      return after > before ? after : -1;
    }
    /** the laps held while the race did not run: counted now, with the base's lap times */
    function release() {
      if (!held.length) return;
      const list = held.splice(0);
      let n = 0;
      for (const h of list) {
        const c = carAt(h.i),
          before = c && Array.isArray(c.laps) ? c.laps.length : 0;
        count(h.i, ctx.now(), h.ms, h.doubt);
        if (c && Array.isArray(c.laps) && c.laps.length > before) {
          n++;
          missed.counted(h.i, c.laps.length);
        }
      }
      log('held-laps-counted', -1, { laps: n });
      if (n) say(`${n} lap${n === 1 ? '' : 's'} the powerbase timed while the race was stopped ${n === 1 ? 'was' : 'were'} counted.`);
    }
    /** did a stop before this crossing give its lap? (a crossing before the stop can be reported after it began: that lap is not the one) */
    function gaveIn(car: number, atTicks: number) {
      const since = gave.get(car);
      if (since === undefined || atTicks < since) return false;
      gave.delete(car);
      return true;
    }
    function lapEvent(e: SF.ArcLapEvent) {
      if (stopped) return;
      switch (e.type) {
        case 'lap': {
          const ms = P.ticksToMs(e.lapTicks),
            usual = e.bestTicks !== null ? P.ticksToMs(e.bestTicks) : null,
            long = e.flags.includes('possibleMissedLap'),
            gap = e.flags.includes('acrossLinkGap') && (usual === null || ms > usual * GAP_FACTOR);
          const i = carOf(e.car);
          // (the first crossing after green, as on Carrera: no lap time of its own; the race starts the car's timing there)
          const lap = crossing(e.car, e.atTicks, e.first ? null : ms, e);
          // (its missed lap was given at the stop)
          if (gaveIn(e.car, e.atTicks) && !gap) return;
          if (e.flags.length) log('lap-flag', i, { car: e.car, ms, flags: e.flags, usualMs: usual });
          const c = i >= 0 ? carAt(i) : null,
            pit = lap > 0 && !!c && (c.pitLaps || []).includes(lap - 1); // (a lap with a pit stop in it is long for that reason)
          // (a lap driven slowed, under a yellow flag or on an empty tank, is long for that reason)
          // (a lap with a pit stop in it, about two laps long without the stop: a pit lane beside the powerbase, or a crash. The Race Director is asked)
          const pitLap = !!e.stoodTicks && long;
          const asked = missed.asks(i, ms, link.hostOf(e.atTicks), usual, gap ? GAP_FACTOR : undefined);
          if ((long || gap) && i >= 0 && !pit && !asked) log('slowed-lap', i, { car: e.car, ms, usualMs: usual });
          if ((long || gap) && i >= 0 && (!pit || pitLap) && asked) {
            const wasHeld = lap < 0 && held.some(h => h.i === i);
            log('missed-lap', i, { car: e.car, ms, usualMs: usual });
            missed.add({
              i,
              lap: wasHeld ? -1 : lap,
              ms,
              usualMs: usual,
              gap: e.flags.includes('acrossLinkGap'),
              ...(pitLap ? { pit: true } : {})
            });
          }
          return;
        }
        case 'firstCrossing':
          crossing(e.car, e.atTicks, null, e);
          gaveIn(e.car, e.atTicks);
          return;
        case 'pitStopStart':
        case 'pitStopEnd': {
          const i = carOf(e.car),
            on = e.type === 'pitStopStart',
            at = link.hostOf(on ? e.sinceTicks : e.atTicks);
          log('pit', i, { car: e.car, inPit: on });
          if (i >= 0 && RACING.includes(ctx.phase())) {
            ctx.pitEdge(i, on, at);
            if (ctx.pitStand) ctx.pitStand(i, on, at);
            if (on && o.beside && o.beside() && !gave.has(e.car)) {
              const c = carAt(i);
              if (missed.give(i, c && Array.isArray(c.laps) ? c.laps.length + 1 : 0, 0)) gave.set(e.car, e.sinceTicks);
            }
            sync(); // (its time in the pits is no slow driving: missed.slowed)
          }
          devices();
          return;
        }
        case 'speedTrap': {
          // (the lap that ended with this pass of the line)
          const i = carOf(e.car),
            c = i >= 0 ? carAt(i) : null,
            k = c && Array.isArray(c.laps) ? c.laps.length - 1 : -1,
            v = Math.round(e.metresPerSecond * 1000) / 1000;
          if (!c || k < 0 || !running()) return;
          const t: SF.CarTrap = c.trap || { last: v, best: v, sum: 0, n: 0 };
          c.trap = { last: v, best: Math.max(t.best, v), sum: Math.round((t.sum + v) * 1000) / 1000, n: t.n + 1 };
          (c.trapLaps = c.trapLaps || [])[k] = v;
          return;
        }
        case 'clockReset':
          gave.delete(e.car);
          log('clock-reset', carOf(e.car), { car: e.car });
          return;
        case 'ignoredShortLap':
          log('short-lap', carOf(e.car), { car: e.car, ms: P.ticksToMs(e.lapTicks) });
          return;
        default:
          return;
      }
    }

    /** the drive-throughs the driver was told how to serve */
    const toldThrough = new Set<object>();
    function tellThrough() {
      const e = eng();
      if (pitMode === 'none' || !e || !Array.isArray(e.cars)) return;
      e.cars.forEach((c: SF.Car, i: number) => {
        for (const p of (c && c.pending) || [])
          if (p.kind === 'drivethrough' && !toldThrough.has(p)) {
            toldThrough.add(p);
            say(`${c.driverName || 'Car ' + (i + 1)}, drive-through: ${through(o.brakeS ? o.brakeS() : 2)}.`);
          }
      });
    }

    /** the throttle curve of each car's driver, for this race or heat (the powerbase takes them only while no race is on) */
    function driverCurves() {
      const e = eng(),
        keys: unknown[] = Array(P.CAR_COUNT).fill('straight');
      if (e && Array.isArray(e.cars))
        e.cars.forEach((c: SF.Car | null, i: number) => {
          if (c && idOf(i) > 0) keys[idOf(i) - 1] = c.arcCurve;
        });
      void link.wantCurves(keys);
    }
    /** a throttle curve that could not be written: said, and the race goes on */
    function curvesFailed() {
      log('curves-failed', -1, { error: link.link.curves.error });
      say('the throttle curves could not be written. The race can go on: a curve set in another app may make one car faster or slower.');
    }
    // ---- what the link says ----
    let alarmKind: '' | 'lost' | 'unstable' = '';
    const offEvent = link.on(e => {
      if (stopped) return;
      switch (e.type) {
        case 'lapEvent':
          return lapEvent(e.event);
        case 'throttle':
          return throttle(e.packet);
        case 'linkUnstable':
          if (alarmKind !== 'lost') alarmKind = 'unstable';
          log('link-unstable', -1, {});
          return redraw();
        case 'linkSteady':
          if (alarmKind === 'unstable') alarmKind = '';
          return redraw();
        case 'linkLost': {
          alarmKind = 'lost';
          const phase = ctx.phase();
          log('link-lost', -1, { phase, live: e.raceWasLive });
          if (phase === 'countdown')
            ctx.timingFault(
              name,
              'the link was lost during the start lights. The cars may still be running: switch the power off at the powerbase.'
            );
          else if (phase === 'running') {
            ctx.actions.pause(); // (the clock stops; the race waits for the link and the Race Director)
            say(ALARM.lost);
          } else if (phase === 'paused') say(ALARM.lost);
          return redraw();
        }
        case 'reconnected': {
          alarmKind = '';
          const g = link.link.gap;
          log('reconnected', -1, { seconds: g ? Math.round((g.to - g.from) / 100) / 10 : null });
          if (RACING.includes(ctx.phase()))
            say(
              'connected again. Every car was stopped first and the race stays paused. The crossings the powerbase kept are counted; check the laps flagged on Race Control, then resume.'
            );
          sync();
          return redraw();
        }
        case 'trackFault': {
          log('track-fault', -1, { status: e.packet.status });
          if (ctx.phase() === 'running' && ctx.flag() !== 'red') {
            redForFault = true;
            ctx.actions.red();
          }
          say(FAULT);
          return redraw();
        }
        case 'curves':
          if (e.state === 'failed') curvesFailed();
          else if (
            e.state === 'waiting' &&
            RACING.includes(ctx.phase()) &&
            (eng()?.cars || []).some((c: SF.Car | null) => P.curveKey(c?.arcCurve) !== 'straight')
          )
            say('the start came before every throttle curve was written: a driver may race with the curve the car had before.');
          return;
        case 'writeError':
          log('write-error', -1, { error: String((e.error as Error)?.message || e.error) });
          return;
        default:
          return;
      }
    });
    const offStatus = link.onStatus(() => {
      if (stopped) return;
      if (link.connected && alarmKind === 'lost' && link.phase !== 'offline') alarmKind = '';
      redraw();
    });

    // the trigger of each car on it (c.thr, 0-100 in steps of 5: the widgets), its controller switched on (c.dev.link)
    function throttle(p: SF.ArcThrottlePacket) {
      const e = eng();
      if (!e || !Array.isArray(e.cars)) return;
      e.cars.forEach((c: SF.Car, i: number) => {
        if (!c) return;
        const n = idOf(i),
          v = n && p.controllerVersions[n - 1] !== null ? Math.round(((p.cars[n - 1]!.level / P.POWER_MAX) * 100) / 5) * 5 : null;
        if (v !== (c.thr ?? null)) c.thr = v;
      });
      if (running() && link.phase === 'racing')
        p.cars.forEach((c, k) => {
          if (p.controllerVersions[k] !== null) samples[k + 1]!.push({ ticks: p.timestampTicks, level: c.level });
          if (samples[k + 1]!.length > 1000) samples[k + 1]!.shift();
        });
      jumps(p);
      buttons(p);
      // (a push that is over: the field's power again)
      const t = ctx.now();
      let over = false;
      for (const [i, until] of pushUntil)
        if (until <= t) {
          pushUntil.delete(i);
          over = true;
        }
      if (over) powers();
      charge(t);
      feel(p);
      devices();
    }

    // ---- the rumble of the controllers (arcrumble.ts): what the race log says since the last look, and a tank that runs low ----
    const player = ArcR().createPlayer({
      clock: link.clock,
      set: (n, v) => link.setRumble(n, v),
      options: () => ArcR().options(o.rumble ? o.rumble() : null)
    });
    let heard = -1; // (the events of the race already felt; -1: a race that was there before, its log is not played again)
    const lowSaid = new Set<number>();
    function feel(p: SF.ArcThrottlePacket) {
      const e = eng(),
        list = (e && Array.isArray(e.events) ? e.events : []) as { type: string; car?: number }[],
        on = (n: number) => n > 0 && p.controllerVersions[n - 1] !== null;
      if (heard < 0 || heard > list.length) heard = list.length;
      for (const ev of list.slice(heard)) {
        const key = ArcR().ofEvent(ev);
        if (!key) continue;
        if (Number.isInteger(ev.car) && ev.car! >= 0) {
          if (on(idOf(ev.car!))) player.play(idOf(ev.car!), key);
        } else (e.cars as unknown[]).forEach((_, i) => on(idOf(i)) && player.play(idOf(i), key));
      }
      heard = list.length;
      if (!e || !e.fuel || !e.fuel.on || typeof e.tankOf !== 'function' || !running()) return;
      (e.cars as (SF.Car | null)[]).forEach((c, i) => {
        const share = c && Number(c.fuel) / (Number(e.tankOf(i)) || 1);
        if (share === null || !Number.isFinite(share)) return;
        if (share > LOW_FUEL + 0.05) lowSaid.delete(i);
        else if (share <= LOW_FUEL && share > 0 && !lowSaid.has(i)) {
          lowSaid.add(i);
          if (on(idOf(i))) player.play(idOf(i), 'low');
        }
      });
    }

    // ---- the jump start: a trigger over the setup's % while the lights are red, also in the restart lights after a red flag ----
    const jumpRule = () => {
      const e = eng(),
        jump = ((e?.cfg?.pr as SF.PenaltyRules | undefined) || PRl().options({ setup: ctx.setup, device: 'arcpro' })).jump;
      // (a practice or a qualifying has no jump start rule; a penalty point needs a penalty system)
      const none = (e?.type && e.type !== 'race' && e.type !== 'timed') || (jump.rule === 'points' && !(e?.penalty && e.penalty.on));
      return none ? { ...jump, rule: 'none' as const } : jump;
    };
    /** what the jump starts of these lights cost, said when they go out */
    const jumpWords: string[] = [];
    function jumps(p: SF.ArcThrottlePacket) {
      if (ctx.phase() !== 'countdown') return;
      const rule = jumpRule();
      p.cars.forEach((c, k) => {
        const n = k + 1,
          i = carOf(n);
        if (i < 0 || jumpSaid.has(n) || p.controllerVersions[k] === null || (c.level / P.POWER_MAX) * 100 <= rule.pct) return;
        jumpSaid.add(n);
        log('jump-start', i, { car: n, level: c.level, pct: rule.pct });
        if (rule.rule === 'none' || !ctx.jumpStart)
          return say(`car ID ${n} pulled the trigger before green: its power is held at 0 until the lights go out.`);
        ctx.jumpStart(i, ctx.now());
        const what =
          rule.rule === 'time'
            ? `${rule.secs} s added to the race time`
            : rule.rule === 'drive'
              ? 'a drive-through to serve'
              : '1 penalty point';
        jumpWords.push(
          `Jump start · ${carAt(i)?.driverName || 'Car ' + (i + 1)} (car ID ${n}) pressed the trigger in the lights: ${what}.`
        );
      });
    }

    // ---- the buttons of the controllers. The powerbase says what is held every 0.3 s: a press is a button that was not held before ----
    const rules = OR.options(ctx.setup),
      heldNow = Array.from({ length: P.CAR_COUNT }, () => ({ tap: false }));
    /** a double-tap calls: where the setup lets the drivers call, and it is not the push of push-to-pass */
    const tapCalls = () => (ctx.setup || {}).arcCallWith !== 'none' && rules.push !== 'button';
    function buttons(p: SF.ArcThrottlePacket) {
      p.cars.forEach((c, k) => {
        const was = heldNow[k]!,
          tap = c.doubleTap && !was.tap;
        was.tap = c.doubleTap;
        if (p.controllerVersions[k] === null || k + 1 === paceId() || (ghost && k + 1 === ghost.address)) return;
        const i = carOf(k + 1);
        if (i >= 0 && !c.brake && c.level >= AL.TRIGGER_ON) refuelEnd(i, k + 1);
        if (tap && rules.push === 'button') {
          if (i >= 0) pushPress(i, k + 1);
        } else if (tap && tapCalls()) {
          log('trackcall', i, { id: k + 1 }); // (id: the event's own `car` is the car of the race)
          ctx.trackcall(i);
        }
      });
    }
    /** the driver wants to go while the car is held for its refuelling: it leaves with what is in */
    function refuelEnd(i: number, n: number) {
      const c = carAt(i);
      if (!c || !c.holds || !c.holds.refuel || !link.laps.inPit(n) || !ctx.refuelEnd || !ctx.refuelEnd(i)) return;
      log('refuel-end', i, { id: n });
      powers(); // (the car may go at once)
    }
    function pushPress(i: number, n: number) {
      const c = carAt(i);
      if (!c || !green() || c.pitHold || link.laps.inPit(n) || (pushUntil.get(i) || 0) > ctx.now()) return;
      const left = pushesOf(i);
      if (left <= 0) return;
      if (push(i) && !kers?.use(c.lane)) pushesLeft.set(c.lane, left - 1);
      devices();
    }

    // ---- push-to-pass (oxigenrules.ts): the field a little under full power, a car free of it for a few seconds ----
    const pushUntil = new Map<number, number>(), // (car index → when its push ends)
      pushesLeft = new Map<number, number>(), // (its lane → the pushes it has left)
      pushedAt = new Map<number, number>(); // (car index → the laps it had at its last push at the line)
    let ruled = false;
    const green = () => ctx.phase() === 'running' && !ctx.flag();
    const kers = rules.kers ? OR.kersOf(rules) : null;
    const pushesOf = (i: number) => {
      const lane = carAt(i)?.lane ?? i;
      return kers ? (kers.full(lane) ? 1 : 0) : (pushesLeft.get(lane) ?? rules.pushCount);
    };
    /** KERS charges while the race is green: a car that races, is not boosting and stands in no pit stop ("By lifting": its trigger released) */
    function charge(t: number) {
      const e = eng();
      if (!kers || !e || !Array.isArray(e.cars)) return;
      const lanes = (e.cars as (SF.Car | null)[]).flatMap((c, i) => {
        const n = idOf(i);
        if (!c || !n || !green() || c.done || c.retired || c.pitHold || link.laps.inPit(n) || (pushUntil.get(i) || 0) > t) return [];
        return !rules.kersLift || c.thr === 0 ? [c.lane] : [];
      });
      for (const lane of kers.step(t, lanes)) {
        const i = e.cars.findIndex((c: SF.Car | null) => c?.lane === lane);
        ctx.log('kers-full', i, {});
      }
    }
    function push(i: number) {
      if (ctx.pushCharge && !ctx.pushCharge(i)) {
        ctx.log('oxigen-push-none', i, { by: rules.push });
        return false;
      }
      pushUntil.set(i, ctx.now() + rules.pushMs);
      ctx.log('oxigen-push', i, {
        s: rules.pushMs / 1000,
        by: rules.push,
        ...(!kers && rules.push === 'button' ? { left: pushesOf(i) - 1 } : {})
      }); // (the rules' own log, which every screen reads: oxigenrules.ts)
      powers();
      return true;
    }
    /** (within a second at the line) every car whose last crossing was a moment ago, not only the one reported now: the car ahead of it can be
     * reported after it */
    function pushAtLine() {
      const e = eng();
      if (rules.push !== 'gap' || !green() || !e || !Array.isArray(e.cars)) return;
      const close = e.crossClock ? Number(e.crossClock.close) || 0 : 0,
        limit = Number(e.lapLimit) > 0 ? Number(e.lapLimit) : 0,
        t = ctx.now();
      e.cars.forEach((c: SF.Car, i: number) => {
        if (!c || !Array.isArray(c.laps) || !(t - Number(c.last) <= RECENT_MS)) return;
        for (const j of OR.pushersAtLine(e.cars, i, Number(c.last), rules, limit, close)) {
          const laps = e.cars[j].laps.length;
          if (pushedAt.get(j) === laps) continue;
          pushedAt.set(j, laps);
          push(j);
        }
      });
    }
    /** a slow-down penalty and the field's power under push-to-pass: each car's own source for car control */
    function slowCars() {
      const e = eng();
      if (!e || !Array.isArray(e.cars)) return;
      const t = ctx.now(),
        racing = RACING.includes(ctx.phase());
      e.cars.forEach((c: SF.Car, i: number) => {
        if (!c) return;
        const s = OR.slowOf(c, rules, { pushing: (pushUntil.get(i) || 0) > t, racing, green: green() });
        if (JSON.stringify(s) !== JSON.stringify(c.ruleSlow ?? null)) c.ruleSlow = s;
      });
    }
    /** each car's power, now */
    function powers() {
      slowCars();
      if (link.connected) link.setCars(carsNow());
    }

    // ---- the pace car ----
    const paceMoves = () => paceState !== 'in' && ctx.phase() === 'running' && ctx.flag() !== 'red' && power;
    function paceSay(s: typeof paceState) {
      if (s === paceState) return;
      paceState = s;
      log('pace-car', -1, { id: paceId(), state: s });
      const e = eng();
      if (e && typeof e.scPaceCarOut === 'function') e.scPaceCarOut(s === 'coming', ctx.now(), s === 'out' && paceSet!.after === 'stop');
      redraw();
    }
    /** it follows the Safety Car: out with it; in with it ("in this lap", green, or only a yellow) */
    function pace() {
      if (!paceSet) return;
      const phase = ctx.phase(),
        e = eng();
      if (!RACING.includes(phase)) {
        if (paceState !== 'in') paceSay('in');
        // (before the start: is the car ID free?)
        const was = paceBlocked,
          i = racerOf(paceSet.id);
        paceBlocked =
          ghost && ghost.address === paceSet.id
            ? 'the ghost car'
            : i >= 0
              ? carAt(i)?.driverName || 'a car of this race'
              : ctx.addressIndex(paceSet.id) >= 0
                ? 'a car of this race'
                : '';
        if (paceBlocked && paceBlocked !== was)
          say(`car ID ${paceSet.id} is ${paceBlocked}, so there is no pace car in this race: the Safety Car holds the field at its pace.`);
        return;
      }
      if (paceBlocked) return;
      let sc: SF.SafetyCarView | null = null;
      try {
        sc = e && typeof e.scState === 'function' ? e.scState() : null;
      } catch {
        sc = null;
      }
      const goesIn = paceSet.after === 'stop' ? 'coming' : 'laps';
      if (sc && sc.out && !sc.ending) paceSay('out');
      else if (paceState === 'out' && !(sc && sc.out && goesIn === 'laps')) paceSay(goesIn);
    }
    /** it crossed the line: on its way in it stops there */
    function paceCrossed() {
      if (paceState !== 'coming') return;
      paceSay('in');
      powers();
    }
    // what the powerbase knows of each car → car.dev (the second screens get it): the controller on or off, a lap the Race Director is asked about
    function devices() {
      const e = eng();
      if (!e || !Array.isArray(e.cars)) return;
      const t = link.throttle;
      e.cars.forEach((c: SF.Car, i: number) => {
        if (!c) return;
        const n = idOf(i),
          m = missed.of(i),
          dev: SF.CarDevice = {
            kind: 'arcpro',
            link: !t || !n ? '' : t.controllerVersions[n - 1] !== null && link.connected ? 'on' : 'off',
            ...(m ? { missed: m.lap > 0 ? m.lap : null } : {}),
            ...(n && link.laps.inPit(n) ? { pitStop: true } : {}),
            ...((pushUntil.get(i) || 0) > ctx.now() ? { push: Math.ceil(((pushUntil.get(i) || 0) - ctx.now()) / 1000) } : {}),
            ...(rules.push === 'button' ? (kers ? { kers: kers.pct(c.lane) } : { pushes: pushesOf(i) }) : {})
          };
        if (!c.dev || JSON.stringify(c.dev) !== JSON.stringify(dev)) c.dev = dev;
      });
    }

    // ---- the race → the powerbase ----
    /** each car's multiplier from car control, the ghost, and the cars that must stand */
    function carsNow() {
      const e = eng(),
        cc = CCl(),
        want: { limit: number | null; ghost: number | null; held: boolean; free?: boolean; range?: SF.ArcSpeed | null }[] = Array.from(
          { length: P.CAR_COUNT },
          () => ({
            limit: null,
            ghost: null,
            held: false
          })
        );
      // (the track power off while the race runs) every car stands: power 0, the base clock goes on, so the lap times stay whole
      if (!power && ctx.phase() === 'running') {
        ghostSent = null;
        return want.map(w => ({ ...w, held: true }));
      }
      if (ghost) {
        const live = ['running'].includes(ctx.phase()) && ctx.flag() !== 'red',
          v = live ? Math.max(0, Math.min(P.POWER_MAX, Math.round(ghost.speed()) || 0)) : 0,
          w = want[ghost.address - 1];
        if (v !== ghostSent) {
          ghostSent = v;
          log('ghost-speed', -1, { car: ghost.address, speed: v });
        }
        if (w) {
          if (v > 0) w.ghost = v;
          else w.held = true;
        }
      }
      if (paceId()) {
        const w = want[paceId() - 1]!;
        if (paceMoves()) Object.assign(w, { ghost: paceSet!.power, free: true });
        else w.held = true;
      }
      if (!e || !Array.isArray(e.cars) || !cc) return want;
      const opts = cc.options(ctx.setup, e.bop || null),
        wet = e.wxState === 'wet';
      for (let n = 1; n <= P.CAR_COUNT; n++) {
        if ((ghost && n === ghost.address) || n === paceId()) continue;
        const i = carOf(n),
          c = i >= 0 ? e.cars[i] : null;
        if (!c) {
          // (a session that takes no car that joins: a car ID outside it stands while it runs, so the next heat's drivers cannot drive in this one)
          if (ctx.joins && !ctx.joins() && RACING.includes(ctx.phase())) {
            want[n - 1]!.held = true;
            if (!outsideSaid.has(n) && link.throttle && link.throttle.controllerVersions[n - 1] !== null) {
              outsideSaid.add(n);
              log('outside', -1, { car: n });
            }
          }
          continue;
        }
        const st = cc.settingsOf(c, opts, ctx.tokenState ? ctx.tokenState(i) : null, {
          tank: typeof e.tankOf === 'function' ? e.tankOf(i) : null,
          wet,
          pushing: (pushUntil.get(i) || 0) > ctx.now()
        });
        const w = want[n - 1]!;
        if (st.pct <= 0) w.held = true;
        else if (st.pct < 100) w.limit = P.powerOf(st.pct);
        w.range = c.arcSpeed ?? null;
        // (what the car really gets: the powerbase has no brake, no minimum speed and no pit-lane speed)
        const next: SF.CarControlState = {
          ...st,
          pct: P.shareInRange(st.pct, w.range),
          slots: 0,
          brake: 100,
          brakeWhy: [],
          min: 0,
          minSrc: '',
          lane: '',
          pit: 100
        };
        if (JSON.stringify(c.ccLimit || null) !== JSON.stringify(next)) c.ccLimit = next;
      }
      return want;
    }
    let busy: Promise<unknown> | null = null;
    const run = (f: () => Promise<unknown> | unknown) => {
      try {
        const r = f();
        if (r && typeof (r as Promise<unknown>).then === 'function') {
          busy = (r as Promise<unknown>)
            .catch(x => log('error', -1, { error: String((x as Error)?.message || x) }))
            .finally(() => {
              busy = null;
            });
        }
      } catch (x) {
        log('error', -1, { error: String((x as Error)?.message || x) });
      }
    };
    /** green without start lights before it: the clock and the laps from zero */
    const startFresh = async () => {
      link.beginCountdown();
      await link.whenIdle();
      if (link.phase !== 'countdown' || ctx.phase() !== 'running' || ctx.flag() === 'red') return;
      started = true;
      link.go();
    };
    function sync() {
      if (stopped) return;
      const phase = ctx.phase(),
        flag = ctx.flag(),
        e = eng();
      if (e !== lastEngine) {
        lastEngine = e;
        raced = false;
        held.length = 0;
        gave.clear();
        missed.clear(); // (a card of the last heat would give its lap in this one)
        jumpSaid.clear();
        pushUntil.clear();
        pushesLeft.clear();
        kers?.clear();
        heard = -1;
        lowSaid.clear();
        pushedAt.clear();
        forgetTriggers();
        ruled = false;
      }
      if (phase !== lastPhase) {
        if (phase === 'countdown') {
          jumpSaid.clear();
          jumpWords.length = 0;
          forgetTriggers();
        }
        if (phase === 'running' && lastPhase === 'countdown' && link.throttle) {
          const t = link.throttle;
          if (e && Array.isArray(e.cars))
            e.cars.forEach(
              (_: unknown, i: number) => idOf(i) > 0 && t.controllerVersions[idOf(i) - 1] !== null && player.play(idOf(i), 'green')
            );
        }
        if (phase === 'running' && jumpWords.length) ctx.notice(jumpWords.splice(0).join(' '));
        lastPhase = phase;
      }
      if (phase === 'running' && !ruled) {
        ruled = true;
        if (rules.push !== 'off')
          ctx.log('oxigen-p2p', -1, {
            mode: kers ? 'kers' : rules.push,
            field: rules.pushField,
            secs: rules.pushMs / 1000
          });
      }
      pace();
      slowCars();
      if (phase === 'running') raced = true;
      else if (!RACING.includes(phase)) raced = false;
      if (link.lost || !link.connected) return devices();
      if (!RACING.includes(phase)) driverCurves();
      const lp = link.phase;
      // what the powerbase should be doing now
      if (phase === 'countdown') {
        if (!raced) started = false;
        if (!raced && lp === 'fault') {
          if (!busy)
            run(async () => {
              await link.clearFault();
              if (ctx.phase() === 'running') await startFresh();
              else if (ctx.phase() === 'countdown') link.beginCountdown();
            });
        } else if (!raced && lp !== 'countdown') run(() => link.beginCountdown());
        else if (raced && (lp === 'racing' || lp === 'countdown')) run(() => link.pause());
      } else if (phase === 'running') {
        const stop = flag === 'red'; // (the power off: every car held, carsNow; the clock runs)
        if (lp === 'fault') {
          if (!stop && !busy)
            run(async () => {
              await link.clearFault();
              if (started) link.resume();
              else await startFresh(); // (the fault came in the start lights: the laps have not begun)
            });
        } else if (stop) {
          if (lp === 'racing' || lp === 'countdown') run(() => link.pause());
        } else if (lp === 'countdown')
          run(() => {
            started = true;
            link.go();
          });
        else if (lp === 'idle') {
          // (a session without start lights, Time Tokens) the clock is zeroed first, as at any start: no lap reaches back into the last session
          if (!busy) run(startFresh);
        } else if (lp === 'paused') {
          if (!busy) run(() => (started ? link.resume() : startFresh()));
        }
        if (!stop) {
          redForFault = false;
          release();
        }
      } else if (phase === 'paused') {
        if (lp === 'racing' || lp === 'countdown') run(() => link.pause());
      } else if (lp === 'racing' || lp === 'countdown' || lp === 'paused') run(() => link.finish()); // (ready, between, finished, review)
      if (!RACING.includes(phase) && held.length) held.length = 0;
      link.setYellowCap(phase === 'running' && flag === 'yellow' ? P.powerOf(yellowPct(e)) : null);
      const cars = carsNow(),
        cap = phase === 'running' && flag === 'yellow' ? yellowPct(e) / 100 : 1;
      link.setCars(cars);
      cars.forEach((w, k) => {
        const i = carOf(k + 1);
        // (its share of its own highest speed, at least its slowest)
        const share = Math.max(Math.min(cap, (w.limit ?? P.POWER_MAX) / P.POWER_MAX), w.range ? w.range.min / w.range.max : 0);
        if (i >= 0) missed.slowed(i, w.held || link.laps.inPit(k + 1) ? 0 : share);
      });
      tellThrough();
      devices();
    }
    // the yellow flag's cap: the Safety Car's pace while it is out (the race setup's package), else the setup's pace speed
    function yellowPct(e: any) {
      // any: the race engine (its Safety Car view, scState)
      try {
        const sc: SF.SafetyCarView | null = e && typeof e.scState === 'function' ? e.scState() : null;
        if (sc && sc.out && Number(sc.pace) > 0) return Math.min(100, Number(sc.pace));
      } catch {
        /* no Safety Car system */
      }
      return DF().yellowPct(ctx.setup);
    }
    /** does the setup's Track Call stop the cars under yellow (race.ts powerFollow)? */
    const callStops = () => {
      const s = ctx.setup || {};
      return tapCalls() && !['power', 'none'].includes(String(s.trackCallAction || 'yellowred'));
    };
    function powerFn(on: boolean) {
      power = on;
      sync();
    }
    /** Stop all cars: ahead of anything queued, then the race pauses */
    function stopAll() {
      if (!link.connected) return false;
      log('stop-all', -1, { phase: ctx.phase() });
      void link.stopAll();
      if (ctx.phase() === 'running' && ctx.flag() !== 'red') ctx.actions.pause();
      say('every car was stopped: the track power is off. Resume when the track is clear.');
      redraw();
      return true;
    }
    /** the banner over the race screen: a lost or unstable link ('' none) */
    function alarm() {
      if (link.lost || alarmKind === 'lost')
        return {
          kind: 'lost',
          text: ALARM.lost,
          reconnecting: link.reconnecting,
          sub: link.reconnecting ? 'Reconnecting…' : 'Trying again by itself.'
        };
      if (alarmKind === 'unstable' && link.unstable) return { kind: 'unstable', text: ALARM.unstable, reconnecting: false, sub: '' };
      return null;
    }
    /** the powerbase cut the power: one card, before, during and after a race */
    const faultCard = () =>
      link.phase === 'fault'
        ? `<div class="rc-call arc-missed" data-arc-fault><div class="rc-cl-w"><h3>Track fault</h3><p>The powerbase cut the power: a short circuit or a crash? Clear the track first.</p></div><div class="rc-cl-acts"><button type="button" class="btn primary" data-arc-act="clearFault">Clear</button></div></div>`
        : '';
    function act(nameOf: string, arg?: unknown) {
      if (nameOf === 'clearFault') {
        if (link.phase !== 'fault') return false;
        void link
          .clearFault()
          .then(() => {
            log('track-fault-cleared', -1, {});
            if (stopped) return;
            sync();
            redraw();
          })
          .catch(() => {});
        return true;
      }
      if (nameOf === 'stopAll') return stopAll();
      if (nameOf === 'reconnect') {
        if (!link.lost) return false;
        void link.reconnect().then(() => redraw());
        redraw();
        return true;
      }
      if (nameOf === 'paceStop') {
        if (paceState !== 'laps' && paceState !== 'coming') return false;
        paceSay('in');
        powers();
        return true;
      }
      if (nameOf === 'missedAdd' || nameOf === 'missedSlow') return missed.decide(Number(arg), nameOf === 'missedAdd');
      return false;
    }
    function off() {
      if (stopped) return;
      stopped = true;
      offEvent();
      offStatus();
      player.stopAll();
      held.length = 0;
      // (the race is left: the cars held, the power off, then state 0)
      if (link.connected && link.phase !== 'idle') void link.finish().catch(() => {});
      void link.wantCurves([]);
      const e = eng();
      if (e && Array.isArray(e.cars))
        e.cars.forEach((c: SF.Car) => {
          if (c && c.ccLimit) c.ccLimit = null;
          if (c && c.ruleSlow) c.ruleSlow = null;
        });
    }
    const ready = () => link.connected;
    link.laps.setOptions({
      pit: pitMode,
      minLapMs: ctx.minLapMs ? Math.max(2000, ctx.minLapMs()) : 2000,
      sensorDistanceM: ctx.trapM ? ctx.trapM() : null
    });
    if (ghost && ctx.addressIndex(ghost.address) >= 0)
      say(
        `car ID ${ghost.address} drives the ghost car in this race, but a car of the race is paired with it too: its laps go to the ghost.`
      );
    if (link.link.curves.state === 'failed') curvesFailed();
    link.drive(null); // (Drive without a race ends when a race screen opens)
    sync();
    return {
      off,
      sync,
      power: powerFn,
      ready,
      /** the Race Control card(s): a lap that may have been missed */
      card: () => faultCard() + missed.card(),
      act,
      alarm,
      stopAll,
      paceCar: () => (paceState === 'in' ? null : { id: paceId(), state: paceState, waits: paceSet!.after === 'stop' }),
      // (Race Control's Car control folder) one car's maximum by hand, and what holds every car under a yellow flag
      carControl: {
        setManual(i: number, patch: Partial<SF.CarManual> | null) {
          const c = carAt(i),
            cc = CCl();
          if (patch && !('max' in patch)) return false; // (only its power can be set)
          if (!c || !cc || !cc.setManual(c, patch === null ? null : { max: patch.max })) return false;
          ctx.log('carcontrol-manual', i, { ...cc.manualOf(c) });
          sync();
          return true;
        },
        yellow: () => ((ctx.setup || {}).trackCallYellowPower === 'off' && callStops() ? 0 : yellowPct(eng())),
        slotsOf: (i: number) => ({ used: 0, codes: [], id: idOf(i) || null })
      },
      /** (tests) the laps waiting for the Race Director */
      missed: () => missed.all(),
      lapEvent, // (the tests)
      get redForFault() {
        return redForFault;
      }
    };
  }
  const api = { bind, NAME, GAP_FACTOR, ALARM, through, paceOptions, missedText: ML.text };
  root.ArcRace = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ArcRace: typeof ArcRaceLib;
