'use strict';
import type { SqliteClient } from './sqlite-client.ts';
// Opt-in async adapter for working copies. Callers retain commandId across uncertain retries.
class SqliteRepository {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare client: SqliteClient;
  constructor(client: SqliteClient) {
    this.client = client;
  }
  execute(commandId: unknown, type: string, values: Record<string, unknown>) {
    if (typeof commandId !== 'string' || !commandId) throw Error('Retain a stable commandId before submitting a write.');
    return this.client.command({ ...values, id: commandId, type });
  }
  get(entity: string, id: string, includeMedia = false) {
    return this.client.snapshot(entity, id, includeMedia);
  }
  homeStatistics(options: unknown) {
    return this.client.homeStatistics(options);
  }
  homeSessions(options: unknown) {
    return this.client.homeSessions(options);
  }
  raceSeason(options: unknown) {
    return this.client.raceSeason(options);
  }
  raceCharts(ids: unknown) {
    return this.client.raceCharts(ids);
  }
  raceInputs(options: unknown) {
    return this.client.raceInputs(options);
  }
  referencePage(entity: unknown, options: unknown) {
    return this.client.referencePage(entity, options);
  }
  referenceDetails(entity: unknown, ids: unknown, revision: unknown) {
    return this.client.referenceDetails(entity, ids, revision);
  }
  historyKnown(ids: unknown) {
    return this.client.historyKnown(ids);
  }
  historyPage(pool: string, options: unknown) {
    return this.client.historyPage(pool, options);
  }
  historySession(pool: string, id: string, options: unknown) {
    return this.client.historySession(pool, id, options);
  }
  carStatistics(id: string, options?: { ownRaces?: boolean }) {
    return this.client.carStatistics(id, options);
  }
  driverProgress(id: unknown) {
    return this.client.driverProgress(id);
  }
  catalogue(entity: string, options: unknown) {
    return this.client.catalogue(entity, options);
  }
  cataloguePicture(entity: unknown, id: unknown, revision: unknown) {
    return this.client.cataloguePicture(entity, id, revision);
  }
  add(entity: string, item: unknown, { commandId }: SF.SqliteWriteOptions) {
    return this.execute(commandId, 'addRecord', { entity, item });
  }
  update(entity: string, recordId: string, patch: unknown, { commandId, expectedRevision }: SF.SqliteWriteOptions) {
    return this.execute(commandId, 'updateRecord', { entity, recordId, patch, expectedRevision });
  }
  remove(entity: string, recordId: string, { commandId, expectedRevision }: SF.SqliteWriteOptions) {
    return this.execute(commandId, 'removeRecord', { entity, recordId, expectedRevision });
  }
  mergeDrivers(
    fromId: string,
    intoId: string,
    {
      commandId,
      expectedFromRevision,
      expectedIntoRevision
    }: { commandId: unknown; expectedFromRevision?: unknown; expectedIntoRevision?: unknown }
  ) {
    return this.execute(commandId, 'mergeDrivers', { fromId, intoId, expectedFromRevision, expectedIntoRevision });
  }
  resetService(carId: unknown, { commandId, expectedRevision }: SF.SqliteWriteOptions) {
    return this.execute(commandId, 'resetService', { carId, expectedRevision });
  }
  settings(patch: unknown, { commandId, expectedRevision }: SF.SqliteWriteOptions) {
    return this.execute(commandId, 'setSettings', { patch, expectedRevision });
  }
  addCustomField(entity: string, field: SF.CustomFieldDef, { commandId, expectedRevision }: SF.SqliteWriteOptions) {
    return this.execute(commandId, 'addCustomDefinition', { entity, field, expectedRevision });
  }
  removeCustomField(entity: string, fieldId: string, { commandId, expectedRevision }: SF.SqliteWriteOptions) {
    return this.execute(commandId, 'removeCustomDefinition', { entity, fieldId, expectedRevision });
  }
  setCustomFieldGroup(entity: string, fieldId: string, group: string, { commandId, expectedRevision }: SF.SqliteWriteOptions) {
    return this.execute(commandId, 'setCustomGroup', { entity, fieldId, group, expectedRevision });
  }
  awards(edits: unknown, { commandId }: SF.SqliteWriteOptions) {
    return this.execute(commandId, 'setChampionshipAwards', { edits });
  }
  saveSession(session: unknown, laps: unknown, { commandId, ...resourceOptions }: { commandId: unknown; [option: string]: unknown }) {
    return this.execute(commandId, 'finalizeSession', { session, laps, ...resourceOptions });
  }
  beginResources(profileId: string, context: unknown) {
    return this.client.resourceBegin(profileId, context);
  }
  resources() {
    return this.client.resourceState();
  }
  checkpoint(snapshot: unknown, { commandId, expectedRevision }: SF.SqliteWriteOptions) {
    return this.execute(commandId, 'resourceCheckpoint', { snapshot, expectedRevision });
  }
  clearResources(runId: string, { commandId, expectedRevision }: SF.SqliteWriteOptions) {
    return this.execute(commandId, 'resourceClear', { runId, expectedRevision });
  }
  paddockConnection(connection: unknown, { commandId, expectedRevision }: SF.SqliteWriteOptions) {
    return this.execute(commandId, 'setPaddockConnection', { connection, expectedRevision });
  }
  linkPaddock(
    profile: unknown,
    { commandId, localId, expectedRevision }: { commandId: unknown; localId?: unknown; expectedRevision?: unknown }
  ) {
    return this.execute(commandId, 'linkPaddockCar', { profile, ...(localId ? { localId, expectedRevision } : {}) });
  }
  applyPaddockCatalogue(databaseId: string, cache: unknown, updates: unknown, { commandId, expectedRevision }: SF.SqliteWriteOptions) {
    return this.execute(commandId, 'applyPaddockCatalogue', { databaseId, cache, updates, expectedRevision });
  }
  cacheConfigurations(updates: unknown, { commandId }: SF.SqliteWriteOptions) {
    return this.execute(commandId, 'cachePaddockConfigurations', { updates });
  }
}
module.exports = SqliteRepository;
export type { SqliteRepository }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3; the class is exported as a type for the files that require it)
