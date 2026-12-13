// A fake Carrera Digital Control Unit (CU 30352) for the app and its tests (phase 0 of the Carrera plan): it answers 0, ?, T, :, = and J
// as the CU does (protocol Carrera_PC_Protocol.md), keeps the CU's ring of 8 timer events (a ninth overwrites the oldest unread one),
// runs the start light (1, 2-6 a second each, 7, 0; a false start 8 then 9), the pit mask and fuel, and drives cars 1-6 (and the ghost
// car 7 and pace car 8, if given) with noisy lap times. Any firmware string (5321, 5331, 5336, 5337, 5339, 8xxx): 3.36 has the
// duplicate-time bug, 3.37 on sends the 18-character status, hardware 8 ignores J. It logs every command it is sent and marks the ones
// outside Timing's allow-list. The J words it takes are kept: the speed, brake and tank each car was programmed to (programmed; the tank of
// cars 5/6 is ignored from 3.36) and what the position tower shows (tower: the positions, the leader's lap, the "finished" lights). (Phase 7)
// the ghost car 7 laps at the speed it was programmed to on the CU (programGhost), and a driver address under host throttle (C, firmware
// 3.38/3.39) laps at the throttle it is given, stands when held (P), and goes back to its controller 750 ms after the last frame (an address
// without a controller then stands). Pure apart from asPort(), which imitates a Web Serial port: the page drives it with tick() and write(bytes);
// what the CU sends comes out of onData(cb).
const CarreraSimLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const P: typeof CarreraProtocolLib = typeof module !== 'undefined' ? require!('./carreraprotocol.js') : root.CarreraProtocol;
  const DEFAULT_CARS: SF.CarreraSimCar[] = [1, 2, 3, 4, 5, 6].map(address => ({ address, lapMs: 5000 + address * 250, noise: 300 }));
  type Event = { address: number; time: number; sector: number };
  type Crossing = Event & { at: number; masked: boolean; lost: boolean; debounced: boolean };
  type LogEntry = { at: number; text: string; allowed: boolean; checksumOk: boolean };
  type Car = SF.CarreraSimCar & { next: number | null; leg: number; pitUntil: number; refuelAt: number; last: number };
  // (phase 7) the lap of a car at a speed or throttle level (1-15): 7.5 s at 8, 4 s at 15 (an imagined track)
  const levelLapMs = (level: number, base = 60000) => Math.round(base / Math.max(1, Math.min(15, level)));
  const HOST_MS = 750; // a C frame holds an address this long

  function createSim(
    o: {
      now?: () => number;
      random?: () => number;
      version?: string;
      cars?: SF.CarreraSimCar[];
      transport?: SF.CarreraTransport;
      /** mode bits: 1 fuel, 2 real fuel, 4 pit-lane adapter, 8 lap counter */
      mode?: number;
      display?: number;
      /** Check Lanes (30356): each lap also crosses sensor 2 (1 Check Lane), or 2 and 3 (2 Check Lanes, or true), at equal parts of the lap */
      checkLanes?: boolean | number;
      /** Bluetooth: the version reply keeps its '0' (as Heß saw it), instead of the 5 characters carreralib reads */
      bleVersionLetter?: boolean;
      /** how long a car stops in the pit lane, and whether the pit sensor also counts a lap */
      pitMs?: number;
      pitCountsLap?: boolean;
      /** the CU sleeps after this long without a key or a car (0 = never) */
      sleepAfterMs?: number;
      /** (phase 7) the lap at speed or throttle level 1; level n laps in levelMs / n (an imagined track: 60 s, so 7.5 s at 8) */
      levelMs?: number;
    } = {}
  ) {
    const clock = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now())),
      rnd = o.random || Math.random;
    const transport: SF.CarreraTransport = o.transport || 'serial';
    // (performance review) the records are rings of the newest KEEP entries (a log entry per poll grew about 28 MB an hour); totals counts
    // every entry, violations keeps the commands off the allow-list (rare) in a ring of their own
    const KEEP = 4096;
    const totals = { log: 0, crossings: 0, words: 0 };
    const keep = <T>(list: T[], x: T, key?: keyof typeof totals) => {
      list.push(x);
      if (list.length > KEEP) list.shift();
      if (key) totals[key]++;
    };
    const record = (l: LogEntry) => {
      keep(st.log, l, 'log');
      if (!l.allowed) keep(st.violations, l);
    };
    let version = o.version || '5339';
    const info = () => P.versionInfo(version);
    const st = {
      running: false,
      clockZero: 0,
      ring: [] as Event[],
      overwritten: 0,
      crossings: [] as Crossing[],
      start: 0,
      stepAt: 0,
      mask: 0,
      pitMask: 0,
      fuel: [15, 15, 15, 15, 15, 15, 0, 0],
      mode: o.mode ?? 0,
      display: o.display ?? 8,
      paceCar: false,
      asleep: false,
      stalledUntil: 0,
      lastInput: 0,
      log: [] as LogEntry[],
      violations: [] as LogEntry[],
      words: [] as { word: number; address: number; value: number; repeat: number }[],
      // the speed, brake and tank each car (address 1-6) was programmed to; the tank words the 3.36 bug threw away
      programmed: {} as Record<number, Partial<Record<SF.CarreraSetting, number>>>,
      ignored: [] as { address: number; setting: SF.CarreraSetting; value: number }[],
      tower: { positions: {}, lap: null, finished: [] } as SF.CarreraSimTower,
      lapHigh: 0,
      // (phase 7) host throttle per driver address 1-6 (C): null = its controller drives, 0 = held, 1-15; until: when the frame runs out
      host: Array.from({ length: 6 }, () => ({ value: null as number | null, until: 0, lane: false })),
      cars: (o.cars || DEFAULT_CARS).map(c => ({ ...c, next: null, leg: 0, pitUntil: 0, refuelAt: 0, last: -1e9 }) as Car)
    };
    const subs = new Set<(b: Uint8Array) => void>();
    const send = (s: string) => subs.forEach(f => f(P.text(s)));
    const onData = (f: (b: Uint8Array) => void) => {
      subs.add(f);
      return () => subs.delete(f);
    };
    const cuMs = () => Math.max(0, Math.floor(clock() - st.clockZero)) >>> 0;
    const resetClock = () => {
      st.clockZero = clock();
    };

    // ---- the allow-list, as the CU would see it: what Timing may send ----
    function allowed(cmd: string) {
      if (cmd === '0' || cmd === '?' || cmd === '=101' || cmd === 'T11' || cmd === 'T22') return true;
      if (cmd[0] === 'C')
        return cmd.length === 14 && /^C([0-?P][01]){6}[0-?]$/.test(cmd) && P.checksum(cmd.slice(1, -1)) === cmd[cmd.length - 1];
      const v = (i: number) => cmd.charCodeAt(i) & 15;
      try {
        if (cmd[0] === ':' && cmd.length === 4) return P.encode({ cmd: 'mask', mask: v(1) | (v(2) << 4) }) === cmd;
        if (cmd[0] === 'J' && cmd.length === 6 && v(4) === 1) {
          const b = v(1) | (v(2) << 4);
          return P.encode({ cmd: 'word', word: (b & 31) as 6, address: b >> 5, value: v(3) }) === cmd;
        }
        // car programming (the Garage): words 0/1/2, cars 0-5, repeat 2
        if (cmd[0] === 'J' && cmd.length === 6 && v(4) === 2) {
          const b = v(1) | (v(2) << 4),
            setting = (['speed', 'brake', 'tank'] as SF.CarreraSetting[])[b & 31];
          return !!setting && P.encode({ cmd: 'program', setting, address: b >> 5, value: v(3) }) === cmd;
        }
      } catch {
        return false;
      }
      return false;
    }

    // ---- events: the ring of 8 ----
    function event(address: number, sector: number) {
      const now = clock(),
        car = st.cars.find(c => c.address === address);
      const x: Crossing = { address, time: cuMs(), sector, at: now, masked: false, lost: false, debounced: false };
      keep(st.crossings, x, 'crossings');
      // (V339 ignores a second event of a car within 501 ms, older firmware within 101 ms)
      const debounce = info().firmware >= 339 ? 501 : 101;
      if (car && now - car.last < debounce) {
        x.debounced = true;
        return;
      }
      if (car) car.last = now;
      if ((st.mask >> (address - 1)) & 1) {
        x.masked = true;
        return;
      }
      // (3.36: two events of one car between polls come back with the same, later time: the first is lost)
      if (version === '5336') {
        const unread = st.ring.find(e => e.address === address);
        if (unread) {
          const was = st.crossings.find(c => c.address === address && c.time === unread.time && !c.lost);
          if (was) was.lost = true;
          unread.time = x.time;
          unread.sector = sector;
        }
      }
      if (st.ring.length >= 8) {
        const old = st.ring.shift()!;
        st.overwritten++;
        const was = st.crossings.find(c => c.address === old.address && c.time === old.time && !c.lost && !c.masked && !c.debounced);
        if (was) was.lost = true;
      }
      st.ring.push({ address, time: x.time, sector });
      st.lastInput = now;
    }
    function status() {
      const shown = st.mode & 1 && st.mode & 4 ? st.fuel.map((f, i) => (i < 6 ? f : 0)) : [0, 0, 0, 0, 0, 0, 0, 0];
      return P.cuStatus({
        fuel: shown,
        start: st.start,
        mode: st.mode,
        pitMask: st.pitMask,
        display: st.display,
        extra: info().longStatus ? 0 : null
      });
    }
    const pollReply = () => {
      const e = st.ring.shift();
      return e ? P.cuTimer(e.address, e.time, e.sector) : status();
    };

    // ---- the commands ----
    function refuel() {
      for (let i = 0; i < 6; i++) st.fuel[i] = 15;
    }
    function execute(letter: string, params: string) {
      const cmd = letter + params;
      const checksumOk = params.length < 2 || P.checksum(params.slice(0, -1)) === params[params.length - 1];
      record({ at: clock(), text: cmd, allowed: allowed(cmd), checksumOk });
      apply(letter, params);
    }
    // (the firmware reads the parameters without checking the checksum)
    function apply(letter: string, params: string) {
      const v = (i: number) => params.charCodeAt(i) & 15;
      if (letter === 'T') {
        st.lastInput = clock();
        if (!info().keys) return; // (3.30 and older: no virtual keys)
        if (v(0) === 2) {
          if (st.start === 0 || st.start >= 8) {
            st.start = 1; // all red, track power off, clock to 0, the ignore mask cleared, tanks filled
            resetClock();
            st.mask = 0;
            st.paceCar = false;
            refuel();
            clearTower(); // (the CU's own 6/0/9 at the first START press)
          } else if (st.start === 1) {
            st.start = 2;
            st.stepAt = clock() + 1000;
          }
        } else if (v(0) === 1) {
          if (st.start === 1) st.start = 0;
          else if (st.start === 0) st.paceCar = !st.paceCar;
        }
      } else if (letter === ':') st.mask = v(0) | (v(1) << 4);
      else if (letter === '=') {
        resetClock();
        st.pitMask = 0; // (a clock reset clears the pit flags)
      } else if (letter === 'C') {
        // (phase 7) host throttle: per driver address a throttle character ('0' its controller, 'P' held, '1'-'?' 1-15) and a lane character
        for (let k = 0; k < 6; k++) {
          const ch = params[2 * k];
          if (ch === undefined) break;
          st.host[k] = { value: ch === '0' ? null : ch === 'P' ? 0 : v(2 * k), until: clock() + HOST_MS, lane: params[2 * k + 1] === '1' };
        }
      } else if (letter === 'J' && info().words) {
        const b = v(0) | (v(1) << 4);
        word(b & 31, b >> 5, v(2), v(3));
      }
    }
    // a J word on the rails: the cars and the position tower take it (Heß S2). (The real CU only passes it on: it keeps nothing of it)
    function word(w: number, address: number, value: number, repeat: number) {
      keep(st.words, { word: w, address, value, repeat }, 'words');
      const car = address + 1;
      if (w <= 2 && address <= 5) {
        // car programming: the car keeps it in its chip. The pace car goes back to the pits [P, FW]; from 3.36 the tank of cars 5/6 is not set
        const setting = (['speed', 'brake', 'tank'] as SF.CarreraSetting[])[w];
        st.paceCar = false;
        if (setting === 'tank' && !P.tankWorks(address, info())) {
          st.ignored.push({ address: car, setting, value });
          return;
        }
        st.programmed[car] = { ...(st.programmed[car] || {}), [setting]: value };
      } else if (w === 6 && value === 9 && address === 0) clearTower();
      else if (w === 6 && value >= 1 && value <= 8) st.tower.positions[car] = value;
      else if (w === 7 && value === 1 && !st.tower.finished.includes(car)) st.tower.finished.push(car);
      else if (w === 17 && address === 7) st.lapHigh = value;
      else if (w === 18 && address === 7) st.tower.lap = st.lapHigh * 16 + value; // (the low nibble shows it)
    }
    function clearTower() {
      st.tower = { positions: {}, lap: null, finished: [] };
      st.lapHigh = 0;
    }
    // serial: '"' + letter; the CU echoes the letter at once. ? and 0 are answered at once; J, T, : and = take their parameters up to '$',
    // which the CU answers with '$'. An unknown letter gets '#' (no '$')
    let phase: 'idle' | 'letter' | 'params' = 'idle',
      letter = '',
      params = '';
    const answering = () => st.running && !st.asleep && clock() >= st.stalledUntil;
    function serialByte(ch: string) {
      if (ch === '"') {
        phase = 'letter';
        return;
      }
      if (phase === 'letter') {
        letter = ch;
        params = '';
        if (ch === '?' || ch === '0') {
          execute(ch, '');
          send(ch === '?' ? pollReply() + '$' : P.cuVersion(version) + '$');
          phase = 'idle';
        } else if ('JT:='.includes(ch) || (ch === 'C' && info().throttle)) {
          send(ch);
          phase = 'params';
        } else {
          record({ at: clock(), text: ch, allowed: false, checksumOk: false });
          send('#');
          phase = 'idle';
        }
      } else if (phase === 'params') {
        if (ch === '$') {
          execute(letter, params);
          send('$');
          phase = 'idle';
        } else params += ch;
      }
    }
    // Bluetooth: one write is one command, without '"' or '$'. Data replies lose their letter and end in '$'; parameter commands get their bare letter
    function bleCommand(cmd: string) {
      const l = cmd[0];
      if (l === '?') {
        execute('?', '');
        send(pollReply().slice(1) + '$');
      } else if (l === '0') {
        execute('0', '');
        const v = P.cuVersion(version);
        send((o.bleVersionLetter ? v : v.slice(1)) + '$');
      } else if (l && ('JT:='.includes(l) || (l === 'C' && info().throttle))) {
        execute(l, cmd.slice(1));
        send(l);
      } else {
        record({ at: clock(), text: cmd, allowed: false, checksumOk: false });
        send('#');
      }
    }
    function write(bytes: Uint8Array | string) {
      if (!answering()) return; // (asleep or stalled: the bytes are lost)
      const s = typeof bytes === 'string' ? bytes : P.toText(bytes);
      if (transport === 'ble') bleCommand(s);
      else for (const ch of s) serialByte(ch);
    }

    // ---- what the page or a test can do to the track ----
    // a car through the pit-lane adapter: its pit bit (cars 1-6, with the adapter, mode 4), a stop of pitMs, and maybe a lap
    function pit(address: number) {
      const car = st.cars.find(c => c.address === address);
      if (!car || address > 6) return false;
      if (st.mode & 4) st.pitMask |= 1 << (address - 1);
      car.pitUntil = clock() + (o.pitMs ?? 3000);
      if (o.pitCountsLap) event(address, 1);
      return true;
    }
    // a car moves during the countdown: 8, then 9 half a second later. The CU does not say which car
    function falseStart() {
      if (st.start < 2 || st.start > 7) return false;
      st.start = 8;
      st.stepAt = clock() + 500;
      return true;
    }
    // a car crosses a sensor now (a test's own lap), whatever the cars are doing
    const lap = (address: number, sector = 1) => event(address, sector);

    // ---- time ----
    function tick() {
      const now = clock();
      if (!st.running) return;
      if (o.sleepAfterMs && !st.asleep && now - st.lastInput > o.sleepAfterMs) st.asleep = true;
      if (st.asleep) return;
      if (st.start >= 2 && st.start <= 7 && now >= st.stepAt) {
        st.start = st.start === 7 ? 0 : st.start + 1;
        st.stepAt = now + (st.start === 7 ? 200 : 1000);
      } else if (st.start === 8 && now >= st.stepAt) st.start = 9;
      const checks = o.checkLanes === true ? 2 : Math.max(0, Math.min(2, Math.floor(Number(o.checkLanes) || 0))),
        sectors = [...Array.from({ length: checks }, (_, k) => k + 2), 1];
      for (const c of st.cars) {
        // (phase 7) a driver address under host throttle drives at that throttle (held: it stands); after the frame ran out its controller drives
        const host = c.address <= 6 ? st.host[c.address - 1] : null,
          held = !!host && host.value !== null && now < host.until,
          lapMs = held ? (host.value ? levelLapMs(host.value, o.levelMs) : 0) : c.lapMs;
        const drives = st.start === 0 && (c.address !== 8 || st.paceCar) && (held ? lapMs > 0 : c.address > 6 || c.controller !== false);
        if (!drives) {
          c.next = null;
          continue;
        }
        if (c.pitUntil) {
          if (now < c.pitUntil) continue;
          c.pitUntil = 0;
          st.pitMask &= ~(1 << (c.address - 1));
          c.next = null;
        }
        const legMs = () => (lapMs + (rnd() - 0.5) * 2 * c.noise) / sectors.length;
        if (c.next === null) c.next = now + legMs();
        if (now < c.next) continue;
        const sector = sectors[c.leg % sectors.length];
        c.leg++;
        event(c.address, sector);
        if (sector === 1 && st.mode & 1 && c.address <= 6) st.fuel[c.address - 1] = Math.max(0, st.fuel[c.address - 1] - 1);
        c.next = now + legMs();
      }
      // (refuelling in the pit lane: a point every half second)
      for (const c of st.cars)
        if (c.pitUntil && st.mode & 1 && c.address <= 6 && now >= c.refuelAt) {
          st.fuel[c.address - 1] = Math.min(15, st.fuel[c.address - 1] + 1);
          c.refuelAt = now + 500;
        }
    }
    // power on: clock 0, lights off, ring empty
    function start() {
      st.running = true;
      st.asleep = false;
      st.stalledUntil = 0;
      st.start = 0;
      st.mask = 0;
      st.pitMask = 0;
      st.ring = [];
      st.lastInput = clock();
      st.cars.forEach(c => {
        c.next = null;
        c.pitUntil = 0;
        c.last = -1e9;
      });
      phase = 'idle';
      resetClock();
    }

    // a stand-in for a Web Serial port (the PC-Unit 30349: FTDI 0403:6001), its streams set when it opens
    function asPort(tickMs = 10) {
      let ctrl: ReadableStreamDefaultController<Uint8Array> | null = null,
        timer: ReturnType<typeof setInterval> | null = null,
        off: (() => void) | null = null;
      const port: any = {
        // any: a stand-in for a Web Serial port (the DOM types have none), its streams set when it opens
        virtual: true,
        getInfo: () => ({ usbVendorId: 0x0403, usbProductId: 0x6001, virtual: true }),
        openedWith: null as unknown,
        async open(options: unknown) {
          port.openedWith = options;
          port.readable = new ReadableStream<Uint8Array>({
            start(c) {
              ctrl = c;
              off = onData((b: Uint8Array) => {
                try {
                  ctrl!.enqueue(b);
                } catch {
                  /* closed */
                }
              });
            },
            cancel() {
              if (off) off();
            }
          });
          port.writable = new WritableStream<Uint8Array>({
            write(chunk) {
              write(chunk);
            }
          });
          timer = setInterval(tick, tickMs);
          if (!st.running) start(); // (the CU keeps running when a port opens; this one starts with its first port)
        },
        async close() {
          if (timer) clearInterval(timer);
          timer = null;
          if (off) {
            off();
            off = null;
          }
          try {
            if (ctrl) ctrl.close();
          } catch {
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
        sim
      };
      return port;
    }

    const sim = {
      transport,
      onData,
      write,
      tick,
      start,
      pit,
      falseStart,
      lap,
      asPort,
      // the START and PACE CAR keys on the CU itself (as T2 / T1, but not logged as sent by Timing)
      press(key: 1 | 2) {
        apply('T', key === 2 ? '22' : '11');
      },
      sleep() {
        st.asleep = true;
      },
      // a key on the CU wakes it (the real one needs a power cycle after its sleep)
      wake() {
        st.asleep = false;
        st.lastInput = clock();
      },
      // no answers for ms, while the cars keep driving
      stall(ms: number) {
        st.stalledUntil = clock() + ms;
      },
      // (phase 7) a car programmed as the ghost car (address 7) on the CU, at this speed (1-15); null takes it off the track. The CU's ghost has no
      // PC command for its speed: this is the person at the track
      programGhost(level: number | null) {
        st.cars = st.cars.filter(c => c.address !== 7);
        if (level !== null && level > 0)
          st.cars.push({
            address: 7,
            lapMs: levelLapMs(level, o.levelMs),
            noise: 60,
            next: null,
            leg: 0,
            pitUntil: 0,
            refuelAt: 0,
            last: -1e9
          });
      },
      // (phase 7) what the host throttle holds now: per driver address null (its controller), 0 (held) or 1-15
      get host() {
        const t = clock();
        return st.host.map(h => (t < h.until ? h.value : null));
      },
      levelLapMs: (level: number) => levelLapMs(level, o.levelMs),
      setVersion(v: string) {
        version = v;
      },
      setMode(m: number) {
        st.mode = m;
      },
      get version() {
        return version;
      },
      get state() {
        return {
          start: st.start,
          mask: st.mask,
          pitMask: st.pitMask,
          fuel: st.fuel.slice(),
          paceCar: st.paceCar,
          asleep: st.asleep,
          clock: cuMs(),
          unread: st.ring.length,
          overwritten: st.overwritten
        };
      },
      // every crossing the CU saw (the newest 4096): masked, debounced, or lost to the ring (overwritten, or the 3.36 bug)
      get crossings() {
        return st.crossings.slice();
      },
      // every command it was sent, with whether Timing's allow-list holds it and whether its checksum was right
      get log() {
        return st.log.slice();
      },
      get violations() {
        return st.violations.slice();
      },
      // how many log entries, crossings and J words there were in all (the lists above keep the newest 4096)
      get totals() {
        return { ...totals };
      },
      // every J word that reached the rails
      get words() {
        return st.words.slice();
      },
      // what each car (address 1-6) was programmed to, from the J words 0/1/2 (a copy)
      get programmed() {
        return JSON.parse(JSON.stringify(st.programmed)) as Record<number, Partial<Record<SF.CarreraSetting, number>>>;
      },
      // programming the car did not take (the tank of cars 5/6 from firmware 3.36)
      get ignored() {
        return st.ignored.slice();
      },
      // what the position tower shows (a copy)
      get tower(): SF.CarreraSimTower {
        return { positions: { ...st.tower.positions }, lap: st.tower.lap, finished: st.tower.finished.slice() };
      }
    };
    return sim;
  }
  const api = { createSim, DEFAULT_CARS };
  root.CarreraSim = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarreraSim: typeof CarreraSimLib;
