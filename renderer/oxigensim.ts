// A virtual oXigen dongle (blue O204b by default), for trying the oXigen link without the hardware. It answers the version query, stays
// quiet until the sync frame (0F FF or 61), then sends one 13-byte record every 10 ms, the cars in turn, as the real dongle does. It obeys
// the race state in the PC's frames: the cars drive in run, flag and free race and stop in stop and pause; Start after Stop zeroes the laps
// and the race timer (which stands still in a pause). Imaginary cars lap with a little noise. A test or the page can inject what happens on
// a real track: a lap, the pit lane, a reset, a track call, a low battery, a controller going offline, missed laps, a corrupt record.
// Pure apart from asPort(): tick(now) moves the cars, write(bytes) takes the PC's frames, onData(cb) gets the bytes; asPort() makes it look
// like a Web Serial port (VID 1FEE, PID 0002). (Phase 7) a car marked ghost has no driver: it drives at the minimum speed it is sent (command 3)
// and stands at 0 or at a top speed of 0, as a real car on an untouched controller does.
// (SlotForge Grid, race rules) it also models what the rules send: state 15 (flagged, lane change locked: a lane-change press changes no lane),
// command 1 (the pit-lane speed, the lower of the global and the car's value), command 3's forced lane (a car driving itself at a minimum speed
// with a forced lane turns into the pit lane after PIT_TURN_MS), command 4 (the radio power, global) and the buttons (press: the arrows and the
// round button held for a while, as a driver does). Each record carries the controller's or the car's firmware in turn (b8 bit 7).
const OxigenSimLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const P: typeof OxigenProtocolLib = typeof module !== 'undefined' ? require!('./oxigenprotocol.js') : root.OxigenProtocol;
  const STEP_MS = 10,
    HOLD_MS = 2000, // (reset, link and track call stay set about 2 s)
    PIT_TURN_MS = 1500; // (a car herded with a forced lane reaches the pit lane after this long)
  const BASE = [5200, 5450, 5050, 5700, 5350, 5900, 5600, 5150];
  const MOVING: SF.OxigenRaceState[] = ['run', 'flag', 'flag-nolane', 'free'];
  function createSim(o: SF.OxigenSimOptions = {}) {
    const clock = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now())),
      rnd = o.random || Math.random,
      layout: SF.OxigenLayout = o.layout === 'v3' ? 'v3' : 'v4',
      version = o.version || [4, 14], // (the newest published dongle, 4.14a; its controllers run 4.16)
      listeners = new Set<(bytes: Uint8Array) => void>();
    const specs: SF.OxigenSimCarSpec[] = Array.isArray(o.cars)
      ? o.cars
      : Array.from({ length: Math.max(1, Math.min(P.MAX_ID, Math.floor(Number(o.cars)) || 4)) }, (_, i) => ({
          id: i + 1,
          lapMs: BASE[i % BASE.length],
          noise: 250
        }));
    let rr = 0,
      lastT = clock(), // (the sim time, moved on in 10 ms steps)
      rx: number[] = [];
    // a controller as the dongle first hears it (laps: the total it counted before, e.g. in practice on another session)
    const carOf = (c: SF.OxigenSimCarSpec, laps = 0) => ({
      ...c,
      laps,
      shownLaps: laps,
      lapTicks: 0,
      instantCs: 0,
      lastCrossCs: 0,
      next: null,
      remaining: null,
      inPit: false,
      onTrack: true,
      batteryLow: false,
      offline: false,
      resetUntil: 0,
      linkUntil: 0,
      callUntil: 0,
      zeroNext: false,
      shortNext: false,
      shortLaps: false,
      missNext: 0,
      glitchNext: null,
      firmware: { major: layout === 'v3' ? 3 : 4, minor: 16, owner: 'controller', ...(c.firmware || {}) },
      carFirmware: c.carFirmware === null ? null : { major: layout === 'v3' ? 3 : 4, minor: 16, owner: 'car', ...(c.carFirmware || {}) },
      fwTurn: 0,
      upUntil: 0,
      downUntil: 0,
      roundUntil: 0,
      laneChanges: 0,
      herdAt: null
    });
    const S = {
      cars: specs.map(c => carOf(c)),
      state: 'stop',
      synced: false,
      timerCs: 0,
      layout,
      sent: 0,
      txLog: [],
      commands: {},
      queues: {},
      dropped: [],
      maxSpeed: 0,
      lanesLocked: false,
      rfPower: 3,
      reboots: 0
    } as unknown as SF.OxigenSim;
    const now = () => lastT;
    const globalQ = new Set<number>();
    // a code into car id's queue: true when it is there (already, or a slot was free)
    function take(id: number, code: number) {
      const q = (S.queues[String(id)] = S.queues[String(id)] || []);
      if (q.includes(code)) return true;
      if (q.length >= 5) return false;
      q.push(code);
      return true;
    }
    const send = (bytes: Uint8Array) => {
      S.sent++;
      listeners.forEach(f => f(bytes));
    };
    S.onData = (f: (bytes: Uint8Array) => void) => {
      listeners.add(f);
      return () => listeners.delete(f);
    };
    S.car = (id: number) => S.cars.find(c => c.id === id);
    // (phase 7) a ghost's minimum speed (0-127) from the commands it was sent; 0 when its top speed is 0
    const ghostSpeed = (c: SF.OxigenSimCar) => (S.commands[`${c.id}:2`] === 0 ? 0 : ((Number(S.commands[`${c.id}:3`]) || 0) & 0x3f) * 2);
    const lapMs = (c: SF.OxigenSimCar) =>
      Math.max(1500, Math.round((c.ghost ? (c.lapMs * 64) / Math.max(1, ghostSpeed(c)) : c.lapMs) + (rnd() * 2 - 1) * c.noise));
    const moving = (s: SF.OxigenRaceState) => MOVING.includes(s);
    // (O11/O15, o.drive) a driver on the controller: full trigger on the straights, a lift before each corner and a partial trigger out of it.
    // Each driver is a little different (by controller ID): how deep the lifts go, a saver who never goes flat out, one with an extra lift
    const CORNERS: [number, number][] = [
      [0.18, 0.07],
      [0.42, 0.09],
      [0.72, 0.08]
    ];
    function drivePower(c: SF.OxigenSimCar) {
      const len = Math.max(1500, Number(c.lapMs) || 6000),
        frac = (((((S.timerCs - c.lastCrossCs) * 10) / len) % 1) + 1) % 1,
        depth = 8 + ((c.id * 37) % 40),
        cap = c.id % 5 === 3 ? 108 : 127,
        corners = c.id % 4 === 1 ? [...CORNERS, [0.58, 0.04] as [number, number]] : CORNERS;
      let v = cap;
      for (const [a, l] of corners) {
        if (frac >= a - 0.02 && frac < a + l) v = Math.min(v, depth + (frac - a + 0.02) * 120);
        else if (frac >= a + l && frac < a + l + 0.06) v = Math.min(v, 70 + ((frac - a - l) / 0.06) * (cap - 70));
      }
      return Math.max(0, Math.min(127, Math.round(v + (rnd() * 2 - 1) * 4)));
    }
    // one record of a car as the dongle sends it (with the XOR byte of dongles 4.01/4.10a in crc mode)
    function recordOf(c: SF.OxigenSimCar, t: number) {
      const laps = c.glitchNext ?? c.shownLaps;
      c.glitchNext = null;
      // (R1) the controller's and the car's version in turn; a car that never reported (carFirmware null) leaves the controller's
      const fw = c.carFirmware && c.fwTurn++ % 2 ? c.carFirmware : c.firmware;
      const r = P.encodeRecord(
        {
          id: c.id,
          reset: t < c.resetUntil,
          link: t < c.linkUntil,
          inPit: c.inPit,
          onTrack: c.onTrack,
          // (a trigger held by hand, S.throttle, is reported in stop too: a driver squeezing it before green, the jump start DP10)
          power: c.onTrack ? (moving(S.state) ? (c.power ?? (o.drive && !c.ghost ? drivePower(c) : 0x50)) : (c.power ?? 0)) : 0,
          lapTicks: c.lapTicks,
          laps,
          firmware: fw,
          // (c.pa: a controller with the Power Amplifier module: the round button only as a track call, never a low battery; OPP §5)
          batteryLow: c.batteryLow && !c.pa,
          trackCall: t < c.callUntil || (!!c.pa && t < c.roundUntil),
          shortLaps: c.shortLaps,
          arrowUp: t < c.upUntil,
          arrowDown: t < c.downUntil,
          roundButton: t < c.roundUntil && !c.pa,
          timerCs: c.instantCs
        },
        S.layout
      );
      if (!o.crc) return r;
      const x = new Uint8Array(P.RECORD_SIZE + 1);
      x.set(r);
      x[P.RECORD_SIZE] = r.reduce((a, b) => a ^ b, 0);
      return x;
    }
    // the next cars in turn that are online (the yellow dongle sends up to 3 behind a length byte)
    function nextCars(n: number) {
      const out: SF.OxigenSimCar[] = [];
      for (let k = 0; k < S.cars.length && out.length < n; k++) {
        const c = S.cars[rr % S.cars.length];
        rr = (rr + 1) % S.cars.length;
        if (!c.offline) out.push(c);
      }
      return out;
    }
    // a line crossing: the car counts the lap and its time; the dongle notes its race timer
    function cross(c: SF.OxigenSimCar, t: number) {
      const cs = Math.max(1, S.timerCs - c.lastCrossCs);
      c.laps += 1 + c.missNext;
      c.missNext = 0;
      c.lapTicks = c.zeroNext ? 0 : Math.min(0xffff, Math.round((cs / 100) * P.TICKS_PER_SECOND));
      c.zeroNext = false;
      c.shortLaps = c.shortNext;
      c.shortNext = false;
      c.instantCs = S.timerCs;
      c.lastCrossCs = S.timerCs;
      if (moving(S.state) || o.pauseLaps === 'live') c.shownLaps = c.laps;
      if (c.next !== null) c.next = t + lapMs(c);
    }
    function setState(next: SF.OxigenRaceState) {
      const prev = S.state,
        t = now();
      if (prev === next) return;
      S.state = next;
      // Start after Stop: laps, timer and the commands' queues are cleared
      if (prev === 'stop' && next === 'run') {
        S.timerCs = 0;
        for (const k of Object.keys(S.commands)) delete S.commands[k]; // (the limits the PC sent before are gone: it must send them again)
        for (const k of Object.keys(S.queues)) delete S.queues[k];
        globalQ.clear();
        S.cars.forEach((c, i) => {
          Object.assign(c, { laps: 0, shownLaps: 0, lapTicks: 0, instantCs: 0, lastCrossCs: 0, remaining: null, shortLaps: false });
          c.next = t + lapMs(c) + i * 180;
        });
        return;
      }
      if (moving(next) && !moving(prev))
        S.cars.forEach((c, i) => {
          c.shownLaps = c.laps; // (laps held in a pause arrive at once)
          c.next = t + (c.remaining ?? lapMs(c) + i * 180);
          c.remaining = null;
        });
      else if (!moving(next) && moving(prev))
        S.cars.forEach(c => {
          c.remaining = c.next === null ? null : Math.max(0, c.next - t);
          c.next = null;
        });
    }
    function frame(bytes: number[]) {
      const d = P.decodeTx(bytes, S.layout);
      S.txLog.push(d);
      if (S.txLog.length > 200) S.txLog.shift();
      if (d.kind === 'version-query') {
        send(
          o.activated === false
            ? Uint8Array.from(Array.from('ACTIVENOT', ch => ch.charCodeAt(0)))
            : Uint8Array.from([version[0], version[1], 0, 0, 0])
        );
        return;
      }
      if (d.kind !== 'state' || !d.race) return;
      if (d.sync) S.synced = true;
      S.maxSpeed = d.maxSpeed;
      // (SlotForge Grid, the five-slot rule: OPP §4, I:F) each car keeps at most five distinct codes, a global one counting in every car; a
      // sixth is dropped without a word, until Start after Stop clears the queues
      if (d.global) {
        const code = d.global.code;
        if (!globalQ.has(code)) {
          globalQ.add(code);
          S.cars.forEach(c => {
            if (!take(c.id, code)) S.dropped.push(`${c.id}:${code}`);
          });
        }
        S.commands[String(code)] = d.global.value;
      }
      if (d.individual) {
        const { id, code } = d.individual;
        if (id !== undefined && take(id, code)) S.commands[`${id}:${code}`] = d.individual.value;
        else S.dropped.push(`${id}:${code}`);
      }
      setState(d.race);
      S.lanesLocked = d.race === 'flag-nolane';
      S.rfPower = S.commands['4'] ?? 3;
      // the yellow dongle answers each PC frame with up to 3 records behind a length byte
      if (o.yellow && S.synced && o.activated !== false) {
        const t = now(),
          cars = nextCars(3);
        if (!cars.length) return;
        const recs = cars.map(c => recordOf(c, t)),
          out = new Uint8Array(1 + recs.reduce((a, r) => a + r.length, 0));
        out[0] = P.RECORD_SIZE * recs.length;
        let at = 1;
        recs.forEach(r => {
          out.set(r, at);
          at += r.length;
        });
        send(out);
      }
    }
    const RST = Array.from('DONGLERST', ch => ch.charCodeAt(0));
    S.write = (bytes: ArrayLike<number>) => {
      for (let i = 0; i < bytes.length; i++) rx.push(Number(bytes[i]) & 255);
      // (R2 B) the dongle's own reset: the radio starts again (the laps stay, as with SPISTART), the commands and the sync are gone
      const at = rx.findIndex((_, k) => RST.every((c, n) => rx[k + n] === c));
      if (at >= 0) {
        rx = [];
        S.reboots++;
        S.synced = false;
        for (const k of Object.keys(S.commands)) delete S.commands[k];
        for (const k of Object.keys(S.queues)) delete S.queues[k]; // (the five slots of every car are free again)
        globalQ.clear();
        S.rfPower = 3;
        return;
      }
      while (rx.length >= P.TX_SIZE) frame(rx.splice(0, P.TX_SIZE));
    };
    S.tick = (t = clock()) => {
      // in 10 ms steps: the race timer, the cars, one record (the blue dongle pushes without being asked)
      while (lastT + STEP_MS <= t) {
        lastT += STEP_MS;
        const s = lastT;
        if (moving(S.state)) S.timerCs = (S.timerCs + 1) % (S.layout === 'v3' ? P.WRAP_V3 : P.WRAP_V4);
        S.cars.forEach(c => {
          // (phase 7) a ghost drives only at a minimum speed above 0
          if (c.ghost && moving(S.state)) {
            if (!ghostSpeed(c)) c.next = null;
            else if (c.next === null) c.next = s + lapMs(c);
          }
          if (c.next !== null && s >= c.next) cross(c, s);
          // (o.drive) now and then a lane-change press: about one in three laps
          if (o.drive && !c.ghost && moving(S.state) && c.onTrack && rnd() < (STEP_MS / Math.max(1500, Number(c.lapMs) || 6000)) * 0.35) {
            if (rnd() < 0.5) c.upUntil = s + 400;
            else c.downUntil = s + 400;
            if (!S.lanesLocked) c.laneChanges++;
          }
          // (race rules) a car driving itself at a minimum speed with a forced lane turns into the pit lane
          const m = S.minSpeedOf(c.id);
          if (moving(S.state) && m.speed > 0 && m.lane && !c.inPit) {
            if (c.herdAt === null) c.herdAt = s;
            else if (s - c.herdAt >= PIT_TURN_MS) {
              c.inPit = true;
              c.herdAt = null;
            }
          } else c.herdAt = null;
        });
        if (S.synced && !o.yellow && o.activated !== false) {
          const [c] = nextCars(1);
          if (c) send(recordOf(c, s));
        }
      }
    };
    // ---- injections ----
    const each = (id: number, f: (c: SF.OxigenSimCar) => void) => {
      const c = S.car(id);
      if (c) f(c);
    };
    S.lap = id => each(id, c => cross(c, now()));
    S.pit = (id, on = true) => each(id, c => (c.inPit = on));
    // a controller reset: the flag for ~2 s, and the next lap comes with lap time 0
    S.reset = id =>
      each(id, c => {
        c.resetUntil = now() + HOLD_MS;
        c.zeroNext = true;
      });
    S.link = id => each(id, c => (c.linkUntil = now() + HOLD_MS));
    S.trackCall = id =>
      each(id, c => {
        c.callUntil = now() + HOLD_MS;
        c.roundUntil = Math.max(c.roundUntil, now() + 600); // (the button is held for it)
      });
    S.battery = (id, low = true) => each(id, c => (c.batteryLow = low));
    S.offline = (id, off = true) => each(id, c => (c.offline = off));
    S.deslot = (id, off = true) => each(id, c => (c.onTrack = !off));
    // (SlotForge Grid, oXigen "On the track") a controller switched on: one the dongle has not heard yet is added (laps: the total it counted
    // before, e.g. 40 from practice); one it knows reports again. It drives while the race state lets the cars move. switchOff: it goes quiet
    S.switchOn = (id, o = {}) => {
      let c = S.car(id);
      if (!c) {
        c = carOf(
          { id, lapMs: o.lapMs ?? BASE[(id - 1) % BASE.length], noise: o.noise ?? 250 },
          Math.max(0, Math.floor(o.laps ?? 0))
        ) as SF.OxigenSimCar;
        S.cars.push(c);
        S.cars.sort((a, b) => a.id - b.id);
      } else {
        c.offline = false;
        if (o.laps !== undefined) c.laps = c.shownLaps = Math.max(0, Math.floor(o.laps));
      }
      if (moving(S.state) && c.next === null) c.next = now() + lapMs(c);
      return c;
    };
    S.switchOff = id => each(id, c => (c.offline = true));
    // the next lap's records are lost: the total jumps by n + 1
    S.miss = (id, n = 1) => each(id, c => (c.missNext += Math.max(1, Math.floor(n))));
    // one corrupt record with a wrong total (it repeats the previous lap field), as in the real race log
    S.glitch = (id, total) => each(id, c => (c.glitchNext = total));
    S.shortLap = id => each(id, c => (c.shortNext = true));
    S.throttle = (id, power) => each(id, c => (c.power = Math.max(0, Math.min(127, Math.round(Number(power) || 0)))));
    // (race rules) a driver presses a button for ms: an arrow changes lane at the next lane changer, unless the lanes are locked (state 15)
    S.press = (id, button, ms = 400) =>
      each(id, c => {
        const until = now() + Math.max(10, ms);
        if (button === 'up' || button === 'both') c.upUntil = until;
        if (button === 'down' || button === 'both') c.downUntil = until;
        if (button === 'round') c.roundUntil = until;
        if (button !== 'round' && moving(S.state) && !S.lanesLocked) c.laneChanges++;
      });
    // (race rules) what the commands make of a car: the lower of the global and the car's value (OPP §4), as the controller applies it
    const lower = (g: number | undefined, i: number | undefined) =>
      g === undefined && i === undefined ? null : Math.min(g ?? 255, i ?? 255);
    S.pitSpeedOf = (id: number) => lower(S.commands['1'], S.commands[`${id}:1`]);
    S.minSpeedOf = (id: number) => {
      const g = S.commands['3'],
        i = S.commands[`${id}:3`],
        v = Math.max(g ?? 0, i ?? 0),
        bits = (g ?? 0) | (i ?? 0);
      return { speed: (v & 0x3f) * 2, lane: bits & 0x80 ? 'up' : bits & 0x40 ? 'down' : null } as {
        speed: number;
        lane: 'up' | 'down' | null;
      };
    };
    /** the top speed a car can reach now (0-255): the race state, byte 1, its own and the global top speed, and in the pit lane the pit speed */
    S.speedOf = (id: number) => {
      const c = S.car(id);
      if (!c || !moving(S.state)) return 0;
      let v = S.state === 'free' ? 255 : S.maxSpeed;
      const top = lower(S.commands['2'], S.commands[`${id}:2`]);
      if (top !== null) v = Math.min(v, top);
      const pit = S.pitSpeedOf(id);
      if (c.inPit && pit !== null) v = Math.min(v, pit);
      return v;
    };
    S.asPort = (tickMs = 10) => {
      let ctrl: ReadableStreamDefaultController<Uint8Array> | null = null,
        timer: ReturnType<typeof setInterval> | null = null,
        off: (() => boolean) | null = null;
      const port: SF.OxigenSimPort = {
        virtual: true,
        getInfo: () => ({ usbVendorId: 0x1fee, usbProductId: 0x0002, virtual: true }),
        async open() {
          port.readable = new ReadableStream({
            start(c) {
              ctrl = c;
              off = S.onData((b: Uint8Array) => {
                try {
                  ctrl!.enqueue(b);
                } catch (x) {
                  /* closed */
                }
              });
            },
            cancel() {
              if (off) off();
            }
          });
          port.writable = new WritableStream({
            write(chunk) {
              S.write(chunk);
            }
          });
          rx = [];
          timer = setInterval(() => S.tick(), tickMs);
        },
        async close() {
          if (timer !== null) clearInterval(timer);
          timer = null;
          if (off) {
            off();
            off = null;
          }
          try {
            if (ctrl) ctrl.close();
          } catch (x) {
            /* already closed */
          }
          ctrl = null;
          port.readable = null;
          port.writable = null;
        },
        async setSignals() {},
        async getSignals() {
          return { clearToSend: true, dataSetReady: true, dataCarrierDetect: false, ringIndicator: false };
        },
        readable: null,
        writable: null,
        sim: S
      };
      return port;
    };
    return S;
  }
  const api = { createSim, BASE };
  root.OxigenSim = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var OxigenSim: typeof OxigenSimLib;
