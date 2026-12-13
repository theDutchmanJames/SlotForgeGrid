'use strict';
// Phase 0 of the Carrera plan: the Control Unit protocol (renderer/carreraprotocol.ts) against the examples of Carrera_PC_Protocol.md and the
// quirks of research/notes/thirdparty_sources.md §5. Hardware-derived vectors: carreralib's three timer records and Heß's examples; the rest
// is built here by hand (checksums worked out in the comments).
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../renderer/carreraprotocol.js');

type Frame = { kind: string; [k: string]: unknown };
type Ev = { type: string; [k: string]: unknown };
const tracked = (tr: { push: (f: Frame, at?: number) => Ev[] }, frames: string[]) => frames.flatMap(f => tr.push(P.decode(f)));
const ofType = (ev: Ev[], type: string) => ev.filter(e => e.type === type);

test('nibbles: 0x30 + n, a byte low nibble first, a uint32 in the nibble order 24,28,16,20,8,12,0,4', () => {
  assert.equal(P.nib(0), '0');
  assert.equal(P.nib(10), ':');
  assert.equal(P.nib(15), '?');
  assert.equal(P.byte(0xa6), '6:');
  assert.equal(P.uint32(0x12345678), '21436587');
  assert.equal(P.uint32(0xffffffff), '????????');
  assert.equal(P.readUint32('21436587', 0), 0x12345678);
  assert.equal(P.readUint32('????????', 0), 0xffffffff);
  for (const v of [0, 1, 226287, 2 ** 31, 2 ** 32 - 1]) assert.equal(P.readUint32(P.uint32(v), 0), v);
  // MSPro's two real fragments (no checksum): a clock of 4 704 021 ms, and the timer payload 2001287?21 (car 2, 2 193 455 ms, sensor 1)
  assert.equal(P.readUint32('00747<51', 0), 4704021);
  assert.equal(P.readUint32('2001287?21', 1), 2193455);
});

test("carreralib's three real timer records: car 2, finish line, laps of 9.763 s and 10.077 s", () => {
  const recs = ['?2003037?>1=', '?20030:9211<', '?200301<?618'];
  assert.deepEqual(
    recs.map(r => P.decode(r)),
    [
      { kind: 'timer', raw: recs[0], address: 2, time: 226287, sector: 1 },
      { kind: 'timer', raw: recs[1], address: 2, time: 236050, sector: 1 },
      { kind: 'timer', raw: recs[2], address: 2, time: 246127, sector: 1 }
    ]
  );
  const laps = ofType(tracked(new P.EventTracker(), recs), 'crossing').map(e => e.lapMs);
  assert.deepEqual(laps, [null, 9763, 10077]);
  // the same records come back from the builder the fakes use
  assert.equal(P.cuTimer(2, 226287, 1), recs[0]);
});

test('the checksum leaves out the command letter (carreralib and Heß; OpenLap and RaceHubOS add it)', () => {
  // 2+0+0+3+0+3+7+15+14+1 = 45 -> 13 = '='. With the '?' (15) it would be 60 -> 12 = '<'
  assert.equal(P.checksum('2003037?>1'), '=');
  assert.notEqual(P.checksum('?2003037?>1'), '=');
  assert.equal(P.decode('?2003037?><').kind, 'invalid');
  // Heß's write examples, and what OpenLap sends instead
  assert.equal(P.encode({ cmd: 'word', word: 6, address: 0, value: 9 }), 'J60910');
  assert.equal(P.encode({ cmd: 'word', word: 6, address: 5, value: 4 }), 'J6:415');
  assert.notEqual(P.encode({ cmd: 'word', word: 6, address: 0, value: 9 }), 'J6091:');
  assert.notEqual(P.encode({ cmd: 'word', word: 6, address: 5, value: 4 }), 'J6:41?');
  // the status checksum includes the ':' (paddock's simulator leaves it out): see the status tests
});

test("Heß's version reply 05321; and the 3.37 one", () => {
  assert.deepEqual(P.decode('05321;'), { kind: 'version', raw: '05321;', version: '5321', hardware: 5, firmware: 321 });
  assert.deepEqual(P.decode('053372$'), { kind: 'version', raw: '053372$', version: '5337', hardware: 5, firmware: 337 });
  assert.equal(P.cuVersion('5321'), '05321;');
  assert.equal(P.decode('05321:').kind, 'invalid');
  assert.equal(P.decode('0532;').kind, 'invalid');
});

test('the allow-list: the commands Timing may send, as the CU reads them and framed for each link', () => {
  assert.equal(P.encode({ cmd: 'version' }), '0');
  assert.equal(P.encode({ cmd: 'poll' }), '?');
  assert.equal(P.encode({ cmd: 'press', key: 2 }), 'T22');
  assert.equal(P.encode({ cmd: 'press', key: 1 }), 'T11');
  assert.equal(P.encode({ cmd: 'reset' }), '=101');
  // the ignore mask: Heß's ':??>' (all cars ignored: 15+15 = 30 -> 14 = '>') and none
  assert.equal(P.encode({ cmd: 'mask', mask: 255 }), ':??>');
  assert.equal(P.encode({ cmd: 'mask', mask: 0 }), ':000');
  // Heß's serial transcript "::??>$$: the PC sends '":', the CU echoes ':', the PC sends '??>$', the CU answers '$'
  const pc = P.toText(P.frame({ cmd: 'mask', mask: 255 }, 'serial'));
  assert.equal(pc, '":??>$');
  assert.equal(pc.slice(0, 2) + ':' + pc.slice(2) + '$', '"::??>$$');
  assert.deepEqual(new P.SerialFramer().push(':$'), [':']);
  // Bluetooth: no '"' and no '$'
  assert.equal(P.toText(P.frame({ cmd: 'press', key: 2 }, 'ble')), 'T22');
  assert.equal(P.toText(P.frame({ cmd: 'poll' })), '"?$');
  // the display words: finished, the leader's lap (high/low nibble at address 7), positions 1-8
  assert.equal(P.encode({ cmd: 'word', word: 7, address: 2, value: 1 }), 'J7411=');
  assert.equal(P.encode({ cmd: 'word', word: 17, address: 7, value: 3 }), 'J1?31' + P.checksum('1?31'));
  assert.equal(P.encode({ cmd: 'word', word: 18, address: 7, value: 15 }), 'J2??1' + P.checksum('2??1'));
  for (let a = 0; a < 8; a++) for (let v = 1; v <= 8; v++) assert.equal(P.encode({ cmd: 'word', word: 6, address: a, value: v })[0], 'J');
});

test('the allow-list refuses everything else: no firmware update, no car programming as a display word, no C, B or I', () => {
  const refused = [
    undefined,
    null,
    {},
    'poll',
    { cmd: 'C' },
    { cmd: 'throttle' },
    { cmd: 'G' },
    { cmd: 'firmware' },
    { cmd: 'B' },
    { cmd: 'I' },
    { cmd: 'cukey', key: 2 },
    { cmd: 'cukey', key: 9 },
    { cmd: 'word', word: 21, address: 7, value: 2 },
    { cmd: 'word', word: 21, address: 0, value: 1 },
    { cmd: 'E' },
    { cmd: 'F' },
    { cmd: 'press', key: 0 },
    { cmd: 'press', key: 4 },
    { cmd: 'press', key: 5 },
    { cmd: 'press', key: 6 },
    { cmd: 'press', key: 7 },
    { cmd: 'press', key: 8 },
    { cmd: 'press', key: '2' },
    { cmd: 'mask', mask: 256 },
    { cmd: 'mask', mask: -1 },
    { cmd: 'mask', mask: 1.5 },
    { cmd: 'mask' },
    { cmd: 'word', word: 0, address: 0, value: 15 },
    { cmd: 'word', word: 1, address: 0, value: 15 },
    { cmd: 'word', word: 2, address: 0, value: 15 },
    { cmd: 'word', word: 3, address: 0, value: 0 },
    { cmd: 'word', word: 4, address: 0, value: 0 },
    { cmd: 'word', word: 6, address: 3, value: 9 },
    { cmd: 'word', word: 6, address: 0, value: 0 },
    { cmd: 'word', word: 6, address: 8, value: 1 },
    { cmd: 'word', word: 7, address: 0, value: 0 },
    { cmd: 'word', word: 17, address: 2, value: 1 },
    { cmd: 'word', word: 18, address: 7, value: 16 }
  ];
  for (const c of refused) assert.throws(() => P.encode(c), /not allowed/, JSON.stringify(c));
  assert.throws(() => P.frame({ cmd: 'word', word: 0, address: 0, value: 15 }), /not allowed/);
});

test('phase 7: car programming is its own command: J words 0/1/2, a driver car 0-5, value 0-15, repeat 2 (carreralib setspeed/setbrake/setfuel)', () => {
  // J + B(word | address << 5) + Y(value) + Y(repeat 2) + checksum of the characters after the J
  assert.equal(P.encode({ cmd: 'program', setting: 'speed', address: 0, value: 10 }), 'J00:2<'); // 0x30+0x30+0x3A+0x32 = 204 → 12
  assert.equal(P.encode({ cmd: 'program', setting: 'brake', address: 2, value: 7 }), 'J1472>'); // byte 0x41; 206 → 14
  assert.equal(P.encode({ cmd: 'program', setting: 'tank', address: 5, value: 15 }), 'J2:?2='); // byte 0xA2; 221 → 13
  assert.equal(P.toText(P.frame({ cmd: 'program', setting: 'speed', address: 0, value: 10 })), '"J00:2<$');
  assert.equal(P.toText(P.frame({ cmd: 'program', setting: 'speed', address: 0, value: 10 }, 'ble')), 'J00:2<');
  for (const [setting, word] of Object.entries(P.PROGRAM_WORDS) as [string, number][])
    for (let a = 0; a < 6; a++)
      for (let v = 0; v < 16; v++) {
        const s = P.encode({ cmd: 'program', setting, address: a, value: v }),
          b = (s.charCodeAt(1) & 15) | ((s.charCodeAt(2) & 15) << 4);
        assert.deepEqual([b & 31, b >> 5, s.charCodeAt(3) & 15, s.charCodeAt(4) & 15, s[5]], [word, a, v, 2, P.checksum(s.slice(1, 5))]);
      }
  // only the driver cars 0-5 (the ghost and the pace car are coded with the CU keys), 0-15, the three settings
  const refused = [
    { cmd: 'program', setting: 'speed', address: 6, value: 5 },
    { cmd: 'program', setting: 'speed', address: 7, value: 5 },
    { cmd: 'program', setting: 'speed', address: -1, value: 5 },
    { cmd: 'program', setting: 'brake', address: 0, value: 16 },
    { cmd: 'program', setting: 'tank', address: 0, value: 1.5 },
    { cmd: 'program', setting: 'tank', address: 0 },
    { cmd: 'program', setting: 'wings', address: 0, value: 5 },
    { cmd: 'program', setting: 'performance', address: 7, value: 1 },
    { cmd: 'program', address: 0, value: 5 }
  ];
  for (const c of refused) assert.throws(() => P.encode(c), /not allowed/, JSON.stringify(c));
});

test('phase 7: the levels of the Control Unit, the tank bug of cars 5/6, and the lap display words', () => {
  // (C10) the firmware's tables [FW §5.2]: SPEED {1,2,3,5,6,7,9,11,13,15}[k], BRAKE k + 6, FUEL k + 2; level n of 10 = k + 1
  const lv = (setting: string) => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(l => P.valueOfLevel(l, setting));
  assert.deepEqual(lv('speed'), [1, 2, 3, 5, 6, 7, 9, 11, 13, 15]);
  assert.deepEqual(lv('brake'), [6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  assert.deepEqual(lv('tank'), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(
    [1, 7, 10].map(l => P.valueOfLevel(l)),
    [1, 9, 15],
    'speed by default'
  );
  for (const setting of ['speed', 'brake', 'tank'])
    for (let l = 1; l <= 10; l++) assert.deepEqual(P.levelInfo(P.valueOfLevel(l, setting), setting), { level: l, exact: true });
  // values the keys never write: the nearest level, not exact; a tank of 0 or 1 is the CU's 8 (level 7); factory speed 15, brake 15, tank 8
  assert.deepEqual(P.levelInfo(4, 'speed'), { level: 3, exact: false });
  assert.deepEqual(P.levelInfo(0, 'brake'), { level: 1, exact: false });
  assert.deepEqual(P.levelInfo(1, 'tank'), { level: 7, exact: true });
  assert.deepEqual([P.levelOfValue(15, 'speed'), P.levelOfValue(15, 'brake'), P.levelOfValue(8, 'tank')], [10, 10, 7]);
  // the words that make the CU save (1.5 s, aborts a start) [FW §5.4]: 0/1/3 to cars 1-6, 2 to cars 1-4
  assert.deepEqual(
    [
      [0, 5],
      [1, 0],
      [3, 2],
      [2, 3],
      [2, 4],
      [2, 5],
      [6, 0],
      [0, 6]
    ].map(([w, a]) => P.forcesSave(w, a)),
    [true, true, true, true, false, false, false, false]
  );
  assert.deepEqual(P.FALSE_START_LAMP, [1, 2, 4, 5, 3, 3]);
  // the tank of cars 5/6 (addresses 4/5) from firmware 3.36; hardware 8 ignores J anyway
  assert.equal(P.tankWorks(3, P.versionInfo('5339')), true);
  assert.equal(P.tankWorks(4, P.versionInfo('5339')), false);
  assert.equal(P.tankWorks(5, P.versionInfo('5336')), false);
  assert.equal(P.tankWorks(5, P.versionInfo('5331')), true);
  assert.equal(P.tankWorks(4, null), false, 'unknown firmware: assume the bug');
  // the leader's lap: word 17 the high nibble, then 18 the low one, at address 7; round after 249
  assert.deepEqual(P.lapWords(42), [
    { cmd: 'word', word: 17, address: 7, value: 2 },
    { cmd: 'word', word: 18, address: 7, value: 10 }
  ]);
  assert.deepEqual(
    P.lapWords(251).map((w: { value: number }) => w.value),
    [0, 1]
  );
  assert.deepEqual(P.lapWords(42).map(P.encode), ['J1?21' + P.checksum('1?21'), 'J2?:1' + P.checksum('2?:1')]);
});

test('the status: 16 and 18 characters, chosen by length; the checksum includes the ":"', () => {
  // fuel 15,14,13,12,11,10,0,0; start 3; mode 5; pit 0x21 (cars 1 and 6); display 6.
  // 10 + 75 + 3 + 5 + 1 + 2 + 6 = 102 -> 6
  const s16 = '?:?>=<;:00351266',
    s18 = '?:?>=<;:0035126006';
  const want = { kind: 'status', fuel: [15, 14, 13, 12, 11, 10, 0, 0], start: 3, mode: 5, pitMask: 0x21, display: 6 };
  assert.deepEqual(P.decode(s16), { ...want, raw: s16, extra: null });
  assert.deepEqual(P.decode(s18 + '$'), { ...want, raw: s18 + '$', extra: 0 });
  assert.equal(P.cuStatus({ ...want, extra: null }), s16);
  assert.equal(P.cuStatus({ ...want, extra: 0 }), s18);
  // all zero, 16 characters: 10 + 8 = 18 -> 2
  assert.equal(P.decode('?:00000000000082').kind, 'status');
  // without the ':' in the sum (paddock's simulator): 92 -> 12 = '<'
  assert.deepEqual(P.decode('?:?>=<;:0035126<'), { kind: 'invalid', raw: '?:?>=<;:0035126<', reason: 'checksum' });
  // 17 or 19 characters: dropped, not tried as the other layout
  assert.equal(P.decode(s18.slice(0, 17)).reason, 'length');
  assert.equal(P.decode(s16 + '0').reason, 'length');
  // (C9) start light 10/11 is hardware 8's short circuit, 12 cannot be
  const d = ':00000000' + ':' + '0008';
  assert.equal(P.decode('?' + d + P.checksum(d)).kind, 'status');
  assert.equal(P.decode('?' + d + P.checksum(d)).start, 10);
  const d12 = ':00000000' + '<' + '0008';
  assert.equal(P.decode('?' + d12 + P.checksum(d12)).reason, 'start light');
});

test('bad checksums, lengths, addresses and sectors are dropped with a reason', () => {
  const recs = ['?2003037?>1=', '?20030:9211<', '?200301<?618', '05321;', '?:?>=<;:00351266', '?:?>=<;:0035126006'];
  for (const r of recs) {
    const last = r.charCodeAt(r.length - 1);
    const broken = r.slice(0, -1) + String.fromCharCode(0x30 | ((last + 1) & 15));
    assert.deepEqual(P.decode(broken), { kind: 'invalid', raw: broken, reason: 'checksum' }, r);
  }
  assert.equal(P.decode(P.cuTimer(0, 1000, 1)).reason, 'address');
  assert.equal(P.decode(P.cuTimer(9, 1000, 1)).reason, 'address');
  assert.equal(P.decode(P.cuTimer(1, 1000, 0)).reason, 'sector');
  assert.equal(P.decode(P.cuTimer(1, 1000, 4)).reason, 'sector');
  assert.equal(P.decode('?2003037?>1').reason, 'length');
  assert.equal(P.decode('?2003037?>1=0').reason, 'length');
  assert.equal(P.decode('?2003037A>1=').reason, 'characters');
  assert.equal(P.decode('').reason, 'empty');
  assert.equal(P.decode('X').reason, 'unrecognised');
  assert.equal(P.decode('?').reason, 'unrecognised');
  // the acknowledgements and the unknown-command reply
  for (const a of ['J', 'T', '=', ':']) assert.deepEqual(P.decode(a), { kind: 'ack', raw: a, command: a });
  assert.deepEqual(P.decode('#'), { kind: 'unknown', raw: '#' });
});

test('serial framer: a frame ends at "$" or "#", an echoed quote is dropped, pieces are joined', () => {
  const f = new P.SerialFramer();
  assert.deepEqual(f.push('?2003'), []);
  assert.deepEqual(f.push('037?>1=$?20030'), ['?2003037?>1=']);
  assert.deepEqual(f.push(P.text(':9211<$')), ['?20030:9211<']);
  // '#' has no '$': it must not merge into the next record (OpenLap's Web Serial reader does)
  assert.deepEqual(f.push('#?200301<?618$'), ['#', '?200301<?618']);
  // cut short by '#': the piece is kept as a frame that will not decode, so it is counted
  assert.deepEqual(f.push('?20#'), ['?20', '#']);
  assert.deepEqual(f.push('"05321;$'), ['05321;']);
  // a parameter command: the echo at once, the '$' when the parameters are in
  assert.deepEqual(f.push('J'), []);
  assert.deepEqual(f.push('$'), ['J']);
  assert.deepEqual(f.push('$$'), []);
  // noise without an end is thrown away, not kept for ever
  f.push('1'.repeat(40));
  assert.ok(f.dropped >= 25);
  assert.deepEqual(f.push('$05321;$'), ['1'.repeat(40 - 25), '05321;']);
  assert.deepEqual(P.createFramer('serial').transport, 'serial');
});

test('Bluetooth framer: the repair of data replies (5- and 6-character version), bare letters, split notifications', () => {
  const f = P.createFramer('ble');
  // carreralib/OpenLap: the version without its '0'; Heß: with it
  assert.deepEqual(f.push('53372$'), ['053372']);
  assert.deepEqual(f.push('053372$'), ['053372']);
  assert.equal(P.decode('053372').version, '5337');
  // poll replies without their '?'
  assert.deepEqual(f.push('2003037?>1=$'), ['?2003037?>1=']);
  assert.deepEqual(f.push(':?>=<;:0035126006$'), ['?:?>=<;:0035126006']);
  assert.deepEqual(f.push(':?>=<;:00351266$'), ['?:?>=<;:00351266']);
  // with the '?' kept (accepted as well)
  assert.deepEqual(f.push('?2003037?>1=$'), ['?2003037?>1=']);
  // parameter commands: the bare letter, no '$'; and '#'
  for (const a of ['J', 'T', '=', ':', '#']) assert.deepEqual(f.push(a), [a]);
  assert.deepEqual(f.push('J$'), ['J']);
  // a notification split in two
  assert.deepEqual(f.push('20030:'), []);
  assert.deepEqual(f.push(P.text('9211<$')), ['?20030:9211<']);
  // a piece that never ends, then a letter: the piece comes out (it will not decode) before the letter
  assert.deepEqual(f.push('2003'), []);
  assert.deepEqual(f.push('T'), ['2003', 'T']);
  assert.deepEqual(f.push('2003'), []);
  assert.deepEqual(f.flush(), ['2003']);
  assert.deepEqual(f.flush(), []);
  // RaceHubOS's synthetic '53371$' has a wrong checksum (5+3+3+7 = 18 -> 2)
  assert.equal(P.decode(f.push('53371$')[0]).reason, 'checksum');
});

test('epochs: a clock that goes back starts one; laps are never subtracted across them', () => {
  const tr = new P.EventTracker();
  const ev = tracked(tr, [P.cuTimer(1, 10000, 1), P.cuTimer(1, 15000, 1), P.cuTimer(1, 2000, 1), P.cuTimer(1, 7000, 1)]);
  const laps = ofType(ev, 'crossing');
  assert.deepEqual(
    laps.map(e => [e.epoch, e.lapMs, e.spansEpoch]),
    [
      [0, null, false],
      [0, 5000, false],
      [1, null, true],
      [1, 5000, false]
    ]
  );
  assert.deepEqual(ofType(ev, 'epoch'), [{ type: 'epoch', epoch: 1, reason: 'clock' }]);
  // two cars a little out of order (one rail cycle): not a reset
  const tr2 = new P.EventTracker();
  const ev2 = tracked(tr2, [P.cuTimer(1, 10000, 1), P.cuTimer(2, 9950, 1)]);
  assert.equal(ofType(ev2, 'epoch').length, 0);
  assert.equal(ofType(ev2, 'out-of-order').length, 1);
  // the 32-bit wrap after 49.7 days: the same epoch, the lap across it is right
  const tr3 = new P.EventTracker();
  const ev3 = tracked(tr3, [P.cuTimer(3, 2 ** 32 - 1000, 1), P.cuTimer(3, 3000, 1)]);
  assert.equal(ofType(ev3, 'epoch').length, 0);
  assert.equal(ofType(ev3, 'crossing')[1].lapMs, 4000);
});

test('epochs: start light 1 and "=101" reset the clock; one epoch even when a lower time came first', () => {
  const st = (start: number) => P.cuStatus({ fuel: [], start, mode: 0, pitMask: 0, display: 8, extra: 0 });
  // the status shows 1 and no lower time came before it: the epoch starts at the status
  const tr = new P.EventTracker();
  let ev = tracked(tr, [st(0), P.cuTimer(1, 50000, 1), P.cuTimer(1, 55000, 1), st(1)]);
  assert.deepEqual(ofType(ev, 'epoch'), [{ type: 'epoch', epoch: 1, reason: 'start' }]);
  ev = tracked(tr, [st(2), st(7), st(0), P.cuTimer(1, 60000, 1), P.cuTimer(1, 65000, 1)]);
  assert.deepEqual(
    ofType(ev, 'crossing').map(e => [e.epoch, e.lapMs, e.spansEpoch]),
    [
      [1, null, true],
      [1, 5000, false]
    ]
  );
  // a crossing after the reset was read before the status: its lower time started the epoch, the status adds none
  const tr2 = new P.EventTracker();
  ev = tracked(tr2, [st(0), P.cuTimer(1, 50000, 1), P.cuTimer(2, 300, 1), st(1)]);
  assert.deepEqual(ofType(ev, 'epoch'), [{ type: 'epoch', epoch: 1, reason: 'clock' }]);
  // '=101' acknowledged: the epoch starts at the next status if no lower time came
  const tr3 = new P.EventTracker();
  tracked(tr3, [st(0), P.cuTimer(1, 50000, 1)]);
  tr3.noteClockReset();
  ev = tracked(tr3, [st(0), P.cuTimer(1, 51000, 1)]);
  assert.deepEqual(ofType(ev, 'epoch'), [{ type: 'epoch', epoch: 1, reason: 'reset' }]);
  assert.equal(ofType(ev, 'crossing')[0].lapMs, null);
  const tr4 = new P.EventTracker();
  tracked(tr4, [st(0), P.cuTimer(1, 50000, 1)]);
  tr4.noteClockReset();
  ev = tracked(tr4, [P.cuTimer(1, 400, 1), st(0)]);
  assert.deepEqual(ofType(ev, 'epoch'), [{ type: 'epoch', epoch: 1, reason: 'clock' }]);
});

test('the V336 duplicate pattern: the same (car, time, sensor) twice is dropped, and the long lap is flagged', () => {
  const tr = new P.EventTracker();
  const ev = tracked(tr, [
    P.cuTimer(4, 10000, 1),
    P.cuTimer(4, 15000, 1),
    P.cuTimer(4, 20000, 1),
    P.cuTimer(4, 25000, 1),
    // two laps between polls on 3.36: the first (30000) was lost, both records carry 35000
    P.cuTimer(4, 35000, 1),
    P.cuTimer(4, 35000, 1),
    P.cuTimer(4, 40000, 1)
  ]);
  assert.deepEqual(ofType(ev, 'duplicate'), [{ type: 'duplicate', address: 4, time: 35000, sector: 1 }]);
  assert.deepEqual(
    ofType(ev, 'crossing').map(e => [e.lapMs, e.suspect]),
    [
      [null, false],
      [5000, false],
      [5000, false],
      [5000, false],
      [10000, true],
      [5000, false]
    ]
  );
  // a Bluetooth repeat after a reconnect is a duplicate too, even of an older record
  assert.equal(ofType(tr.push(P.decode(P.cuTimer(4, 20000, 1))), 'duplicate').length, 1);
  assert.equal(tr.state().counts.duplicates, 2);
});

test('the 8-event overflow: 8 timer records without a status mean the ring was full', () => {
  const st = P.cuStatus({ fuel: [], start: 0, mode: 0, pitMask: 0, display: 8, extra: 0 });
  const tr = new P.EventTracker();
  const recs = (from: number, n: number) => Array.from({ length: n }, (_, i) => P.cuTimer((i % 6) + 1, from + i * 100, 1));
  let ev = tracked(tr, [st, ...recs(1000, 7), st]);
  assert.equal(ofType(ev, 'ring-full').length, 0);
  ev = tracked(tr, [...recs(5000, 8)]);
  assert.equal(ofType(ev, 'ring-full').length, 1);
  ev = tracked(tr, [...recs(9000, 4), st, ...recs(12000, 8)]);
  assert.equal(ofType(ev, 'ring-full').length, 1);
  assert.equal(tr.state().counts.ringFull, 2);
});

test('sectors, ghost and pace car', () => {
  const tr = new P.EventTracker();
  const ev = ofType(
    tracked(tr, [
      P.cuTimer(1, 1000, 1),
      P.cuTimer(1, 3000, 2),
      P.cuTimer(1, 4500, 3),
      P.cuTimer(1, 6000, 1),
      P.cuTimer(7, 6100, 1),
      P.cuTimer(8, 6200, 1)
    ]),
    'crossing'
  );
  assert.deepEqual(
    ev.map(e => [e.address, e.car, e.sector, e.lapMs, e.splitMs]),
    [
      [1, 'driver', 1, null, null],
      [1, 'driver', 2, null, 2000],
      [1, 'driver', 3, null, 1500],
      [1, 'driver', 1, 5000, null],
      [7, 'ghost', 1, null, null],
      [8, 'pace', 1, null, null]
    ]
  );
});

test('start light: transitions, the go, a false start (8 then 9, no car), an ESC abort is not a go', () => {
  const st = (start: number, pitMask = 0, fuel: number[] = [], mode = 0) =>
    P.cuStatus({ fuel, start, mode, pitMask, display: 8, extra: null });
  const tr = new P.EventTracker();
  let ev = tracked(
    tr,
    [0, 1, 2, 3, 4, 5, 6, 7, 0].map(s => st(s))
  );
  assert.deepEqual(
    ofType(ev, 'start-light').map(e => [e.from, e.to]),
    [
      [null, 0],
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 0]
    ]
  );
  assert.equal(ofType(ev, 'go').length, 1);
  // a poll that missed the brief 7: 6 -> 0 is a go too
  ev = tracked(
    tr,
    [1, 2, 6, 0].map(s => st(s))
  );
  assert.equal(ofType(ev, 'go').length, 1);
  // a false start: one event for 8 and 9, no car number; START twice again
  ev = tracked(
    tr,
    [1, 2, 3, 8, 9, 9, 1, 2, 7, 0].map(s => st(s))
  );
  assert.deepEqual(ofType(ev, 'false-start'), [{ type: 'false-start' }]);
  assert.equal(ofType(ev, 'go').length, 1);
  // 9 seen without its 8
  assert.equal(ofType(tracked(tr, [st(1), st(4), st(9)]), 'false-start').length, 1);
  // ESC during 1: back to 0, no go
  assert.equal(ofType(tracked(tr, [st(0), st(1), st(0)]), 'go').length, 0);
});

test('pit-mask edges, fuel and mode', () => {
  const st = (pitMask: number, fuel: number[], mode = 5) => P.cuStatus({ fuel, start: 0, mode, pitMask, display: 8, extra: 0 });
  const tr = new P.EventTracker();
  const full = [15, 15, 15, 15, 15, 15, 0, 0];
  let ev = tracked(tr, [st(0b100, full)]);
  // the first status sets the baseline: no pit edges, but the fuel and the mode
  assert.equal(ofType(ev, 'pit').length, 0);
  assert.deepEqual(ofType(ev, 'fuel'), [{ type: 'fuel', fuel: full }]);
  assert.deepEqual(ofType(ev, 'mode'), [
    { type: 'mode', mode: 5, fuelMode: true, realFuel: false, pitLane: true, lapCounter: false, display: 8 }
  ]);
  ev = tracked(tr, [st(0b100101, full), st(0b100101, full), st(0b000001, [14, 15, 15, 15, 15, 15, 0, 0])]);
  assert.deepEqual(
    ofType(ev, 'pit').map(e => [e.address, e.inPit]),
    [
      [1, true],
      [6, true],
      [3, false],
      [6, false]
    ]
  );
  assert.equal(ofType(ev, 'fuel').length, 1);
  assert.equal(ofType(ev, 'mode').length, 0);
  assert.equal(ofType(tracked(tr, [st(1, [14, 15, 15, 15, 15, 15, 0, 0], 4)]), 'mode').length, 1);
});

test('versions: what each firmware allows', () => {
  const v = (s: string) => P.versionInfo(s);
  assert.deepEqual([v('5321').readOnly, v('5321').keys, v('5321').longStatus], [true, false, false]);
  assert.deepEqual([v('5330').keys, v('5331').keys, v('5331').readOnly], [false, true, false]);
  assert.deepEqual([v('5336').duplicateBug, v('5337').duplicateBug, v('5337').longStatus], [true, false, true]);
  assert.deepEqual([v('5339').words, v('8000').words, v('8000').keys], [true, false, true]);
  // the tracker passes the version on
  assert.equal(new P.EventTracker().push(P.decode('05321;'))[0].info.readOnly, true);
});

test('link errors and "#" are counted; acknowledgements are quiet', () => {
  const tr = new P.EventTracker();
  const ev = tracked(tr, ['?2003037?>1<', '#', 'J', 'T', '0532']);
  assert.deepEqual(
    ev.map(e => e.type),
    ['link-error', 'unknown-command', 'link-error']
  );
  assert.deepEqual([tr.state().counts.invalid, tr.state().counts.unknown], [2, 1]);
});

test('the Bluetooth UUIDs and the serial settings', () => {
  assert.deepEqual(P.BLE, {
    name: 'Control_Unit',
    service: '39df7777-b1b4-b90b-57f1-7144ae4e4a6a',
    write: '39df8888-b1b4-b90b-57f1-7144ae4e4a6a',
    notify: '39df9999-b1b4-b90b-57f1-7144ae4e4a6a'
  });
  assert.deepEqual(P.SERIAL, { baudRate: 19200, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' });
});

// ---- the firmware study [FW] (firmware/hw8/docs/v339-logic.md): C8, C9, C12, C17-C19, C22, C24 ----
test('[FW] the new commands: keys 3 and 5-8, = with its bits, word 21, the probe I and its answer', () => {
  assert.equal(P.encode({ cmd: 'press', key: 3 }), 'T33');
  assert.deepEqual(
    [5, 6, 7, 8].map(key => P.encode({ cmd: 'cukey', key })),
    ['T55', 'T66', 'T77', 'T88']
  );
  // = v: bit 0 resets, bit 1 ranks by best lap; the second character is read and unused [FW §6.2]
  assert.equal(P.encode({ cmd: 'reset' }), '=101');
  assert.equal(P.encode({ cmd: 'reset', clear: true, best: false }), '=101');
  assert.equal(P.encode({ cmd: 'reset', clear: true, best: true }), '=303');
  assert.equal(P.encode({ cmd: 'reset', clear: false, best: true }), '=202');
  assert.equal(P.encode({ cmd: 'reset', clear: false }), '=000');
  assert.equal(P.encode({ cmd: 'word', word: 21, address: 7, value: 1 }), 'J5?11' + P.checksum('5?11'));
  assert.equal(P.encode({ cmd: 'word', word: 6, address: 0, value: 9 }), 'J6091' + P.checksum('6091'), 'J6091: the tanks fill at arming');
  assert.equal(P.encode({ cmd: 'probe' }), 'I');
  assert.deepEqual(P.decode('II9$'), { kind: 'ident', raw: 'II9$' });
  const b = P.createFramer('ble');
  assert.deepEqual(b.push('I9$'), ['II9'], 'Bluetooth drops the letter');
});

test('[FW] GO at phase 7 (not 7 → 0), the short circuit of hardware 8 (10/11), and what a firmware lacks', () => {
  const st = (start: number) => P.cuStatus({ fuel: [], start, mode: 0, pitMask: 0, display: 8, extra: 0 });
  const tr = new P.EventTracker();
  const evs = [0, 1, 2, 3, 4, 5, 6].flatMap(x => tr.push(P.decode(st(x)), 0));
  assert.equal(evs.filter((e: { type: string }) => e.type === 'go').length, 0, 'no GO while the lights are on');
  const at7 = tr.push(P.decode(st(7)), 0);
  assert.deepEqual(
    at7.map((e: { type: string }) => e.type),
    ['start-light', 'go'],
    'GO on entering 7'
  );
  assert.equal(tr.push(P.decode(st(0)), 0).filter((e: { type: string }) => e.type === 'go').length, 0, '7 → 0 is no second GO');
  const sc = [10, 11, 0].map(x => tr.push(P.decode(st(x)), 0).filter((e: { type: string }) => e.type === 'short'));
  assert.deepEqual(sc, [[{ type: 'short', on: true, phase: 10 }], [], [{ type: 'short', on: false, phase: 0 }]]);
  assert.deepEqual(P.missing(P.versionInfo('5339')), []);
  assert.equal(P.missing(P.versionInfo('5336')).length, 4);
  assert.ok(P.missing(P.versionInfo('5336')).some((t: string) => /host throttle/.test(t)));
  assert.deepEqual(P.missing(P.versionInfo('8001')), []);
});
