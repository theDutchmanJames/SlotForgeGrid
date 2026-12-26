// The types of set r3 (docs/typescript-plan.md, phase 8, typed by hand): Home (landing.ts), the Record Book, the results and the sheets of the
// Database, the statistics, Virtual Rivals, Endurance, Time Tokens, the leaderboard rows, the widgets' views and compositions, the parallel port and
// timing plugins, the dialogs and the smaller renderer files of the set. Fields the global records lack (Slotcar, MultiClassSystem) are added by
// interface merging.
declare namespace SF {
  /** a slot car as Home and the car lists use it: a car of the shared library carries its link (landing.ts, paddock.ts link) */
  interface Slotcar {
    paddock?: SlotcarPaddockLink;
    /** a car of the shared library that is offered but not linked yet: its id there (landing.ts renderHome) */
    _sharedCar?: string;
    /** the shared library is on this computer (landing.ts renderHome) */
    _sameComputerLibrary?: boolean;
  }
  /** a record Home offers in a list of choices (landing.ts optionsOf): a car, with its link to the shared library, or a team */
  type HomeOptionRecord = RecordBase & Pick<Slotcar, 'paddock' | '_sameComputerLibrary'>;
  /** where a car of the shared library comes from (paddock.ts link, landing.ts renderHome) */
  interface SlotcarPaddockLink {
    name?: string;
    databaseId?: string;
    carId?: string;
    archived?: boolean;
  }

  /** a lane (or a participant) of the race on Home: who drives, in what (landing.ts renderHome rows, kept in the setting assignments) */
  /** a place of Home's starting grid (qualgrid.ts order) */
  interface QualGridSlot {
    pos: number;
    slot: number;
    driverId: string;
    name: string;
    best: number | null;
    qualified: boolean;
  }
  interface HomeLaneRow {
    raceClass?: string;
    /** (oXigen speed effects O8) the driver level for this race ('' the driver's own) */
    level?: string;
    driverId?: string;
    carId?: string;
    rivalProfileId?: string;
    teamId?: string;
    /** not here today (a rotation setup of before phase 6; no longer set, a saved row may still have it) */
    absent?: boolean;
    /** (the rows are changed by the name of a field) */
    [field: string]: unknown;
  }

  /** a list Home reads (app.ts readReferenceSet): the records of one kind and the revision of the catalogue they come from */
  interface HomeReferenceGroup {
    items: any[]; // any: records of eleven kinds in one list of lists; each is typed where landing.ts uses it
    revision?: string | null;
    scope?: string;
  }
  /** the lists of the last drawing of Home, used again for a moment (landing.ts renderHome) */
  interface HomeListsCache {
    sys: Record<string, unknown>;
    epoch: number;
    at: number;
    key: string;
    groups: HomeReferenceGroup[];
    extra: any; // any: the lists of three kinds (Multi-Class Systems, race classes, Rival Setups), typed where landing.ts uses them
  }

  /** a session of a championship in the order they are driven (landing.ts renderHome champNow): round ri, session si */
  interface ChampionshipPick {
    ri: number;
    si: number;
    r: ChampRound;
    s: ChampSession;
  }

  /** a card in the grid of Home (homegrid.ts, livegrid.ts; GridBoard: types/renderer/r7.d.ts): opt.card says which card */
  type HomeGridBoard = GridBoard<{ card?: string; [option: string]: unknown }>;
  /** a cell of the grid as Customize draws it (livegrid.ts cells): a board at its corner, or an empty cell */
  type HomeGridCell =
    | { board: HomeGridBoard; index: number; empty?: undefined; c: number; r: number }
    | { board?: undefined; index?: undefined; empty: boolean; c: number; r: number };

  /** the grid of the cards of Home (homegrid.ts gridOf, saved in the setting homeGrid) */
  type HomeGrid = { cols: number; rows: number; boards: HomeGridBoard[] };
  /** a card of Home that shows car pictures, drawn again once the pictures are read (landing.ts renderHome) */
  interface HomePictureCard {
    /** 'mileage' or 'service' (landing.ts pushes only these) */
    key: string;
    data: HomeCardData;
    board: HomeGridBoard;
  }

  /** a saved Multi-Class System with its classes and its default class per driver (multiclass.ts clean, cleanAssignments) */
  interface MultiClassSystem {
    classes?: MultiClassProfileClass[];
    driverClasses?: MultiClassDriverClass[];
  }
  /** the default class of a driver in a Multi-Class System */
  interface MultiClassDriverClass {
    driverId: string;
    classId: string;
  }

  /** the names of what was deleted, read with the record book's pages (api.historyPage refs; database/recordbookview.ts) */
  type RecordBookRefs = {
    drivers: Driver[];
    slotcars: Slotcar[];
    tracks: Track[];
    sessions: Session[];
  };
  /** what a race opened from a driver's page goes back to: a function with the words of its button (database/recordbookview.ts rbDriverPage) */
  type RecordBookBack = (() => void) & { label?: string };
  /** a lap of the track records or the personal bests (api.historyPage): it always has its track, driver and day */
  interface RecordBookLap extends Lap {
    trackId: string;
    driverId: string;
    date: string;
  }
  /** the record of a track as the record book shows it: the lap that holds it, the races on the track, its history (database/recordbookview.ts) */
  interface RecordBookTrackRecord {
    track: Track;
    lap: RecordBookLap;
    races: number;
    history: RecordBookRecordStep[];
  }
  /** a time the record of a track was set (recordbook.ts history): oldest first, the record of now last */
  interface RecordBookRecordStep {
    time: number;
    driverId: string;
    name: string;
    car: string;
    date: string;
    race: string;
    sessionId: string;
  }
  /** what a driver's page of the record book is drawn from (database/recordbookview.ts renderRecordBook openDriver) */
  interface RecordBookDriverOptions {
    cars: Slotcar[];
    carRevision: unknown;
    sessions: Session[];
    personal: RecordBookLap[];
    records: RecordBookLap[];
    tracks: Track[];
    drivers: Driver[];
    helmet: (id: string | undefined) => string;
    nameOfDriver: (id: string | undefined) => string;
    refs: RecordBookRefs;
    /** (SlotForge Grid) the saved laps: the deslots guessed from slow laps where no device counted (the Record Book has none: no guess) */
    laps?: LapFields[];
    back: () => void;
    /** the label of the back button (Record book when left out) */
    backLabel?: string;
    reload: (id: string) => void;
    openRace: (sid: string, back?: RecordBookBack) => void;
  }

  /** a part of Database › Statistics (database/statisticsview.ts) */
  type StatisticsKind = 'drivers' | 'cars' | 'tracks';

  /** what goes in the PDF of a session (database/results.ts pdfChoice): the pages, colour or mono, the columns of the results table */
  interface PdfChoice {
    results: boolean;
    heats: boolean;
    tyres: boolean;
    laps: boolean;
    drivers: boolean;
    mode: string;
    columns: string[];
  }
  /** the results a page of the history gives the results list (database/results.ts renderHistoryPool, database/recordbookview.ts rbOpenRace) */
  interface ResultsPoolSupplied {
    sessions: Session[];
    laps: Lap[];
    refs: any; // any: wire data (api.historyPage, api.historySession: the names of what was deleted, by kind)
    page: any; // any: wire data (api.historyPage)
    detail?: any; // any: wire data (api.historySession)
    /** every lap of the open session when its teams need them (`laps` holds one page of 100) */
    teamLaps?: Lap[] | null;
    reload: () => void;
    only?: boolean;
  }

  /** a car's tyre stints as bars (stats.ts tyreStints): its row in the standings, the groups (one per heat) and the totals */
  interface TyreStintLine {
    row: number;
    who: string;
    groups: TyreStintGroup[];
    stops: number;
    ms: number;
    msText: string;
    worn: number;
    last: string;
  }
  /** the stints of one heat (or of the whole race) of a car (stats.ts tyreStints): total is set once all its stints are in */
  interface TyreStintGroup {
    label: string;
    stints: TyreStintBar[];
    total?: number;
  }
  /** a bar of a tyre stint (stats.ts tyreStints): the tyre, its colours, its width (laps or metres) and its labels */
  interface TyreStintBar {
    tyre: string;
    name: string;
    color: string;
    ink: string;
    size: number;
    laps: number;
    worn: number;
    life: number;
    label: string;
    short: string;
    end: string;
    cls: string;
  }

  /** a Rival Setup as a race uses it (virtualrival.ts clean): the recorded laps it replays and how */
  type VirtualRivalProfile = {
    name: string;
    trackId: string;
    trackName: string;
    laneLength: number;
    sourceId: string;
    sourceDriverId: string;
    sourceHeat: string;
    sourceName: string;
    carName: string;
    recording: { time: number; lap: number; pit: boolean; invalid: boolean }[];
    from: number;
    to: number;
    includePits: boolean;
    speed: number;
    /** after the last lap: 'finish', 'repeat' or 'reference' */
    end: string;
    reference: number;
    /** 'competitor' or 'comparison' */
    mode: string;
    canFinish: boolean;
    /** (phase 7) the ghost car: its settings, when this rival is the ghost and not a replay (virtualrival.ts ghostOptions) */
    ghost?: GhostSettings;
  };
  /** (phase 7) the ghost car of a race (impact study §13; virtualrival.ts ghostOptions, from the Ghost car settings of the race setup) */
  interface GhostSettings {
    /** 'beat' Beat the Ghost, 'pacer' the ghost laps at a set pace for the field, 'smart' its pace follows the drivers' best lap */
    format: 'beat' | 'pacer' | 'smart';
    /** the target lap (ms): the ghost's pace (beat, pacer), and its first pace before a driver has a best lap (smart) */
    lapMs: number;
    /** smart: the ghost's lap as a percentage of the best lap of the drivers (100 = the same, 102 = 2 % slower) */
    pct: number;
    /** what drives it: 'virtual' (no car: laps on the race clock), 'oxigen' (a controller's car at a minimum speed SlotForge sets),
     * 'cu' (the Carrera ghost car, address 7, at the speed set on the Control Unit), 'throttle' (a Carrera driver address under host throttle, C)
     * or 'arcpro' (a Scalextric Pro car ID the powerbase drives at a constant speed SlotForge sets) */
    drive: 'virtual' | 'oxigen' | 'cu' | 'throttle' | 'arcpro';
    /** oXigen: the controller ID of the ghost; Carrera throttle: the driver address (1-6); ARC Pro: the car ID (1-6) */
    id: number;
    /** the safe ceiling: oXigen minimum speed (1-127), Carrera throttle (1-15), ARC Pro power (1-63). The ghost never goes faster */
    safe: number;
    /** (ghost speed level) the Carrera ghost car 7: the trigger step 1-15 it was taught at on the Control Unit; missing: not known */
    level?: number;
    /** (ghost speed level) the Carrera ghost car 7: its clean laps per level learned on this track before the race (GhostLevel.entryOf) */
    learned?: GhostLevelLaps[];
  }
  /** (phase 7) the ghost of a race as its results keep it (virtualrival.ts ghostSummary; a session's ghost) */
  interface GhostSummary {
    format: GhostSettings['format'];
    drive: GhostSettings['drive'];
    lapMs: number;
    pct: number;
    laps: number;
    best: number | null;
    beaten: { driverId: string; driverName: string; laps: number; driven: number }[];
  }
  /** (phase 7) what a device binding is given to drive the ghost (race.ts; oxigenlink.ts, carrerarace.ts) */
  interface GhostHook {
    /** how the ghost is driven (GhostSettings drive, never 'virtual' here) */
    drive: 'oxigen' | 'cu' | 'throttle' | 'arcpro';
    /** its device address: an oXigen controller ID, the Carrera ghost car 7, a Carrera driver address 1-6, or an ARC Pro car ID 1-6 */
    address: number;
    /** it crossed the line (host time; the lap time the device measured): its lap, and the target it is driven to */
    lap(at: number, measuredMs?: number): { lapMs: number; targetMs: number } | null;
    /** the speed it should drive at now (oXigen minimum speed 0-127, Carrera throttle 0-15); 0: it stands */
    speed(): number;
    /** it left the slot (true) or is back on the track */
    deslot(off: boolean): void;
  }
  /** a virtual rival of a race (virtualrival.ts entries): its driver and its Rival Setup; grid: it has a lane of the grid (bindGrid) */
  interface VirtualRivalEntry {
    driverId: string;
    driverName: string;
    nickname: string;
    callsign: string;
    avatar: string;
    flag: string;
    profileId: string;
    profile: VirtualRivalProfile;
    grid?: boolean;
    lane?: number;
    participant?: number | string;
  }
  /** a virtual rival as a car of the race (virtualrival.ts makeCar): its laps come from its replay on the race clock */
  interface VirtualRivalCar {
    driverId: string;
    driverName: string;
    carName: string;
    lane: number;
    virtualRival: boolean;
    comparisonOnly: boolean;
    profile: VirtualRivalProfile;
    laps: number[];
    bad: boolean[];
    pitLaps: number[];
    best: number | null;
    total: number;
    last: number;
    done: boolean;
    dq: boolean;
    retired: boolean;
    /** (phase 7) this rival is the ghost car */
    ghost?: boolean;
  }

  /** a car in the standings with the virtual rivals (virtualrival.ts classify): a car of the race, or a rival */
  type RivalStandingCar = Car | VirtualRivalCar;
  /** a row of the standings with the virtual rivals joined in (virtualrival.ts classify): a row of R.standings(), or a rival's */
  interface RivalStandingRow {
    car: RivalStandingCar;
    index: number;
    pos: number | string;
    gap: string;
    /** (classified) the place among the cars of the race, and the gap in ms */
    physicalPos?: number | string | null;
    gapMs?: number | null;
  }

  /** the fields of a track, driver or team sheet as the form has them now (database/sheets.ts: database.ts formValues) */
  type SheetValues = Partial<Track & Driver & Team>;
  /** what a sheet gets from the form (database.ts sheetCtx, and for wire: the item, its values, its sessions and the More menu) */
  interface SheetContext {
    /** lengths in feet */
    ft?: boolean;
    country?(code: string | undefined): string;
    className?(id: string | undefined): string;
    rivalName?(id: string | undefined): string;
    members?(): unknown[];
    item?: { id: string; name?: string } | null;
    values?(): SheetValues;
    sessions?(): Promise<unknown>;
    act?(act: string): void;
  }
  /** what wire gets: the sheet's context with the form's values now (database.ts openForm) */
  interface SheetWireContext extends SheetContext {
    values(): SheetValues;
  }
  /** the boxes over a list of numbers in a race setup (database/sheets.ts listBoxes): how many, their labels and colours, or + and − to add one */
  type SheetListBoxes = {
    label(i: number): string;
    color?(i: number): string;
    unit?: string;
  } & ({ grow: true; count?: undefined } | { grow?: false; count(): number });

  // (SF.EnduranceCar, types/shared/race.d.ts, has these loosely: tot and due as unknown, a stint without by. Interface merging cannot narrow a
  // field it already has, so the precise forms endurance.ts makes and reads are named here on top of it.)
  /** a stint of an Endurance Race (endurance.ts): the driver, where it began (ms0: race clock, l0: laps, m0: metres) and ended; by: what ended it */
  type EnduranceStint = EnduranceCar['stints'][number] & { by?: string };
  /** the Endurance state of a car as endurance.ts keeps it (newCar; the engine's c.en): each driver's totals, and the swap that is due */
  interface EnduranceState extends EnduranceCar {
    stints: EnduranceStint[];
    tot: Record<string, { ms: number; laps: number; m: number }>;
    due: { ms: number; laps: number; why: string } | null;
  }
  /** a swap as the engine asks for it (endurance.ts swap): the moment, who steps in (else the one picked or in turn), and how it was confirmed */
  interface EnduranceSwapInput {
    el: number;
    laps: number;
    m?: number;
    to?: string;
    by?: string;
    roster?: RosterDriver[];
    busy?: Set<string> | string[] | null;
    rnd?: (() => number) | null;
  }
  /** a row of the swap panel (endurance.ts view): a car that swaps, its stint and its choices */
  interface EnduranceViewRow {
    lane: number;
    team: string;
    driver: string;
    next: string;
    nextName: string;
    picked: boolean;
    chosen: boolean;
    stint: string;
    kind: string;
    chip: string;
    why: string;
    standing: number | null;
    swaps: number;
    lost: boolean;
    choices: { id: string; name: string; ok: boolean; why: string }[];
    totals: { id: string; name: string; text: string; now: boolean }[];
    button: { show: boolean; disabled: boolean; text: string };
    /** the driver at the wheel: the average lap (ms) and the off-tracks (null: not known) */
    avg: number | null;
    offs: number | null;
    /** who has not driven the shortest total yet, and how much is left; least: the race setup has one */
    todo: { name: string; text: string }[];
    least: boolean;
  }

  /** a row design of a leaderboard (rows.ts): a layout of the per-driver widgets, with its rows' gap, header and colours (a state's colours by name: outBg, pitText ...) */
  type RowsDesign = WidgetLayout & {
    gap?: Num;
    header?: boolean;
    rowBg?: string;
    rowText?: string;
    altBg?: string;
    /** the rows take the colour of their state */
    states?: boolean;
  };
  /** a row design with its widgets, as the leaderboard draws it (rows.ts html; the editor's preview passes a record with only its widgets) */
  type RowsDesignWithWidgets = Partial<RowsDesign> & { widgets: Widget[] };
  /** the options of a leaderboard widget that rows.ts reads: the size, the gaps, the places shown, the class view, and the components it collects */
  interface RowsOptions {
    scale?: Num | null;
    gaps?: number;
    fill?: string;
    from?: Num;
    to?: Num;
    countOver?: string;
    classView?: string;
    classId?: string;
    laneColorStyle?: string;
    laneTransparency?: unknown;
    components?: unknown[];
    layout?: unknown;
    chartDesigns?: unknown[];
    /** (2026-12) the leaderboard's widget theme, for the rows */
    theme?: string;
    [option: string]: unknown;
  }

  /** a widget drawn on a page (widgetview.ts mount), or a cell of a leaderboard row fitted on its own (fitCell): its widget, its element and value */
  interface WidgetViewNode {
    w: Partial<Widget> & { type: string; rowTextSize?: number };
    el: HTMLElement;
    val: HTMLElement;
    /** its layout, or what a preview gives in its place */
    layout: object;
    tit?: HTMLElement | null;
    base?: unknown;
    last?: unknown;
  }
  /** a chart embedded in a composition (widgetview.ts updateComponents): it draws itself for the size of its cell */
  interface WidgetComponentDescriptor {
    id: string;
    render(size: { width: number; height: number }): { html: string; chartTrack?: unknown };
    state?: unknown;
  }
  /** the cell of an embedded chart, kept with its element (widgetview.ts componentCells) */
  interface WidgetComponentCell {
    el: HTMLElement;
    val: HTMLElement;
    descriptor?: WidgetComponentDescriptor;
    html?: string;
    chartTrackFrame?: unknown;
  }

  /** who drives on a lane of a Time Token Session (tokens.ts assign, setWho) */
  interface TokenWho {
    driverId: string;
    driverName: string;
    carId?: string;
    carName?: string;
  }
  /** a lap of a stint (tokens.ts lap): its time, driven after the time was up (late), too slow (bad), and the Race Director's corrections */
  interface TokenLap {
    t: number;
    late: boolean;
    bad: boolean;
    invalid?: boolean;
    removed?: boolean;
  }
  /** a change to a lane's time that Undo can take back (tokens.ts): time added, taken off (was: the end before), or ended now */
  type TokenOp =
    | { k: 'add'; ms: number; was?: undefined; zero?: undefined }
    | { k: 'sub'; ms: number; was: number; zero: boolean }
    | { k: 'end'; was: number; ms?: undefined; zero?: undefined };
  /** a paid period of one driver on one lane (tokens.ts begin): endT is the race-clock time it runs out */
  interface TokenStint {
    id: number;
    who: TokenWho;
    startAt: string;
    endT: number;
    bought: number;
    carried: number;
    ops: TokenOp[];
    laps: TokenLap[];
  }
  /** a lane of a Time Token Session (tokens.ts create) */
  interface TokenLane {
    who: TokenWho | null;
    stint: TokenStint | null;
  }
  /** a stint that is over and waits to be saved (tokens.ts close) */
  interface TokenClosedStint {
    id: number;
    lane: number;
    who: TokenWho;
    startAt: string;
    bought: number;
    carried: number;
    left: number;
    closedBy: string;
    laps: TokenLap[];
    best: number | null;
  }
  /** a correction of a lap (tokens.ts fixLaps): invalid or valid again, or taken out of the records or of the stint */
  interface TokenLapFix {
    invalid?: boolean;
    remove?: string;
  }
  /** what the screens need to draw the token clocks (tokens.ts snapshot; it travels with the live data) */
  interface TokenSnapshot {
    warnMs: number;
    warnColor: string;
    outColor: string;
    ends: (number | null)[];
    lastOp: (string | null)[];
    lates: number[][];
  }
  /** the settings of a Time Token Session (tokens.ts create) */
  interface TokenConfig {
    lanes?: unknown;
    warnSeconds?: number;
    warnColor?: string;
    outColor?: string;
    increments?: unknown;
  }

  /** a block of a Widget Builder composition (widgetcompose.ts clean): a value, text, icon, picture, bar, ring, gauge, standard widget, or a group of blocks */
  interface ComposeBlock {
    id: string;
    /** (2026-12) a standard widget part: the theme touches switched on for it, '<theme>:<touch>' */
    themeExtras?: Record<string, boolean>;
    kind: string;
    /** its place on a free canvas (percent) */
    frame: { x: number; y: number; w: number; h: number };
    locked: boolean;
    label: string;
    key: string;
    text: string;
    role: string;
    align: string;
    size: number;
    grow: number;
    height: number;
    gap: number;
    columns: number;
    wrap: boolean;
    min: number;
    max: number;
    decimals: number | null;
    unit: boolean;
    icon: string;
    image: string;
    fit: string;
    component: string;
    options: WidgetOptions;
    rules: ComposeRule[];
    children: ComposeBlock[];
  }
  /** a rule of a block (widgetcompose.ts clean): when its conditions match, it hides the block, changes its text, its icon or its tone */
  interface ComposeRule {
    match: string;
    conditions: ComposeCondition[];
    action: string;
    text: string;
    icon: string;
    tone: string;
  }
  /** a condition of a rule: a reading compared with a value (widgetcompose.ts test) */
  interface ComposeCondition {
    key: string;
    op: string;
    value: string;
  }
  /** how a composition is drawn (widgetcompose.ts render, sample): its scope, the editor's selection, and the standard widgets inside it */
  interface ComposeRenderOptions {
    scope?: string;
    edit?: boolean;
    /** the sample of a standard widget: its html, or html with a render function (a chart) */
    /** (2026-12) the theme touches of a standard widget part: classes and attributes */
    part?: (n: ComposeBlock) => { cls: string; attr: string } | null;
    component?: (n: ComposeBlock) => any; // any: a widget's sample as Widgets.sampleOf gives it (its html, or an object with html and render)
    components?: unknown[];
    selected?: string;
    selection?: string[];
    values?: unknown;
    scenario?: string;
  }

  /** a pin in use (parallel.ts assignments): a lane's lap or pit sensor, the track-call button, or an output */
  type ParallelAssignment =
    | { kind: 'lap' | 'pit'; pin: number; lane: number; label: string; section: string; role?: undefined }
    | { kind: 'call'; pin: number; label: string; section: string; lane?: undefined; role?: undefined }
    | { kind: 'out'; pin: number; role: string; label: string; section: string; lane?: undefined };
  /** what the parallel port tells its listeners (parallel.ts createLink): a hit on a lane, a car in or out of the pits, a blocked lane, a track call */
  interface ParallelEvent {
    type: string;
    at: number;
    lane?: number;
    shared?: boolean;
    in?: boolean;
  }

  /** the profile of routed-wood track sections (trackbuilder/routed.ts settings): the lanes, the slots and the conductors (millimetres) */
  interface RoutedSettings {
    /** 'table': the track is routed into a tabletop */
    constructionMode?: string;
    laneCount: number;
    laneSpacingMm: number;
    innerClearanceMm: number;
    outerClearanceMm: number;
    slotWidthMm: number;
    slotDepthMm: number;
    /** 'braid' or 'tape' */
    conductor: string;
    conductorWidthMm: number;
    conductorGapMm: number;
    conductorThicknessMm: number;
    adhesiveThicknessMm: number;
    recessDepthMm: number;
    boardThicknessMm: number;
    minRadiusMm: number;
    allowancePct: number;
  }
  /** the tabletop of a routed track (trackbuilder/routed.ts tableBounds, drawTable; table-shape.js) */
  interface RoutedTable {
    kind?: string;
    x: number;
    y: number;
    lengthMm: number;
    widthMm: number;
  }

  /** what the championship words know besides the championship (championshipwords.ts context): the setups, tracks and saved sessions, and whether it is saved */
  interface ChampWordsContext {
    setups?: RaceSetup[];
    tracks?: Track[];
    sessions?: Session[];
    id?: string;
    saved?: boolean;
  }

  /** a word of a custom text widget it does not fill (layoutcheck.ts unknownWords): the word of the other scope, and a word it may have meant */
  interface LayoutWord {
    word: string;
    /** 'race' or 'lane': it is a word of the other kind of text widget ('' when of neither) */
    other: string;
    suggest: string;
  }

  /** what the editor's canvas is made with (editorcanvas.ts create): the canvas, the layout being edited, the html of a widget and how widgets are fitted */
  interface EditorCanvasOptions {
    canvas: HTMLElement;
    layout: WidgetLayout;
    html: (w: Widget) => string;
    fit: (els: HTMLElement[]) => void;
    /** (2026-12) the layout the theme module reads (a row design: with the theme it is previewed in) */
    themeLayout?: () => WidgetLayout;
  }
  /** a widget mounted on the editor's canvas (editorcanvas.ts create): its element, its lane badge, and what it was drawn from */
  interface EditorCanvasRecord {
    el: HTMLElement;
    badge: HTMLElement | null;
    signature: string;
    width: number;
    height: number;
    single?: boolean;
  }

  /** what Home knows of the next race, for the checks before it (landing.ts state.raceCheckInput, racecheck.ts build) */
  interface RaceCheckInput {
    /** not everybody has the same oXigen firmware (raceextras.ts firmwareNote) */
    firmware?: string;
    hasSetup?: boolean;
    setupName?: string;
    issues?: string[];
    missing?: string[];
    /** what the timing hardware does not do for this setup, and what happens instead (DeviceWords.raceNotes) */
    device?: string[];
    /** what a setting of the track does in this race (DeviceWords.trackNotes) */
    trackNotes?: { title: string; sub: string }[];
    raceOn?: boolean;
    stale?: boolean;
    entries?: number;
    /** how the entries are worded: 'teams', 'seats', 'heats', 'solo' or '' (lanes) */
    kind?: string;
    lanes?: number;
    names?: string;
    trackName?: string;
    systems?: string[];
    layoutName?: string;
    audioName?: string;
    netAddress?: string;
    chips?: RaceCheckChip[];
  }
  /** a status chip (homestats.ts chips): the timing hardware, the network, the shared library, the backup, what is in the database */
  interface RaceCheckChip {
    key: string;
    state: string;
    text: string;
  }
  /** a line of the drop-down of the status lights (racecheck.ts build): its level, words, and the button that puts it right */
  interface RaceCheckItem {
    level: string;
    title: string;
    sub?: string;
    fix?: { go: string; label: string };
  }
  /** a section of the drop-down: one light (racecheck.ts build) */
  interface RaceCheckSection {
    key: string;
    title: string;
    items: RaceCheckItem[];
    level: string;
    note?: string;
  }

  /** what the Paddock window knows now (paddockui.ts, given to paddocklocalui.ts mount): the connection, the local cars and the shared catalogue */
  interface PaddockLocalState {
    status: { connection?: PaddockConnection | null };
    locals: Slotcar[];
    catalog: PaddockCatalogCar[];
  }
  /** a car of the shared library's catalogue (api.paddockCatalogue) */
  interface PaddockCatalogCar {
    id: string;
    name: string;
    maker?: string;
    raceClass?: string;
    archived?: boolean;
    revision?: number;
  }
  /** a transfer of a local car to Paddock (api.paddockTransfers): its state, and the database it belongs to */
  interface PaddockTransfer {
    id: string;
    localId: string;
    name: string;
    state: string;
    action: string;
    databaseId?: string;
    error?: string;
  }

  /** a column (or a row) of a table the View settings can show or hide (viewset.ts; stats.ts SESSION_COLUMNS ...): on is its default */
  interface ViewColumn {
    key: string;
    on?: boolean;
  }

  /** the words of a question or a message (dialogs.ts Dialog.confirm, Dialog.alert): its title, its buttons, and whether it is a dangerous one */
  interface DialogOptions {
    title?: string;
    ok?: string;
    cancel?: string;
    danger?: boolean;
  }
  /** a question with a few answers (dialogs.ts Dialog.choose) */
  interface DialogChooseOptions extends DialogOptions {
    choices?: DialogChoice[];
  }
  /** an answer of Dialog.choose: what it gives back, its words, a note under them, and the words of OK while it is picked */
  interface DialogChoice {
    value: unknown;
    label: string;
    note?: string;
    ok?: string;
  }

  /** the sample race that moves (widgetpreview.ts context, play: "Try It"): how many cars, how far into the race (ms) and the moment shown */
  interface PreviewPlay {
    lanes?: unknown;
    t?: unknown;
    /** 'lights', 'racing', 'yellow', 'red', 'pit' or 'finished' */
    moment?: string;
  }
  /** what a widget preview is drawn with (widgetpreview.ts state): a scenario, the moving race, the layout, and the assets the preview gives */
  interface PreviewOptions {
    scenario?: string;
    play?: unknown;
    layout?: unknown;
    offset?: number;
    [option: string]: unknown;
  }

  /** the status of the shared car library (api.libraryStatus): whether it can be reached, and where it is now */
  interface SharedLibraryStatus {
    available?: boolean;
    revision?: unknown;
    databaseId?: string;
    recoveryId?: string;
    changeCursor?: string;
  }
  /** how a page watches the shared library (sharedlibrary.ts watch): read its status, whether the page may be drawn again now, and how */
  interface SharedLibraryWatchOptions {
    read(): Promise<SharedLibraryStatus>;
    canRefresh(): boolean;
    refresh(): unknown;
    schedule?(fn: () => void): unknown;
    cancel?(timer: unknown): void;
    initial?: SharedLibraryStatus | null;
  }
}
