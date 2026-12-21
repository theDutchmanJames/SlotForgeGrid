'use strict';
import type { SharedLibraryClient } from './shared-library-client.ts';
// Adapt shared history to Timing's established Results and Records contract.
// Do not turn a storage provenance model into another user-facing results page.
const H = require('./history-read'),
  Stats = require('./renderer/stats'),
  C = require('./catalogue-read');
// the one length of a track (SlotForge Digital: a car changes lanes) from the lane lengths another app shared: their mean, or '' when there are none
const meanLength = (list: unknown[]) => {
  const ok = (list || []).map(Number).filter(n => Number.isFinite(n) && n > 0);
  return ok.length ? Math.round((ok.reduce((a, b) => a + b, 0) / ok.length) * 1e6) / 1e6 : '';
};
const scoped = (source: string, id: string | undefined, own: string) =>
  !id ? id : source === own ? id : 'shared:' + JSON.stringify([source, id]);
function identity(id: string, own: string) {
  if (typeof id !== 'string') throw Error('Invalid session identity.');
  if (!id.startsWith('shared:')) return { sourceId: own, sessionId: id };
  let pair;
  try {
    pair = JSON.parse(id.slice(7));
  } catch {
    throw Error('Invalid session identity.');
  }
  if (!Array.isArray(pair) || pair.length !== 2 || pair.some(v => typeof v !== 'string' || !v || v.length > 200))
    throw Error('Invalid session identity.');
  return { sourceId: pair[0], sessionId: pair[1] };
}
// (2.4.0, speed) The races of this computer that the library holds and this computer does not (restored from an older backup, for example):
// normally none. Read once for each library and Timing revision: the race list used to skip this computer's races in the library one by one,
// which walked all of them for every page (167 s with 2,500 races).
const missingCache = new WeakMap(); // (for each Timing store)
async function ownMissing(
  base: any, // any: the Timing store (a required repository)
  client: SharedLibraryClient,
  localRevision: string,
  token: unknown,
  read: any // any: reads the library (its replies are wire data)
) {
  const key = JSON.stringify([client.installationId, localRevision, token]);
  if (missingCache.get(base)?.key === key) return missingCache.get(base).ids;
  const ids = (await read(client, { kind: 'sessionIds', sourceId: client.installationId, token })).ids,
    held = new Set<unknown>(await base.historyKnown(ids)),
    missing = ids.filter((id: string) => !held.has(id));
  missingCache.set(base, { key, ids: missing });
  return missing;
}
async function sessions(
  base: any, // any: the Timing store (a required repository)
  client: SharedLibraryClient,
  pool: string,
  cursor: { localOffset?: number; offset?: number; sharedOffset?: number } | null | undefined,
  localRevision: string,
  token: unknown,
  read: any // any: reads the library (its replies are wire data)
) {
  let lo = cursor?.localOffset ?? cursor?.offset ?? 0,
    so = cursor?.sharedOffset ?? 0;
  if (![lo, so].every(v => Number.isSafeInteger(v) && v >= 0)) throw Error('Invalid session page.');
  let locals: any[] = [], // any: rows of a history page of this computer (race summaries; a date may be missing, parsed as it is)
    shared: any[] = [], // any: wire data (rows of the library's race list)
    localEnd = false,
    sharedEnd = false;
  async function localHead() {
    for (;;) {
      if (!locals.length) {
        if (localEnd) return null;
        const p = await base.historyPage(pool, { sessions: { pool, section: 'sessions', revision: localRevision, offset: lo } });
        if (p.revision !== localRevision) throw C.stale();
        locals = p.sessions.items;
        localEnd = !p.sessions.next;
        if (!locals.length) return null;
      }
      const row = locals[0],
        state = await read(client, { kind: 'sessionState', sourceId: client.installationId, sessionId: row.id, token });
      // A shared withdrawal must not resurrect the retained private recovery copy.
      if (state.row?.state === 'withdrawn') {
        locals.shift();
        lo++;
        continue;
      }
      return row;
    }
  }
  // (a library without the sessionIds read, or a Timing store without historyKnown: each race of this computer is asked about, as before)
  const missing =
    typeof base.historyKnown === 'function' ? await ownMissing(base, client, localRevision, token, read).catch(() => null) : null;
  async function sharedHead() {
    for (;;) {
      if (!shared.length) {
        if (sharedEnd) return null;
        const p = await read(client, {
          kind: 'resultSessions',
          sourceId: client.installationId, // (SlotForge Grid) only the races of this app, not those other apps put in the shared library
          offset: so,
          limit: 12,
          token,
          ...(missing ? { excludeSourceId: client.installationId, keepSessionIds: missing } : {})
        });
        shared = p.rows;
        sharedEnd = p.nextOffset === null;
        if (!shared.length) return null;
      }
      const r = shared[0];
      if (
        !missing &&
        r.sourceId === client.installationId &&
        (await base.historySession(pool, r.sessionId, { revision: localRevision, summaryOnly: true }))
      ) {
        shared.shift();
        so++;
        continue;
      }
      let s = r;
      const raw = await client.handle.extensionRead({
        namespace: 'timing.historyOriginals',
        sourceId: r.sourceId,
        originalId: r.sessionId,
        selectedFields: ['session']
      });
      s = raw?.value.session ? { ...raw.value.session, setupName: r.setupName, date: r.date || raw.value.session.date } : r;
      if ((s.sessionType === 'tokens') !== (pool === 'tokens')) {
        shared.shift();
        so++;
        continue;
      }
      return { ...H.summary({ ...s, id: scoped(r.sourceId, r.sessionId, client.installationId) }), readOnly: true };
    }
  }
  const items = [];
  let next = null;
  for (;;) {
    const a = await localHead(),
      b = await sharedHead();
    if (!a && !b) break;
    if (items.length === 12) {
      next = { localOffset: lo, sharedOffset: so, offset: lo + so };
      break;
    }
    if (a && (!b || (Date.parse(a.date) || 0) >= (Date.parse(b.date) || 0))) {
      items.push(a);
      locals.shift();
      lo++;
    } else {
      items.push(b);
      shared.shift();
      so++;
    }
  }
  await read(client, { kind: 'resultSessions', limit: 1, token });
  return { items, next };
}
async function detail(
  base: any, // any: the Timing store (a required repository)
  client: SharedLibraryClient,
  pool: string,
  id: string,
  options: unknown,
  revision: { private: string; shared: unknown },
  read: any // any: reads the library (its replies are wire data)
) {
  const { sourceId, sessionId } = identity(id, client.installationId),
    own = sourceId === client.installationId;
  if (!own) return null; // (SlotForge Grid) the race of another app in the shared library is not shown here, not even by its id
  const o = H.detailOptions(options),
    state = await read(client, { kind: 'sessionState', sourceId, sessionId, token: revision.shared });
  const local = own ? await base.historySession(pool, sessionId, { ...o, revision: revision.private }) : null;
  if (!state.row) return local;
  if (state.row.state !== 'active') return null;
  const saved = own && local ? await base.historySession(pool, sessionId, { revision: revision.private, summaryOnly: true }) : null;
  // Unsent corrections remain visible, with the existing durable delivery path.
  if (['pending', 'attention'].includes(saved?.deliveryStatus)) return { ...local, revision: JSON.stringify(revision) };
  const original = await client.handle.extensionRead({ namespace: 'timing.historyOriginals', sourceId, originalId: sessionId });
  let session: any, // any: a race put together from wire data or a stored original (its standings are added below)
    laps,
    tracks: { id?: string; [field: string]: unknown }[] = [],
    cars = [],
    drivers = [];
  const useOriginal =
    original?.value.session && (state.row.originalOnly || (await currentOriginal(client, sourceId, state.row, original.value)));
  if (useOriginal) {
    session = H.sessionValue(original.value.session);
    laps = structuredClone(original.value.laps || []);
    const lengths = original.value.session.paddockJournal?.lanes;
    if (Array.isArray(lengths))
      tracks = [{ id: session.trackId, name: session.trackName, lanes: lengths.length, length: meanLength(lengths) }]; // (SlotForge Digital: one track length)
    if ((session.sessionType === 'tokens') !== (pool === 'tokens')) return null;
    // Native evidence retains all Timing-specific race systems, classifications,
    // penalties, dates and optional fields; never round-trip it through rich DTOs.
    if (local) {
      const current = { session: H.sessionValue(local.session), laps: await allLocalLaps(base, pool, sessionId, revision.private) };
      const retained = { session: H.sessionValue(original.value.session), laps: [...laps].sort(H.lapOrder) };
      await read(client, { kind: 'resultSessions', limit: 1, token: revision.shared });
      if (require('./paddock-value-hash')(current) === require('./paddock-value-hash')(retained))
        return { ...local, revision: JSON.stringify(revision) };
    }
  } else {
    if (pool === 'tokens') return null;
    const head = await client.handle.historyRead({ kind: 'detail', sourceId, sessionId });
    if (head.accepted.state !== 'active') return null;
    const body = head.body,
      race = body.race || body.payload,
      classification = body.context?.classification || race.standings || [];
    session = {
      id: sessionId,
      setupName: race.name,
      sessionType: race.type,
      date: body.context?.savedAt || race.startedAt || '',
      trackId: race.track.id,
      trackName: race.track.name,
      standings: []
    };
    laps = [];
    const laneCount = Math.max(1, ...(race.track.lanes || []).map((l: { lane: number }) => l.lane));
    tracks = [
      {
        id: race.track.id,
        name: race.track.name,
        lanes: laneCount,
        length: meanLength((race.track.lanes || []).map((l: { lengthM?: number }) => l.lengthM))
      }
    ];
    for (const p of race.participants) {
      let offset = 0;
      do {
        const page = await client.handle.historyRead({
          kind: 'laps',
          sourceId,
          sessionId,
          participantId: p.id,
          offset,
          token: head.resultToken
        });
        for (const l of page.laps) {
          const stint = p.stints?.find((s: { id: unknown }) => s.id === l.stintId),
            driverId = l.driverId ?? stint?.driverId;
          laps.push({
            id: l.originLapId || l.id,
            sessionId,
            carId: p.carId || p.id,
            driverId,
            trackId: race.track.id,
            lane: l.lane ?? stint?.lane,
            lapNumber: l.number,
            time: l.durationMs,
            date: session.date,
            invalid: l.valid !== true,
            pit: l.pit !== false,
            noPersonalBest: !(l.personalRecordEligible ?? l.recordEligible),
            noTrackRecord: !(l.trackRecordEligible ?? l.recordEligible)
          });
        }
        offset = page.nextOffset;
      } while (offset !== null);
      const a = classification.find(
          (a: { participantId: unknown; scope?: string }) => a.participantId === p.id && (!a.scope || a.scope === 'overall')
        ),
        d = p.drivers?.[0];
      const clean = laps.filter(l => l.carId === (p.carId || p.id) && !l.invalid && !l.pit && l.time > 0);
      // (2.5.4) the lane of the car, from 0, when all its laps were on one lane (a driver's page shows it and works out the distance with it)
      const lanes = new Set<unknown>(laps.filter(l => l.carId === (p.carId || p.id)).map(l => l.lane)),
        lane = lanes.size === 1 ? Number([...lanes][0]) - 1 : null;
      session.standings.push({
        carId: p.carId || p.id,
        carName: p.carName || p.displayName || '',
        driverId: d?.id,
        driverName: d?.name || p.displayName || '',
        pos: a?.position ?? null,
        laps: a?.laps ?? null,
        best: clean.length ? clean.reduce((n, l) => Math.min(n, l.time), Infinity) : null,
        ...(Number.isInteger(lane) && lane! >= 0 ? { lane } : {}),
        total: a?.elapsedMs ?? null,
        points: a?.points ?? null,
        dq: a?.status === 'disqualified',
        retired: a?.status === 'dnf' || a?.status === 'retired' // (2.4.0 review) the shared classification calls a retired car 'dnf'
      });
      if (a?.scoreUnit === 'points' || a?.points != null) session.resultBy = 'points';
      drivers.push(...(p.drivers || []));
      cars.push({ id: p.carId || p.id, model: p.carName || p.displayName });
    }
  }
  // Shared-only sessions retain source-scoped track/driver IDs. Never match a
  // different physical car, track or driver merely by its displayed name.
  const carIds = new Map<string | undefined, unknown>();
  for (const cid of new Set<string>(
    [...session.standings.map((x: SF.Standing) => x.carId), ...laps.map((l: SF.Lap | SF.LapFields) => l.carId)].filter(Boolean)
  )) {
    const origin = await client.handle.origin({ sourceId, entity: 'car', originalId: cid }),
      captured = original?.value.session?.paddockJournal?.captures?.[cid]?.configuration?.carId;
    carIds.set(cid, client.localId(origin?.carId || captured || cid));
  }
  const mapCar = (cid: string | undefined) => carIds.get(cid) || cid,
    mapId = (v?: string) => scoped(sourceId, v, client.installationId);
  for (const row of session.standings) {
    cars.push({ id: row.carId, model: row.carName || '' });
    drivers.push({ id: row.driverId, name: row.driverName || '' });
    row.carId = mapCar(row.carId);
    row.driverId = mapId(row.driverId);
  }
  // (SlotForge Grid) what the timing device saw of each car: the library keeps none of it, this app's own copy of the race does
  if (own && local?.session) withDevice(session.standings, local.session.standings);
  session = { ...session, id, trackId: mapId(session.trackId), readOnly: true };
  laps = laps
    .map((l: SF.Lap) => ({
      ...l,
      id: mapId(l.id),
      sessionId: id,
      trackId: mapId(l.trackId),
      driverId: mapId(l.driverId),
      carId: mapCar(l.carId)
    }))
    .sort(H.lapOrder);
  tracks = tracks.map(t => ({ ...t, id: mapId(t.id) }));
  cars = cars.map(c => ({ ...c, id: mapCar(c.id) }));
  drivers = drivers.map(d => ({ ...d, id: mapId(d.id) }));
  if (own) {
    const related = await base.historyReferences([
      { entity: 'tracks', id: session.trackId || '' },
      ...[...new Set<string>(laps.map((l: SF.LapFields) => l.carId).filter(Boolean))].map(id => ({ entity: 'slotcars', id }))
    ]);
    if (related[0]) tracks = [related[0]];
    cars.push(...related.slice(1).filter(Boolean));
  }
  if (!tracks.length && session.trackId) tracks = [{ id: session.trackId, name: session.trackName || '' }];
  const refs = { tracks, cars, slotcars: cars, drivers, sessions: [{ id, setupName: session.setupName }] };
  await read(client, { kind: 'resultSessions', limit: 1, token: revision.shared });
  const privateCheck = await base.historyPage(pool);
  if (privateCheck.revision !== revision.private) throw C.stale();
  // (Scalextric Pro) the speed at the line of each lap, from the same copy
  if (own && local?.session?.standings?.some((r: SF.Standing) => given(r.topSpeed)))
    withTraps(laps, await allLocalLaps(base, pool, sessionId, revision.private));
  return {
    revision: JSON.stringify(revision),
    session,
    laps: o.exportAll ? laps : laps.slice(o.offset, o.offset + 100),
    offset: o.offset,
    total: laps.length,
    figures: Stats.forSession(session, laps, tracks, cars),
    refs
  };
}
// (SlotForge Grid) the parts of a car's result that only the timing device gives (renderer/incidents.ts, sectortimes.ts, devicestats.ts)
const DEVICE = ['incidents', 'sectors', 'trigger', 'lanes', 'topSpeed'] as const;
const given = (v: unknown) => (!!v && typeof v === 'object') || (typeof v === 'number' && v > 0);
/** adds to a race rebuilt from the shared library the device parts its results had in this app's own copy of the race (rows: changed in
 * place). A row is matched by its car and driver, else by its car or its driver alone when only one result has it; a part the row already
 * has is kept. A race without them (another installation's, an older one) gets nothing. */
function withDevice(rows: SF.Standing[], saved: SF.Standing[] | undefined) {
  const left = (Array.isArray(saved) ? saved : []).filter(r => r && !r.virtual && DEVICE.some(k => given(r[k])));
  if (!left.length) return;
  const one = (list: SF.Standing[]) => (list.length === 1 ? list[0] : null),
    find = (row: SF.Standing) =>
      one(left.filter(r => r.carId === row.carId && r.driverId === row.driverId)) ||
      (row.carId ? one(left.filter(r => r.carId === row.carId)) : null) ||
      (row.driverId ? one(left.filter(r => r.driverId === row.driverId)) : null);
  for (const row of rows || []) {
    const from = row && find(row);
    if (!from) continue;
    left.splice(left.indexOf(from), 1);
    for (const k of DEVICE) if (row[k] === undefined && given(from[k])) (row as Record<string, unknown>)[k] = structuredClone(from[k]);
  }
}
/** the speed at the line (Lap.trap) of the laps this app saved, on the same laps of the race rebuilt from the library: a lap is the same by its
 * heat, its number and its car, else its driver */
function withTraps(laps: SF.Lap[], saved: SF.Lap[]) {
  const key = (l: SF.Lap, who: string | undefined) => [l.heat || 0, l.final || 0, l.lapNumber, who || ''].join('|'),
    by = new Map<string, number>();
  for (const l of saved)
    if (Number(l.trap) > 0) {
      if (l.carId) by.set('c' + key(l, l.carId), Number(l.trap));
      if (l.driverId) by.set('d' + key(l, l.driverId), Number(l.trap));
    }
  for (const l of laps) {
    const v = (l.carId && by.get('c' + key(l, l.carId))) || (l.driverId && by.get('d' + key(l, l.driverId)));
    if (v && l.trap === undefined) l.trap = v;
  }
}
async function allLocalLaps(base: any, pool: string, id: string, revision: string) {
  // any: the Timing store (a required repository)
  const d = await base.historySession(pool, id, { revision, exportAll: true });
  return d?.laps || [];
}
async function currentOriginal(
  client: SharedLibraryClient,
  sourceId: string,
  state: { provenance?: string; contentHash?: string },
  raw: { session?: unknown; laps?: SF.Lap[] }
) {
  // A peer may correct the accepted result without replacing Timing's native
  // companion. Never let that older companion overwrite the current result.
  const carIds: Record<string, unknown> = {};
  for (const id of new Set<string>((raw.laps || []).map((l: SF.Lap | SF.LapFields) => l.carId).filter(Boolean) as string[])) {
    const origin = await client.handle.origin({ sourceId, entity: 'car', originalId: id });
    if (origin?.carId) carIds[id] = origin.carId;
  }
  try {
    const databaseId = (await client.status()).databaseId;
    const bundle =
      state.provenance === 'historical'
        ? require('./paddock-historical-evidence').nativeBundle(raw, databaseId, carIds)
        : require('./paddock-rich-mapper').measured(raw.session, raw.laps, databaseId).bundle;
    return require('./paddock-value-hash')(bundle) === state.contentHash;
  } catch {
    return false;
  }
}
module.exports = { sessions, detail, identity, withDevice };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
