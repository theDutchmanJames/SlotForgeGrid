'use strict';
const H = require('./history-read'),
  D = require('./dashboard-read'),
  Home = require('./renderer/homestats'),
  E = require('./renderer/engine'),
  C = require('./catalogue-read');
const scoped = (source: string, id: string | undefined, own: string) => (source === own ? id : 'shared:' + JSON.stringify([source, id]));
const tokenString = (v: unknown) => JSON.stringify(v);
function decode(v: string) {
  try {
    const r = JSON.parse(v);
    if (!r || typeof r.private !== 'string' || !r.shared) throw Error();
    return r;
  } catch {
    throw Error('Invalid shared history page.');
  }
}
async function read(client: SF.SharedLibraryReadClient, options: Record<string, unknown>) {
  try {
    const before = await client.status(),
      result = await client.handle.timingRead(options);
    if (result.databaseId !== before.databaseId || result.recoveryId !== before.recoveryId) throw C.stale();
    return result;
  } catch (e: unknown) {
    if ((['QUERY_CHANGED', 'SNAPSHOT_CHANGED'] as unknown[]).includes((e as SF.CodedFailure).code)) throw C.stale();
    throw e;
  }
}
function mappedRecord(
  r: any, // any: wire data (a record row of the library's reply)
  client: SF.SharedLibraryReadClient
) {
  return {
    id:
      r.sourceId === client.installationId && r.originLapId
        ? r.originLapId
        : 'shared:' + JSON.stringify([r.sourceId, r.sessionId, r.lapId]),
    readOnly: r.sourceId !== client.installationId || !r.originLapId,
    sessionId: scoped(r.sourceId, r.sessionId, client.installationId),
    trackId: scoped(r.sourceId, r.trackId, client.installationId),
    driverId: scoped(r.sourceId, r.driverId, client.installationId),
    carId: client.localId(r.carId),
    lane: r.lane,
    lapNumber: r.lapNumber,
    time: r.durationMs,
    date: r.startedAt || r.savedAt || '',
    dateBasis: r.startedAt ? 'started' : r.savedAt ? 'saved' : null,
    noPersonalBest: false,
    noTrackRecord: false
  };
}
// ---- records of races that did not reach the shared library (2.3.0) ----
// The records the library shows only hold the races it accepted. A race of this computer that is still on its way, held for attention or refused keeps
// its laps here; its track record and personal bests count too, marked pendingLibrary, until the library has the race. Only this computer's own sessions
// that the library does not have (or has an older copy of: a correction still waiting) count, so a lap is never counted twice.
async function undeliveredRecords(
  base: any, // any: the local repository (data-repository.ts or the SQLite one), whose reads give the history pages
  client: SF.SharedLibraryReadClient,
  pool: string,
  token: unknown,
  only: { trackId?: string; driverIds?: string[] } = {}
) {
  // (performance: the races still on their way, held or refused are the ones in the delivery list of this computer with that state; one read of that list
  // instead of a question to the library for every race that holds a record, which took seconds with a few hundred races)
  let waiting = null;
  try {
    const sum = client.storage && typeof client.storage.summary === 'function' ? await client.storage.summary() : null;
    if (sum && Array.isArray(sum.deliveries))
      waiting = new Set<string>(
        sum.deliveries
          .filter(
            (d: { transport?: string; status?: string } | null) =>
              d && (!d.transport || d.transport === 'engine') && (['pending', 'attention'] as unknown[]).includes(d.status)
          )
          .map((d: { sessionId: string }) => d.sessionId)
      );
  } catch {
    waiting = null; // (then each race is asked about, as before)
  }
  // (and nothing is waiting, as after almost every race: the local records are not even read)
  if (waiting && !waiting.size) return { tracks: [], personal: [], refs: { tracks: [], drivers: [], slotcars: [], sessions: [] } };
  // (a few races wait: only their own laps are read, and their best laps are the candidates, instead of every local record of every race)
  if (waiting && waiting.size <= 50) {
    const out = { tracks: [], personal: [], refs: { tracks: [], drivers: [], slotcars: [], sessions: [] } },
      best = { tracks: new Map<string, Record<string, unknown>>(), personal: new Map<string, Record<string, unknown>>() },
      tokens = pool === 'tokens';
    for (const sessionId of waiting) {
      const full = await Promise.resolve()
        .then(() => base.historySession(pool, sessionId, { exportAll: true }))
        .catch(() => null);
      if (!full || !Array.isArray(full.laps)) continue;
      for (const k of Object.keys(out.refs)) (out.refs as Record<string, unknown[]>)[k].push(...((full.refs && full.refs[k]) || []));
      for (const l of full.laps) {
        if (!!l.token !== tokens || !(Number(l.time) > 0)) continue;
        if (only.trackId && l.trackId !== only.trackId) continue;
        if (only.driverIds && !only.driverIds.includes(l.driverId)) continue;
        for (const kind of ['tracks', 'personal']) {
          if (l[kind === 'tracks' ? 'noTrackRecord' : 'noPersonalBest'] || (tokens && kind === 'personal' && !l.driverId)) continue;
          const key = kind === 'tracks' ? l.trackId || '' : (l.trackId || '') + '\n' + (l.driverId || ''),
            old = (best as Record<string, Map<string, Record<string, unknown>>>)[kind].get(key);
          if (!old || Number(l.time) < Number(old.time)) (best as Record<string, Map<string, Record<string, unknown>>>)[kind].set(key, l);
        }
      }
    }
    for (const kind of ['tracks', 'personal'])
      (out as Record<string, unknown>)[kind] = [...(best as Record<string, Map<string, Record<string, unknown>>>)[kind].values()].map(
        l => ({
          ...l,
          pendingLibrary: true
        })
      );
    return out;
  }
  const first = await base.historyPage(pool),
    out = { tracks: [], personal: [], refs: first.refs };
  for (const section of ['tracks', 'personal']) {
    const items = [...first[section].items];
    let next = first[section].next,
      pages = 0;
    while (next && pages++ < 25) {
      const p = await base.historyPage(pool, { [section]: next });
      items.push(...p[section].items);
      for (const k of Object.keys(out.refs)) out.refs[k].push(...(p.refs[k] || []));
      next = p[section].next;
    }
    (out as Record<string, unknown>)[section] = items.filter(
      r => (!only.trackId || r.trackId === only.trackId) && (!only.driverIds || only.driverIds.includes(r.driverId))
    );
  }
  const known = new Map<string, Promise<boolean>>();
  const undelivered = async (sessionId: string) => {
    if (!sessionId) return false;
    if (waiting) return waiting.has(sessionId);
    if (!known.has(sessionId))
      known.set(
        sessionId,
        (async () => {
          const st = await read(client, { kind: 'sessionState', sourceId: client.installationId, sessionId, token });
          if (!st.row) return true; // (never reached the library)
          if (st.row.state !== 'active') return false; // (withdrawn: it does not count anywhere)
          const saved = await Promise.resolve()
            .then(() => base.historySession(pool, sessionId, { revision: first.revision, summaryOnly: true }))
            .catch(() => null);
          return ['pending', 'attention'].includes(saved?.deliveryStatus);
        })()
      );
    return known.get(sessionId);
  };
  for (const section of ['tracks', 'personal']) {
    const kept = [];
    for (const r of (out as Record<string, { sessionId: string }[]>)[section])
      if (await undelivered(r.sessionId)) kept.push({ ...r, pendingLibrary: true });
    (out as Record<string, unknown>)[section] = kept;
  }
  return out;
}
const recordKey = (section: string, r: SF.SharedLibraryRecordLike) => (section === 'tracks' ? r.trackId : r.trackId + '\n' + r.driverId);
// a page of library records with the faster local ones in place (a key that is not on this page is added on the last page only)
function mergeRecords<T extends SF.SharedLibraryRecordLike>(section: string, items: T[], local: T[], lastPage: boolean) {
  const out = items.slice();
  for (const l of local) {
    const i = out.findIndex((r: T) => recordKey(section, r) === recordKey(section, l));
    if (i >= 0) {
      if (Number(l.time) < Number(out[i].time)) out[i] = l;
    } else if (lastPage) out.push(l);
  }
  return out;
}
async function historyPage(
  base: any, // any: the local repository (data-repository.ts or the SQLite one), whose reads give the history pages
  client: SF.SharedLibraryReadClient,
  pool: string,
  options: unknown = {}
) {
  const o = H.options(pool, options),
    active = (Object.values(o) as { revision: string }[]).filter(Boolean),
    expected = active.length ? decode(active[0].revision) : null;
  if (active.some(c => c.revision !== active[0].revision)) throw C.stale();
  const local = await base.historyPage(pool);
  if (expected && local.revision !== expected.private) throw C.stale();
  let token = expected?.shared;
  const sections: any = {}, // any: the record pages made here, and the token pool's pages of the local repository, changed in place
    refs = local.refs;
  if (!token) token = (await read(client, { kind: 'resultSessions', sourceId: client.installationId, limit: 1 })).token;
  let pendingOnce = null;
  for (const section of ['tracks', 'personal']) {
    if (pool === 'tokens') continue;
    const page = await read(client, {
      kind: 'records',
      grouping: 'timing',
      scope: section === 'tracks' ? 'track' : 'personal',
      sourceId: client.installationId, // (SlotForge Grid) only the races of this app, not those other apps put in the shared library
      offset: o[section]?.offset || 0,
      limit: 40,
      token
    });
    token = page.token;
    sections[section] = { items: page.rows.map((r: unknown) => mappedRecord(r, client)), nextOffset: page.nextOffset };
    {
      // (the records of races that did not reach the library yet). (2.4.0 review) on every page, not only the first: a faster local lap
      // whose key the library holds on a later page was shown nowhere
      const first = !pendingOnce;
      const pending = (pendingOnce ||= await undeliveredRecords(base, client, pool, token)); // (once for both sections)
      // (a key the library holds on an earlier page is not added again on the last page)
      let local = pending[section];
      if (page.nextOffset === null && o[section]?.offset > 0) {
        const kept = [];
        for (const l of local) {
          if (sections[section].items.some((r: SF.SharedLibraryRecordLike) => recordKey(section, r) === recordKey(section, l)))
            kept.push(l);
          else {
            const held = await read(client, {
              kind: 'records',
              scope: section === 'tracks' ? 'track' : 'personal',
              sourceId: client.installationId,
              trackId: l.trackId,
              ...(section === 'personal' ? { driverId: l.driverId } : {}),
              limit: 1,
              token
            });
            if (!held.rows.length) kept.push(l);
          }
        }
        local = kept;
      }
      sections[section].items = mergeRecords(section, sections[section].items, local, page.nextOffset === null);
      if (first) for (const k of Object.keys(refs)) refs[k].push(...(pending.refs[k] || []));
    }
    // (audit 2026-11, speed) the track and car of every row in one request, not two per row one after another
    // (a request holds at most 100 references: fifty rows)
    const mapped = page.rows.map((r: unknown) => mappedRecord(r, client)),
      wanted = page.rows.flatMap((r: { sourceId?: string; trackId?: string }, i: number) => [
        { entity: 'tracks', id: r.sourceId === client.installationId ? r.trackId : '' },
        { entity: 'slotcars', id: mapped[i].carId }
      ]),
      looked = [];
    for (let at = 0; at < wanted.length; at += 100) looked.push(...(await base.historyReferences(wanted.slice(at, at + 100))));
    for (let i = 0; i < page.rows.length; i++) {
      const r = page.rows[i],
        m = mapped[i],
        track = looked[2 * i],
        car = looked[2 * i + 1];
      refs.tracks.push({ ...H.pick(track, H.TRACK), id: m.trackId, name: r.trackName });
      refs.drivers.push({ id: m.driverId, name: r.driverName || 'Unknown driver' });
      refs.slotcars.push({ ...H.pick(car, ['scale']), id: m.carId, name: r.carName, model: r.carName });
      refs.sessions.push({ id: m.sessionId, setupName: r.sessionName });
    }
  }
  if (pool === 'tokens') {
    const p = await base.historyPage(
      pool,
      Object.fromEntries(['tracks', 'personal'].map(k => [k, o[k] ? { ...o[k], revision: local.revision } : null]))
    );
    sections.tracks = p.tracks;
    sections.personal = p.personal;
    Object.keys(refs).forEach(k => refs[k].push(...(p.refs[k] || [])));
  }
  const sessions = await require('./shared-library-results').sessions(base, client, pool, o.sessions, local.revision, token, read);
  const revision = tokenString({ private: local.revision, shared: token });
  for (const section of ['tracks', 'personal']) {
    const p = sections[section];
    if (pool === 'tokens') {
      if (p.next) p.next = { ...p.next, revision };
    } else {
      p.next = p.nextOffset === null ? null : { pool, section, revision, offset: p.nextOffset };
      delete p.nextOffset;
    }
  }
  if (sessions.next) sessions.next = { ...sessions.next, pool, section: 'sessions', revision };
  return { ...local, ...sections, sessions, revision, refs };
}
async function historySession(
  base: any, // any: the local repository (data-repository.ts or the SQLite one), whose reads give the history pages
  client: SF.SharedLibraryReadClient,
  pool: string,
  id: string,
  options: { revision?: string; [option: string]: unknown } = {}
) {
  const revision = options.revision || (await historyPage(base, client, pool)).revision,
    r = decode(revision);
  return require('./shared-library-results').detail(base, client, pool, id, options, r, read);
}
async function carStatistics(client: SF.SharedLibraryReadClient, id: string, car: SF.Slotcar & { sharedLibrary?: { carId?: string } }) {
  const carId = car.sharedLibrary?.carId || client.canonicalId(id),
    own = client.installationId, // (SlotForge Grid) a shared car, but only the races this app drove it in
    page = await read(client, { kind: 'carStatistics', carId, sourceId: own, limit: 100 }),
    s = page.summary;
  const since =
    car.serviceDate && Number.isFinite(Date.parse(car.serviceDate))
      ? (
          await read(client, {
            kind: 'carStatistics',
            carId,
            sourceId: own,
            from: new Date(car.serviceDate).toISOString(),
            limit: 1,
            token: page.token
          })
        ).summary
      : s;
  const distance = (x: { distanceComplete?: boolean; distanceM?: number }) => (x.distanceComplete ? x.distanceM : null);
  const tracks = page.tracks.rows.map(
    (
      r: any // any: wire data (rows of the library's reply)
    ) => ({
      trackId: scoped(r.sourceId, r.trackId, client.installationId),
      name: r.trackName,
      laps: r.validLaps,
      best: r.bestPersonalLapMs ?? r.bestTrackLapMs,
      avg: r.averageLapMs
    })
  );
  const fast = tracks
    .filter((r: { best: number | null }) => r.best !== null)
    .sort((a: { best: number }, b: { best: number }) => a.best - b.best)[0];
  return {
    mileage: { laps: s.recordedLaps, distance: distance(s) },
    mileageSince: { laps: since.recordedLaps, distance: distance(since) },
    lastDriven: s.lastDrivenAt || '',
    sessions: s.acceptedSessions,
    wins: s.overallWins,
    deslots: null,
    fastest: fast ? { time: fast.best, trackId: fast.trackId, trackName: fast.name } : null,
    tracks,
    tracksTotal: page.tracks.total,
    shared: true
  };
}
async function homeStatistics(
  base: any, // any: the local repository (data-repository.ts or the SQLite one), whose reads give the history pages
  client: SF.SharedLibraryReadClient,
  options: unknown
) {
  const o = D.options(options),
    now = new Date(o.now),
    week = Home.weekStart(now).toISOString(),
    own = client.installationId;
  // (SlotForge Grid) Home counts only the races of this app (sourceId), not those other apps put in the shared library
  const global = await read(client, { kind: 'home', sourceId: own, weekStart: week }),
    token = global.token,
    drivers = await base.list('drivers'),
    driverName = (id: unknown) => drivers.find((d: SF.Driver) => d.id === id)?.name || 'Unknown driver',
    cards: any = {}; // any: the cards by key, each of its own shape (as the Home statistics of the local repository give them)
  const needYear = o.boards.some((b: { period?: string; key: string }) => b.period === 'year' && ['top', 'mileage'].includes(b.key)),
    year = needYear
      ? await read(client, { kind: 'home', sourceId: own, from: Home.yearStart(now).toISOString(), weekStart: week, token })
      : global;
  const recordRows = o.trackId
    ? (await read(client, { kind: 'records', scope: 'track', sort: 'time', sourceId: own, trackId: o.trackId, limit: 100, token })).rows
    : [];
  let best = recordRows.sort((a: { durationMs: number }, b: { durationMs: number }) => a.durationMs - b.durationMs)[0];
  // (2.3.0: a race that did not reach the library still holds its records here)
  const pending = o.trackId
    ? await undeliveredRecords(base, client, 'racing', token, { trackId: o.trackId }).catch(() => ({
        tracks: [],
        personal: [],
        refs: { slotcars: [], sessions: [] }
      }))
    : { tracks: [], personal: [], refs: { slotcars: [], sessions: [] } };
  const localTrack: any = pending.tracks[0]; // any: a lap of the local repository's history page
  if (localTrack && (!best || Number(localTrack.time) < best.durationMs)) {
    const car = (pending.refs.slotcars || []).find((c: SF.Slotcar) => c.id === localTrack.carId),
      session = (pending.refs.sessions || []).find((x: SF.Session) => x.id === localTrack.sessionId);
    best = {
      durationMs: Number(localTrack.time),
      driverId: localTrack.driverId,
      driverName: '',
      carName: car ? car.name || [car.brand, car.manufacturer, car.model].filter(Boolean).join(' ') : '',
      startedAt: localTrack.date || '',
      savedAt: '',
      sessionName: session?.setupName || '',
      pendingLibrary: true
    };
  }
  const grid: any[] = []; // any: the rows of the Personal bests card (time null for a driver with no lap), sorted after a filter of the nulls that TypeScript cannot follow
  for (const g of o.grid) {
    if (grid.some(r => r.driverId === g.driverId) || !g.driverId) continue;
    const p = o.trackId
      ? await read(client, {
          kind: 'records',
          scope: 'personal',
          sort: 'time',
          sourceId: own,
          trackId: o.trackId,
          driverId: g.driverId,
          limit: 100,
          token
        })
      : { rows: [] };
    let r = p.rows.sort((a: { durationMs: number }, b: { durationMs: number }) => a.durationMs - b.durationMs)[0];
    const mine: any = pending.personal.find((x: { driverId?: string }) => x.driverId === g.driverId); // any: a lap of the local repository's history page
    if (mine && (!r || Number(mine.time) < r.durationMs)) {
      const car = (pending.refs.slotcars || []).find((c: SF.Slotcar) => c.id === mine.carId);
      r = {
        durationMs: Number(mine.time),
        carName: car ? car.name || [car.brand, car.manufacturer, car.model].filter(Boolean).join(' ') : '',
        startedAt: mine.date || ((pending.refs.sessions || []).find((x: SF.Session) => x.id === mine.sessionId) || {}).date || ''
      };
    }
    grid.push({
      driverId: g.driverId,
      name: driverName(g.driverId),
      color: g.color,
      time: r?.durationMs ?? null,
      text: r ? E.fmtTime(r.durationMs) : '–',
      car: (r && r.carName) || '', // (2.5.3: the car and the day of that lap, for the two-driver card)
      date: (r && (r.startedAt || r.savedAt)) || ''
    });
  }
  for (const b of o.boards) {
    const view = b.period === 'year' ? year : global;
    if (b.key === 'glance')
      cards[b.key] = {
        glance: {
          races: global.summary.acceptedSessions,
          laps: global.summary.recordedLaps,
          distance: global.summary.distanceComplete ? global.summary.distanceM : null,
          wins: global.topWinners?.length
            ? { name: global.topWinners[0].teamName || global.topWinners[0].driverName, count: global.topWinners[0].wins }
            : null
        }
      };
    if (b.key === 'bests') cards[b.key] = { bests: grid };
    if (b.key === 'record') {
      const nearest = grid.filter(x => x.time !== null).sort((a, b) => a.time - b.time)[0];
      cards[b.key] = {
        rec: !o.trackId
          ? null
          : {
              record: best
                ? {
                    time: best.durationMs,
                    text: E.fmtTime(best.durationMs),
                    driver: best.driverName || driverName(best.driverId),
                    car: best.carName,
                    date: best.startedAt || best.savedAt || '',
                    dateBasis: best.startedAt ? 'started' : best.savedAt ? 'saved' : null,
                    setupName: best.sessionName || '',
                    ...(best.pendingLibrary ? { pendingLibrary: true } : {})
                  }
                : null,
              line:
                best && nearest
                  ? nearest.time <= best.durationMs
                    ? nearest.name + ' is on the grid and holds the record.'
                    : `Closest on the grid: ${nearest.name}, ${E.fmtTime(nearest.time)} (+${E.fmtTime(nearest.time - best.durationMs)}).`
                  : ''
            }
      };
    }
    if (b.key === 'mileage')
      cards[b.key] = {
        mileage: view.topDistanceCars.slice(0, b.count).map(
          (
            c: any // any: wire data (rows of the library's reply)
          ) => ({
            carId: client.localId(c.carId),
            name: c.carName,
            picture: '',
            laps: c.recordedLaps,
            distance: c.unknownDistanceLaps ? null : c.distanceM
          })
        )
      };
    if (b.key === 'top')
      cards[b.key] = {
        topPeriod: b.period,
        top: (view.topWinners || [])
          .slice(0, b.count)
          .map((w: any) => ({ name: w.teamName || w.driverName, count: w.wins, date: w.lastWinAt || '' })) // any: wire data (rows of the library's reply)
      };
    if (b.key === 'recent')
      cards[b.key] = {
        recent: global.recentSessions.slice(0, b.count).map(
          (
            s: any // any: wire data (rows of the library's reply)
          ) => ({
            id: scoped(s.sourceId, s.sessionId, own),
            date: s.startedAt || s.savedAt || '',
            dateBasis: s.startedAt ? 'started' : s.savedAt ? 'saved' : null,
            name: s.name,
            kind: s.sessionType || 'Race',
            result: s.winnerName ? s.winnerName + ' won' : ''
          })
        )
      };
    if (b.key === 'records') {
      const p = await read(client, { kind: 'records', scope: 'track', sourceId: own, limit: Math.min(100, b.count * 4), token });
      cards[b.key] = {
        records: p.rows.slice(0, b.count).map(
          (
            r: any // any: wire data (rows of the library's reply)
          ) => ({
            trackId: scoped(r.sourceId, r.trackId, own),
            trackName: r.trackName,
            time: r.durationMs,
            text: E.fmtTime(r.durationMs),
            driver: r.driverName,
            car: r.carName,
            date: r.startedAt || r.savedAt || '',
            dateBasis: r.startedAt ? 'started' : r.savedAt ? 'saved' : null
          })
        )
      };
    }
    if (b.key === 'fastest') {
      const p = await read(client, {
        kind: 'records',
        scope: 'personal',
        sort: 'time',
        from: week,
        sourceId: own,
        ...(b.scope !== 'all' && o.trackId ? { trackId: o.trackId } : {}),
        limit: 100,
        token
      });
      const tracks = new Map<
        string | undefined,
        {
          trackId: string | undefined;
          trackName: string;
          rows: { driverId: string | undefined; driver: string; time: number; text: string }[];
        }
      >();
      for (const r of p.rows) {
        const id = scoped(r.sourceId, r.trackId, own);
        if (!tracks.has(id)) tracks.set(id, { trackId: id, trackName: r.trackName, rows: [] });
        const rows = tracks.get(id)!.rows,
          driverId = scoped(r.sourceId, r.driverId, own),
          old = rows.find(x => x.driverId === driverId);
        if (!old || r.durationMs < old.time) {
          if (old) rows.splice(rows.indexOf(old), 1);
          rows.push({ driverId, driver: r.driverName, time: r.durationMs, text: E.fmtTime(r.durationMs) });
        }
      }
      cards[b.key] = {
        fastestScope: b.scope,
        fastest: {
          since: week,
          tracks: [...tracks.values()].map(t => ({ ...t, rows: t.rows.sort((a, b) => a.time - b.time).slice(0, b.count) }))
        }
      };
    }
  }
  const s = global.recentSessions[0],
    last: any = s // any: the Last session card, filled in below with its podium and why it may be empty
      ? {
          label: 'Last session',
          date: s.startedAt || s.savedAt || '',
          dateBasis: s.startedAt ? 'started' : s.savedAt ? 'saved' : null,
          setupName: s.name,
          trackName: s.trackName,
          podium: [],
          fastest: null
        }
      : null;
  if (last) {
    const head = await client.handle.historyRead({ kind: 'detail', sourceId: s.sourceId, sessionId: s.sessionId }),
      body = head.body;
    if (body?.race) {
      const entries = new Map<string, { displayName?: string; carName?: string }>(
        body.race.participants.map((p: { id: string }) => [p.id, p])
      );
      last.podium = (body.context?.classification || [])
        .filter(
          (a: { scope?: string; position: number | null; status?: string }) =>
            a.scope === 'overall' && a.position !== null && a.status !== 'disqualified'
        )
        .sort((a: { position: number }, b: { position: number }) => a.position - b.position)
        .slice(0, 3)
        .map((a: { position: number; participantId: string; laps: number | null }) => ({
          pos: a.position,
          name: entries.get(a.participantId)?.displayName || entries.get(a.participantId)?.carName || 'Unknown driver',
          detail: a.laps === null ? '' : a.laps + ' laps'
        }));
    }
    last.emptyReason = 'No verified classification was supplied for this session.';
    // (still the same library: a small read with the token. 2.4.0, speed: it was a whole Home statistics read again, 2 to 5 s with a large history)
    await read(client, { kind: 'resultSessions', limit: 1, token });
  }
  // (2.4.0) the new cards (Grid form, Head to head, Milestones, Heat standings) and the races a week of At a glance: from the sessions and laps
  // that are kept on this computer, as without a shared library
  const LOCAL = ['form', 'h2h', 'milestones', 'heats'],
    local = o.boards.filter((b: { key: string }) => LOCAL.includes(b.key) || b.key === 'glance');
  if (local.length && typeof base.homeStatistics === 'function') {
    try {
      const mine = await base.homeStatistics({ ...o, boards: local });
      for (const b of local) {
        const c = (mine && mine.cards && mine.cards[b.key]) || {};
        if (b.key === 'glance') {
          if (cards.glance && c.glanceWeeks) cards.glance.glanceWeeks = c.glanceWeeks;
        } else cards[b.key] = c;
      }
    } catch {
      /* The library's own cards still show; the new ones say they have nothing yet. */
    }
  }
  return { last, cards };
}
module.exports = {
  read,
  scoped,
  mappedRecord,
  mergeRecords,
  undeliveredRecords,
  historyPage,
  historySession,
  carStatistics,
  homeStatistics
};
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
