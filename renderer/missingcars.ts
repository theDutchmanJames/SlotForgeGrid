// SlotForge Grid: a car that is no longer counted (asked by a race director of club races: a loose magnet sensor costs a car its laps, and nobody sees
// it for many laps). A car that has not crossed the line for much longer than its usual lap is named on Race Control, with what the timing device
// knows about it, and its row lights up on every race screen until it crosses again or the Race Director has seen to it.
// race.ts asks list() while the race runs, puts car.missing on the car (every screen gets it) and draws card(); paint() lights up the rows.
const MissingCarsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Options = { on: boolean; ms: number };
  type More = { slow?: boolean; idle?: (c: SF.Car, i: number) => boolean };
  type Missing = { i: number; ms: number; why: string };
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]!
    );
  /** by itself: this many usual laps, and never sooner than this (a car that is put back on the track in time is no news) */
  const FACTOR = 2.5,
    LEAST = 10000;
  function options(setup: Record<string, unknown> | null | undefined): Options {
    const s = setup || {},
      secs = Number(s.missSeconds);
    return { on: s.missCars !== 'off', ms: s.missCars === 'seconds' ? Math.max(3, Math.min(600, secs > 0 ? secs : 30)) * 1000 : 0 };
  }
  const median = (l: number[]) => {
    const a = l.filter(x => x > 0).sort((x, y) => x - y);
    return a.length ? a[Math.floor((a.length - 1) / 2)]! : 0;
  };
  /** what the timing device knows about it */
  function why(c: SF.Car) {
    const d = c.dev;
    if (d && d.link === 'off') return 'Its controller is off or out of range.';
    if (d && d.track === 'off') return 'It is off the track.';
    if (d && d.track === 'on') return 'It is on the track, but it is not counted. Check its magnet sensor.';
    return 'It is off the track, it stands still, or the line does not see it.';
  }
  /** has the car a reason not to come past? (finished, out, in the pit lane or on its way there; idle: no reason to drive) */
  function excused(c: SF.Car, i: number, more: More) {
    if (c.done || c.retired || c.dq || c.outOfFuel || c.pit || (c.blockAt !== null && c.blockAt !== undefined)) return true;
    if (c.dev && (c.dev.pit || c.dev.pitStop || c.dev.send || c.dev.sentIn || c.dev.held)) return true;
    return !!(more.idle && more.idle(c, i));
  }
  /** the cars that have not crossed the line for too long at time t (off: ms of that time that do not count, per car; idle: a car that has no reason to drive, as a Time Token car without time) */
  function list(cars: SF.Car[], t: number, o: Options, more: More & { off?: (i: number) => number } = {}): Missing[] {
    if (!o.on) return [];
    const usual = cars.map(c => median((c.laps || []).slice(-5))),
      field = median(usual);
    return cars.flatMap((c, i) => {
      if (excused(c, i, more)) return [];
      const lap = usual[i] || field;
      if (!lap) return []; // (nobody has a lap yet: nothing to compare with)
      const limit = (o.ms || Math.max(LEAST, FACTOR * lap)) * (more.slow ? 2 : 1), // (slow: under a yellow flag or the Safety Car)
        ms = t - Number(c.last) - (more.off ? more.off(i) : 0);
      return Number.isFinite(ms) && ms >= limit ? [{ i, ms, why: why(c) }] : [];
    });
  }
  /** The warning of one race. The time starts again when a car has no reason any more to stay away (out of the pit lane, back in the race) and
   *  when a yellow flag ends. Kept as a part of the time since its last crossing, which a pause moves on (engine.ts resume), so a pause changes
   *  nothing. seen(i): no more warning for that car until its next lap. */
  function watch(o: Options) {
    const state = new Map<number, { laps: number; off: number; seen: boolean }>();
    let slow = false,
      open: Missing[] = [];
    return {
      list(cars: SF.Car[], t: number, more: More = {}): Missing[] {
        const green = slow && !more.slow;
        slow = !!more.slow;
        cars.forEach((c, i) => {
          const n = (c.laps || []).length;
          let s = state.get(i);
          if (!s || s.laps !== n) state.set(i, (s = { laps: n, off: 0, seen: false }));
          const since = Math.max(0, t - Number(c.last) || 0);
          if (excused(c, i, more) || (green && !open.some(m => m.i === i))) s.off = since;
          s.off = Math.min(s.off, since);
        });
        open = list(cars, t, o, { ...more, off: i => state.get(i)?.off || 0 }).filter(m => !state.get(m.i)?.seen);
        return open;
      },
      seen(i: number) {
        const s = state.get(i);
        if (s) s.seen = true;
      }
    };
  }
  /** Race Control's card: one for all of them */
  function card(cars: SF.Car[], l: Missing[], roundel: (c: SF.Car) => string) {
    if (!l.length) return '';
    return `<div class="rc-call miss-card" role="alert"><div class="rc-cl-w"><h3>${l.length === 1 ? 'A car is not counted' : l.length + ' cars are not counted'}</h3><div class="miss-l">${l
      .map(m => {
        const c = cars[m.i]!;
        return `<div class="miss-r">${roundel(c)}<span class="miss-n"><b>${esc(c.driverName || 'Car ' + (c.lane + 1))}</b> <span class="miss-t">no lap for ${Math.floor(m.ms / 1000)} s</span><small>${esc(m.why)}</small></span><button type="button" class="btn sm" data-miss-ok="${m.i}" title="No more warning for this car until it crosses the line again: it is being repaired, or you have seen it.">Seen</button></div>`;
      })
      .join('')}</div></div></div>`;
  }
  /** the rows of these cars light up, in every leaderboard of the page (a style of its own: a row that is drawn again keeps it) */
  function css(lanes: number[]) {
    const at = (tail: string) => lanes.map(n => `[data-lap-lane="${n}"]${tail}`).join(',');
    return lanes.length
      ? `${at(':not(tr)')}{box-shadow:inset 0 0 0 .14em #ff7a3d,inset 0 0 0 99em rgb(255 122 61/.2)}${lanes.map(n => `tr[data-lap-lane="${n}"]>td`).join(',')}{box-shadow:inset 0 .12em 0 #ff7a3d,inset 0 -.12em 0 #ff7a3d,inset 0 0 0 99em rgb(255 122 61/.2)}`
      : '';
  }
  let painted = '';
  function paint(cars: (SF.Car | null | undefined)[] | null | undefined) {
    if (typeof document === 'undefined' || !document.head) return;
    const text = css((cars || []).flatMap(c => (c && c.missing && Number.isInteger(c.lane) ? [c.lane] : [])));
    if (text === painted) return;
    painted = text;
    let el = document.getElementById('missingcars-css');
    if (!el) {
      el = document.createElement('style');
      el.id = 'missingcars-css';
      document.head.appendChild(el);
    }
    el.textContent = text;
  }
  const api = { options, list, watch, card, css, paint };
  root.MissingCars = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var MissingCars: typeof MissingCarsLib;
