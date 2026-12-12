'use strict';
// SlotForge Digital: controller pairing (renderer/pairing.ts). The model (slot → address per device in controllerPairings, the default Car n =
// address n, two cars with one address, an address not seen), the addresses a race gives its entries, a press that pairs (and one that is
// refused), the Home controls and warnings, the Home cards, and the oXigen race binding with a paired car (its slot's default ID is not its own).
const test = require('node:test');
const assert = require('node:assert/strict');
require('../renderer/hardware.js');
const Devices = require('../renderer/devices.js');
const P = require('../renderer/pairing.js');
const HC = require('../renderer/homecards.js');
const OL = require('../renderer/oxigenlink.js');

type Spec = { min: number; max: number; drivers: number; word: string; names?: Record<number, string>; press: boolean };
type Pairs = Record<string, Record<string, number>>;
type Settings = { timingHw?: string; controllerPairings?: Pairs };
type Row = { slot: number; address: number | null; source: string; dup: number[]; unseen: boolean };
type Ev = { type: string; id: number; atMs: number; laps: number; [k: string]: unknown };
type Ctl = { address: number; online: boolean; lastSeenAt: number | null; batteryLow?: boolean; fuel?: number | null };
// two fake devices, as oxigenui.ts and carreraui.ts register theirs
const fake = (id: string, pairing: Spec) => {
  const presses = new Set<(a: number) => void>();
  const d = {
    id,
    name: id === 'oxigen' ? 'oXigen dongle' : 'Carrera Control Unit',
    sub: '',
    on: true,
    list: [] as Ctl[],
    pairing,
    connected: () => d.on,
    connect: () => true,
    close: () => true,
    renderPage: () => {},
    controllers: () => d.list,
    onPress: (f: (a: number) => void) => {
      presses.add(f);
      return () => presses.delete(f);
    },
    press: (a: number) => presses.forEach(f => f(a)),
    simPress: (a: number) => (d.press(a), true),
    info: () => ({ version: '4.15', virtual: true }),
    listeners: () => presses.size
  };
  Devices.register(d);
  return d;
};
const OX = fake('oxigen', { min: 1, max: 39, drivers: 39, word: 'Controller', press: true });
const CU = fake('carrera', { min: 1, max: 8, drivers: 6, word: 'Address', names: { 7: 'ghost car', 8: 'pace car' }, press: false });
const S = (pairs: Pairs = {}, hw = 'oxigen'): Settings => ({ timingHw: hw, controllerPairings: pairs });

test('the device in use pairs; no device, or one without pairing, pairs nothing', () => {
  assert.equal(P.deviceIdOf(S()), 'oxigen');
  assert.equal(P.deviceIdOf(S({}, 'carrera')), 'carrera');
  assert.equal(P.deviceIdOf({ timingHw: 'none' }), '');
  assert.equal(P.deviceIdOf(null), '');
  assert.equal(P.label(OX.pairing, 5), 'Controller 5');
  assert.equal(P.label(CU.pairing, 7), 'Address 7 (ghost car)');
});

test('a slot without a pairing has its default (Car n = address n), unless another slot was paired with it', () => {
  assert.deepEqual(P.addressFor(S(), 'oxigen', 0), { address: 1, source: 'default' });
  assert.deepEqual(P.addressFor(S(), 'oxigen', 38), { address: 39, source: 'default' });
  assert.deepEqual(P.addressFor(S(), 'oxigen', 39), { address: null, source: 'none' }, 'a 40th car has no default');
  const s = S({ oxigen: { '0': 3 } });
  assert.deepEqual(P.addressFor(s, 'oxigen', 0), { address: 3, source: 'paired' });
  assert.deepEqual(P.addressFor(s, 'oxigen', 2), { address: null, source: 'none' }, 'Car 3 lost controller 3 to Car 1');
  assert.deepEqual(P.addressFor(s, 'oxigen', 1), { address: 2, source: 'default' });
  // Carrera: the six driver addresses by default; 7 and 8 only by hand
  assert.deepEqual(P.addressFor(S({}, 'carrera'), 'carrera', 5), { address: 6, source: 'default' });
  assert.deepEqual(P.addressFor(S({}, 'carrera'), 'carrera', 6), { address: null, source: 'none' });
  assert.deepEqual(P.addressFor(S({ carrera: { '6': 7 } }, 'carrera'), 'carrera', 6), { address: 7, source: 'paired' });
});

test('the setting is cleaned: an address out of range, a bad slot or another device are left out', () => {
  const s = S({ oxigen: { '0': 0, '1': 40, '2': 2.5, x: 4, '-1': 4, '3': 7 }, carrera: { '0': 9 } });
  assert.deepEqual([...P.mapOf(s, 'oxigen')], [[3, 7]]);
  assert.deepEqual([...P.mapOf(s, 'carrera')], []);
  assert.deepEqual([...P.mapOf({ controllerPairings: 'x' } as unknown as Settings, 'oxigen')], []);
});

test('withPair sets and clears one slot, and leaves the other devices alone', () => {
  const s = S({ carrera: { '0': 2 } });
  const a = P.withPair(s, 'oxigen', 1, 9);
  assert.deepEqual(a, { carrera: { '0': 2 }, oxigen: { '1': 9 } });
  assert.deepEqual(P.withPair({ ...s, controllerPairings: a }, 'oxigen', 1, null), { carrera: { '0': 2 }, oxigen: {} });
  assert.deepEqual(s.controllerPairings, { carrera: { '0': 2 } }, 'the settings given are not changed');
});

test('the rows: two cars with one address, a car with none, an address the device has not seen', () => {
  const s = S({ oxigen: { '0': 2 } }); // (controller 2 was given to Car 1 by hand: Car 2 has none)
  const rows = P.rowsOf(s, 'oxigen', [0, 1, 2, 3], [2, 3]);
  assert.deepEqual(
    rows.map((r: Row) => [r.slot, r.address, r.source, r.dup, r.unseen]),
    [
      [0, 2, 'paired', [], false],
      [1, null, 'none', [], false],
      [2, 3, 'default', [], false],
      [3, 4, 'default', [], true]
    ]
  );
  const dup = P.rowsOf(S({ oxigen: { '0': 5, '3': 5 } }), 'oxigen', [0, 1, 2, 3], null);
  assert.deepEqual(dup[0].dup, [3]);
  assert.deepEqual(dup[3].dup, [0]);
  assert.equal(dup[1].unseen, false, 'not connected (seen null): nothing is said about seen');
  const w = P.warnings(S({ oxigen: { '0': 5, '3': 5 } }), [0, 1, 2, 3]);
  assert(
    w.some((x: string) => x.startsWith('Controller 5 is set for Car 1 and Car 4')),
    w.join(' / ')
  );
});

test('a race gives every entry the address of its slot; an entry with an address, or without a slot, stays as it is', () => {
  const s = S({ oxigen: { '1': 7 } });
  const out = P.withAddresses([{ lane: 0 }, { lane: 1 }, { lane: 2, address: 12 }, { lane: -1 }, { driverId: 'x' }], s);
  assert.deepEqual(out, [{ lane: 0, address: 1 }, { lane: 1, address: 7 }, { lane: 2, address: 12 }, { lane: -1 }, { driverId: 'x' }]);
  const none = [{ lane: 0 }];
  assert.equal(P.withAddresses(none, { timingHw: 'none' }), none, 'no device: the entries are not touched');
});

test('a press pairs a controller; one that another car has is refused, with that car named', async () => {
  const got: (number | null)[] = [];
  assert.equal(
    P.listen('oxigen', 2, (a: number | null) => got.push(a)),
    true
  );
  assert.deepEqual(P.listeningFor(), { id: 'oxigen', slot: 2 });
  OX.press(9);
  OX.press(10); // (only the first press counts)
  assert.deepEqual(got, [9]);
  assert.equal(P.listeningFor(), null);
  assert.equal(OX.listeners(), 0, 'it stops listening');
  const ok = P.claim(S(), 'oxigen', 2, 9, [0, 1, 2]);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.pairings, { oxigen: { '2': 9 } });
  assert.equal(ok.text, 'Controller 9 is paired with Car 3.');
  const no = P.claim(S({ oxigen: { '0': 9 } }), 'oxigen', 2, 9, [0, 1, 2]);
  assert.equal(no.ok, false);
  assert.match(no.text, /already paired with Car 1/);
  assert.equal(P.claim(S(), 'oxigen', 2, 0).ok, false, 'controller ID 0 is never paired');
  // a listen that hears nothing ends by itself
  const late: (number | null)[] = [];
  P.listen('oxigen', 0, (a: number | null) => late.push(a), 20);
  await new Promise(r => setTimeout(r, 60));
  assert.deepEqual(late, [null]);
});

test('Home: a control on a row (oXigen: the list and Pair; Carrera: the list only), marked when it is wrong', () => {
  OX.list = [{ address: 1, online: true, lastSeenAt: 0 }];
  const h = P.rowControl(S(), 0, { slots: [0, 1] });
  assert.match(h, /data-pair-addr="0"/);
  assert.match(h, /<option value="" selected>Auto \(Controller 1\)<\/option>/);
  assert.match(h, /data-pair-press="0"/);
  assert.doesNotMatch(h, /hs-pair (bad|warn)/, 'controller 1 is seen');
  const unseen = P.rowControl(S(), 1, { slots: [0, 1] });
  assert.match(unseen, /class="hs-pair warn"/);
  assert.match(unseen, /Not seen: switch it on/);
  const dup = P.rowControl(S({ oxigen: { '0': 2 } }), 1, { slots: [0, 1] });
  assert.match(dup, /class="hs-pair bad"/, 'Car 2 has no controller: controller 2 was given to Car 1');
  const cu = P.rowControl(S({ carrera: { '0': 8 } }, 'carrera'), 0, { slots: [0], disabled: true });
  assert.match(cu, /<option value="8" selected>Address 8 \(pace car\)<\/option>/);
  assert.doesNotMatch(cu, /data-pair-press/);
  assert.match(cu, /<select data-pair-addr="0"[^>]* disabled>/);
  assert.equal(P.rowControl({ timingHw: 'none' }, 0), '');
  assert.match(P.stripHtml(S(), 3), /Car 3<\/b>/);
  assert.equal(P.stripHtml({ timingHw: 'none' }, 3), '');
});

test('the Home cards: Controllers & batteries and Dongle / Control Unit', () => {
  OX.list = [
    { address: 1, online: true, lastSeenAt: 0, batteryLow: false },
    { address: 4, online: false, lastSeenAt: 0, batteryLow: true }
  ];
  P.setNames(['Anna', 'Ben']);
  const d = { digital: P.status(S()) };
  assert.equal(d.digital.controllers[0].paired, 'Car 1 · Anna');
  assert.equal(d.digital.controllers[1].paired, '', 'controller 4 drives no car of a grid of two');
  const c = HC.html('controllers', d, null);
  assert.match(c, /Controllers &amp; batteries/);
  assert.match(c, /Controller 1<\/b><span>Car 1 · Anna/);
  assert.match(c, /Offline · Battery low/);
  assert.match(c, /1 with a low battery · 1 offline/);
  const dev = HC.html('device', d, null);
  assert.match(dev, /oXigen dongle/);
  assert.match(dev, /Firmware 4\.15/);
  assert.match(dev, /virtual one is connected/);
  const none = { digital: P.status({ timingHw: 'none' }) };
  assert.match(HC.html('controllers', none, null), /Choose the oXigen dongle or the Carrera Control Unit/);
  CU.list = [{ address: 3, online: true, lastSeenAt: 0, fuel: 12 }];
  P.setNames([]);
  assert.match(
    HC.html('controllers', { digital: P.status(S({}, 'carrera')) }, null),
    /Address 3<\/b><span>Car 3<\/span><small>Link OK · Fuel 12\/15/
  );
});

test("the oXigen race: a paired car gets its controller's laps, never those of its slot's default ID", () => {
  const events = new Set<(e: Ev) => void>();
  const link = {
    connected: true,
    synced: true,
    on: (f: (e: Ev) => void) => (events.add(f), () => events.delete(f)),
    onStatus: () => () => {},
    setState: () => true
  };
  // Car 1 (slot 0) paired with controller 3; Car 2 (slot 1) has no address (an old race): it falls back to controller 2
  const cars = [
    { lane: 0, address: 3, laps: [] as number[] },
    { lane: 1, laps: [] as number[] }
  ];
  const crossed: number[] = [];
  const ctx = {
    eng: () => ({ cars }),
    phase: () => 'running',
    flag: () => '',
    lights: () => 0,
    setup: {},
    slotIndex: (s: number) => cars.findIndex(c => c.lane === s),
    addressIndex: (a: number) => cars.findIndex(c => (c as { address?: number }).address === a),
    crossCar: (i: number) => crossed.push(i),
    pitEdge: () => {},
    trackcall: () => {},
    timingFault: () => {},
    notice: () => {},
    log: () => {},
    actions: {},
    now: () => 0
  };
  const b = OL.bindRace(link, ctx);
  const lap = (id: number) => events.forEach(f => f({ type: 'lap', id, atMs: 0, laps: 1, step: 1, missed: 0, lapMs: 5000 }));
  lap(3);
  lap(1); // (controller 1: Car 1's default, but Car 1 is paired with 3)
  lap(2);
  b.off();
  assert.deepEqual(crossed, [0, 1]);
});
