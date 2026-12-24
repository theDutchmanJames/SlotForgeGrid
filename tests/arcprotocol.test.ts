'use strict';
// Scalextric Pro (ARC Pro): the protocol (renderer/arcprotocol.ts). The Command frame and its guards (state 5, a firmware update, and the power bit
// 0x40 can never be built), the notifications with tolerant lengths and 10 ms ticks, the car ID, the model and the name checks.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../renderer/arcprotocol.js');

test('UUIDs use the Bluetooth base form', () => {
  assert.equal(P.fullUuid(0x3b0a), '00003b0a-0000-1000-8000-00805f9b34fb');
  assert.deepEqual(P.OPTIONAL_SERVICES, [0x3b08, 0xff00, 0x180a]);
});

test('command frame layout: state, power x6, rumble x6, brake x6 = 0, KERS', () => {
  const f = P.encodeCommand({
    state: P.STATE.racing,
    cars: [
      P.car(63, { kers: true }),
      P.car(32, { rumble: 0x80 }),
      P.car(0),
      P.car(16, { appDriven: true }),
      P.car(63),
      P.car(63, { kers: true })
    ]
  });
  assert.equal(f.length, 20);
  assert.equal(P.toHex(f), '03 3f 20 00 90 3f 3f 00 80 00 00 00 00 00 00 00 00 00 00 21');
});

test('the ready-made frames', () => {
  assert.equal(P.toHex(P.Frames.safeReady()), '01 ' + '00 '.repeat(18) + '00');
  assert.deepEqual(Array.from(P.Frames.holdAll()), [3, ...Array(19).fill(0)]);
  assert.deepEqual(Array.from(P.Frames.pause()), [4, ...Array(19).fill(0)]);
  assert.deepEqual(Array.from(P.Frames.off()), Array(20).fill(0));
});

test('state 5 (a firmware update) can never be encoded or read back', () => {
  for (const bad of [5, 6, 255, -1, 1.5, '3', null, undefined]) {
    assert.throws(() => P.encodeCommand({ state: bad, cars: P.allCars(0) }), P.ArcProtocolError, String(bad));
  }
  assert.throws(() => P.decodeCommand(P.fromHex('05' + '00'.repeat(19))), P.ArcProtocolError);
  assert.equal(P.isState(5), false);
  assert.equal(Object.values(P.STATE).includes(5), false, 'no named state is 5');
  // every frame the module can build, whatever is asked: byte 0 is never 5
  for (const s of Object.values(P.STATE))
    for (let p = 0; p <= 63; p += 9) assert.notEqual(P.encodeCommand({ state: s, cars: P.allCars(p) })[0], 5);
});

test('power must be 0..63; bit 0x40 can never be produced', () => {
  assert.throws(() => P.encodeCommand({ state: 3, cars: [P.car(64), ...P.allCars(63).slice(1)] }), P.ArcProtocolError);
  assert.throws(() => P.encodeCommand({ state: 3, cars: [P.car(0x40 | 3), ...P.allCars(63).slice(1)] }), P.ArcProtocolError);
  assert.throws(() => P.encodeCommand({ state: 3, cars: [P.car(-1), ...P.allCars(63).slice(1)] }), P.ArcProtocolError);
  assert.throws(() => P.decodeCommand(P.fromHex('03 7f' + '3f'.repeat(5) + '00'.repeat(13))), /0x40/);
  for (let p = 0; p <= 63; p++)
    for (const appDriven of [false, true]) {
      const f = P.encodeCommand({ state: 3, cars: Array.from({ length: 6 }, () => P.car(p, { appDriven })) });
      for (let i = 1; i <= 6; i++) assert.equal(f[i] & 0x40, 0);
    }
});

test('a command has exactly six cars and round-trips', () => {
  assert.throws(() => P.encodeCommand({ state: 3, cars: P.allCars(63).slice(0, 5) }), P.ArcProtocolError);
  const frame = { state: P.STATE.racing, cars: [P.car(10, { appDriven: true, rumble: 5, kers: true }), ...P.allCars(40).slice(1)] };
  assert.deepEqual(P.decodeCommand(P.encodeCommand(frame)), frame);
});

test('throttle: bits, 10 ms timestamp, mode, versions', () => {
  // seq 7; car 1 full + brake; car 2 20 + lane change; ts 5408 ticks (54.08 s); digital + car 2 double tap; base 0x18, Bluetooth 0x1a
  const p = P.decodeThrottle(P.fromHex('07 7f 94 00 00 00 00 20 15 00 00 09 18 1a 13 13 ff ff ff ff'));
  assert.equal(p.sequence, 7);
  assert.deepEqual(p.cars[0], { level: 63, brake: true, laneChange: false, doubleTap: false });
  assert.deepEqual(p.cars[1], { level: 20, brake: false, laneChange: true, doubleTap: true });
  assert.equal(p.timestampTicks, 5408);
  assert.equal(P.ticksToMs(p.timestampTicks), 54080);
  assert.equal(p.digital, true);
  assert.deepEqual(p.controllerVersions, [0x13, 0x13, null, null, null, null]);
  assert.equal(P.versionText(p.baseVersion), '2.6');
  assert.equal(P.versionText(p.picVersion), '2.4');
  assert.throws(() => P.decodeThrottle(new Uint8Array(19)), P.ArcProtocolError);
  assert.equal(P.decodeThrottle(new Uint8Array(24)).digital, false, 'longer is fine');
});

test('slot: 18 or 20 bytes, little-endian ticks, car 1..6', () => {
  const body = '2a 03 10 27 00 00 00 00 00 00 2c 27 00 00 00 00 00 00';
  for (const hex of [body, body + ' 00 00']) {
    const p = P.decodeSlot(P.fromHex(hex));
    assert.equal(p.car, 3);
    assert.deepEqual(p.finishTicks, [10000, 0]);
    assert.deepEqual(p.sensor2Ticks, [10028, 0]);
  }
  assert.throws(() => P.decodeSlot(P.fromHex(body.slice(0, -3))), P.ArcProtocolError);
  assert.throws(() => P.decodeSlot(P.fromHex('00 07' + ' 00'.repeat(16))), /out of range/);
});

test('track: 7 or 20 bytes, the fault flag', () => {
  const t = P.decodeTrack(P.fromHex('01 00 01 e8 03 00 00'));
  assert.equal(t.fault, true);
  assert.deepEqual(t.status, [0, 1]);
  assert.equal(t.faultTicks, 1000);
  assert.equal(P.decodeTrack(P.fromHex('01 00 00 00 00 00 00' + ' 00'.repeat(13))).fault, false);
  assert.throws(() => P.decodeTrack(new Uint8Array(6)), P.ArcProtocolError);
});

test('car ID: 0..6 only, one byte', () => {
  assert.deepEqual(Array.from(P.encodeCarId(3)), [3]);
  assert.deepEqual(Array.from(P.encodeCarId(0)), [0]);
  assert.throws(() => P.encodeCarId(7), P.ArcProtocolError);
  assert.throws(() => P.encodeCarId(1.5), P.ArcProtocolError);
});

test('model and name checks: the ARC Pro only, never the update mode', () => {
  assert.equal(P.modelOf('Scalextric ARC PRO'), 'pro');
  assert.equal(P.modelOf('Scalexric ARC ONE'), 'one');
  assert.equal(P.modelOf('Scalextric ARC AIR'), 'air');
  assert.equal(P.isConnectableName('Scalextric ARC  '), true);
  assert.equal(P.isConnectableName('DfuArcBL'), false);
  assert.equal(P.isConnectableName('Control_Unit'), false);
  assert.equal(P.isConnectableName(undefined), false);
});

test('a car’s own speeds: the slowest under the highest', () => {
  assert.equal(P.speedRange(null), null);
  assert.equal(P.speedRange({ min: '', max: null }), null, 'not calibrated');
  assert.deepEqual(P.speedRange({ min: 20 }), { min: 20, max: 100 });
  assert.deepEqual(P.speedRange({ max: '80' }), { min: 0, max: 80 });
  assert.deepEqual(P.speedRange({ min: 60, max: 30 }), { min: 25, max: 30 });
  assert.equal(P.inRange(63, null), 63);
  assert.equal(P.inRange(1, { min: 0, max: 80 }), 1, 'a car that moves keeps some power');
});

test('lap times show the real 0.01 s resolution', () => {
  assert.equal(P.formatTicks(5408), '54.08');
  assert.equal(P.formatTicks(6123), '1:01.23');
  assert.equal(P.formatTicks(5), '0.05');
});
