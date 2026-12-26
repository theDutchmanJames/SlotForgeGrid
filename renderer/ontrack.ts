// SlotForge Grid: Home's "On the track" for both digital devices. On a digital track anyone can hop in at any moment: Grid shows what the device
// sees, and the person names who drives and which car. No list of drivers is typed first, and no pairing: Car N is address or controller N.
// - Carrera (docs/previews/carrera-connect-and-join.html 2A): a card per driver address (1-6) that has crossed the line since the Control Unit
//   was connected: live (seen when, laps), with a driver and a car picker. A car first seen in the last minute without a driver is marked New.
//   The other addresses are slim chips (a click prepares a card); the ghost car 7 and the pace car 8 are chips. Memory: the setting cuAddresses
// - oXigen (docs/previews/oxigen-on-the-track.html 1A, 2A): a card per controller the dongle reports, the moment it is switched on (the dongle
//   reports every powered controller about three times a second): its state (on the track, in the pit lane, switched on but not on the track
//   yet), its lap total, a low battery, and a driver, a car and a driver level picker. A controller without a driver is New. A controller that
//   was switched off keeps a greyed "last seen" card for ten minutes. From 9 controllers the same list is a compact table, a row each. A press of
//   a controller's button lights its card or row for a few seconds, so a driver finds theirs. The ghost car's controller is a chip, never a
//   card. A remembered controller that is off is a chip (a click prepares its card), and any other number can be prepared from a list.
//   Memory: the setting oxControllers (driver, car and level per controller ID)
// - Scalextric Pro (ARC Pro, docs/previews/arc-pro-in-grid.html 2): as oXigen, a card per car ID (1-6) whose controller is switched on (the
//   powerbase reports every controller three times a second), with a driver, a car and a driver level picker; the word is "Car ID". Memory:
//   the setting arcCars
// - a car without a driver races as "Address N" / "Controller N"; a card prepared for an address or controller that is not seen yet waits
//   greyed until it shows, and is in the race too; Leave out takes a seen car off Home until it crosses the line again (oXigen: until it is
//   heard again after that)
// - Start race uses every card that is on and every prepared one (raceRows: lane = number - 1, the number on the entry as its address, the
//   level for this race); during the race a car that joins is added (race.ts joinCar)
// - a driver with a fixed controller in the database (fixedids.ts, docs/previews/fixed-controller-id.html) is on it without being chosen, behind a closed
//   lock. An open lock lends the controller to someone else: kept in memory only (lent), never in the setting or the database
// on() says when Home uses it: the timing hardware is the Carrera Control Unit or the oXigen dongle and the race setup is one of single cars
// (a race, a timed race, a practice or a qualifying: not heats, a Qualy Shootout, Time Tokens, Solo, an Endurance Race or a Multi-Class race).
// Every other Home is unchanged. Pure apart from the Home controls at the end (they use the app's api, state and Devices); tested in Node.
const OnTrackLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const DRIVERS = 6,
    NEW_MS = 60000,
    IDLE_MS = 10 * 60000, // (oXigen: how long a controller that was switched off keeps its greyed card)
    FLASH_MS = 4000, // (oXigen: how long a button press lights a card)
    TABLE_FROM = 9; // (oXigen: from this many controllers, a table)
  const esc = (s: unknown) =>
    String(s === null || s === undefined ? '' : s).replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  type Dev = 'carrera' | 'oxigen' | 'arcpro';
  type Profile = {
    word: string;
    /** the setting with who drove each number last time, and the highest number */
    setting: 'cuAddresses' | 'oxControllers' | 'arcCars';
    max: number;
    /** the controllers report their battery and their buttons; many of them: a table */
    many: boolean;
    /** a car whose controller is on: its words on the card, and its tag */
    here: string;
    tag: string;
    /** what to do: connected, not connected; no car yet; Start without a car */
    head: [string, string];
    empty: string;
    none: string;
  };
  /** what differs between the devices: their words */
  const PROFILE: Record<Dev, Profile> = {
    carrera: {
      word: 'Address',
      setting: 'cuAddresses',
      max: DRIVERS,
      many: false,
      here: 'on the track',
      tag: 'On track',
      head: ['Drive a car over the line to add it', 'Connect the Control Unit to see the cars (App Settings › Timing Hardware)'],
      empty: 'No car has crossed the line yet. Drive each car over the line: it shows here with its address.',
      none: 'No car on the track yet: drive a car over the line, or prepare a card for an address.'
    },
    oxigen: {
      word: 'Controller',
      setting: 'oxControllers',
      max: 39,
      many: true,
      here: 'on the track',
      tag: 'On track',
      head: [
        'Switch a controller on to add it · press a button on it to find its card',
        'Connect the oXigen dongle to see the controllers (App Settings › Timing Hardware)'
      ],
      empty: 'No controller is switched on yet. Switch each controller on: it shows here with its number.',
      none: 'No controller is switched on yet: switch one on, or prepare a card for a controller.'
    },
    arcpro: {
      word: 'Car ID',
      setting: 'arcCars',
      max: DRIVERS,
      many: false,
      here: 'controller on',
      tag: 'Controller on',
      head: ['Switch a controller on to add its car', 'Connect the powerbase to see the controllers (App Settings › Timing Hardware)'],
      empty: 'No controller is switched on yet. Switch each controller on: its car shows here with its car ID.',
      none: 'No controller is switched on yet: switch one on, or prepare a card for a car ID.'
    }
  };
  /** a device whose controllers report themselves when switched on (oXigen, ARC Pro): a card per controller that is on */
  const live = (dev: Dev) => (root.DeviceFacts || require!('./devicefacts.js')).of(dev).controllersOn as boolean;
  type Memory = Record<string, { driverId?: string; carId?: string; level?: string; prepared?: boolean }>;
  type Seen = {
    address: number;
    online: boolean;
    lastSeenAt: number | null;
    firstSeenAt?: number | null;
    laps?: number | null;
    inPit?: boolean;
    onTrack?: boolean;
    batteryLow?: boolean;
    fwController?: string;
    fwCar?: string;
  };
  type Card = {
    address: number;
    /** on: seen (Carrera: on the track; oXigen: switched on); idle (oXigen): switched off a while ago; waiting: prepared, not seen yet;
     * off: none of these (a chip, or nothing) */
    state: 'on' | 'idle' | 'waiting' | 'off';
    isNew: boolean;
    seenAt: number | null;
    laps: number;
    inPit: boolean;
    /** (oXigen) the car is in the slot; null: not known */
    onTrack: boolean | null;
    batteryLow: boolean;
    /** (oXigen) the firmware of the controller and the car, '' when not known: Home's race check compares them */
    fw: string;
    driverId: string;
    carId: string;
    /** (oXigen) the driver level for this controller ('': the driver's own) */
    level: string;
  };
  const devOf = (settings: SF.Settings | null | undefined): Dev | '' => {
    const id = root.Hardware ? root.Hardware.timingChosen(settings) : '';
    return Object.prototype.hasOwnProperty.call(PROFILE, id) ? (id as Dev) : '';
  };
  /** Home shows the cars on the track: a digital device, and a race setup of single cars */
  function on(
    settings: SF.Settings | null | undefined,
    setup: { sessionType?: string; multiClass?: unknown; solo?: unknown } | null | undefined
  ) {
    return (
      !!devOf(settings) &&
      !!setup &&
      ['race', 'practice', 'qualifying'].includes(String(setup.sessionType)) &&
      !setup.multiClass &&
      !setup.solo
    );
  }
  /** "Address" (Carrera), "Controller" (oXigen) or "Car ID" (ARC Pro): the word before a car's number */
  const word = (dev: string) => (PROFILE[dev as Dev] || PROFILE.carrera).word;
  const memoryOf = (settings: SF.Settings | null | undefined, dev: Dev = 'carrera'): Memory => {
    const m = settings && (settings as Record<string, unknown>)[PROFILE[dev].setting];
    return m && typeof m === 'object' && !Array.isArray(m) ? (m as Memory) : {};
  };
  // the numbers taken off Home (Leave out): number → when; the card comes back when the car is seen after that
  const leftOf = { carrera: new Map<number, number>(), oxigen: new Map<number, number>(), arcpro: new Map<number, number>() };
  const left = leftOf.carrera;
  const card = (a: number, s: Seen | null, m: Memory[string], now: number, out: Map<number, number>, dev: Dev, recent: boolean): Card => {
    // Leave out: Carrera until the car crosses the line again (out: when); oXigen, whose controllers report all the time, until it drives a
    // lap or is switched on again (out: its lap total then; cardsNow forgets it once it is off)
    const gone =
        !!s &&
        out.has(a) &&
        (live(dev) ? Math.max(0, Number(s.laps) || 0) === out.get(a) : (s.lastSeenAt as number) <= (out.get(a) as number)),
      driverId = String(m.driverId || ''),
      carId = String(m.carId || ''),
      isOn = !!s && s.online && !gone,
      idle = !isOn && !!s && !gone && recent,
      first = s && Number.isFinite(Number(s.firstSeenAt)) ? Number(s.firstSeenAt) : s ? Number(s.lastSeenAt) : NaN;
    return {
      address: a,
      state: isOn ? 'on' : m.prepared && (driverId || carId) ? 'waiting' : idle ? 'idle' : 'off',
      // (oXigen: a controller without a driver is new, however long it has been on)
      isNew: isOn && !driverId && (live(dev) || now - first < NEW_MS),
      seenAt: s ? s.lastSeenAt : null,
      laps: s ? Math.max(0, Number(s.laps) || 0) : 0,
      inPit: !!(s && s.inPit),
      onTrack: s && typeof s.onTrack === 'boolean' ? s.onTrack : null,
      batteryLow: !!(s && s.batteryLow),
      fw: s ? [s.fwController, s.fwCar].filter(Boolean).join('/') : '',
      driverId,
      carId,
      level: live(dev) ? String(m.level || '') : ''
    };
  };
  /** the cards: Carrera the six driver addresses (seen, prepared, or a chip); oXigen every controller that is on, was on in the last ten
   * minutes, is prepared or remembered (ghost: the ghost car's controller, never a card) */
  function cards(
    seen: Seen[] | null,
    memory: Memory,
    now: number,
    out: Map<number, number> | null = null,
    dev: Dev = 'carrera',
    ghost = 0
  ): Card[] {
    const o = out || leftOf[dev],
      list = (seen || []).filter(x => x && Number.isInteger(x.address) && x.lastSeenAt !== null);
    if (dev === 'carrera')
      return Array.from({ length: DRIVERS }, (_, k) => {
        const a = k + 1,
          s = list.find(x => x.address === a && x.online) || null;
        return card(a, s, memory[String(a)] || {}, now, o, dev, false);
      });
    const ids = new Set<number>();
    list.forEach(x => ids.add(x.address));
    Object.keys(memory).forEach(k => ids.add(Number(k)));
    return [...ids]
      .filter(a => Number.isInteger(a) && a >= 1 && a <= PROFILE[dev].max && a !== ghost)
      .sort((x, y) => x - y)
      .map(a => {
        const s = list.find(x => x.address === a) || null;
        return card(a, s, memory[String(a)] || {}, now, o, dev, !!s && now - Number(s.lastSeenAt) < IDLE_MS);
      });
  }
  /** the entries Start race uses: every card that is on and every prepared one, Car N on number N (with the level picked for it) */
  const raceRows = (list: Card[]) =>
    list
      .filter(c => c.state === 'on' || c.state === 'waiting')
      .map(c => ({
        lane: c.address - 1,
        address: c.address,
        driverId: c.driverId,
        carId: c.carId,
        ...(c.level ? { level: c.level } : {})
      }));
  /** the memory with a number's driver, car or level (prepared: picked while the car is not on the track) */
  function withPick(memory: Memory, address: number, key: 'driverId' | 'carId' | 'level', value: string, prepared?: boolean): Memory {
    const was = memory[String(address)] || {},
      next = { ...was, [key]: value } as Memory[string];
    if (prepared !== undefined) next.prepared = prepared;
    if (!next.driverId) delete next.driverId;
    if (!next.carId) delete next.carId;
    if (!next.level) delete next.level;
    if (!next.driverId && !next.carId) delete next.prepared;
    const all = { ...memory };
    if (Object.keys(next).length) all[String(address)] = next;
    else delete all[String(address)];
    return all;
  }
  /** the most cars this device races at once (oXigen: 20, of its 39 controller numbers) */
  const most = (dev: Dev) =>
    Math.min(PROFILE[dev].max, Number((root.DeviceFacts || require!('./devicefacts.js')).of(dev).cars) || PROFILE[dev].max);
  /** "Choose drivers…": the memory with exactly these drivers on the numbers. A driver who is on a card stays there; the others go to the
   * controllers that are on and have no driver, then to the lowest free numbers, whose cards wait. A waiting card without one of them goes */
  function withDrivers(
    memory: Memory,
    list: Card[],
    ids: string[],
    dev: Dev,
    ghost = 0,
    /** the fixed number of a driver (0: none), the numbers that belong to someone, and (filled here) the drivers whose number is taken */
    fixed: { own: (id: string) => number; owned: Set<number>; clash: string[] } = { own: () => 0, owned: new Set(), clash: [] }
  ): Memory {
    const all: Memory = {},
      want = new Set(ids),
      placed = new Set<string>(),
      used = new Set<number>(ghost ? [ghost] : []);
    Object.keys(memory).forEach(k => {
      const { prepared: _p, ...rest } = memory[k]!;
      if (rest.driverId && want.has(rest.driverId)) delete rest.driverId; // (given again below, on one number)
      all[k] = rest;
    });
    const give = (a: number, driverId: string, prepared: boolean) => {
      all[String(a)] = { ...all[String(a)], driverId, ...(prepared ? { prepared } : {}) };
      placed.add(driverId);
      used.add(a);
    };
    const racing = list.filter(c => c.state === 'on' || c.state === 'waiting');
    racing.forEach(c => {
      if (c.driverId && want.has(c.driverId) && !placed.has(c.driverId)) give(c.address, c.driverId, c.state === 'waiting');
      else if (c.state === 'on') delete (all[String(c.address)] || {}).driverId;
    });
    ids.forEach(id => {
      const n = placed.has(id) ? 0 : fixed.own(id);
      if (!n || n === ghost) return;
      if (!used.has(n)) return give(n, id, !racing.some(c => c.address === n && c.state === 'on'));
      fixed.clash.push(id);
      placed.add(id);
    });
    const rest = ids.filter(id => !placed.has(id)),
      on = racing.filter(c => c.state === 'on' && !used.has(c.address) && !fixed.owned.has(c.address)).map(c => c.address);
    on.forEach(a => {
      const id = rest.shift();
      if (id) give(a, id, false);
      used.add(a);
    });
    // (a number that belongs to someone who is not racing only when there is no other)
    for (const owned of [false, true])
      for (let a = 1; a <= PROFILE[dev].max && rest.length; a++)
        if (!used.has(a) && fixed.owned.has(a) === owned) give(a, rest.shift()!, !racing.some(c => c.address === a && c.state === 'on'));
    Object.keys(all).forEach(k => {
      if (!all[k]!.driverId && !all[k]!.carId && !all[k]!.level) delete all[k];
    });
    return all;
  }
  /** a race started with these entries: who drove each number is kept, and the prepared cards are done */
  function afterStart(memory: Memory, rows: { address?: number; driverId?: string; carId?: string; level?: string }[]): Memory {
    const all: Memory = {};
    Object.keys(memory).forEach(k => {
      const { prepared: _p, ...rest } = memory[k]!; // (a prepared card waited for this race only)
      if (rest.driverId || rest.carId || rest.level) all[k] = rest;
    });
    rows.forEach(r => {
      if (!Number.isInteger(r.address) || !(r.driverId || r.carId || r.level)) return;
      all[String(r.address)] = {
        ...(r.driverId ? { driverId: r.driverId } : {}),
        ...(r.carId ? { carId: r.carId } : {}),
        ...(r.level ? { level: r.level } : {})
      };
    });
    return all;
  }
  const ago = (seenAt: number | null, now: number) => {
    if (seenAt === null) return 'not seen';
    const s = Math.max(0, Math.round((now - seenAt) / 1000));
    return s < 2 ? 'just now' : s < 90 ? `seen ${s} s ago` : `seen ${Math.round(s / 60)} min ago`;
  };
  const lapsText = (n: number) => `${n} lap${n === 1 ? '' : 's'}`;
  /** (oXigen, ARC Pro) what the controller says now */
  const liveText = (c: Card, now: number, flash = false, dev: Dev = 'oxigen') => {
    if (c.state === 'waiting') return 'waits for the controller';
    if (c.state === 'idle') return 'last ' + ago(c.seenAt, now);
    const where = c.inPit ? 'in the pit lane' : c.onTrack === false ? 'switched on · not on the track yet' : PROFILE[dev].here;
    return (flash ? 'button pressed · ' : '') + where + (c.laps ? ' · ' + lapsText(c.laps) : '');
  };
  const seenText = (c: Card, now: number, dev: Dev = 'carrera', flash = false) =>
    live(dev) ? liveText(c, now, flash, dev) : c.state === 'on' ? `${ago(c.seenAt, now)} · ${lapsText(c.laps)}` : 'waits for the car';

  type HomeInput = {
    cards: Card[];
    drivers: { id: string; name: string; level?: string }[];
    cars: { id: string; name: string }[];
    colour: (slot: number) => string;
    roundel: (slot: number, colour: string) => string;
    now: number;
    connected: boolean;
    device: string;
    ghost?: string;
    pace?: string;
    disabled?: boolean;
    /** (oXigen) the dongle; (ARC Pro) the powerbase; else Carrera */
    dev?: Dev;
    /** (oXigen) the driver levels (Kid, Rookie, Club, Pro) */
    levels?: { key: string; name: string }[];
    /** (oXigen) the ghost car's controller (0: none) */
    ghostId?: number;
    /** (oXigen) the controllers whose button was just pressed */
    flash?: Set<number>;
    /** the lock of a card: closed (its driver is the one of the database), and what it says */
    lock?: (c: Card) => { on: boolean; why: string };
    /** two drivers with one number (fixedids.ts clashHtml) */
    clash?: string;
    /** who has a number in the database ('' nobody) */
    ownerOf?: (address: number) => string;
  };
  /** the "On the track" part of Start a race */
  function homeHtml(o: HomeInput) {
    const dev: Dev = o.dev || 'carrera',
      P = PROFILE[dev],
      W = P.word,
      dis = o.disabled ? ' disabled' : '',
      shown = o.cards.filter(c => c.state !== 'off'),
      racing = o.cards.filter(c => c.state === 'on').length,
      flash = o.flash || new Set<number>();
    const used = (key: 'driverId' | 'carId', a: number) =>
      new Map(
        shown.filter(c => c.address !== a && c[key] && c.state !== 'idle').map(c => [c[key], W + ' ' + c.address] as [string, string])
      );
    const opts = (list: { id: string; name: string }[], cur: string, blank: string, taken: Map<string, string>) =>
      `<option value="">${esc(blank)}</option>${list
        .map(
          x =>
            `<option value="${esc(x.id)}"${x.id === cur ? ' selected' : ''}${taken.has(x.id) ? ' disabled' : ''}>${esc(x.name)}${taken.has(x.id) ? ' · ' + esc(taken.get(x.id)) : ''}</option>`
        )
        .join('')}`;
    const pick = (c: Card, key: 'driverId' | 'carId', table = false): string => {
      const lock = key === 'driverId' && o.lock ? o.lock(c) : null;
      if (!lock) return pickList(c, key, table);
      const name = (o.drivers.find(d => d.id === c.driverId) || { name: '' }).name;
      return `<span class="fx-row"${table && lock.why ? ` title="${esc(lock.why)}"` : ''}>${lock.on ? `<span class="fx-name" data-fx-name="${c.address}">${esc(name)}</span>` : pickList(c, key, table)}${FI().lockHtml(
        { on: lock.on, attr: `data-fx-card="${c.address}"`, about: `the driver of ${W.toLowerCase()} ${c.address}`, disabled: o.disabled }
      )}</span>`;
    };
    const pickList = (c: Card, key: 'driverId' | 'carId', table = false) => {
      const isDriver = key === 'driverId',
        blank = c.state === 'on' && !c[key] ? (isDriver ? 'Who drives?' : 'Which car?') : isDriver ? '(no driver)' : '(no car)',
        sel = `<select data-cu-addr="${c.address}" data-cu-k="${key}" aria-label="${isDriver ? 'Driver' : 'Car'} of ${W.toLowerCase()} ${c.address}"${dis}>${opts(isDriver ? o.drivers : o.cars, c[key], blank, used(key, c.address))}</select>`;
      return table ? sel : `<label class="hs-sel hs-noico">${sel}</label>`;
    };
    // (oXigen) the driver level: Kid, Rookie, Club, Pro; none chosen: the driver's own
    const levelPick = (c: Card, table = false) => {
      const own = (o.levels || []).find(l => l.key === (o.drivers.find(d => d.id === c.driverId) || {}).level),
        sel = `<select data-cu-addr="${c.address}" data-cu-k="level" aria-label="Driver level of ${W.toLowerCase()} ${c.address}" title="The driver level, when the race setup's car control uses levels"${dis}><option value="">${esc(own ? own.name : 'Level')}</option>${(
          o.levels || []
        )
          .map(l => `<option value="${esc(l.key)}"${l.key === c.level ? ' selected' : ''}>${esc(l.name)}</option>`)
          .join('')}</select>`;
      return table ? sel : `<label class="hs-sel hs-noico">${sel}</label>`;
    };
    const battery = (c: Card) =>
      c.state === 'on' || c.state === 'idle'
        ? `<span class="ot-bat${c.batteryLow ? ' low' : ''}" title="${c.batteryLow ? 'The controller battery is low' : 'Battery'}"><i aria-hidden="true"></i>${c.batteryLow ? 'low' : ''}</span>`
        : '';
    const tagOf = (c: Card) =>
      c.state === 'waiting'
        ? '<span class="cu-tag wait">Waits</span>'
        : c.state === 'idle'
          ? '<span class="cu-tag">Off</span>'
          : c.isNew
            ? '<span class="cu-tag new">New</span>'
            : c.inPit
              ? '<span class="cu-tag">In the pit lane</span>'
              : P.many && c.onTrack === false
                ? '<span class="cu-tag">Switched on</span>'
                : `<span class="cu-tag on">${P.tag}</span>`;
    const outBtn = (c: Card) =>
      c.state === 'on' || c.state === 'idle'
        ? `<button type="button" class="btn sm ghost" data-cu-out="${c.address}"${dis} title="Not in this race: back when it ${live(dev) ? 'is switched on or drives' : 'crosses the line'} again">Leave out</button>`
        : `<button type="button" class="btn sm ghost" data-cu-unprep="${c.address}"${dis} title="Take this card off">Remove</button>`;
    const cardHtml = (c: Card) => {
      const col = o.colour(c.address - 1),
        lit = flash.has(c.address);
      return `<div class="cu-card ${c.state}${c.isNew ? ' new' : ''}${lit ? ' flash' : ''}" data-cu-card="${c.address}" style="--c:${esc(col)}">
        <div class="cu-card-head">${o.roundel(c.address - 1, col)}<span class="cu-card-t"><b>${W} ${c.address}</b><small data-cu-seen="${c.address}">${esc(seenText(c, o.now, dev, lit))}</small></span>${P.many ? battery(c) : ''}${tagOf(c)}</div>
        <div class="cu-card-picks${live(dev) ? ' three' : ''}">${pick(c, 'driverId')}
        ${pick(c, 'carId')}${live(dev) ? levelPick(c) : ''}</div>
        <div class="cu-card-foot"><small class="muted fx-why">${esc((o.lock && o.lock(c).why) || (c.driverId ? '' : `Races as ${W} ${c.address}`))}</small>${outBtn(c)}</div></div>`;
    };
    // (oXigen, 9 controllers or more) one row each: roundel, controller, driver, car, level, state
    const rowHtml = (c: Card) => {
      const col = o.colour(c.address - 1),
        lit = flash.has(c.address);
      return `<tr class="${c.state}${c.isNew ? ' new' : ''}${lit ? ' flash' : ''}" data-cu-row="${c.address}"><td>${o.roundel(c.address - 1, col)}</td><td class="num">${c.address}</td><td>${pick(c, 'driverId', true)}</td><td>${pick(c, 'carId', true)}</td><td>${levelPick(c, true)}</td><td class="ot-st">${battery(c)} <small data-cu-seen="${c.address}">${esc(c.isNew ? 'new · ' + seenText(c, o.now, dev, lit) : seenText(c, o.now, dev, lit))}</small></td><td>${outBtn(c)}</td></tr>`;
    };
    const chips = !live(dev)
      ? o.cards
          .filter(c => c.state === 'off')
          .map(
            c =>
              `<button type="button" class="cu-chip" data-cu-prep="${c.address}"${dis} title="Prepare a card for this address: it waits until that car shows">Address ${c.address} · not seen</button>`
          )
          .concat([
            `<span class="cu-chip special">Ghost car 7 · ${esc(o.ghost || 'off')}</span>`,
            `<span class="cu-chip special">Pace car 8 · ${esc(o.pace || 'in the pit lane')}</span>`
          ])
          .join('')
      : (() => {
          const name = (id: string) => (o.drivers.find(d => d.id === id) || { name: '' }).name;
          const remembered = o.cards
            .filter(c => c.state === 'off' && (c.driverId || c.carId))
            .map(
              c =>
                `<button type="button" class="cu-chip" data-cu-prep="${c.address}"${dis} title="Prepare a card for this ${W.toLowerCase()}: it waits until its controller is switched on">${W} ${c.address}${c.driverId && name(c.driverId) ? ' · ' + esc(name(c.driverId)) : ''}</button>`
            );
          const taken = new Set(shown.map(c => c.address).concat(o.ghostId ? [o.ghostId] : [])),
            free = Array.from({ length: PROFILE[dev].max }, (_, k) => k + 1).filter(a => !taken.has(a));
          const full = shown.filter(c => c.state !== 'idle').length >= most(dev);
          const prep = full
            ? `<span class="cu-chip special">${most(dev)} cars is the most at once</span>`
            : free.length
              ? `<label class="cu-prepsel"><select data-cu-prepsel aria-label="Prepare a card for a ${W.toLowerCase()}"${dis}><option value="">Prepare a card…</option>${free.map(a => `<option value="${a}">${W} ${a}${o.ownerOf && o.ownerOf(a) ? ' · ' + esc(o.ownerOf(a)) : ''}</option>`).join('')}</select></label>`
              : '';
          const ghost = o.ghostId
            ? [`<span class="cu-chip special">Ghost car · ${W.toLowerCase()} ${o.ghostId} · ${esc(o.ghost || 'off')}</span>`]
            : [];
          return ghost.concat(remembered, prep ? [prep] : []).join('');
        })();
    const head = `<div class="hs-sub cu-ot-head"><span class="hs-label">On the track</span><span class="cu-ot-dev${o.connected ? ' on' : ''}"><i aria-hidden="true"></i>${esc(o.device)}</span><span class="muted">${
      P.head[o.connected ? 0 : 1]
    }</span><button type="button" class="btn sm hs-choose" id="cu-choose"${dis}>Choose drivers…</button></div>`;
    const table = P.many && shown.length >= TABLE_FROM;
    const body = !shown.length
      ? `<p class="cu-empty muted">${o.connected ? P.empty : live(dev) ? 'No controller seen yet.' : 'No car seen yet.'}</p>`
      : table
        ? `<div class="ot-wrap"><table class="ot-table" role="group" aria-label="The controllers that are switched on"><thead><tr><th></th><th>Controller</th><th>Driver</th><th>Car</th><th>Level</th><th>State</th><th></th></tr></thead><tbody>${shown.map(rowHtml).join('')}</tbody></table></div>`
        : `<div class="cu-cards" role="group" aria-label="${live(dev) ? 'The controllers that are switched on' : 'The cars on the track'}">${shown.map(cardHtml).join('')}</div>`;
    const waiting = shown.filter(c => c.state === 'waiting').length;
    const foot = live(dev)
      ? `<p class="cu-ot-foot muted"><b>${racing} controller${racing === 1 ? '' : 's'} on</b>${waiting ? ` · ${waiting} waiting` : ''} · anyone can join during the session</p>`
      : `<p class="cu-ot-foot muted"><b>${racing} car${racing === 1 ? '' : 's'} on the track</b>${waiting ? ` · ${waiting} waiting` : ''} · anyone can join during the session</p>`;
    return `<section class="cu-ontrack${live(dev) ? ' ox' : ''}" id="cu-ontrack" data-cu-dev="${dev}">${head}${o.clash || ''}${body}<div class="cu-chips">${chips}</div>${foot}</section>`;
  }

  // ---- the fixed controllers (fixedids.ts) ----
  const FI = () => (root.FixedIds || require!('./fixedids.js')) as typeof FixedIds;
  type Entry = Memory[string];
  let people: SF.Driver[] = [];
  /** (Home) the drivers of the database, with their fixed numbers */
  const driversFor = (list: SF.Driver[]) => {
    people = (list || []).filter(d => !d.retired && d.driverType !== 'virtual');
  };
  // the numbers whose lock is open for someone else: number → who drives it for now
  const lentOf: Record<Dev, Map<number, Entry>> = { carrera: new Map(), oxigen: new Map(), arcpro: new Map() };
  // the drivers chosen for this race whose number another chosen driver has, until one of them takes another number
  const clashOf: Record<Dev, string[]> = { carrera: [], oxigen: [], arcpro: [] };
  let saidAt = 0,
    said = ''; // (why a lock could not be closed, on its card)
  const personOf = (id: string | undefined) => people.find(d => d.id === id) || null,
    nameOf = (d: SF.Driver | null | undefined) => (d && d.name) || '(unnamed)',
    idOf = (id: string | undefined, dev: Dev) => FI().of(personOf(id), dev),
    ownersOf = (a: number, dev: Dev) => FI().owners(people, dev, a);
  /** the memory as it counts now: the driver of the database on their number, or who has it for now (seen: the numbers the device reports) */
  function resolved(memory: Memory, seen: Seen[] | null, dev: Dev): Memory {
    if (!people.length) return memory;
    const all: Memory = { ...memory };
    new Set([...Object.keys(memory).map(Number), ...(seen || []).map(x => x.address), ...lentOf[dev].keys()]).forEach(a => {
      const m = memory[String(a)] || {},
        lent = lentOf[dev].get(a),
        own = ownersOf(a, dev);
      let next: Entry = m;
      if (lent) next = { ...lent, ...(m.prepared ? { prepared: true } : {}) };
      else if (own.length) {
        const d = own.find(x => x.id === m.driverId) || (own.length === 1 ? own[0] : null);
        // (the car and the level belong to who drove it last)
        if (!d || d.id !== m.driverId) next = { ...(d ? { driverId: d.id } : {}), ...(m.prepared ? { prepared: true } : {}) };
      } else if (idOf(m.driverId, dev)) next = m.prepared ? { prepared: true } : {}; // (that driver has another number)
      if (Object.keys(next).length) all[String(a)] = next;
      else delete all[String(a)];
    });
    return all;
  }
  /** what is kept of a memory as it counts now: a number that belongs to someone else is lent, in memory only */
  function kept(memory: Memory, next: Memory, dev: Dev): Memory {
    if (!people.length) return next;
    const all: Memory = {};
    new Set([...Object.keys(memory), ...Object.keys(next)]).forEach(k => {
      const a = Number(k),
        n = next[k],
        own = ownersOf(a, dev),
        { prepared: _p, ...was } = memory[k] || {},
        lent = lentOf[dev];
      const others = !!n && !!n.driverId && (own.length ? !own.some(d => d.id === n.driverId) : !!idOf(n.driverId, dev));
      let keep: Entry | undefined = n;
      if (n && (others || (own.length && lent.has(a)))) {
        const { prepared: _q, ...entry } = n;
        lent.set(a, entry);
        keep = { ...was, ...(n.prepared ? { prepared: true } : {}) };
      } else if (!own.length) lent.delete(a);
      if (keep && Object.keys(keep).length) all[k] = keep;
    });
    return all;
  }
  /** the lock of a card, and the line under it */
  function lockOf(c: Card, dev: Dev = devNow()) {
    const own = ownersOf(c.address, dev),
      W = PROFILE[dev].word.toLowerCase(),
      lent = lentOf[dev].has(c.address),
      on = !lent && own.some(d => d.id === c.driverId),
      d = personOf(c.driverId);
    if (said && saidAt === c.address) return { on, why: said };
    if (on) {
      const home = FI().saved(d, dev);
      return { on, why: home !== c.address ? `For now: the database keeps ${W} ${home}` : `${nameOf(d)}'s own ${W}` };
    }
    if (lent && own.length)
      return { on, why: `${own.some(x => x.id === c.driverId) ? 'Open' : 'For now'}: the database keeps ${FI().andList(own.map(nameOf))}` };
    if (own.length) return { on, why: `${FI().andList(own.map(nameOf))} have this ${W}: who drives?` };
    if (d)
      return {
        on,
        why: lent ? `For now: the database keeps ${W} ${FI().saved(d, dev)}` : `Close the lock to keep ${W} ${c.address} for ${nameOf(d)}`
      };
    return { on, why: '' };
  }
  /** a click on a lock. Closing it on a number nobody has saves the number with its driver */
  async function lockClick(a: number, dev: Dev) {
    said = '';
    saidAt = a;
    const c = homeCards(settingsNow()).find(x => x.address === a),
      own = ownersOf(a, dev),
      W = PROFILE[dev].word.toLowerCase();
    if (!c) return;
    if (lockOf(c, dev).on) {
      lentOf[dev].set(a, {
        driverId: c.driverId,
        ...(c.carId ? { carId: c.carId } : {}),
        ...(c.level ? { level: c.level } : {})
      });
      return;
    }
    if (own.length && lentOf[dev].has(a)) {
      lentOf[dev].delete(a);
      return;
    }
    const d = personOf(c.driverId);
    if (!d) said = 'Choose the driver first, then close the lock.';
    else if (FI().saved(d, dev)) said = `${nameOf(d)} has ${W} ${FI().saved(d, dev)}. Change it in the Database (Drivers).`;
    else if (typeof api !== 'undefined' && api.update) {
      const made = (await api.update('drivers', d.id, { [FI().KEY[dev]]: String(a) })) as SF.Driver | null;
      people = people.map(x => (x.id === d.id ? { ...x, ...(made || {}), [FI().KEY[dev]]: String(a) } : x));
    }
  }
  /** the numbers two chosen drivers have: [{ id, people }] */
  function clashList(dev: Dev = devNow()) {
    const cards = homeCards(settingsNow()).filter(c => c.state === 'on' || c.state === 'waiting'),
      by = new Map<number, SF.Driver[]>();
    clashOf[dev] = clashOf[dev].filter(id => idOf(id, dev) && !cards.some(c => c.driverId === id));
    clashOf[dev].forEach(id => {
      const n = idOf(id, dev),
        there = cards.find(c => c.address === n),
        first = there && personOf(there.driverId);
      by.set(n, [...(by.get(n) || (first ? [first] : [])), personOf(id)!]);
    });
    return [...by].map(([id, ds]) => ({ id, people: ds.map(d => ({ id: d.id, name: nameOf(d) })) }));
  }
  const freeNow = (dev: Dev) =>
    FI().free(dev, people, [
      ...homeCards(settingsNow())
        .filter(c => c.state === 'on' || c.state === 'waiting')
        .map(c => c.address),
      ...(live(dev) && ghostId ? [ghostId] : [])
    ]);
  const clashHtml = (disabled = false) => {
    const dev = devNow();
    return FI().clashHtml(clashList(dev), freeNow(dev), PROFILE[dev].word, disabled);
  };
  /** the driver a number has when its controller joins a race ('' not known): who has it for now, else the one of the database */
  function driverAt(address: number, drivers: SF.Driver[], settings: SF.Settings | null | undefined = settingsNow()) {
    const dev = devNow(settings),
      lent = lentOf[dev].get(address);
    if (lent) return lent.driverId || '';
    const own = FI().owners(drivers, dev, address);
    return own.length === 1 ? own[0]!.id : '';
  }

  // ---- Home: the device, the clicks, the changes ----
  const settingsNow = (): SF.Settings => (typeof state !== 'undefined' && state.settings) || {};
  const devNow = (settings: SF.Settings | null | undefined = settingsNow()): Dev => devOf(settings) || 'carrera';
  const device = (dev: Dev) => (root.Devices ? root.Devices.get(dev) : null) as SF.DeviceDef | null;
  const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  /** what the device has seen (null: not connected) */
  function seenNow(dev: Dev = devNow()): Seen[] | null {
    const d = device(dev);
    try {
      return d && d.connected() && d.controllers ? (d.controllers() as Seen[]) : null;
    } catch {
      return null;
    }
  }
  // (oXigen) the ghost car's controller of the race setup Home shows (0: none), set by Home (ghostFor)
  let ghostId = 0;
  const ghostFor = (id: number) => {
    ghostId = Number.isInteger(id) && id > 0 ? id : 0;
  };
  const cardsNow = (settings: SF.Settings | null | undefined = settingsNow()) => {
    const dev = devNow(settings),
      seen = seenNow(dev);
    // (oXigen) a controller left out that is switched off comes back as soon as it is switched on again
    if (live(dev) && seen) for (const a of [...leftOf[dev].keys()]) if (!seen.some(x => x.address === a && x.online)) leftOf[dev].delete(a);
    return cards(seen, resolved(memoryOf(settings, dev), seen, dev), nowMs(), leftOf[dev], dev, live(dev) ? ghostId : 0);
  };
  /** Carrera: the ghost car 7 and the pace car 8, in words; oXigen: the ghost car's controller */
  function specials() {
    const dev = devNow(),
      s = seenNow(dev) || [],
      t = nowMs();
    if (live(dev)) {
      const g = ghostId ? s.find(x => x.address === ghostId) : null;
      return { ghost: g && g.online ? 'on' : 'off', ghostId };
    }
    const g = s.find(x => x.address === 7 && x.online),
      p = s.find(x => x.address === 8 && x.online);
    return {
      ghost: g ? (t - Number(g.lastSeenAt) < 30000 ? 'on the track' : ago(g.lastSeenAt, t)) : 'off',
      pace: p ? (p.inPit ? 'in the pit lane' : t - Number(p.lastSeenAt) < 30000 ? 'on the track' : 'in the pit lane') : 'in the pit lane'
    };
  }
  /** the memory as it counts now, for a change */
  const memNow = (dev: Dev) => resolved(memoryOf(settingsNow(), dev), seenNow(dev), dev);
  async function save(next: Memory, dev: Dev = devNow()) {
    const memory = kept(memoryOf(settingsNow(), dev), next, dev);
    said = '';
    if (typeof api === 'undefined' || !api.setSettings) return;
    const s = await api.setSettings({ [PROFILE[dev].setting]: memory } as Partial<SF.Settings>);
    if (s && typeof state !== 'undefined') state.settings = s;
  }
  /** a driver, car or level picked on a card, or a controller picked to prepare. true when it was one */
  async function onChange(target: Element | null, redraw: () => void) {
    const el = target as HTMLSelectElement | null;
    if (!el || !el.dataset) return false;
    const dev = devNow();
    if (FI().onChange(el)) return true;
    if (el.dataset.cuPrepsel !== undefined) {
      const a = Number(el.value);
      if (!(Number.isInteger(a) && a >= 1)) return true;
      const mem = memNow(dev),
        was = mem[String(a)] || {};
      await save({ ...mem, [String(a)]: { ...was, prepared: true, driverId: was.driverId || '' } }, dev);
      prepOpen.add(a);
      redraw();
      return true;
    }
    if (el.dataset.cuAddr === undefined) return false;
    const a = Number(el.dataset.cuAddr),
      k = el.dataset.cuK === 'carId' ? 'carId' : el.dataset.cuK === 'level' ? 'level' : 'driverId',
      c = homeCards(settingsNow()).find(x => x.address === a);
    // (a card that is not on: the pick prepares it, so it waits for its car; a greyed "last seen" card keeps what it was)
    await save(withPick(memNow(dev), a, k, el.value, c && (c.state === 'waiting' || c.state === 'off') ? true : undefined), dev);
    redraw();
    return true;
  }
  /** Leave out, Remove, a chip that prepares a card. true when it was one */
  async function onClick(target: Element | null, redraw: () => void) {
    const b =
      target && target.closest
        ? (target.closest('[data-cu-out],[data-cu-unprep],[data-cu-prep],[data-fx-card],[data-fx-use]') as HTMLElement | null)
        : null;
    if (!b) return false;
    const dev = devNow();
    if (b.dataset.fxCard !== undefined) {
      const a = Number(b.dataset.fxCard);
      await lockClick(a, dev);
      redraw();
      return true;
    }
    if (b.dataset.fxUse !== undefined) {
      const list = clashList(dev),
        racing = chosenDrivers();
      if (FI().use(list, freeNow(dev), dev, people, PROFILE[dev].word))
        await chooseDrivers([...racing, ...list.flatMap(c => c.people.map(x => x.id)).filter(id => !racing.includes(id))], true);
      redraw();
      return true;
    }
    if (b.dataset.cuOut !== undefined) {
      const a = Number(b.dataset.cuOut),
        s = live(dev) ? (seenNow(dev) || []).find(x => x.address === a) : null;
      leftOf[dev].set(a, live(dev) ? Math.max(0, Number(s && s.laps) || 0) : nowMs());
      redraw();
      return true;
    }
    const a = Number(b.dataset.cuUnprep ?? b.dataset.cuPrep),
      mem = memNow(dev),
      was = mem[String(a)] || {};
    if (b.dataset.cuUnprep !== undefined) {
      prepOpen.delete(a);
      await save({ ...mem, [String(a)]: { ...was, prepared: false } }, dev);
    } else {
      // (a chip: the card waits for its car; the driver who drove it last time is offered)
      await save({ ...mem, [String(a)]: { ...was, prepared: true, driverId: was.driverId || '' } }, dev);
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
      c.state === 'off' && prepOpen.has(c.address) && (memoryOf(settings, devNow(settings))[String(c.address)] || {}).prepared
        ? { ...c, state: 'waiting' as const }
        : c
    );
  /** (Home) the drivers chosen in one go: who is on the cards now, and the cards made from a new choice */
  const chosenDrivers = () =>
    homeCards(settingsNow())
      .filter(c => (c.state === 'on' || c.state === 'waiting') && c.driverId)
      .map(c => c.driverId);
  async function chooseDrivers(ids: string[], numbersTaken = false) {
    const dev = devNow(),
      s = settingsNow();
    // (a number taken for now is over for who does not race)
    if (!numbersTaken) people.forEach(d => ids.includes(d.id) || FI().forget(dev, d.id));
    const list = homeCards(s),
      clash: string[] = [],
      next = withDrivers(memNow(dev), list, ids, dev, live(dev) ? ghostId : 0, {
        own: id => idOf(id, dev),
        owned: new Set(people.map(d => FI().of(d, dev)).filter(Boolean)),
        clash
      });
    clashOf[dev] = clash;
    list.forEach(c => {
      if ((next[String(c.address)] || {}).driverId) {
        leftOf[dev].delete(c.address);
        return;
      }
      lentOf[dev].delete(c.address);
      // (the controller of a driver who does not race is not in the race either)
      if (c.state === 'on' && ownersOf(c.address, dev).length) leftOf[dev].set(c.address, live(dev) ? c.laps : nowMs());
    });
    prepOpen.clear();
    await save(next, dev);
  }
  /** a race starts: who drove each number is kept */
  async function started(rows: { address?: number; driverId?: string; carId?: string; level?: string }[]) {
    prepOpen.clear();
    const dev = devNow();
    await save(afterStart(memNow(dev), rows), dev);
  }
  /** (race.ts) the Race Director named the driver of a car that joined: offered for that number next time (its level stays) */
  async function remember(address: number, driverId: string, carId: string) {
    const dev = devNow(),
      mem = memNow(dev),
      level = (mem[String(address)] || {}).level;
    await save(
      { ...mem, [String(address)]: { ...(driverId ? { driverId } : {}), ...(carId ? { carId } : {}), ...(level ? { level } : {}) } },
      dev
    );
  }
  /** (race.ts) the level remembered for a number ('' none): a controller that joins drives at it */
  const levelOf = (address: number, settings: SF.Settings | null | undefined = settingsNow()) =>
    live(devNow(settings))
      ? String(
          (resolved(memoryOf(settings, devNow(settings)), seenNow(devNow(settings)), devNow(settings))[String(address)] || {}).level || ''
        )
      : '';

  // (oXigen) a button pressed on a controller lights its card or row for a few seconds
  const flashed = new Map<number, number>();
  const flashNow = () => {
    const t = nowMs();
    return new Set([...flashed.entries()].filter(([, until]) => until > t).map(([a]) => a));
  };
  let buttonsOff: (() => void) | null = null;
  function lightUp(box: Element) {
    const lit = flashNow(),
      t = nowMs(),
      list = homeCards(settingsNow());
    box.querySelectorAll('[data-cu-card],[data-cu-row]').forEach(el => {
      const e = el as HTMLElement,
        a = Number(e.dataset.cuCard ?? e.dataset.cuRow);
      e.classList.toggle('flash', lit.has(a));
      const c = list.find(x => x.address === a),
        s = box.querySelector(`[data-cu-seen="${a}"]`);
      if (c && s) {
        const text = (e.dataset.cuRow !== undefined && c.isNew ? 'new · ' : '') + seenText(c, t, devNow(), lit.has(a));
        if (s.textContent !== text) s.textContent = text;
      }
    });
  }
  // the cards follow the track while Home shows them: a car that appears or goes redraws Home (its Start and checks change), the seen times
  // and laps are written in place, once a second. A control that has the focus is left alone
  let fresh: ReturnType<typeof setInterval> | null = null,
    freshKey = '';
  const keyOf = (list: Card[]) =>
    list
      .map(
        c =>
          c.address +
          c.state +
          (people.length ? c.driverId : '') +
          (c.isNew ? 'n' : '') +
          (c.batteryLow ? 'b' : '') +
          (c.inPit ? 'p' : '') +
          c.fw
      )
      .join(',');
  function keepFresh(redraw: () => void) {
    freshKey = keyOf(homeCards(settingsNow()));
    if (typeof document === 'undefined') return;
    // (oXigen) the buttons of the controllers, while Home shows the cards
    const d = PROFILE[devNow()].many ? device(devNow()) : null;
    if (d && d.onButton && !buttonsOff)
      buttonsOff = d.onButton((a: number) => {
        flashed.set(a, nowMs() + FLASH_MS);
        const box = document.getElementById('cu-ontrack');
        if (box) lightUp(box);
      });
    if (fresh || typeof setInterval === 'undefined') return;
    fresh = setInterval(() => {
      const box = document.getElementById('cu-ontrack');
      if (!box) {
        if (fresh) clearInterval(fresh);
        fresh = null;
        if (buttonsOff) buttonsOff();
        buttonsOff = null;
        return;
      }
      const list = homeCards(settingsNow()),
        key = keyOf(list);
      if (key !== freshKey && !box.contains(document.activeElement)) {
        freshKey = key;
        return redraw();
      }
      lightUp(box);
    }, 1000);
  }

  const api_ = {
    DRIVERS,
    NEW_MS,
    IDLE_MS,
    FLASH_MS,
    TABLE_FROM,
    on,
    word,
    PROFILE,
    devOf,
    live,
    memoryOf,
    cards,
    raceRows,
    withPick,
    withDrivers,
    most,
    chosenDrivers,
    chooseDrivers,
    afterStart,
    ago,
    seenText,
    homeHtml,
    homeCards,
    specials,
    ghostFor,
    driversFor,
    lockOf,
    clashList,
    clashHtml,
    driverAt,
    ownerNames: (a: number) => FI().andList(ownersOf(a, devNow()).map(nameOf)),
    /** forgets the open locks and the doubles (a test) */
    resetLocks: () => {
      (Object.keys(lentOf) as Dev[]).forEach(d => {
        lentOf[d].clear();
        clashOf[d] = [];
      });
      said = '';
    },
    onChange,
    onClick,
    started,
    remember,
    levelOf,
    flashNow,
    keepFresh,
    left
  };
  root.OnTrack = api_;
  if (typeof module !== 'undefined') module.exports = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var OnTrack: typeof OnTrackLib;
