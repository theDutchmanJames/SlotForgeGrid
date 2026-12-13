'use strict';
// Track the entire accepted operation, including awaits before it reaches storage.
class WorkGate {
  // (TypeScript: the fields the methods set, type-only)
  declare closing: boolean;
  declare jobs: Set<Promise<unknown>>;
  constructor() {
    this.closing = false;
    this.jobs = new Set<Promise<unknown>>();
  }
  run<T>(fn: () => T | PromiseLike<T>) {
    if (this.closing)
      return Promise.reject(Object.assign(Error('Grid is closing. Reopen it before trying again.'), { code: 'APP_CLOSING' }));
    const job = Promise.resolve().then(fn);
    this.jobs.add(job);
    job.then(
      () => this.jobs.delete(job),
      () => this.jobs.delete(job)
    );
    return job;
  }
  stop() {
    this.closing = true;
  }
  async idle() {
    while (this.jobs.size) await Promise.allSettled([...this.jobs]);
  }
}
// A failed drain stays closed to new work, but may be retried. Never force a
// process exit on a timer while an accepted operation is still running.
class Shutdown {
  // (TypeScript: the fields the methods set, type-only)
  declare drain: () => unknown;
  declare gate: WorkGate;
  declare job: Promise<void> | null;
  declare quiesce: () => unknown;
  declare ready: boolean;
  constructor({ gate, quiesce, drain }: { gate: WorkGate; quiesce: () => unknown; drain: () => unknown }) {
    Object.assign(this, { gate, quiesce, drain });
    this.ready = false;
    this.job = null;
  }
  run() {
    if (this.ready) return Promise.resolve();
    if (this.job) return this.job;
    this.gate.stop();
    this.job = Promise.resolve()
      .then(() => this.quiesce())
      .then(() => this.drain())
      .then(() => {
        this.ready = true;
      })
      .finally(() => {
        this.job = null;
      });
    return this.job;
  }
}
module.exports = { WorkGate, Shutdown };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
