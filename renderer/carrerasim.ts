// A fake Carrera Digital Control Unit (CU 30352) for the app and its tests (phase 0 of the Carrera plan): it answers 0, ?, I, T, :, =, C and J
// as the CU does, keeps the CU's ring of 8 timer events (a ninth overwrites the oldest unread one), drives cars 1-6 (and the ghost car 7 and
// pace car 8, if given) with noisy lap times, and models what the firmware study [FW] (firmware/hw8/docs/v339-logic.md, flatout: CU firmware
// 3.39 read from its byte-exact reconstruction) says the CU does:
// - the keys: a T is ONE pending key, read at the next 75 ms step of the state machine, and only in a state that reads keys (C7): a second T
//   before that step replaces the first; one sent while keys are not read (the lights, the save, the Code sequence) acts later
// - the start: START at idle arms (phase 1: every car held, the ignore mask 0xFF, all red); START again counts (phases 2-6, 1.05 s apart);
//   phase 7 is lights out (the cars get their power, the mask 0), 1.05 s, then 0 (C8). ESC while armed releases at once. With no host seen
//   since power-up arming resets the clock, the laps and the tower; once a host has spoken it does not (C14)
// - a false start: the lowest address with throttle in the countdown → phase 8 (0.98 s), then 9 with that car's lamp blinking until START
//   arms again (C20: lamp L1, L2, L4, L5, L3, L3 for cars 1-6)
// - the fuel (fuel mode and the pit-lane adapter): 0-14 per car; refilled at arming only without a host or after J6091 (C14); the lane
//   button on the armed grid lowers a car's starting fuel by 2 (C16); an empty car is slowed (throttle 10 of 15) and its crossings are dropped
//   until it refuels (C15), unless the lap-counter bit (mode 8) is set
// - the CU's own ranking: when its rank of a car changes it sends its own tower word 6 (C13), by race or by best lap (= bit 1, C12)
// - J words 0/1/3 to cars 1-6 and 2 to cars 1-4 force the 1.5 s EEPROM save: it aborts a start, takes the pace car in, keys wait
// - the ignore mask: 0xFF at arming, 0 at lights out and at ESC (C26); = with its bits; J 21 the lane timing mode (C22); T3 keeps it awake
// - (hardware 8) the short-circuit protection: phase 10 then 11, then 0 (C9); SPEED/BRAKE/FUEL + START and CODE: the CU's own programming
//   and coding keys (C17, C18)
// Any firmware string (5321, 5331, 5336, 5337, 5339, 8xxx): 3.36 has the duplicate-time bug, 3.37 on sends the 18-character status, hardware
// 8 ignores J. It logs every command it is sent and marks the ones outside Timing's allow-list. (Phase 7) the ghost car 7 laps at the speed it
// was programmed to (programGhost), and a driver address under host throttle (C, 3.38/3.39) laps at the throttle it is given, stands when held
// (P), and goes back to its controller 750 ms after the last frame. Pure apart from asPort(), which imitates a Web Serial port: the page drives
// it with tick() and write(bytes); what the CU sends comes out of onData(cb).
const CarreraSimLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const P: typeof CarreraProtocolLib = typeof module !== 'undefined' ? require!('./carreraprotocol.js') : root.CarreraProtocol;
  const DEFAULT_CARS: SF.CarreraSimCar[] = [1, 2, 3, 4, 5, 6].map(address => ({ address, lapMs: 5000 + address * 250, noise: 300 }));
  type Event = { address: number; time: number; sector: number };
  type Crossing = Event & { at: number; masked: boolean; lost: boolean; debounced: boolean; empty?: boolean; cleared?: boolean };
  type LogEntry = { at: number; text: string; allowed: boolean; checksumOk: boolean };
  type Car = SF.CarreraSimCar & { next: number | null; leg: number; pitUntil: number; refuelAt: number; last: number };
  // (phase 7) the lap of a car at a speed or throttle level (1-15): 7.5 s at 8, 4 s at 15 (an imagined track)
  const levelLapMs = (level: number, base = 60000) => Math.round(base / Math.max(1, Math.min(15, level)));
  const HOST_MS = 750; // a C frame holds an address this long
  const STEP_MS = 75; // one step of the CU's state machine (one rail cycle) [FW §0.1]
  const LIGHT_MS = 1050; // the lights, and lights out, 14 steps apart [FW §3.3]
  const FALSE_MS = 975; // phase 8 [FW §3.5]
  const SAVE_MS = 1500; // the EEPROM save: 20 steps [FW §5.5]
  const FULL = 14; // a full tank in the status [FW §4.3]
  // the CU's states as the status shows them: phase = the start light [FW §2.1]
  type Sm = 'idle' | 'pace' | 'armed' | 'count' | 'out' | 'fs8' | 'fs9' | 'save' | 'level' | 'code' | 'short10' | 'short11';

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
      /** Check Lanes (30371): each lap also crosses sensor 2 (1 Check Lane), or 2 and 3 (2 Check Lanes, or true), at equal parts of the lap */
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
      /** the fuel (of 14) a car uses per lap with the CU's fuel */
      fuelPerLap?: number;
      /** (C24) the CU is stuck in its update mode: it answers nothing */
      bootloader?: boolean;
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
      sm: 'idle' as Sm,
      until: 0,
      nextStep: 0,
      key: 0, // (the one pending key)
      hostSeen: false,
      hostFuelOk: false,
      falseStarter: 0,
      throttle: [0, 0, 0, 0, 0, 0], // (each driver controller's throttle, for the false-start check)
      mask: 0,
      pitMask: 0,
      fuel: [FULL, FULL, FULL, FULL, FULL, FULL, 0, 0],
      mode: o.mode ?? 0,
      display: o.display ?? 8,
      paceCar: false,
      asleep: false,
      bootloader: !!o.bootloader,
      stalledUntil: 0,
      lastInput: 0,
      laneTiming: 0,
      rankBest: false,
      // (the CU's own lap count and ranking, per address 1-8)
      cu: new Map<number, { laps: number; best: number; prev: number; last: number; rank: number; sent: number }>(),
      // (state 7 and the Code key) the level being set and the CODE repetitions; the levels the keys last stored; car 1's tank (word 2 value)
      level: { kind: 'speed' as SF.CarreraSetting, k: 9 },
      stored: { speed: 9, brake: 9 } as Record<string, number>,
      tankValue: [8, 8, 8, 8, 8, 8],
      code: { reps: 1, target: 0 },
      coded: [] as { address: number; reps: number }[],
      saves: 0,
      log: [] as LogEntry[],
      violations: [] as LogEntry[],
      words: [] as { word: number; address: number; value: number; repeat: number; own?: boolean }[],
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
    const PHASE: Partial<Record<Sm, number>> = { armed: 1, out: 7, fs8: 8, fs9: 9, short10: 10, short11: 11 };
    const phaseOf = (sm: Sm) => PHASE[sm] ?? 0;
    let lights = 0; // (the lights of the count: 1-5 = phase 2-6)
    const startPhase = () => (st.sm === 'count' ? 1 + lights : phaseOf(st.sm));
    // cars stand while armed, counting, after a false start, during the Code sequence and the short circuit [FW §3]
    const held = () => ['armed', 'count', 'fs8', 'fs9', 'code', 'short10', 'short11'].includes(st.sm);
    const cuFuel = () => !!(st.mode & 4) && !!(st.mode & 3);
    const readyCheck = () => cuFuel() && (!st.hostSeen || st.hostFuelOk);

    // ---- the allow-list, as the CU would see it: what Timing may send ----
    function allowed(cmd: string) {
      if (cmd === '0' || cmd === '?' || cmd === 'I') return true;
      if (/^T[1235678]$/.test(cmd.slice(0, 2)) && cmd.length === 3) return P.checksum(cmd[1]!) === cmd[2];
      if (cmd[0] === '=' && cmd.length === 4) return /^=[0-3]0$/.test(cmd.slice(0, 3)) && P.checksum(cmd.slice(1, 3)) === cmd[3];
      if (cmd[0] === 'C')
        return cmd.length === 14 && /^C([0-?P][01]){6}[0-?]$/.test(cmd) && P.checksum(cmd.slice(1, -1)) === cmd[cmd.length - 1];
      const v = (i: number) => cmd.charCodeAt(i) & 15;
      try {
        if (cmd[0] === ':' && cmd.length === 4) return P.encode({ cmd: 'mask', mask: v(1) | (v(2) << 4) }) === cmd;
        if (cmd[0] === 'J' && cmd.length === 6 && v(4) === 1) {
          const b = v(1) | (v(2) << 4);
          return P.encode({ cmd: 'word', word: (b & 31) as 6, address: b >> 5, value: v(3) }) === cmd;
        }
        // car programming (the Garage, the slow-downs): words 0/1/2, cars 0-5, repeat 2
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

    // ---- the CU's own lap count and ranking (C12, C13) [FW §7.2] ----
    function rankStep(address: number, at: number) {
      let c = st.cu.get(address);
      if (!c) st.cu.set(address, (c = { laps: -1, best: Infinity, prev: 0, last: 0, rank: 8, sent: 8 }));
      if (c.laps < 0) {
        c.laps = 0;
        c.prev = at;
      } else {
        if (at - c.last < 501) return;
        c.laps++;
        c.best = Math.min(c.best, at - c.prev);
        c.prev = at;
      }
      c.last = at;
      const n = st.display === 6 ? 6 : 8,
        seen = [...st.cu.entries()].filter(([a, x]) => a <= n && x.laps >= 0);
      const ahead = (x: typeof c, y: typeof c) =>
        st.rankBest
          ? x.laps === 0
            ? y.laps === 0 && x.prev < y.prev
            : y.laps === 0 || x.best < y.best
          : x.laps > y.laps || (x.laps === y.laps && x.last <= y.last);
      for (const [a, x] of seen) {
        x.rank = 1 + seen.filter(([b, y]) => b !== a && ahead(y, x)).length;
        if (x.rank !== x.sent) {
          x.sent = x.rank;
          ownWord(6, a - 1, x.rank);
        }
      }
    }
    // a word the CU sends by itself (its tower words): on the rails like a host's, marked as its own
    function ownWord(w: number, address: number, value: number) {
      keep(st.words, { word: w, address, value, repeat: 1, own: true }, 'words');
      if (w === 6 && value >= 1 && value <= 8) st.tower.positions[address + 1] = value;
    }

    // ---- events: the ring of 8 ----
    function event(address: number, sector: number) {
      const now = clock(),
        car = st.cars.find(c => c.address === address);
      // (C22) the lane timing mode: the two lap sensors report as cars 1 and 2, without reading the car
      if (st.laneTiming && sector === 1) address = address % 2 === 1 ? 1 : 2;
      const x: Crossing = { address, time: cuMs(), sector, at: now, masked: false, lost: false, debounced: false };
      keep(st.crossings, x, 'crossings');
      // (V339 ignores a second event of a car within 501 ms, older firmware within 101 ms)
      const debounce = info().firmware >= 339 ? 501 : 101;
      if (car && now - car.last < debounce && !st.laneTiming) {
        x.debounced = true;
        return;
      }
      if (car) car.last = now;
      if ((st.mask >> (address - 1)) & 1) {
        x.masked = true;
        return;
      }
      // (C15) an empty tank: the crossing is dropped (no ring record) until the car refuels, unless the lap-counter bit is set [FW §7.2]
      if (address <= 6 && cuFuel() && st.fuel[address - 1] === 0 && !(st.mode & 8)) {
        x.masked = true;
        x.empty = true;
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
      if (sector === 1 && !st.laneTiming) rankStep(address, x.time);
    }
    function status() {
      const shown = cuFuel() ? st.fuel.map((f, i) => (i < 6 ? f : 0)) : [0, 0, 0, 0, 0, 0, 0, 0];
      return P.cuStatus({
        fuel: shown,
        start: startPhase(),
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

    // ---- the state machine, one step every 75 ms [FW §2, §3] ----
    function refuel() {
      for (let i = 0; i < 6; i++) st.fuel[i] = FULL;
    }
    function clearTower() {
      st.tower = { positions: {}, lap: null, finished: [] };
      st.lapHigh = 0;
    }
    function arm() {
      st.sm = 'armed';
      st.mask = 0xff; // (every crossing ignored, the host's mask lost)
      if (!st.hostSeen) {
        resetClock();
        st.cu.clear();
        st.ring = [];
        clearTower();
      }
      if (readyCheck()) refuel();
    }
    function enterSave() {
      st.sm = 'save';
      st.until = clock() + SAVE_MS;
      st.paceCar = false;
      st.saves++;
      st.throttle.fill(0);
    }
    function takeKey() {
      const k = st.key;
      st.key = 0;
      return k;
    }
    function step() {
      const now = clock();
      switch (st.sm) {
        case 'idle': {
          const k = takeKey();
          if (k === 1) st.paceCar = true;
          if (k === 1) st.sm = 'pace';
          else if (k === 2) arm();
          else if ((k === 5 || k === 6 || k === 7) && info().keys) {
            const kind = (['speed', 'brake', 'tank'] as SF.CarreraSetting[])[k - 5]!;
            st.level = { kind, k: kind === 'tank' ? Math.max(0, Math.min(9, st.tankValue[0]! - 2)) : st.stored[kind]! };
            st.sm = 'level';
          } else if (k === 8) {
            st.sm = 'code';
            st.code = { reps: 1, target: 0 };
          }
          return;
        }
        case 'pace':
          if (takeKey() === 1) {
            st.paceCar = false;
            st.sm = 'idle';
          } // (START is not read while the pace car is out: it is consumed and lost)
          return;
        case 'armed': {
          const k = takeKey();
          if (k === 2) {
            st.sm = 'count';
            lights = 1;
            st.falseStarter = 0;
            st.until = now + LIGHT_MS;
          } else if (k === 1) {
            st.mask = 0;
            st.sm = 'idle';
          }
          return;
        }
        case 'count': {
          const fs = st.throttle.findIndex(
            (t, i) => t > 0 || (st.host[i]!.value !== null && now < st.host[i]!.until && st.host[i]!.value! > 0)
          );
          if (fs >= 0) {
            st.falseStarter = fs + 1;
            st.sm = 'fs8';
            st.until = now + FALSE_MS;
            return;
          }
          if (now < st.until) return;
          st.until = now + LIGHT_MS;
          if (lights < 5) lights++;
          else {
            st.sm = 'out'; // (lights out: timing on, the cars released)
            st.mask = 0;
            st.hostFuelOk = false;
          }
          return;
        }
        case 'out':
          if (now >= st.until) st.sm = 'idle';
          return;
        case 'fs8':
          if (now >= st.until) {
            st.sm = 'fs9';
            st.throttle.fill(0);
          }
          return;
        case 'fs9':
          if (takeKey() === 2) {
            st.sm = 'armed'; // (armed again; the mask is still 0xFF)
            if (readyCheck()) refuel();
          }
          return;
        case 'save':
          if (now >= st.until) st.sm = 'idle';
          return;
        case 'short10':
          if (now >= st.until) {
            st.sm = 'short11';
            st.until = now + 700;
          }
          return;
        case 'short11':
          if (now >= st.until) st.sm = 'idle';
          return;
        case 'level': {
          const k = takeKey(),
            L = st.level;
          if (k === 5 + ['speed', 'brake', 'tank'].indexOf(L.kind)) L.k = (L.k + 1) % 10;
          else if (k === 1) st.sm = 'idle';
          else if (k === 2) {
            // START writes the level to all six addresses (each twice), then the save [FW §5.2]
            const value = P.valueOfLevel(L.k + 1, L.kind);
            if (L.kind === 'tank') st.tankValue.fill(value);
            else st.stored[L.kind] = L.k;
            for (let a = 0; a < 6; a++) {
              keep(st.words, { word: P.PROGRAM_WORDS[L.kind], address: a, value, repeat: 2, own: true }, 'words');
              st.programmed[a + 1] = { ...(st.programmed[a + 1] || {}), [L.kind]: value };
            }
            enterSave();
          }
          return;
        }
        case 'code': {
          const k = takeKey();
          if (st.code.target) {
            if (now >= st.until) {
              st.coded.push({ address: st.code.target, reps: st.code.reps });
              st.sm = 'idle';
            }
            return;
          }
          if (k === 1) st.sm = 'idle';
          else if (k === 8) st.code.reps = (st.code.reps % 3) + 1;
          return;
        }
      }
    }

    // ---- the commands ----
    function execute(letter: string, params: string) {
      const cmd = letter + params;
      const checksumOk = params.length < 2 || P.checksum(params.slice(0, -1)) === params[params.length - 1];
      record({ at: clock(), text: cmd, allowed: allowed(cmd), checksumOk });
      st.hostSeen = true; // (any frame from a host, for good [FW §0.3 host_seen])
      apply(letter, params);
    }
    // (the firmware reads the parameters without checking the checksum)
    function apply(letter: string, params: string) {
      const v = (i: number) => params.charCodeAt(i) & 15;
      if (letter === 'T') {
        st.lastInput = clock();
        if (!info().keys) return; // (3.30 and older: no virtual keys)
        st.key = v(0); // (one pending key: a later T replaces it)
      } else if (letter === ':') st.mask = v(0) | (v(1) << 4);
      else if (letter === '=') {
        const b = v(0);
        if (b & 9) {
          // (the unread crossings are emptied with the ring [FW §6.3]: marked, so a check can tell them from lost ones)
          for (const e of st.ring) {
            const c = st.crossings.find(x => x.address === e.address && x.time === e.time && x.sector === e.sector && !x.lost);
            if (c) c.cleared = true;
          }
          resetClock();
          st.ring = [];
          st.cu.clear();
        }
        st.rankBest = !!(b & 2);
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
    // a J word on the rails: the cars and the position tower take it (Heß S2)
    function word(w: number, address: number, value: number, repeat: number) {
      keep(st.words, { word: w, address, value, repeat }, 'words');
      const car = address + 1;
      if (P.forcesSave(w, address)) enterSave(); // (aborts a start, the pace car goes in [FW §5.4])
      if (w <= 2 && address <= 5) {
        // car programming: the car keeps it in its chip. From 3.36 the tank of cars 5/6 is not set
        const setting = (['speed', 'brake', 'tank'] as SF.CarreraSetting[])[w]!;
        st.paceCar = false;
        if (setting === 'tank') st.tankValue[address] = value < 2 ? 8 : value;
        if (setting === 'tank' && !P.tankWorks(address, info())) {
          st.ignored.push({ address: car, setting, value });
          return;
        }
        st.programmed[car] = { ...(st.programmed[car] || {}), [setting]: value };
      } else if (w === 6 && value === 9 && address === 0) {
        clearTower();
        st.hostFuelOk = true; // (J6091: the CU refills the tanks at the next arming [FW §5.4 item 4])
      } else if (w === 6 && value >= 1 && value <= 8) st.tower.positions[car] = value;
      else if (w === 7 && value === 1 && !st.tower.finished.includes(car)) st.tower.finished.push(car);
      else if (w === 17 && address === 7) st.lapHigh = value;
      else if (w === 18 && address === 7)
        st.tower.lap = st.lapHigh * 16 + value; // (the low nibble shows it)
      else if (w === 21 && address === 7) st.laneTiming = value;
    }
    // serial: '"' + letter; the CU echoes the letter at once. ?, 0 and I are answered at once; J, T, :, =, C take their parameters up to
    // '$', which the CU answers with '$'. An unknown letter gets '#' (no '$')
    let phase: 'idle' | 'letter' | 'params' = 'idle',
      letter = '',
      params = '';
    const answering = () => st.running && !st.asleep && !st.bootloader && clock() >= st.stalledUntil;
    function serialByte(ch: string) {
      if (ch === '"') {
        phase = 'letter';
        return;
      }
      if (phase === 'letter') {
        letter = ch;
        params = '';
        if (ch === '?' || ch === '0' || ch === 'I') {
          execute(ch, '');
          send(ch === '?' ? pollReply() + '$' : ch === 'I' ? 'II9$' : P.cuVersion(version) + '$');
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
      } else if (l === 'I') {
        execute('I', '');
        send('I9$');
      } else if (l && ('JT:='.includes(l) || (l === 'C' && info().throttle))) {
        execute(l, cmd.slice(1));
        send(l);
      } else {
        record({ at: clock(), text: cmd, allowed: false, checksumOk: false });
        send('#');
      }
    }
    function write(bytes: Uint8Array | string) {
      if (!answering()) return; // (asleep, stalled or in its update mode: the bytes are lost)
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
    // a driver touches the throttle during the countdown: the lowest such address is the false starter (C20)
    function falseStart(address = 1) {
      if (st.sm !== 'count') return false;
      st.throttle[Math.max(1, Math.min(6, address)) - 1] = 1;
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
      if (now - st.nextStep > 60000) st.nextStep = now;
      while (now >= st.nextStep) {
        step();
        st.nextStep += STEP_MS;
      }
      const checks = o.checkLanes === true ? 2 : Math.max(0, Math.min(2, Math.floor(Number(o.checkLanes) || 0))),
        sectors = [...Array.from({ length: checks }, (_, k) => k + 2), 1];
      for (const c of st.cars) {
        // (phase 7) a driver address under host throttle drives at that throttle (held: it stands); after the frame ran out its controller drives
        const host = c.address <= 6 ? st.host[c.address - 1] : null,
          hostOn = !!host && host.value !== null && now < host.until,
          empty = c.address <= 6 && cuFuel() && st.fuel[c.address - 1] === 0;
        let lapMs = hostOn ? (host!.value ? levelLapMs(host!.value, o.levelMs) : 0) : c.lapMs;
        if (empty && lapMs) lapMs = Math.round((lapMs * 15) / 10); // (C15: throttle capped at 10 of 15)
        const drives = !held() && (c.address !== 8 || st.paceCar) && (hostOn ? lapMs > 0 : c.address > 6 || c.controller !== false);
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
        const sector = sectors[c.leg % sectors.length]!;
        c.leg++;
        event(c.address, sector);
        if (sector === 1 && cuFuel() && c.address <= 6) st.fuel[c.address - 1] = Math.max(0, st.fuel[c.address - 1]! - (o.fuelPerLap ?? 1));
        c.next = now + legMs();
      }
      // (refuelling in the pit lane: a point every half second, while the car stands with its lane button pressed: its driver, or under host throttle
      // the frame, which the CU reads instead of the controller [FW §4.2, §4.3b])
      const button = (c: Car) => {
        const h = st.host[c.address - 1];
        return !h || h.value === null || now >= h.until || (h.value === 0 && h.lane);
      };
      for (const c of st.cars)
        if (c.pitUntil && cuFuel() && c.address <= 6 && now >= c.refuelAt && button(c)) {
          st.fuel[c.address - 1] = Math.min(FULL, st.fuel[c.address - 1]! + 1);
          c.refuelAt = now + 500;
        }
    }
    // power on: clock 0, lights off, ring empty, no host seen
    function start() {
      st.running = true;
      st.asleep = false;
      st.stalledUntil = 0;
      st.sm = 'idle';
      st.key = 0;
      st.hostSeen = false;
      st.hostFuelOk = false;
      st.mask = 0;
      st.pitMask = 0;
      st.laneTiming = 0;
      st.ring = [];
      st.cu.clear();
      st.lastInput = clock();
      st.nextStep = clock();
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
      // a key pressed on the CU itself (1 PACE/ESC, 2 START, 5 SPEED, 6 BRAKE, 7 FUEL, 8 CODE): read at once by the state machine (a person's
      // press is an edge the next step reads), not logged as sent by Timing
      press(key: number) {
        st.lastInput = clock();
        st.key = key;
        step();
      },
      // (C16, C18) a driver's lane button: on the armed grid it lowers that car's starting fuel by 2 (14, 12 … 2, 14); in the Code sequence
      // it is the address the car takes
      lane(address: number) {
        if (address < 1 || address > 6) return false;
        if (st.sm === 'armed' && readyCheck()) {
          const f = st.fuel[address - 1]!;
          st.fuel[address - 1] = f <= 2 ? FULL : f - 2;
          return true;
        }
        if (st.sm === 'code' && !st.code.target) {
          st.code.target = address;
          st.until = clock() + 1500 + st.code.reps * 830; // (press-release twice, the power cut, then the repetitions [FW §5.3])
          return true;
        }
        return false;
      },
      // a driver's throttle (0-15) on the controller of a driver address: in the countdown it is a false start
      throttle(address: number, value: number) {
        if (address >= 1 && address <= 6) st.throttle[address - 1] = Math.max(0, Math.min(15, value));
      },
      // (C9, hardware 8) a short circuit: the rails off (phase 10), then the cars held (11), then back to idle
      short() {
        st.sm = 'short10';
        st.until = clock() + 3000;
      },
      // the fuel (0-14) of a driver address, as if driven to it (a check's shortcut)
      setFuel(address: number, fuel: number) {
        if (address >= 1 && address <= 6) st.fuel[address - 1] = Math.max(0, Math.min(FULL, Math.round(fuel)));
      },
      // (C24) the CU stuck in its update mode (true) or back to its firmware
      setBootloader(on: boolean) {
        st.bootloader = on;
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
      // (Carrera "On the track") the cars on the track now, as a person puts a car on the track or takes it off (the ghost car stays)
      setCars(cars: SF.CarreraSimCar[]) {
        const ghost = st.cars.filter(c => c.address === 7);
        st.cars = [
          ...cars.filter(c => c.address !== 7).map(c => ({ ...c, next: null, leg: 0, pitUntil: 0, refuelAt: 0, last: -1e9 }) as Car),
          ...ghost
        ];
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
          start: startPhase(),
          sm: st.sm,
          key: st.key,
          hostSeen: st.hostSeen,
          hostFuelOk: st.hostFuelOk,
          falseStarter: st.falseStarter,
          // (C20) the lamp (1-5) that blinks in phase 9 for the false starter, else 0
          lamp: st.sm === 'fs9' && st.falseStarter ? P.FALSE_START_LAMP[st.falseStarter - 1]! : 0,
          saves: st.saves,
          laneTiming: st.laneTiming,
          rankBest: st.rankBest,
          coded: st.coded.slice(),
          level: { ...st.level },
          tankValue: st.tankValue.slice(),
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
