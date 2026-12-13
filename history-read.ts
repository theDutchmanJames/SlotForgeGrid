'use strict';
const C = require('./catalogue-read'),
  Stats = require('./renderer/stats'),
  CarStats = require('./renderer/carstats'),
  Rival = require('./renderer/virtualrival');
const TRACK = [
  'id',
  'name',
  'length',
  'lanes',
  'laneModifier',
  'outsideLane',
  'laneSpacing',
  'netTurns',
  'laneLengths',
  'trackShape',
  'scale',
  'deslotTime'
];
const CAR = ['id', 'brand', 'manufacturer', 'model', 'scale', 'serviceDate', 'paddock'];
const pick = (
  value: any, // any: a record, or nothing for an unknown id; read by the keys asked for
  keys: string[]
) => Object.fromEntries(keys.filter((k: string) => Object.hasOwn(value || {}, k)).map((k: string) => [k, value[k]]));
function noMedia(value: unknown): any {
  // any: a copy of what it is given, of the same shape, with every picture and sound left out
  if (typeof value === 'string' && /^data:[^;,]+;base64,/.test(value)) return null;
  if (Array.isArray(value)) return value.map(noMedia);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]): [string, unknown] => [k, noMedia(v)]));
  return value;
}
function summary(s: SF.Session) {
  s = { ...s, standings: Array.isArray(s.standings) ? s.standings : [] };
  const winner = (Rival.savedStandings(s) || []).find((x: SF.Standing) => x.pos === 1) || (s.standings || [])[0];
  return {
    ...pick(s, ['id', 'date', 'setupName', 'sessionType', 'trackId', 'trackName', 'token', 'champ']),
    standings: winner ? [pick(winner, ['pos', 'driverId', 'driverName', 'carName', 'best', 'laps', 'total', 'dq', 'retired'])] : [],
    historySummary: true
  };
}
function options(
  pool: string,
  value: any = {} // any: untrusted IPC payload (the cursors, checked here)
) {
  if (!['racing', 'tokens'].includes(pool) || !value || typeof value !== 'object') throw Error('Invalid history query.');
  const result: Record<string, SF.HistoryCursor | null> = {};
  for (const section of ['sessions', 'tracks', 'personal']) {
    const cursor = value[section] ?? null;
    if (
      cursor !== null &&
      (!cursor ||
        cursor.pool !== pool ||
        cursor.section !== section ||
        typeof cursor.revision !== 'string' ||
        !Number.isSafeInteger(cursor.offset) ||
        cursor.offset < 0)
    )
      throw Error('Invalid history cursor.');
    result[section] = cursor;
  }
  return result;
}
function checkRevision(expected: string | null | undefined, actual: string) {
  if (expected !== undefined && expected !== actual) throw C.stale();
}
function page<T>(rows: T[], offset: number, limit: number, pool: string, section: string, revision: string) {
  const items = rows.slice(offset, offset + limit);
  return { items, next: rows.length > offset + limit ? { pool, section, revision, offset: offset + limit } : null };
}
function refs(get: (entity: string, id: unknown, keys: string[]) => unknown, laps: SF.LapFields[], sessions: SF.Session[] = []) {
  const ids = { tracks: new Set<unknown>(), slotcars: new Set<unknown>(), drivers: new Set<unknown>(), sessions: new Set<unknown>() };
  for (const l of laps) {
    ids.tracks.add(l.trackId);
    ids.slotcars.add(l.carId);
    ids.drivers.add(l.driverId);
    ids.sessions.add(l.sessionId);
  }
  for (const s of sessions) {
    ids.tracks.add(s.trackId);
    for (const row of s.standings || []) ids.slotcars.add(row.carId);
  }
  const keys = { tracks: TRACK, slotcars: CAR, drivers: ['id', 'name'], sessions: ['id', 'setupName'] };
  return Object.fromEntries(
    Object.entries(ids).map(([entity, set]) => [
      entity,
      [...set]
        .filter(id => typeof id === 'string' && id)
        .map(id => get(entity, id, (keys as Record<string, string[]>)[entity]))
        .filter(Boolean)
    ])
  );
}
// (2.4.0, speed) the race identities whose presence on this computer is asked about at once (historyKnown)
function knownRequest(ids: unknown) {
  if (!Array.isArray(ids) || ids.length > 100000 || ids.some(id => typeof id !== 'string' || !id || id.length > 500))
    throw Error('Invalid race identities.');
  return ids;
}
function referenceRequest(rows: unknown) {
  if (
    !Array.isArray(rows) ||
    rows.length > 100 ||
    rows.some(r => !r || !['tracks', 'slotcars'].includes(r.entity) || typeof r.id !== 'string' || r.id.length > 500)
  )
    throw Error('Invalid history references.');
  return rows;
}
function jsonReferences(db: SF.JsonDatabaseHandle, rows: unknown) {
  return noMedia(referenceRequest(rows).map(r => jsonGet(db, r.entity, r.id, r.entity === 'tracks' ? TRACK : CAR)));
}
function carDetails(
  car: SF.Slotcar,
  laps: SF.Lap[],
  trackOf: (trackId: string | undefined) => SF.Track | undefined,
  dateOf: (sessionId: string | undefined) => any, // any: the date of the race (text), or nothing for an unknown race: Date.parse takes it as it is
  wins: number,
  // the deslots the device saw in a race, by car (CarStats.deviceDeslots); null or nothing: it saw none, the slow laps are the guess
  deslotsOf: (sessionId: string | undefined) => Record<string, number> | null | undefined = () => null
) {
  const tracks = new Map<
      string | undefined,
      { trackId: string | undefined; name: string; laps: number; best: number; total: number; count: number }
    >(),
    sessions = new Set<string>(),
    mileage: { laps: number; distance: number | null } = { laps: 0, distance: null },
    since: { laps: number; distance: number | null } = { laps: 0, distance: null };
  let last = NaN,
    deslots = 0;
  function distance(target: { laps: number; distance: number | null }, l: SF.LapFields, track: Partial<SF.Track>) {
    target.laps++;
    const len = Stats.lapLength(track, l);
    if (len > 0) target.distance = (target.distance || 0) + len;
  }
  for (const l of laps) {
    if (!l || l.carId !== car.id || l.token) continue;
    const date = dateOf(l.sessionId),
      at = Date.parse(l.date || date),
      track: Partial<SF.Track> = trackOf(l.trackId) || {},
      time = Number(l.time);
    if (Number.isFinite(at) && (!Number.isFinite(last) || at > last)) last = at;
    if (l.sessionId) sessions.add(l.sessionId);
    const validTime = Number.isFinite(time) && time > 0,
      clean = !(l.invalid || l.tooSlow || l.late);
    if (validTime && clean) {
      distance(mileage, l, track);
      if (CarStats.afterService(car, l, date)) distance(since, l, track);
    }
    if (time > 0 && !deslotsOf(l.sessionId) && CarStats.guessDeslot(l, track)) deslots++;
    if (time > 0 && clean && !l.pit) {
      let row = tracks.get(l.trackId);
      if (!row) {
        row = { trackId: l.trackId, name: track.name || '', laps: 0, best: Infinity, total: 0, count: 0 };
        tracks.set(l.trackId, row);
      }
      row.laps++;
      row.best = Math.min(row.best, time);
      if (validTime) {
        row.total += time;
        row.count++;
      }
    }
  }
  let deslotsSeen = 0;
  for (const id of sessions) deslotsSeen += deslotsOf(id)?.[car.id] || 0;
  deslots += deslotsSeen;
  const rows = [...tracks.values()]
    .map(({ total, count, ...r }) => ({ ...r, avg: count ? total / count : null }))
    .sort((a, b) => b.laps - a.laps || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const fast = rows.reduce<(typeof rows)[number] | null>((a, b) => (!a || b.best < a.best ? b : a), null);
  if (!mileage.laps) mileage.distance = 0;
  if (!since.laps) since.distance = 0;
  return {
    mileage,
    mileageSince: since,
    lastDriven: Number.isFinite(last) ? new Date(last).toISOString() : '',
    sessions: sessions.size,
    wins,
    deslots,
    deslotsSeen,
    fastest: fast ? { time: fast.best, trackId: fast.trackId, trackName: fast.name } : null,
    tracks: rows
  };
}
function jsonGet(db: SF.JsonDatabaseHandle, entity: string, id: unknown, keys: string[]) {
  const row = db.data[entity]?.find((x: SF.RecordBase) => x.id === id);
  if (!row) return null;
  const out = pick(
    row,
    keys.filter((k: string) => k !== 'paddock')
  );
  if (keys.includes('paddock') && row.paddock?.name !== undefined) out.paddock = { name: row.paddock.name };
  return out;
}
function jsonPage(db: SF.JsonDatabaseHandle, pool: string, value: unknown) {
  const opts: Record<string, SF.HistoryCursor | null> = options(pool, value),
    revision = C.jsonRevision(db),
    token = pool === 'tokens';
  for (const c of Object.values(opts) as (SF.HistoryCursor | null)[]) if (c) checkRevision(c.revision, revision);
  // (audit 2026-11) by the date of the race, newest first (an imported old race is not the newest); added later first within the same moment
  const sessions = db.data.sessions
    .filter((s: SF.Session) => (s.sessionType === 'tokens') === token)
    .map((s: SF.Session, i: number) => [summary(s), i, String(s.date || '')])
    .sort((a: [unknown, number, string], b: [unknown, number, string]) => (a[2] < b[2] ? 1 : a[2] > b[2] ? -1 : b[1] - a[1]))
    .map((x: [ReturnType<typeof summary>, number, string]) => x[0]);
  const maps = { tracks: new Map<string, SF.Lap>(), personal: new Map<string, SF.Lap>() };
  for (const l of db.data.laps) {
    if (!!l.token !== token || !Number.isFinite(Number(l.time)) || !(Number(l.time) > 0)) continue;
    for (const kind of ['tracks', 'personal']) {
      if (l[kind === 'tracks' ? 'noTrackRecord' : 'noPersonalBest'] || (kind === 'personal' && !l.driverId)) continue; // (audit 2026-11: a Guest has no personal best in either list)
      const key = JSON.stringify(kind === 'tracks' ? [l.trackId || ''] : [l.trackId || '', l.driverId || '']),
        old = (maps as Record<string, Map<string, SF.Lap>>)[kind].get(key);
      if (!old || Number(l.time) < Number(old.time)) (maps as Record<string, Map<string, SF.Lap>>)[kind].set(key, l);
    }
  }
  const trackNames = new Map<string | undefined, unknown>(db.data.tracks.map((t: SF.Track) => [t.id, C.key(t.name)]));
  const sort = (a: SF.LapFields, b: SF.LapFields) =>
    C.compare(trackNames.get(a.trackId) || C.key('(deleted)'), trackNames.get(b.trackId) || C.key('(deleted)')) ||
    Number(a.time) - Number(b.time);
  const sections: any = { sessions: page(sessions, opts.sessions?.offset || 0, 12, pool, 'sessions', revision) }; // any: the pages by section (the session summaries, and the record laps of the two kinds)
  for (const kind of ['tracks', 'personal'])
    sections[kind] = page(
      [...(maps as Record<string, Map<string, SF.Lap>>)[kind].values()].sort(sort),
      opts[kind]?.offset || 0,
      40,
      pool,
      kind,
      revision
    );
  const records = [...sections.tracks.items, ...sections.personal.items];
  return noMedia({ revision, ...sections, refs: refs((...args: [string, unknown, string[]]) => jsonGet(db, ...args), records) });
}
function detailOptions(
  value: any = {} // any: untrusted IPC payload (the query, checked here)
) {
  const { offset = 0, revision, exportAll = false, summaryOnly = false } = value;
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    typeof exportAll !== 'boolean' ||
    typeof summaryOnly !== 'boolean' ||
    (revision !== undefined && typeof revision !== 'string')
  )
    throw Error('Invalid session query.');
  return { offset, revision, exportAll, summaryOnly };
}
function lapOrder(a: SF.Lap | SF.LapFields, b: SF.Lap | SF.LapFields) {
  return (Number(a.heat) || 0) - (Number(b.heat) || 0) || (Number(a.lapNumber) || 0) - (Number(b.lapNumber) || 0);
}
function sessionValue(s: SF.Session) {
  return noMedia({
    ...Object.fromEntries(Object.entries(s).filter(([k]) => !['paddockDelivery', 'paddockJournal', 'historySummary'].includes(k))),
    standings: Array.isArray(s.standings) ? s.standings : []
  });
}
function jsonSession(db: SF.JsonDatabaseHandle, pool: string, id: string, value: unknown) {
  options(pool);
  const o = detailOptions(value),
    revision = C.jsonRevision(db);
  checkRevision(o.revision, revision);
  const found = db.data.sessions.find((s: SF.Session) => s.id === id && (s.sessionType === 'tokens') === (pool === 'tokens'));
  if (!found) return null;
  if (o.summaryOnly) return { revision, session: summary(found), deliveryStatus: found.paddockDelivery?.status || null };
  const session: SF.Session = sessionValue(found),
    laps = db.data.laps.filter((l: SF.LapFields) => l.sessionId === id && !!l.token === (pool === 'tokens')).sort(lapOrder);
  const related = refs((...args: [string, unknown, string[]]) => jsonGet(db, ...args), laps, [session]);
  return {
    revision,
    session,
    laps: noMedia(o.exportAll ? laps : laps.slice(o.offset, o.offset + 100)),
    offset: o.offset,
    total: laps.length,
    figures: Stats.forSession(session, laps, related.tracks, related.slotcars),
    refs: related
  };
}
// (SlotForge Grid) options.ownRaces: a car of the shared library, which this store may not keep: its figures from this store's races all the same
function jsonCar(db: SF.JsonDatabaseHandle, id: string, options: { ownRaces?: boolean } = {}) {
  const car =
    db.data.slotcars.find((c: SF.Slotcar) => c.id === id) || (options?.ownRaces === true && typeof id === 'string' ? { id } : null);
  if (!car) return null;
  const dates = new Map<string | undefined, string | undefined>(db.data.sessions.map((s: SF.Session) => [s.id, s.date])),
    seen = new Map<string | undefined, Record<string, number> | null>(
      db.data.sessions.map((s: SF.Session) => [s.id, CarStats.deviceDeslots(s)])
    ),
    tracks = new Map<string | undefined, SF.Track>(db.data.tracks.map((t: SF.Track) => [t.id, t]));
  const wins = db.data.sessions.filter((s: SF.Session) =>
    (s.standings || []).some((r: SF.Standing) => r.carId === id && Stats.isWinner(s, r))
  ).length;
  return carDetails(
    car,
    db.data.laps,
    (tid: string | undefined) => tracks.get(tid),
    (sid: string | undefined) => dates.get(sid),
    wins,
    (sid: string | undefined) => seen.get(sid)
  );
}
module.exports = {
  knownRequest,
  referenceRequest,
  jsonReferences,
  TRACK,
  CAR,
  pick,
  noMedia,
  summary,
  options,
  checkRevision,
  refs,
  carDetails,
  detailOptions,
  lapOrder,
  sessionValue,
  jsonPage,
  jsonSession,
  jsonCar
};
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
