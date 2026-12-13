<p align="left">
  <img src="build/icon.png" alt="SlotForge Grid icon: a two-lane slot track drawn as a G, with a slot car on its outer lane" width="96" align="right">
  <img src="docs/images/slotforge-brand.png" alt="SlotForge — Slotcar App Collection" width="400">
</p>
<br clear="both">

# SlotForge Grid

**FULL GRID. FULL CONTROL.**

SlotForge Grid is a desktop race manager for **digital** slot racing. It connects to a **Slot.it oXigen** dongle or a **Carrera Digital 124/132** Control Unit, and it does more than count laps: Grid starts, slows and stops the cars, follows the pit lane, and runs practice, qualifying, races, heats, championships and endurance events with up to 39 car slots.

Run a quick practice at home or a full club night. Add fuel, tyres, weather, damage and penalties when you want them, show the race on a second screen or on phones, and keep drivers, cars, tracks and results together on your own computer.

**Status:** version 1.0.0. The oXigen and Carrera support is tested against Grid's virtual dongle and virtual Control Unit and against recorded data; the checks on real hardware are still to be done (see the [race-night hardware tests](docs/RACE-NIGHT-HARDWARE-TESTS.md)).

[Supported hardware](#supported-hardware) · [Features](#features) · [How to install](#how-to-install) · [Data and privacy](#data-and-privacy) · [Reporting problems](#reporting-problems)

## SlotForge App Collection

SlotForge Grid is part of the **SlotForge App Collection**: apps for timing races, managing your cars, designing tracks and exploring their performance.

- **SlotForge Timing**: the lap timer and race manager for analogue tracks. Grid started as a copy of Timing 2.7 and shares its race engine, its screen designer and its car library.
- **SlotForge Paddock**: your slotcar collection, photographs, parts, setups and maintenance. Paddock, Timing and Grid use the same car library on this computer.
- **SlotForge Circuit**: track design. Grid imports a Circuit track and its artwork for the Live Track view.
- **SlotForge Telemetry**, **SlotForge Decals** and **SlotForge Livery**: performance analysis, decal sheets and paint schemes.

## Supported hardware

Choose the device in **App Settings → Timing Hardware**. One device times the race at a time. Each device page also has a **virtual** dongle or Control Unit, so you can try everything without a track.

| Device | What Grid does with it |
| --- | --- |
| **Slot.it oXigen**<br>blue O204b dongle, firmware 4.13 or later (4.15 recommended) | Up to 20 cars, Slot.it's own figure (Grid accepts controller IDs 1–39). One controller per car, paired on Home. Laps come from each car's own lap count, with the dongle's lap times. Grid sends the race state to the cars: Start runs them, a pause or a red flag stops them, a yellow flag slows them, the end of the race stops them. **Per-car speed limits** (car control) from damage, failures, an empty tank and Balance of Power. The car reports the **pit lane** and its **deslots**. A controller's call button reaches the race and names the car. Link and battery warnings per controller. |
| **Carrera Digital 124/132**<br>Control Unit 30352, by the PC-Unit 30349 (serial) or AppConnect 30369 (Bluetooth) | Up to 6 cars, plus the **ghost car (7)** and the **pace car (8)**. The Control Unit runs the **start lights** and Grid follows them; every crossing is timed by the Control Unit's own clock. Grid presses START and PACE CAR on it, and the pace car goes out under a yellow flag. Pit lane and fuel from the pit-lane adapter, with the choice of the Control Unit's fuel or Grid's own. **Program a car** (speed, brake, tank) from the Garage. The race positions and the leader's lap go to the **Position Tower** and lap display. **Check Lanes** give sector times. |
| **None** | The number keys, or simulated cars, to try the app or to time by hand. |

Where a behaviour still waits for a real-hardware check, the app says so. For example, *Power off: hold START* for a red flag on a Carrera track stays unavailable until it has been tried on a real Control Unit; until then the pace car comes out. The [race-night hardware tests](docs/RACE-NIGHT-HARDWARE-TESTS.md) list every open check.

Grid does not support analogue timing hardware. For analogue tracks, use SlotForge Timing.

## Features

### Race formats for digital tracks

- **Free Practice, Qualifying, Qualy Shootout, Races, Heat races, Endurance Races, Solo and Time Token Sessions**, ending by time, laps or distance.
- **Up to 39 car slots.** Every row on Home is a car (Car 1, Car 2 …) with the controller or car address that drives it. A heat says who races, not in which lane: digital cars change lanes, so there is no lane rotation.
- Heats by the number of cars that race at once, finals, Swap Seats, teams with driver swaps, Multi-Class and Virtual Rivals.
- The starting grid from qualifying on Home.
- The Director's Final Check after every race: review laps, disqualify, adjust and finalise before saving.

### Car control, pairing, ghost and pace car

- **Pairing:** press **Pair** on a car's row and then a button on the oXigen controller, or choose the Carrera address. Red shows two cars on one controller or a car without one; amber a car not seen yet. A pairing stays with the car slot when the drivers move between heats.
- **Car control (oXigen):** the race systems slow the car itself. Damage, a failure, an empty tank and Balance of Power each set a top speed, and the race log keeps the reason.
- **Ghost car:** *Beat the Ghost*, *Pacer* or *Smart ghost*, never classified. On oXigen it is a linked controller nobody holds, at a speed Grid corrects every lap. On Carrera it is the ghost car 7: Grid times it and names the level to program it at.
- **Pace car (Carrera):** a yellow flag sends it out of the pit lane.
- Widgets: **Ghost Car**, **Ghost vs the Field** and **You vs the Ghost**.

### Flags, the Track Call and incidents

- **The Track Call follows the device:** an oXigen controller's call button names the car on Race Control. On a Carrera track no call button reaches the computer, so calls go through the flags.
- **Controller incidents** per car: deslots, resets, link drops, battery warnings, missed laps, pit-lane visits, calls and speed limits. They are saved with every result, added up in the statistics and printed in the race report.
- The **Damage System** takes its points from incidents and deslots.

### Race screens for a full grid

- Race screens, the Leaderboard, Race Over, results and Live Race for up to 39 cars. Every car is shown by its **number in its colour** (the car roundel).
- **The car table** for more than 8 cars, with a **filter strip** for 9 to 39 cars: by state, class, driver or number.
- **Device fields** on the Live Race Leaderboard: controller or address, link and battery, pit, speed limit and the Control Unit's fuel, with slim rows for the ghost car and the pace car.
- **Sector times** from the Carrera Check Lanes: the Sector Times widget, the best sectors and the theoretical best lap, kept with the result and in the race report.
- The screen designer of SlotForge Timing: layouts, Widget Builder, leaderboards, charts, image sets, themes, audio sets and commentary with digital race calls.

### Race systems

Fuel, tyre wear, weather, damage, car failures, penalties, safety car, Push and Save, Balance of Power, resource systems and championships, as in SlotForge Timing. With oXigen car control on, these systems slow the car on the track, not only on the screen.

### Second screens, phones and race control

Show the race on a second monitor or a TV, or follow it on phones and tablets on the same wifi. The Race Director and Tokens pages are protected by a password you set.

### Content Packs and plugins

Share layouts, designs and themes as Content Packs, and extend the app with code plugins: widgets, pages, tools and race rules. Plugin Display API 2 shows any of the 39 cars with what the device reported. Grid takes the packs and plugins made for SlotForge Timing 2.7.

### Help and calculations

The in-app **Help** (App Settings → Help) covers every page, with topics for oXigen, Carrera, pairing, the ghost and pace car, sector times and device fields. **App Settings → Calculations** shows the formulas behind the race rules with worked examples.

### What is not in Grid

Grid is digital only. Compared with SlotForge Timing it has no analogue timing hardware, no lane rotation, no lane lengths (every car drives the one track length), no lane statistics and no lane sensor test.

## How to install

Grid has no published download yet: build it from the source.

### Run or build from source

You need **Node.js 22.18 or newer** (the LTS version from [nodejs.org](https://nodejs.org)).

| Your computer | Run this file in the app folder | What you get in **dist** |
| --- | --- | --- |
| Windows | `build-windows-quick.bat` (or `build-windows.bat` with the checks) | `SlotForgeGrid-1.0.0-Portable-x64.exe` and `SlotForgeGrid-1.0.0-Setup-x64.exe` |
| macOS | `build-mac-quick.command` (or `build-mac.command`) | `SlotForgeGrid-1.0.0-mac-universal.dmg` and `.zip` |
| Linux | `build-linux-quick.sh` (or `build-linux.sh`) | `SlotForgeGrid-1.0.0-linux-*.AppImage` and `.deb` |

The quick files skip the automated checks; the normal files run them first. From a terminal: `npm install`, then `npm start` to run the app, or `npm test` for the checks.

The [source guide](docs/BUILDING-FROM-SOURCE.md) explains each step, and [native build and platform details](docs/DESKTOP-RELEASES.md) covers the packaging. Both guides were written for SlotForge Timing and still use its names; the steps are the same for Grid.

Windows builds are unsigned, and the Mac app is only ad-hoc signed: macOS may ask you to confirm the first start under **System Settings → Privacy & Security → Open Anyway**.

### Your first race

1. A fresh install shows the **setup guide** on Home: a track, drivers, cars, the timing device, the controllers of the cars and a 3-lap test race.
2. Connect the device in **App Settings → Timing Hardware**: plug in the oXigen dongle and press **Connect & use**, or connect the Carrera Control Unit by its PC-Unit (or choose **Bluetooth (AppConnect)**). No track at hand? Use the virtual dongle or the virtual Control Unit.
3. Create a **Race Setup**: choose the kind of session and how it ends, and switch on the race systems and **Car control** you want.
4. On **Home → Start a race**, put the drivers and cars on the car slots and check the pairing.
5. Start the race. Afterwards, review it in the Director's Final Check and save the results.

## Data and privacy

Everything stays on your computer. Grid has no account and no cloud service.

- The database (SQLite) is in the app's user-data folder; on Windows that is `%APPDATA%\slotforge-digital\`. Backups are made by themselves and by hand under **App Settings → Backups and storage**.
- **The shared library:** Grid, SlotForge Timing and SlotForge Paddock under the same user account on this computer use one car library. A car added in one app appears in the others. Each app keeps its own race history and settings.
- Grid imports the drivers, cars, tracks and designs of a SlotForge Timing export file. Timing's backups are not restored into Grid.
- Network features are off until you switch them on, and stay on your local network: **Share the race** (phones and second screens) and a **Paddock Dealership** connection.
- **Save diagnostics** (App Settings → Updates and help) writes a text file for a bug report, without passwords, names or pictures. You choose where it is saved; the app never sends it.
- Grid has no update check yet, because it has no public download location.

## Reporting problems

Tell the maker of the app, and include:

- The app version (the *Updates and help* tile on the App Settings overview) and your operating system.
- The device: the oXigen dongle and its firmware, or the Carrera Control Unit and its firmware, and whether it is connected by cable or Bluetooth.
- What you expected, what happened, and the steps to make it happen again.
- The **capture log** of the device (App Settings → Timing Hardware → the device → switch **Diagnostics** on → **Monitor** → **Save log**) and a **diagnostics file** (App Settings → Updates and help → **Save diagnostics…**). Read them before you send them.

## License and copyright

SlotForge Grid is made by theDutchmanJames. Copyright 2026 theDutchmanJames.

SlotForge Grid is provided under the **SlotForge Source-Available License 1.0 — No Software Sales or Paid Access**.

- Personal, educational, club and internal business use are permitted without charge.
- You may study, modify and share free copies, keeping the licence and notices and identifying your modifications.
- Selling the app, including modified versions or copies bundled into paid offerings, or charging for access requires separate written permission.
- You may use or sell your own original widgets, layouts, audio/image sets and race reports, subject to any rights in included third-party material. This does not permit selling the app itself.
- Voluntary donations are allowed when access and use do not depend on payment.

See [LICENSE](LICENSE) for the full terms. Third-party components retain their own licences.
