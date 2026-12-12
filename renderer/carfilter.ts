// SlotForge Digital: the Filter Strip of the car table (design preview "Filters for the car table (9–39 cars)", option A). From 9 cars the Race
// Director's lane cards are the rows of a table (lanecards.ts table mode); the strip above it finds a car fast:
//   Show      All · Running · In the pit · Limited (car control, oXigen) · Needs attention · Retired, each with a live count (0 is greyed, never hidden)
//   Class     a chip per class in its colour, only in a multiclass race
//   Search    a driver or team name, or a car number or controller (a number finds car 14 or controller 14 first); / puts the cursor there
//   Sort      Race order · Car number · Driver A–Z · Best lap · Last lap · Class, then race order
// The rules of the preview: a car that leaves the filter stays LEAVE_MS (3 s), dimmed, then goes; the car the Race Director picked always stays
// (at the top when the filter would hide it); while the mouse is over the table nothing moves (lanecards.ts holds the rows); the filter is kept
// for the session (the next heat) and a new race starts at All.
// Pure, tested in Node (tests/carfilter.test.ts).
const CarFilterLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const STATES: [string, string][] = [
    ['all', 'All'],
    ['run', 'Running'],
    ['pit', 'In the pit'],
    ['lim', 'Limited'],
    ['att', 'Needs attention'],
    ['ret', 'Retired']
  ];
  const SORTS: [string, string][] = [
    ['race', 'Race order'],
    ['num', 'Car number'],
    ['name', 'Driver A–Z'],
    ['best', 'Best lap'],
    ['last', 'Last lap'],
    ['class', 'Class, then race order']
  ];
  const LEAVE_MS = 3000;
  type Filter = { state: string; classes: string[]; q: string; sort: string };
  /** what one car is, for the filter (lanecards.ts makes it from the race) */
  type Fact = {
    lane: number;
    num: number;
    addr: number | null;
    name: string;
    team: string;
    cls: string;
    clsColor: string;
    pos: number;
    best: number | null;
    last: number | null;
    pit: boolean;
    lim: boolean;
    att: boolean;
    ret: boolean;
  };
  /** the filter a race starts with */
  const fresh = (): Filter => ({ state: 'all', classes: [], q: '', sort: 'race' });
  const valid = (f: Partial<Filter> | null | undefined): Filter => ({
    state: STATES.some(s => s[0] === f?.state) ? f!.state! : 'all',
    classes: Array.isArray(f?.classes) ? f!.classes!.filter(x => typeof x === 'string') : [],
    q: typeof f?.q === 'string' ? f.q.slice(0, 60) : '',
    sort: SORTS.some(s => s[0] === f?.sort) ? f!.sort! : 'race'
  });
  /** is anything filtered (the sort alone is not a filter) */
  const active = (f: Filter) => f.state !== 'all' || f.classes.length > 0 || f.q.trim() !== '';

  /** the states of a car: Running (not retired, not in the pit lane), In the pit, Limited (below 100 %), Needs attention, Retired (also a DQ) */
  const statesOf = (x: Fact): Record<string, boolean> => ({
    all: true,
    run: !x.ret && !x.pit,
    pit: x.pit && !x.ret,
    lim: x.lim && !x.ret,
    att: x.att,
    ret: x.ret
  });
  /** how many cars are in each state now */
  function counts(facts: Fact[]) {
    const n: Record<string, number> = {};
    STATES.forEach(([k]) => {
      n[k] = facts.filter(x => statesOf(x)[k]).length;
    });
    return n;
  }
  /** the classes of the race, in the order they first come in the race (none, or one: no class row) */
  function classes(facts: Fact[]) {
    const seen = new Map<string, { key: string; name: string; color: string; n: number }>();
    [...facts]
      .sort((a, b) => (a.pos || 99) - (b.pos || 99))
      .forEach(x => {
        if (!x.cls) return;
        const c = seen.get(x.cls) || { key: x.cls, name: x.cls, color: x.clsColor || '', n: 0 };
        c.n++;
        seen.set(x.cls, c);
      });
    return seen.size > 1 ? [...seen.values()] : [];
  }
  const isNumber = (q: string) => /^\d+$/.test(q.trim());
  /** does the search find the car: a number its car number or controller (or the start of the car number), letters any part of the driver or team */
  function found(x: Fact, q: string) {
    const t = q.trim().toLowerCase();
    if (!t) return true;
    if (isNumber(t)) return String(x.num) === t || (x.addr !== null && String(x.addr) === t) || String(x.num).startsWith(t);
    return x.name.toLowerCase().includes(t) || (!!x.team && x.team.toLowerCase().includes(t));
  }
  /** does the car pass the filter */
  const match = (x: Fact, f: Filter) => statesOf(x)[f.state] !== false && (!f.classes.length || f.classes.includes(x.cls)) && found(x, f.q);
  /** the cars in the order of the sort (a number search: the exact car number or controller first) */
  function sorted(facts: Fact[], f: Filter) {
    const order = classes(facts).map(c => c.key),
      race = (a: Fact, b: Fact) => (a.pos || 99) - (b.pos || 99) || a.num - b.num,
      time = (v: number | null) => (v !== null && Number.isFinite(v) && v > 0 ? v : Infinity);
    const cmp: Record<string, (a: Fact, b: Fact) => number> = {
      race,
      num: (a, b) => a.num - b.num,
      name: (a, b) => a.name.localeCompare(b.name) || a.num - b.num,
      best: (a, b) => time(a.best) - time(b.best) || race(a, b),
      last: (a, b) => time(a.last) - time(b.last) || race(a, b),
      class: (a, b) => ((order.indexOf(a.cls) + 100) % 100) - ((order.indexOf(b.cls) + 100) % 100) || race(a, b)
    };
    const q = f.q.trim(),
      exact = (x: Fact) => (isNumber(q) && (String(x.num) === q || (x.addr !== null && String(x.addr) === q)) ? 0 : 1);
    return [...facts].sort((a, b) => exact(a) - exact(b) || (cmp[f.sort] || race)(a, b));
  }

  /** the memory of the strip between two updates: the filter as it was applied, the cars it showed, and the cars that are leaving (until when) */
  const memory = () => ({ key: '', shown: new Set<number>(), leaving: new Map<number, number>() });
  type Mem = ReturnType<typeof memory>;
  /** what the table shows: every car in its order, each 'in' (it passes), 'leaving' (it left the filter: dimmed for LEAVE_MS), 'pick' (the
   * picked car, kept at the top though the filter hides it) or 'out' (hidden). A change of the filter applies at once (nothing leaves slowly) */
  function apply(facts: Fact[], f: Filter, mem: Mem, now: number, pick: number | null) {
    const key = JSON.stringify([f.state, [...f.classes].sort(), f.q.trim().toLowerCase()]),
      passing = new Set(facts.filter(x => match(x, f)).map(x => x.lane));
    if (key !== mem.key) {
      mem.key = key;
      mem.leaving.clear();
    } else {
      mem.shown.forEach(l => {
        if (!passing.has(l) && !mem.leaving.has(l) && facts.some(x => x.lane === l)) mem.leaving.set(l, now + LEAVE_MS);
      });
      mem.leaving.forEach((until, l) => {
        if (passing.has(l) || until <= now) mem.leaving.delete(l);
      });
    }
    mem.shown = passing;
    const list = sorted(facts, f);
    const how = (x: Fact) =>
      passing.has(x.lane) ? 'in' : mem.leaving.has(x.lane) ? 'leaving' : x.lane === pick && active(f) ? 'pick' : 'out';
    const rows = list.map(x => ({ lane: x.lane, how: how(x) }));
    const picked = rows.filter(r => r.how === 'pick'),
      rest = rows.filter(r => r.how !== 'pick');
    return { rows: [...picked, ...rest], count: passing.size, total: facts.length, on: active(f) };
  }
  /** the car that Enter in the search picks: the one car that passes, else none */
  function only(facts: Fact[], f: Filter) {
    const m = facts.filter(x => match(x, f));
    return m.length === 1 ? m[0].lane : null;
  }
  /** the words of the count line: "Showing 6 of 24 cars" when filtered, else "24 cars" */
  const countText = (count: number, total: number, on: boolean) =>
    on ? `Showing ${count} of ${total} car${total === 1 ? '' : 's'}` : `${total} car${total === 1 ? '' : 's'}`;
  /** a name with the part the search found marked (safe html) */
  function marked(name: string, q: string) {
    const esc = (s: string) =>
      s.replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
    const t = q.trim();
    if (!t || isNumber(t)) return esc(name);
    const i = name.toLowerCase().indexOf(t.toLowerCase());
    return i < 0
      ? esc(name)
      : esc(name.slice(0, i)) + '<mark>' + esc(name.slice(i, i + t.length)) + '</mark>' + esc(name.slice(i + t.length));
  }

  const api = {
    STATES,
    SORTS,
    LEAVE_MS,
    fresh,
    valid,
    active,
    statesOf,
    counts,
    classes,
    found,
    match,
    sorted,
    memory,
    apply,
    only,
    countText,
    marked
  };
  root.CarFilter = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarFilter: typeof CarFilterLib;
