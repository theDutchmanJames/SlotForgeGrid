'use strict';
// Race systems rework, weather and tyres as grip (docs/previews/race-systems-weather-tyres.html WT1–WT6, option A): the grip table (top speed
// and brake per weather and tyre), wet tolerance, a track that dries in steps, tyre wear from what the car did, worn tyres that lose the
// brake, tyre temperature from the trigger, and Carrera's J0 steps for the rain and worn tyres. Each rule on its own, then the real engine fed
// by the virtual oXigen dongle (OxigenSim with its drivers, the car commands checked) and the virtual Carrera Control Unit (the speed words).
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../renderer/weather.js');
const WG = require('../renderer/weathergrip.js');
const TD = require('../renderer/tyredrive.js');
const Tw = require('../renderer/tyrewear.js');
const RE = require('../renderer/engine.js');
const CC = require('../renderer/carcontrol.js');
const Dm = require('../renderer/damage.js');
const IL = require('../renderer/incidentledger.js');
const { oxRig, cuRig } = require('./support/racesystems-rigs');

type Rec = Record<string, any>; // any: the races and cars of these tests, read back by name

// ---- WT1 the grip table ----
test('WT1: one grip table, top speed and brake per weather and tyre; Standard: slicks in the wet 78 % and brake 55', () => {
  const C = W.clean({}, 1);
  assert.deepEqual(C.grip.speed.wet, { dry: 78, inter: 92, wet: 100 });
  assert.deepEqual(C.grip.brake.wet, { dry: 55, inter: 75, wet: 85 });
  assert.deepEqual(C.grip.speed.dry, { dry: 100, inter: 96, wet: 92 }, 'wets in the dry: 92 %');
  assert.equal(C.grip.brake.dry.wet, 95);
  assert.deepEqual(W.gripOf(C, 'wet', 'S'), { speed: 78, brake: 55, hinder: 25 }, 'the fuel handicap stays its own number');
  assert.deepEqual(W.gripOf(C, 'wet', 'W'), { speed: 100, brake: 85, hinder: 0 });
  assert.deepEqual(
    W.gripOf(W.clean({ hinder: 'off' }), 'wet', 'S'),
    { speed: 100, brake: 100, hinder: 0 },
    'a system that does not hinder'
  );
  assert.equal(W.clean({ wetOnDrySpeed: 5, wetOnDryBrake: 140 }).grip.speed.wet.dry, 10, 'a top speed of at least 10 %');
  assert.equal(W.clean({ wetOnDryBrake: 140 }).grip.brake.wet.dry, 100);
  assert.equal(Object.keys(W.GKEYS).length, 24);
  assert.equal(W.GRIP_PRESET_KEYS.join(), 'gentle,standard,strong');
  assert.equal(W.GRIP_PRESETS.gentle.table.speed.wet.dry, 89, 'Gentle: half of what Standard takes');
  assert.equal(W.GRIP_PRESETS.strong.table.speed.wet.dry, 56, 'Strong: twice the speed');
  assert.equal(W.GRIP_PRESETS.strong.table.brake.wet.dry, 33, '...and one and a half times the brake');
  assert.equal(C.via, 'auto');
  assert.equal(W.clean({ hVia: 'both' }).via, 'both');
  assert.equal(W.clean({ hVia: 'nonsense' }).via, 'auto');
  // an older race config without a grip table: the speed of its handicap, no brake of its own
  const old = { ...C, grip: undefined };
  assert.deepEqual(W.gripOf(old, 'wet', 'S'), { speed: 75, brake: 100, hinder: 25 });
});

test('WT1 in the engine: on oXigen with car control the weather hinders through the speed; the brake from the table; fuel when chosen', () => {
  const mk = (rec: Rec, speedFx = true) => {
    const r = RE.createRace({
      type: 'race',
      laps: 30,
      speedFx,
      fuel: RE.fuelConfig({}, { tank: 100, perLap: 2, rate: 10, empty: 'retire' }, null),
      weather: W.clean({ startMode: 'director', ...rec }, 1),
      entries: [
        { lane: 0, driverName: 'A', tyre: 'S' },
        { lane: 1, driverName: 'B', tyre: 'W' }
      ]
    });
    r.start(0);
    r.wxSet('wet', 100);
    return r;
  };
  const r = mk({});
  assert.equal(r.cars[0].wxs, -22, 'slicks in the rain: 78 %');
  assert.equal(r.cars[0].wxBrake, 55);
  assert.equal(r.cars[0].wx, 0, 'not through the fuel (auto on oXigen: the speed)');
  assert.equal(r.factorsOf(0).use, 1);
  assert.equal(r.cars[1].wxs, 0);
  assert.equal(r.cars[1].wxBrake, 85, 'wets in the rain: brake 85');
  const o = CC.options({ carControl: 'on' });
  assert.equal(CC.limitOf(r.cars[0], o).pct, 78);
  assert.deepEqual(CC.brakeOf(r.cars[0], o).why, [{ src: 'weather', pct: 55 }]);
  assert.equal(CC.brakeOf(r.cars[1], o, { wet: true }).pct, 85, 'the table, not the old 80 % for every car');
  const both = mk({ hVia: 'both' });
  assert.equal(both.cars[0].wxs, -22);
  assert.equal(both.cars[0].wx, -25, 'both: the fuel handicap too');
  assert.ok(both.factorsOf(0).use > 1);
  const fuel = mk({ hVia: 'fuel' });
  assert.equal(fuel.cars[0].wxs, 0);
  assert.equal(fuel.cars[0].wx, -25);
  assert.equal(CC.limitOf(fuel.cars[0], o).pct, 100, 'through the fuel only: full speed');
  const analogue = mk({}, false);
  assert.equal(analogue.cars[0].wx, -25, 'without car control (auto): the fuel, as before');
  assert.equal(analogue.cars[0].wxs, 0);
  // the Race Director's weather view says the grip
  const v = W.view(r, 'running', 200);
  assert.equal(v.rows[0].gripText, 'Top speed 78% · brake 55%');
  assert.equal(v.rows[1].speed, 100);
  // the weather switched off: no speed, no brake taken
  r.setSystem('weather', false, 300);
  assert.equal(r.cars[0].wxs, 0);
  assert.equal(r.cars[0].wxBrake, undefined);
});

test('WT1 on the virtual oXigen dongle: car 1 on slicks gets top speed 78 % (command 2) and brake 55 (command 5); car 2 on wets brake 85', () => {
  const x = oxRig({
    cfg: { speedFx: true, weather: W.clean({ startMode: 'director' }, 1) },
    entries: [
      { lane: 0, driverName: 'A', tyre: 'S' },
      { lane: 1, driverName: 'B', tyre: 'W' }
    ]
  });
  x.start();
  x.run(3000);
  assert.equal(x.last(1, 'maxSpeed'), 255, 'dry: full speed');
  x.R.wxSet('wet', x.t);
  x.run(500);
  assert.equal(x.last(1, 'maxSpeed'), CC.speedValue(78));
  assert.equal(x.last(1, 'brake'), CC.speedValue(55));
  assert.equal(x.last(2, 'maxSpeed'), 255);
  assert.equal(x.last(2, 'brake'), CC.speedValue(85));
  assert.equal(x.R.cars[0].ccLimit.why[0].src, 'weather');
  x.R.wxSet('dry', x.t);
  x.run(500);
  assert.equal(x.last(1, 'maxSpeed'), 255, 'the rain is gone: full speed again');
  assert.equal(x.last(1, 'brake'), 255);
  assert.equal(x.last(2, 'maxSpeed'), CC.speedValue(92), 'wets on a dry track: 92 %');
  x.b.off();
});

// ---- WT2 wet tolerance ----
test('WT2: the wet factors every system reads; a deslot in the wet costs half the damage points (halves add up)', () => {
  const C = W.clean({}, 1);
  assert.deepEqual(W.wetFactors(C, 'wet'), { on: true, points: 0.5, free: 1.5 });
  assert.deepEqual(W.wetFactors(C, 'clearing'), { on: false, points: 1, free: 1 });
  assert.deepEqual(W.wetFactors(W.clean({ wetTol: 'off' }), 'wet'), { on: false, points: 1, free: 1 });
  assert.deepEqual(W.wetFactors(W.clean({ wetDeslotX: 0.25, wetFreeX: 2 }), 'wet'), { on: true, points: 0.25, free: 2 });
  const c: Rec = {};
  assert.deepEqual([WG.carry(c, 0.5), WG.carry(c, 0.5), WG.carry(c, 0.5)], [0, 1, 0]);
  assert.equal(c.wxRest, 0.5);
  // the real dongle: two deslots in the rain are one damage point; in the dry each is one
  const x = oxRig({ cfg: { damage: Dm.clean(Dm.defaults(), 25), weather: W.clean({ startMode: 'director' }, 1), speedFx: true } });
  x.start();
  x.run(8000);
  x.R.wxSet('wet', x.t);
  assert.deepEqual(x.R.wetFactors(), { on: true, points: 0.5, free: 1.5 });
  const a = x.R.cars[0];
  for (let k = 0; k < 2; k++) {
    x.sim.deslot(1);
    x.run(900);
    x.sim.deslot(1, false);
    x.run(4000);
  }
  assert.equal(IL.deslotsSince(a).length, 2);
  assert.equal(a.dmg, 1, 'two wet deslots: half a point each');
  x.R.wxSet('dry', x.t);
  x.sim.deslot(1);
  x.run(900);
  x.sim.deslot(1, false);
  x.run(1000);
  assert.equal(a.dmg, 2, 'a dry deslot: a whole point');
  x.b.off();
});

// ---- WT3 the track dries in steps ----
test('WT3: during Clearing the grip moves in equal steps from the wet row to the dry row (4 laps: a quarter a lap)', () => {
  const C = W.clean({ clearingFor: 4 }, 1);
  assert.equal(W.dryFrac(C, 18, 18), 0);
  assert.equal(W.dryFrac(C, 18, 19), 0.25);
  assert.equal(W.dryFrac(C, 18, 21), 0.75);
  assert.equal(W.dryFrac(C, 18, 30), 1);
  assert.equal(W.dryFrac(W.clean({ clearingFor: 4, dryMode: 'once' }), 18, 19), null, 'at once: the Clearing row');
  assert.equal(W.dryFrac(W.clean({ clearingFor: 0 }), 18, 19), null, 'no Clearing: nothing to dry');
  const T = W.clean({ unit: 'time', clearingFor: 2 }, 1);
  assert.equal(W.dryFrac(T, 60000, 60000 + 59000), 0, 'in minutes: a step a minute');
  assert.equal(W.dryFrac(T, 60000, 60000 + 61000), 0.5);
  assert.deepEqual(
    [0, 0.25, 0.5, 0.75, 1].map(f => W.gripOf(C, 'clearing', 'S', f).speed),
    [78, 84, 89, 95, 100],
    'slicks: 78 → 84 → 89 → 95 → 100 %'
  );
  assert.deepEqual(
    [0, 0.5, 1].map(f => W.gripOf(C, 'clearing', 'W', f).speed),
    [100, 96, 92],
    'wets lose the same way'
  );
  // the engine by laps of the leader: rain at lap 2 for 2 laps, then Clearing for 4 laps
  const r = RE.createRace({
    type: 'race',
    laps: 30,
    speedFx: true,
    weather: W.clean({ startAt: 2, rainFor: 2, cloudyFor: 0, clearingFor: 4 }, 1),
    entries: [{ lane: 0, driverName: 'A', tyre: 'S' }]
  });
  r.start(0);
  const seen: [string, number][] = [];
  for (let k = 1; k <= 9; k++) {
    r.cross(0, k * 10000);
    seen.push([r.wxState, 100 + (r.cars[0].wxs || 0)]);
  }
  assert.deepEqual(seen, [
    ['dry', 100],
    ['wet', 78],
    ['wet', 78],
    ['clearing', 78],
    ['clearing', 84],
    ['clearing', 89],
    ['clearing', 95],
    ['dry', 100],
    ['dry', 100]
  ]);
  assert.equal(r.wxDry, null, 'dry again: no drying');
  // after a restore the drying goes on from the race log
  const q = RE.createRace({
    type: 'race',
    laps: 30,
    speedFx: true,
    weather: W.clean({ startAt: 2, rainFor: 2, cloudyFor: 0, clearingFor: 4 }, 1),
    entries: [{ lane: 0, driverName: 'A', tyre: 'S' }]
  });
  q.start(0);
  for (let k = 1; k <= 5; k++) q.cross(0, k * 10000);
  const snap = q.snapshot(55000);
  const back = RE.createRace({ ...q.cfg });
  assert.equal(back.restore(snap), true);
  back.resume(60000);
  back.cross(0, 65000);
  assert.equal(back.wxDry, 0.5);
  assert.equal(100 + back.cars[0].wxs, 89);
});

// ---- WT4 tyre wear from what the car did ----
test('WT4: base × 0.7–1.3 by the time at full throttle, + 0.5 % per lane change, + 2 % per deslot (the preview: 4.5 → 8.5 %)', () => {
  const d = Tw.cleanDrive({});
  assert.deepEqual(d, { car: true, low: 0.7, high: 1.3, lane: 0.5, deslot: 2, brake: 'curve' });
  assert.equal(Tw.cleanDrive({ wearFrom: 'laps' }).car, false);
  assert.equal(TD.triggerFactor(d, { mean: 80, full: 70 }), 1.12);
  const w = TD.lapWear(d, { base: 4.5, tr: { mean: 80, full: 70 }, lanes: 3, deslots: 1 });
  assert.equal(Math.round(w.wear * 1000) / 1000, 8.54, '4.5 × 1.12 + 1.5 + 2');
  assert.equal(TD.whyText(w, d), '4.5 % base, × 1.12 trigger, 3 lane changes +1.5 %, 1 deslot +2 % = 8.5 %');
  assert.equal(
    TD.lapWear(d, { base: 4.5, tr: null, ps: 1.2, lanes: null, deslots: 0 }).wear,
    4.5 * 1.2,
    'no trigger: Push & Save’s factor'
  );
  assert.equal(TD.lapWear(d, { base: 4.5, tr: { mean: 0, full: 0 } }).wear, 4.5 * 0.7, 'never at full throttle: 0.7');
  assert.equal(
    TD.lapWear(Tw.cleanDrive({ wearFrom: 'laps' }), { base: 4.5, tr: { mean: 80, full: 100 }, lanes: 9, deslots: 3 }).wear,
    4.5,
    'laps only'
  );
  assert.equal(TD.lapWear(d, { base: 4.5, tr: null, lanes: null, deslots: 1 }).wear, 6.5, 'Carrera: the laps and the guessed deslots');
});

test('WT4 on the virtual oXigen dongle: each lap wears by its trigger, its lane changes and its deslots, from the incident ledger', () => {
  const tw = Tw.clean({ ...Tw.defaults(), setsMode: 'none' }, { laneLen: [], disp: 'm' });
  const x = oxRig({
    cfg: { type: 'race', laps: 50, duration: 0, tyrewear: tw },
    entries: [{ lane: 0, driverName: 'A', tyre: 'S' }],
    cars: 1
  });
  x.start();
  x.run(15000);
  const a = x.R.cars[0];
  assert.ok(a.laps.length >= 2, 'laps: ' + a.laps.length);
  const k = a.laps.length - 1,
    tr = IL.triggerOfLap(a, k);
  assert.ok(tr && tr.full > 0, 'the trigger of the lap');
  const want = 4.5 * TD.triggerFactor(tw.drive, tr) + 0.5 * (IL.lanesOfLap(a, k) || 0) + 2 * IL.deslotsOfLap(a, k).length;
  assert.equal(a.twWhy.trigger, TD.triggerFactor(tw.drive, tr));
  assert.ok(Math.abs(a.twWhy.wear - want) < 0.002, `wear of lap ${k + 1}: ${a.twWhy.wear}, want ${want}`);
  // the lap with a deslot: the flat spot is in its wear
  x.sim.deslot(1);
  x.run(800);
  x.sim.deslot(1, false);
  const dk = IL.deslotsSince(a).pop().lap;
  while (a.laps.length <= dk) x.run(50);
  assert.equal(a.twWhy.deslots, 1, 'the deslot of lap ' + (dk + 1));
  const tk = IL.triggerOfLap(a, dk);
  const want2 = 4.5 * TD.triggerFactor(tw.drive, tk) + 0.5 * (IL.lanesOfLap(a, dk) || 0) + 2;
  assert.ok(Math.abs(a.twWhy.wear - want2) < 0.002, `wear of the lap with the deslot: ${a.twWhy.wear}, want ${want2}`);
  x.b.off();
});

// ---- WT5 worn tyres lose the brake ----
test('WT5: the brake follows the grip curve, twice its effect (Soft at 10 %: 80 % and brake 60); Carrera one J0 step under 10 %', () => {
  const tw = Tw.clean(Tw.defaults(), { laneLen: [], disp: 'm' });
  assert.equal(TD.brakeOf(tw.drive, Tw.effectPct(tw, 'S', 10)), 60);
  assert.equal(TD.brakeOf(tw.drive, Tw.effectPct(tw, 'S', 0)), 40);
  assert.equal(TD.brakeOf(tw.drive, Tw.effectPct(tw, 'S', 90)), 100, 'a fresh set helps the speed, the brake stays');
  assert.equal(TD.brakeOf(Tw.cleanDrive({ wornBrake: 'stays' }), -20), 100, 'the brake stays');
  const r = RE.createRace({ type: 'race', laps: 50, speedFx: true, tyrewear: tw, entries: [{ lane: 0, driverName: 'A', tyre: 'S' }] });
  r.start(0);
  r.cars[0].twLife = 10;
  r.cross(0, 1000);
  r.cross(0, 9000);
  const c = r.cars[0];
  assert.ok(c.twLife < 10);
  const o = CC.options({ carControl: 'on' });
  assert.equal(CC.brakeOf(c, o).why[0].src, 'tyres');
  assert.equal(CC.brakeOf(c, o).pct, TD.brakeOf(tw.drive, Tw.effectPct(tw, 'S', c.twLife)));
  assert.ok(CC.limitOf(c, o).pct < 80, 'and the speed');
  assert.equal(TD.cuSteps({ twLife: 9.9 }, true), 1);
  assert.equal(TD.cuSteps({ twLife: 10 }, true), 0);
});

// ---- WT6 tyre temperature from the trigger ----
test('WT6: the heat comes from the trigger and the lane changes; a cold fresh set brakes 10 lower on its out-lap', () => {
  assert.equal(TD.heat({ mean: 80, full: 50 }, 0), 0);
  assert.equal(TD.heat({ mean: 90, full: 100 }, 0), 1);
  assert.equal(TD.heat({ mean: 20, full: 0 }, 0), -1);
  assert.equal(TD.heat({ mean: 70, full: 60 }, 3), 0.5);
  assert.equal(TD.heat(null, 3), null, 'no trigger: Push & Save says');
  const tw = Tw.clean({ ...Tw.defaults(), tempOn: 'on', setsMode: 'none', changeSeconds: 0 }, { laneLen: [], disp: 'm' });
  const r = RE.createRace({
    type: 'race',
    laps: 50,
    tyrewear: tw,
    fuel: RE.fuelConfig({}, { tank: 100, perLap: 2, rate: 50, empty: 'retire' }, null),
    entries: [{ lane: 0, driverName: 'A', tyre: 'S' }]
  });
  r.start(0);
  r.cross(0, 1000);
  r.cross(0, 9000);
  r.block(0, 17000);
  r.tick(19500);
  r.unblock(0, 20000);
  const c = r.cars[0];
  assert.equal(c.twOut, true, 'a fresh, cold set');
  const o = CC.options({ carControl: 'on' });
  assert.deepEqual(CC.brakeOf(c, o).why, [{ src: 'tyres', pct: 90 }]);
  r.cross(0, 27000);
  assert.equal(c.twOut, false, 'the out-lap is over');
  assert.equal(CC.brakeOf(c, o).pct, 100);
  // on oXigen the temperature of a lap follows its trigger: a lap at full throttle heats more than a lap of coasting
  const lapAt = (full: number) => {
    const q = RE.createRace({ type: 'race', laps: 50, tyrewear: tw, entries: [{ lane: 0, driverName: 'A', tyre: 'S' }] });
    q.start(0);
    q.cross(0, 1000);
    for (let k = 1; k <= 10; k++) q.cross(0, 1000 + k * 8000, { powers: Array.from({ length: 20 }, (_, n) => (n < full * 20 ? 127 : 60)) });
    return q.cars[0].twTemp;
  };
  assert.ok(lapAt(1) > lapAt(0), `full throttle ${lapAt(1)} hotter than coasting ${lapAt(0)}`);
});

// ---- Carrera: the J0 steps ----
test('Carrera: the rain slows every car one J0 step while Wet, back halfway through Clearing; a worn set and a failure add their own', () => {
  const x = cuRig({ cfg: { weather: W.clean({ startMode: 'director', clearingFor: 4 }, 1) } });
  x.run(2000);
  assert.deepEqual(x.words(), [], 'dry: nothing written');
  x.R.wxSet('wet', x.t);
  x.run(1000);
  assert.deepEqual(
    x.words(),
    [
      [1, 13],
      [2, 13]
    ],
    'level 10 → 9 for both cars'
  );
  assert.deepEqual(WG.cuSteps(x.R.cars[0], x.R, {}), { steps: 1, why: ['rain'] });
  assert.deepEqual(WG.cuSteps(x.R.cars[0], x.R, { cuSlowRain: 'off' }), { steps: 0, why: [] }, 'its switch');
  x.R.wxSet('clearing', x.t);
  x.run(600);
  assert.equal(x.words().length, 2, 'Clearing begins as wet: still one step');
  x.run(13000); // (two laps of the leader of the four of Clearing)
  assert.equal(x.R.wxDry, 0.5);
  assert.deepEqual(
    x.words().slice(2),
    [
      [1, 15],
      [2, 15]
    ],
    'halfway through Clearing the step lifts'
  );
  x.b.off();
  // a worn set (Tyre Wear) and the rain add up
  const y = cuRig({
    cfg: { weather: W.clean({ startMode: 'director' }, 1), tyrewear: Tw.clean(Tw.defaults(), { laneLen: [], disp: 'm' }) }
  });
  y.run(1000);
  y.R.cars[0].twLife = 5;
  y.R.wxSet('wet', y.t);
  y.run(1000);
  assert.deepEqual(
    y.words(),
    [
      [1, 11],
      [2, 13]
    ],
    'car 1: two steps (rain and worn tyres), car 2: the rain'
  );
  assert.deepEqual(WG.cuSteps(y.R.cars[0], y.R, {}).why, ['rain', 'tyres']);
  y.b.off();
});

// ---- the setup summary ----
test('the setup summary: the wet tolerance and the tyre wear of a deslot and a lane change', () => {
  const recs: Rec = { weathersystems: [{ id: 'w', ...W.DEFAULTS }], tyrewearsystems: [{ id: 't', ...Tw.defaults() }] };
  const find = (table: string, id: unknown) => (recs[table] || []).find((x: Rec) => x.id === id) || null;
  const lines = IL.costs.lines({ setup: { weather: 'w', tyreWear: 't' }, find });
  assert.deepEqual(
    lines
      .filter((l: Rec) => l.system === 'Weather' || l.system === 'Tyre wear')
      .sort((a: Rec, b: Rec) => (a.system + a.incident).localeCompare(b.system + b.incident)),
    [
      { system: 'Tyre wear', incident: 'A deslot', cost: '+2 % tyre wear (a flat spot)' },
      { system: 'Tyre wear', incident: 'A lane change (oXigen)', cost: '+0.5 % tyre wear' },
      { system: 'Weather', incident: 'A deslot in the wet', cost: 'damage points × 0.5, the free deslot limit × 1.5' }
    ]
  );
  assert.equal(
    IL.costs.lines({ setup: { weather: 'w', disabledSystems: 'weather' }, find }).filter((l: Rec) => l.system === 'Weather').length,
    0
  );
});

// ---- the screens: Race Control, the widgets ----
test('Race Control: the pills of the weather and the chips of each car (the grip, a worn set, the refuelling with Release, the warning lap)', () => {
  const RC = require('../renderer/racecontrol.js');
  const r = RE.createRace({
    type: 'race',
    laps: 30,
    speedFx: true,
    damage: Dm.clean(Dm.defaults(), 25),
    weather: W.clean({ startMode: 'director' }, 1),
    entries: [
      { lane: 0, driverName: 'Pieter', tyre: 'S' },
      { lane: 1, driverName: 'Sanne', tyre: 'W' }
    ]
  });
  r.start(0);
  r.wxSet('wet', 100);
  assert.deepEqual(
    WG.pills(r).map((p: Rec) => p.text),
    ['Grip: wet table', 'Deslots × 0.5', 'Pieter on slicks']
  );
  assert.deepEqual(
    WG.chips(r, 0, 200).map((c: Rec) => c.text),
    ['S 78 % · brake 55']
  );
  r.cars[1].holds = { refuel: { at: 0 } };
  r.cars[1].failWarn = { k: 0, lap: 1 };
  r.cars[1].twBrake = 60;
  const ch = WG.chips(r, 1, 200);
  assert.deepEqual(
    ch.map((c: Rec) => c.text),
    ['Refuelling', 'Release', 'Sounds rough', 'W 100 % · brake 85', 'Worn · brake 60']
  );
  const html = RC.towerHtml([{ pos: 1, name: 'Sanne', lane: 1, laps: 3, last: 5000, best: 5000, chips: ch }]);
  assert.match(html, /<button type="button" class="rc-chip call" data-rc-chip="refuelend" data-rc-lane="1">Release<\/button>/);
  r.wxSet('clearing', 300);
  assert.equal(WG.pills(r)[0].text, 'Grip: drying 0 %');
});

test('the widgets: Current Tyres can show the grip, the Weather Forecast the drying track and the wet tolerance, {grip} and {drying}, the Tyre Wear brake', () => {
  const WW = require('../renderer/weatherwidgets.js');
  const TWW = require('../renderer/tyrewidgets.js');
  const r = RE.createRace({
    type: 'race',
    laps: 30,
    speedFx: true,
    weather: W.clean({ startMode: 'director', clearingFor: 4 }, 1),
    entries: [{ lane: 0, driverName: 'A', tyre: 'S' }]
  });
  r.start(0);
  r.wxSet('wet', 100);
  const c = r.cars[0];
  assert.match(WW.tyreContent({ tyreGrip: true, tyreWarn: false, tyreShow: 'both' }, c, { eng: r }).html, /78% · brake 55/);
  assert.doesNotMatch(WW.tyreContent({ tyreWarn: false }, c, { eng: r }).html, /brake/, 'off by default');
  assert.match(WW.forecastContent({ showGrip: true, show: 'text' }, { eng: r }, 200).html, /Deslots × 0\.5/);
  assert.equal(WW.laneVars(c, r).grip, '78% · brake 55');
  assert.equal(WW.raceVars(r, 200).drying, 'Deslots × 0.5');
  r.wxSet('clearing', 300);
  assert.equal(WW.raceVars(r, 400).drying, 'Drying 0%');
  const row = {
    tyre: 'Soft',
    code: 'S',
    shown: 8,
    life: 8,
    level: 'crit',
    leftText: '1 lap',
    effect: -21,
    effectText: '−21%',
    brake: 58,
    whyText: '4.5 % base = 4.5 %'
  };
  assert.match(TWW.rowHtml(row, { look: 'wear', showBrake: true, showWhy: true }).html, /brake 58%[\s\S]*4\.5 % base/);
  assert.doesNotMatch(TWW.rowHtml(row, { look: 'wear' }).html, /brake 58%/, 'off by default');
});

// ---- the review of the combined race systems: each finding reproduced, then fixed ----
test('review WT2: the most BoP may hinder floors BoP only; the weather and the tyres take grip below it', () => {
  const o = CC.options({ carControl: 'on' }, { via: 'speed', who: 'both', room: 6, maxHinder: 15 });
  assert.equal(CC.limitOf({ wxs: -22 }, o).pct, 72, 'slicks in the wet: 94 − 22');
  assert.equal(CC.limitOf({ wxs: -22, tw: -20 }, o).pct, 52, 'and a worn set');
  assert.equal(CC.limitOf({ bop: -30 }, o).pct, 85, 'BoP itself still stops at 85');
  assert.equal(CC.limitOf({ bop: -30, wxs: -10 }, o).pct, 75, 'BoP at its floor, then the weather');
});

test('review WT4: Clearing set during a pause dries from where the race clock stood, also after a restore', () => {
  const cfg = () => ({
    type: 'timed',
    duration: 3600,
    laps: 0,
    speedFx: true,
    weather: W.clean({ startMode: 'director', unit: 'time', clearingFor: 4 }, 1),
    entries: [{ lane: 0, tyre: 'wet' }]
  });
  const r = RE.createRace(cfg());
  r.start(0);
  r.cross(0, 5000);
  r.wxSet('wet', 10000);
  r.pause(60000);
  r.wxSet('clearing', 180000); // (set during a pause of 2 minutes)
  r.resume(200000);
  for (let t = 200000; t <= 260000; t += 1000) r.tick(t);
  const live = r.wxDry;
  assert.ok(live > 0, 'it dries');
  assert.equal(r.events.filter((e: Rec) => e.type === 'weather').pop().at, 60000, 'logged at the race clock of the pause');
  const r2 = RE.createRace(cfg());
  assert.equal(r2.restore(JSON.parse(JSON.stringify(r.snapshot(260000)))), true);
  r2.resume(260000);
  r2.tick(260100);
  assert.equal(r2.wxDry, live, 'the restored race dries as far as the live one');
});

test('review WT5: a tyre brake is shown only where it is sent (oXigen with car control)', () => {
  for (const [device, speedFx, sent] of [
    ['carrera', false, false],
    ['oxigen', false, false],
    ['oxigen', true, true]
  ] as const) {
    const r = RE.createRace({
      type: 'race',
      laps: 30,
      device,
      speedFx,
      weather: W.clean({ startMode: 'director' }, 1),
      entries: [
        { lane: 0, tyre: 'soft' },
        { lane: 1, tyre: 'soft' }
      ]
    });
    r.start(0);
    r.cross(0, 1000);
    r.wxSet('wet', 2000);
    const chips = WG.chips(r, 0, 3000).map((c: Rec) => c.text);
    assert.equal(Number.isFinite(r.cars[0].wxBrake), sent, `${device} ${speedFx ? 'with' : 'without'} car control: the brake set`);
    assert.equal(
      chips.some((t: string) => /brake/.test(t)),
      sent,
      `${device} ${speedFx ? 'with' : 'without'} car control: ${chips.join(', ')}`
    );
  }
});

test('review WT8: on Carrera a failure is a source of its own, as on oXigen: the most steps of rain + tyres and the failure, not their sum', () => {
  const eng = { weather: { hinder: true }, wxState: 'wet', failures: { list: [] } };
  const engine = { laps: [], fail: { k: 3, name: 'Engine', lap: 0, does: 'limp' } };
  assert.equal(WG.cuSteps({ laps: [] }, eng, {}).steps, 1, 'the rain: one step');
  assert.equal(WG.cuSteps(engine, eng, {}).steps, 2, 'rain and an engine failure: the engine failure (2), not 3');
  assert.equal(
    WG.cuSteps({ laps: [], fail: { k: 0, name: 'Lift', lap: 0, does: 'cap' } }, eng, {}).steps,
    1,
    'rain and a failure of one step: 1'
  );
  assert.deepEqual(WG.cuSteps(engine, eng, {}).why, ['rain', 'failure']);
});

test('review QA3: the tyre view is made once for one update of the screens (within 100 ms, nothing new in the race)', () => {
  const r = RE.createRace({
    type: 'race',
    laps: 30,
    tyrewear: Tw.clean({ ...Tw.defaults() }, { laneLen: [], disp: 'm' }),
    entries: [
      { lane: 0, tyre: 'soft' },
      { lane: 1, tyre: 'soft' }
    ]
  });
  r.start(0);
  let calls = 0;
  const twOf = r.twOf;
  r.twOf = (i: number, t: number) => (calls++, twOf(i, t));
  const a = Tw.view(r, [0, 1], 1000);
  assert.equal(Tw.view(r, [0, 1], 1050), a, 'the same update: the same view');
  assert.equal(calls, 2, 'each car asked once');
  assert.notEqual(Tw.view(r, [0, 1], 1200), a, 'later: made again');
  const b = Tw.view(r, [0, 1], 1210);
  r.cross(0, 1220);
  assert.notEqual(Tw.view(r, [0, 1], 1230), b, 'a lap in between: made again');
  assert.notEqual(Tw.view(r, [1], 1230), Tw.view(r, [0, 1], 1230), 'other lanes: their own view');
});
