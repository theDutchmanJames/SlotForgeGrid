// The extra figures of Results and Records (average and median lap, consistency, speed, distance, pit stops, penalty points) and the columns the tables can show.
// Pure: it only works out numbers and text, so it can be tested without a screen. The screen (database.js) and the PDF (report.js) both use it.
//
// What the figures mean:
//  - A lap counts for the lap figures (average, median, consistency, speed) when it is a valid lap: not invalid, not too slow, not driven after the time was up,
//    and not the lap in which the car stood in the pits (that lap holds the pit stop, so it would spoil the average).
//  - Consistency is how much the valid laps vary: the standard deviation of their times. Lower is steadier.
//  - Distance is what the car drove: every lap that counts (also a pit lap) times the length of the lane it drove in.
//  - Average speed is that distance on the valid laps divided by their time. The scale speed is the same speed at full size (times the scale of the car, or else of the track).
//  - A lap saved without its lane (older sessions) is measured on the track length.
const StatsLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): the other modules are read from it and Stats is set on it
  const E = typeof module !== 'undefined' ? require!('./engine.js') : root.RaceEngine;
  const Sp = typeof module !== 'undefined' ? require!('./speed.js') : root.Speed;
  // (SlotForge Grid: the device incidents; read when needed: index.html loads incidents.js after this file)
  const Inc = (): typeof IncidentsLib | undefined => (typeof module !== 'undefined' ? require!('./incidents.js') : root.Incidents);
  // (SlotForge Grid, O12/O15: the trigger and the lane changes; read when needed, devicestats.js is loaded after this file)
  const DSt = (): typeof DeviceStatsLib | undefined => (typeof module !== 'undefined' ? require!('./devicestats.js') : root.DeviceStats);
  const Wx = typeof module !== 'undefined' ? require!('./weather.js') : root.Wx; // the names and the colours of the tyres (the tyre stints)

  // ---- the columns ----
  // key, label, and whether it is shown until the person turns it off (on). Sessions: the table of a finished race, practice, qualifying or heat race.
  const SESSION_COLUMNS = [
    { key: 'pos', label: 'Pos', on: true },
    { key: 'driver', label: 'Driver', on: true },
    { key: 'team', label: 'Team', on: true, note: 'only when the race had teams' },
    { key: 'car', label: 'Car', on: true },
    { key: 'laps', label: 'Laps', on: true },
    { key: 'points', label: 'Points', on: true, note: 'only in a race that is decided on points' },
    { key: 'result', label: 'Result', on: true, note: 'only in a heat race with its own scoring' },
    { key: 'final', label: 'Final', on: true, note: 'only in a heat race with finals' },
    { key: 'best', label: 'Best lap', on: true },
    { key: 'total', label: 'Total time', on: true, note: 'not in a heat race' },
    { key: 'avg', label: 'Average lap', on: true },
    { key: 'median', label: 'Median lap', on: false },
    { key: 'spread', label: 'Consistency', on: true },
    { key: 'speed', label: 'Average speed', on: true },
    { key: 'scalespeed', label: 'Average scale speed', on: false },
    {
      key: 'topspeed',
      label: 'Top speed',
      on: true,
      note: 'only with a speed trap (Scalextric Pro, the track’s Lap timing): the highest speed at the line, as a real car'
    },
    { key: 'distance', label: 'Distance', on: false },
    { key: 'pits', label: 'Pit stops', on: true, note: 'only when the race had fuel or pit stops' },
    { key: 'pittime', label: 'Pit time', on: true, note: 'only when the race had fuel or pit stops' },
    { key: 'penalty', label: 'Penalty points', on: true, note: 'only with a penalty system' },
    { key: 'tyres', label: 'Tyres', on: true, note: 'only when the race had tyre wear: the tyre at the flag' },
    {
      key: 'incidents',
      label: 'Controller incidents',
      on: true,
      note: 'only with a digital timing device: deslots, resets, link drops, speed limits …'
    },
    // (SlotForge Grid) the sector bests a result saved (Standing.sectors, renderer/sectortimes.ts: the Carrera Check Lanes)
    { key: 'sectors', label: 'Best sectors', on: true, note: 'only when the race had sector times: the best time in every sector' },
    { key: 'theoretical', label: 'Theoretical best lap', on: true, note: 'only when the race had sector times: the best sectors added up' },
    // (SlotForge Grid, O12, O15) what the oXigen controllers reported (Standing.trigger, Standing.lanes; devicestats.ts); Carrera reports neither
    {
      key: 'trigger',
      label: 'Trigger use',
      on: true,
      note: 'only with oXigen controllers: the mean trigger, the share at full trigger and the lifts a lap'
    },
    { key: 'lanechanges', label: 'Lane changes', on: true, note: 'only with oXigen controllers: the presses, and per lap' }
  ];
  // A stint of a Time Token Session (one driver, one car, one paid time)
  const STINT_COLUMNS = [
    { key: 'driver', label: 'Driver', on: true },
    { key: 'car', label: 'Car', on: true },
    { key: 'lane', label: 'Car number', on: true },
    { key: 'bought', label: 'Time bought', on: true },
    { key: 'laps', label: 'Laps', on: true },
    { key: 'late', label: 'Late laps', on: true },
    { key: 'best', label: 'Best lap', on: true },
    { key: 'total', label: 'Total time', on: true },
    { key: 'avg', label: 'Average lap', on: true },
    { key: 'median', label: 'Median lap', on: false },
    { key: 'spread', label: 'Consistency', on: false },
    { key: 'speed', label: 'Average speed', on: true },
    { key: 'scalespeed', label: 'Average scale speed', on: false },
    { key: 'distance', label: 'Distance', on: false }
  ];
  // The track records and personal bests
  const RECORD_COLUMNS = [
    { key: 'track', label: 'Track', on: true },
    { key: 'driver', label: 'Driver', on: true },
    { key: 'time', label: 'Lap time', on: true },
    { key: 'car', label: 'Car', on: true },
    { key: 'speed', label: 'Average speed', on: true },
    { key: 'scalespeed', label: 'Average scale speed', on: false },
    { key: 'session', label: 'Session', on: true },
    { key: 'lane', label: 'Car number', on: false },
    { key: 'lapno', label: 'Lap number', on: false },
    { key: 'date', label: 'Set on', on: true }
  ];
  // the columns that are worked out from the laps and the saved figures (the rest the screen already had)
  const FIGURE_KEYS = [
    'avg',
    'median',
    'spread',
    'speed',
    'scalespeed',
    'topspeed',
    'distance',
    'pits',
    'pittime',
    'penalty',
    'tyres',
    'incidents',
    'sectors',
    'theoretical',
    'trigger',
    'lanechanges'
  ];

  // A session that was raced in heats: a heat-based race, or an Endurance Race that was raced heat by heat (1.9.0; its heats are saved the same way)
  const heated = (session: { sessionType?: string; heatResults?: unknown } | null | undefined) =>
    !!session && (session.sessionType === 'heats' || (session.sessionType === 'endurance' && Array.isArray(session.heatResults)));

  // ---- the winner ----
  // Who gets the trophy: the first of a race, a timed race or a heat race (practice and qualifying have fastest laps, not winners; a car that was disqualified or out is not a winner).
  const WINNER_TYPES: (string | undefined)[] = ['race', 'timed', 'heats', 'endurance'];
  const isWinner = (session: { sessionType?: string } | null | undefined, row: SF.Standing | null | undefined) =>
    !!session &&
    !!row &&
    WINNER_TYPES.includes(session.sessionType) &&
    Number(row.pos) === 1 &&
    !row.dq &&
    !row.retired &&
    Number(row.laps) > 0;
  // the first of a heat (or final) in the summary of the heats: those rows have no dq or retired
  const isHeatWinner = (session: { sessionType?: string; heatResults?: unknown } | null | undefined, row: SF.Standing | null | undefined) =>
    !!session && !!row && heated(session) && Number(row.pos) === 1 && Number(row.laps) > 0;

  // ---- the time of a heat (a result by total race time) ----
  // The text for the line of a heat in the summary of the heats: ", 1:02.345" for a car that finished, ", 1:03.100 estimated, not finished" for a car that did not (when the setup estimates), ", not finished" otherwise.
  // Only for a session that was counted by time (resultBy 'time'); a result row of a heat has fin (did it finish), tm (the time) and est (the time is an estimate).
  const heatTimeText = (session: SF.Session | null | undefined, row: SF.Standing | null | undefined) => {
    if (!session || session.resultBy !== 'time' || !row || row.fin === undefined) return '';
    if (row.fin) return row.tm === null || row.tm === undefined ? '' : ', ' + E.fmtTime(row.tm);
    return row.est && row.tm !== null && row.tm !== undefined ? `, ${E.fmtTime(row.tm)} estimated, not finished` : ', not finished';
  };

  // ---- what the Race Director adjusted ----
  // In the review of a race the Race Director can add or take off race time, laps and championship points of a driver. A result row (or a car of the engine) has them as adjMs, adjLaps and adjPoints.
  // The text for it: "−1 lap, +5 s, +3 pts" (laps, then time, then points; what is zero is left out; nothing adjusted gives '').
  // What Balance of Power did to a car in a race (a result row has it as bopNote, such as "hindered 20% (from the start to lap 12)"): the text to show with the name, or ''
  const bopText = (x: SF.Standing | null | undefined) => (x && x.bopNote ? 'Balance of Power: ' + x.bopNote : '');
  // What the tyres did to a car in a race with a weather system (a result row has it as tyreNote, such as "Wet tyres after lap 9, 2 penalty points for the tyres after lap 11")
  const tyreText = (x: SF.Standing | null | undefined) => (x && x.tyreNote ? 'Tyres: ' + x.tyreNote : '');
  // everything that was done to a car on top of the race, to show with its name
  // What the damage did to a car in a race with a Damage System (a result row has it as damageNote)
  const damageText = (x: SF.Standing | null | undefined) => (x && x.damageNote ? 'Damage: ' + x.damageNote : '');
  // why a car is out of the results, as it is shown after its name: disqualified, or retired (out of fuel, or too much damage); '' for a car that is not out
  // What the failures did to a car in a race with Car Failures (a result row has it as failureNote), 1.44.0
  const failureText = (x: SF.Standing | null | undefined) => (x && x.failureNote ? 'Failures: ' + x.failureNote : '');
  const outText = (x: SF.Standing | null | undefined) =>
    !x
      ? ''
      : x.dq
        ? x.damageOut === 'dq'
          ? 'disqualified, too much damage'
          : x.failureOut === 'dq'
            ? 'disqualified by a failure'
            : 'disqualified'
        : x.retired
          ? x.damageOut
            ? 'retired, too much damage'
            : x.failureOut
              ? 'retired by a failure'
              : 'retired, out of fuel'
          : '';
  // (SlotForge Grid, Carrera) a car that hopped in during the race: the lap it joined
  const joinedText = (x: SF.Standing | null | undefined) =>
    x && Number(x.joinedLap) > 0 ? `joined lap ${x.joinedLap}${x.unclassified ? ', not classified' : ''}` : '';
  const notesText = (x: SF.Standing | null | undefined) =>
    [joinedText(x), bopText(x), tyreText(x), damageText(x), failureText(x)].filter(Boolean).join('; ');
  // 1.66.0: the sector a car that did not finish was last seen in (the Race Director gave it in the review): "sector 3", or "sector 3 (Hairpin)" when the sector has a name; '' for a car that has none
  const sectorText = (x: SF.Standing | null | undefined) =>
    x && Number(x.sector) >= 1 ? `sector ${x.sector}${x.sectorName ? ` (${x.sectorName})` : ''}` : '';
  // what the weather did in a race or heat (a session or heat result has it as weatherNote, such as "Cloudy from lap 8, rain from lap 10"), or ''
  const weatherText = (x: { weatherNote?: string } | null | undefined) => (x && x.weatherNote ? 'Weather: ' + x.weatherNote : '');
  const adjustedText = (x: { adjLaps?: number; adjMs?: number; adjPoints?: number } | null | undefined) => {
    if (!x) return '';
    const part = (v: number | undefined, one: string, many: string, show?: (a: number) => number) => {
      const n = Number(v) || 0;
      if (!n) return '';
      const a = Math.abs(n);
      return (n < 0 ? '\u2212' : '+') + (show ? show(a) : a) + ' ' + (a === 1 ? one : many);
    };
    return [
      part(x.adjLaps, 'lap', 'laps'),
      part(x.adjMs, 's', 's', (ms: number) => Number((ms / 1000).toFixed(3))),
      part(x.adjPoints, 'pt', 'pts')
    ]
      .filter(Boolean)
      .join(', ');
  };

  // ---- the figures ----
  const clean = (l: SF.LapFields) => !(l.invalid || l.tooSlow || l.late);
  const sum = (a: number[]) => a.reduce((x: number, y: number) => x + y, 0);
  const mean = (a: number[]) => (a.length ? sum(a) / a.length : null);
  const median = (a: number[]) => {
    if (!a.length) return null;
    const s = [...a].sort((x, y) => x - y),
      m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  // Population deviation describes the eligible laps actually driven, not an
  // estimate of a larger population. Shared by saved statistics and live results.
  const consistency = (values: unknown) => {
    const a = (Array.isArray(values) ? values : []).filter(n => Number.isFinite(n) && n > 0);
    if (a.length < 2) return null;
    const m = mean(a);
    return Math.sqrt(sum(a.map(x => (x - m!) * (x - m!))) / a.length);
  };
  // the length in metres of the lane of one lap (lane: 1 = lane 1); without a lane the track length
  function lapLength(track: Partial<SF.Track> | null | undefined, lap: SF.LapFields | null | undefined) {
    const lane = Math.round(Number(lap && lap.lane));
    if (lane >= 1) return Sp.laneLength(track || {}, lane - 1);
    const len = Number(track && track.length);
    return len > 0 ? len : Sp.laneLength(track || {}, 0);
  }
  const factorOf = (track: Partial<SF.Track> | null | undefined, carScale?: string) =>
    Sp.scaleFactor(carScale) || Sp.scaleFactor(track && track.scale) || null;

  // The figures of the laps of one driver in one session. laps: lap rows; track: the track of the session; carScale: the scale of the car ("1:32") if known.
  function figures(laps: SF.LapFields[] | null | undefined, track: Partial<SF.Track> | null | undefined, carScale?: string) {
    const list = (laps || []).filter((l: SF.LapFields) => Number.isFinite(Number(l.time)) && Number(l.time) > 0);
    const valid = list.filter((l: SF.LapFields) => clean(l) && !l.pit),
      times = valid.map((l: SF.LapFields) => Number(l.time));
    let dist = 0,
      haveDist = false,
      ms = 0,
      vdist = 0;
    for (const l of list.filter(clean)) {
      const len = lapLength(track, l);
      if (len > 0) {
        dist += len;
        haveDist = true;
      }
    }
    for (const l of valid) {
      const len = lapLength(track, l);
      if (len > 0) {
        vdist += len;
        ms += Number(l.time);
      }
    }
    const speed = ms > 0 ? (vdist / (ms / 1000)) * 3.6 : null,
      f = factorOf(track, carScale);
    return {
      count: valid.length,
      avg: mean(times),
      median: median(times),
      spread: consistency(times),
      distance: haveDist ? dist : null,
      speed,
      scalespeed: speed !== null && f ? speed * f : null
    };
  }
  // The figures of every row of the standings of a session: figures of the laps, plus the pit stops and penalty points that were saved with the session.
  // laps: the lap rows of that session; tracks / cars: the lists of tracks and slotcars (to find the length and the scale).
  // the laps that belong to a row of the standings: a driver's own laps, or all the laps of a team that raced as a team (1.8.0: the laps of every driver who drove for it)
  const ownLaps = (x: SF.Standing, laps: SF.LapFields[] | null | undefined) =>
    (laps || []).filter((l: SF.LapFields) => (x.asTeam ? !!x.teamId && l.teamId === x.teamId : l.driverId === x.driverId));
  function forSession(
    session: any, // any: a saved session: its rows' tyres and its rules snapshot are read as they are
    laps: SF.LapFields[] | null | undefined,
    tracks: SF.Track[] | null | undefined,
    cars: SF.Slotcar[] | null | undefined
  ) {
    const track = (tracks || []).find((t: SF.Track) => t.id === session.trackId) || {};
    // Group once in original lap order. A team row and an individual row can
    // legitimately include the same lap; they use separate lookup maps.
    const drivers = new Map(),
      teams = new Map(),
      cache = new Map();
    const add = (map: Map<unknown, SF.LapFields[]>, key: unknown, lap: SF.LapFields) => {
      let group = map.get(key);
      if (!group) {
        group = [];
        map.set(key, group);
      }
      group.push(lap);
    };
    for (const lap of laps || []) {
      if (lap.sessionId !== undefined && lap.sessionId !== session.id) continue;
      add(drivers, lap.driverId, lap);
      if (lap.teamId) add(teams, lap.teamId, lap);
    }
    const empty: SF.LapFields[] = [];
    return (session.standings || []).map((x: any) => {
      // any: a row of the standings: its saved tyres are read as they are
      const car = (cars || []).find((c: SF.Slotcar) => c.id === x.carId);
      const mine = (x.asTeam ? teams.get(x.teamId) : drivers.get(x.driverId)) || empty;
      let scales = cache.get(mine);
      if (!scales) {
        scales = new Map();
        cache.set(mine, scales);
      }
      const scale = car && car.scale;
      if (!scales.has(scale)) scales.set(scale, figures(mine, track, scale));
      const stint = x.tyres?.stints?.at(-1),
        rules = stint?.heat ? session.heatResults?.find((h: SF.HeatResult) => h.heat === stint.heat)?.rulesSnapshot : session.rulesSnapshot;
      const tyre = Wx?.withTyres(rules?.config?.tyrewear?.tyres).tyreOf(x.tyres?.last);
      return {
        ...scales.get(scale),
        pits: x.pits,
        pitTime: x.pitTime,
        penalty: x.penaltyPoints,
        tyres: x.tyres && x.tyres.last ? x.tyres.last : undefined,
        ...(x.incidents ? { incidents: x.incidents } : {}),
        ...(sectorsOf(x) ? { sectors: sectorsOf(x) } : {}),
        ...(Number(x.topSpeed) > 0 ? { topspeed: trapSpeed(x.topSpeed, track, scale) } : {}),
        ...(x.trigger ? { trigger: x.trigger } : {}),
        ...(x.lanes ? { lanes: x.lanes, rowLaps: x.laps } : {}),
        ...(tyre?.custom ? { tyreName: tyre.name } : {})
      };
    });
  }
  /** (the speed trap) a speed at the line (metres per second) in km/h, as a real car would drive; real: the slotcar's own, where no scale is known */
  function trapSpeed(mps: number, track: Partial<SF.Track> | null | undefined, carScale?: string) {
    const f = factorOf(track, carScale);
    return { kmh: mps * 3.6 * (f || 1), real: !f };
  }
  const trapText = (v: { kmh: number; real: boolean }, unit?: string) =>
    v.real ? fmtSpeed(v.kmh, unit) + ' (real)' : fmtScale(v.kmh, unit);
  /** the speed at the line of one saved lap, in words ('' when it has none) */
  const lapTrapText = (l: SF.LapFields, tracks: SF.Track[] | null | undefined, cars: SF.Slotcar[] | null | undefined, unit?: string) =>
    Number(l.trap) > 0
      ? trapText(
          trapSpeed(
            Number(l.trap),
            (tracks || []).find((t: SF.Track) => t.id === l.trackId),
            (cars || []).find((c: SF.Slotcar) => c.id === l.carId)?.scale
          ),
          unit
        )
      : '';
  // speed of a single lap (a record), real and at scale
  function lapSpeed(lap: SF.LapFields, tracks: SF.Track[] | null | undefined, cars: SF.Slotcar[] | null | undefined) {
    const track = (tracks || []).find((t: SF.Track) => t.id === lap.trackId) || {},
      car = (cars || []).find((c: SF.Slotcar) => c.id === lap.carId);
    const len = lapLength(track, lap),
      speed = Sp.kmh(len, lap.time),
      f = factorOf(track, car && car.scale);
    return { speed, scalespeed: speed !== null && f ? speed * f : null };
  }

  // ---- text ----
  const dash = '–';
  // the speeds are worked out in km/h; unit ('kmh' or 'mph', the setting speedUnit) says how they are written (1.22.0)
  const fmtSpeed = (v: number | null | undefined, unit?: string) =>
    v === null || v === undefined ? dash : Sp.toUnit(v, unit).toFixed(1) + ' ' + Sp.unitName(unit);
  const fmtScale = (v: number | undefined | null, unit?: string) =>
    v === null || v === undefined ? dash : Math.round(Sp.toUnit(v, unit)) + ' ' + Sp.unitName(unit);
  // a distance is worked out in metres; distUnit ('m' or 'ft', the setting distanceUnit) says how it is written: metres and kilometres, or feet and miles (1.27.0)
  const fmtDist = (m: number | null | undefined, distUnit?: string) => (m === null || m === undefined ? dash : Sp.distText(m, distUnit));
  const fmtSpread = (ms: number) => (ms === null || ms === undefined ? dash : '±' + (ms / 1000).toFixed(3) + ' s');
  const fmtMs = (ms: number) => (ms === null || ms === undefined ? dash : E.fmtTime(Math.round(ms)));
  // (SlotForge Grid) the sector bests of a row of the standings as saved (Standing.sectors), checked: null when it has no sector time at all
  function sectorsOf(x: { sectors?: unknown } | null | undefined): SF.StandingSectors | null {
    const v = x && (x.sectors as SF.StandingSectors | undefined);
    if (!v || !Array.isArray(v.best)) return null;
    const best = v.best.map((ms: unknown) => (typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : null));
    if (!best.some(ms => ms !== null)) return null;
    const theo = v.theoretical;
    return { best, theoretical: typeof theo === 'number' && Number.isFinite(theo) && theo > 0 ? theo : null };
  }
  // the best sectors in words: "S1 2.345 · S2 3.456 · S3 –"
  const sectorsWords = (sec: SF.StandingSectors) => sec.best.map((ms, k) => `S${k + 1} ${ms === null ? dash : fmtMs(ms)}`).join(' · ');
  // The value of one of the worked-out columns for one row (fig = a row of forSession); undefined when there is nothing for it
  function valueOf(key: string, fig: any) {
    // any: a row of forSession's figures, read by the key of a column
    if (!fig) return undefined;
    switch (key) {
      case 'avg':
      case 'median':
      case 'spread':
      case 'speed':
      case 'scalespeed':
      case 'distance':
        return fig[key] === null ? undefined : fig[key];
      case 'topspeed':
        return fig.topspeed;
      case 'pits':
        return fig.pits;
      case 'pittime':
        return fig.pits === undefined ? undefined : fig.pitTime || 0;
      case 'penalty':
        return fig.penalty;
      case 'tyres':
        return fig.tyres;
      case 'incidents':
        return fig.incidents && Inc() && Inc()!.words(fig.incidents) ? Inc()!.words(fig.incidents) : undefined;
      case 'sectors':
        return fig.sectors ? sectorsWords(fig.sectors) : undefined;
      case 'theoretical':
        return fig.sectors && fig.sectors.theoretical !== null ? fig.sectors.theoretical : undefined;
      case 'trigger':
        return fig.trigger && DSt() ? DSt()!.triggerWords(fig.trigger) || undefined : undefined;
      case 'lanechanges':
        return fig.lanes && DSt() ? DSt()!.laneWords(fig.lanes, fig.rowLaps) : undefined;
      default:
        return undefined;
    }
  }
  function text(key: string, fig: any, unit: string | undefined, distUnit?: string) {
    // any: a row of forSession's figures, read by the key of a column
    const v = valueOf(key, fig);
    if (v === undefined || v === null) return dash;
    switch (key) {
      case 'avg':
      case 'median':
      case 'theoretical':
        return fmtMs(v);
      case 'spread':
        return fmtSpread(v);
      case 'speed':
        return fmtSpeed(v, unit);
      case 'scalespeed':
        return fmtScale(v, unit);
      case 'topspeed':
        return trapText(v, unit);
      case 'distance':
        return fmtDist(v, distUnit);
      case 'pittime':
        return v > 0 ? fmtMs(v) : dash;
      case 'tyres':
        return fig.tyreName || (Wx && Wx.tyreOf(v) ? Wx.tyreOf(v).name : String(v));
      default:
        return String(v);
    }
  }
  // does any row have something to show in this column? (a column with nothing in it is left out of the table)
  const hasAny = (key: string, figs: unknown[] | null | undefined) => (figs || []).some((f: unknown) => valueOf(key, f) !== undefined);

  // The columns of the table of one session: the ones that apply to it (Points only in a race decided on points, Pit stops only when it was saved with them...)
  function sessionColumns(session: SF.Session, figs: unknown[] | null | undefined) {
    const heats = heated(session),
      st = session.standings || [];
    const applies = {
      points: session.resultBy === 'points',
      result: heats && !!session.scoring && st.some((x: SF.Standing) => x.score !== undefined),
      final: heats && !!session.finals,
      total: !heats,
      team: st.some((x: SF.Standing) => x.teamName && !x.asTeam)
    };
    return SESSION_COLUMNS.filter(c =>
      c.key in applies ? (applies as Record<string, boolean>)[c.key] : FIGURE_KEYS.includes(c.key) ? hasAny(c.key, figs) : true
    );
  }

  // the drivers who drove for a team that raced as a team: "Anna (7 laps), Ben (5 laps)" (nothing for a row that is a driver)
  // (an Endurance Race adds the time at the wheel: "Anna (7 laps, 12:30)")
  const clockOf = (ms: number) => {
    const s = Math.max(0, Math.round(ms / 1000)),
      h = Math.floor(s / 3600),
      m = Math.floor((s % 3600) / 60),
      x = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
  };
  const lapsText = (n: number | undefined) => `${n} ${Number(n) === 1 ? 'lap' : 'laps'}`;
  // (1.35.1: swaps counted in distance add the distance the driver drove, in metres or feet as distUnit says)
  const driversText = (x: SF.Standing | null | undefined, distUnit?: string) =>
    x && x.asTeam && Array.isArray(x.drivers) && x.drivers.length
      ? x.drivers
          .map(
            (d: { driverName?: string; laps: number; ms: number; meters: number }) =>
              `${d.driverName || '?'} (${lapsText(d.laps)}${d.ms > 0 ? ', ' + clockOf(d.ms) : ''}${d.meters > 0 ? ', ' + Sp.distText(d.meters, distUnit) : ''})`
          )
          .join(', ')
      : '';
  // what an Endurance Race adds to a team's row: the swaps, the laps lost to swaps that were not made, and the drivers who drove less than the least they had to
  function enduranceText(
    x: { asTeam?: boolean; swaps?: number; swapLost?: number; short?: unknown } | null | undefined,
    distUnit?: string
  ) {
    if (!x || !x.asTeam) return '';
    const out = [];
    if (Number(x.swaps) > 0) out.push(`${x.swaps} ${Number(x.swaps) === 1 ? 'swap' : 'swaps'}`);
    if (Number(x.swapLost) > 0) out.push(`${lapsText(x.swapLost)} not counted for swaps that were not made`);
    if (Array.isArray(x.short) && x.short.length)
      out.push(
        'drove too little: ' +
          x.short
            .map(
              (d: { driverName?: string; laps: number; ms: number; meters: number }) =>
                `${d.driverName || '?'} (${lapsText(d.laps)}, ${clockOf(d.ms)}${d.meters > 0 ? ', ' + Sp.distText(d.meters, distUnit) : ''})`
            )
            .join(', ')
      );
    return out.join('; ');
  }
  // the stints of an Endurance Race, per team: [{ team, stints: [{ n, text }] }] (a heat race adds the heat; the time is the race clock)
  function stintLines(session: SF.Session | null | undefined, distUnit?: string) {
    return ((session && session.standings) || [])
      .filter((x: SF.Standing) => x.asTeam && Array.isArray(x.stints) && x.stints.length)
      .map((x: any) => ({
        // any: a row of a team: its stints are read as they are
        team: x.teamName || x.driverName || '',
        stints: x.stints.map(
          (
            q: { heat?: number; final?: number; driverName?: string; from?: number; to?: number; laps: number; ms: number; meters: number },
            n: number
          ) => ({
            n: n + 1,
            text: `${q.heat ? (q.final ? 'Final ' + q.final : 'Heat ' + q.heat) + ', ' : ''}${q.driverName || '?'}${q.from !== undefined && q.to !== undefined ? ', ' + clockOf(q.from) + ' to ' + clockOf(q.to) : ''}, ${lapsText(q.laps)} (${clockOf(q.ms)}${q.meters > 0 ? ', ' + Sp.distText(q.meters, distUnit) : ''})`
          })
        )
      }));
  }

  // ---- the tyre stints (1.42.0) ----
  // A result row of a race with Tyre Wear has tyres: { unit: 'lap' | 'distance', warn, crit, stints: [{ tyre, laps, m, life, worn, heat?, final? }], stops, ms, worn, last }. One row of the list per car (a heat race: one strip per heat),
  // for the page and the PDF to draw as bars: the width of a bar is what the stint lasted (laps, or metres in a Distance Race), the label says the tyre and how long, and under it the life that was left when the set came off.
  const TYRE_LETTER = { INT: 'I' },
    TYRE_INK = { H: '#1b1d22', M: '#1b1d22', S: '#ffffff', SS: '#ffffff', INT: '#0e2208', W: '#ffffff' };
  const tyreLetter = (code: string) => (TYRE_LETTER as Record<string, string>)[code] || code;
  // the colour class of a life that is left: ok (green), warn (amber), crit (red); the levels of the system that was raced (the defaults when a row does not have them)
  const lifeClass = (life: number, t: { warn?: unknown; crit?: unknown } | null | undefined) => {
    const w = t && Number.isFinite(Number(t.warn)) ? Number(t.warn) : 25,
      c = t && Number.isFinite(Number(t.crit)) ? Number(t.crit) : 10;
    return life <= c ? 'crit' : life <= w ? 'warn' : 'ok';
  };
  function tyreStints(session: any, distUnit?: string) {
    // any: a saved session: its rows' tyres and its rules snapshot are read as they are
    const out: SF.TyreStintLine[] = [];
    ((session && session.standings) || []).forEach((x: any, i: number) => {
      // any: a row of the standings: its saved tyres are read as they are
      const t = x && x.tyres;
      if (!t || !Array.isArray(t.stints) || !t.stints.length) return;
      const byDist = t.unit === 'distance',
        groups: SF.TyreStintGroup[] = [];
      t.stints.forEach((q: SF.TyreStint & { heat?: number; final?: number }, n: number) => {
        const key = q.heat ? (q.final ? 'Final ' + q.final : 'Heat ' + q.heat) : '';
        let g = groups.find(z => z.label === key);
        if (!g) groups.push((g = { label: key, stints: [] }));
        const rules = q.heat ? session.heatResults?.find((h: SF.HeatResult) => h.heat === q.heat)?.rulesSnapshot : session.rulesSnapshot;
        const catalog = Wx && Wx.withTyres(rules?.config?.tyrewear?.tyres);
        const last = n === t.stints.length - 1 || (t.stints[n + 1] && (t.stints[n + 1].heat || 0) !== (q.heat || 0)),
          tyre = catalog && catalog.tyreOf(q.tyre),
          size = Math.max(1, byDist && q.m > 0 ? q.m : q.laps);
        g.stints.push({
          tyre: q.tyre,
          name: tyre ? tyre.name : q.tyre,
          color: tyre ? tyre.color : '#888888',
          ink: (TYRE_INK as Record<string, string>)[tyre?.icon || q.tyre] || '#ffffff',
          size,
          laps: q.laps,
          worn: q.worn || 0,
          life: q.life,
          label: `${tyreLetter(tyre?.icon || q.tyre)} · ${byDist && q.m > 0 ? Sp.distText(q.m, distUnit) : lapsText(q.laps)}`,
          short: `${tyreLetter(tyre?.icon || q.tyre)} · ${byDist && q.m > 0 ? Sp.distText(q.m, distUnit) : q.laps}`,
          end: last ? 'flag' : 'off',
          cls: lifeClass(q.life, t)
        });
      });
      groups.forEach(g => {
        g.total = g.stints.reduce((n: number, q: SF.TyreStintBar) => n + q.size, 0);
      });
      out.push({
        row: i,
        who: x.driverName || '',
        groups,
        stops: t.stops || 0,
        ms: t.ms || 0,
        msText: t.ms > 0 ? (t.ms / 1000).toFixed(1) + ' s' : dash,
        worn: t.worn || 0,
        last: t.last || ''
      });
    });
    return out;
  }

  // The tyre stints as bars, for the page and for the PDF (the same markup; each draws it with its own style). o: { distUnit, worn (the laps on worn out tyres end the bar in red) }.
  // The bars of all the cars are on one scale, so a car that stopped early has a shorter strip. Gives '' when no car of the session has tyre stints.
  const escH = (t: string) =>
    String(t ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  function tyreStintsHtml(session: SF.Session, o: { distUnit?: string; worn?: boolean } = {}) {
    const lines = tyreStints(session, o.distUnit);
    if (!lines.length) return '';
    const widest = Math.max(...lines.flatMap(l => l.groups.map((g: any) => g.total))); // any: a group of stints: its total is set once all its stints are in
    const strip = (g: any) =>
      // any: a group of stints: its total is set once all its stints are in
      `<div class="tys-strip" style="width:${((g.total / widest) * 100).toFixed(2)}%">${g.stints
        .map((q: SF.TyreStintBar) => {
          const share = q.size / g.total,
            wornPart = o.worn && q.worn > 0 ? Math.min(100, (q.worn / q.laps) * 100) : 0;
          const tip = `${q.name}, ${q.laps} ${Number(q.laps) === 1 ? 'lap' : 'laps'}, ${q.life}% life left ${q.end === 'flag' ? 'at the flag' : 'when it came off'}${q.worn ? `, ${q.worn} ${q.worn === 1 ? 'lap' : 'laps'} on worn out tyres` : ''}`;
          return `<div class="tys-seg" style="flex:${q.size} 1 0"><div class="tys-bar" style="background:${q.color};color:${q.ink}" title="${escH(tip)}"><span>${escH(share < 0.25 ? q.short : q.label)}</span>${wornPart ? `<i class="tys-worn" style="width:${wornPart.toFixed(1)}%"></i>` : ''}</div><div class="tys-end">${q.end}: <b class="tys-${q.cls}">${q.life}%</b></div></div>`;
        })
        .join('')}</div>`;
    return `<div class="tys"><div class="tys-row tys-head"><span class="tys-nm"></span><span class="tys-main"></span><span class="tys-sum"><b>Stops</b><b>Tyre time</b><b>Laps at 0%</b></span></div>${lines
      .map(
        l =>
          `<div class="tys-row"><span class="tys-nm">${escH(l.who)}</span><div class="tys-main">${l.groups.map((g: SF.TyreStintGroup) => `${g.label ? `<div class="tys-grp">${escH(g.label)}</div>` : ''}${strip(g)}`).join('')}</div><span class="tys-sum"><span>${l.stops}</span><span>${escH(l.msText)}</span><span${l.worn > 0 ? ' class="tys-bad"' : ''}>${l.worn}</span></span></div>`
      )
      .join('')}</div>`;
  }
  // the line under the stints that says how they are counted
  const tyreStintsNote = (session: SF.Session | null | undefined) =>
    ((session && session.standings) || []).some((x: any) => x.tyres && x.tyres.unit === 'distance') // any: a row of the standings: its saved tyres are read as they are
      ? 'The stints are counted in distance (the track length), with the life that was left when each set came off. The wear shows here and in the Tyres column only: lap times, best laps and records are the measured values.'
      : 'Every bar is a set of tyres, with the life that was left when it came off ("off") and at the end of the race ("flag"). The wear shows here and in the Tyres column only: lap times, best laps and records are the measured values.';

  // The sentences under a table that explain the figures in it (keys: the columns that are shown)
  function notes(keys: string[]) {
    const k = new Set(keys),
      out = [];
    if (['avg', 'median', 'spread', 'speed', 'scalespeed'].some(x => k.has(x)))
      out.push('Lap figures count the valid laps only: laps that are invalid, too slow, late or that include a pit stop are left out.');
    if (k.has('spread'))
      out.push('Consistency is how much the lap times vary (the population standard deviation of eligible laps): the lower, the steadier.');
    if (k.has('speed') || k.has('scalespeed') || k.has('distance'))
      out.push(
        'Speeds and the distance come from the track length' + (k.has('scalespeed') ? '; the scale speed is that speed at full size.' : '.')
      );
    if (k.has('topspeed')) out.push('Top speed is measured at the line, and shown as a real car would drive it.');
    return out;
  }

  // a race that was interrupted (a crash, a power cut) and carried on says so under its result (1.9.0)
  const resumeText = (session: SF.Session | null | undefined) =>
    session && Number(session.resumed) > 0
      ? `This race was interrupted and carried on${Number(session.resumed) > 1 ? ' ' + Number(session.resumed) + ' times' : ''}. The first lap of every car after it is not counted for records.`
      : '';
  // a race limited by a time whose cars were ranked by the distance they drove says so under its result (1.64.0)
  const compareText = (session: SF.Session | null | undefined) =>
    session && session.compareBy === 'distance'
      ? 'The places go to the car that drove the furthest (the laps times the track length). With the same distance, the shortest time wins.'
      : '';
  // (2.4.0, SlotForgeRestyle.md "Finalize Review") what the director's final check changed before the result was saved, a line per race:
  // ["Heat 1: run again once; only the run that was finalized counts.", "Heat 2: Anna lap 2 taken out of the records (6.840); Bjorn +1 s, 1st → 2nd."]
  const ordinal = (n: number) =>
    Number.isInteger(n) ? n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th') : 'DQ';
  const changeLine = (list: { name: string; text: string; from: number; to: number }[] | null | undefined) =>
    (list || [])
      .map(
        (c: { name: string; text: string; from: number; to: number }) =>
          `${c.name} ${c.text}${c.from !== c.to ? `, ${ordinal(c.from)} → ${ordinal(c.to)}` : ''}`
      )
      .join('; ');
  function checkedLines(session: any) {
    // any: a saved session: its final check is read as it is
    if (!session) return [];
    if (!Array.isArray(session.heatResults)) {
      const l = changeLine(session.checked && session.checked.changes);
      return l ? [l + '.'] : [];
    }
    return session.heatResults
      .filter((h: any) => h.checked && (h.checked.reruns || (h.checked.changes || []).length)) // any: a heat of the results: its final check is read as it is
      .map((h: any) => {
        // any: a heat of the results: its final check is read as it is
        const ck = h.checked,
          name = h.final ? `Final ${h.final}` : `Heat ${h.heat}`,
          bits = [
            ck.reruns ? `run again ${ck.reruns === 1 ? 'once' : ck.reruns + ' times'}; only the run that was finalized counts` : '',
            changeLine(ck.changes)
          ].filter(Boolean);
        return `${name}: ${bits.join('; ')}.`;
      });
  }
  const checkedText = (session: unknown) =>
    checkedLines(session).length ? 'Changed before saving: ' + checkedLines(session).join(' ') : '';
  const api = {
    checkedLines,
    checkedText,
    consistency,
    sectorText,
    failureText,
    tyreStintsHtml,
    tyreStintsNote,
    tyreStints,
    tyreLetter,
    resumeText,
    compareText,
    heated,
    clockOf,
    enduranceText,
    stintLines,
    driversText,
    ownLaps,
    SESSION_COLUMNS,
    STINT_COLUMNS,
    RECORD_COLUMNS,
    FIGURE_KEYS,
    WINNER_TYPES,
    isWinner,
    isHeatWinner,
    heatTimeText,
    adjustedText,
    bopText,
    tyreText,
    damageText,
    outText,
    notesText,
    weatherText,
    figures,
    forSession,
    lapSpeed,
    lapTrapText,
    lapLength,
    valueOf,
    text,
    hasAny,
    sessionColumns,
    notes,
    fmtSpeed,
    fmtScale,
    fmtDist,
    fmtSpread,
    fmtMs
  };
  root.Stats = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Stats: typeof StatsLib;
