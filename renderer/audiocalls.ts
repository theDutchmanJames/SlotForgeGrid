// Audio catalogue extensions and read-only observations. Race rules remain in the engine.
const AudioCallsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const numeric = (v: unknown, fallback: number, lo: number, hi: number) =>
    v === '' || v == null || !Number.isFinite(Number(v)) ? fallback : Math.max(lo, Math.min(hi, Number(v)));
  const SETTINGS = {
    fuelLow: [25, 1, 99],
    fuelReset: [50, 2, 100],
    fuelRange: [3, 0.1, 100],
    fuelSamples: [5, 3, 20],
    paceLaps: [2, 1, 20],
    paceHysteresis: [0.2, 0, 10],
    summaryEvery: [5, 1, 1000],
    summarySeconds: [60, 5, 3600],
    spokenDecimals: [2, 2, 3],
    queueAge: [12, 0, 120]
  };
  const cleanSettings = (s: Record<string, unknown> | null | undefined) =>
    Object.fromEntries(Object.entries(SETTINGS).map(([k, [d, lo, hi]]) => [k, numeric(s && s[k], d, lo, hi)]));
  // (review DP10) the words of the race systems' calls: one point, one lap
  const raceSystemWords = {
    points: (n: number) => `${n} penalty point${n === 1 ? '' : 's'}`,
    laps: (n: number) => `${n} lap${n === 1 ? '' : 's'}`
  };
  const CTRL = 'Controllers & Control Unit'; // (SlotForge Grid) the subject of the calls about the controllers and the cars on the digital devices
  // [id, subject, label, values, default sentence or sentences, on in a new audio set (left out: off)]
  const definitions: [string, string, string, string[], string | string[], boolean?][] = [
    [
      'resourceblocked',
      'Resource Systems',
      'Service blocked by exhausted supplies',
      ['driver', 'resourcejob', 'resource', 'resourceowner'],
      '{driver}, {resourcejob} is waiting. Not enough {resource} for {resourceowner}.'
    ],
    [
      'servicestart',
      'Pits & Service Stop',
      'Service Stop started',
      ['driver', 'servicetotal'],
      '{driver}, service stop started. {servicetotal}.'
    ],
    [
      'servicecountdown',
      'Pits & Service Stop',
      'Service countdown',
      ['driver', 'serviceremaining'],
      '{driver}, {serviceremaining} remaining.'
    ],
    ['serviceready', 'Pits & Service Stop', 'Ready to leave the pits', ['driver'], '{driver}, you may leave the pits.'],
    ['serviceearly', 'Pits & Service Stop', 'Released early', ['driver'], '{driver} was released before the stop timer finished.'],
    ['pitheld', 'Pits & Service Stop', 'Pit exit held', ['driver', 'releasecondition'], '{driver}, hold in the pits. {releasecondition}.'],
    ['pitclear', 'Pits & Service Stop', 'Pit exit hold lifted', ['driver'], '{driver}, the Safety Car pit exit hold has lifted.'],
    ['fuelrange', 'Fuel Systems', 'Fuel range warning', ['driver', 'fuellaps'], '{driver}, about {fuellaps} laps of fuel remaining.'],
    [
      'fuelfinish',
      'Fuel Systems',
      'Insufficient fuel to finish',
      ['driver', 'fuellaps', 'lapsremaining'],
      '{driver}, about {fuellaps} laps of fuel for {lapsremaining} laps remaining.'
    ],
    [
      'penaltyconsequence',
      'Penalty Systems',
      'Penalty points and consequence',
      ['driver', 'pointsadded', 'pointstotal', 'penaltytime', 'penaltylaps', 'requiredstop', 'consequence'],
      '{driver}, {pointsadded} penalty points added, {pointstotal} in total. {consequence}.'
    ],
    [
      'penaltyupgrade',
      'Penalty Systems',
      'Unserved pit penalty upgraded',
      ['driver', 'requiredstop'],
      '{driver}, your unserved pit penalty is now {requiredstop}.'
    ],
    // (race systems, damage and penalties: the penalty rules that read the device, penaltyrules.ts; off until a set turns them on)
    [
      'contactcard',
      'Damage & failures',
      'Two cars off the slot together: a contact card for the Race Director (oXigen)',
      ['driver'],
      'Contact involving {driver}. The Race Director decides.'
    ],
    [
      'repeatoffender',
      'Penalty Systems',
      'Repeat offender: too many deslots within a few laps',
      ['driver', 'consequence'],
      '{driver}, too many deslots: {consequence}.'
    ],
    [
      'drivethrough',
      'Penalty Systems',
      'A drive-through to serve by a pass of the pit lane',
      ['driver', 'servelaps'],
      '{driver}, drive-through penalty. Serve it within {servelaps}.'
    ],
    [
      'jumpstart',
      'Penalty Systems',
      'A jump start caught by the device',
      ['driver', 'consequence'],
      '{driver} jumped the start: {consequence}.'
    ],
    [
      'yellowpass',
      'Flags & Safety Car',
      'A place gained at the line under yellow',
      ['driver', 'consequence'],
      '{driver} gained a place under yellow: {consequence}.'
    ],
    ['safetyout', 'Flags & Safety Car', 'Safety Car deployed', [], 'Safety Car deployed.'],
    ['safetyin', 'Flags & Safety Car', 'Safety Car in', [], 'Safety Car in.'],
    // (race systems rework, FS3, FS4, FS1) the automatic Safety Car, "Safety Car in this lap", a place gained under it
    ['scauto', 'Flags & Safety Car', 'Safety Car after an incident (cars off the slot)', [], 'Safety Car. Cars off the track.'],
    ['scinlap', 'Flags & Safety Car', 'Safety Car in this lap', [], 'Safety Car in this lap.'],
    ['scpass', 'Flags & Safety Car', 'A car overtook under the Safety Car', ['driver'], '{driver}, no overtaking under the Safety Car.'],
    [
      'redlap',
      'Flags & Safety Car',
      'Red-flag lap excluded',
      ['driver', 'lap', 'reason'],
      '{driver}, lap {lap} is excluded from best laps because of the red flag.'
    ],
    ['restart', 'Flags & Safety Car', 'Restart countdown', [], 'Prepare for the restart countdown.'],
    [
      'tyreunavailable',
      'Tyre Wear Systems',
      'Requested tyre unavailable',
      ['driver', 'requestedtyre'],
      '{driver}, {requestedtyre} tyres are unavailable.'
    ],
    [
      'tyrefallback',
      'Tyre Wear Systems',
      'Fallback tyre fitted',
      ['driver', 'requestedtyre', 'tyre'],
      '{driver}, {tyre} tyres fitted instead of {requestedtyre}.'
    ],
    [
      'mandatorydue',
      'Tyre Wear Systems',
      'Mandatory stop outstanding',
      ['driver', 'stopsremaining', 'requirement'],
      '{driver}, {requirement}.'
    ],
    ['mandatorymet', 'Tyre Wear Systems', 'Mandatory stop requirements met', ['driver'], '{driver}, mandatory stop requirements met.'],
    [
      'mandatorymissed',
      'Tyre Wear Systems',
      'Mandatory stop missed',
      ['driver', 'consequence'],
      '{driver}, mandatory stop requirements were not met. {consequence}.'
    ],
    [
      'weatherdue',
      'Weather Systems',
      'Weather tyre-change deadline',
      ['driver', 'tyre', 'deadline'],
      '{driver}, change tyres within {deadline} laps.'
    ],
    ['pushstate', 'Push & Save Systems', 'Entered Push', ['driver', 'pace', 'pacedelta'], '{driver} is pushing.'],
    ['savestate', 'Push & Save Systems', 'Entered Save', ['driver', 'pace', 'pacedelta'], '{driver} is saving.'],
    ['normalstate', 'Push & Save Systems', 'Returned to Normal', ['driver', 'pace'], '{driver} is back to normal pace.'],
    ['systemchanged', 'Race control', 'Race System switched', ['system', 'enabled'], '{system} switched {enabled}.'],
    ['reinstated', 'Race control', 'Driver reinstated', ['driver'], '{driver} is reinstated.'],
    ['lapinvalid', 'Race control', 'Lap invalidated', ['driver', 'lap'], '{driver}, lap {lap} is invalid.'],
    ['laprestored', 'Race control', 'Lap validity restored', ['driver', 'lap'], '{driver}, lap {lap} is valid again.'],
    ['resultsfinal', 'Results & championship', 'Results finalised', [], 'The results are now final.'],
    ['resultcorrected', 'Results & championship', 'Classification corrected', [], 'The classification has changed during review.'],
    ['classleader', 'Multi-Class Racing', 'New class leader', ['driver', 'classname'], '{driver} leads {classname}.'],
    ['classwinner', 'Multi-Class Racing', 'Confirmed class winner', ['driver', 'classname'], '{driver} wins {classname}.'],
    ['finalwinner', 'Results & championship', 'Confirmed winner', ['driver'], 'The confirmed winner is {driver}.'],
    [
      'roundpoints',
      'Results & championship',
      'Championship points awarded',
      ['driver', 'roundpoints', 'championshippoints', 'championshipposition'],
      '{driver}, {roundpoints} points this round. {championshippoints} championship points in total.'
    ],
    [
      'champleader',
      'Results & championship',
      'New championship leader',
      ['driver', 'championshippoints'],
      '{driver} leads the championship with {championshippoints} points.'
    ],
    [
      'champwinner',
      'Results & championship',
      'Championship winner',
      ['driver', 'championshippoints'],
      '{driver} wins the championship with {championshippoints} points.'
    ],
    ['heatpoints', 'Results & championship', 'Heat points awarded', ['driver', 'heatpoints'], '{driver}, {heatpoints} heat points.'],
    ['hardwarelost', 'Timing hardware', 'Timing connection lost', ['interface'], '{interface} connection lost. Timing is unavailable.'],
    ['hardwareback', 'Timing hardware', 'Timing connection restored', ['interface'], '{interface} connection restored.'],
    ['laptime', 'Laps & records', 'Selected lap times', ['driver', 'time', 'lap'], '{driver}, lap {lap}, {time}.'],
    [
      'racesummary',
      'Progress & milestones',
      'Driver race summary',
      ['driver', 'lapscompleted', 'position', 'gapleader'],
      '{driver}, {lapscompleted} laps, in {position} place.'
    ],
    [
      'weathersummary',
      'Weather Systems',
      'Conditions on request',
      ['weather', 'tracktemp', 'airtemp', 'windspeed', 'winddir'],
      'Conditions: {weather}. Track {tracktemp}, air {airtemp}, wind {windspeed} from {winddir}.'
    ],
    // (SlotForge Grid, product plan §6.2) the calls of the digital devices: what the oXigen dongle and the Carrera Control Unit report
    // (logged by oxigenlink.ts as 'oxigen-*' and by carrerarace.ts as 'cu-*', heard in monitor() below). A sixth item true: on in a new audio set.
    [
      'trackcall',
      CTRL,
      'A controller calls for the marshal (its Track Call button, or the Call button of a car)',
      ['driver', 'controller'],
      ['{driver} calls for the marshal', 'Marshal call from controller {controller}']
    ],
    [
      'ctrlbattery',
      CTRL,
      'Controller battery low (oXigen; once per stint)',
      ['driver', 'controller'],
      '{driver}, controller battery low',
      true
    ],
    ['ctrllost', CTRL, 'Controller link lost (oXigen)', ['driver', 'controller'], '{driver}, controller link lost', true],
    ['ctrlback', CTRL, 'Controller link back (oXigen)', ['driver', 'controller'], "{driver}'s controller is back", true],
    ['carreset', CTRL, 'A car was reset on its controller (oXigen)', ['driver', 'controller'], '{driver} has reset the car', true],
    ['deslot', CTRL, 'A car leaves the slot (oXigen)', ['driver', 'controller'], '{driver} is off!', true],
    ['ontrack', CTRL, 'A car is back in the slot after a deslot (oXigen)', ['driver', 'controller'], '{driver} is back on track'],
    [
      'pitlanein',
      'Pits & Service Stop',
      'A car drives into the pit lane (reported by the device)',
      ['driver', 'controller'],
      '{driver} enters the pit lane'
    ],
    [
      'pitlaneout',
      'Pits & Service Stop',
      'A car leaves the pit lane (reported by the device)',
      ['driver', 'controller'],
      '{driver} rejoins from the pit lane'
    ],
    ['paceout', 'Flags & Safety Car', 'Pace car out (Carrera)', [], 'Pace car is out, hold your positions', true],
    ['pacein', 'Flags & Safety Car', 'Pace car in (Carrera)', [], 'Pace car in, get ready to race', true],
    [
      'falsestart',
      'Start & session',
      'False start (the Carrera Control Unit does not say which car)',
      ['driver'],
      ['False start! The start is stopped', '{driver} jumped the start'],
      true
    ],
    ['custart', 'Start & session', 'The Control Unit is ready to start (all red; Carrera)', [], 'The start is ready', true],
    [
      'cufuellow',
      'Fuel Systems',
      'Low fuel on the Control Unit (Carrera fuel)',
      ['driver', 'controller', 'cufuel'],
      ['{driver} is low on fuel', '{driver}, fuel is getting low'],
      true
    ],
    [
      'cufuelempty',
      'Fuel Systems',
      'Out of fuel on the Control Unit (Carrera fuel)',
      ['driver', 'controller'],
      ['{driver} is out of fuel', '{driver} has run dry'],
      true
    ],
    [
      'curefuel',
      'Fuel Systems',
      'Refuelled on the Control Unit (Carrera fuel)',
      ['driver', 'controller', 'cufuel'],
      '{driver} has refuelled'
    ],
    [
      'lapmissed',
      CTRL,
      'A missed lap was counted (oXigen; it is always in the race log)',
      ['driver', 'controller', 'missedlaps'],
      '{driver}, a missed lap was counted'
    ],
    [
      'cuasleep',
      'Timing hardware',
      'The Control Unit is asleep (Carrera; said instead of the connection lost call)',
      ['interface'],
      'The Control Unit is asleep. Timing is paused',
      true
    ],
    [
      'dongleold',
      'Timing hardware',
      'The oXigen dongle firmware is too old (before the race)',
      ['interface'],
      'The oXigen dongle firmware is too old',
      true
    ],
    // speedlimit/speedfree: the car-control limits (carcontrol.ts; oxigenlink.ts logs 'carcontrol-limit' { pct, why }). lanelock/laneunlock: the
    // oXigen lane-change lock (race state 15: oxigenlink.ts logs 'oxigen-lanelock' { locked, why } when it enters or leaves it; the race rules
    // O3 and R7). (The pairing has no source yet: WAITING, below.) ghost*: the ghost car of the ghost formats (virtualrival.ts logs
    // 'ghost-out' at the start, 'ghost-in' when the race is over and 'ghost-beaten' when a driver's run of laps faster than the ghost begins).
    [
      'speedlimit',
      CTRL,
      'Speed limited (oXigen)',
      ['driver', 'controller', 'limit', 'reason'],
      '{driver}, speed limited to {limit} percent. {reason}',
      true
    ],
    ['speedfree', CTRL, 'Full speed again (oXigen)', ['driver', 'controller'], '{driver}, full speed again', true],
    ['lanelock', CTRL, 'Lane changes locked (oXigen)', [], 'Lane changes locked', true],
    ['laneunlock', CTRL, 'Lane changes free again (oXigen)', [], 'Lane changes are free again', true],
    ['ghostout', CTRL, 'The ghost car goes out', [], 'The ghost car is on track'],
    ['ghostin', CTRL, 'The ghost car comes in', [], 'The ghost car is in'],
    ['ghostbeaten', CTRL, 'A driver beats the ghost car', ['driver', 'controller'], '{driver} beat the ghost!']
  ];
  // Calls that nothing can make yet: kept out of the audio sets and the audio set editor until the device reports them (paired: the pairing
  // screen, 'oxigen-paired'). Move one into definitions with its source.
  const WAITING: typeof definitions = [
    [
      'paired',
      CTRL,
      'A controller is paired with a driver (oXigen)',
      ['driver', 'controller'],
      'Controller {controller} paired for {driver}'
    ]
  ];
  // the reasons of a speed limit, as the speedlimit call says them
  const SPEED_WHY: Record<string, string> = {
    fuel: 'Empty tank',
    damage: 'Damage',
    failure: 'A failure',
    bop: 'Balance of Power',
    weather: 'The weather',
    tyres: 'Worn tyres',
    rule: 'Race rules',
    manual: 'The Race Director',
    driver: 'The driver level',
    fuelweight: 'A full tank'
  };
  const GROUPS = {
    Start: 'Start & session',
    Positions: 'Positions & battles',
    'Race progress': 'Progress & milestones',
    'Gaps and battles': 'Positions & battles',
    'Laps and records': 'Laps & records',
    'Pit and fuel': 'Fuel Systems',
    'Tyre wear': 'Tyre Wear Systems',
    Penalties: 'Penalty Systems',
    Flags: 'Flags & Safety Car',
    Safety: 'Timing hardware',
    Finish: 'Results & championship',
    Weather: 'Weather Systems',
    'Time tokens': 'Time Tokens',
    'Car Failures': 'Damage & failures',
    Damage: 'Damage & failures',
    Endurance: 'Endurance & driver swaps',
    Controllers: CTRL
  };
  const TONES = {
    'Resource Systems': 'resources',
    'Fuel Systems': 'fuel',
    'Penalty Systems': 'penalty',
    'Flags & Safety Car': 'safetycar',
    'Tyre Wear Systems': 'tyrewear',
    'Weather Systems': 'weather',
    'Push & Save Systems': 'pushsave',
    'Damage & failures': 'damage',
    'Balance of Power': 'bop',
    'Time Tokens': 'tokens',
    'Endurance & driver swaps': 'endurance',
    'Pits & Service Stop': 'tokens',
    [CTRL]: 'controllers'
  };
  const TITLES = {
    prerace: 'Before the start',
    lightsout: 'Lights out',
    newleader: 'New leader',
    overtake: 'Position gained',
    lapstogo: 'Laps remaining',
    timetogo: 'Minutes remaining',
    distance: 'Race milestones',
    lastlap: 'Leader’s last lap',
    lastlapother: 'Driver’s last lap',
    nextheat: 'Next heat',
    nextfinal: 'Next final',
    lineup: 'Next starting grid',
    heatend: 'Heat finished',
    finalend: 'Final finished',
    closing: 'Closing in',
    battle: 'Close battle',
    lapped: 'Lapped by the leader',
    fastestlap: 'Fastest lap',
    trackrecord: 'Track record',
    personalbest: 'Personal best',
    firstlap: 'First completed lap',
    nearrecord: 'Close to the track record',
    pitin: 'Pit entry',
    pitout: 'Pit exit',
    fuelhalf: 'Half a tank remaining',
    fuellow: 'Low fuel',
    outoffuel: 'Out of fuel',
    refuelled: 'Refuelling complete',
    bopon: 'Balance of Power applied',
    bopoff: 'Balance of Power removed',
    swapsoon: 'Driver swap approaching',
    swapdue: 'Driver swap due',
    swapdone: 'Driver swap complete',
    swaplate: 'Driver swap overdue',
    swappenalty: 'Driver swap penalty',
    damagehit: 'Damage received',
    damagelevel: 'Repair required',
    damagecritical: 'Critical damage',
    damagelate: 'Repair overdue',
    repairearly: 'Repair interrupted',
    repaired: 'Repair complete',
    damageout: 'Retired with damage',
    damagedq: 'Disqualified for damage',
    failure: 'Car failure',
    failurecritical: 'Critical failure',
    failurelate: 'Failure repair overdue',
    failureearly: 'Failure repair interrupted',
    failurerepaired: 'Failure repair complete',
    failureout: 'Retired with failure',
    failuredq: 'Disqualified for failure',
    weathercloudy: 'Cloudy conditions',
    weatherwet: 'Rain begins',
    weatherclearing: 'Track drying',
    weatherdry: 'Dry conditions',
    weatherconditions: 'Track conditions',
    tyrechange: 'Weather tyre fitted',
    wrongtyres: 'Wrong tyres overdue',
    tyrepenalty: 'Wrong-tyre penalty',
    tyrelevel: 'Tyre life warning',
    tyreworn: 'Tyres worn out',
    tyrenew: 'Tyre fitting complete',
    tyrelast: 'Last tyre set fitted',
    tyrequeued: 'Next tyres selected',
    tyreearly: 'Tyre change interrupted',
    penalty: 'Penalty points added',
    specialpenalty: 'Special penalty assigned',
    penaltyserved: 'Penalty served',
    penaltyforgiven: 'Penalty cancelled',
    penaltytime: 'Time penalty added',
    disqualified: 'Driver disqualified',
    yellowflag: 'Yellow flag',
    yellowsoon: 'Yellow flag approaching',
    yellowtarget: 'Yellow-flag target',
    yellowfast: 'Too fast under yellow',
    redflag: 'Red flag',
    greenflag: 'Green flag',
    trackcall: 'Controller track call',
    nolap: 'No lap detected',
    finished: 'Session finished',
    podium: 'Provisional podium',
    winner: 'Provisional winner',
    tokenwarning: 'Paid time running low',
    tokenout: 'Paid time expired',
    tokenadded: 'Paid time added',
    tokenfree: 'Car available'
  };
  const VALUES = {
    resourcejob: ['Work blocked by exhausted supplies', 'Failure repair'],
    resource: ['Supplies needed for the blocked work', 'repair credits and replacement components'],
    resourceowner: ['Owner of the shared resource allocation', 'Club team'],
    classname: ['Racing class', 'GT3'],
    classposition: ['Position within class', 1],
    classpoints: ['Class heat points', 25],
    classgap: ['Gap to class leader', '0.5 seconds'],
    race: ['Race setup name', 'Saturday club night'],
    session: ['Session type', 'race'],
    elapsed: ['Elapsed race time', '5 minutes'],
    remaining: ['Time remaining in a timed session', '2 minutes'],
    lapscompleted: ['Classified laps completed', 12],
    lapsremaining: ['Laps remaining to this car’s limit', 8],
    servelaps: ['The laps left to serve a drive-through', '3 laps'],
    validlaps: ['Valid non-pit laps available for statistics', 10],
    lastlap: ['Last completed lap time', '7.512'],
    averagelap: ['Average of valid non-pit laps', '7.610'],
    medianlap: ['Median of valid non-pit laps', '7.600'],
    benchmark: ['Configured Push & Save benchmark', '7.600'],
    gapleader: ['Time gap to leader; leader says leader', '0.8 seconds'],
    gapbehind: ['Time gap to following car', '1.2 seconds'],
    fuelpercent: ['Fuel remaining as percentage of this car’s tank', 25],
    fuellaps: ['Estimated laps of fuel, based on recent clean laps', '3.2'],
    tyrelife: ['Tyre life remaining, percent', 42],
    tyrelaps: ['Estimated tyre life in laps', '14.2'],
    tyresets: ['Unused sets of current compound', 2],
    pace: ['Current Push / Normal / Save state', 'Push'],
    pacedelta: ['Pace change against benchmark, percent', '-3.0'],
    fuelmultiplier: ['Current Push & Save fuel multiplier', '1.22'],
    tyremultiplier: ['Current Push & Save tyre multiplier', '1.35'],
    servicetotal: ['Fixed service duration plus additive pit penalties', '35 seconds'],
    serviceremaining: ['Remaining service and penalty time', '12 seconds'],
    penaltyremaining: ['Remaining pit penalty time', '5 seconds'],
    pitstopnumber: ['Current or most recent pit stop number', 2],
    releasecondition: ['Reason pit release is held', 'Safety Car pit exit hold'],
    pointsadded: ['Penalty points added by this event', 1],
    pointstotal: ['Current penalty point total', 3],
    penaltytime: ['Total time consequence from penalty points', '5 seconds'],
    penaltylaps: ['Total lap deduction from penalty points', 1],
    requiredstop: ['Required unserved pit penalty', '10 seconds'],
    consequence: ['Actual consequence of this decision', 'A 10-second stop is required'],
    reason: ['Reason for the race-control decision', 'red flag'],
    requestedtyre: ['Requested compound, including custom names', 'Hard'],
    stopsremaining: ['Mandatory stops still required', 1],
    requirement: ['Outstanding mandatory stop or compound requirement', '1 mandatory stop still required'],
    deadline: ['Laps remaining until tyre-change deadline', 2],
    round: ['Championship round number', 2],
    roundpoints: ['Points earned in this championship round', 25],
    championshippoints: ['Championship points after this round', 43],
    championshipposition: ['Position in the championship', 'first'],
    heatpoints: ['Points awarded for the finalised heat', 10],
    interface: ['The timing device: the oXigen dongle or the Carrera Control Unit', 'oXigen dongle'],
    cufuel: ['Fuel on the gauge of the Control Unit, 0 (empty) to 15 (full)', 4],
    missedlaps: ['Laps the dongle counted without a record of their own', 1],
    limit: ['The speed limit of the car, percent', 60],
    system: ['Race System changed', 'Fuel System'],
    enabled: ['Whether the system was enabled or disabled', 'off']
  };
  const GLOBAL = ['track', 'record', 'race', 'session', 'heat', 'heats', 'final', 'elapsed', 'remaining', 'round'];
  const DRIVER = [
    'classname',
    'classposition',
    'classpoints',
    'classgap',
    'driver',
    'name',
    'nickname',
    'callsign',
    'team',
    'car',
    'best',
    'controller',
    'carno',
    'lane',
    'points',
    'fuel',
    'gapahead',
    'position',
    'lapscompleted',
    'lapsremaining',
    'validlaps',
    'lastlap',
    'averagelap',
    'medianlap',
    'benchmark',
    'gapleader',
    'gapbehind',
    'fuelpercent',
    'fuellaps',
    'tyrelife',
    'tyrelaps',
    'tyresets',
    'pace',
    'pacedelta',
    'fuelmultiplier',
    'tyremultiplier',
    'servicetotal',
    'serviceremaining',
    'penaltyremaining',
    'pitstopnumber',
    'releasecondition',
    'pointstotal'
  ];
  const tokenVars = ['driver', 'name', 'nickname', 'callsign', 'team', 'car', 'best', 'controller', 'carno', 'lane'];
  const variablesFor = (c: SF.AnnouncerCall | null | undefined) => [
    ...new Set([
      ...(c?.vars || []),
      ...GLOBAL,
      ...(c?.vars?.includes('driver') ? (c.group === 'Time tokens' || c.tokens ? tokenVars : DRIVER) : [])
    ])
  ];
  const inspect = (
    text: string | null | undefined,
    c: SF.AnnouncerCall | null | undefined,
    vars: Record<string, unknown> | null | undefined
  ) => {
    const keys = [...new Set([...String(text || '').matchAll(/\{(\w+)\}/g)].map(m => m[1]))],
      allowed = variablesFor(c);
    return {
      unknown: keys.filter(k => !allowed.includes(k)),
      missing: keys.filter(
        k => allowed.includes(k) && vars && (vars[k] == null || (vars[k] === '' && !['heat', 'final', 'team'].includes(k)))
      )
    };
  };
  const category = (c: SF.AnnouncerCall) =>
    ['pitin', 'pitout', 'refuelled'].includes(c.id)
      ? 'Pits & Service Stop'
      : (GROUPS as Record<string, string>)[c.group] || c.group || c.section!;
  const title = (c: SF.AnnouncerCall) =>
    (TITLES as Record<string, string>)[c.id] || (c.id.startsWith('countdown') ? 'Start light ' + (6 - Number(c.id.slice(-1))) : c.label);
  function extend(calls: SF.AnnouncerCall[], vars: Record<string, unknown>, sample: Record<string, unknown>) {
    calls.find(c => c.id === 'penalty')!.vars!.push('pointsadded', 'pointstotal', 'penaltytime', 'penaltylaps', 'reason');
    definitions.forEach(([id, group, label, v, text, onByDefault]) =>
      calls.push({ id, group, label, vars: v, lines: Array.isArray(text) ? text : [text], defaultOn: !!onByDefault, added: true })
    );
    Object.entries(VALUES).forEach(([k, [description, value]]) => {
      vars[k] = description;
      sample[k] = value;
    });
  }
  const on = (s: SF.AudioCallOptions | null | undefined, id: string) => !!(s?.calls?.[id] && s.calls[id].on !== false);
  const number = (n: any) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : ''); // any: a figure that may be missing: Number.isFinite checks it before the arithmetic
  function raceValues(e: SF.Race, o: SF.AudioCallOptions = {}, ctx: SF.AudioValuesContext = {}) {
    const at = Number.isFinite(ctx.now) ? ctx.now : (e.endAt ?? e.pausedAt ?? e.t0),
      spent = at != null && e.elapsed ? e.elapsed(at) : null;
    return {
      race: o.raceName || '',
      session: o.sessionType || e.type || '',
      track: o.trackName || '',
      round: o.round ?? '',
      elapsed: span(spent),
      remaining: span(e.cfg?.duration > 0 ? Math.max(0, e.cfg.duration * 60000 - (spent || 0)) : null)
    };
  }
  const span = (ms: any) =>
    // any: a time that may be missing: Number.isFinite checks it before the comparison
    !Number.isFinite(ms) || ms < 0 ? '' : ms === 0 ? '0 seconds' : root.Announcer.speakSpan(ms) || 'less than a second';
  function driverValues(e: any, c: SF.Car, o: SF.AudioCallOptions = {}, ctx: SF.AudioValuesContext = {}) {
    // any: the race (SF.RaceScreenEngine), which does not have systemOn and has fuelOf, pitHoldOf(...).remaining and psInfo(...).ref as unknown
    const A = root.Announcer,
      E = typeof module !== 'undefined' ? require!('./engine.js') : root.RaceEngine,
      i = e.cars.indexOf(c),
      at = ctx.now ?? e.endAt ?? e.pausedAt ?? e.t0 ?? 0;
    const rows = ctx.audioRows || (e.standings ? e.standings() : []),
      pos = rows.findIndex((r: SF.RaceStanding) => r.car === c),
      g = (ctx.audioGaps || (e.gapInfo ? e.gapInfo() : []))[i] || {},
      next = rows[pos + 1]?.car,
      nextGap = next ? (ctx.audioGaps || e.gapInfo())[e.cars.indexOf(next)] : null;
    const laps = E.averageLaps(c),
      sorted = laps.slice().sort((a: number, b: number) => a - b),
      mid = Math.floor(sorted.length / 2),
      time = (ms?: unknown) => (Number.isFinite(ms) ? A.speakTime(ms, o.spokenDecimals) : '');
    const active = (k: string) => !e.systemOn || e.systemOn(k),
      fuel = active('fuel') && e.fuel?.on ? (e.fuelOf ? e.fuelOf(i, at) : c.fuel) : null,
      tank = e.tankOf ? e.tankOf(i) : e.fuel?.tank;
    const samples = (c.fuelSamples || [])
      .filter(
        x =>
          x &&
          x.used > 0 &&
          x.lap < c.laps.length &&
          !c.invalid?.includes(x.lap) &&
          !c.removed?.includes(x.lap) &&
          !c.bad?.[x.lap] &&
          !c.pitLaps?.includes(x.lap)
      )
      .slice(-Math.round(numeric(o.fuelSamples, 5, 3, 20)));
    const range = samples.length >= 3 && fuel != null ? fuel / (samples.reduce((n: number, x) => n + x.used, 0) / samples.length) : null,
      ps = active('pushsave') && e.psInfo ? e.psInfo(c) : null;
    const hold = e.pitHoldOf ? e.pitHoldOf(i, at) : null,
      pen = (c.pending || []).reduce((n: number, p) => n + (p.kind === 'stopgo' ? p.seconds * 1000 : 0), 0),
      total = e.pitControl && c.pitHold ? e.pitControl.seconds * 1000 + (c.pitHold.extraMs || 0) : null;
    const limit = e.limitOf ? e.limitOf(c) : o.lapLimit,
      done = e.lapsOf ? e.lapsOf(c) : c.laps.length,
      tyres = active('tyrewear') && e.tyrewear,
      W = typeof module !== 'undefined' ? require!('./tyrewear.js') : root.TyreWear;
    const tl = tyres ? W.left(e.tyrewear, c.tyre, e.wxState || 'dry', c.twLife, e.tyrewear.laneLen?.[c.lane] || 0) : null;
    const sets = e.twOf ? e.twOf(i, at)?.sets : null;
    const cr = e.classStandings?.().find((x: SF.RaceClassStanding) => x.car === c),
      M = typeof module !== 'undefined' ? require!('./multiclass.js') : root.MultiClass;
    return {
      classname: cr?.className || '',
      classposition: cr?.classPos ?? '',
      classpoints: cr?.classPoints ?? '',
      classgap: cr ? M.gapText(cr.classGap) : '',
      position: pos >= 0 ? A.ordinal(pos + 1) : '',
      lapscompleted: done,
      lapsremaining: limit > 0 ? Math.max(0, limit - done) : '',
      validlaps: laps.length,
      lastlap: time(c.laps.at(-1)),
      averagelap: time(laps.length ? laps.reduce((a: number, b: number) => a + b, 0) / laps.length : null),
      medianlap: time(sorted.length ? (sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2) : null),
      benchmark: time(ps?.ref > 0 ? ps.ref : null),
      gapleader: pos === 0 ? 'leader' : Number.isFinite(g.lead) ? A.speakGap(g.lead) : '',
      gapbehind: Number.isFinite(nextGap?.ahead) ? A.speakGap(nextGap.ahead) : '',
      fuelpercent: fuel != null && tank > 0 ? number((fuel / tank) * 100) : '',
      fuellaps: range != null ? number(range) : '',
      tyrelife: tyres ? number(c.twLife) : '',
      tyrelaps: number(tl?.laps),
      tyresets: sets?.[c.tyre] ?? '',
      pace: ps ? ({ push: 'Push', save: 'Save', normal: 'Normal' } as Record<string, string>)[ps.kind] || 'Normal' : '',
      pacedelta: number(ps?.p),
      fuelmultiplier: ps?.fuel ?? '',
      tyremultiplier: ps?.tyres ?? '',
      servicetotal: span(total),
      serviceremaining: span(hold?.remaining),
      penaltyremaining: span(hold ? Math.min(c.pitHold?.extraMs || 0, hold.remaining) : pen),
      pitstopnumber: (c.pits || []).length + (c.pit ? 1 : 0),
      releasecondition: hold?.text || '',
      pointstotal: c.points || 0
    };
  }
  function monitor(options: SF.AudioCallOptions = {}) {
    const cfg: Record<string, any> = { ...options, ...cleanSettings(options) }, // any: the options, with the numeric settings cleaned over them (each read by name)
      enabled = (id: string) => on(options, id) || (options.ambient || []).includes(id);
    let cursor: any = null, // any: an index into the race's events, or null before the first look (the race is any here, so a number | null loses its narrowing)
      phase: string | null = null,
      hardware: SF.AudioHardware | null = null,
      oldSaid = false,
      classification: string | null = null;
    if (!definitions.some(([id]) => enabled(id))) return () => {};
    const memory = new Map();
    // (SlotForge Grid) what the device calls remember of each car: its battery warning of this stint, a lost controller, a deslot, the CU fuel
    const devices = new Map<SF.Car, { battery: boolean; lost: boolean; off: boolean; fuel: number | null; rise: boolean }>();
    const deviceOf = (c: SF.Car) => {
      let d = devices.get(c);
      if (!d) devices.set(c, (d = { battery: false, lost: false, off: false, fuel: null, rise: false }));
      return d;
    };
    return function (
      e: any, // any: the race (SF.RaceScreenEngine), which does not have systemOn, multiclass or its events' resource fields, and has pitHoldOf as unknown
      ctx: { phase: string; now?: number; hardware?: SF.AudioHardware | null },
      ev: (id: string, v: Record<string, unknown>) => void,
      who: (c: SF.Car) => ReturnType<typeof driverValues>
    ) {
      const live = ['running', 'paused'].includes(ctx.phase),
        running = ctx.phase === 'running',
        review = ctx.phase === 'review';
      const emit = (id: string, v: Record<string, unknown>) => {
        if (enabled(id)) ev(id, v);
      };
      if (running && e.multiclass?.announcements && e.classStandings) {
        for (const x of e.classStandings().filter((x: SF.RaceClassStanding) => x.classPos === 1 && x.car.laps.length)) {
          const key = 'class:' + x.raceClass,
            old = memory.get(key),
            id = x.car.asTeam ? x.car.teamId : x.car.driverId || x.car.lane;
          if (old !== id) {
            memory.set(key, id);
            emit('classleader', { ...who(x.car), classname: x.className, classposition: 1 });
          }
        }
      }
      if (ctx.phase === 'countdown' && phase === 'paused') emit('restart', {});
      phase = ctx.phase;
      if (ctx.hardware) {
        const hw = ctx.hardware;
        if (hardware && hardware.id === hw.id && hardware.connected !== hw.connected && live) {
          // (a Control Unit that stops answering is asleep, or unplugged: the asleep call says so, when it is on)
          if (!hw.connected && hw.id === 'carrera' && enabled('cuasleep')) emit('cuasleep', { interface: hw.name });
          else emit(hw.connected ? 'hardwareback' : 'hardwarelost', { interface: hw.name });
        }
        // the dongle refused for its old firmware: said once, before the race only
        if (hw.firmwareOld && !oldSaid && ['ready', 'between'].includes(ctx.phase)) {
          oldSaid = true;
          emit('dongleold', { interface: hw.name });
        }
        hardware = { ...hw };
      }
      // (SlotForge Grid) an event the device logged (oxigenlink.ts 'oxigen-*', carrerarace.ts 'cu-*'): the call it makes, in the phases it matters
      const device = (x: any, c: SF.Car | undefined) => {
        // any: an event of the race log, with the fields its device gave it
        const d = c ? deviceOf(c) : null,
          v = () => who(c!);
        switch (x.type) {
          case 'oxigen-trackcall':
          case 'arc-trackcall':
            if (c && (live || ctx.phase === 'countdown')) emit('trackcall', v());
            return;
          case 'oxigen-battery-low':
            if (d && (live || ctx.phase === 'countdown') && !d.battery) {
              d.battery = true; // (once per stint: again after a pit stop)
              emit('ctrlbattery', v());
            }
            return;
          case 'oxigen-offline':
            if (d && live && !d.lost) {
              d.lost = true;
              emit('ctrllost', v());
            }
            return;
          case 'oxigen-online':
            if (d && d.lost) {
              d.lost = false;
              if (live) emit('ctrlback', v());
            }
            return;
          case 'oxigen-reset':
            if (c && live) emit('carreset', v());
            return;
          // (the race rules O3/R7) the dongle locked the lane-change buttons (state 15), or freed them again
          case 'oxigen-lanelock':
            if (live || ctx.phase === 'countdown') emit(x.locked ? 'lanelock' : 'laneunlock', {});
            return;
          case 'oxigen-off-track':
            if (d && running && !d.off) {
              d.off = true;
              emit('deslot', v());
            }
            return;
          case 'oxigen-on-track':
            if (d && d.off) {
              d.off = false;
              if (live) emit('ontrack', v());
            }
            return;
          // (car control, carcontrol.ts through oxigenlink.ts) a car's top speed changed: limited, with its reasons, or free again
          case 'carcontrol-limit': {
            if (!c || !live) return;
            const pct = Number(x.pct);
            if (!(pct >= 0)) return;
            if (pct >= 100) emit('speedfree', v());
            else if (pct > 0) {
              // (oXigen speed effects) the field cap of Balance of Power alone slows every car a little: nothing to say about one car
              if (Array.isArray(x.why) && x.why.length && x.why.every((s: string) => s === 'headroom')) return;
              const why = (Array.isArray(x.why) ? x.why : []).map((s: string) => SPEED_WHY[s] || '').filter(Boolean);
              emit('speedlimit', { ...v(), limit: pct, reason: why.length ? why.join(' and ') + '.' : '' });
            }
            return;
          }
          case 'oxigen-missed':
            if (c && live) emit('lapmissed', { ...v(), missedlaps: Math.max(1, (Number(x.step) || 2) - 1) });
            return;
          case 'oxigen-pit':
          case 'cu-pit':
            if (!c || !live) return;
            if (x.inPit) d!.battery = false; // (a new stint: its battery may be warned about again)
            emit(x.inPit ? 'pitlanein' : 'pitlaneout', v());
            if (!x.inPit && d!.rise) {
              d!.rise = false;
              emit('curefuel', { ...v(), cufuel: d!.fuel ?? '' });
            }
            return;
          case 'cu-pace-car':
            // (a save of the Control Unit takes it in for a moment: SlotForge sends it out again, no news)
            if (live && x.why !== 'save' && x.why !== 'again') emit(x.out ? 'paceout' : 'pacein', {});
            return;
          // (phase 7) the ghost car (virtualrival.ts)
          case 'ghost-out':
            if (live) emit('ghostout', {});
            return;
          case 'ghost-in':
            emit('ghostin', {}); // (the race is over: said in the review too)
            return;
          case 'ghost-beaten':
            if (c && live) emit('ghostbeaten', v());
            return;
          case 'cu-false-start':
            if (!['review', 'finished'].includes(ctx.phase)) emit('falsestart', c ? v() : {});
            return;
          case 'cu-start-ready':
            if (['countdown', 'ready', 'between'].includes(ctx.phase)) emit('custart', {});
            return;
          case 'cu-fuel': {
            if (!d) return;
            const f = Number(x.fuel),
              was = Number.isFinite(Number(x.was)) ? Number(x.was) : (d.fuel ?? f),
              low = (n: number) => (n / 15) * 100 <= cfg.fuelLow;
            d.fuel = f;
            if (!live) return;
            if (f > was) d.rise = true;
            if (f === 0 && was > 0) emit('cufuelempty', v());
            else if (f > 0 && low(f) && !low(was)) emit('cufuellow', { ...v(), cufuel: f });
            if (d.rise && f >= 15) {
              d.rise = false;
              emit('curefuel', { ...v(), cufuel: f });
            }
            return;
          }
          default:
            return;
        }
      };
      if (cursor == null) cursor = e.events.length;
      for (; cursor < e.events.length; cursor++) {
        const x = e.events[cursor],
          c = e.cars[x.car];
        if (
          typeof x.type === 'string' &&
          (x.type.startsWith('oxigen-') || x.type.startsWith('cu-') || x.type.startsWith('ghost-') || x.type === 'carcontrol-limit')
        ) {
          device(x, c);
          continue;
        }
        if (x.type === 'pitstart' && c) deviceOf(c).battery = false; // (a new stint: its battery may be warned about again)
        if (!live && !review && !['finished', 'between'].includes(ctx.phase)) continue;
        if (x.type === 'systemtoggle') {
          emit('systemchanged', {
            system:
              (
                {
                  fuel: 'Fuel System',
                  penalty: 'Penalty System',
                  safetycar: 'Safety Car System',
                  tyrewear: 'Tyre Wear System',
                  weather: 'Weather System',
                  pushsave: 'Push and Save System',
                  damage: 'Damage System',
                  bop: 'Balance of Power'
                } as Record<string, string>
              )[x.system] || x.system,
            enabled: x.enabled ? 'on' : 'off'
          });
          continue;
        }
        if (x.type === 'safetycar') {
          emit(x.out ? 'safetyout' : 'safetyin', {});
          continue;
        }
        if (x.type === 'scauto') {
          emit('scauto', {});
          continue;
        }
        if (x.type === 'scinlap') {
          emit('scinlap', {});
          continue;
        }
        if (!c) continue;
        const v = () => who(c);
        if (x.type === 'resourceblocked')
          emit('resourceblocked', {
            ...v(),
            resourcejob: x.job === 'damage' ? 'Damage repair' : x.job === 'failure' ? 'Failure repair' : 'Tyre change',
            resource: (x.missing || [])
              .map((k: string) =>
                k === 'repair' ? 'repair credits' : k === 'component' ? 'replacement components' : tyreName(e, k.slice(5)) + ' tyre sets'
              )
              .join(' and '),
            resourceowner: x.owner || c.driverName
          });
        if (x.type === 'redlap') emit('redlap', { ...v(), lap: x.lap, reason: 'red flag' });
        if (x.type === 'scpass' && !x.kept) emit('scpass', v());
        if (x.type === 'reinstated') emit('reinstated', v());
        if (x.type === 'pitstart' && e.pitControl?.mode !== 'follow' && e.pitControl) emit('servicestart', v());
        if (x.type === 'pitrelease' && x.early) emit('serviceearly', v());
        if (x.type === 'pitrelease' && x.by === 'timer') emit('serviceready', v());
        if (x.type === 'tyrenone') emit('tyreunavailable', { ...v(), requestedtyre: tyreName(e, x.asked || x.tyre) });
        if (x.type === 'tyrefresh' && x.asked && x.asked !== x.tyre)
          emit('tyrefallback', { ...v(), requestedtyre: tyreName(e, x.asked), tyre: tyreName(e, x.tyre) });
        if (x.type === 'mandatory' && !x.ok)
          emit('mandatorymissed', {
            ...v(),
            consequence: x.ms
              ? span(x.ms) + ' added'
              : x.points
                ? raceSystemWords.points(x.points)
                : x.how === 'dq'
                  ? 'Disqualified'
                  : 'No additional penalty'
          });
        // (race systems) the penalty rules that read the device
        if (x.type === 'contactcard') emit('contactcard', v());
        if (x.type === 'repeatoffender')
          emit('repeatoffender', {
            ...v(),
            consequence:
              x.act === 'slow'
                ? `slowed to ${x.pct} % for ${raceSystemWords.laps(x.for)}`
                : x.act === 'drive'
                  ? 'a drive-through'
                  : 'penalty points'
          });
        if (x.type === 'assigned' && x.automatic && x.kind === 'drivethrough') {
          const p = (c.pending || []).find((q: SF.PendingPenalty) => q.kind === 'drivethrough' && Number.isInteger(q.dueLap));
          emit('drivethrough', { ...v(), servelaps: raceSystemWords.laps(p ? Math.max(0, (p.dueLap as number) - c.laps.length) : 3) });
        }
        if (x.type === 'jumpstart')
          emit('jumpstart', {
            ...v(),
            consequence:
              x.rule === 'time'
                ? `${x.secs} seconds added`
                : x.rule === 'drive'
                  ? 'a drive-through'
                  : x.rule === 'points'
                    ? 'a penalty point'
                    : 'noted'
          });
        if (x.type === 'yellowpass' && !x.kept)
          emit('yellowpass', { ...v(), consequence: x.back ? 'give it back' : x.points ? raceSystemWords.points(x.points) : 'noted' });
        if (x.type === 'yellowpass' && x.kept)
          emit('yellowpass', { ...v(), consequence: `not given back, ${raceSystemWords.points(x.points)}` });
        if (x.type === 'penalty' && x.delta > 0) {
          const pending = c.pending?.filter((p: SF.PendingPenalty) => p.ladderTier) || [],
            stop = pending.reduce((n: number, p: SF.PendingPenalty) => n + (p.seconds || 0), 0);
          emit('penaltyconsequence', {
            ...v(),
            pointsadded: x.delta,
            pointstotal: x.points,
            penaltytime: span(x.ms || 0),
            penaltylaps: x.laps || 0,
            requiredstop: stop ? span(stop * 1000) : '',
            consequence:
              [
                x.ms ? span(x.ms) + ' time penalty' : '',
                x.laps ? x.laps + ' lap deduction' : '',
                stop ? 'A ' + span(stop * 1000) + ' stop is required' : ''
              ]
                .filter(Boolean)
                .join('. ') || 'No additional consequence'
          });
        }
      }
      if (enabled('resultcorrected')) {
        const sign = e
          .standings()
          .map((r: SF.RaceStanding) => [
            r.car.driverId,
            r.pos,
            r.car.dq,
            e.lapsOf ? e.lapsOf(r.car) : r.car.laps.length,
            r.car.total,
            r.car.extraMs,
            r.car.points
          ]);
        const key = JSON.stringify(sign);
        if (review && classification !== null && key !== classification) emit('resultcorrected', {});
        classification = key;
      }
      e.cars.forEach((c: SF.Car, i: number) => {
        let m = memory.get(c);
        if (!m) {
          m = {
            laps: c.laps.length,
            invalid: new Set(c.invalid || []),
            pit: null,
            ready: false,
            held: false,
            low: false,
            short: false,
            pace: null,
            paceCount: 0,
            saidPace: 'normal',
            mandatory: null,
            weather: null,
            automatic: 0,
            summaryAt: e.elapsed?.(ctx.now ?? e.t0) || 0
          };
          memory.set(c, m);
        }
        const v = () => who(c),
          invalid = new Set<number>(c.invalid || []);
        if (live || review) {
          invalid.forEach(n => {
            if (!m.invalid.has(n)) emit('lapinvalid', { ...v(), lap: n + 1 });
          });
          m.invalid.forEach((n: number) => {
            if (!invalid.has(n)) emit('laprestored', { ...v(), lap: n + 1 });
          });
        }
        m.invalid = invalid;
        const automatic = (c.pending || []).filter(p => p.ladderTier).reduce((n: number, p) => n + (p.seconds || 0), 0);
        if (live && m.automatic > 0 && automatic > m.automatic) emit('penaltyupgrade', { ...v(), requiredstop: span(automatic * 1000) });
        m.automatic = automatic;
        if (c.done && !c.retired && !c.dq && c.laps.length > m.laps) {
          const n = c.laps.length - 1;
          if (c.laps.length % cfg.summaryEvery === 0 && !c.bad?.[n] && !c.invalid?.includes(n) && !c.removed?.includes(n))
            emit('laptime', { ...v(), time: root.Announcer.speakTime(c.laps[n], cfg.spokenDecimals), lap: n + 1, _time: c.laps[n] });
          m.laps = c.laps.length;
        }
        if (!running || c.done || c.retired || c.dq) return;
        const h = e.pitHoldOf?.(i, ctx.now),
          hold = c.pitHold;
        if (c.pit) {
          if (m.pit !== c.pit.start) {
            m.pit = c.pit.start;
            m.counts = new Set();
            m.ready = false;
            m.held = false;
          }
          const exitHeld = !!h?.randomHold || !!(c.rndPitExit && e.pitExitHeld?.());
          if (exitHeld && !m.held) emit('pitheld', { ...v(), releasecondition: 'Safety Car pit exit hold' });
          if (!exitHeld && m.held) emit('pitclear', v());
          m.held = exitHeld;
        } else {
          m.pit = null;
          m.ready = false;
          m.held = false;
        }
        if (hold) {
          const counts = String(options.serviceCountdown ?? '10,5')
              .split(/[,;\s]+/)
              .map(Number)
              .filter(n => n > 0 && n <= 300)
              .sort((a, b) => a - b),
            hit = counts.filter(n => h?.remaining > 0 && h.remaining <= n * 1000 && !m.counts.has(n));
          if (hit.length && !h.randomHold) {
            hit.forEach(n => m.counts.add(n));
            emit('servicecountdown', { ...v(), serviceremaining: span(h.remaining) });
          }
        } else {
          m.ready = false;
        }
        const mand = e.mandOf?.(i);
        if (mand) {
          const ok = mand.ok ?? mand.met;
          if (m.mandatory === false && ok === true) emit('mandatorymet', v());
          m.mandatory = ok;
        }
        const due = c.wxDue;
        if (due && JSON.stringify(due) !== m.weather) {
          emit('weatherdue', {
            ...v(),
            tyre: tyreName(e, c.tyre),
            deadline: Math.max(0, (due.lap ?? (due as { at?: number }).at ?? c.laps.length) - c.laps.length)
          });
        }
        m.weather = JSON.stringify(due);
        const changed = c.laps.length > m.laps;
        if (changed) {
          const n = c.laps.length - 1,
            valid = !c.bad?.[n] && !c.invalid?.includes(n) && !c.removed?.includes(n),
            stats = v();
          if (valid) {
            if (c.laps.length % cfg.summaryEvery === 0)
              emit('laptime', { ...stats, time: root.Announcer.speakTime(c.laps[n], cfg.spokenDecimals), lap: n + 1, _time: c.laps[n] });
            if (stats.fuellaps !== '') {
              const low = stats.fuellaps <= cfg.fuelRange;
              if (low && !m.low) emit('fuelrange', stats);
              m.low = low;
              const short = stats.lapsremaining !== '' && stats.fuellaps < stats.lapsremaining;
              if (short && !m.short) emit('fuelfinish', stats);
              m.short = short;
            }
            const ps = e.psInfo?.(c);
            if (ps && (!e.systemOn || e.systemOn('pushsave')) && ps.p != null) {
              const k = Math.abs(ps.p) <= cfg.paceHysteresis ? 'normal' : ps.kind;
              if (m.pace === k) m.paceCount++;
              else {
                m.pace = k;
                m.paceCount = 1;
              }
              if (k !== m.saidPace && m.paceCount >= cfg.paceLaps) {
                emit(k === 'push' ? 'pushstate' : k === 'save' ? 'savestate' : 'normalstate', {
                  ...stats,
                  pace: ({ push: 'Push', save: 'Save', normal: 'Normal' } as Record<string, string>)[k]
                });
                m.saidPace = k;
              }
            }
          }
          if (options.summaryMode !== 'time' && c.laps.length % cfg.summaryEvery === 0) {
            emit('racesummary', stats);
            if (mand && !m.mandatory) {
              const left = Math.max(0, (mand.need ?? 0) - (c.twStops || 0));
              emit('mandatorydue', {
                ...stats,
                stopsremaining: left,
                requirement:
                  [
                    left ? left + ' mandatory stop' + (left === 1 ? '' : 's') + ' still required' : '',
                    mand.tyresOk === false ? 'use the required tyre compounds' : ''
                  ]
                    .filter(Boolean)
                    .join('; ') || 'mandatory requirements still outstanding'
              });
            }
          }
        }
        if (options.summaryMode === 'time' && e.elapsed && ctx.now != null) {
          const t = e.elapsed(ctx.now);
          if (t - m.summaryAt >= cfg.summarySeconds * 1000) {
            m.summaryAt = t;
            emit('racesummary', v());
          }
        }
        m.laps = c.laps.length;
      });
    };
  }
  const tyreName = (e: SF.Race, code: string) => {
    const W = typeof module !== 'undefined' ? require!('./weather.js') : root.Wx;
    return W.withTyres(e.cfg?.tyrewear?.tyres).tyreName(code);
  };
  function resultCalls(session: SF.Session & { multiclass?: SF.MultiClassProfile }, options: { spokenDecimals?: number } = {}) {
    const rivals = typeof module !== 'undefined' ? require!('./virtualrival.js') : root.VirtualRival;
    const rows = rivals ? rivals.savedStandings(session) : session.standings || [],
      winner = rows.find((r: SF.Standing) => r.pos === 1 && !r.dq && !r.retired),
      out: SF.AudioCallOut[] = [{ call: 'resultsfinal', vars: {} }];
    if (session.multiclass?.announcements)
      (session.classStandings || [])
        .filter((r: any) => r.classPos === 1 && !r.dq && !r.retired && r.laps > 0) // any: a class standings row: its laps (Num or null) are compared with 0, which the types forbid
        .forEach((r: SF.ClassStanding) =>
          out.push({
            call: 'classwinner',
            vars: { driver: r.driverName || r.teamName, classname: r.className, classposition: 1, classpoints: r.classPoints ?? '' },
            facts: { driverId: r.driverId || '', place: 1 }
          })
        );
    if (winner)
      out.push({
        call: 'finalwinner',
        vars: {
          driver: winner.driverName || winner.teamName || '',
          name: winner.driverName || '',
          team: winner.teamName || '',
          car: winner.carName || '',
          position: 'first',
          lapscompleted: winner.laps,
          pointstotal: winner.penaltyPoints ?? '',
          best: Number.isFinite(winner.best) ? root.Announcer.speakTime(winner.best, options.spokenDecimals) : ''
        },
        facts: { driverId: winner.driverId || '', place: 1 }
      });
    return out;
  }
  function champCalls(view: any) {
    // any: ChampPts.awardView's result, whose shape depends on its state
    if (view.state !== 'race' || !view.awarded) return [];
    const out: SF.AudioCallOut[] = [],
      seen = new Set(),
      rows = (view.rows || []).flatMap((r: any) => (r.kind === 'team' ? [r, ...(r.members || [])] : [r])); // any: a row of the panel after a race: a team's row and its drivers' rows mixed
    rows
      .filter((r: any) => !r.guest && r.total != null && !r.noPoints && !r.short) // any: a row of the panel after a race: a team's row or a driver's
      .forEach((r: any) => {
        // any: a row of the panel after a race: a team's row or a driver's
        const key = (r.kind === 'team' ? 't:' : 'd:') + (r.driverId || r.teamId || r.name);
        if (seen.has(key)) return;
        seen.add(key);
        out.push({
          call: 'roundpoints',
          vars: {
            driver: r.name,
            name: r.name,
            round: view.round,
            roundpoints: r.round,
            championshippoints: r.total,
            championshipposition: root.Announcer.ordinal(r.pos)
          },
          facts: { driverId: r.driverId || '', place: r.pos }
        });
      });
    const after = view.after?.drivers || [],
      before = view.before?.drivers || [],
      leaders = after.filter((r: SF.ChampDriverRow) => r.pos === 1),
      prior = before.filter((r: SF.ChampDriverRow) => r.pos === 1).map((r: SF.ChampDriverRow) => r.id);
    leaders.forEach((r: SF.ChampDriverRow) => {
      const vars = { driver: r.name, name: r.name, championshippoints: r.total, championshipposition: 'first' };
      if (!prior.includes(r.id)) out.push({ call: 'champleader', vars, facts: { driverId: r.id, place: 1 } });
      if (view.decided === view.total && view.total > 0) out.push({ call: 'champwinner', vars, facts: { driverId: r.id, place: 1 } });
    });
    return out;
  }
  const api = {
    SETTINGS,
    cleanSettings,
    definitions,
    WAITING,
    VALUES,
    GLOBAL,
    DRIVER,
    variablesFor,
    inspect,
    category,
    title,
    TONES,
    extend,
    on,
    raceValues,
    driverValues,
    monitor,
    span,
    resultCalls,
    champCalls,
    raceSystemWords
  };
  root.AudioCalls = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var AudioCalls: typeof AudioCallsLib;
