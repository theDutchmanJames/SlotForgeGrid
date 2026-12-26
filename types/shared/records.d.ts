// Made by tools/types-from-schema.cts from schema.js: do not change it by hand (run node tools/types-from-schema.cts after a change of schema.js).
// The records of the database, as they are stored (docs/typescript-plan.md, phase 1). Global types: SF.Slotcar, SF.Driver, ...
declare namespace SF {
  /** a number, or the text of one as a form kept it; empty when it is not set */
  type Num = number | string;
  /** what every record has */
  interface RecordBase {
    id: string;
    /** fields that schema.js does not list (statistics, looks, data of a later version): read them with a check */
    [extra: string]: unknown;
  }

  /** Track (tracks) */
  interface Track extends RecordBase {
    /** Name */
    name?: string;
    /** Number of lanes */
    lanes?: Num;
    /** Cars that race at once */
    cars?: Num;
    /** Scale */
    scale?: string;
    /** Track Surface */
    surface?: string;
    /** Track length (metres) */
    length?: Num;
    /** Number of sectors */
    sectors?: Num;
    /** Names of the sectors (optional) */
    sectorNames?: string;
    /** Fuel reference lap time */
    targetLap?: Num;
    /** Minimum lap time (seconds) */
    minLap?: Num;
    /** Maximum lap time (seconds) */
    maxLap?: Num;
    /** Distance from the line to the second sensor (centimetres) */
    trapCm?: Num;
    /** Deslot time (seconds) */
    deslotTime?: Num;
    /** Laps in the pit lane (oXigen) */
    oxPitLaps?: "entry" | "exit" | "none";
    /** Picture */
    picture?: string;
    /** Notes */
    notes?: string;
  }

  /** Slot car (slotcars) */
  interface Slotcar extends RecordBase {
    /** Race Class */
    raceClass?: string;
    /** Brand */
    brand?: string;
    /** Manufacturer */
    manufacturer?: string;
    /** Model */
    model?: string;
    /** Race number */
    number?: string;
    /** Body colour */
    colour?: string;
    /** Can it race? */
    availability?: "" | "Kept for one driver" | "Out for repair";
    /** Scale */
    scale?: string;
    /** Motor */
    motor?: string;
    /** Tyres */
    tyres?: string;
    /** Tyre choice (for the Weather System) */
    tyreCompound?: "H" | "M" | "S" | "SS" | "US" | "HS" | "SH" | "INT" | "W";
    /** Damage factor (for the Damage System) */
    damageFactor?: Num;
    /** Failure factor (for Car Failures) */
    failureFactor?: Num;
    /** Gearing */
    gearing?: string;
    /** Weight */
    weight?: string;
    /** Carrera speed (programmed, 0-15) */
    carreraSpeed?: Num;
    /** Carrera brake (programmed, 0-15) */
    carreraBrake?: Num;
    /** Carrera tank (programmed, 0-15) */
    carreraTank?: Num;
    /** Carrera programmed */
    carreraProgrammed?: string;
    /** Main picture */
    picture?: string;
    /** More pictures (chassis, parts list…) */
    extraPictures?: unknown[];
    /** Service Interval */
    serviceInterval?: Num;
    /** Laps Driven */
    lapsDriven?: Num;
    /** Laps Since Last Interval */
    lapsSinceService?: Num;
    /** Last Serviced */
    serviceDate?: string;
    /** Services Done */
    servicesDone?: Num;
  }

  /** Driver (drivers) */
  interface Driver extends RecordBase {
    /** Name */
    name?: string;
    /** Nickname */
    nickname?: string;
    /** Callsign */
    callsign?: string;
    /** Colour */
    color?: string;
    /** Still racing? */
    retired?: "" | "retired";
    /** Driver type */
    driverType?: "human" | "virtual";
    /** Default racing class (physical racing) */
    raceClass?: string;
    /** Level (oXigen) */
    level?: "" | "kid" | "rookie" | "club" | "pro";
    /** Controller ID (oXigen) */
    oxigenId?: "" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "11" | "12" | "13" | "14" | "15" | "16" | "17" | "18" | "19" | "20" | "21" | "22" | "23" | "24" | "25" | "26" | "27" | "28" | "29" | "30" | "31" | "32" | "33" | "34" | "35" | "36" | "37" | "38" | "39";
    /** Address (Carrera) */
    carreraId?: "" | "1" | "2" | "3" | "4" | "5" | "6";
    /** Car ID (Scalextric Pro) */
    arcproId?: "" | "1" | "2" | "3" | "4" | "5" | "6";
    /** Throttle curve (Scalextric Pro) */
    arcCurve?: "straight" | "gentle" | "soft" | "direct";
    /** Virtual Rival System */
    virtualRivalSystem?: string;
    /** Date of birth */
    dateOfBirth?: string;
    /** Country flag */
    flag?: string;
    /** Avatar */
    avatar?: string;
  }

  /** Team (teams) */
  interface Team extends RecordBase {
    /** Default racing class */
    raceClass?: string;
    /** Team name */
    name?: string;
    /** Drivers of the team */
    drivers?: string[];
    /** Team picture */
    picture?: string;
  }

  /** Race setup (racesetups) */
  interface RaceSetup extends RecordBase {
    /** Name */
    name?: string;
    /** Minutes of each round */
    shootRounds?: string;
    /** Break between rounds (seconds) */
    shootBreak?: Num;
    /** The start lights begin by themselves when the break is over */
    shootBreakAuto?: "no" | "yes";
    /** Session type */
    sessionType?: "practice" | "qualifying" | "shootout" | "race" | "heats" | "endurance" | "tokens" | "solo" | "timed";
    /** Track */
    track?: string;
    /** Time Token profile */
    tokenSystem?: string;
    /** The heats are raced by */
    participants?: "drivers" | "teams";
    /** The cars */
    heatCars?: "driver" | "lanes";
    /** Which driver of a team drives a heat */
    teamDriver?: "order" | "random" | "chosen";
    /** How the heats are planned */
    heatPlan?: "manual" | "perdriver" | "roundrobin";
    /** Number of heats */
    heats?: Num;
    /** Heats per driver */
    heatsEach?: Num;
    /** Give everyone the same number of heats */
    heatEven?: "no" | "yes" | true | false;
    /** Who races together */
    heatSeeding?: "random" | "mixed" | "speed";
    /** Break between heats (seconds) */
    breakSeconds?: Num;
    /** The start lights begin by themselves when the break is over */
    breakAuto?: "no" | "yes" | true | false;
    /** The practice is over */
    practiceBy?: "none" | "time";
    /** The race is over after */
    raceBy?: "laps" | "time" | "distance";
    /** The race is over after */
    enduranceBy?: "time" | "laps" | "distance" | "heats";
    /** Each heat is over after */
    heatBy?: "laps" | "time" | "distance";
    /** Number of laps */
    laps?: Num;
    /** Distance of the race (metres) */
    distance?: Num;
    /** A distance that is not a whole number of laps */
    distanceRound?: "up" | "nearest";
    /** The race may take at most (minutes, 0 = no limit) */
    distanceMax?: Num;
    /** Duration (minutes) */
    duration?: Num;
    /** Cars are compared by */
    compareBy?: "laps" | "distance";
    /** The race ends */
    endRule?: "all" | "lap" | "leader";
    /** Practice before the race (minutes) */
    evPractice?: Num;
    /** Qualifying before the race (minutes) */
    evQualifying?: Num;
    /** A car that joins during a race */
    cuJoin?: "races" | "after" | "timed";
    /** The overall winner is */
    resultBy?: "laps" | "points" | "time";
    /** The overall winner is */
    resultByTime?: "lapstime" | "laps" | "points";
    /** A heat that is not finished */
    unfinished?: "below" | "estimate";
    /** Points per position */
    points?: string;
    /** Bonus points for the fastest lap of a heat */
    fastestBonus?: Num;
    /** How the heats are added up */
    countBy?: "total" | "average" | "best";
    /** Heats that count */
    bestHeats?: Num;
    /** Drop the worst heat */
    dropWorst?: "no" | "yes" | true | false;
    /** A tie is decided by */
    tieBreak?: "default" | "bestlap" | "wins" | "time";
    /** Finals after the heats */
    finals?: "none" | "a" | "ab";
    /** What the finals decide */
    finalMode?: "places" | "added";
    /** Laps in a final (0 = as many as a heat) */
    finalLaps?: Num;
    /** Duration of a final in minutes (0 = as long as a heat) */
    finalDuration?: Num;
    /** Distance of a final (metres, 0 = the same as a heat) */
    finalDistance?: Num;
    /** The swaps are counted in */
    swapUnit?: "minutes" | "laps" | "distance";
    /** A swap by distance is due */
    swapWhere?: "line" | "anywhere";
    /** A swap is needed */
    swapMode?: "every" | "moments" | "free";
    /** A swap is needed every (minutes or laps) */
    swapEvery?: Num;
    /** A swap is needed every (metres) */
    swapEveryDist?: Num;
    /** A swap is needed at these moments of the race */
    swapMoments?: string;
    /** A swap is needed at these distances of the race (metres) */
    swapMomentsDist?: string;
    /** Shortest time at the wheel (minutes or laps, 0 = no limit) */
    stintMin?: Num;
    /** Shortest distance at the wheel (metres, 0 = no limit) */
    stintMinDist?: Num;
    /** Longest time at the wheel (minutes or laps, 0 = no limit) */
    stintMax?: Num;
    /** Longest distance at the wheel (metres, 0 = no limit) */
    stintMaxDist?: Num;
    /** Least a driver has to drive in the whole race (minutes or laps, 0 = no limit) */
    totalMin?: Num;
    /** Least a driver has to drive in the whole race (metres, 0 = no limit) */
    totalMinDist?: Num;
    /** Most a driver may drive in the whole race (minutes or laps, 0 = no limit) */
    totalMax?: Num;
    /** Most a driver may drive in the whole race (metres, 0 = no limit) */
    totalMaxDist?: Num;
    /** Warn this long before a swap is due (minutes or laps, 0 = no warning) */
    swapWarn?: Num;
    /** Warn this far before a swap is due (metres, 0 = no warning) */
    swapWarnDist?: Num;
    /** The swap is made when */
    swapConfirm?: "both" | "sensor" | "button";
    /** The car has to stand in the pit lane this long to swap (seconds) */
    swapSeconds?: Num;
    /** The driver who steps in is */
    swapNext?: "order" | "chosen" | "random";
    /** Seconds to make the swap once it is due */
    swapGrace?: Num;
    /** While a swap is not made */
    swapLate?: "count" | "stop";
    /** Penalty points for a swap that is not made in time (0 = none) */
    swapPenalty?: Num;
    /** Give the penalty again every (seconds, 0 = once) */
    swapRepeat?: Num;
    /** A swap before the shortest stint is over */
    swapEarly?: "allow" | "penalty";
    /** Penalty points for every driver who drove less than the least (0 = none) */
    minPenalty?: Num;
    /** Out after at least (seconds) */
    lightsMin?: Num;
    /** Out after at most (seconds) */
    lightsMax?: Num;
    /** The Control Unit runs its own lights */
    cuLightsNote?: unknown;
    /** Time added per car after a red flag (seconds) */
    redFlagSeconds?: Num;
    /** After a red flag */
    restartAfterRed?: "resume" | "countdown";
    /** After a yellow or red flag: seconds back to full speed */
    oxSoftRestart?: Num;
    /** The first lap */
    firstLap?: "skip" | "count";
    /** Red on a Carrera track */
    cuRedNote?: unknown;
    /** Under red the Control Unit */
    cuRed?: "pace" | "hold" | "start";
    /** Resume from the START hold */
    cuResume?: "esc" | "start";
    /** A car must be in the pit lane this long to start a pit stop (seconds) */
    pitHold?: Num;
    /** A driver calls by */
    arcCallWith?: "double" | "none";
    /** When a driver presses the call button */
    trackCallAction?: "yellowred" | "yellow" | "red" | "power" | "none";
    /** Yellow then Red — second-press window (seconds) */
    trackcallWindow?: Num;
    /** Name the car that called */
    trackCallName?: "on" | "off";
    /** Under yellow the cars */
    trackCallYellowPower?: "on" | "off";
    /** Pace speed under yellow (%) */
    oxYellowPace?: Num;
    /** Under red the cars */
    oxRedNote?: unknown;
    /** The race starts */
    oxStart?: "green" | "yellow";
    /** Lane changes under yellow */
    oxLanes?: "free" | "locked";
    /** A car that moves before green gets */
    oxJumpRule?: "none" | "time" | "drive" | "points";
    /** Trigger counted as a move (%) */
    oxJumpPct?: Num;
    /** Time added for a jump start (seconds) */
    oxJumpSecs?: Num;
    /** Under yellow, a car that gains a place at the line gets */
    yellowPass?: "none" | "points" | "back";
    /** Penalty points for a place gained under yellow */
    yellowPassPoints?: Num;
    /** Lane-change buttons while racing */
    oxLaneButtons?: "on" | "off";
    /** A car off the track calls after (ms) */
    oxAutoCall?: Num;
    /** The automatic call brings */
    oxAutoAct?: "yellow" | "red";
    /** The Safety Car comes by itself */
    scAuto?: "off" | "on";
    /** A car off for (s): Safety Car */
    scAutoOff?: Num;
    /** Cars off together: Safety Car */
    scAutoCars?: Num;
    /** Within (s) */
    scAutoWithin?: Num;
    /** Then */
    scAutoThen?: "flag" | "card";
    /** A driver calls with */
    oxCallWith?: "round" | "lanes" | "either";
    /** Who can call */
    oxCallFrom?: "any" | "off";
    /** A yellow call ends when */
    oxCallEnds?: "director" | "caller" | "any";
    /** A red flag ends when */
    oxRedEnds?: "director" | "caller" | "any";
    /** Flags on a Carrera track */
    cuFlagsNote?: unknown;
    /** START pressed on the Control Unit during a race */
    cuStartKey?: "say" | "pause" | "red";
    /** A jump start on a Carrera track */
    cuJumpRule?: "none" | "time" | "drive" | "points";
    /** Time added for a jump start (seconds) */
    cuJumpSecs?: Num;
    /** A push starts when */
    oxP2p?: "off" | "gap" | "button";
    /** The driver gets */
    oxP2pGets?: "count" | "kers";
    /** Without KERS a car runs at (%) */
    oxKersField?: Num;
    /** KERS gives full power for (seconds) */
    oxKersPush?: Num;
    /** It charges */
    oxKersHow?: "drive" | "lift";
    /** Empty to full in (seconds) */
    oxKersCharge?: Num;
    /** The race starts with KERS */
    oxKersStart?: "empty" | "full";
    /** The field runs at (%) */
    oxP2pField?: Num;
    /** Within (seconds) of the car ahead */
    oxP2pGap?: Num;
    /** A push gives (seconds) */
    oxP2pPush?: Num;
    /** Pushes per race */
    oxP2pCount?: Num;
    /** Not in the last (laps) */
    oxP2pNotLast?: Num;
    /** Fuel System */
    fuelRules?: string;
    /** Fuel on a Carrera track */
    cuFuelNote?: unknown;
    /** Penalty System */
    penaltySystem?: string;
    /** Damage System */
    damageSystem?: string;
    /** Safety Car System */
    safetyCar?: string;
    /** Tyre Wear System */
    tyreWear?: string;
    /** Weather System */
    weather?: string;
    /** Resource System */
    resourceSystem?: string;
    /** Multi-Class System */
    multiClass?: string;
    /** Push & Save System */
    pushSave?: string;
    /** Balance of Power */
    bop?: "off" | "on";
    /** Balance of Power profile */
    bopSystem?: string;
    /** Rookie protection */
    rookie?: "off" | "on";
    /** A rookie's speed */
    rookieMode?: "fixed" | "earn";
    /** Starts at (%) */
    rookieStart?: Num;
    /** Up to (%) */
    rookieMax?: Num;
    /** Per clean lap (+%) */
    rookieUp?: Num;
    /** Per deslot (−%) */
    rookieDown?: Num;
    /** Deslot damage points × */
    rookieDeslot?: Num;
    /** More free deslots */
    rookieFree?: Num;
    /** Minimum speed (%) */
    rookieMin?: Num;
    /** Turn selected systems on or off */
    disabledSystems?: string;
    /** Plugin race rules */
    rulePlugin?: "";
    /** Service Stop */
    serviceStop?: "off" | "on";
    /** End pit stop */
    pitHoldMode?: "auto" | "manual";
    /** Fuel, tyres and repairs */
    pitServiceWork?: "systems" | "overlap" | "add";
    /** Fixed service time (seconds) */
    pitHoldSeconds?: Num;
    /** Limit the speed in the pit lane */
    oxPitLimit?: "off" | "on";
    /** Speed in the pit lane (%) */
    oxPitSpeed?: Num;
    /** Tyre changes every car must make (0 = none) */
    tyreChanges?: Num;
    /** Warn when a car is not counted */
    missCars?: "auto" | "seconds" | "off";
    /** Seconds without a lap */
    missSeconds?: Num;
    /** The pit lane leaves the track on the */
    oxPitSide?: "down" | "up";
    /** A car sent to the pit lane drives at (%) */
    oxSendSpeed?: Num;
    /** Past the pit entry, a car that was sent in */
    oxSendThen?: "stop" | "drive";
    /** It rolls on before it stops (seconds) */
    oxSendRoll?: Num;
    /** Bringing the cars in after the flag (%) */
    oxBringSpeed?: Num;
    /** Count the off-tracks on the race screen */
    offColumn?: "on" | "off";
    /** Race screen — Main */
    layout?: string;
    /** Race screen — Second Display */
    layout2?: string;
    /** Audio Set (announcements) */
    audioSet?: string;
    /** The race systems slow the cars */
    carControl?: "off" | "on";
    /** Hold cars that must stand (Carrera) */
    cuHold?: "off" | "on";
    /** Reprogram the speed during a race (Carrera) */
    cuSlow?: "off" | "on";
    /** Virtual Safety Car: all cars to level 4 (the yellow flag, instead of the pace car) */
    cuSlowVsc?: "off" | "on";
    /** A car that ran dry: level 3 until it refuels */
    cuSlowDry?: "off" | "on";
    /** A finished car: level 2 */
    cuSlowDone?: "off" | "on";
    /** Fuel weight: one level less on a full tank (the Control Unit's fuel) */
    cuSlowWeight?: "off" | "on";
    /** Rain: every car one level less while it is wet (back halfway through Clearing) */
    cuSlowRain?: "off" | "on";
    /** Worn tyres: one level less under 10 % tyre life */
    cuSlowTyres?: "off" | "on";
    /** A failure: one level less (two for an engine failure) */
    cuSlowFail?: "off" | "on";
    /** Pit-lane limiter (Carrera) */
    cuPitLimit?: "off" | "on";
    /** Pit-lane throttle (1-15) */
    cuPitSpeed?: Num;
    /** How long SlotForge drives from the pit entry (ms) */
    cuPitMs?: Num;
    /** Top speed with an empty tank (%) */
    ccEmpty?: Num;
    /** Top speed lost per damage level (%) */
    ccDamage?: Num;
    /** Top speed with a failure (%) */
    ccFailure?: Num;
    /** Balance of Power, weather and tyres slow the car */
    ccBop?: "off" | "on";
    /** Fuel weight: a full tank costs (%) */
    ccFuelWeight?: Num;
    /** Use the drivers' levels */
    ccLevels?: "off" | "on";
    /** Brakes (command 5) */
    ccBrakeNote?: unknown;
    /** Brakes with a brake failure (%) */
    ccBrakeFail?: Num;
    /** Brakes on a wet track (%) */
    ccBrakeWet?: Num;
    /** Brakes of every car (%) */
    ccBrakeAll?: Num;
    /** Fuel use follows the trigger */
    fuelThrottle?: "off" | "on";
    /** The trigger is counted */
    fuelCount?: "drive" | "lap";
    /** Hold a car while it refuels */
    refuelHold?: "off" | "on";
    /** Ghost car */
    ghost?: "off" | "beat" | "pacer" | "smart";
    /** Ghost lap time (seconds) */
    ghostLap?: Num;
    /** Smart ghost: its lap as a share of the best lap (%) */
    ghostPct?: Num;
    /** What drives the ghost */
    ghostCar?: "device" | "virtual";
    /** Scalextric Pro: car ID of the ghost car (1-6) */
    ghostArcId?: Num;
    /** Scalextric Pro: safe power of the ghost (1-63) */
    ghostArcSafe?: Num;
    /** oXigen: controller of the ghost car (1-39) */
    ghostId?: Num;
    /** oXigen: safe speed of the ghost (1-127) */
    ghostSafe?: Num;
    /** Carrera: the ghost car */
    ghostCu?: "cu" | "throttle";
    /** Ghost car speed now: level (as set on the Control Unit) */
    ghostLevel?: Num;
    /** Not sure */
    ghostLevelKnown?: "on" | "off";
    /** Advice for the ghost car */
    ghostAdvice?: unknown;
    /** Carrera host throttle: address of the ghost (1-6) */
    ghostSlot?: Num;
    /** Carrera host throttle: safe throttle (1-15) */
    ghostThrottle?: Num;
    /** Track Call Button */
    trackCallSummary?: unknown;
    /** Scalextric Pro: a pace car leads under the Safety Car */
    arcPace?: "off" | "on";
    /** Car ID of the pace car (1-6) */
    arcPaceId?: Num;
    /** Power of the pace car (1-63) */
    arcPacePower?: Num;
    /** When the Safety Car comes in, the pace car */
    arcPaceIn?: "stop" | "laps";
  }

  /** Fuel system (fuelrules) */
  interface FuelRule extends RecordBase {
    /** Name */
    name?: string;
    /** Tank capacity */
    tank?: Num;
    /** Fuel consumption */
    perLap?: Num;
    /** Refuel speed */
    rate?: Num;
    /** Fuel maths */
    fuelMath?: unknown;
    /** Legacy Push & Save reference */
    paceSource?: "constant" | "track" | "manual";
    /** Track */
    paceTrack?: string;
    /** Manual reference lap time */
    paceManual?: Num;
    /** When the fuel runs out */
    empty?: "retire" | "stop" | "warn";
    /** A short sound for every lap that does not count */
    voidSound?: "on" | "off";
  }

  /** Penalty system (penaltysystems) */
  interface PenaltySystem extends RecordBase {
    /** Name */
    name?: string;
    /** Point consequences */
    ruleMode?: "time" | "laps" | "pit" | "custom";
    /** Penalty ladder */
    rules?: unknown;
    /** Special penalties */
    types?: unknown;
    /** Free deslots per race */
    deslotFree?: Num;
    /** Then penalty points per deslot */
    deslotPenPoints?: Num;
    /** Repeat offender: deslots */
    repeatCount?: Num;
    /** Within (laps) */
    repeatLaps?: Num;
    /** A repeat offender gets */
    repeatAct?: "slow" | "drive" | "points";
    /** Slowed to (%) */
    repeatPct?: Num;
    /** For (laps) */
    repeatFor?: Num;
    /** A drive-through is served within (laps) */
    dtLaps?: Num;
    /** Not served: a stop-go of (seconds) */
    dtStopGo?: Num;
    /** Disqualify at a point limit */
    dqOn?: "off" | "on";
    /** Disqualify at this many points */
    dqPoints?: Num;
    /** Disqualify if a mandatory penalty stop is unserved at the finish */
    dqUnserved?: "off" | "on";
    /** Penalty points for every lap driven on an empty tank */
    fuelPoints?: Num;
  }

  /** Damage system (damagesystems) */
  interface DamageSystem extends RecordBase {
    /** Name */
    name?: string;
    /** Repair and the other work in the stop */
    stop?: "overlap" | "add";
    /** A deslot costs */
    deslotMode?: "graded" | "flat";
    /** Off the slot for a short time (an off) */
    deslotShort?: Num;
    /** Off between the two steps (a crash) */
    deslotMid?: Num;
    /** Off longer than the long step (a heavy crash) */
    deslotLong?: Num;
    /** Short step ends at (seconds) */
    deslotShortS?: Num;
    /** Long step starts at (seconds) */
    deslotLongS?: Num;
    /** Damage points for a deslot */
    deslotPoints?: Num;
    /** Levels */
    levels?: unknown;
    /** Incidents */
    incidents?: unknown;
    /** Contact: damage points for the car the Race Director picks */
    contactPoints?: Num;
    /** Car Failures */
    failuresOn?: "off" | "on";
    /** The failures */
    failures?: unknown;
    /** Earliest moment of a failure (% of the race) */
    failFrom?: Num;
    /** Latest moment of a failure (% of the race) */
    failTo?: Num;
    /** Failures for a car in a race, at most */
    failMax?: Num;
    /** The chance */
    failChance?: "fixed" | "abuse";
    /** Engine: × per 10 % of the race at full throttle */
    failEngineX?: Num;
    /** Puncture: + per deslot (%) */
    failPunctureAdd?: Num;
    /** Warn one lap before */
    failWarn?: "on" | "off";
    /** A car that must retire */
    failRetire?: "limp" | "stop";
    /** Penalty points for every lap after the deadline of a level */
    latePoints?: Num;
    /** Penalty points for leaving before the repair is done */
    earlyPoints?: Num;
  }

  /** Tyre wear system (tyrewearsystems) */
  interface TyreWearSystem extends RecordBase {
    /** Name */
    name?: string;
    /** Wear is counted per */
    unit?: "lap" | "distance";
    /** Tyres also wear in practice */
    practice?: "off" | "on";
    /** Tyres also wear in qualifying */
    qualifying?: "off" | "on";
    /** Wear comes from */
    wearFrom?: "laps" | "car";
    /** Wear at no throttle (×) */
    wearLow?: Num;
    /** Wear at full throttle all lap (×) */
    wearHigh?: Num;
    /** Per lane change (%) */
    wearLane?: Num;
    /** Per deslot (%) */
    wearDeslot?: Num;
    /** Tyres */
    tyres?: unknown;
    /** Simulate tyre temperature */
    tempOn?: "off" | "on";
    /** Compound temperatures */
    temperature?: unknown;
    /** Hinder or help the car through the fuel rules */
    effect?: "on" | "off";
    /** The fuel used in a lap */
    eUse?: "on" | "off";
    /** The refuelling speed */
    eRate?: "on" | "off";
    /** The size of the tank */
    eTank?: "off" | "on";
    /** The brake of a worn set */
    wornBrake?: "curve" | "stays";
    /** When the tyres reach 0% */
    zero?: "none" | "points" | "lap" | "retire";
    /** Penalty points every lap */
    zeroPoints?: Num;
    /** Changing tyres takes */
    changeSeconds?: Num;
    /** Together with the other work in the stop (refuelling, repair, driver swap) */
    stop?: "overlap" | "add";
    /** Wear in the weather */
    mult?: unknown;
    /** Stops for tyres every car must make (0 = none) */
    mandStops?: Num;
    /** Two different dry tyres must be used */
    mandTwo?: "off" | "on";
    /** A car that did not keep the rule gets */
    mandPenalty?: "none" | "time" | "points" | "dq";
    /** Seconds added to the race time */
    mandSeconds?: Num;
    /** Penalty points */
    mandPoints?: Num;
    /** The sets belong to */
    setsMode?: "none" | "car" | "team";
    /** Sets of every tyre */
    sets?: unknown;
    /** Amber · life left when the widgets turn amber */
    warn?: Num;
    /** Red · life left when the widgets turn red */
    crit?: Num;
    /** First audio call · at this much life left */
    call1?: Num;
    /** Second audio call */
    call2?: Num;
    /** Third audio call */
    call3?: Num;
  }

  /** Safety car system (safetycarsystems) */
  interface SafetyCarSystem extends RecordBase {
    /** Name */
    name?: string;
    /** Reference Track */
    safetyTrack?: string;
    /** Pace (%) */
    pace?: Num;
    /** Lane changes */
    lanes?: "free" | "locked";
    /** A car that overtakes gets */
    overtake?: "nothing" | "points" | "giveback";
    /** Points for a place gained */
    passPoints?: Num;
    /** The field is held by */
    cuMode?: "vsc" | "pace";
    /** Enforce Safety Car target pace */
    targetOn?: "off" | "on";
    /** Target lap time */
    target?: Num;
    /** Penalty points for failing target lap time */
    pointsOn?: "off" | "on";
    /** Points for each failed target lap */
    points?: Num;
    /** Reduce service work in the pits */
    pitOn?: "off" | "on";
    /** Service work reduction */
    pitPercent?: Num;
    /** Random Flags */
    rndOn?: "off" | "on";
    /** Hold cars at pit exit during a Random Flag */
    rndPitExit?: "off" | "on";
    /** Race Director instruction */
    rndNote?: string;
    /** Where in the race a flag can come */
    rndLine?: unknown;
    /** How many flags */
    rndMode?: "exact" | "range" | "atleast";
    /** Number of flags (N) */
    rndMin?: Num;
    /** Up to (M) */
    rndMax?: Num;
    /** Chance of one more flag */
    rndMore?: Num;
    /** Chance that a race has random flags */
    rndChance?: Num;
    /** Earliest moment */
    rndFrom?: Num;
    /** Latest moment */
    rndTo?: Num;
    /** At least this long between two flags */
    rndGap?: Num;
    /** Free practice: spread the flags over */
    rndFree?: Num;
    /** How a flag ends */
    rndEnd?: "timer" | "director";
    /** How long a flag lasts */
    rndLenMode?: "fixed" | "range";
    /** Seconds */
    rndLen?: Num;
    /** Up to */
    rndLenMax?: Num;
    /** Warn before a flag comes (0 = no warning) */
    rndWarn?: Num;
  }

  /** Push and save system (pushsavesystems) */
  interface PushSaveSystem extends RecordBase {
    /** Name */
    name?: string;
    /** Start from */
    presets?: unknown;
    /** Pace changes tyre wear */
    tyres?: "on" | "off";
    /** Pace changes fuel use */
    fuel?: "on" | "off";
    /** Pace benchmark */
    mode?: "median" | "legacy";
    /** Preview Track */
    previewTrack?: string;
    /** Pace curve */
    paceLine?: unknown;
    /** Full push: faster than the benchmark by */
    pushAt?: Num;
    /** Full save: slower than the benchmark by */
    saveAt?: Num;
    /** Normal pace: the best lap plus */
    normal?: Num;
    /** Tyres: wear when flat out is more by */
    tyreExtra?: Num;
    /** Tyres: wear at the most saving pace is less by */
    tyreSave?: Num;
    /** Fuel: use when flat out is more by */
    fuelExtra?: Num;
    /** Fuel: use at the most saving pace is less by */
    fuelSave?: Num;
    /** Effort is read from */
    effort?: "lap" | "trigger";
    /** Pushing: trigger above own median by (%) */
    trigPush?: Num;
    /** Saving: below by (%) */
    trigSave?: Num;
    /** A push-to-pass costs: fuel */
    pushFuel?: Num;
    /** A push-to-pass costs: tyre (%) */
    pushTyre?: Num;
    /** The effect starts at lap */
    from?: Num;
    /** A lap slower than this is not pace */
    slow?: Num;
    /** Laps under the yellow flag or the Safety Car */
    yellowSave?: "on" | "off";
  }

  /** Weather system (weathersystems) */
  interface WeatherSystem extends RecordBase {
    /** Name */
    name?: string;
    /** Counted in */
    unit?: "laps" | "time";
    /** The weather of this race */
    wxLine?: unknown;
    /** The rain starts */
    startMode?: "point" | "random" | "director";
    /** The rain starts after */
    startAt?: Num;
    /** The rain starts at the earliest after */
    startFrom?: Num;
    /** The rain starts at the latest after */
    startTo?: Num;
    /** The rain lasts */
    rainMode?: "fixed" | "random";
    /** The rain lasts */
    rainFor?: Num;
    /** The rain lasts at least */
    rainMin?: Num;
    /** The rain lasts at most */
    rainMax?: Num;
    /** Cloudy before the rain (0 = none) */
    cloudyFor?: Num;
    /** Clearing after the rain (0 = none) */
    clearingFor?: Num;
    /** In every heat */
    sameInHeats?: "same" | "new";
    /** A pit stop in Cloudy gives */
    cloudyTyre?: "wet" | "inter";
    /** A pit stop in Clearing gives */
    clearingTyre?: "dry" | "inter";
    /** Laps to change tyres when the weather asks for it */
    react?: Num;
    /** Penalty points for not switching to Wet tyres */
    wetPoints?: Num;
    /** Penalty points for not switching back to dry tyres */
    dryPoints?: Num;
    /** The points are given */
    repeat?: "once" | "every";
    /** Apply a wrong-tyre fuel handicap */
    hinder?: "on" | "off";
    /** Hinder the fuel use */
    hUse?: "on" | "off";
    /** Hinder the refuelling speed */
    hRate?: "on" | "off";
    /** Make the tank smaller */
    hTank?: "off" | "on";
    /** Grip: top speed and brake per weather and tyre */
    wxGrip?: unknown;
    /** Dry weather, dry tyres (top speed %) */
    dryOnDrySpeed?: Num;
    /** Dry weather, dry tyres (brake %) */
    dryOnDryBrake?: Num;
    /** Dry weather, Intermediate tyres (top speed %) */
    dryOnInterSpeed?: Num;
    /** Dry weather, Intermediate tyres (brake %) */
    dryOnInterBrake?: Num;
    /** Dry weather, Wet tyres (top speed %) */
    dryOnWetSpeed?: Num;
    /** Dry weather, Wet tyres (brake %) */
    dryOnWetBrake?: Num;
    /** Cloudy weather, dry tyres (top speed %) */
    cloudyOnDrySpeed?: Num;
    /** Cloudy weather, dry tyres (brake %) */
    cloudyOnDryBrake?: Num;
    /** Cloudy weather, Intermediate tyres (top speed %) */
    cloudyOnInterSpeed?: Num;
    /** Cloudy weather, Intermediate tyres (brake %) */
    cloudyOnInterBrake?: Num;
    /** Cloudy weather, Wet tyres (top speed %) */
    cloudyOnWetSpeed?: Num;
    /** Cloudy weather, Wet tyres (brake %) */
    cloudyOnWetBrake?: Num;
    /** Wet weather, dry tyres (top speed %) */
    wetOnDrySpeed?: Num;
    /** Wet weather, dry tyres (brake %) */
    wetOnDryBrake?: Num;
    /** Wet weather, Intermediate tyres (top speed %) */
    wetOnInterSpeed?: Num;
    /** Wet weather, Intermediate tyres (brake %) */
    wetOnInterBrake?: Num;
    /** Wet weather, Wet tyres (top speed %) */
    wetOnWetSpeed?: Num;
    /** Wet weather, Wet tyres (brake %) */
    wetOnWetBrake?: Num;
    /** Clearing weather, dry tyres (top speed %) */
    clearingOnDrySpeed?: Num;
    /** Clearing weather, dry tyres (brake %) */
    clearingOnDryBrake?: Num;
    /** Clearing weather, Intermediate tyres (top speed %) */
    clearingOnInterSpeed?: Num;
    /** Clearing weather, Intermediate tyres (brake %) */
    clearingOnInterBrake?: Num;
    /** Clearing weather, Wet tyres (top speed %) */
    clearingOnWetSpeed?: Num;
    /** Clearing weather, Wet tyres (brake %) */
    clearingOnWetBrake?: Num;
    /** Hinder through */
    hVia?: "auto" | "speed" | "fuel" | "both";
    /** Deslots cost less in the wet */
    wetTol?: "on" | "off";
    /** Damage points of a wet deslot × */
    wetDeslotX?: Num;
    /** Free deslots in the wet × */
    wetFreeX?: Num;
    /** When the rain stops, grip comes back */
    dryMode?: "steps" | "once";
    /** Wrong-tyre fuel handicap map */
    wxHinder?: unknown;
    /** Dry weather, dry tyres (% hindered) */
    dryOnDry?: Num;
    /** Dry weather, Intermediate tyres (% hindered) */
    dryOnInter?: Num;
    /** Dry weather, Wet tyres (% hindered) */
    dryOnWet?: Num;
    /** Cloudy weather, dry tyres (% hindered) */
    cloudyOnDry?: Num;
    /** Cloudy weather, Intermediate tyres (% hindered) */
    cloudyOnInter?: Num;
    /** Cloudy weather, Wet tyres (% hindered) */
    cloudyOnWet?: Num;
    /** Wet weather, dry tyres (% hindered) */
    wetOnDry?: Num;
    /** Wet weather, Intermediate tyres (% hindered) */
    wetOnInter?: Num;
    /** Wet weather, Wet tyres (% hindered) */
    wetOnWet?: Num;
    /** Clearing weather, dry tyres (% hindered) */
    clearingOnDry?: Num;
    /** Clearing weather, Intermediate tyres (% hindered) */
    clearingOnInter?: Num;
    /** Clearing weather, Wet tyres (% hindered) */
    clearingOnWet?: Num;
    /** Units */
    units?: "metric" | "imperial";
    /** The conditions in every kind of weather */
    wxCond?: unknown;
    /** Dry: track temperature */
    trackTempDry?: Num;
    /** Dry: air temperature */
    airTempDry?: Num;
    /** Dry: wind speed */
    windSpeedDry?: Num;
    /** Dry: wind direction (degrees, where the wind comes from) */
    windDirDry?: Num;
    /** Cloudy: track temperature */
    trackTempCloudy?: Num;
    /** Cloudy: air temperature */
    airTempCloudy?: Num;
    /** Cloudy: wind speed */
    windSpeedCloudy?: Num;
    /** Cloudy: wind direction (degrees, where the wind comes from) */
    windDirCloudy?: Num;
    /** Wet: track temperature */
    trackTempWet?: Num;
    /** Wet: air temperature */
    airTempWet?: Num;
    /** Wet: wind speed */
    windSpeedWet?: Num;
    /** Wet: wind direction (degrees, where the wind comes from) */
    windDirWet?: Num;
    /** Clearing: track temperature */
    trackTempClearing?: Num;
    /** Clearing: air temperature */
    airTempClearing?: Num;
    /** Clearing: wind speed */
    windSpeedClearing?: Num;
    /** Clearing: wind direction (degrees, where the wind comes from) */
    windDirClearing?: Num;
  }

  /** Layout (layouts) */
  interface Layout extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Racing class (raceclasses) */
  interface RaceClass extends RecordBase {
    /** Class name */
    name?: string;
    /** Class colour */
    color?: string;
    /** Class icon */
    icon?: "car" | "driver" | "layers" | "none" | "racesetups";
  }

  /** Balance of Power profile (bopsystems) */
  interface BopSystem extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Time Token profile (tokensystems) */
  interface TokenSystem extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Resource System (resourcesystems) */
  interface ResourceSystem extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Multi-Class System (multiclasssystems) */
  interface MultiClassSystem extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Virtual Rival System (virtualrivalsystems) */
  interface VirtualRivalSystem extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Audio set (audiosets) */
  interface AudioSet extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Custom widget (customwidgets) */
  interface CustomWidget extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Image set (imagesets) */
  interface ImageSet extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Championship (championships) */
  interface Championship extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Chart design (chartdesigns) */
  interface ChartDesign extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Row design (rowdesigns) */
  interface RowDesign extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Car make logo (carmakers) */
  interface CarMaker extends RecordBase {
    /** Car make */
    name?: string;
    /** Logo */
    logo?: string;
  }

  /** the kinds of record by the name the database uses (api.list('slotcars') gives SF.Records['slotcars'][]) */
  interface Records {
    tracks: Track;
    slotcars: Slotcar;
    drivers: Driver;
    teams: Team;
    racesetups: RaceSetup;
    fuelrules: FuelRule;
    penaltysystems: PenaltySystem;
    damagesystems: DamageSystem;
    tyrewearsystems: TyreWearSystem;
    safetycarsystems: SafetyCarSystem;
    pushsavesystems: PushSaveSystem;
    weathersystems: WeatherSystem;
    layouts: Layout;
    raceclasses: RaceClass;
    bopsystems: BopSystem;
    tokensystems: TokenSystem;
    resourcesystems: ResourceSystem;
    multiclasssystems: MultiClassSystem;
    virtualrivalsystems: VirtualRivalSystem;
    audiosets: AudioSet;
    customwidgets: CustomWidget;
    imagesets: ImageSet;
    championships: Championship;
    chartdesigns: ChartDesign;
    rowdesigns: RowDesign;
    carmakers: CarMaker;
    sessions: Session;
    laps: Lap;
  }
  type Entity = keyof Records;
}
