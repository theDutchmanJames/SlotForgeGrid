// SlotForge Grid: the Slot.it oXigen dongle as a timing device (devices.ts). Its page in App Settings › Timing Hardware: Connection (find the
// dongle's COM port, connect and disconnect, the virtual dongle, the firmware), Cars (every controller the dongle reports, live), Race settings
// (the pit-lane lap rule, the speeds, laps in a pause) and Monitor (the capture log, behind Diagnostics). The link itself is OxigenLink.link
// (oxigenlink.ts); a race binds it with OxigenLink.bindRace. Remembered: the dongle by its USB numbers (oxDevice: it connects by itself at start)
// and the race options (oxOptions). A lost connection is tried again every 2 seconds (and when a USB port is plugged in) until the dongle is back.
const OX_SHOWN = 500; // capture lines shown on the page
const oxu: {
  port: any; // any: the Web Serial port in use (or OxigenSim.asPort())
  name: string;
  message: string;
  busy: boolean;
  userClosed: boolean;
  racing: number;
  retry: ReturnType<typeof setInterval> | null;
  retryInfo: SF.HwPortInfo | null;
  timer: ReturnType<typeof setInterval> | null;
} = { port: null, name: '', message: '', busy: false, userClosed: false, racing: 0, retry: null, retryInfo: null, timer: null };
const oxLink = () => OxigenLink.link;
const oxSettings = (): SF.Settings => (typeof state !== 'undefined' && state.settings) || {};
const oxOptions = () => OxigenLink.options(oxSettings().oxOptions);
const oxSave = (patch: Partial<SF.Settings>) =>
  api.setSettings(patch).then(
    (s: SF.Settings) => {
      state.settings = s;
    },
    () => {}
  );
const oxSerial = (): any => (typeof navigator !== 'undefined' ? (navigator as any).serial : null); // any: Web Serial (not in the DOM types yet); any: the same
const oxRedraw = () => {
  const b = typeof document !== 'undefined' ? document.getElementById('ox-page') : null;
  if (b && b.parentElement) oxRender(b.parentElement);
};

// ---- connecting ----
async function oxOpen(port: any, name: string, virtual: boolean) {
  // any: a Web Serial port or OxigenSim.asPort()
  const L = oxLink();
  if (!port || oxu.busy || L.connected || L.opening) return L.connected;
  oxu.busy = true;
  oxu.userClosed = false;
  oxu.message = '';
  oxRedraw();
  try {
    const o = oxOptions(),
      ok = await L.open(port, { name, virtual, idle: o.idle, lapTime: o.lapTime });
    oxu.port = port;
    oxu.name = name;
    oxu.message = ok ? L.warning : L.error;
    if (ok) oxRetryStop();
    if (ok && !virtual) {
      const i = port.getInfo ? port.getInfo() : {};
      if (i.usbVendorId !== undefined) {
        const d = oxSettings().oxDevice;
        if (!d || d.vid !== i.usbVendorId || d.pid !== i.usbProductId)
          await oxSave({ oxDevice: { vid: i.usbVendorId, pid: i.usbProductId } });
      }
    }
    return ok;
  } finally {
    oxu.busy = false;
    oxRedraw();
  }
}
// the remembered dongle, if it is plugged in (by its USB numbers)
async function oxRemembered(info?: SF.HwPortInfo | null) {
  const serial = oxSerial(),
    d = info && info.usbVendorId !== undefined ? { vid: info.usbVendorId, pid: info.usbProductId } : oxSettings().oxDevice;
  if (!serial || !d) return null;
  try {
    const ports = await serial.getPorts();
    return (
      ports.find((p: any) => {
        // any: a Web Serial port
        const i = p.getInfo ? p.getInfo() : {};
        return i.usbVendorId === d.vid && (d.pid === undefined || i.usbProductId === d.pid);
      }) || null
    );
  } catch (_) {
    return null;
  }
}
const oxUsePort = (port: any) => oxOpen(port, '', false); // any: a Web Serial port (Home found it, or the setup guide chose it)
// imaginary cars on a virtual dongle, for this app session only: never remembered, so a race night never runs on it by mistake
const oxUseVirtual = () => oxOpen(OxigenSim.createSim({ cars: 4 }).asPort(), 'Virtual oXigen dongle (4 imaginary cars)', true);
// at start: the remembered dongle, when the oXigen dongle is the timing hardware in use and it is plugged in. Never asks anything.
async function oxAutoConnect() {
  if (oxLink().connected || Hardware.timingChosen(oxSettings()) !== 'oxigen') return false;
  const port = await oxRemembered();
  return port ? oxUsePort(port) : false;
}
// Connect: the port chosen on the page, else the remembered dongle
async function oxConnect() {
  if (oxLink().connected) return true;
  const port = oxu.port && !(oxu.port as SF.OxigenSimPort).virtual ? oxu.port : await oxRemembered();
  return port ? oxOpen(port, oxu.port === port ? oxu.name : '', false) : false;
}
async function oxClose() {
  oxRetryStop();
  oxu.userClosed = true;
  oxu.busy = true;
  oxRedraw();
  try {
    await oxLink().close();
    oxu.message = '';
  } finally {
    oxu.busy = false;
    oxRedraw();
  }
}
async function oxFind() {
  if (oxu.busy || oxLink().connected) return;
  try {
    const got = await PortPicker.request();
    if (!got) {
      oxu.message = oxSerial() ? 'No port chosen.' : 'COM ports can only be used in the desktop app.';
      return oxRedraw();
    }
    await oxOpen(got.port, got.name, false);
  } catch (x) {
    oxu.message = 'Could not find a port: ' + (x as Error).message;
    oxRedraw();
  }
}
// ---- reconnecting by itself after a lost connection (a cable, a hub): every 2 s and when a USB port is plugged in ----
function oxRetryStop() {
  if (oxu.retry) clearInterval(oxu.retry);
  oxu.retry = null;
}
async function oxRetryNow() {
  if (!oxu.retry) return false;
  if (oxLink().connected || Hardware.timingChosen(oxSettings()) !== 'oxigen') {
    oxRetryStop();
    return false;
  }
  if (oxu.busy || oxLink().opening) return false;
  const port = await oxRemembered(oxu.retryInfo);
  if (!port || !oxu.retry) return false;
  const ok = await oxOpen(port, oxu.name, false);
  if (ok) {
    oxLink().note('reconnected by itself');
    oxu.message = 'Reconnected to the oXigen dongle. A race that stopped stays stopped: check the track, then restart it.';
    oxRedraw();
  }
  return ok;
}
oxLink().onStatus((on: boolean) => {
  if (!on && !oxu.userClosed && oxu.port && !(oxu.port as SF.OxigenSimPort).virtual && !oxu.retry) {
    oxu.retryInfo = oxLink().portInfo;
    oxu.retry = setInterval(() => void oxRetryNow(), 2000);
    oxu.message =
      'The connection to the oXigen dongle was lost. The cars keep the last state they were sent. It reconnects by itself when the dongle is back.';
  }
  oxRedraw();
});
if (typeof navigator !== 'undefined' && oxSerial() && oxSerial().addEventListener)
  oxSerial().addEventListener('connect', () => void oxRetryNow());

// ---- the page ----
const oxSecs = (ms: number | null) => (ms === null || ms === undefined ? '–' : (ms / 1000).toFixed(3));
function oxCarsHtml() {
  const L = oxLink(),
    rows = L.cars();
  if (!L.connected && !rows.length) return '<p class="muted">Connect the dongle to see the controllers.</p>';
  if (!rows.length)
    return '<p class="muted">No controller yet. Switch a controller on: the dongle only reports controllers that are powered.</p>';
  const t = performance.now(),
    yes = (b: boolean, word: string) => (b ? esc(word) : '–'),
    paired = (id: string | number) => (typeof Pairing !== 'undefined' ? Pairing.pairedText(oxSettings(), 'oxigen', Number(id)) : '');
  return `<table class="tbl ox-cars"><thead><tr><th>Controller</th><th>Drives</th><th>Link</th><th>Last seen</th><th>Battery</th><th>On track</th><th>In pit</th><th>Laps</th><th>Last lap</th><th>Firmware</th></tr></thead><tbody>${rows
    .map(
      r =>
        `<tr data-ox-car="${r.id}"${r.batteryLow || !r.online ? ' class="ox-attn"' : ''}><td><b>${r.id}</b></td><td>${esc(paired(r.id) || (r.id ? 'Not paired' : 'ID 0 cannot be paired'))}</td><td>${r.online ? 'OK' : '<b>Offline</b>'}</td><td>${r.lastSeenAt !== null ? `${((t - r.lastSeenAt) / 1000).toFixed(1)} s ago` : '–'}</td><td>${r.batteryLow ? '<b>Low</b>' : 'OK'}</td><td>${yes(r.onTrack, 'Yes')}</td><td>${yes(r.inPit, 'In pit')}</td><td>${r.laps ?? '–'}</td><td>${oxSecs(r.lastLapMs)}</td><td>${esc(r.firmware || '–')}${r.resets ? ` <span class="muted">${r.resets} reset${r.resets === 1 ? '' : 's'}</span>` : ''}${r.glitches ? ` <span class="muted">${r.glitches} doubtful record${r.glitches === 1 ? '' : 's'}</span>` : ''}</td></tr>`
    )
    .join('')}</tbody></table>`;
}
const oxStats = () => {
  const L = oxLink(),
    f = L.framerStats();
  return L.connected
    ? `Received ${L.bytesIn} byte(s): ${L.records} record(s), ${f.resyncs} byte(s) skipped to find a record. Sent ${L.framesOut} frame(s).`
    : L.lines.length
      ? 'Not connected. The log of the last connection is kept until you clear it.'
      : '';
};
// ---- (SlotForge Grid, oXigen speed: R13 and O8) free driving now, and the driver levels ----
// R13: "Let the cars drive" (free race, 0F FF) and "Stop the cars" while no race is on, beside the When no race is on setting (ChronO2's power
// switch). O8: the top speed and minimum speed of each driver level (Kid, Rookie, Club, Pro), kept in App Settings (ccLevelTable).
function oxSpeedHtml(on: boolean) {
  const L = oxLink(),
    free = on && L.tx.race === 'free',
    dis = !on || oxu.racing > 0,
    lv = CarControl.levelTable(oxSettings() as Record<string, unknown>);
  const freeBlock = `<div class="ox-free${free ? ' on' : ''}"><div><strong>${free ? 'The cars can drive' : 'No race is on'}</strong><small class="muted">${
    oxu.racing
      ? 'A race is on: the race controls the cars.'
      : free
        ? 'Free driving: laps are not counted. Stop the cars before you leave the track.'
        : 'The cars are stopped. Let them drive to bring them back to the pits after a session (laps are not counted).'
  }</small></div><div class="row"><button class="btn${free ? '' : ' primary'}" id="ox-drive"${dis || free ? ' disabled' : ''}>Let the cars drive</button><button class="btn${free ? ' primary' : ''}" id="ox-halt"${dis || !free ? ' disabled' : ''}>Stop the cars</button></div></div>`;
  const levels = `<table class="mini ox-levels"><thead><tr><th>Level</th><th class="n">Top speed (%)</th><th class="n">Minimum speed (%)</th></tr></thead><tbody>${lv
    .map(
      l =>
        `<tr><td><b>${esc(l.name)}</b></td><td class="n"><input type="number" min="10" max="100" step="1" value="${l.pct}" data-ox-level="${l.key}" data-k="pct" aria-label="${esc(l.name)}: top speed"></td><td class="n"><input type="number" min="0" max="50" step="1" value="${l.min}" data-ox-level="${l.key}" data-k="min" aria-label="${esc(l.name)}: minimum speed"></td></tr>`
    )
    .join(
      ''
    )}</tbody></table><p class="muted">A driver's level is set on the driver's record and can be changed for one race on Home. It caps the car when the race setup uses the drivers' levels (Car control). A minimum speed keeps a child's car rolling when the trigger is let go too early (command 3).</p>`;
  return freeBlock + levels;
}
function oxSpeedBind($: (id: string) => any) {
  // any: the page's controls
  const drive = $('ox-drive'),
    halt = $('ox-halt');
  if (drive)
    drive.onclick = () => {
      if (oxu.racing || !oxLink().connected) return;
      oxLink().setState({ race: 'free' });
      oxLink().note('free driving: the cars can drive (Let the cars drive)');
      oxRedraw();
    };
  if (halt)
    halt.onclick = () => {
      if (oxu.racing || !oxLink().connected) return;
      oxLink().setState({ race: 'stop' });
      oxLink().note('the cars are stopped (Stop the cars)');
      oxRedraw();
    };
  document.querySelectorAll<HTMLInputElement>('[data-ox-level]').forEach(inp => {
    inp.onchange = () => {
      const key = inp.dataset.oxLevel || '',
        k = inp.dataset.k === 'min' ? 'min' : 'pct',
        table = { ...((oxSettings().ccLevelTable as Record<string, Record<string, number>>) || {}) };
      table[key] = { ...(table[key] || {}), [k]: Number(inp.value) };
      void oxSave({ ccLevelTable: table }).then(oxRedraw);
    };
  });
}
function oxRender(box: HTMLElement) {
  const L = oxLink(),
    o = oxOptions(),
    can = !!oxSerial(),
    busy = oxu.busy || L.opening,
    on = L.connected;
  const dis = (b: boolean) => (b ? ' disabled' : '');
  const where = L.portInfo ? Hardware.describe('serial', L.portInfo) : '';
  const connectionBody = `<div class="row"><button class="btn primary" id="ox-find"${dis(!can || on || busy)}>Find the dongle (COM port)</button>
      <button class="btn" id="ox-virtual" title="Imaginary cars on a virtual dongle: for trying oXigen racing without the hardware"${dis(on || busy)}>Use the virtual dongle</button>
      <button class="btn${on ? '' : ' primary'}" id="ox-conn"${dis(busy || (!on && !oxu.port && !oxSettings().oxDevice))}>${busy ? 'Please wait…' : on ? 'Disconnect' : 'Connect'}</button>
      <span class="led${on ? ' on' : ''}" role="img" aria-label="Connection: ${on ? 'connected' : 'not connected'}"></span>
      <span class="muted">${on ? `${esc(where)} is connected${L.version ? ` · dongle firmware ${esc(L.version.text)}` : ''}` : can ? (where ? esc(where) + ' is not connected.' : 'No port chosen.') : 'COM ports can only be used in the desktop app.'}</span></div>
    <p id="ox-msg" class="muted" role="status">${esc(oxu.message)}</p>
    <ol class="muted"><li>Plug the blue oXigen dongle (firmware 4.13 or later) into a USB port and switch at least one controller on.</li><li>Press <em>Find the dongle</em> and choose its port (USB 1FEE:0002). It is remembered and connects by itself next time.</li><li>Close the Slot.it software and other race programs first: only one program can use the dongle.</li></ol>`;
  const carsBody = `<div id="ox-cars">${oxCarsHtml()}</div><p class="muted">Drives: the car of the grid this controller drives. Pair a controller on Home: press <em>Pair</em> on a car's row, then a button on the controller. Without a pairing, controller 1 drives Car 1, controller 2 Car 2, and so on. Laps come from the lap total the car counts. A controller that sends nothing for 15 seconds is offline.</p>`;
  const sel = (id: string, cur: string, list: [string, string][]) =>
    `<select id="${id}">${list.map(([v, t]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const pct = (v: number) => Math.round((v / 255) * 100);
  const raceBody = `<div class="interface-fields">
      <div class="field"><label for="ox-pit">Laps in the pit lane</label>${sel('ox-pit', o.pit, [
        ['entry', 'Count at the pit entry'],
        ['exit', 'Count at the pit exit (not yet checked on hardware)'],
        ['none', 'Do not count']
      ])}</div>
      <div class="field"><label for="ox-max">Maximum speed while racing (0-255)</label><input type="number" id="ox-max" min="0" max="255" step="1" value="${o.maxSpeed}"><span class="muted hint">${pct(o.maxSpeed)} % · 255 is no limit</span></div>
      <div class="field"><label for="ox-pace">Maximum speed under a yellow flag (0-255)</label><input type="number" id="ox-pace" min="0" max="255" step="1" value="${o.paceSpeed}"><span class="muted hint">${pct(o.paceSpeed)} %</span></div>
      <div class="field"><label for="ox-pause">Laps driven while the race is paused</label>${sel('ox-pause', o.pauseLaps, [
        ['drop', 'Do not count them (the race screen says how many)'],
        ['count', 'Add them when the race resumes']
      ])}</div>
      <div class="field"><label for="ox-idle">When no race is on</label>${sel('ox-idle', o.idle, [
        ['stop', 'The cars are stopped'],
        ['free', 'Free driving (laps are not counted)']
      ])}</div></div>
    <p class="muted">Grid controls the cars: Start runs them, a pause or a red flag stops them where they are, a yellow flag limits their speed, and the end of the race stops them. If the dongle is unplugged during a race, the cars keep the last state they were sent: stop them at the track.</p>`;
  const monitorBody = `<div class="row"><label>Note for the log <input type="text" id="ox-note" maxlength="200"${dis(!on)}></label><button class="btn" id="ox-addnote"${dis(!on)}>Add note</button>
      <button class="btn" id="ox-copy">Copy log</button><button class="btn primary" id="ox-save">Save log</button><button class="btn" id="ox-clear">Clear</button></div>
    <p id="ox-stats" class="muted" role="status">${esc(oxStats())}</p>
    <pre id="ox-log" class="hwlog tm-log" tabindex="0" aria-label="Data to and from the dongle"></pre>
    <p class="muted">-> is a frame to the dongle, <- data from it. The page shows the last ${OX_SHOWN} lines; Save log keeps up to 20000.</p>`;
  box.innerHTML = `<div id="ox-page">${HardwarePage.html({
    key: 'oxigen',
    title: 'oXigen dongle',
    icon: '◉',
    eyebrow: 'Timing device',
    pills: ['Slot.it oXigen 4', 'USB · 1FEE:0002', 'Up to 39 cars'],
    connected: on,
    status: on ? 'Connected' + (L.version ? ' · firmware ' + L.version.text : '') : busy ? 'Connecting' : 'Not connected',
    railTitle: 'Connect and race',
    description:
      '<strong>The Slot.it oXigen dongle counts the laps and Grid controls the cars.</strong> Each car counts its own laps and sends them by radio with its controller ID; the race tells the cars to run, stop, slow down under a yellow flag, and stop at the end.',
    helpTitle: 'Safe by default',
    help: 'The cars are stopped whenever no race is running, and the dongle is told to stop before it is disconnected or the app closes.',
    sections: [
      {
        id: 'connection',
        title: 'Connection',
        icon: '⌁',
        note: on ? 'Connected' : 'Find the dongle',
        ready: on,
        open: true,
        body: connectionBody
      },
      {
        id: 'cars',
        title: 'Controllers',
        icon: '◉',
        note: 'Every controller, live: battery, link, which car it drives',
        ready: on && L.cars().length > 0,
        open: true,
        body: carsBody
      },
      { id: 'race', title: 'Race settings', icon: '⚑', note: 'Pit lane, speeds, pauses', open: false, body: raceBody },
      {
        id: 'speed',
        title: 'Free driving and driver levels',
        icon: '⏵',
        note: 'Let the cars drive now; Kid, Rookie, Club and Pro',
        open: false,
        body: oxSpeedHtml(on)
      },
      { id: 'monitor', title: 'Monitor', icon: '≋', note: 'The data to and from the dongle', ready: on, body: monitorBody }
    ],
    footer: '<p class="muted">The dongle and the race settings are saved automatically.</p>'
  })}</div>`;
  HardwarePage.bind(box, 'oxigen');
  const $ = (id: string) => document.getElementById(id) as any; // any: the page's controls (buttons, inputs and selects)
  const logShow = () => {
    const l = $('ox-log');
    if (!l) return;
    const text = L.lines.slice(-OX_SHOWN).join('\n');
    if (l.textContent !== text) {
      l.textContent = text;
      l.scrollTop = l.scrollHeight;
    }
  };
  logShow();
  // the cars, the log and the counters follow the dongle while the page is on screen
  if (oxu.timer) clearInterval(oxu.timer);
  oxu.timer = setInterval(() => {
    if (!box.isConnected || !$('ox-page')) {
      if (oxu.timer) clearInterval(oxu.timer);
      oxu.timer = null;
      return;
    }
    const cars = $('ox-cars'),
      html = oxCarsHtml();
    if (cars && cars.innerHTML !== html) cars.innerHTML = html;
    const st = $('ox-stats');
    if (st) st.textContent = oxStats();
    logShow();
  }, 500);
  oxSpeedBind($);
  $('ox-find').onclick = () => void oxFind();
  $('ox-virtual').onclick = () => void oxUseVirtual();
  $('ox-conn').onclick = async () => {
    if (oxLink().connected) return oxClose();
    if (!(await oxConnect()) && !oxu.message) {
      oxu.message = 'The remembered dongle is not plugged in. Plug it in, or use Find the dongle.';
      oxRedraw();
    }
  };
  const opt = (patch: SF.OxigenOptions) => {
    const next = OxigenLink.options({ ...oxOptions(), ...patch });
    void oxSave({ oxOptions: next }).then(() => {
      // (no race: the idle state goes to the dongle at once; in a race the race sends its own state)
      if (!oxu.racing && oxLink().connected) oxLink().setState({ race: next.idle === 'free' ? 'free' : 'stop', pit: next.pit });
      oxRedraw();
    });
  };
  const num = (v: string, d: number) => (v === '' ? d : Math.max(0, Math.min(255, Math.round(Number(v)) || 0)));
  $('ox-pit').onchange = (e: Event) => opt({ pit: (e.target as HTMLSelectElement).value as SF.OxigenPitRule });
  $('ox-max').onchange = (e: Event) => opt({ maxSpeed: num((e.target as HTMLInputElement).value, 255) });
  $('ox-pace').onchange = (e: Event) => opt({ paceSpeed: num((e.target as HTMLInputElement).value, 128) });
  $('ox-pause').onchange = (e: Event) => opt({ pauseLaps: (e.target as HTMLSelectElement).value === 'count' ? 'count' : 'drop' });
  $('ox-idle').onchange = (e: Event) => opt({ idle: (e.target as HTMLSelectElement).value === 'free' ? 'free' : 'stop' });
  const addNote = () => {
    const f = $('ox-note'),
      t = String((f && f.value) || '').trim();
    if (!oxLink().connected || !t) return;
    oxLink().note(t);
    f.value = '';
    logShow();
  };
  $('ox-addnote').onclick = addNote;
  $('ox-note').onkeydown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addNote();
    }
  };
  const text = () => oxLink().captureText({ version: Hardware.appVersion(typeof navigator !== 'undefined' ? navigator.userAgent : '') });
  $('ox-clear').onclick = () => {
    oxLink().clearLog();
    oxLink().note('log cleared');
    logShow();
  };
  $('ox-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(text());
      oxu.message = 'Copied.';
    } catch (x) {
      oxu.message = 'Could not copy: ' + (x as Error).message;
    }
    const m = $('ox-msg');
    if (m) m.textContent = oxu.message;
  };
  $('ox-save').onclick = () => {
    const a = document.createElement('a'),
      url = URL.createObjectURL(new Blob([text()], { type: 'text/plain' }));
    a.href = url;
    a.download = Hardware.captureFileName('oxigen-dongle');
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
}

Devices.register({
  id: 'oxigen',
  name: 'oXigen dongle',
  sub: 'Slot.it oXigen · up to 39 cars',
  short: 'an oXigen dongle',
  what: 'Slot.it oXigen dongle: the cars count their laps and send them by radio; Grid controls the race',
  key: 'oxDevice',
  usb: [{ vid: 0x1fee, pid: 0x0002, likely: true, name: 'Slot.it oXigen dongle' }],
  icon: (size: number) => HwDesk.ICON.oxigen(size),
  diag: ['monitor'],
  deslots: true, // (the cars say when they leave the slot: race.ts deviceDeslots)
  connected: () => oxLink().connected,
  connect: () => oxConnect(),
  close: () => oxClose(),
  usePort: (port: unknown) => oxUsePort(port),
  useVirtual: () => oxUseVirtual(),
  autoConnect: () => oxAutoConnect(),
  onStatus: (cb: () => void) => oxLink().onStatus(() => cb()),
  renderPage: (box: HTMLElement) => oxRender(box),
  cars: () => 39,
  // (pairing.ts) controller IDs 1-39; ID 0 is never paired (the dongle drops commands to it)
  pairing: { min: 1, max: 39, drivers: 39, word: 'Controller', press: true },
  controllers: () =>
    oxLink()
      .cars()
      .map(r => ({
        address: r.id,
        online: r.online,
        lastSeenAt: r.lastSeenAt,
        batteryLow: r.batteryLow,
        laps: r.laps,
        lastLapMs: r.lastLapMs,
        inPit: r.inPit,
        firmware: r.firmware
      })),
  // a button of a controller (track call, link, reset) or a controller switched on: the controller says its ID
  onPress: (cb: (address: number) => void) =>
    oxLink().on((e: SF.OxigenEvent) => {
      if (e.id > 0 && ['trackcall', 'link', 'reset', 'online'].includes(e.type)) cb(e.id);
    }),
  simPress: (id: number) => {
    const sim = oxu.port && (oxu.port as SF.OxigenSimPort).virtual ? (oxu.port as SF.OxigenSimPort).sim : null;
    if (!sim || !oxLink().connected) return false;
    sim.trackCall(id);
    return true;
  },
  info: () => ({ version: oxLink().version ? oxLink().version!.text : '', virtual: !!oxLink().virtual }),
  bind(ctx: SF.DeviceRaceContext) {
    const b = OxigenLink.bindRace(oxLink(), ctx, () => oxSettings().oxOptions);
    oxu.racing++;
    let done = false;
    return {
      sync: b.sync,
      power: b.power,
      ready: b.ready,
      carControl: b.carControl,
      off() {
        if (!done) oxu.racing--;
        done = true;
        b.off();
      }
    };
  }
});
