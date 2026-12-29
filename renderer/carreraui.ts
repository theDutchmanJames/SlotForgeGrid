// SlotForge Grid, phase 3 (Carrera): the Carrera Digital 124/132 Control Unit as a timing device (devices.ts). It registers itself once and is
// then the timing choice 'carrera', its card and page in App Settings › Timing Hardware, a USB kind Home recognises, the status chip and the race's
// device (bind: carrerarace.ts). The link itself is carreralink.ts; this file holds the one link of the app, its port, reconnecting by itself
// after a lost link, and the page: Connection, Cars, Race (the fuel source) and Monitor (the capture log).
// Settings kept: cuDevice (the USB adapter, { vid, pid }) and cuOptions ({ fuelSource, tower, link }). Phase 7: program() writes a car's speed,
// brake and tank for the Garage (never while a race is bound and racing), the race shows its positions on the Position Tower (carrerarace.ts),
// and link is the PC-Unit cable or AppConnect over Bluetooth (carrerable.ts): a Bluetooth port goes through the same link; it is never
// connected by itself (Bluetooth asks the person).
// From the firmware study [FW] (firmware/hw8/docs/v339-logic.md, flatout; docs/previews/carrera-apps-comparison.html, option A of each):
// - (C19) keep the CU awake: it switches itself off after 19.5 min without a key or a controller, and polling does not count: an empty key
//   (T3) every 15 minutes when nothing moved (cuOptions.keepAwake, on by default)
// - (C23) a Control Unit section: what SlotForge reads back (the tower's display, the fuel switch, the lap counter socket) and the power-up menus
// - (C22) a sensor test: the lane timing mode (J 21) reports every pass of the CU's two lap sensors, never while a race is bound
// - (C24) the firmware: what it lacks against 3.39, and a CU stuck in its update mode (no updater: option A)
// - (C3, C17, C18) Program the field: from the drivers' levels (J words, one car after the other), with the CU's own keys (T5/T6/T7 + T2: all
//   six at once, hardware 8 and the tank of cars 5/6), and Code a car (CODE ×1 driver, ×2 ghost, ×3 pace car)
const CarreraUiLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const L: typeof CarreraLinkLib = typeof module !== 'undefined' ? require!('./carreralink.js') : root.CarreraLink;
  const R: typeof CarreraRaceLib = typeof module !== 'undefined' ? require!('./carrerarace.js') : root.CarreraRace;
  const B: typeof CarreraBleLib = typeof module !== 'undefined' ? require!('./carrerable.js') : root.CarreraBle;
  const P: typeof CarreraProtocolLib = typeof module !== 'undefined' ? require!('./carreraprotocol.js') : root.CarreraProtocol;
  const CC: typeof ConnectCardLib = typeof module !== 'undefined' ? require!('./connectcard.js') : root.ConnectCard; // (the Connect card's states, shared with oXigen)
  const H: typeof HardwareLib = typeof module !== 'undefined' ? require!('./hardware.js') : root.Hardware;
  const DF: typeof DeviceFactsLib = typeof module !== 'undefined' ? require!('./devicefacts.js') : root.DeviceFacts;
  const ID = 'carrera',
    NAME = 'Carrera Control Unit',
    SHOWN = 500;
  const link = L.createLink();
  const cu = {
    port: null as any, // any: a Web Serial port, or the virtual CU's stand-in
    good: null as unknown, // (the USB port where the Control Unit answered last)
    closes: 0, // (Disconnect while ports are tried: no further one)
    portName: '',
    virtual: false,
    busy: false,
    message: '',
    retry: null as ReturnType<typeof setInterval> | null,
    box: null as HTMLElement | null,
    // what the page shows per address 1-8: laps (finish-line crossings with a lap time), the last lap, when it last crossed a sensor
    cars: new Map<number, { laps: number; lastMs: number | null; seenAt: number | null; firstAt?: number }>(),
    sim: null as ReturnType<typeof CarreraSimLib.createSim> | null
  };
  const presses = new Set<(address: number) => void>(); // (pairing.ts: a car over the line says its address)
  const G = (): typeof GarageLib | null =>
    root.Garage || (typeof module !== 'undefined' ? (require!('./garage.js') as typeof GarageLib) : null);
  const settings = (): SF.Settings => (typeof state !== 'undefined' && state.settings) || {};
  // (race systems rework FF2) the Control Unit's own tank is the fuel by default
  const options = () => ({ fuelSource: 'cu' as 'cu' | 'slotforge', tower: true, ...(settings().cuOptions || {}) });
  let adapterSeen: boolean | null = null; // (the Control Unit's last word on its pit-lane adapter)
  /** what the track has: the person's answer on the Connection card; until then the pit lane as the Control Unit reports its adapter, and a
   * pace car wherever there is a pit lane for it */
  function trackHas() {
    const o = settings().cuOptions || {},
      st = link.connected ? link.status : null;
    if (st) adapterSeen = !!(st.mode & 4);
    const pitLane = o.pitLane ?? adapterSeen ?? true;
    return { pitLane, paceCar: pitLane && o.paceCar !== false };
  }
  const save = async (patch: Partial<SF.Settings>) => {
    try {
      const s = await api.setSettings(patch);
      if (s && typeof state !== 'undefined') state.settings = s;
    } catch {
      /* not remembered; the connection goes on */
    }
  };
  const chosen = () => typeof Hardware !== 'undefined' && Hardware.timingChosen(settings()) === ID;
  const say = (t: string) => {
    cu.message = t;
    const m = typeof document !== 'undefined' && document.getElementById('cu-msg');
    if (m) m.textContent = t;
  };

  // ---- connecting ----
  const refused = new WeakSet<object>(); // (USB ports where no Control Unit answered: tried last)
  const openPort = (port: unknown, name: string, virtual: boolean) => openFirst(port ? [port] : [], name, virtual);
  // the first of these ports where a Control Unit answers. name: what the first port is called
  async function openFirst(ports: any[], name: string, virtual: boolean) {
    // any: Web Serial ports
    if (!ports.length || link.connected || link.opening || cu.busy) return false;
    cu.busy = true;
    redraw();
    const closes = cu.closes,
      errors: string[] = [];
    try {
      for (const port of ports) {
        cu.port = port;
        cu.portName = port === ports[0] ? name : '';
        cu.virtual = virtual;
        cu.cars.clear();
        if (!virtual) cu.sim = null;
        const ok = await link.open(port, { name: cu.portName });
        if (ok) {
          say('');
          if (!virtual && !B.isBle(port)) {
            cu.good = port;
            refused.delete(port);
          }
          const i = !virtual && port.getInfo ? port.getInfo() : {};
          if (i.usbVendorId !== undefined) await save({ cuDevice: { vid: i.usbVendorId, pid: i.usbProductId } }); // (it connects by itself next time)
          return true;
        }
        refused.add(port);
        errors.push(link.error);
        if (closes !== cu.closes) return false;
      }
      link.error = H.noneOf(errors, 'the Control Unit');
      say(link.error);
      return false;
    } finally {
      cu.busy = false;
      redraw();
    }
  }
  // a port that was chosen or plugged in (Home, the port picker): the Control Unit is opened on it
  const usePort = async (port: unknown) => openFirst(await withAlike(port), '', false);
  // a virtual Control Unit with six imaginary cars, for this session only: never remembered, so a race night never runs on it by mistake
  async function useVirtual() {
    if (typeof CarreraSim === 'undefined') return false;
    if (link.connected) await close();
    const sim = CarreraSim.createSim({ mode: 4, checkLanes: 2 }); // (phase 7: two Check Lanes, so the sector times show too)
    cu.sim = sim;
    return openPort(sim.asPort(), 'Virtual Control Unit (6 imaginary cars, 2 Check Lanes)', true);
  }
  // the USB ports that are plugged in. Never asks anything
  async function plugged(): Promise<unknown[]> {
    const serial = typeof navigator !== 'undefined' && navigator.serial;
    try {
      return serial ? await serial.getPorts() : [];
    } catch {
      return [];
    }
  }
  // the plugged-in ports that can be the remembered adapter (hardware.ts portsFor: another cable can have the same USB numbers)
  async function remembered() {
    if (B.linkChoice(settings()) === 'ble') return [];
    return H.portsFor(await plugged(), settings().cuDevice, { good: cu.good, last: cu.virtual ? null : cu.port, refused });
  }
  // a port that was found, then the others with the same USB numbers
  async function withAlike(port: any) {
    // any: a Web Serial port
    if (!port || B.isBle(port) || port.virtual) return port ? [port] : [];
    const i = port.getInfo ? port.getInfo() : {};
    return [...new Set([port, ...H.portsFor(await plugged(), { vid: i.usbVendorId, pid: i.usbProductId }, { refused })])];
  }
  async function autoConnect() {
    if (link.connected || !chosen()) return false;
    return openFirst(await remembered(), '', false);
  }
  // Connect (the desk's button): the port chosen on the page, else the remembered one, else Grid finds it (findConnect)
  async function connect() {
    if (link.connected) return true;
    stopRetry();
    if (cu.port && (cu.virtual || B.isBle(cu.port))) return openPort(cu.port, cu.portName, cu.virtual);
    const ports = await remembered();
    if (ports.length) return openFirst(ports, ports[0] === cu.port ? cu.portName : '', false);
    if (cu.port) return openPort(cu.port, cu.portName, false); // (unplugged: the link says so)
    return findConnect();
  }
  async function close() {
    cu.closes++;
    stopRetry();
    await link.close();
    say('');
    redraw();
  }
  // ---- (docs/previews/carrera-connect-and-join.html 1A) Connect: one question, then Grid finds the Control Unit by itself ----
  // The question (asked once, kept as cuOptions.link): the USB cable (PC-Unit 30349) or Bluetooth (AppConnect 30369). Connect then finds it:
  // the cable asks Web Serial for the ports of the PC-Unit's chip, and the main process picks the only one by itself (serial-pick.ts); the
  // Control Unit proves itself by its version reply (carreralink.ts open). Bluetooth scans for Control_Unit (main.ts picks the only one). The
  // states: looking, connected (firmware and link), nothing found (a checklist, Try again, Choose it myself: the list of ports). The setup
  // guide's hardware step and the Connection section of the device page draw the same card (connectHtml), and it follows the link by itself
  const PC_UNIT_USB = { vendorId: 0x0403 }; // (the PC-Unit 30349 and the TTL-232R cable: FTDI, 0403:6001; any FTDI chip is asked)
  const conn = { state: 'idle' as 'idle' | 'looking' | 'none', via: 'cable' as SF.CarreraLinkChoice, error: '' };
  const errOf = (x: unknown) => String((x && (x as Error).message) || x || '');
  /** Connect: the cable's PC-Unit or AppConnect over Bluetooth, found by itself. true when the Control Unit answered */
  async function findConnect(
    o: { pick?: (usb: { vendorId: number }) => Promise<{ port: unknown; name: string } | null>; bluetooth?: SF.BleBluetooth } = {}
  ) {
    if (link.connected) return true;
    if (cu.busy || link.opening || conn.state === 'looking') return false;
    stopRetry();
    const via = B.linkChoice(settings());
    Object.assign(conn, { state: 'looking', via, error: '' });
    say('');
    paintConnect();
    let ok = false;
    try {
      if (via === 'ble') {
        const got = await B.request(o.bluetooth ? { bluetooth: o.bluetooth } : {});
        if (got) {
          cu.port = got.port;
          cu.portName = got.name;
          cu.virtual = false;
          ok = await openPort(got.port, got.name, false);
        }
      } else {
        // (the PC-Unit's chip only; the main process takes the one port by itself)
        const got = o.pick
          ? await o.pick(PC_UNIT_USB)
          : typeof PortPicker !== 'undefined'
            ? await PortPicker.request({ usb: PC_UNIT_USB })
            : null;
        if (got) ok = await openFirst(await withAlike(got.port), got.name, false);
      }
    } catch (x) {
      if ((x as Error).name !== 'NotFoundError') conn.error = errOf(x);
    }
    conn.state = ok ? 'idle' : 'none';
    if (!ok && !conn.error && link.error) conn.error = link.error;
    paintConnect();
    redraw();
    return ok;
  }
  /** Choose it myself: the list of every port, as before */
  async function chooseMyself() {
    if (link.connected || cu.busy || typeof PortPicker === 'undefined') return false;
    conn.state = 'idle';
    try {
      const got = await PortPicker.request();
      if (!got) {
        conn.state = 'none';
        conn.error = 'No port chosen.';
        paintConnect();
        return false;
      }
      cu.port = got.port;
      cu.portName = got.name;
      cu.virtual = false;
      const ok = await openPort(got.port, got.name, false);
      conn.state = ok ? 'idle' : 'none';
      conn.error = ok ? '' : link.error;
      paintConnect();
      return ok;
    } catch (x) {
      conn.state = 'none';
      conn.error = 'Could not use the port: ' + errOf(x);
      paintConnect();
      return false;
    }
  }
  const CHECK: Record<SF.CarreraLinkChoice, string[]> = {
    cable: [
      'Is the Control Unit switched on, with the PC-Unit in its PC socket?',
      "Is the PC-Unit's USB plug in this computer?",
      'Close PC Lap Counter, SmartRace and other timing programs: one program at a time can use the port.'
    ],
    ble: [
      'Is the Control Unit switched on, with AppConnect in its PC socket?',
      'Close the Carrera app on your phone: only one device can talk to it.',
      'Bluetooth is on for this computer.'
    ]
  };
  // (the Control Unit cannot say whether there is a pace car, and its adapter only hints at the pit lane: the person says it once)
  function trackHtml() {
    const h = trackHas(),
      box = (k: string, on: boolean, off: boolean, b: string, small: string) =>
        `<label class="cu-howopt${on ? ' on' : ''}"><input type="checkbox" data-cu-c="${k}"${on ? ' checked' : ''}${off ? ' disabled' : ''}><span><b>${b}</b><small>${small}</small></span></label>`;
    return `<p class="cu-q">What does your track have?</p><div class="cu-how">${box('pitLane', h.pitLane, false, 'A pit lane', 'Pit Lane 30356 with its adapter. Without it: no pit stops, and penalties add time')}${box('paceCar', h.paceCar, !h.pitLane, 'A pace car', 'Without it a yellow flag slows every car one speed level')}</div>`;
  }
  /** the Connect card (the setup guide's hardware step, the device page's Connection). guide: the guide draws it */
  function connectHtml(o: { guide?: boolean } = {}) {
    const via = B.linkChoice(settings()),
      on = link.connected,
      busy = cu.busy || link.opening || conn.state === 'looking',
      vi = link.versionInfo,
      viaWord = via === 'ble' ? 'AppConnect' : 'PC-Unit',
      can = via === 'ble' ? B.available() : CC.canSerial();
    const opt = (v: SF.CarreraLinkChoice, ico: string, b: string, small: string) =>
      `<label class="cu-howopt${via === v ? ' on' : ''}"><input type="radio" name="cu-how" value="${v}" data-cu-c="link"${via === v ? ' checked' : ''}${on || busy ? ' disabled' : ''}><span class="cu-howico" aria-hidden="true">${ico}</span><span><b>${b}</b><small>${small}</small></span></label>`;
    const status = CC.status({
      attr: 'cu-c',
      on,
      busy,
      connected: `Connected: ${cu.virtual ? 'the virtual Control Unit' : 'Control Unit'}${vi ? `, firmware ${(vi.firmware / 100).toFixed(2)}` : ''}${cu.virtual ? '' : ' · ' + viaWord}`,
      looking: via === 'ble' ? 'Looking for the Control Unit over Bluetooth… (up to 15 s)' : 'Looking for the PC-Unit on the USB ports…',
      none:
        conn.state === 'none'
          ? {
              title: `No Control Unit found ${via === 'ble' ? 'over Bluetooth' : 'on the USB ports'}.`,
              error: conn.error,
              checklist: CHECK[via]
            }
          : null,
      canTry: can,
      canChoose: CC.canSerial(),
      unavailable: can
        ? ''
        : via === 'ble'
          ? 'Bluetooth can only be used in the desktop app, with Bluetooth 4.0 (LE) on this computer.'
          : 'USB ports can only be used in the desktop app.'
    });
    const acts = on
      ? o.guide
        ? ''
        : '<button type="button" class="btn" data-cu-c="disconnect">Disconnect</button>'
      : conn.state === 'none' && !busy
        ? '<button type="button" class="btn" data-cu-c="virtual">No track at hand: a virtual one</button>'
        : `<button type="button" class="btn primary" data-cu-c="connect"${busy || !can ? ' disabled' : ''}>${busy ? 'Looking…' : 'Connect'}</button><button type="button" class="btn" data-cu-c="virtual"${busy ? ' disabled' : ''}>No track at hand: a virtual one</button>`;
    return `<div class="cu-connect${o.guide ? ' guide' : ''}" data-cu-connect="${o.guide ? 'guide' : 'page'}" data-ss-raw="1">${o.guide ? '<h3>Connect your Control Unit</h3>' : ''}<p class="cu-q">How is the Control Unit connected to this computer?</p>
      <div class="cu-how" role="radiogroup" aria-label="How the Control Unit is connected">${opt('cable', '🔌', 'USB cable', "PC-Unit 30349 in the Control Unit's PC socket")}${opt('ble', 'ᛒ', 'Bluetooth', 'AppConnect 30369 · close the Carrera app on your phone first')}</div>
      ${status}<div class="row cu-cacts">${acts}</div>${o.guide && !on ? '' : trackHtml()}${on || busy || conn.state === 'none' ? '' : `<p class="muted cu-chint">${via === 'ble' ? 'Grid scans for the Control Unit (Control_Unit) and connects to it.' : 'Grid looks for the PC-Unit on the USB ports and asks the Control Unit its version.'} It reconnects by itself next time.</p>`}</div>`;
  }
  // every Connect card on screen follows the state; a click on one: the question, Connect, Try again, Choose it myself, a virtual one
  let connectDone: ((ok: boolean) => void) | null = null;
  function paintConnect() {
    CC.repaint(
      '[data-cu-connect]',
      el => connectHtml({ guide: el.dataset.cuConnect === 'guide' }),
      el => bindConnect(el)
    );
  }
  /** the clicks of a Connect card; done(ok) after Connect or a virtual one (the guide goes on when it is connected) */
  function bindConnect(el: HTMLElement | null, done?: (ok: boolean) => void) {
    if (done) connectDone = done;
    if (!el) return;
    el.onchange = async ev => {
      const r = ev.target as HTMLInputElement;
      if (r && r.dataset && (r.dataset.cuC === 'pitLane' || r.dataset.cuC === 'paceCar')) {
        await save({ cuOptions: { ...(settings().cuOptions || {}), ...trackHas(), [r.dataset.cuC]: r.checked } });
        paintConnect();
        return;
      }
      if (r && r.dataset && r.dataset.cuC === 'link') {
        conn.state = 'idle';
        conn.error = '';
        await setLink(r.value === 'ble' ? 'ble' : 'cable');
        paintConnect();
      }
    };
    el.onclick = async ev => {
      const b = (ev.target as Element).closest ? ((ev.target as Element).closest('button[data-cu-c]') as HTMLButtonElement | null) : null;
      if (!b || b.disabled) return;
      const what = b.dataset.cuC;
      let ok = false;
      if (what === 'connect') ok = await findConnect();
      else if (what === 'myself') ok = await chooseMyself();
      else if (what === 'virtual') ok = await useVirtual();
      else if (what === 'disconnect') {
        await close();
        conn.state = 'idle';
        paintConnect();
        return;
      } else return;
      paintConnect();
      if (connectDone) connectDone(ok);
    };
  }
  // the connection choice of the page, remembered in the Carrera options; a port of the other kind is let go of when not connected
  async function setLink(choice: SF.CarreraLinkChoice) {
    await save(B.withLinkChoice(settings(), choice));
    if (!link.connected && !cu.virtual && cu.port && B.isBle(cu.port) !== (choice === 'ble')) {
      cu.port = null;
      cu.portName = '';
    }
    redraw();
  }
  // a lost link: the same port again every 2 seconds (or the remembered adapter, plugged in again), until it is back or the person disconnects
  function stopRetry() {
    if (cu.retry) clearInterval(cu.retry);
    cu.retry = null;
  }
  async function retryNow() {
    if (!cu.retry || link.connected || link.opening || cu.busy) return;
    const found = cu.virtual || B.isBle(cu.port) ? [] : await remembered(),
      // (the port where the Control Unit answered is still plugged in: it is that one. Otherwise it was plugged in again: any of them can be it)
      ports = found.includes(cu.good) ? [cu.good] : found.length ? found : cu.port ? [cu.port] : [];
    if (!cu.retry || !ports.length) return;
    if (await openFirst(ports, ports.length === 1 ? cu.portName : '', cu.virtual)) {
      stopRetry();
      link.note('-- reconnected by itself --');
      say('Connected again. Check the laps of the time without the link.');
    }
  }
  function startRetry() {
    if (cu.retry) return;
    cu.retry = setInterval(() => void retryNow(), 2000);
    say((link.error ? link.error + ' ' : '') + 'SlotForge reconnects by itself as soon as the Control Unit answers again.');
  }
  if (typeof navigator !== 'undefined' && navigator.serial && navigator.serial.addEventListener)
    navigator.serial.addEventListener('connect', () => void retryNow());

  // ---- what the link says ----
  const listeners = new Set<() => void>(); // (the status chips of Home and the race screen)
  const onStatus = (f: () => void) => {
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  };
  // (C19) the last sign of life of the track: a crossing, a light that changed, a key SlotForge pressed
  let lastActivity = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const AWAKE_MS = 15 * 60000;
  // (C22) the sensor test: passes per sensor (address 1 = sensor A, 2 = sensor B in the lane timing mode)
  const sensor = { on: false, passes: [0, 0], last: [null, null] as (number | null)[], gap: [null, null] as (number | null)[], msg: '' };
  // (C18) Code a car: the next finish-line crossing after the CODE presses names the address the car took
  let codeWait: ((address: number) => void) | null = null;
  link.on(e => {
    if (e.type === 'crossing' || e.type === 'start-light' || e.type === 'pit') lastActivity = nowMs();
    if (e.type === 'crossing' && sensor.on && e.sector === 1 && (e.address === 1 || e.address === 2)) {
      const k = e.address - 1;
      sensor.passes[k]!++;
      if (sensor.last[k] !== null) sensor.gap[k] = e.cuMs - sensor.last[k]!;
      sensor.last[k] = e.cuMs;
    }
    if (e.type === 'crossing' && e.sector === 1 && codeWait) {
      const f = codeWait;
      codeWait = null;
      f(e.address);
    }
    if (e.type === 'crossing') {
      const c = cu.cars.get(e.address) || { laps: 0, lastMs: null, seenAt: null };
      c.seenAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (c.firstAt === undefined) c.firstAt = c.seenAt; // (Home's "On the track": a car seen for the first time is New)
      if (e.sector === 1 && e.lapMs !== null) {
        c.laps++;
        c.lastMs = e.lapMs;
      }
      cu.cars.set(e.address, c);
      if (e.sector === 1)
        presses.forEach(f => {
          try {
            f(e.address);
          } catch {
            /* a listener never stops the link */
          }
        });
    }
    paintSoon();
  });
  let wasOn = false;
  // (C19) keep the CU awake: an empty key every 15 minutes when nothing moved (it reloads the CU's 19.5-minute power-off timer [FW §2.7])
  function keepAwake() {
    if (!link.connected || options().keepAwake === false) return;
    if (nowMs() - lastActivity < AWAKE_MS) return;
    lastActivity = nowMs();
    link.note('-- keep awake: an empty key (T3), so the Control Unit does not switch itself off --');
    void link.send({ cmd: 'press', key: 3 }, 'T3');
  }
  if (typeof setInterval !== 'undefined') {
    const t = setInterval(keepAwake, 60000) as unknown as { unref?: () => void };
    if (typeof t.unref === 'function') t.unref();
  }
  link.onStatus(() => {
    if (!link.connected && sensor.on) sensor.on = false; // (C22: the CU drops the mode at its next power cycle; SlotForge stops counting)
    if (link.lost && !cu.retry) startRetry();
    if (link.connected !== wasOn) {
      wasOn = link.connected;
      redraw();
      paintConnect(); // (the Connect card of the setup guide follows the link too)
    } else paintSoon();
    listeners.forEach(f => {
      try {
        f();
      } catch {
        /* a listener never stops the link */
      }
    });
  });

  // ---- the page ----
  const $ = (id: string) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
  const fmt = (ms: number | null) => (ms === null ? '–' : (ms / 1000).toFixed(3));
  const modeText = (m: number) =>
    [
      m & 1 ? 'fuel mode on' : 'fuel mode off',
      m & 2 ? 'real fuel' : '',
      m & 4 ? 'pit-lane adapter' : 'no pit-lane adapter',
      m & 8 ? 'lap counter' : ''
    ]
      .filter(Boolean)
      .join(' · ');
  const START = [
    'racing',
    'all red (START pressed: the cars are held)',
    '1 light',
    '2 lights',
    '3 lights',
    '4 lights',
    '5 lights',
    'lights out',
    'jump start',
    "jump start (the false starter's lamp blinks)",
    'short circuit: the rails are off',
    'short circuit: the cars are held'
  ];
  function carsRows() {
    const st = link.status,
      t = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return Array.from({ length: 8 }, (_, k) => {
      const a = k + 1,
        c = cu.cars.get(a),
        who = a === 7 ? 'ghost car' : a === 8 ? 'pace car' : 'car ' + a,
        drives = typeof Pairing !== 'undefined' ? Pairing.pairedText(settings(), ID, a) : '',
        seen = c && c.seenAt !== null ? ((t - c.seenAt) / 1000).toFixed(1) + ' s ago' : 'Not yet',
        fuel = st && st.mode & 3 && a <= 6 ? (st.fuel[k] === 0 ? 'EMPTY · no laps' : String(st.fuel[k]) + ' / 14') : '–',
        pit = st && (st.pitMask >> k) & 1 ? 'in the pit lane' : '';
      return `<tr data-cu-car="${a}"><td>${a}</td><td>${who}</td><td>${esc(drives || (a <= 6 ? 'Not paired' : 'Not raced'))}</td><td>${seen}</td><td>${fmt(c ? c.lastMs : null)}</td><td>${c ? c.laps : 0}</td><td>${fuel}</td><td>${pit}</td></tr>`;
    }).join('');
  }
  // (pairing.ts) the cars seen since the connection, as the pairing and the Home cards read them
  function controllers(): SF.DeviceController[] {
    const st = link.status;
    return [...cu.cars.entries()]
      .sort((x, y) => x[0] - y[0])
      .map(([a, c]) => ({
        address: a,
        online: link.connected && c.seenAt !== null,
        lastSeenAt: c.seenAt,
        firstSeenAt: c.firstAt ?? c.seenAt,
        laps: c.laps,
        lastLapMs: c.lastMs,
        inPit: !!(st && (st.pitMask >> (a - 1)) & 1),
        fuel: st && st.mode & 3 && a <= 6 ? st.fuel[a - 1] : null
      }));
  }
  function statsText() {
    const c = link.counts,
      st = link.status;
    if (!link.connected) return link.lines.length ? 'Not connected.' : '';
    return `Start light: ${st ? START[st.start] : '?'}${st ? ' · ' + modeText(st.mode) : ''}. Polls ${c.polls}, commands ${c.sent}, frames ${c.frames}, bad frames ${c.invalid}, no answer ${c.timeouts}, unchanged status replies left out of the log ${c.quiet}.`;
  }
  let painting: ReturnType<typeof setTimeout> | null = null;
  // (C3) the rows of Program the field: drawn in place (the settings sheet keeps the page; a full redraw would lose the open section)
  function fieldRowsHtml() {
    const vi = link.versionInfo,
      lv = (a: number) => fieldLevels.get(a) || '',
      levelOptions = (a: number) =>
        `<option value=""${lv(a) ? '' : ' selected'}>Not written</option>${['kid', 'rookie', 'club', 'pro'].map(k => `<option value="${k}"${lv(a) === k ? ' selected' : ''}>${esc((G() && G()!.FIELD_LEVEL_WORDS[k]) || k)}</option>`).join('')}`;
    return [1, 2, 3, 4, 5, 6]
      .map(a => {
        const pre = G() && lv(a) ? G()!.FIELD_PRESETS[lv(a)] : null,
          tank = pre && P.tankWorks(a - 1, vi) ? pre.tank : null;
        return `<tr data-cu-field="${a}"><td>${a}</td><td>${esc((typeof Pairing !== 'undefined' && Pairing.pairedText(settings(), ID, a)) || 'Car ' + a)}</td><td><select data-cu-level="${a}" aria-label="Level of address ${a}">${levelOptions(a)}</select></td><td>${pre ? pre.speed : '–'}</td><td>${pre ? pre.brake : '–'}</td><td>${tank === null ? '–' : tank}</td><td>${esc(fieldState.get(a) || '')}</td></tr>`;
      })
      .join('');
  }
  function bindField() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll<HTMLSelectElement>('[data-cu-level]').forEach(sel => {
      sel.onchange = () => {
        fieldLevels.set(Number(sel.dataset.cuLevel), sel.value);
        paintField();
      };
    });
  }
  function paintField() {
    const t = $('cu-field-rows');
    if (t) {
      t.innerHTML = fieldRowsHtml();
      bindField();
    }
    const w = $('cu-field-write');
    if (w) w.textContent = `Write all · about ${Math.max(1, [...fieldLevels.values()].filter(Boolean).length * 2)} s`;
  }
  function paint() {
    const t = $('cu-cars');
    if (t) t.innerHTML = carsRows();
    paintField();
    const km = $('cu-key-msg');
    if (km) km.textContent = keyMsg;
    const cm = $('cu-code-msg');
    if (cm) cm.textContent = codeMsg;
    const sr = $('cu-sensor-rows');
    if (sr) sr.innerHTML = sensorRows();
    const sb = $('cu-sensor');
    if (sb) sb.textContent = sensor.on ? 'Stop the test' : 'Start the test';
    const s = $('cu-stats');
    if (s) s.textContent = statsText();
    const l = $('cu-log');
    if (l) {
      l.textContent = link.lines.slice(-SHOWN).join('\n');
      l.scrollTop = l.scrollHeight;
    }
  }
  function paintSoon() {
    if (painting !== null || typeof document === 'undefined') return;
    painting = setTimeout(() => {
      painting = null;
      paint();
    }, 150);
  }
  function redraw() {
    if (cu.box && cu.box.isConnected && cu.box.querySelector('#cu-page')) renderPage(cu.box);
  }
  function renderPage(box: HTMLElement) {
    cu.box = box;
    const on = link.connected,
      vi = link.versionInfo,
      opt = options(),
      st = link.status;
    const dis = (b: boolean) => (b ? ' disabled' : '');
    // (phase 7) the cable or Bluetooth; (1A) the Connect card: one question, then Connect finds it by itself
    const viaBle = B.linkChoice(settings()) === 'ble';
    const connection = `<div id="cu-page">${connectHtml()}</div><p id="cu-msg" class="muted" role="status">${esc(cu.message)}</p>
      ${
        vi
          ? `<p><b>Firmware ${esc(vi.version)}</b>: hardware ${vi.hardware}, version ${(vi.firmware / 100).toFixed(2)}.</p><ul class="muted">${L.supports(
              vi
            )
              .map(t => `<li>${esc(t)}</li>`)
              .join('')}</ul>`
          : '<p class="muted">The firmware version is read when the Control Unit is connected.</p>'
      }
      <p class="muted">The cable is the most reliable: the fastest polls, so the Control Unit's memory of 8 crossings never fills, and no drop-outs. Bluetooth works without the cable but is slower, takes one connection at a time (close the Carrera app on phones and tablets first) and can freeze: Grid notices a silent link after 3.5 s and reconnects. AppConnect and the PC-Unit use the same socket, so only one of them at a time.</p>
      <p class="muted">Plug the PC-Unit 30349 into the Control Unit's PC socket only: a plain RS-232 adapter can damage the Control Unit. Close PC Lap Counter, SmartRace and other timing programs first: one program at a time can use the port.</p>`;
    const cars = `<table class="tm-table"><thead><tr><th>Address</th><th></th><th>Drives</th><th>Last seen</th><th>Last lap (s)</th><th>Laps</th><th>Fuel</th><th>Pit lane</th></tr></thead><tbody id="cu-cars">${carsRows()}</tbody></table>
      <p class="muted">A car's speed, brake and tank are programmed in the Garage: <b>Program car</b> in the More menu of the car, with only that car on the track.</p>
      <p class="muted">Drives: the car of the grid with this address. Address 1 drives Car 1, address 2 Car 2 and so on; choose another address on a car's row on Home. The ghost car (7) and the pace car (8) are logged, not raced, unless a car of the grid is set to them. A car shows here once it crosses the line. Fuel shows only with fuel mode on and a pit-lane adapter.</p>`;
    // ---- (C23, C19) the Control Unit ----
    const kv = (k: string, v: string, tag: string, ok = true) =>
      `<span>${esc(k)}</span><span>${esc(v)}</span><span class="${ok ? 'ok-t' : 'wa-t'}">${esc(tag)}</span>`;
    const cuSection = `<div class="field" style="max-width:640px"><label><input type="checkbox" id="cu-awake"${opt.keepAwake !== false ? ' checked' : ''}> Keep the Control Unit awake</label>
      <span class="muted hint">It switches itself off after 19.5 minutes without a key or a controller (polling does not count). SlotForge presses an empty key every 15 minutes when nothing moved (one click).</span></div>
      <div class="kv cu-kv">${
        st
          ? kv(
              'Position Tower display',
              st.display === 6 ? '6 cars (no ghost or pace car)' : '8 cars (shows the ghost and pace car)',
              st.display === 6 ? '6' : 'matches'
            ) +
            kv(
              'Fuel switch',
              st.mode & 3
                ? `On${st.mode & 2 ? ' (real fuel)' : ''}${st.mode & 4 ? ', pit-lane adapter found' : ', no pit-lane adapter'}`
                : 'Off (or the keys are locked)',
              st.mode & 3 && st.mode & 4 ? 'CU fuel' : 'SlotForge fuel'
            ) +
            kv(
              'Lap counter socket',
              st.mode & 8 ? 'In use: the empty-tank lap filter is off' : 'Empty',
              st.mode & 8 ? 'note' : 'ok',
              !(st.mode & 8)
            )
          : '<span class="muted">Read when the Control Unit is connected.</span>'
      }</div>
      <p class="pv-cap"><b>Set at power-up</b> (hold the key while switching the Control Unit on)</p>
      <table class="tm-table cu-powerup"><tbody>${(
        [
          ['START', 'Sounds on / off', ''],
          [
            'SPEED',
            'Check Lanes and pit-lane counting',
            'step with SPEED: L1 off, L1-2 on, L1-3 sector 1, L1-4 sector 2; then drive a car over the sensor, and press START to save'
          ],
          ['BRAKE', 'Position Tower: 6 or 8 cars', 'L2 on = 8: the ghost and pace car on the tower'],
          ['FUEL', 'Automatic power-off on / off', 'one beep = off: for long events'],
          ['CODE', 'Lock SPEED, BRAKE, FUEL and CODE', 'locked keys also read the fuel switch as off: for public events'],
          ['PACE/ESC', 'Factory reset', 'speed 10, brake 10, tank 7 for every car']
        ] as [string, string, string][]
      )
        .map(
          ([k, t, h]) =>
            `<tr><td><span class="cu-key">${k}</span></td><td>${esc(t)}${h ? `<small class="muted"> · ${esc(h)}</small>` : ''}</td></tr>`
        )
        .join('')}</tbody></table>`;
    // ---- (C22) the sensor test ----
    const racing = programBlocked() !== '' && /race is on/.test(programBlocked());
    const sensorSection = `<div class="row"><button class="btn${sensor.on ? '' : ' primary'}" id="cu-sensor"${dis(!on || !vi || !vi.words || (racing && !sensor.on))}>${sensor.on ? 'Stop the test' : 'Start the test'}</button></div>
      <table class="tm-table"><thead><tr><th>Lane</th><th>Passes</th><th>Last gap</th><th>Car seen as</th></tr></thead><tbody id="cu-sensor-rows">${sensorRows()}</tbody></table>
      <p class="muted">The Control Unit reports every pass of its two lap sensors without reading the car (its lane timing mode, J word 21). SlotForge switches the mode off when the test ends; never during a race. ${esc(sensor.msg)}</p>`;
    // ---- (C24) the firmware ----
    const lacks = P.missing(vi);
    const fwSection = vi
      ? `<div class="kv cu-kv">${kv('Version', `${vi.version}: hardware ${vi.hardware}, firmware ${(vi.firmware / 100).toFixed(2)}`, lacks.length ? 'update recommended' : 'up to date', !lacks.length)}${
          lacks.length ? kv('Missing', lacks.join('; '), '') : ''
        }${kv('Works', vi.hardware === 8 ? 'timing, start lights, pace car, the CU keys (no J words)' : 'timing, start lights, pace car, tower, programming', 'ok')}</div>
        <p class="muted">SlotForge reads the firmware and never updates it: carreralib, cuflash or OpenLap can.</p>`
      : `<p class="muted">Read when the Control Unit is connected.</p>${
          link.openFailure
            ? `<div class="dvnote warn"><span class="dvt">CU</span><b>No answer to the version question</b><p>${esc(link.error)}</p></div>`
            : '<div class="dvnote"><span class="dvt">CU</span><b>No answer at all?</b><p>A Control Unit that stopped in the middle of a firmware update answers nothing (its lights run in a chase). SlotForge then says so instead of “not switched on”, and names the tools that can finish the update.</p></div>'
        }`;
    // ---- (C3, C17, C18) program the field ----
    const fieldRows = fieldRowsHtml();
    const keyLv = opt.keyLevels || {};
    const programSection = `<p class="muted">Every car on the track with its own address, lights on (start light 0). This changes the chips for good; the pace car goes back to the pits. Never during a race.</p>
      <table class="tm-table cu-field"><thead><tr><th>Addr</th><th>Drives</th><th>Level</th><th>Speed</th><th>Brake</th><th>Tank</th><th>Status</th></tr></thead><tbody id="cu-field-rows">${fieldRows}</tbody></table>
      <div class="row"><button class="btn primary" id="cu-field-write"${dis(!on || !!programBlocked() || !vi || !vi.words)}>Write all · about ${Math.max(1, [...fieldLevels.values()].filter(Boolean).length * 2)} s</button></div>
      <h4>With the Control Unit's keys <small class="muted">hardware 8 · or the tank of cars 5 and 6 · all six cars at once</small></h4>
      <div class="row"><label>Setting <select id="cu-key-set"><option value="speed">Speed</option><option value="brake">Brake</option><option value="tank" selected>Tank</option></select></label>
      <label>Level for all six cars <select id="cu-key-level">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<option value="${n}"${n === 8 ? ' selected' : ''}>${n} of 10</option>`).join('')}</select></label>
      <button class="btn primary" id="cu-key-write"${dis(!on || !!programBlocked(true) || !vi || !vi.keys)}>Write · about 9 s</button></div>
      <p class="muted">SlotForge presses FUEL (or SPEED, BRAKE), steps the level 250 ms apart and presses START: the Control Unit writes it to all six cars, then saves. The tank opens on car 1's tank, which SlotForge sets to level 1 first; speed opens on level ${esc(keyLv.speed ?? 10)} and brake on ${esc(keyLv.brake ?? 10)} (the last ones written with the keys). Keys locked at power-up (CODE) stop this. <span id="cu-key-msg" role="status">${esc(keyMsg)}</span></p>
      <h4>Code a car <small class="muted">CODE: ×1 a driver car, ×2 teach the ghost car, ×3 the pace car</small></h4>
      <div class="row"><label>Kind <select id="cu-code-kind"><option value="1">Driver car</option><option value="2">Ghost car (teach it)</option><option value="3">Pace car (needs the pit lane 30356)</option></select></label>
      <button class="btn" id="cu-code"${dis(!on || !!programBlocked(true) || !vi || !vi.keys)}>Code this car…</button></div>
      <p class="muted">Put only this car on the track. SlotForge presses CODE; press the lane button of the controller whose address the car must take (throttle released); the car blinks. For the ghost and the pace car, then set the speed with the controller and press the lane button again to save it; the pace car drives on into the pit lane by itself. Then let the car cross the line: its crossing confirms the address. <span id="cu-code-msg" role="status">${esc(codeMsg)}</span></p>`;
    const warn = R.fuelWarning(opt.fuelSource, st ? st.mode : null, false);
    const race = `<div class="field" style="max-width:560px"><label for="cu-fuel">Fuel in a race</label><select id="cu-fuel"><option value="slotforge"${opt.fuelSource === 'cu' ? '' : ' selected'}>SlotForge fuel (fuel mode off on the Control Unit)</option><option value="cu"${opt.fuelSource === 'cu' ? ' selected' : ''}>The fuel of the Control Unit (fuel mode on, with a pit-lane adapter)</option></select>
      <span class="muted hint">Never both. Before a start SlotForge warns when the Control Unit's fuel mode does not match this choice${st ? ': now ' + esc(modeText(st.mode)) : ''}.</span></div>
      ${warn ? `<p class="warn" role="status">${esc(warn)}</p>` : ''}
      <div class="field" style="max-width:560px"><label for="cu-fill">Fill the tanks (the fuel of the Control Unit)</label><select id="cu-fill"><option value="new"${opt.fill === 'every' ? '' : ' selected'}>Only at a new race (not after red)</option><option value="every"${opt.fill === 'every' ? ' selected' : ''}>At every start</option></select>
      <span class="muted hint">With SlotForge connected START does not refill the tanks by itself: SlotForge sends the Control Unit's "refill at the start" word before START. On the armed grid each driver can lower the starting fuel with the lane button: 14, 12, 10 … (shown on Race Control).</span></div>
      <div class="dvnote"><span class="dvt">CU</span><b>Why a car stops scoring</b><p>With an empty tank the Control Unit slows the car and does not count its laps until it has refuelled: stop in the pit lane and hold the lane-change button. SlotForge says so on the car (EMPTY · no laps).</p><p>It also has a pit-lane penalty of its own: a car the pit lane reports as too fast gets two thirds of its throttle and its laps are not counted, until it stops in the pit lane. The Control Unit does not tell SlotForge which car: when a car crawls and its laps stay away, let it stop in the pit lane once. The next start clears it too.</p></div>
      <div class="field" style="max-width:560px"><label><input type="checkbox" id="cu-wait"${opt.startWait !== false ? ' checked' : ''}> Wait at all red before the first start of a race</label>
      <span class="muted hint">The lights stay all red while you put the cars on the grid and the drivers choose their starting fuel. Press Go on Race Control, or START on the Control Unit, and the lights run. Off: the lights run at once.</span></div>
      <div class="field" style="max-width:560px"><label><input type="checkbox" id="cu-tower"${opt.tower !== false ? ' checked' : ''}${dis(!!vi && !vi.words)}> Show the race on the Position Tower and the lap display</label>
      <span class="muted hint">While a race runs, SlotForge sends its positions (P1-P8) and the leader's lap to the Position Tower 30357 and the lap display of the Control Unit: the same order as the race screen, with its penalties. Only what changed is sent, one word every 0.15 s. ${vi && !vi.words ? 'This Control Unit (hardware 8) ignores these words.' : 'The Control Unit also sends its own positions when its order changes: SlotForge sends the race’s again after every lap.'}</span></div>
      <ol class="muted"><li>The Control Unit runs the start lights: Start in SlotForge presses START on it, and the race starts when its lights go out. START pressed on the Control Unit starts the race's countdown too.</li>
      <li>Lap times come from the Control Unit's own clock, the same for every car.</li><li>A jump start: the Control Unit blinks the lamp of the car that moved (L1 car 1, L2 car 2, L4 car 3, L5 car 4, L3 car 5 or 6). Race Control shows a card to name it; press Start (after a pause, Resume) to run the lights again.</li>
      <li>PACE CAR pressed on the Control Unit itself: SlotForge sees it when the pace car crosses the line, and does not press the key the wrong way.</li>
      <li>With <em>Hold cars that must stand</em> on, a car held in the pit lane for its work is refuelled by the Control Unit meanwhile.</li>
      <li>Yellow sends the pace car out (PACE CAR), unless the race setup uses the speed word for a Virtual Safety Car. Without a pace car every car is slowed one speed level. Red and Pause press START: the lights go all red and every car is held (firmware 3.31 or later). The race setup can hold them by host throttle instead (3.38/3.39), or send the pace car out: then the Control Unit keeps the power on, and you stop the cars at the track.</li>
      <li>A lost link stops the race (red flag). SlotForge reconnects by itself; check the laps before restarting.</li></ol>`;
    const monitor = `<div class="row"><button class="btn" id="cu-copy">Copy log</button><button class="btn primary" id="cu-save">Save log</button><button class="btn" id="cu-clear">Clear</button></div>
      <p id="cu-stats" class="muted" role="status">${esc(statsText())}</p>
      <pre id="cu-log" class="hwlog tm-log" tabindex="0" aria-label="What was sent to and read from the Control Unit"></pre>
      <p class="muted">-&gt; is sent to the Control Unit, &lt;- read from it. The polls (?) and the status replies that did not change are left out. The page shows the last ${SHOWN} lines.</p>`;
    box.innerHTML = HardwarePage.html({
      key: 'cu',
      title: NAME,
      icon: '⚑',
      eyebrow: 'Timing interface',
      pills: [
        'Carrera Digital 124/132',
        viaBle ? 'AppConnect 30369 · Bluetooth' : 'PC-Unit 30349 · USB',
        vi ? 'Firmware ' + vi.version : 'Firmware not read yet'
      ],
      connected: on,
      status: on ? (cu.virtual ? 'Virtual Control Unit' : 'Connected') : link.lost ? 'Link lost · reconnecting' : 'Not connected',
      railTitle: 'Connect and race',
      description:
        '<strong>The Carrera Digital Control Unit counts the laps of up to six cars</strong> (and the ghost and pace car) with its own clock. SlotForge reads it all the time through the PC-Unit, runs the race from the Control Unit’s start lights and sends the pace car out under a flag.',
      helpTitle: 'The Control Unit runs the start',
      help: 'Its start lights start the race; its clock times the laps. SlotForge presses START and PACE CAR on it and shows the race on the Position Tower; it programs a car only from the Garage.',
      sections: [
        {
          id: 'connection',
          title: 'Connection',
          icon: '⌁',
          note: on
            ? 'Firmware ' + (vi ? vi.version : '?') + (cu.virtual ? '' : viaBle ? ' · AppConnect' : ' · PC-Unit')
            : 'USB cable or Bluetooth, then Connect',
          ready: on,
          open: true,
          body: connection
        },
        {
          id: 'cars',
          title: 'Cars',
          icon: '◉',
          note: 'Addresses 1-8, live: which car of the grid each one drives',
          ready: on,
          open: on,
          body: cars
        },
        {
          id: 'race',
          title: 'Race',
          icon: '⚑',
          note:
            (opt.fuelSource === 'cu' ? 'Fuel: the Control Unit' : 'Fuel: SlotForge') + (opt.tower !== false ? ' · Position Tower on' : ''),
          open: !!warn,
          body: race
        },
        {
          id: 'program',
          title: 'Program the field',
          icon: '⚙',
          note: "Every car at once: drivers' levels, the CU keys, Code a car",
          body: programSection
        },
        { id: 'cu', title: 'Control Unit', icon: '▣', note: 'What SlotForge reads, what to set at power-up', body: cuSection },
        {
          id: 'sensor',
          title: 'Test the lap sensor',
          icon: '◎',
          note: 'Lane timing mode · never during a race',
          optional: true,
          body: sensorSection
        },
        {
          id: 'firmware',
          title: 'Firmware',
          icon: '⬢',
          note: vi ? (lacks.length ? 'Update recommended' : 'Up to date') : 'Read at connect',
          optional: true,
          body: fwSection
        },
        { id: 'monitor', title: 'Monitor', icon: '≋', note: 'The capture log', optional: true, body: monitor }
      ],
      footer: '<p class="muted">The adapter and the fuel choice are saved by themselves. Save log exports the capture to a text file.</p>'
    });
    HardwarePage.bind(box, 'cu');
    paint();
    const b = (id: string, f: () => unknown) => {
      const e = $(id);
      if (e) e.onclick = () => void f();
    };
    bindConnect(box.querySelector<HTMLElement>('[data-cu-connect]'));
    const towerBox = $('cu-tower') as HTMLInputElement | null;
    if (towerBox)
      towerBox.onchange = async () => {
        await save({ cuOptions: { ...(settings().cuOptions || {}), tower: towerBox.checked } });
        redraw();
      };
    const opts = (patch: Record<string, unknown>) => save({ cuOptions: { ...(settings().cuOptions || {}), ...patch } });
    const awake = $('cu-awake') as HTMLInputElement | null;
    if (awake) awake.onchange = () => void opts({ keepAwake: awake.checked });
    const wait = $('cu-wait') as HTMLInputElement | null;
    if (wait) wait.onchange = () => void opts({ startWait: wait.checked });
    const fill = $('cu-fill') as HTMLSelectElement | null;
    if (fill) fill.onchange = () => void opts({ fill: fill.value === 'every' ? 'every' : 'new' });
    b('cu-sensor', () => (sensor.on ? sensorStop() : sensorStart()));
    bindField();
    b('cu-field-write', async () => {
      await programField([...fieldLevels.entries()].map(([address, level]) => ({ address, level })));
      paint();
    });
    b('cu-key-write', async () => {
      const set = ($('cu-key-set') as HTMLSelectElement).value as SF.CarreraSetting,
        level = Number(($('cu-key-level') as HTMLSelectElement).value);
      await keyProgram(set, level);
      paint();
    });
    b('cu-code', async () => {
      await codeCar(Number(($('cu-code-kind') as HTMLSelectElement).value) || 1);
      paint();
    });
    const fuel = $('cu-fuel') as HTMLSelectElement | null;
    if (fuel)
      fuel.onchange = async () => {
        await save({ cuOptions: { ...(settings().cuOptions || {}), fuelSource: fuel.value === 'cu' ? 'cu' : 'slotforge' } });
        redraw();
      };
    const text = () =>
      Hardware.capture(
        {
          version: Hardware.appVersion(typeof navigator !== 'undefined' ? navigator.userAgent : ''),
          when: new Date(),
          device: NAME + (vi ? ' ' + vi.version : ''),
          info: link.info as SF.HwPortInfo,
          cfg: { baud: 19200, data: 8, parity: 'none', stop: 1, dtr: true, rts: true },
          omitted: link.omitted
        },
        link.lines
      );
    b('cu-copy', async () => {
      try {
        await navigator.clipboard.writeText(text());
        say('Copied.');
      } catch (x) {
        say('Could not copy: ' + (x as Error).message);
      }
    });
    b('cu-save', () => {
      const a = document.createElement('a'),
        url = URL.createObjectURL(new Blob([text()], { type: 'text/plain' }));
      a.href = url;
      a.download = Hardware.captureFileName(NAME);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    b('cu-clear', () => {
      link.omitted += link.lines.length;
      link.lines.length = 0;
      link.note('-- log cleared; the counters still describe this connection --');
      paint();
    });
  }

  // ---- (C22) the sensor test ----
  function sensorRows() {
    return [0, 1]
      .map(
        k =>
          `<tr><td>Sensor ${k ? 'B' : 'A'}</td><td>${sensor.passes[k]}</td><td>${fmt(sensor.gap[k]!)}</td><td>${sensor.passes[k] ? `address ${k + 1} (raw)` : sensor.on ? 'nothing yet: check the sensor' : '–'}</td></tr>`
      )
      .join('');
  }
  async function sensorStart() {
    const why = programBlocked();
    if (why) {
      sensor.msg = why;
      return paint();
    }
    sensor.passes = [0, 0];
    sensor.last = [null, null];
    sensor.gap = [null, null];
    sensor.on = await link.send({ cmd: 'word', word: 21, address: 7, value: 1 }, 'J21');
    sensor.msg = sensor.on ? 'Drive a car over each lane.' : 'The Control Unit did not answer.';
    link.note(`-- sensor test ${sensor.on ? 'on' : 'not started'} (lane timing mode, J 21) --`);
    paint();
  }
  async function sensorStop() {
    if (!sensor.on) return;
    sensor.on = false;
    await link.send({ cmd: 'word', word: 21, address: 7, value: 0 }, 'J21');
    sensor.msg = 'The test is over: normal timing again.';
    link.note('-- sensor test off --');
    paint();
  }

  // ---- (C3) program the field from the drivers' levels: J words, one car after the other ----
  const fieldLevels = new Map<number, string>(),
    fieldState = new Map<number, string>();
  async function programField(rows: { address: number; level: string }[]) {
    const g = G();
    if (!g) return [];
    const plan = g.fieldPlan(rows, link.versionInfo),
      out: SF.CarreraProgramResult[] = [];
    for (const r of plan) fieldState.set(r.address, 'Waiting');
    for (const r of plan) {
      fieldState.set(r.address, 'Writing…');
      paintSoon();
      const res = await program(r.address, r.values);
      out.push(res);
      fieldState.set(
        r.address,
        res.why ? res.why : res.ok ? (r.skipped.length ? 'Speed, brake written · tank skipped' : 'Written ✓') : 'Not answered: try again'
      );
      if (res.why) break;
    }
    return out;
  }

  // ---- (C17) program all six cars with the Control Unit's own keys ----
  let keyMsg = '',
    codeMsg = '';
  const KEY_GAP = P.KEY_GAP_MS + 20;
  const pause = (ms: number) => new Promise(res => setTimeout(res, ms));
  async function keyProgram(setting: SF.CarreraSetting, level: number) {
    const g = G(),
      why = programBlocked(true);
    if (why || !g) {
      keyMsg = why || 'Not available.';
      return false;
    }
    const kl = { ...(options().keyLevels || {}) } as Record<string, number>;
    let from = setting === 'tank' ? 7 : kl[setting] || 10;
    // the tank: car 1's tank to level 1 first, so the FUEL key opens on a known level (it opens on car 1's capacity [FW §5.2])
    if (setting === 'tank' && link.versionInfo && link.versionInfo.words) {
      if (await link.send({ cmd: 'program', setting: 'tank', address: 0, value: P.valueOfLevel(1, 'tank') }, 'Ptank:1')) from = 1;
      await pause(P.SAVE_MS + 100);
    } else if (setting === 'tank') from = kl.tank || 7;
    const plan = g.keyPlan(setting, level, from);
    keyMsg = `${setting === 'tank' ? 'FUEL' : setting.toUpperCase()} × ${plan.steps + 1}, then START…`;
    paintSoon();
    for (const k of plan.presses) {
      const ok = await link.send(k === 2 ? { cmd: 'press', key: 2 } : { cmd: 'cukey', key: k as 5 | 6 | 7 });
      if (!ok) {
        keyMsg = 'The Control Unit did not answer a key: press ESC on it and try again.';
        return false;
      }
      await pause(KEY_GAP);
    }
    kl[setting] = level;
    await save({ cuOptions: { ...(settings().cuOptions || {}), keyLevels: kl } });
    keyMsg = `Level ${level} written to all six cars (value ${plan.value}).`;
    link.note(`-- the Control Unit's keys: ${setting} level ${level} (value ${plan.value}) to all six cars --`);
    return true;
  }
  // ---- (C18) code a car: CODE once (driver), twice (ghost), three times (pace car) ----
  async function codeCar(times: number) {
    const why = programBlocked(true);
    if (why) {
      codeMsg = why;
      return null;
    }
    for (let k = 0; k < Math.min(3, Math.max(1, times)); k++) {
      if (!(await link.send({ cmd: 'cukey', key: 8 }))) {
        codeMsg = 'The Control Unit did not answer CODE.';
        return null;
      }
      await pause(KEY_GAP);
    }
    codeMsg =
      times > 1
        ? 'Press the lane button of the controller (throttle released). Then set the speed with the controller, press the lane button again to save it, and let the car cross the line.'
        : 'Press the lane button of the controller (throttle released), then drive the car over the line.';
    paintSoon();
    const address = await new Promise<number | null>(res => {
      const t = setTimeout(() => {
        codeWait = null;
        res(null);
      }, 90000);
      codeWait = a => {
        clearTimeout(t);
        res(a);
      };
    });
    codeMsg = address
      ? `Coded: the car crossed the line as address ${address}.`
      : 'No car crossed the line within 90 s: press ESC on the Control Unit and try again.';
    link.note(`-- Code a car (CODE × ${times}): ${address ? 'address ' + address : 'no crossing'} --`);
    return address;
  }

  // ---- car programming (the Garage's Program car) ----
  // the race the Control Unit is bound to now (bind below): no car is programmed while it counts down, runs, is paused or in review
  let raceCtx: SF.DeviceRaceContext | null = null;
  const RACING = ['countdown', 'running', 'paused', 'review'];
  // why a car cannot be programmed now ('' = it can). keys: with the CU's own keys (C17, C18), which hardware 8 takes too
  function programBlocked(keys = false) {
    if (!link.connected)
      return 'The Control Unit is not connected. Connect it in App Settings › Timing Hardware › Carrera Control Unit first.';
    const vi = link.versionInfo;
    if (keys && vi && !vi.keys) return `This firmware (${vi.version}) has no PC keys: press the keys on the Control Unit itself.`;
    if (!keys && vi && !vi.words)
      return `This Control Unit (hardware ${vi.hardware}) ignores the programming words: program the cars with the keys of the Control Unit instead (Program the field › With the Control Unit's keys).`;
    let phase = '';
    try {
      phase = raceCtx ? raceCtx.phase() : '';
    } catch {
      phase = '';
    }
    if (RACING.includes(phase)) return 'A race is on: cars are never programmed during a race. Finish or leave the race first.';
    const st = link.status;
    if (st && st.start !== 0)
      return 'The start lights of the Control Unit are on: the track has no power. Press PACE CAR / ESC on the Control Unit, then try again.';
    return '';
  }
  // write a car's speed, brake and tank (each 0-15, any left out) to the car with this address (1-6): J words 0/1/2, one after the other. The
  // tank of cars 5/6 is left out from firmware 3.36 (the CU's bug). What the CU acknowledged is in written
  async function program(address: number, values: Partial<Record<SF.CarreraSetting, number>>): Promise<SF.CarreraProgramResult> {
    const out: SF.CarreraProgramResult = { ok: false, written: {}, failed: [], skipped: [], why: programBlocked() };
    if (!Number.isInteger(address) || address < 1 || address > 6) out.why = 'Choose the address of the car: 1 to 6.';
    if (out.why) return out;
    const vi = link.versionInfo;
    for (const setting of ['speed', 'brake', 'tank'] as SF.CarreraSetting[]) {
      const v = values[setting];
      if (v === undefined || v === null) continue;
      if (setting === 'tank' && !P.tankWorks(address - 1, vi)) {
        out.skipped.push(setting);
        continue;
      }
      const ok = await link.send({ cmd: 'program', setting, address: address - 1, value: v }, `P${setting}:${address}`);
      if (ok) out.written[setting] = v;
      else out.failed.push(setting);
    }
    out.ok = Object.keys(out.written).length > 0 && !out.failed.length;
    if (!out.ok && !Object.keys(out.written).length && !out.failed.length)
      out.why = out.skipped.length
        ? 'The tank of cars 5 and 6 cannot be programmed: a bug of Control Unit firmware 3.36 and newer.'
        : 'Nothing to write.';
    link.note(
      `-- car ${address} programmed: ${
        Object.entries(out.written)
          .map(([k, v]) => k + ' ' + v)
          .join(', ') || 'nothing'
      }${out.failed.length ? '; not answered: ' + out.failed.join(', ') : ''}${out.skipped.length ? '; left out: tank (firmware bug)' : ''} --`
    );
    return out;
  }

  // ---- the device ----
  const icon = (s: number) =>
    `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="10" rx="2"/><circle cx="8" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="16" cy="12" r="1.6"/><path d="M7 7V4M17 7V4"/></svg>`;
  const def: SF.DeviceDef = {
    id: ID,
    name: NAME,
    sub: 'Carrera Digital 124/132 · 6 cars + ghost + pace car',
    short: 'Carrera Control Unit',
    what: 'The Carrera PC-Unit (a USB serial adapter): the link to a Carrera Digital Control Unit',
    key: 'cuDevice',
    usb: [{ vid: 0x0403, pid: 0x6001, likely: false, name: 'FTDI USB serial (Carrera PC-Unit?)' }],
    icon,
    diag: ['monitor'],
    connected: () => link.connected,
    connect,
    close,
    usePort,
    useVirtual,
    autoConnect,
    onStatus,
    renderPage,
    // (devicefacts.ts: the list) whose fuel runs the race, and what the connected firmware can do
    facts: (setup?: Record<string, unknown> | null) => {
      const vi = link.connected ? link.versionInfo : null;
      return DF.LIST.carrera({
        setup,
        options: { ...options(), ...trackHas() },
        ...(vi ? { throttle: !!vi.throttle, keys: !!vi.keys } : {})
      });
    },
    cars: () => 8,
    grid: () => 6, // (the six driver addresses: whoever drives; the track's lanes only draw it)
    // (pairing.ts) the car addresses 1-6 drive; 7 is the ghost car and 8 the pace car, as the Control Unit defines them
    pairing: { min: 1, max: 8, drivers: 6, word: 'Address', names: { 7: 'ghost car', 8: 'pace car' }, press: false },
    controllers,
    onPress: (f: (address: number) => void) => {
      presses.add(f);
      return () => {
        presses.delete(f);
      };
    },
    simPress: (address: number) => {
      if (!cu.virtual || !cu.sim || !link.connected) return false;
      cu.sim.lap(address, 1);
      return true;
    },
    info: () => ({ version: link.version || '', virtual: cu.virtual }),
    bind: (ctx: SF.DeviceRaceContext) => {
      raceCtx = ctx;
      const b = R.bind(link, ctx, {
        fuelSource: () => options().fuelSource,
        tower: () => options().tower !== false,
        fill: () => (options().fill === 'every' ? 'every' : 'new'),
        wait: () => options().startWait !== false,
        pace: () => trackHas().paceCar,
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
    link,
    def,
    connect,
    close,
    useVirtual,
    usePort,
    autoConnect,
    renderPage,
    setLink,
    findConnect,
    chooseMyself,
    connectHtml,
    bindConnect,
    get connectState() {
      return { ...conn };
    },
    program,
    programBlocked,
    programField,
    keyProgram,
    codeCar,
    sensorStart,
    sensorStop,
    keepAwake,
    get sensor() {
      return { ...sensor, passes: sensor.passes.slice() };
    },
    // the virtual Control Unit, while it is the one connected (the Garage reads what it was programmed to)
    get sim() {
      return cu.virtual ? cu.sim : null;
    }
  }; // (not 'api': that is the window's bridge, api.setSettings)
  root.CarreraUi = self;
  if (typeof module !== 'undefined') module.exports = self;
  return self;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarreraUi: typeof CarreraUiLib;
