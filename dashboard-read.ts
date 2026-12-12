'use strict';
import type { Database } from './db.ts';
const Home = require('./renderer/homestats'),
  Stats = require('./renderer/stats'),
  H = require('./history-read');
const CARDS = ['record', 'glance', 'recent', 'fastest', 'records', 'top', 'mileage', 'bests', 'form', 'h2h', 'milestones', 'heats']; // (2.4.0: Grid form, Head to head, Milestones, Heat standings)
const SESSION = ['id', 'date', 'setupName', 'trackName', 'trackId', 'sessionType', 'resultBy', 'champ', 'shootout', 'standings']; // (2.7.1: shootout, a Qualy Shootout)
const STANDING = [
  'pos',
  'driverId',
  'driverName',
  'teamId',
  'teamName',
  'asTeam',
  'carId',
  'carName',
  'laps',
  'best',
  'points',
  'dq',
  'retired',
  'rounds' // (2.7.1: the best lap and lane of every round of a Qualy Shootout, for the lane choice of pole on Home)
];
const pick = H.pick;
function session(row: SF.Session) {
  return {
    ...pick(
      row,
      SESSION.filter(k => k !== 'standings')
    ),
    standings: (Array.isArray(row.standings) ? row.standings : []).map((x: SF.Standing) => pick(x, STANDING))
  };
}
function options(o: any = {}): SF.HomeStatisticsRequest {
  // any: untrusted IPC payload (checked here)
  if (
    !o ||
    typeof o !== 'object' ||
    typeof o.trackId !== 'string' ||
    !Array.isArray(o.boards) ||
    o.boards.length > 32 ||
    !Array.isArray(o.grid) ||
    o.grid.length > 512 ||
    !Array.isArray(o.driverIds) ||
    o.driverIds.length > 512 ||
    o.driverIds.some((x: unknown) => typeof x !== 'string') ||
    o.grid.some(
      (x: { driverId?: unknown; color?: unknown } | null) => !x || typeof x.driverId !== 'string' || typeof x.color !== 'string'
    ) ||
    !Number.isFinite(Date.parse(o.now))
  )
    throw Error('Invalid Home statistics request.');
  if (
    o.boards.some(
      (b: any) =>
        // any: untrusted IPC payload (checked here)
        !b ||
        !CARDS.includes(b.key) ||
        !Number.isInteger(b.count) ||
        b.count < 1 ||
        b.count > 20 ||
        !['all', 'year'].includes(b.period) ||
        !['track', 'all'].includes(b.scope)
    )
  )
    throw Error('Invalid Home card request.');
  return o;
}
// Single history pass. Retained laps are only record/weekly candidates; totals
// retain counters per car/track, never an array containing the entire lap history.
function home(source: any, value: unknown) {
  // any: a store of races and laps (jsonSource below, or the SQLite one; its rows are read by field)
  const o = options(value),
    sessions = [...source.sessions()].map(session),
    now = new Date(o.now),
    last = Home.lastSession(sessions),
    dates = new Map<string, string | undefined>(sessions.map(s => [s.id, s.date]));
  const drivers = new Map<string, string>(
      source
        .meta('drivers')
        .filter((x: SF.Driver) => x.driverType !== 'virtual')
        .map((x: SF.Driver) => [x.id, x.name || '(unnamed)'])
    ),
    cars = new Map<string, string>(
      source
        .meta('slotcars')
        .map((x: SF.Slotcar & { paddock?: { name?: string } }) => [
          x.id,
          x.paddock?.name || [x.brand, x.manufacturer, x.model].filter(Boolean).join(' ') || '(unnamed)'
        ])
    ),
    tracks = new Map<string, SF.Track>(source.meta('tracks').map((x: SF.Track) => [x.id, x]));
  const ctx = {
    sessions,
    trackId: o.trackId,
    driverIds: o.driverIds,
    grid: o.grid,
    now,
    driverName: (id: string) => drivers.get(id) || '',
    carName: (id: string) => cars.get(id) || '',
    trackName: (id: string) => (tracks.has(id) ? tracks.get(id)!.name || '(unnamed)' : '(deleted)')
  };
  const { rec, personal, weekly, mile, distances, trackOrder, lastLap, valid, compact } = source.homeSummary
    ? source.homeSummary(o, { last, dates, tracks, cars, now })
    : summarize(source, o, { last, dates, tracks, cars, now });
  const result = { last: Home.lastRace({ ...ctx, laps: lastLap ? [lastLap] : [] }), cards: {} };
  for (const b of o.boards) {
    let data: Record<string, unknown> = {};
    const c = { ...ctx, count: b.count, scope: b.scope };
    if (b.key === 'record' || b.key === 'bests') data.rec = o.trackId ? Home.recordCard({ ...c, laps: compact }) : null; // (2.4.0: Personal Bests shows the track record too)
    if (b.key === 'recent') data.recent = Home.recent(c);
    if (b.key === 'records')
      data.records = Home.allRecords({
        ...c,
        laps: [...rec.values()].sort((a, b) => trackOrder.get(a.trackId) - trackOrder.get(b.trackId))
      });
    if (b.key === 'bests') data.bests = Home.gridBests({ ...c, laps: [...personal.values()] });
    if (b.key === 'fastest') {
      data.fastestScope = b.scope;
      data.fastest = Home.fastestWeek({ ...c, laps: [...weekly.values()] });
    }
    if (b.key === 'top') {
      data.topPeriod = b.period;
      data.top = Home.winners({ ...c, since: b.period === 'year' ? Home.yearStart(now) : null }).slice(0, b.count);
    }
    if (b.key === 'glance') {
      const top = Home.winners(c)[0];
      data.glance = {
        races: sessions.filter(s => s.sessionType !== 'tokens' && Stats.WINNER_TYPES.includes(s.sessionType)).length,
        laps: valid,
        distance: distances.size ? [...trackOrder.keys()].reduce((sum, id) => sum + (distances.get(id) || 0), 0) : null,
        wins: top ? { name: top.name, count: top.count } : null
      };
      data.glanceWeeks = Home.racesPerWeek(sessions, now, 12); // (2.4.0: the bars of races a week)
    }
    // (2.4.0) the new cards: from the standings of the sessions
    if (b.key === 'form') data.form = Home.gridForm({ ...c, driverIds: o.driverIds, count: 10 }); // (the card has no count of its own: ten races, as on this computer; it shows five when the grid is big)
    if (b.key === 'h2h') data.h2h = Home.headToHead({ ...c, driverIds: o.driverIds });
    if (b.key === 'milestones') data.milestones = Home.milestones({ ...c, driverIds: o.driverIds, cars: [] });
    if (b.key === 'heats') data.heats = Home.heatStandings(c);
    if (b.key === 'mileage')
      data.mileage = [...mile[b.period].values()]
        .map(({ dist, ...m }) => ({ ...m, distance: dist.size ? [...dist.values()].reduce((a, b) => a + b, 0) : null }))
        .sort((a, b) => b.laps - a.laps || (b.distance || 0) - (a.distance || 0) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
        .slice(0, b.count);
    (result.cards as Record<string, unknown>)[b.key] = data;
  }
  return result;
}
function summarize(
  source: any, // any: a store of races and laps (jsonSource below, or the SQLite one; its rows are read by field)
  o: SF.HomeStatisticsRequest,
  {
    last,
    dates,
    tracks,
    cars,
    now
  }: {
    last: { id: string } | null;
    dates: Map<string, string | undefined>;
    tracks: Map<string, SF.Track>;
    cars: Map<string, string>;
    now: Date;
  }
) {
  const needed = new Set<string>(o.boards.map((x: { key: string }) => x.key)),
    rec = new Map<string, SF.Lap>(),
    personal = new Map<string, SF.Lap>(),
    weekly = new Map<string, SF.Lap>(),
    mile = { all: new Map<string, SF.HomeMileage>(), year: new Map<string, SF.HomeMileage>() },
    distances = new Map<string, number>(),
    trackOrder = new Map<string, number>();
  let lastLap = null,
    valid = 0;
  const week = Home.weekStart(now).getTime(),
    year = Home.yearStart(now).getTime();
  const order = new WeakMap();
  let ordinal = 0;
  const best = (map: Map<string, SF.Lap>, key: string, l: SF.Lap) => {
    if (!map.has(key) || Number(l.time) < Number(map.get(key)!.time)) {
      map.set(key, l);
      order.set(l, ordinal);
    }
  };
  for (const l of source.laps()) {
    ordinal++;
    if (!l.token && !trackOrder.has(l.trackId)) trackOrder.set(l.trackId, trackOrder.size);
    if (l.token || !Number.isFinite(Number(l.time)) || !(Number(l.time) > 0)) continue;
    if (!l.noTrackRecord && (needed.has('records') || (needed.has('record') && l.trackId === o.trackId))) best(rec, l.trackId, l);
    if (!l.noPersonalBest && l.trackId === o.trackId && (needed.has('record') || needed.has('bests'))) best(personal, l.driverId, l);
    if (l.invalid || l.tooSlow || l.late) continue;
    if (last && l.sessionId === last.id && (!lastLap || Number(l.time) < Number(lastLap.time))) lastLap = l;
    if (needed.has('fastest') && l.trackId && l.driverId && Date.parse(l.date || dates.get(l.sessionId)) >= week)
      best(weekly, JSON.stringify([l.trackId, l.driverId]), l);
    if (needed.has('glance') || needed.has('mileage')) {
      const len = Stats.lapLength(tracks.get(l.trackId) || {}, l);
      valid++;
      if (needed.has('glance') && len > 0) distances.set(l.trackId, (distances.get(l.trackId) || 0) + len);
      if (needed.has('mileage') && l.carId && cars.has(l.carId))
        for (const period of ['all', 'year'] as const) {
          if (period === 'year' && !(Date.parse(l.date) >= year)) continue;
          let m = mile[period].get(l.carId);
          if (!m) {
            m = { carId: l.carId, name: cars.get(l.carId), picture: '', laps: 0, dist: new Map<string, number>() };
            mile[period].set(l.carId, m);
          }
          m.laps++;
          if (len > 0) m.dist.set(l.trackId, (m.dist.get(l.trackId) || 0) + len);
        }
    }
  }
  const compact = [...new Set<SF.Lap>([...rec.values(), ...personal.values()])].sort((a, b) => order.get(a) - order.get(b));
  return { rec, personal, weekly, mile, distances, trackOrder, lastLap, valid, compact };
}
function navigation(source: any, o: { trackId?: unknown; champId?: unknown } | null | undefined) {
  // any: a store of races and laps (jsonSource below, or the SQLite one; its rows are read by field)
  if (!o || typeof o.trackId !== 'string' || typeof o.champId !== 'string') throw Error('Invalid Home sessions request.');
  const out = [];
  let latest = null,
    latestWithRows = null;
  for (const s of source.navigationSessions ? source.navigationSessions(o) : source.sessions()) {
    if (o.champId && s.champ?.id === o.champId) {
      out.push(source.navigationSession ? source.navigationSession(s.id) : H.sessionValue(s));
      continue;
    }
    if (s.sessionType === 'qualifying' && s.trackId === o.trackId) {
      if (!latest || String(s.date || '') >= String(latest.date || '')) latest = s;
      if (s.standings?.length && (!latestWithRows || String(s.date || '') >= String(latestWithRows.date || ''))) latestWithRows = s;
    }
  }
  for (const s of [latest, latestWithRows]) if (s && !out.some(x => x.id === s.id)) out.push(session(s));
  return out;
}
function records(laps: SF.Lap[], trackId: string, token: boolean) {
  const personal = new Map<string, number>(),
    pace = new Map<string, number>();
  let track = Infinity,
    driverId = '';
  for (const l of laps) {
    if (l.trackId !== trackId) continue;
    if (!l.token && !l.noPersonalBest && l.driverId && l.time > 0) pace.set(l.driverId, Math.min(pace.get(l.driverId) ?? Infinity, l.time));
    if (!!l.token !== token) continue;
    if (!l.noTrackRecord && l.time < track) {
      track = l.time;
      driverId = l.driverId || '';
    }
    if (!l.noPersonalBest && l.driverId) personal.set(l.driverId, Math.min(personal.get(l.driverId) ?? Infinity, l.time));
  }
  return { track, driverId, personal: [...personal], pace: [...pace] };
}
// (2.4.0 review, speed) the pass over every lap is kept for the next Home visit while nothing was saved (the catalogue revision changes on every commit)
// and the same track, cards, last race, week and year are asked for: 150-250 ms of the main process for a big database, on every visit to Home
const summaryCache = new WeakMap();
function jsonSource(db: Database) {
  const src: {
    meta(e: string): unknown;
    sessions(): unknown;
    laps(): unknown;
    homeSummary?: (
      o: SF.HomeStatisticsRequest,
      ctx: {
        last: { id: string } | null;
        dates: Map<string, string | undefined>;
        tracks: Map<string, SF.Track>;
        cars: Map<string, string>;
        now: Date;
      }
    ) => unknown;
  } = { meta: (e: string) => db.list(e), sessions: () => db.list('sessions'), laps: () => db.list('laps') };
  src.homeSummary = (
    o: SF.HomeStatisticsRequest,
    ctx: {
      last: { id: string } | null;
      dates: Map<string, string | undefined>;
      tracks: Map<string, SF.Track>;
      cars: Map<string, string>;
      now: Date;
    }
  ) => {
    let rev = null;
    try {
      rev = require('./catalogue-read').jsonRevision(db);
    } catch {
      /* (no revision: no cache) */
    }
    if (!rev || !db || typeof db !== 'object') return summarize(src, o, ctx);
    const key = JSON.stringify([
      rev,
      o.trackId,
      [...new Set<string>(o.boards.map((b: { key: string }) => b.key))].sort(),
      ctx.last ? ctx.last.id : '',
      Home.weekStart(ctx.now).getTime(),
      Home.yearStart(ctx.now).getTime()
    ]);
    const hit = summaryCache.get(db);
    const value = hit && hit.key === key ? hit.value : summarize(src, o, ctx);
    if (!hit || hit.key !== key) summaryCache.set(db, { key, value });
    return { ...value, compact: value.compact.slice() }; // (the list is copied: a card may sort it)
  };
  return src;
}
module.exports = { CARDS, SESSION, session, options, home, navigation, records, jsonSource };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
