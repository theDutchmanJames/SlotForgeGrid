// The types of set r2 of docs/typescript-plan.md, phase 8 (the layout editor, the championships, the database manager, the sounds, the setup
// wizard and the smaller screens beside them): what those files make and pass around that the shared types do not already name.
declare namespace SF {
  /** a DOM event as a screen's handler gets it (an on... property or addEventListener on an element of the page): its target is an element
   * (T), the one the handler is on or one inside it */
  type DomEventOn<T extends Element = HTMLElement, E extends Event = Event> = E & { target: T };
  /** a field of a form (the target of a handler on a box that holds inputs, selects and text areas) */
  type FormControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
}
declare namespace SF {
  /** what an editor gives Undo.create (undo.ts): how to take a snapshot (S) of what it edits and put one back, and the limits */
  interface UndoOptions<S> {
    get(): S;
    apply(s: S): void;
    /** what is open is saved already */
    clean?: boolean;
    limit?: number;
    maxChars?: number;
    /** the quiet time that ends a step (ms; below 0: only commit() does) */
    wait?: number;
    setTimer?(f: () => void, ms: number): unknown;
    clearTimer?(t: unknown): void;
    onchange?(): void;
  }
}
declare namespace SF {
  /** what Undo.create gives an editor (undo.ts): its steps of undo and redo */
  interface UndoHistory {
    touch(): void;
    /** ends the step now; gives the snapshot that is the present state */
    commit(): string;
    undo(): boolean;
    redo(): boolean;
    canUndo(): boolean;
    canRedo(): boolean;
    hold(): void;
    release(): void;
    markSaved(token?: string | null): void;
    isClean(): boolean;
    stats(): { undo: number; redo: number; chars: number; pictures: number };
    dispose(): void;
  }
  /** an editor that holds one draft (editor.ts draftUndo: audEd, imgEd, wbEd, rotEd, chEd ...): its draft is emptied and refilled by key */
  interface DraftEditor {
    draft: Record<string, unknown>;
    dirty: boolean;
    history?: UndoHistory;
    syncUndo?: () => void;
  }
  /** (merged into SF.ImageSet, types/shared/records.d.ts) a picture set as the Picture sets editor saves it (editor.ts) */
  interface ImageSet {
    kind?: string;
    steps?: number;
    images?: any; // any: an array (fuel, by step) or a map by slot key (the other kinds), read and set by a computed key
  }
  /** a picture set as the Picture sets editor holds it (editor.ts imgEd.draft): the fields of the record, every one there */
  type ImageSetDraft = Required<Pick<ImageSet, 'name' | 'kind' | 'steps' | 'images'>>;
  /** the picture set being edited (editor.ts imgEd) */
  interface ImageSetEditor extends DraftEditor {
    id: string | null;
    draft: ImageSetDraft;
    /** the state the Start lights preview shows, and the slot and fuel step the preview of the other kinds shows */
    preview?: string;
    pvSlot?: string;
    pvFuel?: number;
  }
  /** a race system's card (editor.ts sysCardHtml; audioedit.ts, multiclassui.ts, resourceui.ts, virtualrivalui.ts): facts are [label, value]; a value read from a record may be anything, and is shown as text */
  interface SystemCardSpec {
    look: string;
    icon: string;
    eyebrow: string;
    name?: string;
    facts?: unknown[][];
    used?: unknown[];
    what?: string;
    empty?: string;
    actions: string;
  }
  /** the Pit Board on top of a full-screen editor (editor.ts pitBoard): the ids of its buttons, and its html parts (name, note, end and tools are html) */
  interface PitBoardSpec {
    cls?: string;
    back: string;
    backId: string;
    eyebrow: string;
    name: string;
    note?: string;
    msgId?: string;
    end?: string;
    undoId?: string;
    redoId?: string;
    saveType?: string;
    saveId: string;
    save: string;
    tools?: string;
  }
  /** a layout as the Layout Editor's list has it (editor.ts renderLayoutList, from EditorData.choices): without its widgets, with their count */
  interface LayoutListItem {
    id: string;
    name: string;
    note?: string;
    ratioW: number;
    ratioH: number;
    widgetCount?: number;
    widgets?: Widget[];
  }
  /** what the Layout Editor's canvas keeps on the page (editorcanvas.ts create, used by editor.ts) */
  interface EditorCanvasMount {
    invalidate(): void;
    sync(selected: Widget[], changed?: Widget[]): void;
    geometry(widgets: Widget[], selected: Widget[]): void;
  }
  /** what renderEditor (editor.ts) hands to the parts of the Layout Editor (edDrawing, edAddAndSave, ...): each part takes the ones it uses */
  interface LayoutEditorParts {
    /** finds an element of the page by its id */
    $: Document['getElementById'];
    /** the height of the page in units */
    Hh: () => number;
    /** the width of the page in units (Widgets.U) */
    U: number;
    d: LayoutEditing['draft'];
    ed: LayoutEditing;
    hasGuides: () => boolean;
    /** something changed (a step after a quiet moment); step: a step now */
    mark: () => void;
    step: () => void;
    hist: UndoHistory;
    /** the canvas kept on the page (null where the page has no EditorCanvas: it is drawn again as html) */
    mounted: EditorCanvasMount | null;
    paintVersion: number;
    /** a row design (not a layout) is open */
    row: boolean;
    redraw: () => void;
    drawCanvas: (changed?: Widget[]) => void;
    drawGeometry: (group: Widget[]) => void;
    drawRows: () => void;
    drawSide: () => void;
    /** (2026-12) the lines of the side panel that say how things are set, without drawing its fields again */
    refreshLines: (typed?: Node | null) => void;
    refreshAssets: () => void;
    toUnits: (ev: { clientX: number; clientY: number }, rect: DOMRect) => { x: number; y: number };
    gesture: (start: PointerEvent, apply: (ev: PointerEvent) => void, finish: (draw: boolean) => void) => void;
    groupResize: (e: PointerEvent, handle: string) => void;
    marquee: (e: PointerEvent) => void;
    side: any; // any: the side panel (found by its id): its handlers are set as properties, and one is called with a made-up event (a lane button)
    arrange: (kind: string) => void;
    duplicateSel: () => void;
    removeSel: () => void;
    tidySel: () => void;
  }
  // what the Layout Editor keeps on a row design or a layout besides the shared fields (editor.ts edCanvasSize)
  interface WidgetLayout {
    /** a row design: the space between the rows, a header row, rows coloured by what the driver does */
    gap?: number;
    header?: boolean;
    states?: boolean;
    /** (2026-12) a row design: 'classic' keeps its rows Classic in a themed leaderboard */
    rowTheme?: string;
    /** a layout: the lane colour style of its widgets */
    laneColorStyle?: string;
  }
  /** a session of a championship round, driven with one of the race setups (championship.ts cleanSession) */
  interface ChampSession {
    id: string;
    setup: string;
    /** the share of the points a race counts for: 100, 50 or 0 */
    share: number;
    skipped?: boolean;
  }
  /** a round of a championship (championship.ts cleanRound): its date as YYYY-MM-DD, or as it was typed */
  interface ChampRound {
    id: string;
    name: string;
    track: string;
    date: string;
    sessions: ChampSession[];
  }
  /** a driver of a championship's roster: the team, and the round the driver joins in (championship.ts clean) */
  interface ChampRosterEntry {
    driver: string;
    team: string;
    from: number;
  }
  /** points given or taken by hand, with the reason (championship.ts cleanAdj) */
  interface ChampAdjustment {
    id: string;
    driver: string;
    points: number;
    reason: string;
    round: string;
    date: string;
  }
  /** the fields of a championship (championship.ts clean makes every one of them): the rounds, the roster and the rules of the points */
  interface ChampFields {
    name: string;
    rounds: ChampRound[];
    roster: ChampRosterEntry[];
    guestRule: boolean;
    points: number[];
    pointsMode: string;
    pointsRest: number;
    bonusFast: number;
    bonusFastTop: number;
    bonusPole: number;
    bonusStart: number;
    drops: number;
    teamMode: string;
    teamBest: number;
    tie: string;
    sprintRound: string;
    teamRace: string;
    teamMin: number;
    adjustments?: ChampAdjustment[];
  }
  /** (merged into SF.Championship, types/shared/records.d.ts: the record as saved holds the fields of a championship; one read from the
   * database is checked by championship.ts clean before it is used) */
  interface Championship extends Partial<ChampFields> {}
  /** a championship as championship.ts clean makes it: a saved one (SF.Championship, cleaned), or a draft (blank, or clean without keepId)
   * that has no id until it is saved */
  type ChampRecord = ChampFields & {
    id?: string;
    /** (a record: it is saved as SF.Championship) */
    [extra: string]: unknown;
  };
  /** a saved championship, cleaned (championship.ts clean of a record read from the database, keeping its id) */
  type SavedChamp = ChampRecord & {
    id: string;
  };
  // the option specs the Layout Editor's side panel reads besides the shared fields (editor.ts sideHtml)
  interface WidgetOptionSpec {
    /** the option holds pictures of the widget's own (hidden while a picture set is chosen) */
    own?: boolean;
    /** an imagelist: the key of the option that says how many pictures */
    count?: string;
  }

  /** a sentence of a call of an audio set (sound.ts): its words, a recording (a data: URL), which of the two it plays, and when it may be said */
  interface AudioLine {
    text: string;
    file: string;
    mode?: string;
    /** the conditions of the sentence ({ driver, top, time, gap }, sound.ts passes) */
    only?: unknown;
  }
  /** a call of an audio set (sound.ts): on or off, its sentences, how often it may come, and the settings of an ambient sound. Numbers may be
   * the text a form kept */
  interface AudioCall {
    on?: boolean;
    lines?: AudioLine[];
    cooldown?: number | string;
    coolFor?: string;
    vol?: number | string;
    delay?: number | string;
    who?: string;
    near?: number | string;
    cut?: boolean;
    fadeIn?: number | string;
    fadeOut?: number | string;
    redPause?: boolean;
  }
  /** (merged into SF.AudioSet, types/shared/records.d.ts) an audio set as the sound plays it (sound.ts; the audiosets record). Numbers may
   * be the text a form kept */
  interface AudioSet {
    /** a voice of the computer by its name, 'recorded:' and the id of a recorded voice (recorded.ts), or '' for the default voice */
    voice?: string;
    /** with a recorded voice: what happens with a sentence that is not recorded ('computer': the computer says it) */
    unrecorded?: 'computer' | 'silent' | string;
    rate?: number | string;
    pitch?: number | string;
    volume?: number | string;
    preDelay?: number | string;
    ambVolume?: number | string;
    ambDuck?: boolean;
    ambDuckLevel?: number | string;
    ambMax?: number | string;
    queueAge?: number | string;
    /** the speaker it plays on (a device id) */
    sink?: string;
    /** the recorded names of the drivers, by driver id */
    names?: Record<string, { file?: string; say?: string; name?: string }>;
    calls?: Record<string, AudioCall>;
  }
  /** the words of a call (sound.ts say: vars), by the name of the word in the sentence */
  type SoundVars = Record<string, unknown>;
  /** what the race knows about a call (sound.ts: facts): the driver, the place, a time and the gaps (ms) */
  interface SoundFacts {
    driverId?: string;
    place?: number;
    time?: number;
    gap?: number | null;
    behind?: number;
  }
  /** what a call plays (sound.ts choose): a recording, words, or both */
  interface SoundWhat {
    file?: string;
    text?: string;
    /** the recordings of a recorded voice that say it, in order */
    keys?: string[];
    /** the words for the voice of the computer, when the recordings cannot be read */
    spoken?: string;
  }
  /** how a voice speaks (sound.ts next) */
  interface SoundVoice {
    rate: number;
    pitch: number;
    volume: number;
    voice: string;
  }
  /** what plays the calls (sound.ts browser; a test puts its own in Sound.state.backend) */
  interface SoundBackend {
    voices?(): SpeechSynthesisVoice[];
    speak(text: string | undefined, o: SoundVoice, done: () => void): void;
    file(url: string, o: SoundVoice, done: () => void): void;
    /** a sentence of a recorded voice, from its recordings */
    recorded?(keys: string[], o: SoundVoice, done: () => void, failed: () => void): void;
    stop?(): void;
  }
  /** a call waiting to be said (sound.ts say) */
  interface SoundQueueItem {
    set: AudioSet;
    what: SoundWhat;
    after?: () => void;
    callId: string;
    important: boolean;
    /** when it is too late to say it (0: never) */
    expiry: number;
  }
  /** an ambient sound that plays (sound.ts ambientBrowser play): stop it, or set its volume */
  interface AmbientHandle {
    stop(): void;
    volume(v: number): void;
  }
  /** what plays the ambient sounds (sound.ts ambientBrowser; a test puts its own in Sound.state.ambBackend) */
  interface AmbientBackend {
    play(url: string, vol: number, ended: () => void, o: { loop?: boolean }): AmbientHandle | null;
  }
  /** an ambient sound of the set that plays (sound.ts ambStart): for which car (key), its fade and whether it is fading out */
  interface AmbientItem {
    id: string;
    key: string;
    set: AudioSet;
    call: AudioCall;
    h: AmbientHandle | null;
    loop: boolean;
    fade: number;
    out: boolean;
    fadeTimer: unknown;
  }
  /** an ambient sound waiting for its delay (sound.ts ambPlay) */
  interface AmbientPending {
    id: string;
    key: string;
    timer: unknown;
  }
  /** what the sound keeps while it runs (sound.ts S, Sound.state: the tests look in and replace the backends and the timers) */
  interface SoundState {
    queue: SoundQueueItem[];
    busy: boolean;
    /** the call that is being said (the last one, when nothing is) */
    cur?: SoundQueueItem | null;
    /** when that call began (S.now) */
    since?: number;
    /** counts the times everything was stopped */
    gen: number;
    backend: SoundBackend | null;
    log: string[];
    cool: Map<string, number>;
    now: () => number;
    ambBackend: AmbientBackend | null;
    amb: {
      items: AmbientItem[];
      pending: AmbientPending[];
      duck: boolean;
      log: { id: string; file: string; volume: number; loop: boolean }[];
      redPaused?: boolean;
    };
    later: (fn: () => void, ms: number) => unknown;
    unlater: (t: unknown) => void;
  }
  /** where an element of a free canvas sits (widgetfree.ts rect): percentages of its parent, read by key too */
  interface FreeFrame {
    x: number;
    y: number;
    w: number;
    h: number;
    [key: string]: number;
  }
  /** an element of a Widget Builder composition on a free canvas (widgetcompose.ts; moved by widgetfree.ts) */
  interface FreeNode {
    id: string;
    kind?: string;
    label?: string;
    locked?: boolean;
    frame: FreeFrame;
    children?: FreeNode[];
  }
  /** a free canvas or a group: an element that holds others (widgetfree.ts group) */
  interface FreeGroup extends FreeNode {
    children: FreeNode[];
  }
  /** what the Widget Builder keeps of a free canvas's selection (widgetstudio.ts composerUI, read and set by widgetfree.ts) */
  interface FreeUi {
    selected: string;
    multi?: string[];
    snap?: boolean;
    grid?: number;
    dragging?: boolean;
  }
  /** finds an element of a composition and the element that holds it (widgetcompose.ts find, handed to widgetfree.ts) */
  interface FreeFinder {
    find(doc: unknown, id: string | undefined): { node: FreeNode; parent: FreeGroup | null } | undefined;
  }
  /** a drag on a free canvas (widgetfree.ts attach): the elements, their frames when it began, the others to snap to, where it began */
  interface FreeDrag {
    nodes: FreeNode[];
    parent: FreeGroup;
    frames: FreeFrame[];
    others: FreeFrame[];
    handle: string;
    x: number;
    y: number;
    rect: DOMRect;
    pointer: number;
  }
  /** a row of a table of a system form as the form keeps it (database/tables.ts: a penalty, a level, an incident, a failure ...): its fields
   * as typed, text or numbers */
  type FormDraftRow = Record<string, unknown>;
  /** reads a field of the form that is open by its key (database/tables.ts: the value as the form keeps it) */
  type FormGet = (key: string) => string | number | null | undefined;
  /** a device the main process found, for the user to choose (hardwareui.ts tmDrawPick) */
  interface HwPickDevice {
    displayName?: string;
    name?: string;
    deviceName?: string;
    portName?: string;
    productName?: string;
    vendorId?: number;
    productId?: number;
    portId?: string;
    deviceId?: string;
  }
  /** the Trackmate connection while the app runs (hardwareui.ts hw): the device, how its port is set, the log and the check lights */
  interface TrackmateState {
    /** 'serial' or 'hid' ('' before a device is chosen) */
    kind: string;
    dev: any; // any: a Web Serial port or a WebHID device (navigator.serial and navigator.hid are not in the DOM types)
    info: { usbVendorId?: number; usbProductId?: number; [field: string]: unknown };
    lines: string[];
    open: boolean;
    baud: number;
    data: number;
    parity: string;
    stop: number;
    dtr: boolean;
    rts: boolean;
    hide: boolean;
    t0: number;
    /** when each sensor (8: the Track Call) last sent (performance.now; null: not yet) */
    lit: (number | null)[];
    ledTimers: ReturnType<typeof setTimeout>[];
    /** the passes the Live monitor shows (tmmonitor.ts create) */
    mon: unknown;
    wall: number;
    powerAt: string;
    monTimer?: any; // any: the monitor's interval timer (a Node timer in the tests, which is unref'd)
    prevTick?: number;
    prevCall?: number;
    gen?: number;
    writer?: WritableStreamDefaultWriter<Uint8Array> | null;
    reader?: ReadableStreamDefaultReader<Uint8Array>;
    /** the question of the main process: which device (res: its id, '' for none, null when it was dropped) */
    pick?: { list: HwPickDevice[]; res(id: string | null | undefined): void } | null;
  }
  /** a section of a timing interface's page (hardwareui.ts HardwarePage: arduinoui.ts, dsui.ts) */
  interface InterfaceSection {
    id: string;
    title: string;
    icon: string;
    note: string;
    ready?: boolean;
    open?: boolean;
    optional?: boolean;
    /** html */
    body: string;
  }
  /** a timing interface's page (hardwareui.ts HardwarePage.html); description and footer are html */
  interface InterfacePage {
    key: string;
    title: string;
    icon: string;
    eyebrow?: string;
    pills: string[];
    connected?: boolean;
    status: string;
    description: string;
    railTitle?: string;
    helpTitle: string;
    help: string;
    sections: InterfaceSection[];
    footer?: string;
  }
  /** how a routed piece is built (trackbuilder/routed-spline.ts: piece.routed): its slots, conductors and edges (mm) */
  interface RoutedSplineSettings {
    laneCount: number;
    laneSpacingMm: number;
    slotWidthMm: number;
    conductorGapMm: number;
    conductorWidthMm: number;
    /** 'table': one continuous board (the edges are the conductors') */
    constructionMode?: string;
    innerClearanceMm: number;
    outerClearanceMm: number;
  }
  /** a flowing (routed spline) piece of a track design (trackbuilder/routed-spline.ts derive): its curve is checked there */
  interface RoutedPiece {
    controlPointsMm: unknown;
    routed: RoutedSplineSettings;
    /** the squeeze of its lanes (routed-spline.ts squeezeSettings checks it) */
    squeeze?: unknown;
    referenceOffsetMm?: number;
    deferIntersections?: boolean;
    squeezeDomain?: number[];
  }
  /** a routed piece as the CAD export reads it (routed-spline.ts edgePoints, crossSection): with its lanes' offsets and its width */
  interface RoutedCadPiece extends RoutedPiece {
    /** (checked when the piece was made) */
    controlPointsMm: number[][];
    laneOffsetsMm: number[];
    widthMm: number;
  }
  /** a sampled line of a routed piece (routed-spline.ts polyline) */
  interface RoutedSegment {
    points: number[][];
    distancesMm: number[];
    headingsDeg: number[];
    curvaturesPerMm: number[];
    lengthMm: number;
    /** a lane's: where along the reference line each point is (0 to 1) */
    referenceFractions?: number[];
  }
  /** an end of a routed piece (routed-spline.ts derive), with where each lane meets it */
  interface RoutedConnector {
    id: string;
    position: number[];
    outwardAngleDeg: number;
    lanes?: { pathId: string; position: number[] | undefined }[];
  }
  /** what the CAD export reads of a routed piece's geometry (routed-spline.ts derive) */
  interface RoutedGeometry {
    parametersT: number[];
    lanePaths: { segments: RoutedSegment[] }[];
    reference: { distancesMm: number[]; lengthMm: number };
  }
  /** a car's row of the tyre view, as the Tyre Degradation widget draws it (tyrewidgets.ts; made by tyrewear.ts view, or a made-up one for
   * the editor) */
  interface TyreRow {
    lane?: number;
    code: string;
    icon?: string;
    tyre: string;
    life: number;
    /** the life as shown (whole percent) */
    shown: number;
    level: string;
    effect?: number | null;
    effectText: string;
    leftText: string;
    fitting?: unknown;
    temperature?: { label: string; value: number; multiplier: number } | null;
  }
  /** a car's row of the tyre view, as the Available Tyres widget draws it (tyrewidgets.ts setsRowHtml): the sets left of every tyre */
  interface TyreSetsRow {
    lane?: number;
    code: string;
    own?: string;
    sets?: Record<string, number> | null;
    setsStart?: Record<string, number> | null;
    setsTotal?: number;
    setsMode?: string;
    teamName?: string;
    teamDrivers?: string[];
    next?: { code: string; kind: string } | null;
    queued?: string;
    fitting?: unknown;
    catalog?: TyreDef[];
  }
  /** a layout whose saved widget styles widgetdesign.ts reads and writes: widgetStyles is a list of { id, name, style } there (checked by
   * cleanStyles), not the record WidgetLayout names */
  type StyledLayout = Omit<WidgetLayout, 'widgetStyles'> & { widgetStyles?: unknown };
  /** what Push and Save knows of a lap (pushsave.ts lapEffect: the lap and reference times in ms, the lap's number from 1, and what
   * happened in it) */
  interface PushSaveLapFacts {
    lapMs: number;
    ref: number;
    lapNo: number;
    pit?: boolean;
    resumed?: boolean;
    red?: boolean;
    yellow?: boolean;
  }
  /** a cell of the Driver stats grid (drivergrid.ts, on the rules of livegrid.ts): where it starts (column, row), its span, and what it shows */
  type DriverGridBoard = GridBoard<{ cell: string; label?: boolean }>;
  /** the grid of the Driver stats page (drivergrid.ts clean; the setting driverGrid) */
  interface DriverGridDef {
    cols: number;
    rows: number;
    boards: DriverGridBoard[];
  }
  /** a formula of App Settings › Calculations (calcbench.ts; the cards of calculationsui.ts) */
  interface CalcFormula {
    title: string;
    equation: string;
    text: string;
    worked?: string;
  }
  /** a topic of App Settings › Calculations, with its formulas (calcbench.ts) */
  interface CalcTopic {
    id: string;
    title: string;
    formulas?: CalcFormula[];
  }
  /** a formula as calcbench.ts index lists it, to find one by its words */
  interface CalcIndexEntry {
    topic: string;
    topicTitle: string;
    title: string;
    text: string;
  }
  /** the lists Home has read, for the setup guide (setupwizard.ts render) */
  interface SetupGuideLists {
    tracks?: Track[];
    drivers?: Driver[];
    cars?: Slotcar[];
  }
  /** what the voice report is made from (sound.ts reportText; voicereport.ts gives host) */
  interface VoiceReportInput {
    ua?: string;
    voices?: { name: string; lang?: string; localService?: boolean }[];
    host?: { windows?: boolean; os?: string; parts?: { title: string; lines?: string[] }[] } | null;
  }
}
