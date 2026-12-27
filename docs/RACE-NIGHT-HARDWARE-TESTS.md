# Race-night hardware tests

**SlotForge Grid 1.2.0.** Grid's oXigen, Carrera and Scalextric Pro (ARC Pro) support is tested against its virtual dongle, its virtual Control Unit, its virtual powerbase and recorded data. This sheet is what only real hardware can answer. It merges the hardware checklists of the oXigen, Carrera and ARC Pro research (their test numbers are given with each test) into the order you would work at the track, through Grid itself: no other software is needed.

A printable version: [race-night-hardware-tests.html](race-night-hardware-tests.html) (A4).

**How to use it:** do the setup, then the block of the set on the track. *Must* tests first if time is short (oXigen about 1¼ h, plus about 1½ h for the race rules O12 to O25 and about 1½ h for the speed, per-car and driver-data tests OS1 to OS7; Carrera about 1½ h, plus the firmware study C15 to C25). For every test: press **Clear** in the Monitor, do it, watch, **Save log** under the test number, tick the result and write a note.

## Collecting the logs

**The capture log of the device** (one per test):

1. Open **App Settings → Timing Hardware** and click the device: **oXigen dongle**, **Carrera Control Unit** or **Scalextric Pro (ARC Pro)**.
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

- The laptop with **SlotForge Grid 1.2.0** and its charger; a USB extension cable (for O10).
- oXigen: the **blue O204b dongle**, at least **2 controllers and 2 cars** paired as controller IDs 1 and 2 (more controllers for O9), a track with the finish-line magnet and a **pit lane with pit magnets**.
- Carrera: the **Control Unit 30352**, the **PC-Unit 30349**, the **AppConnect 30369**, at least **2 cars** programmed to addresses 1 and 2, the **pit-lane adapter**, a **Check Lane** if you have one, a **Position Tower** if you have one, and the Control Unit manual (for programming the ghost and pace car).
- For the race rules (O12 to O27): a third controller (O23), an SCP-3 controller if you have one (O15), and for O18 the laptop with **ChronO2** and **Wireshark with USBPcap** installed beforehand (O18 says how).
- Scalextric Pro: the **ARC Pro powerbase C8435**, at least **2 digital cars** set to car IDs 1 and 2 (up to 6 for A15, with a second power supply), their **C8438 controllers** paired to the powerbase, a **pit lane** (C7014 or C7015) for A9 and a **lane changer** for A3.
- A pen, this sheet, and a phone to film the start lights and a ghost lap.

### S2 · Safety first

- Keep a hand on the track power switch during every test.
- oXigen: **never close Grid or unplug the dongle while the cars are running**: the dongle keeps the last state it was sent (O8 checks this only with the cars stopped).
- Carrera: plug the PC-Unit into the Control Unit's PC socket only; never a plain RS-232 adapter. The PC-Unit and AppConnect share one socket: one at a time. **Do not update the Control Unit firmware** for these tests.
- Scalextric Pro: **a dropped link does not stop the cars**: keep a hand on the powerbase's power switch. Close the Scalextric app: only one app can connect.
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

1. App Settings → Timing Hardware → **oXigen dongle** → **Connect**: Grid finds the dongle by itself, without a list of ports (else **Choose it myself** and the port *USB 1FEE:0002*).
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

- Start runs the cars; yellow slows them to the pace speed (Race Setup → Start and flags → *Pace speed under yellow*, 50 % of the maximum); red stops them where they are; the finish stops them.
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
4. Set the dongle page's *Maximum speed while racing* to about 200 (78 %) and limit car 1 again, to about 90 %. Then Race Control › **Track power 60**.

**Watch**

- Car 1 really slows down and stays slow; the Live Race Leaderboard shows it in the device field **Limit**, with the reason (switch the field on under Customize → Device).
- After the controller was off and on: is the limit still there?
- After lifting it, and in the new race: full speed again.
- With the track power below 100 %: car 1 is a little slower than car 2, both slower than at 100 %, at once and also right after the start. The **Limit** column says what each car gets (about 70 % and 78 %). In the log: byte 1 of the race frames goes back to 255 within about a second, and each car has its own command 2.

**What it means**

- Grid sends every limit again every few seconds, so a lost limit should come back by itself within about 2 s. If it does not, tell me.
- Grid puts the track power into every car's own value, so it works whether the dongle takes the lower of the two or a share of one. A car without a limit that drives faster than the track power, or a car that gets slower and slower at each change, means neither is right: keep the log.

**Write down:** Slows? · after off/on · cleared? · share or cap · track power 78 %: both cars right?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O6 · The pit lane

*Must · 30 min · from oXigen T10*

**Do**

1. In **Database → Tracks**, on the track of the race, Lap timing: set **Laps in the pit lane (oXigen)** to each of its three choices in turn: *Count at the pit entry*, *Count at the pit exit*, *Do not count*.
2. For each: race, drive car 1 **through the pit lane 3 times** and **round the track 2 times**, with a note at every pit pass.

**Watch**

- The lap count after each pit pass, and whether it went up at the pit **entry** or the pit **exit** (compare with *In pit* in the Cars tab).

**What it means**

- Grid expects: entry counts at the entry, exit counts at the exit, *Do not count* never counts. What *Count at the pit exit* sends is read from the protocol: this test shows whether the firmware does it.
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
2. A race with **Heats**: two cars in the heat, a third controller switched on with its car on the track. Pull its trigger during the heat, then in its own heat.

**Watch**

- The Cars tab, **Last seen**: about 0.3 s for every controller, or longer with more controllers?
- The third car stands while the heat runs (`oxigen-outside` in the race log, no message), and drives in its own heat.

**What it means**

- How far towards 20 cars the laps still arrive in time.

**Write down:** Last seen with 1 / 2 / 4 / all · car outside the heat stands?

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

### The race rules (O12 to O27)

Grid's oXigen race rules (lanes locked under yellow, the automatic call, the pit-lane limit, push-to-pass, sending a car to the pit lane, bringing the cars in, the radio power, the restart) work on the virtual dongle and are offered plainly in Grid; these tests check them on real hardware. They follow the T0 set-up of the oXigen research checklist (`Oxigen\oXigen_Hardware_Test_Checklist.md`) and are numbered there T13 to T25. O18 is done with ChronO2 itself and a serial port monitor, not with Grid.

### [ ] O12 · Lanes locked under yellow (race state 15)

*Should · 15 min · from oXigen T13*

**Do**

1. Race Setup → **Start and flags**: *Lane changes under yellow*: **Locked**. Race with cars 1 and 2.
2. Press **Yellow** (Y). Under yellow press the lane-change buttons of both controllers at a lane changer, three times each, with a note.
3. Press Green. Press the lane-change buttons again.
4. Then, in a second race, *Lane-change buttons while racing*: **Off** (or on Race Control, **Lock the lane-change buttons**) and drive a minute at full speed pressing the buttons.
5. oXigen: two cars nose to tail under a plain yellow for ten laps, the same car always ahead. Then a race that ends with two cars side by side at the line.

**Watch**

- Under yellow: do the cars run at the pace speed, and does the lane-change button do nothing?
- Does the controller show anything (a light, a flash) while the lanes are locked?
- After Green: do the lane changes work again at once?
- Buttons off while racing: full speed (byte 1 = 255) with no lane change? Or does state 15 always mean the pace speed?
- No points while nobody passes: two crossings less than 0.3 s apart are not judged. In the log, note how far apart the two cars' lap records are when one is a car length behind.
- The side-by-side finish: the final check says *Too close to call*. Does the order match what you saw?

**What it means**

- Locked under yellow and free after green: O3 is right. "Locked at full speed" works: R7 stays as it is; if the cars slow down, R7 needs the code ChronO2 uses (O18).

**Write down:** Lanes locked under yellow? · free after green? · full speed with buttons off? · false points? · finish order right?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O13 · The pit-lane speed limit (command 1)

*Should · 15 min · from oXigen T14*

**Do**

1. Race Setup → **Pits and service**: **Limit the speed in the pit lane** on, *Speed in the pit lane* **35 %**.
2. Race. Drive car 1 through the pit lane three times at full throttle, with a note at each pass.
3. Stop the race and start a new one (Start after Stop); drive through the pit lane again.

**Watch**

- The car slows only between the pit magnets, and speeds up after the exit?
- How fast does the limit apply after the entry magnet (film it)?
- After Start after Stop: is the limit there again (Grid sends it at every start)?

**What it means**

- A car that does not slow, or slows on the whole track: keep the log and the film.

**Write down:** Slows in the pit lane only? · delay · after a new start

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O14 · The maximum brake (command 5)

*Done with OS1* · the same test (oXigen T15): the brake of one car and of every car, and whether the lower wins, in the section *oXigen speed and per-car settings* below.

Result: ☐ as expected ☐ different ☐ not done · see OS1

### [ ] O15 · The buttons in the records (arrows, both arrows, round button)

*Must · 15 min · from oXigen T16*

**Do**

1. Race. On controller 1 press **lane up**, then **lane down**, ten times each, first short (a tap), then held for half a second; a note before each series.
2. Press **both lane buttons together** five times.
3. Press the **round button** briefly five times, then hold it for a second five times.
4. Repeat with an SCP-3 controller if you have one.
5. Give a controller its **Power Amplifier** (SCP-3 PA) module if you have one, and press its round button briefly and long, five times each. Then a race with push-to-pass *The driver presses*, and a refuelling stop ended with the round button **held** for a second.

**Watch**

- The Monitor log: a "car 1 lane-up / lane-down / lanes-both / round" note for every press? How many taps are missing?
- A held round button: first "round", then "trackcall"?
- SCP-3: does the round button (the brake) show at all?
- With the module: only "trackcall", never "round"; in the race log `oxigen-pa` once. Its press starts a push, and ends the refuelling.
- The press that ends a refuelling brings no yellow flag, also when it is held.

**What it means**

- The shortest press that shows decides push-to-pass by button (O14 A), the lane-change counts (O15) and the call with both lane buttons (R9). Records come about every 300 ms per controller: a tap can fall between two.

**Write down:** Taps seen of 10 · held seen · both together · round short / held · SCP-3 · Power Amplifier: only track calls?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O16 · A car standing still on the track (the automatic call)

*Must · 10 min · from oXigen T17*

**Do**

1. Race with cars 1, 2 and 3 and the default *A car off the track calls after* **2000 ms**.
2. Stop car 1 on the track and let go of the trigger for 5 s. Drive car 2 into the pit lane and stop it there for 5 s. Lift car 3 off the track for 5 s.

**Watch**

- Only car 3 must read "off": the Info field (Leaderboard, switch "Device state") says *Off the track*, and after 2 s the yellow flag comes and names car 3.
- Cars 1 and 2 must stay *On track* / *In the pit lane* and bring no call.

**What it means**

- A car standing still that reads "off" would bring a yellow at every stop: then set *A car off the track calls after* to 0 until it is fixed, and tell me.

**Write down:** Car 1 still · car 2 in pit · car 3 lifted: call?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O17 · The firmware owner in byte 8

*Optional · 5 min · from oXigen T18*

**Do**

1. Dongle page → **Controllers**: watch *Controller fw* and *Car fw* for 60 s with one controller and its car on the track.
2. Lift the car off the track for 30 s.

**Watch**

- Both columns fill in? With the car lifted: does *Car fw* stay as it was?
- With an SCP-3 power module: what does *Car fw* show?

**What it means**

- The two columns must never swap. If they do, keep the log.

**Write down:** Controller fw · car fw · car lifted

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O18 · Capture ChronO2 with a serial port monitor

*Must · 40 min · from oXigen T19*

**Do**

1. **Get a free serial port monitor** (once, at home, on the race laptop): Wireshark with USBPcap, free and open source. Download the Windows installer from **wireshark.org** (Download → Windows x64 Installer). Run it; on the page *Packet Capture* it offers **Npcap**, on the page *USB Capture* tick **Install USBPcap**. Finish and restart Windows (USBPcap needs it). (Alternative: HHD Software's *Free Serial Port Monitor*, which shows the COM port directly; the steps are the same: start monitoring the dongle's COM port before ChronO2 opens it.)
2. **Install ChronO2** 1.0.6 from slot.it (Download → oXigen → software) if it is not on the laptop. Close Grid completely (only one program can use the dongle).
3. **Find the dongle**: plug it in. Device Manager → *Ports (COM & LPT)* shows its COM number (USB 1FEE:0002).
4. **Start the capture**: start **Wireshark as administrator** (right-click → Run as administrator). In the list of interfaces pick the **USBPcap** one the dongle hangs on (with several: start each, unplug and plug the dongle, keep the one where packets appear). In the display filter type `usb.capdata && usb.endpoint_address.direction == 0` and press Enter: only what the PC sends to the dongle stays (the dongle's 13-byte records every 10 ms are hidden).
5. **Start ChronO2** and a session so the Marshal screen opens. Cars on the track, **track power off, nobody drives**. Wait 10 s between every action below, and write the clock time of each action on this sheet (Wireshark's Time column counts from the start).
6. Do one at a time: (a) **Reboot Dongle**; (b) **TX/RX setting**: each value, highest to lowest, then back to the highest; (c) the **lane-change button switch** off, then on; (d) click the **lane LED up**, then **down**; (e) **Individual set up** for ID 1: maximum power 50 %, minimum power 20 %, brake 50 %, pit-lane speed 30 %, then each back to its default; (f) **Auto track call**: tick it, set 3000 ms, untick it.
7. **Save**: File → Save As → `O18_chrono2.pcapng`. Also File → Export Packet Dissections → As Plain Text (displayed packets, with *Packet bytes* ticked) → `O18_chrono2.txt`. Close ChronO2 before you open Grid again.

**Watch**

- After each action: the 11-byte frames that appear (byte 0 the state, bytes 2-6 the commands). A Reboot Dongle that sends ASCII text (for example 44 4F 4E 47 4C 45 52 53 54, "DONGLERST") confirms what Grid's *Restart radio* sends (R2 B); anything else, tell me.
- Does the TX/RX setting send command 4 (bytes `04 0x`) only, or something else (the dongle's own power)?
- The lane-change switch: state 15 with byte 1 = FF, or another code? The LED: command 3 with bit 6 or 7 for every car?

**What it means**

- The capture checks what Grid already does: the dongle's own reset (Restart radio, R2 B, DONGLERST), the lane-change switch while racing (R7, state 15 at full speed) and the code of the lane LED.

**Write down:** Each action: the time, the bytes, the file

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O19 · The radio power (command 4)

*Should · 15 min · from oXigen T20*

**Do**

1. Dongle page → **Dongle** → *Radio power of the controllers*: **Lowest (0)**.
2. Walk away from the dongle with controller 1 switched on until the Controllers table shows it *Offline*; measure the distance. Repeat at Low, Reduced, Full.
3. Start a race at Low and check the level stays (Grid sends it again at every start). With a second dongle on another track: lower it and see whether the cross-talk stops.

**Watch**

- The distance at each level (SCP-2 and SCP-3).
- Does the level survive Start after Stop?

**What it means**

- Leave it at Full unless two tracks share a room.

| Level | SCP-2 distance | SCP-3 distance |
| --- | --- | --- |
| Lowest (0) |   |   |
| Low (1) |   |   |
| Reduced (2) |   |   |
| Full (3) |   |   |

**Write down:** Distance at 0 / 1 / 2 / 3 · survives a start?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O20 · The track power in steps (byte 1)

*Optional · 10 min · from oXigen T21*

**Do**

1. Race. On Race Control press **Track power 60**, then 70, 80, 90, 100 one after the other, two seconds apart, with a note at each.

**Watch**

- The car speeds up in steps, and follows within a third of a second? Every step in the log?

**What it means**

- Used by the soft restart after a call (R8, tested by OS4). Nothing to change if the car follows.

**Write down:** Follows each step? · delay

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O21 · Five commands per car

*Done with OS3* · the same test (oXigen T22): OS3 fills car 1's five slots with car control's values and then with the race rules' (the pit limit, its own pit-lane speed, sent to the pit lane, the bring-in).

Result: ☐ as expected ☐ different ☐ not done · see OS3

### [ ] O22 · The pit-lane speed of one car (command 1, individual)

*Done with OS2* · the same test (oXigen T23): one car's own pit-lane speed, beside the race's, and whether the lower wins.

Result: ☐ as expected ☐ different ☐ not done · see OS2

### [ ] O23 · Send a car to the pit lane

*Must · 15 min · from oXigen T24*

**Do**

1. Race Setup → **Pits and service**: *The pit lane leaves the track on the*: the side of your track; *A car sent to the pit lane drives at* **20 %**; *Past the pit entry*: **Stops until Race Control lets it go**.
2. Race. Leave controller 3 on the table (nobody drives car 3). On Race Control choose *Car* 3 and press **Send to the pit lane**.
3. Watch until it is in the pit lane. Try the other side setting if it takes the wrong lane.
4. On the way in, change *Drives in at* to 15 %. Then drive car 3 yourself with the trigger fully pressed and send it again.
5. When it stands in the pit lane, press **Let car 3 go** and drive it out with the trigger fully pressed.

**Watch**

- Car 3 drives by itself and turns into the pit lane at the lane changer.
- With the trigger fully pressed it goes no faster than *Drives in at*, and 15 % works at once.
- Past the pit entry it stops and stays there; how far from the entry does it stand?
- After *Let car 3 go* it keeps to the pit-lane speed until it is out, then it has its full speed again.
- With *Back to the driver* the car stops driving by itself at once?

**What it means**

- A car that does not turn in, or keeps driving in the pit lane: keep the log and the film.

**Write down:** Drives itself? · turns in (which side)? · stops, how far from the entry? · slow until it is out?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O24 · Restart the dongle

*Should · 10 min · from oXigen T25*

**Do**

1. Race with cars 1 and 2 for a few laps. Pause. Dongle page → **Dongle** → **Restart**.
2. Resume and drive two more laps.
3. Then the same with **Restart radio** (the dongle's own reset) and two more laps.

**Watch**

- After the restart: the lap counts go on (no lap lost, none counted twice); the race timer; the time until the first record.
- The limits (pit limit, radio power) are back?

**What it means**

- Restart uses the documented start-up (option A); Restart radio sends the dongle's own reset first (option B). Laps lost or doubled after either: keep the log.

**Write down:** Laps go on? · time to the first record · limits back?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O25 · The minimum lap time

*Should · 10 min · from oXigen T5 step 5b*

**Do**

1. Give the track a **Minimum lap time** a little above a quick lap (for example 6 s for a 5 s lap). Note each controller's *Controller fw* on the dongle page.
2. Race with car 1 and drive three laps under the minimum, then two slow ones.
3. If you have a controller below 4.15, the same with that one.

**Watch**

- Race Control names a controller below 4.15 when the race starts.
- The short laps are not counted, and their time is in the next lap. In the log: `oxigen-minlap` with `sent: true` for a controller on 4.15 or later, and no `lap-dropped` line for it (the controller held the lap itself).

**What it means**

- A `lap-dropped` line for a controller on 4.15 or later: it did not hold the lap (command 7 then needs something else), and Grid dropped it. The count is right in both cases.

**Write down:** Controller fw · held by the controller or dropped by Grid

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O26 · Restart after a red flag, and a car lifted in the pit lane

*Should · 10 min*

**Do**

1. Race setup: *A red flag ends when* › *Any controller*. In a race, call a red flag, wait 5 seconds and press the round button.
2. Drive a car into the pit lane, stop, lift it off and wait 5 seconds. Put it back there and drive out.

**Watch**

- Do the start lights run, and do the cars stand until green?
- Does Race Control say that the car was lifted out of the pit lane, and does that go away?
- Are the next laps of that car right?

**What it means**

- If the press is not seen under red, the dongle does not report the button in that state.

**Write down:** was the press seen? · laps after the lift

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] O27 · The radio link and the firmware of every car

*Should · 10 min*

**Do**

1. Race with cars 1 and 2. On Race Control open **Radio link and firmware**.
2. Take car 1 off the slot, wait ten seconds, put it back and drive a lap.
3. While car 1 stands on the track, switch its controller off for twenty seconds and on again.
4. Lift only the braids of car 1 off the rails for a moment, with its guide still in the slot.
5. Compare the firmware columns with the Slot.it software. If you have a controller with other firmware, switch it on on Home.

**Watch**

- Step 2: *Link lost* and *Car lost power* stay as they were.
- Step 3: *Link lost* goes up. By how many?
- Step 4: *Car lost power* goes up by one.
- With other firmware, the race check on Home names that controller.

**What it means**

- An off-track that is counted, or a lost link that is not: keep the log (the lines `oxigen-link`, `oxigen-reset` and `oxigen-offline`).

**Write down:** counted at an off-track? · controller off: how many? · braids lifted: how many? · firmware right?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

## oXigen speed and per-car settings

These need **Car control** on and a race on oXigen. Grid offers every one of them plainly; these tests check them on real hardware (the test number of the oXigen research checklist is under each title). Three of them also cover a race-rules test of the section above: OS1 is O14, OS2 is O22 and OS3 is O21.

### [ ] OS1 · Brakes (command 5)

*Must · 15 min · from oXigen T15 (also O14)*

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

*Should · 20 min · from oXigen T23, T14 (also O22)*

**Do**

1. On Race Control, Car control, give car 3 a **Pit-lane speed** of 40 %. Drive car 3 and car 1 through the pit lane.
2. Set car 3 to 25 %, then **Back to the driver**, and drive through again.
3. (From O22) Race Setup → **Pits and service**: **Limit the speed in the pit lane** on at **50 %**. On Race Control give car 1 its own **20 %** (the race rules' *Car* car 1, *Pit-lane speed* 20 %, **Set**); car 2 keeps the race value. Drive both through the pit lane. Then a new race at 15 % with car 1 at 30 %.

**Watch**

- Car 3 slows only between the pit magnets; car 1 does not.
- After Back to the driver: car 3 at full speed in the pit lane again.
- Car 1 at 20 %, car 2 at 50 % in the pit lane. With the race at 15 % and car 1 at 30 %: car 1 at 15 % (the lower of the global and the car value wins, spec p.11).

**What it means**

- The other oXigen tests check the pit limit for every car; this one checks a car of its own (command 1 for one controller).

**Write down:** Car 3 slow in the pits only? · cleared? · car 1 own value · car 2 race value · lower wins?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] OS3 · Five commands per car

*Should · 25 min · from oXigen T22 (also O21)*

**Do**

1. Race with Car control on and a track minimum lap time set. On Race Control give car 1 a top speed (80 %), a minimum speed (20 %), a brake (70 %) and a pit-lane speed (40 %): with the minimum lap time that is five.
2. Now set Brakes of every car to 60 %. Then press Back to the driver and set the four values again.
3. Stop the race and start a new one.
4. (From O21, the race rules) Race Setup: **Limit the speed in the pit lane** on, the track minimum lap time set, car control on. In the race give car 1 its own pit-lane speed (20 %), send it to the pit lane and back; after the finish press **Bring the cars in** (a global minimum speed). The race rules' commands count in the same five: the pit limit (command 1), the radio power (command 4), a car sent to the pit lane and the bring-in (command 3).

**Watch**

- The car panel shows **5 of 5** slots. Does each value still work on the car?
- After Back to the driver: do the values come back when set again (the slots are kept until the next start)?
- In the new race: full speed and no minimum speed.
- With the race rules: does car 1 still obey every value? Which one, if any, is dropped (the log shows what was sent, and Grid names a car that would need a sixth)?

**What it means**

- The dongle keeps at most five different commands per car until the next start; Grid counts them and names a car that would need a sixth. This test shows whether the dongle really drops the sixth and whether a value set back to normal frees a slot.

**Write down:** Five work? · sixth dropped (which)? · new race clean?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] OS4 · Speed back gradually after a yellow

*Should · 10 min · from oXigen T21 (with O20)*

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

### [ ] OS7 · Driver data: the trigger and the lane-change presses

*Should · 15 min · from oXigen b7, T5c, T16 (overview O11, O12, O15)*

**Do**

1. A race on oXigen with 2 cars. Live Race, Leaderboard, Customize: switch on **Throttle** under Device. On Race Control open Car control and choose car 1.
2. Drive car 1 three laps: flat out on the straights, lift for each corner. Then hold the trigger at about half for a lap. Then stand still with the car on the track for 5 s.
3. During one lap press the lane-change arrow 5 times: 3 quick taps, 2 held about half a second.
4. Finish and save. Open the race in Results and in Statistics, Drivers.

**Watch**

- The Throttle bar follows the trigger with a short delay; half trigger shows about 50; standing still shows 0.
- The car panel shows the last lap of trigger; the lifts sit where the corners are, the best lap under it.
- Results: Trigger use about right (a lap flat out with a few lifts shows a high share at full trigger); Lane changes counts the presses that came through.

**What it means**

- The dongle sends the mean trigger of each record (about 3 a second). A quick tap can fall between two records: the count is a floor. How many of the 3 taps come through tells how short a press it sees.

**Write down:** Bar follows? · half ≈ 50? · trace looks like the lap? · presses counted of 5 (quick / held)

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

## Carrera Digital

### [ ] C1 · Identify the set

*Must · 10 min · from Carrera T0*

**Do**

1. App Settings → Timing Hardware → **Carrera Control Unit** → *USB cable (PC-Unit 30349)* → **Connect** (Grid finds the PC-Unit by itself; if it does not, **Choose it myself**).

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

**C2+ (the firmware study, C7, C8):** with the computer's clock running, press Start in Grid and film the lamps: the second START goes only once the lights are all red (about 250 ms apart); if the lights did not move, Grid presses again (the log says *start-again*). Park car 1 10 cm behind the line: its first crossing comes at lights out (phase 7, when the cars get power) and counts as the start.

**Write down:** Start follows the lights? · jump start said? · restart works? · START on the CU · C2+: second START after all red? · car behind the line counted?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C3 · Yellow, red and the track power

*Must · 15 min · from Carrera T6, T11b step 4*

**Do**

1. Race with cars 1 and 2, the race setup with *Under red the Control Unit: Pace car out*. Press **Y**, then **Y** again.
2. Press **R** (red flag), then resume. Then once more with a **new** race setup, which has *Power off: hold START*: **R** and resume, **Pause** and resume, **R** and **Stop**, then leave the race.
3. During the race, press **START on the Control Unit once** (the start-light hold), then START again to run the lights.
4. If you have them on the track, watch the ghost and pace car during all of this.
5. **Yellow first, then red** with *Under red: Power off: hold START*. And: press START on the Control Unit during the race, then **Resume** in Grid.

**Watch**

- Yellow and red: Grid presses PACE CAR. Does the pace car come out? Do the driver cars keep their power?
- START once: do **all cars lose power at once** (all red)? Does the Control Unit's clock reset (look at the first lap after the restart)? Are the tanks refilled?
- START again: countdown, then GO, and the race goes on.
- Do the ghost and pace car stop too?
- The new race setup: under **R** and **Pause** all six lights go red and no car moves, with a trigger pressed too; Resume runs the five lights. After **Stop** the cars stay held and the screen says *press ESC on the Control Unit*; leaving the race gives the power back by itself.
- Red after yellow: the pace car goes in, then all cars are held (START is pressed after PACE CAR). Resume after START: the lights run first, the race clock goes on at the GO; a driver on the throttle gets the jump-start card.

**What it means**

- START stops every car cleanly and the restart works: *Power off: hold START* stays what a new race setup starts with. If a car keeps its power or the restart fails, set *Pace car out* and tell me: then that has to be the standard again (schema.ts cuRed).
- With *Pace car out* the cars keep their power under red and in a pause and must be stopped at the track.

**C3+ (the firmware study, C11, C1):** during a race press START on the Control Unit once: all cars stop (all red)? The next lap time is sane (the clock was kept)? With the Control Unit's fuel, the tanks are not refilled? Then press PACE CAR / ESC: power back at once, no lights. Then the same with START. With *Power off: hold START* set, do both also after a plain **Pause** and Resume, and after red with *Start immediately*: with ESC the cars go at once, with START the race clock waits for the GO. With firmware 3.38/3.39, set *Under red: Hold every car* and press **R**: all six stop at once and drive again within a second after Resume.

**Write down:** Pace car out? · power cut by START? · clock reset? · tanks refilled? · ghost/pace stop? · C3+: ESC back at once? · clock kept? · hold every car works? · red after yellow holds? · resume waits for the GO?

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
4. A drive-through at full throttle over the cable, then over Bluetooth, five times each.

**Watch**

- The Cars tab, **Pit lane**: when it switches on and off (does leaving need more than half throttle?).
- Is a lap counted by the pit sensor, on top of the finish line (a lap counted twice)?
- No pit for the car that stopped before the sensor.
- The empty-tank crossing: counted or not?
- Does Grid see every pass (the drive-through is served)? If the pit lane reports a car as too fast: it crawls and its laps stop until it stands in the pit lane once. Note what triggers it.

**What it means**

- Decides how Grid avoids a pit lap counted twice, and how it treats empty-tank laps.

**Write down:** Pit on/off · pit lap counted twice? · empty tank counted? · full-throttle passes seen of 5 · own penalty of the Control Unit?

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
2. With a Check Lane: race 5 laps with the **Sector Bar** on the race screen (Carrera 6+2 has it); once, drive past the Check Lane in a way it misses the car (if you can).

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
4. Race setup › Ghost car: *Beat the Ghost* with the ghost car 7. Drive ten laps, some faster and some slower than the ghost.

**Watch**

- Its laps arrive as address 7 (Cars tab). Does it change lanes by itself?
- After 3 clean laps the setup, the Ghost Car widget and Race Control name a level to program, and how sure (*Rough*, *Fair*, *Good*).
- With the advised level: is the lap time near the ghost lap time?
- The ghost widget says what the ghost laps in (the median of its last five clean laps), and a lap counts as beaten when it is faster than that, whatever the setup's lap time says.

**What it means**

- Checks Grid's table of level against lap time. If the advised level is far off, write down level and lap time pairs.

**Write down:** Level set · laps as 7? · advised level · lap time after · beaten laps right?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C9 · The pace car (address 8)

*Should · 10 min · from Carrera T11b*

**Do**

1. Program a car as the pace car (address 8) and put it in the pit lane. Race, press **Y**, wait two laps, press **Y** again.
2. During green press **PACE CAR on the Control Unit**, wait until the pace car crosses the line, then press **Y** and **Y** again in Grid.
3. Under a yellow of Grid press **PACE CAR on the Control Unit** (it goes in), wait three laps, then press **Y** (green).

**Watch**

- It leaves the pit lane under yellow, its laps arrive as address 8, and it goes back in after yellow. Are the driver cars slowed while it is out?
- Grid says the pace car is on the track; yellow leaves it out (no key), green takes it in. How many times does it still cross the line on its way in?
- The second time Grid says it went in, and green does not send it out.

**What it means**

- A pace car that does not come out, or that stays out: keep the log.

**Write down:** Comes out? · returns? · drivers slowed? · crossings on the way in · Grid right both times?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C10 · Host throttle (firmware 3.38/3.39 only)

*Should · 25 min · from Carrera T11c*

**Do**

1. **On a bench first, with the car lifted.** Unplug the controller of address 2.
2. Race Setup (Practice) → **Ghost car**: *Smart ghost*; *A real car on the timing hardware*; *Carrera: A car under host throttle*, on address 2. Start.
3. Pause, resume, then leave the race. Plug the controller in during the race and pull its trigger.
4. Then on the track, 5 laps. Press START on the Control Unit during it.
5. With the Control Unit's fuel and **Hold cars that must stand** on: a stop-go of 10 s for a car with a half-empty tank.

**Watch**

- The wheels turn while the race runs and stop within about 1 s after a pause, and when you leave the race.
- The plugged-in controller is ignored while Grid drives, and drives again after the race.
- On the track: lap times and whether it changes lanes. START on the Control Unit stops it.
- The tank fills while the car is held (Cars tab, **Fuel**), and stops at 14. The car does not move or change lanes when it leaves.

**What it means**

- The help says this is untested: a car that does not stop within 1 s is a safety problem, tell me before using it on the track.
- **Also answers: can Grid limit the speed in the Carrera pit lane?** The Control Unit has no pit-lane speed limit and no exit sensor (the pit bit clears when the driver opens the throttle past about half). If the plugged-in controller is ignored while Grid drives, Grid could take a car over at the pit-lane entry, drive it through at a fixed slow speed and hand it back. That would make a pit-lane limiter and properly policed drive-through penalties possible on Carrera.
- **Extra step if time allows:** with the controller plugged in, while Grid drives address 2, let the driver pull the trigger hard. Then end Grid's control mid-lap. Does the driver get the car back at once, without a jump in speed?

**Write down:** Stops within 1 s? · controller ignored? · lap times · START stops it? · hand-back clean (no jump)? · refuels while held?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C11 · Programming a car from the Garage

*Optional · 10 min · from Carrera protocol [?]*

**Do**

1. Garage → a Carrera car → **More** → **Program car (Carrera)**, with only that car on the track. Write a speed level of 5, then 10.

**Watch**

- What level the Control Unit itself shows for that car afterwards, and whether the car is slower at 5.

**What it means**

- Confirms the level tables of the firmware study (C10): speed 5 = value 6, speed 10 = value 15; the Garage now says "level 5 of 10".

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

1. Unplug the PC-Unit and plug in AppConnect. Device page → *Bluetooth (AppConnect 30369)* → **Connect** (Grid scans for *Control_Unit* and connects).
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

### [ ] C15 · The Control Unit's ranking and the clock reset

*Should · 10 min · for C12, C13 (Carrera firmware study)*

**Do**

1. Start a race from Grid with cars 1-3 and the Position Tower (Grid sends `=` while the lights are all red).
2. In the race, give car 2 a time penalty so Grid swaps P2 and P3.
3. In a qualifying session, watch the tower.

**Watch**

- The first lap after GO has a sensible time (the clock restarted at all red).
- After the penalty the tower shows Grid's order, and still does after the next crossings (Grid sends the positions again).
- Qualifying: the tower orders by best lap.

**What it means**

- Confirms C12 (`=10` while armed, `=2x` best-lap ranking) and C13 (the Control Unit's own rank words are overwritten again).

**Write down:** First lap sane? · tower flips back after a crossing? · qualifying by best lap?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C16 · Filling the tanks at the start

*Must · 10 min · for C14 (Carrera firmware study)*

**Do**

1. The Control Unit's fuel (fuel mode, pit-lane adapter), device page › Race: *Fill the tanks: Only at a new race*. Drive a few laps.
2. Red flag, then restart: watch the fuel (Cars tab).
3. Leave the race, start a new one.
4. Then on the armed grid (the start waits at all red) press car 1's lane button twice, then **Go** on Race Control. Start once more with START on the Control Unit instead of Go.
5. Fuel switch on REAL: does Grid still see the fuel mode? Refuel with the lane button held in the pit lane.
6. Take the pit-lane adapter off (if you can): the Connection card says no pit lane.

**Watch**

- After the red-flag restart the fuel is kept; at the new race every tank is full (14).
- The lane button lowers car 1's starting fuel: 14 → 12 → 10, and Race Control shows *starts on 10/14*.

**What it means**

- With a PC connected START refills only after the word Grid sends first (`J6091`). Also confirms C16 (starting fuel on the grid).

**Write down:** Kept after red? · full at a new race? · lane button 14 → 12 → 10?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C17 · An empty tank

*Should · 10 min · for C15 (Carrera firmware study)*

**Do**

1. The Control Unit's fuel. Drive car 1 until its fuel reads 0, then on, then into the pit lane to refuel.

**Watch**

- At 0: is the car slowed, not stopped? Grid shows *EMPTY · no laps* and says it ran dry.
- Its laps stop counting until it has refuelled; a full tank reads 14.

**What it means**

- Confirms the empty-tank rule of the firmware study (throttle 10 of 15, crossings dropped).

**Write down:** Slowed? · laps stop? · full = 14?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C18 · Program by the keys

*Optional · 10 min · for C17 (Carrera firmware study)*

**Do**

1. Device page › Program the field › *With the Control Unit's keys*: Tank, level 4, **Write**.
2. Then Speed, level 8.
3. If you have hardware 8, the same there. Then with the keys locked (CODE held at power-up).

**Watch**

- The Control Unit's lamps step with each press (the level shows as lamps, the last one blinking for an odd level).
- All six cars take it (also the tank of cars 5 and 6). Locked keys: nothing happens, Grid says the key was not taken.

**What it means**

- Confirms C17: T5/T6/T7 steps then T2 write all six at once.

**Write down:** Lamps step? · all six changed? · hardware 8? · locked: nothing?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C19 · CODE from Grid

*Optional · 10 min · for C18 (Carrera firmware study)*

**Do**

1. Device page › Program the field › *Code a car*: Driver car. Only car 4 on the track; press controller 4's lane button; drive over the line.
2. Then *Ghost car (teach it)*: CODE twice.

**Watch**

- The car takes address 4: Grid names it from the crossing.
- CODE ×2: the ghost-teach sequence starts (lamps L1 and L2).

**What it means**

- Confirms C18.

**Write down:** Address taken? · ghost teach starts?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C20 · Keep awake

*Optional · 25 min · for C19 (Carrera firmware study)*

**Do**

1. Device page › Control Unit: *Keep the Control Unit awake* on. Leave the track idle 25 minutes with Grid connected.

**Watch**

- Still on after 25 minutes? One click from the Control Unit every 15 minutes?

**What it means**

- The Control Unit switches itself off after 19.5 minutes without a key or a controller; polling does not count.

**Write down:** Still on? · clicks?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C21 · The false-start lamp

*Must · 10 min · for C20 (Carrera firmware study)*

**Do**

1. Start a race; jump the start with car 3. Then again with car 5.

**Watch**

- Phase 9: L4 blinks for car 3, L3 for car 5. Race Control shows the jump-start card; tapping car 3 applies the setup's rule.

**What it means**

- Confirms C20: the lowest address with throttle during the count is the false starter.

**Write down:** L4 for car 3? · L3 for car 5? · card works?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C22 · A speed word in a race

*Should · 10 min · for C21 (Carrera firmware study)*

**Do**

1. Race Setup › Car control: *Reprogram the speed during a race (Carrera)* on. During a race press **Y** (Virtual Safety Car), then **Y** again.
2. Press Start in Grid during the chase light.
3. With *Reprogram the speed during a race* on and *Under red: Power off: hold START*: press **R** at the moment a car runs dry or the rain starts.

**Watch**

- Each car slows (level 4), then gets its own speed back. The chase light runs 1.5 s per word; does the pace car go in?
- Laps still counted during the save? The START sent during the save acts after it?
- The hold still comes (all red). In the log no J word goes out between Grid's START and the light.

**What it means**

- Confirms C21 and the EEPROM-save facts: J 0/1/3 to cars 1-6 force a 1.5 s save.

**Write down:** Slowed? · chase light? · pace car in? · laps counted? · START after the save?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C23 · Tank of cars 5/6 by J 2

*Optional · 10 min · for C17 (Carrera firmware study)*

**Do**

1. Garage › a car at address 5 › Program car: tank 4. Test the tank. Switch the Control Unit off and on; test again.

**Watch**

- Does the car keep tank 4 after the power cycle (the car keeps it, the Control Unit does not save it)?

**What it means**

- Decides whether Grid may write the tank of cars 5/6 by J 2 (today it uses the keys).

**Write down:** Tank 4 at once? · after a power cycle?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C24 · Lane timing mode

*Optional · 10 min · for C22 (Carrera firmware study)*

**Do**

1. Device page › Test the lap sensor › **Start the test**. Drive a car over each lane. **Stop the test**. Then switch the Control Unit off and on.

**Watch**

- Passes arrive as sensor A / sensor B; after Stop normal laps again; a power cycle clears the mode anyway.

**What it means**

- Confirms C22.

**Write down:** A and B count? · normal after stop?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] C25 · Short circuit (hardware 8 only)

*Optional · 5 min · for C9 (Carrera firmware study)*

**Do**

1. Hardware 8 only: during a race short the rails a moment (a coin on the rails, carefully).

**Watch**

- Device page › Monitor: start light 10, then 11, then 0. Grid says *short circuit* and keeps the link (no "link lost").

**What it means**

- Confirms C9. Hardware 5 shows phase 0.

**Write down:** Light 10, 11, 0? · link kept?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

## Scalextric Pro (ARC Pro)

The ARC Pro powerbase over Bluetooth (from the ARC Pro hardware checklist, A0 to A17, and A18 to A20). **Safety:** a dropped link does not stop the cars: keep a hand on the powerbase's power switch in every test that drives a car, and use low speeds. Close the Scalextric app first: only one app can connect. **Do not update the powerbase firmware** for these tests. Grid never sends the firmware-update command.

### [ ] A0 · Identify the powerbase

*Must · 10 min · from ARC A0*

**Do**

1. App Settings → Timing Hardware → **Scalextric Pro (ARC Pro)** → **Connect**, and choose the powerbase (*Scalextric ARC*).
2. Switch two controllers on.
3. Switch the powerbase to analogue mode and press **Connect** again; then back to digital.

**Watch**

- Connection shows *ARC Pro · Bluetooth … · base … · digital* and the controllers that are on.
- In analogue mode Grid refuses: *This powerbase is in analogue mode. Switch it to digital and connect again.*
- Monitor: a `[track]` line, if any came: 7 or 20 bytes?

**What it means**

- The firmware (expected Bluetooth 2.6, base 2.4) and the mode bit Grid relies on.

**Write down:** Firmware shown · analogue refused? · track packet length

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A1 · Connection rules

*Should · 10 min · from ARC A1*

**Do**

1. With the Scalextric app connected on a phone, press **Connect** in Grid.
2. Close the app. Connect Grid, then switch the laptop's Bluetooth off for 10 s and on again.

**Watch**

- The powerbase is not offered while the app holds it (only one app can connect).
- Grid says the link is lost and reconnects by itself. How long did it take? Was a power cycle of the powerbase needed?

**What it means**

- How the powerbase lets go of a lost connection.

**Write down:** Found while the app held it? · seconds to reconnect · power cycle needed?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A2 · Cadence and round-robin

*Must · 5 min · from ARC A2*

**Do**

1. Two controllers on, two cars on the track. Start a race and drive 60 s. Save the log.

**Watch**

- Monitor: `[slot]` lines one car each, about every 0.3 s. With 2 cars, do they still cycle through car IDs 1 to 6?
- The statistics line counts the throttle packets (about 3 a second).
- The longest time between a car crossing the line and its record: Grid waits 1.8 s for it before it judges a pass under yellow or ends a race. Two cars close together under yellow: no points for a car that was only reported first.

**What it means**

- I check the cadence and the round-robin from the log (each car about every 1.8 s).

**Write down:** Slot cycles 1-6, or only the cars present? · latest report after a crossing

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A3 · Lap timing

*Must · 15 min · from ARC A3*

**Do**

1. A race of 10 laps with car 1; a helper stopwatches every lap.
2. Take a lane changer for some laps, so the car crosses the line on the other lane.
3. Start a second race and drive one lap.

**Watch**

- Grid's lap times match the stopwatch within about 0.1 s, shown to 0.01 s.
- A lane change neither loses nor doubles a lap.
- The second race starts from 0: its first crossing is not a lap of the first race.

**What it means**

- Confirms the 10 ms clock and the latest-crossing-per-lane rule.

**Write down:** Laps match? · lane change OK? · second race from 0?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A4 · Lap loss across a link drop

*Should · 15 min · from ARC A4*

**Do**

1. A race with 2 cars. After 3 laps switch the laptop's Bluetooth off for 15 s (**the cars keep running: hand on the power switch**), then on. A helper counts the real laps.

**Watch**

- The red banner and the pause; Grid reconnects, stops every car first and stays paused.
- The crossings made in the gap are counted; a lap far longer than usual is flagged *Missed lap?* and Race Control asks about it.
- Real laps against Grid's, after **Add the missed lap** where it was right.

**What it means**

- How many laps a drop loses, and that the clock continues after the reconnect.

**Write down:** Real laps · Grid's laps · flagged? · clock continued?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A5 · Link loss safety

*Must · 15 min · from ARC A5 · critical*

**Do**

1. A race, one car lapping slowly. Switch the laptop's Bluetooth off. After 10 s cut the power by hand.
2. Pause the race (Space), then switch Bluetooth off: does the track stay off?
3. After step 1 switch Bluetooth on again: time from *connected again* to the car stopping.
4. Repeat step 1 with the ghost car (A8) driving.

**Watch**

- Expected: the car keeps running; the banner says so. In step 2 the track stays off.
- Back, every car stops before anything else and the race stays paused.
- The ghost car keeps going too.

**What it means**

- The safety rule Grid is built on: a lost link cannot stop the cars.

**Write down:** Car kept running? · track stayed off? · stop time · ghost kept going?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A6 · The states and the power

*Must · 15 min · from ARC A6*

**Do**

1. Connected, no race: try to drive a car.
2. Start a race; during the lights squeeze a trigger.
3. Green, then **Red**, Resume, **Pause**, Resume, then end the race. Hold the trigger while each one is pressed.
4. A Time Token Session a few minutes after a race: start it and drive two laps.

**Watch**

- No car moves outside a race or during the lights.
- Red, pause and the end stop the cars and the clock (power off, not "the last throttle kept"); Resume goes on with the same clock.
- The session's first lap is not longer than it was, and no *Missed lap?* card comes (the clock was set to 0).

**What it means**

- Confirms that state 1 with power 0 holds the cars and state 4 cuts the power.

**Write down:** Held outside a race? · held in the lights? · red/pause stop? · clock after resume?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A7 · Power multiplier

*Should · 15 min · from ARC A7*

**Do**

1. A race. Race Control › Car control: car 1 to 50 %. Then give car 1 a stop-go penalty.
2. Yellow flag, then green. Then **Stop all cars**.
3. Race Control › Car control: choose car 1, *Top speed* to 80 %, 60 %, 40 %. Hold the trigger flat for 3 laps at each and note the lap times. Then *Back to the driver*.
4. Give car 1 a slow-down (a penalty type *Slow down*, 60 % for 2 laps). Race setup › Car control on, a wet track with a Weather System.

**Watch**

- Car 1 slower; at the stop-go it stands while the clock runs, then goes on.
- Yellow halves every car; Stop all cars stops them at once. How quickly does a car react (expected about 0.1 s)?
- Is half the power about half the top speed? The folder says `power 32 of 63` at 50 %: the lap times at each step tell whether the percentages are true.
- The slow-down ends by itself after its laps; in the rain every car is slower.

**What it means**

- The power multiplier works for limits and holds. The unknown power bit 0x40 is not tested: Grid never sends it.

**Write down:** Slower? · stop-go held? · yellow? · reaction time · lap time at 100 / 80 / 60 / 40 %

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A8 · The ghost car (app-driven)

*Should · 20 min · from ARC A8*

**Do**

1. Race setup › Ghost car: *Pacer*, a real car, Scalextric Pro car ID 6, safe power 20. Nobody holds controller 6.
2. Race. Raise the safe power in steps between races.
3. The pace car: a race setup with a Safety Car System, Car control › Pace car on, car ID 6, power 18. Race, **Yellow**, let it lead two laps, then *In this lap*. Repeat with *Laps on until you stop it*.
4. With the pace car out: **Red**, then Resume; **Stop all cars**; and once Bluetooth off (hand on the power switch).

**Watch**

- The car drives itself at a constant speed, corrected each lap; its controller does nothing.
- The lowest power that gets round, the highest that stays on in the corners. Does it change lanes at a lane changer?
- The pace car leads at its power and the field is held behind it; its laps never show.
- After *In this lap* it stops after the line. How far past the line (the powerbase reports a crossing up to 1.8 s late)? Is it out of the way of the field there? If not, *Laps on until you stop it* should be the standard.
- The green flag comes once it has stopped. Red and Stop all cars stop it; without the link it keeps going.

**What it means**

- The calibration of an app-driven car.

**Write down:** Lowest / highest power · lane change? · controller ignored? · pace car: distance past the line · in the way?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A9 · The pit stop with the brake button

*Must · 25 min · from ARC A9*

**Do**

1. Device page › Pit stops: *With the brake button*. Drive car 1 normally for 5 laps; watch the `[slot]` lines.
2. Push car 1 slowly by hand over the powerbase: does a second sensor fire at all? If so, measure the distance between the two.
3. In a race: stop car 1 on a straight, hold the **brake** for 5 s, let go, wait 2 s, pull the trigger. Then a stop with the brake held for only 1 s.
4. The same with the brake held while the car rolls, and once with the trigger pulled a little.
5. With the powerbase **beside** the pit lane (C7014/C7015): one lap through the pit lane with a stop of 5 s, one straight through. Do both with *My pit lane runs beside the powerbase* on, then off. Then the same with the powerbase before or after the pit lane.
6. Give car 1 a **drive-through**: stop, hold the brake for 2 s, drive on.
7. With a Fuel System: hold the brake until the tank is full; the second time let go and pull the trigger before it is.
8. Only when step 2 found a second sensor: enter the distance under Database › Tracks › Lap timing (centimetres) and race 5 laps. Results: the *Top speed* column.

**Watch**

- Step 1: does the second-sensor value change every lap, just after the line? If it stays 0, the ARC Pro has none and the speed trap does nothing.
- Step 3: Race Control shows the car in the pits after 2 s, until the trigger is pulled. The stop of 1 s is none. Does the powerbase itself hold or slow the car?
- Step 5: with the powerbase beside the pit lane the stop counts its lap at once with the switch on; with it off, Race Control asks about it. The one straight through is asked about both times. Before or after it, every lap counts once.
- The drive-through is served by the stop.
- The car goes when the tank is full, or at the trigger with what is in.

**What it means**

- The brake held for 2 s is how Scalextric's own ARC PRO guide starts a pit stop; the stop between two sensors belongs to the ARC One.
- Settles whether the ARC Pro has a second sensor.

**Write down:** Second sensor? · distance · stop seen after 2 s? · ends at the trigger? · laps beside the pit lane · drive-through served? · held refuelling · trap speeds

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A10 · Track fault

*Optional · 5 min · from ARC A10*

**Do**

1. Only if a crash causes one: do not provoke a fault beyond a brief deslot across the rails.
2. Press **Clear** on Race Control when the track is clear, then lift the red flag.

**Watch**

- Grid shows the *Track fault* card and the red flag; after Clear and Resume the race goes on.

**What it means**

- The powerbase cuts the power itself; Grid follows.

**Write down:** Fault seen? · resumed?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A11 · Controller bits and jump starts

*Should · 10 min · from ARC A11*

**Do**

1. Live Race › Leaderboard › Customize: switch on **Throttle**. Press brake and lane change on controller 1.
2. Start a race and squeeze a trigger during the lights.
3. In a race press the lane-change button of controller 1 once, several times; then **double-tap** it. Press the brake button twice as well. Then race over a lane changer with a double-tap.
4. Red flag, Resume, and squeeze a trigger in the restart lights. In both starts rest a finger lightly on the trigger of controller 2.
5. Race setup › Race systems: *A push starts when: The driver double-taps lane change*. Double-tap it on the track, once fast, once slowly.

**Watch**

- The Throttle bar follows the trigger; Monitor `[throttle]` shows the brake and lane-change bits.
- Grid says the car pulled the trigger before green, and the car stays held.
- Only the double-tap raises the yellow flag, with the car named; single presses never do. If it is the double-tap of the brake button that calls, write it down. Does a double-tap make the car change lanes twice?
- The trigger costs 5 s, also in the restart; the resting finger (under 15 %) nothing.
- How short a press is still seen (the controllers report every 0.3 s)?

**What it means**

- Brake 0x40 and lane change 0x80, and jump-start detection.

**Write down:** Bar follows? · bits seen? · jump start said? · which button double-taps? · lanes changed twice? · shortest press

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A12 · Car ID programming

*Optional · 10 min · from ARC A12*

**Do**

1. One car on the track. Device page › Car ID: write ID 3, then drive it over the line.
2. Two cars on the track: write ID 4.
3. Drive a short race to its end, leave it, then write ID 5 to one car.

**Watch**

- The car shows as car ID 3 on Home. With two cars both take the ID (expected). After the race the car takes ID 5 too.

**What it means**

- Grid writes the ID then 0 (the one-byte form).

**Write down:** ID 3 taken? · both cars?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A13 · Rumble and KERS

*Optional · ARC A13*

Not used by Grid: left out. (The rumble and the KERS bit are always sent as 0.)

### [ ] A14 · Throttle curves

*Should · 15 min · ARC A14*

**Do**

1. In the Scalextric app (or SmartRace) give car ID 1 a very soft throttle curve. Drive a lap, then close the app.
2. App Settings › Timing Hardware › Scalextric Pro: switch *Straight throttle curves on connect* **off**, Connect, and drive the same lap in a race.
3. Switch it **on**, disconnect and connect again; wait for *Last written*. Drive the same lap.
4. Repeat step 1, switch the powerbase off and on, and do step 2 again.
5. Connect and start a race at once, before the curves are written.

**Watch**

- Step 2: is the car still slow? Then the powerbase keeps a curve of another app. Step 4: also after the power was off?
- Step 3: the car is as fast as the others again. Monitor shows 24 `[curve]` lines, four a car, without an error.
- Step 5: the lights and the race are not held up; the rest is written after the race.
- The ghost and the pace car: does the same power give the same speed before and after step 3?

**What it means**

- Whether curves stay in the powerbase, and that the straight curve Grid writes (3, 7, 11 … 255) is the powerbase's own.

**Write down:** Curve kept? · kept after power off? · straight again? · ghost speed changed?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A15 · Six cars, 30 minutes

*Should · 35 min · from ARC A15*

**Do**

1. Six cars and controllers, a second power supply (P9300). A 30-minute race; a helper counts the laps of two cars.

**Watch**

- Laps lost per car, link drops, missed-lap flags.

**What it means**

- The round-robin under full load.

**Write down:** Laps lost · drops · flags

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A16 · Other firmware

*Optional · 20 min · from ARC A16*

**Do**

1. If a second ARC Pro with other firmware is at hand: repeat A0, A2 and A6.

**Watch**

- The same as with the first one?

**What it means**

- Unknown versions are allowed: this checks they behave the same.

**Write down:** Firmware · same?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A17 · Bluetooth on this computer

*Should · 5 min · from ARC A17*

**Do**

1. Grid itself is the Web Bluetooth test: A0 on Windows. If a Mac or a Linux laptop is at hand, connect from it too.

**Watch**

- The powerbase is offered and connects; any pairing prompt?

**What it means**

- Grid works where Electron has Web Bluetooth.

**Write down:** Windows · macOS · Linux: works?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A18 · Car calibration

*Must · 10 min*

**Do**

1. App Settings › Timing Hardware › Scalextric Pro › Car calibration: one car on the track, choose its car ID and the car.
2. Keep the trigger fully pressed and move *Slowest speed* from 2 % up, until the car gets through every corner. Then move *Highest speed*. Save.
3. Start a race with a yellow flag at 5 %. Call a yellow flag, then a red one.

**Watch**

- Does the car drive with no race on, and follow the slider at once?
- Does it stand still when the trigger is let go, and after *Stop the car*?
- Under yellow: does it keep rolling at its slowest speed? Under red: does it stand still?

**What it means**

- Grid gives the car power in the powerbase's ready state (1), which should not hold the cars. If the car does not move there, that state holds them.

**Write down:** slowest speed per car · rolls under yellow?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A19 · KERS and the controller rumble

*Should · 15 min*

**Do**

1. App Settings › Timing Hardware › Scalextric Pro › Rumble: press *Feel it* for every signal, at strength 20 %, 70 % and 100 %.
2. Race setup: push-to-pass by the driver, *KERS: it charges*. Drive, wait for the two taps, then double-tap the lane-change button.
3. In the same race: a pit stop, a yellow flag, and drive until the fuel is low.

**Watch**

- Is every signal felt, and can you tell them apart? Is 20 % still felt?
- Does the rumble always stop?
- Does the car get faster for 3 seconds, and slower again after it?

**What it means**

- Grid sends the strength as 0 to 255. If 20 % is not felt, the lowest choice has to go up.

**Write down:** lowest strength you feel · signals that are hard to tell apart

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] A20 · Drive without a race, and a driver's throttle curve

*Should · 10 min*

**Do**

1. Home: *Let the cars drive*. Drive two cars, then *Stop the cars*. Do it again and start a race.
2. Database › Drivers: give one driver *Very gentle*, the other *Direct*. Start a race with both and compare half trigger.
3. Swap the two drivers and start again.

**Watch**

- Do the cars drive with no race on, and stop at once?
- Does the curve belong to the right car, also after the swap?
- Is full trigger equally fast for both?

**What it means**

- If the cars do not move without a race, the ready state (1) holds them, as in A18.

**Write down:** seconds between the choice of the driver and "Last written" on the device page

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

## Damage and penalties from the device

The race systems rework (docs/previews/race-systems-damage-penalties.html, DP1–DP11). Grid assumes these work; each test checks one thing the
virtual devices cannot tell. Use a race setup with a Damage system (A deslot costs: By the time off), a Penalty system (its part Deslots) and
Car control on.

### [ ] D1 · A deslot's time off (oXigen)

*Must · 10 min · for DP2*

**Do**

1. Race; take car 1 off the slot for about 1 s, then 5 s, then 10 s (a stopwatch beside you).

**Watch**

- Race Control: the damage of car 1 goes up 1, then 2, then 3 points, each when the car is back in the slot.

**What it means**

- Confirms that the on-track bit's off and on edges give the time off within a few tenths, so the 2 s and 8 s steps are fair.

**Write down:** points 1 / 2 / 3? · the time off in the log against the stopwatch

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] D2 · Damage that slows and softens the brake (oXigen and Carrera)

*Must · 15 min · for DP4*

**Do**

1. oXigen: give car 1 Light damage (3 points), then Medium (6) with the Race Director's buttons. Drive it.
2. Carrera (speed words on, Car control on): the same with car 1.

**Watch**

- oXigen: the top speed drops to about 95 %, then 88 % with a softer brake (90 %). Carrera: one speed step, then still one, then Heavy two.
- A repair gives the speed back.

**Write down:** felt slower? · brake softer? · Carrera steps? · back after the repair?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] D3 · The hold in the pit lane (oXigen, Carrera host throttle)

*Must · 15 min · for DP5, DP9*

**Do**

1. oXigen: give car 1 Light damage, pit it and stop. Keep the trigger pressed after a few seconds.
2. Carrera (firmware 3.38/3.39, host-throttle holds on): the same; then give a stop-go (Race Control) and pit.

**Watch**

- The car cannot move for the repair's 10 s (oXigen from the moment it stood still, Carrera from the pit entry), then drives off.
- The lane card counts the hold down.

**Write down:** held? · for how long? · released by itself?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] D4 · A drive-through through the pit lane

*Must · 15 min · for DP8*

**Do**

1. oXigen: let car 1 get a drive-through (three deslots in a few laps with "A repeat offender gets: Drive-through"), then drive through the pit lane.
2. Carrera: the same with car 1; drive into the pit lane without stopping.

**Watch**

- oXigen: the car's pit-lane speed is limited while it has one to serve; the penalty is gone after the pass.
- Carrera: Grid drives the car through the pit lane at a slow level; does the pit bit come on for a car that does not stop?
- Not served within 3 laps: it becomes a stop-go of 5 s.

**Write down:** limited? · Carrera pit bit on a pass? · served? · stop-go after 3 laps?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] D5 · A jump start by car (oXigen)

*Must · 10 min · for DP10*

**Do**

1. Start a race; car 2 squeezes the trigger halfway during the red lights, car 1 rests a finger on it.

**Watch**

- Does the dongle report the trigger while the race state is Stop? The log has "oxigen-jumpstart" for car 2 only; car 2 has a drive-through at the start.

**Write down:** trigger reported at red? · only car 2? · the 15 % about right?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] D6 · Two cars off together, and an overtake under yellow

*Should · 15 min · for DP3, DP11*

**Do**

1. oXigen: knock car 1 into car 2 so both leave the slot.
2. Under a plain yellow (a race without a Safety Car system, or after "Only a yellow"), let car 2 pass car 1 at the line; then again while car 1 is in the pit lane.

**Watch**

- A contact card on Race Control (no flag), "Car 1 caused it" gives car 1 its 2 damage points.
- The first pass costs car 2 two penalty points; the second nothing. Under the Safety Car only the Safety Car's own rule counts the place (R3).

**Write down:** card? · the two times off on it · points for the pass?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

## The race systems together

All the race systems on at once (Damage, Penalties, Weather, Tyre Wear, Fuel, Car Failures, a Safety Car system, Balance of Power, a class,
rookie protection, an endurance race with two drivers on one car, Push and Save), Car control on. Each test checks that what the systems ask of
the car comes to one thing on the device.

### [ ] R1 · One stop for all the work (oXigen, Carrera host throttle)

*Must · 20 min · for the shared pit hold*

**Do**

1. oXigen: wait until car 1's driver swap is due, give it Light damage, and pit it with fuel used; stop in the pit lane and keep the trigger pressed after a few seconds.
2. Carrera (firmware 3.38/3.39, host-throttle holds on): the same with car 1 (Carrera refuels by itself).

**Watch**

- The car cannot move from the moment it stood (oXigen) or entered (Carrera) until the last of the repair, the refuel, the tyres and the swap is done, then drives off at once.
- Race Control shows one hold chip for the car (and on oXigen the refuelling with its Release button), never a moment of speed in between.

**Write down:** held without a gap? · released with the last work? · the round button ends only the refuelling?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] R2 · A rookie's deslots in the rain (oXigen)

*Should · 15 min · for the deslot points*

**Do**

1. Put the weather to Wet. A Rookie driver (rookie protection on) takes the car off for about 4 s, twice; then short offs until the seventh deslot.

**Watch**

- Race Control: the first crash adds no damage, the second one point (a quarter each: 2 points × 0.5 for the rain × 0.5 for the rookie).
- The first six deslots are free, the seventh costs the penalty points (3 free × 1.5 + 2).

**Write down:** damage after 1 and 2? · the deslot that first cost points?

Result: ☐ as expected ☐ different ☐ not done · Log file: ________

Notes: ______________________________________________

### [ ] R3 · A place gained under the Safety Car, then under a plain yellow (oXigen)

*Should · 15 min · for the yellow overtakes*

**Do**

1. Raise the Safety Car; let car 2 pass car 1 at the line.
2. Press "Only a yellow"; let car 2 pass car 1 again.

**Watch**

- The first pass: the Safety Car's line in the log, its points once (no yellow-pass line). The second: the yellow-pass line, its points once.
- Under the Safety Car the dongle holds every car at its pace, and a car's own lower speed (damage, rain, rookie) stays lower.

**Write down:** points for each pass? · pace and the lower speed?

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
| O12 Lanes locked under yellow (race state 15) | | |
| O13 The pit-lane speed limit (command 1) | | |
| O14 The maximum brake (command 5): see OS1 | | |
| O15 The buttons in the records (arrows, both arrows, round button) | | |
| O16 A car standing still on the track (the automatic call) | | |
| O17 The firmware owner in byte 8 | | |
| O18 Capture ChronO2 with a serial port monitor | | |
| O19 The radio power (command 4) | | |
| O20 The track power in steps (byte 1) | | |
| O21 Five commands per car: see OS3 | | |
| O22 The pit-lane speed of one car (command 1, individual): see OS2 | | |
| O23 Send a car to the pit lane | | |
| O24 Restart the dongle | | |
| O25 The minimum lap time | | |
| O26 Restart after a red flag, and a car lifted in the pit lane | | |
| O27 The radio link and the firmware of every car | | |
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
| C15 The Control Unit's ranking and the clock reset | | |
| C16 Filling the tanks at the start | | |
| C17 An empty tank | | |
| C18 Program by the keys | | |
| C19 CODE from Grid | | |
| C20 Keep awake | | |
| C21 The false-start lamp | | |
| C22 A speed word in a race | | |
| C23 Tank of cars 5/6 by J 2 | | |
| C24 Lane timing mode | | |
| C25 Short circuit (hardware 8 only) | | |
| D1 A deslot's time off (oXigen) | | |
| D2 Damage that slows and softens the brake | | |
| D3 The hold in the pit lane | | |
| D4 A drive-through through the pit lane | | |
| D5 A jump start by car (oXigen) | | |
| D6 Two cars off together, and an overtake under yellow | | |
| R1 One stop for all the work | | |
| R2 A rookie's deslots in the rain | | |
| R3 A place gained under the Safety Car, then under a plain yellow | | |

| Test | Result | Log file |
| --- | --- | --- |
| A0 Identify the powerbase | | |
| A1 Connection rules | | |
| A2 Cadence and round-robin | | |
| A3 Lap timing | | |
| A4 Lap loss across a link drop | | |
| A5 Link loss safety | | |
| A6 The states and the power | | |
| A7 Power multiplier | | |
| A8 The ghost car (app-driven) | | |
| A9 The pit stop with the brake button | | |
| A10 Track fault | | |
| A11 Controller bits and jump starts | | |
| A12 Car ID programming | | |
| A14 Throttle curves | | |
| A15 Six cars, 30 minutes | | |
| A16 Other firmware | | |
| A17 Bluetooth on this computer | | |
| A18 Car calibration | | |
| A19 KERS and the controller rumble | | |
| A20 Drive without a race, and a driver's throttle curve | | |

Left out on purpose: the raw protocol checks Grid never depends on, which need a terminal program instead of Grid (oXigen T2 timer bytes, T6 DTR and the 32-byte limit, T7 the yellow dongle; Carrera T3 request checksums, T5 the extra status characters, T8b the fuel key from the PC, T12 hardware 8, T13). They stay in the research checklists in the Oxigen and Carrera folders.
