// SlotForge Grid, Carrera: Home's "On the track" (docs/previews/carrera-connect-and-join.html, option 2A). On a digital track anyone can hop
// in at any moment: Grid shows the cars the Control Unit has seen, and the person names who drives and which car. No list of drivers is typed
// first, and no "cars that race at once" is needed: the Control Unit's six driver addresses are the grid (Car N is address N).
// - a card per driver address (1-6) that has crossed the line since the Control Unit was connected: live (seen when, laps), with a driver and a
//   car picker. A car first seen in the last minute without a driver is marked New. A car without a driver races as "Address N"
// - a card prepared for an address that is not seen yet (a driver picked on its chip) waits greyed until that car shows; it is in the race too
// - the other addresses are slim chips (a click prepares a card), and the ghost car 7 and the pace car 8 are chips
// - who drove which address is kept (the setting cuAddresses) and offered again; Leave out takes a seen car off Home until it crosses again
// - Start race uses every seen card and every prepared one (raceRows: lane = address - 1, the address on the entry); during the race a car
//   that hops in joins (race.ts joinCar)
// on() says when Home uses it: the timing hardware is the Carrera Control Unit and the race setup is one of single cars (a race, a timed race,
// a practice or a qualifying: not heats, a Qualy Shootout, Time Tokens, Solo, an Endurance Race or a Multi-Class race). Every other Home is
// unchanged. Pure apart from the Home controls at the end (they use the app's api, state and Devices); tested in Node.
const CarreraGridLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const DRIVERS = 6,
    NEW_MS = 60000;
  const esc = (s: unknown) =>
    String(s === null || s === undefined ? '' : s).replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  type Memory = Record<string, { driverId?: string; carId?: string; prepared?: boolean }>;
  type Seen = {
    address: number;
    online: boolean;
    lastSeenAt: number | null;
    firstSeenAt?: number | null;
    laps?: number | null;
    inPit?: boolean;
  };
  type Card = {
    address: number;
    /** on: seen on the track; waiting: prepared, not seen yet; off: neither (a chip) */
    state: 'on' | 'waiting' | 'off';
    isNew: boolean;
    seenAt: number | null;
    laps: number;
    inPit: boolean;
    driverId: string;
    carId: string;
  };

  const chosen = (settings: SF.Settings | null | undefined) => !!root.Hardware && root.Hardware.timingChosen(settings) === 'carrera';
  /** Home shows the cars on the track: the Carrera Control Unit, and a race setup of single cars */
  function on(
    settings: SF.Settings | null | undefined,
    setup: { sessionType?: string; multiClass?: unknown; solo?: unknown } | null | undefined
  ) {
    return (
      chosen(settings) &&
      !!setup &&
      ['race', 'practice', 'qualifying'].includes(String(setup.sessionType)) &&
      !setup.multiClass &&
      !setup.solo
    );
  }
  const memoryOf = (settings: SF.Settings | null | undefined): Memory => {
    const m = settings && (settings as { cuAddresses?: unknown }).cuAddresses;
    return m && typeof m === 'object' && !Array.isArray(m) ? (m as Memory) : {};
  };
  // the addresses taken off Home (Leave out): address → when; the card comes back when the car crosses the line after that
  const left = new Map<number, number>();
  /** the six driver addresses as cards: seen (online), prepared, or a chip */
  function cards(seen: Seen[] | null, memory: Memory, now: number, out: Map<number, number> = left): Card[] {
    return Array.from({ length: DRIVERS }, (_, k) => {
      const a = k + 1,
        s = (seen || []).find(x => x && x.address === a && x.online && x.lastSeenAt !== null) || null,
        m = memory[String(a)] || {},
        gone = !!s && out.has(a) && (s.lastSeenAt as number) <= (out.get(a) as number),
        driverId = String(m.driverId || ''),
        carId = String(m.carId || ''),
        isOn = !!s && !gone,
        first = s && Number.isFinite(Number(s.firstSeenAt)) ? Number(s.firstSeenAt) : s ? Number(s.lastSeenAt) : NaN;
      return {
        address: a,
        state: isOn ? 'on' : m.prepared && (driverId || carId) ? 'waiting' : 'off',
        isNew: isOn && !driverId && now - first < NEW_MS,
        seenAt: s ? s.lastSeenAt : null,
        laps: s ? Math.max(0, Number(s.laps) || 0) : 0,
        inPit: !!(s && s.inPit),
        driverId,
        carId
      };
    });
  }
  /** the entries Start race uses: every seen card and every prepared one, Car N on address N */
  const raceRows = (list: Card[]) =>
    list.filter(c => c.state !== 'off').map(c => ({ lane: c.address - 1, address: c.address, driverId: c.driverId, carId: c.carId }));
  /** the memory with an address's driver or car (prepared: picked while the car is not on the track) */
  function withPick(memory: Memory, address: number, key: 'driverId' | 'carId', value: string, prepared?: boolean): Memory {
    const was = memory[String(address)] || {},
      next = { ...was, [key]: value } as Memory[string];
    if (prepared !== undefined) next.prepared = prepared;
    if (!next.driverId) delete next.driverId;
    if (!next.carId) delete next.carId;
    if (!next.driverId && !next.carId) delete next.prepared;
    const all = { ...memory };
    if (Object.keys(next).length) all[String(address)] = next;
    else delete all[String(address)];
    return all;
  }
  /** a race started with these entries: who drove each address is kept, and the prepared cards are done */
  function afterStart(memory: Memory, rows: { address?: number; driverId?: string; carId?: string }[]): Memory {
    const all: Memory = {};
    Object.keys(memory).forEach(k => {
      const { prepared: _p, ...rest } = memory[k]!; // (a prepared card waited for this race only)
      if (rest.driverId || rest.carId) all[k] = rest;
    });
    rows.forEach(r => {
      if (!Number.isInteger(r.address) || !(r.driverId || r.carId)) return;
      all[String(r.address)] = { ...(r.driverId ? { driverId: r.driverId } : {}), ...(r.carId ? { carId: r.carId } : {}) };
    });
    return all;
  }
  const ago = (seenAt: number | null, now: number) => {
    if (seenAt === null) return 'not seen';
    const s = Math.max(0, Math.round((now - seenAt) / 1000));
    return s < 2 ? 'just now' : s < 90 ? `seen ${s} s ago` : `seen ${Math.round(s / 60)} min ago`;
  };
  const lapsText = (n: number) => `${n} lap${n === 1 ? '' : 's'}`;
  const seenText = (c: Card, now: number) => (c.state === 'on' ? `${ago(c.seenAt, now)} · ${lapsText(c.laps)}` : 'waits for the car');

  type HomeInput = {
    cards: Card[];
    drivers: { id: string; name: string }[];
    cars: { id: string; name: string }[];
    colour: (slot: number) => string;
    roundel: (slot: number, colour: string) => string;
    now: number;
    connected: boolean;
    device: string;
    ghost?: string;
    pace?: string;
    disabled?: boolean;
  };
  /** the "On the track" part of Start a race */
  function homeHtml(o: HomeInput) {
    const dis = o.disabled ? ' disabled' : '',
      shown = o.cards.filter(c => c.state !== 'off'),
      onTrack = o.cards.filter(c => c.state === 'on').length;
    const used = (key: 'driverId' | 'carId', a: number) =>
      new Map(shown.filter(c => c.address !== a && c[key]).map(c => [c[key], 'Address ' + c.address] as [string, string]));
    const opts = (list: { id: string; name: string }[], cur: string, blank: string, taken: Map<string, string>) =>
      `<option value="">${esc(blank)}</option>${list
        .map(
          x =>
            `<option value="${esc(x.id)}"${x.id === cur ? ' selected' : ''}${taken.has(x.id) ? ' disabled' : ''}>${esc(x.name)}${taken.has(x.id) ? ' · ' + esc(taken.get(x.id)) : ''}</option>`
        )
        .join('')}`;
    const card = (c: Card) => {
      const col = o.colour(c.address - 1),
        tag =
          c.state === 'waiting'
            ? '<span class="cu-tag wait">Waits</span>'
            : c.isNew
              ? '<span class="cu-tag new">New</span>'
              : c.inPit
                ? '<span class="cu-tag">In the pit lane</span>'
                : '<span class="cu-tag on">On track</span>';
      return `<div class="cu-card ${c.state}${c.isNew ? ' new' : ''}" data-cu-card="${c.address}" style="--c:${esc(col)}">
        <div class="cu-card-head">${o.roundel(c.address - 1, col)}<span class="cu-card-t"><b>Address ${c.address}</b><small data-cu-seen="${c.address}">${esc(seenText(c, o.now))}</small></span>${tag}</div>
        <div class="cu-card-picks"><label class="hs-sel hs-noico"><select data-cu-addr="${c.address}" data-cu-k="driverId" aria-label="Driver of address ${c.address}"${dis}>${opts(o.drivers, c.driverId, c.state === 'on' && !c.driverId ? 'Who drives?' : '(no driver)', used('driverId', c.address))}</select></label>
        <label class="hs-sel hs-noico"><select data-cu-addr="${c.address}" data-cu-k="carId" aria-label="Car of address ${c.address}"${dis}>${opts(o.cars, c.carId, c.state === 'on' && !c.carId ? 'Which car?' : '(no car)', used('carId', c.address))}</select></label></div>
        <div class="cu-card-foot"><small class="muted">${c.driverId ? '' : `Races as Address ${c.address}`}</small><button type="button" class="btn sm ghost" data-cu-${c.state === 'on' ? 'out' : 'unprep'}="${c.address}"${dis} title="${c.state === 'on' ? 'Not in this race: back when it crosses the line again' : 'Take this card off'}">${c.state === 'on' ? 'Leave out' : 'Remove'}</button></div></div>`;
    };
    const chips = o.cards
      .filter(c => c.state === 'off')
      .map(
        c =>
          `<button type="button" class="cu-chip" data-cu-prep="${c.address}"${dis} title="Prepare a card for this address: it waits until that car shows">Address ${c.address} · not seen</button>`
      )
      .concat([
        `<span class="cu-chip special">Ghost car 7 · ${esc(o.ghost || 'off')}</span>`,
        `<span class="cu-chip special">Pace car 8 · ${esc(o.pace || 'in the pit lane')}</span>`
      ])
      .join('');
    const head = `<div class="hs-sub cu-ot-head"><span class="hs-label">On the track</span><span class="cu-ot-dev${o.connected ? ' on' : ''}"><i aria-hidden="true"></i>${esc(o.device)}</span><span class="muted">${o.connected ? 'Drive a car over the line to add it' : 'Connect the Control Unit to see the cars (App Settings › Timing Hardware)'}</span></div>`;
    const body = shown.length
      ? `<div class="cu-cards" role="group" aria-label="The cars on the track">${shown.map(card).join('')}</div>`
      : `<p class="cu-empty muted">${o.connected ? 'No car has crossed the line yet. Drive each car over the line: it shows here with its address.' : 'No car seen yet.'}</p>`;
    const foot = `<p class="cu-ot-foot muted"><b>${onTrack} car${onTrack === 1 ? '' : 's'} on the track</b>${shown.length > onTrack ? ` · ${shown.length - onTrack} waiting` : ''} · anyone can join during the session</p>`;
    return `<section class="cu-ontrack" id="cu-ontrack">${head}${body}<div class="cu-chips">${chips}</div>${foot}</section>`;
  }

  // ---- Home: the device, the clicks, the changes ----
  const settingsNow = (): SF.Settings => (typeof state !== 'undefined' && state.settings) || {};
  const device = () => (root.Devices ? root.Devices.get('carrera') : null) as SF.DeviceDef | null;
  const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  /** what the Control Unit has seen (null: not connected) */
  function seenNow(): Seen[] | null {
    const d = device();
    try {
      return d && d.connected() && d.controllers ? (d.controllers() as Seen[]) : null;
    } catch {
      return null;
    }
  }
  const cardsNow = (settings: SF.Settings | null | undefined = settingsNow()) => cards(seenNow(), memoryOf(settings), nowMs());
  /** the ghost car 7 and the pace car 8, in words */
  function specials() {
    const s = seenNow() || [],
      g = s.find(x => x.address === 7 && x.online),
      p = s.find(x => x.address === 8 && x.online),
      t = nowMs();
    return {
      ghost: g ? (t - Number(g.lastSeenAt) < 30000 ? 'on the track' : ago(g.lastSeenAt, t)) : 'off',
      pace: p ? (p.inPit ? 'in the pit lane' : t - Number(p.lastSeenAt) < 30000 ? 'on the track' : 'in the pit lane') : 'in the pit lane'
    };
  }
  async function save(memory: Memory) {
    if (typeof api === 'undefined' || !api.setSettings) return;
    const s = await api.setSettings({ cuAddresses: memory } as Partial<SF.Settings>);
    if (s && typeof state !== 'undefined') state.settings = s;
  }
  /** a driver or car picked on a card. true when it was one */
  async function onChange(target: Element | null, redraw: () => void) {
    const el = target as HTMLSelectElement | null;
    if (!el || !el.dataset || el.dataset.cuAddr === undefined) return false;
    const a = Number(el.dataset.cuAddr),
      k = el.dataset.cuK === 'carId' ? 'carId' : 'driverId',
      c = cardsNow().find(x => x.address === a);
    await save(withPick(memoryOf(settingsNow()), a, k, el.value, c && c.state !== 'on' ? true : undefined));
    redraw();
    return true;
  }
  /** Leave out, Remove, a chip that prepares a card. true when it was one */
  async function onClick(target: Element | null, redraw: () => void) {
    const b = target && target.closest ? (target.closest('[data-cu-out],[data-cu-unprep],[data-cu-prep]') as HTMLElement | null) : null;
    if (!b) return false;
    if (b.dataset.cuOut !== undefined) {
      left.set(Number(b.dataset.cuOut), nowMs());
      redraw();
      return true;
    }
    const a = Number(b.dataset.cuUnprep ?? b.dataset.cuPrep),
      mem = memoryOf(settingsNow()),
      was = mem[String(a)] || {};
    if (b.dataset.cuUnprep !== undefined) {
      prepOpen.delete(a);
      await save({ ...mem, [String(a)]: { ...was, prepared: false } });
    } else {
      // (a chip: the card waits for its car; the driver who drove it last time is offered)
      await save({ ...mem, [String(a)]: { ...was, prepared: true, driverId: was.driverId || '' } });
      prepOpen.add(a);
    }
    redraw();
    return true;
  }
  // a chip that was clicked: its card shows (greyed) even before a driver is picked, so the pickers are there
  const prepOpen = new Set<number>();
  /** the cards Home draws: a chip that was just clicked shows as a waiting card */
  const homeCards = (settings: SF.Settings | null | undefined) =>
    cardsNow(settings).map(c =>
      c.state === 'off' && prepOpen.has(c.address) && (memoryOf(settings)[String(c.address)] || {}).prepared
        ? { ...c, state: 'waiting' as const }
        : c
    );
  /** a race starts: who drove each address is kept */
  async function started(rows: { address?: number; driverId?: string; carId?: string }[]) {
    prepOpen.clear();
    await save(afterStart(memoryOf(settingsNow()), rows));
  }
  /** (race.ts) the Race Director named the driver of a car that hopped in: offered for that address next time */
  async function remember(address: number, driverId: string, carId: string) {
    const mem = memoryOf(settingsNow());
    await save({ ...mem, [String(address)]: { ...(driverId ? { driverId } : {}), ...(carId ? { carId } : {}) } });
  }
  // the cards follow the track while Home shows them: a car that appears or goes redraws Home (its Start and checks change), the seen times
  // and laps are written in place, once a second. A control that has the focus is left alone
  let fresh: ReturnType<typeof setInterval> | null = null,
    freshKey = '';
  const keyOf = (list: Card[]) => list.map(c => c.address + c.state + (c.isNew ? 'n' : '')).join(',');
  function keepFresh(redraw: () => void) {
    freshKey = keyOf(homeCards(settingsNow()));
    if (fresh || typeof document === 'undefined' || typeof setInterval === 'undefined') return;
    fresh = setInterval(() => {
      const box = document.getElementById('cu-ontrack');
      if (!box) {
        if (fresh) clearInterval(fresh);
        fresh = null;
        return;
      }
      const list = homeCards(settingsNow()),
        key = keyOf(list),
        t = nowMs();
      if (key !== freshKey && !box.contains(document.activeElement)) {
        freshKey = key;
        return redraw();
      }
      list.forEach(c => {
        const el = box.querySelector(`[data-cu-seen="${c.address}"]`);
        if (el && el.textContent !== seenText(c, t)) el.textContent = seenText(c, t);
      });
    }, 1000);
  }

  const api_ = {
    DRIVERS,
    NEW_MS,
    on,
    memoryOf,
    cards,
    raceRows,
    withPick,
    afterStart,
    ago,
    homeHtml,
    homeCards,
    specials,
    onChange,
    onClick,
    started,
    remember,
    keepFresh,
    left
  };
  root.CarreraGrid = api_;
  if (typeof module !== 'undefined') module.exports = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarreraGrid: typeof CarreraGridLib;
