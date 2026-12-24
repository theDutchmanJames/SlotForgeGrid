// SlotForge Grid: the link to a Scalextric Pro (ARC Pro) powerbase: connecting, the race states, the cars' power, the safety rules and the capture
// log, over a transport (Web Bluetooth, arcble.ts; the virtual powerbase, arcsim.ts). Timers come from a clock that can be given, so the tests run
// in virtual time. The race binding (arcrace.ts) and the device page (arcui.ts) use it.
// The safety model (a dropped link does NOT stop the cars while racing):
// - one writer: one Command write in flight; the newest wanted frame replaces a queued one (coalescing); the stops jump the queue
// - on connect a safe frame (state 1, every car at power 0) is written BEFORE the notifications are switched on: no car can move on connect
// - the track power is on only while a race runs: every stop is "racing with every power 0" (proven to stop the cars), then state 4 (power off,
//   the clock paused). Stop all cars does the same ahead of anything queued
// - silence is a fault: no notification for 1.5 s 'linkUnstable', 3 s the link counts as lost. A lost link cannot be used to stop the cars, so
//   the link says so ('linkLost', raceWasLive) and does not pretend; it reconnects by itself (1 s apart for 30 s, then every 5 s) where the
//   platform allows it. Reconnected: hold and pause the cars first, wait one rotation (2.5 s) for the crossings the powerbase kept, and stay
//   paused until the Race Director resumes
// - the model and the mode are checked: only an ARC Pro, only in digital mode; a firmware update can never be sent (arcprotocol.ts)
// - (writeCurves) a straight throttle curve for each car ID, written once after connecting unless the person switched it off (arcui.ts): a curve
//   another app left makes one car faster or slower under every limit. Only while no race is on, one block at a time between the commands; a race
//   that begins first is not held up (the car being written gets its whole curve in the lights, the rest waits for the end of the race). A write
//   that fails is said, and changes nothing else
// - the capture log: every write (->) and notification (<-) with the time since connecting, as the other devices (Hardware.line); a Throttle
//   packet that only moved its sequence and clock is written once every 3 s
const ArcLinkLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const P: typeof ArcProtocolLib = typeof module !== 'undefined' ? require!('./arcprotocol.js') : root.ArcProtocol;
  const LP: typeof ArcLapsLib = typeof module !== 'undefined' ? require!('./arclaps.js') : root.ArcLaps;
  const H: typeof HardwareLib = typeof module !== 'undefined' ? require!('./hardware.js') : root.Hardware;
  /** two base times this close (ticks) keep the base's own distance on the host clock, unless its fit moved more than NEAR_FIT_MS */
  const NEAR_TICKS = 200,
    NEAR_FIT_MS = 100;
  const realClock: SF.ArcClock = {
    now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
    setTimeout: (fn, ms) => {
      const t = setTimeout(fn, ms) as unknown as { unref?: () => void };
      if (typeof t.unref === 'function') t.unref();
      return t;
    },
    clearTimeout: h => clearTimeout(h as ReturnType<typeof setTimeout>)
  };
  class ArcConnectError extends Error {
    code: SF.ArcRefusal;
    constructor(code: SF.ArcRefusal, message: string) {
      super(message);
      this.name = 'ArcConnectError';
      this.code = code;
    }
  }
  const errText = (x: unknown) => {
    const e = x as Error;
    return (e && (e.message || String(e))) || 'unknown error';
  };
  type Options = {
    clock?: SF.ArcClock;
    laps?: SF.ArcLapTrackerOptions;
    /** no notification for this long: 'linkUnstable' (1500 ms) */
    unstableMs?: number;
    /** no notification for this long: the link is lost (3000 ms) */
    lostMs?: number;
    /** after a reconnect: the wait for the crossings the base held (2500 ms: one rotation and a margin) */
    heldCrossingWaitMs?: number;
    writeRetries?: number;
    /** write the straight throttle curves after connecting (missing: no) */
    curves?: () => boolean;
    /** the most capture lines kept */
    kept?: number;
  };
  /** the words a refusal shows (the device page, the setup guide) */
  const REFUSAL: Record<SF.ArcRefusal, string> = {
    analogueMode: 'This powerbase is in analogue mode. Switch it to digital and connect again.',
    unsupportedModel: 'Grid races the ARC Pro only.',
    noData: 'The powerbase sent nothing. Switch it off and on, then connect again.'
  };

  function createLink(transport: SF.ArcTransport, o: Options = {}) {
    const clock = o.clock || realClock,
      unstableMs = o.unstableMs ?? 1500,
      lostMs = o.lostMs ?? 3000,
      heldWaitMs = o.heldCrossingWaitMs ?? 2500,
      retries = o.writeRetries ?? 3,
      kept = o.kept ?? 20000;
    const laps = LP.createTracker(o.laps || {});
    const listeners = new Set<(e: SF.ArcEvent) => void>(),
      statuses = new Set<() => void>();
    const sleep = (ms: number) => new Promise<void>(res => clock.setTimeout(res, ms));

    let phase: SF.ArcPhase = 'disconnected',
      info: SF.ArcDeviceInfo | null = null,
      state: SF.ArcState = P.STATE.ready,
      // what the race wants of each car (the frame is built from these and the phase)
      limits: number[] = Array(P.CAR_COUNT).fill(P.POWER_MAX),
      ghosts: (number | null)[] = Array(P.CAR_COUNT).fill(null),
      ranges: (SF.ArcSpeed | null)[] = Array(P.CAR_COUNT).fill(null),
      held: boolean[] = Array(P.CAR_COUNT).fill(false),
      rumble: number[] = Array(P.CAR_COUNT).fill(0),
      yellowCap: number | null = null,
      // (the pace car) driven at its own power, also under the cap of a yellow flag
      free: boolean[] = Array(P.CAR_COUNT).fill(false),
      // the writer
      pending: Uint8Array | null = null,
      writing = false,
      idleWaiters: (() => void)[] = [],
      // the watchdog
      lastNotifyAt = 0,
      watchdog: unknown = null,
      unstable = false,
      raceLiveAtLoss = false,
      intentionalClose = false,
      firstThrottle: ((p: SF.ArcThrottlePacket) => void) | null = null,
      lastThrottle: SF.ArcThrottlePacket | null = null,
      reconnecting = false;

    // ---- the capture log ----
    const link = {
      t0: clock.now(),
      lines: [] as string[],
      omitted: 0,
      error: '',
      refusal: '' as '' | SF.ArcRefusal,
      counts: { writes: 0, throttle: 0, slot: 0, track: 0, quiet: 0, bad: 0, retries: 0, reconnects: 0 },
      /** the times of the last gap (host ms): from the link being lost to it being back */
      gap: null as { from: number; to: number } | null,
      /** the throttle curves since connecting (writeCurves) */
      curves: { state: 'left', at: null, error: '' } as SF.ArcCurves
    };
    const secs = () => ((clock.now() - link.t0) / 1000).toFixed(3).padStart(9);
    function push(text: string) {
      link.lines.push(text);
      if (link.lines.length > kept) link.omitted += link.lines.splice(0, Math.max(1, Math.floor(kept / 10))).length;
    }
    const note = (text: string) => push(`${secs()}  NOTE  ${text}`);
    const logBytes = (dir: string, bytes: Uint8Array, tag: string) => push(H.line(clock.now() - link.t0, dir, bytes, '[' + tag + ']'));
    const bytesOf = (d: DataView) => new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice();
    let throttleKey = '',
      throttleLoggedAt = -Infinity;
    function logThrottle(b: Uint8Array) {
      // (the sequence and the clock move every packet: the rest is what matters, and every 3 s one goes in anyway)
      const key = Array.from(b)
        .filter((_, k) => k !== 0 && (k < 7 || k > 10))
        .join(',');
      if (key === throttleKey && clock.now() - throttleLoggedAt < 3000) {
        link.counts.quiet++;
        return;
      }
      throttleKey = key;
      throttleLoggedAt = clock.now();
      logBytes('<-', b, 'throttle');
    }

    const emit = (e: SF.ArcEvent) => {
      for (const l of [...listeners]) {
        try {
          l(e);
        } catch (x) {
          note('ERROR in a listener: ' + errText(x)); // (a listener never breaks the link)
        }
      }
    };
    const notify = () => {
      for (const f of [...statuses]) {
        try {
          f();
        } catch {
          /* a listener never breaks the link */
        }
      }
    };
    /** (Car calibration) the one car that may drive while no race is on, and its power; every other phase ends it */
    let calibrating: { n: number; power: number } | null = null;
    /** (Drive without a race) every car drives with its own trigger while no race is on, at its own highest speed; every other phase ends it */
    let driving: { ranges: (SF.ArcSpeed | null)[] } | null = null;
    const onlyRace = () => {
      calibrating = null;
      if (!driving) return;
      driving = null;
      notify();
    };
    function setPhase(p: SF.ArcPhase) {
      if (p !== 'idle') onlyRace();
      if (phase === p) return;
      phase = p;
      emit({ type: 'phase', phase: p });
      notify();
    }

    // ---- the writer: one write in flight, the newest frame wins, the stops first ----
    function frameNow() {
      const live = phase === 'racing',
        cars: SF.ArcCarCommand[] = [];
      for (let i = 0; i < P.CAR_COUNT; i++) {
        const g = ghosts[i] ?? null,
          cap = yellowCap,
          power = cap !== null ? Math.min(limits[i]!, cap) : limits[i]!;
        if (phase === 'idle' && calibrating?.n === i + 1) cars.push(P.car(calibrating.power, { rumble: rumble[i] }));
        else if (phase === 'idle' && driving) cars.push(P.car(P.inRange(P.POWER_MAX, driving.ranges[i] ?? null), { rumble: rumble[i] }));
        else if (!live || held[i]) cars.push(P.car(0, { rumble: rumble[i] }));
        else if (g !== null) cars.push(P.car(cap !== null && !free[i] ? Math.min(g, cap) : g, { appDriven: true, rumble: rumble[i] }));
        else cars.push(P.car(P.inRange(power, ranges[i]), { rumble: rumble[i] }));
      }
      return P.encodeCommand({ state, cars });
    }
    let lastFrame: Uint8Array | null = null;
    async function writeOne(frame: Uint8Array) {
      logBytes('->', frame, 'command');
      link.counts.writes++;
      await transport.writeCommand(frame);
      lastFrame = frame;
    }
    function queue() {
      if (phase === 'offline' || phase === 'disconnected' || phase === 'connecting' || phase === 'fault') return;
      pending = frameNow();
      void pump();
    }
    async function pump() {
      if (writing) return;
      writing = true;
      try {
        while (pending) {
          const f = pending;
          pending = null;
          await writeRetry(f);
        }
      } finally {
        writing = false;
        idle();
      }
    }
    function idle() {
      if (writing || pending) return;
      const w = idleWaiters;
      idleWaiters = [];
      w.forEach(f => f());
    }
    async function writeRetry(frame: Uint8Array) {
      for (let attempt = 0; ; attempt++) {
        try {
          await writeOne(frame);
          return;
        } catch (error) {
          if (attempt >= retries || phase === 'offline' || phase === 'disconnected') {
            note('ERROR write: ' + errText(error));
            emit({ type: 'writeError', error });
            return;
          }
          link.counts.retries++;
          await sleep(100 * 2 ** attempt);
        }
      }
    }
    const whenIdle = () => (!writing && !pending ? Promise.resolve() : new Promise<void>(res => idleWaiters.push(res)));
    /** a write straight away, after the one in flight: the queue waits (Bluetooth takes one at a time) */
    async function alone(write: () => Promise<void>) {
      while (writing) await new Promise<void>(res => idleWaiters.push(res));
      writing = true;
      try {
        await write();
      } finally {
        writing = false;
        if (pending) void pump();
        else idle();
      }
    }
    const writeNow = (frame: Uint8Array) => alone(() => writeOne(frame));
    /** every car held (proven), then the power off with the clock paused */
    async function stopCars() {
      onlyRace();
      pending = null;
      await writeNow(P.Frames.holdAll());
      await writeNow(P.Frames.pause());
      state = P.STATE.paused;
    }

    // ---- the notifications ----
    function alive() {
      lastNotifyAt = clock.now();
      if (unstable) {
        unstable = false;
        note('-- the link is steady again --');
        emit({ type: 'linkSteady' });
        notify();
      }
    }
    const lapEvents = (list: SF.ArcLapEvent[]) => list.forEach(event => emit({ type: 'lapEvent', event }));
    // the base clock on the host clock: per run of the clock (from each green or resume), the least (arrival − ticks × 10)
    let runs: { fromTicks: number; offset: number }[] = [],
      newRun = true;
    function onThrottle(d: DataView) {
      alive();
      link.counts.throttle++;
      logThrottle(bytesOf(d));
      let p: SF.ArcThrottlePacket;
      try {
        p = P.decodeThrottle(d);
      } catch (error) {
        link.counts.bad++;
        emit({ type: 'error', error });
        return;
      }
      lastThrottle = p;
      seen(p);
      if (firstThrottle) firstThrottle(p);
      if (phase === 'racing' && p.timestampTicks > 0) {
        const off = clock.now() - P.ticksToMs(p.timestampTicks);
        const last = runs[runs.length - 1];
        if (newRun || !last) {
          runs.push({ fromTicks: p.timestampTicks, offset: off });
          if (runs.length > 50) runs.shift();
          newRun = false;
        } else if (off < last.offset) last.offset = off;
      }
      emit({ type: 'throttle', packet: p });
      if (phase === 'countdown')
        p.cars.forEach((c, i) => {
          if (c.level > 0 && p.controllerVersions[i] !== null) emit({ type: 'jumpStart', car: i + 1, level: c.level });
        });
      lapEvents(laps.updateClock(p.timestampTicks, p.cars, held));
    }
    function onSlot(d: DataView) {
      alive();
      link.counts.slot++;
      logBytes('<-', bytesOf(d), 'slot');
      try {
        const p = P.decodeSlot(d);
        if (phase === 'racing' || phase === 'paused' || phase === 'offline' || reconnecting) lapEvents(laps.onSlot(p));
      } catch (error) {
        link.counts.bad++;
        emit({ type: 'error', error });
      }
    }
    function onTrack(d: DataView) {
      alive();
      link.counts.track++;
      logBytes('<-', bytesOf(d), 'track');
      let p: SF.ArcTrackPacket;
      try {
        p = P.decodeTrack(d);
      } catch (error) {
        link.counts.bad++;
        emit({ type: 'error', error });
        return;
      }
      if (p.fault && phase !== 'fault' && phase !== 'disconnected' && phase !== 'offline') {
        // (the base has cut the power itself: the link follows, paused, the cars held)
        note(`-- track fault: lane 1 ${p.status[0]}, lane 2 ${p.status[1]} (1 too much current, 2 too low voltage) --`);
        state = P.STATE.paused;
        setPhase('fault');
        emit({ type: 'trackFault', packet: p });
        pending = null;
        void writeNow(P.Frames.pause()).catch(error => emit({ type: 'writeError', error }));
      }
    }
    const handlers: SF.ArcNotificationHandlers = { throttle: onThrottle, slot: onSlot, track: onTrack };

    // ---- what Home and the device page read: the controllers switched on, per car ID ----
    const cars = new Map<number, { on: boolean; seenAt: number | null; firstAt: number | null; laps: number; lastMs: number | null }>();
    function seen(p: SF.ArcThrottlePacket) {
      const t = clock.now();
      p.controllerVersions.forEach((v, k) => {
        const n = k + 1,
          c = cars.get(n) || { on: false, seenAt: null, firstAt: null, laps: 0, lastMs: null };
        const was = c.on;
        c.on = v !== null;
        if (c.on) {
          c.seenAt = t;
          if (c.firstAt === null) c.firstAt = t;
        }
        if (c.on || cars.has(n)) cars.set(n, c);
        if (was !== c.on) notify();
      });
    }
    listeners.add(e => {
      if (e.type !== 'lapEvent' || e.event.type !== 'lap') return;
      const c = cars.get(e.event.car);
      if (!c) return;
      c.laps++;
      c.lastMs = P.ticksToMs(e.event.lapTicks);
    });
    function controllers(): SF.DeviceController[] {
      const on = api.connected;
      return [...cars.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([n, c]) => ({
          address: n,
          online: on && c.on,
          lastSeenAt: c.seenAt,
          firstSeenAt: c.firstAt,
          laps: c.laps,
          lastLapMs: c.lastMs,
          inPit: laps.inPit(n),
          onTrack: true,
          firmware: lastThrottle ? P.versionText(lastThrottle.controllerVersions[n - 1]) : ''
        }));
    }

    // ---- connecting ----
    async function afterLinkUp(i: SF.ArcDeviceInfo) {
      if (P.modelOf(i.model) !== 'pro' && P.modelOf(i.model) !== 'unknown')
        throw new ArcConnectError('unsupportedModel', `"${i.model}" is not an ARC Pro`);
      info = i;
      // 1. the safe frame first: no car can move, and the Slot notifications start flowing
      state = P.STATE.ready;
      held.fill(false);
      await writeNow(P.Frames.safeReady());
      // 2. then the notifications
      const first = new Promise<SF.ArcThrottlePacket>(res => (firstThrottle = res));
      await transport.startNotifications(handlers);
      // 3. the first Throttle packet (every 300 ms) says the mode
      const p = await Promise.race([first, sleep(lostMs).then(() => null)]);
      firstThrottle = null;
      if (!p) throw new ArcConnectError('noData', 'the powerbase sent no data');
      if (!p.digital) throw new ArcConnectError('analogueMode', 'the powerbase is in analogue mode');
      lastNotifyAt = clock.now();
      unstable = false;
      startWatchdog();
    }
    async function connect() {
      if (phase === 'offline') return reconnect();
      if (phase !== 'disconnected') return phase !== 'connecting';
      intentionalClose = false;
      link.error = '';
      link.refusal = '';
      cars.clear();
      setPhase('connecting');
      try {
        const i = await transport.connect();
        if (!link.lines.length) link.t0 = clock.now();
        push(
          `${secs()}  NOTE  -- connected to ${i.model || 'Scalextric ARC'} / ${(i.name || '').trim() || 'powerbase'}${transport.virtual ? ' (virtual)' : ' over Bluetooth LE'}; firmware ${i.firmware || '?'}; [command] writes, [throttle] [slot] [track] notifications; unchanged throttle packets left out (one every 3 s) --`
        );
        await afterLinkUp(i);
        state = P.STATE.ready;
        setPhase('idle');
        note(`-- ${firmwareText() || 'firmware read'} --`);
        emit({ type: 'connected', info: i });
        link.curves = { state: 'left', at: link.curves.at, error: '' };
        if (o.curves && o.curves()) void writeCurves();
        return true;
      } catch (error) {
        const code = error instanceof ArcConnectError ? error.code : '';
        link.refusal = code;
        link.error = code ? REFUSAL[code] : (error as Error)?.name === 'NotFoundError' ? '' : errText(error);
        note('-- not connected: ' + (link.error || 'no powerbase chosen') + ' --');
        info = null;
        setPhase('disconnected');
        await transport.disconnect().catch(() => {});
        return false;
      }
    }
    /** best effort: the cars held and the power off, then disconnect */
    async function close() {
      intentionalClose = true;
      stopWatchdog();
      if (phase !== 'disconnected' && phase !== 'offline' && phase !== 'connecting') {
        pending = null;
        await writeNow(P.Frames.holdAll()).catch(() => {});
        await writeNow(P.Frames.pause()).catch(() => {});
      }
      await transport.disconnect().catch(() => {});
      note('-- disconnected --');
      setPhase('disconnected');
    }
    /** the window closes: the power off at once, without waiting for anything */
    function closing() {
      if (phase === 'disconnected' || phase === 'offline' || phase === 'connecting') return;
      intentionalClose = true;
      stopWatchdog();
      pending = null;
      try {
        void transport.writeCommand(P.Frames.pause()).catch(() => {});
      } catch {
        /* the window is going */
      }
    }

    // ---- the throttle curves ----
    /** the curve each car ID has (null: not known, or half written) and the one it should have: straight, or its driver's (wantCurves) */
    const curveHas: (string | null)[] = Array(P.CAR_COUNT).fill(null),
      curveWant = Array.from({ length: P.CAR_COUNT }, () => P.curveKey('straight'));
    const curveNext = () => curveWant.findIndex((k, i) => curveHas[i] !== k);
    function curvesSay(s: SF.ArcCurves['state'], error = '') {
      link.curves = { state: s, at: s === 'done' ? Date.now() : link.curves.at, error };
      emit({ type: 'curves', state: s });
      notify();
    }
    /** its curve to every car ID (all: to every one again, else those that do not have it yet). False: it could not, or a race is on (what is left
     * waits for its end) */
    async function writeCurves(all = true) {
      if (link.curves.state === 'writing') return false;
      if (phase !== 'idle' || driving) return false;
      if (all) curveHas.fill(null);
      if (curveNext() < 0) return true;
      curvesSay('writing');
      try {
        for (let i = curveNext(); i >= 0; i = curveNext()) {
          if ((phase as SF.ArcPhase) !== 'idle') {
            curvesSay('waiting');
            return false;
          }
          const n = i + 1,
            key = curveWant[i]!;
          curveHas[i] = null;
          for (const b of P.encodeCurve(P.curveTable(key)))
            for (let attempt = 0; ; attempt++) {
              // (a race began: a car's curve is finished in the lights, never while the cars race)
              if ((phase as SF.ArcPhase) !== 'idle' && (phase as SF.ArcPhase) !== 'countdown') {
                curvesSay('waiting');
                return false;
              }
              try {
                await alone(() => {
                  logBytes('->', b, 'curve ' + n);
                  return transport.writeCurve(n, b);
                });
                break;
              } catch (x) {
                if (attempt >= retries) throw x;
                await sleep(100 * 2 ** attempt);
              }
            }
          curveHas[i] = key;
        }
        note('-- the throttle curves of the six car IDs: ' + curveWant.join(', ') + ' --');
        curvesSay('done');
        return true;
      } catch (x) {
        note('ERROR the throttle curves: ' + errText(x));
        curvesSay('failed', errText(x));
        return false;
      }
    }
    /** the curve of each car ID's driver (missing: straight), written now, or when the race is over. Nothing where Grid leaves the curves alone */
    async function wantCurves(keys: readonly unknown[]) {
      if (!o.curves || !o.curves()) return false;
      const next = curveWant.map((_, i) => P.curveKey(keys[i]));
      if (next.every((k, i) => k === curveWant[i]) && curveNext() < 0) return true;
      if (next.every((k, i) => k === curveWant[i]) && link.curves.state !== 'left' && link.curves.state !== 'done') return false; // (under way, waiting or refused already)
      next.forEach((k, i) => (curveWant[i] = k));
      if (link.curves.state === 'writing') return false; // (the writer goes on until every car has its own)
      if (phase === 'idle' && !driving) return writeCurves(false);
      if (curveNext() >= 0 && link.curves.state !== 'waiting') curvesSay('waiting');
      return false;
    }
    // (a race that began first is over, or the link is back with no race on: the curves that were left)
    listeners.add(e => {
      if (e.type !== 'phase' || e.phase !== 'idle' || link.curves.state !== 'waiting') return;
      // (the cars are stopped first)
      void sleep(1000).then(() => (link.curves.state === 'waiting' ? writeCurves(false) : false));
    });

    // ---- the race ----
    const requireOnline = () => {
      if (phase === 'disconnected' || phase === 'connecting' || phase === 'offline') throw new Error(`not connected (${phase})`);
      if (phase === 'fault') throw new Error('track fault: clear it first');
    };
    /** the start lights begin: the clock zeroed and held, every car held at 0 */
    function beginCountdown() {
      requireOnline();
      state = P.STATE.ready;
      setPhase('countdown');
      queue();
    }
    /** green: the power on, the clock runs, the cars follow their limits */
    function go() {
      requireOnline();
      laps.startRace(phase === 'countdown');
      runs = [];
      newRun = true;
      state = P.STATE.racing;
      setPhase('racing');
      queue();
    }
    /** red flag, pause: every car held, then the power off with the clock paused */
    async function pause() {
      if (phase === 'paused' && state === P.STATE.paused) return;
      requireOnline();
      setPhase('paused');
      await stopCars();
    }
    /** on after a pause (the base clock continues) */
    function resume() {
      requireOnline();
      newRun = true;
      state = P.STATE.racing;
      setPhase('racing');
      queue();
    }
    /** the race is over: the cars held and the power off */
    async function finish() {
      if (phase === 'idle' && state === P.STATE.paused) return;
      requireOnline();
      setPhase('idle');
      await stopCars();
    }
    /** Stop all cars: ahead of anything queued, in any connected phase */
    async function stopAll() {
      if (phase === 'disconnected' || phase === 'offline' || phase === 'connecting') return false;
      note('-- stop all cars --');
      if (phase !== 'fault' && phase !== 'idle') setPhase('paused');
      await stopCars();
      return true;
    }
    /** after a track fault the person cleared the track: paused; resume() races on */
    async function clearFault() {
      if (phase !== 'fault') return;
      await stopCars();
      setPhase('paused');
    }
    // ---- the cars: the multiplier of each, 0..63 ----
    const idx = (n: number) => {
      if (!Number.isInteger(n) || n < 1 || n > P.CAR_COUNT) throw new RangeError(`car ${n} is not 1..6`);
      return n - 1;
    };
    const clampPower = (v: number, min: number) => Math.max(min, Math.min(P.POWER_MAX, Math.round(v)));
    /** what the race wants of every car at once: limit 1..63 (null: full), ghost speed (null: its controller), held (stands, the clock runs).
     * free: a car Grid drives keeps its power under the cap of a yellow flag (the pace car); range: the car's own slowest and highest speed.
     * One frame for all of it; nothing is written when nothing changed */
    function setCars(want: { limit?: number | null; ghost?: number | null; held?: boolean; free?: boolean; range?: SF.ArcSpeed | null }[]) {
      let changed = false;
      want.slice(0, P.CAR_COUNT).forEach((w, i) => {
        const l = w.limit === null || w.limit === undefined ? P.POWER_MAX : clampPower(w.limit, 1),
          g = w.ghost === null || w.ghost === undefined ? null : clampPower(w.ghost, 1),
          h = !!w.held,
          f = !!w.free,
          r = w.range ?? null;
        if (limits[i] !== l || ghosts[i] !== g || held[i] !== h || free[i] !== f || ranges[i]?.min !== r?.min || ranges[i]?.max !== r?.max)
          changed = true;
        limits[i] = l;
        ghosts[i] = g;
        held[i] = h;
        free[i] = f;
        ranges[i] = r;
      });
      if (changed) queue();
      return changed;
    }
    function setLimit(n: number, power: number) {
      limits[idx(n)] = clampPower(power, 1);
      queue();
    }
    function setYellowCap(power: number | null) {
      const v = power === null ? null : clampPower(power, 1);
      if (v === yellowCap) return;
      yellowCap = v;
      queue();
    }
    function holdCar(n: number, hold: boolean) {
      held[idx(n)] = hold;
      queue();
    }
    function setGhost(n: number, speed: number | null) {
      ghosts[idx(n)] = speed === null ? null : clampPower(speed, 1);
      queue();
    }
    /** (Car calibration) car n drives at this power (%) with its own trigger while no race is on, every other car stands; null: it stands too */
    function calibrate(n: number, pct: number | null) {
      if (pct === null) {
        if (!calibrating) return;
        calibrating = null;
        queue();
        return;
      }
      if (phase !== 'idle') throw new Error('Cars are calibrated only when no race is on.');
      driving = null;
      calibrating = { n: idx(n) + 1, power: P.powerOf(pct) };
      // (a race leaves the track without power)
      state = P.STATE.ready;
      queue();
    }
    /** (Drive without a race) every car drives with its own trigger, at its own speeds (null: the cars stand again) */
    function drive(ranges: (SF.ArcSpeed | null)[] | null) {
      if (!ranges) {
        if (!driving) return;
        driving = null;
        queue();
        if (link.curves.state === 'waiting') void writeCurves(false);
        return;
      }
      if (phase !== 'idle') throw new Error('The cars drive without a race only when no race is on.');
      if (link.curves.state === 'writing') throw new Error('Grid is still writing the throttle curves. Try again in a few seconds.');
      onlyRace();
      driving = { ranges };
      state = P.STATE.ready;
      queue();
      notify();
    }
    /** the rumble of car n's controller, 0..255 (arcrumble.ts) */
    function setRumble(n: number, value: number) {
      const v = Math.max(0, Math.min(255, Math.round(value) || 0));
      if (rumble[idx(n)] === v) return;
      rumble[idx(n)] = v;
      queue();
    }
    /** Car ID programming: EVERY digital car on the track takes the ID (only one car should be on it). Never during a race */
    async function programCarId(id: number, holdMs = 2000) {
      if (phase !== 'idle') throw new Error('Car IDs are written only when no race is on.');
      const f = P.encodeCarId(id);
      onlyRace();
      if (link.curves.state === 'writing') throw new Error('Grid is still writing the throttle curves. Try again in a few seconds.');
      // (a race leaves the track without power, and a car without power takes no ID: the power on, every car held)
      state = P.STATE.ready;
      await writeNow(frameNow());
      await alone(() => {
        logBytes('->', f, 'car id');
        return transport.writeCarId(f);
      });
      await sleep(holdMs);
      const z = P.encodeCarId(0);
      await alone(() => {
        logBytes('->', z, 'car id');
        return transport.writeCarId(z);
      });
      note(`-- car ID ${id} written to the car on the track --`);
    }

    // ---- a lost link, and back ----
    function startWatchdog() {
      stopWatchdog();
      const tick = () => {
        watchdog = null;
        const silent = clock.now() - lastNotifyAt;
        if (silent >= lostMs) return lost('nothing heard for ' + (silent / 1000).toFixed(1) + ' s');
        if (silent >= unstableMs && !unstable) {
          unstable = true;
          note('-- the link is unstable: nothing heard for ' + (silent / 1000).toFixed(1) + ' s --');
          emit({ type: 'linkUnstable' });
          notify();
        }
        watchdog = clock.setTimeout(tick, 250);
      };
      watchdog = clock.setTimeout(tick, 250);
    }
    function stopWatchdog() {
      if (watchdog !== null) clock.clearTimeout(watchdog);
      watchdog = null;
    }
    function lost(why: string) {
      if (intentionalClose || phase === 'offline' || phase === 'disconnected' || phase === 'connecting') return;
      stopWatchdog();
      const wasLive = phase === 'racing' || phase === 'countdown';
      raceLiveAtLoss = wasLive || phase === 'paused' || phase === 'fault';
      pending = null;
      laps.markLinkGap();
      link.gap = { from: clock.now(), to: clock.now() };
      unstable = false;
      note(`-- link lost: ${why} --`);
      setPhase('offline');
      emit({ type: 'linkLost', raceWasLive: wasLive });
      void transport.disconnect().catch(() => {});
      if (transport.canAutoReconnect) void autoReconnect();
    }
    transport.onDisconnect(() => lost('the powerbase disconnected'));
    /** after a lost link (Reconnect, or by itself): hold and pause first, collect the held crossings, stay paused */
    async function reconnect() {
      if (phase !== 'offline' || reconnecting) return false;
      intentionalClose = false;
      reconnecting = true;
      emit({ type: 'reconnecting' });
      notify();
      try {
        const i = await transport.reconnect();
        if (P.modelOf(i.model) !== 'pro' && P.modelOf(i.model) !== 'unknown')
          throw new ArcConnectError('unsupportedModel', 'a different powerbase answered');
        info = i;
        note('-- reconnected: every car held, the power off, then the crossings the powerbase kept --');
        pending = null;
        await writeNow(P.Frames.holdAll());
        await writeNow(P.Frames.pause());
        state = P.STATE.paused;
        await transport.startNotifications(handlers);
        lastNotifyAt = clock.now();
        unstable = false;
        startWatchdog();
        await sleep(heldWaitMs); // (one rotation brings each car's latest crossing: counted, and flagged)
        link.counts.reconnects++;
        if (link.gap) link.gap.to = clock.now();
        reconnecting = false;
        setPhase(raceLiveAtLoss ? 'paused' : 'idle');
        emit({ type: 'reconnected', raceWasLive: raceLiveAtLoss });
        // (the powerbase may have been switched off and on: the curves again, after the race when one is on)
        if (o.curves && o.curves()) {
          curveHas.fill(null);
          if ((phase as SF.ArcPhase) === 'idle') void writeCurves();
          else curvesSay('waiting');
        }
        return true;
      } catch (x) {
        reconnecting = false;
        link.error = errText(x);
        note('-- reconnecting failed: ' + link.error + ' --');
        if (phase !== 'offline') setPhase('offline');
        await transport.disconnect().catch(() => {});
        notify();
        return false;
      }
    }
    /** 1 s apart for 30 s, then every 5 s, while the link is lost */
    async function autoReconnect() {
      const started = clock.now();
      while (phase === 'offline' && !intentionalClose) {
        await sleep(clock.now() - started < 30000 ? 1000 : 5000);
        if (phase !== 'offline' || intentionalClose) return;
        if (reconnecting) continue;
        if (await reconnect()) return;
      }
    }
    /** give up on a lost link (the person disconnected) */
    async function forget() {
      intentionalClose = true;
      stopWatchdog();
      await transport.disconnect().catch(() => {});
      setPhase('disconnected');
    }

    /** a base time (ticks) on the host clock: the run of the clock it belongs to, never later than now. Two times close together keep the distance
     * the base gave them, also when the run's offset was fitted again between their reports: who crossed first is the base's word */
    let lastHost: { run: object; ticks: number; at: number } | null = null;
    function hostOf(ticks: number) {
      const now = clock.now();
      let run: { fromTicks: number; offset: number } | null = null;
      for (const r of runs) if (r.fromTicks <= ticks + 30) run = r; // (a crossing a little before the run's first packet is in it)
      if (!run) return now;
      let at = P.ticksToMs(ticks) + run.offset;
      if (lastHost && lastHost.run === run && Math.abs(ticks - lastHost.ticks) <= NEAR_TICKS) {
        const near = lastHost.at + (ticks - lastHost.ticks) * P.TICK_MS;
        if (Math.abs(near - at) <= NEAR_FIT_MS) at = near;
      }
      at = Math.min(now, at);
      lastHost = { run, ticks, at };
      return at;
    }
    function firmwareText() {
      const t = lastThrottle;
      return [
        info && info.model ? (P.modelOf(info.model) === 'pro' ? 'ARC Pro' : info.model) : 'ARC Pro',
        t ? 'Bluetooth ' + P.versionText(t.baseVersion) : info && info.firmware ? 'Bluetooth ' + info.firmware : '',
        t ? 'base ' + P.versionText(t.picVersion) : '',
        t ? (t.digital ? 'digital' : 'analogue') : ''
      ]
        .filter(Boolean)
        .join(' · ');
    }

    const api = {
      link,
      laps,
      on(f: (e: SF.ArcEvent) => void) {
        listeners.add(f);
        return () => {
          listeners.delete(f);
        };
      },
      onStatus(f: () => void) {
        statuses.add(f);
        return () => {
          statuses.delete(f);
        };
      },
      get phase() {
        return phase;
      },
      /** connected and usable (not offline, not connecting) */
      get connected() {
        return phase !== 'disconnected' && phase !== 'connecting' && phase !== 'offline';
      },
      /** the link was lost (not closed by the person): it reconnects */
      get lost() {
        return phase === 'offline';
      },
      get unstable() {
        return unstable;
      },
      get reconnecting() {
        return reconnecting;
      },
      get info() {
        return info;
      },
      get throttle() {
        return lastThrottle;
      },
      get virtual() {
        return !!transport.virtual;
      },
      /** the state last written (0-4) and the last frame (tests, the device page) */
      get state() {
        return state;
      },
      get lastFrame() {
        return lastFrame;
      },
      get lines() {
        return link.lines;
      },
      transport,
      note,
      connect,
      close,
      closing,
      forget,
      beginCountdown,
      go,
      pause,
      resume,
      finish,
      stopAll,
      clearFault,
      setCars,
      setLimit,
      setYellowCap,
      holdCar,
      setGhost,
      programCarId,
      calibrate,
      /** the car that is being calibrated (its car ID), 0: none */
      get calibrating() {
        return calibrating ? calibrating.n : 0;
      },
      writeCurves,
      wantCurves,
      /** the clock its timers run on (the rumble uses it) */
      clock,
      drive,
      /** the cars drive while no race is on */
      get driving() {
        return !!driving;
      },
      setRumble,
      reconnect,
      whenIdle,
      controllers,
      hostOf,
      firmwareText
    };
    return api;
  }
  const api = { createLink, realClock, ArcConnectError, REFUSAL };
  root.ArcLink = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ArcLink: typeof ArcLinkLib;
