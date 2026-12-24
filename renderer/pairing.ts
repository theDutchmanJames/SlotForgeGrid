// SlotForge Grid: controller pairing (product plan §3 "Car slots", §9, §10 item 1). Which controller drives the car in each slot of the grid.
//
// The model: per device, slot → address, kept in the setting controllerPairings ({ oxigen: { '0': 5, '2': 1 }, carrera: { ... } }).
//   - slot: the place of a car in the grid (entry.lane: Car 1 is slot 0); address: an oXigen controller ID (1-39) or a Carrera car address (1-8).
//   - keyed by slot, not by driver: a controller stays at its place on the drivers' stand (a Carrera controller is plugged into the socket of its
//     address), while drivers move from place to place in heats, rotations and Swap Seats, and guests and teams have no driver of their own. The
//     race finds a car by its slot already, so a slot's address is all a race needs.
//   - a slot without a pairing has its default: Car n is address n (oXigen controller n; Carrera address n for the six driver addresses), unless
//     another slot was paired with that address by hand. Carrera's 7 (ghost car) and 8 (pace car) are only ever paired by hand.
// When a race starts every entry gets its address (withAddresses, race.ts); the device links then find a car by it (ctx.addressIndex).
// Home shows the pairing on every row (rowControl) with what is wrong (two cars with one address, an address the device has not seen); the oXigen
// pairs by a press of a controller button (listen), the Carrera by choosing the address (or by driving the car over the line).
// Pure apart from the Home controls at the end (they use the app's api, state and Devices); tested in Node.
const PairingLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const LISTEN_MS = 30000;
  const esc = (s: unknown) =>
    String(s === null || s === undefined ? '' : s).replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const FI = () => (root.FixedIds || require!('./fixedids.js')) as typeof FixedIds;
  const devices = (): typeof DevicesLib | null => root.Devices || null;
  const deviceOf = (id: string) => {
    const D = devices();
    return D ? D.get(id) : null;
  };
  /** the device in use (the timing hardware chosen), '' when it is none or pairs nothing */
  const deviceIdOf = (settings: SF.Settings | null | undefined) => {
    const id: string = root.Hardware ? root.Hardware.timingChosen(settings) : '';
    const d = deviceOf(id);
    return d && d.pairing ? id : '';
  };
  const specOf = (id: string): SF.DevicePairing | null => {
    const d = deviceOf(id);
    return d && d.pairing ? d.pairing : null;
  };
  const valid = (spec: SF.DevicePairing, a: unknown): a is number =>
    Number.isInteger(a) && (a as number) >= spec.min && (a as number) <= spec.max;
  const carName = (slot: number) => 'Car ' + (slot + 1);
  /** 'Controller 5', 'Address 7 (ghost car)' */
  const label = (spec: SF.DevicePairing, a: number | null) =>
    a === null ? 'No controller' : `${spec.word} ${a}${spec.names && spec.names[a] ? ' (' + spec.names[a] + ')' : ''}`;

  /** the pairings of a device, cleaned: slot → address */
  function mapOf(settings: SF.Settings | null | undefined, id: string, spec: SF.DevicePairing | null = specOf(id)) {
    const out = new Map<number, number>(),
      raw = settings && settings.controllerPairings && settings.controllerPairings[id];
    if (!spec || !raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(k => {
      const slot = Number(k),
        a = raw[k];
      if (Number.isInteger(slot) && slot >= 0 && slot < 64 && valid(spec, a)) out.set(slot, a);
    });
    return out;
  }
  /** the address of a slot: paired by hand, else the default (Car n = address n) unless another slot was paired with it, else none */
  function addressFor(
    settings: SF.Settings | null | undefined,
    id: string,
    slot: number,
    spec: SF.DevicePairing | null = specOf(id)
  ): { address: number | null; source: SF.PairingRow['source'] } {
    if (!spec) return { address: null, source: 'none' };
    const m = mapOf(settings, id, spec);
    if (m.has(slot)) return { address: m.get(slot)!, source: 'paired' }; // (!: has() said so)
    const d = slot + 1;
    if (d >= spec.min && d <= spec.drivers && ![...m.values()].includes(d)) return { address: d, source: 'default' };
    return { address: null, source: 'none' };
  }
  /** the pairing of these slots with what is wrong: two slots with one address, an address the device has not seen (seen: null = not known) */
  function rowsOf(
    settings: SF.Settings | null | undefined,
    id: string,
    slots: number[],
    seen: number[] | null = null,
    spec: SF.DevicePairing | null = specOf(id)
  ): SF.PairingRow[] {
    const rows = slots.map(slot => ({ slot, ...addressFor(settings, id, slot, spec) }));
    return rows.map(r => ({
      ...r,
      dup: r.address === null ? [] : rows.filter(o => o.slot !== r.slot && o.address === r.address).map(o => o.slot),
      unseen: r.address !== null && !!seen && !seen.includes(r.address)
    }));
  }
  /** the entries of a race with their address (an entry that has one, or has no slot, stays as it is) */
  function withAddresses<T extends { lane?: number; address?: number }>(entries: T[], settings: SF.Settings | null | undefined): T[] {
    const id = deviceIdOf(settings),
      spec = specOf(id);
    if (!spec || !Array.isArray(entries)) return entries;
    // (fixedids.ts) a driver with a controller of their own races on it, in any slot; nobody else in the race gets that number
    const placed = entries.filter(e => e && Number.isInteger(e.lane) && (e.lane as number) >= 0);
    if (placed.some(e => Number.isInteger(e.address))) {
      const at = new Map(
        FI()
          .seat(placed, e => addressFor(settings, id, e.lane as number, spec).address || 0, spec.drivers)
          .map((e, k) => [placed[k], e])
      );
      return entries.map(e => at.get(e) || e);
    }
    return entries.map(e => {
      if (!e || Number.isInteger(e.address) || !Number.isInteger(e.lane) || (e.lane as number) < 0) return e;
      const a = addressFor(settings, id, e.lane as number, spec).address;
      return a === null ? e : { ...e, address: a };
    });
  }
  /** the setting with slot paired to address (null: back to its default) */
  function withPair(settings: SF.Settings | null | undefined, id: string, slot: number, address: number | null): SF.ControllerPairings {
    const all: SF.ControllerPairings = { ...((settings && settings.controllerPairings) || {}) },
      mine: Record<string, number> = { ...(all[id] || {}) };
    if (address === null) delete mine[String(slot)];
    else mine[String(slot)] = address;
    all[id] = mine;
    return all;
  }
  /** a press of a controller claims a slot: refused when another of these slots was paired with it by hand (it names that car) */
  function claim(settings: SF.Settings | null | undefined, id: string, slot: number, address: number, slots: number[] = []) {
    const spec = specOf(id);
    if (!spec || !valid(spec, address)) return { ok: false, text: `${spec ? spec.word : 'Address'} ${address} cannot be paired.` };
    const m = mapOf(settings, id, spec);
    const other = [...m.entries()].find(([s, a]) => a === address && s !== slot && (!slots.length || slots.includes(s)));
    if (other)
      return {
        ok: false,
        text: `${label(spec, address)} is already paired with ${carName(other[0])}. Unpair it there first (choose Auto), or pick it here from the list.`
      };
    return { ok: true, pairings: withPair(settings, id, slot, address), text: `${label(spec, address)} is paired with ${carName(slot)}.` };
  }
  /** the addresses the device has seen lately; null when it is not connected (nothing can be said) */
  function seenOf(id: string): number[] | null {
    const d = deviceOf(id);
    try {
      if (!d || !d.connected() || !d.controllers) return null;
      return d
        .controllers()
        .filter(c => c.online)
        .map(c => c.address);
    } catch {
      return null;
    }
  }

  // ---- who drives each slot (Home tells it, the Cars pages and the cards show it) ----
  let names: string[] = [];
  const setNames = (list: string[]) => {
    names = Array.isArray(list) ? list.map(x => String(x || '')) : [];
  };
  /** 'Car 3 · Anna' */
  const slotText = (slot: number) => carName(slot) + (names[slot] ? ' · ' + names[slot] : '');
  /** the slot an address drives now, by the pairing of the device in use ('' when none) */
  function pairedText(settings: SF.Settings | null | undefined, id: string, address: number, slots?: number) {
    const spec = specOf(id);
    if (!spec) return '';
    const n = slots ?? (names.length || spec.drivers); // (the grid Home has drawn, else the default addresses)
    const hit = Array.from({ length: Math.max(0, n) }, (_, s) => s).filter(s => addressFor(settings, id, s, spec).address === address);
    return hit.map(slotText).join(', ');
  }
  /** the Home cards: the device in use, connected or not, and every controller it has seen with the car it drives */
  function status(settings: SF.Settings | null | undefined, slots?: number): SF.DigitalStatus {
    const id = deviceIdOf(settings),
      d = deviceOf(id),
      spec = specOf(id);
    const at = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!d || !spec) return { id: '', name: '', connected: false, virtual: false, version: '', word: '', at, controllers: [] };
    let connected = false,
      list: SF.DeviceController[] = [],
      info = { version: '', virtual: false };
    try {
      connected = !!d.connected();
      list = d.controllers ? d.controllers() : [];
      info = d.info ? d.info() : info;
    } catch {
      /* a device that fails shows as not connected */
    }
    return {
      id,
      name: d.name,
      connected,
      virtual: !!info.virtual,
      version: info.version || '',
      word: spec.word,
      at,
      controllers: list.map(c => ({ ...c, label: label(spec, c.address), paired: pairedText(settings, id, c.address, slots) }))
    };
  }

  // ---- listening for a press (oXigen: a controller button; Carrera: a car over the line) ----
  let listening: { id: string; slot: number; off: () => void; timer: ReturnType<typeof setTimeout> | null } | null = null;
  let message = '',
    messageAt = 0; // (what the last pairing said: shown for a minute, and while it listens)
  const stop = () => {
    if (!listening) return;
    try {
      listening.off();
    } catch {
      /* already stopped */
    }
    if (listening.timer) clearTimeout(listening.timer);
    listening = null;
  };
  /** listen for one press for slot: done(address) with it, done(null) after ms or when it cannot listen */
  function listen(id: string, slot: number, done: (address: number | null) => void, ms = LISTEN_MS) {
    stop();
    const d = deviceOf(id);
    if (!d || !d.onPress) {
      done(null);
      return false;
    }
    let off: (() => void) | null = null;
    const me = { id, slot, off: () => off && off(), timer: null as ReturnType<typeof setTimeout> | null };
    listening = me;
    off = d.onPress((address: number) => {
      if (listening !== me) return;
      stop();
      done(address);
    });
    if (ms > 0)
      me.timer = setTimeout(() => {
        if (listening !== me) return;
        stop();
        done(null);
      }, ms);
    return true;
  }
  const listeningFor = () => (listening ? { id: listening.id, slot: listening.slot } : null);

  // ---- Home: a control on every row, the warnings under the rows, the clicks ----
  const settingsNow = (): SF.Settings => (typeof state !== 'undefined' && state.settings) || {};
  /** the control of one slot (a row of Start a race); '' when the timing hardware pairs nothing */
  function rowControl(settings: SF.Settings | null | undefined, slot: number, o: { slots?: number[]; disabled?: boolean } = {}) {
    const id = deviceIdOf(settings),
      spec = specOf(id),
      d = deviceOf(id);
    if (!spec || !d) return '';
    const slots = o.slots && o.slots.length ? o.slots : [slot],
      row = rowsOf(settings, id, slots, seenOf(id), spec).find(r => r.slot === slot) || rowsOf(settings, id, [slot], seenOf(id), spec)[0],
      dis = o.disabled ? ' disabled' : '',
      def = addressFor({}, id, slot, spec).address,
      opts =
        `<option value=""${row.source !== 'paired' ? ' selected' : ''}>Auto (${esc(def === null ? 'none' : row.source === 'none' ? 'none: ' + label(spec, def) + ' is on another car' : label(spec, def))})</option>` +
        Array.from({ length: spec.max - spec.min + 1 }, (_, k) => spec.min + k)
          .map(
            a => `<option value="${a}"${row.source === 'paired' && row.address === a ? ' selected' : ''}>${esc(label(spec, a))}</option>`
          )
          .join(''),
      wait = listening && listening.id === id && listening.slot === slot;
    const bad = row.dup.length
      ? `Also on ${row.dup.map(carName).join(', ')}`
      : row.address === null
        ? 'No controller'
        : row.unseen
          ? spec.press
            ? 'Not seen: switch it on'
            : 'Not seen on the track yet'
          : '';
    let sim = '';
    if (wait && d.simPress && d.info && d.info().virtual) {
      const list = d.controllers ? d.controllers().map(c => c.address) : [];
      sim = list.length
        ? `<span class="hs-pairsim">Virtual: ${list.map(a => `<button type="button" class="btn sm" data-pair-sim="${a}">${a}</button>`).join('')}</span>`
        : '';
    }
    keepFresh();
    return `<span class="hs-pair${row.dup.length || row.address === null ? ' bad' : row.unseen ? ' warn' : ''}" data-pair-row="${slot}" data-pair-slots="${slots.join(',')}"${o.disabled ? ' data-pair-off="1"' : ''}><small class="hs-pairk">${esc(spec.press ? 'Controller' : 'Car address')}</small><select data-pair-addr="${slot}" aria-label="${esc((spec.press ? 'Controller for ' : 'Car address of ') + carName(slot))}"${dis}>${opts}</select>${
      spec.press
        ? `<button type="button" class="btn sm${wait ? ' on' : ''}" data-pair-press="${slot}" aria-pressed="${wait ? 'true' : 'false'}" title="Then press a button on the controller (or switch it on)"${dis}>${wait ? 'Press a button…' : 'Pair'}</button>`
        : ''
    }${bad ? `<small class="hs-pairbad">${esc(bad)}</small>` : ''}${sim}</span>`;
  }
  // the controls follow the device while they are on screen (seen or not, a press, a virtual controller to press), once a second. A control
  // that has the focus is left alone (a list that is open stays open)
  let fresh: ReturnType<typeof setInterval> | null = null;
  const shown = new WeakMap<Element, string>();
  function keepFresh() {
    if (fresh || typeof document === 'undefined' || typeof setInterval === 'undefined') return;
    fresh = setInterval(() => {
      const els = document.querySelectorAll('[data-pair-row]');
      if (!els.length) {
        if (fresh) clearInterval(fresh);
        fresh = null;
        return;
      }
      els.forEach(el => {
        const e = el as HTMLElement;
        if (e.contains(document.activeElement)) return;
        const slots = String(e.dataset.pairSlots || '')
            .split(',')
            .filter(Boolean)
            .map(Number),
          html = rowControl(settingsNow(), Number(e.dataset.pairRow), { slots, disabled: e.dataset.pairOff === '1' });
        if (!shown.has(e)) shown.set(e, html);
        else if (shown.get(e) !== html) {
          const t = document.createElement('template');
          t.innerHTML = html;
          const next = t.content.firstElementChild;
          if (!next) return;
          e.replaceWith(next);
          shown.set(next, html);
        }
      });
    }, 1000);
  }
  /** the slots of a heat race (the rows are participants, not cars): one line with a control per car */
  function stripHtml(settings: SF.Settings | null | undefined, count: number, disabled = false) {
    if (!deviceIdOf(settings) || count < 1) return '';
    const slots = Array.from({ length: count }, (_, s) => s);
    return `<div class="hs-pairs" role="group" aria-label="Controllers of the cars">${slots
      .map(s => `<span class="hs-pairslot"><b>${esc(carName(s))}</b>${rowControl(settings, s, { slots, disabled })}</span>`)
      .join('')}</div>`;
  }
  /** what is wrong with the pairing of these slots, in words (for under the rows). own: the numbers the cars race on when a driver has one of
   * their own (slot → number, 0 none) */
  function warnings(settings: SF.Settings | null | undefined, slots: number[], own: Map<number, number> | null = null) {
    const id = deviceIdOf(settings),
      spec = specOf(id);
    if (!spec) return [];
    const seen = seenOf(id),
      rows = own
        ? [...own].map(([slot, a]) => ({ slot, address: a || null, dup: [] as number[], unseen: !!a && !!seen && !seen.includes(a) }))
        : rowsOf(settings, id, slots, seen, spec),
      out: string[] = [];
    const said = new Set<number>();
    rows.forEach(r => {
      if (r.address !== null && r.dup.length && !said.has(r.address)) {
        said.add(r.address);
        out.push(
          `${label(spec, r.address)} is set for ${[r.slot, ...r.dup]
            .sort((a, b) => a - b)
            .map(carName)
            .join(' and ')}: only the first of them gets its laps.`
        );
      }
    });
    const none = rows.filter(r => r.address === null).map(r => carName(r.slot));
    if (none.length)
      out.push(
        `${none.join(', ')} ${none.length === 1 ? 'has' : 'have'} no ${spec.press ? 'controller' : 'car address'}: no laps are counted for ${none.length === 1 ? 'it' : 'them'}.`
      );
    const unseen = rows.filter(r => r.unseen && !r.dup.length).map(r => label(spec, r.address));
    if (unseen.length)
      out.push(
        `Not seen on the track: ${unseen.join(', ')}. ${spec.press ? 'Switch the controller on.' : 'Drive the car over the line to check its address.'}`
      );
    return out;
  }
  async function save(pairings: SF.ControllerPairings) {
    if (typeof api === 'undefined' || !api.setSettings) return;
    const s = await api.setSettings({ controllerPairings: pairings });
    if (s && typeof state !== 'undefined') state.settings = s;
  }
  /** a change on Home: a slot's address chosen in its list. true when it was one */
  async function onChange(target: Element | null, redraw: () => void) {
    const el = target as HTMLSelectElement | null;
    if (!el || !el.dataset || el.dataset.pairAddr === undefined) return false;
    const id = deviceIdOf(settingsNow());
    if (!id) return true;
    const slot = Number(el.dataset.pairAddr),
      v = el.value === '' ? null : Number(el.value);
    stop();
    await save(withPair(settingsNow(), id, slot, v));
    message = '';
    redraw();
    return true;
  }
  /** a click on Home: Pair (listen for a press), a virtual controller's button. true when it was one */
  async function onClick(target: Element | null, redraw: () => void) {
    const b = target && (target.closest ? (target.closest('[data-pair-press],[data-pair-sim]') as HTMLElement | null) : null);
    if (!b) return false;
    const id = deviceIdOf(settingsNow()),
      d = deviceOf(id);
    if (!id || !d) return true;
    if (b.dataset.pairSim !== undefined) {
      if (d.simPress) d.simPress(Number(b.dataset.pairSim));
      return true;
    }
    const slot = Number(b.dataset.pairPress);
    if (listening && listening.slot === slot) {
      stop();
      message = '';
      redraw();
      return true;
    }
    const slots = [...document.querySelectorAll('[data-pair-row]')].map(e => Number((e as HTMLElement).dataset.pairRow));
    if (!d.connected()) {
      message = `Connect the ${d.name} first (App Settings, Timing Hardware), or choose the controller from the list.`;
      messageAt = Date.now();
      redraw();
      return true;
    }
    message = `Press a button on the controller for ${carName(slot)} (or switch it on).`;
    messageAt = Date.now();
    listen(id, slot, async (address: number | null) => {
      messageAt = Date.now();
      if (address === null) message = `No controller answered for ${carName(slot)}. Press Pair and try again.`;
      else {
        const c = claim(settingsNow(), id, slot, address, slots);
        message = c.text;
        if (c.ok && c.pairings) await save(c.pairings);
      }
      redraw();
    });
    redraw();
    return true;
  }
  const messageNow = () => {
    if (message && !listening && Date.now() - messageAt > 60000) message = '';
    return message;
  };

  const api_ = {
    LISTEN_MS,
    deviceIdOf,
    specOf,
    label,
    mapOf,
    addressFor,
    rowsOf,
    withAddresses,
    withPair,
    claim,
    seenOf,
    setNames,
    slotText,
    pairedText,
    status,
    listen,
    stop,
    listeningFor,
    rowControl,
    stripHtml,
    warnings,
    onChange,
    onClick,
    message: messageNow
  };
  root.Pairing = api_;
  if (typeof module !== 'undefined') module.exports = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Pairing: typeof PairingLib;
