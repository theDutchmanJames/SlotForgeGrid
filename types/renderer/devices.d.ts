// SlotForge Grid: a timing device and what a race gives it (renderer/devices.ts)
declare namespace SF {
  /** how a USB serial port is recognised as this device (HwDetect.VENDORS) */
  interface DeviceUsb {
    vid: number;
    pid?: number;
    /** true: a port with this vendor is very likely this device (Home offers it first) */
    likely?: boolean;
    name?: string;
    hint?: string;
  }
  /** a timing device as it registers itself (Devices.register) */
  interface DeviceDef {
    id: string;
    name: string;
    sub: string;
    short?: string;
    what?: string;
    /** the setting that remembers its USB device ({ vid, pid }) */
    key?: string;
    usb?: DeviceUsb[];
    icon?: (size: number) => string;
    /** its Diagnostics sections on its page */
    diag?: string[];
    /** what the device can do for a race, with the app's settings, its firmware and the race setup's switches now (devicefacts.ts of); a fact
     * it leaves out is the safe one (DeviceFacts.DEFAULTS) */
    facts?(setup?: Record<string, unknown> | null): Partial<DeviceRaceFacts>;
    connected(): boolean;
    connect(force?: boolean): Promise<unknown> | unknown;
    close(): Promise<unknown> | unknown;
    usePort?(port: unknown): Promise<boolean>;
    useVirtual?(): Promise<boolean>;
    autoConnect?(): Promise<unknown> | unknown;
    onStatus?(cb: () => void): () => void;
    renderPage(box: HTMLElement): void;
    /** how many cars it can race (oXigen 39, Carrera 8) */
    cars?(): number;
    /** (SlotForge Grid) the cars of a race when the track sets no "Cars that race at once" (Carrera: its 6 driver addresses; oXigen: its 39
     * controller IDs in a race of Home's "On the track", onTrack); 0 or none: the lanes */
    grid?(onTrack?: boolean): number;
    bind?(ctx: DeviceRaceContext): DeviceBinding;
  }
  /** what a race system asks of a device (devicefacts.ts USES) */
  type DeviceUse =
    | 'speedFx'
    | 'slowCar'
    | 'fuelTrigger'
    | 'refuelHold'
    | 'effortTrigger'
    | 'triggerBar'
    | 'carPanel'
    | 'jumpRule'
    | 'pushToPass'
    | 'paceStart'
    | 'call'
    | 'paceCarOut';
  /** what is known of a device when its facts are asked (devicefacts.ts LIST) */
  interface DeviceNow {
    /** the race setup (missing: its standard values) */
    setup?: Record<string, unknown> | null;
    /** the device's own settings (App Settings: oxOptions, cuOptions, arcOptions) */
    options?: { maxSpeed?: unknown; fuelSource?: unknown; pit?: unknown; pitBrakeS?: unknown; pitLane?: unknown; paceCar?: unknown; sensor2?: unknown } | null;
    /** (Carrera) its firmware has host throttle, and takes START from the PC; missing: not connected, taken as yes */
    throttle?: boolean;
    keys?: boolean;
  }
  /** what a timing device can do for a race (devicefacts.ts; DeviceDef.facts, Devices.factsOf) */
  interface DeviceRaceFacts {
    /** how it is named in words: 'oXigen', and the part that acts, 'the dongle' */
    system: string;
    unit: string;
    /** its short mark on a note, 'OX' */
    tile: string;
    /** it counts the laps (false: no device, the keys) */
    laps: boolean;
    /** the most cars it races at once (0: the track's) */
    cars: number;
    /** a crossing can reach Grid this much later than it happened (ms) */
    lateMs: number;
    /** two crossings closer together than this cannot be put in order (ms): oXigen stamps a crossing as its record arrives, about 300 ms apart
     * per controller; the others give the time on their own clock */
    precisionMs: number;
    /** how it sees the pits: 'lane' a pit lane with its entry and exit, where a car can stand (oXigen, Carrera, no device: the keys); 'stop' a pit
     * stop the driver makes with the brake button, wherever the car stands (Scalextric Pro); 'none' no pit stops at all */
    pit: 'lane' | 'stop' | 'none';
    /** (pit 'stop') the driver holds the brake this many seconds to start a pit stop */
    pitBrakeS: number;
    /** a car that stands in the pit lane: 'seen' it says when the car stands (oXigen), 'entry' it counts from the pit entry (Carrera, the brake
     * of Scalextric Pro), 'none' it says nothing */
    pitStand: 'seen' | 'entry' | 'none';
    /** the pit exit: 'seen' by a sensor, 'throttle' taken from the throttle that opens (Carrera), 'none' */
    pitExit: 'seen' | 'throttle' | 'none';
    /** it counts a lap in the pit lane as it is told: at the entry, at the exit or not at all (the track's oxPitLaps) */
    pitLapRule: boolean;
    /** it drops a lap shorter than the track's minimum lap time itself (Scalextric Pro); else the race does */
    minLap: boolean;
    /** 'device': the race's fuel is the device's own (Carrera with the Control Unit's fuel), so Grid's Fuel system does not run; 'grid' */
    fuel: 'device' | 'grid';
    /** a car's own top speed: 'live' while it drives, 'program' only by reprogramming the car (Carrera, the speed word), 'none' */
    topSpeed: 'live' | 'program' | 'none';
    /** a car's own brake, the same way */
    brake: 'live' | 'program' | 'none';
    /** it can make a car drive by itself (a minimum speed, with the lane it takes) */
    minSpeed: boolean;
    /** the speed in the pit lane: 'limit' the device limits it per car, 'drive' Grid drives the car through (host throttle), 'none' */
    pitSpeed: 'limit' | 'drive' | 'none';
    /** it stops one car while the others drive (Carrera: with "Hold cars that must stand" on) */
    stopCar: boolean;
    /** red and a pause stop the cars (Carrera: by the setup's choice under red) */
    redStops: boolean;
    /** under a plain yellow it holds every car at this share of the top speed (%; 0: it does not slow them) */
    yellowPace: number;
    /** it reports each car's trigger, when a car leaves the slot, and its lane changes */
    trigger: boolean;
    deslots: boolean;
    laneChanges: boolean;
    /** it can switch the lane-change buttons off */
    lockLanes: boolean;
    /** the most sectors it times (0: none) */
    sectors: number;
    /** it says which controllers are switched on (else Home shows the cars that crossed the line) */
    controllersOn: boolean;
    /** a controller has a button a driver can call with, and it reaches the PC */
    callButton: boolean;
    /** how a driver calls: 'button' a button of its own (oXigen's round button), 'double' a double-tap of the lane-change button (Scalextric Pro;
     * its brake button then does what the round button does beside the call), 'none' */
    callHow: 'button' | 'double' | 'none';
    /** a car's top speed is set in this many steps, and the screens say the step too (Scalextric Pro: its power, 63); 0: not said */
    powerSteps: number;
    /** it times a car at the line and again a little further on: a speed at the line, once the track says how far apart the two are */
    speedTrap: boolean;
    /** who runs the start lights, and whether Grid can start them from the PC */
    startLights: 'grid' | 'device';
    startFromPc: boolean;
    /** a jump start: 'car' it says which car moved, 'device' it stops the start and a person names the car (Carrera), 'none' */
    jumpStart: 'car' | 'device' | 'none';
    /** a real pace car: 'key' the PACE CAR key (Carrera), 'drive' it can drive a car as one, 'none' */
    paceCar: 'key' | 'drive' | 'none';
    /** the ghost car: 'minspeed' a car at a minimum speed (oXigen), 'address' the ghost car 7 or host throttle (Carrera), 'power' a car ID at
     * a constant power (Scalextric Pro), 'virtual' none on the track */
    ghost: 'minspeed' | 'address' | 'power' | 'virtual';
    /** Grid sets the speed its ghost drives at, so the ghost can follow the drivers (not the Carrera ghost car 7) */
    ghostSpeed: boolean;
    /** the uses it could have and Grid does not give it yet */
    later: readonly DeviceUse[];
  }
  /** what a race gives a device (race.ts): the engine and the race screen's own functions */
  interface DeviceRaceContext {
    eng(): any; // any: the race engine (engine.ts createRace), read by the device as it is
    phase(): string;
    flag(): string;
    lights(): number;
    setup: any; // any: the race setup as the race screen has it
    /** a slot → the index of its car (-1: none) */
    slotIndex(slot: number): number;
    /** a device address → the index of the car paired with it (-1: none) */
    addressIndex(address: number): number;
    /** (SlotForge Grid) a car on a device address that is not in the race crossed the line: it hops in (the race adds it at once). Its index,
     * or -1 when this race takes no car now (heats, Time Tokens, a finished race) */
    joinCar?(address: number, at: number): number;
    /** does this session take a car that joins? Where it does not (heats, a Qualy Shootout, Solo, Time Tokens, endurance, classes, teams), a car
     * outside it is stopped while the session runs. Missing: it does */
    joins?(): boolean;
    /** a crossing of the line by car i at time at (performance.now()); measuredMs: the lap time the device measured */
    crossCar(
      i: number,
      at?: number,
      held?: boolean,
      o?: { measuredMs?: number; throttle?: number; powers?: number[]; doubt?: boolean }
    ): unknown;
    /** (phase 7) car i crossed timing sensor `sector` at time at (performance.now()): 1 the finish line, 2 and 3 Carrera Check Lanes, for the
     * sector times (renderer/sectortimes.ts). fresh: the race was not running since the car's last crossing (its lap in progress is dropped) */
    sectorCross?(i: number, sector: number, at: number, o?: { fresh?: boolean }): void;
    /** the track's minimum lap time in ms (0: none), for a device that can hold a shorter lap itself (the oXigen dongle, firmware 4.15+) */
    minLapMs?(): number;
    /** (Scalextric Pro) the metres from the line to the powerbase's second sensor on this track (null: not given, no speed trap) */
    trapM?(): number | null;
    /** how a lap in this track's pit lane counts (the track's oxPitLaps), for a device that is told (devicefacts.ts pitLapRule) */
    pitLaps?(): OxigenPitRule;
    /** car i left the slot (off true) or is back on it (off false) at time at (performance.now()): a deslot with its time off the slot in the
     * incident ledger, and the Damage System's points */
    deslot?(i: number, at: number, off?: boolean): void;
    /** (race systems) car i stands still in the pit lane (true) or moves again (false), for the incident ledger: oXigen the pit bit with the
     * trigger at 0 or the car held at 0 %, Carrera the pit bit and its clear on throttle */
    pitStand?(i: number, on: boolean, at: number): void;
    /** (race systems DP10) the device saw car i move before green (oXigen: a trigger over the setup's % during the lights) */
    jumpStart?(i: number, at: number): void;
    /** (race systems rework FF3) the round button of car i while it is held for its refuelling: the refuelling ends (true: it did) */
    refuelEnd?(i: number): boolean;
    /** car i drove into (true) or out of (false) the pit lane */
    pitEdge(i: number, inPit: boolean, at: number): void;
    /** (Scalextric Pro, a pit lane around the powerbase) car i drove a lap through the pit lane at at: a whole pit stop at once */
    pitPass?(i: number, at: number): void;
    /** the Track Call button (of a controller, or the device's own); car: the index of the car whose controller called (oXigen), so the call
     * can name it (DeviceWords.callRoute); none or -1: a call for the whole race */
    trackcall(car?: number): void;
    /** the race lost the device: red flag, a manual restart */
    timingFault(name: string, message: string): void;
    /** a line for the race screen's message area */
    notice(text: string): void;
    /** a line for the race log */
    log(kind: string, i: number, data: Record<string, unknown>): void;
    /** (ARC Pro) the device's state changed: the race screen draws again (its banner, its cards) */
    redraw?(): void;
    actions: any; // any: the race screen's actions (start, pause, stop, yellow, red, ...), called by name
    now(): number;
    /** (phase 7) the ghost car the device drives, when the race has one on this device */
    ghost?: GhostHook | null;
    /** (Time Token Session) the token state of car i ('idle', 'running', 'warning', 'out'; tokens.ts stateOf): a device that can stop one
     * car (oXigen) holds a car that is idle or out at 0 % (carcontrol.ts 'token'); none in any other race */
    tokenState?(i: number): string;
    /** (oXigen race rules O4) car i has been off the track too long: the automatic call raises the yellow flag naming it, or the red flag */
    autoCall?(i: number, act: 'yellow' | 'red'): void;
    /** (oXigen race rules R10) a controller pressed again under yellow: end the call of car i ('caller') or every open call ('any') and go
     * green; false when there was nothing to end */
    resumeCall?(i: number, mode: 'caller' | 'any'): boolean;
    /** (oXigen) a controller presses under red: 'yes' the restart lights run, 'early' in its first seconds, 'busy' they run already, 'no' it is not
     * for this driver */
    resumeRed?(i: number, mode: 'caller' | 'any'): 'yes' | 'early' | 'busy' | 'no';
  }
  /** where a press of a call button goes (DeviceWords.callRoute) */
  interface CallRouteInput {
    mode: string;
    named: boolean;
    car: number;
    /** (review) the press is the Race Director's: it may lift red, and its second press escalates */
    director?: boolean;
    flag: string;
    /** the last first press of the same controller (0: none) */
    callAt: number;
    t: number;
    win: number;
    racing: boolean;
  }
  /** a device bound to a race */
  interface DeviceBinding {
    off(): void;
    /** called after every update of the race: the race state, flags and limits go to the device */
    sync(): void;
    /** the track power the race asks for (false: the cars stop) */
    power?(on: boolean): void;
    /** (Carrera) the race paused because START was pressed on the Control Unit (cuStartKey 'pause'): its lights are at all red */
    startPaused?(): boolean;
    /** (Carrera) the race is over and the Control Unit still holds every car: a note for the final check; null when it does not */
    heldNow?(): { title: string; text: string } | null;
    /** (Carrera) SlotForge put the pace car out (PACE CAR, T1); a press on the Control Unit itself is not seen */
    paceOut?(): boolean;
    /** the device is connected and ready for a (re)start */
    ready?(): boolean;
    /** (Carrera, C20) a card for Race Control (the jump-start card), '' for none */
    card?(): string;
    /** (Carrera, C20) the car the person named on the jump-start card (its address; 0: nobody). true: taken */
    jumpPick?(address: number): boolean;
    /** (oXigen race rules) what the rules do now, for Race Control (OxigenRules.rcHtml) */
    rules?(): OxigenRulesStatus;
    /** (oXigen race rules) a Race Control action: 'power', 'auto', 'laneButtons', 'send', 'sendPct', 'letgo', 'sendback', 'carPit', 'bring', 'bringstop'; (ARC Pro)
     * 'stopAll', 'reconnect'; (ARC Pro, Carrera) 'missedAdd' and 'missedSlow' (the id of the lap: missedlaps.ts) */
    act?(name: string, arg?: unknown): boolean;
    /** (Scalextric Pro) the real pace car: its car ID and what it does now; null: this race has none, or it stands ('in') */
    paceCar?(): DevicePaceCar | null;
    /** (oXigen speed, R5) car control live: set one car by hand, the brake of every car, the dongle's command slots */
    carControl?: DeviceCarControl;
    /** (ARC Pro, docs/previews/arc-pro-in-grid.html 3B) the banner over the race screen: a lost or unstable link; null: none */
    alarm?(): { kind: string; text: string; reconnecting: boolean; sub: string } | null;
    /** (ARC Pro, 6) Stop all cars: the track power off at once, ahead of anything queued; the race pauses */
    stopAll?(): boolean;
  }
  /** (SlotForge Grid, R5) what Race Control's car panel can do on a device that sets each car (oxigenlink.ts bindRace carControl) */
  /** a pace car the device drives: 'out' it leads the field, 'coming' it goes in at the line, 'laps' it laps on until the Race Director stops
   * it. waits: the green flag waits until it has stopped */
  interface DevicePaceCar {
    id: number;
    state: 'out' | 'coming' | 'laps';
    waits: boolean;
  }
  interface DeviceCarControl {
    /** car i by hand (carcontrol.ts setManual: max, min, brake, pit, lane; null: back to the driver) */
    setManual(i: number, patch: Partial<CarManual> | null): boolean;
    /** the brake of every car (command 5 global, %): the setup's value until the Race Director changes it; a device without one has neither */
    brakeAll?(): number;
    setBrakeAll?(pct: number): boolean;
    /** (Scalextric Pro) the most every car gets under a yellow flag (%) */
    yellow?(): number;
    /** the command slots car i uses on the dongle (of 5), and the controller that drives it */
    slotsOf(i: number): { used: number; codes: number[]; id: number | null };
  }
}
