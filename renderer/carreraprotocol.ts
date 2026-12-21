// The Carrera Digital 124/132 Control Unit (CU 30352) PC protocol (phase 0 of the Carrera plan): no I/O, only text in and out.
// Sources: Carrera_PC_Protocol.md (Heß/slotbaer, carreralib, the reconstructed firmware) and research/notes/thirdparty_sources.md.
// - encode(): the commands Timing may send, from an allow-list only (version, poll, the PC keys, ignore mask, clock reset with its ranking
//   bit, the display words 6/7/17/18, word 21 (the lane timing mode of the sensor test), car programming: words 0/1/2 for the cars 0-5,
//   repeat 2, as its own command 'program' (the Garage, and the opt-in slow-downs of a race, C21), C (host throttle) and I (the presence
//   probe of the firmware check). Firmware update (G, E, F), the other words and B cannot be built here.
//   [FW] below is the firmware study firmware/hw8/docs/v339-logic.md (flatout), read from the byte-exact reconstruction of CU firmware 3.39
// - the framers: serial (a frame ends at '$' or '#') and Bluetooth (one notification is one frame, repaired: AppConnect leaves out
//   the command letter of data replies)
// - decode(): version, timer, status, ack, unknown ('#') or invalid (bad length, checksum or value: drop it and count it)
// - EventTracker: duplicates, clock epochs, laps and sector times from the CU clock, pit edges, the start light, fuel and mode
const CarreraProtocolLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  // ---- the encoding: one character per nibble (0x30 + n), a byte low nibble first, a uint32 most significant byte first ----
  const nib = (n: number) => String.fromCharCode(0x30 | (n & 15));
  const byte = (b: number) => nib(b) + nib(b >> 4);
  const U32_ORDER = [24, 28, 16, 20, 8, 12, 0, 4];
  const uint32 = (v: number) => U32_ORDER.map(s => nib(Math.floor(v / 2 ** s))).join('');
  const isNibbles = (s: string) => /^[0-?]*$/.test(s);
  const val = (s: string, i: number) => s.charCodeAt(i) & 15;
  const readByte = (s: string, i: number) => val(s, i) | (val(s, i + 1) << 4);
  function readUint32(s: string, i: number) {
    let v = 0;
    for (let k = 0; k < 4; k++) v = v * 256 + readByte(s, i + 2 * k);
    return v;
  }
  // the checksum of the characters after the command letter (carreralib, Heß; OpenLap and RaceHubOS wrongly add the letter)
  function checksum(data: string) {
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data.charCodeAt(i);
    return nib(sum);
  }
  const text = (s: string) => Uint8Array.from(Array.from(s, c => c.charCodeAt(0) & 255));
  const toText = (b: ArrayLike<number>) => Array.from(b, c => String.fromCharCode(c)).join('');
  const int = (n: unknown, lo: number, hi: number) => typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi;

  // ---- the commands (the allow-list) ----
  // the programming words of a car (protocol 4.1; Heß S2, carreralib setspeed/setbrake/setfuel)
  const PROGRAM_WORDS: Record<SF.CarreraSetting, number> = { speed: 0, brake: 1, tank: 2 };
  // (C10) the 10 levels the Control Unit shows (its LEDs) as the 0-15 of a programming word, from the firmware's own tables [FW §5.1, §5.2]:
  // SPEED level k (0-9) writes {1,2,3,5,6,7,9,11,13,15}[k], BRAKE k + 6 (6-15), FUEL k + 2 (2-11). Level n of 10 is k = n - 1. A tank value
  // below 2 is the CU's 8 (level 7) [FW §5.4]. OpenLap's tuning page agrees for speed and brake
  const SPEED_VALUES = [1, 2, 3, 5, 6, 7, 9, 11, 13, 15];
  const clampLevel = (level: number) => Math.min(10, Math.max(1, Math.round(Number(level) || 1)));
  const valueOfLevel = (level: number, setting: SF.CarreraSetting = 'speed') => {
    const k = clampLevel(level) - 1;
    return setting === 'brake' ? k + 6 : setting === 'tank' ? k + 2 : SPEED_VALUES[k]!;
  };
  // the level a value is on the CU's display: the nearest level (exact: the value is one the keys write)
  function levelInfo(value: number, setting: SF.CarreraSetting = 'speed'): { level: number; exact: boolean } {
    const v = Math.min(15, Math.max(0, Math.round(Number(value) || 0)));
    if (setting === 'tank' && v < 2) return { level: 7, exact: true }; // (the CU reads a tank of 0 or 1 as 8 [FW §5.4])
    let best = 1,
      gap = Infinity;
    for (let n = 1; n <= 10; n++) {
      const d = Math.abs(valueOfLevel(n, setting) - v);
      if (d < gap) {
        gap = d;
        best = n;
      }
    }
    return { level: best, exact: gap === 0 };
  }
  const levelOfValue = (value: number, setting: SF.CarreraSetting = 'speed') => levelInfo(value, setting).level;
  // the tank of the cars 5 and 6 (addresses 4/5, 0-based): J word 2 does set the CU's capacity and reaches the car, but the CU does not save
  // it (only words to addresses 0-3 force the save) [FW §5.4 item 3]; SmartRace and OpenLap saw it as "cannot be programmed" from 3.36. The
  // FUEL key (C17) sets every tank. Kept as before until race-night test C23 says whether the car keeps the J word
  const tankWorks = (address: number, vi: SF.CarreraVersionInfo | null | undefined) =>
    !(address >= 4 && address <= 5 && (!vi || vi.hardware !== 5 || vi.firmware >= 336));
  // (EEPROM saves) J words 0, 1 and 3 to addresses 0-5 and word 2 to addresses 0-3 send the CU into its save state from any state: 1.5 s of
  // chase light that aborts a start sequence, takes the pace car in and ignores the keys [FW §2 "Transitions", §5.4 item 3]
  const forcesSave = (word: number, address: number) =>
    address >= 0 && address <= 5 && (word === 0 || word === 1 || word === 3 || (word === 2 && address <= 3));
  const SAVE_MS = 1600; // (20 steps of 75 ms, and the wait for the keys to be released)
  // the keys of the CU's state machine [FW §2]: 1 PACE/ESC, 2 START, 3 none (it only keeps the CU awake, C19), 5 SPEED, 6 BRAKE, 7 FUEL, 8 CODE.
  // One pending key, read at the next 75 ms step of a state that reads keys: two presses must be at least KEY_GAP_MS apart (C7)
  const KEY_GAP_MS = 250;
  // (C20) the lamp that blinks for the false starter in phase 9 [FW §3.5]: car 1 L1, 2 L2, 3 L4, 4 L5, 5 and 6 L3
  const FALSE_START_LAMP = [1, 2, 4, 5, 3, 3];
  // the leader's lap on the tower: word 17 the high nibble, then 18 the low one, which makes the tower show it (Heß S2). Two nibbles: 0-255;
  // the tower shows up to 250 [?] (299 says its manual), so the count goes round after 249 as carreralib and RaceLab do
  const lapWords = (lap: number): SF.CarreraCommand[] => {
    const v = Math.max(0, Math.floor(lap)) % 250;
    return [
      { cmd: 'word', word: 17, address: 7, value: v >> 4 },
      { cmd: 'word', word: 18, address: 7, value: v & 15 }
    ];
  };
  const refuse = (why: string): never => {
    throw new Error('Carrera command not allowed: ' + why);
  };
  // the command as the CU reads it, without the serial framing, e.g. 'T22'. Anything outside the allow-list throws
  function encode(c: SF.CarreraCommand): string {
    const o = (c || {}) as Record<string, unknown>;
    switch (o.cmd) {
      case 'version':
        return '0';
      case 'poll':
        return '?';
      case 'press': {
        // 1 = PACE CAR / ESC, 2 = START / ENTER, 3 = no key (every state ignores it; it restarts the CU's power-off timer, C19).
        // SPEED, BRAKE, FUEL and CODE change the cars: their own command, 'cukey'
        if (o.key !== 1 && o.key !== 2 && o.key !== 3) return refuse('key ' + String(o.key));
        const d = nib(o.key);
        return 'T' + d + checksum(d);
      }
      case 'cukey': {
        // (C17, C18) 5 SPEED, 6 BRAKE, 7 FUEL, 8 CODE: the CU's own programming and coding keys. Sent only by the Garage's key path and the
        // Code a car steps, never by a race
        if (o.key !== 5 && o.key !== 6 && o.key !== 7 && o.key !== 8) return refuse('key ' + String(o.key));
        const d = nib(o.key);
        return 'T' + d + checksum(d);
      }
      case 'mask': {
        if (!int(o.mask, 0, 255)) return refuse('mask ' + String(o.mask));
        const d = byte(o.mask as number);
        return ':' + d + checksum(d);
      }
      case 'reset': {
        // = v: bit 0 resets the clock, the laps and the ranks and empties the 8-crossing ring; bit 1 = the CU ranks by best lap (0: race)
        // [FW §6.2 '=']. { cmd: 'reset' } is '=101' as ever; clear: false changes only the ranking (C12)
        const v = (o.clear === false ? 0 : 1) | (o.best ? 2 : 0);
        const d = nib(v) + '0';
        return '=' + d + checksum(d);
      }
      case 'probe':
        // I: the CU answers II9$ [FW §6.5]: is anything there (C24)
        return 'I';
      case 'word': {
        const w = o.word,
          a = o.address,
          v = o.value;
        if (!int(a, 0, 7) || !int(v, 0, 15)) return refuse(`word ${String(w)} address ${String(a)} value ${String(v)}`);
        // 6: car in position 1-8, or 6/0/9 clears the tower (and lets the CU refill the tanks at the next arming, C14); 7: finished (value 1);
        // 17/18: the leader's lap, high/low nibble, at address 7; 21 at address 7: the lane timing mode, 1 on, 0 off (C22, the sensor test)
        const ok =
          (w === 6 && (int(v, 1, 8) || (v === 9 && a === 0))) ||
          (w === 7 && v === 1) ||
          ((w === 17 || w === 18) && a === 7) ||
          (w === 21 && a === 7 && (v === 0 || v === 1));
        if (!ok) return refuse(`word ${String(w)} address ${String(a)} value ${String(v)}`);
        const d = byte((w as number) | ((a as number) << 5)) + nib(v as number) + nib(1);
        return 'J' + d + checksum(d);
      }
      case 'program': {
        // car programming (protocol 4.1): word 0 speed, 1 brake, 2 tank, a driver car 0-5, value 0-15, sent twice on the rails (repeat 2,
        // as carreralib and OpenLap do). It changes the car's chip for good, and the CU saves for 1.5 s (forcesSave): the Garage, and in a race
        // only the opt-in slow-downs (C21), never during the start lights (carreralink.ts refuses it then)
        const w = PROGRAM_WORDS[o.setting as SF.CarreraSetting],
          a = o.address,
          v = o.value;
        if (w === undefined || !int(a, 0, 5) || !int(v, 0, 15))
          return refuse(`program ${String(o.setting)} address ${String(a)} value ${String(v)}`);
        const d = byte(w | ((a as number) << 5)) + nib(v as number) + nib(2);
        return 'J' + d + checksum(d);
      }
      case 'throttle': {
        // (phase 7, impact study §13.5) C: host throttle for the six driver addresses (firmware 3.38/3.39). Per address a throttle character
        // ('0' = its controller drives, 'P' = held at 0, '1'-'?' = 1-15) and a lane character ('1' = lane-change press). Sent only by the
        // smart ghost (carrerarace.ts), every 250 ms while it drives: a frame lasts about 750 ms, then the address is its controller's again
        const slots = o.slots,
          lane = o.lane;
        if (!Array.isArray(slots) || slots.length !== 6) return refuse('throttle slots');
        if (lane !== undefined && (!Array.isArray(lane) || lane.length !== 6)) return refuse('throttle lanes');
        const d = slots
          .map((v: unknown, k: number) => {
            if (v !== null && !int(v, 0, 15)) return refuse('throttle ' + String(v));
            return (v === null ? '0' : v === 0 ? 'P' : nib(v as number)) + (lane && lane[k] ? '1' : '0');
          })
          .join('');
        return 'C' + d + checksum(d);
      }
      default:
        return refuse(String(o.cmd));
    }
  }
  // the bytes on the link: serial '"' + command + '$'; Bluetooth the bare command in one write
  const frame = (c: SF.CarreraCommand, transport: SF.CarreraTransport = 'serial') =>
    text(transport === 'ble' ? encode(c) : '"' + encode(c) + '$');

  // ---- what a CU sends (for the fakes and the tests) ----
  const cuVersion = (v: string) => '0' + v + checksum(v);
  function cuTimer(address: number, time: number, sector: number) {
    const d = nib(address) + uint32(time >>> 0) + nib(sector);
    return '?' + d + checksum(d);
  }
  function cuStatus(s: { fuel: number[]; start: number; mode: number; pitMask: number; display: number; extra?: number | null }) {
    const fuel = Array.from({ length: 8 }, (_, i) => nib(s.fuel[i] || 0)).join('');
    const d =
      ':' +
      fuel +
      nib(s.start) +
      nib(s.mode) +
      byte(s.pitMask) +
      nib(s.display) +
      (s.extra === undefined || s.extra === null ? '' : byte(s.extra));
    return '?' + d + checksum(d);
  }

  // ---- decoding one frame (the '$' may be left on) ----
  const ACKS = 'JT=:C';
  const bad = (raw: string, reason: string): SF.CarreraFrame => ({ kind: 'invalid', raw, reason });
  function decode(frameText: string): SF.CarreraFrame {
    const raw = String(frameText);
    const s = raw.endsWith('$') ? raw.slice(0, -1) : raw;
    if (!s) return bad(raw, 'empty');
    if (s === '#') return { kind: 'unknown', raw };
    if (s.length === 1 && ACKS.includes(s)) return { kind: 'ack', raw, command: s };
    if (s === 'II9' || s === 'I9') return { kind: 'ident', raw };
    const sumOk = () => checksum(s.slice(1, -1)) === s[s.length - 1];
    if (s[0] === '0') {
      if (s.length !== 6) return bad(raw, 'length');
      if (!isNibbles(s)) return bad(raw, 'characters');
      if (!sumOk()) return bad(raw, 'checksum');
      const version = s.slice(1, 5);
      return { kind: 'version', raw, version, hardware: val(s, 1), firmware: Number(version.slice(1)) };
    }
    if (s[0] !== '?' || s.length < 2) return bad(raw, 'unrecognised');
    if (s[1] === ':') {
      // the status: 16 characters, or 18 on newer firmware (two extra characters, meaning unknown). Chosen by length
      if (s.length !== 16 && s.length !== 18) return bad(raw, 'length');
      if (!isNibbles(s.slice(1))) return bad(raw, 'characters');
      if (!sumOk()) return bad(raw, 'checksum');
      // (C9) 10 and 11 are hardware 8's short-circuit protection (rails off, then the cars held, about 7.5 s): not a broken frame
      const start = val(s, 10);
      if (start > 11) return bad(raw, 'start light');
      return {
        kind: 'status',
        raw,
        fuel: Array.from({ length: 8 }, (_, i) => val(s, 2 + i)),
        start,
        mode: val(s, 11),
        pitMask: readByte(s, 12),
        display: val(s, 14),
        extra: s.length === 18 ? readByte(s, 15) : null
      };
    }
    if (s.length !== 12) return bad(raw, 'length');
    if (!isNibbles(s.slice(1))) return bad(raw, 'characters');
    if (!sumOk()) return bad(raw, 'checksum');
    const address = val(s, 1),
      sector = val(s, 10);
    if (address < 1 || address > 8) return bad(raw, 'address');
    if (sector < 1 || sector > 3) return bad(raw, 'sector');
    return { kind: 'timer', raw, address, time: readUint32(s, 2), sector };
  }

  // what a version allows (protocol section 10). Hardware 8 is unverified: keys assumed, no J words
  function versionInfo(version: string): SF.CarreraVersionInfo {
    const hardware = Number(version[0]),
      firmware = Number(version.slice(1));
    const hw5 = hardware === 5;
    return {
      version,
      hardware,
      firmware,
      keys: !hw5 || firmware >= 331,
      readOnly: hw5 && firmware < 331,
      duplicateBug: hw5 && firmware === 336,
      words: hw5,
      longStatus: !hw5 || firmware >= 337,
      throttle: hw5 && firmware >= 338 // (C: 3.38/3.39 only [FW, flatout]; hardware 8 unknown)
    };
  }
  // (C24) what a firmware lacks against 3.39, in words for the device page (protocol section 10; [FW] for 3.39)
  function missing(vi: SF.CarreraVersionInfo | null | undefined): string[] {
    if (!vi || vi.hardware !== 5) return [];
    const f = vi.firmware,
      out: string[] = [];
    if (f < 331) out.push('the PC keys (3.31): start lights and pace car from SlotForge');
    if (f < 337) out.push('the Check Lanes and the 18-character status (3.37)');
    if (f === 336) out.push('the repeat fix (3.37): 3.36 can send a crossing twice');
    if (f < 338) out.push('host throttle (3.38): holding cars, the smart ghost');
    if (f < 339) out.push('the 501 ms crossing filter (3.39)');
    return out;
  }

  // ---- framers ----
  const MAX_FRAME = 24; // the longest frame is 18 characters and '$'
  const asText = (chunk: Uint8Array | string) => (typeof chunk === 'string' ? chunk : toText(chunk));
  // serial: a frame ends at '$' or at '#' (the unknown-command reply has no '$'). An echoed '"' is dropped
  class SerialFramer implements SF.CarreraFramer {
    declare transport: SF.CarreraTransport;
    declare dropped: number;
    declare buf: string;
    constructor() {
      this.transport = 'serial';
      this.dropped = 0;
      this.buf = '';
    }
    reset() {
      this.buf = '';
    }
    push(chunk: Uint8Array | string) {
      const out: string[] = [];
      for (const ch of asText(chunk)) {
        if (ch === '$') {
          if (this.buf) out.push(this.buf);
          this.buf = '';
        } else if (ch === '#') {
          if (this.buf) out.push(this.buf); // (cut short: it will not decode, and is counted)
          out.push('#');
          this.buf = '';
        } else if (ch === '"') {
          this.dropped++;
        } else {
          this.buf += ch;
          if (this.buf.length > MAX_FRAME) {
            this.dropped += this.buf.length;
            this.buf = '';
          }
        }
      }
      return out;
    }
    flush() {
      const b = this.buf;
      this.buf = '';
      return b ? [b] : [];
    }
  }
  // Bluetooth: data replies come without their letter and end in '$': a 5-character version gets its '0' back (Heß saw it with
  // the '0': both are read), anything else is a poll reply and gets '?'. A parameter command is answered by its bare letter. A
  // notification that neither ends in '$' nor is a bare letter is the first piece of a split one: it waits for the rest
  function repair(s: string) {
    if ((s.length === 1 && ACKS.includes(s)) || s[0] === '?') return s;
    if (s === 'I9' || s === 'II9') return 'II9'; // (the answer to the probe I)
    if (s[0] === '0' && s.length === 6) return s;
    if (s.length === 5) return '0' + s;
    return '?' + s;
  }
  class BleFramer implements SF.CarreraFramer {
    declare transport: SF.CarreraTransport;
    declare dropped: number;
    declare pending: string;
    constructor() {
      this.transport = 'ble';
      this.dropped = 0;
      this.pending = '';
    }
    reset() {
      this.pending = '';
    }
    push(chunk: Uint8Array | string) {
      const piece = asText(chunk);
      const out: string[] = [];
      if (!piece) return out;
      if (piece === '#' || (piece.length === 1 && ACKS.includes(piece))) {
        out.push(...this.flush(), piece);
        return out;
      }
      const t = this.pending + piece;
      this.pending = '';
      if (t.endsWith('$')) out.push(repair(t.slice(0, -1)));
      else if (t.length > MAX_FRAME) out.push(t);
      else this.pending = t;
      return out;
    }
    flush() {
      const p = this.pending;
      this.pending = '';
      return p ? [p] : [];
    }
  }
  const createFramer = (transport: SF.CarreraTransport): SF.CarreraFramer => (transport === 'ble' ? new BleFramer() : new SerialFramer());

  // ---- the event tracker ----
  const WRAP = 2 ** 32;
  type CarMemo = { lastFinish: { epoch: number; cuMs: number } | null; lastAny: { epoch: number; cuMs: number } | null; laps: number[] };
  // reads decoded frames in order and says what happened. The CU clock gives the lap times; a clock that goes back starts a new epoch,
  // and nothing is subtracted across epochs
  class EventTracker {
    declare opts: { reorderMs: number; suspectFactor: number; ringSize: number };
    declare epoch: number;
    declare maxRaw: number;
    declare wraps: number;
    declare cars: Map<number, CarMemo>;
    declare seen: string[];
    declare timersInRow: number;
    declare start: number | null;
    declare pitMask: number | null;
    declare fuel: number[] | null;
    declare modeKey: string;
    declare statusEpoch: number;
    declare resetMark: number | null;
    declare counts: {
      timers: number;
      statuses: number;
      duplicates: number;
      invalid: number;
      unknown: number;
      ringFull: number;
      outOfOrder: number;
    };
    constructor(o: { reorderMs?: number; suspectFactor?: number; ringSize?: number } = {}) {
      // reorderMs: a clock that goes back by no more than this is two events out of order, not a reset (crossings in one rail cycle).
      // suspectFactor: a lap this many times the car's usual one is flagged (a lost lap)
      this.opts = { reorderMs: o.reorderMs ?? 250, suspectFactor: o.suspectFactor ?? 1.8, ringSize: o.ringSize ?? 8 };
      this.reset();
    }
    reset() {
      this.epoch = 0;
      this.maxRaw = -1;
      this.wraps = 0;
      this.cars = new Map();
      this.seen = [];
      this.timersInRow = 0;
      this.start = null;
      this.pitMask = null;
      this.fuel = null;
      this.modeKey = '';
      this.statusEpoch = 0;
      this.resetMark = null;
      this.counts = { timers: 0, statuses: 0, duplicates: 0, invalid: 0, unknown: 0, ringFull: 0, outOfOrder: 0 };
    }
    // Timing sent '=101' and it was acknowledged: the clock is 0 now. The next clock decrease starts the epoch; if none comes
    // before the next status (the ring drained), the epoch starts there
    noteClockReset() {
      this.resetMark = this.epoch;
    }
    newEpoch(reason: 'clock' | 'start' | 'reset'): SF.CarreraEvent {
      this.epoch++;
      this.maxRaw = -1;
      this.wraps = 0;
      return { type: 'epoch', epoch: this.epoch, reason };
    }
    push(f: SF.CarreraFrame, hostMs = 0): SF.CarreraEvent[] {
      switch (f.kind) {
        case 'invalid':
          this.counts.invalid++;
          return [{ type: 'link-error', reason: f.reason, raw: f.raw }];
        case 'unknown':
          this.counts.unknown++;
          return [{ type: 'unknown-command' }];
        case 'ack':
        case 'ident':
          return [];
        case 'version':
          return [{ type: 'version', info: versionInfo(f.version) }];
        case 'timer':
          return this.timer(f.address, f.time, f.sector, hostMs);
        case 'status':
          return this.status(f);
      }
    }
    timer(address: number, time: number, sector: number, hostMs: number): SF.CarreraEvent[] {
      const ev: SF.CarreraEvent[] = [];
      this.counts.timers++;
      // 8 records in a row without a status: the ring was full when the poll caught up, so older events may be lost
      if (++this.timersInRow === this.opts.ringSize) {
        this.counts.ringFull++;
        ev.push({ type: 'ring-full', hostMs });
      }
      // the same (address, time, sensor) again: the V336 bug, or a repeat after a Bluetooth reconnect
      // (per clock epoch: after a clock reset, = while armed (C12), the same time can come again for a new crossing)
      const key = `${this.epoch}:${address}:${time}:${sector}`;
      if (this.seen.includes(key)) {
        this.counts.duplicates++;
        ev.push({ type: 'duplicate', address, time, sector });
        return ev;
      }
      this.seen.push(key);
      if (this.seen.length > 64) this.seen.shift();
      if (this.maxRaw >= 0 && time < this.maxRaw) {
        if (this.maxRaw > WRAP - 60000 && time < 60000) {
          this.wraps++; // (the 32-bit clock wrapped, after about 49.7 days)
          this.maxRaw = time;
        } else if (this.maxRaw - time > this.opts.reorderMs) ev.push(this.newEpoch('clock'));
        else {
          this.counts.outOfOrder++;
          ev.push({ type: 'out-of-order', address, time, sector });
        }
      }
      if (time > this.maxRaw) this.maxRaw = time;
      const cuMs = time + this.wraps * WRAP,
        epoch = this.epoch;
      let car = this.cars.get(address);
      if (!car) this.cars.set(address, (car = { lastFinish: null, lastAny: null, laps: [] }));
      let lapMs: number | null = null,
        splitMs: number | null = null,
        spansEpoch = false,
        suspect = false,
        usualMs: number | null = null;
      if (sector === 1) {
        const last = car.lastFinish;
        if (last && last.epoch === epoch && cuMs > last.cuMs) {
          lapMs = cuMs - last.cuMs;
          const usual = car.laps.length >= 2 ? car.laps.reduce((a, b) => a + b, 0) / car.laps.length : 0;
          suspect = usual > 0 && lapMs > usual * this.opts.suspectFactor;
          if (suspect) usualMs = Math.round(usual);
          if (!suspect) {
            car.laps.push(lapMs);
            if (car.laps.length > 5) car.laps.shift();
          }
        } else spansEpoch = !!last && last.epoch !== epoch;
        car.lastFinish = { epoch, cuMs };
      } else if (car.lastAny && car.lastAny.epoch === epoch && cuMs > car.lastAny.cuMs) splitMs = cuMs - car.lastAny.cuMs;
      car.lastAny = { epoch, cuMs };
      ev.push({
        type: 'crossing',
        address,
        car: address === 7 ? 'ghost' : address === 8 ? 'pace' : 'driver',
        sector,
        cuMs,
        epoch,
        hostMs,
        lapMs,
        splitMs,
        spansEpoch,
        suspect,
        ...(usualMs !== null ? { usualMs } : {})
      });
      return ev;
    }
    status(f: Extract<SF.CarreraFrame, { kind: 'status' }>): SF.CarreraEvent[] {
      const ev: SF.CarreraEvent[] = [];
      this.counts.statuses++;
      this.timersInRow = 0;
      const from = this.start,
        to = f.start;
      // the clock resets at start light 1 and after '=101'. A status comes only when the ring is empty, so if no clock decrease
      // started an epoch since the last status, the epoch starts here
      const reason =
        to === 1 && from !== null && from !== 1 && this.epoch === this.statusEpoch
          ? 'start'
          : this.resetMark !== null && this.epoch === this.resetMark
            ? 'reset'
            : null;
      if (from !== to) ev.push({ type: 'start-light', from, to });
      if (reason) ev.push(this.newEpoch(reason));
      this.resetMark = null;
      // (C8) GO is phase 7 (lights out): the cars get their power and the CU's timing starts there [FW §3.3, §3.4]; 7 → 0 is 1.05 s later.
      // A poll that missed 7 (2-6 straight to 0) still goes
      if (from !== null && from >= 2 && from <= 6 && (to === 7 || to === 0)) ev.push({ type: 'go' });
      if ((to === 8 || to === 9) && from !== 8 && from !== 9) ev.push({ type: 'false-start' });
      // (C9) hardware 8's short-circuit protection: 10 rails off, 11 the cars held, then back
      const short = (x: number | null) => x === 10 || x === 11;
      if (short(to) && !short(from)) ev.push({ type: 'short', on: true, phase: to });
      else if (short(from) && !short(to)) ev.push({ type: 'short', on: false, phase: to });
      this.start = to;
      if (this.pitMask !== null && this.pitMask !== f.pitMask) {
        for (let b = 0; b < 8; b++) {
          const was = (this.pitMask >> b) & 1,
            now = (f.pitMask >> b) & 1;
          if (was !== now) ev.push({ type: 'pit', address: b + 1, inPit: !!now });
        }
      }
      this.pitMask = f.pitMask;
      if (!this.fuel || this.fuel.some((v, i) => v !== f.fuel[i])) ev.push({ type: 'fuel', fuel: f.fuel.slice() });
      this.fuel = f.fuel.slice();
      const modeKey = f.mode + '/' + f.display;
      if (modeKey !== this.modeKey) {
        const m = f.mode;
        ev.push({
          type: 'mode',
          mode: m,
          fuelMode: !!(m & 1),
          realFuel: !!(m & 2),
          pitLane: !!(m & 4),
          lapCounter: !!(m & 8),
          display: f.display
        });
      }
      this.modeKey = modeKey;
      this.statusEpoch = this.epoch;
      return ev;
    }
    state() {
      return {
        epoch: this.epoch,
        start: this.start,
        pitMask: this.pitMask,
        fuel: this.fuel && this.fuel.slice(),
        counts: { ...this.counts }
      };
    }
  }

  const api = {
    nib,
    byte,
    uint32,
    readUint32,
    checksum,
    text,
    toText,
    encode,
    PROGRAM_WORDS,
    SPEED_VALUES,
    valueOfLevel,
    levelOfValue,
    levelInfo,
    tankWorks,
    forcesSave,
    SAVE_MS,
    KEY_GAP_MS,
    FALSE_START_LAMP,
    missing,
    lapWords,
    frame,
    decode,
    versionInfo,
    cuVersion,
    cuTimer,
    cuStatus,
    SerialFramer,
    BleFramer,
    createFramer,
    EventTracker,
    BLE: {
      name: 'Control_Unit',
      service: '39df7777-b1b4-b90b-57f1-7144ae4e4a6a',
      write: '39df8888-b1b4-b90b-57f1-7144ae4e4a6a',
      notify: '39df9999-b1b4-b90b-57f1-7144ae4e4a6a'
    },
    SERIAL: { baudRate: 19200, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' }
  };
  root.CarreraProtocol = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarreraProtocol: typeof CarreraProtocolLib;
