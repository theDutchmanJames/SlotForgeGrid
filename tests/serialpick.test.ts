'use strict';
// Carrera Connect (docs/previews/carrera-connect-and-join.html 1A): the main process picks the PC-Unit's port by itself when the page asked for
// it and exactly one port of its chip matches (serial-pick.ts, main.ts 'select-serial-port'); several show the picker with only those; none
// answers none; a request without the wish (Choose it myself) always shows the whole list.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanWish, decide } = require('../serial-pick.js');

const ftdi = { portId: 'p5', displayName: 'USB Serial Port', vendorId: 0x0403, productId: 0x6001 },
  intel = { portId: 'p3', displayName: 'Intel Active Management', vendorId: 0x8086, productId: 0x1234 },
  bt = { portId: 'p7', displayName: 'Standard Serial over Bluetooth link' },
  ftdi2 = { portId: 'p9', displayName: 'USB Serial Port', vendorId: '1027', productId: '24597' }; // (FT230X, 0403:6015);
const pc = cleanWish({ vendorId: 0x0403 });

test('the wish: a USB vendor (and product), else none', () => {
  assert.deepEqual(cleanWish({ vendorId: 0x0403, productId: 0x6001 }), { vendorId: 0x0403, productId: 0x6001 });
  assert.deepEqual(cleanWish({ vendorId: '1027' }), { vendorId: 1027 });
  assert.equal(cleanWish(null), null);
  assert.equal(cleanWish({ vendorId: 'x' }), null);
  assert.equal(cleanWish({ vendorId: 70000 }), null);
  assert.deepEqual(cleanWish({ vendorId: 0x0403, productId: -1 }), { vendorId: 0x0403 }, 'a bad product: the vendor only');
});

test('one port of the PC-Unit chip: picked by itself; none: none; several: the picker with only those', () => {
  assert.deepEqual(decide([intel, ftdi, bt], pc), { pick: 'p5' });
  assert.deepEqual(decide([intel, bt], pc), { none: true });
  assert.deepEqual(decide([intel, ftdi, ftdi2], pc), { ask: [ftdi, ftdi2] }, 'ids as text count too');
  assert.deepEqual(decide([ftdi, ftdi2], { vendorId: 0x0403, productId: 0x6001 }), { pick: 'p5' });
});

test('Choose it myself (no wish): the whole list, even when one port would match', () => {
  assert.deepEqual(decide([ftdi], null), { ask: [ftdi] });
  assert.deepEqual(decide([intel, ftdi, bt], null), { ask: [intel, ftdi, bt] });
  assert.deepEqual(decide(null, null), { ask: [] });
});
