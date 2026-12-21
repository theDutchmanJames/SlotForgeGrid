// SlotForge Grid: a lap that may hold a missed crossing (docs/previews/arc-pro-in-grid.html 4A). It is about two laps long, and so is a lap with a long
// deslot: the device cannot tell, so Race Control asks the Race Director, and nothing changes the count until he decides:
//   "Add the missed lap"    a lap given, as Race Control's Give a lap (engine.ts adjust), and nothing else
//   "It was a slow lap"     the lap as it is; slower than the track's deslot time it is an estimated deslot now, held back until then (engine.ts slowLap)
// Scalextric Pro (arcrace.ts) and Carrera (carrerarace.ts) add the laps; race.ts draws card() on Race Control and sends the buttons to act().
const MissedLapsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  /** lap: its number in the car's list, -1 while it is held (the race did not run when it came); gap: across a lost link */
  type Missed = { id: number; i: number; lap: number; ms: number; usualMs: number | null; gap: boolean };
  type Host = {
    /** any: the race engine (its adjust and slowLap), null before there is one */
    eng(): any;
    now(): number;
    log(kind: string, i: number, data: Record<string, unknown>): void;
    /** a lap was added or decided: the cars' marks and Race Control are drawn again */
    changed(): void;
  };
  const secs2 = (ms: number) => (ms / 1000).toFixed(2);
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]!
    );
  /** the words of the card */
  const text = (driver: string, m: { lap: number; ms: number; usualMs: number | null }) =>
    m.usualMs
      ? `${driver}, lap ${m.lap} took ${secs2(m.ms)} s (usually ${(m.usualMs / 1000).toFixed(1)} s): a lap may be missing.`
      : `${driver}, lap ${m.lap} took ${secs2(m.ms)} s across a lost link: a lap may be missing.`;
  function create(h: Host) {
    const list: Missed[] = [];
    let seq = 0;
    const carAt = (i: number): SF.Car | null => {
      const e = h.eng();
      return e && Array.isArray(e.cars) ? e.cars[i] || null : null;
    };
    return {
      add(m: Omit<Missed, 'id'>) {
        list.push({ id: ++seq, ...m });
        h.changed();
      },
      /** the first lap of car i that waits for a decision */
      of: (i: number) => list.find(m => m.i === i) || null,
      all: () => list.map(m => ({ ...m })),
      /** a held lap of car i was counted: it is lap n now */
      counted(i: number, n: number) {
        const m = list.find(x => x.i === i && x.lap === -1);
        if (m) m.lap = n;
      },
      /** a new race or heat: the laps of the last one are decided */
      clear() {
        list.length = 0;
      },
      decide(id: number, add: boolean) {
        const k = list.findIndex(m => m.id === id);
        if (k < 0) return false;
        const m = list.splice(k, 1)[0]!,
          e = h.eng();
        if (add && e && typeof e.adjust === 'function') e.adjust(m.i, { laps: 1 }, h.now());
        // (a slow lap after all: one slower than the track's deslot time is an estimated deslot, held back until now)
        if (!add && e && typeof e.slowLap === 'function' && m.lap > 0) e.slowLap(m.i, m.lap - 1, h.now());
        h.log(add ? 'missed-lap-added' : 'missed-lap-slow', m.i, { lap: m.lap, ms: m.ms });
        h.changed();
        return true;
      },
      /** the card(s) of Race Control, '' without one */
      card: () =>
        list
          .map(m => {
            const c = carAt(m.i),
              who = (c && c.driverName) || 'Car ' + (m.i + 1),
              lap = m.lap > 0 ? m.lap : c && Array.isArray(c.laps) ? c.laps.length + 1 : 0;
            return `<div class="rc-call arc-missed" data-arc-missed="${m.id}"><div class="rc-cl-w"><h3>Missed lap? · ${esc(who)}</h3><p>${esc(text(who, { lap, ms: m.ms, usualMs: m.usualMs }))}</p></div><div class="rc-cl-acts"><button type="button" class="btn primary" data-arc-act="missedAdd" data-arc-id="${m.id}">Add the missed lap</button><button type="button" class="btn" data-arc-act="missedSlow" data-arc-id="${m.id}">It was a slow lap</button><span class="hint">Nothing changes the count until you decide.</span></div></div>`;
          })
          .join('')
    };
  }
  const api = { create, text };
  root.MissedLaps = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var MissedLaps: typeof MissedLapsLib;
