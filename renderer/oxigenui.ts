// SlotForge Grid: the Slot.it oXigen dongle as a timing device (devices.ts). Its page in App Settings › Timing Hardware: Connection (Connect
// finds the dongle by itself, Choose it myself lists the ports; disconnect, the virtual dongle, the firmware), Cars (every controller the
// dongle reports, live), Race settings (the pit-lane lap rule, the speeds, laps in a pause) and Monitor (the capture log, behind Diagnostics).
// The link itself is OxigenLink.link (oxigenlink.ts); a race binds it with OxigenLink.bindRace. Remembered: the dongle by its USB numbers
// (oxDevice: it connects by itself at start) and the race options (oxOptions). A lost connection is tried again every 2 seconds (and when a
// USB port is plugged in) until the dongle is back.
const OX_SHOWN = 500; // capture lines shown on the page
const oxu: {
  port: any; // any: the Web Serial port in use (or OxigenSim.asPort())
  good: unknown; // the USB port where the dongle answered last
  name: string;
  message: string;
  busy: boolean;
  userClosed: boolean;
  closes: number; // (Disconnect while ports are tried: no further one)
  racing: number;
  retry: ReturnType<typeof setInterval> | null;
  retryInfo: SF.HwPortInfo | null;
  timer: ReturnType<typeof setInterval> | null;
} = {
  port: null,
  good: null,
  name: '',
  message: '',
  busy: false,
  userClosed: false,
  closes: 0,
  racing: 0,
  retry: null,
  retryInfo: null,
  timer: null
};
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
const oxRefused = new WeakSet<object>(); // (USB ports where no dongle answered: tried last)
const oxOpen = (port: unknown, name: string, virtual: boolean) => oxOpenFirst(port ? [port] : [], name, virtual);
// the first of these ports where a dongle answers. name: what the first port is called
async function oxOpenFirst(ports: any[], name: string, virtual: boolean): Promise<boolean> {
  // any: Web Serial ports or OxigenSim.asPort()
  const L = oxLink();
  if (!ports.length || oxu.busy || L.connected || L.opening) return L.connected;
  oxu.busy = true;
  oxu.userClosed = false;
  oxu.message = '';
  oxRedraw();
  try {
    const o = oxOptions();
    L.rf = o.rfPower; // (R3: the radio power chosen for a shared room goes out after the sync)
    const closes = oxu.closes,
      errors: string[] = [];
    for (const port of ports) {
      const called = port === ports[0] ? name : '';
      const ok = await L.open(port, { name: called, virtual, idle: o.idle, lapTime: o.lapTime });
      oxu.port = port;
      oxu.name = called;
      if (!ok) {
        oxRefused.add(port);
        errors.push(L.error);
        if (closes !== oxu.closes) return false;
        continue;
      }
      oxu.message = L.warning;
      oxRetryStop();
      if (!virtual) {
        oxu.good = port;
        oxRefused.delete(port);
        const i = port.getInfo ? port.getInfo() : {},
          d = oxSettings().oxDevice;
        if (i.usbVendorId !== undefined && (!d || d.vid !== i.usbVendorId || d.pid !== i.usbProductId))
          await oxSave({ oxDevice: { vid: i.usbVendorId, pid: i.usbProductId } });
      }
      return true;
    }
    L.error = Hardware.noneOf(errors, 'the oXigen dongle');
    oxu.message = L.error;
    return false;
  } finally {
    oxu.busy = false;
    oxRedraw();
  }
}
// the USB ports that are plugged in. Never asks anything
async function oxPlugged(): Promise<unknown[]> {
  try {
    return oxSerial() ? await oxSerial().getPorts() : [];
  } catch (_) {
    return [];
  }
}
// the plugged-in ports that can be the remembered dongle (hardware.ts portsFor: a second dongle has the same USB numbers)
async function oxRemembered(info?: SF.HwPortInfo | null) {
  const d = info && info.usbVendorId !== undefined ? { vid: info.usbVendorId, pid: info.usbProductId } : oxSettings().oxDevice;
  return Hardware.portsFor(await oxPlugged(), d, { good: oxu.good, last: oxu.port, refused: oxRefused });
}
// a port that was found, then the others with the same USB numbers
async function oxWithAlike(port: any) {
  // any: a Web Serial port
  if (!port || port.virtual) return port ? [port] : [];
  const i = port.getInfo ? port.getInfo() : {};
  return [...new Set([port, ...Hardware.portsFor(await oxPlugged(), { vid: i.usbVendorId, pid: i.usbProductId }, { refused: oxRefused })])];
}
const oxUsePort = async (port: unknown) => oxOpenFirst(await oxWithAlike(port), '', false); // (Home found it, or the setup guide chose it)
// imaginary cars on a virtual dongle, for this app session only: never remembered, so a race night never runs on it by mistake
const oxUseVirtual = () => oxOpen(OxigenSim.createSim({ cars: 4, drive: true }).asPort(), 'Virtual oXigen dongle (4 imaginary cars)', true);
// at start: the remembered dongle, when the oXigen dongle is the timing hardware in use and it is plugged in. Never asks anything.
async function oxAutoConnect() {
  if (oxLink().connected || Hardware.timingChosen(oxSettings()) !== 'oxigen') return false;
  return oxOpenFirst(await oxRemembered(), '', false);
}
// Connect (the desk's button): the port chosen on the page, else the remembered dongle, else Grid finds it (oxFindConnect)
async function oxConnect() {
  if (oxLink().connected) return true;
  const ports = await oxRemembered();
  if (ports.length) return oxOpenFirst(ports, ports[0] === oxu.port ? oxu.name : '', false);
  if (oxu.port && !(oxu.port as SF.OxigenSimPort).virtual) return oxOpen(oxu.port, oxu.name, false); // (unplugged: the link says so)
  return oxFindConnect();
}
async function oxClose() {
  oxRetryStop();
  oxu.userClosed = true;
  oxu.closes++;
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
// ---- (docs/previews/oxigen-guide-connect.html 1A, 2A) Connect: Grid finds the dongle by itself ----
// The dongle has a USB ID of its own (1FEE:0002), so Connect asks Web Serial for the ports with that ID only and the main process takes the one
// port without a list (serial-pick.ts; several dongles: the list of those); the dongle proves itself by its firmware reply (oxigenlink.ts
// open). The states: looking, connected (the firmware and the controllers that are switched on), nothing found (a checklist, Try again,
// Choose it myself: the list of every port). The setup guide's hardware step draws the card (oxConnectHtml), the device page's Connection
// has the same Connect and Choose it myself (oxConnectionHtml); both follow the dongle by themselves.
const OX_USB = { vendorId: 0x1fee, productId: 0x0002 };
const oxConn = { state: 'idle' as 'idle' | 'looking' | 'none', error: '' };
const OX_CHECK = [
  'Is the blue dongle plugged in? Try another USB port, or without a hub.',
  'Is the Slot.it software (or another race program) still open? Close it.',
  'The yellow dongle (O204a) is not recommended with oXigen 4: use the blue O204b.'
];
/** Connect: the dongle found by its USB ID. Web Serial is asked at once (inside the click). true when the dongle answered */
async function oxFindConnect(o: { pick?: (usb: typeof OX_USB) => Promise<{ port: unknown; name: string } | null> } = {}) {
  const L = oxLink();
  if (L.connected) return true;
  if (oxu.busy || L.opening || oxConn.state === 'looking') return false;
  oxRetryStop();
  oxConn.state = 'looking';
  oxConn.error = '';
  oxu.message = '';
  let ok = false;
  try {
    // (no await before the question: it stays inside the click)
    const asked = o.pick ? o.pick(OX_USB) : typeof PortPicker !== 'undefined' ? PortPicker.request({ usb: OX_USB }) : Promise.resolve(null);
    oxPaintConnect();
    const got = await asked;
    if (got) ok = await oxOpenFirst(await oxWithAlike(got.port), got.name, false);
  } catch (x) {
    if ((x as Error).name !== 'NotFoundError') oxConn.error = String((x as Error).message || x);
  }
  oxConn.state = ok ? 'idle' : 'none';
  if (!ok && !oxConn.error && L.error) oxConn.error = L.error;
  if (!ok) oxu.message = '';
  oxPaintConnect();
  oxRedraw();
  return ok;
}
/** Choose it myself: the list of every port, as before */
async function oxChooseMyself(o: { pick?: () => Promise<{ port: unknown; name: string } | null> } = {}) {
  if (oxu.busy || oxLink().connected) return false;
  let ok = false;
  try {
    const asked = o.pick ? o.pick() : typeof PortPicker !== 'undefined' ? PortPicker.request() : Promise.resolve(null);
    const got = await asked;
    if (!got) {
      oxConn.state = 'none';
      oxConn.error = oxSerial() || o.pick ? 'No port chosen.' : 'COM ports can only be used in the desktop app.';
    } else {
      ok = await oxOpen(got.port, got.name, false);
      oxConn.state = ok ? 'idle' : 'none';
      oxConn.error = ok ? '' : oxLink().error;
    }
  } catch (x) {
    oxConn.state = 'none';
    oxConn.error = 'Could not use the port: ' + String((x as Error).message || x);
  }
  if (!ok) oxu.message = '';
  oxPaintConnect();
  oxRedraw();
  return ok;
}
/** the state line or the nothing-found box of the card and the page */
function oxStatusHtml(busy: boolean) {
  const L = oxLink(),
    can = !!oxSerial();
  return ConnectCard.status({
    attr: 'ox-c',
    on: L.connected,
    busy,
    connected: `Connected: ${L.virtual ? 'the virtual oXigen dongle' : 'oXigen dongle'}${L.version ? ' · firmware ' + esc(L.version.text) : ''}`,
    looking: 'Looking for the oXigen dongle on the USB ports…',
    none: oxConn.state === 'none' ? { title: 'No oXigen dongle found on the USB ports.', error: oxConn.error, checklist: OX_CHECK } : null,
    canTry: can,
    canChoose: can,
    unavailable: can ? '' : 'USB ports can only be used in the desktop app.'
  });
}
/** the controllers that are switched on, as chips (the guide's card, once connected) */
function oxOnChipsHtml() {
  const on = oxLink()
    .cars()
    .filter(r => r.online && r.id > 0);
  return `<div class="cu-chips ox-onchips">${
    on.length
      ? on.map(r => `<span class="cu-chip special"><i class="ox-dot" aria-hidden="true"></i>Controller ${r.id}</span>`).join('') +
        '<span class="muted">switched on · the next step names them</span>'
      : '<span class="muted">No controller is switched on yet. Switch one on: it shows here.</span>'
  }</div>`;
}
/** the setup guide's Connect card (docs/previews/oxigen-guide-connect.html 1A) */
function oxConnectHtml() {
  const L = oxLink(),
    on = L.connected,
    busy = oxu.busy || L.opening || oxConn.state === 'looking',
    can = !!oxSerial();
  const before = [
    'Plug the blue dongle (O204b, firmware 4.13 or later) into a USB port.',
    'Switch at least one controller on: it talks to the dongle by radio.',
    'Close the Slot.it software: only one program can use the dongle.'
  ];
  const acts = on
    ? ''
    : oxConn.state === 'none' && !busy
      ? '<div class="row cu-cacts"><button type="button" class="btn" data-ox-c="virtual">No track at hand: a virtual one</button></div>'
      : `<div class="row cu-cacts"><button type="button" class="btn primary" data-ox-c="connect"${busy || !can ? ' disabled' : ''}>${busy ? 'Looking…' : 'Connect'}</button><button type="button" class="btn" data-ox-c="virtual"${busy ? ' disabled' : ''}>No track at hand: a virtual one</button></div>`;
  return `<div class="cu-connect ox-connect guide" data-ox-connect="guide" data-ss-raw="1"><h3>Connect your oXigen dongle</h3>${
    on || oxConn.state === 'none'
      ? ''
      : `<div class="wz-how ox-before">${before.map((t, i) => `<div><b>${i + 1}</b>${esc(t)}</div>`).join('')}</div>`
  }${oxStatusHtml(busy)}${on ? oxOnChipsHtml() : ''}${acts}${
    on || busy || oxConn.state === 'none'
      ? ''
      : '<p class="muted cu-chint">Grid finds the dongle on the USB ports by itself. It reconnects by itself next time.</p>'
  }</div>`;
}
/** the device page's Connection (2A): Connect finds the dongle, the list of ports behind Choose it myself; the explanation stays */
function oxConnectionHtml() {
  const L = oxLink(),
    can = !!oxSerial(),
    busy = oxu.busy || L.opening || oxConn.state === 'looking',
    on = L.connected,
    where = L.portInfo ? Hardware.describe('serial', L.portInfo) : '',
    dis = (b: boolean) => (b ? ' disabled' : '');
  const button = on
    ? `<button type="button" class="btn" data-ox-c="disconnect"${dis(busy)}>Disconnect</button>`
    : `<button type="button" class="btn primary" data-ox-c="connect"${dis(!can || busy)}>${busy ? 'Looking…' : 'Connect'}</button>`;
  return `<div class="ox-connect" data-ox-connect="page" data-ss-raw="1"><div class="row">${button}
      <button type="button" class="btn" data-ox-c="virtual" title="Imaginary cars on a virtual dongle: for trying oXigen racing without the hardware"${dis(on || busy)}>Use the virtual dongle</button>
      ${on ? '' : `<button type="button" class="wz-link" data-ox-c="myself"${dis(!can || busy)}>Choose it myself</button>`}
      <span class="led${on ? ' on' : ''}" role="img" aria-label="Connection: ${on ? 'connected' : 'not connected'}"></span>
      <span class="muted">${on ? `${esc(where)} is connected${L.version ? ` · dongle firmware ${esc(L.version.text)}` : ''}` : busy ? 'Looking for the oXigen dongle on the USB ports…' : can ? (where ? esc(where) + ' is not connected.' : 'Not connected.') : 'COM ports can only be used in the desktop app.'}</span></div>
    ${!on && !busy && oxConn.state === 'none' ? oxStatusHtml(false) : ''}</div>`;
}
// every Connect card on screen follows the dongle; a click on one: Connect, Try again, Choose it myself, a virtual one, Disconnect
let oxConnectDone: ((ok: boolean) => void) | null = null,
  oxCardTimer: ReturnType<typeof setInterval> | null = null;
function oxPaintConnect() {
  ConnectCard.repaint(
    '[data-ox-connect]',
    el => (el.dataset.oxConnect === 'guide' ? oxConnectHtml() : oxConnectionHtml()),
    el => oxBindConnect(el)
  );
}
/** the clicks of a Connect card; done(ok) after Connect or a virtual one (the guide goes on when it is connected) */
function oxBindConnect(el: HTMLElement | null, done?: (ok: boolean) => void) {
  if (done) oxConnectDone = done;
  if (!el) return;
  // (the guide's card: the controllers that are switched on show as they come)
  if (el.dataset.oxConnect === 'guide' && !oxCardTimer && typeof setInterval !== 'undefined')
    oxCardTimer = setInterval(() => {
      if (typeof document === 'undefined' || !document.querySelector('[data-ox-connect]')) {
        if (oxCardTimer) clearInterval(oxCardTimer);
        oxCardTimer = null;
        return;
      }
      oxPaintConnect();
    }, 1000);
  el.onclick = async ev => {
    const b = (ev.target as Element).closest ? ((ev.target as Element).closest('button[data-ox-c]') as HTMLButtonElement | null) : null;
    if (!b || b.disabled) return;
    const what = b.dataset.oxC;
    let ok = false;
    if (what === 'connect') ok = await oxFindConnect();
    else if (what === 'myself') ok = await oxChooseMyself();
    else if (what === 'virtual') {
      oxConn.state = 'idle';
      ok = await oxUseVirtual();
    } else if (what === 'disconnect') {
      await oxClose();
      oxConn.state = 'idle';
      oxPaintConnect();
      return;
    } else return;
    oxPaintConnect();
    if (oxConnectDone && el.dataset.oxConnect === 'guide') oxConnectDone(ok);
  };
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
  const found = await oxRemembered(oxu.retryInfo),
    // (the port where the dongle answered is still plugged in: it is that one. Otherwise it was plugged in again: any of them can be it)
    ports = found.includes(oxu.good) ? [oxu.good] : found;
  if (!ports.length || !oxu.retry) return false;
  const ok = await oxOpenFirst(ports, ports.length === 1 ? oxu.name : '', false);
  if (ok) {
    oxLink().note('reconnected by itself');
    oxu.message = 'Reconnected to the oXigen dongle. A race that stopped stays stopped: check the track, then resume it.';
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
  oxPaintConnect(); // (the setup guide's Connect card follows the dongle too)
});
if (typeof navigator !== 'undefined' && oxSerial() && oxSerial().addEventListener)
  oxSerial().addEventListener('connect', () => void oxRetryNow());

// ---- the page ----
// a firmware text ("4.15") older than v (416 = 4.16)
const oxOlder = (text: string, v: number) => {
  const m = /^(\d+)\.(\d+)/.exec(String(text || ''));
  return !!m && Number(m[1]) * 100 + Number(m[2]) < v;
};
// (R1, R2, R3) the Dongle section: the firmware of the dongle, the controllers and the cars; restart; the radio power of the controllers
function oxDongleHtml() {
  const L = oxLink(),
    on = L.connected,
    rows = L.cars(),
    o = oxOptions();
  const span = (list: string[]) => {
    const n = (x: string) => Number(x.replace(/^(\d+)\.(\d+).*$/, (_m, a, b) => String(Number(a) * 100 + Number(b)))) || 0,
      v = [...new Set(list.filter(Boolean))].sort((a, b) => n(a) - n(b));
    return v.length ? (v.length === 1 ? v[0] : `${v[0]}–${v[v.length - 1]}`) : '–';
  };
  const ctl = rows.map(r => r.fwController),
    car = rows.map(r => r.fwCar),
    oldCtl = ctl.filter(v => v && oxOlder(v, 416)).length,
    seenCar = car.filter(Boolean).length;
  const tile = (k: string, v: string, sub: string, warn = false) =>
    `<div class="ox-tile${warn ? ' warn' : ''}"><span>${esc(k)}</span><b>${esc(v)}</b><small>${esc(sub)}</small></div>`;
  const tiles = `<div class="ox-tiles">${tile('Dongle', L.version ? L.version.text : '–', L.version ? (oxOlder(L.version.text, 414) ? 'older than 4.14: update it' : 'races (4.13+)') : 'not connected', !!L.version && oxOlder(L.version.text, 414))}${tile('Controllers', span(ctl), rows.length ? (oldCtl ? `${oldCtl} older than 4.16` : 'all 4.16 or later') : 'none reported', oldCtl > 0)}${tile('Cars', span(car), rows.length ? `${seenCar} of ${rows.length} seen` : 'none reported')}</div>`;
  const restart = `<div class="ox-restart"><div><strong>Restart the dongle</strong><small>Use it when laps stop arriving or values look wrong. Grid closes the port, opens it again and starts the dongle as on Connect (STOP, or PAUSE during a race; DTR, the version, the sync, the race state and every limit again). The race keeps its laps.</small></div><button class="btn" id="ox-restart"${on && !oxu.busy ? '' : ' disabled'}>Restart</button></div>
    <div class="ox-restart"><div><strong>Restart the dongle's radio</strong><small>The dongle's own reset, as ChronO2's Reboot Dongle does: for a radio that hangs. During a race the cars are paused first; the dongle is then started again as on Connect and the race keeps its laps.</small></div><button class="btn" id="ox-reboot"${on && !oxu.busy ? '' : ' disabled'}>Restart radio</button></div>`;
  const levels: [number, string, string][] = [
    [3, 'Full', 'SCP-2 0 dBm · SCP-3 +4 dBm'],
    [2, 'Reduced', '−6 dBm · 0 dBm'],
    [1, 'Low', '−12 dBm · −4 dBm'],
    [0, 'Lowest', '−18 dBm · −8 dBm']
  ];
  const radio = `<div class="field"><span class="fu-q">Radio power of the controllers (command 4, all cars)</span><div class="seg ox-radio" role="group" aria-label="Radio power">${levels
    .map(
      ([v, t, d]) =>
        `<button type="button" class="btn${o.rfPower === v ? ' on' : ''}" data-ox-rf="${v}" aria-pressed="${o.rfPower === v}"><b>${t} (${v})</b><small>${d}</small></button>`
    )
    .join(
      ''
    )}</div><span class="muted hint">Leave it at Full. Lower it only when a second oXigen track in the same room picks up these controllers; check every controller still reports after the change.</span></div>`;
  return tiles + restart + radio;
}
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
  // (R1) the controller's and the car's firmware apart (each record carries one of them, b8 bit 7), marked when older than 4.16
  const fw = (v: string, who: string) =>
    v
      ? `${esc(v)}${oxOlder(v, 416) ? ` <span class="ox-old" title="Older than 4.16, which Slot.it's Chrono 4.14.2 asks for: update the ${who} with the Slot.it software">older than 4.16</span>` : ''}`
      : '<span class="muted">not yet seen</span>';
  return `<table class="tbl ox-cars"><thead><tr><th>Controller</th><th>Drives</th><th>Link</th><th>Last seen</th><th>Battery</th><th>On track</th><th>In pit</th><th>Laps</th><th>Last lap</th><th>Controller fw</th><th>Car fw</th></tr></thead><tbody>${rows
    .map(
      r =>
        `<tr data-ox-car="${r.id}"${r.batteryLow || !r.online ? ' class="ox-attn"' : ''}><td><b>${r.id}</b></td><td>${esc(paired(r.id) || (r.id ? 'Not paired' : 'ID 0 cannot be paired'))}</td><td>${r.online ? 'OK' : '<b>Offline</b>'}</td><td>${r.lastSeenAt !== null ? `${((t - r.lastSeenAt) / 1000).toFixed(1)} s ago` : '–'}</td><td>${r.batteryLow ? '<b>Low</b>' : 'OK'}</td><td>${yes(r.onTrack, 'Yes')}</td><td>${yes(r.inPit, 'In pit')}</td><td>${r.laps ?? '–'}</td><td>${oxSecs(r.lastLapMs)}</td><td>${fw(r.fwController, 'controller')}</td><td>${fw(r.fwCar, 'car')}${r.resets ? ` <span class="muted">${r.resets} reset${r.resets === 1 ? '' : 's'}</span>` : ''}${r.glitches ? ` <span class="muted">${r.glitches} doubtful record${r.glitches === 1 ? '' : 's'}</span>` : ''}</td></tr>`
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
    busy = oxu.busy || L.opening,
    on = L.connected;
  const dis = (b: boolean) => (b ? ' disabled' : '');
  const connectionBody = `${oxConnectionHtml()}
    <p id="ox-msg" class="muted" role="status">${esc(oxu.message)}</p>
    <ol class="muted"><li>Plug the blue oXigen dongle (firmware 4.13 or later) into a USB port and switch at least one controller on.</li><li>Press <em>Connect</em>: Grid finds the dongle by itself. It is remembered and connects by itself next time.</li><li>Close the Slot.it software and other race programs first: only one program can use the dongle.</li></ol>`;
  const carsBody = `<div id="ox-cars">${oxCarsHtml()}</div><p class="muted">Drives: the car of the grid this controller drives: controller 1 is Car 1, controller 2 Car 2, and so on. In a race, a practice or a qualifying, Home shows every controller that is switched on under <em>On the track</em>, where you name its driver. In heats, pair a controller on a car's line on Home. Laps come from the lap total the car counts. A controller that sends nothing for 15 seconds is offline.</p>`;
  const sel = (id: string, cur: string, list: [string, string][]) =>
    `<select id="${id}">${list.map(([v, t]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const pct = (v: number) => Math.round((v / 255) * 100);
  const raceBody = `<div class="interface-fields">
      <div class="field"><label for="ox-max">Maximum speed while racing (0-255)</label><input type="number" id="ox-max" min="0" max="255" step="1" value="${o.maxSpeed}"><span class="muted hint">${pct(o.maxSpeed)} % · 255 is no limit</span></div>
      <div class="field"><label for="ox-pause">Laps driven while the race is paused</label>${sel('ox-pause', o.pauseLaps, [
        ['drop', 'Do not count them'],
        ['count', 'Add them when the race resumes']
      ])}</div>
      <div class="field"><label for="ox-idle">When no race is on</label>${sel('ox-idle', o.idle, [
        ['stop', 'The cars are stopped'],
        ['free', 'Free driving (laps are not counted)']
      ])}</div></div>
    <p class="muted">Grid controls the cars: Start runs them, a pause or a red flag stops them where they are, a yellow flag slows them to the pace speed of the race setup, and the end of the race stops them. If the dongle is unplugged during a race, the cars keep the last state they were sent: stop them at the track.</p>`;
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
    pills: ['Slot.it oXigen 4', 'USB · 1FEE:0002', 'Up to 20 cars per track'],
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
        note: on ? 'Connected' : 'Connect the dongle',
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
      {
        id: 'dongle',
        title: 'Dongle',
        icon: '⚙',
        note: 'Firmware, restart, radio power',
        open: false,
        body: `<div id="ox-dongle">${oxDongleHtml()}</div>`
      },
      {
        id: 'race',
        title: 'Race settings',
        icon: '⚑',
        note: 'The maximum speed, pauses, and when no race is on. The pace under yellow is in the race setup, the pit-lane laps are in the track',
        open: false,
        body: raceBody
      },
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
    const dg = $('ox-dongle'),
      dh = oxDongleHtml();
    if (dg && dg.dataset.html !== dh) {
      dg.dataset.html = dh;
      dg.innerHTML = dh;
    }
    logShow();
  }, 500);
  oxSpeedBind($);
  oxBindConnect(box.querySelector<HTMLElement>('[data-ox-connect="page"]'));
  // (R2 A, R3) the Dongle section: restart with the documented start-up; the radio power (sent at once, and after every connect and start)
  const dongle = $('ox-dongle');
  if (dongle)
    dongle.addEventListener('click', async (ev: MouseEvent) => {
      const b = (ev.target as Element).closest('button') as HTMLButtonElement | null;
      if (!b || b.disabled) return;
      if (b.id === 'ox-restart' || b.id === 'ox-reboot') {
        const radio = b.id === 'ox-reboot';
        oxu.busy = true;
        oxu.message = radio ? "Restarting the dongle's radio…" : 'Restarting the dongle…';
        oxRedraw();
        try {
          const ok = radio ? await oxLink().reboot() : await oxLink().restart();
          oxu.message = ok
            ? 'The dongle was restarted. The laps go on from before.'
            : oxLink().error || 'The dongle could not be restarted.';
        } finally {
          oxu.busy = false;
          oxRedraw();
        }
      } else if (b.dataset.oxRf !== undefined) {
        const v = Number(b.dataset.oxRf);
        oxLink().globalCommand('rfPower', v);
        opt({ rfPower: v });
      }
    });
  const opt = (patch: SF.OxigenOptions) => {
    const next = OxigenLink.options({ ...oxOptions(), ...patch });
    void oxSave({ oxOptions: next }).then(() => {
      // (no race: the idle state goes to the dongle at once; in a race the race sends its own state)
      if (!oxu.racing && oxLink().connected) oxLink().setState({ race: next.idle === 'free' ? 'free' : 'stop' });
      oxRedraw();
    });
  };
  const num = (v: string, d: number) => (v === '' ? d : Math.max(0, Math.min(255, Math.round(Number(v)) || 0)));
  $('ox-max').onchange = (e: Event) => opt({ maxSpeed: num((e.target as HTMLInputElement).value, 255) });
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

const oxFacts = (): typeof DeviceFactsLib => (typeof DeviceFacts !== 'undefined' ? DeviceFacts : require!('./devicefacts.js'));
Devices.register({
  id: 'oxigen',
  name: 'oXigen dongle',
  sub: 'Slot.it oXigen · up to 20 cars per track',
  short: 'an oXigen dongle',
  what: 'Slot.it oXigen dongle: the cars count their laps and send them by radio; Grid controls the race',
  key: 'oxDevice',
  usb: [{ vid: 0x1fee, pid: 0x0002, likely: true, name: 'Slot.it oXigen dongle' }],
  icon: (size: number) => HwDesk.ICON.oxigen(size),
  diag: ['monitor'],
  facts: (setup?: Record<string, unknown> | null) => oxFacts().LIST.oxigen({ setup, options: oxSettings().oxOptions }), // (devicefacts.ts: the list)
  connected: () => oxLink().connected,
  connect: () => oxConnect(),
  close: () => oxClose(),
  usePort: (port: unknown) => oxUsePort(port),
  useVirtual: () => oxUseVirtual(),
  autoConnect: () => oxAutoConnect(),
  onStatus: (cb: () => void) => oxLink().onStatus(() => cb()),
  renderPage: (box: HTMLElement) => oxRender(box),
  // the most cars one dongle races on one track (Slot.it: 40 cars on 2 tracks with 2 dongles); any controller ID 1-39 is still taken
  cars: () => 20,
  // (Home "On the track", ontrack.ts) a race of single cars has a car slot for every controller ID: Car N is controller N. Heats and the other
  // sessions with a Home of their own keep the track's lanes ("Cars that race at once" is a limit in both)
  grid: (onTrack?: boolean) => (onTrack ? 39 : 0),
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
        onTrack: r.onTrack,
        firmware: r.firmware
      })),
  // a button of a controller (track call, link, reset) or a controller switched on: the controller says its ID
  onPress: (cb: (address: number) => void) =>
    oxLink().on((e: SF.OxigenEvent) => {
      if (e.id > 0 && ['trackcall', 'link', 'reset', 'online'].includes(e.type)) cb(e.id);
    }),
  // (Home "On the track") a button of a controller: the round button, an arrow or the track call; its card lights up
  onButton: (cb: (address: number) => void) =>
    oxLink().on((e: SF.OxigenEvent) => {
      if (e.id > 0 && ['round', 'trackcall', 'lane-up', 'lane-down', 'lanes-both', 'link'].includes(e.type)) cb(e.id);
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
      rules: b.rules, // (the race rules on Race Control: what they do now, and its actions)
      act: b.act,
      off() {
        if (!done) oxu.racing--;
        done = true;
        b.off();
      }
    };
  }
});
// (tests/oxigenconnect.test.ts) the Connect card in Node, with the page's globals stood in
if (typeof module !== 'undefined')
  module.exports = {
    OX_USB,
    connectHtml: oxConnectHtml,
    connectionHtml: oxConnectionHtml,
    findConnect: oxFindConnect,
    chooseMyself: oxChooseMyself,
    useVirtual: oxUseVirtual,
    close: oxClose,
    link: oxLink,
    get connectState() {
      return { ...oxConn };
    }
  };
