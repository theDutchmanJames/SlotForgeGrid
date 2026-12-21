// The shapes of the Slot.it oXigen link: the protocol (renderer/oxigenprotocol.ts) and the virtual dongle (renderer/oxigensim.ts). The protocol is
// described in ..\Oxigen\oXigen_PC_Protocol.md; the section numbers below are that document's.
declare namespace SF {
  /** the byte layout of the records and commands: oXigen 4 (dongle 4.13+) or oXigen 3 (section 7) */
  type OxigenLayout = 'v4' | 'v3';
  /** the race state the PC sends in byte 0 (section 4): stop 01, run 03, pause 04, flag 05 (lane change allowed), flag-nolane 15, free 0F with FF */
  type OxigenRaceState = 'stop' | 'run' | 'pause' | 'flag' | 'flag-nolane' | 'free';
  /** how laps in the pit lane count (byte 0 bits 5 and 6): at the pit entry (nothing set), at the exit, or not at all (0x60, safe under both readings) */
  type OxigenPitRule = 'entry' | 'exit' | 'none';
  /** the command codes of section 4 by name: 1 pit-lane speed, 2 max speed, 3 min speed, 4 RF power, 5 max brake, 7 min lap time */
  type OxigenCommandName = 'pitSpeed' | 'maxSpeed' | 'minSpeed' | 'rfPower' | 'brake' | 'minLap';
  /** a global command (every car): its code (a name or the number) and its argument 0-255 */
  interface OxigenCommand {
    code: OxigenCommandName | number;
    value: number;
  }
  /** a command for one car, by its controller ID (1-39; the dongle drops ID 0) */
  interface OxigenCarCommand extends OxigenCommand {
    id: number;
  }
  /** what encodeTx makes a frame from */
  interface OxigenTxState {
    race: OxigenRaceState;
    pit?: OxigenPitRule;
    /** byte 1 while running or flagged (FF when not given); stop and pause always send 00, free race FF */
    maxSpeed?: number;
    global?: OxigenCommand | null;
    individual?: OxigenCarCommand | null;
    /** byte 7 bit 7: the records report the PWM mean instead of the trigger mean */
    pwm?: boolean;
    layout?: OxigenLayout;
  }
  /** a command read back from a frame (decodeTx) */
  interface OxigenTxCommand {
    code: number;
    name: OxigenCommandName | 'none' | 'unknown';
    value: number;
    id?: number;
  }
  /** an 11-byte PC frame read back (decodeTx): for the fake dongles and the logs */
  interface OxigenTx {
    kind: 'state' | 'version-query' | 'none' | 'unknown';
    byte0: number;
    race: OxigenRaceState | null;
    pit: OxigenPitRule;
    /** the frame starts the data flow (0F FF, or 61) */
    sync: boolean;
    maxSpeed: number;
    global: OxigenTxCommand | null;
    individual: OxigenTxCommand | null;
    pwm: boolean;
    timerCs: number;
  }
  /** a firmware version from record byte 8; the car or the controller reports it */
  interface OxigenFirmware {
    major: number;
    minor: number;
    owner: 'controller' | 'car';
    text: string;
  }
  /** one decoded 13-byte record (section 5) */
  interface OxigenRecord {
    layout: OxigenLayout;
    id: number;
    /** b0.0: the car was just powered up or reset (held about 2 s) */
    reset: boolean;
    /** b0.1: the controller just (re)gained its link with the car (held about 2 s) */
    link: boolean;
    inPit: boolean;
    /** b7.7: the car is on the track (false: deslotted) */
    onTrack: boolean;
    /** the trigger or PWM mean, 0-127 */
    power: number;
    /** the last lap in controller ticks; 0 after a controller reset */
    lapTicks: number;
    /** lapTicks in ms (null when 0) */
    lapMs: number | null;
    /** b4: the lap-trigger delay in cs */
    delayCs: number;
    /** the lap total (little-endian) */
    laps: number;
    firmware: OxigenFirmware | null;
    batteryLow: boolean;
    trackCall: boolean;
    /** b9.4: short laps were summed into this lap (v4 only) */
    shortLaps: boolean;
    arrowUp: boolean;
    arrowDown: boolean;
    /** b9.7: the round button (brake button on SCP-3; v4 only) */
    roundButton: boolean;
    /** the dongle race timer in cs (24 bits in v4, 32 in v3) */
    timerCs: number;
    /** the lap instant: the timer less the trigger delay (wrapped) */
    instantCs: number;
  }
  /** what fields encodeRecord makes a record from (the fake dongles; the tests) */
  interface OxigenRecordFields {
    id: number;
    reset?: boolean;
    link?: boolean;
    inPit?: boolean;
    onTrack?: boolean;
    power?: number;
    lapTicks?: number;
    delayCs?: number;
    laps?: number;
    firmware?: { major: number; minor: number; owner?: 'controller' | 'car' } | null;
    batteryLow?: boolean;
    trackCall?: boolean;
    shortLaps?: boolean;
    arrowUp?: boolean;
    arrowDown?: boolean;
    roundButton?: boolean;
    timerCs?: number;
  }
  /** what the Framer takes out of the byte stream */
  type OxigenFrameItem =
    | { kind: 'record'; bytes: Uint8Array }
    | { kind: 'version'; major: number; minor: number; text: string; bytes: Uint8Array }
    | { kind: 'activenot' }
    | { kind: 'crc-suspected' };
  interface OxigenFramerStats {
    records: number;
    /** bytes dropped one at a time to find the next record */
    resyncs: number;
    /** yellow-dongle length bytes dropped */
    prefixes: number;
    versions: number;
    crcSuspected: boolean;
  }
  /** one outcome of the lap filter (section 6.2) */
  interface OxigenLapStep {
    kind: 'baseline' | 'accept' | 'pending' | 'glitch' | 'rebaseline';
    /** the accepted total before and after (accept), the new total (baseline, rebaseline), the doubtful total (pending, glitch) */
    from: number;
    to: number;
    /** accept: it waited for a second record */
    confirmed?: boolean;
    reason?: 'unconfirmed' | 'lower' | 'lower-confirmed' | 'not-reset';
  }
  type OxigenEventType =
    | 'online'
    | 'offline'
    | 'lap'
    | 'pit-in'
    | 'pit-out'
    | 'reset'
    | 'link'
    | 'trackcall'
    | 'battery-low'
    | 'battery-ok'
    | 'off-track'
    | 'on-track'
    | 'glitch'
    | 'rebaseline'
    /** (SlotForge Grid) the rising edge of a lane-change button (b9.5 up, b9.6 down), of both in one record (R9), of the round button (b9.7) */
    | 'lane-up'
    | 'lane-down'
    | 'lanes-both'
    | 'round';
  /** what a CarTracker makes of the records of its car */
  interface OxigenEvent {
    type: OxigenEventType;
    id: number;
    /** host time (ms) of the record or the tick */
    atMs: number;
    /** the accepted lap total after the event */
    laps: number;
    /** lap: laps credited (1, or more when laps were missed), of which missed had no record */
    step?: number;
    missed?: number;
    /** lap: the lap time by the chosen source; null when laps were missed, after a controller reset, or unknown */
    lapMs?: number | null;
    source?: 'timer' | 'field' | null;
    /** lap: both measurements, for the logs (fieldMs from the controller's lap field, deltaMs from the dongle race timer) */
    fieldMs?: number | null;
    deltaMs?: number | null;
    instantCs?: number;
    shortLaps?: boolean;
    /** lap: the lap field was 0 (the controller was reset) */
    resetLap?: boolean;
    /** lap: it was accepted only when a second record confirmed it */
    confirmed?: boolean;
    /** lap: the race state the tracker was told when the lap came (laps in a pause are the caller's decision) */
    raceState?: OxigenRaceState | null;
    /** lap: the first lap after a pause ended, and more than one lap at once */
    burst?: boolean;
    /** lap: (SlotForge Grid, O10) the mean of the power byte (b7, trigger or PWM, 0–127) over the records since the last lap; null when none came */
    meanPower?: number | null;
    /** lap: (SlotForge Grid, O11/O12) the power byte of each of those records, in their order (the lap's trigger trace) */
    powers?: number[];
    /** trackcall: the round button's own bit came with it; false: a controller that sends the press only as a call (the Power Amplifier module) */
    round?: boolean;
    /** glitch and rebaseline: the doubtful total and why */
    value?: number;
    reason?: string;
  }
  interface OxigenTrackerOptions {
    /** no record for longer than this means the controller is offline (15 s) */
    offlineMs?: number;
    /** the lap time to give: the dongle race-timer delta (default) or the controller's lap field */
    lapTime?: 'timer' | 'field';
    layout?: OxigenLayout;
  }
  /** what a CarTracker knows about its car */
  interface OxigenCarStatus {
    id: number;
    laps: number | null;
    pending: number | null;
    inPit: boolean;
    onTrack: boolean;
    batteryLow: boolean;
    power: number;
    firmware: OxigenFirmware | null;
    /** (R1) the last version each owner reported (b8 bit 7): the controller's and the car's, kept apart */
    fwController: OxigenFirmware | null;
    fwCar: OxigenFirmware | null;
    /** (R11) b0.0 of the last record: the car was just reset (held about 2 s) */
    reset: boolean;
    lastSeenAt: number | null;
    lastInstantCs: number | null;
    offline: boolean;
    glitches: number;
  }

  // ---- the virtual dongle (renderer/oxigensim.ts) ----
  interface OxigenSimCarSpec {
    id: number;
    lapMs: number;
    noise: number;
    /** (phase 7) a car without a driver: it drives at the minimum speed it is sent (lapMs at minimum speed 64), and stands at 0 */
    ghost?: boolean;
    /** a controller with the Power Amplifier module: its round button arrives only as a track call, and it reports no low battery */
    pa?: boolean;
    /** (R1) the car's own firmware (the records carry it in turn with the controller's); null: the car never reports one */
    carFirmware?: { major: number; minor: number } | null;
    /** the controller's firmware (default 4.16; a v3 dongle 3.16): below 4.15 it holds no minimum lap time */
    firmware?: { major: number; minor: number };
  }
  interface OxigenSimOptions {
    /** how many cars (IDs 1..n), or each car */
    cars?: number | OxigenSimCarSpec[];
    now?: () => number;
    random?: () => number;
    /** the version reply (4.15) */
    version?: [number, number];
    /** the dongle is not activated: it answers ACTIVENOT */
    activated?: boolean;
    layout?: OxigenLayout;
    /** the yellow dongle: records only after each PC frame, up to 3, behind a length byte */
    yellow?: boolean;
    /** dongle 4.01/4.10a without the fourth 0x06: an XOR byte after every record */
    crc?: boolean;
    /** laps made in a pause: held and sent at once on resume (burst, the default), or sent at once (live) */
    pauseLaps?: 'burst' | 'live';
    /** (SlotForge Grid, O11/O15) drivers on the controllers: a trigger that follows the lap (full on the straights, lifts for the corners,
     * each driver a little different) and now and then a lane-change press; without it the trigger is the car's power (0x50) */
    drive?: boolean;
  }
  interface OxigenSimCar extends OxigenSimCarSpec {
    laps: number;
    /** the total the records show (held in a pause) */
    shownLaps: number;
    lapTicks: number;
    instantCs: number;
    lastCrossCs: number;
    next: number | null;
    remaining: number | null;
    inPit: boolean;
    onTrack: boolean;
    batteryLow: boolean;
    offline: boolean;
    resetUntil: number;
    linkUntil: number;
    callUntil: number;
    zeroNext: boolean;
    shortNext: boolean;
    shortLaps: boolean;
    missNext: number;
    glitchNext: number | null;
    firmware: { major: number; minor: number; owner: 'controller' | 'car' };
    /** (SlotForge Grid, O10) the trigger the records report while the car drives (0–127; default 0x50) */
    power?: number;
    carFirmware: { major: number; minor: number; owner: 'controller' | 'car' } | null;
    fwTurn: number;
    /** (race rules) the buttons held until (sim time) */
    upUntil: number;
    downUntil: number;
    roundUntil: number;
    /** lane changes made (a press while the lanes are locked makes none) */
    laneChanges: number;
    /** a car herded with a forced lane: when it started (it reaches the pit lane after PIT_TURN_MS) */
    herdAt: number | null;
  }
  interface OxigenSimPort {
    virtual: true;
    getInfo: () => { usbVendorId: number; usbProductId: number; virtual: true };
    open: (options?: unknown) => Promise<void>;
    close: () => Promise<void>;
    setSignals: (signals?: unknown) => Promise<void>;
    getSignals: () => Promise<{ clearToSend: boolean; dataSetReady: boolean; dataCarrierDetect: boolean; ringIndicator: boolean }>;
    readable: ReadableStream<Uint8Array> | null;
    writable: WritableStream<Uint8Array> | null;
    sim: OxigenSim;
  }
  interface OxigenSim {
    cars: OxigenSimCar[];
    state: OxigenRaceState;
    synced: boolean;
    timerCs: number;
    layout: OxigenLayout;
    sent: number;
    /** every PC frame, read back (the last 200) */
    txLog: OxigenTx[];
    /** the last value of each command: global by code, individual by "id:code" */
    commands: Record<string, number>;
    maxSpeed: number;
    /** (race rules) the last frame was state 15: a lane-change press changes no lane */
    lanesLocked: boolean;
    /** (R3) command 4, global: 0-3 (3 = full, the default) */
    rfPower: number;
    /** (R2 B) how often the dongle's own reset (DONGLERST) came */
    reboots: number;
    onData: (f: (bytes: Uint8Array) => void) => () => boolean;
    write: (bytes: ArrayLike<number>) => void;
    tick: (t?: number) => void;
    car: (id: number) => OxigenSimCar | undefined;
    /** injections, as on a real track */
    lap: (id: number) => void;
    pit: (id: number, on?: boolean) => void;
    reset: (id: number) => void;
    link: (id: number) => void;
    trackCall: (id: number) => void;
    battery: (id: number, low?: boolean) => void;
    offline: (id: number, off?: boolean) => void;
    deslot: (id: number, off?: boolean) => void;
    /** (oXigen "On the track") a controller switched on: added when the dongle has not heard it yet (laps: the total it counted before) */
    switchOn: (id: number, o?: { laps?: number; lapMs?: number; noise?: number }) => OxigenSimCar;
    /** the controller is switched off: it sends nothing any more */
    switchOff: (id: number) => void;
    miss: (id: number, n?: number) => void;
    glitch: (id: number, total: number) => void;
    shortLap: (id: number) => void;
    /** (SlotForge Grid, O10) the trigger a car's records report while it drives (0–127) */
    throttle: (id: number, power: number) => void;
    /** (SlotForge Grid, the five-slot rule: OPP §4, I:F; T22) the command codes each car's queue holds ("id" → codes; global codes count in every car) */
    queues: Record<string, number[]>;
    /** commands the dongle dropped because the car's five slots were full: "id:code" */
    dropped: string[];
    /** (race rules) a driver presses a button for ms (400): an arrow, both arrows, or the round button */
    press: (id: number, button: 'up' | 'down' | 'both' | 'round', ms?: number) => void;
    /** command 1 for a car: the lower of the global and its own value (null: none sent) */
    pitSpeedOf: (id: number) => number | null;
    /** command 3 for a car: the minimum speed (0-127) and the forced lane */
    minSpeedOf: (id: number) => { speed: number; lane: 'up' | 'down' | null };
    /** the top speed the car can reach now (0-255) */
    speedOf: (id: number) => number;
    asPort: (tickMs?: number) => OxigenSimPort;
  }
}
