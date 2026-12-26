// The types of the r4 set of renderer files (TypeScript, phase 8, typed by hand): the shapes those files make and read that the shared types do
// not name yet. Events and App Settings (app.ts) first, then the championship points (champpoints.ts) and the others, file by file.
declare namespace SF {
  /** a setting found by the search of App Settings (settingsindex.js search), or one Help opens (app.ts settingsGo) */
  interface SettingsHit {
    /** the page of App Settings, and where on it: the tab of Connections, the page of Timing Hardware */
    s: string;
    ct?: string;
    hw?: string;
    /** 'page': the page itself, no setting on it */
    k?: string;
    /** the words of the setting, and where it is (shown in the list) */
    t: string;
    where?: string;
  }
  /** timing hardware that was plugged in, offered on Home (hwdetect.js): its port, its USB ids, and the key it is remembered by */
  interface HwOffer {
    key: string;
    port: unknown;
    info: { usbVendorId?: number; usbProductId?: number };
  }

  /** a row of a saved session's standings as the championship points read it (race.ts saves the team's drivers and who set the best lap) */
  interface ChampResultRow extends Standing {
    damageOut?: boolean;
    failureOut?: boolean;
    pluginPoints?: number;
    bestBy?: string;
    drivers?: { driverId?: string; driverName?: string; laps?: Num; ms?: number }[];
    stints?: { driverId?: string }[];
  }
  /** a saved session as the championship points read it */
  interface ChampSavedSession extends Session {
    standings?: ChampResultRow[];
    champ?: ChampTag;
    multiclass?: { pointsMode?: string; classes?: { id: string; points?: number[] }[] };
    /** the racing class a session was scoped to (multiclass.ts scopedSession) */
    classScope?: string;
  }
  /** a driver who drove for a team that raced as a team, with what he gets (champpoints.ts sessionResult membersOf) */
  interface ChampMember {
    driverId: string | undefined;
    name: string;
    laps: number;
    guest: boolean;
    short: boolean;
    noPoints: boolean;
    base: number;
    fastest: number;
    pole: number;
    start: number;
    raw: number;
    pts: number;
  }
  /** an entrant of a race (a driver, or a team that raced as a team) with the points it gets (champpoints.ts sessionResult) */
  interface ChampEntrant {
    pluginPoints?: number;
    kind: string;
    driverId: string | undefined;
    teamId: string;
    name: string;
    shown: number;
    place: number;
    out: boolean;
    outText: string;
    guest: boolean;
    best: number;
    base: number;
    fastest: number;
    pole: number;
    start: number;
    raw: number;
    pts: number;
    members?: ChampMember[];
  }
  /** what one driver gets from a race for the Drivers standings (champpoints.ts sessionResult contrib) */
  interface ChampContrib {
    pts: number;
    fast: boolean;
    places: number[];
  }
  /** the result of one saved race in a championship (champpoints.ts sessionResult) */
  interface ChampRaceResult {
    ok: true;
    ri: number;
    round: number;
    share: number;
    rows: ChampEntrant[];
    contrib: Map<string | undefined, ChampContrib>;
    guests: string[];
    fastest: { driverId: string | undefined; name: string; team: string; ms: number; got: boolean; shown: number } | null;
    pole: { driverId: string | undefined; name: string; team: string; ms: number; got: boolean } | null;
  }
  /** a race that gives no points, and why (champpoints.ts sessionResult) */
  interface ChampNoResult {
    ok: false;
    reason: string;
  }
  /** the figures of a driver or a team in the standings after a race, for the panel after it (champpoints.ts awardView) */
  interface ChampFigures {
    name?: string;
    round: number;
    roundDropped: boolean;
    total: number | null;
    change: number;
    pos?: number;
    posBefore?: number;
  }
  /** a cell of the standings: a round not driven yet, one before the driver joined, or the points he scored (champpoints.ts standings) */
  type ChampCell =
    | { state: 'open'; pts?: undefined; fast?: undefined; dropped?: undefined }
    | { state: 'na'; pts?: undefined; fast?: undefined; dropped?: undefined }
    | { state: 'score'; pts: number; fast?: boolean; dropped?: boolean };
  /** a round column of the standings (champpoints.ts standings) */
  interface ChampCol {
    ri: number;
    label: string;
    name: string;
    decided: boolean;
  }
  /** a driver in the Drivers standings (champpoints.ts standings) */
  interface ChampDriverRow {
    id: string;
    name: string;
    team: string;
    teamName: string;
    from: number;
    order: number;
    cells: ChampCell[];
    total: number;
    wins: number;
    places: number[];
    qplaces: number[];
    adj?: number;
    adjWhy?: string;
    raced?: boolean;
    pos?: number;
    behind?: number;
  }
  /** a team in the Teams standings (champpoints.ts standings) */
  interface ChampTeamRow {
    id: string;
    name: string;
    drivers: string[];
    cells: ChampCell[];
    total: number;
    places: number[];
    order: number;
    pos?: number;
    behind?: number;
  }
  /** a round of the rounds board, with its winner (champpoints.ts standings) */
  interface ChampBoardRound {
    ri: number;
    label: string;
    date: string;
    decided: boolean;
    winner: string;
    winnerId: string;
    winnerTeam: boolean;
    races: number;
  }
  /** an adjustment with the driver's name and the round's label (champpoints.ts standings) */
  interface ChampAdjustmentView extends ChampAdjustment {
    name: string;
    roundLabel: string;
  }
  /** the standings of a championship, from its saved sessions (champpoints.ts standings) */
  interface ChampStandings {
    cols: ChampCol[];
    drivers: ChampDriverRow[];
    teams: ChampTeamRow[] | null;
    board: ChampBoardRound[];
    decided: number;
    total: number;
    last: number;
    teamRaces: number;
    dropNote: string;
    adjustments: ChampAdjustmentView[];
    results: ChampRaceResult[][];
    awarded: Map<string, ChampSavedSession>;
  }
  /** what the standings get from the caller: the lists for the names, the race setups, and a racing class to score alone (champpoints.ts standings) */
  interface ChampContext {
    drivers?: { id: string; name?: string }[];
    teams?: { id: string; name?: string }[];
    setups?: RaceSetup[];
    classId?: string;
  }
  /** the standings as a table for the screen and the PDF (champpoints.ts tableOf) */
  interface ChampTable {
    title: string;
    note: string;
    columns: { label: string; r?: boolean; title?: string }[];
    rows: { lead: boolean; raced?: boolean; cells: { t: string; b?: boolean; big?: boolean; cls?: string; title?: string }[] }[];
    legend: { cls: string; text: string }[];
    adjustments?: { name: string; points: string; reason: string; round: string }[];
  }
}
// The race report as a PDF (racereport.ts)
declare namespace SF {
  /** a saved lap as the race report reads it: a heat race keeps the heat, a lap after the end is late */
  interface ReportLapIn extends Lap {
    heat?: number;
    late?: boolean;
  }
  /** a lap of one driver in the race report, in order (racereport.ts driverLaps) */
  interface ReportLap {
    n: number;
    time: number;
    lane: number;
    heat: number;
    pit: boolean;
    bad: boolean;
    off: boolean;
    /** the off-tracks the car itself reported in this lap (oXigen) */
    offs: number;
  }
  /** the race lap by lap: every driver's place and gap to the leader after every lap, and the laps he led (racereport.ts story) */
  interface ReportStory {
    K: number;
    pos: number[][];
    gap: number[][];
    n: number;
    led: number[];
  }
  /** a driver's figures from the statistics (stats.ts), as the race report reads them */
  interface ReportFigures {
    count: number;
    spread: number;
    avg?: number;
    median?: number;
  }
}
// The cards of the Home tab (homecards.ts)
declare namespace SF {
  /** what Home gives its cards: the figures landing.ts works out with homestats.ts, and how to write a date or a distance (homecards.ts html) */
  interface HomeCardData {
    fmtDate(iso: string): string;
    fmtShort(iso: string): string;
    fmtDist(metres: number): string;
    trackName: string;
    trackId?: string;
    setupName: string;
    hasTrack: boolean;
    hasSetup: boolean;
    rec?: {
      record: {
        text: string;
        driver: string;
        car?: string;
        date: string;
        setupName?: string;
        pendingLibrary?: boolean;
        time: number;
        driverId?: string;
      } | null;
      line?: string;
    } | null;
    last?: {
      podium: { pos: number; name: string; car?: string; detail: string }[];
      emptyReason?: string;
      label: string;
      date: string;
      fastest: { text: string; driver?: string } | null;
      setupName: string;
      trackName?: string;
    } | null;
    glance?: { races: number; laps: number; distance: number | null; wins: { name: string; count: number } | null };
    glanceWeeks?: number[];
    recent?: { type?: string; id: string; name: string; kind?: string; date: string; result: string }[];
    fastest?: { tracks: { trackName: string; rows: { driverId?: string; driver: string; text: string; time: number }[] }[] };
    fastestScope?: string;
    records?: { trackId?: string; trackName: string; text: string; driver?: string; car?: string; date: string }[];
    topPeriod?: string;
    top?: { name: string; count: number }[];
    bests?: HomeCardBest[];
    /** the lane and the colour of every driver on the grid */
    laneOf?: Record<string, { lane: number; color: string }>;
    laneColor?: (i: number) => string;
    avatarOf?: (driverId: string) => string;
    /** the rules of the race setup: [the rule, its value] */
    rules?: [string, string][];
    /** the pictures of the picture sets the Weather and Tyres Available cards use */
    images?: { weather?: unknown; conditions?: unknown; tyres?: unknown };
    mileage?: { carId: string; name: string; picture?: string; laps: number; distance?: number | null }[];
    /** (homestats.ts service: a car of the grid may have no id yet; left is null when it has no interval) */
    service?: {
      carId?: string;
      name: string;
      picture?: string;
      interval: number;
      since: number;
      left: number | null;
      over: number;
      due: boolean;
    }[];
    serviceTotal?: number;
    serviceSet?: number;
    form?: { driverId: string; name: string; places: (number | 'dq')[]; races: number; wins: number }[];
    h2h?: {
      ids: string[];
      names: string[];
      wins: number[][];
      met: number[][];
      podiums?: number[][];
      run?: number[][];
      best: number[];
      last: string[][];
    } | null;
    champ?: {
      c: { name?: string } | null;
      st?: { drivers: { id: string; pos?: number; name: string; total: number }[] } | null;
      p?: { rounds: { state: string }[]; complete?: boolean } | null;
      next?: { label: string; track?: string; date?: string } | null;
    } | null;
    heats?: {
      rows: {
        best?: number | null;
        bestText?: string;
        dq?: boolean;
        pos?: number | null;
        driverId?: string;
        name: string;
        car?: string;
        points?: number | null;
        laps?: number;
      }[];
      byPoints?: boolean;
      setupName?: string;
      date: string;
      trackName?: string;
    } | null;
    now?: Date;
    milestones?: { name: string; kind: string; now: number; at: number; left: number; tonight?: boolean }[];
  }
  /** what a card gets: the figures of its own card are there (landing.ts fills a card's figures when the card is on the grid; homecards.ts html) */
  type HomeCardWith<K extends keyof HomeCardData> = HomeCardData & Required<Pick<HomeCardData, K>>;
  /** the personal best of a driver on the grid (homecards.ts bests) */
  interface HomeCardBest {
    driverId: string;
    name: string;
    time: number | null;
    text: string;
    car?: string;
    color?: string;
    date?: string;
  }
}
// The calls of the announcer that watch the race (audiocalls.ts)
declare namespace SF {
  /** the settings of the calls of an audio set, as the race passes them (audiocalls.ts monitor, driverValues) */
  interface AudioCallOptions {
    raceName?: string;
    sessionType?: string;
    trackName?: string;
    round?: number | string;
    spokenDecimals?: number;
    fuelSamples?: number;
    lapLimit?: number;
    ambient?: string[];
    calls?: Record<string, { on?: boolean }>;
    serviceCountdown?: string;
    summaryMode?: string;
    [setting: string]: unknown;
  }
  /** what the race gives the values of a driver: the time, and the standings and gaps it already worked out (audiocalls.ts driverValues) */
  interface AudioValuesContext {
    now?: number;
    audioRows?: RaceStanding[];
    audioGaps?: ReturnType<Race['gapInfo']>;
  }
  /** a call the results or the championship make the announcer say, with its values (audiocalls.ts resultCalls, champCalls) */
  interface AudioCallOut {
    call: string;
    vars: Record<string, unknown>;
    facts?: { driverId: string; place: number | undefined };
  }
}
// The end-of-race review (review.ts)
declare namespace SF {
  /** what is unfolded on the review screen (review.ts ui): cars and stints by number, the lap asked to be deleted, the filter and the picked laps */
  interface ReviewUi {
    open: Set<number>;
    openStints: Set<number>;
    adjust: Set<number>;
    del: string | null;
    filter: string;
    checked: Set<number>;
    focus: number | null;
  }
  /** what the screens pass to the review's pages and charts (review.ts html, finishHtml, lapDeskHtml, lapsHtml, stintsHtml, lapChart) */
  interface ReviewOptions {
    /** the championship points of the places, when the race gives them */
    champ?: { on?: boolean; list?: number[] } | null;
    settings?: Settings;
    color?: (lane: number) => string;
    /** the heat being finalized, in a heat race */
    heat?: { name: string; final?: unknown; total?: number; done?: number; rerun?: number; next?: string | null } | null;
    changes?: ReviewChangeKept[];
    local?: boolean;
    canRerun?: boolean;
    failed?: string;
    /** whether a lap of a car was driven after its paid time (a Time Token Session) */
    late?: (car: number, lap: number) => boolean;
    mid?: boolean;
    // a lap chart
    med?: number | null;
    sc?: boolean;
    cls?: string;
    label?: string;
    h?: number;
    focus?: number | null;
    click?: boolean;
    car?: number;
  }
  /** a change made in the review as it is kept with the result (review.ts keepChanges) */
  interface ReviewChangeKept {
    kind: string;
    name: string;
    text: string;
    from: number | null;
    to: number | null;
    /** (a change that was not kept yet: the command that undoes it) */
    undo?: ReviewUndo | null;
  }
  /** a change made in the review, with the command that undoes it (review.ts record) */
  interface ReviewChange extends ReviewChangeKept {
    op: string;
    car: number;
    undo: ReviewUndo | null;
    merged?: boolean;
  }
  /** the command that undoes a change of the review (review.ts describe) */
  interface ReviewUndo {
    op: string;
    car: number;
    [field: string]: unknown;
  }
}
// The Multi-Class System page (multiclassui.ts)
declare namespace SF {
  /** a Race Class label in the editor: changed in the form, or new and not saved yet (multiclassui.ts) */
  interface MultiClassDef extends RaceClass {
    changed?: boolean;
    fresh?: boolean;
  }
  /** the Multi-Class System page while a system is open (multiclassui.ts multiEditor; editor.ts asks it before leaving) */
  interface MultiClassEditor {
    id?: string;
    /** the system being edited: multiclass.ts clean made it (MultiClassProfile, types/renderer/r5.d.ts), a class added here has only its
     * id and points until saved, and the form writes the fields by name */
    draft: Omit<MultiClassProfile, 'classes'> & {
      classes: (Partial<MultiClassProfileClass> & { id: string; points: number[] })[];
      [field: string]: unknown;
    };
    defs: MultiClassDef[];
    dirty: boolean;
    badPoints?: boolean;
    saving?: boolean;
    rail?: string;
  }
}
// The Virtual Rival System page (virtualrivalui.ts)
declare namespace SF {
  /** a Virtual Rival System being edited: virtualrival.ts clean() made it, and the form writes its fields by name (virtualrivalui.ts) */
  type RivalDraft = VirtualRivalProfile & { [field: string]: unknown };
  /** the Virtual Rival System page while a system is open (virtualrivalui.ts rivalEditor; editor.ts asks it before leaving) */
  interface RivalEditor {
    id: string | null;
    draft: RivalDraft;
    dirty: boolean;
    saving?: boolean;
    sourcePending?: boolean;
    heat?: string;
    rail?: string;
    observer?: ResizeObserver;
  }
  /** a recording read for a Virtual Rival: the session, its laps and its track (virtualrivalui.ts readSource) */
  interface RivalSource {
    session?: Session | null;
    laps: Lap[];
    track: Track | null;
  }
}
// The profiles of Balance of Power and Time Tokens (profiles.ts)
declare namespace SF {
  /** a kind of profile: its records, the field of a race setup that chooses one, the settings it holds, and its look (profiles.ts KINDS) */
  interface ProfileKind {
    entity: Entity;
    field: string;
    keys: string[];
    title: string;
    one: string;
    icon: string;
    tone: string;
  }
}
// The Paddock page (pitlane.ts, pitlaneview.ts)
declare namespace SF {
  /** a result sent, or to be sent, to Paddock, as main reports it (paddock status deliveries, read by pitlane.ts) */
  interface PaddockDelivery {
    sessionId: string;
    status?: string;
    error?: string;
    transport?: string;
    name?: string;
    receiptCheckedAt?: string;
    receivedAt?: string;
    neverShared?: boolean;
    convertFailed?: boolean;
  }
  /** a Dealership found on the network (paddockDiscover, read by pitlane.ts hosts) */
  interface PaddockHost {
    id: string;
    address: string;
    name?: string;
  }
  /** the connection to a Dealership, as the Paddock status gives it (pitlane.ts, pitlaneview.ts) */
  interface PaddockConnection {
    mode?: string;
    name: string;
    address: string;
    databaseId?: string;
  }
  /** what the Paddock page is made from: the status, the shared library, the saved sessions and the cars (pitlaneview.ts plLoad, pitlane.ts summary) */
  interface PitLaneInput {
    status?: {
      connection?: PaddockConnection | null;
      connected?: boolean;
      hasCode?: boolean;
      error?: string;
      deliveries?: PaddockDelivery[];
    };
    library?: { available?: boolean } | null;
    sessions?: Session[];
    remembered?: boolean;
    cars?: number;
    dealerCars?: number;
  }
}
// A track's imported design (trackdesign.ts)
declare namespace SF {
  /** the design a track keeps: the SlotForge Circuit document and the design route of every timing lane (trackdesign.ts configured) */
  interface TrackDesignSaved {
    version: number;
    document: any; // any: imported file (a SlotForge Circuit document, prepared by the Track Builder integration)
    laneRoutes: string[];
    confirmedMappingRevision: unknown;
    /** (SlotForge Grid) the route every car is drawn on: 'centre' or a route id; none: the first lane's route (a design from before) */
    carRoute?: string;
  }
  /** how a car travels one route of the design: the time at every step along it, and its outline (trackdesign.ts runtime) */
  interface TrackRoutePlan {
    route: any; // any: imported file (a route of the prepared geometry)
    offset: number;
    times: number[];
    step: number;
    total: number;
    path: string;
    /** the outline's points, evenly spaced from the timing line (closed) */
    pts: number[][];
  }
  /** the route the cars are drawn on (trackdesign.ts carPlan): a lane's plan, or the centre line (no route: its own points) */
  interface TrackCarPlan {
    id: string;
    route: any; // any: imported file (a route of the prepared geometry), or null for the centre line
    offset: number;
    times: number[];
    step: number;
    total: number;
    path: string;
    pts: number[][];
  }
  /** a track design ready to draw and animate, or why it is not (trackdesign.ts runtime) */
  interface TrackRuntime {
    config: TrackDesignSaved;
    doc: any; // any: imported file (a SlotForge Circuit document)
    plans: TrackRoutePlan[];
    car: TrackCarPlan;
    laneBounds: number[];
    picture: { svg: string; width?: number; height?: number };
    error?: undefined;
  }
}
// What a plugin may show (plugindisplay.ts): its descriptor and its views, as they come out of the checks
declare namespace SF {
  /** an input field of a plugin's widget, page or tool, after the checks (plugindisplay.ts fields) */
  interface PluginField {
    id: string;
    label: string;
    type: string;
    min?: number;
    max?: number;
    choices?: string[];
    default?: unknown;
  }
  /** a widget, page or tool a plugin contributes, after the checks (plugindisplay.ts descriptor) */
  interface PluginContribution {
    id: string;
    label: string;
    description: string;
    settings: PluginField[];
    scope?: string;
  }
  /** a block of a plugin's view, after the checks: a text, a metric, a bar, a line, or a row or column of blocks (plugindisplay.ts view) */
  interface PluginViewBlock {
    kind: string;
    tone?: string;
    text?: string;
    label?: string;
    min?: number;
    max?: number;
    value?: number;
    points?: number[];
    children?: PluginViewBlock[];
  }
}
// The Database tab (database/basics.ts)
declare namespace SF {
  /** a field of a kind of record as schema.ts describes it: its label, type and unit, read by the lists and forms of the Database tab */
  interface DbField {
    key: string;
    label: string;
    labelFt?: string;
    formLabel?: string;
    hint?: string;
    hintFt?: string;
    type: string;
    unit?: string;
    blank?: string;
    /** a pick-list: [value, label] */
    options?: string[][];
    /** the kind of record a reference or a list of members points to */
    ref?: string;
    /** shown only when one of these matches the form: [{ key: [values] }]; 'can.…' is what the timing hardware can do (devicefacts.ts shown) */
    showIf?: Record<string, unknown[]>[];
    /** its own words (and default) on a device (devicefacts.ts forDevice), and choices only some devices do (optionsFor) */
    per?: { if: Record<string, unknown[]>[]; set: Record<string, unknown> }[];
    optionIf?: Record<string, { if: Record<string, unknown[]>[]; kept: string }>;
    /** saved only when the form asks it (or the record has it): a default nobody saw is no choice (the race check says what a choice does not do) */
    askedOnly?: boolean;
    [field: string]: unknown;
  }
}
// The Resource Systems' accounts (resources.ts)
declare namespace SF {
  /** the resources of a race or an event: the Resource System, its accounts per owner, and what was spent or granted (resources.ts prepare) */
  interface ResourceState {
    v: number;
    runId: string;
    profile: ResourceSettings & { id: string };
    champId: string;
    eventName: string;
    champName: string;
    createdAt: string;
    accounts: Record<string, ResourceAccount>;
    events: ResourceEvent[];
    revision: number;
    /** (the race keeps it as R.resources, a record of its own) */
    [field: string]: unknown;
  }
  /** the stock of one owner (a driver, a car or a team) in one scope (resources.ts account) */
  interface ResourceAccount {
    key: string;
    profileId: string;
    scope: string;
    scopeId: string;
    scopeName: string;
    createdAt: string;
    owner: string;
    ownerId: string;
    name: string;
    initial: Record<string, number>;
    balance: Record<string, number>;
  }
  /** a change of an account: what was spent (negative) or granted, and why (resources.ts spend, adjust) */
  interface ResourceEvent {
    id: string;
    account: string;
    delta: Record<string, number>;
    reason: string;
    at: number;
    heat: number;
  }
}
/// Race Control, the bar of the race window (racecontrol.ts)
declare namespace SF {
  /** what the race knows that the bar says in words: the phase, the flag, the calls that wait (racecontrol.ts stateOf, race.ts) */
  interface RaceControlInput {
    phase: string;
    flag?: string;
    restarting?: boolean;
    calls?: { lane: number; name?: string; at?: string; lap?: number; controller?: number }[];
    lapLine?: string;
    /** (2.7.1) a Qualy Shootout: the break is between rounds */
    rounds?: boolean;
    /** (SlotForge Grid) the race is paused because START was pressed on the Carrera Control Unit */
    cuStart?: boolean;
    /** (Carrera) the start waits at all red for Go */
    waitsGo?: boolean;
    /** the timing device in use, and the race setup: whether red stops the cars (devicefacts.ts redStops) */
    device?: string;
    setup?: Record<string, unknown> | null;
  }
  /** a track call that waits for a decision, as the bar shows it (racecontrol.ts callsHtml, from race.ts) */
  interface RaceControlCall {
    id: string | number;
    lane: number;
    name?: string;
    color?: string;
    at?: string;
    lap?: number;
    waited?: string;
    dq?: boolean;
    /** (SlotForge Grid) who called: 'controller' (with its ID) or 'director' */
    by?: string;
    controller?: number;
    /** the car's name (the model), for the line under the title */
    car?: string;
    /** what the cars do under this yellow (the oXigen pace speed, the Carrera pace car) */
    effect?: string;
  }
  /** a row of the timing tower (racecontrol.ts towerHtml, from race.ts) */
  interface RaceControlRow {
    pos: number | string;
    name?: string;
    car?: string;
    lane: number;
    color?: string;
    laps?: number | string;
    last?: number | null;
    best?: number | null;
    gap?: string;
    chips?: { text: string; kind?: string; act?: string }[];
  }
}
// A driver's progress (driverprogress.ts), from the main process (driver-progress.js)
declare namespace SF {
  /** one month of a driver on a track: the laps, the best, the average and the consistency (driver-progress.js) */
  interface DriverProgressMonth {
    month: string;
    laps: number;
    best: number;
    avg: number;
    consistency: number | null;
  }
  /** a driver's progress on one track, month by month, and the change since the first month (driver-progress.js) */
  interface DriverProgressTrack {
    name?: string;
    best: number;
    laps: number;
    months: DriverProgressMonth[];
    change: { best: number; avg: number; consistency: number | null } | null;
  }
  /** a driver's progress: the clean laps, the sessions, and every track (driver-progress.js, drawn by driverprogress.ts html) */
  interface DriverProgress {
    laps: number;
    sessions: number;
    tracks: DriverProgressTrack[];
  }
}
// An uploaded picture (picture.ts)
declare namespace SF {
  /** what the page offers picture.ts load, so it can also be tried without a page: object URLs, a new image, a new canvas, and reading a file */
  interface PictureEnv {
    url: { create(file: File): string; revoke(url: string): void };
    newImage(): HTMLImageElement;
    newCanvas(width: number, height: number): HTMLCanvasElement;
    read(file: File): Promise<unknown>;
  }
}
/// The words of the system forms with a rail (systemwords.ts)
declare namespace SF {
  /** the values of a system's form, by setting: every value may be text, and the tables are the rows the form holds while they are edited (systemwords.ts) */
  interface SystemFormValues {
    [setting: string]: unknown;
  }
  /** what the words of a system form compare with: the rows and the settings a new system starts with, and the track of the race (systemwords.ts) */
  interface SystemWordsContext {
    lists?: Record<string, unknown>;
    defaults?: Record<string, unknown>;
    track?: Track | null;
  }
  /** the words of one kind of system: its describe or its rail (systemwords.ts ENTITIES); each kind gives its own shape */
  type SystemWordsOf = (v: SystemFormValues, ctx: SystemWordsContext) => any; // any: the callers (database.ts, set r7) read the words of every kind of system unchecked
  /** a piece of a sentence of the words, bold or not (systemwords.ts T and B) */
  interface SystemWordsBit {
    t: string;
    b?: boolean;
  }
  /** a note under a section of a system form (systemwords.ts describe: notes) */
  interface SystemWordsNote {
    tone: string;
    parts: SystemWordsBit[];
  }
}
