// SlotForge Grid: what the app remembers of the Slot.it oXigen dongle (renderer/oxigenui.ts), and the shapes of its link (renderer/oxigenlink.ts).
// The settings are added to SF.Settings here (types/shared/settings.d.ts stays as it is).
declare namespace SF {
  /** the oXigen race options of App Settings › Timing Hardware › oXigen dongle › Race settings */
  interface OxigenOptions {
    /** the maximum speed of every car while racing, 0-255 (255: no limit) */
    maxSpeed?: number;
    /** laps that arrive while the race is paused (or under a red flag): not counted, with a counter (drop), or added when the race resumes (count) */
    pauseLaps?: 'drop' | 'count';
    /** the race state when no race is on: the cars stopped (stop), or free driving (free race, the laps are ignored) */
    idle?: 'stop' | 'free';
    /** the lap time to use: the dongle race-timer delta (timer) or the controller's lap field (field) */
    lapTime?: 'timer' | 'field';
    /** (R3) the radio power of the controllers, command 4 (global): 3 full (the default), 2 reduced, 1 low, 0 lowest; for two tracks in one room */
    rfPower?: number;
  }
  interface Settings {
    /** the oXigen dongle that was chosen, by its USB numbers: it connects by itself at start */
    oxDevice?: { vid: number; pid?: number };
    oxOptions?: OxigenOptions;
    /** (oXigen speed effects O8) the driver levels' top and minimum speed (%), by level key; a level not here keeps its standard numbers */
    ccLevelTable?: Record<string, { pct?: number; min?: number }>;
  }
  /** the link as the race binding uses it (OxigenLink.bindRace; a test can give a fake) */
  interface OxigenRaceLink {
    connected: boolean;
    synced: boolean;
    on(cb: (e: OxigenEvent) => void): () => void;
    onStatus(cb: (connected: boolean) => void): () => void;
    /** the race state to send: merged into the current one; a frame goes out only when it differs from the last one */
    setState(tx: Partial<OxigenTxState>): boolean;
    /** (SlotForge Grid, car control) a command for one car by its controller ID; absent on a link that cannot send them */
    carCommand?(id: number, code: OxigenCommandName, value: number): boolean;
    /** (race rules) a command for every car (pit-lane speed, a global minimum speed, the radio power); absent on a link that cannot send them */
    globalCommand?(code: OxigenCommandName, value: number): boolean;
    /** a car's top speed (command 2) still waits to go out for the first time; absent on a link that sends at once */
    speedWaits?(): boolean;
    /** a line for the capture log */
    note?(text: string): void;
    /** the dongle's firmware, once it answered the version question (4.15: major 4, minor 15) */
    version?: { major: number; minor: number; text: string } | null;
    /** (SlotForge Grid) every car the dongle has reported: its link, battery flag and last record (the race puts them on the cars, car.dev) */
    cars?(): OxigenCarRow[];
    /** (SlotForge Grid, oXigen speed) a command for every car (byte 3–4): the global brake */
    globalCommand?(code: OxigenCommandName, value: number): boolean;
    /** (the five-slot rule) the command codes the dongle holds for this controller (its own and the global ones), and whether one more fits */
    slotsOf?(id: number): number[];
    slotFree?(id: number, code: OxigenCommandName): boolean;
  }
  /** one car as the link knows it (the Cars table of the page) */
  interface OxigenCarRow {
    id: number;
    /** a record came within the offline time */
    online: boolean;
    laps: number | null;
    inPit: boolean;
    onTrack: boolean;
    batteryLow: boolean;
    /** the controller's firmware (else the last one seen) */
    firmware: string;
    /** (R1) the controller's and the car's firmware, apart ('' not reported yet) */
    fwController: string;
    fwCar: string;
    /** (R11) the car was just reset (b0.0, held about 2 s) */
    reset: boolean;
    lastSeenAt: number | null;
    lastLapMs: number | null;
    glitches: number;
    resets: number;
    /** (SlotForge Grid, O11) the power byte of its last record (the trigger, 0-127) */
    power?: number;
  }
  /** what a race binding counts (the page and the tests read it) */
  interface OxigenRaceCounts {
    /** laps held while paused, waiting for the resume */
    held: number;
    /** laps that arrived while paused and were not counted */
    dropped: number;
    /** laps that arrived while paused and were added on resume */
    added: number;
    /** laps credited without a record of their own (the lap total jumped) */
    missed: number;
  }
  /** (race rules, oxigenlink.ts rules()) what the rules do now, for Race Control (OxigenRules.rcHtml) */
  interface OxigenRulesStatus {
    racing: boolean;
    paced: boolean;
    pacePct: number;
    lanesLocked: boolean;
    laneButtons: boolean;
    auto: { on: boolean; ms: number };
    startYellow: boolean;
    power: number;
    setPower: number;
    pit: number | null;
    push: 'off' | 'gap' | 'button';
    pushField: number;
    bringPct: number;
    bringIn: { can: boolean; on: boolean; onTrack: number };
    sent: number[];
    /** the radio link and the firmware of each car (raceextras.ts linkHtml) */
    radio: { i: number; lost: number; power: number; ctl: string; car: string }[];
    /** the speed (%) a car sent to the pit lane drives at now, and the cars past the entry: stopped, or leaving */
    sendPct: number;
    held: { i: number; leaving: boolean }[];
    /** pit: it was lifted in the pit lane, where the dongle still sees it */
    offTrack: { i: number; num: number; ms: number; pit?: boolean }[];
  }
}
