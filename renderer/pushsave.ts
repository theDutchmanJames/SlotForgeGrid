// Push & Save changes tyre and fuel consumption, never measured lap time.
// Current systems use the independently configured driver benchmark as normal pace;
// faster laps push and slower laps save. Historical records without a mode retain
// the legacy model: the Fuel System reference (or personal/race best) is flat out,
// with normal and saving thresholds above it. Full-yellow saving is an explicit
// exception; yellow laps never teach either model its normal driving pace.
// The wear of a lap is the usual wear of the Tyre Wear System (and the usual litres of the Fuel System) times a number between 1 + extra and 1 - saving. Lap times and grip are never touched.
// This file holds the rules and the words and nothing else (no screen, no clock), so they can be tested on their own; engine.js uses it.
// Race systems rework (docs/previews/race-systems-bop-classes-endurance.html, section 5): BC8 on oXigen the effort is read from the trigger,
// not the lap time, so traffic and a deslot no longer look like saving: a lap whose mean trigger is 8 % above the driver's own median pushes,
// 10 % below saves (Carrera has no trigger: the lap time, as before). BC9 a push-to-pass costs 0.5 fuel and 1 % tyre life (attach: R.pushCharge,
// which the oXigen binding calls for every push; Resources' push charges are spent there too, BC10).
const PushSaveLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  const num = (v: string | number | undefined, d: number, lo: number, hi: number) => {
    const n = Number(String(v ?? '').replace(',', '.'));
    return v === '' || v === null || v === undefined || !Number.isFinite(n) ? d : Math.min(hi, Math.max(lo, n));
  };
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const isPace = (p?: number | null) => typeof p === 'number' && p >= 0; // (null and undefined are no pace: null >= 0 is true in JavaScript)
  const BAND = 1; // normal pace is the pace of the setting plus or minus this many percent (PUSH is faster than that, SAVE slower)
  // what a new system starts with (the numbers of the Standard preset)
  // New systems use each driver's selected rolling pace benchmark. Records made before this change
  // have no mode and deliberately retain their original best-lap/reference rules.
  const DEFAULTS = {
    mode: 'median',
    normal: 3,
    pushAt: 3,
    saveAt: 8,
    from: 3,
    slow: 150,
    yellowSave: 'on',
    tyres: 'on',
    tyreExtra: 40,
    tyreSave: 30,
    fuel: 'on',
    fuelExtra: 25,
    fuelSave: 20,
    effort: 'trigger',
    trigPush: 8,
    trigSave: 10,
    pushFuel: 0.5,
    pushTyre: 1
  };
  const EFFORT = [
    ['lap', 'The lap time'],
    ['trigger', 'The trigger']
  ];
  /** (BC8, BC9) the trigger effort and the push costs of a record or a config (an older record gets the defaults) */
  const effortOf = (r: Record<string, unknown>) => ({
    effort: (r.effort === 'lap' ? 'lap' : 'trigger') as 'lap' | 'trigger',
    trigPush: r2(num(r.trigPush as number, DEFAULTS.trigPush, 0.5, 100)),
    trigSave: r2(num(r.trigSave as number, DEFAULTS.trigSave, 0.5, 100)),
    pushFuel: r2(num(r.pushFuel as number, DEFAULTS.pushFuel, 0, 100)),
    pushTyre: r2(num(r.pushTyre as number, DEFAULTS.pushTyre, 0, 100))
  });
  // the ready-made systems of the form: only the four wear numbers change
  const PRESETS = {
    standard: {
      name: 'Standard',
      note: 'In between: flat out wears 40% more tyres and 25% more fuel, the most saving wears 30% and 20% less',
      values: { tyreExtra: 40, tyreSave: 30, fuelExtra: 25, fuelSave: 20 }
    },
    gentle: { name: 'Gentle', note: 'Changes the wear a little', values: { tyreExtra: 20, tyreSave: 15, fuelExtra: 12, fuelSave: 10 } },
    strong: {
      name: 'Strong',
      note: 'Pushing is expensive and saving is worth it',
      values: { tyreExtra: 80, tyreSave: 50, fuelExtra: 50, fuelSave: 35 }
    }
  };
  const PRESET_KEYS = ['standard', 'gentle', 'strong'];
  const defaults = () => ({ ...DEFAULTS });
  // App Settings > Calculations chooses the pace reference of new-model systems.
  // "last" is the previous valid lap: a lap cannot use itself as its own reference.
  const BENCHMARKS = [
    ['median', 'Median of recent valid laps', 'The middle pace. One unusually quick or slow lap cannot pull it far.'],
    ['average', 'Average of recent valid laps', 'Every valid lap has equal influence.'],
    ['weighted', 'Recent-weighted average', 'Oldest to newest samples have weights 1, 2, 3 and so on.'],
    ['trimmed', 'Trimmed average', 'Discard the fastest and slowest 10% (rounded down), then average the rest.'],
    ['last', 'Previous valid lap', 'Each lap responds to the driver’s most recent clean pace.'],
    ['best', 'Best valid lap in this race', 'The quickest clean lap sets a demanding reference.'],
    ['track', 'Track target lap time', 'Uses the active track’s saved target time.']
  ];
  const benchmarkOf = (v: unknown) => (BENCHMARKS.some(x => x[0] === v) ? (v as string) : 'median');
  const benchmarkInfo = (v: unknown) => BENCHMARKS.find(x => x[0] === benchmarkOf(v));
  const responsePolicy = (s: any = {}) => ({
    // any: the settings as saved (each field is checked here)
    custom: s.custom === true,
    strength: num(s.strength, 1, 0, 3),
    minimum: num(s.minimum, 0.5, 0.1, 1),
    maximum: num(s.maximum, 1.5, 1, 3),
    combine: ['both', 'tyres', 'pushsave'].includes(s.combine) ? s.combine : 'both'
  });
  const estimatePolicy = (s: any = {}) => ({
    // any: the settings as saved (each field is checked here)
    gapMethod: s.gapMethod === 'average' ? 'average' : 'median',
    gapWindow: Math.round(num(s.gapWindow, 0, 0, 1000)),
    fuelMethod: s.fuelMethod === 'median' ? 'median' : 'average',
    fuelWindow: num(s.fuelWindow, 0, 0, 20) > 0 ? Math.max(3, Math.round(num(s.fuelWindow, 0, 0, 20))) : 0
  });
  // New races have one pace-wear owner. responsePolicy remains for frozen legacy races.
  const calculationSettings = (s: any = {}) => ({
    // any: the settings as saved (each field is checked here)
    response: responsePolicy({ combine: 'pushsave' }),
    estimates: estimatePolicy(s.raceEstimates || {})
  });
  const average = (xs: number[]) => (xs.length ? xs.reduce((sum: number, n: number) => sum + n, 0) / xs.length : 0);
  // A zero window means all eligible history; zero minimum keeps method defaults.
  const pacePolicy = (value: any = {}) => {
    // any: the settings as saved (each field is checked here)
    value = value || {};
    const window = Math.round(num(value.window, 0, 0, 1000));
    const minimum = Math.round(num(value.minimum, 0, 0, 1000));
    return { window, minimum: window ? Math.min(window, minimum) : minimum };
  };
  const policyFromSettings = (s: any = {}, prefix = 'pushSave') => ({
    // any: the settings as saved, read by key (each field is checked here)
    benchmark: benchmarkOf(s[prefix + 'Benchmark']),
    pacePolicy: pacePolicy({ window: s[prefix + 'Window'], minimum: s[prefix + 'Minimum'] })
  });
  const benchmark = (kind: string | undefined, laps: number[] | null | undefined, trackTarget: number | undefined, policy: unknown) => {
    const rules = pacePolicy(policy),
      k = benchmarkOf(kind);
    let list = Array.isArray(laps) ? laps.filter(n => Number.isFinite(n) && n > 0) : [];
    if (rules.window) list = list.slice(-rules.window);
    if (k === 'track') return Number.isFinite(Number(trackTarget)) && Number(trackTarget) > 0 ? Number(trackTarget) : 0;
    const minimum = rules.minimum || (k === 'last' || k === 'best' ? 1 : 3);
    if (list.length < minimum) return 0;
    if (k === 'last') return list.length ? list[list.length - 1] : 0;
    if (k === 'best') return list.length ? Math.min(...list) : 0;
    if (k === 'average') return average(list);
    if (k === 'weighted') return list.reduce((s, n, i) => s + n * (i + 1), 0) / ((list.length * (list.length + 1)) / 2);
    const sorted = list.slice().sort((a, b) => a - b),
      middle = Math.floor(sorted.length / 2);
    if (k === 'trimmed') {
      const trim = Math.floor(sorted.length / 10);
      return average(trim ? sorted.slice(trim, -trim) : sorted);
    }
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  };

  // The settings the engine uses, from a record of the database (null: there is no system). Percentages stay percentages (3 is 3%).
  function clean(rec: any) {
    // any: parsed JSON, checked below (a record of the database)
    if (!rec || typeof rec !== 'object') return null;
    const mode = rec.mode === 'median' ? 'median' : 'legacy';
    const normal = r2(num(rec.normal, DEFAULTS.normal, 0, 50));
    const pushAt = r2(num(rec.pushAt, DEFAULTS.pushAt, 0.1, 50));
    let saveAt = r2(num(rec.saveAt, DEFAULTS.saveAt, 0, 100));
    if (mode === 'legacy' && saveAt <= normal) saveAt = r2(normal + 1);
    else if (mode === 'median') saveAt = Math.max(0.1, saveAt); // (the saving needs some room to grow in)
    const side = (on: string, extra: string, save: string, d: number[]) => ({
      on: rec[on] !== 'off',
      extra: r2(num(rec[extra], d[0], 0, 500)),
      save: r2(num(rec[save], d[1], 0, 90))
    });
    return {
      mode,
      ...(rec.pacePolicy ? { pacePolicy: pacePolicy(rec.pacePolicy) } : {}),
      benchmark: benchmarkOf(rec.benchmark),
      trackTarget: Math.max(0, num(rec.trackTarget, 0, 0, 3600) * 1000),
      normal,
      pushAt,
      saveAt,
      from: Math.round(num(rec.from, DEFAULTS.from, 1, 100)),
      slow: r2(num(rec.slow, DEFAULTS.slow, 101, 1000)),
      yellowSave: rec.yellowSave !== 'off',
      tyres: side('tyres', 'tyreExtra', 'tyreSave', [DEFAULTS.tyreExtra, DEFAULTS.tyreSave]),
      fuel: side('fuel', 'fuelExtra', 'fuelSave', [DEFAULTS.fuelExtra, DEFAULTS.fuelSave]),
      ...effortOf(rec)
    };
  }
  // The settings of an engine from a config that was cleaned before (clean(), possibly sent to another window): the same numbers, made safe again. null: no system.
  function fromConfig(x: any) {
    // any: parsed JSON, checked below (a config cleaned before, maybe sent from another window)
    if (!x || typeof x !== 'object') return null;
    const mode = x.mode === 'median' ? 'median' : 'legacy';
    const normal = r2(num(x.normal, DEFAULTS.normal, 0, 50));
    const pushAt = r2(num(x.pushAt, DEFAULTS.pushAt, 0.1, 50));
    let saveAt = r2(num(x.saveAt, DEFAULTS.saveAt, 0, 100));
    if (mode === 'legacy' && saveAt <= normal) saveAt = r2(normal + 1);
    else if (mode === 'median') saveAt = Math.max(0.1, saveAt);
    const side = (s: any, d: number[]) => ({
      // any: a side of that config (checked below)
      on: !s || s.on !== false,
      extra: r2(num(s && s.extra, d[0], 0, 500)),
      save: r2(num(s && s.save, d[1], 0, 90))
    });
    return {
      mode,
      ...(x.pacePolicy ? { pacePolicy: pacePolicy(x.pacePolicy) } : {}),
      benchmark: benchmarkOf(x.benchmark),
      trackTarget: Math.max(0, num(x.trackTarget, 0, 0, 3600000)),
      normal,
      pushAt,
      saveAt,
      from: Math.round(num(x.from, DEFAULTS.from, 1, 100)),
      slow: r2(num(x.slow, DEFAULTS.slow, 101, 1000)),
      yellowSave: x.yellowSave !== false,
      tyres: side(x.tyres, [DEFAULTS.tyreExtra, DEFAULTS.tyreSave]),
      fuel: side(x.fuel, [DEFAULTS.fuelExtra, DEFAULTS.fuelSave]),
      ...effortOf(x)
    };
  }

  // The ready-made system whose four wear numbers a system has ('' = its own numbers), from a record or the values of the form (1.76.0: the form marks the button of that system). An empty or unreadable
  // box counts as the number a new system starts with, as the race does, so a system with empty boxes is the Standard one.
  function presetOf(rec: unknown) {
    const c = clean(rec && typeof rec === 'object' ? rec : {});
    return (
      PRESET_KEYS.find(k => {
        const p = (PRESETS as Record<string, { values: Record<string, number> }>)[k].values;
        return (
          c!.tyres.extra === p.tyreExtra && c!.tyres.save === p.tyreSave && c!.fuel.extra === p.fuelExtra && c!.fuel.save === p.fuelSave
        );
      }) || ''
    );
  }

  // how many percent a lap is slower than the reference lap (0 for a lap that is as fast or faster; null when there is nothing to compare)
  const paceOf = (lapMs: number, refMs: number) =>
    lapMs > 0 && refMs > 0 ? Math.max(0, Math.round((lapMs / refMs - 1) * 100 * 1000) / 1000) : null;
  // the number the wear is multiplied by at a pace p (percent over the reference), for 'tyres' or 'fuel': 1 + extra at p = 0 (flat out), 1 at normal pace, 1 - saving from the most saving pace on
  function mult(cfg: SF.PushSaveSettings, what: 'tyres' | 'fuel', p: any) {
    // any: a pace (percent), or null for none: isPace checks it
    const s = cfg && cfg[what];
    if (!s || !s.on || !isPace(p)) return 1;
    const m =
      p <= cfg.normal
        ? 1 + (s.extra / 100) * (cfg.normal > 0 ? (cfg.normal - p) / cfg.normal : 1)
        : 1 - (s.save / 100) * Math.min(1, (p - cfg.normal) / (cfg.saveAt - cfg.normal));
    return Math.round(m * 10000) / 10000;
  }
  // Benchmark model: zero is the selected driver pace reference. Negative is
  // faster (push), positive slower (save); both ends ease linearly to the maximum.
  function medianMult(cfg: SF.PushSaveSettings, what: 'tyres' | 'fuel', p: number) {
    const s = cfg && cfg[what];
    if (!s || !s.on || !Number.isFinite(p)) return 1;
    const m = p < 0 ? 1 + (s.extra / 100) * Math.min(1, -p / cfg.pushAt) : 1 - (s.save / 100) * Math.min(1, p / cfg.saveAt);
    return Math.round(m * 10000) / 10000;
  }
  // PUSH (faster than normal pace), NORMAL, SAVE (slower)
  function kind(cfg: SF.PushSaveSettings | null | undefined, p: any) {
    // any: a pace (percent), or null for none: isPace checks it
    if (!cfg || !isPace(p)) return 'normal';
    const band = Math.min(BAND, cfg.normal / 2);
    return p < cfg.normal - band ? 'push' : p > cfg.normal + band ? 'save' : 'normal';
  }
  const medianKind = (p: number) => (!Number.isFinite(p) || Math.abs(p) < 0.001 ? 'normal' : p < 0 ? 'push' : 'save');
  // What a lap does to the wear. o: { lapMs, ref (ms, 0 = none), lapNo (1 is the first lap), pit (a lap with a stop), resumed (the first lap after a pause), yellow (a full lap under the yellow flag or the Safety Car) }
  // -> { p, kind, tyres, fuel, why }: why is '' when the pace counts, else 'off', 'pit', 'resumed', 'noref', 'early' or 'slow' (the lap wears as usual).
  function lapEffect(cfg: SF.PushSaveSettings | null | undefined, o: SF.PushSaveLapFacts) {
    const usual = (why: string) => ({ p: null, kind: 'normal', tyres: 1, fuel: 1, why });
    if (!cfg) return usual('off');
    if (o.pit) return usual('pit');
    if (o.resumed) return usual('resumed');
    if (o.deslot) return usual('deslot'); // (review FS9: a deslot is no saving)
    if (cfg.mode === 'median' && o.red) return usual('red');
    if (cfg.mode === 'median' && o.yellow) {
      if (!cfg.yellowSave || o.lapNo < cfg.from) return usual('yellow');
      return {
        p: null,
        kind: 'save',
        tyres: cfg.tyres.on ? 1 - cfg.tyres.save / 100 : 1,
        fuel: cfg.fuel.on ? 1 - cfg.fuel.save / 100 : 1,
        why: 'yellowSave'
      };
    }
    if (!(o.ref > 0) || !(o.lapMs > 0))
      return usual(
        cfg.mode === 'median' && ['median', 'average', 'weighted', 'trimmed'].includes(benchmarkOf(cfg.benchmark)) ? 'median' : 'noref'
      );
    if (!(o.lapNo >= cfg.from)) return usual('early');
    // (BC8) the trigger against the driver's own median: 8 % above pushes, 10 % below saves (p as the lap time's: negative is a push)
    if (cfg.effort === 'trigger' && typeof o.trig === 'number' && Number.isFinite(o.trig) && Number(o.trigRef) > 0) {
      const e = Math.round((o.trig / Number(o.trigRef) - 1) * 100 * 1000) / 1000,
        k = e >= Number(cfg.trigPush ?? DEFAULTS.trigPush) ? 'push' : e <= -Number(cfg.trigSave ?? DEFAULTS.trigSave) ? 'save' : 'normal',
        m = (s: { on: boolean; extra: number; save: number }) =>
          !s.on
            ? 1
            : k === 'push'
              ? Math.round((1 + s.extra / 100) * 10000) / 10000
              : k === 'save'
                ? Math.round((1 - s.save / 100) * 10000) / 10000
                : 1;
      return { p: -e, kind: k, tyres: m(cfg.tyres), fuel: m(cfg.fuel), why: '', src: 'trigger' };
    }
    if (cfg.mode === 'median') {
      const p = Math.round((o.lapMs / o.ref - 1) * 100 * 1000) / 1000;
      if (!(o.yellow && cfg.yellowSave) && o.lapMs > (o.ref * cfg.slow) / 100) return { ...usual('slow'), p };
      return { p, kind: medianKind(p), tyres: medianMult(cfg, 'tyres', p), fuel: medianMult(cfg, 'fuel', p), why: '' };
    }
    const p = paceOf(o.lapMs, o.ref);
    if (!(o.yellow && cfg.yellowSave) && o.lapMs > (o.ref * cfg.slow) / 100) return { ...usual('slow'), p };
    return { p, kind: kind(cfg, p), tyres: mult(cfg, 'tyres', p), fuel: mult(cfg, 'fuel', p), why: '' };
  }

  // ---- the words ----
  const KIND_TEXT = { push: 'PUSH', normal: 'NORMAL', save: 'SAVE' };
  const kindText = (k: string) => (KIND_TEXT as Record<string, string>)[k] || 'NORMAL';
  const pctText = (p?: number | null) =>
    p === null || p === undefined || !Number.isFinite(p) ? '' : `${p >= 0 ? '+' : ''}${(Math.round(p * 10) / 10).toFixed(1)}%`;
  const multText = (m: number) => `×${(Math.round((Number(m) || 0) * 100) / 100).toFixed(2)}`;
  const rangeText = (cfg: SF.PushSaveSettings | null | undefined, what: 'tyres' | 'fuel') => {
    const s = cfg && cfg[what];
    return s && s.on ? `${multText(1 + s.extra / 100)} to ${multText(1 - s.save / 100)}` : 'unchanged';
  };
  const pctShort = (n: number) => String(Math.round(n * 100) / 100);
  // the rules in one line (the Rules of this race card, the race log): "Push and Save: normal pace is the best lap +3%; tyres ×1.40 to ×0.70, fuel ×1.25 to ×0.80"
  function rulesText(cfg: SF.PushSaveSettings | null | undefined) {
    if (!cfg) return '';
    const parts = [];
    if (cfg.tyres.on) parts.push(`tyres ${rangeText(cfg, 'tyres')}`);
    if (cfg.fuel.on) parts.push(`fuel ${rangeText(cfg, 'fuel')}`);
    const pace =
      cfg.mode === 'median'
        ? `the selected driver pace benchmark is normal use (full push ${pctShort(cfg.pushAt)}% faster, full save ${pctShort(cfg.saveAt)}% slower)`
        : `normal pace is the best lap +${pctShort(cfg.normal)}%`;
    return pace + (parts.length ? '; ' + parts.join(', ') : '; no wear is changed');
  }
  // why a lap wears as usual (the lap review and the folder)
  const WHY_TEXT = {
    pit: 'a lap with a stop',
    resumed: 'the first lap after a pause',
    red: 'a red-flag interrupted lap',
    yellow: 'a yellow-flag lap',
    yellowSave: 'full saving under yellow',
    noref: 'no reference lap yet',
    median: 'more eligible laps are needed for the selected pace benchmark',
    early: 'the effect has not started yet',
    slow: 'a very slow lap'
  };
  const whyText = (w: string | null | undefined) => (WHY_TEXT as Record<string, string>)[w!] || '';
  const sourceText = (s: string) =>
    s === 'record'
      ? 'record'
      : s === 'race'
        ? 'this race'
        : s === 'track'
          ? 'track target'
          : s === 'manual'
            ? 'manual target'
            : s === 'median'
              ? 'median'
              : s === 'average'
                ? 'average'
                : s === 'weighted'
                  ? 'weighted average'
                  : s === 'trimmed'
                    ? 'trimmed average'
                    : s === 'last'
                      ? 'previous lap'
                      : s === 'best'
                        ? 'best race lap'
                        : '';

  /** the median of a list (null for none): the driver's own trigger median (BC8) */
  function medianOf(list: number[] | null | undefined) {
    const v = (list || []).filter(x => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
    if (!v.length) return null;
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  }
  const DF = (): typeof DeviceFactsLib => root.DeviceFacts || require!('./devicefacts.js');
  /** (BC8, BC9) the effort and the push costs in one line */
  function effortText(cfg: SF.PushSaveSettings | null | undefined, device?: string) {
    if (!cfg) return '';
    const e = effortOf(cfg as unknown as Record<string, unknown>);
    const read =
      e.effort === 'trigger' && (!DF().isDevice(device) || DF().use(device, 'effortTrigger')) // (no device given: as the system says)
        ? `effort from the trigger: ${e.trigPush} % above the driver's own median pushes, ${e.trigSave} % below saves`
        : 'effort from the lap time';
    const cost =
      e.pushFuel > 0 || e.pushTyre > 0
        ? `; a push-to-pass costs ${[e.pushFuel > 0 ? e.pushFuel + ' fuel' : '', e.pushTyre > 0 ? e.pushTyre + ' % tyre' : ''].filter(Boolean).join(' and ')}`
        : '';
    return read + cost;
  }
  // ---- the engine: what a push-to-pass costs (BC9), and Resources' push charges (BC10) ----
  function attach(R: any, cfg: any) {
    // any: the engine's race, given pushCharge here; any: the race config, read by name
    const PS = fromConfig(cfg.pushsave);
    R.pushCharge = (i: number, t: number) => {
      const c: SF.Car = R.cars[i];
      if (!c || R.status !== 'running' || c.done) return false;
      if (R.resourcePush && !R.resourcePush(c, t)) return false; // (BC10: no push charge left)
      if (!PS || !R.systemEnabled('pushsave')) return true;
      const e = effortOf(PS as unknown as Record<string, unknown>);
      const fuel = e.pushFuel > 0 && R.fuel && R.fuel.on ? Math.min(c.fuel, e.pushFuel) : 0,
        tyre = e.pushTyre > 0 && R.tyrewear ? Math.min(c.twLife, e.pushTyre) : 0;
      if (fuel > 0) c.fuel = Math.round((c.fuel - fuel) * 1e6) / 1e6;
      if (tyre > 0) c.twLife = Math.round((c.twLife - tyre) * 1e6) / 1e6;
      if (fuel > 0 || tyre > 0) R.logEvent('pushcost', i, t, { fuel, tyre });
      return true;
    };
  }
  // (the race setup's summary "What an incident costs", incidentledger.ts) the line of Push & Save: a push-to-pass
  const IL0 = typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger;
  if (IL0 && IL0.costs)
    IL0.costs.add('pushsave', 'Push & Save', (o: SF.IncidentCostInput) => {
      const rec = o.setup && o.setup.pushSave ? o.find('pushsavesystems', o.setup.pushSave) : null;
      if (!rec) return null;
      const e = effortOf(rec);
      if (!(e.pushFuel > 0 || e.pushTyre > 0)) return null;
      return {
        system: 'Push & Save',
        incident: 'A push-to-pass (oXigen)',
        cost: [e.pushFuel > 0 ? `${e.pushFuel} fuel` : '', e.pushTyre > 0 ? `${e.pushTyre} % tyre` : ''].filter(Boolean).join(' and ')
      };
    });

  const api = {
    EFFORT,
    effortOf,
    medianOf,
    effortText,
    attach,
    responsePolicy,
    estimatePolicy,
    calculationSettings,
    DEFAULTS,
    PRESETS,
    PRESET_KEYS,
    BENCHMARKS,
    BAND,
    defaults,
    pacePolicy,
    policyFromSettings,
    benchmarkOf,
    benchmarkInfo,
    benchmark,
    clean,
    fromConfig,
    presetOf,
    paceOf,
    mult,
    medianMult,
    kind,
    medianKind,
    lapEffect,
    kindText,
    pctText,
    multText,
    rangeText,
    rulesText,
    whyText,
    sourceText
  };
  root.PushSave = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PushSave: typeof PushSaveLib;
