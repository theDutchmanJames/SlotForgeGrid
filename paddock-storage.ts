'use strict';
import type { SqliteRepository } from './sqlite-repository.ts';
import type { SqliteClient } from './sqlite-client.ts';
const { randomUUID } = require('node:crypto');
const Records = require('./paddockrecords');
const { hash, profilePatch, validateProfile, COPY_FIELDS, receiptWarnings } = require('./paddock');
const copy = <T>(x: T): T => structuredClone(x);
const fields = ['id', 'brand', 'manufacturer', 'model', 'raceClass', 'paddock'];
function project(row: SF.Slotcar) {
  return Object.fromEntries(fields.filter(k => Object.hasOwn(row, k)).map(k => [k, copy(row[k])]));
}
function version(row: SF.Slotcar) {
  return hash(project(row));
}
function deliverySummary(d: SF.PaddockStoredDelivery) {
  return {
    format: d.payload?.format || 'timing-v1',
    key: require('./delivery-key').keyOf(d.payload),
    sessionId: d.payload?.sessionId || d.sessionId || '',
    name: d.name || d.payload?.name || 'Saved session',
    revision: d.payload?.revision,
    status: d.status,
    error: d.error || '',
    databaseId: d.payload?.databaseId || d.databaseId,
    receivedAt: d.receipt?.receivedAt,
    warnings: receiptWarnings(d),
    receiptCheckedAt: d.receiptCheckedAt,
    receiptCheckError: d.receiptCheckError || '',
    transport: d.transport || 'network',
    convertFailed: require('./shared-library-history').failed(d),
    neverShared: require('./shared-library-history').neverShared(d)
  };
}
class JsonPaddockStorage {
  // (TypeScript: the fields the methods set, type-only)
  declare db: SF.PaddockJsonDb;
  declare pictureSequence: number;
  declare pictures: WeakMap<SF.Slotcar, { source?: string; key: string }>;
  collectionAdapter() {
    const M = require('./paddock-collection-store'),
      d = this.db.data;
    return {
      connection: () => this.state().connection,
      source: () => this.state().sourceId,
      catalog: () => this.state().catalogue,
      car: (id: string) => d.slotcars.find((c: SF.Slotcar) => c.id === id),
      get: (id: string) => (d[M.ROOT] || []).find((r: { id: string }) => r.id === id) || null,
      put: (row: unknown) => {
        d[M.ROOT] = [...(d[M.ROOT] || []), copy(row)];
      },
      patch: (id: unknown, parts: any, value: unknown) => {
        // any: a path, read by its parts (dynamic key)
        d[M.ROOT] = (d[M.ROOT] || []).map((row: any) => {
          // any: a stored row, walked by the parts of a path (dynamic key)
          if (row.id !== id) return row;
          const next = copy(row);
          let p = next;
          for (const k of parts.slice(0, -1)) p = p[k];
          p[parts.at(-1)] = copy(value);
          return next;
        });
      },
      counts: () => ({ cars: d.slotcars.length, sessions: d.sessions.length }),
      inventory: () => ({
        cars: d.slotcars.map((c: any) => ({
          // any: a car of db.ts's data, with its Paddock link (not in SF.Slotcar)
          id: c.id,
          ...Object.fromEntries(['name', 'brand', 'manufacturer', 'model', 'reference'].map(k => [k, c[k] || ''])),
          paddock: c.paddock ? { databaseId: c.paddock.databaseId, carId: c.paddock.carId } : null
        })),
        sessions: d.sessions.map((s: SF.Session) => ({ id: s.id, name: s.setupName || s.id, delivered: !!s.paddockDelivery })),
        laps: d.laps.length
      })
    };
  }
  collectionRead(o: unknown) {
    return copy(require('./paddock-collection-store').read(this.collectionAdapter(), o));
  }
  async collectionChange(o: unknown) {
    const M = require('./paddock-collection-store'),
      d = this.db.data,
      before = d[M.ROOT];
    let after;
    try {
      let value;
      try {
        value = M.change(this.collectionAdapter(), o);
      } finally {
        after = d[M.ROOT];
      }
      await this.commit();
      return value;
    } catch (e) {
      if (d[M.ROOT] === after) {
        if (before === undefined) delete d[M.ROOT];
        else d[M.ROOT] = before;
      }
      throw e;
    }
  }
  historicalAdapter() {
    const S = require('./paddock-historical-store'),
      E = require('./paddock-historical-evidence'),
      d = this.db.data;
    return {
      connection: () => this.state().connection,
      source: () => this.state().sourceId,
      mappings: (id: string) => require('./paddock-collection-store').mappings(this.collectionAdapter(), id),
      evidence: (id: string) =>
        E.capture(
          d.sessions.find((s: SF.Session) => s.id === id),
          d.laps.filter((l: SF.Lap) => l.sessionId === id)
        ),
      list: () => [...(d[S.ROOT] || [])].reverse().map(S.summary),
      get: (id: string, full = false) => {
        const row = (d[S.ROOT] || []).find((r: { id: string }) => r.id === id);
        if (!row) return null;
        if (full) return copy(row);
        const { evidence, request, upload, ...light } = row;
        return copy({ ...light, request: row.identity });
      },
      put: (row: { id: string }) => {
        const old = (d[S.ROOT] || []).find((r: { id: string }) => r.id === row.id);
        const next = old ? { ...old, ...row, request: old.request } : copy(row);
        d[S.ROOT] = [...(d[S.ROOT] || []).filter((r: { id: string }) => r.id !== row.id), { ...next, summary: S.summary(next) }];
      }
    };
  }
  historicalRead(o: unknown) {
    return require('./paddock-historical-store').read(this.historicalAdapter(), o);
  }
  async historicalChange(o: unknown) {
    const S = require('./paddock-historical-store'),
      d = this.db.data,
      before = d[S.ROOT];
    let after;
    try {
      let r;
      try {
        r = S.change(this.historicalAdapter(), o);
      } finally {
        after = d[S.ROOT];
      }
      await this.commit();
      return r;
    } catch (e) {
      if (d[S.ROOT] === after) {
        if (before === undefined) delete d[S.ROOT];
        else d[S.ROOT] = before;
      }
      throw e;
    }
  }

  historySyncAdapter() {
    const data = this.db.data;
    return {
      connection: () => this.state().connection,
      field: (table: string, id: string, path: string[]) =>
        path.reduce(
          (v: any, k: string) => v?.[k], // any: a value of a stored row, walked by a path (dynamic key)
          (data[table] || []).find((r: { id: string }) => r.id === id)
        ),
      get: (table: string, id: string) => copy((data[table] || []).find((r: { id: string }) => r.id === id) || null),
      rows: (table: string, db: string) =>
        (data[table] || [])
          .filter((r: { databaseId?: string }) => r.databaseId === db)
          .map((r: { id: string; route?: unknown; stageId?: unknown }) => ({ id: r.id, route: r.route, stageId: r.stageId })),
      put: (table: string, row: { id: string }) => {
        data[table] = [...(data[table] || []).filter((r: { id: string }) => r.id !== row.id), copy(row)];
      },
      erase: (table: string, id: string) => {
        data[table] = (data[table] || []).filter((r: { id: string }) => r.id !== id);
      }
    };
  }
  async historySyncRead(o: unknown) {
    return require('./paddock-history-sync-store').read(this.historySyncAdapter(), o);
  }
  async historySyncChange(input: unknown) {
    const S = require('./paddock-history-sync-store'),
      keys = [S.STATE, S.STAGE, 'paddockHistoryCache'],
      data = this.db.data,
      before = keys.map(k => data[k]);
    let after!: unknown[];
    try {
      let value;
      try {
        value = S.apply(this.historySyncAdapter(), input);
      } finally {
        after = keys.map(k => data[k]);
      }
      await this.commit();
      return value;
    } catch (e) {
      keys.forEach((k, i) => {
        if (data[k] === after[i]) {
          if (before[i] === undefined) delete data[k];
          else data[k] = before[i];
        }
      });
      throw e;
    }
  }

  async historyMatches(rows: any, databaseId: string) {
    // any: wire data (Paddock's history results)
    const H = require('./paddock-history');
    return Object.fromEntries(
      rows.map((r: any) => {
        // any: wire data (a Paddock history result)
        const d = this.db.data.sessions.find((s: SF.Session) => s.id === r.sessionId)?.paddockDelivery;
        return [JSON.stringify([r.sourceId, r.sessionId]), d ? H.matches(r, [deliverySummary(d)], databaseId) : null];
      })
    );
  }
  async historyCacheGet(id: string) {
    return copy((this.db.data.paddockHistoryCache || []).find((r: { id: string }) => r.id === id) || null);
  }
  async historyCachePut(row: { id: string }) {
    const prior = this.db.data.paddockHistoryCache;
    const next = [...(prior || []).filter((r: { id: string }) => r.id !== row.id), copy(row)];
    this.db.data.paddockHistoryCache = next;
    try {
      await this.commit();
      return { cached: true };
    } catch (e) {
      if (this.db.data.paddockHistoryCache === next) {
        if (prior === undefined) delete this.db.data.paddockHistoryCache;
        else this.db.data.paddockHistoryCache = prior;
      }
      throw e;
    }
  }

  async sharedRead(o: { kind?: string; id?: string }) {
    const S = require('./paddock-shared-store'),
      data = this.db.data;
    if (o.kind === 'policy') return copy(data[S.POLICY] || {});
    const rows = data[S.ROOT] || [];
    return copy(o.kind === 'get' ? rows.find((r: { id: string }) => r.id === o.id) || null : rows.map(S.summary));
  }
  async sharedChange(input: unknown) {
    const S = require('./paddock-shared-store'),
      data = this.db.data,
      before = data[S.ROOT],
      policy = data[S.POLICY];
    let after, afterPolicy;
    try {
      const result = S.change(
        {
          get: (id: string) => (data[S.ROOT] || []).find((r: { id: string }) => r.id === id),
          put: (row: { id: string }) => {
            data[S.ROOT] = [...(data[S.ROOT] || []).filter((r: { id: string }) => r.id !== row.id), copy(row)];
          },
          policy: (v: unknown) => {
            data[S.POLICY] = v;
          }
        },
        input
      );
      after = data[S.ROOT];
      afterPolicy = data[S.POLICY];
      await this.commit();
      return result;
    } catch (e) {
      if (data[S.ROOT] === after) {
        if (before === undefined) delete data[S.ROOT];
        else data[S.ROOT] = before;
      }
      if (data[S.POLICY] === afterPolicy) {
        if (policy === undefined) delete data[S.POLICY];
        else data[S.POLICY] = policy;
      }
      throw e;
    }
  }

  localAdapter() {
    const T = require('./paddock-local-transfers'),
      db = this.db.data;
    return {
      connection: () => this.state().connection,
      sourceId: () => this.state().sourceId,
      car: (id: string) => db.slotcars.find((c: SF.Slotcar) => c.id === id),
      revision: () => null,
      className: (id?: string) => db.raceclasses.find((c: SF.RaceClass) => c.id === id)?.name || '',
      linked: (databaseId: string, carId: string) =>
        db.slotcars.find((c: any) => c.paddock?.databaseId === databaseId && c.paddock.carId === carId), // any: a car of db.ts's data, with its Paddock link (not in SF.Slotcar)
      get: (id: string | undefined, full = false) => {
        const x = db[T.ROOT]?.find((x: { id: string }) => x.id === id);
        return x ? { ...x, request: full ? x.request : x.identity } : null;
      },
      list: () => (db[T.ROOT] || []).map((x: { summary: unknown }) => copy(x.summary)),
      put: (id: string, x: object) => {
        db[T.ROOT] = [...(db[T.ROOT] || []), { id, ...x }];
      },
      part: (id: string, key: string, x: unknown) => {
        db[T.ROOT] = db[T.ROOT].map((row: { id: string }) => (row.id === id ? { ...row, [key]: x } : row));
      },
      link: (p: any, id: string) => {
        // any: a Paddock car profile (wire data, checked by paddock.ts validateProfile)
        const row = db.slotcars.find((c: SF.Slotcar) => c.id === id);
        if (!row || row.paddock || db.slotcars.some((c: any) => c.paddock?.databaseId === p.databaseId && c.paddock.carId === p.car.id))
          // any: a car of db.ts's data, with its Paddock link (not in SF.Slotcar)
          throw Object.assign(Error('This physical car already has a link.'), { code: 'LINK_CONFLICT' }); // (2.4.0 review)
        Object.assign(row, profilePatch(p, db.raceclasses));
        this.db.touch(row);
      }
    };
  }
  async localRead(options: { kind?: string; id?: string; full?: boolean }) {
    const a = this.localAdapter();
    if (options.kind === 'source') return a.sourceId();
    if (options.kind === 'list') return a.list();
    if (options.kind === 'preview') return require('./paddock-local-transfers').preview(a, options.id);
    if (options.kind === 'get') return copy(a.get(options.id, options.full === true));
    throw Error('Invalid local transfer read.');
  }
  async localChange(input: { transferId?: string; action?: string }) {
    const T = require('./paddock-local-transfers'),
      db = this.db.data,
      before = db[T.ROOT],
      classes = new Set<string>(db.raceclasses.map((c: SF.RaceClass) => c.id));
    const id = before?.find((x: { id: string }) => x.id === input.transferId)?.summary.localId,
      row = input.action === 'apply' ? db.slotcars.find((c: SF.Slotcar) => c.id === id) : null,
      saved = row ? { ...row } : null;
    let after,
      afterRow,
      created: string[] = [];
    try {
      let value;
      try {
        value = T.change(this.localAdapter(), input);
      } finally {
        after = db[T.ROOT];
        afterRow = row ? { ...row } : null;
        created = db.raceclasses.filter((c: SF.RaceClass) => !classes.has(c.id)).map((c: SF.RaceClass) => c.id);
      }
      await this.commit();
      return value;
    } catch (e) {
      if (db[T.ROOT] === after) {
        if (before === undefined) delete db[T.ROOT];
        else db[T.ROOT] = before;
      }
      if (row && saved) {
        for (const k of [...COPY_FIELDS, 'paddock'])
          if (row[k] === afterRow[k]) {
            if (Object.hasOwn(saved, k)) row[k] = saved[k];
            else delete row[k];
          }
        this.db.touch(row);
      }
      db.raceclasses = db.raceclasses.filter((c: SF.RaceClass) => !created.includes(c.id));
      throw e;
    }
  }
  constructor(db: SF.PaddockJsonDb) {
    this.db = db;
    this.pictures = new WeakMap();
    this.pictureSequence = 0;
    Records.state(db.data);
  }
  state() {
    return Records.state(this.db.data);
  }
  async commit(rows: unknown[] = []) {
    rows.forEach(r => this.db.touch(r));
    await this.db.commit();
    await this.db.saved();
  }
  connection() {
    const c = this.state().connection,
      cache = this.state().catalogue;
    return { connection: copy(c), revision: hash([c, cache?.databaseId || null, cache?.revision ?? null, cache?.updatedAt || null]) };
  }
  cache() {
    return copy(this.state().catalogue);
  }
  pictureToken(c: SF.Slotcar) {
    if (!/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=\r\n]+$/.test(c?.picture || '')) return '';
    let p = this.pictures.get(c);
    if (!p || p.source !== c.picture) {
      p = { source: c.picture, key: String(++this.pictureSequence) };
      this.pictures.set(c, p);
    }
    return p.key;
  }
  cars({ databaseId, ids, carId, details = false }: SF.PaddockCarsQuery = {}) {
    return this.db.data.slotcars
      .filter((c: any) =>
        // any: a car of db.ts's data, with its Paddock link (not in SF.Slotcar)
        ids
          ? ids.includes(c.id)
          : c.paddock && (!databaseId || c.paddock.databaseId === databaseId) && (!carId || c.paddock.carId === carId)
      )
      .map((c: any) => ({
        // any: a car of db.ts's data, with its Paddock link (not in SF.Slotcar)
        value: details
          ? project(c)
          : {
              ...Object.fromEntries(fields.filter(k => k !== 'paddock' && Object.hasOwn(c, k)).map(k => [k, c[k]])),
              ...(c.paddock
                ? {
                    paddock: {
                      databaseId: c.paddock.databaseId,
                      carId: c.paddock.carId,
                      name: c.paddock.name,
                      archived: c.paddock.archived,
                      mediaHash: c.paddock.mediaHash,
                      configuration: { capturedAt: c.paddock.configuration?.capturedAt }
                    }
                  }
                : {})
            },
        revision: version(c),
        raceClassName: this.db.data.raceclasses.find((k: SF.RaceClass) => k.id === c.raceClass)?.name || '',
        pictureKey: this.pictureToken(c)
      }));
  }
  picture(id: string, revision: string) {
    const c = this.db.data.slotcars.find((c: SF.Slotcar) => c.id === id);
    return c?.picture && this.pictureToken(c) === revision ? c.picture : '';
  }
  summary() {
    return {
      connection: this.connection().connection,
      linked: this.db.data.slotcars
        .filter((c: SF.Slotcar) => c.paddock)
        .map((c: any) => ({
          // any: a car of db.ts's data, with its Paddock link (not in SF.Slotcar)
          id: c.id,
          name: [c.brand, c.manufacturer, c.model].filter(Boolean).join(' '),
          databaseId: c.paddock.databaseId,
          carId: c.paddock.carId,
          archived: !!c.paddock.archived,
          capturedAt: c.paddock.configuration?.capturedAt
        })),
      deliveries: [
        ...this.db.data.sessions
          .map((s: SF.Session) => s.paddockDelivery)
          .filter((d: SF.PaddockStoredDelivery | undefined) => d && d.status !== 'withdrawn'),
        ...(this.state().withdrawals || [])
      ].map(deliverySummary)
    };
  }
  check(id: string, expected: string | undefined) {
    const row = this.db.data.slotcars.find((c: SF.Slotcar) => c.id === id);
    if (!row || version(row) !== expected) throw Error('Linked car changed. Refresh and try again.');
    return row;
  }
  connected(id: string) {
    if (this.state().connection?.databaseId !== id) throw Error('Paddock database identity changed.');
  }
  // (audit 2.2.5, #14) the shared library's identity and restore generation, as the library reports it at startup
  async setSharedLibraryGuard(guard: unknown) {
    const st = this.state(),
      before = st.sharedLibraryGuard,
      id = sharedGuard(guard).databaseId,
      g = nextGuard(
        before,
        guard,
        this.db.data.sessions
          .map((s: any) => s.paddockJournal?.sharedLibrary) // any: a session of db.ts's data, with its Paddock journal (not in SF.Session)
          .filter((c: { databaseId?: string } | undefined) => c?.databaseId === id)
          .map((c: { recoveryId?: string }) => c.recoveryId)
      );
    if (JSON.stringify(before) === JSON.stringify(g)) return { changed: false };
    st.sharedLibraryGuard = g;
    try {
      await this.commit();
    } catch (e) {
      if (before === undefined) delete st.sharedLibraryGuard;
      else st.sharedLibraryGuard = before;
      throw e;
    }
    return { changed: true };
  }
  async setConnection(connection: unknown, revision: string) {
    if (this.connection().revision !== revision) throw Error('Paddock connection changed.');
    const before = this.state().connection;
    this.state().connection = copy(connection);
    try {
      await this.commit();
    } catch (e) {
      this.state().connection = before;
      throw e;
    }
  }
  async mutate(work: (remember: (row: Record<string, unknown>) => void, created: unknown[]) => unknown) {
    const changes: SF.PaddockCarChange[] = [],
      created: unknown[] = [],
      classes = new Set<string>(this.db.data.raceclasses.map((c: SF.RaceClass) => c.id));
    let createdClasses: string[] = [];
    const remember = (row: Record<string, unknown>) => {
      if (!changes.some(x => x.row === row)) changes.push({ row, before: { ...row } });
    };
    try {
      let value;
      try {
        value = work(remember, created);
      } finally {
        createdClasses = this.db.data.raceclasses.filter((c: SF.RaceClass) => !classes.has(c.id)).map((c: SF.RaceClass) => c.id);
        for (const x of changes) x.after = { ...x.row };
      }
      await this.commit([...changes.map(x => x.row), ...created]);
      return value;
    } catch (e) {
      for (const { row, before, after } of changes) {
        for (const key of [...COPY_FIELDS, 'paddock'])
          if (row[key] === after![key]) {
            if (Object.hasOwn(before, key)) row[key] = before[key];
            else delete row[key];
          }
        this.db.touch(row);
      }
      this.db.data.slotcars = this.db.data.slotcars.filter((c: unknown) => !created.includes(c));
      this.db.data.raceclasses = this.db.data.raceclasses.filter((c: SF.RaceClass) => !createdClasses.includes(c.id));
      throw e;
    }
  }
  async link(profile: any, localId: string | undefined, revision?: string) {
    // any: a Paddock car profile (wire data, checked by paddock.ts validateProfile)
    this.connected(profile.databaseId);
    const existing = this.db.data.slotcars.find(
      (c: any) => c.paddock?.databaseId === profile.databaseId && c.paddock.carId === profile.car.id // any: a car of db.ts's data, with its Paddock link (not in SF.Slotcar)
    );
    if (existing && localId && existing.id !== localId) throw Error('This Paddock car is already linked to another Grid car.');
    const id = localId || existing?.id;
    const row = id ? this.check(id, revision) : null;
    if (row?.paddock && (row.paddock.databaseId !== profile.databaseId || row.paddock.carId !== profile.car.id))
      throw Error('This Grid car is already linked.');
    return this.mutate((remember: (row: Record<string, unknown>) => void, created: unknown[]) => {
      const patch = profilePatch(profile, this.db.data.raceclasses);
      if (row) {
        remember(row);
        Object.assign(row, patch);
        return row;
      }
      const result = { id: randomUUID(), custom: {}, lapsDriven: 0, ...patch };
      this.db.data.slotcars.push(result);
      created.push(result);
      return result;
    });
  }
  async catalogue(databaseId: string, cache: unknown, updates: any, revision: string) {
    // any: wire data (the catalogue's updates, from paddock.ts)
    this.connected(databaseId);
    if (this.connection().revision !== revision) throw Error('Paddock connection changed.');
    const before = this.state().catalogue;
    try {
      return await this.mutate((remember: (row: Record<string, unknown>) => void) => {
        for (const u of updates) {
          const row = this.check(u.recordId, u.expectedRevision);
          if (u.profile) {
            validateProfile(u.profile);
            if (u.profile.databaseId !== databaseId || u.profile.car.id !== row.paddock.carId) throw Error('Profile identity changed.');
            remember(row);
            const patch = profilePatch(u.profile, this.db.data.raceclasses);
            if (u.preservePicture) {
              delete patch.picture;
              patch.paddock.mediaHash =
                row.paddock.mediaHash ?? (row.picture ? require('node:crypto').createHash('sha256').update(row.picture).digest('hex') : '');
            }
            Object.assign(row, patch);
          } else if (u.archived) {
            remember(row);
            row.paddock = { ...row.paddock, archived: true };
          } else {
            const patch = profilePatch(
              { databaseId, car: u.catalogueCar, configuration: { technical: u.catalogueCar.technical } },
              this.db.data.raceclasses
            );
            if (row.paddock.configuration) patch.paddock.configuration = row.paddock.configuration;
            else delete patch.paddock.configuration;
            if (COPY_FIELDS.every((k: string) => row[k] === patch[k]) && require('node:util').isDeepStrictEqual(row.paddock, patch.paddock))
              continue;
            remember(row);
            Object.assign(row, patch);
          }
        }
        this.state().catalogue = copy(cache);
      });
    } catch (e) {
      this.state().catalogue = before;
      throw e;
    }
  }
  async archive(id: string, revision: string) {
    return this.mutate((remember: (row: Record<string, unknown>) => void) => {
      const row = this.check(id, revision);
      this.connected(row.paddock?.databaseId);
      remember(row);
      row.paddock = { ...row.paddock, archived: true };
    });
  }
  async capture(updates: any) {
    // any: wire data (the captured profiles, from paddock.ts)
    return this.mutate((remember: (row: Record<string, unknown>) => void) => {
      for (const u of updates) {
        this.connected(u.profile.databaseId);
        const row = this.check(u.recordId, u.expectedRevision);
        if (
          row.paddock?.databaseId !== u.profile.databaseId ||
          row.paddock.carId !== u.profile.car.id ||
          row.paddock.archived ||
          u.profile.car.archived
        )
          throw Error('Captured car identity changed.');
        const name = this.db.data.raceclasses.find((c: SF.RaceClass) => c.id === row.raceClass)?.name || '';
        if (name.trim().toLocaleLowerCase() !== (u.profile.car.raceClass || '').trim().toLocaleLowerCase())
          throw Error('Refresh the changed race class before starting.');
        remember(row);
        row.paddock = { ...row.paddock, configuration: copy(u.profile.configuration) };
      }
    });
  }
}
class SqlitePaddockStorage {
  // (TypeScript: the fields the methods set, type-only)
  declare client: SqliteClient;
  declare repo: any; // any: a SqliteRepository (sqlite-repository.ts), used untyped: its commands take the page's input as it comes (the worker checks it) and its replies are the worker's (unknown), read by field here
  collectionRead(o: unknown) {
    return this.client.paddockRead('collectionMigration', o);
  }
  collectionChange(input: unknown) {
    return this.repo.execute(randomUUID(), 'collectionMigration', { input });
  }
  historicalRead(o: unknown) {
    return this.client.paddockRead('historicalReview', o);
  }
  historicalChange(o: unknown) {
    return this.repo.execute(randomUUID(), 'historicalReview', { input: o });
  }

  historySyncRead(o: unknown) {
    return this.client.paddockRead('historySync', o);
  }
  historySyncChange(input: unknown) {
    return this.repo.execute(randomUUID(), 'syncPaddockHistory', input);
  }

  historyMatches(rows: unknown, databaseId: string) {
    return this.client.paddockRead('historyMatches', { rows, databaseId });
  }
  historyCacheGet(id: string) {
    return this.client.paddockRead('historyCache', { id });
  }
  historyCachePut(row: unknown) {
    return this.repo.execute(randomUUID(), 'cachePaddockHistory', { row });
  }

  sharedRead(options: unknown) {
    return this.client.paddockRead('sharedOperations', options);
  }
  sharedChange(input: unknown) {
    return this.repo.execute(randomUUID(), 'sharedCarOperation', input);
  }

  localRead(options: unknown) {
    return this.client.paddockRead('localTransfers', options);
  }
  localChange(input: unknown) {
    return this.repo.execute(randomUUID(), 'localLibraryTransfer', input);
  }
  constructor(repository: SqliteRepository) {
    this.repo = repository;
    this.client = repository.client;
  }
  connection() {
    return this.client.paddockRead('connection');
  }
  cache() {
    return this.client.paddockRead('cache');
  }
  async cars(options: SF.PaddockCarsQuery = {}) {
    let after = '',
      rows = [],
      revision;
    for (;;) {
      const page: any = await this.client.paddockRead('cars', { ...options, after, revision }); // any: wire data (the SQLite worker's reply)
      revision = page.revision;
      rows.push(...page.rows);
      if (page.rows.length < 200) return rows;
      after = page.rows.at(-1).value.id;
    }
  }
  picture(id: string, key: string) {
    return this.client.paddockRead('picture', { id, key });
  }
  summary() {
    return this.client.paddockRead('summary');
  }
  setSharedLibraryGuard(guard: unknown) {
    const g = sharedGuard(guard);
    return this.repo.execute(randomUUID(), 'setSharedLibraryGuard', { guard: { databaseId: g.databaseId, recoveryId: g.recoveryId } });
  }
  setConnection(connection: unknown, expectedRevision: number) {
    return this.repo.paddockConnection(connection, { commandId: randomUUID(), expectedRevision });
  }
  async link(profile: unknown, localId: string | undefined, expectedRevision?: number) {
    const r = await this.repo.linkPaddock(profile, { commandId: randomUUID(), localId, expectedRevision });
    return (await this.repo.get('slotcars', r.recordId, true)).record.value;
  }
  catalogue(databaseId: string, cache: unknown, updates: unknown, expectedRevision: number) {
    return this.repo.applyPaddockCatalogue(databaseId, cache, updates, { commandId: randomUUID(), expectedRevision });
  }
  archive(recordId: unknown, expectedRevision: unknown) {
    return this.repo.execute(randomUUID(), 'archivePaddockCar', { recordId, expectedRevision });
  }
  capture(updates: unknown) {
    return this.repo.cacheConfigurations(updates, { commandId: randomUUID() });
  }
}
function sharedGuard(g: any) {
  // any: checked field by field below
  const ok = (v: unknown) => typeof v === 'string' && /^[\w-]{1,100}$/.test(v);
  if (!ok(g?.databaseId) || !ok(g?.recoveryId)) throw Error('Invalid shared library identity.');
  return { version: 1, databaseId: g.databaseId, recoveryId: g.recoveryId };
}
// (audit 2.2.5, #14) The stored generation, with the generations known to be OLDER than it ("older"). Written once, when the library opens: at
// that moment every race of this library raced under another generation was raced before it (a restore makes a new generation and Timing
// starts again), and so were the generations stored before. Only a race of an older generation is moved to the current one; a race of a
// generation that is not known to be older (a restore while Timing runs, a stored value that could not be updated) keeps its own.
function nextGuard(previous: any, current: unknown, raced: unknown[]) {
  // any: the stored guard, checked field by field below
  const g = sharedGuard(current),
    ok = (v: unknown) => typeof v === 'string' && /^[\w-]{1,100}$/.test(v),
    same = previous?.version === 1 && previous.databaseId === g.databaseId;
  const older = [
    ...new Set<unknown>([
      ...(same && Array.isArray(previous.older) ? previous.older : []),
      ...(same ? [previous.recoveryId] : []),
      ...raced
    ])
  ]
    .filter(v => ok(v) && v !== g.recoveryId)
    .slice(-64);
  return { ...g, older };
}
module.exports = { JsonPaddockStorage, SqlitePaddockStorage, deliverySummary, fields, sharedGuard, nextGuard };
export type { JsonPaddockStorage, SqlitePaddockStorage, deliverySummary }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3; the names are exported as types for the files that require them)
