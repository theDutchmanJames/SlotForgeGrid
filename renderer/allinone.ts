// Read-only compositions: shared presentation for editor samples and every timing viewer.
// Values come from Timing's existing fields and the engine's public views; no race rules live here.
const AllInOneLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const E = typeof module !== 'undefined' ? require!('./engine.js') : root.RaceEngine;
  const Tw = typeof module !== 'undefined' ? require!('./tyrewear.js') : root.TyreWear;
  const Ps = typeof module !== 'undefined' ? require!('./pushsave.js') : root.PushSave;
  const Sw = typeof module !== 'undefined' ? require!('./strategywidgets.js') : root.StrategyWidgets;
  // (1.1.2) the sector times from the Carrera Check Lanes (sectortimes.ts: c.splits, the colours, what a car shows)
  const Sec = (): typeof SectorTimesLib | null => (typeof module !== 'undefined' ? require!('./sectortimes.js') : root.SectorTimes) || null;
  const esc = (v: string | number | null | undefined) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const DEFINITIONS: [string, string, number, number, string[]][] = [
    ['aiolane', 'Car Card', 340, 175, ['avatar', 'car']],
    ['aiotiming', 'Timing Bar', 440, 145, ['last']],
    ['aiodriver', 'Driver Dashboard', 450, 360, ['avatar', 'car', 'last', 'history', 'stint']],
    ['aiopit', 'Pit & Service Card', 360, 310, ['repairs', 'penalties', 'mandatory']],
    ['aiorace', 'Race Overview', 620, 185, ['tags', 'track', 'weather', 'leader', 'fastest', 'progress']],
    ['aiostrategy', 'Strategy Card', 380, 260, ['multipliers']],
    // (2026-12) two drivers and the gap between them: who is closing, a tug-of-war bar in their lane colours
    ['aiohead', 'Head to Head', 620, 130, ['avatar', 'trend', 'catch']],
    // (1.1.2, from SlotForge Timing 2.10.0) sector times from the Carrera Check Lanes: the lap a car drives, its best sectors, every car
    ['aiosectors', 'Sector Bar', 440, 170, ['sectorwho', 'sectorlast']],
    ['aiobestsectors', 'Best Sectors', 420, 230, ['sectorwho']],
    ['aiosectortower', 'Sector Tower', 560, 400, ['sectorlap']]
  ];
  // (the cards about one car that show sector times; the Sector Tower is about every car)
  const SECTOR_CAR = ['aiosectors', 'aiobestsectors'];
  // (1.1.3) the car slot a card about one car shows: its own, or for a sector card set to follow the leader, the leader's (null: its own)
  function followLane(w: { type: string; lane?: number | null; opt?: SF.WidgetOptions | null }, S: any): number | null {
    // any: the widgets' drawing state (its standings, best first)
    if (!SECTOR_CAR.includes(w.type) || w.opt?.follow !== 'leader' || !S || typeof S.standings !== 'function') return null;
    const lead = (S.standings() || [])[0]?.car;
    return lead && Number.isInteger(lead.lane) && !lead.virtual ? lead.lane : null;
  }
  const TYPES = new Set(DEFINITIONS.map(x => x[0]));
  const LABELS = {
    avatar: 'Driver avatar',
    car: 'Slotcar description',
    gap: 'Gap to leader',
    last: 'Last and average lap',
    fuel: 'Fuel',
    tyres: 'Tyre condition',
    pace: 'Push & Save',
    repairs: 'Repair status',
    penalties: 'Pit penalties',
    mandatory: 'Mandatory stops',
    track: 'Track name',
    weather: 'Weather',
    leader: 'Race leader',
    multipliers: 'Consumption multipliers (not on a small or narrow card)',
    total: 'Total time (including penalties)',
    points: 'Championship / heat points',
    trend: 'Who is closing, and how fast',
    tags: 'Session type and heat',
    fastest: 'Fastest lap of the race',
    progress: 'Race progress (every car)',
    history: 'Last 5 laps as coloured bars (purple fastest, green personal best, yellow slower)',
    stint: 'The next driver swap (Endurance Race)',
    catch: 'Laps until the car behind catches up (while it is closing)',
    sectorwho: 'Car and driver',
    sectorlast: 'Last lap and its gap to the best lap',
    ideal: 'Ideal lap (the best sectors added up) and the time still to find',
    sectorlap: 'Last lap of every car'
  };
  function defaults(preset: string) {
    const compact = preset === 'compact',
      detailed = preset === 'detailed';
    return Object.fromEntries(
      Object.keys(LABELS).map(k => [
        k,
        k === 'history'
          ? false
          : k === 'stint'
            ? true
            : ['last', 'points'].includes(k)
              ? detailed
              : ['penalties', 'gap', 'leader', 'trend', 'progress', 'catch'].includes(k)
                ? true
                : !compact
      ])
    );
  }
  function clean(opt: any = {}) {
    // any: a widget's options (SF.WidgetOptions) or nothing, each checked here against its own list
    opt = opt || {};
    const preset = ['compact', 'standard', 'detailed'].includes(opt.preset) ? opt.preset : 'standard',
      d = defaults(preset);
    return {
      ...d,
      ...Object.fromEntries(
        Object.keys(d)
          .filter(k => typeof opt[k] === 'boolean')
          .map(k => [k, opt[k]])
      ),
      preset,
      iconLayout: ['left', 'above', 'none'].includes(opt.iconLayout) ? opt.iconLayout : 'left',
      arrangement: ['auto', 'wide', 'stacked', 'compact'].includes(opt.arrangement) ? opt.arrangement : 'auto',
      gapTo: opt.gapTo === 'ahead' ? 'ahead' : 'leader',
      // (Head to Head: the fight for P1, P2 or P3 (that place and the one behind), or two cars of your own)
      pair: ['p1', 'p2', 'p3', 'lanes'].includes(opt.pair) ? opt.pair : 'p1',
      laneA: lane(opt.laneA, 1),
      laneB: lane(opt.laneB, 2),
      // (1.1.3: the Sector Bar and Best Sectors follow their own car, or whoever leads the race)
      follow: opt.follow === 'leader' ? 'leader' : 'lane'
    };
  }
  const CarsM = (typeof module !== 'undefined' ? require!('./cars.js') : root.Cars) as typeof CarsLib,
    MAX_CARS = CarsM.MAX_CARS;
  const lane = (v: unknown, fallback: number) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= MAX_CARS ? n : fallback;
  };
  function options(type: string) {
    const d = DEFINITIONS.find(x => x[0] === type);
    return [
      {
        key: 'preset',
        label: 'Detail preset',
        type: 'select',
        default: 'standard',
        choices: [
          ['compact', 'Compact'],
          ['standard', 'Standard'],
          ['detailed', 'Detailed']
        ],
        rerender: true,
        hint: 'Applies a set of optional fields. You can adjust each field below.'
      },
      {
        key: 'arrangement',
        label: 'Arrangement',
        type: 'select',
        default: 'auto',
        choices: [
          ['auto', 'Automatic (follows widget width)'],
          ['wide', 'Wide'],
          ['stacked', 'Stacked'],
          ['compact', 'Compact']
        ]
      },
      ...(['aiolane', 'aiodriver'].includes(type)
        ? [
            {
              key: 'iconLayout',
              label: 'Identity arrangement',
              type: 'select',
              default: 'left',
              choices: [
                ['left', 'Avatar beside name'],
                ['above', 'Avatar above name'],
                ['none', 'Text only (keep position)']
              ],
              hint: 'Uses the existing Driver avatar switch. Text-only hides the picture but keeps the driver and position.'
            }
          ]
        : []),
      ...(type === 'aiohead'
        ? [
            {
              key: 'pair',
              label: 'Who',
              type: 'select',
              default: 'p1',
              choices: [
                ['p1', 'The fight for P1 (the leader and second)'],
                ['p2', 'The fight for P2'],
                ['p3', 'The fight for P3'],
                ['lanes', 'Two cars'] // (the value stays 'lanes': saved layouts keep it)
              ],
              rerender: true
            },
            { key: 'laneA', label: 'First car', type: 'number', default: 1, min: 1, max: MAX_CARS, step: 1 },
            { key: 'laneB', label: 'Second car', type: 'number', default: 2, min: 1, max: MAX_CARS, step: 1 }
          ]
        : []),
      ...(SECTOR_CAR.includes(type)
        ? [
            {
              key: 'follow',
              label: 'Follows',
              type: 'select',
              default: 'lane',
              choices: [
                ['lane', 'Its own car'],
                ['leader', 'Race leader']
              ],
              hint: 'Race leader: the card changes car when the lead changes.'
            }
          ]
        : []),
      ...(SLOTS[type] || []).map(([key, label, own]) => ({
        key,
        label,
        type: 'select',
        default: own,
        defaultOf: (raw: SF.WidgetOptions) => cellsOf(type, raw)[key],
        choices: CHOICES
      })),
      ...d![4].map((key: string) => ({
        key,
        label: (LABELS as Record<string, string>)[key],
        type: 'checkbox',
        default: defaults('standard')[key],
        defaultOf: (raw: SF.WidgetOptions) => (clean(raw) as Record<string, unknown>)[key]
      })),
      {
        key: 'sizeNote',
        type: 'note',
        label:
          'Every value is as large as its part of the card allows: fewer values are larger values. Car colour, stripe, radius and border use the normal widget controls.'
      }
    ];
  }
  function applyPreset(opt: SF.WidgetOptions, preset: string) {
    // (the values too: the preset says which the card shows, until one is chosen again)
    const kept = Object.fromEntries(Object.entries(opt || {}).filter(([k]) => !/^cell\d$/.test(k)));
    return { ...kept, preset, ...defaults(preset) };
  }
  const available = (e: SF.Race, k: string, fallback: unknown) => (e.systemEnabled ? e.systemEnabled(k) : !!fallback);
  const fmt = (n: unknown) => (Number.isFinite(n) ? E.fmtTime(n) : '—');
  function read(type: string, c: SF.Car | null | undefined, S: any, helpers: any) {
    // any: the widgets' drawing state (widgets.ts S: the race and when it is); any: the values the widget worked out already, which the card's values are built on field by field
    const e = S.eng,
      t = e.status === 'paused' ? e.pausedAt : e.status === 'finished' ? e.endAt : S.now,
      keys: string[] = helpers?.keys || [],
      asks = (...k: string[]) => k.some(x => keys.includes(x));
    if (type === 'aiohead') return head(e, S, helpers || {});
    if (type === 'aiosectortower') return tower(e, t, helpers || {});
    const m = {
      ...helpers,
      lane: c ? c.lane + 1 : null,
      name: c?.driverName || '—',
      car: c?.carName || '',
      status: c?.dq
        ? 'Disqualified'
        : c?.retired
          ? 'Retired'
          : c?.done || (c && (e.status === 'finished' || helpers?.final))
            ? 'Finished'
            : e.status === 'ready'
              ? 'Ready'
              : e.status === 'paused'
                ? 'Paused'
                : c?.blockAt != null
                  ? 'In pits'
                  : 'On track'
    };
    if (!c) return m;
    const i = e.cars.indexOf(c),
      physical = i >= 0 && !c.virtual;
    m.inPits = c.blockAt != null && e.status !== 'ready';
    m.laps = c.virtual ? c.lapsAll : e.lapsOf ? e.lapsOf(c) : c.laps.length;
    m.togo = m.limit > 0 ? (c.done && e.leadInMs != null ? 0 : Math.max(0, m.limit - m.laps)) : null;
    m.best = fmt(c.best);
    // (the fastest legal lap of the race: the theme marks it)
    // (a virtual rival and a disqualified car do not count)
    const bests = e.cars
      .filter((x: SF.Car) => !x.virtual && !x.dq)
      .map((x: SF.Car) => x.best)
      .filter((x: number) => Number.isFinite(x) && x > 0);
    m.fast = !c.virtual && !c.dq && c.best != null && Number.isFinite(c.best) && c.best > 0 && c.best === Math.min(...bests);
    const a = E.averageLaps(c);
    m.average = a.length ? fmt(a.reduce((n: number, x: number) => n + x, 0) / a.length) : '—';
    m.last = c.laps.length ? fmt(c.laps[c.laps.length - 1]) : '—';
    // (2026-12) the last five laps, each coloured as on a Grand Prix timing screen: purple the fastest of the race, green the car's own best,
    // yellow slower (oldest first)
    const fastest = bests.length ? Math.min(...bests) : Infinity;
    m.history = c.laps
      .slice(-5)
      .map((x: number) =>
        !Number.isFinite(x)
          ? 'none'
          : Number.isFinite(fastest) && x <= fastest
            ? 'purple'
            : c.best != null && x <= c.best
              ? 'green'
              : 'yellow'
      );
    if (SECTOR_CAR.includes(type) || asks('ideal', 'tofind')) {
      m.sec = Sec()?.view(c, e.cars, t) || null;
      // (a car that has not crossed the line yet, in a race that has sector times: its sectors are there, without a time)
      const n = m.sec ? 0 : Math.max(0, ...e.cars.map((x: SF.Car) => x.splits?.n || 0));
      if (n > 0) {
        const none = Array.from({ length: n }, () => ({ ms: null, kind: 'none' }));
        m.sec = { n, now: none, best: none, last: null, ideal: null, bestLap: null };
      }
      if (!m.sec) m.secNone = Sec()?.noneOn(e.cfg?.device) || null; // (a device without sectors: the card and its ideal lap say so)
      m.lastKind = !c.laps.length || !Number.isFinite(c.laps[c.laps.length - 1]) ? 'none' : m.history[m.history.length - 1] || 'none';
      const last = c.laps.length ? c.laps[c.laps.length - 1] : NaN;
      m.lastGap = Number.isFinite(last) && c.best != null && Number.isFinite(c.best) ? last - c.best : null;
    }
    if (
      !['aiodriver', 'aiopit', 'aiostrategy'].includes(type) &&
      !asks('fuel', 'fuellaps', 'tyres', 'tyrelaps', 'pace', 'penalty', 'stint')
    )
      return m;
    // (2026-12) the stint at the wheel and the next swap, in an Endurance Race
    if ((type === 'aiodriver' || asks('stint')) && physical && c.en && e.endurance && e.enLook) {
      const l = e.enLook(i, t),
        En = root.Endurance || (typeof module !== 'undefined' ? require!('./endurance.js') : null);
      if (l && En) m.stintInfo = { time: En.clock(l.stintMs), chip: En.chipOf(e.endurance, l).text };
    }
    const tw = physical && available(e, 'tyrewear', e.tyrewear) ? Tw.view(e, [c.lane], t).rows[0] : null;
    m.fuel = { value: 'Off', percent: null };
    if (physical && available(e, 'fuel', e.fuel?.on)) {
      const tank = e.tankOf ? e.tankOf(i) : e.fuel.tank,
        v = e.fuelOf(i, t),
        pct = tank > 0 && Number.isFinite(v) ? Math.max(0, Math.min(100, (v / tank) * 100)) : null;
      m.fuel = { value: pct === null ? '—' : Math.round(pct) + '%', percent: pct };
    }
    m.tyres = tw
      ? {
          value: tw.shown + '%',
          percent: tw.shown,
          color: tw.color,
          name: tw.tyre,
          left: tw.leftText,
          lapsLeft: tw.lapsLeft,
          level: tw.level,
          none: tw.setsTotal === 0, // (no tyres left to fit)
          fitting: tw.fitting,
          note: Tw.withTyres(e.cfg.tyrewear?.tyres || e.tyrewear.tyres).stateOf(tw).text
        }
      : { value: 'Off', percent: null, name: 'Tyres', left: 'Off' };
    const ps = physical && available(e, 'pushsave', e.pushSave) ? e.psInfo(c) : null;
    m.pace = ps
      ? {
          value: Ps.kindText(ps.kind),
          kind: ps.kind,
          note: Number.isFinite(ps.p) ? Ps.pctText(ps.p) + ' pace' : Ps.whyText(ps.why),
          fuel: ps.fuel,
          tyres: ps.tyres
        }
      : { value: 'Off', kind: 'off', note: '' };
    m.range =
      physical && available(e, 'fuel', e.fuel?.on) ? Sw.read('fuelrange', c, { ...S, now: t }) : { value: 'Off', note: 'Fuel system off' };
    // (the range in laps, as a number: what the bars and the advice are worked out with)
    const range = /^≈\s*([\d.]+)/.exec(m.range.value);
    m.range = { ...m.range, laps: range ? Number(range[1]) : null };
    if (type === 'aiopit' || asks('penalty'))
      m.penalty = physical ? Sw.read('penaltyserve', c, { ...S, now: t }) : { value: '—', note: '' };
    if (type === 'aiopit') {
      const held = physical && e.pitControl && ['auto', 'manual'].includes(e.pitControl.mode);
      const elapsed = physical ? e.pitTime(i, t) : null;
      m.service = held
        ? Sw.read('servicestop', c, { ...S, now: t })
        : {
            // (a stop that has just begun has no time of its own yet: not the last stop's)
            value: elapsed && (elapsed.live || c.blockAt == null) ? Sw.clock(elapsed.ms) : '—',
            note: c.blockAt != null ? 'Pit time elapsed · ends when the car leaves the pit lane' : 'Not in pits'
          };
      m.serviceLabel = held ? 'Service stop' : 'Pit time elapsed';
      m.serving = !!(held && c.pitHold && !c.done);
      m.mandatory = tw?.mand ? Tw.withTyres(e.tyrewear.tyres).mandStateText(tw.mand) : 'Off';
    }
    return m;
  }
  // Head to Head: the two cars (helpers.pair, chosen by the timing screen), their places, the gap between them (in time, or in laps when one
  // is laps behind) and the trend over their last three clean laps
  function head(e: SF.Race, S: any, h: any) {
    // any: the widgets' drawing state, as read(); any: what the timing screen worked out (pair, avatars, colours, label, limit)
    const pair: (SF.Car | null)[] = Array.isArray(h.pair) ? h.pair : [];
    // (a car's gap to the leader in seconds: '+9.123' or '+1:02.345'; the leader 0; 'Out', 'DQ' as they are; nothing before its first lap)
    const gapOf = (c: SF.Car) => {
      const row = S.rowOf?.(c) || {};
      if (row.pos === 1) return 0;
      const g = String(row.gap || ''),
        t = /^\+(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(g);
      return t ? Number(t[1] || 0) * 60 + Number(t[2]) : g || null;
    };
    const lapsOf = (c: SF.Car) => (e.lapsOf ? e.lapsOf(c) : c.laps.length);
    const avg = (c: SF.Car) => {
      const a = E.averageLaps(c).slice(-3);
      return a.length ? a.reduce((n: number, x: number) => n + x, 0) / a.length : NaN;
    };
    const side = (c: SF.Car | null, i: number) =>
      c
        ? {
            lane: c.lane + 1,
            name: c.driverName || '—',
            position: S.rowOf?.(c)?.pos ?? null,
            best: fmt(c.best),
            avatarHtml: h.avatars?.[i] || '',
            colour: h.colours?.[i] || ''
          }
        : { lane: null, name: '—', position: null, best: '—', avatarHtml: '', colour: h.colours?.[i] || '' };
    let [a, b] = pair;
    if (a && b && a === b) b = null; // (the same lane twice: one driver, no fight)
    // (the one ahead on the left)
    if (a && b && (S.rowOf?.(b)?.pos ?? 99) < (S.rowOf?.(a)?.pos ?? 99)) [a, b] = [b, a];
    const m: any = {
      head: true,
      label: h.label || 'Head to head',
      limit: h.limit || 0,
      laps: a ? lapsOf(a) : null
    };
    // any: the card's values, read field by field by html()
    m.sides = [side(a ?? null, 0), side(b ?? null, 1)];
    m.gap = '—';
    m.at = 50;
    m.trend = '';
    if (a && b) {
      const ga = gapOf(a),
        gb = gapOf(b),
        down = e.type !== 'race' ? 0 : typeof h.downOf === 'function' ? h.downOf(b) - h.downOf(a) : lapsOf(a) - lapsOf(b);
      if (down > 0) {
        // (in a race, a car laps behind: the gap in laps)
        m.gap = `${down} ${down === 1 ? 'lap' : 'laps'}`;
        m.at = 90;
      } else if (typeof ga === 'number' && typeof gb === 'number') {
        const d = Math.max(0, gb - ga);
        m.gap = d.toFixed(3);
        m.at = 50 + Math.min(40, d * 8);
      } else if (typeof gb === 'string' && /^(Out|DQ)$/.test(gb)) {
        m.gap = gb;
        m.at = 90;
      }
      const pa = avg(a),
        pb = avg(b);
      if (Number.isFinite(pa) && Number.isFinite(pb)) {
        const d = (pb - pa) / 1000;
        m.trend =
          Math.abs(d) < 0.005
            ? 'Holding station'
            : d < 0
              ? `${b.driverName || 'The car behind'} closing, ${Math.abs(d).toFixed(2)} s a lap`
              : `${a.driverName || 'The car ahead'} pulling away, ${d.toFixed(2)} s a lap`;
        m.closing = d < 0;
        // (2026-12) how many laps until the car behind is on the one ahead, at this pace (a time gap only)
        const gap = Number(m.gap);
        if (d < -0.0005 && Number.isFinite(gap) && gap > 0) m.catchIn = Math.max(1, Math.ceil(gap / Math.abs(d)));
      }
    }
    return m;
  }
  // Sector Tower: every car (helpers.cars, in race order, from the timing screen) with the sectors of the lap it drives and its last lap
  function tower(e: SF.Race, t: number, h: any) {
    // any: what the timing screen worked out (cars in order, their places, roundels)
    const St = Sec(),
      cars: SF.Car[] = Array.isArray(h.cars) ? h.cars : [];
    const views = cars.map(c => (St ? St.view(c, e.cars, t) : null));
    return {
      tower: true,
      any: St ? St.any(e.cars) : false,
      secNone: St?.noneOn(e.cfg?.device) || null,
      n: Math.max(0, ...views.map(v => (v ? v.n : 0))),
      status: e.status === 'running' ? 'On track' : e.status === 'paused' ? 'Paused' : e.status === 'finished' ? 'Finished' : 'Ready',
      rows: cars.map((c, i) => {
        const last = c.laps.length ? c.laps[c.laps.length - 1] : NaN;
        return {
          position: h.positions?.[i] ?? i + 1,
          name: c.driverName || '—',
          roundel: h.roundels?.[i] || '',
          cells: views[i] ? views[i]!.now : [],
          last: Number.isFinite(last) ? fmt(last) : '—'
        };
      })
    };
  }
  // (a car without sector times: what they need)
  const noSectors = (why?: { note: string } | null) =>
    `<p class="aio-note aio-sec-none">${esc(why ? why.note : 'Sector times need Carrera Check Lanes on the track (Tracks › Sectors).')}</p>`;
  // a sector time as the cards show it: done ones to the thousandth, the one being driven to the tenth
  const secText = (x: { ms: number | null; kind: string } | null | undefined) =>
    !x || x.ms == null ? '—' : x.kind === 'run' ? (Math.floor(x.ms / 100) / 10).toFixed(1) : E.fmtTime(x.ms);
  // ---------------------------------------------------------------- (2026-12, the widget review) the cards made of cells
  // Car Card, Timing Bar, Driver Dashboard, Pit & Service, Strategy, Sector Bar and Best Sectors: the card is divided into cells that always
  // fill it, and every value is as large as its own cell allows (container units in allinone.css). What a value cell shows is the user's
  // choice (cell0 to cell6); a cell with nothing leaves its room to the others. Where each cell stands is worked out here once for every
  // shape (plan), as percentages the style sheet picks by the shape the fitter sets.
  const CELL_CARDS = new Set(['aiolane', 'aiotiming', 'aiodriver', 'aiopit', 'aiostrategy', 'aiosectors', 'aiobestsectors']);
  // (from which width ÷ height a card is wide, standard and square; below the last: tall)
  const CUTS: Record<string, [number, number, number]> = {
    aiolane: [3.6, 2.2, 1],
    aiotiming: [3, 2, 1.4],
    aiodriver: [2.7, 1.25, 0.6],
    aiopit: [2.9, 1.25, 0.6],
    aiostrategy: [2.9, 1.4, 0.75],
    aiosectors: [3, 2, 0.8],
    aiobestsectors: [4.2, 1.8, 0.8]
  };
  const CHOICES: [string, string][] = [
    ['current', 'Current lap'],
    ['last', 'Last lap'],
    ['best', 'Best lap'],
    ['average', 'Average lap'],
    ['gap', 'Gap to leader'],
    ['ahead', 'Gap to the car ahead'],
    ['laps', 'Laps driven'],
    ['togo', 'Laps or time to go'],
    ['total', 'Total time'],
    ['points', 'Points'],
    ['fuel', 'Fuel (percentage)'],
    ['fuellaps', 'Laps the fuel lasts'],
    ['tyres', 'Tyres (percentage)'],
    ['tyrelaps', 'Laps the tyres last'],
    ['pace', 'Push & Save'],
    ['repair', 'Repair to do'],
    ['penalty', 'Penalty to serve'],
    ['stint', 'Stint time (Endurance Race)'],
    ['ideal', 'Ideal lap (the best sectors added up)'],
    ['tofind', 'Time to find (ideal against best lap)'],
    ['none', 'Nothing (the others take its room)']
  ];
  // (the cells of a card the user can change: key, its name in the settings, what it shows to begin with)
  const SLOTS: Record<string, [string, string, string][]> = {
    aiolane: [
      ['cell1', 'First value', 'laps'],
      ['cell2', 'Second value', 'gap']
    ],
    aiotiming: [
      ['cell0', 'Large value', 'current'],
      ['cell1', 'Second value', 'gap'],
      ['cell2', 'Third value', 'best']
    ],
    aiodriver: [
      ['cell0', 'Large value', 'current'],
      ['cell1', 'Second value', 'laps'],
      ['cell2', 'Third value', 'gap'],
      ['cell3', 'Fourth value', 'best'],
      ['cell4', 'Fifth value', 'fuel'],
      ['cell5', 'Sixth value', 'tyres'],
      ['cell6', 'Seventh value', 'pace']
    ],
    aiobestsectors: [
      ['cell0', 'First value', 'ideal'],
      ['cell1', 'Second value', 'tofind'],
      ['cell2', 'Third value (a narrow card shows two)', 'best']
    ]
  };
  // What each changeable cell of a card shows: the user's choice, else its own, as the switches of before say (a card made before 1.1.5 with
  // Fuel off, or its gap to the car ahead, keeps that; so does the Detail preset, whose fields these are)
  function cellsOf(type: string, raw?: SF.WidgetOptions): Record<string, string> {
    const opt: Record<string, unknown> = raw || {},
      o: Record<string, unknown> = clean(raw);
    return Object.fromEntries(
      (SLOTS[type] || []).map(([key, , own]) => {
        if (CHOICES.some(x => x[0] === opt[key])) return [key, opt[key] as string];
        if (own === 'gap' && type !== 'aiolane') return [key, o.gapTo === 'ahead' ? 'ahead' : 'gap'];
        if (['gap', 'fuel', 'tyres', 'pace', 'ideal'].includes(own) && !o[own]) return [key, 'none'];
        if (own === 'tofind' && !o.ideal) return [key, 'none'];
        return [key, own];
      })
    );
  }
  // (what the timing screen has to work out for a card, beyond what every card has)
  const keysOf = (type: string, raw?: SF.WidgetOptions) =>
    type === 'aiopit'
      ? ['fuel', 'tyres', 'fuellaps', 'repair', 'penalty']
      : type === 'aiostrategy'
        ? ['pace']
        : Object.values(cellsOf(type, raw));

  // (n: the number of characters to size for, when it is not its own; group: the cells that share one text size)
  type Cell = {
    label?: string;
    why?: string;
    html: string;
    cls?: string;
    vars?: string;
    after?: string;
    own?: string;
    n?: number;
    group?: string;
  };
  // The layout of a card as rows and columns in each other: ['h', [weight, part], ...] side by side, ['v', ...] above each other; a part is a
  // cell's name or a row or column again. A cell that is not there leaves its room to its neighbours; one with a ? is there only when one of
  // the two beside it is not.
  type Part = string | Split;
  interface Split extends Array<string | [number, Part]> {}
  function place(part: Part, has: (id: string) => boolean): Record<string, [number, number, number, number]> {
    const spots: Record<string, [number, number, number, number]> = {};
    const filled = (p: Part): boolean =>
      typeof p === 'string' ? has(p.replace('?', '')) : (p.slice(1) as [number, Part][]).some(x => filled(x[1]));
    const put = (p: Part, x: number, y: number, w: number, h: number) => {
      if (typeof p === 'string') {
        spots[p.replace('?', '')] = [y, 100 - x - w, 100 - y - h, x]; // (as CSS inset has them: top, right, bottom, left)
        return;
      }
      const kids = (p.slice(1) as [number, Part][]).filter(
          (k, _i, all) =>
            filled(k[1]) && (typeof k[1] !== 'string' || !k[1].endsWith('?') || all.filter(x => x !== k && filled(x[1])).length < 2)
        ),
        sum = kids.reduce((n, k) => n + k[0], 0);
      let at = 0;
      for (const [weight, kid] of kids) {
        const share = weight / sum;
        if (p[0] === 'h') put(kid, x + w * at, y, w * share, h);
        else put(kid, x, y + h * at, w, h * share);
        at += share;
      }
    };
    if (filled(part)) put(part, 0, 0, 100, 100);
    return spots;
  }
  // (per card: its parts in the shapes wide, standard, square and tall)
  type Plan = [Part, Part, Part, Part];
  const PLANS: Record<string, Plan> = {
    aiolane: [
      ['h', [0.75, 'pos'], [2, 'who'], [1.15, 'cell1'], [1.15, 'cell2']],
      ['h', [0.27, 'pos'], [0.42, 'who'], [0.31, ['v', [1, 'cell1'], [1, 'cell2']]]],
      ['v', [1, ['h', [1, 'pos'], [3, 'who']]], [1, ['h', [1, 'cell1'], [1, 'cell2']]]],
      ['v', [1.3, 'pos'], [0.8, 'who'], [1, 'cell1'], [1, 'cell2']]
    ],
    aiotiming: [
      ['h', [1.25, 'cell0'], [1, 'cell1'], [1, 'cell2'], [0.8, ['v', [1, 'last'], [1, 'average']]]],
      ['v', [1.45, 'cell0'], [1, ['h', [1, 'cell1'], [1, 'cell2']]], [0.8, ['h', [1, 'last'], [1, 'average']]]],
      ['v', [1.45, 'cell0'], [1, ['h', [1, 'cell1'], [1, 'cell2']]], [0.8, ['h', [1, 'last'], [1, 'average']]]],
      ['v', [1.4, 'cell0'], [1, 'cell1'], [1, 'cell2'], [0.8, 'last'], [0.8, 'average']]
    ],
    aiodriver: [
      [
        'h',
        [1.5, ['v', [1, ['h', [1, 'pos'], [2.6, 'who']]], [0.22, 'history'], [1, ['h', [1, 'cell1'], [1, 'cell6']]]]],
        [1.7, 'cell0'],
        [1, ['v', [1, 'cell2'], [1, 'cell3']]],
        [1, ['v', [1, 'cell4'], [1, 'cell5']]],
        [0.8, ['v', [1, 'last'], [1, 'average']]]
      ],
      [
        'v',
        [1, ['h', [1, 'pos'], [3, 'who'], [2, 'cell1']]],
        [1.9, ['h', [4, 'cell0'], [2, ['v', [1, 'cell2'], [1, 'cell3']]]]],
        [0.22, 'history'],
        [0.8, ['h', [1, 'last'], [1, 'average']]],
        [1, ['h', [1, 'cell4'], [1, 'cell5'], [1, 'cell6']]]
      ],
      [
        'v',
        [1, ['h', [1, 'pos'], [3, 'who']]],
        [1.4, 'cell0'],
        [0.22, 'history'],
        [0.85, ['h', [1, 'cell2'], [1, 'cell3']]],
        [0.85, ['h', [1, 'cell1'], [1, 'cell6']]],
        [0.8, ['h', [1, 'last'], [1, 'average']]],
        [1.15, ['h', [1, 'cell4'], [1, 'cell5']]]
      ],
      [
        'v',
        [1, ['h', [1, 'pos'], [2.2, 'who']]],
        [1, 'cell0'],
        [0.22, 'history'],
        [0.85, 'cell1'],
        [0.85, 'cell2'],
        [0.85, 'cell3'],
        [0.8, 'last'],
        [0.8, 'average'],
        [1, 'cell4'],
        [1, 'cell5'],
        [0.85, 'cell6']
      ]
    ],
    aiopit: [
      ['h', [1.4, 'hero'], [2, ['h', [1, 'fuel'], [1, 'tyres'], [1, 'repair'], [1, 'penalty'], [1, 'mandatory']]]],
      ['v', [1.15, 'hero'], [1, ['h', [1, 'fuel'], [1, 'tyres'], [1, 'repair'], [1, 'penalty'], [1, 'mandatory']]]],
      ['v', [1.1, 'hero'], [1, ['h', [1, 'fuel'], [1, 'tyres']]], [1, ['h', [1, 'repair'], [1, 'penalty']]], [0.8, 'mandatory']],
      ['v', [1.2, 'hero'], [1, 'fuel'], [1, 'tyres'], [1, 'repair'], [1, 'penalty'], [1, 'mandatory']]
    ],
    aiostrategy: [
      ['h', [1.5, 'fuellaps'], [1.5, 'tyrelaps'], [2, ['v', [1, ['h', [1, 'togo'], [1.4, 'pace']]], [1, ['h', [1, 'use'], [1, 'wear']]]]]],
      ['v', [1.6, ['h', [1, 'fuellaps'], [1, 'tyrelaps']]], [1, ['h', [1, 'togo'], [1, 'pace'], [0.5, 'use'], [0.5, 'wear']]]],
      ['v', [1.2, 'fuellaps'], [1.2, 'tyrelaps'], [1, ['h', [1, 'togo'], [1, 'pace']]]],
      ['v', [1.2, 'fuellaps'], [1.2, 'tyrelaps'], [1, 'togo'], [1, 'pace']]
    ]
  };
  // (SlotForge Grid) the sector cards have a cell for every sector of the track (Carrera: up to 3, a track can say up to 12): on one row while the
  // times stay large, else on two or three. who: the car's roundel and driver, the car that leads when the card follows the leader.
  const MAX_SECTORS = 12;
  function sectorRows(n: number, perRow: number): [number, Part] {
    const rows: [number, Part][] = [];
    for (let k = 0; k < n; k += perRow)
      rows.push([1, ['h', ...Array.from({ length: Math.min(perRow, n - k) }, (_, x): [number, Part] => [1, 's' + (k + x + 1)])]]);
    return [rows.length, ['v', ...rows]];
  }
  const sectorPlans = new Map<string, Plan>();
  function planOf(type: string, ids: string[]): Plan {
    if (!SECTOR_CAR.includes(type)) return PLANS[type];
    const n = ids.filter(id => /^s\d+$/.test(id)).length,
      known = sectorPlans.get(type + n);
    if (known) return known;
    // (more rows take more of the card, but never all of it)
    const strip = (perRow: number, weight: number): [number, Part] => {
      const [rows, part] = sectorRows(n, Math.max(1, perRow));
      return [weight * (1 + 0.6 * (Math.max(1, rows) - 1)), part];
    };
    const half = Math.ceil(n / 2),
      wide = strip(n <= 6 ? n : half, 1)[1],
      row = n <= 4 ? n : half,
      square = n <= 3 ? n : n <= 8 ? half : Math.ceil(n / 3),
      tall = n <= 4 ? 1 : n <= 8 ? 2 : 3;
    const plan: Plan =
      type === 'aiosectors'
        ? [
            ['v', [1, ['h', [0.95, 'who'], [3, wide], [0.8, ['v', [1, 'last'], [1, 'lastgap']]]]], [0.4, 'note']],
            ['v', [0.6, 'who'], strip(row, 1.5), [1, ['h', [1, 'last'], [1, 'lastgap']]], [0.6, 'note']],
            ['v', [0.6, 'who'], strip(square, 1.5), [1, ['h', [1, 'last'], [1, 'lastgap']]], [0.6, 'note']],
            ['v', [0.7, 'who'], strip(tall, n <= 4 ? n / 1.8 : 1.5), [1, 'last'], [0.8, 'lastgap'], [1, 'note']]
          ]
        : [
            ['v', [1, ['h', [1, 'who'], [3, wide], [1, 'cell0'], [1, 'cell1'], [1, 'cell2']]], [0.4, 'note']],
            ['v', [0.5, 'who'], strip(row, 1.15), [1, ['h', [1, 'cell0'], [1, 'cell1'], [1, 'cell2']]], [0.5, 'note']],
            ['v', [0.5, 'who'], strip(square, 1.15), [1, ['h', [1, 'cell0'], [1, 'cell1'], [1, 'cell2?']]], [0.6, 'note']],
            ['v', [0.7, 'who'], strip(tall, n <= 4 ? n / 1.8 : 1.5), [2, ['v', [1, 'cell0'], [1, 'cell1'], [1, 'cell2?']]], [1, 'note']]
          ];
    sectorPlans.set(type + n, plan);
    return plan;
  }
  // (how many characters wide a value is, for its size: its markup left out, a unit counted at its smaller size)
  const widthOf = (html: string) => {
    const small = [...html.matchAll(/<i[^>]*>(.*?)<\/i>/g)].reduce((n, x) => n + x[1].length * 0.42 + 0.3, 0),
      plain = html
        .replace(/<i[^>]*>.*?<\/i>/g, '')
        .replace(/<[^>]*>/g, '')
        .replace(/&[#\w]+;/g, '0').length;
    return Math.max(1, Math.round((plain + small) * 10) / 10);
  };
  const percent = (n: number) => Math.round(n * 100) / 100 + '%';
  // (the spots are the same for every lap: they are worked out once for a card and the cells it has)
  const spotCache = new Map<string, Record<string, string>>();
  function spotsFor(plans: Part[], ids: string[]) {
    const has = (id: string) => ids.includes(id),
      shapes = plans.map(p => place(p, has));
    return Object.fromEntries(
      ids.map(id => [
        id,
        shapes
          .map((x, i) => {
            const k = 'wsqt'[i];
            return x[id] ? `--i${k}:${x[id].map(percent).join(' ')}` : `--d${k}:none`;
          })
          .join(';')
      ])
    );
  }
  function spotsOf(type: string, ids: string[]) {
    const key = type + ':' + ids.join();
    let out = spotCache.get(key);
    if (!out) {
      out = spotsFor(planOf(type, ids), ids);
      if (spotCache.size > 400) spotCache.clear();
      spotCache.set(key, out);
    }
    return out;
  }
  function cellsHtml(type: string, cells: Record<string, Cell | null>, made?: Record<string, string>) {
    const ids = Object.keys(cells).filter(id => cells[id]),
      spots = made || spotsOf(type, ids);
    return ids
      .map(id => {
        const c = cells[id]!;
        return `<div class="aio-cell${c.cls ? ' ' + c.cls : ''}"${c.group ? ` data-g="${c.group}"` : ''} style="${spots[id]};--n:${c.n ?? widthOf(c.html)}${c.vars ? ';' + c.vars : ''}">${c.label ? `<small>${c.why ? `<span class="aio-why">${esc(c.why)} · </span>` : ''}${esc(c.label)}</small>` : ''}${c.own ?? `<b>${c.html}</b>`}${c.after || ''}</div>`;
      })
      .join('');
  }
  // The same cells for a widget of its own (widgetcards.ts): its cells, a plan per shape and the widths at which the shape changes. title: the
  // user's own title as a row above a list; without one the labels say what there is.
  function cells(o: {
    cells: Record<string, Cell | null>;
    plans: Part[];
    cut: [number, number, number];
    cls?: string;
    title?: string;
    list?: boolean;
  }) {
    const ids = Object.keys(o.cells).filter(id => o.cells[id]);
    if (!ids.length) return '';
    const key = JSON.stringify([o.plans, ids]);
    let spots = spotCache.get(key);
    if (!spots) {
      if (spotCache.size > 400) spotCache.clear();
      spotCache.set(key, (spots = spotsFor(o.plans, ids)));
    }
    return `<div class="aio-box aio-auto${o.cls ? ' ' + o.cls : ''}" data-aio="card" data-cut="${o.cut.join()}"${o.title && o.list ? '' : ' data-notitle="1"'}><div class="aio-content aio-cells">${cellsHtml('', o.cells, spots)}</div></div>`;
  }
  const bar = (p: unknown, label: string) =>
    Number.isFinite(p)
      ? `<u class="aio-meter" role="meter" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(Number(p))}"></u>`
      : '';
  const hexOf = (c: unknown) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? String(c) : '');
  const GREEN = '#2fb86a',
    AMBER = '#ffb020',
    RED = '#e5202e';
  // (a value with its unit small behind it: "23 laps", "205 m")
  const withUnit = (v: string) => {
    const x = /^(?:≈\s*)?([\d.,]+)\s*(\D+)$/.exec(String(v));
    return x ? `${esc(x[1])}<i class="aio-unit">${esc(x[2].trim())}</i>` : esc(v);
  };
  const isWord = (v: string) => !/\d/.test(v) && /[a-z]/i.test(v);
  // (a time to wait as minutes and seconds: "00:10.0" reads "0:10")
  const short = (v: string) =>
    String(v)
      .replace(/\b0(\d:)/, '$1')
      .replace(/\.\d$/, '');
  const barCell = (label: string, html: string, p: unknown, colour: string): Cell => ({
    label,
    html,
    cls: Number.isFinite(p) ? 'aio-bar' : html === 'Off' ? 'aio-word aio-off' : '',
    vars: Number.isFinite(p) ? `--p:${Math.max(0, Math.min(100, Math.round(Number(p) * 10) / 10))}%;--b:${colour}` : '',
    after: bar(p, label)
  });
  // (how full a bar is, in green, amber and red)
  const level = (p: unknown) => (!Number.isFinite(p) || Number(p) > 25 ? GREEN : Number(p) > 10 ? AMBER : RED);
  // (how long fuel or tyres last, as the share of what is still to drive; without a number of laps to go: how much is left)
  const lasts = (label: string, value: string, laps: unknown, left: unknown, togo: unknown): Cell => {
    const known = Number.isFinite(laps) && Number.isFinite(togo),
      share = known ? (Number(togo) > 0 ? (Number(laps) / Number(togo)) * 100 : 100) : left;
    return barCell(
      label,
      value === 'Off' ? 'Off' : withUnit(value),
      share,
      known ? (Number(share) >= 100 ? GREEN : Number(laps) <= 2 ? RED : AMBER) : level(left)
    );
  };
  const toGo = (m: any): Cell =>
    // any: the values of a card (read() or sample())
    Number.isFinite(m.togo)
      ? { label: 'Laps to go', html: String(m.togo) }
      : { label: 'Time to go', html: m.timeLeft ? esc(m.timeLeft) : '—' };
  function cellOf(key: string, m: any, large = false): Cell | null {
    // any: the values of a card (read() or sample()), read field by field
    const val = (label: string, v: unknown, cls = ''): Cell => {
      const s = String(v ?? '—');
      return { label, html: s, cls: (isWord(s) ? 'aio-word ' : '') + cls };
    };
    const cell = ((): Cell | null => {
      switch (key) {
        case 'current':
          return val('Current lap', m.current); // (markup from the timing screen)
        case 'last':
          return val('Last lap', esc(m.last ?? '—'));
        case 'average':
          return val('Average lap', esc(m.average ?? '—'));
        case 'best':
          return val('Best lap', esc(m.best ?? '—'), m.fast ? 'aio-fast' : '');
        case 'gap':
        case 'ahead': {
          const v = key === 'gap' ? m.gap : m.ahead; // (escaped by the timing screen)
          return val(
            key === 'gap' ? 'Gap to leader' : 'Gap ahead',
            /^leader$/i.test(v || '') ? 'Leader' : v || '—',
            /^leader$/i.test(v || '') ? 'aio-lead' : 'aio-gap'
          );
        }
        case 'laps':
          return { label: 'Laps', html: `${esc(m.laps ?? '—')}${m.limit > 0 ? `<i>/ ${esc(m.limit)}</i>` : ''}` };
        case 'togo':
          return toGo(m);
        case 'total':
          return val('Total time', String(m.total ?? '—').replace(/<[^>]*>/g, ''));
        case 'points':
          return val('Points', m.points == null ? '—' : String(m.points).replace(/<[^>]*>/g, ''));
        case 'fuel':
          return barCell(
            'Fuel',
            m.fuel?.percent == null ? esc(m.fuel?.value ?? 'Off') : `${Math.round(m.fuel.percent)}<i class="aio-unit">%</i>`,
            m.fuel?.percent,
            level(m.fuel?.percent)
          );
        case 'tyres':
          return barCell(
            m.tyres?.name && m.tyres.name !== 'Tyres' ? 'Tyres · ' + m.tyres.name : 'Tyres',
            m.tyres?.percent == null ? esc(m.tyres?.value ?? 'Off') : `${Math.round(m.tyres.percent)}<i class="aio-unit">%</i>`,
            m.tyres?.percent,
            hexOf(m.tyres?.color) || level(m.tyres?.percent)
          );
        case 'fuellaps': {
          const learning = /^Learning · (\S+)/.exec(m.range?.note || '');
          return lasts(
            learning ? `Fuel: learning ${learning[1]}` : 'Fuel lasts',
            m.range?.value ?? 'Off',
            m.range?.laps,
            m.fuel?.percent,
            m.togo
          );
        }
        case 'tyrelaps':
          return lasts(
            'Tyres last',
            m.tyres?.left === 'no wear' ? 'No wear' : (m.tyres?.left ?? 'Off'),
            m.tyres?.lapsLeft,
            m.tyres?.percent,
            m.togo
          );
        case 'pace': {
          const kind = ['push', 'normal', 'save'].includes(m.pace?.kind) ? m.pace.kind : '';
          return { label: 'Push & Save', html: esc(m.pace?.value ?? 'Off'), cls: `aio-word ${kind ? 'aio-chip aio-' + kind : 'aio-off'}` };
        }
        case 'repair': {
          const tone = m.repair?.tone || '',
            text = m.repair ? (tone ? esc(m.repair.clock || 'Pit') : 'None') : 'Off';
          return {
            label: 'Repair',
            html: text,
            cls: `aio-tile aio-st-${m.repair ? tone || 'ok' : 'idle'}${isWord(text) ? ' aio-word' : ''}${m.repair ? '' : ' aio-off'}`
          };
        }
        case 'penalty': {
          const v = String(m.penalty?.value ?? '—'),
            due = !['CLEAR', '—', 'DQ', 'OUT', ''].includes(v),
            text = due ? esc(v === 'PIT' ? 'Pit' : short(v)) : 'None';
          return { label: 'Penalty', html: text, cls: `aio-tile aio-st-${due ? 'bad' : 'ok'}${isWord(text) ? ' aio-word' : ''}` };
        }
        case 'stint':
          return val('Stint', m.stintInfo ? esc(m.stintInfo.time) : '—');
        case 'ideal':
          if (m.secNone) return val('Ideal lap', m.secNone.short, 'aio-off');
          return val('Ideal lap', Number.isFinite(m.sec?.ideal) ? E.fmtTime(m.sec.ideal) : '—');
        case 'tofind': {
          if (m.secNone) return val('To find', m.secNone.short, 'aio-off');
          const d = Number.isFinite(m.sec?.ideal) && Number.isFinite(m.sec?.bestLap) ? m.sec.ideal - m.sec.bestLap : null;
          return val('To find', d === null ? '—' : (d < 0 ? '−' : '') + (Math.abs(d) / 1000).toFixed(3));
        }
      }
      return null;
    })();
    if (cell && large) cell.cls = ((cell.cls || '') + ' aio-hero').trim();
    return cell;
  }
  // (the car's state, only when it says something: a car that is simply racing has none)
  const stateOf = (m: any): string =>
    // any: the values of a card
    ['Disqualified', 'Retired', 'Finished'].includes(m.status) ? m.status : m.inPits ? 'In pits' : '';
  // Pit & Service: what to do next, most urgent first
  function advice(m: any): { label: string; text: string; why?: string; tone: string } {
    // any: the values of the card (read() or sample())
    const fuelLaps = m.range?.laps,
      tyreLaps = m.tyres?.lapsLeft,
      // (what lasts to the finish asks for no stop)
      lastsOut = (laps: unknown) => Number.isFinite(m.togo) && Number.isFinite(laps) && Number(laps) >= m.togo;
    const pit = (why: string, tone: string, label = 'Next') => ({ label, text: 'Pit', why, tone });
    if (['Disqualified', 'Retired', 'Finished', 'Ready'].includes(m.status)) return { label: 'Status', text: m.status, tone: 'idle' };
    const fuel = lastsOut(fuelLaps)
      ? ''
      : Number.isFinite(fuelLaps)
        ? fuelLaps < 1
          ? 'bad'
          : fuelLaps < 2
            ? 'warn'
            : ''
        : m.fuel?.percent == null || m.fuel.percent > 10
          ? ''
          : m.fuel.percent <= 5
            ? 'bad'
            : 'warn';
    const tyres = m.tyres?.none ? '' : m.tyres?.level === 'out' ? 'bad' : m.tyres?.level === 'crit' && !lastsOut(tyreLaps) ? 'warn' : '';
    // (what cannot wait first, whatever it is for; then what can)
    const reasons: [string, string, string?][] = [
      ['penalty', !['CLEAR', '—', 'DQ', 'OUT', '', undefined].includes(m.penalty?.value) ? 'bad' : ''],
      [m.repair?.why || 'repair', m.repair?.tone === 'ok' ? '' : m.repair?.tone || '', m.repair?.when],
      ['fuel', fuel],
      ['tyres', tyres]
    ];
    const first = reasons.find(r => r[1] === 'bad') || reasons.find(r => r[1] === 'warn');
    if (first) return pit(first[0], first[1], first[2] || 'Next');
    return { label: 'Next', text: 'Stay out', tone: 'ok' };
  }
  // (a long first and last name on two lines, split at the space nearest the middle: twice as large as on one)
  function nameLines(name: string): string[] {
    const spaces = [...name].map((ch, i) => (ch === ' ' ? i : -1)).filter(i => i > 0);
    if (name.length <= 12 || !spaces.length) return [name];
    const at = spaces.reduce((a, b) => (Math.abs(b - name.length / 2) < Math.abs(a - name.length / 2) ? b : a));
    return [name.slice(0, at), name.slice(at + 1)];
  }
  function cardOf(type: string, m: any, raw: SF.WidgetOptions): Record<string, Cell | null> {
    // any: the values of the card (read() or sample())
    const o: ReturnType<typeof clean> & Record<string, unknown> = clean(raw),
      chosen = cellsOf(type, raw),
      state = stateOf(m),
      out: Record<string, Cell | null> = {};
    const fill = (large = '') => {
      for (const [key] of SLOTS[type]) out[key] = cellOf(chosen[key], m, key === large);
    };
    const who = (chip: string) => {
      const lines = nameLines(String(m.name ?? '—')),
        picture = o.avatar && o.iconLayout !== 'none',
        line = chip
          ? `<em class="aio-due" style="--cn:${chip.length + 1}">${esc(chip)}</em>`
          : m.virtualRival
            ? '<em>Virtual rival</em>'
            : o.car && m.car
              ? `<em class="aio-car" style="--cn:${m.car.length}">${esc(m.car)}</em>`
              : '';
      out.pos = { html: esc(m.position || '—'), cls: 'aio-place' };
      out.who = {
        html: lines.reduce((a, b) => (b.length > a.length ? b : a)),
        cls: `aio-who-cell${line ? ' aio-two' : ''}${lines.length > 1 ? ' aio-long' : ''}`,
        own: `<div class="aio-id aio-icon-${o.iconLayout}${picture ? ' aio-pic' : ''}">${picture ? `<span class="aio-avatar">${m.avatarHtml || esc((m.name || '?')[0])}</span>` : ''}<div><strong>${lines.length > 1 ? lines.map((x, i) => `<span>${esc(x)}${i ? '' : ' '}</span>`).join('') : esc(m.name)}</strong>${line}</div></div>`
      };
    };
    if (type === 'aiolane') {
      fill();
      // (the state takes the place of the last value while it lasts; Finished, and on a card with no values any state, stands under the name)
      const spot = state === 'Finished' ? '' : out.cell2 ? 'cell2' : out.cell1 ? 'cell1' : '';
      if (state && spot) out[spot] = { html: esc(state), cls: 'aio-word aio-state' };
      who(spot ? '' : state);
    }
    if (type === 'aiotiming') {
      fill('cell0');
      const first = out.cell0 || out.cell1 || out.cell2;
      if (state && first) first.label = state;
    }
    if (type === 'aiodriver') {
      fill('cell0');
      who(state || (o.stint && m.stintInfo ? m.stintInfo.chip : ''));
      if (o.history && m.history?.length)
        out.history = {
          html: '',
          cls: 'aio-hist',
          own: `<span role="img" aria-label="Last ${m.history.length} ${m.history.length === 1 ? 'lap' : 'laps'}">${m.history.map((k: string) => `<i class="aio-h-${esc(k)}"></i>`).join('')}</span>`
        };
    }
    if ((type === 'aiotiming' || type === 'aiodriver') && o.last) {
      out.last = cellOf('last', m);
      out.average = cellOf('average', m);
    }
    if (type === 'aiopit') {
      const sv = m.service?.value;
      if (m.inPits && sv === '—') out.hero = { label: m.serviceLabel, html: 'In pits', cls: 'aio-word aio-act aio-st-warn' };
      else if (m.serving || (m.inPits && sv)) {
        const word = isWord(sv),
          more = /\+[\d.]+ s penalty/.exec(m.service.note || '');
        out.hero = {
          label: m.serviceLabel + (more ? ' · ' + more[0] : ''),
          html: esc(String(sv).replace(/^0(\d:)/, '$1')),
          cls: word ? `aio-word aio-act aio-st-${m.service.tone === 'good' ? 'ok' : 'warn'}` : 'aio-hero',
          ...(Number.isFinite(m.service.progress) && !word
            ? {
                cls: 'aio-hero aio-bar',
                vars: `--p:${Math.round(m.service.progress * 1000) / 10}%;--b:${GREEN}`,
                after: bar(m.service.progress * 100, 'Stop progress')
              }
            : {})
        };
      } else {
        const a = advice(m);
        out.hero = {
          label: a.label,
          why: a.why,
          html: esc(a.text) + (a.why ? `<span class="aio-why">: ${esc(a.why)}</span>` : ''),
          cls: `aio-word aio-act aio-st-${a.tone}${a.why ? ' aio-for' : ''}`
        };
      }
      out.fuel = cellOf('fuel', m);
      out.tyres = cellOf('tyres', m);
      if (o.repairs) out.repair = cellOf('repair', m);
      if (o.penalties) out.penalty = cellOf('penalty', m);
      if (o.mandatory && m.mandatory && m.mandatory !== 'Off') {
        const stops = /stops (\d+) of (\d+)/.exec(m.mandatory),
          dry = /dry tyres (\d+) of (\d+)/.exec(m.mandatory),
          open = stops || dry,
          kept = /^(done|kept the rule)$/.test(m.mandatory);
        out.mandatory = open
          ? {
              label: stops ? (dry ? `Stops · dry tyres ${dry[1]}/${dry[2]}` : 'Mandatory stops') : 'Dry tyres used',
              html: `${open[1]}<i>/ ${open[2]}</i>`,
              cls: 'aio-tile aio-st-warn'
            }
          : { label: 'Mandatory stops', html: kept ? 'Done' : 'Not kept', cls: `aio-word aio-tile aio-st-${kept ? 'ok' : 'bad'}` };
      }
    }
    if (type === 'aiostrategy') {
      for (const k of ['fuellaps', 'tyrelaps', 'togo', 'pace']) out[k] = cellOf(k, m);
      if (o.multipliers) {
        const times = (n: unknown) => (Number.isFinite(n) ? '×' + Number(n).toFixed(2) : '—');
        out.use = { label: 'Fuel use', html: times(m.pace?.fuel) };
        out.wear = { label: 'Tyre wear', html: times(m.pace?.tyres) };
      }
    }
    if (type === 'aiosectors' || type === 'aiobestsectors') {
      const live = type === 'aiosectors',
        // (no sector times, no tiles: the note says what they need)
        list = ((live ? m.sec?.now : m.sec?.best) || []).slice(0, MAX_SECTORS);
      if (o.sectorwho)
        out.who = {
          html: esc(m.name || '—'),
          cls: 'aio-who-cell aio-ro',
          own: `<div class="aio-id aio-pic"><span class="aio-sec-ro">${m.roundel || ''}</span><div><strong>${esc(m.name || '—')}</strong></div></div>`
        };
      list.forEach((x: any, k: number) => {
        // any: a sector of SectorTimes.view (ms, kind, progress)
        const kind = x?.kind || 'none';
        out['s' + (k + 1)] = {
          label: `${live ? '' : 'Best '}S${k + 1}`,
          html: esc(secText(x)),
          cls: `aio-sector aio-tc-${esc(kind)}`,
          ...(kind === 'run' && Number.isFinite(x.progress) ? { vars: `--p:${Math.round(x.progress * 1000) / 10}%`, after: '<u></u>' } : {})
        };
      });
      if (live && o.sectorlast) {
        out.last = cellOf('last', m);
        const g = m.lastGap;
        out.lastgap = Number.isFinite(g)
          ? {
              label: 'To best',
              html: (g > 0 ? '+' : g < 0 ? '−' : '') + (Math.abs(g) / 1000).toFixed(3),
              cls: `aio-sector aio-tc-${g > 0 ? 'slow' : m.lastKind === 'purple' ? 'best' : 'pb'}`
            }
          : { label: 'To best', html: '—' };
      }
      if (!live) fill('cell0');
      // (a device without sectors: the note says it once, and the ideal lap gives its room to the others)
      if (!live && m.secNone) for (const [key] of SLOTS[type]) if (['ideal', 'tofind'].includes(chosen[key])) delete out[key];
      if (!m.sec)
        out.note = {
          html: '',
          cls: 'aio-note-cell',
          own: noSectors(m.secNone)
        };
    }
    return out;
  }
  function html(type: string, m: any, raw: SF.WidgetOptions = {}) {
    // any: the values of a card (read() or sample()), read field by field for its type
    const o: ReturnType<typeof clean> & Record<string, unknown> = clean(raw),
      place = Number.isInteger(m.position) && m.position >= 1 ? ` data-aio-p="${m.position}"` : '';
    if (CELL_CARDS.has(type))
      return `<div class="aio-box aio-${o.arrangement}" data-aio="${type}"${place}><div class="aio-content aio-cells">${cellsHtml(type, cardOf(type, m, raw))}</div></div>`;
    if (type === 'aiohead') {
      const colour = (c: string) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '');
      const side = (x: any, i: number) =>
        // any: one side of the card (head())
        `<div class="aio-side aio-side-${i ? 'b' : 'a'}"${colour(x.colour) ? ` style="--aio-lane:${x.colour}"` : ''}><span class="aio-position" aria-label="Position">${esc(x.position ?? '—')}</span>${o.avatar ? `<span class="aio-avatar">${x.avatarHtml || esc((x.name || '?')[0])}</span>` : ''}<div class="aio-who"><strong>${esc(x.name)}</strong><span>Best ${esc(x.best)}</span></div></div>`;
      const [a, b] = m.sides;
      const lap = m.laps != null ? `Lap ${esc(m.laps)}${m.limit > 0 ? ` / ${esc(m.limit)}` : ''}` : '';
      return `<div class="aio-box aio-${o.arrangement}" data-aio="aiohead" style="--aio-at:${Math.max(10, Math.min(90, Number(m.at) || 50))}%${colour(a.colour) ? `;--aio-l1:${a.colour}` : ''}${colour(b.colour) ? `;--aio-l2:${b.colour}` : ''}"><div class="aio-content"><div class="aio-heading"><span class="aio-label">${esc(m.label)}</span>${lap ? `<span class="aio-pill">${lap}</span>` : ''}</div>${side(a, 0)}<div class="aio-mid"><div class="aio-fact aio-primary aio-gap"><small>Gap</small><b>${esc(m.gap)}</b></div>${o.trend && m.trend ? `<span class="aio-trend${m.closing ? ' aio-closing' : ''}">${esc(m.trend)}</span>` : ''}${o.catch && m.catchIn ? `<span class="aio-catch">Catch in ${esc(m.catchIn)} ${m.catchIn === 1 ? 'lap' : 'laps'}</span>` : ''}</div>${side(b, 1)}<div class="aio-rope" aria-hidden="true"></div></div></div>`;
    }
    // (1.1.2) the sector cards. No sector times: a line says what they need
    if (type === 'aiosectortower') {
      const n = Math.max(1, Math.min(12, Number(m.n) || 3)),
        dense = n >= 7,
        // (the tower's width in em: place, roundel, driver, the sectors, the last lap; its font fits that into the card)
        width = 1.1 + 1.6 + 5 + n * (dense ? 2.5 : 2.95) + (o.sectorlap ? 3.3 : 0) + 0.25 * (n + 4);
      const cols = `1.1em 1.6em minmax(2.4em,1fr) repeat(${n},${dense ? 2.5 : 2.95}em)${o.sectorlap ? ' 3.3em' : ''}`;
      const rows = (m.rows || [])
        .map(
          (r: any) =>
            // any: a row of tower()
            `<div class="aio-sec-tr"><span class="aio-sec-p">${esc(r.position ?? '—')}</span><span class="aio-sec-ro">${r.roundel || ''}</span><span class="aio-sec-n">${esc(r.name)}</span>${Array.from(
              { length: n },
              (_, k) => {
                const x = r.cells[k];
                return `<span class="aio-sec-c aio-tc-${esc(x?.kind || 'none')}">${esc(x?.kind === 'run' ? '…' : secText(x))}</span>`;
              }
            ).join('')}${o.sectorlap ? `<span class="aio-sec-lap">${esc(r.last)}</span>` : ''}</div>`
        )
        .join('');
      const head = Array.from({ length: n }, (_, k) => `<span>S${k + 1}</span>`).join('');
      return `<div class="aio-box aio-${o.arrangement}" data-aio="aiosectortower"><div class="aio-content"><div class="aio-heading"><span class="aio-label">Sectors</span>${m.status === 'On track' ? '' : `<span class="aio-pill">${esc(m.status)}</span>`}</div><div class="aio-sec aio-sec-tower${dense ? ' aio-sec-dense' : ''}" style="--aio-sec-cols:${cols};--aio-sec-w:${Math.round(width * 10) / 10}"><div class="aio-sec-tr aio-sec-th"><span>P</span><span></span><span class="aio-sec-n">Driver</span>${head}${o.sectorlap ? '<span class="aio-sec-lap">Last</span>' : ''}</div>${m.any ? rows : noSectors(m.secNone)}</div></div></div>`;
    }
    if (type === 'aiorace') {
      // (2026-12) the race board: the flag block (the race's moment), the race, the countdown and the clock, the leader and the fastest lap,
      // every car on the progress line. session, track, type, heat, weather and clock come escaped from the timing screen (raceVars).
      const FLAGS: Record<string, [string, string]> = {
        green: ['Green flag', 'Racing'],
        yellow: m.safetyCar ? ['Safety car', 'No overtaking'] : ['Yellow flag', 'Caution'],
        red: ['Red flag', 'Stopped'],
        final: ['Final lap', 'Bell lap'],
        ready: ['On the grid', 'Lights next'],
        paused: ['Paused', 'Race on hold'],
        chequered: m.competitive === false ? ['Finish', 'Session over'] : ['Finish', m.leader ? `${m.leader} wins` : 'Chequered flag']
      };
      const moment = FLAGS[m.moment] ? m.moment : 'green',
        [word, note] = FLAGS[moment];
      const flagSvg =
        moment === 'chequered'
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3v18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M5 4h14v9H5z" fill="#fff"/><path d="M5 4h3.5v3H5zM12 4h3.5v3H12zM8.5 7H12v3H8.5zM15.5 7H19v3h-3.5zM5 10h3.5v3H5zM12 10h3.5v3H12z" fill="#111"/></svg>'
          : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4c4-2 7 2 11 0v9c-4 2-7-2-11 0" fill="currentColor" fill-opacity=".9"/></svg>';
      const hex = (c: unknown) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? String(c) : '');
      const cd = m.countdown || { value: m.remaining ?? '—', label: m.remainingLabel || '' };
      const tags = o.tags
        ? [m.type, m.heat, o.weather && m.weather ? m.weather : ''].filter(Boolean)
        : o.weather && m.weather
          ? [m.weather]
          : [];
      const p = m.progress;
      const line =
        o.progress && p
          ? `<div class="aio-rx-line" style="--aio-rx-p:${Math.round(p.at * 1000) / 10}%">${[0.25, 0.5, 0.75].map(t => `<span class="aio-rx-tick" style="--at:${t}"></span>`).join('')}${(
              p.cars || []
            )
              .slice()
              .sort((x: any, y: any) => Number(x.lead) - Number(y.lead)) // any: a car of the line (timing.ts)
              .map(
                (x: any) =>
                  `<span class="aio-rx-car${x.lead ? ' aio-rx-p1' : ''}" style="--at:${Math.round(x.at * 1000) / 1000}${hex(x.colour) ? `;--c:${hex(x.colour)}` : ''}"></span>`
              ) // any: a car of the line
              .join('')}<span class="aio-rx-fin"></span></div>`
          : '';
      const leader =
        o.leader && m.leader
          ? `<div class="aio-rx-lead"${hex(m.leaderColour) ? ` style="--aio-lane:${hex(m.leaderColour)}"` : ''}>${m.leaderAvatar ? `<span class="aio-avatar">${m.leaderAvatar}</span>` : ''}<div><small>${m.competitive === false ? 'Fastest' : m.finished ? 'Winner' : 'Leader'}</small><strong data-wd-identity>${esc(m.leader)}</strong>${m.leadBy ? `<span>${m.competitive === false ? '' : m.finished ? 'by ' : 'leads by '}${m.competitive === false ? '+' : ''}${esc(m.leadBy)}${m.competitive === false ? ' on P2' : ''}</span>` : ''}</div></div>`
          : '';
      const fastest =
        o.fastest && m.fastest
          ? `<div class="aio-rx-fast"><i>Fastest lap</i><b>${esc(m.fastest.time)}</b>${m.fastest.name ? `<span>${esc(m.fastest.name)}</span>` : ''}</div>`
          : '';
      return `<div class="aio-box aio-${o.arrangement}" data-aio="aiorace" data-flag="${moment}"><div class="aio-content">
        <div class="aio-rx-flag">${flagSvg}<b>${esc(word)}</b><small>${esc(note)}</small></div>
        <div class="aio-rx-race">${tags.length ? `<div class="aio-rx-tags">${tags.map((x: string, i: number) => `<span class="aio-rx-tag${i === 0 && o.tags && m.type ? ' aio-rx-type' : ''}">${x}</span>`).join('')}</div>` : ''}<strong class="aio-rx-title">${m.session || 'Race Overview'}</strong>${o.track && m.track ? `<span class="aio-rx-sub">${m.track}</span>` : ''}</div>
        <div class="aio-rx-count"><div class="aio-rx-big${String(cd.value).length > 3 ? ' aio-rx-long' : ''}"><b>${esc(cd.value)}</b><small>${esc(cd.label)}</small></div>${cd.clock !== false && m.clock ? `<div class="aio-rx-clock"><small>${m.competitive === false ? 'Session time' : 'Race time'}</small><b>${m.clock}</b></div>` : ''}</div>
        ${leader || fastest ? `<div class="aio-rx-people">${leader}${fastest}</div>` : ''}${line}
      </div></div>`;
    }
    return '';
  }
  function sample(type: string, lane: number, opt: SF.WidgetOptions, avatarHtml = '') {
    const n = lane % 8;
    if (type === 'aiohead')
      return html(
        type,
        {
          label: 'Head to head · for P1',
          laps: 24,
          limit: 65,
          sides: [
            { lane: 1, name: 'James', position: 1, best: '8.402', avatarHtml, colour: '' },
            { lane: 2, name: 'Bjornie', position: 2, best: '8.511', avatarHtml, colour: '' }
          ],
          gap: '0.642',
          at: 55,
          trend: 'Bjornie closing, 0.08 s a lap',
          closing: true
        },
        opt
      );
    return html(
      type,
      {
        lane: n + 1,
        name: ['James', 'Bjornie', 'Maria', 'Sam'][n % 4],
        car: ['NSR Mosler MT900R', 'NSR Corvette C7.R'][n % 2],
        position: n + 1,
        status: 'On track',
        avatarHtml,
        laps: 24,
        limit: 65,
        current: '9.142',
        gap: n ? '+0.642' : 'Leader',
        ahead: n ? '+0.642' : 'Leader',
        best: '8.402',
        fast: n === 0,
        last: '9.208',
        average: '9.364',
        togo: 41,
        fuel: { value: '62%', percent: 62 },
        tyres: { value: '74%', percent: 74, name: 'Soft', left: '23 laps', lapsLeft: 23, level: 'ok' },
        pace: { value: 'PUSH', kind: 'push', note: '−2.4% pace', fuel: 1.22, tyres: 1.35 },
        range: { value: '≈ 18.4 laps', note: '', laps: 18.4 },
        service: { value: '00:18.0', note: 'Service in progress · includes 5 s penalty', progress: 0.4 },
        serviceLabel: 'Service stop',
        penalty: { value: 'CLEAR', note: '' },
        repair: { tone: 'warn', clock: '0:15', when: 'Pit whenever you can' },
        mandatory: 'stops 0 of 1',
        stintInfo: { time: '12:40', chip: 'Swap in 6 laps' },
        roundel: CarsM.roundel(n, ''),
        sec: {
          now: [
            { ms: 2712, kind: 'pb' },
            { ms: 2950, kind: 'slow' },
            { ms: 1900, kind: 'run', progress: 0.68 }
          ],
          best: [
            { ms: 2698, kind: 'best' },
            { ms: 2880, kind: 'pb' },
            { ms: 2790, kind: 'pb' }
          ],
          n: 3,
          ideal: 8368,
          bestLap: 8402
        },
        lastGap: 806,
        lastKind: 'yellow',
        session: 'Slotrace Circuit Grand Prix',
        track: 'Slotrace Circuit',
        clock: '03:52.4',
        remainingLabel: 'Laps remaining',
        remaining: '41',
        flag: 'Green flag',
        weather: 'Dry',
        leader: 'James',
        moment: 'green',
        type: 'Race',
        heat: 'Heat 2 of 3',
        countdown: { value: '41', label: 'laps to go' },
        leadBy: '0.642',
        leaderAvatar: avatarHtml,
        fastest: { time: '8.402', name: 'Bjornie' },
        progress: {
          at: 0.37,
          cars: [
            { colour: '', at: 0.355, lead: false },
            { colour: '', at: 0.362, lead: false },
            { colour: '', at: 0.37, lead: true }
          ]
        },
        total: '10:08.660',
        points: 25,
        history: ['yellow', 'green', 'yellow', 'yellow', 'purple']
      },
      opt
    );
  }
  // The shape of a card follows its widget (2026-12 redesign): wide (a strip), standard, square or tall, from its width and height, unless the
  // Arrangement says (Wide, Stacked = tall, Compact = the small version). Every size in allinone.css comes from the card's own size (container
  // units); a card under 170 layout units high is small (the car line and the system details go, the bars stay): the layout's size, so the
  // editor at any zoom and every screen agree (layoutHeight; without one, 210 pixels).
  function shapeOf(width: number, height: number, arrangement: string, layoutHeight?: number, type = '', cuts?: number[]) {
    const small = arrangement === 'compact' || (Number(layoutHeight) > 0 ? Number(layoutHeight) < 170 : height > 0 && height < 210);
    if (arrangement === 'wide') return { shape: 'wide', small: false };
    if (arrangement === 'stacked') return { shape: 'tall', small };
    const r = height > 0 ? width / height : 1.6,
      cut = cuts || CUTS[type];
    // (a card of cells has its own widths to change at)
    // (a small Strategy Card leaves the multipliers out, as a square one does)
    if (type === 'aiostrategy' && small && r >= cut[1] && r < cut[0]) return { shape: 'square', small };
    if (cut) return { shape: r >= cut[0] ? 'wide' : r >= cut[1] ? 'standard' : r >= cut[2] ? 'square' : 'tall', small };
    return {
      shape: r > 2.7 ? 'wide' : r >= 1.55 ? 'standard' : r >= 0.95 ? 'square' : 'tall',
      small: small && (r <= 2.7 || arrangement === 'compact')
    };
  }
  // One shared bounded fitter: it sets the shape and one factor for every size of the card (--aio-k: 1 is the design's own size), the largest
  // that fits, without transforming or hiding selected fields; no text goes under the Minimum text size (--aio-fl for the values,
  // --aio-sfl for the small text), so Frame reports genuinely undersized cards. A manual text size sets the lap time's size (and the
  // support and label sizes) in pixels at the widget's scale.
  const fitCache = new WeakMap<Element, { key: string; factor: number; wanted: number }>();
  let fontEpoch = 0;
  // (a theme's fonts load when first used: once they have, the cards fitted before are fitted again, through the editor's refit (the live
  // screens fit again on their next paint, as the font epoch is in the key))
  const fitted = new Set<HTMLElement>();
  // (how many fits had to measure the card again: a timer that only changes its digits reuses the last one; for the QA probes)
  const fitStats = { measured: 0 };
  root.document?.fonts?.addEventListener('loadingdone', () => {
    fontEpoch++;
    const elements = [...fitted].filter(el => el.isConnected);
    fitted.clear();
    if (elements.length && root.CustomEvent) root.dispatchEvent(new root.CustomEvent('widget-fonts-ready', { detail: { elements } }));
  });
  // Frame.textFits, except for text its own element cuts short on purpose (a label or a name that ends in an ellipsis): that is drawn
  // inside its element, whatever its full length
  function textInside(node: HTMLElement, box: HTMLElement) {
    const b = box.getBoundingClientRect();
    if (b.right <= b.left || b.bottom <= b.top) return false;
    const walk = node.ownerDocument.createTreeWalker(node, 4);
    let n;
    while ((n = walk.nextNode())) {
      const parent = n.parentElement;
      if (!n.textContent?.trim() || !parent?.getClientRects().length || parent.closest('svg')) continue;
      if (root.getComputedStyle(parent).textOverflow === 'ellipsis') continue;
      const range = node.ownerDocument.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects())
        if (r.left < b.left - 0.75 || r.right > b.right + 0.75 || r.top < b.top - 0.75 || r.bottom > b.bottom + 0.75) return false;
    }
    return true;
  }
  // A card of cells: every value is sized by its own cell in the style sheet, from how many characters it has. What is left to do here is a
  // text wider than that guess (capitals, a font of the user's own): it is made smaller to fit its cell (--aio-ck), and a manual text size
  // (--aio-k: the largest value at that size, the others in proportion). Measured once for a text of the same shape: a timer that only
  // changes its digits is not measured again.
  const cellCache = new WeakMap<Element, { key: string; k: number; factors: number[]; ok: boolean; board: number }>();
  function fitCells(
    el: HTMLElement,
    content: HTMLElement,
    rootEl: HTMLElement,
    w: Partial<SF.Widget>,
    context: {
      t: ReturnType<typeof Frame.typography>;
      scale: number;
      valueMin: number;
      f: { shape: string; small: boolean };
    }
  ) {
    const { t, scale, valueMin, f } = context,
      manual = t.mode === 'manual',
      F = root.Frame;
    // (a text colour of the user's own: the cells follow it, not the theme's tiles)
    if (F.hex?.(w.textColor) && (t.textSource === 'custom' || !w.appearance)) el.dataset.own = '1';
    else delete el.dataset.own;
    // (the widget's own text style; race-state colours switched off)
    el.toggleAttribute('data-italic', w.valueItalic === true);
    el.toggleAttribute('data-light', w.valueBold === false);
    el.toggleAttribute('data-calm', w.appearance?.highlights === false);
    const ts = Number(w.titleSize) || 0;
    if (ts) el.style.setProperty('--cell-title', Math.max(6, ts * scale) + 'px');
    else el.style.removeProperty('--cell-title');
    const texts = [...content.querySelectorAll('.aio-cell>b,.aio-id strong,.aio-lb-v')] as HTMLElement[],
      widget = rootEl.closest?.('.lw') as HTMLElement | null,
      style = root.getComputedStyle(rootEl);
    if (manual) {
      el.style.setProperty('--cell-label', Math.max(1, t.labelSize * scale) + 'px');
      el.style.setProperty('--cell-support', Math.max(1, t.supportSize * scale) + 'px');
    } else for (const k of ['--cell-label', '--cell-support']) el.style.removeProperty(k);
    const evenDigits = !texts[0] || F.equalDigits?.(root.getComputedStyle(texts[0])) !== false,
      text = texts.map(n => n.textContent).join('|');
    const key = JSON.stringify([
      rootEl.clientWidth,
      rootEl.clientHeight,
      t,
      scale,
      valueMin,
      f,
      evenDigits ? text.replace(/\d/g, '0') : text,
      [...content.children].map(n => n.className).join(), // (a line under the name that comes or goes changes its size)
      w.opt,
      w.fonts,
      w.numberFormat,
      style.fontWeight,
      (widget?.className || '').split(' ').filter((c: string) => /^(wt|wfx|wg|aio|lcstripe)/.test(c)),
      widget?.getAttribute('data-wf-value-font') || '',
      widget?.style.getPropertyValue('--wf-value-font') || '',
      fontEpoch
    ]);
    const apply = (k: number, factors: number[]) => {
      if (k === 1) el.style.removeProperty('--aio-k');
      else el.style.setProperty('--aio-k', String(k));
      texts.forEach((n, i) => {
        if (factors[i] < 1) n.style.setProperty('--aio-ck', String(factors[i]));
        else n.style.removeProperty('--aio-ck');
      });
    };
    // (a leaderboard has one size for all its rows)
    const boardSize = (x: number) => (x < 1 ? el.style.setProperty('--aio-lk', String(x)) : el.style.removeProperty('--aio-lk'));
    const cached = cellCache.get(rootEl);
    if (cached?.key === key) {
      boardSize(cached.board);
      apply(cached.k, cached.factors);
      return cached.ok;
    }
    fitStats.measured++;
    const full = texts.map(() => 1);
    boardSize(1);
    apply(1, full);
    const sizeOf = (n: HTMLElement) => parseFloat(root.getComputedStyle(n).fontSize) || 0,
      shown = (n: HTMLElement) => n.offsetParent !== null || n.getClientRects().length > 0;
    let k = 1;
    if (manual) {
      const largest = Math.max(
        0,
        ...texts.filter(n => n.tagName === 'B' && shown(n) && !n.parentElement!.classList.contains('aio-place')).map(sizeOf)
      );
      k = largest > 0 ? Math.round(Math.max(0.05, Math.min(6, (t.valueSize * scale) / largest)) * 1000) / 1000 : 1;
      apply(k, full);
    }
    let fits = true;
    const factors = texts.map(n => {
      if (!shown(n)) return 1;
      const box = n.tagName === 'B' ? n.parentElement! : n,
        // (a bar or a coloured edge of the cell is no room for text)
        room =
          n.tagName === 'B'
            ? box.clientWidth * (box.classList.contains('aio-tile') ? 0.9 : 0.96) -
              ((box.querySelector(':scope > .aio-ln') as HTMLElement)?.offsetWidth || 0)
            : n.clientWidth,
        wide = n.tagName === 'B' ? n.offsetWidth : n.scrollWidth,
        high = n.tagName === 'B' && manual ? (box.clientHeight * 0.96) / Math.max(1, n.offsetHeight) : 1,
        factor = Math.min(1, wide > room + 0.5 ? room / wide : 1, high);
      if (factor < 1 && manual && !t.shrink) {
        fits = false;
        return 1;
      }
      return factor < 1 ? Math.floor(factor * 995) / 1000 : 1;
    });
    // (cells of one group have one size: the smallest)
    const groups = new Map<string, number>();
    texts.forEach((n, i) => {
      const g = n.parentElement!.dataset.g || (n.classList.contains('aio-lb-v') ? 'board' : '');
      if (g) groups.set(g, Math.min(groups.get(g) ?? 1, factors[i]));
    });
    if (groups.size)
      texts.forEach((n, i) => {
        const g = n.parentElement!.dataset.g;
        if (g) factors[i] = groups.get(g)!;
      });
    const board = groups.get('board') ?? 1;
    boardSize(board);
    apply(k, factors);
    // (the largest value under the Minimum text size: the widget is too small for what it shows. A smaller one beside it is no reason to
    // take the whole card away in a race)
    const sizes = texts.filter(n => n.tagName === 'B' && shown(n)).map(sizeOf);
    if (sizes.length && Math.max(...sizes) < valueMin - 0.1) fits = false;
    cellCache.set(rootEl, { key, k, factors, ok: fits, board });
    return fits;
  }
  function fit(
    rootEl: HTMLElement | null | undefined,
    w: Partial<SF.Widget> = {},
    context: { t?: ReturnType<typeof Frame.typography>; scale?: number; valueMin?: number; supportMin?: number } = {}
  ) {
    if (!rootEl?.querySelectorAll || !root.Frame) return false;
    const { t = root.Frame.typography(w), scale = 1, valueMin = t.minSize, supportMin = Math.min(11, t.minSize) } = context;
    let ok = true;
    const widget = rootEl.closest?.('.lw') as HTMLElement | null;
    if (widget) fitted.add(widget);
    // (cards of a page that has gone are let go)
    if (fitted.size > 64) for (const el of fitted) if (!el.isConnected) fitted.delete(el);
    for (const el of rootEl.querySelectorAll('.aio-box')) {
      const content = el.querySelector('.aio-content');
      if (!content) continue;
      const arrangement = ['wide', 'stacked', 'compact'].find(a => el.classList.contains('aio-' + a)) || 'auto',
        kind = (el as HTMLElement).dataset.aio || '',
        cuts = (el as HTMLElement).dataset.cut?.split(',').map(Number), // (a widget of its own made of cells: widgetcards.ts)
        celled = !!cuts || CELL_CARDS.has(kind),
        f = shapeOf(rootEl.clientWidth, rootEl.clientHeight, arrangement, Number(w.h), kind, cuts);
      // (how far the card sits in from the widget's own edges (its padding, the title above it): the wash behind it reaches them)
      // (Frame places the card with left, top, right and bottom in pixels, fractions too: those first, whole pixels from the layout else)
      // (not with padding of the widget's own, nor over a title: then the card keeps to its box)
      const ownRoom =
        !!widget &&
        (widget.classList.contains('ws-spacing') ||
          widget.hasAttribute('data-wd-padding') ||
          (!celled && !!widget.querySelector(':scope > .lw-title')));
      if (widget && rootEl.offsetParent === widget && !ownRoom) {
        const side = (k: 'left' | 'top' | 'right' | 'bottom', measured: number) => {
          const v = parseFloat(rootEl.style[k]);
          return Math.max(0, Number.isFinite(v) ? v : measured);
        };
        el.style.setProperty('--aio-bl', side('left', rootEl.offsetLeft) + 'px');
        // (a title has a row of its own above the cells)
        el.style.setProperty(
          '--aio-bt',
          (!(el as HTMLElement).dataset.notitle && widget.querySelector(':scope > .lw-title') ? 0 : side('top', rootEl.offsetTop)) + 'px'
        );
        el.style.setProperty('--aio-br', side('right', widget.clientWidth - rootEl.offsetLeft - rootEl.offsetWidth) + 'px');
        el.style.setProperty('--aio-bb', side('bottom', widget.clientHeight - rootEl.offsetTop - rootEl.offsetHeight) + 'px');
      } else for (const k of ['--aio-bl', '--aio-bt', '--aio-br', '--aio-bb']) el.style.removeProperty(k);
      el.style.setProperty('--aio-fl', Math.max(0, Number(valueMin) || 0) + 'px');
      el.style.setProperty('--aio-sfl', Math.max(0, Number(supportMin) || 0) + 'px');
      if (el.dataset.shape !== f.shape) el.dataset.shape = f.shape;
      if (f.small) el.dataset.small = '1';
      else delete el.dataset.small;
      const manual = t.mode === 'manual';
      if (celled) {
        ok =
          fitCells(el as HTMLElement, content as HTMLElement, rootEl, w, {
            t,
            scale,
            valueMin: Number(valueMin) || 0,
            f
          }) && ok;
        continue;
      }
      const apply = (factor: number) => el.style.setProperty('--aio-k', String(Math.round(factor * 100000) / 100000));
      // (no two rows of the card may run into each other: a row that ran out of room spills over its neighbours, inside the card, where
      // neither the card's edge nor its own size shows it)
      const overlaps = () => {
        const boxes = [...content.children].filter(n => n.getClientRects().length).map(n => n.getBoundingClientRect());
        for (let a = 0; a < boxes.length; a++)
          for (let b = a + 1; b < boxes.length; b++) {
            const x = Math.min(boxes[a].right, boxes[b].right) - Math.max(boxes[a].left, boxes[b].left),
              y = Math.min(boxes[a].bottom, boxes[b].bottom) - Math.max(boxes[a].top, boxes[b].top);
            if (x > 1 && y > 2) return true;
          }
        return false;
      };
      // (the Race Overview fills the widget out to its edges: it is measured against the widget)
      const bounds = el.dataset.aio === 'aiorace' && widget ? widget : rootEl;
      const fits = () =>
        textInside(content, bounds) &&
        content.scrollHeight <= content.clientHeight + 1 &&
        !overlaps() &&
        content.getBoundingClientRect().bottom <= bounds.getBoundingClientRect().bottom + 0.5 &&
        [...content.querySelectorAll('.aio-fact b,.aio-who>strong,.aio-rx-flag b,.aio-rx-big b,.aio-rx-clock b')].every(
          // (a name ends in … as soon as it is a hair too wide: no tolerance there)
          n => n.scrollWidth <= n.clientWidth + (n.tagName === 'STRONG' ? 0 : 1)
        );
      // (a manual text size: the support and label sizes as chosen at the chosen lap time size, shrinking with it when Shrink is on)
      const smallText = (wanted: number) => {
        if (!manual) {
          el.style.removeProperty('--aio-support');
          el.style.removeProperty('--aio-label');
          return;
        }
        const at = (px: number) => `max(var(--aio-sfl,0px),calc(${Math.max(1, px * scale)}px * var(--aio-k) / ${wanted}))`;
        el.style.setProperty('--aio-support', at(t.supportSize));
        el.style.setProperty('--aio-label', at(t.labelSize));
      };
      // Timer digits change often. Reuse a verified factor for equal-shaped text; still measure it once, so proportional or custom fonts
      // cannot overflow.
      const style = root.getComputedStyle(rootEl),
        key = JSON.stringify([
          rootEl.clientWidth,
          rootEl.clientHeight,
          w.type,
          w.opt,
          w.appearance,
          w.fonts,
          w.numberFormat,
          t,
          scale,
          f,
          content.textContent.replace(/\d/g, '0'),
          style.fontFamily,
          style.fontWeight,
          style.fontStyle,
          style.letterSpacing,
          (rootEl.closest('.lw')?.className || '').split(' ').filter((c: string) => /^(wt|wfx|wg|aio|lcstripe)/.test(c)), // (the classes that change the look, not a selection)
          rootEl.closest('.lw')?.getAttribute('style'),
          fontEpoch
        ]);
      const cached = fitCache.get(rootEl);
      if (cached?.key === key) {
        smallText(cached.wanted);
        apply(cached.factor);
        if (manual && !t.shrink) {
          ok = fits() && ok;
          continue;
        }
        if (fits()) continue;
      }
      fitStats.measured++;
      // (a manual text size: the factor that puts the lap time (the card's largest value) at that size, in pixels at the widget's scale,
      // measured without the floor)
      let wanted = 1;
      if (manual) {
        el.style.setProperty('--aio-fl', '0px');
        apply(1);
        const main =
            content.querySelector('.aio-rx-big b') || content.querySelector('.aio-fact b') || content.querySelector('.aio-who>strong'),
          at1 = main ? parseFloat(root.getComputedStyle(main).fontSize) : 0;
        wanted = at1 > 0 ? Math.max(0.05, Math.min(6, (t.valueSize * scale) / at1)) : 1;
        el.style.setProperty('--aio-fl', Math.max(0, Number(valueMin) || 0) + 'px');
      }
      smallText(wanted);
      apply(wanted);
      if (manual && !t.shrink) {
        fitCache.set(rootEl, { key, factor: wanted, wanted });
        ok = fits() && ok;
        continue;
      }
      // (the design's own size first: most cards fit it)
      if (fits()) {
        fitCache.set(rootEl, { key, factor: wanted, wanted });
        continue;
      }
      const result = root.Frame.fitSize(
        Math.min(25, Math.round(wanted * 100)),
        Math.round(wanted * 100),
        (p: number) => apply(p / 100),
        fits
      );
      if (result.fits) {
        // (a hair smaller than what just fits: widths are rounded to whole pixels, and a name would still lose its end)
        const factor = (result.size / 100) * 0.985;
        apply(factor);
        fitCache.set(rootEl, { key, factor, wanted });
      } else fitCache.delete(rootEl);
      ok = result.fits && ok;
    }
    return ok;
  }
  const api = {
    esc,
    isWord,
    cells,
    TYPES,
    DEFINITIONS,
    CELL_CARDS,
    CHOICES,
    cellsOf,
    keysOf,
    options,
    clean,
    applyPreset,
    read,
    html,
    sample,
    fit,
    shapeOf,
    fitStats,
    textInside,
    followLane
  };
  root.AllInOne = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var AllInOne: typeof AllInOneLib;
