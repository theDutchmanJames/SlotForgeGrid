// The results of the database (docs/typescript-plan.md, phase 1): a saved session with its standings, and a saved lap. Global types: SF.Session,
// SF.Standing, SF.Lap. Written from what renderer/race.js saves (raceSavedRows, the session it builds when a race ends) and what the results read.
// Every field may be missing in an older result; the parts with a shape of their own (rules, weather, resources, Paddock) are `unknown` until a later
// phase names them.
declare namespace SF {
  /** the kinds of session ('timed': a timed race of an older version, still read) */
  type SessionType = 'practice' | 'qualifying' | 'race' | 'timed' | 'heats' | 'endurance' | 'tokens' | 'solo';

  /** a row of the standings of a session: a driver (or a team) and their car */
  /** (SlotForge Grid) what the timing device saw happen to a car in a race (renderer/incidents.ts); only the counts above 0 */
  interface CarIncidents {
    deslots?: number;
    resets?: number;
    linkLost?: number;
    battery?: number;
    missed?: number;
    pitLane?: number;
    trackCalls?: number;
    /** how often car control slowed the car, and the lowest top speed (%) it got */
    limited?: number;
    lowest?: number;
    /** records the device sent that were left out (glitches, duplicates) */
    filtered?: number;
  }
  /** (SlotForge Grid) a car's best sector times in a race (renderer/sectortimes.ts saved): per sector its best (ms; null: none), and the
   * theoretical best lap (their sum; null when a sector has none) */
  interface StandingSectors {
    best: (number | null)[];
    theoretical: number | null;
  }
  /** (SlotForge Grid, O12, renderer/devicestats.ts) how the driver used the trigger in a race (oXigen): the mean trigger (%), the share of
   * the records at full trigger (%), the lifts (a fall from high to low trigger), the laps and records they came from; fuel: the mean fuel
   * factor the trigger gave the laps (%; only when the fuel followed the trigger, O10) */
  interface TriggerUse {
    mean: number;
    full: number;
    lifts: number;
    laps: number;
    n: number;
    fuel?: number;
  }
  /** (SlotForge Grid, O15) the lane-change presses of a car in a race (oXigen): up, down, and the most in one lap */
  interface LaneUse {
    up: number;
    down: number;
    most: number;
  }
  interface Standing {
    /** (SlotForge Grid) the device incidents of this car in this race */
    incidents?: CarIncidents;
    /** (SlotForge Grid, O12) how the trigger was used (oXigen only) */
    trigger?: TriggerUse;
    /** (SlotForge Grid, O15) the lane changes (oXigen only) */
    lanes?: LaneUse;
    /** (race systems) the car's incident ledger in short (renderer/incidentledger.ts summary) */
    ledger?: LedgerSummary;
    /** (SlotForge Grid) the car's best sector times from the Check Lanes */
    sectors?: StandingSectors;
    /** (Scalextric Pro) the highest speed at the line of the race (the speed trap, metres per second: the car itself) */
    topSpeed?: number;
    /** the place (1 = first); a number, or the text of one in an older result */
    pos?: Num | null;
    driverId?: string;
    driverName?: string;
    carId?: string;
    carName?: string;
    /** the lane, from 0 (saved since 2.5.4; a heat race and Solo have none). A Time Token session saves it from 1. */
    lane?: number | null;
    laps?: Num | null;
    /** the best lap (ms) */
    best?: number | null;
    /** the time on the track (ms) */
    total?: number | null;
    /** time added by penalties (ms) */
    penalty?: number;
    /** penalty points */
    penaltyPoints?: number;
    /** a correction after the race (RecordBook.correct): the time added (ms), and the laps taken away as a negative number */
    adjMs?: number;
    adjLaps?: number;
    points?: Num | null;
    dq?: boolean;
    /** (SlotForge Grid, Carrera) the car hopped in during the race: the lap the leader was on */
    joinedLap?: number;
    /** (SlotForge Grid) it joined during the race and the setup times it without classifying it (cuJoin 'timed'): no place, no points */
    unclassified?: boolean;
    retired?: boolean;
    /** retired by the Race Director (2.5.2) */
    dnf?: boolean;
    teamId?: string;
    teamName?: string;
    /** a team that raced as one (its drivers swap) */
    asTeam?: boolean;
    /** a heat race: the number of the participant */
    participant?: number;
    raceClass?: string;
    virtualRival?: boolean;
    /** a race by distance: the metres driven */
    meters?: number;
    sector?: number;
    sectorName?: string;
    bopNote?: string;
    damageNote?: string;
    failureNote?: string;
    tyreNote?: string;
    /** the rest (pit stops, tyres, damage, failures, plugin results, swaps): read with a check */
    [extra: string]: unknown;
  }

  /** a row of the standings of one class (Multi-Class) */
  interface ClassStanding extends Standing {
    classPos?: number;
    className?: string;
    classColor?: string;
    classGap?: string;
  }

  /** a heat of a heat race */
  interface HeatResult {
    heat: number;
    final?: unknown;
    weatherNote?: string;
    rows: HeatResultRow[];
    [extra: string]: unknown;
  }
  /** a row of the result of one heat (engine/heats.ts H.record: a result's rows) */
  interface HeatResultRow {
    participant: number;
    pos: number;
    points: number;
    laps: number;
    lane?: number | null;
    /** the heat time (ms), and whether the driver finished */
    tm?: number | null;
    fin?: boolean;
    driverName?: string;
    [field: string]: unknown;
  }

  /** the tag a session of a championship carries (renderer/championship.ts tagOf; champpoints.ts adds off and awarded) */
  type EventPartKey = 'practice' | 'qualifying' | 'race';
  /** a part of an event made as one race setup (raceevent.ts): minutes is 0 for the race itself */
  interface EventPart {
    part: EventPartKey;
    label: string;
    minutes: number;
  }
  /** what is kept of a finished part: its saved session and the result in short */
  interface EventDone {
    part: EventPartKey;
    sessionId: string;
    rows: { name: string; driverId: string; teamId?: string; laps: number; best: number | null }[];
  }
  /** an entry of the setting eventTags: the event under way, and the part that is next */
  interface EventTag {
    id: string;
    setupId: string;
    part: EventPartKey;
    before: EventDone[];
  }
  /** the event as Home shows it (raceevent.ts stateOf) */
  interface EventState {
    id: string;
    parts: EventPart[];
    now: EventPart;
    before: EventDone[];
    started: boolean;
  }
  /** the part that is raced now (state.race.event) */
  interface EventRun extends EventTag {
    parts: EventPart[];
  }
  /** the event a saved session is a part of */
  interface SessionEvent {
    id: string;
    part: EventPartKey;
    before: EventDone[];
  }
  interface ChampTag {
    /** the championship (a saved one: tagOf copies its id) */
    id: string;
    name?: string;
    round: number;
    roundId: string;
    roundName: string;
    session: number;
    sessionId: string;
    kind: string;
    share: number;
    off?: boolean;
    /** when its points were given (an ISO date) */
    awarded?: string;
    /** (read by computed key in champpoints.ts) */
    [extra: string]: unknown;
  }

  /** a correction of a result after it was saved (Record Book, Correct the result) */
  interface Correction {
    date?: string;
    reason?: string;
    /** what changed for each driver: the place from and to, the time added (ms), the laps taken away (a negative number), out */
    changes?: { driverId: string; name: string; from?: Num | null; to: Num; ms?: number; laps?: number; dq?: boolean }[]; // (dq: only ever true when there)
    [extra: string]: unknown;
  }

  /** a session as it is saved, before it has an id (api.saveSession) */
  interface NewSession extends SessionFields {
    id?: string;
  }
  /** a saved session: a race, a qualifying, a practice, Time Tokens or Solo */
  interface Session extends SessionFields {
    id: string;
  }
  /** the fields of a session */
  interface SessionFields {
    /** the cars reported their off-tracks in this session (LapFields.offs) */
    offTracks?: boolean;
    /** the run it was saved from (a second save of the same run is the same session) */
    saveKey?: string;
    setupName?: string;
    sessionType?: SessionType;
    trackId?: string;
    trackName?: string;
    /** when it was raced (ISO) */
    date?: string;
    standings?: Standing[];
    classStandings?: ClassStanding[];
    heatResults?: HeatResult[];
    /** what decides the order: 'laps', 'time' or 'points' (other words in older results) */
    resultBy?: string;
    classResultBy?: string;
    compareBy?: 'distance';
    endedBy?: string;
    champ?: ChampTag;
    /** the event (practice, qualifying, race in one race setup) it is a part of */
    raceEvent?: SessionEvent;
    correction?: Correction[];
    weatherNote?: string;
    solo?: boolean;
    resumed?: number;
    audioSetId?: string;
    /** a result recorded by another source (the shared car library): it cannot be changed here */
    readOnly?: boolean;
    multiclass?: unknown;
    rulesSnapshot?: unknown;
    virtualRivals?: unknown;
    paddockJournal?: unknown;
    [extra: string]: unknown;
  }

  /** a lap as it is saved, before it has an id (api.saveSession) */
  interface NewLap extends LapFields {
    id?: string;
  }
  /** a saved lap */
  interface Lap extends LapFields {
    id: string;
  }
  /** the fields of a lap */
  interface LapFields {
    sessionId?: string;
    driverId?: string;
    carId?: string;
    teamId?: string;
    trackId?: string;
    /** the lane, from 1 */
    lane?: number;
    lapNumber?: number;
    /** the lap time (ms) */
    time: number;
    date?: string;
    pit?: boolean;
    redFlag?: boolean;
    /** a flag was up at some time in it, and how often the car left the track in it (reported by the car itself): driverresults.ts */
    yellow?: boolean;
    offs?: number;
    /** the car was in the pit lane at some time in this lap, also without a stop (`pit`: a stop ended in it) */
    pitLane?: boolean;
    /** the race judged the lap not clean (an off-track, a contact, a flag or the pit lane): it is nobody's best lap */
    notClean?: boolean;
    /** (Scalextric Pro) the car's speed at the line in this lap (metres per second: the car itself) */
    trap?: number;
    invalid?: boolean;
    tooSlow?: boolean;
    /** not counted for the track records, or for the personal bests */
    noTrackRecord?: boolean;
    noPersonalBest?: boolean;
    /** recorded by another source */
    readOnly?: boolean;
    [extra: string]: unknown;
  }
}
