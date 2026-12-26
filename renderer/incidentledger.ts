// SlotForge Grid, race systems rework (docs/previews/race-systems-overview.html, "the core idea"): one incident ledger per car that every race
// system reads. The device bindings and the engine write it while the race runs; Damage, Penalties, Tyres, Fuel, Failures, BoP and the others
// read it, each with its own settings.
// What it records, each with its time, its lap and its source (device or estimate):
//   - deslots with their time off the slot: oXigen the on-track bit's off and on edges (oxigenlink.ts → engine R.deslot / R.deslotEnd);
//     Carrera a Check Lanes sector over 3 × its best (sectortimes.ts, race.ts → engine R.ledgerSector), or without sectors the slow-lap guess
//     (a lap over the track's deslot time, engine R.cross): those are estimates, and their time is the time they lost
//   - contacts: two cars off the slot within 0.6 s (device deslots only: an estimate has no exact moment)
//   - pit-lane passes (in → out) and standstills in the pit lane: oXigen the pit bit with the trigger at 0 (or the car held at 0 %), Carrera
//     the pit bit and its clear on throttle
//   - the trigger per lap (oXigen: the records that came with the lap) and the lane changes per lap (car.laneChanges, read where they are)
//   - the laps that are not clean (DP1 / BC1): a deslot, a contact, a flag or a pit-lane pass. Only where a device or the Check Lanes judge
//     it (sig); elsewhere cleanLap says null and the older rules decide (the slowest-lap rule, pit laps)
// The ledger is plain data on the car (car.ledger), so the crash-recovery snapshot keeps it exactly (engine R.snapshot keeps the car's fields).
// It also holds the extension point of the race setup's read-only summary "What an incident costs" (costs): each system adds its line.
// Pure functions, tested in Node (tests/incidentledger.test.ts).
const IncidentLedgerLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  type Car = Pick<SF.Car, 'laps'> & Partial<SF.Car>;
  type Entry = SF.LedgerEntry;
  /** two cars off the slot within this long touched (DP3) */
  const CONTACT_MS = 600;
  /** a sector over this many times its best had a deslot in it (Carrera Check Lanes) */
  const SECTOR_FACTOR = 3;
  /** the trigger's range, and full trigger (devicestats.ts: 120 of 127) */
  const TRIGGER_MAX = 127,
    TRIGGER_FULL = 120;
  /** how many laps back a deslot or a pass that went on into the lap that closes is looked for */
  const LOOK_BACK = 20;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  const whole = (v: number) => Math.max(0, Math.round(v));

  // ---- writing (the engine and the device bindings) ----
  /** the ledger of car c, made when it is first needed; sig: what judges a clean lap from now on */
  function ensure(c: Car, sig?: SF.CarLedger['sig']): SF.CarLedger {
    let L = c.ledger;
    if (!L || typeof L !== 'object' || !Array.isArray(L.e)) L = c.ledger = { e: [], x: [] };
    if (!Array.isArray(L.x)) L.x = [];
    if (sig === 'device' || (sig === 'sector' && L.sig !== 'device')) L.sig = sig;
    return L;
  }
  const lapNow = (c: Car) => (Array.isArray(c.laps) ? c.laps.length : 0);
  const openOf = (c: Car | null | undefined, k: Entry['k']): Entry | null => {
    const e = c && c.ledger && Array.isArray(c.ledger.e) ? c.ledger.e : [];
    for (let n = e.length - 1; n >= 0; n--) if (e[n].k === k && e[n].open) return e[n];
    return null;
  };
  function close(x: Entry, end: number) {
    delete x.open;
    x.ms = whole(end - x.at);
  }
  /**
   * The device saw car i leave the slot at t (cars: the race's cars). Gives the deslot and the cars it touched (a device deslot of another car
   * within CONTACT_MS: a contact on both cars). null when the car is already off.
   */
  function deslotOff(cars: (Car | null | undefined)[], i: number, t: number) {
    const c = cars[i];
    if (!c || !Number.isFinite(t) || openOf(c, 'deslot')) return null;
    const L = ensure(c, 'device'),
      entry: Entry = { k: 'deslot', at: t, lap: lapNow(c), src: 'device', open: true };
    const contacts: number[] = [];
    cars.forEach((o, j) => {
      if (j === i || !o || !o.ledger) return;
      const e = o.ledger.e;
      for (let n = e.length - 1; n >= 0; n--) {
        const x = e[n];
        if (x.k !== 'deslot' || x.src !== 'device') continue;
        if (Math.abs(t - x.at) <= CONTACT_MS) contacts.push(j);
        break; // (only its last deslot can be this close)
      }
    });
    L.e.push(entry);
    for (const j of contacts) {
      L.e.push({ k: 'contact', at: t, lap: entry.lap, src: 'device', with: j });
      const o = cars[j]!;
      ensure(o).e.push({ k: 'contact', at: t, lap: lapNow(o), src: 'device', with: i });
    }
    return { entry, contacts };
  }
  /** the car is back on the slot at end (the race clock; in a pause the moment it paused): its time off is known. The deslot, or null */
  function deslotOn(c: Car | null | undefined, end: number) {
    const x = openOf(c, 'deslot');
    if (!x || !Number.isFinite(end)) return null;
    close(x, Math.max(x.at, end));
    return x;
  }
  /** an estimated deslot (Carrera): a slow sector or a slow lap. lap: the lap it belongs to; ms: the time it lost (unknown: left out) */
  function estimate(c: Car, t: number, o: { how: 'sector' | 'lap'; lap?: number; ms?: number | null; sector?: number }) {
    const L = ensure(c, o.how === 'sector' ? 'sector' : undefined),
      lap = Number.isInteger(o.lap) && (o.lap as number) >= 0 ? (o.lap as number) : lapNow(c);
    const entry: Entry = {
      k: 'deslot',
      at: t,
      lap,
      src: 'estimate',
      how: o.how,
      ...(Number.isFinite(o.ms) ? { ms: whole(o.ms as number) } : {}),
      ...(o.sector ? { sector: o.sector } : {})
    };
    L.e.push(entry);
    if (lap < lapNow(c)) mark(c, lap); // (the last sector of a lap that has closed: the lap is no longer clean)
    return entry;
  }
  /** car c drove into (true) or out of (false) the pit lane at t (out: end, the moment it paused in a pause). The pass, or null */
  function pit(c: Car | null | undefined, inPit: boolean, t: number) {
    if (!c || !Number.isFinite(t)) return null;
    const x = openOf(c, 'pit');
    if (inPit) {
      if (x) return null;
      const entry: Entry = { k: 'pit', at: t, lap: lapNow(c), src: 'device', open: true };
      ensure(c).e.push(entry);
      return entry;
    }
    if (!x) return null;
    stand(c, false, t); // (a car that leaves the pit lane no longer stands in it)
    close(x, Math.max(x.at, t));
    return x;
  }
  /** car c stands still in the pit lane (true) or moves again (false) at t. The standstill, or null */
  function stand(c: Car | null | undefined, on: boolean, t: number) {
    if (!c || !Number.isFinite(t)) return null;
    const x = openOf(c, 'stand');
    if (on) {
      if (x) return null;
      const entry: Entry = { k: 'stand', at: t, lap: lapNow(c), src: 'device', open: true };
      ensure(c).e.push(entry);
      return entry;
    }
    if (!x) return null;
    close(x, Math.max(x.at, t));
    return x;
  }
  /** the trigger records (0-127) of lap k of car c (oXigen): its mean and its share at full trigger, in % */
  function trigger(c: Car, k: number, powers: unknown) {
    if (!c || !(k >= 0) || !Array.isArray(powers)) return null;
    const p = powers.filter(v => typeof v === 'number' && Number.isFinite(v)).map(v => Math.max(0, Math.min(TRIGGER_MAX, v as number)));
    if (!p.length) return null;
    const L = ensure(c),
      tr = (L.tr = L.tr || []);
    while (tr.length < k) tr.push(null);
    const v: [number, number] = [
      round1((p.reduce((a, b) => a + b, 0) / p.length / TRIGGER_MAX) * 100),
      round1((p.filter(x => x >= TRIGGER_FULL).length / p.length) * 100)
    ];
    tr[k] = v;
    return v;
  }
  function mark(c: Car, k: number) {
    const L = ensure(c);
    if (L.x.includes(k)) return;
    L.x.push(k);
    if (L.x.length > 1 && L.x[L.x.length - 2] > k) L.x.sort((a, b) => a - b);
  }
  /**
   * Lap k of car c has closed. o.flag: a flag was up at some time in it; o.from: when it began (the race clock). It is not clean with a deslot
   * or a contact in it, a deslot or a pass through the pit lane that was open at some time in it (still open, or ended after it began), a pass
   * that began in it, or a flag. Gives whether it is clean (also without a sig: the ledger keeps the marks, cleanLap reads them only where
   * they are judged).
   */
  function lapClosed(c: Car, k: number, o: { flag?: boolean; from?: number } = {}) {
    if (!c || !(k >= 0)) return true;
    const dirty = !!o.flag || incidentIn(c, k, o.from);
    if (dirty) mark(c, k);
    if (o.flag) {
      const L = ensure(c);
      if (!(L.f = L.f || []).includes(k)) L.f.push(k); // (driverresults.ts: a driver's average leaves these out)
    }
    if (passIn(c, k, o.from)) {
      const L = ensure(c);
      if (!(L.p = L.p || []).includes(k)) L.p.push(k);
    }
    return !dirty;
  }
  /** car c was in the pit lane at some time in lap k (begun at `from`) */
  function passIn(c: Car, k: number, from0?: number) {
    const from = Number.isFinite(from0) ? (from0 as number) : Infinity,
      e = c.ledger && Array.isArray(c.ledger.e) ? c.ledger.e : [];
    for (let n = e.length - 1; n >= 0; n--) {
      const x = e[n];
      if (x.lap < k - LOOK_BACK && !x.open) break;
      if (x.k === 'pit' && (x.lap === k || x.open || x.at + (x.ms || 0) >= from)) return true;
    }
    return false;
  }
  /** lap k of car c (begun at `from`) has an incident so far: a deslot, a contact, or a deslot or a pit-lane pass open in it (lapClosed's test
   * without the flag and without marking: what Push & Save asks of the lap that closes now, review FS9) */
  function incidentIn(c: Car | null | undefined, k: number, from0?: number) {
    const L = c && c.ledger,
      from = Number.isFinite(from0) ? (from0 as number) : Infinity;
    if (!L || !Array.isArray(L.e)) return false;
    for (let n = L.e.length - 1; n >= 0; n--) {
      const x = L.e[n];
      if (x.lap < k - LOOK_BACK && !x.open) break; // (in the order they began: far older ones ended long ago)
      if (x.k === 'stand') continue;
      const spans = x.src === 'device' && x.k !== 'contact' && x.at + (x.ms || 0) >= from; // (it went on into this lap)
      if (x.lap === k || x.open || spans) return true;
    }
    return false;
  }
  /** the race resumed after a pause of d ms: what is still open moves with the clock (a pause is not time off the slot, nor in the pit lane) */
  function shift(c: Car | null | undefined, d: number) {
    if (!c || !c.ledger || !Number.isFinite(d) || !d) return;
    for (const x of c.ledger.e) if (x.open) x.at += d;
  }
  /** lap n left the race (the review: taken out with its time): the laps after it come one sooner */
  function removeLap(c: Car | null | undefined, n: number) {
    const L = c && c.ledger;
    if (!L) return;
    // (what happened in the lap that is gone stays in the totals, and belongs to no lap any more: not to the one that takes its number)
    for (const x of L.e) x.lap = x.lap === n && !x.open ? -1 : x.lap > n ? x.lap - 1 : x.lap;
    L.x = L.x.filter(k => k !== n).map(k => (k > n ? k - 1 : k));
    if (L.f) L.f = L.f.filter(k => k !== n).map(k => (k > n ? k - 1 : k));
    if (L.p) L.p = L.p.filter(k => k !== n).map(k => (k > n ? k - 1 : k));
    if (L.tr) L.tr.splice(n, 1);
  }
  /**
   * (Carrera Check Lanes) what the sector that car's crossing of sensor `sensor` closed says (sp: its splits after the crossing, result: what
   * the tracker made of the crossing): the sector, its time and the car's best of it, and whether it closed the car's lap. null when no sector
   * was closed or it has no time (a missed Check Lane).
   */
  function sectorCheck(sp: SF.CarSplits | null | undefined, sensor: number, result: string): SF.LedgerSectorCheck | null {
    if (!sp || !(sp.n > 0)) return null;
    let k: number, ms: number | null | undefined;
    if (result === 'lap') {
      k = sp.n;
      ms = sp.last ? sp.last[k - 1] : null;
    } else if (result === 'split' && sensor >= 2) {
      k = sensor - 1;
      ms = sp.cur[k - 1];
    } else return null;
    if (typeof ms !== 'number' || !(ms > 0)) return null;
    const best = typeof sp.best[k - 1] === 'number' ? (sp.best[k - 1] as number) : null;
    return { sector: k, ms, best, closed: result === 'lap', slow: best !== null && ms > SECTOR_FACTOR * best };
  }

  // ---- reading (the race systems) ----
  const entriesOf = (c: Car | null | undefined): Entry[] => (c && c.ledger && Array.isArray(c.ledger.e) ? c.ledger.e : []);
  /** (the yellow overtakes, the Safety Car's) car c was off the slot or in the pit lane at some time from `from` to t: a deslot or a pit-lane
   * pass that began by t and was still open, or ended after `from` (one that began before the passer's lap and ended in it counts) */
  const awayBetween = (c: Car | null | undefined, from: number, t: number) =>
    entriesOf(c).some(x => (x.k === 'deslot' || x.k === 'pit') && x.at <= t && (!!x.open || x.at + (x.ms || 0) >= from));
  /** the deslots of car c from lap `lap` on (0-based; none given: all), device and estimated */
  const deslotsSince = (c: Car | null | undefined, lap = -1) => entriesOf(c).filter(x => x.k === 'deslot' && x.lap >= lap);
  /** the deslots of lap k */
  const deslotsOfLap = (c: Car | null | undefined, k: number) => entriesOf(c).filter(x => x.k === 'deslot' && x.lap === k);
  /** how often the car itself reported in lap k that it left the slot */
  const offsOfLap = (c: Car | null | undefined, k: number) => deslotsOfLap(c, k).filter(x => x.src === 'device').length;
  /** a flag was up at some time in lap k */
  const underFlag = (c: Car | null | undefined, k: number) => !!c?.ledger?.f?.includes(k);
  /** the car was in the pit lane at some time in lap k, also when it did not stop */
  const inPitLane = (c: Car | null | undefined, k: number) => !!c?.ledger?.p?.includes(k);
  /** how long an incident lasted (ms): off the slot, in the pit lane, standing; an open one until now (when given, else null); null: not known */
  function offTimeOf(x: Entry | null | undefined, now?: number): number | null {
    if (!x) return null;
    if (x.open) return Number.isFinite(now) ? whole((now as number) - x.at) : null;
    return Number.isFinite(x.ms) ? (x.ms as number) : null;
  }
  /** the contacts of car c (each names the other car: with) */
  const contactsOf = (c: Car | null | undefined, lap = 0) => entriesOf(c).filter(x => x.k === 'contact' && x.lap >= lap);
  /** the passes through the pit lane of car c */
  const pitPasses = (c: Car | null | undefined, lap = 0) => entriesOf(c).filter(x => x.k === 'pit' && x.lap >= lap);
  /** the standstills in the pit lane of car c */
  const standstills = (c: Car | null | undefined, lap = 0) => entriesOf(c).filter(x => x.k === 'stand' && x.lap >= lap);
  /** the time car c stood still in the pit lane (ms), from lap `lap` on; an open standstill counts until now when it is given */
  const standstillMs = (c: Car | null | undefined, lap = 0, now?: number) =>
    standstills(c, lap).reduce((a, x) => a + (offTimeOf(x, now) || 0), 0);
  /** since when car c is off the slot, in the pit lane, standing still (the race clock), null: it is not */
  const offSince = (c: Car | null | undefined) => openOf(c, 'deslot')?.at ?? null;
  const inPitSince = (c: Car | null | undefined) => openOf(c, 'pit')?.at ?? null;
  const standingSince = (c: Car | null | undefined) => openOf(c, 'stand')?.at ?? null;
  /** the trigger of lap k (oXigen): { mean, full } in %, null without records */
  function triggerOfLap(c: Car | null | undefined, k: number) {
    const v = c && c.ledger && c.ledger.tr ? c.ledger.tr[k] : null;
    return Array.isArray(v) ? { mean: v[0], full: v[1] } : null;
  }
  /** the lane changes of lap k, null where the device reports none (devicefacts.ts laneChanges) */
  function lanesOfLap(c: Car | null | undefined, k: number) {
    const lc = c && c.laneChanges;
    if (!lc) return c && c.dev && (root.DeviceFacts || require!('./devicefacts.js')).of(c.dev.kind).laneChanges ? 0 : null;
    return Number(lc.perLap && lc.perLap[k]) || 0;
  }
  /**
   * Lap k of car c is clean (DP1 / BC1): no deslot, no contact, no flag and no pit-lane pass. null where nothing judges it (no device deslot,
   * no Check Lanes: the older rules decide, such as the slowest-lap rule)
   */
  function cleanLap(c: Car | null | undefined, k: number): boolean | null {
    const L = c && c.ledger;
    if (!L || !L.sig) return null;
    return !L.x.includes(k);
  }
  /** false only for a lap the ledger judges not clean: what the pace, the best lap and the records skip */
  const notClean = (c: Car | null | undefined, k: number) => cleanLap(c, k) === false;
  /** car c's ledger as one object with the questions a system asks */
  function view(c: Car | null | undefined): SF.LedgerView {
    return {
      entries: () => entriesOf(c),
      deslotsSince: (lap = 0) => deslotsSince(c, lap),
      deslotsOfLap: (k: number) => deslotsOfLap(c, k),
      offTimeOf: (x: Entry, now?: number) => offTimeOf(x, now),
      contacts: (lap = 0) => contactsOf(c, lap),
      pitPasses: (lap = 0) => pitPasses(c, lap),
      standstills: (lap = 0) => standstills(c, lap),
      standstillMs: (lap = 0, now?: number) => standstillMs(c, lap, now),
      offSince: () => offSince(c),
      inPitSince: () => inPitSince(c),
      standingSince: () => standingSince(c),
      triggerOfLap: (k: number) => triggerOfLap(c, k),
      lanesOfLap: (k: number) => lanesOfLap(c, k),
      cleanLap: (k: number) => cleanLap(c, k),
      judged: () => !!(c && c.ledger && c.ledger.sig)
    };
  }

  // ---- in short: the result and Live Race ----
  /** car c's ledger in short, to save with its result (open incidents count until now, when given); null when there is nothing */
  function summary(c: Car | null | undefined, now?: number): SF.LedgerSummary | null {
    const e = entriesOf(c);
    if (!e.length && !(c && c.ledger && c.ledger.sig && c.ledger.x.length)) return null;
    const s: SF.LedgerSummary = {};
    const add = (k: keyof SF.LedgerSummary, by = 1) => {
      if (by > 0) s[k] = (s[k] || 0) + by;
    };
    for (const x of e) {
      const ms = offTimeOf(x, now);
      if (x.k === 'deslot') {
        add('deslots');
        if (x.src === 'estimate') add('estimated');
        if (ms !== null) {
          add('offMs', ms);
          if (ms > (s.longestMs || 0)) s.longestMs = ms;
        }
      } else if (x.k === 'contact') add('contacts');
      else if (x.k === 'pit') add('pits');
      else if (x.k === 'stand') {
        add('stands');
        if (ms !== null) add('standMs', ms);
      }
    }
    if (c && c.ledger && c.ledger.sig) add('notClean', c.ledger.x.length);
    return Object.keys(s).length ? s : null;
  }
  /** several races added up (a heat race's heats) */
  function sum(list: (SF.LedgerSummary | null | undefined)[]): SF.LedgerSummary | null {
    const s: SF.LedgerSummary = {};
    for (const r of list) {
      if (!r) continue;
      for (const k of Object.keys(r) as (keyof SF.LedgerSummary)[]) {
        const v = Number(r[k]);
        if (!(v > 0)) continue;
        if (k === 'longestMs') s.longestMs = Math.max(s.longestMs || 0, v);
        else s[k] = (s[k] || 0) + v;
      }
    }
    return Object.keys(s).length ? s : null;
  }
  /** what Live Race gets of car c's ledger: scalars only (the summary of what ended, and what is open now), null when there is nothing */
  function live(c: Car | null | undefined): SF.LedgerLive | null {
    const s = summary(c);
    if (!s) return null;
    return {
      ...s,
      ...(offSince(c) !== null ? { off: true as const } : {}),
      ...(inPitSince(c) !== null ? { inPit: true as const } : {}),
      ...(standingSince(c) !== null ? { standing: true as const } : {})
    };
  }
  /** a short line for a person: "3 deslots (1 estimated), 4.2 s off the slot, 1 contact, 2 pit-lane passes" ('' for nothing) */
  function words(s: SF.LedgerSummary | null | undefined) {
    if (!s) return '';
    const n = (v: number | undefined, one: string, more: string) => (v ? `${v} ${v === 1 ? one : more}` : '');
    const out = [
      s.deslots ? n(s.deslots, 'deslot', 'deslots') + (s.estimated ? ` (${s.estimated} estimated)` : '') : '',
      s.offMs ? `${(s.offMs / 1000).toFixed(1)} s off the slot` : '',
      n(s.contacts, 'contact', 'contacts'),
      n(s.pits, 'pit-lane pass', 'pit-lane passes'),
      s.standMs ? `${(s.standMs / 1000).toFixed(1)} s standing in the pit lane` : '',
      n(s.notClean, 'lap not clean', 'laps not clean')
    ];
    return out.filter(Boolean).join(', ');
  }

  // ---- the race setup's summary "What an incident costs" (option A of the core idea): read-only, each system adds its line ----
  type CostFn = (o: SF.IncidentCostInput) => SF.IncidentCostLine | SF.IncidentCostLine[] | null | undefined;
  const costFns: { key: string; system: string; fn: CostFn }[] = [];
  /**
   * The extension point: a race system adds what an incident costs with it. key: its race system (racesystems.ts: 'damage', 'penalty', 'fuel',
   * 'tyrewear', ...; a line of a system switched off at the start is left out); fn: its lines for a setup (null: none, e.g. not chosen).
   * Adding the same key and system again replaces the earlier one.
   */
  function addCost(key: string, system: string, fn: CostFn) {
    const k = costFns.findIndex(x => x.key === key && x.system === system);
    if (k >= 0) costFns.splice(k, 1);
    costFns.push({ key, system, fn });
  }
  const offList = (setup: Partial<SF.RaceSetup> | null | undefined) =>
    String((setup && setup.disabledSystems) || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
  /** the lines of every system that is on in the setup, in the order they were added */
  function costLines(o: SF.IncidentCostInput): SF.IncidentCostLine[] {
    const off = offList(o.setup),
      out: SF.IncidentCostLine[] = [];
    for (const x of costFns) {
      if (off.includes(x.key)) continue;
      let got: ReturnType<CostFn>;
      try {
        got = x.fn(o);
      } catch {
        got = null; // (a line that fails leaves the others)
      }
      for (const l of Array.isArray(got) ? got : got ? [got] : [])
        if (l && l.incident && l.cost) out.push({ system: l.system || x.system, incident: l.incident, cost: l.cost });
    }
    return out;
  }
  const esc = (x: unknown) =>
    String(x == null ? '' : x).replace(
      /[&<>"]/g,
      ch => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[ch]
    );
  /** the summary as the race setup shows it: a small read-only table, or a line that nothing is charged yet */
  function costHtml(o: SF.IncidentCostInput) {
    const lines = costLines(o);
    const body = lines.length
      ? `<table class="incident-costs"><thead><tr><th scope="col">Incident</th><th scope="col">Costs</th><th scope="col">System</th></tr></thead><tbody>${lines
          .map(l => `<tr><td>${esc(l.incident)}</td><td>${esc(l.cost)}</td><td>${esc(l.system)}</td></tr>`)
          .join('')}</tbody></table>`
      : '<p class="muted">No system that is on charges anything for an incident.</p>';
    return `<div class="incident-cost-summary" aria-label="What an incident costs">${body}</div>`;
  }

  const api = {
    CONTACT_MS,
    SECTOR_FACTOR,
    ensure,
    deslotOff,
    deslotOn,
    estimate,
    pit,
    stand,
    trigger,
    lapClosed,
    incidentIn,
    shift,
    removeLap,
    sectorCheck,
    entriesOf,
    awayBetween,
    deslotsSince,
    deslotsOfLap,
    offsOfLap,
    underFlag,
    inPitLane,
    offTimeOf,
    contactsOf,
    pitPasses,
    standstills,
    standstillMs,
    offSince,
    inPitSince,
    standingSince,
    triggerOfLap,
    lanesOfLap,
    cleanLap,
    notClean,
    view,
    summary,
    sum,
    live,
    words,
    costs: { add: addCost, lines: costLines, html: costHtml }
  };
  root.IncidentLedger = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var IncidentLedger: typeof IncidentLedgerLib;
