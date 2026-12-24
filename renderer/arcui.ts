// SlotForge Grid: the Scalextric Pro (ARC Pro) powerbase as a timing device (devices.ts). It registers itself once and is then the timing choice
// 'arcpro', its card and page in App Settings › Timing Hardware, the status chip, Home's "On the track" (a card per car ID whose controller is
// switched on) and the race's device (bind: arcrace.ts). The link itself is arclink.ts over Web Bluetooth (arcble.ts) or the virtual powerbase
// (arcsim.ts); this file holds the one link of the app and the page (docs/previews/arc-pro-in-grid.html):
// - Connect (1B): three things to know, then Connect (Bluetooth asks for the powerbase; two or more: the person chooses) and "No track at hand:
//   a virtual one". Refused: a powerbase in analogue mode, an ARC One / ARC Air. Connected: the firmware (Bluetooth and base) and the
//   controllers that are switched on. The setup guide's hardware step and the page's Connection draw the same card (connectHtml)
//   Under it the throttle curves (docs/previews/race-review-controls.html 7): a switch, on by default (arcOptions.curves), Grid writes a straight
//   curve to every car ID on connect (arclink.ts writeCurves); when it last did, and "Write them again". A failed write is said on the card
// - Cars: car ID 1-6, its controller, the car of the grid it drives, laps, the pit stop
// - Pit stops (5): with the brake button (the default), or none (arcOptions.pit)
// - Car ID: programs the ID of the one car on the track (never during a race)
// - Monitor: the capture log (Copy, Save, Clear), as the other devices
// Bluetooth needs a click to choose the powerbase, so it never connects by itself at start; a lost link reconnects by itself (arclink.ts).
// Closing the window: the power off first, at once (closing()).
const ArcUiLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const P: typeof ArcProtocolLib = typeof module !== 'undefined' ? require!('./arcprotocol.js') : root.ArcProtocol;
  const L: typeof ArcLinkLib = typeof module !== 'undefined' ? require!('./arclink.js') : root.ArcLink;
  const R: typeof ArcRaceLib = typeof module !== 'undefined' ? require!('./arcrace.js') : root.ArcRace;
  const RU: typeof ArcRumbleLib = typeof module !== 'undefined' ? require!('./arcrumble.js') : root.ArcRumble;
  const B: typeof ArcBleLib = typeof module !== 'undefined' ? require!('./arcble.js') : root.ArcBle;
  const S: typeof ArcSimLib = typeof module !== 'undefined' ? require!('./arcsim.js') : root.ArcSim;
  const DF: typeof DeviceFactsLib = typeof module !== 'undefined' ? require!('./devicefacts.js') : root.DeviceFacts;
  const ID = 'arcpro',
    NAME = 'Scalextric Pro (ARC Pro)',
    SHOWN = 500;
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]!
    );
  const settings = (): SF.Settings => (typeof state !== 'undefined' && state.settings) || {};
  const options = () => ({
    curves: true,
    ...(settings().arcOptions || {}),
    pit: (settings().arcOptions?.pit === 'none' ? 'none' : 'brake') as SF.ArcPitMode,
    sensor2: sensor2Now || settings().arcOptions?.sensor2 === true,
    pitBeside: settings().arcOptions?.pitBeside === true,
    pitBrakeS: DF.brakeSeconds(settings().arcOptions)
  });
  /** the pit lane for the lap tracker */
  const lapOptions = () => ({ pit: options().pit, pitStopMs: options().pitBrakeS * 1000 });
  const save = async (patch: Partial<SF.Settings>) => {
    try {
      const s = typeof api !== 'undefined' ? await api.setSettings(patch) : null;
      if (s && typeof state !== 'undefined') state.settings = s;
    } catch {
      /* not remembered; the connection goes on */
    }
  };
  let sensor2Now = false; // (a virtual powerbase's: not remembered)
  type Link = ReturnType<typeof ArcLinkLib.createLink>;
  let link: Link | null = null,
    sim: ReturnType<typeof ArcSimLib.createSim> | null = null,
    offLink: (() => void)[] = [],
    box: HTMLElement | null = null,
    message = '';
  const conn = { state: 'idle' as 'idle' | 'looking' | 'none', error: '', refusal: '' as '' | SF.ArcRefusal };
  const listeners = new Set<() => void>(), // (the status chips of Home and the race screen)
    presses = new Set<(n: number) => void>(); // (pairing.ts: a car over the line says its car ID)
  const tell = (set: Set<(v: any) => void>, v?: unknown) =>
    // any: the listeners of one set take the same value
    set.forEach(f => {
      try {
        f(v);
      } catch {
        /* a listener never stops the link */
      }
    });
  const connected = () => !!link && link.connected;
  // a new link on a transport (Bluetooth or the virtual powerbase): the page and the chips follow it
  function attach(t: SF.ArcTransport) {
    offLink.forEach(f => f());
    link = L.createLink(t, { curves: () => options().curves !== false, laps: lapOptions() });
    const l = link;
    offLink = [
      l.onStatus(() => {
        tell(listeners);
        paintConnect();
        paintSoon();
        paintDrive();
      }),
      l.on(e => {
        if (e.type === 'lapEvent' && (e.event.type === 'lap' || e.event.type === 'firstCrossing')) tell(presses, e.event.car);
        if (e.type === 'curves') {
          // (a virtual powerbase is never remembered)
          if (e.state === 'done' && !l.virtual)
            void save({ arcOptions: { ...(settings().arcOptions || {}), curvesAt: l.link.curves.at || Date.now() } });
          paintConnect();
          paintCurves();
        }
        // (the speed trap is offered once a second sensor gave a time)
        if (e.type === 'lapEvent' && e.event.type === 'sensor2' && e.event.atTicks > 0) {
          if (l.virtual) sensor2Now = true;
          else if (!settings().arcOptions?.sensor2) void save({ arcOptions: { ...(settings().arcOptions || {}), sensor2: true } });
        }
        if (e.type === 'phase' || e.type === 'connected' || e.type === 'reconnected') redraw();
        else if (e.type === 'throttle' || e.type === 'lapEvent') paintSoon();
      })
    ];
    return l;
  }

  // ---- connecting ----
  async function findConnect(o: { bluetooth?: SF.BleBluetooth } = {}) {
    if (connected()) return true;
    if (conn.state === 'looking') return false;
    Object.assign(conn, { state: 'looking', error: '', refusal: '' });
    message = '';
    paintConnect();
    let ok = false;
    try {
      if (link && link.lost) await link.forget();
      const l = attach(B.createTransport(o.bluetooth ? { bluetooth: o.bluetooth } : {}));
      sim = null;
      ok = await l.connect();
      conn.error = ok ? '' : l.link.error;
      conn.refusal = ok ? '' : l.link.refusal;
    } catch (x) {
      conn.error = String((x as Error)?.message || x);
    }
    conn.state = ok ? 'idle' : 'none';
    paintConnect();
    redraw();
    return ok;
  }
  /** a virtual powerbase with four imaginary cars (controllers 1-4 switched on), for this session only: never remembered */
  async function useVirtual() {
    if (link && link.connected) await close();
    sim = S.createSim({
      cars: [
        { lapMs: 6200 },
        { lapMs: 6500, lane: 2, position: 0.45 },
        { lapMs: 6800, position: 0.4 },
        { lapMs: 7100, lane: 2, position: 0.35 }
      ]
    });
    const l = attach(sim);
    Object.assign(conn, { state: 'looking', error: '', refusal: '' });
    paintConnect();
    const ok = await l.connect();
    conn.state = ok ? 'idle' : 'none';
    conn.error = ok ? '' : l.link.error;
    paintConnect();
    redraw();
    return ok;
  }
  const connect = () => findConnect();
  async function close() {
    if (link) {
      if (link.lost) await link.forget();
      else await link.close();
    }
    conn.state = 'idle';
    message = '';
    paintConnect();
    redraw();
  }
  /** the window closes: the power off at once (best effort; Bluetooth cannot be waited for) */
  function closing() {
    if (link) link.closing();
  }
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('beforeunload', () => closing());

  // ---- the Connect card (1B) ----
  const STEPS = [
    'Switch it on, in digital mode.',
    'Close the Scalextric app: only one app can connect.',
    'If Grid loses the connection during a race, the cars keep going: switch the power off at the powerbase.'
  ];
  const CHECK = [
    'Is the powerbase switched on, in digital mode?',
    'Close the Scalextric app on your phone or tablet: only one app can connect.',
    'Bluetooth is on for this computer. On Linux: take the powerbase out of the Bluetooth settings if it is listed there, or the system keeps it for itself.'
  ];
  /** the controllers that are switched on, as chips */
  function onChipsHtml(guide = false) {
    const on = link && link.connected ? link.controllers().filter(c => c.online) : [];
    return `<div class="cu-chips ox-onchips">${
      on.length
        ? on.map(c => `<span class="cu-chip special"><i class="ox-dot" aria-hidden="true"></i>Controller ${c.address}</span>`).join('') +
          `<span class="muted">switched on${guide ? ' · the next step names them' : ''}</span>`
        : '<span class="muted">No controller is switched on yet. Switch one on: it shows here.</span>'
    }</div>`;
  }
  function connectedText() {
    if (!link) return '';
    return `Connected: ${link.virtual ? 'the virtual ' : ''}${esc(link.firmwareText())}`;
  }
  // ---- the throttle curves (section 7 of the race review's controls) ----
  /** what the Connect card says of them: only when they may not be straight */
  function curvesNote() {
    if (!link || !link.connected) return '';
    const c = link.link.curves;
    return c.state === 'failed'
      ? `<p class="cu-cstate" role="alert" data-arc-curvenote>The throttle curves could not be written (${esc(c.error)}). You can race: a curve set in another app may still make one car faster or slower.</p>`
      : c.state === 'left' && options().curves === false
        ? '<p class="cu-cstate" data-arc-curvenote>Throttle curves set in another app may be in place: Grid leaves them alone.</p>'
        : '';
  }
  const clockText = (at: number) => {
    const d = new Date(at),
      time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return d.toDateString() === new Date().toDateString()
      ? 'at ' + time
      : `on ${d.getDate()} ${d.toLocaleString('en-GB', { month: 'short' })} at ${time}`;
  };
  function curvesText() {
    const c = link && link.connected ? link.link.curves : null,
      at = (c && c.at) || options().curvesAt || 0;
    if (c && c.state === 'writing') return 'Writing the throttle curves…';
    if (c && c.state === 'waiting') return 'A race is on: Grid writes the rest when it is over.';
    if (c && c.state === 'failed') return `Not written: ${c.error}.`;
    return at ? `Last written ${clockText(at)}.` : 'Not written yet.';
  }
  function curvesHtml() {
    const on = options().curves !== false,
      busy = !!link && link.connected && link.link.curves.state === 'writing',
      can = !!link && link.phase === 'idle' && !busy;
    return `<div class="ss-sheet arc-curves" id="arc-curves" data-ss-raw="1"><div class="ss-row ss-switchrow"><div class="ss-t"><b>Grid sets the throttle curves</b><span class="ss-hint">Every car ID gets a straight curve each time Grid connects, so a curve set in another app can't make one car faster or slower. In a race a car gets the curve of its driver (Database › Drivers).</span></div><div class="ss-ctl"><input type="checkbox" class="ss-switch" id="arc-curves-on" aria-label="Grid sets the throttle curves"${on ? ' checked' : ''}><span class="ss-swl">${on ? 'On' : 'Off'}</span></div></div>
      <div class="ss-row"><div class="ss-t"><b>Throttle curves</b><span class="ss-hint" role="status">${esc(curvesText())}</span></div><div class="ss-ctl"><button type="button" class="btn sm" id="arc-curves-write"${can ? '' : ' disabled'}>${busy ? 'Writing…' : 'Write them again'}</button></div></div></div>`;
  }
  async function savePit(o: NonNullable<SF.Settings['arcOptions']>) {
    await save({ arcOptions: { ...(settings().arcOptions || {}), ...o } });
    if (link) link.laps.setOptions(lapOptions());
    redraw();
  }
  function bindCurves() {
    const sw = $('arc-curves-on') as HTMLInputElement | null,
      again = $('arc-curves-write');
    if (sw)
      sw.onchange = async () => {
        await save({ arcOptions: { ...(settings().arcOptions || {}), curves: sw.checked } });
        paintCurves();
        paintConnect();
      };
    if (again) again.onclick = () => void (link && link.writeCurves());
  }
  function paintCurves() {
    const el = $('arc-curves');
    if (!el) return;
    el.outerHTML = curvesHtml();
    bindCurves();
  }
  /** the Connect card: the setup guide's hardware step (guide) and the device page's Connection */
  function connectHtml(o: { guide?: boolean } = {}) {
    const on = connected(),
      lost = !!link && link.lost,
      busy = conn.state === 'looking' || (!!link && (link.phase === 'connecting' || link.reconnecting)),
      can = B.available();
    const status = on
      ? `<p class="cu-cstate ok" role="status"><i aria-hidden="true"></i>${connectedText()}</p>`
      : lost
        ? `<p class="cu-cstate looking" role="status"><i aria-hidden="true"></i>The link was lost: Grid reconnects by itself.</p>`
        : busy
          ? `<p class="cu-cstate looking" role="status"><i aria-hidden="true"></i>Looking for the powerbase over Bluetooth… (choose it when Bluetooth asks)</p>`
          : conn.state === 'none'
            ? conn.refusal === 'analogueMode' || conn.refusal === 'unsupportedModel'
              ? `<div class="cu-none" role="alert"><b>${esc(L.REFUSAL[conn.refusal])}</b></div>`
              : `<div class="cu-none" role="alert"><b>No ARC Pro powerbase found over Bluetooth.</b>${conn.error ? `<p class="muted">${esc(conn.error)}</p>` : ''}<ul>${CHECK.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`
            : can
              ? ''
              : '<p class="cu-cstate" role="status">Bluetooth can only be used in the desktop app, with Bluetooth 4.0 (LE) on this computer.</p>';
    const acts = on
      ? o.guide
        ? ''
        : '<button type="button" class="btn" data-arc-c="disconnect">Disconnect</button>'
      : lost
        ? '<button type="button" class="btn primary" data-arc-c="reconnect">Reconnect</button><button type="button" class="btn" data-arc-c="disconnect">Disconnect</button>'
        : `<button type="button" class="btn primary" data-arc-c="connect"${busy || !can ? ' disabled' : ''}>${busy ? 'Looking…' : conn.state === 'none' ? 'Try again' : 'Connect'}</button><button type="button" class="btn" data-arc-c="virtual"${busy ? ' disabled' : ''}>No track at hand: a virtual one</button>`;
    return `<div class="cu-connect ox-connect arc-connect${o.guide ? ' guide' : ''}" data-arc-connect="${o.guide ? 'guide' : 'page'}" data-ss-raw="1">${o.guide ? '<h3>Connect your ARC Pro powerbase</h3>' : ''}${
      on || lost ? '' : `<div class="wz-how ox-before">${STEPS.map((t, i) => `<div><b>${i + 1}</b>${esc(t)}</div>`).join('')}</div>`
    }${status}${curvesNote()}${on ? onChipsHtml(!!o.guide) : ''}<div class="row cu-cacts">${acts}</div>${
      on || busy || lost || conn.state === 'none'
        ? ''
        : '<p class="muted cu-chint">Grid looks for a powerbase named Scalextric ARC. If there is more than one, you choose.</p>'
    }</div>`;
  }
  let connectDone: ((ok: boolean) => void) | null = null;
  function paintConnect() {
    if (typeof ConnectCard === 'undefined') return;
    ConnectCard.repaint(
      '[data-arc-connect]',
      el => connectHtml({ guide: el.dataset.arcConnect === 'guide' }),
      el => bindConnect(el)
    );
  }
  /** the clicks of a Connect card; done(ok) after Connect or a virtual one (the guide goes on when it is connected) */
  function bindConnect(el: HTMLElement | null, done?: (ok: boolean) => void) {
    if (done) connectDone = done;
    if (!el) return;
    el.onclick = async ev => {
      const b = (ev.target as Element).closest ? ((ev.target as Element).closest('button[data-arc-c]') as HTMLButtonElement | null) : null;
      if (!b || b.disabled) return;
      const what = b.dataset.arcC;
      let ok = false;
      if (what === 'connect') ok = await findConnect();
      else if (what === 'virtual') ok = await useVirtual();
      else if (what === 'reconnect') ok = !!link && (await link.reconnect());
      else if (what === 'disconnect') {
        await close();
        return;
      } else return;
      paintConnect();
      if (connectDone) connectDone(ok);
    };
  }

  // ---- the page ----
  const $ = (id: string) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
  const fmt = (ms: number | null | undefined) => (ms === null || ms === undefined ? '–' : (ms / 1000).toFixed(2));
  function carsRows() {
    const list = link && link.connected ? link.controllers() : [],
      t = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return Array.from({ length: P.CAR_COUNT }, (_, k) => {
      const n = k + 1,
        c = list.find(x => x.address === n),
        drives = typeof Pairing !== 'undefined' ? Pairing.pairedText(settings(), ID, n) : '',
        ctl =
          c && c.online
            ? `on${c.firmware ? ' · firmware ' + esc(c.firmware) : ''}`
            : c && c.lastSeenAt !== null
              ? `off · ${((t - c.lastSeenAt) / 1000).toFixed(0)} s ago`
              : 'off';
      return `<tr data-arc-car="${n}"><td>${n}</td><td>${ctl}</td><td>${esc(drives || 'Car ' + n)}</td><td>${c ? c.laps || 0 : 0}</td><td>${fmt(c ? c.lastLapMs : null)}</td><td>${c && c.inPit ? 'in the pits' : ''}</td></tr>`;
    }).join('');
  }
  function statsText() {
    if (!link) return '';
    const c = link.link.counts;
    if (!link.connected) return link.lines.length ? (link.lost ? 'The link was lost: Grid reconnects by itself.' : 'Not connected.') : '';
    return `${link.firmwareText()}. Writes ${c.writes}, throttle ${c.throttle}, slot ${c.slot}, track ${c.track}, bad ${c.bad}, retries ${c.retries}, reconnects ${c.reconnects}, unchanged throttle packets left out of the log ${c.quiet}.`;
  }
  let painting: ReturnType<typeof setTimeout> | null = null;
  function paint() {
    const t = $('arc-cars');
    if (t) t.innerHTML = carsRows();
    const s = $('arc-stats');
    if (s) s.textContent = statsText();
    const m = $('arc-msg');
    if (m) m.textContent = message;
    const l = $('arc-log');
    if (l && link) {
      const text = link.lines.slice(-SHOWN).join('\n');
      if (l.textContent !== text) {
        l.textContent = text;
        l.scrollTop = l.scrollHeight;
      }
    }
  }
  function paintSoon() {
    if (painting !== null || typeof document === 'undefined') return;
    painting = setTimeout(() => {
      painting = null;
      paint();
    }, 250);
  }
  function redraw() {
    if (box && box.isConnected && box.querySelector('#arc-page')) renderPage(box);
  }
  // the race the powerbase is bound to now: no car ID is written while it counts down, runs, is paused or in review
  let raceCtx: SF.DeviceRaceContext | null = null;
  function idBlocked() {
    if (!connected()) return 'Connect the powerbase first.';
    if (link && link.phase === 'fault') return 'The powerbase cut the power. Clear the track fault first (Connection).';
    let phase = '';
    try {
      phase = raceCtx ? raceCtx.phase() : '';
    } catch {
      phase = '';
    }
    if (['countdown', 'running', 'paused', 'review'].includes(phase) || (link && link.phase !== 'idle'))
      return 'A race is on: car IDs are never written during a race.';
    return '';
  }
  let idMsg = '';
  async function writeCarId(id: number) {
    const why = idBlocked();
    if (why || !link) {
      idMsg = why;
      return false;
    }
    idMsg = `Writing car ID ${id}…`;
    paint();
    try {
      await link.programCarId(id);
      idMsg = `Car ID ${id} written. The car shows as car ID ${id} the next time it crosses the line.`;
      return true;
    } catch (x) {
      idMsg = 'Not written: ' + String((x as Error)?.message || x);
      return false;
    } finally {
      redraw();
    }
  }
  // ---- Car calibration (docs/previews/arc-calibration.html): a car's slowest and highest speed, kept with the car (GarageLooks arc) ----
  // One car drives with its own trigger at the speed of the slider that was moved last; every other car stands. It ends with Stop the car, a race,
  // a lost link, and when the page is left.
  type Cal = { n: number; carId: string; min: number; max: number; at: 'min' | 'max'; dirty: boolean; msg: string };
  const CAL_MIN = 25; // (a first slowest speed for a car that has none)
  let cal: Cal | null = null,
    calCars: SF.Slotcar[] | null = null,
    calReading = false,
    calWatch: ReturnType<typeof setInterval> | null = null;
  const calTitle = (c: SF.Slotcar) => (typeof titleOf === 'function' ? titleOf('slotcars', c) : c.name) || 'Car';
  /** the car chosen on Home for a car ID */
  const homeCar = (n: number) => settings().arcCars?.[String(n)]?.carId || '';
  const calCar = (id: string) => (calCars || []).find(c => c.id === id) || null;
  const calRange = (id: string) => P.speedRange(typeof GarageLooks !== 'undefined' && id ? GarageLooks.of(id).arc : null);
  function calRead() {
    if (calReading || typeof api === 'undefined') return;
    calReading = true;
    void api
      .list('slotcars')
      .then(l => {
        calCars = (l as SF.Slotcar[]).filter(c => !c.paddock?.archived);
      })
      .catch(() => {
        calCars = calCars || [];
      })
      .then(() => {
        calReading = false;
        paintCal();
      });
  }
  const calBlocked = () => idBlocked().replace('car IDs are never written during a race', 'calibrate when it is over');
  function calStop() {
    if (calWatch !== null) clearInterval(calWatch);
    calWatch = null;
    if (link) link.calibrate(0, null);
  }
  /** the car drives at the slider's speed (its driver keeps the trigger) */
  function calDrive() {
    if (!cal || !cal.carId || !link) return;
    try {
      link.calibrate(cal.n, cal[cal.at]);
    } catch (x) {
      cal.msg = String((x as Error)?.message || x);
      return;
    }
    // (the page is left, closed or covered by another one: the car stands)
    if (calWatch === null)
      calWatch = setInterval(() => {
        const el = $('arc-cal');
        if (!el || !el.getClientRects().length || !link || !link.calibrating) {
          calStop();
          paintCal();
        }
      }, 500);
  }
  function calTake(n: number, carId: string) {
    const r = calRange(carId);
    cal = { n, carId, min: r && r.min > 0 ? r.min : CAL_MIN, max: r ? r.max : 100, at: 'min', dirty: false, msg: '' };
    calStop();
    calDrive();
    paintCal();
  }
  async function calSave(clear: boolean) {
    const c = cal;
    if (!c || !c.carId) return;
    try {
      await GarageLooks.set(c.carId, { arc: clear ? {} : { min: c.min, max: c.max } });
      c.dirty = false;
      c.msg = clear ? 'Cleared: this car is not calibrated.' : 'Saved with this car.';
      if (clear) {
        c.min = CAL_MIN;
        c.max = 100;
        calDrive();
      }
    } catch (x) {
      c.msg = 'Not saved: ' + String((x as Error)?.message || x);
    }
    paintCal();
  }
  // ---- Drive without a race (docs/previews/kers-and-more.html 5): the track has power, every car drives at its own speeds and with the curve of the
  // driver chosen on Home. Nothing is timed or saved. A race screen, a calibration, a lost link and Stop all cars end it
  let driveMsg = '',
    driveBusy = false;
  const driveBlocked = () =>
    driveBusy ? '' : idBlocked().replace('car IDs are never written during a race', 'the cars drive in the race');
  async function driveGo() {
    if (!link || driveBusy) return;
    driveMsg = '';
    if (link.driving) {
      link.drive(null);
      return paintDrive();
    }
    driveBusy = true;
    paintDrive();
    try {
      calStop();
      const drivers = typeof api !== 'undefined' ? ((await api.list('drivers')) as SF.Driver[]) : [],
        at = (n: number) => settings().arcCars?.[String(n)],
        ids = [1, 2, 3, 4, 5, 6];
      await link.wantCurves(ids.map(n => drivers.find(d => d.id === at(n)?.driverId)?.arcCurve));
      if (!link.driving && !idBlocked()) link.drive(ids.map(n => calRange(homeCar(n))));
    } catch (x) {
      driveMsg = String((x as Error)?.message || x);
    }
    driveBusy = false;
    paintDrive();
  }
  function driveHtml() {
    const on = !!link && link.driving,
      why = driveBlocked();
    return `<div class="ss-sheet arc-drive" data-arc-drive data-ss-raw="1"><div class="ss-row"><div class="ss-t"><b>Drive without a race</b><span class="ss-hint" role="status">${esc(
      driveMsg ||
        why ||
        (on
          ? 'The cars can drive. No laps are saved. A race stops this.'
          : 'The track has no power until a race starts. This switches it on for some free driving.')
    )}</span></div><div class="ss-ctl"><button type="button" class="btn ${on ? 'danger' : 'ghost'}" data-arc-drive-go${why || driveBusy ? ' disabled' : ''}>${on ? 'Stop the cars' : driveBusy ? 'Starting…' : 'Let the cars drive'}</button></div></div></div>`;
  }
  // (on the device page and on Home, which draws itself again often: one listener for both)
  if (typeof document !== 'undefined' && document.addEventListener)
    document.addEventListener('click', ev => {
      const b = (ev.target as Element | null)?.closest?.('[data-arc-drive-go]') as HTMLButtonElement | null;
      if (b && !b.disabled) void driveGo();
    });
  function paintDrive() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll<HTMLElement>('[data-arc-drive]').forEach(el => {
      const html = driveHtml();
      if (el.outerHTML === html) return;
      const had = el.contains(document.activeElement),
        box = document.createElement('div');
      box.innerHTML = html;
      const next = box.firstElementChild as HTMLElement;
      el.replaceWith(next);
      if (had) next.querySelector<HTMLElement>('button')?.focus();
    });
  }

  // ---- the rumble of the controllers (arcrumble.ts) ----
  const rumbleNow = () => RU.options(settings().arcOptions?.rumble);
  function rumbleHtml() {
    const r = rumbleNow(),
      dis = r.on ? '' : ' disabled';
    return `<div class="ss-sheet arc-rumble" id="arc-rumble" data-ss-raw="1"><div class="ss-row ss-switchrow"><div class="ss-t"><b>Controller rumble</b><span class="ss-hint">The driver feels what happens, without looking at a screen.</span></div><div class="ss-ctl"><input type="checkbox" class="ss-switch" id="arc-rumble-on" aria-label="Controller rumble"${r.on ? ' checked' : ''}></div></div>
      <div class="ss-row"><div class="ss-t"><b>Strength</b><span class="ss-hint" id="arc-rumble-pct">${r.strength} %</span></div><div class="ss-ctl"><input type="range" id="arc-rumble-strength" min="20" max="100" step="5" value="${r.strength}" aria-label="Strength"${dis}></div></div>
      <div class="arc-rumble-list">${RU.SIGNALS.map(
        s =>
          `<div><label><input type="checkbox" data-arc-rumble="${s.key}"${r.off.includes(s.key) ? '' : ' checked'}${dis}><span>${esc(s.name)}<small>${esc(s.feel)}${s.own ? '. Not in the Scalextric app' : ''}</small></span></label><button type="button" class="btn sm" data-arc-feel="${s.key}" aria-label="Feel it: ${esc(s.name)}"${dis}>Feel it</button></div>`
      ).join('')}</div></div>`;
  }
  let tryPlayer: { on: Link; p: ReturnType<typeof ArcRumbleLib.createPlayer> } | null = null;
  /** a signal on every controller that is switched on */
  function feel(key: string) {
    const l = link;
    if (!l || !l.connected || !l.throttle) return;
    if (tryPlayer?.on !== l)
      tryPlayer = { on: l, p: RU.createPlayer({ clock: l.clock, set: (n, v) => l.setRumble(n, v), options: rumbleNow }) };
    l.throttle.controllerVersions.forEach((v, k) => {
      if (v !== null) tryPlayer!.p.play(k + 1, key, true);
    });
  }
  function bindRumble() {
    const el: HTMLElement | null = $('arc-rumble');
    if (!el) return;
    const put = async (o: SF.ArcRumbleOptions) => {
      await save({ arcOptions: { ...(settings().arcOptions || {}), rumble: { ...rumbleNow(), ...o } } });
    };
    const again = () => {
      const now = $('arc-rumble');
      if (!now) return;
      now.outerHTML = rumbleHtml();
      bindRumble();
    };
    const on = $('arc-rumble-on') as HTMLInputElement | null,
      st = $('arc-rumble-strength') as HTMLInputElement | null;
    if (on)
      on.onchange = async () => {
        await put({ on: on.checked });
        again();
        $('arc-rumble-on')?.focus();
      };
    if (st) {
      st.oninput = () => {
        const p = $('arc-rumble-pct');
        if (p) p.textContent = st.value + ' %';
      };
      st.onchange = () => void put({ strength: Number(st.value) }).then(() => feel('kers'));
    }
    el.querySelectorAll<HTMLInputElement>('[data-arc-rumble]').forEach(c => {
      c.onchange = () =>
        void put({
          off: [...el.querySelectorAll<HTMLInputElement>('[data-arc-rumble]')].filter(x => !x.checked).map(x => x.dataset.arcRumble!)
        });
    });
    el.querySelectorAll<HTMLElement>('[data-arc-feel]').forEach(b => (b.onclick = () => feel(b.dataset.arcFeel!)));
  }
  const calText = (c: Cal) =>
    c.msg ||
    (link && link.calibrating === c.n
      ? c.dirty
        ? 'The car follows the slider straight away. Not saved yet.'
        : `The car has ${c[c.at]}% now, with its trigger fully pressed.`
      : 'The car stands still. Move a slider to drive it.');
  function calHtml() {
    const why = calBlocked(),
      on = link && link.connected ? link.controllers() : [];
    const list = Array.from({ length: P.CAR_COUNT }, (_, k) => {
      const n = k + 1,
        online = on.some(x => x.address === n && x.online),
        car = calCar(cal && cal.n === n ? cal.carId : homeCar(n)),
        r = calRange(car ? car.id : ''),
        who = typeof Pairing !== 'undefined' ? Pairing.pairedText(settings(), ID, n) : '';
      return `<button type="button" class="arc-cal-it" data-arc-cal="${n}" aria-pressed="${!!cal && cal.n === n}"${online && !why ? '' : ' disabled'}><i aria-hidden="true">${n}</i><span><b>${esc(online ? (car ? calTitle(car) : 'No car chosen') : 'Controller off')}</b>${online ? `<small>${esc([who, r ? `${r.min}% to ${r.max}%` : 'not calibrated'].filter(Boolean).join(' · '))}</small>` : ''}</span></button>`;
    }).join('');
    const c = why ? null : cal,
      cars = calCars || [];
    const slider = (k: 'min' | 'max', lo: number, hi: number, label: string, hint: string) =>
      `<div class="arc-cal-f"><label for="arc-cal-${k}">${label}<output id="arc-cal-${k}-o">${c![k]}%</output></label><input type="range" id="arc-cal-${k}" min="${lo}" max="${hi}" value="${c![k]}"><span>${hint}</span></div>`;
    const body = why
      ? `<p class="muted" role="status">${esc(why)}</p>`
      : !c
        ? '<h4>Choose a car</h4><p class="muted">Put only that car on the track. It moves as soon as its driver pulls the trigger.</p>'
        : `<div class="row"><label>Car on the track <select id="arc-cal-car"><option value="">Choose the car…</option>${cars.map(x => `<option value="${esc(x.id)}"${x.id === c.carId ? ' selected' : ''}>${esc(calTitle(x))}</option>`).join('')}</select></label></div>${
            !c.carId
              ? `<p class="muted">The speeds are saved with a car of your database.${calCars && !cars.length ? ' There is none yet: add it under Database, Slot cars.' : ''}</p>`
              : `<p class="muted">Put only this car on the track. Its driver uses controller ${c.n} and keeps the trigger fully pressed; letting go stops it.</p>
      ${slider('min', 2, 60, '1. Slowest speed', 'Start low. Move it up until the car gets through every corner and lane changer without stopping.')}
      ${slider('max', 30, 100, '2. Highest speed', 'Leave it at 100% unless the car is too fast, for example for children.')}
      <div class="arc-cal-foot"><p role="status" id="arc-cal-msg">${esc(calText(c))}</p><button type="button" class="btn ghost" id="arc-cal-stop"${link && link.calibrating ? '' : ' disabled'}>Stop the car</button><button type="button" class="btn ghost" id="arc-cal-clear"${calRange(c.carId) ? '' : ' disabled'}>Clear</button><button type="button" class="btn primary" id="arc-cal-save">Save for this car</button></div>`
          }`;
    return `<div class="arc-cal" id="arc-cal" data-ss-raw="1"><div class="arc-cal-list" role="group" aria-label="Car ID">${list}</div><div class="arc-cal-body">${body}</div></div>`;
  }
  function paintCal() {
    const el = $('arc-cal');
    if (!el) return;
    const had = document.activeElement && el.contains(document.activeElement) ? document.activeElement : null,
      n = (had as HTMLElement | null)?.dataset.arcCal,
      id = had?.id;
    el.outerHTML = calHtml();
    bindCal();
    if (had) (n ? document.querySelector<HTMLElement>(`[data-arc-cal="${n}"]`) : id ? $(id) : null)?.focus();
  }
  function bindCal() {
    const el: HTMLElement | null = $('arc-cal');
    if (!el) return;
    el.querySelectorAll<HTMLElement>('[data-arc-cal]').forEach(b => {
      b.onclick = () => calTake(Number(b.dataset.arcCal), homeCar(Number(b.dataset.arcCal)));
    });
    const pick = $('arc-cal-car') as HTMLSelectElement | null;
    if (pick) pick.onchange = () => cal && calTake(cal.n, pick.value);
    for (const k of ['min', 'max'] as const) {
      const s = $('arc-cal-' + k) as HTMLInputElement | null;
      if (!s) continue;
      s.oninput = () => {
        if (!cal) return;
        cal[k] = Number(s.value);
        // (the slowest stays under the highest)
        if (cal.min > cal.max - 5) {
          if (k === 'min') cal.max = Math.min(100, cal.min + 5);
          else cal.min = cal.max - 5;
        }
        Object.assign(cal, { at: k, dirty: true, msg: '' });
        calDrive();
        for (const q of ['min', 'max'] as const) {
          ($('arc-cal-' + q) as HTMLInputElement).value = String(cal[q]);
          $(`arc-cal-${q}-o`)!.textContent = cal[q] + '%';
        }
        $('arc-cal-msg')!.textContent = calText(cal);
        ($('arc-cal-stop') as HTMLButtonElement).disabled = !link || !link.calibrating;
      };
    }
    const b = (id: string, f: () => unknown) => {
      const e = $(id);
      if (e) e.onclick = () => void f();
    };
    b('arc-cal-stop', () => {
      calStop();
      if (cal) cal.msg = '';
      paintCal();
    });
    b('arc-cal-clear', () => calSave(true));
    b('arc-cal-save', () => calSave(false));
  }

  function renderPage(el: HTMLElement) {
    // (the page is opened again, not only redrawn: the cars may have changed)
    if (!$('arc-cal')) {
      cal = null;
      calRead();
    }
    if (cal && idBlocked()) cal = null;
    box = el;
    const on = connected(),
      opt = options(),
      lost = !!link && link.lost,
      th = link ? link.throttle : null;
    const connection = `<div id="arc-page">${connectHtml()}</div>${link && on && link.phase === 'fault' ? `<div class="dvnote warn" role="alert"><span class="dvt">ARC</span><b>Track fault</b><p>The powerbase cut the power: a short circuit or a crash? Clear the track first. <button type="button" class="btn" id="arc-clear-fault">Clear</button></p></div>` : ''}<p id="arc-msg" class="muted" role="status">${esc(message)}</p>${curvesHtml()}
      <p class="muted">ARC Pro talks Bluetooth only. One app at a time can be connected: close the Scalextric app on phones and tablets first. Grid notices a silent link after 1.5 s and counts it as lost after 3 s; it then reconnects by itself, stops every car first and keeps the race paused until you resume.</p>
      <div class="dvnote warn"><span class="dvt">ARC</span><b>A lost link does not stop the cars</b><p>The powerbase keeps the cars going when the link drops. Grid shows a red banner and pauses the race: switch the power off at the powerbase.</p></div>`;
    const cars = `${driveHtml()}<table class="tm-table"><thead><tr><th>Car ID</th><th>Controller</th><th>Drives</th><th>Laps</th><th>Last lap (s)</th><th>Pit</th></tr></thead><tbody id="arc-cars">${carsRows()}</tbody></table>
      <p class="muted">Car ID 1 drives Car 1, car ID 2 Car 2 and so on; Home shows a card for each car whose controller is switched on, where you name the driver and the car. A car that joins during a race gets a row. Lap times come from the powerbase's clock, to 0.01 s.</p>`;
    const pitOpt = (v: SF.ArcPitMode, b: string, small: string) =>
      `<label class="cu-howopt${opt.pit === v ? ' on' : ''}"><input type="radio" name="arc-pit" value="${v}" data-arc-pit${opt.pit === v ? ' checked' : ''}><span><b>${esc(b)}</b><small>${esc(small)}</small></span></label>`;
    const pit = `<div class="cu-how arc-pit" role="radiogroup" aria-label="Pit stops">${pitOpt('brake', 'With the brake button', 'As in the Scalextric app: stop, and hold the brake. After a moment the pit stop starts, anywhere on the track. It ends when the driver lets go of the brake and pulls the trigger.')}${pitOpt('none', 'No pit stops', 'No car can stop: nothing is refuelled, changed or repaired, and a stop-and-go adds its seconds.')}</div>${
      opt.pit === 'none'
        ? ''
        : `
      <div class="ss-sheet arc-curves" data-ss-raw="1"><div class="ss-row"><div class="ss-t"><b>Hold the brake for</b><span class="ss-hint">Then the pit stop starts. 2 seconds in the Scalextric app.</span></div><div class="ss-ctl"><select id="arc-pit-brake" aria-label="Hold the brake for">${[1, 2, 3, 4, 5].map(n => `<option value="${n}"${n === opt.pitBrakeS ? ' selected' : ''}>${n} second${n === 1 ? '' : 's'}</option>`).join('')}</select></div></div>
      <div class="ss-row ss-switchrow"><div class="ss-t"><b>My pit lane runs beside the powerbase</b><span class="ss-hint">Every pit stop counts the lap the powerbase cannot see. So stop in the pit lane only: a stop on the track counts one too.</span></div><div class="ss-ctl"><input type="checkbox" class="ss-switch" id="arc-pit-beside" aria-label="My pit lane runs beside the powerbase"${opt.pitBeside ? ' checked' : ''}><span class="ss-swl">${opt.pitBeside ? 'On' : 'Off'}</span></div></div></div>`
    }
      <div class="dvnote"><span class="dvt">ARC</span><b>Pit stops and penalties</b><p>Best is a powerbase before or after the pit lane: then it counts every lap. Is it beside the pit lane, switch that on above. Without the switch, and when a car drives through without stopping, Race Control asks about a lap that was about twice as long. Fuel, tyres and stop-go penalties work as on oXigen and Carrera. A stop-go holds the car where it is (power 0) while the clock runs.</p></div>`;
    const blocked = idBlocked();
    const carId = `<p class="muted">Put only one car on the track: every digital car on it takes the ID. Never during a race.</p>
      <div class="row"><label>Car ID <select id="arc-id">${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}">${n}</option>`).join('')}</select></label><button type="button" class="btn primary" id="arc-id-write"${blocked ? ' disabled' : ''}>Write the car ID</button></div>
      <p class="muted" role="status" id="arc-id-msg">${esc(idMsg || blocked)}</p>`;
    const monitor = `<div class="row"><button class="btn" id="arc-copy">Copy log</button><button class="btn primary" id="arc-save">Save log</button><button class="btn" id="arc-clear">Clear</button></div>
      <p id="arc-stats" class="muted" role="status">${esc(statsText())}</p>
      <pre id="arc-log" class="hwlog tm-log" tabindex="0" aria-label="What was sent to and read from the powerbase"></pre>
      <p class="muted">-&gt; is written to the powerbase, &lt;- read from it ([throttle], [slot], [track]). A throttle packet that only moved its clock is written once every 3 s. The page shows the last ${SHOWN} lines.</p>`;
    el.innerHTML = HardwarePage.html({
      key: 'arc',
      title: NAME,
      icon: '⏱',
      eyebrow: 'Timing interface',
      pills: [
        'Scalextric Pro (ARC Pro) · C8435',
        'Bluetooth LE · 6 cars',
        th ? `Bluetooth ${P.versionText(th.baseVersion)} · base ${P.versionText(th.picVersion)}` : 'Firmware not read yet'
      ],
      connected: on,
      status: on ? (link && link.virtual ? 'Virtual ARC Pro' : 'Connected') : lost ? 'Link lost · reconnecting' : 'Not connected',
      railTitle: 'Connect and race',
      description:
        '<strong>The ARC Pro powerbase counts the laps of up to six cars</strong> (car ID 1–6) with its own clock. Grid reads it over Bluetooth, runs the start lights, and sets each car’s power: speed limits, the yellow flag, stop-go penalties held at the pits.',
      helpTitle: 'The power is Grid’s',
      help: 'The track has power only while a race runs. Red, pause, the end of the race and Stop all cars switch it off. If the link drops, switch it off at the powerbase.',
      sections: [
        {
          id: 'connection',
          title: 'Connection',
          icon: '⌁',
          note: on ? (link ? link.firmwareText() : '') : 'Switch it on, then Connect',
          ready: on,
          open: true,
          body: connection
        },
        { id: 'cars', title: 'Cars', icon: '◉', note: 'Car ID 1-6, live: the controllers switched on', ready: on, open: on, body: cars },
        {
          id: 'pit',
          title: 'Pit lane',
          icon: '⚑',
          note: opt.pit === 'none' ? 'No pit stops' : 'With the brake button',
          body: pit
        },
        {
          id: 'rumble',
          title: 'Rumble',
          icon: '≈',
          note: rumbleNow().on ? 'What the driver feels in the controller' : 'Off',
          optional: true,
          body: rumbleHtml()
        },
        {
          id: 'calibration',
          title: 'Car calibration',
          icon: '◐',
          note: 'A slowest and a highest speed for each car',
          optional: true,
          body: calHtml()
        },
        {
          id: 'carid',
          title: 'Car ID',
          icon: '⚙',
          note: 'Program the car on the track · never during a race',
          optional: true,
          body: carId
        },
        { id: 'monitor', title: 'Monitor', icon: '≋', note: 'The capture log', optional: true, body: monitor }
      ],
      footer: '<p class="muted">The pit lane is saved by itself. Save log exports the capture to a text file.</p>'
    });
    HardwarePage.bind(el, 'arc');
    paint();
    bindConnect(el.querySelector<HTMLElement>('[data-arc-connect]'));
    bindCurves();
    bindCal();
    bindRumble();
    el.querySelectorAll<HTMLInputElement>('[data-arc-pit]').forEach(r => {
      r.onchange = async () => {
        await savePit({ pit: r.value === 'none' ? 'none' : 'brake' });
      };
    });
    const beside = $('arc-pit-beside') as HTMLInputElement | null,
      brake = $('arc-pit-brake') as HTMLSelectElement | null;
    if (beside) beside.onchange = () => void savePit({ pitBeside: beside.checked });
    if (brake) brake.onchange = () => void savePit({ pitBrakeS: Number(brake.value) });
    const b = (id: string, f: () => unknown) => {
      const e = $(id);
      if (e) e.onclick = () => void f();
    };
    b('arc-clear-fault', async () => {
      if (!link) return;
      await link.clearFault().catch(() => {});
      // (no race on: the track stands ready again; a race goes on by its own sync)
      let on = '';
      try {
        on = raceCtx ? raceCtx.phase() : '';
      } catch {
        /* the race is gone */
      }
      if (!['countdown', 'running', 'paused'].includes(on)) await link.finish().catch(() => {});
      redraw();
    });
    b('arc-id-write', () => writeCarId(Number(($('arc-id') as HTMLSelectElement).value) || 1));
    const text = () =>
      Hardware.capture(
        {
          version: Hardware.appVersion(typeof navigator !== 'undefined' ? navigator.userAgent : ''),
          when: new Date(),
          device: NAME + (link && link.throttle ? ' ' + link.firmwareText() : ''),
          omitted: link ? link.link.omitted : 0
        },
        link ? link.lines : []
      );
    b('arc-copy', async () => {
      try {
        await navigator.clipboard.writeText(text());
        message = 'Copied.';
      } catch (x) {
        message = 'Could not copy: ' + (x as Error).message;
      }
      paint();
    });
    b('arc-save', () => {
      const a = document.createElement('a'),
        url = URL.createObjectURL(new Blob([text()], { type: 'text/plain' }));
      a.href = url;
      a.download = Hardware.captureFileName(NAME);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    b('arc-clear', () => {
      if (!link) return;
      link.link.omitted += link.lines.length;
      link.lines.length = 0;
      link.note('-- log cleared; the counters still describe this connection --');
      paint();
    });
  }

  // ---- the device ----
  const icon = (s: number) =>
    `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="9" rx="2"/><path d="M7 12h4M9 10v4"/><circle cx="16" cy="12.5" r="1.6"/><path d="M8 8l2-3h4l2 3"/></svg>`;
  const def: SF.DeviceDef = {
    id: ID,
    name: NAME,
    sub: 'Scalextric digital · Bluetooth · 6 cars (car ID 1-6)',
    short: 'ARC Pro powerbase',
    what: 'The Scalextric Pro (ARC Pro) powerbase, over Bluetooth: 6 digital cars by their car ID',
    icon,
    diag: ['monitor'],
    connected,
    connect,
    close,
    useVirtual,
    autoConnect: () => false, // (Bluetooth asks the person: never by itself)
    onStatus: (f: () => void) => {
      listeners.add(f);
      return () => {
        listeners.delete(f);
      };
    },
    renderPage,
    // (devicefacts.ts: the list) with the pit choice of its page
    facts: (setup?: Record<string, unknown> | null) => DF.LIST.arcpro({ setup, options: options() }),
    cars: () => P.CAR_COUNT,
    grid: () => P.CAR_COUNT, // (the six car IDs: whoever drives; the track's lanes only draw it)
    pairing: { min: 1, max: P.CAR_COUNT, drivers: P.CAR_COUNT, word: 'Car ID', press: false },
    controllers: () => (link && link.connected ? link.controllers() : []),
    onPress: (f: (n: number) => void) => {
      presses.add(f);
      return () => {
        presses.delete(f);
      };
    },
    info: () => ({ version: link && link.connected ? link.firmwareText() : '', virtual: !!link && link.virtual }),
    bind: (ctx: SF.DeviceRaceContext) => {
      raceCtx = ctx;
      const l = link || attach(B.createTransport());
      const b = R.bind(l, ctx, {
        pit: () => options().pit,
        beside: () => options().pitBeside,
        brakeS: () => options().pitBrakeS,
        rumble: () => settings().arcOptions?.rumble,
        name: NAME
      });
      const off = b.off;
      b.off = () => {
        if (raceCtx === ctx) raceCtx = null;
        off();
      };
      return b;
    }
  };
  if (typeof Devices !== 'undefined') Devices.register(def);
  const self = {
    def,
    ID,
    NAME,
    get link() {
      return link;
    },
    /** the virtual powerbase, while it is the one connected (QA, tests) */
    get sim() {
      return link && link.virtual ? sim : null;
    },
    get connectState() {
      return { ...conn };
    },
    connect,
    findConnect,
    useVirtual,
    close,
    closing,
    connectHtml,
    bindConnect,
    /** Home: Drive without a race */
    driveHtml,
    renderPage,
    writeCarId,
    idBlocked
  };
  root.ArcUi = self;
  if (typeof module !== 'undefined') module.exports = self;
  return self;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ArcUi: typeof ArcUiLib;
