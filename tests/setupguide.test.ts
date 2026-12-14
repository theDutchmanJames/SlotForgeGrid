'use strict';
// 2.4.0: the setup guide reworked (renderer/setupwizard.js, SlotForgeRestyle.md "Start Lights"): connect inside the guide (the remembered device, or a port
// chosen there), cars from the shared library, the Lanes & sensors step with the Lane Check, a Commentary step whose set the test race uses, and a pill
// that brings you back to the guide from the page it sent you to.
const test = require('node:test'),
  assert = require('node:assert/strict');
const WZ = require('../renderer/setupwizard.js');
const { code, has } = require('./source.cjs');

test('the steps (SlotForge Grid): the timing hardware and its controllers before the drivers, then Commentary and the test race', () => {
  assert.deepEqual(
    WZ.STEPS.map((s: string[]) => s[0]),
    ['welcome', 'track', 'hardware', 'sensors', 'drivers', 'cars', 'audio', 'finish']
  );
  assert.equal(WZ.STEPS[3][1], 'Controllers');
  assert.deepEqual(
    WZ.PRESETS.map((p: string[]) => p[0]),
    ['Essential', 'Club', 'Broadcast']
  );
});

test('a guide from before the Commentary step keeps its place; the commentary choice is kept', () => {
  assert.equal(WZ.progressOf({ setupGuide: { step: 6 } }).step, 7, 'it was at its test race: still the test race');
  assert.equal(WZ.progressOf({ setupGuide: { step: 5 } }).step, 3, 'it was at the sensors: now the controllers');
  // (version 2 kept its steps by name: drivers 2 → 4, cars 3 → 5, hardware 4 → 2, sensors 5 → 3; commentary and the test race stay)
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6, 7].map(step => WZ.progressOf({ setupGuide: { v: 2, step } }).step),
    [0, 1, 4, 5, 2, 3, 6, 7]
  );
  assert.equal(WZ.progressOf({ setupGuide: { v: WZ.VERSION, step: 6 } }).step, 6, 'a new guide at Commentary');
  assert.deepEqual(WZ.progressOf({ setupGuide: { v: 2, step: 6, audio: { preset: 'Broadcast', voice: 'Hazel', setId: 's1' } } }).audio, {
    preset: 'Broadcast',
    voice: 'Hazel',
    setId: 's1',
    own: '',
    none: false
  });
  assert.equal(WZ.progressOf({ setupGuide: { v: 2, step: 6, audio: { preset: 'Loud' } } }).audio.preset, 'Club', 'an unknown preset: Club');
  assert.deepEqual(
    WZ.progressOf({ setupGuide: { v: 3, step: 5, carIds: ['c1', '', 'c3'] } }).carIds,
    ['c1', '', 'c3'],
    'a car per lane, in place'
  );
});

test('the guide is wired: connect inside, cars from the library, the commentary set on the test race, the pill', () => {
  const g = code('renderer/setupwizard.js');
  assert(has(g, 'const port = await navigator.serial.requestPort();'), 'Choose its port…');
  assert(has(g, 'ok = await USE_PORT[hw](port);'));
  assert(has(g, 'if (on) return go(3);'), 'connected: on to the controllers');
  assert(has(g, 'Pairing.stripHtml(S.settings, n)'), 'the controllers step pairs every car');
  assert(has(g, 'data-wzcarpick'), 'cars from the shared library');
  assert(has(g, 'Sound.profile(Sound.defaultSet(`Commentary · ${A.preset}`), A.preset)'), 'the preset as an audio set');
  assert(has(g, '...(au ? { audioSet: au } : {})'), 'the test race uses it');
  assert(
    has(g, 'S.guideBack = { step: p.step, title: stepTitle(STEPS[p.step][0], STEPS[p.step][1], Hardware.timingChosen(S.settings)) };')
  );
  assert(has(g, 'CarreraUi.connectHtml({ guide: true })'), 'the Carrera Control Unit: the Connect card (cable or Bluetooth, then Connect)');
  assert(has(g, '${oxConnectHtml()}'), 'the oXigen dongle: the Connect card (what to do first, then Connect: tests/oxigenconnect.test.ts)');
  assert(has(g, "nav(on ? 'Next: on the track' : 'Next')"), 'oXigen connected: Next: on the track');
  assert(has(g, 'oxBindConnect(view.querySelector(\'[data-ox-connect="guide"]\')'), 'the card draws the step again once connected');
  assert(has(g, '← Back to the guide'));
  assert(has(code('renderer/app.js'), 'SetupWizard.pill()'));
  assert(
    has(code('renderer/styles.css'), 'grid-template-columns:repeat(8,minmax(0,1fr));gap:6px;margin:14px 0 0'),
    'eight step lights in one row'
  );
});

test('the track step asks for the cars that race at once (not the lanes), at most what the hardware can race', () => {
  assert.equal(WZ.carsMax(0), 39, 'no hardware chosen yet: the most cars');
  assert.equal(WZ.carsMax(8), 8, 'a Carrera Control Unit');
  assert.equal(WZ.carsMax(99), 39);
  assert.deepEqual(WZ.trackRecord({ name: ' Club ', cars: '12', lanes: '2', length: '24.5' }, 0).record, {
    name: 'Club',
    cars: 12,
    lanes: 2,
    length: 24.5
  });
  assert.deepEqual(WZ.trackRecord({ name: '', cars: 6, lanes: 4, length: '' }, 8).record, { name: 'My track', cars: 6, lanes: 4 });
  assert.match(WZ.trackRecord({ cars: 9, lanes: 2 }, 8).error, /1 to 8/, 'more cars than the Control Unit races');
  assert.match(WZ.trackRecord({ cars: 40, lanes: 2 }, 0).error, /1 to 39/);
  assert.match(WZ.trackRecord({ cars: 0, lanes: 2 }, 0).error, /Cars that race at once/);
  assert.match(WZ.trackRecord({ cars: 4, lanes: 0 }, 0).error, /lanes/);
  // the drivers, the controllers and the test race are as many as the cars of the track, capped by the hardware
  assert.equal(WZ.gridOfTrack({ lanes: 2, cars: 12 }, 0), 12, 'twelve cars on a two-lane track');
  assert.equal(WZ.gridOfTrack({ lanes: 2, cars: 12 }, 8), 8, 'a Control Unit races eight');
  assert.equal(WZ.gridOfTrack({ lanes: 4 }, 0), 4, 'an older track without its cars: its lanes');
  assert.equal(WZ.gridOfTrack(null, 0), 0, 'no track');
  assert.equal(WZ.assignmentRows(WZ.gridOfTrack({ lanes: 2, cars: 12 }, 0), ['a', 'b', 'c'], ['x']).length, 3, 'every driver gets a car');
  const g = code('renderer/setupwizard.js');
  assert(has(g, 'Cars that race at once'), 'the question');
  assert(!has(g, 'The number of lanes decides how many cars race at once'), 'no longer the lanes');
});
