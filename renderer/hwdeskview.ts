// App Settings › Timing Hardware as a Timing Desk (2.4.0, SlotForgeRestyle.md "Timing Desk"): the overview with the big card and the live lanes, the interfaces
// as cards with Connect & use, every interface page under the same big card with its sections as tabs (SettingsRail, secTabs), Diagnostics behind a switch,
// and the Forgotten devices. The words and the cards are made by renderer/hwdesk.js.
// Uses the page's globals (state, api, render, setTimingHw, timingConnectedNow, the connect and close functions of every interface page).

// ---- the crossings since the app started, from the interface that counts the laps (every lane: hits, last crossing, last lap) ----
const HwLive = (() => {
  let T: SF.SensorTally | null = null,
    off: (() => void) | null = null,
    key = '',
    timer: any = 0; // any: a timer (the tests' Node can unref it)
  const listeners = new Set<(lane: number) => void>();
  const lanes = () => deskLanes().lanes;
  function watch() {
    if (typeof SensorTest === 'undefined' || typeof state === 'undefined' || !state.settings) return;
    const chosen = Hardware.timingChosen(state.settings),
      src = chosen === 'none' ? null : SensorTest.source(chosen, state.settings),
      on = !!(src && src.connected()),
      n = lanes(),
      k = [chosen, on, n].join('|');
    if (k === key) return;
    key = k;
    if (off) off();
    off = null;
    if (!T || T.lanes !== n) T = SensorTest.createTally(n);
    if (src && on)
      off = src.listen((lane: number, _at: number, measured: number | undefined) => {
        SensorTest.hit(T!, lane, typeof performance !== 'undefined' ? performance.now() : Date.now(), measured);
        listeners.forEach(f => {
          try {
            f(lane);
          } catch (x) {
            /* a page that is gone */
          }
        });
      });
  }
  function start() {
    if (timer) return;
    watch();
    timer = setInterval(watch, 1500);
    if (timer && timer.unref) timer.unref(); // (a test without a window ends)
  }
  return {
    start,
    watch,
    tally: () => T,
    total: () => (T ? T.hits.reduce((a: number, b: number) => a + b, 0) : 0),
    on(f: (lane: number) => void) {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    reset() {
      T = SensorTest.createTally(lanes());
    }
  };
})();
// the lanes to show: the track of the next race (Home), else the lanes set on the interface, else 4
function deskLanes() {
  const r = (typeof state !== 'undefined' && state.raceCheckInput) || {};
  if (Number(r.lanes) > 0) return { lanes: Math.min(8, Number(r.lanes)), from: r.trackName || 'the next race' };
  return { lanes: 4, from: '' };
}
// (2.4.0 review) a Connect press connects: the port chosen on the page, else the remembered one, also when "connect when the app starts" is off
const DESK_CONNECT = {
  ds: () =>
    typeof dsc !== 'undefined' && dsc.dev && !dsc.open && typeof dscOpen === 'function'
      ? dscOpen()
      : typeof dscAutoConnect === 'function' && dscAutoConnect()
};
const DESK_CLOSE = {
  ds: () => typeof dscClose === 'function' && dscClose()
};
let deskNote = '',
  deskTimer: any = 0; // any: a timer (the tests' Node can unref it)
// Connect & use: this interface counts the laps from now on, and it connects by itself when it is remembered or plugged in; else its Connection section opens
async function deskUse(id: string, box: HTMLElement) {
  if ((await setTimingHw(id)) === false) return;
  try {
    await (DESK_CONNECT as Record<string, () => unknown>)[id]();
  } catch (x) {
    /* said below */
  }
  await new Promise(r => setTimeout(r, 400));
  const on = (timingConnectedNow() as Record<string, boolean>)[id];
  deskNote = on ? '' : 'It counts the laps once it is connected: choose its port under Connection.';
  state.hwSub = id;
  renderHardwareArea(box);
}
function deskStanding() {
  const s = state.settings || {},
    chosen = Hardware.timingChosen(s),
    connected = timingConnectedNow();
  const remembered: Record<string, string> = {};
  for (const [id, k] of Object.entries({ ds: 'dsDevice' })) if (s[k]) remembered[id] = 'remembered device';
  return { chosen, connected, remembered };
}
// the big card of an interface page, or of the overview
function deskHero(id: string) {
  const ctx = deskStanding(),
    L = deskLanes(),
    d = HwDesk.deviceOf(id);
  if (id === 'overview' && ctx.chosen === 'none')
    return HwDesk.heroHtml({
      id: 'none',
      kicker: 'Timing hardware',
      name: 'Nothing counts laps yet',
      tone: 'none',
      state: 'Laps are only counted by hand',
      note: 'Plug in your timing interface: Timing finds it and asks if it should count the laps. Or choose one below.',
      actions: [
        { id: 'find', label: 'Find my interface', primary: true, icon: 'bolt' },
        { id: 'virtual', label: 'Try a virtual one' }
      ]
    });
  const shown = id === 'overview' ? HwDesk.deviceOf(ctx.chosen) : d;
  if (!shown) return '';
  const st = HwDesk.standing(shown.id, ctx),
    counting = ctx.chosen === shown.id,
    on = !!(ctx.connected as Record<string, boolean>)[shown.id];
  const facts = [[L.lanes, L.from ? ` lanes, from ${L.from}` : ' lanes']];
  if (shown.id === 'ds' && state.settings.dsType) facts.push([Hardware.dsTypeName(state.settings.dsType), ' model']);
  const actions: { id: string; label: string; primary?: boolean; icon?: string }[] = counting
    ? on
      ? [
          { id: 'test', label: 'Test the sensors', primary: id === 'overview', icon: 'check' },
          { id: 'disconnect', label: 'Disconnect' }
        ]
      : [
          { id: 'connect', label: 'Connect', primary: true, icon: 'bolt' },
          { id: 'connection', label: 'Choose the port' }
        ]
    : [{ id: 'use', label: 'Connect & use', primary: true, icon: 'bolt' }, ...(on ? [{ id: 'disconnect', label: 'Disconnect' }] : [])];
  if (id === 'overview') actions.push({ id: 'none', label: 'Count laps by hand' }); // (no timing hardware: the keys or simulated cars)
  return HwDesk.heroHtml({
    id: shown.id,
    kicker: counting ? 'Counts the laps' : 'Interface',
    name: shown.name,
    tone: counting ? (on ? 'use' : 'warn') : on ? 'ready' : 'off',
    state: counting
      ? on
        ? 'Connected · counting laps'
        : 'Not connected · no laps are counted'
      : on
        ? 'Connected · not counting laps'
        : st.text,
    facts,
    note: id === shown.id && deskNote ? deskNote : '',
    actions
  });
}
function renderTimingDesk(box: HTMLElement) {
  clearInterval(deskTimer);
  HwLive.start();
  HwLive.watch();
  const ids = ['overview', ...HwDesk.DEVICES.map(d => d.id), 'forgotten'];
  if (!ids.includes(state.hwSub)) state.hwSub = 'overview';
  const ctx = deskStanding();
  box.innerHTML = `<div class="sub" id="hwtabs" role="tablist"></div><div id="hwhero"></div><div id="hwbox" class="hd-box"></div><div id="hwdiag"></div>`;
  renderTabs(
    document.getElementById('hwtabs'),
    [['overview', 'Overview'], ...HwDesk.DEVICES.map(d => [d.id, d.name]), ['forgotten', 'Forgotten devices']],
    state.hwSub,
    (id: string) => {
      deskNote = '';
      state.hwSub = id;
      renderHardwareArea(box);
    }
  );
  // every tab says how it stands
  document.querySelectorAll?.('#hwtabs .tab').forEach(b => {
    const id = b.dataset.id,
      st =
        id === 'overview'
          ? ctx.chosen === 'none'
            ? ['warn', 'Nothing counts laps yet']
            : [
                (ctx.connected as Record<string, boolean>)[ctx.chosen] ? 'use' : 'warn',
                `${(HwDesk.deviceOf(ctx.chosen) || {}).name} counts the laps`
              ]
          : id === 'forgotten'
            ? ['off', `${(state.settings.hwIgnored || []).length} set aside`]
            : (s => [s.tone, s.text])(HwDesk.standing(id, ctx));
    b.classList.toggle('inuse', id === ctx.chosen);
    b.insertAdjacentHTML?.(
      'beforeend',
      `<span class="hwt-state" data-state="${st[0] === 'use' ? 'on' : st[0]}"><i aria-hidden="true"></i>${esc(st[1])}</span>`
    );
  });
  const hero = document.getElementById('hwhero'),
    body = document.getElementById('hwbox'),
    diag = document.getElementById('hwdiag');
  if (state.hwSub !== 'forgotten') hero.innerHTML = deskHero(state.hwSub);
  hero.onclick = (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => deskAct(ev.target.closest('[data-hd-act]'), box);
  // the live lanes of what counts the laps: on the overview, and on its own page
  const drawLanes = () => {
    const lanesBox = document.getElementById('hd-lanes');
    if (!lanesBox || !lanesBox.isConnected) return;
    const T = HwLive.tally(),
      on = ctx.chosen !== 'none' && (timingConnectedNow() as Record<string, boolean>)[ctx.chosen];
    const html = on ? HwDesk.laneCardsHtml(T, { now: performance.now(), sensors: null }) : '';
    if (lanesBox.innerHTML !== html) lanesBox.innerHTML = html;
  };
  if (state.hwSub === ctx.chosen && (ctx.connected as Record<string, boolean>)[ctx.chosen])
    hero.insertAdjacentHTML('beforeend', '<div id="hd-lanes"></div>');
  // the page follows a connection that changes (a port chosen below, a cable pulled): the big card, the tabs and the lanes are drawn again
  const sigOf = () => JSON.stringify([Hardware.timingChosen(state.settings), timingConnectedNow()]);
  const sig = sigOf();
  deskTimer = setInterval(() => {
    if (!hero.isConnected) return clearInterval(deskTimer);
    if (sigOf() !== sig) {
      if ((timingConnectedNow() as Record<string, boolean>)[Hardware.timingChosen(state.settings)]) deskNote = '';
      clearInterval(deskTimer);
      return renderHardwareArea(box);
    }
    drawLanes();
  }, 500);
  if (deskTimer && deskTimer.unref) deskTimer.unref();
  drawLanes();
  if (state.hwSub === 'overview') {
    body.innerHTML = `<div id="hd-lanes"></div><div class="hd-h"><h3>Interfaces</h3><span>One counts the laps at a time. Connect &amp; use connects it and puts it in use.</span></div><div class="hd-cards">${HwDesk.DEVICES.map(
      d =>
        HwDesk.cardHtml(d, HwDesk.standing(d.id, ctx), {
          primary:
            ctx.chosen === 'none'
              ? false
              : d.id !== ctx.chosen && !!ctx.remembered[d.id] && !(ctx.connected as Record<string, boolean>)[ctx.chosen]
        })
    ).join('')}${HwDesk.soonCard()}</div>`;
    drawLanes();
    body.onclick = (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
      const open = ev.target.closest('[data-hd-open]'),
        use = ev.target.closest('[data-hd-use]');
      if (open) {
        state.hwSub = open.dataset.hdOpen;
        return renderHardwareArea(box);
      }
      if (use) return deskUse(use.dataset.hdUse, box);
    };
    return;
  }
  if (state.hwSub === 'forgotten') {
    hero.innerHTML = '';
    body.innerHTML = `<div class="hd-h"><h3>Forgotten devices</h3><span>USB devices you said are not timing hardware. Timing does not ask about them again until you choose Ask again.</span></div>${HwDesk.forgottenHtml(state.settings.hwIgnored, (k: string) => (typeof HwDetect !== 'undefined' && (HwDetect as any).nameOf ? (HwDetect as any).nameOf(k) : ''))}`; // any: HwDetect has no nameOf (yet): it is read only when there; any: the same
    body.onclick = async (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
      const b = ev.target.closest('[data-hd-unforget]');
      if (!b) return;
      state.settings = await api.setSettings({
        hwIgnored: (state.settings.hwIgnored || []).filter((k: string) => k !== b.dataset.hdUnforget)
      });
      renderHardwareArea(box);
    };
    return;
  }
  // an interface page: its own page under the big card, the Diagnostics switch under it
  const dev = HwDesk.deviceOf(state.hwSub);
  diag.innerHTML = dev!.diag.length
    ? `<label class="hd-fold"><span class="ico">${HwDesk.ICON.plugin(16)}</span><span><b>Diagnostics</b> · ${
        dev!.id === 'ds' ? 'making a capture for the developers, checking a saved capture, the raw data' : 'the raw data and the saved logs'
      }. For finding faults with the interface.</span><input type="checkbox" role="switch" data-hd-diag${state.settings.hwDiagnostics ? ' checked' : ''}></label>`
    : '';
  diag.onchange = async (ev: SF.DomEventOn<HTMLInputElement>) => {
    if (!ev.target.matches('[data-hd-diag]')) return;
    state.settings = await api.setSettings({ hwDiagnostics: ev.target.checked });
    renderHardwareArea(box);
  };
  if (state.hwSub === 'ds') return renderDsSettings(body);
}
async function deskAct(b: HTMLButtonElement | null, box: HTMLElement): Promise<any> {
  // any: what the action gives back (nothing, or the answer of a dialog it opened); some paths give nothing
  if (!b || b.disabled) return;
  const ctx = deskStanding(),
    id = HwDesk.deviceOf(state.hwSub) ? state.hwSub : ctx.chosen,
    act = b.dataset.hdAct;
  if (act === 'use') return deskUse(id, box);
  if (act === 'none') {
    if ((await setTimingHw('none')) === false) return;
    return renderHardwareArea(box);
  }
  if (act === 'find' || act === 'virtual') {
    // nothing is chosen: the page of the interface has the port finder and a virtual one
    state.hwSub = 'ds';
    deskNote =
      act === 'virtual'
        ? 'Use the virtual DS box under Connection, then Connect & use.'
        : 'Plug it in, then choose its port under Connection.';
    return renderHardwareArea(box);
  }
  if (act === 'test')
    return SensorTest.openDialog({
      lanes: deskLanes().lanes,
      hw: ctx.chosen,
      name: (HwDesk.deviceOf(ctx.chosen) || {}).name,
      settings: state.settings
    });
  // (audit 2026-11) while a race is open the timing hardware is not disconnected or remapped from here (it would end the race, or count laps for the wrong car)
  if ((act === 'disconnect' || act === 'use') && typeof raceKept === 'function' && raceKept()) {
    deskNote = 'Finish or leave the race before disconnecting or changing the timing hardware.';
    return renderHardwareArea(box);
  }
  if (act === 'disconnect') {
    b.disabled = true;
    try {
      await (DESK_CLOSE as Record<string, () => unknown>)[id]();
    } finally {
      renderHardwareArea(box);
    }
    return;
  }
  if (act === 'connect') {
    b.disabled = true;
    try {
      await (DESK_CONNECT as Record<string, () => unknown>)[id]();
    } catch (x) {
      /* said below */
    }
    await new Promise(r => setTimeout(r, 400));
    deskNote = (timingConnectedNow() as Record<string, boolean>)[id] ? '' : 'Not connected yet: choose its port under Connection.';
    return renderHardwareArea(box);
  }
  if (act === 'connection') {
    if (state.hwSub !== id) {
      state.hwSub = id;
      renderHardwareArea(box);
    }
    return SettingsRail.show && SettingsRail.show('connection');
  }
}
