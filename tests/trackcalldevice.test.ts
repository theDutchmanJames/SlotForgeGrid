'use strict';
// SlotForge Grid, Track Call per device (docs/previews/trackcall-per-device.html, option A): where a press of a call button goes
// (DeviceWords.callRoute), the oXigen controller's call routed with its car to the race, the engine's call that says who called, START pressed
// on the Carrera Control Unit during a race (CarreraRace.startKeyAction and the binding), and the race setup form per device.
const test = require('node:test'),
  assert = require('node:assert/strict');
const DW = require('../renderer/devicewords.js'),
  E = require('../renderer/engine.js'),
  OL = require('../renderer/oxigenlink.js'),
  CR = require('../renderer/carrerarace.js'),
  schema = require('../schema.js');

type Rec = Record<string, any>; // any: the stand-ins of a device test, read back by name

const route = (o: Record<string, unknown>) =>
  DW.callRoute({ mode: 'yellowred', named: true, car: 3, flag: '', callAt: 0, t: 10000, win: 3000, racing: true, ...o });

test('callRoute: a named call goes to the car, the second press within the window is red, no car falls back to the yellow of the race', () => {
  assert.deepEqual(route({}), { act: 'call', callAt: 10000 }, 'the first press of a controller of a car: a call for that car');
  assert.deepEqual(route({ callAt: 9000 }), { act: 'red', callAt: 0 }, 'a second press within the window: red');
  assert.deepEqual(route({ callAt: 5000 }), { act: 'call', callAt: 10000 }, 'a press after the window is a new first press');
  assert.deepEqual(
    route({ car: -1 }),
    { act: 'yellow', callAt: 10000 },
    'a controller of no car in this race: the yellow of the whole race'
  );
  assert.deepEqual(route({ named: false }), { act: 'yellow', callAt: 10000 }, '"Name the car that called" off: as before');
  assert.deepEqual(route({ flag: 'red' }).act, 'none', 'a controller press under red is ignored: only the Race Director lifts red');
  assert.deepEqual(route({ mode: 'yellow' }), { act: 'call', callAt: 0 });
  assert.deepEqual(route({ mode: 'yellow', named: false }), { act: 'yellow', callAt: 0 });
  assert.deepEqual(route({ mode: 'red' }), { act: 'red', callAt: 0 });
  assert.deepEqual(route({ mode: 'power', racing: false, callAt: 7 }), { act: 'power', callAt: 7 }, 'Stop / release the cars in any phase');
  assert.deepEqual(route({ mode: 'none' }).act, 'none');
  assert.deepEqual(route({ racing: false }).act, 'none', 'no call before the start or after the finish');
});

test('callRoute (review): only the same controller escalates to red; under red a controller press does nothing, the Race Director lifts it', () => {
  // callAt is that controller's own last first press (race.ts keeps one per car): another car's press within the window is its own first press
  assert.deepEqual(route({ car: 3, callAt: 0, t: 10000 }), { act: 'call', callAt: 10000 }, "car 3's first press");
  assert.deepEqual(route({ car: 5, callAt: 0, t: 11000 }), { act: 'call', callAt: 11000 }, "car 5's own first press: not red");
  assert.deepEqual(route({ car: 3, callAt: 10000, t: 12000 }), { act: 'red', callAt: 0 }, "car 3's second press within the window: red");
  for (const mode of ['yellowred', 'yellow', 'red'])
    assert.equal(route({ mode, flag: 'red' }).act, 'none', mode + ': a controller press under red is ignored');
  assert.equal(route({ flag: 'red', director: true }).act, 'red', 'the Race Director lifts red');
  assert.equal(route({ director: true, car: -1, callAt: 9000 }).act, 'red', "the Race Director's second press within the window: red");
  assert.equal(route({ mode: 'power', flag: 'red' }).act, 'power', 'Stop / release the cars still works under red');
  // race.ts: the first press is kept per car, not one for the whole race
  const race = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'renderer', 'race.ts'), 'utf8');
  assert.match(race, /callAt: callAts\.get\(/, 'race.ts gives callRoute the first press of the car that called');
});

test('the engine: a call says who made it (a controller with its ID, or the Race Director), in the call and the race log', () => {
  const eng = E.createRace({
    type: 'race',
    laps: 20,
    entries: [
      { lane: 0, driverId: 'a', driverName: 'Anna', address: 7 },
      { lane: 1, driverId: 'b', driverName: 'Bjorn' }
    ]
  });
  eng.start(0);
  const c = eng.call(0, 1000, { kind: 'controller', controller: 7 });
  assert.deepEqual([c.car, c.by], [0, { kind: 'controller', controller: 7 }]);
  assert.equal(eng.flag, 'yellow');
  assert.deepEqual(eng.call(1, 1200, { kind: 'director' }).by, { kind: 'director' });
  const logged = eng.events.filter((e: Rec) => e.kind === 'call' || e.type === 'call');
  assert.equal(logged.length, 2);
  assert.equal(eng.call(0, 1300).id, c.id, 'a car that calls again while its call waits makes no second call');
});

test('oXigen: the call of a controller goes to the race with its car; a controller of no car with -1', () => {
  const events = new Set<(e: Rec) => void>();
  const link = {
    connected: true,
    synced: true,
    tx: {},
    on: (cb: (e: Rec) => void) => (events.add(cb), () => events.delete(cb)),
    onStatus: () => () => {},
    setState: () => true,
    emit: (e: Rec) => events.forEach(f => f({ atMs: 0, laps: 0, ...e }))
  };
  const eng = E.createRace({
    type: 'race',
    laps: 20,
    entries: [
      { lane: 0, driverId: 'a', driverName: 'Anna', address: 7 },
      { lane: 1, driverId: 'b', driverName: 'Bjorn' }
    ]
  });
  const got: number[] = [];
  OL.bindRace(
    link,
    {
      eng: () => eng,
      phase: () => 'running',
      flag: () => '',
      lights: () => 0,
      setup: {},
      slotIndex: (slot: number) => eng.cars.findIndex((c: Rec) => c.lane === slot),
      addressIndex: (a: number) => eng.cars.findIndex((c: Rec) => c.address === a),
      crossCar: () => {},
      pitEdge: () => {},
      trackcall: (car?: number) => got.push(car ?? -2),
      timingFault: () => {},
      notice: () => {},
      log: () => {},
      actions: {},
      now: () => 0
    },
    () => ({})
  );
  link.emit({ type: 'trackcall', id: 7 });
  link.emit({ type: 'trackcall', id: 2 });
  link.emit({ type: 'trackcall', id: 19 });
  assert.deepEqual(got, [0, 1, -1], 'controller 7 is Anna (paired), 2 is slot 1 (Bjorn), 19 is no car of this race');
});

test('Carrera: START pressed on the Control Unit during a race does what the setup chose (only say it, pause, red flag)', () => {
  const A = CR.startKeyAction;
  assert.equal(A('ready', '', 'red'), 'start', 'before a race it starts the countdown with the Control Unit');
  assert.equal(A('between', '', 'say'), 'start');
  assert.equal(A('paused', 'red', 'pause'), 'restart', 'on a red flag it is the restart');
  assert.equal(A('running', '', 'say'), 'say');
  assert.equal(A('running', 'yellow', 'red'), 'red');
  assert.equal(A('running', '', 'pause'), 'pause');
  assert.equal(A('running', '', undefined), 'pause', 'a setup from before the choice: Pause the race (the choice of the form)');
  assert.equal(A('paused', '', 'red'), 'none', 'already paused: nothing more');
  assert.equal(A('finished', '', 'red'), 'none');
});

// a stand-in Control Unit link: its start light and the keys SlotForge presses
function cuRig(choice: string) {
  const handlers = new Set<(e: Rec) => void>(),
    sent: Rec[] = [],
    r: Rec = { phase: 'running', flag: '', acts: [] as string[], notices: [] as string[], t: 0 };
  const link: Rec = {
    connected: true,
    lost: false,
    gap: null,
    versionInfo: { version: '3.39', keys: true, words: true, throttle: true },
    status: { start: 0, mode: 0, fuel: [], pitMask: 0 },
    on: (f: (e: Rec) => void) => (handlers.add(f), () => handlers.delete(f)),
    onStatus: () => () => {},
    send: (cmd: Rec) => (sent.push(cmd), Promise.resolve(true))
  };
  const eng = E.createRace({ type: 'race', laps: 20, entries: [{ lane: 0, driverId: 'a', driverName: 'Anna' }] });
  const b = CR.bind(
    link,
    {
      eng: () => eng,
      phase: () => r.phase,
      flag: () => r.flag,
      lights: () => 0,
      setup: { cuStartKey: choice },
      slotIndex: (s: number) => (s === 0 ? 0 : -1),
      addressIndex: () => -1,
      crossCar: () => {},
      pitEdge: () => {},
      trackcall: () => {},
      timingFault: () => {},
      notice: (t: string) => r.notices.push(t),
      log: () => {},
      actions: {
        start: () => r.acts.push('start'),
        pause: () => {
          r.acts.push('pause');
          r.phase = 'paused';
        },
        red: () => {
          r.acts.push('red');
          r.flag = 'red';
          r.phase = 'paused';
        }
      },
      now: () => r.t
    },
    { tower: () => false }
  );
  const light = (from: number, to: number) => {
    link.status.start = to;
    handlers.forEach(f => f({ type: 'start-light', from, to }));
  };
  return { r, b, link, sent, light };
}

test('Carrera: "Pause the race" pauses with the Control Unit, Race Control is told, and Resume presses START for its lights', () => {
  const { r, b, sent, light } = cuRig('pause');
  b.sync();
  light(0, 1);
  assert.deepEqual(r.acts, ['pause']);
  assert.match(
    r.notices.at(-1),
    /START was pressed on the Control Unit: its lights are red and the cars have no power\. The race is paused with it\./
  );
  b.sync();
  assert.equal(b.startPaused(), true, 'Race Control says START on the Control Unit');
  assert(!r.notices.some((t: string) => /stop the cars/.test(t)), 'no "stop the cars" while the Control Unit is at all red');
  const before = sent.length;
  r.phase = 'running';
  b.sync();
  assert.equal(b.startPaused(), false);
  assert.deepEqual(
    sent.slice(before).map((c: Rec) => c.cmd + ':' + (c.key ?? '')),
    ['press:2'],
    'Resume presses START: the count'
  );
});

test('Carrera: "Red flag" and "Only say it"', () => {
  const red = cuRig('red');
  red.light(0, 1);
  assert.deepEqual(red.r.acts, ['red']);
  const say = cuRig('say');
  say.light(0, 1);
  assert.deepEqual(say.r.acts, []);
  assert.match(say.r.notices.at(-1), /SlotForge does not pause the race by itself/);
});

test('the race setup form per device: oXigen asks the call and the yellow, Carrera says what its flags do and asks START', () => {
  const F: Rec[] = schema.racesetups.fields;
  const by = (k: string) => F.find(f => f.key === k)!;
  // the form's isShown (database/fields.ts), with the device given by the form
  const shown = (k: string, device: string, o: Rec = {}) =>
    require('../renderer/devicefacts.js').shown(
      by(k),
      (key: string) => (({ sessionType: 'race', trackCallAction: 'yellowred', trackCallYellowPower: 'on', ...o }) as Rec)[key],
      device
    );
  const ox = ['trackCallAction', 'trackcallWindow', 'trackCallName', 'trackCallYellowPower', 'oxPaceNote', 'oxRedNote'],
    cu = ['cuFlagsNote', 'cuStartKey'];
  assert.deepEqual(
    [...ox, ...cu].filter(k => shown(k, 'oxigen')),
    ox,
    'oXigen: the call, the window, Name the car, Under yellow, the pace speed, Under red'
  );
  assert.deepEqual(
    [...ox, ...cu].filter(k => shown(k, 'carrera')),
    cu,
    'Carrera: Flags on a Carrera track and START, no Track Call'
  );
  assert.deepEqual(
    [...ox, ...cu].filter(k => shown(k, 'arcpro')),
    ox.slice(0, 4),
    'Scalextric Pro (a double-tap calls): the call, the window, Name the car, Under yellow; nothing of the dongle'
  );
  assert.deepEqual(
    [...ox, ...cu].filter(k => shown(k, 'arcpro', { arcCallWith: 'none' })),
    [],
    '...and none of it where the drivers do not call'
  );
  assert.deepEqual(
    [...ox, ...cu].filter(k => shown(k, 'none')),
    [],
    'none: no controller can make a call, so none of it'
  );
  assert.equal(shown('oxPaceNote', 'oxigen', { trackCallYellowPower: 'off' }), false, 'the pace speed only when the cars slow to it');
  assert.equal(shown('trackCallSummary', 'carrera'), false);
  assert.equal(by('trackCallName').default, 'on');
  assert.deepEqual(
    by('trackCallYellowPower').options,
    [
      ['on', 'Slow to the pace speed'],
      ['off', 'Stop']
    ],
    'the same stored values with the new words'
  );
  assert.equal(by('trackCallAction').options.find((o: string[]) => o[0] === 'power')[1], 'Stop / release the cars');
  assert(!F.some(f => f.key === 'trackCallRedPower'), 'no Red switch');
  assert.deepEqual(
    by('cuStartKey').options.map((o: string[]) => o[1]),
    ['Only say it', 'Pause the race', 'Red flag']
  );
  const rail = schema.racesetups.rail.find((x: Rec) => x.id === 'start');
  assert.deepEqual(
    rail.groups,
    ['lights', 'culights', 'start', 'call', 'cuflags'].filter(g => rail.groups.includes(g))
  );
});

test('the notes of a device: the oXigen pace speed (read-only, with a link), under red, and the Carrera flags', () => {
  const get = () => '';
  const pace = DW.note('oxpace', { get, settings: { oxOptions: { paceSpeed: 128 } } });
  assert.match(
    pace,
    /Pace speed: <b class="mono">128<\/b> of 255 \(50&nbsp;%\), set for the dongle in <button type="button" class="linkish" data-hw-open="oxigen">Timing Hardware › oXigen<\/button>/
  );
  assert.match(DW.note('oxpace', { get, settings: {} }), /<b class="mono">128<\/b>/, 'the dongle default');
  assert.match(DW.note('oxred', { get }), /Always stop \(the dongle's PAUSE\); laps driven then are held\. Nothing to set\./);
  const cu = DW.note('cuflags', { get });
  assert.match(cu, /The controllers have no call button the PC can see\./);
  assert.match(cu, /<span>Yellow flag<\/span><span>The pace car comes out \(SlotForge presses PACE CAR\)/);
  assert.match(
    cu,
    /<span>Red flag, Pause<\/span><span>The pace car comes out and the screen says &quot;stop the cars&quot;\. The Control Unit keeps the power on\.<\/span>/
  );
  assert.equal(DW.yellowEffect('oxigen', 'on', { oxOptions: { paceSpeed: 64 } }), 'the cars run at the pace speed (25 %)');
  assert.equal(DW.yellowEffect('oxigen', 'off', {}), 'the cars are stopped');
  assert.equal(DW.yellowEffect('carrera', 'on', {}), 'the pace car is out');
});
