// Database › Statistics (2.5.5, SlotForgeRestyle.md "Statistics"): the figures of the club, of a car and of a track, worked out from the saved races and laps.
// The driver's figures are the Record Book's (RecordBook.driver and RecordBook.profile); this module counts cars and tracks the same way:
//  - a session is a race when its kind is race, timed, endurance or heats: only those give wins, podiums and places (practice and qualifying count as
//    races driven, as on the driver page); a Time Token Session is a pool of its own and never counts (Token Records);
//  - a lap counts when it has a time and is not invalid; the averages, the lane figures, the fastest laps and the record's history use only clean laps (no
//    pit lap, red-flag lap or lap marked too slow); a lap taken out of the track records stays out of the record's history, one taken out of the personal
//    bests out of the fastest drivers.
// Pure functions, so they can be tested without a screen.
const ClubStatsLib = (function (root: any) {
  // any: the page's window (or Node's globalThis), where the module is set
  const RACING = ['race', 'timed', 'endurance', 'heats'];
  interface Row {
    s: SF.Session;
    x: SF.Standing;
  }
  const isRace = (s: SF.Session) => RACING.includes(String(s.sessionType));
  const counted = (s: SF.Session | null | undefined) => !!s && s.sessionType !== 'tokens';
  const place = (x: SF.Standing) => (x.dq ? 0 : Number(x.pos) || 0);
  const lapOk = (l: SF.LapFields | null | undefined) => !!l && Number(l.time) > 0 && !l.invalid && !l.token;
  const clean = (l: SF.LapFields) => lapOk(l) && !l.pit && !l.redFlag && !l.tooSlow;
  const byDate = (a: { date?: string }, b: { date?: string }) => String(a.date || '').localeCompare(String(b.date || ''));
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const best = (x: SF.Standing) => (Number(x.best) > 0 ? Number(x.best) : 0);
  // the sessions that count, oldest first, and the laps that count, with the sessions they belong to
  // (2.6.1) worked out once for the same two lists (while their lengths are the same), with the laps by car, by race and (without a race) by
  // track: a picker of 800 cars no longer filters every lap 800 times
  type Prepared = {
    sessions: SF.Session[];
    laps: SF.LapFields[];
    byCar: Map<string, SF.LapFields[]>;
    bySession: Map<string, SF.LapFields[]>;
    byTrack: Map<string, SF.LapFields[]>;
    n: number;
    m: number;
  };
  const prepared = new WeakMap<object, WeakMap<object, Prepared>>();
  const push = (m: Map<string, SF.LapFields[]>, k: string, l: SF.LapFields) => {
    const a = m.get(k);
    if (a) a.push(l);
    else m.set(k, [l]);
  };
  function prepare(sessions: SF.Session[] | null | undefined, laps: SF.LapFields[] | null | undefined): Prepared {
    const S = Array.isArray(sessions) ? sessions : null,
      L = Array.isArray(laps) ? laps : null,
      hit = S && L ? prepared.get(S)?.get(L) : undefined;
    if (hit && hit.n === S!.length && hit.m === L!.length) return hit;
    const list = (S || []).filter(counted).sort(byDate),
      ids = new Set(list.map(s => s.id));
    const p: Prepared = {
      sessions: list,
      laps: (L || []).filter(l => lapOk(l) && (!l.sessionId || ids.has(l.sessionId))),
      byCar: new Map(),
      bySession: new Map(),
      byTrack: new Map(),
      n: S ? S.length : 0,
      m: L ? L.length : 0
    };
    p.laps.forEach(l => {
      if (l.carId) push(p.byCar, l.carId, l);
      if (l.sessionId) push(p.bySession, l.sessionId, l);
      else if (l.trackId) push(p.byTrack, l.trackId, l);
    });
    if (S && L) {
      let m = prepared.get(S);
      if (!m) prepared.set(S, (m = new WeakMap()));
      m.set(L, p);
    }
    return p;
  }
  const rowsOf = (sessions: SF.Session[], pick: (x: SF.Standing, s: SF.Session) => boolean): Row[] =>
    sessions.flatMap(s => (s.standings || []).filter(x => x && pick(x, s)).map(x => ({ s, x })));
  // the metres of a lap: lenOf(trackId, lane from 0 or null) (Speed.laneLength through the page), else nothing
  type LenOf = (trackId: string, lane: number | null) => number | null;
  const metresOf = (laps: SF.LapFields[], lenOf?: LenOf) =>
    typeof lenOf !== 'function'
      ? 0
      : laps.reduce((m, l) => {
          const n = Number(lenOf(String(l.trackId || ''), Number.isInteger(l.lane) ? (l.lane as number) - 1 : null));
          return n > 0 ? m + n : m;
        }, 0);
  // the most of something: [id, count] or null
  const most = (counts: Map<string, number>) => [...counts.entries()].filter(([k]) => k).sort((a, b) => b[1] - a[1])[0] || null;
  const tally = <T>(list: T[], key: (t: T) => string | undefined) => {
    const m = new Map<string, number>();
    list.forEach(t => {
      const k = key(t);
      if (k) m.set(k, (m.get(k) || 0) + 1);
    });
    return m;
  };

  // ---------------------------------------------------------------- the club
  // races, laps and distance; since when; who won most, the car raced most, the busiest track
  function club(sessions: SF.Session[] | null | undefined, laps: SF.LapFields[] | null | undefined, o: { lenOf?: LenOf } = {}) {
    const p = prepare(sessions, laps),
      rows = rowsOf(p.sessions, () => true);
    return {
      races: p.sessions.length,
      laps: p.laps.length,
      metres: metresOf(p.laps, o.lenOf),
      since: p.sessions.length ? p.sessions[0].date || '' : '',
      topDriver: most(
        tally(
          rows.filter(r => isRace(r.s) && place(r.x) === 1),
          r => r.x.driverId
        )
      ),
      topCar: most(tally(rows, r => r.x.carId)),
      topTrack: most(tally(p.sessions, s => s.trackId))
    };
  }

  // ---------------------------------------------------------------- a car
  // for its card and its page: races, wins, podiums, the average place, laps and distance, its best lap (and where and by whom), the first and last race,
  // its form, the first win, the drivers who raced it and the tracks it raced on (its best lap there and the record's), every race
  // o.records: the record lap of every track (the Record Book's), o.lenOf: as above
  function car(
    sessions: SF.Session[] | null | undefined,
    laps: SF.LapFields[] | null | undefined,
    id: string,
    o: { records?: SF.LapFields[]; lenOf?: LenOf } = {}
  ) {
    const p = prepare(sessions, laps),
      rows = rowsOf(p.sessions, x => x.carId === id),
      racing = rows.filter(r => isRace(r.s)),
      placed = racing.filter(r => place(r.x) > 0),
      mine = p.byCar.get(id) || [],
      fast = mine.filter(clean).reduce<SF.LapFields | null>((b, l) => (!b || l.time < b.time ? l : b), null),
      records = (o.records || []).filter(l => l && l.trackId);
    const drivers = new Map<string, { driverId: string; races: number; wins: number; podiums: number; places: number[]; best: number }>();
    rows.forEach(({ s, x }) => {
      const k = x.driverId || '';
      const d = drivers.get(k) || { driverId: k, races: 0, wins: 0, podiums: 0, places: [], best: 0 };
      d.races++;
      if (isRace(s) && place(x) === 1) d.wins++;
      if (isRace(s) && place(x) >= 1 && place(x) <= 3) d.podiums++;
      if (isRace(s) && place(x) > 0) d.places.push(place(x));
      if (best(x) && (!d.best || best(x) < d.best)) d.best = best(x);
      drivers.set(k, d);
    });
    const tracks = new Map<string, { trackId: string; races: number; wins: number; best: number }>();
    rows.forEach(({ s, x }) => {
      if (!s.trackId) return;
      const t = tracks.get(s.trackId) || { trackId: s.trackId, races: 0, wins: 0, best: 0 };
      t.races++;
      if (isRace(s) && place(x) === 1) t.wins++;
      if (best(x) && (!t.best || best(x) < t.best)) t.best = best(x);
      tracks.set(s.trackId, t);
    });
    const win = racing.find(r => place(r.x) === 1) || null;
    return {
      races: rows.length,
      wins: racing.filter(r => place(r.x) === 1).length,
      podiums: racing.filter(r => place(r.x) >= 1 && place(r.x) <= 3).length,
      racing: racing.length,
      avgPlace: avg(placed.map(r => place(r.x))),
      laps: mine.length,
      metres: metresOf(mine, o.lenOf),
      best: fast,
      first: rows.length ? rows[0].s : null,
      last: rows.length ? rows[rows.length - 1].s : null,
      form: placed.map(r => place(r.x)),
      firstWin: win,
      // the tracks whose record this car holds
      recordsHeld: records.filter(l => l.carId === id).map(l => l.trackId as string),
      drivers: [...drivers.values()].sort((a, b) => b.races - a.races || b.wins - a.wins),
      tracks: [...tracks.values()]
        .map(t => {
          const rec = records.find(l => l.trackId === t.trackId) || null;
          return { ...t, record: rec ? Number(rec.time) : 0, holds: !!rec && rec.carId === id };
        })
        .sort((a, b) => b.races - a.races),
      rows: rows.slice().reverse()
    };
  }

  // ---------------------------------------------------------------- a track
  // for its card and its page: races, laps and distance, the average lap, the record (the Record Book's) and its history, the fastest drivers,
  // the cars (SlotForge Digital: no lanes; a digital car changes lanes, and the lane of a lap is its car slot), the drivers, every race
  function track(
    sessions: SF.Session[] | null | undefined,
    laps: SF.LapFields[] | null | undefined,
    t: Partial<SF.Track> & { id: string },
    o: { records?: SF.LapFields[]; lenOf?: LenOf } = {}
  ) {
    const p = prepare(sessions, laps),
      ss = p.sessions.filter(s => s.trackId === t.id),
      mine = ss.flatMap(s => p.bySession.get(s.id) || []).concat(p.byTrack.get(t.id) || []),
      fair = mine.filter(clean),
      rows = rowsOf(ss, () => true);
    // the record as it fell: the clean laps in the order they were driven, each one kept when it beat the one before
    const history: SF.LapFields[] = [];
    fair
      .filter(l => !l.noTrackRecord)
      .slice()
      .sort((a, b) => byDate(a, b) || (Number(a.lapNumber) || 0) - (Number(b.lapNumber) || 0))
      .forEach(l => {
        if (!history.length || l.time < history[history.length - 1].time) history.push(l);
      });
    const record = (o.records || []).find(l => l && l.trackId === t.id) || history[history.length - 1] || null;
    // the fastest drivers: each one's best clean lap here (not one taken out of the personal bests)
    const pb = new Map<string, SF.LapFields>();
    fair
      .filter(l => !l.noPersonalBest && l.driverId)
      .forEach(l => {
        const b = pb.get(l.driverId!);
        if (!b || l.time < b.time) pb.set(l.driverId!, l);
      });
    const cars = new Map<string, { carId: string; races: number; wins: number; best: number }>();
    rows.forEach(({ s, x }) => {
      const k = x.carId || '';
      if (!k) return;
      const c = cars.get(k) || { carId: k, races: 0, wins: 0, best: 0 };
      c.races++;
      if (isRace(s) && place(x) === 1) c.wins++;
      if (best(x) && (!c.best || best(x) < c.best)) c.best = best(x);
      cars.set(k, c);
    });
    return {
      races: ss.length,
      laps: mine.length,
      metres: metresOf(mine, o.lenOf),
      avgLap: avg(fair.map(l => l.time)),
      record,
      history,
      beaten: Math.max(0, history.length - 1),
      first: ss.length ? ss[0] : null,
      last: ss.length ? ss[ss.length - 1] : null,
      fastest: [...pb.values()].sort((a, b) => a.time - b.time),
      cars: [...cars.values()].sort((a, b) => (a.best || 1e12) - (b.best || 1e12)),
      drivers: new Set(rows.map(r => r.x.driverId).filter(Boolean)).size,
      rows: rows.slice().reverse(),
      sessions: ss.slice().reverse(),
      // (the clean laps here, for the chart of the record)
      cleanLaps: fair
    };
  }
  const api = { RACING, club, car, track, lapOk, clean };
  root.ClubStats = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ClubStats: typeof ClubStatsLib;
