'use strict';
// The oXigen protocol (renderer/oxigenprotocol.ts) against ..\Oxigen\oXigen_PC_Protocol.md. The records are built by hand from the spec's
// byte tables, NOT serial captures: hardware qualification is still outstanding.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../renderer/oxigenprotocol.js');
const hex = (s: string) => Uint8Array.from(Buffer.from(s.replaceAll(' ', ''), 'hex'));
const bytes = (u: ArrayLike<number>) => Array.from(u);
const rec = (o: Record<string, unknown>, layout = 'v4') => P.encodeRecord({ id: 1, ...o }, layout);
const dec = (o: Record<string, unknown>, layout = 'v4') => P.decodeRecord(rec(o, layout), { layout });
// a record and its events, as a tracker gets them
type Ev = { type: string; [k: string]: unknown };
const feed = (t: { push: (r: unknown, at: number) => Ev[] }, o: Record<string, unknown>, at: number) => t.push(dec(o), at);
const types = (evs: Ev[]) => evs.map(e => e.type);

// ---- PC -> dongle ----
test('encodeTx: every race state, byte for byte', () => {
  assert.deepEqual(bytes(P.encodeTx({ race: 'stop' })), [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(bytes(P.encodeTx({ race: 'run' })), [3, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(bytes(P.encodeTx({ race: 'run', maxSpeed: 200 })), [3, 200, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(bytes(P.encodeTx({ race: 'pause', maxSpeed: 200 })), [4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(bytes(P.encodeTx({ race: 'stop', maxSpeed: 200 })), [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(bytes(P.encodeTx({ race: 'flag', maxSpeed: 90 })), [5, 90, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(bytes(P.encodeTx({ race: 'flag-nolane', maxSpeed: 90 })), [0x15, 90, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(bytes(P.encodeTx({ race: 'free', maxSpeed: 10 })), [0x0f, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(P.encodeTx({ race: 'run' }).length, 11);
});
test('encodeTx: sync frame and version query', () => {
  assert.deepEqual(bytes(P.syncFrame()), [0x0f, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(bytes(P.versionQuery()), [6, 6, 6, 6, 0, 0, 0, 0, 0, 0, 0]);
});
test('encodeTx: pit-lane rule bits (v4 and v3 readings), never on the free-race sync code', () => {
  assert.equal(P.encodeTx({ race: 'run', pit: 'entry' })[0], 0x03);
  assert.equal(P.encodeTx({ race: 'run', pit: 'none' })[0], 0x63);
  assert.equal(P.encodeTx({ race: 'run', pit: 'exit' })[0], 0x23);
  assert.equal(P.encodeTx({ race: 'run', pit: 'exit', layout: 'v3' })[0], 0x43);
  assert.equal(P.encodeTx({ race: 'run', pit: 'none', layout: 'v3' })[0], 0x63);
  assert.equal(P.encodeTx({ race: 'stop', pit: 'none' })[0], 0x61, '61 = stop with "not counted": the sync alternative Chrono sends');
  assert.equal(P.encodeTx({ race: 'flag-nolane', pit: 'none' })[0], 0x75);
  assert.equal(P.encodeTx({ race: 'free', pit: 'none' })[0], 0x0f);
});
test('encodeTx: global commands 1, 2, 3, 4, 5, 7 byte for byte', () => {
  const g = (code: unknown, value: number) => bytes(P.encodeTx({ race: 'run', global: { code, value } }));
  assert.deepEqual(g('pitSpeed', 0x40), [3, 0xff, 0, 1, 0x40, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(g('maxSpeed', 0xff), [3, 0xff, 0, 2, 0xff, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(g('minSpeed', P.minSpeedValue(40)), [3, 0xff, 0, 3, 20, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(g('rfPower', 3), [3, 0xff, 0, 4, 3, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(g('brake', 0x80), [3, 0xff, 0, 5, 0x80, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(g('minLap', P.minLapValue(10500)), [3, 0xff, 0, 7, 105, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(g(2, 0x99), [3, 0xff, 0, 2, 0x99, 0, 0, 0, 0, 0, 0], 'a code by number');
});
test('encodeTx: car commands 1, 2, 3, 5, 7 (bit 7 set) and both at once', () => {
  const c = (code: unknown, value: number, id = 7) => bytes(P.encodeTx({ race: 'run', maxSpeed: 0xc0, individual: { id, code, value } }));
  assert.deepEqual(c('pitSpeed', 0x30), [3, 0xc0, 7, 0, 0, 0x81, 0x30, 0, 0, 0, 0]);
  assert.deepEqual(c('maxSpeed', 0xa0), [3, 0xc0, 7, 0, 0, 0x82, 0xa0, 0, 0, 0, 0]);
  assert.deepEqual(c('minSpeed', P.minSpeedValue(30, { up: true })), [3, 0xc0, 7, 0, 0, 0x83, 0x8f, 0, 0, 0, 0]);
  assert.deepEqual(c('brake', 0x10, 39), [3, 0xc0, 39, 0, 0, 0x85, 0x10, 0, 0, 0, 0]);
  assert.deepEqual(c('minLap', 0), [3, 0xc0, 7, 0, 0, 0x87, 0, 0, 0, 0, 0]);
  const both = P.encodeTx({
    race: 'flag',
    maxSpeed: 0x50,
    global: { code: 'maxSpeed', value: 0x60 },
    individual: { id: 2, code: 'brake', value: 0x70 }
  });
  assert.deepEqual(bytes(both), [5, 0x50, 2, 2, 0x60, 0x85, 0x70, 0, 0, 0, 0]);
});
test('encodeTx: PWM select, v3 one-command layout, bad input refused', () => {
  assert.deepEqual(bytes(P.encodeTx({ race: 'run', pwm: true })), [3, 0xff, 0, 0, 0, 0, 0, 0x80, 0, 0, 0]);
  assert.deepEqual(
    bytes(P.encodeTx({ race: 'run', layout: 'v3', individual: { id: 4, code: 'maxSpeed', value: 9 } })),
    [3, 0xff, 4, 0x82, 9, 0, 0, 0, 0, 0, 0]
  );
  assert.deepEqual(
    bytes(P.encodeTx({ race: 'run', layout: 'v3', global: { code: 'brake', value: 9 } })),
    [3, 0xff, 0, 5, 9, 0, 0, 0, 0, 0, 0]
  );
  assert.throws(
    () => P.encodeTx({ race: 'run', layout: 'v3', global: { code: 2, value: 1 }, individual: { id: 1, code: 2, value: 1 } }),
    /one command/
  );
  assert.throws(() => P.encodeTx({ race: 'go' }), /race state/);
  assert.throws(() => P.encodeTx(null), /race state/);
  assert.throws(() => P.encodeTx({ race: 'run', maxSpeed: 256 }), /0-255/);
  assert.throws(() => P.encodeTx({ race: 'run', global: { code: 6, value: 1 } }), /Unknown/);
  assert.throws(() => P.encodeTx({ race: 'run', individual: { id: 0, code: 2, value: 1 } }), /1-39/, 'ID 0 is dropped by the dongle');
  assert.throws(() => P.encodeTx({ race: 'run', individual: { id: 40, code: 2, value: 1 } }), /1-39/);
  assert.throws(() => P.encodeTx({ race: 'run', individual: { id: 3, code: 'rfPower', value: 1 } }), /global/);
  assert.throws(() => P.encodeTx({ race: 'run', global: { code: 'rfPower', value: 4 } }), /0-3/);
});
test('minSpeedValue and minLapValue', () => {
  assert.equal(P.minSpeedValue(127), 63);
  assert.equal(P.minSpeedValue(300), 63);
  assert.equal(P.minSpeedValue(10, { down: true }), 0x45);
  assert.equal(P.minSpeedValue(0, { up: true, down: true }), 0xc0);
  assert.equal(P.minLapValue(0), 0);
  assert.equal(P.minLapValue(99999), 255);
});
test('decodeTx reads back what encodeTx makes', () => {
  const d = P.decodeTx(
    P.encodeTx({
      race: 'flag-nolane',
      pit: 'exit',
      maxSpeed: 77,
      global: { code: 'minLap', value: 50 },
      individual: { id: 9, code: 'pitSpeed', value: 33 },
      pwm: true
    })
  );
  assert.equal(d.kind, 'state');
  assert.equal(d.race, 'flag-nolane');
  assert.equal(d.pit, 'exit');
  assert.equal(d.maxSpeed, 77);
  assert.deepEqual(d.global, { code: 7, name: 'minLap', value: 50 });
  assert.deepEqual(d.individual, { code: 1, name: 'pitSpeed', value: 33, id: 9 });
  assert.equal(d.pwm, true);
  assert.equal(P.decodeTx(P.versionQuery()).kind, 'version-query');
  assert.equal(P.decodeTx(P.syncFrame()).sync, true);
  assert.equal(P.decodeTx(P.syncFrame()).race, 'free');
  const s61 = P.decodeTx(hex('61 00 00 00 00 00 00 00 00 00 00'));
  assert.deepEqual([s61.race, s61.pit, s61.sync], ['stop', 'none', true]);
  assert.equal(P.decodeTx(hex('43 ff 00 00 00 00 00 00 00 00 00')).pit, 'none', 'v4: bit 6 alone = not counted');
  assert.equal(P.decodeTx(hex('43 ff 00 00 00 00 00 00 00 00 00'), 'v3').pit, 'exit', 'v3: bit 6 = exit');
  assert.equal(P.decodeTx(hex('23 ff 00 00 00 00 00 00 00 00 00'), 'v3').pit, 'none');
  assert.deepEqual(P.decodeTx(P.encodeTx({ race: 'run', layout: 'v3', individual: { id: 4, code: 2, value: 9 } }), 'v3').individual, {
    code: 2,
    name: 'maxSpeed',
    value: 9,
    id: 4
  });
  assert.equal(P.decodeTx(hex('00 00 00 00 00 00 00 00 00 00 00')).kind, 'none');
  assert.equal(P.decodeTx(hex('02 ff 00 00 00 00 00 00 00 00 00')).kind, 'unknown');
  assert.equal(P.decodeTx(hex('01 00 00 00 00 00 00 00 00 12 34')).timerCs, 0x1234);
  assert.equal(P.decodeTx([]).kind, 'none', 'never throws');
});

// ---- records ----
test('decodeRecord: every v4 field from a hand-built record', () => {
  // b0: reset+link+pit+bit7, id 5, lap 0x04D9 ticks, delay 3, laps 0x0102 LE, b7: on track, power 0x55, b8: car 5.15, b9: all, timer 0x012345
  const r = P.decodeRecord(hex('93 05 04 d9 03 02 01 d5 af fc 01 23 45'));
  assert.equal(r.layout, 'v4');
  assert.equal(r.id, 5);
  assert.equal(r.reset, true);
  assert.equal(r.link, true);
  assert.equal(r.inPit, true);
  assert.equal(r.lapTicks, 0x04d9);
  assert.equal(r.lapMs, Math.round((0x04d9 * 1000) / 99.25));
  assert.equal(r.delayCs, 3);
  assert.equal(r.laps, 0x0102, 'little-endian: b6*256 + b5');
  assert.equal(r.onTrack, true);
  assert.equal(r.power, 0x55);
  assert.deepEqual(r.firmware, { major: 5, minor: 15, owner: 'car', text: '5.15' });
  assert.equal(r.batteryLow, true);
  assert.equal(r.trackCall, true);
  assert.equal(r.shortLaps, true);
  assert.equal(r.arrowUp, true);
  assert.equal(r.arrowDown, true);
  assert.equal(r.roundButton, true);
  assert.equal(r.timerCs, 0x012345);
  assert.equal(r.instantCs, 0x012345 - 3, 'lap instant = timer - delay');
});
test('decodeRecord: each flag alone', () => {
  const base = { laps: 3, lapTicks: 500, timerCs: 1000 };
  const off = dec(base);
  for (const k of ['reset', 'link', 'inPit', 'batteryLow', 'trackCall', 'shortLaps', 'arrowUp', 'arrowDown', 'roundButton']) {
    assert.equal(off[k], false, k);
    const on = dec({ ...base, [k]: true });
    assert.equal(on[k], true, k);
    for (const other of ['reset', 'link', 'inPit', 'batteryLow', 'trackCall', 'shortLaps', 'arrowUp', 'arrowDown', 'roundButton'])
      if (other !== k) assert.equal(on[other], false, `${k} leaves ${other}`);
  }
  assert.equal(dec({ ...base, onTrack: false }).onTrack, false, 'deslotted');
  assert.equal(dec(base).onTrack, true);
});
test('decodeRecord: lap totals are little-endian; lap time 99.25 ticks a second; 0 = after a controller reset', () => {
  assert.equal(P.decodeRecord(hex('80 01 00 00 00 01 00 80 00 00 00 00 00')).laps, 1);
  assert.equal(P.decodeRecord(hex('80 01 00 00 00 00 01 80 00 00 00 00 00')).laps, 256);
  assert.equal(P.decodeRecord(hex('80 01 00 00 00 ff ff 80 00 00 00 00 00')).laps, 65535);
  assert.equal(P.decodeRecord(hex('80 01 05 0d 00 00 00 80 00 00 00 00 00')).lapMs, 13028, '1293 ticks = 13.028 s');
  assert.equal(P.decodeRecord(hex('80 01 03 e1 00 00 00 80 00 00 00 00 00')).lapMs, 10005, '993 ticks = 10.005 s');
  const z = P.decodeRecord(hex('80 01 00 00 00 05 00 80 00 00 00 00 00'));
  assert.equal(z.lapTicks, 0);
  assert.equal(z.lapMs, null);
  assert.equal(
    P.decodeRecord(hex('80 01 03 e1 00 00 00 80 00 00 00 00 00'), { ticksPerSecond: 97.7 }).lapMs,
    10164,
    'the rate is a switch'
  );
});
test('decodeRecord: firmware byte, owner and unknown (00 / 80)', () => {
  const fw = (b8: string) => P.decodeRecord(hex(`80 01 00 00 00 00 00 80 ${b8} 00 00 00 00`)).firmware;
  assert.deepEqual(fw('2f'), { major: 5, minor: 15, owner: 'controller', text: '5.15' });
  assert.deepEqual(fw('0f'), { major: 4, minor: 15, owner: 'controller', text: '4.15' });
  assert.deepEqual(fw('90'), { major: 4, minor: 16, owner: 'car', text: '4.16' });
  assert.deepEqual(fw('7f'), { major: 7, minor: 31, owner: 'controller', text: '7.31' });
  assert.equal(fw('00'), null);
  assert.equal(fw('80'), null);
});
test('decodeRecord: the 24-bit race timer and the wrap of the lap instant', () => {
  assert.equal(P.decodeRecord(hex('80 01 00 00 00 00 00 80 00 00 ff ff ff')).timerCs, 0xffffff);
  const w = P.decodeRecord(hex('80 01 00 00 05 00 00 80 00 00 00 00 02'));
  assert.equal(w.instantCs, 0xffffff - 2, 'timer 2 less delay 5 wraps');
  assert.equal(P.timerDelta(0xfffff0, 0x10), 0x20);
  assert.equal(P.timerDelta(100, 350), 250);
  assert.equal(P.timerDelta(0xfffffff0, 0x10, 'v3'), 0x20);
  assert.equal(P.WRAP_V4, 2 ** 24);
});
test('decodeRecord: v3 layout differences', () => {
  // b0: bit7 + battery(2) + track call(3) + minor carry(4) + up(5) + down(6); b8: owner car, pit(6), major 3, sub 2 (+16); 32-bit timer
  const r = P.decodeRecord(hex('fc 02 01 00 00 0a 00 80 f2 01 02 03 04'), { layout: 'v3' });
  assert.equal(r.layout, 'v3');
  assert.equal(r.id, 2);
  assert.equal(r.batteryLow, true);
  assert.equal(r.trackCall, true);
  assert.equal(r.arrowUp, true);
  assert.equal(r.arrowDown, true);
  assert.equal(r.inPit, true, 'v3: pit is b8 bit 6');
  assert.deepEqual(r.firmware, { major: 3, minor: 18, owner: 'car', text: '3.18' });
  assert.equal(r.timerCs, 0x01020304, 'v3: 32-bit timer in bytes 9-12');
  assert.equal(r.shortLaps, false);
  assert.equal(r.roundButton, false);
  assert.equal(r.laps, 10);
  // the same bytes read as v4 are not a record (b0 bits 2, 3, 5, 6 must be 0)
  assert.equal(P.decodeRecord(hex('fc 02 01 00 00 0a 00 80 f2 01 02 03 04')), null);
  // v4's pit bit (b0.4) is the v3 minor carry
  const v3 = P.decodeRecord(hex('90 02 00 00 00 00 00 80 31 00 00 00 00'), { layout: 'v3' });
  assert.equal(v3.inPit, false);
  assert.equal(v3.firmware.minor, 17);
  assert.equal(P.decodeRecord(hex('80 01 00 00 00 00 00 80 00 ff ff ff ff'), { layout: 'v3' }).timerCs, 0xffffffff);
});
test('decodeRecord: not a record', () => {
  assert.equal(P.decodeRecord(hex('00 01 00 00 00 00 00 80 00 00 00 00 00')), null, 'b0 bit 7 clear');
  assert.equal(P.decodeRecord(hex('80 28 00 00 00 00 00 80 00 00 00 00 00')), null, 'ID above 0x27');
  assert.equal(P.decodeRecord(hex('c0 01 00 00 00 00 00 80 00 00 00 00 00')), null, 'b0 bit 6 set (v4)');
  assert.equal(P.decodeRecord(hex('80 01 00')), null);
  assert.equal(P.decodeRecord('nope'), null);
  assert.equal(P.decodeRecord(hex('80 27 00 00 00 00 00 80 00 00 00 00 00')).id, 0x27);
  assert.equal(P.decodeRecord(hex('80 00 00 00 00 00 00 80 00 00 00 00 00')).id, 0);
});
test('encodeRecord is the inverse of decodeRecord (v4 and v3)', () => {
  const fields = {
    id: 17,
    reset: true,
    inPit: true,
    onTrack: false,
    power: 99,
    lapTicks: 1234,
    delayCs: 2,
    laps: 513,
    batteryLow: true,
    trackCall: true,
    shortLaps: true,
    roundButton: true,
    timerCs: 0xabcdef,
    firmware: { major: 4, minor: 18, owner: 'car' }
  };
  const r = P.decodeRecord(P.encodeRecord(fields));
  for (const [k, v] of Object.entries(fields)) if (k !== 'firmware') assert.deepEqual(r[k], v, k);
  assert.equal(r.firmware.text, '4.18');
  const r3 = P.decodeRecord(
    P.encodeRecord(
      { ...fields, shortLaps: false, roundButton: false, firmware: { major: 3, minor: 20, owner: 'car' }, timerCs: 0x12345678 },
      'v3'
    ),
    { layout: 'v3' }
  );
  assert.equal(r3.timerCs, 0x12345678);
  assert.equal(r3.firmware.text, '3.20');
  assert.equal(r3.inPit, true);
  assert.equal(r3.laps, 513);
});

// ---- framing ----
const A = rec({ id: 1, laps: 1, timerCs: 100 }),
  B = rec({ id: 2, laps: 7, timerCs: 200 }),
  C = rec({ id: 3, laps: 9, timerCs: 300 });
const cat = (...parts: ArrayLike<number>[]) => Uint8Array.from(parts.flatMap(p => Array.from(p)));
const recordsOf = (items: { kind: string; bytes?: Uint8Array }[]) =>
  items.filter(i => i.kind === 'record').map(i => bytes(i.bytes as Uint8Array));
test('Framer: whole, joined and split records', () => {
  const f = new P.Framer();
  assert.deepEqual(recordsOf(f.push(A)), [bytes(A)]);
  assert.deepEqual(recordsOf(f.push(cat(B, C))), [bytes(B), bytes(C)]);
  const all = cat(A, B, C),
    got: number[][] = [];
  for (const b of all) got.push(...recordsOf(f.push([b])));
  assert.deepEqual(got, [bytes(A), bytes(B), bytes(C)], 'one byte at a time');
  assert.deepEqual(recordsOf(f.push(all.subarray(0, 20))), [bytes(A)]);
  assert.deepEqual(recordsOf(f.push(all.subarray(20))), [bytes(B), bytes(C)]);
  assert.equal(f.stats.records, 9);
  assert.equal(f.stats.resyncs, 0);
});
test('Framer: garbage before, between and after; resync drops one byte at a time and never throws', () => {
  const f = new P.Framer();
  const items = f.push(cat([0x00, 0x13, 0x7f, 0xff], A, [0x55, 0x81, 0x99], B, [0x01]));
  assert.deepEqual(recordsOf(items), [bytes(A), bytes(B)]);
  assert.equal(f.stats.resyncs, 8);
  assert.deepEqual(f.push(null), []);
  assert.deepEqual(f.push('text'), []);
  assert.deepEqual(f.push({ length: 3 }), []);
  assert.deepEqual(recordsOf(f.push(C)), [bytes(C)], 'the stray byte at the end was dropped');
  // a record start inside garbage that is not a record (ID > 0x27) does not swallow the next record
  const g = new P.Framer();
  assert.deepEqual(recordsOf(g.push(cat([0x80, 0x99], A))), [bytes(A)]);
  // random noise: never throws, keeps finding real records
  const h = new P.Framer();
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed & 255);
  for (let i = 0; i < 2000; i++) h.push([rnd()]);
  h.push(cat(new Array(13).fill(0), A, B));
  assert.ok(h.stats.records >= 2);
});
test('Framer: a split record waits; a half record is kept, never flushed', () => {
  const f = new P.Framer();
  assert.deepEqual(f.push(A.subarray(0, 1)), []);
  assert.deepEqual(f.push(A.subarray(1, 12)), []);
  assert.deepEqual(recordsOf(f.push(A.subarray(12))), [bytes(A)]);
  f.push(A.subarray(0, 5));
  f.reset();
  assert.deepEqual(recordsOf(f.push(B)), [bytes(B)], 'reset drops the half record');
});
test('Framer: the yellow dongle length byte before 1, 2 or 3 records', () => {
  const f = new P.Framer();
  assert.deepEqual(recordsOf(f.push(cat([0x0d], A))), [bytes(A)]);
  assert.deepEqual(recordsOf(f.push(cat([0x1a], A, B))), [bytes(A), bytes(B)]);
  assert.deepEqual(recordsOf(f.push(cat([0x27], A, B, C))), [bytes(A), bytes(B), bytes(C)]);
  assert.deepEqual(recordsOf(f.push(cat([0x34], A, B, C))), [bytes(A), bytes(B), bytes(C)]);
  assert.equal(f.stats.prefixes, 4);
  assert.equal(f.stats.resyncs, 0);
  // a length byte split from its record waits for it
  assert.deepEqual(f.push([0x0d]), []);
  assert.deepEqual(recordsOf(f.push(A)), [bytes(A)]);
  // a length value not followed by a record is garbage
  const g = new P.Framer();
  assert.deepEqual(recordsOf(g.push(cat([0x0d, 0x00, 0x00], A))), [bytes(A)]);
  assert.equal(g.stats.resyncs, 3);
});
test('Framer: the version reply, alone, split, glued to a record, only when expected', () => {
  const f = new P.Framer();
  f.expectVersion();
  const [v] = f.push(hex('04 0f 00 00 00'));
  assert.deepEqual({ ...v, bytes: undefined }, { kind: 'version', major: 4, minor: 15, text: '4.15', bytes: undefined });
  f.expectVersion();
  assert.deepEqual(f.push(hex('04 10')), []);
  const glued = f.push(cat(hex('00 00 00'), A));
  assert.deepEqual(
    glued.map((i: { kind: string }) => i.kind),
    ['version', 'record'],
    '18 bytes: version then a record'
  );
  assert.equal(glued[0].text, '4.16');
  f.expectVersion();
  assert.deepEqual(
    f.push(cat(hex('03 10 00 00 00'), B)).map((i: { kind: string }) => i.kind),
    ['version', 'record'],
    'a 3.x dongle'
  );
  // not expected: the same bytes are dropped
  const g = new P.Framer();
  assert.deepEqual(
    g.push(cat(hex('04 0f 00 00 00'), A)).map((i: { kind: string }) => i.kind),
    ['record']
  );
  assert.equal(g.stats.versions, 0);
  // expected, but not a version (non-zero padding): dropped, then the record
  const h = new P.Framer();
  h.expectVersion();
  assert.deepEqual(
    h.push(cat(hex('04 0f 00 01 00'), A)).map((i: { kind: string }) => i.kind),
    ['record']
  );
});
test('Framer: ACTIVENOT (also split); "A" alone is dropped', () => {
  const f = new P.Framer();
  f.expectVersion();
  const text = Uint8Array.from(Buffer.from('ACTIVENOT'));
  assert.deepEqual(f.push(text.subarray(0, 4)), []);
  assert.deepEqual(f.push(text.subarray(4)), [{ kind: 'activenot' }]);
  assert.equal(f.expecting, false);
  const g = new P.Framer();
  assert.deepEqual(recordsOf(g.push(cat(Buffer.from('ACTIVE!'), A))), [bytes(A)]);
});
test('Framer: 14-byte CRC records (dongle 4.01/4.10a) are reported once, not guessed', () => {
  const f = new P.Framer();
  const xor = (r: Uint8Array) => cat(r, [r.reduce((a, b) => a ^ b, 0)]);
  const kinds: string[] = [];
  for (let i = 0; i < 12; i++)
    kinds.push(...f.push(xor(rec({ id: (i % 3) + 1, laps: i, timerCs: i * 10 }))).map((x: { kind: string }) => x.kind));
  assert.equal(kinds.filter(k => k === 'crc-suspected').length, 1);
  assert.equal(f.stats.crcSuspected, true);
  // 27-byte packets (two records and one XOR byte)
  const g = new P.Framer();
  for (let i = 0; i < 12; i++) g.push(cat(A, B, [0x42]));
  assert.equal(g.stats.crcSuspected, true);
  // a clean stream with the odd stray byte is not CRC
  const h = new P.Framer();
  for (let i = 0; i < 40; i++) h.push(i % 10 === 0 ? cat([0x11], A) : A);
  assert.equal(h.stats.crcSuspected, false);
});
test('Framer: v3 records (no reserved-zero bits)', () => {
  const r3 = rec({ id: 4, batteryLow: true, trackCall: true, laps: 2 }, 'v3');
  assert.deepEqual(recordsOf(new P.Framer().push(r3)), [], 'v4 framing rejects v3 flags');
  assert.deepEqual(recordsOf(new P.Framer({ layout: 'v3' }).push(r3)), [bytes(r3)]);
});

// ---- lap filter ----
test('LapFilter: +1 with a new lap field at once; duplicates change nothing', () => {
  const f = new P.LapFilter();
  assert.deepEqual(f.push(5, 100), [{ kind: 'baseline', from: 5, to: 5 }]);
  assert.deepEqual(f.push(5, 100), []);
  assert.deepEqual(f.push(6, 200), [{ kind: 'accept', from: 5, to: 6, confirmed: false }]);
  assert.deepEqual(f.push(6, 200), []);
  assert.equal(f.last, 6);
});
test('LapFilter: the glitches of the race log are filtered (225 -> 241 -> 225, 270 -> 78 -> 270)', () => {
  const f = new P.LapFilter();
  f.push(225, 1300);
  assert.deepEqual(f.push(241, 1300), [{ kind: 'pending', from: 225, to: 241 }]);
  assert.deepEqual(f.push(225, 1300), [{ kind: 'glitch', from: 225, to: 241, reason: 'unconfirmed' }]);
  assert.equal(f.last, 225);
  const g = new P.LapFilter();
  g.push(270, 1300);
  assert.deepEqual(g.push(78, 1300), [{ kind: 'glitch', from: 270, to: 78, reason: 'lower' }]);
  assert.deepEqual(g.push(270, 1300), []);
  assert.equal(g.last, 270);
  // +1 with the previous lap field unchanged waits
  const h = new P.LapFilter();
  h.push(10, 1300);
  assert.deepEqual(h.push(11, 1300), [{ kind: 'pending', from: 10, to: 11 }]);
  assert.deepEqual(h.push(11, 1300), [{ kind: 'accept', from: 10, to: 11, confirmed: true }]);
});
test('LapFilter: missed laps wait for one confirming record; a different next total is re-judged', () => {
  const f = new P.LapFilter();
  f.push(10, 100);
  assert.deepEqual(f.push(13, 300), [{ kind: 'pending', from: 10, to: 13 }]);
  assert.deepEqual(f.push(13, 300), [{ kind: 'accept', from: 10, to: 13, confirmed: true }]);
  f.push(14, 400);
  assert.deepEqual(f.push(20, 400), [{ kind: 'pending', from: 14, to: 20 }]);
  assert.deepEqual(f.push(15, 500), [
    { kind: 'glitch', from: 14, to: 20, reason: 'unconfirmed' },
    { kind: 'accept', from: 14, to: 15, confirmed: false }
  ]);
});
test('LapFilter: a lower total is believed after three records in a row only', () => {
  const f = new P.LapFilter();
  f.push(50, 100);
  assert.equal(f.push(2, 100)[0].reason, 'lower');
  assert.equal(f.push(2, 100)[0].reason, 'lower');
  assert.deepEqual(f.push(2, 100), [{ kind: 'rebaseline', from: 50, to: 2, reason: 'lower-confirmed' }]);
  assert.equal(f.last, 2);
  const g = new P.LapFilter();
  g.push(50, 100);
  g.push(2, 100);
  g.push(2, 100);
  g.push(50, 100);
  assert.equal(g.push(2, 100)[0].kind, 'glitch', 'the run of lower records was broken');
  assert.equal(g.last, 50);
});
test('LapFilter: restart (Start after Stop): lap 1 at once; a stale high total becomes the baseline, not laps', () => {
  const f = new P.LapFilter();
  f.push(40, 100);
  f.restart();
  assert.deepEqual(f.push(0, 0), []);
  assert.deepEqual(f.push(1, 516), [{ kind: 'accept', from: 0, to: 1, confirmed: false }]);
  const r = new P.LapFilter();
  r.push(40, 100);
  r.restart();
  assert.deepEqual(
    r.push(1, 100),
    [{ kind: 'accept', from: 0, to: 1, confirmed: false }],
    'no record since the restart: any lap field is new'
  );
  const g = new P.LapFilter();
  g.push(40, 100);
  g.restart();
  assert.equal(g.push(40, 100)[0].kind, 'pending');
  assert.deepEqual(g.push(40, 100), [{ kind: 'rebaseline', from: 0, to: 40, reason: 'not-reset' }]);
  assert.deepEqual(g.push(41, 200), [{ kind: 'accept', from: 40, to: 41, confirmed: false }]);
});

// ---- car tracker ----
test('CarTracker: online, laps with device time, duplicates idempotent', () => {
  const t = new P.CarTracker(1);
  t.restart();
  t.setRaceState('run');
  assert.deepEqual(types(feed(t, { laps: 0, timerCs: 0 }, 0)), ['online']);
  for (let i = 0; i < 5; i++) assert.deepEqual(feed(t, { laps: 0, timerCs: 0 }, 10 + i), [], 'status refreshes');
  const [lap1] = feed(t, { laps: 1, lapTicks: 516, timerCs: 520 }, 5300);
  assert.equal(lap1.type, 'lap');
  assert.equal(lap1.laps, 1);
  assert.equal(lap1.step, 1);
  assert.equal(lap1.missed, 0);
  assert.equal(lap1.deltaMs, 5200, 'first lap: race timer since START');
  assert.equal(lap1.lapMs, lap1.fieldMs, 'the controller timed the lap');
  assert.equal(lap1.source, 'field');
  assert.equal(lap1.fieldMs, Math.round((516 * 1000) / 99.25));
  assert.equal(lap1.instantCs, 520);
  assert.equal(lap1.raceState, 'run');
  for (let i = 0; i < 5; i++) assert.deepEqual(feed(t, { laps: 1, lapTicks: 516, timerCs: 520 }, 5310 + i * 300), [], 'duplicates');
  const [lap2] = feed(t, { laps: 2, lapTicks: 500, timerCs: 1025, delayCs: 2 }, 10400);
  assert.equal(lap2.deltaMs, 5030, 'instant less the trigger delay');
  assert.equal(t.status().laps, 2);
  // the race timer as the source, on request
  const w = new P.CarTracker(1, { lapTime: 'timer' });
  feed(w, { laps: 4, lapTicks: 400, timerCs: 100 }, 0);
  assert.equal(feed(w, { laps: 5, lapTicks: 993, timerCs: 1100 }, 1)[0].lapMs, 10000);
  const u = new P.CarTracker(1, { lapTime: 'field' });
  feed(u, { laps: 4, lapTicks: 400, timerCs: 100 }, 0);
  const [l] = feed(u, { laps: 5, lapTicks: 993, timerCs: 1100 }, 1);
  assert.equal(l.lapMs, 10005);
  assert.equal(l.source, 'field');
  assert.equal(l.deltaMs, 10000);
});
test("CarTracker: joined mid-race: baseline, no lap; the first lap is timed from the baseline record's instant", () => {
  const t = new P.CarTracker(3);
  const first = feed(t, { id: 3, laps: 40, lapTicks: 600, timerCs: 9000 }, 0);
  assert.deepEqual(types(first), ['online']);
  assert.equal(first[0].laps, 40);
  const [lap] = feed(t, { id: 3, laps: 41, lapTicks: 610, timerCs: 9610 }, 6000);
  assert.equal(lap.source, 'field');
  assert.equal(lap.deltaMs, 6100);
  assert.equal(lap.laps, 41);
});
test('CarTracker: a lap with a pause in it, and one over 11 minutes, are timed by the race timer', () => {
  const t = new P.CarTracker(1);
  t.setRaceState('run');
  feed(t, { laps: 1, lapTicks: 1000, timerCs: 1000 }, 0);
  t.setRaceState('pause');
  feed(t, { laps: 1, lapTicks: 1000, timerCs: 1000 }, 300);
  t.setRaceState('run');
  const [lap] = feed(t, { laps: 2, lapTicks: 10500, timerCs: 2100 }, 90000);
  assert.deepEqual([lap.source, lap.lapMs], ['timer', 11000], "the controller's clock went on in the pause");
  const [next] = feed(t, { laps: 3, lapTicks: 1000, timerCs: 3130 }, 100300);
  assert.deepEqual([next.source, next.lapMs], ['field', Math.round((1000 * 1000) / 99.25)], 'the next lap is the controller again');
  const [long] = feed(t, { laps: 4, lapTicks: 65535, timerCs: 103130 }, 1100300);
  assert.deepEqual([long.source, long.lapMs], ['timer', 1000000]);
});
test('CarTracker: missed laps are credited, flagged, with no time', () => {
  const t = new P.CarTracker(1);
  feed(t, { laps: 10, lapTicks: 500, timerCs: 5000 }, 0);
  feed(t, { laps: 11, lapTicks: 510, timerCs: 5510 }, 100);
  assert.deepEqual(types(feed(t, { laps: 14, lapTicks: 505, timerCs: 7030 }, 200)), [], 'pending');
  const [lap] = feed(t, { laps: 14, lapTicks: 505, timerCs: 7030 }, 500);
  assert.equal(lap.type, 'lap');
  assert.equal(lap.step, 3);
  assert.equal(lap.missed, 2);
  assert.equal(lap.lapMs, null);
  assert.equal(lap.source, null);
  assert.equal(lap.deltaMs, 15200, 'logged: the delta covers three laps');
  assert.equal(lap.confirmed, true);
  assert.equal(t.status().laps, 14);
});
test('CarTracker: a corrupt record is a glitch event, never a lap', () => {
  const t = new P.CarTracker(4);
  feed(t, { id: 4, laps: 758, lapTicks: 1300, timerCs: 100 }, 0);
  assert.deepEqual(feed(t, { id: 4, laps: 766, lapTicks: 1300, timerCs: 100 }, 300), []);
  const evs = feed(t, { id: 4, laps: 758, lapTicks: 1300, timerCs: 100 }, 600);
  assert.deepEqual(types(evs), ['glitch']);
  assert.equal(evs[0].value, 766);
  assert.equal(t.status().glitches, 1);
  assert.equal(t.status().laps, 758);
});
test('CarTracker: controller reset: reset edge, the next lap counts with lap time 0 (no time)', () => {
  const t = new P.CarTracker(1);
  feed(t, { laps: 20, lapTicks: 500, timerCs: 1000 }, 0);
  assert.deepEqual(types(feed(t, { laps: 20, lapTicks: 500, timerCs: 1000, reset: true }, 100)), ['reset']);
  assert.deepEqual(types(feed(t, { laps: 20, lapTicks: 500, timerCs: 1000, reset: true }, 400)), [], 'a held level is one event');
  feed(t, { laps: 20, lapTicks: 500, timerCs: 1000 }, 2100);
  const [lap] = feed(t, { laps: 21, lapTicks: 0, timerCs: 1600 }, 6000);
  assert.equal(lap.type, 'lap');
  assert.equal(lap.resetLap, true);
  assert.equal(lap.lapMs, null);
  assert.equal(lap.fieldMs, null);
  assert.equal(lap.deltaMs, 6000, 'the dongle timer is still logged');
  // and the next lap is timed again
  const [next] = feed(t, { laps: 22, lapTicks: 500, timerCs: 2100 }, 11000);
  assert.equal(next.lapMs, 5038);
});
test('CarTracker: pit in/out, deslot, battery, track call and link edges', () => {
  const t = new P.CarTracker(1);
  feed(t, { laps: 1, lapTicks: 9, timerCs: 9 }, 0);
  assert.deepEqual(types(feed(t, { laps: 1, lapTicks: 9, timerCs: 9, inPit: true }, 1)), ['pit-in']);
  assert.deepEqual(types(feed(t, { laps: 1, lapTicks: 9, timerCs: 9, inPit: true }, 2)), []);
  assert.deepEqual(types(feed(t, { laps: 1, lapTicks: 9, timerCs: 9 }, 3)), ['pit-out']);
  assert.deepEqual(types(feed(t, { laps: 1, lapTicks: 9, timerCs: 9, onTrack: false }, 4)), ['off-track']);
  assert.deepEqual(types(feed(t, { laps: 1, lapTicks: 9, timerCs: 9 }, 5)), ['on-track']);
  assert.deepEqual(types(feed(t, { laps: 1, lapTicks: 9, timerCs: 9, batteryLow: true }, 6)), ['battery-low']);
  assert.deepEqual(types(feed(t, { laps: 1, lapTicks: 9, timerCs: 9, batteryLow: true }, 7)), []);
  assert.deepEqual(types(feed(t, { laps: 1, lapTicks: 9, timerCs: 9 }, 8)), ['battery-ok']);
  assert.deepEqual(types(feed(t, { laps: 1, lapTicks: 9, timerCs: 9, trackCall: true }, 9)), ['trackcall']);
  assert.deepEqual(types(feed(t, { laps: 1, lapTicks: 9, timerCs: 9, trackCall: true }, 10)), [], 'held ~2 s: one call');
  assert.deepEqual(types(feed(t, { laps: 1, lapTicks: 9, timerCs: 9 }, 11)), []);
  assert.deepEqual(types(feed(t, { laps: 1, lapTicks: 9, timerCs: 9, trackCall: true }, 12)), ['trackcall'], 'a new press');
  assert.deepEqual(types(feed(t, { laps: 1, lapTicks: 9, timerCs: 9, link: true }, 13)), ['link']);
  assert.deepEqual(types(feed(t, { laps: 1, lapTicks: 9, timerCs: 9, link: true }, 14)), []);
  assert.equal(t.status().inPit, false);
  // the first record of a car: a set reset, link, track call or low battery is an edge; pit and on-track are only status
  const u = new P.CarTracker(2);
  assert.deepEqual(types(feed(u, { id: 2, reset: true, link: true, trackCall: true, batteryLow: true, inPit: true, onTrack: false }, 0)), [
    'online',
    'reset',
    'link',
    'trackcall',
    'battery-low'
  ]);
  assert.equal(u.status().inPit, true);
  assert.equal(u.status().onTrack, false);
});
test('CarTracker: offline after 15 s without a record, online when it comes back', () => {
  const t = new P.CarTracker(1);
  feed(t, { laps: 3, lapTicks: 9 }, 1000);
  assert.deepEqual(t.tick(16000), []);
  assert.deepEqual(types(t.tick(16001)), ['offline']);
  assert.deepEqual(t.tick(30000), [], 'once');
  assert.equal(t.status().offline, true);
  assert.deepEqual(types(feed(t, { laps: 3, lapTicks: 9 }, 31000)), ['online']);
  assert.equal(new P.CarTracker(1, { offlineMs: 500 }).tick(1e9).length, 0, 'never seen: not offline');
  const u = new P.CarTracker(1, { offlineMs: 500 });
  feed(u, { laps: 3 }, 0);
  assert.deepEqual(types(u.tick(501)), ['offline']);
});
test('CarTracker: short-lap flag', () => {
  const t = new P.CarTracker(1);
  feed(t, { laps: 3, lapTicks: 500, timerCs: 100 }, 0);
  const [lap] = feed(t, { laps: 4, lapTicks: 1800, timerCs: 1900, shortLaps: true }, 1);
  assert.equal(lap.shortLaps, true);
  assert.equal(lap.lapMs, 18136);
  const [next] = feed(t, { laps: 5, lapTicks: 500, timerCs: 2400 }, 2);
  assert.equal(next.shortLaps, false);
});
test('CarTracker: laps during a pause carry the race state; a burst on resume is one step, flagged', () => {
  const t = new P.CarTracker(1);
  t.setRaceState('run');
  feed(t, { laps: 5, lapTicks: 500, timerCs: 2500 }, 0);
  t.setRaceState('pause');
  const [inPause] = feed(t, { laps: 6, lapTicks: 520, timerCs: 3020 }, 100);
  assert.equal(inPause.raceState, 'pause', 'the caller decides what a lap in a pause is worth');
  t.setRaceState('run');
  assert.deepEqual(feed(t, { laps: 9, lapTicks: 530, timerCs: 4600 }, 9000), []);
  const [burst] = feed(t, { laps: 9, lapTicks: 530, timerCs: 4600 }, 9300);
  assert.equal(burst.step, 3);
  assert.equal(burst.burst, true);
  assert.equal(burst.missed, 2);
  assert.equal(burst.raceState, 'run');
  const [after] = feed(t, { laps: 10, lapTicks: 500, timerCs: 5100 }, 14000);
  assert.equal(after.burst, false);
  assert.equal(after.lapMs, 5038);
  // a single lap on resume is not a burst
  const u = new P.CarTracker(1);
  u.setRaceState('run');
  feed(u, { laps: 5, lapTicks: 500, timerCs: 2500 }, 0);
  u.setRaceState('pause');
  u.setRaceState('run');
  assert.equal(feed(u, { laps: 6, lapTicks: 510, timerCs: 3010 }, 1)[0].burst, false);
});
test('CarTracker: records of another ID and nulls are ignored', () => {
  const t = new P.CarTracker(1);
  assert.deepEqual(feed(t, { id: 2, laps: 3 }, 0), []);
  assert.deepEqual(t.push(null, 0), []);
  assert.equal(t.status().laps, null);
});
test('CarTrackers: one tracker per ID; Start after Stop restarts them all', () => {
  const ts = new P.CarTrackers();
  ts.setRaceState('free');
  ts.push(dec({ id: 1, laps: 30, lapTicks: 600, timerCs: 20000 }), 0);
  ts.push(dec({ id: 2, laps: 12, lapTicks: 700, timerCs: 20010 }), 10);
  assert.deepEqual([...ts.cars.keys()], [1, 2]);
  ts.setRaceState('stop');
  ts.setRaceState('run');
  assert.equal(ts.get(1).status().laps, 0);
  // the dongle zeroed: a record with 0 laps is nothing, lap 1 is a lap timed from START
  assert.deepEqual(ts.push(dec({ id: 1, laps: 0, timerCs: 0 }), 20), []);
  const [lap] = ts.push(dec({ id: 1, laps: 1, lapTicks: 520, timerCs: 523 }), 5300);
  assert.equal(lap.laps, 1);
  assert.equal(lap.lapMs, 5239);
  // stale records from before the reset (30 laps) are a glitch, then nothing
  assert.deepEqual(ts.push(dec({ id: 2, laps: 12, lapTicks: 700, timerCs: 20010 }), 30), []);
  const evs = ts.push(dec({ id: 2, laps: 0, timerCs: 10 }), 40);
  assert.deepEqual(types(evs), ['glitch']);
  // pause -> run is not a restart
  ts.setRaceState('pause');
  ts.setRaceState('run');
  assert.equal(ts.get(1).status().laps, 1);
  assert.deepEqual(ts.push(null, 0), []);
  // tick reaches every car
  assert.deepEqual(types(ts.tick(100000)), ['offline', 'offline']);
  assert.equal(ts.get(3).raceState, 'run', 'a new car gets the race state');
});
test('CarTracker: the race-timer delta across the 24-bit wrap', () => {
  const t = new P.CarTracker(1);
  t.setRaceState('run');
  feed(t, { laps: 7, lapTicks: 500, timerCs: 0xfffe00 }, 0);
  feed(t, { laps: 8, lapTicks: 501, timerCs: 0xffff00 }, 1);
  const [lap] = feed(t, { laps: 9, lapTicks: 502, timerCs: 0x000100 }, 2);
  assert.equal(lap.deltaMs, 0x200 * 10);
});
