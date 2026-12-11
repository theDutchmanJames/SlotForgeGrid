// Timing hardware connection (used by the DS Electronics page; SlotForge Digital adds the oXigen and Carrera links): it connects to a USB device and shows exactly what the device sends,
// so the data format can be worked out. Works with a COM port (Web Serial) or a USB HID device (WebHID); Electron provides both.
const HardwareLib = (function (root: any) {
  // any: the page's global object (window), given Hardware below
  const hex = (bytes: ArrayLike<number>) => Array.from<number, string>(bytes, b => b.toString(16).padStart(2, '0')).join(' ');
  const ascii = (bytes: ArrayLike<number>) =>
    Array.from<number, string>(bytes, b => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
  const hex4 = (n?: number | null) => (n === undefined || n === null ? '----' : Number(n).toString(16).padStart(4, '0').toUpperCase());
  // one line of the log: seconds since the connection, direction, byte count, hex and text
  const line = (ms: number, dir: string, bytes: ArrayLike<number>, note?: string) =>
    `${(ms / 1000).toFixed(3).padStart(9)}  ${dir}  ${String(bytes.length).padStart(3)} B  ${hex(bytes)}${note ? '  ' + note : ''}  |${ascii(bytes)}|`;
  // "A5 0d 10" or "a50d10" or "0xA5, 0x0D" -> bytes; null when it is not hex
  function parseHex(text: string) {
    const t = String(text || '')
      .replace(/0x/gi, ' ')
      .replace(/[,;]/g, ' ')
      .trim();
    if (!t) return null;
    const parts = /\s/.test(t) ? t.split(/\s+/) : t.length % 2 ? null : t.match(/../g);
    if (!parts) return null;
    if (!parts.every(p => /^[0-9a-f]{1,2}$/i.test(p))) return null;
    return Uint8Array.from(parts.map(p => parseInt(p, 16)));
  }
  const describe = (kind: string, info: SF.HwPortInfo | null | undefined) =>
    kind === 'serial'
      ? `${info && info.portName ? String(info.portName).slice(0, 80) : 'COM port'}${info && info.usbVendorId !== undefined ? ` (USB ${hex4(info.usbVendorId)}:${hex4(info.usbProductId)})` : ''}`
      : `USB HID ${info && info.productName ? info.productName + ' ' : ''}(${hex4(info && info.vendorId)}:${hex4(info && info.productId)})`;
  // a command line for a serial device: its text and a line feed, as bytes
  const cmd = (text: string) => Uint8Array.from(Array.from(text + '\n', c => c.charCodeAt(0)));
  // ---- serial devices (SlotForge Digital: the oXigen dongle and the Carrera PC-Unit come in phase 3) ----
  const BAUDS = [300, 1200, 2400, 4800, 9600, 19200, 38400, 56000, 57600, 115200];
  // Offline integrity check for our own text captures. Serial reads are chunks, not packets.
  // Preserve every byte, including zeroes; never interpret these as race events.
  function inspectCapture(text: string) {
    if (typeof text !== 'string' || text.length > 8 * 1024 * 1024) throw Error('Choose a SlotForge capture smaller than 8 MB.');
    const rows = text.replace(/^\uFEFF/, '').split(/\r?\n/);
    if (!/^SlotForge (?:Timing|Digital)(?: [\d.]+)? - .{1,80} capture$/.test(rows[0]))
      throw Error('This is not a SlotForge capture. Logs of other programs use a different format.');
    let bytes = 0,
      chunks = 0,
      sessions = 0,
      omitted = 0;
    rows.forEach((row, i) => {
      if (/^\s*-- connected to /.test(row)) sessions++;
      if (row.startsWith('Omitted log lines:')) {
        const count = /^Omitted log lines: (\d+)$/.exec(row);
        if (!count || !Number.isSafeInteger(Number(count[1]))) throw Error(`Invalid omitted-line count on line ${i + 1}.`);
        omitted = Number(count[1]);
      }
      // Classify by the line prefix, never by words inside the received payload.
      if (!/^\s*\S+\s+<-/.test(row)) return;
      const m = /^\s*(\d+\.\d+)\s+<-\s+(\d+) B\s+([^|]+)\|[^\r\n]*\|$/i.exec(row);
      if (!m) throw Error(`Invalid receive data on line ${i + 1}.`);
      const pairs = m[3].trim().split(/\s+/);
      if (!pairs.every(p => p.length % 2 === 0 && /^[\da-f]+$/i.test(p))) throw Error(`Invalid receive data on line ${i + 1}.`);
      const length = pairs.reduce((n, p) => n + p.length / 2, 0);
      if (length !== Number(m[2])) throw Error(`Byte count mismatch on line ${i + 1}.`);
      bytes += length;
      chunks++;
    });
    return { bytes, chunks, sessions, omitted };
  }
  // The serial settings of a connection. Anything that is not one of the usual choices becomes 9600 baud, 8 data bits, no parity, 1 stop bit, and DTR and RTS are on unless switched off.
  const serialConfig: (o?: SF.SerialConfigInput | null) => SF.SerialConfig = o => {
    o = o || {};
    const pick = <T>(v: unknown, list: T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
    return {
      baud: pick(Number(o.baud), BAUDS, 9600),
      data: pick(Number(o.data), [7, 8], 8),
      parity: pick(o.parity, ['none', 'even', 'odd'], 'none'),
      stop: pick(Number(o.stop), [1, 2], 1),
      dtr: o.dtr !== false,
      rts: o.rts !== false
    };
  };
  const two = (n: number) => String(n).padStart(2, '0');
  const stamp = (d: Date) =>
    `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
  // the top of a saved capture (the generic "SlotForge serial capture", taken over from the DS Electronics page): what it was made with, so the
  // person reading it needs to be told nothing else
  const deviceName = (o: SF.CaptureInfo) =>
    String(o.device || '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, 80);
  const captureHeader = (o: SF.CaptureInfo | null | undefined) => {
    o = o || {};
    return [
      `SlotForge Digital${o.version ? ' ' + o.version : ''} - ${deviceName(o) || 'Serial device'} capture`,
      `Saved: ${o.when instanceof Date && !isNaN(o.when as unknown as number) ? stamp(o.when) : '?'} (the time on this computer)`,
      `Device: ${deviceName(o) || 'not chosen'}`,
      `Port: ${o.info ? describe('serial', o.info) : 'no port chosen'}`,
      'Each line: seconds since connecting, <- for data from the device, the number of bytes, the bytes in hex, then the same bytes as text between | |.',
      'LINES = the state of the control lines (CTS, DSR, DCD, RI) when it changed. NOTE = a remark typed by the person making the capture. "-- connected ... --" lines say which serial settings were used.'
    ].join('\r\n');
  };
  // the version of this app, from the user agent of the window (Electron puts the name and version of the app in it); '' when it is not there
  const appVersion = (ua?: string | null) => {
    const m = /slotforge[-\s]?(?:timing|digital)\/(\d+\.\d+\.\d+)/i.exec(String(ua || ''));
    return m ? m[1] : '';
  };
  const capture = (o: SF.CaptureInfo | null | undefined, lines: string[] | null | undefined) => {
    const c = o?.cfg && serialConfig(o.cfg);
    return (
      captureHeader(o) +
      (c
        ? `\r\nMost recent connection opened at: ${c.baud} baud, ${c.data} data bits, ${c.parity} parity, ${c.stop} stop bit(s), DTR ${c.dtr ? 'on' : 'off'}, RTS ${c.rts ? 'on' : 'off'}`
        : '') +
      `\r\nOmitted log lines: ${Math.max(0, Number(o?.omitted) || 0)}\r\nHeader identifies the most recent connection; each connection line identifies its model and serial settings. Receive chunks are not protocol packets.\r\n\r\n` +
      (lines || []).join('\r\n') +
      '\r\n'
    );
  };
  const captureFileName = (device?: string) =>
    `${
      String(device || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'serial-device'
    }-capture-log.txt`;

  // Which lane each sensor (A, B...) counts for: a list where item n is the lane (0-based) of sensor n. Anything missing or wrong falls back to "sensor n = lane n".
  function laneMap(saved: unknown, count = 8) {
    const out = Array.from({ length: count }, (_, i) => i),
      seen = new Set();
    if (Array.isArray(saved) && saved.length) {
      const ok =
        saved.slice(0, count).every(v => Number.isInteger(v) && v >= 0 && v < count) &&
        new Set(saved.slice(0, count)).size === Math.min(saved.length, count);
      if (ok)
        saved.slice(0, count).forEach((v, i) => {
          out[i] = v;
        });
    }
    out.forEach(v => seen.add(v));
    if (seen.size !== count) return Array.from({ length: count }, (_, i) => i);
    return out;
  }
  // give sensor `sensor` the lane `lane`; the sensor that had that lane gets the lane this one had (so no lane is ever used twice)
  function swapLane(map: number[], sensor: number, lane: number) {
    const m = map.slice(),
      other = m.indexOf(lane);
    if (other >= 0 && other !== sensor) m[other] = m[sensor];
    m[sensor] = lane;
    return m;
  }

  // ---- which timing hardware the app uses: one at a time ----
  // The setting timingHw is the choice. Before anything was chosen it is None (SlotForge Digital: no analogue Trackmate default).
  const TIMING = [['none', 'None (keys or simulated cars)']];
  // (SlotForge Digital: the analogue timing hardware is retired one by one; a saved choice of one of them means no hardware)
  const RETIRED = ['phidget', 'mega', 'parallel', 'plugin', 'trackmate', 'arduino', 'ds'];
  const timingChosen = (s: SF.Settings | null | undefined) => {
    s = s || {};
    // Removed hardware must not silently select another connected interface.
    if (RETIRED.includes(s.timingHw as string)) return 'none';
    if (TIMING.some(t => t[0] === s.timingHw)) return s.timingHw as string;
    return 'none';
  };

  const api = {
    TIMING,
    timingChosen,
    laneMap,
    swapLane,
    cmd,
    hex,
    ascii,
    hex4,
    line,
    parseHex,
    describe,
    inspectCapture,
    BAUDS,
    serialConfig,
    appVersion,
    captureHeader,
    capture,
    captureFileName
  };
  root.Hardware = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Hardware: typeof HardwareLib;
