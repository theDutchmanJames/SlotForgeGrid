// The lane cards (1.72.0): the Race Director of the Race tab and of the Race Director page (phone, tablet, second computer) as one card for each lane, so that two to four lanes fit on a screen without scrolling.
// A card holds the pads of the lane (penalty points, race time, laps, damage points, championship points) as [−] number [+], the named penalties, the damage incidents, a failure, the Balance of Power and the tyre of the car.
// Above the cards: Undo and the last thing that was done, and the weather. Next to them (2 lanes) or in a drawer (3 lanes or more): the log. On a narrow screen (a phone) only the lane that is picked is shown, with a strip of lanes above it.
// Nothing here has rules of its own: what a button may do comes from the same views as the old folders (Damage.view, Failures.view, Bop.view, Wx.view, the penalty rules of the cars) and what it does goes through the same commands (o.send).
// The old folders (Adjust, Penalties, Balance of Power, Damage, Car Failures) are still there: App Settings > Race Director > "Race Director view" switches between the two (the setting directorView: 'cards' or 'folders').
//
// o: { eng (the engine, or a function that gives the current one), lanes: [lane numbers (0...)], phase() (running, paused, ...), now() (the clock of the screen, as performance.now()), settings() (the pad values: the race setup's own, else the app's),
//      penalty() (is there a penalty system), penaltyTypes() ([{ name, cost }]: the named penalties), champ() (are there championship points), tyre (false: no tyre button, e.g. a Time Token Session),
//      send: { pad(group, lane, amount), assign(lane, typeIndex), damage(lane, points), failure(lane, k) (k -1: at random), failureClear(lane), bop(lane, how), weather(state) },
//      refresh() (draw the page again; default: update), raceKey() (changes with the race or the heat: the picked lane and Undo start again), memory ({ hist, pick, pop, log, key }: kept by a page that builds the cards again),
//      openTyre(lane) (default: open the Tyre Change folder), bind (default true: take the clicks) }
// Built once; update() only changes what changed, so a button never moves under a finger (and what you type in "other" stays).
// (SlotForge Grid, phase 4, impact study §11.2 and §11.8) More than 8 cars: TABLE MODE. A card is one row of a table (data-table): the place,
// the car's roundel and driver, laps, last and best lap, the gap, the Lap / Pit / Call buttons (the race deck puts them in), the state, the pads
// and the menus. The rows are in the order of the race, but they do not move while the mouse is over the table (a button never jumps away).
// (SlotForge Grid) Above the table, the Filter Strip (carfilter.ts): the state with live counts, the classes of a multiclass race, a search for
// a driver or a car number (the / key), the sort, and "Showing 6 of 24 cars · Clear". A car that leaves the filter stays 3 s, dimmed; the car
// the Race Director picked stays; the filter is kept in the memory for the next heat (o.sessionKey: a new race starts at All).
const LaneCards = (() => {
  const ORDER = ['points', 'time', 'laps', 'damage', 'champ']; // (the order on a card: the same as the drawing)
  const TITLE = { points: 'Penalty points', time: 'Race time', laps: 'Laps', damage: 'Damage points', champ: 'Championship points' };
  const LABEL = { points: 'PENALTY POINTS', time: 'RACE TIME', laps: 'LAPS', damage: 'DAMAGE', champ: 'CHAMPIONSHIP' };
  // (2026-12 design review) the corrections the Race Director rarely needs fold away behind Adjust; a lane that was corrected keeps them in sight
  const QUIET = ['time', 'laps', 'champ'];
  const DRAWER_FROM = 3; // (from this many lanes the log is a drawer; with fewer it stands next to the cards)
  const TABLE_FROM = 9; // (from this many cars the cards are the rows of a table)
  const CarsM: typeof CarsLib | null =
    typeof module !== 'undefined' ? require!('./cars.js') : (globalThis as { Cars?: typeof CarsLib }).Cars || null;
  let built = 0;
  const lapText = (ms: unknown) => (Number.isFinite(ms) && (ms as number) > 0 ? ((ms as number) / 1000).toFixed(3) : '–');
  const CF = (
    typeof module !== 'undefined' ? require!('./carfilter.js') : (globalThis as { CarFilter?: typeof CarFilterLib }).CarFilter
  ) as typeof CarFilterLib | undefined;
  const CCm = () =>
    (typeof module !== 'undefined' ? require!('./carcontrol.js') : (globalThis as { CarControl?: typeof CarControlLib }).CarControl) as
      typeof CarControlLib | undefined;
  // (SlotForge Grid, O11) the live trigger of each car (car.thr) as a bar in the table, where the device reports it (devicefacts.ts triggerBar)
  const DFm = (): typeof DeviceFactsLib => (typeof module !== 'undefined' ? require!('./devicefacts.js') : DeviceFacts);
  const DSm = () =>
    (typeof module !== 'undefined' ? require!('./devicestats.js') : (globalThis as { DeviceStats?: typeof DeviceStatsLib }).DeviceStats) as
      typeof DeviceStatsLib | undefined;

  // the setting: the cards are the standard, 'folders' brings the old folders back
  const on = (settings: SF.Settings | null | undefined) => !(settings && settings.directorView === 'folders');
  const racingOf = (phase: string) => phase === 'running' || phase === 'paused';
  const kindOf = (k: string) => (k === 'red' || k === 'out' ? 'red' : k === 'amber' || k === 'minor' ? 'amber' : 'ok');
  const fmt = (n: number) => AdjustPad.fmt(n);
  const secText = (s: number) => `+${Number.isInteger(s) ? s : s.toFixed(1)} s`;
  // the number on the card: points are plain numbers; time, laps and championship points say whether they were added (+) or taken off (−)
  function valueText(g: string, n: number) {
    if (g === 'points' || g === 'damage') return String(n);
    const zero = Math.abs(n) < 0.0005;
    return g === 'time'
      ? zero
        ? '0 s'
        : `${n > 0 ? '+' : '−'}${fmt(Math.abs(n))} s`
      : zero
        ? '0'
        : `${n > 0 ? '+' : '−'}${fmt(Math.abs(n))}`;
  }
  // which of the two buttons of a pad do not work now (the same rules as the Adjust folder)
  function padOff(g: string, c: SF.Car | null | undefined, drow: { give?: unknown; take?: unknown } | null, racing: boolean) {
    if (!racing || !c) return { plus: true, minus: true };
    if (g === 'points') return { plus: !!c.dq, minus: !!c.dq || c.points <= 0 };
    if (g === 'damage') return { plus: !drow || !drow.give, minus: !drow || !drow.take };
    return { plus: false, minus: false };
  }

  // ---- what the cards show: worked out from the engine, nothing drawn here (so it can be tested without a page) ----
  // { racing, groups: [the pads that are shown], steps: { group: the amount of the + and − buttons }, usable, wx: { on, info, buttons }, rows: [...], log: html }
  function view(o: SF.LaneCardsOptions) {
    const eng = typeof o.eng === 'function' ? o.eng() : o.eng,
      phase = o.phase(),
      lanes = o.lanes,
      S = (o.settings ? o.settings() : null) || {},
      t = o.now ? o.now() : 0;
    const racing = racingOf(phase),
      pen = !!(o.penalty && o.penalty()),
      canAdj = eng.type === 'race' || eng.type === 'timed',
      champ = !!(o.champ && o.champ());
    const dv = Damage.view(eng, lanes, t, phase),
      fv = Failures.view(eng, lanes, t, phase),
      bv = Bop.view(eng, lanes, phase),
      wv = Wx.view(eng, phase, t, lanes),
      tv = Wx.tyreView(eng, phase, lanes);
    const wear = eng.tyrewear && typeof TyreWear !== 'undefined' ? TyreWear.view(eng, lanes, t) : null;
    const types = pen && o.penaltyTypes ? o.penaltyTypes() || [] : [];
    const groups = ORDER.filter(g => (g === 'points' ? pen : g === 'damage' ? dv.on : g === 'champ' ? canAdj && champ : canAdj));
    const steps: Record<string, number> = {};
    groups.forEach(g => {
      steps[g] = AdjustPad.valuesOf(S, g)[0];
    }); // (the + and − buttons add the first value of the list, the others are in the pop-up)
    const incidents = dv.on
      ? dv.incidents && dv.incidents.length
        ? dv.incidents.map((x: { name: string; points: number }) => ({ name: x.name, points: x.points }))
        : [{ name: '', points: 1 }]
      : [];
    // (table mode) the place, laps, last and best lap and the gap of every car, from the standings of the race
    const table = lanes.length >= TABLE_FROM,
      places = new Map<SF.Car, { pos: number; gap: string }>(),
      cc = table && CCm() && o.setup ? CCm()!.options(o.setup()) : null; // (car control: a car held below its top speed is Limited)
    if (table && typeof eng.standings === 'function')
      (eng.standings() as { pos: number; car: SF.Car; gap?: string }[]).forEach(x => places.set(x.car, { pos: x.pos, gap: x.gap || '' }));
    const rows = lanes.map((lane: number) => {
      const c = eng.cars.find((x: SF.Car) => x.lane === lane);
      if (!c) return { lane, show: false };
      const place = places.get(c),
        nLaps = typeof eng.lapsOf === 'function' ? eng.lapsOf(c) : (c.laps || []).length,
        stats = table
          ? {
              pos: place ? place.pos : 0,
              laps: String(nLaps),
              last: lapText(c.laps && c.laps.length ? c.laps[c.laps.length - 1] : null),
              best: lapText(c.best),
              gap: place ? (place.pos === 1 ? 'Leader' : place.gap || '–') : '–',
              thr: c.dev && DFm().use(c.dev.kind, 'triggerBar') ? (c.thr ?? null) : undefined
            }
          : null;
      const drow = dv.on ? dv.rows.find(r => r.lane === lane) || null : null,
        frow = fv.on ? fv.rows.find(r => r.lane === lane) || null : null,
        brow = bv.on ? bv.rows.find(r => r.lane === lane && r.show) || null : null;
      const trow = tv.rows.find((r: { lane: number }) => r.lane === lane) || null,
        wrow = wear ? wear.rows.find((r: { lane: number }) => r.lane === lane) || null : null;
      const pads: Record<string, SF.LaneCardPad> = {};
      groups.forEach(g => {
        const n = AdjustPanel.valueOf(eng, lane, g),
          off = padOff(g, c, drow, racing);
        pads[g] = { n, text: g === 'points' && c.dq ? 'DQ' : valueText(g, n), plusOff: off.plus, minusOff: off.minus };
      });
      const sec = pen && eng.penMs ? eng.penMs(c) / 1000 : 0,
        pend = pen ? (c.pending || []).map(p => p.name) : [];
      const chips = [];
      if (c.dq) chips.push({ t: 'Disqualified', k: 'red' });
      if (sec || pend.length)
        chips.push({
          t: [sec ? secText(sec) : '', pend.length ? `${pend.join(', ')} to serve` : ''].filter(Boolean).join(' · '),
          k: 'amber'
        });
      // (race systems DP5, DP8, DP9) the hold in the pit lane counting down, a drive-through with its laps left
      if (typeof PenaltyRules !== 'undefined')
        for (const x of PenaltyRules.chipsOf(c, t, { brake: !!eng.cfg && eng.cfg.devicePit === 'stop' }))
          chips.push({ t: x.text, k: x.kind === 'slow' ? 'red' : 'amber' });
      if (drow && (drow.points > 0 || drow.kind !== 'ok')) chips.push({ t: drow.chip, k: kindOf(drow.kind) });
      if (frow && frow.chip !== 'No failure') chips.push({ t: frow.chip, k: kindOf(frow.kind) });
      // (SlotForge Grid) what the oXigen dongle reports (car.dev, devicefields.ts): a controller with a low battery or a lost link needs attention
      if (c.dev && c.dev.kind === 'oxigen' && !c.retired && !c.dq) {
        if (c.dev.link === 'off') chips.push({ t: 'Link lost', k: 'red' });
        if (c.dev.low) chips.push({ t: 'Battery low', k: 'red' });
      }
      const kind = chips.some(x => x.k === 'red') ? 'red' : chips.some(x => x.k === 'amber') ? 'amber' : 'ok';
      if (!chips.length) chips.push({ t: 'All clear', k: 'ok' });
      // (table mode) what the Filter Strip knows of the car (carfilter.ts)
      const fact = table
        ? {
            lane,
            num: lane + 1,
            addr: Number.isInteger(c.address) ? (c.address as number) : null,
            name: c.driverName || `Car ${lane + 1}`,
            team: (c as SF.Car & { teamName?: string }).teamName || '',
            cls: (c as SF.Car & { className?: string }).className || '',
            clsColor: (c as SF.Car & { classColor?: string }).classColor || '',
            pos: place ? place.pos : 0,
            best: Number.isFinite(c.best) ? (c.best as number) : null,
            last: c.laps && c.laps.length ? c.laps[c.laps.length - 1] : null,
            pit: c.blockAt !== null && c.blockAt !== undefined,
            lim: !!(cc && cc.on && CCm()!.limitOf(c, cc).pct < 100),
            att: kind !== 'ok',
            ret: !!(c.retired || c.dq)
          }
        : null;
      return {
        lane,
        show: true,
        fact,
        stats,
        who: c.driverName || `Car ${lane + 1}`,
        car: c.carName || '',
        kind,
        chips,
        pads,
        points: c.points,
        dq: !!c.dq,
        pen:
          pen && types.length
            ? {
                off: !racing || !!c.dq,
                items: types.map((ty: SF.PenaltyType, ti: number) => ({
                  ti,
                  name: ty.name,
                  cost: ty.cost,
                  legacy: ty.effect === undefined,
                  points: ty.points || 0,
                  effect: ty.effect || 'pit',
                  amount: ty.amount || ty.seconds || 0,
                  off: !racing || !!c.dq || (ty.effect === undefined && c.points < (ty.cost as number))
                })),
                pending: pend
              }
            : null,
        dmg: drow ? { give: racing && !!drow.give, take: !!drow.take, note: drow.note || '', chip: drow.chip } : null,
        fail: frow ? { give: racing && !!frow.give, clear: racing && !!frow.clear, chip: frow.chip, note: frow.note || '' } : null,
        bop: brow
          ? {
              now: brow.now,
              kind: brow.kind,
              held: !!brow.held,
              to: brow.to || '',
              hinder: brow.hinder,
              help: brow.help,
              off: brow.off,
              auto: brow.auto,
              accept: brow.accept
            }
          : null,
        tyre: trow ? { code: trow.code, name: trow.tyre, color: trow.color, pct: wrow ? `${wrow.shown}%` : '' } : null
      };
    });
    return {
      racing,
      table,
      // (O11) the device reports the trigger: the table has the Trigger column
      thr: table && eng.cars.some((c: SF.Car) => !!c && !!c.dev && DFm().use(c.dev.kind, 'triggerBar')),
      limits: !!(cc && cc.on) && !eng.cars.some((c: SF.Car) => !!c && !!c.dev && DFm().of(c.dev.kind).topSpeed !== 'live'),
      groups,
      steps,
      incidents,
      failures: fv.on ? fv.failures : [],
      usable: !!(groups.length || bv.on || fv.on || wv.on),
      wx: { on: wv.on, info: wv.info || '', buttons: wv.buttons || [] },
      bopInfo: bv.on ? bv.info : '',
      rows,
      log: PenaltyPanel.logHtml(eng)
    };
  }

  // ---- the page ----
  const h = (tag: string, cls?: string | null, attrs?: Record<string, unknown> | null, kids?: (Node | null | undefined)[]) => {
    const el: any = document.createElement(tag); // any: an element of any kind, its properties set by name below
    if (cls) el.className = cls;
    if (attrs)
      Object.keys(attrs).forEach(k => {
        const v = attrs[k];
        if (v === false || v === null || v === undefined) return;
        if (k === 'text') el.textContent = v;
        else if (k === 'hidden' || k === 'disabled') el[k] = !!v;
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    (kids || []).forEach(x => {
      if (x) el.appendChild(x);
    });
    return el;
  };
  const set = (el: { textContent: string | null } | null | undefined, text: string) => {
    if (el && el.textContent !== text) el.textContent = text;
  };
  const flag = (el: Element, name: string, v: string | boolean) => {
    const s = String(v);
    if (el.getAttribute(name) !== s) el.setAttribute(name, s);
  };
  const btn = (cls: string, text: string, attrs: Record<string, unknown>) => h('button', cls, { type: 'button', text, ...(attrs || {}) });
  // the pop-up of a pad: the amounts of the list as + and − buttons, and a field for any other amount (Give / Take back)
  function amountsPop(g: string, vals: number[]) {
    const gr = AdjustPad.byId(g),
      row = (sign: number) =>
        h(
          'div',
          'lc-poprow',
          null,
          vals.map((v: number) =>
            btn(`lc-pb ${sign > 0 ? 'lc-pp' : 'lc-pm'}`, `${sign > 0 ? '+' : '−'}${fmt(v)}`, {
              'data-pad-do': g,
              'data-sign': sign,
              'data-v': v,
              title: `${sign > 0 ? 'Add' : 'Deduct'} ${AdjustPad.unitText(g, v)}`
            })
          )
        );
    const other = h('input', 'lc-other', {
      type: 'number',
      min: 0,
      step: gr!.whole ? 1 : 'any',
      placeholder: 'other',
      'data-pad-other': g,
      'aria-label': `Other amount of ${gr!.title.toLowerCase()}`
    });
    const title = h('strong', null, { text: (TITLE as Record<string, string>)[g] }),
      now = h('span', 'lc-popnow muted');
    const pop = h('div', 'lc-pop lc-amounts', { role: 'dialog', 'data-lc-pop': 'amt:' + g, hidden: true }, [
      h('div', 'lc-pophead', null, [title, now]),
      row(1),
      row(-1),
      h('div', 'lc-poprow lc-popother', null, [
        other,
        btn('lc-pb lc-pp lc-give', 'Give', { 'data-pad-do': g, 'data-sign': 1, 'data-other': 1, title: 'Add the amount typed here' }),
        btn('lc-pb lc-pm lc-take', 'Take back', {
          'data-pad-do': g,
          'data-sign': -1,
          'data-other': 1,
          title: 'Deduct the amount typed here'
        })
      ])
    ]);
    return { pop, title, now, other };
  }

  function build(box: HTMLElement, o: SF.LaneCardsOptions) {
    const getE = () => (typeof o.eng === 'function' ? o.eng() : o.eng),
      S = () => (o.settings ? o.settings() : (typeof state !== 'undefined' && state.settings) || {});
    const mem: SF.LaneCardsMemory = o.memory || {};
    if (!mem.hist) mem.hist = AdjustPad.history();
    if (mem.pick === undefined) mem.pick = null;
    if (mem.pop === undefined) mem.pop = null;
    if (!mem.log) mem.log = false;
    if (!mem.adj) mem.adj = {}; // (the lanes whose Adjust is open)
    // (table mode) the Filter Strip: the filter, kept for the session (the next heat); a new race (o.sessionKey) starts at All
    if (!mem.filter) mem.filter = CF ? CF.fresh() : { state: 'all', classes: [], q: '', sort: 'race' };
    if (!mem.cf && CF) mem.cf = CF.memory();
    const hist = mem.hist,
      lanes = o.lanes,
      when = () => performance.now(),
      send = o.send || {},
      drawer = lanes.length >= DRAWER_FROM,
      table = lanes.length >= TABLE_FROM;
    const refresh = () => (o.refresh ? o.refresh() : update());
    const opts = () => o;
    let sig = '',
      cards: any[] = [], // any: the cards, each its lane and its elements by name (cd below)
      strip: { lane: number; sb: HTMLElement; dot: HTMLElement; sw: HTMLElement }[] = [],
      ui: any = null, // any: the elements of the bar and the log by name, made in draw
      logKey: string | null = null,
      lastView: ReturnType<typeof view> | null = null,
      stickyAt = -Infinity; // (performance review: when the strip's sticky top was last measured)
    const cardOf = (lane: number | null) => cards.find(x => x.lane === lane);
    const uid = ++built; // (the ids of the strip's fields, one set per table)

    function draw() {
      const s = S(),
        vals: Record<string, number[]> = {};
      ORDER.forEach(g => {
        vals[g] = AdjustPad.valuesOf(s, g);
      });
      sig = AdjustPad.signature(s);
      cards = [];
      strip = [];
      ui = {
        last: h('span', 'lc-last muted', { 'aria-live': 'polite' }),
        undo: btn('btn lc-undo', 'Undo', { 'data-lc-undo': 1, title: 'Take the last pad press back' }),
        wx: h('div', 'lc-wx', { hidden: true }),
        logBtn: btn('btn lc-logbtn', 'Log ▸', { 'data-lc-logbtn': 1, 'aria-expanded': 'false', title: 'The log of what happened' }),
        stripBox: h('div', 'lc-strip', { role: 'group', 'aria-label': 'Choose a car' }),
        cardsBox: h('div', 'lc-cards'),
        log: h('ol', 'lv-log lc-loglist'),
        logCount: h('span', 'lc-logn muted'),
        logBox: null,
        root: null,
        wxBtns: []
      };
      ui.wxLabel = h('span', 'lc-wxl', { text: 'WEATHER' });
      ui.wxSeg = h('div', 'lc-seg', { role: 'group', 'aria-label': 'Weather' });
      ui.wx.appendChild(ui.wxLabel);
      ui.wx.appendChild(ui.wxSeg);
      // (table mode) the names of the columns, once, over the rows
      if (table)
        ui.cardsBox.appendChild(
          h('div', 'lc-thead', { 'aria-hidden': 'true' }, [
            h('span', 'lc-th lc-th-pos', { text: '#' }),
            h('span', 'lc-th lc-th-car', { text: 'Car · driver' }),
            h('span', 'lc-th lc-th-n lc-th-laps', { text: 'Laps' }),
            h('span', 'lc-th lc-th-n lc-th-last', { text: 'Last' }),
            h('span', 'lc-th lc-th-n lc-th-best', { text: 'Best' }),
            h('span', 'lc-th lc-th-n lc-th-gap', { text: 'Gap' }),
            h('span', 'lc-th lc-th-thr', { text: 'Trigger' }),
            h('span', 'lc-th lc-th-trk', { text: 'Lap · pit · call' }),
            h('span', 'lc-th lc-th-state', { text: 'State' }),
            h('span', 'lc-th lc-th-pads', { text: 'Pads' }),
            h('span', 'lc-th lc-th-acts', { text: 'Race Director' })
          ])
        );
      if (table && CF) strip2();
      lanes.forEach((lane: number) => {
        const sb = h('button', 'lc-stripb', { type: 'button', 'data-lc-pick': lane, 'aria-pressed': 'false', hidden: true }),
          dot = h('i', 'lc-dot'),
          sn = h('b', null, { text: String(lane + 1) }),
          sw = h('span', 'lc-stripw');
        sb.appendChild(dot);
        sb.appendChild(sn);
        sb.appendChild(sw);
        ui.stripBox.appendChild(sb);
        strip.push({ lane, sb, dot, sw });
        const cd: any = { lane, pad: {}, pops: {} }; // any: a card, its elements set by name below
        cd.who = h('span', 'lc-who');
        cd.car = h('span', 'lc-car muted');
        cd.ring = h('i', 'lc-ring');
        cd.tpct = h('b', 'lc-tpct');
        cd.tyre = h('button', 'lc-tyre', { type: 'button', 'data-lc-tyre': 1 }, [cd.ring, cd.tpct, h('span', 'lc-caret', { text: '▾' })]);
        cd.chips = h('div', 'lc-chips', { 'aria-live': 'polite' });
        cd.pads = h('div', 'lc-pads');
        ORDER.forEach(g => {
          const p: any = { cell: h('div', 'lc-pad', { 'data-pad': g, style: AdjustPad.styleOf(g), hidden: true }) }, // any: a pad, its elements set by name below
            step = vals[g][0],
            ap = amountsPop(g, vals[g]);
          p.minus = btn('lc-pm', '−', { 'data-pad-do': g, 'data-sign': -1, 'data-v': step });
          p.plus = btn('lc-pp', '+', { 'data-pad-do': g, 'data-sign': 1, 'data-v': step });
          p.val = btn('lc-val', '0', { 'data-lc-open': 'amt:' + g, 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
          Object.assign(p, { title: ap.title, now: ap.now, other: ap.other, step });
          p.cell.appendChild(h('div', 'lc-padl', { text: (LABEL as Record<string, string>)[g] }));
          p.cell.appendChild(h('div', 'lc-padrow', null, [p.minus, p.val, p.plus]));
          p.cell.appendChild(ap.pop);
          cd.pad[g] = p;
          cd.pops['amt:' + g] = { el: ap.pop, opener: p.val };
          cd.pads.appendChild(p.cell);
        });
        // the named penalties, the damage incidents and the failures: three buttons that open a pop-up
        cd.acts = h('div', 'lc-acts');
        cd.penB = btn('lc-act lc-act-pen', table ? 'Pen ▾' : 'Penalty ▾', {
          'data-lc-open': 'pen',
          'aria-haspopup': 'dialog',
          'aria-expanded': 'false',
          hidden: true
        });
        cd.dmgB = btn('lc-act lc-act-dmg', table ? 'Dmg ▾' : 'Damage ▾', {
          'data-lc-open': 'dmg',
          'aria-haspopup': 'dialog',
          'aria-expanded': 'false',
          hidden: true
        });
        cd.failB = btn('lc-act lc-act-fail', table ? 'Fail ▾' : 'Failure ▾', {
          'data-lc-open': 'fail',
          'aria-haspopup': 'dialog',
          'aria-expanded': 'false',
          hidden: true
        });
        cd.failClr = btn('lc-act lc-act-fail lc-act-clear', table ? 'Fix ✕' : 'Clear ✕', {
          'data-lc-failclear': 1,
          hidden: true,
          title: 'Clear the failure of this car'
        });
        // (2.5.2) Retire car (DNF), and Undo, where the page can send them (the Race Director page on a phone; the race screen has them on the card)
        cd.retB = btn('lc-act lc-act-ret', 'Retire', { 'data-lc-retire': 1, hidden: true, title: 'Take this car out of the race (DNF)' });
        cd.unretB = btn('lc-act lc-act-ret', 'Undo DNF', { 'data-lc-unretire': 1, hidden: true, title: 'Put this car back in the race' });
        cd.adjB = btn('lc-act lc-act-adj', 'Adjust ▾', {
          'data-lc-adjust': 1,
          'aria-expanded': 'false',
          hidden: true,
          title: 'Correct the race time or the laps of this car'
        });
        [cd.adjB, cd.penB, cd.dmgB, cd.failB, cd.failClr, cd.retB, cd.unretB].forEach(b => cd.acts.appendChild(b));
        cd.penTitle = h('strong');
        cd.penNow = h('span', 'lc-popnow muted');
        cd.penPend = h('p', 'lc-popnote muted');
        cd.penItems = [];
        const penList = h('div', 'lc-poplist');
        cd.penPop = h('div', 'lc-pop lc-acts-pop', { role: 'dialog', 'data-lc-pop': 'pen', hidden: true }, [
          h('div', 'lc-pophead', null, [cd.penTitle, cd.penNow]),
          h('p', 'lc-popnote muted', { text: 'A named penalty can add points, change the result, or require a pit stop.' }),
          penList,
          cd.penPend
        ]);
        cd.penList = penList;
        cd.dmgTitle = h('strong');
        cd.dmgNow = h('span', 'lc-popnow muted');
        cd.dmgItems = [];
        cd.dmgList = h('div', 'lc-poplist');
        cd.dmgPop = h('div', 'lc-pop lc-acts-pop', { role: 'dialog', 'data-lc-pop': 'dmg', hidden: true }, [
          h('div', 'lc-pophead', null, [cd.dmgTitle, cd.dmgNow]),
          cd.dmgList
        ]);
        cd.failTitle = h('strong');
        cd.failNow = h('span', 'lc-popnow muted');
        cd.failRadios = [];
        cd.failList = h('div', 'lc-poplist lc-radios', { role: 'radiogroup', 'aria-label': 'The failure to give' });
        cd.failGive = btn('lc-pb lc-give lc-failgive', 'Give', { 'data-lc-failgive': 1 });
        cd.failPop = h('div', 'lc-pop lc-acts-pop', { role: 'dialog', 'data-lc-pop': 'fail', hidden: true }, [
          h('div', 'lc-pophead', null, [cd.failTitle, cd.failNow]),
          cd.failList,
          h('div', 'lc-poprow', null, [cd.failGive])
        ]);
        [cd.penPop, cd.dmgPop, cd.failPop].forEach(p => cd.acts.appendChild(p)); // (the pop-ups hang under the row of buttons)
        cd.pops.pen = { el: cd.penPop, opener: cd.penB };
        cd.pops.dmg = { el: cd.dmgPop, opener: cd.dmgB };
        cd.pops.fail = { el: cd.failPop, opener: cd.failB };
        // Balance of Power: Hinder, Off, Auto (or Accept), Help
        cd.bopSub = h('span', 'lc-bopsub muted');
        cd.bopBtns = {};
        const seg = h('div', 'lc-seg', { role: 'group', 'aria-label': 'Balance of Power' });
        ['hinder', 'off', 'auto', 'accept', 'help'].forEach(k => {
          const b = btn('lc-segb', k[0].toUpperCase() + k.slice(1), { 'data-lc-bop': k, 'aria-pressed': 'false' });
          cd.bopBtns[k] = b;
          seg.appendChild(b);
        });
        cd.bop = h('div', 'lc-bop', { hidden: true }, [
          h('div', 'lc-padl', null, [h('span', null, { text: 'BALANCE OF POWER ' }), cd.bopSub]),
          seg
        ]);
        cd.num = h('span', 'lc-num', { text: String(lane + 1) });
        if (table && CarsM) {
          // (table mode) the car is its roundel: the number on the car's colour
          cd.num.className = 'lc-num lc-rnd';
          cd.num.innerHTML = CarsM.roundel(lane, o.color ? o.color(lane) : '');
        }
        if (table) {
          cd.pos = h('span', 'lc-pos', { text: '–' });
          cd.sLaps = h('span', 'lc-st lc-st-laps');
          cd.sLast = h('span', 'lc-st lc-st-last');
          cd.sBest = h('span', 'lc-st lc-st-best');
          cd.sGap = h('span', 'lc-st lc-st-gap');
          cd.sThr = h('span', 'lc-st lc-st-thr');
          cd.stats = h('div', 'lc-stats', null, [cd.sLaps, cd.sLast, cd.sBest, cd.sGap, cd.sThr]);
        }
        cd.el = h('section', 'lc-card', { 'data-lc-lane': lane, 'data-kind': 'ok', 'data-sel': 'false', hidden: true }, [
          table ? cd.pos : null,
          h('header', 'lc-head', null, [cd.num, cd.who, table ? (cd.cls = h('span', 'lc-cls', { hidden: true })) : null, cd.car, cd.tyre]),
          table ? cd.stats : null,
          cd.chips,
          cd.pads,
          cd.acts,
          cd.bop
        ]);
        ui.cardsBox.appendChild(cd.el);
        cards.push(cd);
      });
      ui.logBox = h('aside', 'lc-log', { 'aria-label': 'Log' }, [
        h('div', 'lc-loghead', null, [h('span', 'lc-padl', { text: 'LOG' }), ui.logCount]),
        ui.log
      ]);
      ui.root = h(
        'div',
        'lc',
        {
          'data-lc-root': 1,
          'data-n': lanes.length,
          ...(lanes.length > 8 ? { 'data-many': 1 } : {}), // (SlotForge Grid: more than 8 cars wrap into rows of readable cards)
          ...(table ? { 'data-table': 1 } : {}), // (...and on a screen wide enough they are the rows of a table)
          'data-log': drawer ? 'drawer' : 'docked',
          style: `--n:${lanes.length}`
        },
        [
          h('div', 'lc-bar', null, [
            h('strong', 'lc-title', { text: 'Race Director' }),
            ui.last,
            ui.undo,
            h('span', 'lc-sp'),
            ui.wx,
            ui.logBtn
          ]),
          ui.stripBox,
          h('div', 'lc-main', null, [ui.cardsBox, ui.logBox])
        ]
      );
      box.innerHTML = '';
      box.appendChild(ui.root);
      logKey = null;
    }

    // ---- (table mode) the Filter Strip (carfilter.ts): Show with live counts, the class chips, the search, the sort, the count and Clear ----
    const MAG =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
    function strip2() {
      const f = mem.filter!,
        st: Record<string, { b: HTMLButtonElement; n: HTMLElement }> = {};
      const changed = () => {
        // (what the person does in the strip applies at once, also with the mouse over the table)
        mem.cfForce = true;
        refresh();
      };
      const seg = h('span', 'cf-seg', { role: 'group', 'aria-label': 'Show' });
      CF!.STATES.forEach(([k, t]) => {
        const n = h('span', 'n', { text: '0' }),
          b = h('button', 'btn', { type: 'button', 'data-cf-st': k, 'aria-pressed': String(k === f.state) }, [
            h('span', null, { text: t }),
            n
          ]);
        st[k] = { b, n };
        seg.appendChild(b);
      });
      const q = h('input', null, {
        type: 'search',
        placeholder: 'Driver or car number',
        'aria-label': 'Find a driver or a car number',
        'data-cf-q': 1,
        autocomplete: 'off'
      });
      q.value = f.q;
      const mag = h('span', 'cf-mag', { 'aria-hidden': 'true' });
      mag.innerHTML = MAG;
      const field = h('span', 'cs-field', null, [mag, q, h('kbd', null, { text: '/', 'aria-hidden': 'true' })]);
      const sort = h('select', 'sel', { id: 'cf-sort-' + uid, 'data-cf-sort': 1 });
      CF!.SORTS.forEach(([k, t]) => {
        const op = h('option', null, { value: k, text: t });
        if (k === f.sort) op.selected = true;
        sort.appendChild(op);
      });
      const clsBox = h('span', 'cf-classes'),
        clsRow = h('span', 'cf-clsrow', { hidden: true }, [h('span', 'cf-lbl', { text: 'Class' }), clsBox, h('span', 'cf-sep')]),
        count = h('span', 'cf-count', { role: 'status' }),
        clear = btn('btn ghost sm', 'Clear', { 'data-cf-clear': 1, hidden: true });
      const box2 = h('div', 'cf', { role: 'search', 'aria-label': 'Find a car' }, [
        h('div', 'cf-row', null, [seg, h('span', 'cf-sp'), field]),
        h('div', 'cf-row', null, [
          clsRow,
          h('label', 'cf-lbl', { for: 'cf-sort-' + uid, text: 'Sort' }),
          sort,
          h('span', 'cf-sp'),
          count,
          clear
        ])
      ]);
      const empty = h('div', 'lc-empty', { hidden: true }, [
        h('span', null, { text: 'No car matches. ' }),
        btn('btn sm', 'Show all cars', { 'data-cf-clear': 1 })
      ]);
      ui.cf = { box: box2, st, q, sort, clsBox, clsRow, clsKey: '', count, clear, empty };
      ui.cardsBox.appendChild(box2);
      ui.cardsBox.appendChild(empty);
      // (the clicks of the strip come through click() below, as every click of the cards; its fields have their own handlers)
      clsBox.onchange = (ev: Event) => {
        const i = ev.target as HTMLInputElement,
          f = mem.filter!;
        f.classes = i.checked ? [...new Set([...f.classes, i.value])] : f.classes.filter(x => x !== i.value);
        changed();
      };
      sort.onchange = () => {
        mem.filter!.sort = sort.value;
        changed();
      };
      q.oninput = () => {
        mem.filter!.q = q.value;
        changed();
      };
      q.onkeydown = (ev: KeyboardEvent) => {
        const f = mem.filter!;
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          q.value = '';
          f.q = '';
          changed();
          q.blur();
        } else if (ev.key === 'Enter') {
          // one car found: it is picked (its row is marked and stays)
          ev.preventDefault();
          const v = lastView,
            facts = v ? v.rows.flatMap(r => (r.fact ? [r.fact] : [])) : [],
            lane = CF!.only(facts, f);
          if (lane !== null) {
            mem.pick = lane;
            mem.cfPick = lane;
            changed();
          }
        }
      };
    }
    function clearFilter() {
      const f = mem.filter!;
      f.state = 'all';
      f.classes = [];
      f.q = '';
      if (ui.cf) ui.cf.q.value = '';
      mem.cfForce = true;
      refresh();
    }
    // (table mode) the strip and the rows: which cars show, in which order. While the mouse is over the rows nothing moves or goes (only what
    // the person changes in the strip applies at once)
    function applyFilter(v: any) {
      // any: the view of the cards (as in lists below)
      const c = ui.cf;
      if (!c || !CF) return;
      const f = mem.filter!,
        facts = v.rows.filter((r: { show: boolean; fact?: unknown }) => r.show && r.fact).map((r: { fact: unknown }) => r.fact),
        n = CF.counts(facts);
      CF.STATES.forEach(([k]) => {
        const x = c.st[k];
        set(x.n, String(n[k]));
        flag(x.b, 'aria-pressed', k === f.state);
        x.b.classList.toggle('zero', !n[k]);
        x.b.hidden = k === 'lim' && !v.limits && f.state !== 'lim'; // (Limited only with car control on)
      });
      const cls = CF.classes(facts),
        ck = JSON.stringify(cls.map(x => [x.key, x.color, x.n]));
      if (ck !== c.clsKey) {
        c.clsKey = ck;
        c.clsBox.innerHTML = '';
        cls.forEach(x => {
          const i = h('input', null, { type: 'checkbox', value: x.key, 'aria-label': `Class ${x.name}` });
          i.value = x.key;
          i.checked = f.classes.includes(x.key);
          const l = h('label', 'clchip', { style: `--mc:${/^[#\w(),.%\s-]{1,40}$/.test(x.color) ? x.color : 'var(--muted)'}` }, [
            i,
            h('span', null, { text: x.name }),
            h('span', 'n', { text: String(x.n) })
          ]);
          c.clsBox.appendChild(l);
        });
      }
      // (a chosen class: its chip is filled in its colour)
      c.clsBox.querySelectorAll('.clchip').forEach((l: Element) => {
        const i = l.querySelector('input') as HTMLInputElement | null;
        l.classList.toggle('on', !!i && f.classes.includes(i.value));
      });
      c.clsRow.hidden = !cls.length;
      if (!cls.length && f.classes.length) f.classes = [];
      if (c.sort.value !== f.sort) c.sort.value = f.sort;
      const pick = mem.pop ? mem.pop.lane : (mem.cfPick ?? null);
      const hold = hovering() && !mem.cfForce;
      mem.cfForce = false;
      const res = CF.apply(facts, f, mem.cf!, o.now ? o.now() : when(), pick); // (a car that left the filter goes 3 s later on the screen's clock)
      set(c.count, CF.countText(res.count, res.total, res.on));
      c.box.classList.toggle('on', res.on);
      c.clear.hidden = !res.on;
      // (the strip sticks under the bars that stick at the top of the page: the race's control bar, Live Race's page bar)
      // (performance review) measured at most once a second: reading the bars' size after this update's changes laid the page out again on
      // every update, 16 times a second with 39 cars
      if (
        typeof getComputedStyle === 'function' &&
        typeof document !== 'undefined' &&
        document.querySelectorAll &&
        when() - stickyAt > 1000
      ) {
        stickyAt = when();
        let top = 0;
        document.querySelectorAll('.rc-bar, .lv-head').forEach((b: Element) => {
          const cs = getComputedStyle(b);
          if (cs.position === 'sticky' && (b as HTMLElement).offsetHeight)
            top = Math.max(top, (parseFloat(cs.top) || 0) + (b as HTMLElement).offsetHeight);
        });
        const want = top ? Math.ceil(top) + 'px' : '';
        if (c.box.style && c.box.style.top !== want) c.box.style.top = want;
      }
      if (hold && c.rows) {
        // (held: the rows stay as they were drawn last)
        c.rows.forEach((r: { lane: number; how: string }) => {
          const cd = cardOf(r.lane);
          if (cd && r.how === 'out') cd.el.hidden = true;
        });
        return;
      }
      c.rows = res.rows;
      res.rows.forEach((r: { lane: number; how: string }, k: number) => {
        const cd = cardOf(r.lane);
        if (!cd) return;
        if (r.how === 'out') cd.el.hidden = true;
        const order = String(k + 1);
        if (cd.el.style && cd.el.style.order !== order) cd.el.style.order = order;
        cd.el.classList.toggle('leaving', r.how === 'leaving');
        cd.el.classList.toggle('picked', r.how === 'pick');
        const fct = facts.find((x: { lane: number }) => x.lane === r.lane);
        if (fct) {
          const html = CF!.marked(fct.name, f.q);
          if (cd.whoHtml !== html) {
            cd.whoHtml = html;
            if (html.includes('<mark>')) cd.who.innerHTML = html;
            else {
              cd.who.textContent = '';
              set(cd.who, fct.name);
            }
          }
        }
      });
      c.empty.hidden = res.rows.some((r: { how: string }) => r.how !== 'out');
    }
    // the texts that name the driver (labels for a screen reader, the titles of the pop-ups)
    function names(cd: any, who: string) {
      // any: a card (as in draw)
      ORDER.forEach(g => {
        const p = cd.pad[g],
          u = AdjustPad.unitText(g, p.step);
        p.plus.setAttribute('aria-label', `Add ${u} to ${who}`);
        p.minus.setAttribute('aria-label', `Deduct ${u} from ${who}`);
        p.val.setAttribute('aria-label', `Other amounts of ${(TITLE as Record<string, string>)[g].toLowerCase()} for ${who}`);
        set(p.title, `${(TITLE as Record<string, string>)[g]} · ${who}`);
      });
      set(cd.penTitle, `Penalties · ${who}`);
      set(cd.dmgTitle, `Damage · ${who}`);
      set(cd.failTitle, `Failure · ${who}`);
      cd.tyre.setAttribute('aria-label', `Change the tyres of ${who}`);
      cd.penB.setAttribute('aria-label', `Named penalties for ${who}`);
      cd.dmgB.setAttribute('aria-label', `Damage incidents for ${who}`);
      cd.failB.setAttribute('aria-label', `Give ${who} a failure`);
      cd.failClr.setAttribute('aria-label', `Clear the failure of ${who}`);
      cd.adjB.setAttribute('aria-label', `Adjust the race time or the laps of ${who}`);
      cd.named = who;
    }
    // the lists in the pop-ups are made when the race gives them (the penalties of the system, the incidents, the failures): once
    function lists(v: any) {
      // any: the view of the cards (lanecards.ts view: a lane's row has its parts only when it is shown)
      cards.forEach(cd => {
        const pen = v.rows.find((r: { lane: number; pen?: unknown }) => r.lane === cd.lane && r.pen);
        if (pen && cd.penItems.length !== pen.pen.items.length) {
          cd.penList.innerHTML = '';
          cd.penItems = pen.pen.items.map(
            (x: { legacy: boolean; cost: number; points: number; effect: string; amount: number; name: string; ti: number }) => {
              const detail = x.legacy
                ? `−${x.cost}`
                : [
                    x.points ? `+${x.points} pt` : '',
                    x.effect === 'time'
                      ? `+${x.amount} s`
                      : x.effect === 'laps'
                        ? `−${x.amount} lap${x.amount === 1 ? '' : 's'}`
                        : x.effect === 'pit'
                          ? `pit ${x.amount} s`
                          : x.effect === 'slow'
                            ? `slow ${x.amount} lap${x.amount === 1 ? '' : 's'}`
                            : x.effect === 'drive'
                              ? 'drive-through'
                              : ''
                  ]
                    .filter(Boolean)
                    .join(' · ');
              const b = btn('lc-pb lc-penb', `${x.name}${detail ? ` (${detail})` : ''}`, {
                'data-lc-pen': x.ti,
                title: x.legacy ? `Costs ${x.cost} penalty points; has to be served in the pits` : 'Give this named penalty immediately'
              });
              cd.penList.appendChild(b);
              return b;
            }
          );
        }
        if (v.incidents.length && cd.dmgItems.length !== v.incidents.length) {
          cd.dmgList.innerHTML = '';
          cd.dmgItems = v.incidents.map((x: { name: string; points: number }) => {
            const b = btn('lc-pb lc-incb', x.name ? `${x.name} +${x.points}` : `+${x.points}`, {
              'data-lc-inc': x.points,
              'aria-label': `${x.name || 'Damage'}, ${x.points} damage ${x.points === 1 ? 'point' : 'points'}`
            });
            cd.dmgList.appendChild(b);
            return b;
          });
        }
        if (v.failures.length && cd.failRadios.length !== v.failures.length + 1) {
          cd.failList.innerHTML = '';
          cd.failRadios = [{ k: -1, name: 'At random', chance: '' }, ...v.failures].map((f, _i) => {
            const id = `lcf-${cd.lane}-${f.k}`,
              r = h('input', null, { type: 'radio', name: `lcf-${cd.lane}`, id, value: f.k, 'data-lc-failk': f.k });
            if (f.k === -1) r.checked = true;
            cd.failList.appendChild(
              h('label', 'lc-radio', { for: id }, [
                r,
                h('span', null, { text: f.name }),
                f.chance !== '' ? h('i', 'muted', { text: `${f.chance}%` }) : null
              ])
            );
            return r;
          });
        }
      });
    }

    function update() {
      if (AdjustPad.signature(S()) !== sig) draw();
      const eng = getE(),
        v: any = view(opts()); // any: the view (as in lists above)
      lastView = v;
      const sk = o.sessionKey ? o.sessionKey() : undefined;
      if (sk !== undefined && mem.session !== sk) {
        // (a new race: the Filter Strip starts at All)
        if (mem.session !== undefined && CF) {
          mem.filter = CF.fresh();
          mem.cf = CF.memory();
          mem.cfPick = null;
          if (ui.cf) ui.cf.q.value = '';
        }
        mem.session = sk;
      }
      const rk = o.raceKey ? o.raceKey() : '';
      if (mem.key !== rk) {
        mem.key = rk;
        mem.pick = null;
        mem.pop = null;
        mem.adj = {}; // (a new race or heat: Adjust starts closed)
        mem.cfPick = null;
        hist.clear();
      }
      const shown = v.rows.filter((r: { show: boolean }) => r.show);
      if (mem.pick === null || !shown.some((r: { lane: number }) => r.lane === mem.pick)) mem.pick = shown.length ? shown[0].lane : null;
      if (!v.racing) mem.pop = null; // (the controls are off: nothing stays open)
      lists(v);
      hist.settle((l: number, g: string) => AdjustPanel.valueOf(eng, l, g), when());
      set(ui.last, !v.racing ? 'The controls work while the race is running or paused.' : hist.line());
      ui.undo.disabled = !v.racing || !hist.canUndo();
      // the weather: the state buttons stand in the bar (the folder keeps the tyres of the cars)
      ui.wx.hidden = !v.wx.on;
      if (v.wx.on) {
        if (ui.wxBtns.length !== v.wx.buttons.length) {
          ui.wxSeg.innerHTML = '';
          ui.wxBtns = v.wx.buttons.map((b: { text: string; state: string }) => {
            const x = btn('lc-segb', b.text, { 'data-lc-wx': b.state, 'aria-pressed': 'false' });
            ui.wxSeg.appendChild(x);
            return x;
          });
        }
        v.wx.buttons.forEach((b: { text: string; disabled?: boolean; on?: boolean }, i: number) => {
          ui.wxBtns[i].disabled = !!b.disabled;
          flag(ui.wxBtns[i], 'aria-pressed', !!b.on);
          set(ui.wxBtns[i], b.text);
        });
        ui.wxSeg.setAttribute('title', v.wx.info);
      }
      cards.forEach(cd => {
        const r = v.rows.find((x: { lane: number }) => x.lane === cd.lane),
          sp = strip.find(x => x.lane === cd.lane)!;
        cd.el.hidden = !r.show;
        sp.sb.hidden = !r.show;
        if (!r.show) return;
        if (cd.stats && r.stats) {
          set(cd.pos, r.stats.pos ? String(r.stats.pos) : '–');
          set(cd.sLaps, r.stats.laps);
          set(cd.sLast, r.stats.last);
          set(cd.sBest, r.stats.best);
          set(cd.sGap, r.stats.gap);
          // (O11) the live trigger: the bar only when it changed (it changes about three times a second)
          const thr = r.stats.thr === undefined ? '' : DSm() ? DSm()!.barHtml(r.stats.thr) : '';
          if (cd.thrHtml !== thr) {
            cd.thrHtml = thr;
            cd.sThr.innerHTML = thr;
          }
          // the order of the race, but not while the mouse is over the table (the row under it does not move away). With the Filter Strip
          // (carfilter.ts) the strip sets the order
          const order = String(r.stats.pos || 99);
          if (!ui.cf && cd.el.style && cd.el.style.order !== order && !hovering()) cd.el.style.order = order;
        }
        if (cd.named !== r.who) names(cd, r.who);
        if (!ui.cf || !(cd.whoHtml || '').includes('<mark>')) set(cd.who, r.who); // (with a search, the strip writes the name with what it found marked)
        set(cd.car, r.car);
        set(sp.sw, r.who);
        flag(cd.el, 'data-kind', r.kind);
        // (table mode, a multiclass race) the car's class as a small tag in its colour, as in the Filter Strip's class chips
        if (cd.cls) {
          const f = r.fact as { cls: string; clsColor: string } | null,
            col = f && /^[#\w(),.%\s-]{1,40}$/.test(f.clsColor) ? f.clsColor : '';
          cd.cls.hidden = !(f && f.cls);
          set(cd.cls, f ? f.cls : '');
          if (cd.cls.style && cd.cls.style.getPropertyValue && cd.cls.style.getPropertyValue('--mc') !== col)
            cd.cls.style.setProperty('--mc', col);
        }
        flag(cd.el, 'data-sel', r.lane === mem.pick);
        flag(sp.sb, 'aria-pressed', r.lane === mem.pick);
        flag(sp.dot, 'data-kind', r.kind);
        // the tyre (every race except a Time Token Session)
        cd.tyre.hidden = o.tyre === false || !r.tyre;
        if (r.tyre) {
          set(cd.ring, r.tyre.code === 'INT' ? 'I' : r.tyre.code);
          if (cd.ring.style && cd.ring.style.borderColor !== r.tyre.color) cd.ring.style.borderColor = r.tyre.color;
          set(cd.tpct, r.tyre.pct);
          cd.tyre.setAttribute('title', `${r.tyre.name}. Opens Tyre Change.`);
        }
        const ck = JSON.stringify(r.chips);
        if (cd.chipKey !== ck) {
          cd.chipKey = ck;
          cd.chips.innerHTML = '';
          r.chips.forEach((x: { k: string; t: string }) => cd.chips.appendChild(h('span', `lc-chip lc-chip-${x.k}`, { text: x.t })));
        }
        ORDER.forEach(g => {
          const p = cd.pad[g],
            q = r.pads[g];
          p.cell.hidden = !q || (QUIET.includes(g) && !mem.adj![cd.lane] && Math.abs(q.n) < 0.0005);
          if (!q) return;
          set(p.val, q.text);
          p.minus.disabled = q.minusOff;
          p.plus.disabled = q.plusOff;
          p.val.disabled = !v.racing;
          set(p.now, `${q.text} now`);
        });
        // the buttons that open a pop-up
        cd.penB.hidden = !r.pen;
        if (r.pen) {
          cd.penB.disabled = r.pen.off;
          set(cd.penNow, `${r.points} points`);
          r.pen.items.forEach((x: { off: boolean }, i: number) => {
            if (cd.penItems[i]) cd.penItems[i].disabled = x.off;
          });
          set(cd.penPend, r.pen.pending.length ? `Not served yet: ${r.pen.pending.join(', ')}` : '');
        }
        cd.dmgB.hidden = !r.dmg;
        if (r.dmg) {
          cd.dmgB.disabled = !r.dmg.give;
          set(cd.dmgNow, r.dmg.note || r.dmg.chip);
          cd.dmgItems.forEach((b: HTMLButtonElement) => {
            b.disabled = !r.dmg.give;
          });
        }
        cd.failB.hidden = !r.fail || r.fail.clear;
        cd.failClr.hidden = !(r.fail && r.fail.clear);
        if (r.fail) {
          cd.failB.disabled = !r.fail.give;
          cd.failClr.disabled = !r.fail.clear;
          cd.failGive.disabled = !r.fail.give;
          cd.failRadios.forEach((x: HTMLInputElement) => {
            x.disabled = !r.fail.give;
          });
          set(cd.failNow, r.fail.note || r.fail.chip);
        }
        {
          const car = (getE()?.cars || []).find((c: SF.Car) => c.lane === cd.lane && !c.virtualRival),
            racing = ['running', 'paused'].includes(o.phase ? o.phase() : '') && getE()?.type === 'race'; // (Retire only in a race)
          cd.retB.hidden = !(send.retire && racing && car && !car.done && !car.dq);
          cd.unretB.hidden = !(send.unretire && racing && car && car.retiredBy === 'director');
        }
        const quiet = QUIET.some(g => r.pads[g]),
          adjOpen = !!mem.adj![cd.lane];
        cd.adjB.hidden = !quiet;
        if (quiet) {
          set(cd.adjB, table ? (adjOpen ? 'Adj ▴' : 'Adj ▾') : adjOpen ? 'Adjust ▴' : 'Adjust ▾');
          cd.adjB.setAttribute('aria-expanded', String(adjOpen));
        }
        cd.acts.hidden =
          cd.adjB.hidden && cd.penB.hidden && cd.dmgB.hidden && cd.failB.hidden && cd.failClr.hidden && cd.retB.hidden && cd.unretB.hidden;
        // Balance of Power
        cd.bop.hidden = !r.bop;
        if (r.bop) {
          set(cd.bopSub, [r.bop.now, r.bop.held ? 'held' : '', r.bop.to ? `→ ${r.bop.to}` : ''].filter(Boolean).join(' · '));
          ['hinder', 'off', 'auto', 'accept', 'help'].forEach(k => {
            const x = r.bop[k],
              b = cd.bopBtns[k];
            b.hidden = x.show === false;
            b.disabled = !!x.disabled;
            set(b, x.text);
            flag(b, 'aria-pressed', !!x.on);
          });
        }
      });
      if (table) flag(ui.root, 'data-pads', padsWidth(v) ? '1' : '0'); // (no pads in this race: the column has no name either)
      if (table) flag(ui.root, 'data-thr', v.thr ? '1' : '0'); // (O11: a Carrera race has no Trigger column)
      if (table) applyFilter(v);
      // the log
      if (v.log !== logKey) {
        logKey = v.log;
        ui.log.innerHTML = v.log;
        set(ui.logCount, `${(v.log.match(/<li>/g) || []).length} entries`);
      }
      applyPop();
      const open = !!mem.log;
      ui.root.setAttribute('data-logopen', String(open));
      flag(ui.logBtn, 'aria-expanded', open);
      set(ui.logBtn, `Log (${(v.log.match(/<li>/g) || []).length}) ${open ? '▾' : '▸'}`);
    }
    // (table mode) is the mouse over the rows? Then the order waits (a pop-up that is open waits too)
    function hovering() {
      const b = ui && ui.cardsBox;
      try {
        const sp = ui && ui.cf ? ui.cf.box : null; // (the Filter Strip is not the rows)
        return !!mem.pop || !!(b && b.matches && b.matches(':hover') && !(sp && sp.matches(':hover')));
      } catch {
        return false;
      }
    }
    // the width of the pads column of the table: the pads that are always shown (penalty points, damage), as many as the race has
    function padsWidth(v: { groups: string[] }) {
      const n = v.groups.filter(g => !QUIET.includes(g)).length;
      return n ? n * 96 + (n - 1) * 4 : 0;
    }
    // which pop-up is open (one at a time, on one lane)
    function applyPop() {
      cards.forEach(cd => {
        let any = false;
        Object.keys(cd.pops).forEach(k => {
          const p = cd.pops[k],
            open = !!mem.pop && mem.pop.lane === cd.lane && mem.pop.key === k;
          p.el.hidden = !open;
          flag(p.opener, 'aria-expanded', open);
          any = any || open;
        });
        flag(cd.el, 'data-pop', any);
      });
    }
    const closePop = () => {
      if (mem.pop) {
        mem.pop = null;
        applyPop();
      }
    };
    const laneOf = (el: HTMLElement) => {
      const c = el.closest ? el.closest('[data-lc-lane]') : null;
      return c ? Number(c.dataset.lcLane) : null;
    };
    const unfocus = (b: HTMLElement | null | undefined) => {
      if (b && b.blur) b.blur();
    }; // (so Space and the number keys of the race go on working)

    function press(b: HTMLButtonElement) {
      const lane = laneOf(b),
        pop = b.closest('[data-lc-pop]');
      if (b.disabled || lane === null) return;
      const eng = getE(),
        car = eng.cars.find((c: SF.Car) => c.lane === lane),
        r = AdjustPad.read(b, pop || undefined);
      if (!r || !car) return;
      hist.push({
        lane,
        group: r.group,
        amount: r.amount,
        text: AdjustPad.describe(r.group, r.amount, car.driverName!),
        before: AdjustPanel.valueOf(eng, lane, r.group),
        at: when()
      });
      if (send.pad) send.pad(r.group, lane, r.amount);
      unfocus(b);
      refresh();
    }
    // a click somewhere in the cards (t: the element that was clicked)
    function click(t: HTMLElement | null) {
      if (!t || !t.closest) return;
      let b;
      // (table mode) the Filter Strip: a state, Clear, Show all cars
      if ((b = t.closest('[data-cf-st]'))) {
        if (mem.filter) mem.filter.state = b.dataset.cfSt || 'all';
        mem.cfForce = true;
        unfocus(b);
        return refresh();
      }
      if ((b = t.closest('[data-cf-clear]'))) {
        unfocus(b);
        return clearFilter();
      }
      if ((b = t.closest('[data-lc-pick]'))) {
        mem.pick = Number(b.dataset.lcPick);
        mem.pop = null;
        return refresh();
      }
      if ((b = t.closest('[data-lc-undo]'))) {
        if (!b.disabled && hist.canUndo()) {
          const u = hist.undo();
          if (u && send.pad) send.pad(u.group, u.lane, u.amount);
        }
        unfocus(b);
        return refresh();
      }
      if ((b = t.closest('[data-lc-adjust]'))) {
        const lane = laneOf(b);
        if (lane !== null) mem.adj![lane] = !mem.adj![lane];
        unfocus(b);
        return refresh();
      }
      if ((b = t.closest('[data-lc-logbtn]'))) {
        mem.log = !mem.log;
        unfocus(b);
        return refresh();
      }
      if ((b = t.closest('[data-lc-wx]'))) {
        if (!b.disabled && send.weather) send.weather(b.dataset.lcWx);
        unfocus(b);
        return refresh();
      }
      if ((b = t.closest('[data-lc-tyre]'))) {
        const lane = laneOf(b);
        closePop();
        unfocus(b);
        if (o.openTyre) o.openTyre(lane);
        else reveal(typeof document !== 'undefined' ? document : null, 'tyre');
        return;
      }
      if ((b = t.closest('[data-lc-open]'))) {
        if (b.disabled) return;
        const lane = laneOf(b),
          k = b.dataset.lcOpen,
          same = mem.pop && mem.pop.lane === lane && mem.pop.key === k;
        mem.pop = same ? null : { lane, key: k };
        unfocus(b);
        return applyPop();
      }
      if ((b = t.closest('[data-pad-do]'))) return press(b);
      if ((b = t.closest('[data-lc-pen]'))) {
        if (!b.disabled && send.assign) send.assign(laneOf(b), Number(b.dataset.lcPen));
        closePop();
        unfocus(b);
        return refresh();
      }
      if ((b = t.closest('[data-lc-inc]'))) {
        if (!b.disabled && send.damage) send.damage(laneOf(b), Number(b.dataset.lcInc));
        closePop();
        unfocus(b);
        return refresh();
      }
      if ((b = t.closest('[data-lc-failgive]'))) {
        const cd = cardOf(laneOf(b)),
          sel = cd && cd.failRadios.find((x: HTMLInputElement) => x.checked);
        if (!b.disabled && cd && send.failure) send.failure(cd.lane, sel ? Number(sel.value) : -1);
        closePop();
        unfocus(b);
        return refresh();
      }
      if ((b = t.closest('[data-lc-retire]'))) {
        const lane = laneOf(b),
          car = (getE()?.cars || []).find((c: SF.Car) => c.lane === lane);
        if (b.disabled || !send.retire || !car) return;
        unfocus(b);
        const laps = Array.isArray(car.laps) ? car.laps.length : 0;
        Promise.resolve(
          typeof Dialog === 'undefined' ||
            Dialog.confirm(
              `${car.driverName || 'Car ' + (lane! + 1)} is out of the race with the laps so far, listed as DNF (about ${laps} lap${laps === 1 ? '' : 's'}). The race no longer waits for this car.`,
              { title: `Retire car ${lane! + 1}?`, ok: 'Retire car', cancel: 'Keep it racing', danger: true }
            )
        ).then(yes => {
          if (yes) send.retire!(lane);
          refresh();
        });
        return;
      }
      if ((b = t.closest('[data-lc-unretire]'))) {
        if (!b.disabled && send.unretire) send.unretire(laneOf(b));
        unfocus(b);
        return refresh();
      }
      if ((b = t.closest('[data-lc-failclear]'))) {
        if (!b.disabled && send.failureClear) send.failureClear(laneOf(b));
        unfocus(b);
        return refresh();
      }
      if ((b = t.closest('[data-lc-bop]'))) {
        if (!b.disabled && send.bop) send.bop(laneOf(b), b.dataset.lcBop);
        unfocus(b);
        return refresh();
      }
      if (!t.closest('[data-lc-pop]')) closePop(); // (a click anywhere else on the cards closes the pop-up)
    }
    // Escape closes the pop-up; Enter in the field "other" gives that amount
    function key(ev: KeyboardEvent) {
      if (!ev || !ev.target) return;
      if (ev.key === 'Escape' && mem.pop) {
        const opener = (cardOf(mem.pop.lane).pops[mem.pop.key] || {}).opener;
        closePop();
        if (opener && opener.focus) opener.focus();
        if (ev.stopPropagation) ev.stopPropagation();
        return;
      }
      if (ev.key === 'Enter' && (ev.target as HTMLElement).dataset && (ev.target as HTMLElement).dataset.padOther) {
        const pop = (ev.target as HTMLElement).closest('[data-lc-pop]'),
          give = pop && pop.querySelector ? pop.querySelector('[data-pad-do][data-other][data-sign="1"]') : null;
        if (give) {
          if (ev.preventDefault) ev.preventDefault();
          press(give);
        }
      }
    }
    // a click outside the cards closes the pop-up too (the listener goes by itself when the cards are not on the page any more)
    // (and Escape does too, wherever the focus is: a button that was pressed has let go of it, so the keys of the race keep working)
    let outside: ((ev: MouseEvent) => void) | null = null,
      escape: ((ev: KeyboardEvent) => void) | null = null;
    if (typeof document !== 'undefined' && document.addEventListener) {
      outside = (ev: MouseEvent) => {
        if (box.isConnected === false) return off();
        if (mem.pop && ev.target && box.contains && !box.contains(ev.target as Node)) closePop();
      };
      escape = (ev: KeyboardEvent) => {
        if (box.isConnected === false) return off();
        if (ev && ev.key === 'Escape' && mem.pop) closePop();
        // (table mode) / puts the cursor in the Filter Strip's search, unless the person is typing somewhere
        const tg = ev && (ev.target as HTMLElement | null);
        if (
          ev &&
          ev.key === '/' &&
          ui &&
          ui.cf &&
          !ev.ctrlKey &&
          !ev.metaKey &&
          !ev.altKey &&
          !(tg && /^(INPUT|SELECT|TEXTAREA)$/.test(tg.tagName)) &&
          !(tg && tg.isContentEditable) &&
          ui.cf.box.offsetParent !== null
        ) {
          ev.preventDefault();
          ui.cf.q.focus();
        }
      };
      document.addEventListener('click', outside, true);
      document.addEventListener('keydown', escape);
    }
    function off() {
      if (typeof document !== 'undefined' && document.removeEventListener) {
        if (outside) document.removeEventListener('click', outside, true);
        if (escape) document.removeEventListener('keydown', escape);
      }
      outside = null;
      escape = null;
    }

    draw();
    if (o.bind !== false) {
      box.onclick = (ev: MouseEvent) => click(ev.target as HTMLElement);
    }
    box.onkeydown = key;
    return { update, click, key, draw, view: () => lastView, usable: () => view(opts()).usable, memory: mem, off };
  }

  // open a folder of the page and bring it into view (the tyre button of a card opens Tyre Change)
  function reveal(root: ParentNode | null, id: string) {
    if (!root || !root.querySelector) return false;
    const f = root.querySelector(`details[data-dirf="${id}"]`);
    if (!f) return false;
    f.open = true;
    if (f.scrollIntoView) f.scrollIntoView({ block: 'nearest' });
    return true;
  }

  return { on, view, build, reveal, valueText, padOff, ORDER, DRAWER_FROM, TABLE_FROM };
})();
