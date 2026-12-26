// The live timing page: your layout filled with the running race, plus saving every lap.
// Keys: Space starts / pauses / resumes, Y yellow flag, R red flag, 1-6 cross the line on that lane.
let raceDraw = 0;
let live: any = null; // any: the race screen's live state, a bag of many fields set and read all over this file: { phase, timers, sim, key, laps, stopping, flash, lights, nodes, ... }
const raceActive = () => !!live && ['countdown', 'running', 'paused', 'between', 'review'].includes(live.phase);

// The race screen has its own place on the page (#racehost), so a race can keep running while another tab is shown (app.js: showRace, raceKept).
// Coming back to the Race tab shows the same race again: nothing is built a second time.
const raceHost = () => document.getElementById('racehost') || view;

// ---- (SlotForge Grid, phase 7) the ghost car (impact study §13; virtualrival.ts) ----
// the ghost of the race setup as a rival of the race, on the timing device in use when it is connected (else virtual). Once: a race carried on
// after an interruption has it already
function raceGhostRival(setup: any, r: any): SF.VirtualRivalEntry[] {
  // any: the race setup as the race runs it, and the race being started (state.race), as renderRace has them
  const saved = r.resume?.race?.virtualRivals || r.virtualRivals || r.resume?.eng?.rulesSnapshot?.config?.virtualRivals || [];
  if (saved.some((e: SF.VirtualRivalEntry | null) => e?.profile?.ghost)) return [];
  const id = typeof Hardware !== 'undefined' ? Hardware.timingChosen(state.settings) : 'none',
    dev = typeof Devices !== 'undefined' ? Devices.get(id) : null,
    g = VirtualRival.ghostOptions(setup, dev && dev.connected() ? id : null);
  // (ghost speed level) the Carrera ghost car 7 takes what its laps taught on this track, so every screen can name the level (ghostlevel.ts)
  const learned = g && g.drive === 'cu' && typeof GhostLevel !== 'undefined' ? GhostLevel.entryOf(state.settings, r?.track?.id) : null;
  if (g && learned && learned.levels.length) g.learned = learned.levels;
  return g ? [VirtualRival.ghostEntry(g)] : [];
}
// the people of the race, and the settings of its systems
function raceEntrants({
  allDrivers,
  byTeam,
  cars,
  damageSystems,
  drivers,
  enduOn,
  find,
  fuelRules,
  heats,
  isRival,
  nameOf,
  penSystems,
  r,
  setup,
  teams,
  tokenSession,
  weatherSystems,
  bopSource, // (2.4.0: the Balance of Power profile of the setup, else the club default)
  carMakers = [] // (2026-12: the logos of the car makes of the cars in the race)
}: any) {
  // any: renderRace's locals, passed in by name
  // (2026-12) the car make of a car and its logo (renderer/carmakers.ts: one logo for every car of the make)
  const makeBits = (make: unknown) => {
    const name = String(make ?? '').trim(),
      logo = name && typeof CarMakers !== 'undefined' ? CarMakers.logoOf(name, carMakers) : '';
    return { carMake: name, makeLogo: logo };
  };
  // what the race knows of a car: its name, picture, tyre and how fragile it is (a car of a driver, or the car of a lane in Swap Seats)
  const carBits = (id: string | undefined) => {
    const x: { carId: string | undefined } = { carId: id };
    return {
      carId: x.carId || '',
      carName: nameOf('slotcars', cars, x.carId),
      carPicture: (find(cars, x.carId) || {}).picture || '',
      carScale: (find(cars, x.carId) || {}).scale || '',
      ...makeBits((find(cars, x.carId) || {}).manufacturer), // (2026-12: the Car Make Logo widget)
      tyre: (find(cars, x.carId) || {}).tyreCompound || '', // (the tyre the car races on when it is dry: the weather changes it in the pits)
      arcSpeed: typeof ArcProtocol !== 'undefined' ? ArcProtocol.speedRange(state.settings?.garage?.cars?.[x.carId || '']?.arc) : null, // (Scalextric Pro: Car calibration)
      ...(find(cars, x.carId) &&
      Number.isFinite(Number(find(cars, x.carId).damageFactor)) &&
      String(find(cars, x.carId).damageFactor).trim() !== ''
        ? { damageFactor: Math.max(0, Number(find(cars, x.carId).damageFactor)) }
        : {}), // (a fragile car gets more damage from a hit, see damage.js)
      ...(find(cars, x.carId) &&
      Number.isFinite(Number(find(cars, x.carId).failureFactor)) &&
      String(find(cars, x.carId).failureFactor).trim() !== ''
        ? { failureFactor: Math.max(0, Number(find(cars, x.carId).failureFactor)) }
        : {}) // (a tired old car has more failures, see failures.js)
    };
  };
  // (SlotForge Grid, "On the track") the word before a car's number: an oXigen car without a driver races as "Controller N", a Carrera one as
  // "Address N"
  const addrWord =
    typeof OnTrack !== 'undefined' ? OnTrack.word(typeof Hardware !== 'undefined' ? Hardware.timingChosen(state.settings) : '') : 'Address';
  const people = r.rows.map((x0: SF.RaceEntry) => {
    const x: SF.RaceEntry = byTeam ? { ...x0, driverId: '' } : x0,
      d = find(allDrivers, x.driverId) || {},
      tm = find(teams, x.teamId);
    const mates = (Array.isArray(tm && tm.drivers) ? tm.drivers : []).filter((id: string) => find(drivers, id)),
      asRace = enduOn && !!tm && mates.length >= 2; // (a team of two drivers or more swaps)
    return {
      ...(isRival(x) ? { virtualRival: true } : {}),
      // (SlotForge Grid) the device key of the car: an oXigen controller ID or a Carrera car address, set when the controller is paired
      ...(Number.isInteger(x.address) ? { address: x.address } : {}),
      // (SlotForge Grid, Carrera "On the track") Car N is address N: the row brings its slot
      ...(r.onTrack && Number.isInteger(x.lane) && x.lane >= 0 ? { lane: x.lane } : {}),
      raceClass: x.raceClass || '',
      driverId: x.driverId || '',
      ...(d.arcCurve && d.arcCurve !== 'straight' ? { arcCurve: d.arcCurve } : {}), // (Scalextric Pro: its throttle curve)
      // (oXigen speed effects O8) the driver's level, or the one chosen on the Home grid row for this race (carcontrol.ts 'driver')
      ...(typeof CarControl !== 'undefined' && CarControl.levelEntry(x.level || d.level, state.settings)
        ? { ccLevel: CarControl.levelEntry(x.level || d.level, state.settings) }
        : {}),
      ...carBits(x.carId),
      // (a car without a driver races as its address or controller)
      driverName:
        nameOf('drivers', allDrivers, x.driverId) ||
        (tokenSession ? 'Guest' : Number.isInteger(x.address) ? addrWord + ' ' + x.address : ''),
      nickname: d.nickname || '',
      callsign: d.callsign || '',
      flag: d.flag || '',
      avatar: d.avatar || '',
      ...(tm ? { teamId: tm.id, teamName: titleOf('teams', tm), teamPicture: tm.picture || '' } : {}),
      ...(byTeam || asRace ? { asTeam: true, teamDrivers: mates } : {}),
      ...(asRace
        ? {
            roster: mates.map((id: string) => {
              const m = find(drivers, id);
              return {
                id,
                // (BC6) the level of each driver of the team: the car takes the incoming driver's level at a swap
                ccLevel: typeof CarControl !== 'undefined' ? CarControl.levelEntry(m.level, state.settings) : null,
                name: titleOf('drivers', m),
                nickname: m.nickname || '',
                callsign: m.callsign || '',
                flag: m.flag || '',
                avatar: m.avatar || ''
              };
            })
          }
        : {})
    };
  });
  // (SlotForge Grid) the grid: the cars that race at once (the track's "Cars that race at once", else its lanes), at most what the device can race
  // (Carrera: the device's six driver addresses when the track sets no "Cars that race at once"; the lanes only draw the track)
  const lanes = Math.max(
    1,
    Cars.gridOf(
      r.track,
      typeof Devices !== 'undefined' ? Devices.capOf(state.settings) : 0,
      typeof Devices !== 'undefined' ? Devices.gridOf(state.settings, !!r.onTrack) : 0
    ) || people.length,
    ...people.map((p: { lane?: number }) => (Number.isInteger(p.lane) ? (p.lane as number) + 1 : 0))
  );
  // Swap Seats (2.5.0): a heat race where every lane has its own car and the drivers move from car to car; the people have no car, the lane gives it
  const laneCars =
    heats && SwapSeats.on(setup) && Array.isArray(r.laneCars)
      ? Array.from({ length: lanes }, (_, l) => carBits(r.laneCars[l] || ''))
      : null;
  const engineType = tokenSession
    ? 'practice'
    : heats && setup.ofType === 'shootout'
      ? 'qualifying'
      : heats
        ? setup.heatBy === 'time'
          ? 'timed'
          : 'race'
        : setup.sessionType;
  const fuel0 = RaceEngine.fuelConfig(setup, find(fuelRules, setup.fuelRules), r.track),
    // (Carrera with the Control Unit's fuel, devices.ts facts) the device's fuel runs the race: Grid's Fuel system does not run beside it
    fuelCfg =
      fuel0.on && typeof Devices !== 'undefined' && Devices.factsOf && Devices.factsOf(state.settings).fuel === 'device'
        ? { ...fuel0, on: false }
        : fuel0,
    pitMs = fuelCfg.pitHold; // fuel on/off, tank, use per lap, refuel speed and the resolved pace reference; pit stop hold time
  // Balance of Power: only for a race or a timed race with a Fuel System, when the race setup has it on (the settings are those of Race Setup > Balance of Power)
  // (SlotForge Grid, oXigen speed effects O1) where the device caps a car while it drives, with car control on, it also works through the cars'
  // top speed, with or without fuel
  const hwId = typeof Hardware !== 'undefined' ? Hardware.timingChosen(state.settings) : 'none',
    speedFx = typeof CarControl !== 'undefined' && CarControl.speedFx(setup, hwId),
    bopRaw =
      setup.bop === 'on' && (engineType === 'race' || engineType === 'timed')
        ? Bop.deviceVia(Bop.engineConfig(bopSource || state.settings), bopSource || state.settings, speedFx) // (BC1: then through the top speed by default)
        : null,
    bopCfg = bopRaw && (fuelCfg.on || (speedFx && bopRaw.via !== 'fuel')) ? bopRaw : null;
  const penCfg = PenaltyRules.penaltyOn(RaceEngine.penaltyConfig(find(penSystems, setup.penaltySystem)), hwId); // penalty points and how they turn into time
  const damCfg = tokenSession ? null : Damage.clean(find(damageSystems, setup.damageSystem), r.track.deslotTime); // damage points, the levels and the repair in the pits (a race or a timed race; the deslot time is that of the track)
  // Weather: only for a race or a timed race, with the weather system the setup has. Every engine (every heat) gets the settings with a seed for the random choices: the same one in every heat, unless the system says every heat has new weather
  const wxRec = !tokenSession && (engineType === 'race' || engineType === 'timed') ? find(weatherSystems, setup.weather) : null,
    wxSeed = (r.resume && r.resume.wxSeed) || Heats.newSeed();
  return { bopCfg, damCfg, engineType, fuelCfg, lanes, laneCars, penCfg, people, pitMs, wxRec, wxSeed };
}
// the race before this one is let go; the records to beat are read
function raceLetGoAndBase() {
  if (live) {
    LiveCanvas.dispose(live.nodes);
    if (live.perfStop) live.perfStop();
    if (live.fsView) live.fsView.close();
    if (live.cardsOff) live.cardsOff();
    document.removeEventListener('keydown', live.fsKey);
    live.callRun = -1;
    live.calling = false;
    clearTimeout(live.callTimer);
    Sound.stop();
    if (live.offTmStatus) live.offTmStatus();
    if (live.offDevice) live.offDevice();
    if (live.offCmd) live.offCmd();
    if (live.offResync) live.offResync();
    clearTimeout(live.shareTimer);
    clearInterval(live.timers);
    clearInterval(live.breakTimer);
    (live.sim || []).forEach(clearTimeout);
    if (live.flushTokens) live.flushTokens();
    document.removeEventListener('keydown', live.key);
  }
  // earlier laps on this track, for personal best / track record highlights and the record lap widget
  const base = { personal: new Map(), track: Infinity, trackName: '' };
  return { base };
}
// the live state of the race screen, and the Time Token session
function raceLiveState({ base, lanes, r, tokenSession, tokenSource }: any) {
  // any: renderRace's locals, passed in by name
  live = {
    rvChanges: [], // (2.4.0, SlotForgeRestyle.md "Finalize Review") the changes made in the review of the race (or heat) that is reviewed now
    reruns: {}, // a heat race: the runs of a race that were set aside with Run again, by race index: [{ at, result, changes }]
    rerunAt: -1, // the race that is run again next (while the race waits for it)
    trkCards: [],
    phase: 'ready',
    calling: false,
    callRun: 0,
    callTimer: null,
    timers: null,
    sim: [],
    key: null,
    laps: [],
    stopping: false,
    flash: new Map(),
    lights: 0,
    nodes: [],
    lapBtns: [],
    pitBtns: [],
    callBtns: [],
    callsKey: null, // (null: the strip is drawn the first time)
    alive: true,
    raceRef: r,
    stintBy: new Map(),
    extraBy: new Map(),
    tyreBy: new Map(),
    bestBy: new Map(),
    bestAll: Infinity,
    bestAllName: '',
    priorBy: new Map(),
    priorAll: Infinity,
    priorAllName: '',
    memoBy: new Map(),
    lapsOpen: false,
    lapSig: null,
    rvHtml: ''
  }; // (prior: the bests of the heats that are finished; memoBy: the lap times that count and the metres of every participant in the heats that are done, for a leaderboard that counts over all heats)
  Review.reset();
  // a Time Token Session: the token clocks of the lanes (tokens.js). They run on the race clock, so a pause stops them.
  const tokenSet = Tokens.settingsOf(tokenSource || state.settings); // (2.4.0: the Time Token profile of the setup, else the club default)
  const tokens = tokenSession
    ? Tokens.create({ lanes, warnSeconds: tokenSet.warnSeconds, warnColor: tokenSet.warnColor, outColor: tokenSet.outColor })
    : null;
  live.tokens = tokens;
  live.base = base;
  return { tokenSet, tokens };
}
// the rows saved for the database: laps, stints, drivers
function raceSavedRows({ drivers, enduCfg, nameOf, r }: any) {
  // any: renderRace's locals, passed in by name
  // the lap rows saved for the database: laps removed in the review are left out, invalid and too slow laps are kept but never count for records
  const lapRows = (c: SF.Car, date: string, extra: Record<string, unknown>) =>
    c.laps
      .map((time: number, n: number) => ({ time, n }))
      .filter((x: { time: number; n: number }) => !c.removed.includes(x.n))
      .map((x: { time: number; n: number }) => ({
        driverId: c.en ? Endurance.driverAtLap(c.en, x.n) : c.driverId,
        carId: c.carId,
        ...(c.teamId ? { teamId: c.teamId } : {}),
        trackId: r.track.id,
        ...extra,
        lane: c.lane + 1,
        lapNumber: x.n + 1,
        time: RaceEngine.lapRowMs(x.time),
        date,
        ...((c.pitLaps || []).includes(x.n) ? { pit: true } : {}),
        ...(Number(c.trapLaps?.[x.n]) > 0 ? { trap: c.trapLaps![x.n] } : {}), // (Scalextric Pro: the speed at the line, metres per second)
        ...(IncidentLedger.inPitLane(c, x.n) ? { pitLane: true } : {}),
        ...(IncidentLedger.notClean(c, x.n) ? { notClean: true } : {}),
        ...(IncidentLedger.underFlag(c, x.n) ? { yellow: true } : {}),
        ...(IncidentLedger.offsOfLap(c, x.n) ? { offs: IncidentLedger.offsOfLap(c, x.n) } : {}),
        ...((c.redLaps || []).includes(x.n)
          ? { redFlag: true }
          : c.bad[x.n]
            ? { noTrackRecord: true, noPersonalBest: true, tooSlow: true }
            : {}),
        ...(typeof IncidentLedger !== 'undefined' && IncidentLedger.notClean(c, x.n) ? { noTrackRecord: true, noPersonalBest: true } : {}), // (race systems, DP1: a deslot, a contact, a flag or a pit-lane pass)
        ...(c.invalid.includes(x.n) ? { noTrackRecord: true, noPersonalBest: true, invalid: true } : {})
      }));

  // Endurance Race: who drove what. The stints of a car, as they are saved: [{ driverId, driverName, laps, ms, from, to, by }] (from and to: the race clock in ms), and the drivers with their laps and time.
  const enDist = !!(enduCfg && enduCfg.unit === 'distance');
  const stintsOf = (c: SF.Car): SF.SavedStint[] =>
    c.en
      ? Endurance.stints(c.en, 0, c.laps.length).map(
          (s: { d: string; laps: number; ms: number; ms0: number; ms1: number; by: string; m: number }) => ({
            driverId: s.d,
            driverName:
              nameOf('drivers', drivers, s.d) || (c.roster || []).map((m: SF.RosterDriver) => (m.id === s.d ? m.name : '')).join(''),
            laps: s.laps,
            ms: s.ms,
            from: s.ms0,
            to: s.ms1,
            by: s.by,
            ...(enDist ? { meters: Math.round(s.m * 100) / 100 } : {})
          })
        )
      : []; // (meters: swaps counted in distance say how far the driver drove in the stint)
  const driversOf = (c: SF.Car, mine: { driverId?: string }[]) => {
    // (the laps counted from the lap rows, so a lap that was taken out is not in them)
    const out: any[] = []; // any: a driver's stints added up (meters only when the swaps count distance)
    stintsOf(c).forEach((s: { driverId: string; driverName: string; ms: number; meters?: number }) => {
      let d = out.find((x: { driverId: string }) => x.driverId === s.driverId);
      if (!d) {
        d = { driverId: s.driverId, driverName: s.driverName, laps: 0, ms: 0, ...(enDist ? { meters: 0 } : {}) };
        out.push(d);
      }
      d.ms += s.ms;
      if (enDist) d.meters = Math.round((d.meters + s.meters) * 100) / 100;
    });
    out.forEach(d => {
      d.laps = mine.filter((l: { driverId?: string }) => l.driverId === d.driverId).length;
    });
    return out;
  };
  // 1.57.0: the driver of a team who set the best lap of the team (for the fastest lap bonus of a championship, which goes to the team and to him)
  const bestByOf = (laps: { driverId?: string; invalid?: boolean; time: number }[], best: unknown) => {
    if (!(Number(best) > 0)) return '';
    const ok = laps.filter((l: { driverId?: string; invalid?: boolean; time: number }) => l.driverId && !l.invalid),
      hit =
        ok.find((l: { driverId?: string; invalid?: boolean; time: number }) => l.time === best) ||
        ok.reduce<{ driverId?: string; invalid?: boolean; time: number } | null>(
          (a: { driverId?: string; invalid?: boolean; time: number } | null, l: { driverId?: string; invalid?: boolean; time: number }) =>
            !a || l.time < a.time ? l : a,
          null
        ); // (the best lap so far, or null at first)
    return hit ? hit.driverId : '';
  };
  return { bestByOf, driversOf, enDist, lapRows, stintsOf };
}
// the actions for the tests, the timing hardware in use, the track power and Track Call
function raceHardwareSetup({ actions, annBase, finalize, finalizeTokens, reviewCommand, setup, tokens, ui }: any) {
  // any: renderRace's locals, passed in by name
  live.annBase = annBase; // (for the automated tests)
  live.actions = actions;
  actions.finalize = () => (tokens ? finalizeTokens() : finalize());
  live.reviewCommand = reviewCommand; // (for the automated tests)
  // One timing hardware at a time: the one chosen in App Settings, Timing Hardware. Only it counts laps; the status line names it, red when it is not connected.
  // (SlotForge Grid: the analogue Trackmate, Arduino box and DS Electronics are gone; the oXigen dongle and the Carrera Control Unit come in phase 3)
  const hwUse = Hardware.timingChosen(state.settings);
  const tmWord = () => HomeStats.timing(typeof Devices !== 'undefined' ? Devices.chipContext(state.settings) : { hardware: hwUse });
  const drawTm = () => {
    const e = ui('tmstatus');
    if (e) {
      const st = tmWord();
      e.textContent = st.text;
      if (e.setAttribute) e.setAttribute('title', e.textContent); // (2.4.0: the whole line, when the race bar has to cut it)
      if (e.classList) e.classList.toggle('hwwarn', st.state === 'warn');
      if (e.dataset) e.dataset.state = st.state || ''; // (2.4.0: the status as a pill with a light: on, warn, off)
    }
  };
  drawTm();
  // the status line follows the device as it connects and goes away
  {
    const d = typeof Devices !== 'undefined' ? Devices.get(Hardware.timingChosen(state.settings)) : null;
    live.offTmStatus = d && d.onStatus ? d.onStatus(drawTm) : null;
  }
  // the track power: the race asks for it with the flags and the Track Call rules. (SlotForge Grid: the device in use switches the cars:
  // with the power off they stop)
  const power = (on: boolean) => {
    live.trackPower = on;
    if (live.device && live.device.power) live.device.power(on);
  };
  // Race Settings keeps the Track Call action and flag power separately. Older
  // imports can still carry the combined Trackmate value, so translate it here
  // as well as during database upgrade.
  const trackCallSettings = (s: { trackCallAction?: string; trackCallYellowPower?: string; trackcall?: string }) => {
    if (s.trackCallAction !== undefined)
      return {
        action: s.trackCallAction || 'yellowred',
        yellow: s.trackCallYellowPower === 'off' ? 'off' : 'on'
      };
    const old = String(s.trackcall || 'yellowred'),
      legacy = {
        yellowred: ['yellowred', 'on', 'on'],
        yellowredcut: ['yellowred', 'on', 'off'],
        yellow: ['yellow', 'on', 'on'],
        yellowcut: ['yellow', 'off', 'on'],
        red: ['red', 'on', 'on'],
        redcut: ['red', 'on', 'off'],
        power: ['power', 'on', 'on'],
        none: ['none', 'on', 'on']
      }[old] || ['yellowred', 'on', 'on'];
    return { action: legacy[0], yellow: legacy[1] }; // (the power under Red of an old setup: SlotForge Grid has none, the device stops the cars)
  };
  // (where no controller can make a call, devicefacts.ts 'call', the setup does not show these settings: "Under yellow the cars stop" of another
  // device's setup does not switch the power off here)
  // (nor where the drivers cannot call in this race: Scalextric Pro, "A driver calls by: Not at all", or the double-tap is the push of push-to-pass)
  const noCall = DeviceFacts.of(hwUse).callHow === 'double' && (setup.arcCallWith === 'none' || setup.oxP2p === 'button');
  const trackCall = {
    ...trackCallSettings(setup),
    ...(DeviceFacts.use(hwUse, 'call') ? {} : { yellow: 'on' }),
    ...(noCall ? { action: 'none', yellow: 'on' } : {})
  };
  return { hwUse, power, trackCall };
}
// (Scalextric Pro) what Race Control says while the real pace car goes in
const PACE_IN = 'The pace car goes in at the line, then green. Press Yellow again for green at once.';
// (2.4.0 review) a dialog of the app is open (or has the key): the race keys wait
const dialogOpen: (ev?: any) => boolean = ev => {
  // any: a key event (or none): its target is read as an element when it is one
  if (typeof HTMLDialogElement !== 'function') return false; // (no real page: no dialog)
  const isDlg = (el: unknown) => el instanceof HTMLDialogElement;
  return !!(
    (ev && ev.target && ev.target.closest && isDlg(ev.target.closest('dialog'))) ||
    (typeof document !== 'undefined' && document.querySelector && isDlg(document.querySelector('dialog[open]')))
  );
};
// the buttons and the keys of the race screen
function raceButtonsAndKeys({ actions, crossLane, lanes, layout, togglePit, ui, update, undoHandLap }: any) {
  // any: renderRace's locals, passed in by name
  ui('stopbtn').onclick = (ev: MouseEvent & { currentTarget: HTMLElement }) => {
    if (ev && ev.currentTarget && ev.currentTarget.blur) ev.currentTarget.blur();
    actions.stop();
  };
  ui('sim').onchange = (ev: Event & { target: HTMLElement }) => {
    if (ev.target && ev.target.blur) ev.target.blur();
  };
  ui('back').onclick = () => {
    if (!raceActive()) {
      state.tab = 'home';
      render();
    }
  };
  live.key = (ev: KeyboardEvent & { target: Element }) => {
    if (state.tab !== 'race') return; // (the race goes on while another tab is shown, but the keys are for that tab then: Space and the letters would be typed into its fields)
    if (ev.target && ev.target.matches && ev.target.matches('input,select,textarea')) return;
    if (dialogOpen(ev)) return; // (2.4.0 review: the keys of an open dialog are its own: Space presses its button, it does not pause the race)
    if (ev.key === ' ') {
      ev.preventDefault();
      if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (live.phase === 'ready' || live.phase === 'between' || (live.phase === 'countdown' && live.device?.waitsGo?.())) actions.start();
      else actions.pause();
      return;
    }
    if (ev.repeat || ev.metaKey || ev.altKey) return; // a key that is held down is one press; Alt and Cmd belong to the menu and the system
    const code = String(ev.code || ''),
      digit = /^(?:Digit|Numpad)([1-8])$/.exec(code),
      main = /^Digit([1-8])$/.exec(code);
    if (ev.ctrlKey) {
      // Ctrl + number is a call; the other Ctrl keys (Ctrl+R reload, Ctrl+S ...) are not ours
      if (main) {
        ev.preventDefault();
        const l = Number(main[1]) - 1;
        if (l < lanes) (ev.shiftKey ? undoHandLap : actions.call)(l); // (2.5.2: Ctrl + Shift + number takes back a lap counted by hand)
      }
      return;
    }
    const k = String(ev.key).toLowerCase();
    if (k === 'y') return actions.yellow();
    if (k === 'r') return actions.red();
    if (k === 's') return actions.stop(); // still asks "Stop the race now?"
    if (ev.shiftKey && main) {
      const l = Number(main[1]) - 1;
      if (l < lanes) togglePit(l);
      return;
    }
    // (SlotForge Grid, impact study §11.2) more than 9 cars: type the car number, then Enter. A prompt shows "Car 12_" while typing and goes
    // away after 1.5 s without Enter. Up to 9 cars a number key counts a lap at once, as before.
    if (lanes > 9) {
      const any = /^(?:Digit|Numpad)([0-9])$/.exec(code),
        ch = any ? any[1] : /^[0-9]$/.test(String(ev.key)) ? String(ev.key) : '';
      const show = (text: string) => {
        if (ui('msg')) ui('msg').textContent = text;
      };
      clearTimeout(live.carTypedTimer);
      if (ch) {
        ev.preventDefault();
        live.carTyped = (String(live.carTyped || '') + ch).slice(-2);
        show(`Car ${live.carTyped}_ (Enter counts a lap)`);
        live.carTypedTimer = setTimeout(() => {
          live.carTyped = '';
          show('');
        }, 1500);
        return;
      }
      if ((k === 'enter' || code === 'NumpadEnter') && live.carTyped) {
        ev.preventDefault();
        const n = Number(live.carTyped);
        live.carTyped = '';
        show('');
        if (n >= 1 && n <= lanes) crossLane(n - 1);
        return;
      }
      return;
    }
    // the lane from the key itself when the browser says which one it is (a keyboard whose number row types other characters, as on AZERTY, still works), else from the character
    const lane = digit ? Number(digit[1]) - 1 : Number(ev.key) - 1;
    if (lane >= 0 && lane < lanes) crossLane(lane);
  };
  document.addEventListener('keydown', live.key);
  // The fullscreen widget view: only the widgets of the layout, as large as the window allows (the window itself goes full screen too). F opens and closes it, Esc closes it.
  // It has its own key listener, so it also works when the race is over and the race keys are off. The race keeps going and is run with the keys as before.
  const toggleFull = () => {
    if (live.fsView) {
      live.fsView.close();
      return;
    }
    let was = null as boolean | null;
    const mine = live;
    live.fsView = LiveCanvas.fullView(live.soloLayout ? live.soloLayout() : layout, lanes, {
      onClose: () => {
        live.fsView = null;
        if (api.windowFullscreen && was !== null) api.windowFullscreen(was);
        if (live === mine && mine.alive) update(); // (the race screen's widgets were not painted meanwhile)
      }
    });
    if (api.windowFullscreen)
      Promise.resolve(api.windowFullscreen(true))
        .then(r => {
          was = r && typeof r.was === 'boolean' ? r.was : false;
          if (!live.fsView) api.windowFullscreen!(was);
        })
        .catch(() => {
          was = false;
        });
    update();
  };
  live.fsKey = (ev: KeyboardEvent & { target: Element }) => {
    if (state.tab !== 'race') return;
    if (ev.target && ev.target.matches && ev.target.matches('input,select,textarea')) return;
    if (dialogOpen(ev)) return; // (2.4.0 review)
    if (String(ev.key).toLowerCase() === 'f' && !ev.ctrlKey && !ev.altKey && !ev.metaKey) toggleFull();
  };
  document.addEventListener('keydown', live.fsKey);
  ui('fsbtn').onclick = (ev: MouseEvent & { currentTarget: HTMLElement }) => {
    if (ev && ev.currentTarget && ev.currentTarget.blur) ev.currentTarget.blur();
    toggleFull();
  };
}
// showing the race screen again, and leaving it
function raceShowAndLeave({ syncPerfLine, update }: any) {
  // any: renderRace's locals, passed in by name
  live.shown = () => {
    live.nodes.forEach((n: { last: unknown }) => {
      n.last = null;
    });
    syncPerfLine();
    update();
  }; // the Race tab is shown again: everything is drawn once more (a leaderboard fits its text to the size it has now)
  // leaving the race screen (before the start, or after the end): the keys and the Race Director buttons stop working on the other pages
  live.leave = () => {
    MissingCars.paint(null);
    if (live.rcFitObs) live.rcFitObs.disconnect(); // (2026-12: the S / M race screen fit)
    if (live.awake && api.raceAwake) api.raceAwake(false).catch(() => {}); // (2.5.2: the computer may sleep again)
    live.awake = false;
    LiveCanvas.dispose(live.nodes);
    if (live.fsView) live.fsView.close();
    document.removeEventListener('keydown', live.fsKey);
    if (live.calling) {
      live.callRun = -1;
      live.calling = false;
      clearTimeout(live.callTimer);
      Sound.stop();
    }
    document.removeEventListener('keydown', live.key);
    ['offTmStatus', 'offDevice', 'offCmd', 'offResync'].forEach(k => {
      if (live[k]) {
        live[k]();
        live[k] = null;
      }
    });
    clearTimeout(live.shareTimer);
    live.shareTimer = null;
    if (live.flushTokens) live.flushTokens();
    clearTimeout(live.tkTimer);
    live.tkTimer = null;
  };
}

async function renderRace() {
  const r = state.race;
  if (!r) {
    state.tab = 'home';
    return render();
  }
  if (live && live.alive && live.raceRef === r) {
    if (live.shown) live.shown();
    return;
  } // the same race, still there: show it again
  const draw = ++raceDraw,
    current = () => draw === raceDraw && state.race === r && state.tab === 'race';
  let inputs = null;
  try {
    if (api.raceInputs)
      inputs = await api.raceInputs({
        setup: r.setup,
        rows:
          SwapSeats.on(r.setup) && Array.isArray(r.laneCars)
            ? (r.rows as Partial<SF.RaceEntry>[]).concat(r.laneCars.filter(Boolean).map((carId: string) => ({ carId })))
            : r.rows, // (Swap Seats: the cars of the lanes are read too)
        trackId: r.track.id,
        championship: !!r.champ,
        revision: r.catalogueRevision,
        carRevision: r.carRevision
      });
  } catch (error: unknown) {
    // any: a thrown error (its message is read)
    if (current()) {
      await Dialog.alert('Could not prepare the race: ' + (error as Error).message + ' Reopen Home and try again.');
      state.race = null;
      state.tab = 'home';
      return render();
    }
    return;
  }
  if (!current()) return;
  const entities = [
    'drivers',
    'slotcars',
    'layouts',
    'laps',
    'penaltysystems',
    'fuelrules',
    'weathersystems',
    'rowdesigns',
    'chartdesigns',
    'imagesets',
    'audiosets',
    'teams',
    'damagesystems'
  ];
  const [
    allDrivers,
    cars,
    layouts,
    allLaps,
    penSystems,
    fuelRules,
    weatherSystems,
    rowDesigns,
    chartDesigns,
    imageSets,
    audioSets,
    teams,
    damageSystems
  ] = inputs ? entities.map(e => inputs.collections[e]) : await Promise.all(entities.map(e => api.list(e as SF.Entity)));
  const drivers = allDrivers.filter((d: SF.Driver) => d.driverType !== 'virtual');
  const optional = async (e: any) => {
    // any: an entity name, passed to api.list (the list of names is plain text)
    if (inputs) return inputs.collections[e];
    try {
      return (await api.list(e)) || [];
    } catch {
      return [];
    }
  };
  const carMakers = inputs ? inputs.collections.carmakers || [] : await optional('carmakers'); // (2026-12: the logos of the car makes)
  const [twSystems, scSystems, psSystems, bopProfiles, tokenProfiles] = await Promise.all(
    ['tyrewearsystems', 'safetycarsystems', 'pushsavesystems', 'bopsystems', 'tokensystems'].map(optional)
  ); // (2.4.0: the Balance of Power and Time Token profiles)
  if (!current()) return;
  const find = (list: any, id: unknown) => list.find((x: SF.RecordBase) => x.id === id); // any: a list of records of any kind
  const speed = state.speed || 1; // only changed by automated tests
  // (2.5.2: a Solo session is a Free practice with solo: true; audit 2026-11: a Time Token Session, like Solo, uses no race system left from another kind)
  // (2.7.1) a Qualy Shootout is raced as heats: every round a heat for every group of drivers (heats/shootout.ts)
  const setup = (s0 => (s0 && s0.sessionType === 'tokens' ? Solo.withoutSystems(s0) : s0))(
      Solo.effective(Shootout.effective(Endurance.effective(r.setup)))
    ),
    solo = !!setup.solo,
    heats = setup.sessionType === 'heats',
    shootout = heats && setup.ofType === 'shootout' ? (setup.shootout as { minutes: number[] }) : null,
    tokenSession = setup.sessionType === 'tokens'; // (a Time Token Session: lanes are switched on with paid time, see tokens.js)
  const storageRunId =
    r.resume?.race?.storageRunId ||
    (tokenSession ? state.settings.tokenSessions?.[setup.id]?.storageRunId : null) ||
    globalThis.crypto?.randomUUID?.() ||
    'race-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  let rulePlan: any = null; // any: the rule plugin's plan (wire data from api.pluginRulePrepare)
  const savedRule = r.resume?.race?.rulePlugin || r.resume?.eng?.rulesSnapshot?.config?.rulePlugin || r.rulePlan;
  if (setup.rulePlugin || savedRule) {
    try {
      if (tokenSession) throw Error('Rule plugins are not supported in Time Token Sessions.');
      if (r.resume && !savedRule) throw Error('This recovery has no frozen plugin rule plan. It cannot start with new rules.');
      if (!api.pluginRulePrepare) throw Error('The plugin rule API is unavailable.');
      rulePlan = await api.pluginRulePrepare(savedRule?.id || setup.rulePlugin, savedRule || null);
      r.rulePlan = rulePlan;
    } catch (x: unknown) {
      // any: a thrown error (its message is read)
      await Dialog.alert('Cannot prepare plugin race rules: ' + (x as Error).message);
      state.race = null;
      state.tab = 'home';
      return render();
    }
  }
  if (!current()) return;
  const nameOf = (entity: string, list: SF.RecordBase[], id: unknown) => {
    const it = find(list, id);
    return it ? titleOf(entity, it) : '';
  };
  const personOf = (driverId: unknown) => {
    const d = find(drivers, driverId);
    return {
      driverId: d ? d.id : '',
      driverName: d ? titleOf('drivers', d) : 'Guest',
      nickname: d ? d.nickname || '' : '',
      callsign: d ? d.callsign || '' : '',
      flag: d ? d.flag || '' : '',
      avatar: d ? d.avatar || '' : ''
    };
  };
  const byTeam = heats && r.byTeam === true; // (1.8.0: the participants are teams; the driver of a team is chosen for every heat, see assignDrivers)
  const enduOn = !!setup.endurance; // (1.9.0: an Endurance Race: a team has a roster of the drivers who swap in the pits)
  // A virtual driver occupies a grid slot, but never enters the physical car array.
  // Keep the full frozen selection on the race so later heats can bind their own lanes.
  const rivalEntries = (
    tokenSession ? [] : r.resume?.race?.virtualRivals || r.virtualRivals || r.resume?.eng?.rulesSnapshot?.config?.virtualRivals || []
  ).concat(raceGhostRival(setup, r));
  const virtualIds = new Set(rivalEntries.filter((e: SF.RivalEntry) => e.grid).map((e: SF.RivalEntry) => e.driverId));
  const isRival = (row: Partial<SF.RaceEntry>) => virtualIds.has(row.driverId) || VirtualRival.isDriver(row, allDrivers);
  const virtualRows = r.rows.filter(isRival);
  if (virtualRows.length) {
    const invalid = virtualRows.some(
      (row: Partial<SF.RaceEntry>) =>
        !rivalEntries.some(
          (e: SF.RivalEntry) => e.grid && e.driverId === row.driverId && e.profile && !VirtualRival.issues(e.profile, r.track.id).length
        )
    );
    if (tokenSession || byTeam || enduOn || invalid || r.rows.every(isRival)) {
      await Dialog.alert(
        'Choose at least one human driver and a valid Rival Setup for each virtual driver. Virtual grid entries require an individual race without team swaps.'
      );
      state.race = null;
      state.tab = 'home';
      return render();
    }
  }
  const { bopCfg, damCfg, engineType, fuelCfg, lanes, laneCars, penCfg, people, pitMs, wxRec, wxSeed } = raceEntrants({
    bopSource: (setup.bopSystem && find(bopProfiles || [], setup.bopSystem)) || null,
    allDrivers,
    byTeam,
    cars,
    damageSystems,
    drivers,
    enduOn,
    find,
    fuelRules,
    heats,
    isRival,
    nameOf,
    penSystems,
    r,
    setup,
    teams,
    tokenSession,
    weatherSystems,
    carMakers
  }); // (a race that is carried on after an interruption has the weather it had)
  const carRows = laneCars
    ? (r.rows as Pick<SF.RaceEntry, 'driverId' | 'carId'>[]).concat(
        r.laneCars!.filter(Boolean).map((carId: string) => ({ driverId: '', carId }))
      )
    : r.rows; // (the rows with a car: in Swap Seats the lanes have the cars; !: laneCars is made only when it is an array)
  const seated = (list: SF.RaceEntry[]) =>
    laneCars ? list.map((e: SF.RaceEntry) => ({ ...e, ...(laneCars[e.lane] || {}), seat: true })) : list; // (Swap Seats: the driver of a heat gets the car of the lane)
  // wxLast: the seed of the race that was made last (kept in the snapshot of an interrupted race); wxForce: the seed of the race that was interrupted, so the weather goes on as it was planned (1.24.0)
  let wxLast = 0,
    wxForce =
      r.resume && r.resume.wxHeat !== undefined && r.resume.wxHeat !== null && Number.isFinite(Number(r.resume.wxHeat))
        ? Number(r.resume.wxHeat)
        : null;
  const wxFor = () => {
    if (!wxRec) return null;
    const seed = Wx.clean(wxRec, 0).same ? wxSeed : wxForce !== null ? wxForce : Heats.newSeed();
    wxForce = null;
    wxLast = seed;
    return Wx.clean(wxRec, seed);
  };
  // a final has its own length (0 is the same as a heat). lenNow: the length of the race that is racing, or is next while the race waits between two races
  const finalLen = () => ({
    laps: Number(setup.finalLaps) > 0 ? Number(setup.finalLaps) : setup.laps,
    duration: Number(setup.finalDuration) > 0 ? Number(setup.finalDuration) : setup.duration,
    distance: Number(setup.finalDistance) > 0 ? Number(setup.finalDistance) : setup.distance
  });
  // (2.7.1) a Qualy Shootout: every round its own minutes
  const shootGroups = shootout ? Shootout.groupsOf(people.length, lanes) : 1,
    roundNow = () => (shootout && heat ? Shootout.roundOf(heat.idx, shootGroups) : 0);
  const lenNow = () =>
    heat && heat.isFinal()
      ? finalLen()
      : shootout
        ? { laps: 0, duration: shootout.minutes[Math.min(shootout.minutes.length - 1, roundNow())], distance: 0 }
        : { laps: setup.laps, duration: setup.duration, distance: setup.distance };
  const setupNow = () =>
    heat && heat.isFinal() ? { ...setup, ...finalLen() } : shootout ? { ...setup, duration: lenNow().duration } : setup;
  // 1.35.1: swaps counted in distance need the length of every lane (metres) and the unit to say it in (App Settings: metres or feet)
  const laneLens = Array.from({ length: lanes }, (_, l) => Number(Speed.laneLength(r.track || {}, l)) || 0);
  // Freeze Paddock configurations before starting; reconnecting never replaces a raced capture.
  let paddockJournal =
    r.resume?.race?.paddockJournal || (tokenSession ? state.settings.tokenSessions?.[setup.id]?.paddockJournal : null) || null;
  if (
    !r.resume &&
    !paddockJournal &&
    api.paddockPrepare &&
    cars.some(
      (c: SF.Slotcar) => (c.sharedLibrary || (!tokenSession && c.paddock)) && carRows.some((x: Partial<SF.RaceEntry>) => x.carId === c.id)
    )
  ) {
    try {
      paddockJournal = await api.paddockPrepare([
        ...new Set(carRows.filter((x: Partial<SF.RaceEntry>) => !isRival(x)).map((x: Partial<SF.RaceEntry>) => x.carId))
      ]); // (each car once)
      if (paddockJournal.timingSettings)
        for (const [id, binding] of Object.entries<any>(paddockJournal.timingSettings)) {
          // any: wire data (Paddock's timing settings)
          const car = cars.find((c: SF.Slotcar) => c.id === id),
            loaded: any = car?.sharedLibrary?.settingsBinding; // any: wire data (the shared library's settings binding)
          if (
            !loaded ||
            loaded.bindingToken !== binding.bindingToken ||
            loaded.mergeRevision !== binding.mergeRevision ||
            car.sharedLibrary.revision !== paddockJournal.captures[id]?.configuration.carRevision
          )
            throw Error('Car settings changed. Reload the race selection before starting.');
        }
      if (r.multiclass?.assignment === 'roster') {
        const issues = MultiClass.entryIssues(
          r.multiclass,
          r.rows.filter((x: Partial<SF.RaceEntry>) => !isRival(x)),
          { cars, drivers, teams }
        );
        if (issues.length) throw Error(issues.join(' '));
      }
    } catch (e: unknown) {
      // any: a thrown error (its message is read)
      await Dialog.alert('Cannot prepare Paddock cars: ' + (e as Error).message);
      state.race = null;
      state.tab = 'home';
      return render();
    }
  }
  if (!current()) return;
  if (paddockJournal) paddockJournal.lanes = laneLens;
  const paddockEpoch = Date.now() - performance.now();
  // Tyre Wear (1.40.0): the system of the setup, with the lane lengths (for a system that counts the wear per distance) and the distance unit of the app; never in a Time Token Session. The engine decides by the kind of session if it is used (practice and qualifying: when the system says so)
  const savedCalculations = r.resume?.eng?.rulesSnapshot?.version === 1 ? r.resume.eng.rulesSnapshot.config : null;
  const calculationRules = savedCalculations
    ? savedCalculations.calculations || PushSave.calculationSettings()
    : PushSave.calculationSettings(state.settings);
  const twCfg = savedCalculations
    ? savedCalculations.tyrewear || null
    : tokenSession
      ? null
      : TyreWear.clean(find(twSystems, setup.tyreWear), { laneLen: laneLens, disp: Speed.distUnitOf(state.settings) });
  // Safety Car (1.53.0): the system of the setup (never in a Time Token Session); its lap target and points replace the Yellow flag fields of the setup
  const scCfg = tokenSession ? null : SafetyCar.clean(find(scSystems, setup.safetyCar));
  // Push and Save (1.54.0): the system of the setup (never in a Time Token Session) and the best lap of every driver on this track (the records), the reference lap of the pace; a lap that was removed from the records does not count
  // The system owns its wear curve; App Settings owns the safe choice of pace
  // calculation. Store both in the race config so a running race is reproducible.
  const psBase = tokenSession ? null : PushSave.clean(find(psSystems, setup.pushSave));
  const psCfg = savedCalculations
    ? savedCalculations.pushsave || null
    : psBase
      ? {
          ...psBase,
          ...PushSave.policyFromSettings(state.settings),
          trackTarget: Math.max(0, Number(r.track && r.track.targetLap) * 1000 || 0)
        }
      : null;
  const psRecs = new Map();
  if (psCfg && inputs) for (const [id, time] of inputs.records.pace) psRecs.set(id, time / speed);
  if (psCfg && !inputs)
    allLaps
      .filter((l: SF.Lap) => l.trackId === r.track.id && !l.token && !l.noPersonalBest && l.driverId && l.time > 0)
      .forEach((l: SF.Lap) => psRecs.set(l.driverId, Math.min(psRecs.get(l.driverId) ?? Infinity, l.time / speed)));
  const psEntries = (entries: SF.RaceEntry[]) =>
    psCfg ? entries.map((e: Partial<SF.RaceEntry>) => ({ ...e, psRec: psRecs.get(e.driverId) || 0 })) : entries;
  const enduCfg =
    setup.endurance && setup.endurance.unit === 'distance'
      ? { ...setup.endurance, disp: Speed.distUnitOf(state.settings) }
      : setup.endurance || null;
  let resourceState = tokenSession ? null : r.resume?.race?.resources || r.resources || null;
  if (!tokenSession && setup.resourceSystem && !resourceState) {
    try {
      resourceState = await api.resourceBegin(setup.resourceSystem, {
        runId: crypto.randomUUID(),
        champId: r.champ?.id || '',
        eventName: setup.name,
        champName: r.champ?.name || ''
      });
      r.resources = resourceState;
    } catch (x: unknown) {
      // any: a thrown error (its message is read)
      await Dialog.alert('Cannot prepare resources: ' + (x as Error).message);
      state.race = null;
      state.tab = 'home';
      return render();
    }
  }
  const mc = tokenSession ? null : r.resume?.race?.multiclass || r.multiclass || null;
  if (mc) {
    const errors = [
      ...MultiClass.validate(
        mc,
        r.rows.filter((row: Partial<SF.RaceEntry>) => !isRival(row)),
        setup
      ),
      ...(!r.resume
        ? MultiClass.entryIssues(
            mc,
            r.rows.filter((row: Partial<SF.RaceEntry>) => !isRival(row)),
            { cars, drivers, teams }
          )
        : [])
    ];
    if (errors.length) {
      await Dialog.alert(errors.join(' '));
      state.race = null;
      state.tab = 'home';
      return render();
    }
  }
  // (SlotForge Grid) a device counts the laps of this race (devices.ts: the timing hardware in use can race)
  const timingDevice =
      typeof Devices !== 'undefined' && typeof Hardware !== 'undefined' ? Devices.get(Hardware.timingChosen(state.settings)) : null,
    raceDevice = timingDevice ? timingDevice.id : 'none', // (the words of the flags and the calls on Race Control and the Race Director page)
    deviceLaps = !!timingDevice?.bind,
    // what the device can do for this race, with the setup's switches (devicefacts.ts)
    devFacts = DeviceFacts.of(raceDevice, setup),
    deviceDeslots = deviceLaps && devFacts.deslots;
  const mkRaw = (entries: SF.RaceEntry[]) =>
    RaceEngine.createRace({
      ...(paddockJournal ? { paddockClock: (t: number) => paddockEpoch + t } : {}),
      ...(rulePlan ? { rulePlugin: rulePlan } : {}),
      // (a rule plugin's speedLimit variable, ruleplugin.ts device: only where the car really gets that speed)
      ...(rulePlan && typeof CarControl !== 'undefined' && devFacts.topSpeed === 'live' ? { carControl: CarControl.options(setup) } : {}),
      calculations: calculationRules,
      resources: resourceState,
      resourceHeat: heat?.idx || 0,
      classPoints: heats ? pointList : [],
      classFastestBonus: heats ? Number(setup.fastestBonus) || 0 : 0,
      multiclass: mc,
      virtualRivals: rivalEntries,
      ...(typeof RaceSystems !== 'undefined' ? RaceSystems.raceConfig(setup) : {}),
      // (Service Stop holds a car that stands in the pits: none can on a pit lane around the powerbase or without one, devices.ts facts)
      ...(typeof PitHold !== 'undefined' && (devFacts.pit !== 'none' || !deviceLaps) ? PitHold.raceConfig(setup) : {}),
      devicePit: deviceLaps ? devFacts.pit : 'lane', // (engine.ts noPits)
      redFlagSeconds: Number(setup.redFlagSeconds) || 0,
      device: raceDevice, // (SlotForge Grid: what the flags do on this device, and what it can do: devicefacts.ts)
      redStops: devFacts.redStops, // (for the Race Director's page on another screen, which does not know the firmware)
      // (oXigen speed effects) BoP, weather and tyres as a top-speed cap without fuel (O1); the fuel of a lap from its mean trigger (O10)
      speedFx: typeof CarControl !== 'undefined' && CarControl.speedFx(setup, raceDevice),
      fuelThrottle: DeviceFacts.use(devFacts, 'fuelTrigger') && setup.fuelThrottle !== 'off', // (race systems rework FF1: on by default)
      grip: typeof FuelDrive !== 'undefined' ? FuelDrive.raceConfig(setup, raceDevice) : null, // (FF1 fuel as the car drives, FF3 the held refuelling)
      penalty: penCfg,
      // (race systems DP5–DP11) the penalty rules that read the ledger and the device (penaltyrules.ts)
      pr:
        typeof PenaltyRules !== 'undefined' && !tokenSession
          ? PenaltyRules.options({ penalty: find(penSystems, setup.penaltySystem) || null, setup, device: raceDevice })
          : null,
      damage: damCfg,
      type: engineType,
      laps: lenNow().laps,
      duration: lenNow().duration,
      practiceBy: setup.sessionType === 'practice' && setup.practiceBy === 'time' ? 'time' : 'none', // (a Solo and a Time Token Session have no end of their own)
      distance: engineType === 'race' ? Distance.config(setupNow(), r.track, lanes) : null,
      compare: engineType === 'timed' ? Distance.compare(setup, r.track, lanes) : null,
      sectors: Distance.sectors(r.track),
      endRule: setup.endRule,
      joinPolicy: setup.cuJoin, // (SlotForge Grid, Carrera 3A: a car that joins during a race, engine.ts R.join)
      // (SlotForge Grid) the track's minimum lap time: the race drops a shorter lap itself, unless the device does (Scalextric Pro: then only the
      // engine's sanity floor, 800 ms). oXigen controllers on 4.15+ hold it too (command 7); a dropped device lap is logged
      tyreChanges: twCfg && twCfg.mand ? 0 : RaceExtras.changesOf(setup), // (raceextras.ts: ticked by the Race Director; a Tyre Wear System with mandatory stops counts its own)
      deviceDeslots, // (oXigen says when a car leaves the slot: those are the deslots, not slow laps)
      deslotMs: Math.round(Math.max(0, Number(r.track.deslotTime) || 0) * 1000), // (race systems: without that, a lap slower than the track's deslot time is an estimated deslot in the incident ledger)
      minLap:
        (deviceLaps && devFacts.minLap ? RaceEngine.MIN_LAP : Math.max(RaceEngine.MIN_LAP, (Number(r.track.minLap) || 0) * 1000)) / speed,
      deviceLaps,
      maxLap: ((Number(r.track.maxLap) || 0) * 1000) / speed,
      fuel: fuelCfg,
      bop: bopCfg,
      yellow: { target: 0, points: 0 },
      weather: wxFor(),
      tyrewear: twCfg,
      safetycar: SafetyCar.onDevice(scCfg, raceDevice, setup), // (a speed that is only programmed, Carrera: the PACE CAR key when the speed is not reprogrammed during a race)
      // (FS3) the Safety Car that comes by itself (Start and flags); (BC3) rookie protection; (Service Stop) the device reports a standstill
      scAuto: typeof SafetyCar.autoConfig === 'function' ? SafetyCar.autoConfig(setup, scCfg) : null,
      rookie: typeof Rookie !== 'undefined' && !tokenSession ? Rookie.config(setup) : null,
      deviceStand: deviceLaps && devFacts.pitStand !== 'none', // (a lap through the pit lane: no standstill is ever seen)
      pushsave: psCfg,
      skipFirst: tokenSession || setup.firstLap === 'skip',
      firstLapPartial: true, // (the first lap of "the first crossing counts as a lap" is no best lap or record)
      endurance: enduCfg,
      laneLengths: setup.endurance && setup.endurance.unit === 'distance' ? laneLens : null,
      rnd: state.rand || Math.random,
      entries: psEntries(typeof Pairing !== 'undefined' ? Pairing.withAddresses(entries, state.settings) : entries) // (SlotForge Grid: every car gets the address paired with its slot)
    });
  const mk = (entries: SF.RaceEntry[]) =>
    paddockJournal && !tokenSession
      ? PaddockRace.attach(
          mkRaw(entries),
          paddockJournal,
          String((heat?.idx || 0) + 1),
          () => paddockEpoch + performance.now(),
          (t: number) => paddockEpoch + t
        )
      : mkRaw(entries);
  const pointList = String(setup.points || '')
    .split(',')
    .filter(t => t.trim() !== '')
    .map(Number)
    .filter(n => !isNaN(n)); // '10, 8, 6' -> [10, 8, 6]; blank pieces are skipped (Number('') would make them 0)

  // 1.68.0: a race of a championship that gives points: what the earlier rounds left behind, and where everybody stands, for a leaderboard that counts over the rounds ("Count over: All heats and rounds so far")
  let season = null;
  if (r.champ && !tokenSession) {
    try {
      if (api.raceSeason)
        season = await api.raceSeason({
          tag: r.champ,
          people: people.map((p: { driverId?: string; teamId?: string; asTeam?: boolean; virtualRival?: boolean }) => ({
            driverId: p.driverId || '',
            teamId: p.teamId || '',
            asTeam: !!p.asTeam,
            virtualRival: !!p.virtualRival
          }))
        });
      else {
        const [champs, sessions, tracks] = await Promise.all(['championships', 'sessions', 'tracks'].map(e => api.list(e as SF.Entity))),
          own = Season.of(
            champs.find((x: SF.RecordBase) => x.id === r.champ!.id), // (!: checked above, and the race never clears it)
            r.champ
          );
        if (own) season = { ...own, sessions, past: Season.past(own.c, sessions, allLaps, own.tag, people, tracks) };
      }
    } catch (error: unknown) {
      // any: a thrown error (its message is read)
      if (current()) {
        await Dialog.alert('Could not load championship standings: ' + (error as Error).message + ' Reopen Home and try again.');
        state.race = null;
        state.tab = 'home';
        return render();
      }
      return;
    }
  }

  if (!current()) return;
  let heat: any = null, // any: the engine's heat race (engine/heats.ts createHeatRace builds it untyped)
    eng: SF.RaceScreenEngine;
  // Teams as participants (1.8.0): the driver of a team in a heat comes from the roster of the team (Heats.driversForHeat). The drivers who have driven are remembered per participant.
  const teamHist = people.map(() => []),
    teamChosen = {};
  let teamNote = '';
  const setDriver = (p: number, id: unknown) => {
    const d = find(drivers, id) || {};
    Object.assign(people[p], {
      driverId: d.id || '',
      driverName: d.id ? titleOf('drivers', d) : '',
      nickname: d.nickname || '',
      callsign: d.callsign || '',
      flag: d.flag || '',
      avatar: d.avatar || ''
    });
  };
  const nextParticipants = () => {
    if (!heat || !heat.hasNext()) return [];
    if (heat.isFinal()) {
      const f = heat.finalNow();
      return f ? f.drivers : [];
    }
    return (heat.schedule[heat.idx] || []).map((e: SF.HeatPlace) => e.p);
  };
  const assignDrivers = () => {
    teamNote = '';
    if (!byTeam || !heat.hasNext()) return;
    const ps = nextParticipants(),
      rosters = {};
    ps.forEach((p: number) => {
      (rosters as Record<number, string[]>)[p] = people[p].teamDrivers;
    });
    const res = Heats.driversForHeat({
      rosters,
      heat: ps,
      rule: setup.teamDriver,
      history: teamHist,
      chosen: teamChosen,
      rnd: state.rand || Math.random
    });
    ps.forEach((p: number) => setDriver(p, (res.picks as Record<number, string | undefined>)[p]));
    const nm = (list: number[]) => Heats.andList(list.map((p: number) => people[p].teamName || 'Team ' + (p + 1)));
    teamNote = [
      res.empty.length ? `${nm(res.empty)} ${res.empty.length === 1 ? 'has' : 'have'} no drivers.` : '',
      res.clash.length
        ? `${nm(res.clash)} ${res.clash.length === 1 ? 'has' : 'have'} no driver who is free: ${res.clash.length === 1 ? 'its' : 'their'} first driver drives anyway, although that driver is also driving for another team in this heat.`
        : ''
    ]
      .filter(Boolean)
      .join(' ');
  };
  if (heats) {
    const schedule = shootout
      ? Shootout.plan(people.length, lanes, shootout.minutes) // (2.7.1: the rounds, every round a heat for every group)
      : Heats.fits(r.schedule, people.length, lanes)
        ? r.schedule
        : Heats.plan({ count: people.length, lanes, setup, seed: Heats.newSeed() }); // (the plan from the Home tab, when there is one that fits)
    if (virtualRows.length && schedule.some((h: { p: number }[]) => !h.some((e: { p: number }) => !people[e.p]?.virtualRival))) {
      await Dialog.alert('Each heat needs at least one human driver. Adjust the heat plan on Home.');
      state.race = null;
      state.tab = 'home';
      return render();
    }
    heat = RaceEngine.createHeatRace({
      multiclass: mc,
      participants: people,
      schedule,
      lanes,
      resultBy: setup.resultBy,
      swapSeats: !!laneCars, // (else everyone keeps their controller in a final too)
      byBest: !!shootout, // (2.7.1: a Qualy Shootout counts the fastest lap of every driver)
      ...(shootout ? { rounds: { groups: Shootout.groupsOf(people.length, lanes) } } : {}),
      points: setup.resultBy === 'points' ? pointList : [],
      ...RaceEngine.scoringOf(setup),
      ...RaceEngine.finalsOf(setup)
    });
    assignDrivers();
    eng = mk(seated(heat.entries()));
  } else if (tokenSession)
    eng = mk(
      Array.from({ length: lanes }, (_, i) => ({
        lane: i,
        ...(people[i] || {
          driverId: '',
          carId: '',
          driverName: 'Guest',
          carName: '',
          carPicture: '',
          carScale: '',
          carMake: '',
          makeLogo: '',
          nickname: '',
          callsign: '',
          flag: '',
          avatar: ''
        })
      }))
    ); // every lane of the track can be sold, with or without a driver
  else eng = mk(people.map((p: any, i: any) => ({ lane: i, ...(season ? { participant: i } : {}), ...p }))); // any: a participant (raceEntrants' people); any: its number. (a race of a championship: the car knows who it is, as in a heat race, for a leaderboard that counts over the rounds)

  // ---- (SlotForge Grid) the one resolver from what the screen or a device names to the car (impact study §2) ----
  // slotIndex: a slot (the entry's lane field: on a digital track the slot, not a physical lane) → the index of its car in the engine, or -1.
  // addressIndex: a device key (an oXigen controller ID, a Carrera car address) → the index of the car paired with it, or -1.
  const slotIndex = (slot: number) => eng.cars.findIndex((c: SF.Car) => c.lane === slot);
  const addressIndex = (address: number) => eng.cars.findIndex((c: SF.Car) => c.address === address);
  const { base } = raceLetGoAndBase();
  // laps removed from the records (but kept in their session) do not count here
  if (inputs) {
    base.personal = new Map(inputs.records.personal);
    base.track = inputs.records.track;
    base.trackName =
      base.track < Infinity ? nameOf('drivers', drivers, inputs.records.driverId) || (inputs.records.driverId ? '(deleted)' : 'Guest') : '';
  } else
    allLaps
      .filter((l: SF.Lap) => l.trackId === r.track.id && !!l.token === tokenSession)
      .forEach((l: SF.Lap) => {
        // (Racing Records and Token Records are separate pools)
        if (!l.noTrackRecord && l.time < base.track) {
          base.trackName = nameOf('drivers', drivers, l.driverId) || (l.driverId ? '(deleted)' : 'Guest');
          base.track = l.time;
        } // (a Guest, who has no driver in the database, can hold the track record of the Token Records)
        if (!l.noPersonalBest && l.driverId) base.personal.set(l.driverId, Math.min(base.personal.get(l.driverId) ?? Infinity, l.time)); // (a Guest has no personal best)
      });
  const { tokenSet, tokens } = raceLiveState({
    base,
    lanes,
    r,
    tokenSession,
    tokenSource: (setup.tokenSystem && find(tokenProfiles || [], setup.tokenSystem)) || null
  }); // (for the automated tests, and the lane controls)
  if (tokens)
    eng.cars.forEach((c: SF.Car) =>
      tokens.assign(c.lane, {
        driverId: c.driverId || '',
        driverName: c.driverName || 'Guest',
        carId: c.carId || '',
        carName: c.carName || ''
      })
    );
  // (no layout of its own: the built-in one for the cars of the race, the same count the race screen draws its cars with; Carrera 6+2 with a Carrera)
  // (Carrera "On the track") the built-in Carrera layout has a row for each car of the race only, in slot order: an address without a car
  // leaves no empty row; a car that hops in gets its row (joinCar: carreraRows). (oXigen "On the track") the same: Digital 8 with a row for
  // each car of the race, or a leaderboard from 9 cars; a car that joins gets its row
  const ownLayout = !!find(layouts, setup.layout),
    hwNow = typeof Hardware !== 'undefined' ? Hardware.timingChosen(state.settings) : '',
    carreraRows =
      !ownLayout && !tokenSession && !heats && DeviceFacts.isDevice(hwNow) && (!DeviceFacts.of(hwNow).controllersOn || !!r.onTrack);
  // (raceextras.ts) fuel, tyre changes and off-tracks come on the built-in race screen by themselves
  const cuFuelOn = deviceLaps && devFacts.fuel === 'device' && !!((CarreraUi.link?.status?.mode ?? 0) & 3),
    rxNeed = Number(eng.cfg.tyreChanges) || 0,
    rxKinds = tokenSession
      ? []
      : RaceExtras.wanted(setup, {
          fuel: !!eng.fuel?.on || cuFuelOn,
          mand: !!eng.mandOf?.(0)?.need,
          offs: deviceDeslots,
          changes: rxNeed
        });
  let layout =
    find(layouts, setup.layout) ||
    (tokenSession
      ? Widgets.tokenLayout(lanes)
      : Widgets.defaultLayout(lanes, hwNow, carreraRows ? eng.cars.map((c: SF.Car) => c.lane) : null, rxKinds));

  const brk = heats ? Heats.breakOf(setup) : { seconds: 0, auto: false }; // the break between two heats
  const finalsOn = heats && heat.total > heat.count,
    fmode = heats ? RaceEngine.finalsOf(setup) : null,
    byPts = setup.resultBy === 'points' && mc?.pointsMode !== 'class';
  const finalsSaid = !finalsOn ? '' : Heats.finalsSaid(fmode);
  const scoreNote = heats ? [Heats.scoringText(heat.scoring, byPts), finalsSaid].filter(Boolean).join(' ') : ''; // how the overall result is counted, when it is not the standard
  const scoreCol =
    heats &&
    (heat.scoring.countBy !== 'total' ||
      heat.scoring.dropWorst ||
      heat.scoring.byTime ||
      (heat.scoring.lapsFirst && !byPts) ||
      (finalsOn && fmode.finalMode === 'added')); // a column with the result that counts (average, best heats, worst heat dropped, a final that is added)
  const dUnit = Speed.distUnitOf(state.settings); // (the unit of a distance on the screen: metres or feet)
  const finalsNote = !finalsOn
    ? ''
    : `, then ${heat.total - heat.count === 2 ? 'finals B and A' : 'a final A'}${setup.heatBy === 'time' ? (Number(setup.finalDuration) > 0 ? ` of ${setup.finalDuration} minutes` : '') : setup.heatBy === 'distance' ? (Number(setup.finalDistance) > 0 ? ` of ${Distance.text(Number(setup.finalDistance), dUnit)}` : '') : Number(setup.finalLaps) > 0 ? ` of ${setup.finalLaps} laps` : ''}`;
  const byDist = Distance.compareOn(setup) ? ', compared by distance' : ''; // (1.64.0: a time race whose cars are ranked by the distance they drove)
  // a free practice with a time (0: it runs until it is stopped)
  const practiceMs = setup.sessionType === 'practice' && setup.practiceBy === 'time' ? (Number(setup.duration) || 0) * 60000 : 0;
  const limit = tokenSession
    ? 'paid time per car'
    : shootout
      ? `Qualy Shootout: ${shootout.minutes.length} ${shootout.minutes.length === 1 ? 'round' : 'rounds'} of ${shootout.minutes.join(', ')} minutes, the fastest lap counts`
      : heats
        ? `${heat.count} heats, each ${setup.heatBy === 'time' ? setup.duration + ' minutes' + byDist : setup.heatBy === 'distance' ? Distance.lengthText(setup, dUnit) : setup.laps + ' laps'}${finalsNote}`
        : setup.sessionType === 'race'
          ? Distance.isOn(setup)
            ? Distance.lengthText(setup, dUnit)
            : `${setup.laps} laps`
          : setup.sessionType === 'timed' || setup.sessionType === 'qualifying'
            ? `${setup.duration} minutes${setup.sessionType === 'timed' ? byDist : ''}`
            : practiceMs
              ? `${setup.duration} minutes`
              : 'no limit';
  const limitFull = setup.endurance && !tokenSession ? `${limit}, ${Endurance.rulesText(enduCfg)}` : limit; // (an Endurance Race says how it swaps)
  const planHtml = !heats
    ? ''
    : `<details class="card" id="heatlistcard" style="margin-top:12px" open><summary>${shootout ? 'Rounds' : 'Heat list'} (${shootout ? `${shootout.minutes.length} ${shootout.minutes.length === 1 ? 'round' : 'rounds'}${heat.rounds && heat.rounds.groups > 1 ? `, ${heat.rounds.groups} groups each` : ''}` : `${heat.count} ${heat.count === 1 ? 'heat' : 'heats'}`}${finalsOn ? (heat.total - heat.count === 2 ? ' and 2 finals' : ' and a final') : ''})</summary>
    <div class="wrap" id="heatlist"></div><div class="row"><button class="btn" id="heatprint" type="button" title="Make a PDF of the heat list, to print or pin up">Print the heat list</button> <span id="heatprintmsg" class="muted" role="status"></span></div></details>`;
  const host = raceHost();
  const rcOn = !tokenSession && typeof RaceControl !== 'undefined'; // (2.4.0: Race Control; a Time Token Session keeps its tool bar)
  const cardsOn = !tokenSession && typeof LaneCards !== 'undefined' && LaneCards.on(state.settings); // (1.72.0: the Race Director as a card for each lane; App Settings > Race Director brings the folders back)
  const folderHtml = (id: string, title: string, note: string, tone: string, inner: string) =>
    DirFolder.html(id, title, note, tone, inner, { id: 'fd-' + id }); // (1.15.0: the folders of the Race Director page, with the same colours and order)
  host.innerHTML = `<section id="finishreview" class="race-finish" hidden><div id="rcoxfin" class="oxr-host" hidden></div><div id="review" class="rv"></div></section><section id="raceover" class="ro-host" aria-label="The race is over" hidden></section><section id="racebreak" class="ro-host" aria-label="The break between two heats" hidden></section><div id="raceactive"${rcOn ? ' class="rc-on"' : ''}>${rcOn ? '<div id="rcbar" class="rc-bar" role="region" aria-label="Race control"></div><div id="rcmiss" class="gl-rc" hidden></div><div id="rcghost" class="gl-rc" role="status" hidden></div><div id="rcox" class="oxr-host" hidden></div><div id="rcrx" class="oxr-host" hidden></div>' : ''}<button type="button" class="btn ro-back" id="robackbreak" hidden>Back to the break</button><p id="hwunused" class="hw-unused-race" role="alert" hidden></p><div id="joincard" class="gl-rc rc-join" role="group" aria-label="Cars that hopped in" hidden></div>${rcOn ? '' : '<div id="cucard" class="gl-rc" role="status" hidden></div>'}<p class="muted rt-title"><strong>${esc(setup.name)}</strong> · ${esc((SESSION_LABEL as Record<string, string>)[setup.solo ? 'solo' : setup.ofType || setup.sessionType])} on ${esc(r.track.name)} · ${esc(limitFull)}${r.champ ? ` · <span class="chtag" id="chtag" title="This race is saved as part of the championship">${esc(Champ.tagText(r.champ))}</span>` : ''}</p>${solo ? '<div class="solo-bar" id="solobar" role="group" aria-label="Solo"></div>' : ''}
    ${rulePlan ? `<p class="muted" id="race-rule-summary">Plugin rules: <strong>${esc(rulePlan.name)}</strong> · v${esc(rulePlan.version)} · frozen for this race. Raw lap timing is unchanged.</p>` : ''}
    ${rcOn ? '<div class="rc-row" id="rcrow"><section class="rc-order" aria-label="The order of the race"><div class="rc-oh"><b>Order</b><small id="rcorderline"></small></div><div id="rctower"></div></section><section class="rc-mon" id="rcmon" aria-label="The race screen"><div class="rc-mh" id="rcmonhead"></div><div class="rc-mb">' : ''}<div class="rt-stage"><div class="canvas live" id="canvas"></div></div>${rcOn ? '</div></section></div>' : ''}
    <div class="bar rt-tools"><label><input type="checkbox" id="sim"> Simulated cars</label><span id="tmstatus" class="muted" role="status"></span>
      <button class="btn" id="audio-summary" hidden>Announce summary</button><button class="btn" id="fsbtn" type="button" title="Show only the widgets, as large as the window allows (F). Esc closes it.">Full screen widgets</button><button class="btn" id="lapsbtn" aria-expanded="false" hidden title="Check the laps while the race goes on: mark a lap invalid or take it out of the records">Review laps</button><span id="msg" class="muted" role="status"></span><button class="btn danger stopbtn" id="stopbtn">Stop race</button><button class="btn" id="back">Back to Home</button></div>
    <p id="perfline" class="muted perfline" hidden role="status" aria-label="Performance"></p><div id="perfvis" class="perfvis" hidden aria-hidden="true"></div>
    <div id="calls" class="card calls" hidden></div>
    <div id="teampick" class="card" hidden></div>
    ${heats ? '<section id="heatnext" class="hn" aria-label="The heat that is next" hidden></section>' : ''}
    <div class="rt-folders">
      ${!tokenSession && typeof RaceSystems !== 'undefined' && Object.values(eng.systemsOf()).some(x => x.available) ? folderHtml('systems', 'Racing systems', 'On / Off for this race', 'plain', '<div id="systempanel"></div>') : ''}
      ${resourceState ? folderHtml('resources', 'Resources', 'Supplies, balances and director adjustments', 'teal', '<div id="resource-live"></div>') : ''}
      ${tokenSession ? folderHtml('tokens', 'Time tokens', 'Add time to a car to switch it on', 'teal', '<div id="tokenpanel" class="tkpanel"></div>') : ''}
      ${folderHtml('track', 'Track actions', 'Lap, pit and call buttons for each car', 'green', '<p class="trk-hint muted" id="trkhint" role="status" hidden></p><div id="trackgrid" class="trk-grid"></div>')}
      ${tokenSession ? '' : cardsOn ? folderHtml('director', 'Race Director', 'Penalties, points, time, laps, damage and Balance of Power for each car', 'plain', '<div id="lcpanel"></div>') : folderHtml('adjust', 'Adjust', 'Penalty points, damage points, time, laps and championship points for one car', 'plain', '<div id="adjpanel" class="boppanel adjpanel"></div>')}
      ${penCfg.on && !cardsOn ? folderHtml('penalties', 'Penalties', 'Points and penalties for each car', 'yellow', '<div id="penpanel"></div>') : ''}
      ${bopCfg && !cardsOn ? folderHtml('bop', 'Balance of Power', 'Even out fast and slow cars', 'white', '<div id="boppanel" class="boppanel"></div>') : ''}
      ${eng.damage && !cardsOn ? folderHtml('damage', 'Damage', 'Incidents and repairs', 'red', '<div id="dmpanel" class="boppanel"></div>') : ''}
      ${eng.failures && !cardsOn ? folderHtml('failures', 'Car Failures', 'Give a car a failure, or clear it', 'red', '<div id="flpanel" class="boppanel"></div>') : ''}
      ${eng.weather ? folderHtml('weather', 'Weather', 'Rain, tyres and pit stops', 'blue', '<div id="wxpanel" class="boppanel"></div>') : ''}
      ${tokenSession ? '' : folderHtml('tyre', 'Tyre Change', 'Give a car another tyre', 'purple', '<div id="typanel" class="boppanel"></div>')}
      ${eng.pushSave ? folderHtml('pushsave', 'Push and Save', 'How hard each driver drives, and what it costs in tyres and fuel', 'lime', '<div id="pspanel" class="boppanel"></div>') : ''}
      ${DeviceFacts.use(devFacts, 'carPanel') && !tokenSession && typeof CarControlUI !== 'undefined' ? folderHtml('carcontrol', 'Car control', `Each car's top speed and why; set one car by hand${devFacts.powerSteps ? ` (${devFacts.system})` : ''}`, 'teal', '<div id="ccpanel" class="ccpanel"></div>') : ''}
      ${eng.cfg.pitControl ? folderHtml('pitstops', 'Pit stops', 'Service countdown and car release', 'teal', '<div id="pitholdpanel"></div>') : ''}
      ${setup.endurance ? folderHtml('endurance', 'Endurance', 'Driver swaps', 'brown', '<div id="enpanel" class="boppanel"></div>') : ''}
    </div>
    <div id="lapreview" class="card rv" hidden></div>
    <div id="champpanel" class="card chpanelbox" hidden></div>
    <div class="rd-keys" aria-hidden="true"><span><kbd>Space</kbd>start · pause</span><span><kbd>1</kbd>…<kbd>${Math.min(lanes, 8)}</kbd>lap</span>${tokenSession ? '' : '<span><kbd>⇧</kbd>+<kbd>1</kbd>pit</span>'}<span><kbd>Ctrl</kbd>+<kbd>1</kbd>call</span><span><kbd>Ctrl</kbd>+<kbd>⇧</kbd>+<kbd>1</kbd>take back a hand lap</span><span><kbd>Y</kbd>yellow</span><span><kbd>R</kbd>red</span><span><kbd>S</kbd>stop</span><span><kbd>F</kbd>full screen</span><span><kbd>Esc</kbd>closes it</span></div>
    <p class="muted rd-keyline">Space starts, pauses and resumes · Y yellow flag · R red flag · S stops the race · F shows the widgets full screen (Esc closes it) · press a car's number key (or its Lap button) each time it crosses the line${tokenSession ? ' (a car without paid time ignores it, and a car whose time is up records the lap but does not count it)' : ''}${tokenSession ? '' : ' · Shift + number (or the Pit button) takes that car into the pit lane, press again to leave it'} · Ctrl + number (or the Call button) is a call from that car: the yellow flag goes up and the Race Director decides what happens.</p>
    ${planHtml}${heats ? '<h4>Overall result</h4>' + (scoreNote ? `<p class="hint2" id="overallnote">${esc(scoreNote)}</p>` : '') + `<div class="wrap"><table class="fields"><thead><tr><th>Pos</th><th>${byTeam ? 'Team' : 'Driver'}</th><th>Heats</th><th>Laps</th><th>Points</th>${scoreCol ? '<th>Result</th>' : ''}${finalsOn ? '<th>Final</th>' : ''}<th>Best lap</th></tr></thead><tbody id="overall"></tbody></table></div>` : ''}</div>`;

  if (mc) {
    const p = document.createElement('section');
    p.id = 'mc-live';
    p.className = 'mc-live-summary';
    host.querySelector('#raceactive').prepend(p);
  }
  if (eng.rivals?.length) {
    const p = document.createElement('section');
    p.id = 'vr-live';
    p.className = 'card vr-live-summary';
    host.querySelector('#raceactive').prepend(p);
  }
  const now = () => performance.now();
  if (paddockJournal) {
    const banner = document.createElement('p');
    banner.className = 'muted';
    banner.textContent =
      (paddockJournal.sharedLibrary
        ? 'Shared library: configurations captured. Finalised results are saved to the common database.'
        : 'Paddock cars: configurations captured. Results will be queued when finalized.') +
      (paddockJournal.warnings.length ? ' ' + paddockJournal.warnings.join(' · ') : '');
    host.prepend(banner);
  }

  const ui = (id: string) => {
    // (the race screen has a place of its own: its ids can not be mixed up with those of the screen that is shown)
    const el = typeof HTMLElement !== 'undefined' && host instanceof HTMLElement ? host.querySelector(`[id="${id}"]`) : null;
    return el || document.getElementById(id);
  };
  const hwWarnEl = ui('hwunused'),
    msgEl = ui('msg'); // (read on every refresh and share: found once)

  // ---- build the page from the layout (once); widgets for lanes the track does not have are left out ----
  // (2.5.2 Solo; phase 6: single-car practice) the one car is car slot 0: widgets marked Followed show it
  live.solo = solo;
  live.soloLane = solo ? Solo.SLOT : null;
  live.soloLayout = solo ? () => Solo.layout(layout, live.soloLane) : null;
  const buildCanvas = () => {
    const lay = live.soloLayout ? live.soloLayout() : layout;
    live.nodes = LiveCanvas.build(ui('canvas'), rcOn ? Widgets.withoutControls(lay, lanes).layout : lay, lanes, {
      onButton: (type: string) => (actions as Record<string, (...args: never[]) => unknown>)[type](),
      imageSets
    });
  };
  buildCanvas(); // (2.4.0: with Race Control the bar has the controls: the race screen leaves its own out, as the second screen does)
  // the Solo bar on the race page: the car, its driver and its car (phase 6: no lane to switch, a digital car changes lanes by itself)
  const drawSoloBar = () => {
    const el = ui('solobar');
    if (!el) return;
    const c = eng.cars[0] || {};
    el.style.setProperty('--c', HomeStats.laneColor(layout, Solo.SLOT));
    el.innerHTML = `<span class="solo-lane"><i>${Solo.SLOT + 1}</i>${esc(Cars.label(Solo.SLOT))}</span><span class="muted">${esc(c.driverName || '')}${c.carName ? ' · ' + esc(c.carName) : ''}</span>`;
  };
  if (solo) drawSoloBar();
  // the Performance line (App Settings > General > Performance, 1.60.0): a small line under the buttons with the frames a second, the time of a screen update and the CPU of the app, when it is switched on
  const syncPerfLine = () => {
    if (typeof PerfUI === 'undefined') return;
    const want = !!(state.settings && state.settings.perfLine) && !!ui('perfline');
    if (want && !live.perfStop) live.perfStop = PerfUI.line(ui('perfline'));
    else if (!want && live.perfStop) {
      live.perfStop();
      live.perfStop = null;
    }
  };
  if (typeof PerfUI !== 'undefined') PerfUI.race = () => ({ name: setup.name, widgets: live.nodes.length, lanes });
  syncPerfLine();
  // Track actions (1.15.0): a card for each lane with the buttons Lap, Pit and Call, large and in colour. The keys are said on the buttons (1-8 for Lap, Shift + number for Pit, Ctrl + number for Call).
  const LAP_TITLE = 'This car crosses the line: counts a lap by hand, as if the device had counted it';
  // Why the Lap, Pit and Call buttons are dimmed (1.16.1): they only work while the race is running (Call also while it is paused)
  const trackHint = () =>
    (
      ({
        ready: 'The Lap, Pit and Call buttons work while the race is running. Press Start (or Space) first.',
        countdown: 'The race is starting. The buttons work when the lights go out.',
        paused: 'The race is paused. Lap and Pit work again when you resume (Space); Call works now.',
        between: shootout
          ? 'Between two rounds. The buttons work when the next round starts.'
          : 'Between two heats. The buttons work when the next heat starts.',
        review: 'The race is over, so the buttons are off.'
      }) as Record<string, string>
    )[live.phase] || '';
  const mkEl = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
    const el = document.createElement(tag);
    el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  for (let l = 0; l < lanes; l++) {
    const card = mkEl('div', 'trk-card'),
      head = mkEl('div', 'trk-head'),
      num = mkEl('span', 'trk-lane', String(l + 1)),
      who = mkEl('span', 'trk-who'),
      row = mkEl('div', 'trk-sub');
    head.appendChild(num);
    head.appendChild(who);
    card.appendChild(head);
    const b = mkEl('button', 'btn trk-btn trk-lap', `Lap ${l + 1}`);
    b.onclick = () => crossLane(l);
    b.title = LAP_TITLE;
    if (l < 8) b.setAttribute('data-key', String(l + 1));
    card.appendChild(b);
    live.lapBtns.push({ lane: l, b });
    if (!tokenSession) {
      const pb = mkEl('button', 'btn trk-btn trk-pit', `Pit ${l + 1}`);
      pb.onclick = () => togglePit(l);
      pb.title = 'Pit lane in/out: this car goes into the pit lane; press again to leave it';
      if (l < 8) pb.setAttribute('data-key', '⇧' + (l + 1));
      row.appendChild(pb);
      live.pitBtns.push({ lane: l, b: pb });
    }
    const cb = mkEl('button', 'btn trk-btn trk-call', `Call ${l + 1}`);
    cb.title = 'A call from this car: raises the yellow flag, the Race Director decides';
    cb.onclick = () => actions.call(l);
    if (l < 8) cb.setAttribute('data-key', 'Ctrl ' + (l + 1));
    row.appendChild(cb);
    live.callBtns.push({ lane: l, b: cb });
    card.appendChild(row);
    // (2.5.2) Retire car: a ⋯ menu on the card; a retired car shows DNF and Undo (on the Race Deck the lane card's head takes them)
    const ret = mkEl('span', 'trk-ret'),
      dnf = mkEl('span', 'trk-dnf', 'DNF'),
      undo = mkEl('button', 'btn trk-undo', 'Undo'),
      more = mkEl('button', 'btn trk-more', '⋯'),
      menu = mkEl('div', 'trk-menu');
    dnf.hidden = true;
    undo.hidden = true;
    undo.type = 'button';
    undo.title = 'Put this car back in the race: its next crossing starts the timing again';
    undo.onclick = () => actions.unretire(l);
    more.type = 'button';
    more.title = 'More for this car';
    more.setAttribute('aria-haspopup', 'menu');
    more.setAttribute('aria-expanded', 'false');
    menu.hidden = true;
    menu.setAttribute('role', 'menu');
    const retireItem = mkEl('button', 'trk-mi');
    retireItem.type = 'button';
    retireItem.setAttribute('role', 'menuitem');
    retireItem.innerHTML = '<b>Retire car (DNF)</b><small></small>';
    menu.appendChild(retireItem);
    const closeMenu = () => {
      menu.hidden = true;
      more.setAttribute('aria-expanded', 'false');
    };
    more.onclick = (ev: MouseEvent) => {
      ev.stopPropagation();
      const open = menu.hidden;
      document.querySelectorAll('.trk-menu').forEach(m => (m.hidden = true));
      if (!open) return closeMenu();
      const c = eng.cars.find((x: SF.Car) => x.lane === l);
      retireItem.querySelector('small').textContent = c
        ? `Out of the race with its ${eng.lapsOf(c)} lap${eng.lapsOf(c) === 1 ? '' : 's'}`
        : '';
      menu.hidden = false;
      more.setAttribute('aria-expanded', 'true');
      retireItem.focus();
      setTimeout(() => document.addEventListener('click', closeMenu, { once: true })); // (a click anywhere else closes it)
    };
    retireItem.onclick = () => {
      closeMenu();
      actions.retire(l);
    };
    menu.onkeydown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        closeMenu();
        more.focus();
      }
    };
    ret.append(dnf, undo, more, menu);
    head.appendChild(ret);
    ui('trackgrid').appendChild(card);
    live.trkCards.push({ lane: l, card, who, ret, dnf, undo, more, closeMenu });
  }

  // championship points of the heats finished so far: { on, list: points per position, done: [[driverId, points]] }
  const champOf = () =>
    heats && setup.resultBy === 'points' && mc?.pointsMode !== 'class'
      ? {
          on: true,
          list: pointList,
          done: heat
            .overall()
            .map((o: { asTeam?: boolean; teamId?: string; driverId?: string; points?: number }) => [
              o.asTeam ? o.teamId : o.driverId,
              o.points
            ])
        }
      : { on: false, list: [], done: [] };
  const shared = () =>
    LiveShare.makeShared({
      raceId: live.raceId,
      rowDesigns,
      chartDesigns,
      imageSets,
      teams: teams.map((t: SF.Team) => ({ id: t.id, name: t.name || '', picture: t.picture || '' })),
      clubLogo: state.settings.clubLogo,
      distUnit: dUnit,
      champ: champOf(),
      roster: overallBits() && overallBits().roster,
      prior: overallBits() && overallBits().prior,
      past: overallBits() && overallBits().past,
      season: seasonInfo(),
      eng,
      track: r.track,
      now: now(),
      phase: live.phase,
      calling: live.calling,
      lights: live.lights,
      setup: setupNow(),
      heat: heatInfo(),
      flash: live.flash,
      layout,
      bestAll: live.bestAll,
      bestAllName: live.bestAllName,
      bestBy: live.bestBy,
      base,
      tokens: tokens ? tokens.snapshot() : null
    });
  live.pluginDisplayState = shared;
  // ---- share the race with the second-screen window (and later other devices) ----
  const shareTitle = `${setup.name} · ${(SESSION_LABEL as Record<string, string>)[setup.solo ? 'solo' : setup.ofType || setup.sessionType]} on ${r.track.name} · ${limit}`;
  const tokenUi = () =>
    tokenSession
      ? {
          increments: tokenSet.increments.slice(),
          decrements: tokenSet.decrements.slice(),
          drivers: drivers.map((d: SF.Driver) => ({ id: d.id, name: titleOf('drivers', d) }))
        }
      : null; // what the Tokens page on other screens needs: the time buttons and the drivers to choose from
  const shareStatic: (sameHeat?: boolean) => void = sameHeat => {
    // everything heavy, once per heat
    // (audit 2026-11) sent again in the same heat (new charts, another driver): a phone command that still names the id before is for this heat too
    live.heatIds = sameHeat && live.raceId ? [...(live.heatIds || []).slice(-7), live.raceId] : [];
    live.raceId = String(Date.now()) + Math.random().toString(36).slice(2, 6);
    if (live.sender) live.sender.reset(); // a new heat: the first message after the static part holds everything
    if (api.liveStatic)
      api.liveStatic(
        LiveShare.packStatic({
          rowDesigns,
          chartDesigns,
          imageSets,
          teams: LiveShare.teamsUsed(teams, find(layouts, setup.layout2) || layout, rowDesigns),
          clubLogo: state.settings.clubLogo,
          distUnit: dUnit,
          tokenUi: tokenUi(),
          roster: overallBits() && overallBits().roster,
          prior: overallBits() && overallBits().prior,
          past: overallBits() && overallBits().past,
          raceId: live.raceId,
          title: shareTitle,
          eng,
          setup: setupNow(),
          layout: find(layouts, setup.layout2) || layout,
          track: r.track,
          lanes,
          base
        })
      );
  };
  // what the race screen says right now (why a restart was refused, what the hardware reported, what was saved): the Race Director page in the other window shows it too
  const raceNotice = () => [hwWarnEl && hwWarnEl.textContent, msgEl && msgEl.textContent].filter(Boolean).join(' · ').slice(0, 400);
  const share = () => {
    // the light part: only when something changed (at most about ten times a second), and a small message every second so the clocks stay right
    if (!api.livePush) return;
    const t = now();
    if (t - (live.lastShare || -1e9) < 80) {
      if (!live.shareTimer) {
        const L = live;
        L.shareTimer = setTimeout(() => {
          L.shareTimer = null;
          if (live === L) share();
        }, 90);
      }
      return;
    }
    live.lastShare = t;
    if (!live.sender) live.sender = LiveShare.sender();
    // (2.4.0) the race strip of the main menu: the name, the lap, the clock and the leader, while another page is shown
    try {
      const top = eng.standings()[0];
      live.strip = {
        name: setup.name || '',
        phase: live.phase,
        elapsed: eng.elapsed(t),
        laps: Number(eng.lapLimit) > 0 ? Number(eng.lapLimit) : 0, // (the engine's own: a race by time, a timed Endurance race or heats by time have none)
        heat: heat ? lc(heat.raceName(heat.idx)) : '',
        leader:
          top && top.car
            ? {
                name: top.car.teamName || top.car.driverName || '',
                lane: top.car.lane + 1,
                laps: eng.lapsOf(top.car),
                color: HomeStats.laneColor(layout, top.car.lane)
              }
            : null
      };
    } catch {
      live.strip = null;
    }
    if (
      typeof PluginDisplayClient !== 'undefined' &&
      (find(layouts, setup.layout2) || layout)?.widgets?.some((w: SF.Widget) => PluginDisplay.TYPES.has(w.type))
    )
      PluginDisplayClient.demandLayout(find(layouts, setup.layout2) || layout, shared());
    const msg = live.sender.pack(
      {
        notice: raceNotice(),
        acks: live.acks || [],
        alarm: live.device && live.device.alarm ? live.device.alarm() : null, // (ARC Pro: a lost link, on every second screen too)
        pluginViews: typeof PluginDisplayClient !== 'undefined' ? PluginDisplayClient.raceViews(live.raceId) : {},
        layout: find(layouts, setup.layout2) || layout,
        champ: champOf(),
        raceId: live.raceId,
        eng,
        phase: live.phase,
        calling: live.calling,
        lights: live.lights,
        heat: heatInfo(),
        review: live.phase === 'review' && !tokens ? { heat: rvHeat(), changes: live.rvChanges } : null,
        season: seasonInfo(),
        flash: live.flash,
        bestAll: live.bestAll,
        bestAllName: live.bestAllName,
        bestBy: live.bestBy,
        tokens: tokens ? tokens.snapshot() : null,
        after: live.afterTv || null,
        follow: solo ? live.soloLane : null,
        now: t
      },
      t
    );
    if (msg) api.livePush(msg);
  };
  // announcements: only on this computer, and only when the race setup has an audio set
  Sound.resetCool(); // (a new race: nothing was said lately, for the "not again within" waits of the audio set)
  // what the announcer measures a lap against: the records of the database and the laps of the heats that are already driven in this event (the next heat has a new announcer)
  const annBase = () => {
    const personal = new Map(base.personal);
    live.priorBy.forEach((t: number, id: string) => {
      if (id && t < (personal.get(id) ?? Infinity)) personal.set(id, t);
    });
    return { personal, track: Math.min(base.track, live.priorAll), trackName: base.trackName };
  };
  const audioSource = find(audioSets, setup.audioSet),
    audioSet = audioSource ? Sound.prepare({ ...Sound.normalize(audioSource), id: audioSource.id }) : null,
    mkAnn = () =>
      Announcer.create({
        ...audioSet,
        raceName: setup.name,
        sessionType: shootout ? 'qualifying' : setup.ofType || setup.sessionType,
        round: r.champ?.round || '',
        ambient: Announcer.AMBIENT.filter(
          a => audioSet?.calls?.[a.id]?.on !== false && audioSet?.calls?.[a.id]?.lines?.some((l: { file?: string }) => l.file)
        ).flatMap(a => a.on),
        driverBy: audioSet && audioSet.driverBy,
        distances: audioSet ? Sound.distances(audioSet.distances) : [],
        lapsToGo: audioSet ? Sound.counts(audioSet.lapsToGo, [3]) : [],
        minutesToGo: audioSet ? Sound.counts(audioSet.minutesToGo, [1]) : [],
        closeGap: audioSet ? Sound.bounded(audioSet.closeGap, 1, 0.1, 30) : 1,
        battleLaps: audioSet ? Sound.bounded(audioSet.battleLaps, 3, 2, 20) : 3,
        nearRecord: audioSet ? Sound.bounded(audioSet.nearRecord, 0.1, 0.01, 5) : 0.1,
        noLapSeconds: audioSet ? Math.round(Sound.bounded(audioSet.noLapSeconds, 30, 5, 600)) : 30,
        trackName: (r.track && r.track.name) || '',
        lapSound: audioSet ? Sound.wantsLaps(audioSet) : false,
        lapLimit: engineType === 'race' && !Distance.isOn(setupNow()) ? Number(lenNow().laps) || 0 : 0,
        base: annBase()
      });
  // the race that is racing, or the next one while the race waits between two races. final: 'A' or 'B' when that race is a final (and also after the last final, when it is over);
  // total: the number of races with the finals; breakLeft: the seconds of the break that are left
  const finalAt = () => {
    const i = Math.min(heat.idx, heat.total - 1);
    return i >= heat.count ? heat.raceName(i).slice(6) : '';
  };
  // the heat list for the other screens, made again only when a heat is finished
  const heatListLite = () => {
    const k = heat.results.length + ':' + heat.idx;
    if (live.hlKey !== k) {
      live.hlKey = k;
      live.hlLite = Heats.listLite(Heats.listOf(heat, people, { labels: r.labels }));
    }
    return live.hlLite;
  };
  // the time every driver has raced in the heats that are done (the Total Time widget, 1.63.0), made again only when a heat is finished
  const heatBefore = () => {
    const k = heat.results.length;
    if (live.tbKey !== k) {
      live.tbKey = k;
      live.tbList = heat.spentBy();
    }
    return live.tbList;
  };
  // 1.67.0, a leaderboard that counts over all heats ("Count over: All heats so far"). Three things go to every screen:
  // the roster (who is who, also for the drivers who are not racing now) and what the heats that are done left behind per participant (prior): both once per heat, with the static part of the live link;
  // and the order everybody stands in, with the race that is racing now counted as if it ended now (order): only made again when a lap, a finish or a correction changes it.
  const overallBits = () => {
    if (!heats && !season) return null; // (a race that is not a heat race, and not a race of a championship, has nothing to count over)
    const k = (heats ? heat.results.length : 0) + ':' + people.map((p: { driverId?: string }) => p.driverId).join();
    if (live.obKey !== k) {
      live.obKey = k;
      const raced = new Set();
      if (heats)
        heat.results.forEach((hr: { rows: SF.HeatResultRow[] }) => hr.rows.forEach((x: SF.HeatResultRow) => raced.add(x.participant)));
      const rows = heats && heat.results.length ? heat.overall() : [],
        r3 = (v: unknown) => (Number.isFinite(v) ? Math.round((v as number) * 1000) / 1000 : null); // (a number or not: Number.isFinite decides)
      live.ob = {
        past: season ? season.past : null,
        roster: people.map((p: SF.RaceEntry) => ({
          raceClass: p.raceClass || '',
          driverId: p.driverId,
          carId: p.carId,
          driverName: p.driverName,
          nickname: p.nickname,
          callsign: p.callsign,
          flag: p.flag,
          avatar: p.avatar,
          carName: p.carName,
          carPicture: p.carPicture,
          carScale: p.carScale,
          carMake: p.carMake,
          makeLogo: p.makeLogo,
          ...(p.teamId ? { teamId: p.teamId, teamName: p.teamName, teamPicture: p.teamPicture } : {}),
          ...(p.asTeam ? { asTeam: true } : {})
        })),
        prior: rows
          .filter((o: SF.HeatOverallRow) => raced.has(o.participant))
          .map((o: SF.HeatOverallRow) => {
            const m = live.memoBy.get(o.participant);
            return {
              p: o.participant,
              laps: o.laps,
              pts: o.points,
              best: r3(o.best),
              ...(m ? { valid: m.laps, ...(m.dn === m.n ? { dist: r3(m.dist) } : {}) } : {})
            };
          })
      };
    }
    return live.ob;
  };
  // the metres a car drove in the heat that is over: its laps (as they count, with the adjustments) times the length of its lane, as the Distance widget counts them; not a number when the length is not known
  const metresOf = (c: SF.Car) => {
    const len = laneLens[c.lane | 0] || 0;
    return len > 0 ? eng.lapsOf(c) * len : NaN;
  };
  const orderOf = () => {
    if (!heats) return null;
    const racing = ['running', 'paused', 'review'].includes(live.phase),
      key = heat.stamp(racing ? eng : null);
    if (live.orKey !== key) {
      live.orKey = key;
      const rows = heat.overall(racing ? heat.preview(eng) : null);
      live.or = {
        order: rows.map((o: SF.HeatOverallRow) => [o.participant, Number.isFinite(o.score) ? o.score : null]),
        by: heat.kind(rows)
      };
    }
    return live.or;
  };
  // 1.68.0, a leaderboard that counts over the rounds of a championship: the rows of the race as it stands now, in the shape of a saved result (what the points of the championship need of it);
  // null while nothing has been driven.
  const champRows = () => {
    const racing = ['running', 'paused', 'review'].includes(live.phase),
      date = '';
    if (heats) {
      if (!heat.results.length && !(racing && eng.cars.some((c: SF.Car) => c.laps.length))) return null;
      return heat.overall(racing ? heat.preview(eng) : null).map((o: SF.HeatOverallRow) => ({
        ...(rulePlan ? { pluginPoints: o.pluginPoints || 0 } : {}),
        raceClass: o.raceClass,
        pos: o.pos,
        driverId: o.driverId,
        driverName: o.driverName,
        laps: o.laps,
        best: o.best,
        ...(o.asTeam
          ? { asTeam: true, driverId: '', driverName: o.teamName || '', teamId: o.teamId || '', teamName: o.teamName || '' }
          : o.teamId
            ? { teamId: o.teamId, teamName: o.teamName }
            : {})
      })); // (a team that races as a team is the row of the team: the places of the championship do not need the drivers who drove for it)
    }
    if (!eng.cars.some((c: SF.Car) => c.laps.length)) return null;
    return eng.standings().map((x: SF.RaceStanding) => ({
      ...(rulePlan ? { pluginPoints: eng.pluginPointsOf(x.car, x.pos) } : {}),
      raceClass: x.car.raceClass,
      pos: x.pos,
      driverId: x.car.driverId,
      driverName: x.car.driverName,
      laps: eng.lapsOf(x.car),
      best: x.car.best,
      ...(x.car.teamId ? { teamId: x.car.teamId, teamName: x.car.teamName } : {}),
      ...(x.car.retired && !x.car.dq ? { retired: true } : {}),
      ...(x.car.dq ? { dq: true } : {}),
      ...(x.car.dmgOut ? { damageOut: x.car.dmgOut } : {}),
      ...(x.car.failOut ? { failureOut: x.car.failOut } : {}),
      ...(x.car.en
        ? (() => {
            const mine = lapRows(x.car, date, {});
            return {
              asTeam: true,
              driverId: '',
              driverName: x.car.teamName || '',
              bestBy: bestByOf(mine, x.car.best),
              drivers: driversOf(x.car, mine)
            };
          })()
        : {})
    }));
  };
  // where everybody stands in the championship if the race ended now, and the order of the board that follows from it: { order: [[participant, points]], ovBy: 'points', pts: [[participant, points now, points before]] };
  // only made again when something that is in the result changes (a lap, a finish, a correction)
  const seasonInfo = () => {
    if (!season) return null;
    const racing = ['running', 'paused', 'review'].includes(live.phase),
      key = heats ? heat.stamp(racing ? eng : null) : live.phase + ':' + RaceEngine.stampOf(eng);
    if (live.snKey !== key) {
      live.snKey = key;
      const current = champRows(),
        cls = mc
          ? heats
            ? heat.classOverall(racing ? heat.preview(eng) : null).map((x: SF.HeatOverallRow & { classPos?: number }) => ({
                ...current?.find(
                  (r: { asTeam?: boolean; teamId?: string; driverId?: string }) =>
                    (r.asTeam ? r.teamId : r.driverId) === (x.asTeam ? x.teamId : x.driverId)
                ),
                raceClass: x.raceClass,
                classPos: x.classPos
              }))
            : eng.classStandings!().map((x: SF.RaceClassStanding) => ({
                ...current?.find(
                  (r: { asTeam?: boolean; teamId?: string; driverId?: string }) =>
                    (r.asTeam ? r.teamId : r.driverId) === (x.car.asTeam ? x.car.teamId : x.car.driverId)
                ),
                raceClass: x.raceClass,
                classPos: x.classPos
              }))
          : [];
      live.sn = {
        ...Season.now(season.c, season.sessions, season.tag, people, current, { multiclass: mc, classStandings: cls }),
        ovBy: 'points'
      };
      if (mc)
        live.sn.classRows = mc.classes.flatMap((k: { id: string; name?: string; color?: string }) => {
          const sc = Season.now(season.c, season.sessions, season.tag, people, current, {
            multiclass: mc,
            classStandings: cls,
            classId: k.id
          });
          return sc.order
            .filter(([i]: (number | null)[]) => people[i!].raceClass === k.id)
            .map(([i, points], rank) => ({
              participant: i,
              raceClass: k.id,
              className: k.name,
              classColor: k.color,
              classPos: rank + 1,
              classPoints: mc.pointsMode === 'overall' ? null : points,
              classGap:
                rank === 0 ? { kind: 'leader', value: 0 } : { kind: 'points', value: Math.max(0, (sc.order[0]?.[1] || 0) - points!) }
            }));
        });
    }
    return live.sn;
  };
  const heatInfo = () =>
    heats
      ? {
          ...(live.classResultRows ? { resultRows: live.classResultRows } : {}),
          ...(mc
            ? {
                classRows: heat
                  .classOverall(['running', 'paused', 'review'].includes(live.phase) ? heat.preview(eng) : null)
                  .map((x: SF.HeatOverallRow) => ({
                    participant: x.participant,
                    raceClass: x.raceClass,
                    className: x.className,
                    classColor: x.classColor,
                    classPos: x.classPos,
                    classPoints: mc.pointsMode === 'overall' ? null : x.classPoints,
                    classBest: x.classBest,
                    classGap: x.classGap,
                    classIcon: x.classIcon,
                    laps: x.laps,
                    driverName: x.driverName,
                    teamName: x.teamName
                  }))
              }
            : {}),
          idx: heat.idx,
          count: heat.count,
          ...(heat.hasNext() ? { more: true } : {}), // (2.5.2: the phone's Stop asks End this heat or End the event)
          by: byPts ? 'points' : heat.scoring.byTime ? 'time' : 'laps',
          order: orderOf().order,
          ovBy: orderOf().by,
          list: heatListLite(),
          ...(heat.results.length ? { before: heatBefore() } : {}),
          ...(finalsOn ? { total: heat.total } : {}),
          ...(finalsOn && finalAt() ? { final: finalAt() } : {}),
          ...(live.breakLeft > 0 ? { breakLeft: live.breakLeft } : {})
        }
      : null;
  // the drivers of the heat that is next, for the announcer to read out (with the car slot, and its controller, of each)
  const lineupNow = () =>
    heats && heat.hasNext()
      ? heat
          .entries()
          .map((e: SF.RaceEntry) => ({
            lane: e.lane,
            ...(Number.isInteger(e.address) ? { controller: e.address } : {}),
            name: e.asTeam && e.teamName ? `${e.teamName}${e.driverName ? ' with ' + e.driverName : ''}` : e.driverName || '',
            nickname: e.nickname || '',
            callsign: e.callsign || ''
          }))
          .sort((a: { lane: number }, b: { lane: number }) => a.lane - b.lane)
      : [];
  // (SlotForge Grid) the starting grid of Home (from qualifying, QualGrid): the drivers in grid order before the start, as the announcer reads them
  const gridLineup = () =>
    (Array.isArray(r.grid) ? r.grid : [])
      .map((slot: number) => eng.cars.find((c: SF.Car) => c.lane === slot))
      .filter((c: SF.Car | undefined): c is SF.Car => !!c)
      .map((c: SF.Car) => ({
        lane: c.lane,
        ...(Number.isInteger(c.address) ? { controller: c.address as number } : {}),
        name: c.driverName || '',
        nickname: c.nickname || '',
        callsign: c.callsign || ''
      }));
  // the timing hardware the announcer is told about: its link lost / back calls, and (SlotForge Grid) an oXigen dongle refused for old firmware
  const audioHardware = (): SF.AudioHardware | null => {
    if (typeof Devices === 'undefined') return null;
    const c = Devices.chipContext(state.settings);
    if (!c.hardwareName) return null;
    const refused = c.hardware === 'oxigen' && typeof OxigenLink !== 'undefined' ? String(OxigenLink.link.error || '') : '';
    return { id: c.hardware, name: c.hardwareName, connected: c.connected, firmwareOld: /firmware .*(too old|oXigen 3)/.test(refused) };
  };
  // a driver in words, for a call the announcer cannot name by itself (the standings over all heats, a lane choice)
  const spokenOf = (p: { driverId?: string; driverName?: string; nickname?: string; callsign?: string; teamName?: string }) => {
    const own = p.driverId ? audioSet?.names?.[p.driverId] : null,
      name = own?.file ? '⟦' + p.driverId + '⟧' : String(own?.say || '').trim() || p.driverName || p.teamName || '',
      by = audioSet?.driverBy;
    return { driver: by === 'nickname' ? p.nickname || name : by === 'callsign' ? p.callsign || name : name, name };
  };
  // what the announcer needs between two heats: who leads over all of them
  const heatWords = () => {
    if (!heats || live.phase !== 'between') return {};
    const top = heat.results.length && !heat.isFinal() && live.rerunAt !== heat.idx ? heat.overall()[0] : null;
    return {
      ...(top ? { leader: { ...spokenOf(top), heat: heat.results.length } } : {})
    };
  };
  const heatNow = () => {
    const h = audioSet ? heatInfo() : null;
    return h ? { ...h, ...heatWords() } : null;
  };
  // the calls the announcer heard: said, or only their background sounds when another call is said instead
  const sayAll = (list: { call: string; vars: Record<string, unknown>; facts?: Record<string, unknown>; quiet?: boolean }[]) =>
    list.forEach(e =>
      e.quiet
        ? Sound.ambientFor(audioSet, e.call, e.vars, e.facts, null)
        : Sound.say(audioSet, e.call, e.vars, undefined, undefined, e.facts)
    );
  const announce = () => {
    if (!audioSet || !live.ann) return;
    try {
      sayAll(
        live.ann.observe(eng, {
          phase: live.phase,
          lights: live.lights,
          now: now(),
          calling: !!live.calling,
          heat: heatNow(),
          hardware: audioHardware(),
          lineup: heats && live.phase === 'between' ? lineupNow() : !heats && live.phase === 'ready' ? gridLineup() : undefined,
          idle: (c: SF.Car) => !!tokens && ['idle', 'out'].includes(tokens.stateOf(c.lane, raceT()))
        })
      );
    } catch (x) {
      /* a sound problem never stops the race */
    }
  };
  live.ann = mkAnn();
  live.announce = announce;
  const audioCommon = () => ({
    ...AudioCalls.raceValues(
      eng,
      {
        raceName: setup.name,
        sessionType: shootout ? 'qualifying' : setup.ofType || setup.sessionType,
        trackName: r.track?.name,
        round: r.champ?.round
      },
      { now: now() }
    ),
    record: Number.isFinite(annBase().track) ? Announcer.speakTime(annBase().track, audioSet?.spokenDecimals) : ''
  });
  live.audioSummary = (index?: number) => {
    if (!audioSet) return;
    live.ann
      .request(eng, { phase: live.phase, now: now() }, index)
      .forEach((e: { call: string; vars: Record<string, unknown>; facts?: Record<string, unknown> }) =>
        Sound.say(
          { ...audioSet, calls: { ...audioSet.calls, [e.call]: { ...audioSet.calls[e.call], on: true } } },
          e.call,
          e.vars,
          undefined,
          undefined,
          e.facts
        )
      );
  };
  if (ui('audio-summary')) {
    ui('audio-summary').hidden = !audioSet || !!tokens;
    ui('audio-summary').onclick = () => live.audioSummary();
  }

  // Time Token Session: the calls "time almost up" and "time is up", said once when a lane moves into that state (not for a lane that is restored, or has its time added),
  // "time added" when time is bought for a lane (the first look at a lane never says anything), and "lane free" when the operator clears a lane
  const tkSeen = new Map(),
    tkEnd = new Map(),
    tkClosed = new Set();
  let tkFirst = true;
  const announceTokens = () => {
    if (!tokens) return;
    const T = raceT(),
      V = tokens.view(),
      on = live.phase === 'running' || live.phase === 'paused',
      said: [string, Record<string, unknown>, Record<string, unknown>][] = [];
    const nameOf = (c: { driverName?: string; nickname?: string; callsign?: string }, by: unknown) =>
      by === 'nickname' ? c.nickname || c.driverName : by === 'callsign' ? c.callsign || c.driverName : c.driverName;
    eng.cars.forEach((c: SF.Car) => {
      const st = tokens.stateOf(c.lane, T),
        was = tkSeen.get(c.lane),
        end = V.endOf(c.lane),
        wasEnd = tkEnd.get(c.lane);
      tkSeen.set(c.lane, st);
      tkEnd.set(c.lane, end);
      if (!audioSet || was === undefined) return;
      const vars = {
        ...audioCommon(),
        name: c.driverName || '',
        nickname: c.nickname || c.driverName || '',
        callsign: c.callsign || c.driverName || '',
        team: c.teamName || '',
        car: c.carName || '',
        best: Number.isFinite(c.best) ? Announcer.speakTime(c.best!, audioSet.spokenDecimals) : '',
        driver: nameOf(c, audioSet.driverBy),
        controller: Number.isInteger(c.address) && c.address! > 0 ? c.address : c.lane + 1,
        carno: c.lane + 1, // (the car number on screen; {controller} is the address)
        lane: c.lane + 1,
        seconds: Math.round(tokens.warnMs / 1000)
      };
      const facts = { driverId: c.driverId || '', place: null, time: null, gap: null };
      if (on && end !== null && (st === 'running' || st === 'warning')) {
        // time was bought: a longer stint end, or a stint that started
        const ms = was === 'running' || was === 'warning' ? (wasEnd !== null && wasEnd !== undefined ? end - wasEnd : 0) : end - T;
        if (ms > 1000 - 1e-6 || (ms > 0 && (was === 'idle' || was === 'out')))
          said.push(['tokenadded', { ...vars, added: Announcer.speakSpan(ms), seconds: Math.round(ms / 1000) }, facts]);
      }
      if (live.phase !== 'running') return;
      if (st === 'warning' && was === 'running') said.push(['tokenwarning', vars, facts]);
      else if (st === 'out' && (was === 'running' || was === 'warning')) said.push(['tokenout', vars, facts]);
    });
    tokens.closedMeta().forEach(r => {
      // a lane the operator cleared (stints that ended in another way are not "freed")
      if (tkClosed.has(r.id)) return;
      tkClosed.add(r.id);
      const c = eng.cars.find((x: SF.Car) => x.lane === r.lane);
      if (!tkFirst && audioSet && on && r.closedBy === 'cleared')
        said.push([
          'tokenfree',
          {
            ...audioCommon(),
            name: r.driverName || '',
            nickname: r.driverName || '',
            callsign: r.driverName || '',
            driver: nameOf(c && c.driverName === r.driverName ? c : { driverName: r.driverName }, audioSet.driverBy),
            controller: c && Number.isInteger(c.address) && c.address! > 0 ? c.address : r.lane + 1,
            carno: r.lane + 1, // (the car number on screen)
            lane: r.lane + 1
          },
          { driverId: r.driverId || '', place: null, time: null, gap: null }
        ]);
    });
    tkFirst = false;
    said.forEach(([id, vars, facts]) => {
      try {
        Sound.say(audioSet, id, vars, undefined, undefined, facts);
      } catch (x) {
        /* a sound problem never stops the session */
      }
    });
  };
  // ---- reviewing laps while the race goes on (any session type) ----
  // The panel is opened with the "Review laps" button; it is only drawn again when something in it changed.
  const drawLapReview = () => {
    const on = live.phase === 'running' || live.phase === 'paused',
      btn = ui('lapsbtn'),
      box = ui('lapreview');
    btn.hidden = !on;
    const label = live.lapsOpen ? 'Hide lap review' : 'Review laps';
    if (btn.textContent !== label) btn.textContent = label;
    if (!on || !live.lapsOpen) {
      box.hidden = true;
      if (live.lapSig !== null) {
        box.innerHTML = '';
        live.lapSig = null;
      }
      return;
    }
    const R = Review.ui,
      countSig = eng.cars.map((c: SF.Car) => c.laps.length).join(','),
      restSig = JSON.stringify([
        eng.cars.map((c: SF.Car) => [c.best, c.invalid, c.removed, c.dq, c.done, c.driverName]),
        tokens ? tokens.snapshot().lates : 0,
        [...R.open],
        R.del,
        R.filter,
        [...R.checked],
        R.focus
      ]),
      sig = countSig + '|' + restSig;
    if (sig === live.lapSig) return;
    // (audit 2026-11) a new lap alone does not rebuild the panel under the pointer, so a click lands on the lap it was meant for; the panel is drawn when the
    // pointer leaves it. A change made in it (invalid, delete, open, filter) is drawn at once.
    const lapsOnly = !!live.lapSig && live.lapSig.slice(live.lapSig.indexOf('|') + 1) === restSig;
    if (!box.dataset.hoverWatch) {
      box.dataset.hoverWatch = '1';
      box.addEventListener('pointerenter', () => (box.dataset.hover = '1'));
      box.addEventListener('pointerleave', () => {
        delete box.dataset.hover;
        if (box.dataset.waitLeave) {
          delete box.dataset.waitLeave;
          drawLapReview();
        }
      });
    }
    if (lapsOnly && box.dataset.hover === '1') {
      box.dataset.waitLeave = '1';
      return;
    }
    live.lapSig = sig;
    box.hidden = false;
    const tv = tokens ? tokens.view() : null;
    // (2.4.0) the lap explorer, as in the review after the race; a Time Token Session keeps the list of every lane (with its laps after the paid time)
    Review.render(
      box,
      tv
        ? Review.lapsHtml(eng, { late: (i: number, n: number) => tv.lateAt(eng.cars[i].lane, n) })
        : Review.lapDeskHtml(eng, { color: (l: number) => HomeStats.laneColor(layout, l) })
    );
  };
  // after a correction: the best laps that are shown (the highlights, the record lap) are worked out again from the laps that still count
  const recomputeBests = () => {
    const by = new Map(live.priorBy);
    let all = live.priorAll,
      who = live.priorAllName;
    const put = (d: any, t: any, name: any) => {
      // any: a driver id or ''; any: a lap time; any: the driver's name (from the maps of the bests, which are untyped)
      if (d && t < (by.get(d) ?? Infinity)) by.set(d, t);
      if (t < all) {
        all = t;
        who = name;
      }
    };
    eng.cars.forEach((c: SF.Car) =>
      c.laps.forEach((t: number, n: number) => {
        if (
          !c.bad[n] &&
          !c.invalid.includes(n) &&
          !c.removed.includes(n) &&
          !(typeof IncidentLedger !== 'undefined' && IncidentLedger.notClean(c, n))
        )
          put(c.en ? Endurance.driverAtLap(c.en, n) : c.driverId, t, c.driverName);
      })
    ); // (an Endurance Race: the driver who drove that lap)
    if (tokens)
      tokens.closedList().forEach((x: SF.TokenClosedStint) =>
        x.laps.forEach((l: SF.TokenLap) => {
          if (!l.late && !l.bad && !l.invalid && !l.removed) put(x.who.driverId || '', l.t, x.who.driverName || 'Guest');
        })
      );
    live.bestBy = by;
    live.bestAll = all;
    live.bestAllName = who;
  };
  // A correction of a lap during the race: mark it invalid (or valid again) or take it out. Only these two; the rest is for the review after the race.
  // A lap that is driven after the paid time is up stays invalid; a car that has finished only takes a lap out of the records.
  const lapFix = (c: any) => {
    // any: untrusted IPC payload, checked below
    if (!c || !['invalid', 'removelap', 'restorelap'].includes(c.op) || !Number.isInteger(c.car) || !Number.isInteger(c.lap)) return false;
    if (c.op === 'restorelap' && tokens) return false; // (2.4.0: back in the records, from the lap explorer; a Time Token Session keeps its own lap list)
    const car = eng.cars[c.car];
    if (!car || c.lap < 0 || c.lap >= car.laps.length) return false;
    const recalc = c.op === 'removelap' && !!c.recalc;
    if (recalc && car.done) return false;
    if (c.op === 'invalid' && !c.on && tokens && tokens.view().lateAt(car.lane, c.lap)) return false;
    if (!Review.apply(eng, { op: c.op, car: c.car, lap: c.lap, on: !!c.on, recalc })) return false;
    if (tokens) tokens.fixLap(car.lane, c.lap, c.op === 'invalid' ? { invalid: !!c.on } : { remove: recalc ? 'stint' : 'records' });
    recomputeBests();
    if (tokens) persistTokens(false);
    update();
    return true;
  };
  const updateNow = () => {
    if (resourceState)
      resourceRacePanel(
        ui('resource-live'),
        eng,
        live.phase,
        async () => {
          await checkpoint(true);
          update();
        },
        async () => {
          if (await checkpoint(true)) {
            live.resourceFault = false;
            ui('msg').textContent = 'Resources saved. You can resume the race.';
            update();
          }
        },
        !!live.resourceFault
      );
    if (mc && ui('mc-live')) {
      const h = MultiClass.resultsHtml(eng.classStandings!(), mc);
      if (h !== live.mcHtml) {
        ui('mc-live').innerHTML = h;
        live.mcHtml = h;
      }
    }
    if (eng.rivals?.length && ui('vr-live')) {
      const html = VirtualRival.historyHtml({ virtualRivals: VirtualRival.summary(eng, false), ghost: eng.ghostSummary?.() });
      if (live.rivalHtml !== html) {
        ui('vr-live').innerHTML = html;
        live.rivalHtml = html;
      }
    }

    const ph = (typeof PerfUI !== 'undefined' && PerfUI.phases()) || (() => {}); // (how long each part of an update takes: only while the Performance line or report is shown, 1.60.1)
    checkpoint();
    ph('save point');
    if (live.device) live.device.sync(); // (SlotForge Grid: the race state, the flags and the limits go to the cars)
    if (live.ccUi) live.ccUi.draw(); // (oXigen speed effects: the Car control folder follows the limits)
    // (2.2.5) After a timing hardware fault and a manual restart, the power follows the race again: it is switched on, and later flags switch it as usual
    if (live.hardwareRecoverPower && live.linkFault && live.phase === 'running') {
      live.hardwareRecoverPower = false;
      live.linkFault = null;
      const on = !(eng.flag === 'yellow' && trackCall.yellow === 'off');
      live.pwWant = on;
      power(on);
    }
    drawHeatList();
    ph('heat list');
    announce();
    announceTokens();
    if (live.powerFollow) live.powerFollow();
    ph('announcer');
    rxFill();
    const S = shared();
    ph('state');
    // (audit 2026-11, speed) the widgets of the race screen are not painted while nobody sees them: the race is parked behind another tab, or
    // the full-screen view covers them. Coming back paints them at once (app.js showRace, and closing the full-screen view)
    const racehost = typeof document !== 'undefined' && document.getElementById ? document.getElementById('racehost') : null;
    if (
      !live.fsView &&
      !(racehost && racehost.classList && typeof racehost.classList.contains === 'function' && racehost.classList.contains('parked'))
    )
      LiveCanvas.paint(live.nodes, S, typeof PerfUI !== 'undefined' ? PerfUI.widgetTimer() : null);
    ph('widgets');
    if (live.fsView) {
      LiveCanvas.paint(live.fsView.nodes, S);
      ph('full screen widgets');
    }
    live.pitBtns.forEach((x: { lane: number; b: HTMLButtonElement }) => {
      const found = S.carByLane(x.lane),
        c = found?.virtualRival ? null : found,
        blocked = !!c && c.blockAt !== null;
      const h = c && eng.pitHoldOf ? eng.pitHoldOf(eng.cars.indexOf(c), now()) : null;
      x.b.disabled = !(live.phase === 'running' && c && !c.done);
      x.b.hidden = !c;
      x.b.textContent = blocked ? `Leave pit ${x.lane + 1}` : `Pit ${x.lane + 1}`;
      x.b.setAttribute('aria-pressed', String(blocked)); // (the button stays lit while the car is in the pit)
      if (h) {
        x.b.textContent = `Release car ${x.lane + 1}`;
        x.b.disabled = x.b.disabled || !h.canRelease;
        x.b.title = h.text;
      }
    });
    ph('pit buttons');
    const finishPage = ui('finishreview'),
      activePage = ui('raceactive');
    if (live.phase === 'review') {
      finishPage.hidden = false;
      activePage.hidden = true;
      ui('review').hidden = false;
      live.reviewShown = true;
      if (!live.tkBusy) {
        const h = tokens
          ? Review.stintsHtml(
              tokens.closedList().filter((x: SF.TokenClosedStint) => x.laps.length),
              { failed: live.tkFailed }
            )
          : DeviceWords.finalNotes(eng, live.device?.heldNow?.()) +
            RaceExtras.missingHtml(
              eng.cars.flatMap((c: SF.Car, i: number) =>
                c.retired || c.dq || !c.laps.length ? [] : [{ i, name: c.driverName || 'Car ' + (c.lane + 1), done: c.tyTicks || 0 }]
              ),
              rxNeed
            ) +
            (heats ? '' : ghostCard()) + // (ghost speed level: what to program before the next session, first)
            Review.finishHtml(eng, {
              champ: champOf(),
              settings: state.settings,
              color: (l: number) => HomeStats.laneColor(layout, l),
              heat: rvHeat(),
              changes: live.rvChanges
            }) +
            (mc ? MultiClass.resultsHtml(eng.classStandings!(), mc) : '') +
            (eng.rivals?.length
              ? VirtualRival.historyHtml({ virtualRivals: VirtualRival.summary(eng, false), ghost: eng.ghostSummary?.() })
              : '');
        if (h !== live.rvHtml) {
          live.rvHtml = h;
          Review.render(ui('review'), h); // (2.4.0: the lap list keeps where it was scrolled to)
        }
      } // (only when it changed: a button never changes under your finger; not while the stints are being saved)
    } else if (live.reviewShown) {
      ui('review').innerHTML = '';
      ui('review').hidden = true;
      finishPage.hidden = true;
      activePage.hidden = false;
      live.reviewShown = false;
      live.rvHtml = '';
    }
    ph('review');
    drawLapReview();
    drawTeamPick();
    ph('lap review');
    live.lapBtns.forEach((x: { lane: number; b: HTMLButtonElement }) => {
      const found = S.carByLane(x.lane),
        c = found?.virtualRival ? null : found;
      x.b.disabled = !(live.phase === 'running' && c && !c.done);
      x.b.hidden = !c;
      x.b.title = x.b.disabled
        ? c && c.done && live.phase === 'running'
          ? c.retired
            ? 'This car is out of the race'
            : 'This car has finished'
          : trackHint() || 'Not now'
        : LAP_TITLE;
    });
    {
      const h = trackHint();
      if (ui('trkhint') && ui('trkhint').textContent !== h) {
        ui('trkhint').textContent = h;
        ui('trkhint').hidden = !h;
      }
    } // (why the buttons are dimmed: they only work while the race runs)
    live.callBtns.forEach((x: { lane: number; b: HTMLButtonElement }) => {
      const found = S.carByLane(x.lane),
        c = found?.virtualRival ? null : found,
        calling = !!c && eng.calls.some((k: SF.RaceCall) => k.open && !k.contact && eng.cars[k.car] && eng.cars[k.car].lane === x.lane);
      x.b.disabled = !(['running', 'paused'].includes(live.phase) && c && !c.done);
      x.b.hidden = !c;
      x.b.setAttribute('data-active', String(calling));
    }); // (a lane with a call that waits for the Race Director stays lit)
    live.trkCards.forEach(
      (x: {
        lane: number;
        card: HTMLElement;
        who: HTMLElement;
        ret: HTMLElement;
        dnf: HTMLElement;
        undo: HTMLButtonElement;
        more: HTMLButtonElement;
        closeMenu: () => void;
      }) => {
        const found = S.carByLane(x.lane),
          c = found?.virtualRival ? null : found,
          name = c ? c.driverName || '' : '';
        x.card.hidden = !c;
        if (x.who.textContent !== name) x.who.textContent = name;
        // (2.5.2) Retire car: the ⋯ menu while the car races; DNF and Undo once the Race Director retired it
        const on = ['running', 'paused'].includes(live.phase) && !tokenSession && eng.type === 'race' && !solo, // (follow-up audit: not in practice, qualifying or Solo: a fastest lap does not need a DNF)
          byHand = !!c && c.retiredBy === 'director',
          dnfText = byHand ? `DNF · lap ${eng.lapsOf(eng.cars[eng.cars.indexOf(c)] || c)}` : '';
        x.more.hidden = !(on && c && !c.done && !c.dq);
        x.undo.hidden = !(on && byHand);
        x.dnf.hidden = !byHand;
        if (x.dnf.textContent !== dnfText && byHand) x.dnf.textContent = dnfText;
        x.card.classList.toggle('trk-out', byHand);
        const lcCard = x.card.closest ? x.card.closest('.lc-card') : null; // (on the Race Deck the lane card around it dims too)
        if (lcCard) lcCard.classList.toggle('trk-out', byHand);
        x.ret.hidden = x.more.hidden && x.undo.hidden && x.dnf.hidden;
        if (x.more.hidden) x.closeMenu();
      }
    );
    {
      const w = hwWarnEl,
        t = ['finished', 'review'].includes(live.phase) || typeof unusedTimingText !== 'function' ? '' : unusedTimingText(state.settings);
      if (w && w.textContent !== t) {
        w.textContent = t;
        w.hidden = !t;
      }
    } // (connected timing hardware that is not the one in use counts nothing)
    ph('lane buttons');
    drawCalls();
    ph('calls');
    drawAdjust();
    ph('adjust pad');
    drawCards();
    ph('lane cards');
    if (live.penPanel) live.penPanel.update();
    if (live.tkPanel) live.tkPanel.update();
    if (live.bopPanel) live.bopPanel.update();
    if (live.wxPanel) live.wxPanel.update();
    if (live.tyPanel) live.tyPanel.update();
    if (live.psPanel) live.psPanel.update();
    if (live.enPanel) live.enPanel.update();
    if (live.pitPanel) live.pitPanel.update();
    if (live.systemPanel) {
      live.systemPanel.update();
      RaceSystems.lockControls(host, eng);
    }
    if (live.dmPanel) live.dmPanel.update();
    if (live.flPanel) live.flPanel.update();
    ph('panels');
    syncFolders();
    if (live.deck) live.deck.update();
    ph('folders');
    if (tokens && live.phase === 'running' && now() - (live.tkAt || -1e9) > 10000) persistTokens(true); // (the clocks that run: kept every ten seconds)
    ui('back').disabled = raceActive();
    ui('stopbtn').disabled = !(live.phase === 'running' || live.phase === 'paused' || live.phase === 'between');
    rxDraw(); // (SlotForge Grid: fuel, tyre changes and off-tracks of each car, the Race Director's ticks, the radio link)
    missDraw(); // (SlotForge Grid: the cars that are not counted)
    if (live.rc)
      rcDraw(); // (2.4.0: Race Control)
    else cuCardDraw(); // (SlotForge Grid, Carrera C20: the jump-start card on the classic race screen)
    alarmDraw(); // (ARC Pro: the banner of a lost link, over the race screen and the full-screen view)
    joinDraw(); // (SlotForge Grid, Carrera 3A: a car that hopped in, to name)
    if (live.afterTv && !['between', 'review', 'finished'].includes(live.phase)) live.afterTv = null; // (the next heat started: the second screen follows the race again)
    if (live.roShown === 'break') {
      if (live.phase !== 'between') roShow('');
      else roBreak();
    } else if (live.phase !== 'between' && ui('robackbreak') && !ui('robackbreak').hidden) ui('robackbreak').hidden = true; // (2.4.0: the break screen goes when the next heat starts)
    ph('buttons');
    share();
    ph('share');
  };
  // (how long a screen update takes is measured for the Performance line, only while it is shown: 1.60.0)
  live.repaintNow = () => {
    for (const ms of [0, 300]) setTimeout(roFit, ms); // (the window can have changed its size behind another tab; after the page of that tab is gone)
    update();
  }; // (audit 2026-11: app.js, when the Race tab is shown again)
  let updateDue = false; // (an update asked for the next frame: updateSoon)
  const update = () => {
    updateDue = false;
    // (2.5.2) no sleep while the race is on: from the start lights until it is saved or left (a break and the check of the results included)
    const awake = ['countdown', 'running', 'paused', 'between', 'review'].includes(live.phase) || !!live.saving || !!live.rescue; // (review: also while the results are saved, or wait for Retry)
    if (api.raceAwake && live.awake !== awake && live.alive !== false) {
      live.awake = awake;
      api.raceAwake(awake).catch(() => {});
    }
    const t0 = typeof PerfUI !== 'undefined' && PerfUI.active() ? performance.now() : -1;
    updateNow();
    if (t0 >= 0) PerfUI.noteUpdate(performance.now() - t0);
  };
  // (performance review) a device's crossing asks for an update in the next frame instead of at once: with 39 cars the crossings redrew the whole
  // screen many times a frame, on top of the 10 Hz timer. Crossings in one frame make one update; an update in between (the timer) takes them along
  const updateSoon = () => {
    if (updateDue) return;
    updateDue = true;
    const go = () => {
      if (updateDue && live.alive !== false) update();
      updateDue = false;
    };
    if (typeof requestAnimationFrame === 'function' && !document.hidden) requestAnimationFrame(go);
    else setTimeout(go, 16);
  };
  // the Adjust folder (1.13.0, a folder since 1.15.0): the pads of the Race Director page (penalty points, damage points, time, laps, championship points) on the Race tab; there while the race is waiting, running or paused
  const drawAdjust = () => {
    const p = live.adjPanel,
      f = ui('fd-adjust');
    if (!p || !f) return;
    const show = ['ready', 'running', 'paused', 'between'].includes(live.phase) && p.usable();
    f.hidden = !show;
    if (show) p.update();
  };
  // the lane cards (1.72.0): the folder is there when the race has something to adjust (pads, Balance of Power, failures or weather)
  const drawCards = () => {
    const p = live.lcPanel,
      f = ui('fd-director');
    if (!p || !f) return;
    p.update();
    const v = p.view();
    f.hidden = !(v && v.usable);
  };
  // the folders of the panels that decide themselves whether they have anything to show (Balance of Power, Damage, Weather, Endurance): when the panel is hidden, its folder goes too
  const syncFolders = () =>
    [
      ['bop', 'boppanel'],
      ['damage', 'dmpanel'],
      ['failures', 'flpanel'],
      ['weather', 'wxpanel'],
      ['endurance', 'enpanel']
    ].forEach(([f, pn]) => {
      const fd = ui('fd-' + f),
        pb = ui(pn);
      if (fd && pb) fd.hidden = !!pb.hidden;
    });
  // the calls that wait for the Race Director. The strip is only rebuilt when the calls change, so a button never changes under a finger.
  // (FS3) the call card of an automatic Safety Car, or of one the race suggests (safetycarui.ts)
  const scView = () => (typeof eng.scState === 'function' ? (eng.scState() as SF.SafetyCarView) : null);
  const scCard = () => {
    const v = scView();
    if (!rcOn || !v || typeof SafetyCarUi === 'undefined') return '';
    const ev = eng.events.filter((e: SF.RaceEvent) => e.type === 'scauto' || e.type === 'scsuggest').pop();
    return SafetyCarUi.cardHtml(v, {
      lanes: eng.cars.map((c: SF.Car) => c.lane),
      names: eng.cars.map((c: SF.Car) => c.driverName || ''),
      colors: eng.cars.map((c: SF.Car) => roColor(c.lane)),
      at: ev ? rcClock(eng.elapsed(ev.t)).replace(/\.\d$/, '') : '',
      C: Cars
    });
  };
  const drawCalls = () => {
    const all = eng.calls.filter((c: SF.RaceCall) => c.open),
      open = all.filter((c: SF.RaceCall) => !c.contact),
      sc = scCard(),
      // (race systems DP3) the contact cards: their key follows the cars' time off, known once both are back on the slot
      contacts = all.filter((c: SF.RaceCall) => c.contact).map((c: SF.RaceCall) => ({ c, info: PenaltyRules.contactInfo(eng, c) })),
      key =
        all.map((c: SF.RaceCall) => `${c.id}:${c.car}${eng.cars[c.car].dq ? 'd' : ''}`).join() +
        contacts
          .map((x: { info: ReturnType<typeof PenaltyRules.contactInfo> }) => (x.info ? `|${x.info.a.off}/${x.info.b.off}` : ''))
          .join('') +
        '|' +
        sc +
        // (review QA4) the call cards say what holds the field: they redraw when the Safety Car comes, goes or changes its pace
        '|' +
        (typeof SafetyCarUi !== 'undefined' ? SafetyCarUi.keyOf(scView()) : ''); // (a new heat starts counting again, so the car is part of the key too)
    if (key === live.callsKey) return;
    live.callsKey = key;
    ui('calls').hidden = !all.length && !sc;
    const contactCards = contacts
      .map(({ c, info }: { c: SF.RaceCall; info: ReturnType<typeof PenaltyRules.contactInfo> }) =>
        info
          ? RaceControl.contactHtml({
              id: c.id,
              at: rcClock(eng.elapsed(c.t)),
              apart: info.apart,
              lap: info.lap,
              points: info.points,
              a: { ...info.a, color: roColor(info.a.lane) },
              b: { ...info.b, color: roColor(info.b.lane) }
            })
          : ''
      )
      .join('');
    if (rcOn) {
      // (2.4.0, Race Control) a call as a decision: the lane in its colour, who called and when, and what the Race Director can do
      ui('calls').classList.add('rc-calls');
      ui('calls').innerHTML =
        RaceControl.callsHtml(
          open.map((c: SF.RaceCall) => {
            const car = eng.cars[c.car];
            return {
              id: c.id,
              lane: car.lane,
              name: car.driverName,
              color: roColor(car.lane),
              at: rcClock(eng.elapsed(c.t)).replace(/\.\d$/, ''),
              lap: c.lap ?? eng.lapsOf(car) + 1, // (review QA4: the lap it came on)
              dq: !!car.dq,
              // (SlotForge Grid) who called, the car, and what the cars do under its yellow
              by: c.by ? c.by.kind : '',
              ...(c.by && c.by.controller ? { controller: c.by.controller } : {}),
              car: car.carName || '',
              // (FS1) under the Safety Car the call says what holds the field (its pace, its lanes), not the plain yellow's
              effect:
                typeof SafetyCarUi !== 'undefined' && scView()?.out
                  ? 'the Safety Car holds the field: ' + SafetyCarUi.lineOf(scView())
                  : DeviceWords.yellowEffect(raceDevice, trackCall.yellow, setup)
            };
          }),
          { penalty: penCfg.on }
        ) +
        sc +
        contactCards;
      return;
    }
    ui('calls').innerHTML =
      (contactCards ? `<div class="rc-calls">${contactCards}</div>` : '') +
      (open.length
        ? '<strong>Calls</strong> ' +
          open
            .map((c: SF.RaceCall) => {
              const car = eng.cars[c.car];
              return `<span class="callitem">⚠ Car ${car.lane + 1} · ${esc(car.driverName)} called <button class="btn" data-call="dismiss" data-id="${c.id}">Dismiss</button>${penCfg.on && !car.dq ? ` <button class="btn danger" data-call="penalty" data-id="${c.id}">Penalty point</button>` : ''}</span>`;
            })
            .join('')
        : '');
  };
  // (FS3, FS4) the Safety Car's buttons: In this lap, Only a yellow, the Safety Car, Not now (a suggestion), the red flag of its card
  const scAct = (what: string | undefined) => {
    const t = now();
    const ok =
      what === 'in'
        ? !!eng.scInThisLap && eng.scInThisLap(t)
        : what === 'down'
          ? !!eng.scDown && eng.scDown(t)
          : what === 'up'
            ? !!eng.scUp && eng.scUp(t)
            : what === 'dismiss'
              ? !!eng.scDismiss && eng.scDismiss(t)
              : false;
    if (what === 'red') return void actions.red();
    if (ok) {
      syncPhase();
      update();
    }
  };
  ui('calls').onclick = (ev: MouseEvent & { target: Element }) => {
    const sc = ev.target.closest && ev.target.closest('[data-sc]');
    if (sc && sc.dataset && sc.dataset.sc) return void scAct(sc.dataset.sc);
    const b = ev.target.closest && ev.target.closest('[data-call]');
    if (!b) return;
    // (2.4.0) from Race Control: what happened, in words, goes with the decision, and racing resumes when it was the last call
    const note = ui('calls').querySelector(`[data-call-note="${b.dataset.id}"]`);
    const contact = ['contact-a', 'contact-b', 'incident'].includes(b.dataset.call); // (race systems DP3: a contact card's decision keeps the flag as it is)
    actions.callResolve(
      Number(b.dataset.id),
      b.dataset.call,
      rcOn || contact ? { note: note ? note.value : '', resume: rcOn && !contact } : undefined
    );
  };
  const drawOverall = () => {
    if (!heats) return;
    drawHeatList();
    ui('overall').innerHTML = heat
      .overall()
      .map(
        (
          o: SF.HeatOverallRow
        ) => `<tr><td>${o.pos}</td><td>${esc(o.asTeam ? o.teamName : o.driverName)}</td><td class="num">${o.heats}</td><td class="num">${o.laps}</td>
      <td class="num">${setup.resultBy === 'points' ? o.points : ''}</td>${scoreCol ? `<td class="num">${esc(Heats.scoreText(o, heat.scoring, { finalMode: fmode.finalMode, byPoints: byPts, unit: dUnit }))}</td>` : ''}${finalsOn ? `<td>${esc(Heats.finalCell(o))}</td>` : ''}<td class="num">${RaceEngine.fmtTime(o.best)}</td></tr>`
      )
      .join('');
  };

  // the heat list: every heat with its drivers by car slot ("Car 1: Alex"), how it went and what it gave. The heat that is racing (or is next) is marked. Only drawn again when something in it changed.
  const heatListOf = () =>
    Heats.listOf(heat, people, { live: ['countdown', 'running', 'paused', 'review'].includes(live.phase), labels: r.labels }).map(
      (x: SF.HeatListEntry, k) => {
        const ck = (heat.results[k] || {}).checked;
        return {
          ...x,
          reruns: ck ? ck.reruns || 0 : (live.reruns[k] || []).length,
          changes: ck ? (ck.changes || []).length : 0,
          again: live.rerunAt === k && x.state === 'next'
        };
      }
    ); // (2.4.0: how often a race was run again, the changes of its review, and the race that is run again next)
  const drawHeatList = () => {
    if (!heats || !ui('heatlist')) return;
    drawHeatNext();
    const list = heatListOf(),
      sig = JSON.stringify(
        list.map(x => [
          x.state,
          x.reruns,
          x.again,
          x.changes,
          x.drivers.map(d => [d.p, d.lane]),
          x.rows.map(y => [y.participant, y.pos, y.points, y.tm, y.fin, y.laps])
        ])
      );
    if (sig === live.heatListSig) return;
    live.heatListSig = sig;
    const STATE = { done: 'Done', current: 'Racing now', next: 'Next', later: '' },
      tmOn = !!heat.scoring.byTime;
    ui('heatlist').innerHTML =
      `<table class="fields hl"><thead><tr><th>${shootout ? 'Round' : 'Heat'}</th><th>Drivers by car</th><th>${shootout ? 'Fastest' : 'Winner'}</th><th>${shootout ? 'Best laps' : byPts ? 'Points' : tmOn ? 'Times' : 'Laps'}</th>${byPts || tmOn ? '<th>Laps</th>' : ''}</tr></thead><tbody>${list
        .map(x => {
          const lanes =
            x.drivers
              .map(
                d =>
                  `<span class="hl-lane"${Number.isInteger(d.lane) ? ` style="--c:${esc(HomeStats.laneColor(layout, d.lane!))}"` : ''}>${Number.isInteger(d.lane) ? 'Car ' + (d.lane! + 1) + ': ' : ''}${esc(d.name)}</span>`
              )
              .join('') || '<span class="muted">decided after the heats</span>';
          const res = x.rows
            .map(
              y =>
                `${esc(y.pos)}. ${esc(y.name)} ${esc(shootout ? (Number.isFinite(y.best) ? RaceEngine.fmtTime(y.best!) : 'no lap') : byPts ? y.points || 0 : tmOn ? Heats.rowFigure(y, { time: true }) || y.laps + ' laps' : y.laps + (y.laps === 1 ? ' lap' : ' laps'))}`
            )
            .join(' · ');
          return `<tr class="hl-${x.state}"${x.state === 'current' || x.state === 'next' ? ' aria-current="step"' : ''}><td>${esc(x.name)}${x.label ? ` <span class="muted">${esc(x.label)}</span>` : ''}${x.again ? ' <span class="hl-tag hl-again">Run again</span>' : (STATE as Record<string, string>)[x.state] ? ` <span class="hl-tag">${(STATE as Record<string, string>)[x.state]}</span>` : ''}${x.state === 'done' && x.reruns ? ` <span class="hl-tag hl-again">${x.reruns === 1 ? 'Run twice' : 'Run ' + (x.reruns + 1) + ' times'}</span>` : ''}</td><td>${lanes}</td><td>${x.winner ? esc(x.winner.name) : ''}</td><td>${res}</td>${byPts || tmOn ? `<td>${x.rows.map(y => esc(y.laps)).join(' · ')}</td>` : ''}</tr>`;
        })
        .join('')}</tbody></table>`;
  };
  // (2.4.0, SlotForgeRestyle.md "Heat Board") the heat that is next, on top while the race waits for it: its name, its drivers by car slot, and Start
  // Swap Seats (2.5.0): the car of the lane stays, the driver changes: the car, who gets in, and who drove it in the heat before
  const seatOf = (d: SF.HeatListDriver) => {
    const car = Number.isInteger(d.lane) && laneCars![d.lane!] ? laneCars![d.lane!].carName : '',
      last = heat.results.length ? heat.results[heat.results.length - 1].rows.find((y: SF.HeatResultRow) => y.lane === d.lane) : null;
    return { car, was: last && last.driverName && last.driverName !== d.name ? last.driverName : '' };
  };
  const seatText = (d: SF.HeatListDriver) => {
    const { car, was } = seatOf(d);
    return `<span class="hn-seat"><small>${esc(car || 'Car of the slot')}</small><b>${esc(d.name)}</b>${was ? `<small class="hn-was">after ${esc(was)}</small>` : ''}</span>`;
  };
  const drawHeatNext = () => {
    const box = ui('heatnext');
    if (!heats || !box) return;
    const nx = ['ready', 'between'].includes(live.phase) ? heatListOf().find(x => x.state === 'next') : null,
      key = nx ? JSON.stringify([live.phase, nx.name, nx.again, nx.drivers.map(d => [d.p, d.lane, d.name])]) : '';
    if (key === live.heatNextKey) return;
    live.heatNextKey = key;
    box.hidden = !nx;
    if (!nx) {
      box.innerHTML = '';
      return;
    }
    const done = heatListOf().filter(x => x.state === 'done').length,
      total = heatListOf().length;
    box.innerHTML = `<div class="hn-head"><span class="hn-k">${live.phase === 'ready' ? 'First up' : 'Next up'}${nx.again ? ' · run again' : ''} · ${done} of ${total} done</span><b>${esc(nx.name)}${nx.label ? ` <small>${esc(nx.label)}</small>` : ''}</b></div><div class="hn-lanes">${
      nx.drivers
        .map(
          d =>
            `<span class="hn-lane${laneCars ? ' seat' : ''}"${Number.isInteger(d.lane) ? ` style="--c:${esc(HomeStats.laneColor(layout, d.lane!))}"` : ''}><i>${Number.isInteger(d.lane) ? d.lane! + 1 : '–'}</i>${laneCars ? seatText(d) : esc(d.name)}</span>`
        )
        .join('') || '<span class="muted">No drivers.</span>'
    }</div><div class="hn-go"><button type="button" class="btn primary" data-hn="start">Start ${esc(nx.name.replace(/^Heat/, 'heat').replace(/^Final/, 'final'))}</button><span class="muted"><kbd>Space</kbd> starts it too</span></div>`;
  };
  if (heats && ui('heatnext'))
    ui('heatnext').onclick = (ev: MouseEvent & { target: Element }) => {
      const b = ev.target.closest && ev.target.closest('[data-hn="start"]');
      if (b && (live.phase === 'ready' || live.phase === 'between')) actions.start();
    };
  if (heats && ui('heatprint'))
    ui('heatprint').onclick = () => {
      const say = (t: string) => {
          ui('heatprintmsg').textContent = t;
        },
        byTm = !!heat.scoring.byTime;
      say('Making the PDF...');
      api
        .exportPdf(
          Report.heatSheetHtml({
            mono: state.settings.pdfMode === 'mono',
            title: `${setup.name}: heat list`,
            subtitle: `${r.track.name} · ${heat.count} ${heat.count === 1 ? 'heat' : 'heats'}${finalsOn ? finalsNote : ''}`,
            list: heatListOf(),
            lanes,
            points: byPts,
            time: byTm
          }),
          `${setup.name} heat list.pdf`.replace(/[\\/:*?"<>|]/g, '-')
        )
        .then(
          res => say(res.saved ? 'Saved to ' + res.path : 'Export cancelled.'),
          (x: Error) => say('Could not make the PDF: ' + x.message)
        );
    };

  // ---- crossings, simulated cars ----
  // measurement: the lap time the device measured. → (review) false when the race took no crossing: not running, a lane nobody paid for, or one
  // the engine rejected (a double count under the minimum lap, a held car ...); a car's first crossing, which starts its timing, is taken
  // (performance review) soon: a timing device's crossing, drawn in the next frame with the others of that frame (updateSoon); a key or a button
  // is drawn at once
  const crossCar = (i: number, at?: number, measurement?: SF.CrossOptions, soon = false): boolean => {
    const redraw = soon ? updateSoon : update;
    if (live.phase !== 'running') return false;
    const c = eng.cars[i],
      tAt = at !== undefined ? at : now();
    const tokenT = tokens ? eng.elapsed(tAt) : 0,
      lateLap = !!tokens && tokens.stateOf(c.lane, tokenT) === 'out'; // after the paid time is up a lap is kept, but does not count
    if (tokens && tokens.stateOf(c.lane, tokenT) === 'idle') return false; // a lane nobody paid for: the crossing is ignored
    const before = c.laps.length,
      wasStarted = !!c.started;
    if (!eng.cross(i, tAt, measurement)) {
      if (eng.status === 'finished') engineFinished();
      else redraw();
      return !wasStarted && !!c.started;
    } // a car out of fuel may retire or not count
    const time = c.laps[c.laps.length - 1],
      slow = c.bad[c.bad.length - 1];
    if (tokens) {
      tokens.lap(c.lane, time, tokenT, slow);
      if (lateLap) eng.setInvalid(i, c.laps.length - 1, true);
      if (!lateLap && c.invalid.includes(c.laps.length - 1)) tokens.fixLap(c.lane, c.laps.length - 1, { invalid: true });
      persistTokens(false);
    }
    LapHighlights.record(c, before, live, base, now());
    if (eng.status === 'finished') engineFinished();
    else redraw();
    return true;
  };
  // a car goes into the pit lane, and later leaves it. Without a device the Pit button is also the line (the crossing counts as a lap); a device
  // counts the laps itself, so going into the pit lane is no crossing
  const blockCar = (i: number) => {
    if (live.phase === 'running') {
      const car = eng.cars[i],
        before = car?.laps.length;
      if (live.device) eng.block(i, now(), true);
      else eng.block(i, now());
      if (car) LapHighlights.record(car, before, live, base, now());
      if (eng.status === 'finished') engineFinished();
      else update();
    }
  };
  const unblockCar = (i: number, at?: number) => {
    eng.unblock(i, at !== undefined ? Math.min(at, now()) : now());
    update();
  }; // (at: when a sensor says the car has gone, which is a little earlier than now)
  const togglePit = (lane: number) => {
    if (tokens) return;
    /* (a token session has no pit: a crossing that way would count for the engine, not for the stint) */ const i = eng.cars.findIndex(
      (c: SF.Car) => c.lane === lane
    );
    if (i < 0) return;
    if (eng.cars[i].pitHold) {
      actions.pitRelease(lane, false);
      return;
    }
    if (eng.cfg.pitControl && eng.cars[i].pitRearm && eng.cars[i].pitSensor == null) eng.pitSensor(i, false, now());
    if (eng.cars[i].blockAt !== null) unblockCar(i);
    else blockCar(i);
  };
  const crossLane = (lane: number) => {
    const i = slotIndex(lane);
    if (i < 0) return;
    const c0 = eng.cars[i],
      before = c0.laps.length,
      // (the marks a crossing uses up, so taking the lap back gives them back: the next lap is an out lap, spans the red flag or the pause, as it was)
      marks = { outlap: c0.outlap, redInterrupted: c0.redInterrupted, resumed: c0.resumed, pausedLap: c0.pausedLap };
    crossCar(i);
    // (2.5.2) a lap counted by hand (the Lap button or its key) can be taken back with Ctrl + Shift + the lane's number, while it is the car's latest lap
    if (c0.laps.length > before) (live.handLast = live.handLast || {})[lane] = { car: c0, n: c0.laps.length - 1, marks };
  };
  const undoHandLap = (lane: number) => {
    if (!['running', 'paused'].includes(live.phase)) return;
    const h = (live.handLast || {})[lane],
      i = h ? eng.cars.indexOf(h.car) : -1,
      c = eng.cars[i];
    if (!c || c.done || h.n !== c.laps.length - 1) {
      ui('msg').textContent = `Car ${lane + 1}: no lap counted by hand to take back (only the latest lap of the car, while it is racing).`;
      return;
    }
    const gone = c.laps[h.n];
    // (review: as the lap fix of the race does it: the Time Token stint, the best laps of the screens)
    if (!lapFix({ op: 'removelap', car: i, lap: h.n, recalc: true })) return;
    c.last -= gone; // (its next lap is timed from the crossing before the one taken back)
    Object.entries(h.marks || {}).forEach(([k, v]) => {
      if (v === undefined) delete c[k];
      else c[k] = v;
    });
    delete live.handLast[lane];
    eng.logEvent && eng.logEvent('lapundone', i, now(), { lap: h.n + 1, by: 'hand' });
    ui('msg').textContent =
      `Car ${lane + 1}: lap ${h.n + 1} (counted by hand) taken back. Fuel, tyre wear and penalty points of that lap stay as they were.`;
    checkpoint(true);
    update();
  };
  const simulate = (i: number) => {
    const pace = (4200 + Math.random() * 1800) / speed;
    // how long a simulated car stays in the pit: until the tank is full (the hold time is real time; the rest follows the test speed)
    const stayOf = () => {
      const c = eng.cars[i],
        fx = eng.factorsOf(i);
      /* (Balance of Power and the weather change the use, the refuelling speed and the tank) */ return (
        pitMs + 100 + (((eng.tankOf(i) - c.fuel) / (fuelCfg.rate * fx.rate || 1)) * 1000 + 300) / speed
      );
    };
    const leave = () => {
      live.sim[i] = setTimeout(() => {
        unblockCar(i);
        next();
      }, stayOf());
    };
    const next = () => {
      if (live.phase !== 'running' || eng.cars[i].done) return;
      live.sim[i] = setTimeout(
        () => {
          const c = eng.cars[i];
          const fx = eng.factorsOf(i);
          if (((fuelCfg.on && c.fuel <= fuelCfg.perLap * fx.use * 1.5) || (eng.weather && eng.wxOf(i)!.need)) && c.blockAt === null) {
            // low on fuel, or on the wrong tyres for the weather: the simulated car pits, stays until the tank is full
            blockCar(i);
            leave();
          } else {
            crossCar(i);
            next();
          }
        },
        pace + ((Math.random() - 0.5) * 700) / speed
      );
    };
    if (eng.cars[i].blockAt !== null)
      leave(); // (a pause stopped the timer of a car that was in the pit: after the pause it still drives off)
    else next();
  };
  const startSim = () => {
    if (ui('sim').checked) eng.cars.forEach((_: SF.Car, i: number) => simulate(i));
  };
  // keep the page's phase in step with the engine after a pause, resume or red flag
  const syncPhase = () => {
    if (eng.status === 'paused' && live.phase === 'running') {
      live.phase = 'paused';
      live.sim.forEach(clearTimeout);
    } else if (eng.status === 'running' && live.phase === 'paused') {
      live.phase = 'running';
      startSim();
    }
    update();
  };

  // pit stops and penalty points of a car, saved with the standings (a heat race adds up what every heat brought)
  const pitFigures = (c: SF.Car) => ({ pits: c.pits.length, pitTime: c.pits.reduce((a: number, p: SF.LastPit) => a + p.duration, 0) });
  const hasPits = (c: SF.Car) => fuelCfg.on || c.pits.length > 0;
  // A compact audit trail goes with the saved result only if somebody changed a system while this race was live.
  // The engine's full event log still powers live screens and resume; results need just these deliberate controls.
  const systemChanges = () =>
    (eng.events || [])
      .filter((e: SF.RaceEvent) => e.type === 'systemtoggle')
      .map((e: SF.RaceEvent) => ({ system: e.system, enabled: !!e.enabled, at: e.at }));
  const { bestByOf, driversOf, enDist, lapRows, stintsOf } = raceSavedRows({ drivers, enduCfg, nameOf, r });

  // (2.4.0) the race that is reviewed, for the review: its name, which one of how many, what comes after it, how many races are saved, how often it was run before
  const rvHeat = () => {
    if (!heats) return null;
    const list = heatListOf(),
      k = heat.idx;
    return {
      name: heat.raceName(k),
      no: k + 1,
      total: list.length,
      final: heat.isFinal(),
      next: !live.stopping && list[k + 1] ? list[k + 1].name : null,
      done: heat.results.length,
      rerun: (live.reruns[k] || []).length
    };
  };
  // a heat (or the single race) has ended: the Race Director reviews the result before it is saved
  function engineFinished() {
    if (live.phase !== 'running' && live.phase !== 'paused') return;
    clearInterval(live.timers);
    live.sim.forEach(clearTimeout);
    if (tokens) return finishTokens(); // (the stints are checked in their own review)
    live.rvChanges = Array.isArray(live.rvRestore) ? live.rvRestore : []; // (a race that came back in its review keeps the changes made before)
    live.rvRestore = null;
    live.phase = 'review';
    power(false); // (audit 2026-11: the track power is off after the finish with every interface, as Parallel and Plugin already did)
    ui('msg').textContent = ['The race is over. Check the final results, then press Finalize.', DeviceWords.closeFinish(eng)]
      .filter(Boolean)
      .join(' ');
    update();
    if (state.autoFinalize) finalize(); // only the automated tests skip the review
  }
  const reviewCommand = (c: any) => {
    // any: untrusted IPC payload, checked below
    if (!c || typeof c !== 'object') return;
    if (live.phase === 'running' || live.phase === 'paused') {
      lapFix(c);
      return;
    } // during the race: laps only
    if (live.phase !== 'review') return;
    if (c.op === 'finalize') return tokens ? finalizeTokens() : finalize();
    if (c.op === 'discard') return tokens ? discardTokens() : discardAll();
    if (tokens) return tokenReview(c);
    if (c.op === 'rerun') return heats ? rerunHeat() : undefined;
    if (c.op === 'undo') Review.undo(eng, live.rvChanges);
    else Review.record(eng, c, live.rvChanges); // (2.4.0: every change is listed in the review, with what it did to the place)
    recomputeBests();
    checkpoint(true); // (audit 2026-11: every change of the review is kept for recovery, also one made within 2 s of the last save)
    update();
  };
  // The break between two races: a countdown (when the race setup has a break), and then either the lights start by themselves or the race waits for Start.
  // Space (Start) at any moment ends the break and starts the next race; Stop ends the race. (Phase 6: a final no longer waits for lane choices: its drivers take the cars in the order of the heat result.)
  const lc = (n: string) =>
    n
      .replace(/^Heat/, 'heat')
      .replace(/^Final/, 'final')
      .replace(/^Round/, 'round'); // "Heat 2" -> "heat 2", "Final A" -> "final A" (inside a sentence)
  const betweenMsg = () => {
    if (live.rerunAt === heat.idx) {
      const again = heat.raceName(heat.idx);
      if (!brk.seconds || live.breakLeft <= 0) return `${again} runs again. Press Space to start it.`;
      return `${again} runs again. It starts ${brk.auto ? 'by itself' : 'when you press Space'} in ${Heats.clock(live.breakLeft)}${brk.auto ? ' (Space starts it now)' : ' or after the break'}.`;
    }
    const done = heat.raceName(heat.idx - 1),
      next = heat.raceName(heat.idx),
      isFinal = heat.isFinal();
    if (!brk.seconds) return `${done} finished. Press Space for ${isFinal ? lc(next) : shootout ? lc(next) : 'the next heat'}.`;
    if (live.breakLeft > 0)
      return `${done} finished. ${next} starts ${brk.auto ? 'by itself' : 'when you press Space'} in ${Heats.clock(live.breakLeft)}${brk.auto ? ' (Space starts it now)' : ' or after the break'}.`;
    return `The break is over. Press Space for ${lc(next)}.`;
  };
  function stopBreak() {
    clearInterval(live.breakTimer);
    live.breakTimer = null;
    live.breakLeft = 0;
  }
  function startBreak() {
    stopBreak();
    if (!brk.seconds) {
      ui('msg').textContent = betweenMsg();
      return;
    }
    const end = now() + (brk.seconds * 1000) / speed,
      left = () => Math.max(0, Math.ceil(((end - now()) * speed) / 1000));
    live.breakLeft = left();
    ui('msg').textContent = betweenMsg();
    live.breakTimer = setInterval(
      () => {
        if (live.phase !== 'between') return stopBreak();
        const l = left();
        if (l === live.breakLeft) return;
        if (l === 0 && dialogOpen()) return; // (audit 2026-11: the heat does not start by itself under an open question, such as "Stop the race now?")
        live.breakLeft = l;
        const go = l === 0 && brk.auto;
        ui('msg').textContent = go ? `${heat.raceName(heat.idx)} is starting.` : betweenMsg();
        roCount();
        update();
        if (l === 0) {
          clearInterval(live.breakTimer);
          live.breakTimer = null;
          if (go) actions.start();
        }
      },
      100 / Math.min(speed, 10)
    );
  }
  // the next race built again (a team's driver was chosen), so the grid, the widgets and the other screens show who drives
  const regrid = () => {
    eng = mk(seated(heat.entries()));
    live.ann = mkAnn();
    live.flash = new Map();
    live.tpKey = null;
    try {
      live.ann.observe(eng, { phase: live.phase === 'between' ? 'between' : live.phase, now: now(), heat: heatNow() });
    } catch (x) {
      /* (the new announcer is told the race is waiting, and what it would say is thrown away: "next final A" was said already, once) */
    }
    shareStatic(true); // (follow-up audit: the same heat: a phone command on its way still counts)
    if (live.phase === 'between') ui('msg').textContent = betweenMsg();
    update();
  };
  // ---- teams as participants: who drives the next heat (when the Race Director chooses), and a warning when a team has no free driver ----
  const drawTeamPick = () => {
    const box = ui('teampick'),
      ps = byTeam && (live.phase === 'between' || live.phase === 'ready') ? nextParticipants() : [];
    if (!ps.length || !(setup.teamDriver === 'chosen' || teamNote)) {
      if (live.tpKey) {
        box.innerHTML = '';
        live.tpKey = null;
      }
      box.hidden = true;
      return;
    }
    const key = JSON.stringify([heat.idx, ps.map((p: number) => people[p].driverId), teamNote, setup.teamDriver]);
    box.hidden = false;
    if (key === live.tpKey) return; // (only when something changed: a choice never changes under a finger)
    live.tpKey = key;
    const entries = heat.entries(),
      laneOf = (p: number) => {
        const e = entries.find((x: { participant?: number; lane: number }) => x.participant === p);
        return e && !heat.isFinal() ? 'Car ' + (e.lane + 1) + ' · ' : '';
      };
    const taken = (id: string, p: number) => ps.some((q: number) => q !== p && people[q].driverId === id);
    box.innerHTML = `<strong>${esc(heat.raceName(heat.idx))}: who drives?</strong>
      ${teamNote ? `<p class="hint2 hpwarn" role="alert">${esc(teamNote)}</p>` : ''}
      ${
        setup.teamDriver === 'chosen'
          ? `<p class="hint2">Choose the driver of every team. The one whose turn it is, is suggested. A driver who is in two teams can drive for one of them in a heat.</p>` +
            ps
              .map(
                (p: number) =>
                  `<p><label>${esc(laneOf(p))}${esc(people[p].teamName || 'Team')} <select data-tp="${p}" aria-label="Driver for ${esc(people[p].teamName || 'team ' + (p + 1))}">${people[
                    p
                  ].teamDrivers
                    .map((id: string) => {
                      const d = find(drivers, id);
                      return `<option value="${esc(id)}"${id === people[p].driverId ? ' selected' : ''}${taken(id, p) ? ' disabled' : ''}>${esc(d ? titleOf('drivers', d) : '?')}${taken(id, p) ? ' (drives for another team)' : ''}</option>`;
                    })
                    .join('')}</select></label></p>`
              )
              .join('')
          : ''
      }`;
  };
  ui('teampick').onchange = (ev: Event & { target: HTMLSelectElement }) => {
    const t = ev.target;
    if (!t || !t.dataset || t.dataset.tp === undefined || !byTeam || !['between', 'ready'].includes(live.phase)) return;
    const p = Number(t.dataset.tp);
    if (!people[p] || !(people[p].teamDrivers || []).includes(t.value)) return;
    (teamChosen as Record<number, string>)[p] = t.value;
    assignDrivers();
    regrid();
  }; // (only a driver of the team can be chosen)
  // Back from the director's final check to the race page, which says what was saved (resetting only the flag left that page hidden and the screen blank).
  function closeReview() {
    ui('review').innerHTML = '';
    ui('review').hidden = true;
    ui('finishreview').hidden = true;
    ui('raceactive').hidden = false;
    live.reviewShown = false;
    live.rvHtml = '';
  }
  function finalize() {
    if (live.phase !== 'review') return;
    closeReview();
    if (heats) {
      const raceNo = heat.idx + 1,
        date = new Date().toISOString(),
        fin = heat.isFinal() ? heat.raceName(heat.idx).slice(6) : '';
      if (eng.rivals?.length) (live.rivalHeats || (live.rivalHeats = [])).push({ heat: heat.idx + 1, rivals: VirtualRival.summary(eng) });
      live.roBefore = heat.results.length ? new Map(heat.overall().map((o: SF.HeatOverallRow) => [o.participant, o.pos])) : null; // (the places before this heat: the arrows of the break)
      const res = heat.record(eng);
      const reruns = (live.reruns[raceNo - 1] || []).length;
      if (live.rvChanges.length || reruns) res.checked = { ...(reruns ? { reruns } : {}), changes: Review.keepChanges(live.rvChanges) }; // (2.4.0: what the review changed, and how often it was run again)
      live.rvChanges = [];
      live.rerunAt = -1;
      try {
        (res.rows || []).forEach((row: SF.HeatResultRow) => {
          if (Number.isFinite(row.points)) {
            const c = eng.cars.find((c: SF.Car) => c.participant === row.participant);
            if (c)
              Sound.say(audioSet, 'heatpoints', {
                ...audioCommon(),
                driver: c.driverName,
                name: c.driverName,
                heatpoints: row.points,
                lane: c.lane + 1,
                carno: c.lane + 1
              });
          }
        });
      } catch (audioError) {
        /* Audio never changes a heat result. */
      }
      res.rulesSnapshot = eng.rulesSnapshot();
      const changes = systemChanges();
      if (changes.length) res.systemChanges = changes;
      eng.cars.forEach((c: SF.Car) => {
        // what a leaderboard that counts over all heats remembers of this heat: the lap times that count (the average and the median are made of them) and the metres
        live.memoBy.set(c.participant, RaceEngine.memoStep(live.memoBy.get(c.participant), c, metresOf(c)));
      });
      eng.cars.forEach((c: SF.Car) => {
        const a = live.extraBy.get(c.participant) || { pits: 0, pitTime: 0, has: false, pen: 0 },
          p = pitFigures(c);
        live.extraBy.set(c.participant, {
          pits: a.pits + p.pits,
          pitTime: a.pitTime + p.pitTime,
          has: a.has || hasPits(c),
          pen: a.pen + (c.points || 0)
        });
      });
      eng.cars.forEach((c: SF.Car, k: number) => {
        // the tyre stints of this heat (every heat starts on fresh tyres): added to what the car has from the heats before
        const t = eng.twStintsOf ? eng.twStintsOf(k) : null;
        if (!t) return;
        const a = live.tyreBy.get(c.participant) || {
          unit: t.unit,
          warn: t.warn,
          crit: t.crit,
          stints: [],
          stops: 0,
          ms: 0,
          worn: 0,
          last: ''
        };
        live.tyreBy.set(c.participant, {
          ...a,
          stints: [...a.stints, ...t.stints.map((q: SF.TyreStint) => ({ ...q, heat: raceNo, ...(fin ? { final: fin } : {}) }))],
          stops: a.stops + t.stops,
          ms: a.ms + t.ms,
          worn: a.worn + t.worn,
          last: t.last
        });
      });
      eng.paddockReview?.((c: SF.Car, n: number) => (c.en ? Endurance.driverAtLap(c.en, n) : c.driverId));
      eng.cars.forEach((c: SF.Car) => live.laps.push(...lapRows(c, date, { heat: raceNo, ...(fin ? { final: fin } : {}) })));
      eng.cars.forEach((c: SF.Car) => {
        if (c.en)
          live.stintBy.set(c.participant, [
            ...(live.stintBy.get(c.participant) || []),
            ...stintsOf(c).map((q: SF.SavedStint) => ({ ...q, heat: raceNo, ...(fin ? { final: fin } : {}) }))
          ]);
      }); // (the stints of every heat, for the result)
      live.priorBy = new Map(live.bestBy);
      live.priorAll = live.bestAll;
      live.priorAllName = live.bestAllName; // (the next race starts from what this one has set)
      res.rows.forEach((x: SF.HeatResultRow) => {
        // the name of a row: the driver; of a team that races as a team: "Team (driver)", and who drove
        const pp = people[x.participant],
          car = eng.cars.find((c: SF.Car) => c.participant === x.participant),
          sts = car && car.en ? stintsOf(car) : null; // (an Endurance Race: the drivers swapped, so more than one drove)
        if (pp.asTeam) {
          const drove = sts
              ? sts.map((q: SF.SavedStint) => q.driverId).filter((id: string, i: number, a: string[]) => id && a.indexOf(id) === i)
              : [pp.driverId],
            names = sts
              ? drove
                  .map((id: string) => nameOf('drivers', drivers, id))
                  .filter(Boolean)
                  .join(', ')
              : pp.driverName;
          teamHist[x.participant].push(...drove);
          x.driverName = names ? `${pp.teamName} (${names})` : pp.teamName;
          x.by = names;
          x.driverId = sts ? '' : pp.driverId;
          x.teamId = pp.teamId || '';
          if (sts) x.stints = sts.map((q: SF.SavedStint) => ({ driverId: q.driverId, driverName: q.driverName, laps: q.laps, ms: q.ms }));
        } else {
          x.driverName = pp.driverName;
          if (pp.teamId) {
            x.teamId = pp.teamId;
            x.teamName = pp.teamName;
          }
        }
      });
      Object.keys(teamChosen).forEach(k => {
        delete (teamChosen as Record<string, string>)[k];
      }); // (what was chosen was for that heat)
      drawOverall();
      if (heat.hasNext() && !live.stopping) {
        assignDrivers();
        live.phase = 'between';
        live.prevEng = eng; // (BC2: the heat that is done, for the Carrera BoP card of the break)
        live.cuBop = null;
        eng = mk(seated(heat.entries()));
        startBreak(); // (a final: the grid shows the lanes in the order of the heat result until the drivers have chosen)
        live.ann = mkAnn();
        live.flash = new Map();
        live.cpAt = undefined;
        shareStatic();
        update();
        if (typeof RaceOver !== 'undefined') {
          roBreak(true);
          roShow('break');
        } // (2.4.0: the break between two heats, a screen of its own)
        return; // (cpAt: the heat that is done is kept at once)
      }
    }
    finishAll();
  }

  // (2.4.0, SlotForgeRestyle.md "Finalize Review") Run this heat again: nothing of this run is saved, the same grid comes back and the race waits for it as in a break.
  // The races already finalized stay; the result counts only the run that is finalized. The run that was set aside is remembered in words, for the break and the result.
  function rerunHeat() {
    if (!heats || live.phase !== 'review') return;
    const k = heat.idx,
      st = eng.standings(),
      lead = st[0],
      gapOf = (x: SF.RaceStanding) => {
        const behind = eng.lapsOf(lead.car) - eng.lapsOf(x.car);
        return behind > 0
          ? `+${behind} ${behind === 1 ? 'lap' : 'laps'}`
          : '+' + RaceEngine.fmtTime(Math.max(0, eng.timeOf(x.car) - eng.timeOf(lead.car))) + ' s';
      };
    const result = lead
      ? [
          shootout ? `fastest: ${lead.car.driverName}` : `${lead.car.driverName} won`,
          ...st.slice(1, 3).map((x: SF.RaceStanding) => `${x.car.driverName} ${x.car.dq ? 'DQ' : gapOf(x)}`)
        ].join(' · ')
      : 'no laps';
    (live.reruns[k] || (live.reruns[k] = [])).push({ at: new Date().toISOString(), result, changes: live.rvChanges.length });
    live.rvChanges = [];
    live.rerunAt = k;
    closeReview();
    Review.reset();
    live.phase = 'between';
    eng = mk(seated(heat.entries()));
    recomputeBests(); // (2.4.0 review: the laps of the run that was set aside are no bests or records any more)
    live.ann = mkAnn();
    live.flash = new Map();
    live.cpAt = undefined;
    startBreak();
    shareStatic();
    checkpoint(true);
    update();
    if (typeof RaceOver !== 'undefined') {
      roBreak(true);
      roShow('break');
    }
  }
  // "Delete all data": the race ends and nothing is saved (in a heat race that includes the earlier heats)
  async function discardAll() {
    if (live.phase !== 'review') return;
    closeReview();
    live.laps = [];
    endCall(); // (2.4.0 review)
    live.phase = 'finished';
    clearInterval(live.timers);
    stopBreak();
    live.sim.forEach(clearTimeout);
    document.removeEventListener('keydown', live.key);
    if (!(await clearCheckpoint())) return;
    ui('msg').textContent = resourceState
      ? 'Race results deleted. Consumed resources remain spent.'
      : 'The race was deleted. Nothing was saved.';
    update();
    // (2.4.0) nothing is left to look at: back to Home, which says what happened
    state.homeMsg = ui('msg').textContent;
    state.homeMsgAt = Date.now();
    state.tab = 'home';
    render();
  }

  // ---- (2.4.0, SlotForgeRestyle.md "Race Control") the bar on top of the race page (racecontrol.js): the state in words with the colour of its flag,
  // the clock, the controls whatever the layout has, the timing status and Tools (the tool bar of before, in a menu); the order as a timing tower;
  // the race screen as a monitor at a size you choose. A Time Token Session keeps its tool bar.
  function rcInit() {
    const bar = ui('rcbar');
    if (!bar || typeof RaceControl === 'undefined') return;
    bar.innerHTML = RaceControl.shell(`${setup.name || ''} · ${limitFull} · ${r!.track.name}`);
    const menu = bar.querySelector('[data-rc-menu]'),
      tools = host.querySelector('#raceactive .rt-tools');
    if (menu && tools) menu.appendChild(tools);
    const msg = ui('msg'),
      slot = bar.querySelector('[data-rc-msg]');
    if (msg && slot) slot.appendChild(msg);
    const tm = ui('tmstatus'),
      pills = bar.querySelector('.rc-more');
    if (tm && pills) pills.insertBefore(tm, pills.firstChild);
    if (ui('calls') && ui('rcrow')) ui('rcrow').before(ui('calls')); // (a call that waits comes first, right under the bar)
    if (ui('rcghost'))
      ui('rcghost').onclick = (ev: MouseEvent & { target: Element }) => {
        if (ev.target.closest && ev.target.closest('[data-ghosthow]')) ghostHowTo();
        const cc = ev.target.closest && (ev.target.closest('[data-cuclass]') as HTMLButtonElement | null);
        if (cc && !cc.disabled) void cuClassGo(cc.dataset.cuclass === 'keep');
        // (SlotForge Grid, Carrera C20) the jump-start card: the car the Control Unit's lamp named
        const j = ev.target.closest && ev.target.closest('[data-cu-jump]');
        if (j && live.device && live.device.jumpPick && live.device.jumpPick(Number(j.getAttribute('data-cu-jump')) || 0)) {
          rcGhostDraw();
          update();
        }
        if (arcAct(ev.target)) rcGhostDraw(); // (ARC Pro, Carrera: a lap that may have been missed)
      };
    if (ui('finishreview'))
      ui('finishreview').addEventListener('click', (ev: MouseEvent & { target: Element }) => {
        if (!ev.target.closest) return;
        if (ev.target.closest('[data-ghosthow]')) ghostHowTo();
        else if (ev.target.closest('[data-ghostnot]')) {
          live.ghostCardOff = true;
          const c = ui('finishreview').querySelector('.gl-card');
          if (c) c.remove();
        }
      });
    live.rc = { parts: {}, size: RaceControl.sizeOf(state.settings.raceMonitor) };
    rcMonitor();
    bar.onclick = (ev: MouseEvent & { target: Element }) => {
      const b = ev.target.closest && ev.target.closest('[data-rc]');
      if (!b || b.disabled) return;
      const act = b.dataset.rc;
      b.blur();
      if (act === 'home') return ui('back').click();
      if (act === 'stop') return actions.stop();
      if (act === 'finish') return actions.finishPractice();
      if (act === 'recovery') return recoveryInfo();
      if (act === 'scin' || act === 'scdown' || act === 'scup') return scAct(act.slice(2));
      if (act === 'pacestop') {
        if (live.device && live.device.act) live.device.act('paceStop'); // (Scalextric Pro: the pace car stands from now on)
        return update();
      }
      if (act === 'stopall') {
        if (live.device && live.device.stopAll) live.device.stopAll(); // (ARC Pro: the power off at once, ahead of anything queued)
        return update();
      }
      if (['start', 'pause', 'yellow', 'red'].includes(act)) return (actions as any)[act](); // any: dynamic key
    };
    // (a click in the Tools menu closes it again; Escape too)
    const det = bar.querySelector('[data-rc-tools]');
    if (det)
      det.addEventListener('click', (ev: MouseEvent & { target: Element }) => {
        if (ev.target.closest && ev.target.closest('.rc-menu button')) det.open = false;
      });
    rcDraw();
  }
  // ---- (SlotForge Grid, docs/previews/ghost-speed-level.html A) the Carrera ghost car 7 in Race Control: a pill with its level and the level
  // to program, one notice when the advice is ready or changes, and after the session a card that says what to program before the next one.
  // The ghost can only be taught with the track to itself, so during a race the advice is for next time. What its clean laps taught is kept
  // per track when the results are saved (settings.ghostLevels).
  type GhostEng = Parameters<typeof GhostView.levelAdvice>[0];
  const ghostAdvice = () =>
    typeof GhostLevel !== 'undefined' && typeof GhostView !== 'undefined' && eng ? GhostView.levelAdvice(eng as unknown as GhostEng) : null;
  function rcGhostPill() {
    const a = ghostAdvice();
    if (!a || !['running', 'paused', 'countdown'].includes(live.phase)) return '';
    const l = GhostView.laps(eng as unknown as GhostEng);
    return GhostLevel.pillHtml(a, l.length ? l[l.length - 1] : null);
  }
  // (SlotForge Grid, Carrera C20) the device's card (the jump-start card) on the classic race screen; Race Control draws it in rcGhostDraw
  function cuCardDraw() {
    const box = ui('cucard');
    if (!box) return;
    const html = live.device && live.device.card ? live.device.card() : '';
    if (box.innerHTML !== html) box.innerHTML = html;
    box.hidden = !html;
    if (!box.onclick)
      box.onclick = (ev: MouseEvent & { target: Element }) => {
        const j = ev.target.closest && ev.target.closest('[data-cu-jump]');
        if (j && live.device && live.device.jumpPick && live.device.jumpPick(Number(j.getAttribute('data-cu-jump')) || 0)) {
          cuCardDraw();
          update();
        }
        if (arcAct(ev.target)) cuCardDraw();
      };
  }
  // (ARC Pro, docs/previews/arc-pro-in-grid.html 4A) a button of the device's card: Add the missed lap, It was a slow lap. true when it was one
  function arcAct(target: Element) {
    const b = target.closest && (target.closest('[data-arc-act]') as HTMLElement | null);
    if (!b || !live.device || !live.device.act) return false;
    if (!live.device.act(String(b.dataset.arcAct), Number(b.dataset.arcId))) return false;
    recomputeBests();
    checkpoint(true);
    update();
    return true;
  }
  // (ARC Pro, 3B) the red banner of a lost link: over the race screen, Race Control and the full-screen view (fixed on the page, above them),
  // with Reconnect. The second screens get it with the race (share: alarm)
  function alarmDraw() {
    const a = live.device && live.device.alarm ? live.device.alarm() : null;
    let el = document.getElementById('arc-alarm');
    if (!a || state.tab !== 'race') {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'arc-alarm';
      el.setAttribute('role', 'alert');
      document.body.appendChild(el);
      el.onclick = (ev: MouseEvent) => {
        const b = (ev.target as Element).closest && (ev.target as Element).closest('[data-arc-reconnect]');
        if (b && live.device && live.device.act) live.device.act('reconnect');
      };
    }
    el.className = 'arc-alarm ' + a.kind;
    const html = `<span class="arc-alarm-i" aria-hidden="true">⚠</span><span class="arc-alarm-t"><b>${esc(a.text)}</b>${a.kind === 'lost' ? `<small>The race is paused. ${esc(a.sub)}</small>` : ''}</span>${a.kind === 'lost' ? `<button type="button" class="btn" data-arc-reconnect${a.reconnecting ? ' disabled' : ''}>${a.reconnecting ? 'Reconnecting…' : 'Reconnect'}</button>` : ''}`;
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  // (BC4 on Carrera) before the start: each class its speed and brake, programmed in one step (bopcarrera.ts)
  const cuClassCard = () => {
    if (typeof BopCarrera === 'undefined' || devFacts.topSpeed !== 'program' || live.phase !== 'ready') return '';
    const st = (live.cuClass = live.cuClass || { status: '', busy: false, kept: false });
    return st.kept ? '' : BopCarrera.classCardHtml(BopCarrera.classPlan(eng.cars), { status: st.status, busy: st.busy, C: Cars });
  };
  async function cuClassGo(keep: boolean) {
    const S = live.cuClass;
    if (!S || S.busy) return;
    if (keep) {
      S.kept = true;
      return rcGhostDraw();
    }
    const cu = typeof CarreraUi !== 'undefined' ? CarreraUi : null;
    if (!cu) return;
    S.busy = true;
    let done = 0;
    const rows = BopCarrera.classPlan(eng.cars).filter(x => x.address >= 1 && x.address <= 6);
    for (const x of rows) {
      S.status = `Programming car ${x.address} (${x.cls}): put only that car on the track…`;
      rcGhostDraw();
      const res = await cu.program(x.address, { speed: x.speed, brake: CarreraProtocol.valueOfLevel(x.brake, 'brake') });
      if (res.why) {
        S.status = res.why;
        break;
      }
      if (res.ok) {
        done++;
        const c = eng.cars.find((y: SF.Car) => (Number(y.address) || y.lane + 1) === x.address);
        if (c) (c as { carreraSpeed?: number }).carreraSpeed = x.speed;
      }
    }
    S.busy = false;
    if (done === rows.length) S.status = `${done} car${done === 1 ? '' : 's'} programmed with their class.`;
    rcGhostDraw();
  }
  // (SlotForge Grid, raceextras.ts) what each car's extra cells say, for every screen; the boxes of Race Control; the sound of a lap that does not count
  let rxVoid = eng.events.length,
    rxEng = eng,
    rxOpen = false;
  ui('finishreview')?.addEventListener?.('click', (ev: MouseEvent) => {
    const b = (ev.target as Element).closest?.('[data-rx-late]') as HTMLElement | null;
    if (!b || !eng.tickTyres(Number(b.dataset.rxLate), now())) return;
    live.reviewShown = false; // (drawn again: the results say it too)
    update();
  });
  function rxFill() {
    if (tokens) return;
    const t = now(),
      F = eng.fuel?.on ? eng.fuel : null;
    eng.cars.forEach((c: SF.Car, i: number) => {
      const mand = eng.mandOf?.(i),
        tank = F ? Number(eng.tankOf ? eng.tankOf(i) : F.tank) : 0,
        cu = !F && cuFuelOn && typeof c.dev?.fuel === 'number' ? c.dev.fuel / 14 : null,
        rx = RaceExtras.of({
          fuel: F && tank > 0 ? Number(eng.fuelOf(i, t)) / tank : cu,
          empty: !!c.outOfFuel,
          low: Number(audioSet?.fuelLow) || 20,
          done: mand?.need ? mand.stops : c.tyTicks || 0,
          need: mand?.need || rxNeed,
          offs: deviceDeslots ? IncidentLedger.deslotsSince(c).length : null
        });
      if (JSON.stringify(rx) !== JSON.stringify(c.rx)) c.rx = rx;
    });
  }
  function rxDraw() {
    if (tokens) return;
    if (rxEng !== eng || rxVoid > eng.events.length) {
      rxEng = eng;
      rxVoid = eng.events.length;
    }
    const fresh = eng.events.slice(rxVoid);
    rxVoid = eng.events.length;
    // (running only: a race that is resumed brings back everything that happened before, while it is paused)
    if (
      live.phase === 'running' &&
      fresh.some((e: SF.RaceEvent) => e.type === 'lapvoid') &&
      find(fuelRules, setup.fuelRules)?.voidSound !== 'off'
    )
      RaceExtras.voidSound(Number(audioSet?.volume ?? 1), String(audioSet?.sink || ''));
    const box = ui('rcrx');
    if (!box) return;
    const who = eng.cars.map((c: SF.Car, i: number) => ({
        i,
        name: c.driverName || 'Car ' + (c.lane + 1),
        num: c.lane + 1,
        mark: Cars.roundel(c.lane, roColor(c.lane)),
        done: c.tyTicks || 0
      })),
      on = ['running', 'paused', 'countdown'].includes(live.phase) && eng.status !== 'ready',
      html = on
        ? RaceExtras.tickHtml(
            who.filter((w: { i: number }) => !eng.cars[w.i]!.retired && !eng.cars[w.i]!.dq),
            rxNeed
          ) + RaceExtras.linkHtml(live.device?.rules?.()?.radio, who, rxOpen)
        : '';
    if (box.dataset.html === html) return;
    const had = document.activeElement as HTMLElement | null,
      at = had?.dataset?.rxTyre,
      onSum = had?.tagName === 'SUMMARY' && box.contains(had);
    box.dataset.html = html;
    box.innerHTML = html;
    box.hidden = !html;
    if (onSum) box.querySelector('summary')?.focus();
    if (at !== undefined) (box.querySelector(`[data-rx-tyre="${at}"]`) as HTMLElement | null)?.focus();
    box.onclick = (ev: MouseEvent) => {
      const b = (ev.target as Element).closest?.('[data-rx-tyre],summary') as HTMLElement | null;
      if (!b) return;
      if (b.dataset.rxTyre === undefined) {
        ev.preventDefault(); // (the box is drawn again with what changes: it stays open or closed here)
        rxOpen = !rxOpen;
        return rxDraw();
      }
      if (eng.tickTyres(Number(b.dataset.rxTyre), now())) update();
    };
  }
  // (SlotForge Grid, missingcars.ts) the cars that have not crossed the line for too long: the card on Race Control, and car.missing for every screen.
  // Seen: no more warning for that car until its next crossing.
  const missOpt = MissingCars.options(setup),
    missWatch = MissingCars.watch(missOpt);
  function missDraw() {
    if (!missOpt.on) return;
    const run = live.phase === 'running' && eng.flag !== 'red',
      open = run
        ? missWatch.list(eng.cars, now(), {
            slow: eng.flag === 'yellow',
            idle: (c: SF.Car) => !!tokens && ['idle', 'out'].includes(tokens.stateOf(c.lane, raceT()))
          })
        : [];
    eng.cars.forEach((c: SF.Car, i: number) => {
      const on = open.some(m => m.i === i);
      if (on !== !!c.missing) c.missing = on; // (false, not away: a web screen keeps what it is not told)
    });
    MissingCars.paint(eng.cars);
    const box = ui('rcmiss');
    if (!box) return;
    // (the seconds go by five: a button never changes under a finger while it is pressed)
    const html = MissingCars.card(
      eng.cars,
      open.map(m => ({ ...m, ms: Math.floor(m.ms / 5000) * 5000 })),
      (c: SF.Car) => Cars.roundel(c.lane, roColor(c.lane))
    );
    if (box.dataset.html === html) return;
    box.dataset.html = html;
    box.innerHTML = html;
    box.hidden = !html;
    box.onclick = (ev: MouseEvent) => {
      const b = (ev.target as Element).closest?.('[data-miss-ok]') as HTMLElement | null,
        i = b ? Number(b.dataset.missOk) : -1;
      if (!b || !eng.cars[i]) return;
      missWatch.seen(i);
      update();
    };
  }
  function rcGhostDraw() {
    const box = ui('rcghost');
    if (!box) return;
    const html =
      (live.device && live.device.card ? live.device.card() : '') + // (Carrera C20: the jump-start card)
      cuClassCard() +
      (live.ghostNotice && !live.ghostNoticeOff && ['running', 'paused', 'countdown'].includes(live.phase) ? live.ghostNotice : '');
    if (box.innerHTML !== html) box.innerHTML = html;
    box.hidden = !html;
  }
  // (SlotForge Grid, docs/previews race-rules-devices.html / chrono-rms-comparison.html) the oXigen race rules on Race Control: the live track
  // power, the automatic call and the lane-change buttons, a car sent to the pit lane or given its own pit-lane speed, the cars brought in
  // after the flag (OxigenRules.rcHtml; the binding does it: live.device.act)
  function rcOxDraw() {
    // (after the flag the Director's final check covers Race Control: the row goes above it, where Bring the cars in is pressed)
    const after = ['review', 'finished', 'between'].includes(live.phase),
      box = ui(after ? 'rcoxfin' : 'rcox'),
      other = ui(after ? 'rcox' : 'rcoxfin');
    if (other) other.hidden = true;
    if (!box) return;
    const st = live.device && live.device.rules && typeof OxigenRules !== 'undefined' ? live.device.rules() : null;
    const html = st
      ? OxigenRules.rcHtml(
          st,
          eng.cars
            .map((c: SF.Car, i: number) => ({ i, name: c.driverName || '', num: c.lane + 1 }))
            .filter((x: { i: number }) => eng.cars[x.i])
        )
      : '';
    // (a number that is being typed is not wiped by a second that passes)
    const typing = document.activeElement as HTMLInputElement | null;
    const inBox = typing?.type === 'number' && box.contains?.(typing) ? typing.dataset.oxr : '';
    if (inBox && typing!.dataset.typing) return;
    if (box.dataset.html !== html) {
      const sel = box.querySelector('[data-oxr="car"]') as HTMLSelectElement | null,
        keep = sel ? sel.value : '',
        own = (box.querySelector('[data-oxr="carpit"]') as HTMLInputElement | null)?.value;
      box.dataset.html = html;
      box.innerHTML = html;
      const sel2 = box.querySelector('[data-oxr="car"]') as HTMLSelectElement | null,
        own2 = box.querySelector('[data-oxr="carpit"]') as HTMLInputElement | null;
      if (sel2 && keep) sel2.value = keep;
      if (own2 && own) own2.value = own; // (typed, and not set yet)
      if (inBox) (box.querySelector(`[data-oxr="${inBox}"]`) as HTMLElement | null)?.focus();
    }
    box.hidden = !html;
    if (!box.dataset.bound) {
      box.dataset.bound = '1';
      const carOf = () => Number((box.querySelector('[data-oxr="car"]') as HTMLSelectElement | null)?.value);
      const go = (name: string, arg?: unknown) => {
        if (live.device && live.device.act && live.device.act(name, arg)) update();
      };
      box.addEventListener('click', (ev: MouseEvent) => {
        const b = (ev.target as Element).closest('button[data-oxr]') as HTMLButtonElement | null;
        if (!b || b.disabled) return;
        const k = b.dataset.oxr;
        if (k === 'power') go('power', b.dataset.v === '' ? null : Number(b.dataset.v));
        else if (k === 'send' || k === 'sendback') go(k, { i: b.dataset.i ? Number(b.dataset.i) : carOf() });
        else if (k === 'letgo') go(k, { i: Number(b.dataset.i) });
        else if (k === 'carpitset') {
          const f = box.querySelector('[data-oxr="carpit"]') as HTMLInputElement | null,
            v = f && f.value !== '' ? Number(f.value) : null;
          go('carPit', { i: carOf(), pct: v });
        } else if (k === 'bring' || k === 'bringstop') go(k);
      });
      box.addEventListener('input', (ev: Event) => {
        const f = ev.target as HTMLInputElement;
        if (f.type === 'number') f.dataset.typing = '1';
      });
      box.addEventListener('change', (ev: Event) => {
        const f = ev.target as HTMLInputElement;
        delete f.dataset.typing;
        if (f.dataset.oxr === 'sendpct') go('sendPct', Number(f.value));
        else if (f.dataset.oxr === 'auto') go('auto', f.checked);
        else if (f.dataset.oxr === 'lanebuttons') go('laneButtons', !f.checked);
      });
    }
  }
  // the card after the session (the review): what to program before the next session
  const ghostCard = () => {
    const a = live.ghostCardOff ? null : ghostAdvice();
    return a ? GhostLevel.cardHtml(a) : '';
  };
  async function ghostHowTo() {
    const r = ghostAdvice();
    const a = r ? r.advice : null,
      level = a && a.kind === 'level' ? a.level : r && r.level !== null ? r.level : 8;
    if (await GhostLevel.openHowTo(level)) {
      live.ghostTaught = level;
      ui('msg').textContent =
        `Ghost car: taught at level ${level}. Enter it in the race setup (Car control › Ghost car) for the next session.`;
      await ghostLearn(level);
    }
  }
  // what the ghost's clean laps taught, kept per track (and the level it was taught at after the session, when "I've done it" said so)
  async function ghostLearn(taught?: number) {
    const g = eng && eng.ghost ? (eng.ghost as { settings?: SF.GhostSettings }).settings : null;
    if (!g || g.drive !== 'cu' || typeof GhostLevel === 'undefined' || !api.setSettings || !r?.track?.id) return;
    try {
      const laps = live.ghostLearned ? [] : GhostLevel.cleanLaps(eng.events);
      if (!laps.length && taught === undefined) return;
      live.ghostLearned = true; // (a session's laps are kept once)
      const known = g.level !== undefined && g.level !== null;
      state.settings = await api.setSettings({
        ghostLevels: GhostLevel.learn(state.settings.ghostLevels, r.track.id, laps, {
          level: taught !== undefined ? taught : known ? g.level : null,
          known: taught !== undefined ? true : known
        })
      });
    } catch (x) {
      /* the advice is a help only: the race is saved */
    }
  }
  // the monitor: its head (the sizes, full screen) and its size; the size is remembered for the next race
  // (2026-12 design review) at S and M the race screen is drawn at a full width and shrunk as one picture, so it looks exactly like the second screen
  // (laid out again in the small box, the widgets' minimum text sizes made the lane cards run over themselves). L draws it at its own size.
  const RC_FIT_W = 1280;
  function rcFit() {
    const mon = ui('rcmon'),
      mb = mon && mon.querySelector('.rc-mb'),
      st = mb && mb.querySelector('.rt-stage');
    if (!st) return;
    const small = ['s', 'm'].includes(mon.dataset.size);
    if (!small) {
      if (mon.dataset.fit) {
        delete mon.dataset.fit;
        st.style.width = st.style.transform = mb.style.height = '';
        if (live.shown) live.shown();
      }
      return;
    }
    const w = mb.clientWidth - 16; // (the 8 px padding on either side)
    if (w <= 0) return;
    const first = !mon.dataset.fit;
    mon.dataset.fit = '1';
    st.style.width = RC_FIT_W + 'px';
    const k = Math.min(1, w / RC_FIT_W);
    st.style.transform = `scale(${k})`;
    mb.style.height = Math.ceil(st.offsetHeight * k + 16) + 'px';
    if (first && live.shown) live.shown(); // (the widgets fit their text to the width they have now)
  }
  function rcMonitor() {
    const mon = ui('rcmon');
    if (!mon || !live.rc) return;
    mon.dataset.size = live.rc.size;
    ui('rcrow').dataset.size = live.rc.size;
    if (!live.rcFitObs && typeof ResizeObserver !== 'undefined' && mon.querySelector('.rc-mb')) {
      live.rcFitObs = new ResizeObserver(() => requestAnimationFrame(rcFit)); // (in the next frame: a size set inside the callback would loop)
      live.rcFitObs.observe(mon.querySelector('.rc-mb'));
      const cv = mon.querySelector('.rt-stage');
      if (cv) live.rcFitObs.observe(cv);
    }
    rcFit();
    ui('rcmonhead').innerHTML = RaceControl.monitorHead(live.rc.size, layout.name || '');
    ui('rcmonhead').onclick = async (ev: MouseEvent & { target: Element }) => {
      const s = ev.target.closest && ev.target.closest('[data-rc-size]'),
        f = ev.target.closest && ev.target.closest('[data-rc="fullscreen"]');
      if (f) return ui('fsbtn').click();
      if (!s) return;
      live.rc.size = RaceControl.sizeOf(s.dataset.rcSize);
      rcMonitor();
      try {
        state.settings = await api.setSettings({ raceMonitor: live.rc.size });
      } catch (x) {
        /* the size stays for this race */
      }
    };
  }
  const rcClock = (ms: unknown) => {
    const s = Math.max(0, Math.floor((Number(ms) || 0) / 100)) / 10,
      m = Math.floor(s / 60),
      x = (s % 60).toFixed(1).padStart(4, '0');
    return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${x}` : `${m}:${x}`;
  };
  // (2.5.2) the recovery pill: when the race was last saved for recovery (after a crash or a power cut); red when that failed
  function cpPill() {
    if (tokens || !api.saveResume || !live || live.cpOff || !['running', 'paused', 'review', 'between'].includes(live.phase)) return null;
    if (live.resourceFault) return { tone: 'bad', text: 'Resource save failed', title: 'Racing is paused until the resources are saved' };
    if (live.cpFailed)
      return {
        tone: 'bad',
        text: 'Recovery save failed' + (live.cpFails > 1 ? ` · ${live.cpFails} tries` : ''),
        title: 'A crash now would lose this race. Click for more'
      };
    if (!live.cpOkAt) return null;
    const age = Math.max(0, Math.round((Date.now() - live.cpOkAt) / 1000));
    return {
      tone: age > 30 && ['running', 'paused'].includes(live.phase) ? 'warn' : 'ok',
      // (follow-up audit: in steps of 10 s, so the bar is not drawn again every second and a click on Reconnect is not lost)
      text: age < 10 ? 'Saved just now' : `Saved ${age < 60 ? Math.floor(age / 10) * 10 + ' s' : Math.floor(age / 60) + ' min'} ago`,
      title: 'The race is saved for recovery after a crash or a power cut. Click for more'
    };
  }
  async function recoveryInfo() {
    if (live.cpFailed) {
      const ok = await Dialog.confirm(
        `The race could not be saved for recovery${live.cpError ? ' (' + live.cpError + ')' : ''}. If Grid stopped now, this race could not be brought back.

Racing goes on, and saving is tried again with every change. To be safe, save the results so far to a file.`,
        { title: 'Recovery save failed', ok: 'Save results to a file…', cancel: 'Close' }
      );
      if (ok) await saveResultsFile();
      return;
    }
    await Dialog.alert(
      `Grid saves the race every few seconds while it runs${live.cpOkAt ? ', last at ' + new Date(live.cpOkAt).toLocaleTimeString() : ''}. After a crash or a power cut, Home offers to go on where it stopped.`,
      { title: 'Saved for recovery' }
    );
  }
  // drawn with every update of the page; each part only when its words change
  function rcDraw() {
    const bar = ui('rcbar');
    if (!bar || !live.rc) return;
    // (at most about seven times a second, unless the phase, the flag or the calls change: the clock does not need more, the race needs the time)
    const scv = scView(),
      quick = `${live.phase}${waitsGo() ? '-go' : ''}|${eng.flag}|${!!live.restarting}|${eng.calls.filter((c: SF.RaceCall) => c.open && !c.contact).length}|${scv ? [scv.out, scv.ending, scv.plain, !!scv.suggest].join() : ''}`,
      wall = typeof performance !== 'undefined' ? performance.now() : Date.now();
    rcGhostDraw();
    rcOxDraw();
    if (quick === live.rc.quick && wall - (live.rc.at || 0) < 140) return;
    live.rc.quick = quick;
    live.rc.at = wall;
    const t = now(),
      st = eng.standings(),
      lead = st[0] && st[0].car,
      limitLaps = Number(eng.lapLimit) > 0 ? Number(eng.lapLimit) : 0,
      ledLaps = lead ? eng.lapsOf(lead) : 0,
      second = st[1] && st[1].car;
    const gapOf = (a: SF.Car, b: SF.Car) => {
      const la = eng.lapsOf(a),
        lb = eng.lapsOf(b);
      if (!la && !lb) return ''; // (nobody has a lap yet: no gap)
      if (la !== lb) return `+${la - lb} ${la - lb === 1 ? 'lap' : 'laps'}`;
      return Number.isFinite(b.total) && Number.isFinite(a.total) && b.total >= a.total
        ? '+' + ((b.total - a.total) / 1000).toFixed(3)
        : '';
    };
    const lapLine =
      lead && ledLaps
        ? `${limitLaps ? `Lap ${Math.min(ledLaps + 1, limitLaps)} of ${limitLaps}` : `Lap ${ledLaps + 1}`} · ${lead.driverName} leads${second && gapOf(lead, second) ? ' by ' + gapOf(lead, second).replace(/^\+/, '') : ''}`
        : '';
    const calls = eng.calls
      .filter((c: SF.RaceCall) => c.open && !c.contact)
      .map((c: SF.RaceCall) => ({
        lane: eng.cars[c.car].lane,
        name: eng.cars[c.car].driverName,
        at: rcClock(eng.elapsed(c.t)).replace(/\.\d$/, ''),
        lap: c.lap ?? eng.lapsOf(eng.cars[c.car]) + 1, // (review QA4: the lap it came on)
        ...(c.by && c.by.controller ? { controller: c.by.controller } : {})
      }));
    const cuStart = !!(live.device && live.device.startPaused && live.device.startPaused());
    // (SlotForge Grid) what the device shows: the Control Unit at all red after START; on a Carrera track the pace car out, and under red or a
    // pause that the track still has its power (docs/previews/carrera-track-power.html A)
    const devicePills = (startHeld: boolean) => {
      if (startHeld && live.phase === 'paused') return [{ text: 'Lights: all red', tone: 'red' }];
      if (!(live.device && live.device.paceOut && live.device.paceOut())) return null;
      return [
        { text: 'Pace car out', tone: 'pace' },
        ...(eng.flag === 'red' || live.phase === 'paused' ? [{ text: 'Track power on', tone: 'warn' }] : [])
      ];
    };
    // (Scalextric Pro) the real pace car, while it drives; with a button to stop it once the Safety Car is in
    const pc = live.device && live.device.paceCar ? live.device.paceCar() : null;
    if (!pc && ui('msg')?.textContent === PACE_IN) ui('msg').textContent = ''; // (it stands: said and done)
    const pacePills = () =>
      pc
        ? [
            {
              text: `Pace car · car ID ${pc.id} · ${pc.state === 'out' ? 'out' : pc.state === 'coming' ? 'goes in at the line' : 'laps on'}`,
              tone: 'pace',
              ...(pc.state === 'out' ? {} : { act: 'pacestop', label: 'Stop the pace car' })
            }
          ]
        : [];
    const S0 = RaceControl.stateOf({
      phase: live.phase,
      flag: eng.flag,
      restarting: !!live.restarting,
      calls,
      lapLine,
      rounds: !!shootout,
      cuStart,
      waitsGo: waitsGo(),
      // (Carrera C1, C11) with the cars held under red (host throttle, or START held) the generic words are right: the cars are stopped
      device: raceDevice,
      setup
    });
    // (FS1, FS3, FS4) while the Safety Car is out (and no call waits) the bar says what holds the field, and why it came
    const scWords =
      typeof SafetyCarUi !== 'undefined' && S0.key === 'yellow' && !calls.length
        ? SafetyCarUi.stateOf(scv, {
            lanes: eng.cars.map((c: SF.Car) => c.lane),
            names: eng.cars.map((c: SF.Car) => c.driverName || ''),
            leader: lead ? lead.driverName : ''
          })
        : null;
    // (review QA4) with a call waiting under the Safety Car the headline says both: "Safety Car · Track call · Car 3"
    const S = scWords ? { ...S0, ...scWords } : typeof SafetyCarUi !== 'undefined' ? SafetyCarUi.withCall(S0, scv) : S0;
    const left = limitLaps ? Math.max(0, limitLaps - ledLaps) : 0;
    const P = RaceControl.parts({
      state: S,
      clock: rcClock(practiceMs ? Math.max(0, practiceMs - eng.elapsed(t)) : eng.elapsed(t)),
      clockNote: limitLaps
        ? `${left} ${left === 1 ? 'lap' : 'laps'} to go`
        : practiceMs
          ? eng.elapsed(t) < practiceMs
            ? `left of ${limitFull}`
            : 'time is up: the last laps'
          : String(limitFull || ''),
      controls: (ctl => {
        // (FS4, FS3) In this lap and Only a yellow beside the flags while the Safety Car is out; the Safety Car on a plain yellow
        const more = typeof SafetyCarUi !== 'undefined' ? SafetyCarUi.controls(scv, ['running', 'paused'].includes(live.phase)) : [];
        const at = ctl.findIndex(x => x.act === 'red');
        // (ARC Pro, docs/previews/arc-pro-in-grid.html 6) Stop all cars beside the flags: a lost link does not stop the cars
        const stopAll =
          live.device && live.device.stopAll
            ? [
                {
                  act: 'stopall',
                  label: 'Stop all cars',
                  key: '',
                  cls: 'rc-stopall',
                  disabled: !(live.device.ready && live.device.ready())
                }
              ]
            : [];
        more.push(...stopAll);
        return more.length && at >= 0 ? [...ctl.slice(0, at + 1), ...more, ...ctl.slice(at + 1)] : ctl;
      })(
        RaceControl.controlsOf(S, {
          flag: eng.flag,
          finish: !tokens && !heats && setup.sessionType === 'practice' // (2.7.1: Finish practice ends a free practice with the results, also before its time is up)
        })
      ),
      sim: !!(ui('sim') && ui('sim').checked),
      fix: null,
      cp: cpPill(),
      device: [
        ...(typeof SafetyCarUi !== 'undefined' ? SafetyCarUi.pills(scv) : []),
        ...(devicePills(cuStart) || []),
        ...pacePills(),
        ...(typeof WeatherGrip !== 'undefined' ? WeatherGrip.pills(eng) : []) // (race systems rework: the grip, the wet tolerance, the cars on slicks)
      ]
    });
    const gp = rcGhostPill();
    if (gp) P.pills = gp + P.pills; // (ghost speed level: the ghost car 7, its level and the level to program)
    bar.style.setProperty('--rc', (RaceControl.COLOR as Record<string, string>)[S.key] || RaceControl.COLOR.done);
    bar.dataset.state = S.key;
    ['state', 'clock', 'ctl', 'pills'].forEach(k => {
      if (live.rc.parts[k] === (P as Record<string, string>)[k]) return;
      live.rc.parts[k] = (P as Record<string, string>)[k];
      const el = bar.querySelector(`[data-rc-part="${k}"]`);
      if (el) el.innerHTML = (P as Record<string, string>)[k];
    });
    // the order of the race (only drawn again when the places, laps or times change)
    const tw = ui('rctower');
    if (tw) {
      const fastest = st.reduce((m: any, x: any) => (Number(x.car.best) > 0 && x.car.best < m ? x.car.best : m), Infinity); // any: the fastest lap so far; any: a place (its car's best may be null)
      const rows = st.map((x: SF.RaceStanding) => {
        const c = x.car,
          i = eng.cars.indexOf(c),
          chips = [];
        if (eng.calls.some((k: SF.RaceCall) => k.open && !k.contact && k.car === i)) chips.push({ text: 'Call', kind: 'call' });
        // (race systems DP3, DP5, DP8, DP9) a contact card waiting, the hold in the pit lane, a drive-through or stop-go to serve
        if (eng.calls.some((k: SF.RaceCall) => k.open && k.contact && (k.car === i || k.contact.with === i)))
          chips.push({ text: 'Contact?', kind: 'call' });
        chips.push(...PenaltyRules.chipsOf(c, t, { skip: ['refuel'], brake: eng.cfg.devicePit === 'stop' })); // (the refuelling has its own chip, with Release: WeatherGrip.chips)
        if (c.pit) chips.push({ text: 'Pit', kind: 'pit' });
        if (c.missing) chips.push({ text: 'Not counted', kind: 'miss' }); // (missingcars.ts)
        if (c.joined) chips.push({ text: `Joined lap ${c.joined.lap}${eng.joinPolicy === 'timed' ? ' · NC' : ''}`, kind: '' }); // (Carrera 3A: it hopped in)
        if (c.dev && c.dev.missed !== undefined) chips.push({ text: 'Missed lap?', kind: 'call' }); // (ARC Pro 4A: Race Control asks about it)
        // (oXigen race rules) a slow-down penalty counting down, a push, the pit limiter, a car driving itself to the pit lane
        if (c.ruleSlow && c.ruleSlow.src === 'penalty')
          chips.push({
            text: `Slow ${c.ruleSlow.pct} %${c.ruleSlow.left ? ` · ${c.ruleSlow.left} lap${c.ruleSlow.left === 1 ? '' : 's'}` : ''}`,
            kind: 'pit'
          });
        if (c.dev && Number(c.dev.push) > 0)
          chips.push({ text: `${c.dev.kers === undefined ? 'Push' : 'KERS'} ${c.dev.push} s`, kind: 'call' });
        // (FS1) a place gained under the Safety Car; (BC3) a rookie's earned speed; what holds the car in the pit lane is one chip (chipsOf above)
        if (typeof SafetyCarUi !== 'undefined') chips.push(...SafetyCarUi.chipsOf(eng, i, scv));
        if (c.rook) chips.push({ text: `${c.ccLevel ? c.ccLevel.name : 'Rookie'} ${Math.round(c.rook.pct)} %`, kind: 'slow' });
        if (c.engWorn) chips.push({ text: 'Engine used up · 90 %', kind: 'slow' });
        if (c.dev && c.dev.send) chips.push({ text: 'To the pit lane', kind: 'pit' });
        if (c.dev && c.dev.sentIn === 'stop') chips.push({ text: 'Stopped in the pits', kind: 'pit' });
        if (typeof WeatherGrip !== 'undefined') chips.push(...WeatherGrip.chips(eng, i, t)); // (race systems rework: refuelling, failures, grip)
        if (c.dq) chips.push({ text: 'DQ', kind: 'dq' });
        else if (c.retired) chips.push({ text: c.retiredBy === 'director' ? 'DNF' : 'Out', kind: 'out' });
        return {
          pos: x.pos,
          name: c.driverName,
          car: c.carName,
          lane: c.lane,
          color: roColor(c.lane),
          laps: eng.lapsOf(c),
          last: c.laps.length ? c.laps[c.laps.length - 1] : null,
          best: Number(c.best) > 0 ? c.best : null,
          gap: lead && c !== lead ? gapOf(lead, c) : '',
          chips
        };
      });
      if (!tw.dataset.rcChips) {
        // (race systems rework FF3) Release on a car held for its refuelling: the refuelling ends now
        tw.dataset.rcChips = '1';
        tw.addEventListener('click', (ev: Event) => {
          const b = (ev.target as HTMLElement).closest && ((ev.target as HTMLElement).closest('[data-rc-chip]') as HTMLElement | null);
          if (!b || b.dataset.rcChip !== 'refuelend') return;
          const k = eng.cars.findIndex((x: SF.Car) => x.lane === Number(b.dataset.rcLane));
          if (k >= 0 && eng.refuelEnd && eng.refuelEnd(k, now(), 'director')) update();
        });
      }
      const html = RaceControl.towerHtml(rows, { fastest: Number.isFinite(fastest) ? fastest : null });
      if (live.rc.tower !== html) {
        live.rc.tower = html;
        tw.innerHTML = html;
      }
      const line = ui('rcorderline'),
        lt = lapLine ? lapLine.split(' · ')[0].toLowerCase() : live.phase === 'ready' ? 'the grid' : '';
      if (line && line.textContent !== lt) line.textContent = lt;
    }
  }

  // ---- (2.4.0, SlotForgeRestyle.md "Chequered Flag") the screens after a race (raceover.js): Race over, the title fight of a championship, the break
  // between two heats, Event over. The race page (raceactive) is hidden while one is shown; "Show the race screen" brings it back during a break.
  const roColor = (i: number) => (typeof HomeStats !== 'undefined' ? HomeStats.laneColor(layout, i) : '');
  const roSay = (text: string) => {
    const s = ui('raceover') && ui('raceover').querySelector('.ro-saved');
    if (s) s.textContent = text;
  };
  function roShow(which: string) {
    live.roShown = which || '';
    if (which !== 'break') roPark(); // (2.4.0 review: who drives goes back to the race page, where they can be seen)
    if (ui('raceover')) ui('raceover').hidden = which !== 'over';
    if (ui('racebreak')) ui('racebreak').hidden = which !== 'break';
    if (!live.reviewShown) ui('raceactive').hidden = !!which;
    if (ui('robackbreak')) ui('robackbreak').hidden = !(live.phase === 'between' && !which);
    if (which && typeof scrollTo === 'function') scrollTo(0, 0);
    roFit();
  }
  // (2026-12) the screens after a race fill the window under the app's bar, whatever its height
  function roFit() {
    const el = live.roShown && ui(live.roShown === 'break' ? 'racebreak' : 'raceover');
    // (a race that goes on behind another tab is parked at the top of the window: measured when it is back)
    if (!el || !el.isConnected || el.closest?.('.parked') || typeof el.getBoundingClientRect !== 'function' || !el.style?.setProperty)
      return;
    const top = el.getBoundingClientRect().top + (typeof scrollY === 'number' ? scrollY : 0);
    const px = Math.max(0, Math.round(top)) + 'px';
    if (el.style.getPropertyValue?.('--ro-top') !== px) el.style.setProperty('--ro-top', px);
  }
  // the time left of the break, in the band
  function roCount() {
    const el = ui('racebreak')?.querySelector?.('[data-tv-left]');
    if (!el) return;
    el.hidden = !(live.breakLeft > 0);
    const b = el.querySelector('b');
    if (b && live.breakLeft > 0) b.textContent = Heats.clock(live.breakLeft);
  }
  if (typeof addEventListener === 'function') {
    // (also when something above the screen comes or goes: the page of another tab, a message, a header on two lines)
    const seen = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => setTimeout(again)) : null,
      again = () => {
        if (ui('raceover')?.isConnected) return roFit();
        removeEventListener('resize', again);
        seen?.disconnect();
      };
    addEventListener('resize', again);
    if (seen && document.body) seen.observe(document.body);
  }
  // who drives (teams) is a card of the race page: during the break it is shown on the break screen, and goes back after
  const roPark = () => {
    const at = ui('heatnext');
    ['teampick'].forEach(id => {
      const el = ui(id);
      if (el && at && el.parentElement !== at.parentElement) at.parentElement.insertBefore(el, at);
    });
  };
  // the rows of the standings of the heats: a column per heat, the final, this heat's points, the move since the heat before
  // (2.7.1) a Qualy Shootout: the best lap and the lane of a participant in every round (a round is one heat per group; a driver races one of them)
  function shootRoundsOf(p: number) {
    const G = heat.rounds ? heat.rounds.groups : 1;
    return shootout!.minutes.map((_, k) => {
      for (let i = k * G; i < (k + 1) * G; i++) {
        const row = (heat.results[i]?.rows || []).find((y: SF.HeatResultRow) => y.participant === p);
        if (row) {
          const slot = (heat.schedule[i] || []).find((e: SF.HeatSlot) => e.p === p);
          return { best: Number.isFinite(row.best) ? row.best : null, lane: slot ? slot.lane : null, dq: !!row.dq };
        }
      }
      return null;
    });
  }
  function roHeatRows(list: ReturnType<typeof heatListOf>) {
    const heatsOnly = list.filter(x => !x.final),
      lastDone = [...list].reverse().find(x => x.state === 'done');
    if (shootout)
      return heat.overall().map((o: SF.HeatOverallRow) => {
        const was = live.roBefore && live.roBefore.get(o.participant),
          rs = shootRoundsOf(o.participant),
          seen = [...rs].reverse().find(x => x && Number.isInteger(x.lane));
        return {
          pos: o.pos,
          name: o.driverName,
          lane: seen ? seen.lane : null,
          heats: rs.map(x => (x && Number.isFinite(x.best) ? x.best : null)),
          final: '',
          add: null,
          move: was ? was - o.pos : 0,
          total: Number.isFinite(o.best) ? o.best : null
        };
      });
    return heat.overall().map((o: SF.HeatOverallRow) => {
      const p = o.participant,
        seen = [...list].reverse().find(h => h.state === 'done' && h.rows.some(y => y.participant === p)),
        laneRow = seen ? seen.rows.find(y => y.participant === p) : null,
        mine = lastDone ? lastDone.rows.find(y => y.participant === p) : null,
        was = live.roBefore && live.roBefore.get(p);
      return {
        pos: o.pos,
        name: o.asTeam ? o.teamName : o.driverName,
        lane: laneRow && Number.isInteger(laneRow.lane) ? laneRow.lane : null,
        heats: heatsOnly.map(h => {
          const r = h.rows.find(y => y.participant === p);
          return r ? (byPts ? r.points : r.laps) : null;
        }),
        final: finalsOn ? Heats.finalCell(o) : '',
        add: mine && byPts ? mine.points : null,
        move: was ? was - o.pos : 0,
        total: byPts ? o.points : o.laps
      };
    });
  }
  // a heat (or final) that is done, as the result board wants it
  // (2.4.0) the changes the review made to a race that is saved, for the card of that race on the break and Race Over screens
  const roChecked = (k: number) => {
    const ck = (heat.results[k] || {}).checked;
    return ck && ((ck.changes || []).length || ck.reruns) ? ck : null;
  };
  function roHeatOf(h: ReturnType<typeof heatListOf>[number]) {
    const rows = h.rows.map((y: SF.HeatListRow, i: number, all: SF.HeatListRow[]) => ({
      pos: y.pos,
      name: y.name,
      car: (people[y.participant] || {}).carName || '',
      avatar: (people[y.participant] || {}).avatar || '',
      lane: Number.isInteger(y.lane) ? y.lane : null,
      laps: y.laps,
      points: y.points,
      best: Number(y.best) > 0 ? y.best : null,
      gap: RaceReport.gapText(shootout ? { sessionType: 'qualifying' } : {}, all, i)
    }));
    let fastest: { time: number; name: string } | null = null; // (the fastest lap of the heat, or null)
    h.rows.forEach((y: any) => {
      // any: a row of the heat list (its best lap is read loosely)
      if (Number(y.best) > 0 && (!fastest || y.best < fastest.time)) fastest = { time: y.best, name: y.name };
    });
    const won = h.winner
      ? shootout
        ? h.rows.some((y: { best?: number | null }) => Number(y.best) > 0)
          ? 'fastest: ' + h.winner.name
          : ''
        : h.winner.name + ' won'
      : '';
    return {
      name: h.name,
      note: [rows[0] && rows[0].laps !== undefined ? `${rows[0].laps} ${rows[0].laps === 1 ? 'lap' : 'laps'}` : '', won]
        .filter(Boolean)
        .join(' · '),
      rows,
      fastest
    };
  }
  // the break between two heats (drawn again when the next heat or its drivers change)
  // (BC2, BC3 on Carrera) the break: the speed levels Grid suggests for the next heat from the last heat's clean pace (and a rookie's clean heat),
  // programmed in one step (bopcarrera.ts; the Control Unit's Program car, one car after the other)
  // (review FS10) the address a driver of the last heat has in the next one (eng: the next heat, seated): the plan is per driver
  const cuNextSeat = (c: SF.Car) => {
    const same = (n: SF.Car) =>
      (Number.isInteger(c.participant) && n.participant === c.participant) ||
      (!Number.isInteger(c.participant) && !!c.driverId && n.driverId === c.driverId);
    const n = eng && Array.isArray(eng.cars) ? eng.cars.find((x: SF.Car) => x && same(x)) : null;
    return n ? Number(n.address) || n.lane + 1 : null;
  };
  function cuBopDraw() {
    const box = ui('racebreak');
    if (!box || typeof BopCarrera === 'undefined' || devFacts.topSpeed !== 'program' || !live.prevEng) return;
    const rk = typeof Rookie !== 'undefined' ? Rookie.config(setup) : null;
    if (setup.bop !== 'on' && !rk) return;
    const st = (live.cuBop = live.cuBop || { known: {}, status: '', busy: false, kept: false });
    if (st.kept) return;
    const nx = heatListOf().find(x => x.state === 'next');
    const rows = BopCarrera.plan(live.prevEng.cars, { bop: setup.bop === 'on', rookie: rk, known: st.known, seat: cuNextSeat });
    const old = box.querySelector('[data-cubop-card]');
    if (old) old.remove();
    // (2026-12) on the break screen, under the line-up, in place of the first rows of the standings
    (box.querySelector('#ro-picks') || box).insertAdjacentHTML(
      'beforeend',
      BopCarrera.cardHtml(rows, { heat: nx ? nx.name.toLowerCase() : '', status: st.status, busy: st.busy, C: Cars })
    );
    if (!box.dataset.cubop) {
      box.dataset.cubop = '1';
      box.addEventListener('click', async (ev: MouseEvent) => {
        const b = (ev.target as Element).closest('[data-cubop]') as HTMLButtonElement | null;
        if (!b || b.disabled || !live.cuBop) return;
        const S = live.cuBop;
        if (b.dataset.cubop === 'keep') {
          S.kept = true;
          const card = box.querySelector('[data-cubop-card]');
          if (card) card.remove();
          return;
        }
        const cu = typeof CarreraUi !== 'undefined' ? CarreraUi : null;
        if (!cu || !live.prevEng) return;
        const plan = BopCarrera.plan(live.prevEng.cars, {
          bop: setup.bop === 'on',
          rookie: typeof Rookie !== 'undefined' ? Rookie.config(setup) : null,
          known: S.known,
          seat: cuNextSeat
        }).filter(x => x.to !== x.at && x.address >= 1 && x.address <= 6);
        S.busy = true;
        let done = 0;
        for (const x of plan) {
          S.status = `Programming car ${x.address}: put only that car on the track…`;
          cuBopDraw();
          const res = await cu.program(x.address, { speed: CarreraProtocol.valueOfLevel(x.to, 'speed') });
          if (res.why) {
            S.status = res.why;
            break;
          }
          if (res.ok) {
            S.known[x.address] = x.to;
            done++;
          }
        }
        S.busy = false;
        if (done === plan.length) S.status = `${done} car${done === 1 ? '' : 's'} programmed.`;
        if (eng && Array.isArray(eng.cars))
          eng.cars.forEach((c: SF.Car) => {
            const a = Number(c.address) || c.lane + 1;
            if (Number.isInteger(S.known[a]))
              (c as { carreraSpeed?: number }).carreraSpeed = CarreraProtocol.valueOfLevel(S.known[a], 'speed');
          });
        cuBopDraw();
      });
    }
  }
  function roBreak(force?: boolean) {
    if (!heats || !ui('racebreak')) return;
    const list = heatListOf(),
      nx = list.find(x => x.state === 'next'),
      key = JSON.stringify([heat.idx, live.rerunAt, (live.reruns[heat.idx] || []).length, nx ? nx.drivers.map(d => [d.p, d.lane]) : 0]);
    if (!force && key === live.roBreakKey) return;
    live.roBreakKey = key;
    if (force) live.roView = ''; // (a new break begins with the next heat)
    const done = list.filter(x => x.state === 'done'),
      last = done[done.length - 1],
      totals = new Map(heat.overall().map((o: SF.HeatOverallRow) => [o.participant, byPts ? o.points : o.laps]));
    roPark();
    const rows = roHeatRows(list),
      // (under the line-up a driver has the number of the car of the next heat, as in the line-up; who sits out has none)
      now = new Map(nx ? nx.drivers.map(d => [d.name, d.lane]) : []),
      nextRows = rows.map((x: ReturnType<typeof roHeatRows>[number]) => ({ ...x, lane: now.get(x.name) ?? null })),
      table = {
        title: last ? 'After ' + last.name.toLowerCase() : 'Standings',
        heatNames: shootout ? shootout.minutes.map((_m, k) => `Round ${k + 1}`) : list.filter(x => !x.final).map(x => x.name),
        byBest: !!shootout, // (2.7.1: the best lap of every round, and the fastest of all)
        byPoints: byPts,
        finals: finalsOn,
        showAdd: byPts,
        showMove: !!live.roBefore,
        laneColor: roColor
      };
    const bo: any = {
      rounds: !!shootout, // (2.7.1: the break between the rounds of a Qualy Shootout)
      // any: the break screen's options, filled in below (RaceOver.breakHtml)
      kicker: `Break · ${done.length} of ${list.length} done · ${setup.name} · ${r!.track.name}`,
      next: nx && {
        name: nx.name,
        line: `${limit}${nx.final ? ' · decides the places' : ''}`,
        drivers: nx.drivers.map(d => ({
          name: d.name,
          car: laneCars ? seatOf(d).car : (people[d.p!] || {}).carName || '', // (Swap Seats: the car of the lane)
          avatar: (people[d.p!] || {}).avatar || '',
          lane: Number.isInteger(d.lane) ? d.lane : null,
          total: totals.get(d.p)
        }))
      },
      startable: true,
      startNote: betweenMsg(),
      picks: true,
      track: list,
      standings: RaceOver.heatStandings(rows.length > 4 ? rows : nextRows, table),
      top: rows.length > 4 ? RaceOver.heatStandings(nextRows, { ...table, limit: 4 }) : '', // (under the line-up: the first four)
      view: live.roView,
      last: last ? { ...roHeatOf(last), checked: roChecked(list.indexOf(last)) } : null,
      byPoints: byPts,
      saved: last
        ? `✓ ${esc(last.name)} saved${last.changes ? ` · ${last.changes} ${last.changes === 1 ? 'change' : 'changes'}` : ''}`
        : '',
      laneColor: roColor
    };
    if (nx && nx.again) {
      // (2.4.0) the race that is run again: said on top, its run that was set aside in a card of its own
      const runs = live.reruns[heat.idx] || [];
      bo.again = true;
      bo.next.line = `${runs.length === 1 ? 'Its first run is' : 'Its runs before are'} not counted · same drivers, same cars`;
      bo.saved = `<span class="ro-againtxt">↻ ${esc(nx.name)} runs again · nothing of it saved yet</span>`;
      bo.aside = {
        name: nx.name,
        runs: runs.map((x: { result: string; at: string; changes: number }) => ({ result: x.result, at: x.at, changes: x.changes }))
      };
    }
    bo.look = RaceOver.lookOf(state.settings.resultsLook, layout?.widgetTheme); // (2026-12: Customization › Race Results Screen)
    ui('racebreak').innerHTML = RaceOver.breakHtml(bo);
    cuBopDraw();
    // (the second screen) the break without the buttons, the time left of the break (filled in there), the heats along the bottom
    roTv(
      'break',
      RaceOver.tvHtml('break', {
        ...bo,
        foot: {
          kicker: shootout ? 'The rounds' : 'The heats',
          items: list.map(h => ({
            text: h.name + (h.state === 'done' ? ' ✓' : h.state === 'next' ? ' next' : ''),
            cls: h.state === 'later' ? 'later' : ''
          }))
        }
      })
    );
    roCount();
    const picksBox = ui('ro-picks');
    if (picksBox) ['teampick'].forEach(id => ui(id) && picksBox.appendChild(ui(id)));
  }
  // the championship after this race: the points awarded at once (Finalize is the final check), the standings before and after, the next round
  async function roChamp(id: string, award: boolean) {
    let D = await champData({ sessionIds: [id] });
    let s = D.sessions.find((x: SF.Session) => x.id === id),
      c = s && s.champ && D.champs.find(x => x.id === s.champ.id);
    if (!c) return null;
    if (award && !s.champ.awarded && !s.champ.off) {
      for (const p of ChampPts.awardPatches(D.sessions, s, 'award', new Date().toISOString()))
        await api.update('sessions', p.id, { champ: p.champ });
      D = await champData({ sessionIds: [id] });
      s = D.sessions.find((x: SF.Session) => x.id === id);
      c = D.champs.find(x => x.id === s.champ.id);
    }
    const classes = s.multiclass?.pointsMode === 'class' ? s.multiclass.classes || [] : [];
    const view = ChampPts.awardView(c, s, D.sessions, { ...champCtx(D), classId: classes[0]?.id || '' });
    const prog = Champ.progress(c, D.sessions),
      at = prog.next,
      round = at && c.rounds[at.round];
    let next: any = null; // any: the next round, filled in below
    if (round) {
      const tracks = await api.list('tracks').catch(() => []),
        tr = (tracks || []).find(x => x.id === round.track);
      const later = round.sessions.slice(at.session).filter((x: { skipped?: boolean }) => !x.skipped);
      next = {
        label: Champ.roundLabel(c, at.round),
        short: at.round + 1 === view.round ? 'the next session' : 'round ' + (at.round + 1),
        track: tr ? tr.name : '',
        date: round.date ? Champ.dateText(round.date) : '',
        cars: tr ? Number(tr.cars) || 0 : 0, // (how many cars race at once on that track, when it says so)
        sessions: later.map((x: { setup?: string }) => (D.setups.find((y: SF.RaceSetup) => y.id === x.setup) || {}).name || 'Session')
      };
      next.goLabel = `Go to ${next.short}`;
    }
    return { id, c, s, view, awarded: !!(s.champ.awarded && !s.champ.off), off: !!s.champ.off, next, name: c.name || 'the championship' };
  }
  // Race over (or Event over): drawn when the results are saved, and again after something in the championship changed
  function roOver() {
    const o = live.ro;
    if (!o || !ui('raceover')) return;
    const champ = o.champ && !o.champ.off ? o.champ : null;
    let extra = {};
    if (shootout) {
      // (2.7.1) a Qualy Shootout: pole, the lap that took it (its round and lane), and the best lap of every round
      const list = heatListOf(),
        rows = roHeatRows(list),
        pole = heat.overall()[0],
        second = heat.overall()[1],
        rs = pole ? shootRoundsOf(pole.participant) : [],
        k = pole && Number.isFinite(pole.best) ? rs.findIndex(x => x && x.best === pole.best) : -1,
        at = k >= 0 ? rs[k] : null;
      extra = {
        event: true,
        shootout: true,
        eventChips: [
          pole && Number.isFinite(pole.best)
            ? RaceOver.chip(
                `Pole lap${k >= 0 ? ` · round ${k + 1}${at && Number.isInteger(at.lane) ? ', car ' + (at.lane! + 1) : ''}` : ''}`,
                esc(RaceEngine.fmtTime(pole.best)),
                'fl'
              )
            : '',
          pole && second && Number.isFinite(pole.best) && Number.isFinite(second.best)
            ? RaceOver.chip('Pole by', esc(((second.best - pole.best) / 1000).toFixed(3)))
            : '',
          o.f.record
            ? RaceOver.chip(o.f.record.before ? 'New track record' : 'First track record', esc((o.f.record.now / 1000).toFixed(3)), 'rec')
            : ''
        ].filter(Boolean),
        track: list,
        standings: RaceOver.heatStandings(rows, {
          heatNames: shootout.minutes.map((_m, j) => `Round ${j + 1}`),
          byBest: true,
          laneColor: roColor
        })
      };
    } else if (heats) {
      const list = heatListOf(),
        finalH = [...list].reverse().find(x => x.state === 'done'),
        w = o.f.winner,
        wonN = w ? list.filter(h => h.winner && h.winner.name === w.name).length : 0;
      extra = {
        event: true,
        eventChips: [
          w ? RaceOver.chip(byPts ? 'Points' : 'Laps', esc(byPts ? (w.points ?? 0) : w.laps)) : '',
          RaceOver.chip(list.length === 1 ? 'Race won' : 'Races won', `${wonN} of ${list.length}`),
          o.f.record
            ? RaceOver.chip(o.f.record.before ? 'New track record' : 'First track record', esc((o.f.record.now / 1000).toFixed(3)), 'rec')
            : o.f.fastest
              ? RaceOver.chip('Fastest lap · ' + RaceOver.brief(o.f.fastest.name), esc((o.f.fastest.time / 1000).toFixed(3)), 'fl')
              : ''
        ].filter(Boolean),
        track: list,
        standings: RaceOver.heatStandings(roHeatRows(list), {
          title: 'Final standings',
          heatNames: list.filter(x => !x.final).map(x => x.name),
          byPoints: byPts,
          finals: finalsOn,
          laneColor: roColor
        }),
        last: finalH ? roHeatOf(finalH) : null,
        byPoints: byPts && !(finalH && finalH.final),
        checked: finalH ? roChecked(list.indexOf(finalH)) : null
      };
    }
    const opts = {
      f: o.f,
      kind: shootout ? 'qualifying' : setup.ofType || setup.sessionType,
      kicker: `${shootout ? 'Qualy Shootout over' : heats ? 'Event over' : ({ qualifying: 'Qualifying over', practice: 'Practice over' } as Record<string, string>)[setup.ofType || setup.sessionType] || 'Race over'} · ${setup.name} · ${r!.track.name}`,
      lead: setup.sessionType === 'race' ? 'time' : 'laps', // (what the winner's row says: its time, or its laps in a race by time)
      view: live.roView,
      champ,
      again: !r!.event, // (an event goes on to its next part)
      goPart: r!.event && live.evNext ? 'Go to ' + live.evNext.label.toLowerCase() : '',
      announce: !!audioSet && !tokens,
      saved: `✓ Saved · ${o.laps} ${o.laps === 1 ? 'lap' : 'laps'}${roCheckedLine(o.session)}`,
      checked: !heats && o.session.checked ? o.session.checked : null,
      laneColor: roColor,
      // (2.5.3) the Photo finish: a race by laps or time, not by points or by distance (the lanes then drive different laps), not Time Tokens or Solo; the
      // lane lengths in metres and the unit of the screen
      photo:
        !heats &&
        !tokens &&
        !solo &&
        ['race', 'timed', 'endurance'].includes(setup.sessionType) &&
        setup.resultBy !== 'points' &&
        !Distance.isOn(setup) &&
        !Distance.compareOn(setup)
          ? { lens: laneLens, unit: Speed.distUnitOf(state.settings) }
          : null,
      ...extra
    };
    // (2026-12) the look of the screen: Customization › Race Results Screen (the standard follows the theme of the race's layout)
    Object.assign(opts, { look: RaceOver.lookOf(state.settings.resultsLook, layout?.widgetTheme) });
    ui('raceover').innerHTML = RaceOver.overHtml(opts);
    // (the second screen) the same without the buttons; along the bottom the next round of a championship, or the club
    const club = (state.settings.appName || '').trim(),
      nx = champ && champ.next;
    roTv(
      'over',
      RaceOver.tvHtml('over', {
        ...opts,
        foot: champ
          ? {
              kicker: 'Next in ' + champ.name,
              items: nx
                ? [{ text: nx.label + (nx.track ? ' · ' + nx.track : ''), cls: 'ch' }]
                : [{ text: 'The season is complete', cls: 'ch' }],
              note: nx ? nx.date : ''
            }
          : {
              kicker: live.evNext ? 'Next' : 'Thank you for racing',
              items: live.evNext ? [{ text: live.evNext.label, cls: 'ch' }] : club ? [{ text: club }] : [],
              note: shootout
                ? 'Every round of this shootout is in the results'
                : heats
                  ? 'Every heat of this event is in the results'
                  : 'Every lap of this race is in the results'
            }
      })
    );
  }
  // (2.4.0) "· Result checked · 2 changes · 1 race run again" after Saved, when the review changed something
  function roCheckedLine(session: { heatResults?: SF.HeatResult[]; checked?: unknown }) {
    const all = heats
        ? (session.heatResults || []).map((h: SF.HeatResult) => h.checked).filter(Boolean)
        : session.checked
          ? [session.checked]
          : [],
      n = all.reduce((a: any, x: any) => a + (x.changes || []).length, 0), // any: the count so far; any: a review's record of a heat result (untyped)
      again = all.filter((x: any) => x.reruns).length; // any: a review's record of a heat result (untyped)
    if (!n && !again) return '';
    return ` <i class="ro-checkedtxt">· Result checked${n ? ` · ${n} ${n === 1 ? 'change' : 'changes'}` : ''}${again ? ` · ${again} ${again === 1 ? 'race' : 'races'} run again` : ''}</i>`;
  }
  // what the second screen shows after a race (or in a break): sent with the live messages, until the next heat starts
  function roTv(kind: string, html: string) {
    live.afterTv = { kind, key: kind + ':' + (live.afterTvN = (live.afterTvN || 0) + 1), html };
    live.lastShare = -1e9;
    share();
  }
  async function roStart(session: any, savedId: any, laps: any) {
    // any: the session as it was saved (its fields are read and copied); any: the id it was saved under; any: its laps
    const s = { ...session, id: savedId };
    // the lane and the picture of every row: a race knows the car of each driver; an event of heats, the lane of the last heat
    s.standings = (session.standings || []).map((x: any) => {
      // any: a saved standings row (its participant may be missing)
      const car = !heats
          ? (solo && eng.cars.find((c: SF.Car) => c.driverId === x.driverId && eng.lapsOf(c) === x.laps && c.best === x.best)) || // (audit 2026-11, Solo: one driver and car)
            eng.cars.find((c: SF.Car) => c.driverId === x.driverId && c.carId === x.carId)
          : null,
        p = heats ? people[x.participant] : car;
      return { ...x, lane: car ? car.lane : null, avatar: (p && p.avatar) || '' };
    });
    if (heats) {
      const list = heatListOf(),
        lastLane = new Map();
      list.forEach(h => h.rows.forEach(y => Number.isInteger(y.lane) && lastLane.set(y.participant, y.lane)));
      s.standings.forEach((x: SF.Standing) => (x.lane = lastLane.has(x.participant) ? lastLane.get(x.participant) : null));
    }
    live.roView = '';
    live.ro = {
      session: s,
      laps: laps.length,
      f: RaceOver.figures(s, laps, { recordBefore: Number.isFinite(base.track) ? base.track : Infinity, trackName: r!.track.name }),
      champ: null
    };
    roOver();
    roShow('over');
    if (r!.champ && typeof champData === 'function') {
      try {
        live.ro.champ = await roChamp(savedId, true);
      } catch (x: unknown) {
        // any: a thrown error (its message is read)
        live.ro.champ = null;
        roSay('The championship points could not be awarded: ' + (x as Error).message + '. Award them in Database › Results.');
        return;
      }
      roOver();
    }
  }
  live.roDraw = (which: string) => (which === 'break' ? roBreak(true) : roOver()); // for automated tests
  async function roPrint() {
    const s = live.ro && live.ro.session;
    if (!s) return;
    try {
      const [tracks, cars] = await Promise.all([api.list('tracks'), api.list('slotcars')]);
      const options = await pdfChoice(s, Stats.forSession(s, live.laps, tracks, cars));
      if (!options) return;
      roSay('Making the PDF…');
      const res = await api.exportPdf(
        Report.sessionHtml({
          session: s,
          laps: live.laps,
          tracks,
          cars,
          options: { ...options, tyreWorn: state.settings.tyreWornRed === true },
          unit: Speed.unitOf(state.settings),
          distUnit: Speed.distUnitOf(state.settings)
        }),
        Report.fileName(s)
      );
      roSay(res.saved ? 'Saved to ' + res.path : 'Export cancelled.');
    } catch (x: unknown) {
      // any: a thrown error (its message is read)
      roSay('Could not make the PDF: ' + (x as Error).message);
    }
  }
  // (2026-12) the result card: one picture of the result (1080 x 1350, Grand Prix TV look) to post or share; the winner's picture goes in
  // as data, since the card is made in a window that may load nothing else
  async function roShare() {
    const o = live.ro;
    if (!o || !o.session || !o.f || !o.f.winner) return;
    const asData = async (src: string) => {
      try {
        if (!src) return '';
        const blob = await (await fetch(src)).blob();
        if (!/^image\/(png|jpeg|webp|gif)$/.test(blob.type) || blob.size > 6e6) return '';
        return await new Promise<string>(res => {
          const r = new FileReader();
          r.onload = () => res(String(r.result || ''));
          r.onerror = () => res('');
          r.readAsDataURL(blob);
        });
      } catch {
        return '';
      }
    };
    try {
      const w = o.f.winner,
        s = o.session,
        src = w.avatar ? w.avatar : RaceOver.pictureOf(null, w.lane); // (SlotForge Grid: car 9 on takes the 8 helmets again)
      roSay('Making the result card…');
      const html = RaceOver.shareCardHtml({
        f: o.f,
        title: s.setupName || s.name || 'Race result',
        track: s.trackName || '',
        date: new Date(s.date).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }),
        laneColor: roColor,
        picture: await asData(src)
      });
      const name =
        String(`${s.setupName || 'Race'} ${new Date(s.date).toISOString().slice(0, 10)}`).replace(/[\\/:*?"<>|]+/g, '-') + '.png';
      const res = await api.exportPng(html, name);
      roSay(res.saved ? 'Saved to ' + res.path : 'Export cancelled.');
    } catch (x: unknown) {
      roSay('Could not make the result card: ' + (x as Error).message);
    }
  }
  const roHome = () => {
    if (raceActive()) return;
    state.tab = 'home';
    render();
  };
  async function roAct(act: string) {
    const o = live.ro;
    if (act === 'home' || act === 'event-next') return roHome(); // (event-next: Home has the next part ready)
    if (act === 'again') {
      // the same setup, drivers and cars: they are still chosen on Home, so Home starts it as Start race does (with its checks)
      roHome();
      // (Home draws itself again while it loads: Start is pressed once the same button has been there, enabled, for a moment; at most 8 seconds)
      let seen = null as HTMLElement | null,
        tries = 0;
      const tick = () => {
        if (state.tab !== 'home' || ++tries > 32) return;
        const b = document.getElementById('start');
        if (b && !b.disabled && b === seen) return b.click();
        seen = b && !b.disabled ? b : null;
        setTimeout(tick, 250);
      };
      setTimeout(tick, 400);
      return;
    }
    if (act === 'print') return roPrint();
    if (act === 'share') return roShare();
    if (act === 'results' && o) {
      state.focusSession = o.session.id;
      state.resultsSub = 'racing';
      state.sub = 'results';
      state.tab = 'database';
      return render();
    }
    if (act === 'announce' && live.audioSummary) return live.audioSummary();
    if (act === 'start') return actions.start();
    if (act === 'screen') return roShow('');
    if (act === 'heatprint' && ui('heatprint')) return ui('heatprint').click();
    if (act === 'endevent') return actions.stop();
    if (act === 'champ-next' && o && o.champ) {
      if (state.settings.champId !== o.champ.c.id) state.settings = await api.setSettings({ champId: o.champ.c.id });
      return roHome(); // (Home loads the next session of the championship by itself)
    }
    if (['champ-undo', 'champ-off', 'champ-award'].includes(act) && o && o.champ) {
      if (
        act === 'champ-off' &&
        !(await Dialog.confirm(
          'Do not count this race for the championship?\n\nIt stays in the results as a normal race and gives no points, and the Home tab offers the session again. You can count it again later in Database › Results.',
          { ok: 'Do not count it' }
        ))
      )
        return;
      try {
        const D = await champData({ sessionIds: [o.champ.id] }),
          s = D.sessions.find((x: SF.Session) => x.id === o.champ.id);
        const mode = ({ 'champ-undo': 'undo', 'champ-off': 'off', 'champ-award': 'award' } as Record<string, string>)[act];
        for (const p of ChampPts.awardPatches(D.sessions, s, mode, new Date().toISOString()))
          await api.update('sessions', p.id, { champ: p.champ });
        o.champ = await roChamp(o.champ.id, false);
      } catch (x: unknown) {
        // any: a thrown error (its message is read)
        roSay('Could not save: ' + (x as Error).message);
        return;
      }
      roOver();
    }
  }
  ['raceover', 'racebreak'].forEach(id => {
    if (ui(id))
      ui(id).onclick = (ev: MouseEvent & { target: Element }) => {
        const b = ev.target.closest && ev.target.closest('[data-ro]'),
          menu = ui(id).querySelector?.('.ro-menu[open]');
        // (the More menu closes after a choice and after a click beside it)
        if (menu && (b || !menu.contains(ev.target))) menu.open = false;
        if (b && /^view:/.test(b.dataset.ro)) {
          const view = b.dataset.ro.slice(5);
          if (RaceOver.show(ui(id), view)) live.roView = view;
        } else if (b) roAct(b.dataset.ro);
      };
  });
  if (ui('robackbreak')) ui('robackbreak').onclick = () => roShow('break');

  // (2.4.0 review) a pre-race call that is still being said never starts the lights of a race that is over
  function endCall() {
    live.callRun = -1;
    live.calling = false;
    clearTimeout(live.callTimer);
  }
  async function finishAll() {
    if (mc && heats) live.classResultRows = MultiClass.eventRows(heat, people, live.laps, heat.spentBy(), live.extraBy);
    if (live.calling || live.phase === 'between') Sound.stop(); // (2.4.0 review: the event ends in a break: the pre-race call and the paddock loop stop, no lights go out to stop them)
    endCall();
    live.phase = 'finished';
    clearInterval(live.timers);
    stopBreak();
    live.sim.forEach(clearTimeout);
    document.removeEventListener('keydown', live.key);
    if (heats) shareStatic(); // (the last heat is recorded: the other screens get what all the heats left behind, for a leaderboard that counts over all heats, and do not add the heat on the screen to it again)
    update();
    const date = new Date().toISOString();
    let standings,
      laps = live.laps;
    if (heats) {
      const teamStanding = (o: SF.HeatOverallRow) => {
        // a team that raced as a team: the team is the row, with the drivers who drove for it
        const mine = laps.filter((l: SF.NewLap) => l.teamId === o.teamId),
          ids: string[] = [];
        mine.forEach((l: SF.NewLap) => {
          if (l.driverId && !ids.includes(l.driverId)) ids.push(l.driverId);
        });
        const sts = live.stintBy.get(o.participant) || []; // (an Endurance Race: how long every driver was at the wheel, and the stints)
        return {
          asTeam: true,
          driverId: '',
          driverName: o.teamName || '',
          teamId: o.teamId || '',
          teamName: o.teamName || '',
          bestBy: bestByOf(mine, o.best),
          drivers: ids.map(id => ({
            driverId: id,
            driverName: nameOf('drivers', drivers, id),
            laps: mine.filter((l: SF.NewLap) => l.driverId === id).length,
            ...(sts.length
              ? {
                  ms: sts.filter((q: SF.SavedStint) => q.driverId === id).reduce((n: number, q: SF.SavedStint) => n + q.ms, 0),
                  ...(enDist
                    ? {
                        meters:
                          Math.round(
                            sts
                              .filter((q: SF.SavedStint) => q.driverId === id)
                              .reduce((n: number, q: SF.SavedStint) => n + (q.meters || 0), 0) * 100
                          ) / 100
                      }
                    : {})
                }
              : {})
          })),
          ...(sts.length
            ? {
                stints: sts.map((q: SF.SavedStint) => ({
                  driverId: q.driverId,
                  driverName: q.driverName,
                  laps: q.laps,
                  ms: q.ms,
                  from: q.from,
                  to: q.to,
                  heat: q.heat,
                  ...(enDist ? { meters: q.meters } : {}),
                  ...(q.final ? { final: q.final } : {})
                }))
              }
            : {})
        };
      };
      standings = heat.overall().map((o: SF.HeatOverallRow) => ({
        ...(rulePlan ? { pluginPoints: o.pluginPoints || 0 } : {}),
        participant: o.participant,
        pos: o.pos,
        ...(o.dq ? { dq: true } : {}),
        driverId: o.driverId,
        carId: o.carId,
        driverName: o.driverName,
        carName: o.carName,
        laps: o.laps,
        points: o.points,
        best: o.best,
        total: null,
        ...(shootout ? { rounds: shootRoundsOf(o.participant) } : {}), // (2.7.1: the best lap and the lane of every round)
        ...(o.asTeam ? teamStanding(o) : o.teamId ? { teamId: o.teamId, teamName: o.teamName } : {}),
        ...(o.adjMs ? { adjMs: o.adjMs } : {}),
        ...(o.adjLaps ? { adjLaps: o.adjLaps } : {}),
        ...(o.adjPoints ? { adjPoints: o.adjPoints } : {}),
        ...(o.damageNote ? { damageNote: o.damageNote, damagePoints: o.damagePoints, repairs: o.repairs, repairMs: o.repairMs } : {}),
        ...(o.failureNote
          ? { failureNote: o.failureNote, failures: o.failures, failureRepairs: o.failureRepairs, failureMs: o.failureMs }
          : {}),
        ...(live.extraBy.has(o.participant) && live.extraBy.get(o.participant).has
          ? { pits: live.extraBy.get(o.participant).pits, pitTime: live.extraBy.get(o.participant).pitTime }
          : {}),
        ...(penCfg.on && live.extraBy.has(o.participant) ? { penaltyPoints: live.extraBy.get(o.participant).pen } : {}),
        ...(live.tyreBy.has(o.participant) ? { tyres: live.tyreBy.get(o.participant) } : {}),
        ...(o.incidents ? { incidents: o.incidents } : {}), // (review: what the device saw in all the heats, added up)
        ...(o.trigger ? { trigger: o.trigger } : {}), // (O12, O15: the trigger and the lane changes of all the heats, added up)
        ...(o.lanes ? { lanes: o.lanes } : {}),
        ...(o.ledger ? { ledger: o.ledger } : {}), // (race systems: the incident ledgers of all the heats, added up)
        ...(o.sectors ? { sectors: o.sectors } : {}), // (review: the best of each sector over the heats)
        ...(scoreCol
          ? {
              score: o.score,
              counted: o.counted,
              heats: o.heats,
              dropped: o.dropped.length ? o.dropped : undefined,
              ...(o.measure ? { measure: o.measure } : {}),
              ...(o.timeAll !== undefined ? { timeAll: o.timeAll } : {})
            }
          : {}),
        ...(heat.scoring.byTime ? { incomplete: o.incomplete, estimated: o.estimated } : {}),
        ...(finalsOn && o.finalName ? { finalName: o.finalName, ...(o.finalPos !== null ? { finalPos: o.finalPos } : {}) } : {}),
        ...(finalsOn && fmode.finalMode === 'added' && o.finalPos !== null
          ? {
              heatScore: o.heatScore,
              finalPoints: o.finalPoints,
              finalLaps: o.finalLaps,
              ...(o.measure ? { finalDist: o.finalDist } : {}),
              ...(heat.scoring.byTime ? { finalTime: o.finalTime } : {})
            }
          : {})
      }));
    } else {
      const teamRow = (c: SF.Car) => {
        // an Endurance Race: the team is the row, with the drivers who drove for it (their laps and time at the wheel) and the stints
        const mine = lapRows(c, date, {});
        return {
          asTeam: true,
          driverId: '',
          driverName: c.teamName || '',
          bestBy: bestByOf(mine, c.best),
          drivers: driversOf(c, mine),
          stints: stintsOf(c).map(q => ({
            driverId: q.driverId,
            driverName: q.driverName,
            laps: q.laps,
            ms: q.ms,
            from: q.from,
            to: q.to,
            by: q.by,
            ...(enDist ? { meters: q.meters } : {})
          }))
        };
      };
      standings = eng.standings().map((x: SF.RaceStanding) => ({
        ...(rulePlan
          ? { pluginPoints: eng.pluginPointsOf(x.car, x.pos), pluginTimeMs: eng.pluginTimeOf(x.car), pluginLaps: x.car.pluginLaps || [] }
          : {}),
        pos: x.pos,
        driverId: x.car.driverId,
        carId: x.car.carId,
        ...(x.car.teamId ? { teamId: x.car.teamId, teamName: x.car.teamName } : {}),
        driverName: x.car.driverName,
        carName: x.car.carName,
        ...(!solo && Number.isInteger(x.car.lane) && x.car.lane >= 0 ? { lane: x.car.lane } : {}), // (2.5.4: the car slot, from 0, for a driver's page)
        laps: eng.lapsOf(x.car),
        best: x.car.best,
        total: x.car.total,
        ...(x.car.joined ? { joinedLap: x.car.joined.lap, ...(eng.joinPolicy === 'timed' ? { unclassified: true } : {}) } : {}), // (SlotForge Grid, Carrera 3A: it hopped in)
        dq: x.car.dq || undefined,
        retired: (x.car.retired && !x.car.dq) || undefined,
        ...(x.car.retiredBy === 'director' && !x.car.dq ? { dnf: true } : {}), // (2.5.2: retired by the Race Director)
        ...(x.car.sector
          ? { sector: x.car.sector, ...(eng.sectorName(x.car.sector) ? { sectorName: eng.sectorName(x.car.sector) } : {}) }
          : {}),
        ...(x.car.adjMs ? { adjMs: x.car.adjMs } : {}),
        ...(x.car.adjLaps ? { adjLaps: x.car.adjLaps } : {}),
        ...(eng.bopNoteOf(eng.cars.indexOf(x.car)) ? { bopNote: eng.bopNoteOf(eng.cars.indexOf(x.car)) } : {}),
        ...(eng.damageNoteOf(eng.cars.indexOf(x.car))
          ? {
              damageNote: eng.damageNoteOf(eng.cars.indexOf(x.car)),
              damagePoints: x.car.dmgTotal,
              repairs: x.car.repairs.filter((q: SF.Repair) => !q.out).length,
              repairMs: x.car.repairMs,
              ...(x.car.dmgOut ? { damageOut: x.car.dmgOut } : {})
            }
          : {}),
        ...(eng.failureNoteOf && eng.failureNoteOf(eng.cars.indexOf(x.car))
          ? {
              failureNote: eng.failureNoteOf(eng.cars.indexOf(x.car)),
              failures: x.car.failN,
              failureRepairs: Failures.repairsOf(x.car),
              failureMs: x.car.failMs,
              ...(x.car.failOut ? { failureOut: x.car.failOut } : {})
            }
          : {}),
        ...(eng.tyreNoteOf(eng.cars.indexOf(x.car)) ? { tyreNote: eng.tyreNoteOf(eng.cars.indexOf(x.car)) } : {}), // (what Balance of Power and the tyres did to the car, in words)
        ...(hasPits(x.car) ? pitFigures(x.car) : {}),
        ...(Incidents.of(eng.events, eng.cars.indexOf(x.car)) ? { incidents: Incidents.of(eng.events, eng.cars.indexOf(x.car))! } : {}), // (SlotForge Grid: what the device saw)
        ...(DeviceStats.use(x.car) ? { trigger: DeviceStats.use(x.car)! } : {}), // (O12: how the trigger was used, oXigen)
        ...(DeviceStats.lanes(x.car) ? { lanes: DeviceStats.lanes(x.car)! } : {}), // (O15: the lane changes, oXigen)
        ...(typeof IncidentLedger !== 'undefined' && IncidentLedger.summary(x.car, eng.endAt ?? undefined)
          ? { ledger: IncidentLedger.summary(x.car, eng.endAt ?? undefined)! }
          : {}), // (race systems: the incident ledger in short)
        ...(typeof SectorTimes !== 'undefined' && SectorTimes.saved(x.car.splits) ? { sectors: SectorTimes.saved(x.car.splits)! } : {}), // (phase 7: the best sector times from the Check Lanes)
        ...(Number(x.car.trap?.best) > 0 ? { topSpeed: x.car.trap!.best } : {}), // (Scalextric Pro: the speed trap, metres per second)
        ...(penCfg.on || rulePlan
          ? { penaltyPoints: x.car.points, penalty: eng.penMs(x.car) + eng.pluginTimeOf(x.car), dq: x.car.dq || undefined }
          : eng.penMs(x.car)
            ? { penalty: eng.penMs(x.car) }
            : {}), // (audit 2.2.5: time the race added without a penalty system, such as the red-flag result time, is saved as the review showed it)
        ...(eng.twStintsOf && eng.twStintsOf(eng.cars.indexOf(x.car)) ? { tyres: eng.twStintsOf(eng.cars.indexOf(x.car)) } : {}),
        ...(x.car.en ? { ...teamRow(x.car), ...(x.car.swapLost ? { swapLost: x.car.swapLost } : {}), swaps: x.car.en.swaps } : {})
      }));
      eng.paddockReview?.((c: SF.Car, n: number) => (c.en ? Endurance.driverAtLap(c.en, n) : c.driverId));
      laps = [];
      eng.cars.forEach((c: SF.Car) => laps.push(...lapRows(c, date, {})));
    }
    if (!laps.length) {
      const replayLaps = heats
        ? (live.rivalHeats || []).some((h: { rivals: { laps: number }[] }) => h.rivals.some((x: { laps: number }) => x.laps > 0))
        : eng.rivals?.some((c: SF.Car) => c.laps.length);
      if (!replayLaps) {
        if (!(await clearCheckpoint())) return;
        ui('msg').textContent = 'No laps were recorded, so nothing was saved.';
        return;
      }
      // A deliberately fast virtual finisher can end the race before the first
      // physical crossing. Save its replay result without creating human results.
      standings = [];
    }
    const changes = heats ? null : systemChanges();
    const session: any = {
      // any: the session as it is saved, built field by field below
      saveKey: storageRunId,
      ...(paddockJournal ? { paddockJournal } : {}),
      ...(rulePlan ? { rulePlugin: rulePlan } : {}),
      ...(resourceState ? { resourceRunId: resourceState.runId, resources: structuredClone(resourceState) } : {}),
      audioSetId: setup.audioSet || '',
      setupName: setup.name,
      sessionType: shootout ? 'qualifying' : setup.ofType || setup.sessionType, // (2.7.1: a Qualy Shootout is saved as a qualifying, so pole, the lane choice, the championships and the records take it as one)
      ...(shootout ? { shootout: { minutes: shootout.minutes.slice(), groups: heat.rounds ? heat.rounds.groups : 1 } } : {}),
      trackId: r!.track.id,
      trackName: r!.track.name,
      date,
      ...(r!.champ ? { champ: r!.champ } : {}),
      ...(r!.event ? { raceEvent: { id: r!.event.id, part: r!.event.part, before: r!.event.part === 'race' ? r!.event.before : [] } } : {}),
      endedBy: heats ? '' : eng.endedBy,
      ...(deviceDeslots ? { offTracks: true } : {}),
      ...(Distance.compareOn(setup) ? { compareBy: 'distance' } : {}),
      ...(!heats && eng.resumes ? { resumed: eng.resumes } : {}),
      ...(heats && live.resumeCount ? { resumed: live.resumeCount } : {}),
      ...(changes && changes.length ? { systemChanges: changes } : {}),
      standings,
      ...(!heats && eng.weatherNote() ? { weatherNote: eng.weatherNote() } : {}),
      ...(!heats && live.rvChanges.length ? { checked: { changes: Review.keepChanges(live.rvChanges) } } : {}) // (2.4.0: what the review changed before saving)
    };
    if (mc) {
      session.multiclass = mc;
      const ranked = heats ? heat.overall() : eng.standings(),
        classRows = heats ? heat.classOverall() : eng.classStandings!();
      session.standings.forEach((row: SF.Standing, i: number) => {
        row.raceClass = (heats ? people[ranked[i]?.participant] : ranked[i]?.car)?.raceClass || '';
      });
      session.classStandings = classRows
        .map((x: SF.HeatOverallRow | SF.RaceClassStanding) => {
          const i = heats
              ? ranked.findIndex((r: SF.HeatOverallRow) => r.participant === x.participant)
              : ranked.findIndex((r: SF.RaceStanding) => r.car === x.car),
            base = session.standings[i];
          return base
            ? {
                ...base,
                classPos: x.classPos,
                className: x.className,
                classColor: x.classColor,
                classGap: x.classGap,
                ...(heats ? { classPoints: x.classPoints, score: x.score, counted: x.counted, dropped: x.dropped, points: x.points } : {})
              }
            : null;
        })
        .filter(Boolean);
    }
    if (paddockJournal) {
      const totals = heats
        ? laneCars
          ? SwapSeats.carTimes(heat.results) // (Swap Seats: the time of every lane car, over all its drivers)
          : new Map(heat.spentBy().map((x: [number, number]) => [people[x[0]]?.carId, x[1]]))
        : new Map(eng.cars.map((c: SF.Car) => [c.carId, eng.spentOf(c, eng.endAt, true)]));
      paddockJournal.classifiedTimes = Object.fromEntries(totals);
    }
    if (!heats) {
      session.rulesSnapshot = eng.rulesSnapshot();
      if (eng.rivals?.length) {
        session.virtualRivals = VirtualRival.summary(eng);
        if (eng.ghostSummary?.()) session.ghost = eng.ghostSummary(); // (phase 7: the ghost car's format, pace and the laps it was beaten on)
        session.rivalClassification = eng.displayStandings().map((x: SF.RaceStanding & { physicalPos?: number }) => ({
          driverId: x.car.driverId,
          pos: x.pos,
          physicalPos: x.physicalPos,
          virtualRival: !!x.car.virtualRival,
          comparisonOnly: !!x.car.comparisonOnly
        }));
      }
    }
    if (heats && shootout) {
      // (2.7.1) a Qualy Shootout keeps its rounds (the heats it was raced as); it is ranked by the fastest lap, as a qualifying
      session.heatResults = heat.results.map((h: any, i: number) => ({
        heat: h.heat,
        name: heat.raceName(i), // ("Round 2": the results and the PDF say the round)
        ...(h.checked ? { checked: h.checked } : {}),
        rows: h.rows
      })); // any: a heat result of the engine (untyped)
    } else if (heats) {
      session.resultBy = heat.scoring.byTime ? 'time' : mc?.pointsMode === 'class' && setup.resultBy === 'points' ? 'laps' : setup.resultBy;
      if (mc) session.classResultBy = heat.scoring.byTime ? 'time' : setup.resultBy;
      const wn = heat.results.map((h: SF.HeatResult) => h.weatherNote || ''),
        wxAll = wn.length > 0 && wn[0] !== '' && wn.every((n: string) => n === wn[0]); // the weather of the heats: said once when it was the same in every heat, otherwise with every heat
      if (wxAll) session.weatherNote = wn[0];
      if (rivalEntries.length) session.virtualRivals = live.rivalHeats || [];
      if (laneCars) session.laneCars = SwapSeats.keep(laneCars); // (Swap Seats: the car of every lane)
      session.heatResults = heat.results.map((h: any) => ({
        // any: a heat result of the engine (untyped)
        heat: h.heat,
        ...(h.rulesSnapshot ? { rulesSnapshot: h.rulesSnapshot } : {}),
        ...(h.final ? { final: h.final } : {}),
        ...(h.weatherNote && !wxAll ? { weatherNote: h.weatherNote } : {}),
        ...(h.systemChanges && h.systemChanges.length ? { systemChanges: h.systemChanges } : {}),
        ...(h.checked ? { checked: h.checked } : {}),
        rows: h.rows
      }));
      if (scoreNote) session.scoring = heat.scoring;
      if (finalsOn) session.finals = { finals: fmode.finals, finalMode: fmode.finalMode };
    }
    try {
      ui('msg').textContent = 'Saving the results…'; // (2.5.2: said while it is on its way, as a Time Token session does)
      live.saving = true;
      if (api.saveResume && !(await checkpoint(true))) throw Error('Recovery could not be saved. Retry saving before finalizing.');
      live.cpOff = true;
      if (solo) {
        // (2.5.2 Solo) the one car's laps
        session.solo = true;
        session.soloTable = Solo.table(eng.cars); // (by car, for the results)
        session.standings = session.standings.filter((x: SF.Standing) => Number(x.laps) > 0);
      }
      const savedId = await api.saveSession(session, laps);
      live.saving = false;
      live.rescue = null;
      if (live.awake && api.raceAwake) {
        live.awake = false; // (saved: the computer may sleep again)
        api.raceAwake(false).catch(() => {});
      }
      live.audioSavedId = savedId;
      try {
        AudioCalls.resultCalls(session, audioSet || {}).forEach(e =>
          Sound.say(audioSet, e.call, { ...audioCommon(), ...e.vars }, undefined, undefined, e.facts)
        );
      } catch (audioError) {
        /* Saving succeeded even if a voice fails. */
      }
      const cleared = await clearCheckpoint();
      ui('msg').textContent =
        (cleared ? '' : 'The race is saved, but its recovery data could not be removed: Home may offer it again; choose Delete there. ') + // (audit 2026-11: not hidden)
        `Saved ${laps.length} laps.${r!.champ ? ' It is part of ' + (r!.champ.name || 'the championship') + '.' : ''} See Database > Results and Records.`;
      if (r!.event) {
        // (one event) Home goes on to the next part; after the race the event is over
        const tag = RaceEvent.after(r!.event, RaceEvent.kept(r!.event.part, savedId, session.standings));
        live.evNext = tag ? r!.event.parts.find(p => p.part === tag.part) || null : null;
        try {
          state.settings = await api.setSettings({ eventTags: RaceEvent.withTag(state.settings.eventTags, r!.event.setupId, tag) });
        } catch (x) {
          /* Home stays on this part: another one can be chosen there */
        }
      }
      if (r!.champ && state.settings && state.settings.champTag) {
        try {
          state.settings = await api.setSettings({ champTag: null });
        } catch (x) {
          /* the card on Home stays as it was */
        }
      } // (the next race is a normal race until a session is loaded again)
      await ghostLearn();
      // (2.4.0) Race over: the result as a broadcast graphic, the championship with the points of this race awarded (Undo is there)
      if (typeof RaceOver !== 'undefined') roStart(session, savedId, laps).catch(() => roShow(''));
    } catch (x: unknown) {
      // any: a thrown error (its message is read)
      live.cpOff = false;
      live.saving = false;
      live.rescue = { session, laps }; // (2.5.2: what Save results to a file writes)
      ui('msg').textContent =
        'Could not save the results: ' + (x as Error).message + ' Nothing is lost yet: the race stays here until it is saved. ';
      const retry = document.createElement('button');
      retry.className = 'btn primary';
      retry.textContent = 'Retry saving results';
      retry.onclick = () => finishAll();
      const file = document.createElement('button');
      file.className = 'btn';
      file.textContent = 'Save results to a file…';
      file.title = 'An export file that Import (App Settings, Backups and storage) reads back later';
      file.onclick = () => saveResultsFile();
      ui('msg').append(retry, ' ', file);
    }
  }
  // (2.5.2) Save results to a file: the result that could not be saved (or, while the race runs, the standings and laps so far, not checked) as an
  // export file that Import reads back
  function rescueSoFar() {
    // (follow-up audit) the laps of the race that is racing now come from its cars (a single race keeps them there until the end); in a heat race
    // they go with the laps of the heats already recorded, and the standings are the overall result so far
    const date = new Date().toISOString(),
      racing = ['countdown', 'running', 'paused', 'review'].includes(live.phase) && eng.status !== 'ready',
      now: SF.NewLap[] = [];
    if (racing) {
      const extra = heats ? { heat: heat.idx + 1 } : {};
      eng.cars.filter((c: SF.Car) => !c.virtualRival).forEach((c: SF.Car) => now.push(...lapRows(c, date, extra)));
    }
    if (heats && heat.results.length) {
      const ov = heat.overall();
      return {
        session: {
          setupName: setup.name || 'Race',
          sessionType: shootout ? 'qualifying' : setup.ofType || setup.sessionType,
          trackId: r!.track.id,
          trackName: r!.track.name,
          date,
          endedBy: 'rescued',
          note: `Saved to a file during the event, when it could not be saved for recovery: the overall result after ${heat.results.length} heat${heat.results.length === 1 ? '' : 's'}, not checked${racing ? ', and the laps of the heat that was racing' : ''}.`,
          standings: ov.map((o: SF.HeatOverallRow, i: number) => ({
            pos: o.pos || i + 1,
            driverId: o.driverId || '',
            driverName: o.driverName || o.teamName || '',
            ...(o.teamId ? { teamId: o.teamId, teamName: o.teamName } : {}),
            laps: o.laps,
            ...(Number.isFinite(o.points) ? { points: o.points } : {}),
            best: o.best
          }))
        },
        laps: (live.laps || []).concat(now)
      };
    }
    const rows = eng.standings().map((x: SF.RaceStanding) => ({
      pos: x.pos,
      driverId: x.car.driverId || '',
      driverName: x.car.driverName || '',
      carId: x.car.carId || '',
      carName: x.car.carName || '',
      ...(x.car.teamId ? { teamId: x.car.teamId, teamName: x.car.teamName } : {}),
      lane: x.car.lane,
      laps: eng.lapsOf(x.car),
      best: x.car.best,
      total: x.car.total,
      ...(x.car.dq ? { dq: true } : {}),
      ...(x.car.retired && !x.car.dq ? { retired: true } : {})
    }));
    return {
      session: {
        setupName: (setup.name || 'Race') + (heats ? ' · ' + heat.raceName(heat.idx) : ''),
        sessionType: shootout ? 'qualifying' : setup.ofType || setup.sessionType,
        trackId: r!.track.id,
        trackName: r!.track.name,
        date,
        endedBy: 'rescued',
        note: 'Saved to a file during the race, when it could not be saved for recovery: the standings at that moment, not checked.',
        standings: rows
      },
      laps: (live.laps || []).concat(now)
    };
  }
  async function saveResultsFile(): Promise<any> {
    // any: what Dialog.alert gives, or nothing (unknown would need every path to return)
    if (!api.rescueResults) return Dialog.alert('This window cannot save files.');
    const d = live.rescue || rescueSoFar();
    let res;
    try {
      res = await api.rescueResults(d.session, d.laps, d.session.setupName);
    } catch (x: unknown) {
      // any: a thrown error (its message is read)
      res = { saved: false, error: (x as Error).message || String(x) };
    }
    if (res && res.saved)
      await Dialog.alert(
        `Saved to ${res.path}.

Import it later in App Settings, Backups and storage. ${live.rescue ? 'Retry saving results stays on the race screen.' : 'The race goes on.'}`,
        { title: 'Results saved to a file' }
      );
    else await Dialog.alert('The file could not be written either: ' + ((res && res.error) || 'no answer') + '.', { title: 'Not saved' });
  }

  // ---- the controls (widgets and keys do the same things) ----
  // five lights, one per second; when all are on, a random wait (set in the race setup), then go() is called (lights out)
  function runLights(go: () => void, restart = false) {
    const id = (live.runId = (live.runId || 0) + 1); // pressing red again during a restart cancels this run
    // (SlotForge Grid, Carrera) a device that runs the start lights itself (the Control Unit): the race shows its lights and goes at its GO.
    // show(n) and go() do nothing once this countdown is over (aborted, red again, the screen left); show says whether it still is.
    // A restart after a red flag counts down here when the device asks for it (softRestart: the CU's fuel, which START would refill)
    if (live.device && live.device.startLights && !(restart && live.device.softRestart && live.device.softRestart())) {
      const mine = () => live.phase === 'countdown' && live.runId === id;
      return live.device.startLights(
        (n: number) => {
          if (mine()) {
            live.lights = n;
            update();
          }
          return mine();
        },
        () => {
          if (mine()) go();
        }
      );
    }
    const num = (v: unknown, d: number) =>
      v === '' || v === undefined || v === null || !Number.isFinite(Number(v)) ? d : Math.max(0, Number(v));
    const lo = num(setup.lightsMin, 1),
      hi = num(setup.lightsMax, 5),
      a = Math.min(lo, hi),
      b = Math.max(lo, hi);
    let n = 0;
    const step = () => {
      if (live.phase !== 'countdown' || live.runId !== id) return;
      if (n < 5) {
        n++;
        live.lights = n;
        update();
        setTimeout(step, 1000 / speed);
        return;
      }
      if (n === 5) {
        n++;
        const wait = a + (state.rand || Math.random)() * (b - a);
        live.lastWait = wait;
        setTimeout(step, (wait * 1000) / speed);
        return;
      }
      go();
    };
    step();
  }
  // The pre-race call: said first when Start is pressed. The start lights wait until it has been said, then a short pause (set in the audio set), then go() (the lights).
  // With no audio set, or the call turned off or empty, there is nothing to wait for and go() runs at once. If the sound never says it has finished, the start goes on after a minute.
  const MAX_CALL = 60000;
  // the call before the start of this session: a qualifying and a practice have one of their own
  const startCall = () => {
    return engineType === 'qualifying' ? 'qualystart' : engineType === 'practice' && !tokens ? 'practicestart' : 'prerace';
  };
  // the weather at the start, said after the pre-race call (once in a race)
  const conditions = () => {
    if (!eng.weather) return null;
    const first = eng.wxPlan && !eng.wxPlan.director ? (eng.wxPlan.stages || []).filter((x: { at: number }) => x.at <= 0).at(-1) : null,
      weather = first?.state || eng.wxState || 'dry';
    return { weather, ...Announcer.condVars(eng, weather) };
  };
  function preRace(go: () => void) {
    const L = live,
      token = (L.callRun = (L.callRun || 0) + 1);
    let went = false;
    const current = () => live === L && L.callRun === token; // false once the screen was left or the race was opened again
    const done = () => {
      if (went || !current()) return;
      went = true;
      clearTimeout(L.callTimer);
      L.callTimer = setTimeout(
        () => {
          if (!current()) return;
          L.calling = false;
          go();
        },
        (Sound.pauseOf(audioSet) * 1000) / speed
      );
    };
    const quiet = () => Sound.whenQuiet(done); // (a call that came in meanwhile is said first: the lights would cut it off)
    L.calling = true;
    let said = null;
    try {
      const id = startCall(),
        wx = audioSet ? conditions() : null;
      if (audioSet && id !== 'prerace') Sound.ambientFor(audioSet, 'prerace', audioCommon(), null, null); // (the paddock sounds of the pre-race call)
      said = audioSet
        ? Sound.say(
            audioSet,
            id,
            {
              ...audioCommon(),
              track: (r!.track && r!.track.name) || '',
              heat: heats && !heat.isFinal() ? heat.idx + 1 : '',
              heats: heats && !heat.isFinal() ? heat.count : '',
              final: heats && heat.isFinal() ? heat.raceName(heat.idx).slice(6) : ''
            },
            undefined,
            wx ? undefined : quiet
          )
        : null;
      if (wx)
        said =
          Sound.say(audioSet, 'weatherconditions', { ...audioCommon(), ...wx }, undefined, quiet) ||
          (said ? (Sound.whenQuiet(done), said) : null);
    } catch (x) {
      said = null;
    } // a sound problem never stops the race
    if (!said) {
      L.calling = false;
      return go();
    }
    ui('msg').textContent = 'The pre-race call is being said. The start lights follow when it is finished.';
    if (!went) L.callTimer = setTimeout(done, MAX_CALL / speed);
    update();
  }
  const goRunning = async () => {
    const startingLive = live,
      startingRun = live.runId,
      startingPhase = live.phase;
    live.lights = 0;
    if (eng.resourceStart && !eng.resourceStart()) {
      live.phase = heats && heat.idx > 0 ? 'between' : 'ready'; // (audit 2026-11: heat 2 and later wait between heats, not as a first start)
      power(false);
      ui('msg').textContent = eng.resourceError;
      update();
      return;
    }
    if (resourceState && !(await checkpoint(true))) return;
    if (live !== startingLive || !live.alive || live.runId !== startingRun || live.phase !== startingPhase || live.resourceFault) return;
    live.phase = 'running';
    eng.start(now());
    power(true);
    update();
    startTimers();
    startSim();
  };
  const startTimers = () => {
    live.timers = setInterval(
      () => {
        eng.tick(now());
        if (eng.status === 'finished') engineFinished();
        else update();
      },
      100 / Math.min(speed, 10)
    );
  };
  function startCountdown() {
    if (!['ready', 'between'].includes(live.phase)) return; // (2.4.0 review: the race was stopped while the pre-race call was said)
    if (!timingReady()) return;
    if (typeof PerfUI !== 'undefined') PerfUI.raceStarted(); // (the worst figures and the rows of the Performance report start again, 1.60.1)
    live.beforeCountdown = live.phase; // (audit 2026-11: where an aborted start goes back to)
    live.phase = 'countdown';
    live.lights = 0;
    ui('msg').textContent = '';
    power(true);
    ui('sim').disabled = true;
    update();
    runLights(goRunning);
  }
  // after a red flag the race restarts like a start: the lights count down, and at lights out the flag is cleared and the race goes on.
  // go: what lights out does instead (a pause resumed on the device's lights)
  function restartCountdown(go?: () => void) {
    const L = live,
      id = (L.runId = (L.runId || 0) + 1);
    live.restarting = true;
    live.phase = 'countdown';
    live.lights = 0;
    update();
    let went = false;
    // (2.13.0: the lights wait until the restart call is said, as at the first start; red again or Stop during it ends the restart)
    const lights = () => {
      if (went || live !== L || L.runId !== id || !L.restarting) return;
      went = true;
      runLights(() => {
        live.restarting = false;
        live.lights = 0;
        live.phase = 'paused';
        if (go) return go();
        eng.setFlag('red', now());
        syncPhase();
      }, true);
    };
    if (L.device && L.device.lightsRunning && L.device.lightsRunning()) return lights(); // (START on the Control Unit: its lights are on already)
    let said = null;
    try {
      said = audioSet
        ? Sound.say(audioSet, 'restart', audioCommon(), undefined, () =>
            Sound.whenQuiet(() => setTimeout(lights, (Sound.pauseOf(audioSet) * 1000) / speed))
          )
        : null;
    } catch (x) {
      said = null;
    }
    if (said) setTimeout(lights, MAX_CALL / speed);
    else lights();
  }
  // (Carrera) the start lights wait at all red for Go: the cars are placed
  const waitsGo = () => !!(live.phase === 'countdown' && live.device && live.device.waitsGo && live.device.waitsGo());
  // (Carrera C11) the device gives the cars back only with its start lights (the START hold)
  const deviceLights = () => !!(live.device && live.device.resumeLights && live.device.resumeLights());
  // lifting a red flag runs the lights: the setup's choice, or the device needs them
  const lightsFirst = () => setup.restartAfterRed !== 'resume' || deviceLights();
  // (audit 2026-11) R or S during the start lights (not a restart after a red flag): the start is aborted, a car off the grid or a jump start. The track power
  // goes off and the race waits for Start again, as before the lights.
  function cancelStart() {
    if (live.phase !== 'countdown' || live.restarting) return false;
    live.runId++;
    if (eng) PenaltyRules.cancelStart(eng); // (review DP6: the jump starts of these lights are forgotten)
    live.lights = 0;
    live.phase = live.beforeCountdown === 'between' ? 'between' : 'ready';
    power(false);
    ui('sim').disabled = false;
    ui('msg').textContent = 'Start aborted. Press Start (Space) when the grid is ready.';
    update();
    return true;
  }
  function cancelRestart() {
    // red again, or stop, during the countdown: the race stays stopped under the red flag
    if (!live.restarting) return false;
    live.runId++;
    live.restarting = false;
    live.lights = 0;
    live.phase = 'paused';
    update();
    return true;
  }
  // The Race Director also wants a new dry tyre on the Slotcar itself (1.31.0): the Database keeps it, and so do the participants of this race (the heats that are still to come start from them)
  const saveTyreChoice = async (carId: string | undefined, code: any) => {
    // any: a tyre code, written to the car as its tyreCompound
    if (!carId || !code) return;
    people.forEach((p: { carId?: string; tyre?: string }) => {
      if (p.carId === carId) p.tyre = code;
    });
    (laneCars || []).forEach(c => {
      if (c && c.carId === carId) c.tyre = code; // (audit 2026-11: Swap Seats, the car of a lane)
    });
    try {
      await api.update('slotcars', carId, { tyreCompound: code });
    } catch {
      /* the race goes on; the Database keeps what it had */
    }
  };
  function timingReady() {
    if (live.resourceFault) {
      ui('msg').textContent = 'Resource saving failed. Open Resources and retry saving before resuming.';
      return false;
    }
    // (SlotForge Grid) after a lost link the race waits until the device is back
    if (live.device && live.device.ready && !live.device.ready()) {
      const d = typeof Devices !== 'undefined' ? Devices.get(Hardware.timingChosen(state.settings)) : null;
      ui('msg').textContent =
        `${d ? d.name : 'The timing device'} is not ready. Reconnect it in App Settings, Timing Hardware, then start or resume.`;
      return false;
    }
    return true;
  }
  function timingFault(name: string, message: string) {
    live.hardwareRecoverPower = true;
    live.callRun = -1;
    live.calling = false;
    clearTimeout(live.callTimer);
    Sound.stop();
    if (live.phase === 'countdown') {
      live.runId++;
      live.lights = 0;
      live.phase = live.restarting ? 'paused' : live.beforeCountdown === 'between' ? 'between' : 'ready'; // (follow-up audit: heat 2 and later go back to the break)
      live.restarting = false;
    }
    if (live.phase === 'running') {
      if (eng.flag !== 'red') eng.setFlag('red', now());
      syncPhase();
    }
    live.pwWant = false; // (the power is off now: when the race is restarted, the flag rules switch it on again)
    update();
    ui('msg').textContent = name + ': ' + message;
  }
  const actions = {
    system(key: string, enabled: boolean) {
      if (!tokens && eng.setSystem(key, enabled, now())) {
        update();
      }
    },
    pitRelease(lane: number, early: unknown) {
      const i = slotIndex(lane);
      if (i >= 0 && live.phase === 'running') {
        eng.pitRelease(i, now(), early === true);
        update();
      }
    },
    start(): void | Promise<void> {
      if (live.restoring) return; // (2.4.0 review: the question about the earlier session is still open)
      if (live.phase === 'countdown' && waitsGo()) {
        live.device!.act!('go');
        return update();
      }
      if (!timingReady()) return;
      if (!((live.phase === 'ready' || live.phase === 'between') && !live.calling)) return;
      if (tokens) {
        ui('msg').textContent = '';
        ui('sim').disabled = true;
        return goRunning();
      } // a Time Token Session has no start lights: it opens at once
      if (live.phase === 'between') {
        stopBreak();
        live.flash = new Map();
      }
      preRace(startCountdown);
    },
    pause() {
      if (live.phase === 'paused' && !timingReady()) return;
      // (audit 2026-11) going on after a red flag with restart lights set: Space runs the lights too, as R does (it used to lift the flag at once)
      if (live.phase === 'paused' && eng.flag === 'red' && lightsFirst() && !tokens) return restartCountdown();
      // (Carrera C11) the Control Unit holds START: going on runs its lights first, the race clock waits for its GO
      if (live.phase === 'paused' && eng.flag !== 'red' && deviceLights() && !tokens) return restartCountdown(() => actions.pause());
      const resuming = live.phase === 'paused';
      if (live.phase === 'running') eng.pause(now());
      else if (resuming) eng.resume(now());
      syncPhase();
      // (audit 2026-11) a pause (not a red flag) switches the track power off, so no lap is driven that the race would not count; going on gives it back as
      // the flags want it
      if (live.phase === 'paused' && eng.flag !== 'red') power(false);
      else if (resuming && live.phase === 'running') {
        const want = !(eng.flag === 'yellow' && trackCall.yellow === 'off');
        live.pwWant = want;
        power(want);
      }
      if (resuming && live.phase !== 'paused') ui('msg').textContent = ''; // (the reason for the pause is over: an old message would make the race look paused)
    },
    async stop(force?: unknown, how?: unknown) {
      // force: the Race Director page has already asked. how (2.5.2): 'heat' ends only the heat that is racing, 'event' the whole event
      // (heat races with heats still to come; a phone of before 2.5.2 sends none: the event, as it was)
      if (cancelStart()) return;
      cancelRestart();
      if (!['running', 'paused', 'between'].includes(live.phase)) return;
      const choice = !tokens && heats && heat.hasNext() && live.phase !== 'between',
        askedId = live.raceId; // (follow-up audit: the heat this question is about)
      if (choice && force !== true) {
        const name = heat.raceName ? heat.raceName(heat.idx) : 'this heat';
        how = await Dialog.choose('The race clock stops at once. The laps so far are kept.', {
          title: `Stop ${name}?`,
          cancel: 'Keep racing',
          danger: true,
          choices: [
            {
              value: 'heat',
              label: shootout ? 'End this round' : 'End this heat',
              ok: shootout ? 'End this round' : 'End this heat',
              note: shootout
                ? `${name} ends now with the laps as they stand: you check it, then the break and the next round.`
                : `${name} ends now with the laps as they stand: you check it, then the break and the next heat. For a car that died on the track, or a heat that cannot finish by itself.`
            },
            {
              value: 'event',
              label: shootout ? 'End the shootout' : 'End the event',
              ok: shootout ? 'End the shootout' : 'End the event',
              note: shootout
                ? `${name} is checked, then the shootout is over: the rounds still to come are not driven. The fastest lap of the rounds driven counts.`
                : `${name} is checked, then the event is over: the heats still to come are not raced. The overall result counts the heats raced.`
            }
          ]
        });
        if (!how) return;
      } else if (
        force !== true &&
        !(await Dialog.confirm(
          tokens
            ? 'End the session now? Every car is switched off. You check the results before they are saved.'
            : heats && heat.hasNext()
              ? shootout
                ? 'End the shootout now? The laps so far are saved, and the rounds that are still to come are not driven.'
                : 'Stop the event now? The laps so far are saved, and the heats that are still to come are not raced.' // (audit 2026-11: say that it ends the event)
              : 'Stop the race now? The laps so far are saved.',
          { ok: tokens ? 'End the session' : 'Stop the race', cancel: 'Keep racing', danger: true }
        ))
      )
        return;
      if (!['running', 'paused', 'between'].includes(live.phase)) return; // (the race goes on while the question is open: it may have ended by itself)
      if (force !== true && live.raceId !== askedId && !(live.heatIds || []).includes(askedId)) return; // (a phone started the next heat while it was open)
      if (choice && how === 'heat') {
        if (live.phase === 'between') return; // (the heat ended by itself while the question was open: the next one comes as planned)
        eng.stop(now());
        return engineFinished(); // (2.5.2) only this heat: its check, then the break and the next heat
      }
      live.stopping = true;
      if (live.phase === 'between') return finishAll();
      eng.stop(now());
      engineFinished();
    },
    // (2.7.1) Finish practice: a free practice ends as finished, then the review (the Director's Final Check) and the results screen, as a race that ends by itself
    async finishPractice(force?: unknown) {
      if (tokens || heats || setup.sessionType !== 'practice' || !['running', 'paused'].includes(live.phase)) return;
      if (
        force !== true &&
        !(await Dialog.confirm(
          'The practice ends as finished. You check the laps in the Director’s Final Check, then the results show the fastest laps.',
          {
            title: 'Finish the practice?',
            ok: 'Finish practice',
            cancel: 'Keep driving'
          }
        ))
      )
        return;
      if (!['running', 'paused'].includes(live.phase)) return; // (it may have been stopped while the question was open)
      eng.finish(now());
      engineFinished();
    },
    // (2.5.2) Retire car: the Race Director takes the car on this lane out of the race (DNF); force: a phone has asked already
    async retire(lane: number, force?: unknown) {
      if (!['running', 'paused'].includes(live.phase) || tokens || eng.type !== 'race' || solo) return;
      let i = slotIndex(lane);
      const c = eng.cars[i];
      if (!c || c.done || c.dq || c.virtualRival) return;
      const asked = live.raceId, // (follow-up audit: the race this question is about; a phone may start the next heat meanwhile)
        last = !eng.cars.some((x: SF.Car) => x !== c && !x.done && !x.dq && !x.virtualRival);
      if (
        force !== true &&
        !(await Dialog.confirm(
          `${c.driverName || 'Car ' + (lane + 1)} is out of the race with ${eng.lapsOf(c)} lap${eng.lapsOf(c) === 1 ? '' : 's'}, listed as DNF. ${last ? 'It is the last car still racing, so this ends the race.' : 'The race no longer waits for this car to finish.'}

Undo puts it back while the race runs.`,
          { title: `Retire car ${lane + 1}?`, ok: 'Retire car', cancel: 'Keep it racing', danger: true }
        ))
      )
        return;
      if (live.raceId !== asked && !(live.heatIds || []).includes(asked)) return; // (another heat now)
      i = eng.cars.findIndex((x: SF.Car) => x.lane === lane); // (the race went on while the question was open)
      if (i < 0 || !['running', 'paused'].includes(live.phase) || !eng.retire(i, now())) return;
      checkpoint(true);
      if (eng.status === 'finished') engineFinished();
      else update();
    },
    unretire(lane: number) {
      if (!['running', 'paused'].includes(live.phase)) return;
      const i = slotIndex(lane);
      if (i < 0 || !eng.unretire(i, now())) return;
      checkpoint(true);
      update();
    },
    penalty(lane: number, n = 1) {
      // penalty points for the car on this lane (a negative number takes points back)
      if (!['running', 'paused'].includes(live.phase)) return;
      const i = slotIndex(lane);
      if (i < 0 || !eng.addPoints(i, n, now())) return;
      if (eng.status === 'finished') engineFinished();
      else update();
    },
    assign(lane: number, typeIndex: number) {
      // a special penalty (Drivethrough, Stop-and-Go...) for the car on this lane
      if (!['running', 'paused'].includes(live.phase)) return;
      const i = slotIndex(lane);
      if (i >= 0 && eng.assign(i, typeIndex, now())) update();
    },
    call(lane: number) {
      // a call from a lane (its Call button, Ctrl + number or a hardware button): the yellow flag goes up and the Race Director decides
      if (!['running', 'paused'].includes(live.phase)) return;
      const i = slotIndex(lane);
      if (i >= 0 && eng.call(i, now(), { kind: 'director' })) update();
    },
    callResolve(id: number, how: string, o?: SF.ResolveCallOptions) {
      // the Race Director's decision on a call: 'penalty' (one point) or 'dismiss'; with Race Control (2.4.0) also a lap given or taken, the red flag,
      // resume, with a note and racing resumed after the last call (o: { note, resume })
      if (!['running', 'paused'].includes(live.phase) || !eng.resolveCall(id, how, now(), o || {})) return;
      if (how === 'red') {
        redBy = eng.calls.find((c: SF.RaceCall) => c.id === id)?.car ?? -1;
        redAt = now();
        syncPhase();
      }
      if (eng.status === 'finished') engineFinished();
      else update();
    },
    bop(lane: number, how: string) {
      // Balance of Power for the car on this lane (the buttons of the panel, or the Race Director page): hinder, help, off, auto or accept
      if (!eng.bop || !['hinder', 'help', 'off', 'auto', 'accept'].includes(how) || live.phase === 'finished' || live.phase === 'review')
        return;
      const i = slotIndex(lane);
      if (i >= 0 && eng.bopPress(i, how, now())) update();
    },
    weather(state: string) {
      // the Race Director sets the weather (the buttons of the panel, or the Race Director page); only when the weather system leaves it to him
      if (
        !eng.weather ||
        !eng.wxPlan ||
        !eng.wxPlan.director ||
        !['ready', 'countdown', 'running', 'paused', 'between'].includes(live.phase)
      )
        return;
      if (eng.wxSet(state, now(), 'director')) update();
    },
    tyre(lane: number, code: string, save: unknown) {
      // the Race Director gives the car on this lane another tyre (the Tyre Change folder, or the Race Director page), in every race and until it is over; save: also on the Slotcar in the Database
      if (!['ready', 'countdown', 'running', 'paused', 'between'].includes(live.phase)) return;
      const i = slotIndex(lane);
      if (i >= 0 && eng.setTyre(i, code, now())) {
        if (save === true) saveTyreChoice(eng.cars[i].carId, eng.cars[i].tyreOwn);
        update();
      }
    },
    tyreNext(lane: number, code: string) {
      // the Race Director queues a tyre for the next pit stop of the car on this lane ('' = the same tyre); Tyre Wear only
      if (!eng.tyrewear || !['ready', 'countdown', 'running', 'paused', 'between'].includes(live.phase)) return;
      const i = slotIndex(lane);
      if (i >= 0 && eng.twQueue(i, code, now())) update();
    },
    swap(lane: number, to: unknown) {
      // Endurance Race: the team on this lane has swapped drivers (the Swap done button, or the Race Director page); to: the driver who steps in (only when the setup lets the Race Director choose)
      if (!eng.endurance || !['running', 'paused'].includes(live.phase)) return;
      const i = slotIndex(lane);
      if (i >= 0 && eng.swap(i, now(), typeof to === 'string' && to ? to : undefined)) update();
    },
    damage(lane: number, n: number) {
      // the Race Director gives the car on this lane damage points (an incident of the Damage System, or +1), or takes them back (a negative number)
      if (!eng.damage || !['running', 'paused'].includes(live.phase) || !Number.isInteger(n) || n === 0) return;
      const i = slotIndex(lane);
      if (i >= 0 && eng.addDamage(i, n, now(), 'director')) update();
    },
    failure(lane: number, k: number) {
      // the Race Director gives the car on this lane a failure (k: its number in the list of the Damage System, or -1 for one at random)
      if (!eng.failures || !['running', 'paused'].includes(live.phase)) return;
      const i = slotIndex(lane);
      if (i >= 0 && eng.giveFailure(i, Number.isInteger(k) ? k : -1, now())) update();
    },
    failureClear(lane: number) {
      // ... or clears the failure the car has (a car that a failure put out is back in the race)
      if (!eng.failures || !['running', 'paused'].includes(live.phase)) return;
      const i = slotIndex(lane);
      if (i >= 0 && eng.clearFailure(i, now())) update();
    },
    pad(group: string, lane: number, amount: number) {
      // the adjust pads of the Race Director page (1.12.0): add (a positive amount) or take off (a negative one) penalty points, seconds of race time, laps or championship points for the car on this lane, during the race
      if (tokens || !['running', 'paused'].includes(live.phase) || !Number.isFinite(amount) || !amount) return false;
      const i = slotIndex(lane),
        car = eng.cars[i];
      if (!car) return false;
      if (group === 'points') {
        if (!eng.penalty.on || !eng.addPoints(i, Math.round(amount), now())) return false;
      } else if (group === 'damage') {
        if (!eng.damage || !Number.isInteger(amount) || Math.abs(amount) > 20 || !eng.addDamage(i, amount, now(), 'director')) return false;
      } // (the damage points of the Damage System, as the damage command)
      else if (['time', 'laps', 'champ'].includes(group) && (eng.type === 'race' || eng.type === 'timed')) {
        // (practice and qualifying are about the best lap: nothing to adjust)
        if (
          !eng.adjust(
            i,
            group === 'time' ? { ms: Math.round(amount * 1000) } : group === 'laps' ? { laps: Math.round(amount) } : { points: amount },
            now()
          )
        )
          return false;
      } else return false;
      if (eng.status === 'finished') engineFinished();
      else update();
      return true;
    },
    swapNext(lane: number, id: string) {
      // Endurance Race: the Race Director chooses who steps in next
      if (!eng.endurance || live.phase === 'finished' || live.phase === 'review') return;
      const i = slotIndex(lane);
      if (i >= 0 && eng.swapNext(i, id)) update();
    },
    yellow() {
      if (live.restarting) return;
      // (Scalextric Pro) a real pace car leads: the first press takes it in at the line, and green comes once it has stopped; a second press is green at once
      if (eng.scPaceLeads && eng.scInThisLap && eng.scInThisLap(now())) {
        ui('msg').textContent = PACE_IN;
        return update();
      }
      eng.setFlag('yellow', now());
      syncPhase();
    },
    red() {
      if (cancelStart()) return;
      if (eng.flag === 'red' && live.phase === 'paused' && !timingReady()) return;
      if (cancelRestart()) return;
      if (eng.flag === 'red' && live.phase === 'paused' && lightsFirst() && !tokens) return restartCountdown(); // lifting the red flag: restart with the lights
      redBy = redNext;
      redNext = -1;
      redAt = now();
      eng.setFlag('red', now());
      syncPhase();
    }
  };
  const { power, trackCall } = raceHardwareSetup({
    actions,
    annBase,
    finalize,
    finalizeTokens,
    reviewCommand,
    setup,
    tokens,
    ui
  }); // the interface is told the lanes; the track starts with or without power
  // who called the red flag (the index of a car; -1: the Race Director or the device), and when it came
  let redBy = -1,
    redNext = -1,
    redAt = 0;
  const RED_WAIT_MS = 3000;
  const callAts = new Map<number, number>(); // (review) per car (-1: a controller of no car): when its last first Trackcall press was
  let callLast = -1e9;
  // car (SlotForge Grid): the index of the car whose controller called (oXigen); with "Name the car that called" the call is that car's
  // (the call card of Race Control), else the yellow flag of the whole race (DeviceWords.callRoute)
  const trackcall = (car = -1) => {
    // (audit 2026-11) one press is one call: a bouncing contact or a repeating interface within 120 ms is the same press (yellow, then red needs two)
    const pressAt = performance.now();
    if (speed === 1 && pressAt - callLast < 120) return; // (the automated tests run faster, with their own press timing)
    callLast = pressAt;
    const t = now(),
      who = Number.isInteger(car) && eng.cars[car] ? car : -1,
      route = DeviceWords.callRoute({
        mode: trackCall.action,
        named: setup.trackCallName !== 'off',
        car: who,
        flag: eng.flag,
        callAt: callAts.get(who) || 0,
        t,
        win: ((Number(setup.trackcallWindow) > 0 ? Number(setup.trackcallWindow) : 3) * 1000) / speed,
        racing: ['running', 'paused'].includes(live.phase)
      });
    if (route.act === 'red' || eng.flag === 'red') callAts.clear();
    else callAts.set(who, route.callAt);
    if (route.act === 'power') {
      live.pwWant = !live.pwWant;
      return power(live.pwWant);
    } // switches the track power, in any phase of the race screen
    if (route.act === 'yellow') return actions.yellow(); // (yellow flag on or off)
    if (route.act === 'red') {
      redNext = who;
      actions.red();
      redNext = -1;
      return;
    } // (the second press of the same controller; under red a controller's press is ignored)
    if (route.act === 'call') {
      const c = eng.cars[car];
      if (eng.call(car, t, { kind: 'controller', ...(Number(c.address) > 0 ? { controller: Number(c.address) } : {}) })) update();
    }
  };
  // Power follows the flag even when it came from the keyboard or Race Director.
  live.pwWant = true;
  live.powerFollow = () => {
    if (live.hardwareRecoverPower && live.phase !== 'running') return;
    if (trackCall.action === 'power' || trackCall.action === 'none') return;
    const off = eng.flag === 'yellow' && trackCall.yellow === 'off';
    const want = !off;
    if (want !== live.pwWant) {
      live.pwWant = want;
      power(want);
    }
  };
  live.trackcall = trackcall;
  // ---- (SlotForge Grid, docs/previews/carrera-connect-and-join.html 3A) a car that hops in ----
  // The device saw a car on an address that is not in the race cross the line: a race of single cars takes it at once (not heats, Time Tokens,
  // Solo, teams or classes), as "Address N" on its own slot (Car N) when that is free. Its timing starts at that crossing; the Race Director
  // names its driver (and car) on the card when it suits. The setup says what it is in the result (engine.ts R.join, cfg.joinPolicy)
  const idWord = typeof OnTrack !== 'undefined' ? OnTrack.word(hwNow) : 'Address'; // ("Address 5" on Carrera, "Controller 5" on oXigen)
  const joinable = !heats && !tokenSession && !solo && !enduOn && !mc && !byTeam;
  const joinCar = (address: number, at: number) => {
    if (!joinable || !['ready', 'countdown', 'running', 'paused'].includes(live.phase) || !(Number.isInteger(address) && address >= 1))
      return -1;
    const taken = new Set(eng.cars.map((c: SF.Car) => c.lane));
    let lane = address - 1;
    if (taken.has(lane) || lane >= lanes) {
      lane = 0;
      while (taken.has(lane)) lane++;
    }
    // (fixedids.ts) the controller of a driver of the database, or who has it for now: named at once, unless that driver races already
    const known = typeof OnTrack !== 'undefined' ? find(drivers, OnTrack.driverAt(address, drivers)) : null,
      who = known && !known.retired && !eng.cars.some((c: SF.Car) => c.driverId === known.id) ? known : null;
    const name = who ? titleOf('drivers', who) : idWord + ' ' + address,
      // (oXigen) the driver level remembered for this controller on Home: the car drives at it from the moment it joins
      lvl =
        typeof OnTrack !== 'undefined' && typeof CarControl !== 'undefined'
          ? CarControl.levelEntry(OnTrack.levelOf(address) || (who && who.level), state.settings)
          : null;
    const i = eng.join(
      {
        lane,
        address,
        ...(lvl ? { ccLevel: lvl } : {}),
        ...(who ? personOf(who.id) : { driverId: '', driverName: name, nickname: '', callsign: '', flag: '', avatar: '' }),
        carId: '',
        carName: '',
        carPicture: ''
      },
      Math.min(at, now())
    );
    if (i < 0) return -1;
    ui('msg').textContent = eng.cars[i].joined
      ? `${name} ${idWord === 'Controller' ? 'joined' : 'hopped in'} on lap ${eng.cars[i].joined.lap}: it is timed from its first crossing.${who ? '' : ' Name its driver on its card.'}`
      : `${name} is on the track: it races too.${who ? '' : ' Name its driver on its card.'}`;
    if (carreraRows) {
      layout = Widgets.defaultLayout(
        lanes,
        hwNow,
        eng.cars.map((c: SF.Car) => c.lane),
        rxKinds
      ); // (a row for the new car)
      buildCanvas();
    }
    shareStatic(true); // (the second screens get the new car)
    return i;
  };
  const joinOpen = () =>
    joinable && ['ready', 'countdown', 'running', 'paused', 'review'].includes(live.phase)
      ? eng.cars
          .map((c: SF.Car, i: number) => ({ c, i }))
          .filter((x: { c: SF.Car; i: number }) => x.c.added && !x.c.driverId && !(live.joinLater || new Set()).has(x.i))
      : [];
  function joinCardHtml() {
    const open = joinOpen();
    if (!open.length) return '';
    const used = new Set(eng.cars.map((c: SF.Car) => c.driverId).filter(Boolean)),
      usedCars = new Set(eng.cars.map((c: SF.Car) => c.carId).filter(Boolean));
    const dOpts = `<option value="">Who drives?</option>${drivers
      .filter((d: SF.Driver) => !d.retired && !used.has(d.id))
      .map((d: SF.Driver) => `<option value="${esc(d.id)}">${esc(titleOf('drivers', d))}</option>`)
      .join('')}`;
    const cOpts = `<option value="">Which car?</option>${cars
      .filter((c: SF.Slotcar) => !c.retired && !usedCars.has(c.id))
      .map((c: SF.Slotcar) => `<option value="${esc(c.id)}">${esc(titleOf('slotcars', c))}</option>`)
      .join('')}`;
    return open
      .map(
        ({ c, i }: { c: SF.Car; i: number }) =>
          `<div class="rc-call cu-join" data-join="${i}"><div class="rc-cl-lane">${Cars.roundel(c.lane, HomeStats.laneColor(layout, c.lane))}</div><div><h3>${esc(c.driverName || '')} ${c.joined ? `<span class="hl-tag">Joined lap ${c.joined.lap}</span>` : '<span class="hl-tag">New</span>'}</h3><p>${esc(idWord === 'Controller' ? (c.joined ? `Controller ${c.address} joined on lap ${c.joined.lap}. It is timed from its first crossing.` : `Controller ${c.address} is switched on: it races too.`) : c.joined ? `A car on address ${c.address} hopped in on lap ${c.joined.lap}. It is timed from its first crossing.` : `A car on address ${c.address} is on the track: it races too.`)}</p></div>
<div class="rc-cl-acts"><select data-join-driver="${i}" aria-label="Driver of ${esc(c.driverName || '')}">${dOpts}</select><select data-join-car="${i}" aria-label="Car of ${esc(c.driverName || '')}">${cOpts}</select><button type="button" class="btn sm primary" data-join-name="${i}">Name the driver</button><button type="button" class="btn sm" data-join-later="${i}">Later</button></div></div>`
      )
      .join('');
  }
  function joinDraw() {
    const box = ui('joincard');
    if (!box) return;
    const html = joinCardHtml();
    if (html === live.joinHtml || box.contains(document.activeElement)) return; // (a list that is open stays open)
    live.joinHtml = html;
    box.innerHTML = html;
    box.hidden = !html;
    if (!box.onclick)
      box.onclick = (ev: MouseEvent & { target: Element }) => {
        const later = ev.target.closest && ev.target.closest('[data-join-later]');
        if (later) {
          (live.joinLater = live.joinLater || new Set()).add(Number(later.getAttribute('data-join-later')));
          return joinDraw();
        }
        const b = ev.target.closest && ev.target.closest('[data-join-name]');
        if (!b) return;
        const i = Number(b.getAttribute('data-join-name')),
          c = eng.cars[i],
          dsel = box.querySelector(`[data-join-driver="${i}"]`) as HTMLSelectElement | null,
          csel = box.querySelector(`[data-join-car="${i}"]`) as HTMLSelectElement | null,
          d = dsel ? find(drivers, dsel.value) : null,
          car = csel ? find(cars, csel.value) : null;
        if (!c || !d) {
          ui('msg').textContent = 'Choose the driver first.';
          return;
        }
        Object.assign(c, personOf(d.id));
        // (oXigen) the driver's level, unless Home keeps one for this controller: it reaches the car with the next update
        if (typeof CarControl !== 'undefined') {
          const lv = CarControl.levelEntry(
            (typeof OnTrack !== 'undefined' && Number.isInteger(c.address) && OnTrack.levelOf(c.address as number)) || d.level,
            state.settings
          );
          if (lv) c.ccLevel = lv;
          else delete c.ccLevel;
        }
        if (car)
          Object.assign(c, {
            carId: car.id,
            carName: titleOf('slotcars', car),
            carPicture: car.picture || '',
            carScale: car.scale || '',
            tyre: car.tyreCompound || c.tyre
          });
        if (eng.logEvent) eng.logEvent('named', i, now(), { address: c.address ?? null, driverName: c.driverName });
        if (typeof OnTrack !== 'undefined' && Number.isInteger(c.address))
          void OnTrack.remember(c.address as number, d.id, car ? car.id : ''); // (offered for this address or controller next time)
        ui('msg').textContent = `${idWord} ${c.address} is ${c.driverName}.`;
        live.joinHtml = null;
        shareStatic(true);
        update();
      };
  }
  // ---- (SlotForge Grid) the device in use races: it counts the laps, reports the pit lane and the Track Call, and the race controls the cars (devices.ts) ----
  {
    const dev = typeof Devices !== 'undefined' ? Devices.get(Hardware.timingChosen(state.settings)) : null;
    if (dev && dev.bind) {
      live.device = dev.bind({
        eng: () => eng,
        phase: () => live.phase,
        flag: () => eng.flag,
        lights: () => live.lights,
        setup,
        slotIndex,
        addressIndex,
        minLapMs: () => Math.max(0, (Number(r.track.minLap) || 0) * 1000),
        trapM: () => (Number(r.track.trapCm) > 0 ? Number(r.track.trapCm) / 100 : null),
        pitLaps: () => (r.track.oxPitLaps === 'exit' || r.track.oxPitLaps === 'none' ? r.track.oxPitLaps : 'entry'),
        // (Time Token Session) a car without time stops where the device can stop one car (carcontrol.ts 'token')
        ...(tokens ? { tokenState: (i: number) => (eng.cars[i] ? tokens.stateOf(eng.cars[i].lane, eng.elapsed(now())) : 'idle') } : {}),
        deslot: (i: number, at: number, off = true) => {
          if (i < 0 || tokens) return;
          if (!off) return void eng.deslotEnd(i, Math.min(at, now())); // (race systems: back on the slot, its time off goes in the incident ledger)
          if (live.phase !== 'running') return;
          if (eng.deslot(i, Math.min(at, now()))) update();
        },
        // (race systems DP10) a jump start by car (oXigen): the setup's rule, applied when the race starts
        jumpStart: (i: number, _at: number) => {
          if (i < 0 || tokens || !eng.jumpStart) return;
          if (eng.jumpStart(i, now())) update();
        },
        // (race systems) a standstill in the pit lane, for the incident ledger
        pitStand: (i: number, on: boolean, at: number) => {
          if (i < 0 || tokens) return;
          if (eng.ledgerStand(i, on, Math.min(at, now()))) update();
        },
        // (BC9, BC10) a push-to-pass: its fuel and tyre costs, and a push charge of the event
        pushCharge: (i: number) => (tokens || !eng.cars[i] || typeof eng.pushCharge !== 'function' ? true : eng.pushCharge(i, now())),
        // (race systems rework FF3) the round button of a car held for its refuelling ends the refuelling
        refuelEnd: (i: number) => {
          const ok = i >= 0 && !!eng.refuelEnd && eng.refuelEnd(i, now(), 'button');
          if (ok) update();
          return ok;
        },
        crossCar: (i: number, at?: number, _held?: boolean, o?: { measuredMs?: number }) => crossCar(i, at, o, true), // (held: a word of the analogue sensors, always false from a device)
        joinCar, // (SlotForge Grid, Carrera 3A: a car that hops in)
        joins: () => joinable, // (else a controller outside the session is stopped while it runs)
        // (phase 7) the sector times (sectortimes.ts): a tracker per race or heat, its splits on the cars (c.splits) for the widget and the result
        sectorCross: (i: number, sector: number, at: number, o?: { fresh?: boolean }) => {
          if (typeof SectorTimes === 'undefined' || !eng.cars[i] || tokens) return;
          if (!live.sectorTimes || live.sectorTimes.eng !== eng) {
            const sec = Distance.sectors(r.track);
            // (review) after a crash recovery the cars have their sector bests (c.splits, from the snapshot): the new tracker starts from them
            live.sectorTimes = {
              eng,
              tracker: SectorTimes.createTracker({ count: sec ? sec.count : 0, bests: eng.cars.map((c: SF.Car) => c?.splits?.best) })
            };
          }
          if (live.phase !== 'running') return; // (the device says the next crossing is fresh once the race runs again)
          const tracker = live.sectorTimes.tracker;
          const made = tracker.cross(i, sector, at, !!(o && o.fresh));
          for (const k of tracker.cars()) {
            const sp = tracker.car(k);
            if (sp && eng.cars[k]) eng.cars[k].splits = sp;
          }
          // (race systems) a sector over 3 × its best had a deslot in it: an estimated deslot in the incident ledger
          if (typeof IncidentLedger !== 'undefined' && (made === 'split' || made === 'lap'))
            if (eng.ledgerSector(i, Math.min(at, now()), IncidentLedger.sectorCheck(tracker.car(i), sector, made))) updateSoon();
        },
        pitEdge: (i: number, inPit: boolean, at: number) => {
          if (i < 0 || tokens) return;
          const t = Math.min(at, now());
          eng.ledgerPit(i, inPit, t); // (race systems: a pass through the pit lane in the incident ledger)
          // (Service Stop) the pit lane is the car's presence in the pits: a held stop starts and ends with it, and the car is rearmed when it leaves (engine.ts pitSensor)
          eng.pitSensor(i, inPit, t);
          if (inPit) {
            if (live.phase === 'running') {
              eng.block(i, t, true); // (the device counts the laps: driving into the pit lane is no crossing)
              if (eng.status === 'finished') engineFinished();
              else update();
            }
          } else unblockCar(i, at);
        },
        trackcall,
        // (oXigen race rules O4) a car off the track too long: the yellow flag naming it (a call card), or the red flag
        autoCall: (i: number, act: 'yellow' | 'red') => {
          if (live.phase !== 'running' || !eng.cars[i]) return;
          if (act === 'red') {
            if (eng.flag === 'red') return;
            redNext = i;
            actions.red();
            redNext = -1;
            return;
          }
          const c = eng.cars[i];
          if (eng.call(i, now(), { kind: 'auto', ...(Number(c.address) > 0 ? { controller: Number(c.address) } : {}) })) update();
        },
        // (oXigen race rules R10) the caller (or any controller) presses again under yellow: the call ends and the race goes green
        resumeCall: (i: number, mode: 'caller' | 'any') => {
          const open = eng.calls.filter((c: SF.RaceCall) => c.open && !c.contact && (mode === 'any' || c.car === i));
          if (!open.length) return false;
          open.forEach((c: SF.RaceCall) => eng.resolveCall(c.id, 'resume', now(), { note: 'ended from the controller', resume: true }));
          update();
          return true;
        },
        // (docs/previews/kers-and-more.html 4) after a red flag the caller (or any controller) presses: the race restarts, always with the start
        // lights. Not in the first seconds: a second driver who calls for the same crash does not start the race again
        resumeRed: (i: number, mode: 'caller' | 'any') => {
          if (eng.flag !== 'red' || live.phase !== 'paused' || live.restarting) return live.restarting ? 'busy' : 'no';
          if (now() - redAt < RED_WAIT_MS) return 'early';
          if (mode === 'caller' && redBy !== i) return 'no';
          if (!timingReady()) return 'no';
          if (tokens) actions.red();
          else restartCountdown();
          return 'yes';
        },
        timingFault,
        redraw: () => updateSoon(), // (ARC Pro: its banner and cards follow the link)
        notice: (text: string) => {
          ui('msg').textContent = text;
        },
        log: (kind: string, i: number, data: Record<string, unknown>) => {
          try {
            if (eng.logEvent) eng.logEvent(kind, i, now(), data);
          } catch {
            /* the log is a record only */
          }
        },
        actions,
        now,
        ghost: VirtualRival.ghostHook(
          () => eng,
          now,
          (text: string) => (ui('msg').textContent = text),
          // (ghost speed level) the notice of Race Control: said once, when the advice is ready or its level changes
          (a: NonNullable<ReturnType<typeof GhostLevel.ofRace>>) => {
            live.ghostNotice = GhostLevel.noticeHtml(a);
            live.ghostNoticeOff = false;
            rcGhostDraw();
          }
        )
      });
      live.offDevice = () => {
        if (live.device) live.device.off();
        live.device = null;
        const al = document.getElementById('arc-alarm');
        if (al) al.remove();
      };
    }
  }
  live.slotIndex = slotIndex; // (SlotForge Grid: the device links of phase 3 find a car by its slot or its device address)
  live.addressIndex = addressIndex;
  live.timingFault = timingFault; // (SlotForge Grid: the device links of phase 3 report a lost link here: a red flag and a manual restart)
  Review.bind(ui('review'), reviewCommand, () => update());
  Review.bind(ui('lapreview'), reviewCommand, () => update());
  ui('lapsbtn').onclick = (ev: MouseEvent & { currentTarget: HTMLElement }) => {
    if (ev && ev.currentTarget && ev.currentTarget.blur) ev.currentTarget.blur();
    live.lapsOpen = !live.lapsOpen;
    ui('lapsbtn').setAttribute('aria-expanded', String(live.lapsOpen));
    update();
  };
  // the Race Director page (in the Live Race window) sends its buttons here
  if (api.onLiveResync)
    live.offResync = api.onLiveResync(() => {
      if (live && live.sender) {
        live.sender.reset();
        live.lastShare = 0;
        share();
      }
    }); // the app lost track of the messages: send everything again
  if (api.onCommand)
    live.offCmd = api.onCommand((cmd: any) => {
      // any: untrusted IPC payload, checked below
      if (!live || live.actions !== actions || !cmd) return;
      // (2.5.2) the phone that sent it is answered with the next live message: done, or why nothing was done
      const answer = (ok: boolean, why = '') => {
        if (typeof cmd.cid !== 'string' || !cmd.cid) return;
        live.acks = [...(live.acks || []).slice(-11), [cmd.cid, ok, why]];
        const done = (live.cidsDone || []).find((x: [string, boolean, string]) => x[0] === cmd.cid);
        if (done) [done[1], done[2]] = [ok, why];
        live.lastShare = 0;
        // (follow-up audit) the answer goes out now, also when the race is not running and no message would come by itself
        const L = live;
        setTimeout(() => {
          if (live === L && L.alive !== false) share();
        }, 0);
      };
      // (follow-up audit) a command that came twice (the phone sent it again after a slow answer) is done once: the same answer again
      if (typeof cmd.cid === 'string' && cmd.cid) {
        live.cidsDone = live.cidsDone || [];
        const seen = live.cidsDone.find((x: [string, boolean, string]) => x[0] === cmd.cid);
        if (seen) return answer(seen[1], seen[2]);
        live.cidsDone = [...live.cidsDone.slice(-49), [cmd.cid, true, '']];
      }
      if (live.restoring) return answer(false, 'The race is being brought back. Try again in a moment.'); // (2.4.0 review: not while the earlier session is being brought back)
      if (cmd.raceId && cmd.raceId !== live.raceId && !(live.heatIds || []).includes(cmd.raceId))
        return answer(
          false,
          heats ? 'That heat had already ended. Nothing was changed.' : 'That race had already ended. Nothing was changed.'
        ); // (audit 2026-11: meant for an earlier heat, from a phone that lagged behind)
      if (cmd.type === 'pause' && cmd.want && (cmd.want === 'resume') !== (live.phase === 'paused')) return answer(true); // (a second tap of the same Pause: it is as asked)
      const RACING = [
        'penalty',
        'assign',
        'call',
        'damage',
        'failure',
        'failureclear',
        'pad',
        'retire',
        'unretire',
        // (not tyre: the Tyre Change folder works before the start and in the break too)
        'swap',
        'pitrelease',
        'pitreleaseearly'
      ];
      if (RACING.includes(cmd.type) && !['running', 'paused'].includes(live.phase))
        return answer(
          false,
          live.phase === 'review' || live.phase === 'finished'
            ? 'The race is over. Nothing was changed.'
            : 'The race is not running. Nothing was changed.'
        );
      answer(true);
      if (cmd.type === 'start') actions.start();
      else if (cmd.type === 'pause') actions.pause();
      else if (cmd.type === 'stop') actions.stop(true, cmd.how === 'heat' ? 'heat' : 'event');
      else if (cmd.type === 'yellow') actions.yellow();
      else if (cmd.type === 'red') actions.red();
      else if (cmd.type === 'retire') actions.retire(Number(cmd.lane), true);
      else if (cmd.type === 'unretire') actions.unretire(Number(cmd.lane));
      else if (cmd.type === 'penalty') actions.penalty(Number(cmd.lane), Number(cmd.n) || 1);
      else if (cmd.type === 'assign') actions.assign(Number(cmd.lane), Number(cmd.typeIndex));
      else if (cmd.type === 'call') actions.call(Number(cmd.lane));
      else if (cmd.type === 'callresolve')
        actions.callResolve(Number(cmd.id), cmd.how, cmd.how === 'resume' ? { resume: true } : undefined); // (Resume racing: the yellow of the call goes in)
      else if (cmd.type === 'bop') actions.bop(Number(cmd.lane), cmd.how);
      else if (cmd.type === 'weather') actions.weather(cmd.state);
      else if (cmd.type === 'tyre') actions.tyre(Number(cmd.lane), cmd.tyre, cmd.save === true);
      else if (cmd.type === 'tyrenext') actions.tyreNext(Number(cmd.lane), cmd.tyre);
      else if (cmd.type === 'swap') actions.swap(Number(cmd.lane), cmd.to);
      else if (cmd.type === 'swapnext') actions.swapNext(Number(cmd.lane), cmd.id);
      else if (cmd.type === 'damage') actions.damage(Number(cmd.lane), Number(cmd.n));
      else if (cmd.type === 'failure') actions.failure(Number(cmd.lane), Number(cmd.k));
      else if (cmd.type === 'failureclear') actions.failureClear(Number(cmd.lane));
      else if (cmd.type === 'system') actions.system(cmd.key, cmd.enabled);
      else if (cmd.type === 'pitrelease' || cmd.type === 'pitreleaseearly')
        actions.pitRelease(Number(cmd.lane), cmd.type === 'pitreleaseearly');
      else if (cmd.type === 'pad') actions.pad(cmd.group, Number(cmd.lane), Number(cmd.amount));
      else if (cmd.type === 'review' && cmd.op !== 'discard')
        reviewCommand(cmd); // (2.4.0: deleting the race is done on this computer)
      else if (tokens && (TOKEN_CMD as any)[cmd.type]) (TOKEN_CMD as any)[cmd.type](cmd); // any: dynamic key; any: dynamic key
    });
  live.engine = () => eng; // for automated tests
  raceButtonsAndKeys({ actions, crossLane, lanes, layout, togglePit, ui, update, undoHandLap });
  let chartReload = 0;
  const chartOwner = live;
  live.reloadCharts = async () => {
    const request = ++chartReload;
    const fresh = api.raceCharts && inputs ? await api.raceCharts(inputs.chartIds) : await api.list('chartdesigns');
    if (live !== chartOwner || !chartOwner.alive || request !== chartReload) return;
    chartDesigns.splice(0, chartDesigns.length, ...fresh);
    shareStatic(true);
    live.nodes.forEach((n: { last: unknown }) => {
      n.last = null;
    });
    update();
  };
  raceShowAndLeave({ syncPerfLine, update });

  // ---- Time Token Session: the lane controls, saving every stint, keeping the session across a restart ----
  const raceT = () => eng.elapsed(now()); // the race clock: the token clocks run on it, so a pause stops them
  const carIndex = (lane: number) => slotIndex(lane);
  const STINT_END = {
    expired: 'The time ran out',
    cleared: 'The car was switched off',
    driver: 'The driver changed',
    session: 'The session ended'
  };
  live.tkChain = Promise.resolve();
  live.tkTotal = 0;
  // When the Race Director presses Finalize, every stint is saved as a result of its own (with its laps). One at a time, in order. A stint without any laps is not saved. A stint that could not be saved is offered again.
  // (Until then the stints are held, also across a restart, so they can be checked and corrected in the review.)
  const saveStints: (home?: SF.Track) => Promise<unknown> = home => {
    // (home: the track the stints were driven on, when that is not the track of this race)
    live.tkChain = live.tkChain.then(async () => {
      const where = home || r.track;
      await persistTokens(true);
      const list = tokens!.takeClosed(),
        failed = [];
      for (const st of list) {
        if (!st.laps.length) continue;
        const date = st.startAt || new Date().toISOString(),
          counted = st.laps.filter((l: SF.TokenLap) => !l.late),
          who = st.who;
        const rows = st.laps
          .map((l: SF.TokenLap, n: number) => ({ l, n }))
          .filter((x: { l: SF.TokenLap; n: number }) => !x.l.removed)
          .map(({ l, n }: { l: SF.TokenLap; n: number }) => ({
            driverId: who.driverId || '',
            carId: who.carId || '',
            trackId: where.id,
            token: true,
            stint: st.id,
            lane: st.lane + 1,
            lapNumber: n + 1,
            time: RaceEngine.lapRowMs(l.t),
            date, // (a lap taken out in the review is not saved)
            ...(l.bad ? { noTrackRecord: true, noPersonalBest: true, tooSlow: true } : {}),
            ...(l.late || l.invalid ? { noTrackRecord: true, noPersonalBest: true, invalid: true } : {}),
            ...(l.late ? { late: true } : {})
          }));
        if (!rows.length) continue;
        const session = {
          saveKey: storageRunId + ':' + st.id,
          ...(paddockJournal?.sharedLibrary ? { paddockJournal } : {}),
          audioSetId: setup.audioSet || '',
          setupName: setup.name,
          sessionType: 'tokens' as const,
          trackId: where.id,
          trackName: where.name,
          date,
          endedBy: (STINT_END as Record<string, string>)[st.closedBy] || '',
          rulesSnapshot: eng.rulesSnapshot(),
          token: { stint: st.id, lane: st.lane + 1, bought: st.bought, carried: st.carried, left: st.left },
          standings: [
            {
              pos: 1,
              driverId: who.driverId || '',
              carId: who.carId || '',
              driverName: who.driverName || 'Guest',
              carName: who.carName || '',
              laps: counted.length,
              lateLaps: st.laps.length - counted.length,
              best: st.best,
              total: counted.reduce((a: number, l: SF.TokenLap) => a + l.t, 0),
              lane: st.lane + 1,
              bought: st.bought
            }
          ]
        };
        try {
          await api.saveSession(session, rows);
          live.tkTotal++;
        } catch (x) {
          failed.push(st);
        }
      }
      if (failed.length) {
        tokens!.putBack(failed);
        ui('msg').textContent = `Could not save ${failed.length} ${failed.length === 1 ? 'stint' : 'stints'}; it will be tried again.`;
      }
    });
    return live.tkChain;
  };
  // the session is kept in the settings at every change of the time (and every few seconds for laps and the running clocks), so a crash or a restart loses nothing
  const persistTokens = (force: boolean) => {
    if (!tokens || !api.setSettings) return;
    const t = now(),
      since = t - (live.tkAt || -1e9);
    if (!force && since < 5000) {
      if (!live.tkTimer)
        live.tkTimer = setTimeout(() => {
          live.tkTimer = null;
          persistTokens(true);
        }, 5050 - since);
      return;
    }
    clearTimeout(live.tkTimer);
    live.tkTimer = null;
    live.tkAt = t;
    const all = { ...(state.settings.tokenSessions || {}) };
    const T = raceT(),
      nothing = !tokens.hasPending() && eng.cars.every((c: SF.Car) => tokens.stateOf(c.lane, T) === 'idle'); // (no lane has time or laps: there is nothing to carry on with)
    if ((live.phase === 'finished' || nothing) && !tokens.hasPending()) delete all[setup.id];
    else
      all[setup.id] = {
        storageRunId,
        setupId: setup.id,
        trackId: r.track.id,
        savedAt: new Date().toISOString(),
        ...(paddockJournal?.sharedLibrary ? { paddockJournal } : {}),
        data: tokens.serialise(T),
        review: live.phase === 'review'
      }; // (review: the session had ended and its stints waited for the review)
    state.settings = { ...state.settings, tokenSessions: all }; // (at once, so the next time the screen is opened it finds it)
    // (audit 2026-11) the writes go one after another, an older answer never replaces a newer state, and a failed write is said on the race page
    const seq = (live.tkSeq = (live.tkSeq || 0) + 1);
    const saved = (live.tkWrites = (live.tkWrites || Promise.resolve())
      .catch(() => {})
      .then(() => api.setSettings({ tokenSessions: all }))
      .then(
        (st: SF.Settings) => {
          if (st && seq === live.tkSeq) state.settings = { ...st, tokenSessions: state.settings.tokenSessions || st.tokenSessions };
          if (live.tkFailed) {
            live.tkFailed = false;
            if (ui('msg') && /Token clocks could not be saved/.test(ui('msg').textContent)) ui('msg').textContent = '';
          }
        },
        (e: any) => {
          // any: a rejected write: an error, or what else was thrown (its message is read)
          live.tkFailed = true;
          if (ui('msg'))
            ui('msg').textContent =
              'Token clocks could not be saved for recovery (' + ((e && e.message) || e) + '). The session goes on; it is tried again.';
          throw e;
        }
      ));
    saved.catch(() => {});
    return saved;
  };
  live.flushTokens = () => persistTokens(true);
  const afterTokenChange = () => {
    persistTokens(true);
    update();
  }; // (a stint that ends is held for the review at the end of the session)
  const tkOpen = () => ['ready', 'running', 'paused', 'between'].includes(live.phase);
  // what the lane controls do (the Live Race page will send the same commands)
  // the Tokens page of the Live Race pages sends these. The numbers are checked again here (they also come from a window that no server has looked at).
  const laneNo = (v: any) => (Number.isInteger(v) && v >= 0 && v < 16 ? v : -1); // any: an untrusted lane number, checked here
  const TOKEN_CMD = {
    addtime: (c: any) => {
      // any: untrusted IPC payload, checked here
      const m = c.minutes;
      if (laneNo(c.lane) >= 0 && typeof m === 'number' && Number.isFinite(m) && m > 0 && m <= 1440) tokenOps.add(c.lane, m);
    },
    reducetime: (c: any) => {
      // any: untrusted IPC payload, checked here
      const m = c.minutes;
      if (laneNo(c.lane) >= 0 && typeof m === 'number' && Number.isFinite(m) && m > 0 && m <= 1440) tokenOps.reduce(c.lane, m);
    },
    undotime: (c: any) => {
      // any: untrusted IPC payload, checked here
      if (laneNo(c.lane) >= 0) tokenOps.undo(c.lane);
    },
    endtime: (c: any) => {
      // any: untrusted IPC payload, checked here
      if (laneNo(c.lane) >= 0) tokenOps.end(c.lane);
    },
    cleartime: (c: any) => {
      // any: untrusted IPC payload, checked here
      if (laneNo(c.lane) >= 0) tokenOps.clear(c.lane);
    },
    setdriver: (c: any) => {
      // any: untrusted IPC payload, checked here
      if (laneNo(c.lane) >= 0 && typeof c.driverId === 'string') tokenOps.who(c.lane, c.driverId);
    }
  };
  const tokenOps = {
    add(lane: number, minutes: number) {
      const i = carIndex(lane);
      if (!tokens || !tkOpen() || i < 0 || !(minutes > 0)) return false;
      const res = tokens.add(lane, minutes * 60000, raceT(), new Date().toISOString());
      if (!res.ok) return false;
      if (res.started) {
        eng.restartCar(i, now());
        live.flash.delete(eng.cars[i]);
      } // a new stint: the lane starts again from nothing
      afterTokenChange();
      return true;
    },
    reduce(lane: number, minutes: number) {
      // take time off a lane that is on (never more than what is left: then the time is up at once)
      if (!tokens || !tkOpen() || carIndex(lane) < 0 || !(minutes > 0) || !tokens.reduce(lane, minutes * 60000, raceT()).ok) return false;
      afterTokenChange();
      return true;
    },
    undo(lane: number) {
      if (!tokens || !tkOpen() || !tokens.undo(lane, raceT())) return false;
      afterTokenChange();
      return true;
    },
    end(lane: number) {
      if (!tokens || !tkOpen() || !tokens.endNow(lane, raceT())) return false;
      afterTokenChange();
      return true;
    },
    clear(lane: number) {
      const i = carIndex(lane);
      if (!tokens || !tkOpen() || i < 0 || !tokens.clear(lane, raceT())) return false;
      eng.restartCar(i, now());
      live.flash.delete(eng.cars[i]);
      afterTokenChange();
      return true;
    },
    who(lane: number, driverId: unknown) {
      // another driver on this lane (or a Guest): the time that is left goes with the lane
      const i = carIndex(lane);
      if (!tokens || !tkOpen() || i < 0 || (driverId && !find(drivers, driverId))) return false; // (a driver that is not in the database is not made a Guest by mistake)
      const p = personOf(driverId),
        car = eng.cars[i];
      const res = tokens.setWho(
        lane,
        { driverId: p.driverId, driverName: p.driverName, carId: car.carId || '', carName: car.carName || '' },
        raceT(),
        new Date().toISOString()
      );
      if (!res.changed) return false;
      eng.restartCar(i, now(), p);
      live.flash.delete(car);
      Object.assign(eng.cfg.entries[i], p);
      shareStatic(true);
      live.lastShare = 0; // the other screens get the new driver with the next message (the names are part of the static data of a race)
      afterTokenChange();
      return true;
    },
    pause: () => actions.pause()
  };
  live.tokenOps = tokenOps;
  // The session ends: every open stint is finished and the Race Director checks them before anything is saved (a session without a single lap has nothing to check).
  function finishTokens() {
    tokens!.closeAll(raceT());
    if (!tokens!.closedList().some((x: SF.TokenClosedStint) => x.laps.length)) {
      tokens!.discardClosed();
      return endTokens('The session ended. No laps were driven, so nothing was saved.');
    }
    live.phase = 'review';
    live.tkFailed = '';
    ui('msg').textContent = 'The session is over. Check the stints below, then press Finalize.';
    persistTokens(true);
    update();
    if (state.autoFinalize) finalizeTokens(); // only the automated tests skip the review
  }
  const tokenReview = (c: any) => {
    // any: untrusted IPC payload, checked below
    // a correction of a lap of a stint that waits to be saved
    const n = c.lap,
      id = c.sid;
    if (!Number.isInteger(id) || !Number.isInteger(n) || live.tkBusy) return;
    const ok =
      c.op === 'tkinvalid'
        ? tokens!.fixClosed(id, n, { invalid: !!c.on })
        : c.op === 'tkremove'
          ? tokens!.fixClosed(id, n, { remove: c.recalc ? 'stint' : 'records' })
          : false;
    if (ok) {
      recomputeBests();
      persistTokens(true);
    }
    update();
  };
  async function finalizeTokens() {
    if (live.phase !== 'review' || live.tkBusy) return;
    live.tkBusy = true;
    live.tkFailed = '';
    ui('msg').textContent = 'Saving…';
    try {
      await saveStints();
    } catch (x: unknown) {
      // any: a thrown error (its message is read)
      ui('msg').textContent = 'Could not save recovery data: ' + (x as Error).message;
    } finally {
      live.tkBusy = false;
    }
    if (tokens!.hasPending()) {
      live.tkFailed = 'Some stints could not be saved. Press Finalize to try again.';
      ui('msg').textContent = 'Some results could not be saved. Press Finalize to try again.';
      persistTokens(true);
      update();
      return;
    }
    endTokens(
      live.tkTotal
        ? `The session ended. ${live.tkTotal} ${live.tkTotal === 1 ? 'stint was' : 'stints were'} saved. See Database > Results and Records > Token Records.`
        : 'The session ended. No laps were driven, so nothing was saved.'
    );
  }
  function discardTokens() {
    // "Delete all data": nothing of the session is saved
    if (live.phase !== 'review' || live.tkBusy) return;
    tokens!.discardClosed();
    live.tkTotal = 0;
    endTokens('The session was deleted. Nothing was saved.');
  }
  function endTokens(msg: string) {
    endCall(); // (2.4.0 review)
    live.phase = 'finished';
    clearInterval(live.timers);
    live.sim.forEach(clearTimeout);
    document.removeEventListener('keydown', live.key);
    update();
    persistTokens(true);
    ui('msg').textContent = msg;
  }
  if (tokens) {
    live.tkPanel = TokenPanel.build(ui('tokenpanel'), {
      tokens,
      device: raceDevice,
      setup,
      lanes: eng.cars.map((c: SF.Car) => c.lane).sort((a: number, b: number) => a - b),
      drivers: drivers.map((d: SF.Driver) => ({ id: d.id, name: titleOf('drivers', d) })),
      increments: tokenSet.increments,
      decrements: tokenSet.decrements,
      color: (l: number) => HomeStats.laneColor(layout, l),
      T: raceT,
      phase: () => live.phase,
      label: (lane: number) => (eng.cars[carIndex(lane)] || {}).driverId || '',
      ops: tokenOps
    });
    // a session that was not ended (the app was closed or crashed): carry on with the time that was left, or save what it recorded
    const kept = (state.settings.tokenSessions || {})[setup.id];
    if (kept && kept.data && kept.trackId && kept.trackId !== r.track.id && tokens.restore(kept.data, 0)) {
      // the session that was not ended was driven on another track: it is not carried onto this one (its laps would count for the wrong track records), what it recorded is saved with the track it was driven on
      tokens.closeAll(0);
      eng.cars.forEach((c: SF.Car) =>
        tokens.assign(c.lane, {
          driverId: c.driverId || '',
          driverName: c.driverName || 'Guest',
          carId: c.carId || '',
          carName: c.carName || ''
        })
      );
      Promise.resolve(api.list ? api.list('tracks') : [])
        .catch(() => [])
        .then(list => {
          const t = (list || []).find(x => x.id === kept.trackId);
          return t
            ? saveStints({ id: t.id, name: titleOf('tracks', t) })
            : tokens.takeClosed(); /* (that track is gone, and its sessions with it) */
        })
        .then(() => {
          if (live.alive)
            ui('msg').textContent =
              'A Time Token Session of this setup from another track was not ended: what it recorded is saved with that track. This is a new session.';
          persistTokens(true);
        });
    } else if (kept && kept.data && tokens.restore(kept.data, 0)) {
      live.restoring = true; // (2.4.0 review: nothing starts the session while the question is open)
      const carryOn = await Dialog.confirm(
        'A Time Token Session of this race setup was not ended (the app was closed).\n\nCarry on: the time that was left on each car carries on.\nNew session: what it recorded is saved, and a new session starts.',
        { title: 'Session not ended', ok: 'Carry on', cancel: 'New session' }
      );
      live.restoring = false;
      if (carryOn) {
        eng.cars.forEach((c: SF.Car, i: number) => {
          const who = tokens.whoOf(c.lane),
            s = tokens.stintOf(c.lane);
          eng.restartCar(i, 0, who ? personOf(who.driverId) : undefined);
          if (who) Object.assign(eng.cfg.entries[i], personOf(who.driverId)); // (the names the other screens get are the ones of the earlier session)
          if (s) {
            s.laps.forEach((l: SF.TokenLap) => {
              c.laps.push(l.t);
              c.bad.push(!!l.bad);
              if (l.late || l.invalid) c.invalid.push(c.laps.length - 1);
              if (l.removed) c.removed.push(c.laps.length - 1);
            });
            c.started = c.laps.length > 0;
            c.total = c.laps.reduce((a: number, b: number) => a + b, 0);
            const g = RaceEngine.goodLaps(c);
            c.best = g.length ? Math.min(...g) : null;
          }
        });
        ui('msg').textContent = 'The earlier session is back. Press Start to let the clocks run again.';
        if (kept.review && tokens.hasPending()) {
          live.phase = 'review';
          ui('sim').disabled = true;
          ui('msg').textContent = 'The earlier session had ended. Check the stints below, then press Finalize.';
        } // (it was waiting for the review)
      } else {
        tokens.closeAll(0);
        eng.cars.forEach((c: SF.Car) =>
          tokens.assign(c.lane, {
            driverId: c.driverId || '',
            driverName: c.driverName || 'Guest',
            carId: c.carId || '',
            carName: c.carName || ''
          })
        );
        saveStints().then(() => persistTokens(true));
      }
    }
    if (!(kept && kept.data)) ui('msg').textContent = 'Press Start to open the session, then add time to a car.';
  }
  if (bopCfg && !cardsOn)
    live.bopPanel = BopPanel.build(ui('boppanel'), {
      eng: () => eng,
      lanes: Array.from({ length: lanes }, (_, l) => l),
      phase: () => live.phase,
      send: (lane: number, how: string) => actions.bop(lane, how)
    }); // the Balance of Power lane controls
  // (oXigen speed effects, R5) Car control: why each car is at its speed, and one car by hand (carcontrolui.ts)
  if (ui('ccpanel'))
    live.ccUi = CarControlUI.mount(ui('ccpanel'), {
      eng: () => eng,
      dc: () => (live.device && live.device.carControl) || null,
      setup,
      changed: () => update()
    });
  if (ui('systempanel') && typeof RaceSystems !== 'undefined')
    live.systemPanel = RaceSystems.build(ui('systempanel'), {
      eng: () => eng,
      send: (key: string, enabled: boolean) => actions.system(key, enabled)
    });
  if (eng.cfg.pitControl)
    live.pitPanel = PitHoldPanel.build(ui('pitholdpanel'), {
      eng: () => eng,
      phase: () => live.phase,
      now,
      send: (lane: number, early: unknown) => actions.pitRelease(lane, early)
    });
  if (setup.endurance)
    live.enPanel = EndurancePanel.build(ui('enpanel'), {
      eng: () => eng,
      lanes: Array.from({ length: lanes }, (_, l) => l),
      phase: () => live.phase,
      now,
      send: (lane: number, what: string, id: string) => (what === 'swap' ? actions.swap(lane, id) : actions.swapNext(lane, id))
    }); // the swaps of an Endurance Race
  if (eng.damage && !cardsOn)
    live.dmPanel = DamagePanel.build(ui('dmpanel'), {
      eng: () => eng,
      lanes: Array.from({ length: lanes }, (_, l) => l),
      incidents: eng.damage.incidents,
      phase: () => live.phase,
      now,
      send: (lane: number, n: number) => actions.damage(lane, n)
    }); // the damage of the cars (the Damage System)
  if (eng.failures && !cardsOn)
    live.flPanel = FailurePanel.build(ui('flpanel'), {
      eng: () => eng,
      lanes: Array.from({ length: lanes }, (_, l) => l),
      failures: eng.failures.list.map((f: SF.FailRule, k: number) => ({ k, name: f.name, chance: f.chance })),
      phase: () => live.phase,
      now,
      send: (lane: number, k: number) => actions.failure(lane, k),
      clear: (lane: number) => actions.failureClear(lane)
    }); // Car Failures: give a car a failure or clear it (1.44.0)
  if (!tokens && !cardsOn)
    live.adjPanel = AdjustPanel.build(ui('adjpanel'), {
      id: 'radj',
      find: ui,
      eng: () => eng,
      lanes: Array.from({ length: lanes }, (_, l) => l),
      phase: () => live.phase,
      now,
      settings: () => state.settings, // Race Setups no longer override the App Settings pads.
      penalty: () => !!(eng.penalty && eng.penalty.on),
      damage: () => !!eng.damage,
      champ: () => !!(heats && setup.resultBy === 'points'),
      send: (group: string, lane: number, amount: number) => actions.pad(group, lane, amount),
      refresh: () => update(),
      raceKey: () => eng
    }); // the Adjust pads: the same as on the Race Director page, but they adjust the race directly
  if (eng.weather)
    live.wxPanel = WeatherPanel.build(ui('wxpanel'), {
      buttons: !cardsOn,
      eng: () => eng,
      lanes: Array.from({ length: lanes }, (_, l) => l),
      phase: () => live.phase,
      now,
      send: (state: string) => actions.weather(state)
    }); // the weather controls
  if (!tokenSession)
    live.tyPanel = TyrePanel.build(ui('typanel'), {
      eng: () => eng,
      lanes: Array.from({ length: lanes }, (_, l) => l),
      phase: () => live.phase,
      now,
      wear: !!eng.tyrewear,
      sets: !!(eng.tyrewear && eng.tyrewear.sets && eng.tyrewear.sets.mode !== 'none'),
      weather: !!eng.weather,
      setTyre: (lane: number, code: string, save: unknown) => actions.tyre(lane, code, save),
      queue: (lane: number, code: string) => actions.tyreNext(lane, code)
    }); // Tyre Change: the tyre of each car (every race)
  if (eng.pushSave)
    live.psPanel = PushSavePanel.build(ui('pspanel'), {
      eng: () => eng,
      lanes: Array.from({ length: lanes }, (_, l) => l),
      phase: () => live.phase
    });
  if (penCfg.on && !cardsOn)
    live.penPanel = PenaltyPanel.build(ui('penpanel'), {
      eng: () => eng,
      entries: () =>
        eng.cars
          .map((c: SF.Car) => ({ lane: c.lane, driverName: c.driverName }))
          .sort((a: { lane: number }, b: { lane: number }) => a.lane - b.lane),
      cfg: () => penCfg,
      phase: () => live.phase,
      send: (cmd: { type: string; lane: number; n?: number; typeIndex: number }) =>
        cmd.type === 'penalty' ? actions.penalty(cmd.lane, cmd.n) : actions.assign(cmd.lane, cmd.typeIndex)
    }); // the Penalties folder: the same table as on the Race Director page, but the penalties are given right here
  if (cardsOn) {
    // the lane cards (1.72.0): what the Adjust, Penalties, Balance of Power, Damage and Car Failures folders did, as one card for each lane; they go through the same actions
    const allLanes = Array.from({ length: lanes }, (_, l) => l);
    live.lcPanel = LaneCards.build(ui('lcpanel'), {
      eng: () => eng,
      lanes: allLanes,
      phase: () => live.phase,
      now,
      settings: () => state.settings,
      penalty: () => !!(eng.penalty && eng.penalty.on),
      penaltyTypes: () => (penCfg && penCfg.types) || [],
      champ: () => !!(heats && setup.resultBy === 'points'),
      color: (l: number) => HomeStats.laneColor(layout, l), // (SlotForge Grid: the car roundel of the table mode)
      setup: () => setup, // (SlotForge Grid: car control, for the Filter Strip's Limited)
      refresh: () => update(),
      raceKey: () => eng,
      send: {
        pad: (g: string, l: number, a: number) => actions.pad(g, l, a),
        assign: (l: number, ti: number) => actions.assign(l, ti),
        damage: (l: number, n: number) => actions.damage(l, n),
        failure: (l: number, k: number) => actions.failure(l, k),
        failureClear: (l: number) => actions.failureClear(l),
        bop: (l: number, how: string) => actions.bop(l, how),
        weather: (st: string) => actions.weather(st)
      }
    });
    live.cardsOff = live.lcPanel.off;
  }
  DirFolder.bind(host); // (a folder that is closed stays closed, also when the next race is shown)
  // the Lane Desk (2.4.0): with the lane cards, everything under the widgets as one desk: a card per lane, a race column, tabs for the tables
  if (cardsOn && typeof RaceDeck !== 'undefined')
    live.deck = RaceDeck.mount(host, {
      eng: () => eng,
      lanes: Array.from({ length: lanes }, (_, l) => l),
      now,
      phase: () => live.phase,
      trkCards: () => live.trkCards || [],
      color: (l: number) => HomeStats.laneColor(layout, l),
      title: setup.name || '',
      sub: `${(SESSION_LABEL as Record<string, string>)[setup.solo ? 'solo' : setup.ofType || setup.sessionType] || ''} · ${limitFull} · ${r.track.name}`,
      elapsed: () => eng.elapsed(now()),
      weather: (st: string) => actions.weather(st),
      tyreNext: (l: number, code: string) => actions.tyreNext(l, code)
    });
  rcInit();

  // ---- a race that was interrupted can be carried on (1.9.0) ----
  // While a single race runs (or waits in the review), a snapshot of it goes to a file every few seconds and whenever something changes (a lap, a swap, a flag, a pause). After a crash or a power cut the Home tab
  // offers to carry on: the race comes back paused, with its clock where it was in the last snapshot, and starts again with Space. The laps that were driven in between are lost (the review can add them),
  // and the lap that was being driven is left out of the records. The file goes when the result is saved or deleted.
  function lean(o: object | null | undefined) {
    return Object.fromEntries(Object.entries(o || {}).filter(([, v]) => !(typeof v === 'string' && v.length > 2000)));
  } // (a picture does not need to be written again every few seconds)
  // A heat race (1.24.0) keeps the same: the heats that are done (their results and laps), the finals and the lanes chosen for them, and the race that is racing now (or none while it waits between two races)
  const heatState = () => ({
    rivalHeats: live.rivalHeats || [],
    state: heat.snapshot(),
    phase: live.phase,
    laps: live.laps,
    extraBy: [...live.extraBy],
    tyreBy: [...live.tyreBy],
    stintBy: [...live.stintBy],
    priorBy: [...live.priorBy],
    memoBy: [...live.memoBy],
    priorAll: Number.isFinite(live.priorAll) ? live.priorAll : null,
    priorAllName: live.priorAllName,
    resumes: live.resumeCount || 0,
    reruns: live.reruns,
    rerunAt: live.rerunAt,
    ...(byTeam ? { drivers: people.map((p: { driverId?: string }) => p.driverId) } : {}),
    teamHist: teamHist.map((l: string[]) => l.slice()),
    ...(live.stopping ? { stopping: true } : {}) // (audit 2026-11: Stop was pressed: after a crash the event still ends with this heat)
  });
  function checkpoint(force = false) {
    const waiting = heats && !!live && live.phase === 'between'; // (a heat race also waits between two races)
    const finalizedHeats = heats && live?.phase === 'finished'; // All completed heats are already in heatState; do not replay the last engine.
    if (!api.saveResume || tokens || !live || !live.alive || live.cpOff) return Promise.resolve(true);
    if (resourceState && live.resourceFault && !force) return Promise.resolve(false);
    if (!(force || waiting || ['running', 'paused', 'review'].includes(live.phase) || (resourceState && (force || live.phase === 'ready'))))
      return Promise.resolve(true);
    const resourceChanged = resourceState && live.resourceSent !== resourceState.revision;
    const t = now(),
      sig = [
        live.phase,
        eng.status,
        eng.flag,
        heats ? String(heat.idx) : '',
        eng.cars.reduce((n: number, c: SF.Car) => n + c.laps.length + c.points + (c.en ? c.en.swaps : 0) + (c.blockAt !== null ? 1 : 0), 0)
      ].join('|');
    // (long-run check, 2026-12) the time between two grows with what the last one cost, and one never waits behind another (race/checkpoint.ts)
    if (
      !RaceCheckpoint.due({
        force,
        soon: !!resourceChanged, // (review QA3: spent supplies are kept within 2 s, not by a checkpoint for every push)
        now: t,
        last: live.cpAt,
        sig,
        lastSig: live.cpSig,
        costMs: live.cpCost,
        busy: live.cpBusy,
        speed
      })
    )
      return live.cpPromise || Promise.resolve(true);
    live.cpAt = t;
    live.cpSig = sig;
    const where = !heats
      ? ''
      : waiting
        ? live.rerunAt === heat.idx
          ? `before ${lc(heat.raceName(heat.idx))} is run again`
          : `between ${lc(heat.raceName(heat.idx - 1))} and ${lc(heat.raceName(heat.idx))}`
        : `${Endurance.clock(eng.elapsed(t))} into ${lc(heat.raceName(heat.idx))}${heat.idx < heat.count ? ' of ' + heat.count : ''}`; // (for the note on the Home tab)
    if (resourceState) live.resourceSent = resourceState.revision;
    const L = live,
      started = Date.now(),
      settle = () => {
        L.cpBusy = false;
        L.cpCost = Date.now() - started;
      };
    L.cpBusy = true;
    try {
      live.cpPromise = Promise.resolve(
        api.saveResume({
          v: 1,
          savedAt: new Date().toISOString(),
          name: setup.name,
          kind: (SESSION_LABEL as Record<string, string>)[setup.solo ? 'solo' : setup.ofType || setup.sessionType] || '',
          trackName: r!.track.name,
          wxSeed,
          wxHeat: wxLast,
          elapsed: waiting ? 0 : eng.elapsed(t),
          phase: live.phase,
          ...(live.phase === 'review' && live.rvChanges.length ? { rvChanges: live.rvChanges } : {}),
          ...(heats ? { where, heat: heatState(), ...(finalizedHeats ? { stopNow: true } : {}) } : {}),
          race: {
            storageRunId,
            ...(paddockJournal ? { paddockJournal } : {}),
            ...(rulePlan ? { rulePlugin: rulePlan } : {}),
            resources: resourceState,
            multiclass: mc,
            virtualRivals: rivalEntries,
            setup: lean(r!.setup),
            track: lean(r!.track),
            rows: r!.rows,
            ...(r!.onTrack ? { onTrack: true } : {}),
            ...(laneCars ? { laneCars: r!.laneCars } : {}),
            ...(r!.champ ? { champ: r!.champ } : {}),
            ...(r!.event ? { event: r!.event } : {}),
            ...(byTeam ? { byTeam: true } : {}),
            ...(heats ? { schedule: heat.schedule, ...(r!.labels ? { labels: r!.labels } : {}) } : {})
          },
          eng: waiting || finalizedHeats ? null : eng.snapshot(t)
        })
      )
        .then(ok => {
          if (!ok) throw Error('Database write failed');
          live.cpFails = 0;
          if (live.cpFailed) {
            // (audit 2026-11) saved again: the warning goes
            live.cpFailed = false;
            if (ui('msg') && /could not be saved for recovery/.test(ui('msg').textContent)) ui('msg').textContent = '';
          }
          live.cpOkAt = Date.now();
          return true;
        })
        .catch(resourceSaveFailed)
        .finally(settle);
      return live.cpPromise;
    } catch (x) {
      settle();
      return Promise.resolve(resourceSaveFailed(x));
    }
  }
  function resourceSaveFailed(x: any) {
    // any: a thrown error (its message is read)
    if (!resourceState) {
      // (audit 2026-11) a race without resources goes on, but the Race Director is told that a crash now would lose it (it is tried again with the next change)
      live.cpFailed = true;
      live.cpFails = (live.cpFails || 0) + 1;
      live.cpError = String((x && x.message) || x || '');
      live.cpSig = '';
      if (ui('msg') && !/could not be saved for recovery/.test(ui('msg').textContent))
        ui('msg').textContent =
          'The race could not be saved for recovery (' + ((x && x.message) || x) + '). Racing goes on; it is tried again.';
      return false;
    }
    live.resourceFault = true;
    live.resourceSent = -1;
    if (eng.status === 'running') {
      eng.setFlag('red', now());
      live.phase = 'paused';
    } else if (eng.status === 'ready') {
      live.phase = heats && heat.idx > 0 ? 'between' : 'ready';
      live.runId++;
    }
    power(false);
    ui('msg').textContent = 'Resource saving failed: ' + x.message + '. Racing is paused. Open Resources and retry saving.';
    return false;
  }
  async function clearCheckpoint() {
    if (resourceState && !(await checkpoint(true))) return false;
    live.cpOff = true;
    try {
      if (api.clearResume && !tokens) await api.clearResume();
      return true;
    } catch (x: unknown) {
      // any: a thrown error (its message is read)
      live.cpOff = false;
      ui('msg').textContent = 'Could not close recovery data: ' + (x as Error).message;
      return false;
    }
  }
  // A heat race that comes back: the heats that are done, the finals, the laps and figures of the finished races, and the drivers of the teams are put back, and the race is made again for the race that was racing (or is next).
  // Says false when there is nothing more to restore (the race waits between two races, or it does not fit); true when the race that was racing is to be put back.
  function resumeHeats(snap: any) {
    // any: parsed snapshot, checked below
    const hs = snap.heat,
      mapOf = (x: any) => new Map(Array.isArray(x) ? x.filter(e => Array.isArray(e) && e.length === 2) : []); // any: parsed snapshot, checked here
    if (!hs || typeof hs !== 'object' || !heat.restore(hs.state)) {
      live.cpOff = true;
      ui('msg').textContent = 'The saved race does not fit this race setup any more, so it could not be carried on.';
      return false;
    }
    if (hs.stopping === true) live.stopping = true; // (audit 2026-11)
    if (byTeam && Array.isArray(hs.drivers))
      hs.drivers.forEach((id: unknown, i: number) => {
        if (people[i] && typeof id === 'string') setDriver(i, id);
      });
    if (Array.isArray(hs.teamHist))
      hs.teamHist.forEach((l: unknown, i: number) => {
        if (teamHist[i] && Array.isArray(l)) {
          teamHist[i].length = 0;
          teamHist[i].push(...l.filter(x => typeof x === 'string'));
        }
      });
    live.rivalHeats = Array.isArray(hs.rivalHeats) ? hs.rivalHeats : [];
    live.reruns = hs.reruns && typeof hs.reruns === 'object' && !Array.isArray(hs.reruns) ? hs.reruns : {};
    live.rerunAt = Number.isInteger(hs.rerunAt) ? hs.rerunAt : -1;
    live.laps = Array.isArray(hs.laps) ? hs.laps : [];
    live.extraBy = mapOf(hs.extraBy);
    live.tyreBy = mapOf(hs.tyreBy);
    live.stintBy = mapOf(hs.stintBy);
    live.priorBy = mapOf(hs.priorBy);
    live.memoBy = mapOf(hs.memoBy);
    live.priorAll = typeof hs.priorAll === 'number' && Number.isFinite(hs.priorAll) ? hs.priorAll : Infinity;
    live.priorAllName = String(hs.priorAllName || '');
    wxForce = snap.wxHeat !== undefined && snap.wxHeat !== null && Number.isFinite(Number(snap.wxHeat)) ? Number(snap.wxHeat) : null; // (the weather of the race that was interrupted goes on)
    live.resumeCount = (Number(hs.resumes) || 0) + (snap.eng ? 1 : 0); // (how many times a race that was racing came back: the result says so; coming back between two races loses no lap)
    if (snap.stopNow) live.stopping = true; // ("Save what was recorded": the race ends with the race that was racing, it does not go on with the next one)
    if (!snap.eng && snap.stopNow) {
      live.phase = 'between';
      recomputeBests();
      finishAll();
      return false;
    }
    eng = mk(seated(heat.entries()));
    live.ann = mkAnn();
    live.flash = new Map();
    live.tpKey = null;
    live.breakLeft = 0;
    if (snap.eng) return true;
    live.phase = 'between';
    recomputeBests();
    if (snap.stopNow) {
      finishAll();
      return false;
    }
    ui('msg').textContent = 'The race was interrupted and is back, between two races. ' + betweenMsg();
    return false;
  }
  function resumeRace(snap: any) {
    // any: parsed snapshot, checked below
    live.rvRestore = Array.isArray(snap.rvChanges) ? snap.rvChanges : null; // (2.4.0: the changes of a review that was going on)
    if (heats && !resumeHeats(snap)) return;
    if (!eng.restore(snap.eng)) {
      live.cpOff = true;
      ui('msg').textContent = 'The saved race does not fit this race setup any more, so it could not be carried on.';
      return;
    }
    recomputeBests();
    live.cpAt = now();
    if (resourceState && snap.eng.status === 'ready') {
      live.phase = 'ready';
      ui('msg').textContent = 'Resource allocations restored. Ready to start.';
      return;
    }
    ui('sim').disabled = true;
    if (snap.stopNow || eng.status === 'finished') {
      live.phase = 'paused';
      if (eng.status !== 'finished') eng.stop(eng.pausedAt);
      engineFinished();
      ui('msg').textContent = 'The race was interrupted. Check what was recorded below, then press Finalize.';
      return;
    }
    live.phase = 'paused';
    startTimers();
    ui('msg').textContent =
      'The race was interrupted and is back, paused where it was at the last saving point. Check the laps, then press Space (Pause / Resume) to carry on.';
  }
  if (r.resume && !tokens) resumeRace(r.resume);
  // A rejected rule ledger must never fall back to a fresh race. Keep the saved
  // checkpoint intact so the director can recover it without changing its rules.
  if (r.resume && rulePlan && live.cpOff && live.phase === 'ready') {
    live.leave();
    live.alive = false;
    await Dialog.alert(
      'Cannot restore this plugin race: its saved laps or heat state do not match the frozen rules. The recovery data has been kept.'
    );
    state.race = null;
    state.tab = 'home';
    return render();
  }
  shareStatic();
  update();
  drawOverall();
  // ("On the track") who drove each address or controller is offered again next time; saved once the race has read its lists
  if (r.onTrack && !r.resume && typeof OnTrack !== 'undefined') void OnTrack.started(r.rows);
}
