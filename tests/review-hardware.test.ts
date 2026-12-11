'use strict';
// 2.4.0 review: timing hardware fixes. Connect presses connect also with "connect when the app starts" off, a plugged-in device respects that choice, the Plugin Interface page does not edit the saved lane map,
// a port question survives a redraw, the Arduino start-up commands and late bytes belong to their own connection, and a Disconnect during a
// parallel-port connect is no error.
const test = require('node:test'),
  assert = require('node:assert/strict');
const { code, has } = require('./source.cjs');

test('Timing Desk Connect connects also when "connect when the app starts" is off', () => {
  const desk = code('renderer/hwdeskview.js');
  assert(has(desk, 'tmAutoConnect(true)'));
  assert(has(desk, 'abAutoConnect(true)'));
  assert(has(code('renderer/hardwareui.js'), '(!t.auto && !force)'));
  assert(has(code('renderer/arduinoui.js'), '(!t.auto && !force)'));
});

test('a remembered device is not connected by itself when its auto-connect is off', () => {
  const D = require('../renderer/hwdetect.js'),
    info = { usbVendorId: 0x2341, usbProductId: 0x43 },
    dev = { vid: 0x2341, pid: 0x43 };
  assert.equal(D.decide({ tmDevice: dev }, info, { chosen: 'trackmate' }).action, 'connect');
  assert.equal(D.decide({ tmDevice: dev, tmAuto: false }, info, { chosen: 'trackmate' }).action, 'none');
  assert.equal(D.decide({ abDevice: dev, abAuto: false }, info, { chosen: 'arduino' }).action, 'none');
  assert.equal(D.decide({ dsDevice: dev }, info, { chosen: 'ds' }).action, 'connect');
});

test('the port question of the Trackmate and DS pages is kept for a redraw, and a dropped one answers nothing', () => {
  const tm = code('renderer/hardwareui.js'),
    ds = code('renderer/dsui.js');
  assert(has(tm, 'hw.pick = { list, res };') && has(tm, 'function tmDrawPick()') && has(tm, 'if (hw.pick) hw.pick.res(null);'));
  assert(has(ds, 'dsc.pick = { list, res };') && has(ds, 'function dscDrawPick()') && has(ds, 'if (dsc.pick) dsc.pick.res(null);'));
  for (const c of [tm, ds]) assert(has(c, 'if (id !== null) api.hwChosen(id);'));
});

test('Arduino start-up commands and bytes read after Disconnect belong to their own connection', () => {
  const ab = code('renderer/arduinoui.js');
  assert(has(ab, 'if (!ab.open || ab.gen !== gen) return;'));
  assert(has(ab, 'if (ab.open && ab.gen === gen && value && value.length) abReceive(value);'));
  assert(has(code('renderer/hardwareui.js'), 'if (hw.open && value && value.length) tmReceive(value);'));
});

