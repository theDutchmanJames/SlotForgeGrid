// Works out WHAT to announce during a race. Pure: observe() is given the race now and returns the calls that just happened
// (new leader, fastest lap, flags...), each with the values its sentences can use ({driver}, {time}...). Nothing here plays sound.
const AnnouncerLib = (function (root: typeof globalThis) {
  const AC = typeof module !== 'undefined' ? require!('./audiocalls.js') : root.AudioCalls;
  const WxT = typeof module !== 'undefined' ? require!('./weather.js') : root.Wx; // the names of the tyres
  const EnT = typeof module !== 'undefined' ? require!('./endurance.js') : root.Endurance; // the Endurance Race (words for the swaps)
  // The calls of the first audio version. vars: the placeholders a line of that call can use. lines: the default sentences.
  const CALLS = [
    {
      id: 'prerace',
      group: 'Start',
      label: 'Before the start: said when Start is pressed (the start lights wait until it is finished)',
      vars: ['heat', 'heats', 'final', 'track'],
      lines: [
        'Drivers, get ready. The race is about to start.',
        'Cars on the grid, please. We are about to start.',
        'Final checks, drivers. The start lights are next.'
      ]
    },
    { id: 'countdown5', group: 'Start', label: 'Light 1 comes on: 5', vars: [], lines: ['5'] },
    { id: 'countdown4', group: 'Start', label: 'Light 2 comes on: 4', vars: [], lines: ['4'] },
    { id: 'countdown3', group: 'Start', label: 'Light 3 comes on: 3', vars: [], lines: ['3'] },
    { id: 'countdown2', group: 'Start', label: 'Light 4 comes on: 2', vars: [], lines: ['2'] },
    { id: 'countdown1', group: 'Start', label: 'Light 5 comes on: 1', vars: [], lines: ['1'] },
    {
      id: 'lightsout',
      group: 'Start',
      label: 'Lights out, the race starts',
      vars: ['heat', 'heats', 'final'],
      lines: ['Lights out, and away we go!', 'Go, go, go!', 'And we are racing!']
    },
    {
      id: 'newleader',
      group: 'Positions',
      label: 'A new leader',
      vars: ['driver', 'other'],
      lines: ['{driver} takes the lead!', 'New leader: {driver}!', '{driver} goes to the front!']
    },
    {
      id: 'overtake',
      group: 'Positions',
      label: 'A driver moves up a place',
      vars: ['driver', 'other', 'position'],
      lines: ['{driver} passes {other} for {position} place.', '{driver} is up to {position}.', '{driver} gets past {other}!']
    },
    // Race progress: how far the race is, and the heats. Said by the race itself, not about one driver.
    {
      id: 'lapstogo',
      group: 'Race progress',
      label: 'Laps to go in a race by laps (you choose how many)',
      vars: ['driver', 'left', 'laps'],
      lines: ['{left} to go, and {driver} leads.', '{left} to go.', '{driver} leads with {left} to go.']
    },
    {
      id: 'timetogo',
      group: 'Race progress',
      label: 'Minutes to go in a timed race or a qualifying (you choose how many)',
      vars: ['driver', 'left'],
      lines: ['{left} to go, and {driver} leads.', '{left} left on the clock.', '{driver} leads with {left} to go.']
    },
    {
      id: 'distance',
      group: 'Race progress',
      label: 'Race distance reached (you choose the distances)',
      vars: ['percent', 'driver', 'left', 'laps'],
      lines: ['{percent} percent done, and {driver} leads.', '{percent} percent of the race is behind us. {left} to go.']
    },
    {
      id: 'lastlap',
      group: 'Race progress',
      label: 'The leader starts the last lap',
      vars: ['driver', 'laps'],
      lines: ['Last lap! {driver} leads.', 'Final lap, and {driver} is in front!', 'One lap to go for {driver}!']
    },
    {
      id: 'lastlapother',
      group: 'Race progress',
      defaultOn: false,
      label: 'Another driver starts the last lap (not the leader)',
      vars: ['driver', 'laps'],
      lines: ['Last lap for {driver}.', '{driver} starts the final lap.']
    },
    {
      id: 'nextheat',
      group: 'Race progress',
      label: 'The next heat is ready (a heat-based race)',
      vars: ['heat', 'heats'],
      lines: ['Next up: heat {heat} of {heats}.', 'Drivers for heat {heat}, get ready.']
    },
    {
      id: 'nextfinal',
      group: 'Race progress',
      label: 'The next final is ready (a heat-based race with finals)',
      vars: ['final'],
      lines: ['Next up: final {final}.', 'Drivers for final {final}, get ready.']
    },
    {
      id: 'lineup',
      group: 'Race progress',
      label: 'The line-up of the next heat or final is read (said after the call that the next heat is ready)',
      vars: ['heat', 'heats', 'final', 'lineup'],
      lines: ['On the grid: {lineup}.', 'In the next race: {lineup}.']
    },
    {
      id: 'heatend',
      group: 'Race progress',
      label: 'A heat is finished (said instead of the finished call, except after the last heat)',
      vars: ['heat', 'heats'],
      lines: ['Heat {heat} of {heats} is finished.', 'That is the end of heat {heat}.', 'The flag is out for heat {heat}.']
    },
    {
      id: 'finalend',
      group: 'Race progress',
      label: 'A final is finished (said instead of the finished call, except after the last final)',
      vars: ['final'],
      lines: ['Final {final} is finished.', 'That is the end of final {final}.']
    },
    // Gaps and battles: worked out from the times of the laps, said when a lap is completed
    {
      id: 'closing',
      group: 'Gaps and battles',
      defaultOn: false,
      label: 'A driver closes in on the car in front (you choose how close)',
      vars: ['driver', 'other', 'gap', 'position'],
      lines: ['{driver} is closing in on {other}.', '{driver} is just {gap} behind {other}.', '{other}, watch out. {driver} is coming.']
    },
    {
      id: 'battle',
      group: 'Gaps and battles',
      label: 'A battle for a place: two drivers stay close for several laps',
      vars: ['driver', 'other', 'gap', 'position'],
      lines: [
        '{driver} and {other} are fighting for {position} place!',
        '{driver} is right behind {other}.',
        'What a fight between {driver} and {other}!'
      ]
    },
    {
      id: 'lapped',
      group: 'Gaps and battles',
      defaultOn: false,
      label: 'A driver is lapped by the leader',
      vars: ['driver', 'other', 'lapsdown'],
      lines: ['{driver} goes a lap down.', '{other} laps {driver}.']
    },
    {
      id: 'fastestlap',
      group: 'Laps and records',
      label: 'Fastest lap of the race',
      vars: ['driver', 'time', 'lap', 'improved', 'record'],
      lines: [
        'Fastest lap of the race! {driver}, {time}.',
        '{driver} sets the fastest lap: {time}.',
        '{time} for {driver}. That is the fastest so far!'
      ]
    },
    {
      id: 'trackrecord',
      group: 'Laps and records',
      label: 'New track record',
      vars: ['driver', 'time', 'lap', 'improved', 'record'],
      lines: ['New track record! {driver}, {time}!', '{driver} breaks the track record: {time}!']
    },
    {
      id: 'personalbest',
      group: 'Laps and records',
      label: 'Personal best',
      vars: ['driver', 'time', 'lap', 'improved', 'record'],
      lines: ['Personal best for {driver}: {time}.', '{driver} has never been faster here: {time}.', '{driver} improves to {time}.']
    },
    {
      id: 'firstlap',
      group: 'Laps and records',
      defaultOn: false,
      label: 'A driver completes the first lap',
      vars: ['driver', 'time', 'lap'],
      lines: ['First lap for {driver}: {time}.', '{driver} starts with a {time}.']
    },
    {
      id: 'nearrecord',
      group: 'Laps and records',
      defaultOn: false,
      label: 'A lap close to the track record (you choose how close)',
      vars: ['driver', 'time', 'lap', 'record', 'off'],
      lines: ['So close! {driver} is {off} off the track record.', '{driver} misses the record by just {off}.']
    },
    {
      id: 'pitin',
      group: 'Pit and fuel',
      label: 'A car stops in the pits',
      vars: ['driver'],
      lines: ['{driver} comes in.', '{driver} is in the pits.', 'Pit stop for {driver}.']
    },
    {
      id: 'pitout',
      group: 'Pit and fuel',
      label: 'A car leaves the pits',
      vars: ['driver', 'pit', 'fuel'],
      lines: ['{driver} is back on track.', '{driver} leaves the pits.', 'Back in the race: {driver}.']
    },
    {
      id: 'fuelhalf',
      group: 'Pit and fuel',
      defaultOn: false,
      label: 'A car has used half of its fuel',
      vars: ['driver', 'fuel'],
      lines: ['{driver} is at half a tank.', 'Half the fuel is gone for {driver}.']
    },
    {
      id: 'fuellow',
      group: 'Pit and fuel',
      label: 'A car is low on fuel',
      vars: ['driver', 'fuel'],
      lines: ['{driver}, you are low on fuel.', 'Fuel is getting low, {driver}.', '{driver}, think about your fuel.']
    },
    {
      id: 'outoffuel',
      group: 'Pit and fuel',
      label: 'A car is out of fuel',
      vars: ['driver'],
      lines: ['{driver} is out of fuel!', 'The tank is empty for {driver}.']
    },
    {
      id: 'refuelled',
      group: 'Pit and fuel',
      defaultOn: false,
      label: 'A car has refuelled (said when the pit stop is over)',
      vars: ['driver', 'refuelled', 'fuel', 'pit'],
      lines: ['{driver} takes on {refuelled} litres.', '{refuelled} litres of fuel for {driver}.']
    },
    {
      id: 'bopon',
      group: 'Balance of Power',
      label: 'Balance of Power is applied to a car (hindered or helped)',
      vars: ['driver', 'bop', 'effect'],
      lines: ['Balance of Power is on for {driver}.', '{driver} now races with Balance of Power.']
    },
    {
      id: 'bopoff',
      group: 'Balance of Power',
      label: 'Balance of Power is taken off a car',
      vars: ['driver'],
      lines: ['Balance of Power is off for {driver}.', '{driver} is back to normal power.']
    },
    {
      id: 'swapsoon',
      group: 'Endurance',
      label: 'A driver swap is coming up (said at the warning of the race setup)',
      vars: ['driver', 'nextdriver', 'swapin'],
      lines: ['{team}, driver swap coming up.', '{nextdriver}, get ready. You are next for {team}.']
    },
    {
      id: 'swapdue',
      group: 'Endurance',
      label: 'A team has to swap drivers (the swap is due)',
      vars: ['driver', 'nextdriver'],
      lines: ['Box, box, {team}! Time to change drivers.', '{team}, swap drivers now.', 'Driver swap for {team}. Box, box!']
    },
    {
      id: 'swapdone',
      group: 'Endurance',
      label: 'A swap is made: the driver who came in ({driver}) and the driver who took over ({nextdriver})',
      vars: ['driver', 'nextdriver'],
      lines: ['{nextdriver} takes over from {driver}.', '{nextdriver} is now driving for {team}.', '{driver} is out, {nextdriver} is in.']
    },
    {
      id: 'swaplate',
      group: 'Endurance',
      label: 'A team has not swapped within the grace time',
      vars: ['driver', 'nextdriver'],
      lines: ['{team}, you are late. Swap drivers now!', '{team} still has to swap. Come in now!']
    },
    {
      id: 'swappenalty',
      group: 'Endurance',
      label: 'A team gets penalty points for not swapping (said instead of the call above)',
      vars: ['driver', 'nextdriver', 'points'],
      lines: ['Penalty for {team}: the driver swap is too late.', '{team} gets a penalty for a late driver swap.']
    },
    {
      id: 'damagehit',
      group: 'Damage',
      defaultOn: false,
      label: 'A car gets damage points (a hit or a deslot)',
      vars: ['driver', 'damage', 'level'],
      lines: ['{driver} takes a hit!', 'Ouch! Damage for {driver}.']
    },
    {
      id: 'damagelevel',
      group: 'Damage',
      label: 'A car reaches a level of damage that asks for a repair in the pits',
      vars: ['driver', 'damage', 'level', 'repair', 'when'],
      lines: ['{driver}, {level}. Come in {when}.', '{level} for {driver}. Pit {when}.']
    },
    {
      id: 'damagecritical',
      group: 'Damage',
      label: 'A car reaches a level of damage that ends its race (the car is retired or disqualified when it stops in the pits)',
      vars: ['driver', 'damage', 'level', 'when'],
      lines: ['{driver}, {level}. Box, box!', '{driver}, the car is too badly damaged. Come in.']
    },
    {
      id: 'damagelate',
      group: 'Damage',
      label: 'A car is late for the pits with its damage (also when it gets penalty points for it)',
      vars: ['driver', 'damage', 'level', 'points'],
      lines: ['{driver}, you must come in for repairs now.', '{driver} is late for repairs. Box, box!']
    },
    {
      id: 'repairearly',
      group: 'Damage',
      label: 'A car leaves the pits before the repair is done (the damage stays)',
      vars: ['driver', 'damage', 'level', 'repair', 'points'],
      lines: ['{driver} left too early. The car is still damaged.', 'Too soon, {driver}! The repair was not finished.']
    },
    {
      id: 'repaired',
      group: 'Damage',
      label: 'A car is repaired (said when the repair is done)',
      vars: ['driver', 'level', 'repair'],
      lines: ['Repair finished for {driver}.', '{driver}, your car is repaired.']
    },
    {
      id: 'damageout',
      group: 'Damage',
      label: 'A car is retired because of its damage',
      vars: ['driver', 'damage', 'level'],
      lines: ['{driver} is out of the race. Too much damage.', 'The race is over for {driver}: too much damage.']
    },
    {
      id: 'damagedq',
      group: 'Damage',
      label: 'A car is disqualified because of its damage',
      vars: ['driver', 'damage', 'level'],
      lines: ['{driver} is disqualified: too much damage.', 'Disqualified because of damage: {driver}.']
    },
    {
      id: 'failure',
      group: 'Car Failures',
      label: 'A car gets a failure that asks for a stop in the pits (a random one, or one the Race Director gives)',
      vars: ['driver', 'failure', 'repair', 'when'],
      lines: ['{driver}, {failure}. Come in {when}.', 'Trouble for {driver}: {failure}. Pit {when}.']
    },
    {
      id: 'failurecritical',
      group: 'Car Failures',
      label: 'A car gets a failure that ends its race (the car is retired or disqualified when it stops in the pits)',
      vars: ['driver', 'failure', 'when'],
      lines: ['{driver}, {failure}. Box, box!', '{failure} for {driver}. This one ends the race.']
    },
    // (race systems rework FF7) one lap before a failure strikes: the warning
    {
      id: 'failurewarn',
      group: 'Car Failures',
      label: 'A car will have a failure next lap: the warning (it loses a little speed now)',
      vars: ['driver', 'failure'],
      lines: ['{driver}, something is wrong with your car.', '{driver}, your car sounds rough.']
    },
    {
      id: 'failurelate',
      group: 'Car Failures',
      label: 'A car is late for the pits with its failure (also when it gets penalty points for it)',
      vars: ['driver', 'failure', 'points'],
      lines: ['{driver}, you must come in now: {failure}.', '{driver} is late for the pits: {failure}.']
    },
    {
      id: 'failureearly',
      group: 'Car Failures',
      label: 'A car leaves the pits before the failure is cleared (the failure stays)',
      vars: ['driver', 'failure', 'points'],
      lines: ['{driver} left too early: {failure}, not fixed.', 'Too soon, {driver}! The problem is not fixed.']
    },
    {
      id: 'failurerepaired',
      group: 'Car Failures',
      label: 'A failure is cleared (said when the stop is done)',
      vars: ['driver', 'failure', 'repair'],
      lines: ['{driver}, your car is fixed.', 'Problem solved for {driver}.']
    },
    {
      id: 'failureout',
      group: 'Car Failures',
      label: 'A car is retired because of a failure',
      vars: ['driver', 'failure'],
      lines: ['{driver} is out of the race: {failure}.', 'The race is over for {driver}: {failure}.']
    },
    {
      id: 'failuredq',
      group: 'Car Failures',
      label: 'A car is disqualified because of a failure',
      vars: ['driver', 'failure'],
      lines: ['{driver} is disqualified: {failure}.', 'Disqualified: {driver}, {failure}.']
    },
    {
      id: 'weathercloudy',
      group: 'Weather',
      label: 'The sky clouds over (the weather becomes Cloudy: rain is coming)',
      vars: ['weather', 'tracktemp', 'airtemp', 'windspeed', 'winddir'],
      lines: ['Clouds are coming in.', 'It is getting dark up there. Rain may follow.']
    },
    {
      id: 'weatherwet',
      group: 'Weather',
      label: 'It starts to rain (the weather becomes Wet)',
      vars: ['weather', 'tracktemp', 'airtemp', 'windspeed', 'winddir'],
      lines: ['Rain! The track is wet.', 'It is raining. Time for wet tyres?']
    },
    {
      id: 'weatherclearing',
      group: 'Weather',
      label: 'The rain has stopped and the track is drying (Clearing)',
      vars: ['weather', 'tracktemp', 'airtemp', 'windspeed', 'winddir'],
      lines: ['The rain has stopped. The track is drying.', 'It is clearing up, and the track is drying.']
    },
    {
      id: 'weatherdry',
      group: 'Weather',
      label: 'The track is dry again',
      vars: ['weather', 'tracktemp', 'airtemp', 'windspeed', 'winddir'],
      lines: ['The track is dry again.', 'Dry track. Time for dry tyres?']
    },
    {
      id: 'weatherconditions',
      group: 'Weather',
      label: 'The conditions on the track (said at lights out, and after every change of the weather)',
      vars: ['weather', 'tracktemp', 'airtemp', 'windspeed', 'winddir'],
      lines: ['Track {tracktemp}, air {airtemp}, wind {windspeed}.', 'The track is {tracktemp}, the air {airtemp}.']
    },
    {
      id: 'tyrechange',
      group: 'Weather',
      label: 'A car has new tyres (said when the pit stop starts)',
      vars: ['driver', 'tyre', 'weather'],
      lines: ['{driver} goes to {tyre} tyres.', '{tyre} tyres for {driver}.']
    },
    {
      id: 'wrongtyres',
      group: 'Weather',
      label: 'A car did not change tyres in time (when there are no penalty points for it)',
      vars: ['driver', 'tyre', 'weather'],
      lines: ['{driver}, you are on the wrong tyres.', '{driver} stays out on {tyre} tyres.']
    },
    {
      id: 'tyrepenalty',
      group: 'Weather',
      label: 'A car gets penalty points for the wrong tyres (said instead of the penalty call)',
      vars: ['driver', 'points', 'tyre', 'weather'],
      lines: ['Penalty for {driver}: wrong tyres.', '{driver} gets a penalty for the wrong tyres.']
    },
    // Tyre wear (1.42.0): said for a race with a Tyre Wear System (the levels of the first call are set in the system)
    {
      id: 'tyrelevel',
      group: 'Tyre wear',
      label: "A car's tyres reach a wear level (the levels are set in the Tyre Wear System: 50, 25 and 10% to begin with)",
      vars: ['driver', 'tyre', 'percent', 'left'],
      lines: ['{driver}, tyres at {percent} percent.', '{percent} percent of the tyres left, {driver}.']
    },
    {
      id: 'tyreworn',
      group: 'Tyre wear',
      label: "A car's tyres are worn out (0% life left)",
      vars: ['driver', 'tyre'],
      lines: ['{driver}, your tyres are gone. Box, box!', 'No tyres left, {driver}. Come in!']
    },
    {
      id: 'tyrenew',
      group: 'Tyre wear',
      label: 'A car has new tyres (said when the tyre change is done)',
      vars: ['driver', 'tyre', 'sets'],
      lines: ['New {tyre} tyres for {driver}.', '{driver} is on fresh {tyre} tyres.']
    },
    {
      id: 'tyrelast',
      group: 'Tyre wear',
      label: 'A car fits the last set of a tyre',
      vars: ['driver', 'tyre'],
      lines: ['Last set of {tyre} tyres for {driver}.', '{driver} has no more {tyre} tyres after these.']
    },
    {
      id: 'tyrequeued',
      group: 'Tyre wear',
      defaultOn: false,
      label: 'The Race Director queued a tyre for the next pit stop',
      vars: ['driver', 'tyre'],
      lines: ['{tyre} tyres are ready for {driver}.', 'Next stop for {driver}: {tyre} tyres.']
    },
    {
      id: 'tyreearly',
      group: 'Tyre wear',
      label: 'A car left the pits before the tyre change was done',
      vars: ['driver', 'tyre', 'percent'],
      lines: ['{driver} left too early, still on the old tyres.', 'Too soon, {driver}! The tyres were not changed.']
    },
    {
      id: 'penalty',
      group: 'Penalties',
      label: 'Penalty points given',
      vars: ['driver', 'points'],
      lines: ['Penalty for {driver}: {reason}.', '{driver} gets a penalty for {reason}.']
    },
    {
      id: 'specialpenalty',
      group: 'Penalties',
      label: 'A special penalty (drivethrough, stop and go...)',
      vars: ['driver', 'penalty'],
      lines: ['Penalty for {driver}: {penalty}.', '{driver}, you have a penalty: {penalty}.']
    },
    {
      id: 'penaltyserved',
      group: 'Penalties',
      label: 'A special penalty has been served',
      vars: ['driver', 'penalty'],
      lines: ['Penalty served, {driver}.', '{driver} has served the {penalty}.']
    },
    {
      id: 'penaltyforgiven',
      group: 'Penalties',
      label: 'A special penalty is forgiven (by the Race Director, also in the review after the race)',
      vars: ['driver', 'penalty'],
      lines: ['The penalty for {driver} is cancelled.', 'No penalty after all for {driver}.']
    },
    {
      id: 'penaltytime',
      group: 'Penalties',
      label: 'Time is added to a driver (by the Race Director, also in the review after the race)',
      vars: ['driver', 'added'],
      lines: ['{added} added for {driver}.', 'Time penalty for {driver}: {added}.']
    },
    {
      id: 'disqualified',
      group: 'Penalties',
      label: 'A driver is disqualified',
      vars: ['driver'],
      lines: ['{driver} is disqualified.', 'Disqualified: {driver}.']
    },
    { id: 'yellowflag', group: 'Flags', label: 'Yellow flag', vars: [], lines: ['Yellow flag! Slow down.', 'Yellow, yellow. Be careful.'] },
    {
      id: 'yellowsoon',
      group: 'Flags',
      label: 'A random yellow flag is about to come (the warning set in the Safety car system, Random flags)',
      vars: [],
      lines: ['Careful, a yellow flag is coming.', 'Get ready for a yellow flag.']
    },
    {
      id: 'yellowtarget',
      group: 'Flags',
      label: 'The yellow flag target lap time (said after the yellow flag call, when the race has a target)',
      vars: ['target'],
      lines: ['Target lap time: {target}.', 'Stay above {target} a lap.']
    },
    {
      id: 'yellowfast',
      group: 'Flags',
      label: 'A driver is faster than the yellow flag target (a full lap under yellow)',
      vars: ['driver', 'time', 'lap', 'target'],
      lines: ['{driver}, too fast! It is yellow.', 'Slow down, {driver}. Yellow flag.']
    },
    {
      id: 'redflag',
      group: 'Flags',
      label: 'Red flag',
      vars: [],
      lines: ['Red flag! The race is stopped.', 'Red, red, red! Stop your cars.']
    },
    {
      id: 'greenflag',
      group: 'Flags',
      label: 'Green flag (the yellow or red flag is over)',
      vars: [],
      lines: ['Green flag! Racing again.', 'Green, green, green!']
    },
    {
      id: 'nolap',
      group: 'Safety',
      defaultOn: false,
      label: 'A car has not completed a lap for a while (you choose how long)',
      vars: ['driver', 'controller', 'seconds'],
      lines: ['Is {driver} stuck? Check car {carno}.', 'No lap from {driver} for {seconds} seconds.']
    },
    {
      id: 'finished',
      group: 'Finish',
      label: 'The race is finished',
      vars: ['heat', 'heats', 'final'],
      lines: ['Chequered flag! The race is finished.', 'That is the finish!', 'The flag is out. The race is over.']
    },
    {
      id: 'podium',
      group: 'Finish',
      label: 'Second and third place',
      vars: ['driver', 'position', 'laps'],
      lines: ['In {position} place: {driver}.', '{driver} comes {position}.']
    },
    {
      id: 'winner',
      group: 'Finish',
      label: 'The winner',
      vars: ['driver', 'name', 'nickname', 'callsign', 'laps'],
      lines: ['{driver} is first, but wait for the final results.', '{driver} is provisionally first!']
    },
    {
      id: 'tokenwarning',
      group: 'Time tokens',
      label: "A car's paid time is almost up (a Time Token Session)",
      vars: ['driver', 'carno', 'seconds'],
      lines: ['Car {carno}, your time is almost up.', '{driver}, your time is almost up.']
    },
    {
      id: 'tokenout',
      group: 'Time tokens',
      label: "A car's paid time is up (a Time Token Session)",
      vars: ['driver', 'carno'],
      lines: ['Car {carno}, your time is up. Please stop.', '{driver}, your time is up. Please stop.']
    },
    {
      id: 'tokenadded',
      group: 'Time tokens',
      label: 'Time is added to a car (a Time Token Session)',
      vars: ['driver', 'carno', 'added', 'seconds'],
      lines: ['{added} added for car {carno}.', 'Car {carno} gets {added} more.']
    },
    {
      id: 'tokenfree',
      group: 'Time tokens',
      defaultOn: false,
      label: 'A car is freed (a Time Token Session)',
      vars: ['driver', 'carno'],
      lines: ['Car {carno} is free.', 'Who is next? Car {carno} is free.']
    }
  ];
  // Ambient Race Sounds (1.48.0): sounds the user brings, played on a channel of their own at the same time as the spoken calls (sound.js). They are not calls: they say nothing, have no sentences,
  // and are silent until a sound file is added. Each one starts when one of the events below happens (on: the id of a call that is about to be said, or an event with no call of its own: lapdone),
  // and can be cut short by another (stop). vars: ['driver'] means the event is about one car, so the sound can have the conditions "only for this driver", "top N" and "gap under".
  // opts: what the sound can be set to besides its volume and its delay: who (which cars: all, the leader, cars that are close to another), cut (stop it when the stop event comes).
  // cool: the sound is the kind that comes often, so it can have "not again within".
  // loop: the sound plays again and again from its start moment (on) until its stop moment (stop), with a fade in and a fade out (opts: fade). A moment can be a call (see CALLS), lapdone, or the state the weather
  // is said to be in: weatherconditions:dry, :cloudy, :wet or :clearing.
  // tokens: the sound is for a Time Token Session, which has no positions or gaps (so the Only if box has no "top" and no "gap").
  const AMBIENT_GROUP = 'Ambient Race Sounds';
  const AMBIENT = [
    {
      id: 'ambpass',
      section: 'On the track',
      label: 'A car crosses the line (a lap is set)',
      on: ['lapdone'],
      vars: ['driver'],
      opts: ['who'],
      cool: true
    },
    { id: 'ambpitin', section: 'Pit lane', label: 'A car stops in the pits (braking, tyre squeal)', on: ['pitin'], vars: ['driver'] },
    {
      id: 'ambpitwork',
      section: 'Pit lane',
      label: 'The pit crew at work (wheel guns, fuel, tools)',
      on: ['pitin'],
      stop: ['pitout'],
      vars: ['driver'],
      opts: ['cut']
    },
    { id: 'ambpitout', section: 'Pit lane', label: 'A car leaves the pits (pulls away)', on: ['pitout'], vars: ['driver'] },
    {
      id: 'ambrefuel',
      section: 'Pit lane',
      label: 'A car has been refuelled, as the stop ends (the pump stops, the fuel cap)',
      on: ['refuelled', 'curefuel'],
      vars: ['driver']
    },
    {
      id: 'ambtyres',
      section: 'Pit lane',
      label: 'New tyres have been fitted, during a stop (the last wheel nut)',
      on: ['tyrenew', 'tyrechange'],
      vars: ['driver']
    },
    {
      id: 'ambservice',
      section: 'Pit lane',
      label: 'Service Stop ready to leave (departure tone)',
      on: ['serviceready'],
      vars: ['driver']
    },
    {
      id: 'ambrepair',
      section: 'Pit lane',
      label: 'A repair is done (a tool put down)',
      on: ['repaired', 'failurerepaired'],
      vars: ['driver']
    },
    {
      id: 'ambprerace',
      section: 'The start',
      label: 'Start is pressed, before the lights (engines revving, the crowd)',
      on: ['prerace'],
      vars: []
    },
    {
      id: 'ambbeep',
      section: 'The start',
      label: 'A start light comes on (a beep)',
      on: ['countdown5', 'countdown4', 'countdown3', 'countdown2', 'countdown1'],
      vars: []
    },
    { id: 'amblightsout', section: 'The start', label: 'Lights out, the race starts (engines roar)', on: ['lightsout'], vars: [] },
    { id: 'ambyellow', section: 'Flags', label: 'Yellow flag (a caution horn)', on: ['yellowflag'], vars: [] },
    { id: 'ambred', section: 'Flags', label: 'Red flag (a siren)', on: ['redflag'], vars: [] },
    { id: 'ambgreen', section: 'Flags', label: 'Green flag (a short horn)', on: ['greenflag'], vars: [] },
    { id: 'ambpace', section: 'Flags', label: 'The pace car goes out (its siren; Carrera)', on: ['paceout'], vars: [] },
    { id: 'amblastlap', section: 'Race moments', label: 'The leader starts the last lap (the bell)', on: ['lastlap'], vars: ['driver'] },
    {
      id: 'ambfinish',
      section: 'Race moments',
      label: 'The race, a heat or a final is finished (the finish horn, the crowd)',
      on: ['finished', 'heatend', 'finalend'],
      vars: []
    },
    { id: 'ambwinner', section: 'Race moments', label: 'The winner (a fanfare)', on: ['winner'], vars: ['driver'] },
    { id: 'ambpodium', section: 'Race moments', label: 'The second and third place (applause)', on: ['podium'], vars: ['driver'] },
    {
      id: 'ambconfirmed',
      section: 'Race moments',
      label: 'Confirmed winner after results are saved (podium sting)',
      on: ['finalwinner'],
      vars: ['driver']
    },
    {
      id: 'ambnextheat',
      section: 'Race moments',
      label: 'The next heat or final is about to start (the heat horn)',
      on: ['nextheat', 'nextfinal'],
      vars: []
    },
    { id: 'ambleader', section: 'The crowd', label: 'A new leader (the crowd roars)', on: ['newleader'], vars: ['driver'], cool: true },
    {
      id: 'ambfastest',
      section: 'The crowd',
      label: 'Fastest lap of the race, or a new track record (applause)',
      on: ['fastestlap', 'trackrecord'],
      vars: ['driver'],
      cool: true
    },
    {
      id: 'ambovertake',
      section: 'The crowd',
      label: 'A driver moves up a place (the crowd says ooh)',
      on: ['overtake'],
      vars: ['driver'],
      cool: true
    },
    {
      id: 'ambdamagehit',
      section: 'Trouble',
      label: 'A car takes a hit (a crash, a crunch)',
      on: ['damagehit'],
      vars: ['driver'],
      cool: true
    },
    {
      id: 'ambdeslot',
      section: 'Trouble',
      label: 'A car leaves the slot (a skid and a clatter; oXigen)',
      on: ['deslot'],
      vars: ['driver'],
      cool: true
    },
    {
      id: 'ambdamagecrit',
      section: 'Trouble',
      label: 'A car is in critical trouble (an alarm)',
      on: ['damagecritical', 'failurecritical'],
      vars: ['driver']
    },
    {
      id: 'ambfailure',
      section: 'Trouble',
      label: 'A car has a failure (a bang, a hiss)',
      on: ['failure', 'failurecritical'],
      vars: ['driver']
    },
    { id: 'ambfuellow', section: 'Trouble', label: 'Fuel is running low (a warning beep)', on: ['fuellow', 'cufuellow'], vars: ['driver'] },
    {
      id: 'ambnofuel',
      section: 'Trouble',
      label: 'A car runs out of fuel (the engine splutters and dies)',
      on: ['outoffuel', 'cufuelempty'],
      vars: ['driver']
    },
    {
      id: 'ambpenalty',
      section: 'Trouble',
      label: 'A penalty is given (a short buzzer)',
      on: ['penalty', 'specialpenalty'],
      vars: ['driver'],
      cool: true
    },
    {
      id: 'ambout',
      section: 'Trouble',
      label: 'A car is out of the race: retired or disqualified (a long horn)',
      on: ['damageout', 'failureout', 'damagedq', 'failuredq', 'disqualified'],
      vars: ['driver']
    },
    {
      id: 'ambswapdue',
      section: 'Driver swaps and time tokens',
      label: 'A driver swap is due (a bell)',
      on: ['swapdue'],
      vars: ['driver']
    },
    {
      id: 'ambswapdone',
      section: 'Driver swaps and time tokens',
      label: 'A driver swap is done (a short horn)',
      on: ['swapdone'],
      vars: ['driver']
    },
    {
      id: 'ambtokenwarn',
      section: 'Driver swaps and time tokens',
      label: 'The time of a car is almost up (a buzzer)',
      on: ['tokenwarning'],
      vars: ['driver', 'carno'],
      tokens: true
    },
    {
      id: 'ambtokenout',
      section: 'Driver swaps and time tokens',
      label: 'The time of a car is up (a long buzzer)',
      on: ['tokenout'],
      vars: ['driver', 'carno'],
      tokens: true
    },
    {
      id: 'ambparaddock',
      section: 'Background sounds',
      label:
        'The paddock, before the start and between heats: from the pre-race call, or the end of a heat, until the lights go out (a murmuring crowd)',
      on: ['prerace', 'heatend', 'finalend'],
      stop: ['lightsout'],
      vars: [],
      loop: true,
      opts: ['fade']
    },
    {
      id: 'ambcrowd',
      section: 'Background sounds',
      label: 'The crowd during the race: from lights out until the race, heat or final is finished (a murmuring crowd)',
      on: ['lightsout'],
      stop: ['finished', 'heatend', 'finalend'],
      vars: [],
      loop: true,
      opts: ['fade']
    },
    { id: 'ambthunder', section: 'Weather', label: 'The rain starts (a clap of thunder)', on: ['weatherwet'], vars: [] },
    {
      id: 'ambrain',
      section: 'Weather',
      label: 'Rain, for as long as it is wet (needs a Weather System)',
      on: ['weatherconditions:wet'],
      stop: ['weatherconditions:cloudy', 'weatherconditions:clearing', 'weatherconditions:dry', 'finished', 'heatend', 'finalend'],
      vars: [],
      loop: true,
      opts: ['fade']
    },
    {
      id: 'ambdry',
      section: 'Weather',
      label: 'Dry weather, for as long as it is dry (birds, a light breeze; needs a Weather System)',
      on: ['weatherconditions:dry'],
      stop: ['weatherconditions:cloudy', 'weatherconditions:wet', 'weatherconditions:clearing', 'finished', 'heatend', 'finalend'],
      vars: [],
      loop: true,
      opts: ['fade']
    }
  ];
  // the values a placeholder can have, in the order they are shown to the user
  const VARS = {
    driver: 'The driver, as the set says (name, nickname or callsign)',
    name: "The driver's name",
    nickname: "The driver's nickname",
    callsign: "The driver's callsign",
    team: 'The name of the team of the car (empty when the car races without a team)',
    other: 'The other driver involved (the one who was passed, or the leader before)',
    time: 'The lap time, as spoken',
    position: 'The position, as a word',
    lap: 'The lap number the time was set in',
    laps: 'The number of laps of the race (the laps driven so far when there is no lap limit)',
    percent: 'The race distance reached, in percent (in the tyre wear calls: the life the tyres have left, in percent)',
    left: 'What is left of the race: laps or minutes (in the tyre wear call: what is left of the tyres, as laps (14 laps) or as distance (205 metres) in a Distance Race)',
    controller: 'The number of the controller that drives the car (its oXigen controller ID or Carrera car address)',
    carno: 'The number of the car, as the screens show it (Car 3)',
    lane: 'The old name of {controller}, kept so that sentences written before still work',
    seconds: 'The seconds of paid time that are left (in the time-added call: the seconds that were added; in the no-lap call: how long)',
    fuel: 'Litres of fuel left (empty when the race has no fuel)',
    points: "The driver's penalty points (in the penalty call: the points just given)",
    penalty: 'The name of the special penalty',
    gap: 'The gap to the car in front, as spoken (0.8 seconds)',
    lapsdown: 'How many laps a lapped driver is behind (1 lap)',
    heat: 'The number of the heat (empty when it is not a heat-based race, and in a final)',
    heats: 'The number of heats of the race (empty in a final)',
    final: 'The letter of the final, A or B (empty when it is not a final)',
    lineup:
      'The drivers of the next heat or final with their controllers (Alex on controller 1, Sam on controller 2 and Kim on controller 3)',
    nextdriver:
      'The driver who steps in at the next swap, as the set says (name, nickname or callsign; in the swap call: the driver who took over, and the driver is then the one who came in)',
    swapin: 'How long before the swap the warning is said, as spoken (1 minute, 2 laps)',
    car: "The driver's slot car",
    best: "The driver's best lap of this race, as spoken",
    track: 'The name of the track',
    target: 'The yellow flag target lap time, as spoken (7.5 seconds)',
    gapahead: 'The gap to the car in front right now, as spoken (empty for the leader)',
    record: 'The track record, as spoken (empty when the track has none; in the track record call: the old record)',
    improved: 'How much better the lap was than the best before it (0.12 seconds)',
    off: 'How far a lap was from the track record (0.04 seconds)',
    pit: 'How long the pit stop took, as spoken (7.4 seconds)',
    refuelled: 'Litres of fuel put in during the pit stop',
    added: 'The time that was added, as spoken (5 minutes, 30 seconds)',
    bop: 'The Balance of Power percentage the car got, as a number (20)',
    effect: 'What Balance of Power does to the car: hindered or helped',
    tyre: 'The tyres of the car, as a word (Wet, Soft, Intermediate...)',
    sets: 'How many sets of that tyre the car has left (empty when the race has no limit on the sets)',
    weather: 'The weather now: dry, cloudy, wet or clearing',
    failure: 'The name of the failure of the car (Slow Puncture, Brakes not working...)',
    damage: 'The damage points the car has now',
    level: 'The name of the damage level of the car (Light damage, Heavy damage...)',
    repair: 'How long the repair takes, as spoken (10 seconds; empty when the level has no time)',
    when: 'How soon the driver should pit: whenever you can, or as fast as you can',
    tracktemp: 'The track temperature in the weather, as spoken (24 degrees)',
    airtemp: 'The air temperature, as spoken (20 degrees)',
    windspeed: 'The wind speed, as spoken (16 kilometres per hour)',
    winddir: 'Where the wind comes from, as spoken (south west)'
  };
  const SAMPLE = {
    nextdriver: 'Sam',
    swapin: '1 minute',
    target: '15 seconds',
    team: 'Red Racers',
    driver: 'Alex',
    name: 'Alex',
    nickname: 'Speedy',
    callsign: 'ALX',
    other: 'Sam',
    time: '5.12',
    position: 'second',
    percent: '50',
    left: '5 laps',
    fuel: '12',
    controller: '2',
    carno: '2',
    lane: '2',
    seconds: '60',
    points: '2',
    penalty: 'drivethrough',
    lap: '4',
    laps: '10',
    gap: '0.8 seconds',
    lapsdown: '1 lap',
    heat: '2',
    heats: '3',
    final: 'A',
    lineup: 'Alex on controller 1, Sam on controller 2 and Kim on controller 3',
    car: 'Porsche 956',
    best: '5.10',
    track: 'Living room',
    gapahead: '0.8 seconds',
    record: '5.01',
    improved: '0.12 seconds',
    off: '0.04 seconds',
    pit: '7.4 seconds',
    refuelled: '8',
    added: '5 minutes',
    bop: '20',
    effect: 'hindered',
    tyre: 'Wet',
    sets: '1',
    weather: 'wet',
    failure: 'Slow Puncture',
    damage: '6',
    level: 'Medium damage',
    repair: '15 seconds',
    when: 'whenever you can',
    tracktemp: '17 degrees',
    airtemp: '15 degrees',
    windspeed: '22 kilometres per hour',
    winddir: 'west'
  };
  AC.extend(CALLS, VARS, SAMPLE);
  const condVars = (eng: SF.Race, state: string) =>
    eng.weather ? WxT.condSpeech(WxT.conditionsFor(eng.weather, state || 'dry', null, '')) : {}; // the conditions of a weather state of this race, as spoken
  const WEATHER_CALL: Record<string, string> = {
    cloudy: 'weathercloudy',
    wet: 'weatherwet',
    clearing: 'weatherclearing',
    dry: 'weatherdry'
  }; // the call for each state the weather becomes
  const ORD = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
  const ordinal = (n: number) => ORD[n] || n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  // a lap time as it is spoken: 5.12 (two decimals), or 1 minute 5.12
  function speakTime(ms: number, decimals = 2) {
    if (!Number.isFinite(ms)) return '';
    if (Number(decimals) === 3) {
      const n = Math.round(ms),
        m = Math.floor(n / 60000),
        rest = ((n % 60000) / 1000).toFixed(3);
      return m ? `${m} minute${m === 1 ? '' : 's'} ${rest}` : rest;
    }
    const cs = Math.round(ms / 10);
    if (cs < 6000) return (cs / 100).toFixed(2); // (hundredths first: 59.999 is 1 minute, not "60.00")
    const m = Math.floor(cs / 6000),
      rest = (cs - m * 6000) / 100;
    return `${m} minute${m === 1 ? '' : 's'}${rest === 0 ? '' : ' ' + rest.toFixed(2)}`;
  }
  // a gap as it is spoken: 0.8 seconds, 1 second, 12 seconds
  function speakGap(ms: number) {
    if (!Number.isFinite(ms)) return '';
    const s = ms / 1000;
    if (s >= 9.95) return `${Math.round(s)} seconds`;
    const t = Math.round(s * 10) / 10;
    if (t === 0 && ms > 0) return 'less than a tenth of a second';
    return t === 1 ? '1 second' : Number.isInteger(t) ? `${t} seconds` : `${t.toFixed(1)} seconds`;
  }
  // which conditions the sentences of a call can have: the driver the call is about, his position, the lap time (calls that say a time), the gap to the car in front
  const conditionsOf = (call: { vars?: string[]; group?: string; tokens?: boolean } | null | undefined) => {
    const v = (call && call.vars) || [],
      driver = v.includes('driver'),
      tokens = !!call && (call.group === 'Time tokens' || call.tokens === true); // (a Time Token Session has no positions or gaps)
    return { driver, top: driver && !tokens, time: v.includes('time'), gap: driver && !tokens };
  };
  // names (or times) in a row: "Alex, Sam and Kim"
  const listed = (a: string[]) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const lapsText = (n: number) => `${n} lap${n === 1 ? '' : 's'}`;
  // what is left of the tyres as it is spoken: "14 laps", or in a Distance Race "205 metres" ("205 feet" when the app counts in feet); nothing when it is not known
  function tyreLeft(eng: SF.Race, e: SF.RaceEvent) {
    const cfg = eng && eng.tyrewear;
    if (cfg && cfg.unit === 'distance') {
      if (e.dist === null || e.dist === undefined) return '';
      const n = e.dist;
      return `${n} ${cfg.disp === 'ft' ? (n === 1 ? 'foot' : 'feet') : n === 1 ? 'metre' : 'metres'}`;
    }
    return e.laps === null || e.laps === undefined ? '' : lapsText(e.laps);
  }
  // a small difference as it is spoken: 0.12 seconds, 1 second (two decimals, because lap times are)
  function speakDiff(ms: number, decimals = 2) {
    if (Number(decimals) === 3 && Number.isFinite(ms)) return speakTime(Math.abs(ms), 3) + ' seconds';
    if (!Number.isFinite(ms)) return '';
    const cs = Math.round(Math.abs(ms) / 10);
    if (cs >= 6000) return speakTime(cs * 10);
    const t = (cs / 100).toFixed(2);
    return t === '1.00' ? '1 second' : `${t} seconds`;
  }
  // a stretch of time as it is spoken, in whole seconds: 30 seconds, 5 minutes, 1 minute 30 seconds
  function speakSpan(ms: number | undefined) {
    const t = Math.round(Number(ms) / 1000);
    if (!(t > 0)) return '';
    const m = Math.floor(t / 60),
      sec = t % 60;
    return [m ? `${m} minute${m === 1 ? '' : 's'}` : '', sec ? `${sec} second${sec === 1 ? '' : 's'}` : ''].filter(Boolean).join(' ');
  }
  // a target lap time as it is spoken, without useless zeros: 15 seconds, 7.5 seconds, 1 minute 30 seconds
  function speakTarget(ms: number) {
    if (!(Number(ms) > 0)) return '';
    const s = ms / 1000;
    if (s >= 60 && Number.isInteger(s)) return speakSpan(ms);
    const t = String(Number(s.toFixed(3)));
    return `${t} second${t === '1' ? '' : 's'}`;
  }
  // the variables that every call about a driver has, and the ones every call has (the table in the audio editor says so)
  const EVERY_DRIVER = [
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
      'gapahead'
    ],
    EVERY_CALL = ['track', 'record'];
  // a line with its placeholders filled in; an unknown placeholder is left out
  const fill = (text: string, vars: Record<string, unknown> | null | undefined) =>
    String(text ?? '')
      .replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''))
      .replace(/\s+/g, ' ')
      .replace(/\s+([,.!?])/g, '$1')
      .trim()
      .replace(/^[a-z]/, c => (/^\s*\{/.test(String(text)) ? c.toUpperCase() : c)); // (a sentence that begins with a word filled in: "Slow puncture for Alex")

  // o: { driverBy: 'name' | 'nickname' | 'callsign', lapLimit: laps of a race by laps (0 = none), base: { personal: Map(driverId -> ms), track: ms },
  //      distances: [percent], lapsToGo: [laps left] (2 or more), minutesToGo: [minutes left], closeGap: seconds, battleLaps: laps, nearRecord: seconds (0 = no calls),
  //      noLapSeconds: seconds (0 = no calls), trackName }
  // (2.13.0) A qualifying and a practice are not a race: nobody leads or passes on the track there. The calls about that are not said (null), or
  // another call is said instead. The background sounds of the call that is not said still play (quiet).
  const NO_RACE = Object.fromEntries(
    ['newleader', 'overtake', 'closing', 'battle', 'lapped', 'lastlap', 'lastlapother', 'distance', 'winner', 'podium'].map(id => [
      id,
      null
    ])
  );
  const INSTEAD: Record<string, Record<string, string | null>> = {
    qualifying: {
      ...NO_RACE,
      overtake: 'qualyup',
      fastestlap: 'qualyfastest',
      timetogo: 'qualytime',
      finished: 'qualyend',
      winner: 'pole',
      podium: 'qualyplaces'
    },
    practice: { ...NO_RACE, finished: 'practiceend' }
  };
  function create(o: SF.AnnouncerOptions = {}) {
    const whole = (v: unknown, lo: number) =>
      (Array.isArray(v) ? v : [])
        .map(Number)
        .filter(n => Number.isInteger(n) && n >= lo)
        .sort((a, b) => a - b);
    const lapsToGo = whole(o.lapsToGo, 2),
      minutesToGo = whole(o.minutesToGo, 1),
      trackName = String(o.trackName || ''),
      lapSound = o.lapSound === true; // (lapSound: a sound is wanted for every lap of every car; without it no lap event is made, so the calls of a race stay as they were)
    const nearRecord = Number(o.nearRecord) > 0 ? Math.min(5, Number(o.nearRecord)) : 0,
      noLap = Number(o.noLapSeconds) > 0 ? Math.min(600, Number(o.noLapSeconds)) : 0;
    const closeGap = Number(o.closeGap) > 0 ? Math.min(30, Number(o.closeGap)) : 0,
      battleLaps = Math.max(2, Math.min(20, Math.floor(Number(o.battleLaps)) || 3));
    const dists = (Array.isArray(o.distances) ? o.distances : [50])
        .map(Number)
        .filter((n: number) => n > 0 && n < 100)
        .sort((a: number, b: number) => a - b),
      by = (['name', 'nickname', 'callsign'] as (string | undefined)[]).includes(o.driverBy) ? o.driverBy : 'name',
      lapLimit = Number(o.lapLimit) || 0;
    const limitFor = (eng: SF.Race, c: SF.Car) => (eng && eng.distance && eng.limitOf ? eng.limitOf(c) : lapLimit); // the laps this car has to drive: in a Distance Race the laps of its lane, else the laps of the race (0: none)
    const base = o.base || {},
      best = {
        all: Infinity,
        by: new Map<string, number>(),
        personal: new Map<string, number>(base.personal || []),
        track: Number.isFinite(base.track) ? base.track! : Infinity
      };
    const S: SF.AnnouncerState = {
      phase: null,
      flag: '',
      leader: null,
      laps: [],
      pos: [],
      lastLapDone: false,
      distDone: [],
      ev: -1,
      low: [],
      finished: false,
      ready: false,
      togoDone: [],
      minDone: [],
      lastOther: [],
      lastCar: -1,
      down: [],
      near: [],
      half: [],
      stuck: [],
      pen: []
    };
    const wants = (id: string) => AC.on(o, id),
      spoken = o.spokenDecimals;
    // the race that is looked at now (for the words every driver call has: the fuel and the gap to the car in front)
    const extraObserve = AC.monitor(o),
      audioCfg = AC.cleanSettings(o);
    const cur: SF.AnnouncerLook = { eng: null, info: null, st: null };
    const gapMs = (c: SF.Car) => {
      // the gap to the car in front right now, in ms (null: nobody in front, or not known)
      const e = cur.eng,
        i = e ? e.cars.indexOf(c) : -1;
      if (i < 0 || typeof e!.gapInfo !== 'function') return null;
      if (!cur.info) cur.info = e!.gapInfo() || [];
      const g = cur.info[i];
      return g && g.ahead !== null && g.ahead !== undefined ? g.ahead : null;
    };
    const gapAhead = (c: SF.Car) => {
      const m = gapMs(c);
      return m === null ? '' : speakGap(m);
    };
    const placeOf = (c: SF.Car) => {
      // the position of a car in the race right now (1 = leader), null when not known
      const e = cur.eng;
      if (!e || typeof e.standings !== 'function') return null;
      if (!cur.st) cur.st = e.standings() || [];
      const i = cur.st.findIndex((x: SF.RaceStanding) => x.car === c);
      return i < 0 ? null : i + 1;
    };
    // what a sentence's conditions are checked against: the driver, his position, the lap time and the gap to the car in front (the words of the sentence do not carry them)
    const behindMs = (c: SF.Car) => {
      // the gap of the car right behind this one, in ms (null: nobody behind, or not known)
      const p = placeOf(c);
      if (p === null || !cur.st![p]) return null;
      return gapMs(cur.st![p].car);
    };
    const factsOf = (c: SF.Car | undefined, time?: number): SF.AnnouncerFacts => ({
      driverId: c && c.driverId !== undefined && c.driverId !== null ? c.driverId : '',
      place: c ? placeOf(c) : null,
      time: Number.isFinite(time) ? time! : null,
      gap: c ? gapMs(c) : null,
      behind: c ? behindMs(c) : null
    });
    // (2.4.0, "Commentary Booth") a name as the set says it: written as it sounds, or a recording (marked ⟦id⟧, played by sound.js)
    const saidName = (id: string | undefined, name: string) => {
      const n = o.names && id !== undefined && id !== null && id !== '' ? o.names[id] : null;
      if (n && n.file) return '⟦' + id + '⟧';
      return (n && String(n.say || '').trim()) || name;
    };
    // (SlotForge Grid) the controller of a car: the device address it is paired with, else its slot + 1 ({carno} is always the slot + 1)
    const controllerOf = (c: SF.Car) =>
      Number.isInteger(c.address) && c.address! > 0 ? c.address! : Number.isInteger(c.lane) ? c.lane + 1 : '';
    const who = (c: SF.Car) => {
      const name = saidName(c.driverId, c.driverName || ''),
        nick = c.nickname || name,
        call = c.callsign || name;
      return {
        driver: by === 'nickname' ? nick : by === 'callsign' ? call : name,
        name,
        nickname: nick,
        callsign: call,
        team: c.teamName || '',
        car: c.carName || '',
        best: Number.isFinite(c.best) ? speakTime(c.best!, o.spokenDecimals) : '',
        ...AC.driverValues(cur.eng, c, o, { ...cur.ctx, audioRows: cur.st, audioGaps: cur.info }),
        controller: controllerOf(c),
        carno: Number.isInteger(c.lane) ? c.lane + 1 : '', // (the number of the car on the screen: "Car 3", its roundel)
        lane: controllerOf(c), // ({lane} is the old name of {controller}: the sentences of a set from before still work)
        points: c.points || 0,
        fuel: cur.eng && cur.eng.fuel && cur.eng.fuel.on && Number.isFinite(c.fuel) ? Math.round(c.fuel) : '',
        gapahead: gapAhead(c),
        _c: c
      };
    };

    // a driver of the roster of a team (Endurance Race), spoken as the set says
    const rosterWho = (c: SF.Car, id: string) => {
      const r = (c.roster || []).find(x => x.id === id);
      if (!r) return { name: '', nickname: '', callsign: '', spoken: '' };
      const name = r.name || '',
        nick = r.nickname || name,
        call = r.callsign || name;
      return { name, nickname: nick, callsign: call, spoken: by === 'nickname' ? nick : by === 'callsign' ? call : name };
    };

    // (SlotForge Grid) with more than 8 cars the places, the fights and the personal bests are only told for the first five: with 20 cars nothing
    // else would be heard
    const MANY = 8;
    const inFront = (place: number | null) => (cur.eng ? cur.eng.cars.length : 0) <= MANY || (place !== null && place <= 5);
    // eng: the race engine; ctx: { phase: 'ready' | 'countdown' | 'running' | 'paused' | 'review' | 'finished'..., lights }
    function observe(
      eng: any, // any: the race (SF.Race), read through what the race type lacks or gives as unknown (systemOn, displayStandings, rivals, tankOf)
      ctx: SF.AnnouncerContext = {} as SF.AnnouncerContext
    ) {
      const AC = typeof module !== 'undefined' ? require!('./audiocalls.js') : root.AudioCalls;
      const WxT = (typeof module !== 'undefined' ? require!('./weather.js') : root.Wx).withTyres(eng.cfg?.tyrewear?.tyres);
      // every call can say the track, and in a heat-based race the heat (the number of the heat that is racing, or is next while the race waits between two heats)
      const hv =
        ctx.heat && ctx.heat.count > 0
          ? ctx.heat.final
            ? { heat: '', heats: '', final: ctx.heat.final }
            : { heat: ctx.heat.idx + 1, heats: ctx.heat.count, final: '' }
          : { heat: '', heats: '', final: '' }; // (a final has no heat number)
      cur.eng = eng;
      cur.ctx = ctx;
      cur.info = null;
      cur.st = null;
      const out: SF.AnnouncerOut[] = [],
        cars = eng.cars,
        kind = o.calls && o.sessionType !== 'tokens' && !eng.distance ? INSTEAD[eng.type] : undefined, // (the calls of this session, when the announcer knows the set)
        racing = eng.type === 'race' || eng.type === 'timed',
        ev = (call: string, vars: Record<string, unknown>, quiet = false) => {
          const other = kind && !quiet ? kind[call] : undefined;
          if (other !== undefined) {
            ev(call, vars, true);
            if (other && wants(other)) ev(other, vars);
            return;
          }
          const { _c, _time, ...words } = vars || {};
          out.push({
            call,
            ...(quiet ? { quiet } : {}),
            vars: {
              ...AC.raceValues(eng, o, ctx),
              track: trackName,
              record: Number.isFinite(best.track) ? speakTime(best.track, o.spokenDecimals) : '',
              ...hv,
              ...words,
              ...(kind ? { norace: true } : {})
            },
            facts: factsOf(_c as SF.Car | undefined, _time as number | undefined)
          });
        };
      const phase = ctx.phase;
      if (phase !== S.phase) {
        if (phase === 'running' && S.phase === 'countdown') {
          ev('lightsout', {});
          if (eng.weather && S.condFor !== eng) {
            S.condFor = eng;
            // (2.13.0: the race screen says them before the start lights; here only their background sounds start)
            ev('weatherconditions', { weather: eng.wxState || 'dry', ...condVars(eng, eng.wxState) }, !!o.calls);
          }
        } // (the conditions are said once in a race, not again after a restart)
        // the drivers of the heat that is next, or (SlotForge Grid) of a race with a starting grid from qualifying (Home, QualGrid) before its
        // start, in that order, each with the controller (named as the audio set says: name, nickname or callsign)
        // (a start that is aborted does not announce the heat, or the grid, again)
        const grid = Array.isArray(ctx.lineup) && S.phase !== 'countdown' ? ctx.lineup : [];
        if (phase === 'between' && ctx.heat && S.phase !== 'countdown') ev(ctx.heat.final ? 'nextfinal' : 'nextheat', {});
        if (grid.length && ((phase === 'between' && ctx.heat) || (phase === 'ready' && !ctx.heat))) {
          const parts = grid.map((g: SF.AnnouncerLineupEntry) => {
            const n =
              Number.isInteger(g.controller) && g.controller! > 0
                ? g.controller!
                : Number.isInteger(g.lane) && g.lane! >= 0
                  ? g.lane! + 1
                  : 0;
            return `${by === 'nickname' ? g.nickname || g.name : by === 'callsign' ? g.callsign || g.name : g.name}${n ? ' on controller ' + n : ''}`;
          });
          ev('lineup', { lineup: listed(parts) });
        }
        S.phase = phase;
        S.lights = 0;
      }
      if (phase === 'countdown') {
        // each new light says its number: 5, 4, 3, 2, 1
        const n = Number(ctx.lights) || 0;
        if (n > S.lights! && n >= 1 && n <= 5) ev('countdown' + (6 - n), {}); // (lights was set to 0 when the phase changed, above)
        S.lights = n;
      }
      if (!S.laps.length) {
        S.laps = cars.map((c: SF.Car) => c.laps.length);
        S.pos = cars.map((_: SF.Car, i: number) => i);
      }
      // flags
      const flag = eng.flag || '';
      if (flag === 'yellow' && S.flag === 'yellow' && S.sc && !eng.scOut?.()) S.sc = false; // (the Safety Car went in under the yellow: its green call will not come)
      if (flag !== S.flag) {
        if (flag === 'yellow') {
          // (the Safety Car call says it all, when the set has it on)
          S.sc = wants('safetyout') && typeof eng.scOut === 'function' && !!eng.scOut();
          ev('yellowflag', {}, S.sc);
          if (eng.yellow && eng.yellow.target > 0) ev('yellowtarget', { target: speakTarget(eng.yellow.target) });
        } else if (flag === 'red') ev('redflag', {});
        else if (S.flag && (phase === 'running' || phase === 'paused') && !out.some(o => o.call === 'lightsout'))
          ev(
            'greenflag',
            {},
            S.flag === 'yellow' && !!S.sc && wants('safetyin')
          ); /* (not at the finish, and not with the lights out of a restart: those say it already) */
        S.flag = flag;
      }
      // a random yellow flag is about to come (1.59.0, the warning of the Safety car system): said once when the warning starts, only while the race runs
      {
        const soon = !!eng.rndSoon;
        if (soon && !S.soon && phase === 'running') ev('yellowsoon', {});
        S.soon = soon;
      }
      // things the engine logged: pits, fuel, penalties (only while racing; later review changes are not announced)
      if (S.ev < 0) {
        S.ev = eng.events.length;
        // what the penalty points cost so far (an interrupted race comes back with its points)
        S.pen = cars.map((c: SF.Car, i: number) => {
          const last = eng.events.filter((e: SF.RaceEvent) => e.type === 'penalty' && e.car === i).at(-1);
          return { ms: last?.ms || 0, laps: last?.laps || 0, stop: AC.ladderStop(c) };
        });
      }
      const live = phase === 'running' || phase === 'paused';
      for (; S.ev < eng.events.length; S.ev++) {
        const e = eng.events[S.ev],
          c = cars[e.car];
        if (e.type === 'weather') {
          if (live && e.was && WEATHER_CALL[e.state]) {
            ev(WEATHER_CALL[e.state], { weather: e.state, ...condVars(eng, e.state) });
            ev('weatherconditions', { weather: e.state, ...condVars(eng, e.state) }, !!o.calls); // (2.13.0: the call of the weather says enough)
          }
          continue;
        } // (a race-wide event: no car; the weather the race starts with is not said)
        if (!c) continue;
        // the Race Director's decisions are also said in the review after the race (they change the result); everything else only while racing
        if (
          !live &&
          !(
            phase === 'review' &&
            (['forgiven', 'timeadded'].includes(e.type) || (e.type === 'penalty' && !e.quiet && AC.reasonOf(e, eng.events)))
          )
        )
          continue;
        const pen = String(e.name || 'penalty').toLowerCase();
        if (e.type === 'pitstart') ev('pitin', who(c));
        else if (e.type === 'pitend') {
          if (e.refuelled > 0) ev('refuelled', { ...who(c), refuelled: Math.round(e.refuelled * 10) / 10, pit: speakGap(e.duration) });
          ev('pitout', { ...who(c), pit: speakGap(e.duration) });
        } else if (e.type === 'yellowfast')
          ev('yellowfast', { ...who(c), time: speakTime(e.ms, o.spokenDecimals), _time: e.ms, lap: e.lap, target: speakTarget(e.target) });
        else if (e.type === 'served') ev('penaltyserved', { ...who(c), penalty: pen });
        else if (e.type === 'forgiven') ev('penaltyforgiven', { ...who(c), penalty: pen });
        else if (e.type === 'timeadded') ev('penaltytime', { ...who(c), added: speakSpan(e.ms) });
        else if (e.type === 'outoffuel') ev('outoffuel', who(c));
        else if (e.type === 'bopon' || (e.type === 'bopchange' && e.was * e.pct < 0))
          ev('bopon', { ...who(c), bop: Math.abs(e.pct), effect: e.pct < 0 ? 'hindered' : 'helped' }); // (a car that goes from hindered to helped, or the other way, is told again; a change of the percentage alone is not said)
        else if (e.type === 'bopoff') ev('bopoff', who(c));
        else if (e.type === 'tyres' && !eng.events.some((x: SF.RaceEvent) => x.type === 'tyrefresh' && x.car === e.car && x.t === e.t))
          ev('tyrechange', { ...who(c), tyre: WxT.tyreName(e.tyre), weather: e.state });
        else if (e.type === 'tyrelevel')
          ev('tyrelevel', { ...who(c), tyre: WxT.tyreName(e.tyre), percent: e.life, left: tyreLeft(eng, e) });
        else if (e.type === 'tyreworn') ev('tyreworn', { ...who(c), tyre: WxT.tyreName(e.tyre) });
        else if (e.type === 'tyrefresh') ev('tyrenew', { ...who(c), tyre: WxT.tyreName(e.tyre), sets: e.sets === undefined ? '' : e.sets });
        else if (e.type === 'tyrelast') ev('tyrelast', { ...who(c), tyre: WxT.tyreName(e.tyre) });
        else if (e.type === 'tyrequeue' && e.tyre)
          ev('tyrequeued', { ...who(c), tyre: WxT.tyreName(e.tyre) }); // (a queue that is cleared says nothing)
        else if (e.type === 'tyreearly') ev('tyreearly', { ...who(c), tyre: WxT.tyreName(e.tyre), percent: e.life });
        else if (e.type === 'tyredue')
          ev(e.points > 0 ? 'tyrepenalty' : 'wrongtyres', {
            ...who(c),
            tyre: WxT.tyreName(e.tyre),
            weather: eng.wxState || '',
            points: e.points
          });
        else if (e.type === 'penalty') {
          // what these points cost: more time or laps, or a (longer) stop
          const was = S.pen[e.car] || { ms: 0, laps: 0, stop: 0 },
            now = { ms: e.ms || 0, laps: e.laps || 0, stop: AC.ladderStop(c) },
            ms = now.ms - was.ms,
            laps = now.laps - was.laps,
            stop = now.stop > was.stop ? now.stop : 0;
          S.pen[e.car] = now;
          if (!(e.delta > 0)) continue;
          const v = {
            ...who(c),
            points: e.delta,
            pointsadded: e.delta,
            pointstotal: e.points,
            penaltytime: AC.span(now.ms),
            penaltylaps: now.laps,
            requiredstop: stop ? AC.span(stop * 1000) : '',
            reason: AC.reasonOf(e, eng.events)
          };
          if (wants('penaltyconsequence') && (ms > 0 || laps > 0 || stop)) {
            // (a stop that only became longer has a call of its own)
            if (ms > 0 || laps > 0 || !was.stop || !wants('penaltyupgrade'))
              ev('penaltyconsequence', {
                ...v,
                consequence: [
                  ms > 0 ? AC.span(ms) + ' added' : '',
                  laps > 0 ? `${lapsText(laps)} taken away` : '',
                  stop ? 'a stop of ' + AC.span(stop * 1000) : ''
                ]
                  .filter(Boolean)
                  .join(' and ')
              });
          } else {
            // (points for the tyres, for a swap that is not made, for the damage rules and the like are said by their own calls)
            const own: Record<string, string> = {
              mandatory: 'mandatorymissed',
              yellowpass: 'yellowpass',
              jump: 'jumpstart',
              special: 'specialpenalty',
              'existing-penalty': 'leftearly'
            };
            if (
              !['tyres', 'swaplate', 'damage', 'damagelate', 'failure', 'failurelate'].includes(e.why) &&
              !(own[e.why] && wants(own[e.why])) &&
              !(
                e.why === 'scpass' &&
                wants('scpass') &&
                !eng.events.some(
                  (x: SF.RaceEvent) => x.type === 'scpass' && x.car === e.car && x.t === e.t && !!(x as { kept?: boolean }).kept
                )
              )
            )
              ev('penalty', v);
          }
        } else if (e.type === 'assigned' && !(e.automatic && AC.on(o, 'penaltyconsequence')))
          ev('specialpenalty', { ...who(c), penalty: pen });
        else if (e.type === 'disqualified') ev('disqualified', who(c));
        else if (e.type === 'swapsoon')
          ev('swapsoon', {
            ...who(c),
            nextdriver: rosterWho(c, e.next).spoken,
            swapin: eng.endurance ? EnT.spokenSpan(eng.endurance, eng.endurance.warn) : ''
          });
        else if (e.type === 'swapdue') ev('swapdue', { ...who(c), nextdriver: rosterWho(c, e.next).spoken });
        else if (e.type === 'swapdone') {
          const from = rosterWho(c, e.from),
            to = rosterWho(c, e.to);
          ev('swapdone', {
            ...who(c),
            driver: from.spoken,
            name: from.name,
            nickname: from.nickname,
            callsign: from.callsign,
            nextdriver: to.spoken
          });
        } else if (e.type === 'swaplate')
          ev(e.points > 0 ? 'swappenalty' : 'swaplate', { ...who(c), nextdriver: rosterWho(c, e.next).spoken, points: e.points });
        else if (e.type === 'damage' && e.delta > 0) ev('damagehit', { ...who(c), damage: e.points, level: e.name || '' });
        else if (e.type === 'damagelevel') {
          const v = {
            ...who(c),
            damage: e.points,
            level: e.name,
            repair: speakTarget(e.seconds * 1000),
            when: e.urgent ? 'as fast as you can' : 'whenever you can'
          };
          ev(e.action === 'repair' ? 'damagelevel' : 'damagecritical', v);
        } else if (e.type === 'damagelate') ev('damagelate', { ...who(c), damage: c.dmg, level: e.name || '', points: e.points });
        else if (e.type === 'repairearly')
          ev('repairearly', { ...who(c), damage: e.points, level: e.name || '', repair: '', points: e.extra });
        else if (e.type === 'repaired') ev('repaired', { ...who(c), level: e.name || '', repair: speakGap(e.ms) });
        else if (e.type === 'damageout')
          ev(e.how === 'dq' ? 'damagedq' : 'damageout', { ...who(c), damage: e.points, level: e.name || '' });
        else if (e.type === 'failure') {
          const v = {
            ...who(c),
            failure: e.name,
            repair: speakTarget(e.seconds * 1000),
            when: e.urgent ? 'as fast as you can' : 'whenever you can'
          };
          ev(e.action === 'repair' ? 'failure' : 'failurecritical', v);
        } else if (e.type === 'failurewarn') ev('failurewarn', { ...who(c), failure: e.name || '' });
        else if (e.type === 'failurelate') ev('failurelate', { ...who(c), failure: e.name || '', points: e.points });
        else if (e.type === 'failureearly') ev('failureearly', { ...who(c), failure: e.name || '', points: e.extra });
        else if (e.type === 'failurerepaired') ev('failurerepaired', { ...who(c), failure: e.name || '', repair: speakGap(e.ms) });
        else if (e.type === 'failureout') ev(e.how === 'dq' ? 'failuredq' : 'failureout', { ...who(c), failure: e.name || '' });
      }
      if (live && eng.fuel && eng.fuel.on && eng.fuel.tank > 0 && (!eng.systemOn || eng.systemOn('fuel')))
        cars.forEach((c: SF.Car, i: number) => {
          // low on fuel: once, until the tank is filled up again
          if (c.done || c.outOfFuel) return;
          const tank = eng.tankOf ? eng.tankOf(i) : eng.fuel.tank; // (the tank of this car: it can be smaller or bigger with Balance of Power)
          if (S.half[i] === undefined)
            S.half[i] = c.fuel <= tank * 0.5; // (a car that starts with half a tank or less is not told so)
          else if (c.fuel > tank * 0.5) S.half[i] = false;
          else if (!S.half[i]) {
            S.half[i] = true;
            ev('fuelhalf', { ...who(c), fuel: Math.round(c.fuel) });
          }
          if (c.fuel > (tank * Math.max(audioCfg.fuelLow + 1, audioCfg.fuelReset)) / 100) S.low[i] = false;
          else if (c.fuel <= (tank * audioCfg.fuelLow) / 100 && !S.low[i]) {
            S.low[i] = true;
            ev('fuellow', { ...who(c), fuel: Math.round(c.fuel) });
          }
        });
      // no lap for a while: said once for each stretch without a lap (a car in the pits, out of the race or without paid time is not asked about)
      if (phase === 'running' && noLap > 0 && ctx.now !== undefined)
        cars.forEach((c: SF.Car, i: number) => {
          if (
            c.done ||
            c.retired ||
            c.dq ||
            c.outOfFuel ||
            c.blockAt !== null ||
            c.pit ||
            (typeof ctx.idle === 'function' && ctx.idle(c, i))
          )
            return;
          if (S.stuck[i] !== c.last && ctx.now! - c.last >= noLap * 1000) {
            S.stuck[i] = c.last;
            ev('nolap', { ...who(c), seconds: noLap });
          }
        });
      // laps completed since the last look
      const done: [number, number][] = [];
      cars.forEach((c: SF.Car, i: number) => {
        for (let n = S.laps[i]; n < c.laps.length; n++) done.push([i, n]);
        S.laps[i] = c.laps.length;
      });
      done.sort((a, b) => cars[a[0]].total - cars[b[0]].total);
      if (lapSound && phase === 'running') done.forEach(([i, n]) => ev('lapdone', { ...who(cars[i]), lap: n + 1 })); // (a car crossed the line: only while racing, and only when a sound wants it)
      done.forEach(([i, n]) => {
        const c = cars[i],
          time = c.laps[n];
        if ((c.invalid || []).includes(n) || (c.removed || []).includes(n)) return;
        // (performance review) a slow lap is no record, but a first lap timed from the start (marked as a slow lap) is still the first lap
        if (c.bad && c.bad[n]) {
          if (n === 0)
            ev('firstlap', { ...who(c), time: speakTime(time, o.spokenDecimals), _time: time, lap: 1, laps: limitFor(eng, c) || 1 });
          return;
        }
        const id = c.driverId,
          prevAll = best.all,
          prevPers = id ? Math.min(best.personal.get(id) ?? Infinity, best.by.get(id) ?? Infinity) : Infinity,
          prevTrack = best.track; // (a Guest has no personal best: the Guests are not one driver)
        best.all = Math.min(best.all, time);
        if (id) best.by.set(id, Math.min(best.by.get(id) ?? Infinity, time));
        const v = { ...who(c), time: speakTime(time, o.spokenDecimals), _time: time, lap: n + 1, laps: limitFor(eng, c) || n + 1 };
        if (Number.isFinite(prevTrack) && time < prevTrack) {
          best.track = time;
          ev('trackrecord', {
            ...v,
            improved: speakDiff(prevTrack - time, o.spokenDecimals),
            record: speakTime(prevTrack, o.spokenDecimals)
          });
        } else {
          if (Number.isFinite(prevAll) && time < prevAll) ev('fastestlap', { ...v, improved: speakDiff(prevAll - time, o.spokenDecimals) });
          else if (Number.isFinite(prevPers) && time < prevPers && (cars.length <= MANY || (n >= 3 && inFront(placeOf(c)))))
            ev('personalbest', { ...v, improved: speakDiff(prevPers - time, o.spokenDecimals) });
          if (nearRecord > 0 && Number.isFinite(prevTrack) && time - prevTrack <= nearRecord * 1000)
            ev('nearrecord', { ...v, off: speakDiff(time - prevTrack, o.spokenDecimals) });
        }
        if (n === 0) ev('firstlap', v);
      });
      // the order after those laps: a new leader, or a driver who moved up
      if (done.length && !S.finished) {
        const st = eng.standings(),
          order = st.map((x: SF.RaceStanding) => cars.indexOf(x.car)),
          lead = order[0];
        if (st[0] && st[0].car.laps.length > 0) {
          if (S.leader === null && racing && st[0].car.laps.length === 1 && cars.length > 1 && wants('firstleader'))
            ev('firstleader', who(cars[lead]));
          if (S.leader !== null && lead !== S.leader)
            ev('newleader', {
              ...who(cars[lead]),
              other: who(cars[S.leader]).driver,
              othercarno: who(cars[S.leader]).carno,
              laps: limitFor(eng, cars[lead])
            });
          S.leader = lead;
        }
        let moves = 0;
        order.forEach((ci: number, p: number) => {
          const was = S.pos.indexOf(ci);
          if (p >= 1 && was > p && cars[ci].laps.length > 0 && moves < 2 && inFront(p + 1)) {
            // moved up (not into the lead: that is a new leader)
            // the driver passed = the one who was directly in front before and is now behind. A car that went into the pits, retired or was disqualified is not "passed".
            const o: number = S.pos[was - 1],
              oc = cars[o];
            if (o !== undefined && order.indexOf(o) > p && oc.laps.length > 0 && oc.blockAt === null && !oc.dq && !oc.retired && !oc.done) {
              /* (a car that has not crossed the line yet cannot be passed) */ moves++;
              ev('overtake', {
                ...who(cars[ci]),
                other: who(oc).driver,
                othercarno: who(oc).carno,
                position: ordinal(p + 1),
                ...(kind ? { time: speakTime(cars[ci].best, spoken) } : {})
              });
            }
          }
        });
        S.pos = order;
        // the leader starts the last lap of a race by laps
        const leadLimit = limitFor(eng, st[0].car);
        if (leadLimit && !S.lastLapDone && st[0].car.laps.length === leadLimit - 1 && st[0].car.laps.length > 0) {
          S.lastLapDone = true;
          S.lastCar = lead;
          ev('lastlap', { ...who(st[0].car), laps: leadLimit });
        }
        // another driver starts the last lap (the car the last lap call was about is not called again)
        done.forEach(([i, n]) => {
          const lim = limitFor(eng, cars[i]);
          if (lim >= 2 && n + 1 === lim - 1 && !S.lastOther[i] && i !== S.lastCar) {
            S.lastOther[i] = true;
            ev('lastlapother', { ...who(cars[i]), laps: lim });
          }
        });
        // gaps and battles, worked out for every car that completed a lap, from the times of the laps (only while racing)
        if (live) {
          const info = typeof eng.gapInfo === 'function' ? eng.gapInfo() : [],
            leadName = who(st[0].car).driver,
            leadCar = who(st[0].car).carno,
            seen = new Set(),
            thr = closeGap * 1000;
          let said = 0;
          done.forEach(([i]) => {
            if (seen.has(i)) return;
            seen.add(i);
            const c = cars[i],
              g = info[i];
            if (!g) {
              S.near[i] = null;
              return;
            }
            if (g.down > (S.down[i] || 0)) {
              S.down[i] = g.down;
              ev('lapped', { ...who(c), other: leadName, othercarno: leadCar, lapsdown: lapsText(g.down) });
            } else if (racing && S.down[i] > 0 && g.down === 0 && g.ahead !== null && wants('unlapped')) {
              S.down[i] = 0;
              ev('unlapped', { ...who(c), other: leadName, othercarno: leadCar });
            }
            const front = g.pos > 1 ? st[g.pos - 2].car : null,
              fi = front ? cars.indexOf(front) : -1;
            if (
              !front ||
              g.ahead === null ||
              front.blockAt !== null ||
              front.dq ||
              front.retired ||
              front.done ||
              c.blockAt !== null ||
              c.done
            ) {
              S.near[i] = null;
              return;
            }
            // close to the car in front: counted per car in front, said once per approach (it starts again when the gap has grown to one and a half times the limit)
            const n = S.near[i] && S.near[i].other === fi ? S.near[i] : { other: fi, laps: 0, said: false, battle: false };
            if (g.ahead > thr * 1.5) {
              n.laps = 0;
              n.said = false;
              n.battle = false;
            } else if (g.ahead < thr) n.laps++;
            else n.laps = 0;
            S.near[i] = n;
            if (thr > 0 && g.ahead < thr && said < 2 && inFront(g.pos - 1)) {
              const v = {
                ...who(c),
                other: who(front).driver,
                othercarno: who(front).carno,
                gap: speakGap(g.ahead),
                position: ordinal(g.pos - 1)
              };
              if (n.laps >= battleLaps && !n.battle) {
                n.battle = true;
                n.said = true;
                said++;
                ev('battle', v);
              } else if (!n.said) {
                n.said = true;
                said++;
                ev('closing', v);
              }
            }
          });
          // every so many laps of the race: how far the leader is ahead (when the second car crosses the line in the same lap), and the first three
          const every = Math.round(audioCfg.leadEvery),
            L = st[0].car,
            second = st[1]?.car,
            n = L.laps.length,
            due = racing && n > 0 && n % every === 0 && !(leadLimit && n >= leadLimit - 1);
          if (due && second && second.laps.length === n && done.some(([i]) => cars[i] === second) && wants('leadgap')) {
            const g = info[cars.indexOf(second)];
            if (g && !g.down && g.ahead !== null && g.ahead >= 100)
              ev('leadgap', { ...who(L), other: who(second).driver, othercarno: who(second).carno, gap: speakGap(g.ahead) });
          }
          if (due && st.length > 1 && done.some(([i]) => cars[i] === L) && wants('order'))
            ev('order', {
              ...who(L),
              order: listed(st.slice(0, 3).map((x: SF.RaceStanding) => who(x.car).driver)),
              ordercars: st.slice(0, 3).map((x: SF.RaceStanding) => who(x.car).carno)
            });
        }
      }
      // race distance: at each distance chosen in the set (percent of the laps, or of the time of a timed race). If several are passed at once only the last is called.
      if (live && !S.finished && dists.length) {
        const lead = eng.standings()[0],
          timed = eng.type === 'timed' && Number(eng.cfg.duration) > 0 && ctx.now !== undefined;
        const leadLim = lead ? limitFor(eng, lead.car) : 0,
          total = timed ? Number(eng.cfg.duration) * 60000 : leadLim,
          done = timed ? eng.elapsed(ctx.now) : lead ? lead.car.laps.length : 0;
        if (total > 0 && lead) {
          const hit = dists.filter((d: number) => !S.distDone.includes(d) && done > 0 && done >= (total * d) / 100 - 1e-9);
          if (hit.length) {
            hit.forEach((d: number) => S.distDone.push(d));
            const left = timed ? Math.max(1, Math.round((total - done) / 60000)) : Math.max(0, total - done),
              pc = hit[hit.length - 1];
            ev('distance', {
              ...who(lead.car),
              percent: pc,
              left: timed ? `${left} minute${left === 1 ? '' : 's'}` : `${left} lap${left === 1 ? '' : 's'}`,
              laps: timed ? '' : leadLim
            });
          }
        }
      }
      // laps or minutes to go: at each number chosen in the set (if several are passed at once, the smallest is called)
      if (live && !S.finished && (lapsToGo.length || minutesToGo.length)) {
        const lead = eng.standings()[0],
          total = Number(eng.cfg.duration) * 60000;
        const togoLim = lead ? limitFor(eng, lead.car) : 0;
        if (lead && togoLim && lapsToGo.length) {
          const have = lead.car.laps.length,
            hit = lapsToGo.filter(k => k < togoLim && !S.togoDone.includes(k) && have > 0 && have >= togoLim - k);
          if (hit.length) {
            hit.forEach(k => S.togoDone.push(k));
            ev('lapstogo', { ...who(lead.car), left: lapsText(hit[0]), laps: togoLim });
          }
        }
        if (
          lead &&
          minutesToGo.length &&
          ctx.now !== undefined &&
          (eng.type === 'timed' || eng.type === 'qualifying' || eng.cfg.practiceBy === 'time') &&
          total > 0
        ) {
          const spent = eng.elapsed(ctx.now),
            hit = minutesToGo.filter(
              m => m * 60000 < total && !S.minDone.includes(m) && spent > 0 && total - spent > 0 && total - spent <= m * 60000
            );
          if (hit.length) {
            hit.forEach(m => S.minDone.push(m));
            ev('timetogo', { ...who(lead.car), left: `${hit[0]} minute${hit[0] === 1 ? '' : 's'}` });
          }
        }
      }
      // the end of the race (a heat that is not the last one says that the heat is finished instead)
      if (
        eng.status === 'finished' &&
        !S.finished &&
        (cars.some((c: SF.Car) => c.laps.length) || eng.rivals?.some((c: SF.Car) => c.laps.length))
      ) {
        S.finished = true;
        const more = !!ctx.heat && ctx.heat.idx + 1 < (ctx.heat.total || ctx.heat.count),
          round = !!kind && more; // (a round of a Qualy Shootout: nobody has first place in qualifying yet; the order over all rounds follows)
        ev(more ? (ctx.heat!.final ? 'finalend' : 'heatend') : 'finished', {});
        const st = (eng.displayStandings ? eng.displayStandings() : eng.standings()).filter((x: SF.RaceStanding) => !x.car.comparisonOnly),
          w = st[0];
        const timeOf = (c: SF.Car) =>
          kind && Number.isFinite(c.best) ? { time: speakTime(c.best!, o.spokenDecimals), _time: c.best } : {};
        if (w && !w.car.retired && !w.car.dq) ev('winner', { ...who(w.car), laps: w.car.laps.length, ...timeOf(w.car) }, round); // (a car that was disqualified or retired is no winner)
        st.slice(1, 3).forEach((x: SF.RaceStanding, k: number) => {
          if (x.car.laps.length && !x.car.retired && !(k === 0 && !w))
            ev('podium', { ...who(x.car), position: ordinal(k + 2), laps: x.car.laps.length, ...timeOf(x.car) }, round);
        });
        // how far ahead the first one is (of two real cars that are still in the race)
        const next = st[1],
          g = next && racing && wants('margin') && typeof eng.gapInfo === 'function' ? eng.gapInfo()[cars.indexOf(next.car)] : null;
        if (g && cars.includes(w.car) && !w.car.dq && !w.car.retired && next.car.laps.length && eng.standings()[1]?.car === next.car) {
          const gap =
            g.down > 0
              ? lapsText(g.down)
              : g.ahead !== null && g.ahead > 0
                ? g.ahead < 100
                  ? speakDiff(g.ahead, 3)
                  : speakGap(g.ahead)
                : ''; // (a photo finish in thousandths)
          if (gap) ev('margin', { ...who(w.car), other: who(next.car).driver, othercarno: who(next.car).carno, gap });
        }
      }
      extraObserve(eng, ctx, ev, who);
      // a stop that was served is over: the next one is a new stop, not a longer one
      cars.forEach((c: SF.Car, i: number) => {
        if (S.pen[i]) S.pen[i].stop = Math.min(S.pen[i].stop, AC.ladderStop(c));
      });
      if (!o.calls) return out;
      // a place gained in qualifying says the time too: not a personal best of the same car as well
      const up = out.filter(x => ['qualyup', 'qualyfastest'].includes(x.call)).map(x => x.facts?.driverId);
      return out
        .filter(x => !(x.call === 'personalbest' && up.includes(x.facts?.driverId)))
        .sort((a, b) => Math.min(3, AC.rank(a.call)) - Math.min(3, AC.rank(b.call))); // (what matters most first, otherwise in the order it happened)
    }
    return {
      observe,
      request(
        eng: any, // any: the race (SF.Race), as observe reads it
        ctx: SF.AnnouncerContext,
        index?: number
      ) {
        cur.eng = eng;
        cur.ctx = ctx;
        cur.st = null;
        cur.info = null;
        const common = {
          ...AC.raceValues(eng, o, ctx),
          record: Number.isFinite(best.track) ? speakTime(best.track, o.spokenDecimals) : ''
        };
        const cars = Number.isInteger(index) ? [eng.cars[index!]].filter(Boolean) : eng.cars;
        const result: SF.AnnouncerOut[] = cars
          .filter((c: SF.Car) => !c.dq && !c.retired)
          .map((c: SF.Car) => {
            const { _c, ...v } = who(c);
            return { call: 'racesummary', vars: { ...common, ...v }, facts: factsOf(c) };
          });
        if (eng.weather) result.push({ call: 'weathersummary', vars: { ...common, weather: eng.wxState, ...condVars(eng, eng.wxState) } });
        return result;
      }
    };
  }
  const api = {
    catalogue: AC,
    CALLS,
    AMBIENT,
    AMBIENT_GROUP,
    VARS,
    SAMPLE,
    EVERY_DRIVER,
    EVERY_CALL,
    conditionsOf,
    ordinal,
    speakTime,
    speakGap,
    speakDiff,
    speakSpan,
    speakTarget,
    listed,
    condVars,
    fill,
    create
  };
  root.Announcer = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Announcer: typeof AnnouncerLib;
