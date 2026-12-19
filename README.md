<p align="left">
  <img src="build/icon.png" alt="SlotForge Grid icon: a two-lane slot track drawn as a G, with a slot car on its outer lane" width="96" align="right">
  <img src="docs/images/slotforge-brand.png" alt="SlotForge — Slotcar App Collection" width="400">
</p>
<br clear="both">

# SlotForge Grid

**Full grid. Full control.**

SlotForge Grid is a desktop race manager for **digital** slotcar tracks. It connects to a **Slot.it oXigen** dongle, a **Carrera Digital 124/132** Control Unit or a **Scalextric Pro (ARC Pro)** powerbase and does more than count laps: Grid starts, slows and stops the cars, follows the pit lane and the deslots, and runs practice, qualifying, races, heats, championships and endurance events with up to 39 cars.

Use it for a quick practice at home or a full club night, with live displays on a second monitor, TV or phone. Start with plain timing, then add fuel, tyres, weather, damage and penalties. With oXigen, those race systems slow the car on the track itself, not only on the screen.

[Download Grid](https://github.com/theDutchmanJames/SlotForgeGrid/releases/latest) · [See the app](#pictures-of-the-app) · [Explore the features](#features-and-functionality) · [How to install](#how-to-install) · [Report a problem](#reporting-problems)

## SlotForge App Collection

SlotForge Grid is part of the **SlotForge App Collection**—apps for running your races, designing and 3D printing tracks, bodies and chassis, managing your cars, designing their appearance and exploring their performance.

- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeTiming/main/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Timing](https://github.com/theDutchmanJames/SlotForgeTiming)** — Time laps, manage races and championships, and create custom race displays for analogue slotcar tracks.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgePaddock/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Paddock](https://github.com/theDutchmanJames/SlotForgePaddock)** — Organize your slotcar collection, photographs, parts, setups and maintenance in a virtual garage and workshop.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeCircuit/main/app/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Circuit](https://github.com/theDutchmanJames/SlotForgeCircuit)** — Design slotcar tracks, including routed and FreeForm layouts, and export track data for Timing's Live Tracker.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeFoundry/main/assets/slotforge-foundry.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Foundry](https://github.com/theDutchmanJames/SlotForgeFoundry)** — Turn slotcar track into printable parts, plan a layout and edit any STL.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeAnvil/main/desktop/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Anvil](https://github.com/theDutchmanJames/SlotForgeAnvil)** — Turn any car model into a light, printable slotcar body.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeFrame/main/desktop/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Frame](https://github.com/theDutchmanJames/SlotForgeFrame)** — Design a printable slotcar chassis and motor pod around your wheels, motor and gears.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeTelemetry/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Telemetry](https://github.com/theDutchmanJames/SlotForgeTelemetry)** — Explore gearing, motors, tyres and weight, compare setups, and analyse recorded lap times.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeLivery/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Livery](https://github.com/theDutchmanJames/SlotForgeLivery)** — Plan paint schemes, stripes, race numbers and decals on editable 2D car templates.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeDecals/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Decals](https://github.com/theDutchmanJames/SlotForgeDecals)** — Size and arrange artwork into decal sheets, then export a PDF for printing.

Visit each app's repository for its features, downloads and getting-started guide. Grid, Timing and Paddock on the same computer share one car library.

## Pictures of the app

[![Home: a club night with ten cars, each with its driver, controller, car and driver level](docs/screenshots/home.png)](docs/screenshots/home.png)

*Home with a sample club night on the virtual oXigen dongle. Click any picture to open it at full size.*

| The race | Race Control | Results |
| :---: | :---: | :---: |
| [![The race screen: race state, flags, track power, the order with rookie and kid speeds, and the car table](docs/screenshots/race.png)](docs/screenshots/race.png) | [![Race Control's car table: laps, gaps, trigger use, lap, pit and call buttons for each car](docs/screenshots/race-control.png)](docs/screenshots/race-control.png) | [![Results with controller incidents, trigger use and lane changes for each driver](docs/screenshots/results.png)](docs/screenshots/results.png) |

| oXigen dongle | Car control | Help |
| :---: | :---: | :---: |
| [![The oXigen dongle connected and counting laps under Timing Hardware](docs/screenshots/oxigen.png)](docs/screenshots/oxigen.png) | [![A race setup's Car control: damage, failures, an empty tank and driver levels set the car's top speed](docs/screenshots/race-setup.png)](docs/screenshots/race-setup.png) | [![Help with the first-race guide and topics by task](docs/screenshots/help.png)](docs/screenshots/help.png) |

## Features and functionality

Use Grid for a few laps at home or a complete club race meeting. Start with basic timing, then choose the extra rules, displays and announcements that suit your event.

### Race formats for digital tracks

- Run **Free Practice, Qualifying, Qualy Shootout, Races, Heat races, Endurance Races, Solo and Time Token Sessions**, ending by time, laps or distance.
- Race with **up to 20 cars** on an oXigen track (any controller ID 1–39) or **6 cars** plus the ghost and pace car on Carrera, or **6 cars** by their car ID on Scalextric Pro. Every row on Home is a car with the controller or car address that drives it. Digital cars change lanes, so a heat says who races, not in which lane.
- Plan heats by the number of cars that race at once, add finals, Swap Seats, teams with driver swaps, Multi-Class and Virtual Rivals.
- Take the starting grid from qualifying straight onto Home.
- Review every race in the Director's Final Check: invalidate laps, disqualify, adjust and finalise the classification before saving it.

### Car control, pairing, ghost and pace car

- **Pair** a car on Home and press a button on its oXigen controller, or choose the Carrera address. Grid shows a car without a controller, two cars on one controller, and a car it has not seen yet.
- **Car control (oXigen):** damage, a failure, an empty tank, Balance of Power, weather, tyres, a penalty and the Race Director set a car's top speed, brakes and pit-lane speed. Each car keeps the lowest of its sources, and Race Control shows why.
- **Driver levels:** Kid, Rookie, Club and Pro cap each car's speed. **Rookie protection** lets a new driver earn speed with clean laps and forgives some mistakes.
- **Ghost car:** *Beat the Ghost*, *Pacer* or *Smart ghost*, never classified. On oXigen it is a controller nobody holds, at a speed Grid corrects every lap; on Carrera it is ghost car 7.
- **Pace car (Carrera):** a yellow flag sends it out of the pit lane.

### Race systems built around the hardware

Fuel, tyre wear, weather, damage, car failures, penalties, safety car, Push & Save, Balance of Power, resource systems and championships—all fed by what the cars report:

- **Deslots** from the cars become damage points, penalties and, when several cars go off together, an automatic Safety Car.
- **Weather and tyres** lower the grip, and with car control the cars really go slower in the wet.
- **Fuel** follows the trigger: flat out uses more. The pit lane refuels, and an empty tank slows the car.
- **Failures** slow or stop the car itself until it is repaired in the pit lane.
- **Penalties** become a slow-down or a drive-through that the car has to serve.

### Flags, the Track Call and controller incidents

- An oXigen controller's **call button** reaches Race Control and names the car. On a Carrera track, calls go through the flags.
- Grid sends the race state to the cars: Start runs them, a pause or red flag stops them, a yellow flag slows them, the end of the race stops them.
- **Controller incidents** for each car—deslots, resets, link drops, battery warnings, missed laps, pit-lane visits, calls and speed limits from damage or penalties—are saved with every result, added up in the statistics and printed in the race report.
- **Trigger use** and **lane changes** for each driver: how much of the lap they spent flat out, how often they lifted, how often they changed lanes.

### Race screens for a full grid

- Race screens, the Leaderboard, Race Over, results and Live Race for every car in the race, each car shown by its **number in its colour**.
- **The car table** with a filter strip for large fields: by state, class, driver or number.
- **Device fields** on the Leaderboard: controller, link and battery, pit, trigger, speed limit and the Control Unit's fuel.
- **Sector times** from the Carrera Check Lanes: best sectors and the theoretical best lap.
- The full SlotForge screen designer: layouts, Widget Builder, leaderboards, charts, image sets, themes, audio sets and commentary, plus widgets for the trigger, the ghost car and the driver levels.

### Keep drivers, cars and tracks together

Manage your drivers, slotcars, tracks and teams in **Database**. **Results and Records** keeps every race with its personal bests and track records; **Statistics** follows each driver and car over time, with their deslots, trigger use and incidents. The Garage shows a car's deslots and its device history.

### Race cars from SlotForge Paddock

Grid, Timing and Paddock under the same user account on one computer use **one shared car library**. A car added in Paddock is ready to race in Grid, and Grid's races appear in that car's history in Paddock.

### Second screens, phones and race control

Show the race on a second monitor or TV, or follow it on phones and tablets on the same local network. The Race Director and Tokens pages are protected by a password you set.

### Content Packs and code plugins

Share layouts, designs and themes as Content Packs, and extend the app with code plugins: widgets, pages, tools and race rules. Plugins can show any of the 39 cars with what the device reported.

### Help and calculations explained

The in-app **Help** (App Settings → Help) covers every page, including oXigen, Carrera, pairing, the ghost and pace car, sector times and device fields. **App Settings → Calculations** shows the formulas behind the race rules with worked examples.

### Connect your digital track

Choose the device in **App Settings → Timing Hardware**. One device times the race at a time. Each device page also has a **virtual** dongle, Control Unit or powerbase, so you can try everything without a track.

| Device | Support in this version |
| --- | --- |
| **Slot.it oXigen**<br>O204b dongle, firmware 4.13 or later (4.15 recommended) | Up to 20 cars per track (controller IDs 1–39), as Slot.it gives it: 40 cars on 2 tracks with 2 dongles. Laps and lap times from the cars and the dongle; race state, top speed, brakes, pit-lane speed and minimum speed sent to each car; pit lane, deslots, trigger, lane changes, call button, link and battery reported by each car. |
| **Carrera Digital 124/132**<br>Control Unit 30352 by PC-Unit 30349 (serial) or AppConnect 30369 (Bluetooth) | Up to 6 cars plus the ghost car (7) and the pace car (8). The Control Unit's start lights and clock time the race; Grid presses START and PACE CAR, follows the pit lane and fuel, programs speed, brake and tank, drives the Position Tower and reads Check Lane sector times. |
| **Scalextric Pro (ARC Pro)**<br>ARC Pro powerbase C8435 in digital mode, over Bluetooth | Up to 6 cars by their car ID (1–6). Lap times from the powerbase's clock (0.01 s); Grid runs the start lights and sets each car's power (speed limits, the yellow flag, a stop-go held at power 0), with **Stop all cars** beside the flags. A lost link shows a red banner and pauses the race (the cars keep going: switch the power off at the powerbase); a lap that may have been missed is flagged for Race Control. Pit zone after the line, a pit lane around the powerbase, or none; car ID programming. ARC One and ARC Air are not supported. |
| **None** | The number keys, or simulated cars, to try the app or to time by hand. |

Grid has been tested with its virtual dongle, virtual Control Unit and virtual powerbase and with recorded device data. Grid is for digital tracks only; for analogue timing hardware, use [SlotForge Timing](https://github.com/theDutchmanJames/SlotForgeTiming).

## How to install

Open the **[latest release](https://github.com/theDutchmanJames/SlotForgeGrid/releases/latest)** and expand **Assets**. Choose the finished app for your computer. **Desktop downloads need no Node.js, coding or terminal commands.** The source ZIP and GitHub's automatic Source code downloads are for building it yourself.

| Your computer | Choose this download |
| --- | --- |
| **Windows · Intel/AMD 64-bit** | **Portable-x64.exe** to try the app, or **Setup-x64.exe** to install it for regular use. |
| **macOS** | Use a Mac DMG or ZIP only when listed in that release's assets. **mac-x64** supports Intel; **universal** supports Intel and Apple Silicon. Check the release notes for the build provided. |
| **Linux · Debian/Ubuntu-based, Intel/AMD 64-bit** | **.deb**, opened with your package installer. |
| **Linux · other compatible distributions, Intel/AMD 64-bit** | **.AppImage**, with permission to execute enabled. |

### Windows: try Portable, then install if you like it

1. Download the file ending in **Portable-x64.exe**. If supplied inside a ZIP, extract it first.
2. Double-click it and explore Grid without installing. Choose **None** under Timing Hardware, or use the virtual oXigen dongle or virtual Control Unit to try simulated cars.
3. If you like the app and want to use it long term, download **Setup-x64.exe**, run it and follow the installation wizard. Use the installed shortcut for everyday racing.

Windows downloads are unsigned. If Windows displays a security prompt, check that the file came from this repository before choosing any option to run it. The oXigen dongle and the Carrera PC-Unit may need their own USB drivers.

### macOS

1. Check the release notes and assets for a Mac build compatible with your computer, then download and open its **.dmg**. If that release has no Mac download, keep your existing version until a compatible build is available.
2. Drag **SlotForge Grid** into **Applications**.
3. Open it from Applications, then eject the disk image.

The Mac app is ad-hoc signed, not Apple Developer ID signed or notarized. If macOS blocks the first launch, use **System Settings → Privacy & Security → Open Anyway** if offered and you trust the download. The ZIP is an alternative: extract it and move the app into Applications.

### Linux

**Debian/Ubuntu-based systems:** open the **.deb** with your software/package installer, choose **Install**, then launch Grid from the applications menu.

**AppImage:** save the file, open **Properties → Permissions**, enable **Allow executing file as program** or your distribution's equivalent, then double-click it. AppImage support depends on your distribution and FUSE configuration; the DEB is an alternative on Debian-based systems.

The oXigen dongle and the Carrera PC-Unit connect as serial devices; your user may need access to them (on most distributions, membership of the `dialout` group). See [native build and platform details](docs/DESKTOP-RELEASES.md).

### Run or build from source

For new users building the source, start with the **Quick Build files**. They skip the automated checks while installing missing build dependencies and packaging the app. The regular build scripts run the checks first.

The **[complete source guide](docs/BUILDING-FROM-SOURCE.md)** explains Node.js installation, extracting the correct folder, double-click builds and complete terminal command blocks.

### Your first race

1. A fresh install shows the **setup guide** on Home: a track, drivers, cars, the timing device, the controllers and a 3-lap test race.
2. Open **App Settings → Timing Hardware** and connect the oXigen dongle, the Carrera Control Unit or the Scalextric Pro powerbase. To explore without a track, use the virtual dongle, Control Unit or powerbase.
3. Create a **Race Setup**, choose the session and how it ends, and switch on the race systems and **Car control** you want.
4. On **Home → Start a Race**, put the drivers and cars on the car slots and check the pairing.
5. Start the session. After it ends, review the laps and classification in the Director's Final Check before saving the results.
6. Configure race screens, leaderboard rows, charts, widgets and the Results screen under **Customization**.

Open **App Settings → Help** whenever you need an explanation. **App Settings → Calculations** provides worked examples of the race rules and the settings that control them.

### Updating, backups and moving computers

The app keeps its database in its user-data folder, separately from the installed program. On Windows this is normally:

```text
%APPDATA%/slotforge-digital/
```

Everything stays on your computer: Grid has no account and no cloud service, and its network features (Share the race, a Paddock connection) are off until you switch them on and stay on your local network. Grid tells you when a new release is available here.

Before updating, create a complete backup through **App Settings → Backups and storage**, close Grid, then install or open the new release. Make a backup before moving to another computer or replacing an existing database. The portable executable also uses the app's normal user-data folder.

## Reporting problems

Open a [GitHub issue](https://github.com/theDutchmanJames/SlotForgeGrid/issues) and include:

- Your app version and operating system.
- What you expected, what happened, and the steps needed to reproduce it.
- A screenshot and the exact error message, if one appears.
- For device problems: the oXigen dongle and its firmware, the Carrera Control Unit and its firmware and whether it is connected by cable or Bluetooth, or the Scalextric Pro powerbase and its firmware (shown on its page). A **capture log** helps: App Settings → Timing Hardware → the device → **Diagnostics** → **Save log**.
- For display problems: window size, interface scaling, theme and a sample layout/widget export if relevant.
- For Paddock connections: the other app's version and the operation that failed.

Use sample data or a small export where possible. **App Settings → Updates and help → Save diagnostics** writes a report without passwords, names or pictures; read it before you share it. The in-app **Help** and [source-build troubleshooting](docs/BUILDING-FROM-SOURCE.md) may answer setup questions.

## License and copyright

SlotForge Grid is made by theDutchmanJames. Copyright 2026 theDutchmanJames.

SlotForge Grid is provided under the **SlotForge Source-Available License 1.0 — No Software Sales or Paid Access**.

- Personal, educational, club and internal business use are permitted without charge.
- You may study, modify and share free copies, keeping the licence and notices and identifying your modifications.
- Selling the app, including modified versions or copies bundled into paid offerings, or charging for access requires separate written permission.
- You may use or sell your own original widgets, layouts, audio/image sets and race reports, subject to any rights in included third-party material. This does not permit selling the app itself.
- Voluntary donations are allowed when access and use do not depend on payment.

See [LICENSE](LICENSE) for the full terms. Third-party components retain their own licences. For an older release, check the licence included with that download.
