// The widgets of a layout (renderer/widgets.ts and the widget files that register kinds). docs/typescript-plan.md, phase 8: the options from the
// registry's option specs (every kind's key, type and default: first made by a script from the registry, kept by hand since), the rest from the
// code and what the full test suite saw at run time. Global types: SF.Widget, SF.WidgetOptions, SF.WidgetKind, SF.WidgetOptionSpec, SF.WidgetLayout.
declare namespace SF {
  /** a widget placed in a layout */
  interface Widget {
    /** its own widget theme (widgetthemes.ts): '' follows the layout, 'classic' is Classic on a themed layout */
    theme?: string;
    /** Neon glow (widgetthemes.ts): the parts that glow in their own colour, and how strongly each one (10 to 100; strength: a shared one) */
    glow?: {
      text?: boolean;
      border?: boolean;
      stripe?: boolean;
      textStrength?: number | string;
      borderStrength?: number | string;
      stripeStrength?: number | string;
      strength?: number | string;
    };
    /** Effects (widgetthemes.ts effectsOf): a switch left out takes the theme's; strengths 10 to 100 (standard 60) */
    effects?: {
      trail?: boolean;
      trailStrength?: number | string;
      /** 'short', 'long' (standard) or 'full' */
      trailLength?: string;
      wash?: boolean;
      washStrength?: number | string;
      /** 'left' (standard), 'right', 'top' or 'bottom' */
      washFrom?: string;
      /** 'third', 'half' (standard) or 'full' */
      washReach?: string;
      outline?: boolean;
      outlineStrength?: number | string;
    };
    /** the theme's own touches that are switched off (widgetthemes.ts EXTRAS: { plate: false }); missing is on */
    themeExtras?: Record<string, boolean>;
    /** a slanted side (widgetthemes.ts): 'left', 'right', 'both', 'none'; empty takes the theme's */
    slant?: string;
    /** the angle of the slant in degrees (3 to 40; empty is 12) */
    slantAngle?: number | string;
    id: string;
    /** its kind (a WidgetKind's type) */
    type: string;
    /** its place and size in the grid (newWidget is given them for a placed widget) */
    x?: number;
    y?: number;
    w: number;
    h: number;
    /** the lane it shows (null: the race, or every lane) */
    lane: number | null;
    /** (a widget of an imported or older layout can lack opt and its colours: the code reads them with a fallback) */
    opt: WidgetOptions;
    title?: string;
    showTitle?: boolean;
    bgColor: string;
    textColor: string;
    textSize: string | number;
    borderColor?: string;
    borderMode?: string;
    borderShade?: number;
    borderWidth?: number | string;
    radius?: number | string;
    /** '' follows the layout */
    transparency?: number | '';
    titleAlign?: string;
    titleBold?: boolean;
    /** '' follows the layout */
    titleSize?: number | '';
    valueAlign?: string;
    valueBold?: boolean;
    valueItalic?: boolean;
    laneColorStyle?: string;
    appearanceStyle?: string;
    numberFormat?: { digits: number; units: 'beside' | 'below' | 'hidden'; fraction: number; sign: boolean; clock: boolean };
    /** it follows the layout's look */
    follow?: boolean;
    /** the Widget Builder design it came from */
    src?: string;
    appearance?: WidgetAppearance;
    typography?: WidgetTypography;
    designRules?: DesignRule[];
    fonts?: Record<string, unknown>;
    /** (only on a temporary copy for a preview: { ...w, previewContext }, not stored) */
    previewContext?: unknown;
    previewLayout?: unknown;
    layoutKind?: string;
  }
  /** a widget's options: each kind uses its own (WidgetKind.options); a value is missing until it is changed from the default */
  interface WidgetOptions {
    /** color, 2 kinds */
    amberColor?: string;
    /** select, 7 kinds */
    arrangement?: string;
    /** select, 9 kinds */
    arrow?: string;
    /** checkbox, 3 kinds */
    avatar?: boolean;
    /** checkbox */
    avatarMirror?: boolean;
    /** checkbox, 9 kinds */
    badgeBold?: boolean;
    /** checkbox, 9 kinds */
    badgeItalic?: boolean;
    /** range, 9 kinds */
    badgeOutline?: number;
    /** range, 9 kinds */
    badgeScale?: number;
    /** select, 2 kinds */
    barStyle?: string;
    /** select */
    barValues?: string;
    /** checkbox */
    barWarning?: boolean;
    /** checkbox, 3 kinds */
    car?: boolean;
    /** checkbox */
    carMirror?: boolean;
    /** chartdesign */
    chartDesign?: string;
    /** checkbox */
    colBest?: boolean;
    /** checkbox */
    colCallsign?: boolean;
    /** checkbox */
    colCurrent?: boolean;
    /** checkbox */
    colFlag?: boolean;
    /** checkbox */
    colFuel?: boolean;
    /** checkbox */
    colGap?: boolean;
    /** checkbox */
    colLaps?: boolean;
    /** checkbox */
    colLast?: boolean;
    /** checkbox */
    colNickname?: boolean;
    /** checkbox */
    colPace?: boolean;
    /** checkbox */
    colTyres?: boolean;
    colXfuel?: boolean;
    colXtyres?: boolean;
    colXoffs?: boolean;
    /** checkbox */
    columnDivider?: boolean;
    /** number */
    columnGap?: number;
    /** number */
    columns?: number;
    /** select, 6 kinds */
    compare?: string;
    /** checkbox, 2 kinds */
    countdown?: boolean;
    /** select */
    countOver?: string;
    /** number */
    critAt?: number;
    /** color, 2 kinds */
    critColor?: string;
    /** select, 11 kinds */
    decimals?: string;
    /** rowdesign */
    design?: string;
    /** select */
    detail?: string;
    /** checkbox, 9 kinds */
    details?: boolean;
    /** checkbox */
    dim?: boolean;
    /** select, 2 kinds */
    dir?: string;
    /** select, 9 kinds */
    direction?: string;
    /** select */
    display?: string;
    /** select */
    driverBy?: string;
    /** color, 3 kinds */
    dueColor?: string;
    /** color, 9 kinds */
    equalColor?: string;
    /** color, 9 kinds */
    fasterColor?: string;
    /** checkbox */
    figures?: boolean;
    /** select */
    fill?: string;
    /** select */
    fit?: string;
    /** checkbox */
    flagColour?: boolean;
    /** checkbox */
    flagMirror?: boolean;
    /** select */
    flagStyle?: string;
    /** checkbox */
    flash?: boolean;
    /** frame, 3 kinds */
    frame?: { zoom: number; x: number; y: number };
    /** number */
    from?: number;
    /** checkbox */
    fuel?: boolean;
    /** checkbox */
    gap?: boolean;
    /** range */
    gaps?: number;
    /** select, 2 kinds */
    gapTo?: string;
    /** range */
    gaugeScale?: number;
    /** checkbox */
    glow?: boolean;
    /** color */
    helpColor?: string;
    /** checkbox */
    hideNo?: boolean;
    /** color */
    hinderColor?: string;
    /** number, 2 kinds */
    holdSeconds?: number;
    /** select */
    howmany?: string;
    /** select, 3 kinds */
    iconLayout?: string;
    /** image */
    image?: string;
    /** checkbox */
    imageMirror?: boolean;
    /** imageset, 9 kinds */
    imageSet?: string;
    /** checkbox, 2 kinds */
    laneLabels?: boolean;
    /** checkbox|select, 4 kinds */
    lanes?: string | boolean;
    /** select */
    lap?: string;
    /** select */
    lapCount?: string;
    /** checkbox */
    lapNumbers?: boolean;
    /** number */
    lapsPerColumn?: number;
    /** checkbox */
    lapTotal?: boolean;
    /** checkbox, 2 kinds */
    last?: boolean;
    /** checkbox */
    lastLap?: boolean;
    /** select */
    latestLap?: string;
    /** select, 2 kinds */
    layout?: string;
    /** checkbox */
    leader?: boolean;
    /** select, 6 kinds */
    leftShows?: string;
    /** color */
    lightcol_between?: string;
    /** color */
    lightcol_finished?: string;
    /** color */
    lightcol_paused?: string;
    /** color */
    lightcol_ready?: string;
    /** color */
    lightcol_red?: string;
    /** color */
    lightcol_running?: string;
    /** color */
    lightcol_yellow?: string;
    /** select */
    lights_between?: string;
    /** select */
    lights_finished?: string;
    /** select */
    lights_paused?: string;
    /** select */
    lights_ready?: string;
    /** select */
    lights_red?: string;
    /** select */
    lights_running?: string;
    /** select */
    lights_yellow?: string;
    /** checkbox */
    live?: boolean;
    /** select, 3 kinds */
    look?: string;
    /** number */
    lowAt?: number;
    /** color */
    lowColor?: string;
    /** checkbox */
    mandatory?: boolean;
    /** number, 2 kinds */
    maxItems?: number;
    /** select, 7 kinds */
    measure?: string;
    /** select, 2 kinds */
    mode?: string;
    /** checkbox */
    multipliers?: boolean;
    /** checkbox */
    names?: boolean;
    /** text */
    noneText?: string;
    /** color */
    normalColor?: string;
    /** color */
    offColor?: string;
    /** color */
    okColor?: string;
    /** select */
    orderBy?: string;
    /** select */
    orderDir?: string;
    /** color, 2 kinds */
    outColor?: string;
    /** number */
    ownClearingAir?: number;
    /** number */
    ownClearingDir?: number;
    /** number */
    ownClearingTrack?: number;
    /** number */
    ownClearingWind?: number;
    /** number */
    ownCloudyAir?: number;
    /** number */
    ownCloudyDir?: number;
    /** number */
    ownCloudyTrack?: number;
    /** number */
    ownCloudyWind?: number;
    /** number */
    ownDryAir?: number;
    /** number */
    ownDryDir?: number;
    /** number */
    ownDryTrack?: number;
    /** number */
    ownDryWind?: number;
    /** number */
    ownWetAir?: number;
    /** number */
    ownWetDir?: number;
    /** number */
    ownWetTrack?: number;
    /** number */
    ownWetWind?: number;
    /** checkbox */
    pace?: boolean;
    /** checkbox|select, 2 kinds */
    penalties?: string | boolean;
    /** range */
    pictureScale?: number;
    /** checkbox */
    points?: boolean;
    /** checkbox */
    prefix?: boolean;
    /** select, 7 kinds */
    preset?: string;
    /** checkbox */
    progress?: boolean;
    /** color */
    pushColor?: string;
    /** checkbox */
    raceFlag?: boolean;
    /** color, 2 kinds */
    redColor?: string;
    /** checkbox */
    repairs?: boolean;
    /** number */
    rowGap?: number;
    /** number */
    sampleLaps?: number;
    /** color */
    saveColor?: string;
    /** range */
    scale?: number;
    /** select */
    scope?: string;
    /** number, 2 kinds */
    segments?: number;
    /** select, 12 kinds */
    show?: string;
    /** checkbox */
    showAir?: boolean;
    /** checkbox */
    showBox?: boolean;
    /** checkbox, 2 kinds */
    showdamage?: boolean;
    /** checkbox */
    showDegrees?: boolean;
    /** checkbox */
    showDir?: boolean;
    /** checkbox, 2 kinds */
    showflags?: boolean;
    /** checkbox, 2 kinds */
    showfuel?: boolean;
    /** checkbox */
    showGrip?: boolean;
    /** checkbox */
    showIcon?: boolean;
    /** checkbox */
    showLeft?: boolean;
    /** checkbox, 5 kinds */
    showName?: boolean;
    /** checkbox, 2 kinds */
    showNext?: boolean;
    /** checkbox, 2 kinds */
    showNone?: boolean;
    /** checkbox */
    showOff?: boolean;
    /** checkbox, 2 kinds */
    showPct?: boolean;
    /** checkbox, 2 kinds */
    showpenalty?: boolean;
    /** checkbox */
    showPercent?: boolean;
    /** checkbox, 2 kinds */
    showpits?: boolean;
    /** checkbox */
    showRef?: boolean;
    /** checkbox, 2 kinds */
    showresources?: boolean;
    /** checkbox */
    showRing?: boolean;
    /** checkbox */
    showsystems?: boolean;
    /** checkbox */
    showTeam?: boolean;
    /** checkbox */
    showTemperature?: boolean;
    /** checkbox */
    showTrack?: boolean;
    /** checkbox, 2 kinds */
    showtyres?: boolean;
    /** checkbox */
    showUnit?: boolean;
    /** checkbox */
    showWear?: boolean;
    /** checkbox, 2 kinds */
    showweather?: boolean;
    /** checkbox */
    showWind?: boolean;
    /** color, 9 kinds */
    slowerColor?: string;
    /** color, 3 kinds */
    soonColor?: string;
    /** select */
    source?: string;
    /** color, 2 kinds */
    standColor?: string;
    /** checkbox */
    stint?: boolean;
    /** select, 10 kinds */
    style?: string;
    /** select, 6 kinds */
    targetLane?: string;
    /** team, 2 kinds */
    team?: string;
    /** text, 3 kinds */
    text?: string;
    /** number, 2 kinds */
    thick?: number;
    /** checkbox */
    timestamps?: boolean;
    /** checkbox */
    title?: boolean;
    /** number */
    to?: number;
    /** checkbox */
    total?: boolean;
    /** checkbox */
    track?: boolean;
    /** select */
    trackDrawing?: string;
    /** checkbox */
    tyres?: boolean;
    /** select */
    tyreShow?: string;
    /** checkbox */
    tyreWarn?: boolean;
    /** select, 3 kinds */
    unit?: string;
    /** select */
    units?: string;
    /** select, 2 kinds */
    update?: string;
    /** select */
    valuePlacement?: string;
    /** select */
    values?: string;
    /** color */
    warnColor?: string;
    /** checkbox */
    warnColour?: boolean;
    /** select */
    warningText?: string;
    /** checkbox */
    weather?: boolean;
    /** select */
    when?: string;
    /** checkbox */
    words?: boolean;
    /** a timing plugin's view (plugin widgets) */
    pluginView?: string;
    [key: string]: any; // any: dynamic key (an option read by its spec's key, typed by the spec; a plugin's own plugin_<name>; what some kinds keep: a text, a chart design, a composition)
  }
  /** the look of a widget's box as it is stored (frame.ts cleanAppearance keeps only the keys that are set; Frame.appearance fills in the rest) */
  interface WidgetAppearance {
    source?: string;
    baseColor?: string;
    contentGap?: number;
    separatePadding?: boolean;
    paddingTop?: number;
    paddingRight?: number;
    paddingBottom?: number;
    paddingLeft?: number;
    padding?: number;
    accent?: string;
    accentColor?: string;
    accentOpacity?: number;
    accentShade?: number;
    accentWidth?: number;
    angle?: number;
    border?: string;
    borderColor?: string;
    borderOpacity?: number;
    borderShade?: number;
    borderWidth?: number;
    depth?: string;
    edge?: string;
    fill?: string;
    gradientColor?: string;
    gradientOpacity?: number;
    gradientSource?: string;
    highlights?: boolean;
    highlightTarget?: string;
    lapAppearance?: string;
    lapColor?: string;
    lapDuration?: number;
    lapEnabled?: boolean;
    lapIntensity?: number;
    lapKeepRecords?: boolean;
    lapPbColor?: string;
    lapRecordColor?: string;
    lapSource?: string;
    radiusPixels?: number | null;
    spacing?: string;
    strength?: string;
    surfaceOpacity?: number;
    /** (1.1.2) Timing Colours (frame.ts timingColours): 'theme' or 'custom', and the four colours of 'custom' */
    tcSource?: string;
    tcBestColor?: string;
    tcPbColor?: string;
    tcSlowColor?: string;
    tcNoneColor?: string;
  }
  /** a widget's type sizes and text handling (frame.ts typography: each size clamped to its limits) */
  interface WidgetTypography {
    mode?: 'auto' | 'manual';
    longText?: 'wrap' | 'fit' | 'ellipsis';
    textSource?: 'auto' | 'theme' | 'custom';
    shrink?: boolean;
    effectColor?: string;
    shadow?: 'none' | 'soft' | 'strong';
    iconSize?: number;
    labelSize?: number;
    minSize?: number;
    outline?: number;
    supportSize?: number;
    titleSize?: number;
    valueSize?: number;
  }
  /** a rule that colours a widget by a value (widgetdesign.ts) */
  interface DesignRule {
    field: string;
    op: string;
    value: string;
    color?: string;
    enabled?: boolean;
    target?: string;
  }
  /** a kind of widget in the registry (widgets.ts REGISTRY) */
  interface WidgetKind {
    type: string;
    label: string;
    group: string;
    /** its size when it is added */
    w: number;
    h: number;
    textSize: number;
    /** one per lane */
    perLane: boolean;
    /** it is a button (a command), not a view */
    button: boolean;
    options: WidgetOptionSpec[];
    /** a picture of it for the gallery: a view draws one for a lane; a button kind has its caption */
    sample: string | ((lane: number | null, widget: Partial<Widget>) => string);
    hidden?: boolean;
    /** (SlotForge Grid) a dropped kind: the kind that is offered and drawn in its place (lanecolor: carid) */
    replacedBy?: string;
    /** (set for every kind when the registry loads) */
    layout?: string;
    layoutOnly?: boolean;
    noTitle?: boolean;
    optsLabel?: string;
    title?: string;
    updates?: string;
  }
  /** an option of a widget kind: how the editor shows it, and its default */
  interface WidgetOptionSpec {
    key: string;
    label: string;
    /** checkbox, select, range, number, color, text, note, frame, image ... */
    type: string;
    default?: string | number | boolean;
    /** [value, label] */
    choices?: [string | number, string][];
    hint?: string;
    rerender?: boolean;
    min?: number;
    max?: number;
    step?: number | 'any';
    unit?: string;
    kind?: string;
    /** shown only for these (the flag kind: ['flags']) */
    when?: string[];
    rowsOnly?: boolean;
    /** (SlotForge Grid) a device column of the classic leaderboard: the device it is for ('' both; devicefields.ts SWITCHES) */
    device?: string;
    classic?: boolean;
    fallback?: unknown;
    from?: string;
    noneLabel?: string;
    liveTrackOnly?: boolean;
    /** shown only when this says so, for the widget's options */
    show?(o: WidgetOptions): boolean;
    hintOf?(v: string, opt?: WidgetOptions): string;
    defaultOf?(o: WidgetOptions): unknown;
  }
  /** a database custom field's definition (db.ts addCustomField) */
  interface CustomFieldDef {
    label: string;
    type: string;
    options: string[];
    group: string;
  }
  /** a layout's design: its widgets on a grid of ratioW by ratioH (a Layout record holds one; a row design is one with kind 'row') */
  interface WidgetLayout {
    /** (SlotForge Grid 1.1.3) a built-in rows layout (Carrera 6+2, Digital 8): the car slots of its rows from the top, where the
     *  rows start and the height of a row; while the race runs each row moves to its car's place (canvas.ts placeShift). Only widgets inside the
     *  rows move: a car's widget elsewhere (Carrera 6+2's Sector Bar) stays. A layout of your own has none */
    placeRows?: { lanes: number[]; top: number; step: number };
    /** the widget theme of all its widgets (widgetthemes.ts): '' is Classic */
    widgetTheme?: string;
    name: string;
    ratioW: number;
    ratioH: number;
    widgets: Widget[];
    id?: string;
    note?: string;
    kind?: string;
    /** a row design: how its class view looks (a mode name) */
    classView?: string;
    radius?: number | '';
    bgImage?: string;
    bgFit?: string;
    widgetAppearance?: WidgetAppearance;
    widgetFonts?: Record<string, unknown>;
    widgetStyles?: Record<string, unknown>;
    widgetTransparency?: number | '';
    /** a row design's header */
    headerH?: number;
    headerText?: string;
    headerBg?: string;
    bgBlur?: number;
    bgBrightness?: number;
    bgSaturation?: number;
    laneColors?: { bg?: string; text?: string }[];
    /** the editor's guide lines (vertical and horizontal) */
    guides?: { v: number[]; h: number[] };
    /** a row design: the class it is for */
    classId?: string;
  }
}
