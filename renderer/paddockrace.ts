// Records measured completion times independently of the race clock (which pauses).
// No network requests, DOM work or configuration changes occur on a crossing.
(function (root: any, factory: () => unknown) {
  // any: globalThis, given its global by name
  const value = factory();
  if (typeof module === 'object' && module.exports) module.exports = value;
  else root.PaddockRace = value;
})(globalThis, () => {
  const clone = (x: unknown) => JSON.parse(JSON.stringify(x));
  function attach(
    engine: any, // any: the race engine (its methods are wrapped and replaced by name)
    journal: any, // any: the Paddock journal of the race (its heats and crossings, kept as JSON)
    id: string | number,
    clock: () => number = () => Date.now(),
    toWall: (t?: number) => number = () => clock()
  ) {
    if (!journal) return engine;
    if (!journal.heats.length && journal.marks === undefined) journal.marks = 1; // (2.4.0: a new journal marks the laps the hardware measured itself)
    let heat = journal.heats.find((h: { id: string | number }) => h.id === id);
    const ensure = () =>
      heat ||
      ((heat = { id, name: 'Heat ' + id, startedAt: clock(), endedAt: null, entries: [], crossings: {} }), journal.heats.push(heat), heat);
    const driverAt = (c: SF.Car, n: number) => {
      const stint = (c.en?.stints || []).findLast((s: { l0: number }) => n >= s.l0),
        driverId = stint?.d || c.driverId || 'guest';
      return { driverId, driverName: (c.roster || []).find(d => d.id === driverId)?.name || c.driverName || 'Guest' };
    };
    const start = engine.start,
      cross = engine.cross;
    engine.start = function (...args: any[]) {
      // any: forwarded unchanged (to the engine's own start)
      const answer = start.apply(this, args);
      if (engine.status === 'running') {
        const h = ensure();
        h.startedAt = toWall(args[0]);
        h.endedAt = null;
        h.crossings = {};
        h.entries = engine.cars.map((c: SF.Car) => ({
          carId: c.carId || '',
          driverId: c.driverId || 'guest',
          driverName: c.driverName || 'Guest',
          lane: c.lane + 1
        }));
      }
      return answer;
    };
    engine.cross = function (...args: any[]) {
      // any: forwarded unchanged (to the engine's own cross)
      const c = engine.cars[args[0]],
        count = c?.laps.length,
        before = engine.status;
      const answer = cross.apply(this, args);
      if (c && c.laps.length > count) {
        // Resolve at completion, after any engine-triggered swap, while original lap indices still exist.
        const h = ensure(),
          key = String(c.lane),
          list = h.crossings[key] || (h.crossings[key] = []);
        const measured = args[2] && Number.isFinite(args[2].measuredMs) && args[2].measuredMs > 0; // (2.3.1: the lap time came from the hardware's own clock, DS)
        list[c.laps.length - 1] = { at: toWall(args[1]), ...driverAt(c, c.laps.length - 1), ...(measured ? { measured: true } : {}) };
      }
      if (before !== 'finished' && engine.status === 'finished' && ensure().endedAt == null) heat.endedAt = clock();
      return answer;
    };
    const removeLap = engine.removeLap;
    engine.removeLap = function (i: number, n: number, recalc: boolean) {
      const c = engine.cars[i],
        count = c?.laps.length;
      // Upgrade existing checkpoints before their original indices change.
      if (c)
        ensure().crossings[String(c.lane)]?.forEach((crossing: { driverId?: string } | null, index: number) => {
          if (crossing && !crossing.driverId) Object.assign(crossing, driverAt(c, index));
        });
      const result = removeLap.call(this, i, n, recalc);
      if (c && c.laps.length < count) ensure().crossings[String(c.lane)]?.splice(n, 1);
      return result;
    };
    for (const method of ['tick', 'stop']) {
      const original = engine[method];
      engine[method] = function (...args: any[]) {
        // any: forwarded unchanged (to the engine's own method)
        const before = engine.status,
          result = original.apply(this, args);
        if (before !== 'finished' && engine.status === 'finished') ensure().endedAt = clock();
        return result;
      };
    }
    engine.paddockReview = (driverAtLap?: (c: SF.Car, n: number) => string) => {
      const h = ensure();
      h.endedAt = h.endedAt || clock();
      h.endedBy = engine.endedBy || '';
      h.weatherNote = engine.weatherNote?.() || '';
      h.entries = engine.cars.map((c: SF.Car) => ({
        carId: c.carId || '',
        driverId: h.entries.find((e: { lane: number; driverId?: string }) => e.lane === c.lane + 1)?.driverId || c.driverId || 'guest',
        driverName:
          h.entries.find((e: { lane: number; driverName?: string }) => e.lane === c.lane + 1)?.driverName || c.driverName || 'Guest',
        lane: c.lane + 1,
        resultEffects: { reviewMs: c.adjMs || 0, penaltyMs: engine.penMs?.(c) || 0, pluginMs: engine.pluginTimeOf?.(c) || 0 },
        changes: engine.events
          .filter((e: SF.RaceEvent) => e.type === 'swapdone' && e.lane === c.lane && Number.isFinite(e.paddockAt))
          .map((e: SF.RaceEvent) => ({ at: e.paddockAt, driverId: e.to, driverName: e.toName })),
        laps: c.laps.map((time: number, n: number) => ({
          number: n + 1,
          time,
          at: h.crossings[String(c.lane)]?.[n]?.at,
          driverId: (!c.en?.moved && h.crossings[String(c.lane)]?.[n]?.driverId) || driverAtLap?.(c, n) || c.driverId || 'guest',
          driverName:
            (!c.en?.moved && h.crossings[String(c.lane)]?.[n]?.driverName) ||
            (c.roster || []).find(d => d.id === (driverAtLap?.(c, n) || c.driverId))?.name ||
            c.driverName ||
            'Guest',
          removed: c.removed.includes(n),
          valid: !c.bad[n] && !c.invalid.includes(n) && !(c.redLaps || []).includes(n),
          pit: (c.pitLaps || []).includes(n),
          ...(h.crossings[String(c.lane)]?.[n]?.measured ? { measured: true } : {})
        }))
      }));
      return clone(h);
    };
    return engine;
  }
  return { attach };
});
