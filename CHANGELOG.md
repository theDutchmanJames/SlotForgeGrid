# Changelog

## 1.2.1 — 2026-12-29

- **A swap that is moved after a lap was taken out of the race** lands at the right time, so the shortest time a driver must drive and the late penalty are judged correctly.
- **A lap that did not count for a late swap** is no longer taken off twice when you take it out of the race, and the right laps stay out.
- **Taking penalty points back** no longer disqualifies a car that the Race Director had reinstated.
- **Undo of Reinstate** remembers that the car was out for its points: when a later correction takes those away, the car is back.
- **A driver swap during a pause:** Race Control no longer shows the average of the driver who got out.
- **Start says so when it cannot go ahead,** because Home changed to another race while you pressed it.
- **Two USB devices that look the same:** another cable can have the same USB chip as the Carrera PC-Unit. When the first device does not answer as your Control Unit or oXigen dongle, Grid now tries the next one by itself: at the start, with Connect and when a lost connection comes back. Before, it kept trying the wrong one.

## 1.2.0 — 2026-12-27

- **Four recorded voices: Heart, Emma, Michael and George.** They come with the app, need no internet and are the first choice for a new audio set. They call a driver by the number of the car on the race screen ("Car 12 takes the lead!"), Car 1 to Car 39, on oXigen, Carrera and Scalextric Pro. Your saved audio sets keep their voice.
- **Only English voices.** Without a chosen voice, Grid used the voice of Windows: on a Dutch or German computer that voice read the English calls. Now it takes an English voice of the computer, and says so when there is none. The list offers only English voices, and a saved audio set with a voice of another language gets an English one.
- **A car that is no longer counted stands out.** Race Control names a car that has not crossed the line for too long, with what the timing device knows about it, and its row lights up on every race screen. By itself after two and a half usual laps (at least 10 seconds), after a time you choose, or off.
- **oXigen, Send to the pit lane:** the car now drives at a real top speed, so its driver cannot go faster, and 20 % instead of 30 % to begin with. You change the speed on Race Control during the race. Past the pit entry the car stops until Race Control lets it go, and it leaves at the pit-lane speed. **Full speed again** frees a car that was lifted out of the pit lane.
- **Fuel, tyre changes and off-tracks come on the race screen by themselves,** on all the built-in screens, when the race has them. The lap in progress makes way.
- **Tyre changes that are made by hand:** give the number in the race setup and tick each car on Race Control. The race screen shows who still has to, and the final check names who did not.
- **A lap that does not count because the tank is empty gives a short sound.** Switch it off in the Fuel System.
- **oXigen, Radio link and firmware:** Race Control shows how often each car lost its link or its power, and who has other firmware than the rest. Home warns about different firmware before the race.
- **One event: practice, qualifying and the race in one race setup.** Give the minutes of the practice and the qualifying in the setup of a race or an Endurance Race. You choose the drivers, cars and controllers once; Home and the finish screen go on to the next part. The qualifying sets the starting grid, the teams of an Endurance Race can swap drivers in every part, and the results and the PDF of the race show the parts before it.
- **Home keeps its teams:** when Home was drawn twice within three seconds, its list of teams could be empty the second time, and the teams chosen for the race were gone from the screen.
- **Start always counts:** when Home redrew itself at the moment you pressed Start (a car that crossed the line, a controller that was switched on), nothing happened.
- **Results per driver in a team,** for an Endurance Race with driver swaps and for heats raced by teams: time driven, stints, laps, average, best lap and off-tracks, with every lap of a driver in a chart. All drivers of all teams in one list, and a page for each driver in the PDF.
- **Driver swaps on Race Control** show the average and the off-tracks of the driver at the wheel, and who still has to drive how long.
- **A swap that was pressed too late can be put on the right lap** in the final check, so every lap goes to the driver who drove it.
- **The start lights wait until every call has been said,** at the start and at a restart after a red flag. An important call that came in just before could be cut off by the lights.

## 1.1.9 — 2026-12-24

- **A fixed controller for every driver.** *Database › Drivers* has a **Controller ID** (oXigen), **Address** (Carrera) or **Car ID** (Scalextric Pro), one for each system, with who already has each number. Switch the controller on and its driver is on Home.
- **A lock on Home:** closed, the driver is the one of the database. Open it to let someone else drive, or to use another controller, for now: the database never changes, and closing the lock (or restarting Grid) brings the fixed driver back. On a controller nobody has, choose the driver and close the lock: that saves it.
- **Two drivers with the same number** in one race: Home names them and offers the free numbers, and the race starts when one of them has another one. Heats and the groups of a Qualy Shootout keep them apart by themselves, and everyone races every heat on their own controller. When two meet in a final, the better placed keeps the number.
- **A car that joins during a race** has its driver's name at once when its controller belongs to one.
- **Scalextric Pro: pit stops with the brake button**, as in the Scalextric app. Stop, hold the brake, and after 2 seconds (or 1 to 5, your choice) the pit stop starts, anywhere on the track; let go and pull the trigger to leave. Grid waited for a stop between two sensors before, which is how the ARC One works. It also serves a drive-through.
- **Scalextric Pro: a pit lane beside the powerbase** takes a car around the line. Switch on *My pit lane runs beside the powerbase* and every pit stop counts that lap at once. Without the switch, or when a car drives through without a stop, Race Control asks about the long lap.
- **Scalextric Pro: "No pit stops"** still holds after Grid is started again.
- **Scalextric Pro: push-to-pass by a double-tap of the lane-change button**, as KERS in the Scalextric app, no longer by the brake. In such a race the double-tap is no Track Call.
- **Scalextric Pro: the speed under a yellow flag** can be set in the race setup (50 % by itself, down to the 5 % of the Scalextric app).
- **Scalextric Pro: a car ID can be written after a race.** The track had no power then, so the car never got it.
- **Scalextric Pro: a track fault has one message with a Clear button**, before, during and after a race. A new start clears it too.
- **Scalextric Pro: car calibration.** Give each car a slowest and a highest speed with two sliders while it drives (*Timing Hardware › Scalextric Pro › Car calibration*). A yellow flag, an empty tank or damage never slows it so far that it stops on the track, and a car that is too fast can be tamed. The speeds are kept with the car and stand in its form too.
- **KERS that charges** (Scalextric Pro and oXigen). In the race setup, push-to-pass by the button can now be *KERS: it charges*: every car runs at 80 %, a full KERS gives full power for 3 seconds, and then it charges again, while driving or only when the driver lifts. All of it can be set. Two new widgets, *KERS* and *Car KERS*, show how full it is.
- **The winner ends the race, everyone finishes their lap:** a new choice for *The race ends*, on every system. A car that is laps behind is ranked by the laps it has.
- **Scalextric Pro: the controllers rumble** at the green light, in a pit stop, with a full, low or empty tank, new tyres, a failure, a full KERS and a flag. Choose which and how strong (*Timing Hardware › Scalextric Pro › Rumble*).
- **Scalextric Pro: drive without a race.** *Let the cars drive* on Home gives the track power for some free driving. Nothing is saved, and a race stops it.
- **Scalextric Pro: a throttle curve for each driver** (*Database › Drivers*): straight, gentle, very gentle or direct.
- **oXigen: drivers can restart the race after a red flag** from their own controller, if the race setup allows it. The start lights always run first.
- **oXigen: a car lifted out of the pit lane** gets a message: oXigen still sees it there until it drives out.
- **Scalextric Pro: the speed trap** is only offered once your powerbase has shown a second sensor.
- **oXigen: lap times are the controller's own**, the same as in Slot.it's Chrono. They were typically about 0.1 s off.
- **oXigen: no Track Call from the pit lane**, where the round button is also the brake. A new choice, *Who can call*, limits calls to cars that are off the track.
- **oXigen: a pit stop starts after the trigger is released for a second**, so a short lift is no stop.
- **oXigen: the pit-lane speed limit is on by itself** (35 %), and switching it off really takes it off the cars.
- **oXigen: "Controller reset"** now says what happened: the car lost power for a moment and is back.
- **Carrera: the start waits at all red** while you put the cars on the grid and the drivers choose their starting fuel. *Go*, or START on the Control Unit, runs the lights. *Timing Hardware › Carrera › Race* switches the wait off.
- **Carrera: a track without a pit lane or a pace car.** Say it once on the Connection card. Without a pit lane penalties add time; without a pace car a yellow flag slows every car one speed level.
- **Carrera: REAL fuel** is recognised as the Control Unit's fuel mode.
- **Carrera: corrected instructions** for coding the ghost and pace car, setting up a Check Lane (30371) and refuelling.
- **The audio calls are new from start to finish.** Shorter sentences, 48 new calls and 168 of the 214 on in a new audio set. New are a power cut, all cars stopped, a driver called into the pits, a full KERS, paused and resumed, an aborted start and the leader finishing first. Qualifying and practice are no longer told as a race.
- **The important calls are always heard.** The start, flags, Track Calls and a lost connection are said right away. Warnings, penalties and results wait their turn; a flag could wipe out a disqualification before. News gives way when it gets busy, and with more than 8 cars only the first five places are news.
- **One event is one call.** An oXigen Track Call was said twice. A penalty now says why, and what it costs only when it costs something.
- **Your own audio sets** get the new ready-made sentences. Your own sentences and recordings stay, and a call that was off stays off.
- **The livery colours of a car** are kept when you save them in the car's form, for every car. They were lost before. A copy of a car keeps them too, and Grid says so when they could not be saved.
- **A virtual rival that finished just before Grid stopped** still ends the race when you resume it.
- **"SQLite request queue is full"** on a very busy computer: requests wait their turn now.
- **Race Control's order list in a narrow window** (700 pixels or less, also by zooming in): the gap went to a second line, and with more than 8 cars the values stood in each other's columns. Each value has its own column now, and more than 20 cars stand in one list, so the names can be read.

## 1.1.8 — 2026-12-21

- **The Race Screen is a lot lighter with many cars.** With 19 cars, a row of widgets each and a font of your own it could drop to a few pictures a second; it now runs smoothly. The clocks are no longer measured again at every tick in a font whose digits are equally wide, an update only looks again at the widgets that changed, and the race window behind the full screen is no longer drawn.
- **A change to a championship, a class or a virtual rival after Home was read** stops the start of the race again, as a change to a driver or a car does: the race would have used the old one.

## 1.1.7 — 2026-12-21

- **Free Practice with a time:** *The practice is over: After a time* in the race setup. The clock counts down, each car finishes the lap it is driving, and a car that was put aside does not keep it open for more than a minute. *When I stop it* stays the standard.
- **A driver no longer needs a car.** On Home the car of a row can stay on *No car*, in every kind of session; only the driver (or the team) is needed. Laps, records and points are saved as always, a car's statistics need the car. Classes that go by the car still ask for it, and Swap Seats asks for the cars of the car slots.
- **A new page for heats on Home:** you say who races in one place, *Choose drivers…* (*Choose teams…*): a window to tick everyone, with a search, All and None. Grid makes the heats and shows them as cards, with every name once; when everyone races every heat it only says so. The car, the class and the controller are behind a click on the name. *Change by hand* shows every place: drag a driver, or click two places to swap them.
- **The Qualy Shootout has the same page:** its rounds on one line with their length and the break, and the groups of a round as cards when there are more drivers than cars.
- **Everyone keeps their controller in every heat, and in the finals.** The plan moved the drivers to another car each heat, as on analog lanes, and spread five drivers over cars 4 to 10. They are numbers 1 to 5 now. With more drivers than cars the numbers are shared, and a heat says when someone has to take another one. Swap Seats still moves the drivers from car to car.
- **Choose drivers… for cars *On the track*** (a single race, a practice, a qualifying): the drivers get the controllers that are on, then the lowest free numbers.
- **On the track counts right:** a prepared controller was counted as switched on and ready, also without a dongle. Home now says how many are on and how many wait, and no more cars can be prepared than race at once (oXigen 20, Carrera and Scalextric Pro 6).
- **"The catalogue changed. Reopen Home and try again"** no longer stops a race that was only just set up: it came the first time a heat race was opened, or when a driver was chosen shortly before Start race.
- **Linux:** the running window belongs to Grid's menu entry, so it has the same icon in the dock.

## 1.1.6 — 2026-12-21

- **Scalextric Pro: a missed lap no longer counts as a deslot.** A lap in which the powerbase missed a crossing is two laps long, so it brought damage, deslot points and even a drive-through. Such a lap now waits for the Race Director: *Add the missed lap* gives the lap and nothing else; *It was a slow lap* counts it as a deslot when it was slower than the track's deslot time.
- **Scalextric Pro, pit lane around the powerbase:** a lap through the pit lane is now a real pit stop. It did nothing, and a driver who came in for a stop-and-go even got penalty points for leaving early. Now the tank is filled, the tyres are changed, damage is repaired, a driver swap that is due is made and a stop-and-go or drive-through is served; the time that work takes is added to the race time.
- **Scalextric Pro without a pit lane:** the check on Home says which parts of the race setup cannot happen. A stop-and-go and a drive-through become added time, and nobody gets penalty points for a stop that cannot be made.
- **Carrera: one fuel in a race.** With the Control Unit's fuel (the default) the Fuel System of the race setup no longer runs beside it; the setup and the check on Home say so. With SlotForge fuel, Grid now names a car that ran dry on the Control Unit's own fuel, because the Control Unit then drops its laps.
- **The track's Minimum lap time now works on oXigen and Carrera.** Grid left it to the device: the Carrera Control Unit has none, and Grid only sent it to an oXigen dongle on firmware 4.15, which does not exist (4.14a is the newest). Grid now drops a shorter lap itself and adds its time to the next. oXigen controllers on firmware 4.15 or later get it as well; an older controller is named once before the race.
- **Carrera: "Reprogram the speed during a race" off means off.** Rain, worn tyres, failures, damage and the virtual Safety Car still wrote speed words to the Control Unit (each one a save with chasing lights, and the pace car taken in). Now nothing is written during a race unless the switch is on; they change lap times only, and a Safety Car holds the field with the PACE CAR key, as its words on Race Control say.
- **Carrera, "Under red: Power off: hold START":** Resume after a pause, and a red flag lifted with *Start immediately*, now let the cars go. The Control Unit stayed at all red while Grid's clock ran. With *Resume from the START hold: At once (ESC)* the power comes back at once; with *Through the start lights* the race counts down on the Control Unit's lights and goes on at its GO.
- **oXigen and Scalextric Pro: a car out of the race is stopped.** A retired or disqualified car, or one put out by damage or a failure, kept full power when Car control was off (the default), and could be driven into the field. It now stands, as a held Service Stop does.
- **The race setup shows a setting where your timing hardware can do it, and only there.**
  - *Scalextric Pro:* the random wait of the start lights (it always ran, between 1 and 5 s, and could not be set). Not any more: the Safety Car's locked lanes and the penalty *Slow down*, which did nothing.
  - *oXigen and Scalextric Pro:* what a car that joins during a race is in the result.
  - *Carrera:* no oXigen ghost car settings, and of Car control only what works there: *The damage levels slow the car*, with *Reprogram the speed during a race* on.
  - The Carrera ghost car settings are for Carrera only, the oXigen ones for oXigen only; Track Call is asked where a controller can make a call; without timing hardware the settings that need it are not asked.
  - A race setup made for other hardware keeps its settings; the check on Home says in one line which ones have no effect in this race.
- **A slow-down penalty on hardware that cannot slow a car while it drives** is a drive-through, as the repeat offender's already was; the button and the check on Home say so.
- **Scalextric Pro: an engine failure that retires the car** stops it where it is the lap after, as on Carrera: the car cannot limp to the pit lane by itself.
- **Under yellow, *the cars stop*** (Track Call) from an oXigen setup no longer cuts the power on Carrera and Scalextric Pro, where the setting is not shown.
- **Words that were wrong:** Time Tokens on Carrera (a car is stopped with *Hold cars that must stand* on), what holds a car in the pits on each system, fuel weight and failures on Carrera, what the START hold keeps, Push & Save's effort on Scalextric Pro (the lap time), Balance of Power in Car control, the deslot time, and the message after a lost oXigen link (resume the race, not restart it).
- **oXigen with "Lane-change buttons while racing: Off":** the race now starts with the dongle reset (laps, race timer and every car's commands from the race before), as with the buttons on. The buttons are locked right after the first green.
- **An overtake under yellow is judged by when the cars crossed the line,** not by which crossing was reported first. Scalextric Pro reports a crossing up to 1.8 s late and oXigen up to 0.3 s, so cars close together got penalty points for passes that never happened. The verdict now waits until both crossings can be known; on oXigen two cars closer than 0.3 s are not judged. The same for the Safety Car's own rule and for *Give it back*.
- **The end of a race:** when a race ends with its leader, a crossing from before that moment which Scalextric Pro or Carrera reports later still counts, and decides who won. The race clock stands still meanwhile (at most 2 s). A finish on oXigen closer than 0.3 s stays as it was timed, and the final check says it was too close to call.
- **Push-to-pass within a second (oXigen):** two cars side by side at the line both get the push; the one behind could be left without.
- **oXigen: a track power below 100 % no longer cancels the cars' own limits.** At 80 % track power, or a lower *Maximum speed while racing*, a Balance of Power, tyre or weather limit above 80 % did nothing. Each car now gets its own limit as a share of the track power, and the *Limit* column shows what it really gets. The speed under a yellow flag is never higher than the track power.
- **oXigen and Scalextric Pro: only the cars of the session drive.** In heats, a Qualy Shootout, Solo, Time Tokens, endurance, classes and team races a controller that is not in the session, such as the next heat's, is stopped while it runs.
- **Carrera: red and a pause really stop the cars, from the start.** A new race setup has *Under red the Control Unit: Power off: hold START*, where the Control Unit takes keys from the PC (firmware 3.31 or later); older firmware starts at *Pace car out*, and the check on Home says so when a setup asks for the hold. A race that is stopped under red leaves the cars held and says how to drive them in; the next heat runs its lights from there, and leaving the race gives the power back. In a Time Token Session Resume gives the power back at once. The Race Director's page and the notes of the race setup say that the cars are held.
- **The race systems slow the cars, from the start.** *Car control* is on in a new race setup made with oXigen or Scalextric Pro as the timing hardware (also the test race of the setup guide). With it off, an empty tank, a class, a rookie or Balance of Power did nothing to the car itself. A race without race systems is not changed by it. On Carrera, where it means reprogramming the cars, it stays off.
- **Sector widgets on oXigen and Scalextric Pro say "No sectors"** instead of a dash for the whole race; the cards say that sector times need Carrera Check Lanes. The Layout Editor has a note on such a widget while that timing hardware is in use.
- **The final check says what the timing hardware left open:** a finish too close to call, and cars that a Carrera Control Unit still holds after a race stopped under red.
- **oXigen: the pace on Race Control is easier to read.**
- **oXigen: the laps in the pit lane are set per track** (Tracks › Lap timing: count at the pit entry, at the pit exit, or not), because it depends on how that track's pit lane is built. It was one setting for every track, in App Settings. The check on Home warns when *Do not count* meets fuel stops, tyre changes, repairs or a Service Stop: every stop then costs a lap.
- **oXigen: the pace speed under a yellow flag is set in the race setup** (Start and flags, beside *Under yellow the cars*), in % of the race's maximum speed, 50 % to start with. A yellow can no longer be faster than green, and a sprint and an endurance race can have a pace of their own. The Safety Car's own pace still replaces it while it is out. The setting in App Settings is gone.
- **A car that joins during a race:** on oXigen and Scalextric Pro the setting explains itself for controllers that are switched on; on Carrera for cars that cross the line.
- **Carrera: a car held for its pit work is refuelled meanwhile.** With *Hold cars that must stand* and the Control Unit's fuel, the car stood its time and then had to stop again for fuel.
- **Carrera pace car:** Grid sees from the track whether it is out (it crosses the line) or in (it no longer comes round), so PACE CAR pressed on the Control Unit does not make Grid's next press do the opposite.
- **Carrera: after START was pressed on the Control Unit during a race, Resume runs its start lights first** and the race clock goes on at their GO, not five seconds before it. A jump start in those lights gets its card on Race Control too.
- **Carrera, "Under red: Power off: hold START" with the pace car out:** the pace car goes in first, else the Control Unit does not take START and the cars kept driving. No speed word is sent any more while the Control Unit is arming its start.
- **Carrera ghost car 7:** *Beat the Ghost* compares the drivers with the laps the ghost really drives (the median of its last five clean ones), not with the lap time in the setup. *Smart ghost* is not offered for it, because Grid cannot set its speed; a setup that has it is raced as Beat the Ghost, and the check on Home says so.
- **Carrera: a lap far longer than usual** no longer counts as a deslot by itself. Race Control asks whether a lap was missed or it was a slow lap, as on Scalextric Pro. A lap with a pit stop in it is not asked about.
- **oXigen round button:** the press that ends a refuelling is no Track Call as well. A controller with the Power Amplifier module, whose button arrives only as a call, can end a refuelling and start a push with it.
- **Scalextric Pro pit zone:** a drive-through is served by rolling slowly through it, 1 second or more from the line to the second sensor; until now it could not be served without standing for 3 s. The race screen tells the driver, and the check on Home says it before the start, with the shortest stop that counts (3 s).
- **Scalextric Pro:** the track power off while the race runs no longer stops the powerbase's clock, so that lap keeps its whole time. A Time Token Session starts with the clock at zero: no long first lap and no stray *Missed lap?*.
- **The Carrera device page** explains the Control Unit's own pit-lane penalty (a car crawls and its laps stop until it stands in the pit lane).
- **The check on Home** names the Safety Car's locked lanes only when you chose them, not when they are a new system's standard.
- **Scalextric Pro now uses what its powerbase can do:**
  - **Car control on Race Control:** every car's power and what holds it back, with a maximum per car that you set by hand and give back. Each value also says the power the powerbase gets ("power 54 of 63").
  - **Balance of Power, weather and tyres slow the car itself** with Car control on, with or without fuel in the race. Balance of Power no longer counts twice, through the fuel and the power; rain now slows the cars.
  - **A jump start rule:** a trigger pressed over 15 % while the lights are red adds 5 s (you choose the time, a penalty point or nothing), also in the restart after a red flag. A drive-through can be chosen with the pit lane around the powerbase.
  - **The controllers' buttons:** a double-tap of the lane-change button is a Track Call, with its settings in the race setup; a single press still only changes lanes. The brake button ends a refuelling early, and can be the push of push-to-pass, which Scalextric Pro now has.
  - **The trigger counts:** fuel use follows it, Push & Save reads the effort from it, and each car's card on Race Control shows it. A car is held in the pit zone while it refuels. A slow-down penalty and the repeat offender's really slow the car.
  - **A speed trap:** give the track the distance from the line to the powerbase's second sensor, and every lap gets the car's speed at the line: a *Top speed* column and the speed under each lap time in the results, and two new choices in the Slotcar Speed widget.
  - **Straight throttle curves on connect:** a curve left by another app made one car faster or slower. Grid now writes a plain one to all six car IDs when it connects, never during a race; switch it off in App Settings › Scalextric Pro to keep your own.
  - **A real pace car under the Safety Car:** the powerbase drives one car ID in front of the field. *In this lap* takes it in at the line and green waits until it stands, or it laps on until you stop it. Its laps never count, and it is never a driver's or the ghost's car ID.
- **No "Missed lap?" for a lap that was slowed (Carrera, Scalextric Pro).** Every car that drove a lap under a yellow flag, or on an empty tank, brought the question. A lap is now asked about only when it is far too long for the speed the car was allowed. A question left open in one heat no longer gives its lap in the next.
- **Linux: Bluetooth works.** The Scalextric Pro powerbase and the Carrera AppConnect could not be connected on Linux: the browser engine Grid is built on leaves Bluetooth off there, and Grid now switches it on. On Windows and the Mac nothing changes.
- **Linux: Grid has its own icon** in the menu and the dock, instead of the grey gear wheel.

## 1.1.5 — 2026-12-20

- **Scalextric Pro: a pit-zone stop is 3 s, not 2 s.** The powerbase reports each car about every 1.8 s, so a 2 s stop sat on the edge of one report: a short stop could count as a pit stop, or a real one be missed.
- **Delta Timers:** a long difference (+1:09.970) stays inside its badge on a race screen that is drawn smaller, as beside Race Control.
- **Race Flag widget:** the warning that a random yellow flag is about to come flashes in the theme styles too; it looked like the yellow flag itself. As text, "YELLOW FLAG" no longer runs out of a small widget.
- **Widget titles no longer push the value around.** A title is now a layer of its own: the value sits in the middle of the whole widget and is as large as the widget allows, with or without a title (often nearly twice as large in a small widget). A title without a size of its own grows and shrinks with its widget and stays in its corner. Only widgets that fill up with lines (Leaderboard, Heat List, Speed Limits, Held Cars and such) keep the title as their heading.
- **Values are centred by their figures,** not by the line they are set on, so no font sits a little high or low; short phrases such as "14 laps to go" stay on one line.
- **Delta Timers fit any widget:** the value and the badge are sized together, so neither is cut off in a small widget, and both fill a large one.
- **Fuel Level:** the themes' bars no longer predict laps, and *Fuel value placement* puts the percentage before, after or above the bar.
- **Available Tyres** are drawn as large as the widget allows, in as many rows as that takes.
- **Fastest Lap Banner:** the clock fills the left edge, in the look of each theme. **Race Flag** in Grand Prix TV: the colour runs from top to bottom. **Endurance:** the slanted stripe beside the car number is gone.
- **Service Stop, Penalty to Serve and Fuel Range** show their value alone, without a second line under it; several waiting penalties are counted before the time ("2 × 00:10.0").
- **The All-in-One cards are redesigned to be read from a distance:** Car Card, Timing Bar, Driver Dashboard, Pit & Service Card, Strategy Card, Sector Bar and Best Sectors. Each card is divided into tiles that fill it completely, every value as large as its tile allows, with a layout of its own for a small, a normal, a wide and a tall card, in the look of each widget theme.
- **You choose what the cards show.** On Car Card, Timing Bar, Driver Dashboard and Best Sectors every value is a list in *What to show*: lap times, gaps, laps or time to go, fuel, tyres, Push & Save, penalties, repairs, stint time, or nothing, which gives its room to the others. Cards in your layouts keep what they showed.
- **Pit & Service Card says what to do next** in large letters (pit for a penalty, repair, fuel or tyres, or stay out), and counts the stop down in the pits. **Strategy Card** sets the laps the fuel and tyres last against the laps to go.
- **The "Live" badge is gone** from the cards: a state shows only when it says something (in pits, retired, finished).
- **Sector Bar and Best Sectors** keep a line with the car's number and driver (*Car and driver*, can be switched off). A card that follows the race leader also takes the leader's colour when the lead changes.
- **More widgets redesigned in the same way,** with large values on tiles in the look of each theme: Race Info, Endurance Clock, Race Control Banner, Leaderboard, Heat List, Next Heat, Safety Car Target, Damage, Repair Timer, Car Failure, Balance of Power, Push & Save, Class, Class Position, Track Record, Stint Timeline and Race Lap Counter. Each shows a short label with every value; a title you type yourself takes the place of the first label.
- **Leaderboard:** the rows fill the widget, with the names of the columns above them (a switch), the place on its plate, the car's number and the fastest lap on purple. The device columns, the ghost car and the pace car keep their place. A row design of your own draws as before.
- **Heat List** marks the winner in the heat itself and shows every driver on the car's colour; **Next Heat** does the same; the **Stint Timeline** shows who drove how many laps, who drives now and who is next.
- **The Start, Pause, Stop, Yellow Flag and Red Flag buttons have an icon** in the colour of what they do, and fill with that colour while the flag is out.
- **Lap Times List:** up to 6 columns (was 3).
- **Endurance and Grand Prix TV names:** the number plate and the car-colour bar can be seen on a widget in its car colour, and the name starts right beside them at every size. **Endurance positions** no longer have the class-coloured stripe unless you switch it on. **Heritage positions** are a round plate with the car colour around it, no square behind it. **Grand Prix TV's Race Flag** has no red edge any more. **Gap to Leader** and **Lap Number** can be read on every car colour (the gap was red on a red car in Endurance and Heritage, the lap number grey).
- **The widget settings are reorganised.** The folders stay, but inside each are now subjects of one line that say how they are set ("Border: As the theme", "Columns: 4 shown"); one is open at a time. Seldom-used settings wait under *More settings*, a setting that depends on another appears when that one is on, and what does nothing for a widget is not shown. An amber dot marks what you changed, with *Back to standard* beside it. *Find a setting* knows the older names too.
- **Type the exact place and size of a widget** under *Arrange, Position and size*.
- **Copy and Paste the look take everything along.** They only copied the background, border, stripe, shape and spacing. Now the widget theme and its touches, fonts and text, glow, effects, slant, lap flash, number format and colour rules go too, and between two widgets of the same kind their colours and style. A copied widget theme's colours are no longer fixed on the other widget. The car, place, size, title text and what a widget shows stay.
- **Fuel Level with its value beside the bar:** the bar has its full thickness, and a widget with a slanted side keeps its figure clear of the slant. The editor no longer asks to enlarge it when there is room, and does say so when the figure is too small to read, in every theme.
- **Saved styles keep the whole look as well,** as Copy the look does: the widget theme and its touches, glow, effects, slant and the widget's own colours were left out, and a theme's colours were fixed on the widgets that used the style. A style never changes the colour rules, the decimals, a picture set, a row design, the car or what a widget shows.
- **The screens after a race are remade to be read from a few metres away.** Everything fits on one screen: the winner and at most three facts on top, under it one subject that fills the rest, with names and times as large as the number of cars allows. Buttons at the bottom right change the subject: *Result*, *Title fight*, *Photo finish* and *Race story*; in a break *Next heat*, the last heat, *Standings* and *The heats*. *Open in Results*, *Save a result card* and *Announce the result* are under *More*. All five looks keep their own style.
- **Made for a full grid.** From 12 cars on the result stands in two columns, so 20 cars fit without scrolling; with more than about 22 the list scrolls. Every row has the car's number on its colour, and so have the winner's helmet, the photo finish and the race story. The next heat shows its drivers as large tiles, and as small ones with the car number when there are more than eight.
- **The second screen shows every subject after a race in turn,** now with the photo finish too. A long list goes up and down by itself.
- **A gap counts penalties and corrections,** as the place already did, and the rounds of a Qualy Shootout show their best laps.
- **Removed widgets:** Driver Results Card, Starting Grid, Lap Validity and Ideal Lap. A layout that has one keeps working without it.
- **Grid's own widgets fill their widget too:** Speed Limits, Speed Limit, the Throttle widgets, the ghost car widgets, the oXigen rules and the Control Unit widgets had one fixed text size, so they ran out of a small widget and stayed tiny in a large one. Their text is now as large as fits, and the Control Unit widgets show each car in its own colour.
- **Faults the widget gallery showed, fixed:** titles and the green, amber and red of the timing hardware's widgets read on the background that is really drawn (a purple best lap, a red swap, a light theme, a car colour). Speed Limit no longer draws tiny in some themes; Held Cars and the other lists show whole rows, and say how many more there are when the widget is too small. Race Overview has a line of its own for the race, so its name, the lead and the fastest lap are not cut short. Head to Head fills its widget in Heritage and names keep their last letters. A delta widget's title and the record holder's name stop before the badge. Gap to Class Leader says "Leader", and the Jump Start says its name once.

## 1.1.4 — 2026-12-19

- **Scalextric Pro (ARC Pro): a third timing system.** Grid races the ARC Pro powerbase over Bluetooth, six cars by their car ID. The setup guide and App Settings › Timing Hardware › Scalextric Pro (ARC Pro) say what to do first (switch it on in digital mode, close the Scalextric app, and where to switch the power off if the link drops), then **Connect** or **No track at hand: a virtual one**. Grid shows the firmware (Bluetooth and base) and the controllers that are switched on; a powerbase in analogue mode, an ARC One and an ARC Air are refused. Home's **On the track** has a card per car ID whose controller is on; a car that joins during a race gets a row.
- **The power is Grid's.** Lap times come from the powerbase's clock (to 0.01 s). Grid runs the start lights with every car held at power 0, cuts the power under red, a pause and at the end of the race, halves it under yellow (the Safety Car's pace while it is out), and turns car control into each car's power: speed limits, Balance of Power, damage, a failure, driver levels. A stop-go holds the car at power 0 while the clock runs. **Stop all cars** beside the flags switches the power off at once, ahead of anything else.
- **A lost link does not stop the cars.** A red banner over the race screen, the full-screen view and the second screens says so, with **Reconnect**, and the race pauses. Grid reconnects by itself, stops every car first, counts the crossings the powerbase kept and waits for you to resume. After 1.5 s of silence the banner says the link is unstable.
- **Missed lap?** The powerbase keeps only each car's latest crossing, so a lap can be lost around a link drop. A lap far longer than the car's usual one gets a **Missed lap?** flag, and Race Control asks: **Add the missed lap** or **It was a slow lap**. Nothing changes the count until you decide.
- **Pit lane** on the device page: a pit zone after the line (a car that stops there for 2 s is in the pits), a pit lane around the powerbase (a pit stop counts as a lap) or none. Also on the page: **Car ID** programming (one car on the track, never during a race) and the capture log. The ghost car can be an ARC Pro car the powerbase drives at a low constant power.

- **oXigen: up to 20 cars per track.** Grid said one oXigen dongle could race 39 cars. Slot.it gives 20 per track (40 cars on 2 tracks with 2 dongles), so Grid now says 20, and Cars that race at once and the setup guide go up to 20. Any controller ID from 1 to 39 still works: in On the track, Car N is still controller N.

## 1.1.3 — 2026-12-15

- **The race screen follows the race.** In the built-in layouts Carrera 6+2 and Digital 8, each car's row slides to its place once the lights are out, so the leader's row is at the top: on the race screen, the full-screen view and second screens. Before the start the rows stay in car order; the ghost car and pace car rows stay where they are. Layouts you made yourself are not moved.
- **Sector Bar and Best Sectors: Follows.** A new setting picks what they show: the car they are set to, or the race leader (they change car when the lead changes). Carrera 6+2's Sector Bar now follows the leader.
- **Themed fuel bars drawn on the widget:** in Endurance, Night Race, Heritage and Grand Prix TV the fuel widget no longer shrinks a fixed picture with its own frame into the cell. The percentage, the laps left and the bar are drawn on the widget itself, sized to the cell (100 % and two-digit laps fit a narrow one), readable from across the room; low fuel shows the theme's warning colour and PIT, BOX or REFUEL. (From SlotForge Timing.)
- **Coloured times in Endurance and Heritage:** Heritage's typewriter ink no longer turns a coloured lap or sector time navy, and both light themes print the purple, green and yellow in darker shades on their white and paper cells, so they stay readable. Your own Timing Colours still win. (From SlotForge Timing.)

## 1.1.2 — 2026-12-14

### Sector widgets and Timing Colours (from SlotForge Timing 2.10.0)

- **Carrera: at most 3 sectors.** The Control Unit times the finish line and up to two Check Lanes, so a track has at most 3 sector times on Carrera, whatever its Number of sectors says (a track set to 12 showed 12 columns that could never fill). While the timing hardware is the Control Unit, the track form offers 3; other devices keep up to 12 for the Race Director's "last seen in sector N".

- **Sector Bar** (All-in-One): a car's lap sector by sector from the Carrera Check Lanes, the sector being driven dashed with a bar against the car's best of it, and the last lap with its gap to the best lap. It replaces the **Sector Times** widget, and the built-in **Carrera 6+2** layout has it below the ghost and pace car rows.
- **Best Sectors** (a car's best of each sector, the ideal lap they add up to and the time still to find) and **Sector Tower** (every car in race order with the sectors of its lap), in every widget theme. A tile or column for each sector of the track (1 to 12).
- **Sectors** folder, after Lap Times and Records: **Sector** and **Best Sector** (pick the sector in the widget's settings) and **Ideal Lap**.
- **The colours:** purple the session's best sector, green the car's own best, yellow slower, grey no time (not driven yet, or a missed Check Lane: never yellow). The ghost car, the pace car and a disqualified car never set the session's best.
- **Timing Colours** in Widget Settings, after Lap Highlights: each widget theme's own shades, or **My colours** (four colours to pick), for the layout or the widgets you choose. The Driver Dashboard's last-laps bars and the Lap Times List's coloured lap use them too.
- Without sector times (oXigen, or a track without Check Lanes) the sector cards say so in one line. Second screens show the sectors too.

### Slot.it oXigen: Connect finds the dongle

- **Connect without a COM port:** the setup guide's Timing hardware step says what to do first (plug in the blue dongle O204b, switch a controller on, close the Slot.it software) and **Connect** finds the dongle by itself by its own USB ID, with its firmware and the controllers that are switched on. Nothing found: a checklist, **Try again**, or **Choose it myself** (the list of ports). App Settings › Timing Hardware › oXigen dongle has the same **Connect**; the port list is behind **Choose it myself**.

## 1.1.1 — 2026-12-14

### Slot.it oXigen: the controllers on the track

- **On the track (Home):** in a race, a timed race, a practice or a qualifying, a card for every controller the dongle reports, the moment it is switched on: Car N is controller N. Each card shows what the controller says (on the track, in the pit lane, switched on but not on the track yet), its laps and a low battery, with a driver, a car and a driver level (Kid, Rookie, Club, Pro) to pick. A controller without a driver is marked **New** and races as **Controller N**. A controller that was switched off keeps a greyed "last seen" card for ten minutes. From 9 controllers the same list is a compact table, a row each. No Pair button: switching a controller on is enough.
- **Find your card:** a press of a button on a controller (the round button, an arrow or the track call) lights its card or row for a few seconds.
- **Remembered:** the driver, car and level of each controller are offered again next time. A card can be prepared for a controller that is not on yet, from a chip or the list; **Leave out** takes one off Home until it is switched on or drives again. The ghost car's controller is a chip, never a car.
- **Start race:** every controller that is switched on races, and every prepared card.
- **Controllers that join:** a controller that is switched on or drives a lap during a session joins it at once (as on Carrera, with **Joined lap**); no lap is dropped any more. Its laps count from its first crossing, whatever lap total the controller brought from practice, and it gets its driver level, minimum lap time, brakes, pit-lane speed and speed limits at once.
- **The number of cars comes from the dongle:** in these races the grid is the dongle's controllers, not the track's lanes; "Cars that race at once" stays an optional limit. The built-in race screen has a row for each car in the race (a leaderboard from 9 cars).
- **Setup guide:** the step after the hardware is **On the track**: switch the controllers on and they appear. Heats, Swap Seats, teams, Multi-Class and Time Tokens keep their own Home and pairing.

## 1.1.0 — 2026-12-14

### Carrera Digital: anyone can hop in

- **Connect without a COM port:** the setup guide and App Settings › Timing Hardware › Carrera Control Unit ask once how the Control Unit is connected, **USB cable** (PC-Unit 30349) or **Bluetooth** (AppConnect 30369), and **Connect** finds it by itself: the one port of the PC-Unit's chip is picked without a list, AppConnect by its scan, and the Control Unit is proven by its firmware version. Nothing found: a checklist, **Try again**, or **Choose it myself** (the list of ports). The cable reconnects by itself next time.
- **On the track (Home):** a card for every address the Control Unit has seen crossing the line, live (seen when, laps), with a driver and a car to pick; a new car is marked **New**; a card prepared for an address waits greyed until that car shows; the other addresses, the ghost car (7) and the pace car (8) are chips. A car without a driver races as **Address N**. Who drove which address is offered again. Start race takes every car on the track; Car N is address N.
- **Cars that hop in:** a car that crosses the line during a session joins it at once, timed from that crossing, with a **Joined lap** tag. Race Control names its driver and car on its card. Race Setup › The race › **A car that joins during a race**: races with its laps (the default; practice always), classified after the others, or timed and not classified. The results, the review, the race report, the second screens and the championship points know the lap it joined.
- **No ignore mask:** Grid no longer tells the Control Unit to ignore the addresses that were not on Home, so no car is ever left untimed without a word.
- **The number of cars comes from the Control Unit:** its six driver addresses, whatever the track's lanes (they only draw the track); "Cars that race at once" stays an optional limit. The built-in Carrera race screen has a row for each car in the race only, and a car slot without a car draws nothing on any race screen, Live Race or second screen.

## 1.0.0 — 2026-12-14

The first release of **SlotForge Grid**, the race manager for digital slot racing. Compared with SlotForge Timing 2.7.0, from which it was forked:

### Digital timing hardware

- **Slot.it oXigen:** the blue dongle (firmware 4.13 or later) with up to 20 cars (controller IDs 1–39). Laps from each car's own lap count with the dongle's lap times; a lap the radio missed is counted without a time and said. Grid sends the race state to the cars (Start, pause, red and yellow flag, the end of the race), and stops them when the app closes or the link is lost. The pit-lane lap rule, the speed under a yellow flag and the laps driven in a pause are settings of the dongle page.
- **Carrera Digital 124/132:** the Control Unit by the PC-Unit (serial) or by **AppConnect over Bluetooth**, with up to 6 cars plus the ghost car (7) and the pace car (8). The Control Unit runs the start lights and the race follows them; crossings are timed by its own clock; Grid presses START and PACE CAR. Fuel from the Control Unit or from Grid, with a warning before the start when the fuel mode does not match.
- **Program a car (Carrera)** from the Garage: speed, brake and tank.
- **The Position Tower and lap display** show the race's positions and the leader's lap.
- **Sector times** from the Carrera Check Lanes: the Sector Times widget, best sectors and the theoretical best lap, kept with every result (also per heat) and on a page of the race report.
- A **virtual dongle** and a **virtual Control Unit** on the device pages, to try everything without a track; one COM port picker for every device; the capture log of each device behind *Diagnostics*.
- The minimum lap time: the oXigen dongle holds short laps; the race keeps an 800 ms floor for device laps.

### Up to 39 cars

- Room for **39 car slots**: every row on Home is a car (Car 1, Car 2 …), with the controller or car address that drives it. The grid is the cars that race at once, not the lanes; "Car 3" wherever the screens said "Lane 3".
- Race screens, the Leaderboard, Race Over, results, the PDF race report and Live Race for more than 8 cars. Every car is shown by its **number in its colour** (the car roundel); from car 21 the colours come back with stripes and a ring.
- **The car table** for more than 8 cars, with a **filter strip** for 9 to 39 cars (state, class, driver, number); car numbers by keyboard for more than 9 cars.
- The Circuit artwork and the charts show every car on one route, in its roundel colour.

### Car control, pairing, ghost and pace car

- **Controller pairing** on Home and in the setup guide: Pair, then a button on the oXigen controller, or the Carrera address. Red and amber marks for a shared, missing or unseen controller; the Home cards *Controllers & batteries* and *Dongle / Control Unit*.
- **Car control (oXigen):** damage, failures, an empty tank and Balance of Power slow the car itself, each with its reason in the race log, and the speed-limit calls hear it.
- **Ghost car:** Beat the Ghost, Pacer and the Smart ghost. On oXigen a linked controller at a speed corrected every lap; on Carrera the ghost car 7, with its speed as a level 1–15 that Grid learns per track and names for programming; host throttle on firmware 3.38/3.39.
- **The Carrera pace car** goes out under a yellow flag and keeps its state across a reconnect.
- Widgets: **Ghost Car**, **Ghost vs the Field** and **You vs the Ghost**.

### Flags, calls and incidents

- **The Track Call per device:** an oXigen controller's call names the car on Race Control; on a Carrera track the call goes through the flags. Only the same controller escalates to red, and under red only the Race Director lifts it.
- **Carrera track power:** the same flag words on every screen; under red, a pause or the power off the pace car comes out.
- **Controller incidents** per car (deslots, resets, link drops, battery warnings, missed laps, pit-lane visits, calls, speed limits), saved with every result and every heat, added up in the statistics and on a page of the race report.
- **oXigen deslots** come from the car leaving the slot; they feed the Damage System.
- **Service Stop on a device:** the device's pit lane drives the held stop; the pit button is now *Pit lane in/out* and never makes a lap.

### More from the hardware

- **oXigen speed:** driver levels (Kid, Rookie, Club, Pro) cap each car; brakes, pit-lane speed and a minimum speed per car; fuel weight; push-to-pass; a soft restart; the automatic Track Call.
- **Trigger use and lane changes** for every driver: how much of the lap was flat out, the lifts a lap and the lane changes, in the results, the race report and the statistics; Throttle widgets and a Throttle column on the Leaderboard.
- **Carrera:** the Control Unit's start, levels and tank as its firmware 3.39 handles them, a host-throttle pit limiter, and every Control Unit setting reachable from Grid.

### Race systems built around the hardware

- **One incident ledger per car** that every race system reads: deslots, pit-lane visits, calls and speed limits.
- **Deslots** become damage and penalty points; several cars off together bring out an **automatic Safety Car**; a deslot in the pit lane counts for nothing.
- **Weather and tyres** lower the grip, and with car control the cars go slower in the wet; **fuel** follows the trigger; **failures** slow or stop the car until it is repaired; **penalties** become a slow-down or a drive-through the car serves.
- **Rookie protection:** a Rookie starts at 75 % and earns up to 88 % with clean laps, a Kid stays within the Kid level; deslots cost them less.
- **Balance of Power on Carrera** through the speed levels, and Multi-Class caps per class.
- A car's hold reaches the oXigen dongle first, before any other command.

### Screens and words

- **Device fields** on the Live Race Leaderboard: controller or address, link, battery, pit, speed limit and fuel, with rows for the ghost and pace car.
- The **digital race calls** in the audio sets; `{carno}` says the car number on screen, not the controller.
- **Home:** the starting grid from qualifying instead of a lane choice.
- **Solo** is single-car practice; heats are planned by cars; finals without lane picks; Swap Seats, Time Tokens and the Qualy Shootout without lanes.
- The wording speaks of car, pit lane and device instead of lane, sensor and relay.
- The app identity: SlotForge Grid, the G-track icon, the bolt-T and GRID wordmark (also in the startup window), and the slogan **FULL GRID. FULL CONTROL.**
- The race screen with 39 cars: the leaderboard keeps its size while only its times change, so the screen stays smooth.
- **Controller incidents** count only what happened in the race (damage, a failure, an empty tank, a penalty, the Race Director); a driver's level or rookie protection is no incident.

### Data and plugins

- **The shared library** with SlotForge Timing and Paddock: Grid signs as SlotForge Grid, keeps only its own races, and does not adopt Timing's history.
- A race opened from Results is Grid's own full copy, with every device column, also after the shared library accepted it.
- **Import from SlotForge Timing:** drivers, teams, classes, cars, tracks (with one length), race systems, pictures, sounds and layouts. Timing's race setups, lane rotations, championships and results are left out, and Timing's backups are not restored.
- Grid's own export and backup formats.
- **Plugin Display API 2** (any of the 39 cars, with what the device reported) and the digital **Rules API** (deslots, resets, link drops, pit lane, speed limit). Content packs and plugins made for SlotForge Timing 2.7 install in Grid.

### Removed

- The analogue timing hardware: SlotForge Mega, the Arduino boxes, the Trackmate, the parallel port, DS Electronics and the timing-driver plugins.
- Lane rotation and the Rotation Setups tab.
- Lane lengths: every car drives the one track length.
- The lane-based statistics and the lane verdict of the track statistics.
- The sensor test (Lane Check).
- *Track power when a race starts* in the race setup.

---

Forked from SlotForge Timing 2.7.0; its history is in the SlotForge Timing changelog.
