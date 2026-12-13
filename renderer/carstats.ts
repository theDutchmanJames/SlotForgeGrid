// Slotcar statistics (1.30.0): the numbers in the Statistics folder of a slotcar in the Database.
//  - Service Interval: the number of laps after which the car needs servicing (a setting of the car; empty = no interval).
//  - Laps Driven: every lap saved with the car (counted by the database, as before).
//  - Laps Since Last Interval: the laps saved since the car was last serviced (also counted by the database; Reset in the form starts again at 0 and notes the date).
//  - Mileage: the distance the car has driven, worked out as the Car Mileage card of Home does (the laps that count, times the length of the lane of every lap).
// 1.33.0: Services Done (kept: a count of the Resets), and worked out from the laps, the sessions and the tracks each time (not kept, so they always match your races): Mileage Since Last Service, Last Driven,
// Sessions Driven, Wins, Deslots, Fastest Lap Ever and the laps, best lap and average lap per track (see details()).
// 1.34.0: dueList() for the Service Due card on Home.
// Pure: it only works out numbers and text, so it can be tested without a screen. The database (db.js) and the form (database.js) both use it.
// a slotcar as these sums read it: its fields and the statistics kept with it (the counts are numbers, or the text of one)
type CarStatsCar =
  | {
      id?: string;
      lapsDriven?: unknown;
      lapsSinceService?: unknown;
      serviceInterval?: unknown;
      serviceDate?: string;
      servicesDone?: unknown;
      picture?: unknown;
    }
  | null
  | undefined;
const CarStatsLib = (function (root: any) {
  // any: the page's global object (window), given CarStats below
  const whole = (v: unknown): number | null => {
    const n = Math.floor(Number(v));
    return v === '' || v === null || v === undefined || !Number.isFinite(n) ? null : n;
  };
  const lapsDriven = (car: CarStatsCar): number => Math.max(0, whole(car && car.lapsDriven) || 0);
  // the laps since the last service; a car that was never counted that way (from before 1.30.0) has had no service yet, so that is every lap it has driven
  const sinceOf = (car: CarStatsCar): number => {
    const n = whole(car && car.lapsSinceService);
    return n === null ? lapsDriven(car) : Math.max(0, n);
  };
  // the service interval in laps, 0 for none (empty, zero, negative or not a number)
  const intervalOf = (car: CarStatsCar): number => {
    const n = whole(car && car.serviceInterval);
    return n !== null && n > 0 ? n : 0;
  };
  // { interval, since, left (laps to go, a negative number when it is overdue; null without an interval), due }
  const status = (car: CarStatsCar, sinceOverride?: unknown) => {
    const interval = intervalOf(car),
      since = sinceOverride === undefined ? sinceOf(car) : Math.max(0, whole(sinceOverride) || 0);
    return { interval, since, left: interval ? interval - since : null, due: interval > 0 && since >= interval };
  };
  const plural = (n: number, one: string, many: string): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
  // what the form says about it, in words
  const note = (st: { interval: number; since: number; left: number | null; due: boolean }): string =>
    !st.interval
      ? 'No service interval is set.'
      : st.due
        ? `Service due: ${plural(st.since, 'lap', 'laps')} since the last service, the interval is ${plural(st.interval, 'lap', 'laps')}${st.left! < 0 ? ` (${plural(-st.left!, 'lap', 'laps')} over)` : ''}.`
        : `${plural(st.left!, 'lap', 'laps')} to go until the next service (the interval is ${plural(st.interval, 'lap', 'laps')}).`;
  // Does a lap count for the laps since the last service? A lap of a session that was saved after the car was serviced does (a car that was never serviced counts every lap).
  // A lap without a date counts too: it is not known to be older.
  const afterService = (car: CarStatsCar, lap: Partial<SF.LapFields> | null | undefined, fallbackDate?: string): boolean => {
    const at = Date.parse((car && car.serviceDate)!);
    if (!Number.isFinite(at)) return true;
    return !(Date.parse(((lap && lap.date) || fallbackDate)!) <= at);
  };
  const libs = () =>
    typeof module !== 'undefined' ? { S: require!('./stats.js'), H: require!('./homestats.js') } : { S: root.Stats, H: root.HomeStats };
  // how many times the car was serviced: the count that is kept (Services Done), and for a car that was serviced before the count existed, the one service its date tells of
  const servicesOf = (car: CarStatsCar): number => {
    const n = whole(car && car.servicesDone);
    return n !== null ? Math.max(0, n) : Number.isFinite(Date.parse((car && car.serviceDate)!)) ? 1 : 0;
  };
  // { laps, distance (metres, or null when no track of a lap has a length) } of a list of laps of one car (the laps that count, as the Car Mileage card of Home does)
  const mileageOf = (list: SF.LapFields[], tracks: SF.Track[] | null | undefined): { laps: number; distance: number | null } => {
    const m = list.length ? libs().H.mileage({ laps: list, tracks: tracks || [], carName: () => 'car' }) : [];
    return m.length ? { laps: m[0].laps, distance: m[0].distance } : { laps: 0, distance: 0 };
  };
  const mileage = (laps: SF.LapFields[] | null | undefined, tracks: SF.Track[] | null | undefined, carId?: string) =>
    mileageOf(carId ? (laps || []).filter(l => l && l.carId === carId) : [], tracks);
  // Everything the Statistics folder works out from the database for one car (1.33.0). laps, sessions and tracks are the lists of the database.
  // A Time Token Session is a pool of its own (laps with a token flag; its session is no race, so it has no winner) and never counts, as on the Home cards.
  // -> { mileage: { laps, distance }, mileageSince (the same since the last service; all of it for a car that was never serviced), lastDriven (an ISO date, or ''), sessions, wins, deslots,
  //      fastest: { time, trackId, trackName } or null, tracks: [{ trackId, name, laps, best, avg }] (the tracks with a valid lap, the most laps first) }
  // A valid lap is one that counts for records and averages: not invalid, not too slow, not late, no pit stop. A deslot is a lap (without a pit stop) slower than the deslot time of its track (Tracks, Lap time limits).
  // (SlotForge Grid) the kinds of incident only a device that sees a car leave the slot saves (oXigen: renderer/incidents.ts): a session with one of
  // them for any car counted the deslots of every car, so a car with no deslots saved there had none
  const DEVICE_KEYS = ['deslots', 'resets', 'linkLost', 'battery', 'missed', 'trackCalls'] as const;
  // the deslots the device saw in session s, by car id ({} when it counted and nobody deslotted); null when it did not count them (then the
  // slow laps are the guess). A team's row counts only for a car that has no row of its own.
  // did the device count the deslots of session s? One of those incidents for any car, or (SlotForge Grid, O12/O15) the trigger or the lane
  // changes of the oXigen controllers, which report a deslot too: a race of theirs without a deslot had none
  const counted = (s: Pick<SF.Session, 'standings'> | Partial<SF.Session> | null | undefined) =>
    ((s && s.standings) || []).some(
      r => r && ((r.incidents && DEVICE_KEYS.some(k => Number(r.incidents![k]) > 0)) || r.trigger || r.lanes)
    );
  function deviceDeslots(s: Pick<SF.Session, 'standings'> | Partial<SF.Session> | null | undefined): Record<string, number> | null {
    const rows = ((s && s.standings) || []).filter(r => r && r.carId);
    if (!counted(s)) return null;
    const out: Record<string, number> = {},
      own = new Set(rows.filter(r => !r.asTeam).map(r => r.carId!));
    for (const r of rows) if (!r.asTeam || !own.has(r.carId!)) out[r.carId!] = (out[r.carId!] || 0) + (Number(r.incidents?.deslots) || 0);
    return out;
  }
  // the guess where the device saved none: a lap slower than the deslot time of its track (a lap with a pit stop is none)
  const guessDeslot = (l: Partial<SF.LapFields>, track: Partial<SF.Track> | null | undefined) => {
    const d = Number(track && track.deslotTime);
    return !l.pit && d > 0 && Number(l.time) > d * 1000;
  };
  function details(
    car: CarStatsCar,
    laps: SF.LapFields[] | null | undefined,
    sessions: SF.Session[] | null | undefined,
    tracks: SF.Track[] | null | undefined
  ) {
    const { S } = libs(),
      id = car && car.id,
      sess = new Map<string, Partial<SF.Session>>((sessions || []).filter(Boolean).map(x => [x.id, x]));
    const mine = id ? (laps || []).filter((l: SF.LapFields) => l && l.carId === id && !l.token) : [],
      trackOf = (tid: string): Partial<SF.Track> => (tracks || []).find(t => t.id === tid) || {};
    const dateOf = (l: SF.LapFields): string => (l.date || (sess.get(l.sessionId!) || {}).date)!;
    const after = mine.filter(l => afterService(car, l, (sess.get(l.sessionId!) || ({} as Partial<SF.Session>)).date));
    let last = NaN;
    mine.forEach(l => {
      const t = Date.parse(dateOf(l));
      if (Number.isFinite(t) && (!Number.isFinite(last) || t > last)) last = t;
    });
    const timed = mine.filter(l => Number(l.time) > 0),
      valid = timed.filter(l => !(l.invalid || l.tooSlow || l.late) && !l.pit);
    const byTrack = new Map<string, SF.LapFields[]>();
    valid.forEach(l => {
      if (!byTrack.has(l.trackId!)) byTrack.set(l.trackId!, []);
      byTrack.get(l.trackId!)!.push(l);
    });
    const rows = [...byTrack]
      .map(([trackId, list]) => ({
        trackId,
        name: trackOf(trackId).name || '',
        laps: list.length,
        best: Math.min(...list.map(l => Number(l.time))),
        avg: S.figures(list, trackOf(trackId), '').avg
      }))
      .sort((a, b) => b.laps - a.laps || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const fast = rows.length ? rows.reduce((a, b) => (b.best < a.best ? b : a)) : null;
    const seen = new Map([...new Set(mine.map(l => l.sessionId))].map(sid => [sid, deviceDeslots(sid ? sess.get(sid) : null)] as const));
    return {
      mileage: mileageOf(mine, tracks),
      mileageSince: mileageOf(after, tracks),
      lastDriven: Number.isFinite(last) ? new Date(last).toISOString() : '',
      sessions: new Set(mine.map(l => l.sessionId).filter(Boolean)).size,
      wins: id ? (sessions || []).filter(x => x && (x.standings || []).some(r => r && r.carId === id && S.isWinner(x, r))).length : 0,
      // the deslots the device saw (standing.incidents) in the sessions where it counted them; elsewhere (Carrera, an older result) a guess:
      // the laps slower than the deslot time of their track
      deslots:
        [...seen.values()].reduce((n: number, d) => n + (d ? d[id!] || 0 : 0), 0) +
        timed.filter(l => !seen.get(l.sessionId) && guessDeslot(l, trackOf(l.trackId!))).length,
      // (preview device-statistics §1 A) of them, the ones the device saw: the screen names the source under the one number
      deslotsSeen: [...seen.values()].reduce((n: number, d) => n + (d ? d[id!] || 0 : 0), 0),
      fastest: fast ? { time: fast.best, trackId: fast.trackId, trackName: fast.name } : null,
      tracks: rows
    };
  }
  // The slotcars that need servicing, or soon will (1.34.0, the Home card Service Due).
  // ctx: { cars, name(car) -> text, picture(car) -> a picture or '', soon (a percent: 0 = only the cars that are due; otherwise a car with that percent of its interval or less to go is coming up) }
  // -> [{ carId, name, picture, interval, since, left, over (laps past the interval, 0 when not due), due }] the cars that are due first (the most laps over first), then the ones coming up
  // (the fewest laps to go first); a tie goes by name. A car without a service interval is never in it, nor a car without a name.
  function dueList(
    ctx:
      | { cars?: CarStatsCar[]; name?: (car: CarStatsCar) => string; picture?: (car: CarStatsCar) => string; soon?: unknown }
      | null
      | undefined
  ) {
    const soon = Math.max(0, Number(ctx && ctx.soon) || 0),
      out: {
        carId: string | undefined;
        name: string;
        picture: string;
        interval: number;
        since: number;
        left: number | null;
        over: number;
        due: boolean;
      }[] = [];
    ((ctx && ctx.cars) || []).forEach(car => {
      if (!car) return;
      const st = status(car),
        name = (ctx!.name && ctx!.name(car)) || '';
      if (!st.interval || !name) return;
      if (!st.due && !(st.left! <= (st.interval * soon) / 100)) return;
      out.push({
        carId: car.id,
        name,
        picture: (ctx!.picture && ctx!.picture(car)) || '',
        interval: st.interval,
        since: st.since,
        left: st.left,
        over: st.due ? st.since - st.interval : 0,
        due: st.due
      });
    });
    return out.sort(
      (a, b) =>
        (b.due as any) - (a.due as any) || (a.due ? b.over - a.over : a.left! - b.left!) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) // any: a boolean; any: another (subtracted: a car that is due goes first)
    );
  }
  const api = {
    lapsDriven,
    sinceOf,
    intervalOf,
    status,
    note,
    afterService,
    servicesOf,
    mileage,
    details,
    dueList,
    deviceDeslots,
    counted,
    guessDeslot
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.CarStats = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarStats: typeof CarStatsLib;
