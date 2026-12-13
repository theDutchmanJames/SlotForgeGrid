// SlotForge Grid, phase 3 (Carrera): the Carrera Digital 124/132 Control Unit as a timing device (devices.ts). It registers itself once and is
// then the timing choice 'carrera', its card and page in App Settings › Timing Hardware, a USB kind Home recognises, the status chip and the race's
// device (bind: carrerarace.ts). The link itself is carreralink.ts; this file holds the one link of the app, its port, reconnecting by itself
// after a lost link, and the page: Connection, Cars, Race (the fuel source) and Monitor (the capture log).
// Settings kept: cuDevice (the USB adapter, { vid, pid }) and cuOptions ({ fuelSource, tower, link }). Phase 7: program() writes a car's speed,
// brake and tank for the Garage (never while a race is bound and racing), the race shows its positions on the Position Tower (carrerarace.ts),
// and link is the PC-Unit cable or AppConnect over Bluetooth (carrerable.ts): a Bluetooth port goes through the same link; it is never
// connected by itself (Bluetooth asks the person).
const CarreraUiLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const L: typeof CarreraLinkLib = typeof module !== 'undefined' ? require!('./carreralink.js') : root.CarreraLink;
  const R: typeof CarreraRaceLib = typeof module !== 'undefined' ? require!('./carrerarace.js') : root.CarreraRace;
  const B: typeof CarreraBleLib = typeof module !== 'undefined' ? require!('./carrerable.js') : root.CarreraBle;
  const P: typeof CarreraProtocolLib = typeof module !== 'undefined' ? require!('./carreraprotocol.js') : root.CarreraProtocol;
  const ID = 'carrera',
    NAME = 'Carrera Control Unit',
    SHOWN = 500;
  const link = L.createLink();
  const cu = {
    port: null as any, // any: a Web Serial port, or the virtual CU's stand-in
    portName: '',
    virtual: false,
    busy: false,
    message: '',
    retry: null as ReturnType<typeof setInterval> | null,
    box: null as HTMLElement | null,
    // what the page shows per address 1-8: laps (finish-line crossings with a lap time), the last lap, when it last crossed a sensor
    cars: new Map<number, { laps: number; lastMs: number | null; seenAt: number | null }>(),
    sim: null as ReturnType<typeof CarreraSimLib.createSim> | null
  };
  const presses = new Set<(address: number) => void>(); // (pairing.ts: a car over the line says its address)
  const settings = (): SF.Settings => (typeof state !== 'undefined' && state.settings) || {};
  const options = () => ({ fuelSource: 'slotforge' as 'cu' | 'slotforge', tower: true, ...(settings().cuOptions || {}) });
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
  async function openPort(port: any, name: string, virtual: boolean) {
    // any: a Web Serial port
    if (!port || link.connected || link.opening || cu.busy) return false;
    cu.busy = true;
    redraw();
    try {
      cu.port = port;
      cu.portName = name;
      cu.virtual = virtual;
      cu.cars.clear();
      if (!virtual) cu.sim = null;
      const ok = await link.open(port, { name });
      say(ok ? '' : link.error);
      if (ok && !virtual) {
        const i = port.getInfo ? port.getInfo() : {};
        if (i.usbVendorId !== undefined) await save({ cuDevice: { vid: i.usbVendorId, pid: i.usbProductId } }); // (it connects by itself next time)
      }
      return ok;
    } finally {
      cu.busy = false;
      redraw();
    }
  }
  // a port that was chosen or plugged in (Home, the port picker): the Control Unit is opened on it
  const usePort = (port: unknown) => openPort(port, '', false);
  // a virtual Control Unit with six imaginary cars, for this session only: never remembered, so a race night never runs on it by mistake
  async function useVirtual() {
    if (typeof CarreraSim === 'undefined') return false;
    if (link.connected) await close();
    const sim = CarreraSim.createSim({ mode: 0, checkLanes: 2 }); // (phase 7: two Check Lanes, so the sector times show too)
    cu.sim = sim;
    return openPort(sim.asPort(), 'Virtual Control Unit (6 imaginary cars, 2 Check Lanes)', true);
  }
  // the remembered adapter, when it is plugged in. Never asks anything
  async function remembered() {
    const d = settings().cuDevice,
      serial = typeof navigator !== 'undefined' && navigator.serial;
    if (!d || !serial || B.linkChoice(settings()) === 'ble') return null;
    try {
      return (
        (await serial.getPorts()).find((p: any) => {
          // any: a Web Serial port
          const i = p.getInfo ? p.getInfo() : {};
          return i.usbVendorId === d.vid && (d.pid === undefined || i.usbProductId === d.pid);
        }) || null
      );
    } catch {
      return null;
    }
  }
  async function autoConnect() {
    if (link.connected || !chosen()) return false;
    const p = await remembered();
    return p ? openPort(p, '', false) : false;
  }
  // Connect (the desk's button): the port chosen on the page, else the remembered one
  async function connect() {
    if (link.connected) return true;
    stopRetry();
    if (cu.port) return openPort(cu.port, cu.portName, cu.virtual);
    const p = await remembered();
    if (p) return openPort(p, '', false);
    say(
      B.linkChoice(settings()) === 'ble'
        ? 'Find AppConnect first (Find AppConnect).'
        : 'Choose the port of the PC-Unit first (Find the port).'
    );
    return false;
  }
  async function close() {
    stopRetry();
    await link.close();
    say('');
    redraw();
  }
  async function find() {
    if (B.linkChoice(settings()) === 'ble') return findBle();
    if (link.connected || cu.busy || typeof PortPicker === 'undefined') return;
    try {
      const got = await PortPicker.request();
      if (!got) return say('No port chosen.');
      cu.port = got.port;
      cu.portName = got.name;
      cu.virtual = false;
      await openPort(got.port, got.name, false);
    } catch (x) {
      say('Could not find a port: ' + (x as Error).message);
    }
  }
  // (phase 7) AppConnect over Bluetooth: the person picks it (the main process offers only Control_Unit), and it is opened as a port
  async function findBle() {
    if (link.connected || cu.busy) return;
    try {
      const got = await B.request();
      if (!got)
        return say(
          'No AppConnect found. Is it in the Control Unit, the Control Unit switched on, and the Carrera app closed on phones and tablets?'
        );
      cu.port = got.port;
      cu.portName = got.name;
      cu.virtual = false;
      await openPort(got.port, got.name, false);
    } catch (x) {
      say('Could not use Bluetooth: ' + (x as Error).message);
    }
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
    const p = cu.virtual || B.isBle(cu.port) ? cu.port : (await remembered()) || cu.port;
    if (!cu.retry || !p) return;
    if (await openPort(p, cu.portName, cu.virtual)) {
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
  link.on(e => {
    if (e.type === 'crossing') {
      const c = cu.cars.get(e.address) || { laps: 0, lastMs: null, seenAt: null };
      c.seenAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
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
  link.onStatus(() => {
    if (link.lost && !cu.retry) startRetry();
    if (link.connected !== wasOn) {
      wasOn = link.connected;
      redraw();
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
    'all red (START pressed)',
    '1 light',
    '2 lights',
    '3 lights',
    '4 lights',
    '5 lights',
    'lights out',
    'jump start',
    'jump start'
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
        fuel = st && st.mode & 1 && a <= 6 ? String(st.fuel[k]) + ' / 15' : '–',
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
        laps: c.laps,
        lastLapMs: c.lastMs,
        inPit: !!(st && (st.pitMask >> (a - 1)) & 1),
        fuel: st && st.mode & 1 && a <= 6 ? st.fuel[a - 1] : null
      }));
  }
  function statsText() {
    const c = link.counts,
      st = link.status;
    if (!link.connected) return link.lines.length ? 'Not connected.' : '';
    return `Start light: ${st ? START[st.start] : '?'}${st ? ' · ' + modeText(st.mode) : ''}. Polls ${c.polls}, commands ${c.sent}, frames ${c.frames}, bad frames ${c.invalid}, no answer ${c.timeouts}, unchanged status replies left out of the log ${c.quiet}.`;
  }
  let painting: ReturnType<typeof setTimeout> | null = null;
  function paint() {
    const t = $('cu-cars');
    if (t) t.innerHTML = carsRows();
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
    const can = typeof navigator !== 'undefined' && !!navigator.serial,
      on = link.connected,
      busy = cu.busy || link.opening,
      vi = link.versionInfo,
      opt = options(),
      st = link.status;
    const dis = (b: boolean) => (b ? ' disabled' : '');
    // (phase 7) the cable or Bluetooth
    const viaBle = B.linkChoice(settings()) === 'ble',
      canFind = viaBle ? B.available() : can,
      radio = (v: SF.CarreraLinkChoice, label: string) =>
        `<label><input type="radio" name="cu-link" value="${v}"${(v === 'ble') === viaBle ? ' checked' : ''}${dis(on || busy)}> ${label}</label>`;
    const choice = `<fieldset class="field" id="cu-link"><legend>How the computer connects</legend>${radio('cable', '<b>Cable (PC-Unit 30349)</b>: recommended')} ${radio('ble', 'Bluetooth (AppConnect 30369)')}
      <span class="muted hint">The cable is the most reliable: the fastest polls, so the Control Unit's memory of 8 crossings never fills, and no drop-outs. Bluetooth works without the cable but is slower, takes one connection at a time (close the Carrera app on phones and tablets first) and can freeze: SlotForge notices a silent link after 3.5 s and reconnects. AppConnect and the PC-Unit use the same socket, so only one of them at a time.</span></fieldset>`;
    const connection = `${choice}<div id="cu-page" class="row"><button class="btn primary" id="cu-find"${dis(!canFind || on || busy)}>${viaBle ? 'Find AppConnect (Bluetooth)' : 'Find the port (PC-Unit)'}</button>
      <button class="btn" id="cu-virtual"${dis(on || busy)} title="Six imaginary cars on a virtual Control Unit: for trying SlotForge without the track">Use the virtual Control Unit</button>
      <button class="btn primary" id="cu-conn"${dis(busy || (!on && !cu.port && !settings().cuDevice))}>${busy ? 'Please wait…' : on ? 'Disconnect' : 'Connect'}</button>
      <span class="led${on ? ' on' : ''}" role="img" aria-label="Connection: ${on ? 'connected' : 'not connected'}"></span>
      <span class="muted">${on ? esc(link.name) + ' is connected' : cu.port ? esc(cu.portName || 'The chosen port') + ' is not connected' : canFind ? (viaBle ? 'No AppConnect chosen.' : 'No port chosen.') : viaBle ? 'Bluetooth can only be used in the desktop app, with Bluetooth 4.0 (LE) on this computer.' : 'COM ports can only be used in the desktop app.'}</span>
      <span id="cu-msg" class="muted" role="status">${esc(cu.message)}</span></div>
      ${
        vi
          ? `<p><b>Firmware ${esc(vi.version)}</b>: hardware ${vi.hardware}, version ${(vi.firmware / 100).toFixed(2)}.</p><ul class="muted">${L.supports(
              vi
            )
              .map(t => `<li>${esc(t)}</li>`)
              .join('')}</ul>`
          : '<p class="muted">The firmware version is read when the Control Unit is connected.</p>'
      }
      <p class="muted">Plug the PC-Unit 30349 into the Control Unit's PC socket only: a plain RS-232 adapter can damage the Control Unit. Close PC Lap Counter, SmartRace and other timing programs first: one program at a time can use the port.</p>`;
    const cars = `<table class="tm-table"><thead><tr><th>Address</th><th></th><th>Drives</th><th>Last seen</th><th>Last lap (s)</th><th>Laps</th><th>Fuel</th><th>Pit lane</th></tr></thead><tbody id="cu-cars">${carsRows()}</tbody></table>
      <p class="muted">A car's speed, brake and tank are programmed in the Garage: <b>Program car</b> in the More menu of the car, with only that car on the track.</p>
      <p class="muted">Drives: the car of the grid with this address. Address 1 drives Car 1, address 2 Car 2 and so on; choose another address on a car's row on Home. The ghost car (7) and the pace car (8) are logged, not raced, unless a car of the grid is set to them. A car shows here once it crosses the line. Fuel shows only with fuel mode on and a pit-lane adapter.</p>`;
    const warn = R.fuelWarning(opt.fuelSource, st ? st.mode : null, false);
    const race = `<div class="field" style="max-width:560px"><label for="cu-fuel">Fuel in a race</label><select id="cu-fuel"><option value="slotforge"${opt.fuelSource === 'cu' ? '' : ' selected'}>SlotForge fuel (fuel mode off on the Control Unit)</option><option value="cu"${opt.fuelSource === 'cu' ? ' selected' : ''}>The fuel of the Control Unit (fuel mode on, with a pit-lane adapter)</option></select>
      <span class="muted hint">Never both. Before a start SlotForge warns when the Control Unit's fuel mode does not match this choice${st ? ': now ' + esc(modeText(st.mode)) : ''}.</span></div>
      ${warn ? `<p class="warn" role="status">${esc(warn)}</p>` : ''}
      <div class="field" style="max-width:560px"><label><input type="checkbox" id="cu-tower"${opt.tower !== false ? ' checked' : ''}${dis(!!vi && !vi.words)}> Show the race on the Position Tower and the lap display</label>
      <span class="muted hint">While a race runs, SlotForge sends its positions (P1-P8) and the leader's lap to the Position Tower 30357 and the lap display of the Control Unit: the same order as the race screen, with its penalties. Only what changed is sent, one word every 0.15 s. ${vi && !vi.words ? 'This Control Unit (hardware 8) ignores these words.' : '[?] Not yet checked on a real tower: whether the Control Unit’s own updates overwrite them. Switch it off if the tower flickers.'}</span></div>
      <ol class="muted"><li>The Control Unit runs the start lights: Start in SlotForge presses START on it, and the race starts when its lights go out. START pressed on the Control Unit starts the race's countdown too.</li>
      <li>Lap times come from the Control Unit's own clock, the same for every car.</li><li>A jump start is reported, but the Control Unit does not say which car: press Start to run the lights again.</li>
      <li>Yellow, Red and Pause send the pace car out (PACE CAR). The Control Unit keeps the power on: under Red and Pause, stop the cars at the track.</li>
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
          note: on ? 'Firmware ' + (vi ? vi.version : '?') : viaBle ? 'Find AppConnect (Bluetooth)' : 'Choose the port of the PC-Unit',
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
    b('cu-find', find);
    b('cu-virtual', useVirtual);
    b('cu-conn', () => (link.connected || link.lost ? close() : connect()));
    box.querySelectorAll<HTMLInputElement>('input[name="cu-link"]').forEach(r => {
      r.onchange = () => void setLink(r.value === 'ble' ? 'ble' : 'cable');
    });
    const towerBox = $('cu-tower') as HTMLInputElement | null;
    if (towerBox)
      towerBox.onchange = async () => {
        await save({ cuOptions: { ...(settings().cuOptions || {}), tower: towerBox.checked } });
        redraw();
      };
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

  // ---- car programming (the Garage's Program car) ----
  // the race the Control Unit is bound to now (bind below): no car is programmed while it counts down, runs, is paused or in review
  let raceCtx: SF.DeviceRaceContext | null = null;
  const RACING = ['countdown', 'running', 'paused', 'review'];
  // why a car cannot be programmed now ('' = it can)
  function programBlocked() {
    if (!link.connected)
      return 'The Control Unit is not connected. Connect it in App Settings › Timing Hardware › Carrera Control Unit first.';
    const vi = link.versionInfo;
    if (vi && !vi.words)
      return `This Control Unit (hardware ${vi.hardware}) ignores the programming words: program the car with the keys of the Control Unit instead.`;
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
    cars: () => 8,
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
    program,
    programBlocked,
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
