// The types of set r7 of docs/typescript-plan.md, phase 8 (the Database forms, the live view, the rotation, the widget studio, the Home
// statistics, the delta, the track builder, the lane cards, the hardware pages, the Audio Booth and the smaller screens beside them): the shapes
// those files make and pass around that the shared types and the other sets' files (r1, r2, r4) do not already name.
declare namespace SF {
  /** a field of the open form of the Database tab (database.ts openForm): a field of the schema, or one of the user's own (custom), by its id */
  interface DbFormField extends DbField {
    id: string;
    custom?: boolean;
    group?: string;
    ui?: string;
    /** the field shown beside it (a partner) */
    with?: string;
    /** the question a form control (ui) asks instead of the label, the icon before the label, and the unit in a number's box */
    ask?: string;
    icon?: string;
    suffix?: string;
  }
  /** a group of fields of a form, with the fields it holds (database.ts openForm, from the schema's groups) */
  interface DbFormGroup {
    id: string;
    title: string;
    /** the line under its title ('' for none) */
    note: string;
    bare?: boolean;
    open?: boolean;
    fields: DbFormField[];
  }
  /** a section of a form with a rail, with its groups (database.ts openForm, from the schema's rail) */
  interface DbFormSection {
    id: string;
    title: string;
    ask?: string;
    icon?: string;
    optional?: boolean;
    live?: boolean;
    cols?: number;
    groups: DbFormGroup[];
  }
  /** a race rule plugin as the page lists it (state.rulePlugins: the Race Setup's choice of rules) */
  interface DbRulePlugin {
    id: string;
    label: string;
    state: string;
  }
  /** what the words of a Database form are told beside its values (database.ts openForm sayDraw): the chosen track, the distance in words */
  interface DbFormContext {
    track?: Track | null;
    dist?: (n: number) => string;
    /** (SlotForge Grid) the timing hardware chosen on this computer */
    device?: string;
  }
  /** an input as a handler of a form reads it (database.ts onInput, widgetstudio.ts): its data- attributes are read by name, where the handler
   * checked first that the one it is about is there */
  type DataInput = HTMLInputElement & { dataset: Record<string, string> };
}
// The figures of the Home tab (homestats.ts)
declare namespace SF {
  /** (merged into SF.LapFields, types/shared/results.d.ts) */
  interface LapFields {
    /** a lap of a Time Token Session: it is in the other pool, never counted with the racing laps (homestats.ts racing) */
    token?: unknown;
  }
  /** what a Home card gives homestats.ts (landing.ts, homecards.ts): the saved sessions and laps, the names, and what the card asks about */
  interface HomeStatsContext {
    laps?: LapFields[] | null;
    sessions?: Session[] | null;
    tracks?: Track[] | null;
    trackId?: string;
    driverIds?: (string | undefined)[];
    /** the drivers of the grid and their lane colours (gridBests) */
    grid?: { driverId?: string; color?: string }[];
    /** the cars of the grid with their laps (milestones) */
    cars?: { id?: string; name?: string; laps?: unknown }[];
    /** a Date or a date text: only what was raced from then on counts */
    since?: string | number | Date | null;
    count?: number;
    scope?: string;
    now?: number | string | Date | null;
    driverName?(id: string | undefined): string | undefined;
    carName?(id: string | undefined): string | undefined;
    carPicture?(id: string): string | undefined;
    trackName?(id: string): string | undefined;
  }
  /** what the chips of the Home welcome band are worked out from (homestats.ts timing and chips; landing.ts) */
  interface HomeChipsContext {
    /** the timing hardware that was chosen ('none' until the oXigen and Carrera links of phase 3), its name and whether it is connected */
    hardware?: string;
    hardwareName?: string;
    connected?: boolean;
    arduino?: unknown;
    trackmate?: unknown;
    /** the timing hardware that is connected but does not count laps */
    unused?: string[];
    backupFailed?: unknown;
    libraryWaiting?: number;
    netError?: unknown;
    netOn?: unknown;
    hasSetup?: unknown;
    audioName?: string;
    drivers?: number;
    cars?: number;
    tracks?: number;
  }
  /** a row of the grid as the start lights count it (homestats.ts rowReady and lights) */
  interface HomeGridRow {
    absent?: unknown;
    teamId?: string;
    carId?: string;
    driverId?: string;
  }
  /** what kind of grid the start lights count (homestats.ts rowReady): by team, an Endurance Race with one driver, a Time Token Session, or a check of its own */
  interface HomeLightsMode {
    byTeam?: unknown;
    enduSingle?: unknown;
    tokens?: unknown;
    ready?(r: HomeGridRow): boolean | null;
  }
  /** a round number a driver or a car is close to (homestats.ts milestones) */
  interface HomeMilestone {
    kind: string;
    name: string;
    at: number;
    now: number;
    left: number;
    tonight?: boolean;
  }
}
// The Record Book (recordbook.ts)
declare namespace SF {
  /** the record of a track as it stands now, from the laps (recordbook.ts history: it ends the history) */
  interface RecordBookCurrent {
    time?: unknown;
    driverId?: string;
    driverName?: string;
    carName?: string;
    date?: string;
    sessionName?: string;
    sessionId?: string;
  }
}
// The App Settings pages with a rail (settingspage.ts)
declare namespace SF {
  /** a page of App Settings that settingspage.ts decorates: its words and its sections ([id, title, note, icon]) */
  interface SettingsPageConfig {
    title: string;
    icon: string;
    pills: string[];
    description: string;
    help: string;
    first?: string;
    sections: string[][];
  }
  /** a section of such a page, moved into the rail's frame (settingspage.ts enhance) */
  interface SettingsPageNode {
    id: string;
    title: string;
    note: string;
    icon: string;
    section: HTMLDetailsElement;
  }
}
// The race engine's basics (engine/basics.ts)
declare namespace SF {
  /** a named penalty as a penalty system saves it (engine/basics.ts penaltyConfig reads it, with defaults for what is missing) */
  interface PenaltyTypeSaved {
    name?: string;
    kind?: string;
    seconds?: number | string;
    cost?: number | string;
    extra?: number | string;
    unserved?: number | string;
    points?: number | string;
    effect?: string;
    amount?: number | string;
    /** (O7) the slow-down penalty: the share of the top speed */
    pct?: number | string;
  }
}
// Help (helpview.ts)
declare namespace SF {
  /** what help.ts and helpdesk.ts give helpview.ts create: the articles, the welcome, the colours of the systems, and what the app knows */
  interface HelpSource {
    /** (help.ts SECTIONS flattened: the articles) */
    folders(): HelpFolder[];
    WELCOME: string;
    tones?: Record<string, string>;
    recent?(): string[];
    read?(id: string): unknown;
    settings?(q: string): SettingsHit[];
  }
  /** what the Help home ticks off for a first race (helpdesk.ts: counted from the database) */
  interface HelpProgress {
    tracks: number;
    drivers: number;
    cars: number;
    setups: number;
    races: number;
  }
  /** what Help shows now (helpview.ts create: state; the drawer of helpdesk.ts sets drawer, page and locked) */
  interface HelpState {
    topic: string;
    drawer: boolean;
    page: string;
    progress: HelpProgress | null;
    settings: SettingsHit[];
    query: string;
    mobile: boolean;
    opened: Set<string>;
    articleOpened: Set<string>;
    fuel: Record<string, string | number>;
    /** over a form: the drawer does not leave the page */
    locked?: boolean;
  }
  /** what the page that shows Help does with its buttons (helpview.ts render) */
  interface HelpRenderOptions {
    onClose?(): void;
    onFull?(topic: string): void;
    onSetting?(hit: SettingsHit): void;
    onNavigate?(route: Record<string, string>): void;
    progress?: HelpProgress | null | Promise<HelpProgress | null | undefined>;
  }
  /** the page a Help article belongs to, as the app state names it (helpview.ts pageKey) */
  interface HelpPageState {
    tab?: string;
    sub?: string;
    setupSub?: string;
    customSub?: string;
    settingsSub?: string;
  }
}
// The Commentary Booth of the audio set editor (audiobooth.ts, audioboothview.ts)
declare namespace SF {
  /** how a driver's name is said in an audio set: written as it sounds, or a recording (AudioSet names) */
  interface AudioName {
    say?: string;
    file?: string;
    fileName?: string;
    name?: string;
  }
  /** a step of the sample race (audiobooth.ts sampleRace): when, the call and its words; what was said (text) or that it is off, filled in as it plays */
  interface AudioSampleStep {
    at: number;
    id: string;
    title: string;
    vars: Record<string, string>;
    off?: boolean;
    text?: string;
  }
  /** a driver as the booth names it (audDrivers) */
  interface AudioBoothDriver {
    id: string;
    name?: string;
    callsign?: string;
  }
  /** the audio set editor that is drawn now (audioboothview.ts audioBoothWire): its box, the draft, and the editor's undo steps and redraw */
  interface AudioBoothEditor {
    box: HTMLElement;
    d: AudioStudioDraft;
    mark(): void;
    step(): void;
    redraw(): void;
  }
}
// Saved widgets and the layouts that use them (widgetlinks.ts, widgetworkshop.ts)
declare namespace SF {
  /** a saved widget of the Widget Builder (customwidgets; widgetbuilder.ts wbNew, wbToWidget): a simple text or picture, or a canvas (composition) */
  interface SavedWidget {
    id?: string;
    name?: string;
    type?: string;
    text?: string;
    image?: string;
    fit?: string;
    rules?: unknown[];
    w?: number | string;
    h?: number | string;
    textSize?: number | string;
    valueBold?: boolean;
    valueItalic?: boolean;
    /** a canvas widget's blocks (widgetcompose.ts) */
    composition?: { root?: { children?: { kind?: string; rules?: unknown[]; text?: string; size?: unknown }[] } } | null;
    [field: string]: unknown;
  }
  /** turns a saved widget into a widget for a layout, on a lane (widgetbuilder.ts wbToWidget) */
  type SavedWidgetToWidget = (r: SavedWidget, lane: number) => Widget;
  /** a saved layout or leaderboard row design with its widgets (api.list('layouts') and ('rowdesigns'), as widgetworkshop.ts reads them) */
  type LayoutRecord = WidgetLayout & { id: string; name?: string };
  /** the Widget Builder's box, with the watch that puts the Simple / Canvas switch back (widgetworkshop.ts wwWatch) */
  type WwBox = HTMLElement & { __wwWatch?: MutationObserver };
  /** a layout or a leaderboard row that holds a copy of a saved widget (widgetlinks.ts usage) */
  interface WidgetLinkUse {
    id: string;
    name: string;
    kind: string;
    count: number;
  }
}
// The timing hardware connection (hardware.ts)
declare namespace SF {
  /** the serial settings of a connection as they are kept (hardware.ts serialConfig: anything unusual becomes the standard) */
  interface SerialConfigInput {
    baud?: unknown;
    data?: unknown;
    parity?: unknown;
    stop?: unknown;
    dtr?: unknown;
    rts?: unknown;
  }
  /** the serial settings a connection opens with (hardware.ts serialConfig) */
  interface SerialConfig {
    baud: number;
    data: number;
    parity: string;
    stop: number;
    dtr: boolean;
    rts: boolean;
  }
  /** what a port or a USB HID device says about itself (Web Serial getInfo, WebHID; hardware.ts describe) */
  interface HwPortInfo extends UsbInfo {
    portName?: string;
    productName?: string;
    vendorId?: number;
    productId?: number;
  }
  /** what the top of a saved serial capture tells (hardware.ts captureHeader, capture): the app version, when, the device's name, its port */
  interface CaptureInfo {
    version?: string;
    when?: Date;
    device?: string;
    info?: HwPortInfo | null;
    cfg?: SerialConfigInput | null;
    omitted?: unknown;
  }
}
// Timing hardware found by itself (hwdetect.ts)
declare namespace SF {
  /** the USB numbers of a serial port (Web Serial getInfo); virtual: the app's own virtual box */
  interface UsbInfo {
    usbVendorId?: number;
    usbProductId?: number;
    virtual?: boolean;
  }
  /** a Web Serial port as hwdetect.ts reads it (the DOM types do not have Web Serial yet) */
  interface SerialPortLike {
    getInfo?(): UsbInfo;
  }
  /** a Web Serial connect or disconnect event: its port */
  interface SerialEventLike {
    target?: SerialPortLike | null;
    port?: SerialPortLike | null;
  }
  /** what hwdetect.ts decide is told: the settings, the timing hardware in use, whether it is connected, whether a race runs or lost this device */
  interface HwDetectContext {
    settings?: Settings;
    chosen?: string;
    open?: boolean;
    racing?: boolean;
    faulted?: boolean;
  }
  /** a device Home offers a card for (hwdetect.ts consider and mountHome): what to do with it, the hardware it is (likely), a failed connect */
  interface HwDetectOffer extends HwOffer {
    info: UsbInfo;
    action: string;
    hw?: string | null;
    error?: string;
  }
  /** what the app gives hwdetect.ts start (app.ts startHwDetect) */
  interface HwDetectStart {
    context(): HwDetectContext;
    connect?(hw: string, port: unknown, info: UsbInfo): Promise<unknown>;
    changed?(offers: HwDetectOffer[]): void;
  }
  /** what the cards on Home are told (app.ts mountHwDetect: context) */
  interface HwDetectHomeContext {
    chosen?: string;
    chosenOn?: boolean;
    names?: Record<string, string>;
    lastUsed?(hw: string | null | undefined): string;
  }
  /** what the app gives hwdetect.ts mountHome: what the buttons of a card do (app.ts mountHwDetect) */
  interface HwDetectHome {
    context?(): HwDetectHomeContext;
    use(hw: string, offer: HwDetectOffer): Promise<{ ok?: boolean; error?: string } | undefined>;
    ignore(offer: HwDetectOffer): Promise<unknown>;
    unignore?(offer: HwDetectOffer): Promise<unknown>;
    open?(hw: string): void;
    forgotten?(): void;
    /** (true: set it aside) */
    confirmIgnore?(offer: HwDetectOffer): unknown;
  }
}
// The lane cards of the Race Director (lanecards.ts)
declare namespace SF {
  /** what a page keeps of the lane cards between builds (lanecards.ts build: o.memory): Undo, the picked lane, the open pop-up, the log, the race */
  interface LaneCardsMemory {
    /** the lanes whose Adjust (race time, laps, championship points) is open */
    adj?: Record<number, boolean>;
    /** the presses that can be undone (adjustpad.ts history) */
    hist?: {
      push(x: { lane: number; group: string; amount: number; text: string; before: number; at: number }): void;
      settle(valueOf: (lane: number, group: string) => number, now: number): void;
      canUndo(): boolean;
      undo(): { lane: number; group: string; amount: number } | null | undefined;
      line(): string;
      clear(): void;
    };
    pick?: number | null;
    pop?: { lane: number | null; key: string } | null;
    log?: boolean;
    key?: unknown;
    /** (SlotForge Grid, table mode) the Filter Strip (carfilter.ts): the filter, kept for the session; its memory between updates; the car the
     * search picked; a change by the person that applies at once (also with the mouse over the rows); the session it belongs to */
    filter?: { state: string; classes: string[]; q: string; sort: string };
    cf?: { key: string; shown: Set<number>; leaving: Map<number, number> };
    cfPick?: number | null;
    cfForce?: boolean;
    session?: unknown;
  }
  /** what the race page and the Race Director page give the lane cards (lanecards.ts view and build; see its header) */
  interface LaneCardsOptions {
    eng: RaceScreenEngine | (() => RaceScreenEngine);
    lanes: number[];
    phase(): string;
    now?(): number;
    settings?(): Settings | null | undefined;
    penalty?(): boolean;
    penaltyTypes?(): PenaltyType[];
    champ?(): boolean;
    tyre?: boolean;
    send?: {
      pad?(group: string, lane: number, amount: number): unknown;
      assign?(lane: number | null, typeIndex: number): unknown;
      damage?(lane: number | null, points: number): unknown;
      failure?(lane: number, k: number): unknown;
      failureClear?(lane: number | null): unknown;
      retire?(lane: number | null): unknown;
      unretire?(lane: number | null): unknown;
      bop?(lane: number | null, how: string): unknown;
      weather?(state: string): unknown;
    };
    refresh?(): void;
    raceKey?(): unknown;
    memory?: LaneCardsMemory;
    openTyre?(lane: number | null): void;
    bind?: boolean;
    /** (SlotForge Grid) the colour of a car, for its roundel (else the app's palette) */
    color?(lane: number): string;
    /** (SlotForge Grid) the race setup: car control (a Limited car in the Filter Strip) */
    setup?(): Record<string, unknown> | null | undefined;
    /** (SlotForge Grid) changes with a new race (not with a heat): the Filter Strip starts at All again */
    sessionKey?(): unknown;
  }
  /** a pad of a lane card as the view gives it: the number, its text, and which buttons do not work now (lanecards.ts view) */
  interface LaneCardPad {
    n: number;
    text: string;
    plusOff: boolean;
    minusOff: boolean;
  }
}
// The Track Builder's layouts as the integration reads them (trackbuilder/integration.ts)
declare namespace SF {
  /** the timing state of a track design (integration.ts newState, readState): the design id, the direction, the timing line, the lane labels */
  interface TrackTimingState {
    designId: string;
    direction: number;
    startFinish: { pieceId: string; fraction: number } | null;
    routeLabels: Record<string, string>;
    routeMappingRevision: string | null;
    requiresLaneRemap: boolean;
  }
  /** the cut-out corner of an L-shaped table (table-shape.ts shape, checked there) */
  interface TableLShape {
    type: string;
    corner: string;
    cutoutLengthMm: number;
    cutoutWidthMm: number;
  }
  /** the table a layout is built on (the space guide of a layout's workspace; table-shape.ts): where it is, its size, and an L shape */
  interface TableGuide {
    x: number;
    y: number;
    lengthMm: number;
    widthMm: number;
    shape?: TableLShape;
  }
  /** the routes of a layout (core.ts routes, integration.ts network): closed or not (and why not), and the revision of the lane mapping */
  interface TrackNetwork {
    /** (core.ts routes gives every route its segments) */
    routes: (TrackRoute & { segments: TrackSegment[] })[];
    closed: boolean;
    reason?: string;
    openEnds?: number;
    mappingRevision?: string | null;
  }
}
// The Delta Timers (delta.ts)
declare namespace SF {
  /** the settings of a Delta Timer widget as delta.ts reads them (a widget's opt; a widget from 0.91.0 has true or false as its arrow) */
  interface DeltaOptions {
    measure?: string;
    compare?: string;
    targetLane?: string | number;
    leftShows?: string;
    decimals?: string | number | null;
    arrow?: string | boolean;
    direction?: string;
    style?: string;
    badgeScale?: string | number;
    badgeOutline?: string | number;
    badgeBold?: boolean;
    badgeItalic?: boolean;
    [option: string]: unknown;
  }
  /** a kind of Delta Timer (delta.ts KINDS): the widget it is drawn on, what it compares and with what */
  interface DeltaKind {
    base: string;
    label: string;
    title: string;
    stat?: string;
    own?: string;
    ownWords?: string;
    measures: string[];
    targets: string[];
    steady?: boolean;
    record?: string;
    words: Record<string, string>;
  }
  /** the number of a car a Delta Timer compares (delta.ts STAT: the last lap, the average, the best, the personal best, the pit stop) */
  type DeltaStat = (c: Car, S: DeltaRace, t: number) => number | null;
  /** the race as a Delta Timer reads it (delta.ts: the shared race state of liveshare.ts makeShared) */
  interface DeltaRace {
    eng: { cars: Car[]; pitTime(i: number, t: number): { ms: number } | null | undefined };
    personalBest(id: string | undefined): number;
    sessionRecord?(): { time: number } | null;
    trackRecord?(): { time: number } | null;
    carByLane(lane: number): Car | null;
    standings(): { car?: Car | null }[];
  }
  /** the difference a Delta Timer shows (delta.ts compute; sample): in ms (negative is faster), and with whom; or why there is none */
  interface DeltaResult {
    ms: number | null | undefined;
    why?: string;
    who?: string;
  }
  /** what delta.ts measureBadge measured of a badge: the room in it, the room its text needs, the text size in em of the widget, and whether it sits in a row */
  interface DeltaMeasure {
    boxW: number;
    boxH: number;
    w: number;
    h: number;
    em: number;
    row?: boolean;
  }
  /** what delta.ts fitQuick keeps of the last fit of a badge: the shape of its text, the looks since, and the size it was given */
  interface DeltaFitMemo {
    key: string | null;
    n: number;
    size?: string;
  }
  /** a box with Delta Timer badges in it, with what fitQuick keeps on it */
  type DeltaRoot = HTMLElement & { _dfit?: (DeltaFitMemo | null)[] | null };
}
// The Widget Builder's composer (widgetstudio.ts)
declare namespace SF {
  /** what the composer keeps between drawings (widgetstudio.ts edit: the editor's composerUI): the selection, the preview and its samples */
  interface WidgetComposerUi extends FreeUi {
    scenario: string;
    lane: number;
    previewWidth?: number;
    search?: string;
    play?: boolean;
    /** when Play was pressed (the samples run from then) */
    started: number;
    theme?: string;
    /** (2026-12) the look the preview is shown in: a widget theme and its effects, for the preview only (the Layout Editor sets them for a placed widget) */
    look?: { theme?: string; trail?: boolean; wash?: boolean; outline?: boolean; glow?: boolean; slant?: string };
    overrides?: Record<string, string>;
  }
}
// The race shared with other windows (liveshare.ts, liveview.ts)
declare namespace SF {
  /** (merged into SF.Car, types/shared/race.d.ts) */
  interface Car {
    /** a viewer's copy of a car: the pace reference the race window worked out (engine psRef, sent by liveshare.ts carCore) */
    paceReference?: { ms: number; src: string; [field: string]: unknown };
  }
  /** the best laps the race started from: per driver, of the track and who holds it (race.ts base; liveshare.ts sends it with the static part) */
  interface LiveBase {
    personal: Map<string, number>;
    track: number;
    trackName: string;
  }
  /** what the race page and a viewer give liveshare.ts makeShared: the race now, and what its widgets draw beside it */
  interface LiveShareContext {
    raceId: unknown;
    pluginViews?: unknown;
    rowDesigns?: unknown[];
    chartDesigns?: unknown[];
    imageSets?: unknown[];
    teams?: unknown[];
    clubLogo?: string;
    distUnit?: string;
    champ?: { on?: boolean; list?: unknown[]; done?: Iterable<readonly [unknown, unknown]> } | null;
    roster?: unknown;
    prior?: unknown;
    past?: unknown;
    season?: unknown;
    eng: RaceScreenEngine;
    track: unknown;
    now: number;
    phase: unknown;
    calling?: unknown;
    lights: unknown;
    setup: unknown;
    heat: unknown;
    flash: Map<Car, LapFlash>;
    layout: WidgetLayout;
    bestAll: number;
    bestAllName: unknown;
    bestBy: Map<string, number>;
    /** (a viewer's per-driver bests are null until its first static part came) */
    base: Omit<LiveBase, 'personal'> & { personal: Map<string, number> | null };
    tokens?: unknown;
  }
  /** what the race page gives liveshare.ts packStatic, once per heat: the heavy part of the race (race.ts shareStatic) */
  interface LiveStaticInput {
    raceId: unknown;
    title: string;
    eng: RaceScreenEngine;
    setup: unknown;
    layout: unknown;
    track: unknown;
    lanes: unknown;
    rowDesigns?: unknown[];
    chartDesigns?: unknown[];
    imageSets?: unknown[];
    teams?: unknown[];
    clubLogo?: string;
    distUnit?: string;
    tokenUi?: unknown;
    roster?: unknown;
    prior?: unknown;
    past?: unknown;
    base: LiveBase;
  }
  /** what the race page gives liveshare.ts sender().pack and packDynamic: the light part of the race now (race.ts share) */
  interface LiveDynamicInput {
    raceId: unknown;
    eng: RaceScreenEngine;
    layout?: WidgetLayout | null;
    notice?: unknown;
    /** (ARC Pro) the banner of a lost link ({ kind, text, sub }; null: none) */
    alarm?: unknown;
    acks?: unknown[];
    pluginViews?: unknown;
    now: number;
    phase: unknown;
    calling?: unknown;
    lights: unknown;
    heat: unknown;
    season?: unknown;
    bestAll: number;
    bestAllName: unknown;
    bestBy: Map<string, number>;
    champ?: unknown;
    after?: { key?: string; [field: string]: unknown } | null;
    follow?: unknown;
    review?: unknown;
    tokens?: { ends: unknown[]; [field: string]: unknown } | null;
    flash: Map<Car, LapFlash>;
  }
  /** the box of a Live Race page that shows the results (liveview.ts drawResults): the table it was last given is kept on it */
  type LiveResultsBox = HTMLElement & { _rvHtml?: string; _rvNode?: ChildNode | null };
  /** a leaderboard of the Live Race Leaderboard page as its lap highlights follow it (liveview.ts drawBoard, lap highlights) */
  interface LiveBoardHighlight {
    w: { type: string };
    layout: unknown;
    el?: HTMLElement;
    val?: HTMLElement;
  }
  /** a board of a grid of boards on the rules of livegrid.ts (the Home grid, the Live Race Leaderboard grid, the Driver stats grid): its
   * corner cell (from 1), the cells it covers, and its options */
  interface GridBoard<Opt> {
    c: number;
    r: number;
    w: number;
    h: number;
    opt: Opt;
  }
  /** a command a Live Race page sends to the race window (liveview.ts send): its type and what that command needs */
  interface LiveCommand {
    type: string;
    want?: string;
    [field: string]: unknown;
  }
  /** one list the other side has (liveshare.ts): its entries (the same objects as the race's) and the last few as they were sent, as text */
  interface LiveSentList {
    items: unknown[];
    text: string[];
  }
  /** what liveshare.ts sender() remembers the other side has: the race log and the lists of every car (LISTS), by name */
  interface LiveSentLists {
    raceId: unknown;
    events: LiveSentList;
    cars: Record<string, LiveSentList>[];
  }
}
