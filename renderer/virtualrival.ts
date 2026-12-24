// Recorded opponents run on the race clock, never through physical lane input.
// (SlotForge Grid, phase 7) the ghost car is a rival too (impact study §13): a car SlotForge drives, not a person. It is never classified, earns
// no points and makes no records. Without hardware it laps on the race clock at its pace; on oXigen it is a controller's car at a minimum speed
// SlotForge sets (oxigenlink.ts), on Carrera the ghost car 7 at the speed programmed on the Control Unit, or a driver address under host throttle
// (carrerarace.ts). Its formats: Beat the Ghost (a lap faster than the ghost beats it), Pacer (it laps at a set pace for the field) and the smart
// ghost (its pace follows the drivers' best lap, a little at a time between laps). A ghost whose speed Grid cannot set (devicefacts.ts ghostSpeed:
// the Carrera ghost car 7) is not a smart one: it is raced as Beat the Ghost, against the laps it really drives (measuredPace: the median of its last
// MEASURED clean laps, so one wobble of its own changes nothing; before its first clean lap no lap is judged).
const VirtualRivalLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): VirtualRival is set on it
  const copy = (x: unknown) => JSON.parse(JSON.stringify(x)),
    text = (x?: string | null) => String(x || '').slice(0, 160),
    num = (v: unknown, d: number, min: number, max: number) =>
      Number.isFinite(Number(v)) && v !== '' ? Math.max(min, Math.min(max, Number(v))) : d;
  const MAX_LAPS = 100000;
  function clean(v: any = {}): SF.VirtualRivalProfile {
    // any: parsed JSON, checked below (a Rival Setup as saved or typed in, checked field by field)
    return {
      name: text(v.name) || 'Virtual Rival',
      trackId: text(v.trackId),
      trackName: text(v.trackName),
      laneLength: num(v.laneLength, 0, 0, 100000),
      sourceId: text(v.sourceId),
      sourceDriverId: text(v.sourceDriverId),
      sourceHeat: text(v.sourceHeat),
      sourceName: text(v.sourceName),
      carName: text(v.carName),
      recording: (Array.isArray(v.recording) ? v.recording : [])
        .slice(0, MAX_LAPS)
        .filter((l: { time: number } | null) => l && Number.isFinite(l.time) && l.time >= 1 && l.time <= 86400000)
        .map((l: { time: number; lap?: unknown; pit?: unknown; invalid?: unknown }) => ({
          time: l.time,
          lap: Math.max(1, Math.floor(Number(l.lap) || 1)),
          pit: l.pit === true,
          invalid: l.invalid === true
        })),
      from: Math.floor(num(v.from, 1, 1, MAX_LAPS)),
      to: Math.floor(num(v.to, MAX_LAPS, 1, MAX_LAPS)),
      includePits: v.includePits === true,
      speed: num(v.speed, 100, 80, 120),
      end: ['finish', 'repeat', 'reference'].includes(v.end) ? v.end : 'finish',
      reference: num(v.reference, 8.5, 0.1, 3600),
      mode: v.mode === 'competitor' && !v.ghost ? 'competitor' : 'comparison',
      canFinish: v.canFinish === true && !v.ghost,
      ...(v.ghost ? { ghost: cleanGhost(v.ghost) } : {})
    };
  }
  // ---- (phase 7) the ghost car ----
  const GHOST_ID = 'ghost',
    GHOST_FORMATS = ['beat', 'pacer', 'smart'],
    // the kinds of race (as the race runs them) that can have a ghost: not heats, endurance or Time Tokens (they swap cars and drivers)
    GHOST_TYPES = ['practice', 'qualifying', 'race', 'timed'],
    GHOST_STEP = 0.05, // the smart ghost's pace changes at most this much a lap
    MEASURED = 5, // the clean laps a ghost with its own speed is measured by
    SPEED_STEP = 0.15; // a ghost's speed changes at most this much a lap (and at least one step)
  const GHOST_WORDS: Record<string, string> = { beat: 'Beat the Ghost', pacer: 'Pacer', smart: 'Smart ghost' };
  function cleanGhost(v: any): SF.GhostSettings {
    // any: the ghost settings as saved with a race (checked field by field)
    const drive = ['oxigen', 'cu', 'throttle', 'arcpro'].includes(v?.drive) ? v.drive : 'virtual',
      cu = drive === 'throttle',
      arc = drive === 'arcpro'; // (ARC Pro: a car ID 1-6 the powerbase drives, power 1-63; a low speed by default: a lost link does not stop it)
    return {
      format: GHOST_FORMATS.includes(v?.format) ? v.format : 'pacer',
      lapMs: Math.round(num(v?.lapMs, 8000, 1000, 600000)),
      pct: num(v?.pct, 100, 80, 150),
      drive,
      id: Math.floor(num(v?.id, cu || arc ? 6 : 8, 1, cu || arc ? 6 : 39)),
      safe: Math.floor(num(v?.safe, cu ? 8 : arc ? 20 : 64, 1, cu ? 15 : arc ? 63 : 127)),
      // (ghost speed level) the Carrera ghost car 7: the trigger step it was taught at (missing: not known), and what its laps taught on this track
      ...(drive === 'cu' && GL() && GL()!.levelOf(v?.level) !== null ? { level: GL()!.levelOf(v.level)! } : {}),
      ...(drive === 'cu' && GL() && Array.isArray(v?.learned) && v.learned.length
        ? { learned: GL()!.cleanEntry({ levels: v.learned }).levels }
        : {})
    };
  }
  const GL = () => (root.GhostLevel || (typeof module !== 'undefined' ? require!('./ghostlevel.js') : null)) as typeof GhostLevelLib | null;
  /** the ghost of a race setup as the race runs it (Solo, Endurance and a race by time already made what they are raced as), on the timing
   * device in use (devicefacts.ts ghost: what it can drive; '' or none: a virtual one). null: no ghost */
  function ghostOptions(setup: any, device?: string | null): SF.GhostSettings | null {
    // any: a race setup (its Ghost car fields are read by name)
    const s = setup || {};
    if (!GHOST_FORMATS.includes(s.ghost) || !GHOST_TYPES.includes(s.sessionType) || s.endurance || s.ofType === 'endurance') return null;
    const DF: typeof DeviceFactsLib = root.DeviceFacts || require!('./devicefacts.js'),
      facts = DF.of(device, s),
      how = s.ghostCar !== 'virtual' ? facts.ghost : 'virtual',
      drive = { minspeed: 'oxigen', address: s.ghostCu === 'throttle' ? 'throttle' : 'cu', power: 'arcpro', virtual: 'virtual' }[how];
    const given = (v: unknown) => (v === '' || v === null || v === undefined ? undefined : Number(v));
    return cleanGhost({
      format: s.ghost === 'smart' && how !== 'virtual' && !facts.ghostSpeed ? 'beat' : s.ghost,
      lapMs: given(s.ghostLap) === undefined ? undefined : given(s.ghostLap)! * 1000,
      pct: given(s.ghostPct),
      drive,
      id: given(drive === 'throttle' ? s.ghostSlot : drive === 'arcpro' ? s.ghostArcId : s.ghostId),
      safe: given(drive === 'throttle' ? s.ghostThrottle : drive === 'arcpro' ? s.ghostArcSafe : s.ghostSafe),
      level: s.ghostLevelKnown === 'off' ? null : given(s.ghostLevel) // (Not sure: no level)
    });
  }
  /** what drives the ghost, in words */
  const ghostCarName = (g: SF.GhostSettings) =>
    GHOST_WORDS[g.format] +
    (g.drive === 'oxigen'
      ? ' · controller ' + g.id
      : g.drive === 'cu'
        ? ' · Carrera ghost car (7)'
        : g.drive === 'throttle'
          ? ' · Carrera car ' + g.id + ' (host throttle)'
          : g.drive === 'arcpro'
            ? ' · ARC Pro car ID ' + g.id
            : ' · virtual');
  /** the ghost as a rival of the race (never on the grid, never classified) */
  function ghostEntry(g: SF.GhostSettings): SF.VirtualRivalEntry {
    const ghost = cleanGhost(g);
    return {
      driverId: GHOST_ID,
      driverName: 'Ghost car',
      nickname: '',
      callsign: '',
      avatar: '',
      flag: '',
      profileId: '',
      profile: clean({ name: 'Ghost car', carName: ghostCarName(ghost), mode: 'comparison', ghost })
    };
  }
  /** what a device binding is given to drive the ghost of a race (SF.GhostHook; race.ts gives it as ctx.ghost): null when the race has no ghost
   * on a device. On the Carrera ghost car (7) the speed is the Control Unit's: the race names the level to program (ghostlevel.ts), once when
   * the advice is ready (3 clean laps of this session at the level it has now) and again only when its level changes (advice: told the advice
   * each time it is said) */
  function ghostHook(
    eng: () => any, // any: the race engine (its ghost, ghostLap and ghostDeslot come from attach below)
    now: () => number,
    notice: (text: string) => void,
    advice?: (r: NonNullable<ReturnType<typeof GhostLevelLib.ofRace>>) => void
  ): SF.GhostHook | null {
    const g = eng()?.ghost?.settings as SF.GhostSettings | undefined;
    if (!g || g.drive === 'virtual') return null;
    let said = '';
    return {
      drive: g.drive,
      address: g.drive === 'cu' ? 7 : g.id,
      lap(at: number, measuredMs?: number) {
        const r = eng()?.ghostLap ? eng().ghostLap(at, measuredMs) : null;
        const L = GL();
        if (r && g.drive === 'cu' && L) {
          const a = L.ofRace(g, eng()?.events, g.lapMs), // (the level for the lap the setup asks for)
            k = L.keyOf(a);
          if (a && k && k !== said && a.here >= L.MIN_LAPS) {
            said = k;
            if (advice) advice(a);
            else notice(L.noticeText(a)); // (a screen that draws the notice itself says it there, not twice)
          }
        }
        return r;
      },
      speed: () => (eng()?.ghost ? eng().ghost.speed() : 0),
      deslot(off: boolean) {
        if (eng()?.ghostDeslot) eng().ghostDeslot(off, now());
        if (off) notice('Ghost car: it left the slot and stands. Put it back on the track: it drives on by itself.');
      }
    };
  }
  /** the speed of a ghost after a lap: its speed times how much slower than the target it was, at most SPEED_STEP (one step at least) a lap,
   * never above its safe ceiling. A lap time is about the inverse of the speed */
  function nextSpeed(speed: number, lapMs: number, targetMs: number, safe: number) {
    if (!(lapMs > 0) || !(targetMs > 0)) return speed;
    const want = (speed * lapMs) / targetMs,
      step = Math.max(1, Math.round(speed * SPEED_STEP));
    return Math.max(1, Math.min(safe, Math.round(Math.max(speed - step, Math.min(speed + step, want)))));
  }
  /** the smart ghost's next pace: the drivers' best lap × pct, reached at most GHOST_STEP a lap from the pace before (best: null before a lap) */
  function smartPace(prev: number, best: number | null, pct: number) {
    if (best === null || !(best > 0)) return prev;
    const want = (best * pct) / 100,
      step = prev * GHOST_STEP;
    return Math.round(Math.max(prev - step, Math.min(prev + step, want)));
  }
  /** the pace of a ghost with its own speed, from its clean laps (oldest first): the median of the last MEASURED; 0 before the first */
  function measuredPace(clean: number[]) {
    const l = clean.slice(-MEASURED).sort((a, b) => a - b);
    return l.length ? Math.round((l[(l.length - 1) >> 1] + l[l.length >> 1]) / 2) : 0;
  }
  const sequence = (v: unknown) => {
    const p = clean(v);
    return p.recording
      .filter(l => !l.invalid && (p.includePits || !l.pit) && l.lap >= p.from && l.lap <= p.to)
      .map(l => ({ ...l, time: (l.time * 100) / p.speed }));
  };
  function capture(session: any, laps: SF.LapFields[] | null | undefined, driverId: string, heat: string | number | null | undefined) {
    // any: a saved session, or nothing (read as {} then)
    const s = session || {},
      rows = (laps || [])
        .filter(
          (l: SF.LapFields) =>
            l.sessionId === s.id &&
            l.driverId === driverId &&
            !l.virtualRival &&
            (heat === undefined || String(l.heat || '') === String(heat))
        )
        .sort((a: SF.LapFields, b: SF.LapFields) => Number(a.lapNumber) - Number(b.lapNumber));
    const who =
      (s.heatResults || [])
        .find((h: SF.HeatResult) => String(h.heat) === String(heat))
        ?.rows?.find((x: SF.Standing) => x.driverId === driverId) ||
      (s.standings || []).find((x: SF.Standing) => x.driverId === driverId) ||
      {};
    return {
      sourceId: s.id,
      sourceDriverId: driverId,
      sourceHeat: heat == null ? '' : String(heat),
      sourceName: who.driverName || '',
      trackId: s.trackId || '',
      trackName: s.trackName || '',
      carName: who.carName || '',
      from: 1,
      to: rows.reduce((n: number, l: SF.LapFields) => Math.max(n, Number(l.lapNumber) || 1), 1),
      recording: rows.map((l: SF.LapFields) => ({
        lap: Number(l.lapNumber) || 1,
        time: l.time,
        pit: !!l.pit,
        invalid: !!(l.invalid || l.redFlag || l.tooSlow || l.noPersonalBest || l.noTrackRecord)
      }))
    };
  }
  function issues(profile: unknown, trackId?: string) {
    const p = clean(profile);
    if (p.ghost) return []; // (the ghost has no recording and no track of its own)
    return [
      !p.trackId ? 'Choose a saved recording with a track.' : '',
      trackId && p.trackId !== trackId ? 'This replay belongs to a different track.' : '',
      p.from > p.to ? 'The first lap must not be later than the last lap.' : '',
      !sequence(p).length ? 'Choose a range with at least one eligible lap.' : ''
    ].filter(Boolean);
  }
  // Legacy lists contain driver IDs; new entries may override the driver's
  // default replay for this race setup without changing the database driver.
  const selection = (raw: string | { driverId?: string; profileId?: string } | null | undefined) =>
    typeof raw === 'string' ? { driverId: raw, profileId: '' } : { driverId: text(raw?.driverId), profileId: text(raw?.profileId) };
  function entries(ids: unknown, drivers: SF.Driver[], profiles: SF.VirtualRivalSystem[], trackId?: string) {
    const out: SF.VirtualRivalEntry[] = [],
      errors = [];
    const seen = new Set(),
      list = Array.isArray(ids) ? ids : [];
    if (list.length > 8) errors.push('Choose at most eight virtual drivers.');
    list
      .slice(0, 8)
      .map(selection)
      .forEach(({ driverId: id, profileId }) => {
        if (seen.has(id)) {
          errors.push('Choose each virtual driver only once.');
          return;
        }
        seen.add(id);
        const d = drivers.find((x: SF.Driver) => x.id === id),
          p = d && profiles.find((x: SF.VirtualRivalSystem) => x.id === (profileId || d.virtualRivalSystem));
        if (!d || d.driverType !== 'virtual') {
          errors.push('Choose a virtual driver from the database.');
          return;
        }
        if (!p) {
          errors.push((d.name || 'Virtual driver') + ' needs a saved Rival Setup.');
          return;
        }
        const bad = issues(p, trackId);
        if (bad.length) {
          errors.push(...bad.map(x => (d.name || 'Virtual driver') + ': ' + x));
          return;
        }
        out.push({
          driverId: d.id,
          driverName: d.name || 'Virtual Rival',
          nickname: d.nickname || '',
          callsign: d.callsign || '',
          avatar: d.avatar || '',
          flag: d.flag || '',
          profileId: p.id,
          profile: clean(p)
        });
      });
    return { entries: out, errors };
  }
  const isDriver = (row: { driverId?: string } | null | undefined, drivers: SF.Driver[]) =>
    drivers.some((d: SF.Driver) => d.id === row?.driverId && d.driverType === 'virtual');
  function gridEntries(rows: SF.HomeLaneRow[], drivers: SF.Driver[], profiles: SF.VirtualRivalSystem[], trackId?: string) {
    const result = entries(
      rows
        .filter((r: SF.HomeLaneRow) => !r.absent && isDriver(r, drivers))
        .map((r: SF.HomeLaneRow) => ({ driverId: r.driverId, profileId: r.rivalProfileId || '' })),
      drivers,
      profiles,
      trackId
    );
    return { ...result, entries: result.entries.map(e => ({ ...e, grid: true })) };
  }
  // Keep row/lane identity, but never construct a physical car for a replay.
  // Bound configurations are also accepted when a viewer/resume reconstructs
  // an engine whose entries have already been split. Legacy extra rivals stay valid.
  function bindGrid(entries: SF.RaceEntry[] = [], rivals: SF.VirtualRivalEntry[] = []) {
    const gridIds = new Set<string | undefined>(
      rivals.filter((e: SF.VirtualRivalEntry) => e.grid).map((e: SF.VirtualRivalEntry) => e.driverId)
    );
    const physical = entries.filter((e: SF.RaceEntry) => !gridIds.has(e.driverId));
    const virtualRivals = rivals.flatMap((e: SF.VirtualRivalEntry) => {
      if (!e.grid) return [e];
      const row = entries.find((r: SF.RaceEntry) => r.driverId === e.driverId);
      if (row) return [{ ...e, lane: row.lane, participant: row.participant }];
      return Number.isInteger(e.lane) &&
        e.lane! >= 0 &&
        e.lane! < ((typeof module !== 'undefined' ? require!('./cars.js') : root.Cars) as typeof CarsLib).MAX_CARS &&
        !physical.some((r: SF.RaceEntry) => r.lane === e.lane)
        ? [e]
        : [];
    });
    return { entries: physical, virtualRivals };
  }
  function makeCar(entry: SF.VirtualRivalEntry, i: number) {
    return {
      ...(entry.profile.ghost ? { ghost: true } : {}),
      driverId: entry.driverId,
      driverName: entry.driverName + (entry.profile.ghost ? '' : ' · Virtual'),
      nickname: entry.nickname,
      callsign: entry.callsign,
      avatar: entry.avatar,
      flag: entry.flag,
      carName: entry.profile.carName,
      carId: '',
      participant: entry.participant ?? 'rival:' + entry.driverId,
      lane:
        entry.grid &&
        Number.isInteger(entry.lane) &&
        entry.lane! >= 0 &&
        entry.lane! < ((typeof module !== 'undefined' ? require!('./cars.js') : root.Cars) as typeof CarsLib).MAX_CARS
          ? entry.lane!
          : -1 - i,
      virtualRival: true,
      comparisonOnly: entry.profile.mode !== 'competitor',
      profile: entry.profile,
      laps: [],
      bad: [],
      invalid: [],
      removed: [],
      pitLaps: [],
      pits: [],
      points: 0,
      extraMs: 0,
      specialLaps: 0,
      adjMs: 0,
      adjLaps: 0,
      adjPoints: 0,
      swapLost: 0,
      repairs: [],
      pending: [],
      served: [],
      best: null,
      total: 0,
      last: 0,
      done: false,
      dq: false,
      retired: false,
      blockAt: null,
      place: 0
    };
  }
  function attach(R: any, cfg: SF.Race['cfg']) {
    // any: a race of the engine: the rivals are set on it (rivals, syncRivals, displayStandings) and its methods wrapped
    const specs = (cfg.virtualRivals || [])
      .slice(0, 8)
      .filter((e: SF.VirtualRivalEntry | null) => e && e.profile && !issues(e.profile).length)
      .map((e: SF.VirtualRivalEntry) => ({ ...e, profile: clean(e.profile) }));
    R.rivals = specs.map(makeCar);
    // (phase 7) the ghost: its pace per lap (virtual), its speed and target (on a device), the laps the drivers beat it on
    const gk = specs.findIndex((e: SF.VirtualRivalEntry) => !!e.profile.ghost),
      G = gk >= 0 ? specs[gk].profile.ghost! : null,
      onDevice = !!G && G.drive !== 'virtual';
    const plan: number[] = [];
    const ghost = {
      target: 0,
      speed: 0,
      off: false,
      out: false,
      // (review) the lap that runs began under a flag, spans a pause or red, or had a deslot: its time says nothing of the speed
      dirty: true,
      // the length of the race log when that lap began (a flag raised and lowered within the lap is in it)
      evAt: 0,
      /** (a ghost with its own speed) its last clean laps */
      clean: [] as number[],
      beaten: new Map<number, { laps: number; driven: number; streak: boolean }>()
    };
    const ghostReset = () => {
      plan.length = 0;
      ghost.target = G ? G.lapMs : 0;
      ghost.speed = G ? Math.max(1, Math.round(G.safe * 0.6)) : 0;
      ghost.off = false;
      ghost.out = false;
      ghost.dirty = true;
      ghost.evAt = 0;
      ghost.clean = [];
      ghost.beaten.clear();
    };
    ghostReset();
    const fieldBest = () => {
      const b = (R.cars || [])
        .filter((c: SF.Car) => !c.virtualRival)
        .reduce((m: number, c: SF.Car) => (c.best !== null && c.best !== undefined && c.best > 0 ? Math.min(m, c.best) : m), Infinity);
      return Number.isFinite(b) ? b : null;
    };
    const paceAfter = (prev: number) => (G!.format === 'smart' ? smartPace(prev, fieldBest(), G!.pct) : G!.lapMs);
    const planned = (n: number) => {
      for (let k = plan.length; k <= n; k++) plan[k] = k ? paceAfter(plan[k - 1]) : paceAfter(G!.lapMs);
      return plan[n];
    };
    // the ghost's pace now: the lap it is on
    const ownSpeed = !!G && G.drive === 'cu', // (its speed is set on the Control Unit: its laps say its pace)
      ghostPace = () =>
        !G
          ? 0
          : ownSpeed
            ? measuredPace(ghost.clean) || G.lapMs
            : onDevice
              ? ghost.target
              : planned(R.rivals[gk] ? R.rivals[gk].laps.length : 0),
      /** the pace a driver's lap is judged against: 0 while the ghost has none yet */
      judgedPace = () => (ownSpeed ? measuredPace(ghost.clean) : ghostPace());
    if (!specs.length) {
      R.displayStandings = () => R.standings();
      return;
    }
    const sequences = specs.map((e: SF.VirtualRivalEntry) => sequence(e.profile));
    const next = (c: SF.VirtualRivalCar, k: number) => {
      if (k === gk) return onDevice ? null : { time: planned(c.laps.length), pit: false };
      const a = sequences[k],
        p = c.profile,
        n = c.laps.length;
      return n < a.length
        ? a[n]
        : p.end === 'repeat'
          ? a[n % a.length]
          : p.end === 'reference'
            ? { time: (p.reference * 1000 * 100) / p.speed, pit: false }
            : null;
    };
    const length = (c: SF.VirtualRivalCar) =>
      c.profile.laneLength || cfg.distance?.lanes?.[0]?.length || cfg.compare?.lanes?.[0]?.length || 0;
    const limit = (c: SF.VirtualRivalCar) => {
      if (cfg.type !== 'race') return 0;
      if (!cfg.distance) return Number(cfg.laps) || 0;
      const laps = Number(cfg.distance.distance) / length(c);
      return Number.isFinite(laps) && laps > 0
        ? Math.max(1, cfg.distance.round === 'nearest' ? Math.round(laps + 1e-6) : Math.ceil(laps - 1e-6))
        : 0;
    };
    const timed =
      cfg.type === 'timed' || cfg.type === 'qualifying' || (cfg.type === 'practice' && cfg.practiceBy === 'time')
        ? Number(cfg.duration) * 60000
        : cfg.distance
          ? Number(cfg.distance.max) * 60000
          : 0;
    // Only elapsed race time is authoritative. The profile is frozen in cfg;
    // restore and remote viewers can reconstruct exactly without wall-clock drift.
    const home = (c: SF.VirtualRivalCar) => (limit(c) > 0 && c.laps.length >= limit(c)) || (timed > 0 && c.total >= timed);
    const lapRule = cfg.type === 'race' && cfg.endRule === 'lap';
    R.syncRivals = (elapsed: number, allowFinish = false) => {
      const el = Math.max(0, Number(elapsed) || 0);
      let finishAt = Infinity;
      R.rivals.forEach((c: SF.VirtualRivalCar, k: number) => {
        if (k === gk && onDevice) return; // (its laps come from the device: R.ghostLap)
        // (also: the winner's finish was heard after this rival had driven on past it. It is driven again, up to its first line after that)
        if (el < c.total || (lapRule && !c.done && R.leadInMs !== null && c.total >= R.leadInMs)) {
          R.rivals[k] = c = makeCar(specs[k], k);
        }
        let n;
        while (!c.done && (n = next(c, k)) && c.total + n.time <= el + 1e-7 && c.laps.length < MAX_LAPS) {
          c.total += n.time;
          c.laps.push(n.time);
          c.bad.push(false);
          if (n.pit) c.pitLaps.push(c.laps.length - 1);
          else c.best = c.best === null ? n.time : Math.min(c.best, n.time);
          c.last = R.t0 + c.total;
          if (home(c) || (lapRule && R.leadInMs !== null && c.total >= R.leadInMs)) c.done = true;
        }
        if (!next(c, k) || c.laps.length >= MAX_LAPS) c.done = true;
        // (asked of every rival, not only of one that finishes now: after a restore a rival may have finished before the race could be told)
        if (home(c) && !c.comparisonOnly && c.profile.canFinish && (cfg.endRule === 'leader' || (lapRule && R.leadInMs === null)))
          finishAt = Math.min(finishAt, c.total);
      });
      if (lapRule) {
        if (allowFinish && Number.isFinite(finishAt) && R.status === 'running') {
          R.flagByRival(R.t0 + finishAt);
          R.syncRivals(el, false); // (the other rivals finish their lap too)
        }
      } else if (allowFinish && Number.isFinite(finishAt) && R.status === 'running' && R.finishByRival) {
        if (finishAt < el) R.syncRivals(finishAt, false);
        R.finishByRival(R.t0 + finishAt);
      }
    };
    const tick = R.tick,
      cross = R.cross,
      start = R.start,
      pause = R.pause,
      stop = R.stop,
      snapshot = R.snapshot,
      restore = R.restore;
    const logGhost = (type: string, i: number, t: number, data: Record<string, unknown>) => {
      if (R.logEvent) R.logEvent(type, i, t, data);
    };
    // the ghost goes in when the race is over (the audio's ghostin)
    const ghostIn = (t: number) => {
      if (!G || !ghost.out || R.status === 'running' || R.status === 'paused') return;
      ghost.out = false;
      logGhost('ghost-in', -1, t, { format: G.format });
    };
    // a lap of a driver faster than the ghost's pace beats it (Beat the Ghost, smart ghost): counted, and said when a run of beaten laps begins
    const beat = (i: number, n: number, pace: number, t: number) => {
      const c = R.cars[i];
      if (!G || G.format === 'pacer' || !(pace > 0) || !c || c.virtualRival || c.laps.length !== n + 1) return;
      const lap = c.laps[n],
        b = ghost.beaten.get(i) || { laps: 0, driven: 0, streak: false };
      ghost.beaten.set(i, b);
      b.driven++;
      const valid = lap > 0 && !(c.bad || [])[n] && !(c.invalid || []).includes(n) && !(c.pitLaps || []).includes(n);
      const won = valid && lap < pace;
      if (won) {
        b.laps++;
        if (!b.streak) logGhost('ghost-beaten', i, t, { lapMs: lap, ghostMs: pace, laps: b.laps });
        b.streak = true;
      } else b.streak = false;
      // (SlotForge Grid) on the car too, so every screen has it (liveshare.ts): beaten of driven, and the last 20 laps as 1 (beaten) and 0
      c.ghostBeat = { laps: b.laps, driven: b.driven, recent: ((c.ghostBeat ? c.ghostBeat.recent : '') + (won ? '1' : '0')).slice(-20) };
    };
    R.start = (t: number): false | void => {
      if (start(t) === false) return false;
      R.rivals = specs.map(makeCar);
      if (G) {
        ghostReset();
        ghost.out = true;
        logGhost('ghost-out', -1, t, { format: G.format, drive: G.drive });
      }
    };
    R.tick = (t: number) => {
      if (R.status === 'running') R.syncRivals(R.elapsed(t), true);
      tick(t);
      ghostIn(t);
    };
    R.cross = (i: number, t: number, o: unknown) => {
      if (R.status === 'running') R.syncRivals(R.elapsed(t), true);
      const n = R.cars[i] ? R.cars[i].laps.length : 0,
        pace = judgedPace(),
        r = cross(i, t, o);
      beat(i, n, pace, t);
      ghostIn(t);
      return r;
    };
    R.pause = (t: number) => {
      if (R.status === 'running') R.syncRivals(R.elapsed(t), true);
      ghost.dirty = true; // (a pause or red in the ghost's lap: its time is not a clean lap)
      pause(t);
    };
    R.stop = (t: number) => {
      if (R.status === 'running') R.syncRivals(R.elapsed(t), false);
      stop(t);
      ghostIn(t);
    };
    // ---- (phase 7) the ghost on a device (race.ts gives these to the device binding as ctx.ghost) ----
    R.ghost = G
      ? {
          settings: G,
          /** its pace now (ms) */
          pace: ghostPace,
          /** the speed it should drive at now (oXigen minimum speed, Carrera throttle): 0 when the race is not running, under a red flag, or
           * after a deslot. Never during the start lights (the race is not running then), never above its safe ceiling */
          speed: () => (!onDevice || R.status !== 'running' || R.flag === 'red' || ghost.off ? 0 : ghost.speed),
          /** the laps each driver beat it on: [{ i, laps, driven }] */
          beaten: () => [...ghost.beaten].map(([i, b]) => ({ i, laps: b.laps, driven: b.driven }))
        }
      : null;
    // a crossing of the ghost on the device: its first one after the start starts its clock; then a lap (the device's time, else the race clock's),
    // its next speed (closer to the target) and its next target (the smart ghost follows the drivers)
    R.ghostLap = (t: number, measuredMs?: number): { lapMs: number; targetMs: number } | null => {
      if (!G || !onDevice || R.status !== 'running') return null;
      const c = R.rivals[gk],
        el = R.elapsed(t);
      // (review) the next lap starts clean only on green, on the track, with nothing in the log since (ghostlevel.ts cleanLaps has the same idea)
      const lapStarts = () => {
        ghost.dirty = !!R.flag || ghost.off;
        ghost.evAt = (R.events || []).length;
      };
      if (!c.started) {
        c.started = true;
        c.total = el;
        c.last = t;
        lapStarts();
        return null;
      }
      const lapMs = Math.round(Number(measuredMs) > 0 ? Number(measuredMs) : el - c.total);
      if (!(lapMs > 0)) return null;
      const spoiled =
        ghost.dirty ||
        !!R.flag ||
        ghost.off ||
        (R.events || []).slice(ghost.evAt).some((e: { type?: string }) => e && (e.type === 'raceflag' || e.type === 'ghost-deslot'));
      const targetMs = ghost.target;
      c.total = el;
      c.last = t;
      c.laps.push(lapMs);
      c.bad.push(false);
      c.best = c.best === null ? lapMs : Math.min(c.best, lapMs);
      if (ownSpeed && !spoiled) ghost.clean = [...ghost.clean, lapMs].slice(-MEASURED);
      if (!ownSpeed && !spoiled) ghost.speed = nextSpeed(ghost.speed, lapMs, targetMs, G.safe); // (a spoiled lap holds the speed)
      ghost.target = paceAfter(targetMs);
      logGhost('ghost-lap', -1, t, {
        lapMs,
        targetMs,
        speed: G.drive === 'cu' ? null : ghost.speed,
        ...(spoiled ? { held: true } : {}),
        ...(ownSpeed ? { level: G.level ?? null, paceMs: ghostPace() } : {}) // (the level it ran at, so its laps teach the level-to-lap relation; ghostlevel.ts)
      });
      lapStarts();
      return { lapMs, targetMs };
    };
    // the ghost left the slot (it stands until it is back) or is back
    R.ghostDeslot = (off: boolean, t: number) => {
      if (!G || !onDevice || ghost.off === off) return;
      ghost.off = off;
      if (off) ghost.dirty = true;
      logGhost(off ? 'ghost-deslot' : 'ghost-ontrack', -1, t, {});
    };
    R.ghostSummary = () => {
      if (!G) return null;
      const c = R.rivals[gk];
      return {
        format: G.format,
        drive: G.drive,
        lapMs: G.lapMs,
        pct: G.pct,
        laps: c ? c.laps.length : 0,
        best: c ? c.best : null,
        beaten: [...ghost.beaten]
          .filter(([i]) => R.cars[i])
          .map(([i, b]) => ({ driverId: R.cars[i].driverId || '', driverName: R.cars[i].driverName || '', laps: b.laps, driven: b.driven }))
      };
    };
    // (review) crash recovery: the ghost's state goes into the snapshot, the device ghost's laps too (they come from the device, not the clock)
    R.snapshot = (t: number) => {
      const snap = snapshot(t);
      if (G && snap) {
        const c = R.rivals[gk];
        snap.ghost = {
          target: ghost.target,
          speed: ghost.speed,
          off: ghost.off,
          out: ghost.out,
          ...(ownSpeed ? { clean: ghost.clean.slice() } : {}),
          beaten: [...ghost.beaten].map(([i, b]) => [i, { ...b }]),
          ...(onDevice && c
            ? { laps: c.laps.slice(), total: c.total, started: !!c.started, best: c.best, last: c.last, done: !!c.done }
            : {})
        };
      }
      return snap;
    };
    const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);
    function restoreGhost(x: any) {
      // any: the ghost part of a parsed snapshot, checked field by field
      if (!G || !x || typeof x !== 'object') return;
      ghost.target = num(x.target, ghost.target);
      ghost.speed = Math.max(0, num(x.speed, ghost.speed));
      ghost.off = !!x.off;
      ghost.out = !!x.out;
      ghost.dirty = true; // (the first lap after the recovery spans the gap)
      ghost.evAt = (R.events || []).length;
      ghost.clean = (Array.isArray(x.clean) ? x.clean : []).map(Number).filter((v: number) => v > 0).slice(-MEASURED); // prettier-ignore
      ghost.beaten.clear();
      if (Array.isArray(x.beaten))
        for (const e of x.beaten)
          if (Array.isArray(e) && Number.isInteger(e[0]) && e[1] && typeof e[1] === 'object')
            ghost.beaten.set(e[0], { laps: num(e[1].laps, 0), driven: num(e[1].driven, 0), streak: !!e[1].streak });
      const c = R.rivals[gk];
      if (onDevice && c && Array.isArray(x.laps)) {
        c.laps = x.laps.filter((v: unknown) => Number(v) > 0).map(Number);
        c.bad = c.laps.map(() => false);
        c.total = num(x.total, 0);
        c.started = !!x.started;
        c.best = x.best === null || x.best === undefined ? null : num(x.best, 0) || null;
        c.last = num(x.last, 0);
        c.done = !!x.done;
      }
    }
    R.restore = (s: unknown) => {
      const ok = restore(s);
      if (ok) {
        restoreGhost((s as { ghost?: unknown } | null)?.ghost);
        R.syncRivals(R.elapsed(R.status === 'paused' ? R.pausedAt : R.endAt), false);
      }
      return ok;
    };
    R.displayStandings = () => classify(R, R.standings());
  }
  function classify(R: any, physical: SF.RivalStandingRow[]) {
    // any: a race of the engine with its rivals (attach adds them to it)
    if (!R.rivals?.length) return physical;
    const best = R.type === 'practice' || R.type === 'qualifying',
      all = physical.concat(R.rivals.map((car: SF.RivalStandingCar, i: number) => ({ car, index: -1 - i, pos: 0, gap: '' }))),
      comp = all.filter((x: SF.RivalStandingRow) => !x.car.comparisonOnly);
    const laps = (c: SF.RivalStandingCar) => R.lapsOf(c),
      time = (c: SF.RivalStandingCar) => R.timeOf(c),
      sum = (c: SF.RivalStandingCar, n: number) =>
        c.laps.slice(0, n).reduce((a: number, b: number) => a + b, 0) +
        (c.total - c.laps.reduce((a: number, b: number) => a + b, 0)) +
        time(c) -
        c.total;
    // Preserve physical order (including sector/review decisions). Virtual rivals
    // are inserted using the same lap/time or best-lap measure.
    const ds = R.cfg.distance || R.cfg.compare,
      progress = (c: SF.RivalStandingCar) =>
        ds
          ? laps(c) *
            (c.virtualRival
              ? (c as SF.VirtualRivalCar).profile.laneLength || ds.lanes?.[0]?.length || 0
              : ds.lanes?.find((l: { lane: number; length?: number }) => l.lane === c.lane)?.length || 0)
          : laps(c);
    const compare = (a: SF.RivalStandingRow, b: SF.RivalStandingRow) =>
      Number(!!a.car.dq) - Number(!!b.car.dq) ||
      Number(!!a.car.retired) - Number(!!b.car.retired) ||
      (best ? (a.car.best ?? Infinity) - (b.car.best ?? Infinity) : progress(b.car) - progress(a.car) || time(a.car) - time(b.car));
    const sorted = physical.slice();
    for (const x of comp.filter((x: SF.RivalStandingRow) => x.car.virtualRival)) {
      let i = sorted.findIndex((y: SF.RivalStandingRow) => compare(x, y) < 0);
      if (i < 0) i = sorted.length;
      sorted.splice(i, 0, x);
    }
    const lead = sorted[0]?.car;
    const gapMs = (c: SF.RivalStandingCar) =>
      !best && !ds && lead && c !== lead && c.laps.length && !c.dq && !c.retired
        ? Math.max(0, sum(c, c.laps.length) - sum(lead, c.laps.length))
        : null;
    const gap = (c: SF.RivalStandingCar) =>
      c.dq
        ? 'DQ'
        : c.retired
          ? 'Out'
          : !lead || c === lead
            ? ''
            : best
              ? c.best === null || lead.best === null
                ? ''
                : '+' + fmt(Math.max(0, c.best - lead.best))
              : ds
                ? '+' + Math.max(0, progress(lead) - progress(c)).toFixed(1) + ' m'
                : c.laps.length
                  ? '+' + fmt(gapMs(c))
                  : '';
    // If the physical leader is unchanged, retain the engine's precise gap
    // calculations, including distance interpolation and review adjustments.
    return sorted
      .map((x: SF.RivalStandingRow, i: number): SF.RivalStandingRow => ({
        ...x,
        pos: i + 1,
        physicalPos: x.car.virtualRival ? null : x.pos,
        gapMs: !x.car.virtualRival && lead === physical[0]?.car ? null : gapMs(x.car),
        gap: !x.car.virtualRival && lead === physical[0]?.car ? x.gap : gap(x.car)
      }))
      .concat(
        all
          .filter((x: SF.RivalStandingRow) => x.car.comparisonOnly)
          .map((x: SF.RivalStandingRow) => ({ ...x, pos: '—', gapMs: gapMs(x.car), gap: gap(x.car) }))
      );
  }
  const fmt = (n: any) => {
    // any: a time in ms (gapMs gives null for none, which is never written)
    let m = Math.floor(n / 60000),
      s = ((n % 60000) / 1000).toFixed(3);
    if (Number(s) >= 60) {
      m += 1;
      s = '0.000';
    }
    return m ? m + ':' + s.padStart(6, '0') : s;
  }; // (59.9996 s is 1:00.000, as RaceEngine.fmtTime)
  function summary(R: any, details = true) {
    // any: a race of the engine with its rivals
    return R.displayStandings()
      .filter((x: { car: { virtualRival?: unknown } }) => x.car.virtualRival)
      .map((x: { pos: number | string; gap: string; car: SF.VirtualRivalCar }) => ({
        pos: x.pos,
        lane: x.car.lane,
        driverId: x.car.driverId,
        driverName: x.car.driverName,
        carName: x.car.carName,
        virtualRival: true,
        ...(x.car.ghost ? { ghost: true } : {}),
        comparisonOnly: x.car.comparisonOnly,
        laps: x.car.laps.length,
        best: x.car.best,
        total: x.car.total,
        gap: x.gap,
        ...(details ? { profile: copy(x.car.profile), lapTimes: x.car.laps.slice(), pitLaps: x.car.pitLaps.slice() } : {})
      }));
  }
  function savedStandings(session: any) {
    // any: a saved session: its rival classification is read as it is
    if (!session.rivalClassification?.length) return session.standings || [];
    return session.rivalClassification
      .map((row: { virtualRival?: boolean; physicalPos?: number | null; pos: number | string; driverId?: string }) => {
        const source = (row.virtualRival ? session.virtualRivals : session.standings) || [];
        const result = source.find((x: SF.Standing) =>
          !row.virtualRival && row.physicalPos != null ? x.pos === row.physicalPos : x.driverId === row.driverId
        );
        return result ? { ...result, pos: row.pos, physicalPos: row.virtualRival ? null : result.pos } : null;
      })
      .filter(Boolean);
  }
  function historyHtml(session: any) {
    // any: a saved session: its rival classification and rivals are read as they are
    const escape = (s: string | number | null | undefined) =>
      String(s ?? '').replace(
        /[&<>"']/g,
        c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
      );
    const rows = session.rivalClassification?.length
      ? savedStandings(session)
      : (session.virtualRivals || []).flatMap((x: SF.Standing & { rivals?: SF.Standing[] }) =>
          x.rivals ? x.rivals.map((r: SF.Standing) => ({ ...r, heat: x.heat })) : x
        );
    if (!rows.length) return '';
    const g = session.ghost,
      onlyGhost = rows.every((x: { ghost?: boolean }) => x.ghost);
    // (phase 7) the ghost: its format and pace, and the laps each driver beat it on
    const ghostLine = g
      ? `<p class="vr-ghost"><b>${escape(GHOST_WORDS[g.format] || 'Ghost car')}</b> · ${
          g.format === 'smart' ? escape(g.pct) + ' % of the best lap' : escape(fmt(g.lapMs)) + ' s a lap'
        }${(g.beaten || [])
          .map(
            (b: { driverName: string; laps: number; driven: number }) =>
              ` · ${escape(b.driverName)} beat it on ${b.laps} of ${b.driven} laps`
          )
          .join('')}</p>`
      : '';
    return (
      '<section class="vr-live-summary"><h4>' +
      (session.rivalClassification?.length ? 'Race classification including virtual rivals' : onlyGhost ? 'Ghost car' : 'Virtual rivals') +
      '</h4>' +
      ghostLine +
      '<p class="muted">' +
      (onlyGhost
        ? 'The ghost car is driven by SlotForge: it earns no records, mileage or points.'
        : 'Virtual rivals earn no physical records, mileage, heat or championship points. Physical-field standings remain separate.') +
      '</p><div class="wrap"><table class="fields"><tr><th>Driver</th><th>Classification</th><th>Laps</th><th>Best lap</th><th>Total time</th></tr>' +
      rows
        .map(
          (x: any) =>
            // any: a row of the rivals' history, read as it is and written as text
            `<tr><td>${escape(x.driverName)}${x.heat ? ' · Heat ' + escape(x.heat) : ''}</td><td>${x.ghost ? 'Ghost' : x.comparisonOnly ? 'Comparison' : escape(x.pos)}</td><td>${escape(x.laps)}</td><td>${x.best == null ? '–' : fmt(x.best)}</td><td>${fmt(x.total + (x.penalty || 0) + (x.adjMs || 0))}</td></tr>`
        )
        .join('') +
      '</table></div></section>'
    );
  }
  const api = {
    selection,
    clean,
    sequence,
    capture,
    issues,
    entries,
    isDriver,
    gridEntries,
    bindGrid,
    attach,
    classify,
    summary,
    savedStandings,
    historyHtml,
    MAX_LAPS,
    GHOST_ID,
    GHOST_WORDS,
    cleanGhost,
    ghostOptions,
    ghostEntry,
    ghostHook,
    nextSpeed,
    smartPace,
    measuredPace
  };
  root.VirtualRival = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var VirtualRival: typeof VirtualRivalLib;
