// The race as the engine keeps it (renderer/engine.ts createRace), and the small objects the race systems pass around. docs/typescript-plan.md,
// phase 8: written from the code that makes them and checked against what the full test suite saw at run time. Global types: SF.Car, SF.RaceEvent ...
declare namespace SF {
  /** (race systems) one incident of a car in its incident ledger (renderer/incidentledger.ts) */
  interface LedgerEntry {
    /** a deslot, a contact (two cars off the slot within 0.6 s), a pass through the pit lane (in to out), a standstill in the pit lane */
    k: 'deslot' | 'contact' | 'pit' | 'stand';
    /** when it began (the race page's clock, ms) */
    at: number;
    /** the lap it began in (0-based: the car's laps at that moment) */
    lap: number;
    /** device: the timing device reported it; estimate: worked out from the timing (a slow sector or a slow lap) */
    src: 'device' | 'estimate';
    /** how long it lasted (ms): off the slot, in the pit lane, standing still; an estimated deslot: the time it lost. Absent: not known */
    ms?: number;
    /** it has not ended yet (its ms is filled in when it ends) */
    open?: true;
    /** an estimated deslot: from a slow sector (Check Lanes) or a slow lap */
    how?: 'sector' | 'lap';
    /** a slow sector: its number (1-based) */
    sector?: number;
    /** a contact: the other car (its index in the race) */
    with?: number;
  }
  /** (race systems) the incident ledger of a car (renderer/incidentledger.ts): every race system reads it */
  interface CarLedger {
    /** the incidents, in the order they began */
    e: LedgerEntry[];
    /** what a clean lap is judged by: 'device' (the oXigen on-track bit) or 'sector' (Carrera Check Lanes); absent: nothing, the older rules decide */
    sig?: 'device' | 'sector';
    /** the laps that are not clean (0-based, in order): a deslot, a contact, a flag or a pit-lane pass */
    x: number[];
    /** the laps in which a flag was up (0-based) */
    f?: number[];
    /** the laps in which the car was in the pit lane at some time (0-based), also without a stop */
    p?: number[];
    /** per lap (0-based) the trigger (oXigen): [mean %, share of the records at full trigger %]; null for a lap without records */
    tr?: ([number, number] | null)[];
  }
  /** (race systems) a car's incident ledger in short, saved with its result (Standing.ledger) and sent to Live Race (as LedgerLive): only
   * the figures above 0 */
  interface LedgerSummary {
    /** deslots, and how many of them were estimated (Carrera: a slow sector or a slow lap) */
    deslots?: number;
    estimated?: number;
    /** the time off the slot of the deslots whose time is known, and the longest (ms) */
    offMs?: number;
    longestMs?: number;
    contacts?: number;
    /** passes through the pit lane, standstills in it and their time (ms) */
    pits?: number;
    stands?: number;
    standMs?: number;
    /** the laps that were not clean (only where a device or the Check Lanes judge it) */
    notClean?: number;
  }
  /** (race systems) what Live Race gets of a car's ledger: the summary and what is open now */
  interface LedgerLive extends LedgerSummary {
    off?: true;
    inPit?: true;
    standing?: true;
  }
  /** (race systems) what a sector a car closed says (IncidentLedger.sectorCheck, Carrera Check Lanes): its number (1-based), its time and the
   * car's best of it (ms; null: none yet), whether it closed the car's lap, and whether it is over 3 × the best (a deslot in it) */
  interface LedgerSectorCheck {
    sector: number;
    ms: number;
    best: number | null;
    closed: boolean;
    slow: boolean;
  }
  /** (race systems) a car's incident ledger with the questions a race system asks (IncidentLedger.view, engine R.ledgerOf). lap: from that
   * lap on (0-based); now: an open incident counts until then */
  interface LedgerView {
    entries(): LedgerEntry[];
    deslotsSince(lap?: number): LedgerEntry[];
    deslotsOfLap(k: number): LedgerEntry[];
    offTimeOf(x: LedgerEntry, now?: number): number | null;
    contacts(lap?: number): LedgerEntry[];
    pitPasses(lap?: number): LedgerEntry[];
    standstills(lap?: number): LedgerEntry[];
    standstillMs(lap?: number, now?: number): number;
    offSince(): number | null;
    inPitSince(): number | null;
    standingSince(): number | null;
    triggerOfLap(k: number): { mean: number; full: number } | null;
    lanesOfLap(k: number): number | null;
    cleanLap(k: number): boolean | null;
    /** a device or the Check Lanes judge the clean laps of this car */
    judged(): boolean;
  }
  /** (race systems) a line of the race setup's "What an incident costs" summary (IncidentLedger.costs): the system it belongs to, the incident
   * and its cost in words */
  interface IncidentCostLine {
    system: string;
    incident: string;
    cost: string;
  }
  /** (race systems) what a cost line is given: the race setup, and a lookup of the records it refers to (a table's record by id) */
  interface IncidentCostInput {
    setup: Partial<RaceSetup>;
    find(table: string, id: unknown): Record<string, unknown> | null;
    /** the track of the setup, when it is known */
    track?: Partial<Track> | null;
  }
  /** (SlotForge Grid) a car's sector times (renderer/sectortimes.ts car): per sector (1..n) the split of the lap that runs (cur), of the
   * last lap (last; null before the first lap), the car's best (best), their sum (theo: the theoretical best lap), and its laps with splits */
  interface CarSplits {
    n: number;
    cur: (number | null)[];
    last: (number | null)[] | null;
    best: (number | null)[];
    theo: number | null;
    laps: number;
    /** (1.1.2) the sector the car drives now (k: 0-based) and when it entered it (the race's clock); null between a pause and its next finish */
    run?: { k: number; at: number } | null;
  }
  /** (Scalextric Pro, the speed trap) a car's real speed at the line (metres per second), of its laps: the last one, the highest, all added up
   * and how many */
  interface CarTrap {
    last: number;
    best: number;
    sum: number;
    n: number;
  }
  /** (SlotForge Grid) what the timing device reports about a car, set by its binding (oxigenlink.ts, carrerarace.ts) and sent to the second
   * screens: oXigen the controller's link (on: a record within 15 s; off: silent; '': never seen), the seconds since its last record and its
   * battery-low flag (a yes/no: no level exists); Carrera the Control Unit's fuel (0–15) when the race uses it, else null */
  interface CarDevice {
    kind: 'oxigen' | 'carrera' | 'arcpro';
    /** (ARC Pro, docs/previews/arc-pro-in-grid.html 4A) a lap that may have been missed waits for the Race Director (its lap number; null: not
     * counted yet) */
    missed?: number | null;
    /** (ARC Pro) the car is in a pit stop (the brake button) */
    pitStop?: boolean;
    link?: 'on' | 'off' | '';
    ago?: number | null;
    low?: boolean;
    fuel?: number | null;
    /** (Carrera, C2) the fuel used per lap (of 14), measured since the car last refuelled */
    drop?: number | null;
    /** (Carrera, C2) the laps the fuel lasts */
    lapsLeft?: number | null;
    /** (Carrera, C2, C15) the box call: 'now', 'soon' (in boxIn laps), 'ok', 'end' (enough to the end), 'refuel', 'empty' (no laps count) */
    box?: '' | 'now' | 'soon' | 'ok' | 'end' | 'refuel' | 'empty';
    boxIn?: number | null;
    /** (Carrera, C2) refuelling in the pit lane, from → to */
    refuel?: { from: number; to: number } | null;
    /** (Carrera, C16) the starting fuel chosen on the armed grid */
    start?: number | null;
    /** (Carrera, C1) why host throttle holds the car still ('Service Stop', 'retired', 'time is up', 'red flag') */
    held?: string;
    /** (Carrera) SlotForge drives the car through the pit lane (the pit limiter) */
    limiter?: boolean;
    /** (Carrera, C21) the speed level a slow-down holds it at */
    slow?: number;
    /** (oXigen, R11) the car on the track (b7.7: 'on', 'off'; '' not known), how long it has been off (s), just reset (b0.0, ~2 s), in the pit lane */
    track?: 'on' | 'off' | '';
    off?: number | null;
    reset?: boolean;
    pit?: boolean;
    /** (the race rules) sent to the pit lane (R6), seconds of push left (O14), pushes left (O14 button), lane-change presses (O15) */
    send?: boolean;
    /** (R6) it was sent there and is past the pit entry: stopped until Race Control lets it go, or leaving at the pit-lane speed */
    sentIn?: 'stop' | 'leave';
    push?: number | null;
    pushes?: number | null;
    /** (KERS) how full it is: 0-100 in steps of 5, 100 only when it can be used */
    kers?: number;
    lanes?: number;
  }
  /** (SlotForge Grid, O12, devicestats.ts) the trigger records of a race added up: how many, their sum (0-127 each), how many at full trigger,
   * the lifts (a fall from high to low trigger), the laps they came with, and whether the trigger is high now (the next fall is a lift) */
  interface TriggerAcc {
    n: number;
    sum: number;
    full: number;
    lifts: number;
    laps: number;
    armed: boolean;
  }
  /** (O11) one lap of trigger: the lap (0-based), its time (ms; 0 not known) and the trigger of each record (0-127) */
  interface TriggerTrace {
    lap: number;
    ms: number;
    p: number[];
  }
  /** (SlotForge Grid, O7) a slow-down penalty on a car: slow to pct until it has driven `until` laps (engine.ts R.assign, effect 'slow') */
  /** (race systems) the penalty rules' state of a car (penaltyrules.ts) */
  interface CarPenaltyState {
    /** the deslots counted when the repeat offender last struck */
    rep?: number;
    /** places gained under yellow to give back: the car passed, and the lap */
    back?: { car: number; lap: number }[];
    /** a jump start was seen (before the race started), and whether its rule was applied */
    jump?: boolean;
    jumpDone?: boolean;
    /** the stop (blockAt) whose work the device holds, and the kinds of work held in it so far (each once a stop) */
    held?: number;
    hk?: string[];
  }
  /** (crossorder.ts) a question about a car: is car `by`, which crossed the line for its lap n at t (a lap begun at `from`), ahead of it? It waits on
   * that car until its own crossing of lap n is known, or cannot come any more */
  interface PlaceWait {
    /** who judges the answer: 'yellow' and 'back' (penaltyrules.ts), 'sc' (safetycar.ts) */
    k: string;
    by: number;
    n: number;
    t: number;
    from: number;
    /** only that car's next sector or crossing answers it */
    wait?: boolean;
    /** ('back') the lap the place was gained in; ('sc') the lap was all under the Safety Car */
    lap?: number;
    judged?: boolean;
  }
  /** (crossorder.ts) how late a device reports a crossing and how close two crossings can be told apart (ms) */
  interface CrossClock {
    late: number;
    close: number;
  }
  interface CarSlowPenalty {
    pct: number;
    until: number;
    name: string;
  }
  /** (SlotForge Grid, oxigenrules.ts) the race rules' speed source of a car for car control: a slow-down penalty or the push-to-pass field cap */
  interface CarRuleSlow {
    src: string;
    pct: number;
    /** laps left (a penalty) */
    left?: number;
  }
  /** (SlotForge Grid, oXigen speed effects O8) a driver's level as a car carries it (carcontrol.ts levelEntry): top speed and minimum speed (%) */
  interface CarLevel {
    key: string;
    name: string;
    pct: number;
    min: number;
  }
  /** (SlotForge Grid, R5) what the Race Director set for one car by hand on Race Control (carcontrol.ts setManual): percentages, unset = none */
  interface CarManual {
    max?: number;
    min?: number;
    brake?: number;
    pit?: number;
    /** the lane change command 3 forces while the minimum speed drives the car: the up or down arrow; '' none */
    lane?: '' | 'up' | 'down';
  }
  /** (SlotForge Grid) one reason of a car's limit (carcontrol.ts): its source, the % it allows, the signed % of a BoP / weather / tyre / fuel
   * weight effect, the level's name */
  interface CarControlSource {
    src: string;
    pct: number;
    delta?: number;
    name?: string;
  }
  /** (SlotForge Grid) everything car control sends one car (carcontrol.ts settingsOf), kept on the car as car.ccLimit by the oXigen binding */
  interface CarControlState {
    /** what the car really gets, in % of full speed (its own limit × the track power) */
    pct: number;
    /** its own limit alone */
    cap?: number;
    why: CarControlSource[];
    brake: number;
    brakeWhy: CarControlSource[];
    min: number;
    minSrc: string;
    lane: '' | 'up' | 'down';
    pit: number;
    values: { maxSpeed: number; minSpeed: number; brake: number; pitSpeed: number };
    /** (oxigenlink.ts) the dongle's command slots this car uses (of 5), and a command that found no slot */
    slots?: number;
    full?: string;
  }
  /** (SlotForge Grid, phase 7) the laps a car beat the ghost on (virtualrival.ts beat): beaten of driven, and the last ones as '1' (beaten)
   * and '0', oldest first (at most 20) */
  interface CarGhostBeat {
    laps: number;
    driven: number;
    recent: string;
  }
  /** a car in the race (engine.ts carState, on top of its entry), with what the race systems add while it runs. (A car restored from an
   * older snapshot, engine.ts R.restore, is its entry plus what the snapshot kept: the code reads the lists with a `|| []` fallback, keep it.) */
  interface Car extends RaceEntry {
    laps: number[];
    /** (SlotForge Grid) the sector times from the Check Lanes (renderer/sectortimes.ts), set by the race while the device reports them */
    splits?: CarSplits;
    /** (Scalextric Pro) the speed trap at the line, and the speed of each lap (0-based, metres per second; none: not measured) */
    trap?: CarTrap;
    trapLaps?: (number | undefined)[];
    /** (SlotForge Grid) what the timing device reports about the car (CarDevice) */
    dev?: CarDevice;
    /** (race systems DP4) what the car's damage level does to its top speed and brake (damage.ts capOf), set by the engine */
    dmgCap?: DamageCap | null;
    /** (race systems DP8) oXigen: the pit-lane speed (%) of a car with a drive-through to serve */
    dtPit?: number | null;
    /** (race systems) the penalty rules' state of the car (penaltyrules.ts) */
    dpen?: CarPenaltyState;
    /** (crossorder.ts) the last crossings of the line: the laps driven then, and when; the places other cars may have gained on this one */
    xt?: [number, number][];
    xw?: PlaceWait[];
    /** (SlotForge Grid, O7) a slow-down penalty that runs */
    slowPen?: CarSlowPenalty | null;
    /** (Scalextric Pro) the laps that may hold a missed crossing and were slower than the deslot time: lap index → ms over the best (R.slowLap) */
    doubtLaps?: Record<number, number | null>;
    /** (SlotForge Grid, raceextras.ts) fuel in %, low, tyre changes [made, asked], off-tracks: what the race screen shows by itself */
    rx?: { f?: number; low?: boolean; t?: [number, number]; o?: number };
    /** the tyre changes the Race Director ticked */
    tyTicks?: number;
    /** (SlotForge Grid, missingcars.ts) it has not crossed the line for much longer than its usual lap */
    missing?: boolean;
    /** (SlotForge Grid, oxigenrules.ts) the race rules' speed cap of the car (carcontrol.ts reads it) */
    ruleSlow?: CarRuleSlow | null;
    /** (SlotForge Grid, O17/R11) the laps (0-based) that hold a short lap, and the laps after a controller reset (oXigen) */
    oxShort?: number[];
    oxReset?: number[];
    /** (SlotForge Grid, O15) the lane-change button presses: up, down, and per lap (0-based, the lap being driven) */
    laneChanges?: { up: number; down: number; perLap: number[] };
    /** (race systems) the incident ledger (renderer/incidentledger.ts): deslots, contacts, pit-lane passes and standstills, the trigger per
     * lap and the laps that are not clean */
    ledger?: CarLedger;
    /** (race systems) a viewer's copy of a car: the ledger in short (liveshare.ts) and the laps that are not clean */
    ledgerLive?: LedgerLive;
    unclean?: number[];
    /** (SlotForge Grid, phase 7) the laps the car beat the ghost on */
    ghostBeat?: CarGhostBeat;
    /** per lap: it was slower than the deslot time */
    bad: boolean[];
    points: number;
    undoPoints: number;
    dq: boolean;
    pending: PendingPenalty[];
    served: ServedPenalty[];
    extraMs: number;
    specialLaps: number;
    penaltyPitTiers: number[];
    adjMs: number;
    adjLaps: number;
    adjPoints: number;
    /** lap numbers (0-based) */
    invalid: number[];
    removed: number[];
    yellowFast: number[];
    pitLaps: number[];
    swapLaps: number[];
    /** points for a late swap that moving a swap in the review gave, or took back (negative) */
    lateMoved?: number;
    redLaps?: number[];
    resumedLaps?: number[];
    /** Push and Save: per lap, what the car did (null: nothing) */
    ps: (PushSaveLap | null)[];
    psNow: PushSaveNow | null;
    /** lap times that count for the Push and Save pace */
    psPace: number[];
    psRec?: unknown;
    /** the fuel a lap used (the last 20 laps) */
    fuelSamples: { lap: number; used: number }[];
    servedNow: boolean;
    last: number;
    total: number;
    best: number | null;
    done: boolean;
    place: number;
    retired: boolean;
    retiredAt?: number | null | true;
    retiredBy?: string;
    sector: number | null;
    secOrder: number | null;
    secAt: string;
    fuel: number;
    outOfFuel: boolean;
    bop: number;
    bopHold: boolean;
    bopTo: number | null;
    /** the tyre the car came with, and the one it has on */
    tyreOwn: string;
    tyre: string;
    wx: number;
    wxDue: { kind: string; lap: number } | null;
    twLife: number;
    tw: number;
    twStops: number;
    twDoneAt: number | null;
    /** lap times that count for the tyre pace */
    twPace: number[];
    twPaceNow: unknown;
    twNext?: string;
    twSets?: Record<string, number>;
    twCalled?: unknown[];
    twMs?: number;
    /** Tyre Wear's stints (made on the first lap that needs one) */
    twS?: TyreStint[];
    twTemp?: number;
    twTempAt?: number;
    twTempWear?: number;
    /** when the car stopped on the pit sensor (null: it is not in the pits) */
    blockAt: number | null;
    pit: PitStop | null;
    pits: LastPit[];
    lastPit: LastPit | null;
    pitHold?: PitHold | null;
    pitSensor?: boolean | null;
    pitSensorAt?: number;
    pitRearm?: boolean;
    /** (review) the time of the crossings dropped since the last lap that counted (a device's next measured lap misses it) */
    dropMs?: number;
    pitFuelLevel?: number;
    outlap: boolean;
    rndPitExit: boolean;
    started: boolean;
    swapLost: number;
    dmg: number;
    dmgTotal: number;
    dmgLvl: number;
    dmgDue: number | null;
    dmgOut: string;
    dmgWas?: Record<string, unknown> | null;
    repairs: Repair[];
    repairMs: number;
    repairedAt: number | null;
    fail?: CarFailure | null;
    failN?: number;
    failures?: Repair[];
    failMs?: number;
    failOut?: string;
    failWas?: Record<string, unknown> | null;
    flPlan?: { k: number; at: number }[] | null;
    /** Endurance: the stints of a car with a roster (null: one driver) */
    en: EnduranceCar | null;
    enSwapAt?: number | null;
    enSwapDoneAt?: number;
    /** Resources: per job, the stop (blockAt) it was blocked in */
    resourceBlocks?: Record<string, number | null>;
    resourceBlocked?: string;
    resourceStarted?: boolean;
    resumed?: boolean;
    redInterrupted?: boolean;
    pausedLap?: boolean;
    /** a rule plugin's lap: its time, how it scaled fuel and tyre use, and the top speed (%) it asked for (SlotForge Grid: the rule's
     * speed cap, read by car control, carcontrol.ts 'rule') */
    pluginLaps?: { timeMs: number; fuelMultiplier?: number; tyreMultiplier?: number; speedCap?: number }[];
    /** (Live Race, liveshare.ts) the rule plugin's speed cap after the last lap, sent instead of pluginLaps; null: none */
    ruleCap?: number | null;
    /** per lap: it counts for the Push and Save pace (ps), the tyre pace (tw) */
    paceEligibility?: { ps: boolean; tw: boolean }[];
    dqWasRetired?: boolean;
    dqWasDone?: boolean;
    /** the penalty points disqualified the car (engine.ts addPoints) */
    dqPoints?: boolean;
    dnfUndone?: number | true | null;
    msUsed?: string[];
    msDone?: boolean;
    msDq?: boolean;
    /** the Safety Car factor on the refuelling speed */
    scf?: number;
    /** Resources: the account the tyres were taken from */
    resourceTyreAccount?: string;
    /** (SlotForge Grid, oXigen speed effects) the driver's level (O8), the Race Director's own values (R5), and what the binding sends (car control) */
    ccLevel?: CarLevel | null;
    ccManual?: CarManual;
    ccLimit?: CarControlState | null;
    /** (SlotForge Grid, O11) the controller's trigger now (%, 0-100 in steps of 5; oXigen b7, about three times a second) and the mean
     * trigger of the car's last lap (%); null or missing: not reported (Carrera, no record yet). Scalars: Live Race gets them with the car */
    thr?: number | null;
    thrLap?: number | null;
    /** (O12) the trigger records of the race added up (devicestats.ts), and the trace of its last and of its best lap (not sent to Live Race) */
    thrUse?: TriggerAcc;
    thrTrace?: { last: TriggerTrace | null; best: TriggerTrace | null };
    /** (O10) the fuel factors the trigger gave the laps (engine.ts, cfg.fuelThrottle): their sum and how many */
    thrFuel?: { sum: number; n: number };
    /** (SlotForge Grid) added to the race after it was made (R.join): a car that hopped in */
    added?: boolean;
    /** (SlotForge Grid) it joined the running race: the lap the leader was on, and when */
    joined?: { lap: number; at: number } | null;
    /** (a car also keeps what its entry brought: engine.ts copies the entry's fields onto it) */
    [extra: string]: unknown;
  }

  /** who drives in a lane (the race setup's entries, engine cfg.entries) */
  interface RaceEntry {
    /** the slot of the car (SlotForge Grid: its place in the grid, 0 … 38; on an analogue track it was the physical lane) */
    lane: number;
    /** (SlotForge Grid) the device key: an oXigen controller ID (1–39) or a Carrera car address (1–8), set by pairing */
    address?: number;
    /** (SlotForge Grid, O8) the driver level chosen for this race on the Home grid row ('' or missing: the driver's own) */
    level?: string;
    driverId?: string;
    driverName?: string;
    nickname?: string;
    callsign?: string;
    avatar?: string;
    flag?: string;
    carId?: string;
    carName?: string;
    carPicture?: string;
    /** (2026-12) the car's Car make, and the logo of that make (renderer/carmakers.ts) */
    carMake?: string;
    makeLogo?: string;
    carScale?: string;
    teamId?: string;
    teamName?: string;
    teamPicture?: string;
    asTeam?: boolean;
    /** a team entry: the names of its drivers */
    teamDrivers?: string[];
    participant?: number;
    raceClass?: string;
    /** Endurance: the drivers who share the car */
    roster?: RosterDriver[];
    tyre?: string;
    failureFactor?: number | string;
    damageFactor?: number | string;
    /** (Scalextric Pro) the car's own slowest and highest speed, null: not calibrated */
    arcSpeed?: { min: number; max: number } | null;
    /** (Scalextric Pro) the throttle curve of its driver (ArcProtocol.CURVES; missing: straight) */
    arcCurve?: string;
    virtualRival?: unknown;
    virtual?: boolean;
  }

  /** a driver of an Endurance roster */
  interface RosterDriver {
    id: string;
    name?: string;
    nickname?: string;
    callsign?: string;
    flag?: string;
    avatar?: string;
  }
  /** a stint on one set of tyres (Tyre Wear, engine.ts: twStint) */
  interface TyreStint {
    tyre: string;
    laps: number;
    m: number;
    worn: number;
    life: number;
  }
  /** a penalty a car has to serve in the pits (engine.ts: assign) */
  interface PendingPenalty {
    name: string;
    kind: string;
    seconds: number;
    extra: number;
    unserved: number;
    at: number;
    mandatory?: boolean;
    afterFinish?: boolean;
    /** a penalty of the ladder: its tier, and since when it counts */
    ladderTier?: number;
    since?: number;
    /** (race systems DP8) a drive-through served by a pass of the pit lane by this lap (laps driven); not served by then, a stop-go */
    dueLap?: number;
    /** (race systems) why it was given: 'repeat' (the repeat offender), 'jump' (a jump start), 'dt' (a drive-through not served in time) */
    why?: string;
  }
  interface ServedPenalty extends PendingPenalty {
    servedAt: number;
  }
  /** a pit stop that is going on (engine.ts: pitCheck) */
  interface PitStop {
    start: number;
    fuel0: number;
    full: boolean;
    rate?: number;
    tank?: number;
    systemJobs?: Record<string, boolean>;
    work?: { [job: string]: number | null };
    /** the penalties served in this stop (ms) */
    penaltyMs?: number;
  }
  /** a pit stop that is over */
  interface LastPit {
    at: number;
    duration: number;
    refuelled: number;
  }
  /** a car held in the pits by the Race Director (pithold.ts: begin) */
  interface PitHold {
    start: number;
    covered: boolean | null;
    removed: boolean;
    returned: boolean;
    departureAt: number | null;
    observedAt: number;
    extraMs: number;
    releaseNotBefore?: number;
  }
  /** a repair, or a failure that was dealt with (Damage System, Car Failures) */
  interface Repair {
    at: number | null;
    ms: number;
    name: string;
    points?: number;
    out?: string;
    lap?: number;
    cleared?: boolean;
  }
  /** the failure a car has now (Car Failures) */
  interface CarFailure {
    k: number;
    name: string;
    lap: number;
    due: number | null;
  }
  /** Endurance: a car's stints (endurance.ts: newCar) */
  interface EnduranceCar {
    d: string;
    stints: { d: string; ms0: number; l0: number; m0: number; ms1?: number; l1?: number; m1?: number }[];
    tot: Record<string, unknown>;
    mi: number;
    due: unknown;
    pen: number;
    nextId: string;
    picked: boolean;
    swaps: number;
    lost: boolean;
    warned: boolean;
    /** the average lap (ms) and the off-tracks of the driver at the wheel (null: none yet, or the device does not report them) */
    fig?: { avg: number | null; offs: number | null };
    /** a swap was put on another lap in the review */
    moved?: boolean;
    /** the laps that were taken out of the race: before lap l (0-based, as the laps are numbered now), and how long each took. The swaps keep their time on the race clock */
    cut?: { l: number; ms: number }[];
  }
  /** Push and Save: what a car does now (engine.ts: psNow) */
  interface PushSaveNow {
    p: number;
    k: string;
    t: number;
    f: number;
    w: string;
  }
  type PushSaveLap = PushSaveNow;

  /** something that happened in a race (engine.ts: log): the type says what; the other fields depend on it */
  interface RaceEvent {
    /** (swapshort) taken back: a swap put on another lap in the review gave the driver enough */
    undone?: boolean;
    type: string;
    /** the index of the car in the race (-1: none) */
    car: number;
    t: number;
    raceMs: number;
    lane: number;
    driverName: string;
    paddockAt?: number;
    action?: string;
    amount?: number;
    asked?: string;
    at?: number;
    automatic?: boolean;
    by?: string;
    delta?: number;
    dist?: number;
    driver?: string;
    dry?: number;
    due?: number | null;
    duration?: number;
    early?: boolean;
    effect?: string;
    extra?: number;
    flag?: string;
    from?: string;
    fromName?: string;
    how?: string;
    id?: number;
    kind?: string;
    lap?: number;
    laps?: number;
    len?: number;
    level?: number | string;
    life?: number;
    m?: number;
    missed?: string[];
    mode?: string;
    ms?: number;
    n?: number;
    name?: string;
    need?: number;
    next?: string;
    nextName?: string;
    note?: string;
    of?: number;
    ok?: boolean;
    onOwn?: boolean;
    out?: boolean;
    over?: boolean;
    pct?: number;
    percent?: number;
    plugin?: string;
    points?: number;
    refuelled?: number;
    reset?: boolean;
    rule?: string;
    seconds?: number;
    sets?: number;
    state?: string;
    stintLaps?: number;
    stintM?: number;
    stintMs?: number;
    stop?: boolean;
    stops?: number;
    target?: number;
    timeMs?: number;
    to?: string;
    toName?: string;
    total?: number;
    two?: boolean;
    tyre?: string;
    urgent?: boolean;
    was?: number | string;
    wet?: boolean;
    why?: string;
    within?: number;
  }

  /** a race as the engine runs it (engine.ts createRace's R): its state, and the methods the screens, the systems and the tests call. Methods
   * take a car's index (i) and a time (t, ms on the race's clock: performance.now() in the app). A member of a system is there only when the
   * race uses that system. */
  interface Race {
    cfg: Record<string, any>; // any: the race config race.ts builds; its many system parts are read by fixed names and not typed one by one
    type: string;
    status: 'ready' | 'running' | 'paused' | 'finished';
    t0: number;
    pausedAt: number;
    endAt: number;
    /** the race is over at t, and the device may still report crossings from before it (engine.ts endSoon) */
    endDue?: { t: number; why: string } | null;
    /** (crossorder.ts) how the device's crossings are told apart, and who judges a place gained at the line */
    crossClock: CrossClock;
    closeFinish(): { a: number; b: number; ms: number }[];
    placeJudge: Record<string, (by: number, j: number, w: PlaceWait, gained: boolean) => void>;
    timeUp: boolean;
    finished: number;
    endedBy: string;
    flag: '' | 'yellow' | 'red';
    yellowAt: number | null;
    /** (race systems) the last moment a flag went up or down (the clean laps of the incident ledger); absent: never */
    flagSeen?: number;
    cars: Car[];
    events: RaceEvent[];
    calls: RaceCall[];
    lapLimit: number;
    resumes: number;
    /** how often the race was started (a resume is not a start): set by the first start */
    starts?: number;
    sectors: { count: number; names: string[] } | null;
    wxState: string;
    wxStage: number;
    wxPlan: WeatherPlan | null;
    rndSoon: boolean;
    bopSpread: number;
    bopActive: boolean;
    temperatureRecovered: boolean;
    twTeams: Record<string, Record<string, number>>;
    /** set once the Race Director switches a system off */
    systemState?: SystemState;
    // the systems' settings: each the cleaned record of its system, or null when the race has none
    fuel: FuelSettings;
    penalty: PenaltySettings;
    yellow: YellowSettings;
    /** (null: the race has none, or the Race Director switched it off) */
    bop: BopSettings | null;
    /** (null: the race has none, or the Race Director switched it off) */
    damage: DamageSettings | null;
    /** (null: the race has none, or the Race Director switched it off) */
    failures: FailureSettings | null;
    /** (null: the race has none, or the Race Director switched it off) */
    weather: WeatherSettings | null;
    /** (null: the race has none, or the Race Director switched it off) */
    tyrewear: TyreWearSettings | null;
    /** (null: the race has none, or the Race Director switched it off) */
    pushSave: PushSaveSettings | null;
    /** (null: the race has none, or the Race Director switched it off) */
    safetyCar: SafetyCarSettings | null;
    /** the Random Flags settings of the Safety Car (null: this race has none) */
    randomFlags: NonNullable<SafetyCarSettings['rnd']> | null;
    /** (null: the race has none) */
    endurance: EnduranceSettings | null;
    /** (missing: the race has none) */
    pitControl?: PitControlSettings | null;
    /** (null: the race has none) */
    distance: DistanceSettings | null;
    /** a timed race whose cars are compared by the distance they drove (distance.ts compare; null: by laps) */
    compare: { by: 'distance'; lanes: { lane: number; length: number }[] } | null;
    resources?: { profile: ResourceSettings; [field: string]: unknown };
    /** the laps of a car that count */
    goodLaps(c: Car): number[];
    /** a car's time penalty from its penalty points (ms) */
    penMs(c: Car): number;
    // the clock
    start(t: number): unknown;
    tick(t: number): void;
    pause(t: number): void;
    resume(t: number): void;
    stop(t: number): void;
    /** (2.7.1) Finish practice: the practice ends as finished ('Practice finished'), not stopped */
    finish(t: number): void;
    elapsed(t: number): number;
    lapElapsed(i: number, t: number): number;
    finishByRival(t: number): void;
    /** (endRule 'lap') how long after the start the winner finished (ms), null: not yet. Every other car finishes at its next crossing from then on */
    leadInMs: number | null;
    flagByRival?(t: number): void;
    // laps and crossings
    cross(i: number, t: number, o?: unknown): boolean;
    block(i: number, t: number, crossed?: unknown): boolean;
    unblock(i: number, t: number, release?: unknown): boolean;
    /** (Scalextric Pro, a pit lane around the powerbase) car i drove a lap through the pit lane at t: a whole pit stop at once, its work time
     * added to the race time. false: not now (not running, in the pits, a held Service Stop) */
    pitPass(i: number, t: number): boolean;
    removeLap(i: number, n: number, recalc?: unknown): boolean;
    restoreLap(i: number, n: number): boolean;
    setInvalid(i: number, n: number, on: boolean): boolean;
    /** n: the sector, or null or '' to clear it */
    setSector(i: number, n?: string | number | null): boolean;
    moveSector(i: number, dir: number): boolean;
    sectorGroup(i: number): number[];
    sectorName(n: number): string;
    lapsOf(c: Car): number;
    limitOf(c: Car): number;
    finishedLaps(c: Car): boolean;
    timeOf(c: Car): number;
    distOf(c: Car): number | null;
    distanceGapTo(car: Car, reference: unknown): number | null;
    standings(): RaceStanding[];
    /** per car (by index): its place, the gaps to the leader and to the car ahead (ms, null when there is none), and the laps it is down */
    gapInfo(): ({ pos: number; lead: number | null; ahead: number | null; down: number } | null)[];
    estimateOf(c: Car): unknown;
    spentOf(c: Car, t: number, penalties?: unknown): unknown;
    // the Race Director
    addPoints(i: number, n: number, t: number, why?: string, quiet?: boolean): boolean;
    addTime(i: number, ms: number): boolean;
    adjust(i: number, a: unknown, t: number): boolean;
    adjustReset(i: number): boolean;
    adjOf(c: Car): { ms: number; laps: number; points: number };
    assign(i: number, typeIndex: number, t: number): boolean;
    forgive(i: number, k: number): boolean;
    restorePoints(i: number): boolean;
    nullify(i: number): boolean;
    setDq(i: number, on: boolean): boolean;
    setDnf(i: number, on: boolean): boolean;
    retire(i: number, t: number): boolean;
    unretire(i: number, t: number): boolean;
    restartCar(i: number, t: number, who?: unknown): boolean;
    /** (SlotForge Grid) a car that hops in (a device saw it cross the line): added to the race, its index; -1 when the race takes none now */
    join(e: Partial<RaceEntry>, t: number): number;
    /** (SlotForge Grid) what a car that joins during the race is in the result (cfg.joinPolicy; practice always 'races') */
    joinPolicy: 'races' | 'after' | 'timed';
    setFlag(kind: string, t: number): void;
    scOut(): boolean;
    call(i: number, t: number, by?: RaceCallBy): unknown;
    resolveCall(id: number, how: string, t: number, o?: unknown): boolean;
    /** (race systems DP3) a contact card for two cars off the slot together */
    contactCall(i: number, j: number, t: number): RaceCall | null;
    /** (race systems DP10) the device saw car i move before green */
    jumpStart(i: number, t: number): boolean;
    logEvent(type: string, i: number, t: number, data?: Record<string, unknown>): RaceEvent;
    penaltyEffects(c: Car): unknown;
    rulesSnapshot(): { version: number; config: unknown };
    pluginTimeOf(c: Car): unknown;
    pluginPointsOf(c: Car, pos: number): unknown;
    // the pits
    pitTime(i: number, t: number): { live: boolean; ms: number } | null;
    /** on: the car is on the pit sensor (true), off it (false), or null to reset the sensor */
    pitSensor(i: number, on: boolean | null, t: number): boolean;
    pitRelease(i: number, t: number, early?: boolean, by?: string): boolean;
    pitHoldOf(i: number, t: number): unknown;
    pitExitHeld(): boolean;
    sharedPitExitHeld?: boolean;
    fuelOf(i: number, t: number): unknown;
    tankOf(i: number): unknown;
    // the systems
    systemsOf(): { [key: string]: { available: boolean; enabled: boolean; effective: boolean } };
    systemEnabled(key: string): boolean;
    setSystem(key: string, enabled: boolean, t: number): boolean;
    syncSystems(state: unknown): void;
    factorsOf(i: number): unknown;
    bopSet(i: number, pct: number | string, t: number, by?: string): boolean;
    bopPress(i: number, how: string, t: number): unknown;
    bopNoteOf(i: number): unknown;
    wxSet(state: string, t: number, by?: string): boolean;
    wxOf(i: number): { tyre: string; own: string; need: unknown; hinder: number } | null;
    weatherNote(): unknown;
    rndInfo(): { unit: unknown; plan: unknown; next: unknown; up: unknown } | null;
    setTyre(i: number, code: string, t?: number): boolean;
    /** (raceextras.ts) one more tyre change made by hand; past the number asked for: 0 again */
    tickTyres(i: number, t: number): boolean;
    twOf(i: number, t: number): TyreView | null;
    twQueue(i: number, code: string, t: number): boolean;
    twStintsOf(i: number): TyreStints | null;
    tyreNoteOf(i: number): string;
    temperatureOf(i: number, t: number): unknown;
    mandOf(i: number): {
      stops: number;
      need: number;
      two: boolean;
      dry: number;
      wet: boolean;
      stopsOk: boolean;
      tyresOk: boolean;
      ok: boolean;
      judged: boolean;
      rule: unknown;
    } | null;
    psRef(c: Car): { ms: number; src: string };
    psInfo(c: Car): PushSaveInfo | null;
    addDamage(i: number, n: number, t: number, why?: string): boolean;
    /** (SlotForge Grid) the device saw car i leave the slot: the Damage System's deslot points (cfg.deviceDeslots: instead of a slow lap) */
    deslot(i: number, t: number): boolean;
    /** (Scalextric Pro) the Race Director says lap k (0-based) of car i, flagged as a possible missed lap, was a slow lap: when it was slower than
     * the track's deslot time it counts as an estimated deslot now. Gives whether it did */
    slowLap(i: number, k: number, t: number): boolean;
    /** (race systems) the incident ledger (renderer/incidentledger.ts): car i back on the slot, into or out of the pit lane, standing still in
     * it or moving again, a sector it closed (Carrera Check Lanes); each gives whether the ledger changed */
    deslotEnd(i: number, t: number): boolean;
    ledgerPit(i: number, inPit: boolean, t: number): boolean;
    ledgerStand(i: number, on: boolean, t: number): boolean;
    ledgerSector(i: number, t: number, chk: LedgerSectorCheck | null): boolean;
    /** car i's ledger with the questions a race system asks */
    ledgerOf(i: number): LedgerView;
    damageOf(i: number, t: number): DamageView | null;
    damageNoteOf(i: number): unknown;
    failureOf(i: number, t: number): FailureView | null;
    failureCan(i: number): { give: boolean; clear: boolean };
    giveFailure(i: number, k: number, t: number): boolean;
    clearFailure(i: number, t: number): boolean;
    failureNoteOf(i: number): unknown;
    swap(i: number, t: number, to?: string): unknown;
    swapNext(i: number, id: string): unknown;
    /** (the review) swap k of the car (from 1) was made at another lap (0-based: the first lap of the driver who stepped in) */
    moveSwap(i: number, k: number, lap: number, back?: { ms: number; m: number; keep?: Record<string, unknown> }): boolean;
    /** what moving a swap of car i can change besides its stints (points, disqualification, laps that did not count): for its undo */
    swapKeep(i: number): Record<string, unknown>;
    enLook(i: number, t: number): unknown;
    enOdo(c: Car, t: number): number;
    // (Resources: set by resources.ts when the race uses them)
    resourceCost?(c: Car, job: string, at: number): boolean;
    resourceHeat?: unknown;
    resourceStart?(): boolean;
    resourceCorrectTyre?(c: Car, from: string, to: string, at: number): boolean;
    // saving and restoring
    snapshot(t: number): unknown;
    restore(snap: unknown): boolean;
    /** (restoring a race copies its fields by name) */
    [field: string]: unknown;
  }
  /** a call from a lane to the Race Director (engine.ts R.call) */
  interface RaceCall {
    id: number;
    car: number;
    t: number;
    open: boolean;
    /** how it ended: 'penalty' or 'dismiss' ('' while open) */
    how: string;
    note?: string;
    /** (review QA4) the lap of the car it came on */
    lap?: number;
    /** (SlotForge Grid) who called: a controller's call button (with its ID), else the Race Director (a lane button, Ctrl + number, a phone) */
    by?: RaceCallBy;
    /** (race systems DP3) a contact card: two cars off the slot within 0.6 s; car is the first, with the other. Decided by how 'contact-a'
     * (car caused it), 'contact-b' (with caused it) or 'incident' (a racing incident); it raises no flag */
    contact?: { with: number; lap: number; apart?: number; off?: Record<number, number> };
  }
  /** who made a call (engine.ts R.call) */
  interface RaceCallBy {
    kind: 'controller' | 'director' | 'auto'; // (auto: the oXigen automatic call of a car off the track, O4)
    controller?: number;
  }
  /** the weather of a race, stage by stage (weather.ts plan) */
  interface WeatherPlan {
    unit: string;
    director: boolean;
    stages: { state: string; at: number }[];
  }
  /** the systems the Race Director switched off, and where each was when it went off (engine.ts systemMark) */
  interface SystemState {
    disabled: string[];
    marks: Record<string, { elapsed: number; leader: number; random: number; laps: number[] }>;
    weatherPlan?: WeatherPlan | null;
  }
  /** a place in the standings (engine.ts R.standings) */
  interface RaceStanding {
    pos: number;
    index: number;
    car: Car;
    gap: string;
  }
  /** R.damageOf: what the Damage System says about a car */
  interface DamageView {
    points: number;
    total: number;
    level: number;
    name: string;
    urgent: boolean;
    action: string;
    seconds: number;
    within: number;
    tone: string;
    lapsLeft: number | null;
    standLeft: number | null;
    out: string;
    repairs: number;
    repairMs: number;
  }
  /** R.failureOf: what Car Failures says about a car */
  interface FailureView {
    active: boolean;
    name: string;
    level: number | string;
    urgent: boolean;
    action: string;
    seconds: number;
    within: number;
    lapsLeft?: number | null;
    standLeft: number | null;
    tone: string;
    out: string;
    count: number;
    repaired: number;
    last: string;
  }
  /** R.twOf: a car's tyres under Tyre Wear */
  interface TyreView {
    temperature: unknown;
    tyre: string;
    life: number;
    level: number;
    effect: number | null;
    left: unknown;
    pace: Record<string, unknown> | null;
    stops: number;
    setsMode?: unknown;
    setsStart?: { [code: string]: unknown };
    fitting: unknown;
    fitLeft: number | null;
    own: string;
    next: unknown;
    queued: string;
    sets: Record<string, number> | null;
  }
  /** R.twStintsOf: a car's tyre stints */
  interface TyreStints {
    unit: string;
    warn: number;
    crit: number;
    stints: TyreStint[];
    stops: number;
    ms: number;
    worn: number;
    last: string;
  }
  /** R.psInfo: what Push and Save says about a car */
  interface PushSaveInfo {
    kind: string;
    p: number | null;
    why: string;
    tyres: number;
    fuel: number;
    ref: unknown;
    src: unknown;
    tyreUsual: unknown;
    tyreNow: number;
    fuelUsual: number;
    fuelNow: number;
    tyreLaps: number | null;
    fuelLaps: number | null;
  }

  /** a place in a heat: a participant (p) in a lane, as heats.ts reads it (phase 6: lane is the car slot). It covers both a schedule's place ({ p, lane }, both
   * always there: SF.HeatSlot, as the stored schedules settings.heatEdits and state.race.schedule hold it) and a driver of a heat list
   * ({ p?, lane: number | null, name }). */
  interface HeatPlace {
    lane: number | null;
    p?: number;
    name?: string;
  }
  /** a place in a heat of a schedule: participant p (from 0) on car slot `lane` (from 0) (heats.ts plan) */
  interface HeatSlot {
    p: number;
    lane: number;
  }
  /** a call of the announcer (announcer.ts CALLS, and the ones audiocalls.ts extend adds): its words, and the values they may use */
  interface AnnouncerCall {
    id: string;
    group: string;
    label?: string;
    section?: string;
    vars?: string[];
    lines?: string[];
    tokens?: boolean;
    defaultOn?: boolean;
    added?: boolean;
  }

  /** a tyre of the weather and the tyre systems (weather.ts TYRES) */
  interface TyreDef {
    code: string;
    /** its class */
    cls: 'dry' | 'inter' | 'wet';
    name: string;
    color: string;
    icon?: string;
    custom?: boolean;
  }
}
