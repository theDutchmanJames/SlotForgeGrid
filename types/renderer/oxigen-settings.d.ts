// SlotForge Digital: what the app remembers of the Slot.it oXigen dongle (renderer/oxigenui.ts), and the shapes of its link (renderer/oxigenlink.ts).
// The settings are added to SF.Settings here (types/shared/settings.d.ts stays as it is).
declare namespace SF {
  /** the oXigen race options of App Settings › Timing Hardware › oXigen dongle › Race settings */
  interface OxigenOptions {
    /** how laps in the pit lane count: at the pit entry (the dongle's default), at the exit (not yet checked on hardware) or not at all */
    pit?: OxigenPitRule;
    /** the maximum speed of every car while racing, 0-255 (255: no limit) */
    maxSpeed?: number;
    /** the maximum speed under a yellow flag, 0-255 */
    paceSpeed?: number;
    /** laps that arrive while the race is paused (or under a red flag): not counted, with a counter (drop), or added when the race resumes (count) */
    pauseLaps?: 'drop' | 'count';
    /** the race state when no race is on: the cars stopped (stop), or free driving (free race, the laps are ignored) */
    idle?: 'stop' | 'free';
    /** the lap time to use: the dongle race-timer delta (timer) or the controller's lap field (field) */
    lapTime?: 'timer' | 'field';
  }
  interface Settings {
    /** the oXigen dongle that was chosen, by its USB numbers: it connects by itself at start */
    oxDevice?: { vid: number; pid?: number };
    oxOptions?: OxigenOptions;
  }
  /** the link as the race binding uses it (OxigenLink.bindRace; a test can give a fake) */
  interface OxigenRaceLink {
    connected: boolean;
    synced: boolean;
    on(cb: (e: OxigenEvent) => void): () => void;
    onStatus(cb: (connected: boolean) => void): () => void;
    /** the race state to send: merged into the current one; a frame goes out only when it differs from the last one */
    setState(tx: Partial<OxigenTxState>): boolean;
    /** (SlotForge Digital, car control) a command for one car by its controller ID; absent on a link that cannot send them */
    carCommand?(id: number, code: OxigenCommandName, value: number): boolean;
    /** a line for the capture log */
    note?(text: string): void;
    /** the dongle's firmware, once it answered the version question (4.15: major 4, minor 15) */
    version?: { major: number; minor: number; text: string } | null;
    /** (SlotForge Digital) every car the dongle has reported: its link, battery flag and last record (the race puts them on the cars, car.dev) */
    cars?(): OxigenCarRow[];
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
    firmware: string;
    lastSeenAt: number | null;
    lastLapMs: number | null;
    glitches: number;
    resets: number;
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
}
