// SlotForge Grid: a Scalextric Pro (ARC Pro) powerbase races. arcui.ts registers the device; its bind(ctx) is ArcRace.bind with the one link
// (arclink.ts). What the race and the powerbase each own (docs/previews/arc-pro-in-grid.html, the choices 1B, 2, 3B, 4A, 5 and 6):
// - the laps: every lap the lap tracker rebuilds from the round-robin Slot packets → ctx.crossCar(i, host time, false, { measuredMs }) with the
//   lap time of the base clock (10 ms ticks: the lap time keeps its 0.01 s). A car ID with no car of the race hops in (ctx.joinCar) and its
//   crossing starts its timing. Laps that arrive while the race does not run (a pause, the crossings the powerbase kept through a lost link) are
//   held and counted when it runs again: the base timed them
// - the start lights are Grid's: the countdown holds every car at power 0 (state 1 zeroes the clock), green is state 3. A restart after a red
//   flag or a pause keeps the clock (the countdown stays at state 4)
// - the power follows the flags: red, pause and the end of the race cut it (hold every car, then state 4); a yellow flag caps every car at half
//   power. Stop all cars (Race Control) cuts it at once, ahead of anything queued, and pauses the race
// - the cars: each car's power multiplier (0..63) is its car-control limit (carcontrol.ts: Balance of Power, damage, a failure, fuel, the Race
//   Director's own value, a driver level…); a car that must stand (a held Service Stop, a stop-go, a Time Token car without time) is held at 0
//   while the clock runs. The ghost (ctx.ghost, drive 'arcpro') is app-driven at its constant speed
// - the pit lane (the device page): a stop in the pit zone after the line → ctx.pitEdge / ctx.pitStand; a pit lane around the powerbase: a pass
//   of the second sensor is a lap through the pit lane (counted) and a pit visit; no pit lane: nothing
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
  const NAME = 'Scalextric Pro (ARC Pro)';
  /** the yellow flag caps every car at this share of full power */
  const YELLOW_PCT = 50;
  /** a lap across a link drop is asked about when it is this much longer than the car's best clean lap (or the car has no best yet) */
  const GAP_FACTOR = 1.5;
  const RACING = ['countdown', 'running', 'paused'];
  type Link = ReturnType<typeof ArcLinkLib.createLink>;
  type Options = { pit?: () => SF.ArcPitMode; name?: string };
  const ML: typeof MissedLapsLib = typeof module !== 'undefined' ? require!('./missedlaps.js') : root.MissedLaps;
  /** how a drive-through is served in the pit zone (the driver, and the race check: devicewords.ts) */
  const THROUGH = 'cross the line, brake, and take at least 1 second to the second sensor';
  /** what the banner says (alarm) */
  const ALARM = {
    lost: 'Powerbase link lost: the cars may still be running. Switch the power off at the powerbase.',
    unstable:
      'Powerbase link unstable: nothing heard for a moment. If it is lost, the cars keep going: switch the power off at the powerbase.'
  };

  function bind(link: Link, ctx: SF.DeviceRaceContext, o: Options = {}) {
    const name = o.name || NAME;
    const pitMode = o.pit ? o.pit() : 'zone';
    let stopped = false,
      raced = false,
      power = true,
      lastPhase = '',
      lastEngine: unknown = null,
      redForFault = false;
    const held: { n: number; i: number; ms: number | null; doubt: boolean }[] = [],
      unknownSaid = new Set<number>(),
      outsideSaid = new Set<number>(),
      jumpSaid = new Set<number>();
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
    // a car ID → the index of its car in the race (-1: none): the car paired with it, else Car N for car ID N when that car has no other
    const carOf = (n: number) => {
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
    function count(i: number, at: number, ms: number | null, doubt = false) {
      return ctx.crossCar(i, at, false, ms !== null && ms > 0 ? { measuredMs: ms, ...(doubt ? { doubt: true } : {}) } : undefined);
    }
    /** a crossing of car ID n: its car (or a car that hops in); held while the race does not run */
    function crossing(n: number, atTicks: number, ms: number | null, ev: SF.ArcLapEvent) {
      const at = link.hostOf(atTicks),
        doubt = 'flags' in ev && ev.flags.length > 0;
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
      count(i, at, ms, doubt);
      const after = c && Array.isArray(c.laps) ? c.laps.length : 0;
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
          if (e.flags.length) log('lap-flag', i, { car: e.car, ms, flags: e.flags, usualMs: usual });
          const c = i >= 0 ? carAt(i) : null,
            pit = lap > 0 && !!c && (c.pitLaps || []).includes(lap - 1); // (a lap with a pit stop in it is long for that reason)
          if ((long || gap) && i >= 0 && !pit) {
            const wasHeld = lap < 0 && held.some(h => h.i === i);
            log('missed-lap', i, { car: e.car, ms, usualMs: usual });
            missed.add({ i, lap: wasHeld ? -1 : lap, ms, usualMs: usual, gap: e.flags.includes('acrossLinkGap') });
          }
          return;
        }
        case 'firstCrossing':
          crossing(e.car, e.atTicks, null, e);
          return;
        case 'pitLap': {
          // (the pit lane around the powerbase) a lap through the pit lane: a whole pit stop at once (engine.ts pitPass), then the lap, which
          // is the car's pit lap (never an estimated deslot)
          const i = carOf(e.car);
          if (i >= 0 && running()) {
            const at = link.hostOf(e.atTicks);
            log('pit-lap', i, { car: e.car, ms: P.ticksToMs(e.lapTicks) });
            if (ctx.pitPass) ctx.pitPass(i, at);
          }
          crossing(e.car, e.atTicks, P.ticksToMs(e.lapTicks), e);
          return;
        }
        case 'pitStopStart':
        case 'pitStopEnd': {
          const i = carOf(e.car),
            on = e.type === 'pitStopStart',
            at = link.hostOf(on ? e.sinceTicks : e.atTicks);
          log('pit', i, { car: e.car, inPit: on });
          if (i >= 0 && RACING.includes(ctx.phase())) {
            ctx.pitEdge(i, on, at);
            if (ctx.pitStand) ctx.pitStand(i, on, at);
          }
          devices();
          return;
        }
        case 'zonePass': {
          // (the pit zone) a slow pass of the pit zone serves a drive-through; for a car without one it is a lap as any
          const i = carOf(e.car);
          if (i >= 0 && running() && dueThrough(carAt(i))) {
            log('drive-through', i, { car: e.car, ms: P.ticksToMs(e.atTicks - e.sinceTicks) });
            ctx.pitEdge(i, true, link.hostOf(e.sinceTicks));
            ctx.pitEdge(i, false, link.hostOf(e.atTicks));
            devices();
          }
          return;
        }
        case 'clockReset':
          log('clock-reset', carOf(e.car), { car: e.car });
          return;
        case 'ignoredShortLap':
          log('short-lap', carOf(e.car), { car: e.car, ms: P.ticksToMs(e.lapTicks) });
          return;
        default:
          return;
      }
    }

    const dueThrough = (c: SF.Car | null) => !!c && Array.isArray(c.pending) && !!c.pending[0] && c.pending[0].kind === 'drivethrough';
    // a drive-through on a pit zone is a slow pass, and a driver cannot know that: said when it is given (once each)
    const toldThrough = new Set<object>();
    function tellThrough() {
      const e = eng();
      if (pitMode !== 'zone' || !e || !Array.isArray(e.cars)) return;
      e.cars.forEach((c: SF.Car, i: number) => {
        for (const p of (c && c.pending) || [])
          if (p.kind === 'drivethrough' && !toldThrough.has(p)) {
            toldThrough.add(p);
            say(`${c.driverName || 'Car ' + (i + 1)}, drive-through: ${THROUGH}.`);
          }
      });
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
        case 'jumpStart': {
          const i = carOf(e.car);
          if (i < 0 || jumpSaid.has(e.car) || ctx.phase() !== 'countdown') return;
          jumpSaid.add(e.car);
          log('jump-start', i, { car: e.car, level: e.level });
          say(`car ID ${e.car} pulled the trigger before green: its power is held at 0 until the lights go out.`);
          return;
        }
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
          say('track fault (a short or a crash?): the powerbase cut the power itself. Clear the track, then lift the red flag.');
          return redraw();
        }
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
      devices();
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
            ...(n && link.laps.inPit(n) ? { pitStop: true } : {})
          };
        if (!c.dev || JSON.stringify(c.dev) !== JSON.stringify(dev)) c.dev = dev;
      });
    }

    // ---- the race → the powerbase ----
    /** each car's multiplier from car control, the ghost, and the cars that must stand */
    function carsNow() {
      const e = eng(),
        cc = CCl(),
        want: { limit: number | null; ghost: number | null; held: boolean }[] = Array.from({ length: P.CAR_COUNT }, () => ({
          limit: null,
          ghost: null,
          held: false
        }));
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
      if (!e || !Array.isArray(e.cars) || !cc) return want;
      const opts = cc.options(ctx.setup, e.bop || null),
        wet = e.wxState === 'wet';
      for (let n = 1; n <= P.CAR_COUNT; n++) {
        if (ghost && n === ghost.address) continue;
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
          wet
        });
        const w = want[n - 1]!;
        if (st.pct <= 0) w.held = true;
        else if (st.pct < 100) w.limit = Math.max(1, Math.round((P.POWER_MAX * st.pct) / 100));
        const next: SF.CarControlState = { ...st, slots: 0 };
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
    function sync() {
      if (stopped) return;
      const phase = ctx.phase(),
        flag = ctx.flag(),
        e = eng();
      if (e !== lastEngine) {
        lastEngine = e;
        raced = false;
        held.length = 0;
        jumpSaid.clear();
      }
      if (phase !== lastPhase) {
        if (phase === 'countdown') jumpSaid.clear();
        lastPhase = phase;
      }
      if (phase === 'running') raced = true;
      else if (!RACING.includes(phase)) raced = false;
      if (link.lost || !link.connected) return devices();
      const lp = link.phase;
      // what the powerbase should be doing now
      if (phase === 'countdown') {
        if (!raced && lp !== 'countdown') run(() => link.beginCountdown());
        else if (raced && (lp === 'racing' || lp === 'countdown')) run(() => link.pause());
      } else if (phase === 'running') {
        const stop = flag === 'red'; // (the power off: every car held, carsNow; the clock runs)
        if (lp === 'fault') {
          if (!stop)
            run(async () => {
              await link.clearFault();
              link.resume();
            });
        } else if (stop) {
          if (lp === 'racing' || lp === 'countdown') run(() => link.pause());
        } else if (lp === 'countdown') run(() => link.go());
        else if (lp === 'idle') {
          // (a session without start lights, Time Tokens) the clock is zeroed first, as at any start: no lap reaches back into the last session
          if (!busy)
            run(async () => {
              link.beginCountdown();
              await link.whenIdle();
              if (link.phase === 'countdown' && ctx.phase() === 'running' && ctx.flag() !== 'red') link.go();
            });
        } else if (lp === 'paused') {
          if (!busy) run(() => link.resume());
        }
        if (!stop) {
          redForFault = false;
          release();
        }
      } else if (phase === 'paused') {
        if (lp === 'racing' || lp === 'countdown') run(() => link.pause());
      } else if (lp === 'racing' || lp === 'countdown' || lp === 'paused') run(() => link.finish()); // (ready, between, finished, review)
      if (!RACING.includes(phase) && held.length) held.length = 0;
      link.setYellowCap(phase === 'running' && flag === 'yellow' ? Math.max(1, Math.round((P.POWER_MAX * yellowPct(e)) / 100)) : null);
      link.setCars(carsNow());
      tellThrough();
      devices();
    }
    // the yellow flag's cap: the Safety Car's pace while it is out (the race setup's package), else half power
    function yellowPct(e: any) {
      // any: the race engine (its Safety Car view, scState)
      try {
        const sc: SF.SafetyCarView | null = e && typeof e.scState === 'function' ? e.scState() : null;
        if (sc && sc.out && Number(sc.pace) > 0) return Math.min(100, Number(sc.pace));
      } catch {
        /* no Safety Car system */
      }
      return YELLOW_PCT;
    }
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
    function act(nameOf: string, arg?: unknown) {
      if (nameOf === 'stopAll') return stopAll();
      if (nameOf === 'reconnect') {
        if (!link.lost) return false;
        void link.reconnect().then(() => redraw());
        redraw();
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
      held.length = 0;
      // (the race is left: the cars held, the power off, then state 0)
      if (link.connected && link.phase !== 'idle') void link.finish().catch(() => {});
      const e = eng();
      if (e && Array.isArray(e.cars))
        e.cars.forEach((c: SF.Car) => {
          if (c && c.ccLimit) c.ccLimit = null;
        });
    }
    const ready = () => link.connected;
    link.laps.setOptions({ pit: pitMode, minLapMs: ctx.minLapMs ? Math.max(2000, ctx.minLapMs()) : 2000 });
    if (ghost && ctx.addressIndex(ghost.address) >= 0)
      say(
        `car ID ${ghost.address} drives the ghost car in this race, but a car of the race is paired with it too: its laps go to the ghost.`
      );
    sync();
    return {
      off,
      sync,
      power: powerFn,
      ready,
      /** the Race Control card(s): a lap that may have been missed */
      card: () => missed.card(),
      act,
      alarm,
      stopAll,
      /** (tests) the laps waiting for the Race Director */
      missed: () => missed.all(),
      get redForFault() {
        return redForFault;
      }
    };
  }
  const api = { bind, NAME, YELLOW_PCT, GAP_FACTOR, ALARM, THROUGH, missedText: ML.text };
  root.ArcRace = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ArcRace: typeof ArcRaceLib;
