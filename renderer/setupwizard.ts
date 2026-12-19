// SlotForge Grid (product plan §9): the timing device comes first, then its controllers are paired (oXigen) or the car addresses checked
// (Carrera), then the drivers: track → timing hardware → controllers → drivers → cars → commentary → a 3-lap test race.
// The setup guide (2.3.0): a fresh install walks through track → drivers → cars → the device → the controllers → a 3-lap test race, instead of
// "Create a race setup in the Race Setup tab". Every step can be skipped, and so can the whole guide ("Skip the guide": it does not come back by itself).
// It shows on Home while no race setup exists and the guide was neither finished nor skipped; App Settings, Updates and help can start it again.
// Progress is kept in the setting setupGuide ({ step, trackId, driverIds, carIds }), so going to a hardware page to connect, or closing the app, comes back
// to the same step. 'done' / 'skipped': it is over.
// Pure part (tested without a screen): shouldShow, setupRecord, assignmentRows. render() draws a step into Home and uses the app's globals.
const SetupWizardLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  const esc = (s: unknown) =>
    String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  const STEPS = [
    ['welcome', 'Welcome'],
    ['track', 'Your track'],
    ['hardware', 'Timing hardware'],
    ['sensors', 'Controllers'], // (SlotForge Grid: pair the controllers, check the car addresses; the id stays)
    ['drivers', 'Drivers'],
    ['cars', 'Cars'],
    ['audio', 'Commentary'], // (2.4.0)
    ['finish', 'Test race']
  ];
  // (Carrera "On the track") the step after the hardware is no pairing on a Carrera track: Grid shows the cars it sees
  // (Carrera, oXigen) no pairing for a race of single cars: the step shows what the device sees, "On the track" as on Home
  const stepTitle = (id: string, title: string, hw: string) =>
    id === 'sensors' && (hw === 'carrera' || hw === 'oxigen' || hw === 'arcpro') ? 'On the track' : title;
  const DRIVER_STEP = STEPS.findIndex(s => s[0] === 'drivers'); // (the number of the Drivers step on the step bar)
  // (2.4.0) the steps of a guide that was started before the Commentary step came: the test race moved one on
  // (SlotForge Grid, 3) the timing hardware and the controllers come before the drivers: a guide of version 2 keeps its step by name
  const VERSION = 3;
  const FROM_V2 = [0, 1, 4, 5, 2, 3, 6, 7]; // (v2: welcome, track, drivers, cars, hardware, sensors, audio, finish)
  // (2.4.0) the commentary presets of the step (as in the Commentary Booth), with a sentence that shows how much each one says
  const PRESETS = [
    ['Essential', 'The start, the flags and the finish. Quiet for practice nights.', 'Anna wins the race!'],
    ['Club', 'Positions, fastest laps, records, pit stops and the last lap.', 'Anna takes the lead on lap 12!'],
    ['Broadcast', 'Everything, like TV: gaps, battles, pit stops and records.', 'Chris is three tenths behind Anna, and closing!']
  ];
  // (2.4.0) connect a port chosen in the guide: as the hardware page does (SlotForge Grid: the oXigen and Carrera links of phase 3)
  const dev = (id: string): SF.DeviceDef | null => {
    const D = (globalThis as { Devices?: typeof DevicesLib }).Devices;
    return D ? D.get(id) : null;
  };
  const USE_PORT: Record<string, (p: unknown) => unknown> = new Proxy({} as Record<string, (p: unknown) => unknown>, {
    get: (_t, id: string) => (dev(id)?.usePort ? (p: unknown) => dev(id)!.usePort!(p) : undefined)
  });
  const TEST_LAPS = 3;
  const HW_WORDS: Record<string, string> = new Proxy(
    { none: 'No hardware: you count laps with the keyboard, or let simulated cars drive.' } as Record<string, string>,
    {
      get: (t, id: string) => t[id] ?? dev(id)?.what ?? dev(id)?.sub
    }
  );
  const VIRTUAL: Record<string, () => Promise<boolean>> = new Proxy({} as Record<string, () => Promise<boolean>>, {
    get: (_t, id: string) => (dev(id)?.useVirtual ? () => dev(id)!.useVirtual!() : undefined)
  }); // (the virtual device of each, for this app session)

  // settings; counts: { setups } -> show the guide on Home?
  function shouldShow(settings: SF.Settings | null | undefined, counts: { setups?: number } = {}) {
    const g = settings && settings.setupGuide;
    if (g === 'done' || g === 'skipped') return false;
    if (g && typeof g === 'object') return true;
    return !((counts.setups as number) > 0); // (none counted: undefined > 0 is false)
  }
  const progressOf = (settings: SF.Settings | null | undefined) => {
    const g = settings && settings.setupGuide;
    const ids = (v?: unknown) => (Array.isArray(v) ? v.filter(x => typeof x === 'string' && x) : []);
    if (!(g && typeof g === 'object')) return { step: 0, trackId: '', driverIds: [], carIds: [] };
    let step = Math.floor(Number(g.step)) || 0;
    if (g.v !== VERSION && g.v !== 2 && step >= 6) step++; // (a guide from before 2.4.0 that was at its test race)
    if (g.v !== VERSION) step = FROM_V2[Math.max(0, Math.min(FROM_V2.length - 1, step))];
    const a = g.audio && typeof g.audio === 'object' ? g.audio : null;
    return {
      step: Math.max(0, Math.min(STEPS.length - 1, step)),
      trackId: typeof g.trackId === 'string' ? g.trackId : '',
      driverIds: ids(g.driverIds),
      carIds: Array.isArray(g.carIds) ? g.carIds.map((x: unknown) => (typeof x === 'string' ? x : '')) : [],
      ...(a
        ? {
            audio: {
              preset: PRESETS.some(x => x[0] === a.preset) ? a.preset : 'Club',
              voice: typeof a.voice === 'string' ? a.voice : '',
              setId: typeof a.setId === 'string' ? a.setId : '',
              own: typeof a.own === 'string' ? a.own : '',
              none: !!a.none
            }
          }
        : {})
    };
  };
  // the 3-lap test race: every setting at the value a new race setup starts with, a race over 3 laps on the track
  function setupRecord(schema: any, trackId: string): any {
    // any: the field lists of schema.ts (state.schema is untyped); any: a race setup record made from them (their defaults, by key)
    const fields = (schema && schema.racesetups && schema.racesetups.fields) || [],
      r: Record<string, unknown> = {};
    fields.forEach((f: any) => {
      // any: a field of schema.ts
      if (f && f.key && !f.custom && f.default !== undefined) r[f.key] = Array.isArray(f.default) ? f.default.slice() : f.default;
    });
    return Object.assign(r, {
      name: `Test race (${TEST_LAPS} laps)`,
      sessionType: 'race',
      raceBy: 'laps',
      laps: TEST_LAPS,
      track: trackId
    });
  }
  // (SlotForge Grid) the cars, their colours, the most cars (39)
  const CarsM = (typeof module !== 'undefined' ? require!('./cars.js') : root.Cars) as typeof CarsLib;
  // the most cars the guide offers to race at once: what the timing hardware can race (cap; 0: none chosen yet), at most 39
  const carsMax = (cap: number) => (cap > 0 ? Math.min(cap, CarsM.MAX_CARS) : CarsM.MAX_CARS);
  // the cars of a race on the track: its "Cars that race at once" (else its lanes), at most what the hardware can race; 0: no track
  const gridOfTrack = (track: { lanes?: unknown; cars?: unknown } | null | undefined, cap: number) => {
    const D = (globalThis as { Devices?: typeof DevicesLib }).Devices,
      fixed = D && typeof state !== 'undefined' ? D.gridOf(state.settings) : 0; // (Carrera: its six driver addresses)
    return track ? CarsM.gridOf(track, cap, fixed) : 0;
  };
  // the new track of the track step: { record } to add, or { error } to show. cars: "Cars that race at once" (1 to carsMax); lanes: the
  // slots side by side of the track (1 to 8; a digital car changes lanes, so they do not decide the cars); length in metres (optional)
  function trackRecord(v: { name?: unknown; cars?: unknown; lanes?: unknown; length?: unknown }, cap: number) {
    const name = String(v.name ?? '').trim() || 'My track',
      cars = Math.floor(Number(v.cars)),
      lanes = Math.floor(Number(v.lanes)),
      len = Number(v.length),
      most = carsMax(cap);
    if (!(cars >= 1 && cars <= most)) return { error: `Cars that race at once is 1 to ${most}.` };
    if (!(lanes >= 1 && lanes <= 8)) return { error: 'The lanes of the track are 1 to 8.' };
    return { record: { name, cars, lanes, ...(len > 0 ? { length: len } : {}) } };
  }
  // a driver (and a car) in every car of the grid, in order (the first driver Car 1); cars without a driver stay empty
  function assignmentRows(lanes: number, driverIds: string[], carIds: string[]) {
    return Array.from({ length: Math.max(0, lanes) }, (_, i) => ({
      driverId: driverIds[i] || '',
      carId: driverIds[i] ? carIds[i] || '' : ''
    })).filter(r => r.driverId);
  }
  // names typed in a list of boxes: trimmed, no empty ones, no name twice
  const namesOf = (values: string[]) => {
    const seen = new Set();
    return values
      .map((v: string | null | undefined) => String(v || '').trim())
      .filter((v: string) => v && !seen.has(v.toLocaleLowerCase()) && seen.add(v.toLocaleLowerCase()));
  };

  // ---- drawing (uses the app: api, state, render, setTimingHw, Hardware, Pairing, TIMING_NAMES) ----
  // (SlotForge Grid) the controllers step listens for a controller to pair; leaving the guide stops it
  const stopListening = () => {
    if (typeof Pairing !== 'undefined') Pairing.stop();
  };
  async function save(patch: Partial<SF.Settings>) {
    state.settings = await api.setSettings(patch);
  }
  // (oXigen, ARC Pro) the controllers the device reports, as chips that follow it once a second while the step shows
  const oxSeenHtml = () => {
    const id = Hardware.timingChosen(state.settings) === 'arcpro' ? 'arcpro' : 'oxigen',
      d = typeof Devices !== 'undefined' ? Devices.get(id) : null;
    let list: SF.DeviceController[] = [];
    try {
      list = d && d.connected() && d.controllers ? d.controllers().filter(c => c.online) : [];
    } catch {
      list = [];
    }
    return list.length
      ? list
          .map(
            c =>
              `<span class="cu-chip special">${id === 'arcpro' ? 'Car ID' : 'Controller'} ${c.address} · ${c.inPit ? 'in the pit lane' : c.onTrack === false || id === 'arcpro' ? 'switched on' : 'on the track'}${c.batteryLow ? ' · battery low' : ''}</span>`
          )
          .join('') + ` <span class="muted">${list.length} switched on</span>`
      : '<span class="muted">No controller is switched on yet.</span>';
  };
  let oxSeenTimer: ReturnType<typeof setInterval> | null = null,
    oxSeenWas = '';
  function keepOxSeen() {
    oxSeenWas = '';
    if (oxSeenTimer || typeof setInterval === 'undefined' || typeof document === 'undefined') return;
    oxSeenTimer = setInterval(() => {
      const el = document.getElementById('wz-oxseen');
      if (!el) {
        if (oxSeenTimer) clearInterval(oxSeenTimer);
        oxSeenTimer = null;
        return;
      }
      const html = oxSeenHtml();
      if (oxSeenWas !== html) el.innerHTML = oxSeenWas = html;
    }, 1000);
  }
  const keep = (p: object, more: object = {}) => save({ setupGuide: { ...p, ...more, v: VERSION } });
  let showHwCards = false; // (2.4.0) the hardware step: all interfaces as cards, or the big card of the chosen one
  async function finish(how: 'done' | 'skipped') {
    stopListening();
    await save({ setupGuide: how });
  }

  // view: the Home element; o: { tracks, drivers, cars } (the lists Home has read)
  async function draw(view: any, o: SF.SetupGuideLists = {}) {
    // any: the Home element; its handlers are set in bind
    // (a redraw keeps a controller pairing listening: Pair itself redraws the step)
    const S = state,
      p = progressOf(S.settings),
      step = STEPS[p.step][0],
      track = (o.tracks || []).find((t: SF.Track) => t.id === p.trackId) || null,
      cap = typeof Devices !== 'undefined' ? Devices.capOf(S.settings) : 0,
      lanes = gridOfTrack(track, cap); // (SlotForge Grid: the cars that race at once, not the lanes of the track)
    // Start Lights (2.4.0): the steps as a gantry of lights that come on one by one, green at the test race
    const head = `<div class="wz-top"><span class="wz-eyebrow">Setup guide${p.step ? ` · step ${p.step} of ${STEPS.length - 1}` : ''}</span><div class="wz-steps${p.step === STEPS.length - 1 ? ' wz-go' : ''}" aria-label="Steps">${STEPS.map(
      ([id, t0], i) => ({ t: stepTitle(id, t0, Hardware.timingChosen(S.settings)), i })
    )
      .map(
        ({ t, i }) =>
          `<span class="wz-step${i === p.step ? ' wz-now' : i < p.step ? ' wz-done' : ''}"${i === p.step ? ' aria-current="step"' : ''}><i aria-hidden="true"></i><span>${i ? i + '. ' : ''}${esc(t)}</span></span>`
      )
      .join('')}</div></div>`;
    const nav = (next = 'Next', back = true, extra = '') =>
      `<div class="row wz-nav">${back && p.step > 0 ? '<button type="button" class="btn" data-wz="back">Back</button>' : ''}<span class="hm-grow"></span>${extra}<button type="button" class="btn wz-skip" data-wz="skip">Skip the guide</button><button type="button" class="btn primary" data-wz="next">${esc(next)}</button></div>`;
    const hue = (i: number) => (typeof HomeStats !== 'undefined' && HomeStats.laneColor ? HomeStats.laneColor(null, i) : '') || '#98a0ab';
    const laneTile = (i: number) => `<i class="wz-lane" style="--c:${esc(hue(i))}" aria-hidden="true">${i + 1}</i>`;
    const ico = (id: string, size = 18) => (typeof Icons !== 'undefined' && Icons.has && Icons.has(id) ? Icons.svg(id, { size }) : '');
    const HW_ICON = { none: 'car' };
    const STEP_ICON = ['', 'pin', 'bolt', 'controller', 'users', 'car', 'say', 'flag'];
    let body = '';
    if (step === 'welcome')
      body = `<div class="wz-welcome"><div><h2>Let’s set up your first race</h2><p class="wz-lead">A few short steps: your track, the timing hardware, the controllers of the cars, the drivers and their cars, the commentary, and a ${TEST_LAPS}-lap test race. It takes about five minutes.</p>
        <p class="muted">Every step can be skipped, and so can the whole guide: you can also set everything up yourself in the Database and Race Setup tabs. App Settings, Updates and help starts this guide again.</p></div>
        <ol class="wz-plan">${STEPS.slice(1)
          .map(([, t], i) => `<li><span class="wz-planico">${ico(STEP_ICON[i + 1])}</span><span>${esc(t)}</span></li>`)
          .join('')}</ol></div>
        <div class="row wz-nav"><span class="hm-grow"></span><button type="button" class="btn wz-skip" data-wz="skip">Skip the guide, I’ll set it up myself</button><button type="button" class="btn primary" data-wz="next">Start</button></div>`;
    else if (step === 'track') {
      const others = (o.tracks || []).filter((t: SF.Track) => t.id !== p.trackId);
      body = `<h2>Your track</h2><p class="muted">How many cars race at once: a digital car changes lanes, so a race can have more cars than the track has lanes. The length is optional: with it the app shows speeds and distances.</p>
        ${
          others.length || track
            ? `<div class="field" style="max-width:420px"><label for="wz-trackpick">Track</label><select id="wz-trackpick"><option value="">A new track</option>${(o.tracks || []).map((t: SF.Track) => `<option value="${esc(t.id)}"${t.id === p.trackId ? ' selected' : ''}>${esc(t.name || '(unnamed)')} · ${esc(gridOfTrack(t, cap) || '?')} cars</option>`).join('')}</select></div>`
            : ''
        }
        <div id="wz-newtrack"${track ? ' hidden' : ''}><div class="field" style="max-width:420px"><label for="wz-tname">Name</label><input id="wz-tname" type="text" maxlength="60" placeholder="My track" value=""></div>
        <div class="row"><div class="field"><label for="wz-tcars">Cars that race at once</label><input id="wz-tcars" type="number" min="1" max="${carsMax(cap)}" step="1" value="${Math.min(4, carsMax(cap))}" style="width:6em"></div>
        <div class="field"><label for="wz-tlanes">Lanes of the track (the slots side by side)</label><input id="wz-tlanes" type="number" min="1" max="8" step="1" value="2" style="width:6em"></div>
        <div class="field"><label for="wz-tlen">Length in metres (optional)</label><input id="wz-tlen" type="number" min="0" step="0.01" placeholder="for example 24.5" style="width:10em"></div></div></div>
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav()}`;
    } else if (step === 'drivers') {
      const chosen = (o.drivers || []).filter((d: SF.Driver) => p.driverIds.includes(d.id)),
        n = Math.max(lanes || 2, 1);
      body = `<h2>Drivers</h2><p class="muted">One name per box: the first one drives Car 1, and so on. You can add avatars, callsigns and more later in Database, Drivers.</p>
        ${chosen.length ? `<p>Already added: <b>${chosen.map((d: SF.Driver) => esc(d.name)).join(', ')}</b>. Add more below, or go on.</p><div class="wz-added" aria-hidden="true">${chosen.map((d: SF.Driver, i: number) => `<span>${laneTile(i)}${esc(d.name)}</span>`).join('')}</div>` : ''}
        <div class="wz-names">${Array.from({ length: chosen.length ? Math.max(0, n - chosen.length) || 1 : n }, (_, i) => `<label class="wz-lanerow">${laneTile(chosen.length + i)}<input type="text" maxlength="40" data-wzname aria-label="Driver ${chosen.length + i + 1}" placeholder="Driver ${chosen.length + i + 1}"></label>`).join('')}</div>
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav(chosen.length ? 'Next' : 'Add the drivers')}`;
    } else if (step === 'cars') {
      // (2.4.0 review) _k: the place of the driver in the guide's list, where its car is kept (a driver deleted meanwhile leaves a gap, not a shift)
      const drivers = p.driverIds
        .map((id, k) => {
          const d = (o.drivers || []).find((x: SF.Driver) => x.id === id);
          return d ? { ...d, _k: k } : null;
        })
        .filter(Boolean) as (SF.Driver & { _k: number })[]; // (filter(Boolean) drops the nulls)
      const library = api.libraryStatus ? await api.libraryStatus().catch(() => null) : null;
      if (library && library.available) {
        // (2.4.0) the cars of the shared library, chosen here for every driver
        const all = (await api.list('slotcars').catch(() => [])).filter((c: any) => !c.retired && !(c.paddock && c.paddock.archived)); // any: a slotcar of the list (its Paddock link is read with a check)
        const nameOf = (c: any) => [c.make || c.brand, c.model || c.name].filter(Boolean).join(' ') || c.name || 'Car'; // any: a slotcar: its make or brand, model or name, read with fallbacks
        const opts = (cur: string) =>
          `<option value="">No car yet</option>${all
            .slice()
            .sort((x, y) => nameOf(x).localeCompare(nameOf(y)))
            .map(
              c =>
                `<option value="${esc(c.id)}"${c.id === cur ? ' selected' : ''}>${esc(nameOf(c))}${c.number ? ' · #' + esc(c.number) : ''}</option>`
            )
            .join('')}`;
        body = `<h2>Cars</h2><p class="muted">Choose a car for every driver from your shared library (SlotForge Paddock). You can change it on Home before every race.</p>
        <div class="wz-src"><i aria-hidden="true"></i>Shared library on this computer · <b>${all.length} ${all.length === 1 ? 'car' : 'cars'}</b><span>New cars: below, in Paddock or in Database › Slotcars</span></div>
        ${
          drivers.length
            ? `<div class="wz-carlist">${drivers.map((d, i) => `<label class="wz-carpick">${laneTile(i)}<b>${esc(d.name)}</b><select data-wzcarpick="${d._k}" aria-label="Car for ${esc(d.name)}">${opts(p.carIds[d._k] || '')}</select></label>`).join('')}</div>`
            : `<p class="muted">Add drivers first (step ${DRIVER_STEP}), then choose their cars here.</p>`
        }
        ${
          drivers.length
            ? `<div class="row wz-newcar"><label class="field" style="max-width:420px"><span>${all.length < drivers.length ? `The library has ${all.length ? 'fewer cars than drivers' : 'no cars yet'}: add one by its name` : 'A car that is not in the library yet'}</span><input id="wz-newcar" type="text" maxlength="60" placeholder="For example Carrera Porsche 911 RSR"></label><button type="button" class="btn${all.length < drivers.length ? ' primary' : ''}" data-wz="newcar">New car</button></div>`
            : ''
        }
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav('Next')}`;
      } else
        body = `<h2>Cars</h2><p class="muted">Optional: give each driver a car, so the results and the statistics know which car drove. A name is enough, such as “Scalextric Porsche 911”. Pictures, motors and tyres can follow in Database, Slotcars.</p>
        ${drivers.length ? `<div class="wz-names">${drivers.map((d, i) => `<label class="wz-carrow">${laneTile(i)}<span>${esc(d.name)}</span><input type="text" maxlength="60" data-wzcar="${d._k}" placeholder="No car" value="${esc(((o.cars || []).find((c: SF.Slotcar) => c.id === p.carIds[d._k]) || {}).model || '')}"${p.carIds[d._k] ? ' disabled' : ''} aria-label="Car for ${esc(d.name)}"></label>`).join('')}</div>` : `<p class="muted">Add drivers first (step ${DRIVER_STEP}), then give them cars here.</p>`}
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav('Next')}`;
    } else if (step === 'hardware') {
      const chosen = Hardware.timingChosen(S.settings),
        on = typeof timingConnectedNow === 'function' ? !!(timingConnectedNow() as Record<string, boolean>)[chosen] : false,
        name = (TIMING_NAMES as Record<string, string>)[chosen] || chosen;
      const cards = `<div class="wz-hw" role="radiogroup" aria-label="Timing hardware">${Hardware.TIMING.map(
        ([id, nm]) =>
          `<label class="wz-hwopt${id === chosen ? ' wz-on' : ''}"><input type="radio" name="wzhw" value="${id}"${id === chosen ? ' checked' : ''}><span class="wz-hwico">${ico((HW_ICON as Record<string, string>)[id] || 'timing', 20)}</span><span><b>${esc(nm)}</b><small>${esc((HW_WORDS as Record<string, string>)[id] || '')}</small></span></label>`
      ).join('')}</div>`;
      const remembered = (typeof HwDetect !== 'undefined' ? HwDetect.KEYS : ({} as Record<string, string>))[chosen];
      const port =
        !!(USE_PORT as Record<string, (p: unknown) => unknown>)[chosen] && typeof navigator !== 'undefined' && !!navigator.serial;
      const how = [
        'Its settings are on its own page.',
        'The pill at the bottom of that page brings you back here.',
        'Then the guide goes on to the controllers.'
      ];
      // (docs/previews/carrera-connect-and-join.html 1A) the Carrera Control Unit: the cable or Bluetooth, then one Connect that finds it
      const cuCard = chosen === 'carrera' && typeof CarreraUi !== 'undefined';
      // (docs/previews/oxigen-guide-connect.html 1A) the oXigen dongle: what to do first, then one Connect that finds it by its USB ID
      const oxCard = chosen === 'oxigen' && typeof oxConnectHtml === 'function';
      // (docs/previews/arc-pro-in-grid.html 1B) the Scalextric Pro powerbase: three things to know, then Connect (Bluetooth) or a virtual one
      const arcCard = chosen === 'arcpro' && typeof ArcUi !== 'undefined';
      body =
        chosen === 'none' || showHwCards
          ? `<h2>Timing hardware</h2><p class="muted">What counts the laps? Choose one; you can change it at any time in App Settings, Timing Hardware.</p>${cards}
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav('Next')}`
          : arcCard
            ? `<h2>Timing hardware</h2><p class="muted">What counts the laps? Connect it here; the guide goes on when it is connected.</p>
        <div class="wz-hwcard wz-cucard${on ? ' wz-hwon' : ''}"><span class="wz-hwdev">${ico((HW_ICON as Record<string, string>)[chosen] || 'timing', 30)}</span><div class="wz-cubody"><span class="wz-k">${esc(name)}</span>${ArcUi.connectHtml({ guide: true })}</div>${on ? '<div class="wz-hwacts"><button type="button" class="btn primary" data-wz="next">Next: on the track</button></div>' : ''}</div>
        <p class="wz-other">Not a ${esc(name)}? <button type="button" class="wz-link" data-wz="pickhw">Choose another interface</button> · <button type="button" class="wz-link" data-wz="connect">Open its page</button> for more settings (the pill at the bottom brings you back).</p>
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav('Next')}`
            : oxCard
              ? `<h2>Timing hardware</h2><p class="muted">What counts the laps? Connect it here; the guide goes on when it is connected.</p>
        <div class="wz-hwcard wz-cucard${on ? ' wz-hwon' : ''}"><span class="wz-hwdev">${ico((HW_ICON as Record<string, string>)[chosen] || 'timing', 30)}</span><div class="wz-cubody"><span class="wz-k">${esc(name)}</span>${oxConnectHtml()}</div></div>
        <p class="wz-other">Not ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${esc(name)}? <button type="button" class="wz-link" data-wz="pickhw">Choose another interface</button> · <button type="button" class="wz-link" data-wz="connect">Open its page</button> for more settings (the pill at the bottom brings you back).</p>
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav(on ? 'Next: on the track' : 'Next')}`
              : cuCard
                ? `<h2>Timing hardware</h2><p class="muted">What counts the laps? Connect it here; the guide goes on when it is connected.</p>
        <div class="wz-hwcard wz-cucard${on ? ' wz-hwon' : ''}"><span class="wz-hwdev">${ico((HW_ICON as Record<string, string>)[chosen] || 'timing', 30)}</span><div class="wz-cubody"><span class="wz-k">${esc(name)}</span>${CarreraUi.connectHtml({ guide: true })}</div>${on ? '<div class="wz-hwacts"><button type="button" class="btn primary" data-wz="next">Next: the cars</button></div>' : ''}</div>
        <p class="wz-other">Not ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${esc(name)}? <button type="button" class="wz-link" data-wz="pickhw">Choose another interface</button> · <button type="button" class="wz-link" data-wz="connect">Open its page</button> for more settings (the pill at the bottom brings you back).</p>
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav('Next')}`
                : `<h2>Timing hardware</h2><p class="muted">What counts the laps? Connect it here; the guide goes on when it is connected.</p>
        <div class="wz-hwcard${on ? ' wz-hwon' : ''}"><span class="wz-hwdev">${ico((HW_ICON as Record<string, string>)[chosen] || 'timing', 30)}</span><div><span class="wz-k">${esc(name)}</span><h3>${on ? 'Connected' : remembered && S.settings[remembered] ? 'Connect it again' : 'Plug it in, then connect'}</h3><span class="wz-pill ${on ? 'wz-pon' : 'wz-poff'}"><i aria-hidden="true"></i>${on ? 'Connected' : 'Not connected'}</span></div><div class="wz-hwacts">${
          on
            ? '<button type="button" class="btn primary" data-wz="next">Next: the controllers</button>'
            : `${remembered && S.settings[remembered] ? '<button type="button" class="btn primary" data-wz="reconnect">Connect</button>' : ''}${port ? `<button type="button" class="btn${remembered && S.settings[remembered] ? '' : ' primary'}" data-wz="port">Choose its port…</button>` : `<button type="button" class="btn primary" data-wz="connect">Open its page</button>`}${(VIRTUAL as Record<string, () => unknown>)[chosen] ? '<button type="button" class="btn" data-wz="virtual">No hardware at hand: a virtual one</button>' : ''}`
        }</div></div>
        ${on ? '' : `<div class="wz-how">${how.map((t, i) => `<div><b>${i + 1}</b>${esc(t)}</div>`).join('')}</div>`}
        <p class="wz-other">Not ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${esc(name)}? <button type="button" class="wz-link" data-wz="pickhw">Choose another interface</button>${port ? ' · <button type="button" class="wz-link" data-wz="connect">Open its page</button> for more settings (the pill at the bottom brings you back).' : ''}</p>
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav('Next')}`;
    } else if (step === 'sensors' && Hardware.timingChosen(S.settings) === 'oxigen' && typeof OnTrack !== 'undefined') {
      // (oXigen 1A) no pairing: every controller that is switched on is a card on Home, named there. Here: switch the controllers on
      const d = typeof Devices !== 'undefined' ? Devices.get('oxigen') : null,
        on = !!(d && d.connected());
      body = `<h2>The controllers on the track</h2><p class="muted">Switch each controller on: the dongle reports it at once, and it shows on Home under <b>On the track</b> with its number, where you pick its driver, car and driver level. Controller 1 is Car 1, controller 2 Car 2, and so on, up to 39. A controller without a driver races as its number.</p>
        ${on ? '' : `<p class="st-off">The ${esc(d ? d.name : 'oXigen dongle')} is not connected, so nothing can be seen yet. Go back a step to connect it (a virtual one is fine), or go on: the controllers show on Home once it is connected.</p>`}
        <div class="cu-chips" id="wz-oxseen">${oxSeenHtml()}</div>
        <p class="muted">Press a button on a controller to find its card on Home. During a race, a controller that is switched on or drives a lap joins it at once.</p>
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav('Next')}`;
      keepOxSeen();
    } else if (step === 'sensors' && Hardware.timingChosen(S.settings) === 'arcpro' && typeof OnTrack !== 'undefined') {
      // (ARC Pro, docs/previews/arc-pro-in-grid.html 2) no pairing: every car whose controller is switched on is a card on Home, named there
      const d = typeof Devices !== 'undefined' ? Devices.get('arcpro') : null,
        on = !!(d && d.connected());
      body = `<h2>The cars on the track</h2><p class="muted">Switch each controller on: the powerbase reports it at once, and its car shows on Home under <b>On the track</b> with its car ID (the number programmed into the car, 1 to 6), where you pick its driver, car and driver level. Car ID 1 is Car 1, car ID 2 Car 2, and so on. A car without a driver races as its car ID.</p>
        ${on ? '' : `<p class="st-off">The ${esc(d ? d.name : 'powerbase')} is not connected, so nothing can be seen yet. Go back a step to connect it (a virtual one is fine), or go on: the cars show on Home once it is connected.</p>`}
        <div class="cu-chips" id="wz-oxseen">${oxSeenHtml()}</div>
        <p class="muted">A car's ID is programmed on the powerbase's page (App Settings › Timing Hardware › Scalextric Pro). During a race, a car that crosses the line joins it at once.</p>
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav('Next')}`;
      keepOxSeen();
    } else if (step === 'sensors' && Hardware.timingChosen(S.settings) === 'carrera' && typeof OnTrack !== 'undefined') {
      // (Carrera 2A) no pairing: every car the Control Unit sees is a card on Home, named there. Here: drive each car over the line
      const d = typeof Devices !== 'undefined' ? Devices.get('carrera') : null,
        on = !!(d && d.connected()),
        seen = OnTrack.homeCards(S.settings).filter(c => c.state === 'on');
      body = `<h2>The cars on the track</h2><p class="muted">On a digital track anyone can hop in at any moment. Drive each car over the line: Grid sees its address (the number programmed into the car, 1 to 6) and shows it on Home under <b>On the track</b>, where you pick its driver and car. A car without a driver races as its address.</p>
        ${on ? '' : `<p class="st-off">The ${esc(d ? d.name : 'Control Unit')} is not connected, so nothing can be seen yet. Go back a step to connect it (a virtual one is fine), or go on: the cars show on Home once it is connected.</p>`}
        <div class="cu-chips" id="wz-cuseen">${seen.length ? seen.map(c => `<span class="cu-chip special">Address ${c.address} · ${esc(OnTrack.ago(c.seenAt, typeof performance !== 'undefined' ? performance.now() : Date.now()))}</span>`).join('') : '<span class="muted">No car has crossed the line yet.</span>'}</div>
        <p class="muted">The ghost car (7) and the pace car (8) are the Control Unit's own. During a race, a car that crosses the line joins it at once.</p>
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav('Next')}`;
    } else if (step === 'sensors' && typeof Pairing !== 'undefined' && Pairing.deviceIdOf(S.settings)) {
      // SlotForge Grid: pair the controllers (oXigen: a press of a button) or check the car addresses (Carrera: drive each car over the line)
      const id = Pairing.deviceIdOf(S.settings),
        spec = Pairing.specOf(id)!, // (!: deviceIdOf gives only a device that pairs)
        d = typeof Devices !== 'undefined' ? Devices.get(id) : null,
        on = !!(d && d.connected()),
        n = typeof Cars !== 'undefined' && typeof Devices !== 'undefined' ? Math.max(1, lanes || 2) : lanes || 2,
        slots = Array.from({ length: n }, (_, k) => k),
        warn = Pairing.warnings(S.settings, slots);
      Pairing.setNames([]);
      body = `<h2>${spec.press ? 'Pair the controllers' : 'Check the car addresses'}</h2><p class="muted">${
        spec.press
          ? 'Controller 1 drives Car 1, controller 2 Car 2, and so on. To give a car another controller, press <b>Pair</b> on its line, then a button on that controller (or switch it on). Or choose the controller from the list.'
          : 'Address 1 drives Car 1, address 2 Car 2, and so on; 7 is the ghost car and 8 the pace car. Drive every car over the line: a car that is seen loses its warning. If your cars are programmed to other addresses, choose them here.'
      }</p>
        ${on ? '' : `<p class="st-off">The ${esc(d ? d.name : 'device')} is not connected, so nothing can be seen yet. Go back a step to connect it (a virtual one is fine), or go on and pair later on Home.</p>`}
        <div id="wz-pairs">${Pairing.stripHtml(S.settings, n)}</div>
        ${Pairing.message() ? `<p class="hint2" role="status">${esc(Pairing.message())}</p>` : ''}
        ${warn.length ? `<ul class="issues">${warn.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        <p class="muted">You can change this at any time on Home: every car's line shows its controller.</p>
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav('Next')}`;
    } else if (step === 'sensors') {
      // (SlotForge Grid) no device that pairs is chosen: nothing to pair or check yet
      body = `<h2>Controllers</h2><p class="muted">No oXigen dongle or Carrera Control Unit is chosen, so there are no controllers to pair yet. Go back a step to choose one (a virtual one is fine), or go on: laps can be counted with the keys or simulated cars, and the controllers can be paired later on Home.</p>
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav('Next')}`;
    } else if (step === 'audio') {
      // (2.4.0) how much the voice says: a preset as an audio set for the test race, the voice, Hear it; or a set of your own; or none
      const A = p.audio || { preset: 'Club', voice: '', setId: '', own: '', none: false };
      const own = (await api.list('audiosets').catch(() => [])).filter(x => !(A.setId && x.id === A.setId));
      const voices = typeof speechSynthesis !== 'undefined' ? speechSynthesis.getVoices() : [];
      if (!voices.length && typeof speechSynthesis !== 'undefined' && !(draw as typeof draw & { waitVoices?: boolean }).waitVoices) {
        // (Windows gives the voices a moment after the start: the step is drawn again when they come)
        (draw as typeof draw & { waitVoices?: boolean }).waitVoices = true;
        speechSynthesis.addEventListener(
          'voiceschanged',
          () => {
            if (STEPS[progressOf(state.settings).step][0] === 'audio' && state.tab === 'home') render();
          },
          { once: true }
        );
      }
      const count = (name: string) => {
        try {
          const set = Sound.profile(Sound.defaultSet(), name);
          return Object.values<SF.AudioCall>(set.calls || {}).filter(c => c && c.on).length;
        } catch (e) {
          return 0;
        }
      };
      body = `<h2>Commentary</h2><p class="muted">How much the voice says during a race. You can change everything later in Customization › Audio sets.</p>
        <div class="wz-sets${A.none ? ' wz-dim' : ''}" role="radiogroup" aria-label="Commentary">${PRESETS.map(([n, t]) => {
          const sel = !A.none && !A.own && A.preset === n;
          return `<div class="wz-set${sel ? ' wz-on' : ''}"><button type="button" class="wz-setpick" role="radio" aria-checked="${sel}" data-wz="preset" data-wzpreset="${n}"><h4>${n}</h4><p>${esc(t)}</p><span class="wz-n">${count(n)} calls</span></button><button type="button" class="btn sm ghost" data-wz="hear" data-wzhear="${n}">▶ Hear it</button></div>`;
        }).join('')}</div>
        ${own.length ? `<label class="wz-own">Or one of your audio sets<select id="wz-ownset"><option value="">—</option>${own.map(x => `<option value="${esc(x.id)}"${A.own === x.id ? ' selected' : ''}>${esc(x.name || 'Audio set')}</option>`).join('')}</select></label>` : ''}
        <div class="wz-voice${A.none ? ' wz-dim' : ''}"><label>Voice<select id="wz-voice"><option value="">The voice Windows uses</option>${voices.map(v => `<option value="${esc(v.name)}"${A.voice === v.name ? ' selected' : ''}>${esc(v.name)}${v.lang ? ' · ' + esc(v.lang) : ''}</option>`).join('')}</select></label><label>A sentence<input id="wz-say" type="text" maxlength="200" value="Anna takes the lead on lap 12!"></label><button type="button" class="btn" data-wz="hear" data-wzhear="">▶ Hear it</button></div>
        <label class="wz-none"><input type="checkbox" id="wz-nocomm"${A.none ? ' checked' : ''}> No commentary for now</label>
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav('Next')}`;
    } else if (step === 'finish')
      body = `<h2>Your test race</h2>${
        track
          ? `<div class="wz-ticket"><div><small>Track</small><b>${esc(track.name || 'My track')}</b></div><div><small>Laps</small><b>${TEST_LAPS}</b></div><div><small>Cars</small><b>${lanes}</b></div><div><small>Commentary</small><b>${esc(p.audio ? (p.audio.none ? 'None' : p.audio.own ? 'Your set' : p.audio.preset) : 'None')}</b></div><div><small>Drivers</small><b>${p.driverIds.length || '–'}</b></div></div>`
          : ''
      }<p>The guide makes a race setup <b>Test race (${TEST_LAPS} laps)</b>${track ? ` on <b>${esc(track.name)}</b>` : ''} and puts ${p.driverIds.length ? 'the drivers in their cars' : 'it on Home'}. Then press <b>Start race</b> on Home.</p>
        <p class="muted">Race setups (Race Setup tab) hold everything else: heats, fuel, pit stops, penalties, weather and more. Copy the test race there to make your own.</p>
        ${p.driverIds.length && p.driverIds.some((_, i) => !p.carIds[i]) ? '<p class="muted">Every driver needs a car: on Home, choose a car for the drivers that have none yet.</p>' : ''}
        ${track ? '' : '<p class="st-off">There is no track yet (step 1), so no race can be made. Go back, or finish and set it up yourself.</p>'}
        <p class="wz-msg muted" id="wz-msg" role="status"></p>${nav(track ? 'Make the test race' : 'Finish', true)}`;
    view.innerHTML = `<section class="card wz-card">${head}${body}</section>`;
    bind(view, o, p, lanes);
    // (Carrera 1A) the Connect card: when it is connected the step is drawn again (Connected, Next)
    if (step === 'hardware' && typeof CarreraUi !== 'undefined')
      CarreraUi.bindConnect(view.querySelector('[data-cu-connect]') as HTMLElement | null, ok => {
        if (ok && STEPS[progressOf(state.settings).step][0] === 'hardware' && state.tab === 'home') void render();
      });
    // (ARC Pro 1B) the powerbase's card: connected, the step is drawn again (Next: on the track)
    if (step === 'hardware' && typeof ArcUi !== 'undefined')
      ArcUi.bindConnect(view.querySelector('[data-arc-connect]') as HTMLElement | null, ok => {
        if (ok && STEPS[progressOf(state.settings).step][0] === 'hardware' && state.tab === 'home') void render();
      });
    // (oXigen 1A) the same for the dongle's card: connected, the step is drawn again (Next: on the track)
    if (step === 'hardware' && typeof oxBindConnect === 'function')
      oxBindConnect(view.querySelector('[data-ox-connect="guide"]') as HTMLElement | null, ok => {
        if (ok && STEPS[progressOf(state.settings).step][0] === 'hardware' && state.tab === 'home') void render();
      });
    const first = view.querySelector('input:not([disabled]),select');
    if (first && step !== 'hardware') first.focus();
  }

  const A_list = (e: SF.Entity) => api.list(e).catch(() => []);
  const A_upd = (e: SF.Entity, id: string, patch: object) => api.update(e, id, patch);
  function bind(view: any, o: SF.SetupGuideLists, p: ReturnType<typeof progressOf>, lanes: number) {
    // any: the Home element; its handlers read the element they come from
    const S: SF.AppState = state,
      A = api,
      step = STEPS[p.step][0],
      $ = (id: string) => document.getElementById(id),
      msg = (t: string) => {
        const m = $('wz-msg');
        if (m) m.textContent = t;
      },
      go = async (n: number, more: object = {}) => {
        await keep(p, { ...more, step: n });
        await render();
      };
    const pick = $('wz-trackpick');
    if (pick) pick.onchange = () => ($('wz-newtrack').hidden = !!pick.value);
    const audioNow = () => ({ ...(p.audio || { preset: 'Club', voice: '', setId: '', own: '', none: false }) });
    const keepAudio = async (patch: { voice?: string; own?: string; none?: boolean; preset?: string }) => {
      p.audio = { ...audioNow(), ...patch };
      await keep(p);
    };
    view.onchange = async (ev: any) => {
      // any: a change event; its target is read with a fallback ({})
      const t = ev.target || {};
      if (typeof Pairing !== 'undefined' && (await Pairing.onChange(ev.target, () => void render()))) return; // (the controllers step)
      if (t.id === 'wz-voice') return keepAudio({ voice: t.value });
      if (t.id === 'wz-ownset') {
        await keepAudio({ own: t.value, none: false });
        return render();
      }
      if (t.id === 'wz-nocomm') {
        await keepAudio({ none: !!t.checked });
        return render();
      }
      if (ev.target && ev.target.name === 'wzhw') {
        showHwCards = false;
        try {
          if ((await setTimingHw(ev.target.value)) === false) return;
        } catch (e) {
          msg(String(e && (e as Error).message ? (e as Error).message : e).replace(/^.*Error: /, '')); // (a race that is still open keeps its timing hardware)
          ev.target.checked = false;
          return;
        }
        await render();
      }
    };
    view.onclick = async (ev: SF.DomEventOn) => {
      if (typeof Pairing !== 'undefined' && (await Pairing.onClick(ev.target, () => void render()))) return; // (the controllers step)
      const b = ev.target && ev.target.closest ? ev.target.closest('[data-wz]') : null;
      if (!b || b.disabled) return;
      const what = b.dataset.wz;
      if (what === 'skip') {
        const ok = await Dialog.confirm(
          'Skip the setup guide? It does not come back by itself; App Settings, Updates and help can start it again.\n\nWhat was already added (track, drivers, cars) stays.',
          { title: 'Skip the guide', ok: 'Skip the guide', cancel: 'Keep going' }
        );
        if (!ok) return;
        await finish('skipped');
        return render();
      }
      if (what === 'back') return go(p.step - 1);
      if (what === 'newcar') {
        // (SlotForge Grid) a car made in the shared library, the way the car editor of Database › Slotcars makes one, and given to the first
        // driver without a car; the choices made so far are kept
        const name = String(($('wz-newcar') || {}).value || '').trim();
        if (!name) return msg('Type the name of the car first.');
        b.disabled = true;
        try {
          const lib = await A.libraryStatus!();
          const r = await A.librarySave({ databaseId: lib.databaseId, recoveryId: lib.recoveryId, action: 'create', set: { name } });
          if (r.state !== 'committed' || !r.receipt?.car?.id)
            throw Error(r.error || 'The library has not saved it yet. Check Save history in Database › Slotcars before trying again.');
          const carIds = p.carIds.slice();
          for (const sel of view.querySelectorAll('[data-wzcarpick]')) carIds[Number(sel.dataset.wzcarpick)] = sel.value;
          const free = p.driverIds.findIndex((_, k) => !carIds[k]);
          if (free >= 0) carIds[free] = r.receipt.car.id;
          return await go(p.step, { carIds });
        } catch (e) {
          msg('The car could not be made: ' + (e && (e as Error).message ? (e as Error).message : e));
          if (b.isConnected) b.disabled = false;
          return;
        }
      }
      if (what === 'pickhw') {
        showHwCards = true;
        return render();
      }
      // (2.4.0) connect inside the guide: the remembered device, or a port chosen now; then on to the lanes
      if (what === 'reconnect' || what === 'port') {
        const hw = Hardware.timingChosen(S.settings);
        b.disabled = true;
        let ok = false;
        try {
          if (what === 'port') {
            const port = await navigator.serial.requestPort();
            ok = await (USE_PORT as Record<string, (p: unknown) => Promise<boolean>>)[hw](port);
          } else if (typeof DESK_CONNECT !== 'undefined' && (DESK_CONNECT as Record<string, () => Promise<boolean>>)[hw])
            ok = await (DESK_CONNECT as Record<string, () => Promise<boolean>>)[hw]();
        } catch (e) {
          if (!/No port selected|NotFoundError/i.test(String(e && ((e as Error).name || '') + ' ' + ((e as Error).message || ''))))
            msg('Could not connect: ' + (e && (e as Error).message ? (e as Error).message : e));
          if (b.isConnected) b.disabled = false;
          return;
        }
        await new Promise(r => setTimeout(r, 400));
        const on = typeof timingConnectedNow === 'function' && !!(timingConnectedNow() as Record<string, boolean>)[hw];
        if (on) return go(3);
        if (b.isConnected) b.disabled = false;
        msg(
          ok === false
            ? 'It did not answer on that port. Is it switched on? Choose its port again, or open its page.'
            : 'Not connected yet: choose its port, or open its page.'
        );
        return;
      }
      if (b.dataset.wzpreset) {
        await keepAudio({ preset: b.dataset.wzpreset, own: '', none: false });
        return render();
      }
      if (b.dataset.wzhear !== undefined) {
        const name = b.dataset.wzhear,
          A = audioNow(),
          text = name ? (PRESETS.find(x => x[0] === name) || [])[2] : ($('wz-say') || {}).value || 'Welcome to SlotForge.';
        try {
          const set = { ...Sound.profile(Sound.defaultSet(), name || A.preset), voice: ($('wz-voice') || {}).value || A.voice };
          Sound.stop();
          Sound.say({ ...set, calls: { prerace: { on: true, lines: [{ text, mode: 'text' }] } } }, 'prerace', {});
        } catch (e) {
          msg('The voice could not speak: ' + (e && (e as Error).message ? (e as Error).message : e));
        }
        return;
      }
      if (what === 'connect') {
        stopListening();
        S.guideBack = { step: p.step, title: stepTitle(STEPS[p.step][0], STEPS[p.step][1], Hardware.timingChosen(S.settings)) }; // (2.4.0: the pill that brings you back)
        S.tab = 'settings';
        S.settingsSub = 'hardware';
        S.hwSub = Hardware.timingChosen(S.settings);
        return render();
      }
      if (what === 'virtual') {
        const hw = Hardware.timingChosen(S.settings);
        b.disabled = true;
        const ok = await (VIRTUAL as Record<string, () => Promise<boolean>>)[hw]();
        if (!ok) msg('The virtual one could not be started. Open its page (App Settings, Timing Hardware) to see why.');
        else await render();
        return;
      }
      if (what !== 'next') return;
      b.disabled = true;
      try {
        if (step === 'welcome') return await go(1);
        if (step === 'track') {
          if (pick && pick.value) return await go(2, { trackId: pick.value });
          const t = trackRecord(
            { name: $('wz-tname').value, cars: $('wz-tcars').value, lanes: $('wz-tlanes').value, length: $('wz-tlen').value },
            typeof Devices !== 'undefined' ? Devices.capOf(S.settings) : 0
          );
          if (!t.record) {
            msg(t.error || '');
            return;
          }
          const row = await A.add('tracks', t.record);
          return await go(2, { trackId: row.id });
        }
        if (step === 'drivers') {
          const known = new Set((o.drivers || []).map((d: SF.Driver) => String(d.name || '').toLocaleLowerCase()));
          const names = namesOf([...view.querySelectorAll('[data-wzname]')].map(i => i.value));
          const ids = p.driverIds.slice();
          for (const name of names) {
            const same = (o.drivers || []).find((d: SF.Driver) => String(d.name || '').toLocaleLowerCase() === name.toLocaleLowerCase());
            if (same && !ids.includes(same.id))
              ids.push(same.id); // (a driver who is already in the database is not made twice)
            else if (!known.has(name.toLocaleLowerCase())) ids.push((await A.add('drivers', { name })).id);
          }
          return await go(5, { driverIds: ids });
        }
        if (step === 'cars') {
          const carIds = p.carIds.slice();
          for (const sel of view.querySelectorAll('[data-wzcarpick]')) carIds[Number(sel.dataset.wzcarpick)] = sel.value; // (2.4.0: from the shared library)
          for (const input of view.querySelectorAll('[data-wzcar]')) {
            const i = Number(input.dataset.wzcar),
              name = input.value.trim();
            if (input.disabled || !name) continue;
            carIds[i] = (await A.add('slotcars', { model: name })).id;
          }
          return await go(6, { carIds });
        }
        if (step === 'hardware') {
          showHwCards = false;
          return await go(Hardware.timingChosen(S.settings) === 'none' ? 4 : 3);
        }
        if (step === 'audio') {
          // (2.4.0) the commentary of the test race: a set of your own, a new set made from the preset (once), or none
          const A = audioNow();
          A.voice = ($('wz-voice') || {}).value ?? A.voice;
          if (!A.none && !A.own) {
            const sets = await A_list('audiosets');
            const made = A.setId && sets.find(x => x.id === A.setId);
            const want = {
              ...Sound.profile(Sound.defaultSet(`Commentary · ${A.preset}`), A.preset),
              name: `Commentary · ${A.preset}`,
              voice: A.voice
            };
            if (made) await A_upd('audiosets', made.id, want);
            else A.setId = (await api.add('audiosets', want)).id;
          }
          return await go(7, { audio: A });
        }
        if (step === 'sensors') {
          stopListening();
          return await go(4);
        }
        if (step === 'finish') {
          const track = (o.tracks || []).find((t: SF.Track) => t.id === p.trackId);
          if (track) {
            const au = p.audio && !p.audio.none ? p.audio.own || p.audio.setId : '';
            const setup = await A.add('racesetups', { ...setupRecord(S.schema, track.id), ...(au ? { audioSet: au } : {}) });
            const rows = assignmentRows(lanes, p.driverIds, p.carIds);
            await save({
              lastSetupId: setup.id,
              assignments: { ...(S.settings.assignments || {}), [setup.id]: rows },
              // (Carrera "On the track") driver n is offered for address n: Home names a car with it when that car crosses the line
              ...(Hardware.timingChosen(S.settings) === 'carrera'
                ? {
                    cuAddresses: Object.fromEntries(
                      rows.slice(0, 6).map((r, i) => [String(i + 1), { driverId: r.driverId, ...(r.carId ? { carId: r.carId } : {}) }])
                    )
                  }
                : {}),
              // (ARC Pro "On the track") driver n is offered for car ID n: Home names its card when its controller is switched on
              ...(Hardware.timingChosen(S.settings) === 'arcpro'
                ? {
                    arcCars: Object.fromEntries(
                      rows
                        .slice(0, 6)
                        .map((r, i) => [
                          String(i + 1),
                          { ...(r.driverId ? { driverId: r.driverId } : {}), ...(r.carId ? { carId: r.carId } : {}) }
                        ])
                        .filter(([, m]) => Object.keys(m).length)
                    )
                  }
                : {}),
              // (oXigen "On the track") driver n is offered for controller n: Home names its card when it is switched on
              ...(Hardware.timingChosen(S.settings) === 'oxigen'
                ? {
                    oxControllers: Object.fromEntries(
                      rows
                        .map((r, i) => [
                          String(i + 1),
                          { ...(r.driverId ? { driverId: r.driverId } : {}), ...(r.carId ? { carId: r.carId } : {}) }
                        ])
                        .filter(([, m]) => Object.keys(m).length)
                    )
                  }
                : {})
            });
          }
          await finish('done');
          return render();
        }
      } catch (e) {
        msg('Could not save: ' + (e && (e as Error).message ? (e as Error).message : e));
      } finally {
        if (b.isConnected) b.disabled = false;
      }
    };
  }

  // (2.4.0) "Back to the guide": while the guide sent you to another page, a pill at the bottom of the window brings you back to its step
  function pill() {
    if (typeof document === 'undefined') return;
    const S = typeof state !== 'undefined' ? state : null,
      g = S && S.settings && S.settings.setupGuide,
      show = !!(S && S.guideBack && S.tab !== 'home' && g && typeof g === 'object');
    let el = document.getElementById('wz-back');
    if (!show) {
      if (el) el.remove();
      if (S && S.tab === 'home') S.guideBack = null;
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'wz-back';
      el.setAttribute('role', 'region');
      el.setAttribute('aria-label', 'Setup guide');
      document.body.appendChild(el);
      el.onclick = (ev: SF.DomEventOn) => {
        if (!(ev.target && ev.target.closest && ev.target.closest('[data-wzback]'))) return;
        S.guideBack = null;
        S.tab = 'home';
        render();
      };
    }
    el.innerHTML = `<b>Setup guide</b><span>step ${S.guideBack!.step} · ${esc(S.guideBack!.title)}</span><button type="button" class="btn primary sm" data-wzback>← Back to the guide</button>`; // (!: show checked it)
  }
  const guide = {
    STEPS,
    TEST_LAPS,
    PRESETS,
    VERSION,
    shouldShow,
    progressOf,
    setupRecord,
    assignmentRows,
    trackRecord,
    gridOfTrack,
    stepTitle,
    carsMax,
    namesOf,
    render: draw,
    stop: () => {}, // (the app calls it on every render: a pairing in progress keeps listening; Pairing ends it itself)
    pill
  };
  root.SetupWizard = guide;
  if (typeof module !== 'undefined') module.exports = guide;
  return guide;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SetupWizard: typeof SetupWizardLib;
