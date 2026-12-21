// The race systems rework of the weather, the tyres, the fuel and the failures (docs/previews/race-systems-weather-tyres.html WT1–WT6,
// race-systems-fuel-failures.html FF1–FF7): what it adds to the car, the race and the settings (renderer/weathergrip.ts, tyredrive.ts,
// fueldrive.ts, failureacts.ts). Merged into the interfaces of race.d.ts and systems.d.ts.
declare namespace SF {
  /** (FF1) the fuel of the lap being driven, added up from the trigger samples: their last time, the rate × time, the time they cover (ms) */
  interface FuelDrive {
    at: number;
    s: number;
    ms: number;
    /** (a device that reports a crossing late) the last seconds added: from, to, rate; what came after the crossing goes to the next lap */
    tail?: [number, number, number][];
  }
  /** (WT4, WT5) what wears a tyre and what a worn set does to the brake (tyrewear.ts cleanDrive) */
  interface TyreDriveSettings {
    car: boolean;
    low: number;
    high: number;
    lane: number;
    deslot: number;
    brake: string;
  }
  interface Car {
    /** (WT1) the weather's share of the top speed (signed %, negative: slower; car control reads it) and the brake of the car's tyre in this
     * weather (%); c.wx stays the fuel handicap */
    wxs?: number;
    wxBrake?: number;
    /** (WT2) the part of a damage point a wet deslot left over */
    wxRest?: number;
    /** (WT5) the brake of the worn set (%), and (WT6) a cold out-lap on a fresh set */
    twBrake?: number;
    twOut?: boolean;
    /** (WT4) where the wear of the last lap came from */
    twWhy?: { base: number; trigger: number | null; lanes: number; deslots: number; extra: number; wear: number } | null;
    /** (FF1) the fuel of the lap being driven, from the trigger */
    fd?: FuelDrive;
    /** (FF7) a failure strikes next lap: its index in the list and the lap it was announced on */
    failWarn?: { k: number; lap: number } | null;
    /** (FF6) the failures (indexes in the list) the car had in this race */
    flHad?: number[];
  }
  interface CarFailure {
    /** (FF5) what the failure does, its number, and whether a car it retires limps to the pit lane or stops where it is */
    does?: string;
    pct?: number;
    retire?: string;
  }
  interface PitStop {
    /** (FF3) when the refuelling was ended early (the round button, or the Race Director) */
    fuelEnd?: number;
  }
  interface FailureSettings {
    /** (FF6, FF7, FF5) the chance ('abuse' or 'fixed'), its numbers, the warning lap, and how a retiring car leaves ('limp' or 'stop') */
    chance: string;
    engineX: number;
    punctureAdd: number;
    warn: boolean;
    retire: string;
  }
  interface FailRule {
    /** (FF5) what the failure does ('cap', 'fade', 'brake', 'limp', 'flat') and its number (%) */
    does?: string;
    pct?: number;
  }
  interface WeatherSettings {
    /** (WT1) the grip table: per weather state, per tyre class, the top speed and the brake (%) */
    grip?: { speed: Record<string, Record<string, number>>; brake: Record<string, Record<string, number>> };
    /** (WT1) Hinder through: 'auto', 'speed', 'fuel' or 'both' */
    via?: string;
    /** (WT2) wet tolerance */
    wetTol?: { on: boolean; points: number; free: number };
    /** (WT3) 'steps' (the track dries in steps over Clearing) or 'once' */
    dry?: string;
  }
  interface TyreWearSettings {
    drive?: TyreDriveSettings;
  }
  /** (WT4, WT5) a tyre row of the screens (TyreWear.view): the brake of the set (%) and where the wear of the last lap came from */
  interface TyreWearViewRow {
    brake?: number;
    whyText?: string;
  }
  interface TyreRow {
    brake?: number;
    whyText?: string;
  }
  interface Race {
    /** (WT3) how far the track has dried during Clearing (0–1; null: not drying in steps) */
    wxDry?: number | null;
    /** (WT2) the wet factors every race system reads: damage points and the free deslot limit */
    wetFactors?(): { on: boolean; points: number; free: number };
    /** (race systems) the factors of a deslot of car i: its damage points (wet × rookie), the free limit (× wet, + rookie) */
    deslotRules?(i: number): { points: number; freeX: number; freePlus: number };
    /** (FF3) the refuelling of car i ends now (the round button, or the Race Director) */
    refuelEnd?(i: number, t: number, by?: string): boolean;
    /** (FF3) is the refuelling held in this race now (oXigen, the fuel system on, no Service Stop) */
    refuelHeld?(): boolean;
  }
}
