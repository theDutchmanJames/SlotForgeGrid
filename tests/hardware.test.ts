const H = require('../renderer/hardware.js');
let fails = 0; const ok = (n: string, c: boolean) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fails++; };
ok('hex', H.hex([0, 15, 255]) === '00 0f ff');
ok('ascii shows dots for unprintable bytes', H.ascii([72, 105, 0, 10]) === 'Hi..');
ok('a log line has time, direction, size, hex and text', H.line(1234, '<-', [65, 66], 'report 1').includes('1.234  <-    2 B  41 42  report 1  |AB|'));
ok('parseHex: spaced, joined, 0x style', H.parseHex('01 0a FF').join() === '1,10,255' && H.parseHex('010aff').join() === '1,10,255' && H.parseHex('0x01, 0x0A').join() === '1,10');
ok('parseHex: rubbish is refused', H.parseHex('xyz') === null && H.parseHex('') === null && H.parseHex('abc') === null);
ok('describe a device', H.describe('serial', { usbVendorId: 0x0403, usbProductId: 0x6001 }) === 'COM port (USB 0403:6001)' && H.describe('hid', { vendorId: 1, productId: 2, productName: 'TM' }).includes('TM (0001:0002)'));
// ---- serial devices ----
ok('the speeds to choose from go up, and include 9600 and the speeds of old serial devices', H.BAUDS.every((b: number, i: number, a: number[]) => i === 0 || b > a[i - 1]) && H.BAUDS.includes(9600) && H.BAUDS.includes(1200) && H.BAUDS.includes(115200));
ok('serial settings: 9600 baud, 8 data bits, no parity, 1 stop bit, DTR and RTS on when nothing is said', JSON.stringify(H.serialConfig()) === '{"baud":9600,"data":8,"parity":"none","stop":1,"dtr":true,"rts":true}' && JSON.stringify(H.serialConfig({})) === JSON.stringify(H.serialConfig(null)));
ok('...values from a selection list (they are text) are understood', JSON.stringify(H.serialConfig({ baud: '19200', data: '7', parity: 'odd', stop: '2' })) === '{"baud":19200,"data":7,"parity":"odd","stop":2,"dtr":true,"rts":true}');
ok('...DTR and RTS are off only when they are exactly false', H.serialConfig({ dtr: false }).dtr === false && H.serialConfig({ rts: false }).rts === false && ['', 0, null, undefined, 'no'].every(v => H.serialConfig({ dtr: v, rts: v }).dtr === true && H.serialConfig({ dtr: v, rts: v }).rts === true));
ok('...anything unusual falls back to the standard value', JSON.stringify(H.serialConfig({ baud: 12345, data: 9, parity: 'mark', stop: 3 })) === JSON.stringify(H.serialConfig()) && H.serialConfig({ baud: 'fast' }).baud === 9600 && H.serialConfig({ baud: -9600 }).baud === 9600);
ok('the version of the app is read from the user agent of the window (Electron puts it there), also with the name written differently', H.appVersion('Mozilla/5.0 SlotForge-Timing/0.66.0 Chrome/130.0 Electron/33.0.0 Safari/537.36') === '0.66.0' && H.appVersion('x slotforge-timing/1.2.3 y') === '1.2.3' && H.appVersion('SlotForge Timing/10.20.30') === '10.20.30');
ok('...and nothing is made up when it is not there', ['Mozilla/5.0 Chrome/130 Safari/537.36', '', undefined, null, 'SlotForge-Timing/x.y.z', 'other-app/1.2.3'].every(v => H.appVersion(v) === ''));
// ---- 1.39.0: which timing hardware is in use (one at a time) ----
{ const c = H.timingChosen;
  ok('the only choice is None (SlotForge Grid: the oXigen and Carrera links come in phase 3)', H.TIMING.map((t: string[]) => t[0]).join() === 'none' && H.TIMING.every((t: string[]) => typeof t[1] === 'string' && t[1]));
  ok('a choice that was made is the answer', c({ timingHw: 'none' }) === 'none');
  ok('before anything was chosen it is None (SlotForge Grid: no Trackmate default), whatever an old install remembered', c({}) === 'none' && c(undefined) === 'none' && c({ abVirtual: true }) === 'none' && c({ tmDevice: { vid: 1 } }) === 'none');
  ok('...retired analogue hardware is None, and a value that is not one of the choices is ignored', ['trackmate', 'arduino', 'mega', 'parallel', 'plugin', 'ds', 'phidget', 'unsupported', ''].every(v => c({ timingHw: v }) === 'none'));
}
// ---- the ports that can be a remembered USB device: the one that answered, the last one, the rest, the refused ones last ----
{
  const port = (vid: number, pid: number) => ({ getInfo: () => ({ usbVendorId: vid, usbProductId: pid }) });
  const a = port(0x0403, 0x6001),
    b = port(0x0403, 0x6001),
    c = port(0x0403, 0x6001),
    other = port(0x1fee, 0x0002),
    gone = port(0x0403, 0x6001),
    d = { vid: 0x0403, pid: 0x6001 },
    all = [a, other, b, c];
  const order = (o?: object) =>
    H.portsFor(all, d, o)
      .map((p: unknown) => all.indexOf(p as typeof a))
      .join();
  ok('every port with the same USB numbers can be it, and no other', order() === '0,2,3');
  ok('the port that answered comes first, one that did not answer last', order({ good: c, refused: new WeakSet([a]) }) === '3,2,0');
  ok('the one that answered stays first after a failed try', order({ good: a, last: b, refused: new WeakSet([a, b]) }) === '0,3,2');
  ok('an unplugged port is left out; the last one used may be of another kind', order({ good: gone, last: other }) === '1,0,2,3');
  ok('nothing remembered or nothing plugged in: no port', H.portsFor(all, null).length === 0 && H.portsFor(null, d).length === 0);
  ok('one port failed: its own reason', H.noneOf(['Silent.'], 'the dongle') === 'Silent.');
  ok(
    'two failed: that both were tried',
    H.noneOf(['Silent.', 'Silent.'], 'the dongle') === 'Silent. Grid tried 2 USB devices of the same kind, and none answered as the dongle.'
  );
}
console.log(fails ? fails + ' FAILED' : 'hardware: all PASSED'); process.exit(fails ? 1 : 0);
