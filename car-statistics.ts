'use strict';
// Mergeable numeric contributions; names and wins are resolved from current
// metadata. Keep the same eligibility and service rules as history-read.
const Stats = require('./renderer/stats'),
  CarStats = require('./renderer/carstats');
const empty = (): SF.CarContribution => ({
  mileage: { laps: 0, distance: null },
  since: { laps: 0, distance: null },
  last: null,
  sessions: [],
  deslots: 0,
  seen: 0,
  tracks: []
});
function contribution(
  car: SF.Slotcar,
  entries: { lap: SF.Lap | null; ordinal: number }[],
  trackOf: (trackId: string | undefined) => Partial<SF.Track> | undefined,
  dateOf: (sessionId: string | undefined) => any, // any: the date of the race (text), or nothing for an unknown race: Date.parse takes it as it is
  // the deslots the device saw in a race, by car (CarStats.deviceDeslots); null or nothing: it saw none, the slow laps are the guess
  deslotsOf: (sessionId: string | undefined) => Record<string, number> | null | undefined = () => null
) {
  const out: SF.CarContribution = empty(),
    tracks = new Map<string | undefined, SF.CarTrackPart>(),
    sessions = new Set<string>();
  function distance(target: { laps: number; distance: number | null }, l: SF.Lap, track: Partial<SF.Track>) {
    target.laps++;
    const len = Stats.lapLength(track, l);
    if (len > 0) target.distance = (target.distance || 0) + len;
  }
  for (const { lap: l, ordinal } of entries) {
    if (!l || l.carId !== car.id || l.token) continue;
    const date = dateOf(l.sessionId),
      at = Date.parse(l.date || date),
      track: Partial<SF.Track> = trackOf(l.trackId) || {},
      time = Number(l.time);
    if (Number.isFinite(at) && (out.last === null || at > out.last)) out.last = at;
    if (l.sessionId) sessions.add(l.sessionId);
    const valid = Number.isFinite(time) && time > 0,
      clean = !(l.invalid || l.tooSlow || l.late);
    if (valid && clean) {
      distance(out.mileage, l, track);
      if (CarStats.afterService(car, l, date)) distance(out.since, l, track);
    }
    if (time > 0 && !deslotsOf(l.sessionId) && CarStats.guessDeslot(l, track)) out.deslots++;
    if (time > 0 && clean && !l.pit) {
      let row = tracks.get(l.trackId);
      if (!row) {
        row = { trackId: l.trackId, first: ordinal, laps: 0, best: Infinity, total: 0, count: 0 };
        tracks.set(l.trackId, row);
      }
      row.laps++;
      row.best = Math.min(row.best, time);
      if (valid) {
        row.total += time;
        row.count++;
      }
    }
  }
  for (const id of sessions) out.seen! += deslotsOf(id)?.[car.id] || 0;
  out.deslots += out.seen!;
  out.sessions = [...sessions];
  out.tracks = [...tracks.values()];
  return out;
}
function merge(parts: SF.CarContribution[]) {
  const out: SF.CarContribution = empty(),
    tracks = new Map<string | undefined, SF.CarTrackPart>(),
    sessions = new Set<string>();
  for (const p of parts) {
    for (const k of ['mileage', 'since'] as const) {
      out[k].laps += p[k].laps;
      if (p[k].distance !== null) out[k].distance = (out[k].distance || 0) + p[k].distance;
    }
    if (p.last !== null && (out.last === null || p.last > out.last)) out.last = p.last;
    for (const id of p.sessions) sessions.add(id);
    out.deslots += p.deslots;
    out.seen! += p.seen || 0;
    for (const r of p.tracks) {
      const old = tracks.get(r.trackId);
      if (!old) tracks.set(r.trackId, { ...r });
      else {
        old.first = Math.min(old.first, r.first);
        old.laps += r.laps;
        old.best = Math.min(old.best, r.best);
        old.total += r.total;
        old.count += r.count;
      }
    }
  }
  out.sessionCount = sessions.size;
  out.tracks = [...tracks.values()].sort((a, b) => a.first - b.first);
  return out;
}
function details(value: SF.CarContribution, nameOf: (trackId: string | undefined) => string | undefined, wins: number) {
  const rows = value.tracks
    .map((r: SF.CarTrackPart) => ({
      trackId: r.trackId,
      name: nameOf(r.trackId) || '',
      laps: r.laps,
      best: r.best,
      avg: r.count ? r.total / r.count : null
    }))
    .sort(
      (
        a: { trackId: string | undefined; name: string; laps: number; best: number; avg: number | null },
        b: { trackId: string | undefined; name: string; laps: number; best: number; avg: number | null }
      ) => b.laps - a.laps || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
    );
  const fast = rows.reduce(
    (
      a: { trackId: string | undefined; name: string; laps: number; best: number; avg: number | null } | null,
      b: { trackId: string | undefined; name: string; laps: number; best: number; avg: number | null }
    ) => (!a || b.best < a.best ? b : a),
    null
  );
  const mileage = (v: { laps: number; distance: number | null }) => ({ laps: v.laps, distance: v.laps ? v.distance : 0 });
  return {
    mileage: mileage(value.mileage),
    mileageSince: mileage(value.since),
    lastDriven: value.last === null ? '' : new Date(value.last).toISOString(),
    sessions: value.sessionCount ?? value.sessions.length,
    wins,
    deslots: value.deslots,
    deslotsSeen: value.seen || 0,
    fastest: fast ? { time: fast.best, trackId: fast.trackId, trackName: fast.name } : null,
    tracks: rows
  };
}
// Older JSON imports can contain the string "Infinity" as a lap time.
// Preserve its existing best-lap behavior through the derived JSON cache.
const encode = (value: unknown) =>
  JSON.stringify(value, (_k, v) => (typeof v === 'number' && !Number.isFinite(v) ? { nonfinite: String(v) } : v));
const decode = (value: string) =>
  JSON.parse(value, (_k, v) => (v && typeof v === 'object' && Object.keys(v).length === 1 && v.nonfinite ? Number(v.nonfinite) : v));
module.exports = { empty, contribution, merge, details, encode, decode };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
