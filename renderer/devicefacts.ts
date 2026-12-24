// SlotForge Grid: what each timing device can do for a race, in one list (docs/previews/race-features-by-system.html, "The pattern behind most of
// this"). Every setting, race system, race check and help line asks this list, never the name of the device: a race system on a device without
// something adapts, or says so before the start, and a new device only fills in its own list.
//   LIST      the three devices and 'none' (no device: the keys or simulated cars), side by side. A fact can follow what is known now: the pit
//             lane of the ARC Pro's page, the fuel source and firmware of the Control Unit, the switches of the race setup (setup)
//   DEFAULTS  what a device that says nothing about it is taken to do: count laps and see a pit lane, nothing else
//   of()      the facts of a device: what its module says now (devices.ts DeviceDef.facts), else its row in the list
//   USES      what a race system asks of a device ('slowCar': slow a car while it drives), worked out from the facts
//   later     (a fact of a device) the uses it could have and Grid does not give it yet: use() says no to them until they are taken off its row
//   shown(), forDevice()  the schema's conditions 'can.<fact or use>' and a field's own words per device (schema.ts showIf, per)
// Pure: no I/O, no page. Every value is what the device modules do (docs/previews/race-review/*.md).
const DeviceFactsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Facts = SF.DeviceRaceFacts;
  type Now = SF.DeviceNow;
  /** the values a fact can have: a list, 'flag' (true or false), 'number' (0 or more), 'text', or 'uses' (names of USES) */
  const SPEC: Record<keyof Facts, readonly string[] | 'flag' | 'number' | 'text' | 'uses'> = {
    system: 'text',
    tile: 'text',
    unit: 'text',
    laps: 'flag',
    cars: 'number',
    lateMs: 'number',
    precisionMs: 'number',
    minLap: 'flag',
    pit: ['lane', 'stop', 'none'],
    pitStand: ['seen', 'entry', 'none'],
    pitExit: ['seen', 'throttle', 'none'],
    pitBrakeS: 'number',
    pitLapRule: 'flag',
    fuel: ['grid', 'device'],
    topSpeed: ['live', 'program', 'none'],
    brake: ['live', 'program', 'none'],
    minSpeed: 'flag',
    pitSpeed: ['limit', 'drive', 'none'],
    stopCar: 'flag',
    redStops: 'flag',
    yellowPace: 'number',
    trigger: 'flag',
    deslots: 'flag',
    laneChanges: 'flag',
    lockLanes: 'flag',
    sectors: 'number',
    controllersOn: 'flag',
    callButton: 'flag',
    callHow: ['button', 'double', 'none'],
    powerSteps: 'number',
    speedTrap: 'flag',
    startLights: ['grid', 'device'],
    startFromPc: 'flag',
    jumpStart: ['car', 'device', 'none'],
    paceCar: ['key', 'drive', 'none'],
    ghost: ['minspeed', 'address', 'power', 'virtual'],
    ghostSpeed: 'flag',
    later: 'uses'
  };
  /** (Scalextric Pro) the brake held this long starts a pit stop: 1-5 s of the device page, else 2 */
  const brakeSeconds = (o: { pitBrakeS?: unknown } | null | undefined) => {
    const n = Math.round(Number(o?.pitBrakeS));
    return n >= 1 && n <= 5 ? n : 2;
  };
  const DEFAULTS: Facts = {
    system: '',
    tile: '',
    unit: 'the timing hardware',
    laps: true,
    cars: 0,
    lateMs: 0,
    precisionMs: 0,
    minLap: false,
    pit: 'lane',
    pitStand: 'none',
    pitExit: 'none',
    pitBrakeS: 0,
    pitLapRule: false,
    fuel: 'grid',
    topSpeed: 'none',
    brake: 'none',
    minSpeed: false,
    pitSpeed: 'none',
    stopCar: false,
    redStops: false,
    yellowPace: 0,
    trigger: false,
    deslots: false,
    laneChanges: false,
    lockLanes: false,
    sectors: 0,
    controllersOn: false,
    callButton: false,
    callHow: 'none',
    powerSteps: 0,
    speedTrap: false,
    startLights: 'grid',
    startFromPc: false,
    jumpStart: 'none',
    paceCar: 'none',
    ghost: 'virtual',
    ghostSpeed: true,
    later: []
  };
  const pct = (v: unknown, d: number) => {
    const n = v === undefined || v === null || v === '' ? NaN : Number(v);
    return Number.isFinite(n) && n >= 0 && n <= 255 ? Math.round((n / 255) * 100) : d;
  };
  /** the pace speed under a yellow flag a race setup asks for, in % of the race's maximum speed (oxYellowPace, 5-100, standard 50) */
  const yellowPct = (setup: Record<string, unknown> | null | undefined) => {
    const v = setup ? setup.oxYellowPace : undefined;
    return v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? 50 : Math.max(5, Math.min(100, Number(v)));
  };
  /** the list: one row per device, a function of what is known now */
  const LIST: Record<string, (now?: Now) => Partial<Facts>> = {
    // no device: the keys or simulated cars, and Grid's own rules
    none: () => ({ laps: false }),
    // Slot.it oXigen (oxigenui.ts, oxigenlink.ts): the dongle caps every car live, the controllers report about three times a second
    oxigen: now => ({
      system: 'oXigen',
      tile: 'OX',
      unit: 'the dongle',
      cars: 20,
      lateMs: 300,
      precisionMs: 300, // (a crossing is stamped as its record arrives, not as the car crossed)
      pitStand: 'seen', // (the pit bit with the trigger at 0)
      pitExit: 'seen',
      pitLapRule: true,
      topSpeed: 'live',
      brake: 'live',
      minSpeed: true,
      pitSpeed: 'limit',
      stopCar: true,
      redStops: true,
      yellowPace: Math.round((yellowPct(now?.setup) * pct(now?.options?.maxSpeed, 100)) / 100), // (its share of the maximum of App Settings)
      trigger: true,
      deslots: true,
      laneChanges: true,
      lockLanes: true,
      controllersOn: true,
      callButton: true,
      callHow: 'button',
      startFromPc: true,
      jumpStart: 'car',
      ghost: 'minspeed'
    }),
    // Carrera Digital (carreraui.ts, carrerarace.ts): the Control Unit; host throttle (firmware 3.38/3.39) holds a car, a speed word programs it
    carrera: now => {
      const s = now?.setup || {},
        host = now?.throttle !== false,
        keys = now?.keys !== false,
        red = now?.setup ? s.cuRed : 'start', // (no setup: a new one's standard)
        pit = now?.options?.pitLane !== false, // (what the track has: the Connection card asks it)
        pace = now?.options?.paceCar !== false;
      return {
        system: 'Carrera',
        tile: 'CU',
        unit: 'the Control Unit',
        cars: 8, // (six drivers, the ghost car and the pace car)
        lateMs: 150,
        precisionMs: 10, // (the Control Unit's own clock)
        pit: pit ? 'lane' : 'none',
        pitStand: pit ? 'entry' : 'none', // (it says when a car is in the pit lane, not when it stands)
        pitExit: pit ? 'throttle' : 'none', // (no sensor at the exit: the car left when its throttle opened)
        fuel: now?.options?.fuelSource === 'slotforge' ? 'grid' : 'device',
        topSpeed: 'program',
        brake: 'program',
        pitSpeed: host && pit ? 'drive' : 'none',
        stopCar: host && s.cuHold === 'on',
        redStops: (host && red === 'hold') || (keys && (red === 'start' || !pace)),
        sectors: 3, // (the finish line and up to two Check Lanes)
        startLights: 'device',
        startFromPc: keys,
        jumpStart: 'device', // (it stops the start and blinks a lamp: a person names the car)
        paceCar: pace ? 'key' : 'none', // (none: a yellow flag slows every car one speed level)
        ghost: 'address',
        ghostSpeed: s.ghostCu === 'throttle' // (the ghost car 7 laps at the speed it was taught on the Control Unit)
      };
    },
    // Scalextric Pro (arcui.ts, arcrace.ts): the ARC Pro powerbase sets each car's power, no brake and no minimum
    arcpro: now => {
      const pit = now?.options?.pit === 'none' ? 'none' : 'stop'; // (the brake button: arclaps.ts)
      return {
        system: 'Scalextric Pro',
        tile: 'ARC',
        unit: 'the powerbase',
        cars: 6,
        lateMs: 1800, // (one car every 300 ms, six in turn)
        precisionMs: 10, // (the powerbase's own clock, in 10 ms ticks)
        minLap: true,
        pit,
        pitStand: pit === 'stop' ? 'entry' : 'none', // (its stop starts as the car stands: the entry and the standstill are one moment)
        pitExit: pit === 'stop' ? 'throttle' : 'none',
        pitBrakeS: pit === 'stop' ? brakeSeconds(now?.options) : 0,
        topSpeed: 'live',
        stopCar: true,
        redStops: true,
        yellowPace: yellowPct(now?.setup),
        trigger: true,
        controllersOn: true,
        callButton: true, // (the double-tap of the lane-change button)
        callHow: 'double',
        powerSteps: 63,
        speedTrap: now?.options?.sensor2 === true, // (only once its second sensor gave a time: not every powerbase has one)
        startFromPc: true,
        jumpStart: 'car',
        paceCar: 'drive',
        ghost: 'power',
        // what the powerbase can do and Grid does not use yet. Take a name off here and its settings, rules and words follow
        // (a start under yellow and the speed that comes back step by step after a flag: no controls for it were drawn yet)
        later: ['paceStart']
      };
    }
  };
  /** what a race system asks of a device */
  const USES: Record<SF.DeviceUse, (f: Facts) => boolean> = {
    /** Balance of Power, the weather and the tyres act through the car's top speed, without fuel too (carcontrol.ts speedFx) */
    speedFx: f => f.topSpeed === 'live',
    /** a slow-down penalty, and the repeat offender's (penaltyrules.ts, engine.ts R.assign) */
    slowCar: f => f.topSpeed === 'live',
    /** the fuel follows the trigger (fueldrive.ts raceConfig, race.ts fuelThrottle) */
    fuelTrigger: f => f.trigger,
    /** a car is held while it refuels, and released when the tank is full (fueldrive.ts raceConfig): where it can be seen standing in the pits */
    refuelHold: f => f.topSpeed === 'live' && f.stopCar && f.pit !== 'none',
    /** Push & Save reads the effort from the trigger (pushsave.ts) */
    effortTrigger: f => f.trigger,
    /** the car table's Trigger column (lanecards.ts) */
    triggerBar: f => f.trigger,
    /** Race Control's Car control folder (race.ts, carcontrolui.ts) */
    carPanel: f => f.topSpeed === 'live',
    /** a jump start is judged by the car that moved (penaltyrules.ts jump) */
    jumpRule: f => f.jumpStart === 'car',
    /** push-to-pass: the field a little under full speed, a car free of it for a short time (oxigenrules.ts) */
    pushToPass: f => f.topSpeed === 'live' && f.callButton,
    /** a start under yellow, and the speed that comes back step by step after a flag (oxigenrules.ts) */
    paceStart: f => f.topSpeed === 'live',
    /** the Track Call of a controller, and its settings */
    call: f => f.callButton,
    /** a real pace car drives under the yellow flag */
    paceCarOut: f => f.paceCar !== 'none'
  };
  /** the timing hardware chosen on this computer ('' in a page or a test without settings) */
  const chosen = (): string =>
    root.Hardware && typeof state !== 'undefined' && state ? String(root.Hardware.timingChosen(state.settings) || '') : '';
  const KEYS = Object.keys(SPEC) as (keyof Facts)[];
  /** a value a fact can have */
  function valid(k: keyof Facts, v: unknown) {
    const s = SPEC[k];
    return s === 'flag'
      ? typeof v === 'boolean'
      : s === 'number'
        ? typeof v === 'number' && Number.isFinite(v) && v >= 0
        : s === 'text'
          ? typeof v === 'string'
          : s === 'uses'
            ? Array.isArray(v) && v.every(x => x in USES)
            : s.includes(v as string);
  }
  /** a timing device ('' and 'none' are none) */
  const isDevice = (id: unknown): id is string => typeof id === 'string' && id !== '' && id !== 'none';
  /**
   * The facts of a device now. id: the timing hardware (Hardware.timingChosen); setup: the race setup, for what its switches decide (missing: its
   * standard values); now: what the caller knows, for a device that is not registered (a test). A fact a device does not give, or gives a value
   * that is none of SPEC, is the default's
   */
  function of(id: string | null | undefined, setup?: Record<string, unknown> | null, now?: Now): Facts {
    const key = isDevice(id) ? id : 'none',
      def: SF.DeviceDef | null = key !== 'none' && root.Devices ? root.Devices.get(key) : null,
      row = Object.prototype.hasOwnProperty.call(LIST, key) ? LIST[key] : null;
    let own: Partial<Facts> = {};
    try {
      own = (def && def.facts ? def.facts(setup || null) : row ? row({ ...now, setup: setup || null }) : null) || {};
    } catch {
      own = {};
    }
    const out: Record<string, unknown> = { ...DEFAULTS };
    for (const k of KEYS) if (own[k] !== undefined && valid(k, own[k])) out[k] = own[k];
    return out as unknown as Facts;
  }
  const factsOf = (d: string | Facts | null | undefined, setup?: Record<string, unknown> | null) =>
    d && typeof d === 'object' ? d : of(d, setup);
  /** does Grid use this on the device now (its facts allow it, and it is not on its list for later) */
  const use = (d: string | Facts | null | undefined, name: SF.DeviceUse, setup?: Record<string, unknown> | null) => {
    const f = factsOf(d, setup);
    return USES[name](f) && !f.later.includes(name);
  };
  /** the value a condition 'can.<name>' is about: a use (true or false), else the fact */
  const value = (f: Facts, name: string): unknown =>
    name in USES ? use(f, name as SF.DeviceUse) : (f as unknown as Record<string, unknown>)[name];

  // ---- the schema (schema.ts) ----
  type Cond = Record<string, unknown[]>;
  /** a value is one of the list; '*' in it: any value but an empty one (a system that is chosen, whichever) */
  const has = (list: unknown[], v: unknown) => list.includes(v) || (list.includes('*') && !!v);
  /** does one of the conditions hold: { key: [values] } about the form's values, 'device' the timing hardware, 'can.<name>' what it can do */
  function matches(conds: Cond[] | null | undefined, get: (key: string) => unknown, device: string | null | undefined) {
    if (!conds) return true;
    let f: Facts | null = null;
    const now = () => (f = f || of((get('device') as string) || device));
    return conds.some(c =>
      Object.entries(c).every(([k, vs]) =>
        has(vs, (k === 'device' ? get(k) || device : k.startsWith('can.') ? value(now(), k.slice(4)) : get(k)) ?? '')
      )
    );
  }
  /** is a field of the schema shown for these values on this device */
  const shown = (f: { showIf?: Cond[] }, get: (key: string) => unknown, device: string | null | undefined) =>
    matches(f.showIf, get, device);
  /** a field with its own words (and default) on this device: per: [{ if: [conditions on 'can.' and 'device'], set: { label, ask, hint, default } }] */
  function forDevice<T extends { per?: { if: Cond[]; set: Record<string, unknown> }[] }>(f: T, device: string | null | undefined): T {
    if (!f.per) return f;
    return f.per.reduce((a, p) => (matches(p.if, () => undefined, device) ? { ...a, ...p.set } : a), f);
  }
  /** the choices of a field on this device: optionIf: { value: { if, kept } }: a choice that does nothing here is left out, unless the record
   * already has it (kept: how it is named then). get: the form's other values, for a choice that depends on them too */
  function optionsFor(
    f: { options?: unknown; optionIf?: Record<string, { if: Cond[]; kept: string }> },
    current: unknown,
    device: string | null | undefined,
    get: (key: string) => unknown = () => undefined
  ) {
    const list = (f.options || []) as [string, string][],
      by = f.optionIf;
    if (!by) return list;
    return list
      .filter(([v]) => !by[v] || v === current || matches(by[v].if, get, device))
      .map(([v, l]): [string, string] => (by[v] && !matches(by[v].if, get, device) ? [v, by[v].kept] : [v, l]));
  }
  const api = {
    SPEC,
    DEFAULTS,
    LIST,
    USES,
    KEYS,
    yellowPct,
    brakeSeconds,
    valid,
    isDevice,
    chosen,
    of,
    use,
    value,
    matches,
    shown,
    forDevice,
    optionsFor
  };
  root.DeviceFacts = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DeviceFacts: typeof DeviceFactsLib;
