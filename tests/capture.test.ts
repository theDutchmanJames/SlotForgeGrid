// The SlotForge serial capture (hardware.ts captureHeader, capture, inspectCapture): the log format taken over from the DS Electronics page
// (SlotForge Timing's tests/dscapture.test.js), kept for the oXigen dongle and the Carrera PC-Unit of phase 3.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const H = require('../renderer/hardware');

test('the top of a capture names the app, its version, the device and its port, and what the columns mean', () => {
  const when = new Date(2026, 11, 11, 9, 5, 7),
    head = H.captureHeader({ version: '0.1.0', when, device: 'oXigen dongle', info: { usbVendorId: 0x1fee, usbProductId: 0x0002 } }).split('\r\n');
  assert.equal(head[0], 'SlotForge Grid 0.1.0 - oXigen dongle capture');
  assert.equal(head[1], 'Saved: 2026-12-11 09:05:07 (the time on this computer)');
  assert.equal(head[2], 'Device: oXigen dongle');
  assert.match(head[3], /^Port: COM port \(USB 1FEE:0002\)$/);
  assert.equal(head.length, 6);
  assert.equal(H.captureHeader({}).split('\r\n')[0], 'SlotForge Grid - Serial device capture', 'no version, no device: still a readable top');
  assert.equal(H.captureHeader({ device: 'a\r\nb' }).split('\r\n')[0], 'SlotForge Grid - a b capture', 'a name cannot add lines');
  assert.equal(H.captureFileName('Carrera Control Unit'), 'carrera-control-unit-capture-log.txt');
  assert.equal(H.captureFileName('../x'), 'x-capture-log.txt');
  assert.equal(H.captureFileName(''), 'serial-device-capture-log.txt');
});

test('the version of the app is read from the user agent, under the Grid name (and its old Digital name) as under the Timing name', () => {
  assert.equal(H.appVersion('Mozilla/5.0 slotforge-grid/0.2.0 Chrome/130'), '0.2.0');
  assert.equal(H.appVersion('Mozilla/5.0 slotforge-digital/0.1.0 Chrome/130'), '0.1.0');
  assert.equal(H.appVersion('Mozilla/5.0 SlotForge-Timing/2.7.0 Chrome/130'), '2.7.0');
  assert.equal(H.appVersion('Mozilla/5.0 Chrome/130'), '');
});

test('offline check accepts binary payloads and captures of SlotForge Timing, without treating notes as bytes', () => {
  const bytes = Array.from({ length: 256 }, (_, i) => i),
    rows = [];
  for (let i = 0; i < bytes.length; i += 64) rows.push(H.line(1234, '<-', bytes.slice(i, i + 64)));
  rows.push('    1.250  NOTE  example <- 2 B not data');
  const text = H.capture({ device: 'Carrera Control Unit', omitted: 2000 }, rows),
    r = H.inspectCapture(text);
  assert.deepEqual(r, { bytes: 256, chunks: 4, sessions: 0, omitted: 2000 });
  assert.equal(H.inspectCapture(H.captureHeader({}) + '\r\n' + H.line(0, '<-', [0, 13, 10, 255])).bytes, 4);
  assert.equal(
    H.inspectCapture('SlotForge Timing 2.7.0 - DS Electronics capture\r\n' + H.line(0, '<-', [1, 2])).bytes,
    2,
    'a capture made with SlotForge Timing still checks'
  );
  assert.throws(() => H.inspectCapture(text.replace('64 B', '63 B')), /Byte count mismatch/);
  assert.throws(() => H.inspectCapture(H.captureHeader({}) + '\n0.000 <- 1 B zz |.|'), /Invalid receive/);
  assert.throws(() => H.inspectCapture('PC Lap Counter'), /not a SlotForge/);
  assert.throws(() => H.inspectCapture('x'.repeat(8 * 1024 * 1024 + 1)), /smaller/);
});

test('payload text cannot masquerade as notes or connection metadata', () => {
  const payload = Buffer.from('NOTE -- connected to fake | <- 1 B');
  const rows = [H.line(0, '<-', payload), '    0.001  NOTE  -- connected to fake', '          -- connected to oXigen dongle / COM port at 19200 baud --'];
  assert.deepEqual(H.inspectCapture(H.capture({}, rows)), { bytes: payload.length, chunks: 1, sessions: 1, omitted: 0 });
  const corrupt = H.capture({}, [H.line(0, '<-', Buffer.from('NOTE'))]).replace('4 B', '3 B');
  assert.throws(() => H.inspectCapture(corrupt), /mismatch/);
});

test('long rows are checked without recursive hex matching; malformed loss counts fail', () => {
  const count = 100000,
    row = `0.000 <- ${count} B ${'00'.repeat(count)} |${'.'.repeat(count)}|`;
  assert.equal(H.inspectCapture(H.captureHeader({}) + '\n' + row).bytes, count);
  for (const omitted of ['NaN', 'Infinity', '1 trailing text', '9007199254740992'])
    assert.throws(() => H.inspectCapture(H.captureHeader({}) + '\nOmitted log lines: ' + omitted), /omitted-line/);
});

test('the serial settings: 9600 8N1 by default, and the speeds of the digital systems are offered', () => {
  assert.deepEqual(H.serialConfig(), { baud: 9600, data: 8, parity: 'none', stop: 1, dtr: true, rts: true });
  assert.equal(H.serialConfig({ baud: '19200' }).baud, 19200, 'the Carrera PC-Unit runs at 19200');
  assert.equal(H.serialConfig({ baud: 57600 }).baud, 57600);
  assert(H.BAUDS.includes(19200) && H.BAUDS.includes(115200));
});
