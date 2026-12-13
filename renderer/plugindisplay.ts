// Display API 1 (lanes, up to 8) and 2 (SlotForge Grid: cars, up to Cars.MAX_CARS = 39, with their identity and device fields).
// Data only: this module never evaluates plugin HTML, CSS or JS. docs/PLUGIN-DISPLAYS.md
const PluginDisplayLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const fail = (m: string) => {
      throw Error(m);
    },
    obj = (v: any) => v && typeof v === 'object' && !Array.isArray(v); // any: anything a plugin sent: only a plain object passes
  const check: (v: boolean, m: string) => asserts v = (v: boolean, m: string) => {
    if (!v) fail(m);
  };
  const keys = (v: any, allowed: string[]) => {
    // any: anything a plugin sent, checked to be a plain object before its keys are read
    check(obj(v), 'Expected an object.');
    check(
      Object.keys(v).every(k => allowed.includes(k)),
      'Unsupported display field.'
    );
  };
  const text = (v: unknown, max = 200) => {
    check(typeof v === 'string' && v.length <= max && !/[\x00-\x08\x0b-\x1f]/.test(v), 'Invalid display text.');
    return v;
  };
  const id = (v: unknown) => {
    check(
      typeof v === 'string' && /^[a-z][a-z0-9_-]{0,39}$/.test(v) && !['constructor', 'prototype', '__proto__'].includes(v),
      'Invalid contribution ID.'
    );
    return v;
  };
  const num = (v: any, min: number, max: number): number => {
    // any: anything a plugin sent, checked to be a finite number in range
    check(Number.isFinite(v) && v >= min && v <= max, 'Display number outside range.');
    return v;
  };
  function fields(raw: any[] = []): SF.PluginField[] {
    // any: a plugin's input fields (untrusted), checked one by one
    check(Array.isArray(raw) && raw.length <= 12, 'Too many input fields.');
    const seen = new Set();
    return raw.map((f: any) => {
      // any: a plugin's input field (untrusted), checked key by key
      keys(f, ['id', 'label', 'type', 'default', 'min', 'max', 'choices']);
      const n: SF.PluginField = { id: id(f.id), label: text(f.label, 80), type: f.type };
      check(n.label.trim().length > 0, 'Input label is empty.');
      check(!seen.has(n.id), 'Duplicate input ID.');
      seen.add(n.id);
      check(['text', 'number', 'boolean', 'select'].includes(n.type), 'Unsupported input type.');
      if (n.type === 'number') {
        n.min = num(f.min, -1e9, 1e9);
        n.max = num(f.max, n.min, 1e9);
      }
      if (n.type === 'select') {
        check(Array.isArray(f.choices) && f.choices.length > 0 && f.choices.length <= 24, 'Invalid input choices.');
        n.choices = f.choices.map((v: unknown) => text(v, 100));
        check(new Set(n.choices).size === n.choices!.length, 'Duplicate choices.');
      }
      n.default = value(n, f.default);
      return n;
    });
  }
  function value(f: SF.PluginField, v: unknown) {
    if (f.type === 'text') return text(v, 200);
    if (f.type === 'number') return num(v, f.min!, f.max!);
    if (f.type === 'boolean') {
      check(typeof v === 'boolean', 'Expected on or off.');
      return v;
    }
    check(f.choices!.includes(v as string), 'Unknown choice.');
    return v;
  }
  function inputs(schema: SF.PluginField[], raw: Record<string, unknown> = {}) {
    keys(
      raw,
      schema.map(f => f.id)
    );
    return Object.fromEntries(schema.map(f => [f.id, value(f, raw[f.id] === undefined ? f.default : raw[f.id])]));
  }
  const APIS = [1, 2],
    LANES = 8, // (API 1: the lanes of the analogue timer, slots 0 … 7)
    SNAPSHOT_V2_MAX = 320000; // (API 2: up to 39 cars, each with its values and 100 laps: five times the 64 KB of eight lanes)
  const node = typeof module !== 'undefined';
  const maxCars = (): number => (root.Cars || (node ? require!('./cars') : null))?.MAX_CARS || 39;
  /** the highest slot a car widget of a plugin of this display API may name */
  const lastSlot = (displayApi: unknown) => (displayApi === 2 ? maxCars() - 1 : LANES - 1);
  /** the most distinct plugin displays one race (or preview) asks for at once: three widgets for every car (117 for 39 cars) */
  const maxRequests = () => maxCars() * 3;
  /** the most bytes all those views together may take: 4 KB a view, as the 128 KB of 32 views were */
  const maxBytes = () => maxRequests() * 4000;
  function descriptor(raw: any) {
    // any: a plugin's descriptor (untrusted), checked key by key
    keys(raw, ['api', 'widgets', 'pages', 'tools']);
    check(APIS.includes(raw.api), 'Unsupported display API.');
    const result = { api: raw.api };
    for (const kind of ['widgets', 'pages', 'tools']) {
      const list = raw[kind] || [];
      check(Array.isArray(list) && list.length <= 12, 'Too many contributions.');
      const seen = new Set();
      (result as Record<string, unknown>)[kind] = list.map((d: any) => {
        // any: a contribution of the plugin (untrusted), checked key by key
        keys(d, kind === 'widgets' ? ['id', 'label', 'description', 'scope', 'settings'] : ['id', 'label', 'description', 'settings']);
        const n: SF.PluginContribution = {
          id: id(d.id),
          label: text(d.label, 80),
          description: text(d.description || '', 500),
          settings: fields(d.settings)
        };
        check(n.label.trim().length > 0, 'Contribution label is empty.');
        check(!seen.has(n.id), 'Duplicate contribution ID.');
        seen.add(n.id);
        if (kind === 'widgets') {
          // (API 1: a lane widget; API 2: a car widget)
          check(
            (raw.api === 1 ? ['lane', 'race'] : ['car', 'race']).includes(d.scope),
            raw.api === 1 ? 'Choose lane or race widget scope.' : 'Choose car or race widget scope.'
          );
          n.scope = d.scope;
        }
        return n;
      });
    }
    return result;
  }
  const tones = ['normal', 'muted', 'green', 'amber', 'red', 'blue', 'purple', 'lane'];
  function view(raw: unknown) {
    let count = 0;
    function visit(n: any, depth: number): SF.PluginViewBlock {
      // any: a block of a plugin's view (untrusted), checked key by key
      check(++count <= 64 && depth <= 6, 'Display is too complex.');
      keys(n, ['kind', 'text', 'label', 'value', 'min', 'max', 'tone', 'children', 'points']);
      check(['text', 'metric', 'bar', 'row', 'column', 'line'].includes(n.kind), 'Unknown display block.');
      const o: SF.PluginViewBlock = { kind: n.kind };
      if (n.tone !== undefined) {
        check(tones.includes(n.tone), 'Unknown display tone.');
        o.tone = n.tone;
      }
      if (['text', 'metric'].includes(n.kind)) o.text = text(n.text, 500);
      if (n.label !== undefined) o.label = text(n.label, 120);
      if (n.kind === 'bar') {
        o.min = num(n.min ?? 0, -1e9, 1e9);
        o.max = num(n.max ?? 100, -1e9, 1e9);
        check(o.max > o.min, 'A bar needs a positive range.');
        o.value = num(n.value, o.min, o.max);
      }
      if (n.kind === 'line') {
        check(Array.isArray(n.points) && n.points.length >= 2 && n.points.length <= 120, 'A line needs 2–120 points.');
        o.points = n.points.map((p: unknown) => num(p, -1e9, 1e9));
      }
      if (['row', 'column'].includes(n.kind)) {
        check(Array.isArray(n.children) && n.children.length > 0 && n.children.length <= 16, 'Invalid display children.');
        o.children = n.children.map((x: unknown) => visit(x, depth + 1));
      }
      return o;
    }
    const result = visit(raw, 0);
    check(JSON.stringify(result).length <= 16000, 'Display is too large.');
    return result;
  }
  const esc = (s?: string | number | null) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  function html(raw: unknown) {
    const draw = (n: SF.PluginViewBlock): string => {
      const label = n.label ? `<small>${esc(n.label)}</small>` : '',
        cls = `pd-block pd-${n.kind} pd-${n.tone || 'normal'}`;
      if (n.children) return `<div class="${cls}">${n.children.map(draw).join('')}</div>`;
      if (n.kind === 'bar')
        return `<div class="${cls}">${label}<div class="pd-track" role="meter" aria-label="${esc(n.label || 'Value')}" aria-valuemin="${n.min}" aria-valuemax="${n.max}" aria-valuenow="${n.value}"><i style="width:${(100 * (n.value! - n.min!)) / (n.max! - n.min!)}%"></i></div></div>`;
      if (n.kind === 'line') {
        const lo = Math.min(...n.points!),
          hi = Math.max(...n.points!),
          span = hi - lo || 1;
        return `<div class="${cls}">${label}<svg viewBox="0 0 300 80" role="img" aria-label="${esc(n.label || 'Trend')}"><polyline fill="none" stroke="currentColor" stroke-width="3" points="${n.points!.map((v: number, i: number) => `${3 + (i * 294) / (n.points!.length - 1)},${77 - ((v - lo) * 74) / span}`).join(' ')}"/></svg><small>${esc(lo)} – ${esc(hi)}</small></div>`;
      }
      return `<div class="${cls}">${label}<span>${esc(n.text)}</span></div>`;
    };
    return `<div class="plugin-view">${draw(view(raw))}</div>`;
  }
  const TYPES = new Set(['pluginlane', 'pluginrace']);
  function request(w: SF.Widget) {
    const source = String(w.opt?.pluginView || ''),
      split = source.lastIndexOf('/');
    if (split < 1) return null;
    const plugin = source.slice(0, split),
      item = source.slice(split + 1),
      settings = Object.fromEntries(
        Object.entries(w.opt || {})
          .filter(([k]) => k.startsWith('plugin_'))
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => [k.slice(7), v])
      );
    const lane = w.type === 'pluginlane' ? w.lane : null;
    return { key: JSON.stringify([source, lane, settings]), plugin, item, lane, settings, kind: 'widgets' };
  }
  function content(w: SF.Widget, S: any) {
    // any: the widgets' drawing state (widgets.ts S: the race, its layout and the plugins' views), untyped in the widget files
    const req = request(w);
    if (!req) return { html: html({ kind: 'text', text: 'Choose a plugin widget in Content settings.', tone: 'muted' }) };
    const entry = S.pluginViews !== undefined ? S.pluginViews[req.key] : root.PluginDisplayClient?.read(req, S);
    try {
      return {
        html: entry?.view
          ? html(entry.view).replace(
              'class="plugin-view"',
              `class="plugin-view" style="--pd-lane:${/^#[0-9a-f]{6}$/i.test(S.layout?.laneColors?.[w.lane!]?.bg || '') ? S.layout.laneColors[w.lane!].bg : 'currentColor'}"`
            )
          : html({ kind: 'text', text: entry?.error || 'Plugin unavailable — start it in App Settings → Plugins.', tone: 'muted' })
      };
    } catch {
      return { html: html({ kind: 'text', text: 'Invalid plugin display', tone: 'red' }) };
    }
  }
  const scalar = (v: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(v).filter(
        ([, x]) =>
          x === null ||
          typeof x === 'boolean' ||
          (typeof x === 'number' && Number.isFinite(x)) ||
          (typeof x === 'string' && x.length <= 500)
      )
    );
  // the last 100 laps of a car, with the absolute index of the first and the invalid ones among them
  const lapSample = (c: SF.Car) => {
    const laps = c.laps || [],
      from = Math.max(0, laps.length - 100);
    return {
      lapStartIndex: from,
      lapTimesMs: laps.slice(-100),
      invalidLapIndices: (c.invalid || []).filter((i: number) => i >= from && i < laps.length).slice(-100)
    };
  };
  const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
  // what the timing device and car control know of the car in this slot (null: not known here)
  function device(S: any, slot: number, c: SF.Car) {
    // any: the widgets' drawing state (widgets.ts S), untyped in the widget files
    const cars: SF.Car[] = Array.isArray(S.eng?.cars) ? S.eng.cars : [],
      i = cars.findIndex(x => x && x.lane === slot),
      car = i >= 0 ? cars[i] : c;
    const Inc = root.Incidents || (node ? require!('./incidents') : null),
      CC = root.CarControl || (node ? require!('./carcontrol') : null);
    const events = Array.isArray(S.eng?.events) ? S.eng.events : null,
      n = Inc && events && i >= 0 ? Inc.of(events, i) : null,
      o = CC && S.setup ? CC.options(S.setup) : null,
      lim = o && o.on ? CC.limitOf(car, o) : null;
    const incidents: Record<string, number> = {};
    if (n) for (const [k] of Inc.KINDS) if (Number(n[k]) > 0) incidents[k] = Number(n[k]);
    return {
      deslots: Inc && events && i >= 0 ? incidents.deslots || 0 : null,
      incidents,
      inPitLane: car && car.blockAt !== undefined ? car.blockAt !== null : null,
      speedLimit: lim ? lim.pct : null,
      limitedBy: lim ? lim.why.map((w: { src: string }) => w.src).slice(0, 8) : []
    };
  }
  /** the read-only race data for the plugins: API 2 (cars); the plugin host gives an API 1 plugin its old shape (forApi) */
  function snapshot(S: any) {
    // any: the widgets' drawing state (widgets.ts S: the race and its cars), untyped in the widget files
    const T = root.Timing || (node ? require!('./timing') : null),
      now = S.now;
    const cars = [];
    for (let slot = 0; slot < maxCars(); slot++) {
      const c = S.carByLane(slot);
      if (!c) continue;
      const own = S.layout?.laneColors?.[slot]?.bg,
        Cars = root.Cars || (node ? require!('./cars') : null);
      cars.push({
        slot,
        number: slot + 1,
        colour: HEX.test(String(own || '')) ? String(own) : Cars ? Cars.colourAt(Cars.APP, slot) : null,
        address: Number.isInteger(c.address) && c.address >= 0 && c.address <= 255 ? c.address : null,
        values: scalar(T.composeValues(S, c, now)),
        ...lapSample(c),
        device: device(S, slot, c)
      });
    }
    return {
      api: 2,
      session: String(S.raceId || 'preview'),
      preview: !!S.preview,
      phase: String(S.phase || 'ready'),
      elapsedMs: Math.max(0, S.eng.elapsed(now)),
      track: String(S.track?.name || '').slice(0, 200),
      race: scalar(T.composeValues(S, null, now)),
      cars
    };
  }
  /** a snapshot as a plugin of display API `want` reads it: API 1 gets lanes (slots 0 … 7, the shape it always had), API 2 gets cars */
  function forApi(s: any, want: unknown) {
    // any: a snapshot that cleanSnapshot passed
    if (!s || s.api === want) return s;
    const head = { session: s.session, preview: s.preview, phase: s.phase, elapsedMs: s.elapsedMs, track: s.track, race: s.race };
    const sample = (x: any) => ({
      // any: a lane or a car of a checked snapshot
      ...(x.lapStartIndex === undefined ? {} : { lapStartIndex: x.lapStartIndex }),
      lapTimesMs: x.lapTimesMs,
      invalidLapIndices: x.invalidLapIndices
    });
    if (want === 1)
      return {
        api: 1,
        ...head,
        lanes: s.cars.filter((c: { slot: number }) => c.slot < LANES).map((c: any) => ({ lane: c.slot, values: c.values, ...sample(c) })) // any: a car of a checked snapshot
      };
    return {
      api: 2,
      ...head,
      cars: s.lanes.map((l: any) => ({
        // any: a lane of a checked snapshot
        slot: l.lane,
        number: l.lane + 1,
        colour: null,
        address: null,
        values: l.values,
        ...sample(l),
        device: { deslots: null, incidents: {}, inPitLane: null, speedLimit: null, limitedBy: [] }
      }))
    };
  }
  function cleanSnapshot(s: any) {
    // any: a snapshot for a plugin, checked key by key before it leaves
    check(obj(s) && APIS.includes(s.api), 'Invalid snapshot.');
    const v2 = s.api === 2;
    keys(s, ['api', 'session', 'preview', 'phase', 'elapsedMs', 'track', 'race', v2 ? 'cars' : 'lanes']);
    check(typeof s.preview === 'boolean', 'Invalid snapshot.');
    text(s.session, 100);
    text(s.phase, 40);
    text(s.track, 200);
    num(s.elapsedMs, 0, 1e15);
    const scalars = (v: any) => {
      // any: the values of a snapshot, checked to be a small object of plain values
      check(obj(v) && Object.keys(v).length <= 180, 'Invalid snapshot values.');
      for (const [k, x] of Object.entries(v)) {
        check(/^[a-zA-Z][a-zA-Z0-9_]*$/.test(k) && !['constructor', 'prototype'].includes(k), 'Invalid value name.');
        check(
          x === null ||
            typeof x === 'boolean' ||
            (typeof x === 'number' && Number.isFinite(x)) ||
            (typeof x === 'string' && x.length <= 500),
          'Invalid snapshot value.'
        );
      }
    };
    const samples = (l: any) => {
      // any: a lane or a car of a snapshot, its lap samples checked here
      if (l.lapStartIndex !== undefined) check(Number.isSafeInteger(l.lapStartIndex) && l.lapStartIndex >= 0, 'Invalid lap sample origin.');
      for (const k of ['lapTimesMs', 'invalidLapIndices']) {
        check(Array.isArray(l[k]) && l[k].length <= 100, 'Invalid lap samples.');
        l[k].forEach((n: number) => {
          num(n, 0, 1e15);
          if (k === 'invalidLapIndices')
            check(
              Number.isSafeInteger(n) &&
                (l.lapStartIndex === undefined || (n >= l.lapStartIndex && n < l.lapStartIndex + l.lapTimesMs.length)),
              'Invalid lap index.'
            );
        });
      }
    };
    scalars(s.race);
    const seen = new Set();
    if (v2) {
      check(Array.isArray(s.cars) && s.cars.length <= maxCars(), 'Invalid cars.');
      s.cars.forEach((c: any) => {
        // any: a car of a snapshot, checked key by key
        keys(c, ['slot', 'number', 'colour', 'address', 'values', 'lapTimesMs', 'invalidLapIndices', 'lapStartIndex', 'device']);
        check(Number.isInteger(c.slot) && c.slot >= 0 && c.slot < maxCars() && !seen.has(c.slot), 'Invalid car slot.');
        seen.add(c.slot);
        check(Number.isInteger(c.number) && c.number >= 1 && c.number <= 999, 'Invalid car number.');
        check(c.colour === null || (typeof c.colour === 'string' && HEX.test(c.colour)), 'Invalid car colour.');
        check(c.address === null || (Number.isInteger(c.address) && c.address >= 0 && c.address <= 255), 'Invalid car address.');
        scalars(c.values);
        samples(c);
        const d = c.device;
        keys(d, ['deslots', 'incidents', 'inPitLane', 'speedLimit', 'limitedBy']);
        check(d.deslots === null || (Number.isSafeInteger(d.deslots) && d.deslots >= 0), 'Invalid deslot count.');
        check(obj(d.incidents) && Object.keys(d.incidents).length <= 16, 'Invalid incidents.');
        for (const [k, x] of Object.entries(d.incidents))
          check(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(k) && Number.isSafeInteger(x) && (x as number) >= 0, 'Invalid incident count.');
        check(d.inPitLane === null || typeof d.inPitLane === 'boolean', 'Invalid pit-lane state.');
        if (d.speedLimit !== null) num(d.speedLimit, 0, 100);
        check(Array.isArray(d.limitedBy) && d.limitedBy.length <= 8, 'Invalid speed-limit reasons.');
        d.limitedBy.forEach((w: unknown) => text(w, 40));
      });
    } else {
      check(Array.isArray(s.lanes) && s.lanes.length <= LANES, 'Invalid lanes.');
      s.lanes.forEach((l: any) => {
        // any: a lane of a snapshot, checked key by key
        keys(l, ['lane', 'values', 'lapTimesMs', 'invalidLapIndices', 'lapStartIndex']);
        check(Number.isInteger(l.lane) && l.lane >= 0 && l.lane < LANES && !seen.has(l.lane), 'Invalid lane.');
        seen.add(l.lane);
        scalars(l.values);
        samples(l);
      });
    }
    check(JSON.stringify(s).length <= (v2 ? SNAPSHOT_V2_MAX : 64000), 'Snapshot too large.');
    return JSON.parse(JSON.stringify(s));
  }
  const api = {
    APIS,
    LANES,
    SNAPSHOT_V2_MAX,
    maxCars,
    lastSlot,
    maxRequests,
    maxBytes,
    descriptor,
    fields,
    inputs,
    view,
    html,
    request,
    content,
    snapshot,
    forApi,
    cleanSnapshot,
    TYPES,
    esc
  };
  root.PluginDisplay = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PluginDisplay: typeof PluginDisplayLib;
