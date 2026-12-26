// The page's state (renderer/app.ts `state`): read and filled by every screen. docs/typescript-plan.md, phase 8: written from the code that sets
// each field. A screen keeps its own bits here too, under its own names: those not listed are read with a check (the index signature).
declare namespace SF {
  interface AppState {
    /** the main tab: home, database, setup, custom, settings, rules, live, race ... */
    tab: string;
    /** the sub-tab of each main tab */
    sub: string;
    setupSub: string;
    customSub: string;
    settingsSub: string;
    hwSub: string;
    resultsSub?: string;
    schema: Record<string, any>; // any: wire data (main sends schema.ts's lists; the Database screens read their many optional parts by name)
    settings: Settings;
    /** the user's own fields, per kind of record (database.ts, database/manager.ts: api.customFields) */
    custom: Record<string, DbCustomField[]>;
    /** the records the screens choose from, per kind, as loaded (app.ts readReferenceSet). For the catalogue kinds (tracks, drivers, slotcars,
     * teams, layouts, audiosets, imagesets) a record is a projection: the fields a choice needs (reference-read.ts project), not the whole record */
    refs: { [E in Entity]?: Records[E][] } & { [kind: string]: RecordBase[] };
    /** the layout or row design being edited (editor.ts) */
    editing: LayoutEditing | null;
    /** the race that is set up to run, or running (landing.ts) */
    race?: RacePageState | null;
    focusSession?: string | null;
    focusCar?: string | null;
    focusDriver?: string | null;
    /** (2.5.5) Open in Tracks on a track's statistics */
    focusTrack?: string | null;
    query?: string;
    topic?: string;
    page?: string;
    heatSel?: { setupId: string; heat: number; lane: number } | null;
    champMsg?: string;
    heatMsg?: string;
    /** the heat page: the race setup whose plan is changed by hand, and the driver whose card is open (heat -1: on the row of drivers) */
    heatEdit?: string;
    heatOpen?: { setupId: string; p: number; heat: number } | null;
    homeMsg?: string;
    homeMsgAt?: number;
    mobile?: boolean;
    drawer?: boolean;
    /** the open groups of the side panel */
    sideOpen?: Set<string>;
    /** (2026-12) the open subfolder of each group, and the opened "More settings" ('group|subfolder') */
    sideSubs?: { open: Record<string, string>; more: Set<string> };
    articleOpened?: boolean;
    homeCustom?: { open: boolean; sel: number; latest?: unknown; timer?: ReturnType<typeof setTimeout>; typing?: boolean };
    palOpen?: Set<string>;
    /** Home's last look at the next race (landing.ts), for the status lights (mainbar.ts) */
    raceCheckInput?: RaceCheckInput;
    /** what the status lights' chips are worked out from, as Home saw it (landing.ts) */
    raceCheckChips?: HomeChipsContext;
    champHomeWhich?: string;
    /** the race rule plugins the Race Setup offers (database/manager.ts: api.pluginRuleCatalog) */
    rulePlugins?: DbRulePlugin[];
    /** the pill that brings you back to the setup guide (setupwizard.ts) */
    guideBack?: { step: number; title: string } | null;
    /** (automated tests only) the chance the race draws its lots with, and the speed its clock runs at */
    rand?: () => number;
    speed?: number;
    /** a screen's own bits, kept under its own name: read with a check */
    [field: string]: unknown;
  }

  /** a layout or row design open in the editor (editor.ts open) */
  interface LayoutEditing {
    /** the record's id (null: not saved yet) */
    id: string | null;
    kind?: 'row';
    /** (open() always gives the draft its guides) */
    draft: WidgetLayout & { guides: { v: number[]; h: number[] } };
    /** widgets of kinds this version does not know (kept as they are) */
    unknown: Widget[];
    /** the selected widgets */
    sel: Widget[];
    snap: boolean;
    dirty: boolean;
    /** the step a duplicate is put at (widgets.ts stepFrom; null: the standard one) */
    dupStep: { x: number; y: number } | null;
    /** the last duplicate made: where its originals were and the copies (editor.ts) */
    lastDup: { srcBox: LayoutRect; copies: Widget[] } | null;
    /** the undo steps (undo.ts create) */
    history?: UndoHistory;
    /** the records the editor offers (loaded when it opens: projections, as in refs) */
    chartDesigns?: ChartDesign[];
    rowDesigns?: RowDesign[];
    imageSets?: ImageSet[];
    teams?: Team[];
    drivers?: Driver[];
    cars?: Slotcar[];
    previewTracks?: Track[];
    previewTrackId?: string;
    /** the race classes and the user's own widgets (Widget Builder records: their kind is in type) the palette offers (editordata.ts) */
    classDefs?: RaceClass[];
    customWidgets?: (CustomWidget & { type: string })[];
    /** the Undo and Redo buttons made to match the steps (set when the editor is drawn: renderEditor) */
    syncUndo?: () => void;
    /** ends a drag that is going on (editor.ts: set while a widget is moved) */
    cancelGesture?: (() => void) | null;
    /** the lines a moved widget snaps to (widgets.ts snapLines) */
    snapLines?: { v: number[]; h: number[] } | null;
    /** the background picture's element and the settings it was made with (kept so a big picture is not rebuilt on every move) */
    bgKey?: unknown[] | null;
    bgNode?: HTMLElement | null;
    /** counts the paints, so an older paint that finishes late is dropped */
    paintVersion?: number;
    /** the property box's pop-up is open */
    pbOpen?: boolean;
    /** the editor's other working state, read with a check */
    [field: string]: unknown;
  }

  /** the race the race page runs (landing.ts: state.race) */
  interface RacePageState {
    /** (SlotForge Grid) the starting grid of Home (QualGrid): the car slots in grid order, for the announcer's line-up */
    grid?: number[];
    /** the race setup as stored, and its track */
    setup: RaceSetup;
    track: Track;
    /** who drives in each lane */
    rows: RaceEntry[];
    /** the Multi-Class profile the race runs with (null: none) */
    multiclass?: MultiClassProfile | null;
    /** the Resources of the race (race.ts prepares them when it starts; null: none) */
    resources?: ResourceState | null;
    /** the Virtual Rivals on the grid (virtualrival.ts gridEntries) */
    virtualRivals?: VirtualRivalEntry[];
    /** the car of each lane of a shared-seat race (swapseats.ts laneIds; "" for none) */
    laneCars?: string[];
    soloLane?: number;
    byTeam?: boolean;
    schedule?: HeatSlot[][];
    /** a label per heat (the class it is for: landing.ts; "" for none) */
    labels?: string[];
    /** the championship round the race belongs to */
    champ?: ChampTag;
    /** the part of an event (practice, qualifying, race in one race setup) that is raced (raceevent.ts) */
    event?: EventRun;
    resume?: any; // any: parsed JSON (a race saved against a crash, read back from its file or from SQLite @meta raceResume; race.ts reads its race part by part, r.resume.race.*)
    carRevision?: string | null;
    catalogueRevision?: string | null;
    /** the rest of a race being set up, read with a check */
    [field: string]: unknown;
  }

  // The settings whose shape is made of the page's own types (types/shared/settings.d.ts lists the rest; the main process never reads these)
  interface Settings {
    /** the Driver stats grid as Customize saved it (drivergrid.ts; null: back to the default) */
    driverGrid?: DriverGridDef | null;
    /** per race setup: which driver drives in which lane (landing.ts, setupwizard.ts) */
    assignments?: Record<string, HomeLaneRow[]>;
    /** the Garage: the looks of each car, by its id (database/garageactions.ts) */
    garage?: { cars?: Record<string, CarLookRecord> };
  }
}
