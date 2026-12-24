// SlotForge Grid: a virtual Scalextric Pro (ARC Pro) powerbase that behaves like the real one as far as it is known, as a transport of the link
// (arclink.ts): for the device page's "No track at hand: a virtual one", the tests and the QA scripts.
// - a Throttle notification every 300 ms; a Slot notification for one car every 300 ms, cycling through all six car IDs, car or not
// - only the latest crossing per lane is kept per car (two crossings inside one rotation, or while the link is down, lose one)
// - the clock: 10 ms ticks; zeroed by states 0 and 1, running in state 3 only
// - the power: on in states 1, 2 and 3 (state 1 does not hold the cars on its own: power 0 does); off in 0 and 4
// - a dropped link does NOT stop the cars; no Slot notifications before the first Command write; a write of state 5 throws
// - test hooks: dropLink (the link goes, the cars keep going), silence (the notifications stop without a disconnect), injectFault (over-current),
//   setThrottle and press (the trigger; the lane-change button, its double press, the brake button), writeCurve (a throttle curve bends what the
//   trigger, or a power Grid drives a car at, gives) with failCurves (the write is refused),
//   pitStop (its driver stops after the line with the brake held), pitLane (the same in a pit lane around the powerbase), skipReports (the round-robin leaves a car out: a lap is lost)
const ArcSimLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const P: typeof ArcProtocolLib = typeof module !== 'undefined' ? require!('./arcprotocol.js') : root.ArcProtocol;
  const L = (): typeof ArcLinkLib => root.ArcLink || (typeof module !== 'undefined' ? require!('./arclink.js') : null);
  type SimCar = {
    /** the lap time at full power (ms) */
    lapMs: number;
    lane: 1 | 2;
    /** the trigger 0..63 */
    throttle: number;
    /** laps travelled: each whole number is a start/finish crossing (0.5: half a lap before the line) */
    position: number;
    /** (pitStop) stop after the next line with the brake held, for this long */
    pitArmed: number;
    /** standing with the brake held until this time */
    stopUntil: number;
    /** (pitLane) at its next line it is in a pit lane around the powerbase, which sees nothing of it, and stops there this long (null: no) */
    pitLane: number | null;
    /** its driver squeezes the trigger before green (a jump start); else the trigger reads 0 until the track has power */
    eager: boolean;
    /** its controller is switched on (false: nobody holds one, a car Grid drives) */
    pad: boolean;
    /** (press) the buttons held until these times */
    brakeUntil: number;
    laneUntil: number;
    tapUntil: number;
  };
  type Options = {
    clock?: SF.ArcClock;
    model?: string;
    digital?: boolean;
    /** cars 1..6; undefined: no car and no controller */
    cars?: (Partial<Pick<SimCar, 'lapMs' | 'lane' | 'throttle' | 'position' | 'eager' | 'pad'>> | undefined)[];
    /** Command write latency (ms; real: 58-133) */
    writeLatencyMs?: number;
    trackLength?: number;
    /** where the second sensor is after the line, as a share of the lap */
    sensor2Fraction?: number;
    name?: string;
  };
  function createSim(o: Options = {}) {
    const clock: SF.ArcClock = o.clock || L().realClock,
      model = o.model ?? 'Scalextric ARC PRO',
      latency = o.writeLatencyMs ?? 80,
      trackLength = o.trackLength ?? 7,
      s2Frac = o.sensor2Fraction ?? 0.01;
    let digital = o.digital ?? true;
    const cars: (SimCar | null)[] = Array.from({ length: P.CAR_COUNT }, (_, i) => {
      const c = o.cars?.[i];
      return c
        ? {
            lapMs: c.lapMs ?? 6000,
            lane: c.lane ?? 1,
            throttle: c.throttle ?? 63,
            position: c.position ?? 0.5,
            eager: !!c.eager,
            pad: c.pad !== false,
            pitArmed: 0,
            stopUntil: 0,
            pitLane: null,
            brakeUntil: 0,
            laneUntil: 0,
            tapUntil: 0
          }
        : null;
    });
    let linkUp = false,
      handlers: SF.ArcNotificationHandlers | null = null,
      state = 0,
      power: number[] = Array(P.CAR_COUNT).fill(0),
      gotCommand = false,
      clockTicks = 0,
      clockFrac = 0,
      finish: [number, number][] = cars.map(() => [0, 0]),
      sensor2: [number, number][] = cars.map(() => [0, 0]),
      throttleSeq = 0,
      slotSeq = 0,
      trackSeq = 0,
      slotCar = 0,
      lastStep = 0,
      running = false,
      trackStatus: [number, number] = [0, 0];
    const skip = new Map<number, number>(); // (car → rotations left out)
    const disconnectListeners: (() => void)[] = [];
    const delay = (ms: number) => new Promise<void>(r => clock.setTimeout(r, ms));
    const sim = {
      virtual: true,
      canAutoReconnect: true,
      /** every Command write, in order */
      writes: [] as Uint8Array[],
      carIdWrites: [] as number[],
      /** every block of a throttle curve that was written, in order: the car and the state of the powerbase then */
      curveWrites: [] as { car: number; block: Uint8Array; state: number }[],
      /** the throttle curve of each car, as the powerbase has it (another app may have left one: set it before connecting) */
      curves: cars.map(() => P.STRAIGHT_CURVE.slice()) as number[][],
      /** the next writes of a curve fail, this many */
      failCurves: 0,
      /** the laps really driven per car (the truth, whatever the link) */
      trueLaps: Array(P.CAR_COUNT).fill(0) as number[],
      /** false: connect and reconnect fail (out of range, held by another app) */
      available: true,
      cars,
      get currentState() {
        return state;
      },
      get clockValueTicks() {
        return clockTicks;
      },
      get linkUp() {
        return linkUp;
      },
      /** the link drops; the powerbase goes on as it was */
      dropLink() {
        if (!linkUp) return;
        linkUp = false;
        handlers = null;
        disconnectListeners.forEach(l => l());
      },
      /** the notifications stop, without a disconnect */
      silence() {
        handlers = null;
      },
      /** too much current on a lane: the powerbase cuts the power itself and says so */
      injectFault(lane: 1 | 2, status = 1) {
        trackStatus[lane - 1] = status;
        state = 4;
        sendTrack();
      },
      setDigital(on: boolean) {
        digital = on;
      },
      /** a controller switched on (a car on the track) or off */
      setCar(n: number, c: Partial<Pick<SimCar, 'lapMs' | 'lane' | 'throttle' | 'position' | 'eager' | 'pad'>> | null) {
        const k = n - 1;
        if (k < 0 || k >= P.CAR_COUNT) return;
        cars[k] = c
          ? {
              lapMs: c.lapMs ?? 6000,
              lane: c.lane ?? 1,
              throttle: c.throttle ?? 63,
              position: c.position ?? 0.5,
              eager: !!c.eager,
              pad: c.pad !== false,
              pitArmed: 0,
              stopUntil: 0,
              pitLane: null,
              brakeUntil: 0,
              laneUntil: 0,
              tapUntil: 0
            }
          : null;
      },
      /** the trigger of car n, 0..63 */
      setThrottle(n: number, level: number) {
        const c = cars[n - 1];
        if (c) c.throttle = Math.max(0, Math.min(63, Math.round(level)));
      },
      /** a press on controller n, held for ms: the lane-change button once ('lane') or twice ('double'), the brake button ('brake') */
      press(n: number, what: 'lane' | 'double' | 'brake', ms = 350) {
        const c = cars[n - 1],
          until = clock.now() + ms;
        if (!c) return;
        if (what === 'brake') c.brakeUntil = until;
        else c.laneUntil = until;
        if (what === 'double') c.tapUntil = until;
      },
      /** car n stops just after its next crossing of the line, its driver holding the brake for ms, then drives on */
      pitStop(n: number, ms: number) {
        const c = cars[n - 1];
        if (c) c.pitArmed = ms;
      },
      /** at its next line car n is in a pit lane around the powerbase (no sensor sees it), and stops there for ms (0: drives through) */
      pitLane(n: number, ms = 4000) {
        const c = cars[n - 1];
        if (c) c.pitLane = ms;
      },
      /** the round-robin leaves car n out for this many rotations (each about 1.8 s) */
      skipReports(n: number, rotations: number) {
        skip.set(n, rotations);
      },
      /** a car is moving now */
      anyCarMoving() {
        return cars.some((c, i) => c !== null && speedFactor(i) > 0);
      },
      // ---- the transport ----
      connect: () => open(),
      reconnect: () => open(),
      async startNotifications(h: SF.ArcNotificationHandlers) {
        if (!linkUp) throw new Error('not connected');
        handlers = h;
      },
      async writeCommand(frame: Uint8Array) {
        if (!linkUp) throw new Error('not connected');
        if (frame.length !== 20) throw new Error(`a command is 20 bytes, got ${frame.length}`);
        if (frame[0] === 5) throw new Error('STATE 5 (FIRMWARE UPDATE) WAS SENT');
        if (frame[0]! > 5) throw new Error(`invalid state ${frame[0]}`);
        for (let i = 1; i <= 6; i++) if (frame[i]! & 0x40) throw new Error('POWER BIT 0x40 WAS SENT');
        await delay(latency);
        if (!linkUp) throw new Error('the link was lost during the write');
        sim.writes.push(Uint8Array.from(frame));
        gotCommand = true;
        step();
        const next = frame[0]!;
        if (trackStatus[0] || trackStatus[1]) {
          if (next === 4 || next === 0) trackStatus = [0, 0];
          else return; // (a fault is cleared by state 4 or 0 first)
        }
        if (next === 0 || next === 1) {
          clockTicks = 0;
          clockFrac = 0;
          finish = finish.map(() => [0, 0]);
          sensor2 = sensor2.map(() => [0, 0]);
        }
        state = next;
        for (let i = 0; i < P.CAR_COUNT; i++) power[i] = frame[1 + i]!;
      },
      async writeCarId(frame: Uint8Array) {
        if (!linkUp) throw new Error('not connected');
        await delay(latency);
        sim.carIdWrites.push(frame[0]!);
      },
      async writeCurve(n: number, block: Uint8Array) {
        if (!linkUp) throw new Error('not connected');
        if (block.length !== 20) throw new Error(`a block of a curve is 20 bytes, got ${block.length}`);
        if (block[0]! > 3) throw new Error(`invalid block ${block[0]}`);
        await delay(latency);
        if (!linkUp) throw new Error('the link was lost during the write');
        if (sim.failCurves > 0) {
          sim.failCurves--;
          throw new Error('GATT operation failed');
        }
        sim.curveWrites.push({ car: n, block: Uint8Array.from(block), state });
        step();
        for (let k = 0; k < 16; k++) sim.curves[n - 1]![block[0]! * 16 + k] = block[1 + k]!;
      },
      async disconnect() {
        linkUp = false;
        handlers = null;
      },
      onDisconnect(l: () => void) {
        disconnectListeners.push(l);
      }
    };
    async function open(): Promise<SF.ArcDeviceInfo> {
      await delay(200);
      if (!sim.available) throw new Error('powerbase not found');
      linkUp = true;
      gotCommand = false;
      if (!running) {
        running = true;
        lastStep = clock.now();
        schedule();
      }
      return {
        name: o.name ?? 'Scalextric ARC  ',
        model,
        firmware: '2.6',
        hardware: '1.0.1',
        software: '2.6',
        manufacturer: 'Hornby Hobbies Ltd'
      };
    }
    function speedFactor(i: number) {
      const c = cars[i];
      if (!c) return 0;
      if (!(state === 1 || state === 2 || state === 3)) return 0;
      if (c.stopUntil > clock.now()) return 0;
      const p = power[i]!,
        m = (p & P.POWER_MAX) / P.POWER_MAX;
      // (the curve gives the power for the trigger, or for the power Grid drives the car at; its lowest steps do not move a car)
      const curve = (level: number) => {
        const v = sim.curves[i]![level]!;
        return v === P.STRAIGHT_CURVE[level] ? level / P.POWER_MAX : v < 8 ? 0 : v / 255;
      };
      return p & P.POWER_APP_DRIVEN ? curve(p & P.POWER_MAX) : curve(c.throttle) * m;
    }
    function schedule() {
      let t300 = 0;
      const loop = () => {
        step();
        t300 += 50;
        if (t300 >= 300) {
          t300 = 0;
          sendThrottle();
          if (gotCommand) sendSlot();
        }
        clock.setTimeout(loop, 50);
      };
      clock.setTimeout(loop, 50);
    }
    function step() {
      const now = clock.now(),
        dt = now - lastStep;
      lastStep = now;
      if (dt <= 0) return;
      const runs = state === 3,
        startTicks = clockTicks + clockFrac;
      if (runs) {
        const total = clockFrac + dt / P.TICK_MS;
        clockTicks += Math.floor(total);
        clockFrac = total - Math.floor(total);
      }
      cars.forEach((c, i) => {
        if (!c) return;
        const f = speedFactor(i);
        if (f <= 0) return;
        const before = c.position;
        let after = before + (dt / c.lapMs) * f;
        const at = (frac: number) => (runs ? Math.floor(startTicks + (((frac - before) / (after - before)) * dt) / P.TICK_MS) : clockTicks);
        for (let line = Math.ceil(before); line <= after; line++) {
          if (line <= before) continue;
          if (c.pitLane !== null) {
            c.stopUntil = now + c.pitLane;
            c.pitLane = null;
            sim.trueLaps[i]! += 1;
            after = line + s2Frac; // (past the powerbase, and its second sensor says nothing)
            c.position = after;
            return;
          }
          finish[i]![c.lane - 1] = Math.max(1, at(line));
          sim.trueLaps[i]! += 1;
          if (c.pitArmed > 0) {
            // (pitStop) it stops just after the line
            c.stopUntil = now + c.pitArmed;
            c.pitArmed = 0;
            after = line + s2Frac / 2;
            break;
          }
        }
        for (let s = Math.ceil(before - s2Frac) + s2Frac; s <= after; s += 1) {
          if (s <= before) continue;
          sensor2[i]![c.lane - 1] = Math.max(1, at(s));
        }
        c.position = after;
      });
    }
    function sendThrottle() {
      if (!linkUp || !handlers) return;
      const b = new Uint8Array(20),
        v = new DataView(b.buffer);
      let flags = digital ? 1 : 0;
      b[0] = throttleSeq++ & 0xff;
      for (let i = 0; i < P.CAR_COUNT; i++) {
        const c = cars[i];
        const stops = !!c && c.stopUntil > clock.now(); // (its driver holds the brake, the trigger released)
        b[1 + i] = c && c.pad && !stops && (c.eager || state === 2 || state === 3) ? c.throttle & 0x3f : 0; // (the drivers wait for green)
        if (c && (stops || c.brakeUntil > clock.now())) b[1 + i]! |= 0x40;
        if (c && c.laneUntil > clock.now()) b[1 + i]! |= 0x80;
        if (c && c.tapUntil > clock.now()) flags |= 0x04 << i;
        b[14 + i] = c && c.pad ? 0x13 : 0xff;
      }
      v.setUint32(7, clockTicks, true);
      b[11] = flags;
      b[12] = 24; // (base / track CPU 2.4)
      b[13] = 26; // (Bluetooth 2.6)
      handlers.throttle(v);
    }
    function sendSlot() {
      if (!linkUp || !handlers) return;
      const i = slotCar;
      slotCar = (slotCar + 1) % P.CAR_COUNT;
      const left = skip.get(i + 1) || 0;
      if (left > 0) {
        skip.set(i + 1, left - 1);
        return;
      }
      const b = new Uint8Array(20),
        v = new DataView(b.buffer);
      b[0] = slotSeq++ & 0xff;
      b[1] = i + 1;
      v.setUint32(2, finish[i]![0], true);
      v.setUint32(6, finish[i]![1], true);
      v.setUint32(10, sensor2[i]![0], true);
      v.setUint32(14, sensor2[i]![1], true);
      handlers.slot(v);
    }
    function sendTrack() {
      if (!linkUp || !handlers) return;
      const b = new Uint8Array(trackLength),
        v = new DataView(b.buffer);
      b[0] = trackSeq++ & 0xff;
      b[1] = trackStatus[0];
      b[2] = trackStatus[1];
      v.setUint32(3, clockTicks, true);
      handlers.track(v);
    }
    return sim;
  }
  const api = { createSim };
  root.ArcSim = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ArcSim: typeof ArcSimLib;
