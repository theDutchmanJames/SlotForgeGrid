// SlotForge Grid (oXigen speed effects): Car control on Race Control (docs/previews/oxigen-speed-effects.html section 3, chrono-rms-comparison.html
// section 2, option A of each). Two parts in one folder of the race page:
//   - "Why each car is at its speed": every car's top speed as a bar, the field cap of Balance of Power as a mark, and the reasons as chips,
//     lowest first (the lowest one holds the car), with what else the car is sent (minimum speed, brake, pit-lane speed);
//   - the car panel (R5, the Marshal's "Individual set up" of ChronO2): one car by hand, live: top speed, minimum speed (a traffic car that drives
//     itself), brake, pit-lane speed and a forced lane change, the brake of every car, "Back to the driver", and the dongle's five command slots.
// A device that only sets each car's power (Scalextric Pro, devicefacts.ts brake 'none') gets the same folder with its own rows: what holds every car
// under a yellow flag instead of the brake of every car, the power beside each value ("power 54 of 63"), and of the panel only the top speed.
// What a car gets comes from the binding (car.ccLimit, oxigenlink.ts); without one (not connected yet) it is worked out here the same way.
// Pure HTML builders and one mount() that wires the folder; tested in Node (tests/oxigenspeed.test.ts).
const CarControlUILib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const node = typeof module !== 'undefined';
  const CC = (): typeof CarControlLib => root.CarControl || (node ? require!('./carcontrol.js') : null);
  const Cs = (): typeof CarsLib | null => root.Cars || (node ? require!('./cars.js') : null);
  const DS = (): typeof DeviceStatsLib | null => root.DeviceStats || (node ? require!('./devicestats.js') : null); // (O11: the lap's trigger trace)
  const esc = (s: unknown) =>
    String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  const tag = (_test: string) => ''; // (no hardware-test marks in the app)
  type Eng = {
    cars?: SF.Car[];
    bop?: object | null;
    wxState?: string;
    tankOf?: (i: number) => number;
  };
  type Ctx = {
    setup?: Record<string, unknown> | null;
    /** the car control of the device binding (setManual, brakeAll, slotsOf); null: no device that sets the cars */
    dc?: SF.DeviceCarControl | null;
  };
  /** what car i gets: the binding's (car.ccLimit) or worked out the same way */
  function stateOf(eng: Eng | null | undefined, i: number, ctx: Ctx): SF.CarControlState | null {
    const c = eng && eng.cars ? eng.cars[i] : null;
    if (!c) return null;
    if (c.ccLimit) return c.ccLimit;
    const cc = CC(),
      o = cc.options(ctx.setup, eng!.bop || null);
    return cc.settingsOf(c, o, null, { tank: eng!.tankOf ? eng!.tankOf(i) : null, wet: eng!.wxState === 'wet' });
  }
  const DF = (): typeof DeviceFactsLib => root.DeviceFacts || require!('./devicefacts.js');
  /** the timing hardware in use; none chosen (a test, a page without settings): the folder as it is for a dongle that sets everything */
  const hw = (): SF.DeviceRaceFacts =>
    DF().isDevice(DF().chosen()) ? DF().of(DF().chosen()) : { ...DF().DEFAULTS, system: 'oXigen', unit: 'the dongle', brake: 'live' };
  /** "power 54 of 63": the step the device is sent for this share of the top speed; '' where it has none */
  const stepText = (pct: number, f: SF.DeviceRaceFacts) =>
    f.powerSteps ? `power ${pct <= 0 ? 0 : Math.max(1, Math.round((f.powerSteps * pct) / 100))} of ${f.powerSteps}` : '';
  const roundel = (c: SF.Car) => {
    const cs = Cs();
    return cs ? cs.roundel(c.lane, null) : `<span class="cc-num">${esc(c.lane + 1)}</span>`;
  };
  const pctText = (p: number) => (p === 0 ? 'stop' : p + '&nbsp;%');

  /** the "why" view: every car of the race, its top speed and its reasons. sel: the car whose panel is open (-1 none) */
  function whyHtml(eng: Eng | null | undefined, ctx: Ctx, sel = -1) {
    const cars = (eng && eng.cars) || [];
    if (!cars.length) return '<p class="muted">The cars show here once the race has them.</p>';
    const o = CC().options(ctx.setup, (eng && eng.bop) || null),
      cap = o.speedBop && o.room > 0 ? 100 - o.room : null;
    const f = hw();
    let limited = 0,
      stopped = 0;
    const rows = cars
      .map((c, i) => {
        const st = stateOf(eng, i, ctx);
        if (!c || !st) return '';
        if (st.pct === 0) stopped++;
        else if (st.pct < 100) limited++;
        const hold = st.why.length ? st.why[0].pct : 100,
          chips = st.why
            .map(
              w =>
                `<span class="cc-chip${w.pct === hold && hold < 100 ? ' hold' : ''}${typeof w.delta === 'number' && w.delta > 0 ? ' help' : ''}">${esc(CC().chipText(w))}</span>`
            )
            .join(''),
          extra = [
            stepText(st.pct, f),
            st.min ? `min ${st.min} %${st.minSrc === 'driver' ? ' (level)' : ''}` : '',
            st.brake < 100 ? `brake ${st.brake} %` : '',
            st.pit < 100 ? `pit ${st.pit} %` : '',
            st.full ? `no slot for ${st.full}` : ''
          ].filter(Boolean);
        return `<button type="button" class="cc-row${sel === i ? ' on' : ''}${st.full ? ' full' : ''}" data-cc-car="${i}" aria-pressed="${sel === i}">${roundel(c)}<span class="cc-who"><b>${esc(c.driverName || 'Car ' + (c.lane + 1))}</b><small>${esc(c.carName || '')}</small><span class="cc-chips">${chips || '<span class="cc-chip free">Full speed</span>'}</span></span><span class="cc-bar${st.pct === 0 ? ' stop' : ''}"><span style="width:${st.pct}%"></span>${cap !== null ? `<i style="left:${cap}%" title="Field cap ${cap} %"></i>` : ''}</span><span class="cc-val">${pctText(st.pct)}${extra.length ? `<small>${esc(extra.join(' · '))}</small>` : ''}</span></button>`;
      })
      .join('');
    const head = `<div class="cc-head"><b>Top speed per car</b><small>${esc(f.system)} ${esc(f.unit.replace(/^the /, ''))} · Car control ${o.on ? 'on' : 'off'}${cap !== null ? ` · field ${cap} %` : ''}</small><span class="cc-count${limited || stopped ? ' on' : ''}"><i></i>${limited} ${limited === 1 ? 'car' : 'cars'} limited${stopped ? ` · ${stopped} stopped` : ''}</span></div>`;
    return `${head}<div class="cc-rows" role="group" aria-label="Top speed per car: choose a car to set it by hand">${rows}</div><p class="muted cc-hint">The lowest chip holds the car. Choose a car to set it by hand.</p>`;
  }

  const range = (k: string, v: number, min: number, max: number, label: string) =>
    `<input type="range" min="${min}" max="${max}" step="1" value="${v}" data-cc-set="${k}" aria-label="${esc(label)}">`;
  const slotDots = (n: number) =>
    `<span class="cc-slots" title="${n} of 5 command codes the dongle keeps for this car">${[0, 1, 2, 3, 4].map(k => `<i${k >= n ? ' class="e"' : ''}></i>`).join('')}</span>`;
  /** the car panel of car i (R5): its own values and what holds it */
  function panelHtml(eng: Eng | null | undefined, i: number, ctx: Ctx) {
    const c = eng && eng.cars ? eng.cars[i] : null,
      st = stateOf(eng, i, ctx);
    if (!c || !st) return '';
    const cc = CC(),
      man = cc.manualOf(c),
      slots = ctx.dc ? ctx.dc.slotsOf(i) : { used: st.slots || 0, codes: [], id: null },
      live = !!ctx.dc;
    const top = man.max ?? 100,
      min = man.min ?? 0,
      brake = man.brake ?? 100,
      pit = man.pit ?? 100,
      lane = man.lane || '';
    const whyChips = st.why
      .map((w, k) => `<span class="cc-chip${k === 0 && w.pct < 100 ? ' hold' : ''}">${esc(cc.chipText(w))}</span>`)
      .join('');
    // (only a power to set: the top speed, and what stays with the driver)
    const f = hw();
    if (f.brake !== 'live')
      return `<div class="cc-panel" data-cc-panel="${i}"><div class="cc-ph">${roundel(c)}<div><h3>${esc(c.driverName || 'Car ' + (c.lane + 1))}</h3><small>Car ${c.lane + 1}${slots.id ? ` · car ID ${slots.id}` : ''}${c.carName ? ' · ' + esc(c.carName) : ''}</small></div><button type="button" class="btn sm" data-cc-close>Close</button></div>
<div class="cc-pr"><label>Top speed<small>your maximum · the lowest source wins</small></label><div>${range('max', top, 0, 100, 'Top speed')}<div class="cc-chips">${whyChips}</div></div><div class="cc-pv">${top} %<small>${st.pct !== top ? `now ${st.pct} % · ` : ''}${stepText(st.pct, f)}</small></div></div>
<div class="cc-only"><span class="dvt">ARC</span><span><b>${esc(f.unit.charAt(0).toUpperCase() + f.unit.slice(1))} sets a car's power, nothing else.</b> Braking, lane changes and the speed in the pit lane stay with the driver.</span></div>
<div class="cc-pf"><button type="button" class="btn primary" data-cc-clear${man.max === null ? ' disabled' : ''}>Back to the driver</button><span class="hint">Your maximum stays until you give the car back, or the race ends.</span>${live ? '' : `<span class="cc-full">${esc(f.unit.charAt(0).toUpperCase() + f.unit.slice(1))} is not connected: the value is kept and sent when it is.</span>`}</div></div>`;
    const row = (label: string, small: string, ctl: string, val: string, note = '') =>
      `<div class="cc-pr"><label>${label}<small>${small}</small></label><div>${ctl}${note}</div><div class="cc-pv">${val}</div></div>`;
    const seg = `<span class="cc-seg" role="group" aria-label="Lane changes">${[
      ['', "The driver's"],
      ['up', 'Force ↑'],
      ['down', 'Force ↓']
    ]
      .map(
        ([v, t]) =>
          `<button type="button" class="cc-b${lane === v ? ' on' : ''}" data-cc-lane="${v}" aria-pressed="${lane === v}"${v && !min ? ' disabled' : ''}>${t}</button>`
      )
      .join('')}</span>`;
    return `<div class="cc-panel" data-cc-panel="${i}"><div class="cc-ph">${roundel(c)}<div><h3>${esc(c.driverName || 'Car ' + (c.lane + 1))}</h3><small>Car ${c.lane + 1}${slots.id ? ` · controller ${slots.id}` : ''}${c.carName ? ' · ' + esc(c.carName) : ''}</small></div><button type="button" class="btn sm" data-cc-close>Close</button></div>
${row('Top speed', 'command 2 · the lowest source wins', range('max', top, 0, 100, 'Top speed'), `${top} %${st.pct !== top ? `<small>now ${st.pct} %</small>` : ''}`, `<div class="cc-chips">${whyChips}</div>`)}
${row('Minimum speed', 'command 3 · drives itself', range('min', min, 0, 60, 'Minimum speed'), min ? `${min} %` : 'off', `<div class="hint">${min ? 'The car never stops, even with the trigger released: a traffic car.' : 'Off. Above 0 the car never stops, even with the trigger released: a traffic car.'}${st.minSrc === 'driver' && !min ? ` The driver's level gives it ${st.min} %.` : ''}</div>`)}
${row('Brake', 'command 5', range('brake', brake, 0, 100, 'Brake'), `${brake} %${st.brake !== brake ? `<small>now ${st.brake} %</small>` : ''}`, `<div class="hint">${tag('T15')}</div>`)}
${row('Pit-lane speed', 'command 1 · between the pit magnets', range('pit', pit, 0, 100, 'Pit-lane speed'), pit < 100 ? `${pit} %` : 'none', `<div class="hint">The lower of every car's and this car's value. ${tag('T23')}</div>`)}
${row('Lane changes', 'command 3 · forced', seg, '', `<div class="hint">Forcing is offered only while the minimum speed drives the car (no driver on the trigger). ${tag('T24')}</div>`)}
${DS() ? DS()!.traceHtml(c) : ''}
<div class="cc-pf"><button type="button" class="btn primary" data-cc-clear${cc.manualOf(c).max === null && !min && brake >= 100 && pit >= 100 ? ' disabled' : ''}>Back to the driver</button><span class="hint">Dongle slots ${slotDots(slots.used)} ${slots.used} of 5 ${tag('T22')}</span>${st.full ? `<span class="cc-full">The ${esc(st.full)} found no free slot: clear a value of this car, or restart the race.</span>` : ''}${live ? '' : '<span class="cc-full">The dongle is not connected: the values are kept and sent when it is.</span>'}</div></div>`;
  }
  /** the brake of every car (command 5 global), set live */
  function brakeAllHtml(ctx: Ctx) {
    const v = ctx.dc && ctx.dc.brakeAll ? ctx.dc.brakeAll() : CC().options(ctx.setup).brakeAll;
    return `<div class="cc-all"><label>Brakes of every car<small>command 5 · a car's own brake can only be lower</small></label>${range('all', v, 0, 100, 'Brakes of every car')}<b>${v} %</b><span class="hint">${tag('T15')}</span></div>`;
  }
  /** (a device without a brake) what every car gets while a yellow flag is out, to read only: the Safety Car's pace, or the device's own */
  function yellowAllHtml(ctx: Ctx) {
    const v = ctx.dc && ctx.dc.yellow ? ctx.dc.yellow() : hw().yellowPace;
    return `<div class="cc-all" data-cc-yellow><label>Every car under yellow<small>the Safety Car's pace while it is out</small></label><span class="cc-bar${v === 0 ? ' stop' : ''}"><span style="width:${v}%"></span></span><b>${v === 0 ? 'stop' : v + ' %'}</b></div>`;
  }
  /** the whole folder: the brake of every car, the why view, and the open car's panel */
  function html(eng: Eng | null | undefined, ctx: Ctx, sel = -1) {
    return `${hw().brake === 'live' ? brakeAllHtml(ctx) : yellowAllHtml(ctx)}${whyHtml(eng, ctx, sel)}${sel >= 0 ? panelHtml(eng, sel, ctx) : ''}`;
  }
  /** wire the folder: o.eng() the race, o.dc() the device's car control, o.setup, o.changed() after a change (the race updates) */
  function mount(
    box: HTMLElement,
    o: { eng: () => Eng | null; dc: () => SF.DeviceCarControl | null | undefined; setup: Record<string, unknown>; changed?: () => void }
  ) {
    let sel = -1,
      last = '';
    const ctx = (): Ctx => ({ setup: o.setup, dc: o.dc() || null });
    function draw(force = false) {
      // (a slider being dragged is never redrawn under the finger)
      const a = typeof document !== 'undefined' ? document.activeElement : null;
      if (!force && a && box.contains(a) && (a as HTMLElement).tagName === 'INPUT') return;
      const h = html(o.eng(), ctx(), sel);
      if (h !== last) {
        last = h;
        box.innerHTML = h;
      }
    }
    const set = (patch: Partial<SF.CarManual> | null) => {
      const dc = o.dc();
      if (dc && sel >= 0) {
        dc.setManual(sel, patch);
      } else if (sel >= 0) {
        const c = o.eng()?.cars?.[sel];
        if (c) CC().setManual(c, patch); // (no device yet: the value waits on the car, the binding sends it on connect)
      }
      if (o.changed) o.changed();
      draw(true);
    };
    box.addEventListener('click', ev => {
      const t = (ev.target as HTMLElement).closest ? (ev.target as HTMLElement).closest('button') : null;
      if (!t) return;
      const ds = t.dataset;
      if (ds.ccCar !== undefined) {
        const i = Number(ds.ccCar);
        sel = sel === i ? -1 : i;
        draw(true);
      } else if (ds.ccClose !== undefined) {
        sel = -1;
        draw(true);
      } else if (ds.ccClear !== undefined) set(null);
      else if (ds.ccLane !== undefined) set({ lane: (ds.ccLane as '' | 'up' | 'down') || '' });
    });
    box.addEventListener('change', ev => {
      const t = ev.target as HTMLInputElement;
      const k = t && t.dataset ? t.dataset.ccSet : '';
      if (!k) return;
      const v = Math.round(Number(t.value));
      if (k === 'all') {
        const dc = o.dc();
        if (dc && dc.setBrakeAll) dc.setBrakeAll(v);
        if (o.changed) o.changed();
        return draw(true);
      }
      set({ [k]: v } as Partial<SF.CarManual>);
    });
    draw(true);
    return { draw, select: (i: number) => ((sel = i), draw(true)) };
  }
  /** (O8) the level select of a Home grid row: shown when the race setup uses the drivers' levels on oXigen; '' = the driver's own level */
  function levelRowHtml(
    setup: Record<string, unknown> | null | undefined,
    device: string,
    row: { level?: string; driverId?: string },
    i: number,
    driver: { level?: unknown } | null | undefined,
    settings: Record<string, unknown> | null | undefined,
    disabled = false
  ) {
    if (
      (root.DeviceFacts || require!('./devicefacts.js')).of(device).topSpeed !== 'live' ||
      !setup ||
      setup.carControl !== 'on' ||
      setup.ccLevels !== 'on' ||
      !row.driverId
    )
      return '';
    const cc = CC(),
      table = cc.levelTable(settings),
      own = table.find(l => l.key === driver?.level),
      now = table.find(l => l.key === (row.level || driver?.level));
    const opts = [
      `<option value=""${!row.level ? ' selected' : ''}>${own ? `Driver's level: ${esc(own.name)}` : "Driver's level: none"}</option>`,
      ...table.map(
        l =>
          `<option value="${l.key}"${row.level === l.key ? ' selected' : ''}>${esc(l.name)} · ${l.pct} %${l.min ? ` · min ${l.min} %` : ''}</option>`
      )
    ].join('');
    return `<span class="cc-level"><span class="cc-lvtag${now ? '' : ' none'}">${now ? `${esc(now.name)} <i>${now.pct} %</i>` : 'Full speed'}</span><select data-cc-level="${i}" aria-label="Driver level for row ${i + 1} (this race)"${disabled ? ' disabled' : ''}>${opts}</select>${now && now.min ? `<small class="muted">min speed ${now.min} %</small>` : ''}</span>`;
  }
  // ---- the widgets (Layout Editor, Car Control): what car control does to the cars, as every screen sees it (car.ccLimit, shared with the
  // other car fields: liveshare.ts). A car without one is at full speed ----
  const holdOf = (st: SF.CarControlState | null | undefined) => (st && st.pct < 100 && st.why.length ? st.why[0] : null);
  /** Speed Limits (a race widget): every car's top speed and the reason that holds it; opt.rows: how many cars, opt.only: only limited cars */
  function widgetTowerHtml(eng: Eng | null | undefined, opt: Record<string, unknown> = {}) {
    const cars = ((eng && eng.cars) || []).filter(Boolean),
      n = Math.max(1, Math.min(39, Math.round(Number(opt.rows)) || 8)),
      list = cars.filter(c => opt.only !== true || (c.ccLimit && c.ccLimit.pct < 100)).slice(0, n);
    if (!list.length) return '<div class="ccw-empty">Every car at full speed</div>';
    return `<div class="ccw-t">${list
      .map(c => {
        const st = c.ccLimit || null,
          pct = st ? st.pct : 100,
          h = holdOf(st);
        return `<div class="ccw-r${pct === 0 ? ' stop' : ''}">${roundel(c)}<span class="ccw-n">${esc(c.driverName || 'Car ' + (c.lane + 1))}</span><span class="ccw-bar"><span style="width:${pct}%"></span></span><b class="ccw-p">${pctText(pct)}</b><span class="ccw-w">${h ? esc(CC().chipText(h)) : ''}</span></div>`;
      })
      .join('')}</div>`;
  }
  /** Speed Limit (a car widget): the car's top speed, why, and what else it is sent */
  function widgetCarHtml(_eng: Eng | null | undefined, c: SF.Car | null | undefined) {
    if (!c) return '<div class="ccw-empty">–</div>';
    const st = c.ccLimit || null,
      pct = st ? st.pct : 100,
      h = holdOf(st),
      more = st
        ? [st.min ? `min ${st.min} %` : '', st.brake < 100 ? `brake ${st.brake} %` : '', st.pit < 100 ? `pit ${st.pit} %` : '']
            .filter(Boolean)
            .join(' · ')
        : '';
    return `<div class="ccw-c${pct === 0 ? ' stop' : pct < 100 ? ' lim' : ''}"><b class="ccw-big">${pct === 0 ? 'STOP' : pct + '%'}</b><span class="ccw-why">${h ? esc(CC().chipText(h)) : 'Full speed'}</span><span class="ccw-bar"><span style="width:${pct}%"></span></span>${more ? `<small>${esc(more)}</small>` : ''}</div>`;
  }
  const api = { widgetTowerHtml, widgetCarHtml, levelRowHtml, stateOf, whyHtml, panelHtml, brakeAllHtml, yellowAllHtml, html, mount };
  root.CarControlUI = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarControlUI: typeof CarControlUILib;
