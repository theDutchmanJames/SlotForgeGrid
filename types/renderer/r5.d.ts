// Types of set r5 (docs/typescript-plan.md, phase 8, typed by hand): the track builder (trackbuilder/core.ts, freeform.ts, elevation.ts), the
// heats, Multi-Class, the find index, the report, the rotations, the Paddock history, the weather, the charts and the other screens of the set.
// Each is written from the code that makes it.
declare namespace SF {
  /** how a piece of a track design rises (trackbuilder/elevation.ts settings): heights in mm */
  interface TrackElevation {
    version: number;
    startMm: number;
    endMm: number;
    thicknessMm: number;
    clearanceMm: number;
  }
  /** a piece placed in a track design (trackbuilder/core.ts pose, validateLayout): where it sits (mm, degrees) and whether it is mirrored */
  interface TrackPlacement {
    id: string;
    definitionId: string;
    x: number;
    y: number;
    angle: number;
    flip: boolean;
    elevation?: TrackElevation;
  }
  /** a point and turn a placement is applied with (trackbuilder/core.ts point, direction): a placement, or a part of one */
  interface TrackPose {
    x: number;
    y: number;
    angle: number;
    flip?: boolean;
  }
  /** the size of a piece's shape (trackbuilder/core.ts outline, validatePlanning): the dimensions a shape has not are missing (a straight
   * has no innerRadiusMm or angleDeg, a curve no lengthMm); the code reads the ones of its type */
  interface TrackShape {
    type: string;
    widthMm: number;
    lengthMm?: number;
    innerRadiusMm?: number;
    angleDeg?: number;
  }
  /** the shape of a reference picture's planning magnets (trackbuilder/core.ts validatePlanning) */
  interface TrackPlanningShape extends TrackShape {
    reflectX: boolean;
    artworkPaddingMm: number;
  }
  /** the shape of a piece of track (trackbuilder/core.ts validateDefinition: clean) */
  interface TrackPieceParams extends TrackShape {
    laneCount?: number;
    laneSpacingMm?: number;
    laneOffsetsMm?: number[];
    /** a border's side: inner or outer */
    side?: string;
    planning?: TrackPlanningShape;
    routed?: RoutedSettings;
    freeform?: TrackFreeformModel;
    /** how a routed piece's lanes squeeze together (routed-spline.ts squeezeSettings makes it): version 1 a ramp of transitionMm, version 2 an
     * apex; anchorLane is 'centre' or a lane from 1 */
    squeeze?: { version: number; shape?: string; spacingMm: number; transitionMm?: number; anchorLane: string | number };
    controlPointsMm?: number[][];
    laneChange?: unknown;
    switchStartMm?: number;
    switchEndMm?: number;
  }
  /** an end of a piece where another joins (trackbuilder/geometry.ts derive; core.ts referenceGeometry makes the planning ones) */
  interface TrackConnector {
    /** a or b (geometry.ts derive, routed-spline.ts) */
    id?: string;
    position: number[];
    outwardAngleDeg: number;
    lanes: { pathId?: string; position: number[] }[];
    widthMm?: number;
  }
  /** a straight line of a lane (trackbuilder/geometry.ts, core.ts worldSegments) */
  interface TrackLineSegment {
    type: 'line';
    from: number[];
    to: number[];
    lengthMm?: number;
  }
  /** an arc of a lane (trackbuilder/geometry.ts, core.ts worldSegments) */
  interface TrackArcSegment {
    type: 'arc';
    center: number[];
    radiusMm: number;
    startAngleDeg: number;
    sweepDeg: number;
    lengthMm?: number;
  }
  /** a sampled line of a lane (a routed or FreeForm piece: routed-spline.ts polyline) */
  interface TrackPolylineSegment {
    type: 'polyline';
    points: number[][];
    distancesMm: number[];
    headingsDeg: number[];
    curvaturesPerMm: number[];
    referenceFractions: number[];
    lengthMm: number;
  }
  type TrackSegment = TrackLineSegment | TrackArcSegment | TrackPolylineSegment;
  /** a lane of a piece (trackbuilder/geometry.ts derive): its length, its SVG path and its segments */
  interface TrackLanePath {
    id: string;
    /** where the slot starts and ends (geometry.ts derive) */
    start?: number[];
    end?: number[];
    lengthMm: number;
    d: string;
    segments: TrackSegment[];
  }
  /** a lane change of a piece (trackbuilder/geometry.ts derive): its segments are of any kind, bezier curves too */
  interface TrackAlternatePath {
    id: string;
    fromLaneIndex: number;
    toLaneIndex: number;
    lengthMm: number;
    switchSvgPath: string;
    /** line, arc or bezier segments, their points read by name */
    segments: unknown[];
  }
  /** a problem a piece's geometry found (trackbuilder/freeform.ts geometry: issues and warnings) */
  interface TrackIssue {
    code?: string;
    message: string;
    point?: number[];
    [field: string]: unknown;
  }
  /** the geometry of a piece (trackbuilder/geometry.ts derive, routed.ts geometry, freeform.ts geometry; core.ts referenceGeometry adds the
   * planning fields) */
  interface TrackPieceGeometry {
    connectors: TrackConnector[];
    planningConnectors?: TrackConnector[];
    lanePaths: TrackLanePath[];
    alternateLanePaths?: TrackAlternatePath[];
    outlineSvgPath: string;
    boundsMm: number[];
    sampledOutline?: number[][];
    planningOutline?: number[][];
    parametersT?: number[];
    closed?: boolean;
    issues?: TrackIssue[];
    warnings?: TrackIssue[];
  }
  /** a piece of track as the builder knows it (trackbuilder/core.ts validateDefinition; freeform.ts definition) */
  interface TrackPieceDef {
    id: string;
    name: string;
    pack?: string;
    family: string;
    parameters: TrackPieceParams;
    geometry: TrackPieceGeometry;
    color: string;
    status?: string;
    referenceImage?: string;
    /** the maker's article number ('' for none) */
    sku: string;
    mirror?: boolean;
  }
  /** the pieces a design knows, by id (trackbuilder/core.ts validateLayout) */
  type TrackPieceDefs = Record<string, TrackPieceDef>;
  /** an end of a placed piece (trackbuilder/core.ts ports): where it is, which way it faces (degrees), its slots and how high it is (mm) */
  interface TrackPort {
    pieceId: string;
    index: number;
    position: number[];
    angle: number;
    lanes: number[][];
    family: string;
    width: number;
    planning: boolean;
    routed: boolean;
    heightMm: number;
  }
  /** where a moved piece would snap to (trackbuilder/core.ts sideSnap, snap): its new pose, how good the fit is (lower is better) and what it meets */
  interface TrackSnap {
    /** 'side' (along another road) or 'end' (to an open end) */
    kind: string;
    pose: TrackPlacement;
    score: number;
    target: { pieceId: string; position: number[] };
    guide?: { d: string; pose: TrackPlacement };
    anchored?: boolean;
  }
  /** a point along a lane (trackbuilder/core.ts samples): where (p), how far along (d, mm) and how sharply it turns (k, 1/mm) */
  interface TrackSample {
    p: number[];
    d: number;
    k: number;
  }
  /** a placement's lane a route runs through (trackbuilder/core.ts routes) */
  interface TrackRouteSection {
    pieceId: string;
    laneIndex: number;
    reverse: boolean;
    startMm: number;
    lengthMm: number;
  }
  /** a lane around a closed circuit (trackbuilder/core.ts routes): a FreeForm circuit's has no points, only its segments */
  interface TrackRoute {
    id: string;
    lengthMm: number;
    points?: TrackSample[];
    sections: TrackRouteSection[];
    segments?: TrackSegment[];
  }
  /** how a car is driven around a circuit (trackbuilder/core.ts presets) */
  interface TrackDriveProfile {
    speed: number;
    acceleration: number;
    brake: number;
    corner: number;
    drift: number;
  }
  /** how the lanes of a FreeForm curve squeeze together (trackbuilder/freeform.ts squeeze): their spacing (mm) and where along the curve (0 to 1) */
  interface TrackFreeformSqueeze {
    version: number;
    spacingMm: number;
    domain: number[];
  }
  /** an anchor of a FreeForm circuit (trackbuilder/freeform.ts validate): its point, its handles (relative to it) and its own settings */
  interface TrackFreeformNode {
    id: string;
    p: number[];
    in: number[];
    out: number[];
    /** auto, smooth or manual */
    mode: string;
    locked: boolean;
    heightMm?: number;
    squeeze?: TrackFreeformSqueeze;
  }
  /** a FreeForm circuit (trackbuilder/freeform.ts validate, empty): its anchors, its lanes and how they are numbered */
  interface TrackFreeformModel {
    version: number;
    id: string;
    closed: boolean;
    nodes: TrackFreeformNode[];
    laneCount: number;
    /** the lane that is drawn (from 1), and the side (1 or -1) the others are made on */
    referenceLane: number;
    side: number;
    laneIds: string[];
    elevation?: TrackElevation;
  }
  /** a stretch of a FreeForm path, as the crossing check keeps it (trackbuilder/freeform.ts crossing): its ends, its path (p) and where on it (i of n) */
  interface FreeformSpanRecord {
    a: number[];
    b: number[];
    p: number;
    i: number;
    n: number;
  }
  /** where two FreeForm paths cross (trackbuilder/freeform.ts crossing), with the height gap when it is too low (allow) */
  interface FreeformCrossing {
    point: number[];
    paths: number[];
    gapMm?: number;
    requiredMm?: number;
  }
  /** a class of a Multi-Class System as the race keeps it (multiclass.ts clean; freeze gives it the name, colour and icon of its race class) */
  interface MultiClassProfileClass {
    id: string;
    name: string;
    color: string;
    icon: string;
    /** its own points table (empty: the race's) */
    points: number[];
  }
  /** a Multi-Class System as a race keeps it (multiclass.ts clean, freeze) */
  interface MultiClassProfile {
    name: string;
    classes: MultiClassProfileClass[];
    /** car, driver, team or roster */
    assignment: string;
    driverClasses: { driverId: string; classId: string }[];
    /** mixed or separate */
    heats: string;
    /** overall, class or both */
    pointsMode: string;
    display: string;
    announcements: boolean;
  }
  /** an entry of a race as Multi-Class reads it (multiclass.ts resolve, entryIssues): a row of the race setup's grid */
  interface MultiClassEntry {
    teamId?: string;
    driverId?: string;
    carId?: string;
    raceClass?: string;
    absent?: boolean;
  }
  /** a car, a driver or a team Multi-Class looks a class up in (multiclass.ts resolve) */
  interface MultiClassItem {
    id: string;
    raceClass?: string;
  }
  /** the records Multi-Class looks classes up in (multiclass.ts carsFor, resolve): a team lists its drivers' ids */
  interface MultiClassLookup<C extends MultiClassItem = MultiClassItem> {
    cars: C[];
    drivers?: MultiClassItem[];
    teams?: (MultiClassItem & { drivers?: string[] })[];
  }
  /** a row of a saved race's standings as Find reads it (findindex.ts raceFacts): best is the best lap (ms; 0 or missing reads as none) */
  interface FindRaceRow {
    pos?: number;
    best: number;
    driverId?: string;
    carId?: string;
    driverName?: string;
    carName?: string;
    teamName?: string;
    laps?: number;
    /** (a driver's or a car's best: the track it was on) */
    track?: string;
  }
  /** the saved races of a driver, a car or a track (findindex.ts build: per) */
  interface FindStat {
    races: number;
    wins: number;
    best: FindRaceRow | null;
    /** the date of the newest race */
    last: string;
  }
  /** a thing Find can find, as it is given to the index (findindex.ts build add, mainbar.ts pages and actions): its kind, title (t), line
   * (sub) and the facts its preview shows, by name */
  interface FindEntry {
    kind: string;
    id?: string;
    t?: string;
    sub?: string;
    w?: string;
    icon?: string;
    words?: unknown[];
    key?: string;
    tn?: string;
    tw?: string[];
    ow?: string[];
    [field: string]: unknown;
  }
  /** a thing of the index, ready to be searched (findindex.ts prep): its key and its words */
  interface FindItem extends FindEntry {
    key: string;
    t: string;
    tn: string;
    tw: string[];
    ow: string[];
    /** the ids of the things it is linked to */
    links?: unknown[];
    date?: string;
    /** the group it is listed under (findindex.ts search) */
    g?: string;
    /** a setting of the settings search: its own score */
    score?: number;
    setting?: unknown;
    go?: unknown;
  }
  /** what the index asks the page (mainbar.ts ctxOf): the title of a record, the unit of lengths, a track's lane lengths and a championship's state */
  interface FindContext {
    titleOf?(e: string, x: unknown): string;
    unit?: string;
    lengths?: ((t: Track) => unknown[]) | null;
    champ?(c: unknown): { leader?: string; next?: string; driven?: number } | null | undefined;
  }
  /** how Find searches (findindex.ts search): a chip, the keys opened lately, the settings that match, how many, and the thing whose races are listed */
  interface FindSearchOptions {
    kind?: string;
    recent?: (string | FindItem)[];
    settings?: FindItem[];
    max?: number;
    of?: Pick<FindItem, 'id' | 'kind' | 't'> | null;
  }
  /** (merged into SF.LapFields, types/shared/results.d.ts) a lap of a heat race carries its heat and the final it was (report.ts lapGroups) */
  interface LapFields {
    heat?: number;
    final?: string;
  }
  /** what goes in a race report (report.ts sessionHtml DEFAULT_OPTIONS; database/results.ts): every part is in when it is left out */
  interface ReportOptions {
    results?: boolean;
    heats?: boolean;
    tyres?: boolean;
    laps?: boolean;
    drivers?: boolean;
    /** colour or mono */
    mode?: string;
    /** the keys of the columns of the results (Stats.SESSION_COLUMNS) */
    columns?: string[];
    /** the laps on worn out tyres end the tyre bar in red */
    tyreWorn?: boolean;
  }
  /** what the race report, the CSV and the text of a session are made from (report.ts sessionHtml, sessionTable; database/results.ts, race.ts) */
  interface ReportSessionArgs {
    session: Session;
    laps: LapFields[];
    /** the lists of the database, for the lengths and scales of the speeds */
    tracks?: unknown[];
    cars?: unknown[];
    options?: ReportOptions;
    columns?: string[];
    /** kmh or mph; m or ft */
    unit?: string;
    distUnit?: string;
  }
  /** what a cell of the results table is made from (report.ts cellMaker) */
  interface ReportCellArgs {
    session: Session;
    /** the figures of every row (Stats.forSession) */
    figs: unknown[];
    cols: { key: string }[];
    unit?: string;
    distUnit?: string;
    /** how a heat race's result is told (HT.scoreText) */
    finArg: object;
  }
  /** a row of a session's verified classification in the Paddock history (paddockhistory.ts richHeadHtml; wire data, shown as it comes):
   * its scope (overall, class, heat, final, championship-award), the figures (null: unknown) and the scoring evidence */
  interface PaddockClassRow {
    scope: string;
    scopeId?: string;
    participantId: string;
    position: number | null;
    status?: string;
    laps: number | null;
    elapsedMs: number | null;
    points: number | null;
    score: number | null;
    scoreUnit?: string;
    incomplete?: boolean;
    estimated?: boolean;
    gap?: { value: number; unit: string };
    effects: { kind: string; amount: number; reason?: string }[];
    countedHeatIds: string[];
    droppedHeatIds: string[];
  }
  /** the conditions of a weather state (weather.ts cleanCond, conditionsFor): temperatures, wind speed and where the wind comes from (degrees) */
  interface WeatherCond {
    track: number;
    air: number;
    wind: number;
    dir: number;
  }
  /** a car a chart draws (chartextras.ts): the engine's car, or a rival (a comparison-only rival is left out of the order; a virtual rival drives its profile) */
  interface ChartCar extends Car {
    comparisonOnly?: boolean;
    profile?: { end?: string; reference: number; speed: number } | null;
  }
  /** a lap of a chart's series (chartwidgets.ts): its time (s; null: not counted, and why) */
  interface ChartPoint {
    lap: number;
    value: number | null;
    reason?: string;
  }
  /** a driver's line of a chart (chartwidgets.ts) */
  interface ChartSeries {
    name: string;
    color: string;
    lane: number;
    dq?: boolean;
    points: ChartPoint[];
  }
  /** a step of the position chart (chartextras.ts positions): when (race seconds) a car took a place */
  interface ChartStep {
    time: number;
    rank: number;
  }
  /** the settings of a chart of the extra styles (chartextras.ts: a chart design as the chart widget gives it) */
  interface ChartExtraDesign {
    name: string;
    /** track, box, hist, position or heat */
    style: string;
    whisker?: string;
    bin?: unknown;
    heatReference?: string;
    history: string;
    trackDrawing?: string;
    pace?: string;
    pits?: boolean;
    legend?: boolean;
    direction: string;
    /** the redraws per second of Live Track ('0': none) */
    motion?: string;
    frequency?: string;
    labels?: boolean;
    excluded?: boolean;
    thickness?: unknown;
    patterns?: boolean;
  }
  /** what a chart is drawn for (chartwidgets.ts): the track, the race and the time now; preview: the editor's made-up race */
  interface ChartExtraState {
    track?: { targetLap?: unknown; trackDesign?: unknown; lanes?: unknown; name?: string } | null;
    eng: Race & { rivals?: ChartCar[] };
    preview?: boolean;
    now: number;
  }
  /** what the earlier rounds of a championship left behind for a participant of the race (season.ts pastFrom): laps, best lap, the lap times
   * that count, the time raced with (t0) and without (t1) the corrections, and the metres when every lap's lane length is known */
  interface SeasonPast {
    p: number;
    laps: number;
    best: number | null;
    valid: (number | null)[];
    t0: number | null;
    t1: number | null;
    dist?: number | null;
  }
  /** a driver's or a team's place in a championship's standings, as the leaderboard over the rounds reads it (champpoints.ts standings; season.ts now) */
  interface SeasonStanding {
    id: string;
    pos: number;
    total: number;
  }
  /** a championship's standings, as season.ts now reads them (champpoints.ts standings) */
  interface SeasonStandings {
    drivers?: SeasonStanding[];
    teams?: SeasonStanding[];
  }
  /** an option of a Home card (homegrid.ts CARDS): check, select, text, longtext, number or imageset; the fields of its type */
  interface HomeCardOption {
    key: string;
    label: string;
    type: string;
    default?: unknown;
    choices?: string[][];
    /** number: the limits (text: the longest) */
    min?: number;
    max?: number;
    /** number: temp or speed (it follows the card's units) */
    unit?: string;
    input?: string;
    placeholder?: string;
    /** longtext: the lines of its box */
    rows?: number;
    suffix?: string;
    /** imageset: the kind of picture set it offers */
    kind?: string;
    /** options with the same row sit on one line */
    row?: string;
  }
  /** a card Home can show (homegrid.ts CARDS) */
  interface HomeCard {
    key: string;
    label: string;
    note: string;
    /** Start a race: always on Home, never in the grid */
    fixed?: boolean;
    options: HomeCardOption[];
  }
  /** a setting a plugin declares (its manifest; pluginsui.ts field draws it): boolean, select, number or text */
  interface PluginSettingField {
    id: string;
    type: string;
    label: string;
    /** select: the choices */
    choices?: unknown[];
    /** number: the limits */
    min?: number;
    max?: number;
  }
  /** a plugin package opened for review before it is installed (plugins:open in main.ts): untrusted IPC payload, shown escaped */
  interface PluginPackage {
    canceled?: boolean;
    bytes: number;
    digest: string;
    fileCount: number;
    previousVersion?: string;
    manifest: { name: string; author: string; version: string; license: string; description: string };
  }
  /** a driver's row of a heat or the final, as the failures are added up from it (failures.ts totalNote; the heat results, engine/heats.ts build) */
  interface FailHeatRow {
    failures?: number;
    failureOut?: string;
    failureRepairs?: number;
    failureMs?: number;
    [field: string]: unknown;
  }
  /** a press of an adjustment pad that Undo can take back (adjustpad.ts history): before is the number it started from, in the unit of the amount */
  interface AdjustEntry {
    lane: number;
    group: string;
    amount: number;
    text: string;
    before: number;
    at: number;
    /** the race window has shown what it really changed */
    settled: boolean;
  }
  /** a widget, a page or a tool a plugin offers (its manifest's display part): untrusted IPC payload, shown escaped */
  interface PluginDisplayView {
    id: string;
    label: string;
    /** a widget: lane (Display API 1), car (API 2) or race */
    scope?: string;
    settings?: { id: string; label: string; type: string; default?: unknown; min?: number; max?: number; choices?: unknown[] }[];
  }
  /** a plugin as the display catalogue lists it (plugin:display-catalog in main.ts): its widgets, pages and tools */
  interface PluginDisplayEntry {
    id: string;
    name: string;
    state: string;
    /** api: the Display API the plugin asks for (1: lanes, 2: cars) */
    display: { api?: number; widgets: PluginDisplayView[]; pages: PluginDisplayView[]; tools: PluginDisplayView[] };
  }
  /** a page of the plugin pages that asks for displays and draws them (pluginpages.ts, given to PluginDisplayClient.setPage) */
  interface PluginDisplayPage {
    demand(): void;
    paint(): void;
  }
  /** the weather module's view and tyreView, read and wrapped by name at the end of weather.ts */
  interface WxViewsByName {
    [key: string]: (...args: any[]) => unknown; // any: forwarded unchanged (each view's own arguments)
  }
  /** a driver's row of one heat (or the final) as a heat race's overall result is worked out from it (engine/heats.ts overallOf: a heat
   * result's row with its heat; a saved race's JSON may lack figures): tm and total are null or missing for a heat without a time */
  interface HeatTallyRow extends HeatResultRow {
    heat: number;
    dist?: number;
    dq?: boolean;
    pluginPoints?: number;
  }
  /** a row of a heat race's overall result before it is placed (engine/heats.ts overallOf acc): the figures the tie-breaks compare */
  interface HeatOverallTally {
    participant: number;
    dq?: boolean;
    finalName: string | null;
    finalPos: number | null;
    scoreLaps: number;
    scorePoints: number;
    scoreM: number;
    timeScore?: number | null;
    incomplete?: number;
    counted: number;
    best: number | null;
    time: number;
    [field: string]: unknown;
  }
}
