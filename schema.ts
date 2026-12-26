// One definition per kind of item. To add a field, add one line to its `fields` list;
// forms, lists and the database file pick it up automatically (old data stays valid).
// A field with unit: 'm' or 'mm' holds a length (kept in metres or millimetres). When the distance unit is feet and miles (1.27.0) it is typed in feet or inches; labelFt and hintFt are its words then.
// type: text | longtext | number | date | choice | country | image | tracklength (metres, with a calculator) | gallery (extra pictures)
// the kinds of session that are raced (a Time Token Session has no start lights, laps, fuel or penalties)
const RACING = [{ sessionType: ['practice', 'qualifying', 'shootout', 'race', 'heats', 'endurance'] }];
// (SlotForge Grid) the timing device chosen on this computer. A setting that needs something of the device is asked for what the device can do:
// a showIf condition { 'can.lockLanes': [true] } is a fact or a use of the list in renderer/devicefacts.ts (CAN), which the form reads for the
// hardware of App Settings (renderer/database/fields.ts isShown). { device: [...] } names a device, only for the Control Unit's and the dongle's
// own rules and words. The value of a setting that is not shown is kept for another device. per: a field's own words (and default) on a device;
// optionIf: a choice only some devices do
const CU = ['carrera'];
const OX = ['oxigen'];
const AP = ['arcpro'];
const ON_DEVICE = (device: string[], conds: object[] = [{}]) => conds.map(c => ({ ...c, device }));
const CAN = (what: Record<string, unknown[]>, conds: object[] = [{}]) =>
  conds.map(c => ({ ...c, ...Object.fromEntries(Object.entries(what).map(([k, v]) => ['can.' + k, v])) }));
// a car's top speed while it drives, and a car that has to be reprogrammed for it (Carrera, "Reprogram the speed during a race")
const LIVE_SPEED = { topSpeed: ['live'] };
// a controller without a call button of its own: a double-tap of the lane-change button calls, or gives a push (Scalextric Pro)
const BY_TAP = CAN({ callHow: ['double'] });
// push-to-pass with a fixed number of pushes or at the line, and KERS, where the button's push charges again
const PUSHES = CAN({ pushToPass: [true] }, [
  { ...RACING[0], oxP2p: ['gap'] },
  { ...RACING[0], oxP2p: ['button'], oxP2pGets: ['count', ''] }
]);
const KERS = CAN({ pushToPass: [true] }, [{ ...RACING[0], oxP2p: ['button'], oxP2pGets: ['kers'] }]);
// the Track Call's settings: where a controller can call, and (Scalextric Pro) the setup lets the drivers do it
const CALLS = (extra: Record<string, unknown[]> = {}) => [
  ...CAN({ call: [true], callHow: ['button', 'none'] }, [extra]),
  ...CAN({ call: [true], callHow: ['double'] }, [{ ...extra, arcCallWith: ['double', ''], oxP2p: ['off', 'gap', ''] }])
];
// a car that a device drives as the pace car, in a race with a Safety Car System ('*': any one)
const PACE_DRIVEN = [{ sessionType: ['race', 'heats', 'endurance'], safetyCar: ['*'] }];
// a ghost car that a device drives (its settings are the device's: devicefacts.ts ghost)
const GHOST_DRIVEN = [{ sessionType: ['practice', 'qualifying', 'race', 'solo'], ghost: ['beat', 'pacer', 'smart'], ghostCar: ['device'] }];
// (SlotForge Grid) "Power off: hold START" under red on a Carrera track (carrerarace.ts, C11): offered (the user's decision, 13 Dec 2026: the
// features are assumed to work; the race-night sheet still checks them, test C3+). false would hide it
const CU_POWER_OFF = true;
// (SlotForge Grid) the Carrera pit-lane limiter (SlotForge drives a car through the pit lane under host throttle): offered (race-night test C10
// still checks it). false would hide it
const CU_PIT_LIMITER = true;
// a heat-based race: a Heat-based race, or an Endurance Race that is heat-based (extra: the other conditions that must match)
const HEATED = (extra: object = {}) => [
  { sessionType: ['heats'], ...extra },
  { sessionType: ['endurance'], enduranceBy: ['heats'], ...extra }
];
// a race that is limited by a distance (1.35.0): a race, heats or an Endurance Race (one long race, or heat-based) set to Distance (extra: the other conditions that must match)
const DIST = (extra: object = {}) => [
  { sessionType: ['race'], raceBy: ['distance'], ...extra },
  { sessionType: ['heats'], heatBy: ['distance'], ...extra },
  { sessionType: ['endurance'], enduranceBy: ['distance'], ...extra },
  { sessionType: ['endurance'], enduranceBy: ['heats'], heatBy: ['distance'], ...extra }
];
const Wx = require('./renderer/weather.js'); // the tyres, the standard settings and the hindrance table of a weather system (one place for them)
const Tw = require('./renderer/tyrewear.js'); // the standard numbers of a tyre wear system (one place for them)
const Sc = require('./renderer/safetycar.js'); // the standard numbers of a safety car system (one place for them)
const Ps = require('./renderer/pushsave.js'); // the standard numbers and the ready-made systems of a push and save system (one place for them)
const Rk = require('./renderer/rookie.js'); // (race systems rework, BC3) the standard numbers of rookie protection
const Fl = require('./renderer/failures.js'); // (race systems rework FF5–FF7) the standard act settings of Car Failures
// the 12 numbers of the hindrance table of a weather system: the weather state by the kind of tyre
const WX_TABLE: object[] = [];
Wx.STATES.forEach(([state, stateName]: string[]) =>
  Wx.CLASSES.forEach((cls: string) =>
    WX_TABLE.push({
      key: Wx.HKEYS[state + '/' + cls],
      group: 'hinder',
      ui: 'cell',
      type: 'number',
      min: 0,
      default: Wx.TABLE[state][cls],
      label: `${stateName} weather, ${cls === 'dry' ? 'dry' : cls === 'inter' ? 'Intermediate' : 'Wet'} tyres (% hindered)`,
      showIf: [{ hinder: ['on'] }]
    })
  )
);
// (race systems rework WT1) the grip table: a top speed and a brake (%) for every weather state and kind of tyre (24 numbers the table 'wxgrip' draws)
const WX_GRIP: object[] = [];
Wx.STATES.forEach(([state, stateName]: string[]) =>
  Wx.CLASSES.forEach((cls: string) =>
    (['speed', 'brake'] as const).forEach(what =>
      WX_GRIP.push({
        key: Wx.GKEYS[state + '/' + cls + '/' + what],
        group: 'hinder',
        ui: 'cell',
        type: 'number',
        min: what === 'speed' ? 10 : 0,
        max: 100,
        default: Wx.GRIP[what][state][cls],
        label: `${stateName} weather, ${cls === 'dry' ? 'dry' : cls === 'inter' ? 'Intermediate' : 'Wet'} tyres (${what === 'speed' ? 'top speed' : 'brake'} %)`,
        showIf: [{ hinder: ['on'] }]
      })
    )
  )
);
// The conditions on the track for every weather state (track temperature, air temperature, wind speed, wind direction): the Track Conditions widget shows them and the audio says them
const WX_COND: object[] = [
  {
    key: 'units',
    group: 'conditions',
    label: 'Units',
    ui: 'seg',
    type: 'select',
    default: Wx.DEFAULTS.units,
    options: [
      ['metric', 'Celsius and km/h'],
      ['imperial', 'Fahrenheit and mph']
    ],
    hint: 'The numbers below are in these units (changing the units does not convert them). A Track Conditions widget can show the other units.'
  }
];
Wx.STATES.forEach(([state, stateName]: string[]) =>
  Wx.COND_ITEMS.forEach(([item, , itemName]: string[]) =>
    WX_COND.push({
      key: Wx.CKEYS[state + '/' + item],
      group: 'conditions',
      ui: 'cell',
      type: 'number',
      ...(item === 'wind' ? { min: 0 } : item === 'dir' ? { min: 0, max: 359 } : {}),
      default: Wx.COND[state][item],
      label: `${stateName}: ${itemName.toLowerCase()}${item === 'dir' ? ' (degrees, where the wind comes from)' : ''}`,
      ...(item === 'dir' && state === 'dry' ? { hint: 'Where the wind comes from: 0 is north, 90 east, 180 south, 270 west.' } : {})
    })
  )
);
module.exports = {
  tracks: {
    label: 'Track',
    plural: 'Tracks',
    title: ['name'],
    image: 'picture',
    card: ['lanes', 'scale', 'surface', 'targetLap'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, number of lanes, scale and surface', open: true },
      { id: 'length', title: 'Length', note: 'How long a lap of the track is', open: true },
      { id: 'sectors', title: 'Sectors', note: 'Parts of the track, to say where a car that did not finish was last seen' },
      { id: 'laps', title: 'Lap timing', note: 'A fuel reference lap time, faulty triggers and very slow laps' },
      { id: 'extras', title: 'Picture and notes', note: 'A picture for the lists and cards, and your own notes' }
    ],
    // (2.4.0, SlotForgeRestyle.md "Track Sheet") the form as a sheet with a rail: the track, its length, the sectors, lap timing
    rail: [
      { id: 'basics', title: 'The track', open: true, ask: 'How many lanes, and what it is built from.', icon: 'pin', groups: ['basics'] },
      {
        id: 'length',
        title: 'Length',
        open: true,
        ask: 'How long is a lap? A digital car changes lanes, so every car drives this length: the speed and the distance use it.',
        icon: 'gauge',
        groups: ['length']
      },
      {
        id: 'sectors',
        title: 'Sectors',
        open: true,
        ask: 'Where was a car last seen when the race ended? Name the parts of the track in driving order.',
        icon: 'flag',
        groups: ['sectors']
      },
      { id: 'laps', title: 'Lap timing', open: true, ask: 'What counts as a lap on this track.', icon: 'timing', groups: ['laps'] },
      {
        id: 'extras',
        title: 'Picture and notes',
        optional: true,
        ask: 'A picture for the lists and cards, and your own notes.',
        icon: 'layers',
        groups: ['extras']
      }
    ],
    used: { entity: 'racesetups', key: 'track' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text' },
      { key: 'lanes', group: 'basics', label: 'Number of lanes', type: 'number', min: 1, step: 1 },
      // (SlotForge Grid, impact study §2) the grid: how many cars race at once on this track, apart from its physical lanes
      {
        key: 'cars',
        group: 'basics',
        label: 'Cars that race at once',
        type: 'number',
        min: 1,
        max: 39,
        step: 1,
        optional: true,
        hint: 'A digital car changes lanes, so a race can have more cars than the track has lanes. Empty: as many cars as lanes. The timing hardware sets the most it can race: oXigen 39, Carrera 8 (6 cars, ghost and pace car).'
      },
      { key: 'scale', group: 'basics', label: 'Scale', type: 'choice', options: ['1:24', '1:32', '1:43', 'HO'], allowOther: true },
      { key: 'surface', group: 'basics', label: 'Track Surface', type: 'text' },
      {
        key: 'length',
        group: 'length',
        label: 'Track length (metres)',
        labelFt: 'Track length (feet)',
        unit: 'm',
        type: 'tracklength',
        optional: true,
        optionalMark: false, // (2.4.0: the sheet says "Missing" when it is empty; "(optional)" beside it said the opposite)
        hint: 'The length of a lap. A digital car changes lanes, so every car drives this length (Grid has no lane lengths).'
      },
      {
        key: 'sectors',
        group: 'sectors',
        label: 'Number of sectors',
        type: 'number',
        min: 0,
        max: 12,
        step: 1,
        optional: true,
        hint: 'Sector 1 starts at the timing line, and the sectors follow in the order the cars drive them. When a race ends before every car has finished (the lead car finished, or the Race Director stopped it), the review before Finalize lets you say in which sector each car that did not finish was last seen: of two cars with the same laps, the one in the later sector ranks higher. Empty, 0 or 1 = no sectors.'
      },
      {
        key: 'sectorNames',
        group: 'sectors',
        label: 'Names of the sectors (optional)',
        type: 'text',
        optional: true,
        hint: 'One name per sector, in driving order, separated by commas: Start straight, Hairpin, Back straight. A sector without a name is called Sector 3 and so on.'
      },
      {
        key: 'targetLap',
        group: 'laps',
        label: 'Fuel reference lap time',
        type: 'number',
        suffix: 'seconds',
        min: 0,
        optional: true,
        hint: 'A typical clean lap on this track. Used by the Track target calculation in App Settings, by setup previews, and by Fuel Systems for legacy Push & Save. It never rejects, slows or otherwise changes a measured lap. Leave empty when this track has no reference yet.'
      },
      {
        key: 'minLap',
        group: 'laps',
        label: 'Minimum lap time (seconds)',
        type: 'number',
        min: 0,
        optional: true,
        hint: 'A shorter lap does not count: its time goes into the next lap. On every timing hardware: oXigen controllers on firmware 4.15 or later hold it themselves, Grid does it for the others and for Carrera; Scalextric Pro drops it in the powerbase (never below 2 s).'
      },
      {
        key: 'maxLap',
        group: 'laps',
        label: 'Maximum lap time (seconds)',
        type: 'number',
        min: 0,
        optional: true,
        hint: 'A slower lap still counts as a lap, but not for best laps and records.'
      },
      // (Scalextric Pro) the speed trap: the powerbase times a car at the line and again at its second sensor (arclaps.ts speedTrap)
      {
        key: 'trapCm',
        group: 'laps',
        label: 'Distance from the line to the second sensor (centimetres)',
        type: 'number',
        suffix: 'cm',
        full: true,
        min: 0,
        step: 0.1,
        optional: true,
        optionalMark: false,
        showIf: CAN({ speedTrap: [true] }),
        hint: "Scalextric Pro: measure along the track, from the finish line to the powerbase's second sensor. Each lap then gets the car's speed at the line (the speed trap). Empty: no speed trap."
      },
      {
        key: 'deslotTime',
        group: 'laps',
        label: 'Deslot time (seconds)',
        type: 'number',
        min: 0,
        optional: true,
        hint: 'Carrera, Scalextric Pro, or laps counted by hand: a lap slower than this counts as a deslot (on Scalextric Pro never a lap in which a crossing may have been missed). oXigen does not need it: the car says when it leaves the slot. In a race with a Damage System a deslot gives the car damage points (set under Race Setup > Damage Systems). Empty or 0 = no automatic deslots from slow laps.'
      },
      // (SlotForge Grid, docs/previews/race-review-controls.html 10 A) how the dongle counts a lap in the pit lane: it depends on how this track's
      // pit lane is built, so every track has its own (oxigenlink.ts sends it for the track of the race)
      {
        key: 'oxPitLaps',
        group: 'laps',
        label: 'Laps in the pit lane (oXigen)',
        ui: 'seg',
        full: true,
        type: 'select',
        default: 'entry',
        options: [
          ['entry', 'Count at the pit entry'],
          ['exit', 'Count at the pit exit'],
          ['none', 'Do not count']
        ],
        showIf: CAN({ pitLapRule: [true] }),
        hint: 'Where the pit lane leaves the track before the line, a car in the pit lane still gets its lap. Do not count: every pit stop costs a lap. A new track starts at "Count at the pit entry".'
      },
      { key: 'picture', group: 'extras', label: 'Picture', type: 'image', optional: true },
      { key: 'notes', group: 'extras', label: 'Notes', type: 'longtext', optional: true }
    ]
  },
  slotcars: {
    label: 'Slot car',
    plural: 'Slotcars',
    title: ['brand', 'manufacturer', 'model'],
    image: 'picture',
    gallery: 'extraPictures',
    card: ['scale', 'motor', 'tyres', 'lapsDriven'], // (1.30.0: the Statistics folder has the service interval, Laps Driven, Laps Since Last Interval, Last Serviced and (in the form) the Mileage)
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    // (2.4.0, "Build Sheet") the form as a Tech Sheet: the car, motor and gearing, pictures, service
    rail: [
      {
        id: 'basics',
        title: 'The car',
        open: true,
        ask: 'What it is and how it looks: this is how it shows on the grid and the screens.',
        icon: 'car',
        groups: ['basics']
      },
      {
        id: 'technical',
        title: 'Motor and gearing',
        open: true,
        ask: 'What is fitted, and how the race systems treat this car.',
        icon: 'gauge',
        groups: ['technical']
      },
      {
        id: 'pictures',
        title: 'Pictures',
        ask: 'The main picture, and more of the chassis and parts.',
        icon: 'layers',
        groups: ['pictures']
      },
      {
        id: 'stats',
        title: 'Service',
        ask: 'How often the car needs a look, the laps it has driven, and its best laps.',
        icon: 'garage',
        groups: ['stats']
      }
    ],
    groups: [
      { id: 'basics', title: 'Basics', note: 'Brand, manufacturer, model and scale', open: true },
      { id: 'technical', title: 'Technical details', note: 'Motor, tyres, gearing and weight', open: true },
      { id: 'pictures', title: 'Pictures', note: 'The main picture, and more pictures of the chassis and parts' },
      {
        id: 'stats',
        title: 'Statistics',
        note: 'The service interval, the services done, and the laps, mileage, wins and best laps counted from your races'
      }
    ],
    fields: [
      {
        key: 'raceClass',
        group: 'basics',
        label: 'Race Class',
        type: 'ref',
        ref: 'raceclasses',
        createClass: true,
        blank: 'No class selected',
        hint: 'Label this car, for example GT3 or Prototype. Choose a class or create one here. Multi-Class setups list the classes used by your slotcars, then assign drivers to them. On Home, a driver can only choose a car in their assigned class.'
      },
      { key: 'brand', group: 'basics', label: 'Brand', type: 'text' },
      { key: 'manufacturer', group: 'basics', label: 'Manufacturer', type: 'text' },
      { key: 'model', group: 'basics', label: 'Model', type: 'text' },
      { key: 'number', group: 'basics', label: 'Race number', type: 'text', maxLength: 3, optional: true },
      {
        key: 'colour',
        group: 'basics',
        label: 'Body colour',
        type: 'color',
        optional: true,
        hint: 'The colour of the car when it is drawn on its card.'
      },
      {
        key: 'availability',
        group: 'basics',
        label: 'Can it race?',
        type: 'select',
        default: '',
        options: [
          ['', 'Available'],
          ['Kept for one driver', 'Kept for one driver'],
          ['Out for repair', 'Out for repair']
        ]
      },
      { key: 'scale', group: 'basics', label: 'Scale', type: 'choice', options: ['1:24', '1:32', '1:43', 'HO'], allowOther: true },
      { key: 'motor', group: 'technical', label: 'Motor', type: 'text' },
      { key: 'tyres', group: 'technical', label: 'Tyres', type: 'text' },
      {
        key: 'tyreCompound',
        group: 'technical',
        label: 'Tyre choice (for the Weather System)',
        type: 'select',
        default: Wx.DEFAULT_TYRE,
        options: Wx.TYRES.map((t: SF.TyreDef) => [t.code, `${t.name} (${t.code})`]),
        hint: 'The tyre this car races on (when the track is dry, in a race with a Weather System). There a pit stop changes it to Wet (or Intermediate) when it rains, and back to this one when the track is dry again. The Race Director can give a car another tyre during any race (in the Tyre Change folder), for that race only or here too.'
      },
      {
        key: 'damageFactor',
        group: 'technical',
        label: 'Damage factor (for the Damage System)',
        type: 'number',
        min: 0,
        step: 'any',
        default: 1,
        optional: true,
        hint: '1 = like the other cars. A fragile car collects damage points faster (1.5: half as many again), a sturdy one slower (0.5); 0 = it never takes damage. Only used in a race with a Damage System.'
      },
      {
        key: 'failureFactor',
        group: 'technical',
        label: 'Failure factor (for Car Failures)',
        type: 'number',
        min: 0,
        step: 'any',
        default: 1,
        optional: true,
        hint: '1 = like the other cars. A tired old car has more failures (2: twice the chance of every failure), a reliable one fewer (0.5); 0 = it never has a failure. Only used in a race with a Damage System that has Car Failures switched on.'
      },
      { key: 'gearing', group: 'technical', label: 'Gearing', type: 'text' },
      { key: 'weight', group: 'technical', label: 'Weight', type: 'text' },
      // SlotForge Grid, phase 7 (Carrera): what the car's chip was programmed to (J words 0/1/2, 0-15), kept by the Garage's Program car
      // action (renderer/garage.ts, database/garageactions.ts). The car's system and chip are the Paddock fields digitalSystem/chip
      {
        key: 'carreraSpeed',
        group: 'technical',
        label: 'Carrera speed (programmed, 0-15)',
        type: 'number',
        min: 0,
        max: 15,
        step: 1,
        optional: true,
        hint: 'The top speed this Carrera Digital car was programmed to, 0-15 (the Control Unit shows 10 levels). Program car in the Garage (the More menu of the car) writes it to the car and keeps it here; type it yourself if you set it with the keys of the Control Unit. Empty: not known.'
      },
      {
        key: 'carreraBrake',
        group: 'technical',
        label: 'Carrera brake (programmed, 0-15)',
        type: 'number',
        min: 0,
        max: 15,
        step: 1,
        optional: true,
        hint: 'The brake this Carrera Digital car was programmed to, 0-15 (the Control Unit shows 10 levels). Program car in the Garage writes it to the car and keeps it here. Empty: not known.'
      },
      {
        key: 'carreraTank',
        group: 'technical',
        label: 'Carrera tank (programmed, 0-15)',
        type: 'number',
        min: 0,
        max: 15,
        step: 1,
        optional: true,
        hint: 'The tank size this Carrera Digital car was programmed to, 0-15, for the fuel mode of the Control Unit. Program car in the Garage writes it to the car and keeps it here. Empty: not known.'
      },
      {
        key: 'carreraProgrammed',
        group: 'technical',
        label: 'Carrera programmed',
        type: 'datetime',
        automatic: true,
        hint: 'When Program car in the Garage last wrote to this car (Never until then).'
      },
      { key: 'picture', group: 'pictures', label: 'Main picture', type: 'image', optional: true },
      { key: 'extraPictures', group: 'pictures', label: 'More pictures (chassis, parts list…)', type: 'gallery', optional: true },
      {
        key: 'serviceInterval',
        group: 'stats',
        label: 'Service Interval',
        type: 'number',
        min: 1,
        step: 1,
        optional: true,
        hint: 'The number of laps after which this car needs servicing. Leave it empty for no service interval.'
      },
      {
        key: 'lapsDriven',
        group: 'stats',
        label: 'Laps Driven',
        type: 'number',
        min: 0,
        step: 1,
        default: 0,
        hint: 'Every lap saved with this car is counted from your races. You can also type the number yourself, for example for an old car that has driven laps already: it counts on from there. Laps Since Last Interval and the mileage do not change with it.'
      },
      {
        key: 'lapsSinceService',
        group: 'stats',
        label: 'Laps Since Last Interval',
        type: 'number',
        automatic: true,
        reset: true,
        hint: 'The laps saved with this car since it was last serviced. Press Reset when you have serviced the car: the count starts again at 0 (when you save).'
      },
      {
        key: 'serviceDate',
        group: 'stats',
        label: 'Last Serviced',
        type: 'datetime',
        automatic: true,
        hint: 'The day you pressed Reset (Never until then).'
      },
      {
        key: 'servicesDone',
        group: 'stats',
        label: 'Services Done',
        type: 'number',
        automatic: true,
        hint: 'How many times you pressed Reset when you saved. A car that was serviced before this count existed counts as 1.'
      }
    ]
  },
  drivers: {
    label: 'Driver',
    plural: 'Drivers',
    title: ['name'],
    image: 'avatar',
    card: ['nickname', 'callsign', 'flag'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, nickname and the three-letter callsign', open: true },
      { id: 'virtualrival', title: 'Virtual Rival', note: 'The recorded sequence loaded when this virtual driver is selected', open: true },
      { id: 'personal', title: 'Personal details', note: 'Date of birth and country flag', open: true },
      { id: 'avatar', title: 'Avatar', note: 'The picture on driver cards and timing screens' }
    ],
    // (2.4.0, SlotForgeRestyle.md "Driver Sheet") the form as a sheet with a rail; its record from the saved results goes on top
    rail: [
      {
        id: 'basics',
        title: 'The driver',
        open: true,
        ask: 'How the name shows on the grid and the timing screens.',
        icon: 'driver',
        groups: ['basics']
      },
      {
        id: 'personal',
        title: 'Personal',
        open: true,
        ask: 'For the flag on the screens and the birthday on Home.',
        icon: 'flag',
        groups: ['personal']
      },
      {
        id: 'avatar',
        title: 'Helmet and picture',
        open: true,
        ask: 'The picture on driver cards and timing screens.',
        icon: 'layers',
        groups: ['avatar']
      },
      {
        id: 'virtualrival',
        title: 'Virtual Rival',
        optional: true,
        open: true,
        ask: 'The recorded sequence loaded when this virtual driver is selected.',
        icon: 'bolt',
        groups: ['virtualrival']
      }
    ],
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text' },
      { key: 'nickname', group: 'basics', label: 'Nickname', type: 'text' },
      {
        key: 'callsign',
        group: 'basics',
        label: 'Callsign',
        type: 'text',
        maxLength: 3,
        uppercase: true,
        hint: 'Three letters for the timing screens, for example ANN.'
      },
      {
        key: 'color',
        group: 'basics',
        label: 'Colour',
        type: 'color',
        optional: true,
        hint: 'The colour of this driver on their card and helmet in the Database.'
      },
      {
        key: 'retired',
        group: 'basics',
        label: 'Still racing?',
        type: 'select',
        default: '',
        options: [
          ['', 'Racing'],
          ['retired', 'Retired: kept in the results, not offered for a race']
        ]
      },
      {
        key: 'driverType',
        group: 'basics',
        label: 'Driver type',
        type: 'select',
        default: 'human',
        options: [
          ['human', 'Human'],
          ['virtual', 'Virtual']
        ],
        hint: 'Choose a virtual driver in a Home lane row, then choose its Rival Setup instead of a car. Its replay ignores the laps of the device. Use a separate identity to keep human records unchanged.'
      },
      {
        key: 'raceClass',
        group: 'basics',
        label: 'Default racing class (physical racing)',
        type: 'ref',
        ref: 'raceclasses',
        showIf: [{ driverType: ['human', ''] }],
        hint: 'Used by Multi-Class Systems that assign classes by driver. Virtual replays do not earn class points.'
      },
      // (SlotForge Grid, oXigen speed effects O8, preview option A) the driver's level: it caps the car on oXigen when the race setup uses the levels
      {
        key: 'level',
        group: 'basics',
        label: 'Level (oXigen)',
        type: 'select',
        default: '',
        options: [
          ['', 'None (full speed)'],
          ['kid', 'Kid'],
          ['rookie', 'Rookie'],
          ['club', 'Club'],
          ['pro', 'Pro']
        ],
        showIf: [{ driverType: ['human', ''] }],
        hint: "Kid 50 % with a minimum speed of 8 %, Rookie 75 %, Club 90 %, Pro 100 % (App Settings › Timing Hardware › oXigen). Used when the race setup uses the drivers' levels (Car control); Home can change it for one race."
      },
      // (SlotForge Grid, docs/previews/fixed-controller-id.html) the driver's own controller, a field per system (renderer/fixedids.ts)
      {
        key: 'oxigenId',
        group: 'basics',
        label: 'Controller ID (oXigen)',
        type: 'select',
        default: '',
        options: [['', 'None: any controller'], ...Array.from({ length: 39 }, (_, k): [string, string] => [String(k + 1), String(k + 1)])],
        showIf: [{ device: OX, driverType: ['human', ''] }],
        hint: 'The controller this driver always uses. Grid puts the driver on it by itself. Two drivers may have the same one: Home asks when they race together.'
      },
      {
        key: 'carreraId',
        group: 'basics',
        label: 'Address (Carrera)',
        type: 'select',
        default: '',
        options: [['', 'None: any address'], ...Array.from({ length: 6 }, (_, k): [string, string] => [String(k + 1), String(k + 1)])],
        showIf: [{ device: CU, driverType: ['human', ''] }],
        hint: 'The car address this driver always uses. Grid puts the driver on it by itself. Two drivers may have the same one: Home asks when they race together.'
      },
      {
        key: 'arcproId',
        group: 'basics',
        label: 'Car ID (Scalextric Pro)',
        type: 'select',
        default: '',
        options: [['', 'None: any car ID'], ...Array.from({ length: 6 }, (_, k): [string, string] => [String(k + 1), String(k + 1)])],
        showIf: [{ device: AP, driverType: ['human', ''] }],
        hint: 'The car ID this driver always uses. Grid puts the driver on it by itself. Two drivers may have the same one: Home asks when they race together.'
      },
      {
        key: 'arcCurve',
        group: 'basics',
        label: 'Throttle curve (Scalextric Pro)',
        type: 'select',
        default: 'straight',
        options: [
          ['straight', 'Straight'],
          ['gentle', 'Gentle'],
          ['soft', 'Very gentle'],
          ['direct', 'Direct']
        ],
        showIf: [{ device: AP, driverType: ['human', ''] }],
        hint: 'How the car reacts to the trigger. Gentle: more feeling in slow corners. Very gentle: for children and slippery tracks. Direct: a lot of power early. Full trigger is always full power. Grid writes it before the race; who takes over a car during a race keeps its curve.'
      },
      {
        key: 'virtualRivalSystem',
        group: 'virtualrival',
        label: 'Virtual Rival System',
        type: 'ref',
        ref: 'virtualrivalsystems',
        showIf: [{ driverType: ['virtual'] }],
        hint: 'Selecting this driver on Home loads this system. Create or edit systems under Race Setup > Virtual Rival Systems.'
      },
      { key: 'dateOfBirth', group: 'personal', label: 'Date of birth', type: 'date' },
      { key: 'flag', group: 'personal', label: 'Country flag', type: 'country' },
      { key: 'avatar', group: 'avatar', label: 'Avatar', type: 'image' }
    ]
  },
  // Teams (1.8.0): a group of drivers with a name and a picture. A driver can be in more than one team. A team races in a lane, or in a heat, instead of a single driver.
  teams: {
    label: 'Team',
    plural: 'Teams',
    title: ['name'],
    image: 'picture',
    card: ['drivers'],
    groups: [
      { id: 'basics', title: 'Basics', note: 'The name and the drivers of the team', open: true },
      { id: 'picture', title: 'Picture', note: 'The team picture on the timing screens' }
    ],
    // (2.4.0, SlotForgeRestyle.md "Team Sheet") the form as a sheet with a rail
    rail: [
      {
        id: 'basics',
        title: 'The team',
        open: true,
        ask: 'The name, the drivers and the class of the team.',
        icon: 'users',
        groups: ['basics']
      },
      {
        id: 'picture',
        title: 'Team picture',
        open: true,
        ask: 'The team picture on the timing screens.',
        icon: 'layers',
        groups: ['picture']
      }
    ],
    fields: [
      {
        key: 'raceClass',
        group: 'basics',
        label: 'Default racing class',
        type: 'ref',
        ref: 'raceclasses',
        blank: 'Choose on Home',
        hint: 'Used by Multi-Class Systems that assign classes by team.'
      },
      { key: 'name', group: 'basics', label: 'Team name', type: 'text' },
      {
        key: 'drivers',
        group: 'basics',
        label: 'Drivers of the team',
        type: 'members',
        ref: 'drivers',
        hint: 'In the order they take their turn. A driver can be in more than one team.'
      },
      { key: 'picture', group: 'picture', label: 'Team picture', type: 'image' }
    ]
  },
  racesetups: {
    label: 'Race setup',
    plural: 'Race setups',
    title: ['name'],
    extra: false,
    linked: false,
    // short list view, and grid cards that show the picture of the setup's track ('@limit' = laps or time, worked out by the screen)
    list: ['name', 'track', 'sessionType', '@limit'],
    card: ['sessionType', 'track', '@limit'],
    imageFrom: 'track',
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'session', title: 'Session', note: 'Name, kind of session and track', open: true, bare: true },
      { id: 'length', title: 'Length', note: 'When the race is over, and who wins', open: true },
      { id: 'rounds', title: 'Rounds', note: 'How many rounds, how long each is, and the break between them', open: true },
      { id: 'heats', title: 'Heats', note: 'Who races, how the heats are planned and when they start', open: true },
      { id: 'scoring', title: 'Points and finals', note: 'How the heats are added up, and the finals after them', open: true },
      { id: 'lights', title: 'Start lights', note: 'All five on, then out after a random wait between these two times', open: true },
      // (SlotForge Grid, docs/previews/carrera-start-lights.html A) the Carrera Control Unit runs its own lights
      { id: 'culights', title: 'Start lights', note: 'Who runs the lights, and how a start goes', open: true },
      {
        id: 'start',
        title: 'The first lap and a red flag',
        note: 'What the first lap counts as, and what happens when the race is stopped',
        open: true
      },
      {
        id: 'call',
        title: 'Track Call and the yellow flag',
        note: "A controller's call button, and what the cars do under the flags",
        open: true
      },
      {
        id: 'cuflags',
        title: 'Flags on a Carrera track',
        note: "What the Race Director's flags do, and the one button of the Control Unit the race can follow",
        open: true
      },
      {
        id: 'endurance',
        title: 'Driver swaps',
        note: 'When a team swaps drivers in the pits, who steps in, and what a swap that is not made costs'
      },
      { id: 'service', title: 'Pits and service', note: 'When a car is in the pits, and an optional timed stop for working on it' },
      { id: 'rules', title: 'Race systems', note: 'A system for each part, and whether it is on at the start' },
      { id: 'screens', title: 'Screen and sound', note: 'Race screen layouts and the Audio Set' },
      {
        id: 'trackmate',
        title: 'Car control',
        note: 'How the race systems slow the cars, and the ghost car SlotForge drives'
      },
      { id: 'pacecar', title: 'Pace car', note: 'A real car leads the field while the Safety Car is out', open: true }
    ],
    // The form of a race setup has a rail (1.71.0, renderer/railform.js): the sections that the person sees, in this order. A section is made of one or more of the groups above (Advanced holds four: the
    // timing hardware and the SlotForge box). ask: what the section answers, shown while it is open; icon: the picture on its row; open: open when the form opens;
    // optional: it is listed under "Only if you need it". Nothing here changes where a setting is stored: a setting still says which group it is in.
    rail: [
      {
        id: 'race',
        title: 'The race',
        ask: 'What kind of race, where, and how long?',
        icon: 'racesetups',
        open: true,
        groups: ['session', 'length']
      },
      {
        id: 'rounds',
        title: 'Rounds',
        ask: 'How many rounds, how long is each, and how long is the break?',
        icon: 'layers',
        open: true,
        groups: ['rounds']
      },
      {
        id: 'heats',
        title: 'Heats',
        ask: 'Who races together, and how are the heats added up?',
        icon: 'layers',
        open: true,
        groups: ['heats', 'scoring']
      },
      {
        id: 'start',
        title: 'Start and flags',
        ask: 'How does the race start, and what do a red flag and Track Call do?',
        icon: 'board',
        open: true,
        groups: ['lights', 'culights', 'start', 'call', 'cuflags']
      },
      { id: 'endurance', title: 'Driver swaps', ask: 'When do the drivers of a team swap?', icon: 'rotation', groups: ['endurance'] },
      {
        id: 'rules',
        title: 'Race systems',
        ask: 'Which systems does this race use, and are they on at the start?',
        icon: 'shield',
        groups: ['rules']
      },
      { id: 'screens', title: 'Screen and sound', ask: 'What do the race screens show and say?', icon: 'screen', groups: ['screens'] },
      {
        id: 'service',
        title: 'Pits and service',
        ask: 'When is a car in the pits, and can it be worked on?',
        icon: 'sliders',
        optional: true,
        groups: ['service']
      },
      {
        id: 'advanced',
        title: 'Car control',
        ask: 'Do damage, failures, an empty tank and Balance of Power slow the cars themselves? Is there a ghost car?',
        icon: 'sliders',
        optional: true,
        groups: ['trackmate', 'pacecar']
      }
    ],
    // showIf: the field is shown when ANY listed condition matches (each condition: all its keys match).
    fields: [
      { key: 'name', group: 'session', label: 'Name', type: 'text', placeholder: 'Name this race setup' },
      // (2.7.1) Qualy Shootout: qualifying in rounds (renderer/heats/shootout.ts)
      {
        key: 'shootRounds',
        group: 'rounds',
        label: 'Minutes of each round',
        ui: 'boxes',
        boxWord: 'round',
        type: 'numberlist',
        default: '5, 5, 3',
        showIf: [{ sessionType: ['shootout'] }],
        hint: "One box for each round, the first round first: 5, 5, 3 is three rounds, the last one of three minutes. Use + and - to add or take away a round (up to 10). Each round is a timed qualifying: a car finishes the lap it is on when the time is up. Each driver's fastest lap of all rounds counts."
      },
      {
        key: 'shootBreak',
        group: 'rounds',
        label: 'Break between rounds (seconds)',
        type: 'number',
        default: 120,
        min: 0,
        showIf: [{ sessionType: ['shootout'] }],
        hint: 'After a round the race screen shows the next round, its drivers and the times so far, and counts down. 0 is no break timer: the next round waits until you press Start. Start (or Space) always starts the next round at once.'
      },
      {
        key: 'shootBreakAuto',
        group: 'rounds',
        label: 'The start lights begin by themselves when the break is over',
        ui: 'switch',
        on: 'yes',
        type: 'select',
        default: 'no',
        options: [
          ['no', 'No'],
          ['yes', 'Yes']
        ],
        showIf: [{ sessionType: ['shootout'] }],
        hint: 'Off: you press Start for the next round. Only used when there is a break (above).'
      },
      {
        key: 'sessionType',
        group: 'session',
        label: 'Session type',
        ask: 'Kind of session',
        ui: 'kind',
        type: 'select',
        default: 'race',
        options: [
          ['practice', 'Free practice'],
          ['qualifying', 'Qualifying'],
          ['shootout', 'Qualy Shootout'],
          ['race', 'Race'],
          ['heats', 'Heat-based race'],
          ['endurance', 'Endurance Race'],
          ['tokens', 'Time Token Session'],
          ['solo', 'Solo']
        ],
        hint: 'Each kind shows only its own settings. Heats and Endurance are races too: in heats, or with teams that swap drivers.'
      },
      {
        key: 'track',
        group: 'session',
        label: 'Track',
        type: 'ref',
        ref: 'tracks',
        featured: true,
        hint: 'How many cars race comes from its Cars that race at once.'
      },
      {
        key: 'tokenSystem',
        group: 'session',
        label: 'Time Token profile',
        type: 'ref',
        ref: 'tokensystems',
        blank: 'Club default',
        tone: 'tokens',
        showIf: [{ sessionType: ['tokens'] }],
        hint: 'The time buttons, the warning and the colours of the token clocks. Make profiles under Race Setup > Time Tokens; the Club default is used when none is chosen.'
      },
      {
        key: 'participants',
        group: 'heats',
        label: 'The heats are raced by',
        ui: 'seg',
        type: 'select',
        default: 'drivers',
        options: [
          ['drivers', 'Drivers'],
          ['teams', 'Teams']
        ],
        showIf: [{ sessionType: ['heats'] }],
        hint: 'Teams are made under Database > Teams. On Home you choose the teams (a car is optional), and the drivers of a team take turns, one driver in every heat.'
      },
      {
        key: 'heatCars',
        group: 'heats',
        label: 'The cars',
        ui: 'cards',
        type: 'select',
        default: 'driver',
        options: [
          ['driver', 'Every driver brings a car', 'Each driver races their own car in every heat.'],
          [
            'lanes',
            'Swap Seats',
            'Each car slot (controller) has its own car. The drivers move from car to car over the heats, so they drive every car.'
          ]
        ],
        showIf: [{ sessionType: ['heats'] }],
        hint: 'Swap Seats: you choose the car of every car slot on Home, and the drivers have no car of their own. The heat plan shares the cars out as evenly as it can: with as many heats per driver as there are cars in a heat, every driver drives every car once. Not with a Multi-Class System or virtual rivals.'
      },
      {
        key: 'teamDriver',
        group: 'heats',
        label: 'Which driver of a team drives a heat',
        ui: 'seg',
        type: 'select',
        default: 'order',
        options: [
          ['order', 'In turn'],
          ['random', 'By lot'],
          ['chosen', 'I choose']
        ],
        showIf: HEATED(),
        hint: 'In turn follows the order of the team in the database. By lot picks the driver who drove the fewest heats. I choose lets you pick before every heat (the next one in turn is suggested). Only used when the participants are teams.'
      },
      {
        key: 'heatPlan',
        group: 'heats',
        label: 'How the heats are planned',
        ui: 'cards',
        type: 'select',
        default: 'manual',
        options: [
          ['manual', 'A number I choose', 'You set how many heats there are.'],
          ['perdriver', 'Same for every driver', 'You set how many heats each driver races.'],
          ['roundrobin', 'Everyone meets everyone', 'Round robin: every pair of drivers races together.']
        ],
        showIf: HEATED(),
        hint: 'The plan is shown on the Home tab before you start, and that is the plan that is raced.'
      },
      {
        key: 'heats',
        group: 'heats',
        label: 'Number of heats',
        type: 'number',
        default: 3,
        showIf: HEATED({ heatPlan: ['manual'] }),
        hint: 'The drivers are spread over the heats, so every driver races about the same number of heats: if the heats do not divide evenly over the drivers, some drivers race one heat more (the Home tab shows who).'
      },
      {
        key: 'heatsEach',
        group: 'heats',
        label: 'Heats per driver',
        type: 'number',
        default: 3,
        min: 1,
        showIf: HEATED({ heatPlan: ['perdriver'] }),
        hint: 'Every driver races exactly this many heats. The number of heats follows: with 7 drivers, 4 cars in a heat and 3 heats each there are 6 heats (21 places), some of them with one car fewer.'
      },
      {
        key: 'heatEven',
        group: 'heats',
        label: 'Give everyone the same number of heats',
        ui: 'switch',
        on: 'yes',
        type: 'select',
        default: 'no',
        options: [
          ['no', 'No'],
          ['yes', 'Yes']
        ],
        showIf: HEATED({ heatPlan: ['roundrobin'] }),
        hint: 'Off: the fewest heats that make every pair meet. A round robin often gives some drivers one heat more than others, and the overall result adds the heats up. On adds a few heats until everyone has raced as many as the busiest driver.'
      },
      {
        key: 'heatSeeding',
        group: 'heats',
        label: 'Who races together',
        ui: 'seg',
        full: true,
        type: 'select',
        default: 'random',
        options: [
          ['random', 'Shuffled'],
          ['mixed', 'Mixed fast and slow'],
          ['speed', 'Fastest together, best heat last']
        ],
        showIf: HEATED({ heatPlan: ['manual', 'perdriver'] }),
        hint: 'Mixed fast and slow and Fastest together use the latest qualifying on this track (Home tells you when there is none: then the drivers are shuffled). Drivers who did not take part come last. Round robin always shuffles.'
      },
      {
        key: 'breakSeconds',
        group: 'heats',
        label: 'Break between heats (seconds)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: HEATED(),
        hint: 'After a heat the race waits this long before the next heat can start, and counts down on the race screen (the Race Info widget and the phone page show "next heat in 1:30"). 0 is no break timer: the race just waits until you press Start, as before. Start (or Space) always starts the next heat at once, also during the break.'
      },
      {
        key: 'breakAuto',
        group: 'heats',
        label: 'The start lights begin by themselves when the break is over',
        ui: 'switch',
        on: 'yes',
        type: 'select',
        default: 'no',
        options: [
          ['no', 'No'],
          ['yes', 'Yes']
        ],
        showIf: HEATED(),
        hint: 'Off: you press Start for the next heat. Only used when there is a break (above). On runs the same start as pressing Start: the pre-race call (if the race has an audio set) and the lights. Stop still ends the race.'
      },
      {
        key: 'practiceBy',
        group: 'length',
        label: 'The practice is over',
        ui: 'seg',
        type: 'select',
        default: 'none',
        options: [
          ['none', 'When I stop it'],
          ['time', 'After a time']
        ],
        showIf: [{ sessionType: ['practice'] }],
        hint: 'After a time: when the time is up each car finishes the lap it is driving, and the practice ends at the latest one minute later. You can always end it sooner with Finish practice.'
      },
      {
        key: 'raceBy',
        group: 'length',
        label: 'The race is over after',
        ui: 'seg',
        type: 'select',
        default: 'laps',
        options: [
          ['laps', 'Laps'],
          ['time', 'Time'],
          ['distance', 'Distance']
        ],
        showIf: [{ sessionType: ['race'] }],
        hint: 'Time: every car finishes on its next crossing of the line after the time is up (that lap still counts), and the most laps wins (with equal laps, the lowest total time). Distance needs the length of the track (Database > Tracks).'
      },
      {
        key: 'enduranceBy',
        group: 'length',
        label: 'The race is over after',
        ui: 'seg',
        offer: ['laps', 'time', 'distance'],
        type: 'select',
        default: 'time',
        options: [
          ['time', 'Time'],
          ['laps', 'Laps'],
          ['distance', 'Distance'],
          ['heats', 'Heats (the Format Heats)']
        ],
        showIf: [{ sessionType: ['endurance'], enduranceBy: ['time', 'laps', 'distance', ''] }],
        hint: 'In a race with driver swaps the participants are teams. The drivers of a team swap in the pits and drive the same car. The team races from start to finish and swaps as often as the rules under Driver swaps say. (A race in heats with swaps is the Format Heats.)'
      },
      {
        key: 'heatBy',
        group: 'length',
        label: 'Each heat is over after',
        ui: 'seg',
        type: 'select',
        default: 'laps',
        options: [
          ['laps', 'Laps'],
          ['time', 'Time'],
          ['distance', 'Distance']
        ],
        showIf: HEATED(),
        hint: 'Time: every heat runs for the same time. Distance needs the length of the track (Database > Tracks).'
      },
      {
        key: 'laps',
        group: 'length',
        label: 'Number of laps',
        type: 'number',
        default: 10,
        showIf: [
          { sessionType: ['race'], raceBy: ['laps', ''] },
          { sessionType: ['endurance'], enduranceBy: ['laps'] },
          ...HEATED({ heatBy: ['laps'] })
        ]
      },
      {
        key: 'distance',
        group: 'length',
        label: 'Distance of the race (metres)',
        labelFt: 'Distance of the race (feet)',
        unit: 'm',
        type: 'number',
        default: 100,
        min: 1,
        showIf: DIST(),
        hint: 'What every car drives (in a heat race: every heat). The laps follow from the track length: a track of 10 m drives 10 laps for 100 m. The race ends for a car at the line it crosses after it has driven the distance.'
      },
      {
        key: 'distanceRound',
        group: 'length',
        label: 'A distance that is not a whole number of laps',
        type: 'select',
        default: 'up',
        showIf: DIST(),
        options: [
          ['up', 'Drive on to the line after it (at least the distance)'],
          ['nearest', 'Round to the nearest lap (a little more or less than the distance)']
        ],
        hint: 'A car is only seen when it crosses the line, so it drives whole laps. At least the distance: 100 m on a track of 10.5 m is 10 laps (105 m). The nearest lap: 9.52 laps is 10 laps, and 9.4 laps is 9.'
      },
      {
        key: 'distanceMax',
        group: 'length',
        label: 'The race may take at most (minutes, 0 = no limit)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: DIST(),
        hint: 'A safety net: when the time is up every car finishes at its next crossing of the line, and the cars are ranked by the distance they have driven. 0 means the race lasts until the distance is driven.'
      },
      {
        key: 'duration',
        group: 'length',
        label: 'Duration (minutes)',
        type: 'number',
        default: 5,
        showIf: [
          { sessionType: ['qualifying'] },
          { sessionType: ['practice'], practiceBy: ['time'] },
          { sessionType: ['race'], raceBy: ['time'] },
          { sessionType: ['endurance'], enduranceBy: ['time'] },
          ...HEATED({ heatBy: ['time'] })
        ]
      },
      {
        key: 'compareBy',
        group: 'length',
        label: 'Cars are compared by',
        ui: 'seg',
        type: 'select',
        default: 'laps',
        options: [
          ['laps', 'Laps'],
          ['distance', 'Distance']
        ],
        showIf: [
          { sessionType: ['race'], raceBy: ['time'] },
          { sessionType: ['endurance'], enduranceBy: ['time'] },
          ...HEATED({ heatBy: ['time'] })
        ],
        hint: 'Laps: the car with the most laps wins. Distance: the car that drove the furthest wins (laps times the length of the track, so the track needs a length in the Database). With the same laps or distance, the shortest time wins.'
      },
      {
        key: 'endRule',
        group: 'length',
        label: 'The race ends',
        ui: 'seg',
        full: true,
        type: 'select',
        default: 'all',
        options: [
          ['all', 'Every car drives all laps'],
          ['lap', 'Everyone finishes their lap'],
          ['leader', 'At once']
        ],
        hint: 'What happens when the winner has finished. Everyone finishes their lap: as in a real race, a car that is laps behind is ranked by the laps it has. At once: laps that are not complete do not count.',
        showIf: [
          { sessionType: ['race'], raceBy: ['laps', 'distance', ''] },
          { sessionType: ['endurance'], enduranceBy: ['laps', 'distance'] },
          ...HEATED({ heatBy: ['laps', 'distance'] })
        ]
      },
      // (SlotForge Grid) one event: practice, qualifying and the race in one setup (raceevent.ts)
      ...(
        [
          ['evPractice', 'Practice before the race (minutes)', 'The same drivers, cars and controllers practice first. 0 = no practice.'],
          [
            'evQualifying',
            'Qualifying before the race (minutes)',
            'The best laps set the starting grid of the race. 0 = no qualifying. Home goes from one part to the next, and you can skip a part there.'
          ]
        ] as const
      ).map(([key, label, hint]) => ({
        key,
        group: 'length',
        label,
        type: 'number',
        default: 0,
        min: 0,
        showIf: [{ sessionType: ['race'] }, { sessionType: ['endurance'], enduranceBy: ['time', 'laps', 'distance', ''] }],
        hint
      })),
      // (SlotForge Grid, docs/previews/carrera-connect-and-join.html 3A) a car hops in during the session: it joins at once (engine.ts
      // R.join); this says what it is in the result. Practice: it always races with its laps
      {
        key: 'cuJoin',
        group: 'length',
        label: 'A car that joins during a race',
        ui: 'seg',
        full: true,
        type: 'select',
        default: 'races',
        options: [
          ['races', 'Races with its laps'],
          ['after', 'Classified after the others'],
          ['timed', 'Timed, not classified']
        ],
        showIf: CAN({ laps: [true] }, [{ sessionType: ['race', 'qualifying'] }]),
        hint: 'On a digital track anyone can hop in: a car that crosses the line during the session is timed from its first crossing and joins the race. The results say the lap it joined.',
        per: [
          {
            if: [{ 'can.controllersOn': [true] }],
            set: {
              hint: 'Anyone can hop in: a controller switched on during the session joins at its first crossing of the line and is timed from there. The results say the lap it joined.'
            }
          }
        ]
      },
      {
        key: 'resultBy',
        group: 'scoring',
        label: 'The overall winner is',
        ui: 'cards',
        offer: ['points', 'laps', 'time'],
        type: 'select',
        default: 'laps',
        options: [
          ['laps', 'Most laps', 'The total laps over the heats that count.'],
          ['points', 'Most points', 'Points for the position in every heat.'],
          ['time', 'Lowest total time', 'The shortest time over the heats that count (for the laps or the distance of the heats).']
        ],
        showIf: HEATED({ heatBy: ['laps', 'distance', ''] }),
        hint: 'Lowest total time is for the laps or the distance of the heats (the winner of a heat is the first to finish); a heat that is not finished ranks below the finished ones, by laps. Most laps is not for heats by distance: choose total time or points. How the heats are added up, and what decides a tie, is set below.'
      },
      {
        key: 'resultByTime',
        group: 'scoring',
        label: 'The overall winner is',
        ui: 'cards',
        offer: ['points', 'lapstime', 'laps'],
        type: 'select',
        default: 'lapstime',
        options: [
          [
            'lapstime',
            'Most laps, then total time',
            'The most laps (or the furthest distance) over the heats; with equal laps, the lowest total time.'
          ],
          ['laps', 'Most laps', 'Only the laps count. A tie is decided by the setting below.'],
          ['points', 'Most points', 'Points for the position in every heat.']
        ],
        showIf: HEATED({ heatBy: ['time'] }),
        hint: 'Heats of a set time. The driver with the most laps (or the furthest distance) over the heats wins, and only when those are equal does the lowest total time decide. Most points: every heat gives points for the position. A tie in Most laps is decided by the setting A tie is decided by. How the heats are added up is set below.'
      },
      {
        key: 'unfinished',
        group: 'scoring',
        label: 'A heat that is not finished',
        type: 'select',
        default: 'below',
        options: [
          ['below', 'The driver ranks below the drivers who finished (by laps)'],
          ['estimate', 'The finish time is estimated from the average lap of the driver']
        ],
        showIf: HEATED({ heatBy: ['laps'], resultBy: ['time'] }),
        hint: 'A heat can end before every car has finished its laps (the race ends when the lead car finishes, you stop it, or a car runs out of fuel). Ranks below: a driver who did not finish every heat that counts is ranked after those who did, by laps. Estimated: the time the driver still needed is the laps that were left at their own average lap, and that estimated time counts like any other (it is marked as an estimate). A car without a lap, that ran out of fuel or that is disqualified has no estimate and ranks below.'
      },
      {
        key: 'points',
        group: 'scoring',
        label: 'Points per position',
        ui: 'boxes',
        type: 'numberlist',
        default: '10, 8, 6, 5, 4, 3, 2, 1',
        showIf: [
          ...HEATED({ heatBy: ['laps', 'distance', ''], resultBy: ['points'] }),
          ...HEATED({ heatBy: ['time'], resultByTime: ['points'] })
        ],
        hint: 'One box for each position, 1st first. For example 10, 8, 6 gives the winner of a heat 10 points, the second 8 and the third 6. Positions further down get nothing. Use + and - to add or take away a position.'
      },
      {
        key: 'fastestBonus',
        group: 'scoring',
        label: 'Bonus points for the fastest lap of a heat',
        type: 'number',
        default: 0,
        min: 0,
        showIf: [
          ...HEATED({ heatBy: ['laps', 'distance', ''], resultBy: ['points'] }),
          ...HEATED({ heatBy: ['time'], resultByTime: ['points'] })
        ],
        hint: 'The driver with the fastest lap of a heat gets these extra points in that heat (0 is no bonus). The bonus is part of the points of the heat, so it also counts when you drop the worst heat or count only the best heats.'
      },
      {
        key: 'countBy',
        group: 'scoring',
        label: 'How the heats are added up',
        ui: 'seg',
        type: 'select',
        default: 'total',
        options: [
          ['total', 'Total'],
          ['average', 'Average'],
          ['best', 'Best heats']
        ],
        showIf: HEATED(),
        hint: 'Total: a driver who races a heat more has an advantage. Average is fair when drivers race a different number of heats (the Home tab shows when they do). Best heats: every driver counts the best few of their heats (you choose how many below), so a bad heat does not matter.'
      },
      {
        key: 'bestHeats',
        group: 'scoring',
        label: 'Heats that count',
        type: 'number',
        default: 2,
        min: 1,
        showIf: HEATED({ countBy: ['best'] }),
        hint: 'The best heats of every driver that count: the best by laps (or by points, for a result by points). A driver who raced fewer heats than this has them all counted, which is less than the others.'
      },
      {
        key: 'dropWorst',
        group: 'scoring',
        label: 'Drop the worst heat',
        ask: 'Drop the worst heat of every driver',
        ui: 'switch',
        on: 'yes',
        type: 'select',
        default: 'no',
        options: [
          ['no', 'No'],
          ['yes', 'Yes']
        ],
        showIf: HEATED(),
        hint: 'Off: every heat counts. On takes away the worst heat of every driver who raced at least two heats, before the rest is counted. A worse heat is one with fewer laps (or fewer points). It is fairest when everybody races the same number of heats.'
      },
      {
        key: 'tieBreak',
        group: 'scoring',
        label: 'A tie is decided by',
        type: 'select',
        default: 'default',
        options: [
          ['default', 'The other measure (laps or points), then the fastest lap'],
          ['bestlap', 'The fastest lap first'],
          ['wins', 'The most heat wins first'],
          ['time', 'The lowest total time first']
        ],
        showIf: HEATED(),
        hint: 'Drivers with the same result are put in this order. The lowest total time is the time of the heats that count, which is only fair for drivers who drove the same number of laps. If they are still equal, the other things follow in the order of the standard.'
      },
      {
        key: 'finals',
        group: 'scoring',
        label: 'Finals after the heats',
        ui: 'seg',
        type: 'select',
        default: 'none',
        options: [
          ['none', 'None'],
          ['a', 'A final'],
          ['ab', 'A and B final']
        ],
        showIf: HEATED(),
        hint: 'None: the heats are the race. After the last heat the best drivers race a final, with as many drivers as race at once on the track (its cars in a heat). A B final is the next group and is raced before the A final. The best-placed driver takes Car 1, the next Car 2 and so on. Who is in a final is only known after the heats, so the Home tab shows a note and no names.'
      },
      {
        key: 'finalMode',
        group: 'scoring',
        label: 'What the finals decide',
        type: 'select',
        default: 'places',
        options: [
          ['places', 'The finals decide the final places: the heat result only decides who is in which final'],
          ['added', 'The result of the final is added to the heat result']
        ],
        showIf: HEATED({ finals: ['a', 'ab'] }),
        hint: 'The first: the final A decides places 1 to 4 (or as many as the cars in a heat), the B final the places after them, the others follow in the order of the heats. The second: what a driver scores in the final (laps, or points from the same list as a heat) is added to the result of the heats. It is not averaged and never dropped. In both cases the drivers of the A final stay above the drivers of the B final.'
      },
      {
        key: 'finalLaps',
        group: 'scoring',
        label: 'Laps in a final (0 = as many as a heat)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: HEATED({ heatBy: ['laps'], finals: ['a', 'ab'] }),
        hint: 'Every final has this many laps. 0 is the same number of laps as a heat.'
      },
      {
        key: 'finalDuration',
        group: 'scoring',
        label: 'Duration of a final in minutes (0 = as long as a heat)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: HEATED({ heatBy: ['time'], finals: ['a', 'ab'] }),
        hint: 'Every final runs this long. 0 is the same time as a heat.'
      },
      {
        key: 'finalDistance',
        group: 'scoring',
        label: 'Distance of a final (metres, 0 = the same as a heat)',
        labelFt: 'Distance of a final (feet, 0 = the same as a heat)',
        unit: 'm',
        type: 'number',
        default: 0,
        min: 0,
        showIf: HEATED({ heatBy: ['distance'], finals: ['a', 'ab'] }),
        hint: 'Every final drives this distance, in the way the lanes drive it in a heat. 0 is the same distance as a heat.'
      },
      {
        key: 'swapUnit',
        group: 'endurance',
        label: 'The swaps are counted in',
        ui: 'seg',
        type: 'select',
        default: 'minutes',
        options: [
          ['minutes', 'Minutes'],
          ['laps', 'Laps'],
          ['distance', 'Distance']
        ],
        showIf: [{ sessionType: ['endurance'] }],
        hint: 'Every length below (the swap interval, the moments, the shortest and longest stint, the least and most a driver drives, the warning) is in minutes, in laps or in distance, as chosen here. A distance is worked out from the laps a car has driven and the track length (in the Database, under Tracks).'
      },
      {
        key: 'swapWhere',
        group: 'endurance',
        label: 'A swap by distance is due',
        type: 'select',
        default: 'line',
        options: [
          ['line', 'At the line: when the car crosses the line having driven the distance'],
          ['anywhere', 'Anywhere on the track: at the distance itself (estimated between two crossings of the line)']
        ],
        showIf: [{ sessionType: ['endurance'], swapUnit: ['distance'] }],
        hint: 'At the line: the distance is counted from the laps (exact), and the swap is due when the car crosses the line after the distance. Anywhere: the swap signal comes at the distance itself, wherever the car is; the car is placed between two crossings from the time since the last one and the average of its last laps.'
      },
      {
        key: 'swapMode',
        group: 'endurance',
        label: 'A swap is needed',
        type: 'select',
        default: 'every',
        options: [
          ['every', 'Every so often (for instance every 30 minutes)'],
          ['moments', 'At fixed moments of the race (for instance after 30 minutes and after 2 hours)'],
          ['free', 'When the team chooses, within the shortest and longest stint']
        ],
        showIf: [{ sessionType: ['endurance'] }],
        hint: 'Every so often: a swap is due when a driver has been at the wheel that long. Fixed moments: a swap is due at each moment in the list. Free: the team swaps when it wants to, as long as the shortest stint is over; a swap is due only when the longest stint (or the most a driver may drive) is reached.'
      },
      {
        key: 'swapEvery',
        group: 'endurance',
        label: 'A swap is needed every (minutes or laps)',
        type: 'number',
        default: 30,
        min: 1,
        showIf: [{ sessionType: ['endurance'], swapMode: ['every'], swapUnit: ['minutes', 'laps', ''] }]
      },
      {
        key: 'swapEveryDist',
        group: 'endurance',
        label: 'A swap is needed every (metres)',
        labelFt: 'A swap is needed every (feet)',
        unit: 'm',
        type: 'number',
        default: 50,
        min: 0.1,
        showIf: [{ sessionType: ['endurance'], swapMode: ['every'], swapUnit: ['distance'] }]
      },
      {
        key: 'swapMoments',
        group: 'endurance',
        label: 'A swap is needed at these moments of the race',
        type: 'text',
        default: '30, 1:00:00, 2:00:00',
        showIf: [{ sessionType: ['endurance'], swapMode: ['moments'], swapUnit: ['minutes', 'laps', ''] }],
        hint: 'Separated by commas. In minutes a number is minutes (30), m:ss is minutes and seconds, h:mm:ss is hours, minutes and seconds (2:00:00 is 2 hours). In laps only whole lap numbers count (a swap is due after that lap).'
      },
      {
        key: 'swapMomentsDist',
        group: 'endurance',
        label: 'A swap is needed at these distances of the race (metres)',
        labelFt: 'A swap is needed at these distances of the race (feet)',
        unit: 'm',
        type: 'numberlist',
        default: '100, 200',
        showIf: [{ sessionType: ['endurance'], swapMode: ['moments'], swapUnit: ['distance'] }],
        hint: 'Separated by commas, for instance 100, 200, 300: the distance the car has driven since the start of the race.'
      },
      {
        key: 'stintMin',
        group: 'endurance',
        label: 'Shortest time at the wheel (minutes or laps, 0 = no limit)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: [{ sessionType: ['endurance'], swapUnit: ['minutes', 'laps', ''] }],
        hint: 'A swap before the shortest stint is over is a swap that is too early: it is allowed or it costs points, as set below.'
      },
      {
        key: 'stintMinDist',
        group: 'endurance',
        label: 'Shortest distance at the wheel (metres, 0 = no limit)',
        labelFt: 'Shortest distance at the wheel (feet, 0 = no limit)',
        unit: 'm',
        type: 'number',
        default: 0,
        min: 0,
        showIf: [{ sessionType: ['endurance'], swapUnit: ['distance'] }],
        hint: 'A swap before the shortest stint is over is a swap that is too early: it is allowed or it costs points, as set below.'
      },
      {
        key: 'stintMax',
        group: 'endurance',
        label: 'Longest time at the wheel (minutes or laps, 0 = no limit)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: [{ sessionType: ['endurance'], swapUnit: ['minutes', 'laps', ''] }],
        hint: 'When a driver has been at the wheel this long, a swap is due, whatever else is set.'
      },
      {
        key: 'stintMaxDist',
        group: 'endurance',
        label: 'Longest distance at the wheel (metres, 0 = no limit)',
        labelFt: 'Longest distance at the wheel (feet, 0 = no limit)',
        unit: 'm',
        type: 'number',
        default: 0,
        min: 0,
        showIf: [{ sessionType: ['endurance'], swapUnit: ['distance'] }],
        hint: 'When a driver has been at the wheel this long, a swap is due, whatever else is set.'
      },
      {
        key: 'totalMin',
        group: 'endurance',
        label: 'Least a driver has to drive in the whole race (minutes or laps, 0 = no limit)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: [{ sessionType: ['endurance'], swapUnit: ['minutes', 'laps', ''] }],
        hint: 'A fairness rule: the swap screen tells you which drivers have not driven enough yet, and the results say who drove too little.'
      },
      {
        key: 'totalMinDist',
        group: 'endurance',
        label: 'Least a driver has to drive in the whole race (metres, 0 = no limit)',
        labelFt: 'Least a driver has to drive in the whole race (feet, 0 = no limit)',
        unit: 'm',
        type: 'number',
        default: 0,
        min: 0,
        showIf: [{ sessionType: ['endurance'], swapUnit: ['distance'] }],
        hint: 'A fairness rule: the swap screen tells you which drivers have not driven enough yet, and the results say who drove too little.'
      },
      {
        key: 'totalMax',
        group: 'endurance',
        label: 'Most a driver may drive in the whole race (minutes or laps, 0 = no limit)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: [{ sessionType: ['endurance'], swapUnit: ['minutes', 'laps', ''] }],
        hint: 'When a driver has driven this much in total, a swap is due, and that driver is not chosen again.'
      },
      {
        key: 'totalMaxDist',
        group: 'endurance',
        label: 'Most a driver may drive in the whole race (metres, 0 = no limit)',
        labelFt: 'Most a driver may drive in the whole race (feet, 0 = no limit)',
        unit: 'm',
        type: 'number',
        default: 0,
        min: 0,
        showIf: [{ sessionType: ['endurance'], swapUnit: ['distance'] }],
        hint: 'When a driver has driven this much in total, a swap is due, and that driver is not chosen again.'
      },
      {
        key: 'swapWarn',
        group: 'endurance',
        label: 'Warn this long before a swap is due (minutes or laps, 0 = no warning)',
        type: 'number',
        default: 1,
        min: 0,
        showIf: [{ sessionType: ['endurance'], swapUnit: ['minutes', 'laps', ''] }],
        hint: 'The Swap Timer widget turns amber, and the audio call "swap soon" is said (it is off in the audio set until you switch it on).'
      },
      {
        key: 'swapWarnDist',
        group: 'endurance',
        label: 'Warn this far before a swap is due (metres, 0 = no warning)',
        labelFt: 'Warn this far before a swap is due (feet, 0 = no warning)',
        unit: 'm',
        type: 'number',
        default: 10,
        min: 0,
        showIf: [{ sessionType: ['endurance'], swapUnit: ['distance'] }],
        hint: 'The Swap Timer widget turns amber, the Swap Signal widget shows the warning, and the audio call "swap soon" is said (it is off in the audio set until you switch it on).'
      },
      {
        key: 'swapConfirm',
        group: 'endurance',
        label: 'The swap is made when',
        type: 'select',
        default: 'both',
        options: [
          ['both', 'The car stops in the pit lane, or the Swap done button is pressed'],
          ['sensor', 'The car stops in the pit lane'],
          ['button', 'The Swap done button is pressed (Race Director, or a phone)']
        ],
        showIf: [{ sessionType: ['endurance'] }]
      },
      {
        key: 'swapSeconds',
        group: 'endurance',
        label: 'The car has to stand in the pit lane this long to swap (seconds)',
        type: 'number',
        default: 10,
        min: 0,
        showIf: [{ sessionType: ['endurance'], swapConfirm: ['both', 'sensor'] }],
        hint: 'Like a Stop-and-Go: once the swap is due, the car has to stay in the pit lane this long. A car that drives on in time does not swap.'
      },
      {
        key: 'swapNext',
        group: 'endurance',
        label: 'The driver who steps in is',
        type: 'select',
        default: 'order',
        options: [
          ['order', 'The next one in the order of the team'],
          ['chosen', 'Chosen at every swap (the next one in the order is suggested)'],
          ['random', 'Picked by lot (a driver who is not at the wheel of another car)']
        ],
        showIf: [{ sessionType: ['endurance'] }],
        hint: 'A driver who is at the wheel of another car in the same race is never chosen. The swap screen shows who has driven the longest, so a team can swap fairly.'
      },
      {
        key: 'swapGrace',
        group: 'endurance',
        label: 'Seconds to make the swap once it is due',
        type: 'number',
        default: 30,
        min: 0,
        showIf: [{ sessionType: ['endurance'] }],
        hint: 'When the swap is not made within this time, the team is late: the penalty and the lap counting below apply.'
      },
      {
        key: 'swapLate',
        group: 'endurance',
        label: 'While a swap is not made',
        type: 'select',
        default: 'count',
        options: [
          ['count', 'The laps keep counting'],
          ['stop', 'The laps stop counting (they count again once the swap is made)']
        ],
        showIf: [{ sessionType: ['endurance'] }]
      },
      {
        key: 'swapPenalty',
        group: 'endurance',
        label: 'Penalty points for a swap that is not made in time (0 = none)',
        type: 'number',
        default: 0,
        min: 0,
        step: 1,
        showIf: [{ sessionType: ['endurance'] }],
        hint: 'Given when the grace time is over. It needs a penalty system (under Rules and systems); without one nothing is added, but the team is still called out.'
      },
      {
        key: 'swapRepeat',
        group: 'endurance',
        label: 'Give the penalty again every (seconds, 0 = once)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: [{ sessionType: ['endurance'] }],
        hint: 'A team that keeps driving gets the penalty again after this many seconds, for as long as the swap is not made.'
      },
      {
        key: 'swapEarly',
        group: 'endurance',
        label: 'A swap before the shortest stint is over',
        type: 'select',
        default: 'allow',
        options: [
          ['allow', 'Is allowed'],
          ['penalty', 'Costs the penalty points of a swap that is not made']
        ],
        showIf: [{ sessionType: ['endurance'] }],
        hint: 'Only when a shortest stint is set above. A swap before it is over is logged as too early. It needs a penalty system (under Rules and systems).'
      },
      {
        key: 'minPenalty',
        group: 'endurance',
        label: 'Penalty points for every driver who drove less than the least (0 = none)',
        type: 'number',
        default: 0,
        min: 0,
        step: 1,
        showIf: [{ sessionType: ['endurance'] }],
        hint: 'Given to the team when the race is over, for each driver who did not drive the least set above (a driver who did not drive at all too). A race that is stopped early gives none. It needs a penalty system.'
      },
      {
        key: 'lightsMin',
        group: 'lights',
        label: 'Out after at least (seconds)',
        type: 'number',
        default: 1,
        showIf: CAN({ startLights: ['grid'] }, RACING), // (kept in the setup on a Carrera track, for a race on another device)
        hint: 'After the start the lights follow the flags: green, yellow, red.'
      },
      {
        key: 'lightsMax',
        group: 'lights',
        label: 'Out after at most (seconds)',
        type: 'number',
        default: 5,
        showIf: CAN({ startLights: ['grid'] }, RACING),
        hint: 'A new random wait between the two, every start.'
      },
      {
        key: 'cuLightsNote',
        group: 'culights',
        label: 'The Control Unit runs its own lights',
        type: 'devicenote',
        deviceNote: 'culights',
        transient: true,
        showIf: CAN({ startLights: ['device'] }, RACING)
      },
      {
        key: 'redFlagSeconds',
        group: 'start',
        label: 'Time added per car after a red flag (seconds)',
        type: 'number',
        default: 0,
        min: 0,
        max: 3600,
        showIf: RACING,
        hint: 'Always on: a lap interrupted by Red still counts for race distance and order, but is automatically invalid and cannot count as a Personal Best or Track Record. Set an optional number of seconds to add to every active car’s result when Red is called. Measured lap times and the race-duration clock stay unchanged. 0 adds no time.'
      },
      {
        key: 'restartAfterRed',
        group: 'start',
        label: 'After a red flag',
        type: 'select',
        default: 'countdown',
        options: [
          ['resume', 'Start immediately'],
          ['countdown', 'Countdown Timer']
        ],
        showIf: RACING
      },
      // (SlotForge Grid, R8) a soft restart on oXigen: the dongle's maximum speed rises from the pace speed after a yellow or a red
      {
        key: 'oxSoftRestart',
        group: 'start',
        label: 'After a yellow or red flag: seconds back to full speed',
        type: 'number',
        min: 0,
        max: 10,
        step: 0.5,
        default: 0,
        showIf: CAN({ paceStart: [true] }, RACING),
        hint: 'From the pace speed to full speed, one step every 50 ms. 0 = at once.'
      },
      {
        key: 'firstLap',
        group: 'start',
        label: 'The first lap',
        type: 'select',
        default: 'skip',
        options: [
          ['skip', 'Formation Lap — starts timing only'],
          ['count', 'The first crossing counts as a lap']
        ],
        showIf: RACING
      },
      // (SlotForge Grid, docs/previews/carrera-track-power.html A) the PC cannot switch a Carrera track off: Red and Pause send the pace car out
      {
        key: 'cuRedNote',
        group: 'start',
        label: 'Red on a Carrera track',
        type: 'devicenote',
        deviceNote: 'cured',
        transient: true,
        showIf: ON_DEVICE(CU, RACING)
      },
      {
        key: 'cuRed',
        group: 'start',
        label: 'Under red the Control Unit',
        ui: 'seg',
        type: 'select',
        // (docs/previews/race-review-controls.html 12b) START really stops the cars and survives a lost link: the standard where the Control Unit
        // takes keys from the PC (firmware 3.31 or later); older firmware starts at the pace car, which is also what it does with 'start' chosen
        default: CU_POWER_OFF ? 'start' : 'pace',
        per: [{ if: [{ device: CU, 'can.startFromPc': [false] }], set: { default: 'pace' } }],
        // (C1) 'hold': host throttle holds all six (firmware 3.38/3.39); (C11) 'start': the START hold (all red), offered while CU_POWER_OFF is true
        options: CU_POWER_OFF
          ? [
              ['pace', 'Pace car out'],
              ['hold', 'Hold every car (host throttle)'],
              ['start', 'Power off: hold START']
            ]
          : [
              ['pace', 'Pace car out'],
              ['hold', 'Hold every car (host throttle)']
            ],
        showIf: ON_DEVICE(CU, RACING),
        hint:
          (CU_POWER_OFF
            ? 'Power off: START holds every car at all red and the Control Unit ignores crossings; the tanks are kept while SlotForge is connected (firmware 3.31 or later). '
            : '') +
          "Pace car: Red and Pause send it out; the cars keep their power. Hold: SlotForge holds every car at 0 (firmware 3.38/3.39; the cars are their drivers' again within a second if SlotForge stops)."
      },
      // (C11) how a START hold ends (with CU_POWER_OFF)
      {
        key: 'cuResume',
        group: 'start',
        label: 'Resume from the START hold',
        ui: 'seg',
        type: 'select',
        default: 'start',
        options: [
          ['esc', 'At once (ESC)'],
          ['start', 'Through the start lights (START)']
        ],
        showIf: ON_DEVICE(CU, [{ cuRed: ['start'] }]),
        hint: "After a red flag or a pause. ESC gives the power back at once; START runs the five lights first, and the race clock waits for their GO; the Control Unit's own clock and lap count start again, the race keeps Grid's."
      },
      {
        key: 'pitHold',
        group: 'service',
        label: 'A car must be in the pit lane this long to start a pit stop (seconds)',
        type: 'number',
        default: 2,
        min: 0,
        showIf: RACING,
        hint: 'This prevents a passing car from being mistaken for a pit stop. It applies whether Service Stop is on or off.',
        per: [
          {
            if: [{ 'can.pit': ['stop'] }],
            set: {
              hint: 'A pit stop starts when the driver holds the brake for the time in App Settings › Scalextric Pro (2 seconds by itself): a shorter one does not count, also with a lower number here. It applies whether Service Stop is on or off.'
            }
          }
        ]
      },
      // (Scalextric Pro) how a driver calls; a single press of the lane-change button only changes lanes (arcrace.ts buttons)
      {
        key: 'arcCallWith',
        group: 'call',
        label: 'A driver calls by',
        ui: 'seg',
        full: true,
        type: 'select',
        default: 'double',
        options: [
          ['double', 'Double-tapping the lane-change button'],
          ['none', 'Not at all']
        ],
        showIf: CAN({ call: [true], callHow: ['double'] }, [{ ...RACING[0], oxP2p: ['off', 'gap', ''] }]),
        hint: 'A single press still changes lanes. Race Control names the car that called.'
      },
      {
        key: 'trackCallAction',
        group: 'call',
        label: 'When a driver presses the call button',
        ui: 'seg',
        type: 'select',
        default: 'yellowred',
        options: [
          ['yellowred', 'Yellow, then Red'],
          ['yellow', 'Yellow flag'],
          ['red', 'Red flag'],
          ['power', 'Stop / release the cars'],
          ['none', 'Disabled']
        ],
        // (Scalextric Pro: "A driver calls by: Not at all" says it)
        optionIf: { none: { if: CAN({ callHow: ['button', 'none'] }), kept: 'Disabled' } },
        per: [{ if: BY_TAP, set: { label: 'When a driver calls' } }],
        showIf: CALLS()
      },
      {
        key: 'trackcallWindow',
        group: 'call',
        label: 'Yellow then Red — second-press window (seconds)',
        type: 'number',
        default: 3,
        min: 0.1,
        per: [{ if: BY_TAP, set: { label: 'Yellow then Red — second-call window (seconds)' } }],
        showIf: CALLS({ trackCallAction: ['yellowred'] })
      },
      // (SlotForge Grid) an oXigen controller's call says which controller called: the call can be that car's, a decision on Race Control
      {
        key: 'trackCallName',
        group: 'call',
        label: 'Name the car that called',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['on', 'On'],
          ['off', 'Off']
        ],
        showIf: CALLS({ trackCallAction: ['yellow', 'yellowred'] }),
        hint: 'Race Control shows "Track call · car 7" with the driver, and you decide: resume, a penalty point, a lap given or taken.',
        per: [
          {
            if: BY_TAP,
            set: {
              hint: 'Race Control shows "Track call · car 3" with the driver, and you decide: resume, a penalty point, a lap given or taken.'
            }
          }
        ]
      },
      {
        key: 'trackCallYellowPower',
        group: 'call',
        label: 'Under yellow the cars',
        ui: 'seg',
        type: 'select',
        default: 'on',
        options: [
          ['on', 'Slow to the pace speed'],
          ['off', 'Stop']
        ],
        showIf: CALLS({ trackCallAction: ['yellow', 'yellowred'] })
      },
      // (docs/previews/race-review-controls.html 11 A) the dongle's speed under a yellow flag: a share of the race's maximum, so never above it
      // (devicefacts.ts yellowPct, oxigenlink.ts paceNow). Also with no yellow from a call: the Race Director's yellow, and a start under yellow
      {
        key: 'oxYellowPace',
        group: 'call',
        label: 'Pace speed under yellow (%)',
        type: 'number',
        suffix: '% of the maximum',
        min: 5,
        max: 100,
        step: 1,
        default: 50,
        showIf: [
          ...ON_DEVICE(OX, [
            { ...RACING[0], trackCallYellowPower: ['on', ''] },
            { ...RACING[0], oxStart: ['yellow'] }
          ]),
          ...ON_DEVICE(AP, RACING)
        ],
        per: [
          {
            if: BY_TAP,
            set: { suffix: '% of full power', hint: "The Scalextric app uses 5 %. The Safety Car's pace replaces it while it is out." }
          }
        ],
        hint: "Always at most the maximum speed while racing. The Safety Car's pace replaces it while it is out."
      },
      {
        key: 'oxRedNote',
        group: 'call',
        label: 'Under red the cars',
        type: 'devicenote',
        deviceNote: 'oxred',
        transient: true,
        showIf: ON_DEVICE(OX, RACING)
      },
      // (SlotForge Grid, docs/previews race-rules-devices.html and chrono-rms-comparison.html, option A) the race rules the oXigen controllers enforce
      // (renderer/oxigenrules.ts; oxigenlink.ts sends them).
      {
        key: 'oxStart',
        group: 'call',
        label: 'The race starts',
        ui: 'seg',
        type: 'select',
        default: 'green',
        options: [
          ['green', 'Green'],
          ['yellow', 'Under yellow']
        ],
        showIf: CAN({ paceStart: [true] }, RACING),
        hint: "Under yellow: the cars run at the pace speed from the lights until the leader's first crossing, then green."
      },
      {
        key: 'oxLanes',
        group: 'call',
        label: 'Lane changes under yellow',
        ui: 'seg',
        type: 'select',
        default: 'free',
        options: [
          ['free', 'Allowed'],
          ['locked', 'Locked']
        ],
        showIf: CAN({ lockLanes: [true] }, RACING),
        hint: 'Locked: under yellow the dongle sends race state 15 and the lane-change buttons do nothing until green.'
      },
      // (race systems DP10) a jump start by car on oXigen: the controller says it per car (penaltyrules.ts, oxigenlink.ts jumpCheck)
      {
        key: 'oxJumpRule',
        group: 'call',
        label: 'A car that moves before green gets',
        ui: 'seg',
        type: 'select',
        default: 'drive',
        options: [
          ['none', 'Nothing'],
          ['time', 'Time added'],
          ['drive', 'Drive-through'],
          ['points', '1 penalty point']
        ],
        showIf: CAN({ jumpRule: [true] }, RACING),
        hint: 'A jump start: the trigger pressed while the lights are red. Given when the race starts; a drive-through is served by driving through the pit lane.',
        // (Scalextric Pro: time added by default; a drive-through only with the pit lane around the powerbase, penaltyrules.ts options)
        per: [
          {
            if: BY_TAP,
            set: {
              default: 'time',
              hint: 'A jump start: the trigger pressed while the lights are red, also in the restart after a red flag. The powerbase holds every car at 0 in the lights, so it is the trigger that counts. Given when the race starts; a drive-through is served by a pit stop with the brake button.'
            }
          },
          {
            if: CAN({ callHow: ['double'], pit: ['none'] }),
            set: {
              disable: ['drive'],
              disableWhy: 'Only with pit stops',
              hint: 'A jump start: the trigger pressed while the lights are red, also in the restart after a red flag. The powerbase holds every car at 0 in the lights, so it is the trigger that counts. Given when the race starts. A drive-through needs pit stops (App Settings › Scalextric Pro).'
            }
          }
        ]
      },
      {
        key: 'oxJumpPct',
        group: 'call',
        label: 'Trigger counted as a move (%)',
        type: 'number',
        min: 1,
        max: 100,
        step: 1,
        default: 15,
        showIf: CAN({ jumpRule: [true] }, [{ ...RACING[0], oxJumpRule: ['time', 'drive', 'points', ''] }]),
        hint: 'The controller says it per car. A finger resting on the trigger stays under this.',
        per: [{ if: BY_TAP, set: { hint: 'A finger resting on the trigger stays under this. The controller says it about every 0.3 s.' } }]
      },
      {
        key: 'oxJumpSecs',
        group: 'call',
        label: 'Time added for a jump start (seconds)',
        type: 'number',
        min: 1,
        max: 60,
        step: 1,
        default: 5,
        showIf: CAN({ jumpRule: [true] }, [{ ...RACING[0], oxJumpRule: ['time'] }])
      },
      // (race systems DP11) under yellow and the Safety Car: a place gained at the line, from the device's crossings (oXigen, Carrera)
      {
        key: 'yellowPass',
        group: 'call',
        label: 'Under yellow, a car that gains a place at the line gets',
        ui: 'seg',
        type: 'select',
        default: 'points',
        options: [
          ['none', 'Nothing'],
          ['points', 'Penalty points'],
          ['back', 'Give it back']
        ],
        showIf: CAN({ laps: [true] }, RACING),
        hint: 'Not when the car ahead was in the pit lane or off the slot. Give it back: the points only when the place is not given back by the next crossing. Under the Safety Car its own No overtaking rule counts the place instead. Needs a penalty system.'
      },
      {
        key: 'yellowPassPoints',
        group: 'call',
        label: 'Penalty points for a place gained under yellow',
        type: 'number',
        min: 0,
        max: 99,
        step: 1,
        default: 2,
        suffix: 'points',
        showIf: CAN({ laps: [true] }, [{ ...RACING[0], yellowPass: ['points', 'back', ''] }])
      },
      {
        key: 'oxLaneButtons',
        group: 'call',
        label: 'Lane-change buttons while racing',
        ui: 'seg',
        type: 'select',
        default: 'on',
        options: [
          ['on', 'On'],
          ['off', 'Off']
        ],
        showIf: CAN({ lockLanes: [true] }, RACING),
        hint: 'Off: no car can change lanes during the race (race state 15 at full speed, R7). Race Control can switch them live.'
      },
      {
        key: 'oxAutoCall',
        group: 'call',
        label: 'A car off the track calls after (ms)',
        type: 'number',
        default: 2000,
        min: 0,
        max: 60000,
        showIf: CAN({ deslots: [true] }, RACING),
        hint: "O4: a car whose controller says it left the slot for this long brings the flag by itself and names itself on Race Control. ChronO2's default is 2000 ms; 0 = never. Race Control can switch it live."
      },
      {
        key: 'oxAutoAct',
        group: 'call',
        label: 'The automatic call brings',
        ui: 'seg',
        type: 'select',
        default: 'yellow',
        options: [
          ['yellow', 'The yellow flag'],
          ['red', 'The red flag (full stop)']
        ],
        showIf: CAN({ deslots: [true] }, RACING),
        hint: 'The yellow flag names the car on Race Control; green when it is back and you press Green.'
      },
      // (race systems rework, FS3) the Safety Car comes by itself after a big incident
      {
        key: 'scAuto',
        group: 'call',
        label: 'The Safety Car comes by itself',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: RACING,
        hint: 'With a Safety Car System (Race systems): two cars off the slot together, or one off for long, bring the Safety Car instead of a yellow. On Carrera two slow Check Lanes sectors in one lap count as two cars off.'
      },
      {
        key: 'scAutoOff',
        group: 'call',
        label: 'A car off for (s): Safety Car',
        type: 'number',
        suffix: 'seconds',
        default: Sc.AUTO_DEFAULTS.offS,
        min: 1,
        max: 600,
        showIf: [{ ...RACING[0], scAuto: ['on', ''] }]
      },
      {
        key: 'scAutoCars',
        group: 'call',
        label: 'Cars off together: Safety Car',
        type: 'number',
        default: Sc.AUTO_DEFAULTS.cars,
        min: 2,
        max: 20,
        showIf: [{ ...RACING[0], scAuto: ['on', ''] }]
      },
      {
        key: 'scAutoWithin',
        group: 'call',
        label: 'Within (s)',
        type: 'number',
        suffix: 'seconds',
        default: Sc.AUTO_DEFAULTS.withinS,
        min: 0.2,
        max: 60,
        step: 0.1,
        showIf: [{ ...RACING[0], scAuto: ['on', ''] }]
      },
      {
        key: 'scAutoThen',
        group: 'call',
        label: 'Then',
        ui: 'seg',
        type: 'select',
        default: Sc.AUTO_DEFAULTS.then,
        options: Sc.AUTO_THEN,
        showIf: [{ ...RACING[0], scAuto: ['on', ''] }],
        hint: 'A call card only: Race Control suggests the Safety Car and waits for you. One car off for a short time stays a yellow (the automatic call, oXigen).'
      },
      {
        key: 'oxCallWith',
        group: 'call',
        label: 'A driver calls with',
        ui: 'seg',
        type: 'select',
        default: 'round',
        options: [
          ['round', 'Round button'],
          ['lanes', 'Both lane buttons'],
          ['either', 'Either']
        ],
        showIf: ON_DEVICE(OX, RACING),
        hint: 'R9: both lane-change buttons pressed together are a call too, useful where the round button is the brake (SCP-3).'
      },
      {
        key: 'oxCallFrom',
        group: 'call',
        label: 'Who can call',
        ui: 'seg',
        type: 'select',
        default: 'any',
        options: [
          ['any', 'Any car'],
          ['off', 'Only a car off the track']
        ],
        showIf: ON_DEVICE(OX, RACING),
        hint: 'A car in the pit lane never calls. On an SCP-3 the round button can also be the brake: choose both lane buttons, or only a car off the track, when drivers brake with it.'
      },
      {
        key: 'oxCallEnds',
        group: 'call',
        label: 'A yellow call ends when',
        ui: 'seg',
        type: 'select',
        default: 'director',
        options: [
          ['director', 'The Race Director'],
          ['caller', 'The caller, again'],
          ['any', 'Any controller']
        ],
        showIf: ON_DEVICE(OX, RACING),
        hint: 'A press under yellow ends the call and the race goes green.'
      },
      {
        key: 'oxRedEnds',
        group: 'call',
        label: 'A red flag ends when',
        ui: 'seg',
        type: 'select',
        default: 'director',
        options: [
          ['director', 'The Race Director'],
          ['caller', 'The caller, again'],
          ['any', 'Any controller']
        ],
        showIf: ON_DEVICE(OX, RACING),
        hint: 'The start lights always run first, and a press in the first 3 seconds does nothing. The caller: the driver whose call brought out the red flag; a red flag of the Race Director stays theirs. The Race Director can always restart.'
      },
      // (SlotForge Grid) a Carrera track: no call button reaches the PC; what the flags do, and START pressed on the Control Unit
      {
        key: 'cuFlagsNote',
        group: 'cuflags',
        label: 'Flags on a Carrera track',
        type: 'devicenote',
        deviceNote: 'cuflags',
        transient: true,
        showIf: ON_DEVICE(CU, RACING)
      },
      {
        key: 'cuStartKey',
        group: 'cuflags',
        label: 'START pressed on the Control Unit during a race',
        ui: 'seg',
        type: 'select',
        default: 'pause',
        options: [
          ['say', 'Only say it'],
          ['pause', 'Pause the race'],
          ['red', 'Red flag']
        ],
        showIf: ON_DEVICE(CU, RACING),
        hint: "START puts the Control Unit's lights at all red and holds every car (no power). Resume runs its start lights again: the tanks are kept, its own clock and lap count start again, and the race keeps Grid's."
      },
      // (C20) a jump start: the person names the car from the Control Unit's blinking lamp on Race Control; this rule is applied to it
      {
        key: 'cuJumpRule',
        group: 'cuflags',
        label: 'A jump start on a Carrera track',
        ui: 'seg',
        type: 'select',
        default: 'none',
        options: [
          ['none', 'Name it only'],
          ['time', 'Add time'],
          ['drive', 'Drive-through'],
          ['points', 'A penalty point']
        ],
        showIf: ON_DEVICE(CU, RACING),
        hint: 'The Control Unit stops the start and blinks the lamp of the car that moved (L1 car 1, L2 car 2, L4 car 3, L5 car 4, L3 car 5 or 6). Race Control shows a card: tap the car.'
      },
      {
        key: 'cuJumpSecs',
        group: 'cuflags',
        label: 'Time added for a jump start (seconds)',
        type: 'number',
        min: 1,
        max: 60,
        step: 1,
        default: 5,
        showIf: ON_DEVICE(CU, [{ ...RACING[0], cuJumpRule: ['time'] }])
      },
      // (SlotForge Grid, race rule O14) push-to-pass: the field runs a little under full speed and a car gets the rest for a short time
      {
        key: 'oxP2p',
        group: 'rules',
        label: 'A push starts when',
        ui: 'seg',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['gap', 'A car is within a second'],
          ['button', 'The driver presses']
        ],
        showIf: CAN({ pushToPass: [true] }, RACING),
        per: [
          {
            if: BY_TAP,
            set: {
              options: [
                ['off', 'Off'],
                ['gap', 'A car is within a second'],
                ['button', 'The driver double-taps lane change']
              ],
              hint: 'The field runs a little under full power and a push gives a car the rest for a few seconds. Within a second: at the finish line, from the lap times. A double-tap works like KERS in the Scalextric app, and then it is no Track Call.'
            }
          }
        ],
        hint: 'Within a second: at the finish line, from the lap times (no button, no limit per race). The driver presses: a short press of the round button (held half a second it is still a track call). A controller with the Power Amplifier module sends every press as a call: while the car has pushes left and no flag is out, it is a push.'
      },
      // (docs/previews/kers-and-more.html 1) the button gives a fixed number of pushes, or KERS: a push that charges again
      {
        key: 'oxP2pGets',
        group: 'rules',
        label: 'The driver gets',
        ui: 'seg',
        type: 'select',
        default: 'count',
        options: [
          ['count', 'A number of pushes'],
          ['kers', 'KERS: it charges']
        ],
        showIf: CAN({ pushToPass: [true] }, [{ ...RACING[0], oxP2p: ['button'] }]),
        hint: 'KERS gives a car full power for a short time and then charges again, as often as the driver likes. Only a full KERS can be used.'
      },
      {
        key: 'oxKersField',
        group: 'rules',
        label: 'Without KERS a car runs at (%)',
        type: 'number',
        default: 80,
        min: 50,
        max: 99,
        showIf: KERS
      },
      {
        key: 'oxKersPush',
        group: 'rules',
        label: 'KERS gives full power for (seconds)',
        type: 'number',
        default: 3,
        min: 1,
        max: 60,
        showIf: KERS
      },
      {
        key: 'oxKersHow',
        group: 'rules',
        label: 'It charges',
        ui: 'seg',
        type: 'select',
        default: 'drive',
        options: [
          ['drive', 'While driving'],
          ['lift', 'By lifting']
        ],
        showIf: KERS,
        hint: 'By lifting: only while the trigger is released, so braking early pays off. It never charges under a flag or in a pit stop.'
      },
      {
        key: 'oxKersCharge',
        group: 'rules',
        label: 'Empty to full in (seconds)',
        type: 'number',
        default: 12,
        min: 1,
        max: 300,
        showIf: KERS,
        hint: 'About two laps is a good start. By lifting: the time with the trigger released, so take less.'
      },
      {
        key: 'oxKersStart',
        group: 'rules',
        label: 'The race starts with KERS',
        ui: 'seg',
        type: 'select',
        default: 'empty',
        options: [
          ['empty', 'Empty'],
          ['full', 'Full']
        ],
        showIf: KERS
      },
      {
        key: 'oxP2pField',
        group: 'rules',
        label: 'The field runs at (%)',
        type: 'number',
        default: 95,
        min: 50,
        max: 100,
        showIf: PUSHES
      },
      {
        key: 'oxP2pGap',
        group: 'rules',
        label: 'Within (seconds) of the car ahead',
        type: 'number',
        default: 1,
        min: 0.1,
        max: 10,
        step: 0.1,
        showIf: CAN({ pushToPass: [true] }, [{ ...RACING[0], oxP2p: ['gap'] }]),
        hint: 'At the finish line, from the lap times.'
      },
      {
        key: 'oxP2pPush',
        group: 'rules',
        label: 'A push gives (seconds)',
        type: 'number',
        default: 5,
        min: 1,
        max: 60,
        showIf: PUSHES
      },
      {
        key: 'oxP2pCount',
        group: 'rules',
        label: 'Pushes per race',
        type: 'number',
        default: 6,
        min: 1,
        max: 99,
        showIf: CAN({ pushToPass: [true] }, [{ ...RACING[0], oxP2p: ['button'], oxP2pGets: ['count', ''] }])
      },
      {
        key: 'oxP2pNotLast',
        group: 'rules',
        label: 'Not in the last (laps)',
        type: 'number',
        default: 2,
        min: 0,
        max: 99,
        showIf: CAN({ pushToPass: [true] }, [{ ...RACING[0], oxP2p: ['gap'] }])
      },
      {
        key: 'fuelRules',
        group: 'rules',
        label: 'Fuel System',
        type: 'ref',
        ref: 'fuelrules',
        blank: 'No fuel',
        tone: 'fuel',
        showIf: RACING
      },
      // (SlotForge Grid, Carrera) whose fuel runs the race: the Control Unit's own, or this Fuel System
      {
        key: 'cuFuelNote',
        group: 'rules',
        label: 'Fuel on a Carrera track',
        type: 'devicenote',
        deviceNote: 'cufuel',
        transient: true,
        showIf: ON_DEVICE(CU, RACING)
      },
      {
        key: 'penaltySystem',
        group: 'rules',
        label: 'Penalty System',
        type: 'ref',
        ref: 'penaltysystems',
        blank: 'No penalties',
        tone: 'penalty',
        showIf: RACING
      },
      {
        key: 'damageSystem',
        group: 'rules',
        label: 'Damage System',
        type: 'ref',
        ref: 'damagesystems',
        blank: 'No damage',
        tone: 'damage',
        showIf: [{ sessionType: ['race', 'heats', 'endurance'] }],
        hint: 'Damage points, and the stop in the pits that repairs them. Make damage systems under Race Setup > Damage Systems. Only for races (a number of laps or a duration), not for practice or qualifying. Penalty points for a late or an early stop need a Penalty system above.'
      },
      {
        key: 'safetyCar',
        group: 'rules',
        label: 'Safety Car System',
        type: 'ref',
        ref: 'safetycarsystems',
        blank: 'No safety car',
        tone: 'safetycar',
        showIf: RACING,
        hint: 'The Safety Car is out while the yellow flag is up. It replaces the Yellow flag settings with its target pace, penalty points and pit-work reduction.'
      },
      {
        key: 'tyreWear',
        group: 'rules',
        label: 'Tyre Wear System',
        type: 'ref',
        ref: 'tyrewearsystems',
        blank: 'No tyre wear',
        tone: 'tyrewear',
        showIf: RACING,
        hint: 'Tyres that wear out during the race and a fresh set in every pit stop. Every heat starts on fresh tyres.'
      },
      {
        key: 'weather',
        group: 'rules',
        label: 'Weather System',
        type: 'ref',
        ref: 'weathersystems',
        blank: 'No weather',
        tone: 'weather',
        showIf: [{ sessionType: ['race', 'heats', 'endurance'] }],
        hint: 'A spell of rain with a forecast, and tyres to change in the pits. Make weather systems under Race Setup > Weather Systems. Only for races (a number of laps or a duration), not for practice or qualifying. Hindering the cars needs a Fuel system above; the tyres and the penalty points do not.'
      },
      {
        key: 'resourceSystem',
        group: 'rules',
        label: 'Resource System',
        type: 'ref',
        ref: 'resourcesystems',
        blank: 'Off — use existing system limits',
        showIf: RACING,
        hint: 'Allocate tyre sets, repair credits and replacement components to a driver, slotcar or team. Balances last for a race, event or championship.'
      },
      {
        key: 'multiClass',
        group: 'rules',
        label: 'Multi-Class System',
        type: 'ref',
        ref: 'multiclasssystems',
        blank: 'Off — one overall classification',
        showIf: RACING,
        hint: 'Separate class positions and points alongside the overall race. Assign each entry on Home. Locked while racing.'
      },
      {
        key: 'pushSave',
        group: 'rules',
        label: 'Push & Save System',
        type: 'ref',
        ref: 'pushsavesystems',
        blank: 'No push and save',
        tone: 'pushsave',
        showIf: RACING,
        hint: 'How hard a driver drives changes how fast tyres and fuel are used: faster than their selected benchmark costs more, slower saves. It works independently for tyres and fuel. Make Push & Save Systems under Race Setup > Push and Save Systems.'
      },
      {
        key: 'bop',
        group: 'rules',
        label: 'Balance of Power',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        tone: 'bop',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: [{ sessionType: ['race', 'heats', 'endurance'] }],
        hint: 'On: hinder the fastest car and help the slowest. Works through the Fuel System.'
      },
      {
        key: 'bopSystem',
        group: 'rules',
        label: 'Balance of Power profile',
        type: 'ref',
        ref: 'bopsystems',
        blank: 'Club default',
        tone: 'bop',
        showIf: [{ sessionType: ['race', 'heats', 'endurance'], bop: ['on'] }],
        hint: 'Who decides, how much and what changes. Make profiles under Race Setup > Balance of Power; the Club default is used when none is chosen.'
      },
      // (race systems rework, BC3) rookie protection: a Kid or Rookie earns speed with clean laps
      {
        key: 'rookie',
        group: 'rules',
        label: 'Rookie protection',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        tone: 'bop',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: RACING,
        hint: "For every Kid and Rookie driver (the driver's level, or the one chosen on the Home grid row). Speed needs Car control on oXigen or Scalextric Pro; on Carrera a clean heat earns a speed level for the next heat."
      },
      {
        key: 'rookieMode',
        group: 'rules',
        label: "A rookie's speed",
        ui: 'seg',
        type: 'select',
        default: Rk.DEFAULTS.mode,
        options: Rk.MODES,
        showIf: [{ ...RACING[0], rookie: ['on'] }]
      },
      {
        key: 'rookieStart',
        group: 'rules',
        label: 'Starts at (%)',
        type: 'number',
        suffix: '%',
        default: Rk.DEFAULTS.start,
        min: 10,
        max: 100,
        showIf: [{ ...RACING[0], rookie: ['on'], rookieMode: ['earn', ''] }],
        hint: 'The Rookie level.'
      },
      {
        key: 'rookieMax',
        group: 'rules',
        label: 'Up to (%)',
        type: 'number',
        suffix: '%',
        default: Rk.DEFAULTS.max,
        min: 10,
        max: 100,
        showIf: [{ ...RACING[0], rookie: ['on'], rookieMode: ['earn', ''] }]
      },
      {
        key: 'rookieUp',
        group: 'rules',
        label: 'Per clean lap (+%)',
        type: 'number',
        suffix: '%',
        default: Rk.DEFAULTS.up,
        min: 0,
        max: 20,
        step: 0.5,
        showIf: [{ ...RACING[0], rookie: ['on'], rookieMode: ['earn', ''] }]
      },
      {
        key: 'rookieDown',
        group: 'rules',
        label: 'Per deslot (−%)',
        type: 'number',
        suffix: '%',
        default: Rk.DEFAULTS.down,
        min: 0,
        max: 50,
        step: 0.5,
        showIf: [{ ...RACING[0], rookie: ['on'], rookieMode: ['earn', ''] }]
      },
      {
        key: 'rookieDeslot',
        group: 'rules',
        label: 'Deslot damage points ×',
        type: 'number',
        default: Rk.DEFAULTS.deslotPoints,
        min: 0,
        max: 1,
        step: 0.1,
        showIf: [{ ...RACING[0], rookie: ['on'] }],
        hint: 'The Damage System counts a rookie’s deslot at this share.'
      },
      {
        key: 'rookieFree',
        group: 'rules',
        label: 'More free deslots',
        type: 'number',
        default: Rk.DEFAULTS.free,
        min: 0,
        max: 20,
        showIf: [{ ...RACING[0], rookie: ['on'] }]
      },
      {
        key: 'rookieMin',
        group: 'rules',
        label: 'Minimum speed (%)',
        type: 'number',
        suffix: '%',
        default: Rk.DEFAULTS.min,
        min: 0,
        max: 30,
        showIf: [{ ...RACING[0], rookie: ['on'] }],
        hint: 'The car never stalls in a corner (oXigen).'
      },
      {
        key: 'disabledSystems',
        group: 'rules',
        label: 'Turn selected systems on or off',
        type: 'text',
        default: '',
        showIf: RACING,
        hint: 'A system keeps its settings when turned off. These are the defaults for a new race; the Race Director can change them during the race.'
      },
      {
        key: 'rulePlugin',
        group: 'rules',
        showIf: RACING,
        label: 'Plugin race rules',
        type: 'select',
        default: '',
        options: [['', 'None — built-in race rules']],
        hint: 'Optional installed rule plugin. Configure and start it in App Settings → Plugins. Its fuel and tyre multipliers, lap-time consequences and competition-point bonus are frozen before racing. These rules cannot be switched during a race. Time Token Sessions do not support rule plugins.'
      },
      {
        key: 'serviceStop',
        group: 'service',
        label: 'Service Stop',
        type: 'select',
        ui: 'switch',
        on: 'on',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: RACING,
        hint: 'Off: the pit lane and the normal pit rules decide the stop. On: the stop lasts until it is released, even when the car leaves the pit lane (the car is held at standstill until then; on Carrera with Hold cars that must stand on). Works without fuel, tyres, damage or any other race system. Laps and pit lane signals of that car are ignored until release; raw device monitoring stays active.'
      },
      {
        key: 'pitHoldMode',
        group: 'service',
        label: 'End pit stop',
        type: 'select',
        default: 'auto',
        options: [
          ['auto', 'Timer ends pit stop'],
          ['manual', 'Race Director ends pit stop']
        ],
        showIf: [{ sessionType: ['practice', 'qualifying', 'shootout', 'race', 'heats', 'endurance'], serviceStop: ['on'] }]
      },
      {
        key: 'pitServiceWork',
        group: 'service',
        label: 'Fuel, tyres and repairs',
        type: 'select',
        default: 'systems',
        options: [
          ['systems', 'Use each system’s setting'],
          ['overlap', 'At the same time — longest timer wins'],
          ['add', 'One after another — add the timers']
        ],
        showIf: [{ sessionType: ['practice', 'qualifying', 'shootout', 'race', 'heats', 'endurance'], serviceStop: ['on'] }],
        hint: 'Work keeps its actual duration; the timer never speeds it up or slows it down. Fuel is retained as refuelled. Unfinished tyre changes and repairs leave the car unchanged. With no systems enabled, the timer simply gives you time to work on the real car. Penalties always add time after service. Driver swaps keep their own rules.'
      },
      {
        key: 'pitHoldSeconds',
        group: 'service',
        label: 'Fixed service time (seconds)',
        type: 'number',
        default: 30,
        min: 1,
        max: 86400,
        showIf: [{ sessionType: ['practice', 'qualifying', 'shootout', 'race', 'heats', 'endurance'], serviceStop: ['on'] }],
        hint: 'Starts once pit entry is confirmed. Pausing the race pauses this timer. Timer mode ends at the deadline, even with the car still in the pit lane. The Race Director can release at any time. Recorded pit duration also includes pit-entry confirmation time.'
      },
      // (SlotForge Grid, race rules O5, R6, O16) the pit-lane speed limit (command 1) and the cars that drive themselves to the pit lane
      {
        key: 'oxPitLimit',
        group: 'service',
        label: 'Limit the speed in the pit lane',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: CAN({ pitSpeed: ['limit'] }, RACING),
        hint: 'Every car, set by the dongle (command 1) between the pit magnets; a car can get its own lower value on Race Control. A drive-through is served at this speed.'
      },
      {
        key: 'oxPitSpeed',
        group: 'service',
        label: 'Speed in the pit lane (%)',
        type: 'number',
        default: 35,
        min: 5,
        max: 100,
        showIf: CAN({ pitSpeed: ['limit'] }, [{ ...RACING[0], oxPitLimit: ['on'] }]),
        hint: 'About walking pace on most tracks.'
      },
      {
        key: 'tyreChanges',
        group: 'service',
        label: 'Tyre changes every car must make (0 = none)',
        type: 'number',
        default: 0,
        min: 0,
        max: 20,
        showIf: [{ sessionType: ['race', 'heats', 'endurance'] }],
        hint: 'For real tyres, changed by hand: the Race Director ticks each car on Race Control, and the race screen shows who still has to. A Tyre Wear System with mandatory stops counts them by itself.'
      },
      {
        key: 'missCars',
        group: 'service',
        label: 'Warn when a car is not counted',
        ui: 'seg',
        type: 'select',
        default: 'auto',
        options: [
          ['auto', 'By itself'],
          ['seconds', 'After a set time'],
          ['off', 'Off']
        ],
        showIf: RACING,
        hint: 'Race Control names a car that has not crossed the line for too long, and its row lights up on the race screens. By itself: two and a half of its usual laps, at least 10 seconds. Twice as long under a yellow flag.'
      },
      {
        key: 'missSeconds',
        group: 'service',
        label: 'Seconds without a lap',
        type: 'number',
        default: 30,
        min: 3,
        max: 600,
        showIf: [{ missCars: ['seconds'] }]
      },
      {
        key: 'oxPitSide',
        group: 'service',
        label: 'The pit lane leaves the track on the',
        ui: 'seg',
        type: 'select',
        default: 'down',
        options: [
          ['down', 'Arrow down side'],
          ['up', 'Arrow up side']
        ],
        showIf: CAN({ minSpeed: [true] }, RACING),
        hint: "For a car that drives itself to the pit lane (Send to the pit lane on Race Control, Bring the cars in): which lane-change button turns it into the pit lane. It needs lane changers that switch for one car: Slot.it's own do."
      },
      {
        key: 'oxSendSpeed',
        group: 'service',
        label: 'A car sent to the pit lane drives at (%)',
        type: 'number',
        default: 20,
        min: 5,
        max: 100,
        showIf: CAN({ minSpeed: [true] }, RACING),
        hint: 'The car drives itself at this speed, and its driver cannot go faster. Too fast for the tight corners: lower it, also during the race on Race Control.'
      },
      {
        key: 'oxSendThen',
        group: 'service',
        label: 'Past the pit entry, a car that was sent in',
        ui: 'seg',
        type: 'select',
        default: 'stop',
        options: [
          ['stop', 'Stops until Race Control lets it go'],
          ['drive', 'Goes back to its driver']
        ],
        showIf: CAN({ minSpeed: [true] }, RACING),
        hint: 'After that it keeps to the pit-lane speed until it is out of the pit lane.'
      },
      {
        key: 'oxSendRoll',
        group: 'service',
        label: 'It rolls on before it stops (seconds)',
        type: 'number',
        default: 0.5,
        min: 0,
        max: 10,
        step: 0.1,
        showIf: CAN({ minSpeed: [true] }, RACING),
        hint: 'So that it does not block the pit entry. Shorter for a short pit lane.'
      },
      {
        key: 'oxBringSpeed',
        group: 'service',
        label: 'Bringing the cars in after the flag (%)',
        type: 'number',
        default: 12,
        min: 5,
        max: 100,
        showIf: CAN({ minSpeed: [true] }, RACING),
        hint: "O16: Race Control's Bring the cars in after the finish."
      },
      {
        key: 'offColumn',
        group: 'screens',
        label: 'Count the off-tracks on the race screen',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['on', 'On'],
          ['off', 'Off']
        ],
        showIf: CAN({ deslots: [true] }, RACING),
        hint: 'On the built-in race screens, as fuel and tyre changes come on them by themselves. A layout of your own has them as widgets.'
      },
      { key: 'layout', group: 'screens', label: 'Race screen — Main', type: 'ref', ref: 'layouts', blank: 'Default layout' },
      {
        key: 'layout2',
        group: 'screens',
        label: 'Race screen — Second Display',
        type: 'ref',
        ref: 'layouts',
        blank: 'Same as main screen'
      },
      { key: 'audioSet', group: 'screens', label: 'Audio Set (announcements)', type: 'ref', ref: 'audiosets', blank: 'No audio' },
      // (SlotForge Grid, plan §3 "Effective limit per car") the race systems act on the cars: each car gets the lowest speed its sources allow,
      // sent to the device as that car's top speed (renderer/carcontrol.ts), where it can be changed while the car drives (devicefacts.ts topSpeed).
      {
        key: 'carControl',
        group: 'trackmate',
        label: 'The race systems slow the cars',
        ask: 'Damage, failures, an empty tank and Balance of Power change the top speed of the car itself',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        // (Carrera: the damage levels only, as speed words, so with "Reprogram the speed during a race" on)
        showIf: [...CAN(LIVE_SPEED), ...CAN({ topSpeed: ['program'] }, [{ cuSlow: ['on'] }])],
        hint: "On: each car gets the lowest speed of its sources (an empty tank, damage, a failure, its class, a rookie's level, Balance of Power); the Race Director sees why. Off: they change the lap times and the fuel only; the car keeps its full speed.",
        per: [
          // (docs/previews/race-review-controls.html 12a B) a new race setup starts with it on where the device slows a car while it drives
          { if: CAN(LIVE_SPEED), set: { default: 'on' } },
          {
            if: CAN({ topSpeed: ['program'] }),
            set: {
              label: 'The damage levels slow the car',
              ask: 'A damage level takes speed steps off the car, by reprogramming it',
              hint: 'Off: damage costs time in the pits only. The steps are those of the damage level (Damage systems); a repair gives the speed back. Rain, worn tyres and failures have their own switches below.'
            }
          }
        ]
      },
      // (SlotForge Grid, Carrera C1, docs/previews/carrera-extras.html A1) host throttle holds the cars that must stand
      {
        key: 'cuHold',
        group: 'trackmate',
        label: 'Hold cars that must stand (Carrera)',
        ask: 'A held Service Stop, a retired car and a Time Token that ran out: the Control Unit holds the car still',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: ON_DEVICE(CU),
        hint: "Stop or go: a car is held at 0 or driven by its controller (host throttle, firmware 3.38/3.39). If SlotForge stops sending, the cars are their drivers' again within a second."
      },
      // (C21, docs/previews/carrera-apps-comparison.html "Slow-downs" A) the speed word J 0 during a race, opt-in
      {
        key: 'cuSlow',
        group: 'trackmate',
        label: 'Reprogram the speed during a race (Carrera)',
        ask: 'Each change is a speed word: the Control Unit saves it (1.5 s, chase light) and takes the pace car in',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: ON_DEVICE(CU),
        hint: "Off: no speed word during a race; rain, worn tyres, failures and damage then change lap times only, and a Safety Car holds the field with the PACE CAR key. On: never while the start lights are on; one word per car per change. The speed each car had before the race (its programmed speed in the Garage, else level 10) is written back when it ends or is left. Each word wears the Control Unit's memory a little."
      },
      ...(
        [
          ['cuSlowVsc', 'Virtual Safety Car: all cars to level 4 (the yellow flag, instead of the pace car)', 'on'],
          ['cuSlowDry', 'A car that ran dry: level 3 until it refuels', 'on'],
          ['cuSlowDone', 'A finished car: level 2', 'on'],
          ['cuSlowWeight', "Fuel weight: one level less on a full tank (the Control Unit's fuel)", 'on'],
          // (race systems rework WT1, WT5, FF5) the rain, a worn set and a failure each take their own levels
          ['cuSlowRain', 'Rain: every car one level less while it is wet (back halfway through Clearing)', 'on'],
          ['cuSlowTyres', 'Worn tyres: one level less under 10 % tyre life', 'on'],
          ['cuSlowFail', 'A failure: one level less (two for an engine failure)', 'on']
        ] as [string, string, string][]
      ).map(([key, label, d]) => ({
        key,
        group: 'trackmate',
        label,
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: d,
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: ON_DEVICE(CU, [{ cuSlow: ['on'] }])
      })),
      // (Carrera pit-lane limiter, offered while CU_PIT_LIMITER is true)
      ...(CU_PIT_LIMITER
        ? [
            {
              key: 'cuPitLimit',
              group: 'trackmate',
              label: 'Pit-lane limiter (Carrera)',
              ask: 'SlotForge drives a car through the pit lane at a slow throttle from the pit entry, then hands it back',
              ui: 'switch',
              on: 'on',
              type: 'select',
              default: 'off',
              options: [
                ['off', 'Off'],
                ['on', 'On']
              ],
              showIf: ON_DEVICE(CU),
              hint: 'Host throttle, firmware 3.38/3.39. The driver cannot stop to refuel while SlotForge drives.'
            },
            {
              key: 'cuPitSpeed',
              group: 'trackmate',
              label: 'Pit-lane throttle (1-15)',
              type: 'number',
              min: 1,
              max: 15,
              step: 1,
              default: 5,
              showIf: ON_DEVICE(CU, [{ cuPitLimit: ['on'] }])
            },
            {
              key: 'cuPitMs',
              group: 'trackmate',
              label: 'How long SlotForge drives from the pit entry (ms)',
              type: 'number',
              min: 500,
              max: 20000,
              step: 100,
              default: 3000,
              showIf: ON_DEVICE(CU, [{ cuPitLimit: ['on'] }])
            }
          ]
        : []),
      {
        key: 'ccEmpty',
        group: 'trackmate',
        label: 'Top speed with an empty tank (%)',
        type: 'number',
        min: 0,
        max: 100,
        step: 1,
        default: 30,
        showIf: CAN(LIVE_SPEED, [{ carControl: ['on'] }]),
        hint: 'Until the car has refuelled in the pit lane.'
      },
      {
        key: 'ccDamage',
        group: 'trackmate',
        label: 'Top speed lost per damage level (%)',
        type: 'number',
        min: 0,
        max: 50,
        step: 1,
        default: 15,
        showIf: CAN(LIVE_SPEED, [{ carControl: ['on'] }]),
        hint: 'For a damage level without its own top speed (Damage systems › Damage levels): level 1 loses this much, level 2 twice as much, and so on (never below 20 %). A repair gives the speed back.'
      },
      {
        key: 'ccFailure',
        group: 'trackmate',
        label: 'Top speed with a failure (%)',
        type: 'number',
        min: 0,
        max: 100,
        step: 1,
        default: 60,
        showIf: CAN(LIVE_SPEED, [{ carControl: ['on'] }]),
        hint: 'Until the failure is repaired or cleared. A failure that retires the car stops it.'
      },
      {
        key: 'ccBop',
        group: 'trackmate',
        label: 'Balance of Power, weather and tyres slow the car',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: CAN(LIVE_SPEED, [{ carControl: ['on'] }]),
        hint: 'A car hindered by 8 % drives at 92 % of its top speed. Works with or without fuel in the race. With Balance of Power through the top speed (its settings: How it acts on the cars) the field runs a little under full speed and a helped car rises above it.',
        per: [
          {
            if: CAN({ speedFx: [false] }),
            set: {
              label: 'Balance of Power and worn tyres slow the car',
              hint: 'A car hindered by 8 % drives at 92 % of its top speed. Only in a race with a Fuel System; the weather acts through the fuel here.'
            }
          }
        ]
      },
      // (SlotForge Grid, oXigen speed effects O9, O8, O13, O10; docs/previews/oxigen-speed-effects.html section 2)
      {
        key: 'ccFuelWeight',
        group: 'trackmate',
        label: 'Fuel weight: a full tank costs (%)',
        type: 'number',
        min: 0,
        max: 50,
        step: 1,
        default: 4,
        showIf: CAN(LIVE_SPEED, [{ carControl: ['on'] }]),
        hint: 'Fading to 0 % as the tank empties: a full tank costs 4 % by default. 0 = off. Needs a Fuel System.'
      },
      {
        key: 'ccLevels',
        group: 'trackmate',
        label: "Use the drivers' levels",
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: CAN(LIVE_SPEED, [{ carControl: ['on'] }]),
        hint: "Each driver's level (Kid, Rookie, Club, Pro) caps their car: Kid 50 % with a minimum speed of 8 %, Rookie 75 %, Club 90 %, Pro 100 %. Change it per race on the Home grid.",
        per: [
          {
            if: CAN({ minSpeed: [false] }),
            set: {
              hint: "Each driver's level (Kid, Rookie, Club, Pro) caps their car: Kid 50 %, Rookie 75 %, Club 90 %, Pro 100 %. Change it per race on the Home grid."
            }
          }
        ]
      },
      {
        key: 'ccBrakeNote',
        group: 'trackmate',
        label: 'Brakes (command 5)',
        type: 'devicenote',
        deviceNote: 'oxbrake',
        transient: true,
        showIf: CAN({ brake: ['live'] }, [{ carControl: ['on'] }])
      },
      {
        key: 'ccBrakeFail',
        group: 'trackmate',
        label: 'Brakes with a brake failure (%)',
        type: 'number',
        min: 0,
        max: 100,
        step: 1,
        default: 50,
        showIf: CAN({ brake: ['live'] }, [{ carControl: ['on'] }]),
        hint: 'A Car Failure of the brakes. 100 % = the failure leaves the brakes alone.'
      },
      {
        key: 'ccBrakeWet',
        group: 'trackmate',
        label: 'Brakes on a wet track (%)',
        type: 'number',
        min: 0,
        max: 100,
        step: 1,
        default: 80,
        showIf: CAN({ brake: ['live'] }, [{ carControl: ['on'] }]),
        hint: "A Weather System's grip table gives every car the brake of its tyre in each weather; this number is for a race without one."
      },
      {
        key: 'ccBrakeAll',
        group: 'trackmate',
        label: 'Brakes of every car (%)',
        type: 'number',
        min: 0,
        max: 100,
        step: 1,
        default: 100,
        showIf: CAN({ brake: ['live'] }),
        hint: "100 % is no limit. A car's own brake can only be lower. Race Control can change it during the race (Car control)."
      },
      {
        key: 'fuelThrottle',
        group: 'trackmate',
        label: 'Fuel use follows the trigger',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: CAN({ fuelTrigger: [true] }),
        hint: 'The fuel of a lap scales with the trigger: 100 % at 75 % trigger, 120 % at full trigger, 40 % at idle. Saving fuel is real driving. Needs a Fuel System.'
      },
      // (race systems rework FF1, FF3, docs/previews/race-systems-fuel-failures.html option A)
      {
        key: 'fuelCount',
        group: 'trackmate',
        label: 'The trigger is counted',
        ui: 'seg',
        type: 'select',
        default: 'drive',
        options: [
          ['drive', 'As the car drives'],
          ['lap', 'Once a lap']
        ],
        showIf: CAN({ fuelTrigger: [true] }, [{ fuelThrottle: ['on'] }]),
        hint: 'As the car drives: every trigger sample burns at its own rate, the tank falls while the car runs, and a car off the slot burns nothing. Once a lap: the mean trigger of the lap.',
        per: [
          {
            if: CAN({ deslots: [false] }),
            set: {
              hint: 'As the car drives: every trigger reading burns at its own rate, so the tank falls while the car runs. Once a lap: the mean trigger of the lap.'
            }
          }
        ]
      },
      {
        key: 'refuelHold',
        group: 'trackmate',
        label: 'Hold a car while it refuels',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: CAN({ refuelHold: [true] }),
        hint: 'No 2 s block and no early leave: the car is held at 0 % while the fuel goes in, and released when the tank is full (and the repair and tyres of the stop are done). The round button of its controller ends the refuelling early: it leaves with what is in, and that press is no Track Call. Needs a Fuel System; a Service Stop holds the car its own way.',
        per: [
          {
            if: BY_TAP,
            set: {
              hint: 'The car is held at 0 % in its pit stop while the fuel goes in, and released when the tank is full (and the repair and tyres of the stop are done). The driver ends the refuelling early by letting go of the brake and pulling the trigger: it leaves with what is in. Needs a Fuel System; a Service Stop holds the car its own way.'
            }
          }
        ]
      },
      // (SlotForge Grid, phase 7) the ghost car (impact study §13; renderer/virtualrival.ts ghostOptions): never classified, no points
      {
        key: 'ghost',
        group: 'trackmate',
        label: 'Ghost car',
        ask: 'A car without a driver laps with the field',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'None'],
          ['beat', 'Beat the Ghost'],
          ['pacer', 'Pacer'],
          ['smart', 'Smart ghost']
        ],
        // (a ghost whose speed Grid cannot set follows nobody: devicefacts.ts ghostSpeed)
        optionIf: {
          smart: {
            if: [{ 'can.ghost': ['minspeed', 'power', 'virtual'] }, { ghostCar: ['virtual'] }, { ghostCu: ['throttle'] }],
            kept: 'Smart ghost (here: Beat the Ghost)'
          }
        },
        showIf: [{ sessionType: ['practice', 'qualifying', 'race', 'solo'] }],
        hint: 'Beat the Ghost: every lap faster than the ghost beats it, and is counted. Pacer: the ghost laps at a set pace for the field to follow. Smart ghost: its pace follows the best lap of the drivers, a little each lap. The ghost is never classified and earns no points or records. Not in heats, endurance or Time Token sessions.'
      },
      {
        key: 'ghostLap',
        group: 'trackmate',
        label: 'Ghost lap time (seconds)',
        type: 'number',
        min: 1,
        max: 600,
        step: 0.1,
        default: 8,
        showIf: [{ sessionType: ['practice', 'qualifying', 'race', 'solo'], ghost: ['beat', 'pacer', 'smart'] }],
        hint: 'The pace of the ghost. A smart ghost starts at it, until a driver has a best lap.'
      },
      {
        key: 'ghostPct',
        group: 'trackmate',
        label: 'Smart ghost: its lap as a share of the best lap (%)',
        type: 'number',
        min: 80,
        max: 150,
        step: 0.5,
        default: 100,
        showIf: [{ sessionType: ['practice', 'qualifying', 'race', 'solo'], ghost: ['smart'] }],
        hint: '100: as fast as the best lap so far, so only a new best beats it. 102: 2 % slower. It changes by at most 5 % a lap.'
      },
      {
        key: 'ghostCar',
        group: 'trackmate',
        label: 'What drives the ghost',
        type: 'select',
        default: 'device',
        options: [
          ['device', 'A real car on the timing hardware'],
          ['virtual', 'Virtual (no car on the track)']
        ],
        showIf: [{ sessionType: ['practice', 'qualifying', 'race', 'solo'], ghost: ['beat', 'pacer', 'smart'] }],
        hint: 'A real car: on oXigen the car of the controller below, at a speed SlotForge sets lap by lap; on Carrera the ghost car (address 7), or a car under host throttle; on Scalextric Pro a car the powerbase drives. Without timing hardware the ghost is virtual: it laps on the race clock.'
      },
      // (SlotForge Grid, Scalextric Pro) the ghost on an ARC Pro: a car ID the powerbase drives at a constant power SlotForge sets lap by lap
      {
        key: 'ghostArcId',
        group: 'trackmate',
        label: 'Scalextric Pro: car ID of the ghost car (1-6)',
        type: 'number',
        min: 1,
        max: 6,
        step: 1,
        default: 6,
        showIf: CAN({ ghost: ['power'] }, GHOST_DRIVEN),
        hint: 'The powerbase drives this car itself at a constant power; its controller is ignored. It cannot change lanes. Its laps never count for a driver.'
      },
      {
        key: 'ghostArcSafe',
        group: 'trackmate',
        label: 'Scalextric Pro: safe power of the ghost (1-63)',
        type: 'number',
        min: 1,
        max: 63,
        step: 1,
        default: 20,
        showIf: CAN({ ghost: ['power'] }, GHOST_DRIVEN),
        hint: 'The ghost never gets more power than this: choose one it takes every corner at. Keep it low: if the link to the powerbase is lost, the ghost keeps going until the power is switched off at the powerbase.'
      },
      {
        key: 'ghostId',
        group: 'trackmate',
        label: 'oXigen: controller of the ghost car (1-39)',
        type: 'number',
        min: 1,
        max: 39,
        step: 1,
        default: 8,
        showIf: CAN({ ghost: ['minspeed'] }, GHOST_DRIVEN),
        hint: 'Linked and switched on, with nobody holding it: the car drives itself at the minimum speed SlotForge sends. Its laps never count for a driver.'
      },
      {
        key: 'ghostSafe',
        group: 'trackmate',
        label: 'oXigen: safe speed of the ghost (1-127)',
        type: 'number',
        min: 1,
        max: 127,
        step: 1,
        default: 64,
        showIf: CAN({ ghost: ['minspeed'] }, GHOST_DRIVEN),
        hint: 'The ghost never drives faster than this: choose a speed it takes every corner at. It starts at 60 % of it and is corrected after each lap towards the ghost lap time. The dongle keeps the last speed it was sent, so this ceiling is the safety net.'
      },
      {
        key: 'ghostCu',
        group: 'trackmate',
        label: 'Carrera: the ghost car',
        type: 'select',
        default: 'cu',
        options: [
          ['cu', 'The ghost car (address 7), its speed set on the Control Unit'],
          ['throttle', 'A car under host throttle (firmware 3.38/3.39)']
        ],
        showIf: CAN({ ghost: ['address'] }, GHOST_DRIVEN),
        hint: 'Address 7 laps at the speed it was taught on the Control Unit (a trigger step, 1-15): SlotForge times it and names the level to teach it. Host throttle drives a car of addresses 1-6 at a throttle SlotForge sets lap by lap (try it on a bench first).'
      },
      // (SlotForge Grid, docs/previews/ghost-speed-level.html A) the ghost car 7's speed as a level: the trigger step 1-15 it was taught at on
      // the Control Unit (the PC cannot set it), and the advice for the ghost lap time (ghostlevel.ts; the level is remembered per track)
      {
        key: 'ghostLevel',
        group: 'trackmate',
        label: 'Ghost car speed now: level (as set on the Control Unit)',
        type: 'number',
        ui: 'ghostlevel',
        with: 'ghostLevelKnown',
        min: 1,
        max: 15,
        step: 1,
        optional: true,
        optionalMark: false,
        showIf: CAN({ ghost: ['address'] }, [{ ...GHOST_DRIVEN[0], ghostCu: ['cu', ''] }]),
        hint: 'The trigger step it was taught at (1-15). Coding the ghost: CODE twice, the lane button of a controller, hold its trigger at the step, the lane button again.'
      },
      {
        key: 'ghostLevelKnown',
        group: 'trackmate',
        label: 'Not sure',
        type: 'select',
        ui: 'with',
        default: 'on',
        options: [
          ['on', 'Known'],
          ['off', 'Not sure']
        ],
        showIf: CAN({ ghost: ['address'] }, [{ ...GHOST_DRIVEN[0], ghostCu: ['cu', ''] }]),
        hint: 'Not sure of the level: SlotForge says how many levels faster or slower to teach it.'
      },
      {
        key: 'ghostAdvice',
        group: 'trackmate',
        label: 'Advice for the ghost car',
        type: 'ghostadvice',
        transient: true,
        showIf: CAN({ ghost: ['address'] }, [{ ...GHOST_DRIVEN[0], ghostCu: ['cu', ''] }]),
        hint: 'The level to teach the ghost for the ghost lap time, from its clean laps on this track.'
      },
      {
        key: 'ghostSlot',
        group: 'trackmate',
        label: 'Carrera host throttle: address of the ghost (1-6)',
        type: 'number',
        min: 1,
        max: 6,
        step: 1,
        default: 6,
        showIf: CAN({ ghost: ['address'] }, [{ ...GHOST_DRIVEN[0], ghostCu: ['throttle'] }]),
        hint: 'Unplug the controller of this address: while the ghost drives it is ignored. Without SlotForge the car stops within a second.'
      },
      {
        key: 'ghostThrottle',
        group: 'trackmate',
        label: 'Carrera host throttle: safe throttle (1-15)',
        type: 'number',
        min: 1,
        max: 15,
        step: 1,
        default: 8,
        showIf: CAN({ ghost: ['address'] }, [{ ...GHOST_DRIVEN[0], ghostCu: ['throttle'] }]),
        hint: 'The ghost never gets more throttle than this: choose one it takes every corner at.'
      },
      {
        key: 'trackCallSummary',
        group: 'trackmate',
        label: 'Track Call Button',
        type: 'trackcallsummary',
        transient: true,
        showIf: CALLS(),
        hint: 'Set it in Start and flags › Track Call and the yellow flag.'
      },
      // (Scalextric Pro, arcrace.ts) a real pace car: a car ID the powerbase drives while the Safety Car is out
      {
        key: 'arcPace',
        group: 'pacecar',
        label: 'Scalextric Pro: a pace car leads under the Safety Car',
        ui: 'switch',
        on: 'on',
        full: true,
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: CAN({ paceCarOut: [true], paceCar: ['drive'] }, PACE_DRIVEN),
        hint: 'The powerbase drives it itself at a constant power; its controller is ignored. It cannot change lanes. Its laps never count.'
      },
      {
        key: 'arcPaceId',
        group: 'pacecar',
        label: 'Car ID of the pace car (1-6)',
        type: 'number',
        min: 1,
        max: 6,
        step: 1,
        default: 6,
        showIf: CAN({ paceCarOut: [true], paceCar: ['drive'] }, [{ ...PACE_DRIVEN[0], arcPace: ['on'] }]),
        hint: "Not the ghost's, and not a driver's. Five cars race beside it."
      },
      {
        key: 'arcPacePower',
        group: 'pacecar',
        label: 'Power of the pace car (1-63)',
        type: 'number',
        min: 1,
        max: 63,
        step: 1,
        default: 18,
        showIf: CAN({ paceCarOut: [true], paceCar: ['drive'] }, [{ ...PACE_DRIVEN[0], arcPace: ['on'] }]),
        hint: "Choose one it takes every corner at. The field is held to the Safety Car's pace behind it. Keep it low: if the link to the powerbase is lost, the pace car keeps going until the power is switched off at the powerbase."
      },
      {
        key: 'arcPaceIn',
        group: 'pacecar',
        label: 'When the Safety Car comes in, the pace car',
        ui: 'seg',
        full: true,
        type: 'select',
        default: 'stop',
        options: [
          ['stop', 'Stops after the line'],
          ['laps', 'Laps on until you stop it']
        ],
        showIf: CAN({ paceCarOut: [true], paceCar: ['drive'] }, [{ ...PACE_DRIVEN[0], arcPace: ['on'] }]),
        hint: 'Stops after the line: at its next crossing it stands just after the line, and a marshal lifts it off. The green flag waits until it has stopped. Off the Safety Car it stands at 0.'
      }
    ]
  },
  // Fuel rules: tank, a fixed use per lap, refuelling, and an optional pace reference for Push & Save. Chosen per race setup.
  fuelrules: {
    label: 'Fuel system',
    plural: 'Fuel systems',
    title: ['name'],
    extra: false,
    linked: false,
    list: ['name', 'tank', 'perLap', 'rate'],
    card: ['tank', 'perLap', 'rate'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, tank size, fuel used per lap and refuelling speed', open: true },
      { id: 'pace', title: 'Pace reference', note: 'An optional Track or Manual reference for Push & Save', open: true },
      { id: 'empty', title: 'Empty tank', note: 'What happens when the fuel runs out', open: true }
    ],
    // The form of a fuel system has a rail, as the forms of the other systems do. The three metric inputs sit together on one row.
    // 2.4.0 (System Sheet): Tank and pit first; the old pace reference is only for legacy Push & Save, so it is under Only if you need it.
    rail: [
      {
        id: 'basics',
        title: 'Tank and pit',
        ask: 'How much fuel is used, and how quickly it goes back in',
        icon: 'fuel',
        open: true,
        live: true,
        cols: 3,
        groups: ['basics']
      },
      { id: 'empty', title: 'Empty tank', ask: 'What happens when the fuel runs out', icon: 'alert', open: true, groups: ['empty'] },
      {
        id: 'pace',
        title: 'Pace reference',
        ask: 'A track or a lap time for a legacy Push & Save system',
        icon: 'gauge',
        open: true,
        live: true,
        optional: true,
        groups: ['pace']
      }
    ],
    used: { entity: 'racesetups', key: 'fuelRules' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text', placeholder: 'Name this fuel system' },
      {
        key: 'tank',
        group: 'basics',
        label: 'Tank capacity',
        formLabel: 'Tank · What a full tank holds',
        type: 'number',
        suffix: 'litres',
        default: 120,
        icon: 'fuel'
      },
      {
        key: 'perLap',
        group: 'basics',
        label: 'Fuel consumption',
        formLabel: 'Used in a lap · At normal pace',
        type: 'number',
        suffix: 'litres per lap',
        default: 2,
        icon: 'drop'
      },
      {
        key: 'rate',
        group: 'basics',
        label: 'Refuel speed',
        formLabel: 'Refuelling · How fast fuel goes back in at a stop',
        type: 'number',
        suffix: 'litres per second',
        default: 10,
        icon: 'gauge',
        hint: 'From empty, a full tank takes tank capacity divided by this speed. Balance of Power, weather and tyre effects can alter an individual stop.'
      },
      { key: 'fuelMath', group: 'basics', label: 'Fuel maths', type: 'fuelmath', transient: true, full: true },
      {
        key: 'paceSource',
        group: 'pace',
        label: 'Legacy Push & Save reference',
        ui: 'cards',
        type: 'select',
        default: 'constant',
        icons: { constant: 'drop', track: 'racesetups', manual: 'clock' },
        options: [
          ['constant', 'No custom reference', 'Legacy Push & Save uses the driver’s record or best race lap.'],
          ['track', 'Track target time', 'Use the fuel reference time saved on a Track.'],
          ['manual', 'Manual target time', 'Enter a reference time just for this Fuel System.']
        ],
        hint: 'Base fuel use is fixed per lap; enabled racing effects can change it. Current Push & Save uses the benchmark chosen in App Settings > Calculations. This reference applies only to legacy Push & Save systems.'
      },
      {
        key: 'paceTrack',
        group: 'pace',
        label: 'Track',
        type: 'ref',
        ref: 'tracks',
        blank: 'Choose a track…',
        preview: 'fueltrack',
        full: true,
        showIf: [{ paceSource: ['track'] }],
        hint: 'Its Fuel reference lap time is used only by legacy Push & Save. Changing that Track later changes this reference for future races. Current Push & Save uses App Settings > Calculations.'
      },
      {
        key: 'paceManual',
        group: 'pace',
        label: 'Manual reference lap time',
        type: 'number',
        suffix: 'seconds',
        min: 0,
        showIf: [{ paceSource: ['manual'] }],
        hint: 'Used only by the legacy Push & Save model. The App Settings benchmark model ignores this reference.'
      },
      {
        key: 'empty',
        group: 'empty',
        label: 'When the fuel runs out',
        ui: 'cards',
        type: 'select',
        default: 'retire',
        icons: { retire: 'ban', stop: 'clock', warn: 'arrow' },
        options: [
          ['retire', 'The car retires from the race'],
          ['stop', 'Laps stop counting until it has refuelled'],
          ['warn', 'The car carries on', 'A penalty system can add points for it.']
        ]
      },
      {
        key: 'voidSound',
        group: 'empty',
        label: 'A short sound for every lap that does not count',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['on', 'On'],
          ['off', 'Off']
        ],
        showIf: [{ empty: ['stop'] }],
        hint: 'So the driver hears why the lap counter stands still. It plays without an audio set too.'
      }
    ]
  },
  // Penalty systems: penalty points unlock consequences. Chosen per race setup.
  penaltysystems: {
    label: 'Penalty system',
    plural: 'Penalty systems',
    title: ['name'],
    extra: false,
    linked: false,
    list: ['name', 'ruleMode', 'dqPoints'],
    card: ['ruleMode', 'dqPoints'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, and what a driver’s growing point total does', open: true },
      { id: 'special', title: 'Special penalties', note: 'Named penalties the Race Director can give straight away', open: true },
      { id: 'deslots', title: 'Deslots', note: 'The free deslots, the repeat offender and the drive-through', open: true },
      { id: 'limits', title: 'Disqualification and automatic points', note: 'When a driver is out, and points for an empty tank' }
    ],
    // The form of a penalty system has a rail, as the form of a race setup has (1.73.0, renderer/railform.js, words in renderer/systemwords.js): a section for every group, in the colour of the system.
    // See racesetups.rail for what the parts mean; live: the section has a note under its settings that follows what is typed. used: where this system is chosen (the race setups that use it).
    // 2.4.0 (System Sheet): reworded; three sections.
    rail: [
      {
        id: 'basics',
        title: 'Points and what they cost',
        ask: 'What a driver’s growing point total does',
        icon: 'clock',
        open: true,
        live: true,
        groups: ['basics']
      },
      {
        id: 'special',
        title: 'Named penalties',
        ask: 'Buttons the Race Director can give straight away',
        icon: 'racesetups',
        open: true,
        groups: ['special']
      },
      // (race systems DP6–DP8) what deslots cost, read from the timing device (penaltyrules.ts)
      {
        id: 'deslots',
        title: 'Deslots',
        ask: 'The free deslots, the repeat offender and the drive-through',
        icon: 'bolt',
        open: true,
        groups: ['deslots']
      },
      {
        id: 'limits',
        title: 'Disqualification',
        ask: 'When a driver is out, and what an empty tank costs',
        icon: 'ban',
        optional: true,
        groups: ['limits']
      }
    ],
    used: { entity: 'racesetups', key: 'penaltySystem' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text', placeholder: 'Name this penalty system' },
      {
        key: 'ruleMode',
        group: 'basics',
        label: 'Point consequences',
        ui: 'cards',
        type: 'select',
        default: 'custom',
        icons: { time: 'clock', laps: 'flag', pit: 'pit', custom: 'sliders' },
        options: [
          ['time', 'Add time', 'Set a time total for each point level.'],
          ['laps', 'Deduct scoring laps', 'Set the scoring-lap total lost at each level.'],
          ['pit', 'Force pit stops', 'Set the mandatory stop at each level.'],
          ['custom', 'Custom rules', 'Mix time, scoring laps and mandatory pit stops in one ladder.']
        ]
      },
      {
        key: 'rules',
        group: 'basics',
        label: 'Penalty ladder',
        type: 'penaltyrules',
        full: true,
        hint: 'Each row is the total consequence from that point level onwards. A higher row replaces the earlier total; it does not add it again.'
      },
      { key: 'types', group: 'special', label: 'Special penalties', type: 'penaltytypes', optional: true },
      {
        key: 'deslotFree',
        group: 'deslots',
        label: 'Free deslots per race',
        type: 'number',
        min: 0,
        step: 1,
        default: 3,
        suffix: 'deslots',
        hint: 'A few deslots are part of racing. On Carrera the Check Lanes guess the deslots: a lower number is fairer there.'
      },
      {
        key: 'deslotPenPoints',
        group: 'deslots',
        label: 'Then penalty points per deslot',
        type: 'number',
        min: 0,
        step: 1,
        default: 2,
        suffix: 'points',
        hint: '0 = none.'
      },
      {
        key: 'repeatCount',
        group: 'deslots',
        label: 'Repeat offender: deslots',
        type: 'number',
        min: 0,
        step: 1,
        default: 3,
        hint: 'This many deslots within the laps below: the driver is over the limit of the car. 0 = off.'
      },
      {
        key: 'repeatLaps',
        group: 'deslots',
        label: 'Within (laps)',
        type: 'number',
        min: 1,
        step: 1,
        default: 5
      },
      {
        key: 'repeatAct',
        group: 'deslots',
        label: 'A repeat offender gets',
        ui: 'seg',
        type: 'select',
        default: 'slow',
        options: [
          ['slow', 'Slowed on track'],
          ['drive', 'Drive-through'],
          ['points', 'Points only']
        ],
        // (a car that cannot be slowed while it drives gets a drive-through instead: penaltyrules.ts)
        optionIf: { slow: { if: CAN({ slowCar: [true] }), kept: 'Slowed on track (here: a drive-through)' } },
        per: [
          {
            if: CAN({ slowCar: [false] }),
            set: {
              default: 'drive',
              hint: 'A drive-through is served through the pit lane. On this timing hardware a repeat offender is not slowed on track.'
            }
          }
        ],
        hint: 'Slowed on track: the car runs at a share of its top speed for some laps.'
      },
      {
        key: 'repeatPct',
        group: 'deslots',
        label: 'Slowed to (%)',
        type: 'number',
        min: 5,
        max: 100,
        step: 1,
        default: 85,
        showIf: CAN({ slowCar: [true] }, [{ repeatAct: ['slow', ''] }])
      },
      {
        key: 'repeatFor',
        group: 'deslots',
        label: 'For (laps)',
        type: 'number',
        min: 1,
        step: 1,
        default: 2,
        showIf: CAN({ slowCar: [true] }, [{ repeatAct: ['slow', ''] }])
      },
      {
        key: 'dtLaps',
        group: 'deslots',
        label: 'A drive-through is served within (laps)',
        type: 'number',
        min: 1,
        step: 1,
        default: 3,
        hint: 'Served by driving from the pit entry to the pit exit: oXigen limits the speed in between, on Carrera Grid drives the car through (firmware 3.38 or later). On Scalextric Pro the driver stops and holds the brake until the pit stop starts.'
      },
      {
        key: 'dtStopGo',
        group: 'deslots',
        label: 'Not served: a stop-go of (seconds)',
        type: 'number',
        min: 1,
        step: 1,
        default: 5,
        hint: 'The car is held still in the pit lane for these seconds (on Carrera with Hold cars that must stand on; else the driver keeps it still).'
      },
      {
        key: 'dqOn',
        group: 'limits',
        label: 'Disqualify at a point limit',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ]
      },
      {
        key: 'dqPoints',
        group: 'limits',
        label: 'Disqualify at this many points',
        formLabel: 'Point limit · A driver with this many points is out',
        type: 'number',
        min: 1,
        suffix: 'points',
        default: 10,
        showIf: [{ dqOn: ['on'] }]
      },
      {
        key: 'dqUnserved',
        group: 'limits',
        label: 'Disqualify if a mandatory penalty stop is unserved at the finish',
        formLabel: 'Unserved penalty stop · Disqualify a driver who has not served it by the finish',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ]
      },
      {
        key: 'fuelPoints',
        group: 'limits',
        label: 'Penalty points for every lap driven on an empty tank',
        formLabel: 'Empty tank · Points for every lap on an empty tank',
        type: 'number',
        suffix: 'points',
        optional: true,
        hint: 'Only for fuel systems where the car carries on when the fuel runs out. Empty or 0 = no points.'
      }
    ]
  },
  // Damage systems: the levels of damage a car can have, what each level asks of the pit stop, and the incidents the Race Director can give. Chosen per race setup.
  damagesystems: {
    label: 'Damage system',
    plural: 'Damage systems',
    title: ['name'],
    extra: false,
    linked: false,
    list: ['name', 'stop', 'deslotMode'],
    card: ['stop', 'deslotMode'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, the stop in the pits and the damage of a deslot', open: true },
      { id: 'levels', title: 'Levels', note: 'How much damage asks for which stop in the pits', open: true },
      { id: 'incidents', title: 'Incidents', note: 'What the Race Director can give a car with a button', open: true },
      { id: 'failures', title: 'Car Failures', note: 'Failures that strike a car at random during a race (off to begin with)' },
      { id: 'fines', title: 'Penalty points', note: 'For a stop that is late, and for leaving too early' }
    ],
    // The form of a damage system has a rail (1.73.0), as the form of a penalty system does; see there.
    // 2.4.0 (System Sheet): the penalty points for a late or early stop sit with the levels whose deadlines they follow.
    rail: [
      {
        id: 'basics',
        title: 'The repair stop',
        ask: 'How the repair works, and what a deslot costs',
        icon: 'garage',
        open: true,
        groups: ['basics']
      },
      {
        id: 'levels',
        title: 'Damage levels',
        ask: 'Which damage asks for which stop, and what a late or early stop costs',
        icon: 'stairs',
        open: true,
        groups: ['levels', 'fines']
      },
      { id: 'incidents', title: 'Incidents', ask: 'The buttons the Race Director gets', icon: 'bolt', open: true, groups: ['incidents'] },
      {
        id: 'failures',
        title: 'Car failures',
        ask: 'Failures that strike a car at random',
        icon: 'cog',
        optional: true,
        groups: ['failures']
      }
    ],
    used: { entity: 'racesetups', key: 'damageSystem' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text', placeholder: 'Name this damage system' },
      {
        key: 'stop',
        group: 'basics',
        label: 'Repair and the other work in the stop',
        ui: 'cards',
        type: 'select',
        default: 'overlap',
        icons: { overlap: 'parallel', add: 'arrow' },
        options: [
          ['overlap', 'At the same time', 'The longest job counts: a repair of 15 seconds and refuelling for 8 seconds is 15 seconds.'],
          ['add', 'One after the other', 'The repair starts when the other work in the stop is done.']
        ],
        hint: 'Repairs can overlap refuelling or follow it. Tyre changes have their own duration and order in Tyre Wear. An enabled fixed Service Stop fits ordinary work into its timer; penalty time is additional.'
      },
      // (race systems DP2) a deslot costs damage by how long the car was off the slot
      {
        key: 'deslotMode',
        group: 'basics',
        label: 'A deslot costs',
        ui: 'seg',
        type: 'select',
        default: 'graded',
        options: [
          ['graded', 'By the time off'],
          ['flat', 'The same every time']
        ],
        hint: "oXigen says when a car left the slot and when it was back. Carrera does not: a Check Lanes sector over 3 × its best counts as one deslot of the short step; without sectors, a lap over the track's deslot time."
      },
      {
        key: 'deslotShort',
        group: 'basics',
        label: 'Off the slot for a short time (an off)',
        type: 'number',
        suffix: 'points',
        min: 0,
        step: 1,
        default: 1,
        showIf: [{ deslotMode: ['graded', ''] }]
      },
      {
        key: 'deslotMid',
        group: 'basics',
        label: 'Off between the two steps (a crash)',
        type: 'number',
        suffix: 'points',
        min: 0,
        step: 1,
        default: 2,
        showIf: [{ deslotMode: ['graded', ''] }]
      },
      {
        key: 'deslotLong',
        group: 'basics',
        label: 'Off longer than the long step (a heavy crash)',
        type: 'number',
        suffix: 'points',
        min: 0,
        step: 1,
        default: 3,
        showIf: [{ deslotMode: ['graded', ''] }]
      },
      {
        key: 'deslotShortS',
        group: 'basics',
        label: 'Short step ends at (seconds)',
        type: 'number',
        min: 0,
        step: 0.5,
        default: 2,
        showIf: [{ deslotMode: ['graded', ''] }]
      },
      {
        key: 'deslotLongS',
        group: 'basics',
        label: 'Long step starts at (seconds)',
        type: 'number',
        min: 0,
        step: 0.5,
        default: 8,
        showIf: [{ deslotMode: ['graded', ''] }],
        hint: 'A slow marshal adds to the time off, so the long step is set high.'
      },
      {
        key: 'deslotPoints',
        group: 'basics',
        label: 'Damage points for a deslot',
        formLabel: 'Deslot · Damage points a deslot gives',
        type: 'number',
        suffix: 'points',
        min: 0,
        default: 1,
        showIf: [{ deslotMode: ['flat'] }],
        hint: 'A deslot gives this many damage points: on oXigen when the car leaves the slot, otherwise a lap slower than the deslot time of the track (Tracks > Lap time limits). 0 = none.'
      },
      { key: 'levels', group: 'levels', label: 'Levels', type: 'damagelevels', optional: true },
      { key: 'incidents', group: 'incidents', label: 'Incidents', type: 'damageincidents', optional: true },
      // (race systems DP3) two cars off the slot within 0.6 s: a contact card on Race Control
      {
        key: 'contactPoints',
        group: 'incidents',
        label: 'Contact: damage points for the car the Race Director picks',
        type: 'number',
        suffix: 'points',
        min: 0,
        step: 1,
        default: 2,
        hint: 'oXigen: two cars off the slot within 0.6 s raise a contact card. Both keep their own deslot points; Racing incident gives nothing more. 0 = no card. On Carrera the Contact button stays.'
      },
      {
        key: 'failuresOn',
        group: 'failures',
        label: 'Car Failures',
        ask: 'Cars get failures at random during a race',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On: cars get failures at random during a race']
        ],
        hint: 'A failure (a slow puncture, brakes that do not work, an engine that gives up) strikes a car at a random moment, without a hit. It asks a stop in the pits, like a level of damage, and adds no damage points. Cars are rolled when the race starts, every heat again.'
      },
      { key: 'failures', group: 'failures', label: 'The failures', type: 'carfailures', optional: true, showIf: [{ failuresOn: ['on'] }] },
      {
        key: 'failFrom',
        group: 'failures',
        label: 'Earliest moment of a failure (% of the race)',
        type: 'number',
        min: 0,
        max: 100,
        default: 10,
        showIf: [{ failuresOn: ['on'] }],
        hint: 'A failure never comes before this part of the race (of its laps, or of its time).'
      },
      {
        key: 'failTo',
        group: 'failures',
        label: 'Latest moment of a failure (% of the race)',
        type: 'number',
        min: 0,
        max: 100,
        default: 90,
        showIf: [{ failuresOn: ['on'] }],
        hint: 'A failure never comes after this part of the race. A failure never comes in the first lap or the last one.'
      },
      {
        key: 'failMax',
        group: 'failures',
        label: 'Failures for a car in a race, at most',
        formLabel: 'At most · Failures for one car in a race',
        type: 'number',
        min: 1,
        default: 1,
        showIf: [{ failuresOn: ['on'] }],
        hint: 'When more failures come up for a car than this, a few are kept at random. A car has one failure at a time: the next comes after the stop that cleared the first.'
      },
      // (race systems rework FF5–FF7, docs/previews/race-systems-fuel-failures.html option A)
      {
        key: 'failChance',
        group: 'failures',
        label: 'The chance',
        ui: 'seg',
        full: true,
        type: 'select',
        default: Fl.ACT_DEFAULTS.chance,
        options: [
          ['fixed', 'Fixed'],
          ['abuse', 'Grows with abuse']
        ],
        showIf: [{ failuresOn: ['on'] }],
        hint: 'Fixed: each car is rolled once at the start. Grows with abuse: each lap is rolled; time at full throttle loads an engine failure, deslots a puncture. Over a race driven normally the chance is the one in the list.'
      },
      {
        key: 'failEngineX',
        group: 'failures',
        label: 'Engine: × per 10 % of the race at full throttle',
        type: 'number',
        min: 1,
        max: 5,
        step: 0.05,
        default: Fl.ACT_DEFAULTS.engineX,
        showIf: [{ failuresOn: ['on'], failChance: ['abuse'] }],
        hint: 'Over 60 % of the time at full throttle (oXigen).'
      },
      {
        key: 'failPunctureAdd',
        group: 'failures',
        label: 'Puncture: + per deslot (%)',
        type: 'number',
        min: 0,
        max: 50,
        step: 0.1,
        default: Fl.ACT_DEFAULTS.punctureAdd,
        showIf: [{ failuresOn: ['on'], failChance: ['abuse'] }]
      },
      {
        key: 'failWarn',
        group: 'failures',
        label: 'Warn one lap before',
        ask: 'Warn one lap before',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['on', 'On'],
          ['off', 'Off']
        ],
        showIf: [{ failuresOn: ['on'] }],
        hint: 'A call on the commentary ("Car 3 sounds rough") and −3 % top speed, one lap before the failure strikes.'
      },
      {
        key: 'failRetire',
        group: 'failures',
        label: 'A car that must retire',
        ui: 'seg',
        full: true,
        type: 'select',
        default: Fl.ACT_DEFAULTS.retire,
        options: [
          ['limp', 'Limps to the pit lane'],
          ['stop', 'Stops where it is']
        ],
        showIf: [{ failuresOn: ['on'] }],
        hint: 'Limps to the pit lane (with car control, where a car can be made to drive itself: oXigen): after a lap at its own top speed the car drives itself in at 15 %, the pit-side lane forced, and is held there. Stops where it is: the lap after it struck the car retires on the spot. Carrera and Scalextric Pro always stop it where it is (on Carrera held with Hold cars that must stand on).'
      },
      {
        key: 'latePoints',
        group: 'fines',
        label: 'Penalty points for every lap after the deadline of a level',
        formLabel: 'Late stop · Points for every lap after the deadline of a level',
        type: 'number',
        suffix: 'points',
        min: 0,
        default: 1,
        hint: 'A level can say the car must be in the pits within some laps. It needs a penalty system in the race setup; without one the late lap is only called out. 0 = none.'
      },
      {
        key: 'earlyPoints',
        group: 'fines',
        label: 'Penalty points for leaving before the repair is done',
        formLabel: 'Leaving early · Points for leaving before the repair is done',
        type: 'number',
        suffix: 'points',
        min: 0,
        default: 1,
        hint: 'Only where the timing device cannot hold the car: oXigen, Scalextric Pro, and Carrera with Hold cars that must stand on, keep the car in the pit lane until the repair is done. The damage stays. It needs a penalty system in the race setup. 0 = none.'
      }
    ]
  },
  // Tyre wear systems (1.40.0): tyres lose life from 100% to 0% while a car drives, a pit stop gives a fresh set, and the life helps or hinders the car. Chosen per race setup.
  tyrewearsystems: {
    label: 'Tyre wear system',
    plural: 'Tyre wear systems',
    title: ['name'],
    extra: false,
    linked: false,
    list: ['name', 'unit', 'zero', 'changeSeconds'],
    card: ['unit', 'zero', 'changeSeconds'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      {
        id: 'basics',
        title: 'Counting',
        note: 'Per lap or per distance, and where wear counts',
        open: true
      },
      { id: 'tyres', title: 'Tyres', note: 'How long a fresh set lasts at normal pace', open: true },
      {
        id: 'temperature',
        title: 'Temperature & Warm-Up',
        note: 'Optional simulated temperature, working ranges and extra wear',
        open: false
      },
      {
        id: 'effect',
        title: 'What worn tyres do',
        note: 'Helping and hindering the car through the fuel rules, and what happens at 0%',
        open: true
      },
      { id: 'pit', title: 'Tyre change', note: 'How long changing tyres takes' },
      {
        id: 'weather',
        title: 'Wear in the weather',
        note: 'How much faster or slower a tyre wears in dry, cloudy, wet and clearing weather (only used in a race with a Weather System)'
      },
      {
        id: 'mand',
        title: 'Mandatory stops',
        note: 'Stops for tyres, and two different dry tyres, that every car must have made by the finish'
      },
      {
        id: 'sets',
        title: 'Sets',
        note: 'How many sets of every tyre a car or a team has, and what the Race Director can queue for the next stop'
      },
      {
        id: 'warn',
        title: 'Warnings',
        note: 'Where the life of the tyres turns amber and red on the widgets, and when the audio set speaks'
      }
    ],
    // The form of a tyre wear system has a rail (1.75.0), as the forms of the other systems do; see penaltysystems.rail. The old group Where it applies (practice and qualifying) is part of Basics now.
    // cols: 3 puts three settings on a row (the three switches of What worn tyres do, the two places of Basics).
    // 2.4.0 (System Sheet): six sections on one page, regrouped: Wear holds Basics and The tyres; Pit stops and sets holds the pit stop, the sets and the mandatory stops.
    rail: [
      {
        id: 'basics',
        title: 'Wear',
        ask: 'How wear is counted, where, and how long each tyre lasts',
        icon: 'tyre',
        open: true,
        live: true,
        cols: 3,
        groups: ['basics', 'tyres']
      },
      {
        id: 'effect',
        title: 'Worn tyres',
        ask: 'Do they change the car, and what happens at 0%?',
        icon: 'gauge',
        open: true,
        cols: 3,
        groups: ['effect']
      },
      {
        id: 'pit',
        title: 'Pit stops and sets',
        ask: 'The tyre change, the sets each car has, and the stops it must make',
        icon: 'garage',
        groups: ['pit', 'sets', 'mand']
      },
      {
        id: 'warn',
        title: 'Warnings',
        ask: 'When the widgets change colour, and when the audio set speaks',
        icon: 'bell',
        live: true,
        groups: ['warn']
      },
      {
        id: 'temperature',
        title: 'Temperature',
        ask: 'How tyres warm up and cool down',
        icon: 'tyre',
        optional: true,
        live: true,
        groups: ['temperature']
      },
      {
        id: 'weather',
        title: 'Weather',
        ask: 'How much faster or slower a tyre wears in each kind of weather',
        icon: 'weather',
        optional: true,
        groups: ['weather']
      }
    ],
    used: { entity: 'racesetups', key: 'tyreWear' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text', placeholder: 'Name this tyre wear system' },
      {
        key: 'unit',
        group: 'basics',
        label: 'Wear is counted per',
        ui: 'seg',
        full: true,
        type: 'select',
        default: Tw.DEFAULTS.unit,
        options: [
          ['lap', 'Lap'],
          ['distance', 'Distance']
        ],
        hint: 'Distance counts the wear per 100 m, or per 100 ft when the distance unit of the app is feet. It uses the length of the track. Choose it for Distance Racing: the numbers below are then per 100 m (100 ft), and the widgets say how many metres (feet) of tyre are left. A track without a length counts every lap as the distance.'
      },
      {
        key: 'practice',
        group: 'basics',
        label: 'Tyres also wear in practice',
        ask: 'Tyres also wear in practice',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: Tw.DEFAULTS.practice,
        options: [
          ['off', 'No tyre wear'],
          ['on', 'Tyre wear']
        ]
      },
      {
        key: 'qualifying',
        group: 'basics',
        label: 'Tyres also wear in qualifying',
        ask: 'Tyres also wear in qualifying',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: Tw.DEFAULTS.qualifying,
        options: [
          ['off', 'No tyre wear'],
          ['on', 'Tyre wear']
        ]
      },
      // (race systems rework WT4, docs/previews/race-systems-weather-tyres.html option A) what wears a tyre
      {
        key: 'wearFrom',
        group: 'basics',
        label: 'Wear comes from',
        ui: 'seg',
        full: true,
        type: 'select',
        default: Tw.DEFAULTS.wearFrom,
        options: [
          ['laps', 'Laps only'],
          ['car', 'What the car did']
        ],
        hint: 'What the car did: on oXigen the trigger, the lane changes and the deslots of each lap; on Carrera the laps and the guessed deslots (a slow lap or sector). Where the trigger is known it replaces the lap-time factor of Push & Save.'
      },
      {
        key: 'wearLow',
        group: 'basics',
        label: 'Wear at no throttle (×)',
        type: 'number',
        min: 0,
        max: 3,
        step: 0.05,
        default: Tw.DEFAULTS.wearLow,
        showIf: [{ wearFrom: ['car'] }]
      },
      {
        key: 'wearHigh',
        group: 'basics',
        label: 'Wear at full throttle all lap (×)',
        type: 'number',
        min: 0,
        max: 3,
        step: 0.05,
        default: Tw.DEFAULTS.wearHigh,
        showIf: [{ wearFrom: ['car'] }],
        hint: 'Between the two: by the time at full throttle.'
      },
      {
        key: 'wearLane',
        group: 'basics',
        label: 'Per lane change (%)',
        type: 'number',
        min: 0,
        max: 20,
        step: 0.1,
        default: Tw.DEFAULTS.wearLane,
        showIf: [{ wearFrom: ['car'] }]
      },
      {
        key: 'wearDeslot',
        group: 'basics',
        label: 'Per deslot (%)',
        type: 'number',
        min: 0,
        max: 50,
        step: 0.5,
        default: Tw.DEFAULTS.wearDeslot,
        showIf: [{ wearFrom: ['car'] }],
        hint: 'A flat spot.'
      },
      { key: 'tyres', group: 'tyres', label: 'Tyres', type: 'tyretable' },
      {
        key: 'tempOn',
        group: 'temperature',
        label: 'Simulate tyre temperature',
        ask: 'Simulate tyre temperature',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        hint: 'Optional gameplay model. Cold and hot tyres add wear once, alongside Push & Save and weather effects. Measured lap times and hardware outputs are unchanged.'
      },
      {
        key: 'temperature',
        group: 'temperature',
        label: 'Compound temperatures',
        type: 'tyretemperature',
        full: true,
        showIf: [{ tempOn: ['on'] }]
      },
      {
        key: 'effect',
        group: 'effect',
        label: 'Hinder or help the car through the fuel rules',
        ask: 'Hinder or help the car through the fuel rules',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: Tw.DEFAULTS.effect,
        options: [
          ['on', 'Yes (needs a Fuel system)'],
          ['off', 'No']
        ],
        hint: 'Needs a Fuel system in the race setup. The grip curve of every tyre (in The tyres) decides how much. It works like Balance of Power: a hindered car uses more fuel a lap and refuels slower, and together with Balance of Power and the weather the percentages are added (never more than 90%). Lap times and records are never changed.'
      },
      {
        key: 'eUse',
        group: 'effect',
        label: 'The fuel used in a lap',
        ask: 'The fuel used in a lap',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: Tw.DEFAULTS.eUse,
        options: [
          ['on', 'Yes'],
          ['off', 'No']
        ],
        showIf: [{ effect: ['on'] }]
      },
      {
        key: 'eRate',
        group: 'effect',
        label: 'The refuelling speed',
        ask: 'The refuelling speed',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: Tw.DEFAULTS.eRate,
        options: [
          ['on', 'Yes'],
          ['off', 'No']
        ],
        showIf: [{ effect: ['on'] }]
      },
      {
        key: 'eTank',
        group: 'effect',
        label: 'The size of the tank',
        ask: 'The size of the tank',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: Tw.DEFAULTS.eTank,
        options: [
          ['off', 'No'],
          ['on', 'Yes']
        ],
        showIf: [{ effect: ['on'] }]
      },
      // (race systems rework WT5, option A) a worn set loses the brake too
      {
        key: 'wornBrake',
        group: 'effect',
        label: 'The brake of a worn set',
        ui: 'seg',
        full: true,
        type: 'select',
        default: Tw.DEFAULTS.wornBrake,
        options: [
          ['curve', 'Follows the grip curve'],
          ['stays', 'Stays']
        ],
        hint: 'Follows the grip curve: the curve that sets the top speed (Car control on oXigen and Scalextric Pro) sets the brake too (oXigen), twice its effect: a Soft at 10 % runs at 80 % and brakes at 60 %. On Carrera a set under 10 % costs one speed level (Car control › Reprogram the speed during a race).'
      },
      {
        key: 'zero',
        group: 'effect',
        label: 'When the tyres reach 0%',
        ui: 'cards',
        type: 'select',
        default: Tw.DEFAULTS.zero,
        options: [
          ['none', 'Nothing, only show it', 'The tyres are shown as worn out and the car races on.'],
          ['points', 'Penalty points every lap', 'Every lap on worn out tyres adds penalty points.'],
          ['lap', 'The lap does not count', 'Laps are not counted until the car has been in the pits for new tyres.'],
          ['retire', 'The car retires', 'The car is out of the race.']
        ],
        hint: 'Works without Fuel too. It applies from the lap after the one that wore the tyres out, until the car has been in the pits for new tyres. Nothing: the car races on. The lap does not count: the car drives on, but its laps are not counted until it has been in the pits for new tyres.'
      },
      {
        key: 'zeroPoints',
        group: 'effect',
        label: 'Penalty points every lap',
        formLabel: 'Penalty points · Every lap on a tyre at 0%',
        type: 'number',
        suffix: 'points',
        min: 0,
        default: Tw.DEFAULTS.zeroPoints,
        showIf: [{ zero: ['points'] }],
        hint: 'Needs a penalty system in the race setup. Without one nothing is added.'
      },
      {
        key: 'changeSeconds',
        group: 'pit',
        label: 'Changing tyres takes',
        type: 'number',
        suffix: 'seconds',
        min: 0,
        default: Tw.DEFAULTS.changeSeconds,
        hint: '0 means no time: the new set is on when the pit stop starts. A car must stand in the pit lane that long; one that leaves earlier keeps its worn tyres (and it is logged). The seconds count from the moment the car stopped in the pit lane.'
      },
      {
        key: 'stop',
        group: 'pit',
        label: 'Together with the other work in the stop (refuelling, repair, driver swap)',
        ui: 'cards',
        type: 'select',
        default: Tw.DEFAULTS.stop,
        icons: { overlap: 'parallel', add: 'arrow' },
        options: [
          ['overlap', 'At the same time', 'The longest job counts.'],
          ['add', 'One after the other', 'The times of the jobs add up.']
        ]
      },
      { key: 'mult', group: 'weather', label: 'Wear in the weather', type: 'wxmult' },
      {
        key: 'mandStops',
        group: 'mand',
        label: 'Stops for tyres every car must make (0 = none)',
        formLabel: 'Tyre stops · Every car must make (0 is none)',
        type: 'number',
        suffix: 'stops',
        min: 0,
        max: 20,
        default: Tw.DEFAULTS.mandStops,
        hint: 'A stop counts when tyres were fitted in it (a car that leaves before the tyre change is done, or finds no set left, has not made one). Judged when a car finishes, or when the race ends; a race that is stopped by the Race Director is not judged. A car that retires or is disqualified is not judged. Every heat of a heat race is judged on its own. Only in a race, a timed race, heats and an Endurance Race, never in practice or qualifying.'
      },
      {
        key: 'mandTwo',
        group: 'mand',
        label: 'Two different dry tyres must be used',
        ask: 'Two different dry tyres must be used',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: Tw.DEFAULTS.mandTwo,
        options: [
          ['off', 'No'],
          ['on', 'Yes']
        ],
        hint: 'As in Formula 1: a car must have driven laps on at least two different dry tyres (Hard, Medium, Soft, Supersoft). A car that raced on Intermediate or Wet tyres has kept the rule, as in a wet race.'
      },
      {
        key: 'mandPenalty',
        group: 'mand',
        label: 'A car that did not keep the rule gets',
        ui: 'cards',
        type: 'select',
        default: Tw.DEFAULTS.mandPenalty,
        options: [
          ['none', 'Only noted', 'It shows in the results, nothing else happens.'],
          ['time', 'Seconds added', 'Added to the race time of the car, whatever the penalty system says.'],
          ['points', 'Penalty points', 'Needs a penalty system in the race setup.'],
          ['dq', 'Disqualified', 'The car is put last, out of the race.']
        ],
        hint: 'Only used when a rule above is set. Without a penalty system, penalty points give nothing (and the result says so).'
      },
      {
        key: 'mandSeconds',
        group: 'mand',
        label: 'Seconds added to the race time',
        type: 'number',
        suffix: 'seconds',
        min: 0,
        max: 3600,
        default: Tw.DEFAULTS.mandSeconds,
        showIf: [{ mandPenalty: ['time'] }]
      },
      {
        key: 'mandPoints',
        group: 'mand',
        label: 'Penalty points',
        type: 'number',
        suffix: 'points',
        min: 0,
        max: 100,
        default: Tw.DEFAULTS.mandPoints,
        showIf: [{ mandPenalty: ['points'] }]
      },
      {
        key: 'setsMode',
        group: 'sets',
        label: 'The sets belong to',
        ui: 'cards',
        type: 'select',
        default: Tw.DEFAULTS.setsMode,
        options: [
          ['none', 'No limit', 'Every stop gives a fresh set of the same tyre.'],
          ['car', 'Each car has its own', 'A car has its own box of sets.'],
          ['team', 'The team shares them', 'All the cars of a team take their sets from one box (a car with no team has a box of its own).']
        ],
        hint: 'With no limit the Race Director can still queue another tyre for the next stop.'
      },
      {
        key: 'sets',
        group: 'sets',
        label: 'Sets of every tyre',
        type: 'tyresets',
        showIf: [{ setsMode: ['car', 'team'] }],
        hint: 'The set a car starts on counts as one. 0 means that tyre is not allowed in this race. A set that was taken off is not used again, and a tyre with no sets left can not be fitted or queued: the car then gets its own tyre, or a dry tyre that is left (and keeps its worn tyres when there is nothing left to fit). In a race with weather the rain brings Intermediate or Wet tyres at the next stop, from their sets, before a tyre the Race Director queued.'
      },
      {
        key: 'warn',
        group: 'warn',
        label: 'Amber · life left when the widgets turn amber',
        type: 'number',
        suffix: '%',
        min: 0,
        max: 100,
        default: Tw.DEFAULTS.warn
      },
      {
        key: 'crit',
        group: 'warn',
        label: 'Red · life left when the widgets turn red',
        type: 'number',
        suffix: '%',
        min: 0,
        max: 100,
        default: Tw.DEFAULTS.crit
      },
      {
        key: 'call1',
        group: 'warn',
        label: 'First audio call · at this much life left',
        type: 'number',
        suffix: '%',
        min: 1,
        max: 99,
        default: Tw.DEFAULTS.call1,
        hint: 'The audio set says "tyres at 50 percent" when the tyres have this much life left or less (the call "A car\'s tyres reach a wear level" in the group Tyre wear). Each of the three levels is said once for every set of tyres. Empty = no call at this level.'
      },
      {
        key: 'call2',
        group: 'warn',
        label: 'Second audio call',
        type: 'number',
        suffix: '%',
        min: 1,
        max: 99,
        default: Tw.DEFAULTS.call2
      },
      {
        key: 'call3',
        group: 'warn',
        label: 'Third audio call',
        type: 'number',
        suffix: '%',
        min: 1,
        max: 99,
        default: Tw.DEFAULTS.call3
      }
    ]
  },
  // Safety car systems (1.53.0): a few settings bundled in one record, chosen per race setup (Rules and systems). The Safety Car is out while the yellow flag is up (see safetycar.js).
  safetycarsystems: {
    label: 'Safety car system',
    plural: 'Safety car systems',
    title: ['name'],
    extra: false,
    linked: false,
    list: ['name', 'target', 'pitPercent'],
    card: ['target', 'pitPercent'],
    // 1.76.0: Basics, Lap times and Pit stops are one group, Behind the Safety Car (the board has them in one card); the random flags are three groups in one section (bare: the group has no heading of its own)
    groups: [
      {
        id: 'held',
        title: 'Under the Safety Car',
        note: 'What holds the field while the Safety Car is out: the pace, the lanes and no overtaking',
        open: true
      },
      {
        id: 'behind',
        title: 'Target pace',
        note: 'How slowly the cars must drive while the Safety Car is out (it follows the yellow flag and Track Call)',
        open: true
      },
      { id: 'scpoints', title: 'Penalty points', note: 'For a lap faster than the target', open: true },
      { id: 'scpit', title: 'Pit work', note: 'Shorter work in the pits behind the Safety Car', open: true },
      {
        id: 'random',
        title: 'Random Flags',
        note: 'Safety Car periods at random moments, as if another car on track caused them',
        open: false,
        bare: true
      },
      { id: 'when', title: 'When', note: 'Between which moments in the race a flag can come, and how far apart', bare: false },
      { id: 'ends', title: 'How long', note: 'How a flag ends, how long it lasts and a warning before it comes', bare: true }
    ],
    // The form of a safety car system has a rail (1.76.0), as the forms of the other systems do; see penaltysystems.rail. cols: 3 puts three settings on a row.
    // 2.4.0 (System Sheet): the old Behind the Safety Car is three sections: the target pace, its penalty points and the pit work.
    rail: [
      {
        id: 'held',
        title: 'Under the Safety Car',
        ask: 'The field held behind a pace',
        icon: 'safetycar',
        open: true,
        cols: 3,
        groups: ['held']
      },
      {
        id: 'behind',
        title: 'Target pace',
        ask: 'How slowly the cars drive behind the Safety Car',
        icon: 'safetycar',
        open: true,
        live: true,
        cols: 3,
        groups: ['behind']
      },
      {
        id: 'scpoints',
        title: 'Penalty points',
        ask: 'What a lap faster than the target costs',
        icon: 'penalty',
        open: true,
        groups: ['scpoints']
      },
      { id: 'scpit', title: 'Pit work', ask: 'How much shorter the work in the pits is', icon: 'garage', open: true, groups: ['scpit'] },
      {
        id: 'flags',
        title: 'Random flags',
        ask: 'Safety Car periods at random moments',
        icon: 'dice',
        optional: true,
        cols: 3,
        groups: ['random', 'when', 'ends']
      }
    ],
    used: { entity: 'racesetups', key: 'safetyCar' },
    fields: [
      { key: 'name', group: 'behind', label: 'Name', type: 'text', placeholder: 'Name this safety car system' },
      {
        key: 'safetyTrack',
        group: 'behind',
        label: 'Reference Track',
        type: 'ref',
        ref: 'tracks',
        blank: 'No reference track',
        preview: 'safetytrack',
        tone: 'safetycar',
        hint: 'For setup only: its saved Fuel reference lap is shown beside your Safety Car target. It never changes a race by itself.'
      },
      // (race systems rework, FS1, FS5: docs/previews/race-systems-flags-safetycar.html, option A) the package the cars obey
      {
        key: 'pace',
        group: 'held',
        label: 'Pace (%)',
        formLabel: 'Pace · Every car is held at this share of its top speed',
        type: 'number',
        suffix: '%',
        min: 5,
        max: 100,
        default: Sc.DEFAULTS.pace,
        tone: 'safetycar',
        hint: 'Where the timing hardware slows every car while it drives (oXigen, Scalextric Pro). On Carrera the virtual Safety Car or the PACE CAR key holds the field.'
      },
      {
        key: 'lanes',
        group: 'held',
        label: 'Lane changes',
        ui: 'seg',
        type: 'select',
        default: Sc.DEFAULTS.lanes,
        options: [
          ['free', 'Allowed'],
          ['locked', 'Locked']
        ],
        showIf: CAN({ lockLanes: [true] }),
        askedOnly: true,
        hint: 'Locked: the lane-change buttons do nothing until green.'
      },
      {
        key: 'overtake',
        group: 'held',
        label: 'A car that overtakes gets',
        ui: 'seg',
        type: 'select',
        default: Sc.DEFAULTS.overtake,
        options: Sc.OVERTAKE,
        hint: 'Checked at the line from the order of the race (on Carrera the order the position tower shows). A place gained from a car in the pit lane or off the slot is free.'
      },
      {
        key: 'passPoints',
        group: 'held',
        label: 'Points for a place gained',
        type: 'number',
        suffix: 'points',
        min: 0,
        max: 100,
        default: Sc.DEFAULTS.passPoints,
        showIf: [{ overtake: ['points', 'giveback'] }],
        hint: 'Needs a Penalty System. Give it back: the points only when the place is not given back by the green.'
      },
      {
        key: 'cuMode',
        group: 'held',
        label: 'The field is held by',
        ui: 'seg',
        type: 'select',
        default: Sc.DEFAULTS.cuMode,
        options: [
          ['vsc', 'Virtual Safety Car'],
          ['pace', 'The PACE CAR key']
        ],
        showIf: CAN({ topSpeed: ['program'] }),
        hint: 'Virtual Safety Car: every car one speed level down, so the cars keep their own lines; it needs Car control › Reprogram the speed during a race, else the PACE CAR key holds the field. The PACE CAR key: the target lap below still applies.'
      },
      {
        key: 'targetOn',
        group: 'behind',
        label: 'Enforce Safety Car target pace',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        tone: 'safetycar',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        hint: 'Only where the device does not hold the pace: on Carrera with the PACE CAR key, or a track without a timing device. oXigen and Scalextric Pro hold every car at the pace, so there is no target.'
      },
      {
        key: 'target',
        group: 'behind',
        label: 'Target lap time',
        formLabel: 'Target lap time · A full lap behind the Safety Car takes at least this long',
        type: 'number',
        suffix: 'seconds',
        min: 0,
        max: 3600,
        default: Sc.DEFAULTS.target,
        tone: 'safetycar',
        showIf: [{ targetOn: ['on'] }],
        hint: 'A full lap behind the Safety Car must take at least this long. A too fast lap partly before the Safety Car came out does not count. Use the reference Track above as a guide; 0 means no limit.'
      },
      {
        key: 'pointsOn',
        group: 'scpoints',
        label: 'Penalty points for failing target lap time',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        tone: 'safetycar',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: [{ targetOn: ['on'] }],
        hint: 'Off: a fast Safety Car lap is still called out and marked, but no penalty points are given.'
      },
      {
        key: 'points',
        group: 'scpoints',
        label: 'Points for each failed target lap',
        formLabel: 'Points · For every lap faster than the target',
        type: 'number',
        suffix: 'points',
        min: 0,
        max: 100,
        default: Sc.DEFAULTS.points,
        tone: 'safetycar',
        showIf: [{ targetOn: ['on'], pointsOn: ['on'] }],
        hint: 'Given for every full Safety Car lap that is faster than the target. It needs a penalty system in the Race Setup.'
      },
      {
        key: 'pitOn',
        group: 'scpit',
        label: 'Reduce service work in the pits',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        tone: 'safetycar',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        hint: 'Applies to refuelling, repairs and tyre changes when the car enters the pits while the Safety Car is out.'
      },
      {
        key: 'pitPercent',
        group: 'scpit',
        label: 'Service work reduction',
        formLabel: 'Shorter by · How much less work a stop has',
        type: 'number',
        suffix: 'percent',
        min: 0,
        max: Sc.MAX_PIT,
        default: Sc.DEFAULTS.pitPercent,
        tone: 'safetycar',
        showIf: [{ pitOn: ['on'] }],
        hint: '50% makes a 10 second tyre change take 5 seconds. Fixed when a car comes in: Driver swaps, served penalties and pit-entry timing are not shortened.'
      },
      {
        key: 'rndOn',
        group: 'random',
        label: 'Random Flags',
        ask: 'Random Flags',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: Sc.RND_DEFAULTS.on,
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        hint: 'On: the yellow flag, with the Safety Car rules above, comes at random moments as if another car caused it. The Race Director can still lift a flag early.'
      },
      {
        key: 'rndPitExit',
        group: 'random',
        label: 'Hold cars at pit exit during a Random Flag',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        showIf: [{ rndOn: ['on'] }],
        hint: 'Cars already in the pits, and cars that enter while that Random Flag is active, wait until it ends. This is enforced when the Race Setup has Service Stop on; otherwise it is shown as a Race Director instruction.'
      },
      {
        key: 'rndNote',
        group: 'random',
        label: 'Race Director instruction',
        type: 'text',
        maxLength: 180,
        placeholder: 'For example: pit lane closed — hold at exit',
        showIf: [{ rndOn: ['on'] }],
        hint: 'A short custom rule shown in the event log whenever a Random Flag begins. It informs the Race Director; it does not invent an untested automatic rule.'
      },
      {
        key: 'rndLine',
        group: 'random',
        label: 'Where in the race a flag can come',
        type: 'sctimeline',
        hint: 'It follows the numbers below',
        showIf: [{ rndOn: ['on'] }]
      }, // (the bar: drawn by the form, not a setting)
      {
        key: 'rndMode',
        group: 'random',
        label: 'How many flags',
        ui: 'cards',
        type: 'select',
        default: Sc.RND_DEFAULTS.mode,
        options: Sc.RND_MODES,
        showIf: [{ rndOn: ['on'] }],
        hint: 'Exactly N, a number from N to M (any number in between is as likely), or at least N: after the N each further flag has the chance below, one after the other. More than 20 in a race is never drawn.'
      },
      {
        key: 'rndMin',
        group: 'random',
        label: 'Number of flags (N)',
        type: 'number',
        min: 0,
        max: Sc.MAX_FLAGS,
        default: Sc.RND_DEFAULTS.min,
        showIf: [{ rndOn: ['on'] }],
        hint: '0 to 20. When the flags do not fit in the race (see the earliest and latest moment and the time between), there are fewer.'
      },
      {
        key: 'rndMax',
        group: 'random',
        label: 'Up to (M)',
        type: 'number',
        min: 0,
        max: Sc.MAX_FLAGS,
        default: Sc.RND_DEFAULTS.max,
        showIf: [{ rndOn: ['on'], rndMode: ['range'] }],
        hint: 'Never less than N.'
      },
      {
        key: 'rndMore',
        group: 'random',
        label: 'Chance of one more flag',
        type: 'number',
        suffix: 'percent',
        min: 0,
        max: 100,
        default: Sc.RND_DEFAULTS.more,
        showIf: [{ rndOn: ['on'], rndMode: ['atleast'] }],
        hint: 'After the N flags: 30 means that three races in ten get an extra flag, and then three in ten of those get one more, and so on. 0 = exactly N.'
      },
      {
        key: 'rndChance',
        group: 'random',
        label: 'Chance that a race has random flags',
        formLabel: 'Chance · That a race has random flags at all',
        type: 'number',
        suffix: 'percent',
        min: 0,
        max: 100,
        default: Sc.RND_DEFAULTS.chance,
        showIf: [{ rndOn: ['on'] }],
        hint: '100 = every race has them. 60 = six races in ten do; the other four are drawn without any (with a heat race, every heat is drawn for itself).'
      },
      {
        key: 'rndFrom',
        group: 'when',
        label: 'Earliest moment',
        type: 'number',
        suffix: '% of the race',
        min: 0,
        max: 100,
        default: Sc.RND_DEFAULTS.from,
        showIf: [{ rndOn: ['on'] }],
        hint: 'No flag before this part of the race has been driven (the laps of the leader, or the time on the clock). In a race by laps never in the first lap or the last. If the two moments are typed the other way round, they swap.'
      },
      {
        key: 'rndTo',
        group: 'when',
        label: 'Latest moment',
        type: 'number',
        suffix: '% of the race',
        min: 0,
        max: 100,
        default: Sc.RND_DEFAULTS.to,
        showIf: [{ rndOn: ['on'] }],
        hint: 'No flag comes up after this part of the race (one that has come up may last longer).'
      },
      {
        key: 'rndGap',
        group: 'when',
        label: 'At least this long between two flags',
        formLabel: 'Between two flags · At least this long',
        type: 'number',
        suffix: 'seconds',
        min: 0,
        max: 600,
        default: Sc.RND_DEFAULTS.gap,
        showIf: [{ rndOn: ['on'] }],
        hint: 'From the end of one flag to the start of the next. A flag that is due while another flag is up (one a marshal or the Race Director raised, or a red flag) waits for it to end and for this time to pass.'
      },
      {
        key: 'rndFree',
        group: 'when',
        label: 'Free practice: spread the flags over',
        type: 'number',
        suffix: 'minutes',
        min: 1,
        max: 240,
        default: Sc.RND_DEFAULTS.free,
        showIf: [{ rndOn: ['on'] }],
        hint: 'Only for a free practice without a time: it has no end, so there is no part of it to take a percentage of. The flags are drawn in this many minutes from the start; the earliest and latest moment count in them too.'
      },
      {
        key: 'rndEnd',
        group: 'ends',
        label: 'How a flag ends',
        ui: 'seg',
        full: true,
        type: 'select',
        default: Sc.RND_DEFAULTS.end,
        options: Sc.RND_ENDS,
        showIf: [{ rndOn: ['on'] }],
        hint: 'By itself: the flag comes down when its time is up (and the Race Director can lift it earlier). Only when the Race Director lifts it: it stays up until he presses the yellow flag button, like a flag he raised himself.'
      },
      {
        key: 'rndLenMode',
        group: 'ends',
        label: 'How long a flag lasts',
        ui: 'seg',
        full: true,
        type: 'select',
        default: Sc.RND_DEFAULTS.lenMode,
        options: Sc.RND_LENGTHS,
        showIf: [{ rndOn: ['on'], rndEnd: ['timer'] }],
        hint: 'Every flag lasts the same time, or a time between two limits that is drawn for each flag when the race starts.'
      },
      {
        key: 'rndLen',
        group: 'ends',
        label: 'Seconds',
        type: 'number',
        suffix: 'seconds',
        min: 5,
        max: 600,
        default: Sc.RND_DEFAULTS.len,
        showIf: [{ rndOn: ['on'], rndEnd: ['timer'] }],
        hint: '5 to 600. With two times, the shortest.'
      },
      {
        key: 'rndLenMax',
        group: 'ends',
        label: 'Up to',
        type: 'number',
        suffix: 'seconds',
        min: 5,
        max: 600,
        default: Sc.RND_DEFAULTS.lenMax,
        showIf: [{ rndOn: ['on'], rndEnd: ['timer'], rndLenMode: ['range'] }],
        hint: 'Every flag gets a time between the two, drawn when the race starts.'
      },
      {
        key: 'rndWarn',
        group: 'ends',
        label: 'Warn before a flag comes (0 = no warning)',
        formLabel: 'Warning · Seconds before a flag comes (0 is none)',
        type: 'number',
        suffix: 'seconds',
        min: 0,
        max: 60,
        default: Sc.RND_DEFAULTS.warn,
        showIf: [{ rndOn: ['on'] }],
        hint: 'A heads-up: the Race Flag widget flashes the yellow flag, and the call "Yellow flag soon" is said (Audio Settings). In a race by laps it needs a lap of the leader to know how long a lap takes. 0 = the flag just comes.'
      }
    ]
  },
  // Push and save systems: faster and slower laps change tyre wear and/or fuel use. New systems use each driver's median green lap; older records keep their original reference rules.
  pushsavesystems: {
    label: 'Push and save system',
    plural: 'Push and save systems',
    title: ['name'],
    extra: false,
    linked: false,
    list: ['name', 'pushAt', 'saveAt'],
    card: ['pushAt', 'saveAt'],
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, a ready-made system, and whether pace changes tyres, fuel or both', open: true },
      {
        id: 'pace',
        title: 'Pace',
        note: 'App Settings selects the pace benchmark; use a Track here only to preview the times',
        open: true
      },
      { id: 'wear', title: 'Wear', note: 'How much more or less the tyres and fuel are used up at full push and full save', open: true },
      { id: 'effort', title: 'Effort and push-to-pass', note: 'Where the effort is read from, and what a push-to-pass costs', open: true },
      { id: 'laps', title: 'Which laps count', note: 'The start of the race, very slow laps and the yellow flag' }
    ],
    // The form of a push and save system has a rail (1.76.0), as the forms of the other systems do; see penaltysystems.rail. cols: 3 puts three settings on a row (a switch and its two numbers in Wear).
    // 2.4.0 (System Sheet): reworded.
    rail: [
      {
        id: 'basics',
        title: 'What it changes',
        ask: 'Tyres, fuel or both, and a ready-made start',
        icon: 'sliders',
        open: true,
        groups: ['basics']
      },
      {
        id: 'pace',
        title: 'Push and save',
        ask: 'Where full push and full save begin around the benchmark',
        icon: 'pushsave',
        open: true,
        live: true,
        groups: ['pace']
      },
      {
        id: 'wear',
        title: 'How much',
        ask: 'How much more or less tyres and fuel are used',
        icon: 'tyre',
        open: true,
        cols: 3,
        groups: ['wear']
      },
      {
        id: 'effort',
        title: 'Effort and push-to-pass',
        ask: 'Read from the trigger or the lap time, and what a push costs',
        icon: 'pushsave',
        open: true,
        groups: ['effort']
      },
      {
        id: 'laps',
        title: 'Which laps count',
        ask: 'The start of the race, very slow laps and the yellow flag',
        icon: 'flag',
        optional: true,
        groups: ['laps']
      }
    ],
    used: { entity: 'racesetups', key: 'pushSave' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text', placeholder: 'Name this push and save system' },
      { key: 'presets', group: 'basics', label: 'Start from', type: 'pspresets' },
      {
        key: 'tyres',
        group: 'basics',
        label: 'Pace changes tyre wear',
        ask: 'On tyres',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: Ps.DEFAULTS.tyres,
        options: [
          ['on', 'On'],
          ['off', 'Off: tyres wear as usual']
        ]
      },
      {
        key: 'fuel',
        group: 'basics',
        label: 'Pace changes fuel use',
        ask: 'On fuel',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: Ps.DEFAULTS.fuel,
        options: [
          ['on', 'On'],
          ['off', 'Off: fuel is used as usual']
        ]
      },
      {
        key: 'mode',
        group: 'pace',
        label: 'Pace benchmark',
        ui: 'cards',
        type: 'select',
        default: Ps.DEFAULTS.mode,
        options: [
          [
            'median',
            'App Settings pace benchmark',
            'Recommended. Uses the method, history and sample requirement in App Settings > Calculations.'
          ],
          ['legacy', 'Best-lap reference', 'Compatibility mode for an earlier Push & Save system.']
        ]
      },
      {
        key: 'previewTrack',
        group: 'pace',
        label: 'Preview Track',
        type: 'ref',
        ref: 'tracks',
        blank: 'No preview track',
        tone: 'pushsave',
        showIf: [{ mode: ['median'] }],
        hint: 'For setting up the pace bar only. Its Target Lap Time is shown as the example benchmark in the middle; it never changes the race.'
      },
      {
        key: 'paceLine',
        group: 'pace',
        label: 'Pace curve',
        type: 'pstimeline',
        hint: 'Drag the limits around the benchmark, or use the precise values below.'
      }, // (the bar: drawn by the form, not a setting)
      {
        key: 'pushAt',
        group: 'pace',
        label: 'Full push: faster than the benchmark by',
        type: 'number',
        suffix: '%',
        min: 0.1,
        max: 50,
        default: Ps.DEFAULTS.pushAt,
        showIf: [{ mode: ['median'] }],
        hint: 'At the benchmark, use and wear are normal. Moving this much faster reaches the full Push value; in between, the effect is smooth.'
      },
      {
        key: 'saveAt',
        group: 'pace',
        label: 'Full save: slower than the benchmark by',
        type: 'number',
        suffix: '%',
        min: 0.1,
        max: 100,
        default: Ps.DEFAULTS.saveAt,
        showIf: [{ mode: ['median'] }, { mode: ['legacy'] }],
        hint: 'At this much slower than the benchmark, the full Save value applies. Slower laps stay at that value.'
      },
      {
        key: 'normal',
        group: 'pace',
        label: 'Normal pace: the best lap plus',
        type: 'number',
        suffix: '%',
        min: 0,
        max: 50,
        default: Ps.DEFAULTS.normal,
        showIf: [{ mode: ['legacy'] }],
        hint: "A lap this much slower than the driver's best lap is a normal race lap: the usual wear. Faster is pushing, slower is saving. Driving at the best lap itself (flat out) wears the most. 3 means a driver with a best lap of 10.000 is at normal pace on 10.300."
      },
      {
        key: 'tyreExtra',
        group: 'wear',
        label: 'Tyres: wear when flat out is more by',
        type: 'number',
        suffix: '%',
        min: 0,
        max: 500,
        default: Ps.DEFAULTS.tyreExtra,
        hint: 'At the Full Push threshold, tyre wear increases by this percentage. In the legacy model, full push means the reference lap. 40 makes 4.5% a lap 6.3% a lap. It needs a Tyre wear system in the race setup.'
      },
      {
        key: 'tyreSave',
        group: 'wear',
        label: 'Tyres: wear at the most saving pace is less by',
        type: 'number',
        suffix: '%',
        min: 0,
        max: 90,
        default: Ps.DEFAULTS.tyreSave,
        hint: 'A lap at the most saving pace (or slower) wears the tyres this many percent less.'
      },
      {
        key: 'fuelExtra',
        group: 'wear',
        label: 'Fuel: use when flat out is more by',
        type: 'number',
        suffix: '%',
        min: 0,
        max: 500,
        default: Ps.DEFAULTS.fuelExtra,
        hint: 'At the Full Push threshold, fuel use increases by this percentage. In the legacy model, full push means the reference lap. It needs a Fuel System in the Race Setup; Push & Save owns all pace-related fuel variation.'
      },
      {
        key: 'fuelSave',
        group: 'wear',
        label: 'Fuel: use at the most saving pace is less by',
        type: 'number',
        suffix: '%',
        min: 0,
        max: 90,
        default: Ps.DEFAULTS.fuelSave,
        hint: 'A lap at the most saving pace (or slower) uses this many percent less.'
      },
      // (race systems rework, BC8, BC9: docs/previews/race-systems-bop-classes-endurance.html, section 5)
      {
        key: 'effort',
        group: 'effort',
        label: 'Effort is read from',
        ui: 'seg',
        type: 'select',
        default: Ps.DEFAULTS.effort,
        options: Ps.EFFORT,
        hint: 'The trigger (oXigen, Scalextric Pro): traffic and a deslot no longer look like saving. Carrera has no trigger: the lap time, as before.',
        per: [
          {
            if: CAN({ effortTrigger: [false] }),
            set: {
              hint: 'On this timing hardware the effort is always read from the lap time; the trigger is for oXigen and Scalextric Pro.'
            }
          }
        ]
      },
      {
        key: 'trigPush',
        group: 'effort',
        label: 'Pushing: trigger above own median by (%)',
        type: 'number',
        suffix: '%',
        default: Ps.DEFAULTS.trigPush,
        min: 0.5,
        max: 100,
        step: 0.5,
        showIf: CAN({ effortTrigger: [true] }, [{ effort: ['trigger', ''] }])
      },
      {
        key: 'trigSave',
        group: 'effort',
        label: 'Saving: below by (%)',
        type: 'number',
        suffix: '%',
        default: Ps.DEFAULTS.trigSave,
        min: 0.5,
        max: 100,
        step: 0.5,
        showIf: CAN({ effortTrigger: [true] }, [{ effort: ['trigger', ''] }])
      },
      {
        key: 'pushFuel',
        group: 'effort',
        label: 'A push-to-pass costs: fuel',
        type: 'number',
        default: Ps.DEFAULTS.pushFuel,
        min: 0,
        max: 100,
        step: 0.1,
        hint: 'Push-to-pass on oXigen and Scalextric Pro (Race setup › Race systems): each push. 0 = free.'
      },
      {
        key: 'pushTyre',
        group: 'effort',
        label: 'A push-to-pass costs: tyre (%)',
        type: 'number',
        suffix: '%',
        default: Ps.DEFAULTS.pushTyre,
        min: 0,
        max: 100,
        step: 0.5
      },
      {
        key: 'from',
        group: 'laps',
        label: 'The effect starts at lap',
        type: 'number',
        suffix: 'lap',
        min: 1,
        max: 100,
        default: Ps.DEFAULTS.from,
        hint: 'Laps before this number use normal fuel and wear. The chosen benchmark must also have enough eligible earlier laps; Track target needs no history.'
      },
      {
        key: 'slow',
        group: 'laps',
        label: 'A lap slower than this is not pace',
        type: 'number',
        suffix: '% of the reference lap',
        min: 101,
        max: 1000,
        default: Ps.DEFAULTS.slow,
        hint: "A lap like a deslot, a long stop or a car that was picked up takes much longer than a driver's pace: it wears as usual. 150 means slower than 1.5 times the selected reference lap."
      },
      {
        key: 'yellowSave',
        group: 'laps',
        label: 'Laps under the yellow flag or the Safety Car',
        ui: 'cards',
        type: 'select',
        default: Ps.DEFAULTS.yellowSave,
        options: [
          ['on', 'Count as saving', 'A slow lap there is saving.'],
          ['off', 'Normal use and wear (legacy: normal pace rules)']
        ],
        hint: 'In the App Settings benchmark model, a full yellow lap uses the maximum configured savings when enabled, after the starting-lap limit. Off means normal use and wear. Yellow laps never teach the normal benchmark. Legacy systems keep their pace-based yellow behaviour.'
      }
    ]
  },
  // Weather systems: a spell of rain with a forecast, the tyres to change in the pits, and what the wrong tyres cost. Chosen per race setup.
  weathersystems: {
    label: 'Weather system',
    plural: 'Weather systems',
    title: ['name'],
    extra: false,
    linked: false,
    list: ['name', 'unit', 'startMode', 'rainMode'],
    card: ['unit', 'startMode', 'rainMode'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Counting', note: 'In laps of the leader or in minutes of racing', open: true },
      {
        id: 'forecast',
        title: 'When and how long',
        note: 'When it starts and how long it lasts, with the clouds before and the drying after',
        open: true
      },
      { id: 'tyres', title: 'Tyres and penalties', note: 'Which tyres a pit stop gives, and the points for staying on the wrong tyres' },
      {
        id: 'hinder',
        title: 'Grip and hindering the cars',
        note: 'What a car gets on each tyre in each weather (top speed and brake), the wet tolerance, the drying track, and the fuel-strategy cost of the wrong tyres',
        open: true
      },
      {
        id: 'conditions',
        title: 'Track conditions',
        note: 'Track and air temperature, wind speed and direction for every weather state (shown by the Track Conditions widget, said by the audio)'
      }
    ],
    // The form of a weather system has a rail (1.74.0), as the forms of the Penalty and Damage systems do; see penaltysystems.rail. cols: 3 puts three settings on a row (the three switches of Hindering the cars).
    // 2.4.0 (System Sheet): how the weather is counted is part of The rain.
    rail: [
      {
        id: 'forecast',
        title: 'The rain',
        ask: 'How the weather is counted, when the rain starts and how long it lasts',
        icon: 'weather',
        open: true,
        groups: ['basics', 'forecast']
      },
      { id: 'tyres', title: 'Tyres', ask: 'What a pit stop gives, and what the wrong tyres cost', icon: 'tyre', groups: ['tyres'] },
      {
        id: 'hinder',
        title: 'Grip and hindering',
        ask: 'Top speed and brake per weather and tyre, and what the wrong tyres cost in fuel',
        icon: 'wind',
        optional: true,
        open: true,
        cols: 3,
        groups: ['hinder']
      },
      {
        id: 'conditions',
        title: 'Track conditions',
        ask: 'How warm and how windy it is in each kind of weather',
        icon: 'thermo',
        optional: true,
        groups: ['conditions']
      }
    ],
    used: { entity: 'racesetups', key: 'weather' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text', placeholder: 'Name this weather system' },
      {
        key: 'unit',
        group: 'basics',
        label: 'Counted in',
        ui: 'seg',
        type: 'select',
        default: 'laps',
        options: [
          ['laps', 'Laps of the leader'],
          ['time', 'Minutes of racing']
        ],
        hint: 'Laps: the weather changes when the leading car has driven that many laps. Minutes: it changes at that time in the race (a paused race does not count). Every number below that says laps or minutes follows this choice.'
      },
      { key: 'wxLine', group: 'forecast', label: 'The weather of this race', type: 'wxtimeline', hint: 'It follows the numbers you type' }, // (the bar: drawn by the form, not a setting)
      {
        key: 'startMode',
        group: 'forecast',
        label: 'The rain starts',
        ui: 'cards',
        type: 'select',
        default: 'point',
        icons: { point: 'clock', random: 'dice', director: 'racesetups' },
        options: [
          ['point', 'At a set moment', 'You choose the moment. It is the same every race.'],
          ['random', 'At a random moment', 'Somewhere between two limits you choose.'],
          ['director', 'Only when the Race Director says so', 'Nobody knows when it comes.']
        ],
        hint: 'A set or random moment: the forecast decides, and the Race Director only watches. Only when the Race Director says so: nothing happens by itself, he sets Dry, Cloudy, Wet or Clearing with the buttons on the Director page.'
      },
      {
        key: 'startAt',
        group: 'forecast',
        label: 'The rain starts after',
        ui: 'sentence',
        sentence: ['The rain starts after', '{unit}', '', ''],
        type: 'number',
        min: 0,
        default: Wx.DEFAULTS.startAt,
        showIf: [{ startMode: ['point'] }],
        hint: 'Rain after 8 laps means after the leading car has completed 8 laps. 0 is rain from the start.'
      },
      {
        key: 'startFrom',
        group: 'forecast',
        label: 'The rain starts at the earliest after',
        ui: 'sentence',
        sentence: ['The rain starts at the earliest after', '{unit}', 'and at the latest after', '{unit}'],
        with: 'startTo',
        type: 'number',
        min: 0,
        default: Wx.DEFAULTS.startFrom,
        showIf: [{ startMode: ['random'] }]
      },
      {
        key: 'startTo',
        group: 'forecast',
        label: 'The rain starts at the latest after',
        ui: 'with',
        type: 'number',
        min: 0,
        default: Wx.DEFAULTS.startTo,
        showIf: [{ startMode: ['random'] }]
      },
      {
        key: 'rainMode',
        group: 'forecast',
        label: 'The rain lasts',
        ui: 'seg',
        type: 'select',
        default: 'fixed',
        options: [
          ['fixed', 'A set time'],
          ['random', 'A random time (between two limits)']
        ],
        showIf: [{ startMode: ['point', 'random'] }]
      },
      {
        key: 'rainFor',
        group: 'forecast',
        label: 'The rain lasts',
        ui: 'sentence',
        sentence: ['The rain lasts', '{unit}', '', ''],
        type: 'number',
        min: 1,
        default: Wx.DEFAULTS.rainFor,
        showIf: [{ startMode: ['point', 'random'], rainMode: ['fixed'] }]
      },
      {
        key: 'rainMin',
        group: 'forecast',
        label: 'The rain lasts at least',
        ui: 'sentence',
        sentence: ['The rain lasts at least', '{unit}', 'and at most', '{unit}'],
        with: 'rainMax',
        type: 'number',
        min: 1,
        default: Wx.DEFAULTS.rainMin,
        showIf: [{ startMode: ['point', 'random'], rainMode: ['random'] }]
      },
      {
        key: 'rainMax',
        group: 'forecast',
        label: 'The rain lasts at most',
        ui: 'with',
        type: 'number',
        min: 1,
        default: Wx.DEFAULTS.rainMax,
        showIf: [{ startMode: ['point', 'random'], rainMode: ['random'] }]
      },
      {
        key: 'cloudyFor',
        group: 'forecast',
        label: 'Cloudy before the rain (0 = none)',
        formLabel: 'Cloudy before the rain · 0 is none',
        type: 'number',
        min: 0,
        suffix: '{unit}',
        default: Wx.DEFAULTS.cloudyFor,
        showIf: [{ startMode: ['point', 'random'] }],
        hint: 'The warning: the sky clouds over before the rain starts. A pit stop in Cloudy puts Wet (or Intermediate) tyres on the car. If the rain starts sooner than this, it is cloudy from the start.'
      },
      {
        key: 'clearingFor',
        group: 'forecast',
        label: 'Clearing after the rain (0 = none)',
        formLabel: 'Clearing after the rain · 0 is none',
        type: 'number',
        min: 0,
        suffix: '{unit}',
        default: Wx.DEFAULTS.clearingFor,
        showIf: [{ startMode: ['point', 'random'] }],
        hint: 'The rain has stopped and the track is drying. A pit stop in Clearing puts the dry tyres back (or Intermediate). Cars do not have to change yet.'
      },
      {
        key: 'sameInHeats',
        group: 'forecast',
        label: 'In every heat',
        ui: 'seg',
        type: 'select',
        default: 'same',
        options: [
          ['same', 'The same weather in every heat'],
          ['new', 'New random weather in every heat']
        ],
        showIf: [{ startMode: ['random'] }, { startMode: ['point'], rainMode: ['random'] }],
        hint: 'Only used when something is random. The same weather keeps the heats fair.'
      },
      {
        key: 'cloudyTyre',
        group: 'tyres',
        label: 'A pit stop in Cloudy gives',
        ui: 'seg',
        type: 'select',
        default: 'wet',
        options: [
          ['wet', 'Wet tyres'],
          ['inter', 'Intermediate tyres']
        ]
      },
      {
        key: 'clearingTyre',
        group: 'tyres',
        label: 'A pit stop in Clearing gives',
        ui: 'seg',
        type: 'select',
        default: 'dry',
        options: [
          ['dry', 'The tyres of the car (dry)'],
          ['inter', 'Intermediate tyres']
        ]
      },
      {
        key: 'react',
        group: 'tyres',
        label: 'Laps to change tyres when the weather asks for it',
        formLabel: 'Time to change tyres · Laps a car has when the weather asks for it',
        full: true,
        type: 'number',
        min: 0,
        suffix: 'laps',
        default: Wx.DEFAULTS.react,
        hint: 'When it rains a car on dry tyres has to come into the pits within this many laps; when it is dry again a car on Wet or Intermediate tyres has to. A car that does not is given the points below. Cloudy and Clearing ask for nothing.'
      },
      {
        key: 'wetPoints',
        group: 'tyres',
        label: 'Penalty points for not switching to Wet tyres',
        formLabel: 'Not on Wet tyres · Penalty points',
        type: 'number',
        min: 0,
        suffix: 'points',
        default: Wx.DEFAULTS.wetPoints,
        hint: 'Needs a penalty system in the race setup. Without one the car is only called out and hindered. 0 = no points.'
      },
      {
        key: 'dryPoints',
        group: 'tyres',
        label: 'Penalty points for not switching back to dry tyres',
        formLabel: 'Not back on dry tyres · Penalty points',
        type: 'number',
        min: 0,
        suffix: 'points',
        default: Wx.DEFAULTS.dryPoints
      },
      {
        key: 'repeat',
        group: 'tyres',
        label: 'The points are given',
        full: true,
        ui: 'seg',
        type: 'select',
        default: 'once',
        options: [
          ['once', 'Once'],
          ['every', 'For every lap until the car has changed tyres']
        ]
      },
      {
        key: 'hinder',
        group: 'hinder',
        label: 'Apply a wrong-tyre fuel handicap',
        ask: 'Apply a wrong-tyre fuel handicap',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['on', 'Yes: they use more fuel and refuel slower (needs a Fuel system)'],
          ['off', 'No']
        ],
        hint: 'This changes fuel strategy, not measured lap times: cars can use more fuel, refuel slower and have a smaller tank. It works like Balance of Power: percentages are added per enabled effect (never more than 90%). It stops when the car has the right tyres. Cars that are hindered are shown on the Director page.'
      },
      {
        key: 'hUse',
        group: 'hinder',
        label: 'Hinder the fuel use',
        ask: 'Hinder the fuel use',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: 'on',
        options: [
          ['on', 'Yes'],
          ['off', 'No']
        ],
        showIf: [{ hinder: ['on'] }]
      },
      {
        key: 'hRate',
        group: 'hinder',
        label: 'Hinder the refuelling speed',
        ask: 'Hinder the refuelling speed',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: 'on',
        options: [
          ['on', 'Yes'],
          ['off', 'No']
        ],
        showIf: [{ hinder: ['on'] }]
      },
      {
        key: 'hTank',
        group: 'hinder',
        label: 'Make the tank smaller',
        ask: 'Make the tank smaller',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: 'off',
        options: [
          ['off', 'No'],
          ['on', 'Yes']
        ],
        showIf: [{ hinder: ['on'] }]
      },
      // (race systems rework WT1–WT3, docs/previews/race-systems-weather-tyres.html option A)
      {
        key: 'wxGrip',
        group: 'hinder',
        label: 'Grip: top speed and brake per weather and tyre',
        type: 'wxgrip',
        showIf: [{ hinder: ['on'] }]
      },
      ...WX_GRIP,
      {
        key: 'hVia',
        group: 'hinder',
        label: 'Hinder through',
        ui: 'seg',
        full: true,
        type: 'select',
        default: Wx.DEFAULTS.hVia,
        options: [
          ['auto', 'Automatic'],
          ['speed', 'The speed'],
          ['fuel', 'The fuel'],
          ['both', 'Both']
        ],
        showIf: [{ hinder: ['on'] }],
        hint: 'Automatic: the speed where the cars are controlled (oXigen or Scalextric Pro with Car control), else the fuel. The speed uses the grip table above; the fuel uses the fuel handicap map below. The brake of the grip table always acts on a controlled car; on Scalextric Pro it has no effect: the powerbase has no brake. On Carrera the rain slows every car one level instead (Car control › Reprogram the speed during a race).'
      },
      {
        key: 'wetTol',
        group: 'hinder',
        label: 'Deslots cost less in the wet',
        ask: 'Deslots cost less in the wet',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: Wx.DEFAULTS.wetTol,
        options: [
          ['on', 'On'],
          ['off', 'Off']
        ],
        hint: 'While the weather is Wet: the damage points of a deslot are multiplied by the first number, the free deslot limit of the penalties by the second. A lower brake makes deslots more likely by itself; this keeps it fair.'
      },
      {
        key: 'wetDeslotX',
        group: 'hinder',
        label: 'Damage points of a wet deslot ×',
        type: 'number',
        min: 0,
        max: 2,
        step: 0.1,
        default: Wx.DEFAULTS.wetDeslotX,
        showIf: [{ wetTol: ['on'] }]
      },
      {
        key: 'wetFreeX',
        group: 'hinder',
        label: 'Free deslots in the wet ×',
        type: 'number',
        min: 1,
        max: 5,
        step: 0.1,
        default: Wx.DEFAULTS.wetFreeX,
        showIf: [{ wetTol: ['on'] }]
      },
      {
        key: 'dryMode',
        group: 'hinder',
        label: 'When the rain stops, grip comes back',
        ui: 'seg',
        full: true,
        type: 'select',
        default: Wx.DEFAULTS.dryMode,
        options: [
          ['steps', 'In steps over Clearing'],
          ['once', 'At once']
        ],
        showIf: [{ hinder: ['on'] }],
        hint: 'In steps: during Clearing the grip moves from the Wet row to the Dry row in equal steps, one a lap (or one a minute). At once: the Clearing row applies for the whole of Clearing.'
      },
      { key: 'wxHinder', group: 'hinder', label: 'Wrong-tyre fuel handicap map', type: 'wxhinder', showIf: [{ hinder: ['on'] }] }, // (the table of the 12 numbers: drawn by the form, the numbers are the settings below)
      ...WX_TABLE,
      WX_COND[0],
      { key: 'wxCond', group: 'conditions', label: 'The conditions in every kind of weather', type: 'wxcond' }, // (the table of the 16 numbers: drawn by the form)
      ...WX_COND.slice(1)
    ]
  },
  // Timing page layouts, built in the layout editor (Customization > Layout Editor).
  layouts: { label: 'Layout', plural: 'Layouts', title: ['name'], internal: true, fields: [] },
  raceclasses: {
    label: 'Racing class',
    plural: 'Racing classes',
    title: ['name'],
    fields: [
      { key: 'name', label: 'Class name', type: 'text' },
      { key: 'color', label: 'Class colour', type: 'color', default: '#63b9db' },
      {
        key: 'icon',
        label: 'Class icon',
        type: 'select',
        default: 'car',
        options: [
          ['car', 'Car'],
          ['driver', 'Driver'],
          ['layers', 'Team'],
          ['none', 'No icon'],
          ['racesetups', 'Flag']
        ]
      }
    ]
  },
  // (2.4.0) Balance of Power and Time Token profiles: named settings a race setup chooses (the club default stays in the settings). A profile holds the same
  // keys as the settings (bopMode, bopPercent…, tokenIncrements…), so Bop.settingsOf and Tokens.settingsOf read either. Edited in Race Setup > Balance of Power / Time Tokens.
  bopsystems: { label: 'Balance of Power profile', plural: 'Balance of Power profiles', title: ['name'], internal: true, fields: [] },
  tokensystems: { label: 'Time Token profile', plural: 'Time Token profiles', title: ['name'], internal: true, fields: [] },
  resourcesystems: { label: 'Resource System', plural: 'Resource Systems', title: ['name'], internal: true, fields: [] },
  multiclasssystems: { label: 'Multi-Class System', plural: 'Multi-Class Systems', title: ['name'], internal: true, fields: [] },
  virtualrivalsystems: { label: 'Virtual Rival System', plural: 'Virtual Rival Systems', title: ['name'], internal: true, fields: [] },
  // Picture sets for the Fuel and Race flag widgets, made in Customization > Image Settings and chosen in the widget.
  audiosets: { label: 'Audio set', plural: 'Audio sets', title: ['name'], internal: true, fields: [] },
  customwidgets: { label: 'Custom widget', plural: 'Custom widgets', title: ['name'], internal: true, fields: [] },
  imagesets: { label: 'Image set', plural: 'Image sets', title: ['name'], internal: true, fields: [] },
  // Championships (1.55.0): rounds with their sessions, and a roster of drivers, made in Race Setup > Championships (see championship.js). A session that counts for one carries the tag of it (session.champ).
  championships: { label: 'Championship', plural: 'Championships', title: ['name'], internal: true, fields: [] },
  // Leaderboard row designs, built in Customization > Leaderboard Editor.
  chartdesigns: { label: 'Chart design', plural: 'Chart designs', title: ['name'], internal: true, fields: [] },
  rowdesigns: { label: 'Row design', plural: 'Row designs', title: ['name'], internal: true, fields: [] },
  // (2026-12) one logo per car make (a slotcar's Car make, its manufacturer field): set in the car's form, shown by the Car Make Logo widget and in the Garage (renderer/carmakers.ts).
  // { name, logo }: the make is found by its name, whatever its capitals or spaces.
  carmakers: {
    label: 'Car make logo',
    plural: 'Car make logos',
    title: ['name'],
    internal: true,
    fields: [
      { key: 'name', label: 'Car make', type: 'text' },
      { key: 'logo', label: 'Logo', type: 'image', optional: true }
    ]
  },
  // Saved by the app itself while racing; never edited through forms.
  sessions: { label: 'Session', plural: 'Sessions', title: ['setupName'], internal: true, fields: [] },
  laps: { label: 'Lap', plural: 'Laps', title: ['lapNumber'], internal: true, fields: [] }
};
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
