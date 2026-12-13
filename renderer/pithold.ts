// Held pit stops use elapsed race time, so pauses keep the same countdown.
const PitHoldLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  const clean = (v: any) => {
    // any: the settings as saved (each field is checked here)
    const c = v || {},
      n = Number(c.seconds);
    return {
      mode: c.mode === 'driver' ? 'auto' : ['auto', 'manual'].includes(c.mode) ? c.mode : 'follow', // (the old Driver ends pit stop: the timer)
      seconds: Number.isFinite(n) && n > 0 ? Math.min(86400, Math.max(1, n)) : 30,
      work: ['add', 'overlap'].includes(c.work) ? c.work : 'systems'
    };
  };
  const raceConfig = (s: any) => {
    // any: a race setup: its pit fields read as stored
    const c = clean({
      mode: s.pitHoldMode === 'manual' ? 'manual' : 'auto', // (a saved 'driver', the old Driver ends pit stop, is the default)
      seconds: s.pitHoldSeconds,
      work: s.pitServiceWork
    });
    return s.serviceStop !== 'on' || s.sessionType === 'tokens' ? {} : { pitControl: c };
  };
  const begin = (start: number, covered?: unknown) => ({
    start,
    covered: typeof covered === 'boolean' ? covered : null,
    removed: covered === false,
    returned: false,
    departureAt: null,
    observedAt: start,
    extraMs: 0
  });
  const due = (h: SF.PitHold, c: SF.PitControlSettings) => h.start + c.seconds * 1000 + (h.extraMs || 0);
  // Actual job completion offsets, independent of the release timer. null means
  // unreachable (for example sequential work behind refuelling at a zero rate).
  function servicePlan(j: { fuel?: number; repair?: number; tyres?: number; repairAdd?: boolean; tyreAdd?: boolean }) {
    const fuel = Math.max(0, j.fuel || 0),
      repair = (j.repairAdd ? fuel : 0) + Math.max(0, j.repair || 0),
      tyres = (j.tyreAdd ? Math.max(fuel, repair) : 0) + Math.max(0, j.tyres || 0);
    return Object.fromEntries(Object.entries({ fuel, repair, tyres }).map(([k, n]) => [k, Number.isFinite(n) ? n : null]));
  }
  function advance(h: SF.PitHold, c: SF.PitControlSettings, at: number) {
    const end = c.mode === 'auto' ? due(h, c) : null;
    return end != null && at >= end ? Math.max(end, h.releaseNotBefore || 0) : null;
  }
  function resetSensor(h: SF.PitHold, on: boolean | null = null) {
    h.covered = on;
    h.removed = on === false;
    h.returned = false;
    h.departureAt = null;
  }
  function observe(h: SF.PitHold, _c: unknown, at: number, on: boolean) {
    if (at < h.observedAt) return;
    const previous = h.covered;
    h.observedAt = at;
    h.covered = on;
    if (on === false) {
      if (previous === true && h.returned) h.departureAt = at;
      h.removed = true;
    } else if (on === true && previous === false && h.removed) h.returned = true;
  }
  function view(h: SF.PitHold | null | undefined, c: SF.PitControlSettings, at: number) {
    if (!h) return null;
    const remaining = Math.max(0, due(h, c) - at);
    const text =
      c.mode === 'manual'
        ? 'Waiting for Race Director — release at any time'
        : remaining
          ? at >= h.start + c.seconds * 1000
            ? 'Serving penalty'
            : 'Timer ends pit stop'
          : 'Timer complete';
    return { remaining, ready: remaining === 0, canRelease: true, mode: c.mode, covered: h.covered, returned: h.returned, text };
  }
  // ---- (race systems, Service Stop) one hold for every kind of pit work ----
  // docs/previews/race-systems-overview.html, the Service Stop row: "the stop starts when the car stands still in the pit lane; every kind of pit
  // work (repair, stop-go, tyres, fuel, swap) uses the same hold". A race system that needs the car to stand asks for a hold under its own key;
  // the car stands (car control's 'pithold' source: oXigen 0 %, Carrera host throttle 0) while any hold is on, and moves when the last one is
  // freed. The holds are plain data on the car (car.holds), so the crash-recovery snapshot keeps them; they end with the stop (engine.ts closePit
  // frees them all, as a Race Director's release does). The keys, one per owner:
  //   'swap'    endurance: the driver swap (BC5, engine.ts enSensor)          'engine' resources: fitting the spare engine (BC10, +15 s)
  //   'repair'  damage: the repair of a damage level or a failure            'stopgo' penalties: a stop-and-go served standing
  //   'refuel'  fuel: the refuelling while the tank fills                    'tyres'  tyre wear: the tyre change
  // A held Service Stop (car.pitHold, above) holds the car for all of them at once: with it on, these keys only say why it stands.
  type Holds = Record<string, SF.CarHold>;
  const holdsOf = (car: { holds?: Holds | null } | null | undefined): Holds =>
    car && car.holds && typeof car.holds === 'object' ? car.holds : {};
  /** ask that car stand for key from at (the race clock, ms); until: when the hold ends by itself (expire), null or absent: until freed. True when it changed */
  function hold(
    car: { holds?: Holds | null } | null | undefined,
    key: string,
    at: number,
    o: { until?: number | null; why?: string } = {}
  ) {
    if (!car || !key || !Number.isFinite(at)) return false;
    const was = holdsOf(car)[key],
      next: SF.CarHold = {
        at,
        ...(Number.isFinite(o.until) ? { until: o.until as number } : {}),
        ...(o.why ? { why: String(o.why).slice(0, 80) } : {})
      };
    if (was && JSON.stringify(was) === JSON.stringify(next)) return false;
    car.holds = { ...holdsOf(car), [key]: next };
    return true;
  }
  /** the hold of key is over (true when there was one) */
  function free(car: { holds?: Holds | null } | null | undefined, key: string) {
    if (!car || !holdsOf(car)[key]) return false;
    const next = { ...holdsOf(car) };
    delete next[key];
    if (Object.keys(next).length) car.holds = next;
    else delete car.holds;
    return true;
  }
  /** every hold is over (the stop ended, or the Race Director released the car): the keys that were on */
  function freeAll(car: { holds?: Holds | null } | null | undefined) {
    const keys = Object.keys(holdsOf(car));
    if (car && keys.length) delete car.holds;
    return keys;
  }
  /** the keys that hold the car now */
  const heldBy = (car: { holds?: Holds | null } | null | undefined) => Object.keys(holdsOf(car));
  /** does anything hold the car (a held Service Stop or a hold of the list)? */
  const held = (car: { holds?: Holds | null; pitHold?: unknown } | null | undefined) => !!(car && (car.pitHold || heldBy(car).length));
  /** the holds whose time is up at t end: the keys that ended */
  function expire(car: { holds?: Holds | null } | null | undefined, t: number) {
    const out: string[] = [];
    for (const [k, h] of Object.entries(holdsOf(car))) if (Number.isFinite(h.until) && t >= (h.until as number)) out.push(k);
    out.forEach(k => free(car, k));
    return out;
  }
  /** how long the hold of key has left at t (ms), null: no such hold or no end */
  function left(car: { holds?: Holds | null } | null | undefined, key: string, t: number) {
    const h = holdsOf(car)[key];
    return h && Number.isFinite(h.until) ? Math.max(0, (h.until as number) - t) : null;
  }
  /**
   * When a stop starts: the moment the car stood still in the pit lane (standing: the incident ledger's standingSince, the device's word),
   * when that came after it drove in (blockAt); else, with no device that reports a standstill (device false), the old 2-second block. null:
   * not yet (a device that reports standstills, and the car still rolls)
   */
  function stopStart(o: { blockAt: number | null; standing: number | null; device: boolean; block: number; t: number }) {
    if (o.blockAt === null || !Number.isFinite(o.blockAt)) return null;
    if (o.device) return o.standing !== null && Number.isFinite(o.standing) && o.standing >= o.blockAt ? o.standing : null;
    return o.t - o.blockAt >= o.block ? o.blockAt + o.block : null;
  }
  /** the words of a hold for a person ("Driver swap 6 s") */
  const HOLD_WORDS: Record<string, string> = {
    swap: 'Driver swap',
    engine: 'Spare engine',
    repair: 'Repair',
    stopgo: 'Stop-and-go',
    refuel: 'Refuelling',
    tyres: 'Tyre change',
    service: 'Service Stop'
  };
  const holdText = (key: string) => HOLD_WORDS[key] || key;

  const api = {
    clean,
    raceConfig,
    begin,
    due,
    advance,
    observe,
    resetSensor,
    view,
    servicePlan,
    hold,
    free,
    freeAll,
    heldBy,
    held,
    expire,
    left,
    stopStart,
    holdText,
    HOLD_WORDS
  };
  root.PitHold = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PitHold: typeof PitHoldLib;
