'use strict';
// SlotForge Grid: the list of what each timing device can do (renderer/devicefacts.ts) and everything that asks it: every device answers every
// fact, a device that says little gets safe values everywhere, the settings of the race setup and its systems are shown for what the device can
// do, the race check says what does nothing, and no new check on a device's name comes in.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
type Rec = Record<string, any>; // any: the page globals, the schema's fields and the race, read by name

const g = globalThis as Rec;
g.state = { settings: {} };
g.Hardware = require('../renderer/hardware.js');
const F = require('../renderer/devicefacts.js'),
  Devices = require('../renderer/devices.js'),
  schema = require('../schema.js'),
  DW = require('../renderer/devicewords.js'),
  PR = require('../renderer/penaltyrules.js'),
  SC = require('../renderer/safetycar.js'),
  SCU = require('../renderer/safetycarui.js'),
  RE = require('../renderer/engine.js');
g.OxigenLink = require('../renderer/oxigenlink.js');
g.OxigenSim = require('../renderer/oxigensim.js');
g.ConnectCard = require('../renderer/connectcard.js');
g.HwDesk = { ICON: { oxigen: () => '' } };
require('../renderer/oxigenui.js');
const CU = require('../renderer/carreraui.js'),
  ARC = require('../renderer/arcui.js');
// (each module registers with the page's Devices; the two that load before it in Node are registered here)
Devices.register(CU.def);
Devices.register(ARC.def);
// a fourth device that fills in almost nothing
Devices.register({
  id: 'fourth',
  name: 'Fourth',
  sub: '',
  connected: () => true,
  connect() {},
  close() {},
  renderPage() {},
  facts: () => ({ trigger: true, cars: 4, pit: 'sideways' as never })
});
const IDS = ['none', 'oxigen', 'carrera', 'arcpro'];

test('every registered device, and no device, answers every fact with a value it can have', () => {
  assert.deepEqual(
    Devices.all()
      .map((d: Rec) => d.id)
      .sort(),
    ['arcpro', 'carrera', 'fourth', 'oxigen']
  );
  assert.deepEqual(Object.keys(F.LIST).sort(), [...IDS].sort());
  for (const id of ['none', ...Devices.all().map((d: Rec) => d.id)])
    for (const setup of [null, { cuHold: 'on', cuRed: 'start', cuSlow: 'on' }]) {
      const f = F.of(id, setup);
      assert.deepEqual(Object.keys(f).sort(), Object.keys(F.SPEC).sort(), id);
      for (const k of F.KEYS) assert(F.valid(k, f[k]), `${id}.${k}: ${JSON.stringify(f[k])}`);
    }
  // a real device's own row leaves nothing out by a typing slip: each value it gives is taken
  for (const id of IDS) for (const [k, v] of Object.entries(F.LIST[id]())) assert.deepEqual(F.of(id)[k], v, `${id}.${k}`);
  for (const d of Devices.all()) if (d.cars) assert.equal(F.of(d.id).cars, d.cars(), d.id + ': the same number of cars as its page');
});

test('the list: what each device does', () => {
  const row = (k: string) => IDS.map(id => F.of(id)[k]);
  assert.deepEqual(row('laps'), [false, true, true, true]);
  assert.deepEqual(row('topSpeed'), ['none', 'live', 'program', 'live']);
  assert.deepEqual(row('brake'), ['none', 'live', 'program', 'none']);
  assert.deepEqual(row('minSpeed'), [false, true, false, false]);
  assert.deepEqual(row('pitSpeed'), ['none', 'limit', 'drive', 'none']);
  assert.deepEqual(row('pitStand'), ['none', 'seen', 'entry', 'entry']);
  assert.deepEqual(row('pitLapRule'), [false, true, false, false]);
  assert.deepEqual(row('stopCar'), [false, true, false, true]);
  assert.deepEqual(row('trigger'), [false, true, false, true]);
  assert.deepEqual(row('deslots'), [false, true, false, false]);
  assert.deepEqual(row('laneChanges'), [false, true, false, false]);
  assert.deepEqual(row('lockLanes'), [false, true, false, false]);
  assert.deepEqual(row('sectors'), [0, 0, 3, 0]);
  assert.deepEqual(row('startLights'), ['grid', 'grid', 'device', 'grid']);
  assert.deepEqual(row('jumpStart'), ['none', 'car', 'device', 'car']);
  assert.deepEqual(row('fuel'), ['grid', 'grid', 'device', 'grid']);
  assert.deepEqual(row('minLap'), [false, false, false, true]);
  assert.deepEqual(row('lateMs'), [0, 300, 150, 1800]);
  assert.deepEqual(row('precisionMs'), [0, 300, 10, 10]);
  assert.deepEqual(row('ghost'), ['virtual', 'minspeed', 'address', 'power']);
  assert.deepEqual(row('ghostSpeed'), [true, true, false, true]);
});

test('facts that follow the setup, the settings and the firmware', () => {
  assert.equal(F.of('carrera', { cuHold: 'on' }).stopCar, true);
  assert.equal(F.of('carrera', { ghostCu: 'throttle' }).ghostSpeed, true, 'the ghost under host throttle');
  assert.equal(F.of('carrera', { cuRed: 'hold' }).redStops, true);
  assert.equal(F.of('carrera', { cuRed: 'pace' }).redStops, false);
  const old = F.LIST.carrera({ setup: { cuHold: 'on', cuRed: 'start' }, throttle: false, keys: false });
  assert.deepEqual([old.stopCar, old.redStops, old.startFromPc, old.pitSpeed], [false, false, false, 'none'], 'older firmware');
  assert.deepEqual(
    ['brake', 'none'].map(pit => F.LIST.arcpro({ options: { pit } }).pit),
    ['stop', 'none']
  );
  assert.equal(F.LIST.arcpro({ options: { pit: 'none' } }).pitStand, 'none');
  assert.deepEqual(
    [undefined, 1, 5, 0, 6, 'x', '3'].map(v => F.LIST.arcpro({ options: { pitBrakeS: v } }).pitBrakeS),
    [2, 1, 5, 2, 2, 2, 3],
    'the brake time of the device page'
  );
  assert.equal(F.of('oxigen').yellowPace, 50, 'the standard pace');
  assert.equal(F.of('oxigen', { oxYellowPace: 25 }).yellowPace, 25, 'the pace of the race setup');
  assert.deepEqual(
    [undefined, null, '', 'x', 0, 5, '40', 100, 250].map(v => F.yellowPct({ oxYellowPace: v })),
    [50, 50, 50, 50, 5, 5, 40, 100, 100]
  );
  g.state.settings = { oxOptions: { maxSpeed: 204, paceSpeed: 255 } }; // (a pace of App Settings from before: not read)
  assert.equal(F.of('oxigen').yellowPace, 40, '50 % of a maximum of 80 %');
  g.state.settings = {};
});

test('Scalextric Pro: every use the powerbase allows is on, but the start under yellow (later)', () => {
  const f = F.of('arcpro');
  assert.equal(f.trigger, true);
  assert.equal(f.callButton, true);
  assert.equal(f.callHow, 'double');
  assert.equal(f.powerSteps, 63);
  assert.equal(f.speedTrap, false, 'only once a second sensor gave a time');
  assert.equal(F.LIST.arcpro({ options: { sensor2: true } }).speedTrap, true);
  assert.deepEqual(f.later, ['paceStart']);
  assert.deepEqual(
    Object.keys(F.USES).filter(u => !F.use('arcpro', u)),
    ['paceStart']
  );
  for (const u of Object.keys(F.USES)) assert.equal(F.USES[u](f), true, u + ': only the list can hold it back');
  assert.equal(F.use({ ...f, later: [...f.later, 'fuelTrigger'] }, 'fuelTrigger'), false, 'put on the list: it is off');
  assert.deepEqual(F.of('oxigen').later, []);
  assert.deepEqual(F.of('carrera').later, []);
});

test('a device that says little gets the safe values', () => {
  const f = F.of('fourth');
  assert.equal(f.trigger, true);
  assert.equal(f.cars, 4);
  assert.equal(f.pit, 'lane', 'a value a fact cannot have is not taken');
  const { trigger: _t, cars: _c, ...rest } = f,
    { trigger: _t2, cars: _c2, ...def } = F.DEFAULTS;
  assert.deepEqual(rest, def);
  assert.deepEqual(F.of('never-heard-of'), F.DEFAULTS);
  Devices.register({ id: 'broken', name: 'B', sub: '', facts: () => { throw new Error('x'); } }); // prettier-ignore
  assert.deepEqual(F.of('broken'), F.DEFAULTS, 'one that fails too');
});

// ---- the settings ----
const field = (entity: string, key: string): Rec => schema[entity].fields.find((f: Rec) => f.key === key);
const on = (entity: string, key: string, device: string, vals: Rec = {}) =>
  F.shown(field(entity, key), (k: string) => ({ sessionType: 'race', ...vals })[k as 'sessionType'], device);
const where = (entity: string, key: string, vals?: Rec) => IDS.filter(id => on(entity, key, id, vals)).join(' ');

test('each corrected setting is shown where it does something, and only there', () => {
  const S = 'racesetups';
  const want: [string, Rec, string][] = [
    ['lightsMin', {}, 'none oxigen arcpro'],
    ['lightsMax', {}, 'none oxigen arcpro'],
    ['cuLightsNote', {}, 'carrera'],
    ['trackCallAction', {}, 'oxigen arcpro'],
    ['trackcallWindow', { trackCallAction: 'yellowred' }, 'oxigen arcpro'],
    ['trackCallName', { trackCallAction: 'yellowred' }, 'oxigen arcpro'],
    ['trackCallYellowPower', { trackCallAction: 'yellowred' }, 'oxigen arcpro'],
    ['trackCallSummary', {}, 'oxigen arcpro'],
    ['cuJoin', {}, 'oxigen carrera arcpro'],
    ['yellowPass', {}, 'oxigen carrera arcpro'],
    ['oxLanes', {}, 'oxigen'],
    ['oxLaneButtons', {}, 'oxigen'],
    ['oxAutoCall', {}, 'oxigen'],
    ['oxJumpRule', {}, 'oxigen arcpro'],
    ['oxP2p', {}, 'oxigen arcpro'],
    ['arcCallWith', {}, 'arcpro'],
    ['arcPace', { safetyCar: 'sc' }, 'arcpro'],
    ['oxPitLimit', {}, 'oxigen'],
    ['oxCallFrom', {}, 'oxigen'],
    ['carControl', {}, 'oxigen arcpro'],
    ['carControl', { cuSlow: 'on' }, 'oxigen carrera arcpro'],
    ['ccEmpty', { carControl: 'on', cuSlow: 'on' }, 'oxigen arcpro'],
    ['ccDamage', { carControl: 'on', cuSlow: 'on' }, 'oxigen arcpro'],
    ['ccFailure', { carControl: 'on' }, 'oxigen arcpro'],
    ['ccBop', { carControl: 'on' }, 'oxigen arcpro'],
    ['ccFuelWeight', { carControl: 'on' }, 'oxigen arcpro'],
    ['ccLevels', { carControl: 'on' }, 'oxigen arcpro'],
    ['ccBrakeFail', { carControl: 'on' }, 'oxigen'],
    ['ccBrakeAll', {}, 'oxigen'],
    ['fuelThrottle', {}, 'oxigen arcpro'],
    ['refuelHold', {}, 'oxigen arcpro'],
    ['cuHold', {}, 'carrera'],
    ['cuSlow', {}, 'carrera']
  ];
  for (const [k, vals, w] of want) assert.equal(where(S, k, vals), w, k);
  const ghost = { ghost: 'beat', ghostCar: 'device' };
  for (const [k, vals, w] of [
    ['ghostId', ghost, 'oxigen'],
    ['ghostSafe', ghost, 'oxigen'],
    ['ghostCu', ghost, 'carrera'],
    ['ghostLevel', { ...ghost, ghostCu: 'cu' }, 'carrera'],
    ['ghostSlot', { ...ghost, ghostCu: 'throttle' }, 'carrera'],
    ['ghostThrottle', { ...ghost, ghostCu: 'throttle' }, 'carrera'],
    ['ghostArcId', ghost, 'arcpro'],
    ['ghostArcSafe', ghost, 'arcpro']
  ] as [string, Rec, string][])
    assert.equal(where(S, k, vals), w, k);
  assert.equal(where('tracks', 'oxPitLaps'), 'oxigen');
  assert.equal(where('safetycarsystems', 'lanes'), 'oxigen');
  assert.equal(where('safetycarsystems', 'cuMode'), 'carrera');
  assert.equal(where('penaltysystems', 'repeatPct', { repeatAct: 'slow' }), 'oxigen arcpro');
  assert.equal(where('penaltysystems', 'repeatFor', { repeatAct: 'slow' }), 'oxigen arcpro');
  assert.equal(where('pushsavesystems', 'trigPush'), 'oxigen arcpro');
  assert.equal(where('tracks', 'trapCm'), '', 'no second sensor seen');
});

test('Carrera: a track without a pit lane has no pit rules; without a pace car a yellow flag slows the cars and red holds them', () => {
  const of = (options: Rec) => F.LIST.carrera({ setup: { cuRed: 'pace' }, options });
  const all = of({});
  assert.deepEqual([all.pit, all.paceCar, all.redStops], ['lane', 'key', false]);
  const no = of({ pitLane: false, paceCar: false });
  assert.deepEqual([no.pit, no.pitStand, no.pitExit, no.pitSpeed, no.paceCar, no.redStops], ['none', 'none', 'none', 'none', 'none', true]);
});

test('no label names one device where others do it too; a field has its own words on a device', () => {
  const cc = field('racesetups', 'carControl');
  assert.doesNotMatch(cc.label, /oXigen/);
  assert.match(F.forDevice(cc, 'carrera').label, /damage levels/);
  // on by default where the device slows a car while it drives; on Carrera it is the damage steps, off
  assert.deepEqual(
    IDS.map(d => F.forDevice(cc, d).default),
    ['off', 'on', 'off', 'on']
  );
  assert.match(F.forDevice(cc, 'oxigen').hint, /^On: each car gets the lowest speed of its sources/);
  // a car that joins: a controller that is switched on where they report themselves, a car that crosses the line on Carrera
  const join = field('racesetups', 'cuJoin');
  for (const d of ['oxigen', 'arcpro']) assert.match(F.forDevice(join, d).hint, /^Anyone can hop in: a controller switched on/, d);
  assert.match(F.forDevice(join, 'carrera').hint, /a car that crosses the line during the session/);
  assert.doesNotMatch(F.forDevice(join, 'carrera').hint, /controller|oXigen/);
  assert.equal(F.forDevice(cc, 'arcpro').label, cc.label);
  for (const d of ['oxigen', 'arcpro']) assert.match(F.forDevice(field('racesetups', 'ccBop'), d).hint, /with or without fuel/, d);
});

test('the repeat offender: "Slowed on track" only where a car can be slowed; a system that has it keeps it, and says what it is there', () => {
  const f = field('penaltysystems', 'repeatAct');
  const names = (d: string, v: unknown) => F.optionsFor(F.forDevice(f, d), v, d).map((o: string[]) => o.join('='));
  for (const d of ['oxigen', 'arcpro']) {
    assert.deepEqual(names(d, 'drive'), ['slow=Slowed on track', 'drive=Drive-through', 'points=Points only'], d);
    assert.equal(F.forDevice(f, d).default, 'slow', d);
  }
  for (const d of ['carrera']) {
    assert.deepEqual(names(d, 'drive'), ['drive=Drive-through', 'points=Points only'], d);
    assert.equal(names(d, 'slow')[0], 'slow=Slowed on track (here: a drive-through)', d);
    assert.equal(F.forDevice(f, d).default, 'drive', d);
  }
});

test('Smart ghost: only for a ghost whose speed Grid sets; a setup that has it says what it is, and so does the race check', () => {
  const f = field('racesetups', 'ghost');
  const names = (d: string, v: unknown, form: Rec = {}) =>
    F.optionsFor(F.forDevice(f, d), v, d, (k: string) => form[k])
      .filter((o: string[]) => o[0] === 'smart')
      .map((o: string[]) => o[1]);
  for (const d of ['none', 'oxigen', 'arcpro']) assert.deepEqual(names(d, 'off'), ['Smart ghost'], d);
  assert.deepEqual(names('carrera', 'off'), [], 'the ghost car 7');
  assert.deepEqual(names('carrera', 'smart'), ['Smart ghost (here: Beat the Ghost)']);
  assert.deepEqual(names('carrera', 'off', { ghostCu: 'throttle' }), ['Smart ghost'], 'under host throttle');
  assert.deepEqual(names('carrera', 'off', { ghostCar: 'virtual' }), ['Smart ghost'], 'a virtual one');
  const s = { sessionType: 'race', ghost: 'smart' };
  assert.match(DW.raceNotes(F.of('carrera', s), s)[0], /the Smart ghost is raced as Beat the Ghost/);
  for (const [d, x] of [
    ['carrera', { ...s, ghostCu: 'throttle' }],
    ['carrera', { ...s, ghostCar: 'virtual' }],
    ['oxigen', s]
  ] as [string, Rec][])
    // prettier-ignore
    assert.deepEqual(DW.raceNotes(F.of(d, x), x), []);
});

test('the schema asks only facts and uses that exist, and every condition can hold on some device', () => {
  for (const [e, s] of Object.entries(schema) as [string, Rec][])
    for (const f of s.fields || []) {
      const conds = [
        ...(f.showIf || []),
        ...(f.per || []).flatMap((p: Rec) => p.if),
        ...Object.values(f.optionIf || {}).flatMap((o: any) => o.if) // any: a choice's condition
      ];
      for (const c of conds)
        for (const [k, vs] of Object.entries(c) as [string, unknown[]][]) {
          if (!k.startsWith('can.')) continue;
          const name = k.slice(4);
          assert(name in F.USES || name in F.SPEC, `${e}.${f.key}: ${k}`);
          assert(
            [
              ...IDS.map((id: string) => F.of(id)),
              F.of('fourth'),
              { ...F.DEFAULTS, ...F.LIST.arcpro({ options: { pit: 'none', sensor2: true } }) }
            ].some(x => vs.includes(F.value(x, name))),
            `${e}.${f.key}: ${k} ${vs}`
          );
        }
    }
});

// ---- the race ----
test('a slow-down penalty where a car cannot be slowed while it drives is a drive-through', () => {
  const pen = { on: true, types: [{ name: 'Slow', points: 1, effect: 'slow', amount: 2, pct: 80 }] };
  for (const device of ['oxigen', 'arcpro']) assert.equal(PR.penaltyOn(pen, device), pen, device);
  for (const device of ['carrera', 'fourth']) {
    const p = PR.penaltyOn(pen, device);
    assert.equal(p.types[0].effect, 'drive', device);
    const R = RE.createRace({
      type: 'race',
      laps: 20,
      device,
      deviceLaps: true,
      penalty: { ...RE.penaltyConfig({ name: 'P', types: [] }), ...p },
      pr: PR.options({ penalty: { name: 'P' }, setup: {}, device }),
      entries: [{ lane: 0, driverId: 'a', driverName: 'A' }]
    });
    R.start(0);
    assert.equal(R.assign(0, 0, 1000), true);
    assert.equal(R.cars[0].slowPen, undefined, device);
    assert.equal(R.cars[0].pending[0].kind, 'drivethrough', device);
  }
  const opts = (device: string) => PR.options({ penalty: { name: 'P' }, setup: {}, device });
  assert.deepEqual(
    ['oxigen', 'carrera', 'arcpro', 'fourth'].map(d => opts(d).slowCar),
    [true, false, true, false]
  );
});

test('the Safety Car: lanes locked only where they can be', () => {
  const sc = SC.fromConfig({ on: true, name: 'SC', lanes: 'locked', pace: 45 });
  assert.match(SC.packageText(sc, 'oxigen'), /45 %, lanes locked/);
  assert.doesNotMatch(SC.packageText(sc, 'arcpro'), /lane/);
  assert.match(SC.packageText(sc, 'arcpro'), /every car at 45 %/);
  const v = { out: true, pace: 45, lanes: 'locked', overtake: 'points', device: 'arcpro', cuMode: 'vsc', pit: 0, target: 0 };
  assert(!SCU.pills(v).some((p: Rec) => /ane/.test(p.text)));
  assert(SCU.pills({ ...v, device: 'oxigen' }).some((p: Rec) => p.text === 'Lanes locked'));
  assert.doesNotMatch(SCU.stateOf(v).sub, /Lanes/);
});

test('a race with every system runs on a device that says little, and its words do not fail', () => {
  const setup: Rec = { sessionType: 'race', penaltySystem: 'p', safetyCar: 's', carControl: 'on', bop: 'on', serviceStop: 'on' };
  const pen = { name: 'P', types: [{ name: 'Slow', points: 1, effect: 'slow', amount: 2 }] };
  const sc = SC.onDevice(SC.fromConfig({ on: true, name: 'SC', target: 15 }), 'fourth', setup);
  const FD = require('../renderer/fueldrive.js');
  const R = RE.createRace({
    type: 'race',
    laps: 6,
    device: 'fourth',
    deviceLaps: true,
    devicePit: F.of('fourth').pit,
    deviceStand: F.of('fourth').pitStand !== 'none',
    fuel: { on: true, tank: 10, perLap: 1, rate: 5, empty: 'warn', pitHold: 2000 },
    grip: FD.raceConfig(setup, 'fourth'),
    penalty: PR.penaltyOn(RE.penaltyConfig(pen), 'fourth'),
    pr: PR.options({ penalty: pen, setup, device: 'fourth' }),
    safetycar: sc,
    entries: [0, 1].map(lane => ({ lane, driverId: 'd' + lane, driverName: 'D' + lane }))
  });
  R.start(0);
  for (let t = 0, k = 0; t < 90000 && R.status !== 'finished'; t += 250) {
    R.tick(t);
    if (t === 20000) R.setFlag('yellow', t);
    if (t === 32000) R.setFlag('', t);
    if (t === 40000) R.assign(0, 0, t);
    if (t % 10000 === 0) R.cross(k++ % 2, t);
    if (t % 10000 === 5000) R.cross(k++ % 2, t);
  }
  assert(R.cars[0].laps.length > 1);
  const notes = DW.raceNotes(F.of('fourth', setup), setup, { penalty: pen, safetyCar: { lanes: 'locked' } }).join(' ');
  assert.match(notes, /a slow-down becomes a drive-through/);
  assert.match(notes, /without effect in this race: the race systems slowing the cars and lane changes locked behind the Safety Car/);
  assert.equal(DW.yellowEffect('fourth', 'on', {}), '');
  for (const [e, s] of Object.entries(schema) as [string, Rec][])
    for (const f of s.fields || []) assert.equal(typeof F.shown(F.forDevice(f, 'fourth'), () => undefined, 'fourth'), 'boolean', e);
});

test('the race check: a setup made for other hardware says in one line what does nothing here', () => {
  const ox = { sessionType: 'race', carControl: 'on', oxLaneButtons: 'off', oxPitLimit: 'on', oxP2p: 'gap', trackCallYellowPower: 'off' };
  assert.deepEqual(DW.raceNotes(F.of('oxigen', ox), ox), []);
  assert.deepEqual(DW.raceNotes(F.of('arcpro', ox), ox), [
    'Not on this timing hardware, so without effect in this race: the lane-change buttons off. The setup keeps the setting.'
  ]);
  const cu = DW.raceNotes(F.of('carrera', ox), { ...ox, damageSystem: 'd' });
  assert.equal(cu.length, 1);
  assert.match(cu[0], /the race systems slowing the cars, /);
  // (Car control is on in every new setup made on oXigen: not named in a race without a system that would slow a car)
  assert.doesNotMatch(DW.raceNotes(F.of('carrera', ox), ox)[0], /race systems/);
  assert.deepEqual(DW.raceNotes(F.of('carrera'), { sessionType: 'race', carControl: 'on' }), []);
  assert.deepEqual(DW.raceNotes(F.of('carrera', { sessionType: 'race' }), { sessionType: 'race' }), [], 'a plain race: nothing to say');
  assert.match(DW.raceNotes(F.of('arcpro'), { sessionType: 'race', bop: 'on' })[0], /works through a Fuel System or Car control/);
  assert.deepEqual(DW.raceNotes(F.of('arcpro'), { sessionType: 'race', bop: 'on', fuelRules: 'f', pitHold: 3 }), []);
  // the Safety Car's locked lanes: only when a person chose them, not the package's own default
  const sc = (safetyCar: Rec) => DW.raceNotes(F.of('arcpro'), { sessionType: 'race', safetyCar: 's' }, { safetyCar });
  assert.deepEqual(sc({ name: 'SC' }), []);
  assert.match(sc({ name: 'SC', lanes: 'locked' })[0], /lane changes locked behind the Safety Car/);
  assert.equal(field('safetycarsystems', 'lanes').askedOnly, true, 'the form keeps it only when it asked it');
});

test('the race check: a track whose pit lane does not count laps says that every pit stop costs a lap, where the device is told and the race has stops', () => {
  const track = { name: 'Garage oval', oxPitLaps: 'none' },
    note = (d: string, s: Rec, t: Rec | null = track) => DW.trackNotes(F.of(d), s, t);
  const race = { sessionType: 'race', fuelRules: 'f', tyreWear: 't', serviceStop: 'on' };
  assert.deepEqual(note('oxigen', race), [
    {
      title: 'Every pit stop costs a lap in this race',
      sub: 'Laps in the pit lane is "Do not count" on Garage oval (Lap timing), and this race has fuel stops, tyre changes and a Service Stop. Fine if your pit lane runs past the line; otherwise count at the entry.'
    }
  ]);
  assert.equal(note('oxigen', { sessionType: 'race', serviceStop: 'on' }).length, 1);
  assert.deepEqual(note('oxigen', { sessionType: 'race' }), [], 'no stops: nothing to say');
  assert.deepEqual(note('oxigen', { ...race, sessionType: 'tokens' }), []);
  for (const rule of ['entry', 'exit', undefined, 'x']) assert.deepEqual(note('oxigen', race, { name: 'T', oxPitLaps: rule }), []);
  assert.deepEqual(note('oxigen', race, null), []);
  for (const d of ['none', 'carrera', 'arcpro']) assert.deepEqual(note(d, race), [], d + ': the setting does nothing there');
});

// ---- no new checks on a name ----
// A device's own module, and the list itself, name their device. Everywhere else a check asks the list; what is left is a device's own page,
// words, colours or protocol, with the number of lines that name one. A new line fails here: ask DeviceFacts, or say why it cannot
const ALLOWED: Record<string, [number, string]> = {
  'schema.ts': [3, "the devices' own rules, notes and driver numbers (cu…, ox… fields that only their link reads)"],
  'renderer/audiocalls.ts': [1, 'the Control Unit falls asleep: its own call'],
  'renderer/championshipui.ts': [1, 'programs the chips of Carrera cars'],
  'renderer/devicefields.ts': [7, "the leaderboard's columns of each device, and the oXigen link and battery"],
  'renderer/devicewords.ts': [1, 'the link to a device page in its note'],
  'renderer/fixedids.ts': [1, "a driver's own number is a field per device"],
  'renderer/garage.ts': [2, 'which cars are Carrera cars (their chip is programmed)'],
  'renderer/ghostview.ts': [10, "the ghost's drive ('oxigen', 'arcpro') in its own words, and the oXigen pace card"],
  'renderer/help.ts': [3, 'the help pages of the devices'],
  'renderer/helpview.ts': [1, 'the help pages of the devices'],
  'renderer/lanecards.ts': [1, 'the link and battery the oXigen dongle reports'],
  'renderer/landing.ts': [4, "the device's name and firmware over On the track, and oXigen's different firmware before a race"],
  'renderer/ontrack.ts': [8, "On the track's profile of each device, and Carrera's six addresses"],
  'renderer/race.ts': [1, "the dongle's refusal of old firmware"],
  'renderer/racereport.ts': [1, 'the page title Check Lanes'],
  'renderer/setupwizard.ts': [10, 'the connect card and the On the track step of each device'],
  'renderer/virtualrival.ts': [7, "the ghost's drive ('oxigen', 'arcpro') and its own numbers"],
  'renderer/widgetpreview.ts': [3, 'the example cars of a preview'],
  'renderer/widgets.ts': [1, 'the built-in layout Carrera 6+2']
};
test('no check on the name of a device outside its module and the list of allowed ones', () => {
  const root = path.join(__dirname, '..'),
    found: Record<string, string[]> = {};
  const files = ['schema.ts'].concat(
    fs
      .readdirSync(path.join(root, 'renderer'), { recursive: true })
      .map((f: unknown) => 'renderer/' + String(f).split(path.sep).join('/'))
      .filter((f: string) => f.endsWith('.ts'))
  );
  for (const f of files) {
    // (the device modules, the list; the track builder's Carrera is a brand of track pieces)
    if (/^renderer\/((oxigen|carrera|arc)[a-z]*|devicefacts)\.ts$/.test(f) || f.startsWith('renderer/trackbuilder/')) continue;
    const text = fs.readFileSync(path.join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m: string) => m.replace(/[^\n]/g, ''));
    for (const [i, line] of text.split('\n').entries())
      if (/['"](oxigen|carrera|arcpro)['"]/.test(line.replace(/(^|\s)\/\/.*$/, ''))) (found[f] = found[f] || []).push(`${f}:${i + 1}`);
  }
  const over = Object.entries(found).filter(([f, l]) => l.length !== (ALLOWED[f] ? ALLOWED[f][0] : 0));
  assert.deepEqual(
    over.map(([f, l]) => `${l.length} in ${f}, allowed ${ALLOWED[f] ? ALLOWED[f][0] : 0}: ${l.join(' ')}`),
    []
  );
  for (const f of Object.keys(ALLOWED)) assert(found[f], f + ' names no device any more: take it off the list');
});
