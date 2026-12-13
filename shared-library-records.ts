'use strict';
import type { SharedLibraryClient } from './shared-library-client.ts';
// Normal Timing read shapes backed by the common catalogue. Local IDs are
// aliases, never another editable copy of canonical car specifications.
const C = require('./catalogue-read');
async function boundedMap<T, R>(items: T[], fn: (item: T) => R | Promise<R>) {
  const result: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(8, items.length) }, async () => {
      for (;;) {
        const i = next++;
        if (i >= items.length) return;
        result[i] = await fn(items[i]);
      }
    })
  );
  return result;
}
async function consistent<T>(fn: () => T | Promise<T>) {
  try {
    return await fn();
  } catch (e: unknown) {
    if (['QUERY_CHANGED', 'SNAPSHOT_CHANGED'].includes((e as { code: string }).code)) throw C.stale();
    throw e;
  }
}
const encode = (token: unknown) => JSON.stringify(token);
function decode(revision: unknown) {
  let token;
  try {
    if (typeof revision !== 'string' || revision.length > 1024) throw Error();
    token = JSON.parse(revision);
  } catch {
    throw Error('Invalid shared catalogue revision.');
  }
  if (typeof token?.id !== 'string' || typeof token.epoch !== 'string' || !Number.isSafeInteger(token.revision))
    throw Error('Invalid shared catalogue revision.');
  return token;
}
function projection(
  car: any, // any: wire data (a car of the shared library)
  { localId = car.id, original = {}, classes = [] }: { localId?: string; original?: any; classes?: SF.RaceClass[] } = {} // any: the row it is built on (a stored row or the library's), extended by the callers
) {
  const f = car.fields,
    cls = classes.find((c: SF.RaceClass) => c.name === f.raceClass),
    row = {
      ...original,
      id: localId,
      name: f.name,
      brand: f.maker,
      manufacturer: f.marque,
      model: f.model || f.name,
      reference: f.reference,
      scale: f.scale,
      number: f.number,
      livery: f.livery,
      motor: f.motor,
      tyres: f.rearTyres,
      gearing: f.pinion !== null && f.gear !== null ? `${f.pinion}/${f.gear}` : '',
      weight: f.weight ?? car.unparsed?.weight ?? '',
      raceClass: cls?.id || '',
      raceClassName: f.raceClass,
      sharedLibrary: { carId: car.id, revision: car.revision, archived: car.archived }
    };
  delete row.paddock;
  delete row.picture;
  delete row.extraPictures;
  if (Object.hasOwn(car, 'picture')) row.picture = car.picture;
  if (Array.isArray(car.photos)) row.extraPictures = car.photos.map((p: { data: unknown }) => p.data);
  return row;
}
function wrap(
  base: any, // any: the storage repository it wraps (data-repository.ts or the SQLite one; their module.exports are not typed)
  client: SharedLibraryClient,
  options: { cacheFile?: string } = {}
) {
  const Fields = require('./shared-library-fields'),
    classes = () => Fields.classes(base, client);
  const Reads = require('./shared-library-reads');
  client.localMatches = async (rows: any[]) =>
    // any: wire data (Paddock's history results)
    Object.fromEntries(
      (
        await boundedMap<any, any>(rows, async (r: any) =>
          // any: wire data (Paddock's history results); any: a pair or null, filtered below (filter(Boolean) does not narrow); any: wire data (a Paddock history result)
          r.sourceId === client.installationId && (await base.get('sessions', r.sessionId))
            ? [JSON.stringify([r.sourceId, r.sessionId]), r.sessionId]
            : null
        )
      ).filter(Boolean)
    );
  // (SlotForge Grid) the library keeps no deslots for a car: they come from this app's own copy of its races (the device's count, else the
  // slow laps), when this app raced the car; else nothing, and the figure stays "Not available"
  const ownDeslots = async (id: string) => {
    if (typeof base.carStatistics !== 'function') return {};
    try {
      const own = await base.carStatistics(id, { ownRaces: true });
      return own && own.sessions > 0 && Number.isFinite(own.deslots) ? { deslots: own.deslots, deslotsSeen: own.deslotsSeen || 0 } : {};
    } catch {
      return {};
    }
  };
  const catalogueFlights = new Map<string, Promise<unknown>>();
  let transferCars: { revision: unknown; rows: object[] } | null = null, // { revision, rows }: the cars of the last transfer list, and the library revision they were read at
    transferFlight = null; // (the read under way)
  // what the library says about a car beyond its own fields: its Timing settings (the binding) and its custom fields and service figures.
  // These are two to three requests to the library per car, about 20 ms each one after another; a list of a hundred cars took seconds.
  const libraryParts = async (car: any) => {
    // any: wire data (a car of the shared library)
    const binding = await client.currentSettings(car.id);
    return { binding, extra: await Fields.hydrate(client, car) };
  };
  // (performance) the parts of every car, kept for as long as the library is at the same revision: a race result, a car or a setting
  // that changes makes a new revision, and everything is asked for again. Only the reference lists use it.
  // They are also kept in a small file of the profile (options.cacheFile), with the revision they belong to: when the app starts and the library has
  // not changed since, the list is there at once instead of after a request per car. A file of another revision, or one that cannot be read, is ignored.
  const partsCache = { key: '', rows: new Map<string, Promise<any>>() }; // any: wire data (the library's parts of a car, or a cache file of them)
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const saveParts = () => {
    if (!options.cacheFile || saveTimer) return;
    saveTimer = setTimeout(async () => {
      saveTimer = null;
      try {
        const key = partsCache.key,
          rows: Record<string, unknown> = {};
        for (const [k, p] of partsCache.rows) rows[k] = await p;
        if (key !== partsCache.key) return; // (the library changed meanwhile: the next list saves)
        const fs = require('node:fs'),
          tmp = options.cacheFile + '.tmp';
        await fs.promises.writeFile(tmp, JSON.stringify({ version: 1, key, rows }));
        await fs.promises.rename(tmp, options.cacheFile);
      } catch {
        /* a cache: not having it is only slower */
      }
    }, 1000);
    if (saveTimer.unref) saveTimer.unref();
  };
  const loadParts = (key: string) => {
    try {
      const saved = options.cacheFile ? JSON.parse(require('node:fs').readFileSync(options.cacheFile, 'utf8')) : null;
      if (saved && saved.version === 1 && saved.key === key && saved.rows && typeof saved.rows === 'object')
        return new Map<string, Promise<any>>(Object.entries(saved.rows).map(([k, v]) => [k, Promise.resolve(v)])); // any: a cache file (JSON, checked as a whole by its key)
    } catch {
      /* no file, or another one: start empty */
    }
    return new Map<string, Promise<any>>(); // any: wire data (the library's parts of a car)
  };
  const cachedParts = (token: unknown, car: any) => {
    // any: wire data (a car of the shared library)
    const key = JSON.stringify(token);
    if (partsCache.key !== key) {
      partsCache.key = key;
      partsCache.rows = loadParts(key);
    }
    const k = car.id + '#' + car.revision;
    if (!partsCache.rows.has(k)) {
      partsCache.rows.set(
        k,
        libraryParts(car).catch(e => {
          partsCache.rows.delete(k); // (a failed read is not kept)
          throw e;
        })
      );
      saveParts();
    }
    return partsCache.rows.get(k);
  };
  const mapped = async (car: any, original: object | undefined, cl?: SF.RaceClass[], parts?: any) => {
    // any: wire data (a car of the shared library); any: wire data (the library's parts of a car)
    const { binding, extra } = parts || (await libraryParts(car));
    const row = projection(car, {
      localId: binding?.localCarId || client.localId(car.id),
      original: { ...original, ...binding?.effective, ...extra },
      classes: cl || (await classes())
    });
    if (binding)
      row.sharedLibrary.settingsBinding = {
        bindingToken: binding.bindingToken,
        revision: binding.revision,
        mergeRevision: binding.mergeRevision
      };
    return row;
  };
  const adapter = {
    async customFields(entity: string) {
      return entity === 'slotcars' ? Fields.definitions(client) : base.customFields(entity);
    },
    async addCustomField(entity: string, f: any, operationId: unknown) {
      // any: untrusted IPC payload (a field definition, checked by shared-library-fields.ts)
      return entity === 'slotcars'
        ? Fields.write(
            client,
            { label: f.label, type: f.type === 'list' ? 'choice' : f.type, group: f.group || '', options: f.options || [] },
            null,
            operationId
          )
        : base.addCustomField(entity, f);
    },
    async setCustomFieldGroup(entity: string, id: unknown, group: unknown, operationId: unknown) {
      if (entity !== 'slotcars') return base.setCustomFieldGroup(entity, id, group);
      const old = (await client.handle.customSchema()).definitions.find(
        (f: any) => f.id === id || (f.legacy?.sourceId === client.installationId && f.legacy.fieldId === id) // any: wire data (a field definition of the library)
      );
      if (!old) throw Error('The shared field no longer exists.');
      return Fields.write(client, { label: old.label, type: old.type, group, options: old.options }, old, operationId);
    },
    async removeCustomField(entity: string, id: unknown) {
      if (entity === 'slotcars') throw Error('Shared field deletion is not supported by this engine. Existing values remain safe.');
      return base.removeCustomField(entity, id);
    },
    homeStatistics(options: unknown) {
      return Reads.homeStatistics(base, client, options);
    },
    historyPage(pool: string, options: unknown) {
      return Reads.historyPage(base, client, pool, options);
    },
    historySession(pool: string, id: string, options: unknown) {
      return Reads.historySession(base, client, pool, id, options);
    },
    async carStatistics(id: string) {
      const shared = await Reads.carStatistics(client, id, await adapter.get('slotcars', id));
      return shared ? { ...shared, ...(await ownDeslots(id)) } : shared;
    },
    async transferChoices(entity: string) {
      if (entity === 'raceclasses') return classes();
      if (entity !== 'slotcars') return base.transferChoices(entity);
      // (2.4.0) reading every car works out its laps and services too (about 3 ms a car), and Import and Export asks twice when it opens (the
      // list to export, and how many cars you have now). The list is kept until the library changes: one small read says if it did.
      // (Two asks at the same time share one read.)
      transferFlight ||= (async () => {
        const now = encode((await consistent(() => client.catalogue({ limit: 1 }))).token);
        if (transferCars && transferCars.revision === now) return transferCars.rows;
        const rows = [];
        let cursor, revision;
        do {
          const p = await adapter.catalogue(entity, { limit: 48, cursor });
          revision ??= p.revision;
          rows.push(
            ...p.items.map(({ record: r }: any) => ({ id: r.id, brand: r.brand, manufacturer: r.manufacturer, model: r.model || r.name })) // any: wire data (a page of the library's catalogue)
          );
          cursor = p.next;
        } while (cursor);
        transferCars = { revision, rows };
        return rows;
      })().finally(() => {
        transferFlight = null;
      });
      return (await transferFlight).map((r: object) => ({ ...r }));
    },
    async get(entity: string, id: string) {
      if (entity === 'raceclasses') return (await classes()).find((c: SF.RaceClass) => c.id === id) || null;
      if (entity !== 'slotcars') return base.get(entity, id);
      const [car, extra] = await Promise.all([client.currentCar(id, { includeMedia: true }), client.original(id, { omitMedia: true })]);
      const row = await mapped(car, extra?.value);
      return {
        ...row,
        ...(client.aliases.has(id) ? { id } : {}),
        sharedLibrary: {
          ...row.sharedLibrary,
          carId: car.id,
          revision: car.revision,
          archived: car.archived,
          databaseId: car.databaseId,
          recoveryId: car.recoveryId,
          extrasRevision: extra?.revision || 0
        }
      };
    },
    async catalogue(entity: string, options: object = {}) {
      if (entity !== 'slotcars') return base.catalogue(entity, options);
      const key = JSON.stringify(options);
      if (catalogueFlights.has(key)) return catalogueFlights.get(key);
      const job = adapter.cataloguePage(entity, options);
      catalogueFlights.set(key, job);
      try {
        return await job;
      } finally {
        catalogueFlights.delete(key);
      }
    },
    async cataloguePage(entity: string, options: object = {}) {
      if (entity !== 'slotcars') return base.catalogue(entity, options);
      const { query, limit, cursor } = C.options(entity, options);
      if (cursor && (cursor.query !== query || !Number.isSafeInteger(cursor.offset) || cursor.offset < 0))
        throw Error('Invalid shared catalogue cursor.');
      let page;
      try {
        page = await client.handle.catalogueOverview({
          search: query,
          limit,
          offset: cursor?.offset || 0,
          ...(cursor ? { token: decode(cursor.revision) } : {})
        });
      } catch (e: unknown) {
        if (['QUERY_CHANGED', 'SNAPSHOT_CHANGED'].includes((e as { code: string }).code)) throw C.stale();
        throw e;
      }
      const cl = await classes(),
        definitions = new Map<string, string>(
          page.definitions.map((f: any) => [f.id, f.legacy?.sourceId === client.installationId ? f.legacy.fieldId : f.id]) // any: wire data (a field definition of the library)
        );
      const items = page.cars.map((car: any) => {
        // any: wire data (a car of the library's catalogue)
        const binding = require('./shared-library-merges').settings(car.binding, {
          databaseId: page.token.id,
          recoveryId: page.token.epoch,
          sourceId: client.installationId,
          carId: car.id
        });
        const original = {
          ...car.original,
          ...binding.effective,
          custom: Object.fromEntries(Object.entries(car.custom).map(([k, v]) => [definitions.get(k) || k, v])),
          serviceDate: car.service.lastServicedAt || '',
          servicesDone: car.service.servicesDone,
          lapsDriven: car.service.lapsDriven,
          lapsSinceService: car.service.lapsSinceService
        };
        const record = projection(car, { localId: binding.localCarId, original, classes: cl });
        record.sharedLibrary.settingsBinding = {
          bindingToken: binding.bindingToken,
          revision: binding.revision,
          mergeRevision: binding.mergeRevision
        };
        return { record, hasPicture: car.hasPicture, galleryCount: car.galleryCount };
      });
      await consistent(() => client.catalogue({ limit: 1, token: page.token }));
      return {
        items,
        revision: encode(page.token),
        next:
          page.nextOffset === null
            ? null
            : { entity, query, revision: encode(page.token), offset: page.nextOffset, key: 'shared', id: page.cars.at(-1).id }
      };
    },
    async cataloguePicture(entity: string, id: unknown, revision: unknown) {
      if (entity !== 'slotcars') return base.cataloguePicture(entity, id, revision);
      // Validate the catalogue token on both sides of the media read.
      try {
        const token = decode(revision);
        await client.catalogue({ limit: 1, token });
        const picture = await client.handle.thumbnail({ carId: client.canonicalId(id as string), token });
        await client.catalogue({ limit: 1, token });
        return picture || null;
      } catch (e: unknown) {
        if (['QUERY_CHANGED', 'SNAPSHOT_CHANGED'].includes((e as { code: string }).code)) throw C.stale();
        throw e;
      }
    },
    async referencePage(entity: string, options: object = {}) {
      if (entity !== 'slotcars') return base.referencePage(entity, options);
      const R = require('./reference-read'),
        o = R.options(entity, options),
        page = await consistent(() =>
          client.catalogue({
            limit: o.limit,
            offset: o.cursor ? o.cursor.ordinal + 1 : 0,
            ...(o.cursor ? { token: decode(o.cursor.revision) } : {})
          })
        ),
        cl = await classes();
      const items = client.merges
        ? await boundedMap(page.cars, async (c: any) => mapped(c, {}, cl, await cachedParts(page.token, c))) // any: wire data (a car of the library's catalogue)
        : page.cars.map((c: any) => projection(c, { localId: client.localId(c.id), classes: cl })); // any: wire data (a car of the library's catalogue)
      if (client.merges) await consistent(() => client.catalogue({ limit: 1, token: page.token }));
      return {
        items,
        scope: 'shared-cars',
        revision: encode(page.token),
        next: page.nextOffset === null ? null : R.cursor(entity, encode(page.token), page.nextOffset - 1)
      };
    },
    async referenceDetails(entity: string, ids: string[], revision: string) {
      if (entity !== 'slotcars') return base.referenceDetails(entity, ids, revision);
      require('./reference-read').selection(entity, ids, revision);
      return consistent(async () => {
        const token = decode(revision);
        await client.catalogue({ limit: 1, token });
        const rows = await boundedMap(ids, (id: string) => adapter.get(entity, id));
        await client.catalogue({ limit: 1, token });
        return rows;
      });
    },
    async list(entity: string) {
      if (entity === 'raceclasses') return classes();
      if (entity !== 'slotcars') return base.list(entity);
      const rows = [];
      let cursor = null;
      do {
        const p = await adapter.referencePage(entity, { limit: 200, cursor });
        rows.push(...p.items);
        cursor = p.next;
        if (rows.length > 10000) throw Error('Use the paged slotcar catalogue for this collection.');
      } while (cursor);
      return rows;
    },
    async raceInputs(options: any) {
      // any: untrusted IPC payload (race:inputs; its rows checked by the base's raceInputs)
      return consistent(async () => {
        const token = options.carRevision ? decode(options.carRevision) : null;
        if (token) await client.catalogue({ limit: 1, token });
        const input = await base.raceInputs({ ...options, rows: options.rows.map((r: object) => ({ ...r, carId: '' })) });
        input.collections.raceclasses = await classes();
        input.collections.slotcars = await boundedMap(
          [...new Set<string>(options.rows.map((r: { carId?: string }) => r.carId).filter(Boolean))],
          (id: string) => adapter.get('slotcars', id)
        );
        if (input.collections.slotcars.some((c: { sharedLibrary: { archived?: boolean } }) => c.sharedLibrary.archived))
          throw Error('An archived car cannot start a new race.');
        const makes: SF.CarMaker[] = await base.list('carmakers'); // (the logos are Timing's own: the cars are the library's, so they are matched here)
        input.collections.carmakers = require('./race-read').makers(input.collections.slotcars, (keep: (name: unknown) => boolean) =>
          makes.filter(m => keep(m.name))
        );
        if (token) await client.catalogue({ limit: 1, token });
        return input;
      });
    },
    async editorRead(kind: string, entity: string, value: unknown) {
      if (kind !== 'sample' || entity !== 'slotcars') return base.editorRead(kind, entity, value);
      let offset = 0,
        token;
      for (;;) {
        const p: any = await client.catalogue({ offset, limit: 100, ...(token ? { token } : {}) }); // any: wire data (a page of the library's catalogue)
        token = p.token;
        const row = p.cars.find((c: { hasPicture?: boolean }) => c.hasPicture);
        if (row) {
          const car = await client.car(row.id, { includeMedia: true });
          await client.catalogue({ token, limit: 1 });
          return [{ id: client.localId(car.id), picture: car.picture }];
        }
        if (p.nextOffset === null) return [];
        offset = p.nextOffset;
      }
    },
    // Until atomic canonical + companion writes are qualified, never silently
    // send a normal form to the old private slotcar table.
    add(entity: string, item: unknown) {
      if (entity === 'slotcars') throw Error('Shared car editing is still under qualification.');
      return base.add(entity, item);
    },
    async update(entity: string, id: string, patch: any) {
      // any: untrusted IPC payload, checked below for a car
      if (entity === 'slotcars') {
        // Race-time tyre selection is a Timing simulation setting, never a fitted
        // physical tyre change. Preserve other companion fields with a small patch.
        if (
          Object.keys(patch).length !== 1 ||
          !Object.hasOwn(patch, 'tyreCompound') ||
          typeof patch.tyreCompound !== 'string' ||
          patch.tyreCompound.length > 100
        )
          throw Error('Use the Slotcar editor to change this shared car.');
        if (client.merges) await client.merges.assertCurrent(id);
        const car = await client.car(id),
          binding = await client.currentSettings(id),
          extra = binding ? null : await client.original(id, { selectedFields: ['tyreCompound'] }),
          s = await client.status();
        const r = await client.save({
          ...s,
          action: 'patch',
          carId: car.id,
          expectedRevision: car.revision,
          set: {},
          clear: [],
          ...(binding
            ? { timingSettings: { expectedRevision: binding.revision, expectedBindingToken: binding.bindingToken, set: patch } }
            : {
                timingExtras: {
                  sourceId: client.installationId,
                  originalId: client.localId(car.id),
                  expectedRevision: extra?.revision || 0,
                  patch
                }
              })
        });
        if (r.state !== 'committed') throw Error(r.error || 'Tyre choice retained for retry.');
        return adapter.get('slotcars', id);
      }
      if (entity === 'laps' || entity === 'sessions') {
        const sid = entity === 'sessions' ? id : (await base.get(entity, id))?.sessionId;
        if (sid) await require('./shared-library-adopted-history').prepare(base, client, sid);
      }
      const value = await base.update(entity, id, patch);
      client.scheduleHistory();
      return value;
    },
    async remove(entity: string, id: string) {
      if (entity === 'raceclasses' && String(id).startsWith('shared-class-'))
        throw Error('This class is used by shared cars. Change their Race class labels before removing it.');
      if (entity === 'slotcars') {
        const s = await client.status(),
          car = await client.car(id),
          r = await client.save({ ...s, action: 'archive', carId: car.id, expectedRevision: car.revision });
        if (r.state !== 'committed') throw Error(r.error || 'Archive retained for retry.');
        return;
      }
      if (entity === 'sessions') return adapter.removeSession(id);
      if (['tracks', 'drivers'].includes(entity))
        for (const sid of await base.affectedSharedSessions(entity, id))
          await require('./shared-library-adopted-history').prepare(base, client, sid);
      if (entity === 'laps') {
        const sid = (await base.get(entity, id))?.sessionId;
        if (sid) await require('./shared-library-adopted-history').prepare(base, client, sid);
      }
      const value = await base.remove(entity, id);
      client.scheduleHistory();
      return value;
    },
    // (2.4) drivers are not library records: the merge is the base's, after the shared races it changes are prepared as for a removal
    ...(typeof base.mergeDrivers === 'function'
      ? {
          async mergeDrivers(fromId: string, intoId: string) {
            for (const sid of await base.affectedSharedSessions('drivers', fromId))
              await require('./shared-library-adopted-history').prepare(base, client, sid);
            const value = await base.mergeDrivers(fromId, intoId);
            client.scheduleHistory();
            return value;
          }
        }
      : {}),
    async saveSession(session: SF.NewSession, laps: SF.NewLap[]) {
      const id = await base.saveSession(session, laps);
      client.scheduleHistory();
      return id;
    },
    async removeSession(id: string) {
      await require('./shared-library-adopted-history').prepare(base, client, id);
      const value = await base.removeSession(id);
      client.scheduleHistory();
      return value;
    },
    async editorSave(request: any) {
      // any: untrusted IPC payload (an editor's request, checked by the base's editorSave)
      if (request?.args?.[0] === 'slotcars') {
        if (['addCustomField', 'setCustomFieldGroup', 'removeCustomField'].includes(request.operation)) {
          const prior = await client.storage.sharedRead({ kind: 'get', id: request.id });
          if (prior) {
            if (prior.transport !== 'engine' || prior.request.engineMethod !== 'customDefinitionWrite')
              throw Error('Editor request identity conflict.');
            const result = prior.state === 'pending' ? await client.retry(prior.id) : prior;
            if (result.state !== 'committed') throw Error(result.error || 'Resolve the retained field save.');
            return { ok: true, value: result.receipt.field };
          }
          return { ok: true, value: await (adapter as any)[request.operation](...request.args, request.id) }; // any: dynamic key (a field operation of the adapter, named by the request)
        }
        throw Error('Use the shared car editor for canonical car changes.');
      }
      if (request.operation === 'remove' && ['tracks', 'drivers', 'laps', 'sessions'].includes(request.args?.[0]))
        return { ok: true, value: await (adapter.remove as any)(...request.args) }; // any: forwarded unchanged (the request's arguments)
      const value = await base.editorSave(request);
      client.scheduleHistory();
      return value;
    }
  };
  return new Proxy(base, {
    get(target, key) {
      return key in adapter ? (adapter as any)[key] : typeof target[key] === 'function' ? target[key].bind(target) : target[key]; // any: dynamic key (any method of the adapter)
    }
  });
}
module.exports = { wrap, projection };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
