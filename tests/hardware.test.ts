const H = require('../renderer/hardware.js');
let fails = 0; const ok = (n: string, c: boolean) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fails++; };
ok('hex', H.hex([0, 15, 255]) === '00 0f ff');
ok('ascii shows dots for unprintable bytes', H.ascii([72, 105, 0, 10]) === 'Hi..');
ok('a log line has time, direction, size, hex and text', H.line(1234, '<-', [65, 66], 'report 1').includes('1.234  <-    2 B  41 42  report 1  |AB|'));
ok('parseHex: spaced, joined, 0x style', H.parseHex('01 0a FF').join() === '1,10,255' && H.parseHex('010aff').join() === '1,10,255' && H.parseHex('0x01, 0x0A').join() === '1,10');
ok('parseHex: rubbish is refused', H.parseHex('xyz') === null && H.parseHex('') === null && H.parseHex('abc') === null);
ok('describe a device', H.describe('serial', { usbVendorId: 0x0403, usbProductId: 0x6001 }) === 'COM port (USB 0403:6001)' && H.describe('hid', { vendorId: 1, productId: 2, productName: 'TM' }).includes('TM (0001:0002)'));
// ---- DS Electronics (listening version) ----
ok('DS capture models include the original variants and DS-0045', H.DS_TYPES.map((t: string[]) => t[1]).join() === 'DS-030,DS-200,DS-200b,DS-300,DS-300 RC,DS-0045' && new Set(H.DS_TYPES.map((t: string[]) => t[0])).size === 6 && H.DS_TYPES.every((t: string[]) => /^[a-z0-9]+$/.test(t[0])));
ok('a model id gives its name, anything else gives nothing', H.dsTypeName('ds300') === 'DS-300' && H.dsTypeName('ds300rc') === 'DS-300 RC' && ['', 'ds999', undefined, null, 'constructor', '__proto__'].every(v => H.dsTypeName(v) === ''));
ok('the speeds to choose from go up, and include 9600 and the speeds of old serial devices', H.BAUDS.every((b: number, i: number, a: number[]) => i === 0 || b > a[i - 1]) && H.BAUDS.includes(9600) && H.BAUDS.includes(1200) && H.BAUDS.includes(115200));
ok('serial settings: 9600 baud, 8 data bits, no parity, 1 stop bit, DTR and RTS on when nothing is said', JSON.stringify(H.serialConfig()) === '{"baud":9600,"data":8,"parity":"none","stop":1,"dtr":true,"rts":true}' && JSON.stringify(H.serialConfig({})) === JSON.stringify(H.serialConfig(null)));
ok('...values from a selection list (they are text) are understood', JSON.stringify(H.serialConfig({ baud: '19200', data: '7', parity: 'odd', stop: '2' })) === '{"baud":19200,"data":7,"parity":"odd","stop":2,"dtr":true,"rts":true}');
ok('...DTR and RTS are off only when they are exactly false', H.serialConfig({ dtr: false }).dtr === false && H.serialConfig({ rts: false }).rts === false && ['', 0, null, undefined, 'no'].every(v => H.serialConfig({ dtr: v, rts: v }).dtr === true && H.serialConfig({ dtr: v, rts: v }).rts === true));
ok('...anything unusual falls back to the standard value', JSON.stringify(H.serialConfig({ baud: 12345, data: 9, parity: 'mark', stop: 3 })) === JSON.stringify(H.serialConfig()) && H.serialConfig({ baud: 'fast' }).baud === 9600 && H.serialConfig({ baud: -9600 }).baud === 9600);
ok('the version of the app is read from the user agent of the window (Electron puts it there), also with the name written differently', H.appVersion('Mozilla/5.0 SlotForge-Timing/0.66.0 Chrome/130.0 Electron/33.0.0 Safari/537.36') === '0.66.0' && H.appVersion('x slotforge-timing/1.2.3 y') === '1.2.3' && H.appVersion('SlotForge Timing/10.20.30') === '10.20.30');
ok('...and nothing is made up when it is not there', ['Mozilla/5.0 Chrome/130 Safari/537.36', '', undefined, null, 'SlotForge-Timing/x.y.z', 'other-app/1.2.3'].every(v => H.appVersion(v) === ''));
{
  const when = new Date(2026, 9, 13, 0, 5, 9), info = { usbVendorId: 0x0403, usbProductId: 0x6001 }, head = H.dsHeader({ version: '0.66.0', when, type: 'ds300', info }).split('\r\n');
  ok('the top of a capture says the app and version, the time it was saved (on this computer), the model and the port', head[0] === 'SlotForge Timing 0.66.0 - DS Electronics capture' && head[1] === 'Saved: 2026-10-13 00:05:09 (the time on this computer)' && head[2] === 'Unit: DS-300' && head[3] === 'Port: COM port (USB 0403:6001)');
  ok('...then explains the columns and the kinds of line, so the person reading it needs to be told nothing else', head.length === 6 && /seconds since connecting/.test(head[4]) && /<-/.test(head[4]) && /hex/.test(head[4]) && /LINES/.test(head[5]) && /NOTE/.test(head[5]) && /connected/.test(head[5]));
  ok('...without a known version the line has no version (and no question mark), without a model or port it says so', H.dsHeader({ when, type: 'ds300', info }).split('\r\n')[0] === 'SlotForge Timing - DS Electronics capture' && /Unit: not chosen/.test(H.dsHeader({ when })) && /Port: no port chosen/.test(H.dsHeader({ when })) && /Saved: \?/.test(H.dsHeader({})) && /Saved: \?/.test(H.dsHeader({ when: new Date('x') })) && H.dsHeader().includes('Unit: not chosen'));
  ok('...a model that does not exist is not named', /Unit: not chosen/.test(H.dsHeader({ type: 'ds999', when })) && !H.dsHeader({ type: '<b>', when }).includes('<b>'));
  const text = H.dsCapture({ version: '0.66.0', when, type: 'ds200b', info }, ['  1.000  <-    1 B  41  |A|', '          -- note --']);
  ok('a saved capture is the top, an empty line, the log lines, all with Windows line ends, and ends with a line end', text.startsWith(H.dsHeader({ version: '0.66.0', when, type: 'ds200b', info })) && text.includes('Omitted log lines: 0') && text.includes('  1.000  <-    1 B  41  |A|\r\n          -- note --') && text.endsWith('-- note --\r\n') && !/[^\r]\n/.test(text));
  ok('...an empty log still gives a readable file', H.dsCapture({ when }, []).endsWith('\r\n\r\n') && H.dsCapture({ when }).includes('DS Electronics capture'));
}
ok('the file name has the model in it, and nothing else can get in', H.dsFileName('ds200b') === 'ds-electronics-ds200b-log.txt' && H.dsFileName('ds300rc') === 'ds-electronics-ds300rc-log.txt' && ['', undefined, '../../x', 'ds999', 'ds300/..'].every(v => H.dsFileName(v) === 'ds-electronics-unit-log.txt'));
// ---- 1.39.0: which timing hardware is in use (one at a time) ----
{ const c = H.timingChosen;
  ok('the choices are None and DS, in this order', H.TIMING.map((t: string[]) => t[0]).join() === 'none,ds' && H.TIMING.every((t: string[]) => typeof t[1] === 'string' && t[1]));
  ok('a choice that was made is the answer', c({ timingHw: 'none' }) === 'none' && c({ timingHw: 'ds' }) === 'ds');
  ok('before anything was chosen it is None (SlotForge Digital: no Trackmate default), whatever an old install remembered', c({}) === 'none' && c(undefined) === 'none' && c({ abVirtual: true }) === 'none' && c({ tmDevice: { vid: 1 } }) === 'none');
  ok('...retired analogue hardware is None, and a value that is not one of the choices is ignored', ['trackmate', 'arduino', 'mega', 'parallel', 'plugin', 'phidget', 'unsupported', ''].every(v => c({ timingHw: v }) === 'none'));
  ok('the lane map moved here from the Trackmate: a saved map is checked, a swap keeps every lane once', H.laneMap([1, 0], 2).join() === '1,0' && H.laneMap([1, 1], 2).join() === '0,1' && H.swapLane([0, 1, 2], 0, 2).join() === '2,1,0');
}
console.log(fails ? fails + ' FAILED' : 'hardware: all PASSED'); process.exit(fails ? 1 : 0);
