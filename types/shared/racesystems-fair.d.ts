// Race systems rework, flags and Safety Car (FS1-FS5) and fair racing (BC1-BC10, rookie protection, Service Stop): the fields these systems add
// to the cars, the race and the settings (docs/previews/race-systems-flags-safetycar.html, race-systems-bop-classes-endurance.html). Declaration
// merging: the interfaces of race.d.ts and systems.d.ts get these fields on top of their own.
declare namespace SF {
  /** (Service Stop, pithold.ts) a hold that keeps a car standing in the pit lane, under its owner's key (car.holds) */
  interface CarHold {
    /** when it began (the race page's clock, ms) */
    at: number;
    /** when it ends by itself (PitHold.expire); absent: when its owner frees it */
    until?: number;
    /** a few words for the screens */
    why?: string;
  }
  /** (BC3, rookie.ts) a protected driver's speed now: the cap (%), and what moved it */
  interface RookieState {
    /** the driver it belongs to (a swap starts a new one) */
    d: string;
    /** the top speed now (%) */
    pct: number;
    /** the clean laps and the deslots it counted */
    clean: number;
    deslots: number;
    /** the last lap (0-based) it has looked at */
    lap: number;
    /** the minimum speed it has (%), so the car never stalls */
    min?: number;
  }
  /** (BC4, multiclass.ts) the caps of a car's class: top speed, brake and pit-lane speed (%), and the Carrera speed value (0-15) */
  interface ClassCap {
    name: string;
    speed: number;
    brake: number;
    pit: number;
    cu?: number;
  }
  interface Car {
    /** (Service Stop) the holds that keep the car standing, by owner (PitHold.hold) */
    holds?: Record<string, CarHold>;
    /** (BC3) a protected (Kid or Rookie) driver's earned speed */
    rook?: RookieState | null;
    /** (BC4) the caps of the car's class */
    classCap?: ClassCap | null;
    /** (FS1) the car's place at its last crossing under the Safety Car, and the cars it must give a place back to */
    scPos?: number;
    scOwe?: number[];
    /** (FS1) the cars that passed this one under the Safety Car: it takes its place back from them for free */
    scBy?: number[];
    /** (FS3) the deslot (its start) that already brought the Safety Car by being long */
    scAutoAt?: number;
    /** (BC10) the time at full throttle on the engine fitted now (ms), and the engine is used up */
    engMs?: number;
    engWorn?: boolean;
    /** (BC8) the mean trigger of the driver's clean laps (%), the newest last, for the driver's own median */
    psTrig?: number[];
  }
  interface Race {
    /** (FS3) the yellow that is up is a plain yellow, not the Safety Car (an automatic call, or "Only a yellow") */
    scPlain?: boolean;
    /** (FS4) "Safety Car in this lap": green when the leader next crosses the line */
    scEnding?: boolean;
    /** (Scalextric Pro) a real pace car goes in, and the green flag that waits for it to stop (safetycar.ts scPaceCarOut) */
    scPaceCar?: boolean;
    scWaits?: boolean;
    scPaceCarOut?(on: boolean, t: number, leads?: boolean): boolean;
    /** (Scalextric Pro) a real pace car leads the field, and goes in before the green */
    scPaceLeads?: boolean;
    scInThisLap?(t: number): boolean;
    /** (FS3, "A call card only") a Safety Car the race suggests: the cars and why */
    scSuggest?: { cars: number[]; why: string; t: number } | null;
    /** (FS3) why the Safety Car that is out came by itself (null: the Race Director sent it) */
    scWhy?: { cars: number[]; why: string } | null;
    /** (review FS4) when the Safety Car that is out came out (race clock): a lap that began before it is not judged */
    scAt?: number | null;
    /** (race systems) an attached system acts on a moment of the race (engine.ts hooks) */
    hook(kind: string, fn: (...a: any[]) => void): void; // any: each kind of moment passes its own values
    /** (FS3, FS4) the Safety Car system raises or lifts the yellow itself; the Safety Car's line in the log now */
    scFlag(up: boolean, t: number, by: string): boolean;
    scEdgeNow(t: number): void;
    /** (safetycar.ts attach, a race with a Safety Car system) Race Control's Safety Car buttons and what the screens show */
    scDown?(t: number): boolean;
    scUp?(t: number): boolean;
    scDismiss?(t: number): boolean;
    scInThisLap?(t: number): boolean;
    scState?(): SafetyCarView;
    /** (pushsave.ts attach, BC9/BC10) a push-to-pass: its costs; false when the car has no push charge left */
    pushCharge?(i: number, t: number): boolean;
    /** (rookie.ts attach, BC3) a car's rookie protection: its speed and the factors the Damage System reads */
    rookieOf?(i: number): RookieView | null;
  }
  /** (FS1-FS5) what the screens show of the Safety Car (R.scState) */
  interface SafetyCarView {
    out: boolean;
    plain: boolean;
    ending: boolean;
    /** (Scalextric Pro) a real pace car is on its way in: green waits until it has stopped */
    paceCar?: boolean;
    auto: { cars: number[]; why: string } | null;
    suggest: { cars: number[]; why: string; t: number } | null;
    pace: number;
    lanes: 'locked' | 'free';
    overtake: 'nothing' | 'points' | 'giveback';
    passPoints: number;
    pit: number;
    device: string;
    cuMode: 'vsc' | 'pace';
    target: number;
  }
  /** (BC3) a protected driver as the screens and the Damage System read it */
  interface RookieView {
    protected: boolean;
    pct: number;
    from: number;
    to: number;
    min: number;
    /** the Damage System's deslot points are multiplied by this; this many more deslots are free */
    deslotPoints: number;
    freeDeslots: number;
  }
  interface SafetyCarSettings {
    /** (FS1) the pace every car is held at (oXigen pace speed, %) */
    pace?: number;
    /** (FS1) lane changes under the Safety Car */
    lanes?: 'locked' | 'free';
    /** (FS1) a car that gains a place at the line: nothing, penalty points, or it must give the place back */
    overtake?: 'nothing' | 'points' | 'giveback';
    passPoints?: number;
    /** (FS5) Carrera: the virtual Safety Car by the speed word (J0), or the PACE CAR key */
    cuMode?: 'vsc' | 'pace';
  }
  interface PushSaveSettings {
    /** (BC8) effort read from the trigger (oXigen) or the lap time */
    effort?: 'trigger' | 'lap';
    trigPush?: number;
    trigSave?: number;
    /** (BC9) what one push-to-pass costs: fuel, tyre life (%) */
    pushFuel?: number;
    pushTyre?: number;
  }
  interface TimingEngine {
    /** (FS3, FS4) the yellow is a plain yellow; "Safety Car in this lap" (liveshare.ts sends both) */
    scPlain?: boolean;
    scEnding?: boolean;
  }
  interface DeviceRaceContext {
    /** (BC9, BC10) a push-to-pass of car i: its costs and a push charge (engine R.pushCharge); false: no push */
    pushCharge?(i: number): boolean;
  }
  interface PushSaveLapFacts {
    /** (BC8) the lap's mean trigger (%), and the driver's own median of it (null: none yet) */
    trig?: number | null;
    trigRef?: number | null;
    /** (review FS9) the lap had a deslot, or the incident ledger does not call it clean: it wears as usual */
    deslot?: boolean;
  }
  interface ResourceSettings {
    /** (BC10) engine life at full throttle (minutes a component) */
    engineOn?: boolean;
    engineMinutes?: number;
    /** (BC10) a repair credit per deslot over the free deslots */
    deslotOn?: boolean;
    deslotFree?: number;
    /** (BC10) push-to-pass charges for the event */
    pushOn?: boolean;
    pushes?: number;
  }
}
