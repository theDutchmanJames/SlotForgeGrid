// SlotForge Grid, phase 3 (Carrera): a Carrera Control Unit (CU) races. carreraui.ts registers the device and its bind(ctx) is CarreraRace.bind
// with the one link (carreralink.ts). What a race and the CU each own (Carrera_PC_Protocol.md section 7, Timing_Integration_Plan.md, and the
// product plan §13 items 5 and 6):
// - the laps: every finish-line crossing of a car → ctx.crossCar(i, host time, false, { measuredMs }) with the lap time of the CU's own clock;
//   no measuredMs for a car's first crossing in a clock epoch, a lap across a clock reset, or the first lap after the race was not running
//   (a pause or a lost link: the race's clock stood still, the CU's did not)
// - the car: i = ctx.addressIndex(address), else ctx.slotIndex(address - 1) for the driver addresses 1-6 (address 1 = slot 0, until a pairing
//   screen exists). 7 (ghost) and 8 (pace car) are logged, not raced, unless a car has that address. A driver address that has no car hops in
//   (docs/previews/carrera-connect-and-join.html 3A): ctx.joinCar adds it to the race at once, and this crossing starts its timing. A race that
//   takes no car (ctx.joinCar missing or -1: heats, Time Tokens) says it once
// - the start lights are the CU's: the race's countdown follows them (race.ts runLights hands them to startLights() below) and the race starts at
//   the CU's GO, phase 7 (lights out: the cars get their power there, C8). Start in SlotForge walks the keys (C7): the pace car in first (C25),
//   J6091 when the CU's fuel must fill the tanks (C14), START, wait for all red (phase 1), then = (a fresh CU clock and its ranking, C12),
//   START again; each press 250 ms apart, pressed again when the light did not move within 1.5 s. START pressed on the CU starts the race's
//   countdown too
// - a false start (8/9): the CU does not say which car on the link, but blinks its lamp (C20, carreraui's jump-start card). It is logged and
//   said, and the countdown is called off (the CU wants START twice)
// - the ignore mask (C5, C26) is never sent: on a digital track anyone can hop in at any moment, so every driver address is timed (the CU
//   sets the mask to 0xFF at arming and 0 at lights out by itself). The ghost's address is SlotForge's own (its crossings go to the ghost)
// - [FW] = the firmware study firmware/hw8/docs/v339-logic.md (flatout), read from the byte-exact reconstruction of CU firmware 3.39
// - the pit lane: the edges of the status pit mask → ctx.pitEdge; (race systems) the same edges are the car's standstill for the incident
//   ledger (ctx.pitStand): the pit bit is set while the car stops and cleared on throttle
// - flags: there is no PC command for the track power (open question T6). Until the hardware test decides, the doc's recommendation: the PACE CAR
//   key (T1) under a yellow flag, a red flag, a pause or the power off, with "stop the cars" on the screen for a red flag or a pause
// - finished: the "finished" light of the position tower (J word 7) for every car that has finished, once (coalesced per car)
// - the position tower 30357 and the lap display (phase 7; an option of the device page, on by default): while a race runs, is paused, in review
//   or finished, its standings go to the tower as J word 6 (car in position 1-8) and the leader's lap as words 17/18 (high, then low nibble).
//   Only what changed is sent, one word at a time with towerGapMs between them (the CU sends one J word in about 150 ms; a full tower takes
//   about 1.5 s): the lap first, then P1, P2… A new race clears the tower (6/0/9). Hardware 8 ignores J. (C13) The CU sends its own word 6
//   whenever its own rank of a car changes [FW §7.2], so after every counted crossing the car and its neighbours are sent again
// - suspect laps, a full ring of 8, a repeat or a crossing out of order: logged and said, never silent. A lost link while racing → ctx.timingFault
// - (phase 7) the ghost car (ctx.ghost, impact study §13): the ghost car 7 laps at the speed programmed on the CU, its laps go to the race's ghost.
//   Or the smart ghost on a driver address (1-6) under host throttle (C, firmware 3.38/3.39 only): a C frame every 250 ms while the race counts
//   down, runs or is paused, the throttle the race asks for (held at 0 when it must stand: the lights, a pause, a red flag, a deslot). The CU
//   gives the address back to its controller 750 ms after the last frame, so a silent SlotForge stops the ghost; leaving the race hands it back
//   at once. The controller of that address is ignored while the frames come
// - (C1) host throttle holds (firmware 3.38/3.39, setup cuHold): a held Service Stop, a retired car and a Time Token car without time are
//   held at 0 (P in the C frame every 250 ms; the CU gives the car back 750 ms after the last frame). Red flag 'hold' (cuRed): all six held
//   A car held for its pit work in the pit lane while the CU's fuel runs gets the lane button as pressed: the CU refuels a car that stands with the
//   button held [FW §4.3b], and while a C entry is set it ignores the car's own controller. So it fills up during the hold, until its tank is full
// - the pace car: PACE CAR is a toggle and the status frame does not show it. SlotForge follows its own presses, and the track corrects it: a
//   crossing by address 8 means it is out, no crossing for much longer than its lap means a person took it in
// - (C11) red flag and pause by the START hold (cuRed 'start', behind CU_POWER_OFF until race-night test C3+): START holds every car at all
//   red; Resume by ESC (power back at once) or START (the five lights), as cuResume says
// - (pit limiter, behind CU_PIT_LIMITER until race-night test C10) SlotForge drives a car through the pit lane at a slow throttle from the
//   pit entry for cuPitMs, then hands it back
// - (C2, C15, C16) the CU's fuel strategy (carrerafuel.ts): drop per lap, laps left, the box call, refuelling, an empty tank (no laps),
//   the starting fuel on the grid, all on car.dev for every screen and widget
// - (C20) a jump start: the jump-start card of Race Control (card(), jumpPick()) names the car from the CU's blinking lamp and applies the
//   setup's jump-start rule (cuJumpRule)
// - (C21, opt-in cuSlow) slow-downs by the speed word J 0: a Virtual Safety Car (the yellow flag), a car that ran dry, a finished car, fuel
//   weight. Each word makes the CU save for 1.5 s: coalesced per car, never while the start lights are on, restored when the race ends
// - (C27) the fuel-switch flicker: a mode change is taken after 250 ms steady before the fuel warning; (C6) the start check words
// - (phase 7) sector times: every crossing of a car, the finish line (sensor 1) and the Check Lanes 30371 (2 and 3), goes to ctx.sectorCross
//   with the CU's time on the host clock (sectortimes.ts makes the splits), logged as 'cu-sector' for a Check Lane. fresh: the race was not
//   running since the car's last crossing (a pause, a new heat, a lost link). The ghost and the pace car have no sector times
const CarreraRaceLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const P: typeof CarreraProtocolLib = typeof module !== 'undefined' ? require!('./carreraprotocol.js') : root.CarreraProtocol;
  /** what bind needs of the link (carreralink.ts; the tests give a stand-in) */
  type Link = {
    connected: boolean;
    lost: boolean;
    gap: { from: number; to: number } | null;
    versionInfo: SF.CarreraVersionInfo | null;
    status: { start: number; mode: number; fuel: number[]; pitMask: number } | null;
    on(f: (e: SF.CarreraEvent) => void): () => void;
    onStatus(f: () => void): () => void;
    send(cmd: SF.CarreraCommand, key?: string): Promise<boolean>;
  };
  type Options = {
    /** the fuel source of the race: the CU's fuel mode, or SlotForge's own */
    fuelSource?: () => 'cu' | 'slotforge';
    /** the race's positions and the leader's lap go to the position tower and the lap display (default: on) */
    tower?: () => boolean;
    /** the least time between two tower words (ms): the CU sends one J word in about 150 ms (one rail cycle of 75 ms, twice) */
    towerGapMs?: number;
    /** (C14) with the CU's fuel: 'new' fills the tanks at the first start of a race (not after a red flag), 'every' at every start */
    fill?: () => 'new' | 'every';
    /** how long the start walk waits for the light to move before START goes again (ms) */
    startRetryMs?: number;
    /** the first start of a race waits at all red for Go on Race Control, or START on the Control Unit (default: no) */
    wait?: () => boolean;
    /** the track has a pace car (default: yes); without one a yellow flag slows every car instead */
    pace?: () => boolean;
    name?: string;
  };
  const NAME = 'Carrera Control Unit';
  const DW: typeof DeviceWordsLib = typeof module !== 'undefined' ? require!('./devicewords.js') : root.DeviceWords;
  const FU: typeof CarreraFuelLib = typeof module !== 'undefined' ? require!('./carrerafuel.js') : root.CarreraFuel;
  /** the share of full speed the field is taken to drive at behind the pace car (a lap under yellow is not a missed crossing) */
  const PACE_SHARE = 0.5;
  const ML = (): typeof MissedLapsLib => (typeof module !== 'undefined' ? require!('./missedlaps.js') : root.MissedLaps);
  const CCl = (): typeof CarControlLib | null =>
    root.CarControl || (typeof module !== 'undefined' ? (require!('./carcontrol.js') as typeof CarControlLib) : null);
  const WGr = (): typeof WeatherGripLib | null => root.WeatherGrip || (typeof module !== 'undefined' ? require!('./weathergrip.js') : null);
  // (C1: the reasons a car must stand; every kind of pit work holds by the shared hold API: pithold. Review WT3: a failure that stops the car,
  // an engine failure is held where it is, and retired)
  const HOLD_SRC = ['pithold', 'token', 'retired', 'failure'];
  const HOLD_WORDS: Record<string, string> = {
    pithold: 'Service Stop',
    token: 'time is up',
    retired: 'retired',
    failure: 'failure',
    red: 'red flag'
  };
  // (C21) the speed level (1-10) of each slow-down (the virtual Safety Car is one level below each car's own: review FS12)
  const SLOW_LEVEL = { dry: 3, done: 2 };
  const secs = (ms: number) => (ms / 1000).toFixed(3) + ' s';
  // the CU's start light (0-11) as the race's lights (0-5): 1 is all red before the count, 2-6 one to five lights, 7 lights out (C8: GO)
  const lightsOf = (s: number | null | undefined) => (s === null || s === undefined ? 0 : s >= 2 && s <= 6 ? s - 1 : 0);
  const counting = (s: number | null | undefined) => s !== null && s !== undefined && s >= 1 && s <= 6;
  /** two crossings this close keep the CU's own distance, unless the fit of its clock moved more than NEAR_FIT_MS */
  const NEAR_MS = 2000,
    NEAR_FIT_MS = 100;
  /** a pace car that is sent in may cross the line once more within this time, on its way to the pit lane */
  const PACE_IN_MS = 30000;
  const START_RETRY_MS = 1500; // (C7: START again when the light did not move, RaceLab's rule)

  // what the race should be told about the fuel before a start ('' = all is well). mode: the CU's mode bits; sfFuel: SlotForge's fuel system is on
  function fuelWarning(source: 'cu' | 'slotforge', mode: number | null, sfFuel: boolean) {
    if (mode === null) return '';
    const fuel = !!(mode & 3), // (bit 2: REAL fuel, set beside bit 1 or instead of it)
      adapter = !!(mode & 4);
    if (source === 'cu') {
      if (!fuel)
        return 'This race uses the fuel of the Control Unit, but its fuel mode is off. Switch fuel mode on at the Control Unit, or choose SlotForge fuel.';
      if (!adapter)
        return 'This race uses the fuel of the Control Unit, but no pit-lane adapter is connected: the Control Unit does not report the fuel without one.';
      if (sfFuel)
        return 'This race uses the fuel of the Control Unit, and SlotForge fuel is on in the race setup too. Switch one of them off: never both.';
      return '';
    }
    if (fuel)
      return 'This race uses SlotForge fuel, but the fuel mode of the Control Unit is on: the cars would run dry twice. Switch fuel mode off at the Control Unit.';
    return '';
  }

  // START pressed on the CU itself (its lights went from racing to all red, or from all red to the count): what the race does with it. Before a
  // race it starts the race's countdown with the CU's; on a red flag it is the restart; during a race it is what the setup chose (cuStartKey,
  // docs/previews/trackcall-per-device.html): 'say' (only said), 'pause' (the race pauses with the CU, the default) or 'red' (a red flag)
  function startKeyAction(phase: string, flag: string, choice: unknown): 'start' | 'restart' | 'say' | 'pause' | 'red' | 'none' {
    if (phase === 'ready' || phase === 'between') return 'start';
    if (phase === 'paused' && flag === 'red') return 'restart';
    if (phase === 'running') return choice === 'say' || choice === 'red' ? choice : 'pause';
    return 'none';
  }

  // A CU time on the host clock (Carrera_PC_Protocol.md 'Host mapping'): hostMs ≈ cuMs + offset, the offset re-fitted from the minimum of
  // (arrival - cuMs), and its rate fitted too (a CU clock a little slow or fast drifts by seconds an hour). Per clock epoch: the minimum of each
  // BUCKET_MS of crossings is kept for the last BUCKETS buckets; the lower edge of those minima (a line through them, moved down to the lowest)
  // gives the offset now. Until there are enough buckets for a rate, the minimum of the last two buckets (a sliding window). Never later than
  // the arrival itself
  function hostClock(o: { bucketMs?: number; buckets?: number } = {}) {
    const BUCKET_MS = o.bucketMs ?? 15000,
      BUCKETS = o.buckets ?? 20,
      MAX_RATE = 0.01; // (a rate past 1 % is not a clock: the window minimum alone)
    type Bucket = { t0: number; t: number; d: number }; // (t0: the bucket's start; t, d: its minimum and when)
    const epochs = new Map<number, Bucket[]>();
    const offsetAt = (b: Bucket[], h: number) => {
      const n = b.length,
        recent = Math.min(b[n - 1]!.d, n > 1 ? b[n - 2]!.d : Infinity);
      if (n < 4) return recent;
      let st = 0,
        sd = 0;
      for (const x of b) {
        st += x.t;
        sd += x.d;
      }
      const mt = st / n,
        md = sd / n;
      let num = 0,
        den = 0;
      for (const x of b) {
        num += (x.t - mt) * (x.d - md);
        den += (x.t - mt) * (x.t - mt);
      }
      const rate = den > 0 ? num / den : 0;
      if (!(Math.abs(rate) <= MAX_RATE)) return recent;
      let low = Infinity;
      for (const x of b) low = Math.min(low, x.d - rate * (x.t - mt));
      return low + rate * (h - mt);
    };
    // (crossorder.ts) two times close together keep the distance the CU gave them, also when the fit moved between their reports: who crossed first
    // is the CU's word
    let near: { epoch: number; cuMs: number; at: number } | null = null;
    const keep = (epoch: number, hostMs: number, cuMs: number, fit: number) => {
      const at0 = near && near.epoch === epoch && Math.abs(cuMs - near.cuMs) <= NEAR_MS ? near.at + (cuMs - near.cuMs) : fit,
        at = Math.min(hostMs, Math.abs(at0 - fit) <= NEAR_FIT_MS ? at0 : fit);
      near = { epoch, cuMs, at };
      return at;
    };
    return (epoch: number, hostMs: number, cuMs: number) => {
      const d = hostMs - cuMs;
      let b = epochs.get(epoch);
      if (!b) {
        b = [];
        epochs.set(epoch, b);
        if (epochs.size > 8) epochs.delete(epochs.keys().next().value!);
      }
      const last = b[b.length - 1];
      if (last && hostMs - last.t0 < BUCKET_MS) {
        if (d < last.d) {
          last.d = d;
          last.t = hostMs;
        }
      } else {
        b.push({ t0: hostMs, t: hostMs, d });
        if (b.length > BUCKETS) b.shift();
      }
      return keep(epoch, hostMs, cuMs, cuMs + offsetAt(b, hostMs));
    };
  }
  // (C6) the words of the start check about the Control Unit itself: the tower's display against the race's cars, the real-fuel mode
  function startCheck(mode: number | null, display: number | null, o: { special: boolean; source: 'cu' | 'slotforge' }) {
    const out: string[] = [];
    if (display === 6 && o.special)
      out.push(
        'The Position Tower shows 6 cars: the ghost and pace car are not ranked on it. Hold BRAKE while switching the Control Unit on to show 8.'
      );
    if (mode !== null && o.source === 'cu' && mode & 2)
      out.push('The Control Unit runs real fuel: the cars use their fuel gauge themselves (heavier on a full tank).');
    if (mode !== null && o.source === 'cu' && !(mode & 3))
      out.push(
        'If the fuel switch is on but reads off, the keys may be locked (CODE held at power-up): the Control Unit then reads it as off.'
      );
    return out;
  }
  function bind(link: Link, ctx: SF.DeviceRaceContext, o: Options = {}) {
    const name = o.name || NAME;
    const fuelSource = () => (o.fuelSource ? o.fuelSource() : 'slotforge');
    let stopped = false,
      // the race's countdown that follows the CU: its lights and its GO (race.ts runLights)
      lightsRun: { show: (n: number) => boolean; go: () => void } | null = null,
      // the CU went (GO) while the race was not counting down (START pressed on the CU during the pre-race call)
      goSeenAt: number | null = null,
      // START was pressed on the CU and the race was asked to start (its GO may come before the race counts down)
      cuStartedAt: number | null = null,
      // SlotForge put the pace car out (T1): it takes it in again. (review) T1 is a toggle and the CU keeps its state: paceOn is what the CU
      // acknowledged; paceFlying counts the presses that wait for their answer; paceHold: after a gap or a press without an answer the state is
      // not sure, so SlotForge presses nothing by itself while the race wants what it wanted then ('next': taken at the next sync)
      paceOn = false,
      paceFlying = 0,
      paceHold: boolean | 'next' | null = null,
      paceDoubt = false, // (paceHold because the state is not sure)
      paceSaved = false, // (a save took it in while the race wants it out: SlotForge sends it out again)
      powerOff = false,
      // a new run: the race was not running in between (a pause, a new heat, a lost link): the next lap of every car has no CU lap time
      runSeq = 0,
      lastPhase = '',
      lastEngine: unknown = null,
      wasConnected = link.connected,
      stopSaid = false,
      // START was pressed on the CU during the race and the race paused with it: the CU is at all red until Resume presses START (the count)
      startPause = false;
    const fuelSeen = new Map<number, number>(); // per CU address: the fuel last seen (0-15), for the CU fuel calls (audiocalls.ts)
    const carSeq = new Map<number, number>(),
      secSeq = new Map<number, number>(), // (phase 7) per CU address: the run of its last crossing of any sensor, for the sector times
      finishedSent = new Set<number>(),
      unknownSaid = new Set<number>(),
      toHostClock = hostClock(); // per CU clock epoch: maps a CU time to the host clock (the offset and its rate)
    const log = (kind: string, i: number, data: Record<string, unknown>) => ctx.log('cu-' + kind, i, data);
    const say = (text: string) => ctx.notice(name + ': ' + text);
    /** the laps the Race Director is asked about: one that may hold a missed crossing (missedlaps.ts) */
    const missed = ML().create({
      eng: () => {
        try {
          return ctx.eng();
        } catch {
          return null;
        }
      },
      now: () => ctx.now(),
      log,
      changed: () => {
        devices();
        if (ctx.redraw) ctx.redraw();
      }
    });
    const keys = () => !!(link.versionInfo && link.versionInfo.keys);
    // a CU address → the index of its car in the race (-1: none)
    const pairedOf = (i: number) => {
      try {
        const c = ctx.eng().cars[i];
        return c && c.address !== null && c.address !== undefined && c.address !== '' ? c.address : null;
      } catch {
        return null;
      }
    };
    // (phase 7) the ghost's address: 7, or the driver address of the smart ghost; it is never a car of the race
    const ghost = ctx.ghost || null,
      ghostAddress = ghost ? ghost.address : null,
      hostThrottle = !!ghost && ghost.drive === 'throttle';
    const carOf = (address: number) => {
      if (address === ghostAddress) return -1;
      const a = ctx.addressIndex(address);
      if (a >= 0) return a;
      if (address < 1 || address > 6) return -1;
      const i = ctx.slotIndex(address - 1);
      return i >= 0 && pairedOf(i) === null ? i : -1; // (a car paired with another address does not take this one's laps)
    };
    // the CU address of car i (for the J words): the address paired with it, else its slot + 1
    const addressOf = (i: number) => {
      for (let a = 1; a <= 8; a++) if (carOf(a) === i) return a;
      return 0;
    };
    const sfFuelOn = () => {
      try {
        const e = ctx.eng();
        return !!(e && e.fuel && e.fuel.on);
      } catch {
        return false;
      }
    };
    function warnFuel() {
      const w = fuelWarning(fuelSource(), link.status ? link.status.mode : null, sfFuelOn());
      if (w) {
        log('fuel-mismatch', -1, { source: fuelSource(), mode: link.status ? link.status.mode : null });
        say(w);
      }
      return w;
    }
    // START was sent and the status does not show the start phase yet: a speed word now would reach the CU while it arms and abort the start
    let startSentAt: number | null = null;
    const startOnItsWay = () => startSentAt !== null && ctx.now() - startSentAt < START_RETRY_MS;
    const press = (key: 1 | 2 | 3) => {
      if (key === 2) startSentAt = ctx.now();
      log('key', -1, { key: key === 2 ? 'START' : key === 1 ? 'PACE CAR' : 'none' });
      return link.send({ cmd: 'press', key });
    };
    // (C7) waiting for the start light: resolved by the next status (or event) that passes, or false after ms
    const waiters = new Set<() => void>();
    const lightNow = () => (link.status ? link.status.start : null);
    function waitLight(ok: (s: number | null) => boolean, ms: number): Promise<boolean> {
      return new Promise(res => {
        if (ok(lightNow())) return res(true);
        let timer: ReturnType<typeof setTimeout> | null = null;
        const check = () => {
          if (stopped || ok(lightNow())) {
            waiters.delete(check);
            if (timer !== null) clearTimeout(timer);
            res(!stopped);
          }
        };
        waiters.add(check);
        timer = setTimeout(() => {
          waiters.delete(check);
          res(false);
        }, ms);
        const t = timer as unknown as { unref?: () => void };
        if (typeof t.unref === 'function') t.unref();
      });
    }
    const wakeWaiters = () => [...waiters].forEach(f => f());
    // (review) the pace car as it will be when the presses on their way are answered
    const paceWill = () => paceOn !== (paceFlying % 2 === 1);
    // the pace car is not sure any more: the Race Director checks it, and SlotForge presses nothing by itself until the flag changes
    const paceUnsure = (why: string) => {
      paceHold = 'next';
      paceDoubt = true;
      log('pace-check', -1, { why });
      say(`${why} Check the pace car at the track: SlotForge does not press PACE CAR by itself until the flag changes.`);
    };
    // the CU was reset (its start lights at all red, a clock that went back: switched off and on), or it saved: the pace car is in
    const paceReset = (why: 'start' | 'save') => {
      if (paceOn) {
        paceWentIn();
        paceSaved = why === 'save';
        log('pace-car', -1, { out: false, why }); // (the pace car's row and widget)
      }
      paceOn = false;
      paceHold = null;
      paceDoubt = false;
    };
    // what the track shows of the pace car: its crossings (address 8) since it went out or in, on the CU's clock mapped to the host's
    let paceSeen: number[] = [],
      paceInAt: number | null = null; // (when it was sent in: it may cross the line once more on its way to the pit lane)
    const paceWentIn = () => {
      paceInAt = ctx.now();
      paceSeen = [];
    };
    /** the track says the pace car is out (or in), not what SlotForge thought: the state is corrected, and SlotForge leaves the key alone until the
     * race wants something else than now. A press then does what it means to */
    const paceFound = (out: boolean) => {
      paceOn = out;
      paceHold = 'next';
      paceDoubt = false;
      if (!out) paceWentIn();
      log('pace-car', -1, { out, flag: ctx.flag(), phase: ctx.phase(), why: 'track' });
      say(
        out
          ? 'the pace car is on the track (PACE CAR was pressed on the Control Unit). Press PACE CAR there to take it in.'
          : 'the pace car has not come round any more: it went in (PACE CAR or ESC was pressed on the Control Unit).'
      );
    };
    /** a crossing by address 8 at `at` (host time) */
    function paceCrossing(at: number) {
      if (paceFlying) return; // (a press waits for its answer)
      if (paceOn) {
        paceSeen = [...paceSeen, at].slice(-3);
        if (paceDoubt) paceHold = null; // (after a gap its state is sure again: SlotForge follows the flags)
        paceDoubt = false;
        return;
      }
      if (paceInAt !== null && at - paceInAt < PACE_IN_MS && !paceSeen.length) {
        paceSeen = [at]; // (its last pass on the way in; a second one is a pace car that is out)
        return;
      }
      paceSeen = [at];
      paceFound(true);
    }
    /** the pace car that came round lap after lap has not for more than two of its laps: it went in */
    function paceGone() {
      if (!paceOn || paceFlying || paceSeen.length < 2) return;
      const [a, b] = paceSeen.slice(-2),
        lap = b - a;
      if (lap > 0 && ctx.now() - b > lap * 2.5 + 2000) paceFound(false);
    }

    // ---- the position tower and the lap display (J words 6 and 17/18) ----
    type TowerShown = { lap: number | null; high: number | null; pos: Map<number, number> };
    const towerGap = o.towerGapMs ?? 150;
    const tower = {
      want: { lap: null, high: null, pos: new Map() } as TowerShown,
      sent: { lap: null, high: null, pos: new Map() } as TowerShown,
      clear: false,
      busy: false,
      timer: null as ReturnType<typeof setTimeout> | null
    };
    const towerOn = () => (o.tower ? !!o.tower() : true) && !!(link.versionInfo && link.versionInfo.words);
    // what the tower shows is not known (a reconnect, START on the CU cleared it): everything is sent again
    const towerForget = () => {
      tower.sent = { lap: null, high: null, pos: new Map() };
    };
    // the race's standings → the position of each CU address (1-8) and the leader's lap. false: the race has no standings to show
    function towerWant(eng: any): boolean {
      // any: the race engine (engine.ts createRace), read as it is
      let rows: SF.RaceStanding[] | null = null;
      try {
        rows = eng && typeof eng.standings === 'function' ? eng.standings() : null;
      } catch {
        rows = null;
      }
      if (!Array.isArray(rows) || !rows.length) return false;
      const pos = new Map<number, number>();
      let p = 0,
        lap = 0;
      for (const r of rows) {
        if (!r || !r.car || r.car.comparisonOnly) continue;
        lap = Math.max(lap, Array.isArray(r.car.laps) ? r.car.laps.length : 0);
        if (++p > 8) continue;
        const a = addressOf(r.index);
        if (a && !pos.has(a)) pos.set(a, p);
      }
      tower.want = { lap, high: null, pos };
      return true;
    }
    // (C13) a counted crossing: the CU may have sent its own rank of this car and of the cars it passed, so they go again
    function towerTouch(address: number) {
      const w = tower.want.pos,
        p = w.get(address);
      tower.sent.pos.delete(address);
      if (p === undefined) return;
      for (const [a, q] of w) if (q === p - 1 || q === p + 1) tower.sent.pos.delete(a);
    }
    // the next word the tower needs: the clear, the lap (high nibble, then the low one that shows it), then P1, P2…
    function towerNext(): { cmd: SF.CarreraCommand; key: string; done: () => void } | null {
      if (tower.clear)
        return {
          cmd: { cmd: 'word', word: 6, address: 0, value: 9 },
          key: 'J6:clear',
          done: () => {
            tower.clear = false;
            towerForget();
          }
        };
      const w = tower.want,
        s = tower.sent;
      if (w.lap !== null && w.lap !== s.lap) {
        const [hi, lo] = P.lapWords(w.lap) as Extract<SF.CarreraCommand, { cmd: 'word' }>[];
        if (s.high !== hi.value)
          return {
            cmd: hi,
            key: 'J17',
            done: () => {
              s.high = hi.value;
            }
          };
        return {
          cmd: lo,
          key: 'J18',
          done: () => {
            s.lap = w.lap;
          }
        };
      }
      let next: [number, number] | null = null;
      for (const [a, p] of w.pos) if (s.pos.get(a) !== p && (!next || p < next[1])) next = [a, p];
      if (!next) return null;
      const [a, p] = next;
      return {
        cmd: { cmd: 'word', word: 6, address: a - 1, value: p },
        key: 'J6:' + a,
        done: () => {
          s.pos.set(a, p);
        }
      };
    }
    // one word at a time: the next goes towerGap after the last one was answered
    function towerPump() {
      if (stopped || tower.busy || tower.timer !== null || !link.connected || !towerOn()) return;
      const n = towerNext();
      if (!n) return;
      tower.busy = true;
      void link.send(n.cmd, n.key).then(ok => {
        tower.busy = false;
        if (ok) n.done();
        if (stopped) return;
        // (not answered: tried again a little later, never in a loop)
        const gap = ok ? towerGap : Math.max(towerGap, 1000);
        if (gap > 0)
          tower.timer = setTimeout(() => {
            tower.timer = null;
            towerPump();
          }, gap);
        else towerPump();
      });
    }

    // (C14) With SlotForge connected START neither refills the tanks nor resets the CU's clock [FW §3.1]: the tanks are filled at arming only
    // after J6091 (the tower clear), which SlotForge sends before the first start of a race (or every start, by the device page's choice).
    // So a restart after a red flag runs the CU's lights too: the old soft restart (the race's own countdown) is gone
    let firstStart = true; // (no GO yet in this race or heat)
    const retryMs = o.startRetryMs ?? START_RETRY_MS;
    // (C12) the CU ranks by best lap in practice and qualifying, by the race otherwise
    const bestLap = () => {
      const t = ctx.setup && ctx.setup.sessionType;
      return t === 'practice' || t === 'qualifying';
    };
    let walking = 0;
    // the start waits at all red: the cars are placed and each driver can lower the starting fuel, as with Carrera's own PC program
    let waitsGo: (() => void) | null = null;
    async function waitGo(live: () => boolean) {
      log('start-wait', -1, { on: true });
      let gone = false;
      waitsGo = () => (gone = true);
      if (lightsRun) lightsRun.show(0); // (Race Control draws its Go button)
      while (live() && !gone && lightNow() === 1) await waitLight(x => x !== 1 || gone || !live(), 250);
      waitsGo = null;
      log('start-wait', -1, { on: false, how: gone ? 'go' : live() ? 'cu' : 'off' });
      if (live()) return gone && lightNow() === 1;
      // (the start was called off, or the race left: ESC gives the cars their power back)
      if (!stopped && link.connected && lightNow() === 1 && ctx.phase() !== 'countdown') void press(1);
      return false;
    }
    // (C7, C25, C14, C12) the keys of a start, one at a time
    async function walk(run: number) {
      const live = () => !stopped && walking === run && lightsRun !== null;
      // the pace car in first: START is not read while it is out [FW §2.3]
      if (lightNow() === 0 && paceWill()) {
        log('pace-car', -1, { out: false, why: 'start' });
        paceFlying++;
        const ok = await press(1);
        paceFlying = Math.max(0, paceFlying - 1);
        if (ok) {
          paceOn = false;
          paceWentIn();
        }
        if (!live()) return;
      }
      for (let tries = 0; lightNow() !== 1 && tries < 3; tries++) {
        if (!live()) return;
        const s = lightNow();
        if (counting(s) && s !== 1) return; // (counting already)
        if (tries === 0 && fuelSource() === 'cu' && (firstStart || (o.fill ? o.fill() : 'new') === 'every')) {
          log('fill', -1, {});
          await link.send({ cmd: 'word', word: 6, address: 0, value: 9 }, 'J6:clear'); // (J6091: the CU refills at arming)
          towerForget();
        }
        await press(2);
        if (await waitLight(x => x === 1 || (x !== null && x >= 2 && x <= 7), retryMs)) break;
        if (live()) log('start-again', -1, { light: lightNow() });
      }
      if (!live() || lightNow() !== 1) return;
      // all red: the crossings are ignored now, so the CU's clock, laps and ranks start afresh (its tower words then match the race's order)
      await link.send({ cmd: 'reset', clear: true, best: bestLap() }, '=');
      if (firstStart && o.wait && o.wait() && !(await waitGo(live))) return;
      for (let tries = 0; tries < 3 && live() && lightNow() === 1; tries++) {
        await press(2);
        if (await waitLight(x => x !== 1, retryMs)) return;
        if (live()) log('start-again', -1, { light: lightNow() });
      }
    }
    // ---- the start lights: the race hands its countdown to the CU ----
    function startLights(show: (n: number) => boolean, go: () => void) {
      if (stopped) return;
      const fromCu = cuStartedAt !== null && ctx.now() - cuStartedAt < 60000;
      cuStartedAt = null;
      lightsRun = { show, go };
      warnFuel();
      // (the CU went already: START was pressed on it while the race was still saying its pre-race call)
      if (fromCu && goSeenAt !== null && ctx.now() - goSeenAt < 30000) {
        goSeenAt = null;
        lightsRun = null;
        go();
        return;
      }
      goSeenAt = null;
      const s = link.status ? link.status.start : null;
      // (C11) the START hold, resumed by ESC: the power comes back at once, no lights (a heat after one that ended in the hold has its lights)
      if (holdOn && holdHeat === lastEngine && s === 1 && resumeMode() === 'esc' && keys()) {
        holdOn = false;
        log('start-hold', -1, { on: false, how: 'esc' });
        void press(1).then(() => {
          const r = lightsRun;
          lightsRun = null;
          if (r) {
            r.show(0);
            r.go();
          }
        });
        return;
      }
      holdOn = false;
      if (!keys())
        say(
          `press START on the Control Unit${s === 1 ? '' : ' (twice)'} to run the start lights: this firmware cannot be started from the PC.`
        );
      else if (s === 1 || !counting(s)) void walk(++walking); // (racing 0, all red 1, after a false start 8/9: the walk)
      show(lightsOf(s));
    }

    // ---- what the CU says ----
    const toHost = (e: Extract<SF.CarreraEvent, { type: 'crossing' }>) => toHostClock(e.epoch, e.hostMs, e.cuMs);
    // (phase 7) a crossing of any sensor by car i → the race's sector times
    function sectorCross(i: number, e: Extract<SF.CarreraEvent, { type: 'crossing' }>, at: number) {
      const fresh = secSeq.get(e.address) !== runSeq;
      secSeq.set(e.address, runSeq);
      if (!ctx.sectorCross) return;
      if (e.sector !== 1) log('sector', i, { address: e.address, sector: e.sector, cuMs: e.cuMs, splitMs: e.splitMs });
      ctx.sectorCross(i, e.sector, at, fresh ? { fresh: true } : undefined);
    }
    function crossing(e: Extract<SF.CarreraEvent, { type: 'crossing' }>) {
      if (e.sector !== 1) {
        // a Check Lane: a sector time, never a lap. (The ghost's and an unpaired pace car's are not timed)
        const i = e.address === ghostAddress ? -1 : e.car === 'driver' ? carOf(e.address) : ctx.addressIndex(e.address);
        if (i >= 0) sectorCross(i, e, toHost(e));
        return;
      }
      if (ghost && e.address === ghostAddress) {
        const at = toHost(e),
          fresh = carSeq.get(e.address) !== runSeq;
        carSeq.set(e.address, runSeq);
        const measured = e.lapMs !== null && !e.spansEpoch && !fresh && !e.suspect ? e.lapMs : undefined;
        log('ghost', -1, { address: e.address, cuMs: e.cuMs, lapMs: measured ?? null });
        if (ctx.phase() === 'running') ghost.lap(at, measured);
        return;
      }
      let i = e.car === 'driver' ? carOf(e.address) : ctx.addressIndex(e.address);
      // (3A) a driver address that is not in the race: the car hops in, and this crossing starts its timing
      if (i < 0 && e.car === 'driver' && ctx.joinCar && e.address >= 1 && e.address <= 6) {
        i = ctx.joinCar(e.address, toHost(e));
        if (i >= 0) {
          log('join', i, { address: e.address, cuMs: e.cuMs });
          unknownSaid.delete(e.address);
        }
      }
      if (i < 0) {
        if (e.car !== 'driver') {
          log(e.car, -1, { address: e.address, cuMs: e.cuMs });
          if (e.car === 'pace') paceCrossing(toHost(e));
        } else {
          log('unpaired', -1, { address: e.address, cuMs: e.cuMs });
          if (!unknownSaid.has(e.address)) {
            unknownSaid.add(e.address);
            say(`car ${e.address} crosses the line, but this race takes no car that joins: its laps are not counted.`);
          }
        }
        return;
      }
      const at = toHost(e),
        fresh = carSeq.get(e.address) !== runSeq;
      carSeq.set(e.address, runSeq);
      const measured = e.lapMs !== null && !e.spansEpoch && !fresh ? e.lapMs : undefined;
      if (e.suspect) log('suspect', i, { address: e.address, lapMs: e.lapMs });
      if (e.spansEpoch) log('epoch-lap', i, { address: e.address });
      // (a lap that may hold a missed crossing, or one across a reset of the CU's clock, is never an estimated deslot by itself: the Race Director
      // says what it was, as on Scalextric Pro). The first lap after a pause is long on the CU's clock only, which ran on
      const suspect = !!e.suspect && !fresh,
        doubt = suspect || !!e.spansEpoch,
        before = lapsOf(i);
      const counted = ctx.crossCar(
        i,
        at,
        false,
        measured !== undefined || doubt
          ? { ...(measured !== undefined ? { measuredMs: measured } : {}), ...(doubt ? { doubt: true } : {}) }
          : undefined
      );
      // (a lap with a pit stop in it is long for that reason)
      // (nor one driven behind the pace car)
      const asked = suspect && missed.asks(i, e.lapMs || 0, at, e.usualMs ?? null);
      if (suspect && !asked) log('slowed-lap', i, { address: e.address, lapMs: e.lapMs });
      if (asked && !(lapsOf(i) > before && pitLapOf(i))) {
        say(
          `car ${e.address}: a lap of ${secs(e.lapMs || 0)} is far longer than its usual ones. A lap may have been missed: Race Control asks.`
        );
        if (lapsOf(i) > before) missed.add({ i, lap: lapsOf(i), ms: e.lapMs || 0, usualMs: e.usualMs ?? null, gap: false });
      }
      // (the finish line closes the car's lap of sector times; review: not a crossing the race rejected, such as a double count under the minimum lap)
      if (counted !== false) {
        sectorCross(i, e, at);
        towerTouch(e.address);
        if (fuelSource() === 'cu') {
          strat.lap(e.address, lapsOf(i));
          boxCheck(e.address, i);
        }
      }
    }
    // START on the CU goes on with the race: its lights run already while the race takes them over (race.ts restartCountdown)
    let ownLights = false;
    const withLights = (act: () => void) => {
      ownLights = true;
      try {
        act();
      } finally {
        ownLights = false;
      }
    };
    function startLight(from: number | null, to: number) {
      const phase = ctx.phase();
      startSentAt = null; // (the CU took START)
      if (phase === 'review' && ctx.redraw) ctx.redraw(); // (the final check says whether the cars are held)
      if (to === 1) holdSeen = true;
      if (to === 1) {
        paceReset('start'); // (START on the CU takes the pace car in)
        if (from !== 1) {
          towerForget(); // (and clears the tower itself)
          tower.clear = false;
        }
      }
      if (to === 1 && from !== 1) log('start-ready', -1, { from }); // (all red: the start is ready, audiocalls.ts custart)
      wakeWaiters();
      if (lightsRun) {
        // called off on the CU (ESC at all red): the race's countdown is called off too
        if (from === 1 && to === 0) {
          lightsRun = null;
          log('start-cancelled', -1, {});
          ctx.actions.red();
          say('the start was called off on the Control Unit.');
          return;
        }
        if (!lightsRun.show(lightsOf(to))) lightsRun = null; // (the race left its countdown)
        return;
      }
      // (START on the CU paused the race) START pressed on it again: its lights run, and the race goes on with them
      if (startPause && from === 1 && to >= 2 && to <= 6 && phase === 'paused' && ctx.flag() !== 'red') {
        log('start-key', -1, { from, to, act: 'resume' });
        withLights(ctx.actions.pause);
        return;
      }
      // START pressed on the CU itself: the race counts down with it (not SlotForge's own START hold, C11)
      if (from !== null && !counting(from) && counting(to) && !(ownStartAt !== null && ctx.now() - ownStartAt < 3000)) {
        const act = startKeyAction(phase, ctx.flag(), ctx.setup && ctx.setup.cuStartKey);
        log('start-key', -1, { from, to, act });
        if (act === 'start') {
          cuStartedAt = ctx.now();
          ctx.actions.start();
        } else if (act === 'restart')
          withLights(ctx.actions.red); // (a restart after a red flag)
        else if (act === 'pause') {
          startPause = true; // (resumeLights: going on runs the CU's lights first)
          ctx.actions.pause();
          say('START was pressed on the Control Unit: its lights are red and the cars have no power. The race is paused with it.');
        } else if (act === 'red') {
          startPause = true;
          ctx.actions.red();
          say('START was pressed on the Control Unit: its lights are red and the cars have no power. Red flag.');
        } else if (act === 'say')
          say(
            'START was pressed on the Control Unit: its lights are red and the cars have no power. SlotForge does not pause the race by itself.'
          );
      }
    }
    function go() {
      log('go', -1, {});
      firstStart = false;
      if (lightsRun) {
        const r = lightsRun;
        lightsRun = null;
        r.show(0);
        r.go();
      } else if (cuStartedAt !== null && ['ready', 'between', 'countdown'].includes(ctx.phase())) goSeenAt = ctx.now(); // (only a start that came from the CU)
    }
    function falseStart() {
      log('false-start', -1, { start: link.status ? link.status.start : null });
      jumpOpen = true; // (C20: the jump-start card; before red, whose update draws it)
      if (lightsRun) {
        lightsRun = null;
        if (!firstStart) startPause = true; // (a restart: the CU holds the cars, so going on runs its lights again)
        ctx.actions.red(); // (calls the countdown off: the race waits for Start again)
      }
      say(
        'jump start! The blinking lamp of the Control Unit shows the car (L1 car 1, L2 car 2, L4 car 3, L5 car 4, L3 car 5 or 6): name it on Race Control. ' +
          (firstStart ? 'Press Start to run the lights again.' : 'Resume runs the lights again.')
      );
    }
    // ---- (C2, C15, C16) the fuel strategy ----
    const strat = FU.create(),
      emptySaid = new Set<number>(),
      boxSaid = new Map<number, string>();
    function readFuel(fuel?: number[]) {
      const st = link.status,
        cu = fuelSource() === 'cu';
      // (with SlotForge fuel the CU's own fuel still runs when its fuel mode is on: an empty car is said all the same)
      if (!st || (!cu && !(Number(st.mode) & 3))) return;
      for (let a = 1; a <= 6; a++) {
        const f = (fuel || st.fuel)[a - 1];
        if (f === undefined) continue;
        if (cu) strat.reading(a, f, !!((st.pitMask >> (a - 1)) & 1), st.start === 1);
        const i = carOf(a);
        if (i < 0) continue;
        // an empty tank: the CU slows the car and drops its crossings until it refuels [FW §4.3]
        if (f === 0 && !emptySaid.has(a) && ctx.phase() === 'running') {
          emptySaid.add(a);
          log('empty', i, { address: a, source: cu ? 'cu' : 'slotforge' });
          say(
            cu
              ? `car ${a} ran dry: the Control Unit slows it and does not count its laps until it refuels in the pit lane.`
              : `car ${a} ran dry on the Control Unit's own fuel (its fuel mode is on): it slows the car and does not count its laps until it refuels in the pit lane. Switch fuel mode off at the Control Unit: this race uses SlotForge fuel.`
          );
        } else if (f > 0) emptySaid.delete(a);
      }
    }
    const lapsOf = (i: number) => {
      try {
        const c = ctx.eng().cars[i];
        return c && Array.isArray(c.laps) ? c.laps.length : 0;
      } catch {
        return 0;
      }
    };
    /** the last lap of car i had a pit stop in it */
    const pitLapOf = (i: number) => {
      try {
        const c = ctx.eng().cars[i];
        return !!c && Array.isArray(c.pitLaps) && c.pitLaps.includes(c.laps.length - 1);
      } catch {
        return false;
      }
    };
    const toGoOf = (i: number) => {
      try {
        const lim = Number(ctx.eng().lapLimit);
        return lim > 0 ? Math.max(0, lim - lapsOf(i)) : null;
      } catch {
        return null;
      }
    };
    function boxCheck(a: number, i: number) {
      const sg = strat.of(a, toGoOf(i));
      const key = sg.box === 'soon' ? 'soon' : sg.box;
      if (boxSaid.get(a) === key) return;
      boxSaid.set(a, key);
      if (sg.box === 'now' || sg.box === 'soon') log('box', i, { address: a, box: sg.box, boxIn: sg.boxIn, lapsLeft: sg.lapsLeft });
    }

    // ---- (C20) the jump start: the person reads the CU's blinking lamp, SlotForge names the car and applies the rule ----
    let jumpOpen = false;
    const jumpRule = () => {
      const r = ctx.setup && ctx.setup.cuJumpRule;
      return r === 'time' || r === 'points' || r === 'drive' || r === 'none' ? r : 'none';
    };
    const jumpSecs = () => {
      const n = Number(ctx.setup && ctx.setup.cuJumpSecs);
      return Number.isFinite(n) && n > 0 ? Math.min(60, n) : 5;
    };
    function jumpPick(address: number) {
      if (!jumpOpen) return false;
      jumpOpen = false;
      if (!address) {
        log('false-starter', -1, { address: null });
        return true;
      }
      const i = carOf(address),
        rule = jumpRule();
      log('false-starter', i, { address, lamp: P.FALSE_START_LAMP[address - 1], rule });
      let given = '';
      try {
        const eng = ctx.eng();
        if (i >= 0 && rule === 'time' && eng.addTime && eng.addTime(i, jumpSecs() * 1000)) given = `${jumpSecs()} s added`;
        if (i >= 0 && rule === 'points' && eng.addPoints && eng.addPoints(i, 1, ctx.now())) given = 'a penalty point';
        // (race systems DP10) a drive-through, given when the race starts (penaltyrules.ts)
        if (i >= 0 && rule === 'drive' && eng.jumpStart && eng.jumpStart(i, ctx.now()))
          given = firstStart ? 'a drive-through when the race starts' : 'a drive-through';
      } catch {
        given = '';
      }
      say(
        `jump start by car ${address}${given ? ': ' + given : ''}. ${firstStart ? 'Press Start to run' : 'Resume runs'} the lights again.`
      );
      return true;
    }
    function card() {
      const laps = missed.card();
      if (!jumpOpen || !['countdown', 'ready', 'between', 'paused'].includes(ctx.phase())) return laps;
      const name = (a: number) => {
        const i = carOf(a);
        try {
          const c = i >= 0 ? ctx.eng().cars[i] : null;
          return c && c.driverName ? String(c.driverName) : 'car ' + a;
        } catch {
          return 'car ' + a;
        }
      };
      return (
        DW.jumpCardHtml(
          [1, 2, 3, 4, 5, 6].filter(a => carOf(a) >= 0).map(a => ({ address: a, lamp: P.FALSE_START_LAMP[a - 1]!, name: name(a) })),
          jumpRule(),
          jumpSecs()
        ) + laps
      );
    }
    /** (Race Control) the buttons of the missed-lap card */
    const act = (what: string, arg?: unknown) => {
      if (what !== 'go') return missedAct(what, arg);
      if (!waitsGo) return false;
      waitsGo();
      wakeWaiters();
      return true;
    };
    const missedAct = (what: string, arg?: unknown) =>
      what === 'missedAdd' || what === 'missedSlow' ? missed.decide(Number(arg), what === 'missedAdd') : false;

    // ---- (C27) the fuel switch flickers for a moment: a mode change counts after 250 ms steady ----
    let modeTimer: ReturnType<typeof setTimeout> | null = null;
    function modeSettled() {
      modeTimer = null;
      if (stopped) return;
      if (['ready', 'between'].includes(ctx.phase())) warnFuel();
    }
    const offEvent = link.on(e => {
      if (stopped) return;
      switch (e.type) {
        case 'crossing':
          return crossing(e);
        case 'start-light':
          return startLight(e.from, e.to);
        case 'go':
          return go();
        case 'short':
          // (C9) hardware 8's short-circuit protection: the rails off (10), the cars held (11), then back by itself in about 7.5 s
          log('short', -1, { on: e.on, phase: e.phase });
          if (e.on) say('a short circuit on the track: the Control Unit cut the power for a few seconds (its protection). Check the cars.');
          else say('the track has its power again after the short circuit.');
          return;
        case 'save':
          // (EEPROM saves) a programming word made the CU save: its pace car went in [FW §5.4]
          log('save', -1, { address: e.address, setting: e.setting });
          paceReset('save');
          return;
        case 'false-start':
          return falseStart();
        case 'pit': {
          const i = carOf(e.address);
          log('pit', i, { address: e.address, inPit: e.inPit });
          if (i >= 0) ctx.pitEdge(i, e.inPit, ctx.now());
          if (i >= 0 && ctx.pitStand) ctx.pitStand(i, e.inPit, ctx.now()); // (race systems: the pit bit stands for the stop, cleared on throttle)
          pitLimit(e.address, e.inPit);
          readFuel();
          return;
        }
        case 'duplicate':
          log('duplicate', carOf(e.address), { address: e.address, time: e.time, sector: e.sector });
          say(`car ${e.address}: the same crossing came twice (firmware 3.36 does this); the repeat is not counted.`);
          return;
        case 'out-of-order':
          log('out-of-order', carOf(e.address), { address: e.address, time: e.time, sector: e.sector });
          say(`car ${e.address}: a crossing came out of order; check its laps.`);
          return;
        case 'ring-full':
          log('ring-full', -1, {});
          say('the 8 crossings the Control Unit keeps were all unread: older crossings may have been lost. Check the laps.');
          return;
        case 'epoch':
          log('epoch', -1, { epoch: e.epoch, reason: e.reason });
          if (e.reason === 'clock' || e.reason === 'start') paceReset('start'); // (review: the CU was reset; SlotForge's own clock reset is not one)
          return;
        case 'mode':
          log('mode', -1, { mode: e.mode });
          if (modeTimer !== null) clearTimeout(modeTimer);
          modeTimer = setTimeout(modeSettled, 250);
          return;
        case 'link-error':
          log('link-error', -1, { reason: e.reason });
          return;
        case 'fuel':
          // the fuel of the CU (0-15 per address), when the race uses it: a change of a car's fuel is logged (the fuel calls, audiocalls.ts)
          readFuel(e.fuel);
          if (fuelSource() !== 'cu') return;
          e.fuel.forEach((f, k) => {
            const was = fuelSeen.get(k + 1),
              i = carOf(k + 1);
            fuelSeen.set(k + 1, f);
            // (SlotForge Grid) the first value is logged too (first: no change, no call), so every screen knows the fuel from the start
            if (was === undefined && i >= 0) log('fuel', i, { address: k + 1, fuel: f, first: true });
            else if (was !== f && i >= 0) log('fuel', i, { address: k + 1, fuel: f, was });
          });
          devices();
          return;
        case 'unknown-command':
          log('unknown-command', -1, {});
          return;
        default:
          return;
      }
    });
    const offStatus = link.onStatus(() => {
      if (stopped) return;
      wakeWaiters();
      if (wasConnected && !link.connected) {
        wasConnected = false;
        runSeq++;
        const phase = ctx.phase();
        lightsRun = null;
        if (phase === 'running' || phase === 'countdown')
          ctx.timingFault(
            name,
            'the link was lost. Is the Control Unit asleep (press a button on it) or unplugged? Laps may have been missed: check the track, then restart.'
          );
        else if (phase === 'paused') say('the link was lost. Reconnect it before the race goes on.');
      } else if (!wasConnected && link.connected) {
        wasConnected = true;
        runSeq++;
        // (review) the CU kept its pace car through the gap (T1 is a toggle): paceOn stays, unless the CU was reset (startLight, 'epoch')
        towerForget(); // (the tower too: it is sent again)
        const g = link.gap;
        if (g) {
          log('reconnected', -1, { from: g.from, to: g.to });
          say(`connected again. Laps driven in the ${secs(g.to - g.from)} without the link may have been lost: check the laps.`);
        }
        if (['running', 'paused', 'countdown'].includes(ctx.phase())) paceUnsure('the link was lost for a while.');
      }
    });

    // (SlotForge Grid) what the Control Unit knows of each car goes on the car as car.dev, which the second screens get with the other car
    // fields (liveshare.ts): its fuel (0-15) when the race uses the Control Unit's fuel, else null. Carrera has no live speed and no link per car
    function devices() {
      let e: { cars?: SF.Car[] } | null = null;
      try {
        e = ctx.eng();
      } catch {
        return;
      }
      if (!e || !Array.isArray(e.cars)) return;
      const cu = fuelSource() === 'cu';
      e.cars.forEach((c: SF.Car, i: number) => {
        if (!c) return;
        const a = addressOf(i),
          fuel = cu && a && fuelSeen.has(a) ? fuelSeen.get(a)! : null,
          sg = cu && a ? strat.of(a, toGoOf(i)) : null,
          held = a ? holdWhy.get(a) || null : null,
          limiter = !!a && pitDrive.has(a),
          slow = a ? slowLevel.get(a) || null : null;
        const dev: SF.CarDevice = { kind: 'carrera', fuel };
        if (sg && sg.fuel !== null) {
          dev.drop = sg.drop;
          dev.lapsLeft = sg.lapsLeft;
          dev.box = sg.box;
          dev.boxIn = sg.boxIn;
          dev.refuel = sg.refuel;
          dev.start = sg.start;
        }
        if (held) dev.held = held;
        if (limiter) dev.limiter = true;
        if (slow) dev.slow = slow;
        if (!c.dev || JSON.stringify(c.dev) !== JSON.stringify(dev)) c.dev = dev;
      });
    }

    // ---- the race → the CU ----
    function sync() {
      if (stopped) return;
      devices();
      const phase = ctx.phase(),
        flag = ctx.flag(),
        eng = ctx.eng();
      if (eng !== lastEngine) {
        lastEngine = eng;
        finishedSent.clear();
        runSeq++;
        firstStart = true; // (C14: a new race or heat fills the tanks)
        missed.clear();
        // a new race (or heat): the last one's positions come off the tower
        const s = tower.sent;
        if (s.lap !== null || s.high !== null || s.pos.size) tower.clear = true;
        tower.want = { lap: null, high: null, pos: new Map() };
      }
      if (phase !== lastPhase) {
        // (cuStartKey 'pause') Resume after START on the CU: START again runs its lights, the cars have power at its GO
        if (startPause && lastPhase === 'paused' && phase === 'running') {
          startPause = false;
          if (link.connected && link.status && link.status.start === 1) {
            if (keys()) void press(2);
            else say('press START on the Control Unit to run its lights: this firmware cannot be started from the PC.');
          }
        } else if (phase !== 'paused') startPause = false;
        if (lastPhase === 'running' || phase === 'running') runSeq++;
        if (phase !== 'countdown') lightsRun = null;
        lastPhase = phase;
      }
      if (!link.connected) return;
      // the pace car is out while the cars must slow down or stop (T6: no PC command for the power)
      const racing = phase === 'running' || phase === 'paused',
        stop = racing && (flag === 'red' || phase === 'paused' || powerOff),
        redHow = redMode(),
        // (C21) a Virtual Safety Car slows the cars by the speed word instead of the pace car; (C11, C1) a held red needs no pace car
        vsc = vscNow(),
        want = hasPace() && racing && ((flag === 'yellow' && !vsc) || (stop && redHow === 'pace'));
      if (holdOn && phase === 'finished' && link.status && link.status.start === 1) {
        // (the results are saved: ESC gives the power back)
        holdOn = false;
        log('start-hold', -1, { on: false, how: 'over' });
        void press(1);
      }
      if (holdOn && !holdOverSaid && phase === 'between' && link.status && link.status.start === 1) {
        holdOverSaid = true;
        say('the cars still stand at all red. To drive them in, press ESC on the Control Unit.'); // (stopped under red or in a pause)
      }
      if (holdOn && racing && !stop) releaseHold(); // (a pause or a red flag over without the race's lights: the CU must let the cars go)
      slowSync(phase, flag);
      if (eng && Array.isArray(eng.cars))
        eng.cars.forEach((_: SF.Car, i: number) => missed.slowed(i, phase === 'running' && flag === 'yellow' && !vsc ? PACE_SHARE : 1));
      paceGone();
      if (paceHold === 'next') paceHold = want;
      if (paceHold !== null && want !== paceHold) paceHold = null; // (the Race Director changed the flag: SlotForge follows it again)
      if (paceHold === null && want !== paceWill() && keys() && link.status && link.status.start === 0) {
        log('pace-car', -1, { out: want, flag, phase, ...(paceSaved && want ? { why: 'again' } : {}) });
        paceSaved = false;
        paceFlying++;
        void press(1).then(ok => {
          paceFlying = Math.max(0, paceFlying - 1);
          if (ok) {
            paceOn = !paceOn; // (only an acknowledged T1 toggled the CU's pace car)
            paceSeen = [];
            if (!paceOn) paceWentIn();
          } else if (!stopped) paceUnsure('PACE CAR was not acknowledged by the Control Unit.');
        });
      }
      startHold(stop && redHow === 'start'); // (after the pace car's key: START is not read while the pace car is out)
      if (stop && !stopSaid && !startPause && redHow === 'pace') {
        stopSaid = true;
        say(hasPace() ? DW.CU.stopCars : DW.CU.stopCarsNoPace); // (the same words as Race Control and the Race Director page)
      } else if (!stop) stopSaid = false;
      // the "finished" lights of the tower (J word 7)
      if (eng && Array.isArray(eng.cars) && link.versionInfo && link.versionInfo.words)
        eng.cars.forEach((c: { done?: boolean; dq?: boolean; retired?: boolean }, i: number) => {
          if (!c || !c.done || c.dq || c.retired || finishedSent.has(i)) return;
          const a = addressOf(i);
          if (!a) return;
          finishedSent.add(i);
          void link.send({ cmd: 'word', word: 7, address: a - 1, value: 1 }, 'J7:' + a);
        });
      // the position tower and the lap display
      if (towerOn()) {
        if (['running', 'paused', 'review', 'finished'].includes(phase)) towerWant(eng);
        towerPump();
      }
    }
    function power(on: boolean) {
      powerOff = !on;
      sync();
    }
    // ---- (C11) red and pause: how the cars stop ----
    // 'pace' (the pace car, as before), 'hold' (C1: all six held by host throttle, 3.38/3.39), 'start' (the START hold, CU_POWER_OFF)
    const hasPace = () => !o.pace || o.pace();
    const redMode = (): 'pace' | 'hold' | 'start' => {
      const r = ctx.setup && ctx.setup.cuRed;
      return r === 'start' && keys()
        ? 'start'
        : r === 'hold' && !!(link.versionInfo && link.versionInfo.throttle)
          ? 'hold'
          : !hasPace() && keys()
            ? 'start'
            : 'pace';
    };
    // (a Time Token Session has no start lights and its clocks run on: the power comes back at once)
    const resumeMode = () => (ctx.tokenState || (ctx.setup && ctx.setup.cuResume === 'esc') ? 'esc' : 'start');
    let holdOn = false,
      holdSeen = false, // (the CU went to all red for it)
      holdOverSaid = false, // (the race ended while it was on)
      holdHeat: unknown = null, // (the race or heat it belongs to)
      ownStartAt: number | null = null;
    function startHold(want: boolean) {
      if (!want || !link.connected || !link.status || link.status.start !== 0 || lightsRun) return;
      // (START that the CU did not take is pressed again; once it was at all red and is not any more, a person let the cars go)
      if (holdOn && (holdSeen || ownStartAt === null || ctx.now() - ownStartAt < retryMs)) return;
      const again = holdOn;
      holdOn = true;
      holdHeat = lastEngine;
      holdOverSaid = false;
      holdSeen = false;
      ownStartAt = ctx.now();
      if (again) {
        log('start-again', -1, { light: lightNow() });
        void press(2);
        return;
      }
      log('start-hold', -1, { on: true });
      say('START hold: the Control Unit holds every car at all red; its crossings are not counted until the restart.');
      void press(2);
    }
    /** true: the CU holds START at all red and is resumed by START (cuResume): the race runs its countdown on the CU's lights first, so its
     * clock does not run while the cars still have no power */
    const resumeLights = () => {
      if (!link.connected) return false;
      if (holdOn && resumeMode() === 'start' && keys()) return true;
      // (START pressed on the CU, or a jump start in the restart lights: it holds every car until its lights have run)
      const s = lightNow();
      return startPause && s !== null && (counting(s) || s === 8 || s === 9);
    };
    // the race went on without the CU's lights (Resume after a pause, red lifted with "Start immediately"): ESC gives the power back at once;
    // START runs the CU's five lights (a race on this binding asks resumeLights first, so this is only a way out)
    function releaseHold() {
      holdOn = false;
      const esc = resumeMode() === 'esc';
      log('start-hold', -1, { on: false, how: esc ? 'esc' : 'start' });
      if (!link.status || link.status.start !== 1) return; // (the CU left all red already: ESC or START pressed on it)
      if (!keys()) say(`press ${esc ? 'ESC' : 'START'} on the Control Unit: the cars stand at all red.`);
      else if (esc) void press(1);
      else {
        say('the Control Unit runs its start lights: the cars have power at its GO.');
        void press(2);
      }
    }

    // ---- (C21) slow-downs through the speed word, opt-in ----
    // "Reprogram the speed during a race" (cuSlow, off by default): no speed word at all during a race without it (rain, tyres, failures,
    // damage, the virtual Safety Car, and the slow-downs below)
    const slowAll = () => !!(ctx.setup && ctx.setup.cuSlow === 'on' && link.versionInfo && link.versionInfo.words);
    const slowOn = (k: 'vsc' | 'dry' | 'done' | 'weight') => {
      const su = ctx.setup || {};
      if (!slowAll()) return false;
      const key = { vsc: 'cuSlowVsc', dry: 'cuSlowDry', done: 'cuSlowDone', weight: 'cuSlowWeight' }[k];
      return su[key] !== undefined ? su[key] === 'on' : true; // (race systems rework FF4: the fuel weight is on by default too)
    };
    // (FS5) a race with a Safety Car system: while the Safety Car is out it is the virtual Safety Car by default (every car one speed level down,
    // J0), the PACE CAR key when the system says so or the speed is not reprogrammed during a race (cuSlow off: SafetyCar.onDevice); a plain
    // yellow (FS3) follows the setup's own choice (cuSlowVsc), as before
    // (a track without a pace car: always the speed word, whatever the setup says)
    const vscNow = () => {
      let sc: SF.SafetyCarView | null = null;
      try {
        const e = ctx.eng();
        sc = e && typeof e.scState === 'function' ? e.scState() : null;
      } catch {
        sc = null;
      }
      if (!hasPace()) return !!(link.versionInfo && link.versionInfo.words);
      if (sc && sc.out) return sc.cuMode === 'vsc' && slowAll();
      return slowOn('vsc');
    };
    // (race systems DP4) the damage levels slow a car by J0 steps when car control is on (as on oXigen) and the speed is reprogrammed
    const damageSlow = () => !!(ctx.setup && ctx.setup.carControl === 'on' && slowAll());
    const slowSent = new Map<number, number>(), // (per address: the speed value last written)
      slowLevel = new Map<number, number>(); // (per address: the level of a slow-down that holds it, for the screens)
    let slowWords = 0;
    const baseOf = (c: SF.Car | null | undefined) => {
      const v = Number(c && (c as unknown as { carreraSpeed?: unknown }).carreraSpeed);
      return Number.isInteger(v) && v >= 0 && v <= 15 ? v : 15;
    };
    function slowSync(phase: string, flag: string) {
      if (!link.status || link.status.start !== 0 || startOnItsWay()) return; // (never during the lights: the save would abort the start)
      const active = ['running', 'paused', 'finished', 'review'].includes(phase);
      let eng: { cars?: SF.Car[] } | null = null;
      try {
        eng = ctx.eng();
      } catch {
        return;
      }
      if (!eng || !Array.isArray(eng.cars)) return;
      eng.cars.forEach((c, i) => {
        const a = addressOf(i);
        if (!c || !a || a > 6) return;
        const base = baseOf(c),
          levels: number[] = [];
        if (active && phase !== 'finished' && phase !== 'review') {
          // (review FS12) the virtual Safety Car: every car one speed level below its own, as the words say (not one level for all)
          if (flag === 'yellow' && vscNow()) levels.push(Math.max(1, P.levelOfValue(base, 'speed') - 1));
          const f = fuelSeen.get(a);
          if (slowOn('dry') && ((fuelSource() === 'cu' && f === 0) || c.outOfFuel)) levels.push(SLOW_LEVEL.dry);
          if (slowOn('done') && c.done && !c.retired) levels.push(SLOW_LEVEL.done);
          if (slowOn('weight') && fuelSource() === 'cu' && f !== undefined && f >= 10)
            levels.push(Math.max(1, P.levelOfValue(base, 'speed') - 1));
          // (race systems DP4) a damage level: its J0 steps below the car's programmed level, with car control on (damage.ts capOf)
          const cap = c.dmgCap && c.dmgCap.level === c.dmgLvl ? c.dmgCap : null;
          if (cap && cap.steps && damageSlow() && !c.done) levels.push(Math.max(1, P.levelOfValue(base, 'speed') - cap.steps));
          // (race systems rework WT1, WT5, FF5) the rain, a worn set and a failure: their J0 steps below the car's own level (weathergrip.ts)
          const g = WGr() && slowAll() ? WGr()!.cuSteps(c, eng as Partial<SF.Race>, ctx.setup || {}) : null;
          if (g && g.steps) levels.push(Math.max(1, P.levelOfValue(base, 'speed') - g.steps));
        }
        const value = levels.length ? Math.min(base, ...levels.map(l => P.valueOfLevel(l, 'speed'))) : base;
        const was = slowSent.get(a);
        if (levels.length) slowLevel.set(a, Math.min(...levels));
        else slowLevel.delete(a);
        if (was === undefined && value === base) return; // (never touched: nothing to restore)
        if (was === value) return;
        slowSent.set(a, value);
        slowWords++;
        log('slow', i, { address: a, value, level: P.levelOfValue(value, 'speed'), words: slowWords });
        void link.send({ cmd: 'program', setting: 'speed', address: a - 1, value }, 'S:' + a);
        if (value === base) slowSent.delete(a);
      });
    }

    // ---- (pit limiter, behind CU_PIT_LIMITER) SlotForge drives a car through the pit lane, then hands it back ----
    const pitDrive = new Map<number, number>(); // (per address: until when SlotForge drives it)
    function pitLimit(address: number, inPit: boolean) {
      const su = ctx.setup || {};
      // (race systems DP8) a car with a drive-through to serve is driven through the pit lane too
      const dt = (() => {
        try {
          const c = ctx.eng().cars[carOf(address)];
          return !!(c && Array.isArray(c.pending) && c.pending.some((p: SF.PendingPenalty) => p.kind === 'drivethrough'));
        } catch {
          return false;
        }
      })();
      if ((su.cuPitLimit !== 'on' && !dt) || !(link.versionInfo && link.versionInfo.throttle) || address > 6 || carOf(address) < 0) return;
      if (inPit && ctx.phase() === 'running') {
        const ms = Number(su.cuPitMs);
        pitDrive.set(address, ctx.now() + (Number.isFinite(ms) && ms > 0 ? Math.min(20000, ms) : 3000));
        log('pit-limit', carOf(address), { address, on: true });
        ensureBeat();
        heartbeat();
      }
    }
    const pitSpeed = () => {
      const v = Number(ctx.setup && ctx.setup.cuPitSpeed);
      return Number.isInteger(v) && v >= 1 && v <= 15 ? v : 5;
    };

    // ---- (C1) the cars that must stand, and the smart ghost: host throttle (phase 7) ----
    let throttleSaid = false,
      beatTimer: ReturnType<typeof setInterval> | null = null,
      lastThrottle: number | null = null,
      lastSlots = '';
    const holdWhy = new Map<number, string>(); // (per address: why it is held, for the screens)
    const holdsOn = () => {
      const su = ctx.setup || {};
      return su.cuHold === 'on' || su.cuRed === 'hold' || su.cuPitLimit === 'on';
    };
    // (the CU's fuel) a car held for its pit work: the lane button pressed while it stands in the pit lane, until its tank is full. The gauge says 14
    // from 13/14 on, so the button is held a little longer (FULL_MS)
    const FULL_MS = 700,
      fullAt = new Map<number, number>(); // (per address: when its gauge was full first in this hold)
    function lanesNow(): boolean[] {
      const st = link.status,
        t = ctx.now();
      return [1, 2, 3, 4, 5, 6].map(a => {
        const f = st ? st.fuel[a - 1] : undefined;
        if (holdWhy.get(a) !== HOLD_WORDS.pithold || fuelSource() !== 'cu' || !st || !((st.pitMask >> (a - 1)) & 1) || f === undefined) {
          fullAt.delete(a);
          return false;
        }
        if (f < 14) fullAt.delete(a);
        else if (!fullAt.has(a)) fullAt.set(a, t);
        return f < 14 || t - fullAt.get(a)! < FULL_MS;
      });
    }
    // the throttle of each driver address 1-6: null (its controller), 0 (held), 1-15
    function slotsNow(): (number | null)[] {
      const slots: (number | null)[] = [null, null, null, null, null, null];
      const phase = ctx.phase(),
        flag = ctx.flag(),
        cc = CCl(),
        su = ctx.setup || {};
      holdWhy.clear();
      if (hostThrottle && ghost && ghostAddress !== null && ['countdown', 'running', 'paused'].includes(phase)) {
        const v = Math.max(0, Math.min(15, Math.round(ghost.speed()) || 0));
        if (v !== lastThrottle) log('ghost-throttle', -1, { address: ghostAddress, throttle: v });
        lastThrottle = v;
        slots[ghostAddress - 1] = v;
      } else lastThrottle = null;
      if (!['running', 'paused'].includes(phase)) return slots;
      const t = ctx.now();
      for (let a = 1; a <= 6; a++) {
        if (a === ghostAddress) continue;
        const i = carOf(a);
        let why = '';
        if (redMode() === 'hold' && (flag === 'red' || phase === 'paused')) why = 'red';
        else if (i >= 0 && su.cuHold === 'on' && cc) {
          let car: SF.Car | null = null;
          try {
            car = ctx.eng().cars[i];
          } catch {
            car = null;
          }
          const l = cc.limitOf(car, { ...cc.options(su), on: true }, ctx.tokenState ? ctx.tokenState(i) : null);
          const src = l.why.find(w => w.pct === 0 && HOLD_SRC.includes(w.src));
          if (src) why = src.src;
        }
        if (why) {
          slots[a - 1] = 0;
          holdWhy.set(a, HOLD_WORDS[why] || why);
        } else if (pitDrive.has(a)) {
          if (t < pitDrive.get(a)!) slots[a - 1] = pitSpeed();
          else {
            pitDrive.delete(a);
            log('pit-limit', i, { address: a, on: false });
          }
        }
      }
      return slots;
    }
    // one C frame every 250 ms while something is driven or held; when nothing is any more, one frame that hands every address back at once.
    // Firmware below 3.38 is said once, and nothing is sent
    function heartbeat() {
      if (stopped || (!hostThrottle && !holdsOn() && !pitDrive.size) || !link.connected || !link.versionInfo) return;
      if (!link.versionInfo.throttle) {
        if (!throttleSaid) {
          throttleSaid = true;
          log('ghost-no-throttle', -1, { version: link.versionInfo.version });
          say(
            hostThrottle
              ? `the smart ghost needs host throttle, which this Control Unit (firmware ${link.versionInfo.version}) does not have: 3.38 or 3.39 is needed. The ghost does not drive.`
              : `holding cars needs host throttle, which this Control Unit (firmware ${link.versionInfo.version}) does not have: 3.38 or 3.39 is needed.`
          );
        }
        return;
      }
      const slots = slotsNow(),
        lane = lanesNow(),
        key = slots.join(',');
      if (key !== lastSlots) {
        const held = [...holdWhy.entries()].map(([a, w]) => a + ':' + w).join(' ');
        if (holdWhy.size || lastSlots.includes('0')) log('hold', -1, { held });
        devices();
      }
      if (slots.every(v => v === null)) {
        if (lastSlots && !lastSlots.split(',').every(x => x === '')) void link.send({ cmd: 'throttle', slots }, 'C'); // (handed back at once)
        lastSlots = key;
        return;
      }
      lastSlots = key;
      void link.send({ cmd: 'throttle', slots, ...(lane.includes(true) ? { lane } : {}) }, 'C');
    }
    function ensureBeat() {
      if (beatTimer || typeof setInterval === 'undefined') return;
      beatTimer = setInterval(heartbeat, 250);
      const t = beatTimer as unknown as { unref?: () => void };
      if (typeof t.unref === 'function') t.unref(); // (Node: a test that forgets off() still ends)
    }
    if ((hostThrottle || holdsOn()) && typeof setInterval !== 'undefined') {
      ensureBeat();
    }
    function off() {
      if (stopped) return;
      if (link.connected && link.versionInfo && link.versionInfo.throttle && (lastThrottle !== null || /\d/.test(lastSlots)))
        void link.send({ cmd: 'throttle', slots: [null, null, null, null, null, null] }, 'C'); // (the address is its controller's again at once)
      // (C21) the speed each car had before the race is written back
      if (link.connected && link.status && link.status.start === 0)
        for (const [a] of slowSent) {
          let base = 15;
          try {
            base = baseOf(ctx.eng().cars[carOf(a)]);
          } catch {
            base = 15;
          }
          void link.send({ cmd: 'program', setting: 'speed', address: a - 1, value: base }, 'S:' + a);
        }
      slowSent.clear();
      if (modeTimer !== null) clearTimeout(modeTimer);
      modeTimer = null;
      if (waitsGo && link.connected && lightNow() === 1) void press(1); // (left while the start waited: ESC gives the power back)
      stopped = true;
      wakeWaiters();
      if (beatTimer) clearInterval(beatTimer);
      beatTimer = null;
      offEvent();
      offStatus();
      lightsRun = null;
      if (tower.timer !== null) clearTimeout(tower.timer);
      tower.timer = null;
      if (paceWill() && link.connected && link.status && link.status.start === 0) void press(1); // (the pace car goes in when the race is left)
      if (holdOn && link.connected && link.status && link.status.start === 1 && keys()) void press(1); // (left under the START hold: ESC gives the power back)
      holdOn = false;
      paceOn = false;
      paceFlying = 0;
    }
    const ready = () => link.connected && !!link.versionInfo;
    // (phase 7) a car of the race paired with the ghost's address loses its laps to the ghost: said at once
    if (ghostAddress !== null && ctx.addressIndex(ghostAddress) >= 0)
      say(
        `address ${ghostAddress} drives the ghost car in this race, but a car of the race is paired with it too: its laps go to the ghost.`
      );
    sync();
    // (Race Control) the race is paused because START was pressed on the CU: its lights are at all red
    const startPaused = () => startPause && ctx.flag() !== 'red';
    // (the final check) the race ended while the CU held every car at all red (stopped under red or in a pause): how to drive them in
    const heldNow = () =>
      holdOn && link.connected && !!link.status && link.status.start === 1 && ctx.phase() === 'review'
        ? {
            title: 'The cars still stand at all red.',
            text: 'To drive them in, press ESC (PACE CAR) on the Control Unit. Finalize results gives the power back too.'
          }
        : null;
    // (Race Control) the pace car SlotForge put out (T1 is a toggle: PACE CAR pressed on the CU itself is not seen)
    const paceOut = () => paceOn;
    // (C2) the fuel strategy of an address (the screens read car.dev; the tests read this)
    const fuelOf = (address: number) => strat.of(address, carOf(address) >= 0 ? toGoOf(carOf(address)) : null);
    // (C6) said once before the first start
    const notes = startCheck(
      link.status ? link.status.mode : null,
      link.status ? ((link.status as { display?: number }).display ?? null) : null,
      {
        special: ghostAddress === 7 || ctx.addressIndex(7) >= 0 || ctx.addressIndex(8) >= 0,
        source: fuelSource()
      }
    );
    notes.forEach(n => log('check', -1, { text: n }));
    return {
      off,
      sync,
      power,
      ready,
      startLights,
      lightsRunning: () => ownLights,
      resumeLights,
      heartbeat,
      startPaused,
      heldNow,
      paceOut,
      card,
      act,
      waitsGo: () => !!waitsGo,
      jumpPick,
      fuelOf,
      notes: () => notes.slice()
    };
  }
  const api = { bind, hostClock, lightsOf, fuelWarning, startKeyAction, startCheck, NAME, SLOW_LEVEL };
  root.CarreraRace = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarreraRace: typeof CarreraRaceLib;
