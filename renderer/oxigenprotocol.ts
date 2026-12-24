// The Slot.it oXigen PC <-> dongle protocol (..\Oxigen\oXigen_PC_Protocol.md; section numbers below are that document's). Pure: no I/O.
// encodeTx makes the PC's 11-byte frames, the Framer cuts the dongle's byte stream into 13-byte records (it never throws and never flushes),
// decodeRecord reads one, and a CarTracker turns the records of one car into events. Laps come from the lap total the car counts, never from
// counting records: a record repeats every ~300 ms, so duplicates change nothing, and a total that jumps is checked before it is believed.
const OxigenProtocolLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const TX_SIZE = 11,
    RECORD_SIZE = 13,
    MAX_ID = 0x27,
    TICKS_PER_SECOND = 99.25,
    OFFLINE_MS = 15000,
    POWER_KEEP = 240, // (O11) the records of a lap kept for its trigger trace: a lap of 80 s at three a second
    WRAP_V4 = 0x1000000, // the 24-bit race timer (cs): about 46.6 hours
    WRAP_V3 = 0x100000000;
  const STATE_BYTE: Record<SF.OxigenRaceState, number> = {
    stop: 0x01,
    run: 0x03,
    pause: 0x04,
    flag: 0x05,
    'flag-nolane': 0x15,
    free: 0x0f
  };
  const COMMANDS: Record<SF.OxigenCommandName, number> = { pitSpeed: 1, maxSpeed: 2, minSpeed: 3, rfPower: 4, brake: 5, minLap: 7 };
  const COMMAND_NAMES: Record<number, SF.OxigenCommandName> = {
    1: 'pitSpeed',
    2: 'maxSpeed',
    3: 'minSpeed',
    4: 'rfPower',
    5: 'brake',
    7: 'minLap'
  };
  // the yellow dongle's packet-size byte (13, 26, 39 or 52) before its records (section 6.1)
  const LENGTH_BYTES = [0x0d, 0x1a, 0x27, 0x34];
  const ACTIVENOT = Array.from('ACTIVENOT', c => c.charCodeAt(0));
  const isBytes = (value: unknown): value is ArrayLike<number> =>
    (ArrayBuffer.isView(value) && !(value instanceof DataView)) || Array.isArray(value);
  const byteOf = (value: unknown, what: string) => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n > 255) throw new RangeError(`${what} must be 0-255`);
    return n;
  };

  // ---- PC -> dongle ----
  const codeOf = (code: unknown) => {
    const n = typeof code === 'number' ? code : COMMANDS[code as SF.OxigenCommandName];
    if (!COMMAND_NAMES[n]) throw new RangeError('Unknown oXigen command ' + String(code));
    return n;
  };
  // byte 0's pit-lane bits (section 4): "not counted" sends both bits, which means the same under the v3 and v4 readings; "count at exit" is
  // bit 5 in the v4.04+ documents and bit 6 in v3 (not yet checked on hardware)
  const pitBits = (pit: SF.OxigenPitRule | undefined, layout: SF.OxigenLayout) =>
    pit === 'none' ? 0x60 : pit === 'exit' ? (layout === 'v3' ? 0x40 : 0x20) : 0;
  /** the 11-byte frame for a race state and up to two commands (one global, one for a car). Bytes 8-10 (the PC timer) stay zero (section 4). */
  function encodeTx(state: SF.OxigenTxState) {
    if (!state || !Object.prototype.hasOwnProperty.call(STATE_BYTE, state.race)) throw new RangeError('Unknown oXigen race state');
    const f = new Uint8Array(TX_SIZE),
      layout = state.layout === 'v3' ? 'v3' : 'v4';
    const race = state.race;
    // (free race is the sync code 0F FF: no pit bits, or it is no longer 0F)
    f[0] = STATE_BYTE[race] | (race === 'free' ? 0 : pitBits(state.pit, layout));
    f[1] =
      race === 'free'
        ? 0xff
        : race === 'stop' || race === 'pause'
          ? 0
          : state.maxSpeed === undefined
            ? 0xff
            : byteOf(state.maxSpeed, 'maxSpeed');
    const g = state.global,
      c = state.individual;
    if (c) {
      const id = Number(c.id);
      if (!Number.isInteger(id) || id < 1 || id > MAX_ID) throw new RangeError('A car command needs a controller ID 1-39');
      if (codeOf(c.code) === COMMANDS.rfPower) throw new RangeError('RF power is a global command only');
    }
    if (g && codeOf(g.code) === COMMANDS.rfPower && byteOf(g.value, 'value') > 3) throw new RangeError('RF power is 0-3');
    if (layout === 'v3') {
      // v3: one command only, in bytes 2-4 (bit 7 of the code marks a car command)
      if (g && c) throw new RangeError('oXigen 3 frames carry one command');
      const one = c || g;
      if (one) {
        f[2] = c ? Number(c.id) : 0;
        f[3] = codeOf(one.code) | (c ? 0x80 : 0);
        f[4] = byteOf(one.value, 'value');
      }
    } else {
      if (g) {
        f[3] = codeOf(g.code);
        f[4] = byteOf(g.value, 'value');
      }
      if (c) {
        f[2] = Number(c.id);
        f[5] = 0x80 | codeOf(c.code);
        f[6] = byteOf(c.value, 'value');
      }
    }
    if (state.pwm) f[7] = 0x80;
    return f;
  }
  /** the version query (section 3): four 0x06 (the fourth turns off the USB CRC of dongles 4.01/4.10a), padded to 11 bytes */
  const versionQuery = () => Uint8Array.from([6, 6, 6, 6, 0, 0, 0, 0, 0, 0, 0]);
  /** the sync frame that starts the data flow: free race, 0F FF, the rest zero */
  const syncFrame = () => encodeTx({ race: 'free' });
  /** command 3's argument: the minimum speed (0-127, sent halved) and the forced lane changes */
  function minSpeedValue(speed: number, o: { up?: boolean; down?: boolean } = {}) {
    const s = Math.max(0, Math.min(127, Math.round(Number(speed) || 0)));
    return ((s >> 1) & 0x3f) | (o.down ? 0x40 : 0) | (o.up ? 0x80 : 0);
  }
  /** command 7's argument: a minimum lap time in ms, sent in tenths of a second (0 = none) */
  const minLapValue = (ms: number) => Math.max(0, Math.min(255, Math.round((Number(ms) || 0) / 100)));
  /** an 11-byte PC frame read back: for the fake dongles and the logs. Never throws. */
  function decodeTx(bytes: ArrayLike<number>, layout: SF.OxigenLayout = 'v4'): SF.OxigenTx {
    const b = Array.from({ length: TX_SIZE }, (_, i) => (bytes && i < bytes.length ? Number(bytes[i]) & 255 : 0));
    const cmd = (code: number, value: number, id?: number): SF.OxigenTxCommand | null =>
      code ? { code, name: COMMAND_NAMES[code] || 'unknown', value, ...(id === undefined ? {} : { id }) } : null;
    const base = {
      byte0: b[0],
      race: null,
      pit: 'entry' as SF.OxigenPitRule,
      sync: false,
      maxSpeed: b[1],
      global: null,
      individual: null,
      pwm: !!(b[7] & 0x80),
      timerCs: (b[8] << 16) | (b[9] << 8) | b[10]
    };
    if (b[0] === 0x06 && b[1] === 0x06 && b[2] === 0x06) return { ...base, kind: 'version-query' };
    if (b[0] === 0) return { ...base, kind: 'none' };
    const free = b[0] === 0x0f && b[1] === 0xff;
    const low = b[0] & 0x1f;
    const race = free
      ? 'free'
      : ((Object.keys(STATE_BYTE) as SF.OxigenRaceState[]).find(k => k !== 'free' && STATE_BYTE[k] === low) ?? null);
    if (!race) return { ...base, kind: 'unknown' };
    const bits = free ? 0 : b[0] & 0x60;
    const pit: SF.OxigenPitRule =
      bits === 0x60
        ? 'none'
        : layout === 'v3'
          ? bits === 0x40
            ? 'exit'
            : bits === 0x20
              ? 'none'
              : 'entry'
          : bits === 0x40
            ? 'none'
            : bits === 0x20
              ? 'exit'
              : 'entry';
    let global = null,
      individual = null;
    if (layout === 'v3') {
      if (b[3] & 0x80) individual = cmd(b[3] & 0x7f, b[4], b[2]);
      else global = cmd(b[3], b[4]);
    } else {
      global = cmd(b[3] & 0x7f, b[4]);
      individual = b[5] & 0x7f ? cmd(b[5] & 0x7f, b[6], b[2]) : null;
    }
    return { ...base, kind: 'state', race, pit, sync: free || b[0] === 0x61, global, individual };
  }

  // ---- dongle -> PC ----
  // a plausible record start (section 6.1): b0 bit 7 set, the bits that are always 0 clear (v4), and an ID up to 0x27
  const headOk = (b0: number, layout: SF.OxigenLayout) => (b0 & 0x80) === 0x80 && (layout === 'v3' || (b0 & 0x6c) === 0);
  const isRecordAt = (buf: ArrayLike<number>, i: number, layout: SF.OxigenLayout) => headOk(buf[i], layout) && buf[i + 1] <= MAX_ID;
  /** bytes in, records out. Never throws; on garbage it drops one byte at a time (it never flushes what it holds). */
  class Framer {
    // (TypeScript: the fields the methods set, type-only)
    declare layout: SF.OxigenLayout;
    declare buf: number[];
    declare expecting: boolean;
    declare gaps: number[];
    declare skipped: number;
    declare afterRecord: boolean;
    declare stats: SF.OxigenFramerStats;
    constructor(o: { layout?: SF.OxigenLayout } = {}) {
      this.layout = o.layout === 'v3' ? 'v3' : 'v4';
      this.buf = [];
      this.expecting = false;
      this.gaps = [];
      this.skipped = 0;
      this.afterRecord = false;
      this.stats = { records: 0, resyncs: 0, prefixes: 0, versions: 0, crcSuspected: false };
    }
    /** a version query was sent: a 5-byte reply "major minor 00 00 00" may come next */
    expectVersion() {
      this.expecting = true;
    }
    /** drop a part-received record (the port was reopened) */
    reset() {
      this.buf = [];
      this.skipped = 0;
      this.afterRecord = false;
    }
    push(chunk: unknown) {
      const out: SF.OxigenFrameItem[] = [];
      if (!isBytes(chunk)) return out;
      for (let i = 0; i < chunk.length; i++) this.buf.push(Number(chunk[i]) & 255);
      const buf = this.buf,
        layout = this.layout;
      let i = 0;
      const left = () => buf.length - i;
      while (i < buf.length) {
        const b0 = buf[i];
        // the version reply, while a query is outstanding
        if (this.expecting && b0 >= 2 && b0 <= 9) {
          const n = Math.min(5, left());
          let zeros = true;
          for (let k = 2; k < n; k++) if (buf[i + k] !== 0) zeros = false;
          if (zeros && n < 5) break; // (wait for the rest)
          if (zeros) {
            const bytes = Uint8Array.from(buf.slice(i, i + 5));
            out.push({ kind: 'version', major: b0, minor: buf[i + 1], text: `${b0}.${String(buf[i + 1]).padStart(2, '0')}`, bytes });
            this.expecting = false;
            this.stats.versions++;
            this.afterRecord = false;
            i += 5;
            continue;
          }
        }
        // ACTIVENOT: the dongle is not activated
        if (b0 === ACTIVENOT[0]) {
          const n = Math.min(ACTIVENOT.length, left());
          let same = true;
          for (let k = 1; k < n; k++) if (buf[i + k] !== ACTIVENOT[k]) same = false;
          if (same && n < ACTIVENOT.length) break;
          if (same) {
            out.push({ kind: 'activenot' });
            this.expecting = false;
            this.afterRecord = false;
            i += ACTIVENOT.length;
            continue;
          }
        }
        if (headOk(b0, layout)) {
          if (left() < 2) break;
          if (buf[i + 1] <= MAX_ID) {
            if (left() < RECORD_SIZE) break;
            out.push({ kind: 'record', bytes: Uint8Array.from(buf.slice(i, i + RECORD_SIZE)) });
            this.stats.records++;
            if (this.afterRecord && this.noteGap(this.skipped)) out.push({ kind: 'crc-suspected' });
            this.afterRecord = true;
            this.skipped = 0;
            i += RECORD_SIZE;
            continue;
          }
        }
        // the yellow dongle's length byte before a record
        if (LENGTH_BYTES.includes(b0)) {
          if (left() < 3) break;
          if (isRecordAt(buf, i + 1, layout)) {
            this.stats.prefixes++;
            i++;
            continue;
          }
        }
        this.stats.resyncs++;
        this.skipped++;
        i++;
      }
      this.buf = buf.slice(i);
      return out;
    }
    // records of dongles 4.01/4.10a carry an XOR byte (14 or 27 bytes): the gap after a record is then one byte again and again. Reported
    // once, so the page can ask for a firmware update instead of guessing.
    noteGap(gap: number) {
      this.gaps.push(gap);
      if (this.gaps.length > 8) this.gaps.shift();
      if (this.stats.crcSuspected || this.gaps.length < 8) return false;
      if (this.gaps.every(g => g <= 1) && this.gaps.filter(g => g === 1).length >= 4) {
        this.stats.crcSuspected = true;
        return true;
      }
      return false;
    }
  }

  const ticksToMs = (ticks: number, rate = TICKS_PER_SECOND) => (ticks ? Math.round((ticks * 1000) / rate) : null);
  /** one 13-byte record read (section 5; v3: section 5 "v3 differences"). Null when it is not a record. */
  function decodeRecord(bytes: unknown, o: { layout?: SF.OxigenLayout; ticksPerSecond?: number } = {}): SF.OxigenRecord | null {
    if (!isBytes(bytes) || bytes.length !== RECORD_SIZE) return null;
    const b = Array.from(bytes, v => Number(v) & 255),
      layout: SF.OxigenLayout = o.layout === 'v3' ? 'v3' : 'v4';
    if (!isRecordAt(b, 0, layout)) return null;
    const lapTicks = (b[2] << 8) | b[3],
      delayCs = b[4];
    const fw = (major: number, minor: number, owner: number): SF.OxigenFirmware => ({
      major,
      minor,
      owner: owner ? 'car' : 'controller',
      text: `${major}.${String(minor).padStart(2, '0')}`
    });
    const common = {
      layout,
      id: b[1],
      reset: !!(b[0] & 0x01),
      link: !!(b[0] & 0x02),
      onTrack: !!(b[7] & 0x80),
      power: b[7] & 0x7f,
      lapTicks,
      lapMs: ticksToMs(lapTicks, o.ticksPerSecond),
      delayCs,
      laps: b[5] + b[6] * 256
    };
    if (layout === 'v3') {
      const timerCs = ((b[9] << 24) >>> 0) + ((b[10] << 16) | (b[11] << 8) | b[12]);
      const minor = (b[8] & 0x0f) + (b[0] & 0x10 ? 16 : 0),
        major = (b[8] >> 4) & 3;
      return {
        ...common,
        inPit: !!(b[8] & 0x40),
        firmware: major || minor ? fw(major, minor, b[8] & 0x80) : null,
        batteryLow: !!(b[0] & 0x04),
        trackCall: !!(b[0] & 0x08),
        shortLaps: false,
        arrowUp: !!(b[0] & 0x20),
        arrowDown: !!(b[0] & 0x40),
        roundButton: false,
        timerCs,
        instantCs: (timerCs - delayCs + WRAP_V3) % WRAP_V3
      };
    }
    const timerCs = (b[10] << 16) | (b[11] << 8) | b[12];
    return {
      ...common,
      inPit: !!(b[0] & 0x10),
      // (00 and 80: the version is not known)
      firmware: b[8] & 0x7f ? fw(4 + ((b[8] >> 5) & 3), b[8] & 0x1f, b[8] & 0x80) : null,
      batteryLow: !!(b[9] & 0x04),
      trackCall: !!(b[9] & 0x08),
      shortLaps: !!(b[9] & 0x10),
      arrowUp: !!(b[9] & 0x20),
      arrowDown: !!(b[9] & 0x40),
      roundButton: !!(b[9] & 0x80),
      timerCs,
      instantCs: (timerCs - delayCs + WRAP_V4) % WRAP_V4
    };
  }
  /** a record made from its fields: the inverse of decodeRecord (the fake dongles and the tests) */
  function encodeRecord(r: SF.OxigenRecordFields, layout: SF.OxigenLayout = 'v4') {
    const b = new Uint8Array(RECORD_SIZE),
      laps = Math.max(0, Math.floor(r.laps || 0)) & 0xffff,
      ticks = Math.max(0, Math.floor(r.lapTicks || 0)) & 0xffff;
    b[0] = 0x80 | (r.reset ? 0x01 : 0) | (r.link ? 0x02 : 0);
    b[1] = r.id & 255;
    b[2] = ticks >> 8;
    b[3] = ticks & 255;
    b[4] = (r.delayCs || 0) & 255;
    b[5] = laps & 255;
    b[6] = laps >> 8;
    b[7] = ((r.power || 0) & 0x7f) | (r.onTrack === false ? 0 : 0x80);
    const fw = r.firmware,
      owner = fw && fw.owner === 'car' ? 0x80 : 0;
    if (layout === 'v3') {
      const timer = Math.max(0, Math.floor(r.timerCs || 0)) % WRAP_V3,
        minor = fw ? fw.minor & 31 : 0;
      b[0] |= (r.batteryLow ? 0x04 : 0) | (r.trackCall ? 0x08 : 0) | (minor & 16) | (r.arrowUp ? 0x20 : 0) | (r.arrowDown ? 0x40 : 0);
      b[8] = (fw ? owner | ((fw.major & 3) << 4) | (minor & 15) : 0) | (r.inPit ? 0x40 : 0);
      b[9] = Math.floor(timer / 0x1000000) & 255;
      b[10] = (timer >> 16) & 255;
      b[11] = (timer >> 8) & 255;
      b[12] = timer & 255;
      return b;
    }
    const timer = Math.max(0, Math.floor(r.timerCs || 0)) % WRAP_V4;
    b[0] |= r.inPit ? 0x10 : 0;
    b[8] = fw ? owner | (((fw.major - 4) & 3) << 5) | (fw.minor & 31) : 0;
    b[9] =
      (r.batteryLow ? 0x04 : 0) |
      (r.trackCall ? 0x08 : 0) |
      (r.shortLaps ? 0x10 : 0) |
      (r.arrowUp ? 0x20 : 0) |
      (r.arrowDown ? 0x40 : 0) |
      (r.roundButton ? 0x80 : 0);
    b[10] = timer >> 16;
    b[11] = (timer >> 8) & 255;
    b[12] = timer & 255;
    return b;
  }
  /** the race-timer cs from a to b, across the wrap */
  const timerDelta = (a: number, b: number, layout: SF.OxigenLayout = 'v4') => {
    const wrap = layout === 'v3' ? WRAP_V3 : WRAP_V4;
    return (((b - a) % wrap) + wrap) % wrap;
  };

  // ---- the lap filter (section 6.2) ----
  // A real race log shows single corrupt records with a wrong total (225 -> 241 -> 225), usually repeating the previous lap field. So a +1 with
  // a new lap field is believed at once; anything else that goes up waits for the next record of that car to show the same total; a lower
  // total is believed only after three records in a row (or after Start-after-Stop, which really zeroes the dongle: restart()).
  class LapFilter {
    declare last: number | null;
    declare prevTicks: number | null;
    declare pending: { laps: number; ticks: number } | null;
    declare lower: { laps: number; count: number } | null;
    declare fresh: boolean;
    constructor() {
      this.last = null;
      this.prevTicks = null;
      this.pending = null;
      this.lower = null;
      this.fresh = false;
    }
    /** Start after Stop: the dongle zeroed every total. The first lap after it must be lap 1; a higher total that holds is a car that was not reset, so it becomes the new baseline rather than laps. */
    restart() {
      this.last = 0;
      this.prevTicks = null;
      this.pending = null;
      this.lower = null;
      this.fresh = true;
    }
    push(laps: number, ticks: number) {
      const out: SF.OxigenLapStep[] = [];
      const accept = (to: number, confirmed: boolean) => {
        const from = this.last as number;
        if (this.fresh && to !== 1) out.push({ kind: 'rebaseline', from, to, reason: 'not-reset' });
        else out.push({ kind: 'accept', from, to, confirmed });
        this.fresh = false;
        this.last = to;
      };
      if (this.last === null) {
        this.last = laps;
        this.prevTicks = ticks;
        out.push({ kind: 'baseline', from: laps, to: laps });
        return out;
      }
      if (this.pending) {
        const p = this.pending;
        this.pending = null;
        if (laps === p.laps) {
          accept(laps, true);
          this.prevTicks = ticks;
          return out;
        }
        out.push({ kind: 'glitch', from: this.last, to: p.laps, reason: 'unconfirmed' });
      }
      const last = this.last;
      if (laps >= last) this.lower = null;
      if (laps === last + 1 && ticks !== this.prevTicks) accept(laps, false);
      else if (laps > last) {
        this.pending = { laps, ticks };
        out.push({ kind: 'pending', from: last, to: laps });
      } else if (laps < last) {
        this.lower = this.lower && this.lower.laps === laps ? { laps, count: this.lower.count + 1 } : { laps, count: 1 };
        if (this.lower.count >= 3) {
          out.push({ kind: 'rebaseline', from: last, to: laps, reason: 'lower-confirmed' });
          this.last = laps;
          this.lower = null;
        } else out.push({ kind: 'glitch', from: last, to: laps, reason: 'lower' });
      }
      this.prevTicks = ticks;
      return out;
    }
  }

  // ---- one car's records -> events (section 6.2) ----
  /** a track call this soon after a record with the round button's bit is that button held (ms) */
  const ROUND_MS = 1500;
  const RUNNING: (SF.OxigenRaceState | null)[] = ['run', 'flag', 'flag-nolane'];
  class CarTracker {
    declare id: number;
    declare opts: Required<SF.OxigenTrackerOptions>;
    declare filter: LapFilter;
    declare prev: SF.OxigenRecord | null;
    declare lastSeenAt: number | null;
    declare lastInstantCs: number | null;
    declare offline: boolean;
    declare raceState: SF.OxigenRaceState | null;
    declare resumed: boolean;
    declare halted: boolean;
    declare glitches: number;
    declare powerSum: number;
    declare powerN: number;
    declare powers: number[];
    declare roundAt: number | null;
    declare fwController: SF.OxigenFirmware | null;
    declare fwCar: SF.OxigenFirmware | null;
    constructor(id: number, o: SF.OxigenTrackerOptions = {}) {
      this.id = id;
      this.opts = {
        offlineMs: o.offlineMs ?? OFFLINE_MS,
        lapTime: o.lapTime === 'timer' ? 'timer' : 'field',
        layout: o.layout === 'v3' ? 'v3' : 'v4'
      };
      this.filter = new LapFilter();
      this.prev = null;
      this.lastSeenAt = null;
      this.lastInstantCs = null;
      this.offline = false;
      this.raceState = null;
      this.resumed = false;
      this.halted = false;
      this.glitches = 0;
      // (SlotForge Grid, O10) the power byte (b7: the trigger, unless the PC asked for PWM) of the records since the last lap, for its mean
      this.powerSum = 0;
      this.powerN = 0;
      // (O11/O12) and each of them, in order: the lap's trigger trace (at most POWER_KEEP, the first ones of a lap held long in a pause)
      this.powers = [];
      this.roundAt = null;
      // (R1) each record carries the controller's or the car's version (b8 bit 7): the last one of each owner is kept
      this.fwController = null;
      this.fwCar = null;
    }
    /** Start after Stop: the dongle zeroed the laps and its race timer */
    restart() {
      this.filter.restart();
      this.lastInstantCs = 0;
      this.halted = false;
    }
    /** the race state the PC sent; a pause or stop that ends marks the next lap (a burst of laps held in the pause shows as one step) */
    setRaceState(state: SF.OxigenRaceState | null) {
      if (RUNNING.includes(state) && !RUNNING.includes(this.raceState) && this.raceState !== null) this.resumed = true;
      if (state === 'pause') this.halted = true;
      this.raceState = state;
    }
    status(): SF.OxigenCarStatus {
      const p = this.prev;
      return {
        id: this.id,
        laps: this.filter.last,
        pending: this.filter.pending ? this.filter.pending.laps : null,
        inPit: !!p && p.inPit,
        onTrack: !!p && p.onTrack,
        batteryLow: !!p && p.batteryLow,
        power: p ? p.power : 0,
        firmware: p ? p.firmware : null,
        fwController: this.fwController,
        fwCar: this.fwCar,
        reset: !!p && p.reset,
        lastSeenAt: this.lastSeenAt,
        lastInstantCs: this.lastInstantCs,
        offline: this.offline,
        glitches: this.glitches
      };
    }
    /** no record for offlineMs: the controller is offline */
    tick(atMs: number) {
      const out: SF.OxigenEvent[] = [];
      if (this.lastSeenAt !== null && !this.offline && atMs - this.lastSeenAt > this.opts.offlineMs) {
        this.offline = true;
        out.push(this.event('offline', atMs));
      }
      return out;
    }
    event(type: SF.OxigenEventType, atMs: number, more: Partial<SF.OxigenEvent> = {}): SF.OxigenEvent {
      return { type, id: this.id, atMs, laps: this.filter.last ?? 0, ...more };
    }
    push(r: SF.OxigenRecord | null, atMs: number) {
      const out: SF.OxigenEvent[] = [];
      if (!r || r.id !== this.id) return out;
      const p = this.prev,
        first = !p;
      // the steps first, so every event after them carries the new total
      const steps = this.filter.push(r.laps, r.lapTicks);
      if (first || this.offline) out.push(this.event('online', atMs));
      if (RUNNING.includes(this.raceState) || this.raceState === 'free') {
        this.powerSum += r.power;
        this.powerN++;
        if (this.powers.length < POWER_KEEP) this.powers.push(r.power);
      }
      this.offline = false;
      this.lastSeenAt = atMs;
      // levels held ~2 s: an event on the rising edge only (the first record counts as one)
      if (r.reset && !(p && p.reset)) out.push(this.event('reset', atMs));
      if (r.link && !(p && p.link)) out.push(this.event('link', atMs));
      // (OPP §5) the track call is the round button held: the button's own bit comes with it or just before it. A controller with the Power
      // Amplifier module (SCP-3 PA) never sets that bit: every press of its round button is only a track call (round: false)
      if (r.roundButton) this.roundAt = atMs;
      if (r.trackCall && !(p && p.trackCall))
        out.push(this.event('trackcall', atMs, { round: this.roundAt !== null && atMs - this.roundAt < ROUND_MS }));
      if (r.batteryLow && !(p && p.batteryLow)) out.push(this.event('battery-low', atMs));
      if (p && !r.batteryLow && p.batteryLow) out.push(this.event('battery-ok', atMs));
      if (p && r.inPit !== p.inPit) out.push(this.event(r.inPit ? 'pit-in' : 'pit-out', atMs));
      if (p && r.onTrack !== p.onTrack) out.push(this.event(r.onTrack ? 'on-track' : 'off-track', atMs));
      if (r.firmware) {
        if (r.firmware.owner === 'car') this.fwCar = r.firmware;
        else this.fwController = r.firmware;
      }
      // (SlotForge Grid, O14/O15/R9/R10) the buttons as actions: a rising edge of each arrow (the lane-change buttons), of the round button
      // (b9.7: a short press; held 0.5 s it is also the track call b9.3) and of both arrows in one record (a call gesture, R9). Records come
      // about every 300 ms per controller, so a shorter press can fall between two (hardware test T16)
      const was = (k: 'arrowUp' | 'arrowDown' | 'roundButton') => !!p && !!p[k];
      if (r.arrowUp && !was('arrowUp')) out.push(this.event('lane-up', atMs));
      if (r.arrowDown && !was('arrowDown')) out.push(this.event('lane-down', atMs));
      if (r.arrowUp && r.arrowDown && !(was('arrowUp') && was('arrowDown'))) out.push(this.event('lanes-both', atMs));
      if (r.roundButton && !was('roundButton')) out.push(this.event('round', atMs));
      for (const s of steps) {
        if (s.kind === 'accept') out.push(this.lapEvent(r, s, atMs));
        else if (s.kind === 'baseline')
          this.lastInstantCs ??= r.instantCs; // (the record's timer is the instant of its latest lap)
        else if (s.kind === 'glitch') {
          this.glitches++;
          out.push(this.event('glitch', atMs, { value: s.to, reason: s.reason }));
        } else if (s.kind === 'rebaseline') {
          out.push(this.event('rebaseline', atMs, { value: s.to, reason: s.reason }));
          this.lastInstantCs = r.instantCs;
        }
      }
      this.prev = r;
      return out;
    }
    lapEvent(r: SF.OxigenRecord, s: SF.OxigenLapStep, atMs: number) {
      const step = s.to - s.from,
        missed = step - 1;
      const deltaMs = this.lastInstantCs === null ? null : timerDelta(this.lastInstantCs, r.instantCs, r.layout) * 10;
      const fieldMs = r.lapMs,
        resetLap = r.lapTicks === 0;
      let lapMs: number | null = null,
        source: 'timer' | 'field' | null = null;
      // missed laps have no time (both fields cover more, or only the last, lap); after a controller reset the time is not valid
      if (!missed && !resetLap) {
        // the controller times the lap itself (protocol 4.06 p. 7, note 1), as Slot.it's own Chrono shows it; the race timer moves only as a record
        // arrives, up to 0.3 s late. The controller's clock goes on in a pause and ends at 65535 ticks (11 minutes): such a lap is timed by the timer
        const field = deltaMs === null || (this.opts.lapTime === 'field' && !this.halted && r.lapTicks < 0xffff);
        lapMs = field ? fieldMs : deltaMs;
        source = field ? 'field' : 'timer';
      }
      const burst = this.resumed && step > 1;
      this.resumed = false;
      const meanPower = this.powerN ? Math.round((this.powerSum / this.powerN) * 10) / 10 : null;
      const powers = this.powers;
      this.powerSum = 0;
      this.powerN = 0;
      this.powers = [];
      this.lastInstantCs = r.instantCs;
      if (this.raceState !== 'pause') this.halted = false;
      return this.event('lap', atMs, {
        step,
        missed,
        lapMs,
        source,
        fieldMs,
        deltaMs,
        instantCs: r.instantCs,
        shortLaps: r.shortLaps,
        resetLap,
        confirmed: !!s.confirmed,
        raceState: this.raceState,
        burst,
        meanPower,
        powers
      });
    }
  }
  /** the trackers of every car on the dongle, made as each ID first appears */
  class CarTrackers {
    declare opts: SF.OxigenTrackerOptions;
    declare cars: Map<number, CarTracker>;
    declare raceState: SF.OxigenRaceState | null;
    constructor(o: SF.OxigenTrackerOptions = {}) {
      this.opts = o;
      this.cars = new Map();
      this.raceState = null;
    }
    get(id: number) {
      let t = this.cars.get(id);
      if (!t) {
        t = new CarTracker(id, this.opts);
        t.setRaceState(this.raceState);
        this.cars.set(id, t);
      }
      return t;
    }
    push(r: SF.OxigenRecord | null, atMs: number) {
      return r ? this.get(r.id).push(r, atMs) : [];
    }
    tick(atMs: number) {
      return [...this.cars.values()].flatMap(t => t.tick(atMs));
    }
    restart() {
      this.cars.forEach(t => t.restart());
    }
    /** the race state sent; Start after Stop (stop -> run) zeroes the dongle, so every tracker restarts */
    setRaceState(state: SF.OxigenRaceState) {
      if (this.raceState === 'stop' && state === 'run') this.restart();
      this.raceState = state;
      this.cars.forEach(t => t.setRaceState(state));
    }
  }

  const api = {
    TX_SIZE,
    RECORD_SIZE,
    MAX_ID,
    TICKS_PER_SECOND,
    OFFLINE_MS,
    WRAP_V4,
    WRAP_V3,
    COMMANDS,
    encodeTx,
    decodeTx,
    versionQuery,
    syncFrame,
    minSpeedValue,
    minLapValue,
    Framer,
    decodeRecord,
    encodeRecord,
    timerDelta,
    LapFilter,
    CarTracker,
    CarTrackers
  };
  root.OxigenProtocol = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var OxigenProtocol: typeof OxigenProtocolLib;
