// SlotForge Grid, phase 3 (Carrera): a Carrera Control Unit (CU) races. carreraui.ts registers the device and its bind(ctx) is CarreraRace.bind
// with the one link (carreralink.ts). What a race and the CU each own (Carrera_PC_Protocol.md section 7, Timing_Integration_Plan.md, and the
// product plan §13 items 5 and 6):
// - the laps: every finish-line crossing of a car → ctx.crossCar(i, host time, false, { measuredMs }) with the lap time of the CU's own clock;
//   no measuredMs for a car's first crossing in a clock epoch, a lap across a clock reset, or the first lap after the race was not running
//   (a pause or a lost link: the race's clock stood still, the CU's did not)
// - the car: i = ctx.addressIndex(address), else ctx.slotIndex(address - 1) for the driver addresses 1-6 (address 1 = slot 0, until a pairing
//   screen exists). 7 (ghost) and 8 (pace car) are logged, not raced, unless a car has that address. A driver address that has no car is
//   reported once (no ignore mask yet: a car the race does not know is said, not hidden)
// - the start lights are the CU's: the race's countdown follows them (race.ts runLights hands them to startLights() below) and the race starts at
//   the CU's GO, phase 7 (lights out: the cars get their power there, C8). Start in SlotForge walks the keys (C7): the pace car in first (C25),
//   J6091 when the CU's fuel must fill the tanks (C14), START, wait for all red (phase 1), then = (a fresh CU clock and its ranking, C12),
//   START again; each press 250 ms apart, pressed again when the light did not move within 1.5 s. START pressed on the CU starts the race's
//   countdown too
// - a false start (8/9): the CU does not say which car on the link, but blinks its lamp (C20, carreraui's jump-start card). It is logged and
//   said, and the countdown is called off (the CU wants START twice)
// - the ignore mask (C5, C26): driver addresses with no car of the race give no crossings. The CU sets the mask to 0xFF at arming and 0 at
//   lights out, so it goes out right after GO and after a reconnect, and back to 0 when the race is left
// - [FW] = the firmware study firmware/hw8/docs/v339-logic.md (flatout), read from the byte-exact reconstruction of CU firmware 3.39
// - the pit lane: the edges of the status pit mask → ctx.pitEdge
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
// - (phase 7) sector times: every crossing of a car, the finish line (sensor 1) and the Check Lanes 30356 (2 and 3), goes to ctx.sectorCross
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
    name?: string;
  };
  const NAME = 'Carrera Control Unit';
  const DW: typeof DeviceWordsLib = typeof module !== 'undefined' ? require!('./devicewords.js') : root.DeviceWords;
  const secs = (ms: number) => (ms / 1000).toFixed(3) + ' s';
  // the CU's start light (0-11) as the race's lights (0-5): 1 is all red before the count, 2-6 one to five lights, 7 lights out (C8: GO)
  const lightsOf = (s: number | null | undefined) => (s === null || s === undefined ? 0 : s >= 2 && s <= 6 ? s - 1 : 0);
  const counting = (s: number | null | undefined) => s !== null && s !== undefined && s >= 1 && s <= 6;
  const START_RETRY_MS = 1500; // (C7: START again when the light did not move, RaceLab's rule)

  // what the race should be told about the fuel before a start ('' = all is well). mode: the CU's mode bits; sfFuel: SlotForge's fuel system is on
  function fuelWarning(source: 'cu' | 'slotforge', mode: number | null, sfFuel: boolean) {
    if (mode === null) return '';
    const fuel = !!(mode & 1),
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
      return Math.min(hostMs, cuMs + offsetAt(b, hostMs));
    };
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
    const press = (key: 1 | 2 | 3) => {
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
      log('pace-check', -1, { why });
      say(`${why} Check the pace car at the track: SlotForge does not press PACE CAR by itself until the flag changes.`);
    };
    // the CU was reset (its start lights at all red, a clock that went back: switched off and on): the pace car is in
    const paceReset = () => {
      paceOn = false;
      paceHold = null;
    };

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
    // (C7, C25, C14, C12) the keys of a start, one at a time
    async function walk(run: number) {
      const live = () => !stopped && walking === run && lightsRun !== null;
      // the pace car in first: START is not read while it is out [FW §2.3]
      if (lightNow() === 0 && paceWill()) {
        log('pace-car', -1, { out: false, why: 'start' });
        paceFlying++;
        const ok = await press(1);
        paceFlying = Math.max(0, paceFlying - 1);
        if (ok) paceOn = false;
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
      if (!keys()) say('press START on the Control Unit (twice) to run the start lights: this firmware cannot be started from the PC.');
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
      const i = e.car === 'driver' ? carOf(e.address) : ctx.addressIndex(e.address);
      if (i < 0) {
        if (e.car !== 'driver') log(e.car, -1, { address: e.address, cuMs: e.cuMs });
        else {
          log('unpaired', -1, { address: e.address, cuMs: e.cuMs });
          if (!unknownSaid.has(e.address)) {
            unknownSaid.add(e.address);
            say(`car ${e.address} crosses the line, but no car in this race has that address: its laps are not counted.`);
          }
        }
        return;
      }
      const at = toHost(e),
        fresh = carSeq.get(e.address) !== runSeq;
      carSeq.set(e.address, runSeq);
      const measured = e.lapMs !== null && !e.spansEpoch && !fresh ? e.lapMs : undefined;
      if (e.suspect) {
        log('suspect', i, { address: e.address, lapMs: e.lapMs });
        say(
          `car ${e.address}: a lap of ${secs(e.lapMs || 0)} is far longer than its usual ones. A lap may have been missed: check its laps.`
        );
      }
      if (e.spansEpoch) log('epoch-lap', i, { address: e.address });
      const counted = ctx.crossCar(i, at, false, measured !== undefined ? { measuredMs: measured } : undefined);
      // (the finish line closes the car's lap of sector times; review: not a crossing the race rejected, such as a double count under the minimum lap)
      if (counted !== false) {
        sectorCross(i, e, at);
        towerTouch(e.address);
      }
    }
    function startLight(from: number | null, to: number) {
      const phase = ctx.phase();
      if (to === 1) {
        paceReset(); // (START on the CU takes the pace car in)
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
      // START pressed on the CU itself: the race counts down with it
      if (from !== null && !counting(from) && counting(to)) {
        const act = startKeyAction(phase, ctx.flag(), ctx.setup && ctx.setup.cuStartKey);
        log('start-key', -1, { from, to, act });
        if (act === 'start') {
          cuStartedAt = ctx.now();
          ctx.actions.start();
        } else if (act === 'restart')
          ctx.actions.red(); // (a restart after a red flag)
        else if (act === 'pause') {
          startPause = true;
          ctx.actions.pause();
          say('START was pressed on the Control Unit: its lights are red and the cars have no power. The race is paused with it.');
        } else if (act === 'red') {
          ctx.actions.red();
          say('START was pressed on the Control Unit: its lights are red and the cars have no power. Red flag.');
        } else if (act === 'say')
          say(
            'START was pressed on the Control Unit: its lights are red and the cars have no power. SlotForge does not pause the race by itself.'
          );
      }
    }
    // (C5, C26) the ignore mask: the driver addresses with no car of this race
    let maskSent = 0;
    function maskOf() {
      let m = 0;
      for (let a = 1; a <= 6; a++) if (a !== ghostAddress && carOf(a) < 0) m |= 1 << (a - 1);
      return m;
    }
    function sendMask(m = maskOf()) {
      if (!link.connected) return;
      maskSent = m;
      log('mask', -1, { mask: m });
      void link.send({ cmd: 'mask', mask: m }, ':');
    }
    function go() {
      log('go', -1, {});
      firstStart = false;
      // (C26) the CU zeroed the mask at lights out: the race's goes out now
      if (['countdown', 'running', 'ready', 'between'].includes(ctx.phase())) sendMask();
      if (lightsRun) {
        const r = lightsRun;
        lightsRun = null;
        r.show(0);
        r.go();
      } else if (cuStartedAt !== null && ['ready', 'between', 'countdown'].includes(ctx.phase())) goSeenAt = ctx.now(); // (only a start that came from the CU)
    }
    function falseStart() {
      log('false-start', -1, { start: link.status ? link.status.start : null });
      if (lightsRun) {
        lightsRun = null;
        ctx.actions.red(); // (calls the countdown off: the race waits for Start again)
      }
      say('jump start! The Control Unit does not say which car. Press Start to run the lights again (the Control Unit needs START twice).');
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
          paceReset();
          return;
        case 'false-start':
          return falseStart();
        case 'pit': {
          const i = carOf(e.address);
          log('pit', i, { address: e.address, inPit: e.inPit });
          if (i >= 0) ctx.pitEdge(i, e.inPit, ctx.now());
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
          if (e.reason === 'clock' || e.reason === 'start') paceReset(); // (review: the CU was reset; SlotForge's own clock reset is not one)
          return;
        case 'mode':
          log('mode', -1, { mode: e.mode });
          if (['ready', 'between'].includes(ctx.phase())) warnFuel();
          return;
        case 'link-error':
          log('link-error', -1, { reason: e.reason });
          return;
        case 'fuel':
          // the fuel of the CU (0-15 per address), when the race uses it: a change of a car's fuel is logged (the fuel calls, audiocalls.ts)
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
        if (ctx.phase() === 'running' || ctx.phase() === 'paused') sendMask(); // (C26: and the mask again)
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
          fuel = cu && a && fuelSeen.has(a) ? fuelSeen.get(a)! : null;
        if (!c.dev || c.dev.kind !== 'carrera' || c.dev.fuel !== fuel) c.dev = { kind: 'carrera', fuel };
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
        want = racing && (flag === 'yellow' || stop);
      if (paceHold === 'next') paceHold = want;
      if (paceHold !== null && want !== paceHold) paceHold = null; // (the Race Director changed the flag: SlotForge follows it again)
      if (paceHold === null && want !== paceWill() && keys() && link.status && link.status.start === 0) {
        log('pace-car', -1, { out: want, flag, phase });
        paceFlying++;
        void press(1).then(ok => {
          paceFlying = Math.max(0, paceFlying - 1);
          if (ok)
            paceOn = !paceOn; // (only an acknowledged T1 toggled the CU's pace car)
          else if (!stopped) paceUnsure('PACE CAR was not acknowledged by the Control Unit.');
        });
      }
      if (stop && !stopSaid && !startPause) {
        stopSaid = true;
        say(DW.CU.stopCars); // (the same words as Race Control and the Race Director page)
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
    // ---- (phase 7) the smart ghost: host throttle on its driver address ----
    let throttleSaid = false,
      beatTimer: ReturnType<typeof setInterval> | null = null,
      lastThrottle: number | null = null;
    const frame = (value: number | null) => ({
      cmd: 'throttle' as const,
      slots: Array.from({ length: 6 }, (_, k) => (k + 1 === ghostAddress ? value : null))
    });
    // one C frame: the throttle the race asks for while it counts down, runs or is paused (0: held still), nothing otherwise (the CU gives
    // the address back by itself). Firmware below 3.38 is said once, and nothing is sent
    function heartbeat() {
      if (stopped || !hostThrottle || !ghost || !link.connected || !link.versionInfo) return;
      if (!link.versionInfo.throttle) {
        if (!throttleSaid) {
          throttleSaid = true;
          log('ghost-no-throttle', -1, { version: link.versionInfo.version });
          say(
            `the smart ghost needs host throttle, which this Control Unit (firmware ${link.versionInfo.version}) does not have: 3.38 or 3.39 is needed. The ghost does not drive.`
          );
        }
        return;
      }
      if (!['countdown', 'running', 'paused'].includes(ctx.phase())) {
        lastThrottle = null;
        return;
      }
      const v = Math.max(0, Math.min(15, Math.round(ghost.speed()) || 0));
      if (v !== lastThrottle) log('ghost-throttle', -1, { address: ghostAddress, throttle: v });
      lastThrottle = v;
      void link.send(frame(v), 'C');
    }
    if (hostThrottle && typeof setInterval !== 'undefined') {
      beatTimer = setInterval(heartbeat, 250);
      const t = beatTimer as unknown as { unref?: () => void };
      if (typeof t.unref === 'function') t.unref(); // (Node: a test that forgets off() still ends)
    }
    function off() {
      if (stopped) return;
      if (hostThrottle && link.connected && link.versionInfo && link.versionInfo.throttle && lastThrottle !== null)
        void link.send({ cmd: 'throttle', slots: [null, null, null, null, null, null] }, 'C'); // (the address is its controller's again at once)
      if (maskSent && link.connected) void link.send({ cmd: 'mask', mask: 0 }, ':'); // (C26: every address is timed again, for the pairing)
      maskSent = 0;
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
    const startPaused = () => startPause;
    // (Race Control) the pace car SlotForge put out (T1 is a toggle: PACE CAR pressed on the CU itself is not seen)
    const paceOut = () => paceOn;
    return { off, sync, power, ready, startLights, heartbeat, startPaused, paceOut };
  }
  const api = { bind, hostClock, lightsOf, fuelWarning, startKeyAction, NAME };
  root.CarreraRace = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarreraRace: typeof CarreraRaceLib;
