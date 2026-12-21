// The race systems' settings as the engine gets them (each system's clean(), or the engine's own defaults for fuel, penalties and the yellow
// flag). docs/typescript-plan.md, phase 8: written from the code that makes them. Global types: SF.FuelSettings, SF.DamageSettings ...
declare namespace SF {
  /** the fuel rules (engine.ts F: these defaults, then cfg.fuel) */
  interface FuelSettings {
    on: boolean;
    /** the tank, the fuel a lap uses, the refuelling speed (per second) */
    tank: number;
    perLap: number;
    rate: number;
    target: number;
    extra: number;
    saving: number;
    /** what happens to a car that runs out: 'retire' ... */
    empty: string;
    /** how long a car must stand still before it refuels (ms) */
    pitHold: number;
    /** where the reference pace comes from: 'constant', 'track' or 'manual' */
    paceSource: string;
    paceTarget: number;
    legacyPace: boolean;
    [field: string]: unknown;
  }
  /** the penalty points and what they cost (engine.ts P: these defaults, then cfg.penalty) */
  interface PenaltySettings {
    on: boolean;
    mode: string;
    every: number;
    seconds: number;
    ruleMode: string;
    steps: number[][];
    rules: { from: number; time: number; laps: number; pit: number }[] | null;
    dq: number;
    dqUnserved: boolean;
    /** the penalties the Race Director can give */
    types: PenaltyType[];
    fuelPoints: number;
    [field: string]: unknown;
  }
  /** a penalty the Race Director can give (engine.ts assign) */
  interface PenaltyType {
    name: string;
    /** an old-style penalty (kind, seconds, cost ...) or a new one (points, effect, amount) */
    legacy: boolean;
    kind?: string;
    points?: number;
    seconds?: number;
    extra?: number;
    unserved?: number;
    /** 'drive': a 'slow' on a device that cannot slow a car while it drives (penaltyrules.ts penaltyOn) */
    effect?: 'time' | 'laps' | 'pit' | 'slow' | 'drive' | 'none';
    amount?: number;
    /** (O7) effect 'slow': the share of the top speed the car is held at, for `amount` laps (oXigen) */
    pct?: number;
    cost?: number;
    length?: number;
  }
  /** the yellow flag (engine.ts Y): the target lap time (ms; 0 = none) and the penalty points for a fast lap under it */
  interface YellowSettings {
    target: number;
    points: number;
    [field: string]: unknown;
  }
  /** Balance of Power (bop.ts clean) */
  interface BopSettings {
    mode: string;
    who: string;
    grade: string;
    percent: number;
    scale: string;
    full: number;
    measure: string;
    window: number;
    minLaps: number;
    apply: number;
    remove: number;
    use: boolean;
    rate: boolean;
    tank: boolean;
    /** (SlotForge Grid, oXigen speed effects O1) through the fuel, the top speed or both; the room for helped cars and the most a car is hindered (%) */
    via: string;
    room: number;
    maxHinder: number;
  }
  /** the Damage System (damage.ts clean) */
  interface DamageSettings {
    on: boolean;
    stop: string;
    /** cleaned: urgent from the record's urgency, ms from its seconds */
    levels: {
      name: string;
      from: number;
      seconds: number;
      urgent: boolean;
      within: number;
      action: string;
      ms: number;
      /** (race systems DP4) the top speed and the brake (%) at this level; null: the race setup's damage step */
      speed?: number | null;
      brake?: number | null;
    }[];
    incidents: { name: string; points: number }[];
    deslotPoints: number;
    deslotMs: number;
    latePoints: number;
    earlyPoints: number;
    /** (race systems DP2) a deslot graded by its time off the slot, or flat (deslotPoints) */
    deslot: { mode: 'graded' | 'flat'; short: number; mid: number; long: number; shortMs: number; longMs: number };
    /** (DP3) the damage points of the car picked on a contact card */
    contactPoints: number;
    failures?: FailureSettings;
  }
  /** (race systems DP4) what a car at a damage level carries (damage.ts capOf) */
  interface DamageCap {
    level: number;
    name: string;
    speed: number | null;
    brake: number | null;
    /** Carrera: the J0 steps below the car's programmed speed level */
    steps: number | null;
  }
  /** (race systems DP6–DP11) the penalty rules of a race (penaltyrules.ts options → engine cfg.pr) */
  interface PenaltyRules {
    device: string;
    /** the deslot limit and the repeat offender (a penalty system's part "Deslots"); null without a penalty system */
    deslots: {
      free: number;
      points: number;
      repeat: { count: number; laps: number; act: 'slow' | 'drive' | 'points'; pct: number; for: number };
    } | null;
    /** a drive-through: served by a pass of the pit lane within laps; not served, a stop-go of stopgo seconds */
    dt: { laps: number; stopgo: number };
    /** a jump start: what it costs ('none', 'time', 'drive', 'points'), the seconds of 'time', the trigger (%) that is a move (oXigen) */
    jump: { rule: 'none' | 'time' | 'drive' | 'points'; secs: number; pct: number };
    /** a place gained at the line under yellow: nothing, points, or give it back by the next crossing */
    yellow: { rule: 'none' | 'points' | 'back'; points: number };
    /** the device holds a car in the pit lane for its work (DeviceRaceFacts.stopCar) */
    hold: boolean;
    /** a stop counts from the moment the car stands ('seen') or from its pit entry */
    stand: 'seen' | 'entry';
    /** a car can be slowed while it drives; else a slow-down is a drive-through */
    slowCar: boolean;
    /** the device limits the pit-lane speed of one car (a drive-through) */
    pitLimit: boolean;
    /** a place gained under yellow waits for the passed car's next sector or crossing */
    waits: boolean;
    /** oXigen: the pit-lane speed of a car with a drive-through to serve (%) */
    pitPct: number;
  }
  /** Car Failures (failures.ts clean) */
  interface FailureSettings {
    on: true;
    from: number;
    to: number;
    max: number;
    list: FailRule[];
  }
  /** a failure that can happen to a car (failures.ts) */
  interface FailRule {
    name: string;
    level?: string;
    levelFound?: boolean;
    rulesKept?: boolean;
    chance: number;
    seconds: number;
    ms?: number;
    urgent?: boolean;
    within?: number;
    action?: string;
    rules?: unknown;
  }
  /** the Weather System (weather.ts clean) */
  interface WeatherSettings {
    unit: string;
    start: { mode: string; at: number; from: number; to: number };
    rain: { mode: string; for: number; min: number; max: number };
    cloudy: number;
    clearing: number;
    same: boolean;
    cloudyTyre: string;
    clearingTyre: string;
    react: number;
    wetPoints: number;
    dryPoints: number;
    repeat: 'once' | 'every';
    hinder: boolean;
    levers: { use: boolean; rate: boolean; tank: boolean };
    /** the hindrance table: per weather state, per tyre class (%) */
    table: Record<string, Record<string, number>>;
    cond: { units: string; [item: string]: unknown };
    seed: number;
  }
  /** the Tyre Wear System (tyrewear.ts clean) */
  interface TyreWearSettings {
    on: boolean;
    unit: string;
    disp: string;
    /** the length of every lane (m) */
    laneLen: number[];
    practice: boolean;
    qualifying: boolean;
    /** per tyre code: its wear and grip curve */
    tyres: Record<string, { wear: number; bonus: number; cliff: number; hind: number; name?: string; icon?: string; cls?: string }>;
    /** per weather state, per tyre class */
    mult: Record<string, Record<string, number>>;
    temperature: TyreTemperatureSettings | null;
    sets: { mode: string; n: Record<string, number> };
    effect: boolean;
    levers: { use: boolean; rate: boolean; tank: boolean };
    zero: string;
    zeroPoints: number;
    changeMs: number;
    stop: string;
    pace: { on: boolean; response: { combine: string; [field: string]: unknown } };
    warn: number;
    crit: number;
    /** the life levels (%) at which a car is called */
    calls: number[];
    mand: { stops: number; two: boolean; penalty: string; seconds: number; points: number } | null;
  }
  /** tyre temperature (tyretemperature.ts clean) */
  interface TyreTemperatureSettings {
    ambientSource: string;
    /** the ambient temperature per weather state */
    ambient: Record<string, number>;
    tyres: Record<string, { start: number; low: number; high: number; warm: number; cool: number; coldWear: number; hotWear: number }>;
  }
  /** Push and Save (pushsave.ts clean) */
  interface PushSaveSettings {
    mode: string;
    pacePolicy?: { window: number; minimum: number };
    /** how the pace is measured */
    benchmark: string;
    trackTarget: number;
    normal: number;
    pushAt: number;
    saveAt: number;
    from: number;
    slow: number;
    yellowSave: boolean;
    tyres: { on: boolean; extra: number; save: number };
    fuel: { on: boolean; extra: number; save: number };
  }
  /** the Safety Car (safetycar.ts clean) */
  interface SafetyCarSettings {
    target: number;
    points: number;
    pit: number;
    rnd?: {
      chance: number;
      mode?: string;
      min: number;
      max: number;
      more: number;
      lenMin: number;
      lenMax: number;
      end?: string;
      from: number;
      to: number;
      gap: number;
      free: number;
      warn: number;
      pitExit?: boolean;
      note?: string;
    };
  }
  /** Endurance (endurance.ts clean) */
  interface EnduranceSettings {
    on: boolean;
    unit: string;
    mode: string;
    every: number;
    /** the moments a swap is due */
    moments: number[];
    stintMin: number;
    stintMax: number;
    totalMin: number;
    totalMax: number;
    warn: number;
    where?: string;
    disp?: string;
    confirm: string;
    seconds: number;
    next: string;
    grace: number;
    penalty: number;
    repeat: number;
    late: string;
    early: string;
    minPenalty: number;
  }
  /** Pit control (pithold.ts clean) */
  interface PitControlSettings {
    mode: string;
    seconds: number;
    work: string;
  }
  /** Resources (resources.ts clean) */
  interface ResourceSettings {
    id?: string;
    name: string;
    owner: string;
    scope: string;
    tyresOn: boolean;
    tyres: { [code: string]: number };
    repairsOn: boolean;
    repairs: number;
    componentsOn: boolean;
    components: number;
  }
  /** a Distance Race: per lane, its length and the laps it drives (engine.ts DS) */
  interface DistanceSettings {
    lanes: { length: number | string; laps?: number | string }[];
    max?: number | string;
    [field: string]: unknown;
  }
}
