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
  const api = { clean, raceConfig, begin, due, advance, observe, resetSensor, view, servicePlan };
  root.PitHold = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PitHold: typeof PitHoldLib;
