// The small shapes of the race page and its engine (renderer/race.ts, renderer/engine.ts and the other files of set r1, docs/typescript-plan.md,
// phase 8), each written from the code that makes it, and the fields the global types lacked for these files (interface merging).
declare namespace SF {
  /** (merged into SF.PendingPenalty, types/shared/race.d.ts) */
  interface PendingPenalty {
    /** set on a waiting penalty when a race resumes (engine.ts R.resume): it was given before the next crossing */
    beforeResume?: boolean;
  }

  /** the options of a crossing (engine.ts R.cross; race.ts crossCar passes them on from the device) */
  interface CrossOptions {
    /** the lap time the timing device measured (ms) */
    measuredMs?: number;
    /** the crossing only starts the timing */
    startOnly?: boolean;
    /** (Scalextric Pro) a crossing may have been missed in this lap, or the link was gone: it is never an estimated deslot by itself; the Race
     * Director says what it was (R.slowLap) */
    doubt?: boolean;
    /** (SlotForge Grid, O10) the lap's mean trigger from the oXigen dongle, 0–1 (the fuel of the lap follows it when cfg.fuelThrottle) */
    throttle?: number;
    /** (race systems) the lap's trigger records from the oXigen dongle (0-127), for the incident ledger's trigger per lap */
    powers?: number[];
  }

  /** how the Race Director settles a call (engine.ts R.resolveCall) */
  interface ResolveCallOptions {
    note?: string;
    resume?: boolean;
  }

  /** the Random Flags of a race as the engine keeps them (engine.ts RN) */
  interface RandomFlagState {
    plan: { at: number; len: number }[] | null;
    unit: string;
    i: number;
    /** the flag that is up now because of the plan */
    up: { yEl: number; liftAt: number | null; n: number; note?: string } | null;
    lastEnd: number;
    soon: boolean;
    warnedFor: number;
  }

  /** what fitting tyres in a stop did (engine.ts twFit) */
  interface TyreFit {
    none?: boolean;
    asked?: string;
    tyre: string;
    said?: Record<string, unknown> | null;
    sets?: number;
    last?: string;
  }

  /** a Virtual Rivals entry of a race setup: SF.VirtualRivalEntry (types/renderer/r3.d.ts), by the name engine.ts and race.ts still use
   * (they are not in the sets whose review this fixed; use VirtualRivalEntry there when they are next typed, and delete this) */
  type RivalEntry = VirtualRivalEntry;

  /** the race the race page runs (race.ts eng: engine.ts createRace, with what Multi-Class, Virtual Rivals, Resources and Paddock add) */
  interface RaceScreenEngine extends Race {
    /** Virtual Rivals: the rivals' cars (virtualrival.ts attach) */
    rivals?: Car[];
    /** (phase 7) the ghost car's format, pace and the laps the drivers beat it on (virtualrival.ts attach); null: no ghost */
    ghostSummary?(): GhostSummary | null;
    /** Multi-Class: the standings per class (multiclass.ts attach) */
    classStandings?(): RaceClassStanding[];
    /** the standings as the screens show them (multiclass.ts, virtualrival.ts) */
    displayStandings(): RaceStanding[];
    /** Paddock: the review of the captured cars (paddockrace.ts attach) */
    paddockReview?(driverAtLap: (c: Car, n: number) => string | undefined): void;
    /** Resources: why the race could not start (resources.ts) */
    resourceError?: string;
    // (what these engine.ts methods give, as the race page reads it)
    factorsOf(i: number): { use: number; rate: number; tank: number };
    tankOf(i: number): number;
    pluginTimeOf(c: Car): number;
    pitHoldOf(i: number, t: number): { canRelease: boolean; text: string; [field: string]: unknown } | null; // (pithold.ts view, and randomHold: PitHold is not visible in the types project, where this file is checked too)
  }
  /** a place in the standings of a class while the race runs (multiclass.ts classStandings: a live row, with the car); a result saves these as
   * SF.ClassStanding rows (types/shared/results.d.ts) */
  interface RaceClassStanding extends RaceStanding {
    classPos: number;
    raceClass?: string;
    [field: string]: unknown;
  }

  /** what heats.ts groupsByNeed is given: the sizes of the heats and the heats every participant needs */
  interface HeatGroupArgs {
    count: number;
    sizes: number[];
    need: number[];
    mode: string;
    /** per participant: its rank (lower is better), or nothing when unknown */
    ranks?: number[] | null;
    rnd: () => number;
  }
  /** a driver of a heat in the heat list (heats.ts listOf) */
  interface HeatListDriver extends HeatPlace {
    name: string;
  }
  /** a row of a heat's result in the heat list (heats.ts listOf): the engine's row, with the name and the lane */
  interface HeatListRow extends HeatResultRow {
    name: string;
    lane: number | null;
  }
  /** a heat (or final) of the heat list (heats.ts listOf) */
  interface HeatListEntry {
    n: number;
    name: string;
    final: string;
    label: string;
    /** done | current | next | later */
    state: string;
    drivers: HeatListDriver[];
    rows: HeatListRow[];
    winner: { p: number; name: string } | null;
  }
  /** a heat of the heat list as the race page shows it (race.ts heatListOf): with how often it was run again, and the changes of its review */
  interface HeatBoardEntry extends HeatListEntry {
    reruns?: number;
    changes?: number;
    again?: boolean;
  }
  /** how the overall result of a heat race is counted (engine/heats.ts scoringOf) */
  interface HeatScoring {
    byTime: boolean;
    byDistance: boolean;
    lapsFirst: boolean;
    unfinished: string;
    countBy: string;
    bestHeats: number;
    dropWorst: boolean;
    fastestBonus: number;
    tieBreak: string;
  }
  /** a row of the overall result of a heat race, as heats.ts scoreText and finalCell read it: a standings row with its scoring (a heat race saves these as its standings) */
  interface HeatScoreRow extends Standing {
    score: number;
    heatScore: number;
    counted: number;
    heats: number;
    estimated?: boolean;
    incomplete?: number;
    timeAll?: number | null;
    measure?: string;
    finalName?: string;
    finalPos?: number | null;
    finalTime?: number | null;
    finalDist: number;
    finalPoints: number;
    finalLaps: number;
  }
  /** a row of the overall result of a heat race (engine/heats.ts H.overall), as the race page reads it */
  interface HeatOverallRow extends HeatScoreRow {
    participant: number;
    pos: number;
    points: number;
    laps: number;
    best: number | null;
    asTeam?: boolean;
    teamId?: string;
    teamName?: string;
    driverId?: string;
    driverName?: string;
    raceClass?: string;
    pluginPoints?: number;
    /** the heats that do not count */
    dropped: unknown[];
    [field: string]: unknown;
  }
  /** (merged into SF.RaceEvent, types/shared/race.d.ts) */
  interface RaceEvent {
    /** a 'systemtoggle' event (engine.ts R.setSystem): the system, switched on or off */
    system?: string;
    enabled?: boolean;
  }

  /** an Endurance stint as the result saves it (race.ts raceSavedRows stintsOf) */
  interface SavedStint {
    driverId: string;
    driverName: string;
    laps: number;
    ms: number;
    /** the race clock (ms) at its start and end */
    from: number;
    to: number;
    by: string;
    meters?: number;
    /** a heat race: the heat, and the final it was */
    heat?: number;
    final?: string;
  }

  /** who of each team drives in a heat (heats.ts driversForHeat): the rosters and what was driven before */
  interface HeatDriverPick {
    rosters?: Record<number, string[] | undefined>;
    heat?: number[];
    rule?: string;
    history?: Record<number, string[] | undefined>;
    chosen?: Record<number, string | undefined>;
    rnd?: () => number;
  }

  /** what widgetfonts.ts reads of a widget (or a row): its own font choices, and its bold and italic switches */
  interface WidgetFontOwner {
    fonts?: Record<string, unknown>;
    titleBold?: boolean;
    titleItalic?: boolean;
    valueBold?: boolean;
    valueItalic?: boolean;
  }
  /** what widgetfonts.ts reads of a layout: the font choices of its widgets */
  interface WidgetFontLayout {
    widgetFonts?: Record<string, unknown>;
  }

  /** what setupwords.ts describe and rail are told besides the setup: its track, how to say a distance, and for the rail the standard values and which settings are shown */
  interface SetupWordsContext {
    track?: { name?: string; cars?: string | number; lanes?: string | number } | null;
    dist?: (n: number) => string;
    defaults?: Record<string, string | number | null | undefined>;
    shown?: (key: string) => boolean;
    /** (SlotForge Grid) the timing hardware chosen on this computer: who runs the start lights, whether a controller can call */
    device?: string;
  }

  /** a setting as formui.ts draws it (a field of the settings forms, with its ui) */
  interface FormUISetting {
    id: string;
    ui: string;
    options: string[][];
    /** the values offered as buttons, in this order */
    offer?: string[];
    full?: boolean;
    optional?: boolean;
    optionalMark?: boolean;
    /** (SlotForge Grid) options of a seg that are shown and cannot be chosen yet, and a short line beside the question that says why */
    disable?: string[];
    /** why they cannot be chosen (their tooltip) */
    disableWhy?: string;
    tag?: string;
    /** a switch: the stored value of On */
    on?: string;
    third?: boolean;
    icons?: Record<string, string>;
    /** a sentence: the word before the first number, its unit, the word between, the unit of the second number */
    sentence?: string[];
    min?: number | string;
    label?: string;
    /** (2.7.1) a list in boxes: 'round' for the minutes of the rounds of a Qualy Shootout */
    boxWord?: string;
  }
  /** the three answers of a race setup's picker (setupwords.ts parts) */
  interface SetupParts {
    kind: string;
    format: string;
    swaps: boolean;
  }
  /** what formui.ts field is told besides the setting: its words, and for the picker and a sentence what they need */
  interface FormUIContext {
    label?: string;
    hint?: string;
    icon?: (name: string) => string;
    picker?: { kinds: string[][]; icons?: Record<string, string>; swaps: string[] };
    parts?: SetupParts;
    partner?: { f: FormUISetting; v?: number | string };
    unitWord?: string;
  }

  /** a rule of an image widget (widgetbuilder.ts, widgets.ts): if the variable compares so with the value (and the 'and' conditions hold), it shows its picture */
  interface WidgetImageRule {
    var: string;
    op?: string;
    value: string;
    image: string;
    and?: { var: string; op?: string; value: string }[];
  }

  /** a section of a form with a rail (railform.ts section and item): a card that folds, and its row in the rail */
  interface RailSection {
    id: string;
    title: string;
    /** what it answers, shown while it is open */
    ask?: string;
    icon?: string;
    open?: boolean;
    optional?: boolean;
    /** its settings, as HTML */
    body?: string;
    domId?: string;
    railTitle?: string;
    /** it has a place for a note under its settings */
    live?: boolean;
  }
  /** the words and the parts of a form with a rail (railform.ts shell) */
  interface RailFormOptions {
    sections: RailSection[];
    icon?: (name: string) => string;
    eyebrow?: string;
    tile?: string;
    name?: string;
    used?: unknown[] | null;
    usedHtml?: string;
    usedNone?: string;
    usedIcon?: string;
    say?: string;
    cls?: string;
    error?: string;
    navLabel?: string;
    caption?: string;
    save?: string;
    page?: boolean;
    tag?: string;
    formId?: string;
    tools?: string;
    foot?: string;
    more?: string;
  }
  /** the bar of the levels of a damage or a weather system (systemwords.ts strip), as railform.ts strip draws it */
  interface RailStrip {
    parts?: { kind?: string; step: number; of: number; left: number; width: number; name: string }[];
    ticks: { end?: boolean; at: number; label: string | number; show?: boolean }[];
    tone?: string;
    center?: boolean;
    unit?: string;
    note?: string;
    message?: string;
    text?: string;
  }

  /** the timer of the Performance line that canvas.ts paint reports to (PerfUI.widgetTimer): the time of every widget's drawing, styling and fitting */
  interface PaintTimer {
    now(): number;
    add(type: string, draw: number, style: number, fit: number): void;
    note?(type: string, r: unknown): void;
  }

  /** the big band of the Timing hardware desk (hwdesk.ts heroHtml): the device, its state, its facts and its buttons */
  interface HwHero {
    id: string;
    name?: string;
    kicker?: string;
    state?: string;
    tone?: string;
    /** [value, words] */
    facts?: (string | number | undefined)[][];
    note?: string;
    actions?: { id: string; label: string; primary?: boolean; disabled?: boolean; icon?: string }[];
  }
  /** a lap that flashes on the screens (race.ts live.flash, laphighlights.ts record): when, its time, record or personal best, which lap */
  interface LapFlash {
    at: number;
    time: number;
    kind: string;
    index?: number | null;
  }
  /** what laphighlights.ts reads of the live race state (Timing's frame) */
  interface LapHighlightState {
    now: number;
    flashOf?(c: Car): LapFlash | undefined;
    eng?: { cars?: Car[]; rivals?: Car[] };
    carByLane?(lane: number): Car | undefined;
  }

  /** a driver of the line-up of the next heat on the break screen (race.ts roBreak, raceover.ts breakHtml): no lane yet in a final before the lanes are chosen */
  interface RaceBreakDriver {
    name: string;
    car: string;
    avatar?: string;
    lane: number | null;
    /** the points or laps so far */
    total?: number;
  }

  /** what the Race Director adjusts in the review (engine.ts R.adjust): amounts typed in a field, or numbers */
  interface RaceAdjustment {
    ms?: unknown;
    laps?: unknown;
    points?: unknown;
  }
}
