// The types of set r6 of docs/typescript-plan.md, phase 8 (the widget register and the widget frame, the garage, the transfers, the sensor test,
// Paddock, the main bar, the hardware screens and the smaller screens beside them): what those files make and pass around that the shared
// types do not already name.
declare namespace SF {
  /** a box in layout units (widgets.ts geometry: bbox, moveWidget, alignRects ...): a place and a size */
  interface LayoutRect {
    x: number;
    y: number;
    w: number;
    h: number;
  }
  /** the editor's guide lines of a layout: across (v, x positions) and down (h, y positions) (widgets.ts guidesFor) */
  interface LayoutGuides {
    v: number[];
    h: number[];
  }
  /** how a picture sits in its frame (widgets.ts frameOf): zoom 1 to 4, x and y from -1 to 1 */
  interface PictureFrame {
    zoom?: number;
    x?: number;
    y?: number;
  }
  /** the pictures of the Start lights (widgets.ts lightsHtml): one lit and one unlit picture for all five, or pick, the picture of light i */
  interface StartLightPictures {
    on?: string;
    off?: string;
    pick?: (i: number, lit: boolean) => string;
  }
  /** a row of the classic Leaderboard (timing.ts, widgets.ts leaderHtml): the cells as text, already formatted, and the row's colours */
  interface LeaderboardRow {
    flag?: string;
    tyres?: string;
    pace?: string;
    bg?: string;
    color?: string;
    lane?: number;
    laneColorStyle?: string;
    laneTransparency?: number | '';
    laneBg?: string;
    /** (SlotForge Digital) the car's colour for its roundel */
    carColor?: string;
    /** a column's cell, read by the column's key (pos, name, laps, best, gap ...) */
    [cell: string]: string | number | undefined;
  }
  /** a driver of a heat as the other screens get it (heats.ts listLite): -1 is a lane not chosen yet */
  interface HeatLiteDriver {
    lane: number;
    name: string;
  }
  /** a row of a heat's result as the other screens get it (heats.ts listLite): fin is 1 or 0 */
  interface HeatLiteRow {
    pos: number;
    name: string;
    points: number;
    laps?: number;
    tm?: number;
    fin?: number;
  }
  /** a heat of the heat list as the other screens get it (heats.ts listLite) */
  interface HeatLiteEntry {
    name: string;
    label?: string;
    drivers: HeatLiteDriver[];
    rows: HeatLiteRow[];
  }
  /** the heat info of a heat race as the widgets get it (race.ts heatInfo): the heat racing or next, how many, what they are counted by, the list */
  interface HeatWidgetInfo {
    idx: number;
    count: number;
    by: string;
    list: HeatLiteEntry[];
    total?: number;
    final?: string;
    breakLeft?: number;
    [field: string]: unknown;
  }
  /** a widget as frame.ts reads it, every field of it may be missing (a row cell, a Widget Builder part, a leaderboard row's stripe); a row cell has its text size */
  type FrameWidget = Partial<Widget> & { rowTextSize?: number };
  /** a widget whose size frame.ts needs (laneStripe, corner, present) */
  type SizedFrameWidget = FrameWidget & { w: number; h: number };
  /** a layout as frame.ts reads it, or none (every field of it may be missing) */
  type FrameLayout = Partial<WidgetLayout> | null | undefined;
  /** the colours a widget's content chose (timing.ts content: the event's background and its text), handed to frame.ts present */
  interface FrameColours {
    bg?: string;
    color?: string;
  }
  /** a widget's element as frame.ts fits it: the editor measures it first (_sfBox); the live canvas reads whether a fit holds while only digits change */
  type FrameElement = HTMLElement & {
    _sfBox?: { width: number; cw: number; ch: number };
    _sfDigitsFit?: number | null;
  };
  /** a filter of the Garage's Control Strip with how many it shows (garage.ts filters) */
  interface GarageFilter {
    id: string;
    label: string;
    tone: string;
    n: number;
  }
  /** what a Garage card or row is given besides its record (garage.ts cardHtml, rowHtml; database/manager.ts): the photo as HTML, a mark, extra rows or cells, whether it is chosen */
  interface GarageCardOptions {
    picture?: string;
    mark?: string;
    details?: string;
    picked?: boolean;
    cells?: string[];
    /** (2026-12) the small logo of the car make, in front of the name (renderer/carmakers.ts badgeHtml) */
    logo?: string;
  }
  /** the Garage's Control Strip (garage.ts stripHtml, database/manager.ts): the list, its words, the filters, the search, the sort and the view */
  interface GarageStripOptions {
    e: string;
    label: string;
    plural: string;
    filters: GarageFilter[];
    filter?: string;
    search?: string;
    placeholder?: string;
    sort?: string;
    mode?: string;
  }
  /** a line of a Garage menu (garage.ts menuHtml) */
  interface GarageMenuItem {
    act: string;
    label: string;
    danger?: boolean;
    disabled?: boolean;
    note?: string;
  }
  /** the automatic backups as main reports them (auto-backup.ts status; transferui.ts): the schedule, the last run, the folder */
  interface AutoBackupStatus {
    on?: boolean;
    every?: string;
    keep?: number;
    ok?: boolean;
    error?: string;
    next?: string;
    running?: boolean;
    lastAt?: string;
    failedAt?: string;
    bytes?: number;
    count?: number;
    folder?: string;
    defaultFolder?: string;
  }
  /** what a backup holds, per kind ('drivers', 'tracks', 'sessions' ...): a count */
  type BackupCounts = Record<string, unknown>;
  /** a backup of the list (backup.ts list; transferui.ts): when, of what kind, its note, its size and what it holds (once read) */
  interface BackupEntry {
    id: string;
    date: string;
    name?: string;
    note?: string;
    kind?: string;
    bytes?: number;
    counts?: BackupCounts | null;
    /** a backup folder of the shared library */
    folder?: boolean;
  }
  /** what a backup holds once read (backup:summary), or why it could not be */
  interface BackupSummary {
    counts?: BackupCounts;
    appVersion?: string;
    error?: string;
  }
  /** a backup picked to restore (backup:pick): the backup, what there is now, and the races that would be lost */
  interface BackupPick {
    ok?: boolean;
    error?: string;
    entry?: BackupEntry;
    now?: BackupCounts;
    counts?: Record<string, number>;
    folder?: boolean;
    lost?: { races?: number; last?: { date: string; name?: string } };
  }
  /** a backup file opened to restore (backup:open) */
  interface BackupFile {
    file?: string;
    date?: string;
    appVersion?: string;
    counts?: Record<string, number>;
    laps?: number;
  }
  /** an item of a file to import (import:open): its kind and id, its name, and the item already here that it matches (by id or by name) */
  interface TransferImportItem {
    e: string;
    id: string;
    title?: string;
    match?: { id: string; title?: string } | null;
    how?: string;
  }
  /** a file opened to import (import:open): its items and what it holds per kind */
  interface TransferPending {
    /** (SlotForge Digital) a file from SlotForge Timing, and the line that says what of it is not imported */
    fromTiming?: boolean;
    note?: string;
    file?: string;
    /** the app that made the file (SlotForge Timing or SlotForge Digital) */
    app?: string;
    appVersion?: string;
    made?: string;
    items?: TransferImportItem[];
    summary?: Record<string, { count: number; names: string[] }>;
  }
  /** a thing a ticked item uses (export:deps): its id, and whether a session needs it */
  interface TransferDep {
    id: string;
    required?: boolean;
  }
  /** what App Settings > Import and Export keeps between its redraws (transferui.ts trState): picks, skip and choices by "entity:id" */
  interface TransferState {
    picks: Record<string, Set<string>>;
    skip: Set<string>;
    open: Set<string>;
    pending: TransferPending | null;
    msg: string;
    bk: BackupFile | null;
    bkMsg: string;
    exKind: string;
    exQ: string;
    exName: string;
    uses: Record<string, string>;
    choices: Record<string, string>;
    bvNote: string;
    sums: Record<string, BackupSummary>;
    qTimer?: ReturnType<typeof setTimeout>;
  }
  /** the sensor test's tally (sensortest.ts createTally): per lane its crossings, the last crossing, the lap and the best (ms); the stray crossings,
   * the lane asked for in order, a lane that lit instead (swap), the pit sensors, the Track call and the track power */
  interface SensorTally {
    lanes: number;
    hits: number[];
    last: (number | null)[];
    lap: (number | null)[];
    best: (number | null)[];
    stray: number;
    strayLanes: number[];
    order: boolean;
    wrong: (number | null)[];
    swap: { lane: number; lit: number; sensor: number | null } | null;
    pit: boolean[];
    pitLit: (number | null)[];
    pitSel: number | null;
    call: number | null;
    power: { off: boolean; on: boolean };
  }
  /** a crossing as the sensor test hears it (sensortest.ts source): the lane from 0, when (ms), the lap time the hardware measured, the sensor that lit */
  type SensorCrossing = (lane: number, at: number, measuredMs?: number, sensor?: number) => void;
  /** where the sensor test's crossings come from (sensortest.ts source): one shape for every timing interface; each listen gives its off */
  interface SensorSource {
    connected(): boolean;
    listen(cb: SensorCrossing): () => void;
    status?: (cb: () => void) => unknown;
    pits?: ((cb: (lane: number) => void) => unknown) | null;
    calls?: (cb: (at: number) => void) => unknown;
    power?: { get(): unknown; set(v: boolean): unknown } | null;
    /** the pit sensors: the setting that maps them to lanes, a light when a car is on one, the map now, and setting it */
    pitSensors?: { key: string; listen(cb: (sensor: number, on: boolean) => void): unknown; of(): number[]; apply(m: number[]): unknown };
    /** the lane order: the setting, the map now, and setting it */
    map?: { key: string; of(): number[]; apply?(m: number[]): unknown };
  }
  /** what the sensor test panel is told (sensortest.ts mount, openDialog): the lanes, the hardware and its name, the settings, a lane's colour, and what to
   * do to connect, to open Timing Hardware and to save a lane map; the dialog it is in */
  interface SensorTestOptions {
    lanes?: number;
    hw?: string;
    name?: string;
    note?: string;
    settings?: Settings;
    global?: any; // any: the page's window, read for the timing interfaces by name
    color?: (i: number) => string;
    layout?: unknown;
    dialog?: HTMLDialogElement;
    onStatusLink?: (f: () => void) => unknown;
    connect?: () => void;
    openHardware?: () => void;
    saveMap?: (key: string, map: number[]) => Settings | Promise<Settings>;
  }
  /** a field of a shared-library car as its schema rules it (paddock:shared-car; paddockshared.ts changes) */
  interface SharedCarFieldRule {
    type: string;
    clearable?: boolean;
    minimum?: number;
    maximum?: number;
    /** a text field's longest length (changes compares every text with it) */
    maxLength?: number;
  }
  /** a timing setting of a shared-library car (paddock:shared-car timing.fields: the schema.ts fields tyreCompound, damageFactor,
   * failureFactor and serviceInterval): a choice with its [value, label] options, or a number with its limits (step may be 'any') */
  type SharedTimingField = DbField &
    ({ type: 'select'; options: string[][] } | { type: 'number'; min: number; max?: number; step: number | 'any' });
  /** the timing settings of a shared-library car (paddock:shared-car timing): the fields, their values, and the revision (or the binding) a change is checked against */
  interface SharedTimingSettings {
    fields: SharedTimingField[];
    values: Record<string, unknown>;
    binding?: { revision: unknown; bindingToken: unknown };
    sourceId?: string;
    originalId?: string;
    revision?: unknown;
  }
  /** what a save of a shared-library car sends besides the ids (paddockshared.ts: the fields set and cleared, the timing settings, the extra fields) */
  interface SharedCarDelta {
    set: Record<string, unknown>;
    clear: string[];
    customValues?: { set: Record<string, string>; clear: string[] };
    [field: string]: unknown;
  }
  /** a save of the shared library as paddock:shared-saves lists it: what was asked, its state, and what came back */
  interface SharedSave {
    id: string;
    state: string;
    error?: string;
    code: string;
    request: { action: string; carId?: string; set?: { name?: string } };
    receipt?: { car?: { id?: string; fields?: { name?: string } } };
  }
  /** a car's look that Timing keeps of its own (garagelooks.ts): up to two livery colours, and whether they were changed in the open form */
  interface CarLooks {
    colors: string[];
    changed?: boolean;
  }
  /** a status chip of the welcome band (homestats.ts chips): what it is about, its words, and how it stands (on, ok, warn, bad, off) */
  interface StatusChip {
    key: string;
    text: string;
    state: string;
  }
  /** a Help folder (help.ts SECTIONS): its id, title, the line under it, and its text as HTML */
  interface HelpFolder {
    id: string;
    title: string;
    note: string;
    body: string;
  }
  /** what Timing keeps of a car itself (settings.garage.cars[id]; database/garageactions.ts GarageLooks): its livery colours and its service log */
  interface CarLookRecord {
    colors?: string[];
    log?: { date: string; note: string; laps: number | null }[];
    /** a Carrera car of the shared library: what Program car last wrote to it (0-15 each), when, and at which address (garageactions.ts garageProgram) */
    carrera?: { speed?: number; brake?: number; tank?: number; at?: string; address?: number };
  }
  /** a small window of the Garage (database/garageactions.ts garageAsk): its words and buttons, and read, which gives the answer (false: not yet; "!text": a fault to show) */
  interface GarageAskOptions {
    title: string;
    lead?: string;
    body?: string;
    ok?: string;
    okDanger?: boolean;
    read?: (d: HTMLDialogElement) => unknown;
  }
  /** the Arduino page's connection (arduinoui.ts ab): the port and what it says it is, the monitor's lines, the lane lights of the page, a port choice
   * that is open; the port, its writer and its reader come from Web Serial (or the virtual box), which has no DOM types yet */
  interface ArduinoPage {
    dev: any; // any: a Web Serial port, or the virtual box's asPort()
    info: { usbVendorId?: number; usbProductId?: number };
    open: boolean;
    lines: string[];
    t0: number;
    keep: ReturnType<typeof setInterval> | null;
    hide: boolean;
    gen: number;
    pins: Record<string, unknown>;
    lit: any[]; // any: when each lane light lit (ms), or null (arduinobox.ts ledsOn takes null[], typed from how the list starts)
    ledTimers: ReturnType<typeof setTimeout>[];
    calib: unknown;
    pick: { list: HwPickDevice[]; res: (id: string | undefined) => void } | null;
    writer?: any; // any: the port's stream writer (Web Serial)
    reader?: any; // any: the port's stream reader (Web Serial)
  }
  /** a lane's track card that the Lane Desk takes into its lane card (race.ts trkCards): the Lap / Pit / Call buttons, and Retire car, DNF and Undo */
  interface RaceDeckTrackCard {
    lane: number;
    card: HTMLElement;
    ret?: HTMLElement;
  }
  /** what the Lane Desk is told (racedeck.ts mount; race.ts, liveview.ts): the engine, the lanes, the race's words, the clock, and what a click on the
   * weather or the next tyre does */
  interface RaceDeckOptions {
    page?: string;
    eng(): Race;
    lanes: number[];
    title?: string;
    sub?: string;
    now(): number;
    phase(): string;
    elapsed?(): number;
    trkCards?(): RaceDeckTrackCard[];
    color(lane: number): string;
    weather(state: string): unknown;
    tyreNext(lane: number, code: string): unknown;
  }
  /** the update check as main reports it (update-check: status, check, download ...; update-ui.ts state): this copy, the newest release with its
   * file and notes, a download that runs, and the switch of the check at start */
  interface UpdateState {
    current: string;
    kind: string;
    kindLabel?: string;
    notify?: boolean;
    automatic?: boolean;
    enabled?: boolean;
    checking?: boolean;
    upToDate?: boolean;
    lastCheck?: number;
    lastError?: string;
    latest?: {
      version: string;
      publishedAt?: string;
      notes?: { title?: string; text?: string }[];
      file?: { name: string; size: number };
    } | null;
    download?: { state: string; name?: string; total?: number; received?: number; error?: string };
  }
  /** how the update window and the Updates card are started (update-ui.ts start): where the card goes, how a message is said, the app's name, what an update keeps */
  interface UpdateUIStart {
    settings?: HTMLElement;
    before?: Node | null;
    say?: (text: string, bad?: boolean) => void;
    appName?: string;
    keeps?: string;
  }
  /** a car of the car browser (paddockbrowser.ts): a car of the Dealership's catalogue (paddock:catalogue), or a Timing car not linked yet */
  interface CatalogueCar {
    id: string;
    name: string;
    maker?: string;
    model?: string;
    raceClass?: string;
    raceClassName?: string;
    picture?: string;
    pictureKey?: string;
    capturedAt?: string;
    linked?: string;
    _timingOnly?: boolean;
    [field: string]: unknown;
  }
  /** the Dealership's catalogue as paddock:catalogue gives it: its cars, the connection and how it stands */
  interface PaddockCatalogue {
    cars: CatalogueCar[];
    connected?: boolean;
    connection?: { name: string; databaseId?: string } | null;
    lastUpdated?: string;
    error?: string;
    sharedCars?: boolean;
  }
  /** what the car browser is told (paddockbrowser.ts mount, pick): the shared library or not, which cars to offer, what to do with the one chosen */
  interface PaddockBrowserOptions {
    shared?: boolean;
    guidance?: string;
    accept?: (car: CatalogueCar, source: string) => boolean;
    openLocal?: () => unknown;
    choose?: (car: Slotcar) => unknown;
    view?: (car: Slotcar) => unknown;
  }
  /** a line of the Needs Attention or Recent Events widget (pitwidgets.ts attention, recent): the lane (-1: the race), who, what kind, its words; an alert
   * has its priority, an event its race time and its place in the list */
  interface PitWidgetRow {
    lane: number;
    name: string;
    category: string;
    title: string;
    detail: string;
    priority?: number;
    raceMs?: number | null;
    sequence?: number;
  }
  /** a lane's row of the damage panel (damage.ts view): who, the points, the words on the chip and under it, its colour, and whether points can be given or taken */
  interface DamageViewRow {
    lane: number;
    who: string;
    points: number;
    chip: string;
    kind: string;
    note: string;
    give: boolean;
    take: boolean;
  }
  /** what the penalty panel is told (penaltyui.ts build; race.ts, liveview.ts): the engine and the drivers (or how to get them now), the penalty
   * system, the phase, and where a button press goes */
  interface PenaltyPanelOptions {
    eng: Race | (() => Race);
    entries: RaceEntry[] | (() => RaceEntry[]);
    cfg?: () => { on?: boolean; types?: PenaltyType[] } | null | undefined;
    phase(): string;
    send(msg: { type: string; lane: number; n?: number; typeIndex?: number }): unknown;
    bind?: boolean;
  }
  /** what a tile of the App Settings overview says (settingsoverview.ts tiles): its line, and a dot ('ok' or 'warn') with what to look at */
  interface SettingsTile {
    line: string;
    tone?: string;
    note?: string;
  }
  /** a layout as backdrop.ts reads it, or nothing: its background picture and the filters on it, as saved (an imported layout's too: checked as they are read) */
  type BackdropOwner = { bgImage?: unknown; bgFit?: unknown; bgBlur?: unknown; bgBrightness?: unknown; bgSaturation?: unknown } | null | undefined;
  /** what the weather panel is told (weatherui.ts build; race.ts, liveview.ts): the engine (or how to get it now), the lanes, the phase and the clock,
   * where a weather button goes, and whether it has its own row of buttons */
  interface WeatherPanelOptions {
    eng: Race | (() => Race);
    lanes: number[];
    phase(): string;
    now?: () => number;
    send(state: string): unknown;
    buttons?: boolean;
  }
  /** what the Tyre Change panel is told (tyreui.ts build; race.ts, liveview.ts): the engine, the lanes, the phase and the clock, what the race has
   * (tyre wear, limited sets, weather), and where a tyre choice goes */
  interface TyrePanelOptions {
    eng: Race | (() => Race);
    lanes: number[];
    phase(): string;
    now?: () => number;
    wear?: boolean;
    sets?: boolean;
    weather?: boolean;
    setTyre(lane: number, code: string, save: boolean): unknown;
    queue?(lane: number, code: string): unknown;
  }
  /** what widgets.ts quantityBarHtml draws (a fuel or tyre gauge): every part has a default */
  interface QuantityBarParts {
    style?: string;
    vert?: boolean;
    th?: number;
    size?: number;
    colour?: string;
    warning?: number;
    message?: string;
    main?: string;
    detail?: string;
    segments?: number | string;
    glow?: boolean;
    label?: string;
    header?: string;
    tyre?: boolean;
    scaleLabels?: string[];
    reserve?: boolean;
    placement?: string;
  }
  /** a driver's row of a heat or the final, as the damage is added up from it (damage.ts totalNote; the heat results, engine/heats.ts
   * build): a row without damage has none of these fields; damageOut is 'dq' or 'retired' */
  interface DamageHeatRow {
    damagePoints?: number;
    damageOut?: string;
    repairs?: number;
    repairMs?: number;
    [field: string]: unknown;
  }
}
