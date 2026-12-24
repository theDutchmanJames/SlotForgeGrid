'use strict';
// SlotForge Grid: a fixed controller for every driver (docs/previews/fixed-controller-id.html). A club pairs every controller and car once, at home:
// the driver's record has the controller ID (oXigen), the address (Carrera) or the car ID (Scalextric Pro), a field per system.
// - who has a number: of() (the record's, or the number a driver took for now because two had the same), owners()
// - "On the track" (ontrack.ts) puts the driver on their controller; a row or a heat (landing.ts) races on the driver's own number
// - the lock: closed is the driver of the database; open lets someone else drive, or this driver take another number, until it is closed or Grid
//   restarts (nothing of it is saved). Closing it on a number nobody has saves the number with the driver, once; it never replaces a saved one
// - two drivers with one number: heats keep them apart (apart), else the panel of clashHtml asks for another number and Start race waits
// Pure apart from what is open and taken for now, which is kept here in memory; tested in Node.
const FixedIdsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Dev = 'carrera' | 'oxigen' | 'arcpro';
  type Person = Pick<SF.Driver, 'id' | 'name' | 'retired' | 'driverType' | 'oxigenId' | 'carreraId' | 'arcproId'>;
  const KEY = { oxigen: 'oxigenId', carrera: 'carreraId', arcpro: 'arcproId' } as const,
    MAX: Record<Dev, number> = { oxigen: 39, carrera: 6, arcpro: 6 };
  const esc = (s: unknown) =>
    String(s === null || s === undefined ? '' : s).replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]!
    );
  const isDev = (dev: unknown): dev is Dev => typeof dev === 'string' && Object.prototype.hasOwnProperty.call(KEY, dev);
  /** the number in the driver's record (0: none) */
  function saved(d: Person | null | undefined, dev: string) {
    if (!d || !isDev(dev) || d.driverType === 'virtual') return 0;
    const n = Number(d[KEY[dev]]);
    return Number.isInteger(n) && n >= 1 && n <= MAX[dev] ? n : 0;
  }
  // a number taken for now (two drivers had the same); was: the saved number then, so a change in the database ends it
  const now: Record<Dev, Map<string, { id: number; was: number }>> = { carrera: new Map(), oxigen: new Map(), arcpro: new Map() };
  // drivers whose lock is open on a row or in a heat: they race on the number of their place
  const loose: Record<Dev, Set<string>> = { carrera: new Set(), oxigen: new Set(), arcpro: new Set() };
  /** the number of a driver now: the one taken for now, else the saved one (0: none) */
  function of(d: Person | null | undefined, dev: string) {
    const own = saved(d, dev);
    if (!own) return 0;
    const t = now[dev as Dev].get(d!.id);
    return t && t.was === own ? t.id : own;
  }
  const isLoose = (dev: string, id: string) => isDev(dev) && loose[dev].has(id);
  /** the number a driver races on in a row or a heat (0: the number of the place) */
  const rowId = (d: Person | null | undefined, dev: string) => (d && isLoose(dev, d.id) ? 0 : of(d, dev));
  function setLoose(dev: string, id: string, open: boolean) {
    if (isDev(dev)) loose[dev][open ? 'add' : 'delete'](id);
  }
  function take(dev: string, d: Person, id: number) {
    if (!isDev(dev)) return;
    const own = saved(d, dev);
    if (!own || id === own) now[dev].delete(d.id);
    else now[dev].set(d.id, { id, was: own });
  }
  const forget = (dev: string, id: string) => {
    if (isDev(dev)) now[dev].delete(id);
  };
  /** forgets everything that is for now (a test) */
  const reset = () => {
    for (const dev of Object.keys(KEY) as Dev[]) {
      now[dev].clear();
      loose[dev].clear();
    }
    draft.clear();
    said = '';
  };
  /** the drivers who have this number now */
  const owners = <T extends Person>(list: T[], dev: string, id: number) => list.filter(d => !d.retired && of(d, dev) === id);

  // ---- heats: groups of participants, ids[p]: the number of participant p (0: none of their own) ----
  type Place = { p: number; lane: number };
  /** the numbers more than one participant of the same group has: [{ id, ps }] */
  function clashes(groups: number[][], ids: number[]) {
    const out = new Map<number, Set<number>>();
    groups.forEach(g => {
      const by = new Map<number, number[]>();
      g.forEach(p => ids[p] && by.set(ids[p]!, [...(by.get(ids[p]!) || []), p]));
      by.forEach((ps, id) => {
        if (ps.length < 2) return;
        const s = out.get(id) || new Set<number>();
        ps.forEach(p => s.add(p));
        out.set(id, s);
      });
    });
    return [...out].map(([id, ps]) => ({ id, ps: [...ps].sort((a, b) => a - b) })).sort((a, b) => a.id - b.id);
  }
  /** the same groups with drivers of one number in different ones: one of them changes places with someone of the nearest group where that works.
   * Everyone keeps their number of heats, every group its size; a clash that cannot be solved stays */
  function apart(groups: number[][], ids: number[]) {
    const out = groups.map(g => [...g]);
    const twice = (g: number[], p: number, not = -1) => !!ids[p] && g.some(q => q !== p && q !== not && ids[q] === ids[p]);
    for (let g = 0; g < out.length; g++)
      for (let k = out[g]!.length - 1; k >= 0; k--) {
        const p = out[g]![k]!;
        if (!twice(out[g]!, p)) continue;
        const near = out.map((_, h) => h).filter(h => h !== g && !out[h]!.includes(p));
        near.sort((a, b) => Math.abs(a - g) - Math.abs(b - g) || b - a);
        for (const h of near) {
          const at = out[h]!.findIndex(r => !out[g]!.includes(r) && !twice(out[g]!, r, p) && !twice(out[h]!, p, r));
          if (at < 0) continue;
          out[g]![k] = out[h]![at]!;
          out[h]![at] = p;
          break;
        }
      }
    return out;
  }
  /** the number of every participant for the whole race: their own, else the one of their usual place, or the lowest nobody they meet has (0: none
   * is free in every heat, so it is given heat by heat: seat) */
  function numbers(schedule: Place[][], ids: number[], usual: (p: number) => number, max: number) {
    const out = ids.map(x => x || 0),
      fixed = new Set(ids.filter(Boolean)),
      met = ids.map(() => new Set<number>());
    schedule.forEach(g => g.forEach(a => g.forEach(b => a.p !== b.p && met[a.p]?.add(b.p))));
    ids.forEach((own, p) => {
      if (own) return;
      const near = new Set([...met[p]!].map(q => out[q]).filter(Boolean)),
        order = [usual(p), ...Array.from({ length: max }, (_, k) => k + 1)].filter(n => n >= 1);
      out[p] = order.find(n => !fixed.has(n) && !near.has(n)) || order.find(n => !near.has(n)) || 0;
    });
    return out;
  }
  /** the cars of one race with their number: who has one keeps it, of two with the same the first (a final: the better placed); the others get the
   * number of their place, or the lowest free one */
  function seat<T extends { address?: number }>(entries: T[], usual: (e: T) => number, max: number): T[] {
    const taken = new Set<number>(),
      out: (T | null)[] = entries.map(e => {
        if (!Number.isInteger(e.address) || taken.has(e.address!)) return null;
        taken.add(e.address!);
        return e;
      });
    return out.map((e, k) => {
      if (e) return e;
      const was = entries[k]!;
      let n = usual(was);
      if (!(n >= 1) || taken.has(n)) for (n = 1; taken.has(n); n++);
      if (n > max) {
        const { address: _none, ...rest } = was;
        return rest as T;
      }
      taken.add(n);
      return { ...was, address: n };
    });
  }

  // ---- what Home shows ----
  const SHUT = 'M8 11V8a4 4 0 0 1 8 0v3',
    OPEN = 'M8 11V7a4 4 0 0 1 7.7-1.5';
  const andList = (a: string[]) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  /** the lock: attr says what it is about (data-fx-card="7", data-fx-row="2") */
  const lockHtml = (o: { on: boolean; attr: string; about: string; disabled?: boolean }) =>
    `<button type="button" class="fx-lock${o.on ? ' on' : ''}" ${o.attr} aria-pressed="${o.on}" aria-label="${esc((o.on ? 'Unlock ' : 'Lock ') + o.about)}" title="${o.on ? 'Locked to the driver of the database. Open it to change this for now' : 'Open: a change here is for now. Close it for the driver of the database'}"${o.disabled ? ' disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z"/><path d="${o.on ? SHUT : OPEN}"/></svg></button>`;
  type Clash = { id: number; people: { id: string; name: string }[] };
  const draft = new Map<string, number>(); // (what was picked in the panel and not used yet: a redraw keeps it)
  let said = '';
  /** the numbers of the panel: the first keeps the number, the others the next free ones, unless picked otherwise */
  function proposal(list: Clash[], free: number[]) {
    const out = new Map<string, number>(),
      left = [...free];
    list.forEach(c =>
      c.people.forEach((x, k) => {
        const d = draft.get(x.id);
        if (d && (d === c.id || free.includes(d))) {
          out.set(x.id, d);
          if (left.includes(d)) left.splice(left.indexOf(d), 1);
        } else if (!k) out.set(x.id, c.id);
      })
    );
    list.forEach(c => c.people.forEach(x => out.has(x.id) || out.set(x.id, left.shift() || c.id)));
    return out;
  }
  /** two drivers with one number in the same race: who takes another one */
  function clashHtml(list: Clash[], free: number[], word: string, disabled = false) {
    if (!list.length) return '';
    const w = word.charAt(0).toLowerCase() + word.slice(1),
      pick = proposal(list, free),
      dis = disabled ? ' disabled' : '';
    return `<section class="fx-dup" role="group" aria-label="The same ${esc(w)} twice">${list
      .map(
        c =>
          `<b>${esc(andList(c.people.map(x => x.name)))} ${c.people.length > 2 ? 'all' : 'both'} have ${esc(w)} ${c.id}</b><div class="fx-dl">${c.people
            .map(
              x =>
                `<label><span>${esc(x.name)}</span><select data-fx-num="${esc(x.id)}" aria-label="${esc(word)} of ${esc(x.name)}"${dis}>${[
                  c.id,
                  ...free
                ]
                  .map(n => `<option value="${n}"${n === pick.get(x.id) ? ' selected' : ''}>${n}${n === c.id ? '' : ' · free'}</option>`)
                  .join('')}</select></label>`
            )
            .join('')}</div>`
      )
      .join('')}<p class="muted">${
      free.length
        ? `Whoever takes another number pairs their controller and car with it. It is for now: the database keeps ${esc(w)} ${esc(andList(list.map(c => String(c.id))))}.`
        : 'No other number is free. Take someone off with Choose drivers…'
    }</p>${said ? `<p class="hs-why" role="alert">${esc(said)}</p>` : ''}<div><button type="button" class="btn primary" data-fx-use${disabled || !free.length ? ' disabled' : ''}>Use these numbers</button></div></section>`;
  }
  /** a number picked in the panel. true when it was one */
  function onChange(target: Element | null) {
    const el = target as HTMLSelectElement | null;
    if (!el || !el.dataset || el.dataset.fxNum === undefined) return false;
    draft.set(el.dataset.fxNum, Number(el.value));
    return true;
  }
  /** Use these numbers: taken for now, unless two still have the same (it says so). true when they are used */
  function use(list: Clash[], free: number[], dev: string, drivers: Person[], word: string) {
    const pick = proposal(list, free),
      all = [...pick.values()],
      twice = all.find((n, k) => all.indexOf(n) !== k);
    said = twice ? `${word} ${twice} is still chosen twice.` : '';
    if (twice) return false;
    pick.forEach((n, id) => {
      const d = drivers.find(x => x.id === id);
      if (d) take(dev, d, n);
    });
    draft.clear();
    return true;
  }
  /** the numbers that can be given: not in use, those nobody has in the database first */
  function free(dev: string, drivers: Person[], used: Iterable<number>) {
    if (!isDev(dev)) return [];
    const no = new Set(used),
      had = new Set(drivers.filter(d => !d.retired).map(d => of(d, dev))),
      all = Array.from({ length: MAX[dev] }, (_, k) => k + 1).filter(n => !no.has(n));
    return [...all.filter(n => !had.has(n)), ...all.filter(n => had.has(n))];
  }
  /** the choices of the driver's form: every number with who has it (not: the driver of the form) */
  function choices(options: [string, string][], key: string, drivers: Person[], not = ''): [string, string][] {
    const dev = (Object.keys(KEY) as Dev[]).find(d => KEY[d] === key);
    if (!dev) return options;
    return options.map(([v, l]) => {
      const who = v ? drivers.filter(d => !d.retired && d.id !== not && saved(d, dev) === Number(v)).map(d => d.name || '(unnamed)') : [];
      return [v, who.length ? `${l} · ${andList(who)}` : l];
    });
  }

  const api = {
    KEY,
    MAX,
    isDev,
    saved,
    of,
    rowId,
    isLoose,
    setLoose,
    take,
    forget,
    reset,
    owners,
    clashes,
    apart,
    numbers,
    seat,
    andList,
    lockHtml,
    clashHtml,
    onChange,
    use,
    free,
    choices
  };
  root.FixedIds = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var FixedIds: typeof FixedIdsLib;
