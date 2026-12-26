// Help article content. HelpView supplies navigation, search and learning examples.
// Stable article ids keep all existing subjects addressable.
const Help = (() => {
  // Help follows the same visual language as Race Setup and the Audio editor.
  // Mixed-topic folders intentionally stay neutral rather than pretending to be one system.
  const SYSTEM_TONE = {
    resources: 'resources',
    resourcerecovery: 'resources',
    servicestop: 'fuel',
    penaltytiers: 'penalty',
    endurance: 'endurance',
    damage: 'damage',
    carfailures: 'damage',
    fuel: 'fuel',
    fuelwidgets: 'fuel',
    bop: 'bop',
    weather: 'weather',
    wxwidgets: 'weather',
    tyrewear: 'tyrewear',
    tyrebarstyles: 'tyrewear',
    customtyres: 'tyrewear',
    tyretemperature: 'tyrewear',
    safetycar: 'safetycar',
    pushsave: 'pushsave',
    rookie: 'bop',
    bopclean: 'bop',
    classcaps: 'resources',
    enduranceswaps: 'endurance',
    safetycarfield: 'safetycar',
    tokens: 'tokens'
  };

  const WELCOME = `<section class="help-welcome">
    <h3 tabindex="-1">Your first race, step by step</h3>
    <p class="help-lead">Start with a basic race. Add fuel, tyres and other systems when you’re ready.</p>
    <div class="help-plain"><b>In plain words</b><p>Create your track, add the people and cars, then choose a race setup. You can try it with simulated cars before connecting hardware.</p></div>
    <ol class="help-steps">
      <li><div><b>Add your track</b><small>Database → Tracks. A name and the number of lanes are all you need to begin. Track length is useful for distance and speed.</small></div></li>
      <li><div><b>Add a driver and a slotcar</b><small>Database → Drivers / Slotcars. The extra details can wait.</small></div></li>
      <li><div><b>Create a race setup</b><small>Race Setup → Race Setups. Choose the Kind of session, your track and when the race ends, then Save.</small></div></li>
      <li><div><b>Pick who drives and start</b><small>Home → Start a Race. Select the setup, drivers and cars, then Start race. A Time Token Session uses Open the session instead.</small></div></li>
    </ol>
    <details class="help-more"><summary>Can I try it without timing hardware?</summary><p>Yes. Choose None under App Settings → Timing Hardware. Use Simulated cars on the race screen, or the number keys 1–8 to count laps. When connecting a real track, select and configure the interface you actually use.</p></details>
  </section>`;

  // [group heading, [folders]]; a folder is { id, title, note, body }
  const SECTIONS: [string, SF.HelpFolder[]][] = [
    [
      'Setting things up',
      [
        {
          id: 'sqlitestorage',
          title: 'SQLite storage and conversion',
          note: 'Choose when to convert an existing database',
          body: `<ul><li>New installations use SQLite automatically. Existing JSON users can choose <b>Convert and continue</b>, <b>Remind me in a week</b>, or <b>Keep using JSON</b>. Closing the prompt postpones it for a week. Keeping JSON stops reminders.</li><li>You can still convert under <b>App Settings → Backups and storage → Database storage → Convert to SQLite and restart</b>. Finish races and Paddock operations first.</li><li>Grid verifies a separate copy before switching. Your original JSON database, settings and recovery files are retained. Space is estimated before conversion/restore; keep room for originals and recovery copies. Large collections take longer.</li><li>SQLite shares identical media bodies and uses bounded list previews; full views and exports keep originals. Database storage shows shared media savings and reusable pages; deleting pictures may not shrink the file.</li><li>After conversion, new changes go only to SQLite. Old JSON files no longer represent your current database. See <b>SQLite backups and recovery</b> before restoring or downgrading.</li></ul>`
        },
        {
          id: 'sqlitebackups',
          title: 'SQLite backups and recovery',
          note: 'Keep recovery copies and restore safely',
          body: `<ul><li>Under <b>App Settings → Backups and storage → Backups</b>, <b>For large collections</b>, choose a <b>native backup folder</b>. Keep the entire folder together. JSON compatibility backups remain available for smaller collections, with a runtime limit of about 512 MiB.</li><li>Restoring restarts Grid, retains the previous SQLite generation and a safety snapshot, and selects a verified copy. Allow disk space for all copies.</li><li>Failed conversion or restore offers to close and retry, or cancel and reopen the previous database. Interrupted first installation retries next launch; it has no previous database. A damaged selected database never silently falls back to older JSON.</li><li>Before downgrading, export a current JSON compatibility backup within its size limit and restore it in a compatible build. Native backup folders require SQLite-capable Grid. Keep the whole profile when investigating recovery; do not delete storage markers or copy an open database file alone.</li></ul>`
        },
        {
          id: 'sqliteperformance',
          title: 'SQLite performance and saving',
          note: 'Background writes, indexed histories and recovery checkpoints',
          body: `<ul><li>SQLite saves individual records through a background worker. The old background-save checkbox applies only to JSON.</li><li>Home reads indexed summaries rather than loading all laps. The first open after an index upgrade can take longer on very large histories; later opens reuse it. Indexes require extra disk space.</li><li>Corrections, deletions and restored backups keep summaries in sync. Finalized results and their lap counters are committed together.</li><li>An abrupt exit can lose activity since the last saved checkpoint. Use normal shutdown when possible and keep regular backups.</li></ul>`
        },
        {
          id: 'resources',
          title: 'Resource Systems',
          note: 'Tyre sets, repair credits and spare components',
          body: `<ul><li>Create a profile in <b>Race Setup › Resource Systems</b>, then select it under <b>Race systems</b>. Choose a driver, slotcar or team as owner. Every entry needs that database assignment.</li><li>Choose one race (each heat), the whole event (including finals), or a whole championship. For championship supplies, load the session from its championship on Home. Accounts follow their owner through lane changes; team accounts stay shared through driver swaps.</li><li>The starting tyre set counts. Completed tyre changes use a new set. Resource tyre limits replace Tyre Wear’s set limits when enabled; wear, weather, service time and mandatory stops still apply.</li><li>A completed damage repair uses one repair credit. A completed failure repair uses one repair credit and one component, when those limits are enabled. Components are a generic allowance. Insufficient stock leaves the affected work undone.</li><li>Enable the optional Resource shortage call in Audio sets. During a race, open <b>Resources</b> for balances, history and signed director adjustments with a reason. After an exhausted tyre stop, grant stock and make another stop. Repair work can continue in the current stop after a grant.</li><li><b>From the device</b>: engine life in minutes at full throttle (a used-up engine runs at 90 % until the next stop fits the spare, +15 s), a repair credit per deslot over the limit, and push-to-pass charges.</li></ul>`
        },
        {
          id: 'resourcerecovery',
          title: 'Resource history & recovery',
          note: 'Persistent balances without duplicate charges',
          body: `<ul><li>Balances and the recovery checkpoint are saved together. Restoring a race does not charge the same service twice. A storage failure pauses racing; retry saving in the Resources folder before resuming.</li><li>Profile edits apply to new allocations. Existing championship balances do not refill. Use recorded director adjustments for corrections.</li><li>Awarding or undoing points, discarding a race, or deleting results does not refund consumed supplies. Race results keep a copy of the resource history. Full database backups include all balances; exporting a setup transfers its rules, not its spent inventory.</li><li>Resources are fixed for the current event. To switch them off, select Off in Race Setup before the next event. Time Token Sessions do not use Resource Systems. Virtual rivals do not consume physical supplies.</li></ul>`
        },
        {
          id: 'multiclass',
          title: 'Multi-Class Systems',
          note: 'Entry classes and separate competitions',
          body: `<ul>
          <li>The class of every entry is picked <b>on its car's line on Home</b> and kept with the race setup; the system's driver list is the default.</li><li>Create a system in <b>Race Setup › Multi-Class Systems</b>. Add named, coloured classes. Select the system under <b>Race Setup › Race systems</b>.</li><li>In <b>Database → Slotcars → Basics → Race Class</b>, choose or create a label such as GT3 or Prototype, then save the car. Multi-Class setups list all Race Class labels; only classes with labelled slotcars can enter a new driver-assigned system. Select the competing classes and assign each participating driver to one class. Home offers only assigned drivers and matching slotcars; changing the driver clears an incompatible car. Every driver sharing a team/endurance car must be assigned to the same class. Missing assignments or mismatched cars block starting. Existing systems keep their legacy rules until you choose <b>Use driver assignments and matching cars</b> and save.</li><li>Assignments lock at event start, survive driver swaps, and are saved with results. Later database changes do not rewrite history.</li><li>Mixed heats share the track. Separate heats split the existing plan by class, keeping every car slot; this can add heats and empty car slots. Separate class heats cannot use overall A/B finals.</li><li>One shared race clock and finish rule remain in force. Virtual rivals are comparisons, without official class positions or points.</li></ul>`
        },
        {
          id: 'classcaps',
          title: 'Classes on the track',
          note: 'A top speed, brake and pit speed per class',
          body: `
        <ul>
          <li>In a Multi-Class System, <b>On the track</b> gives each class a top speed, a brake and a pit-lane speed, for example GT3 90/90/35, LMP 100/100/35, Classic 80/75/30. Empty is no cap.</li>
          <li>On oXigen with Car control they act live as one more source: the lowest of class, damage, weather and BoP wins, and BoP balances the cars within a class.</li>
          <li>On Carrera each class has a speed value and a brake: Race Control shows <b>Program the classes</b> before the start.</li>
        </ul>`
        },
        {
          id: 'classlabels',
          title: 'Managing Race Class labels',
          note: 'Delete unused labels and clear current assignments',
          body: `<ul><li>Use <b>Delete class</b> in the Classes folder, or expand <b>Race Class labels</b> on the systems list, to remove obsolete labels. Confirmation shows affected cars, defaults and systems. Deletion clears current links immediately; leaving the editor does not undo it. Recorded results and events already started retain their saved classes.</li><li>Labels with no slotcars remain visible here so you can remove them. Unchecking a class only leaves it out of this system; Delete class removes the shared database label.</li><li>Exporting historical race results includes their saved class definitions. Importing those results adds the required labels to the destination database.</li></ul>`
        },
        {
          id: 'classpoints',
          title: 'Class points and displays',
          note: 'Overall and class scores are never combined',
          body: `<ul><li>Choose overall points, class points, or both. Class positions determine class points. An empty class table uses the heat or championship table. Each class can override it.</li><li>Heat bonuses, best/dropped heats and ties are recalculated inside each class. Championship guests, fastest-lap and pole bonuses, sprint shares, dropped rounds and team rules use their existing rules within the class.</li><li>Award or undo a saved championship session once for every classification. Use the classification selector to preview its class awards and view class season standings.</li><li>The Leaderboard Editor can show overall, one class or grouped classes. Add Class, Class position, Class gap, Class points and Class best lap cells. Results retain the overall Victory Spotlight and show class winners.</li><li>Enable class announcements in both the system and the Audio Set. Class colours are badges; car colours retain their usual meaning.</li></ul>`
        },
        {
          id: 'virtualrivals',
          title: 'Virtual Rival Systems',
          note: 'Recorded opponents linked to drivers',
          body: `<ul>
          <li>On Home, a free car's driver list has <b>Add a virtual rival</b>: pick a Rival Setup and its virtual driver is made for you. What a rival still needs is said on its line.</li><li>In <b>Race Setup › Virtual Rival Systems</b>, choose a saved session, driver and (for heats) one heat. Select a lap range and whether to retain pit laps. Invalid and red-flag laps are excluded.</li><li>The recording is copied into the system: deleting the source session does not break it.</li><li>Create a separate driver in <b>Database › Drivers</b>, choose <b>Virtual</b> and link the system. On Home, choose this virtual driver in a normal car row. That row has a <b>Rival Setup</b> selector instead of a car: keep the driver default or choose a saved replay for this race setup. The override does not change the driver in the Database. The replay fills that car's place and ignores the laps of the device. It must match the track. Keep at least one human driver in each race or heat; team swaps and Time Token sessions require human drivers.</li><li>100% replays original speed; 110% divides lap times by 1.1. Choose finish, repeat, or continue at a reference lap.</li></ul>`
        },
        {
          id: 'rivalracing',
          title: 'Racing with virtual rivals',
          note: 'Clock, classification and physical records',
          body: `<ul><li>Replay starts with the race clock. Pauses and red flags freeze it; yellow flags keep it running. The first-lap setting only applies to real cars.</li><li>Comparison rivals do not change positions. Competitors receive positions in this race. Optionally let a competitor trigger a leader-finish race.</li><li>Replay restarts each heat. Physical heat and championship points remain separate; virtual rivals earn no competition points. Their Total Time can show this heat, but a cumulative all-heats time is unavailable. Gap widgets support time, estimated laps, or both for lap-based races.</li><li>Fuel, tyres, weather, damage and pit work are already represented by recorded lap times and are not charged again.</li><li>Results keep virtual opponents separately. Their laps never become physical track records, human personal bests or car mileage.</li></ul>`
        },
        {
          id: 'home',
          title: 'The Home tab',
          note: 'Pick a race and start it',
          body: `
        <ul>
          <li>Pick a <b>race setup</b>, then choose a <b>driver</b> and a <b>car</b> for every car slot (Car 1, Car 2 …). A car has the colour of its layout.</li>
          <li>The start lights under the cars light up as cars get ready. A row says what it needs; the rest is above the button, so you know why <b>Start race</b> is greyed out.</li>
          <li>If a <b>qualifying</b> was driven on the same track, Home shows its <b>starting grid</b>.</li>
          <li>The band at the top: the date, the track, and lights for the <b>timing hardware</b>, the network and the <b>audio set</b>.</li>
          <li>The cards: the <b>record to beat</b> on this track, the <b>last race</b>, <b>At a glance</b>, <b>Recent races</b> (click one to open its results), <b>Fastest laps this week</b>, <b>Records on all tracks</b>, <b>Top drivers</b>, <b>Personal bests</b>, <b>Rules of this race</b> and <b>Shortcuts</b>, <b>Car Mileage</b> (laps and distance per slot car) and <b>Service Due</b> (click a car to open it), <b>Grid form</b>, <b>Head to head</b>, <b>Championship</b>, <b>Heat standings</b>, <b>Milestones</b>. Most come from saved races. <b>Weather</b>, <b>Tyres Available</b> and <b>Notes</b> are for show: you type them in <b>Customize</b>, as <b>Countdown</b>.</li>
          <li><b>Customize</b>, in the band, sets up the cards like the Leaderboard page: pick the grid with the little squares and a card for every cell. <b>Back to the usual Home</b> undoes it.</li>
          <li>When a race was stopped by a crash or a power cut, a note at the top offers <b>Resume the race</b> (it comes back paused, press Space to go on; a heat race keeps its finished heats), <b>Save what was recorded</b> or <b>Delete it</b>.</li>
        </ul>`
        },
        {
          id: 'paddock',
          title: 'Paddock',
          note: 'The shared library, a Dealership, results after each race, Fix it',
          body: `<ul><li>Open <b>App Settings → Paddock</b>. The headline says how things stand; the cards show the <b>Shared library</b> on this computer, the <b>Dealership</b> on the network and the <b>Results</b>.</li>
          <li><b>Fix it</b> connects to the Dealership again, sends what waits, then opens the race that needs a look.</li>
          <li>Each race is <b>Delivered</b>, <b>Waiting</b> (sent by itself later), <b>Needs a look</b> (open it, or <b>Leave out</b> a race never shared) or <b>Stays here</b> (Time Token sessions, older races). Corrections replace earlier results.</li>
          <li><b>Connect</b>: choose a Dealership found on your network (or type its address) and enter its <b>Dealership password</b> (case-sensitive). The check shows each step.</li>
          <li><b>Remember it on this computer</b> keeps the password encrypted by Windows: Grid reconnects by itself, also when Paddock moved to another port.</li>
          <li>Too many wrong passwords start a cooldown; results stay queued. Another Paddock database: forget the old host first. A missing receipt: Paddock may be restored to an older backup.</li>
          <li><b>Older connections and repair</b> holds the tools of before: linking cars, the older local service, forgetting a host and the delivery log.</li></ul>`
        },
        {
          id: 'paddocklocal',
          title: 'Shared database on this computer',
          note: 'One collection without a connection setup',
          body: `<ul><li>Compatible SlotForge apps under the same OS account read and write the same canonical car library. Cars appear in normal <b>Database → Slotcars</b> and race selectors. Paddock does not need to be running.</li><li>No password, LAN hosting or local-service switch is required. Network Dealership access is separate and does not replace this file.</li><li>The older loopback HTTP connection remains under <b>Connect to Dealership → Advanced connections</b> for compatibility and recovery. Disconnecting that service does not disconnect the shared database.</li><li>Existing IDs, saved race configurations and recovery protections remain in place. A database restore or identity change must be resolved deliberately.</li></ul>`
        },
        {
          id: 'paddocksharededit',
          title: 'Edit cars in your collection',
          note: 'Direct saves and fitted-part conflicts',
          body: `<ul><li><b>Add slotcar</b> and <b>Edit car</b> save directly to the shared record, without Review. Only changed fields are sent. Photos stay intact; manage pictures and fitted inventory in Paddock. Grid keeps simulation settings and its race history.</li><li>Another edit or fitted part may prevent a save. Your draft remains open. Inspect the explanation and deliberately reload the current record before editing again. Changing an inventory-controlled motor or tyre requires resolving it in Paddock’s workshop.</li><li>Only controls you change are sent. Shortened text and unparsed measurements stay untouched unless you deliberately replace them.</li><li>Archiving removes a car from new race choices, while keeping historical results. Restore the car before editing it again.</li></ul>`
        },
        {
          id: 'paddockhistory',
          title: 'Read collection race history',
          note: 'Classification, laps and car statistics',
          body: `<ul><li>With the same-computer collection connected, <b>Database → Results and Records → Racing Records</b> shows finalised sessions. Updated libraries list newest first, with name and active/withdrawn filters. Open a session for classification and paged laps.</li><li>Expanded history separates overall, class, heat, final and championship awards. It preserves adjustments, teams and unknown values. Personal-best and track-record eligibility are independent.</li><li><b>Collection statistics for selected car</b> shows accepted laps, averages, bests, distance and separate overall/class wins. Invalid/pit laps do not enter averages. Unknown distance is marked. Manual records and opening counters are excluded; central totals are never added to local totals.</li><li>Previously opened pages work offline, labelled as cached. Background sync refreshes changed sessions and survives restarts. Racing pauses requests. Use <b>Refresh history</b> for updated results.</li><li>Matching delivered sessions appear once; <b>Open local race tools</b> reveals Grid's tools. Record tables below remain local. Read support does not enable richer writes, historical approval or central correction tools.</li></ul>`
        },
        {
          id: 'paddockhistorical',
          title: 'Submit older races for Historical Review',
          note: 'Pending evidence is not accepted history',
          body: `<ul><li>Connect to the same-computer collection. In <b>Database → Results and Records → Racing Records</b>, expand a local session and choose <b>Historical Review…</b>. Check the preview, then submit. Older races are never submitted automatically.</li><li><b>Received is not accepted.</b> Pending evidence adds no laps, mileage, wins or records. Approval remains disabled until joint verification; decisions belong to <b>Paddock → Review → Historical imports</b>.</li><li>Grid preserves the original session and laps before sending. Unknown configurations, lane lengths, boundaries and links remain unknown. Current car details are not substituted. Saved classifications accompany the laps. Unmapped awards and virtual summaries stay in the original evidence. Token stints are not supported.</li><li>The folder shows queued, pending, approved, rejected, cancelled or conflicting submissions. An approved receipt confirms the original acceptance only; Collection race history shows later corrections or withdrawal. Grid does not add those laps again to its local totals. <b>Check status / retry</b> recovers the original request. <b>Cancel pending submission</b> waits for confirmation. Changed evidence can be deliberately submitted after rejection/cancellation; unchanged evidence is never duplicated.</li><li>One session per submission, up to 50,000 laps and 8 MiB. See <b>Resume history transfers</b> for interruptions and recovery.</li></ul>`
        },
        {
          id: 'paddockhistoryuploads',
          title: 'Resume history transfers',
          note: 'Saved chunks, cancellation and restore protection',
          body: `<ul><li>Large result and historical-evidence uploads use saved, checksummed chunks when Paddock advertises support. Restarting resumes missing chunks. Older hosts retain the original submission method.</li><li>Grid checks the original receipt before retrying. Lost replies never create a new session or submission identity. Limits remain 8 MiB and 50,000 laps.</li><li>Historical upload completion means <b>awaiting Review</b>, not approval. Cancelling unfinished staging removes the temporary upload. If delivery already completed, cancellation applies only to pending Review items.</li><li>Background checks use small receipts and pause during racing. Restore or identity mismatches stop automatic retries: compare the retained evidence before reconciling. Full backups preserve the journal and exact upload bytes.</li><li>Ordinary finalised results retain their separate delivery, correction and withdrawal workflow. Only an accepted result receipt counts as delivered race history.</li></ul>`
        },
        {
          id: 'paddocksharedsaves',
          title: 'Recover car saves',
          note: 'Receipts, interrupted saves and restored libraries',
          body: `<ul><li><b>Save history &amp; recovery</b> shows saved requests and their outcomes. A lost response is recovered using the same operation identity. A restored library blocks old requests; compare the restored data before acknowledging a recovery conflict. Acknowledgement never resends it. Cars archived from Grid can be reopened/restored from their saved receipt; other archived cars remain manageable in Paddock.</li><li>Pending saves retry automatically outside racing. Check / retry saved request looks up the original receipt first. Do not make another create request when the outcome is uncertain.</li><li>A complete Grid backup includes the durable save journal. A failed local journal save prevents a network write. Results keep their separate delivery queue.</li></ul>`
        },
        {
          id: 'paddocktransfers',
          title: 'Share existing Grid cars',
          note: 'Paddock reviews new cars and links before applying them',
          body: `<ul><li>For an older local-service connection, open <b>App Settings → Paddock → Older connections and repair → Share existing Grid cars</b>. Select up to 25 cars. For one selected car, you can choose an existing physical Paddock car to link instead. Matching names do not prove physical identity.</li><li>Paddock's Review screen approves or rejects each car. <b>Awaiting Paddock approval</b> means received, not linked. Links cannot overwrite Paddock's existing fields.</li><li>Grid keeps the exact request before sending and resumes interrupted transfers. Original car IDs, race history and simulation settings stay in Grid.</li><li>If a Grid car changes before approval, choose <b>Review changed car</b> before adopting Paddock's specifications. <b>Cancel pending review</b> cancels only undecided items; approved cars remain intact.</li><li>Transfers include basic specifications, race class and one main picture within the 8 MiB request limit. Extra pictures, custom fields, history and simulation settings are not transferred. Reduce an oversized main picture before making a new request; Grid never silently removes it.</li></ul>`
        },
        {
          id: 'paddockreconcile',
          title: 'Older local-service recovery',
          note: 'Keep original identities after restarts and restores',
          body: `<ul><li>For an older local-service connection, Grid reads the new protected local credential after a Paddock restart. This never redirects results or transfers to another database.</li><li>A missing previously acknowledged receipt pauses the transfer. Grid will not create another car. Check whether Paddock was restored to an older backup.</li><li><b>Find original review</b> looks up the saved Grid car identity in Paddock. It shows the original review and physical car ID without applying a link. A pending original review can be rejected or cancelled in Paddock before retrying its replacement.</li><li>For an approved original review whose Grid journal was lost, reconcile with the original Grid backup. Do not delete and recreate the physical car to bypass its identity. Ordinary connection failures only need <b>Check / retry</b>.</li><li>Backups preserve transfer journals; selected-car exports do not transfer connection credentials. The local discovery credential is never saved inside Grid's database.</li></ul>`
        },
        {
          id: 'paddockcatalogue',
          title: 'Paddock catalogue updates and offline cars',
          note: 'Lightweight refresh checks without interrupting racing',
          body: `<ul><li>The visible browser checks every 30 seconds. Newer hosts send changed details; photos load separately. Older hosts refresh the catalogue. <b>Refresh now</b> checks immediately. Checks pause during racing or while hidden.</li><li>Failures slow retries to once every five minutes; authentication cooldowns can take longer. The last complete catalogue stays visible. Expired change history triggers a full refresh.</li><li>Cars with saved configurations can race offline. Uncached cars need a connection. Known archived or removed cars retain history but cannot start a new linked race.</li><li>Open a linked car for <b>Paddock specifications</b>: grouped public fields, installed components and the saved capture date. They are read-only and available offline. Empty groups are hidden; components are paged. For a local shared library, use <b>Edit car</b> on the Slotcars page. For network hosts, edit in Paddock, then use <b>Refresh linked cars</b>.</li><li>Paddock owns specifications, pictures and Race Class. Grid keeps simulation settings and local history. Selecting a car refreshes its details without changing configurations captured for ongoing or saved races.</li><li>Use the host’s Dealership password. Paddock distributes accepted results to connected club copies.</li></ul>`
        },
        {
          id: 'paddockfiles',
          title: 'Import Paddock cars or link them live?',
          note: 'Independent file copies versus shared car records',
          body: `<ul><li><b>Link live:</b> use <b>Database → Slotcars → Dealership Cars</b> to refresh specifications and return finalized results to the original Paddock car. Choose an existing Grid car when linking to preserve its local race history.</li><li><b>Import copies:</b> in Paddock 0.18.0 or later, export selected cars using <b>SlotForge Timing</b> format. In Grid, open <b>App Settings → Backups and storage → Import</b>, choose the JSON file and confirm. No network connection is needed.</li><li>Supported specifications, race classes, the main picture and optional extra pictures come across. Current motor, rear tyres, gearing and weight are included where present. Saved setups, private records and performance history are not transferred.</li><li>Every file import creates new cars and class definitions with new IDs. Reimporting creates additional copies; it does not update existing cars, establish a live link or send results back.</li></ul>`
        },
        {
          id: 'database',
          title: 'Database',
          note: 'Tracks, drivers and slot cars',
          body: `
        <ul>
          <li><b>Tracks</b>: a name and the number of lanes are needed. The rest is optional: scale, surface, a picture and the <b>track length</b>. Type the length in (in feet if you chose feet), or let the calculator work it out from the pieces of your track. With a length, the Slotcar Speed widget can show speeds. A <b>minimum and maximum lap time</b> lets the app ignore crossings that cannot be a real lap.</li>
          <li><b>Drivers</b>: a name, and if you like a nickname, a three-letter callsign, a date of birth, a country flag and an avatar.</li>
          <li><b>Teams</b>: drivers who race together (see Teams, below).</li>
          <li><b>Slotcars</b>: a brand, manufacturer or model, scale, motor, tyres, gearing, weight and pictures. <b>Statistics</b>: a service interval (with a Reset button, and a <b>Service due</b> mark), mileage, wins, deslots and the best lap per track.</li>
          <li><b>Extra fields…</b> on every list adds fields of your own (text, number, date or pick-list). The forms are in folders you can keep closed.</li>
          <li><b>View settings</b> (on every page) opens a small bar where you turn the columns of the list, or the rows of the cards, on and off. It is kept for each page and view.</li>
          <li>Click a <b>row or a card</b> of Slotcars, Tracks or Drivers to see all of it in a window, like a trading card: the main picture, the details, the statistics and (slotcars) the other pictures, which you can click to see large. <b>Edit</b> opens the form.</li>
        </ul>`
        },
        {
          id: 'garage',
          title: 'Database lists',
          note: 'Cards, filters, retire, merge and a club list',
          body: `
        <ul>
          <li><b>The cards</b>: a car without a photo is drawn in its livery with its number, a driver has a helmet and their callsign, a track is drawn with its lanes. Under it are figures from your races: laps, best lap, last raced; races and wins; the record and who holds it.</li>
          <li><b>The bar on top</b>: Add, the search, filters with counts (Service due, Retired, the lanes), <b>Sort</b>, Cards or List, and <b>⋯</b> for Extra fields, View settings and Refresh.</li>
          <li><b>⋯ on a card</b>: a car can be <b>duplicated</b> (no number, no laps) or <b>marked serviced</b>; a driver can be <b>retired</b> (their results stay; Home no longer offers them) or <b>merged</b> into another driver who is in the list twice.</li>
          <li>In the <b>List</b>, tick rows to set the class of cars, mark them serviced, archive them, or retire drivers.</li>
          <li><b>Import a club list</b> (Drivers) reads a CSV file: Name, Nickname, Callsign, Country. Names already there are skipped.</li>
          <li>The <b>car editor</b>: The car (livery colours, Can it race?), Motor and gearing (ratio, one motor turn and top speed worked out), In the race, Service (a meter and a log). Archive, Reload and Save history are under <b>More</b>.</li>
          <li>The <b>track editor</b>: lanes as tiles, <b>Every lane</b> with its length and difference, a box per sector name. Driver and team editors show <b>On the record</b>.</li>
          <li><b>Delete</b> a driver with results offers <b>Retire</b> or <b>Merge</b> first; type the name to delete anyway.</li>
        </ul>`
        },
        {
          id: 'trackbuilder',
          title: 'Circuit designs',
          note: 'Import a circuit and map it to Live Track',
          body: `<ol>
          <li>Export <b>.slotforge.json</b> from SlotForge Circuit (formerly Track Builder). Open <b>Database → Tracks → Import from Circuit</b>, or a track’s <b>Track design</b> button.</li>
          <li>Create or update a track. Optionally copy its name, nominal lengths and picture. Existing measured lengths and race records stay unchanged by default.</li>
          <li>Map each timing lane to a different route. Set the finish-line section, position and direction, then confirm the preview arrows. For FreeForm, the percentage follows the reference lane around the whole drawing.</li>
          <li><b>Chart Editor → Live Track → Appearance</b>: choose <b>Original · Coloured Lanes</b> or <b>Circuit Artwork</b>. Both follow the imported lanes. Layout Editor has per-widget overrides; races use the track selected in Race Setup.</li>
          <li><b>Imported tuning profile</b> uses calculated lap duration, acceleration, braking and cornering. Other pace choices scale that motion to their lap benchmark. Only the crossings the device counts are laps.</li>
          <li>Supports older exports, routed and flowing tracks, FreeForm and squeezes. Tracking is 2D; no bridge, height or digital switching simulation. Unavailable routes use the oval. Designs travel with track exports and backups. Edits apply next race.</li>
        </ol>`
        },
        {
          id: 'settingsnavigation',
          title: 'Finding your App Settings',
          note: 'The Overview, and pages grouped by task',
          body: `<ul>
          <li>App Settings opens on the <b>Overview</b>: a tile for every page, grouped by task (<b>Look and feel</b>, <b>Race night</b>, <b>Your data</b>, <b>This computer</b>), saying how it stands; an amber dot asks for a look. The Race Director password is under <b>Race Director, Phones and tablets</b>; Database storage under <b>Backups and storage</b>.</li>
          <li>A page has a side list of its sections; pick one to open it. The settings search, Find and Help links go to where a setting is now.</li>
          <li>Settings save as you change them. Import, export and backup actions still need their own buttons. Import adds copies; restoring a complete backup replaces the database and asks for confirmation.</li>
        </ul>`
        },
        {
          id: 'racingrules',
          title: 'Racing Rules',
          note: 'Your club’s rules, written once, shown everywhere',
          body: `<ul>
          <li><b>Racing Rules</b> is a tab of its own: one text for the whole club, such as your code of conduct or how a deslot is put back.</li>
          <li>Write with a little formatting: headings, bold, colours, highlights, lists and alignment. It is saved as you type.</li>
          <li>The rules show on the <b>Racing rules</b> tile of the Live Race tab, and on phones and tablets.</li>
          <li><b>Export to PDF</b> makes a page to print or hang by the track.</li>
        </ul>`
        },
        {
          id: 'find',
          title: 'Find (Ctrl K)',
          note: 'Every driver, car, track, race, setting and Help topic',
          body: `<ul>
          <li>Press <b>Ctrl K</b> on any page, or <b>Find</b> in the menu. Type a few letters: <b>clb</b> finds Club Oval, and one wrong letter still finds it.</li>
          <li>The best match comes first, with what belongs to it: the races on a track, the team and races of a driver. The chips show one kind (Drivers, Races, Help…).</li>
          <li>On the right: a preview with figures and the actions. <b>Enter</b> does the first, <b>Tab</b> picks another (<b>Its races</b>, <b>Race with it: Home</b>, <b>The standings</b>).</li>
          <li>With nothing typed: <b>Recent</b> and <b>Do</b> (Start the race, Back up now, Add a driver…). Type <b>&gt;</b> to see only the things to do.</li>
          <li>Help for the page you are on: the <b>?</b> beside its title, or <b>F1</b>, opens its article beside the page.</li>
        </ul>`
        },
        {
          id: 'copyandorder',
          title: 'Copying setups and finding records',
          note: 'Independent copies and alphabetical lists',
          body: `<ul>
          <li>Tracks, Drivers and Slotcars appear alphabetically in both List and Grid views. Sorting ignores capital letters and treats numbers naturally: Car 2 comes before Car 10. Slotcars use their displayed brand, manufacturer and model.</li>
          <li>Use <b>Copy</b> beside Edit to make a separate Race Setup or saved system with the same settings. Copies are named “(copy)”, then “(copy 2)” and so on; edit the copy to rename it. Chosen tracks and linked systems stay selected. The original is unchanged.</li>
          <li>Some specialised editors call this action <b>Duplicate</b>. Balance of Power and Time Tokens are shared settings rather than saved setup lists.</li>
        </ul>`
        },
        {
          id: 'recordbook',
          title: 'Record Book',
          note: 'Track records, the race log, a driver, a correction',
          body: `<ul>
          <li><b>Racing Records</b> opens with the <b>track records</b> as cards: the record, who holds it, the car, when it was set. <b>Beaten 4×</b> opens the history of the record: each time it was beaten, by how much and how long it stood. <b>⋯</b> on a card can take the lap out of the records (the lap stays in its race; the next fastest takes over).</li>
          <li>The <b>bar</b> finds races by name or driver and filters by track, driver, kind (Races, Heats, Practice, Qualifying, Championship) and period. <b>⋯</b> saves the list as a CSV file.</li>
          <li>The races are listed by <b>month</b>, newest first, with the winner, second and third, and the best lap. Click one to open its full report; <b>Record book</b> takes you back.</li>
          <li>On the right: a driver's <b>personal bests</b> (and how far from the record), their <b>form</b> in the last races, and <b>Full history</b>: races, wins, podiums, a line of their places and every race.</li>
          <li><b>Correct the result…</b> in an opened race adds time, takes laps away or puts a car out after the race was saved, with a reason. The order is worked out again and a championship follows it; the report says it was corrected. Heat races and races scored by points cannot be corrected this way.</li>
        </ul>`
        },
        {
          id: 'statistics',
          title: 'Statistics',
          note: 'Drivers, cars and tracks in figures',
          body: `<ul>
          <li><b>Database › Statistics</b> shows <b>Drivers</b>, <b>Cars</b> and <b>Tracks</b>. On top, <b>the club</b>: races, laps, distance, who won most, the car raced most and the busiest track. Search a name and choose the order; a card opens its page.</li>
          <li>A <b>driver</b>'s page is the one of the Record Book: figures, form, highlights, cars, tracks, head to head and every race.</li>
          <li>A <b>car</b>'s page: races, wins, podiums, the average place, laps and distance, its best lap, the distance since its last service, its form, the drivers who raced it and its best lap on every track against the record.</li>
          <li>A <b>track</b>'s page: the record and how it fell, the average lap, the fastest drivers and the cars. There are no lane statistics: a digital car changes lanes, so a lap belongs to a car, not to a lane.</li>
          <li>Pit laps, red-flag laps and laps marked too slow count as laps driven but not in the averages and records. <b>Time Token Sessions are not counted</b>: they keep their own Token Records.</li>
          <li><b>Statistics</b> on the card of a slotcar, driver or track, and a driver's name in the Record Book, open these pages.</li>
        </ul>`
        },
        {
          id: 'results',
          title: 'Results and Records',
          note: 'What has been driven',
          body: `
        <ul>
          <li>Find <b>Racing Records</b> and <b>Token Records</b> in the last Database sub-tab. They are separate pools, so a token lap never changes a racing record.</li>
          <li><b>Track records</b>, <b>Personal bests</b> and <b>Sessions</b> (called <b>Stints</b> for tokens) keep the results. Open a session for standings, laps, median and average lap, consistency, speed, distance, pits and penalties.</li>
          <li>Use <b>Previous</b> and <b>Next</b> to browse each section. Sessions load when opened, with 100 lap times per page. Statistics always include the complete session, and PDF export includes every lap when selected. If records change while browsing, the pages refresh to keep the results consistent.</li>
          <li>An invalid, removed or out-of-range lap stays visible with a strike-through. It never counts for results records, a Personal Best or a Track Record. This includes the lap interrupted by a red flag.</li>
          <li><b>View settings</b> chooses table columns. <b>Export to PDF</b> chooses the results, heats, laps and columns to print.</li>
          <li>A trophy marks a race winner (not in practice or qualifying); an adjusted result says so beside the driver. <i>Total time</i> is also available as a Leaderboard sort.</li>
          <li><b>The screen after a race:</b> the buttons at the bottom right show the result, the title fight, the photo finish or the race story, each as large as the screen. The second screen shows them in turn. From 12 cars on the result stands in two columns. More actions are under <b>More</b>.</li>
        </ul>`
        },
        {
          id: 'calculations',
          title: 'Calculations',
          note: 'Understand and choose the rules behind the numbers',
          body: `
        <ul>
          <li><b>App Settings → Calculations</b>: seven topics. <b>Try it</b> (nothing is saved) sits beside <b>Your rules</b> (used in new races) with one <b>Save</b> bar and <b>Undo</b>; the formulas below show your numbers.</li>
          <li>Try it follows unsaved rules, can <b>Compare with</b> another system and use the laps of a <b>real race</b>. <b>Find a calculation</b> searches every topic; <b>Formula sheet</b> saves them all as one page.</li>
          <li>The Push &amp; Save benchmark: median, average, weighted, trimmed average, previous, best or Track target, with history and minimum samples. A lap is never its own reference.</li>
          <li>Weighted favours newer laps. Trimmed removes 10% at each end (fewer than ten samples: an ordinary average). Averages and median need three laps, previous and best one.</li>
          <li><b>Push &amp; Save</b> sets pace-related tyre wear and fuel use, each with its own switch. Base wear, weather and temperature still apply.</li>
          <li><b>Estimates</b> chooses median or average and the history for gaps and Fuel Range.</li>
          <li>Running and recovered races keep their starting rules. Full-yellow saving never teaches the benchmark.</li>
        </ul>`
        },
        {
          id: 'servicestop',
          title: 'Service Stop',
          note: 'Hold the car in the pit lane for a timed stop',
          body: `
        <ul>
          <li><b>Race Setup &gt; Service Stop</b> holds the stop while you service the real car, even without race systems. Off restores pit stops that end when the car leaves the pit lane, and keeps your settings.</li>
          <li>Drive into the pit lane and stop: with a timing device the stop starts <b>when the car stands still</b>; without one, once pit entry is confirmed. The device holds the car until the stop ends. Laps are ignored meanwhile.</li>
          <li>Every kind of pit work uses <b>the same hold</b> (repair, stop-and-go, tyres, fuel, a swap, the spare engine); a release ends them all.</li>
          <li>Fuel, tyres and repairs keep their actual durations: together, sequentially, or per system. In a 30-second stop, 15 seconds of fuel then 2 of tyres leaves 13 seconds waiting. <b>Penalty time always adds afterward</b>. Driver swaps keep their own rules.</li>
          <li><b>Timer ends pit stop</b>: releases at the deadline. <b>Race Director ends pit stop</b>: waits for Release car.</li>
          <li>Pause freezes the timer. The director can release in any mode. Early release keeps fuel added and completed jobs; unfinished tyres/repairs stay unchanged and unserved penalties remain. Random Flag pit-exit holds must clear first. The car's next pit stop counts once it has left the pit lane. Recorded pit duration includes entry confirmation; service time is equal for all cars.</li>
        </ul>`
        },
        {
          id: 'setups',
          title: 'Race Setup',
          note: 'Race setups, fuel, penalties, balance of power and time tokens',
          body: `
        <ul>
          <li><b>Race Setups</b> bring together a session's track, format, end rule, systems, screens and audio. The race systems in the side list hold reusable rules; choosing one does not change the others.</li>
          <li><b>The race</b> chooses the kind (Practice, Qualifying, Qualy Shootout, Race, Heats, Endurance or Time Tokens), the track, the length and the winner. <b>Rounds</b>: a shootout's rounds, their minutes and the break between them.</li>
          <li><b>Start and flags</b> holds the start lights (out after at least and at most), the first lap, what happens after a red flag, and Track Call in one place.</li>
          <li>In <b>Race systems</b>, every chosen system has its switch <b>On at the start</b> on its own row. Turn it off without losing its saved setup. <b>Pits and service</b> has the pit lane time and the Service Stop.</li>
          <li><b>Screen and sound</b> chooses the main Race screen, the Second Display and the Audio Set. <b>Car control</b> lets damage, failures, an empty tank and Balance of Power slow the car itself (oXigen, Scalextric Pro; on Carrera the damage levels, with <b>Reprogram the speed during a race</b>), and sets up the ghost car. A setting your timing hardware cannot do is not shown; the setup keeps it for other hardware, and the check on Home says so.</li>
          <li>The side list: <b>Fuel Systems</b>, <b>Penalty Systems</b>, <b>Damage Systems</b>, <b>Safety Car Systems</b>, <b>Tyre Wear Systems</b>, <b>Weather Systems</b>, <b>Push &amp; Save Systems</b>; the Events: Championships; then More. A dot marks a system in use.</li>
        </ul>`
        },
        {
          id: 'setupwords',
          title: 'Race Setups in words',
          note: 'Cards, kinds and the sentence in the form',
          body: `
        <ul>
          <li>Every setup has <b>This race in one line</b>, a sentence with chips that changes with the settings. A section in the rail says <b>Set</b> when it is filled in or changed, and <b>Missing</b> when something essential is missing.</li>
          <li><b>Table</b> and <b>Comparison rows</b> change the overview. Cards show how the session ends, who wins and square icons for linked Race Systems. Highlighted means on; dimmed means off. Hover for the system name and state. Switching updates the saved setup, not an active race. <b>Start from a kind</b> opens Practice, Qualifying, Race or Time Tokens already chosen.</li>
          <li>The left rail opens each section: The race, Rounds (a Qualy Shootout), Heats, Start and flags, Driver swaps, Race systems, Screen and sound, Pits and service and Car control. The note beside each row is a quick summary; click it to jump there.</li>
          <li>Buttons and cards choose a small set of options; switches turn one rule on or off. <b>Used by</b>, below the rail, lists championships that use the setup. Older setups stay compatible.</li>
        </ul>`
        },
        {
          id: 'types',
          title: 'Kinds of session',
          note: 'Kind, Format and Swaps',
          body: `
        <ul>
          <li>A race setup asks three short questions: the <b>Kind of session</b>, the <b>Format</b> of a race (<b>One race</b> or <b>Heats</b>) and <b>Teams swap drivers in the pits</b>. They replace the old Session type list; older setups open as they were.</li>
          <li><b>Free practice</b>: ranks the drivers by their best lap. It runs until you stop it, or for a time: then each car finishes the lap it is driving.</li>
          <li><b>Qualifying</b>: a timed session ranked by best lap. Two drivers with the same best lap: the one who set it first ranks higher. It sets the starting grid of the next race on the same track (Home).</li>
          <li><b>Race</b>: over after laps, a distance or a time (<i>The race is over after</i>). Laps or distance: the first to reach them wins; then every car drives all its laps, or everyone finishes the lap they are on, or it ends at once (see Distance races). A time: when it is up every car finishes on its next crossing of the line (that lap counts), and the most laps wins, then the lowest total time (or <i>Cars are compared by</i> Distance, see Time races by distance).</li>
          <li><b>One event</b>: a race with its own practice and qualifying.</li>
          <li>The <b>Format Heats</b>: several heats, each over after laps, time or distance; the overall result adds them up (see Heat races).</li>
          <li><b>Teams swap drivers in the pits</b>: a long race for teams, where the drivers of a team swap at the wheel in the pits (see Endurance Race, below).</li>
          <li><b>Time tokens</b>: not a race. You sell track time per car (see Time Token Sessions below).</li>
        </ul>`
        },
        {
          id: 'raceevent',
          title: 'One event: practice, qualifying and race',
          note: 'One race setup for the whole event',
          body: `
        <ul>
          <li>In the race setup of a <b>Race</b> or an <b>Endurance Race</b> (not in heats), give <b>Practice before the race</b> and <b>Qualifying before the race</b> a number of minutes. 0 leaves a part out.</li>
          <li><b>Home</b> shows the parts. You choose the drivers, cars and controllers once, for all of them. <b>Start</b> runs the part marked <b>Next</b>; when its results are saved, the finish screen goes on to the next one.</li>
          <li>Click another part to <b>skip</b> one or to run one again: the last run counts. <b>Start over</b> begins a new event.</li>
          <li>The qualifying sets the <b>starting grid</b> of the race. When you skip it, the race has no grid.</li>
          <li>The teams of an Endurance Race can swap drivers in the practice and the qualifying too, with <b>Swap done</b>: no swap is due and there are no penalties.</li>
          <li>The results and the PDF of the race show the practice and the qualifying before it. Each part is also saved on its own.</li>
          <li>In a championship only the race of the event counts: its qualifying gives no pole points. A <b>Resource System</b> counts for the race only.</li>
        </ul>`
        },
        {
          id: 'distance',
          title: 'Distance races',
          note: 'Race for a distance, not for laps or time',
          body: `
        <ul>
          <li>A race, the heats of a heat-based race and an Endurance Race can be limited by a <b>distance</b>: choose it under <i>The race is over after</i> (or <i>Each heat is over after</i>). The laps follow from the track length (Database, Tracks): a digital car changes lanes, so every car drives the same lap. Home says when a track has none.</li>
          <li>A car is only seen at the line, so it drives whole laps: on to the line after the distance, or to the nearest lap.</li>
          <li>The first car to drive its distance wins. The others rank by the distance they drove, and a gap is the time between two cars at the same distance. <i>The race may take at most</i> is a safety net.</li>
          <li><b>Driver swaps by distance</b>: in an Endurance Race choose <i>Distance</i> for the swaps. A swap is due after so many metres (or feet), <i>at the line</i> or <i>anywhere on the track</i> (worked out between two crossings). <b>Driver Swap Timer</b> shows "Swap in 12 m"; <b>Driver Swap Signal</b> flashes "Alex → Sam" until the swap is made. The results give every driver's distance.</li>
          <li>The Layout Editor folder <b>Position and Progress</b> has Distance Driven, Distance To Go and Laps To Go. <i>Smoothly</i> counts between two crossings from the lap time; <i>exact</i> changes at the line. They work in any race with laps. The text widgets know {distance}, {distleft}, {lapstogo} and {racedistance}.</li>
        </ul>`
        },
        {
          id: 'comparedist',
          title: 'Time races by distance',
          note: 'Rank a race or heat of a set time by the distance driven',
          body: `
        <ul>
          <li>A race or a heat limited by a <b>time</b> has the setting <b>Cars are compared by</b>: <i>Laps</i> (the standard) or <i>Distance</i>.</li>
          <li>By distance the car that drove the furthest wins: the laps times the length of the track (Database, Tracks). With the same distance, or with laps the same laps, the shortest time wins.</li>
          <li>The time ends the race as before: when it is up, every car finishes on its next crossing of the line, and that lap counts.</li>
          <li>The track needs a length: Home says when it has none, and the race can not start. The heat results keep the metres of every car, and a saved result says it was ranked by distance.</li>
        </ul>`
        },
        {
          id: 'heatraces',
          title: 'Heat races',
          note: 'How the heats are planned',
          body: `
        <ul>
          <li>A digital car changes lanes, so a heat says <b>who races</b>, not in which lane. A heat holds as many cars as race at once on the track (<b>Cars that race at once</b>, Database › Tracks), at most what the timing hardware can race: Carrera 6, oXigen up to 20 per track.</li>
          <li><b>How the heats are planned</b> has three choices: you choose the number of heats; <b>every driver races the same number of heats</b> (you say how many); or <b>round robin</b>, where every driver meets every other driver (with <i>Give everyone the same number of heats</i> on, a few heats are added so nobody races less than the busiest driver). In every plan the cars (controllers) are shared as evenly as possible: in a heat each driver has a car slot, Car 1, Car 2 and so on, and takes its controller.</li>
          <li>A race setup made with a lane rotation (a <b>Rotation setup</b>, or the plan <b>Every lane once</b>) still opens and runs: its heats are planned from its own heat settings (Every lane once as Same for every driver), and Home says so.</li>
          <li><b>Who races together</b> can use the latest qualifying on the track: the fastest drivers together (the best heat last), or every heat with fast and slow drivers mixed.</li>
        </ul>`
        },
        {
          id: 'solo',
          title: 'Solo',
          note: 'Just you and one car: practice on your own',
          body: `
        <ul>
          <li>Choose <b>Solo</b> as the kind of session in a race setup. On Home pick the driver and the car, then <b>Start solo</b>. The car is Car 1 (its controller comes from the pairing), it counts laps, and it runs until you stop it, like a Free practice.</li>
          <li>A digital car changes lanes by itself, so there is no lane to choose or switch: every lap is the car's lap.</li>
          <li>In the Layout Editor, set a widget to <b>Followed</b>: in a Solo session it shows the Solo car; in other races it keeps its own car.</li>
          <li>The results show your laps <b>by car</b>, with the best and the average. To change car, stop (the session is saved) and start Solo again with the other car.</li>
        </ul>`
        },
        {
          id: 'swapseats',
          title: 'Swap Seats',
          note: 'Every car keeps its slot, the drivers move',
          body: `
        <ul>
          <li>In a heat race, set <b>The cars</b> (Race Setup, Heats) to <b>Swap Seats</b>. Every car slot (Car 1, Car 2 … and its controller) then has its own car for the whole race, and the drivers move from car to car over the heats, so they drive every car. The car is no excuse.</li>
          <li>On Home you choose the car of every car slot; the participants have no car of their own. Every participant shows how many heats they race and how many of the cars that is. With as many heats per driver as there are cars in a heat (<b>Same for every driver</b>), every driver drives every car once.</li>
          <li>Between the heats the line-up shows the car of every slot and who gets in. The saved race keeps the car of every slot with each heat, and the results show the cars: the laps, the best lap and who drove it, for every car. Each lap is saved with the car that drove it, so the car records stay right.</li>
          <li>Swap Seats does not go with a Multi-Class System or with virtual rivals. Teams work: one driver of the team in each heat.</li>
        </ul>`
        },
        {
          id: 'heatplan',
          title: 'Heat plan and break',
          note: 'See, change and time the heats',
          body: `
        <ul>
          <li>On Home, <b>Choose drivers…</b> says who races; Grid makes the <b>heats</b>, and what you see is what is raced. Everyone keeps the same controller; with more drivers than cars a heat says when someone takes another (<i>usually 3</i>). Click a name for the car or the controller. <b>Shuffle</b> makes another plan. <b>Change by hand</b>: drag a driver to another place, or click one and then the other, and the two swap. A driver can not race twice in a heat. <b>Reset my changes</b> brings back the plan that was made.</li>
          <li>On the Race tab the <b>Heat list</b> shows every heat with its drivers by car ("Car 1: Alex"), the heat that is racing or next, and for a finished heat its winner and the points, laps or times. The <b>Heat List</b> widget shows it on the Live Race page, and the <b>Next Heat</b> widget shows only the drivers of the heat that comes next, with their cars (before the start, while a heat is racing and between two heats, with the countdown of the break; "Race finished" after the last). <b>Print the heat list</b> (<b>Print</b> on Home) makes a PDF sheet. The audio call <b>line-up</b> reads the drivers of the next heat.</li>
          <li><b>Break between heats</b>: with a number of seconds, the race counts down after each heat (the Race Info widget and the Live Race page show "next heat in 1:30"). <b>The start lights begin by themselves when the break is over</b>, off or on: off waits for Start; Start (Space) always starts the next heat at once, and Stop ends the race.</li>
        </ul>`
        },
        {
          id: 'teams',
          title: 'Teams',
          note: 'Drivers who race together',
          body: `
        <ul>
          <li>On the <b>Teams</b> page of the Database you make a team: a name, a picture and its drivers, in the order they take their turn. A driver can be in more than one team. A driver who is deleted leaves his teams.</li>
          <li>On the <b>Home tab</b> a session with teams (an Endurance Race, or heats whose participants are teams) has a <b>Team</b> on every car; the driver is then one of the team. A session without teams has no Team choice. The <b>Team Name</b> and <b>Team Picture</b> widgets show the team of the car (or one team you choose), {team} works in custom texts and audio calls, and the results get a Team column.</li>
          <li>The participants of a heat race can be <b>teams</b>: choose Teams in the race setup (<b>The heats are raced by</b>). On Home you choose a team and a car for each. In every heat one driver of the team drives: <b>in turn</b>, <b>by lot</b>, or the one you choose before the heat.</li>
          <li>A driver who is in two teams drives for one of them in a heat. The result has a row per team with the drivers who drove for it; every lap still counts for the driver who drove it.</li>
        </ul>`
        },
        {
          id: 'endurance',
          title: 'Endurance Race',
          note: 'Teams that swap drivers in the pits',
          body: `
        <ul>
          <li>Choose <b>Race</b> and turn on <b>Teams swap drivers in the pits</b> (an Endurance Race). A team shares one car, and its drivers take turns. Give every car a <b>Team</b> on Home. The race is by time, by laps, or heat by heat (the Format <b>Heats</b>).</li>
          <li>The folder <b>Driver swaps</b> of the race setup says when a swap is due: <b>every so often</b>, <b>at fixed moments</b> (30 minutes, 2 hours), or <b>free</b> within the shortest and longest stint. Count them in minutes, in laps or in distance (see Distance races). You can also set the least and the most a driver drives in the whole race.</li>
          <li>The swap is made when the car stops in the pit lane, or when <b>Swap done</b> is pressed on the Race Director page or a phone. The driver who steps in is the next one in the team's order, chosen at each swap, or picked by lot.</li>
          <li>When the swap is late, the laps keep counting or stop counting, and the team can get penalty points (they need a penalty system), again and again if you like.</li>
          <li>The widgets <b>Current Driver</b>, <b>Next Driver</b>, <b>Driver Swap Timer</b> (amber before the swap is due, red when it is late) and <b>Driver Swap Signal</b> (a big SWAP, flashing) show it on the timing page (folder <b>Team and Swaps</b>). The audio folder <b>Endurance</b> says "{team} needs to swap positions! Box Box!" and who came in and who took over.</li>
          <li>The results show every driver's time at the wheel and stints. A race that a crash or a power cut stops, also a heat race, can be continued from the Home tab.</li>
        </ul>`
        },
        {
          id: 'damage',
          title: 'Damage System',
          note: 'Damage points, and the stop in the pits that repairs them',
          body: `
        <ul>
          <li>A damage system (Race Setup, <b>Damage Systems</b>) gives cars <b>damage points</b>. Every <b>level</b> (Light damage from 3 points, Medium from 6...) says how long the car must stand still in the pit lane to be repaired, whether it should pit <b>whenever it can</b> or <b>as fast as it can</b>, and can have a deadline in laps. The highest level reached counts. Choose it in the race setup (<b>Damage system</b>); it works in a race and a timed race.</li>
          <li>Points come from <b>incidents</b> (Contact +2, Hard crash +4: buttons on the race screen, the Race Director page and phones, and -1 to take a point back) and from a <b>deslot</b> (see <b>Damage from the device</b>; without one, a lap over the track's <b>Deslot time</b>, Tracks, Lap time limits).</li>
          <li>After the stop the damage is gone. The repair can run <b>at the same time</b> as refuelling and a driver swap, or <b>after</b> them. Where the device cannot hold the car, a car that leaves too early keeps its damage; with a penalty system that, and a lap after the deadline, cost penalty points.</li>
          <li>A level can <b>retire</b> or <b>disqualify</b> the car when it stops in the pits; its laps count until then. A slot car with a <b>Damage factor</b> above 1 takes more damage.</li>
          <li>The widgets <b>Damage</b> and <b>Repair Timer</b> (Layout Editor, folder <b>Slotcar</b>), {damage} in texts, and the audio folder <b>Damage</b> show and say it. The results list the points, repairs and time in the pits, in a heat race per heat too.</li>
        </ul>`
        },
        {
          id: 'carfailures',
          title: 'Car Failures',
          note: 'Failures that strike a car at random, and the stop that clears them',
          body: `
        <ul>
          <li>A <b>Damage System</b> can have <b>Car Failures</b>: faults that strike a car at random, without a hit. Switch them on in the folder <b>Car Failures</b> of the system (off to begin with). The standard four: Lift and Coast, Slow Puncture, Brakes not working, Engine Failure, Box to Retire (<b>Add the standard failures</b> brings them back).</li>
          <li>A failure has a <b>name</b>, a <b>level</b> (its rules: pit whenever you can or as fast as you can, a deadline in laps, repair, retire or disqualify), a <b>chance</b> and <b>Stand still (s)</b>, the seconds in the pit lane that clear it.</li>
          <li>The chance is that a car gets the failure at some point in the race: 5% is about 1 car in 20. It is rolled at the start, at a random moment between the <b>earliest</b> and <b>latest moment</b> (% of the race), never in the first or last lap; <b>Failures for a car in a race, at most</b> is the limit. A slot car with <b>Failure factor</b> 2 has twice the chance, 0 never has one.</li>
          <li>A failure adds <b>no damage points</b>. One stop clears it and any damage (the longest job counts, or both after each other, as the damage system says). Leaving early, or a lap late, costs penalty points like damage.</li>
          <li>On the race screen and the Race Director page the folder <b>Car Failures</b> can <b>Give</b> a car a failure (chosen, or at random) or <b>Clear</b> it; clearing also brings back a car a failure retired.</li>
          <li>The widget <b>Car Failure</b> (folder <b>Slotcar</b>), <b>{failure}</b> in texts, the audio folder <b>Car Failures</b>, the log and the results show it.</li>
        </ul>`
        },
        {
          id: 'systemforms',
          title: 'Penalty, Damage, Weather and Tyre wear systems in words',
          note: 'The form with a rail, in the colour of the system',
          body: `
        <ul>
          <li>The form of a <b>Penalty</b>, <b>Damage</b>, <b>Weather</b> or <b>Tyre Wear System</b> has the colour of its tab: yellow, red, blue, purple. They stay separate systems.</li>
          <li>At the top: the name and <b>Ready to use</b> (green) or <b>Give it a name</b> (amber). The note says what the system is, then reads it back to you <b>in plain words</b> while you type.</li>
          <li>All sections are on one page. The <b>rail</b> is its table of contents: a click scrolls there, and it shows where you are. A dot marks a change (red) or something missing (amber). Penalty: Points and what they cost, Named penalties, and under <b>Only if you need it</b> Disqualification. Damage: The repair stop, Damage levels, Incidents, and under <b>Only if you need it</b> Car failures. Weather: The rain, Tyres, and under <b>Only if you need it</b> Hindering the cars and Track conditions. Tyre wear: Wear, Worn tyres, Pit stops and sets, Warnings, and under <b>Only if you need it</b> Temperature and Weather.</li>
          <li><b>Used by</b> lists the race setups that use the system. What is stored does not change, so every system opens as it was.</li>
        </ul>`
        },
        {
          id: 'systemformsmore',
          title: 'Safety car, Push and save and Fuel systems in words',
          note: 'The same form, in orange, lime and green',
          body: `
        <ul>
          <li>The form of a <b>Safety Car</b>, <b>Push and Save</b> or <b>Fuel System</b> has the same frame as the other systems (see the folder before this one), in the colour of its tab: orange, lime and green. They stay separate systems, and what is stored does not change, so every system opens as it was.</li>
          <li>Safety car: <b>Under the Safety Car</b> (the pace, the lanes, overtaking), <b>Target pace</b> (a reference Track and the target lap time), <b>Penalty points</b>, <b>Pit work</b> and, under <b>Only if you need it</b>, <b>Random flags</b>. The rules apply whenever yellow is raised, including Track Call. A bar shows where in the race a flag can come, and the words say how many flags and how long each lasts.</li>
          <li>Push and save: <b>What it changes</b> (three ready-made systems as cards), <b>Push and save</b> (a bar from flat out to the most saving pace), <b>How much</b>, <b>Effort and push-to-pass</b>, and under <b>Only if you need it</b> <b>Which laps count</b>. A most saving pace that is not above the normal pace is told at once and cannot be saved.</li>
          <li>Fuel: <b>Tank and pit</b> has tank capacity, fuel per lap and refuel speed, with live estimates for a full tank and an empty-to-full stop. <b>Empty tank</b> says what happens when there is no fuel left. Under <b>Only if you need it</b>, <b>Pace reference</b> takes a Track target time or a Manual time for a legacy Push &amp; Save system.</li>
        </ul>`
        },
        {
          id: 'heatresults',
          title: 'Heat results',
          note: 'How the heats add up',
          body: `
        <ul>
          <li><b>How the heats are added up</b> can be <b>Total</b> (all heats), <b>Average</b> (the <b>average per heat</b>, fair when drivers race a different number of heats) or <b>Best heats</b> (<b>only the best heats</b> of every driver). <b>Drop the worst heat</b> takes away each driver's worst heat. With points you can give <b>bonus points for the fastest lap</b> of a heat. <b>A tie is decided by</b> chooses between the other measure, the fastest lap, the most heat wins and the lowest total time.</li>
          <li><b>The overall winner is</b> follows how the heats are limited. <b>Heats of a time</b>: the most laps wins, then the lowest total time (when the cars are compared by distance: the furthest total distance, then the lowest total time). <b>Heats of laps or a distance</b>: <b>total time, then laps</b>: the lowest total of the finish times wins. Points are there for every kind of heat.</li>
          <li>A driver who did not finish a heat ranks below those who did, by laps, or, with <b>A heat that is not finished</b> on estimate, gets a finish time worked out from their own average lap. Setups from before 1.65.0 count what they counted.</li>
          <li>When something other than the standard is chosen, the race screen, the saved results and the PDF report say how the result was counted and show a <b>Result</b> column.</li>
        </ul>`
        },
        {
          id: 'heatfinals',
          title: 'Finals',
          note: 'A final A and a final B after the heats',
          body: `
        <ul>
          <li><b>Finals after the heats</b>: none, a final A, or a final B and a final A. The best drivers of the heat result race the final A, with as many drivers as race at once (the cars in a heat). The final B is the next group (when at least two drivers are left) and races first. A final has its own length in laps or minutes (0 is as long as a heat).</li>
          <li><b>What the finals decide</b>: the final places (the heat result only decides who races in which final), or the result of the final is <b>added to the heat result</b>. It is not averaged or dropped. Either way the A final drivers stay above the B final drivers.</li>
          <li>In a final everyone keeps the controller of the heats; when two drivers shared one, the better placed keeps it. With Swap Seats the best-placed driver takes Car 1, the next one Car 2, and so on.</li>
          <li>The audio sets have two more calls, <b>next final</b> and <b>final finished</b>, and a <b>{final}</b> word.</li>
        </ul>`
        },
        {
          id: 'totaltime',
          title: 'Total time',
          note: 'How long a driver has been racing',
          body: `
        <ul>
          <li>The <b>Total Time</b> widget (Layout Editor, folder <b>Lap Times and Records</b>) shows how long a driver has been racing. It counts up from the start and stops when the car has finished: all its laps or its distance driven, or the time is up and the car has crossed the line. A car that is out keeps the time of its last lap, and a car that is still racing when the race is stopped has the time the race lasted.</li>
          <li><i>Time of</i> chooses this race or heat, all heats so far (the heats that are done plus the one that is racing, whatever lane the driver raced in) or both.</li>
          <li><i>Penalties</i> chooses the time the results count (with the time penalties and the corrections of the review) or the time on the clock.</li>
          <li>In a leaderboard row design it is a column like any other. The leaderboard's <b>Order by</b> has <i>Total time</i> for this race or heat and for all heats so far: the shortest time is on top, and the cars that are still racing, or are out, stay below the cars that finished.</li>
        </ul>`
        }
      ]
    ],
    [
      'Racing',
      [
        {
          id: 'start',
          title: 'Starting a race',
          note: 'Lights, flags and the first lap',
          body: `
        <ul>
          <li>A fresh install shows the <b>setup guide</b> on Home: track, drivers, cars (from the shared library too), timing hardware (connect it right there), the controllers of the cars, commentary, and a 3-lap test race. A page it sends you to has <b>Back to the guide</b>; App Settings, Updates and help starts it again.</li>
          <li>Press <b>Space</b> (or Start). The five lights come on one by one, then go out after a random time between the shortest and longest <b>Start Lights Off Timer</b> values. The race starts as the lights go out.</li>
          <li>Lights follow the racing flags: green while racing, yellow under yellow and red under a red flag.</li>
          <li><b>After a red flag</b> is either Start immediately or Countdown Timer. A red-flag interruption marks the affected lap invalid, so it cannot make a fastest lap or record.</li>
          <li><b>The first lap</b> either starts timing on the first crossing (Formation Lap) or lets the first crossing count as a lap.</li>
          <li>The Track Call button follows the behaviour chosen in Start and flags.</li>
        </ul>`
        },
        {
          id: 'enduranceswaps',
          title: 'Swaps in the pit lane',
          note: 'A held standstill, the level follows the driver, the stint card',
          body: `
        <ul>
          <li>A swap is made when the car <b>stops in the pit lane</b> while a swap is due: it is held for the swap seconds (oXigen 0 %, Scalextric Pro power 0, Carrera with <b>Hold cars that must stand</b> on; else the driver waits) and released by itself. <b>Swap done</b> stays for a track without a pit lane.</li>
          <li><b>The level follows the driver</b>: after a swap the car takes the incoming driver's level, with rookie protection for a Kid or a Rookie. On Carrera it is written at the next programming.</li>
          <li>The <b>stint card</b> in the Endurance folder shows the stint so far: full throttle, deslots, lane changes and fuel a lap, the clean pace and the tyre.</li>
        </ul>`
        },
        {
          id: 'screen',
          title: 'The race screen',
          note: 'Keys, buttons and the end of a race',
          body: `
        <ul>
          <li>The race screen shows the chosen timing layout; a different layout can go on a second screen. <b>Simulated cars</b> races without hardware.</li>
          <li>Keys: <b>Space</b> starts, pauses and resumes. <b>Y</b> yellow flag, <b>R</b> red flag, <b>S</b> stop (it asks once). <b>1 to 8</b> count a lap for that car without hardware, <b>Shift + 1 to 8</b> send it into the pit, <b>Ctrl + 1 to 8</b> make a call from it. More cars: see The car table.</li>
          <li><b>Full screen widgets</b> (or <b>F</b>) shows only the widgets, as large as the window allows. <b>Esc</b>, <b>F</b> or the <b>Exit full screen</b> button goes back.</li>
          <li>A race keeps running when you open another tab. A <b>Race</b> tab with a green dot takes you back to it. The keys above only work on the Race tab. Only one race can run at a time.</li>
          <li><b>Review laps</b> marks a lap invalid or deletes it during the race. After a race or heat <b>Director's Final Check</b> opens: review laps, disqualify, adjust race time, laps and championship points, then <b>Finalize</b>. <b>Your changes</b> lists every correction and what it did to the place (<b>Undo the last change</b>). A heat can be <b>run again</b>; <b>Delete the whole race</b> also deletes the heats already saved.</li>
          <li>The second screen, and the finished timing page, show the <b>Results Wall</b> Victory Spotlight until a new race starts. It celebrates the winner and compares the facts chosen in Customization.</li>
          <li>Coloured Race Director folders offer Track actions, car cards, Weather, Tyre Change and Endurance when the race uses them.</li>
        </ul>`
        },
        {
          id: 'sectors',
          title: 'Sectors',
          note: 'Where a car that did not finish was last seen',
          body: `
        <ul>
          <li>When the lead car finishes and the race stops, or you stop the race, the cars that did not finish have driven different laps. With the same laps only the order they crossed the line is known. <b>Sectors</b> say more.</li>
          <li>Database, Tracks, the group <b>Sectors</b>: the <b>number of sectors</b> and, if you like, a name for each (separated by commas). <b>Sector 1 starts at the timing line</b>, and they follow in the order the cars drive them.</li>
          <li>In the review, before <b>Finalize results</b>, every car that did not finish has <b>Last seen in</b>: choose its sector. Of two cars with the same laps the one in the <b>later sector</b> ranks higher, but never above a car with more laps (in a race by distance: more distance).</li>
          <li>Two cars in the same sector: the small <b>arrows</b> put one ahead of the other. A car with no sector ranks behind those with one; with no sector chosen the order is as it was: who crossed the line first.</li>
          <li>The result keeps it: <i>11 + sector 3</i> in Results and Records and on the PDF.</li>
        </ul>`
        },
        {
          id: 'director',
          title: 'Race Director, flags and penalties',
          note: 'Control the race from anywhere',
          body: `
        <ul>
          <li>The <b>Race Director</b> page (Live Race tab) has Start, Pause, Yellow, Red and Stop, the calls and folders. It also works on a phone or tablet, behind a password.</li>
          <li>The standard view uses <b>car cards</b>. In <b>Folders</b> view (App Settings, Race Director), open <b>Adjust</b>: pick a car, then press the pads, <b>[+] value [−]</b>: penalty points, damage points, time, laps, championship points, also during the race. Undo takes the last one back. Values and layout: App Settings, Race Director.</li>
          <li><b>Penalty points</b> use the selected system’s consequence table: added time, deducted scoring laps, mandatory pit stops or a combination. The highest reached level sets the consequence.; <b>Disqualification and automatic points</b> controls limits and empty-tank points.</li>
          <li><b>Special penalties</b> are named buttons that add points and/or time, deduct scoring laps or require a pit stop. Older saved Drivethrough and Stop-and-Go rules retain their original behavior.</li>
          <li>A <b>call from a driver</b> raises the yellow flag and waits for the Race Director, who dismisses it or gives a penalty point.</li>
          <li><b>Safety Car target lap time</b> is set in Safety Car Systems. A full lap under yellow that is too fast is called out, marked in lap review and can cost penalty points. Start and flags chooses Track Call behavior; the retired Yellow flag setup fields are ignored.</li>
          <li>The <b>Track Call</b> button can raise the flags and stop or release the cars. You choose how in the race setup.</li>
        </ul>`
        },
        {
          id: 'lanecards',
          title: 'Car cards',
          note: 'The Race Director, a card for each car',
          body: `
        <ul>
          <li>The Race Director (race screen and Race Director page) has a <b>card for each car</b>: the driver and the car, a chip that says how the car is doing (<i>All clear</i>, <i>+5 s</i>, damage, a failure, <i>Disqualified</i>) and a pad for each of penalty points, time, laps, damage points and championship points that the race has. Two cars: two cards with the log next to them. Three cars or more: the log is a drawer (<b>Log</b>); from nine cars the cards are the rows of a table. A phone shows one car: pick it above the card.</li>
          <li><b>[&minus;]</b> and <b>[+]</b> take off or add the <b>first (smallest) value</b> of the list of the pad: 1 point, 5 s, 1 lap, 1 damage point and 1 championship point as the standard. Click the number for the other values and a field for any other amount (<b>Give</b>, <b>Take back</b> or Enter). The lists: App Settings, Race Director (a race setup can have its own).</li>
          <li><b>Undo</b> takes the last press back. <b>Penalty</b> gives a special penalty (it costs points), <b>Damage</b> an incident, <b>Failure</b> a failure (chosen or <b>At random</b>, then <b>Give</b>; <b>Clear</b> takes it away). <b>Hinder</b>, <b>Off</b>, <b>Auto</b> and <b>Help</b> are Balance of Power; the tyre opens Tyre Change. The weather buttons are in the bar above.</li>
          <li>Everything works while the race runs or is paused, with the rules of the old folders. App Settings, Race Director, <b>Race Director view</b> brings the old folders back: <b>Adjust</b>, <b>Penalties</b>, <b>Balance of Power</b>, <b>Damage</b> and <b>Car Failures</b>.</li>
        </ul>`
        },
        {
          id: 'cartable',
          title: 'The car table and car numbers',
          note: 'More than 8 cars: a row for each car',
          body: `
        <ul>
          <li><b>More than 8 cars</b>: the Race Director is a <b>table</b>. Each car is a row, in the order of the race: the place, the car (its number in its colour), the driver, laps, last lap, best lap and the gap, then the <b>Lap</b>, <b>Pit</b> and <b>Call</b> buttons (a stopwatch, a spanner and a megaphone), the state, the pads (<b>PEN</b> penalty points, <b>DMG</b> damage points) and the menus: <b>Adj</b> (race time and laps), <b>Pen</b>, <b>Dmg</b> and <b>Fail</b>. <b>⋯</b> next to the name retires the car. Fuel, tyres and Balance of Power take a second line when the race has them.</li>
          <li>The rows keep still while the mouse is over the table or a menu is open, so a button never moves away from under the pointer. A phone keeps the cards.</li>
          <li>The <b>filter strip</b> finds a car by state (with counts), class, driver or number (<b>/</b>) and sorts the table; a car that leaves the filter fades over 3 s.</li>
          <li>Keys with more than 9 cars: type the <b>car number, then Enter</b> to count a lap (<i>Car 12_</i> shows while you type).</li>
          <li><b>The car's number in its colour</b> (the car roundel) is how a car is shown everywhere: the car table, the order on the race screen, the Leaderboard, Race over, the results and Live Race. The first 20 cars each have a colour of their own; from car 21 a colour comes back <b>with stripes and a ring</b>, and the number always says which car it is. A layout's own car colours (Layout editor, Lane colours) are used when it has them.</li>
        </ul>`
        },
        {
          id: 'fuel',
          title: 'Fuel and pit stops',
          note: 'Tanks, refuelling and pit time',
          body: `
        <ul>
          <li>Choose a <b>Fuel System</b> in the race setup. Set the tank, fuel per lap and refuel speed; the form estimates the empty-to-full refuel time. New systems use fixed fuel per lap before race effects. App Settings chooses the current Push & Save benchmark; a Fuel System’s Track/Manual reference is for legacy Push & Save only.</li>
          <li>Choose what an empty tank does: warn, stop counting until refuelled or retire. It can also award penalty points.</li>
          <li>A <b>pit stop</b> starts once the car has been in the pit lane for the time set in Pits and service. The tank fills while the car is there. Fuel is optional: pit stops work without it.</li>
          <li>Fuel use itself is steady. Push &amp; Save is the optional system that makes faster laps use more and slower laps use less.</li>
          <li>The <b>Fuel</b> and <b>Pitstop time</b> widgets show the state; the Leaderboard has a Fuel left column. Fuel bars start green when full and gradually turn yellow, then red as fuel runs low, independently of the app theme. The widget's warning and critical thresholds and colours set the transition points (25% yellow and 10% red by default). Number and picture modes keep their own presentation.</li>
        </ul>`
        },
        {
          id: 'fuelwidgets',
          title: 'Fuel Bar styles',
          note: 'Original, Digital Segments and Reserve Scale',
          body: `<ul>
        <li>In Layout Editor, select <b>Fuel Level</b> and open <b>Content</b>. Choose Bar or Bar and number, then the Fuel Bar style. Saved layouts keep <b>Original</b>.</li>
        <li><b>Digital Segments</b> offers 8–20 blocks and an optional soft, static glow. The last lit block can be partially filled. <b>Reserve Scale</b> adds empty/full markings and a line at your warning threshold.</li>
        <li>All three work horizontally or vertically. Horizontal bars empty toward the left; vertical bars empty downwards. Values can show litres, percentage, or percentage with litres/capacity. Bar hides the values.</li>
        <li>Warning text can be shown or hidden; Style default shows it on the new styles. LOW FUEL, CRITICAL and EMPTY use your thresholds. Colours remain independent of the theme.</li>
        <li><b>Fuel value placement</b> puts the values <b>Over the bar</b> or <b>Above the bar</b>. Neither takes width away from the bar. Selected capacity text remains visible; small Reserve Scale widgets omit scale labels. Existing fonts, backgrounds, borders and accents still apply.</li>
      </ul>`
        },
        {
          id: 'fuelfailures',
          title: 'Fuel from the trigger, failures that act',
          note: 'Fuel as the car drives, the held refuelling, failures earned by abuse',
          body: `<ul>
          <li><b>oXigen</b>: the fuel follows the <b>trigger</b>, added up as the car drives: coasting 40 % of the fuel per lap, 75 % trigger 100 %, flat out 120 %. The tank falls while the car runs; off the slot it burns nothing. <b>Once a lap</b> uses the lap's mean trigger.</li>
          <li><b>Hold a car while it refuels</b>: the stop starts when the car stands still in the pit lane; it is held until the tank is full, and longer while a repair, the tyres or a swap still run. The <b>round button</b> (or Release on Race Control) ends the refuelling early.</li>
          <li><b>Fuel weight</b>: a full tank costs 4 % top speed. <b>Carrera</b>: the Control Unit's tank is the fuel by default; its weight is one speed level on a full tank, with <b>Reprogram the speed during a race</b> on.</li>
          <li><b>Failures act</b> (car control): Lift and Coast 85 %, a puncture 95 → 80 %, brakes 40 %, an engine 70 % and then the car limps into the pit lane at 15 %, or stops where it is. Carrera, with <b>Reprogram the speed during a race</b> on: one speed level, two for an engine. On Carrera and Scalextric Pro a car cannot limp in by itself: an engine that retires the car stops it where it is the lap after (Carrera: with <b>Hold cars that must stand</b> on).</li>
          <li><b>The chance grows with abuse</b>: rolled each lap; an engine × 1.2 per 10 % of the race above 60 % at full throttle, a puncture +1.5 % per deslot. <b>Warn one lap before</b>: "sounds rough" and −3 %.</li>
        </ul>`
        },
        {
          id: 'bop',
          title: 'Balance of Power',
          note: 'Even out fast and slow cars',
          body: `
        <ul>
          <li><b>Profiles</b>: a setup chooses one; the <b>Club default</b> is used otherwise.</li>
          <li><b>Balance of Power</b> (BoP) hinders a car that is too fast and helps a car that is too slow. It works through the fuel rules, so the race setup needs a <b>fuel system</b> and Balance of Power set to On (races, timed races and heat races).</li>
          <li>A car hindered by 20% uses 20% more fuel a lap and refuels 20% slower (and, if you choose, has a 20% smaller tank), so it pits sooner or has to drive slower. A helped car gets the opposite. It counts from the next lap and the next pit stop.</li>
          <li>Race Setup, <b>Balance of Power</b>: the rail opens <b>Who decides</b>, <b>How much</b>, <b>What changes</b> and <b>Suggest and Automatic</b>. Cards and switches choose the rules; the slider previews both cars. <b>In plain words</b> reads the settings back. Every change is saved immediately. It fine-tunes: a car that is seconds a lap faster will not be caught by fuel alone.</li>
          <li><b>Manual</b>: the Race Director presses Hinder, Help or Off for a car. <b>Suggest</b>: the app proposes and he presses Accept. <b>Automatic</b>: the app applies it at the lap time difference you set and removes it a little below that. A car you press stays as you set it until you press Auto.</li>
          <li>The race screen and the Race Director page have the buttons of every car. The <b>Balance of Power</b> widget shows it per car, and the audio set can say it comes on and goes off. The result says what it did, for example hindered 20% (from the start to lap 12).</li>
        </ul>`
        },
        {
          id: 'bopclean',
          title: 'BoP on clean laps',
          note: 'The device decides which laps count; Carrera between heats',
          body: `
        <ul>
          <li>The pace only reads laps the device calls <b>clean</b>: no deslot, no pit-lane pass, no flag. A contact lap never earns a car help.</li>
          <li>On oXigen with Car control BoP works through the <b>top speed</b> by default; a profile that chose Fuel or Both keeps its choice.</li>
          <li><b>Carrera, between heats</b>: the break shows <b>Program the field</b>, a speed level for every car from the last heat's clean pace (about 3.5 % of lap time a level). One button programs the field, one car after the other. A rookie with a clean heat goes up one level.</li>
        </ul>`
        },
        {
          id: 'rookie',
          title: 'Rookie protection',
          note: 'A Kid or Rookie earns speed with clean laps',
          body: `
        <ul>
          <li>Turn on <b>Rookie protection</b> in <b>Race Setup › Race systems</b>. It works for every driver whose level is <b>Kid</b> or <b>Rookie</b> (the driver record, or the level chosen on the Home grid row).</li>
          <li><b>Earned with clean laps</b>: a rookie starts at 75 %, earns +2 % for every clean lap up to 88 %, and loses 5 % for every deslot. A Kid's numbers are scaled to the Kid level's own top speed, so a Kid at 50 % earns 43 to 50 % and never goes faster than its level. Race Control shows the speed now beside the car. <b>Fixed at the level</b> keeps the level's own top speed.</li>
          <li><b>Mistakes forgiven</b>: a rookie's deslots count half the damage points, 2 more deslots are free, and the car has a minimum speed of 6 % so it never stalls in a corner.</li>
          <li>On oXigen the speed needs <b>Car control</b>. On Carrera there is no live speed per car: between heats a rookie whose heat had no more than 1 deslot goes up one speed level, up to the Club level (the break's Program the field).</li>
        </ul>`
        },
        {
          id: 'weather',
          title: 'Weather',
          note: 'Rain, tyres and pit stops',
          body: `
        <ul>
          <li>A <b>weather system</b> (Race Setup, Weather Systems) is a spell of rain: it starts after some laps of the leader or minutes, at a random moment, or when the Race Director says so, and lasts as long as you set. Choose one in a race setup (races, timed races and heats).</li>
          <li>The weather goes <b>Dry</b>, <b>Cloudy</b> (the warning), <b>Wet</b>, <b>Clearing</b> and Dry again. The race screen and the Race Director page show it and what comes next; the Race Director can press the four weather buttons there.</li>
          <li>Cars change tyres <b>in a pit stop</b>, from the <b>Tyre choice</b> of their slot car (Database, Slotcars) to Wet (or Intermediate) in Cloudy and Wet, and back in Clearing and Dry.</li>
          <li>In any race, with or without weather, the Race Director can give a car another tyre in the <b>Tyre Change</b> folder (race screen and phone page), for example Soft for Hard in an endurance race. It counts for this race only, unless he ticks the box that changes the slot car in the Database too. With weather only dry tyres can be chosen.</li>
          <li>When it rains a car on dry tyres has to pit within the laps you set, and when it is dry again a car on Wet tyres has to. Otherwise it gets <b>penalty points</b> (needs a penalty system) and can be <b>hindered</b> like with Balance of Power (needs a fuel system). Both add up, to 90% at most.</li>
          <li>The result says what the weather and the tyres did. The audio set has calls for it, and simulated cars change tyres too.</li>
        </ul>`
        },
        {
          id: 'wxwidgets',
          title: 'Weather widgets',
          note: 'Tyres, forecast and conditions on the timing page',
          body: `
        <ul>
          <li>Every weather has its <b>conditions</b>: track temperature, air temperature, wind speed and the direction the wind comes from (Weather Systems, folder Track conditions; Celsius and km/h, or Fahrenheit and mph). They change when the weather does. The audio says them before the start lights; when the weather changes, it says the new weather. Custom text has them as {variables}.</li>
          <li>In the Layout Editor, folder <b>Tyres</b>: <b>Current Tyres</b> (the tyre of a lane's car; amber with "Change tyres" when it has to change). Folder <b>Weather</b>: <b>Weather Forecast</b> (the weather now and what comes next, "Rain in 3 laps") and <b>Track Conditions</b> (temperatures, wind speed and an arrow for the wind).</li>
          <li>They are drawn, or you make <b>picture sets</b> for them in Picture sets (Tyres, Weather, Track conditions). Track Conditions can show your own numbers instead of those of a weather system.</li>
        </ul>`
        },
        {
          id: 'tyrewear',
          title: 'Tyre wear',
          note: 'Tyres that wear out, and the pit stop that changes them',
          body: `
        <ul>
          <li>A <b>Tyre Wear System</b> takes tyre life from 100% to 0%. Choose it in Race systems. It works in races, heats and Endurance; practice and qualifying only when enabled; never in Time Tokens. Every heat starts on fresh tyres.</li>
          <li>Each compound shows <b>Wear per lap</b> and <b>Lasts about</b> at normal pace, before race modifiers. Set a lifespan or fine-tune the wear directly.</li>
          <li>Push &amp; Save controls all pace-related tyre savings and extra wear for new races. Enable its tyre effect in the race setup. Tyre Wear supplies base wear, weather effects and optional temperature; it no longer adds a second pace multiplier. Previously saved races keep their starting rules.</li>
          <li>Weather compares the correct and wrong tyre with a clear graph. Wrong tyres can require a pit, add points or hinder the car; lap times and records are never rewritten.</li>
          <li>At 0%, choose nothing, points every lap, no counted laps until a pit stop, or retirement. A change takes the pit time you set; Service Stop decides how its work combines with fuel and repairs.</li>
          <li>Mandatory stops and tyre sets still apply. The <b>Tyre Change</b> folder, <b>Tyre Wear</b> and <b>Available Tyres</b> widgets show the current choice and life.</li>
        </ul>`
        },
        {
          id: 'penaltytiers',
          title: 'Escalating pit penalties',
          note: 'What happens when more points are earned',
          body: `<ul><li>A higher points tier replaces any lower <b>unserved</b> tier with the new stop duration. It does not queue both durations.</li><li>A completed penalty remains served. Reaching a later tier then creates a new stop. Special Penalties keep their own separate stops and durations.</li><li>During an active stop, time already spent serving the pending tier counts toward its replacement. Service Stop's normal work timer does not erase penalty time.</li></ul>`
        },
        {
          id: 'devicedamage',
          title: 'Damage from the device',
          note: 'Deslots by their time off, contact cards, and damage that slows the car',
          body: `<ul>
          <li><b>A deslot costs</b> <b>By the time off</b>: oXigen says when the car left the slot and when it was back. Under 2 s is 1 point (an off), 2 to 8 s 2 points (a crash), over 8 s 3 points (a heavy crash); set the steps and points in the damage system. On Carrera a Check Lanes sector over 3 × its best counts as a deslot of the short step; without Check Lanes, and on Scalextric Pro, a lap over the track's <b>Deslot time</b>.</li>
          <li><b>Contact</b> (oXigen): two cars off the slot within 0.6 s raise a contact card on Race Control and the Race Director page. Tap the car that caused it (it gets 2 damage points) or <b>Racing incident</b>. The card waits in the call list and raises no flag.</li>
          <li>Each level has its own <b>Top speed %</b> and <b>Brake %</b>. With car control on, oXigen sends them live, Scalextric Pro the top speed only, and Carrera slows the car by speed steps (Light and Medium one, Heavy two) when <b>Reprogram the speed during a race</b> is on. Critical sends the car to the pit lane at 60 %: there it is held from the pit entry, also when it does not stop, until it is out of the race.</li>
          <li>On oXigen, on Scalextric Pro, and on Carrera with <b>Hold cars that must stand</b> on, the repair holds the car in the pit lane for exactly its seconds, so nobody leaves early.</li>
          </ul>`
        },
        {
          id: 'devicepenalties',
          title: 'Penalties from the device',
          note: 'Free deslots, the repeat offender, drive-throughs, stop-gos, jump starts and yellow',
          body: `<ul>
          <li>A penalty system's part <b>Deslots</b>: the first 3 deslots of a race are free, then each costs 2 penalty points. <b>Repeat offender</b>: 3 deslots within 5 laps. oXigen slows the car to 85 % for 2 laps; elsewhere it gets a <b>drive-through</b>.</li>
          <li>A <b>drive-through</b> is served by driving from the pit entry to the pit exit within 3 laps (oXigen limits the pit-lane speed, on Carrera Grid drives the car through). Scalextric Pro: stop, hold the brake and drive on. Not served: a <b>stop-go</b> of 5 s.</li>
          <li>A stop-go, a repair, a tyre change and a swap hold the car still for exactly their time (oXigen from the moment it stands, Scalextric Pro and Carrera from the pit entry), then let it go. Carrera holds it only with <b>Hold cars that must stand</b> on. It is <b>one hold</b> with the refuelling: the car moves when the last is done. Race Control counts down.</li>
          <li><b>Jump start</b> (Start and flags): on oXigen a trigger over 15 % at red is caught per car; on Carrera tap the car on the jump-start card. It gets nothing, time, a drive-through or a point when the race starts.</li>
          <li><b>Under a plain yellow</b> a place gained at the line costs 2 penalty points, unless the car ahead was in the pit lane or off the slot (or <b>Give it back</b> by the next crossing). The crossing times decide; on oXigen two cars within 0.3 s are not judged. Under the <b>Safety Car</b> its own rule counts instead, never both.</li>
          </ul>`
        },
        {
          id: 'tyretemperature',
          title: 'Tyre temperature & warm-up',
          note: 'An optional gameplay simulation',
          body: `<ul><li>Enable <b>Temperature &amp; Warm-Up</b> inside Tyre Wear. Each standard or custom compound has a fresh-set temperature, working range, warm-up per eligible lap, cooling per minute and maximum extra wear when cold or hot.</li><li>Normal laps approach the middle of the working range. Eligible Push &amp; Save laps target a hotter or cooler temperature. Pit, red-interrupted, very slow and yellow laps do not heat tyres. Pits and yellow/red pauses cool toward ambient. By default ambient comes from the Weather System’s air temperature; without Weather, the dry fallback applies. Manual ambient values are also available.</li><li>Temperature adds one wear multiplier, alongside weather and Push &amp; Save. It does not alter lap times or control track power. The preview uses the same formula as racing; its legend shows only the temperature modifier at the end of each sample run, not total wear. Push &amp; Save savings still apply separately.</li><li>A completed tyre change resets temperature, including a zero-time change. An aborted or exhausted-stock change does not. Disabling Tyre Wear freezes temperature. Saved-race recovery preserves the last saved temperature and ignores offline time. Every heat begins on fresh tyres.</li><li>In the Tyre Wear widget options, enable <b>Show simulated temperature and wear effect</b>. Race Director → Tyre Change also displays it. Numbers are always labelled as simulated and shown in Celsius.</li></ul>`
        },
        {
          id: 'customtyres',
          title: 'Custom tyres',
          note: 'Create compounds for your club and track',
          body: `<ul><li>Use <b>Add custom tyre</b> to choose a name, a standard icon and colour, and a Dry, Intermediate or Wet category. Set its life, weather wear and available sets. Custom choices belong to this Tyre Wear System; select the same system in the Race Setup. Choose them as a car's starting tyre or queue them in Race Director → Tyre Change. A queued rain tyre is fitted when the weather calls for its category; otherwise it waits.</li><li>Renaming a tyre keeps its identity. Deleting it affects future races: a car whose saved compound is unavailable starts on Medium. Current races and newly saved results keep their starting definitions.</li></ul>`
        },
        {
          id: 'racegrip',
          title: 'Weather and tyres as grip',
          note: 'Top speed and brake per weather and tyre, wear from what the car did',
          body: `<ul>
          <li><b>Grip table</b> (Weather System, Grip and hindering): each tyre in each weather has a <b>top speed</b> and a <b>brake</b>. Standard: slicks in the rain 78 % and brake 55. Presets Gentle, Standard, Strong.</li>
          <li><b>Hinder through</b>: automatic (the speed on oXigen with car control, else the fuel), the speed, the fuel or both. The brake always acts on a controlled car.</li>
          <li><b>Deslots cost less in the wet</b>: half the damage points, a free deslot limit × 1.5. <b>When the rain stops</b> the grip comes back in steps over Clearing (4 laps: a quarter a lap), or at once.</li>
          <li><b>Tyre wear from what the car did</b>: the base wear × 0.7 to 1.3 by the time at full throttle, +0.5 % per lane change, +2 % per deslot. On Carrera and Scalextric Pro: the laps and the guessed deslots.</li>
          <li><b>A worn set loses the brake</b> with its grip curve (Soft at 10 %: 80 % and brake 60). On oXigen the tyre temperature follows the trigger; a cold fresh set brakes 10 lower on its out-lap.</li>
          <li><b>Carrera</b> (Car control › Reprogram the speed): rain is one speed level less for every car, back halfway through Clearing; a set under 10 % one more.</li>
          <li>Race Control shows the grip and the cars on slicks; the widgets <b>Current Tyres</b> and <b>Weather Forecast</b> can show it, {grip} and {drying} in texts.</li>
        </ul>`
        },
        {
          id: 'safetycar',
          title: 'Safety Car',
          note: 'The yellow flag as a Safety Car',
          body: `
        <ul>
          <li>A <b>safety car system</b> (Race Setup, Safety Car Systems) bundles the Yellow-flag race rules. Choose one in the <b>Race systems</b> section of a race setup.</li>
          <li>The Safety Car is out <b>while the yellow flag is up</b>: the yellow button, a Track Call configured as Yellow in <b>Race Setup → Start and flags</b>, and a call from a lane all bring it out. There is no button of its own. Yellow again, or the red flag, ends it.</li>
          <li><b>Lap times</b> (Carrera with the PACE CAR key, or no timing device): a full lap behind the Safety Car must be slower than the limit. A lap that is too fast is called out and gets penalty points.</li>
          <li><b>Pit stops</b>: refuelling, a repair and changing tyres take a number of percent less time for a car that comes in while the Safety Car is out. Driver swaps and penalties served in the pits are not shorter.</li>
          <li>The flag widget and the yellow button say <b>Safety Car</b>, and the race log says when it came out and went in. See <b>Safety Car on the track</b>.</li>
          <li><b>Random Flags</b>: the system can also put the yellow flag up at random moments, as if other cars caused it, whatever the drivers do. You set the chance that a race has any, how many, how long, the earliest and latest moment, and a warning. It can hold cars at pit exit until the flag ends when Service Stop is on, and show a short Race Director instruction. The Race Director can lift one early.</li>
        </ul>`
        },
        {
          id: 'safetycarfield',
          title: 'Safety Car on the track',
          note: 'Lanes locked, the pace, no overtaking, the restart',
          body: `
        <ul>
          <li><b>The field is held</b>: on oXigen the lanes are locked and every car runs at the <b>pace</b> (45 %); Scalextric Pro holds the pace too, its lanes stay free. On Carrera the <b>virtual Safety Car</b> slows every car one speed level (or the <b>PACE CAR</b> key). Race Control shows it as pills.</li>
          <li><b>No overtaking</b>: a place gained at the line costs 2 penalty points, unless the car passed was in the pit lane or off the slot. Or <b>Give it back</b>, or <b>Nothing</b>. On Carrera the order is the one on the position tower.</li>
          <li><b>It comes by itself</b> (Start and flags): two cars off within 3 s, or one off over 10 s. One car off briefly stays a yellow. On Carrera two slow Check Lanes sectors in one lap count as two cars off. Its card has <b>Only a yellow</b>; or choose <b>A call card only</b>.</li>
          <li><b>Restart</b>: press <b>In this lap</b>. Green comes when the leader crosses the line: the pace lifts, the lanes unlock, push-to-pass returns.</li>
        </ul>`
        },
        {
          id: 'pushsave',
          title: 'Push and Save',
          note: 'How hard a driver drives wears tyres and fuel',
          body: `
        <ul>
          <li>A <b>Push &amp; Save System</b> compares a lap with the chosen pace benchmark. In Basics, turn on its effect on <b>Tyres</b>, <b>Fuel</b> or both; either can be switched off quickly.</li>
          <li>The pace bar puts the benchmark in the middle. Drag the left marker for <b>Full push</b> (faster) and the right marker for <b>Full save</b> (slower), or enter exact percentages. A Track target can be shown as the reference.</li>
          <li>Between the two markers, the change is smooth. Push increases the enabled tyre wear and fuel use; Save reduces them. The Wear section gives the multipliers and the actual numerical effect.</li>
          <li><b>Effort and push-to-pass</b>: on oXigen the effort is read from <b>the trigger</b>: a lap whose mean trigger is 8 % above the driver's own median pushes, 10 % below saves, so traffic or a deslot no longer looks like saving. On Carrera and Scalextric Pro the lap time decides. Each oXigen <b>push-to-pass</b> costs 0.5 fuel and 1 % tyre life (0 makes it free).</li>
          <li>Which Laps Count lets you exclude stops, restarts or flag laps. The system never changes lap times, grip, Personal Bests or Track Records.</li>
          <li>The <b>Push &amp; Save</b> widget (in the <b>Push &amp; Save</b> folder), Driver stats and lap review show PUSH, NORMAL or SAVE.</li>
        </ul>`
        },
        {
          id: 'championships',
          title: 'Championships',
          note: 'Rounds, sessions and a roster of drivers',
          body: `
        <ul>
          <li>Make one in <b>Race Setup, Championships</b>: the <b>rounds</b> (a name, a track and a date if you want) and the <b>sessions</b> of every round, each driven with one of your race setups. A new round starts with the sessions of the round before it.</li>
          <li>The kind of a session (Practice, Qualifying or Race) comes from its race setup. A Time Token Session can not be part of a championship. A race counts for 100%, 50% (a sprint) or no points.</li>
          <li>The <b>roster</b> holds the drivers, each with a team and the round he joins in.</li>
          <li>Every round has a <b>date</b> (picked; a date typed before is read). <b>The season</b> shows the rounds on a line with today. <b>Fill the dates</b> gives the rounds without one a date every week, 2 weeks or month; <b>Save the calendar (.ics)</b> makes a file for a phone or a calendar app.</li>
          <li>On <b>Home</b>, choose the championship in <b>Start a race</b>, under the name of the race setup (<b>None</b> is a normal race). Its card shows the round that is next and loads the next session with one click; <b>Another session</b> loads any other. It fills the race setup and the lanes, and nothing starts until you press <b>Start race</b>. Roster drivers come first in the driver boxes; others drive as guests.</li>
          <li>The race says <b>Counts for</b> the championship on Home, the race screen and in Results and Records. A session is driven when its race is saved.</li>
          <li>The points, the bonuses, the dropped results and the standings are in the next folder, <b>Championship points</b>.</li>
        </ul>`
        },
        {
          id: 'championshippoints',
          title: 'Championship points',
          note: 'Table, bonuses, drops, teams and standings',
          body: `
        <ul>
          <li><b>Points</b> in a championship (Race Setup, Championships) is the table: start from a ready-made one or <b>My own</b>, change any place and what the rest get. <b>One point per car beaten</b> needs none.</li>
          <li><b>Bonuses</b>: fastest lap (only in the first places you set), pole position (fastest in qualifying, if he starts) and a point for starting. A car that is out gets no points for its place.</li>
          <li><b>Dropped results</b> take away the worst rounds. <b>Teams</b> count the best drivers of a team, all of them, or no team standings. A tie goes to the most wins, the last round or the qualifying.</li>
          <li>A race at 50% (a sprint) gives half of the points, rounded as you choose. A driver not in the roster is a guest: no points, and the drivers behind move up (can be switched off).</li>
          <li>Finalize puts the points of a race in the standings (a second run of a session replaces the first). <b>Undo</b> takes them out, <b>Award these points</b> puts them back, and <b>Do not count this race</b> keeps the result but offers the session again on Home.</li>
          <li><b>Races of teams</b> (Endurance, team heats) are scored: the team gets the points of its place once; its drivers the same, a share by laps, or nothing (a minimum share of laps).</li>
          <li>Results and Records, <b>Championships</b>: Drivers, Teams and Rounds, with <b>Export to PDF</b>. Home shows who leads ("Maria leads by 5") and the top five.</li>
          <li><b>Adjust points…</b> gives or takes points with a reason: in the standings, the <b>Adj.</b> column and the PDF.</li>
        </ul>`
        },
        {
          id: 'tokens',
          title: 'Time Token Sessions',
          note: 'Selling track time per car',
          body: `
        <ul>
          <li><b>Profiles</b>: Race Setup › Time Tokens lists the <b>Club default</b> and your profiles (buttons, warning, colours); a Time Token Session chooses one.</li>
          <li>Choose the kind <b>Time tokens</b> in a race setup. It has no start lights, laps, fuel or penalties. On Home the button says <b>Open the session</b>. Drivers and cars are optional: a car without a driver is a Guest.</li>
          <li>Every car starts without time. Press a time button on a car (the buttons are set under Race Setup, Time Tokens) and its <b>Token Clock</b> counts down. The minus buttons take time off again. When the time is up: on oXigen and Scalextric Pro, and on Carrera with <b>Hold cars that must stand</b> on, the car stops until time is added, and a car without time stands still; else its laps no longer count.</li>
          <li><b>Race Setup &gt; Time Tokens</b> saves as you change it. Add or remove minute boxes, set the warning and colours, or return to the standard settings. Warning off means no early colour change; when time is up, all timing widgets of that car use the time's-up colour.</li>
          <li>A lap driven after the time was up is kept but never counts for a record.</li>
          <li><b>Undo</b>, <b>End time now</b> and <b>Clear</b> correct a car. Choose another driver in a car's list when the next person takes over.</li>
          <li>The <b>Tokens</b> tile on the Live Race tab adds time from a phone or tablet, behind the password.</li>
          <li>Stopping the session opens a review. <b>Finalize</b> saves every stint, <b>Delete all data</b> throws them away.</li>
        </ul>`
        }
      ]
    ],
    [
      'Making it yours',
      [
        {
          id: 'custom',
          title: 'Customization',
          note: 'Layouts, results, audio and widgets',
          body: `
        <ul>
          <li><b>Layout Editor</b> makes the Race screen and a separate Second Display. Drag, resize, align, layer, copy, Undo and Redo widgets for lap times, flags, fuel, speed and more.</li>
          <li><b>Leaderboard Editor</b> arranges row designs used by widgets and the Live Race Leaderboard grid.</li>
          <li><b>Race Results Screen</b> picks the look of the screen after a race.</li>
          <li><b>Results Wall</b> configures the finished-race <b>Victory Spotlight</b>: choose the large featured fact, optional supporting facts and a TV-size comparison chart. Laps, Total time driven, Gap to leader, Heat points and live Championship points are available when the race has them. For five or more results, choose either cards or <b>Victory Spotlight + leaderboard rows</b>, then choose a design made in the Leaderboard Editor. The winner stays featured and the complete classification—including first place—uses that row design. If the design is deleted, results safely return to cards.</li>
          <li><b>Audio sets</b> chooses what the race says. <b>Picture sets</b> stores picture sets for lights, flags, fuel, avatars, tyres, weather and track conditions; anything left empty is drawn by the app.</li>
          <li>An Avatar widget uses the driver's picture, then its car's avatar. Widget titles and values can align left, centre or right; the widget content scales to fit the available space.</li>
          <li><b>Widget Builder</b> composes values, icons, meters and standard widgets. Simple text and image widgets remain available.</li>
        </ul>`
        },
        {
          id: 'widgetworkshop',
          title: 'Widget Workshop',
          note: 'Where a widget is used, Add to a layout, Simple or Canvas, Play a race, the Fuel Strip',
          body: `<ul>
          <li>The Widget Builder shows every widget as a card on a race screen, with <b>Used in</b>: the layouts and leaderboard rows that have it.</li>
          <li><b>Add to a layout…</b> puts the widget on a layout you choose (at the top left; a per-driver widget on the next car that does not have it yet). Move it in the Layout Editor.</li>
          <li>When you save a widget that layouts use, it asks to <b>update</b> them: their copies take the new content and keep their place and size. Choose <b>Keep their copies</b> to leave them as they are.</li>
          <li><b>Simple / Canvas</b> beside Save: a simple text widget becomes a canvas with one text block, and a canvas with one text block becomes simple again.</li>
          <li>The preview shows eight cars in their colours. <b>Play a race</b> lets the sample values move like a real race: laps, lap times and fuel.</li>
          <li>A picture rule can have more conditions with <b>+ and…</b>: all of them must hold (a trophy when the position is 1 and more than 5 laps are done).</li>
          <li><b>Fuel Strip</b>: the Fuel widget as a slim strip with FUEL, a bar from green to the fuel colour and the value. Pick Fuel Strip in the Layout Editor (Slotcar), or choose Fuel Strip as the Fuel Bar style of a Fuel Level widget.</li>
        </ul>`
        },
        {
          id: 'widgetcomposer',
          title: 'Widget Builder',
          note: 'Content blocks, live preview and conditional states',
          body: `<ul>
        <li>Choose <b>New canvas widget</b> to start blank. The Starting point menu offers Driver Card, Timing Bar, Pit &amp; Strategy and Race Overview templates. Choose one lane or the whole race.</li>
        <li>Add values, text, pictures, icons, progress bars, rings, gauges or standard widgets. Drag blocks anywhere on the Free Canvas and resize using their handles. Click the preview or structure list to select a block. Rows, columns and grids remain available inside a group.</li>
        <li><b>Available values</b> expands into coloured, searchable groups. Choose a value directly or insert it into combined text. Missing numeric readings show a dash, not zero.</li>
        <li>States use the first matching rule. Match all or any conditions to hide a block, replace text, change an icon or its emphasis. The preview identifies the matching rule; hidden blocks stay outlined while editing.</li>
        <li>Test compact sizes, long names, pit stops and missing data. Preview samples never change a race. If the content is crowded, enlarge it or use fewer blocks.</li>
        <li>Save, then add from <b>My widgets</b>. Each layout receives an independent copy. Backgrounds, gradients, accents, borders, depth and text settings use the normal Layout Editor controls. The Builder saves content, not preview appearance.</li>
      </ul>`
        },
        {
          id: 'widgetfreecanvas',
          title: 'Widget Builder: arranging your canvas',
          note: 'Drag, resize, group, align and lock',
          body: `<ul>
        <li>Drag an element to move it. Eight handles resize its box; values and labels fit together inside it. Position and size use percentages, so your arrangement scales with the widget.</li>
        <li>Use <b>Snap</b> with a 1%, 2% or 5% grid, or choose guides only. Guides align edges and centres with the canvas and other elements. Hold Alt to bypass snapping.</li>
        <li>Shift-click or Ctrl-click sibling elements to select several. <b>Group selection</b> lets them move and resize together. Alt-click selects a child inside the selected group. <b>Ungroup</b> keeps their positions.</li>
        <li><b>Position &amp; size</b> provides exact left, top, width and height percentages. Alignment buttons use the canvas for one element, or the selection bounds for several.</li>
        <li>Use <b>Bring to front</b>, <b>Send to back</b>, Forward or Backward for overlapping content. Lock protects placement. Unlock a group and its children before ungrouping.</li>
        <li>With the canvas focused, arrows move 1 pixel; Shift-arrows move 10. Escape cancels a drag. Each completed gesture is one Undo step.</li>
      </ul>`
        },
        {
          id: 'widgetcomposeroptions',
          title: 'Widget Builder options',
          note: 'Component controls, rule limits and readable previews',
          body: `<ul>
        <li>Standard widget blocks keep their applicable settings: choose saved picture sets or teams, adjust size sliders, and position or zoom pictures. Their race warnings keep readable colours.</li>
        <li>Each block allows 12 rules, with up to eight conditions per rule. A message explains when the limit is reached; your existing rules remain intact.</li>
        <li>Long names wrap within their block. If a composition is crowded, the Builder explains this below the preview. Enlarge the widget or reduce its contents to keep values readable.</li>
      </ul>`
        },
        {
          id: 'strategywidgets',
          title: 'Race information widgets',
          note: 'Pit stops, fuel range, gaps and the Safety Car target',
          body: `
        <ul>
          <li>Add these per-car widgets in the <b>Layout Editor</b> or <b>Leaderboard Editor</b>. Switch off <b>Show supporting detail</b> for compact layouts.</li>
          <li><b>Pit Stops → Service Stop</b> shows the fixed timer plus penalty time. READY waits for director release; HOLD means a pause or a Random Flag restriction. GO appears only when release conditions permit.</li>
          <li><b>Pit Stops → Penalty to Serve</b> shows outstanding pit penalties, including drive-throughs. It is separate from time already added to the result.</li>
          <li><b>Slotcar → Fuel Range</b> estimates laps left from actual consumption over 3–20 recent clean laps. It needs three samples; refuelling changes the range. Red-flag, pit and excluded laps are ignored. Changed conditions take new samples to settle.</li>
          <li><b>Position and Progress → Gap to Next Driver</b> compares the driver immediately ahead using the race's scoring rules.</li>
          <li><b>Race → Safety Car Target</b> shows the minimum lap time and last full yellow lap's difference. <b>Team and Swaps → Stint Time</b> shows time at the wheel in driver-rotation races.</li>
        </ul>`
        },
        {
          id: 'pitwidgets',
          title: 'Pit Stops overview widgets',
          note: 'Needs Attention and Recent Events',
          body: `
        <ul>
          <li><b>Layout Editor → Pit Stops → Needs Attention</b> shows damage, failures, pit penalties, low fuel, worn or hot tyres, weather tyre changes, mandatory stops, driver swaps, blocked resources, release conditions and track calls. Resolved issues disappear. Finished and virtual drivers have no service alerts. Fuel warns at 25%, critical at 10%; tyre warnings follow the system.</li>
          <li><b>Recent Events</b> keeps history even with audio off: flags, penalties, fuel, damage, tyres, pit stops, swaps, weather, resource shortages and system switches. Times and driver names stay fixed across pauses and swaps. Older events without elapsed time show a dash. Active alerts use engine rules; ordinary pace and classification changes do not flood history.</li>
          <li>Each widget has independent car/category filters, row limits, details and car labels, plus shared appearance settings and second-display support. Small frames show fewer rows and a more indicator. Up to 50 records per category/car are retained in the display index; a widget shows up to 20. The full race log is unchanged.</li>
        </ul>`
        },
        {
          id: 'charteditor',
          title: 'Chart Editor and chart widgets',
          note: 'Compare completed laps as the race unfolds',
          body: `
        <ul>
          <li>Open <b>Customization → Chart Editor</b> to create, name, save, duplicate or delete a chart design. It is separate from Layout Editor. Add <b>Charts → Race Chart</b> in Layout Editor and select that saved design; position and resize it like any widget.</li>
          <li><b>Lap Trend</b> plots completed laps. <b>Driver Comparison</b> compares the latest eligible value per driver with bars starting at zero. <b>Delta Trend</b> subtracts a reference: below zero is faster, above is slower.</li>
          <li>Choose lap time, best lap so far, average or median; all cars, selected cars or one car. Average and median can use all eligible laps or a recent-lap window. History controls which completed lap numbers are visible, not the calculation window.</li>
        </ul>`
        },
        {
          id: 'chartstyles',
          title: 'Track, spread and distribution charts',
          note: 'Estimated motion and honest comparisons',
          body: `<ul>
          <li><b>Live Track</b> estimates progress between confirmed crossings. Choose direction, a recent median/average/last-lap or track-target reference, and up to 10 or 4 updates per second, or crossings only. Missing references stay at the line; overdue cars wait near it. Pits and finishes stop movement, red flags freeze it, and yellow flags continue timing. Virtual rivals use their replay. Hidden charts do no animation work; reduced motion uses crossings only. The editor preview is static. This schematic never creates laps or changes timing.</li>
          <li><b>Lap Time Spread</b> shows median and middle 50%, with fastest–slowest or 1.5 × IQR whiskers. Outlier dots are still valid laps. <b>Lap Distribution</b> uses shared bins and zero-based count or percentage axes; percentage helps compare unequal sample sizes. Bins widen automatically for extreme ranges.</li>
        </ul>`
        },
        {
          id: 'charthistory',
          title: 'Position history and lap heatmaps',
          note: 'Crossing order and pace across laps',
          body: `<ul>
          <li><b>Position History</b> shows recorded lap-count order at common race-clock crossings, with first at the top. It excludes penalties, review changes, sectors and comparison-only rivals, so it is not final classification. Its history limit counts recent crossings across the selected drivers.</li>
          <li><b>Lap Heatmap</b> compares laps with the track target or each driver’s median over the selected history: blue faster, amber slower. Invalid or missing laps keep their original columns. Narrow widgets show fewer recent columns; the caption identifies the visible range. Turn lap labels off for a denser overview. All styles offer virtual-rival inclusion and car selection.</li>
        </ul>`
        },
        {
          id: 'chartoptions',
          title: 'Chart references and appearance',
          note: 'Eligible laps, readable labels and shared designs',
          body: `
        <ul>
          <li>References use the current race track target, track record, each driver's personal best or a manual time in seconds. Missing references remain unavailable. Pit laps are optional; invalid, removed, red-flag and interrupted laps always stay out of statistics. Excluded laps appear as gaps and optional crosses.</li>
          <li>Car colours follow the layout. Adjust point markers, line patterns, thickness and axis range. Fixed ranges report omitted values. Tiny widgets ask for more room instead of shrinking labels beyond readability. Long races reduce drawing detail while retaining statistical values and local extrema.</li>
          <li>Saving updates all widgets using that design, including the running race and second display. Duplicate a design for an independent variation. Deleting it leaves a clear prompt on linked widgets. Designs travel with layouts during export/import and complete backups. All chart settings are display-only.</li>
        </ul>`
        },
        {
          id: 'allinone',
          title: 'All-in-One widgets',
          note: 'Ready-made car, timing, service, strategy and results cards',
          body: `
        <ul>
          <li>Open <b>Customization → Layout Editor → All-in-One</b>. Car Card: driver, position, laps and gap. Timing Bar: current lap, gap and best legal lap. Driver Dashboard: both, with fuel, tyres and Push &amp; Save. A state (<b>In pits</b>, <b>Retired</b>, <b>Finished</b>) shows only while it applies.</li>
          <li><b>Choose what a card shows:</b> on Car Card, Timing Bar, Driver Dashboard and Best Sectors every value has its own list under <b>Content → Values</b>. <b>Nothing</b> gives its room to the others.</li>
          <li>Pit &amp; Service Card says what to do next: pit (for a penalty, repair, fuel or tyres) or stay out. In the pits it follows the actual stop timer, release state, repairs, pit penalties and mandatory stops. Its countdown already includes penalties when the engine includes them; do not add the penalty line to it again. Without a held Service Stop, it shows elapsed pit time instead.</li>
          <li>Race Overview is the race board: the flag (and the final lap and the finish), the laps or time to go, the leader and the fastest lap, every car on a progress line. Strategy Card shows how many laps the fuel and the tyres last against the laps to go: a full green bar lasts to the finish.</li>
          <li><b>Head to Head</b>: two drivers, the gap and who is closing. Cards follow the widget theme.</li>
        </ul>`
        },
        {
          id: 'allinonesettings',
          title: 'All-in-One settings',
          note: 'Readable sizes, optional fields and system availability',
          body: `<ul>
          <li>Choose <b>Compact, Standard or Detailed</b>, then adjust optional fields individually. Selecting a preset resets those field choices and the values of the card. Avatar uses the driver's picture or the car's standard avatar; car description comes from the car raced.</li>
          <li><b>Automatic</b> arrangement follows the card's shape: side by side in a strip, stacked when square or tall. Wide, Stacked and Compact are optional. Every value is as large as its part of the card allows, so fewer values are larger values; a narrow Driver Dashboard leaves the picture out, a small Strategy Card the multipliers. The card requests more room only when it cannot fit at your minimum size. These cards use the existing car colours, stripes, rounded corners and border settings.</li>
          <li>A disabled system displays <b>Off</b> in its existing place. Estimates need usable lap history; they do not predict future weather or strategy. The cards are read-only and do not change race rules or hardware behavior.</li>
        </ul>`
        },
        {
          id: 'raceclockstyles',
          title: 'Race Clock styles',
          note: 'Original, Digital, Pit Wall and LED board',
          body: `<ul>
          <li>Select a Race Clock in the Layout Editor and open <b>Appearance → Clock style</b>. <b>Original</b> uses your normal text settings. <b>Digital</b> draws seven-segment alarm-clock digits with fixed spacing; no extra font is needed. <b>Pit Wall</b> separates the tenths and labels the race state. Small Pit Wall widgets show only the time. <b>LED board</b> shows glowing dots on its own black board.</li>
          <li>The <b>Start Lights</b> widget has a <b>Light style</b> under Appearance too: Original, Gantry, LED cluster, Light bar, Neon rings, Classic bulbs or Tower (stacked, for a tall widget), each in the colour of the race state.</li>
          <li><b>Follow flags</b>, under Content, defaults to green text while racing, yellow under a yellow flag and red under a red flag. Ready, paused and finished states use theme text. This takes priority over custom text colour and is independent of surface highlights. Turn it off to use your chosen text colour (LED board: red). Your background and accent remain unchanged; choosing Text + Border under Race-state colours also colours the border.</li>
          <li>Timed sessions count down by default. Disable the countdown to show elapsed time. Red flags still pause the engine's clock; changing a style never changes timing. Manual value sizing controls digit size, with fitting to the available space in the styles that draw their own digits. Older Grid display layouts open as Pit Wall; Classic and Minimal open as Original.</li>
        </ul>`
        },
        {
          id: 'widgetfonts',
          title: 'Widget fonts',
          note: 'Bundled fonts and High Visibility',
          body: `<ul>
          <li>Select a widget in the Layout Editor and open <b>Title &amp; text → Fonts</b>. Choose separate title, value and supporting-text fonts and weights. <b>Follow layout</b> uses the defaults under the toolbar's <b>Widget appearance → Fonts</b>. Supporting text can follow the value font. Leaderboard Editor cells have font controls too.</li>
          <li>Inter, Barlow Condensed and Roboto Mono are bundled for offline use. <b>High Visibility fonts</b> chooses Inter Black for titles and values, with bold Inter for supporting details. It changes fonts only; use the existing sizing, spacing and contrast controls for further adjustments.</li>
          <li>Fonts apply to normal widgets, All-in-One cards and Builder content. Automatic and manual sizing still apply; text refits after fonts load. Enlarge crowded widgets to keep labels readable. Digital clock segments, icons and artwork keep their design.</li>
        </ul>`
        },
        {
          id: 'widgetlocalfonts',
          title: 'Installed widget fonts',
          note: 'This computer, second displays and font fallback',
          body: `<ul>
          <li><b>Browse installed fonts</b> lists this computer's font families when supported and permitted. With a selector focused, type a font name to find it. If browsing is unavailable, the bundled fonts remain available.</li>
          <li>Only the font name and requested weight are saved, never the local font file. A second window on this computer shares its fonts. A phone or another computer uses bundled Inter if the chosen font is missing. The saved selection is kept; its availability is shown in settings.</li>
          <li>Bundled fonts offer their available weights. Installed fonts use the closest weight provided by that family. Choose a bundled font for consistent lettering across different devices. Reset font overrides to follow the layout again; copying appearance does not copy fonts.</li>
        </ul>`
        },
        {
          id: 'widgetappearance',
          title: 'Widget appearance',
          note: 'Backgrounds, gradients, borders, accents and depth',
          body: `<ul>
          <li>Select a widget in the Layout Editor. <b>Content</b> chooses what it shows; <b>Look</b> controls its surface. Choose Solid, Gradient or None, then Theme, Car colour or Custom. Choose the background colour first. The second colour of a gradient fades over that background. Opacity fades the whole surface; the text stays.</li>
          <li>Choose one of eight gradient directions, type an angle from 0 to 359 degrees, or reverse it. Zero points up, 90 right, 180 down and 270 left. Border and accent colours are independent: use a shade of the background, car colour, custom colour or none. Accents can follow the top, left or right edge.</li>
          <li>The settings are in folders: <b>Arrange</b>, <b>Content</b>, <b>Text</b>, <b>Look</b>, <b>Effects</b>, <b>Race states</b> and <b>Saved styles</b>. Inside are subjects of one line that say how they are set; click one to change it. Seldom-used settings are under <b>More settings</b>. An amber dot marks what you changed; <b>Back to standard</b> undoes it for that subject. <b>Find a setting</b> searches them all, also by their older names.</li>
        </ul>`
        },
        {
          id: 'widgetoptionviews',
          title: 'Widget options and previews',
          note: 'Display styles, readable text and conditional settings',
          body: `<ul>
          <li>Content controls depend on the chosen display style. Push &amp; Save’s wear-only view shows the enabled fuel and tyre multipliers; badge and reference controls return when you choose a state view. Tyre picture sets apply to picture-with-ring and bar styles.</li>
          <li>Tyre Wear honours selected percentage, laps left, name, grip and temperature details. A vertical bar places extra facts below it. Turning facts off does not secretly restore the percentage.</li>
          <li>Automatic sizing fits the available space. Manual sizing adds an optional <b>Shrink to fit</b> switch. Text has a readable minimum; pictures yield space to words but retain a usable size. Enlarge a crowded widget or show fewer fields.</li>
          <li>Layout, row, chart and Builder previews use an isolated sample race and the same display calculations as live timing. They never change your current race. State-dependent choices only appear in the relevant situation: a low-fuel warning colour needs low fuel, and a swap warning needs an approaching swap. Saved chart and leaderboard designs control their content, including sorting and displayed places. Select a design or picture before expecting its content to appear.</li>
        </ul>`
        },
        {
          id: 'tyrebarstyles',
          title: 'Tyre Wear bar styles',
          note: 'Three bar styles and flat compound icons',
          body: `<ul>
          <li>For <b>Tyre Wear</b>, choose <b>A bar</b>, then <b>Original</b>, <b>Digital Segments</b> (8–20 blocks), or <b>Wear Scale</b> (quarter marks). All work horizontally and vertically. The bar shows remaining life; its warning colours follow the Tyre Wear System thresholds, independently of the app theme.</li>
          <li>Show or hide the compound icon, name and low-life warning. Compact bars keep the main value and omit secondary facts and scale labels; if only one fact is selected, that becomes the main value. Enlarge the widget to show secondary facts again. Standard tyre icons are flat, including all historical compounds. The tyre view has a separate outer life indicator. Custom picture sets still work with the picture-ring and bar views.</li>
          <li><b>Classic (saved layouts)</b> preserves the older bar geometry. Select Original, Digital Segments or Wear Scale to use the compound icon and low-life warning controls. New widgets start with Original. The standard widget font, manual text size and picture size controls apply to the new bars.</li>
        </ul>`
        },
        {
          id: 'laphighlights',
          title: 'Lap Highlights',
          note: 'A short inward glow when a lap registers',
          body: `<ul>
          <li>In the Layout Editor, open <b>Widget appearance → Race states &amp; Lap Highlights</b> to set layout defaults. Select a widget and open <b>Race states → Flash at every lap</b> to override them. <b>Back to standard</b> clears just this subject.</li>
          <li>Enabled by default: white for a recorded lap, green for a personal best, purple for a track record. A track record wins over a personal best, so one lap gives one pulse. Personal bests use the driver's earlier eligible laps on this track, including saved records; virtual replays receive ordinary confirmation only.</li>
          <li>Choose surface illumination, inward border glow, or both; adjust intensity and duration. Car colour can replace the ordinary pulse while retaining special colours for best laps and records. Preview buttons demonstrate the effect without creating a lap.</li>
        </ul>`
        },
        {
          id: 'laphighlightbehaviour',
          title: 'Which widgets and laps highlight?',
          note: 'Car scope, records and saved layouts',
          body: `<ul>
          <li>Per-car widgets, All-in-One cards and Builder widgets highlight together. Leaderboards highlight only the affected row; race-wide clocks and charts stay steady. Backgrounds, gradients, accent stripes, text sizing and fuel/tyre colours remain intact.</li>
          <li>A formation crossing or a rejected crossing does not flash. An accepted invalid or too-slow lap gets only ordinary confirmation, never a record highlight. Opening a display does not replay past highlights. Existing explicitly saved Lap Time record colours are retained until replaced here. The finished-lap value hold is still controlled separately under Content.</li>
        </ul>`
        },
        {
          id: 'widgetstatecolours',
          title: 'Widget race-state colours',
          note: 'Choose where ongoing warnings appear',
          body: `<ul>
          <li>Open <b>Race states → Warnings → What is coloured</b>. Choose <b>Background</b>, <b>Text</b> or <b>Text + Border</b>. Background keeps the original behaviour.</li>
          <li>The text choices preserve your background and gradient. The event colour temporarily overrides your custom text colour, with a lightness adjustment where needed for contrast. Text + Border also shows a visible state border, even if the normal border is off. Normal text and border styling return when the event ends.</li>
          <li>These choices use each widget's ongoing states, such as Time Token expiry; they do not create new alerts. Lap Highlights are controlled separately above. Tyre icons, gauges, badges and chart series keep their own meaning.</li>
          <li>Turn <b>Show race-state colours</b> off to disable these highlights. State badges, warning symbols and values remain visible. The Race Clock's separate Follow flags option still controls its digits. Set layout defaults in the toolbar's Widget appearance dialog or override individual widgets.</li>
        </ul>`
        },
        {
          id: 'widgettext',
          title: 'Widget text and sizing',
          note: 'Automatic or manual sizes, pictures and readable text',
          body: `<ul>
          <li><b>Title &amp; text</b> offers Automatic and Manual sizing. Manual can set the primary value, supporting text and labels on composite cards. Titles have their own size and alignment. Sizes use a layout 1000 units wide and scale with the display.</li>
          <li><b>Automatic</b> fits the available content area. Single values grow with the widget; lists and All-in-One cards reserve space for an enabled title. <b>Manual</b> keeps your chosen size, with optional <b>Shrink to fit</b>. Titles, values, supporting text and labels can be set as low as 6. The automatic minimum is measured in screen pixels; a smaller manual value is respected. Keep larger sizes for screens viewed from a distance.</li>
          <li><b>Lap Times List</b> keeps newest-first ordering, filling each column downwards. Content options let you set the space between rows, add extra space between columns, show a column divider, and highlight the newest row or display it in a separate latest-lap header. The header uses one of your selected laps; it does not duplicate it. The list fits as a group below its title.</li>
          <li>Long names and descriptions can wrap, fit on one line or shorten with an ellipsis. Picture, avatar and gauge size can be adjusted separately. Chart axes and specialised graphics retain their own content controls. Automatic contrast chooses text for the background; Theme and Custom are optional.</li>
        </ul>`
        },
        {
          id: 'widgetdefaults',
          title: 'Layout defaults and copying',
          note: 'Shared appearance with individual overrides',
          body: `<ul>
          <li>The toolbar's <b>Widget appearance</b> button sets defaults for this layout, including future widgets. Save defaults to apply them; Cancel discards the dialog changes. A widget's own setting wins. <b>Back to standard</b> in a widget's subject (Background, Border, Stripe…) clears only that subject's settings, so it follows the layout again.</li>
          <li><b>Copy the look</b> and <b>Paste the look</b> (Saved styles) transfer the whole look: theme, background, border, stripe, shape, fonts and text, glow, effects, slant, lap flash and colour rules. Between two widgets of the same kind their own colours and style go along too. Car, place, size, title text and what is shown stay. Select several widgets to paste on all of them. Undo and Redo restore settings.</li>
          <li>Existing layouts retain their original styling until you change it. New Car colour controls use the standard car colours if no colour is saved. A global widget has no car accent. Leaderboard row designs keep their own row controls; outer widget appearance is separate.</li>
        </ul>`
        },
        {
          id: 'widgetstyles',
          title: 'Saved widget styles',
          note: 'Reusable looks with independent copies or linked updates',
          body: `<ul>          <li><b>Saved styles</b> keep the whole look of a widget: theme, colours, border, shape, fonts and text, glow, effects and slant, and for widgets of the same kind their own colours and style. <b>Use it</b> applies a copy; <b>Use it and follow its changes</b> links, to update several widgets together. <b>Update linked widgets</b> replaces their appearance with the selected widget's appearance. Unlink keeps the current look. Styles belong to the layout and travel with its export; export/import a style separately to reuse it in another layout. Content, picture sets, row designs, car, position, number formatting and rules are never changed by a style.</li></ul>`
        },
        {
          id: 'widgetformat',
          title: 'Number formatting and spacing',
          note: 'Visible precision, text effects and content arrangements',
          body: `<ul>          <li><b>Numbers</b> (under Text) changes visible decimal places, fractional digit size, signs and unit placement. Original clocks also offer leading minutes. Numeric fields in All-in-One cards and lists can use it; driver names and chart axes are untouched. Digital and Pit Wall clocks retain their own formatting. Recorded timing precision and race calculations never change.</li>          <li><b>Text outline &amp; shadow</b> adds a thin outline or soft shadow to help lettering stand out. Choose its colour to suit the background. Advanced spacing can set each edge separately and adjust the gaps within All-in-One cards. Their Content options include compact arrangements and avatar beside/above the name or text only.</li></ul>`
        },
        {
          id: 'widgetrules',
          title: 'Custom appearance rules',
          note: 'Conditional colours and their priority',
          body: `<ul>          <li><b>My own rules</b> (under Race states) apply a colour to text, border, both, accent or background when a value matches. The first enabled matching rule wins: put critical fuel below 10% above the warning below 20%. Missing values do not match. A rule overrides ongoing state styling; Lap Highlights still pulse above it. Preview colour shows the selected effect without changing race data. Removing a rule restores the saved appearance. An expired Time Token retains its mandatory out colour.</li></ul>`
        },
        {
          id: 'layouteditor',
          title: 'Placing widgets',
          note: 'Snapping, the pink lines and Tidy to grid in the Layout Editor',
          body: `
        <ul>
          <li>A widget you drag <b>snaps</b> to the grid (5 units), to the edges of other widgets and to your guidelines. The magnet is small: it pulls from 3 units away. A <b>pink line</b> shows where an edge lines up exactly.</li>
          <li>Hold <b>Ctrl</b> (Cmd on a Mac) while you drag or resize to snap to the grid only, without the magnets. Untick <b>Snap to grid, widgets and guidelines</b> to move freely.</li>
          <li><b>Arrange</b> (side panel): type the exact place and size under <b>Position and size</b>. <b>Tidy to grid</b> moves every edge of the selected widgets to the nearest grid line, so widgets that touch keep touching. With nothing selected the button is <b>Tidy all widgets to the grid</b>. Undo puts them back.</li>
          <li>Select several widgets with Shift-click or a rectangle, or all with Ctrl+A. <b>Duplicate</b> makes copies for the next car.</li>
          <li><b>Try it</b> (above the canvas, or on a layout's card) plays a sample race: the lights, laps, a yellow or red flag, a pit stop, the finish, with 2 to 8 cars, at 1× or 4×. Cars the race does not have fade. Nothing is saved.</li>
          <li>A custom text with a word it does not know (<b>{lapsleft}</b> on a car) is ringed in amber; the side panel says which word to use. The chip beside <b>Saved</b> lists the race setups that use the layout, and <b>Delete</b> asks what they use instead.</li>
        </ul>`
        },
        {
          id: 'arranging',
          title: 'Arranging several widgets',
          note: 'Align, spread out, one size, mirror and resize in the Layout Editor',
          body: `
        <ul>
          <li>Select several widgets (Shift-click, a rectangle, or Ctrl+A). In <b>Arrange</b> (side panel): <b>Align</b> to the selection (one widget aligns with the page), <b>Spread out evenly</b> across or down (three or more; the outer two stay) and <b>Width</b> and <b>Height</b> to give them all one size.</li>
          <li>A dashed frame with four corner handles shows round the selection. Drag a corner to <b>resize them all together</b>: every widget scales with the frame. It snaps like a single widget does (Ctrl: the grid only).</li>
          <li><b>Mirror</b>: <b>In the selection</b> swaps left and right inside the frame, <b>Flip top to bottom</b> does the same up and down, <b>Across the page</b> moves each widget to the other side of the middle of the page. Made copies for the next car with <b>Duplicate</b>? Select them and mirror them across the page for a symmetrical layout.</li>
          <li><b>Layer</b> changes which overlapping widget is on top: bring it to the front or forward one layer, or send it backward or all the way to the back. Its shadows follow the same order on the timing page, second display and fullscreen view.</li>
          <li>Mirroring left to right also swaps left and right text alignment and flips the pictures that have a Mirror setting (slotcar picture, avatar, race flag).</li>
          <li>Each action is one step: <b>Undo</b> brings everything back.</li>
        </ul>`
        },
        {
          id: 'lanestyles',
          title: 'Car colour styles',
          note: 'Full backgrounds or stripes on either edge',
          body: `
        <ul>
          <li>In the Layout Editor toolbar, <b>Car colour style</b> selects <b>Full Widget</b>, <b>Top Stripe</b>, <b>Left Stripe</b> or <b>Right Stripe</b>. Existing layouts start with Full Widget.</li>
          <li>The stripe uses the car's background colour from <b>Car colours</b>. A car set to Theme has no coloured stripe. Stripe widgets use a neutral theme background and text unless you chose custom widget colours.</li>
          <li>Select a widget and open <b>Appearance</b> for independent Background, Border colour and Accent colour settings. Choose Car colour for the accent and select its edge. These explicit settings override the original car treatment. Leaderboard row designs keep their own car styling.</li>
          <li>Both leaderboard formats apply the treatment per car row. Row-design status colours remain. Warnings, record flashes, flags and time's-up colours still work.</li>
          <li>Stripes are part of the widget frame: they follow its corners and transparency without covering text or pictures. The same styles show in the editor, race, fullscreen and shared Live Race pages. Save, copy, Undo and Redo preserve the choices.</li>
        </ul>`
        },
        {
          id: 'delta',
          title: 'Delta Timers',
          note: 'How far a car is from another time',
          body: `
        <ul>
          <li>A folder of widgets in the Layout Editor: a time on the left and a badge on the right that shows how far a car is from another time. Green with ▲ and a minus (▲ −0.045) is faster, red with ▼ and a plus (▼ +0.321) is slower. <b>Value and badge</b> can put them <b>top and bottom</b> instead: the time on top, the badge below it.</li>
          <li><b>What is compared</b>: a car's value against theirs, its last lap against theirs, or its last lap against its own value. <b>Compare with</b>: a chosen car, the leader, the fastest in the race, the track record or the session record.</li>
          <li><b>Left (or top) value shows</b>: this car's own value (the standard), or the value it is compared with, for example Car 2's time. The badge always says how far this car is from it.</li>
          <li>The look: a solid block or only an outline, the size of the whole badge, the thickness of the outline, bold and italic text, the arrow, the number of decimals and the three colours. The arrow and the number shrink by themselves to stay inside the badge when the widget is small or narrow.</li>
          <li>The Session Record and Track Record deltas always compare with that record, and show it on the left.</li>
          <li><b>Lap to Lap Delta</b> shows the last lap and how far it is from the lap before it (on lap 10 it shows lap 9, against lap 8). It needs two laps, so the badge is a dash until then. The time stays for the whole lap.</li>
        </ul>`
        },
        {
          id: 'missingcars',
          title: 'A car that is not counted',
          note: 'A loose magnet sensor, or a car that nobody sees stopping',
          body: `<ul>
          <li>When a car has not crossed the line for too long, Race Control names it, and its row lights up orange on the race screens.</li>
          <li>By itself: after two and a half of its usual laps, at least 10 seconds. Twice as long under a yellow flag. Or choose a time, or switch it off: race setup, <b>Pits and service</b>.</li>
          <li>On oXigen the warning says what the dongle knows: its controller is off, it is off the track, or it is on the track but not counted. In the last case, check its magnet sensor.</li>
          <li><b>Seen</b>: no more warning for that car until it crosses the line again. Use it for a car that is being repaired.</li>
          <li>No warning for a car in the pit lane, out of the race or finished.</li>
          <li>To hear it as well, switch on <b>A car has not completed a lap for a while</b> in the audio set. That call has a time of its own.</li>
        </ul>`
        },
        {
          id: 'driverresults',
          title: 'Results per driver in a team',
          note: 'What each driver did in the car of the team, and a swap put right afterwards',
          body: `<ul>
          <li>For an Endurance Race with driver swaps, and heats raced by teams. In <b>Database › Results</b> each team shows who drove when, and each driver's time, stints, laps, average and best lap. <b>All drivers</b>: everyone in one list, quickest average first.</li>
          <li>Click a driver for every lap, stint by stint. In the PDF, <b>A page for every driver</b> gives each driver a page too.</li>
          <li>The <b>average</b> leaves out the first lap, laps through the pit lane, laps under a flag and laps marked invalid. <b>Off-tracks</b> are there on oXigen: the car reports them itself.</li>
          <li><b>Race Control</b> shows these for the driver at the wheel and, with a shortest total, who still has to drive how long.</li>
          <li><b>Swap done pressed too late?</b> In the final check, open the laps of the team, type the first lap of the driver who stepped in and press <b>Move swap</b>. The laps go to the right driver, and the shortest total and the penalties for a late swap are checked again. <b>Undo</b> puts it back.</li>
        </ul>`
        },
        {
          id: 'raceextras',
          title: 'Fuel, tyres and off-tracks on the race screen',
          note: 'They come by themselves, and what the Race Director ticks and checks',
          body: `<ul>
          <li>On the built-in race screens, <b>Fuel</b> comes by itself when the race has fuel, <b>Tyres</b> when cars must change tyres, and <b>Off-tracks</b> when the timing hardware sees a car leave the slot. The lap in progress makes way.</li>
          <li><b>Tyre changes by hand:</b> give the number in the race setup, <b>Pits and service</b>. Race Control then has a button for each car: click it when its tyres are changed. The final check names who did not, and a forgotten tick can still be given there.</li>
          <li>A Tyre Wear System with mandatory stops counts them by itself: no ticks.</li>
          <li><b>Empty tank:</b> when laps stop counting, each one gives a short sound. Switch it off in the Fuel System.</li>
          <li><b>Radio link and firmware</b> (oXigen, on Race Control): how often a car lost its link or its power, and who has other firmware than the rest. What an off-track does to the link is not counted.</li>
          <li>In a layout of your own: the widget <b>Fuel, Tyre Change or Off-tracks</b>, or the switches of the leaderboard.</li>
        </ul>`
        },
        {
          id: 'recordedvoices',
          title: 'Recorded voices',
          note: 'Heart, Emma, Michael and George',
          body: `<ul>
          <li>Four recorded voices come with the app and need no internet. Choose one in the audio set, at <b>Voice</b>; the voices of your computer are in the same list.</li>
          <li>They call a driver by the number of the car on the race screen ("Car 12 takes the lead!"), Car 1 to Car 39, on every timing system. Lap times have two decimals.</li>
          <li>Your own sentences, and calls that need a name such as the champion, are not recorded. <b>Without a recording</b> says whether the computer's voice says them or they stay silent. If a recorded voice cannot be read at all, the computer's voice always takes over.</li>
          <li>With a voice of the computer every call uses the driver's name. Only English voices are offered, because the calls are in English. None on this computer: add one in the language settings of Windows.</li>
          <li>The recordings were made with Kokoro-82M by hexgrad (Apache License 2.0).</li>
        </ul>`
        },
        {
          id: 'audiobooth',
          title: 'Commentary Booth',
          note: 'The voice, presets, driver names and a sample race',
          body: `<ul>
          <li>An audio set opens on <b>The voice &amp; presets</b>: the voice, its speed and pitch, how drivers are called, and <b>Plays on</b> (which speaker plays the recorded voices, sound files and ambient sounds; a voice of the computer plays on the speaker Windows uses). Press <b>Hear it</b> to listen.</li>
          <li><b>How much it says</b>: Essential, Club and Broadcast as cards, with how many calls each has on and which one your set is closest to. Choosing one shows the calls that change before you apply it; your own sentences and recordings stay.</li>
          <li><b>Play a sample race</b> plays your set from the start to the winner in about a minute, and shows what was said.</li>
          <li><b>Driver names</b>: when the voice says a name wrong, write it as it sounds (Byorn for Bjorn), or record it (up to 4 seconds) or choose a sound file. A recording plays wherever the name is said in a race.</li>
          <li>The editor keeps its place when you change something.</li>
          <li>More voices: the app uses the voices Windows offers to programs (SAPI voices). The newer Natural and Neural voices of Windows are not offered to programs by Windows itself.</li>
        </ul>`
        },
        {
          id: 'audio',
          title: 'Audio calls',
          note: 'Choose, preview and tune race commentary',
          body: `
        <ul>
          <li>Create an <b>audio set</b> in Customization, Audio sets, then select it in Race Setup, Race UI and Audio. No audio keeps the race silent. Sound plays on the computer running the race.</li>
          <li>The side rail separates <b>Race Calls</b>, <b>Ambient Sounds</b> and <b>Voice &amp; Playback</b>. Race Calls has search, category and call selectors, plus Enabled, Disabled, Modified and New filters. Disabled calls remain editable.</li>
          <li><b>When to announce</b> contains thresholds. Low fuel has a warning level and a higher reset level. Push &amp; Save waits for consecutive laps outside the normal pace band. Selected lap times and summaries can be spaced out to avoid constant chatter.</li>
          <li><b>Message &amp; sound</b> offers Spoken message, Sound file or Sound, then speech. Choose a variation to edit its message, recording and conditions. Attach recordings up to 10 MB each. Existing recordings remain file-only unless changed. Eligible variations are chosen at random.</li>
          <li><b>Insert a value</b> lists compatible placeholders with definitions and examples. {pointsadded} means new penalty points; {pointstotal} means the total. {fuellaps} is an estimate from at least three recent clean fuel samples. Missing facts skip that variation; keep a simpler fallback.</li>
        </ul>`
        },
        {
          id: 'audioconditions',
          title: 'Audio conditions and playback',
          note: 'Fallbacks, profiles and repeat limits',
          body: `
        <ul>
          <li><b>Conditions</b> can select a driver, top places, lap time or gap. All conditions must match. Matching conditional variations take precedence over unconditional fallbacks. Preview call plays example text; Check conditions checks a labelled example event, not the live race.</li>
          <li><b>Minimum time between calls</b> applies per driver or to the whole call. Voice &amp; Playback sets the voice, volume, rate, two/three lap-time decimals and commentary expiry. The start, flags, a lost connection and a power cut come first. Warnings to a driver, penalties and results wait their turn and are never dropped. News, such as an overtake, gives way when it gets busy. With more than 8 cars, places, fights and personal bests are only said for the first five. Playback diagnostics explains skipped messages.</li>
          <li>Essential, Club and Broadcast profiles preview which switches change before applying. A set from before 1.1.9 gets the new ready-made sentences; your own sentences and recordings stay, and a call that was off stays off. Profiles are never applied automatically.</li>
          <li>Drivers can be called by name, nickname or callsign. Voice &amp; Playback includes <b>Voice report</b>, which lists voices available to the app. It can be copied for troubleshooting.</li>
        </ul>`
        },
        {
          id: 'audiocategories',
          title: 'Audio categories and values',
          note: 'Find announcements by their race purpose',
          body: `
        <ul>
          <li>Start &amp; session; Positions &amp; battles; Laps &amp; records; Progress &amp; milestones cover the racing commentary. <b>Qualifying &amp; practice</b> has calls of its own. <b>Sector times</b> needs Check Lanes on a Carrera track. <b>Controllers &amp; Control Unit</b> has the calls of the digital systems: Track Calls, controllers, a power cut, KERS and boosts. Pits &amp; Service Stop separates entry, completed work and actual departure.</li>
          <li>Fuel Systems, Penalty Systems, Flags &amp; Safety Car, Tyre Wear Systems, Weather Systems and Push &amp; Save Systems use their system colours. Weather covers conditions, tyres, temperature and wind.</li>
          <li>Damage &amp; failures, Endurance &amp; driver swaps, Time Tokens and Balance of Power have dedicated categories. Race control, Results &amp; championship and Timing hardware cover decisions, awards and connection changes.</li>
          <li>Identity values include {driver}, {name}, {nickname}, {callsign}, {team} and {car}. Statistics include {averagelap}, {medianlap}, {benchmark} and {gapleader}. Use the selected call's picker for availability; records, estimates and competition points need real data.</li>
        </ul>`
        },
        {
          id: 'audioevents',
          title: 'Audio service and result calls',
          note: 'Announcements that match race decisions',
          body: `
        <ul>
          <li>Timer mode announces readiness when the stop ends. Pit-exit holds still apply. Manual stops wait for the director, who can release at any time.</li>
          <li>Finish announcements are provisional. Results finalised and Confirmed winner follow successful saving. Championship calls follow actual points awards, and Championship winner waits until all rounds are decided. During a race, <b>Announce summary</b> requests driver and weather summaries.</li>
        </ul>`
        },
        {
          id: 'ambient',
          title: 'Ambient race sounds',
          note: 'Engines, pit crews and a crowd',
          body: `
        <ul>
          <li>The <b>Ambient sounds</b> tab contains effects for laps, pits, flags, results, weather and more. Add your own sound files: no sounds are bundled, and a sound without a file stays silent.</li>
          <li>Ambient sounds use a separate channel. Voice &amp; Playback controls their master volume, maximum simultaneous effects and lowering them while a call plays. Retaining 35% of an 80% ambient volume gives 28% during calls; the volume example shows this.</li>
          <li>Each sound has Volume, Start after, optional conditions and multiple random files. Repeated effects can have a minimum interval. Service Stop ready and Confirmed winner have their own optional departure tone and podium sting.</li>
          <li>Background loops have Fade in and Fade out. Optionally fade a loop to silence under red and resume it on green. Otherwise its existing start/end events apply. Pit crew effects can stop at actual pit exit.</li>
        </ul>`
        },
        {
          id: 'look',
          title: 'Look and feel',
          note: 'Themes, name, header picture and logo',
          body: `
        <ul>
          <li><b>App Theme</b>: choose a ready-made colour theme, or make your own colours.</li>
          <li><b>General</b>: type your own app name and welcome message, add a header picture to the Home tab (and choose which part of it shows), and add your club logo. <b>Display</b> makes the whole app bigger (100% to 200%) for reading from a distance; it does not change the widgets of your layouts. It also sets the <b>speed unit</b> of the tables, km/h or mph, and the <b>distance unit</b>: metres and kilometres, or feet and miles (a track is then typed in feet and inches; it stays saved in metres). <b>Depth</b> sets how much cards, buttons, folders and widgets stand up from the page: Flat (the plain look), Soft lift (the standard), Medium or Thick card. It covers the whole app, the Live Race pages and your widgets, and a see-through widget stays flat. Flat is lighter to draw, which can help on a slow computer such as a Raspberry Pi. <b>Pictures</b> sets how sharp the pictures you upload stay: Original (as uploaded, with transparency), High or Standard (smaller, for a lighter database).</li>
          <li>In the Layout Editor every widget has its own <b>Border</b> with <b>Colour of your own</b> (any colour you pick) and a <b>Border thickness</b> that grows and shrinks with the page like the text. Select several widgets to set them all at once.</li>
          <li><b>Racing Rules</b> is a tab of its own. Write the rules of your club there. They show on the Racing rules tile of the Live Race tab, also on phones.</li>
        </ul>`
        },
        {
          id: 'performance',
          title: 'Performance',
          note: 'Is the app slow? Measure it',
          body: `
        <ul>
          <li>Open <b>App Settings, Performance</b>. The report there updates every second while the folder is open: the frames a second the window draws, the slowest frame, how long a screen update takes, the CPU the app uses (window, graphics and the core of the app), how long the core was stuck, how long the race save takes, and whether the window is drawn by the graphics card or by the processor. On a Raspberry Pi it also shows the model, the temperature and the processor speed.</li>
          <li><b>Copy report</b> puts it on the clipboard, to paste in a message. It also names the widgets and the parts of a screen update that take the most time, the worst figures since the race started, a row every 30 seconds (does the app get slower during a race?), when the core was stuck and which windows are open (the Live Race tab is a second window). Switch the line on before the race starts; copy the report during the race or after it.</li>
          <li>Tick <b>Show the Performance line on the race screen</b> for a small line with the same figures under the buttons of the race screen. It is off to begin with, and costs a little itself.</li>
          <li>Nothing is measured while the folder is closed and the line is off. On a slow computer, <b>Depth</b> Flat (Look and feel) is lighter to draw, and so is the tickbox <b>Draw the changing text of each widget on its own layer</b> (on to begin with; the report says which look you have).</li>
        </ul>`
        }
      ]
    ],
    [
      'Connecting and sharing',
      [
        {
          id: 'live',
          title: 'Live Race',
          note: 'Follow the race on another screen',
          body: `
        <ul>
          <li>The Live Race tab follows the race that is running, with a tile per page: <b>Race timing</b>, <b>Leaderboard</b>, <b>Race results</b>, <b>Driver stats</b>, <b>Database</b> (read only), <b>Racing rules</b>, and the control pages <b>Race Director</b> and <b>Tokens</b> (token sessions).</li>
          <li><b>Open on a second screen</b> puts the pages in a window for a TV: <b>Home</b> until a race starts. <b>Full screen</b> fills it.</li>
          <li>The <b>Race timing</b> page shows only the widget layout. Move the mouse or touch the screen to bring back the bar.</li>
          <li>The <b>Leaderboard</b> page is a grid: under <b>Customize</b> pick the number of columns and rows with the little squares, and choose a leaderboard for every cell (a row design or the classic table). A board can cover more cells and show only some places (5 to 8). <b>Order by</b> sorts a board by a value (best lap for a fastest laps board, laps, points, penalties), best or worst first. <b>Count over</b> set to <i>All heats and rounds so far</i> lets a heat race or championship board show all drivers in the overall order, with time, laps, best and average lap, points added up.</li>
          <li>The <b>Live Race</b> button in the top bar has its red light on while a race is on, and is greyed out with the light off when no race is running. It opens the pages either way.</li>
          <li>Only the Race Director and Tokens pages change anything, so they look different. On the Race Director page the Calls come first, then the car cards (see Car cards), Weather, Tyre Change and Endurance (brown) in an Endurance Race.</li>
        </ul>`
        },
        {
          id: 'driverstats',
          title: 'Driver stats',
          note: 'One driver, in a grid of your own',
          body: `
        <ul>
          <li>The <b>Driver stats</b> page of Live Race shows one driver at a time: pick the car at the top. It is a grid, like the Leaderboard page.</li>
          <li>Under <b>Customize</b> pick the grid with the little squares (up to 4 columns and 8 rows). Then pick a cell and choose what it shows. A cell can cover more columns and rows, and its label can be switched off.</li>
          <li>A cell can show the position, the laps, the last, best, average and median lap, the gap, the record lap, the speed, laps to go, the distance, the Swap Signal and Swap Timer, the current and next driver, fuel, tyres, damage, the pitstop time, penalty points, the flag, the start lights, the points and the list of laps.</li>
          <li>A cell the race has nothing for (no driver swaps, no fuel) is left blank, and a row with nothing in it is left out, so a phone does not waste room.</li>
          <li>The grid you set on the computer is the <b>default for every device</b>. A phone that changes it keeps its own grid, and <b>Use the computer's layout again</b> gives it the computer's back.</li>
          <li>A phone also <b>remembers its car</b>. Switch that off in Customize, under Remember my car on this device.</li>
        </ul>`
        },
        {
          id: 'devicefields',
          title: 'Device fields',
          note: 'What the dongle or the Control Unit says per car',
          body: `
        <ul>
          <li>On the <b>Leaderboard</b> page of Live Race, a classic table can show what the timing device reports about each car. Open <b>Customize</b>, pick the board, and switch them on under <b>Device</b>. A switch for a device that is not in use is hidden.</li>
          <li><b>Ctrl / Addr</b>: the controller ID (oXigen) or the car's address (Carrera), outlined when it was paired by hand.</li>
          <li><b>Throttle</b> (oXigen): the trigger now as a live bar and its %, about three times a second. A car that stands reads <b>0</b> in red.</li>
          <li><b>Link</b> and <b>Batt</b> (oXigen): a green dot while the controller sends, <b>Off</b> after 15 s of silence, <b>LOW</b> when its battery says so. oXigen sends no signal strength and no battery level.</li>
          <li><b>Pit</b>: the car is in the pit lane. <b>Limit</b> (oXigen, car control on): the speed the car is held at, with the reason.</li>
          <li><b>Fuel</b> (Carrera): the Control Unit's fuel, 0 to 14 (EMPTY · no laps at 0), when the race uses it; else SlotForge's fuel.</li>
          <li><b>Ghost car and pace car rows</b>: the ghost car and the Carrera pace car as slim rows under the field, never classified.</li>
          <li>Above 20 cars (two tables) and on a phone the columns fold into the ID and one <b>Device</b> cell that shows only what is wrong.</li>
        </ul>`
        },
        {
          id: 'devicestats',
          title: 'Driver data from the controllers',
          note: 'Trigger, lane changes and real deslots (oXigen)',
          body: `
        <ul>
          <li>The oXigen controllers report the <b>trigger</b> and the <b>lane-change buttons</b> about three times a second. Grid saves them with every result.</li>
          <li><b>Live</b>: a <b>Throttle</b> column for the classic Leaderboard (Customize, Device), a <b>Trigger</b> column in the car table, and the <b>Throttle</b> widgets (Layout Editor, <b>Driver data</b>).</li>
          <li><b>Race Control</b>, Car control: open a car for its last lap of trigger against its best lap.</li>
          <li><b>Per race</b>: the mean trigger, the share at <b>full trigger</b>, the <b>lifts</b> and the lane changes, in Results and on the report's <b>From the controllers</b> page; with <b>Fuel use follows the trigger</b>, the fuel it drove.</li>
          <li><b>Statistics</b>: Drivers has a <b>From the controllers</b> table, per 100 laps or as totals; a driver's and a car's page show the same.</li>
          <li><b>Deslots</b>: the ones the controllers saw count. Without a device (Carrera, hand counting, older results) slow laps are the estimate; the source shows under the number.</li>
          <li>Lane changes are a floor: a very short press can fall between two records. Carrera reports no trigger and no lane changes: its races have none of these columns.</li>
        </ul>`
        },
        {
          id: 'network',
          title: 'Phones and tablets',
          note: 'Watch and control from the wifi',
          body: `
        <ul>
          <li>In <b>App Settings → Share the race</b>, tick <b>Share on my network</b>. An address and a QR code appear; scan the code with a phone or tablet on the same wifi.</li>
          <li>The browser shows the Live Race pages. It can only watch, apart from the Race Director and Tokens pages.</li>
          <li>Those two need the <b>password</b> you type in the same place. With no password they stay closed to other devices.</li>
          <li>The first time, Windows may ask whether the app may use the network: allow it on private networks. On a Mac the question is whether the app may accept incoming network connections: choose Allow.</li>
        </ul>`
        },
        {
          id: 'timingdesk',
          title: 'Timing Desk',
          note: 'What counts the laps, Connect & use',
          body: `<ul>
          <li><b>App Settings › Timing Hardware › Overview</b> shows what counts the laps in a big card: connected or not, and the cars of the next race.
          <li>Every interface is a card. <b>Connect &amp; use</b> makes it the one that counts the laps and connects it (a remembered or plugged-in device connects by itself; else its Connection opens).</li>
          <li>An interface page has the same big card on top and its parts as tabs. <b>Diagnostics</b> at the bottom shows the developer tools.</li>
          <li><b>Forgotten devices</b> lists the USB devices you said are not timing hardware. <b>Ask again</b> lets SlotForge offer them again when they are plugged in.</li>
        </ul>`
        },
        {
          id: 'hardware',
          title: 'Timing hardware',
          note: 'What counts the laps in Grid',
          body: `
        <ul>
          <li>SlotForge Grid is made for digital slot racing: <b>Slot.it oXigen</b> (the oXigen dongle, up to 20 cars per track), <b>Carrera Digital 124/132</b> (the Control Unit, 6 cars, ghost and pace car) and <b>Scalextric Pro (ARC Pro)</b> (the powerbase over Bluetooth, 6 cars). They report every car by its controller, address or car ID, and the app starts, stops and slows the cars.</li>
          <li>App Settings, <b>Timing Hardware</b> says what counts the laps: the oXigen dongle, the Carrera Control Unit, the ARC Pro powerbase, or <b>None</b> (the keys or simulated cars).</li>
          <li>No hardware? Use the number keys, or <b>Simulated cars</b>.</li>
        </ul>`
        },
        {
          id: 'oxigen',
          title: 'Slot.it oXigen',
          note: 'The oXigen dongle: laps, pit lane and race control for up to 20 cars per track',
          body: `<ul>
          <li>Plug in the blue <b>oXigen dongle</b> and press <b>Connect</b> (setup guide, or Timing Hardware › oXigen dongle): Grid finds it and reads its firmware. Nothing found: the checklist, <b>Try again</b> or <b>Choose it myself</b>.</li>
          <li>The cars count their own laps: every lap comes with the time the dongle measured. A lap that the radio missed is counted without a time and said on the race screen, never left out.</li>
          <li><b>On the track</b> (Home): a card per controller that is switched on; Car N is controller N (any controller ID 1–39; one dongle races up to 20 cars on its track). Pick driver, car and level; without a driver it races as <b>Controller N</b>. A button press lights its card. Every controller that is on races; <b>Leave out</b> skips one.</li>
          <li><b>A controller that joins</b> during a session is in the race at once, with its level and limits, counted from its first crossing. Name it on Race Control.</li>
          <li><b>The race controls the cars:</b> Start, a pause and a red flag stop them, a yellow flag slows them, and the pit lane and the Track Call button of a controller reach the race.</li>
          <li><b>Safe:</b> when the app closes, or the connection is lost, the cars are stopped first. A race that loses the dongle stops under a red flag until you restart it.</li>
          <li>No dongle at hand? <b>Use the virtual dongle</b> on its page: simulated cars drive, to try everything out.</li>
          <li><b>Dongle</b> section: the firmware of controllers and cars apart, <b>Restart</b>, and the <b>radio power</b> for two tracks in one room.</li>
        </ul>`
        },
        {
          id: 'oxigensendpit',
          title: 'Send a car to the pit lane',
          note: 'oXigen: the car drives itself in, stops, and waits for Race Control',
          body: `<ul>
          <li>On Race Control choose the car and press <b>Send to the pit lane</b>. It drives itself in, and its driver cannot go faster. It needs Slot.it's lane changers.</li>
          <li><b>Drives in at</b>: its speed. Change it at any moment; it works at once, also for a car on its way.</li>
          <li>Past the pit entry it rolls on for a moment and stops. Press <b>Let car go</b>: it keeps to the pit-lane speed until it is out.</li>
          <li><b>Full speed again</b>: for a car that was lifted out of the pit lane, so its exit was never seen.</li>
          <li><b>Back to the driver</b>: when you change your mind while it is on its way.</li>
          <li>Race setup, <b>Pits and service</b>: the side of the pit lane, the speed to begin with, how long it rolls on, and whether it stops or goes back to its driver at the entry.</li>
        </ul>`
        },
        {
          id: 'oxigenrules',
          title: 'oXigen race rules',
          note: 'Lanes locked under yellow, the automatic call, the pit-lane limit, push-to-pass, bringing the cars in',
          body: `<ul>
          <li>Set in the race setup with the oXigen dongle in use.</li>
          <li><b>Start and flags:</b> the pace speed under yellow, in % of the race's maximum speed (the Safety Car has its own); start green or under yellow; lane changes under yellow allowed or locked; the lane-change buttons on or off; a car off the track calls the flag after 2000 ms (0 = never); a call by the round button or both lane buttons; who ends a yellow call.</li>
          <li><b>Laps in the pit lane</b> belong to the track (Database › Tracks › Lap timing): counted at the pit entry, at the pit exit, or not. With <b>Do not count</b> every pit stop costs a lap; the check on Home says so.</li>
          <li><b>Pits and service:</b> a pit-lane speed limit; the side of the pit lane; the speeds of a car sent in and of bringing the cars in.</li>
          <li><b>Push-to-pass</b> (Race systems): the field runs at 95 %; a car close behind at the line, or a short press of the round button, gets full speed for a few seconds. With the Power Amplifier module a press arrives as a track call: Grid takes it as the push while pushes are left. A named penalty can <b>slow down</b> a car for some laps.</li>
          <li><b>Race Control</b>: track power 100 to 60 % (each car's own limit is a share of it), the automatic call, the lane buttons, Send to the pit lane, a car's own pit speed, Bring the cars in.</li>
          <li><b>Live Race</b>: the Leaderboard's <b>Info</b> field; widgets in <b>oXigen Race Rules</b>: Track Rules, Push-to-Pass, Car Rules.</li>
        </ul>`
        },
        {
          id: 'oxigenspeed',
          title: 'oXigen speed and car control',
          note: "Each car's top speed, brake and minimum speed, and why",
          body: `<ul>
          <li><b>Car control</b> is on in a race setup made with oXigen or Scalextric Pro, off on Carrera. A race without race systems does not change; with a Fuel System an empty tank drives at 30 % and a full one 4 % slower, and a Damage System's levels slow the car.</li>
          <li>Damage, failures, an empty tank, <b>Balance of Power</b>, weather and tyres set each car's top speed. The lowest wins.</li>
          <li>A car out of the race, in a held Service Stop or without token time is stopped, also with Car control off.</li>
          <li><b>BoP through the top speed</b>: the field runs at 94 %, a helped car rises up to 100 %.</li>
          <li><b>Driver levels</b>: Kid 50 % (min 8 %), Rookie 75 %, Club 90 %, Pro 100 %; on the driver's record, changed per race on Home. Also <b>fuel weight</b> and <b>fuel use follows the trigger</b>.</li>
          <li><b>Race Control › Car control</b>: every car's speed and why. Choose a car to set its top speed, minimum speed, brake, pit speed and lane by hand; <b>Back to the driver</b> clears them.</li>
          <li>The dongle keeps <b>five commands per car</b>; a car that would need a sixth is named.</li>
          <li><b>Let the cars drive</b> / <b>Stop the cars</b>: Timing Hardware › oXigen, with no race on.</li>
          <li><b>Widgets</b> (Car Control): <b>Speed Limits</b>, <b>Speed Limit</b>.</li>
        </ul>`
        },
        {
          id: 'carrera',
          title: 'Carrera Digital',
          note: 'The Control Unit: laps, start lights, pit lane and fuel for 6 cars, ghost and pace car',
          body: `<ul>
          <li><b>Connect</b> (setup guide, or Timing Hardware › Carrera Control Unit): choose <b>USB cable</b> or <b>Bluetooth</b> once, press <b>Connect</b>. Grid finds it and reads its firmware. Nothing found: the checklist, <b>Try again</b> or <b>Choose it myself</b>.</li>
          <li><b>On the track</b> (Home): a card per address (1-6) the Control Unit saw cross the line. Name its driver and car; without a driver it races as <b>Address N</b>. Six cars, whatever the lanes.</li>
          <li><b>A car that hops in</b> during a session joins at once (<b>Joined lap</b>); name it on Race Control. Race Setup › The race says how it is classified.</li>
          <li><b>Your track:</b> say there once whether it has a <b>pit lane</b> and a <b>pace car</b>. No pit lane: penalties add time. No pace car: yellow slows every car.</li>
          <li><b>The start:</b> the lights wait at all red while you place the cars. <b>Go</b> (or START on the Control Unit) runs them; the race starts at its GO. A switch under Race skips the wait.</li>
          <li><b>Fuel:</b> choose in the race setup whether the Control Unit's fuel or SlotForge's own fuel counts. The app warns before the start when the Control Unit's fuel mode does not match.</li>
          <li>The race's positions and lap go to the <b>Position Tower</b> (an option under Race).</li>
          <li><b>Program car (Carrera)</b>, in a car's More menu in the Garage, writes speed, brake and tank to its chip <b>for good</b>: one car on the track.</li>
          <li><b>Bluetooth:</b> close the Carrera app on phones first. The cable is more reliable.</li>
        </ul>`
        },
        {
          id: 'arcpro',
          title: 'Scalextric Pro (ARC Pro)',
          note: 'The ARC Pro powerbase over Bluetooth: laps, power and pit lane for 6 cars',
          body: `<ul>
          <li><b>Connect</b>: the powerbase on, in <b>digital</b> mode; close the Scalextric app (one app at a time); <b>Connect</b> and choose it. Analogue mode, ARC One and ARC Air are refused.</li>
          <li><b>On the track</b> (Home): a card per car ID (1-6) whose controller is on. Without a driver it races as <b>Car ID N</b>.</li>
          <li><b>Grid runs the start lights</b> and holds the cars at power 0 during them. Lap times come from the powerbase, to 0.01 s.</li>
          <li><b>Power</b> only while a race runs: red, pause and the end switch it off, yellow lowers it (half, or what the setup says), <b>Stop all cars</b> cuts it at once. A stop-go holds the car at 0.</li>
          <li><b>A lost link does not stop the cars:</b> a red banner, the race pauses; switch the power off at the powerbase. Grid reconnects, stops every car first and waits for you.</li>
          <li><b>Missed lap?</b> A lap far longer than usual is flagged; Race Control asks <b>Add the missed lap</b> or <b>It was a slow lap</b>. Only a slow lap can count as a deslot.</li>
          <li><b>Track fault</b> (a short circuit): clear the track, then press <b>Clear</b> on Race Control.</li>
          <li><b>Car ID</b> programming: on the device page, with no race on.</li>
          <li><b>Where the powerbase goes</b>: before or after the pit lane. Beside it, a car in the pit lane goes around the line: switch on <b>My pit lane runs beside the powerbase</b> and every pit stop counts that lap. <b>Take a lap</b> undoes it.</li>
          <li><b>No pit stops</b>: nothing is refuelled, changed or repaired; a stop-and-go or drive-through becomes added time. The check on Home says what is missing.</li>
        </ul>`
        },
        {
          id: 'arcprorace',
          title: 'Scalextric Pro in a race',
          note: 'Power per car, buttons, jump starts, the speed trap and a pace car',
          body: `<ul>
          <li><b>Race Control › Car control</b>: every car's power (0-63) and why; set one car's maximum by hand. <b>Car control</b> in the race setup lets damage, an empty tank, <b>Balance of Power</b>, weather and tyres lower it, with or without fuel. There is no brake.</li>
          <li><b>Pit stop</b>: stop and hold the <b>brake</b>. After 2 seconds (or 1 to 5, on the device page) it starts, anywhere on the track. Let go and pull the trigger to leave.</li>
          <li><b>Lane-change button, double-tapped</b>: a Track Call, or a push when the race has <b>push-to-pass</b> or <b>KERS</b>. A single press only changes lanes.</li>
          <li><b>Refuelling</b>: the car is held until its tank is full; pull the trigger to leave with what is in. Fuel use and Push &amp; Save follow the <b>trigger</b>.</li>
          <li><b>Jump start</b>: a trigger over 15 % in the lights, also after a red flag, adds 5 s.</li>
          <li><b>Speed trap</b>, once your powerbase showed a second sensor: enter the distance from the line to the second sensor (Database, Tracks, <b>Lap timing</b>): results get a <b>Top speed</b>, the <b>Slotcar Speed</b> widget can show it.</li>
          <li><b>Pace car</b> (Car control, with a Safety Car System): the powerbase drives one car ID ahead of the field. <b>In this lap</b>: it stops after the line, then green. Keep its power low: a lost link does not stop it.</li>
          <li><b>Car calibration</b> (device page): a slowest and a highest speed, kept with the car. No slow-down goes below the slowest; a red flag still stops it.</li>
          </ul>`
        },
        {
          id: 'digitalextras',
          title: 'KERS, rumble and free driving',
          note: 'KERS that charges, restarting after a red flag, and what the Scalextric Pro controllers can do',
          body: `<ul>
          <li><b>KERS</b> (oXigen, Scalextric Pro): Race systems › push-to-pass <i>The driver presses</i>, then <i>KERS: it charges</i>. Every car runs at 80 %; a full KERS gives full power for 3 seconds and charges again, while driving or only with the trigger released. Widgets: <b>KERS</b> and <b>Car KERS</b>.</li>
          <li><b>After a red flag</b> (oXigen) a driver can restart the race from the controller, if the race setup allows it. The start lights always run first.</li>
          <li><b>A car lifted out of the pit lane</b> (oXigen) stays in the pits for the dongle. Put it back there and let it drive out.</li>
          <li><b>Throttle curves</b> (Scalextric Pro): straight, or the curve of the driver (Database › Drivers), written before the race. Who takes over a car in a race keeps its curve.</li>
          <li><b>Rumble</b> (Scalextric Pro, device page): the controller tells about the green light, pit stop, fuel, tyres, failures, KERS and flags.</li>
          <li><b>Drive without a race</b> (Scalextric Pro, on Home): the track gets power and nothing is saved. A race stops it.</li>
          <li><b>False start</b> (Carrera): the Control Unit makes the LED of the car or controller flash.</li>
        </ul>`
        },
        {
          id: 'carreraextras',
          title: 'Carrera Control Unit extras',
          note: 'Holding cars, the fuel strategy, the jump start, programming the field',
          body: `<ul>
          <li><b>Red and Pause</b> hold every car at START (firmware 3.31 or later); Resume runs the lights. Another way: Race Setup › Start and flags.</li>
          <li><b>Hold cars</b> (Race Setup › Car control, firmware 3.38/3.39): a car in a Service Stop, retired or out of token time stands still. A car held in the pit lane is refuelled by the Control Unit meanwhile. The <b>pit-lane limiter</b> drives a car slowly through the pit lane.</li>
          <li><b>The Control Unit's fuel:</b> 0 to 14 per car. An empty car is slowed and its laps do not count until it refuels: <b>EMPTY · no laps</b>. To refuel, stop in the pit lane and hold the lane-change button. A car too fast in the pit lane is slowed until it stands there once. Fill the tanks at a new race or every start (device page › Race).</li>
          <li><b>Jump start:</b> the Control Unit blinks the lamp of the car that moved; Race Control shows a card to name it. After <b>START</b> on the Control Unit, Resume runs its lights first.</li>
          <li><b>Missed lap?</b> A far longer lap: Race Control asks.</li>
          <li><b>Program the field</b> (device page): every car from a driver level, or all six with the Control Unit's keys (hardware 8, the tank of cars 5 and 6). <b>Code a car</b> presses CODE for you.</li>
          <li><b>Slow-downs</b> (opt-in): a Virtual Safety Car, a dry or finished car, by the speed word; each makes the Control Unit save for 1.5 s.</li>
          <li><b>Keep awake</b>, the <b>sensor test</b> and the <b>firmware</b> are on the device page.</li>
          <li><b>Widgets</b> (Carrera Control Unit): <b>CU Fuel Strategy</b>, <b>Box Call</b>, <b>Jump Start</b>, <b>Held Cars</b>.</li>
        </ul>`
        },
        {
          id: 'sectortimes',
          title: 'Sector times and Timing Colours',
          note: 'Split times from the Carrera Check Lanes, the sector widgets and their colours',
          body: `<ul>
          <li>A <b>Check Lane</b> (30371) times every car that drives over it. With one or two, a lap has <b>2 or 3 sectors</b>: sector 1 from the finish line to the first Check Lane, the last back to the line. Their number: Database, Tracks, <b>Sectors</b>, or empty and the app counts what it sees.</li>
          <li><b>All-in-One</b>: <b>Sector Bar</b> (a car's lap by sector, the one being driven outlined; the last lap), <b>Best Sectors</b> (its bests, the <b>ideal lap</b> they add up to) and <b>Sector Tower</b> (every car in race order).</li>
          <li>The <b>Sectors</b> folder: <b>Sector</b> and <b>Best Sector</b> (pick the sector in the settings).</li>
          <li><b>Purple</b> the session's best, <b>green</b> the car's own best, <b>yellow</b> slower, <b>grey</b> no time. A missed Check Lane leaves the two sectors around it grey. <b>Race states → Lap time colours</b> (the whole layout: <b>Widget appearance</b>, <b>Timing Colours</b>): the theme's shades or your own.</li>
          <li>The result keeps each car's best sectors; the race report has a <b>Sector times</b> page. oXigen and Scalextric Pro have no sector times: the widgets say <b>No sectors</b>, and the Layout Editor says it before the race. The virtual Control Unit has two Check Lanes.</li>
        </ul>`
        },
        {
          id: 'fixedids',
          title: "A driver's own controller",
          note: 'Everyone keeps the controller they paired at home',
          body: `<ul>
          <li>Set it once in Database › Drivers: <b>Controller ID</b> (oXigen), <b>Address</b> (Carrera) or <b>Car ID</b> (Scalextric Pro). That driver is then on it by themselves, in heats too.</li>
          <li>The <b>lock</b> on Home, closed: the driver of the database. Open it to change the driver or the controller for now; close it to go back.</li>
          <li>On a controller nobody has: choose a driver and close the lock. That saves it with the driver.</li>
          <li><b>Two drivers with the same number</b> race in different heats. In one race Home asks who takes another number for now; that driver pairs their controller and car with it.</li>
          <li>Two controllers switched on with one number look like one to the timing hardware: whoever does not race switches theirs off.</li>
        </ul>`
        },
        {
          id: 'pairing',
          title: 'Pairing controllers',
          note: 'Which controller or car address drives each car of the grid',
          body: `<ul>
          <li><b>A race, a timed race, a practice or a qualifying</b> needs no pairing: Home shows the cars <b>On the track</b>. oXigen: a card per controller that is switched on; Carrera: a card per address the Control Unit has seen. Car N is controller or address N; name the driver and car on its card. A card prepared for a number waits greyed until that car shows.</li>
          <li><b>Heats, Swap Seats, teams, Multi-Class and Time Tokens</b> keep a row per car, with the controller (oXigen) or car address (Carrera) that drives it. In a heat race one line above the participants shows every car. A controller (oXigen, Scalextric Pro) that is not in the session, such as the next heat's, cannot drive while it runs.</li>
          <li><b>Auto:</b> 1 drives Car 1, 2 drives Car 2, and so on. A pairing belongs to the car's place, not to the driver: in heats the drivers move, the controllers stay.</li>
          <li><b>oXigen:</b> press <b>Pair</b> on a row, then a button on the controller (or switch it on). A controller another car has is refused: set that car to Auto first.</li>
          <li><b>Carrera:</b> choose the address the car is programmed to on the car's line; 7 is the ghost car, 8 the pace car.</li>
          <li><b>Red:</b> two cars share a controller, or a car has none. <b>Amber:</b> not seen on the track yet.</li>
          <li>The device's page in App Settings, Timing Hardware, and the Home cards <b>Controllers &amp; batteries</b> and <b>Dongle / Control Unit</b> show the battery, link and last-seen of each.</li>
        </ul>`
        },
        {
          id: 'ghost',
          title: 'Ghost & pace car',
          note: 'A car SlotForge drives, and the Carrera pace car',
          body: `<ul>
          <li>Race setup, <b>Car control</b>, <b>Ghost car</b> (Practice, Qualifying, Race, Solo). <b>Beat the Ghost</b>: each lap faster beats it. <b>Pacer</b>: it laps at your lap time. <b>Smart ghost</b>: it follows the drivers' best lap. Never classified; not in heats, endurance or Time Tokens.</li>
          <li><b>oXigen:</b> a linked controller nobody holds, at a speed SlotForge corrects each lap, never above the <b>safe speed</b>.</li>
          <li><b>Carrera ghost car (7):</b> taught on the Control Unit with a trigger of <b>15 steps</b>, its <b>level</b>. Enter it in <b>Ghost car speed now</b>, or <b>Not sure</b>. After <b>3 clean laps</b> the setup, the widget and Race Control name the level to program, and how sure (Rough, Fair, Good). Learned per track. Its speed is its own, so there is no Smart ghost, and you race the laps it really drives (the median of its last 5 clean ones).</li>
          <li><b>How to program it:</b> CODE twice, the lane button, wait for the blinking lights, hold the trigger at the level, the lane button again. <b>I've done it</b> enters the level.</li>
          <li><b>Carrera host throttle</b> (3.38/3.39): SlotForge drives a car of address 1-6; unplug its controller.</li>
          <li><b>Pace car (Carrera, 8):</b> a yellow flag sends it out. It needs a pit lane. PACE CAR pressed on the Control Unit is seen when it crosses the line.</li>
          <li><b>Widgets:</b> <b>Ghost Car</b>, <b>Ghost vs the Field</b>, <b>You vs the Ghost</b>.</li>
        </ul>`
        },
        {
          id: 'contentpacks',
          title: 'Content Packs and plugins',
          note: 'Share collections; manage trusted extensions',
          body: `<ul>
        <li>Open <b>App Settings → Content Packs</b>. Choose a <b>.slotforge-pack</b>, review its author and contents, then install. Packs contain existing layouts, widget compositions, charts, leaderboards, image/audio sets, colour palettes and supported Race System presets. Scripts, CSS, HTML and remote assets are rejected.</li>
        <li><b>Add to my content</b> imports editable copies with their dependencies. Find them in the usual editors. <b>Apply theme</b> changes your Custom palette only when you choose it.</li>
        <li>Disable or remove a pack to stop using its library. Existing copies, edits and applied themes remain. An update refreshes the library only; one previous version is available for rollback.</li>
        <li><b>Create and share</b> exports selected content and dependencies. Personal database links must be removed first. Export installed packs separately when backing them up; database backups contain your copied content, not the library. Pack changes are locked during a race and results review.</li>
        <li><b>Plugins</b> runs separately installed trusted JavaScript with settings, commands, logs and storage. Install a <b>.slotforge-plugin</b>, then explicitly start it. Code has your operating-system access; only start trusted plugins. Stop disables future automatic startup. Updates and rollback stay disabled. See <b>Plugin widgets, pages and tools</b> for display features. See <b>Plugin race rules</b>.</li>
      </ul>`
        },
        {
          id: 'plugindisplays',
          title: 'Plugin widgets, pages and tools',
          note: 'Extend displays with separately installed code',
          body: `<ul>
        <li>Install and start a trusted <b>.slotforge-plugin</b> under <b>App Settings → Plugins</b>. Plugins are separate from the app and from data-only Content Packs.</li>
        <li>In the Layout Editor, open <b>Plugins</b> and add a <b>Plugin car widget</b> or <b>Plugin race widget</b>. Choose the contribution under Content. Its own inputs appear below; ordinary fonts, backgrounds, borders, accents and scaling still apply.</li>
        <li>A plugin lane widget shows one car: set it to the car's slot. Newer plugins (Display API 2) can show any of up to 39 cars, with the car's number, colour, controller and what the timing device saw: deslots, the pit lane and its speed limit. Older plugins (API 1) still show cars 1–8 only.</li>
        <li>Previews use sample data. Main and second race screens use live data, refreshed at most twice a second. Network viewers receive display data only. A missing, disabled or failed plugin shows an explanation; saved layouts and inputs remain.</li>
        <li><b>Customization → Plugin Pages &amp; Tools</b> lists contributed pages and tools. Apply inputs to refresh a page. Run tool is explicit and unavailable during a race or results review. With no race open, pages label their sample data.</li>
        <li>Layout exports include the plugin reference and inputs, not executable code. Share and install the original plugin package separately. Display APIs do not change laps, scoring or race rules.</li>
      </ul>`
        },
        {
          id: 'pluginrules',
          title: 'Plugin race rules',
          note: 'Frozen calculations and competition bonuses',
          body: `<ul>
        <li>Install, configure and start a trusted rule plugin in <b>App Settings → Plugins</b>. Select it in <b>Race Setup → Race systems → Plugin race rules</b>. None keeps the built-in rules. Time Token Sessions do not support these plugins.</li>
        <li>Before racing, SlotForge validates and freezes the plugin's rule plan and settings. It can modify fuel use and tyre wear, add time for valid laps and award competition-point bonuses. Its formulas can read the car and what the timing device saw (deslots, resets, link drops, the pit lane, the car's speed limit). With <b>Car control</b> on, it can also cap a car's top speed: on oXigen the car is slowed. Existing system switches still apply. No plugin process is called at each crossing of the line.</li>
        <li>Raw lap times and records remain unchanged. Rule time is separate; the finalize page shows it. Invalidating or removing a lap removes its rule-time consequence, but does not refund historical fuel or tyre use.</li>
        <li>Bonuses add to heat/class or championship scoring, following eligibility and sprint/team rules. They do not replace the ordinary race winner rules.</li>
        <li>Saved races keep the program, version and fingerprint. Resume requires that exact installed package, then uses the saved plan without running plugin code again. Missing or changed dependencies block resume. Viewing saved results needs no plugin.</li>
      </ul>`
        },
        {
          id: 'transfer',
          title: 'Import, export and backup',
          note: 'Share items and keep a safe copy',
          body: `
        <ul>
          <li>App Settings, <b>Backups and storage</b>, <b>Backups</b>: the last backup and the next one, and <b>Your backups</b>: every backup (automatic, by hand, for safety) with what it holds and <b>Restore…</b>. A restore shows what is lost and first saves what you have now as a backup <b>Before a restore</b>.</li>
          <li><b>Back up now</b> takes a note (Before club night); backups by hand are never removed. Keep the folder on another drive or a USB stick.</li>
          <li><b>Export</b>: find and tick items; <b>Your file</b> lists them with what they use.</li>
          <li><b>Import</b> marks every item <b>New</b> or <b>Already here</b>: <b>Add a copy</b>, <b>Replace mine</b> or <b>Skip</b>. A backup is made first.</li>
          <li>Content Pack and plugin libraries are not in a backup: export packs separately.</li>
        </ul>`
        }
      ]
    ]
  ];

  const folders = () => SECTIONS.reduce<SF.HelpFolder[]>((all, [, list]) => all.concat(list), []);
  let guide;
  // (2.4.0, "Help Desk") what you read lately and the settings that match a search come from the app (HelpDesk, SettingsIndex) when it runs
  const desk = () => (typeof HelpDesk !== 'undefined' ? HelpDesk : null);
  const view = () =>
    (guide ||= (typeof module !== 'undefined' ? require!('./helpview.js') : HelpView).create({
      folders,
      WELCOME,
      tones: SYSTEM_TONE,
      recent: () => (desk() ? desk()!.recent() : []),
      read: (id: string) => desk() && desk()!.read(id),
      settings: (q: string) => (desk() ? desk()!.settings(q) : [])
    }));
  const html = () => view().html();
  const render = (box: HTMLElement, options: unknown) => view().render(box, options);
  return { html, render, folders, SECTIONS, WELCOME, view, tones: SYSTEM_TONE };
})();
if (typeof module !== 'undefined') module.exports = Help;
