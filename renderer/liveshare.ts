// Shares the running race with other windows (and later other devices).
// The heavy part (layout, pictures, drivers) is sent once per heat as the "static" snapshot; the light part
// (laps, fuel, flags, phase) is the "dynamic" data. Both are plain data.
// The receiving side rebuilds a real engine from them, so it draws exactly what the race window draws.
// The dynamic data does not grow with the length of the race: the sender() sends a message only when something changed (and a small
// one every second to keep the clocks right), and of the lists that grow (the lap times) only what is new since the last message.
// Every message has a number (seq); a receiver that misses one asks for the whole state again instead of guessing.
const LiveShare = (() => {
  const Tk = typeof module !== 'undefined' ? require!('./tokens.js') : Tokens; // the token clocks of a Time Token Session
  const CAR = [
    'resourceStarted',
    'resourceBlocked',
    'resourceBlocks',
    'laps',
    'bad',
    'last',
    'total',
    'best',
    'done',
    'place',
    'retired',
    'retiredBy',
    'retiredAt',
    'fuel',
    'outOfFuel',
    'blockAt',
    'pit',
    'pits',
    'lastPit',
    'outlap',
    'points',
    'undoPoints',
    'dq',
    'pending',
    'served',
    'extraMs',
    'specialLaps',
    'penaltyPitTiers',
    'adjMs',
    'adjLaps',
    'adjPoints',
    'invalid',
    'removed',
    'bop',
    'bopHold',
    'bopTo',
    'tyre',
    'tyreOwn',
    'wx',
    'wxDue',
    'twLife',
    'twTemp',
    'twTempAt',
    'twTempWear',
    'tw',
    'twStops',
    'twDoneAt',
    'twSets',
    'twNext',
    'msUsed',
    'msDone',
    'scf',
    'rndPitExit',
    'ps',
    'psNow',
    'sector',
    'secOrder',
    'secAt',
    'splits', // (SlotForge Grid, phase 7: the sector times from the Check Lanes, sectortimes.ts)
    'dev', // (SlotForge Grid: what the timing device reports about the car: the oXigen link and battery, the Carrera fuel; devicefields.ts)
    'ruleSlow', // (SlotForge Grid, oXigen race rules: a slow-down penalty or the push-to-pass cap, carcontrol.ts and the Info column)
    'oxShort', // (O17, R11: the short-lap and controller-reset marks of the lap list, review.ts)
    'oxReset',
    'laneChanges', // (O15: the lane-change presses, for the statistics)
    'ghostBeat' // (SlotForge Grid, phase 7: the laps the car beat the ghost on, virtualrival.ts; the ghost widgets, ghostview.ts)
  ];
  const ENG = [
    'temperatureRecovered',
    'status',
    't0',
    'pausedAt',
    'endAt',
    'timeUp',
    'finished',
    'endedBy',
    'flag',
    'calls',
    'bopActive',
    'bopSpread',
    'wxState',
    'wxStage',
    'twTeams',
    'rndSoon',
    'yellowAt'
  ];
  const fin = (v?: unknown) => (Number.isFinite(v) ? v : null); // Infinity does not survive being sent as text

  // ctx: { eng, track, now, phase, calling (the pre-race call is being said), lights, setup, heat, flash: Map(car -> {at,time,kind}), layout, bestAll, bestAllName, bestBy: Map, base: {personal: Map, track, trackName}, tokens (the snapshot of the token clocks, or nothing) }
  // builds the object the widgets are drawn from (the same for the race window and for a viewer)
  function makeShared(ctx: SF.LiveShareContext) {
    const { eng, layout, base } = ctx;
    const st = eng.displayStandings ? eng.displayStandings() : eng.standings(),
      tk = ctx.tokens ? Tk.view(ctx.tokens) : null;
    const champ = ctx.champ
      ? { on: !!ctx.champ.on, list: ctx.champ.list || [], done: new Map(ctx.champ.done || []) }
      : { on: false, list: [], done: new Map() };
    return {
      raceId: ctx.raceId,
      ...(ctx.pluginViews !== undefined ? { pluginViews: ctx.pluginViews } : {}),
      layout,
      champ,
      roster: ctx.roster || null,
      prior: ctx.prior || null,
      past: ctx.past || null,
      season: ctx.season || null,
      rowDesigns: ctx.rowDesigns || [],
      chartDesigns: ctx.chartDesigns || [],
      imageSets: ctx.imageSets || [],
      teams: ctx.teams || [],
      clubLogo: ctx.clubLogo || '',
      distUnit: ctx.distUnit === 'ft' ? 'ft' : 'm',
      eng,
      track: ctx.track,
      now: ctx.now,
      phase: ctx.phase,
      calling: !!ctx.calling,
      lights: ctx.lights,
      setup: ctx.setup,
      heat: ctx.heat,
      carByLane: (l: number) => eng.cars.find(c => c.lane === l) || (eng.rivals || []).find(c => c.lane === l) || null,
      rowOf: (c: SF.Car) => st.find(x => x.car === c),
      flashOf: (c: SF.Car) => ctx.flash.get(c),
      standings: () => st,
      tokens: tk,
      laneColorsOf: (lane: number) => {
        // (a lane whose time is up is the colour for that, whatever colour the lane has)
        if (tk && tk.stateOf(lane, eng.elapsed(ctx.now)) === 'out') return { color: Tk.onColor(tk.outColor), bg: tk.outColor };
        const lc = (layout.laneColors || [])[lane] || {};
        return { color: lc.text || '', bg: lc.bg || '' };
      },
      sessionRecord: () => (Number.isFinite(ctx.bestAll) ? { time: ctx.bestAll, name: ctx.bestAllName } : null),
      trackRecord: () => {
        const t = Math.min(base.track, ctx.bestAll);
        return Number.isFinite(t) ? { time: t, name: ctx.bestAll < base.track ? ctx.bestAllName : base.trackName } : null;
      },
      personalBest: (id: string) => Math.min(base.personal!.get(id) ?? Infinity, ctx.bestBy.get(id) ?? Infinity)
    };
  }

  // What goes to another window travels through Electron's structured clone, which refuses a function ("An object could not be cloned"): the engine's settings hold one (the random generator for a random next driver), and it stays here.
  const sendable = (cfg: Record<string, unknown> | undefined) =>
    Object.fromEntries(Object.entries(cfg || {}).filter(([, v]) => typeof v !== 'function'));
  // sent once per engine (a new heat has new cars): c = { raceId, title, eng, setup, layout, track, lanes, base }
  function packStatic(c: SF.LiveStaticInput) {
    return {
      raceId: c.raceId,
      title: c.title,
      cfg: sendable(c.eng.cfg),
      setup: c.setup,
      layout: c.layout,
      track: c.track,
      lanes: c.lanes,
      rowDesigns: c.rowDesigns || [],
      chartDesigns: c.chartDesigns || [],
      imageSets: c.imageSets || [],
      teams: c.teams || [],
      clubLogo: c.clubLogo || '',
      distUnit: c.distUnit === 'ft' ? 'ft' : 'm',
      tokenUi: c.tokenUi || null,
      roster: c.roster || null,
      prior: c.prior || null,
      past: c.past || null, // (roster and prior: a heat race, for a leaderboard that counts over all heats, 1.67.0; past: what the earlier rounds of a championship left behind, 1.68.0)
      base: { personal: [...c.base.personal], track: fin(c.base.track), trackName: c.base.trackName }
    };
  }

  // Numbers are sent with at most 3 decimals: the lap times are in milliseconds, and a thousandth of a millisecond is far more than is ever shown.
  // The one exception: when cutting a number short would change what a screen shows of it (it lies right on the edge between two thousandths of a second),
  // it is sent as it is, so that every screen shows exactly what the race window shows.
  const shown = (ms: number) => Math.floor(ms / 60000) + ':' + ((ms % 60000) / 1000).toFixed(3); // the digits of a time on a screen (the same as RaceEngine.fmtTime)
  const cap = (v: unknown) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return v;
    const r = Math.round(v * 1000) / 1000;
    return r === v || shown(r) === shown(v) ? r : v;
  };
  // Threshold rules use raw numbers, not rounded display strings. Preserve
  // precision for these layouts while retaining compact legacy snapshots.
  const wireNumber = (c: { layout?: SF.WidgetLayout | null }) =>
    c.layout?.widgets?.some((w: SF.Widget) => w.designRules?.length) ? (v: unknown) => v : cap;
  // everything of the dynamic data that is not a list that grows: c = { raceId, eng, phase, calling, lights, heat, flash, bestAll, bestAllName, bestBy, now }
  function core(c: SF.LiveDynamicInput) {
    const e = c.eng,
      number = wireNumber(c),
      d: any = {
        // any: the message being built, filled by key below (it goes out as wire data)
        raceId: c.raceId,
        notice: String(c.notice || '').slice(0, 400),
        ...(Array.isArray(c.acks) && c.acks.length ? { acks: c.acks.slice(-12) } : {}), // (2.5.2: the answers to the phones' commands, [id, ok, why])
        pluginViews: c.pluginViews || {},
        sentNow: number(c.now),
        phase: c.phase,
        calling: !!c.calling,
        lights: c.lights,
        heat: c.heat,
        season: c.season || null,
        bestAll: number(fin(c.bestAll)),
        bestAllName: c.bestAllName,
        bestBy: [...c.bestBy].map(([k, v]) => [k, number(v)]),
        champ: c.champ || null,
        after: c.after || null, // (2.4.0: the screen after a race or in a break, as raceover.js draws it for the second screen)
        follow: Number.isInteger(c.follow) ? c.follow : null, // (2.5.2 Solo: the lane the car is on; widgets marked Followed show it)
        review: c.review || null, // (2.4.0: the review of a race: its heat and the changes made in it, for the Race Director page)
        tokens: c.tokens ? { ...c.tokens, ends: c.tokens.ends.map(number) } : null,
        flash: [...c.flash]
          .map(([car, f]) => [e.cars.indexOf(car), number(f.at), number(f.time), f.kind, f.index])
          .filter(x => (x[0] as number) >= 0)
      };
    ENG.forEach(k => {
      d[k] = number((e as unknown as Record<string, unknown>)[k]);
    });
    if (e.resources) d.resources = { accounts: number(e.resources.accounts), revision: e.resources.revision };
    d.pitExitHeld = e.pitExitHeld ? e.pitExitHeld() : false;
    if (e.systemState) d.systemState = JSON.parse(JSON.stringify(e.systemState));
    return d;
  }
  // the lists that grow by a lap: sent as { from, tail } (what is new since the last message), never whole again. (performance review: the
  // Push & Save list, one entry a lap, went whole in every message: 647 KB a message after an hour with 20 cars)
  const GROWING = ['laps', 'bad', 'ps', 'invalid'] as const;
  type Growing = (typeof GROWING)[number];
  const isGrowing = (k: string) => (GROWING as readonly string[]).includes(k);
  const listOf = (car: SF.Car, k: Growing): unknown[] => {
    const v = (car as unknown as Record<string, unknown>)[k];
    return Array.isArray(v) ? v : [];
  };
  const EV_TAIL = 4; // (the last few entries of the race log are compared as text: an entry can still be filled in just after it was logged)
  // an Endurance Race: the state of the swaps of a car, and who is at the wheel now (the driver of a car changes with a swap; in any other race it never does, so it is not sent)
  const SWAP_KEYS = [
    'en',
    'swapLost',
    'swapLaps',
    'enSwapAt',
    'driverId',
    'driverName',
    'nickname',
    'callsign',
    'flag',
    'avatar',
    'enSwapDoneAt'
  ];
  // the Damage System: the damage of a car, once it has had any (a race without damage sends none of this)
  const DMG_KEYS = [
    'dmg',
    'dmgTotal',
    'dmgLvl',
    'dmgDue',
    'dmgOut',
    'repairs',
    'repairMs',
    'repairedAt',
    'damageFactor',
    'fail',
    'failN',
    'failures',
    'failMs',
    'failOut'
  ]; // (Car Failures, 1.43.0: the failure a car has now, how many it had, which were cleared)
  const carCore = (car: SF.Car, eng: SF.RaceScreenEngine | null | undefined, number: (v: unknown) => unknown = cap) => {
    const o: Record<string, unknown> = {};
    if (eng?.cfg?.rulePlugin) o.pluginTimeMs = number(eng.pluginTimeOf(car));
    // (performance review) the rule plugin's speed cap after the car's last lap, as one number: pluginLaps (a list a lap) is not sent, and car
    // control on the other screens reads this instead (carcontrol.ts ruleCap)
    if (Array.isArray(car.pluginLaps)) {
      const cap = car.pluginLaps[car.pluginLaps.length - 1]?.speedCap;
      o.ruleCap = typeof cap === 'number' && Number.isFinite(cap) ? cap : null;
    }
    if (eng?.pushSave?.mode === 'median') o.paceReference = eng.psRef(car);
    CAR.forEach(k => {
      if (!isGrowing(k)) o[k] = number((car as unknown as Record<string, unknown>)[k]);
    });
    [
      'pitHold',
      'pitSensor',
      'pitRearm',
      'redInterrupted',
      'redLaps',
      'resumedLaps',
      'pitLaps',
      'resumed',
      'started',
      'fuelSamples',
      'ccLimit', // (oXigen speed effects: what car control sends the car, for the Limit column and the Speed Limit widgets)
      'ccLevel'
    ].forEach(k => {
      if (k in car) o[k] = number((car as unknown as Record<string, unknown>)[k]);
    });
    if (car.en)
      SWAP_KEYS.forEach(k => {
        o[k] = number((car as unknown as Record<string, unknown>)[k]);
      });
    if (car.dmgTotal > 0 || car.dmgOut || (car.failN as number) > 0 || car.failOut)
      DMG_KEYS.forEach(k => {
        o[k] = number((car as unknown as Record<string, unknown>)[k]);
      });
    return o;
  };

  // the whole state in one go (what a window that opens late is given; also what the tests compare with)
  function packDynamic(c: SF.LiveDynamicInput) {
    const e = c.eng,
      d = core(c),
      number = wireNumber(c);
    d.events = (e.events || []).slice();
    d.cars = e.cars.map((car: SF.Car) => ({
      ...carCore(car, e, number),
      laps: car.laps.map(number),
      bad: car.bad.slice(),
      ps: listOf(car, 'ps').slice(),
      invalid: listOf(car, 'invalid').slice()
    }));
    return d;
  }

  // The sending side of the dynamic data, one per race window. pack(c, now) gives the next message, or null when nothing changed and no message is due.
  // A list is sent as { from, tail }: "keep the first `from` entries you have and put these after them". A lap that is removed from the middle of the list
  // simply gives a smaller `from`, so nothing needs to be told separately. After reset() (or for a new race) the first message holds everything (from: 0).
  function sender(opts: { heartbeat?: number } = {}) {
    const heartbeat = opts.heartbeat === undefined ? 1000 : opts.heartbeat;
    let seq = 0,
      afterKey: string | null = null,
      last: SF.LiveSentLists | null = null,
      lastKey: string | null = null,
      lastAt = -Infinity;
    const prefix = (prev: readonly unknown[], cur: readonly unknown[]) => {
      const n = Math.min(prev.length, cur.length);
      let p = 0;
      while (p < n && prev[p] === cur[p]) p++;
      return p;
    }; // compared as the race has them (the baseline keeps those); only what is sent is cut short
    const same = <T>(x: T) => x;
    return {
      reset() {
        last = null;
        lastKey = null;
        afterKey = null;
      },
      pack(c: SF.LiveDynamicInput, nowMs?: number | null) {
        const e = c.eng,
          t = (nowMs === undefined ? c.now : nowMs) as number;
        if (last && (last.raceId !== c.raceId || last.cars.length !== e.cars.length)) last = null;
        const first = !last,
          base: SF.LiveSentLists = last || {
            raceId: c.raceId,
            events: [],
            evTail: [],
            cars: e.cars.map(() => ({ laps: [], bad: [], ps: [], invalid: [] }))
          };
        const number = wireNumber(c),
          d = core(c),
          cars = e.cars.map((car: SF.Car) => carCore(car, e, number)),
          { sentNow, ...rest } = d;
        const key = JSON.stringify([rest, cars]);
        let changed = first || key !== lastKey;
        const part = <T>(prev: readonly unknown[], cur: T[], map: (v: T) => unknown) => {
          const from = prefix(prev, cur),
            raw = cur.slice(from);
          if (raw.length || from < prev.length) changed = true;
          return { from, raw, tail: raw.map(map) };
        };
        const lapParts = e.cars.map((car: SF.Car, i: number) => {
          const b = base.cars[i];
          return {
            laps: part(b.laps, car.laps, number),
            bad: part(b.bad, car.bad, same),
            ps: part(b.ps, listOf(car, 'ps'), same),
            invalid: part(b.invalid, listOf(car, 'invalid'), same)
          };
        });
        // (performance review) the race log is compared by entry, not written out: an entry the other side has is the same object; the last few
        // it was sent are compared as text, as they can still be filled in just after they were logged (like the points of a fast yellow lap)
        const evs = e.events || [],
          sent = base.events,
          tailAt = sent.length - base.evTail.length,
          n = Math.min(sent.length, evs.length);
        let evFrom = 0;
        while (
          evFrom < n &&
          evs[evFrom] === sent[evFrom] &&
          (evFrom < tailAt || JSON.stringify(evs[evFrom]) === base.evTail[evFrom - tailAt])
        )
          evFrom++;
        if (evs.length > evFrom || evFrom < sent.length) changed = true;
        if (!changed && t - lastAt < heartbeat) return null;
        // this message goes out: what the other side now has is what the lists hold now
        base.cars.forEach((b, i: number) => {
          GROWING.forEach(k => {
            const x = lapParts[i][k];
            b[k].length = x.from;
            x.raw.forEach((v: unknown) => b[k].push(v));
          });
        });
        sent.length = evFrom;
        for (let k = evFrom; k < evs.length; k++) sent.push(evs[k]);
        base.evTail = evs.slice(-EV_TAIL).map((x: SF.RaceEvent) => JSON.stringify(x));
        last = base;
        lastKey = key;
        lastAt = t;
        d.seq = ++seq;
        // (audit 2026-11) the screen after a race, pictures and all, goes out once: later messages only name it, while it stays the same
        if (d.after && d.after.key && !first && d.after.key === afterKey) d.after = { key: d.after.key, keep: true };
        else afterKey = d.after ? d.after.key || null : null;
        d.events = { from: evFrom, tail: (e.events || []).slice(evFrom) };
        d.cars = cars.map((o, i: number) => {
          const x: Record<string, unknown> = { ...o };
          GROWING.forEach(k => {
            x[k] = { from: lapParts[i][k].from, tail: lapParts[i][k].tail };
          });
          return x;
        });
        return d;
      }
    };
  }

  // The receiving side: put a message on the state that was built so far (null for none). Returns { ok, state, stale }.
  // ok is false when the message does not fit (one was missed, or this is the first and it is not a whole state): ask for the whole state again.
  // A message without numbers and with whole lists (an older sender, or a state fetched from the app) is always accepted.
  function applyDynamic(state: any, d: any) {
    // any: the state built so far from wire data; any: wire data
    if (!d || typeof d !== 'object' || !Array.isArray(d.cars)) return { ok: false, state };
    const mine = !!state && state.raceId === d.raceId && Number.isFinite(state.seq);
    if (mine && Number.isFinite(d.seq) && d.seq <= state.seq) return { ok: true, state, stale: true };
    const base = mine && Number.isFinite(d.seq) && d.seq === state.seq + 1 && state.cars.length === d.cars.length ? state : null; // lists that start after the first entry only fit on the state they were made for
    // (performance review) a list is added to where it is, not copied for every message (the race log and the laps of an hour): first every
    // list is checked, so a message that does not fit leaves the state as it was; the state of before is not used again once this one is made
    const fits = (prev: unknown[] | null | undefined, x: any) =>
      // any: wire data, a whole list or { from, tail }
      Array.isArray(x) ||
      (!!x && Array.isArray(x.tail) && Number.isInteger(x.from) && x.from >= 0 && (x.from === 0 || (!!prev && x.from <= prev.length)));
    const join = (prev: unknown[] | null | undefined, x: any) => {
      // any: wire data, a whole list or { from, tail } that fits
      if (Array.isArray(x)) return x;
      if (x.from === 0 || !prev) return x.tail;
      if (x.from < prev.length) prev.length = x.from;
      for (const v of x.tail) prev.push(v);
      return prev;
    };
    const evIn = d.events === undefined ? [] : d.events;
    if (!fits(base && base.events, evIn)) return { ok: false, state };
    for (let i = 0; i < d.cars.length; i++) {
      const c = d.cars[i],
        b = base && base.cars[i];
      for (const k of GROWING)
        if ((k === 'laps' || k === 'bad' || c[k] !== undefined) && !fits(b && b[k], c[k])) return { ok: false, state };
    }
    let after = d.after;
    if (after && after.keep) {
      // (the one named is the one we have; else this message does not fit)
      if (!mine || !state.after || state.after.key !== after.key) return { ok: false, state };
      after = state.after;
    }
    const events = join(base && base.events, evIn);
    const cars = d.cars.map((c: any, i: number) => {
      // any: a car of the wire data
      const b = base && base.cars[i],
        x = { ...c };
      for (const k of GROWING) if (c[k] !== undefined) x[k] = join(b && b[k], c[k]); // (an older sender without ps or invalid: left as it is)
      return x;
    });
    return { ok: true, state: { ...d, events, cars, after } };
  }

  // A viewer keeps one of these per window. feed() takes what arrives, shared(now) gives the object to draw from.
  function viewer() {
    let stat: any = null, // any: the static part, wire data
      dyn: any = null, // any: the dynamic part, wire data
      eng: any = null, // any: the engine rebuilt from the static part, its fields set by key from the wire data
      offset = 0,
      personal: Map<string, number> | null = null,
      need = false,
      frozen: number | null = null;
    const v = {
      hasRace: () => !!(stat && dyn && stat.raceId === dyn.raceId),
      stat: () => stat,
      dyn: () => dyn,
      feedStatic(s: any) {
        // any: wire data
        stat = s;
        dyn = null;
        need = false;
        eng = RaceEngine.createRace({ ...s.cfg, entries: s.cfg.entries.map((e: object) => ({ ...e })) });
        personal = new Map(s.base.personal);
        // Send the authoritative result, not an ever-growing duplicate lap history.
        // These overrides only affect the read-only viewer's presentation helpers.
        const reference = eng.psRef,
          info = eng.psInfo;
        eng.psRef = (car: SF.Car) => car?.paceReference || reference(car);
        eng.psInfo = (car: SF.Car) => {
          const value = info(car),
            ref = car?.paceReference;
          return value && ref ? { ...value, ref: ref.ms, src: ref.src } : value;
        };
      },
      // true when there is something new to draw. When a message did not fit (one was missed), needsSync() says: fetch the whole state and feed that.
      feedDynamic(d: any, localNow: number) {
        // any: wire data
        if (!stat || d.raceId !== stat.raceId) {
          dyn = null;
          need = true;
          return false;
        } // (the message is of a race whose start we did not get, or an old one: fetch where the race window is now)
        const r = applyDynamic(dyn, d);
        if (!r.ok) {
          need = true;
          return false;
        }
        if (r.stale) return false; // this one (or a newer one) is in the state already
        need = false;
        dyn = r.state;
        offset = localNow - dyn.sentNow; // the race window's clock is not ours: remember the difference
        if (dyn.systemState && eng.syncSystems) eng.syncSystems(dyn.systemState);
        if (eng.resources && dyn.resources) Object.assign(eng.resources, dyn.resources);
        ENG.forEach(k => {
          eng[k] = dyn[k];
        });
        eng.events = dyn.events || [];
        eng.calls = dyn.calls || [];
        eng.sharedPitExitHeld = !!dyn.pitExitHeld;
        dyn.cars.forEach((c: object, i: number) => Object.assign(eng.cars[i], c));
        if (eng.syncRivals) eng.syncRivals(eng.elapsed(dyn.sentNow), false);
        return true;
      },
      needsSync: () => need,
      // the race window's idea of "now", given our clock (2.5.2: held at a moment while the data is old, so a clock does not run on without the race)
      clock: (localNow: number) => (frozen !== null && localNow > frozen ? frozen : localNow) - offset,
      freeze: (at: unknown) => {
        frozen = Number.isFinite(at) ? (at as number) : null;
      },
      engine: () => eng,
      shared(localNow: number) {
        const d = dyn,
          t = v.clock(localNow),
          flash = new Map();
        d.flash.forEach(([i, at, time, kind, index]: [number, number, number, string, number]) => {
          if (eng.cars[i]) flash.set(eng.cars[i], { at, time, kind, index });
        });
        return makeShared({
          raceId: stat.raceId,
          pluginViews: d.pluginViews || {},
          eng,
          track: stat.track,
          now: t,
          phase: d.phase,
          calling: !!d.calling,
          lights: d.lights,
          setup: stat.setup,
          heat: d.heat,
          flash,
          layout: stat.layout,
          rowDesigns: stat.rowDesigns,
          chartDesigns: stat.chartDesigns,
          imageSets: stat.imageSets,
          teams: stat.teams,
          clubLogo: stat.clubLogo,
          distUnit: stat.distUnit,
          roster: stat.roster || null,
          prior: stat.prior || null,
          past: stat.past || null,
          season: d.season || null,
          champ: d.champ,
          tokens: d.tokens || null,
          bestAll: d.bestAll === null ? Infinity : d.bestAll,
          bestAllName: d.bestAllName,
          bestBy: new Map(d.bestBy),
          base: { personal, track: stat.base.track === null ? Infinity : stat.base.track, trackName: stat.base.trackName }
        });
      }
    };
    return v;
  }
  // the teams that a Team Name or Team Picture widget of the given layouts shows (a team chosen in the widget): a screen far away needs their names and pictures, and only those
  const teamsUsed = (teams: SF.Team[] | null | undefined, ...docs: unknown[]) => {
    const text = JSON.stringify(docs);
    return (teams || [])
      .filter(t => t && t.id && text.includes(t.id))
      .map(t => ({ id: t.id, name: t.name || '', picture: t.picture || '' }));
  };
  return { teamsUsed, makeShared, packStatic, packDynamic, sender, applyDynamic, cap, shown, viewer };
})();
if (typeof module !== 'undefined') module.exports = LiveShare;
