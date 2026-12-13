'use strict';
import type { Database } from './db.ts';

// Application boundary during the storage conversion. Legacy full-list reads
// remain explicit; writes still use the established JSON domain operations.
// This is not a second database, transaction engine or network patch endpoint.
class DataRepository {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare db: Database;
  declare getResourceStore: () => { saveSession(session: unknown, laps: unknown): unknown } | null;
  constructor(
    db: Database,
    { getResourceStore = () => null }: { getResourceStore?: () => { saveSession(session: unknown, laps: unknown): unknown } | null } = {}
  ) {
    this.db = db;
    this.getResourceStore = getResourceStore;
  }
  list(entity: string) {
    return this.db.list(entity);
  }
  choices(entity: string) {
    return this.db.list(entity).map((r: SF.RecordBase) => ({ id: r.id, name: r.name || 'Untitled' }));
  }
  transferChoices(entity: string) {
    const keys = entity === 'sessions' ? ['setupName', 'date'] : require('./schema')[entity]?.title;
    if (!keys) throw Error('Unknown item type.');
    return this.db.list(entity).map((r: SF.RecordBase) => ({
      id: r.id,
      ...Object.fromEntries(keys.filter((k: string) => r[k] !== undefined).map((k: string) => [k, r[k]]))
    }));
  }
  homeStatistics(options: unknown) {
    return require('./dashboard-read').home(require('./dashboard-read').jsonSource(this.db), options);
  }
  homeSessions(options: unknown) {
    return require('./dashboard-read').navigation(require('./dashboard-read').jsonSource(this.db), options);
  }
  raceSeason(options: unknown) {
    const S = require('./season-read');
    return S.read(S.jsonSource(this.db), options);
  }
  raceCharts(ids: string[]) {
    return require('./display-read').charts(require('./race-read').jsonSource(this.db), ids);
  }
  raceInputs(options: unknown) {
    return require('./race-read').read(require('./race-read').jsonSource(this.db), options);
  }
  editorRead(kind: string, entity: string, value: unknown) {
    const history = require('./setup-history-read');
    return history.KINDS.includes(kind)
      ? history.json(this.db, kind, entity, value)
      : require('./editor-read').read(require('./editor-read').jsonSource(this.db), kind, entity, value);
  }
  referencePage(entity: string, options: unknown) {
    return require('./reference-read').jsonPage(this.db, entity, options);
  }
  referenceDetails(entity: string, ids: string[], revision: string) {
    return require('./reference-read').jsonDetails(this.db, entity, ids, revision);
  }
  historyReferences(rows: unknown) {
    return require('./history-read').jsonReferences(this.db, rows);
  }
  // (2.4.0, speed) which of these races this computer holds, in either list (racing or tokens)
  historyKnown(ids: unknown) {
    const held = new Set<string>(this.db.data.sessions.map((s: SF.Session) => s.id));
    return require('./history-read')
      .knownRequest(ids)
      .filter((id: string) => held.has(id));
  }
  historyPage(pool: string, options: unknown) {
    return require('./history-read').jsonPage(this.db, pool, options);
  }
  historySession(pool: string, id: string, options: unknown) {
    return require('./history-read').jsonSession(this.db, pool, id, options);
  }
  carStatistics(id: string, options?: { ownRaces?: boolean }) {
    return require('./history-read').jsonCar(this.db, id, options);
  }
  driverProgress(id: unknown) {
    return require('./driver-progress').jsonDriver(this.db, id);
  }
  catalogue(entity: string, options: unknown) {
    return require('./catalogue-read').jsonPage(this.db, entity, options);
  }
  cataloguePicture(entity: string, id: string, revision: string) {
    return require('./catalogue-read').jsonPicture(this.db, entity, id, revision);
  }
  get(entity: string, id: string) {
    return this.db.getRecord(entity, id);
  }
  localCars() {
    return this.db.localCarSummaries();
  }
  linkedLaps(entity: string, id: string) {
    return this.db.linkedLaps(entity, id);
  }
  customFields(entity: string) {
    return this.db.listCustomFields(entity);
  }
  affectedSharedSessions(entity: string, id: string) {
    return require('./shared-library-cascade').json(this.db.data, entity, id);
  }
  async attachSharedHistory(input: { sessionId: string }) {
    const old = this.db.data.sessions.find((s: SF.Session) => s.id === input.sessionId),
      next = require('./shared-library-adopted-history').attach(
        old,
        this.db.data.laps.filter((l: SF.LapFields) => l.sessionId === input.sessionId),
        input
      );
    const index = this.db.data.sessions.indexOf(old);
    this.db.data.sessions[index] = next;
    this.db.touch(next);
    try {
      await this.db.commit();
      await this.db.saved();
    } catch (e) {
      this.db.data.sessions[index] = old;
      this.db.touch(old);
      throw e;
    }
  }
  async importSharedPrepared({ items }: { items: unknown }) {
    const before = Object.fromEntries(require('./transfer').ORDER.map((e: string) => [e, this.db.data[e].length])),
      fields = this.db.data.customFields;
    try {
      require('./shared-library-import').applyPrivate(this.db.data, items);
      await this.db.commit();
      await this.db.saved();
    } catch (e) {
      for (const [key, length] of Object.entries(before)) this.db.data[key].length = length;
      this.db.data.customFields = fields;
      throw e;
    }
  }
  // (audit 2.2.5) a background write that fails takes the change back (db.guard / takeUndo)
  async undone(change: () => unknown) {
    const result = change(),
      undo = this.db.takeUndo?.();
    try {
      await this.db.saved();
    } catch (x) {
      if (undo) undo();
      throw x;
    }
    return result;
  }
  async add(entity: string, item: Record<string, unknown>) {
    return this.undone(() => this.db.add(entity, item));
  }
  async update(entity: string, id: string, patch: any) {
    // any: untrusted IPC payload (a patch from the page)
    if (entity === 'slotcars') {
      // Paddock owns linked catalogue fields. Local race/maintenance fields
      // remain editable, exactly as in the former main-process handler.
      patch = { ...patch };
      delete patch.paddock;
      if (this.db.isPaddockLinkedCar(id)) for (const key of require('./paddock').COPY_FIELDS) delete patch[key];
    }
    return this.undone(() => this.db.update(entity, id, patch));
  }
  async libraryResult(sessionId: string, action: string) {
    return this.undone(() => this.db.libraryResult(sessionId, action));
  }
  async remove(entity: string, id: string) {
    if (entity === 'sessions') return this.removeSession(id);
    await this.undone(() => this.db.remove(entity, id));
  } // (a session takes its laps and the cars' lap counters with it, as on SQLite)
  async mergeDrivers(fromId: string, intoId: string) {
    return this.undone(() => this.db.mergeDrivers(fromId, intoId));
  }
  async saveSession(session: { resourceRunId?: unknown }, laps: SF.NewLap[]) {
    if (session.resourceRunId) {
      const resources = this.getResourceStore();
      if (!resources) throw new Error('Resource storage is not ready.');
      return resources.saveSession(session, laps);
    }
    return this.db.saveSessionAsync(session, laps);
  }
  async removeSession(id: string) {
    await this.undone(() => this.db.removeSession(id));
  }
  async addCustomField(entity: string, field: SF.DbCustomFieldInput) {
    return this.undone(() => this.db.addCustomField(entity, field));
  }
  async removeCustomField(entity: string, id: string) {
    await this.undone(() => this.db.removeCustomField(entity, id));
  }
  async setCustomFieldGroup(entity: string, id: string, group: string) {
    return this.undone(() => this.db.setCustomFieldGroup(entity, id, group));
  }
}

module.exports = DataRepository;
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
