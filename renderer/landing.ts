// Home / landing page: pick a race setup, assign drivers and cars to its lanes, start the race.
// taken (2.5.2): id -> where it is used already ("on lane 2"): shown grey, and it cannot be picked a second time
const optionsOf = (
  entity: string,
  list: SF.HomeOptionRecord[],
  chosen?: string,
  blank = '(choose)',
  taken: Map<unknown, unknown> | null = null
) =>
  `<option value="">${esc(blank)}</option>` +
  list
    .filter((i: SF.HomeOptionRecord) => entity !== 'slotcars' || !i.paddock?.archived || i.id === chosen)
    .map((i: SF.HomeOptionRecord) => {
      const used = taken && i.id !== chosen ? taken.get(i.id) : '';
      return `<option value="${esc(i.id)}"${i.id === chosen ? ' selected' : ''}${(entity === 'slotcars' && i.paddock?.archived) || used ? ' disabled' : ''}>${esc(titleOf(entity, i))}${entity === 'slotcars' && i.paddock && !i._sameComputerLibrary ? (i.paddock.archived ? ' · unavailable' : ' · Paddock') : ''}${used ? ' · ' + esc(used) : ''}</option>`;
    })
    .join('');

// Current adapters return card statistics without sending lap history to Home.
// homeLaps remains the compatibility cache for older adapters/tests without that API.
// homeRun prevents late statistics or pictures from painting over a newer draw.
let homeLaps: Promise<SF.Lap[]> | null = null,
  homeRun = 0,
  homeStartKey = '', // (the race the newest Home offers: the race setup, the part of an event, the track and the round of a championship)
  homeStartAsked = '', // (that race, when the questions about the timing hardware were just answered on the Home before: they are not asked twice)
  homeStartRetry = 0, // (when Start was pressed again by itself, so it is not done over and over)
  homeDraw = 0; // (homeDraw numbers the drawings of Home: the one that is slow does not paint over another tab, or over a newer Home)
// 1.26.0: a line of text or a number in Customize is saved when you leave the field. Home is drawn again a moment later (HOME_SOFT_MS), so that a click or a Tab that comes next
// is not lost to a page that changes under it, and the control that has the cursor then keeps it. While you are typing in a field (an input without its change yet) nothing is drawn.
let HOME_SOFT_MS = 400;
const homeFocusId = (t: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null) =>
  t && t.dataset && t.dataset.hopt && (t.type === 'text' || t.type === 'number' || t.type === 'textarea') ? t.id : ''; // (such a field of Customize: its id, else '')
const homeFieldId = (t: Element | null) => (t && typeof t.id === 'string' && t.id.startsWith('hg-') ? t.id : ''); // (any control of the settings in Customize: the one that keeps the cursor when Home is drawn again)
// 2.4.0: how many lane cards stand side by side on Home: up to 3 lanes in one row, 4 and more in two rows (2×2, 3×2, 4×2), never more than 4 in a row.
// (A narrow Start a race card drops to 2 and then 1 column in styles.css.)
// (2.4.0) the most lanes on a row: up to 4 lanes all on one row, 5 or 6 in rows of 3, 7 or 8 in rows of 4 (less when the card is narrow: styles.css, Grid Slot)
const laneCols = (n: number) => (n <= 4 ? Math.max(1, n) : n <= 6 ? 3 : 4);

let homeChampAuto = '';
const homeAvatarCache = new Map(); // (2.4.0: the pictures of drivers in the lanes, by driver id: '' while it is read or when the driver has none) // (2.4.0: the session of a championship that Home loaded by itself last)

function homeSoftDraw() {
  // (the moment after a change in such a field)
  const c = state.homeCustom;
  if (state.tab === 'home' && !(c && c.typing)) renderHome();
}
let homeBackupFailed = false; // (2.3.0: the last automatic backup failed: the chip on Home)
let homeLibraryWaiting = 0; // (results waiting for the shared library, last known: the chip on Home)
function resetHome() {
  homeLaps = null;
}

// Starting a race while the timing hardware that was chosen is not connected: the person is told and asked (OK: start anyway with the keys or simulated cars, Cancel: go and connect it). true = go on.
async function timingReady(_lanes: number) {
  const hw = Hardware.timingChosen(state.settings);
  // A connected interface that is not the one in use counts nothing: say so before the race, not after it
  const unused = typeof unusedTimingText === 'function' ? unusedTimingText(state.settings) : '';
  if (
    unused &&
    !(await Dialog.confirm(unused, {
      title: 'Timing hardware not in use',
      ok: hw === 'none' ? 'Start with the keys' : 'Start anyway',
      cancel: 'Do not start'
    }))
  )
    return false;
  return true;
}
let homeLists: SF.HomeListsCache | null = null; // (audit 2026-11: the lists of the last drawing of Home, see renderHome)
// Start was pressed on a drawing of Home that is being replaced: it is pressed on the new one, once it is there and can start, when that still shows
// the same race (homeStartKey; at most 4 seconds, and not again within 5 seconds). If not, it says so
function startAgain(old: Element, key: string) {
  const free = () => state.tab === 'home' && !(typeof raceActive === 'function' && raceActive()),
    give = () => {
      if (free()) Dialog.alert('Home changed while you pressed Start, so the race did not start. Check the race and press Start again.');
    };
  if (!free()) return;
  if (Date.now() - homeStartRetry < 5000) return give();
  homeStartRetry = Date.now();
  let tries = 0;
  const look = () => {
    if (!free()) return;
    const b = document.getElementById('start') as HTMLButtonElement | null;
    if (!b || b === old) return void (++tries < 27 ? setTimeout(look, 150) : give());
    if (homeStartKey !== key || b.disabled) return give();
    homeStartAsked = key;
    b.click();
  };
  setTimeout(look, 150);
}
// 2.5.0: opts.into: Home drawn read-only into that element for the audience (the second screen, liveview.js): no controls, no handlers, nothing saved
async function renderHome(opts: { into?: HTMLElement | null } = {}) {
  const into = opts.into || null,
    display = !!into;
  const draw = ++homeDraw;
  if (state.homeCustom) clearTimeout(state.homeCustom.timer); // (a drawing that was waiting is this one)
  const entities = [
    'drivers',
    'slotcars',
    'tracks',
    'racesetups',
    'sessions',
    'teams',
    'layouts',
    'audiosets',
    'imagesets',
    'championships'
  ] satisfies SF.Entity[];
  const readEntities = entities.filter(e => e !== 'sessions' || !api.homeSessions);
  // (2.4.0 review, speed) the other lists are asked for at the same time as the main ones, not one after another
  // (audit 2026-11, speed) a lane edit draws Home again at once: the lists of a moment ago are used again while this window wrote nothing
  // (3 s at most, for a change made elsewhere, like the shared library). Every drawing gets its own copies of the lists.
  const epoch = api.writeEpoch ? api.writeEpoch() : null,
    reuse =
      !display &&
      epoch !== null &&
      homeLists &&
      homeLists.epoch === epoch &&
      Date.now() - homeLists.at < 3000 &&
      homeLists.key === readEntities.join();
  const extraLists = reuse
    ? Promise.resolve(homeLists!.extra.map((l: unknown) => (Array.isArray(l) ? l.slice() : l)))
    : Promise.all(['multiclasssystems', 'raceclasses', 'virtualrivalsystems'].map(e => api.list(e as SF.Entity)));
  // (2.5.2) the race systems the setup names, to tell one that was deleted (small lists, read with the others)
  const SYS_ENTITY: Record<string, SF.Entity> = {
    fuelRules: 'fuelrules',
    penaltySystem: 'penaltysystems',
    damageSystem: 'damagesystems',
    safetyCar: 'safetycarsystems',
    tyreWear: 'tyrewearsystems',
    weather: 'weathersystems',
    pushSave: 'pushsavesystems',
    resourceSystem: 'resourcesystems'
  };
  const sysRead = display
    ? Promise.resolve({})
    : reuse && homeLists!.sys
      ? Promise.resolve({ ...homeLists!.sys }) // (review: a lane edit reads them no more than the other lists)
      : Promise.all(
          Object.entries(SYS_ENTITY).map(([k, e]) =>
            api.list(e).then(
              l => [k, l],
              () => [k, null]
            )
          )
        ).then(Object.fromEntries);
  const sharedRead = api.paddockCatalogue && !display ? api.paddockCatalogue(false).catch(() => null) : Promise.resolve(null); // (the second screen does not offer Paddock cars)
  const resumeRead =
    api.getResume && !(typeof raceActive === 'function' && raceActive()) ? api.getResume().catch(() => null) : Promise.resolve(null);
  extraLists.catch(() => {});
  const referenceGroups = reuse
    ? homeLists!.groups.map((g: SF.HomeReferenceGroup) => ({ ...g, items: Array.isArray(g.items) ? g.items.slice() : g.items }))
    : typeof readReferenceGroups === 'function'
      ? await readReferenceGroups(readEntities)
      : await Promise.all(readEntities.map(async e => ({ items: await api.list(e), revision: null })));
  const readGroups = referenceGroups.slice(); // (as they were read: the sessions are put between them below)
  if (!reuse && !display && epoch !== null && api.writeEpoch!() === epoch)
    Promise.all([extraLists, sysRead])
      .then(([extra, sys]) => {
        if (api.writeEpoch!() === epoch)
          homeLists = {
            sys,
            epoch,
            at: Date.now(),
            key: readEntities.join(),
            groups: readGroups.map((g: SF.HomeReferenceGroup) => ({
              ...g,
              items: Array.isArray(g.items) ? g.items.slice() : g.items
            })),
            extra: extra.map((l: unknown) => (Array.isArray(l) ? l.slice() : l))
          };
      })
      .catch(() => {});
  if (api.homeSessions) referenceGroups.splice(entities.indexOf('sessions'), 0, { items: [], revision: null });
  const [allDrivers, cars, tracks, setups, sessions, teams, layouts, audiosets, imagesets, champRaw] = referenceGroups.map(
    (g: SF.HomeReferenceGroup) => g.items
  );
  const referenceRevision = (entity: (typeof entities)[number]) => referenceGroups[entities.indexOf(entity)]?.revision;
  const drivers = allDrivers.filter((d: SF.Driver) => d.driverType !== 'virtual' && !d.retired); // (2.4.0: a retired driver keeps their results but is not offered for a race)
  const isRival = (row: SF.HomeLaneRow) => VirtualRival.isDriver(row, allDrivers);
  const [multiProfiles, classDefs, rivalProfiles] = await extraLists;
  const sysLists = await sysRead.catch(() => ({}));
  sysLists.multiClass = multiProfiles;
  // Shared choices remain metadata only until selected; cache a signed racing profile before saving a local car ID.
  if (api.paddockCatalogue) {
    try {
      const shared = await sharedRead;
      if (shared && shared.connection?.mode === 'local') {
        for (const c of cars) if (c.paddock?.databaseId === shared.connection.databaseId) c._sameComputerLibrary = true;
        for (const c of shared.cars) {
          if (c.archived || cars.some((x: any) => x.paddock?.databaseId === shared.connection.databaseId && x.paddock.carId === c.id))
            // any: a car whose link is read after an optional check the types cannot follow
            continue;
          if (!shared.connected) continue;
          cars.push({
            id: 'shared:' + c.id,
            model: c.name,
            brand: c.maker || '',
            _sharedCar: c.id,
            _sameComputerLibrary: true,
            raceClass:
              classDefs.find(
                (x: SF.RaceClass) =>
                  String(x.name || '')
                    .trim()
                    .toLocaleLowerCase() === (c.raceClass || '').trim().toLocaleLowerCase()
              )?.id || '', // (2.4.0 review: a class without a name does not drop the shared cars)
            paddock: { name: c.name, databaseId: shared.connection.databaseId, carId: c.id }
          });
        }
      }
    } catch {
      /* Local cars and captured configurations remain usable. */
    }
  }
  const champs = (Array.isArray(champRaw) ? champRaw : []).map(c => Champ.clean(c, true)); // (1.55.0: the championships; 1.56.1: one of them is chosen in the Start a race card, and only then its card shows, inside Start a race)
  const imageSets = Array.isArray(imagesets) ? imagesets : []; // (1.26.0: the picture sets of Customization > Picture sets, for the Weather and Tyres Available cards)
  const saved = state.settings;
  const grid = HomeGrid.gridOf(saved),
    hc = (state.homeCustom = state.homeCustom || { open: false, sel: 0 }); // (1.25.0: the cards are a grid; hc is the Customize panel: open or not, and the card whose settings show)
  hc.sel = Math.min(Math.max(Math.floor(Number(hc.sel)) || 0, 0), grid.boards.length - 1);
  if (draw !== homeDraw || state.tab !== 'home') return; // (another tab, or another drawing of Home, was asked for while the lists came in)
  const resume = !(typeof raceActive === 'function' && raceActive()) ? await resumeRead : null; // (1.9.0: a race that was interrupted by a crash or a power cut, kept in a file)
  if (draw !== homeDraw || state.tab !== 'home') return;
  // 2.3.0: a fresh install (no race setup yet) gets the setup guide instead, until it is finished or skipped
  if (
    typeof SetupWizard !== 'undefined' &&
    SetupWizard.shouldShow(saved, { setups: setups.length }) &&
    !(typeof raceActive === 'function' && raceActive())
  )
    return SetupWizard.render(view, { tracks, drivers, cars: cars.filter((c: SF.Slotcar) => !c._sharedCar) });
  const setupId = setups.some((x: SF.RaceSetup) => x.id === saved.lastSetupId) ? saved.lastSetupId : setups[0]?.id || '';
  const rawSetup = setups.find((x: SF.RaceSetup) => x.id === setupId);
  const setup = Endurance.effective(rawSetup); // (1.9.0: an Endurance Race is a race, a timed race or heats, with the rules of the swaps in setup.endurance)
  const evSaved = RaceEvent.stateOf(rawSetup && saved.eventTags?.[rawSetup.id], rawSetup), // (one event of practice, qualifying and race: the part that is next; the rows and checks are those of the race)
    evState = evSaved?.before.length
      ? await RaceEvent.refresh(evSaved, async id => (await api.historySession('racing', id, {}))?.session || null)
      : evSaved,
    evPart = evState && evState.now.part !== 'race' ? evState.now : null;
  const ch = Champ.active(saved.champTag, champs, setups, tracks, setupId); // 1.55.0: a session of a championship that was loaded with its card: the race counts for it. It is the track of the round, else that of the race setup
  const track = setup && tracks.find((t: SF.Track) => t.id === (ch && ch.track ? ch.track : setup.track));
  if (api.homeSessions) sessions.push(...(await api.homeSessions({ trackId: track?.id || '', champId: ch?.c?.id || saved.champId || '' })));
  if (draw !== homeDraw || state.tab !== 'home') return;
  const startKey = JSON.stringify([setupId, evState?.now.part || '', track?.id || '', ch?.tag || null]);
  if (!display) homeStartKey = startKey;
  const layout = (setup && (layouts || []).find((x: SF.Layout) => x.id === setup.layout)) || null,
    laneHue = (i: number) => HomeStats.laneColor(layout, i); // (the colour of a lane on the race screen, else one of eight)
  const heats = setup?.sessionType === 'heats',
    tokens = setup?.sessionType === 'tokens',
    shoot = setup?.sessionType === 'shootout'; // (2.7.1: a Qualy Shootout takes any number of drivers, in groups when they are more than the lanes)
  const endu = !!(setup && setup.endurance),
    enduSingle = endu && !heats; // (an Endurance Race in one go: every lane is a team, with the driver who starts) // (a Time Token Session: the driver and car of a lane are optional, a lane without a driver is a Guest)
  // (SlotForge Grid, docs/previews/carrera-connect-and-join.html 2A, docs/previews/oxigen-on-the-track.html 1A) "On the track": a card per car
  // the device sees (Carrera: an address that crossed the line; oXigen: a controller that is switched on), named by the person; Start race
  // uses every card that is on and every prepared one (ontrack.ts). Any other Home is as it was
  const onTrackHome = !display && typeof OnTrack !== 'undefined' && OnTrack.on(state.settings, rawSetup);
  // (SlotForge Grid) the grid: the cars that race at once on this track, at most what the timing hardware can race (oXigen "On the track": its
  // controller IDs, not the lanes)
  const lanes = Cars.gridOf(
    track,
    typeof Devices !== 'undefined' ? Devices.capOf(state.settings) : 0,
    typeof Devices !== 'undefined' ? Devices.gridOf(state.settings, onTrackHome) : 0
  );
  const known = (list: SF.RecordBase[], id?: string) => (list.some((x: SF.RecordBase) => x.id === id) ? id : '');

  // saved assignments for this setup, cleaned of anything that has since been deleted
  let rows: SF.HomeLaneRow[] = ((saved.assignments || {})[setupId] || []).map((r: SF.HomeLaneRow) => ({
    raceClass: known(classDefs, r.raceClass),
    driverId: known(
      allDrivers.filter((d: SF.Driver) => !d.retired),
      r.driverId
    ), // (2.4.0 review: a driver who was retired since is taken off the lane)
    carId: VirtualRival.isDriver(r, allDrivers) ? '' : known(cars, r.carId),
    rivalProfileId: typeof r.rivalProfileId === 'string' ? r.rivalProfileId : '',
    ...(known(teams, r.teamId) ? { teamId: r.teamId } : {}),
    ...(['kid', 'rookie', 'club', 'pro'].includes(String(r.level)) ? { level: r.level } : {}) // (oXigen speed effects O8: this race's level)
  })); // (phase 6: a row is never "not here today" any more: that was for a rotation setup, which is gone)
  // (SlotForge Grid, phase 6) a race setup saved with a rotation setup (setup.rotation, from before lane rotations were removed) still opens
  // and runs: its heats are planned from its own heat settings, the nearest plan that is left, and Home says so (rotGone below)
  // 1.8.0: the participants of a heat race can be teams (a team and a car; the drivers of the team take turns in the heats)
  const byTeam = heats && setup.participants === 'teams';
  const withTeam = byTeam || enduSingle; // (the team is the participant: it has to be chosen)
  // 2.5.0 Swap Seats: every car slot has its own car, chosen here (the setting laneCars, by race setup); the participants have no car of their own
  const seats = heats && typeof SwapSeats !== 'undefined' && SwapSeats.on(setup);
  // 2.5.2 Solo; phase 6: single-car practice, one driver and one car on car slot 0 (Car 1)
  const solo = typeof Solo !== 'undefined' && Solo.on(setup);
  const laneCarIds = seats
    ? SwapSeats.laneIds((saved.laneCars || {})[setupId], lanes, (id: string) => cars.some((c: SF.Slotcar) => c.id === id))
    : [];
  const cuGrid = onTrackHome && !!track,
    otDev = (typeof OnTrack !== 'undefined' && OnTrack.devOf(state.settings)) || 'carrera';
  if (cuGrid && typeof VirtualRival !== 'undefined') {
    // (oXigen, ARC Pro) the ghost car's controller is a chip, never a card
    const g = OnTrack.live(otDev) ? VirtualRival.ghostOptions(rawSetup, otDev) : null;
    OnTrack.ghostFor(g && g.drive !== 'virtual' ? Number(g.id) || 0 : 0);
  }
  if (cuGrid) OnTrack.driversFor(allDrivers); // (their own controllers: fixedids.ts)
  const cuCards = cuGrid ? OnTrack.homeCards(state.settings) : [],
    cuClash = cuGrid ? OnTrack.clashList(otDev) : [];
  const allowRival = !cuGrid && !tokens && !withTeam && !endu && !seats && !solo && !shoot; // (2.7.1: a Qualy Shootout races real drivers only; its groups could be all rivals)
  const laneDrivers = allowRival ? allDrivers.filter((d: SF.Driver) => !d.retired) : drivers; // (2.4.0 review: the virtual rivals, but no retired driver)
  if (!withTeam)
    rows.forEach((r: SF.HomeLaneRow) => {
      delete r.teamId;
    }); // (1.10.1: a session without teams has no Team choice on Home, so a team that was chosen for it earlier is not used)
  const teamOf = (id?: string) => teams.find((t: SF.Team) => t.id === id) || null,
    membersOf = (t: SF.Team | null) =>
      (t && Array.isArray(t.drivers) ? t.drivers : []).map((id: string) => drivers.find((d: SF.Driver) => d.id === id)).filter(Boolean);
  const wanted = heats || shoot ? Math.max(rows.length, 2) : solo ? 1 : lanes;
  // (a heat race and a Qualy Shootout list who races, and nothing else: they are chosen with Choose drivers…)
  const listed = heats || shoot;
  if (listed) rows = rows.filter((r: SF.HomeLaneRow) => (byTeam ? r.teamId : r.driverId));
  while (!listed && rows.length < wanted) rows.push({ driverId: '', carId: '' });
  rows = rows.slice(0, heats || shoot ? rows.length : solo ? 1 : lanes);
  const onTrackRows = (list: ReturnType<typeof OnTrack.homeCards>) =>
    OnTrack.raceRows(list).map(x => ({
      ...x,
      driverId: known(
        allDrivers.filter((d: SF.Driver) => !d.retired && d.driverType !== 'virtual'),
        x.driverId
      ),
      carId: known(cars, x.carId)
    }));
  if (cuGrid) rows = onTrackRows(cuCards);
  // (fixedids.ts) rows and heats of drivers: a driver with a controller of their own races on it (not a team, nor Swap Seats: those cars are shared)
  const fxDev =
      !cuGrid && !!track && lanes > 0 && !withTeam && !seats && typeof FixedIds !== 'undefined' && typeof Pairing !== 'undefined'
        ? Pairing.deviceIdOf(state.settings)
        : '',
    fx = fxDev && FixedIds.isDev(fxDev) ? fxDev : '',
    fxOf = (r: SF.HomeLaneRow) => drivers.find((d: SF.Driver) => d.id === r.driverId) || null,
    fxIdsNow = () => rows.map((r: SF.HomeLaneRow) => (fx ? FixedIds.rowId(fxOf(r), fx) : 0));
  if (fx && shoot && rows.length > lanes) {
    // (a Qualy Shootout: the groups follow the order of the drivers, so two with one controller change the order)
    const groups = Shootout.plan(rows.length, lanes, [1]).map(g => g.map(e => e.p)),
      next = FixedIds.apart(groups, fxIdsNow()),
      was = rows;
    rows = [...was];
    groups.forEach((g, k) => g.forEach((p, j) => (rows[p] = was[next[k]![j]!]!)));
  }
  const fxIds = fxIdsNow(),
    fxTwice = fxIds.some((x: number, i: number) => !!x && fxIds.indexOf(x) !== i);
  // (a prepared card is no car yet: it is ready once its controller is on, or its car was seen)
  const cuOn = new Set(cuCards.filter(c => c.state === 'on').map(c => c.address)),
    cuWait = cuGrid ? rows.length - cuOn.size : 0;

  // (SlotForge Grid, docs/previews/qualifying-grid.html A) the latest qualifying on this track sets the starting grid: P1 in front, the cars that
  // did not qualify at the back (QualGrid). A row is a car (its number, controller and car); the race has no grid, so this is a line-up to follow
  let qual: { id: string; standings: { driverId: string; driverName?: string; best?: number | null }[]; date: string } | null = null;
  const evGrid = RaceEvent.gridOf(evState); // (the qualifying of this event; an event has no grid from another day)
  if (evState && evState.parts.some(p => p.part === 'qualifying')) {
    const from = evState.before.find(b => b.part === 'qualifying');
    if (evGrid && from && track && !evPart && (saved.qualCleared || {})[track.id] !== from.sessionId)
      qual = { id: from.sessionId, standings: evGrid, date: '' };
  } else if (setup && track && (setup.sessionType === 'race' || setup.sessionType === 'timed')) {
    const q = sessions
      .filter(
        (x: SF.Session) =>
          x.sessionType === 'qualifying' &&
          x.trackId === track.id &&
          (!ch || (x.champ && x.champ.id === ch.c.id && x.champ.roundId === ch.tag.roundId && !x.champ.off))
      )
      .sort((a: any, b: any) => (a.date < b.date ? 1 : -1))[0]; // any: a session, its date (perhaps missing) compared as it is; any: the other session, the same
    const cleared = (saved.qualCleared || {})[track.id] === (q && q.id); // the Race Director cleared this one; a newer qualifying brings the grid back
    if (q && Array.isArray(q.standings) && q.standings.length && !cleared)
      qual = { id: q.id, standings: q.standings, date: String(q.date || '') };
  }
  // the grid: from the qualifying, or as entered (a choice per track, like the cleared result)
  const gridFrom = track && (saved.qualGrid || {})[track.id] === 'entered' ? 'entered' : 'qual';
  const startGrid: SF.QualGridSlot[] =
    qual && typeof QualGrid !== 'undefined'
      ? QualGrid.order(
          rows.map((r: SF.HomeLaneRow, i: number) => ({
            slot: i,
            driverId: String((evState && r.teamId) || r.driverId || ''),
            name:
              (evState && r.teamId && (teams.find((x: SF.Team) => x.id === r.teamId) || { name: '' }).name) ||
              (drivers.find((d: SF.Driver) => d.id === r.driverId) || { name: '' }).name ||
              ''
          })),
          qual.standings,
          gridFrom
        )
      : [];
  const evQual = !!(evState && qual && !qual.date);
  const gridWhen = evQual
    ? 'this event'
    : qual && qual.date
      ? new Date(qual.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
      : '';

  const mc =
    !tokens && !solo && setup?.multiClass // (follow-up audit: Solo races no system, a multi-class value left on its setup included)
      ? MultiClass.freeze(
          multiProfiles.find((p: SF.MultiClassSystem) => p.id === setup.multiClass),
          classDefs
        )
      : null;
  const mcRows = rows.map((r: SF.HomeLaneRow) => ({ ...r, raceClass: MultiClass.resolve(r, mc, { cars, drivers, teams }) }));
  const mcErrors =
    !tokens && !solo && setup?.multiClass && !mc
      ? ['The selected Multi-Class System is missing. Choose another in Race Setup.']
      : MultiClass.validate(mc, [], setup);
  /** the name of who races on this row: the team, or the driver ('' none) */
  const whoIs = (r: SF.HomeLaneRow) => {
    const x = byTeam ? teamOf(r.teamId) : allDrivers.find((d: SF.Driver) => d.id === r.driverId);
    return x ? titleOf(byTeam ? 'teams' : 'drivers', x) : '';
  };
  const mcRowErrors = rows.map((r: SF.HomeLaneRow, i: number) =>
    !mc || r.absent || isRival(r)
      ? ''
      : ([...MultiClass.entryIssues(mc, [r], { cars, drivers, teams }), ...MultiClass.validate(mc, [mcRows[i]])][0] || '').replace(
          /^(Entry|Team) 1/,
          listed ? whoIs(rows[i]!) || (byTeam ? 'Team ' : 'Driver ') + (i + 1) : 'Car ' + (i + 1)
        )
  );
  const mcHtml = mc
    ? `<details class="mc-home"><summary>${esc(mc.name)} · Classes of this race</summary><p class="muted">Choose the class of every entry on its car's line; it is kept with this race setup's entry list, so the next race starts with it. ${mc.assignment === 'roster' ? 'The defaults come from the Multi-Class System, and only cars with the class label can be chosen.' : 'The defaults come from the ' + esc(mc.assignment) + '.'} Classes lock when the event starts.</p>${
        mc.assignment === 'roster'
          ? '<button type="button" class="btn sm" data-mc-copy>Copy these classes to the Multi-Class System as defaults</button>'
          : ''
      }</details>`
    : '';
  // (2.4.0) the class of an entry is chosen here, for this race (kept with the setup's entry list); the system or the database gives the default
  const classChoice = (r: SF.HomeLaneRow, i: number) => {
    if (!mc || r.absent) return '';
    const now = mcRows[i].raceClass,
      dflt = MultiClass.resolve({ ...r, raceClass: '' }, mc, { cars, drivers, teams }),
      car = cars.find((c: SF.Slotcar) => c.id === r.carId),
      cls = mc.classes.find((c: SF.MultiClassProfileClass) => c.id === now);
    const check = !now
      ? '<small class="hs-classnote bad">Choose a class</small>'
      : mcRowErrors[i]
        ? ''
        : car && car.raceClass === now
          ? `<small class="hs-classnote ok">✓ Car is ${esc(cls ? cls.name : '')}</small>`
          : r.raceClass && r.raceClass === now && dflt !== now
            ? '<small class="hs-classnote">Chosen for this race</small>'
            : '';
    return `<span class="hs-class" role="group" aria-label="Race class for entry ${i + 1}">${mc.classes
      .map(
        (c: SF.MultiClassProfileClass) =>
          `<button type="button" class="hs-cpick${c.id === now ? ' on' : ''}" style="--mc:${esc(/^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#63b9db')}" data-mc-pick="${i}" data-val="${esc(c.id)}" aria-pressed="${c.id === now}">${esc(c.name)}</button>`
      )
      .join('')}${check}</span>`;
  };
  // (2.4.0) how many entries race in each class
  const classCounts = mc
    ? mc.classes
        .map((c: SF.MultiClassProfileClass): [SF.MultiClassProfileClass, number] => [
          c,
          mcRows.filter((x: SF.HomeLaneRow) => !x.absent && x.driverId && x.raceClass === c.id).length
        ])
        .filter(([, n]: [SF.MultiClassProfileClass, number]) => n)
        .map(
          ([c, n]: [SF.MultiClassProfileClass, number]) =>
            `<span class="hs-chip hs-classchip" style="--mc:${esc(/^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#63b9db')}">${esc(c.name)} · ${n}</span>`
        )
        .join('')
    : '';

  const rivalSelection = allowRival ? VirtualRival.gridEntries(rows, allDrivers, rivalProfiles, track?.id) : { entries: [], errors: [] };
  const rivalFor = (r: SF.HomeLaneRow) => rivalSelection.entries.find(e => e.driverId === r.driverId);
  const rivalSelect = (r: SF.HomeLaneRow, i: number) => {
    const driver = allDrivers.find((d: SF.Driver) => d.id === r.driverId),
      linked = rivalProfiles.find((p: SF.VirtualRivalSystem) => p.id === driver?.virtualRivalSystem);
    return sel2(
      'racesetups',
      `<select data-k="rivalProfileId" aria-label="Rival Setup for row ${i + 1}"><option value="">${linked ? 'Driver default · ' + esc(linked.name) : 'Choose a Rival Setup'}</option>${rivalProfiles.map((p: SF.VirtualRivalSystem) => `<option value="${esc(p.id)}"${r.rivalProfileId === p.id ? ' selected' : ''}>${esc(p.name)}${p.trackId !== track?.id ? ' · different track' : ''}</option>`).join('')}</select>`
    );
  };
  // what is still missing before the race can start
  const raceOn = typeof raceActive === 'function' && raceActive(); // a race is running (on the Race tab): another one can not be started
  const issues = [],
    rowMsgs: Record<number, string> = {}; // (1.58.0: what a row still needs is said in that row; it is in the list of issues too, so that Start stays off, but the list under the rows does not say it again)
  issues.push(...mcErrors);
  // (2.4.0) what a virtual rival still needs is said in its own lane; the rest (too many, twice) in the list
  const rivalRowErr = rows.map((r: SF.HomeLaneRow) =>
    allowRival && isRival(r) && !r.absent
      ? VirtualRival.entries([{ driverId: r.driverId, profileId: r.rivalProfileId || '' }], allDrivers, rivalProfiles, track?.id)
          .errors[0] || ''
      : ''
  );
  issues.push(...rivalSelection.errors.filter(e => !rivalRowErr.includes(e))); // (the lane says the rest, below)
  const rowMsg = (i: number, t: string) => {
    issues.push(t);
    rowMsgs[i] = t;
  };
  if (setup) {
    if (!track) issues.push('This race setup has no track. Choose one in Race Setup.');
    const noLimit = typeof SetupWords !== 'undefined' && SetupWords.limitMissing ? SetupWords.limitMissing(rawSetup) : '';
    if (noLimit)
      issues.push(`This race setup has no ${noLimit}, so the race would never end by itself. Set it in Race Setup.`); // (audit 2026-11)
    else if (!lanes) issues.push('The track has no number of cars that race at once. Add it in the Database, under Tracks.');
    const distProblem = Distance.problem(setup, track, lanes);
    if (distProblem) issues.push(distProblem); // (1.35.0: a race by distance needs the length of the lanes)
    const swapProblem = Distance.swapProblem(setup, track, lanes);
    if (swapProblem && !/no length/.test(distProblem)) issues.push(swapProblem); // (1.35.1: so do driver swaps counted in distance)
    const label = (i: number) => (listed ? whoIs(rows[i]!) : 'Car ' + (i + 1));
    if (listed && rows.length < 2) issues.push(`Choose two ${byTeam ? 'teams' : 'drivers'} or more.`);
    if (byTeam)
      rows.forEach((r: SF.HomeLaneRow, i: number) => {
        if (!r.teamId)
          rowMsg(i, label(i) + ' needs a team.'); // (a car is optional)
        else if (!membersOf(teamOf(r.teamId)).length)
          issues.push(`The team ${titleOf('teams', teamOf(r.teamId))} has no drivers. Add them in Database > Teams.`);
        else if (endu && membersOf(teamOf(r.teamId)).length < 2)
          issues.push(
            `The team ${titleOf('teams', teamOf(r.teamId))} has one driver only: an Endurance Race needs a team of two drivers or more. Add drivers in Database > Teams.`
          );
      });
    else if (enduSingle) {
      rows.forEach((r: SF.HomeLaneRow, i: number) => {
        if (!r.teamId) rowMsg(i, label(i) + ' needs a team.');
        else if (membersOf(teamOf(r.teamId)).length < 2)
          issues.push(
            `The team ${titleOf('teams', teamOf(r.teamId))} has ${membersOf(teamOf(r.teamId)).length ? 'one driver only' : 'no drivers'}: an Endurance Race needs a team of two drivers or more. Add drivers in Database > Teams.`
          );
      });
      const st = rows.map((r: SF.HomeLaneRow) => r.driverId).filter(Boolean);
      if (st.length !== new Set(st).size) issues.push('A driver starts for two teams. Choose another starting driver.');
    } else if (cuGrid) {
      // (a car without a driver races as its address: only a track with no car yet cannot start)
      if (!rows.length) issues.push(OnTrack.PROFILE[otDev].none);
      if (rows.length > OnTrack.most(otDev))
        issues.push(
          `${rows.length} cars are in this race, and ${OnTrack.most(otDev)} is the most at once. Take some off with Choose drivers…, or race in heats (Race Setup).`
        );
    } else if (!tokens)
      rows.forEach((r: SF.HomeLaneRow, i: number) => {
        if (isRival(r)) {
          if (!rivalFor(r))
            rowMsg(
              i,
              label(i) + (rivalRowErr[i] ? ': ' + rivalRowErr[i].replace(/^[^:]+: /, '') : ' needs a valid Rival Setup for this track.')
            ); // (2.4.0: why, in its lane)
        } else if (!r.driverId) rowMsg(i, label(i) + ' needs a driver.'); // (a car is optional: a club with many drivers has none in the database)
      });
    mcRowErrors.forEach((message: string, i: number) => {
      if (message && !rowMsgs[i]) rowMsg(i, message);
    });
    if (!allowRival && rows.some(isRival))
      issues.push('Virtual drivers are available in individual races, not team or Time Token sessions.');
    if (allowRival && !(listed && rows.length < 2) && !rows.some((r: SF.HomeLaneRow) => r.driverId && !isRival(r)))
      issues.push('Choose at least one human driver.');
    const dup = (key: string) => {
      const ids = rows.map((r: SF.HomeLaneRow) => r[key]).filter(Boolean);
      return ids.length !== new Set(ids).size;
    };
    if (withTeam) {
      if (dup('teamId')) issues.push('A team is used more than once.');
      // (a driver in two teams is allowed: swaps and team heats skip a driver who drives for another team now)
    } else if (dup('driverId')) issues.push('A driver is used more than once.');
    if (!seats && dup('carId')) issues.push('A car is used more than once.');
    if (seats) {
      if (setup.multiClass) issues.push('Swap Seats does not go with a Multi-Class System. Turn one of the two off in Race Setup.');
    }
    if (
      (seats ? laneCarIds.map(carId => ({ carId })) : rows).some(
        (r: SF.HomeLaneRow) => !isRival(r) && cars.find((c: SF.Slotcar) => c.id === r.carId)?.paddock?.archived
      )
    )
      issues.push('A selected Paddock car is no longer available. Choose another car.');
  }

  // a heat-based race: the plan of the heats, made before the race so that it can be looked at (and shuffled again). The seed makes the shuffle repeatable: the plan shown here is the plan that is raced.
  let heatPlan = null;
  if (heats && track && lanes && rows.length >= 2) {
    const seeds = { ...(saved.heatSeeds || {}) };
    let seed = seeds[setupId];
    if (!Number.isInteger(seed) || seed < 1) {
      seed = Heats.newSeed();
      seeds[setupId] = seed;
      saved.heatSeeds = seeds;
      if (!display)
        api.setSettings({ heatSeeds: seeds }).then(s => {
          state.settings = s;
        });
    } // (kept, so the plan is the same next time as well)
    // the latest qualifying on this track, when the setup wants the heats seeded by it (only the plans that choose who races together)
    let ranks = null;
    const notes = [],
      ho = Heats.optionsOf(setup);
    if (ho.seeding !== 'random' && (ho.plan === 'manual' || ho.plan === 'perdriver') && !byTeam) {
      const q = sessions
        .filter(
          (x: SF.Session) =>
            x.sessionType === 'qualifying' &&
            x.trackId === track.id &&
            (!ch || (x.champ && x.champ.id === ch.c.id && x.champ.roundId === ch.tag.roundId && !x.champ.off)) &&
            x.standings &&
            x.standings.length
        )
        .sort((a: any, b: any) => (a.date < b.date ? 1 : -1))[0]; // any: a session, its date (perhaps missing) compared as it is; any: the other session, the same
      if (!q) notes.push('There is no qualifying on this track yet, so the drivers are shuffled.');
      else {
        ranks = rows.map((r: SF.HomeLaneRow) => {
          const i = r.driverId ? q.standings.findIndex((x: SF.Standing) => x.driverId === r.driverId) : -1;
          return i < 0 ? null : i;
        });
        if (ranks.every((x: number | null) => x === null)) {
          ranks = null;
          notes.push('None of these drivers took part in the latest qualifying, so they are shuffled.');
        } else
          notes.push(
            `Seeded by the latest qualifying on this track${q.date ? ' (' + (Number.isFinite(Date.parse(q.date)) ? (d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)(new Date(q.date)) : String(q.date).slice(0, 10)) + ')' : ''}${ranks.some((x: number) => x === null) ? '; drivers who did not take part are placed last' : ''}.`
          );
      }
    }
    const key = Heats.planKey({ count: rows.length, lanes, setup, seed, ranks, ...(fxTwice ? { extra: fxIds } : {}) }),
      edit = (saved.heatEdits || {})[setupId];
    const edited = !!(edit && edit.key === key && Heats.fits(edit.schedule, rows.length, lanes)); // a plan you changed by hand is kept as long as nothing it was made from changes
    const schedule = edited ? edit.schedule : Heats.plan({ count: rows.length, lanes, setup, seed, ranks, ids: fxIds });
    if (edited) notes.push('You changed this plan by hand. "Reset my changes" brings back the plan that was made.');
    const names = rows.map((r: SF.HomeLaneRow, i: number) => whoIs(r) || (byTeam ? 'Team ' : 'Driver ') + (i + 1));
    heatPlan = {
      seed,
      key,
      edited,
      schedule,
      names,
      notes,
      count: rows.length,
      stats: Heats.stats(schedule, rows.length, lanes),
      labels: undefined as string[] | undefined
    };
  }
  if (heatPlan && rows.some(isRival)) {
    if (mc?.heats === 'separate') issues.push('Virtual drivers require mixed-class heats.');
    if (heatPlan.schedule.some((h: SF.HeatSlot[]) => !h.some((e: SF.HeatSlot) => rows[e.p] && !isRival(rows[e.p]))))
      issues.push('Every heat needs at least one human driver. Adjust the heat plan.');
  }
  if (heatPlan && mc?.heats === 'separate') {
    heatPlan.schedule = MultiClass.splitSchedule(heatPlan.schedule, mcRows, mc);
    heatPlan.labels = heatPlan.schedule.map(
      (h: SF.HeatSlot[]) => mc.classes.find((c: SF.MultiClassProfileClass) => c.id === mcRows[h[0].p]?.raceClass)?.name || ''
    );
    heatPlan.stats = Heats.stats(heatPlan.schedule, heatPlan.count, lanes);
    heatPlan.notes.push('Class heats are separated while keeping every planned car slot.');
  }
  // (audit 2026-11) Swap Seats: a car on every car slot the heat plan uses (checked here, now the plan is known)
  if (seats)
    issues.push(...SwapSeats.problems(laneCarIds, heatPlan ? new Set(heatPlan.schedule.flat().map((e: SF.HeatSlot) => e.lane)) : null));
  // (2.7.1) a Qualy Shootout: the car (and the group) of every driver in every round
  // a Qualy Shootout: its rounds, and the groups of a round (every round has the same ones: shootout.ts plan)
  const shootPlan =
    shoot && track && lanes && rows.length
      ? {
          minutes: Shootout.rounds(setup),
          groups: Shootout.plan(rows.length, lanes, [1]),
          pause: Heats.breakOf(Shootout.effective(setup)).seconds
        }
      : null;
  // (fixedids.ts) the controller of everyone, for the whole race and in every heat: only when somebody has one of their own
  const fxPlan: SF.HeatSlot[][] = !fxIds.some(Boolean)
      ? []
      : heatPlan
        ? heatPlan.schedule
        : shootPlan
          ? shootPlan.groups
          : listed
            ? []
            : [rows.map((_: SF.HomeLaneRow, i: number) => ({ p: i, lane: i })).filter((e: SF.HeatSlot) => !isRival(rows[e.p]!))],
    fxMax = fx ? FixedIds.MAX[fx as keyof typeof FixedIds.MAX] : 0,
    fxSlot = (lane: number) => (fx && lane >= 0 ? Pairing.addressFor(state.settings, fx, lane).address || 0 : 0),
    fxLanes = fxPlan.length ? Heats.numbersOf(fxPlan, rows.length) : [],
    fxNums = fxPlan.length ? FixedIds.numbers(fxPlan, fxIds, (p: number) => fxSlot(fxLanes[p]!), fxMax) : null,
    fxHeats = fxPlan.map(
      h =>
        new Map(
          FixedIds.seat(
            h.map(e => ({ ...e, ...(fxNums![e.p] ? { address: fxNums![e.p]! } : {}) })),
            (e: SF.HeatSlot) => fxSlot(e.lane),
            fxMax
          ).map((e: SF.HeatSlot & { address?: number }) => [e.p, e.address || 0] as [number, number])
        )
    ),
    fxWord = fx ? Pairing.specOf(fx)!.word : '',
    fxClash = fxPlan.length
      ? FixedIds.clashes(
          fxPlan.map(h => h.map(e => e.p)),
          fxIds
        ).map(c => ({ id: c.id, people: c.ps.map(p => ({ id: String(rows[p]!.driverId), name: whoIs(rows[p]!) })) }))
      : [],
    fxFree = () => {
      const g = typeof VirtualRival !== 'undefined' ? VirtualRival.ghostOptions(rawSetup, fx) : null;
      return FixedIds.free(fx, drivers, [...fxIds.filter(Boolean), ...(g && g.drive !== 'virtual' && Number(g.id) ? [Number(g.id)] : [])]);
    };
  for (const c of cuGrid ? cuClash : fxClash)
    issues.push(
      `${FixedIds.andList(c.people.map(x => x.name))} have the same ${(cuGrid ? OnTrack.word(otDev) : fxWord).replace(/^\w/, (x: string) => x.toLowerCase())} (${c.id}). Give one of them another number.`
    );
  // Swap Seats: how often every driver races, and with which car (the drivers change cars on purpose)
  const seatTable = () => {
    if (!heatPlan || !seats || display) return '';
    const st = heatPlan.stats;
    return `<details class="hplanes"><summary>How often every driver races, and with which car</summary><div class="wrap"><table class="fields heatplan-table"><thead><tr><th>Driver</th><th>Heats</th>${Array.from({ length: lanes }, (_, l) => `<th>${Cars.label(l)}</th>`).join('')}</tr></thead><tbody>${st.per
      .map(
        (x, i) =>
          `<tr><td>${esc(heatPlan.names[i])}</td><td class="num">${x.heats}</td>${x.lanes.map(n => `<td class="num">${n}</td>`).join('')}</tr>`
      )
      .join('')}</tbody></table></div></details>`;
  };

  const typeLabel = rawSetup
    ? (state.schema.racesetups.fields
        .find((f: { key: string }) => f.key === 'sessionType')
        .options.find((o: string[]) => o[0] === rawSetup.sessionType) || [, ''])[1]
    : '';
  // 1.58.0: the facts of the race setup as little pills under its name: the kind, how long (laps or minutes, where that is one number), the track and the number of lanes
  const lenText = !setup
    ? ''
    : setup.sessionType === 'race' && (!setup.raceBy || setup.raceBy === 'laps') && Number(setup.laps) > 0
      ? `${Number(setup.laps)} lap${Number(setup.laps) === 1 ? '' : 's'}`
      : (setup.sessionType === 'qualifying' ||
            setup.sessionType === 'timed' ||
            (setup.sessionType === 'practice' && setup.practiceBy === 'time')) &&
          Number(setup.duration) > 0
        ? `${Number(setup.duration)} min${Distance.compareOn(setup) ? ' · by distance' : ''}`
        : heatPlan
          ? `${heatPlan.schedule.length} ${heatPlan.schedule.length === 1 ? 'heat' : 'heats'} of ${Heats.eachText(setup, Speed.distUnitOf(state.settings))}`
          : shootPlan
            ? `${shootPlan.minutes.length} ${shootPlan.minutes.length === 1 ? 'round' : 'rounds'}`
            : ''; // (1.64.0: a time race whose cars are ranked by distance says so)
  const typeShort = typeLabel.replace(/ by laps or distance$/, ''); // ("Race by laps or distance" is "Race" here: the next pill says how long)
  const chipsHtml = [
    typeShort ? `<span class="hs-chip hs-type"><b>${esc(typeShort)}</b></span>` : '',
    lenText ? `<span class="hs-chip">${esc(lenText)}</span>` : '',
    track ? `<span class="hs-chip">${Icons.svg('pin', { size: 14 })}${esc(track.name)}</span>` : '',
    cuGrid
      ? `<span class="hs-chip">${cuOn.size} ${OnTrack.live(otDev) ? 'controller' + (cuOn.size === 1 ? '' : 's') + ' on' : 'on the track'}${cuWait ? ` · ${cuWait} waiting` : ''}</span>`
      : lanes
        ? `<span class="hs-chip">${lanes} car${lanes === 1 ? '' : 's'}${listed ? ' at once' : ''}</span>`
        : '',
    classCounts
  ].join('');
  // a row: the team (only in a session with teams: the team is the participant, or the team of an Endurance Race), the driver (the drivers of the team when there is one) and the car
  // 1.55.0: a session of a championship lists the drivers of its roster first (those who have joined by this round); anybody else drives as a guest
  const driverOpts = (list: SF.Driver[], chosen: string | undefined, blank = '(choose)', taken: Map<unknown, unknown> | null = null) => {
    // (2.4.0) a Rival Setup without a virtual driver yet can be chosen right here: the driver is made when it is picked
    const rivalAdd =
      allowRival && blank === '(choose)' && rivalProfiles.length
        ? `<optgroup label="Add a virtual rival">${rivalProfiles
            .filter(
              (p: SF.VirtualRivalSystem) => !allDrivers.some((d: SF.Driver) => d.driverType === 'virtual' && d.virtualRivalSystem === p.id)
            )
            .map(
              (p: SF.VirtualRivalSystem) => `<option value="rival:${esc(p.id)}">${esc(p.name || 'Rival Setup')} · Virtual rival</option>`
            )
            .join('')}<option value="rival:new">From a race… (Race Setup › Virtual Rivals)</option></optgroup>`
        : '';
    if (!ch)
      return (
        `<option value="">${esc(blank)}</option>` +
        list
          .map(
            (d: SF.Driver) =>
              `<option value="${esc(d.id)}"${d.id === chosen ? ' selected' : ''}${usedOf(taken, d, chosen) ? ' disabled' : ''}>${esc(titleOf('drivers', d))}${d.driverType === 'virtual' ? ' · Virtual' : ''}${usedOf(taken, d, chosen) ? ' · ' + esc(usedOf(taken, d, chosen)) : ''}</option>`
          )
          .join('') +
        rivalAdd
      );
    const rf = Champ.rosterFirst(list, ch.c, ch.ri + 1),
      opt = (d: SF.Driver) =>
        `<option value="${esc(d.id)}"${d.id === chosen ? ' selected' : ''}${usedOf(taken, d, chosen) ? ' disabled' : ''}>${esc(titleOf('drivers', d))}${d.driverType === 'virtual' ? ' · Virtual' : ''}${usedOf(taken, d, chosen) ? ' · ' + esc(usedOf(taken, d, chosen)) : ''}</option>`;
    return (
      `<option value="">${esc(blank)}</option>` +
      (rf.roster.length
        ? `<optgroup label="${esc(ch.c.name || 'Championship')}: the roster">${rf.roster.map(opt).join('')}</optgroup>`
        : '') +
      (rf.others.length
        ? `<optgroup label="${rf.roster.length ? 'Other drivers (they drive as guests)' : 'Drivers'}">${rf.others.map(opt).join('')}</optgroup>`
        : '')
    );
  };
  // (2.5.2) what the other rows use already: a driver or a car on two lanes is never right (a team race and Swap Seats have their own rules)
  const usedOf = (taken: Map<unknown, unknown> | null, d: SF.Driver, chosen: string | undefined) =>
    taken && d.id !== chosen ? taken.get(d.id) || '' : '';
  const takenBy = (key: string, i: number) => {
    if (display || (key === 'driverId' && withTeam) || (key === 'carId' && seats)) return null;
    const m = new Map();
    rows.forEach((x: SF.HomeLaneRow, k: number) => {
      if (k !== i && !x.absent && x[key] && !m.has(x[key]))
        m.set(x[key], heats || shoot ? `${byTeam ? 'team' : 'driver'} ${k + 1}` : `in ${Cars.label(k)}`);
    });
    return m;
  };
  const teamSelect = (r: SF.HomeLaneRow, i: number) =>
    `<select data-k="teamId" aria-label="Team for ${byTeam ? 'participant' : 'row'} ${i + 1}">${optionsOf('teams', teams, r.teamId, '(choose a team)')}</select>`;
  const driverList = (r: SF.HomeLaneRow) => {
    // the drivers a row can have: the members of its team, and the driver it has now (a stand-in who is not in the team stays visible)
    const t = r.teamId ? teamOf(r.teamId) : null;
    if (!t) return laneDrivers;
    const m = membersOf(t),
      cur = drivers.find((d: SF.Driver) => d.id === r.driverId);
    return cur && !m.includes(cur) ? [...m, cur] : m;
  };
  // 1.58.0: a row is a dark inset row in the colour of its lane: the number in a circle, the choices with a little picture in front, and a tick when the row is filled in. What it still needs is said inside the row.
  const sel2 = (ico: string, html: string) =>
    `<div class="hs-sel${ico ? '' : ' hs-noico'}">${ico ? `<span class="hs-sico" aria-hidden="true">${Icons.svg(ico, { size: ico === 'car' ? 22 : 17 })}</span>` : ''}${html}<span class="hs-chev" aria-hidden="true">${Icons.svg('chevron', { size: 16, stroke: 2 })}</span></div>`;
  const onLane = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) && typeof AdjustPad !== 'undefined' ? AdjustPad.textOn(c) : '#ffffff'); // (the number on a lane colour: dark or white, whichever reads better)
  // Swap Seats: how many heats a participant races, and how many of the cars that makes (the plan on Home)
  const seatNote = (i: number) => {
    if (!seats || !heatPlan) return '';
    const mine = heatPlan.schedule.flat().filter((e: SF.HeatSlot) => e.p === i);
    if (!mine.length) return '';
    const k = new Set(mine.map((e: SF.HeatSlot) => e.lane)).size;
    return `<span class="muted hs-seat">${mine.length} ${mine.length === 1 ? 'heat' : 'heats'} · ${k === lanes ? `all ${lanes} cars` : `${k} of ${lanes} cars`}</span>`;
  };
  // Swap Seats: the car of every car slot, above the participants
  const laneCarsHtml = () =>
    `<div class="hs-sub hs-csub"><span class="hs-label hs-muted">Cars</span><span class="muted">The car of each car slot (and its controller) for the whole race. The drivers swap seats.</span></div><div class="hs-lanes hs-cars" data-cols="${laneCols(lanes)}" role="group" aria-label="Cars of the car slots">${laneCarIds
      .map(
        (id, l) =>
          `<div class="lane${id ? '' : ' need'}" data-lanecar-row="${l}" style="--c:${esc(laneHue(l))}"><strong class="hs-num" style="--on:${onLane(laneHue(l))}" title="${Cars.label(l)}"><span class="hs-vh">${Cars.label(l)}</span><span aria-hidden="true">${l + 1}</span></strong><div class="hs-fields">${sel2('car', `<select data-lanecar="${l}" aria-label="Car for car slot ${l + 1}"${raceOn ? ' disabled' : ''}>${optionsOf('slotcars', cars, id, '(choose a car)')}</select>`)}<small class="muted hs-seat">Swap Seats car</small></div><span class="hs-tick ${id ? 'ok' : 'warn'}" role="img" aria-label="${id ? 'Ready' : 'No car yet'}">${Icons.svg(id ? 'check' : 'alert', { size: 13, stroke: 2.6 })}</span></div>`
      )
      .join('')}</div>`;
  // (SlotForge Grid, pairing.ts) the controller of every car of the grid: on its row when a row is a car (a race, a timed race, Solo, Time
  // Tokens, an Endurance Race in one go), else one line with every car above the participants (heats, a Qualy Shootout). A Virtual Rival has none.
  const pairOn = !display && !cuGrid && typeof Pairing !== 'undefined' && !!Pairing.deviceIdOf(state.settings) && !!track && lanes > 0,
    slotOfRow = (i: number) => (heats || shoot ? -1 : i),
    pairSlots = !pairOn
      ? []
      : heats || shoot
        ? Array.from({ length: lanes }, (_, s) => s)
        : rows.map((r: SF.HomeLaneRow, i: number) => (isRival(r) ? -1 : slotOfRow(i))).filter((s: number) => s >= 0),
    // the controller of row i, on this slot: the driver's own behind a closed lock, else the one of the slot (which can be paired by hand)
    pairCtl = (i: number, slot: number) => {
      const d = fx ? fxOf(rows[i]!) : null,
        own = d ? FixedIds.of(d, fx) : 0,
        n = fxNums ? fxNums[i]! : 0,
        on = !!fxIds[i],
        lock = d
          ? FixedIds.lockHtml({
              on,
              attr: `data-fx-row="${i}:${slot}"`,
              about: `${fxWord.toLowerCase()} of ${whoIs(rows[i]!)}`,
              disabled: raceOn
            })
          : '';
      if (!on && !(n && n !== fxSlot(slot)))
        return `<span class="fx-pair">${Pairing.rowControl(state.settings, slot, { slots: pairSlots, disabled: raceOn })}${lock}</span>`;
      const home = d ? FixedIds.saved(d, fx) : 0;
      return `<span class="fx-pair"><span class="hs-pair"><small class="hs-pairk">${esc(fxWord)}</small><b>${n || own}</b>${on && home !== own ? `<small class="muted">for now: the database keeps ${home}</small>` : ''}</span>${lock}</span>`;
    },
    pairRow = (i: number) => (pairOn && slotOfRow(i) >= 0 && !isRival(rows[i]) ? pairCtl(i, slotOfRow(i)) : '');
  if (pairOn)
    Pairing.setNames(
      heats || shoot
        ? []
        : Array.from({ length: lanes }, (_, s) => {
            const r = rows[s],
              d = r && !isRival(r) ? drivers.find((x: SF.Driver) => x.id === r.driverId) : null;
            return d ? titleOf('drivers', d) : '';
          })
    );
  const pairHtml = pairOn
    ? `${seats ? `<details class="hp-ctl"><summary>Controllers · the controller of every car</summary>${Pairing.stripHtml(state.settings, lanes, raceOn)}</details>` : ''}${Pairing.message() ? `<p class="hint2" role="status" id="hs-pairmsg">${esc(Pairing.message())}</p>` : ''}${(() => {
        // (heats: the controllers of the first one, as the others are best switched off)
        const w = Pairing.warnings(
          state.settings,
          pairSlots,
          fxNums ? new Map(fxPlan[0]!.map(e => [e.lane, fxHeats[0]!.get(e.p) || 0] as [number, number])) : null
        );
        return w.length ? `<ul class="issues hs-pairwarn">${w.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
      })()}`
    : '';
  // (oXigen speed effects O8, preview option A) the driver's level on the row, changeable for this race (carcontrolui.ts levelRowHtml)
  const levelRow = (r: SF.HomeLaneRow, i: number) =>
    !display && typeof CarControlUI !== 'undefined' && setup && !isRival(r)
      ? CarControlUI.levelRowHtml(
          setup,
          Hardware.timingChosen(state.settings),
          r,
          i,
          drivers.find((x: SF.Driver) => x.id === r.driverId),
          state.settings,
          raceOn
        )
      : '';
  const rowHtml = (r: SF.HomeLaneRow, i: number) => {
    const ready = rowOk.has(i) ? rowOk.get(i) : true,
      who = solo ? 'Solo, ' + Cars.label(0) : (heats || shoot ? (byTeam ? 'Team ' : 'Participant ') : 'Car ') + (i + 1),
      li = i;
    const note = [
      seatNote(i),
      classChoice(r, i),
      isRival(r)
        ? `<span class="muted">Virtual Rival · ${rivalFor(r) ? esc(rivalFor(r)!.profile.name) + (mc ? ' · comparison only' : '') : 'choose a saved replay'}</span>`
        : '',
      rowMsgs[i] ? `<span class="hs-why">${esc(rowMsgs[i])}</span>` : '',
      withTeam && r.teamId
        ? `<span class="muted teamline">${
            membersOf(teamOf(r.teamId)).length
              ? 'Drivers: ' +
                esc(
                  membersOf(teamOf(r.teamId))
                    .map((d: SF.Driver) => titleOf('drivers', d))
                    .join(', ')
                )
              : 'This team has no drivers yet.'
          }</span>`
        : ''
    ]
      .filter(Boolean)
      .join(' ');
    const more =
      ((heats || shoot) && rows.length > 2 ? `<button class="btn" data-remove="${i}">Remove</button>` : '') + pairRow(i) + levelRow(r, i);
    return `<div class="lane${byTeam ? ' byteam' : ''}${withTeam && !byTeam ? ' threesel' : ''}${!ready ? ' need' : ''}" data-row="${i}" style="--c:${esc(laneHue(li))}">
      <strong class="hs-num" style="--on:${onLane(laneHue(li))}" title="${esc(who)}"><span class="hs-vh">${esc(who)}</span><span aria-hidden="true">${li + 1}</span></strong>
      <div class="hs-fields">${byTeam ? sel2('', teamSelect(r, i)) : `${withTeam ? sel2('', teamSelect(r, i)) : ''}${sel2('driver', `<select data-k="driverId" aria-label="${enduSingle ? 'Starting driver' : 'Driver'} for row ${i + 1}">${driverOpts(enduSingle && !r.teamId ? [] : driverList(r), r.driverId, tokens ? 'Guest (no driver)' : enduSingle ? (setup.endurance.next === 'random' ? '(starting driver: by lot)' : '(starting driver: the first of the team)') : undefined, takenBy('driverId', i))}</select>`)}`}${isRival(r) && allowRival ? rivalSelect(r, i) : seats ? '' : sel2('car', `<select data-k="carId" aria-label="Car for row ${i + 1}">${optionsOf('slotcars', MultiClass.carsFor(r, mc, { cars, drivers, teams }), r.carId, mc?.assignment === 'roster' ? (MultiClass.assignedClass(r, mc, { cars, drivers, teams }) ? 'Choose a matching car' : 'Choose a class first') : 'No car', takenBy('carId', i))}</select>`)}</div>
      ${more || (!isRival(r) && !seats && typeof PaddockBrowser !== 'undefined') ? `<div class="hs-more">${more}${!isRival(r) && !seats && typeof PaddockBrowser !== 'undefined' ? `<button type="button" class="btn hs-paddock-pick" data-paddock-pick="${i}"${raceOn ? ' disabled' : ''} title="Browse available slotcars">Browse cars</button>` : ''}</div>` : ''}
      ${r.driverId && !byTeam ? `<span class="hs-avatar" aria-hidden="true" data-avatar-driver="${esc(r.driverId)}"><img src="${esc(homeAvatarCache.get(r.driverId) || (typeof Avatars !== 'undefined' ? Avatars.forLane(null, i) : ''))}" alt=""${homeAvatarCache.get(r.driverId) ? ' class="own"' : ''}></span>` : ''}
      ${startGrid.some(g => g.slot === i) ? QualGrid.badge(startGrid.find(g => g.slot === i)!.pos) : ''}
      <span class="hs-tick ${ready ? 'ok' : 'warn'}" role="img" aria-label="${ready ? 'Ready' : 'Not ready yet'}">${Icons.svg(ready ? 'check' : 'alert', { size: 13, stroke: 2.6 })}</span>
      ${note ? `<div class="hs-note">${note}</div>` : ''}</div>`;
  };
  // a heat race and a Qualy Shootout: who races and the heats on one page (heatpage.ts); a click on a name opens its card
  const heatCard = (i: number, lane: number) => {
    const r = rows[i]!,
      rival = isRival(r),
      t = byTeam ? teamOf(r.teamId) : null;
    return `<div class="hp-pop" data-row="${i}" role="dialog" aria-label="${esc(whoIs(r))}"><b>${esc(whoIs(r))}</b>${
      t
        ? `<p class="muted">Drivers: ${esc(
            membersOf(t)
              .map((d: SF.Driver) => titleOf('drivers', d))
              .join(', ') || 'none yet'
          )}</p>`
        : ''
    }${rowMsgs[i] ? `<p class="hs-why">${esc(rowMsgs[i])}</p>` : ''}${classChoice(r, i)}${
      rival && allowRival
        ? `<label>Rival Setup${rivalSelect(r, i)}</label>`
        : seats
          ? ''
          : `<label>Car (optional)${sel2('car', `<select data-k="carId" aria-label="Car of ${esc(whoIs(r))}">${optionsOf('slotcars', MultiClass.carsFor(r, mc, { cars, drivers, teams }), r.carId, mc?.assignment === 'roster' ? 'Choose a matching car' : 'No car', takenBy('carId', i))}</select>`)}</label>`
    }${levelRow(r, i)}${
      pairOn && !rival && !seats && lane >= 0 ? `<div class="hp-ctlrow">${pairCtl(i, lane)}</div>` : ''
    }<div class="row">${!rival && !seats && typeof PaddockBrowser !== 'undefined' ? `<button type="button" class="btn sm hs-paddock-pick" data-paddock-pick="${i}"${raceOn ? ' disabled' : ''}>Browse cars</button>` : ''}<button type="button" class="btn sm" data-remove="${i}"${raceOn ? ' disabled' : ''}>Not racing</button><button type="button" class="btn sm primary" data-hp-close>Done</button></div></div>`;
  };
  const heatPageHtml = () => {
    const carName = (r: SF.HomeLaneRow) => {
      const c = seats ? null : cars.find((x: SF.Slotcar) => x.id === r.carId);
      return c ? titleOf('slotcars', c) : '';
    };
    const open = state.heatOpen && state.heatOpen.setupId === setupId && rows[state.heatOpen.p] ? state.heatOpen : null;
    return HeatPage.html({
      people: rows.map((r: SF.HomeLaneRow, i: number) => ({
        name: heatPlan ? heatPlan.names[i]! : whoIs(r),
        sub: [mc ? mc.classes.find((c: SF.MultiClassProfileClass) => c.id === mcRows[i]?.raceClass)?.name || '' : '', carName(r)]
          .concat(isRival(r) ? ['Virtual rival'] : [])
          .filter(Boolean)
          .join(' · '),
        need: rowMsgs[i] || ''
      })),
      noun: byTeam ? 'team' : 'driver',
      schedule: shootPlan ? shootPlan.groups : heatPlan ? heatPlan.schedule : null,
      rounds: shootPlan ? { minutes: shootPlan.minutes, pause: shootPlan.pause } : null,
      labels: heatPlan ? heatPlan.labels : undefined,
      lanes,
      lines: heatPlan
        ? [
            ...Heats.summary({ stats: heatPlan.stats, setup, names: heatPlan.names, unit: Speed.distUnitOf(state.settings) }).filter(
              (t, k) =>
                (k > 0 || / in total/.test(t)) && !/^Every driver races /.test(t) && !(fxNums && /another controller in a heat/.test(t)) // (they have their own)
            ),
            ...heatPlan.notes
          ]
        : shootPlan && shootPlan.groups.length > 1 && shootPlan.pause
          ? ['The break also comes between the groups of a round.']
          : [],
      edit: !display && !!heatPlan && state.heatEdit === setupId,
      sel: state.heatSel && state.heatSel.setupId === setupId ? state.heatSel : null,
      msg: state.heatMsg || '',
      edited: !!heatPlan && heatPlan.edited,
      open: display ? null : open,
      pop: heatCard,
      colour: laneHue,
      ink: onLane,
      display: !!display,
      disabled: raceOn,
      seats: !!seats,
      number: fxNums ? (p: number, heat: number) => (heat < 0 ? fxNums[p] || 0 : fxHeats[heat]!.get(p) || 0) : null
    });
  };
  // (SlotForge Grid, phase 6) an old race setup that chose a rotation setup, or the plan "Every lane once": lane rotations are gone, so its heats
  // are planned from its own settings (the plan "Every lane once" as "Same for every driver", Heats.optionsOf), and Home says so
  const rotGone = heats && Heats.oldRotation(setup);
  const rotHtml = rotGone
    ? '<p class="hint2 hpwarn" role="status">This race setup was made with a lane rotation. A digital car changes lanes, so lane rotations are gone: the heats are planned from its own heat settings. Choose a heat plan in Race Setup to stop this note.</p>'
    : '';

  const resumeHtml =
    !resume || !resume.race
      ? ''
      : `<section class="card resumecard" id="resumecard"><h3>A race was interrupted</h3>
      <p><strong>${esc(resume.name || '')}</strong>${resume.kind ? ' · ' + esc(resume.kind) : ''}${resume.trackName ? ' on ' + esc(resume.trackName) : ''}. It was ${resume.where ? esc(resume.where) : esc(Endurance.clock(Number(resume.elapsed) || 0)) + ' into the race'} when it was saved (${esc(resume.savedAt ? new Date(resume.savedAt).toLocaleString() : '')}).</p>
      <div class="row"><button class="btn primary" id="resumego">Resume the race</button><button class="btn" id="resumesave">Save what was recorded</button><button class="btn danger" id="resumedrop">Delete it</button></div>
      <p class="hint2">The race comes back paused, with its clock where it was. The laps driven since then are not in it (the review can add them), and the lap that was being driven is left out of the records. Press Space to carry on.${resume.heat ? ' The heats that were done are kept.' : ''}</p></section>`;
  // 1.55.0 (2.4.0): a championship is picked in the race setup list of Start a race (its own group under the race setups). While one is picked its session
  // is loaded by itself (the race setup, the track of the round, and the race counts for it), and two lines say which session is on now and which is
  // up next. A session that was driven makes way for the next one by itself the next time Home is drawn.
  const champShown = !champs.length ? null : champs.find(x => x.id === saved.champId) || (ch ? ch.c : null);
  const champNow = (() => {
    if (!champShown) return null;
    const c = champShown,
      p = Champ.progress(c, sessions),
      order = c.rounds.flatMap((r: SF.ChampRound, ri: number) => r.sessions.map((x: SF.ChampSession, si: number) => ({ ri, si, r, s: x }))),
      open = (x: SF.ChampionshipPick) => !x.s.skipped && !p.done.has(Champ.keyOf(x.r.id, x.s.id)),
      next = p.next ? order.find((x: SF.ChampionshipPick) => x.ri === p.next!.round && x.si === p.next!.session) : null,
      again = !!(ch && ch.c.id === c.id && saved.champTag && saved.champTag.again), // (a session that was picked by hand, to drive it again)
      now = ch && ch.c.id === c.id ? order.find((x: SF.ChampionshipPick) => x.ri === ch.ri && x.si === ch.si) || next : next,
      after = now ? (again && next && next !== now ? next : order.slice(order.indexOf(now) + 1).find(open) || null) : null,
      bad = next ? Champ.sessionProblems(c, next.ri, next.si, { setups, tracks }) : [],
      lastSkipped = [...order]
        .reverse()
        .find(x => x.s.skipped && !p.done.has(Champ.keyOf(x.r.id, x.s.id)) && (!next || order.indexOf(x) < order.indexOf(next)));
    return { c, p, order, next, now, after, again, bad, lastSkipped };
  })();
  // (audit 2026-11) a championship is picked but none of its sessions is loaded (its setup or track was deleted, or it is finished): Start would race the
  // last race setup as a normal race that counts for nothing, so it waits
  if (champNow && !(ch && ch.c.id === champNow.c.id))
    issues.push(
      champNow.bad[0] ||
        (champNow.next
          ? 'The next session of the championship is being loaded.'
          : 'This championship is finished. Pick a race setup to race outside it.')
    );
  // the session that is next is loaded by itself: when the championship was just picked, or when the session that was loaded has been driven
  const champAuto =
    champNow &&
    champNow.next &&
    !champNow.bad.length &&
    !(ch && ch.c.id === champNow.c.id && (ch.ri === champNow.next.ri && ch.si === champNow.next.si ? true : champNow.again))
      ? champNow.next
      : null;
  const sessionText = (x: SF.ChampionshipPick) => {
    const setup = x && setups.find((q: SF.RaceSetup) => q.id === x.s.setup),
      kind = Champ.kindOf(setup),
      trackName = x ? (tracks.find((t: SF.Track) => t.id === Champ.trackFor(x.r, setup, tracks)) || {}).name || '' : '';
    return {
      what: `${Champ.roundLabel(champShown, x.ri)} · ${kind ? Champ.KIND_LABEL[kind] : 'Session'}${kind === 'race' && x.s.share != null && x.s.share !== 100 ? (x.s.share ? ` at ${x.s.share}%` : ' (no points)') : ''}`,
      more: [setup ? setup.name || '(unnamed)' : x.s.setup ? '(deleted race setup)' : '(no race setup)', trackName]
        .filter(Boolean)
        .join(' · '),
      kind
    };
  };
  const champHtml = !champNow
    ? ''
    : (() => {
        const { c, p, now, after, next, again, bad, lastSkipped } = champNow;
        const stand: SF.ChampStandings = ChampPts.standings(c, sessions, {
            drivers: drivers.map((x: SF.Driver) => ({ id: x.id, name: titleOf('drivers', x) })),
            teams: teams.map((x: SF.Team) => ({ id: x.id, name: titleOf('teams', x) })),
            setups
          }),
          lead = ChampPts.leadText(stand);
        const line = (cls: string, tag: string, x: SF.ChampionshipPick, extra = '') => {
          const t = sessionText(x);
          return `<div class="hs-cline ${cls}"><span class="hs-ctag">${tag}</span><b>${esc(t.what)}</b><span class="muted">${esc(t.more)}</span>${extra}</div>`;
        };
        const empty = !c.rounds.length || !p.total;
        const nowKind = now ? sessionText(now).kind : '';
        const picks = c.rounds
          .map((q: SF.ChampRound, i: number) =>
            q.sessions.length
              ? `<optgroup label="${esc(Champ.roundLabel(c, i))}">${q.sessions
                  .map((x: SF.ChampSession, k: number) => {
                    const st = setups.find((y: SF.RaceSetup) => y.id === x.setup),
                      kind = Champ.kindOf(st);
                    return `<option value="${i}:${k}">${p.done.has(Champ.keyOf(q.id, x.id)) ? '✓ ' : x.skipped ? 'Skipped · ' : ''}${esc(kind ? Champ.KIND_LABEL[kind] : '?')}: ${esc(st ? st.name || '(unnamed)' : '(no race setup)')}</option>`;
                  })
                  .join('')}</optgroup>`
              : ''
          )
          .join('');
        const lines = empty
          ? `<div class="hs-cline now"><span class="hs-ctag">Now</span><b>No sessions yet</b><span class="muted">Add rounds and sessions in Race Setup › Championships.</span></div>`
          : p.complete && !again
            ? `<div class="hs-cline now done"><span class="hs-ctag">Finished</span><b>${p.skipped ? `${p.driven} driven, ${p.skipped} skipped` : `All ${p.total} sessions driven`}</b><span class="muted">Pick a session to drive it again.</span></div>`
            : line('now', 'Now', now!) + // (not empty and not complete: there is a session now)
              (after
                ? line(
                    'next',
                    'Up next',
                    after,
                    again && after === next ? '<button type="button" class="btn hs-clink" data-chnext="1">Go to it</button>' : ''
                  )
                : `<div class="hs-cline next"><span class="hs-ctag">Up next</span><b>The end of the championship</b><span class="muted">${esc(p.driven + ' of ' + p.total + ' sessions driven')}</span></div>`);
        return `<section class="hs-championship" id="champband" aria-label="Championship ${esc(c.name || '')}"><div class="hs-clines">${lines}</div>
      <div class="hs-cside">${lead ? `<span class="hs-clead">${Icons.svg('championship', { size: 14 })}${esc(lead)}</span>` : ''}
        ${next && now === next && ['practice', 'qualifying'].includes(nowKind) ? `<button type="button" class="btn hs-clink" data-chskip="${next.ri}:${next.si}">Skip ${nowKind === 'practice' ? 'practice' : 'qualifying'}</button>` : ''}
        ${lastSkipped ? `<button type="button" class="btn hs-clink" data-chrestore="${lastSkipped.ri}:${lastSkipped.si}">Undo skip</button>` : ''}
        ${picks ? `<select id="champpick" class="hs-cpick" aria-label="Pick another session of the championship"><option value="">Other session…</option>${picks}</select>` : ''}
        <button type="button" class="btn hs-clink" data-chall="${esc(c.id)}">Standings</button></div>
      ${bad.length ? `<ul class="issues">${bad.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${state.champMsg ? `<p class="hint2 hpwarn" role="alert">${esc(state.champMsg)}</p>` : ''}</section>`;
      })();
  // 1.17.0: the welcome band (date, track and status chips), the start card with its coloured lanes and start lights, and the cards on the right
  const audio = setup && (audiosets || []).find((x: SF.AudioSet) => x.id === setup.audioSet),
    audioName = audio ? audio.name || '(unnamed)' : '';
  // the timing hardware chip: the hardware that was chosen (App Settings, Timing Hardware), one at a time, and whether it is connected
  const today = new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
  const lt = HomeStats.lights(
      rows,
      {
        byTeam,
        enduSingle,
        tokens,
        ready: (r: SF.HomeLaneRow) =>
          rowMsgs[rows.indexOf(r)] ? false : cuGrid ? cuOn.has(Number(r.address)) : isRival(r) ? allowRival && !!rivalFor(r) : null // (Carrera "On the track": a car without a driver races as its address)
      },
      heats || shoot ? (byTeam ? 'team' : 'driver') : 'car',
      issues.length > 0
    ),
    shown = rows.map((r: SF.HomeLaneRow, i: number) => ({ r, i })).filter(x => !x.r.absent);
  const laneSub = solo
    ? `One driver and one car, on ${Cars.label(0)}: practice on your own.`
    : tokens
      ? 'A car can have no driver (a Guest) and no car chosen.'
      : shoot
        ? `${rows.length} drivers take part, ${lanes} ${lanes === 1 ? 'car' : 'cars'} at once${Shootout.groupsOf(rows.length, lanes) > 1 ? `: every round runs in ${Shootout.groupsOf(rows.length, lanes)} groups` : ''}. Pick who takes part.`
        : heats
          ? `${rows.length} ${byTeam ? 'teams' : 'participants'} race, ${lanes} ${lanes === 1 ? 'car' : 'cars'} in a heat. ${seats ? 'No car to choose: they drive the car of the car slot.' : 'Pick who takes part.'}`
          : enduSingle
            ? 'Every car is a team with its starting driver.'
            : 'Choose a human driver (a car if you like), or a Virtual Rival and its replay.';
  const rowSaid = new Set(Object.values(rowMsgs)),
    otherIssues = issues.filter(x => !rowSaid.has(x) && !(champNow && champNow.bad.includes(x))); // (the list under the rows keeps what is not about one row; the championship band says its own)
  const homeMsg = state.homeMsg && Date.now() - (state.homeMsgAt || 0) < 30000 ? state.homeMsg : ''; // (2.4.0: what the race page says when it sends you here, for half a minute: a race whose data was deleted)
  const rowOk = new Map(shown.map((x, k: number) => [x.i, lt.ok[k]])),
    allReady = !issues.length; // (1.58.0: a tick for every row, and one pill that says whether the race can start: nothing is wrong, and then every row is filled in, because what a row lacks is one of the issues)
  // (2.4.0, SlotForgeRestyle.md "Status Lights") what Home sees of the next race goes to the lights of the main menu (racecheck.js): their drop-down
  // is the check before the start, on every page; the pill by Start race opens it
  {
    const SYS = [
      ['fuelRules', 'Fuel'],
      ['penaltySystem', 'Penalties'],
      ['damageSystem', 'Damage'],
      ['safetyCar', 'Safety car'],
      ['tyreWear', 'Tyre wear'],
      ['weather', 'Weather'],
      ['pushSave', 'Push and Save'],
      ['resourceSystem', 'Resources'],
      ['multiClass', 'Multi-Class']
    ];
    const filled = rows.filter((r: SF.HomeLaneRow) => !r.absent && (r.driverId || r.teamId));
    // (2.5.2) what the race setup names but is gone: the race runs without it (or with the default layout), so it is said, not blocking
    const missing = [];
    if (setup && setup.layout && !layout) missing.push('Its race screen layout was deleted: the default layout is used.');
    if (setup && setup.audioSet && !(audiosets || []).some((x: SF.AudioSet) => x.id === setup.audioSet))
      missing.push('Its audio set was deleted: nothing is announced.');
    if (solo && layout && !(layout.widgets || []).some((w: SF.Widget) => w && w.follow))
      missing.push(
        'Its layout has no Followed widgets, so the race screen does not follow the car that races. Mark them Followed in the Layout Editor.'
      ); // (2.5.2)
    if (setup && !tokens && !solo)
      for (const [k, n] of SYS) {
        const list = sysLists[k];
        if (setup[k] && Array.isArray(list) && !list.some(x => x.id === setup[k]))
          missing.push(`Its ${n} system was deleted: the race runs without it.`);
      }
    const oxFw =
      setup && typeof Hardware !== 'undefined' && Hardware.timingChosen(state.settings) === 'oxigen'
        ? RaceExtras.firmwareNote(
            OxigenLink.link
              .cars()
              .filter(r => r.online)
              .map(r => ({ id: r.id, ctl: r.fwController, car: r.fwCar }))
          )
        : '';
    state.raceCheckInput = {
      missing,
      firmware: oxFw,
      device:
        setup && !tokens && !solo && typeof Devices !== 'undefined' && typeof DeviceWords !== 'undefined'
          ? DeviceWords.raceNotes(Devices.factsOf(state.settings, setup), setup, {
              penalty: (sysLists.penaltySystem || []).find((x: SF.RecordBase) => x.id === setup.penaltySystem),
              safetyCar: (sysLists.safetyCar || []).find((x: SF.RecordBase) => x.id === setup.safetyCar),
              // (the car IDs that race: the paired one of each car, else its own number; heats use every car slot)
              ids: (fxNums
                ? fxNums.filter(Boolean).map((n: number) => ({ lane: n - 1, address: n }))
                : heats
                  ? Array.from({ length: lanes || 0 }, (_, lane) => ({ lane }))
                  : rows.flatMap((r: SF.HomeLaneRow, lane: number) => (filled.includes(r) && !isRival(r) ? [{ lane }] : []))
              ).map(e => {
                const a =
                  typeof Pairing !== 'undefined' ? Number(Pairing.withAddresses([e as SF.RaceEntry], state.settings)[0].address) : 0;
                return a > 0 ? a : e.lane + 1;
              })
            })
          : [],
      trackNotes:
        setup && track && typeof Devices !== 'undefined' && typeof DeviceWords !== 'undefined'
          ? DeviceWords.trackNotes(Devices.factsOf(state.settings, setup), setup, track)
          : [],
      hasSetup: !!setup,
      setupName: setup ? setup.name || '' : '',
      issues: issues.slice(),
      entries: filled.length,
      kind: heats ? (byTeam ? 'teams' : seats ? 'seats' : 'heats') : solo ? 'solo' : '', // (audit 2026-11: how the race check words the entries)
      lanes: lanes || 0,
      trackName: track ? track.name || '' : '',
      systems: setup
        ? SYS.filter(([k]) => setup[k] && !tokens && !solo && !(Array.isArray(sysLists[k]) && !sysLists[k].some(x => x.id === setup[k]))) // (audit 2026-11: these kinds use no race system; review: a deleted one is not in use)
            .map(([, n]) => n)
            .concat(setup.bop === 'on' && !tokens && !solo ? ['Balance of Power'] : [])
        : [],
      layoutName: setup ? (layout ? layout.name || 'A layout' : 'Default layout') : '',
      audioName: setup ? audioName : '',
      names: filled
        .map((r: SF.HomeLaneRow) => {
          const d = byTeam ? teamOf(r.teamId) : allDrivers.find((x: SF.Driver) => x.id === r.driverId);
          return d ? titleOf(byTeam ? 'teams' : 'drivers', d) : '';
        })
        .filter(Boolean)
        .slice(0, 8)
        .join(', ')
    };
    state.raceCheckChips = { hasSetup: !!setup, audioName, drivers: drivers.length, cars: cars.length, tracks: tracks.length };
    if (typeof MainBar !== 'undefined' && MainBar.lights) MainBar.lights();
  }
  const lightsHtml =
    setup && track && lanes && rows.length
      ? `<button type="button" class="hs-status ${allReady && !cuWait ? 'ok' : 'warn'}" data-open-status title="The check before the start: what is ready, what to know, what to fix">${listed && shown.length > 6 ? '' : `<div class="hm-lights" aria-hidden="true">${shown.map((x, k: number) => `<i${lt.ok[k] ? ' class="on"' : ''} style="--c:${esc(laneHue(x.i))}"></i>`).join('')}</div>`}<span class="hm-ready">${esc(lt.text)}</span><span class="hs-check">Check ▾</span></button>`
      : '';
  // 1.25.0: Customize, set up like the Leaderboard grid: the little squares (up to 6 columns by 4 rows), a card for every cell, and the settings of the card that is picked
  const HG = HomeGrid,
    place = (b: SF.HomeGridBoard) => `grid-column:${b.c} / span ${b.w};grid-row:${b.r} / span ${b.h}`;
  const customHtml = () => {
    if (!hc.open) return '';
    const g = grid,
      sel = hc.sel,
      b = g.boards[sel],
      same = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    const choice = (cur: string, i: number) =>
      `<option value=""${cur ? '' : ' selected'}>(empty)</option>${HG.available(g, i)
        .map(c => `<option value="${esc(c.key)}"${c.key === cur ? ' selected' : ''}>${esc(c.label)}</option>`)
        .join('')}`;
    const squares = Array.from({ length: HG.MAXR * HG.MAXC }, (_, k) => {
      const c = (k % HG.MAXC) + 1,
        r = Math.floor(k / HG.MAXC) + 1;
      return `<button type="button" class="lv-gp${c <= g.cols && r <= g.rows ? ' on' : ''}" data-hgrid="${c},${r}" aria-label="${same(c, 'column', 'columns')} by ${same(r, 'row', 'rows')}" aria-pressed="${c === g.cols && r === g.rows}"></button>`;
    }).join('');
    const map = HG.cells(g)
      .map((x: SF.HomeGridCell) =>
        x.board
          ? `<div class="lv-gcell${x.index === sel ? ' sel' : ''}" style="${place(x.board)}"><select aria-label="Card in ${HG.where(x.board)}" data-hcell="${x.index}">${choice(HG.cardOf(x.board), x.index)}</select><button type="button" class="btn" data-hsel="${x.index}" aria-pressed="${x.index === sel}">Card ${x.index + 1} settings</button></div>`
          : `<div class="lv-gcell empty" style="grid-column:${x.c};grid-row:${x.r}"><select aria-label="Card in column ${x.c}, row ${x.r}" data-hadd="${x.c},${x.r}">${choice('', -1)}</select></div>`
      )
      .join('');
    let one = '<p class="muted">Pick a card for a cell to see its settings here.</p>';
    if (b) {
      const ms = HG.maxSpan(g, b),
        cd = HG.info(HG.cardOf(b))!; // (the grid is HomeGrid.tidy's, which keeps only boards with a known card)
      const span = (key: string, n: number, max: number, label: string) =>
        `<div class="field"><label for="hg-${key}">${label}</label><select id="hg-${key}" data-hspan="${key}">${Array.from({ length: max }, (_, i) => `<option value="${i + 1}"${n === i + 1 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select></div>`;
      // one option of the card: a tick, a choice, a number, a line of text or a picture set. The options of a row (a tyre: tick, name, how many) sit on one line (1.26.0).
      const attrs = (o: SF.HomeCardOption) => `id="hg-${esc(o.key)}" data-hopt="${esc(o.key)}"`;
      const input = (o: SF.HomeCardOption, v: string | boolean) =>
        o.type === 'check'
          ? `<input id="hg-${esc(o.key)}" type="checkbox" data-hopt="${esc(o.key)}" ${v ? 'checked' : ''}>`
          : o.type === 'number'
            ? `<input ${attrs(o)} type="number" min="${o.min}" max="${o.max}" step="1" value="${esc(v)}" aria-label="${esc(o.label)}">`
            : o.type === 'longtext'
              ? `<textarea ${attrs(o)} rows="${o.rows || 5}" maxlength="${o.max}" placeholder="${esc(o.placeholder || '')}" aria-label="${esc(o.label)}">${esc(v)}</textarea>`
              : o.type === 'text'
                ? `<input ${attrs(o)} type="${o.input === 'datetime-local' ? 'datetime-local' : 'text'}" maxlength="${o.max}" value="${esc(v)}" placeholder="${esc(o.placeholder || '')}" aria-label="${esc(o.label)}">`
                : o.type === 'imageset'
                  ? `<select ${attrs(o)}><option value="">None (drawn)</option>${imageSets
                      .filter(r => r.kind === o.kind)
                      .map(r => `<option value="${esc(r.id)}"${r.id === v ? ' selected' : ''}>${esc(r.name || '(unnamed)')}</option>`)
                      .join('')}</select>`
                  : `<select ${attrs(o)}>${o.choices!.map(([k, t]: string[]) => `<option value="${esc(k)}"${v === k ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
      const opt = (o: SF.HomeCardOption) => {
        const v = HG.optionOf(b, o.key);
        return o.type === 'check'
          ? `<div class="field"><label class="inline">${input(o, v)} ${esc(o.label)}</label></div>`
          : `<div class="field${o.type === 'longtext' ? ' hm-wide' : ''}"><label for="hg-${esc(o.key)}">${esc(o.label)}</label>${input(o, v)}</div>`;
      };
      const inRow = (o: SF.HomeCardOption) => {
        const v = HG.optionOf(b, o.key);
        return o.type === 'check'
          ? `<label class="inline hm-ocheck">${input(o, v)} ${esc(o.label)}</label>`
          : `${input(o, v)}${o.suffix ? `<span class="muted">${esc(o.suffix)}</span>` : ''}`;
      };
      const optsHtml = cd.options.reduce(
        (out: string, o: SF.HomeCardOption, k: number, all: SF.HomeCardOption[]) =>
          o.row
            ? k > 0 && all[k - 1].row === o.row
              ? out
              : out +
                `<div class="hm-orow">${all
                  .filter((x: SF.HomeCardOption) => x.row === o.row)
                  .map(inRow)
                  .join('')}</div>`
            : out + opt(o),
        ''
      );
      one = `<fieldset class="lv-optset"><legend>Card ${sel + 1}: ${esc(cd.label)} (${HG.where(b)})</legend><p class="hint2">${esc(cd.note)}</p><div class="lv-optgrid">${span('w', b.w, ms.w, 'Columns it covers')}${span('h', b.h, ms.h, 'Rows it covers')}${optsHtml}</div></fieldset>`;
    }
    return `<section class="card hm-customize" id="hm-customize"><h3>Customize Home</h3><p class="hint2">Start a race always runs across the top of Home. Pick the grid for the cards under it with the little squares, then choose a card for every cell. A card can cover more cells (wider or taller). The grid is kept on this computer, and every change shows at once.</p>
      <div class="lv-gridtool"><div class="field"><span class="lbl" id="hg-gridlabel">Grid</span><div class="lv-gridpick" role="group" aria-labelledby="hg-gridlabel">${squares}</div><output id="hg-gridsize">${HG.sizeText(g)}</output></div>
      <div class="field"><span class="lbl">Card in every cell</span><div class="hm-fixedbar" aria-hidden="true">Start a race <small>always across the top of Home</small></div><div class="lv-gridmap" style="grid-template-columns:repeat(${g.cols},minmax(0,1fr))">${map}</div></div></div>${one}
      <div class="row"><button type="button" class="btn" id="hmdefault"${HG.isDefault(g) ? ' disabled' : ''} title="Put the cards back the way Home was before you customized it">Back to the usual Home</button></div></section>`;
  };
  // 2.4.0: Start a race is a bar across the whole page under the title card and not in the grid (homegrid.js): the grid holds the cards under it, each in
  // the cell Customize gave it.
  const otherCells = grid.boards
    .map(
      (b: SF.HomeGridBoard) =>
        `<div class="hm-cell" id="hmc-${esc(HG.cardOf(b))}" data-card="${esc(HG.cardOf(b))}" style="${place(b)}"></div>`
    )
    .join('');
  const ae: any = hc.open && typeof document !== 'undefined' ? document.activeElement : null, // any: the focused element, read as a field of Customize once homeFieldId found it is one
    keep = homeFieldId(ae) ? { id: ae.id, type: ae.type, start: ae.selectionStart, end: ae.selectionEnd } : null; // (the field of Customize that has the cursor now, and what is selected in it)
  // 2.4.0: the header picture and the welcome band are one title card, as on a race broadcast: the words sit on the picture (hm-hero.has-pic), or on a drawn
  // backdrop when there is no picture. The cards below rise into it when nothing stands between them (styles.css).
  const headerHtml = homeHeaderHtml(state.settings),
    heroCls = headerHtml
      ? ` has-pic${typeof Banner !== 'undefined' && Banner.logoOn(state.settings) && Banner.logoLeft(state.settings) ? ' logo-left' : ''}`
      : '';
  // (2.5.0) the second screen: the line-up waits for the start; the race computer's own buttons are not drawn
  const waitHtml = display
    ? (() => {
        const n = rows.filter((r: SF.HomeLaneRow) => !r.absent && (r.driverId || r.teamId)).length,
          who = byTeam ? ['team', 'teams'] : ['driver', 'drivers'];
        return `<div class="hm-wait" role="status"><b><i aria-hidden="true"></i>Starting soon</b><small>${n} ${n === 1 ? who[0] : who[1]} on the grid</small></div>`;
      })()
    : '';
  if (into) into.classList.add('hm-display');
  // (the second screen draws neither Customize nor the resume card: Start a race then sits over the cover photo there too)
  (into || view).innerHTML =
    `<div class="hm-hero${heroCls}">${headerHtml}
    <div class="hm-band"><div class="hm-flag" aria-hidden="true"></div><button type="button" class="btn hm-customize-btn" id="hmcustom" aria-expanded="${hc.open}" aria-controls="hm-customize" title="Choose the cards of Home and where they sit">Customize</button><h2>${esc(welcomeOf())}</h2>
      <p class="hm-sub">${esc(today)}${track ? ' · ' + esc(track.name) : ''}</p></div></div>
    ${display ? '' : customHtml() + resumeHtml}
    <div id="hm-detect" hidden></div>
    <section class="card hm-start${seats ? ' seats' : ''}${listed && track && lanes ? ' hpage' : ''}" id="hmc-start">` +
    (setups.length
      ? `
      <div class="hs-head"><span class="hs-tile" aria-hidden="true">${Icons.svg('racesetups', { size: 24 })}</span>
        <div class="hs-ht"><label class="hs-label" for="setup">${display ? 'Next race' : 'Start a race'}</label>
          <div class="hs-title"><select id="setup" aria-label="Race setup or championship"><optgroup label="Race setups">${setups.map((s: SF.RaceSetup) => `<option value="${esc(s.id)}"${!champShown && s.id === setupId ? ' selected' : ''}>${esc(s.name || '(unnamed)')}</option>`).join('')}</optgroup>${champs.length ? `<optgroup label="Championships">${champs.map(c => `<option value="champ:${esc(c.id)}"${champShown && c.id === champShown.id ? ' selected' : ''}>${esc(c.name || '(unnamed championship)')}</option>`).join('')}</optgroup>` : ''}</select><span class="hs-chev" aria-hidden="true">${Icons.svg('chevron', { size: 16, stroke: 2 })}</span></div>
          <div class="hs-chips">${chipsHtml}</div></div></div>
      ${champHtml}
      ${
        evState
          ? RaceEvent.stripHtml(
              evState,
              HomeStats.rules(rawSetup, { distUnit: Speed.distUnitOf(state.settings) })
                .find(x => x[0] === 'Length')?.[1]
                ?.toString() || '',
              display
            )
          : ''
      }
      ${
        qual && typeof QualGrid !== 'undefined' && (startGrid.length || !display)
          ? display
            ? QualGrid.bigHtml({
                grid: startGrid,
                race: `Next race · ${setup.name || ''}`,
                when: evQual
                  ? 'this event'
                  : qual && qual.date
                    ? new Date(qual.date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
                    : '',
                from: gridFrom,
                roundel: (slot: number) => Cars.roundel(slot, laneHue(slot))
              })
            : QualGrid.stripHtml({
                grid: startGrid,
                from: gridFrom,
                when: gridWhen,
                track: track ? track.name || '' : '',
                roundel: (slot: number) => Cars.roundel(slot, laneHue(slot))
              })
          : ''
      }
      ${rotHtml}
      ${seats && track && lanes ? laneCarsHtml() : ''}
      ${
        cuGrid
          ? OnTrack.homeHtml({
              cards: cuCards,
              drivers: allDrivers
                .filter((d: SF.Driver) => !d.retired && d.driverType !== 'virtual')
                .map((d: SF.Driver) => ({ id: d.id, name: titleOf('drivers', d), level: String(d.level || '') })),
              cars: cars.filter((c: SF.Slotcar) => !c.retired).map((c: SF.Slotcar) => ({ id: c.id, name: titleOf('slotcars', c) })),
              colour: (slot: number) => laneHue(slot),
              roundel: (slot: number, colour: string) => Cars.roundel(slot, colour),
              now: typeof performance !== 'undefined' ? performance.now() : Date.now(),
              connected: !!(timingConnectedNow() as Record<string, boolean>)[otDev],
              device: (() => {
                const d = typeof Devices !== 'undefined' ? Devices.get(otDev) : null,
                  i = d && d.info ? d.info() : { version: '', virtual: false },
                  on = !!(timingConnectedNow() as Record<string, boolean>)[otDev];
                if (otDev === 'oxigen')
                  return !on
                    ? 'oXigen dongle · not connected'
                    : i.virtual
                      ? 'Virtual oXigen dongle'
                      : `oXigen dongle${i.version ? ' · ' + i.version : ''}`;
                if (otDev === 'arcpro') return !on ? 'ARC Pro · not connected' : i.virtual ? 'Virtual ARC Pro' : i.version || 'ARC Pro';
                if (!on) return 'Control Unit · not connected';
                if (i.virtual) return 'Virtual Control Unit';
                const vi = typeof CarreraUi !== 'undefined' ? CarreraUi.link.versionInfo : null;
                return `Control Unit${vi ? ' ' + (vi.firmware / 100).toFixed(2) : ''} · ${state.settings.cuOptions && state.settings.cuOptions.link === 'ble' ? 'AppConnect' : 'PC-Unit'}`;
              })(),
              ...OnTrack.specials(),
              dev: otDev,
              levels:
                typeof CarControl !== 'undefined' ? CarControl.levelTable(state.settings).map(l => ({ key: l.key, name: l.name })) : [],
              flash: OnTrack.flashNow(),
              lock: c => OnTrack.lockOf(c, otDev),
              clash: OnTrack.clashHtml(raceOn || !!display),
              ownerOf: a => OnTrack.ownerNames(a),
              disabled: raceOn || !!display
            })
          : ''
      }
      ${fxClash.length ? FixedIds.clashHtml(fxClash, fxFree(), fxWord, raceOn || !!display) : ''}
      ${track && lanes && !cuGrid && !listed ? `${tokens || enduSingle || solo ? `<div class="hs-sub"><span class="hs-label hs-muted">${solo ? 'Solo' : 'Cars'}</span><span class="muted">${esc(laneSub)}</span></div>` : ''}<div class="hs-lanes" data-cols="${laneCols(rows.length)}" role="group" aria-label="${esc(laneSub)}">${rows.map(rowHtml).join('')}</div>${pairHtml}` : ''}
      ${track && lanes && listed ? heatPageHtml() + pairHtml : ''}
      ${mcHtml}${seatTable()}
      ${tokens ? '<p class="hint2">A Time Token Session starts with no time on any car; you add time to a car on the race screen, and can change the driver there too. Here you can already choose the driver and the car of each car slot.</p>' : ''}
      ${raceOn ? '<p class="hint2" id="raceon">A race is running. <button class="btn" id="gorace">Go to the race</button></p>' : ''}
      ${homeMsg ? `<p class="hint2 hm-msg" role="status">${esc(homeMsg)}</p>` : ''}
      ${otherIssues.length ? `<ul class="issues">${otherIssues.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${!display && !raceOn && typeof ArcUi !== 'undefined' && (otDev as string) === ArcUi.ID && ArcUi.def.connected() ? ArcUi.driveHtml() : ''}
      <div class="hm-go">${display ? waitHtml : lightsHtml}<span class="hm-grow"></span><button class="btn primary big" id="start" ${issues.length || raceOn ? 'disabled' : ''}${raceOn ? ' title="A race is still running. Open the Race tab to finish or stop it first."' : ''}>${Icons.svg('racesetups', { size: 20 })}<span>${tokens ? 'Open the session' : solo ? 'Start solo' : evPart ? 'Start ' + evPart.label.toLowerCase() : 'Start race'}</span></button></div>`
      : '<h3>Start a race</h3><p class="muted">Create a race setup in the Race Setup tab to get started, or let the setup guide walk you through it.</p><div class="row"><button type="button" class="btn primary" id="guideagain">Start the setup guide</button></div>') +
    `</section>
    <div class="hm-grid" id="homegrid" style="grid-template-columns:repeat(${grid.cols},minmax(0,1fr))">${otherCells}</div>`;
  // (2.4.0) the avatars of the drivers in the lanes: Home's list of drivers has only their names, so each driver's own picture is read once and kept while the
  // app runs; until then, and for a driver without one, the standard avatar of the lane shows
  if (api.getRecord && typeof document !== 'undefined' && document.querySelectorAll)
    document.querySelectorAll('[data-avatar-driver]').forEach(el => {
      const id = el.dataset.avatarDriver;
      if (homeAvatarCache.has(id)) return;
      homeAvatarCache.set(id, '');
      Promise.resolve(api.getRecord!('drivers', id))
        .then(d => {
          const pic = d && typeof d.avatar === 'string' ? d.avatar : ''; // (the same picture the race screen shows)
          homeAvatarCache.set(id, pic);
          // (2.4.0 review) painted into the Home that is on screen now, also when it was drawn again while the picture was read
          if (pic)
            document.querySelectorAll(`[data-avatar-driver="${CSS.escape ? CSS.escape(id) : id}"] img`).forEach(img => {
              img.src = pic;
              img.classList.add('own');
            });
        })
        .catch(() => homeAvatarCache.delete(id)); // (2.4.0 review: read again the next time)
    });
  // (2.5.0) display: the second screen only shows Home; what changes something, listens to the hardware or saves is left out below (marked !display)
  if (!display && api.homeChanged) api.homeChanged(); // (2.5.0: the second screen draws its Home again)
  if (!display && typeof mountHwDetect === 'function') mountHwDetect(); // (2.3.0: timing hardware that was plugged in)
  {
    // (2.4.0) the pill by Start race opens the drop-down of the status lights: the check before the start
    const pill = document.querySelector('[data-open-status]');
    if (pill)
      pill.onclick = (ev: MouseEvent) => {
        ev.stopPropagation();
        if (typeof MainBar !== 'undefined' && MainBar.openStatus) MainBar.openStatus();
      };
  }
  // the automatic backup (asked after the page is drawn, as below)
  if (api.autoBackupStatus && !display)
    api
      .autoBackupStatus()
      .then(st => {
        const failed = !!(st && st.on && st.ok === false);
        if (failed !== homeBackupFailed && draw === homeDraw) {
          homeBackupFailed = failed;
          if (typeof MainBar !== 'undefined' && MainBar.lights) MainBar.lights(); // (2.4.0: the Sharing light and its drop-down)
        }
      })
      .catch(() => {});
  // finished races that could not reach the shared library (asked after the page is drawn: the chip follows when the answer comes)
  if (api.libraryResults && api.libraryStatus && !display)
    api
      .libraryStatus()
      .then(st => (st && st.available ? api.libraryResults!() : null))
      .then(r => {
        const n = r && Array.isArray(r.results) ? r.results.length : 0;
        if (n !== homeLibraryWaiting && draw === homeDraw) {
          homeLibraryWaiting = n;
          if (typeof MainBar !== 'undefined' && MainBar.lights) MainBar.lights(); // (2.4.0: the Sharing light and its drop-down)
        }
      })
      .catch(() => {});

  if (keep) {
    // the field that had the cursor has it again, with the same part of the text selected (a number has no part: all of it, as when you come into it with Tab)
    const el = document.getElementById(keep.id);
    if (el && typeof el.focus === 'function') {
      el.focus();
      if (typeof keep.start === 'number' && typeof el.setSelectionRange === 'function')
        el.setSelectionRange(keep.start, typeof keep.end === 'number' ? keep.end : keep.start);
      else if (keep.type === 'number' && typeof el.select === 'function') el.select();
    }
  }
  // 1.55.0: a session of the championship is loaded: its race setup is the one on Home, its track is the track of the round, and the race that is started counts for the championship
  const loadSession = (ri: number, si: number, again = false) => {
    const c = champShown,
      r = c && c.rounds[ri],
      s = r && r.sessions[si];
    if (!s) return;
    const bad = Champ.sessionProblems(c, ri, si, { setups, tracks });
    if (bad.length) {
      state.champMsg = bad[0];
      renderHome();
      return;
    }
    state.champMsg = '';
    api
      .setSettings({
        lastSetupId: s.setup,
        champId: c.id,
        champTag: { champId: c.id, roundId: r.id, sessionId: s.id, setupId: s.setup, ...(again ? { again: true } : {}) }
      })
      .then(x => {
        state.settings = x;
        renderHome();
      });
  };
  // (the next session of the championship that is picked, loaded by itself: once for each session, so a session that cannot be loaded is not asked for again and again)
  if (champAuto && !display) {
    const key = champNow!.c.id + ':' + champAuto.ri + ':' + champAuto.si;
    if (homeChampAuto !== key) {
      homeChampAuto = key;
      loadSession(champAuto.ri, champAuto.si);
    }
  }
  const changeSessionSkip = async (ri: number, si: number, skip: boolean) => {
    if (typeof raceActive === 'function' && raceActive()) {
      state.champMsg = 'Finish or discard the active session before changing the championship order.';
      renderHome();
      return;
    }
    const c = champShown;
    if (!c) return;
    const result = Champ.skipSession(c, ri, si, { setups, sessions }, skip);
    if (result.error) {
      state.champMsg = result.error;
      renderHome();
      return;
    }
    try {
      await api.update('championships', c.id, { rounds: result.rec.rounds });
      const p = Champ.progress(result.rec, sessions),
        at = p.next,
        r = at && result.rec.rounds[at.round],
        next = r && r.sessions[at.session];
      const canLoad = at && !Champ.sessionProblems(result.rec, at.round, at.session, { setups, tracks }).length;
      state.settings = await api.setSettings({
        champId: c.id,
        champTag: canLoad ? { champId: c.id, roundId: r!.id, sessionId: next!.id, setupId: next!.setup } : null,
        ...(canLoad ? { lastSetupId: next!.setup } : {})
      });
      state.champMsg = skip ? 'Session skipped. No result or points were created.' : 'Skip undone.';
    } catch (e: unknown) {
      state.champMsg = 'Could not save the skip: ' + (e as Error).message;
    }
    renderHome();
  };
  if (cuGrid && !display) OnTrack.keepFresh(() => renderHome()); // (the cards follow the track; oXigen: a button press lights its card)
  const persist = async () => {
    state.settings = await api.setSettings({
      lastSetupId: setupId,
      assignments: cuGrid ? saved.assignments || {} : { ...(saved.assignments || {}), [setupId]: rows } // (Carrera "On the track": its cards keep their own)
    });
    renderHome();
  };
  // (the grid is saved for this computer; Customize stays open. soft: a field was left, so the drawing waits a moment.) The changes are made on the grid as it was saved last, not on the one this drawing started from.
  const cur = () => hc.latest || HG.gridOf(state.settings); // (hc.latest: a grid that is being saved right now)
  const saveGrid = async (g: SF.HomeGrid, soft?: boolean) => {
    hc.latest = g;
    try {
      state.settings = await api.setSettings({ homeGrid: g });
    } finally {
      if (hc.latest === g) hc.latest = null;
    }
    hc.open = true;
    if (!soft) {
      renderHome();
      return;
    }
    clearTimeout(hc.timer);
    hc.timer = setTimeout(homeSoftDraw, HOME_SOFT_MS);
  };
  const hv = display ? {} : view; // (the second screen: no handlers on its page)
  hv.oninput = (ev: Event & { target: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement }) => {
    const c = state.homeCustom;
    if (c) c.typing = homeFocusId(ev.target) !== '';
  }; // (typing in such a field: Home is left alone until the field is left)
  let sharedSelecting = false;
  hv.onchange = async (ev: any) => {
    // any: a change of any control of Home: an input, a select or a textarea, read by its kind
    if (sharedSelecting) return;
    if (typeof Pairing !== 'undefined' && (await Pairing.onChange(ev.target, () => renderHome()))) return; // (SlotForge Grid: a car's controller)
    if (cuGrid && (await OnTrack.onChange(ev.target, () => renderHome()))) return; // ("On the track": a card's driver, car or level)
    if (fx && FixedIds.onChange(ev.target)) return; // (another number for one of two with the same)
    if (ev.target.dataset?.ccLevel !== undefined) {
      rows[Number(ev.target.dataset.ccLevel)].level = ev.target.value; // (O8: this race's level for the driver of the row)
      persist();
      renderHome();
      return;
    }
    if (ev.target.dataset?.mcEntry !== undefined) {
      rows[Number(ev.target.dataset.mcEntry)].raceClass = ev.target.value;
      persist();
      return;
    }
    // (2.4.0) a Rival Setup picked in a lane: its virtual driver (made once), or the Virtual Rivals page to record one
    if (ev.target.dataset?.k === 'driverId' && String(ev.target.value).startsWith('rival:')) {
      const pid = ev.target.value.slice(6),
        i = Number((ev.target.closest('[data-row]') || {}).dataset?.row);
      if (pid === 'new') {
        state.tab = 'setup';
        state.setupSub = 'virtualrivals';
        return render();
      }
      const prof = rivalProfiles.find((p: SF.VirtualRivalSystem) => p.id === pid);
      if (!prof || !Number.isInteger(i) || !rows[i]) return renderHome();
      let d = allDrivers.find((x: SF.Driver) => x.driverType === 'virtual' && x.virtualRivalSystem === pid);
      if (!d) d = await api.add('drivers', { name: prof.name || 'Virtual Rival', driverType: 'virtual', virtualRivalSystem: pid });
      rows[i].driverId = d.id;
      rows[i].rivalProfileId = pid;
      rows[i].carId = '';
      persist();
      return;
    }
    const t = ev.target,
      dd = t.dataset || {};
    hc.typing = false;
    if (dd.hadd !== undefined) {
      // a card for an empty cell
      const [c, r] = String(dd.hadd).split(',').map(Number);
      if (!t.value) return;
      const g2 = HG.add(cur(), c, r, t.value);
      hc.sel = Math.max(
        0,
        g2.boards.findIndex((x: SF.HomeGridBoard) => x.c === c && x.r === r)
      );
      saveGrid(g2);
      return;
    }
    if (dd.hcell !== undefined) {
      const i = Number(dd.hcell);
      hc.sel = i;
      saveGrid(t.value ? HG.setCard(cur(), i, t.value) : HG.remove(cur(), i));
      return;
    } // (another card for a cell, or none: the card and its settings are gone)
    if (dd.hspan) {
      const g = cur(),
        b = g.boards[hc.sel];
      if (b) saveGrid(HG.setSpan(g, hc.sel, dd.hspan === 'w' ? t.value : b.w, dd.hspan === 'h' ? t.value : b.h));
      return;
    }
    if (dd.hopt) {
      const g = cur();
      if (g.boards[hc.sel])
        saveGrid(
          HG.setOpt(g, hc.sel, { [dd.hopt]: t.type === 'checkbox' ? t.checked : t.value }),
          t.type === 'text' || t.type === 'number' || t.type === 'textarea'
        );
      return;
    }
    if (ev.target.id === 'champpick') {
      const [i, k] = String(ev.target.value).split(':').map(Number);
      if (Number.isInteger(i) && Number.isInteger(k))
        loadSession(i, k, !(champNow && champNow.next && champNow.next.ri === i && champNow.next.si === k));
      return;
    }
    if (ev.target.id === 'setup') {
      state.champMsg = '';
      homeChampAuto = ''; // (a championship that is picked again loads its next session again)
      const v = String(ev.target.value);
      api
        .setSettings(v.startsWith('champ:') ? { champId: v.slice(6), champTag: null } : { lastSetupId: v, champId: null, champTag: null })
        .then(s => {
          state.settings = s;
          renderHome(); // (a championship: its next session is loaded when Home is drawn)
        });
      return;
    } // (2.4.0: a race setup is a normal race; a championship from the same list loads its next session)
    if (ev.target.dataset && ev.target.dataset.lanecar !== undefined) {
      // Swap Seats: the car of a lane (a Paddock car is linked first, as for a driver)
      const l = Number(ev.target.dataset.lanecar);
      let v = ev.target.value;
      if (v.startsWith('shared:')) {
        try {
          v = (await api.paddockLink(v.slice(7))).id;
        } catch (error: unknown) {
          Dialog.alert((error as Error).message);
          ev.target.value = laneCarIds[l] || '';
          return;
        }
        if (state.tab !== 'home' || draw !== homeDraw) return;
      }
      // (audit 2026-11) from the settings as they are now, not as this drawing read them: a second car picked before the redraw keeps the first one
      const nowCars = (state.settings.laneCars || {})[setupId],
        next = SwapSeats.laneIds(nowCars, lanes);
      next[l] = v;
      state.settings = await api.setSettings({ lastSetupId: setupId, laneCars: { ...(state.settings.laneCars || {}), [setupId]: next } });
      renderHome();
      return;
    }
    const row = ev.target.closest('[data-row]');
    if (row && ev.target.dataset.k) {
      const i = Number(row.dataset.row),
        k = ev.target.dataset.k,
        v = ev.target.value,
        r = rows[i];
      if (k === 'carId' && v.startsWith('shared:')) {
        sharedSelecting = true;
        const controls = [...view.querySelectorAll('button,select')].map(x => [x, x.disabled]);
        controls.forEach(([x]) => (x.disabled = true));
        try {
          const car = await api.paddockLink(v.slice(7));
          if (state.tab !== 'home' || draw !== homeDraw) return;
          if (!MultiClass.carsFor(r, mc, { cars: [car], drivers, teams }).some((c: SF.Slotcar) => c.id === car.id))
            throw Error('This car no longer matches the driver’s race class.');
          rows[i].carId = car.id;
          await persist();
        } catch (error: unknown) {
          Dialog.alert((error as Error).message);
          ev.target.value = r.carId || '';
        } finally {
          sharedSelecting = false;
          controls.forEach(([x, disabled]) => (x.disabled = disabled));
        }
        return;
      }
      if (k === 'teamId') {
        // a team for the row (only in a session with teams): an Endurance Race row has its starting driver from the team too
        if (!v) delete r.teamId;
        else {
          r.teamId = v;
          if (enduSingle) {
            if (!membersOf(teamOf(v)).some((d: SF.Driver) => d.id === r.driverId)) r.driverId = '';
          } // (the starting driver is chosen, or left to the rule)
        }
      } else {
        const wasRival = isRival(r);
        r[k] = v;
        if (k === 'driverId') {
          delete r.rivalProfileId;
          if (wasRival || isRival(r)) r.carId = ''; // (2.4.0: the class chosen for the lane stays, also for a rival)
        }
      }
      if (mc?.assignment === 'roster' && !MultiClass.carsFor(r, mc, { cars, drivers, teams }).some((c: SF.Slotcar) => c.id === r.carId))
        r.carId = '';
      persist();
    }
  };
  // two places of the heat plan swap: by two clicks, or by dragging one onto the other
  const swapPlaces = (from: { heat: number; lane: number }, to: { heat: number; lane: number }) => {
    if (!heatPlan) return;
    state.heatSel = null;
    const res = Heats.swap(heatPlan.schedule, from, to, heatPlan.count, lanes);
    state.heatMsg = res.error || '';
    if (res.error) {
      renderHome();
      return;
    }
    api.setSettings({ heatEdits: { ...(saved.heatEdits || {}), [setupId]: { key: heatPlan.key, schedule: res.schedule } } }).then(s => {
      state.settings = s;
      renderHome();
    });
  };
  if (listed && !display) {
    const placeOf = (t: EventTarget | null) => {
      const x = t && (t as Element).closest ? ((t as Element).closest('[data-hp]') as HTMLElement | null) : null;
      if (!x) return null;
      const [heat, lane] = x.dataset.hp!.split(':').map(Number);
      return { heat: heat!, lane: lane! };
    };
    let held: { heat: number; lane: number } | null = null;
    hv.ondragstart = (ev: DragEvent) => {
      held = placeOf(ev.target);
      if (held && ev.dataTransfer) ev.dataTransfer.setData('text/plain', `${held.heat}:${held.lane}`);
    };
    hv.ondragover = (ev: DragEvent) => {
      if (held && placeOf(ev.target)) ev.preventDefault();
    };
    hv.ondrop = (ev: DragEvent) => {
      const to = placeOf(ev.target),
        from = held;
      held = null;
      if (!from || !to) return;
      ev.preventDefault();
      if (from.heat !== to.heat || from.lane !== to.lane) swapPlaces(from, to);
    };
    hv.onkeydown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !state.heatOpen) return;
      state.heatOpen = null;
      renderHome();
    };
  }
  hv.onclick = async (ev: MouseEvent & { target: Element }) => {
    // (a click beside the open card of a driver closes it)
    if (listed && state.heatOpen && !ev.target.closest('.hp-pop') && !ev.target.closest('button')) {
      state.heatOpen = null;
      return renderHome();
    }
    if (sharedSelecting) return;
    if (typeof Pairing !== 'undefined' && (await Pairing.onClick(ev.target, () => renderHome()))) return; // (SlotForge Grid: Pair, a virtual controller)
    const fresh = () => {
      homeLists = null; // (a lock that was closed may have saved a driver)
      return renderHome();
    };
    if (cuGrid && (await OnTrack.onClick(ev.target, fresh))) return; // ("On the track": Leave out, prepare a card, a lock)
    const fxBtn = fx && ev.target.closest ? (ev.target.closest('[data-fx-row],[data-fx-use]') as HTMLElement | null) : null;
    if (fxBtn && fxBtn.dataset.fxUse !== undefined) {
      FixedIds.use(fxClash, fxFree(), fx, drivers, fxWord);
      return renderHome();
    }
    if (fxBtn) {
      // the lock of a row or of a name in a heat: open, the driver races on the number of the place; closed, on their own
      const [i, slot] = String(fxBtn.dataset.fxRow).split(':').map(Number),
        d = fxOf(rows[i!]!);
      if (!d) return;
      if (FixedIds.of(d, fx)) FixedIds.setLoose(fx, d.id, !FixedIds.isLoose(fx, d.id));
      else {
        // (a driver without a number: closing the lock saves the one they race on, unless it is somebody's)
        const n = (fxNums && fxNums[i!]) || fxSlot(slot!),
          who = n ? FixedIds.owners(drivers, fx, n) : [];
        if (!n || who.length) {
          await Dialog.alert(
            n
              ? `${fxWord} ${n} belongs to ${FixedIds.andList(who.map((x: SF.Driver) => titleOf('drivers', x)))}. Choose a number for ${titleOf('drivers', d)} in the Database (Drivers).`
              : 'Choose a controller first, then close the lock.'
          );
          return;
        }
        await api.update('drivers', d.id, { [FixedIds.KEY[fx as keyof typeof FixedIds.KEY] as string]: String(n) });
      }
      return fresh();
    }
    const b = ev.target.closest('button');
    if (!b) return;
    // (2.4.0) the class of an entry, chosen in its lane; a car without that class label is taken off the lane (in a system with driver assignments)
    if (b.dataset.mcPick !== undefined) {
      const r = rows[Number(b.dataset.mcPick)];
      if (!r) return;
      r.raceClass = b.dataset.val;
      if (
        mc?.assignment === 'roster' &&
        r.carId &&
        !MultiClass.carsFor(r, mc, { cars, drivers, teams }).some((c: SF.Slotcar) => c.id === r.carId)
      )
        r.carId = '';
      return persist();
    }
    // (2.4.0) the classes of this race become the defaults of the Multi-Class System
    if (b.dataset && b.dataset.mcCopy !== undefined && mc) {
      const sys = multiProfiles.find((p: SF.MultiClassSystem) => p.id === setup.multiClass);
      if (!sys) return;
      const keep = (sys.driverClasses || []).filter(
        (a: SF.MultiClassDriverClass) => !rows.some((r: SF.HomeLaneRow) => r.driverId === a.driverId && !isRival(r))
      );
      const add = mcRows
        .filter((r: SF.HomeLaneRow) => r.driverId && !r.absent && !isRival(r) && r.raceClass)
        .map((r: SF.HomeLaneRow) => ({ driverId: r.driverId, classId: r.raceClass }));
      await api.update('multiclasssystems', sys.id, { driverClasses: [...keep, ...add] });
      await Dialog.alert(`${add.length} ${add.length === 1 ? 'driver is' : 'drivers are'} saved as defaults in ${sys.name}.`);
      return renderHome();
    }
    if (b.dataset.paddockPick !== undefined) {
      const i = Number(b.dataset.paddockPick);
      return PaddockBrowser.pick(
        api,
        async (car: SF.Slotcar) => {
          if (state.tab !== 'home' || draw !== homeDraw) throw Error('Race setup changed. Reopen the car selector.');
          if (!MultiClass.carsFor(rows[i], mc, { cars: [car], drivers, teams }).some((c: SF.Slotcar) => c.id === car.id))
            throw Error('This car does not match the driver’s assigned race class. Choose a matching car.');
          rows[i].carId = car.id;
          await persist();
        },
        mc?.assignment === 'roster'
          ? {
              guidance: 'Only cars matching this driver’s assigned race class are shown.',
              accept: (car: SF.Slotcar, source: string) => {
                const raceClass =
                  source === 'local'
                    ? car.raceClass
                    : classDefs.find(
                        (c: SF.RaceClass) =>
                          String(c.name || '')
                            .trim()
                            .toLocaleLowerCase() ===
                          String(car.raceClass || '')
                            .trim()
                            .toLocaleLowerCase()
                      )?.id; // (2.4.0 review)
                return MultiClass.carsFor(rows[i], mc, { cars: [{ ...car, raceClass }], drivers, teams }).length > 0;
              }
            }
          : {}
      );
    }
    if (b.id === 'hmcustom') {
      hc.open = !hc.open;
      renderHome();
      return;
    }
    if (b.dataset.chst) {
      state.champHomeWhich = b.dataset.chst;
      renderHome();
      return;
    }
    if (b.dataset.chall) {
      champView.id = b.dataset.chall;
      champView.which = state.champHomeWhich === 'teams' ? 'teams' : 'drivers';
      state.resultsSub = 'champs';
      state.tab = 'database';
      state.sub = 'results';
      render();
      return;
    } // 1.56.0: the standings of the championship
    if (b.dataset.chskip || b.dataset.chrestore) {
      const [i, k] = String(b.dataset.chskip || b.dataset.chrestore)
        .split(':')
        .map(Number);
      return changeSessionSkip(i, k, !!b.dataset.chskip);
    }
    if (b.dataset.chnext && champNow && champNow.next) {
      loadSession(champNow.next.ri, champNow.next.si);
      return;
    } // (back to the session that is next, after one that was driven again)
    if (b.dataset.hgrid) {
      const [c, r] = String(b.dataset.hgrid).split(',').map(Number);
      saveGrid(HG.resize(cur(), c, r));
      return;
    } // a square of the grid picker
    if (b.dataset.hsel !== undefined) {
      hc.sel = Number(b.dataset.hsel) || 0;
      renderHome();
      return;
    } // the settings of a card
    if (b.id === 'hmdefault') {
      api.setSettings({ homeGrid: null }).then(s => {
        state.settings = s;
        hc.sel = 0;
        renderHome();
      });
      return;
    }
    if (b.dataset.car) {
      state.focusCar = b.dataset.car;
      state.tab = 'database';
      state.sub = 'slotcars';
      render();
      return;
    } // a car of the Service Due card: its card in the Database
    if (b.dataset.session) {
      state.focusSession = b.dataset.session;
      state.resultsSub = 'racing';
      state.tab = 'database';
      state.sub = 'results';
      render();
      return;
    } // a recent race: its results
    if (b.dataset.go) {
      // a shortcut
      const s = HG.SHORTCUTS.find(x => x.key === b.dataset.go);
      if (!s) return;
      if (s.key === 'live') {
        api.liveOpen();
        return;
      }
      if (s.key === 'results') state.resultsSub = 'racing';
      Object.assign(state, s.to);
      render();
      return;
    }
    if (evState && (b.dataset.evpart || b.id === 'evreset')) {
      // (one event) another part is next, or the event starts again from its first part
      if (
        b.id === 'evreset' &&
        evState.before.length &&
        !(await Dialog.confirm('Start this event over from its first part? The results so far stay in Database › Results.', {
          ok: 'Start over'
        }))
      )
        return;
      const tag =
        b.id === 'evreset'
          ? null
          : RaceEvent.choose(evState, setupId, String(b.dataset.evpart), () => globalThis.crypto?.randomUUID?.() || 'event-' + Date.now());
      state.settings = await api.setSettings({ eventTags: RaceEvent.withTag(state.settings.eventTags, setupId, tag) });
      return renderHome();
    }
    if (b.dataset && b.dataset.gridFrom && qual && track) {
      // (SlotForge Grid) the grid from the qualifying, or as entered: kept per track
      const v = b.dataset.gridFrom === 'entered' ? 'entered' : 'qual',
        next = { ...(saved.qualGrid || {}) };
      if (v === 'entered') next[track.id] = 'entered';
      else delete next[track.id];
      api.setSettings({ qualGrid: next }).then(s => {
        state.settings = s;
        renderHome();
      });
      return;
    }
    if (b.id === 'clearqual' && qual) {
      api.setSettings({ qualCleared: { ...(saved.qualCleared || {}), [track.id]: qual.id } }).then(s => {
        state.settings = s;
        renderHome();
      });
      return;
    }
    if (b.id === 'cu-choose') {
      // ("On the track") the drivers all at once: they get the controllers that are on, then the lowest free numbers
      const ids = await Dialog.pickMany(
        drivers.filter((d: SF.Driver) => !d.retired).map((d: SF.Driver) => ({ value: d.id, label: titleOf('drivers', d) })),
        { title: 'Who is racing?', chosen: OnTrack.chosenDrivers(), noun: 'driver', max: OnTrack.most(otDev) }
      );
      if (!ids || state.tab !== 'home') return;
      await OnTrack.chooseDrivers(ids);
      return renderHome();
    }
    if (b.id === 'chooserows') {
      // who races, all at once: a list to tick (a championship: its roster first; the virtual rivals last)
      const key = byTeam ? 'teamId' : 'driverId',
        rivals = allowRival
          ? rivalProfiles.filter((p: SF.VirtualRivalSystem) => !allDrivers.some((d: SF.Driver) => d.virtualRivalSystem === p.id))
          : [],
        order = (list: SF.Driver[]) => {
          if (!ch) return list;
          const rf = Champ.rosterFirst(list, ch.c, ch.ri + 1);
          return [...rf.roster, ...rf.others];
        },
        list = byTeam
          ? teams.map((t: SF.Team) => ({ value: t.id, label: titleOf('teams', t) }))
          : [
              ...order(laneDrivers.filter((d: SF.Driver) => !d.retired)).map((d: SF.Driver) => ({
                value: d.id,
                label: titleOf('drivers', d) + (d.driverType === 'virtual' ? ' · Virtual rival' : '')
              })),
              ...rivals.map((p: SF.VirtualRivalSystem) => ({ value: 'rival:' + p.id, label: `${p.name || 'Rival Setup'} · Virtual rival` }))
            ];
      const ids = await Dialog.pickMany(list, {
        title: 'Who is racing?',
        chosen: rows.map((r: SF.HomeLaneRow) => String(r[key] || '')),
        noun: byTeam ? 'team' : 'driver',
        min: 2
      });
      if (!ids || state.tab !== 'home') return;
      const made: Record<string, string> = {};
      for (const [k, id] of ids.entries())
        if (id.startsWith('rival:')) {
          const p = rivalProfiles.find((x: SF.VirtualRivalSystem) => 'rival:' + x.id === id)!,
            d = await api.add('drivers', { name: p.name || 'Virtual Rival', driverType: 'virtual', virtualRivalSystem: p.id });
          ids[k] = d.id;
          made[d.id] = p.id;
        }
      rows = HomeStats.chooseRows(rows, key, ids).map((r: SF.HomeLaneRow) =>
        made[r.driverId || ''] ? { ...r, rivalProfileId: made[r.driverId!] } : r
      );
      state.heatOpen = null;
      state.heatSel = null;
      return persist();
    }
    if (b.dataset.hpOpen !== undefined) {
      const [p, heat] = b.dataset.hpOpen.split(':').map(Number),
        now = state.heatOpen;
      state.heatOpen = now && now.setupId === setupId && now.p === p && now.heat === heat ? null : { setupId, p: p!, heat: heat! };
      return renderHome();
    }
    if (b.dataset.hpClose !== undefined) {
      state.heatOpen = null;
      return renderHome();
    }
    if (b.id === 'heatedit') {
      state.heatEdit = state.heatEdit === setupId ? '' : setupId;
      state.heatOpen = null;
      state.heatSel = null;
      state.heatMsg = '';
      return renderHome();
    }
    if (b.id === 'heatsheet' && heatPlan) {
      // the heat list as a PDF (a sheet with the driver of every lane and a place for the winner)
      const msg = document.getElementById('heatsheetmsg'),
        say = (t: string) => {
          if (msg) msg.textContent = t;
        };
      say('Making the PDF...');
      const list = Heats.planList(heatPlan.schedule, heatPlan.names, heatPlan.labels);
      api
        .exportPdf(
          Report.heatSheetHtml({
            mono: state.settings.pdfMode === 'mono',
            title: `${setup.name}: heat list`,
            subtitle: `${track ? track.name + ' · ' : ''}${heatPlan.count} ${heatPlan.count === 1 ? 'driver' : 'drivers'} · ${list.length} ${list.length === 1 ? 'heat' : 'heats'}`,
            list,
            lanes
          }),
          `${setup.name} heat list.pdf`.replace(/[\\/:*?"<>|]/g, '-')
        )
        .then(
          res => say(res.saved ? 'Saved to ' + res.path : 'Export cancelled.'),
          x => say('Could not make the PDF: ' + x.message)
        );
      return;
    }
    if (b.id === 'reshuffle' && heatPlan) {
      state.heatSel = null;
      state.heatMsg = '';
      const edits = { ...(saved.heatEdits || {}) };
      delete edits[setupId];
      api.setSettings({ heatSeeds: { ...(saved.heatSeeds || {}), [setupId]: Heats.newSeed() }, heatEdits: edits }).then(s => {
        state.settings = s;
        renderHome();
      });
      return;
    }
    if (b.id === 'resetplan' && heatPlan) {
      state.heatSel = null;
      state.heatMsg = '';
      const edits = { ...(saved.heatEdits || {}) };
      delete edits[setupId];
      api.setSettings({ heatEdits: edits }).then(s => {
        state.settings = s;
        renderHome();
      });
      return;
    }
    if (b.dataset.hp !== undefined && heatPlan) {
      // the plan is changed by clicking one place and then another one
      const [h, l] = b.dataset.hp.split(':').map(Number),
        first = state.heatSel && state.heatSel.setupId === setupId ? state.heatSel : null;
      state.heatMsg = '';
      if (!first) {
        state.heatSel = { setupId, heat: h, lane: l };
        renderHome();
        return;
      }
      state.heatSel = null;
      if (first.heat === h && first.lane === l) {
        renderHome();
        return;
      } // the same place again: let go
      swapPlaces(first, { heat: h!, lane: l! });
      return;
    }
    if (b.dataset.remove !== undefined) {
      rows.splice(Number(b.dataset.remove), 1);
      state.heatOpen = null;
      persist();
    }
    if (b.id === 'gorace') {
      state.tab = 'race';
      render();
      return;
    }
    if ((b.id === 'resumego' || b.id === 'resumesave') && resume && resume.race) {
      // the race that was interrupted comes back (paused), or is closed and checked for saving
      if (typeof raceActive === 'function' && raceActive()) return;
      // (audit 2026-11: the lanes of the race that was interrupted, so DS and plugin timing can be checked; without them Resume always said 'not connected')
      if (
        b.id === 'resumego' &&
        !(await timingReady(Math.floor(Number(resume.race.track && resume.race.track.lanes)) || (resume.race.rows || []).length))
      )
        return;
      if (typeof raceActive === 'function' && raceActive()) return; // (the answer may come after another race was started)
      state.race = {
        resources: resume.race.resources || null,
        multiclass: resume.race.multiclass || null,
        virtualRivals: resume.race.virtualRivals || [],
        setup: resume.race.setup,
        track: resume.race.track,
        rows: resume.race.rows,
        ...(resume.race.onTrack ? { onTrack: true } : {}),
        ...(resume.race.laneCars ? { laneCars: resume.race.laneCars } : {}),
        ...(resume.race.byTeam ? { byTeam: true } : {}),
        ...(resume.race.schedule ? { schedule: resume.race.schedule, ...(resume.race.labels ? { labels: resume.race.labels } : {}) } : {}),
        ...(resume.race.champ ? { champ: resume.race.champ } : {}),
        ...(resume.race.event ? { event: resume.race.event } : {}),
        resume: b.id === 'resumesave' ? { ...resume, stopNow: true } : resume
      };
      state.tab = 'race';
      render();
      return;
    }
    if (b.id === 'resumedrop') {
      if (
        !(await Dialog.confirm('Delete the race that was interrupted? Its lap results are lost. Resources already consumed remain spent.', {
          ok: 'Delete the race',
          danger: true
        }))
      )
        return;
      Promise.resolve(api.clearResume!()).then(() => renderHome());
      return;
    }
    if (b.id === 'guideagain') {
      state.settings = await api.setSettings({ setupGuide: { step: 0 } });
      return renderHome();
    }
    if (b.id === 'start') {
      if (resume?.race?.resources) {
        await Dialog.alert('Resume or discard the unfinished resource event before starting another race.');
        return;
      }
      if (issues.length) return;
      if (typeof raceActive === 'function' && raceActive()) return; // (one race at a time: the one that is running is on the Race tab)
      const asked = homeStartAsked === startKey;
      homeStartAsked = '';
      if (!tokens && !asked && !(await timingReady(lanes))) return; // (the timing hardware that was chosen is not connected: asked, and the person may go and connect it)
      if (typeof raceActive === 'function' && raceActive()) return; // (the answer may come after another race was started)
      // ("On the track") the cars as the device sees them now: a controller switched on since Home was drawn races too (2A)
      let go = cuGrid ? onTrackRows(OnTrack.homeCards(state.settings)) : rows;
      if (cuGrid && !go.length) return;
      if (fxNums) go = rows.map((r: SF.HomeLaneRow, i: number) => (fxNums[i] && !isRival(r) ? { ...r, address: fxNums[i] } : r)); // (their own controllers)
      if (enduSingle) {
        // the driver who starts for every team: the one that was chosen, else the next of the team who is not starting for another team (or one picked by lot)
        const taken = new Set(rows.map((r: SF.HomeLaneRow) => r.driverId).filter(Boolean)),
          rnd = state.rand || Math.random;
        go = rows.map((r: SF.HomeLaneRow) => {
          if (r.driverId) return r;
          const free = membersOf(teamOf(r.teamId)).filter((d: SF.Driver) => !taken.has(d.id)),
            d = free.length ? (setup.endurance.next === 'random' ? free[Math.floor(rnd() * free.length)] : free[0]) : null;
          if (d) taken.add(d.id);
          return { ...r, driverId: d ? d.id : '' };
        });
      }
      const launch = (fullTrack: SF.Track) => {
        if (state.tab !== 'home' || (typeof raceActive === 'function' && raceActive())) return;
        // (Home was drawn again while Start was pressed, for instance because a car crossed the line: Start is pressed on the new drawing)
        if (draw !== homeDraw) return startAgain(b, startKey);
        state.race = {
          carRevision: referenceRevision('slotcars'),
          ...(referenceRevision('tracks') ? { catalogueRevision: referenceRevision('tracks') } : {}),
          multiclass: mc,
          setup: evState ? RaceEvent.setupFor(rawSetup, evState.now) : rawSetup,
          ...(evState
            ? {
                event: {
                  ...RaceEvent.choose(evState, setupId, evState.now.part, () => globalThis.crypto?.randomUUID?.() || 'event-' + Date.now()),
                  parts: evState.parts
                }
              }
            : {}),
          track: fullTrack,
          rows: (solo ? go.slice(0, 1) : go).map((row: any) => ({
            // any: a lane row made into an entry of the race (RacePageState.rows wants a lane, which the race page gives it)
            ...row,
            ...(seats ? { carId: '' } : {}),
            raceClass: MultiClass.resolve(row, mc, { cars, drivers, teams })
          })),
          ...(seats ? { laneCars: laneCarIds } : {}),
          ...(cuGrid ? { onTrack: true } : {}), // ("On the track": Car N is address or controller N, and a car can join)
          virtualRivals: rivalSelection.entries,
          ...(byTeam ? { byTeam: true } : {}),
          ...(heatPlan ? { schedule: heatPlan.schedule, ...(heatPlan.labels ? { labels: heatPlan.labels } : {}) } : {}),
          ...(ch && !evPart ? { champ: ch.tag } : {}), // (the race of an event counts for the championship, its practice and qualifying do not)
          ...(startGrid.length && !heatPlan ? { grid: startGrid.map(g => g.slot) } : {}) // (the starting grid, slots in grid order: the announcer reads it out)
        };
        state.tab = 'race';
        render();
      };
      if (api.referenceDetails && referenceRevision('tracks')) {
        if (b.disabled) return;
        b.disabled = true;
        api
          .referenceDetails('tracks', [track.id], referenceRevision('tracks'))
          .then(([full]) => {
            if (!full) throw Error('This track is no longer available.');
            launch(full);
          })
          .catch(error => {
            if (draw !== homeDraw) return startAgain(b, startKey); // (the track may have changed: the new Home has the new one)
            if (state.tab === 'home' && typeof alert === 'function')
              Dialog.alert('Could not prepare the track: ' + error.message + ' Reopen Home and try again.');
          })
          .finally(() => {
            if (b.isConnected) b.disabled = false;
          });
      } else launch(track);
    }
  };

  // ---- the status chips stay true: timing hardware can be plugged in while Home is open ----
  const setChips = (more: { netError?: string }) => {
    // (2.4.0: the strip of chips is in the drop-down of the status lights now; a network that could not start is said there)
    if (more && 'netError' in more) state.raceCheckChips = { ...(state.raceCheckChips || {}), netError: more.netError };
    if (typeof MainBar !== 'undefined' && MainBar.lights) MainBar.lights();
    return state.tab === 'home';
  };
  const run = ++homeRun;
  let netError = '';
  // (the status chips follow the hardware on the race computer only; SlotForge Grid: the device links of phase 3 hook in here)
  // ---- the other cards of the grid (1.25.0). The cards that need races come when the laps are in; Rules of this race needs the names of the rule sets of the setup. ----
  const dateText = (iso: string) => {
    const d: any = iso ? new Date(iso) : null; // (isNaN of a Date: its time) // any: a Date, given to isNaN (its time)
    return d && !isNaN(d) ? d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  };
  const shortDate = (iso: string) => {
    const d: any = iso ? new Date(iso) : null; // (isNaN of a Date: its time) // any: a Date, given to isNaN (its time)
    return d && !isNaN(d) ? d.toLocaleDateString([], { day: 'numeric', month: 'short' }) : '';
  };
  const dn = (id: string) => {
      const d = drivers.find((x: SF.Driver) => x.id === id);
      return d ? titleOf('drivers', d) : '';
    },
    cn = (id: string) => {
      const c: SF.Slotcar | undefined = cars.find((x: SF.Slotcar) => x.id === id);
      return c ? titleOf('slotcars', c) : '';
    };
  const trackNameOf = (id: string) => {
    const t = tracks.find((x: SF.Track) => x.id === id);
    return t ? t.name || '(unnamed)' : '';
  };
  const others = grid.boards.filter((b: SF.HomeGridBoard) => HG.cardOf(b) !== 'start'),
    wants = (key: string) => others.some((b: SF.HomeGridBoard) => HG.cardOf(b) === key);
  const pictureCards: SF.HomePictureCard[] = [];
  const cardsHtml = (laps: SF.Lap[], lists: any, summary: any) => {
    // any: the lists the cards need, by kind (and the championship card's data); any: wire data (api.homeStatistics)
    const now = new Date(),
      last = summary ? summary.last : HomeStats.lastRace({ sessions, laps, driverName: dn }),
      out = new Map();
    const d: SF.HomeCardData = {
      fmtDate: dateText,
      fmtShort: shortDate,
      fmtDist: (m: number) => Stats.fmtDist(m, Speed.distUnitOf(state.settings)),
      trackName: track ? track.name || '' : '',
      trackId: track ? track.id : '',
      hasTrack: !!track,
      hasSetup: !!setup,
      setupName: setup ? setup.name || '' : '',
      last
    };
    const setImages = (kind: string, id: string) => {
      const r = id ? imageSets.find(x => x.id === id && x.kind === kind) : null;
      return r && r.images && typeof r.images === 'object' ? r.images : null;
    }; // (the pictures of a picture set; none when it was deleted)
    const nameIn = (list: (SF.RecordBase & { name?: string })[] | undefined, id?: string) => {
      const x = id && (list || []).find((r: SF.RecordBase) => r.id === id);
      return x ? x.name || '(unnamed)' : '';
    };
    others.forEach((b: SF.HomeGridBoard) => {
      const key = HG.cardOf(b),
        n = (o: string) => Number(HG.optionOf(b, o));
      if (HomeCards.NEEDS_RACES.includes(key) && !last) {
        out.set(key, '');
        return;
      } // (nothing raced yet: one friendly card, below)
      if (summary && Object.hasOwn(summary.cards, key)) Object.assign(d, summary.cards[key]);
      else if (key === 'record')
        d.rec = track
          ? HomeStats.recordCard({
              laps,
              sessions,
              trackId: track.id,
              driverIds: byTeam ? [] : rows.filter((r: SF.HomeLaneRow) => !r.absent).map((r: SF.HomeLaneRow) => r.driverId),
              driverName: dn,
              carName: cn
            })
          : null;
      else if (key === 'weather')
        d.images = {
          weather: setImages('weather', HG.optionOf(b, 'weatherSet')),
          conditions: setImages('conditions', HG.optionOf(b, 'condSet'))
        };
      else if (key === 'tyres') d.images = { tyres: setImages('tyres', HG.optionOf(b, 'tyreSet')) };
      else if (key === 'glance') d.glance = HomeStats.glance({ sessions, laps, tracks, driverName: dn });
      else if (key === 'recent') d.recent = HomeStats.recent({ sessions, count: n('count') });
      else if (key === 'fastest') {
        d.fastestScope = HG.optionOf(b, 'scope');
        d.fastest = HomeStats.fastestWeek({
          laps,
          sessions,
          trackId: track && track.id,
          scope: d.fastestScope,
          count: n('count'),
          now,
          driverName: dn,
          trackName: trackNameOf
        });
      } else if (key === 'records')
        d.records = HomeStats.allRecords({ laps, sessions, trackName: trackNameOf, driverName: dn, carName: cn });
      else if (key === 'top') {
        d.topPeriod = HG.optionOf(b, 'period');
        d.top = HomeStats.winners({ sessions, driverName: dn, since: d.topPeriod === 'year' ? HomeStats.yearStart(now) : null }).slice(
          0,
          n('count')
        );
      } else if (key === 'mileage') {
        d.mileage = HomeStats.mileage({
          laps,
          tracks,
          carName: cn,
          carPicture: (id: string) => {
            const c: SF.Slotcar | undefined = cars.find((x: SF.Slotcar) => x.id === id);
            return c && typeof c.picture === 'string' ? c.picture : '';
          },
          since: HG.optionOf(b, 'period') === 'year' ? HomeStats.yearStart(now) : null
        }).slice(0, n('count'));
      } else if (key === 'service') {
        // (the cars that need servicing: no races needed)
        const due = CarStats.dueList({
          cars,
          name: c => titleOf('slotcars', c),
          picture: c => (typeof c!.picture === 'string' ? c!.picture : ''),
          soon: HG.optionOf(b, 'show') === 'due' ? 0 : n('within')
        });
        d.service = due.slice(0, n('count'));
        d.serviceTotal = due.length;
        d.serviceSet = cars.filter((c: SF.Slotcar) => CarStats.intervalOf(c) > 0).length;
      } else if (key === 'bests') {
        const grid2: { driverId?: string; color: string }[] = [];
        rows.forEach((r: SF.HomeLaneRow, i: number) => {
          if (r.absent) return;
          (byTeam ? membersOf(teamOf(r.teamId)).map((m: SF.Driver) => m.id) : [r.driverId]).forEach((id: string | undefined) =>
            grid2.push({ driverId: id, color: laneHue(i) })
          );
        });
        d.bests = HomeStats.gridBests({ laps, trackId: track && track.id, grid: grid2, driverName: dn, carName: cn });
        // (2.4.0: the track record sits above the drivers of the grid)
        if (!d.rec && track)
          d.rec = HomeStats.recordCard({
            laps,
            sessions,
            trackId: track.id,
            driverIds: byTeam ? [] : rows.filter((r: SF.HomeLaneRow) => !r.absent).map((r: SF.HomeLaneRow) => r.driverId),
            driverName: dn,
            carName: cn
          });
      } else if (key === 'rules') {
        d.rules = HomeStats.rules(rawSetup, {
          typeLabel,
          distUnit: Speed.distUnitOf(state.settings),
          penalty: nameIn(lists.penaltysystems, setup && setup.penaltySystem),
          damage: nameIn(lists.damagesystems, setup && setup.damageSystem),
          fuel: nameIn(lists.fuelrules, setup && setup.fuelRules),
          weather: nameIn(lists.weathersystems, setup && setup.weather),
          safetyCar: nameIn(lists.safetycarsystems, setup && setup.safetyCar),
          pushSave: nameIn(lists.pushsavesystems, setup && setup.pushSave),
          tyreWear: nameIn(lists.tyrewearsystems, setup && setup.tyreWear),
          tyreWearHere:
            ((lists.tyrewearsystems || []).find((x: any) => setup && x.id === setup.tyreWear) || {})[setup && setup.sessionType] === 'on' // any: a Tyre Wear System, read by the kind of the session
        }) as [string, string][]; // (homestats.ts, set r7, gives the rules as any[][] until it is typed)
      }
      // (2.4.0) the new cards: worked out here when there is no summary of the main process
      const gridIds = byTeam
        ? []
        : rows
            .filter((r: SF.HomeLaneRow) => !r.absent)
            .map((r: SF.HomeLaneRow) => r.driverId)
            .filter(Boolean);
      if (!summary || !Object.hasOwn(summary.cards, key)) {
        if (key === 'glance') d.glanceWeeks = HomeStats.racesPerWeek(sessions, now, 12);
        else if (key === 'form')
          d.form = HomeStats.gridForm({ sessions, driverIds: gridIds, count: 10, driverName: dn }) as SF.HomeCardData['form'];
        // (form, h2h: homestats.ts, set r7, gives the drivers' ids as unknown until it is typed)
        else if (key === 'h2h') d.h2h = HomeStats.headToHead({ sessions, driverIds: gridIds, driverName: dn }) as SF.HomeCardData['h2h'];
        else if (key === 'milestones') d.milestones = HomeStats.milestones({ sessions, driverIds: gridIds, driverName: dn, cars: [] });
        else if (key === 'heats') d.heats = HomeStats.heatStandings({ sessions, count: n('count'), driverName: dn });
      }
      if (key === 'milestones') {
        // (the cars on the grid: their laps are kept with the car)
        const carIds = [
          ...new Set(
            rows
              .filter((r: SF.HomeLaneRow) => !r.absent)
              .map((r: SF.HomeLaneRow) => r.carId)
              .filter(Boolean)
          )
        ];
        const carMs = HomeStats.milestones({
          sessions: [],
          driverIds: [],
          cars: carIds
            .map(id => cars.find((c: SF.Slotcar) => c.id === id))
            .filter(Boolean)
            .map(c => ({ id: c.id, name: titleOf('slotcars', c), laps: CarStats.lapsDriven(c) }))
        });
        d.milestones = HomeStats.sortMilestones([...(d.milestones || []), ...carMs]);
      }
      if (key === 'champ') d.champ = lists.champ || null;
      if ((key === 'controllers' || key === 'device') && typeof Pairing !== 'undefined') d.digital = Pairing.status(state.settings, lanes); // (SlotForge Grid)
      // the lanes of the grid: the colour of every driver, in lane order (the cards of the grid draw them)
      d.laneOf = {};
      rows.forEach((r: SF.HomeLaneRow, i: number) => {
        if (!r.absent && r.driverId && !(r.driverId in d.laneOf!)) d.laneOf![r.driverId] = { lane: i + 1, color: laneHue(i) };
      });
      d.laneColor = (i: number) => laneHue(i);
      d.avatarOf = (id: string) =>
        homeAvatarCache.get(id) || (d.laneOf![id] && typeof Avatars !== 'undefined' ? Avatars.forLane(null, d.laneOf![id].lane - 1) : ''); // (2.5.3: the picture of a driver, as in the lanes: their own, else the helmet of their lane)
      d.now = now;
      if (referenceRevision('slotcars') && ['mileage', 'service'].includes(key) && HG.optionOf(b, 'pics'))
        pictureCards.push({ key, data: { ...d }, board: b });
      out.set(key, HomeCards.html(key, d, b));
    });
    if (!last) {
      const first = others.find((b: SF.HomeGridBoard) => HomeCards.NEEDS_RACES.includes(HG.cardOf(b)));
      if (first) out.set(HG.cardOf(first), HomeCards.empty());
    } // (the first of them says what will show up)
    return out;
  };
  let allLaps: SF.Lap[] = [],
    summary = null;
  if (api.homeStatistics && !others.some((b: SF.HomeGridBoard) => HomeCards.NEEDS_RACES.includes(HG.cardOf(b))))
    summary = { last: null, cards: {} };
  else if (api.homeStatistics) {
    const grid2: { driverId: string; color: string }[] = [];
    rows.forEach((r: SF.HomeLaneRow, i: number) => {
      if (!r.absent)
        (byTeam ? membersOf(teamOf(r.teamId)).map((m: SF.Driver) => m.id) : [r.driverId]).forEach((id: string | undefined) =>
          grid2.push({ driverId: id || '', color: laneHue(i) })
        );
    });
    try {
      summary = await api.homeStatistics({
        trackId: track?.id || '',
        driverIds: byTeam ? [] : rows.filter((r: SF.HomeLaneRow) => !r.absent).map((r: SF.HomeLaneRow) => r.driverId || ''),
        grid: grid2,
        now: new Date().toISOString(),
        boards: others
          .filter((b: SF.HomeGridBoard) =>
            [
              'record',
              'glance',
              'recent',
              'fastest',
              'records',
              'top',
              'mileage',
              'bests',
              'lanes',
              'form',
              'h2h',
              'milestones',
              'heats'
            ].includes(HG.cardOf(b))
          )
          .map((b: SF.HomeGridBoard) => ({
            key: HG.cardOf(b),
            count: Math.min(20, Math.max(1, Number(HG.optionOf(b, 'count')) || 5)),
            period: HG.optionOf(b, 'period') === 'year' ? 'year' : 'all',
            scope: HG.optionOf(b, 'scope') === 'all' ? 'all' : 'track'
          }))
      });
    } catch (error) {
      if (run === homeRun && draw === homeDraw && state.tab === 'home')
        for (const b of others) {
          const el = document.getElementById('hmc-' + HG.cardOf(b));
          if (el) el.innerHTML = '<p class="muted">Could not load Home statistics. Reopen Home to retry.</p>';
        }
      return;
    }
  } else
    try {
      homeLaps = homeLaps || Promise.resolve(api.list('laps'));
      allLaps = await homeLaps;
    } catch (x) {
      homeLaps = null;
      allLaps = [];
    }
  const lists: any = {}; // any: the lists the cards need, by kind, and the championship card's data
  if (api.referenceDetails && referenceRevision('imagesets')) {
    const ids = [
      ...new Set(
        others
          .flatMap((b: SF.HomeGridBoard) =>
            HG.cardOf(b) === 'weather'
              ? [HG.optionOf(b, 'weatherSet'), HG.optionOf(b, 'condSet')]
              : HG.cardOf(b) === 'tyres'
                ? [HG.optionOf(b, 'tyreSet')]
                : []
          )
          .filter((id: unknown) => imageSets.some(s => s.id === id))
      )
    ];
    if (ids.length)
      try {
        const selected = await api.referenceDetails('imagesets', ids, referenceRevision('imagesets'));
        for (const row of selected.filter(Boolean)) {
          const index = imageSets.findIndex(s => s.id === row.id);
          imageSets[index] = row;
        }
      } catch {
        /* A changed/deleted optional image set keeps the drawn fallback until refreshed. */
      }
  }
  if (wants('rules') && setup)
    await Promise.all(
      (
        [
          'penaltysystems',
          'damagesystems',
          'fuelrules',
          'weathersystems',
          'tyrewearsystems',
          'safetycarsystems',
          'pushsavesystems'
        ] satisfies SF.Entity[]
      ).map(async e => {
        try {
          lists[e] = await api.list(e);
        } catch (x) {
          lists[e] = [];
        }
      })
    );
  if (wants('champ') && champs.length) {
    const c = champShown || champs[champs.length - 1];
    let cs = sessions;
    if (api.homeSessions)
      try {
        cs = await api.homeSessions({ trackId: '', champId: c.id });
      } catch {
        cs = [];
      }
    try {
      lists.champ = {
        c,
        p: Champ.progress(c, cs),
        st: ChampPts.standings(c, cs, {
          drivers: drivers.map((x: SF.Driver) => ({ id: x.id, name: titleOf('drivers', x) })),
          teams: teams.map((x: SF.Team) => ({ id: x.id, name: titleOf('teams', x) })),
          setups
        }),
        next: (() => {
          const p = Champ.progress(c, cs);
          if (!p.next) return null;
          const r = c.rounds[p.next.round];
          const tr = r && tracks.find((t: SF.Track) => t.id === r.track);
          return {
            label: Champ.roundLabel(c, p.next.round),
            track: tr ? tr.name || '' : '',
            date: r && r.date ? Champ.dateOf(r.date) || r.date : ''
          };
        })()
      };
    } catch {
      lists.champ = null;
    }
  }
  if (run !== homeRun || draw !== homeDraw || state.tab !== 'home') return;
  cardsHtml(Array.isArray(allLaps) ? allLaps : [], lists, summary).forEach((html, key) => {
    const el = document.getElementById('hmc-' + key);
    if (el) el.innerHTML = html;
  });
  if (pictureCards.length && api.cataloguePicture) {
    const ids = [
        ...new Set(pictureCards.flatMap(c => (c.data[c.key as 'mileage' | 'service'] || []).map((r: { carId?: string }) => r.carId)))
      ],
      pictures = new Map();
    let next = 0;
    const current = () => run === homeRun && draw === homeDraw && state.tab === 'home';
    await Promise.all(
      Array.from({ length: Math.min(4, ids.length) }, async () => {
        while (current() && next < ids.length) {
          const id = ids[next++];
          try {
            // (each row has a carId: mileage's are the lap's carId, and dueList is given the catalogue's cars (SF.Slotcar, id: string); its
            // carId is optional only because CarStatsCar also stands for a car that is not saved yet)
            pictures.set(id, await api.cataloguePicture!('slotcars', id!, referenceRevision('slotcars')));
          } catch {
            /* A missing/stale optional picture must not block Home. */
          }
        }
      })
    );
    if (!current()) return;
    for (const c of pictureCards) {
      for (const row of c.data[c.key as 'mileage' | 'service'] || []) row.picture = pictures.get(row.carId) || '';
      const el = document.getElementById('hmc-' + c.key);
      if (el) el.innerHTML = HomeCards.html(c.key, c.data, c.board);
    }
  }
  if (state.settings.netOn && api.netStatus) {
    // a network that was switched on but could not start gets a red light
    try {
      const st = await api.netStatus();
      if (run === homeRun && st && st.error) {
        netError = st.error;
        setChips({ netError });
      }
    } catch (x) {
      /* the chip stays as the setting says */
    }
  }
}
