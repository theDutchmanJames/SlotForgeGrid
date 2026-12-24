// SlotForge Grid: the Scalextric Pro (ARC Pro) powerbase over Bluetooth LE, the protocol itself: no I/O, only bytes in and out.
// Sources: the official Scalextric ARC BLE document and what was measured on a real ARC Pro (Scalextric_PC_Protocol.md Part B).
// - Command (0x3B0A, written): always 20 bytes, [state, power × 6, rumble × 6, brake × 6 (reserved: always 0), KERS bits]. The state is an
//   allow-list: 0 power off and timers reset, 1 ready (timers zeroed and held; the cars are NOT held by it), 2 power on (race trigger), 3 power
//   on and racing, 4 power OFF with the timers paused. 5 starts a firmware update of the track CPU: it cannot be built (the type has no 5,
//   encode throws, a test proves it). The power byte is the car's multiplier 0..63 (0x3F: the throttle passes through, 0: the car stands while
//   the clock runs); 0x80 = the app drives the car (ghost, pace car). The undocumented bit 0x40 cannot be built either
// - Throttle (0x3B09, every 300 ms), Slot (0x3B0B, one car every 300 ms, round-robin; the latest crossing per lane only) and Track (0x3B0C)
//   are decoded with tolerant lengths (never ==); every time is in 10 ms ticks (the document's "ms" is wrong)
// - Car ID (0x3B0D): 1..6 programs every digital car on the track to that ID, 0 ends it
// - Throttle curve (0xFF01..0xFF06, one per car, written; it cannot be read): 64 values 0..255, the power for each trigger 0..63, as 4 blocks of
//   20 bytes [block 0..3, 16 values, 0, 0, 0] (the official document; the other race managers write the same). Only whole curves are built. The
//   straight one is the powerbase's own: 3, 7, 11 … 255
// - a powerbase is found by its name "Scalextric ARC" (two spaces follow); "DfuArcBL" (its firmware update mode) is never connected to
const ArcProtocolLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  /** the base clock: the document says ms, real hardware counts 10 ms ticks */
  const TICK_MS = 10;
  const CAR_COUNT = 6;
  const NAME_PREFIX = 'Scalextric ARC';
  /** the name in firmware-update mode: never connected to */
  const DFU_NAME = 'DfuArcBL';
  /** the 16-bit UUIDs (the full form: 0000XXXX-0000-1000-8000-00805f9b34fb) */
  const UUID = {
    service: 0x3b08,
    throttle: 0x3b09,
    command: 0x3b0a,
    slot: 0x3b0b,
    track: 0x3b0c,
    carId: 0x3b0d,
    profileService: 0xff00,
    /** the throttle curve of car 1; 0xff02..0xff06 those of cars 2 to 6 */
    profileCar1: 0xff01,
    deviceInfo: 0x180a,
    modelNumber: 0x2a24,
    firmwareRevision: 0x2a26,
    hardwareRevision: 0x2a27,
    softwareRevision: 0x2a28,
    manufacturer: 0x2a29
  } as const;
  /** the services Web Bluetooth must be allowed to reach */
  const OPTIONAL_SERVICES: readonly number[] = [UUID.service, UUID.profileService, UUID.deviceInfo];
  const fullUuid = (short: number) => `0000${short.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;
  const COMMAND_LENGTH = 20,
    CURVE_BLOCK_LENGTH = 20,
    CURVE_POINTS = 64,
    THROTTLE_MIN_LENGTH = 20,
    SLOT_MIN_LENGTH = 18,
    TRACK_MIN_LENGTH = 7;
  /** the power multiplier: 0 = the car stands (the clock runs), 63 = the throttle passes through */
  const POWER_MAX = 0x3f;
  /** the power for a share (%) of full power: never 0, which is a car that stands */
  const powerOf = (pct: number) => Math.max(1, Math.min(POWER_MAX, Math.round((POWER_MAX * pct) / 100)));
  // ---- a car's own speeds (Car calibration) ----
  /** a car's slowest and highest speed in % from what Grid keeps of it (settings.garage, CarLookRecord.arc), or null: neither is set. The slowest stays under the highest */
  function speedRange(car: { min?: unknown; max?: unknown } | null | undefined): SF.ArcSpeed | null {
    const n = (v: unknown, lo: number, hi: number) =>
      v === null || v === undefined || String(v).trim() === '' || !Number.isFinite(Number(v))
        ? null
        : Math.max(lo, Math.min(hi, Number(v)));
    const min = n(car?.min, 0, 60),
      max = n(car?.max, 30, 100);
    if (min === null && max === null) return null;
    return { min: Math.min(min ?? 0, (max ?? 100) - 5), max: max ?? 100 };
  }
  /** the power of a car that moves (1..63) within its own speeds: a share of its highest, never under its slowest */
  const inRange = (power: number, r: SF.ArcSpeed | null | undefined) =>
    r ? Math.max(r.min > 0 ? powerOf(r.min) : 1, Math.min(POWER_MAX, Math.round((power * r.max) / 100))) : power;
  /** the same for a slow-down in %: what the car keeps of its own highest speed */
  const shareInRange = (pct: number, r: SF.ArcSpeed | null | undefined) =>
    r && pct > 0 ? Math.max(pct, Math.min(100, Math.round((r.min / r.max) * 100))) : pct;
  /** the app drives this car (ghost, pace car) */
  const POWER_APP_DRIVEN = 0x80;
  /** the states that can be written (5, a firmware update, is not one) */
  const STATE = { off: 0, ready: 1, halt: 2, racing: 3, paused: 4 } as const;
  const ALLOWED = new Set<number>([0, 1, 2, 3, 4]);
  const isState = (n: unknown): n is SF.ArcState => typeof n === 'number' && ALLOWED.has(n);

  class ArcProtocolError extends Error {
    constructor(message: string) {
      super(message);
      this.name = 'ArcProtocolError';
    }
  }
  const checkInt = (name: string, v: number, min: number, max: number) => {
    if (!Number.isInteger(v) || v < min || v > max) throw new ArcProtocolError(`${name} must be an integer ${min}..${max}, got ${v}`);
  };

  // ---- the Command frame ----
  const car = (power: number = POWER_MAX, extra: Partial<Omit<SF.ArcCarCommand, 'power'>> = {}): SF.ArcCarCommand => ({
    power,
    appDriven: extra.appDriven ?? false,
    rumble: extra.rumble ?? 0,
    kers: extra.kers ?? false
  });
  const allCars = (power: number) => Array.from({ length: CAR_COUNT }, () => car(power));
  /** the 20 bytes of a Command: [state, power × 6, rumble × 6, brake × 6 = 0, KERS]. Throws on state 5 (or any other), a power past 63 */
  function encodeCommand(frame: SF.ArcCommandFrame): Uint8Array {
    if (!isState(frame.state)) throw new ArcProtocolError(`state ${String(frame.state)} is not allowed`); // (also 5, if a caller got past the type)
    if (!frame.cars || frame.cars.length !== CAR_COUNT) throw new ArcProtocolError(`expected ${CAR_COUNT} cars`);
    const out = new Uint8Array(COMMAND_LENGTH);
    out[0] = frame.state;
    let kers = 0;
    frame.cars.forEach((c, i) => {
      checkInt(`car ${i + 1} power`, c.power, 0, POWER_MAX);
      checkInt(`car ${i + 1} rumble`, c.rumble, 0, 255);
      out[1 + i] = c.power | (c.appDriven ? POWER_APP_DRIVEN : 0); // (never 0x40: power is at most 0x3F)
      out[7 + i] = c.rumble;
      if (c.kers) kers |= 1 << i;
    });
    out[19] = kers;
    return out;
  }
  /** a Command frame read back (captures, tests) */
  function decodeCommand(bytes: Uint8Array): SF.ArcCommandFrame {
    if (bytes.length !== COMMAND_LENGTH) throw new ArcProtocolError(`a command is ${COMMAND_LENGTH} bytes`);
    const s = bytes[0]!;
    if (!isState(s)) throw new ArcProtocolError(`state ${s} is not allowed`);
    const cars: SF.ArcCarCommand[] = [];
    for (let i = 0; i < CAR_COUNT; i++) {
      const p = bytes[1 + i]!;
      if (p & 0x40) throw new ArcProtocolError(`car ${i + 1} power has the unknown bit 0x40 set`);
      cars.push({
        power: p & POWER_MAX,
        appDriven: (p & POWER_APP_DRIVEN) !== 0,
        rumble: bytes[7 + i]!,
        kers: (bytes[19]! & (1 << i)) !== 0
      });
    }
    return { state: s, cars };
  }
  /** the frames every race needs */
  const Frames = {
    /** connect and countdown: the timers zeroed and held, every car held at power 0 */
    safeReady: () => encodeCommand({ state: STATE.ready, cars: allCars(0) }),
    /** the proven way to stop every car: racing with every multiplier 0 (the clock keeps running) */
    holdAll: () => encodeCommand({ state: STATE.racing, cars: allCars(0) }),
    /** the track power off, the clock paused */
    pause: () => encodeCommand({ state: STATE.paused, cars: allCars(0) }),
    /** the track power off, the timers reset */
    off: () => encodeCommand({ state: STATE.off, cars: allCars(0) })
  };
  /** Car ID (0x3B0D): 1..6 programs every digital car on the track, 0 ends it */
  function encodeCarId(id: number) {
    checkInt('car ID', id, 0, CAR_COUNT);
    return Uint8Array.of(id);
  }

  // ---- the throttle curves ----
  /** the straight curve: each step of the trigger 4 more, up to 255 (the powerbase's own default) */
  const STRAIGHT_CURVE: readonly number[] = Array.from({ length: CURVE_POINTS }, (_, i) => (i + 1) * 4 - 1);
  /** the curves a driver can have (Database > Drivers): how much of the power each step of the trigger gives. All end at full power */
  const CURVES = { straight: 1, gentle: 1.6, soft: 2.4, direct: 0.6 } as const;
  const curveKey = (v: unknown) =>
    Object.prototype.hasOwnProperty.call(CURVES, String(v)) ? (String(v) as keyof typeof CURVES) : 'straight';
  function curveTable(key: keyof typeof CURVES): readonly number[] {
    return key === 'straight'
      ? STRAIGHT_CURVE
      : Array.from({ length: CURVE_POINTS }, (_, i) => Math.round(255 * ((i + 1) / CURVE_POINTS) ** CURVES[key]));
  }
  /** a whole throttle curve as its four writes */
  function encodeCurve(table: readonly number[]): Uint8Array[] {
    if (table.length !== CURVE_POINTS) throw new ArcProtocolError(`a throttle curve has ${CURVE_POINTS} values, got ${table.length}`);
    table.forEach((v, i) => checkInt(`curve value ${i}`, v, 0, 255));
    return [0, 1, 2, 3].map(b => {
      const out = new Uint8Array(CURVE_BLOCK_LENGTH);
      out[0] = b;
      out.set(table.slice(b * 16, b * 16 + 16), 1);
      return out;
    });
  }
  /** the characteristic of car n's curve (1..6) */
  function curveUuid(n: number) {
    checkInt('car', n, 1, CAR_COUNT);
    return UUID.profileCar1 + n - 1;
  }

  // ---- the notifications ----
  const view = (data: DataView | Uint8Array) =>
    data instanceof DataView ? data : new DataView(data.buffer, data.byteOffset, data.byteLength);
  /** Throttle (0x3B09): brake is 0x40 and lane change 0x80 (the opposite of SSD) */
  function decodeThrottle(data: DataView | Uint8Array): SF.ArcThrottlePacket {
    const v = view(data);
    if (v.byteLength < THROTTLE_MIN_LENGTH) throw new ArcProtocolError(`throttle packet too short: ${v.byteLength}`);
    const flags = v.getUint8(11),
      cars: SF.ArcControllerInput[] = [],
      controllerVersions: (number | null)[] = [];
    for (let i = 0; i < CAR_COUNT; i++) {
      const b = v.getUint8(1 + i);
      cars.push({ level: b & 0x3f, brake: (b & 0x40) !== 0, laneChange: (b & 0x80) !== 0, doubleTap: (flags & (0x04 << i)) !== 0 });
      const ver = v.getUint8(14 + i);
      controllerVersions.push(ver === 0xff ? null : ver);
    }
    return {
      sequence: v.getUint8(0),
      cars,
      timestampTicks: v.getUint32(7, true),
      digital: (flags & 0x01) !== 0,
      picVersion: v.getUint8(12),
      baseVersion: v.getUint8(13),
      controllerVersions
    };
  }
  /** Slot (0x3B0B), one car per packet: 18 bytes or more (real: 20) */
  function decodeSlot(data: DataView | Uint8Array): SF.ArcSlotPacket {
    const v = view(data);
    if (v.byteLength < SLOT_MIN_LENGTH) throw new ArcProtocolError(`slot packet too short: ${v.byteLength}`);
    const n = v.getUint8(1);
    if (n < 1 || n > CAR_COUNT) throw new ArcProtocolError(`slot packet car ${n} out of range`);
    return {
      sequence: v.getUint8(0),
      car: n,
      finishTicks: [v.getUint32(2, true), v.getUint32(6, true)],
      sensor2Ticks: [v.getUint32(10, true), v.getUint32(14, true)]
    };
  }
  /** Track (0x3B0C): 7 bytes or more */
  function decodeTrack(data: DataView | Uint8Array): SF.ArcTrackPacket {
    const v = view(data);
    if (v.byteLength < TRACK_MIN_LENGTH) throw new ArcProtocolError(`track packet too short: ${v.byteLength}`);
    const status: [number, number] = [v.getUint8(1), v.getUint8(2)];
    return { sequence: v.getUint8(0), status, faultTicks: v.getUint32(3, true), fault: status[0] !== 0 || status[1] !== 0 };
  }

  // ---- the device ----
  /** "Scalextric ARC PRO" / "... AIR" / "... ONE" */
  function modelOf(model: string): 'pro' | 'air' | 'one' | 'unknown' {
    const m = String(model || '')
      .trim()
      .toUpperCase();
    if (m.endsWith('PRO')) return 'pro';
    if (m.endsWith('AIR')) return 'air';
    if (m.endsWith('ONE')) return 'one';
    return 'unknown';
  }
  const isConnectableName = (name: string | null | undefined) => !!name && name.startsWith(NAME_PREFIX) && !name.startsWith(DFU_NAME);
  /** a firmware byte as its version: 0x1a (26) → "2.6" */
  const versionText = (b: number | null | undefined) =>
    b === null || b === undefined || !Number.isFinite(b) || b === 0xff ? '' : `${Math.floor(b / 10)}.${b % 10}`;

  // ---- time ----
  const ticksToMs = (ticks: number) => ticks * TICK_MS;
  /** a lap time at the base's own resolution (0.01 s): no invented digits */
  function formatTicks(ticks: number) {
    const cs = Math.round(ticks),
      m = Math.floor(cs / 6000),
      s = `${Math.floor((cs % 6000) / 100)}.${String(cs % 100).padStart(2, '0')}`;
    return m > 0 ? `${m}:${s.padStart(5, '0')}` : s;
  }
  const toHex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(' ');
  function fromHex(hex: string) {
    const clean = hex.replace(/[^0-9a-f]/gi, '');
    if (clean.length % 2) throw new ArcProtocolError('odd hex length');
    return Uint8Array.from(clean.match(/../g) || [], h => parseInt(h, 16));
  }

  const api = {
    TICK_MS,
    CAR_COUNT,
    NAME_PREFIX,
    DFU_NAME,
    UUID,
    OPTIONAL_SERVICES,
    COMMAND_LENGTH,
    POWER_MAX,
    powerOf,
    speedRange,
    inRange,
    shareInRange,
    POWER_APP_DRIVEN,
    STATE,
    ArcProtocolError,
    fullUuid,
    isState,
    car,
    allCars,
    encodeCommand,
    decodeCommand,
    Frames,
    encodeCarId,
    CURVE_BLOCK_LENGTH,
    CURVE_POINTS,
    STRAIGHT_CURVE,
    curveKey,
    curveTable,
    encodeCurve,
    curveUuid,
    decodeThrottle,
    decodeSlot,
    decodeTrack,
    modelOf,
    isConnectableName,
    versionText,
    ticksToMs,
    formatTicks,
    toHex,
    fromHex
  };
  root.ArcProtocol = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ArcProtocol: typeof ArcProtocolLib;
