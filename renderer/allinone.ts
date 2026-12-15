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
    ['aiolane', 'Car Card', 340, 175, ['avatar', 'car', 'gap']],
    ['aiotiming', 'Timing Bar', 440, 145, ['last']],
    ['aiodriver', 'Driver Dashboard', 450, 360, ['avatar', 'car', 'fuel', 'tyres', 'pace', 'last', 'history', 'stint']],
    ['aiopit', 'Pit & Service Card', 360, 310, ['repairs', 'penalties', 'mandatory']],
    ['aiorace', 'Race Overview', 620, 185, ['tags', 'track', 'weather', 'leader', 'fastest', 'progress']],
    ['aiostrategy', 'Strategy Card', 380, 260, ['multipliers']],
    ['aioresults', 'Driver Results Card', 400, 285, ['avatar', 'car', 'total', 'points']],
    // (2026-12) two drivers and the gap between them: who is closing, a tug-of-war bar in their lane colours
    ['aiohead', 'Head to Head', 620, 130, ['avatar', 'trend', 'catch']],
    // (1.1.2, from SlotForge Timing 2.10.0) sector times from the Carrera Check Lanes: the lap a car drives, its best sectors, every car
    ['aiosectors', 'Sector Bar', 440, 170, ['sectorlast']],
    ['aiobestsectors', 'Best Sectors', 420, 230, ['ideal']],
    ['aiosectortower', 'Sector Tower', 560, 400, ['sectorlap']]
  ];
  // (the cards about one car that show sector times; the Sector Tower is about every car)
  const SECTOR_CAR = ['aiosectors', 'aiobestsectors'];
  // (1.1.3) the car slot a card about one car shows: its own, or for a sector card set to follow the leader, the leader's (null: its own)
  function followLane(w: { type: string; lane?: number | null; opt?: { follow?: unknown } | null }, S: any): number | null {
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
    multipliers: 'Consumption multipliers',
    total: 'Total time (including penalties)',
    points: 'Championship / heat points',
    trend: 'Who is closing, and how fast',
    tags: 'Session type and heat',
    fastest: 'Fastest lap of the race',
    progress: 'Race progress (every car)',
    history: 'Last 5 laps as coloured bars (purple fastest, green personal best, yellow slower)',
    stint: 'The stint and the next driver swap (Endurance Race)',
    catch: 'Laps until the car behind catches up (while it is closing)',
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
  const MAX_CARS = ((typeof module !== 'undefined' ? require!('./cars.js') : root.Cars) as typeof CarsLib).MAX_CARS;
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
      ...(['aiolane', 'aiodriver', 'aioresults'].includes(type)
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
                ['lane', 'The car it is set to'],
                ['leader', 'The race leader (changes car when the lead changes)']
              ]
            }
          ]
        : []),
      ...(['aiotiming', 'aiodriver'].includes(type)
        ? [
            {
              key: 'gapTo',
              label: 'Gap compares with',
              type: 'select',
              default: 'leader',
              choices: [
                ['leader', 'Leader'],
                ['ahead', 'Car ahead']
              ]
            }
          ]
        : []),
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
          'Content reflows without tiny text. Enlarge the widget if its selected fields cannot fit. Car colour, stripe, radius and border use the normal widget controls.'
      }
    ];
  }
  function applyPreset(opt: SF.WidgetOptions, preset: string) {
    return { ...opt, preset, ...defaults(preset) };
  }
  const available = (e: SF.Race, k: string, fallback: unknown) => (e.systemEnabled ? e.systemEnabled(k) : !!fallback);
  const fmt = (n: unknown) => (Number.isFinite(n) ? E.fmtTime(n) : '—');
  function read(type: string, c: SF.Car | null | undefined, S: any, helpers: any) {
    // any: the widgets' drawing state (widgets.ts S: the race and when it is); any: the values the widget worked out already, which the card's values are built on field by field
    const e = S.eng,
      t = e.status === 'paused' ? e.pausedAt : e.status === 'finished' ? e.endAt : S.now;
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
          : c?.done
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
    m.laps = c.virtual ? c.lapsAll : e.lapsOf ? e.lapsOf(c) : c.laps.length;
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
    if (SECTOR_CAR.includes(type)) {
      m.sec = Sec()?.view(c, e.cars, t) || null;
      m.any = !!Sec()?.any(e.cars);
      m.lastKind = !c.laps.length || !Number.isFinite(c.laps[c.laps.length - 1]) ? 'none' : m.history[m.history.length - 1] || 'none';
      const last = c.laps.length ? c.laps[c.laps.length - 1] : NaN;
      m.lastGap = Number.isFinite(last) && c.best != null && Number.isFinite(c.best) ? last - c.best : null;
    }
    if (!['aiodriver', 'aiopit', 'aiostrategy'].includes(type)) return m;
    // (2026-12) the stint at the wheel and the next swap, in an Endurance Race
    if (type === 'aiodriver' && physical && c.en && e.endurance && e.enLook) {
      const l = e.enLook(i, t),
        En = root.Endurance || (typeof module !== 'undefined' ? require!('./endurance.js') : null),
        who = (id: string) => ((c.roster || []).find((x: SF.RosterDriver) => x.id === id) || {}).name || '';
      if (l && En) m.stintInfo = { time: En.clock(l.stintMs), laps: l.stintLaps, next: who(l.next), chip: En.chipOf(e.endurance, l).text };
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
    if (type === 'aiopit') {
      const held = physical && e.pitControl && ['auto', 'manual'].includes(e.pitControl.mode);
      const elapsed = physical ? e.pitTime(i, t) : null;
      m.service = held
        ? Sw.read('servicestop', c, { ...S, now: t })
        : {
            value: elapsed ? Sw.clock(elapsed.ms) : '—',
            note: c.blockAt != null ? 'Pit time elapsed · ends when the car leaves the pit lane' : 'Not in pits'
          };
      m.serviceLabel = held ? 'Service stop' : 'Pit time elapsed';
      m.penalty = physical ? Sw.read('penaltyserve', c, { ...S, now: t }) : { value: '—', note: '' };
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
  // a sector time as the cards show it: done ones to the thousandth, the one being driven to the tenth
  const secText = (x: { ms: number | null; kind: string } | null | undefined) =>
    !x || x.ms == null ? '—' : x.kind === 'run' ? (Math.floor(x.ms / 100) / 10).toFixed(1) + '…' : E.fmtTime(x.ms);
  const secTile = (x: any, label: string) =>
    // any: a sector of SectorTimes.view (ms, kind, progress)
    `<div class="aio-sec-t aio-tc-${esc(x?.kind || 'none')}"${x?.kind === 'run' && Number.isFinite(x.progress) ? ` style="--aio-sec-p:${Math.round(x.progress * 1000) / 10}%"` : ''}><small>${esc(label)}</small><b>${esc(secText(x))}</b></div>`;
  // the tiles' row: one tile per sector (1-12); from 8 sectors they get narrow
  const secRow = (cells: any[] | null | undefined, n: number, label: (k: number) => string) => {
    // any: the sectors of SectorTimes.view
    const count = Math.max(1, Math.min(12, cells?.length || n || 3));
    return `<div class="aio-sec-row${count >= 8 ? ' aio-sec-many' : count >= 5 ? ' aio-sec-mid' : ''}" style="--aio-sec-n:${count}">${Array.from(
      { length: count },
      (_, k) => secTile(cells?.[k] ?? null, label(k))
    ).join('')}</div>`;
  };
  // (mark: 'lead' for the leader's gap, 'fast' for the fastest lap of the race; a theme shows them)
  const fact = (label: string, value: string | number | null | undefined, primary = false, raw = false, mark = '') =>
    `<div class="aio-fact${primary ? ' aio-primary' : ''}${mark ? ' aio-' + mark : ''}"><small>${esc(label)}</small><b>${raw ? value : esc(value ?? '—')}</b></div>`;
  // (a gap: the leader's says so, the others are marked as gaps, for the theme's gap colour)
  const leads = (v: unknown) => (v === 'Leader' ? 'lead' : 'gap');
  const line = (label: string, value: string | null | undefined, numeric = false) =>
    `<div class="aio-line"><span>${esc(label)}</span><strong${numeric ? ' data-wd-numeric' : ''}>${esc(value ?? '—')}</strong></div>`;
  const meter = (p: any) =>
    // any: a percentage that may be missing: Number.isFinite checks it before the arithmetic
    Number.isFinite(p)
      ? `<span class="aio-meter" role="meter" aria-label="Remaining" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p)}"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></span>`
      : '';
  function html(type: string, m: any, raw: SF.WidgetOptions = {}) {
    // any: the values of a card (read() or sample()), read field by field for its type
    const o: ReturnType<typeof clean> & Record<string, unknown> = clean(raw),
      identity = () =>
        `<div class="aio-identity aio-icon-${o.iconLayout}"><span class="aio-position" aria-label="Position">${esc(m.position || '—')}</span>${o.avatar && o.iconLayout !== 'none' ? `<span class="aio-avatar">${m.avatarHtml || esc((m.name || '?')[0])}</span>` : ''}<div class="aio-who"><strong>${esc(m.name)}</strong>${o.car && m.car ? `<span>${esc(m.car)}</span>` : ''}</div></div>`;
    const lap = () =>
      `<div class="aio-laprow"><div><small>Laps driven</small><strong>${esc(m.laps)}${m.limit > 0 ? ` <em>/ ${esc(m.limit)}</em>` : ''}</strong></div><span class="aio-status">${esc(m.status)}</span></div>`;
    const timing = () =>
      `<div class="aio-facts">${fact('Current lap', m.current, true, true)}${fact(o.gapTo === 'ahead' ? 'Gap ahead' : 'Gap to leader', o.gapTo === 'ahead' ? m.ahead : m.gap, false, true, leads(o.gapTo === 'ahead' ? m.ahead : m.gap))}${fact('Best legal lap', m.best, false, false, m.fast ? 'fast' : '')}</div>${o.last ? `<div class="aio-foot">${line('Last lap', m.last)}${line('Average lap', m.average)}</div>` : ''}`;
    const sys = (label: string, v: string, pct: number | null, note: string, kind = '', color = '') =>
      `<div class="aio-system ${kind}"${/^#[0-9a-f]{3,8}$/i.test(color) ? ` style="--aio-meter:${color}"` : ''}><small>${esc(label)}</small><strong>${esc(v)}</strong>${meter(pct)}${note ? `<span>${esc(note)}</span>` : ''}</div>`;
    let body = '';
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
    const noSectors = '<p class="aio-note aio-sec-none">Sector times need Carrera Check Lanes on the track (Tracks › Sectors).</p>';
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
      return `<div class="aio-box aio-${o.arrangement}" data-aio="aiosectortower"><div class="aio-content"><div class="aio-heading"><span class="aio-label">Sectors</span><span class="aio-pill${m.status === 'On track' ? ' aio-live' : ''}">${esc(m.status === 'On track' ? 'Live' : m.status)}</span></div><div class="aio-sec aio-sec-tower${dense ? ' aio-sec-dense' : ''}" style="--aio-sec-cols:${cols};--aio-sec-w:${Math.round(width * 10) / 10}"><div class="aio-sec-tr aio-sec-th"><span>P</span><span></span><span class="aio-sec-n">Driver</span>${head}${o.sectorlap ? '<span class="aio-sec-lap">Last</span>' : ''}</div>${m.any ? rows : noSectors}</div></div></div>`;
    }
    if (type === 'aiosectors') {
      const gap = Number.isFinite(m.lastGap)
        ? (m.lastGap > 0 ? '+' : m.lastGap < 0 ? '−' : '') + (Math.abs(m.lastGap) / 1000).toFixed(3)
        : '';
      body = m.sec
        ? `<div class="aio-sec">${secRow(m.sec.now, m.sec.n, k => `S${k + 1}`)}` +
          (o.sectorlast
            ? `<div class="aio-sec-foot"><span>Last lap</span><b>${esc(m.last || '—')}${gap ? `<i class="aio-sec-gap aio-tc-${esc(m.lastGap > 0 ? 'slow' : m.lastKind === 'purple' ? 'best' : 'pb')}">${esc(gap)}</i>` : ''}</b></div>`
            : '') +
          '</div>'
        : `<div class="aio-sec">${noSectors}</div>`;
    }
    if (type === 'aiobestsectors') {
      const toFind = Number.isFinite(m.sec?.ideal) && Number.isFinite(m.sec?.bestLap) ? m.sec.ideal - m.sec.bestLap : null;
      body = m.sec
        ? `<div class="aio-sec">${secRow(m.sec.best, m.sec.n, k => `Best S${k + 1}`)}` +
          (o.ideal
            ? `<div class="aio-sec-ideal"><small>Ideal lap</small><small>To find</small><b>${esc(Number.isFinite(m.sec.ideal) ? E.fmtTime(m.sec.ideal) : '—')}</b><em>${esc(toFind == null ? '—' : (toFind < 0 ? '−' : '') + (Math.abs(toFind) / 1000).toFixed(3))}</em></div>`
            : '') +
          `<div class="aio-sec-foot"><span>Best lap</span><b>${esc(m.best || '—')}</b></div>` +
          '</div>'
        : `<div class="aio-sec">${noSectors}</div>`;
    }
    if (type === 'aiolane')
      body =
        identity() +
        lap() +
        (o.gap
          ? `<div class="aio-foot${m.gap === 'Leader' ? ' aio-lead' : ''}"><span>Gap to leader</span><b>${m.gap || '—'}</b></div>`
          : '');
    if (type === 'aiotiming') body = timing();
    if (type === 'aiodriver')
      body =
        identity() +
        lap() +
        '<div class="aio-rule"></div>' +
        timing() +
        (o.stint && m.stintInfo
          ? `<div class="aio-stint"><span><small>Stint</small><b>${esc(m.stintInfo.time)} · ${esc(m.stintInfo.laps)} ${m.stintInfo.laps === 1 ? 'lap' : 'laps'}</b></span>${m.stintInfo.next ? `<span><small>Next</small><b>${esc(m.stintInfo.next)}</b></span>` : ''}<span class="aio-stint-chip">${esc(m.stintInfo.chip)}</span></div>`
          : '') +
        (o.history && m.history?.length
          ? `<div class="aio-hist"><small>Last ${m.history.length} ${m.history.length === 1 ? 'lap' : 'laps'}</small><span>${m.history.map((k: string) => `<i class="aio-h-${esc(k)}"></i>`).join('')}</span></div>`
          : '') +
        (o.fuel || o.tyres || o.pace
          ? `<div class="aio-systems" style="--aio-system-count:${[o.fuel, o.tyres, o.pace].filter(Boolean).length}">${o.fuel ? sys('Fuel', m.fuel.value, m.fuel.percent, '', 'aio-fuel') : ''}${o.tyres ? sys(m.tyres.name === 'Tyres' ? 'Tyres' : 'Tyres · ' + m.tyres.name, m.tyres.value, m.tyres.percent, '', 'aio-tyres', m.tyres.color) : ''}${o.pace ? sys('Push & Save', m.pace.value, null, m.pace.note, 'aio-pace aio-' + (['push', 'normal', 'save'].includes(m.pace.kind) ? m.pace.kind : 'off')) : ''}</div>`
          : '');
    if (type === 'aiopit')
      body = `<div class="aio-service">${fact(m.serviceLabel, m.service.value, true)}<p>${esc(m.service.note)}</p>${Number.isFinite(m.service.progress) ? meter(m.service.progress * 100) : ''}</div><div class="aio-lines">${line('Fuel', m.fuel.value, true)}${line('Tyres', m.tyres.note || m.tyres.value)}${o.repairs ? `<div class="aio-line"><span>Repairs</span><strong>${m.repairs || 'Off'}</strong></div>` : ''}${o.penalties ? line('Pit penalties', m.penalty.value, true) + `<p class="aio-note">${esc(m.penalty.note)}</p>` : ''}${o.mandatory ? line('Mandatory stops', m.mandatory) : ''}</div>`;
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
    if (type === 'aiostrategy')
      body = `<div class="aio-facts aio-range">${fact('Fuel range', m.range.value, true)}${fact('Tyre life', m.tyres.left)}</div><p class="aio-note">${esc(m.range.note)} · ${esc(m.tyres.name)}</p><div class="aio-rule"></div>${line('Push & Save', m.pace.value)}<p class="aio-note">${esc(m.pace.note)}</p>${o.multipliers ? `<div class="aio-foot">${line('Fuel use', Number.isFinite(m.pace.fuel) ? '×' + m.pace.fuel.toFixed(2) : 'Off')}${line('Tyre wear', Number.isFinite(m.pace.tyres) ? '×' + m.pace.tyres.toFixed(2) : 'Off')}</div>` : ''}`;
    if (type === 'aioresults')
      body =
        identity() +
        '<div class="aio-rule"></div>' +
        `<div class="aio-facts">${fact('Laps driven', m.laps, true)}${fact('Best legal lap', m.best, false, false, m.fast ? 'fast' : '')}${fact('Gap to leader', m.gap, false, true, leads(m.gap))}</div><div class="aio-foot">${o.total ? `<span>Total time <b>${m.total || '—'}</b></span>` : ''}${o.points ? `<span>Championship / heat points <b>${esc(m.points ?? '—')}</b></span>` : ''}</div>`;
    const label =
      type === 'aioresults'
        ? m.final
          ? m.position === 1 && !['Disqualified', 'Retired'].includes(m.status)
            ? 'Winner'
            : 'Results'
          : 'Provisional results'
        : type === 'aiorace'
          ? 'Race Overview'
          : m.virtualRival
            ? 'Virtual rival'
            : SECTOR_CAR.includes(type)
              ? `Car ${m.lane} · ${m.name}${type === 'aiobestsectors' ? ' · best sectors' : ''}`
              : `Car ${m.lane}`;
    // (the heading: the lane's number plate (a theme shows it), the label and the state as a pill; the box carries the place, for the leader's look)
    const live = m.status === 'On track',
      place = Number.isInteger(m.position) && m.position >= 1 ? ` data-aio-p="${m.position}"` : '';
    return `<div class="aio-box aio-${o.arrangement}" data-aio="${type}"${place}${type === 'aioresults' && m.final && !['Disqualified', 'Retired'].includes(m.status) && m.position >= 1 && m.position <= 3 ? ` data-medal="${['gold', 'silver', 'bronze'][m.position - 1]}"` : ''}><div class="aio-content"><div class="aio-heading">${SECTOR_CAR.includes(type) && m.roundel ? `<span class="aio-sec-ro">${m.roundel}</span>` : type !== 'aiorace' && Number.isInteger(m.lane) ? `<span class="aio-plate" aria-hidden="true">${esc(m.lane)}</span>` : ''}<span class="aio-label">${esc(label)}</span>${type !== 'aiorace' ? `<span class="aio-pill${live ? ' aio-live' : ''}">${esc(live ? 'Live' : m.status)}</span>` : ''}</div>${body}</div></div>`;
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
        status: type === 'aioresults' ? 'Finished' : 'On track',
        final: type === 'aioresults',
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
        fuel: { value: '62%', percent: 62 },
        tyres: { value: '74%', percent: 74, name: 'Soft', left: '23 laps', note: 'Fitting Medium · 8.0 s' },
        pace: { value: 'PUSH', kind: 'push', note: '−2.4% pace', fuel: 1.22, tyres: 1.35 },
        range: { value: '≈ 18.4 laps', note: 'Estimated · last 5 clean laps' },
        service: { value: '00:18.0', note: 'Service in progress · includes 5 s penalty', progress: 0.4 },
        serviceLabel: 'Service stop',
        penalty: { value: '00:05.0', note: '1 pit penalty' },
        repairs: 'No damage',
        mandatory: '1 stop remaining',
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
        points: 25
      },
      opt
    );
  }
  // The shape of a card follows its widget (2026-12 redesign): wide (a strip), standard, square or tall, from its width and height, unless the
  // Arrangement says (Wide, Stacked = tall, Compact = the small version). Every size in allinone.css comes from the card's own size (container
  // units); a card under 170 layout units high is small (the car line and the system details go, the bars stay): the layout's size, so the
  // editor at any zoom and every screen agree (layoutHeight; without one, 210 pixels).
  function shapeOf(width: number, height: number, arrangement: string, layoutHeight?: number) {
    const small = arrangement === 'compact' || (Number(layoutHeight) > 0 ? Number(layoutHeight) < 170 : height > 0 && height < 210);
    if (arrangement === 'wide') return { shape: 'wide', small: false };
    if (arrangement === 'stacked') return { shape: 'tall', small };
    const r = height > 0 ? width / height : 1.6;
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
        f = shapeOf(rootEl.clientWidth, rootEl.clientHeight, arrangement, Number(w.h));
      // (how far the card sits in from the widget's own edges (its padding, the title above it): the wash behind it reaches them)
      // (Frame places the card with left, top, right and bottom in pixels, fractions too: those first, whole pixels from the layout else)
      // (not with padding of the widget's own, nor over a title: then the card keeps to its box)
      const ownRoom =
        !!widget &&
        (widget.classList.contains('ws-spacing') || widget.hasAttribute('data-wd-padding') || !!widget.querySelector(':scope > .lw-title'));
      if (widget && rootEl.offsetParent === widget && !ownRoom) {
        const side = (k: 'left' | 'top' | 'right' | 'bottom', measured: number) => {
          const v = parseFloat(rootEl.style[k]);
          return Math.max(0, Number.isFinite(v) ? v : measured);
        };
        el.style.setProperty('--aio-bl', side('left', rootEl.offsetLeft) + 'px');
        el.style.setProperty('--aio-bt', side('top', rootEl.offsetTop) + 'px');
        el.style.setProperty('--aio-br', side('right', widget.clientWidth - rootEl.offsetLeft - rootEl.offsetWidth) + 'px');
        el.style.setProperty('--aio-bb', side('bottom', widget.clientHeight - rootEl.offsetTop - rootEl.offsetHeight) + 'px');
      } else for (const k of ['--aio-bl', '--aio-bt', '--aio-br', '--aio-bb']) el.style.removeProperty(k);
      el.style.setProperty('--aio-fl', Math.max(0, Number(valueMin) || 0) + 'px');
      el.style.setProperty('--aio-sfl', Math.max(0, Number(supportMin) || 0) + 'px');
      if (el.dataset.shape !== f.shape) el.dataset.shape = f.shape;
      if (f.small) el.dataset.small = '1';
      else delete el.dataset.small;
      const manual = t.mode === 'manual';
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
        [...content.querySelectorAll('.aio-fact b,.aio-system strong,.aio-who>strong,.aio-rx-flag b,.aio-rx-big b,.aio-rx-clock b')].every(
          n => n.scrollWidth <= n.clientWidth + 1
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
            content.querySelector('.aio-rx-big b') ||
            content.querySelector('.aio-fact.aio-primary b') ||
            content.querySelector('.aio-fact b') ||
            content.querySelector('.aio-who>strong'),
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
      if (result.fits) fitCache.set(rootEl, { key, factor: result.size / 100, wanted });
      else fitCache.delete(rootEl);
      ok = result.fits && ok;
    }
    return ok;
  }
  const api = { TYPES, DEFINITIONS, options, clean, applyPreset, read, html, sample, fit, shapeOf, fitStats, textInside, followLane };
  root.AllInOne = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var AllInOne: typeof AllInOneLib;
