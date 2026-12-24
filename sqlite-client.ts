'use strict';
const { Worker } = require('node:worker_threads');
const path = require('node:path');
// One persistent worker; synchronous SQLite work stays off the main event loop.
// The worker answers one request after the other, in the order they came, so a request behind others waits. The limit only stops a fault that keeps
// asking for ever (it was 32: two pages drawn at once on a busy computer reached it, and the next request was refused).
const MAX_PENDING = 1000;
class SqliteClient {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare cancelled: Error | null;
  declare closing: Promise<unknown> | null;
  declare opened: { operation: string; args: unknown[] } | null;
  declare failure: unknown;
  declare onProgress: (progress: unknown) => void;
  declare pending: Map<number, SF.SqliteJob>;
  declare revivals: number[] | undefined;
  declare reviving: Promise<void> | null;
  declare sequence: number;
  declare timeoutMs: number;
  declare worker: import('node:worker_threads').Worker | null;
  constructor({ timeoutMs = 600000, onProgress = () => {} }: { timeoutMs?: number; onProgress?: (progress: unknown) => void } = {}) {
    if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 3600000) throw Error('Invalid worker timeout.');
    this.timeoutMs = timeoutMs;
    this.onProgress = onProgress;
    this.pending = new Map<number, SF.SqliteJob>();
    this.sequence = 0;
    this.closing = null;
    this.cancelled = null; // (a cancel while a revive is between workers: the revive starts none)
    this.failure = null;
    this.opened = null; // (audit 2026-11: the database the worker has open, so a new worker can open it again after a crash or a timeout)
    this.reviving = null;
    this.spawn();
  }
  spawn() {
    const worker = new Worker(path.join(__dirname, 'sqlite-worker.js'));
    this.worker = worker;
    worker.on('message', (message: SF.SqliteWorkerReply) => {
      if (worker !== this.worker) return;
      const job: SF.SqliteJob | undefined = this.pending.get(message.id);
      if (!job) return;
      if (message.started) {
        if (!job.timer) this.arm(job);
        return;
      }
      if (message.progress) {
        try {
          this.onProgress(message.progress);
        } catch {
          /* Observers cannot change storage outcome. */
        }
        return;
      }
      this.pending.delete(message.id);
      clearTimeout(job.timer);
      if (message.error) job.reject(Object.assign(Error(message.error.message), { code: message.error.code }));
      else job.resolve(message.value);
    });
    worker.on('error', (error: Error) => {
      if (worker === this.worker) this.fail(error);
    });
    worker.on('exit', (code: number) => {
      if (worker === this.worker && !this.closing)
        this.fail(Error(`SQLite worker exited (${code}); reopen and check the command receipt or migration manifest before retrying.`));
    });
  }
  // (audit 2026-11) after a crash or a timeout the next request starts a new worker and opens the same database again, instead of every request failing
  // until the app is restarted (the final save of a race too). What was uncertain stays so: a save is idempotent by its key, a receipt can be checked.
  revive() {
    // (no more than three new workers a minute: a database that keeps failing is reported, not tried for ever)
    const t = Date.now();
    this.revivals = (this.revivals || []).filter((x: number) => t - x < 60000);
    if (!this.reviving && this.revivals.length >= 3) return Promise.reject(this.failure);
    if (!this.reviving) this.revivals.push(t);
    if (!this.reviving)
      this.reviving = (async () => {
        const old = this.worker;
        this.worker = null;
        try {
          if (old) await old.terminate(); // (none after a revive cancelled between workers)
        } catch {
          /* it may be gone already */
        }
        const cancelled = this.cancelled;
        this.cancelled = null;
        if (cancelled) {
          this.failure = cancelled;
          throw cancelled;
        }
        this.failure = null;
        this.spawn();
        try {
          if (this.opened) await this.send(this.opened.operation, this.opened.args);
        } catch (x) {
          this.failure = x; // (follow-up audit 2026-11: the database did not open again: the next request tries another restart, within the limit)
          throw x;
        }
      })().finally(() => {
        this.reviving = null;
        this.cancelled = null; // (a cancel that came after a failed start has nothing left to stop)
      });
    return this.reviving;
  }
  arm(job: SF.SqliteJob) {
    job.timer = setTimeout(() => {
      this.fail(
        Error(
          'SQLite operation timed out; its outcome is uncertain. Reopen and check the command receipt or migration manifest before retrying.'
        )
      );
      if (this.worker) void this.worker.terminate();
    }, this.timeoutMs);
  }
  fail(error: Error) {
    this.failure ||= error;
    for (const job of this.pending.values()) {
      clearTimeout(job.timer);
      job.reject(this.failure);
    }
    this.pending.clear();
  }
  request(operation: string, ...args: unknown[]): Promise<unknown> {
    if (this.closing) return Promise.reject(this.failure || Error('SQLite worker is closing.'));
    if (this.failure || this.reviving) {
      if (operation === 'close') return Promise.reject(this.failure);
      const before = this.failure;
      return this.revive().then(
        () => this.request(operation, ...args),
        () => Promise.reject(before || this.failure)
      );
    }
    if (operation === 'open' || operation === 'openWorking') this.opened = { operation, args };
    return this.send(operation, args);
  }
  send(operation: string, args: unknown[]) {
    if (operation !== 'close' && this.pending.size >= MAX_PENDING) return Promise.reject(Error('SQLite request queue is full.'));
    return new Promise((resolve, reject) => {
      const id = ++this.sequence,
        job = { resolve, reject, timer: null };
      // (2.4.0 review) a request behind others is timed from when the worker begins it; one sent to an idle worker at once
      if (!this.pending.size) this.arm(job);
      this.pending.set(id, job);
      try {
        this.worker!.postMessage({ id, operation, args });
      } catch (error) {
        clearTimeout((job as SF.SqliteJob).timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }
  migrate(source: string, destination: string) {
    return this.request('migrate', { source, destination });
  }
  open(destination: string) {
    return this.request('open', destination);
  }
  forkCopy(source: string, destination: string) {
    return this.request('forkCopy', source, destination);
  }
  openWorking(destination: string) {
    return this.request('openWorking', destination);
  }
  command(command: unknown) {
    return this.request('command', command);
  }
  compatibilityRead(kind: string, entity: string, value?: unknown) {
    return this.request('compatibilityRead', kind, entity, value);
  }
  lifecycleBarrier() {
    return this.request('lifecycleBarrier');
  }
  lifecycleDiagnostics() {
    return this.request('lifecycleDiagnostics');
  }
  bulkCollect(picks: unknown, deps = true, info: unknown = {}) {
    return this.request('bulkCollect', picks, deps, info);
  }
  bulkDependencies(picks: unknown) {
    return this.request('bulkDependencies', picks);
  }
  inspectImport(file: string) {
    return this.request('inspectImport', file);
  }
  bulkImport(file: string, commandId: string, digest: string) {
    return this.request('bulkImport', file, commandId, digest);
  }
  backupSnapshot(destination: unknown, info: unknown = {}) {
    return this.request('backupSnapshot', destination, info);
  }
  restoreSnapshot(source: unknown, destination: unknown) {
    return this.request('restoreSnapshot', source, destination);
  }
  exportLegacy(file: string, info: unknown = {}) {
    return this.request('exportLegacy', file, info);
  }
  restoreLegacy(file: string, destination: string) {
    return this.request('restoreLegacy', file, destination);
  }
  receipt(id: string) {
    return this.request('receipt', id);
  }
  editorScope() {
    return this.request('editorScope');
  }
  revision(entity: string, id: string) {
    return this.request('revision', entity, id);
  }
  fieldVersion(entity: string, id: string, parts: string[]) {
    return this.request('fieldVersion', entity, id, parts);
  }
  changes(after: unknown, limit: unknown) {
    return this.request('changes', after, limit);
  }
  outbox(databaseId: string, options: unknown) {
    return this.request('outbox', databaseId, options);
  }
  homeStatistics(options: unknown) {
    return this.request('homeStatistics', options);
  }
  homeSessions(options: unknown) {
    return this.request('homeSessions', options);
  }
  raceSeason(options: unknown) {
    return this.request('raceSeason', options);
  }
  raceCharts(ids: unknown) {
    return this.request('raceCharts', ids);
  }
  raceInputs(options: unknown) {
    return this.request('raceInputs', options);
  }
  editorRead(kind: string, entity: string, value: unknown) {
    return this.request('editorRead', kind, entity, value);
  }
  referencePage(entity: unknown, options: unknown) {
    return this.request('referencePage', entity, options);
  }
  referenceDetails(entity: unknown, ids: unknown, revision: unknown) {
    return this.request('referenceDetails', entity, ids, revision);
  }
  historyReferences(rows: unknown) {
    return this.request('historyReferences', rows);
  }
  historyKnown(ids: unknown) {
    return this.request('historyKnown', ids);
  }
  historyPage(pool: string, options: unknown) {
    return this.request('historyPage', pool, options);
  }
  historySession(pool: string, id: string, options: unknown) {
    return this.request('historySession', pool, id, options);
  }
  carStatistics(id: string, options?: { ownRaces?: boolean }) {
    return this.request('carStatistics', id, options);
  }
  driverProgress(id: unknown) {
    return this.request('driverProgress', id);
  }
  catalogue(entity: string, options: unknown) {
    return this.request('catalogue', entity, options);
  }
  cataloguePicture(entity: unknown, id: unknown, revision: unknown) {
    return this.request('cataloguePicture', entity, id, revision);
  }
  deliveryPayload(key: string, token: string) {
    return this.request('deliveryPayload', key, token);
  }
  deliverySnapshot(key: string, options: unknown) {
    return this.request('deliverySnapshot', key, options);
  }
  snapshot(entity: string, id: string, includeMedia = false) {
    return this.request('snapshot', entity, id, includeMedia);
  }
  paddockRead(kind: string, options?: unknown) {
    return this.request('paddockRead', kind, options);
  }
  resourceState() {
    return this.request('resourceState');
  }
  resourceBegin(profileId: string, context: unknown) {
    return this.request('resourceBegin', profileId, context);
  }
  get(entity: string, id: string, includeMedia = false) {
    return this.request('get', entity, id, includeMedia);
  }
  field(entity: string, id: string, parts: string[]) {
    return this.request('field', entity, id, parts);
  }
  page(entity: string, after: unknown, limit: unknown) {
    return this.request('page', entity, after, limit);
  }
  sessionLaps(id: string, after: unknown, limit: unknown) {
    return this.request('sessionLaps', id, after, limit);
  }
  asset(entity: string, id: string, parts: string[]) {
    return this.request('asset', entity, id, parts);
  }
  close(): Promise<unknown> {
    if (this.reviving && !this.closing) return this.reviving.catch(() => {}).then(() => this.close()); // (a new worker is starting: close it when it is there)
    // (audit 2.2.5) After a failure (a time-out, a crash) the worker can not answer any more: closing just stops it. SQLite rolls back whatever it had not
    // committed when the database is opened again, so this is safe, and the app can always quit.
    if (!this.closing && this.failure)
      this.closing = (this.worker ? this.worker.terminate() : Promise.resolve()).then(
        () => undefined,
        () => undefined
      );
    if (!this.closing)
      this.closing = this.request('close').then(
        async (value: unknown) => {
          await this.worker!.terminate(); // (set: close waits for a revive, and none starts while it is closing)
          return value;
        },
        (error: Error) => {
          this.closing = null;
          throw error;
        }
      );
    return this.closing;
  }
  cancel() {
    const error = Error(
      'SQLite worker cancelled; its outcome is uncertain. Reopen and check the command receipt or migration manifest before retrying.'
    );
    this.fail(error);
    if (this.worker) return this.worker.terminate();
    if (this.reviving) this.cancelled = error; // (a revive is between workers: it stops there instead of starting one)
    return Promise.resolve(0);
  }
}
module.exports = SqliteClient;
export type { SqliteClient }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3; the class is exported as a type for the files that require it)
