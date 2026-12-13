'use strict';
// SlotForge Grid: the device fields of Live Race (renderer/devicefields.ts, design preview "Live Race: device fields per car", option A):
// the columns per device and their switches, the fold rules (two tables, a phone), what the Device cell shows, the ghost car and pace car rows
// (renderer/ghostview.ts reads them from the race log), the classic leaderboard that draws them (timing.ts, widgets.ts), and the device data that
// reaches every screen: the oXigen link and the battery all-clear (oxigenlink.ts), the first Control Unit fuel value (carrerarace.ts), car.dev
// in the shared car fields (liveshare.ts).
const test = require('node:test');
const assert = require('node:assert/strict');
const DF = require('../renderer/devicefields.js');
const GV = require('../renderer/ghostview.js');
require('../renderer/carcontrol.js');
const E = require('../renderer/engine.js');
const V = require('../renderer/virtualrival.js');
const Tm = require('../renderer/timing.js');
const Wd = require('../renderer/widgets.js');
const LS = require('../renderer/liveshare.js');
const OL = require('../renderer/oxigenlink.js');
const CR = require('../renderer/carrerarace.js');
const P = require('../renderer/carreraprotocol.js');

type Rec = Record<string, any>; // any: the stand-ins and what they record, read back by the tests
const strip = (h: string) =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const car = (lane: number, more: Rec = {}) => ({ lane, laps: [], blockAt: null, retired: false, dq: false, ...more }) as Rec;

test('the columns: each device its own, each behind its switch; off unless switched on', () => {
  const all = { devId: true, devLink: true, devPit: true, devLimit: true, devFuel: true };
  assert.deepEqual(DF.columns(all, 'oxigen', 'cols'), ['id', 'link', 'batt', 'pit', 'lim']);
  assert.deepEqual(
    DF.columns({ ...all, devInfo: true }, 'oxigen', 'cols'),
    ['id', 'link', 'batt', 'pit', 'lim', 'info'],
    'R11: the INFO column'
  );
  assert.deepEqual(
    DF.columns(all, 'carrera', 'cols'),
    ['id', 'fuel', 'pit', 'lim'],
    'Carrera: no link or battery; Limit = held, pit limiter, slowed'
  );
  assert.deepEqual(DF.columns({}, 'oxigen', 'cols'), [], 'nothing switched on: no column');
  assert.deepEqual(DF.columns(all, '', 'cols'), [], 'no device: no column');
  assert.deepEqual(DF.columns({ devLink: true }, 'oxigen', 'cols'), ['link', 'batt'], 'one switch for the link and the battery');
  assert.deepEqual(DF.columns({ devFuel: true }, 'oxigen', 'cols'), [], 'the Carrera fuel switch draws nothing on oXigen');
  assert.deepEqual(
    DF.SWITCHES.map((s: string[]) => s[0]),
    ['devId', 'devThrottle', 'devPit', 'devLimit', 'devLink', 'devInfo', 'devFuel', 'devSpecial']
  );
  // (O11) the live trigger: oXigen only, next to the controller ID; the Carrera Control Unit reports no trigger
  assert.deepEqual(DF.columns({ devId: true, devThrottle: true }, 'oxigen', 'cols'), ['id', 'thr']);
  assert.deepEqual(DF.columns({ devThrottle: true }, 'carrera', 'cols'), [], 'Carrera: no Throttle column');
  assert.deepEqual(
    DF.columns({ devId: true, devThrottle: true }, 'oxigen', 'fold'),
    ['id', 'dev'],
    'folded: the trigger is not something wrong'
  );
  assert.equal(DF.headOf('thr', 'oxigen'), 'Throttle');
  const st = (thr: unknown) => DF.stateOf(car(0, { thr, dev: { kind: 'oxigen', link: 'on' } }), { kind: 'oxigen' });
  assert.match(DF.cellHtml('thr', st(85), 'oxigen', 'cols'), /width:85%/);
  assert.match(DF.cellHtml('thr', st(0), 'oxigen', 'cols'), /class="z">0/, 'a car that stands reads 0, in red');
  assert.match(DF.cellHtml('thr', st(null), 'oxigen', 'cols'), /dv-dash/, 'no record: a dash');
  assert.deepEqual(
    Wd.def('leaderboard')
      .options.filter((o: Rec) => o.device !== undefined)
      .map((o: Rec) => [o.key, o.classic, o.default, o.device]),
    DF.SWITCHES.map(([k, , d]: string[]) => [k, true, false, d]),
    'the switches are classic options of the leaderboard, off by default, each naming its device'
  );
  assert.equal(DF.headOf('id', 'oxigen'), 'Ctrl');
  assert.equal(DF.headOf('id', 'carrera'), 'Addr');
});

test('the fold rules: above 20 cars (two tables) the ID and one Device cell; on a phone only the Device cell', () => {
  assert.equal(DF.foldOf(20, false), 'cols');
  assert.equal(DF.foldOf(21, false), 'fold');
  assert.equal(DF.foldOf(39, false), 'fold');
  assert.equal(DF.foldOf(6, true), 'phone');
  assert.equal(DF.foldOf(39, true), 'phone');
  const all = { devId: true, devLink: true, devPit: true, devLimit: true };
  assert.deepEqual(DF.columns(all, 'oxigen', 'fold'), ['id', 'dev']);
  assert.deepEqual(DF.columns({ devPit: true }, 'oxigen', 'fold'), ['dev'], 'without the ID switch: the Device cell alone');
  assert.deepEqual(DF.columns(all, 'oxigen', 'phone'), ['dev']);
  assert.deepEqual(DF.columns(all, 'carrera', 'phone'), ['dev']);
});

test('a car: the ID (outlined when paired by hand), the link, the battery flag, the pit lane, the limit with its reason, the fuel', () => {
  const setup = { carControl: 'on' };
  const ok = DF.stateOf(car(2, { address: 3, dev: { kind: 'oxigen', link: 'on', ago: 0, low: false } }), { setup, kind: 'oxigen' });
  assert.deepEqual([ok.id, ok.swap, ok.link, ok.low, ok.pit, ok.lim], [3, false, 'on', false, false, null]);
  assert.deepEqual(DF.wrongOf(ok), [], 'all well');
  const swap = DF.stateOf(car(2, { address: 17 }), { setup, kind: 'oxigen' });
  assert.equal(swap.swap, true, 'controller 17 drives car 3: outlined');
  assert.match(DF.cellHtml('id', swap, 'oxigen', 'cols'), /dv-id swap.*>17</);
  assert.equal(DF.stateOf(car(4), { setup, kind: 'oxigen' }).id, 5, 'without an address: the car number');
  // a damaged car in the pit lane, its battery low, its controller silent
  const bad = DF.stateOf(car(6, { dmgLvl: 1, blockAt: 1000, dev: { kind: 'oxigen', link: 'off', ago: 16, low: true } }), {
    setup,
    kind: 'oxigen'
  });
  assert.deepEqual(bad.lim, { pct: 70, why: ['damage'] });
  assert.deepEqual(DF.wrongOf(bad), ['pit', 'lim', 'batt', 'link'], 'what is wrong, in the order of the Device cell');
  assert.match(DF.cellHtml('lim', bad, 'oxigen', 'cols'), /70&nbsp;%<small>damage<\/small>/);
  assert.match(DF.cellHtml('link', bad, 'oxigen', 'cols'), /dv-link off.*Off/);
  assert.match(DF.cellHtml('batt', bad, 'oxigen', 'cols'), /dv-batt low.*LOW/);
  assert.match(DF.cellHtml('pit', bad, 'oxigen', 'cols'), /PIT/);
  assert.equal(strip(DF.cellHtml('dev', bad, 'oxigen', 'fold')), 'PIT 70 % damage LOW Off');
  assert.equal(DF.cellHtml('dev', ok, 'oxigen', 'fold'), '', 'the Device cell is empty when all is well...');
  assert.match(DF.cellHtml('dev', ok, 'oxigen', 'phone'), /dv-id.*>3</, '...on a phone it shows the ID');
  // a retired car: stop, out
  const out = DF.stateOf(car(1, { retired: true }), { setup, kind: 'oxigen' });
  assert.equal(out.out, true);
  assert.match(DF.cellHtml('lim', out, 'oxigen', 'cols'), /dv-lim stop"[^>]*>stop/);
  // car control off: no limit; Carrera: no limit at all (its speed is programmed in the Garage)
  assert.equal(DF.stateOf(car(6, { dmgLvl: 1 }), { setup: {}, kind: 'oxigen' }).lim, null);
  assert.equal(DF.stateOf(car(6, { dmgLvl: 1 }), { setup, kind: 'carrera' }).lim, null);
  // no record yet: a dash, never a guess
  const none = DF.stateOf(car(0, { dev: { kind: 'oxigen', link: '', ago: null, low: false } }), { setup, kind: 'oxigen' });
  assert.match(DF.cellHtml('link', none, 'oxigen', 'cols'), /dv-dash/);
  assert.match(DF.cellHtml('batt', none, 'oxigen', 'cols'), /dv-dash/);
  // the fuel: the Control Unit's 0-15, else SlotForge's share of the tank
  const cu = DF.stateOf(car(0, { dev: { kind: 'carrera', fuel: 11 } }), { setup, kind: 'carrera' });
  assert.match(DF.cellHtml('fuel', cu, 'carrera', 'cols'), /Fuel 11 of 14.*width:79%.*>11</);
  assert.match(
    DF.cellHtml('fuel', DF.stateOf(car(0, { dev: { kind: 'carrera', fuel: 2 } }), { kind: 'carrera' }), 'carrera', 'cols'),
    /dv-fuel low/
  );
  assert.match(DF.cellHtml('fuel', DF.stateOf(car(0), { kind: 'carrera', fuelPct: 0.5 }), 'carrera', 'cols'), />50%</);
  assert.match(DF.cellHtml('fuel', DF.stateOf(car(0), { kind: 'carrera' }), 'carrera', 'cols'), /dv-dash/);
  assert.equal(DF.kindOf([car(0), car(1, { dev: { kind: 'carrera', fuel: null } })]), 'carrera');
  assert.equal(DF.kindOf([car(0)]), '');
});

test('the ghost car and the pace car from the race log: on track, stands, deslotted, in; the pace car out and in', () => {
  const g = { format: 'pacer', lapMs: 8400, pct: 100, drive: 'cu', id: 6, safe: 8 };
  const eng: Rec = { events: [], cfg: { virtualRivals: [V.ghostEntry(g)] }, status: 'running', flag: 'green' };
  assert.equal(GV.settings(eng).lapMs, 8400, 'a second screen: the ghost from the cfg');
  assert.equal(GV.stateOf(eng), 'wait');
  eng.events.push({ type: 'ghost-out', car: -1, raceMs: 0 });
  assert.equal(GV.stateOf(eng), 'on');
  eng.events.push(
    { type: 'ghost-lap', car: -1, raceMs: 8500, lapMs: 8500, targetMs: 8400 },
    { type: 'ghost-lap', car: -1, raceMs: 16892, lapMs: 8392, targetMs: 8400 }
  );
  assert.deepEqual(GV.laps(eng), [8500, 8392]);
  eng.events.push({ type: 'ghost-deslot', car: -1, raceMs: 17000 });
  assert.equal(GV.stateOf(eng), 'desl');
  eng.events.push({ type: 'ghost-ontrack', car: -1, raceMs: 17500 });
  eng.status = 'paused';
  assert.equal(GV.stateOf(eng), 'stand');
  eng.status = 'running';
  const row = DF.ghostRow(eng, ['id', 'fuel', 'pit']);
  assert.match(row.roundel, /car-roundel ghost" data-car="7"/);
  assert.equal(strip(row.name), 'Ghost car · Pacer 8.400');
  assert.deepEqual([row.laps, row.best], ['2', '8.392']);
  assert.match(row.cells.id, />7</);
  assert.match(row.cells.fuel, /dv-tag ghost">On track/);
  assert.equal(row.cells.pit, '');
  eng.events.push({ type: 'ghost-in', car: -1, raceMs: 30000 });
  assert.equal(GV.stateOf(eng), 'in');
  // the pace car
  assert.match(DF.paceRow(eng, ['id', 'fuel', 'pit']).cells.fuel, />In</);
  eng.events.push({ type: 'cu-pace-car', car: -1, raceMs: 20000, out: true });
  const p = DF.paceRow(eng, ['id', 'fuel', 'pit']);
  assert.match(p.roundel, /car-roundel pace" data-car="8"/);
  assert.match(p.cells.id, />8</);
  assert.match(p.cells.fuel, /dv-tag out">Out/);
  assert.equal(DF.ghostRow({ events: [] }, ['id']), null, 'no ghost: no row');
});

// a race of three cars on a device, drawn as the classic leaderboard of Live Race
function board(kind: string, opt: Rec, more: Rec = {}) {
  const eng = E.createRace({
    type: 'race',
    laps: 50,
    endRule: 'all',
    entries: [0, 1, 2].map(i => ({ lane: i, driverId: 'd' + i, driverName: ['Alex', 'Sam', 'Kim'][i], address: i === 0 ? 17 : i + 1 })),
    ...more
  });
  eng.start(0);
  [0, 1, 2].forEach(i => eng.cross(i, 100 + i));
  [0, 1, 2].forEach(i => eng.cross(i, 8100 + i * 300));
  eng.cars.forEach((c: Rec, i: number) => {
    c.dev = kind === 'oxigen' ? { kind, link: i === 2 ? 'off' : 'on', ago: i === 2 ? 16 : 0, low: i === 1 } : { kind, fuel: [11, 9, 2][i] };
  });
  eng.block(1, 9000, true);
  const S = LS.makeShared({
    eng,
    layout: { widgets: [] },
    base: { personal: new Map(), track: Infinity, trackName: '' },
    flash: new Map(),
    bestBy: new Map(),
    now: 9500,
    phase: 'running',
    setup: { sessionType: 'race', carControl: 'on' }
  });
  return { eng, S, html: Tm.content({ type: 'leaderboard', opt }, S).html as string };
}

test('the classic leaderboard: the device columns after the timing ones, each with its heading; nothing changes when none is on', () => {
  const plain = board('oxigen', {}).html;
  assert.doesNotMatch(plain, /lb-dv|dv-/, 'no switch on: the board is as before');
  const { html } = board('oxigen', { devId: true, devLink: true, devPit: true, devLimit: true });
  assert.match(html, /<td class="lb-dv dv-first" data-th="Ctrl"><span class="dv-id swap" title="Controller 17">17<\/span><\/td>/);
  assert.equal((html.match(/data-th="Link"/g) || []).length, 3);
  assert.match(html, /data-th="Batt"><span class="dv-batt low"/, "Sam's battery is low");
  assert.match(html, /data-th="Pit"><span class="dv-pit">PIT/, 'Sam is in the pit lane');
  assert.match(html, /dv-link off/, "Kim's controller is silent");
  assert.match(html, /data-th="Limit"><\/td>/, 'no limit: an empty cell');
  // folded (two tables, Live Race above 20 cars): the ID and the Device cell
  const fold = board('oxigen', { devId: true, devLink: true, devPit: true, devMode: 'fold' }).html;
  assert.match(fold, /data-th="Ctrl"/);
  assert.match(fold, /data-th="Device"><span class="dv-marks"><span class="dv-pit">PIT<\/span><span class="dv-batt low"/);
  assert.doesNotMatch(fold, /data-th="Link"/);
  // a phone: place, car, driver, gap and the Device cell only
  const phone = board('oxigen', { devId: true, devPit: true, devMode: 'phone' }).html;
  const tds = [...phone.split('</tr>')[0].matchAll(/<td class="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(tds, ['lb-pos', 'lb-car', 'lb-name', 'lb-gap', 'lb-dv dv-first']);
  // Carrera: the address, the CU fuel, the pit lane
  const cu = board('carrera', { devId: true, devFuel: true, devPit: true }).html;
  assert.match(cu, /data-th="Addr"/);
  assert.match(cu, /data-th="Fuel"><span class="dv-fuel" title="Fuel 11 of 14/);
  assert.doesNotMatch(cu, /data-th="Link"|data-th="Limit"/);
});

test('the ghost car and the pace car rows: slim rows under the field, never classified', () => {
  const g = { format: 'pacer', lapMs: 8400, pct: 100, drive: 'cu', id: 6, safe: 8 };
  const { eng, S } = board('carrera', {}, { virtualRivals: [V.ghostEntry(g)] });
  eng.logEvent('ghost-out', -1, 0, { format: 'pacer', drive: 'cu' });
  eng.logEvent('cu-pace-car', -1, 9000, { out: true });
  const html = Tm.content({ type: 'leaderboard', opt: { devId: true, devFuel: true, devPit: true, devSpecial: true } }, S).html;
  const rows = html.split('</tr>');
  const gi = rows.findIndex((r: string) => /Ghost car/.test(r)),
    pi = rows.findIndex((r: string) => /Pace car/.test(r));
  assert.ok(gi > 2 && pi === gi + 1, 'the ghost, then the pace car, under the three cars');
  assert.match(rows[gi], /<tr[^>]*class="special firstspecial"/);
  assert.match(rows[gi], /<td class="lb-pos" title="Not classified">–<\/td>/);
  assert.match(rows[gi], /car-roundel ghost" data-car="7"/);
  assert.match(rows[gi], /dv-tag ghost">On track/);
  assert.match(rows[pi], /class="special"/);
  assert.match(rows[pi], /dv-tag out">Out/);
  // the first table of two (places 1-20) leaves the pace car to the second
  const first = Tm.content({ type: 'leaderboard', opt: { devId: true, devSpecial: true, to: 20 } }, S).html;
  assert.doesNotMatch(first, /Pace car/);
  // without the switch: the ghost is the comparison row it always was, no pace car
  const off = Tm.content({ type: 'leaderboard', opt: { devId: true } }, S).html;
  assert.doesNotMatch(off, /special|Pace car/);
});

test('the device data reaches every screen: car.dev is a shared car field', () => {
  const { eng } = board('oxigen', {});
  const st = LS.packDynamic({ eng, raceId: 'r', now: 9500, phase: 'running', flash: new Map(), bestBy: new Map(), bestAll: Infinity });
  assert.deepEqual(st.cars[1].dev, { kind: 'oxigen', link: 'on', ago: 0, low: true });
});

// ---- the bindings: what they put on the cars and in the log ----
function oxRig() {
  const events = new Set<(e: Rec) => void>();
  const rows: Rec[] = [];
  const link: Rec = {
    connected: true,
    synced: true,
    on(cb: (e: Rec) => void) {
      events.add(cb);
      return () => events.delete(cb);
    },
    onStatus: () => () => {},
    setState: () => true,
    cars: () => rows,
    emit: (e: Rec) => events.forEach(f => f({ atMs: 0, laps: 0, ...e }))
  };
  const cars: Rec[] = [car(0, { address: 5 }), car(1)];
  const r: Rec = { phase: 'running', flag: '', logs: [] as Rec[], t: 20000 };
  const ctx = {
    eng: () => ({ cars }),
    phase: () => r.phase,
    flag: () => r.flag,
    lights: () => 0,
    setup: {},
    slotIndex: (slot: number) => cars.findIndex(c => c.lane === slot),
    addressIndex: (a: number) => cars.findIndex(c => c.address === a),
    crossCar() {},
    pitEdge() {},
    trackcall() {},
    timingFault() {},
    notice() {},
    log: (kind: string, i: number, data: Rec) => r.logs.push({ kind, i, ...data }),
    actions: {},
    now: () => r.t
  };
  const b = OL.bindRace(link, ctx, () => ({ paceSpeed: 128 }));
  return { link, rows, cars, r, b };
}

test('oXigen: the link and the battery of each car on the car (car.dev), and the battery all-clear in the log', () => {
  const { link, rows, cars, r, b } = oxRig();
  b.sync();
  assert.deepEqual(cars[0].dev, { kind: 'oxigen', link: '', ago: null, low: false }, 'never seen: no link yet');
  rows.push({ id: 5, online: true, lastSeenAt: 19600, batteryLow: false }, { id: 2, online: false, lastSeenAt: 3000, batteryLow: false });
  b.sync();
  assert.deepEqual(cars[0].dev, { kind: 'oxigen', link: 'on', ago: 0, low: false }, 'controller 5 drives car 1');
  assert.deepEqual(cars[1].dev, { kind: 'oxigen', link: 'off', ago: 17, low: false }, 'controller 2 (slot 2) is silent');
  rows[0].batteryLow = true;
  link.emit({ type: 'battery-low', id: 5 });
  assert.equal(cars[0].dev.low, true);
  rows[0].batteryLow = false;
  link.emit({ type: 'battery-ok', id: 5 });
  assert.equal(cars[0].dev.low, false, 'the LOW mark goes when the battery is fine again');
  assert.deepEqual(
    r.logs.filter((l: Rec) => /battery/.test(l.kind)).map((l: Rec) => [l.kind, l.i]),
    [
      ['oxigen-battery-low', 0],
      ['oxigen-battery-ok', 0]
    ]
  );
  // the pace speed under a yellow flag, for the Pace widget
  r.flag = 'yellow';
  b.sync();
  r.flag = 'green';
  b.sync();
  assert.deepEqual(
    r.logs.filter((l: Rec) => l.kind === 'oxigen-pace').map((l: Rec) => [l.on, l.speed]),
    [
      [true, 128],
      [false, 128]
    ]
  );
  b.off();
});

test('Carrera: the fuel of the Control Unit on the car (car.dev.fuel), its first value logged too', () => {
  const ev = new Set<(e: Rec) => void>();
  const link: Rec = {
    connected: true,
    versionInfo: P.versionInfo('5339'),
    status: { start: 0, mode: 5, fuel: [15, 15, 15, 15, 15, 15, 0, 0], pitMask: 0 },
    on(f: (e: Rec) => void) {
      ev.add(f);
      return () => ev.delete(f);
    },
    onStatus: () => () => {},
    send: () => Promise.resolve(true)
  };
  const cars: Rec[] = [car(0), car(1)];
  const logs: Rec[] = [];
  const ctx = {
    eng: () => ({ cars, fuel: { on: false } }),
    phase: () => 'running',
    flag: () => 'green',
    lights: () => 0,
    setup: {},
    slotIndex: (slot: number) => cars.findIndex(c => c.lane === slot),
    addressIndex: () => -1,
    crossCar() {},
    pitEdge() {},
    trackcall() {},
    timingFault() {},
    notice() {},
    log: (kind: string, i: number, data: Rec) => logs.push({ kind, i, ...data }),
    actions: {},
    now: () => 0
  };
  const b = CR.bind(link, ctx, { fuelSource: () => 'cu', tower: () => false });
  b.sync();
  assert.deepEqual(cars[0].dev, { kind: 'carrera', fuel: null }, 'no fuel seen yet');
  ev.forEach(f => f({ type: 'fuel', fuel: [11, 9, 15, 15, 15, 15, 0, 0] }));
  assert.deepEqual(
    [cars[0].dev, cars[1].dev].map((d: Rec) => ({ kind: d.kind, fuel: d.fuel, box: d.box })),
    [
      { kind: 'carrera', fuel: 11, box: '' },
      { kind: 'carrera', fuel: 9, box: '' }
    ],
    '(C2: no box call before two laps)'
  );
  ev.forEach(f => f({ type: 'fuel', fuel: [10, 9, 15, 15, 15, 15, 0, 0] }));
  assert.deepEqual(
    logs.filter((l: Rec) => l.kind === 'cu-fuel').map((l: Rec) => [l.i, l.fuel, l.was ?? null, !!l.first]),
    [
      [0, 11, null, true],
      [1, 9, null, true],
      [0, 10, 11, false]
    ],
    'the first value (first: no call), then the changes'
  );
  assert.equal(cars[0].dev.fuel, 10);
  b.off();
});

test('R11: the INFO column says what the device says about the car (ChronO2 words), with push and a slow-down; the Device cell shows only what is wrong', () => {
  const off = DF.stateOf(car(0, { dev: { kind: 'oxigen', link: 'on', ago: 0, low: false, track: 'off', off: 3 } }), {
    setup: {},
    kind: 'oxigen'
  });
  assert.match(DF.cellHtml('info', off, 'oxigen', 'cols'), /dv-info off">Off the track 3 s/);
  assert.deepEqual(DF.wrongOf(off), ['info']);
  const on = DF.stateOf(
    car(0, { dev: { kind: 'oxigen', link: 'on', track: 'on', push: 4 }, ruleSlow: { src: 'penalty', pct: 80, left: 2 } }),
    {
      setup: {},
      kind: 'oxigen'
    }
  );
  const html = DF.cellHtml('info', on, 'oxigen', 'cols');
  assert.match(html, /On track/);
  assert.match(html, /PUSH 4 s/);
  assert.match(html, /SLOW 80 % · 2/);
  assert.equal(DF.cellHtml('info', DF.stateOf(car(0), { setup: {}, kind: 'oxigen' }), 'oxigen', 'cols'), '<span class="dv-dash">–</span>');
});

// (C15, C1, C16) the Control Unit's fuel on its 0-14 scale, an empty tank, a held car, the starting fuel on the grid
test('Carrera: EMPTY · no laps at fuel 0, a car held by host throttle, the starting fuel', () => {
  const cu = (dev: Rec) => DF.stateOf(car(0, { dev: { kind: 'carrera', fuel: 7, ...dev } }), { kind: 'carrera' });
  assert.match(DF.cellHtml('fuel', cu({ fuel: 0 }), 'carrera', 'cols'), /EMPTY · no laps/);
  assert.deepEqual(DF.wrongOf(cu({ fuel: 0 })), ['empty']);
  assert.match(DF.cellHtml('fuel', cu({ fuel: 14, start: 10 }), 'carrera', 'cols'), /width:100%.*starts on 10\/14/);
  assert.match(DF.cellHtml('lim', cu({ held: 'Service Stop' }), 'carrera', 'cols'), /dv-lim stop.*Service Stop/);
  assert.match(DF.cellHtml('dev', cu({ fuel: 0 }), 'carrera', 'phone'), /EMPTY/);
});
