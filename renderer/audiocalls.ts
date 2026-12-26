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
    queueAge: [12, 0, 120],
    leadEvery: [10, 2, 1000]
  };
  const cleanSettings = (s: Record<string, unknown> | null | undefined) =>
    Object.fromEntries(Object.entries(SETTINGS).map(([k, [d, lo, hi]]) => [k, numeric(s && s[k], d, lo, hi)]));
  // (review DP10) the words of the race systems' calls: one point, one lap
  const raceSystemWords = {
    points: (n: number) => `${n} penalty point${n === 1 ? '' : 's'}`,
    laps: (n: number) => `${n} lap${n === 1 ? '' : 's'}`
  };
  const CTRL = 'Controllers & Control Unit'; // (SlotForge Grid) the subject of the calls about the controllers and the cars on the digital devices
  // [id, subject, label, values, sentences, on in a new audio set]
  const definitions: [string, string, string, string[], string[], boolean][] = [
    [
      'startaborted',
      'Start & session',
      'The start is stopped while the lights are on',
      [],
      ['Start aborted. Please wait.', 'Hold it, drivers. The start is aborted.'],
      true
    ],
    [
      'paused',
      'Start & session',
      'The race is paused without a red flag',
      [],
      ['The race is paused.', 'Hold on, drivers. The race is paused.'],
      true
    ],
    [
      'resumed',
      'Start & session',
      'A paused race goes on without start lights',
      [],
      ['The race is on again.', 'And we are racing again.'],
      true
    ],
    [
      'timeup',
      'Progress & milestones',
      'The time of a timed race is up and the cars finish their lap',
      [],
      ['Time is up! Finish your lap.', 'The clock is at zero. This is your last lap.'],
      true
    ],
    [
      'racesummary',
      'Progress & milestones',
      'Driver race summary',
      ['driver', 'lapscompleted', 'position', 'gapleader'],
      ['{driver}: {lapscompleted} laps, in {position} place.', '{driver} is {position} after {lapscompleted} laps.'],
      false
    ],
    [
      'laptime',
      'Laps & records',
      'Selected lap times',
      ['driver', 'time', 'lap'],
      ['{driver}, lap {lap}: {time}.', '{time} for {driver} on lap {lap}.'],
      false
    ],
    [
      'servicestart',
      'Pits & Service Stop',
      'Service Stop started',
      ['driver', 'servicetotal'],
      ['{driver}, your stop takes {servicetotal}.', 'Stop started for {driver}: {servicetotal}.'],
      false
    ],
    [
      'servicecountdown',
      'Pits & Service Stop',
      'Service countdown',
      ['driver', 'serviceremaining'],
      ['{driver}, {serviceremaining} to go.', '{serviceremaining} left, {driver}.'],
      false
    ],
    [
      'serviceready',
      'Pits & Service Stop',
      'Ready to leave the pits',
      ['driver'],
      ['{driver}, go, go, go!', '{driver}, you can go!', 'Stop done, {driver}. Go!'],
      true
    ],
    [
      'serviceearly',
      'Pits & Service Stop',
      'Released early',
      ['driver'],
      ['{driver} left too early.', 'Too soon, {driver}! The stop was not finished.'],
      true
    ],
    [
      'pitheld',
      'Pits & Service Stop',
      'Pit exit held',
      ['driver', 'releasecondition'],
      ['{driver}, wait. The pit exit is closed.', 'Hold it, {driver}. The pit exit is closed.'],
      true
    ],
    [
      'pitclear',
      'Pits & Service Stop',
      'Pit exit hold lifted',
      ['driver'],
      ['{driver}, the pit exit is open.', 'Pit exit open. You can go, {driver}.'],
      true
    ],
    [
      'fuelrange',
      'Fuel Systems',
      'Fuel range warning',
      ['driver', 'fuellaps'],
      ['{driver}, fuel for about {fuellaps} laps.', 'About {fuellaps} laps of fuel left, {driver}.'],
      false
    ],
    [
      'fuelfinish',
      'Fuel Systems',
      'Insufficient fuel to finish',
      ['driver', 'fuellaps', 'lapsremaining'],
      ['{driver}, you do not have enough fuel to finish.', 'Not enough fuel to finish, {driver}. {lapsremaining} laps to go.'],
      true
    ],
    [
      'swapshort',
      'Endurance & driver swaps',
      'Endurance race: a driver finished below the minimum driving time',
      ['driver'],
      ['{driver} did not drive long enough.', 'Not enough driving time for {driver}.'],
      true
    ],
    [
      'failurecleared',
      'Damage & failures',
      'The Race Director takes away a failure',
      ['driver'],
      ['Race control clears the problem for {driver}.', '{driver}, your car is fine again.'],
      true
    ],
    [
      'weathersummary',
      'Weather Systems',
      'Conditions on request',
      ['weather', 'tracktemp', 'airtemp', 'windspeed', 'winddir'],
      ['Conditions: {weather}. Track {tracktemp}, air {airtemp}.', 'It is {weather}. The track is {tracktemp}.'],
      false
    ],
    [
      'weatherdue',
      'Weather Systems',
      'Weather tyre-change deadline',
      ['driver', 'tyre', 'deadline'],
      ['{driver}, wrong tyres. Change within {deadline} laps.', '{driver}, you have {deadline} laps to change tyres.'],
      true
    ],
    [
      'tyreunavailable',
      'Tyre Wear Systems',
      'Requested tyre unavailable',
      ['driver', 'requestedtyre'],
      ['{driver}, there are no {requestedtyre} tyres left.', 'No more {requestedtyre} tyres for {driver}.'],
      true
    ],
    [
      'tyrefallback',
      'Tyre Wear Systems',
      'Fallback tyre fitted',
      ['driver', 'requestedtyre', 'tyre'],
      ['No {requestedtyre} tyres left. {driver} gets {tyre} tyres.', '{driver} gets {tyre} tyres instead of {requestedtyre}.'],
      true
    ],
    [
      'mandatorydue',
      'Tyre Wear Systems',
      'Mandatory stop outstanding',
      ['driver', 'stopsremaining', 'requirement'],
      ['{driver}, do not forget: {requirement}.', 'Still to do for {driver}: {requirement}.'],
      false
    ],
    [
      'mandatorymet',
      'Tyre Wear Systems',
      'Mandatory stop requirements met',
      ['driver'],
      ['{driver} has made the mandatory stops.', 'Mandatory stops done for {driver}.'],
      false
    ],
    [
      'mandatorymissed',
      'Tyre Wear Systems',
      'Mandatory stop missed',
      ['driver', 'consequence'],
      ['{driver} missed a mandatory stop. {consequence}.', 'Mandatory stop not made by {driver}. {consequence}.'],
      true
    ],
    [
      'penaltyconsequence',
      'Penalty Systems',
      'Penalty points and consequence',
      ['driver', 'pointsadded', 'pointstotal', 'penaltytime', 'penaltylaps', 'requiredstop', 'consequence'],
      ['Penalty for {driver}: {consequence}.', '{driver}, you have a penalty: {consequence}.'],
      true
    ],
    [
      'penaltyupgrade',
      'Penalty Systems',
      'Unserved pit penalty upgraded',
      ['driver', 'requiredstop'],
      ['{driver}, your penalty is now {requiredstop}.', 'The penalty for {driver} goes up to {requiredstop}.'],
      true
    ],
    [
      'leftearly',
      'Penalty Systems',
      'A car leaves the pits before the penalty is served',
      ['driver'],
      ['{driver} left too early. The penalty still stands.', 'Too soon, {driver}! You still have a penalty.'],
      true
    ],
    [
      'safetyout',
      'Flags & Safety Car',
      'Safety Car deployed',
      [],
      ['Safety Car! Slow down.', 'The Safety Car is out. No overtaking.'],
      true
    ],
    [
      'safetyin',
      'Flags & Safety Car',
      'Safety Car in',
      [],
      ['The Safety Car is in. Green, green!', 'Safety Car in. We are racing again!'],
      true
    ],
    [
      'restart',
      'Flags & Safety Car',
      'Restart countdown',
      [],
      ['Get ready for the restart.', 'Back to the grid. We are about to restart.'],
      true
    ],
    [
      'redlap',
      'Flags & Safety Car',
      'Red-flag lap excluded',
      ['driver', 'lap', 'reason'],
      ['{driver}, lap {lap} does not count as a best lap.', 'Lap {lap} of {driver} does not count: red flag.'],
      false
    ],
    [
      'retired',
      'Race control',
      'A car retires on an empty tank or worn tyres, or by the Race Director',
      ['driver'],
      ['{driver} is out of the race.', 'The race is over for {driver}.', '{driver} retires.'],
      true
    ],
    ['reinstated', 'Race control', 'Driver reinstated', ['driver'], ['{driver} is back in the race.', '{driver} may race again.'], true],
    [
      'adjusted',
      'Race control',
      'The Race Director changes the time, laps or points of a driver',
      ['driver'],
      ['Race control changes the result of {driver}.', 'The result of {driver} is corrected.'],
      true
    ],
    [
      'lapinvalid',
      'Race control',
      'Lap invalidated',
      ['driver', 'lap'],
      ['{driver}, lap {lap} does not count.', 'Lap {lap} of {driver} is taken away.'],
      true
    ],
    [
      'laprestored',
      'Race control',
      'Lap validity restored',
      ['driver', 'lap'],
      ['{driver}, lap {lap} counts again.', 'Lap {lap} of {driver} is given back.'],
      true
    ],
    [
      'systemchanged',
      'Race control',
      'Race System switched',
      ['system', 'enabled'],
      ['{system} is now {enabled}.', 'Race control turns {system} {enabled}.'],
      false
    ],
    [
      'hardwarelost',
      'Timing hardware',
      'Timing connection lost',
      ['interface'],
      ['We lost the {interface}! Laps are not counted.', 'Connection lost. Please stop your cars.'],
      true
    ],
    [
      'hardwareback',
      'Timing hardware',
      'Timing connection restored',
      ['interface'],
      ['The {interface} is connected again.', 'Timing is back.'],
      true
    ],
    [
      'qualyend',
      'Results & championship',
      'Qualifying ends (now it says "The race is finished")',
      [],
      ['Qualifying is finished.', 'That is the end of qualifying.'],
      true
    ],
    [
      'pole',
      'Results & championship',
      'The fastest driver of qualifying (now it says the race winner call)',
      ['driver', 'time'],
      ['{driver} is fastest, with {time}!', '{driver} takes first place in qualifying: {time}!'],
      true
    ],
    [
      'qualyplaces',
      'Results & championship',
      'Second and third in qualifying (now it says the podium call)',
      ['driver', 'time', 'position'],
      ['{position} fastest: {driver}, {time}.', '{driver} is {position} with {time}.'],
      true
    ],
    [
      'practiceend',
      'Results & championship',
      'Practice ends. No winner and no podium',
      [],
      ['Practice is finished.', 'That is the end of practice.'],
      true
    ],
    ['resultsfinal', 'Results & championship', 'Results finalised', [], ['The results are final.', 'The results are official.'], false],
    [
      'resultcorrected',
      'Results & championship',
      'Classification corrected',
      [],
      ['The order has changed.', 'There is a change in the results.'],
      true
    ],
    [
      'finalwinner',
      'Results & championship',
      'Confirmed winner',
      ['driver'],
      ['It is official: {driver} wins!', '{driver} is the winner! Congratulations!'],
      true
    ],
    [
      'heatpoints',
      'Results & championship',
      'Heat points awarded',
      ['driver', 'heatpoints'],
      ['{heatpoints} points for {driver}.', '{driver} scores {heatpoints} points.'],
      false
    ],
    [
      'roundpoints',
      'Results & championship',
      'Championship points awarded',
      ['driver', 'roundpoints', 'championshippoints', 'championshipposition'],
      [
        '{driver} scores {roundpoints} points and now has {championshippoints}.',
        '{roundpoints} points for {driver}, {championshippoints} in total.'
      ],
      false
    ],
    [
      'champleader',
      'Results & championship',
      'New championship leader',
      ['driver', 'championshippoints'],
      ['{driver} leads the championship!', 'New championship leader: {driver}, with {championshippoints} points!'],
      true
    ],
    [
      'champwinner',
      'Results & championship',
      'Championship winner',
      ['driver', 'championshippoints'],
      ['{driver} is the champion! Congratulations!', 'We have a champion: {driver}!'],
      true
    ],
    [
      'classleader',
      'Multi-Class Racing',
      'New class leader',
      ['driver', 'classname'],
      ['{driver} leads {classname}.', 'New leader in {classname}: {driver}.'],
      true
    ],
    [
      'classwinner',
      'Multi-Class Racing',
      'Confirmed class winner',
      ['driver', 'classname'],
      ['{driver} wins {classname}!', 'The winner in {classname}: {driver}!'],
      true
    ],
    [
      'pushstate',
      'Push & Save Systems',
      'Entered Push',
      ['driver', 'pace', 'pacedelta'],
      ['{driver} is pushing.', '{driver} turns up the pace.'],
      false
    ],
    [
      'savestate',
      'Push & Save Systems',
      'Entered Save',
      ['driver', 'pace', 'pacedelta'],
      ['{driver} is saving.', '{driver} takes it easy to save fuel and tyres.'],
      false
    ],
    [
      'normalstate',
      'Push & Save Systems',
      'Returned to Normal',
      ['driver', 'pace'],
      ['{driver} is back to normal pace.', 'Normal pace again for {driver}.'],
      false
    ],
    [
      'resourceblocked',
      'Resource Systems',
      'Service blocked by exhausted supplies',
      ['driver', 'resourcejob', 'resource', 'resourceowner'],
      ['{driver}, not enough {resource}. The work has to wait.', '{resourcejob} on hold for {driver}: not enough {resource}.'],
      true
    ],
    [
      'sectorbest',
      'Sector times',
      'A driver sets the fastest time of the race in a sector',
      ['driver', 'sector', 'time'],
      ['{driver} is fastest in sector {sector}: {time}!', 'Fastest sector {sector}: {driver}, {time}.', 'Purple sector for {driver}!'],
      true
    ],
    [
      'sectorall',
      'Sector times',
      'One lap with the fastest time in every sector',
      ['driver', 'time'],
      ['{driver} is fastest in all three sectors!', 'Three purple sectors for {driver}. What a lap!'],
      true
    ],
    [
      'sectorpb',
      'Sector times',
      'A driver improves their own best time in a sector',
      ['driver', 'sector', 'time'],
      ['Best sector {sector} for {driver}: {time}.', '{driver} improves in sector {sector}: {time}.'],
      false
    ],
    [
      'welcome',
      'Start & session',
      'The race screen opens',
      ['track'],
      ['Welcome to {track}!', 'Hello, racers, and welcome to {track}!'],
      false
    ],
    [
      'firstleader',
      'Positions & battles',
      'The first lap is done. Now the first leader is never named',
      ['driver'],
      ['{driver} leads after the first lap!', '{driver} is the first leader of the race.'],
      true
    ],
    [
      'leadgap',
      'Positions & battles',
      'Every ten laps, or a number you choose',
      ['driver', 'other', 'gap'],
      ['{driver} leads {other} by {gap}.', '{gap} between {driver} and {other} at the front.'],
      true
    ],
    [
      'order',
      'Positions & battles',
      'Every so many laps: the first three',
      ['order'],
      ['The order: {order}.', 'The top three: {order}.'],
      false
    ],
    [
      'unlapped',
      'Positions & battles',
      'A lapped driver gets the lap back',
      ['driver'],
      ['{driver} is back on the lead lap.', '{driver} is on the same lap as the leader again.'],
      false
    ],
    [
      'carfinish',
      'Results & championship',
      'Every car that finishes, one by one',
      ['driver'],
      ['{driver} crosses the line.', '{driver} is at the finish.'],
      false
    ],
    [
      'margin',
      'Results & championship',
      'After the provisional winner: how far ahead',
      ['driver', 'gap'],
      ['The gap at the finish: {gap}.', '{driver} is ahead by {gap}.'],
      true
    ],
    [
      'heatoverall',
      'Progress & milestones',
      'The standings over all heats so far',
      ['driver', 'heat'],
      ['{driver} leads after heat {heat}.', 'After heat {heat}, {driver} is on top.'],
      true
    ],
    [
      'breaktime',
      'Progress & milestones',
      'During the break between two heats: at 1 minute and 30 seconds',
      ['left'],
      ['{left} until the next race.', 'The next race starts in {left}.'],
      true
    ],
    [
      'qualystart',
      'Qualifying & practice',
      'Start is pressed for qualifying. Now it says "The race is about to start"',
      [],
      ['Drivers, get ready for qualifying.', 'Qualifying is about to start.'],
      true
    ],
    [
      'practicestart',
      'Qualifying & practice',
      'Start is pressed for practice. Now it says "The race is about to start"',
      [],
      ['Drivers, get ready for practice.', 'Practice is about to start.'],
      true
    ],
    [
      'qualyfastest',
      'Qualifying & practice',
      'A new fastest driver in qualifying. Now it says "takes the lead"',
      ['driver', 'time'],
      ['{driver} goes fastest: {time}!', '{time} for {driver}. That is first place!'],
      true
    ],
    [
      'qualyup',
      'Qualifying & practice',
      'A driver moves up in qualifying. Now it says "passes", as if on the track',
      ['driver', 'position', 'time'],
      ['{driver} moves up to {position}: {time}.', '{time} for {driver}, good for {position} place.'],
      true
    ],
    [
      'qualytime',
      'Qualifying & practice',
      'The last minutes of qualifying. Now it says "leads"',
      ['left', 'driver'],
      ['{left} left in qualifying. {driver} is fastest.', '{left} to go in qualifying.'],
      true
    ],
    [
      'forecast',
      'Weather Systems',
      'The Weather System shows that rain is coming',
      ['forecast'],
      ['Rain is expected in {forecast}.', 'Watch the sky: rain in {forecast}.'],
      true
    ],
    [
      'tyrehot',
      'Tyre Wear Systems',
      'Only when tyre temperature is on in the Tyre Wear System',
      ['driver'],
      ['{driver}, your tyres are too hot.', 'Tyres too hot, {driver}. Take it easy.'],
      true
    ],
    [
      'tyrecold',
      'Tyre Wear Systems',
      'Only when tyre temperature is on in the Tyre Wear System',
      ['driver'],
      ['{driver}, your tyres are still cold.', 'Cold tyres for {driver}.'],
      false
    ],
    [
      'swapopen',
      'Endurance & driver swaps',
      'The shortest stint is over',
      ['driver', 'team'],
      ['{team}, you may swap drivers now.', 'The driver swap is open for {team}.'],
      false
    ],
    [
      'rivalpassed',
      'Positions & battles',
      'A driver gets ahead of a virtual rival',
      ['driver', 'rival'],
      ['{driver} passes the virtual rival, {rival}!', '{driver} is ahead of {rival}!'],
      true
    ],
    [
      'rivalpasses',
      'Positions & battles',
      'A virtual rival gets ahead of a driver',
      ['driver', 'rival'],
      ['The virtual rival {rival} passes {driver}.', '{rival} is ahead of {driver} now.'],
      true
    ],
    [
      'trackcall',
      'Controllers & Control Unit',
      'A controller calls for the marshal (its Track Call button, or the Call button of a car)',
      ['driver', 'controller'],
      ['Marshal, please! {driver} needs help.', 'Track call from {driver}. Marshal, please!'],
      true
    ],
    [
      'callsolved',
      'Race control',
      'A track call is solved',
      ['driver'],
      ['{driver} is ready to go again.', 'Track call solved for {driver}.'],
      false
    ],
    [
      'contactcard',
      'Damage & failures',
      'Two cars off the slot together: a contact card for the Race Director (oXigen)',
      ['driver'],
      ['Contact! {driver} is involved. Race control is looking at it.', 'Crash with {driver}. Race control decides.'],
      true
    ],
    [
      'repeatoffender',
      'Penalty Systems',
      'Repeat offender: too many deslots within a few laps',
      ['driver', 'consequence'],
      ['{driver}, you were off too often: {consequence}.', 'Too many times off the track for {driver}: {consequence}.'],
      true
    ],
    [
      'drivethrough',
      'Penalty Systems',
      'A drive-through to serve by a pass of the pit lane',
      ['driver', 'servelaps'],
      ['{driver}, drive through the pits within {servelaps}.', 'Drive-through for {driver}. You have {servelaps}.'],
      true
    ],
    [
      'jumpstart',
      'Penalty Systems',
      'A jump start caught by the device',
      ['driver', 'consequence'],
      ['Jump start by {driver}: {consequence}.', '{driver} started too early: {consequence}.'],
      true
    ],
    [
      'yellowpass',
      'Flags & Safety Car',
      'A place gained at the line under yellow',
      ['driver', 'consequence'],
      ['{driver} passed under yellow: {consequence}.', 'No overtaking under yellow, {driver}: {consequence}.'],
      true
    ],
    [
      'scauto',
      'Flags & Safety Car',
      'Safety Car after an incident (cars off the slot)',
      [],
      ['Safety Car! There are cars off the track.', 'Cars off the track. The Safety Car comes out.'],
      true
    ],
    [
      'scinlap',
      'Flags & Safety Car',
      'Safety Car in this lap',
      [],
      ['The Safety Car comes in this lap.', 'Get ready. The Safety Car is coming in.'],
      true
    ],
    [
      'scpass',
      'Flags & Safety Car',
      'A car overtook under the Safety Car',
      ['driver'],
      ['{driver}, no overtaking behind the Safety Car.', '{driver}, give the place back. The Safety Car is out.'],
      true
    ],
    [
      'paceout',
      'Flags & Safety Car',
      'Pace car out (Carrera)',
      [],
      ['The pace car is out. Hold your positions.', 'Pace car! No overtaking.'],
      true
    ],
    ['pacein', 'Flags & Safety Car', 'Pace car in (Carrera)', [], ['The pace car is in. Get ready to race.', 'Pace car in!'], true],
    [
      'falsestart',
      'Start & session',
      'False start (the Carrera Control Unit does not say which car)',
      ['driver'],
      ['False start! Please wait.', 'Too early! We start again.'],
      true
    ],
    [
      'custart',
      'Start & session',
      'The Control Unit is ready to start (all red; Carrera)',
      [],
      ['The start is ready.', 'Everybody ready? The start lights are next.'],
      true
    ],
    [
      'cufuellow',
      'Fuel Systems',
      'Low fuel on the Control Unit (Carrera fuel)',
      ['driver', 'controller', 'cufuel'],
      ['{driver}, you are low on fuel.', 'Fuel is getting low, {driver}.', '{driver}, think about your fuel.'],
      true
    ],
    [
      'cufuelempty',
      'Fuel Systems',
      'Out of fuel on the Control Unit (Carrera fuel)',
      ['driver', 'controller'],
      ['{driver} is out of fuel!', 'The tank is empty for {driver}.'],
      true
    ],
    [
      'curefuel',
      'Fuel Systems',
      'Refuelled on the Control Unit (Carrera fuel)',
      ['driver', 'controller', 'cufuel'],
      ['The tank of {driver} is full again.', '{driver} has refuelled.'],
      false
    ],
    [
      'cuasleep',
      'Timing hardware',
      'The Control Unit is asleep (Carrera; said instead of the connection lost call)',
      ['interface'],
      ['The Control Unit does not answer. Laps are not counted.', 'We lost the Control Unit. Please stop your cars.'],
      true
    ],
    [
      'dongleold',
      'Timing hardware',
      'The oXigen dongle firmware is too old (before the race)',
      ['interface'],
      ['The oXigen dongle needs a firmware update.', 'The firmware of the dongle is too old.'],
      true
    ],
    [
      'ctrlbattery',
      'Controllers & Control Unit',
      'Controller battery low (oXigen; once per stint)',
      ['driver', 'controller'],
      ['{driver}, the battery of your controller is almost empty.', 'Low controller battery for {driver}.'],
      true
    ],
    [
      'ctrllost',
      'Controllers & Control Unit',
      'Controller link lost (oXigen)',
      ['driver', 'controller'],
      ['{driver}, your controller has no connection!', 'No signal from the controller of {driver}.'],
      true
    ],
    [
      'ctrlback',
      'Controllers & Control Unit',
      'Controller link back (oXigen)',
      ['driver', 'controller'],
      ['The controller of {driver} works again.', '{driver}, your controller is back.'],
      true
    ],
    [
      'carreset',
      'Controllers & Control Unit',
      'A car lost power for a moment (oXigen)',
      ['driver', 'controller'],
      ['{driver} lost power for a moment.', 'Short loss of power for {driver}.'],
      false
    ],
    [
      'deslot',
      'Controllers & Control Unit',
      'A car leaves the slot (oXigen)',
      ['driver', 'controller'],
      ['{driver} is off!', '{driver} is off the track!', 'Off goes {driver}!'],
      true
    ],
    [
      'ontrack',
      'Controllers & Control Unit',
      'A car is back in the slot after a deslot (oXigen)',
      ['driver', 'controller'],
      ['{driver} is back in the slot.', '{driver} is racing again.'],
      false
    ],
    [
      'pitlanein',
      'Pits & Service Stop',
      'A car drives into the pit lane (reported by the device)',
      ['driver', 'controller'],
      ['{driver} drives into the pit lane.', '{driver} turns into the pits.'],
      false
    ],
    [
      'pitlaneout',
      'Pits & Service Stop',
      'A car leaves the pit lane (reported by the device)',
      ['driver', 'controller'],
      ['{driver} drives out of the pit lane.', '{driver} rejoins the race.'],
      false
    ],
    [
      'lapmissed',
      'Controllers & Control Unit',
      'A missed lap was counted (oXigen; it is always in the race log)',
      ['driver', 'controller', 'missedlaps'],
      ['A missed lap is added for {driver}.', '{driver} gets a missed lap back.'],
      false
    ],
    [
      'speedlimit',
      'Controllers & Control Unit',
      'Speed limited (oXigen)',
      ['driver', 'controller', 'limit', 'reason'],
      ['{driver} is slowed to {limit} percent. {reason}', '{driver}, your speed is now {limit} percent. {reason}'],
      true
    ],
    [
      'speedfree',
      'Controllers & Control Unit',
      'Full speed again (oXigen)',
      ['driver', 'controller'],
      ['Full speed again for {driver}.', '{driver}, you have full speed again.'],
      true
    ],
    [
      'lanelock',
      'Controllers & Control Unit',
      'Lane changes locked (oXigen)',
      [],
      ['Lane changes are locked.', 'No lane changes from now.'],
      true
    ],
    [
      'laneunlock',
      'Controllers & Control Unit',
      'Lane changes free again (oXigen)',
      [],
      ['You can change lanes again.', 'Lane changes are open.'],
      true
    ],
    [
      'ghostout',
      'Controllers & Control Unit',
      'The ghost car goes out',
      [],
      ['The ghost car is on track.', 'Here comes the ghost car.'],
      false
    ],
    ['ghostin', 'Controllers & Control Unit', 'The ghost car comes in', [], ['The ghost car is in.', 'The ghost car has stopped.'], false],
    [
      'ghostbeaten',
      'Controllers & Control Unit',
      'A driver beats the ghost car',
      ['driver', 'controller'],
      ['{driver} beats the ghost car!', 'Faster than the ghost: {driver}!'],
      true
    ],
    [
      'trackfault',
      'Timing hardware',
      'The powerbase or the Control Unit cuts the power itself',
      [],
      ['Short circuit! The power is off.', 'No power on the track. Check the cars, please.'],
      true
    ],
    [
      'trackfaultclear',
      'Timing hardware',
      'The power is back after a short circuit',
      [],
      ['The track has power again.', 'Power is back. Get ready.'],
      true
    ],
    [
      'stopall',
      'Race control',
      'Stop all cars is pressed',
      [],
      ['All cars are stopped. Please wait.', 'Everybody stop. The power is off.'],
      true
    ],
    [
      'leaderfinish',
      'Results & championship',
      'With "winner first" on: the leader finishes and the others finish the lap they are on',
      ['driver'],
      ['{driver} takes the flag! Everybody, finish your lap.', 'The leader is home. This is your last lap, everybody.'],
      true
    ],
    [
      'joined',
      'Race control',
      'A car joins a race that is already running',
      ['driver'],
      ['{driver} joins the race.', 'Welcome to the race, {driver}!'],
      true
    ],
    [
      'sendin',
      'Race control',
      'The Race Director sends one car to the pits (oXigen)',
      ['driver'],
      ['{driver}, race control calls you in.', '{driver}, come into the pits, please.'],
      true
    ],
    [
      'allin',
      'Race control',
      'The Race Director brings all cars in (oXigen)',
      [],
      ['Everybody, come into the pits.', 'All cars to the pits, please.'],
      true
    ],
    [
      'liftedout',
      'Pits & Service Stop',
      'A car was lifted out of the pit lane, so oXigen still sees it there',
      ['driver'],
      ['{driver}, put your car back in the pit lane and drive out.', '{driver}, your car still has to drive out of the pits.'],
      true
    ],
    [
      'kersfull',
      'Push & Save Systems',
      'The KERS of a car is charged',
      ['driver'],
      ['{driver}, your KERS is full.', 'Full KERS for {driver}.'],
      false
    ],
    [
      'boost',
      'Push & Save Systems',
      'A driver uses KERS or push-to-pass',
      ['driver'],
      ['{driver} uses the boost!', 'Extra power for {driver}!'],
      false
    ],
    [
      'boostlast',
      'Push & Save Systems',
      'A driver has used the last push-to-pass',
      ['driver'],
      ['That was the last boost for {driver}.', 'No boost left for {driver}.'],
      false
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
  // How soon a call is said: 1 right away, 2 must be heard, 3 news (every call that is not named here), 4 extra (the first to go when it gets busy)
  const RANKS: Record<number, string[]> = {
    1: [
      'prerace',
      'countdown5',
      'countdown4',
      'countdown3',
      'countdown2',
      'countdown1',
      'lightsout',
      'startaborted',
      'paused',
      'resumed',
      'timeup',
      'heatend',
      'finalend',
      'yellowflag',
      'safetyout',
      'safetyin',
      'redflag',
      'greenflag',
      'restart',
      'hardwarelost',
      'hardwareback',
      'finished',
      'qualyend',
      'practiceend',
      'qualystart',
      'practicestart',
      'trackcall',
      'scauto',
      'paceout',
      'pacein',
      'falsestart',
      'custart',
      'cuasleep',
      'ctrllost',
      'trackfault',
      'trackfaultclear',
      'stopall',
      'leaderfinish'
    ],
    2: [
      'lastlap',
      'nextheat',
      'nextfinal',
      'lineup',
      'trackrecord',
      'servicecountdown',
      'serviceready',
      'serviceearly',
      'pitheld',
      'pitclear',
      'fuellow',
      'outoffuel',
      'fuelrange',
      'fuelfinish',
      'swapsoon',
      'swapdue',
      'swaplate',
      'swappenalty',
      'swapshort',
      'damagelevel',
      'damagecritical',
      'damagelate',
      'repairearly',
      'damageout',
      'damagedq',
      'failure',
      'failurecritical',
      'failurelate',
      'failureearly',
      'failureout',
      'failuredq',
      'weatherwet',
      'weathersummary',
      'weatherdue',
      'wrongtyres',
      'tyrepenalty',
      'tyreworn',
      'tyreearly',
      'tyreunavailable',
      'tyrefallback',
      'mandatorydue',
      'mandatorymissed',
      'penalty',
      'penaltyconsequence',
      'penaltyupgrade',
      'specialpenalty',
      'leftearly',
      'penaltytime',
      'disqualified',
      'yellowsoon',
      'yellowtarget',
      'yellowfast',
      'retired',
      'reinstated',
      'adjusted',
      'lapinvalid',
      'laprestored',
      'systemchanged',
      'nolap',
      'winner',
      'podium',
      'pole',
      'qualyplaces',
      'resultsfinal',
      'resultcorrected',
      'finalwinner',
      'champleader',
      'champwinner',
      'classwinner',
      'resourceblocked',
      'tokenwarning',
      'tokenout',
      'sectorall',
      'breaktime',
      'qualytime',
      'tyrehot',
      'failurewarn',
      'contactcard',
      'repeatoffender',
      'drivethrough',
      'jumpstart',
      'yellowpass',
      'scinlap',
      'scpass',
      'cufuellow',
      'cufuelempty',
      'dongleold',
      'ctrlbattery',
      'lanelock',
      'laneunlock',
      'sendin',
      'allin',
      'liftedout'
    ],
    4: [
      'closing',
      'battle',
      'lapped',
      'lastlapother',
      'racesummary',
      'personalbest',
      'firstlap',
      'nearrecord',
      'laptime',
      'refuelled',
      'servicestart',
      'fuelhalf',
      'damagehit',
      'weatherconditions',
      'tyrequeued',
      'pushstate',
      'savestate',
      'normalstate',
      'sectorpb',
      'leadgap',
      'order',
      'unlapped',
      'tyrecold',
      'curefuel',
      'carreset',
      'ontrack',
      'pitlanein',
      'pitlaneout',
      'kersfull',
      'boost'
    ]
  };
  const rankMap = new Map(Object.entries(RANKS).flatMap(([n, ids]) => ids.map(id => [id, Number(n)] as [string, number])));
  const rank = (id: string) => rankMap.get(id) || 3;
  // The ready-made sentences of before 2.13.0, and the calls that were off in a new set then: a saved set that still has them gets the new
  // sentences (sound.ts normalize), anything the user wrote or recorded stays
  const OLD_LINES: Record<string, string[]> = {
    prerace: ['Drivers, get ready. The race is about to start!'],
    lightsout: ['Go go go!', 'Lights out and away we go', 'Green light, race!'],
    newleader: ['{driver} takes the lead', '{driver} is the new leader', 'New leader: {driver}'],
    overtake: ['{driver} passes {other} for position {position}', '{driver} overtakes {other}'],
    lapstogo: ['{left} to go, {driver} leads', '{left} to go'],
    timetogo: ['{left} to go, {driver} leads', '{left} left'],
    distance: ['{percent} percent of the race done, {driver} leads', '{percent} percent distance, {left} to go'],
    lastlap: ['Last lap! {driver} leads', 'Final lap', 'Last lap, {driver} is in front'],
    lastlapother: ['{driver} starts the last lap', '{driver} is on the last lap'],
    nextheat: ['Next up: heat {heat} of {heats}', 'Heat {heat} is ready'],
    nextfinal: ['Next up: final {final}', 'Final {final} is ready'],
    lineup: ['{lineup}', 'On the grid: {lineup}'],
    heatend: ['Heat {heat} of {heats} is finished', 'End of heat {heat}'],
    finalend: ['Final {final} is finished', 'End of final {final}'],
    closing: ['{driver} is {gap} behind {other}', '{driver} is closing in on {other}'],
    battle: ['A battle for {position} place between {driver} and {other}', '{driver} is right behind {other}, who will give way?'],
    lapped: ['{driver} is lapped by {other}', '{driver} goes a lap down'],
    fastestlap: ['Fastest lap of the race for {driver}, {time}', '{driver} sets the fastest lap, {time}'],
    trackrecord: ['New track record! {driver}, {time}', 'Track record for {driver}, {time}'],
    personalbest: ['Personal best for {driver}, {time}', '{driver} improves their best lap, {time}'],
    firstlap: ['{driver} completes the first lap, {time}', 'First lap done for {driver}, {time}'],
    nearrecord: ['{driver} is {off} off the track record', 'Just {off} short of the record for {driver}'],
    pitin: ['{driver} is in the pits', '{driver} pits'],
    pitout: ['{driver} is back on track', '{driver} leaves the pits'],
    fuelhalf: ['{driver} is at half tank', '{driver} has half a tank left'],
    fuellow: ['{driver} is low on fuel', '{driver}, fuel is getting low'],
    outoffuel: ['{driver} is out of fuel', '{driver} has run dry'],
    refuelled: ['{driver} has refuelled, {refuelled} litres', '{driver} takes on {refuelled} litres'],
    bopon: ['Balance of Power for {driver}', '{driver} has Balance of Power'],
    bopoff: ['Balance of Power for {driver} removed!', '{driver}, Balance of Power removed'],
    swapsoon: ['{team}, a driver swap is coming up', '{team}, get ready to swap with {nextdriver}'],
    swapdue: ['{team} needs to swap positions! Box Box!', 'Box box, {team}! Time to change drivers', '{team}, swap drivers now'],
    swapdone: [
      '{driver} has come in, {nextdriver} takes over for {team}',
      '{nextdriver} steps in for {driver}',
      'New driver for {team}: {nextdriver} replaces {driver}'
    ],
    swaplate: ['{team} has not swapped yet! Come in now', '{team}, you must swap drivers'],
    swappenalty: ['Penalty for {team}, the swap was not made', '{team} is penalised for not swapping'],
    damagehit: ['{driver} has damage, {damage} points', '{driver} takes a hit'],
    damagelevel: ['{driver}, {level}! Pit {when}', '{driver} has {level}, come in {when} for {repair}'],
    damagecritical: ['{driver}, {level}! Come into the pits, your car is finished', '{driver}, the car is too damaged, box box'],
    damagelate: ['{driver}, come in for the repair now', '{driver} is late for the pits, {level}'],
    repairearly: ['{driver} left too early, the damage is not repaired', '{driver}, you left before the repair was done'],
    repaired: ['{driver} is repaired', '{driver}, damage repair complete'],
    damageout: ['{driver} is out with damage', '{driver} retires, the car is too damaged'],
    damagedq: ['{driver} is disqualified, the car is too damaged', 'Disqualified for damage: {driver}'],
    failure: ['{driver}, {failure}! Pit {when}', '{driver} has a problem: {failure}, come in {when} for {repair}'],
    failurecritical: ['{driver}, {failure}! Come into the pits, your car is finished', '{driver}, {failure}, box box'],
    failurewarn: ['{driver} sounds rough', 'Something is not right with the car of {driver}'],
    failurelate: ['{driver}, come in now, {failure}', '{driver} is late for the pits, {failure}'],
    failureearly: ['{driver} left too early, the {failure} is not fixed', '{driver}, you left before the stop was done'],
    failurerepaired: ['{driver}, failure repair complete', '{driver}, the {failure} is cleared'],
    failureout: ['{driver} is out, {failure}', '{driver} retires with {failure}'],
    failuredq: ['{driver} is disqualified, {failure}', 'Disqualified for {failure}: {driver}'],
    weathercloudy: ['It is getting cloudy, rain is on its way', 'Clouds are building up'],
    weatherwet: ['It is raining. The track is wet', 'The rain has started'],
    weatherclearing: ['The rain has stopped, the track is drying', 'The skies are clearing'],
    weatherdry: ['The track is dry again', 'Dry weather, the track is dry again'],
    weatherconditions: [
      'Track temperature {tracktemp}, air temperature {airtemp}, wind {windspeed} from the {winddir}',
      'Conditions: track {tracktemp}, air {airtemp}, wind {windspeed}, {winddir}'
    ],
    tyrechange: ['{driver} is on {tyre} tyres', '{driver} changes to {tyre} tyres'],
    wrongtyres: ['{driver} is on the wrong tyres', '{driver} stays out on {tyre} tyres'],
    tyrepenalty: ['Penalty for {driver}, wrong tyres', '{driver} is penalised for the tyres'],
    tyrelevel: ['{driver}, tyres at {percent} percent', '{driver} has {left} of tyre left'],
    tyreworn: ["{driver}'s tyres are gone, box box", '{driver} has no tyres left'],
    tyrenew: ['{driver}, fresh {tyre} tyres fitted', '{driver} has new {tyre} tyres'],
    tyrelast: ['{driver} is on the last set of {tyre}', 'Last {tyre} set for {driver}'],
    tyrequeued: ['{driver}, {tyre} tyres for the next stop', '{tyre} tyres are waiting for {driver}'],
    tyreearly: ['{driver} left too early, still on the old tyres', '{driver} is out on worn tyres'],
    penalty: ['Penalty for {driver}', '{driver} gets a penalty'],
    specialpenalty: ['{driver}, {penalty}', '{penalty} for {driver}'],
    penaltyserved: ['{driver} has served the {penalty}', '{penalty} served by {driver}'],
    penaltyforgiven: ['The {penalty} for {driver} is forgiven', '{driver} is let off the {penalty}'],
    penaltytime: ['{added} added to the time of {driver}', '{driver} gets a time penalty of {added}'],
    disqualified: ['{driver} is disqualified', 'Disqualified: {driver}'],
    yellowflag: ['Yellow flag, take care', 'Yellow flag'],
    yellowsoon: ['Yellow flag soon', 'Careful, a yellow flag is coming'],
    yellowtarget: ['Target lap time is {target}', 'Yellow flags, target lap time is {target}'],
    yellowfast: ['{driver}, too fast under yellow', '{driver}, slow down, the yellow flag is up'],
    redflag: ['Red flag, the race is stopped', 'Red flag'],
    greenflag: ['Green flag, racing again', 'Back to green'],
    nolap: ['No lap from {driver} for {seconds} seconds', 'Is {driver} stuck? Controller {controller}'],
    finished: ['The race is finished', 'Chequered flag'],
    podium: ['{driver} finishes {position}', 'In {position} place, {driver}'],
    winner: ['{driver} leads the provisional results', 'Provisional first place for {driver}'],
    tokenwarning: ['Car {carno}, your time is almost up', '{driver}, your time is almost up'],
    tokenout: ['Time is up on car {carno}', '{driver}, your time is up. Please stop driving'],
    tokenadded: ['{added} added to car {carno}', 'Car {carno} has {added} more'],
    tokenfree: ['Car {carno} is free', 'Car {carno} is free for the next driver'],
    resourceblocked: ['{driver}, {resourcejob} is waiting. Not enough {resource} for {resourceowner}.'],
    servicestart: ['{driver}, service stop started. {servicetotal}.'],
    servicecountdown: ['{driver}, {serviceremaining} remaining.'],
    serviceready: ['{driver}, you may leave the pits.'],
    serviceearly: ['{driver} was released before the stop timer finished.'],
    pitheld: ['{driver}, hold in the pits. {releasecondition}.'],
    pitclear: ['{driver}, the Safety Car pit exit hold has lifted.'],
    fuelrange: ['{driver}, about {fuellaps} laps of fuel remaining.'],
    fuelfinish: ['{driver}, about {fuellaps} laps of fuel for {lapsremaining} laps remaining.'],
    penaltyconsequence: ['{driver}, {pointsadded} penalty points added, {pointstotal} in total. {consequence}.'],
    penaltyupgrade: ['{driver}, your unserved pit penalty is now {requiredstop}.'],
    contactcard: ['Contact involving {driver}. The Race Director decides.'],
    repeatoffender: ['{driver}, too many deslots: {consequence}.'],
    drivethrough: ['{driver}, drive-through penalty. Serve it within {servelaps}.'],
    jumpstart: ['{driver} jumped the start: {consequence}.'],
    yellowpass: ['{driver} gained a place under yellow: {consequence}.'],
    safetyout: ['Safety Car deployed.'],
    safetyin: ['Safety Car in.'],
    scauto: ['Safety Car. Cars off the track.'],
    scinlap: ['Safety Car in this lap.'],
    scpass: ['{driver}, no overtaking under the Safety Car.'],
    redlap: ['{driver}, lap {lap} is excluded from best laps because of the red flag.'],
    restart: ['Prepare for the restart countdown.'],
    tyreunavailable: ['{driver}, {requestedtyre} tyres are unavailable.'],
    tyrefallback: ['{driver}, {tyre} tyres fitted instead of {requestedtyre}.'],
    mandatorydue: ['{driver}, {requirement}.'],
    mandatorymet: ['{driver}, mandatory stop requirements met.'],
    mandatorymissed: ['{driver}, mandatory stop requirements were not met. {consequence}.'],
    weatherdue: ['{driver}, change tyres within {deadline} laps.'],
    pushstate: ['{driver} is pushing.'],
    savestate: ['{driver} is saving.'],
    normalstate: ['{driver} is back to normal pace.'],
    systemchanged: ['{system} switched {enabled}.'],
    reinstated: ['{driver} is reinstated.'],
    lapinvalid: ['{driver}, lap {lap} is invalid.'],
    laprestored: ['{driver}, lap {lap} is valid again.'],
    resultsfinal: ['The results are now final.'],
    resultcorrected: ['The classification has changed during review.'],
    classleader: ['{driver} leads {classname}.'],
    classwinner: ['{driver} wins {classname}.'],
    finalwinner: ['The confirmed winner is {driver}.'],
    roundpoints: ['{driver}, {roundpoints} points this round. {championshippoints} championship points in total.'],
    champleader: ['{driver} leads the championship with {championshippoints} points.'],
    champwinner: ['{driver} wins the championship with {championshippoints} points.'],
    heatpoints: ['{driver}, {heatpoints} heat points.'],
    hardwarelost: ['{interface} connection lost. Timing is unavailable.'],
    hardwareback: ['{interface} connection restored.'],
    laptime: ['{driver}, lap {lap}, {time}.'],
    racesummary: ['{driver}, {lapscompleted} laps, in {position} place.'],
    weathersummary: ['Conditions: {weather}. Track {tracktemp}, air {airtemp}, wind {windspeed} from {winddir}.'],
    trackcall: ['{driver} calls for the marshal', 'Marshal call from controller {controller}'],
    ctrlbattery: ['{driver}, controller battery low'],
    ctrllost: ['{driver}, controller link lost'],
    ctrlback: ["{driver}'s controller is back"],
    carreset: ['{driver} lost power'],
    deslot: ['{driver} is off!'],
    ontrack: ['{driver} is back on track'],
    pitlanein: ['{driver} enters the pit lane'],
    pitlaneout: ['{driver} rejoins from the pit lane'],
    paceout: ['Pace car is out, hold your positions'],
    pacein: ['Pace car in, get ready to race'],
    falsestart: ['False start! The start is stopped', '{driver} jumped the start'],
    custart: ['The start is ready'],
    cufuellow: ['{driver} is low on fuel', '{driver}, fuel is getting low'],
    cufuelempty: ['{driver} is out of fuel', '{driver} has run dry'],
    curefuel: ['{driver} has refuelled'],
    lapmissed: ['{driver}, a missed lap was counted'],
    cuasleep: ['The Control Unit is asleep. Timing is paused'],
    dongleold: ['The oXigen dongle firmware is too old'],
    speedlimit: ['{driver}, speed limited to {limit} percent. {reason}'],
    speedfree: ['{driver}, full speed again'],
    lanelock: ['Lane changes locked'],
    laneunlock: ['Lane changes are free again'],
    ghostout: ['The ghost car is on track'],
    ghostin: ['The ghost car is in'],
    ghostbeaten: ['{driver} beat the ghost!']
  };
  const OLD_OFF = [
    'lastlapother',
    'lineup',
    'closing',
    'battle',
    'lapped',
    'firstlap',
    'nearrecord',
    'fuelhalf',
    'refuelled',
    'swapsoon',
    'damagehit',
    'penaltyserved',
    'penaltyforgiven',
    'penaltytime',
    'nolap',
    'tokenadded',
    'tokenfree',
    'resourceblocked',
    'servicestart',
    'servicecountdown',
    'serviceready',
    'serviceearly',
    'pitheld',
    'pitclear',
    'fuelrange',
    'fuelfinish',
    'penaltyconsequence',
    'penaltyupgrade',
    'contactcard',
    'repeatoffender',
    'drivethrough',
    'jumpstart',
    'yellowpass',
    'safetyout',
    'safetyin',
    'scauto',
    'scinlap',
    'scpass',
    'redlap',
    'restart',
    'tyreunavailable',
    'tyrefallback',
    'mandatorydue',
    'mandatorymet',
    'mandatorymissed',
    'weatherdue',
    'pushstate',
    'savestate',
    'normalstate',
    'systemchanged',
    'reinstated',
    'lapinvalid',
    'laprestored',
    'resultsfinal',
    'resultcorrected',
    'classleader',
    'classwinner',
    'finalwinner',
    'roundpoints',
    'champleader',
    'champwinner',
    'heatpoints',
    'hardwarelost',
    'hardwareback',
    'laptime',
    'racesummary',
    'weathersummary',
    'trackcall',
    'ontrack',
    'pitlanein',
    'pitlaneout',
    'curefuel',
    'lapmissed',
    'ghostout',
    'ghostin',
    'ghostbeaten'
  ];
  // The calls of 2.13.0 in a set that was saved before them: such a call is on when the call it belongs to is on in that set. true: it takes
  // the place of that call in a qualifying or a practice, so a sentence or recording of the user's own goes along
  const LIKE: Record<string, [string, boolean?]> = {
    startaborted: ['redflag'],
    paused: ['redflag'],
    resumed: ['greenflag'],
    timeup: ['lastlap'],
    swapshort: ['swaplate'],
    failurecleared: ['failurerepaired'],
    leftearly: ['specialpenalty'],
    callsolved: ['trackcall'],
    retired: ['disqualified'],
    adjusted: ['disqualified'],
    qualyend: ['finished', true],
    pole: ['winner', true],
    qualyplaces: ['podium', true],
    practiceend: ['finished', true],
    sectorbest: ['fastestlap'],
    sectorall: ['fastestlap'],
    sectorpb: ['personalbest'],
    welcome: ['prerace'],
    firstleader: ['newleader'],
    leadgap: ['newleader'],
    order: ['newleader'],
    unlapped: ['lapped'],
    carfinish: ['finished'],
    margin: ['winner'],
    heatoverall: ['nextheat'],
    breaktime: ['nextheat'],
    qualystart: ['prerace', true],
    practicestart: ['prerace', true],
    qualyfastest: ['fastestlap', true],
    qualyup: ['overtake', true],
    qualytime: ['timetogo', true],
    forecast: ['weatherwet'],
    tyrehot: ['tyreworn'],
    tyrecold: ['tyreworn'],
    swapopen: ['swapsoon'],
    rivalpassed: ['overtake'],
    rivalpasses: ['overtake'],
    trackfault: ['redflag'],
    trackfaultclear: ['greenflag'],
    stopall: ['redflag'],
    leaderfinish: ['lastlap'],
    joined: ['newleader'],
    sendin: ['specialpenalty'],
    allin: ['redflag'],
    liftedout: ['serviceearly'],
    kersfull: ['pushstate'],
    boost: ['pushstate'],
    boostlast: ['pushstate']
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
    startaborted: 'Start aborted',
    paused: 'Race paused',
    resumed: 'Race goes on after a pause',
    timeup: 'Time is up',
    swapshort: 'Drove too little',
    failurecleared: 'Failure cleared by race control',
    leftearly: 'Left before serving a penalty',
    callsolved: 'Track call solved',
    retired: 'Out of the race',
    adjusted: 'Result adjusted by race control',
    qualyend: 'Qualifying finished',
    pole: 'Fastest in qualifying',
    qualyplaces: 'Second and third in qualifying',
    practiceend: 'Practice finished',
    sectorbest: 'Fastest sector',
    sectorall: 'Fastest in every sector',
    sectorpb: 'Personal best sector',
    welcome: 'Welcome',
    firstleader: 'First leader',
    leadgap: 'Lead of the leader',
    order: 'Top three',
    unlapped: 'Back on the lead lap',
    carfinish: 'Driver finishes',
    margin: 'Winning margin',
    heatoverall: 'Leader over all heats',
    breaktime: 'Break almost over',
    qualystart: 'Before qualifying',
    practicestart: 'Before practice',
    qualyfastest: 'New fastest in qualifying',
    qualyup: 'Place gained in qualifying',
    qualytime: 'Qualifying time remaining',
    forecast: 'Rain forecast',
    tyrehot: 'Tyres too hot',
    tyrecold: 'Tyres too cold',
    swapopen: 'Driver swap allowed',
    rivalpassed: 'Virtual rival passed',
    rivalpasses: 'Passed by a virtual rival',
    prerace: 'Before the start',
    lightsout: 'Lights out',
    trackfault: 'Track power cut',
    trackfaultclear: 'Track power back',
    stopall: 'All cars stopped',
    leaderfinish: 'Leader finishes first',
    joined: 'Driver joins',
    sendin: 'Called into the pits',
    allin: 'All cars to the pits',
    liftedout: 'Lifted out of the pits',
    kersfull: 'KERS full',
    boost: 'Boost used',
    boostlast: 'Last boost used',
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
    consequence: ['Actual consequence of this decision', 'A stop of 10 seconds'],
    reason: ['Why the penalty was given, or why a lap does not count', 'going too fast under yellow'],
    sector: ['Number of the sector', 2],
    order: ['The first three of the race', 'Alex, Sam and Kim'],
    rival: ['Name of the virtual rival', 'Ghost'],
    forecast: ['How long until the rain comes', '3 laps'],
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
    definitions.forEach(([id, group, label, v, lines, isOn]) =>
      calls.push({ id, group, label, vars: v, lines, defaultOn: isOn, ...(LIKE[id] ? { added: true } : {}) })
    ); // (added: the calls of 2.13.0, the filter New of the audio editor)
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
      place: pos >= 0 ? pos + 1 : '', // (the position as a number, for the recorded voices)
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
  /** the laps a car has left to serve its drive-through, in words */
  const dueIn = (c: SF.Car) => {
    const p = (c.pending || []).find((q: SF.PendingPenalty) => q.kind === 'drivethrough' && Number.isInteger(q.dueLap));
    return raceSystemWords.laps(p ? Math.max(0, (p.dueLap as number) - c.laps.length) : 3);
  };
  const through = (c: SF.Car) => `a drive-through within ${dueIn(c)}`;
  function monitor(options: SF.AudioCallOptions = {}) {
    const cfg: Record<string, any> = { ...options, ...cleanSettings(options) }, // any: the options, with the numeric settings cleaned over them (each read by name)
      enabled = (id: string) => on(options, id) || (options.ambient || []).includes(id);
    let cursor: any = null, // any: an index into the race's events, or null before the first look (the race is any here, so a number | null loses its narrowing)
      phase: string | null = null,
      flag = '',
      timeUp: boolean | null = null,
      breakLeft = 0,
      rivalLaps = -1,
      hardware: SF.AudioHardware | null = null,
      oldSaid = false,
      scSaid = false,
      paceSaid = false,
      stopped = false,
      classification: string | null = null;
    if (!definitions.some(([id]) => enabled(id))) return () => {};
    const memory = new Map(),
      sectorsNow = sectorWatch(cfg, enabled);
    // (SlotForge Grid) what the device calls remember of each car: its battery warning of this stint, a lost controller, a deslot, the CU fuel
    const devices = new Map<
      SF.Car,
      { battery: boolean; lost: boolean; off: boolean; fuel: number | null; rise: boolean; called: number | null }
    >();
    const deviceOf = (c: SF.Car) => {
      let d = devices.get(c);
      if (!d) devices.set(c, (d = { battery: false, lost: false, off: false, fuel: null, rise: false, called: null }));
      return d;
    };
    return function (
      e: any, // any: the race (SF.RaceScreenEngine), which does not have systemOn, multiclass or its events' resource fields, and has pitHoldOf as unknown
      ctx: SF.AnnouncerContext,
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
      const was = phase;
      phase = ctx.phase;
      if (was === null && phase === 'ready') emit('welcome', {});
      if (was === 'countdown' && ['ready', 'between', 'paused'].includes(phase)) emit('startaborted', {});
      if (was === 'running' && phase === 'paused' && e.flag !== 'red' && ctx.hardware?.connected !== false && !stopped) {
        // (stopping every car pauses the race: that has its own call)
        const news = cursor == null ? [] : e.events.slice(cursor);
        if (!(news.some((x: SF.RaceEvent) => x.type === 'arc-stop-all') && enabled('stopall'))) emit('paused', {});
      }
      stopped = false;
      if (was === 'paused' && running && flag !== 'red') emit('resumed', {});
      flag = e.flag || '';
      if (running && e.timeUp && timeUp === false && e.status !== 'finished') emit('timeup', {});
      timeUp = !!e.timeUp;
      // between two heats: who leads over all heats, and how long the break still is
      const h = ctx.heat;
      if (phase === 'between' && h) {
        if (was !== 'between' && was !== 'countdown' && h.leader) emit('heatoverall', { ...h.leader });
        const left = h.breakLeft || 0;
        const hit = [30, 60].find(n => breakLeft > n && left <= n && left > 0);
        if (hit) emit('breaktime', { left: span(hit * 1000) });
        breakLeft = left;
      } else breakLeft = 0;
      if (ctx.hardware) {
        const hw = ctx.hardware;
        if (
          hardware &&
          hardware.id === hw.id &&
          hardware.connected !== hw.connected &&
          (live || phase === 'countdown' || was === 'countdown')
        ) {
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
          // (the button of the controller, and the call the race made of it: one press is one call)
          case 'oxigen-trackcall':
          case 'arc-trackcall':
          case 'call':
            if (d && (live || ctx.phase === 'countdown')) {
              const at = Number(x.t) || 0;
              if (d.called === null || Math.abs(at - d.called) > 2000) emit('trackcall', v());
              d.called = at;
            }
            return;
          case 'arc-track-fault':
            if (live || ctx.phase === 'countdown') emit('trackfault', {});
            return;
          case 'arc-track-fault-cleared':
            if (live || ctx.phase === 'countdown') emit('trackfaultclear', {});
            return;
          case 'cu-short':
            if (live || ctx.phase === 'countdown') emit(x.on ? 'trackfault' : 'trackfaultclear', {});
            return;
          case 'arc-stop-all':
            stopped = running && enabled('stopall'); // (the pause that follows is part of it)
            if (live || ctx.phase === 'countdown') emit('stopall', {});
            return;
          case 'oxigen-sendpit':
            if (c && live && x.on) emit('sendin', v());
            return;
          case 'oxigen-bringin':
            if (live && x.on) emit('allin', {});
            return;
          case 'oxigen-lifted':
            if (c && live) emit('liftedout', v());
            return;
          case 'kers-full':
            if (c && running) emit('kersfull', v());
            return;
          case 'oxigen-push':
            if (!c || !running) return;
            if (x.left === 0 && enabled('boostlast')) emit('boostlast', v());
            else emit('boost', v());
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
          case 'arc-missed-lap-added':
          case 'cu-missed-lap-added':
            if (c && live) emit('lapmissed', { ...v(), missedlaps: 1 });
            return;
          case 'oxigen-missed':
            if (c && live) emit('lapmissed', { ...v(), missedlaps: Math.max(1, (Number(x.step) || 2) - 1) });
            return;
          case 'oxigen-pit':
          case 'arc-pit':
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
            // (nor when the Safety Car call has just said it, and not under a red flag: the race is stopped)
            if (!live || x.why === 'save' || x.why === 'again') return;
            if (x.out) {
              paceSaid = e.flag !== 'red' && !(scSaid && enabled('safetyout'));
              if (paceSaid) emit('paceout', {});
            } else {
              if (paceSaid) emit('pacein', {});
              paceSaid = false;
            }
            if (!x.out) scSaid = false;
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
            if (!['review', 'finished'].includes(ctx.phase)) emit('falsestart', {});
            return;
          case 'cu-start-ready':
            // (not over the pre-race call: that is said for the same start)
            if (['countdown', 'ready', 'between'].includes(ctx.phase) && !ctx.calling) emit('custart', {});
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
          (/^(oxigen|cu|arc|ghost)-/.test(x.type) || ['carcontrol-limit', 'kers-full', 'call'].includes(x.type))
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
          // (a red flag and the finish also end the Safety Car: that is no "racing again"; one that comes out for cars off the track has its own call)
          const auto = x.out && enabled('scauto') && e.events.some((y: SF.RaceEvent) => y.type === 'scauto' && y.t === x.t);
          if (x.out ? !auto : !e.flag && e.status !== 'finished') emit(x.out ? 'safetyout' : 'safetyin', {});
          if (x.out) scSaid = true;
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
        if (x.type === 'chequered') {
          // (winner first: the others finish the lap they are on; not when nobody is left to finish)
          if (live && e.status !== 'finished') {
            const first = [...e.cars, ...(e.rivals || [])].find((q: SF.Car) => q.done && q.place === 1);
            emit('leaderfinish', first && e.cars.includes(first) ? who(first) : { driver: first?.driverName || '' });
          }
          continue;
        }
        if (!c) continue;
        const v = () => who(c);
        if (x.type === 'joined' && !x.ready && live) emit('joined', v());
        // (a push without charges left is no blocked work in the pits: the call of the last boost has said it)
        if (x.type === 'resourceblocked' && x.job !== 'push')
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
        if (
          x.type === 'retired' &&
          !e.events.some(
            (y: SF.RaceEvent) => y.car === x.car && y.t === x.t && ['outoffuel', 'damageout', 'failureout', 'disqualified'].includes(y.type)
          )
        )
          emit('retired', v()); // (the call of what put it out says it, when there is one)
        if (x.type === 'callend' && x.how !== 'red') emit('callsolved', v());
        if (x.type === 'adjusted') emit('adjusted', v());
        if (x.type === 'leftearly') emit('leftearly', { ...v(), penalty: String(x.name || 'penalty').toLowerCase() });
        if (x.type === 'failurecleared' && !x.out) emit('failurecleared', { ...v(), failure: x.name || '' });
        if (x.type === 'swapshort' && !x.quiet)
          emit('swapshort', { ...v(), ...(x.driverName ? { driver: x.driverName, name: x.driverName } : {}) });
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
                  : 'No penalty'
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
                  ? through(c)
                  : 'penalty points'
          });
        if (x.type === 'assigned' && x.automatic && x.kind === 'drivethrough') {
          // (a jump start and a repeat offender say it in their own call)
          const own = ({ jump: 'jumpstart', repeat: 'repeatoffender' } as Record<string, string>)[x.why];
          if (!own || !enabled(own)) emit('drivethrough', { ...v(), servelaps: dueIn(c) });
        }
        if (x.type === 'jumpstart')
          emit('jumpstart', {
            ...v(),
            consequence:
              x.rule === 'time'
                ? `${x.secs} seconds added`
                : x.rule === 'drive'
                  ? through(c)
                  : x.rule === 'points'
                    ? 'a penalty point'
                    : 'noted'
          });
        if (x.type === 'yellowpass' && !x.kept)
          emit('yellowpass', { ...v(), consequence: x.back ? 'give it back' : x.points ? raceSystemWords.points(x.points) : 'noted' });
        if (x.type === 'yellowpass' && x.kept)
          emit('yellowpass', { ...v(), consequence: `not given back, ${raceSystemWords.points(x.points)}` });
      }
      sectorsNow(e, ctx, emit, who);
      if (phase === 'running' && enabled('forecast') && e.weather) {
        const W = typeof module !== 'undefined' ? require!('./weather.js') : root.Wx,
          next = W.outlook(e, ctx.now ?? e.t0)?.next,
          laps = e.wxPlan?.unit === 'laps',
          key = 'rain:' + (e.wxStage || 0);
        if (next?.state === 'wet' && next.left > 0 && next.left <= (laps ? 3 : 120000) && !memory.get(key)) {
          memory.set(key, true);
          const n = Math.max(1, Math.round(next.left));
          emit('forecast', { forecast: laps ? `${n} lap${n === 1 ? '' : 's'}` : span(Math.max(1000, next.left)) });
        }
      }
      // the virtual rivals: who is in front of whom, looked at when somebody completes a lap
      if (
        running &&
        e.rivals?.length &&
        e.displayStandings &&
        ['race', 'timed'].includes(e.type) &&
        (enabled('rivalpassed') || enabled('rivalpasses'))
      ) {
        const laps = [...e.cars, ...e.rivals].reduce((n: number, c: SF.Car) => n + c.laps.length, 0);
        if (laps !== rivalLaps) {
          rivalLaps = laps;
          const order = e.displayStandings().map((r: SF.RaceStanding) => r.car);
          let said = false;
          e.cars.forEach((c: SF.Car, i: number) => {
            if (!c.laps.length || c.dq || c.retired || c.done) return;
            e.rivals.forEach((r: SF.Car, k: number) => {
              if (!r.laps.length || order.indexOf(r) < 0) return;
              const key = `rival:${i}:${k}`,
                ahead = order.indexOf(c) < order.indexOf(r),
                before = memory.get(key);
              memory.set(key, ahead);
              if (before === undefined || before === ahead || said) return;
              said = true;
              emit(ahead ? 'rivalpassed' : 'rivalpasses', { ...who(c), rival: r.driverName || 'virtual rival' });
            });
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
        // (only a change made in the review: the finish itself settles the last times and places)
        if (review && was === phase && classification !== null && key !== classification) emit('resultcorrected', {});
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
            done: !!c.done,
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
            if (!m.invalid.has(n) && !(c.redLaps || []).includes(n)) emit('lapinvalid', { ...v(), lap: n + 1 });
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
        if (c.done && !m.done && (live || review) && !c.retired && !c.dq && c.laps.length && ['race', 'timed'].includes(e.type))
          emit('carfinish', v());
        m.done = !!c.done;
        if (!running || c.done || c.retired || c.dq) return;
        if ((enabled('tyrehot') || enabled('tyrecold')) && e.temperatureOf && (!e.systemOn || e.systemOn('tyrewear'))) {
          const state = e.temperatureOf(i, ctx.now)?.state;
          if (state === 'hot' && m.temp !== 'hot') emit('tyrehot', v());
          if (state === 'cold' && !m.cold && c.laps.length) {
            m.cold = true;
            emit('tyrecold', v());
          }
          if (state === 'working') m.cold = false;
          m.temp = state;
        }
        if (enabled('swapopen') && e.endurance?.stintMin > 0 && e.enLook) {
          const l = e.enLook(i, ctx.now);
          if (l && m.swap === false && l.allowed && !l.due) emit('swapopen', v());
          m.swap = !!l?.allowed;
        }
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
  // why a penalty was given, in words that fit after "Penalty for Alex:" and after "a penalty for" (empty when the Race Director gave it)
  const REASONS: Record<string, string> = {
    tyres: 'the wrong tyres',
    swap: 'the driver swap',
    swaplate: 'a late driver swap',
    damagelate: 'a late repair',
    failurelate: 'a late repair',
    mandatory: 'a missed mandatory stop',
    damage: 'an unfinished repair',
    failure: 'an unfinished repair',
    'existing-penalty': 'leaving the pits too early',
    special: 'breaking the rules',
    // (SlotForge Grid) the penalty rules that read the device (penaltyrules.ts), and the Safety Car's
    deslots: 'leaving the slot too often',
    yellowpass: 'overtaking under yellow',
    scpass: 'overtaking behind the Safety Car',
    jump: 'a jump start'
  };
  // e: the penalty event; events: the race's events (the one that caused it was logged just before it, for the same car at the same moment)
  function reasonOf(e: SF.RaceEvent, events: SF.RaceEvent[]) {
    if (e.why) return REASONS[e.why as string] || String(e.why);
    const same = (type: string) => events.some(x => x.type === type && x.car === e.car && x.t === e.t);
    return same('yellowfast') ? 'going too fast under yellow' : same('outoffuel') ? 'running out of fuel' : '';
  }
  // Sector times (sectortimes.ts: the Check Lanes of a Carrera track, car.splits). A sector counts against the bests of the look before; the
  // calls start when everybody who is driving has done two laps, or every sector of the first laps would be one.
  function sectorWatch(cfg: Record<string, any>, enabled: (id: string) => boolean) {
    // any: the settings of the set, each read by name
    const wanted = ['sectorbest', 'sectorall', 'sectorpb'].some(enabled),
      seen = new Map<SF.Car, { laps: number; said: boolean[]; own: (number | null)[] }>();
    let all: (number | null)[] | null = null;
    return (
      e: any, // any: the race (SF.Race), whose cars have the sector times
      ctx: SF.AnnouncerContext,
      emit: (id: string, v: Record<string, unknown>) => void,
      who: (c: SF.Car) => ReturnType<typeof driverValues>
    ) => {
      if (!wanted || !e.cars.some((c: SF.Car) => c.splits && c.splits.n > 0)) return;
      const T = typeof module !== 'undefined' ? require!('./sectortimes.js') : root.SectorTimes,
        driving = e.cars.filter((c: SF.Car) => !c.retired && !c.dq && !c.done && c.laps.length),
        open = ctx.phase === 'running' && driving.length > 0 && driving.every((c: SF.Car) => c.laps.length >= 2),
        now: (number | null)[] = T.bestOfCars(e.cars),
        before = all;
      e.cars.forEach((c: SF.Car) => {
        const sp = c.splits;
        if (!sp || !sp.n) return;
        let m = seen.get(c);
        if (!m) seen.set(c, (m = { laps: sp.laps, said: sp.cur.map(x => x != null), own: sp.best.slice() }));
        const ended = (k: number, ms: number | null | undefined, quiet = false) => {
          if (ms == null || quiet || !open || !before) return;
          const words = () => ({ ...who(c), sector: k + 1, time: root.Announcer.speakTime(ms, cfg.spokenDecimals), _time: ms });
          if (before[k] != null && ms < before[k]! && ms <= now[k]! && enabled('sectorbest')) emit('sectorbest', words());
          else if (m!.own[k] != null && ms < m!.own[k]!) emit('sectorpb', words());
        };
        if (sp.laps > m.laps) {
          // the lap is over: its last sector (and the others, when the line was crossed before they were looked at)
          const last = sp.last || [],
            lap = c.laps.length - 1,
            valid = !c.bad?.[lap] && !c.invalid?.includes(lap) && !c.removed?.includes(lap),
            purple = open && !!before && valid && sp.n === 3 && last.every((x, k) => x != null && x <= now[k]!) && enabled('sectorall');
          last.forEach((x, k) => {
            if (!m!.said[k] && valid) ended(k, x, purple && k === sp.n - 1);
          });
          if (purple && c.laps[lap] !== undefined)
            emit('sectorall', { ...who(c), time: root.Announcer.speakTime(c.laps[lap], cfg.spokenDecimals), _time: c.laps[lap] });
          m.said = [];
          m.laps = sp.laps;
        }
        sp.cur.forEach((x, k) => {
          if (x == null || m!.said[k]) return;
          m!.said[k] = true;
          ended(k, x);
        });
        m.own = sp.best.slice();
      });
      all = now;
    };
  }
  // the pit penalty that the penalty points still ask of a car, in seconds
  const ladderStop = (c: SF.Car) => (c.pending || []).filter(p => p.ladderTier).reduce((n: number, p) => n + (p.seconds || 0), 0);
  const tyreName = (e: SF.Race, code: string) => {
    const W = typeof module !== 'undefined' ? require!('./weather.js') : root.Wx;
    return W.withTyres(e.cfg?.tyrewear?.tyres).tyreName(code);
  };
  function resultCalls(session: SF.Session & { multiclass?: SF.MultiClassProfile }, options: { spokenDecimals?: number } = {}) {
    const rivals = typeof module !== 'undefined' ? require!('./virtualrival.js') : root.VirtualRival;
    const rows = rivals ? rivals.savedStandings(session) : session.standings || [],
      winner = rows.find((r: SF.Standing) => r.pos === 1 && !r.dq && !r.retired),
      // (one race: a car has one number, which a recorded voice says; the rows of heats have none)
      carnoOf = (row: object) => {
        const { lane } = row as { lane?: number };
        return typeof lane === 'number' && Number.isInteger(lane) ? { carno: lane + 1 } : {};
      },
      out: SF.AudioCallOut[] = [{ call: 'resultsfinal', vars: {} }];
    if (session.multiclass?.announcements)
      (session.classStandings || [])
        .filter((r: any) => r.classPos === 1 && !r.dq && !r.retired && r.laps > 0) // any: a class standings row: its laps (Num or null) are compared with 0, which the types forbid
        .forEach((r: SF.ClassStanding) =>
          out.push({
            call: 'classwinner',
            vars: {
              driver: r.driverName || r.teamName,
              classname: r.className,
              classposition: 1,
              classpoints: r.classPoints ?? '',
              ...carnoOf(r)
            },
            facts: { driverId: r.driverId || '', place: 1 }
          })
        );
    // (a qualifying or a practice has no winner: who was fastest was said at the finish)
    if (winner && !['qualifying', 'practice'].includes(String(session.sessionType || '')))
      out.push({
        call: 'finalwinner',
        vars: {
          ...carnoOf(winner),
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
    VALUES,
    GLOBAL,
    DRIVER,
    variablesFor,
    inspect,
    category,
    title,
    TONES,
    LIKE,
    OLD_LINES,
    OLD_OFF,
    rank,
    extend,
    on,
    raceValues,
    driverValues,
    monitor,
    span,
    reasonOf,
    ladderStop,
    resultCalls,
    champCalls,
    raceSystemWords
  };
  root.AudioCalls = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var AudioCalls: typeof AudioCallsLib;
