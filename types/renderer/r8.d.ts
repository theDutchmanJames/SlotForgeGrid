// Types of set r8 (docs/typescript-plan.md, phase 8), written from the code that makes each value: the Calculations page (calculationsui.ts),
// the championship screens, Tyre Wear and the weather and pace widgets, the widget timing figures, the General page, the chart widgets and the
// live grids, the Performance figures, the Paddock screens, the announcer and the smaller screens beside them, and the audio studio, Layout Try
// and the Resource Systems' screens. Each part below starts with a note naming the files it serves.

// Types of set r8 (part a): App Settings > Calculations, the Engineer's Bench (calculationsui.ts). docs/typescript-plan.md, phase 8: written
// from the code that makes each value.
declare namespace SF {
  /** the box Calculations is drawn in (app.ts renderCalculationSettings): it remembers whether the rules of the topic have unsaved changes */
  interface CalcPageBox extends HTMLElement {
    _cbDirty?: boolean;
  }
  /** the saved systems of Calculations' topics, by kind (calculationsui.ts render: api.list of each kind) */
  type CalcRefs = Record<string, RecordBase[]>;
  /** the example of the pace topic (calculationsui.ts EXAMPLE): an input writes its text back, so the lap and the target can be text */
  type CalcExample = {
    laps: string;
    lap: number | string;
    target: number | string;
  };
  /** a control of the Estimate preferences form (calculationsui.ts extraControls): a number written into it is made text by the page */
  interface CalcFormControl extends HTMLElement {
    get value(): string;
    set value(v: string | number);
  }
  /** the Estimate preferences form (calculationsui.ts extraControls, wireTools): its inputs and selects, by name */
  interface CalcExtraForm extends HTMLFormElement {
    readonly elements: HTMLFormControlsCollection & Record<string, CalcFormControl>;
  }
  /** a race or a driver to pick from in Calculations' lap source (calculationsui.ts loadRaces, loadLaps) */
  interface CalcPick {
    id: string;
    name: string;
  }
  /** a saved race in api.historyPage's list as Calculations reads it (a saved session always has its date) */
  type CalcHistoryRace = Session & { date: string };
  /** a lap of a saved race (api.historySession): a saved lap always has its number */
  type CalcRaceLap = Lap & { lapNumber: number };
  /** where the example laps of the pace topic come from (calculationsui.ts lapSource): typed, or the laps of a driver in a saved race; left:
   * whether each earlier lap is left out of the benchmark */
  interface CalcLapSource {
    kind: string;
    race: string;
    driver: string;
    races: CalcPick[] | null;
    laps: CalcRaceLap[] | null;
    left: boolean[];
    revision?: unknown;
    drivers?: CalcPick[];
  }
  /** a saved kind of record as schema.ts describes it, as Calculations reads it (state.schema[e]): its name and its fields */
  interface CalcSchemaEntry {
    label: string;
    fields: DbField[];
  }
  /** an input or a select of a rules form, with the value it had when the form was last saved (calculationsui.ts benchWire) */
  type CalcFieldSnap = [HTMLInputElement | HTMLSelectElement, string];
}

// Types of set r8 (part b): the championship editor and standings screen (championshipui.ts), the Tyre Wear rules (tyrewear.ts), the weather
// widgets (weatherwidgets.ts) and the Pace meter widget (pacewidgets.ts). docs/typescript-plan.md, phase 8: written from the code that makes each value.
declare namespace SF {
  // ---- the championships on screen (championshipui.ts) ----
  /** the box the championship list, the editor or the standings are drawn in (championshipui.ts): its handlers read the element that was
   * clicked or changed, and it keeps the request it draws for (a newer one wins) and the editor's calendar listener */
  interface ChampBox extends Omit<HTMLElement, 'onclick' | 'onchange' | 'oninput'> {
    onclick: ((ev: DomEventOn<HTMLElement, MouseEvent>) => unknown) | null;
    onchange: ((ev: DomEventOn<ChampEditorControl>) => unknown) | null;
    oninput: ((ev: DomEventOn<ChampEditorControl>) => unknown) | null;
    champListRequest?: object;
    champStandingsRequest?: object;
    _chCal?: (ev: MouseEvent) => Promise<unknown>;
  }
  /** an input or a select of the championship editor (championshipui.ts): a number written back into it is made text by the page */
  interface ChampEditorControl extends HTMLElement {
    get value(): string;
    set value(v: unknown);
  }
  /** the lists the championship editor reads (championshipui.ts champLists): the race setups, tracks, drivers, teams and saved sessions */
  interface ChampEditorLists {
    setups: RaceSetup[];
    tracks: Track[];
    drivers: Driver[];
    teams: Team[];
    sessions: Session[];
  }
  /** the championship being edited (championshipui.ts chEd): its id (null until saved), the draft, the rounds and sections that are open,
   * the row of the rail that is marked, the lists and a message to show once */
  interface ChampEditor extends DraftEditor {
    id: string | null;
    draft: ChampRecord;
    open: Set<string>;
    sections?: Set<string>;
    rail?: string;
    lists: ChampEditorLists;
    msg: string;
  }
  /** the standings page (championshipui.ts champView): the championship shown, Drivers, Teams or Rounds, whether the roster drivers who
   * have not raced are shown too, and a racing class scored alone */
  interface ChampView {
    id: string;
    which: string;
    all: boolean;
    classId?: string;
  }
  /** a box of the points panel after a race (championshipui.ts champPanelsFor): data-cpbox is the id of the saved session, data-mc-scope
   * the racing class previewed; its handlers read the class picker and the buttons */
  interface ChampPanelBox extends Omit<HTMLElement, 'onclick' | 'onchange'> {
    onclick: ((ev: DomEventOn<HTMLElement, MouseEvent>) => unknown) | null;
    onchange: ((ev: DomEventOn<HTMLSelectElement>) => unknown) | null;
  }
  /** a racing class of a saved Multi-Class session, offered as a classification of the standings and the panel (championshipui.ts) */
  interface ChampClassChoice {
    id: string;
    name?: string;
    points?: number[];
  }
  /** a row of the standings table (champpoints.ts tableOf); the screen hides a roster driver who has not raced yet (championshipui.ts) */
  type ChampTableRow = ChampTable['rows'][number] & { hidden?: boolean };

  // ---- Tyre Wear (tyrewear.ts) ----
  /** a tyre of a Tyre Wear System: its wear, its grip curve and, for a custom tyre, its name, icon and class (tyrewear.ts cleanTyres) */
  type TyreWearCurve = TyreWearSettings['tyres'][string];
  /** a ready-made Tyre Wear System: its name, what it is like, and the numbers of every tyre (tyrewear.ts PRESETS) */
  interface TyreWearPreset {
    name: string;
    note: string;
    tyres: Record<string, TyreWearCurve>;
  }
  /** the pace factor of a race configuration from before Push and Save took it over, kept for a frozen race (tyrewear.ts paceReference,
   * paceMultiplier: the benchmark and policy are passed on to pushsave.ts) */
  interface TyreWearLegacyPace {
    on?: boolean;
    benchmark?: unknown;
    trackTarget?: unknown;
    pacePolicy?: unknown;
    strength?: string;
    response?: Record<string, unknown>;
  }
  /** a car's row of the tyre view, for the Tyre Change folder, the widgets and the grids (tyrewear.ts view, from the engine's twOf) */
  interface TyreWearViewRow {
    /** with custom tyres: the icon of the tyre, and every tyre of the system */
    icon?: string;
    catalog?: TyreDef[];
    lane: number;
    who: string;
    code: string;
    tyre: string;
    color: string;
    life: number;
    shown: number;
    /** ok, warn, crit or out (tyrewear.ts levelOf) */
    level: string;
    temperature: { label: string; value: number; multiplier: number } | null;
    effect: number | null;
    effectText: string;
    leftText: string;
    lapsLeft: number;
    /** the tyre being fitted in a stop, and the ms that takes still */
    fitting: string | null;
    fitLeft: number | null;
    stops: number;
    own: string;
    next: { code: string; kind: string } | null;
    queued: string;
    /** the sets left, and those at the start (null: no limit) */
    sets: Record<string, number> | null;
    setsStart: Record<string, number> | null;
    setsTotal: number | null;
    setsMode: string;
    teamName: string;
    teamDrivers: string[];
    mand: ReturnType<Race['mandOf']>;
  }

  // ---- the Pace meter widget (pacewidgets.ts) ----
  /** what the Pace meter draws of a car (engine.ts psInfo, whose ref is the benchmark lap in ms; or the made-up one of pacewidgets.ts sampleInfo) */
  interface PaceMeterInfo {
    kind: string;
    /** the pace over the benchmark (%); none while the lap wears as usual */
    p?: number | null;
    why: string;
    tyres: number;
    fuel: number;
    ref: number;
    src?: unknown;
  }
}

// Types of set r8 (part c): the grid rules of livegrid.ts, the chart widgets (chartwidgets.ts), the General page of the race screen (generalpage.ts)
// and the widget timing figures (timing.ts). docs/typescript-plan.md, phase 8: written from the code that makes each value.
declare namespace SF {
  /** a board's settings in a grid of livegrid.ts: each grid keeps its own (the Leaderboard's widget settings, a Home card and its options, a Driver stats cell) */
  type LiveGridOptions = Record<string, any>; // any: settings of a kind each grid's own page decides (Leaderboard, Home card, Driver stats cell), read by name there; as unknown, liveview.ts would need a cast where it hands a matched design id on
  /** a corner cell of a grid (livegrid.ts: column c and row r, from 1) */
  interface LiveGridCorner {
    c: number;
    r: number;
  }
  /** a corner and the cells it covers (livegrid.ts overlaps, covers) */
  interface LiveGridSpan extends LiveGridCorner {
    w: number;
    h: number;
  }
  /** a board of a grid (livegrid.ts clean): its corner, its span and its settings */
  interface LiveGridBoard extends LiveGridSpan {
    opt: LiveGridOptions;
  }
  /** a grid as livegrid.ts clean makes it */
  interface LiveGridShape {
    cols: number;
    rows: number;
    boards: LiveGridBoard[];
  }
  /** any grid livegrid.ts clean is handed (from the settings, a file, a mistake): checked field by field */
  interface LiveGridInput {
    cols?: unknown;
    rows?: unknown;
    boards?: unknown;
  }
  /** a board of a grid before livegrid.ts clean checked it */
  interface LiveGridRawBoard {
    c?: unknown;
    r?: unknown;
    w?: unknown;
    h?: unknown;
    opt?: unknown;
  }
  /** what livegrid.ts cells gives for a cell: a board at its corner and its index, or an empty cell (B: the board of the grid that uses these
   * rules, such as SF.DriverGridBoard for the Driver stats grid) */
  type LiveGridCell<B = LiveGridBoard> =
    | { board: B; index: number; empty?: undefined; c: number; r: number }
    | { board?: undefined; index?: undefined; empty: true; c: number; r: number };

  /** the live race state a paint of the widgets reads (timing.ts; made by liveshare.ts makeShared, widgetpreview.ts state, and timing.ts overallState) */
  interface TimingFrame {
    eng: TimingEngine;
    /** the time to read the race at (ms on the race's clock) */
    now: number;
    /** ready, countdown, running, paused, between, review, finished */
    phase: string;
    /** the start lights that are on */
    lights?: number;
    /** a call to the Race Director is going on */
    calling?: boolean;
    setup: TimingSetup;
    track?: Track | null;
    heat?: TimingHeat | null;
    /** a race of a championship: the order of its standings if the race ended now (1.68.0) */
    season?: TimingSeason | null;
    /** a heat race: who each participant is, and what the heats that are done (prior) and the earlier rounds (past) left behind */
    roster?: RaceEntry[] | null;
    prior?: TimingPriorEntry[] | null;
    past?: TimingPriorEntry[] | null;
    /** the championship points: of the heats that are done (done: per driver or team), and per place now (list) */
    champ?: { on: boolean; list: number[]; done: Map<string | undefined, number> } | null;
    /** a Time Token Session: the token clocks of the lanes (tokens.ts view) */
    tokens?: TimingTokenClocks | null;
    layout?: Partial<WidgetLayout> | null;
    rowDesigns?: RowDesign[];
    chartDesigns?: ChartDesign[];
    imageSets?: ImageSet[];
    teams?: { id: string; name?: string; picture?: string }[];
    clubLogo?: string;
    /** m or ft */
    distUnit?: string;
    /** the editor's made-up race */
    preview?: boolean;
    /** an overall state (overallState): the state it was made from */
    over?: boolean;
    base?: TimingFrame;
    /** the overall state made from this one (null: none), kept on it once made */
    __over?: TimingFrame | null;
    standings(): TimingRow[];
    rowOf(c: Car | null | undefined): TimingRow | undefined;
    carByLane(lane: number | null | undefined): TimingCar | null;
    flashOf(c: Car): LapFlash | undefined;
    personalBest(driverId: string | undefined): number;
    sessionRecord?(): TimingRecordLap | null;
    trackRecord?(): TimingRecordLap | null;
    laneColorsOf?(lane: number): { bg?: string; color?: string };
    /** what a paint keeps per engine or car (timing.ts beginFrame) */
    [frame: symbol]: WeakMap<object, any> | undefined; // any: per key its own memo (an engine's gaps, a car's lap statistics by kind)
  }
  /** what timing.ts reads of the race engine (engine.ts createRace's R, or the copy a viewer follows; a preview's sample race) */
  interface TimingEngine {
    cars: Car[];
    rivals?: Car[];
    status: Race['status'];
    leadInMs?: number | null;
    flag: Race['flag'];
    endAt: number;
    type: string;
    cfg: Race['cfg'];
    rndSoon?: boolean;
    fuel: FuelSettings;
    penalty: PenaltySettings;
    yellow: YellowSettings;
    safetyCar: SafetyCarSettings | null;
    endurance: EnduranceSettings | null;
    damage: DamageSettings | null;
    failures: FailureSettings | null;
    /** a Distance Race: the distance and the length of every lane (distance.ts config; null: a race of laps or time) */
    distance?: { distance: number; lanes: { lane: number; length: number }[] } | null;
    tyrewear: TyreWearSettings | null;
    pushSave: PushSaveSettings | null;
    pitControl?: PitControlSettings | null;
    elapsed(t: number): number;
    lapElapsed(i: number, t: number): number;
    gapInfo: Race['gapInfo'];
    penMs(c: Car): number;
    pitTime: Race['pitTime'];
    fuelOf(i: number, t: number): number;
    tankOf?(i: number): number;
    limitOf?(c: Car): number;
    lapsOf?(c: Car): number;
    spentOf?(c: Car, t: number, penalties: boolean): number;
    enLook?(i: number, t: number): TimingSwapLook | null;
    damageOf?(i: number, t: number): DamageView | null;
    failureOf?(i: number, t: number): (FailureView & { lapsLeft: number | null }) | null;
    systemEnabled?(key: string): boolean;
    psInfo(c: Car): PushSaveInfo | null;
  }
  /** the race setup as the widgets read it (a preview has only some of its fields, its session type always; solo and ofType: a Solo race, a race of another kind) */
  type TimingSetup = Partial<RaceSetup> & { sessionType: string; solo?: boolean; ofType?: string };
  /** a car a widget shows (timing.ts): the engine's car, a virtual rival, or an overall car of a board that counts over all heats
   * (overallState: virtual, with the car that is racing now as real; it has the fields of a car the widgets read, the rest are missing).
   * Note: it is typed as a whole Car although an overall car lacks the fields no widget reads, so the type promises more than such a car has:
   * code that reads another field of a car here must check that it is there (Partial<Car> would make every widget check every field). */
  interface TimingCar extends Car {
    /** an overall car: the car racing now (null: the driver is not on track) */
    real?: Car | null;
    /** an overall car: the laps of all heats so far */
    lapsAll?: number;
    prior?: TimingPriorEntry | null;
    past?: TimingPriorEntry | null;
    /** an overall car: the heat on the screen is in what the heats left behind already */
    recorded?: boolean;
  }
  /** a place in the standings as the widgets read it (engine.ts standings, multiclass.ts, timing.ts overallState) */
  interface TimingRow extends RaceStanding {
    car: TimingCar;
    /** the place without the virtual rivals */
    physicalPos?: number;
    /** the gap to the leader (ms) */
    gapMs?: number;
    raceClass?: string;
    className?: string;
    classPos?: number;
    classGap?: { kind: string; value: number } | null;
    classPoints?: number;
    classBest?: number | null;
  }
  /** a row of a class of the overall result (race.ts: heat.classRows, season.classRows) */
  interface TimingClassRow {
    participant: number;
    raceClass?: string;
    classPoints?: number;
    classBest?: number | null;
    [field: string]: unknown;
  }
  /** what a participant's earlier heats (prior) or earlier rounds of a championship (past) left behind (race.ts) */
  interface TimingPriorEntry {
    p: number;
    /** the lap times that count */
    valid?: number[];
    best?: number | null;
    laps?: number;
    /** metres (not a number: a heat without metres) */
    dist?: number | null;
    /** the time, with and without penalties */
    t0?: number;
    t1?: number;
  }
  /** the heat info of a heat race as timing.ts reads it: the heats that are done (before: [participant, ms with penalties, ms without]) and the overall order ([participant, score]) */
  interface TimingHeat extends HeatWidgetInfo {
    before?: number[][];
    order?: [number, number][];
    /** what the overall result counts: laps, time, points or distance */
    ovBy?: string;
    classRows?: TimingClassRow[];
  }
  /** a race of a championship (race.ts): the overall order, the points ([participant, with this race, without]) and the class rows */
  interface TimingSeason {
    order?: [number, number][];
    pts?: number[][];
    ovBy?: string;
    classRows?: TimingClassRow[];
  }
  /** a session or track record lap (liveshare.ts sessionRecord, trackRecord) */
  interface TimingRecordLap {
    time: number;
    name?: string;
  }
  /** the token clocks of a Time Token Session (tokens.ts view) */
  interface TimingTokenClocks {
    stateOf(lane: number, T: number): string;
    left(lane: number, T: number): number;
    warnColor: string;
    outColor: string;
  }
  /** what timing.ts reads of a car's swaps in an Endurance Race (engine.ts enLook, on endurance.ts look) */
  interface TimingSwapLook {
    /** ok, soon, due or overdue */
    state: string;
    left: number | null;
    /** seconds overdue */
    over: number;
    stintMs: number;
    standLeft: number | null;
    /** who is at the wheel, and who is next */
    driver: string;
    next: string;
  }
  /** the laps of a car that count for its average and median, worked out once per paint (timing.ts lapStats) */
  interface TimingLapStats {
    laps: readonly number[];
    readonly mean: number;
    readonly median: number;
  }
  /** the options of a row of the Settings Sheet as generalpage.ts R makes it: the hint under its name, and a class */
  interface GeneralRowOptions {
    hint?: Element[];
    cls?: string;
  }
  /** how generalpage.ts makes a row of the Settings Sheet (R of build or storageOn): its name, the words under it, its controls (a control, a list, or null) */
  type GeneralRowMaker = (title: string, desc: string, controls: unknown, o?: GeneralRowOptions) => HTMLElement;
  /** how generalpage.ts makes a group of rows of the Settings Sheet in a box (group of build or storageOn): its heading and note, its rows (null: left out) */
  type GeneralGroupMaker = (into: HTMLElement, title: string, note: string, rows: (HTMLElement | null)[]) => HTMLElement;
  /** a page of App Settings in the Double Rail (generalpage.ts SettingsRail PAGES): its lead, and where its tabs, sections and body are */
  interface SettingsRailPage {
    lead: string;
    /** every section of the page, one under the other */
    all?: boolean;
    /** the selector of the page's own tabs, and the name of their list */
    tabs?: string;
    tabsLabel?: string;
    /** the selector of the part that becomes the sheet */
    body?: string;
    /** the sections as tabs, after this element */
    secTabs?: string;
    /** a section of the page that is not shown now */
    hide?: (id: string) => boolean;
  }
  /** what a chart widget is drawn for (chartwidgets.ts: Timing's frame, or the editor's sample race): the race, the records, the lane colours and the saved chart designs */
  interface ChartWidgetState extends ChartExtraState {
    track?: { targetLap?: unknown; trackDesign?: TrackDesignSaved | null; lanes?: unknown; name?: string } | null;
    personalBest?(driverId: string | undefined): number;
    trackRecord?(): TimingRecordLap | null;
    layout?: Partial<WidgetLayout> | null;
    chartDesigns?: ChartDesign[];
  }
  /** a driver's line of a chart as chartwidgets.ts model makes it: its reference and latest value (s; null: none), and whether it is a virtual rival */
  interface ChartWidgetSeries extends ChartSeries {
    reference: number | null;
    latest: number | null;
    virtual: boolean;
  }
  /** a chart as chartwidgets.ts model makes it (D: its cleaned design): the lines, the laps shown (from, last), and how many laps were left out */
  interface ChartWidgetModel<D> {
    d: D;
    series: ChartWidgetSeries[];
    from: number;
    last: number;
    excluded: number;
  }
  /** a widget as timing.ts draws it: a layout's widget, or a part of one (a leaderboard of a grid, a cell, a composition's component); a chart has its size */
  type TimingWidget = Partial<Widget> & { type: string; chartSize?: { width: number; height: number } };
  /** what timing.ts content gives for a widget: its HTML, and maybe its colours, a button's state, the design rule that holds, the charts of a composition */
  interface TimingContent {
    html: string;
    bg?: string;
    color?: string;
    button?: boolean;
    disabled?: boolean;
    designRule?: unknown;
    components?: WidgetComponentDescriptor[];
    chartTrack?: unknown;
    /** the rows of the classic leaderboard and its options with the device columns (its card: widgetcards.ts) */
    rows?: LeaderboardRow[];
    boardOpt?: WidgetOptions;
  }
}

// The types of part d of set r8 of docs/typescript-plan.md, phase 8 (the Performance figures, the Paddock screens, the announcer, the packs,
// the rule plugins, the widget settings, the database views, the seat swap, the DS simulator and protocol, the Trackmate monitor, BoP and the
// smaller screens beside them): what those files make and pass around that the shared types do not already name.
declare namespace SF {
  // ---- perf.ts: the Performance line and report ----
  /** a part of a screen update or a script, by name, in ms (perf.ts outParts, loafFrom) */
  interface PerfPart {
    name: string;
    ms: number;
  }
  /** the widgets of one type in one update, added up (perf.ts worstWidgets, outWidgets) */
  interface PerfWidgetSum {
    type: string;
    count: number;
    ms: number;
    draw: number;
    write: number;
    fit: number;
  }
  /** an update of SLOW_UPDATE ms or more kept for the window (perf.ts createMonitor: [time, ms, parts, widgets]) */
  type PerfSlowUpdate = [number, number, [string, number][] | null, PerfWidgetSum[] | null];
  /** a long animation frame made safe (perf.ts loafFrom) */
  interface PerfLoaf {
    dur: number;
    script: number;
    render: number;
    forced: number;
    top: PerfPart | null;
  }
  /** a script of a long animation frame, as the browser tells it (perf.ts loafFrom; not in the DOM types) */
  interface PerfLoafScript {
    duration?: number;
    forcedStyleAndLayoutDuration?: number;
    sourceFunctionName?: string;
    invoker?: string;
    sourceURL?: string;
  }
  /** a long-animation-frame entry: a PerformanceEntry with what Chromium adds (perf.ts loafFrom; not in the DOM types) */
  interface PerfLoafEntry {
    duration: number;
    startTime: number;
    renderStart?: number;
    scripts?: PerfLoafScript[];
  }
  /** the counts of the Delta Timer badges of one widget type in one second (perf.ts createMonitor delta; counted by a reason's name) */
  interface PerfDeltaCounts {
    [count: string]: number;
    calls: number;
    skip: number;
    kept: number;
    steps: number;
  }
  /** the first measure of a Delta Timer badge: the badge box and its text, px (perf.ts geo) */
  interface PerfDeltaGeo {
    boxW: number;
    boxH: number;
    w: number;
    h: number;
    row: boolean | null;
  }
  /** how the last Delta Timer badge of a widget type was measured (perf.ts createMonitor delta) */
  interface PerfDeltaLast {
    m: PerfDeltaGeo | null;
    how: string | null;
    steps: number;
    from: string | null;
    to: string | null;
  }
  /** the Delta Timer badges of one widget type over the last ten seconds (perf.ts snapshot) */
  interface PerfDeltaRow {
    type: string;
    calls: number;
    skipped: number;
    measured: number;
    first: number;
    shape: number;
    recheck: number;
    again: number;
    resize: number;
    kept: number;
    roomy: number;
    shrunk: number;
    tight: number;
    unknown: number;
    steps: number;
    last: PerfDeltaLast | null;
  }
  /** the one-second pile the parts, the widgets and the badges of the updates are added to (perf.ts createMonitor pile) */
  interface PerfBucket {
    start: number;
    parts: Record<string, number>;
    widgets: Record<string, number[]>;
    deltas: Record<string, PerfDeltaCounts>;
  }
  /** the worst figures of the race that started last, as the monitor keeps them (perf.ts createMonitor newRace) */
  interface PerfRaceWorst {
    wall: number;
    t0: number;
    frame: number;
    update: number;
    updateAt: number | null;
    updateParts: [string, number][] | null;
    updateWidgets: PerfWidgetSum[] | null;
    long: number;
    load: number;
    loaf: number;
    minFps: number | null;
  }
  /** the worst figures of the race as the snapshot tells them (perf.ts snapshot) */
  interface PerfRaceOut {
    wall: number;
    seconds: number;
    frame: number;
    update: number;
    updateAt: number | null;
    updateParts: PerfPart[];
    updateWidgets: PerfWidgetSum[];
    long: number;
    load: number;
    loaf: number;
    minFps: number | null;
  }
  /** the slowest update of a history row, when it kept its parts and widgets (perf.ts slowOf) */
  interface PerfSlowRow {
    ms: number;
    parts: PerfPart[];
    widgets: PerfWidgetSum[];
  }
  /** a row of the history, one every 30 seconds of a race (perf.ts sample) */
  interface PerfHistoryRow {
    at: number;
    fps: number | null;
    update: number | null;
    updateMax: number | null;
    load: number | null;
    memMB: number | null;
    winCpu: number | null;
    heapMB: number | null;
    dom: number | null;
    slow: PerfSlowRow | null;
  }
  /** something that happened, with its clock time (perf.ts mark, cleanMain) */
  interface PerfMark {
    at: number;
    text: string;
  }
  /** the slow frames of the last ten seconds, on average (perf.ts snapshot) */
  interface PerfLoafSum {
    count: number;
    avg: number;
    max: number;
    script: number;
    render: number;
    forced: number;
    top: PerfPart[];
  }
  /** the widgets of a type, on average per update (perf.ts snapshot) */
  interface PerfWidgetAvg {
    type: string;
    avg: number;
    draw: number;
    write: number;
    fit: number;
    count: number;
  }
  /** what the window measured over the last ten seconds; race, history and marks are added last (perf.ts snapshot) */
  interface PerfSnapshot {
    seconds: number;
    fps: number | null;
    slowest: number | null;
    updates: number | null;
    updateAvg: number | null;
    updateMax: number | null;
    updateLoad: number | null;
    longCount: number;
    longMax: number;
    skipped: number | null;
    parts: { name: string; avg: number }[];
    widgets: PerfWidgetAvg[];
    delta: PerfDeltaRow[];
    loaf: PerfLoafSum | null;
    race?: PerfRaceOut | null;
    history?: PerfHistoryRow[];
    marks?: PerfMark[];
  }
  /** what the monitor keeps (perf.ts createMonitor) */
  interface PerfMonitorState {
    frames: [number, number][];
    updates: [number, number][];
    longs: [number, number][];
    skip: [number, number][];
    loafs: [number, PerfLoaf][];
    buckets: PerfBucket[];
    cur: PerfBucket | null;
    last: number | null;
    started: number | null;
    race: PerfRaceWorst | null;
    hist: PerfHistoryRow[];
    histAt: number | null;
    marks: PerfMark[];
    upd: [string, number][];
    updw: [string, number, number, number][];
    slowups: PerfSlowUpdate[];
    dlast: Record<string, PerfDeltaLast>;
  }
  /** a window of the app as the core tells it, made safe (perf.ts cleanMain) */
  interface PerfWindow {
    title: string;
    live: boolean;
    visible: boolean;
    minimized: boolean;
    focused: boolean;
    pid: number | null;
    cpu: number | null;
    memMB: number | null;
    shares: boolean;
  }
  /** what only the window knows, for the report (perfui.ts panel: the look, picmemo.ts linkStats, race.ts PerfUI.race) */
  interface PerfReportExtra {
    version?: string;
    when?: string;
    screen?: { w: number; h: number; dpr: number } | null;
    look?: { depth: string; layers: boolean } | null;
    links?: {
      on?: boolean;
      count?: number;
      bytes?: number;
      ready?: { made?: number; left?: number; waiting?: number; ms?: number };
    } | null;
    race?: { name?: string; widgets?: number; lanes?: number } | null;
  }
  /** the clocks of a monitor, for the tests (perf.ts createMonitor) */
  interface PerfMonitorOptions {
    now?: () => number;
    wall?: () => number;
  }

  // ---- paddockui.ts: the Dealership connection form ----
  /** what the Dealership form is told (paddockui.ts mount): a dialog of its own, the short form, what to do when it changed something */
  interface PaddockUIOptions {
    modal?: boolean;
    compact?: boolean;
    onChanged?: (status: PaddockStatusView) => unknown;
  }
  /** a host that limits connection attempts for a while (paddock:status cooldowns; paddockui.ts remaining) */
  interface PaddockCooldown {
    code?: string;
    host: string;
    address?: string;
    until: number;
  }
  /** a linked car as the Paddock status lists it (paddockui.ts paint) */
  interface PaddockLinkedCar {
    name: string;
    archived?: boolean;
    capturedAt?: string;
  }
  /** a warning Paddock gave on a delivered result (paddock:status deliveries; paddockui.ts paint) */
  interface PaddockDeliveryWarning {
    code: string;
    carName?: string;
    carId?: string;
  }
  interface PaddockDelivery {
    warnings?: PaddockDeliveryWarning[];
    receiptCheckError?: string;
    databaseId?: string;
  }
  /** the Paddock status as the Dealership form reads it (paddock:status; paddockui.ts mount) */
  interface PaddockStatusView {
    connection?: (PaddockConnection & { automatic?: boolean }) | null;
    connected?: boolean;
    hasCode?: boolean;
    error?: string;
    linked: PaddockLinkedCar[];
    deliveries: PaddockDelivery[];
    cooldowns?: PaddockCooldown[];
  }
  /** the older local connections and the transfers, added to the Dealership form (paddocklocalui.ts) */
  interface PaddockLocalUIModule {
    mount(
      api: unknown,
      dialog: HTMLElement,
      run: (f: () => unknown) => unknown,
      state: () => PaddockLocalState,
      loadCatalogue: (force?: boolean) => unknown
    ): { paint(): void; refresh(): Promise<void> };
  }
}

// The announcer (announcer.ts)
declare namespace SF {
  /** what the announcer is made with (announcer.ts create; race.ts mkAnn): the audio set's call settings, and how the race is spoken */
  interface AnnouncerOptions extends AudioCallOptions {
    driverBy?: string;
    lapsToGo?: unknown;
    minutesToGo?: unknown;
    distances?: unknown;
    closeGap?: unknown;
    battleLaps?: unknown;
    nearRecord?: unknown;
    noLapSeconds?: unknown;
    lapSound?: boolean;
    base?: { personal?: Iterable<readonly [string, number]>; track?: number };
    names?: Record<string, { file?: string; say?: string } | undefined>;
  }
  /** what the race screen tells the announcer at each look (announcer.ts observe; race.ts announce) */
  interface AnnouncerContext {
    phase: string;
    lights?: number;
    now?: number;
    heat?: {
      idx: number;
      count: number;
      total?: number;
      final?: string;
      /** the seconds of the break that are left */
      breakLeft?: number;
      /** between two heats: who leads over all heats, in words */
      leader?: Record<string, unknown> | null;
    } | null;
    hardware?: AudioHardware | null;
    lineup?: AnnouncerLineupEntry[];
    /** the call before the start is being said */
    calling?: boolean;
    idle?: (c: Car, i: number) => boolean;
  }
  /** the timing device the announcer is told about (race.ts audioHardware; audiocalls.ts monitor): its link lost and back, and a dongle refused for old firmware */
  interface AudioHardware {
    id: string;
    connected: boolean;
    name?: string;
    /** (SlotForge Grid) the oXigen dongle was refused: its firmware is too old */
    firmwareOld?: boolean;
  }
  /** a driver of the heat that is next, with the slot and the controller (announcer.ts observe; race.ts lineupNow) */
  interface AnnouncerLineupEntry {
    name: string;
    nickname?: string;
    callsign?: string;
    lane?: number;
    /** (SlotForge Grid) the controller of the car: its device address, else its slot + 1 */
    controller?: number;
  }
  /** what a sentence's conditions are checked against (announcer.ts factsOf) */
  interface AnnouncerFacts {
    driverId: string;
    place: number | null;
    time: number | null;
    gap: number | null;
    behind: number | null;
  }
  /** a call the announcer makes, with the values of its sentences (announcer.ts observe, request) */
  interface AnnouncerOut {
    call: string;
    vars: Record<string, unknown>;
    facts?: AnnouncerFacts;
    /** another call is said instead: only the background sounds of this one play */
    quiet?: boolean;
  }
  /** the race as the announcer looked at it last: the engine, and the gaps and standings worked out once per look (announcer.ts create) */
  interface AnnouncerLook {
    eng: Race | null;
    info: ReturnType<Race['gapInfo']> | null;
    st: RaceStanding[] | null;
    ctx?: AnnouncerContext;
  }
  /** what the announcer remembers between two looks (announcer.ts create) */
  interface AnnouncerState {
    phase: string | null;
    flag: string;
    leader: number | null;
    laps: number[];
    pos: number[];
    lastLapDone: boolean;
    distDone: number[];
    ev: number;
    low: boolean[];
    finished: boolean;
    ready: boolean;
    togoDone: number[];
    minDone: number[];
    lastOther: boolean[];
    lastCar: number;
    down: number[];
    near: ({ other: number; laps: number; said: boolean; battle: boolean } | null)[];
    half: boolean[];
    stuck: number[];
    /** what the penalty points of each car cost so far: time (ms), laps, and the stop still to make (seconds) */
    pen: { ms: number; laps: number; stop: number }[];
    /** the yellow flag that is up came with the Safety Car, and its call was said */
    sc?: boolean;
    condFor?: Race;
    lights?: number;
    soon?: boolean;
  }
  interface Car {
    /** a virtual rival that is only there to compare with (virtual rivals; race.ts) */
    comparisonOnly?: boolean;
  }
}
// The Content Packs page (packsui.ts)
declare namespace SF {
  /** a theme of a content pack (packs:list; packsui.ts render) */
  interface ContentPackTheme {
    id: string;
    name: string;
    colors: Record<string, string>;
    warnings: string[];
  }
  /** a content pack as the pack library shows it: installed, or chosen to install (packs:list, packs:open; packsui.ts render) */
  interface ContentPackView {
    manifest: { id: string; name: string; author?: string; version?: string; license?: string; description?: string };
    enabled?: boolean;
    compatibility?: string;
    counts: Record<string, number>;
    themes: ContentPackTheme[];
    previousVersion?: string;
    previousAuthor?: string;
  }
  /** the content of one kind that can be put in a pack: its name, and the saved items (packs:list choices) */
  interface ContentPackChoice {
    label: string;
    items: { id: string; name: string }[];
  }
  /** the pack library as the Content Packs page shows it (packs:list; packsui.ts render) */
  interface ContentPackModel {
    raceLocked?: boolean;
    error?: string;
    packs: ContentPackView[];
    choices: Record<string, ContentPackChoice>;
    apiVersion: number | string;
    appVersion: string;
    /** the SlotForge version packs are checked against (Grid 1.x: SlotForge Timing 2.7.0) */
    compatVersion?: string;
    canRecover?: boolean;
  }
}
// The rule plugins (ruleplugin.ts)
declare namespace SF {
  /** a step of a rule plugin's plan, checked by ruleplugin.ts expression: a variable ({ var }) or an operator with its arguments ({ op, args }) */
  interface RuleExpression {
    var?: string;
    op?: string;
    args?: RuleExpr[];
  }
  /** an expression of a rule plugin's plan: a number, or a step (ruleplugin.ts expression, evaluate) */
  type RuleExpr = number | RuleExpression;
  /** a rule plugin as the race keeps it: who made it, its settings, and the checked plan (ruleplugin.ts snapshot; engine.ts) */
  interface RulePluginSnapshot {
    api: number;
    id: string;
    name: string;
    version: string;
    digest: string;
    settings: Record<string, unknown>;
    plan: Record<string, RuleExpr>;
  }
  interface Car {
    /** the time a rule plugin added, as a read-only viewer of the race gets it instead of the plugin laps (liveshare.ts; ruleplugin.ts timeOf) */
    pluginTimeMs?: number;
  }
}
// Moving the Timing collection to Paddock (paddockcollection.ts)
declare namespace SF {
  /** the saved plan of the collection migration as the renderer gets it (paddock-collection-store.ts summary): its state, the counts of the
   * cars and the sessions by state, and the items (SF.CollectionMigrationItem, types/shared/m1.d.ts) kept local or that need attention */
  interface CollectionMigrationSummary {
    id: string;
    databaseId: string;
    state: string;
    error: string;
    counts: { cars: Record<string, number>; sessions: Record<string, number> };
    total: number;
    items: CollectionMigrationItem[];
    createdAt: string;
  }
  /** what the collection migration tells when asked for its status (paddock:collection-migration action 'status') */
  interface CollectionMigrationStatus {
    available?: boolean;
    plan?: CollectionMigrationSummary | null;
    counts?: { cars?: number; sessions?: number };
  }
  /** a Timing car in the migration preview, with the Paddock cars it may be (paddockcollection.ts open) */
  interface CollectionMigrationCar {
    id: string;
    name: string;
    paddock?: unknown;
    matches: { id: string; name: string }[];
  }
  /** what would be moved (paddock:collection-migration action 'preview') */
  interface CollectionMigrationPreview {
    cars: CollectionMigrationCar[];
    sessions: unknown[];
    laps: number;
    revision: unknown;
  }
  /** a request to the collection migration (paddockcollection.ts open): status, preview, start (with the choices per car), pause or resume */
  interface CollectionMigrationRequest {
    action: string;
    revision?: unknown;
    choices?: Record<string, { action: string; carId?: string }>;
  }
}
// The list views of the database pages (database/views.ts)
declare namespace SF {
  /** a column a list can show that is not a field of the record (database/views.ts VIRTUAL): its title, and its text for a race setup */
  interface DbVirtualColumn {
    label: string;
    get: (i: RaceSetup) => string;
  }
  /** a column (or a row) a View settings bar offers (database/views.ts viewGroup): its title, and when it is shown */
  interface ViewChoice extends ViewColumn {
    label: string;
    note?: string;
  }
}
// Swap Seats (heats/swapseats.ts)
declare namespace SF {
  /** the car of a lane as a saved Swap Seats race keeps it (heats/swapseats.ts keep; session.laneCars) */
  interface SwapSeatsLaneCar {
    lane: number;
    carId: string;
    carName: string;
  }
  /** how a lane car did over all heats of a saved race (heats/swapseats.ts cars) */
  interface SwapSeatsCarRow extends SwapSeatsLaneCar {
    laps: number;
    best: number | null;
    by: string;
    drivers: number;
  }
  interface Session {
    /** the cars of the lanes of a Swap Seats race (race.ts; heats/swapseats.ts keep) */
    laneCars?: SwapSeatsLaneCar[];
  }
  interface HeatResultRow {
    /** the lane car of the row, its best lap and its time with penalties (engine/heats.ts; heats/swapseats.ts) */
    carId?: string;
    best?: number;
    spentPen?: number;
    /** (null: a row without a time yet, engine/heats.ts tally) */
    total?: number | null;
  }
}
/// Balance of Power (bop.ts)
declare namespace SF {
  /** a stretch of a race in which a car had BoP: its percentage, the first and the last lap it applied to (null: it still applies) (bop.ts periodsOf) */
  interface BopPeriod {
    pct: number;
    from: number;
    to: number | null;
  }
}
// The plugin pages (pluginpages.ts)
declare namespace SF {
  interface PluginDisplayView {
    /** what the page or tool is for (plugindisplay.ts descriptor; pluginpages.ts show) */
    description?: string;
  }
  /** an input of a plugin's widget, page or tool (the display catalogue; pluginpages.ts readFields) */
  type PluginDisplaySetting = NonNullable<PluginDisplayView['settings']>[number];
}

// Types of set r8 (part e): the audio set editor's studio (audiostudio.ts), Layout Try in the Layout Editor (layouttry.ts) and the Resource
// Systems' editor and race panel (resourceui.ts). docs/typescript-plan.md, phase 8: written from the code that makes each value.
declare namespace SF {
  // ---- the audio set editor (audiostudio.ts) ----
  /** (merged) a sentence of an audio set also keeps the name of its recording (audioedit.ts writes it with the file) */
  interface AudioLine {
    fileName?: string;
  }
  /** what the audio studio shows (audiostudio.ts audioView; audioedit.ts and audioboothview.ts change it): the tab, the subject, the open call,
   * the search and filter, the preset, the sentence shown per call, the folders that are open, and the sentence to hear */
  interface AudioStudioView {
    tab: string;
    category: string;
    call: string;
    search: string;
    filter: string;
    profile: string;
    variations?: Record<string, number>;
    folders?: Record<string, boolean>;
    tryText?: string;
  }
  /** a call of the audio set being edited (audioedit.ts audEd.draft, from Sound.defaultSet and Sound.normalize): every call has its sentences */
  interface AudioStudioDraftCall extends AudioCall {
    lines: AudioLine[];
  }
  /** the audio set being edited (audioedit.ts audEd.draft): the editor keeps the volume a number; the call settings are read by their key */
  interface AudioStudioDraft extends AudioSet {
    volume: number;
    calls: Record<string, AudioStudioDraftCall>;
    [setting: string]: unknown;
  }
  /** a race call or an ambient sound as the audio studio draws it (announcer.ts CALLS and AMBIENT): a race call has a group, an ambient sound
   * a section (and loop when it plays on and on) */
  interface AudioStudioCallDef {
    id: string;
    group?: string;
    section?: string;
    label: string;
    vars: string[];
    loop?: boolean;
    added?: boolean;
  }

  // ---- Layout Try in the Layout Editor (layouttry.ts) ----
  /** the sample race of Layout Try (layouttry.ts start and compute): the time (ms), the moment, the cars, 1x or 4x, whether it runs, and what
   * WidgetPreview.play made of it (the race state the widgets read, the leader's lap, the clock). start keeps the options it was given (fresh) */
  interface LayoutTryPlay {
    t: number;
    moment: string;
    lanes: number;
    speed: number;
    running: boolean;
    /** (only passed on to the widgets' preview, editor.ts editorPreviewContext) */
    shared?: unknown;
    lap?: number;
    clock?: string;
    fresh?: boolean;
  }
  /** (merged) what Layout Try keeps on the layout being edited (layouttry.ts): the sample race, its timer, and how a warning selects a widget */
  interface LayoutEditing {
    /** (2026-12, Leaderboard Editor) the widget theme the rows are previewed in (not saved) */
    rowPreviewTheme?: string;
    play?: LayoutTryPlay | null;
    playTimer?: ReturnType<typeof setInterval> | null;
    ltSelect?: (i: number) => void;
  }
  /** a widget's element on the Layout Editor's canvas as Layout Try paints it (layouttry.ts paintFrame): the html and the colours it drew last */
  type LayoutTryWidgetElement = HTMLElement & { _ltHtml?: string; _ltLook?: string };
  /** a race setup that uses a layout, on its main screen or its second display (layoutcheck.ts usedBy) */
  interface LayoutTrySetupUse {
    id: string;
    name: string;
    screen: string;
  }
  /** the answer of Layout Try's Delete (layouttry.ts askDelete): what the race setups use instead, the race setups, and those that use it */
  interface LayoutTryDeleteAnswer {
    instead: string;
    setups: RaceSetup[];
    used: LayoutTrySetupUse[];
  }

  // ---- the Resource Systems (resourceui.ts) ----
  /** the Resource System being edited (resourceui.ts resourceEditor): its id once saved, the form's draft (its fields are read and written by
   * the name in the form's data-resource), whether it changed or is saving, and the open section of the rail */
  interface ResourceEditorState {
    id?: string;
    draft: ResourceSettings & { [field: string]: unknown };
    dirty: boolean;
    saving?: boolean;
    rail?: string;
  }
  /** a change of an account as the ledger keeps it (resource-checkpoint.ts: the race's event with its run, when it was recorded, and the
   * owner's name and Resource System) */
  interface ResourceLedgerEntry extends ResourceEvent {
    runId: string;
    date: string;
    ownerName: string;
    profileId: string;
  }
  /** (merged) what resources.ts attach adds to a race that has resources: the balance of a car's owner, and the director's adjustment */
  interface RaceScreenEngine {
    resourceBalance?(c: Car): Record<string, number>;
    resourceAdjust?(i: number, kind: string, n: number, reason: string, t?: number): boolean;
  }
}
