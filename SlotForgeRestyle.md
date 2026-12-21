# SlotForge Restyle

The shared look of the SlotForge apps, first built in SlotForge Timing 2.4.0 (November 2026).
This file is the source to copy from: every style has a **name**, what it is for, which elements it applies to,
the markup it expects, and CSS you can paste. Timing's own `renderer/styles.css` holds the same rules,
spread over older layers; the CSS here is the final result in one block per style.

**For a Claude session restyling another SlotForge app:** read [How to adopt](#how-to-adopt) first, then
take the styles you need from the [catalogue](#the-catalogue). Rename the class names to the app's own,
or add these class names to its markup. Keep the [Rules of the look](#rules-of-the-look).

---

## The catalogue

| Name | What it is | Used in Timing for |
|---|---|---|
| [Graphite](#graphite) | The colour tokens: neutral surfaces, one accent | Everything |
| [Type Trio](#type-trio) | Barlow Condensed titles, Segoe UI / Inter text, Roboto Mono numbers | Everything |
| [Paint](#paint) | The colour of a system (`--c`), used only as a highlight | Race systems, their icons, tiles and bars |
| [Pit Buttons](#pit-buttons) | One button family: primary, secondary, outline, danger, icon, small | Every button outside the race screen |
| [Paddock Rail](#paddock-rail) | A page with a side list of its sections on the left | Race Setup, Customization, Database, App Settings |
| [Double Rail](#double-rail) | A second Paddock Rail beside the first, for the tabs and sections of one page, and a plain canvas with one section at a time | Every page of App Settings |
| [Settings Sheet](#settings-sheet) | Groups of slim two-half rows (name and one line left, control right) with one 30px control kit; no sliders | The canvas of every App Settings page |
| [System Sheet](#system-sheet) | A system or setup editor as one page of sheets, the rail as its table of contents, a Page Note at the top | Every editor with a rail (Race Systems, Race Setups, Extras, Championships, Rotation) |
| [Help Reader](#help-reader) | A help article as a calm one-column document with a plain-words lead and pill chips for related guides | App Settings › Help |
| [Page Note](#page-note) | The box under a page title that explains the page | Every Race Setup page |
| [Control Strip](#control-strip) | One tight toolbar: Add, tools, search, List / Grid, pager | Database lists, system lists |
| [Gear Selector](#gear-selector) | A quiet segmented control | List / Grid, filters, choices in forms, inner tabs |
| [Garage Card](#garage-card) | A picture card: picture edge to edge, title, detail rows, button foot | Other picture lists (the Database lists are a [Garage](#garage) since 2.4.0) |
| [Showroom Card](#showroom-card) | A card whose top is a real, scaled preview of the design it stands for | Layouts, row designs, charts, widgets, picture sets |
| [Entry Card](#entry-card) | An icon card: tile, eyebrow, name, facts, "Used by", button foot | Race setups, race systems, rotations, championships |
| [Replay Monitor](#replay-monitor) | Settings in folders on the left, a live preview of the real screen on the right | Race Results |
| [Workshop Window](#workshop-window) | The baseline window (dialog) | Add Track and every Database form, Circuit design |
| [Folder](#folder) | A collapsible section with a Barlow title and a chevron | Groups in forms, settings, results |
| [Pit Board](#pit-board) | The two-layer bar on top of a full-screen editor: back, big name, saved state, Undo / Redo / Save; tools below | Layout, Leaderboard, Chart, Widget, picture and audio set editors |
| [Widget Bench](#widget-bench) | Settings on the left, the real widget on a sample race screen on the right | Widget Builder › Simple text or image |
| [Picture Bench](#picture-bench) | Kind cards, drop-on picture tiles, a big live preview with a slider | Image Settings › a picture set |
| [Tech Sheet](#tech-sheet) | A big editor: header with name, side list of sections, plain-words summary, folders, sticky foot | Add / Edit Race System, Race Setup editor |
| [Toggle Chips](#toggle-chips) | Checkboxes as pill switches | View settings, Hide unused systems |
| [Broadcast Hero](#broadcast-hero) | A header picture across the page with big titles on it | Home |
| [Grid Slot](#grid-slot) | A lane of Start a race: name, car and Browse cars on the left, the driver as a full-height portrait on the right | Home › Start a race |
| [Solo Bar](#solo-bar) | The lane the car is on in a Solo session, in its lane colour, with Switch lane; Starts on lane buttons on Home; the Followed lane button in the Layout Editor | Race page, Home, Layout Editor |
| [Audience Home](#audience-home) | Home read-only on the second screen before a race: no menu or controls, "Next race" and a pulsing Starting soon panel where Start race was | The second screen (Live Race window) |
| [Lane Cars](#lane-cars) | Swap Seats: a row of Grid Slots for the car of every lane, above the participants; the line-up between heats names the lane car | Home › Start a race, the break between heats |
| [Safety Nets](#safety-nets) | The race night safety nets: Stop asks End this heat or End the event, Retire car on the lane cards, the recovery pill and Reconnect in the race bar, Save results to a file, the Live / Reconnecting pill and answering buttons on phones | Race tab, Race Director on a phone, the second screen |
| [Fight Night](#fight-night) | Head to head with two drivers: the card split in their lane colours, a helmet each, the score badge, a tale of the tape | Home |
| [Timing Screen](#timing-screen) | Personal Bests with two drivers: two tall columns in the lane colours (dark, or into white in a light theme), the best lap large, the gap badge | Home |
| [Setting Lines](#setting-lines) | Settings in folders with subjects of one line: the name left, how it is set right, one open at a time | Layout Editor, the settings of a widget |
| [Photo Finish](#photo-finish) | Race over: a track strip with the finish line, every car where it was when the winner crossed it, the gap in time and metres | Race tab after a race |
| [Driver Page](#driver-page) | A driver's results and records: a hero in the driver's colour, tabs, the figures, the form, highlights, the cars as cards, tracks, head to head, every race | Database → Results and Records → a driver |
| [Home Cards](#home-cards) | Every card under Start a race with an idea of its own, and seven new cards | Home |
| [Pit Wall](#pit-wall) | The main menu as one slim bar: grouped tabs, status lights, Find, ON AIR, and a race strip while a race runs | The top of every page |
| [Start Lights](#start-lights) | A step-by-step card with a gantry of step lights, lane-coloured name rows, choice tiles and a ticket; connect inside, cars from the library, Commentary, Back to the guide | The setup guide on Home |
| [Plugged In](#plugged-in) | The Home cards for a USB device that was plugged in: why they ask, a failed connect on the card, the DS model, Undo | Home |
| [Profile Cards](#profile-cards) | Balance of Power and Time Tokens as named profiles: the Club default and profile cards with Used by; the editor of a profile as its window | Race Setup › Balance of Power, Time Tokens |
| [Entry Classes](#entry-classes) | The class of an entry picked in its lane on Home, the class counts, a virtual rival added in a lane | Home (Start a race) |
| [Rotation Board](#rotation-board) | The rotation editor's lanes from a track, participants from an entry list, and Lane fairness | Race Setup › Rotation Setups |
| [Finalize Review](#finalize-review) | The director's final check: the heat named, Your changes with Undo, Run this heat again, Delete the whole race; the changes kept with the result | Race › after a race or heat, Race Over, Results and Records |
| [Track Sheet](#track-sheet) | The track editor: lanes as tiles, Every lane as a lane strip, a box per sector name, Raced on under the rail | Database › Tracks › Edit |
| [Driver Sheet](#driver-sheet) | The driver editor: On the record tiles, the callsign in three letter boxes, Racing or Retired; the Delete question with Retire and Merge first | Database › Drivers › Edit, Delete |
| [Team Sheet](#team-sheet) | The team editor: the drivers as numbered chips, On the record | Database › Teams › Edit |
| [Backup Vault](#backup-vault) | Import and Export: Backups (how safe, every backup with Restore, the schedule), the Export picker with Your file, the Import preview | App Settings › Import and Export |
| [Settings Hub](#settings-hub) | App Settings grouped by task, with an Overview of tiles that say how every part stands | App Settings |
| [Empty Card](#empty-card) | An empty list page: the kind's Paint on a tile, *No … yet*, what it adds in a few ticked lines, a small picture of it on the race screen, the one red button, ready-made starts | Every Race Setup system page, Rotation Setups, Championships, Audio sets, Chart Editor, Leaderboard Editor, Picture sets (when empty) |
| [Car Make Logo](#car-make-logo) | One logo per car make: the logo row under Car make in the car's form, the Car Make Logo widget, the small logo before a car's name in the Garage | Database › Slotcars › Edit, the Garage, Layout Editor › Slotcar |
| [Quiet Pages](#quiet-pages) | Page notes folded to one line, explanations on two, one red button per page, dots with words, values under their titles, a designed empty Plugins card, short topics on one page | Every page |
| [Sensor Bench](#sensor-bench) | The Trackmate's Live monitor (lane lights, the time between passes, Trackcall, what came in) and Track power (the state, a switch, what a race does, the relay) | App Settings › Timing Hardware › Trackmate |
| [Try It](#try-it) | The Layout Editor with a sample race (moments, lanes, speed), who uses a layout, the words a text widget does not know, Delete with a replacement; Audio sets and Picture sets under Libraries | Customization › Layout Editor |
| [Help Desk](#help-desk) | The "?" beside every page title and F1: the page's article in a drawer; the Help home (your first race ticked, read lately, a tile per group); counts, Before / Next, settings in the search | Every page; App Settings › Help |
| [Find Everything](#find-everything) | Find (Ctrl K) over everything: chips, rows with facts, the best match and its links, a preview with actions, Recent and Do | Ctrl K on every page |
| [Season Calendar](#season-calendar) | Championship rounds with real dates and the season strip, Fill the dates, the calendar file; Adjustments in the standings | Race Setup › Championships, Results › Championships |
| [Lane Check](#lane-check) | A column per lane in its colour with a sensor light that turns green; the lanes one at a time with a swap found, the pit lane, Track call and track power as checks, Connect | Test sensors (Home, Timing Desk, setup guide) |
| [Pit Lights](#pit-lights) | A light per pit sensor in Lane Check that lights amber when a car is on it; click it and choose its lane, saved at once and used by the race | Lane Check (Arduino Nano) |
| [Editor Panels](#editor-panels) | The widget list as a rail with Barlow folders and counts, the settings with a head (kind, name, the lane as eight buttons), Folders, slim rows, the arrange tools as pictures, explanations folded | Layout Editor, Leaderboard Editor |
| [Flag Dialog](#flag-dialog) | Yes / No and message windows with a badge for the kind and a filled red answer for what cannot be undone | Every confirm and message window |
| [Lane Desk](#lane-desk) | The race screen under the widgets: a card per lane with everything for that car, a race column, the tables as tabs, the keys as key caps | Race tab (with the lane cards on) |
| [Race Sheet](#race-sheet) | The tables of a race: small grey capitals over the columns, quiet rows, numbers in Roboto Mono, notes as a grey line | The Lane Desk's tabs, the Race Director page |
| [Scrutineering](#scrutineering) | Finalize race results: the classification as slim rows with a tiny lap chart, a lap explorer with a chart, filters, suspect laps and several laps at once | After the race |
| [Cue Card](#cue-card) | A call of an audio set: when it plays, every line at once with ▶ and ⋯, race values as chips, one more line | Customization › Audio Settings |
| [Race Report](#race-report) | A saved race: a row with a date tile and the winner, opened as a report with the podium, the classification and a lap table | Database › Results and Records |
| [Heat Board](#heat-board) | A heat race under the race screen: Next up with Start, the heats as cards, the overall result, the lanes of a final as tiles | Race tab (heat races) |
| [Title Fight](#title-fight) | The standings of a championship: the season as a band, the first three as podium cards, the standings as a Race Sheet, the rounds as cards | Database › Results and Records › Championships |
| [Status Lights](#status-lights) | The three lights of the main menu (Timing, Next race, Sharing) as one button; its drop-down is the check before the start | Main menu, every page |
| [Setup Sheet](#setup-sheet) | The race setup form: the race in one line with chips, Set and Missing in the rail, six kinds, the tracks as cards, Start and flags, a system and its switch on one row | Race Setup › Edit |
| [Garage](#garage) | The Database lists: a car drawn in its livery, a driver's helmet and callsign, a track with its lanes; figures from the races; filters with counts, sort, ticks; no red on a card | Database › Slotcars, Drivers, Tracks, Teams |
| [Build Sheet](#build-sheet) | The car editor: the drawn car on top, a rail of sections, the gearing worked out, a service meter and log, More for the rest | Database › Slotcars › Edit |
| [Record Book](#record-book) | Results and Records: track records as cards with their history, one filter bar, the races by month, a driver panel, a driver's history, correcting a result | Database › Results and Records › Racing Records |
| [Timing Desk](#timing-desk) | Timing Hardware: a big card for what counts the laps, live lanes, the interfaces as cards with Connect & use, an interface's parts as tabs, Diagnostics folded away, finding the lane order | App Settings › Timing Hardware |
| [Commentary Booth](#commentary-booth) | The audio set editor: the voice on air first, the presets as cards, driver names said or recorded, a sample race | Customization › Audio Settings › Edit |
| [Widget Workshop](#widget-workshop) | The Widget Builder: widgets as cards on a race screen, Used in, Add to a layout, Simple / Canvas, eight lanes, Play a race; the Fuel Strip | Customization › Widget Builder |
| [Race Control](#race-control) | The race window while a race is on: a bar with the state in words and the colour of its flag, the clock and the controls; a track call as a decision; the order as a timing tower; the race screen as a monitor | Race tab |
| [LED Board](#led-board) | A clock as glowing dots on a black board, like a scoreboard beside the track; red, green or yellow with the flag | Race Clock widget, Clock style *LED board* |
| [Light Styles](#light-styles) | The Start Lights drawn seven ways: Original, Gantry, LED cluster, Light bar, Neon rings, Classic bulbs, Tower | Start Lights widget, Appearance › *Light style* |
| [Widget Themes](#widget-themes) | A whole look for the widgets of a layout (or one widget): Endurance, Night Race, Heritage, Grand Prix TV | Layout Editor › Widget appearance › Widget theme; a widget's Appearance › Widget theme, Effects and Slant |
| [Race Cards](#race-cards) | The All-in-One widgets as broadcast cards in their theme, laid out by shape (strip, standard, square, tall) and sized from the widget | Layout Editor › All-in-One |
| [Chequered Flag](#chequered-flag) | The screens after a race as broadcast graphics: the winner big with the lane's helmet, one subject at a time that fills the screen (result, title fight, photo finish, race story, the next heat), to be read from a few metres away | Race tab, after Finalize |
| [Statistics](#statistics) | Drivers, Cars and Tracks: the club at a glance, a card for each, a car's page and a track's page (its record as it fell, its lanes compared) | Database › Statistics |
| [Record Card](#record-card) | The card of a slotcar, a driver or a track: the picture beside the name, the statistics as tiles, the service with a meter, the progress of a driver as track cards | Database (a click on a row or card) |
| [Token Desk](#token-desk) | The time tokens of a Time Token Session: a card for every lane with the clock large, the buttons as a grid, the state as the edge | Race tab and Live Race › Tokens (Time Token Sessions) |
| [Live Pages](#live-pages) | The Live Race pages that follow the race: a Page Bar with the phase as a pill, Customize as a button, the classic leaderboard as a Race Sheet in the lane colours, Driver stats as tiles | Live Race (second screen, tablets, phones) |
| [Plugin Desk](#plugin-desk) | The open page or tool of a plugin: a head with the plugin as a status pill, the inputs and the output in boxes, the figures as tiles | Customization › Plugin Pages & Tools |
| [Dealership Sheet](#dealership-sheet) | Dealership Mode: the connection as a status pill, rows with several controls stacked, the long words folded | App Settings › Connections › Paddock › Older connections and repair (since the Paddock Pit Lane) |
| [Paddock Pit Lane](#paddock-pit-lane) | Paddock on one page: a headline that says how things stand with Fix it, three equal cards (shared library, Dealership, results), the results in plain words, Dealerships found as cards | App Settings › Connections › Paddock |
| [Engineer's Bench](#engineers-bench) | Calculations: each topic as a question, Try it (dashed, nothing is saved) beside Your rules (one save bar), the formulas with your numbers | App Settings › Calculations |
| [Review Sheet](#review-sheet) | Historical Review: the race as a head, the notice as a callout, the drivers tagged, Submit in the foot, the decisions as pills | Results and Records (a Paddock race) |
| [Performance Gauges](#performance-gauges) | The Performance line as a row of small gauges, each with a health colour | Race tab (App Settings › General, Performance line) |
| [Race Report PDF](#race-report-pdf) | The race on paper: page one as clubs post a race, then a page for every driver with the lap chart of Scrutineering; Colour or Monochrome | Results and Records › Export to PDF |
| [Update Window](#update-window) | A newer version: the window with What's new, Skip and Download, and the Updates section in App Settings | Every SlotForge app (as Circuit has it) |
| [Live Desk](#live-desk) | An ON AIR panel and the pages as row tiles in two groups, a compact list on a phone | Live Race landing, second screen, phones |
| [Parc Fermé](#parc-fermé) | A picker window: sticky head, one Control Strip with search, small picture cards | Choose a car (Browse cars) |
| [Choice Rows](#choice-rows) | Radio rows as whole-row buttons, short options as tiles; signs as line pictures in the rail | App Settings › Timing Hardware |
| [Timing Tower](#timing-tower) | A ranked list: position, colour stripe, time, gap chip | Personal Bests card |
| [Rulebook](#rulebook) | A document page: header, sheet with a grouped toolbar | Racing Rules |
| [Light themes](#light-themes) | Theme tokens for the dark tracks and the unlit lights | Every light theme |
| [Finishing Touches](#finishing-touches) | Scroll bars and file pickers in the theme | Everything |

### Recipes: which styles make a page

| Page in Timing | Built from |
|---|---|
| **Database main page** | Paddock Rail + Control Strip + Garage Card (+ Gear Selector for List / Grid) |
| **Add Track** (and every "Add …" form of the Database) | Workshop Window + Folder + Pit Buttons |
| **Add Race System** (Add Fuel, Safety Car, Weather…) | Tech Sheet (with Folder, Gear Selector, Pit Buttons inside) |
| **Race Setup page** (list of systems) | Paddock Rail + Page Note + Control Strip + Entry Card |
| **Customization** | Paddock Rail + Page Note + Showroom Cards (Layout, Leaderboard, Chart, Widget Builder, Image Settings), Entry Cards (Audio), Replay Monitor (Race Results) |
| **App Settings** | Double Rail on every page; **General** also has Choice Tiles, switch rows and stat tiles |
| **Racing Rules** | Rulebook |
| **Layout / Leaderboard / Chart editor** | Pit Board + the editor's own canvas and side panels |
| **Simple widget** | Pit Board + Widget Bench |
| **Picture set** | Pit Board + Picture Bench |
| **Audio set** | Pit Board + Tech Sheet with a call list |
| **Home** | Broadcast Hero + cards (Timing Tower inside one) |
| **Setup guide** | Start Lights (+ Lane Check at step 5) |
| **Race tab** (under the widgets) | Lane Desk (Control Strip on top, Gear Selector for the weather, Toggle Chips for the racing systems) |
| **Race Director page** (Live Race) | Lane Desk (the race buttons as its Control Strip) + Race Sheet |
| **Finalize race results** | Scrutineering (+ Pit Buttons) |
| **Live Race** (also on phones) | Live Desk |
| **Choose a car** | Parc Fermé (Workshop Window + Control Strip + Gear Selector + Garage Cards) |

So you can say: *"give the Results page a Paddock Rail and make its rows Entry Cards"* or
*"the import window should be a Workshop Window, not a Tech Sheet"*.

---

## Rules of the look

1. **One accent.** The theme accent (red in the default theme) is for the main action of a screen, the
   selected thing and focus. Never for titles, never as a big fill. A title in red is a mistake.
2. **Neutral surfaces.** Backgrounds, cards, side lists and boxes are graphite: `--bg`, `--panel` and mixes
   of `--ink` into `--panel` (4–13 %). No coloured gradients behind text.
3. **Paint only as a highlight.** A system colour (`--c`) shows on its icon tile, the icon of the open item
   and its bars. Never on the window, its title or its buttons.
4. **Titles in Barlow.** Page titles, card titles, folder titles and window titles: Barlow Condensed,
   bold, italic, capitals. Everything you read (text, labels, buttons, fields, tables) stays in the plain type.
   Numbers that are data (times, laps, values) are in Roboto Mono.
5. **Explain in plain words.** A page starts with a Page Note: what it is in one line, a few words more,
   and where you use it. Simple settings first; the rest under "Only if you need it".
6. **Quiet controls.** Buttons are flat, 32 px high (28 px small). Choices are a Gear Selector, not a row
   of coloured buttons. Danger is red text, not a red block.
7. **Side lists, not tab strips,** for the sections of a big page. Plain icons, small group headings.

---

## Graphite

The colour tokens. Every style below uses only these (plus `--c` from [Paint](#paint)).

```css
/* default dark theme */
[data-theme="dark"]{
  --bg:#171b21;        /* page background */
  --panel:#222831;     /* cards, windows, side lists */
  --ink:#e8e6e1;       /* text */
  --muted:#98a0ab;     /* secondary text, icons at rest */
  --line:#343b47;      /* borders, dividers */
  --accent:#e5484d;    /* the one accent */
  --accent-fill:#d6383e; /* fill of a primary button (a touch darker for contrast) */
  --accent-text:#f06b6f; /* accent used as text on dark (a touch lighter) */
  --on-accent:#fff;    /* text on the accent */
}
[data-theme="light"]{--bg:#f1efea;--panel:#ffffff;--ink:#1d2229;--muted:#656c76;--line:#d9d6cf;--accent:#c92424;--on-accent:#fff}
```

Timing has more themes (midnight, forest, sunset, violet, carbon, ocean); they only change these values.
Use `var(--accent-fill,var(--accent))` and `var(--accent-text,var(--accent))` so themes without them still work.

Common mixes (use these, not new colours):

| Use | Value |
|---|---|
| Hover on a transparent item | `color-mix(in srgb,var(--ink) 6%,transparent)` |
| Selected item in a list | `color-mix(in srgb,var(--ink) 10%,var(--panel))` |
| Secondary button | `color-mix(in srgb,var(--ink) 8%,var(--panel))` (hover 13 %, pressed 17 %) |
| Side list / foot background | `color-mix(in srgb,var(--bg) 55%,var(--panel))` |
| Quiet inner box | `color-mix(in srgb,var(--ink) 4%,var(--panel))` |
| Soft tile behind an icon | `color-mix(in srgb,var(--c) 16%,var(--panel))`, icon `var(--c)` |
| "Good / ready" dot | `#3ecf8e` |
| Focus ring | `outline:3px solid #4c9aff;outline-offset:2px` |

---

## Type Trio

| Role | Font | Where |
|---|---|---|
| **Titles** | `'SF Barlow Condensed','Bahnschrift',sans-serif`, 700, italic, uppercase, `letter-spacing:.02em` | h1–h3, card / folder / window titles, side list title |
| **Text** | `"Segoe UI",system-ui,sans-serif` (Inter is bundled as `'SF Inter'` for widgets) | Body, labels, buttons, fields |
| **Numbers** | `'SF Roboto Mono',Consolas,monospace`, 500 | Times, values in detail rows, counters |

Fonts are bundled (all SIL Open Font License, see each folder's licence file) in Timing's
`renderer/fonts/` (`barlowcondensed/`, `inter/`, `robotomono/`). Copy the folders and these faces:

```css
@font-face{font-family:'SF Barlow Condensed';src:url('fonts/barlowcondensed/BarlowCondensed-Bold.ttf') format('truetype');font-weight:700;font-style:normal;font-display:swap}
@font-face{font-family:'SF Barlow Condensed';src:url('fonts/barlowcondensed/BarlowCondensed-BoldItalic.ttf') format('truetype');font-weight:700;font-style:italic;font-display:swap}
@font-face{font-family:'SF Inter';src:url('fonts/inter/Inter[opsz,wght].ttf') format('truetype');font-weight:100 900;font-style:normal;font-display:swap}
@font-face{font-family:'SF Roboto Mono';src:url('fonts/robotomono/RobotoMono[wght].ttf') format('truetype');font-weight:100 700;font-style:normal;font-display:swap}
```

The app-wide title rule (`#view` is the page area, adjust to the app's root; exclude rich text that people write themselves):

```css
#view :is(h1,h2,h3):not(.rte *):not(.rte),
dialog :is(h2,h3){
  font-family:'SF Barlow Condensed','Bahnschrift',sans-serif;
  font-weight:700;font-style:italic;text-transform:uppercase;letter-spacing:.02em}
```

Sizes in use: page title 26–30 px, window title 24 px, big name field 30 px, card title 18 px, folder title 17–18 px,
side list title 22 px. Eyebrows above a name are **not** Barlow: `700 11px "Segoe UI"`, `letter-spacing:.14em`, uppercase, `--muted`.

Watch out: Segoe UI at weight 500 renders bold on Windows. Use 400 for normal and 600 for strong.

---

## Paint

Each race system has a colour. It is set as `--c` by a class (`.ss-fuel`, `.ss-sc`, `.ss-wx`…) on the page,
card or window, so the same CSS works for every system.

```css
.setuppage,.setupstrip,.setupform{
  --c-race:var(--accent);--c-fuel:#2fb86a;--c-pen:#f2b705;--c-dmg:#e5484d;--c-tyre:#9b4dff;
  --c-wx:#4c9aff;--c-sc:#ff7a1a;--c-ps:#a6d23c;--c-rot:#c4803f;--c-ch:#ec5f9a;
  --c-vr:#62cbd5;--c-mc:#c6a5f0;--c-resource:#56bfaa;--c-bop:#e8e6e1;--c-tok:#1fb5ad}
.ss-fuel{--c:var(--c-fuel)} .ss-pen{--c:var(--c-pen)} /* …one per system */
```

(These are the dark-theme colours. The light themes use darker ones, e.g. fuel `#1e8a4c`, weather `#0f6fd6`: see the top of Timing's `renderer/styles.css`.)
Practice uses the weather blue and qualifying the penalty yellow, so a session kind has a colour too.

**Where Paint goes:** the icon tile, the icon of the open side-list item, the icon of an open folder, progress and level bars.
**Where it never goes:** window background, titles, buttons, the selected state (that is `--accent` or neutral).

---

## Pit Buttons

One family for every button outside the race screen. Markup: `<button class="btn [primary|ghost|danger|icon|sm]">`.
Icons go inside as an `<svg>` before the text. `.big` (the race screen's huge buttons) is left alone.

| Kind | Class | Use |
|---|---|---|
| Primary | `.btn.primary` | The one main action (Add, Save, Start) |
| Secondary | `.btn` | Normal actions (Edit, Duplicate, Cancel) |
| Outline | `.btn.ghost` | Tools used now and then (Extra fields…, View settings) |
| Danger | `.btn.danger` | Delete, Remove: red text, red tint on hover |
| Icon | `.btn.icon` (+ `aria-label` and `title`) | Pager, bin, refresh: square |
| Small | `.btn.sm` | In card feet and dense rows: 28 px |

```css
:where(#view,dialog) .btn:not(.big){display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:32px;padding:0 12px;border:1px solid transparent;border-radius:7px;background:color-mix(in srgb,var(--ink) 8%,var(--panel));color:var(--ink);font:400 13px/1.2 "Segoe UI",system-ui,sans-serif;box-shadow:none;transform:none;white-space:nowrap;transition:background .12s,border-color .12s}
:where(#view,dialog) .btn:not(.big):hover:where(:not(:disabled)){background:color-mix(in srgb,var(--ink) 13%,var(--panel));border-color:transparent}
:where(#view,dialog) .btn:not(.big):active:where(:not(:disabled)){background:color-mix(in srgb,var(--ink) 17%,var(--panel))}
:where(#view,dialog) .btn:not(.big):disabled{opacity:.45;cursor:not-allowed}
:where(#view,dialog) .btn.primary:not(.big){background:var(--accent-fill,var(--accent));color:var(--on-accent);font-weight:600}
:where(#view,dialog) .btn.primary:not(.big):hover:where(:not(:disabled)){background:var(--accent)}
:where(#view,dialog) .btn.ghost:not(.big){background:transparent;border-color:var(--line)}
:where(#view,dialog) .btn.ghost:not(.big):hover:where(:not(:disabled)){background:color-mix(in srgb,var(--ink) 6%,transparent);border-color:color-mix(in srgb,var(--ink) 25%,var(--line))}
:where(#view,dialog) .btn.danger:not(.big){background:transparent;color:var(--accent-text,var(--accent))}
:where(#view,dialog) .btn.danger:not(.big):hover:where(:not(:disabled)){background:color-mix(in srgb,var(--accent) 12%,transparent)}
:where(#view,dialog) .btn.icon:not(.big){width:32px;padding:0}
:where(#view,dialog) .btn.sm:not(.big){min-height:28px;padding:0 10px;font-size:12.5px}
:where(#view,dialog) .btn.sm.icon:not(.big){width:28px}
:where(#view,dialog) .btn:not(.big) svg{flex:none}
```

`:where()` keeps the specificity low, so an app's special buttons can still override it. In a row of card buttons,
put Delete last with `margin-left:auto`.

---

## Paddock Rail

A page with its sections in a side list on the left (240 px) and the page on the right. Replaces rows of tabs.

```html
<div class="setupshell">
  <nav class="setupstrip" role="tablist" aria-orientation="vertical" aria-label="Race Setup sections">
    <div class="ssrailtitle">Race Setup</div>
    <div class="ssgroup">
      <span class="sslabel">Race systems</span>
      <button class="sstab ss-fuel" role="tab" aria-selected="true" data-id="fuel">
        <svg class="ssico">…</svg><span class="sstext">Fuel Systems</span><i class="ssuse" title="Used by a race setup"></i>
      </button>
      …
    </div>
    <div class="sstools"><button class="sstool"><svg>…</svg><span class="sstext">Hide unused systems…</span></button></div>
  </nav>
  <div class="setuppage ss-fuel"><h2>Fuel Systems</h2><div class="sn" id="setupnote">…</div><div id="setupmgr">…</div></div>
</div>
```

```css
.setupshell{display:grid;grid-template-columns:240px minmax(0,1fr)}
/* fill the window exactly: the page area is a column that grows (body: flex column, min-height 100vh), the shell takes what the header leaves.
   Never a guessed height like calc(100vh - 70px): a header of another height then makes the page scroll a few pixels. */
#view:has(>.setupshell){display:flex;flex-direction:column}
#view>.setupshell{flex:1 0 auto;min-height:0}
/* the app logo in the footer: in the bottom-right corner of the page, not on a strip of its own under the side list */
body:has(>#view>.setupshell)>#app-footer{height:0;padding:0;position:relative;z-index:1;pointer-events:none}
body:has(>#view>.setupshell)>#app-footer .app-brand-logo{position:absolute;right:20px;bottom:16px;pointer-events:auto}
.setupstrip{display:flex;flex-direction:column;gap:2px;padding:22px 12px 24px;border-right:1px solid var(--line);background:color-mix(in srgb,var(--bg) 55%,var(--panel))}
.ssrailtitle{margin:0 10px 14px;font:italic 700 22px/1.1 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase;letter-spacing:.02em}
.ssgroup{display:flex;flex-direction:column;gap:2px;margin-top:14px}
.sslabel{margin:0 10px 6px;font-size:10.5px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:color-mix(in srgb,var(--muted) 80%,var(--bg))}
.sstab{display:flex;align-items:center;gap:11px;width:100%;min-height:36px;padding:7px 10px;border:0;border-radius:8px;background:transparent;color:color-mix(in srgb,var(--ink) 82%,var(--muted));font:inherit;font-size:13.5px;font-weight:400;line-height:1.25;text-align:left;cursor:pointer}
.sstab:hover{background:color-mix(in srgb,var(--ink) 6%,transparent)}
.sstab[aria-selected="true"]{background:color-mix(in srgb,var(--ink) 10%,var(--panel));color:var(--ink);font-weight:600}
.sstab .ssico{width:18px;height:18px;flex:none;color:var(--muted)}
.sstab[aria-selected="true"] .ssico{color:var(--c,var(--accent))}   /* Paint on the open item only */
.sstab:focus-visible{outline:3px solid #4c9aff;outline-offset:3px}
.sstext{flex:1;min-width:0;overflow-wrap:anywhere}
.ssuse{width:6px;height:6px;border-radius:50%;background:#3ecf8e;flex:none}  /* "in use" dot */
/* tools at the end of the list: list items with an icon, the first one dashed so it is found */
.sstools{display:flex;flex-direction:column;gap:2px;margin:16px 0 0;padding-top:12px;border-top:1px solid var(--line)}
.sstool{display:flex;align-items:center;gap:11px;width:100%;min-height:34px;padding:7px 10px;border:1px dashed color-mix(in srgb,var(--ink) 18%,transparent);border-radius:8px;background:transparent;color:color-mix(in srgb,var(--ink) 82%,var(--muted));font:inherit;font-size:13px;text-align:left;cursor:pointer}
.sstool+.sstool{border-color:transparent}
.sstool svg{flex:none;color:var(--muted)}
.sstool:hover{background:color-mix(in srgb,var(--ink) 6%,transparent);color:var(--ink)}
/* the page */
.setuppage{min-width:0;padding:24px 30px 64px}   /* 64px: room for the logo in the corner */
.setuppage>h2{margin:0 0 6px;font-size:26px}
/* narrow: the list becomes a wrapping row on top */
@media (max-width:900px){.setupshell{grid-template-columns:minmax(0,1fr)}.setupstrip{flex-direction:row;flex-wrap:wrap;border-right:0;border-bottom:1px solid var(--line);padding:12px}.ssgroup{flex-direction:row;flex-wrap:wrap;margin:0}.sslabel,.ssrailtitle{display:none}.sstab{width:auto}.sstools{flex-direction:row;margin:0;border:0;padding:0}.setuppage{padding:20px}}
```

Timing has a generic builder for it in `renderer/app.js`: `sideShellHtml(title, tabsId, current, names, boxId, extra)`
plus `sideGroups(el, groups)` to put the group headings in. Database, Customization and App Settings use it.
In App Settings a search field sits under the title (`.custrail>.settings-search`, full width, 13 px, `--bg` fill).

---

## Double Rail

For a section with several topics, instead of a window inside the page: a **second Paddock Rail stuck to the first**, one topic at a time on a plain
canvas. The second rail has the section's name in Barlow and every topic with its icon and a one-line status under its name ("100% · Soft lift",
"km/h · metres"), so you see the state of everything without opening it. The canvas shows the topic's header (accent tile, Barlow title, one line of
what it is) and then cards.

Inside the cards:

- **Choice Tiles** for a choice of a few options (a drop-down list becomes tiles that each *show* the option): sizes as letters that grow, depth as small
  cards that stand up more, units with real example values, quality levels with what they mean. The list stays in the page, hidden, and a tile sets it
  and sends its change, so the app's code is unchanged.
- **Switch rows** for on/off settings: the name in bold with a switch on the right, the words under it.
- **Stat tiles** for numbers (database size, media, free disk): the value large in Roboto Mono, a small caption above and a note under.
- A **preview** where a setting changes something you can see (the name and welcome as they look on Home).

```css
.gs{display:grid;grid-template-columns:232px minmax(0,1fr);min-height:100%}
.gs-rail{display:flex;flex-direction:column;gap:2px;padding:22px 10px 24px;border-right:1px solid var(--line);background:color-mix(in srgb,var(--bg) 30%,var(--panel))}
.gs-ri{display:flex;align-items:flex-start;gap:11px;width:100%;padding:8px 10px;border:0;border-radius:8px;background:transparent;text-align:left}
.gs-ri small{font-size:11.5px;color:var(--muted)}                          /* the status line */
.gs-ri[aria-pressed="true"]{background:color-mix(in srgb,var(--ink) 10%,var(--panel));color:var(--ink)}
.gs-canvas{padding:26px 32px 64px}
.gs-head{display:flex;align-items:center;gap:14px}
.gs-headico{display:grid;place-items:center;width:44px;height:44px;border-radius:11px;background:color-mix(in srgb,var(--accent) 14%,var(--panel));color:var(--accent-text,var(--accent))}
.gs-card{display:flex;flex-direction:column;gap:12px;padding:18px 20px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
.gs-lead{margin:-6px 0 0;color:var(--muted);font-size:13px}
/* Choice Tiles */
.gs-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}
.gs-tile{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:4px;min-height:92px;padding:12px 8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--bg);cursor:pointer}
.gs-tile[aria-pressed="true"]{border-color:color-mix(in srgb,var(--accent) 65%,var(--line));background:color-mix(in srgb,var(--ink) 7%,var(--panel));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--accent) 40%,transparent)}
.gs-tile em{font:500 12px 'SF Roboto Mono',Consolas,monospace;font-style:normal}   /* an example value */
/* switch rows */
.gs-switchrow{padding:12px 0;border-top:1px solid var(--line)}
.gs-switchrow>label{display:flex;flex-direction:row-reverse;justify-content:space-between;align-items:center;gap:16px;font-weight:600}
.gs-switchrow input{appearance:none;position:relative;width:36px;height:20px;border-radius:10px;background:var(--line)}
.gs-switchrow input::after{content:'';position:absolute;left:2px;top:2px;width:16px;height:16px;border-radius:50%;background:#fff}
.gs-switchrow input:checked{background:var(--accent-fill,var(--accent))}
.gs-switchrow input:checked::after{left:18px}
/* stat tiles */
.gs-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}
.gs-stat{display:flex;flex-direction:column;gap:3px;padding:14px 16px;border:1px solid var(--line);border-radius:10px;background:var(--bg)}
.gs-stat b{font:500 22px/1.2 'SF Roboto Mono',Consolas,monospace}
```

In Timing the page is first drawn as folders (the tests, the settings search and the code use those controls) and `GeneralPage.build(box)` in
`renderer/generalpage.js` moves the same controls into the topics in a real window. The settings search opens the topic of a setting it finds
(`GeneralPage.show(topic)`) and marks its card. A label that only repeats its card's title stays in the page for the search and screen readers, out of sight.

### The Double Rail on any page

Every other page of App Settings gets the same two rails without being rewritten. The page draws itself as before; then:

- The second rail shows the page's name in Barlow and one line of what it is for, then the page's **own tabs** under a caption
  ("Interfaces", "Connections", "Views", "Topics") with their status lines ("Not in use", "In use · not connected"), then the page's **sections**
  ("On this page", with captions such as "Only if you need it" carried over and a green dot for a section that is set up).
- The canvas shows **one section at a time**: its own title bar becomes the heading (accent icon tile, Barlow title, caption after a thin line),
  its content is one card. The page's old header, its inner side list and its Open all / Close all go out of sight.
- The page's original tab buttons stay in the page, hidden, and the rail clicks them for you, so every handler keeps working.
- A page redraws parts of itself (another interface, another view): a `MutationObserver` on the box redraws the rail when the tabs or sections changed
  (a signature of their names, states and the open one), and does nothing otherwise.

```css
.sr-canvas .tm-header,.sr-canvas .tm-rail{display:none}                 /* the sheet loses its own head and list */
.sr-canvas .tm-frame{border:0;background:none;box-shadow:none}
.sr-sec[hidden]{display:none!important}                                 /* one section at a time */
#settingsbox .sr-canvas .sr-sec>summary{display:flex;align-items:center;gap:14px;padding:0 0 14px;border:0;background:none;pointer-events:none}
#settingsbox .sr-canvas .sr-sec>summary>strong{font:italic 700 28px/1 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase}
#settingsbox .sr-canvas .sr-sec>.tm-content{padding:18px 20px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
.sr-cap{display:block;margin:14px 10px 6px;font:600 10.5px "Segoe UI",system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.sr-tabsource{display:none!important}                                   /* the page's own tab buttons, still clicked by the rail */
```

Timing: `SettingsRail.attach(box, page)` in `renderer/generalpage.js`, with one line per page saying where its tabs are
(`hardware: { tabs: '#hwtabs > .tab', tabsLabel: 'Interfaces' }`). A page with its own topic list (Help) gets the same look with CSS only:
its list becomes the second rail (`display:contents` on its inner shell, a grid with the list spanning both rows).

---

## Page Note

The box under a page title that explains the page: an icon tile in the section's Paint, **what it is** in one line,
a few more words in grey, and **where you use it** after an arrow. The user called this the explaining text.

```html
<div class="sn" id="setupnote">
  <span class="sn-tile"><svg>…section icon…</svg></span>
  <p class="sn-lead">A Fuel System sets the tank, the fuel used per lap, the refuel speed and what happens when it runs out.</p>
  <p class="sn-more">It can also give Push &amp; Save a pace reference (Track or Manual).</p>
  <p class="sn-use"><svg>…arrow…</svg><span>Choose one in a race setup (Rules and Systems) to race with fuel.</span></p>
</div>
```

```css
.sn{display:grid;grid-template-columns:40px minmax(0,1fr);column-gap:14px;row-gap:3px;align-items:start;max-width:860px;margin:4px 0 22px;padding:14px 18px 14px 14px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
.sn-tile{grid-row:1 / span 3;display:grid;place-items:center;width:40px;height:40px;border-radius:10px;background:color-mix(in srgb,var(--c,var(--accent)) 16%,var(--panel));color:var(--c,var(--accent))}
.sn-lead{grid-column:2;margin:0;color:var(--ink);font-size:14.5px;font-weight:500;line-height:1.45}
.sn-more{grid-column:2;margin:0;color:var(--muted);font-size:13.5px;line-height:1.55}
.sn-use{grid-column:2;display:flex;align-items:center;gap:7px;margin:7px 0 0;color:color-mix(in srgb,var(--ink) 82%,var(--muted));font-size:12.5px;line-height:1.4}
.sn-use svg{flex:none;color:var(--accent-text,var(--accent))}
.sn:empty{display:none}
```

Writing the words: the lead says what the thing *is* ("A … is …"), the second line says how it behaves,
the arrow line says *where* it is used. Keep all three short. Since 2.4.0 the note is used wherever a page or section opens with a few words: the System Sheet editors (with the live sentence as the second line) and the sections of App Settings (`.sn.ss-intro`: the first sentence leads, the rest is the grey line). In Timing the texts live in one table,
`SETUP_NOTES` in `renderer/editor.js`, drawn by `setupNote(box, sub)`.

---

## Control Strip

The toolbar above a list. Left: the primary Add button, then a thin divider and the occasional tools (outline buttons).
Right: search with a magnifier, the List / Grid [Gear Selector](#gear-selector), and the pager as icon buttons.

```html
<div class="row catalogue-toolbar">
  <button class="btn primary" id="add">Add track</button>
  <button class="btn" id="track-import">Import from Circuit</button>
  <button class="btn ghost" id="extra">Extra fields…</button>
  <button class="btn ghost">View settings</button>
  <div class="catalogue-controls">
    <div class="catalogue-search"><span class="catalogue-field"><svg>…magnifier…</svg><input type="search" placeholder="Search"></span></div>
    <span class="seg"><button class="btn">List</button><button class="btn on" aria-pressed="true">Grid</button></span>
    <div class="catalogue-navigation"><span role="status">Page 1 · 24 shown</span>
      <button class="btn ghost icon" aria-label="Previous page" title="Previous page">‹</button>
      <button class="btn ghost icon" aria-label="Next page" title="Next page">›</button>
      <button class="btn ghost icon" aria-label="Refresh" title="Refresh the list">↻</button></div>
  </div>
</div>
```

```css
.catalogue-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.catalogue-toolbar>#extra{position:relative;margin-left:9px}
.catalogue-toolbar>#extra::before{content:'';position:absolute;left:-9px;top:6px;bottom:6px;width:1px;background:var(--line)}
.catalogue-controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:flex-end;margin-left:auto}
.catalogue-field{position:relative;display:flex;align-items:center}
.catalogue-field>svg{position:absolute;left:10px;color:var(--muted);pointer-events:none}
.catalogue-search input{width:220px;min-height:32px;padding:0 10px 0 32px;border-radius:7px;background:var(--bg);font-size:13px}
.catalogue-navigation{display:flex;gap:4px;align-items:center}
.catalogue-navigation [role=status]{margin-right:6px;font-size:12px;color:var(--muted)}
.catalogue-navigation .btn.icon{width:28px;min-height:28px;padding:0}
.catalogue-toolbar~.cards{margin-top:16px}
@media(max-width:900px){.catalogue-controls{width:100%;justify-content:flex-start}.catalogue-search input{width:160px}}
```

Button names follow "Add *thing*" in lower case after Add ("Add resource system"), never "New … System".

---

## Gear Selector

A segmented control for a small choice: List / Grid, a filter, a choice inside a form, tabs inside a page.

```html
<span class="seg" role="group" aria-label="Show">
  <button class="btn on" aria-pressed="true">All</button><button class="btn" aria-pressed="false">Race</button>
</span>
```

```css
.seg{display:inline-flex;flex-wrap:wrap;gap:2px;padding:3px;border:1px solid var(--line);border-radius:10px;background:color-mix(in srgb,var(--bg) 60%,var(--panel))}
.seg>.btn{min-height:26px;padding:6px 13px;border:0;border-radius:7px;background:transparent;box-shadow:none;color:var(--muted);font-weight:500}
.seg>.btn:hover:where(:not(:disabled)){background:color-mix(in srgb,var(--ink) 6%,transparent);color:var(--ink)}
.seg>.btn:is(.on,[aria-pressed="true"],[aria-selected="true"]){background:color-mix(in srgb,var(--ink) 12%,var(--panel));color:var(--ink);font-weight:600}
```

The chosen segment is a quiet grey, **not** the accent. Use the same look for a `role="tablist"` inside a page
(Timing: `.custpage .sub[role="tablist"] .tab`).

---

## Garage Card

The card for things with a picture (tracks, cars, drivers, teams). Picture from edge to edge, body with a Barlow title
and detail rows (name left, value in Roboto Mono right), a darker foot with the buttons and Delete as a bin at the end.

```html
<div class="cards">
  <article class="gcard clickable">
    <div class="gimg"><img src="…" alt=""></div>
    <div class="gbody">
      <h3>Spa Club Circuit</h3>
      <div class="gd"><span class="muted">Length</span> 28.45 m</div>
      <div class="gd"><span class="muted">Lanes</span> 4</div>
    </div>
    <div class="row gfoot">
      <button class="btn sm"><svg>…</svg>Edit</button>
      <button class="btn sm"><svg>…</svg>Track design</button>
      <button class="btn sm danger icon" aria-label="Delete"><svg>…bin…</svg></button>
    </div>
  </article>
</div>
```

```css
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:16px}
.gcard{display:flex;flex-direction:column;padding:0;gap:0;border:1px solid var(--line);border-radius:12px;background:var(--panel);overflow:hidden;container:gcard/inline-size}
.gcard.clickable:is(:hover,:focus-visible){border-color:color-mix(in srgb,var(--ink) 30%,var(--line))}
.gcard>.gimg{aspect-ratio:16 / 9;border-bottom:1px solid var(--line);overflow:hidden}
.gcard>.gimg img{width:100%;height:100%;object-fit:cover;display:block}
.gcard>.gbody{display:flex;flex-direction:column;gap:4px;flex:1 1 auto;min-width:0;padding:12px 14px}
.gcard>.gbody>h3{margin:0 0 4px;font-size:18px;line-height:1.1;overflow-wrap:anywhere}
.gcard .gd{display:flex;align-items:baseline;justify-content:space-between;gap:12px;white-space:nowrap;font:500 12.5px/1.45 'SF Roboto Mono',Consolas,monospace;color:var(--ink)}
.gcard .gd>.muted{min-width:0;white-space:normal;font:400 12.5px/1.45 "Segoe UI",system-ui,sans-serif;color:var(--muted)}
.gcard>.gfoot{display:flex;margin:0;padding:8px 10px;gap:6px;flex-wrap:nowrap;border-top:1px solid var(--line);background:color-mix(in srgb,var(--bg) 50%,var(--panel))}
.gcard>.gfoot>.btn{min-width:0;flex:0 1 auto}
.gcard>.gfoot>.btn.danger{flex:none;margin-left:auto}
/* a narrow card: secondary buttons drop their text so the bin never falls off */
@container gcard (max-width:250px){.gcard>.gfoot>.btn[data-track-design]{width:28px;padding:0;gap:0;font-size:0;flex:none}}
@container gcard (max-width:180px){.gcard>.gfoot>.btn[data-edit]{width:28px;padding:0;gap:0;font-size:0;flex:none}}
```

Without a picture, show the thing's icon large on a soft tile, or its first letter. Customization's layout cards
use the same pattern with an SVG sketch in place of the picture (`.lcard`, `.lsketch`, `.lbody`, `.lactions`).

---

## Showroom Card

A [Garage Card](#garage-card) for a *design*: instead of a photo, the top shows the design itself, drawn by the app's own
renderer with sample data and scaled to the card. You see what you'll get before you open it.

| In Timing | The top of the card shows |
|---|---|
| Layout Editor | A sketch of the page: every widget as a box |
| Leaderboard Editor | Three sample drivers in the row design (the real rows) |
| Chart Editor | The chart with the sample race, drawn at 640 × 360 and scaled down (a track map shows an icon) |
| Widget Builder | The widget with sample values |
| Image Settings | A few of the pictures, plus a progress bar of how many are filled |

```html
<div class="lgrid">
  <div class="card lcard">
    <div class="lsketch lchart"><div class="lchart-stage">…the real chart, 640 × 360…</div></div>
    <div class="lbody"><h3>Lap trend</h3><p class="muted">Lap time</p><div class="lmeta"><span>Lap Trend</span></div></div>
    <div class="lactions"><button class="btn">Edit</button><button class="btn">Duplicate</button><button class="btn danger">Delete</button></div>
  </div>
</div>
```

```css
.lgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:16px;margin-top:16px}
.lcard{display:flex;flex-direction:column;padding:0;overflow:hidden;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
.lcard:hover{border-color:color-mix(in srgb,var(--ink) 22%,var(--line))}
.lsketch{position:relative;width:100%;max-height:200px;padding:10px;box-sizing:border-box;border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--bg) 80%,#000)}
.lsketch svg{display:block;width:100%;height:100%}
.lsketch rect{fill:color-mix(in srgb,var(--ink) 13%,transparent);stroke:color-mix(in srgb,var(--ink) 22%,transparent);stroke-width:1;vector-effect:non-scaling-stroke}
.lbody{display:flex;flex-direction:column;gap:4px;flex:1;padding:14px 16px}
.lbody h3{margin:0;font-size:15px;overflow-wrap:anywhere}          /* Barlow via the title rule */
.lbody p{margin:0;font-size:12.5px}
.lmeta{display:flex;gap:14px;margin-top:6px;font:500 12px 'SF Roboto Mono',Consolas,monospace;color:var(--muted)}
.lprog{height:4px;margin-top:8px;border-radius:4px;background:var(--line);overflow:hidden}
.lprog i{display:block;height:100%;background:color-mix(in srgb,var(--ink) 60%,var(--panel))}
.lprog.full i{background:#3ecf8e}
.lactions{display:flex;gap:6px;flex-wrap:wrap;padding:10px 12px;border-top:1px solid var(--line);background:color-mix(in srgb,var(--bg) 50%,var(--panel))}
.lactions .danger{margin-left:auto}
/* a preview drawn at a fixed size and scaled to the card (JS sets transform: scale(card width / 640)) */
.lsketch.lchart{aspect-ratio:16 / 9;padding:0;overflow:hidden}
.lchart-stage{position:absolute;left:0;top:0;width:640px;height:360px;transform-origin:0 0}
/* a preview that sizes itself to its container */
.lsketch.lrows{container-type:inline-size;display:flex;flex-direction:column;justify-content:center;min-height:130px;padding:14px 12px}
/* the empty list: one calm dashed box with a sentence that says what to do */
.lempty{margin-top:16px;padding:28px 24px;border:1px dashed color-mix(in srgb,var(--ink) 18%,var(--line));border-radius:12px;text-align:center}
```

Scaling a fixed-size preview:

```js
const fit = () => (stage.style.transform = `scale(${(card.clientWidth || 640) / 640})`);
fit();
new ResizeObserver(fit).observe(card);
```

Use real sample data from the app's own preview helpers (Timing: `Rows.sampleHtml`, `ChartWidgets.sample`, `Widgets.sampleOf`),
never a drawing made only for the card: the preview must look like the real thing.

---

## Replay Monitor

A settings page that shows the result of its settings: the settings in [Folders](#folder) on the left (380 px), and on the
right a live preview of the real screen, drawn with a sample race at its true size and scaled to fit. A
[Gear Selector](#gear-selector) in the preview's head changes the sample (Timing: 2, 3, 4, 6 or 8 drivers, so you see what a
big field does). Every change of a setting redraws the preview. Timing uses it for **Race Results** (the Results Wall).

```html
<div class="rvpage">
  <div class="rvsettings">
    <details class="fgroup rvfold" open><summary><strong>On the cards</strong><span class="muted">What every driver card shows</span></summary>
      <div class="rvfields"><div class="field"><label>Featured fact</label><select>…</select><span class="muted hint">…</span></div></div></details>
  </div>
  <section class="rvpreview">
    <header class="rvprevhead"><div><strong>Preview</strong><span class="muted">A sample race with your choices</span></div>
      <span class="seg"><button class="btn">2</button><button class="btn on">4</button><button class="btn">8</button></span></header>
    <div class="rvscreen"><div class="rvstage">…the real screen at 1600 px wide…</div></div>
    <p class="muted rvprevnote">4 drivers · sample data, not a saved race</p>
  </section>
</div>
```

```css
.rvpage{display:grid;grid-template-columns:minmax(300px,380px) minmax(0,1fr);gap:20px;align-items:start}
.rvsettings{display:flex;flex-direction:column;gap:12px;min-width:0}
.rvfold>summary{display:flex;flex-direction:column;align-items:flex-start;gap:2px}
.rvfold>summary>.muted{font-size:12px}
.rvfields{display:flex;flex-direction:column;gap:14px;padding:14px 16px 16px}
.rvfields .field{display:flex;flex-direction:column;gap:6px;margin:0}
.rvfields .field>label{font-size:13px;font-weight:600;color:var(--ink)}
.rvfields select{width:100%;font-size:14px}
.rvfields .hint{font-size:12px;line-height:1.45}
.rvpreview{position:sticky;top:12px;min-width:0;border:1px solid var(--line);border-radius:12px;background:var(--panel);overflow:hidden}
.rvprevhead{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 16px;border-bottom:1px solid var(--line)}
.rvprevhead strong{display:block;font:italic 700 18px/1.1 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase;letter-spacing:.02em}
.rvscreen{position:relative;overflow:hidden;background:var(--bg)}       /* JS sets its height to the scaled stage */
.rvstage{position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none}
.rvprevnote{margin:0;padding:8px 16px;border-top:1px solid var(--line);font-size:12px}
@media(max-width:1100px){.rvpage{grid-template-columns:minmax(0,1fr)}.rvpreview{position:static}}
```

```js
const W = 1600; // the size the real screen is designed for
const fit = () => {
  const k = Math.min(1, screen.clientWidth / W);
  stage.style.width = W + 'px';
  stage.style.transform = `scale(${k})`;
  screen.style.height = Math.ceil(stage.scrollHeight * k) + 'px';
};
fit();
new ResizeObserver(fit).observe(screen);
```

Always say on the preview that it is sample data, so nobody mistakes it for a saved race.

---

## Entry Card

The card for things without a picture that are defined by settings: race setups, race systems, rotations,
championships. Icon tile, eyebrow (the kind) and name, facts, a "Used by" part, and a button foot.

```html
<div class="rscards syscards">
  <article class="rscard syscard ss-fuel">
    <div class="rsidentity" data-kind="system">
      <div class="rshead">
        <span class="rstile"><svg>…</svg></span>
        <div class="rstitle"><div class="rseye">Fuel system</div><div class="rsname">Club endurance</div></div>
      </div>
      <div class="rsfacts sysfacts">
        <div class="gd"><span class="muted">Tank</span> 100 L</div>
        <div class="gd"><span class="muted">Per lap</span> 2.5 L</div>
      </div>
    </div>
    <section class="rslinked"><div class="rslinked-head"><strong>Used by</strong><span>2 race setups</span></div>
      <div class="rspills"><span class="rspill">6h of Spa</span><span class="rspill">Club night</span></div></section>
    <div class="row rsactions"><button class="btn">Edit</button><button class="btn">Duplicate</button><button class="btn danger" data-del>Delete</button></div>
  </article>
</div>
```

```css
.rscards{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:stretch;margin:16px 0}
@media(min-width:800px){.rscards{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(min-width:1200px){.rscards{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(min-width:1600px){.rscards{grid-template-columns:repeat(4,minmax(0,1fr))}}
.rscard{display:flex;flex-direction:column;gap:12px;min-width:0;padding:14px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
.rscard:hover{border-color:color-mix(in srgb,var(--ink) 22%,var(--line))}
.rsidentity{display:flex;flex-direction:column;gap:10px;min-width:0}
.rshead{display:flex;align-items:center;gap:12px}
.rstile{width:40px;height:40px;border-radius:10px;display:flex;align-items:center;justify-content:center;flex:none;background:color-mix(in srgb,var(--ink) 8%,var(--panel));color:color-mix(in srgb,var(--ink) 80%,var(--muted))}
.syscard .rstile{background:color-mix(in srgb,var(--c) 16%,var(--panel));color:var(--c)}   /* Paint */
.rsidentity[data-kind=race] .rstile{background:color-mix(in srgb,var(--accent) 14%,var(--panel));color:var(--accent-text,var(--accent))}
.rstitle{flex:1;min-width:0}
.rseye{font-size:11.5px;letter-spacing:.09em;text-transform:uppercase;font-weight:700;color:var(--muted)}
.rsname{font-weight:700;font-size:16.5px;overflow-wrap:anywhere}
.rsfacts{display:grid;gap:8px;padding-top:10px;border-top:1px solid var(--line)}
.sysfacts .gd{display:flex;align-items:baseline;justify-content:space-between;gap:12px;white-space:nowrap;font:500 12.5px/1.5 'SF Roboto Mono',Consolas,monospace}
.sysfacts .gd>.muted{white-space:normal;font:400 12.5px/1.5 "Segoe UI",system-ui,sans-serif}
.rspills{display:flex;gap:8px;flex-wrap:wrap}
.rspill{display:inline-flex;align-items:center;gap:6px;padding:3px 12px;border:1px solid var(--line);border-radius:999px;background:var(--bg);color:var(--ink);font:inherit;font-size:13px}
.rslinked{min-width:0}
.rslinked-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;font-size:13px}
.rslinked-head>span,.rslinked-empty{color:var(--muted);font-size:13px}
.rslinked-empty{margin:0;padding:12px 0}
.rscard .rsactions{display:flex;flex-wrap:wrap;gap:6px;margin:auto -14px -14px;padding:10px 14px;border-top:1px solid var(--line);border-radius:0 0 12px 12px;background:color-mix(in srgb,var(--bg) 50%,var(--panel))}
.rscard .rsactions .btn{min-height:28px;padding:0 10px;font-size:12.5px}
.rsactions .danger,.rsactions [data-del]{margin-left:auto}
.rsdot{width:10px;height:10px;border-radius:50%;background:#2fb86a;flex:none}   /* ready */
.rsdot.off{background:none;border:1.5px solid var(--muted)}                    /* not ready */
```

In Timing, `sysCardHtml({look, icon, eyebrow, name, facts, used, what, empty, actions})` in `renderer/editor.js`
builds one; the Database manager has its own `sysCard` (`renderer/database/manager.js`).
Race setups get the same card with a session-kind tile (practice blue, qualifying yellow, race accent).

---

## Workshop Window

The baseline window, set by **Add Track**: rounded, big Barlow title with a line under it, an intro line in grey,
the fields in [Folders](#folder), and the buttons at the bottom right with the main one last.

```html
<dialog class="appdlg">
  <form>
    <h3>Add track</h3>
    <p class="muted lead">A track is a circuit you race on…</p>
    <div class="formgrid grouped">
      <details class="fgroup" open><summary><strong>Basics</strong></summary> …fields… </details>
      <details class="fgroup"><summary><strong>Lanes</strong></summary> … </details>
    </div>
    <div class="row"><button class="btn primary" type="submit">Save</button><button class="btn" type="button">Cancel</button></div>
  </form>
</dialog>
```

```css
dialog{border:1px solid var(--line);border-radius:14px;padding:22px 24px;background:var(--panel);color:var(--ink);box-shadow:0 30px 80px rgba(0,0,0,.5);font-size:14px}
dialog::backdrop{background:rgba(5,7,10,.62);backdrop-filter:blur(2px)}
dialog>h3:first-child,dialog>:is(form,div)>h3:first-child{margin:0 0 14px;padding-bottom:12px;border-bottom:1px solid var(--line);font-size:24px;line-height:1.1}
/* the buttons: the main one is first in the markup, shown last on the right */
dialog>:is(form,div)>.row:last-child,dialog>.row:last-child{display:flex;flex-direction:row-reverse;justify-content:flex-start;gap:8px;margin:14px 0 0;padding-top:14px;border-top:1px solid var(--line)}
dialog .field>label{font-size:12.5px;color:var(--muted)}
:where(dialog,#view) :is(input[type=text],input[type=number],input[type=date],input[type=search],input:not([type]),select,textarea){min-height:34px;border-radius:7px;box-shadow:none}
dialog :is(select,input[type=text],input[type=number],input[type=date],input:not([type])){font-size:14px}
```

A Workshop Window has no coloured top bar, no little menu of its own on the left and no oversized text.
**Import from Circuit** and **Circuit design** were rebuilt to this pattern. Use a [Tech Sheet](#tech-sheet) instead only
when the editor has many sections that benefit from a side list.

---

**Circuit design** (2.4.0): the Circuit file is a **drop card** (a dashed edge in the accent tint, an icon, *Choose a Circuit file, or drop it
here* with the size under it, a Browse… button); the real file input lies over the card, so a click and a dropped file both work. The body of the window
is focused when it opens (so it opens at the top) and draws no ring.

## Folder

A collapsible group (`<details>`) for forms, settings and results: quiet box, Barlow title on the left,
a chevron on the right, and when open a thin accent mark on the left and a line under the title.

```html
<details class="fgroup" open><summary><strong>Lanes</strong> <span class="muted">4 lanes</span></summary><div class="fgrid">…</div></details>
```

```css
.fgroup{border:1px solid var(--line);border-radius:11px;background:var(--panel);overflow:clip}
.fgroup>summary{position:relative;list-style:none;padding:12px 42px 12px 16px;cursor:pointer;transition:background .12s}
.fgroup>summary::-webkit-details-marker{display:none}
.fgroup>summary:hover{background:color-mix(in srgb,var(--ink) 4%,var(--panel))}
.fgroup>summary::before{content:'';position:absolute;right:18px;top:50%;width:7px;height:7px;margin-top:-6px;border-right:2px solid var(--muted);border-bottom:2px solid var(--muted);transform:rotate(45deg)}
.fgroup[open]>summary{background:color-mix(in srgb,var(--ink) 4%,var(--panel));border-bottom:1px solid var(--line);box-shadow:inset 3px 0 0 var(--accent)}
.fgroup[open]>summary::before{transform:rotate(-135deg);margin-top:-2px}
.fgroup>summary strong{font:italic 700 17px/1.15 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase;letter-spacing:.02em}
```

---

## Pit Board

The bar on top of every full-screen editor, in two layers.

- **Top:** a back button that names where it goes ("‹ Layouts"), a thin divider, then a muted eyebrow ("New layout · 16:9"), the **name as a big Barlow field**
  and a note field under it in grey. On the right: a message slot, the saved state ("● Unsaved changes" in yellow, or "✓ Saved" in green), Undo and
  Redo as icon buttons, and the primary Save.
- **Below:** the tools as small icon buttons in named groups ("Arrange", "Look", "Kind"), split by thin lines. A toggle (Snap) lights up in the accent when on.
  Rarely used settings (proportions, corners, lane colour style; row height, spacing, classification) go into **one panel** (`<details>` that opens as a popover),
  not a line of fields.

```html
<header class="pitboard">
  <div class="pb-top">
    <button class="pb-back"><svg>‹</svg><span>Layouts</span></button><span class="pb-vline"></span>
    <div class="pb-who"><span class="pb-eye">New layout · 16:9</span><input class="pb-name" value="Club night"><input class="pb-note" placeholder="Click to add a note"></div>
    <div class="pb-end"><span class="pb-msg" role="status"></span><span class="pb-state dirty">Unsaved changes</span>
      <button class="btn ghost icon" aria-label="Undo">…</button><button class="btn ghost icon" aria-label="Redo">…</button><button class="btn primary">Save layout</button></div>
  </div>
  <div class="pb-tools">
    <div class="pb-grp"><span class="pb-gl">Arrange</span><label class="pb-tool pb-toggle"><input type="checkbox" checked><svg>…</svg><span>Snap</span></label><button class="pb-tool">Guidelines</button></div>
    <details class="pb-pop"><summary class="pb-tool"><svg>…</svg><span>Page settings</span></summary><div class="pb-popbody"><label class="pb-field"><span>Proportions</span><select>…</select></label></div></details>
  </div>
</header>
```

```css
.pitboard{position:relative;z-index:5;margin:0 0 14px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
.pb-top{display:flex;align-items:center;gap:14px;padding:10px 14px}
.pb-back{display:inline-flex;align-items:center;gap:6px;padding:6px 10px 6px 6px;border:0;border-radius:7px;background:transparent;color:color-mix(in srgb,var(--ink) 82%,var(--muted));font-size:13px;cursor:pointer}
.pb-back:hover{background:color-mix(in srgb,var(--ink) 7%,transparent);color:var(--ink)}
.pb-vline{width:1px;align-self:stretch;margin:4px 0;background:var(--line)}
.pb-who{display:flex;flex-direction:column;min-width:0;flex:1}
.pb-eye{font:700 10.5px/1.4 "Segoe UI",system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.pb-name{width:100%;max-width:520px;padding:0 0 1px;border:0;border-bottom:1px dashed var(--line);border-radius:0;background:none;color:var(--ink);font:italic 700 24px/1.1 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase}
.pb-note{width:100%;max-width:520px;margin-top:2px;padding:0;border:0;background:none;color:var(--muted);font-size:12px}
.pb-end{display:flex;align-items:center;gap:8px;margin-left:auto}
.pb-state{display:inline-flex;align-items:center;gap:7px;font-size:12.5px;color:var(--muted)}
.pb-state.dirty::before{content:'';width:8px;height:8px;border-radius:50%;background:#f2b705}
.pb-state.clean{color:#3ecf8e}
.pb-tools{display:flex;align-items:center;flex-wrap:wrap;gap:4px 6px;padding:7px 12px;border-top:1px solid var(--line);border-radius:0 0 12px 12px;background:color-mix(in srgb,var(--bg) 50%,var(--panel))}
.pb-grp{display:flex;align-items:center;gap:2px;padding-right:8px;border-right:1px solid var(--line)}
.pb-gl{margin:0 6px 0 2px;font:600 10px "Segoe UI",system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
.pb-tool{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 9px;border:0;border-radius:7px;background:transparent;color:color-mix(in srgb,var(--ink) 82%,var(--muted));font-size:12.5px;cursor:pointer}
.pb-tool:hover{background:color-mix(in srgb,var(--ink) 8%,transparent)}
.pb-tool:is([aria-pressed="true"],:has(input:checked)){background:color-mix(in srgb,var(--accent) 14%,var(--panel));color:var(--ink)}
.pb-toggle input{position:absolute;opacity:0;width:1px;height:1px}
.pb-popbody{position:absolute;top:calc(100% + 6px);z-index:20;display:flex;flex-direction:column;gap:10px;width:300px;padding:14px;border:1px solid var(--line);border-radius:12px;background:var(--panel);box-shadow:0 20px 50px rgba(0,0,0,.45)}
```

The state beside Save follows the editor (Timing: `pbWatch(root, () => ed.dirty)` checks it every 400 ms while it is on screen).
Timing builds the bar with `pitBoard({ back, backId, eyebrow, name, note, msgId, undoId, redoId, saveId, save, tools })` in `renderer/editor.js`,
keeping each editor's own element ids so its code and tests are unchanged. If the app has a generic `header{…}` rule, reset it for `header.pitboard`.

---

## Widget Bench

For a small widget made from settings: two columns. Left: **what it is** as cards (radio buttons styled as cards), then [Folders](#folder) for the
content (a big text field; the variables sorted by subject in a side list with a search, each as `{code}` + what it says) and for size and type.
Right (sticky): **the widget itself on a sample race screen**. The screen is 1000 × 562.5 units (a 16:9 layout), scaled to the column; dashed grey boxes
stand for the rest of a layout so the size reads right; the widget is drawn by the real renderer with sample values, in the lane colour, with a
Gear Selector for the sample lane.

```css
.wb-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(320px,440px);gap:18px;align-items:start}
.wb-kgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.wb-kind{display:flex;flex-direction:column;gap:4px;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--panel);cursor:pointer}
.wb-kind:has(input:checked){border-color:color-mix(in srgb,var(--accent) 65%,var(--line));background:color-mix(in srgb,var(--ink) 7%,var(--panel))}
.wbvars{display:grid;grid-template-columns:170px minmax(0,1fr);border:1px solid var(--line);border-radius:9px;overflow:hidden}
.wbv code{font:500 12px 'SF Roboto Mono',Consolas,monospace;color:#9cc8ff}
.wb-preview{position:sticky;top:12px;padding:14px;border:1px solid var(--line);border-radius:12px;background:color-mix(in srgb,var(--bg) 70%,#000)}
.wb-screen{position:relative;overflow:hidden;border:1px solid var(--line);border-radius:10px;background:#0b0e12}  /* JS sets its height */
.wb-stage{position:absolute;left:0;top:0;width:1000px;height:562.5px;transform-origin:0 0}               /* JS: scale(screen width / 1000) */
.wb-ghost{position:absolute;border:1px dashed rgba(255,255,255,.1);border-radius:8px;background:rgba(255,255,255,.035)}
.wb-widget{position:absolute;border-radius:10px;background:var(--lane);color:#fff;box-shadow:0 0 0 3px rgba(255,255,255,.85),0 0 0 9px color-mix(in srgb,var(--accent) 30%,transparent)}
```

A legend floated above a grid needs `clear:both` on the grid, or the grid lands beside it.

---

## Picture Bench

For a set of pictures. Left: what the set is for as seven icon cards; the pictures as **tiles** (a checkered area that shows the picture, or a dashed
"Drop a picture or click" over the standard picture dimmed) with their name and a bin in the foot; drag a file onto a tile to fill it; a progress bar of
how many are filled. Right (sticky): a **big live preview**. For a range (fuel) a slider walks from full to empty and shows the picture that the widget
would show at that level, or says what the widget shows when that picture is missing; for states a select picks the state.

```css
.ps-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(280px,360px);gap:18px;align-items:start}
.ps-kgrid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px}
.ps-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px}
.ps-tile{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:10px;background:var(--panel);overflow:hidden}
.ps-tile.over{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 25%,transparent)}   /* while a file is dragged over */
.ps-pic{position:relative;display:grid;place-items:center;aspect-ratio:1;cursor:pointer;background:var(--bg)}
.ps-tile.has .ps-pic,.ps-big{background:repeating-conic-gradient(color-mix(in srgb,var(--ink) 6%,var(--bg)) 0 25%,var(--bg) 0 50%) 0 0/16px 16px}
.ps-drop{position:absolute;inset:8px;display:flex;flex-direction:column;align-items:center;justify-content:center;border:1.5px dashed color-mix(in srgb,var(--ink) 18%,var(--line));border-radius:8px;font-size:11.5px;color:var(--muted)}
.ps-lab{display:flex;align-items:center;gap:6px;min-height:34px;padding:4px 6px 4px 9px;border-top:1px solid var(--line);font-size:12px}
.ps-preview{position:sticky;top:12px;padding:14px;border:1px solid var(--line);border-radius:12px;background:color-mix(in srgb,var(--bg) 70%,#000)}
.ps-big{display:grid;place-items:center;aspect-ratio:1;border:1px solid var(--line);border-radius:12px}
```

The file input sits inside the tile's `<label>` (visually hidden), so a click opens the file chooser; a drop on the tile hands the file to the same code.
While a slider is dragged, update only the picture and its words, not the slider itself, or the drag stops.

---

## Tech Sheet

The big editor for things with many settings: **Add / Edit Race System** (Fuel, Safety Car, Weather, Penalties,
Damage, Tyre Wear, Push & Save, Virtual Rival, Multi-Class, Resource) and the Race Setup editor.
It opens as a window or on the page itself (`.rspage`).

Parts, top to bottom:

1. **Header** (`.rshd`): the Paint tile, a muted eyebrow ("Fuel system"), the **name as a big Barlow field**, pills with
   the key settings, and a ready badge on the right. The background is neutral with only a faint touch of Paint.
2. **Side list** (`.rsrail`): the sections under "This setup", the advanced ones under **"Only if you need it"**, each
   with an icon, a one-line state ("100 L · 2.5 L a lap") and a dot (green ready, yellow to do). At the bottom, "Used by".
3. **In plain words** (`.rssay`): one sentence that says what the current settings do. It updates live.
4. **Sections**: [Folders](#folder) with an icon, a Barlow title and a question as subtitle
   ("Whose recorded laps should the rival use?"). Two columns of fields. **A setting that a switch turns on is indented
   under that switch with a thin line**, so you see what belongs together.
5. **Foot** (`.rsfoot`): the message, "Everything else keeps its default.", Cancel and the primary Save. Sticky on a page.

```html
<form class="rsform ss-fuel">
  <header class="rshd">
    <span class="rstile"><svg>…</svg></span>
    <div class="rstitle"><h3 class="rseye">Fuel system</h3>
      <div class="field"><label>Name</label><input value="Club endurance"></div>
      <div class="rspills"><span class="rspill">100 L tank</span></div></div>
    <span class="rsready">Ready</span>
  </header>
  <div class="rsbody">
    <nav class="rsrail"><p class="rsrl">This setup</p>
      <button class="rsri on"><span class="rsic"><svg>…</svg></span><span><b>Tank</b><small>100 L · 2.5 L a lap</small></span></button>
      <p class="rsrl rsrl2">Only if you need it</p> …
      <div class="rsused">…Used by…</div></nav>
    <div class="rsmain">
      <div class="rssay"><span class="rssayic"><svg>…</svg></span><div class="rssaytext"><b>In plain words</b><p>…</p></div></div>
      <details class="fgroup rssec" open><summary><span class="rsic"><svg>…</svg></span><strong>Tank</strong><span class="rsq">How much fuel fits?</span></summary>
        <div class="fgrid c3">
          <label class="field fu-switchfield">…switch…</label>
          <label class="field">…the setting it turns on…</label>
        </div></details>
    </div>
  </div>
  <footer class="rsfoot"><p class="error" role="alert"></p><span class="muted rsdef">Everything else keeps its default.</span>
    <button class="btn" type="button">Cancel</button><button class="btn primary" type="submit">Save system</button></footer>
</form>
```

```css
.rsform{display:flex;flex-direction:column;max-height:94vh;min-height:0;font-size:14px}
/* header */
.rshd{display:flex;align-items:center;gap:16px;padding:20px 24px 16px;border-bottom:1px solid var(--line);flex:none;background:linear-gradient(110deg,color-mix(in srgb,var(--c,var(--accent)) 10%,var(--panel)),var(--panel) 55%)}
.rshd .rstile{width:52px;height:52px;border-radius:12px;display:flex;align-items:center;justify-content:center;flex:none;background:color-mix(in srgb,var(--c,var(--accent)) 16%,var(--panel));color:var(--c,var(--accent))}
.rshd .rstitle{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.rsform .rseye{margin:0;font:700 11px/1.4 "Segoe UI",system-ui,sans-serif;font-style:normal;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.rshd .field label{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.rshd input{width:100%;max-width:640px;padding:2px 0 4px;border:0;border-bottom:1px dashed var(--line);border-radius:0;background:none;box-shadow:none;color:var(--ink);font:italic 700 30px/1.1 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase;letter-spacing:.01em}
.rshd input:hover{border-bottom-color:var(--muted)}
.rshd input:focus-visible{outline:none;border-bottom:1px solid var(--accent)}
.rshd .rspill{font-size:12px}
.rsready{flex:none;padding:6px 14px;border-radius:999px;border:1px solid color-mix(in srgb,currentColor 45%,transparent);background:color-mix(in srgb,currentColor 12%,transparent)}
/* body: side list + main */
.rsbody{display:grid;grid-template-columns:236px minmax(0,1fr);flex:1 1 auto;min-height:0;overflow:hidden}
.rsrail{display:flex;flex-direction:column;gap:2px;padding:16px 12px;border-right:1px solid var(--line);overflow-y:auto;background:color-mix(in srgb,var(--bg) 55%,var(--panel))}
.rsrl{margin:4px 8px 6px;font-size:10.5px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:color-mix(in srgb,var(--muted) 80%,var(--bg))}
.rsrl2{margin-top:16px}
.rsri{display:flex;align-items:center;gap:10px;width:100%;padding:9px 10px;border:0;border-radius:9px;background:none;color:var(--ink);font:inherit;text-align:left;cursor:pointer}
.rsri:hover{background:color-mix(in srgb,var(--ink) 6%,transparent)}
.rsri.on{background:color-mix(in srgb,var(--ink) 10%,var(--panel))}
.rsri .rsic{color:var(--muted)}
.rsri.on .rsic{color:var(--c,var(--accent))}
.rsri b{font-weight:600}
.rsri small{display:block;color:var(--muted)}
.rsused{margin-top:12px;padding:12px;border:1px solid var(--line);border-radius:10px;font-size:13px}
.rsmain{overflow-y:auto;min-height:0;padding:18px 24px 24px}
/* in plain words */
.rssay{display:flex;align-items:flex-start;gap:14px;margin:0 0 14px;padding:14px 16px;border:1px solid var(--line);border-radius:12px;background:color-mix(in srgb,var(--bg) 45%,var(--panel))}
.rssayic{display:grid;place-items:center;width:36px;height:36px;flex:none;border-radius:10px;background:color-mix(in srgb,var(--ink) 8%,var(--panel));color:var(--muted)}
.rssaytext b{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.rssaytext p{margin:2px 0 0;font-size:14px;line-height:1.5}
/* sections (Folders with an icon and a question) */
.rssec{margin:0 0 12px}
.rssec>summary{display:flex;align-items:center;gap:10px;padding:12px 44px 12px 14px}
.rssec>summary .rsic{display:grid;place-items:center;width:32px;height:32px;border-radius:9px;background:color-mix(in srgb,var(--ink) 7%,var(--panel));color:var(--muted)}
.rssec[open]>summary .rsic{background:color-mix(in srgb,var(--c,var(--accent)) 14%,var(--panel));color:var(--c,var(--accent))}
.rssec>summary strong{font:italic 700 18px/1.15 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase;letter-spacing:.02em}
.rssec>summary .rsq{font-size:12.5px;color:var(--muted)}
/* fields: two columns, help at full width, a switch's setting indented under it */
.rssec .fgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 24px;padding:16px 18px 18px}
.rssec .field>label:not(.inline){font-size:13px;font-weight:600;color:var(--ink)}
.rssec .field :is(input,select,textarea){font-weight:400;font-size:14px}
.rssec .field .hint{font-size:12.5px;line-height:1.5;max-width:75ch;color:var(--muted)}
.rssec .fgrid>.fu-switchfield+.field:not(.fu-switchfield){grid-column:1 / -1;margin:-6px 0 0 21px;padding:2px 0 4px 31px;border-left:2px solid var(--line)}
/* content that is not in a grid gets the same inner spacing */
.rssec>:not(summary):not(.fgrid){margin:14px 18px}
/* choices inside: Gear Selector; option cards: a calm fill with an accent edge */
.rsform .fu-card.on{background:color-mix(in srgb,var(--ink) 7%,var(--panel));border-color:color-mix(in srgb,var(--accent) 65%,var(--line))}
/* foot */
.rsfoot{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:12px 24px;border-top:1px solid var(--line);flex:none;background:color-mix(in srgb,var(--bg) 40%,var(--panel))}
.rsfoot .rsdef{margin-right:auto;font-size:13px}
/* on a page rather than in a window */
.rsform.rspage{max-height:none;border:1px solid var(--line);border-radius:14px;background:var(--panel)}
.rspage .rsbody{overflow:visible}
.rspage .rsrail{position:sticky;top:8px;align-self:start;max-height:calc(100vh - 80px)}
.rspage .rsmain{overflow:visible}
.rspage .rsfoot{position:sticky;bottom:0;z-index:6;border-radius:0 0 14px 14px}
```

**With a call list** (Timing: audio sets): when a sheet holds many similar items (134 race calls), the side list holds the *subjects* with
"on / total" counts, and the page shows **every item of the subject as a row**: a switch, the name, its first sentence in grey, a short meta
("2 sentences"), and a listen button. A row opens its item right under it (accent edge, a second click closes it). One big search goes over names and
sentences, with quick filter chips (All, On, Off, Changed, New). Back is always the Pit Board's "‹ Audio sets".

```css
.audio-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;align-items:center;gap:12px;padding:8px 10px 8px 14px;border-top:1px solid var(--line)}
.audio-row.open{background:color-mix(in srgb,var(--ink) 5%,var(--panel));box-shadow:inset 3px 0 0 var(--accent)}
.audio-row.off .audio-rowmain{opacity:.55}
.audio-rowmain span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;color:var(--muted)}
.audio-sw i{position:relative;width:32px;height:18px;border-radius:9px;background:var(--line)}
.audio-sw input:checked+i{background:var(--accent-fill,var(--accent))}
.audio-chip[aria-pressed="true"]{border-color:color-mix(in srgb,var(--accent) 45%,var(--line));background:color-mix(in srgb,var(--accent) 12%,var(--panel))}
```

In Timing, `RailForm.shell(o)` in `renderer/railform.js` builds the whole thing from a list of sections
(`{id, title, question, icon, optional, body}`); `RailForm.sync` updates the side-list states and dots.
**Guidance rules for a Tech Sheet:** the plain-words sentence must always describe the current values; every section has
a question as subtitle; anything most people never change goes under "Only if you need it" and stays folded.

---

## Toggle Chips

Checkboxes shown as pill switches with a tick, grouped under small headings. For "show these columns",
"which systems does your club use" and similar many-choice settings.

```html
<fieldset class="vsgroup"><legend>Columns</legend>
  <label class="vschip"><input type="checkbox" checked> Length</label>
  <label class="vschip"><input type="checkbox"> Lanes</label>
</fieldset>
```

```css
.vsgroup{display:flex;flex-wrap:wrap;gap:8px;border:0;margin:12px 0 0;padding:0}
.vsgroup legend{float:left;width:100%;margin:0 0 8px;padding:0;font:600 11px/1.4 "Segoe UI",system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
.vschip{position:relative;display:inline-flex;align-items:center;gap:8px;padding:6px 12px 6px 9px;border:1px solid var(--line);border-radius:999px;background:var(--bg);font-size:13px;color:color-mix(in srgb,var(--ink) 80%,var(--muted));cursor:pointer;transition:background .12s,border-color .12s}
.vschip:hover{border-color:color-mix(in srgb,var(--ink) 25%,var(--line));color:var(--ink)}
.vschip input{position:absolute;opacity:0;width:1px;height:1px;pointer-events:none}
.vschip::before{content:'';width:14px;height:14px;flex:none;border-radius:4px;border:1.5px solid color-mix(in srgb,var(--ink) 35%,var(--line));background:transparent no-repeat center/10px 10px}
.vschip:has(input:checked){border-color:color-mix(in srgb,var(--accent) 45%,var(--line));background:color-mix(in srgb,var(--accent) 12%,var(--panel));color:var(--ink)}
.vschip:has(input:checked)::before{border-color:var(--accent-fill,var(--accent));background-color:var(--accent-fill,var(--accent));background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 6.2 5 8.5 9.5 3.5' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")}
.vschip:has(input:focus-visible){outline:2px solid #4c9aff;outline-offset:2px}
.vschip:has(input:disabled){opacity:.65;cursor:not-allowed}
```

A View settings panel puts these under a head with a Barlow title and a Reset button (`.viewbar`, `.vb-head`, `.vb-title`).

---

## Broadcast Hero

The Home header, like a race broadcast: the header picture (or a dark accent glow if there is none) across the whole page,
the welcome words in big Barlow on it, and the main action bar rising into the bottom of it.
Timing-specific in its content (lanes, start bar), but the frame can be reused for any app's start screen.

```css
.hm-hero{position:relative;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);margin:-20px -20px 16px;overflow:hidden;border-bottom:1px solid var(--line);
  background:radial-gradient(60% 130% at 0% 100%,color-mix(in srgb,var(--accent) 28%,transparent),transparent 70%),
             linear-gradient(110deg,color-mix(in srgb,var(--accent) 12%,var(--panel)) 0%,var(--bg) 60%,color-mix(in srgb,var(--panel) 70%,var(--bg)) 100%)}
.hm-hero>*{grid-area:1/1}                       /* picture and text stack in one cell */
.hm-hero>.hm-band{display:flex;flex-direction:column;justify-content:flex-end;min-height:300px;padding:40px 34px 34px}
```

Big title on it: `font:italic 700 clamp(40px,4.4vw,68px)/.92 'SF Barlow Condensed'`, uppercase, `max-width:26ch;text-wrap:balance`. A club logo can sit at the
left or right, or over the picture. The full set (with the start bar and lane cards) is the "2.4.0 Broadcast Home" block in
Timing's `renderer/styles.css`.

---

## Timing Tower

A ranked list like a TV timing tower: an optional record row on top, then rows of position, a colour stripe, the name,
the time in Roboto Mono and a gap chip (green faster, red slower, purple the fastest of all).
Timing uses it for the Personal Bests card (`.hm-pbrec`, `.hm-pblist`, `.hm-pbpos`, `.hm-pbchip.best|down|none`).

```css
.tower{display:flex;flex-direction:column;gap:2px}
.tower-row{display:grid;grid-template-columns:22px 4px minmax(0,1fr) auto auto;align-items:center;gap:10px;padding:6px 8px;border-radius:7px;background:color-mix(in srgb,var(--ink) 4%,var(--panel))}
.tower-pos{font:700 13px 'SF Roboto Mono',Consolas,monospace;color:var(--muted);text-align:right}
.tower-stripe{width:4px;height:18px;border-radius:2px;background:var(--lane,var(--muted))}
.tower-time{font:500 13px 'SF Roboto Mono',Consolas,monospace}
.tower-chip{padding:1px 7px;border-radius:999px;font:600 11.5px 'SF Roboto Mono',Consolas,monospace}
.tower-chip.up{background:color-mix(in srgb,#3ecf8e 18%,transparent);color:#3ecf8e}
.tower-chip.down{background:color-mix(in srgb,#ff6b6b 18%,transparent);color:#ff6b6b}
.tower-chip.best{background:color-mix(in srgb,#b57aff 20%,transparent);color:#c79bff}
```

(Generic class names here; map them to the app's own. Timing's exact rules are the "Personal Bests as a timing tower" block.)

---

## Rulebook

A document page: a header with an accent eyebrow, a big Barlow title, when it was saved (green dot) and the export action;
then a **sheet** with a sticky, grouped toolbar on top (groups split by thin lines: undo/redo, paragraph style, text,
lists, align, insert) and the text under it with generous margins; a word count in the foot.

```css
.rulespage{max-width:1140px;margin:0 auto;padding:8px 0 24px}
.rules-head{display:flex;align-items:flex-end;gap:20px;flex-wrap:wrap;margin-bottom:18px}
.rules-eyebrow{font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--accent-text,var(--accent))}
.rules-head h2{margin:6px 0;font:italic 700 clamp(32px,3vw,44px)/1 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase}
.rules-saved{font-size:12.5px;color:var(--muted)}
.rules-saved:not(:empty)::before{content:'';display:inline-block;width:7px;height:7px;margin-right:7px;border-radius:50%;background:#3ecf8e}
.rules-sheet{border:1px solid var(--line);border-radius:14px;background:var(--panel);box-shadow:0 18px 50px rgba(0,0,0,.25);overflow:clip}
.rules-sheet>.rte-bar{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;align-items:center;gap:6px 4px;padding:8px 12px;border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--bg) 45%,var(--panel))}
.rte-group{display:inline-flex;align-items:center;gap:2px;padding-right:8px;margin-right:4px;border-right:1px solid var(--line)}
.rte-group.rte-end{border-right:0;margin-left:auto}
.rte-b{min-width:34px;height:32px;padding:0 10px;border:0;border-radius:7px;background:transparent;color:var(--ink);font:inherit;font-size:13.5px;cursor:pointer}
.rte-b:hover{background:color-mix(in srgb,var(--ink) 9%,transparent)}
.rules-sheet>.rte{min-height:58vh;margin:0;padding:40px clamp(20px,6vw,64px) 48px;font-size:16px;line-height:1.7;outline:none}
.rules-foot{display:flex;justify-content:flex-end;padding:8px 16px;border-top:1px solid var(--line);font:500 12px 'SF Roboto Mono',Consolas,monospace;color:var(--muted)}
```

The text people write keeps its own fonts: exclude it from the Barlow title rule.

---

## Settings Sheet

What goes on the canvas of a **Double Rail** in App Settings (it replaced the cards and Choice Tiles there). Sleek and quiet: a page head, then
**groups**, each a small heading in spaced capitals and one **sheet** (a panel with thin lines between its rows). Every setting is one **slim
two-half row**: on the left the name in bold and one short line under it, on the right the control. Longer explanations are cut to one line with a
small **More** behind the short line. Dependent settings sit indented and lighter under the setting they depend on (`ss-sub`) and fade when it is off
(`ss-off`). Words that are not a setting are a quiet line between groups (`ss-note`). Whatever is a picture of something (a pad preview, the sensors
of a track, the theme palette, a QR code) stays as it is drawn.

**The control kit**, every control 30px high, nothing else:

| Kit part | Is | Made from |
| --- | --- | --- |
| Switch | 34×20 pill, the accent when on | a checkbox |
| Segmented choice | up to five words in a sunken strip, the chosen one lifted | a list with ≤ 5 short options (the list stays, hidden) |
| List | a 190–320px drop-down | a longer list |
| Stepper | − number + with the unit beside it, Roboto Mono | a number field or a slider (**no sliders**) |
| Text field | 280px | a text field |
| File row | the file button, then the file name or a thumbnail | a file field |
| Path | the path in Roboto Mono with Copy | a path |
| Status pill | a small pill, green when fine, amber when it needs you | a status |

Pictures are framed without sliders: **drag** the picture, or click it and use the **arrow keys** (1%, Shift 10%), **double-click** centres it,
and a "Position" sub-row has two steppers and **Centre** for exact numbers.

Code: `renderer/settingssheet.js` (`SettingsSheet`). `SettingsSheet.convert(box)` turns a page's own folder markup into sheets in the real page only
(the controls are moved, never rebuilt, so their ids and handlers stay); `SettingsRail` calls it for each section it shows, and again when a page
draws itself again (`SettingsSheet.fresh`). General is built by hand in `generalpage.js` with `SettingsSheet.row`, `kit`, `segmented` and `stepper`.

```css
.ss-gh{margin:22px 2px 8px;font:600 10.5px "Segoe UI",system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.ss-sheet{margin:0 0 18px;border:1px solid var(--ss-line);border-radius:10px;background:var(--panel);overflow:hidden}
.ss-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px 20px;min-height:52px;padding:10px 16px;border-top:1px solid var(--ss-line)}
.ss-t>b{font-size:13.5px;font-weight:600}  .ss-t>.ss-desc{font-size:12.5px;color:var(--muted)}
.ss-t>.ss-hint{-webkit-line-clamp:1}  .ss-t>.ss-hint.open{-webkit-line-clamp:unset}
.ss-row.ss-sub{padding-left:38px;background:color-mix(in srgb,var(--bg) 22%,var(--panel))}
.ss-row.ss-off>*{opacity:.45}
input.ss-switch{appearance:none;width:34px;height:20px;border-radius:10px;background:var(--line)}  input.ss-switch:checked{background:var(--accent-fill,var(--accent))}
.ss-seg{display:inline-flex;gap:2px;padding:2px;border:1px solid var(--line);border-radius:8px;background:var(--bg)}
.ss-seg>button.on{background:color-mix(in srgb,var(--ink) 13%,var(--panel));color:var(--ink);font-weight:600}
.ss-step{display:inline-flex;height:30px;border:1px solid var(--line);border-radius:7px;background:var(--bg)}
.ss-step>input{width:64px;text-align:center;font:500 13px 'SF Roboto Mono',Consolas,monospace}
```

## System Sheet

The editor of a race system, a race setup, a championship, a rotation or an Extras page (the frame of `railform.js`) set like a
[Settings Sheet](#settings-sheet). Everything is on **one page**: every section is open and stays open, one under the other, each with its
Barlow title and its question as one quiet line. The **rail is the table of contents**: a click scrolls to the section, and while the page
scrolls the rail shows where you are (`.rsri.sy-on`). A row of the rail has its short note and a small dot only where something is changed
(red) or missing (amber). The page opens with a **[Page Note](#page-note)**: the tile, what the thing is (`SETUP_NOTES`), what it does with
the settings as they are now (the live sentence, `#rssay`), and where you use it. On a Race Setup page that already has its own Page Note
above the editor, the note in the editor only says what the settings do now.

Every field is a slim two-half row in a sheet (`.fgrid.sy-sheet > .field.sy-row`): the name and one line left, the control right. The app's
own controls are restyled into the kit: its segmented buttons (`.fu-seg`) as the segmented choice, its switches (`.fu-sw`) as the 34×20 switch,
a number with its unit as the stepper. A label written as `Name · short line` shows the short line under the name. Tables, cards and pictures
(the tyre table, the weather curve, choice cards) keep their own look inside the sheet at full width (`.sy-stack`).

Regrouped: **Tyre Wear** has six sections instead of nine: Wear (Counting, Tyres), Worn tyres, Pit stops and sets (Tyre change, Sets,
Mandatory stops), Warnings, and under "Only if you need it" Temperature and Weather.

Also regrouped and reworded: **Fuel** (Tank and pit, Empty tank, and Pace reference under "Only if you need it"), **Penalty** (Points and what
they cost, Named penalties, Disqualification), **Damage** (The repair stop, Damage levels with the penalty points for a late or early stop, Incidents,
Car failures), **Weather** (The rain with how it is counted, Tyres, Hindering the cars, Track conditions), **Push & Save** (What it changes, Push and
save, How much, Which laps count).

**Clear groups:** a sheet, the Page Note and every box of information sit a little darker than the window (`--sy-box`), so each group stands
out. Loose pieces are tidied too: fields straight in a section become a sheet, a checkbox anywhere becomes the switch, a slider beside a number
box gives way to the number stepper, a choice of buttons with a name and a line each becomes choice cards (`[class$="-choices"]`).

**A window over the page:** an editor that opens from a list on a Race Setup page (Virtual Rival, Multi-Class, Resource, Championship, Rotation)
opens as a window over the page (`.sy-pop` and a `.sy-backdrop`), like the Database systems; Back or Escape closes it. Balance of Power and Time
Tokens are the page itself: the page shows a card with what is set now (one row per section, `.sy-launch`), and **Open settings** (or
a row) opens the editor as the same window; **Done** or Escape closes it. Words that sit straight inside a sheet get the padding and line of a row.

**More (2.4.0):** a long explanation in an editor (150 characters or more) shows two lines and a **More** (`.sy-clamp`, `.sy-more`).
**Safety Car** has four sections: Target pace, Penalty points, Pit work and Random flags. **Form labels:** a field can have a shorter label for the form
only (`formLabel` in schema.js, `Name · one short line`, read by `ffl()` in database/basics.js); lists, cards and columns keep `label`.
**Number tiles** (Resource tyre sets) are rows in two columns with the colour as a dot and the stepper (`.sy-tilelist`); **tables** of settings
(Damage levels, tyre and weather tables, sets) have the 30px controls and quiet column heads.

Code: `renderer/systemsheet.js` (`SystemSheet`). It changes the real page only, after the frame is drawn (a watcher on the page finds every
new `.rsform`): ids, `data-key` and handlers stay, so the forms' code and the tests that read their markup are unchanged.

```css
html .rsform.sy details.rssec{margin:0 0 30px;padding:0;border:0;background:none}
html .rsform.sy details.rssec+details.rssec{padding-top:26px;border-top:1px solid var(--ss-line,var(--line))}
html .rsform.sy details.rssec>summary strong{display:block;font:italic 700 22px/1.05 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase}
html .rsform.sy .fgrid.sy-sheet{display:block;border:1px solid var(--ss-line,var(--line));border-radius:10px;background:var(--panel);overflow:hidden}
html .rsform.sy .fgrid.sy-sheet>.field{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px 20px;min-height:52px;padding:10px 16px;border-top:1px solid var(--ss-line,var(--line))}
html .rsform.sy .rsri.sy-on{background:color-mix(in srgb,var(--ink) 10%,var(--panel))}
html .rsform.sy .rsdot.ok{background:var(--accent-text,var(--accent))}  html .rsform.sy .rsdot.off{visibility:hidden}
```

## Help Reader

The Help page set as a calm document: one column of about 70 characters (max 700px), the search beside a small page title, a trail in spaced
capitals, one Barlow title (32px), the plain-words summary as the lead (16px, a thin accent line on its left, no box; the short note that repeats it is
left out), body text 14.5px with 1.7 line height and air between list items, group headings in spaced capitals, and related guides as quiet pill chips
under a thin line. A title focused by the app shows no outline; keyboard focus still does.

```css
html #view .help-hub .help-reader{padding:26px 40px 80px;max-width:780px}
html #view .help-hub .help-article>h3{margin:0 0 16px;font-size:32px;line-height:1.05}
html #view .help-hub .help-reader .help-plain{padding:2px 0 2px 16px;border:0;border-left:2px solid var(--accent);background:none}
html #view .help-hub .help-article-body{font-size:14.5px;line-height:1.7}
html #view .help-hub .help-related .btn{min-height:30px;padding:0 14px;border:1px solid var(--line);border-radius:999px;background:transparent}
```

## Grid Slot

A lane of **Start a race** on Home, the same at every width. The lane number and the driver's name (Barlow) on the first line, the car under
it, **Browse cars** under that; the driver's picture as a portrait on the right that fills the card from top to bottom and fades into it
(`--gs-pic`: 132px, 180px when the lanes are wide, 104px when narrow or with four lanes or more); the ready tick in the top corner; a faint
tint of the lane colour behind the portrait. **Start a race** goes to its stacked layout (choices on top, the lanes in a full-width row, Start
race under them) when a lane would get less than about 340px: below 1400px with 2 lanes, 1650px with 3, 1950px with 4; 5 or more always.

**Up to 8 lanes in rows:** `laneCols` (landing.js) gives the most lanes on a row: up to 4 lanes all on one row, 5 or 6 in rows of 3, 7 or 8 in rows of
4. The card narrows that by its own width (container `hm-start`): rows of 4 become 3 below 1440px (8 lanes: 3 + 3 + 2) or 2 (4 lanes: 2 + 2), rows of 3 or 4
become 2 below 1080px, and 1 below 720px. A last row that is not full shares its whole width (`renderer/gridslot.js`: the lanes sit on 12 small columns,
a lane spans 12 / lanes in its row), so there is never an empty place.

```css
html #hmc-start .hs-lanes[data-cols] .lane.lane.lane{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-areas:"n f" ". m" "w w";min-height:116px;padding:16px 18px 14px;overflow:hidden}
html #hmc-start .hs-lanes[data-cols] .lane.lane.lane>.hs-avatar{display:block;position:absolute;top:0;right:0;bottom:0;width:var(--gs-pic,132px);mask-image:linear-gradient(90deg,transparent 0,#000 38%)}
html #hmc-start .hs-lanes[data-cols] .lane.lane.lane>.hs-tick{position:absolute;top:12px;right:12px}
```

## Solo Bar

**Solo** (2.5.2, one driver and one car on any lane). On the race page, under the title line: a bar with a 4px left border in the colour of the lane the
car is on, the lane number in a small square of that colour, *On lane 2* (Barlow), the driver and car (muted), **Switch lane** with its key (Tab) and,
for three seconds after a switch, *Now on lane 2* in the lane colour. On Home the solo card has **Starts on** with a small button per lane (the chosen
one filled with its lane colour). In the Layout Editor the lane buttons get a wider **Followed** button after 1–8.

```css
.solo-bar{--c:var(--accent);display:flex;align-items:center;gap:12px;padding:8px 12px;border:1px solid var(--line);border-left:4px solid var(--c);border-radius:10px;background:color-mix(in srgb,var(--c) 8%,var(--panel))}
.solo-bar .solo-lane>i{display:grid;place-items:center;width:26px;height:26px;border-radius:6px;background:var(--c);color:#fff}
#hmc-start .hs-solostart>.btn.on{background:var(--c);border-color:var(--c);color:#fff}
```

## Audience Home

**The second screen before a race** (2.5.0): the race computer's Home page drawn read-only into the Live Race window (`renderHome({ into })`,
class `.hm-display`). The Broadcast Hero, the start bar and the Home Cards stay as they are; everything that is only for the race computer is
hidden (Customize, the pickers' chevrons, Browse cars, the ready ticks, the notes, Add participant, the heat plan, the championship buttons), and the
selects read as plain text. The bar says *Next race*; where Start race was, a **Starting soon** panel: the accent outline, a pulsing accent dot
(still with reduced motion) and *2 drivers on the grid* under it. The Live Race header is hidden until the mouse moves (the clean mode of Race
timing) and holds *Live Race pages* and *Full screen*.

```css
.hm-display select{pointer-events:none;appearance:none;background:none!important;border-color:transparent!important}
.hm-wait>b{display:flex;align-items:center;justify-content:center;gap:10px;padding:14px 22px;border:2px solid var(--accent);border-radius:12px;background:color-mix(in srgb,var(--accent) 12%,transparent);font:italic 700 26px/1 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase}
.hm-wait>b>i{width:11px;height:11px;border-radius:50%;background:var(--accent);animation:hm-wait 1.6s ease-in-out infinite}
```

## Lane Cars

**Swap Seats** (2.5.0, a heat race where the cars stay on their lane): **Start a race** gets a row of its own, *Lane cars*, between its head and the
participants. Each lane is a [Grid Slot](#grid-slot) with the lane number, the car as the big Barlow line (the car picker) and *LANE CAR* in small
capitals under it, and the ready tick; no portrait. The bar is always in its stacked layout then (head and Start on top, Lane cars, Participants).
The participants have no car picker and say *4 heats · all 4 cars*. Between heats the lane tiles of the break show the car of the lane under the driver,
and the Next Up pills of the race page show the car, the driver who gets in (Barlow) and *after* the driver before.

```css
#hmc-start.seats{grid-template-columns:minmax(0,1fr) minmax(190px,max-content);grid-template-areas:"head go" "csub csub" "cars cars" "sub sub" "lanes lanes"}
#hmc-start.seats>.hs-lanes.hs-cars{grid-area:cars;border-top:0}
#hmc-start .hs-cars .hs-seat{text-transform:uppercase;letter-spacing:.12em;font-size:10.5px}
html .hn-lane.seat{border-radius:10px;padding:4px 12px 4px 4px}
html .hn-seat>b{font:italic 700 17px/1.1 "Barlow Condensed","Segoe UI",sans-serif;text-transform:uppercase}
```


## Safety Nets

**Race night safety nets** (2.5.2, from the audit). Small additions that tell the Race Director what is safe and give a way out.

- **Stop in a heat race**: a [Flag Dialog](#flag-dialog) with [Choice Rows](#choice-rows) (`Dialog.choose`): *End this heat* (picked first) and
  *End the event*, each a whole-row button with a bold line and a muted note; the red answer button takes the name of the row that is picked. The
  phone's Race Director asks the same.
- **Retire car**: a quiet **⋯** button at the right of a lane card's head opens a small menu (*Retire car (DNF)*, in the accent, with *Out of the race
  with its 14 laps* under it). A retired car's card shows a red-outlined **DNF · lap 11** chip and **Undo**; its buttons are dimmed. On a phone the lane
  card's action row gets **Retire** and **Undo DNF**.
- **Recovery pill** in the [Race Control](#race-control) bar, after the timing pill: a pill button *Saved 3 s ago* with a green light, amber when a save
  is more than 30 s late, red with a tinted fill when it failed (*Recovery save failed · 3 tries*). A click explains, and offers *Save results to a file…*.
- **Reconnect**: a red primary button in the bar while the race has lost its Trackmate or Arduino Nano (*Connecting…* while it tries).
- **Save results to a file…**: next to *Retry saving results* when the results could not be saved.
- **Live / Reconnecting** on the Live Race pages: a pill at the right of the header (*Live*, green light; *Reconnecting · 12 s old*, amber). On the
  second screen only the amber one shows, small in the bottom right corner. A command button shows an amber progress line while it is sent and a green
  outline for 1.5 s when the race took it; when it did not, a red-outlined message at the bottom says why (*Not done: that heat had already ended*).

```css
html dialog.appdlg .appdlg-choice{border:1px solid var(--line);border-radius:10px;padding:11px 14px;background:color-mix(in srgb,var(--ink) 4%,var(--panel))}
html dialog.appdlg .appdlg-choice.on{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 12%,var(--panel))}
.trk-dnf{border:1px solid var(--accent);background:color-mix(in srgb,var(--accent) 16%,var(--panel));border-radius:6px;padding:1px 8px;font-size:12px;font-weight:700}
html .rc-bar .rc-cp.warn{border-color:#f2b33d;color:#f2b33d}
html .rc-bar .rc-cp.bad{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 14%,transparent)}
.lv-link.warn{border-color:#f2b33d;color:#f2b33d;background:color-mix(in srgb,#f2b33d 12%,transparent)}
.lv-ack{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);border:1px solid var(--accent);border-radius:10px;background:color-mix(in srgb,var(--accent) 18%,var(--panel))}
```
## Home Cards

The cards under Start a race on Home (`renderer/homecards.js`). One frame for all (the Barlow title in the header, a quiet tag on the right, an
optional foot line `.hm-foot`), but **every card has an idea of its own**, like a small broadcast graphic. Drivers on the grid carry the colour of
their lane (`d.laneOf`, `.hm-lane`, `.hm-stripe`); purple is the fastest, gold, silver and bronze are the podium. A box inside a card is `--hc-box`.

| Card | Idea |
| --- | --- |
| Last race | **Result board**: the winner as a gold lower third, the others as rows with their place, the fastest lap as a purple pill |
| At a glance | **Odometer**: rolling digits for races and laps, and a bar of races per week for twelve weeks (`glanceWeeks`) |
| Recent races | **Race log**: a timeline, a stop per race in the colour of its kind, the kind as a chip |
| Fastest laps this week | **Timing tower**: position, the lane colour, the time and the gap, the fastest in purple |
| Records on all tracks | **Wall of tiles**, the track of the race setup with a red edge |
| Top drivers | **Hall of fame**: the leader as a gold banner with the wins, the others as bars |
| Rules of this race | **Race brief**: a tile per rule in its own colour; a system that is off fades |
| Shortcuts | **Launch pad**: tiles with a picture, the first one twice as wide |
| Weather | **The sky**: the card takes the colour of the weather, the air temperature big; the sky is dark in every theme, so its words are light (`--ink:#f3f6fb`), and on the light themes it stays a sky to the bottom instead of fading into the white card |
| Tyres available | **Sidewalls** with the sets as small blocks |
| Notes | **Race control board**: more lines become numbered points, a strip of tape on top |
| Car mileage | **Odometers**: the value in mono, a thin bar |
| Service due | **Pit wall**: a gauge per car, red past its interval |

**New cards (2.4.0):** **Lane balance** (the best lap of every lane as a bar in its colour), **Grid form** (the places of the last races as squares in
podium colours; up to four drivers the last ten with a line about their form, more drivers the last five, tighter), **Head to head** (two drivers: a
face-off with the score; more: **Rivalry**, a table of wins), **Championship** (the standings with the gap, the rounds as a strip, the next round),
**Heat standings** (the last heat-based race), **Countdown** (to an event you type in Customize), **Milestones** (the next round numbers of the
drivers and cars on the grid, gold when it is the next race). The figures are in `homestats.js` (`laneBalance`, `gridForm`, `headToHead`,
`heatStandings`, `milestones`, `racesPerWeek`), worked out in the main process too (`dashboard-read.js`, `sqlite-home.js`, and from this computer's
own sessions when a shared library is used).

```css
html .hm-grid .hm-last .hm-resw{display:grid;grid-template-columns:auto minmax(0,1fr) auto;background:linear-gradient(100deg,color-mix(in srgb,var(--hc-gold) 22%,var(--panel)) 0,var(--panel) 75%)}
html .hm-grid .hm-tower li{grid-template-columns:22px 4px minmax(0,1fr) auto 62px;min-height:34px}
html .hm-grid .hm-odo i{width:20px;height:30px;border-radius:4px;background:#0f1216;font:600 18px 'SF Roboto Mono',Consolas,monospace}
html .hm-grid .hm-brief{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}
html .hm-grid .hm-lbbar i{background:color-mix(in srgb,var(--c) 75%,var(--panel))}
```

## Pit Wall

The main menu (`renderer/mainbar.js`) as one slim bar that **never wraps**. The tabs that app.js draws keep their names and order and sit in three
groups on a dark track (Home · Database, Race Setup · Customization, App Settings, Racing Rules); the open one is lifted with its picture in the accent.
On the right: **status lights** (the timing hardware, the shared library, the network; hover for the words), **Find** (Ctrl K) and **Live Race** as
an ON AIR button (red and pulsing while a race runs). Narrower windows lose first the words of the lights, then the word Find and the app name;
below 1080px each tab shows its **name small under its picture**, so the names never go. The bar also **measures itself**: when it does not fit
(for instance with the Race tab of a kept race, or a big Interface size) it takes the same steps one by one until it does (`MainBar.fit`, classes
`mb-t1` … `mb-t7`: the last two make everything tighter, and only as a last resort show the pictures alone with the names as tooltips).

While a race runs and another page is shown, a **race strip** under the bar says the race, the lap, the clock and the leader, with **Back to the race**
(`live.strip`, filled in race.js). **Find** searches the pages, the settings (`SettingsIndex`), the drivers, cars, tracks and race setups, and a few
things to do (open the Live Race, test the sensors, start the race); Enter opens it, a driver or car opens its form.

```css
html body.app-shell>header{flex-wrap:nowrap;min-height:60px;padding:0 18px}
html body.app-shell>header>#tabs .mb-grp{display:flex;gap:2px;height:38px;padding:3px;border-radius:10px;background:rgba(0,0,0,.22)}
html body.app-shell>header>#tabs .mb-grp>.tab[aria-selected="true"]{background:color-mix(in srgb,var(--ink) 12%,var(--panel));color:var(--ink)}
.mb-strip{display:flex;align-items:center;gap:18px;height:40px;background:linear-gradient(90deg,color-mix(in srgb,var(--accent) 26%,var(--bg)),var(--bg) 60%)}
```

## Rotation Board

The rotation editor (`renderer/rotationui.js`, `rotation.js` fairness; styles under `.ro-opt`, `.ro-fair*`, `.ro-mismatch`).

- **Size**: *Lanes · From the track you race on* as option tiles (`.ro-opt`: the name, the lanes in Roboto Mono, a bar of lane colours), the chosen one with
  the accent ring, and *Another number…* for the number box of before; *Participants · From an entry list, or a number*: a tile per race setup entry list
  (*Check race entry list · 3 drivers*) and *Pick drivers…* (a window with a tick per driver, in the order ticked).
- **How often** opens with *Lane fairness* and a pill (*2 not even* in amber, *Even* in green); the table has a lane-colour underline per lane, a lane never
  raced in amber and one raced too often in red; under it the words (*Anna races lane 1 4 times and never lanes 2, 3 and 4*) and *Even out the lanes*.
- **The card**: an amber note when a race setup that uses the rotation races on a track with fewer lanes.

```css
html .ro-opt.on{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 22%,transparent)}
html .ro-lanebar i{width:22px;height:6px;border-radius:3px;background:var(--c)}
html .rohow td.num.ro-zero{color:#f2b705}
html .rohow td.num.ro-over{color:#ff8a8d}
```

## Track Sheet

The track editor (`renderer/database/sheets.js` over the rail form of `database.js` and `railform.js`; `schema.js` tracks `rail`; styles under `.ts-`). It keeps the
frame of a Tech Sheet (header, rail, In plain words, sections, foot) but **not** the System Sheet rows (`systemsheet.js` skips `.ts-sheet`), like the car's
Build Sheet. Every control writes the field it covers, which stays in the form hidden (`.ts-hidden`), so nothing stored changes.

- **The header**: the track drawn as rings in the lane colours (the outside lane the biggest, the line dashed) in a 150 × 82 tile (`.ts-tile`), pills
  (*4 lanes · 1:32 · 22.62 m – 24.50 m · 3 sectors*), *Ready to race* or amber *Length not set*.
- **The rail**: The track · Lane lengths · Sectors · Lap timing, then *Only if you need it* · Picture and notes; Used by (the race setups that race on it) and
  **Raced on** (`.ts-rec`: races, the record and who holds it) under it.
- **Lanes as tiles** (`.ts-lanes`): 1 to 8, the ones in use tinted in their lane colour with a stripe. The lane length modifier and the outside lane as
  Gear Selectors (`.bs-gearsel`).
- **Every lane** (`.ts-strip`, `.ts-ln`): a row per lane with a 4 px lane-colour edge, *L1* in Barlow italic, the length in Roboto Mono with where it comes from
  (*worked out*, *the track length*, *measured*) or a box per lane when Measured, a bar in the lane colour, the difference to the longest lane; a sentence
  under it (`.ts-say`: *Lane 1 is 1.88 m shorter than lane 4: over a 20-lap race…*).
- **Sectors**: − and + (`.ts-step`), a bar in sector colours (`.ts-secbar`) and a name box per sector (`.ts-sec`).
- **The foot**: a note (*48 races recorded on this track*), **More** (Track design…, Duplicate track, Delete track…), Cancel, Save track.

```css
html .ts-ln{grid-template-columns:34px 140px minmax(0,1fr) 96px;border-left:4px solid var(--c);border-radius:10px}
html .ts-lanes button.on{border-color:color-mix(in srgb,var(--c) 70%,var(--line));background:color-mix(in srgb,var(--c) 16%,var(--panel))}
html .ts-bar i{background:var(--c)}
```

## Driver Sheet

The driver editor and the question when a driver is deleted (`sheets.js`, `database/manager.js` gxDelete; styles `.ts-record`, `.ts-tiles`, `.ts-cs`,
`.ts-tower`, `.ts-deldlg`).

- **The header**: the avatar or the lane helmet, pills (callsign, country, *GT3 by default*), *Racing*, *Virtual rival* or *Retired*.
- **On the record** (`.ts-record`): four Build Sheet tiles from the saved results: Races (*since Nov 2026*), Wins (*59% of the races*), Best lap in purple with
  its track, Laps (*2 track records*). The same in short under the rail (*In the results*).
- **The callsign** as three letter boxes (`.ts-cs`, Roboto Mono 18 px) with how it shows on the timing tower (`.ts-tower`: a colour stripe, the name in
  Barlow italic, the callsign). *Still racing?* and *Driver type* as Gear Selectors.
- **More**: Merge into another driver…, Retire driver (or Back to racing), Delete driver….
- **Delete Anna?** (`.ts-deldlg`): three red-tinted tiles of what goes (Races, Laps, Track records), *Usually one of these is what you want:* **Retire
  instead** (green outline, focused) and **Merge into another driver…**, *To delete anyway, type the name*; Keep and a red Delete that unlocks with the name.

## Team Sheet

The team editor (`sheets.js`; styles `.ts-teams .memlist`): the team picture or the team icon in the header, *2 drivers* and the class as pills, *Ready to
race* or *No drivers yet*; **On the record** as for a driver; the drivers of the team as numbered chips (the turn order) with ↑ ↓ and Remove in them.

The race setup's **Distance of every lane** and **swap distances** are boxes too (`.ts-boxes`, `.ts-box`: a box per lane with its lane colour, or a box per
swap with + and −), instead of a list typed with commas.

## Backup Vault

App Settings › Import and Export (`renderer/transferui.js`; `auto-backup.js` list and kinds, `backup-index.js`, `transfer.js` matches and plan, `main.js`
backups:*; styles under `.bv-` and `.tr-`). Three sections: **Backups**, **Export**, **Import**. The sections are kept out of the Settings Sheet rows
(`.bv` in `generalpage.js`), like the Pit Lane.

- **The status card** (`.bv-hero`): a shield tile, a Roboto Mono kicker (*Backups · safe*, *· late*, *· the last one failed*), the headline in Barlow
  italic caps (*Backed up today, 21:04*), a line (*Every week by itself, the newest 5 kept. The next one is due on …*), chips (backups, size in all, an
  amber *On the same drive as your data* warning), and on the right a note box, **Back up now** and **Save a backup to…**. Green, amber, red or grey by tone.
- **Your backups** (`.bv-list`): newest first, the date in Roboto Mono with *Latest*, the note or how long ago under it, the kind as a dotted pill
  (*Automatic* green, *By hand* blue, *For safety* amber), what it holds (*35 drivers · 9 tracks · 318 races*), the size, **Show** and **Restore…**.
- **The restore question** (`.bv-dlg`): the backup next to now in a table (a number that differs in the accent text colour), *What is lost* in an amber
  box, the note that a *Before a restore* backup is made first; *Keep what I have* has the focus.
- **Schedule** (`.bv-sched`): On, how often as a Gear Selector, keep the newest, the folder; **For large collections** holds the native backup.
- **Export** (`.tr-ex`): a search, the kinds as chips with counts and *N ticked* (`.tr-k`), a row per item with what it uses in Roboto Mono; **Your file**
  (`.tr-file`): the name in Barlow (*Check race + 1*), the counts, *+ the tracks they use* (each folds open to untick), the file name, Export.
- **Import** (`.tr-im`): the file card, *What is in it* with a row per item: a dot (*New* green, *Already here: Club Oval* amber) and Add a copy / Replace
  mine / Skip (one for all on top), the sum (*Adds 1 · replaces 1 · skips 10*), *A backup is made first*.

```css
html .bv-hero{grid-template-columns:auto minmax(0,1fr) auto;border:1px solid color-mix(in srgb,var(--c) 40%,var(--line));background:linear-gradient(110deg,color-mix(in srgb,var(--c) 10%,var(--panel)),var(--panel) 60%)}
html .bv-kind i{width:7px;height:7px;border-radius:50%;background:var(--c)}
html .tr-k.on{border-color:var(--accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 22%,transparent)}
```

## Settings Hub

App Settings grouped by task (`renderer/app.js` SETTINGS_TABS, SETTINGS_GROUPS, settingsRoute; `renderer/settingsoverview.js`; styles under `.so-`).

- **The side list**: *Overview* first, then the groups as small caps labels: **Look and feel** (Display and units · App Theme · Home and club),
  **Race night** (Timing Hardware · Race Director · Share the race · Calculations), **Your data** (Backups and storage · Paddock · Content Packs ·
  Plugins), **This computer** (Performance · Updates and help), Help.
- **The Overview** (`.so`): *App Settings* in Barlow italic caps and one line; a band of pills (`.so-pill`, a coloured dot: *Ready for race night*
  green or *Not ready* amber, *N things to look at* amber with what); then a group per task (`.so-grp`: the title in Barlow, the note muted) with a
  tile per page (`.so-t`: a 40 px icon tile, the name, the state in Roboto Mono, a green dot when set, an amber dot and an amber note when it asks for
  a look: *No timing hardware chosen*, *The backups are on the same drive*). A tile opens its page.
- **What moved**: General's topics are pages of their own (Display and units holds Look and size, Units and Picture quality); Database storage is a
  section of Backups and storage, drawn as it was in General; the Race Director password and Pair a phone are **Phones and tablets** on the Race Director
  page; Share the race keeps sharing, port and devices; Paddock and Content Packs are pages. An old link, search word or Help path opens the new place.

```css
html .so-tiles{grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}
html .so-t{border:1px solid var(--line);border-radius:14px;background:var(--panel)}
html .so-dot.warn{background:#f2b705}
```

## Quiet Pages

The look changes of the design pass checked again (`renderer/helpdesk.js` foldNotes; `frame.js` fitTitle and fit; `database/manager.js` the Ready pill;
`editor.js` the legend; `pluginsui.js` the empty card; `generalpage.js` the topics and `all` sections; styles `.sn-fold`, `.sn-toggle`, `.rsready`,
`.sslegend`, `.plugin-empty`).

- **A page note folds** (`.sn.sn-fold`): the icon tile shrinks to 30 px, the first line of the note in 13.5 px, the rest and the *where you use it* line
  hidden; *More ▾* on the right in the accent opens it (*Less ▴*), and it stays open for that note while the app runs. Every page note does it (Race
  Setup, Customization, the settings pages, the system editors).
- **A setting's explanation** shows two lines before *More* (it was one).
- **One red button per page**: Parallel Port's *Connect* and *Save settings* are plain buttons (its *Connect & use* stays red); *Export to PDF* on the
  standings is plain; the Widget Builder's *Add to a layout…* is plain; *Delete* on a card is muted text that turns red under the pointer.
- **Dots with words**: a race setup card says **Ready** in a green pill with a light (**Not ready** grey), the reason as a tooltip; the Race Setup list
  ends its groups with *● used by a race setup*.
- **A value under its title**: a widget with a title keeps the title's height free (Frame.fitTitle and Frame.fit); the value is fitted in the rest.
- **Plugins, empty**: the dashed empty card (as Results): a bolt tile, *NO PLUGINS YET*, what a plugin is, **Install a plugin…**.
- **Short topics on one page**: Display and units shows Look and size, Units and Picture quality one under the other; Share the race shows the switch
  and the addresses with their QR codes together. The side list jumps to a part.

```css
html .sn.sn-fold:not(.sn-open)>:is(.sn-more,.sn-use){display:none}
.rsready{padding:2px 8px;border-radius:999px;background:color-mix(in srgb,#3ecf8e 14%,transparent);color:#3ecf8e;font-size:11.5px;font-weight:600}
html :is(.rsactions,.lactions,.gfoot,.wk-foot) .btn.danger:not(:hover):not(:focus-visible){color:var(--muted)}
```

## Empty Card

What a list page shows while it has nothing in it (2026-12 design review; `renderer/emptycard.js`, styles `.ec`). It replaces the grey line
*No … yet. Use the button above to add one.* and the dashed boxes, so empty looks the same everywhere.

- **The card** (`.ec-card`): on the left the kind's icon on a soft tile in its Paint (`.ec-tile`, `--c` from the page's `ss-` class; Customization
  pages are neutral), *NO FUEL SYSTEM YET* in Barlow, one line of what to do with it, **what it adds** as two or three ticked lines (`.ec-adds`, the
  tick in the Paint), and the page's **one red button** (*＋ New fuel system*). The page's own New button above is hidden while the card shows; the
  card's button clicks it (`data-ec-proxy`), so every page keeps its own way of making one. List / Grid and the view settings wait until there is
  something to list.
- **On the race screen** (`.ec-r`, the race systems): a small picture in the side-list colour of how it shows in a race: bars per lane (fuel, tyres,
  the low one in the accent), a chip per lane (penalty, damage, safety car, push and save) or the forecast as a strip (weather); a grey line names the
  widgets that show it.
- **Ready-made starts** (`.ec-starts`, the seven race systems of the Database form): three dashed tiles with a name, what it does in one line and
  *Use and edit* in the accent. A tile opens the *New …* form filled in; nothing is saved before *Save*. Their values are fields the form has
  (tests/emptycard.test.ts checks it).
- Under 1100 px the picture goes under the words and the starts stack.

```css
.ec-card{display:grid;grid-template-columns:minmax(0,1fr) 340px;background:var(--panel);border:1px solid var(--line);border-radius:14px;overflow:hidden}
.ec-tile{display:grid;place-items:center;width:44px;height:44px;border-radius:11px;background:color-mix(in srgb,var(--c,var(--muted)) 16%,var(--panel));color:var(--c,var(--muted))}
.ec-r{display:grid;align-content:center;gap:14px;padding:24px 22px;border-left:1px solid var(--line);background:color-mix(in srgb,var(--bg) 55%,var(--panel))}
.ec-start{padding:14px 16px;border-radius:10px;border:1px dashed color-mix(in srgb,var(--ink) 22%,var(--line));background:var(--panel)}
```

## Car Make Logo

One logo for every car of a make (2026-12; `renderer/carmakers.js`, the `carmakers` list `{ name, logo }`; styles `.cm-row`, `.cm-logo`, `.cm-badge`,
`.mklogo`, `.mkname`). A make is found by its Car make name, whatever its capitals or spaces: the Mercedes logo, set on one Mercedes, shows on all of them.

- **In the car's form** (`.cm-row`, after Model, the width of the form): a 64 px tile with the logo on a soft surface (dashed *No logo* without one),
  *Mercedes logo* in 600, one muted line (*Shared by the 2 Mercedes cars. Changing it here changes it for all of them.*, or how to upload one), and
  **Change…** / **Remove**, or **Upload logo…**. A chosen logo waits for *Save* (*Saved when you save the car.*). Typing another make shows that make's logo.
- **The Car Make Logo widget** (Layout Editor › Slotcar, 90 × 90, no title): the logo of the car of the lane, whole or filling the widget; *Colour* As
  uploaded, Light or Dark (`.mk-light` / `.mk-dark`: the logo's shape in one colour, for a logo with a see-through background); without a logo the
  make's name in Barlow italic caps at 75 % (`.mkname`) or nothing.
- **In the Garage** (`.cm-badge`): the logo, 1.05 em high, before the car's name in the list and on the card.
- An SVG logo is kept as uploaded; any other picture is kept with its see-through background (a PNG stays a PNG).

```css
html .cm-row{display:flex;gap:14px;align-items:center;background:var(--field,var(--panel));border:1px solid var(--line);border-radius:10px;padding:10px 12px}
html .cm-badge{height:1.05em;width:auto;max-width:2.4em;object-fit:contain;vertical-align:-.14em;margin-right:.38em}
.mklogo.mk-light img{filter:brightness(0) invert(1)}.mklogo.mk-dark img{filter:brightness(0)}
```

## Sensor Bench

The Trackmate page's Live monitor and Track power (`renderer/tmmonitor.js` hit, call, html, rules, powerHtml; `hardwareui.js` tmMonDraw, tmMonLeds,
tmPowerDraw, tmPowerLoad; styles `.tmx`, `.tmx-lane`, `.tmx-led`, `.tmx-log`, `.tmx-state`, `.tmx-sw`, `.tmx-race`). The sheet converter leaves `.tmx` alone.

- **Live monitor**: *● Listening* in green and what it is for (*Nothing is saved; this is not a race*), **Clear**. A card per lane: a 4 px stripe of the
  lane colour on the left, a 34 px light (green with a glow while a car is over a sensor of that lane), *LANE 1* in Barlow italic caps, the passes and how
  long ago, and on the right the time between the last two passes in 26 px Roboto Mono, *last lap · best* with the best in purple. A pass is a run of
  letters from one sensor; passes closer than a second are one car.
- **Trackcall**: a dashed row with a small light, the presses, how long ago and the time since the press before.
- **What came in**: the last 12 lines in Roboto Mono on striped rows: the clock to the millisecond, *Lane 2* in its lane colour, the time since the pass
  before (*· best*); a sensor switched off by the lane count in amber (*is a cable on the wrong input?*).
- **Track power**: one row: a 56 px bolt tile, *THE TRACK NOW*, *POWER ON* in green or *POWER OFF* in red in Barlow italic caps (*Not switched yet* when
  the app has not switched it), when and the relay; an **Off | On** switch on the right (On green, Off red when chosen). Under it *IN A RACE THE APP
  SWITCHES IT · <the race setup on Home>*: the lights, lights out, Yellow, Red (or the Trackcall button when it switches the power), the interface lost,
  each ON / OFF in Roboto Mono with where it is set. Then **Power relay** as a two-choice switch, and the safety line.
- **Debounce**: a hint under its row says what the number does.

```css
.tmx-lane{grid-template-columns:44px minmax(0,1fr) auto;border-left:4px solid var(--c);border-radius:12px}
.tmx-led.on{background:var(--tmx-green);border-color:var(--tmx-green);box-shadow:0 0 18px var(--tmx-green)}
.tmx-state h3{font:800 italic 34px/1 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase}
```

## Try It

The Layout Editor tried with a race (`renderer/layouttry.js` the bar, paintFrame, chip, cards, askDelete, remove; `layoutcheck.js` unknownWords,
problems, advice, usedBy, deletePlan; `widgetpreview.js` play and the 'play' scenario; `editor.js` the preview context, `lt-off`, `lt-bad`; styles
`.lt-bar`, `.lt-seg`, `.lt-warn`, `.lt-usedline`, `.lt-used`, `.lt-dellist`).

- **The Try it bar** (`.lt-bar`, above the canvas): at rest a green **Try it** button and a muted hint; playing, the bar takes a green tint and border:
  **❚❚ Pause** (an outlined green button), *SAMPLE RACE · 4 CARS* in Roboto Mono caps, the lap and clock in Roboto Mono bold (*LAP 12 · 02:41*),
  the moments as a segmented control (Lights, Racing, Yellow, Red, Pit stop, Finished; the chosen one tinted in the accent), *LANES* 2 4 6 8, 1× 4×,
  and a ghost **Stop**. The race is the app's own engine; a frame repaints only the widgets that changed.
- **On the canvas**: a lane widget for a lane the sample race does not have is faded (`.lt-off`, 28%); a custom text with a word it does not know has a
  2 px amber dashed ring (`.lt-bad`).
- **The warning** (`.lt-warn`, under the side panel): an amber card, *⚠ 1 widget shows a word it does not know* in amber, the widget's name as a link that
  selects it, and the advice with the words in Roboto Mono chips (*{lapsleft} is a word of the whole race, not of a lane. On a lane use {lapstogo}*).
- **Who uses it**: on a card a line under the size (*Used by 2 race setups* and a pill per setup with its screen, or *Not used by a race setup yet* in
  italics); in the editor a pill beside *Saved* (*Used by 1 race setup ▾*) that drops a list of the setups, each opening its form.
- **Delete** (`.lt-del`): *Delete “QA layout”?*, the setups that use it as rows with *MAIN SCREEN* / *SECOND DISPLAY* in Roboto Mono caps, *They use
  instead* (the default layout or another layout), a safety backup first; the red button says what happens (*Delete and use “Club night TV”*).
- **Libraries**: the Customization side list says *Audio sets* and *Picture sets* under *Libraries* (they were Audio Settings and Image Settings).

```css
html .lt-bar.on{background:color-mix(in srgb,#2fb67c 7%,var(--panel));border-color:color-mix(in srgb,#2fb67c 35%,var(--line))}
html #canvas .lt-bad{outline:2px dashed #e0a800;outline-offset:2px}
html .lt-seg button.on{background:color-mix(in srgb,var(--accent) 18%,var(--panel))}
```

## Help Desk

Help where you are (`renderer/helpdesk.js` open, close, decorate, topicNow, recent, progress; `helpview.js` PAGE_LIST, topicOfPage, homeHtml, the drawer
mode, the pager, `marked`; `help.js` the Racing Rules article; styles `.hlp-q`, `.hlp-more`, `dialog.hlp-drawer`, `.help-home`, `.help-startcard`,
`.help-tiles`, `.help-pager`, `.help-count`, `.help-here`).

- **The "?" beside the page title** (`.hlp-q`): a small pill after the h2 of every page (not Home, not the Live Race) with a red **?** disc, *Help* and an
  **F1** keycap. Under a Page Note, *Read more in Help →* in the accent (`.hlp-more`).
- **The drawer** (`dialog.hlp-drawer`, 460 px on the right under the menu, the full width on a small window): *Search Help* on top with *Esc*; the
  article set small (the trail in Roboto Mono caps, the title in Barlow italic caps, *About this page* as a green pill when it is the page you are on,
  the plain words with an accent bar, the body at 13.5 px), its example, *Open <page> ↗* (not for the page you are on), related guides as chips,
  Before / Next; the foot says *F1 help for this page* and has *Open in Help ↗*. Over a form it opens in the top layer and offers no page buttons.
- **F1**: the article of the page, or of the dialog that is open; F1 again closes it.
- **The Help home** (`.help-home`): *Start here · 3 of 4 done* in Roboto Mono caps, *Your first race, step by step* in Barlow italic caps, a 4 px green
  progress bar, four step cards (*✓ Done* in green, *Next* ringed in the accent) that open their page; *You read lately* as chips; *Browse by task ·
  123 articles*: a tile per group with its icon in a tinted square of its colour, the title, the count in Roboto Mono, what is in it.
- **The side list**: *Help home* and *Start here*, a count beside every group (`.help-count`); in a group the article of a page comes first.
- **Search**: the words marked in the title and the snippet (`mark`, an accent tint); the settings that match under *Settings* with *Go to setting →*.
- **Before / Next** (`.help-pager`): two cards at the end of an article, the kind in Roboto Mono caps.

```css
html #view h2 .hlp-q b{display:grid;place-items:center;width:17px;height:17px;border-radius:50%;background:var(--accent);color:var(--on-accent,#fff)}
dialog.hlp-drawer{position:fixed;inset:61px 0 0 auto;width:min(460px,100vw);border-left:1px solid var(--line);box-shadow:-30px 0 60px rgba(0,0,0,.45)}
html .help-startcard .help-steps li.next button{border-color:var(--accent)}
```

## Find Everything

Find (Ctrl K) (`renderer/findindex.js` build, score, search, actionsOf, remember; `mainbar.js` Find; styles `.mb-fpanel.fd`, `.fd-chips`, `.fd-body`,
`.fd-pv`, `.fd-acts`, `.fd-foot`). The panel is 980 px wide; under 860 px the preview is left out.

- **What it finds**: drivers, slotcars, tracks, teams, past races (the setup name, date, track, winner and drivers), race setups, championships, the race
  systems, layouts, leaderboard rows, charts, widgets, audio and picture sets, the settings, the Help topics, the pages, and the things to do.
- **How it ranks**: a whole word first, then the start of a word, then inside a word, then the letters in order (*clb*), then one letter wrong (*anan*).
  The best match leads, and what is linked to it follows (*Races on Club Oval*, *With Anna*, *Drivers of QA Racing*); then a group per kind.
- **Filter chips** (`.fd-chip`): pills with a count in Roboto Mono, the chosen one ringed in the accent; *Its races* puts *Races of Club Oval ×* there.
- **A row** (`.mb-fit`): the icon, the title with the typed letters in the accent (`mark`), a line of facts under it in Roboto Mono
  (*4 lanes · 22.6–24.5 m · best 5.000 Anna*), the kind on the right; the chosen row has an accent tint and a 3 px accent bar.
- **The preview** (`.fd-pv`): a picture box (the track's lanes, the driver's helmet, or the kind's icon in an accent tile), the kicker in Roboto Mono caps
  (*TRACK · RACED ON 48 TIMES*), the name in Barlow italic caps, figure tiles (best laps in purple, `--fd-purple`), the finishing order of a race, and the
  actions as buttons (`.fd-act`): the chosen one ringed in the accent with *Enter*, the others *Tab*.
- **Nothing typed**: *Recent* (the last eight things opened) and *Do* (Start the race, Test the sensors, the Live Race screen, Back up now with the time
  of the last backup, Add a driver, slotcar, track, team or race setup, Open Help, the setup guide). *>* shows only *Do*.
- **The foot** (`.fd-foot`): the keys (↑ ↓, Enter, Tab, >) as small Roboto Mono keycaps, a message (*Backed up.*), *Ctrl K anywhere*.

```css
.mb-fpanel.fd .mb-fit.sel{background:color-mix(in srgb,var(--accent) 12%,var(--panel));box-shadow:inset 3px 0 0 var(--accent)}
.fd-pv h3{margin:0;font:800 italic 26px/1.05 var(--fd-cond);text-transform:uppercase}
html .fd-act.on{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 10%,var(--panel))}
```

## Season Calendar

Championship dates and adjustments (`renderer/championship.js` dateOf, dateText, fillDates, calendar, addAdjustment; `champpoints.js` standings and
tableOf; `championshipui.js`; `report.js`; styles under `.chstrip`, `.chfill`, `.chrdate`, `.chadj`). The championship pink is `--ch-pk` (#e0559b).

- **The season strip** (`.chstrip`, above the rounds in the editor): *The season* in Barlow italic caps, the first and last date and how far the next
  round is (*round 6 is in 9 weeks*); a 3 px line, a dot per dated round (filled pink when driven, ringed with a soft halo when next), R1 · 5 Nov
  under it in Roboto Mono, a *Today* marker in the accent, the months under the line.
- **Fill the dates** (`.chfill`, a dashed box): from a date, every week, 2 weeks or month, *Fill N rounds without a date*; *Save the calendar (.ics)…*.
- **A round**: its date in Roboto Mono after *Round N* in the summary (`.chrdate`, *Thu 5 Nov*); a date picker in the round; a date typed before that
  can not be read says *Written before as "Sat 3 Oct": choose the date.* in amber text.
- **Adjustments**: an **Adj.** column before Points (red minus, green plus, the reasons on hover) with a legend; an **Adjustments** card under the
  table (`.chadj`: the points in Roboto Mono, the driver, the reason, the round and date, *Remove…*) with **Adjust points…**; the question has Take off /
  Give as a Gear Selector, the points, the reason, the round, and a live line (*Bjorn: 90 → 85 points, still 2nd*). The PDF lists them under the table.
- **Not raced yet**: the roster drivers with no points and no adjustment are folded under a ghost button (*▸ 30 drivers of the roster, not raced yet*).

```css
html .chstrip-dot.next i{box-shadow:0 0 0 5px color-mix(in srgb,var(--ch-pk) 25%,transparent)}
html .chtable td.neg{color:#e5484d;font-weight:700}
html .chadj li{grid-template-columns:70px minmax(110px,160px) minmax(0,1fr) auto auto}
```

## Finalize Review

The director's final check after a race or heat (`renderer/review.js` finishHtml, `race.js` rerunHeat, `raceover.js` checkedHtml/asideHtml, `stats.js`
checkedLines; styles `.rf-changes`, `.rf-mv`, `.rf-heatfoot`, `.hl-again`, `.ro-tag`, `.ro-checked`, `.ro-aside`, `.rr-checked`, `.rr-tag`). Amber is
`--rv-amber` (#f2b705) for borders and tints and `--rv-amber-text` (amber mixed with the ink) for words, so it reads in light and dark themes.

- **The head of a heat**: the eyebrow *DIRECTOR'S FINAL CHECK · HEAT 1 OF 2* (a final: *· FINAL A*), the title *Finalize heat 1*, a lead that says the races
  before it are already saved and, after Run again, *This is run 2 of it*. A single race keeps *Finalize race results*.
- **Your changes · N** (`.rf-changes`): an amber card above the drivers, *What finalizing saves differently* in Barlow, a row per change with its kind as a
  small Roboto Mono pill (*Lap*, *Time*, *Penalty*, *Result*, *Place*), the driver and the words, and the place before and after (`.rf-mv`: green when it went
  up, red when it went down, grey when it stayed). *Undo the last change* (ghost button) only when the last change has a way back.
- **The foot of a heat** (`.rf-heatfoot`): *Finalize heat 1* and *Heat 2 is next* on the left, *Run heat 1 again* and *Delete the whole race…* on the right.
  The phone's Race Director page has no Delete.
- **The break before a run again**: *Heat 1 run again* in the hero, *↻ Heat 1 runs again · nothing of it saved yet* in amber in the bar, the card of the run
  set aside (`.ro-aside`, a dashed amber box with the result struck through); the Heat Board says *Next up · run again* and tags the heat *Run again*.
- **Saved with the result**: the heat track and the Record Book's heat cards tag *Run twice* and *N changes* (`.ro-tag`, `.rr-tag`); under a heat result a
  *Result checked · N changes* box (`.ro-checked`); after Saved *· Result checked · 2 changes · 1 race run again*; in the Record Book a block
  *Changed before saving · director's final check* with *Corrected after saving* under it (`.rr-checked`, an amber left border); a line in the Race Report.

```css
html .rf-changes{border:1px solid color-mix(in srgb,var(--rv-amber) 45%,var(--line));border-radius:14px;background:color-mix(in srgb,var(--rv-amber) 6%,var(--panel))}
html .rf-mv.up{color:#2fae74}
html .rf-mv.dn{color:#e5484d}
html .ro-aside{border:1px dashed color-mix(in srgb,var(--rv-amber) 45%,var(--line));border-radius:12px}
html .rr-checked{border-left:3px solid var(--rv-amber);border-radius:0 10px 10px 0}
```

## Entry Classes

Home's lanes with a Multi-Class System (`renderer/landing.js`, `multiclass.js`; styles `.hs-cpick`, `.hs-classnote`, `.hs-classchip`). The class of every
entry is chosen in its lane for this race and kept with the race setup's entry list; the system's driver list (now *Defaults*) gives the start.

- **The class pick**: a button per class (`.hs-cpick`, Roboto Mono, 26 px), the chosen one outlined and tinted in the class colour; after it a small
  check (`.hs-classnote`): *✓ Car is GT3* in green, *Choose a class* in amber.
- **The counts**: chips beside the race chips (`.hs-classchip`, *GT3 · 2*), tinted in the class colour.
- **Classes of this race** (the fold above the lanes): how it works, and *Copy these classes to the Multi-Class System as defaults*.
- **A virtual rival**: the driver list of a lane has *Add a virtual rival* with the Rival Setups and *From a race…*; the rival's lane says what it still
  needs (*Lane 4: This replay belongs to a different track.*).

```css
html .hs-cpick.on{border-color:var(--mc);background:color-mix(in srgb,var(--mc) 20%,transparent);color:var(--ink)}
html .hs-chip.hs-classchip{border-color:color-mix(in srgb,var(--mc) 55%,var(--line));background:color-mix(in srgb,var(--mc) 14%,transparent)}
```

## Profile Cards

Race Setup › **Balance of Power** and **Time Tokens** (`renderer/profiles.js`; the editors are those of before, `bopui.js` and `tokenui.js`, editing the profile
that is open; styles under `.pf-`). A bar with *＋ New … profile* and one line on how a setup chooses; then a card per profile, the **Club default** first.

- **A card** (`.pf-card`): an icon tile in the colour of the system (purple for Balance of Power, teal for Time Tokens), the kicker in Roboto Mono caps,
  the name in Barlow italic, chips (*Manual · 20% · Both*, *6 add buttons · Warning · 60 s*), the rows of the editor in two columns (Roboto Mono caps
  titles), *Used by …* in bold names, and *Edit*, *Copy*, *Rename*, *Delete* (red text, on the right). The Club default has a 3 px accent edge on top
  and a *Club default* badge, and no Rename or Delete.
- **Edit** opens the editor of before as its window, its eyebrow saying which profile (*Balance of Power profile · Endurance*, or *Club default · …*).
- **A name** is asked in the app's own small window (`.pf-ask`). Delete asks first, and says which setups still use a profile instead of deleting it.
- **The race setup** has *Balance of Power profile* (under Rules, when Balance of Power is on) and *Time Token profile* (in a Time Token Session),
  *Club default* first.

```css
html .pf-card.pf-def{box-shadow:inset 0 3px 0 var(--accent)}
html .pf-ic{background:color-mix(in srgb,var(--pf) 18%,transparent);color:var(--pf)}
html .pf-top h3{font:800 italic 20px/1.1 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase}
```

## Plugged In

The Home cards for a USB device that was plugged in (`renderer/hwdetect.js`, glue in `app.js` mountHwDetect; styles under `#hm-detect .dx`). Each card has
an icon tile in its colour, a kicker in Roboto Mono caps, a Barlow italic title and chips with why it asks; a 3 px left edge and a soft glow in its colour.

- **A new device** (blue): *Plugged in · new to Timing*, *What is this device?*, chips with the chip name, the USB number and a hint; the three answers as
  tiles (*Likely* on the likely one, outlined in the accent), the DS tile with *DS-300 / DS-200*; *Not now* and *Not timing hardware…* (it asks first).
- **A remembered device** (amber): *The Arduino Nano is here*, chips *Races use: Trackmate Interface (not connected)* and *last used 12 Nov*; *Use … for races*
  and *Keep the Trackmate*.
- **A failed connect** (red): *Could not connect the Trackmate* with the reason in plain words; *Try again*, *It is something else*, *Open its page*.
- **Set aside**: a thin dashed line *… is set aside: Timing will not ask about it again* with *Undo* and *Forgotten devices*.

```css
html #hm-detect .dx{border-radius:16px;background:radial-gradient(130% 140% at 0% 0%,color-mix(in srgb,var(--c) 11%,var(--panel)),var(--panel) 62%);box-shadow:inset 3px 0 0 var(--c)}
html #hm-detect .dx-opt.dx-like{border-color:var(--accent)}
html #hm-detect .dx-thin{border:1px dashed var(--line);border-radius:12px}
```

## Start Lights

The setup guide on Home (`renderer/setupwizard.js`) as **one card**. On top a band with an eyebrow (Setup guide · step 2 of 6) and a **gantry of
step lights**: a dark light per step on one line; a finished step is lit red, the open one is lit with a ring that glows, and at the test race every
light turns green. Under it a big Barlow title, the words, and the step itself:

- **Welcome**: the words left, the plan right (every step as a row with its picture in an accent tile).
- **Names per lane**: every box has the lane's number in its colour in front (`.wz-lane`, the colours of the race screen, else one of eight);
  drivers that were already added are chips with their lane.
- **Timing hardware**: choice tiles with a picture each; the chosen one is outlined in the accent with a tick, its picture filled.
- **2.4.0 rework**: eight steps (Lanes & sensors and Commentary are new), the gantry on one line. **Timing hardware** shows the chosen interface as a
  big card (`.wz-hwcard`: its picture in an accent tile, the name in Roboto Mono caps, *Plug it in, then connect* in Barlow, a pill, and *Choose its port…*,
  *Connect* for a remembered device, the virtual one), three dashed how-to tiles (`.wz-how`) and *Choose another interface* for the tiles of before.
  **Cars** from the shared library: a green line with the number of cars (`.wz-src`) and a row per driver with a car picker (`.wz-carpick`). **Lanes &
  sensors** is the Lane Check. **Commentary**: Essential, Club and Broadcast as cards (`.wz-set`, the chosen one with the accent ring), *▶ Hear it*, one of
  your own sets, the voice and a sentence, *No commentary for now*. A page the guide sends you to has a floating pill at the bottom (`#wz-back`: *Setup
  guide · step 4 · Timing hardware* and *← Back to the guide*).
- **Test race**: a ticket (track, laps, lanes, drivers) with dashed lines between the parts.
- A **foot bar**: Back left, Skip the guide quiet, the next step as the primary button.
- **Narrow** (below 860px): the lights stay, only the open step says its name under its light; the welcome plan moves under the words; the
  ticket folds to two by two.

```css
html #view .wz-steps{position:relative;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
html #view .wz-step>i{width:22px;height:22px;border-radius:50%;background:#1b1f25;box-shadow:inset 0 2px 4px rgba(0,0,0,.6)}
html #view .wz-step.wz-done>i{background:radial-gradient(circle at 40% 35%,#ff8a8e,#e5484d 55%,#a3242a)}
html #view .wz-steps.wz-go .wz-step>i{background:radial-gradient(circle at 40% 35%,#9ff2c8,#3ecf8e 55%,#1f8a58)}
.wz-lane{display:grid;place-items:center;width:40px;background:var(--c);color:#111418;font:italic 700 19px 'SF Barlow Condensed',sans-serif}
html #view .wz-hwopt.wz-on{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 10%,var(--panel))}
.wz-ticket{display:grid;grid-template-columns:2fr repeat(3,1fr);border:1px solid var(--line);border-radius:11px}
```

The start-up window (`startup.html`) already has the logo, the wordmark and a thin red bar; it stays as it is.

**The startup window** (`renderer/startup.html`, `startup.css`, 460 × 270): a 3 px accent rule and a faint checkered strip on top, the brand, *Starting
Timing…* in Barlow Condensed bold italic, and five **start lights** that come on one after the other while the database is prepared (three held on when
motion is reduced), the note under them. The page may load the app's own fonts (`font-src 'self'`).

## Lane Check

The sensor test (`renderer/sensortest.js`): Home's **Test sensors** window and step 5 of the setup guide. A connection pill on top (green when the
hardware is connected, amber when not), then **a column per lane**: a head in the lane's colour with its number tile, a big round **sensor light**
that turns green when its sensor sees a car (and flashes bright on every crossing), the number of crossings in big mono and the last lap. The lanes
sit in the same balanced rows as Home's Grid Slot (up to 4 in a row; 5 and 6 lanes in rows of three). The summary is a line with a dot, Start again
beside it.

**2.4.0 rework.** The window head: *Lane Check · hardware* in Roboto Mono caps, *Test the sensors* in Barlow italic and the pill on the right
(`.lc-pill`, green *Connected · 4 lanes* or amber *Not connected*). Not connected: a dashed amber box (`.lc-offbox`) *Connect the … first* with
**Connect** and *Open Timing Hardware*. Connected: a row of checks (`.lc-steps`: *Lanes 2 of 4*, *Pit lane*, *Track call*, *Track power*; a green ✓ when
done, the current one with the accent ring). The lanes are asked for one at a time: the lane to drive has the accent ring and a red *Go*; a lane that lit
another lane's sensor turns amber (*!* · *lit lane 4*) and an amber bar (`.lc-swap`) says *Lane 3 lit lane 4* with **Swap 3 and 4** (Trackmate and
Arduino Nano) and *Not now*. Each lane has a *Pit lane* line (✓ seen in green). Under the lanes two boxes (`.lc-box`): *Track call button* (✓ Works) and
*Track power* with an Off / On switch (green when on). The summary says what to do next; *Done* closes.

```css
html .lc-step.lc-done em{background:var(--st-ok);color:#08130d}
html .st-lane.lc-wrong .st-light{background:radial-gradient(circle at 40% 35%,#ffe7a3,#f2b705 55%,#a07400)}
html .lc-swap{border:1px solid color-mix(in srgb,var(--st-warn) 55%,var(--line));background:color-mix(in srgb,var(--st-warn) 9%,var(--panel))}
html .lc-seg button.on{background:var(--st-ok);color:#08130d}
```

```css
html .st-lanes{display:grid;grid-template-columns:repeat(var(--n,4),minmax(0,1fr));max-width:calc(var(--n,4) * 210px);margin:0 auto 14px;gap:10px}
html .st-lane .st-num{background:color-mix(in srgb,var(--c) 14%,var(--panel));text-transform:uppercase}
.st-light{width:38px;height:38px;border-radius:50%;background:#1b1f25;box-shadow:inset 0 3px 6px rgba(0,0,0,.65)}
.st-lane.st-seen .st-light{background:radial-gradient(circle at 40% 35%,#9ff2c8,#3ecf8e 55%,#1f8a58);box-shadow:0 0 16px rgba(62,207,142,.55)}
```

## Flag Dialog

The app's own Yes / No and message windows (`renderer/dialogs.js`, a [Workshop Window](#workshop-window)). A **badge** in front of the title says
what kind it is: **?** a question (grey), **i** a message (grey), **!** an action that cannot be undone (accent). The text lines up with the title,
not with the badge. The buttons sit on the right with Cancel first and the answer last; a dangerous answer is a **filled red button** (in a card
elsewhere a danger button stays quiet text). The kind is a class: `appdlg-confirm`, `appdlg-alert`, plus `appdlg-danger`.

```css
html dialog.appdlg>h3:first-child{display:flex;align-items:center;gap:14px;padding:0;border-bottom:0}
html dialog.appdlg>h3:first-child::before{content:'?';display:grid;place-items:center;width:36px;height:36px;border-radius:10px;background:color-mix(in srgb,var(--ink) 9%,var(--panel));text-transform:none}
html dialog.appdlg-alert>h3:first-child::before{content:'i';font-family:Georgia,serif;font-style:italic}
html dialog.appdlg-danger>h3:first-child::before{content:'!';background:color-mix(in srgb,var(--accent) 18%,var(--panel));color:var(--accent-text,var(--accent))}
html dialog.appdlg>.appdlg-body{padding-left:50px}
html dialog.appdlg>.row.appdlg-buttons{flex-direction:row;justify-content:flex-end}
html dialog.appdlg-danger>.appdlg-buttons>.btn.danger{background:var(--accent-fill,var(--accent));color:#fff}
```

The **update notice** on Home has the same idea: a red download badge in front, the title in Barlow, a soft accent wash from the left.

## Lane Desk

The race screen under the widgets (`renderer/racedeck.js`, styles under `.rdeck`, `.rd-tabs`, `.rd-keys`). It replaces up to thirteen
full-width folders in eight colours. The widgets above are not touched.

- **The tool bar** is one Control Strip: Simulated cars, the timing status, the tools as outline buttons, Stop race (red text, red rim) and Back to Home.
- **A card per lane**, in the lane's colour (a 3px top stripe and the number tile; the colour of the layout's lanes, else one of eight).
  From top to bottom:
  - the driver and car;
  - the **Lap** button (2/4 of the width, tinted in the lane colour, with its key), then **Pit** and **Call** (quiet, their icon in their colour,
    filled only while the car is on the sensor or the call is open);
  - the **facts**, one 34px row each with a small grey label: *Tyres* (ring in the tyre colour, life bar, "72% · 29 laps", the Next-stop list),
    *Fuel* (blue bar, "% · laps"), *Pace* (the Push / Normal / Save pill and why), *Weather* (only when there is something to do);
  - the state chips (All clear, penalties), the four Race Director pads (quiet ± buttons, the pad's name in its colour, values in Roboto Mono),
    the Penalty / Damage / Failure menus and Balance of Power.
- **Lanes:** 1 lane one card of at most 620px; 2–3 in a row; 4 as 2 × 2; 5–6 in three; 7–8 in four (compact: no car name, pads two by two).
- **The race column** (340px, at the right): *Race Director* (the last action and Undo), *Weather* (the state in Barlow, the forecast, the
  Dry / Cloudy / Wet / Clearing Gear Selector), *Tyre rule* (the mandatory stops and where every lane stands), *Racing systems* (Toggle Chips:
  a green dot when on, dashed when off; "(needs Fuel)" stays in words), *Log*.
- **Tabs** under the desk for the tables (Tyres, Weather, Push and Save, Pit stops, Endurance, Resources): a quiet tab bar, the open tab with a
  2px accent line on top; the tables at their own width, not stretched; the open tab stays open for the next race.
- **The keys** as key caps in one line (Space, 1…8, ⇧+1, Ctrl+1, Y, R, S, F, Esc); the full sentence stays for screen readers.
- **Smaller windows:** under 1280px the race column goes under the lanes in two columns; under 760px everything is one column.
- **The Control Strip** starts with the race (name in Barlow, its kind, length and track under it) and its clock in Roboto Mono; the timing
  status is a pill with a light (green connected, red not connected, grey none chosen); Simulated cars is a switch.
- **The Race Director page** of Live Race (second screen, phones, tablets) has the same desk: Start / Pause / Yellow / Red / Stop as its Control
  Strip (a flag button filled in its colour while the flag is out), the Call button of a lane in its card, the open calls in the race column.
  On a phone the lane cards keep their own view: the lane picked in a strip, one card, then the race column and the tabs.
- The tables in the tabs are a [Race Sheet](#race-sheet).
- The setting "folders" (App Settings › Race Director) and time tokens keep their folders.

```css
html .rdeck{display:grid;grid-template-columns:minmax(0,1fr) 340px;grid-template-rows:repeat(7,auto) 1fr;column-gap:12px}
html .rdeck>#lcpanel,html .rdeck .lc,html .rdeck .lc-main{display:contents} /* (the lane cards' own box keeps its clicks) */
html .rdeck .lc-card{border:1px solid var(--line);border-top:3px solid var(--c);border-radius:10px;background:var(--panel)}
html .rdeck .lc-card .trk-card{display:grid;grid-template-columns:2fr 1fr 1fr;gap:6px}
html .rdeck .lc-card .trk-lap{background:color-mix(in srgb,var(--c) 22%,var(--panel));border-color:color-mix(in srgb,var(--c) 60%,var(--line))}
html .rdeck .rd-fr{display:grid;grid-template-columns:62px minmax(0,1fr) auto;min-height:34px;border-bottom:1px solid var(--line)}
html .rd-tab[aria-selected="true"]{background:var(--panel);font-weight:600;box-shadow:inset 0 2px 0 var(--accent)}
html .rd-keys kbd{min-width:20px;height:20px;border:1px solid var(--line);border-bottom-width:2px;border-radius:5px;font:600 11px "Roboto Mono",monospace}
```

**With the Lane Desk off** (App Settings › Race Director › folders) the race folders are cards in the same look: a 3 px edge and a 7% tint of their
colour, the title in Barlow Condensed bold italic, the tables of the systems (Balance of Power, weather, tyres, damage, failures) as a Race Sheet in a box,
the Lap, Pit and Call buttons tinted in their colour instead of solid, the pads of Adjust a size smaller.

## Race Sheet

The tables of a race (Tyres, Weather, Push and Save, Pit stops, Endurance, Resources), in the Lane Desk's tabs and on the Race Director page
(the class `.rd-sheet` on what holds them). The column names in small grey capitals (10px, letter-spaced), rows quiet with a thin line, the lane
in a small tile, times, laps and multipliers in Roboto Mono, the tables at most 1100px wide. A note is one grey line with a 2px rule in the
accent at the left, not a blue box. *Correct the tyres now* is one compact box with a small-capitals title. Push and Save's lap by lap list sits
under its own small label.

```css
html .rd-sheet table.fields{width:100%;max-width:1100px;border-collapse:collapse;font-size:12.5px}
html .rd-sheet table.fields th{border-bottom:1px solid var(--line);color:var(--muted);font:600 10px "Segoe UI";letter-spacing:.12em;text-transform:uppercase}
html .rd-sheet table.fields td{padding:7px 10px;border-bottom:1px solid color-mix(in srgb,var(--line) 65%,transparent)}
html .rd-sheet .twnote{padding:3px 0 3px 10px;border-left:2px solid color-mix(in srgb,var(--accent) 55%,var(--line));background:none}
```

## Scrutineering

Finalize race results, after the race (`renderer/review.js` finishHtml, styles under `.race-finish`). Two parts:

- **The classification**: a slim row per driver (an `article.rfinish-card` with a 4px left edge in the lane colour; the winner with a thin gold ring
  and the place tile in gold). Left the place and the driver (car, lane, Winner / Position / Out / Disqualified, chips for *adjusted*, *n marked*,
  *n suspect*, *n not served*), then a **tiny lap chart** (one bar per lap, a click opens the laps), then Laps, Total (with the gap to the leader
  under it), Best lap, Points and Penalties in Roboto Mono, and the actions as small buttons. Alerts (red flag, unserved penalties, sectors) and the
  Adjust pads open under the row.
- **The lap explorer** for one driver at a time: a Gear Selector with the drivers (a dot in their lane colour) and ‹ ›; six figures (Laps, Best,
  Median, Average, Consistency, Marked); a **chart** of every lap (120px, a click goes to the lap in the list, the median dashed, the scale that of
  the clean laps so a pit stop or a missed crossing runs into the top); filters with counts (All, Marked, Suspect, Flags, Pit); several laps picked
  with a tick box and marked at once (Mark invalid, Mark valid, Take out of the records); the list in a scrolling box with a sticky head that keeps
  where it was after every change; stint rows in an Endurance race.
- **One colour per kind of lap**, the same in the charts and as the 3px mark at the left of a row: clean grey, best purple, pit orange, flag amber,
  suspect magenta, invalid red, not in the records dim. A suspect, invalid or removed lap also gets a faint full-height column in the chart.
- **The Race Director page** of Live Race has the same: after the race the whole desk, during the race the drivers as small cards (lane tile, laps,
  last and best, their lap chart) and the explorer for the one picked. On a phone every lap is a small two-line card.
- **Suspect** (found by the screen, nothing is changed by itself): a lap shorter than 0.6 × the median (*counted twice?*) or longer than 1.75 × the
  median without a pit stop, flag or pause (*about 2 laps: a crossing missed?*). When the best lap is suspect the figures say it goes in the records.

```css
html .race-finish .rf-row{display:grid;grid-template-columns:32px minmax(160px,1.4fr) minmax(120px,1fr) repeat(4,minmax(74px,auto)) auto;gap:6px 16px}
html .race-finish .rf-list>.rfinish-card{border:1px solid var(--line);border-left:4px solid var(--c);border-radius:10px}
html .race-finish{--rx-ok:color-mix(in srgb,var(--ink) 42%,var(--panel));--rx-best:#b07cff;--rx-pit:#f08a24;--rx-flag:#f2b705;--rx-sus:#d16bff;--rx-bad:#e5484d}
html .race-finish .rx-row.rx-k-sus{box-shadow:inset 3px 0 0 var(--rx-sus);background:color-mix(in srgb,var(--rx-sus) 7%,transparent)}
html .race-finish .rx-table thead th{position:sticky;top:0;font:600 10px "Segoe UI";letter-spacing:.12em;text-transform:uppercase}
```

## Cue Card

A call of an audio set, open under its row (`renderer/audiostudio.js`, styles under `.cue`). It reads from top to bottom, with no folders and no
Variation list:

- **Plays when**: the moment in one plain sentence, and its own settings next to it (the pause before the first light, the gap of a battle…).
- **What it says**: every line of the call at once, each a row with **▶** (hear it), the text field, and **⋯** (How it plays: *Say it*, *Play a sound
  file*, *Sound file, then say it*; then *Delete this line*). A sound file shows as a chip with its name, or a quiet *Choose a sound file…* button.
- **Race values** are chips under the line you are typing in ({driver}, {other}…), with the rest in a short list; *Sounds like: “Alex takes the lead”*
  shows only when a line has a value, or says what is wrong (a value the call does not know, a file that is missing).
- **Only when…** is a small dashed pill under a line (solid when conditions are set); it shows on the line you are editing and where it is set.
- **+ Add another line** (dashed), with one line saying that a line is picked at random each time.
- **The repeat limit** is one quiet row at the bottom, under a thin line.
- The row of a call says *n lines* and has ▶ in the accent. An ambient sound has the same card: its files as lines, its options under *Plays*.
- **Voice & playback**: the groups are quiet (titles in small capitals), the fields as wide as what they hold.

```css
html .audio-editor fieldset.audcall.cue{display:flex;flex-direction:column;gap:14px;border-left:3px solid var(--accent);border-radius:0 0 10px 10px}
html .audio-editor .cue-line{display:grid;grid-template-columns:32px minmax(0,1fr) 32px;gap:8px;padding:6px;border:1px solid var(--line);border-radius:9px}
html .audio-editor .cue-line:focus-within .cue-vars{display:flex}
html .audio-editor .cue-var{padding:2px 9px;border:1px solid var(--line);border-radius:11px;font:500 11.5px "Roboto Mono",monospace}
```

## Race Report

Database › Results and Records (`renderer/database/results.js`, styles under `.rr-`).

- **A saved race in the list** is a row: a **date tile** (day in Barlow, month in small capitals), the race name with its weekday, time, kind and
  track under it, championship tags, and the **winner** (or the fastest in a practice) as a pill with the cup. The open race has an accent edge.
- **Opened, as a report:** the actions as one Control Strip on top (Export to PDF filled, the share buttons, Historical Review…, Delete at the far
  end); the **podium** (three cards with a 3px top in gold, silver and bronze, the place tile in that colour, laps and time in mono); the
  **classification** as a Race Sheet table in its own box; the race notes (weather, scoring, interruptions) as grey lines with an accent rule;
  the heats as small cards; and the **lap times as a table**: a row per lap (H1 / F A for heats and finals), a column per driver, times in mono,
  the best lap of every driver in purple, a pit lap orange, an invalid or too slow lap struck through in red, the head sticky, at most 520px high.
  The page buttons of the laps sit right above it.
- **Track records and personal bests** are Race Sheet tables (small capitals, times in mono).

```css
html .rr-date{display:grid;place-items:center;width:44px;height:44px;border-radius:9px;background:color-mix(in srgb,var(--ink) 9%,var(--panel))}
html .rr-p{display:grid;grid-template-columns:34px minmax(0,1fr) auto;border:1px solid var(--line);border-top:3px solid var(--pc);border-radius:10px}
html .rr-laps thead th{position:sticky;top:0;background:var(--panel)}
html .rr-laps td.rr-best{background:color-mix(in srgb,#b07cff 16%,transparent)}
```

**The record tables** (track records, personal bests): a note in place of Remove (*Recorded by another source*, *Not yet in the shared library*) wraps
as a small grey line, so the table fits its folder. **An empty page** (no races, no stints) is a dashed card: a 52 px icon tile, *No races yet* or *No
stints yet* in Barlow, and the words of where they come from.

## Heat Board

A heat race under the race screen (`renderer/race.js`: drawHeatNext, drawHeatList, drawOverall, drawFinalPick; styles under `.hn`, `#heatlist`, `#overall`).

- **Next up**: while the race waits for a heat, a card on top with an accent edge: *First up* / *Next up · 2 of 4 done*, the heat in Barlow, its
  drivers as lane pills (the number in the lane colour), and **Start heat 2** (Space starts it too). Before a final it says to choose the lanes first.
- **The heat list** is a grid of **heat cards**: the heat in Barlow with its state tag (*Done* green, *Racing now* filled accent, *Next* accent tint),
  a row per lane with a dot in the lane colour, then *Winner* and the result and laps in mono. The heat racing or next has an accent top. (The table
  is kept for screen readers: its rows are the cards.)
- **The overall result** is a Race Sheet in a box; the places 1–3 in gold, silver and bronze.
- **Choose the lanes of a final** and **who drives** (teams) are cards with an accent edge; the lanes are tiles in their lane colour.

```css
html #raceactive>.hn{display:grid;grid-template-columns:minmax(180px,auto) minmax(0,1fr) auto;border-left:4px solid var(--accent);border-radius:10px}
html #heatlist table.hl>tbody{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px}
html #heatlist table.hl tr.hl-next{box-shadow:inset 0 3px 0 var(--accent)}
html #finalpick .fp-lane{border-left:5px solid var(--c);background:color-mix(in srgb,var(--c) 12%,var(--panel))}
```

## Title Fight

The standings of a championship (`renderer/championshipui.js`: renderChampStandings, champTableHtml; styles under `.chstbar`, `.chseason`, `.chpod`,
`.chsec`, `.chtable`, `.chrounds`). The championship colour (`--c-ch`, pink; darker in the light themes) is the accent of the page.

- **One [Control Strip](#control-strip)**: the championship (and the classification of a multi-class championship), Drivers / Teams / Rounds, and
  Export to PDF at the far end.
- **The season band**: the name in Barlow with *4 of 6 rounds driven*, the rounds as a **track** of segments (driven: filled; next: outlined; later:
  grey; R1… under them in mono), and on the right *Next round* with its name and date (or *The season · Complete*).
- **Who leads** is a quiet line with an edge in the championship colour; races saved and not awarded are an amber note.
- **The first three** as podium cards like the [Race Report](#race-report): the place in a gold, silver or bronze tile, the name with the team and
  wins (for teams: their drivers), the points in Barlow and the gap under them. Not shown on Rounds or before a race is awarded.
- **The standings** are a Race Sheet in a box: the title as a kicker, the place in Barlow (1–3 in their colours), the place and the name stay in view
  when the table scrolls sideways, the numbers in mono, **the best score of every round lit** (gold tint), dropped results struck through, a fastest
  lap in the championship colour, and **a bar under the points** (its length the share of the leader's points).
- **Rounds**: a card for every round with its state tag (*Done* green, *Next* in the championship colour with a coloured top, *Later* grey), the
  winner and the date.

```css
html .chseason{display:grid;grid-template-columns:minmax(180px,auto) minmax(0,1fr) auto;border-left:4px solid var(--c-ch);background:color-mix(in srgb,var(--c-ch) 6%,var(--panel))}
html .chs-track>li.done::before{background:var(--c-ch)}
html .chtable tr td.chtop{background:color-mix(in srgb,#d4a400 16%,var(--panel));font-weight:700}
html .chbar{display:block;width:var(--w);height:3px;margin:4px 0 0 auto;border-radius:2px;background:var(--c-ch)}
html .chrc.next{box-shadow:inset 0 3px 0 var(--c-ch)}
```

The PDF of the standings is unchanged.

## Record Card

The card of a record in the Database (`renderer/database/viewer.js`: openView; `renderer/driverprogress.js`; styles under `.vchead`, `.vcsec`, `.vcstats`,
`.vcmeter`, `.svc-tracks`, `.dp-`). It opens on a click on a row or a card, to look at; Edit opens the form.

- **The head**: the picture (or the coloured initial) on the left, beside it the kind (*Slotcar*, *Driver*, *Track*) as an accent kicker and the name
  in Barlow; *Service due* under it when the car is due. On a phone the picture is on top.
- **The parts are boxes**, each with a kicker: **Statistics** (a slotcar: Mileage, Last Driven, Sessions, Wins, Deslots, Fastest Lap Ever as
  **tiles**, the figure in Barlow, the track of the fastest lap small under it), **Service** (a **meter** of the laps since the last service against
  the interval, green, in the accent colour when it is due; then the service fields), **Best lap per track** (a Race Sheet, the best lap in purple),
  **Details** (the other fields as a quiet list in columns), and the **progress** of a driver last.
- **The progress of a driver**: the clean laps, sessions and tracks as tiles, then a **card for every track**: its name in Barlow, the best lap in
  purple and the laps on the right, the trend as **chips** (▲ green: faster or steadier; ▼ orange: slower or less steady), the chart full width with a
  legend and the months it covers, and the table of the months folded away (*Month by month · 11 months*). The sentence of the trend stays for
  screen readers.

```css
html .vchead{display:grid;grid-template-columns:minmax(150px,220px) minmax(0,1fr);align-items:center;gap:18px}
html .vcsec{padding:12px 14px;border:1px solid var(--line);border-radius:10px;background:var(--panel)}
html .vcsec .vcstats dd{font:700 22px/1.1 "Barlow Condensed","Segoe UI",sans-serif}
html .vcmeter>i{width:var(--p);background:color-mix(in srgb,#3ecf8e 55%,var(--panel))}
html .dp-chip.up{background:color-mix(in srgb,#3ecf8e 12%,var(--panel));color:#3ecf8e}
```

## Token Desk

The time tokens of a Time Token Session (`renderer/tokenui.js`: TokenPanel; styles under `.tkpanel`), on the race screen and on the Tokens page of
Live Race. On the race screen the Time tokens folder comes first (before Track actions): it is what a token night is run with.

- **The head**: the hint, then **what the lanes are doing** as a pill (*2 running · 1 almost up · 1 time's up*, or *No lane has time*), and Pause all
  on the right.
- **A card for every lane** (the table is kept for screen readers and the tests: its rows are the cards), in a grid of 290px and up:
  *LANE* and its number in a disc of the lane colour, the driver choice beside it; **the clock** in mono 38px in a dark box with its state pill; the
  **buttons that add time** as a 3-column grid (tinted green while they can be pressed), **the ones that take time off** smaller under them, and
  **Undo · End time now · Clear** in the foot.
- **The state is the edge**: a grey top for no time, green while it runs, the warning colour (Time Tokens settings) when it is almost up, and the
  colour of time up with a tint of the card when it is up (the clock in that colour too).
- **Penalties** beside the time tokens (and in the folders whenever the Lane Desk is off) are a Race Sheet in a box; the log is quiet lines.

```css
html .tkpanel .tktable>tbody{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:10px}
html .tkpanel .tktable tr{grid-template-areas:"lane who" "clock clock" "add add" "foot foot";border-top:4px solid var(--line);border-radius:12px}
html .tkpanel .tktable tr.tk-out{border-top-color:var(--tkc,#d62828);background:color-mix(in srgb,var(--tkc,#d62828) 11%,var(--panel))}
html .tkpanel .tkclock{font:700 38px/1.05 "Roboto Mono",Consolas,monospace}
```

## Live Desk

The landing page of Live Race (`renderer/liveview.js`): the second screen, and what phones and tablets open on the network. On top an **ON AIR
panel**: off air (a quiet outlined tag, "No race is running") or on air (a red tag with a pulsing dot, the race in Barlow, its phase as a pill, and on
the right the clock, the lap of the leader and the leader in their lane colour). Then the pages in **two groups**: *Follow the race* (they only
show it) and *Run the race* (Race Director and Tokens, they change it). Every page is a **row tile**: its picture in a 52px tile (accent tint;
filled red for the pages that run the race; gold for Results), the name in Barlow, its line, an arrow. On a phone the tiles are a compact list.
On the landing the header's status line is hidden (the ON AIR panel says it); the pages behind it keep it. The lap is the leader's current lap of the
total when the setup races by laps, else the laps driven.

```css
.lv-air.on{border-color:color-mix(in srgb,var(--accent) 45%,var(--line));background:linear-gradient(100deg,color-mix(in srgb,var(--accent) 24%,var(--panel)),var(--panel) 65%)}
.lv-airtag{height:36px;padding:0 14px;border:1.5px solid var(--line);border-radius:8px;font:italic 700 16px 'SF Barlow Condensed',sans-serif;letter-spacing:.12em;text-transform:uppercase}
html .lv-desk .lv-tile{display:grid;grid-template-columns:52px minmax(0,1fr) 16px;column-gap:14px;min-height:86px;padding:14px 16px;border-radius:12px}
html .lv-desk .lv-tile>svg{grid-row:1 / 3;width:52px;height:52px;padding:12px;border-radius:12px;background:color-mix(in srgb,var(--accent) 13%,var(--panel))}
html .lv-desk .lv-tile.special>svg{background:var(--accent-fill,var(--accent));color:#fff}
```

## Live Pages

The pages of Live Race behind the [Live Desk](#live-desk) that follow the race (`renderer/liveview.js`: shell, status, drawBoard, drawDriver; styles
under `.lv-head`, `.lv-titles`, `.lv-opts`, `.lv-board.classic`, `.lv-lanes`, `.lv-dg`). Built for a phone as much as for a second screen.

- **The Page Bar**: a sticky bar with a soft edge: *‹ Live Race*, the page in Barlow over the race (the race in small type, cut off with … when it is
  long) and **the phase as a pill**: *Racing* green with a pulsing dot, *Lights* red, *Paused* / *Heat finished* amber, *Finished* plain. Full screen on
  the right (an icon on a phone). The words of the status (*Check race · Racing*) stay for a screen reader. The Race Director and Tokens keep their
  tinted bar with the Control badge. (Race timing keeps its clean full-screen header.)
- **Customize** is a button (three lines, the name, a chevron) that opens its settings in boxes, the names of the boxes as kickers.
- **The classic leaderboard** is a Race Sheet: the names of the columns (*Pos · Driver · Laps · Best · Gap*), the lane colour as a bar on the left of
  every row, the leader in a gold tint, the times in mono, the gap grey, never smaller than 15px. A row design from the Leaderboard Editor is drawn as
  it is designed.
- **Driver stats**: the drivers as **pills** with the lane number in a disc of the lane colour (in a row that scrolls sideways on a phone); the
  driver as a **head card** (avatar, the name in Barlow, the car and the lane with its dot); the figures as tiles with a kicker and the number in
  Barlow; a figure that is empty shows a dash.
- **Racing rules** is a page to read (a card of 820px at most); **a page with nothing to show** is a dashed card in the middle.

```css
html :not(.lv-clean)>.lv-head:has(#lv-back){position:sticky;top:0;border:1px solid var(--line);border-radius:12px;backdrop-filter:blur(6px)}
html .lv-st-ph[data-phase="running"]{background:color-mix(in srgb,#3ecf8e 14%,var(--panel));color:#3ecf8e}
html .lv-board.classic table.lb tr[data-lap-lane] td.lb-pos{box-shadow:inset .22em 0 0 var(--c,transparent)}
html .lv-lanes .btn>i{width:28px;height:28px;border-radius:50%;background:var(--c,var(--muted))}
```

## Plugin Desk

The open page or tool of Customization › Plugin Pages & Tools (`renderer/pluginpages.js`; styles under `.pd-phead`, `.pd-sec`, `.pd-page-output`). The
side list of pages and tools and the empty page are as they were.

- **The head**: *Page* or *Tool* as an accent kicker, the name in Barlow, what it does; on the right **the plugin as a status pill** (*Lap Coach /
  running*): green dot while it runs, red when it failed or is missing, grey otherwise.
- **Inputs** in a box with its kicker (the fields, then Apply inputs or Run tool); a page without inputs has no box.
- **The output** in a box (*Live* for a page, *Result* for a tool): a metric is a **tile** with a kicker and the figure in Barlow, a bar is an 8px meter,
  a line is a chart of at most 96px on a soft ground in the accent colour, text in 14px. (A plugin widget on the race screen draws as it did.)

```css
html .pd-runtime:is([data-state="running"]){border-color:color-mix(in srgb,#3ecf8e 45%,var(--line));color:#3ecf8e}
html .pd-sec{padding:12px 14px;border:1px solid var(--line);border-radius:10px}
html .pd-page-output .pd-row>.pd-metric{padding:10px 12px;border:1px solid var(--line);border-radius:9px}
```

## Dealership Sheet

App Settings › Connections › Dealership Mode (`renderer/paddockui.js`, `renderer/paddocklocalui.js`, as a [Settings Sheet](#settings-sheet)).

- **The connection is a status pill** under the title: a grey dot with no host, amber for a saved host that is not connected, green with a halo when
  it is connected (`data-state` off / saved / on).
- **A row with more than one control stacks**: its words on top, the buttons and the list under them, from the left (no row squeezes its words to
  nothing any more: *Find Dealership on network*, *Older local integration service*).
- The pages of the cars (*Previous · 0 cars · Page 1 of 1 · Next*) are one line in the middle.
- Result delivery says its first sentence, and the rest is folded under **How result delivery works**.

## Review Sheet

Paddock's Historical Review: submit an older race (`renderer/paddockhistorical.js`; styles under `.historical-dialog`, `.hr-`).

- **The head**: *Paddock · Historical Review* as an accent kicker over the title, a line under it.
- **The race** as a head card with an accent edge: *Older race*, the name in Barlow, the track and laps, the review destination.
- **The notice** (*Received is not accepted…*) is an amber callout.
- **The drivers in the evidence** as a list: the name, the laps in mono, and a tag: *Recorded collection car* green, *not linked automatically*
  amber, *Virtual* grey. What is missing is a row of grey chips; the fine print is folded under *What is sent, and the limits*.
- **The foot**: Close on the left, **Submit evidence for review** on the right (it leaves once it is sent).
- **A submission** is a card: its name, and every decision as a pill with a dot (*Pending* amber, *Approved* green, *Rejected* / *Conflict* red,
  *Cancelled* grey), the ids in small mono.

## Performance Gauges

The Performance line under the race tools (App Settings › General, `renderer/perfui.js`, `Perf.gauges` in `renderer/perf.js`). The words of the line
stay for a screen reader; the eye gets a row of **gauges**: what it measures as a kicker, the figure in mono, a word under it (the parts of the CPU,
*up to, last 10 s*), and an edge in the colour of how healthy it is: green, amber (a warning) or red with a tint (a slow screen).

| Gauge | Green | Amber | Red |
|---|---|---|---|
| Frames | 50/s and up | 30–49 | under 30 |
| Slowest frame | up to 50 ms | up to 150 ms | more |
| Screen update | up to 8 ms | up to 16 ms | more |
| App CPU | up to 40% | up to 75% | more |
| Core stalled | up to 50 ms | up to 100 ms | more |
| Race save | up to 50 ms | up to 150 ms | more |

```css
html .pg{display:inline-flex;flex-direction:column;min-width:92px;padding:5px 10px 6px;border-left:3px solid var(--pc);border-radius:8px}
html .pg-bad{--pc:#e5484d;background:color-mix(in srgb,#e5484d 8%,var(--panel))}
```

## Status Lights

The three lights of the main menu as one button (`renderer/racecheck.js` builds what they say, `mainbar.js` draws them; styles under `.mb-st`,
`.mb-status`). Each light is a subject, in this order: **Timing** (the timing hardware), **Next race** (the race setup on Home) and **Sharing** (the
network, the shared library, the backup). Red: must be put right (for the next race Start race stays off); amber: good to know; green: ready; grey:
off by choice. The names are in the hover and for a screen reader.

- **The drop-down** (`.mb-status`, under the button, on every page): a section per light with its dot, its title in Barlow (*Next race · Check race*)
  and a note on the right (*Ready to start · 1 to know*, *Not ready: 2 to fix*, *Not counting laps*, *9 results to send*). Its lines are rows with a
  round mark (✓ green, i amber, ! red filled) and a button that goes where it is put right (*Choose a car*, *Adjust the plan*, *Choose hardware*,
  *Test sensors*, *Show QR code*, *See why*). Red lines first, then amber, then green. Along the bottom what is in the database.
- **Home** has no strip of chips under the start card any more (the start card keeps a 16 px gap to the cards under it). The pill by Start race says
  how the lanes are and opens the drop-down (*Check ▾*).
- During a race the first section is *This race*.

```css
html .mb-st{display:flex;gap:6px;height:34px;padding:0 10px 0 12px;border-radius:999px;border:1px solid var(--line)}
html .mb-st i{width:10px;height:10px;border-radius:50%;background:var(--c);box-shadow:0 0 8px color-mix(in srgb,var(--c) 65%,transparent)}
html .mb-status{position:fixed;width:min(560px,calc(100vw - 24px));border:1px solid var(--line);border-radius:14px;background:var(--panel)}
html .mb-status li{display:grid;grid-template-columns:20px minmax(0,1fr) auto;gap:10px;border-radius:9px}
html .mb-status li.bad{box-shadow:inset 0 0 0 1px color-mix(in srgb,#e5484d 45%,transparent)}
```

---

## Setup Sheet

The race setup form (`schema.js` racesetups groups and rail, `database.js`, `setupwords.js` rail, `formui.js` kind). Nothing changed in how a setup
is stored.

- **This race in one line** on top: the sentence of before with chips under it (ready or not, Track Call, the systems that are on in green, the
  screen and the sound in grey). The explaining lines above it are gone.
- **The rail**, *This setup*: The race · Heats (only for heats) · Start and flags · Driver swaps (only with teams) · Race systems · Screen and sound;
  *Only if you need it*: Pits and service · Timing hardware. A section says **Set** (green) when it is filled in or changed and **Missing** (amber)
  when something it needs is not there; a section at its standard says nothing (every Rail form: the dot is a word now).
- **The race**: the kind as six cards (Free practice, Qualifying, Race, Heats, Endurance, Time tokens; the Format choice is gone, the switch for a
  team that swaps is under Heats), the **tracks as cards** (a drawn oval with its lanes in the lane colours, or the track's picture; the name, the
  lanes, the length; the chosen one lit), the length with **quick picks** (20 · 50 · 100 · 200 laps, 5 · 10 · 15 · 30 minutes), who wins.
- **Heats** holds how the heats are added up (*Points and finals*).
- **Start and flags**: *Start lights* (out after at least … at most …), *The first lap and a red flag*, *Track Call* (what the button does, the
  power under yellow and red, the second-press window) as three parts of one section.
- **What the timing hardware can do** (Grid 1.1.6, `renderer/devicefacts.ts`): a setting shows where the hardware can do it (`showIf` with `can.…`), never by
  the name of the device; a field can have words of its own on some hardware (`per`), and a choice that does nothing there is left out unless the
  record already has it (`optionIf`: *Slowed on track (here: a drive-through)*). A hidden setting keeps its value; the check on Home says in one line which
  ones have no effect.
- **Race systems**: a row per system with **On at the start** right under its choice (the row of switches of before is gone; a system that is hidden
  on this computer has none).

```css
html .rsform .rsri .rsdot{width:auto;height:auto;padding:2px 7px;border:0;border-radius:999px;font-size:10.5px;font-weight:700}
html .rsform .rsri .rsdot.ok{color:#3ecf8e;background:color-mix(in srgb,#3ecf8e 14%,transparent)}
html .rs-chip{display:inline-flex;gap:6px;padding:3px 10px;border-radius:999px;border:1px solid var(--line)}
html .rs-tracks{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px}
html .rs-track.on{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}
html .rs-quick .btn{height:28px;border-radius:999px;font:500 12.5px 'SF Roboto Mono',monospace}
```

---

## Garage

The Database lists of tracks, drivers, teams and slotcars (`renderer/garage.js` makes the markup, `renderer/database/manager.js` draws it,
`renderer/database/garageactions.js` does what the menus do; styles under `.gx-`). It replaces the [Garage Card](#garage-card) of these lists and their
letter tiles. Nothing changed in how a record is stored; the livery colours and the service log of a car are kept by Timing (`settings.garage.cars`).

- **On top**: what is in the list in figures (*48 cars · 23,501 laps driven · 3 due for a service*), in Roboto Mono with words after them; for slotcars
  the *Slotcar library · Dealership cars* switch on the right.
- **The Control Strip** (`.gx-strip`): Add (the one accent), the page's own import (*Import a club list*, *Import from Circuit*), the search, the
  **filters as chips with their counts** (*Service due* with an amber dot), *Sort*, Cards or List as a [Gear Selector](#gear-selector), and **⋯** for
  Extra fields, View settings and Refresh.
- **A card** (`.gx-card`): the picture area shows the thing's own photo, else its **drawing**: a car seen from above in its livery with its number
  on a roundel, a driver's helmet in their colour with the callsign big in Roboto Mono and the country, a track as an oval with its lanes in the lane
  colours. Badges on the picture (class; *Service due* amber, *Retired*, *Virtual rival* purple, *Raced most*). Under it a small caps line, the
  name in Barlow, and **three figures** from the races (laps, best lap in purple, raced; races, wins, best; record, by, races). The foot has Edit
  and **⋯** (no red on a card: Delete and Archive are in the menu). A driver card has a line in the driver's colour under the picture.
- **The list** (`.gx-table`): a tick, a small drawing, the name, the columns chosen in View settings, the three figures, Edit and ⋯. Ticked rows
  get a bar over the list (*2 chosen · Set class… · Mark serviced · Archive · Clear*).
- **Empty** (`.gx-empty`): a dashed card with a big icon, what the thing is, and Add (and the import).

```css
html .gx-strip{display:flex;gap:8px;padding:8px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
html .gx-chip.on{border-color:var(--ink);background:color-mix(in srgb,var(--ink) 10%,var(--panel))}
html .gx-pic{aspect-ratio:16/11;background:radial-gradient(120% 90% at 50% 100%,color-mix(in srgb,var(--ink) 9%,var(--panel)),color-mix(in srgb,var(--bg) 70%,var(--panel)))}
html .gx-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-top:1px solid var(--line)}
html .gx-stats b.fl{color:#b48cff}
html .gx-menu{position:fixed;padding:5px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
```

---

## Build Sheet

The car editor (`renderer/paddockshared.js` for a car of the shared library; the local form is a [Tech Sheet](#tech-sheet) by `schema.js` slotcars
`rail`; styles under `.bs-`).

- **The header**: the drawn car (its livery colours, its number), *Edit car · shared library* as a kicker, the name in Barlow (it follows the name
  field), pills (class, scale, number) and a state on the right (*Ready to race* green, *Service due* amber, *Out for repair* or *Archived* grey).
- **The rail**: *This car*: The car · Motor and gearing · In the race · Service, each with a one-line note in Roboto Mono (*12:36 · 3.00 : 1 · 21k rpm*,
  *Due now · 1,204 laps*); *Only if you need it*: Extra fields.
- **The sections** are boxes with a Barlow title and a question as subtitle, fields in a 6-column grid with the unit in the box (*teeth*, *mm*, *rpm*).
  *Livery colours* as swatches, *Can it race?* as a Gear Selector (Available · Kept for one driver · Out for repair). Under the gearing **three tiles
  worked out**: gear ratio, one motor turn, top speed in theory. *Service*: a meter of the laps since the last service (green, amber when due),
  the counters, a note for the log, *Mark serviced now* (amber outline), and the service log.
- **The foot**: a note, **More** (Archive car, Reload current record, Save history), Cancel and Save.

```css
html dialog.bs-dialog{width:min(1180px,calc(100vw - 48px));height:min(760px,calc(100vh - 40px));padding:0;border-radius:16px}
html .bs-hd{display:grid;grid-template-columns:170px minmax(0,1fr) auto;gap:18px;padding:14px 18px}
html .bs-g{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px 14px}
html .bs-tile b{font:700 20px 'SF Roboto Mono',Consolas,monospace}
html .bs-meter.due{border-color:color-mix(in srgb,#f2b705 40%,var(--line))}
```

---

## Record Book

Results and Records › Racing Records (`renderer/recordbook.js` makes the words and rows, `renderer/database/recordbookview.js` draws the page and its
windows; styles under `.rb-`). Token Records and Championships keep their pages. Nothing changed in how a race is stored; a correction adds
`correction` to the session and changes its standings.

- **Track records** first, as cards of equal weight (`.rb-rec`): the track drawn with its lanes, its name in Barlow, lanes and races; the record big
  in Roboto Mono purple; the holder with their helmet and car; a foot with *Set 19 Nov*, **Beaten 11×** (opens the history) and ⋯. A fresh record
  has a purple *New* badge. Four are shown; *All 8 tracks ›* shows the rest.
- **One filter bar** (`.rb-strip`): search, Track, Driver, the kinds as chips with counts (Championship with a pink edge), Period, ⋯ (CSV).
- **The race log** (`.rb-log`): by month (*November 2026 · 28 sessions*), a row per race: a date tile, the name with its kind, track and round
  (*Winter Cup 2026 · R5* in pink; *Corrected* in amber), the winner with a gold 1 and their helmet with second and third after them (in practice the
  fastest), the best lap in purple. One *Show more* instead of pages.
- **The driver panel** (`.rb-box`, sticky): helmet and name, their personal best per track with the gap to the record, their form as place badges
  (gold, silver, bronze), *Full history ›*.
- **Windows** (`dialog.rb-win`): a picture, a kicker and a Barlow title on top, tiles, then a list: the history of a record (the record row tinted
  purple, the gain in green, how long each stood), a driver's history (a line of their places, every race, their personal bests), *Correct the result*
  (a row per car with time to add, laps to take, Out, the new place as ▲ green or ▼ orange, the reason).
- **A race opened** shows its report in place under *‹ Record book*.

```css
html .rb-recs{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
html .rb-time{font:700 30px/1 'SF Roboto Mono',Consolas,monospace;color:#b48cff}
html .rb-row{display:grid;grid-template-columns:46px minmax(0,1.4fr) minmax(0,1.3fr) 80px 14px;gap:12px}
html .rb-pos.p1{background:#f5c211}html .rb-pos.p2{background:#c8ced6}html .rb-pos.p3{background:#d08a4c}
html .rb-tag.ch{color:var(--c-ch,#ec4899);background:color-mix(in srgb,var(--c-ch,#ec4899) 14%,transparent)}
html .rb-cols{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:16px}
```

---

## Timing Desk

App Settings › Timing Hardware (`renderer/hwdesk.js` makes the cards, `renderer/hwdeskview.js` draws the pages and wires them; the sections of an interface are tabs by
`SettingsRail` (`secTabs`); styles under `.hd-` and `.sr-sectabs`). Nothing changed in how an interface is set up or stored; the DS serial settings are kept now
(`dsSerial`), and `hwDiagnostics` says whether the developer sections are shown.

- **The rail**: Overview · Trackmate · Arduino Nano · Parallel port · DS Electronics · Plugin · Forgotten devices, each with how it stands (*In use · connected*,
  *Ready · remembered device*, *Not set up*). The dropdown *Timing hardware in use*, the yellow "not counting laps" banner, the *Other* page and the oXigen page
  are gone.
- **The big card** (`.hd-hero`) on the overview and on every interface page: the device's picture, a kicker (*Counts the laps* or *Interface*), the name in big
  Barlow, its state as a pill (green connected and counting, amber not connected, blue connected but not counting, grey not set up), the lanes and where they
  come from (*4 lanes, from Club Oval*), and the buttons: *Test the sensors*, *Disconnect*, *Connect & use*, *Connect*, *Choose the port*, *Find the lane
  order*. A green or amber glow in its corner says how it stands. When the big card has a main button, the main buttons of the page under it turn plain.
- **The live lanes** (`.hd-lanes`): a card per lane in its lane colour with a light that flashes on a crossing, the last lap in Roboto Mono, how long ago,
  the sensor and the crossings since the app started.
- **The interfaces as cards** (`.hd-card`) of equal weight: picture, name in Barlow, what it is, how it stands, *Set up* and *Connect & use*; the one in use
  has a green edge; oXigen Digital is a dimmed *Coming later* card.
- **An interface page**: its parts as tabs under the big card (`.sr-sectabs`), one shown at a time; its own header and side list are hidden. *Diagnostics*
  (`.hd-fold`, dashed) at the bottom shows the developer parts.
- **Find the lane order** (`dialog.hd-win`): a step per lane in its colour (done: filled with a tick and its sensor, now: lit), what was swapped in an amber
  box, *Use this order*.

```css
html .hd-hero{display:grid;grid-template-columns:150px minmax(0,1fr) auto;gap:22px;padding:20px 22px;border-radius:18px}
html .hd-hero.ok{background:radial-gradient(130% 120% at 0% 0%,color-mix(in srgb,#3ecf8e 9%,var(--panel)),var(--panel) 60%)}
html .hd-id h1{font:700 italic 38px/1 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase}
html .hd-led.hit{background:var(--c);border-color:var(--c);box-shadow:0 0 14px var(--c)}
html .hd-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
html .sr-sectab.on{background:color-mix(in srgb,var(--ink) 12%,var(--panel));color:var(--ink);font-weight:600}
```

---

## Commentary Booth

The audio set editor (`renderer/audiobooth.js` makes the cards, rows and words, `renderer/audioboothview.js` does what its buttons do, `audiostudio.js` lays it out;
styles under `.ab-`). Nothing changed in how a set is stored, apart from two new parts: `names` (how each driver is said: `say`, or a recording `file`) and `sink`
(the speaker).

- **The rail** starts *On air*: **The voice & presets** (where a set opens) and **Driver names**; then the race calls by subject and the ambient sounds, as before.
- **On air** (`.ab-air`): a red *On air* plate, *The voice* in big Barlow, the voice, speed, pitch and how drivers are called, *Plays on* (the speaker), and a
  sentence with *Hear it*. A red glow in its corner. Beside it the balance of the calls and the ambient sounds as two bars, and *Play a sample race* with a
  round red play button.
- **How much it says** (`.ab-presets`): Essential, Club and Broadcast as cards of equal weight: the name in Barlow, the number of calls in Roboto Mono, what it
  is for, a bar of 20 blocks (green: the share of calls on), what it would change, and its button. The preset closest to the set has the accent edge.
- **Driver names** (`.ab-names`): a row per driver: helmet, name, callsign, *Said as* (empty: as written), ▶, *Record* (a red dot; *■ Stop* while it records)
  or *File…*, and *✓ Recorded* in green with *Remove*.
- **The sample race** (`.ab-samplebox`): a red progress bar and a row per call: the time, the call, what was said; the row being said is tinted red with
  *● speaking*.

```css
html .ab-air{padding:18px 20px;border-radius:18px;background:radial-gradient(130% 120% at 0% 0%,color-mix(in srgb,#e5484d 10%,var(--panel)),var(--panel) 60%)}
html .ab-onair{border:1.5px solid #e5484d;color:#ff6b6b;font:700 italic 13px 'SF Barlow Condensed','Bahnschrift',sans-serif;letter-spacing:.12em}
html .ab-presets{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
html .ab-pbar span.on{background:#3ecf8e}
html .ab-tr.now{background:color-mix(in srgb,#e5484d 9%,var(--panel));box-shadow:inset 3px 0 0 #e5484d}
```

---

## Engineer's Bench

App Settings › **Calculations** (`renderer/calcbench.js` holds the words, lists and the formula sheet; `renderer/calculationsui.js` lays out the bench; styles
under `.cb-`, in `main.calc-content.cb-on`). The examples, rules and formulas of before are the same; they are sorted onto the bench.

- **The header** (`.cb-hd`): *Calculations · topic* in Roboto Mono caps, the topic as a question in 38 px Barlow italic (*How fast is normal?*, *How long is a
  stop?*, *Who scores what?*), one line, chips with the systems in use and the race setups that use them; *Find a calculation…* and *Formula sheet*.
  A glow in the colour of the topic.
- **Try it** (`.cb-try`): a dashed panel in the colour of the topic with a striped head and the tag *Preview · nothing is saved*, and *Reset*. For pace:
  *Example laps / From a real race* (a race and a driver), the laps as bars with the benchmark as a dashed green line and left-out laps striped, a
  *New lap* slider, and the lap as a verdict in 30 px Barlow (*5.9% faster · full push*) with a gauge from full push to full save and chips (tyres, fuel,
  benchmark). The other examples follow, each with *Compare with* (another saved system) and *With the saved values* while a rule is not saved yet.
- **Your rules** (`.cb-rules`): a solid panel with the colour of the topic on its left edge, sticky beside Try it: the saved settings as labelled fields,
  each system with its picker, *Edit all … rules* and *Create …*; at the bottom one **save bar** (`.cb-save`: a green dot, or amber with *N unsaved
  changes*, *Undo*, *Save*). Leaving the topic with unsaved changes asks first.
- **How it is worked out** (`.cb-how`): the formulas as cards (title, the equation in Roboto Mono on a dark plate, the words) and *With your numbers* in the
  colour of the topic, following Try it. A formula found with *Find* flashes.

```css
html .calc-content.cb-on .cb-try{border:1.5px dashed color-mix(in srgb,var(--cb) 45%,var(--line));border-radius:16px}
html .calc-content.cb-on .cb-tryh{background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--cb) 10%,transparent) 0 10px,transparent 10px 20px)}
html .calc-content.cb-on .cb-rules{position:sticky;top:12px;box-shadow:inset 3px 0 0 var(--cb)}
html .calc-content.cb-on .cb-out h3{font:800 italic 30px/1 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase}
html .calc-content.cb-on .cb-barrow em{border-top:2px dashed #3ecf8e}
html .calc-content.cb-on .cb-save.dirty .cb-dot{background:#f2b705}
```

---

## Paddock Pit Lane

App Settings › Connections › **Paddock** (`renderer/pitlane.js` says what the page says, `renderer/pitlaneview.js` draws it and does what its buttons do; styles
under `.pl-`). Dealership Mode and Shared Library are one tab. The Dealership Sheet of before (paddockui.js) is folded under *Older connections and repair*.
The Dealership password can be remembered (encrypted by Windows, `paddock-keep.js`), and Timing reconnects by itself every minute while it is offline.

- **The headline** (`.pl-hero`): *Paddock · results and cars* in Roboto Mono caps; a 40 px Barlow italic headline that says how things stand (*2 results need
  you*, *The Dealership is offline*, *All results are in Paddock*, *Paddock is not connected*); one line under it; two pills (*This computer · on*,
  *Dealership · connected / offline / not set up*) with a glowing dot. A green glow in the corner when all is well, amber when something needs you. On the
  right one action: **Fix it** (red, with a wrench) and the steps it will take under it; *Browse Paddock cars* when all is well.
- **Three equal cards** (`.pl-card`, a 3 px top edge in its state colour): *Shared library* (on this computer), *Dealership* (on the network) and *Results*
  (after each race). Each: an icon tile, the kicker and a Barlow title, the state in Roboto Mono in its colour, two big figures, one line, its buttons.
- **Results** (`.pl-panel`): a row per race, newest first: the date in Roboto Mono, the race and the reason in plain words, a state pill (*Delivered* green,
  *Waiting* amber, *Needs a look* red, *Stays here* grey) and its buttons (*Open the race*, *Try again* / *Send now*, *Leave out*). A row that needs a look is
  tinted red with a red left edge; a waiting row has an amber edge. Chips *All / Open / Delivered*.
- **Connect to a Dealership**: the Dealerships found on the network as cards (`.pl-host`: name, address in Roboto Mono, *yours* in green, the chosen one with
  the accent edge), *Type an address instead…*; the password, *Remember it on this computer*, *Connect to CLUB-PC*, and the check step by step (`.pl-steps`:
  ✓ green, ! red, … amber).
- **Older connections and repair** (`.pl-older`): a dashed fold at the bottom.

```css
html .pl-hero{padding:22px 24px;border-radius:18px;background:radial-gradient(130% 140% at 0% 0%,color-mix(in srgb,#3ecf8e 11%,var(--panel)),var(--panel) 62%)}
html .pl-hero h1{font:800 italic 40px/1 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase}
html .pl-pill{border-radius:999px;font:600 12px 'SF Roboto Mono',Consolas,monospace;background:color-mix(in srgb,var(--c) 14%,transparent);color:var(--c)}
html .pl-card{border-radius:14px;box-shadow:inset 0 3px 0 var(--c)}
html .pl-tr.att{background:color-mix(in srgb,#e5484d 6%,var(--panel));box-shadow:inset 3px 0 0 #e5484d}
html .pl-host.on{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 22%,transparent)}
```

---

## Widget Workshop

The Widget Builder (`renderer/widgetworkshop.js` makes the list, the Add to a layout window and the Simple / Canvas switch; `renderer/widgetlinks.js` works out
the links between a widget and its copies; the editors stay in `widgetbuilder.js` and `widgetstudio.js`; styles under `.wk-`). A layout still keeps its own copy of
a widget, but the copy now has `src` (the id of the saved widget), so the builder knows where a widget is used. Copies from before are found by their content.

- **The list** (`.wk-grid`): a card per widget. On top a dark race screen (`.wk-stage`, a radial gradient from #1d2330 to #0b0e14) with the kind in Roboto Mono
  caps (*Per driver · text*) and the widget's sample with a lane-colour edge; under it the name in Barlow and *Used in N layouts · names* (or *Not in a layout
  yet*); then *Edit*, *Add to a layout…* (red when the widget is in no layout yet) and ⋯ (Duplicate, Delete). Filter chips *All / Per driver / Once on screen*
  (`.gx-chip`) beside *＋ New widget*, and a dashed *New widget* card with *Simple* and *Canvas*.
- **Add to a layout** (`.wk-win`): the layouts as small dark pictures of their widgets (`.wk-mini`; this widget's copies in the accent colour), the name, and
  *has it* / *add it here*; the chosen one has the accent edge. The button says where it goes (*Add to QA layout*).
- **Saving** a widget that layouts use asks *Update the layouts*: *Update N layouts* or *Keep their copies*. The status says *Saved · 2 layouts updated.*
- **Simple / Canvas** (`.wk-mode`): a pill switch beside Save, the chosen side filled with the ink colour; *Add to a layout…* beside it once the widget is saved.
- **The preview** of a simple widget: eight lane buttons (`.wk-lanes`, square, with a 3 px underline in the lane colour, tinted when chosen) and *▶ Play a race*
  (`.wk-bar`): the sample race moves on a lap a second.
- **Picture rules**: *+ and…* under a rule adds a condition (`.wb-and`, dashed and indented, *AND* in Roboto Mono caps).
- **Fuel Strip** (`.fstrip`): the Fuel widget as a dark pill: *FUEL* in small spaced caps, a thin bar from #3ecf8e to the fuel colour, and the value in Roboto
  Mono. A Fuel Bar style of the Fuel Level widget, and its own pick (*Fuel Strip*) in the Layout Editor under Slotcar.

```css
html .wk-stage{height:150px;background:radial-gradient(120% 90% at 50% 0%,#1d2330,#0b0e14);color:#f3f5f8}
html .wk-sample{border-radius:8px;background:rgba(255,255,255,.06);box-shadow:inset 3px 0 0 var(--lane)}
html .wk-mode button.on{background:var(--ink);color:var(--panel);font-weight:600}
html .wk-lanes button{width:28px;height:28px;border-radius:7px;box-shadow:inset 0 -3px 0 var(--c)}
html .wk-mini i.me{background:var(--accent)}
.fstrip{border-radius:clamp(4px,14cqmin,12px);background:rgba(10,12,16,.85)}
.fsfill{background:linear-gradient(90deg,#3ecf8e,var(--fc))}
```

---

## Race Control

The race window while a race is on (`renderer/racecontrol.js`, wired in `race.js`: rcInit, rcDraw, rcMonitor; styles under `.rc-`). The Lane Desk
under it is unchanged. A Time Token Session keeps its tool bar.

- **The bar** (`.rc-bar`, sticky under the main menu): a 6 px **stripe in the colour of the flag** across the page (grey ready, amber lights, green,
  yellow, red, blue paused) and a soft tint of it behind the state. From left to right:
  - the race (name, length, track) as a small line, the **state** as a kicker in the flag colour and a title in Barlow (*Ready · Grid is set*,
    *Green flag · Racing*, *Yellow flag · Track call · lane 1*, *Red flag · Race stopped*, *Paused · Clock stopped*), one line of what is happening or
    what to do, and the status line of the race (`#msg`) under it;
  - the **clock** in 40 px Roboto Mono with laps to go;
  - the **controls**, whatever the layout has: one primary (Start, Resume, Start next), Pause, **Yellow** and **Red** outlined in their colour and filled
    while that flag is out, Stop as red text; each says its key (Space, Y, R, S); what the state cannot do is dimmed;
  - the timing status pill, an amber *Simulated* pill when simulated cars are on, and **Tools** (a menu with the tool bar of before: Simulated cars,
    Full screen widgets, Review laps, Announce summary, Back to Home).
- **A track call** (`.rc-call`): a card with a 6 px yellow edge, the lane number in its lane colour, *Track call · lane 1 · Anna* in Barlow, when it was
  called and on which lap, then **Resume racing** (primary), Penalty point (with a penalty system), Give a lap, Take a lap, Red flag, and a field for
  what happened (it goes in the log). Settling the last call takes in the yellow that the call raised; a yellow the Race Director raised stays.
- **The order** (`.rc-order`): the race as a timing tower: the place in gold, silver, bronze, the lane stripe, name and car, chips (*Call* yellow, *Pit*
  orange, *DQ* / *Out* red), laps, last and best lap in Roboto Mono (the fastest of all in purple), the gap as a red chip.
- **The race screen** (`.rc-mon`): the layout as a monitor, marked *On screen* in red, with **Hide · S · M · L** (remembered, `raceMonitor`) and full
  screen. It leaves the layout's own buttons out, as the second screen does (`Widgets.withoutControls`). S: the order two thirds; M: 5 to 4; L: the
  monitor full width above the order; Hide: the head only.
- **The default layout** has eight lanes: a header row with the names of the columns (*Pos, Driver, Lap, Lap time, Last lap, Best lap, Gap*), then a row
  per lane (a lane colour and seven cells without a title of their own).

```css
html .rc-bar{position:sticky;top:61px;z-index:30;margin:-20px -20px 14px;border-bottom:1px solid var(--line)}
html .rc-bar .rc-flag{height:6px;background:var(--rc)}
html .rc-bar .rc-in{display:grid;grid-template-columns:minmax(280px,1fr) auto auto auto;background:linear-gradient(90deg,color-mix(in srgb,var(--rc) 13%,var(--panel)),var(--panel) 45%)}
html .rc-bar .rc-ctl .btn.rc-yellow.on{background:#f5c518;color:#1d1600}
html .rc-call{border-left:6px solid #f5c518;background:color-mix(in srgb,#f5c518 9%,var(--panel))}
html .rc-row{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:14px}
html .rc-tr{display:grid;grid-template-columns:34px 5px minmax(0,1fr) auto 50px 64px 64px 84px}
```

---

## Chequered Flag

The screens after a race (`renderer/raceover.ts`, wired in `race.ts`: roStart, roBreak, roOver; styles under `.ro-`). Remade in December 2026 to be
**read from a few metres away**. The race page is hidden while one is shown.

- **One screen, nothing scrolls**: three rows, the band, one subject, the bar. Only a list with more rows than fit scrolls (Grid: more than about 22 cars).
- **Sizes in one unit.** `--ro-u` is a 1920th of the width of the screen (less when the window is low); every size is so many `--ro-u`, never pixels, so it
  looks the same at 1280 and at 4K. A list works out the height of a row itself (`--ro-h`: the room divided by the rows, 46 to 150 u); names are 0.72 of
  it, gaps and times 0.6. On a 1080p screen a name is about 73 px high with 6 cars and 43 px with 20.
- **A full grid** (Grid, `TWO_COLUMNS`): from 12 cars on a list stands in two columns (`.ro-two`, `.ro-sts`), down the left one first, rows of 48 u or more,
  without the helmet and the slot car. 20 cars fit; beyond about 22 the list scrolls, the page never. The standings of an event with more than five columns
  between the name and the total stay one list that scrolls.
- **The car is its number on its colour** (Grid, `Cars.roundel`, with the pattern from car 21): on every row, on the winner's helmet, in the photo finish, the
  race story and the line-up. The eight helmets come again from car 9, so a helmet never stands without the number.
- **The band** (`.ro-hero`, 256 u): a chequered strip, one line of what and where (24 u), the headline up to 168 u with the name in ink and what it did
  in grey (*Kim wins*, *Kim wins & leads*, *Heat 2 next up*), **at most three facts** (`.ro-chip`: a small name over a figure of 60 u, with a thick edge:
  purple the fastest lap, gold a record, pink the championship), the helmet and number of the winner's car. The band is in the winner's car colour. A
  championship has a line of its own above what and where. A name longer than 14 letters is shortened in a fact (*C. Montgomery*), never in the result.
- **A row says what you need from a distance**: the place (gold, silver, bronze), the car's number, the helmet, the name with the slot car in small type, the gap
  (the winner: the time, or the laps in a race by time), the best lap (purple: the fastest of all). No laps and no total time of the others.
- **The subjects** (`.ro-view`, one at a time; buttons `.ro-tabs` on the right of the bar): *Result*, *Title fight*, *Photo finish*, *Race story*; in a
  break *Next heat* (the line-up and the first four of the standings, with the number of the car they race next; up to eight cars
  large tiles with number and helmet, above that small ones, four on a line; on Carrera *Program the field* takes the place of the standings until it is done), the last heat, *Standings*, *The heats*; *Changes* when the review
  changed something.
- **The bar**: the actions you need at once, the seldom used ones under *More*, what was saved, the subjects. These are for the person at the desk: 18 u.
- **The race story**: the lines 10 u thick (the winner's 17), every car and name at the end of its line in place of a legend, the moments beside it. A big
  field: the lines of the first 12.
- **The second screen** (`.ro-tv`): the same without buttons, on 1920 × 1080 zoomed to the window, with the line along the bottom. The subjects take turns:
  12 seconds each, the first one 24. A list with more rows than fit goes up and down by itself.
- **The looks** (`raceoverthemes.css`): a theme sets colours, fonts and the shape of a plate, **never a size** (`--f` is the size the screen gives a text;
  `--nk` makes names a little smaller in a wide font). Endurance: white plates on navy. Heritage: navy and paper places (the round plate is the car's), typewriter figures. Night
  Race: neon outlines. Grand Prix TV: black plates, the winner's place white.

```css
html .ro-screen{--ro-u:min(calc(100cqw/1920),calc(100cqh/1020));display:grid;grid-template-rows:auto minmax(0,1fr) auto}
html .ro-tower{--ro-h:clamp(calc(46*var(--ro-u)),calc((100cqh - (var(--n) - 1)*var(--g))/var(--n)),calc(150*var(--ro-u)))}
html .ro-nm b{--f:calc(var(--ro-h)*.72*var(--nk));font:italic 800 var(--f)/1.1 var(--ro-hb)}
```

---

## Race Report PDF

The race on paper (`renderer/racereport.js`, put together by `Report.sessionHtml` in `renderer/report.js`; the fonts and the wordmark are put in by
`pdfAssets` in `main.js`). A4 portrait, 10–11 mm margins, 8.6 pt body: dense, as a club sheet is. The page is white either way, and colour is only in
thin lines and pale tints. Looked at what clubs post on the forums (SlotForum, SlotRacer, SlotBlog, HomeRacingWorld, the BSCRA sheets): the order and
total laps, the margins, the best lap and **its lane**, the fastest lap of the night, the laps per lane, the heats, and the stories (offs, a newcomer
improving, the strongest finish).

**Page one**
- **The head**: a 3 pt accent rule, *Race report · Race* as a kicker, the race name in Barlow Condensed bold italic 25 pt, the meta line; on the right
  the SlotForge wordmark and a date tile (the day in Barlow, the month small). A **checkered strip** under it.
- **The podium**: three cards (second, winner, third; the winner wider), a 3 pt top and a place tile in gold, silver and bronze, the name in Barlow,
  the car, the laps in mono and the gap (or the best lap of the winner).
- **Results**: a Race Sheet (the heads small capitals over a 1 pt rule, zebra rows, the place in Barlow in its podium colour, **the lane colour as a
  bar on the left** of every row).
- **Race notes**: tiles with an icon and a 2.4 pt accent edge: fastest lap (who, the time in purple, the lap and lane), winning margin, closest fight
  (not the winner's), most consistent, fastest lane (the lowest median), strongest finish, offs, out of the race.
- **Laps per lane**: a row per driver, a column per lane (a lane disc in its colour): the laps and the best on that lane, the fastest on every lane in
  purple, *Lane best* under it. Beside the notes with up to four lanes, under them with more.
- **The race lap by lap**: the place of every driver after every lap (P1 on top), a line per driver in its lane colour, the names in finishing order in
  a column on the right; who led, and how many laps.
- Then the heats (cards in two columns), the driver swaps and the tyre stints.

**A page for every driver** (one page, never more: a page is 275 mm high and what does not fit is cut)
- **The head**: the place in a 44 pt tile (gold, silver, bronze or plain), *Driver report · 2 of 6*, the name in Barlow 23 pt, the car, the team, the
  lane disc; the race on the right.
- **Six tiles**: laps, best lap (purple; the lap and lane), average, median, spread, the gap behind the winner (or *Winner*).
- **Every lap**: the chart of Scrutineering on paper: every lap left to right, faster higher, the median dashed, the best lap a purple dot, an off a
  pale red column with an ×, a pit stop a triangle, **the lane of every lap as a strip** along the bottom with its number.
- **Per lane** (the disc, laps, best, average), **Through the race** (start, middle and end: the average and best, and ▲ how much faster the end was),
  **Lap spread** (a histogram of the clean laps, the fastest bar purple).
- **Place lap by lap** and **Gap to the leader** (two small charts), for a race without heats.
- **The heats** of the driver (place, laps, lane), and a **note line** with the best three laps, the offs, the pit stops, the penalties and who was
  ahead and behind.
- **The lap sheet**: every lap in narrow columns (4 to 12, as many as the laps need), the best purple on a tint, an off struck, a pit lap in italics;
  past 240 laps the ten fastest and the ten slowest.
- Every lap time (the table at the end) is a choice in Export to PDF, off to begin with.

**Colour or Monochrome** (Export to PDF › *Print in*, remembered): Monochrome sets every colour to black and greys: a lane is an outlined number, the
best lap is bold and underlined, the podium tiles are outlined (the winner's thicker), the lines of the race lap by lap are told apart by their
dashes, an off is hatched, the lane strip alternates dark and light grey.

```css
body { font: 8.6pt/1.35 "Segoe UI", Arial, sans-serif; --a: #e5484d; --best: #7c3aed; --gold: #d4a400; --silver: #9aa4b2; --bronze: #c9824f; }
h1 { font: italic 700 25pt/1 "SF Barlow", "Barlow Condensed", sans-serif; text-transform: uppercase; }
.rp-check { height: 5pt; background: repeating-conic-gradient(#15181d 0 25%, #fff 0 50%) 0 0 / 5pt 5pt; }
.rp-class td:first-child { box-shadow: inset 2.4pt 0 0 var(--c, transparent); }
.rp-dpage { break-before: page; height: 275mm; overflow: hidden; }
```

**The other prints** use the same page (`RaceReport.printDoc`: the style sheet, Colour or Monochrome, portrait or landscape): the head (accent rule,
kicker, the title in Barlow, the date tile, the wordmark) and the checkered strip, a footer line.
- **Heat list** (landscape): a Race Sheet with a column per lane, the lane disc before *LANE 1* (a ring in Monochrome), the heat in Barlow with an accent
  edge, zebra rows, the result of a raced heat, or a dotted line to write the winner on.
- **Championship standings** (landscape): the first three as podium cards (Leader, Second, Third, the points), the table with the place in its podium
  colour, the leader's row tinted, the points in mono, a dropped result struck, a fastest lap bonus in the championship colour (underlined in Monochrome).
- **Racing rules**: the club's own page, so no wordmark and no credit: the club's formatting with headings in Barlow (h2 with an accent edge), red list
  markers, a quote as a tinted note.
- **QR code of Live Race**: the code in a card with a dark double edge, the address in mono, three numbered steps (open the camera, point it at the code,
  follow the race live).
- **App Settings › General › Units › PDF prints**: Colour or Monochrome for every print (the same choice as *Print in* of Export to PDF).

## Update Window

The update check of every SlotForge app, copied as it is from Circuit (`update-check.cjs`, `renderer/update-ui.js`, `renderer/update-window.css`; how it
works and what it may never do: `docs/update-check-handoff.md`). Once at the start, a newer version opens a [Workshop Window](#workshop-window):
*UPDATE AVAILABLE* as a trail, **Timing 2.4.0** in Barlow, a lead with an accent line (*You have version 2.3.0*), *What's new* (at most six lines from
the release notes), a sheet of *Your copy*, *Released* and *Download* (the file of this copy and its size), then **Skip this version** and **Download**
on the right. Downloading shows a bar in the accent colour and Cancel; when it is done, a green line *Saved in Downloads* with how to install this
copy, Close and **Show in folder**. Nothing is run or installed. **App Settings › General › Updates and help › Updates**: a Settings Sheet with this
version, the newest version as a pill (green: the latest; amber: a new one), last checked, Check when Timing starts (packaged copies), Check now, and
a button for the window when there is a new version; its messages in a line under it.

Timing adds only the basics Circuit's window sits on that it names differently (the dialog heading and actions rows, the quiet ✕ button, the
focus and success colours, the numbers font, the pills good and needs), in `styles.css` under "Update window".

## Parc Fermé

Choosing a car (`renderer/paddockbrowser.js`, **Browse cars** on Home). A [Workshop Window](#workshop-window) with a **sticky head** (eyebrow
Parc fermé, the title, a round close button), then **one [Control Strip](#control-strip)**: the car source as a [Gear Selector](#gear-selector)
(Slotcar library / Dealership cars), the search with a magnifier, Connection settings and Refresh. The cars are small
[Garage Cards](#garage-card): the picture across the top on a soft spotlight (a car outline when there is none), the name in Barlow, the maker and
class, a chip for its state (Not yet linked, Available offline…), and **Select car** at the foot (red on hover). The Dealership connection inside
is a [Folder](#folder) whose fields are Settings Sheet rows: a status pill, then a row per field, the buttons in a foot row. A car **without a picture**
takes one of ten clearly different colours from its model (`--h`; the same model of another maker gets the same colour), so a page of them is not
all grey. The Dealership's own message (offline…) shows only on the Dealership tab, and as a quiet grey note while it is only offline.

```css
html dialog.paddock-dialog>header{position:sticky;top:0;z-index:5;padding:16px 22px 14px 24px;border-bottom:1px solid var(--line)}
html .paddock-browser .pb-toolbar{display:flex;gap:8px;padding:7px;border:1px solid var(--line);border-radius:11px;background:color-mix(in srgb,var(--bg) 40%,var(--panel))}
html .paddock-browser .pb-cars{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}
html .paddock-browser .pb-car{display:flex;flex-direction:column;padding:0;border-radius:12px;overflow:hidden}
html .paddock-browser .pb-car>img,html .paddock-browser .pb-car>.pb-car-placeholder{width:100%;height:118px;object-fit:contain;border-bottom:1px solid var(--line)}
```

## Pit Lights

Lane Check (`renderer/sensortest.js`), for hardware with its own pit sensors (the Arduino Nano). Once the lanes are done, a box (`.lc-pits`) under the
lanes says *A pit sensor lights up when a car is on it. Click a light to choose its lane.* Then a row of tiles (`.lc-pitsensor`), one per pit sensor
(at least as many as the race has lanes): a small round light, *Pit sensor 3* and its lane (*Lane 2 · seen*). A sensor that a car covers lights amber
for a moment (`.lc-lit`, *Lit up just now*) and is picked (`.lc-sel`, accent outline). Under the tiles a bar (`.lc-pitpick`): *Pit sensor 3 is for*,
a button per lane (the current one filled) and *Saved at once · the race uses it*. Choosing a lane that another sensor had gives that sensor this
sensor's old lane, so every lane keeps one sensor. The map is the setting `abPitMap`; the race reads it too (before 2.4.0 the race used sensor n = lane n
while Lane Check used the lane sensor order).

```css
html .lc-pitsensor.lc-lit .lc-pitlight{background:radial-gradient(circle at 40% 35%,#fde68a,#f59e0b 60%,#b45309);box-shadow:0 0 14px rgba(245,158,11,.6)}
html .lc-pitpick{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:10px;padding:10px 12px;border:1px solid var(--line);border-radius:9px}
```

## Editor Panels

The two panels beside the canvas of the **Layout Editor** and the **Leaderboard Editor** (row designs): `renderer/editor.js` (the palette `folder`,
`sideHtml` with its head, `ARR_ICON`, `foldSideHints`), styles under `.pal-`, `.ed-insp`, `.insp-`, `.arr-i`, `.hint-more` at the end of `styles.css`.

- **The widget list** (left, `.ed-pal`) is a [Paddock Rail](#paddock-rail): *Find a widget*, then *WIDGETS* (and *YOURS* above Custom) in small
  spaced capitals; each folder is a row with its name in Barlow, how many widgets it holds in Roboto Mono and a chevron; the open folder has the
  accent mark on its left. The widgets are quiet rows (`.pal-it`, 13 px) that show a **+** under the pointer, not grey buttons.
- **The head of the settings** (`.ed-insp`): the kind in Roboto Mono caps (*PER LANE · DRIVER*, *ONCE ON SCREEN · RACE*, *ROW CELL · …* in the
  Leaderboard Editor, *SELECTION* for several), the name in Barlow, and the **lane as eight buttons** (`.insp-lanes`, the chosen one with the accent
  edge). The Lane list is still there, hidden, and a button sets it, so the lane works as before.
- **The settings folders** (`.sidegroup`) are [Folders](#folder): Barlow title, the group's icon, a chevron, the accent mark when open. A section in a
  folder (`.ws-section`) has no coloured box any more: its name in small spaced capitals, then its rows.
- **Slim rows**: a setting with a small control (a list, a number, a colour) has the name on the left and the control on the right; a long control
  goes under its name. Rows are divided by thin lines.
- **The arrange tools** are small pictures in a sunken strip (`.arr`): Align left / centre / right and top / middle / bottom, Spread across / down,
  the four Layer moves; their words are the tooltip. Mirror keeps its words.
- **Explanations** show one line (a note two) and *More* opens the rest (`.hint-more`, accent); measured when a folder opens.

```css
.pal-t{font:italic 700 15px/1.15 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase}
.pal-n{font:500 11px 'SF Roboto Mono',Consolas,monospace;color:var(--muted)}
html .ed-pal .palgroup[open]>summary{border-radius:0 8px 8px 0;box-shadow:inset 3px 0 0 var(--accent)}
.insp-lanes>button[aria-pressed="true"]{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 14%,var(--panel))}
html #side .sidegroup[open]>summary{border-bottom:1px solid var(--line);box-shadow:inset 3px 0 0 var(--accent)}
html #side .field{display:grid;grid-template-columns:minmax(0,1fr) auto;border-top:1px solid color-mix(in srgb,var(--line) 70%,transparent)}
html #side .arr{display:inline-flex;gap:2px;padding:2px;border:1px solid var(--line);border-radius:8px;background:var(--bg)}
html #side .hint{-webkit-line-clamp:1}
```

- **Settings by task (2026-12):** after Arrange, seven folders: *Content* (the widget's own style first: Clock style, Light style; then what
  it shows, pictures), *Text* (title, sizing, colour, fonts, alignment, number format), *Look* (theme with touches and slant, background,
  border, accent stripe, shape and depth, spacing), *Effects* (Lane light: trail, wash, outline; Neon glow; text outline and shadow), *Race
  states* (race-state colours, Lap Highlights, rules), *Saved styles* (styles, reuse). A closed folder shows what is set in it as chips
  (`.sg-chip`; a setting of the widget's own warm, `.sg-own`, and a dot on the folder). One folder open at a time. *Find a setting* at the
  top shows only the sections that match. A short choice (up to four short words) is a row of buttons (`.seg-btns`) over its hidden
  drop-down. An effect is one line: the switch, its strength, its percent and ⋯ for its details; its explanation is the switch's tooltip.

## Choice Rows

In a [Settings Sheet](#settings-sheet), a row that holds **only a radio button** is one big button: the whole row picks it, the chosen row is tinted
with a filled accent ring. When a choice has few short options (the DS unit: DS-030 … DS-0045) the rows stand **side by side as tiles** (six in a
row, three on a narrower window). In the Double Rail, **signs as icons** (⌁ ◉ ⇄ ≋ …, used by the hardware pages) are drawn as the line picture that
means the same, and the **Parallel Port** page joins the Double Rail like the other interfaces: its sections are in the side list, its own list and
title card step aside, its section titles are the same Barlow headings, and its *By lane / Pin map* switch is a Gear Selector.

```css
html .ss-sheet>.ss-row:has(>.ss-ctl>input[type=radio]:only-child){position:relative;cursor:pointer}
html .ss-sheet>.ss-row:has(>.ss-ctl>input[type=radio]:only-child)>.ss-ctl>input{position:absolute;inset:0;opacity:0}
html .ss-sheet>.ss-row:has(>.ss-ctl>input[type=radio]:checked){background:color-mix(in srgb,var(--accent) 9%,transparent)}
html .ss-sheet:has(input[name=dstype]){display:grid;grid-template-columns:repeat(6,minmax(0,1fr))}
```

## Fight Night

Head to head on Home when **two** drivers are on the grid (three or more keep the Rivalry table). It replaces the face-off of 2.4.0. The top of
the card is split on a slant in the two **lane colours** (each 62 % over a near-black), with the card title in white on it. Each side has the driver's
picture as in the lanes (their own, else the helmet of their lane) in a ring, the name in the condensed italic and *Lane 1* in mono. The score sits in a
**badge** in the middle (the page background, a thin white edge) with *All square* or *Anna leads* under it. Under the split, the **tale of the tape**:
Wins, Best lap, Podiums and On a run, each value at the outside, the label in small capitals in the middle, and two bars in the lane colours that meet
there; a bar is its share of the larger value (a time: the faster is the whole bar, and its value is purple). In a narrow cell (300 px or less) the helmets and the score are smaller and the tape keeps its values and labels without the bars.

```css
html .hm-fnv{height:clamp(130px,46%,200px);background:linear-gradient(105deg,color-mix(in srgb,var(--a) 62%,#11151b) 0 calc(50% - 3px),var(--panel) calc(50% - 3px) calc(50% + 3px),color-mix(in srgb,var(--b) 62%,#11151b) calc(50% + 3px))}
html .hm-fnsc{padding:6px 14px 7px;border-radius:12px;background:var(--bg);border:1px solid #ffffff26}
html .hm-fnt{display:grid;grid-template-columns:56px minmax(0,1fr) 84px minmax(0,1fr) 56px}
```

## Timing Screen

Personal Bests for Drivers on the Grid when **two** drivers are on the grid (three or more keep the timing tower list). Two tall columns,
each a gradient from its lane colour into the card, with a thin line between them: in a dark theme from the lane colour 58 % over #11151b into #171b22
with light text; in a **light theme** (light panels, `data-header-brand-ink="dark"`, also a light Custom theme) from the lane colour 24 % over the
panel into white, with dark text, a white gap badge and a darker purple. Each column, centred: the driver's picture in the Fight Night ring, the name in the
condensed italic, *Lane 1* in mono, the best lap in 38 px mono (the faster in purple), the car and *set 7 Nov*, and a chip: *track record* in purple or
*+0.193 to the record*. The **gap** between the two sits in a badge at the top between the pictures (*0.000 dead heat* when equal; none when one has
no lap yet). In a narrow cell the pictures, names and times are smaller and the badge moves to the bottom.

```css
html .hm-grid .hm-cell>.card.hm-ts{padding:0;color:#eef1f5;background:linear-gradient(180deg,color-mix(in srgb,var(--a) 58%,#11151b),#171b22 74%) 0 0/50% 100% no-repeat,linear-gradient(180deg,color-mix(in srgb,var(--b) 58%,#11151b),#171b22 74%) 100% 0/50% 100% no-repeat,#171b22}
html .hm-tsx .t{font:700 38px/1 'SF Roboto Mono',Consolas,monospace}
html .hm-tsg{position:absolute;left:50%;top:22px;transform:translateX(-50%);border-radius:10px;background:#11151b}
```

## Photo Finish

A subject of the **Race over** screen ([Chequered Flag](#chequered-flag)), also on the second screen, for a race by laps or time (not by points, not
Time Tokens or Solo, not Event over). One row per car in finishing order, as high as the rows of the result (Grid: the first 12 cars, then *and N more*): the place, the car's number, the name, the gap in seconds
small and the distance large in amber, then the track with the car as a block in its colour with its number, and a dashed line to the
chequered **finish line** that runs through all rows. The distance is the gap in time at the car's own speed on its best lap, from the length of the
lap (metres, or feet and inches). A car more than a lap away, a lap or more down, or out of the race is dimmed, without a car. Beside the title: who
beat whom by how much, and the length of a lap. A track without a length shows the time only.

## Driver Page

In **Database → Results and Records** ([Record Book](#record-book)), a driver's page in place of the book (it was a window): *Full history*, a top-3
card and a rival on the page open it, a **Record book** button goes back. A **hero** 16 px round with the helmet (96 px), a kicker *Driver · results and
records*, the name in the condensed italic 46 px upper case, and a line *Racing since · last raced · cars · tracks*; the background runs from the
driver's colour (38 % over #11151b) into the panel dark, with thin diagonal lines; *Open in Drivers* on the right. In a light theme it runs from the
colour at 24 % into the panel, with dark text. Under it **tabs** (13 px, the chosen one with a 2 px line in the driver's colour): Overview, Cars,
Tracks, Head to head, Every race, each with its count.

Overview: seven [Record Book](#record-book) tiles with a small line under each (*46 % of races*, *9.6 km*, the track of the best lap); the **form**
line in the driver's colour next to **Highlights** (first race, first win, longest winning run, track records held, the car with most wins), each
with a 26 px icon tile in the driver's colour; the **cars** as cards (a 92 × 52 picture: the car's photo, else its Garage drawing on its colour; the
name in the condensed italic; *raced 14 Mar – 6 Nov*; a 4 px bar for its share of the races; races, wins, podiums and laps; the best lap on every
track, in gold when it is the track record; *Most wins* in a gold pill when one car has the most); **Tracks** (races, wins, average place, best lap
and its car, the gap to the record or *record*, *Take out…*) next to **Head to head** (a bar in the driver's colour over red for ahead and behind);
the last 8 races. Every race lists them all with the car and lane, filtered by car with chips, *Save as CSV…* in its head. Lap times are purple,
records gold; in a light theme a darker purple (#7c4dff) and gold (#a87500).

```css
html .dv-hero{background:linear-gradient(100deg,color-mix(in srgb,var(--dc) 38%,#11151b) 0%,#141922 55%,#171b22 100%)}
html .dv-car .top{display:grid;grid-template-columns:92px minmax(0,1fr);gap:12px;align-items:center;padding:12px}
```

## Light themes

The dark **tracks** behind groups and switches (Pit Wall groups and lights, the Gear Selectors of Parc Fermé and the Parallel Port, the phase pills)
and the **unlit lights** of Start Lights and Lane Check are tokens that follow the theme. In Light, Ocean and a light Custom theme the track is a
thin ink tint and an unlit light is a soft grey, not a black dot.

```css
:root{--sf-track:rgba(0,0,0,.22);--sf-lightoff:#1b1f25;--sf-lightoff-ring:color-mix(in srgb,var(--panel) 70%,#000)}
:root:is([data-theme="light"],[data-theme="ocean"],[data-tone="light"]){--sf-track:color-mix(in srgb,var(--ink) 7%,transparent);--sf-lightoff:#d5d9df;--sf-lightoff-ring:color-mix(in srgb,var(--ink) 8%,var(--panel))}
```

## Finishing Touches

```css
/* file pickers as secondary buttons */
:where(#view,dialog) input[type=file]{font-size:13px;color:var(--muted)}
:where(#view,dialog) input[type=file]::file-selector-button{margin-right:10px;min-height:30px;padding:0 12px;border:1px solid transparent;border-radius:7px;background:color-mix(in srgb,var(--ink) 9%,var(--panel));color:var(--ink);font:400 13px "Segoe UI",system-ui,sans-serif;cursor:pointer}
:where(#view,dialog) input[type=file]::file-selector-button:hover{background:color-mix(in srgb,var(--ink) 14%,var(--panel))}
/* thin scroll bars in the theme */
*::-webkit-scrollbar{width:11px;height:11px}
*::-webkit-scrollbar-track,*::-webkit-scrollbar-corner{background:transparent}
*::-webkit-scrollbar-thumb{border:3px solid transparent;border-radius:8px;background:color-mix(in srgb,var(--ink) 22%,transparent) padding-box}
*::-webkit-scrollbar-thumb:hover{background-color:color-mix(in srgb,var(--ink) 34%,transparent)}
```

Numbers: round lengths to at most 2 decimals (`28.45 m`), and keep a number with its short unit on one line (`5 s`, `10 L`).

---

## How to adopt

For a Claude session restyling another SlotForge app:

1. **Tokens first.** Map the app's colour variables to [Graphite](#graphite). If it has its own names, alias them
   (`--panel:var(--card)`), don't rewrite every rule.
2. **Fonts.** Copy the three font folders and the `@font-face` rules, then add the [Type Trio](#type-trio) title rule.
   Exclude anything users write or design themselves (rich text, layouts, widgets).
3. **Buttons.** Paste [Pit Buttons](#pit-buttons). Find the app's buttons (`<button`, `.btn`, `.button`) and give each a kind:
   the one main action per screen is `primary`, occasional tools are `ghost`, delete and remove are `danger`, square glyph buttons are `icon`
   (with `aria-label`). Remove old raised or gradient button styles that would fight it.
4. **Windows and folders.** Paste [Workshop Window](#workshop-window) and [Folder](#folder). Check every dialog: title as the first
   `h3`, buttons in the last `.row` (main button first in the markup), no coloured top bars.
5. **Pages.** A page with more than ~4 sections gets a [Paddock Rail](#paddock-rail). Lists of things get a
   [Control Strip](#control-strip) and [Garage Cards](#garage-card) (with pictures) or [Entry Cards](#entry-card) (without).
   Put a [Page Note](#page-note) under titles where people need to know what the page is for.
6. **Specificity.** Load this CSS after the app's own, or scope it (`#view`, `html …`) to win. Prefer `:where()` for base rules.
7. **Check by eye** at 1600 px and at 900 px wide, in a dark and a light theme, and check that the app's tests still pass:
   tests that look for old class names or old texts need updating, not the new look reverting.

---

## Light Styles

The Start Lights widget's *Light style* (`Widgets.LIGHT_STYLES`, `opt.lightStyle`, Appearance › Light style, beside Clock style). Each
style is one picture (`.slsvg-<style>`) that scales to the widget, drawn in the colour of the race state (the widget's colour for that
state; the countdown in red), with the lights coming on one by one in the countdown as before. A picture set wins over the style.

- **Original:** the round lights of before (the themes colour them).
- **Gantry:** two lamps per light in black housings hung from a grey beam; a lit lamp glows with a highlight.
- **LED cluster:** every light a black pod filled with small LEDs in a honeycomb; lit LEDs glow.
- **Light bar:** five rounded segments in one black strip; a lit segment glows with a sheen along its top.
- **Neon rings:** a dim ring when off; lit, a bright ring with a glowing core.
- **Classic bulbs:** chrome bezels around glass bulbs with a highlight; lit, the bulb glows warm in its colour.
- **Tower:** the five lights one above the other in a black housing, for a tall, narrow widget.

## LED Board

A Race Clock widget style (*Clock style › LED board*, `opt.style: 'led'`): the time as glowing dot-matrix figures on a black board, like the big
scoreboard beside a track. The board covers the widget's own surface, transparency and background highlights (it is the style); the title stays on it, above the time, in a light grey (`--muted` on the board).

- **The figures:** Roboto Mono 700, sized to the widget (`--rc-led-size`, by `Widgets.fitClock`, below the title when it is shown: `--rc-led-top`), a glow
  of their own colour, and a fine grid of dark dots over them so they read as LEDs.
- **The colour:** red. While the clock follows the flags (*Follow flags*, the standard), green while racing and yellow under a yellow flag; paused,
  stopped and finished stay red. The LED colours are their own (`--clock-led`, `--clock-led-green`, `--clock-led-yellow`), the same in every theme.

```css
:is(.lw,.wc-standard).clock-led{--muted:#a3a9b3;background:#0b0c0e!important;background-image:radial-gradient(120% 140% at 50% 50%,transparent 55%,#000 100%)!important}
.rc-led{position:relative;display:flex;align-items:center;justify-content:center;width:100%;height:100%;overflow:hidden;padding-top:var(--rc-led-top,0px);color:var(--clock-led)}
.rc-led[data-flag=running]{color:var(--clock-led-green)}.rc-led[data-flag=yellow]{color:var(--clock-led-yellow)}
.rc-led-time{font:700 var(--rc-led-size,40px)/1 'SF Roboto Mono',Consolas,monospace;letter-spacing:.02em;white-space:nowrap;font-variant-numeric:tabular-nums;
  text-shadow:0 0 calc(var(--rc-led-size,40px)*.12) currentColor,0 0 calc(var(--rc-led-size,40px)*.35) color-mix(in srgb,currentColor 45%,transparent)}
.rc-led:after{content:'';position:absolute;inset:0;pointer-events:none;
  background:radial-gradient(circle,transparent 52%,rgba(0,0,0,.62) 58%) 0 0/max(3px,calc(var(--rc-led-size,40px)*.085)) max(3px,calc(var(--rc-led-size,40px)*.085))}
```

(Timing: `renderer/raceclock.css`, the markup in `Widgets.clockHtml`.)

---

## Statistics

A section of the Database under *Racing* (`renderer/database/statisticsview.ts`, the figures in `renderer/clubstats.ts`, the styles in
`renderer/statistics.css`): **Drivers, Cars and Tracks**. Everything is counted from the saved races and laps, as the Record Book counts them; Time Token
Sessions are left out (Token Records keeps them).

- **The picker:** a [Gear Selector](#gear-selector)-like switch *Drivers · Cars · Tracks* with the counts (`.st-gear`), then **the club** in a band with an
  accent wash (`.st-club`): six tiles (`.st-tile`, a label in 11 px caps, the figure in Roboto Mono 24 px, a name in condensed italic caps), then a search
  field and the order as a small switch (`.st-bar`), then a grid of cards (`.st-card`, 300 px and up): a 4 px stripe in the colour of the driver or car, the
  helmet, car or track drawn on a wash of that colour, the name in condensed italic caps, three or four small figures in a row (`.st-mini`) and a foot (the
  form as place chips `.fp`, or the record holder).
- **A page** (car, track): a back button, a [Broadcast Hero](#broadcast-hero)-like band in the colour of the car (`.st-hero`, the track's in blue) with
  *Open in Slotcars / Tracks*, tabs underlined in that colour (`.st-tabs`), seven tiles, then boxes two by two (`.st-two`, one column below 1100 px).
  A car: its form as a line of places (a win is a gold dot), highlights with gold icons (`.st-hl`), its drivers with a share bar (`.st-share`), its tracks
  against the record. A track: the record as it fell (every lap a grey dot, the record a gold step line, the record of now purple), the last four records
  (`.st-steps`), the lanes (`.st-lns`: each lane's average lap against the mean as a bar from the middle, green quicker, red slower, and a verdict in words,
  `.st-verdict`, amber when the lanes differ by 1.5 % or more), the fastest drivers as a timing tower (`.st-tower`), the cars with their best lap here.
- **A driver** opens the [Driver Page](#driver-page) here (its back button says *Statistics · Drivers*, or *Record book* when it came from there).
- **Colours:** record gold `#f2b33d` (light `#a87500`), lap purple `#b57aff` (light `#7c4dff`), quicker green `#3ecf8e` (light `#1e8a4c`), slower red
  `#ff8a8a` (light `#c23b3b`), all as `--st-*` on `.st`. The hero is dark in the dark themes and a light wash in the light ones.
- **Links:** a driver in the Record Book, and *Statistics* on the card of a slotcar, driver or track (a [Record Card](#record-card)), open these pages.

```css
.st-card{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:14px;background:var(--panel);overflow:hidden;position:relative}
.st-card::before{content:'';position:absolute;inset:0 0 auto;height:4px;background:var(--c,var(--accent))}
.st-hero{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:22px;align-items:center;padding:22px 26px;border-radius:16px;color:#fff;
  background:repeating-linear-gradient(115deg,transparent 0 14px,rgba(255,255,255,.025) 14px 15px),linear-gradient(100deg,color-mix(in srgb,var(--dc) 38%,#11151b) 0%,#141922 55%,#171b22 100%)}
.st-lns .st-lbar{height:10px;border-radius:9px;background:color-mix(in srgb,var(--ink) 8%,transparent);position:relative}
```

---

## Race Cards

The All-in-One widgets (`renderer/allinone.ts`, `allinone.css`), each a broadcast card in its widget theme. Seven are made of cells (*Cell
cards*, below): Car Card, Timing Bar, Driver Dashboard, Pit & Service, Strategy, Sector Bar and Best Sectors. The Race Overview, Head to Head
and the Sector Tower have a layout of their own, sized with `--u` times `--aio-k`, by shape (`data-shape`).

### Cell cards

Read from a few metres away: no heading, no small second lines, no empty room.

- **Cells** (`.aio-cell`): the card is divided into tiles that fill it out to the widget's edges. A cell is a container of its own: its value
  (`b`) is as large as its height and its number of characters (`--n`) allow; its label (`small`) sits in the corner and never moves the value.
- **A layout per shape** (`PLANS`: wide, standard, square, tall, from the widths in `CUTS`), as rows and columns with weights. A cell that is
  not there leaves its room to its neighbours, so any choice of values fills the card.
- **The user chooses the values** (`SLOTS`, `CHOICES`: *Large value*, *Second value*...). The large one is `.aio-hero`.
- **Kinds of cell:** a figure; a word (`.aio-word`); with a thick bar along the bottom (`.aio-bar`); a tile with its urgency as a coloured
  edge (`.aio-tile`, `.aio-st-ok`, `-warn`, `-bad`); what to do next filled with that colour (`.aio-act`); the place (`.aio-place`); the
  driver (`.aio-who-cell`, a long first and last name on two lines); a sector in its Timing Colour; a state (`.aio-state`, black and amber).
- **A state only when it says something:** In pits, Retired, Finished, Disqualified. No *Live* badge.
- **Grid, the sector cards:** a cell for each sector of the track (1-12: one row, two from 5, three from 9 on a square card) and a slim cell with
  the car's roundel and driver (*Car and driver*, `.aio-ro`): it changes with the lead when the card follows the leader.
- **Looks are properties:** `--cell`, `--cink`, `--hero`, `--place`, `--gc` (a gap), `--num`, `--word`, `--small` and the width per character
  `--nw`, `--ww`. A text colour of the user's own (`data-own`) replaces the theme's tiles by tints of it.
- **Classic:** darker tiles on the lane colour or the panel, Roboto Mono figures, Barlow Condensed names in italics, words upright.
- **Endurance:** white tiles with navy figures, the place on a navy plate (gold for the leader), a gold edge under the large value, the gap
  red, bars in blocks, Inter Black italic words.
- **Night Race:** dark glass edged in neon (*Neon edge*), figures as light (*Glow*), the large value magenta, the gap ice blue, Chakra Petch.
- **Heritage:** cream boxes ruled in navy ink (double with *Printed results sheet*), the place in a roundel, typed figures (*Typewriter*).
- **Grand Prix TV:** dark blocks, the place and the large value on white, the large value with the red edge, the gap yellow, Titillium Web.

### Widgets of their own made of cells

`renderer/widgetcards.ts`, drawn with `AllInOne.cells`: the same cells, looks and fitter (`data-cut`: the widths at which the shape changes).

- **Which:** Race Lap Counter, Race Info, Endurance Clock, Race Control Banner, Leaderboard, Heat List, Next Heat, Safety Car Target, Damage,
  Repair Timer, Car Failure, Balance of Power, Push & Save (badge and wear), Class, Class Position, Track Record, Stint Timeline, the buttons.
- **Only a placed widget is a card.** A cell of a row design, a part of a Widget Studio widget and the driver grid keep plain text.
- **No title:** the labels say what there is. A title the user types is the label of the first cell, or a row above a list.
- **A state fills its own cell** (`.aio-act`, in the colour the user chose for it), not the widget: the lane colour stays around it.
- **Drivers** (`.aio-driver`): the lane number on the lane colour, then the name; names of one list have one size (`data-g`), a long one two lines.
- **Leaderboard** (`.aio-lb`): `--rows` and `--em` give one text size for the board; the driver stands on the lane colour, the figures on tiles;
  Night Race floods each row with its lane colour, as its Race Flag.
- **Buttons:** an icon cell in the colour of the action, a word cell; an active flag fills both.

### The other cards

- **Race Overview** (remade): the race board. A flag block in the flag's colour (green; yellow or *Safety car*; red; *Final lap* white;
  *On the grid* blue; *Paused* grey; *Finish* chequered with the winner): slanted on the left of a strip, a band across a stacked card.
  The race (its name large, tags for the session type, the heat and the weather, the track), the countdown large (laps to go, time left,
  laps raced) with the race clock, the leader (avatar, name, the lead over P2) and the fastest lap of the race in purple, and a progress
  line with every car as a dot in its lane colour (the leader marked 1) and a chequered finish. Each part has a switch under Content.
  Classic: a slanted flag, Barlow italic, red; Endurance: the countdown on a white scoring tile with a gold edge; Night Race: the flag as
  light along the left edge, thin light figures, glowing cars with trails; Heritage: a painted flag with a pinked edge, the countdown in a
  red roundel, a lap-chart ruler. The board fills the widget out to its edges.
- **Head to Head:** two drivers (the fight for P1, P2 or P3, or two lanes), the one ahead on the left, each with the place, the avatar and the
  best lap; the gap large in the middle with who is closing (▼, the theme's warning colour) over their last three clean laps; under them a
  bar in both lane colours that meets where the gap puts it (`--aio-at`). Classic and Night Race wash both lane colours in from their sides.
- A card filled with its lane colour has its lane touches in its text colour (`--wfx-c`). Fonts chosen under *Fonts* win (`:where`).
- **The built-in layouts** (`Widgets.laneLayout`, chosen by `Widgets.defaultLayout(lanes)` for a race setup without a layout): two lanes, the
  Race Overview and the start lights across the top, a Driver Dashboard per lane, Head to Head under them; three or four lanes, four Driver
  Dashboards in a two-by-two grid; both in Night Race, without race controls (the race window and the second screen leave them out). Five
  to eight lanes keep the timing rows.

### Setting Lines

The settings panel of the Layout Editor (`renderer/widgetpanel.ts`, CSS in `widgetsettings.css`).

- **Folder** (`.sidegroup.sg-subs`): its icon, its name in Barlow, its state in a few words on the right (`.sg-state`, hidden while it is open).
- **Subject** (`details.ws-sub`, `data-sub="folder|name"`): one line of 40 px: the name on the left, how it is set on the right in the muted colour (`.sub-s`), an amber dot (`.sub-dot`, `#ffb000`) when the widget has a setting of its own there. One open at a time.
- **Setting** (`.ws-line` or `.field`): one line, name left, control right (a list 132 px, a number 74 px, a colour 40 by 26 px, a switch 34 by 19 px in the accent). Two to four short choices are a row of buttons over the full width. A main choice has no name of its own (`.ws-bare`): the subject says it.
- **More settings (n)** (`.sub-more`): under a dashed line, for what you seldom need. **Back to standard** (`.sub-reset`): underlined text, only when something was changed.
- **Words:** the plain name of what you see ("Round corners", "Never smaller than"), never the name of the system behind it. The full explanation is the tooltip. *As the theme*, *My own*, *Standard*, *None* mean the same everywhere.
- **Rules:** a kind with a few options of its own shows them directly, without subjects. What does nothing for the widget is left out; what depends on another setting shows when that one is on.

## Widget Themes

A whole look for the widgets of a layout, or for one widget of its own: the frame, the type, the numbers, the position and the lane colour
change; where a widget sits and what it shows do not. Timing: `renderer/widgetthemes.ts` (which theme a widget has, the classes and data it
gets, the leader and the fastest lap marked after a paint) and `renderer/widgetthemes.css` (the looks). Being fine-tuned on the branch
`widget-themes`; the previews are in `docs/ui-reference/widget-themes-2026-12/`.

- **Where you set it:** the layout's theme at the top of *Widget appearance* (the layout defaults; `layout.widgetTheme`); a widget's own under
  *Appearance › Widget theme* (`widget.theme`: empty follows the layout, `classic` is Classic on a themed layout).
- **A theme is a starting look; every setting changes it, as it changes Classic.** The theme's colours are the app's own tokens set on the
  widget (`--panel`, `--ink`, `--muted`, `--line`, `--accent`, by part: header, column name, lane row, then by kind), so Background (Theme,
  Lane or your own colour; solid, gradient or none; the opacity), Border, Transparency, race-state colours, design rules and the automatic
  text colour (`Frame.inkFor` reads the theme's surface) all work on a themed widget. The value's weight, italic and alignment are
  `--wt-weight`, `--wt-style`, `--wt-justify`, `--wt-align`, used when the widget has no choice of its own (Bold on = the theme's weight); the
  fonts when *Fonts* has none. Corners are always *Rounded corners*. Clocks with their own display (Digital, Pit Wall, [LED Board](#led-board))
  keep it.
- **Neon glow** (any widget, every theme, also Classic): *Appearance › Neon glow*, switches *Text*, *Border* and *Lane or accent stripe* and a
  *Glow strength* (10–100 %, standard 60; `widget.glow = { text, border, stripe, strength }`, classes `wg-text|border|stripe`, `--wg`). Each part
  glows in its own colour: the text in its colour (`text-shadow` in `currentColor`), the border in its colour as it is now (`--wg-border`, kept
  up to date by Frame, also a race-state colour; the glow takes the place of the depth shadow), the stripe in the stripe's colour (a
  `drop-shadow` on the stripe).
- **Effects** (any widget, every theme, also Classic): *Appearance › Effects*, three switches each with a strength (10–100 %, standard 60;
  `widget.effects`, classes `wfx-trail|wash|outline`, `--wfx-*`), in the lane colour (no lane: the accent; a widget filled with its lane
  colour: its text colour, `--wfx-c`):
  - *Light trail*: a glowing line under the text, fading to the right (`::after`); *Length* short, long or full width.
  - *Lane wash*: the lane colour bleeding in (`::before`, fades with the widget); *From* left, right, top or bottom; *Reach* a third, half or
    the whole widget. A car-number plate takes its place.
  - *Outlined text*: the value as a glowing outline (`-webkit-text-stroke` and a `drop-shadow`).
  A switch left out is the theme's: Night Race has the trail and the wash on names and the outline on positions (the standard strength is
  its look of before; a Night Race *Light trail* or *Glow* touch switched off before keeps them off).
- **Theme touches:** what is the theme's own is a switch of the widget (*Appearance › Theme touches*, `widget.themeExtras`; class
  `wt-x-<touch>`). Most are on to begin with and only `false` is saved; a few start off (`EXTRAS` 4th entry `false`; then only `true` is
  saved). Endurance *Italic*, *Car-number plate*, *LEADER*, *IN PIT / OUT LAP*, *Class band*, *Door-number plate* (off to begin with);
  Night Race *Cut corners*, *Neon edge*, *Neon diamond*, *Glow*, *LEADER*; Heritage *Italic race info*, *Number roundel*, *Lane mark*, *Pin-stripe frame*,
  *WINNING*, *Printed results sheet*, *Typewriter figures*, *Pennant*, *Stopwatch*, *Enamel lights*; Grand Prix TV *Lane bar*, *Leader on
  white*, *Race info plate*, *LEADER*, *IN PIT / OUT LAP*, *Logo tile*, *Place-change flash*, *Banner wipe*, *Glass blur*.
- **What a theme reads after a paint** (`WidgetThemes.decorate`, 2026-12): on every themed lane widget `data-wt-leadrow` (the leader's lane),
  `data-wt-pit` (`in`, `out`: the out lap), `data-wt-class` with `--wt-class` (the Multi-Class colour), `data-wt-flash` (`up`, `down` for
  1.2 s after the car gains or loses a place when it crosses the line).
- **Slant** (any widget, also Classic): *Appearance › Slant* (`widget.slant`: `left`, `right`, `both`, `none`; empty takes the theme's) and
  *Slant angle* (3–40°, standard 12). The side is cut with `clip-path` (classes `wt-slant-left|right|both`, `--wt-slant` = tan(angle) × h / w
  of the width, layout units being square); the value and title keep clear of it. Endurance slants the position (left), the gap (right) and
  the race info (both) unless a widget says otherwise. In the editor a selected slanted widget is not cut (its handles stay usable): the part
  the slant cuts away is shaded blue instead.
- **What a themed widget carries:** the classes `wt wt-<theme>`, `data-wt-k` (its kind), `data-wt-lane` (1–8) and `--lanec` (its lane colour,
  `Frame.laneColour`); a Position widget `data-wt-p` (its place), the fastest Best lap `data-wt-fast`. The page gets `wt-canvas-<theme>`.
- **Endurance** (GT3 / IMSA broadcasts): daylight rows on a deep navy board; a lane row is one white strip (every other column a shade darker,
  slanted at the end); the position on a navy plate (the leader on gold); the lane number on its lane colour as a car-number plate before the
  name; names in Inter Black italic capitals; times in dark Roboto Mono; the fastest lap on purple; the race info as a white slanted band.
- **Night Race** (2026-12, *a neon HUD on clear glass*): cut-corner panels (`wt-x-cut`: the top left and bottom right cut, `--nx`/`--ny`,
  the neon line drawn along the cuts by two gradients) of **clear glass**: a faint haze (`--nr-sheen`), a bright rim with a fainter bevel line
  inside, glints where the edge catches the light (`--nr-glint`), what is behind brighter and more colourful (`backdrop-filter` blur,
  saturate, brightness). The **neon edge** in the colour of the widget's kind (`--wt-tube`: the clock cyan #00f0ff, the race info and the
  fastest lap magenta #ff2bd6, the lights red, the flag green) bleeds into the glass from the edges. Lane widgets are slabs of one row: rims top
  and bottom in the lane colour, the lane colour rising from the bottom, the position with the lane tube on its left; the leader's row gold.
  The place a glowing numeral in a **neon diamond** of the lane colour (four corner gradients on the value; gold for P1). Names in capitals
  with the *Lane wash*; gaps cyan. Chakra Petch (`SF Chakra Petch`, bundled; also under *Fonts* as *Chakra Petch — techno*) for every
  figure and title. Leaderboard rows one glass slab with cut corners and the lane tube (`.rrow-wt-nightrace`). On the live screens a city at
  night behind: magenta, cyan and violet haze, out-of-focus lights, light trails, a neon grid along the bottom. All-in-One cards in Chakra
  Petch. Its start lights, flag and clock are its own (below).
- **Heritage:** a sixties race programme: cream paper with a printed dot and red and navy stripes along the bottom; enamel header plates with a
  pin-stripe frame (the race info on red); the rows a printed results sheet (a rule under every line, the column names over a double rule);
  the position in a white roundel ringed in the lane colour; names in tall condensed navy capitals; the fastest lap underlined in purple ink.
  (2026-12, *the official programme*) the lane widgets a white sheet (#fbf7ee) laid on the paper, a **dotted leader** from the name to the
  figures, the figures **typed** (Courier Prime, `SF Courier Prime`, bundled; figures only: lap times, gaps, laps, distances, points, the
  delta timers); the race info a **red pennant** with forked ends; the start lights **enamel bulbs** in brass rims; the flag inked; the Race Chart a hand-ruled lap chart (paper, blue
  ruled lines, red headings); the Lane Card a line of the entry list between double rules.
- **Grand Prix TV** (2026-12, a Grand Prix broadcast): dark glass panels (#15151e at 86 %) on a grey broadcast page; upright Titillium
  Web capitals (`SF Titillium`, bundled) with even-width figures, the position and the name Bold, figures SemiBold; the race info a white plate
  with a red (#e10600) edge on the left; the leader's position on white; a thin upright lane bar before the name; the fastest Best lap on
  purple (#a44bf5); the All-in-One headings white plates with the red edge. Touches: *Lane bar*, *Leader on white*, *Race info plate*,
  *LEADER*. The red is only an edge, never text.
- **Endurance, 2026-12:** *IN PIT* (red) and *OUT LAP* (navy) after the name; a class band in the Multi-Class colour beside the position;
  the door-number plate (white, framed in the lane colour; off to begin with); the Driver Dashboard's stint and next swap as a pit-wall line
  (`.aio-stint`); the **Endurance Clock** (`.enc`: *HOUR 3 OF 6* in a race over an hour, else the minute, or the lap in a race over laps; the
  time left; a bar from day into night) and the **Stint Timeline** (`.stl`: each team's stints, the one at the wheel outlined, who is next).
- **Grand Prix TV, 2026-12 cues:** the Logo widget as a dark tile with a red edge (the top of the tower, beside the race info plate); a row
  flashing green or red for 1.2 s when the car gains or loses a place (`data-wt-flash`); the banners wiping in from the left (0.35 s); the
  glass blurring the page behind it. Motion stops under *reduce motion*.
- **The theme's start lights, flag and race clock** (2026-12): Start Lights *Light style*, Race Flag *Flag style* and Race Clock *Clock style*
  have *The widget theme's own* (also what a widget without a choice of its own takes: `Widgets.lightStyleIn`, `flagStyleIn`, `clockStyleIn`
  with the widget's theme). Grand Prix TV: `gantry` lights (then the white *LIGHTS OUT* plate for 3 s, `lightsGoHtml`), the `chip` flag
  (`.fl3-chip`), the `gpplate` clock (`.ck-gp`, the race bar); Endurance: `ledbeam` (5 x 5 LED panels) or `scoreboard` lights with the count
  in the header (3 / 5, HOLD, GREEN), then *GREEN · GO*; the `band` flag (`.fl3-band`); the `scoring` clock (`.ck-sc`); Heritage: the `enamel`
  lights, then the *THEY'RE OFF!* pennant; the `cloth` flag (`.fl3-cloth`); the `drums` (`.ck-dr`) or `enamel` (`.ck-en`) clock; Night Race:
  the `neongate` lights (five tall glass prisms with cut corners, a lit one flooded with light and a white-hot neon line, the count in the
  header), then a huge *GO* on green prisms; the `flood` flag (`.fl3-nr`: the whole widget floods with the flag colour, `.lw:has(.fl3-nr)`,
  one big word and its call: GREEN, YELLOW, SAFETY CAR on yellow bands, RED FLAG, LAST LAP on white light, FINISH on a glowing chequer); the
  `trail` clock (`.ck-nr`: big neon figures, the race as a light trail filling to the finish, the time or else the laps; magenta,
  `.ck-final`, in the last 10 seconds or on the last lap). Classic keeps the look of before. The theme clocks are text the widget fits (an invisible figure, `.ck-pad`, keeps the plate's edge
  clear); only Digital, Pit Wall and LED board fit as clocks. Readable at a glance first: no dials.
- **The race results screen in a theme** (2026-12, `renderer/raceoverthemes.css`): the screens after a race (`RaceOver.overHtml`,
  `breakHtml`, `tvHtml`) get `rot rot-<theme>` on `.ro-screen` from `RaceOver.lookOf(settings.resultsLook, layout.widgetTheme)`
  ('follow', the standard: the race layout's theme; 'classic'; or a theme). The host (`.ro-host:has(>.ro-screen.rot-…)`) takes the theme's
  page and the screen's own colours and fonts (`--bg`, `--panel`, `--ink`, `--muted`, `--line`, `--accent`, `--ro-hb`, `--ro-mono`); the rest
  are the theme's touches: Grand Prix TV a white kicker plate with the red edge, upright Titillium capitals, P1 on white, square timing-tower
  rows, purple fastest lap; Endurance the white band for the kicker and the winner, square navy/gold position plates, white rows, the race story
  on a white card with the gold edge; Heritage a programme page (double rule, red pennant kicker, Barlow Condensed, Courier figures, number
  roundels in the lane colour, a WINNER stamp, a ruled lap chart); Night Race cut-corner glass with neon edges, glowing Chakra Petch, diamond
  places, glowing race-story lines. Customization › **Race Results Screen** (`renderResultsScreen`, `.rlk-*`): the looks as cards with a
  thumbnail, a preview of a sample race at 1600 px scaled to the page. The Results Wall tab keeps its settings under its new name.
  (2026-12, later) the title fight's points cards (`.ro-pc`), the standings tables (`.ro-st`, also at the heat break and Event over) and the
  award bar (`.ro-aw`) in each theme; a driver level on points says *Level*; a qualifying *takes pole*, a practice *is fastest* (`o.kind`,
  `ro-kind-*`; the Heritage stamp says POLE or FASTEST and sits on the helmet, `.ro-helm::after`).
- **Charts** (2026-12): the Race Chart and saved chart designs in each theme (widgetthemes.css `.lw.wt-* .race-chart`): Grand Prix TV a
  broadcast data graphic (white Titillium capitals, faint grid, red target line); Endurance italic capitals on the navy panel with a gold
  target line; Night Race Chakra Petch, cyan axis words, a magenta target line and the lines glowing; Heritage the ruled lap chart. The Chart
  Editor's preview has a **Widget theme** choice (preview only, `chart-themed`).
- **Widget Studio parts** (2026-12): a standard widget part has **Theme touches**, every theme's touch for its kind, off to begin with
  (`themeExtras['<theme>:<touch>']` on the block, `WidgetThemes.partLook`: `lw wc-part` + the touch classes, in the theme of the widget
  around it). A part is no panel of its own (widgetstudio.css) unless a touch that draws one is on; the live marks (leader, place change,
  pit, class) reach parts (`decorate`). A row with a themed part fills the widget's height (`.wc-row:has(>.wc-block>.wc-part)`), so P1 on white and the Endurance
  plates are as tall as the row; the place on a plate is sized by the plate's height (`58cqh`); the Endurance number plate on a name part is
  `60cqh` wide, the name indented `74cqh`. New Endurance touch **Position on a navy plate (gold for the leader)** (`posplate`, off to begin with) for parts and borrowers.
- **Touches from the other themes** (2026-12): any widget (Classic too) can switch on any touch of another theme for its kind
  (`extrasOf` lists them after the theme's own, off to begin with, saved as `themeExtras['<theme>:<touch>'] = true`; the class
  `wt-b-<theme>-<touch>` and `wtb wtb-<theme>`; a Classic widget that borrows gets the theme marks, `data-wt-k`, `--lanec`). Their look is
  `renderer/widgetborrow.css`, GENERATED from widgetthemes.css and allinone.css by `tools/gen-borrowed-css.cts` (the theme's rule without
  its theme class, the touch class doubled to keep its weight; the theme's custom properties on the widget itself, but not its fonts,
  weight, alignment, shadow or colours; no text colour on the value; a surface colour brings `--ink` that reads on it). The test fails when
  the file is out of date. *Tyre picture* and *Weather pictures* choose any theme's drawings in any theme (`WxW.lookOf`).
- **The theme's tyres, fuel and weather** (2026-12): drawn when there is no picture set (`WxW.tyreSvg` / `stateSvg` with the widget's
  theme: `THEME_TYRE`, `THEME_WX` in weatherwidgets.ts; `Widgets.fuelHtml` with `{ theme, laps }`: `FUEL_DRAW`, `.fuelsvg`). Tyres:
  Endurance the GT endurance wheel (compound arcs on the sidewall, ten-spoke centre-lock wheel, the brake disc glowing at its edge, the letter
  on a navy nut with a gold rim), Heritage the fitter's buff card tag (a stripe in the compound colour, the letter in Barlow Condensed, the
  name typed), Night Race a neon glass hexagon; Grand Prix TV and Classic the standard tyre. Fuel (*Fuel Bar style* › *The widget theme's
  own*, the standard now; Classic resolves it to Original): Grand Prix TV twenty white segments on dark glass with a red edge, red with BOX ·
  LOW FUEL; Endurance the white scoring band, ten navy cells, the gold edge, amber with PIT THIS LAP; Heritage a petrol sight glass with
  brass ends and E · ½ · F, red when low; Night Race sixteen slanted neon segments, cyan, magenta with PIT NOW. Low below the widget's
  *Warning colour below*; the laps from the fuel per lap. Weather: Grand Prix TV white pictograms (rain blue), Endurance navy tiles with the
  state on a white band with the gold edge, Heritage enamel roundels in brass rims, Night Race neon tube (sun gold, cloud cyan, rain magenta).
- **The Gap Line** (2026-12, any theme; Night Race makes it neon): every car on one line by its gap to the leader (`.gpl`), a car laps
  behind at the end, two cars closer than *Battle* seconds in a bracket with their gap.
- **The broadcast extras** (2026-12, for any theme): the lap colours `.llc-purple|green|yellow` (#b36bff, #2bd94a, #ffd600; one lap: the
  widget's text colour), the tyre ring (`svg.tyring`, the tyre's colour as the ring), the place arrow (`.pmv-up` green, `.pmv-down` red, after
  `.pnum`), the Race Control banner (`.rcb`: the state block in its colour, the message on white; last lap white on black), the Fastest Lap
  banner (`.flb`, the purple stopwatch block), the Driver Dashboard's
  last five laps (`.aio-hist`) and Head to Head's *Catch in* (`.aio-catch`, in the closing colour). The result card (race-over screen, *Save a
  result card*) is a 1080 × 1350 page in the Grand Prix TV look (`RaceOver.shareCardHtml`, saved as PNG by `png:export`).
- **The leader's empty gap** reads *LEADER* (Endurance, Night Race, Grand Prix TV) or *WINNING* (Heritage).

---

## Change log

Add a line here for every style change, so the other apps can follow.

| Date | Style | Change |
|---|---|---|
| 2026-11 | Broadcast Hero | New Home: header picture across the page, start bar rising into it, logo over the picture as an option |
| 2026-11 | Paddock Rail | Race Setup, Customization, Database and App Settings get side lists |
| 2026-11 | Type Trio | Barlow Condensed for all titles app-wide |
| 2026-11 | Pit Buttons | One flat button family with five kinds |
| 2026-11 | Control Strip | Database toolbar with search icon and icon pager |
| 2026-11 | Workshop Window, Folder | Dialog baseline (Add Track); Import from Circuit and Circuit design rebuilt to it |
| 2026-11 | Toggle Chips | View settings as switches |
| 2026-11 | Garage Card | Database cards: picture edge to edge, detail rows, bin in the foot |
| 2026-11 | Entry Card | System, rotation and championship cards share the race setup card; soft kind colours |
| 2026-11 | Tech Sheet | Race system windows: neutral header, Barlow name, calm side list, two columns, indented switch settings, no red titles |
| 2026-11 | Page Note | The explaining text under every Race Setup title as a box with lead, more and where-to-use |
| 2026-11 | Paddock Rail | "Choose systems…" became the dashed "Hide unused systems…" item at the end of the list |
| 2026-11 | Entry Card, Tech Sheet | Virtual Rival, Multi-Class and Resource Systems moved to cards and the Tech Sheet sizes |
| 2026-11 | Paddock Rail | The shell fills the window exactly (no small scroll); the side list runs to the bottom; the logo sits in the page corner |
| 2026-11 | Page Note | Every Customization page gets one; the old intro paragraphs moved into it |
| 2026-11 | Showroom Card | Leaderboard Editor (three sample drivers), Chart Editor (mini chart) and Widget Builder as cards with a real preview |
| 2026-11 | Entry Card | Audio sets as Entry Cards (voice, calls on, used by) |
| 2026-11 | Replay Monitor | New: Race Results settings in folders with a live, scaled preview of the Results Wall (2–8 sample drivers) |
| 2026-11 | Paddock Rail | Plugin Pages & Tools: the pages and tools in a side list; without any, one calm box with a button to App Settings › Plugins |
| 2026-11 | Pit Board | New: Layout, Leaderboard, Chart, canvas Widget, picture and audio set editors share one two-layer bar; page settings in one panel; widget search |
| 2026-11 | Widget Bench | New: simple text or picture widgets with kind cards, variables by subject, and the widget on a sample race screen |
| 2026-11 | Picture Bench | New: picture sets as drop-on tiles with a live preview and a fuel slider |
| 2026-11 | Tech Sheet | Audio sets: subjects in the side list, every call as a row with a switch, a call opens under its row, one search with filter chips |
| 2026-11 | Folder | The canvas Widget Builder's tinted folders became the calm Folders; its blocks are icon tiles that wrap |
| 2026-11 | Double Rail | New: App Settings › General as two side lists and a canvas, with Choice Tiles, switch rows, stat tiles and a name preview |
| 2026-11 | Double Rail | Every page of App Settings: the page's tabs and sections in the second rail, one section at a time; Help's topic list as the second rail |
| 2026-11 | Timing Tower, Rulebook | Personal Bests as a timing tower; Racing Rules as a document page with a grouped toolbar |
| 2026-11 | Settings Sheet | New: every page of App Settings as groups of slim two-half rows with one 30px control kit (switch, segmented choice, stepper, list, text, file, path, pill); no sliders, pictures framed by dragging, arrow keys and Position steppers |
| 2026-11 | Settings Sheet | The switch keeps its 34×20 pill shape when off; theme tiles stay tiles |
| 2026-11 | Help Reader | New: Help articles retypeset (one column, plain-words lead, calmer body, chips) |
| 2026-11 | System Sheet | New: every editor with a rail as one page of sheets; the rail jumps and follows the scroll; Tyre Wear regrouped into six sections |
| 2026-11 | Page Note | Also in the System Sheet editors and on the sections of App Settings |
| 2026-11 | System Sheet | Darker sheets and boxes; the page editors open as a window; Fuel, Penalty, Damage, Weather and Push & Save regrouped and reworded |
| 2026-11 | System Sheet | Balance of Power and Time Tokens: a card on the page, the editor as a window; padding for words inside a sheet |
| 2026-11 | System Sheet | Safety Car in four sections; More for long explanations; form labels; Resource tyre sets as rows; tables with the 30px kit |
| 2026-11 | Grid Slot | New: the lanes of Start a race on Home fill their card at every width, with the driver as a full-height portrait |
| 2026-11 | Grid Slot | Start a race stacks sooner (2 lanes below 1400px, 3 below 1650px, 4 below 1950px) |
| 2026-11 | Grid Slot | Up to 8 lanes in balanced rows (4, 3 or 2 a row by the width); a last row that is not full fills the width |
| 2026-11 | Grid Slot | The hairlines are only between lanes (no line beside Start a race) |
| 2026-11 | Home cards | Record to beat: the title on the red label is large Barlow (26 to 44px, growing with the label) |
| 2026-11 | Home Cards | New: all cards redesigned; Lane balance, Grid form, Head to head, Championship, Heat standings, Countdown and Milestones added |
| 2026-11 | Pit Wall | New: the main menu as one bar that never wraps, with status lights, Find (Ctrl K), ON AIR and a race strip |
| 2026-11 | Start Lights | New: the setup guide with step lights, lane-coloured names, hardware choice tiles and a test-race ticket |
| 2026-11 | Lane Check | New: the sensor test as lane columns in their colours with sensor lights, in Home's balanced rows |
| 2026-11 | Flag Dialog | New: a badge for the kind of window, text aligned with the title, Cancel then the answer, a filled red dangerous answer; the update notice with a download badge |
| 2026-11 | Live Desk | New: the Live Race landing with an ON AIR panel and the pages in two groups as row tiles; a compact list on phones |
| 2026-11 | Parc Fermé | New: the car picker with a sticky head, one toolbar with search, picture cards and the Dealership form as rows |
| 2026-11 | Choice Rows | New: radio rows as whole-row buttons, the DS unit as tiles, line pictures in place of signs, the Parallel Port page in the Double Rail |
| 2026-11 | Pit Wall | The bar measures itself and steps down when it does not fit (the Race tab); the lap in the strip follows the setup's race by laps or by time |
| 2026-11 | Light themes | Tracks and unlit lights are theme tokens (`--sf-track`, `--sf-lightoff`): soft in Light, Ocean and light Custom themes |
| 2026-11 | Pit Wall | Two more fitting steps for a big Interface size on a small window (tighter, then pictures only) |
| 2026-11 | Parc Fermé | Cars without a picture in one of ten colours by model; the Dealership message only on its own tab, quiet while offline |
| 2026-11 | Lane Desk | New: the race screen under the widgets as one desk: a card per lane (Lap / Pit / Call, tyres, fuel, pace, weather, the Race Director's pads), a race column (Race Director, weather, tyre rule, systems, log), the tables as tabs, the keys as key caps |
| 2026-11 | Lane Desk | The Control Strip starts with the race and its clock, the status as a pill, Simulated cars as a switch; the same desk on the Race Director page of Live Race (phones keep the one-lane view) |
| 2026-11 | Race Sheet | New: the tables of a race in small capitals and mono, the notes as a grey line, the tyre correction as one compact box |
| 2026-11 | Scrutineering | New: Finalize race results with a gold stripe for the winner, slim lap rows with small buttons, quiet Adjust pads |
| 2026-11 | Pit Wall | The shared library's light shows the results waiting to be sent in amber with their number ("1 to send"), never as a red "Library" |
| 2026-11 | Scrutineering | Reimagined: the classification as slim rows with a lap chart each, and a lap explorer (chart of every lap, figures, filters, suspect laps, several laps at once, back in the records); one colour per kind of lap |
| 2026-11 | Scrutineering | The Race Director page of Live Race has the desk after the race and the lap explorer during it; on a phone the laps are two-line cards |
| 2026-11 | Scrutineering | The race window's Review laps during the race has the same drivers and lap explorer as the Race Director page |
| 2026-11 | Cue Card | New: a call of an audio set as one card (Plays when, What it says with every line, ▶ and ⋯, race values as chips, Only when…, one more line); Voice & playback quieter |
| 2026-11 | System Sheet | A field with a control of its own (the system switches of a race setup) is a wide row: the name and note above, the control across the row; the switches are Toggle Chips |
| 2026-11 | Race Report | New: a saved race as a row with a date tile and the winner, opened as a report (actions, podium, classification, notes, heats) with the lap times as a table |
| 2026-11 | Heat Board | New: Next up with Start between heats, the heat list as heat cards, the overall result as a Race Sheet, the lanes of a final as tiles in the lane colours |
| 2026-11 | Title Fight | New: the championship standings with the season as a band, the first three as podium cards, the best score of every round lit, a bar for the points, the rounds as cards |
| 2026-11 | Record Card | New: the card of a slotcar, a driver or a track; the statistics as tiles, a service meter, the progress of a driver as track cards with trend chips and the months folded away |
| 2026-11 | Token Desk | New: the time tokens as a card for every lane (lane colour, a large clock, the buttons as a grid, the state as the edge), a line of what the lanes are doing, the folder first; the penalties folder as a Race Sheet |
| 2026-11 | Live Pages | New: the Live Race pages that follow the race; a sticky Page Bar with the phase as a pill, Customize as a button, the classic leaderboard as a Race Sheet in the lane colours, Driver stats as pills, a head card and tiles, the rules as a page, an empty page as a card |
| 2026-11 | Plugin Desk, Dealership Sheet, Review Sheet, Performance Gauges | New: the smaller pages. A plugin page with a head, a status pill and boxes; Dealership Mode with a status pill and no squeezed rows; Historical Review as a sheet with tags, pills and Submit in the foot; the Performance line as gauges |
| 2026-11 | Race Report PDF | New: the race PDF in the look of SlotForge: page one with the podium, race notes, laps per lane and the race lap by lap; a page for every driver with the lap chart, per lane, through the race, the spread and the lap sheet; Colour or Monochrome |
| 2026-11 | Race Report PDF | The heat list, the championship standings, the racing rules and the QR code in the same look; PDF prints: Colour or Monochrome in App Settings |
| 2026-11 | Start Lights, Workshop Window, Race Report, Lane Desk | The last screens: the startup window with start lights, the Circuit file as a drop card, the record tables fit, an empty Results and Records as a card, the race folders with the Lane Desk off |
| 2026-11 | Update Window | New: the update check of every SlotForge app (from Circuit): the window with What's new, Skip and Download, Settings › Updates; the notice on Home is gone |
| 2026-11 | Chequered Flag | New: the screens after a race (Race over, a championship race with the title fight as big as the race, the break between heats, Event over) replace the frozen race page; the points of a championship race are awarded on Finalize, with Undo |
| 2026-11 | Chequered Flag | The screens after a race on the second screen: without buttons, one 16:9 screen zoomed to the window, a line along the bottom; Race Results › After the race chooses it or the Results Wall |
| 2026-11 | Race Control | New: the bar on top of the race window (state, flag stripe, clock, the controls whatever the layout has, Tools), a track call with Resume racing, Give or Take a lap and a note, the order as a timing tower, the race screen as a monitor (Hide, S, M, L); the default layout has eight lanes and a header row |
| 2026-11 | Status Lights | New: the lights of the main menu are one button (Timing, Next race, Sharing) with the check before the start in a drop-down; the strip of chips on Home is in it |
| 2026-11 | Setup Sheet | The race setup form: the race in one line with chips, Set and Missing instead of dots, six kinds, the tracks as cards, quick picks, Start and flags with Track Call together, the heat scoring in Heats, a system and On at the start on one row |
| 2026-11 | Garage | New: the Database lists as Garage cards (drawn cars, helmets, tracks, figures from the races), a Control Strip with filters, sort and ⋯, a list with ticks and a bar for many at once, empty cards |
| 2026-11 | Build Sheet | New: the car editor with the drawn car, a rail, the gearing worked out, livery colours, Can it race?, a service meter and log, More for Archive, Reload and Save history |
| 2026-11 | Record Book | New: Racing Records as a record book (record cards, filter bar, race log by month, driver panel, record history, driver history, Correct the result, CSV) |
| 2026-11 | Timing Desk | New: Timing Hardware as a desk (big card, live lanes, interface cards, Connect & use, parts as tabs, Diagnostics, Find the lane order, Forgotten devices); the dropdown, the banner, Other and the oXigen page are gone |
| 2026-11 | Commentary Booth | New: the audio set editor opens on the voice (On air, Plays on, Hear it) and the presets as cards; Driver names; Play a sample race; the editor keeps its place |
| 2026-11 | Widget Workshop | New: the Widget Builder list as cards on a race screen with Used in and Add to a layout; saving updates the layouts that use it; Simple / Canvas switch; eight lanes and Play a race; "and" conditions; the Fuel Strip |
| 2026-11 | Paddock Pit Lane | New: Dealership Mode and Shared Library as one Paddock page: a headline with Fix it, three equal cards, the results in plain words, Dealerships found as cards, the connection check step by step, the password remembered; the Dealership Sheet folded under Older connections and repair |
| 2026-11 | Engineer's Bench | New: Calculations as Try it beside Your rules with one save bar and Undo; each topic as a question; laps of a real race as bars with a slider; compare with another system; the formulas with your numbers; find a calculation; the formula sheet |
| 2026-11 | Lane Check (rework) | The sensor test asks for the lanes one at a time and offers to swap a lane that lit another's sensor; pit lane, Track call and track power as checks; Connect in the window |
| 2026-11 | Start Lights (rework) | The setup guide connects inside the guide, picks cars from the shared library, has Lanes & sensors (the Lane Check) and a Commentary step, and a Back to the guide pill |
| 2026-11 | Plugged In | New: the detected hardware cards on Home say why they ask, keep a failed connect on the card, take the DS model, and can undo Not timing hardware |
| 2026-11 | Profile Cards | New: Balance of Power and Time Tokens as named profiles a race setup chooses; the Club default keeps the settings of before |
| 2026-11 | Entry Classes | New: the Multi-Class class of an entry picked in its lane on Home, class counts, copy to the system; a virtual rival added in a lane with its reason there |
| 2026-11 | Rotation Board | New: rotation lanes from a track, participants from an entry list or picked drivers, Lane fairness with the words and Even out, a lane warning on the card |
| 2026-11 | Finalize Review | New: the heat named in the final check, Your changes with the place before and after and Undo, Run this heat again, Delete the whole race with the heats saved; the changes kept with the result on the break, Race Over, the Record Book and the Race Report |
| 2026-11 | Track Sheet, Driver Sheet, Team Sheet | New: the track, driver and team editors as sheets (lanes as tiles, Every lane, sector boxes, On the record, the callsign boxes, More), the Delete question with Retire and Merge first, lane boxes in a race setup |
| 2026-11 | Backup Vault | New: Import and Export as Backups (status card, every backup with Restore and what is lost, notes, safety backups), an Export picker with Your file, an Import preview with Add a copy, Replace mine or Skip |
| 2026-11 | Settings Hub | New: App Settings by task (Look and feel, Race night, Your data, This computer), an Overview of tiles with each part's state, General split, Database storage on Backups and storage, Phones and tablets on Race Director, Paddock and Content Packs pages |
| 2026-11 | Season Calendar | New: round dates as dates (picker, read from text), the season strip, Fill the dates, the calendar file; Adjustments with a reason in the standings, table and PDF; drivers not raced folded away |
| 2026-11 | Find Everything | New: Find (Ctrl K) searches every kind of thing (teams, races, championships, systems, Customization, Help), ranks by word start and typos, shows linked things, filter chips, a preview with actions (Enter, Tab), Recent and Do |
| 2026-11 | Help Desk | New: the "?" beside every page title and F1 open the page's article in a drawer; every page has an article and every page article opens its page; the Help home (first race ticked from your data, read lately, a tile per group); counts, the page article first, Before / Next, marked search with settings; a Racing Rules article |
| 2026-11 | Try It | New: the Layout Editor plays a sample race (moments, 2 to 8 lanes, 1× and 4×; Try it on the cards); who uses a layout on the cards and in a chip; a warning for words a text widget does not know; Delete names the setups and asks what they use instead (a backup first); Audio sets and Picture sets under Libraries |
| 2026-11 | Sensor Bench | New: the Trackmate Live monitor (lane lights, the time between two passes and the best, Trackcall, what came in, a sensor switched off flagged) and Track power (the state, an Off/On switch, what a race does with it from the race setup, the relay as a switch); a Debounce hint |
| 2026-11 | Design pass fixes | Small: the race bar status up to 260 px with the whole line as a tooltip; the Tracks bar on one line at 1366 px (the word *Sort* goes under 1500 px); the Results search says *Race or driver*; *Used in N layouts* under chart designs and picture sets (`.lt-usedline`); an amber warning line on a Widget Builder card with a word its text does not know (`.wk-warn`); no *(optional)* beside the track length |
| 2026-11 | Quiet Pages | New: page notes folded to one line with More; explanations on two lines; one red button per page (Parallel Port, the standings, the Widget Builder; Delete muted on cards); Ready / Not ready on race setup cards and a legend for the list dot; values under their widget titles; the Plugins empty card; Display and units and Share the race on one page |
| 2026-11 | Pit Lights | New: Lane Check shows a light per pit sensor (Arduino Nano); a car on it lights it amber, click it and choose its lane; saved at once (`abPitMap`) and the race uses the same lanes |
| 2026-11 | Editor Panels | Restyled: the Layout Editor and the Leaderboard Editor panels (the widget list as a rail, the settings as Folders with a head and slim rows, the lane as eight buttons, Align and Layer as pictures, explanations on one line with More). Behaviour: the lane is chosen with buttons (the list is hidden), explanations start folded |
| 2026-11 | Home Weather card | Fixed: on the light themes (Light, Ocean, light tone) the sky card had dark words on its dark sky; its words are now light in every theme and the sky no longer fades to white at the bottom |
| 2026-11 | Solo Bar | New: the Solo bar on the race page (the lane the car is on, Switch lane), Starts on on Home, Followed in the Layout Editor, By lane and car in the results |
| 2026-11 | Audience Home | New: the second screen shows Home read-only before a race (Next race, Starting soon, the cards), Race timing from Start race, Home again when the race is left |
| 2026-11 | Lane Cars | New: Swap Seats — a Lane cars row on Start a race (a Grid Slot per lane with the car picker), participants without a car (*4 heats · all 4 cars*), the lane car in the break tiles and the Next Up pills, and a Lane cars table in the results |
| 2026-11 | App icon | New: two crossed chequered flags in white on the SlotForge red tile (#e5484d), red and white only (no charcoal); also the logo at the top left of the app and on the startup window (`build/icon.svg`, made with `tools/build-icon.cts`) |
| 2026-11 | Safety Nets | New: Stop in a heat race asks End this heat or End the event (Flag Dialog with Choice Rows), Retire car (⋯ on a lane card, DNF and Undo), the recovery pill and Reconnect in the race bar, Save results to a file, the Live / Reconnecting pill and Sending / Done buttons on the Live Race pages |
| 2026-11 | Grid Slot | New: Start a race has a bar over the lanes for a single race too, with **Draw lanes** (a single race: who races on which lane, by lot; a green note with Undo for 20 s) and **Clear all**; a driver or car already on another lane is grey in the lists, with *on lane 2* after it |
| 2026-11 | Grid Slot | Removed again: **Draw lanes** and **Clear all**, and with them the bar over the lanes of a single race (it broke up the Start a race card); the grey *on lane 2* in the lists stays |
| 2026-11 | Live Pages | New: the Race Director and Tokens pages say the race, the heat and the leader's lap in the status line (*Club night · Heat 3 of 8 · lap 14*) |
| 2026-11 | Record Book | New: *Data as of 20:14* and **↻ Refresh** at the right of the Track records head |
| 2026-11 | Record Book | New: **Personal bests · track** — three podium cards beside the Track records (P1–P3 badge, helmet, name in the condensed italic, the lap in purple mono, car · gap to the record · date); they sit beside one or two record cards (and wrap under them on a narrow window), under three or more, and follow the Track filter |
| 2026-11 | Fight Night | New: Head to head with two drivers is a fight poster — the card split in the lane colours with a helmet each, the score badge, a tale of the tape (wins, best lap, podiums, the run); replaces the face-off of 2.4.0 |
| 2026-11 | Timing Screen | New: Personal Bests with two drivers is a timing screen — two columns in the lane colours with the picture, the best lap large, its car and day, the record or the gap to it, and the gap badge; dark in every theme |
| 2026-11 | Timing Screen | Changed: in a light theme the columns fade from a soft lane colour into white with dark text (it was dark in every theme) |
| 2026-11 | Photo Finish | New: a Photo finish card on Race over — a track strip with the finish line, each car where it was when the winner crossed it, the gap in time and metres |
| 2026-11 | Driver Page | New: a driver's results and records as a page (it was a window) — hero, tabs, figures, form, highlights, cars as cards, tracks, head to head, every race by car |
| 2026-11 | Record Book | Changed: Personal bests has the heading of Track records (22 px condensed italic title, the line beside it); side by side, each block has its own heading of one height, so both rows of cards start on one line |
| 2026-11 | Flag Dialog | New: in a dialog with Choice Rows the arrow keys move the choice and Enter answers |
| 2026-12 | LED Board | New: the Race Clock widget's *LED board* style, glowing dot-matrix figures on a black board |
| 2026-12 | Statistics | New: Database › Statistics — Drivers, Cars and Tracks pickers with the club at a glance, a car's page, a track's page with the record's history and the lanes compared; the driver page moves here |
| 2026-12 | Widget Themes | New (branch `widget-themes`, being fine-tuned): Endurance, Night Race and Heritage for a layout or one widget |
| 2026-12 | Widget Themes | Changed: Slant (side and angle) for any widget; themes follow Rounded corners; Heritage widgets on paper; the layout's theme under Widget appearance |
| 2026-12 | Widget Themes | Changed: a theme is a starting look (colour tokens on the widget), so every appearance setting works on it; its own touches are switches |
| 2026-12 | Widget Themes | New: Neon glow (text, border, stripe, strength) for any widget in every theme |
| 2026-12 | Widget Themes | Changed: merged into main, so every layout can use them |
| 2026-12 | Widget Themes | New: Effects for any widget (Light trail, Lane wash, Outlined text, each with a strength); Night Race's trail and outlined position are these Effects |
| 2026-12 | Race Cards | New: the All-in-One widgets redesigned in each widget theme, laid out by shape and sized from the widget |
| 2026-12 | Race Cards | New: Head to Head, two drivers, the gap between them, who is closing and a bar in both lane colours |
| 2026-12 | Race Cards | New: built-in two-lane and four-lane layouts of race cards in Night Race, used when a race setup has no layout |
| 2026-12 | Race Cards | Changed: the theme's wash and Classic's lane edge reach the widget's own edges; the cards' fields and the start lights (a little smaller) keep more room from the edges |
| 2026-12 | Race Cards | Remade: Race Overview as the race board (flag block with the race's moments, countdown, leader, fastest lap, progress line) |
| 2026-12 | Light Styles | New: six Light styles for the Start Lights (Gantry, LED cluster, Light bar, Neon rings, Classic bulbs, Tower) |
| 2026-12 | Editor Panels | Changed: the widget settings in seven folders by task, with summaries, one open at a time, Find a setting, buttons for short choices and one-line effects |
| 2026-12 | Widget Builder | New: a Look strip over the live preview (widget theme, Light trail, Lane wash, Outlined text, Neon glow, slant) to see a design in each theme; preview only |
| 2026-12 | Leaderboard Rows | New: row designs take the leaderboard's widget theme (each cell on the theme's surface with its touches; out and pit rows faded, a penalty as an orange edge); Always Classic to opt out; Effects, Neon glow and slant per cell; the Leaderboard Editor previews in any theme and has the settings by task with Find |
| 2026-12 | Widget Themes | New: start lights, flags and race clocks of each theme (Grand Prix TV gantry, chip, plate; Endurance LED beam or scoring board, flag plate, scoring tile; Heritage enamel board, cloth flag, scoreboard drums or enamel plate); the Heritage stopwatch removed |
| 2026-12 | Widget Themes | Changed: Night Race became neon glass (neon tubes, neon ring, glass capsule rows, rain); Heritage the official programme (results sheet with a dotted leader, typed figures, pennant, stopwatch, enamel lights, lap-chart Race Chart); Endurance got pit tags, class band, door plate, Endurance Clock and Stint Timeline; Grand Prix TV the logo tile, place flash, banner wipe, glass blur; new Gap Line |
| 2026-12 | Widget Themes | New: Grand Prix TV (dark glass, Titillium Web, white plates with a red edge, the fastest lap on purple); the broadcast extras for any theme (lap colours, tyre ring, place arrows, interval, three-letter code, Race Control and Fastest Lap banners, Starting Grid, last five laps, Catch in) and the result card |
| 2026-12 | Widget Themes | Changed (2.6.1): the Endurance car-number plate's number is dark on a light lane colour (yellow, white, orange, cyan), white on the others; Night Race's gradient on the Race Clock and Race Info stands back when the widget shows a race-state colour (the clock's flag colour) |
| 2026-12 | Widget Themes | Changed: Night Race became a neon HUD on clear glass (cut corners, the neon edge bleeding in, the place in a neon diamond, Chakra Petch, a city at night with a neon grid) with its own Neon gate lights, Flooded glass flag and Light trail clock |
| 2026-12 | Widget Themes | New: the theme's own tyres (Endurance GT wheel, Heritage card tag, Night Race neon hexagon), fuel bars (*The widget theme's own*, all four themes) and weather icons (all four themes) |
| 2026-12 | Widget Themes | New: every theme touch can be borrowed by a widget of any theme (Classic too), plus *Tyre picture* and *Weather pictures* choices; theme review fixes (theme flags fitted as text, readable LEADER, Heritage fuel figures, title clearances) |
| 2026-12 | Chequered Flag | New: the race results screen in Grand Prix TV, Endurance, Heritage or Night Race (Customization › Race Results Screen; the standard follows the race layout's theme); the Race Results tab is now Results Wall |
| 2026-12 | SlotForge Mega | New: App Settings › Timing Hardware › SlotForge Mega: the connection, Start from the guide (lanes and part checkboxes, the layout's name in a fixed order and its guide step), the board (a Mega seen from the top, every pin coloured by what is on it: sensors teal, buttons amber, relays coral, lights violet; a yellow dot on the fast pins), Find a wire, the pin editor with Test, the light states and the state chips, What is on which pin, Save to the Mega (megaui.css) |
| 2026-12 | Empty Card | New: an empty list page shows one card (Paint tile, what it adds, a picture of it on the race screen, the one red button) and, for the seven race systems of the Database form, three ready-made starts that open the New form filled in |
| 2026-12 | Pit Buttons | Changed: a button that makes something new is always *＋ New …* (Race Setup, Database, Customization), and the window it opens says *New …*; *Add …* stays for putting something into a list |
| 2026-12 | Race Control | Changed: Stop (*Stop…*, it asks first) has its own place after a divider; the timing hardware is a pill with a light like Simulated and Saved; the race screen at S and M is drawn 1280 px wide and shrunk as one picture, so it looks as on the second screen |
| 2026-12 | Lane Desk | Changed: the race time, laps and championship pads of a lane card fold away behind *Adjust ▾*; a lane that was corrected keeps them in sight |
| 2026-12 | Car Make Logo | New: one logo per car make, set in the car's form (the logo row under Car make), shown by the Car Make Logo widget (Slotcar) and before the car's name in the Garage |
| 2026-12 | Double Rail | Changed: a settings page with one topic (Home and club, Performance, Updates and help) has no second rail; the canvas takes its place |
| 2026-12 | Garage | Changed: the picture of a card is taller (16 : 11, was 16 : 8.4) on Slotcars, Drivers, Tracks and Teams, so a portrait or a car shows more; the drawn helmet grows with it (82 % of the picture's height, up to 170 px) |
| 2026-12 | Widget Themes | New: chart looks per theme and a Widget theme choice in the Chart Editor preview; theme touches for the standard widget parts of a Widget Studio widget; the title fight's points cards, standings and award bar per theme on the race results screen |
| 2026-12 | Race Control | New: *Finish practice* in a free practice, a calm green outlined button before Stop's divider; the break of a Qualy Shootout says *Between rounds* |
| 2026-12 | Chequered Flag | New: a Qualy Shootout's break and result show *The rounds*: the best lap of every round (the fastest of each lit), the best lap of all and the gap to pole; the strip of rounds says *fastest: name*; the hero says *… takes pole* with the lap, its round and lane |
| 2026-12 | Widget titles | Changed: the title is a layer of its own in the corner (16 % of the widget's height, 1.2cqw at most, 9 px at least); the value is centred in the whole widget, by its figures. Lists keep the title as a heading row (frame.ts TITLE_ROW) |
| 2026-12 | Delta Timers, Fuel Level, Fastest Lap Banner, Race Flag | Changed: the delta value and badge sized together with container units (--dv, --db); the themes' fuel bar in one row with the percentage before, after or above; the fastest lap clock and the Grand Prix TV flag colour run the full height; no stripe on the Endurance number plate |
| 2026-12 | Sector cards, Timing Colours (Grid 1.1.2) | From Timing 2.10.0: Sector Bar, Best Sectors and Sector Tower (All-in-One) on Grid's Check Lane sectors, a tile or column per sector (1-12: narrow tiles from 8, smaller tower times from 7), the car roundel and driver in the heading; the Sectors widgets (Sector, Best Sector); Timing Colours (theme or your own four, grey for no time) in Widget Settings, also for the last-laps bars; the Sector Times widget and its .sectimes styles are gone |
| 2026-12 | Race Cards | Changed: seven All-in-One cards made of cells (*Cell cards*), the user chooses their values. Grid: the Sector Bar and Best Sectors have a cell per sector (1-12, on more rows as there are more) and a slim cell with the car's roundel and driver |
| 2026-12 | Race Cards | New: widgets of their own made of cells (`widgetcards.ts`): race, heats, car, class, stints, leaderboard, buttons. Grid: the leaderboard keeps the car roundel, the device columns and the ghost and pace car rows, and is patched in place |
| 2026-12 | Setting Lines | New: the widget settings in folders with subjects of one line that say how they are set, More settings, the amber dot with Back to standard |
| 2026-12 | Grid's own widgets (Grid 1.1.5) | Changed: the ghost, car control, throttle, oXigen rule and Control Unit widgets are blocks in em whose text is as large as fits the widget (Frame.fitBlock), the title a row above them; the car roundel in the car's own colour |
| 2026-12 | Widget titles, state colours (Grid 1.1.5) | Changed: a title that has less than 3:1 on the background really drawn gets the nearest shade that has (Frame.readable); on a picture it is white with a dark edge. The timing hardware's widgets take --st-good, -warn, -bad, -info, -vio (4.5:1, also on their chips) and their -l forms for large figures (3:1). Race Overview up to 6:1: the race on a line of its own |
| 2026-12 | Chequered Flag, Photo Finish | Remade to be read from a few metres away: one subject at a time that fills the screen, sizes in one unit (--ro-u), rows as high as fit, at most three facts in the band, the bar along the bottom; the subjects take turns on the second screen; themes set no sizes. Grid (1.1.5): two columns from 12 cars, the car's number on every row, small line-up tiles above eight cars |
| 2026-12 | Car control folder | On hardware that only sets a car's power (Scalextric Pro): a read-only bar *Every car under yellow* in place of the brake slider, the step beside each value ("power 54 of 63"), and one quiet line with the device's letters for what stays with the driver; no disabled rows |
| 2026-12 | Choice Rows | A choice the timing hardware cannot do now, but could with another setting of its page, stays in the row, greyed, with the reason as its tooltip (the jump start's *Drive-through*) |
| 2026-12 | Race Control bar | The pills wrap; three or more pills of the race (the Safety Car, the pace car) get a line of their own under the buttons, so none runs off the right edge. A pill can have a small button beside it (*Stop the pace car*) |
| 2026-12 | Sector widgets, Final check (Grid 1.1.6) | New: a value that the timing hardware cannot give is said in words, small and at 70 % (`.sec-none`, about half the widget's width, 30 % of its height at most): *No sectors*; a card gives the reason in its own note line, and its empty cells leave their room to the others. A device note (`.dvnote` with the device's tile OX, CU, ARC) stands in the Layout Editor under the widget's own settings and over the Director's final check, amber when something must be done |
