# Race-night hardware tests

**SlotForge Grid 1.0.0.** Grid's oXigen and Carrera support is tested against its virtual dongle, its virtual Control Unit and recorded data. This sheet is what only real hardware can answer. It merges the hardware checklists of the oXigen and Carrera research (their test numbers are given with each test) into the order you would work at the track, through Grid itself: no other software is needed.

A printable version: [race-night-hardware-tests.html](race-night-hardware-tests.html) (A4).

**How to use it:** do the setup, then the block of the set on the track. *Must* tests first if time is short (oXigen about 1¼ h, Carrera about 1½ h). For every test: press **Clear** in the Monitor, do it, watch, **Save log** under the test number, tick the result and write a note.

## Collecting the logs

**The capture log of the device** (one per test):

1. Open **App Settings → Timing Hardware** and click the device: **oXigen dongle** or **Carrera Control Unit**.
2. Under the big card of the device, switch **Diagnostics** on (*the raw data and the saved logs*). A **Monitor** tab appears with the other tabs of the page.
3. Open **Monitor**. Press **Clear** just before each test, so every log holds one test.
4. oXigen: at every hand action, type a short note in **Note for the log** (for example `O3 pushed car 1 over the line`) and press **Add note** or Enter. The Carrera page has no note field: write the clock time on this sheet instead.
5. After the test press **Save log** and save it under the test number, for example `O3_pause.txt` (the suggested names are `oxigen-dongle-capture-log.txt` and `carrera-control-unit-capture-log.txt`). **Copy log** puts the same text on the clipboard.

- The log is kept in memory only: save it before you close Grid. It survives a disconnect until you press Clear.
- It keeps the last 20,000 lines (the page shows the last 500); older lines are dropped and counted at the top of the file as *Omitted log lines*. Save long tests in time.
- The Carrera log leaves out the polls and the status replies that did not change; the oXigen log has every frame both ways.

**The diagnostics file** (once, at the end):

1. At the end of the night, before you close Grid: **App Settings → Updates and help → Diagnostics → Save diagnostics…**
2. Keep the suggested name (`SlotForge-Grid-diagnostics-<date>-<time>.txt`, in Documents) and press Save. It holds the app and system versions, the timing hardware and connection, the settings without passwords or names, and the recent errors.
3. Save the results of the test races too (the Director's Final Check → **Finalize**): the controller incidents and the race log are kept with them.

**Sending:** Put the capture logs, the diagnostics file and this sheet (or a photo of it) in one folder, zip it and send it to me. Read the files first if you like: they hold no passwords.

## Setup

### S1 · Bring

- The laptop with **SlotForge Grid 1.0.0** and its charger; a USB extension cable (for O10).
- oXigen: the **blue O204b dongle**, at least **2 controllers and 2 cars** paired as controller IDs 1 and 2 (more controllers for O9), a track with the finish-line magnet and a **pit lane with pit magnets**.
- Carrera: the **Control Unit 30352**, the **PC-Unit 30349**, the **AppConnect 30369**, at least **2 cars** programmed to addresses 1 and 2, the **pit-lane adapter**, a **Check Lane** if you have one, a **Position Tower** if you have one, and the Control Unit manual (for programming the ghost and pace car).
- A pen, this sheet, and a phone to film the start lights and a ghost lap.

### S2 · Safety first

- Keep a hand on the track power switch during every test.
- oXigen: **never close Grid or unplug the dongle while the cars are running**: the dongle keeps the last state it was sent (O8 checks this only with the cars stopped).
- Carrera: plug the PC-Unit into the Control Unit's PC socket only; never a plain RS-232 adapter. The PC-Unit and AppConnect share one socket: one at a time. **Do not update the Control Unit firmware** for these tests.
- Close the Slot.it software, PC Lap Counter, SmartRace and the Carrera app: only one program can use the device.

### S3 · Prepare Grid

- Track: in Database → Tracks, the track with its length (and for Carrera with Check Lanes, its number of **Sectors**).
- Two drivers and two cars, and a **Race Setup** of the kind *Race*, 10 laps, nothing else switched on. Make a second one with **Car control** on and **Balance of Power** switched on (for O5 and O7).
- Connect the device (O1 or C1) and switch **Diagnostics** on (see *Collecting the logs*).
- On **Home → Start a race**, put the two drivers on Car 1 and Car 2 and check the pairing: no red, and both cars turn green once they have crossed the line.

## oXigen

### [ ] O1 · Identify the set

*Must · 10 min · from oXigen T0, T8*

**Do**

1. App Settings → Timing Hardware → **oXigen dongle** → **Find the dongle**, choose the port *USB 1FEE:0002*, then **Connect**.
2. Before you switch any controller on, watch the Monitor for a minute. Then switch the controllers on one by one.
3. In the controller's pairing menu, find the **highest controller ID** it lets you choose.

**Watch**

- The Connection tab: *dongle firmware x.xx*.
- The **Cars** tab: every controller with its **Firmware** column (controller and car firmware).
- Whether records arrive with no controller switched on.

**What it means**

- Below 4.13 Grid refuses the dongle: update it first. *ACTIVENOT* in the message means the dongle is not activated: contact Slot.it.
- The highest ID is the real car limit (Slot.it says 20; Grid accepts 1–39).

**Write down:** Dongle firmware · controller/car firmware · records with no controller? · highest ID

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O2 · The first crossing

*Must · 5 min · from oXigen T9*

**Do**

1. Park car 1 half a lap before the finish line. Start the 10-lap race in Grid and drive over the line.

**Watch**

- The race screen after the first crossing: lap 1 with a time, or the start of timing only.
- In the log: the first lap record of car 1 (lap total 1, and its lap time).

**What it means**

- Lap total 1 with the time since Start is what Grid expects. Anything else: note it, and keep the log.

**Write down:** Lap total and time of the first crossing

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O3 · Laps during a pause and after a stop

*Must · 15 min · from oXigen T4*

**Do**

1. Start the race and drive car 1 for 3 laps.
2. Press **Space** (pause). **Push car 1 over the line by hand** twice, about 20 s apart (a note each time). Wait 60 s in all.
3. Press **Space** again (resume) and drive 2 laps.
4. Stop the race (**S**). Push car 1 over the line once. Wait 20 s, then start a new race and drive 1 lap.

**Watch**

- During the pause: does the **Laps** column of the Cars tab go up at once, only at the resume (all together), or never? What does the race screen say about laps in the pause?
- The first lap after the resume: about its real time, or 60 s longer (the dongle's clock ran on in the pause)?
- The new race: do laps start again from 0, and is the lap pushed during the stop gone?

**What it means**

- This decides the default of *Laps driven while the race is paused* (dongle page → Race).
- A first lap 60 s too long after a pause means Grid must stop its clock mapping during a pause: tell me.

**Write down:** Pause laps: at once / at resume / never · first lap after resume · new race from 0?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O4 · The race reaches the cars

*Must · 10 min · from Grid race control*

**Do**

1. Race with cars 1 and 2. Press **Y** (yellow flag), then **Y** again; **R** (red flag), then resume; let the race finish.
2. Press a controller's **call button** once during the race.

**Watch**

- Start runs the cars; yellow slows them to the pace speed (dongle page → *Maximum speed under a yellow flag*); red stops them where they are; the finish stops them.
- The call: Race Control names the car of that controller.

**What it means**

- A car that does not obey the state, or a call that names the wrong car: stop and keep the log.

**Write down:** Start · yellow · red · finish · call names the right car?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O5 · Car control: the speed limit of one car

*Should · 20 min · from oXigen T5*

**Do**

1. Race with the setup that has **Car control** on. On the Race Director, give car 1 a limit: **Hinder** (Balance of Power) on its card or row.
2. Keep racing for a minute. Switch car 1's controller **off and on** while it is limited.
3. Lift the limit. Then finish the race and start a new one.
4. Optional: set the dongle page's *Maximum speed while racing* to about 200 and limit car 1 again.

**Watch**

- Car 1 really slows down and stays slow; the Live Race Leaderboard shows it in the device field **Limit**, with the reason (switch the field on under Customize → Device).
- After the controller was off and on: is the limit still there?
- After lifting it, and in the new race: full speed again.
- Optional: is the car's limit a share of the dongle's maximum speed, or a second cap on top?

**What it means**

- Grid sends every limit again every few seconds, so a lost limit should come back by itself within about 2 s. If it does not, tell me.

**Write down:** Slows? · after off/on · cleared? · share or cap

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O6 · The pit lane

*Must · 30 min · from oXigen T10*

**Do**

1. On the dongle page → Race, set **Laps in the pit lane** to each of its three choices in turn: *Count at the pit entry*, *Count at the pit exit*, *Do not count*.
2. For each: race, drive car 1 **through the pit lane 3 times** and **round the track 2 times**, with a note at every pit pass.

**Watch**

- The lap count after each pit pass, and whether it went up at the pit **entry** or the pit **exit** (compare with *In pit* in the Cars tab).

**What it means**

- Grid expects: entry counts at the entry, exit counts at the exit, *Do not count* never counts. *Count at the pit exit* is marked "not yet checked on hardware" until this test.
- The other way round means this firmware follows the older spec: tell me.

| Choice | Pit pass counted? | At entry or exit? |
| --- | --- | --- |
| Count at the pit entry |   |   |
| Count at the pit exit |   |   |
| Do not count |   |   |

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O7 · The ghost car

*Should · 25 min · from oXigen T5b, T5c*

**Do**

1. Race Setup (Practice) → **Car control** → **Ghost car**: *Beat the Ghost*; *What drives the ghost*: *A real car on the timing hardware*; *oXigen: controller of the ghost car*: a third controller, switched on and **not touched**. Keep the safe speed.
2. Start. Let the ghost drive 10 laps. Pause, resume, red flag, finish.
3. Then the same with *Smart ghost*.

**Watch**

- The ghost drives by itself. Its lap times, lap by lap: do they settle near the ghost lap time?
- Does it change lanes, and where?
- Pause and red: does it stop at once? The finish: does it stop?
- Film one lap: how far does the car travel between a speed change and the car reacting?

**What it means**

- A ghost that never moves, never settles or does not stop at once: keep the log and the film. The lap times set the starting values of the ghost loop.

**Write down:** Drives? · lap times · lane changes · stops at once?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O8 · A lost dongle, with the cars stopped

*Must · 5 min · from oXigen T12*

**Do**

1. Start a race and **pause** it: the cars stand still.
2. **Unplug the dongle.** Pull the trigger of controller 1.
3. Plug the dongle back in.
4. **Never do this with the cars running.**

**Watch**

- Car 1 stays stopped when you pull the trigger.
- Grid says the connection was lost, and reconnects by itself (every 2 s, and when the USB port is plugged in). The race stays stopped until you restart it.

**What it means**

- A car that drives with the dongle unplugged: stop the track power and tell me at once.

**Write down:** Car stays stopped? · reconnects by itself?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O9 · Many controllers

*Optional · 10 min · from oXigen T8b*

**Do**

1. With 1, 2, 4 and then all your controllers switched on (cars on the track or not), wait 2 minutes each; save one log per step.

**Watch**

- The Cars tab, **Last seen**: about 0.3 s for every controller, or longer with more controllers?

**What it means**

- How far towards 20 cars the laps still arrive in time.

**Write down:** Last seen with 1 / 2 / 4 / all

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O10 · A weak radio link

*Should · 15 min · from oXigen T11*

**Do**

1. Race car 1 for 5 minutes normally. Then put the dongle on the extension cable, far from the track or behind a metal object, and race 10 minutes more.

**Watch**

- The Cars tab: *doubtful records*, *resets* and *Offline*. The race screen: laps counted without a time.

**What it means**

- Every doubtful record is a real case for Grid's glitch filter: keep the log, even if nothing looks wrong.

**Write down:** Doubtful records · resets · laps without a time

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O11 · A long run

*Optional · 35 min · from oXigen T1, T3*

**Do**

1. A 30-minute race with car 1 driving steadily (a club race is fine). At some point drive cars 1 and 2 **across the line together** five times.
2. Save the log at the end.

**Watch**

- Nothing to judge at the track: the log shows the dongle's clock against the computer's.

**What it means**

- I work out the tick rate and the drift. Within ±0.3% nothing changes.

**Write down:** Laps driven · log saved

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

## oXigen speed and per-car settings

These need **Car control** on and a race on oXigen. Grid marks each one on screen as "waits for a hardware test" with the test number of the research checklist.

### [ ] OS1 · Brakes (command 5)

*Must · 15 min · from oXigen T15*

**Do**

1. Race setup with **Car control** on. On Race Control open the **Car control** folder, choose car 1 and set **Brake** to 40 %. Drive full speed down the straight and let the trigger go at a mark; note where the car stops.
2. Set Brake back to 100 % and repeat. Then set **Brakes of every car** to 60 % with car 1 at 40 %.

**Watch**

- How much further the car rolls at 40 % than at 100 %.
- With every car at 60 % and car 1 at 40 %: car 1 brakes like 40 % (the lower wins).

**What it means**

- Grid sends the brake as a percentage of 255. If 40 % changes nothing you can feel, the brake effects (a brake failure, a wet track) need bigger numbers: tell me.

**Write down:** Distance at 40 % / 100 % · the lower wins?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] OS2 · The car panel: pit-lane speed of one car

*Should · 15 min · from oXigen T23, T14*

**Do**

1. On Race Control, Car control, give car 3 a **Pit-lane speed** of 40 %. Drive car 3 and car 1 through the pit lane.
2. Set car 3 to 25 %, then **Back to the driver**, and drive through again.

**Watch**

- Car 3 slows only between the pit magnets; car 1 does not.
- After Back to the driver: car 3 at full speed in the pit lane again.

**What it means**

- The other oXigen tests check the pit limit for every car; this one checks a car of its own (command 1 for one controller).

**Write down:** Car 3 slow in the pits only? · cleared?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] OS3 · Five commands per car

*Should · 15 min · from oXigen T22*

**Do**

1. Race with Car control on and a track minimum lap time set. On Race Control give car 1 a top speed (80 %), a minimum speed (20 %), a brake (70 %) and a pit-lane speed (40 %): with the minimum lap time that is five.
2. Now set Brakes of every car to 60 %. Then press Back to the driver and set the four values again.
3. Stop the race and start a new one.

**Watch**

- The car panel shows **5 of 5** slots. Does each value still work on the car?
- After Back to the driver: do the values come back when set again (the slots are kept until the next start)?
- In the new race: full speed and no minimum speed.

**What it means**

- The dongle keeps at most five different commands per car until the next start; Grid counts them and names a car that would need a sixth. This test shows whether the dongle really drops the sixth and whether a value set back to normal frees a slot.

**Write down:** Five work? · sixth dropped? · new race clean?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] OS4 · Speed back gradually after a yellow

*Should · 10 min · from oXigen T21*

**Do**

1. Race setup, Start and flags: **After a yellow or red flag: seconds back to full speed** = 3. Race car 1 at full trigger, call a yellow, then green.

**Watch**

- After green, the car speeds up over about 3 seconds, smoothly, not in jumps.
- The log shows the maximum speed climbing every 50 ms.

**What it means**

- If the car stutters, the dongle loses frames sent this fast: tell me and keep the log.

**Write down:** Smooth? · about 3 s?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] OS5 · A traffic car and a forced lane change

*Optional · 15 min · from oXigen T24, T19*

**Do**

1. A car on the track with its controller on but nobody holding the trigger. On Race Control give it a **Minimum speed** of 30 %.
2. With the minimum speed on, choose **Force ↑**, then **Force ↓**, then **The driver's**.

**Watch**

- The car drives itself at 30 % and keeps going round.
- Which arrow takes it into which lane at the next lane changer.

**What it means**

- The protocol says only "arrow up / down"; which side that is depends on the lane changers. Write it down so the words on the panel can say left or right.

**Write down:** Drives itself? · ↑ goes … · ↓ goes …

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] OS6 · Fuel from the trigger

*Optional · 10 min · from oXigen b7 (overview O10)*

**Do**

1. Race setup with a Fuel System and **Fuel use follows the trigger** on. Drive car 1 five laps flat out, then five laps easing off early.

**Watch**

- The fuel per lap is higher on the flat-out laps than on the easy ones.

**What it means**

- The dongle reports the mean of the trigger in every record; Grid takes the mean of a lap. A lap at 75 % trigger uses the normal fuel, flat out 120 %.

**Write down:** Fuel per lap flat out / easy

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

## Carrera Digital

### [ ] C1 · Identify the set

*Must · 10 min · from Carrera T0*

**Do**

1. App Settings → Timing Hardware → **Carrera Control Unit** → *Cable (PC-Unit 30349)* → **Find the port (PC-Unit)**, then **Connect**.

**Watch**

- The Connection tab: *Firmware 5339: hardware 5, version 3.39* (or yours), and what it supports.

**What it means**

- 3.37 or later is needed for the Check Lanes, 3.38 or 3.39 for host throttle (C10). An *8xxx* version is hardware 8: the Position Tower words are ignored.

**Write down:** Firmware · hardware

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C2 · Start lights and a jump start

*Must · 15 min · from Carrera T7*

**Do**

1. Start the race in Grid (Space). Film the Control Unit's lights and the race screen together.
2. Run the start again and **pull car 1's trigger before the lights go out**.
3. Then press **START on the Control Unit itself**, before a race and during one.

**Watch**

- The lights come on one by one and go out; the race starts at the Control Unit's GO, and lap 1 has a sensible time.
- The jump start: Grid says *jump start* (without the car). Does pressing Start in Grid run the lights again?
- START on the Control Unit: before a race it starts Grid's countdown; during a race Grid does what the setup says (*START pressed on the Control Unit during a race*: say it, pause or red).

**What it means**

- A race that starts before or long after the lights, or a restart that hangs after a jump start: keep the log and the film.

**Write down:** Start follows the lights? · jump start said? · restart works? · START on the CU

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C3 · Yellow, red and the track power

*Must · 15 min · from Carrera T6, T11b step 4*

**Do**

1. Race with cars 1 and 2. Press **Y**, then **Y** again.
2. Press **R** (red flag), then resume.
3. During the race, press **START on the Control Unit once** (the start-light hold), then START again to run the lights.
4. If you have them on the track, watch the ghost and pace car during all of this.

**Watch**

- Yellow and red: Grid presses PACE CAR. Does the pace car come out? Do the driver cars keep their power?
- START once: do **all cars lose power at once** (all red)? Does the Control Unit's clock reset (look at the first lap after the restart)? Are the tanks refilled?
- START again: countdown, then GO, and the race goes on.
- Do the ghost and pace car stop too?

**What it means**

- If START cleanly stops every car and the restart works, the race setup choice *Under red the Control Unit: Power off: hold START* can be enabled. It is shown but unavailable now ("Power off waits for hardware test T6").
- Until then, under red and pause the cars keep power and must be stopped at the track.

**Write down:** Pace car out? · power cut by START? · clock reset? · tanks refilled? · ghost/pace stop?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C4 · A pause: the clock and the fuel

*Should · 10 min · from Carrera T8*

**Do**

1. Switch fuel mode on at the Control Unit (pit-lane adapter connected). On the device page → Race choose *The fuel of the Control Unit*. Race a few laps until the fuel drops (Cars tab, **Fuel**).
2. Pause with **Space** for 30 s, then resume.
3. Switch the Control Unit's fuel mode off by hand before the next start.

**Watch**

- After the resume: is the first lap 30 s too long (the clock ran on)? Were the tanks refilled?
- Before the next start: does Grid warn that the fuel mode does not match?

**What it means**

- Tells how Grid must treat the clock and the fuel across a pause.

**Write down:** Clock ran on? · refilled? · warning shown?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C5 · The pit lane

*Must · 20 min · from Carrera T9*

**Do**

1. Race. Drive car 1 into the pit lane, stop, then leave. Do it 3 times.
2. Drive a car that stops **before** the pit sensor.
3. With the Control Unit's fuel: run car 1's tank empty and drive over the finish line.

**Watch**

- The Cars tab, **Pit lane**: when it switches on and off (does leaving need more than half throttle?).
- Is a lap counted by the pit sensor, on top of the finish line (a lap counted twice)?
- No pit for the car that stopped before the sensor.
- The empty-tank crossing: counted or not?

**What it means**

- Decides how Grid avoids a pit lap counted twice, and how it treats empty-tank laps.

**Write down:** Pit on/off · pit lap counted twice? · empty tank counted?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C6 · The memory of 8 crossings

*Must · 10 min · from Carrera T4*

**Do**

1. Race with cars 1 and 2. **Pull the PC-Unit's USB plug** for about 30 s while both cars drive about 6 laps each (12 crossings). Write down how many laps each car drove.
2. Plug it back in.

**Watch**

- Grid stops the race (red flag) and reconnects by itself. Does the race screen say laps may have been lost?
- How many of the crossings came through after the reconnect (expected: the last 8)?

**What it means**

- Confirms why Grid must never stop asking the Control Unit, and that a lost link is said, never silent.

**Write down:** Laps driven · laps counted after reconnect · message shown?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C7 · Side by side, and the Check Lanes

*Should · 10 min · from Carrera T10*

**Do**

1. Drive cars 1 and 2 **across the line side by side** five times.
2. With a Check Lane: race 5 laps with the **Sector Times** widget on the race screen; once, drive past the Check Lane in a way it misses the car (if you can).

**Watch**

- Both cars get every lap.
- The sector times appear for every lap; a missed Check Lane leaves only the two sectors around it without a time.

**What it means**

- A lap lost side by side, or sectors in the wrong order: keep the log.

**Write down:** Both counted 5×? · sectors right? · missed Check Lane

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C8 · The ghost car (address 7)

*Should · 20 min · from Carrera T11b*

**Do**

1. Program a car as the ghost car on the Control Unit (CODE twice, the lane button, wait for the blinking lights, hold the trigger at a level, the lane button again). Write down the level.
2. Race Setup (Practice) → **Car control** → **Ghost car**: *Beat the Ghost*; *A real car on the timing hardware*; *Carrera: the ghost car (address 7)*; enter the level under *Ghost car speed now* (or *Not sure*).
3. Run 10 laps. Then program the level Grid advises and run 5 laps more.

**Watch**

- Its laps arrive as address 7 (Cars tab). Does it change lanes by itself?
- After 3 clean laps the setup, the Ghost Car widget and Race Control name a level to program, and how sure (*Rough*, *Fair*, *Good*).
- With the advised level: is the lap time near the ghost lap time?

**What it means**

- Checks Grid's table of level against lap time. If the advised level is far off, write down level and lap time pairs.

**Write down:** Level set · laps as 7? · advised level · lap time after

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C9 · The pace car (address 8)

*Should · 10 min · from Carrera T11b*

**Do**

1. Program a car as the pace car (address 8) and put it in the pit lane. Race, press **Y**, wait two laps, press **Y** again.

**Watch**

- It leaves the pit lane under yellow, its laps arrive as address 8, and it goes back in after yellow. Are the driver cars slowed while it is out?

**What it means**

- A pace car that does not come out, or that stays out: keep the log.

**Write down:** Comes out? · returns? · drivers slowed?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C10 · Host throttle (firmware 3.38/3.39 only)

*Should · 25 min · from Carrera T11c*

**Do**

1. **On a bench first, with the car lifted.** Unplug the controller of address 2.
2. Race Setup (Practice) → **Ghost car**: *Smart ghost*; *A real car on the timing hardware*; *Carrera: A car under host throttle*, on address 2. Start.
3. Pause, resume, then leave the race. Plug the controller in during the race and pull its trigger.
4. Then on the track, 5 laps. Press START on the Control Unit during it.

**Watch**

- The wheels turn while the race runs and stop within about 1 s after a pause, and when you leave the race.
- The plugged-in controller is ignored while Grid drives, and drives again after the race.
- On the track: lap times and whether it changes lanes. START on the Control Unit stops it.

**What it means**

- The help says this is untested: a car that does not stop within 1 s is a safety problem, tell me before using it on the track.
- **Also answers: can Grid limit the speed in the Carrera pit lane?** The Control Unit has no pit-lane speed limit and no exit sensor (the pit bit clears when the driver opens the throttle past about half). If the plugged-in controller is ignored while Grid drives, Grid could take a car over at the pit-lane entry, drive it through at a fixed slow speed and hand it back. That would make a pit-lane limiter and properly policed drive-through penalties possible on Carrera.
- **Extra step if time allows:** with the controller plugged in, while Grid drives address 2, let the driver pull the trigger hard. Then end Grid's control mid-lap. Does the driver get the car back at once, without a jump in speed?

**Write down:** Stops within 1 s? · controller ignored? · lap times · START stops it? · hand-back clean (no jump)?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C11 · Programming a car from the Garage

*Optional · 10 min · from Carrera protocol [?]*

**Do**

1. Garage → a Carrera car → **More** → **Program car (Carrera)**, with only that car on the track. Write a speed level of 5, then 10.

**Watch**

- What level the Control Unit itself shows for that car afterwards, and whether the car is slower at 5.

**What it means**

- Confirms the column *Control Unit level [?]* of Grid's programming table.

**Write down:** Written 5 → CU shows · written 10 → CU shows

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C12 · The Position Tower (if you have one)

*Optional · 10 min · from Carrera protocol [?]*

**Do**

1. Device page → Race: *Show the race on the Position Tower* on. Race 10 laps with 2 cars; give car 1 a time penalty on the Race Director.

**Watch**

- The tower shows Grid's order (with the penalty) and the leader's lap, steadily, or flips back to the Control Unit's own counting between updates?

**What it means**

- Settles whether the Control Unit overwrites Grid's tower words.

**Write down:** Steady? · penalty order shown?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C13 · Bluetooth (AppConnect)

*Should · 20 min · from Carrera T11, T2*

**Do**

1. Unplug the PC-Unit and plug in AppConnect. Device page → *Bluetooth (AppConnect 30369)* → **Find AppConnect (Bluetooth)**, choose *Control_Unit*, then **Connect**.
2. Race 5 minutes with 2 cars.
3. While connected, try to connect the Carrera app from a phone.
4. Walk away with the laptop until the link drops, then come back.

**Watch**

- The firmware is read, and the laps match what was driven.
- The phone is refused (one connection at a time).
- Grid notices the lost link (within about 3.5 s), says so and reconnects by itself. Any moment the link looks up but no laps come?

**What it means**

- A freeze without a reconnect, or missed laps on Bluetooth: keep the log. The cable stays the recommended link.

**Write down:** Laps match? · phone refused? · reconnects? · freezes?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C14 · A long run

*Optional · 30 min · from Carrera T1*

**Do**

1. A 30-minute race by cable, car 1 driving steadily. Save the log.

**Watch**

- Nothing to judge at the track.

**What it means**

- I work out the Control Unit's clock rate against the computer's.

**Write down:** Laps driven · log saved

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

## At the end

- [ ] **Save diagnostics…** (App Settings → Updates and help).
- [ ] All logs saved, one per test, named by the test number.
- [ ] The results of the test races finalized.
- [ ] Zip it all and send it.

## Results

| Test | Result | Log file |
| --- | --- | --- |
| O1 Identify the set | | |
| O2 The first crossing | | |
| O3 Laps during a pause and after a stop | | |
| O4 The race reaches the cars | | |
| O5 Car control: the speed limit of one car | | |
| O6 The pit lane | | |
| O7 The ghost car | | |
| O8 A lost dongle, with the cars stopped | | |
| O9 Many controllers | | |
| O10 A weak radio link | | |
| O11 A long run | | |
| OS1 Brakes (command 5) | | |
| OS2 The car panel: pit-lane speed of one car | | |
| OS3 Five commands per car | | |
| OS4 Speed back gradually after a yellow | | |
| OS5 A traffic car and a forced lane change | | |
| OS6 Fuel from the trigger | | |

| Test | Result | Log file |
| --- | --- | --- |
| C1 Identify the set | | |
| C2 Start lights and a jump start | | |
| C3 Yellow, red and the track power | | |
| C4 A pause: the clock and the fuel | | |
| C5 The pit lane | | |
| C6 The memory of 8 crossings | | |
| C7 Side by side, and the Check Lanes | | |
| C8 The ghost car (address 7) | | |
| C9 The pace car (address 8) | | |
| C10 Host throttle (firmware 3.38/3.39 only) | | |
| C11 Programming a car from the Garage | | |
| C12 The Position Tower (if you have one) | | |
| C13 Bluetooth (AppConnect) | | |
| C14 A long run | | |

Left out on purpose: the raw protocol checks Grid never depends on, which need a terminal program instead of Grid (oXigen T2 timer bytes, T6 DTR and the 32-byte limit, T7 the yellow dongle; Carrera T3 request checksums, T5 the extra status characters, T8b the fuel key from the PC, T12 hardware 8, T13). They stay in the research checklists in the Oxigen and Carrera folders.
