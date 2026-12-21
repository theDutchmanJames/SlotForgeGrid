'use strict';
// SlotForge Grid, Carrera track power (docs/previews/carrera-track-power.html, option A): the PC cannot switch a Carrera track off, so a red
// flag, a pause or the power off send the pace car out. The same words on every screen: the race setup form (the warning and "Under red the
// Control Unit", whose START hold waits for hardware test T6), Race Control (Red flag · Stop the cars, the pace car and the track power pills)
// and the Race Director page (what each button does, and the notice after Red).
const test = require('node:test'),
  assert = require('node:assert/strict');
const DW = require('../renderer/devicewords.js'),
  RC = require('../renderer/racecontrol.js'),
  FU = require('../renderer/formui.js'),
  E = require('../renderer/engine.js'),
  CR = require('../renderer/carrerarace.js'),
  schema = require('../schema.js');

type Rec = Record<string, any>; // any: the stand-ins of a device test, read back by name

test('Race Control on a Carrera track: Red flag · Stop the cars, a pause and a yellow say the pace car is out', () => {
  const s = (o: Rec) => RC.stateOf({ phase: 'running', flag: '', device: 'carrera', setup: { cuRed: 'pace' }, ...o });
  const red = s({ phase: 'paused', flag: 'red' });
  assert.deepEqual([red.kicker, red.title], ['Red flag', 'Stop the cars']);
  assert.equal(
    red.sub,
    'The pace car is out; the Control Unit keeps the power on. Stop the cars at the track. Resume brings the pace car in.'
  );
  assert.match(s({ phase: 'paused' }).sub, /The race clock stops; the cars do not: the pace car is out\. Stop them at the track\./);
  assert.match(s({ flag: 'yellow' }).sub, /The pace car is out: the cars follow it\./);
  // a new race setup's standard: START holds every car, so the words are those of a race that is stopped
  const held = s({ phase: 'paused', flag: 'red', setup: { cuRed: 'start' } });
  assert.deepEqual([held.title, held.sub], ['Race stopped', 'The cars are stopped. Resume starts the race again.']);
  assert.doesNotMatch(s({ phase: 'paused', setup: { cuRed: 'start' } }).sub, /the cars do not/);
  assert.equal(RC.stateOf({ phase: 'paused', flag: 'red', device: 'oxigen' }).title, 'Race stopped', 'oXigen: the dongle stops the cars');
  const pills = RC.parts({
    state: red,
    device: [
      { text: 'Pace car out', tone: 'pace' },
      { text: 'Track power on', tone: 'warn' }
    ]
  }).pills;
  assert.match(pills, /<span class="rc-pill pace"><i><\/i>Pace car out<\/span><span class="rc-pill warn"><i><\/i>Track power on<\/span>/);
});

test('the Carrera binding shares the pace car: out under red and a pause, in at green; the stop words are the same everywhere', async () => {
  const settle = () => new Promise(res => setImmediate(res)); // (review: the pace car is out once the Control Unit acknowledged T1)
  const handlers = new Set<(e: Rec) => void>(),
    r: Rec = { phase: 'running', flag: '', notices: [] as string[] };
  const link: Rec = {
    connected: true,
    lost: false,
    gap: null,
    versionInfo: { version: '3.39', keys: true, words: true, throttle: true },
    status: { start: 0, mode: 0, fuel: [], pitMask: 0 },
    on: (f: (e: Rec) => void) => (handlers.add(f), () => handlers.delete(f)),
    onStatus: () => () => {},
    send: () => Promise.resolve(true)
  };
  const eng = E.createRace({ type: 'race', laps: 20, entries: [{ lane: 0, driverId: 'a', driverName: 'Anna' }] });
  const b = CR.bind(
    link,
    {
      eng: () => eng,
      phase: () => r.phase,
      flag: () => r.flag,
      lights: () => 0,
      setup: {},
      slotIndex: () => 0,
      addressIndex: () => -1,
      crossCar: () => {},
      pitEdge: () => {},
      trackcall: () => {},
      timingFault: () => {},
      notice: (t: string) => r.notices.push(t),
      log: () => {},
      actions: {},
      now: () => 0
    },
    { tower: () => false }
  );
  assert.equal(b.paceOut(), false);
  r.flag = 'red';
  r.phase = 'paused';
  b.sync();
  await settle();
  assert.equal(b.paceOut(), true, 'red: the pace car is out');
  assert.equal(r.notices.at(-1), 'Carrera Control Unit: ' + DW.CU.stopCars);
  assert.equal(DW.CU.stopCars, 'stop the cars at the track: the pace car is out; the Control Unit keeps the power on.');
  r.flag = '';
  r.phase = 'running';
  b.sync();
  await settle();
  assert.equal(b.paceOut(), false, 'green: the pace car goes in');
});

test('the race setup form on a Carrera track: the red flag warning, and "Under red the Control Unit" with the host-throttle hold and the START hold', () => {
  const F: Rec[] = schema.racesetups.fields,
    f = F.find(x => x.key === 'cuRed')!;
  assert.equal(f.group, 'start');
  assert.deepEqual(
    f.options,
    [
      ['pace', 'Pace car out'],
      ['hold', 'Hold every car (host throttle)'],
      ['start', 'Power off: hold START']
    ],
    '(C1) host throttle may hold every car; (C11) the START hold is offered'
  );
  assert.equal(f.tag, undefined, 'no developer tag on the form');
  // (12b) the standard: the START hold where the Control Unit takes keys from the PC (also while it is not connected), older firmware the pace car
  const DF = require('../renderer/devicefacts.js');
  assert.equal(f.default, 'start');
  assert.equal(DF.forDevice(f, 'carrera').default, 'start');
  const g = globalThis as Rec,
    was = g.Devices;
  g.Devices = { get: () => ({ facts: (setup: Rec) => DF.LIST.carrera({ setup, keys: false, throttle: false }) }) };
  try {
    assert.equal(DF.forDevice(f, 'carrera').default, 'pace', 'firmware before 3.31');
    assert.match(
      DW.raceNotes(DF.of('carrera', { cuRed: 'start' }), { sessionType: 'race', cuRed: 'start' }).join(),
      /under red and in a pause the pace car comes out/
    );
  } finally {
    g.Devices = was;
  }
  assert.deepEqual(DW.raceNotes(DF.of('carrera'), { sessionType: 'race', cuRed: 'start' }), []);
  assert.match(f.hint, /^Power off: START holds every car at all red/);
  const start = (firmware?: Rec) => DW.note('cured', { get: (k: string) => (k === 'cuRed' ? 'start' : ''), firmware });
  assert.match(start(), /press START: the Control Unit&#39;s lights go all red and every car is held/);
  assert.match(start({ version: '3.39', keys: true }), /every car is held/);
  assert.match(start({ version: '3.30', keys: false }), /Red does not switch a Carrera track off/);
  assert.match(
    DW.note('cuflags', { get: (k: string) => (k === 'cuRed' ? 'start' : '') }),
    /<span>Red flag, Pause<\/span><span>Red and Pause press START/
  );
  assert.deepEqual(
    f.showIf.map((c: Rec) => c.device),
    [['carrera']],
    'only on a Carrera track'
  );
  const html = FU.field({ ...f, id: 'cuRed' }, 'pace', { label: f.label, hint: f.hint });
  assert(!html.includes('hardware test T6') && !html.includes('fu-tag'), 'no developer tag');
  assert.doesNotMatch(html, /hardware test/i, 'no hardware-test words in the app');
  assert.match(html, /data-val="pace">Pace car out<\/button>/);
  assert(html.includes('data-val="start"'), 'the START hold is offered');
  assert.match(DW.note('cured', { get: (k: string) => (k === 'cuRed' ? 'hold' : '') }), /hold every car still/);
  assert.match(
    DW.note('cured', { get: () => '' }),
    /<div class="dvnote warn"><span class="dvt">CU<\/span><b>Red does not switch a Carrera track off\.<\/b>/
  );
  assert.deepEqual(
    F.find(x => x.key === 'cuRedNote')!.showIf.map((c: Rec) => c.device),
    [['carrera']]
  );
});

test('the Race Director page on a Carrera track: each flag says what it does, short on a phone, and a notice after Red', () => {
  assert.equal(DW.directorSub('pause'), 'pace car<span class="dir-lg"> out</span>');
  assert.equal(DW.directorSub('yellow'), 'pace car<span class="dir-lg"> out</span>');
  assert.equal(DW.directorSub('red'), '<span class="dir-lg">pace car · </span>stop the cars');
  assert.equal(DW.directorSub('stop'), '');
  // the cars are held under red and a pause: yellow still sends the pace car out
  assert.deepEqual([DW.directorSub('pause', true), DW.directorSub('red', true)], ['cars held', 'cars held']);
  assert.equal(DW.directorSub('yellow', true), DW.directorSub('yellow'));
  assert.equal(DW.CU.noticeHeld, '<b>Red flag: every car is held.</b> The cars get their power back when the race resumes.');
  assert.equal(DW.CU.notice, '<b>Red flag: stop the cars at the track.</b> The pace car is out; a Carrera track keeps its power.');
});
