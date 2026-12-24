'use strict';
// SlotForge Grid: what every controller really gets on the virtual oXigen dongle. The track power (App Settings' maximum speed, Race Control's live
// power) is folded into each car's own top speed while the race is green, so a car limit works whether the dongle takes the lower of the two or a
// share of one (hardware test O5); at the start and on a change nobody drives faster than the track power for a moment; the soft restart climbs
// without a jump; a yellow is never faster than green. And a session that takes no car that joins stops the controllers outside it.
const test = require('node:test');
const assert = require('node:assert/strict');
const CC = require('../renderer/carcontrol.js');
const OL = require('../renderer/oxigenlink.js');
const { createSim } = require('../renderer/oxigensim.js');

type Rec = Record<string, any>; // any: the stand-ins of the race, read by name
const wait = (ms: number) => new Promise(res => setTimeout(res, ms));
async function until(f: () => boolean, ms = 4000) {
  const end = Date.now() + ms;
  while (!f() && Date.now() < end) await wait(3);
  return f();
}
/** a race of n cars on controllers 1..n (cars: its engine cars), and `more` controllers beside it */
async function rig(o: { n: number; more?: number; setup?: Rec; options?: Rec; joins?: boolean; gap?: number }) {
  const sim = createSim({ cars: o.n + (o.more || 0) }),
    link = OL.createLink({ keepAliveMs: 0, minGapMs: o.gap ?? 1 });
  const cars: Rec[] = Array.from({ length: o.n }, (_, lane) => ({ lane, laps: [], started: false, last: 0 }));
  const r = {
    phase: 'ready',
    flag: '',
    logs: [] as [string, number, Rec][],
    notices: [] as string[],
    options: { ...(o.options || {}) } as Rec
  };
  const eng: Rec = { cars, events: [], wxState: 'dry', lapLimit: 0 };
  const ctx = {
    eng: () => eng,
    phase: () => r.phase,
    flag: () => r.flag,
    lights: () => 0,
    setup: { carControl: 'on', ...(o.setup || {}) } as Rec,
    slotIndex: (slot: number) => cars.findIndex(c => c.lane === slot),
    addressIndex: () => -1,
    crossCar() {},
    joinCar: () => -1,
    ...(o.joins === undefined ? {} : { joins: () => o.joins }),
    pitEdge() {},
    trackcall() {},
    timingFault() {},
    notice: (t: string) => r.notices.push(t),
    log: (kind: string, i: number, data: Rec) => r.logs.push([kind, i, data]),
    actions: {},
    now: () => performance.now()
  };
  assert.equal(await link.open(sim.asPort(5)), true, link.error);
  const b = OL.bindRace(link, ctx, () => r.options, { resendMs: 0, rulesMs: 0 });
  const go = async (phase: string, flag = '') => {
    r.phase = phase;
    r.flag = flag;
    b.sync();
    await wait(1);
  };
  /** what controller id gets, under both readings of the protocol: [the lower of the two, its share of byte 1] */
  const gets = (id: number) => {
    const own = sim.commands[`${id}:2`] ?? 255;
    return [Math.min(sim.maxSpeed, own), Math.round((sim.maxSpeed * own) / 255)];
  };
  /** run until f, with every car's speed looked at after each frame */
  const watch = async (f: () => boolean, see: () => void) => {
    const off = sim.onData(() => {}),
      end = Date.now() + 5000;
    while (!f() && Date.now() < end) {
      b.tick();
      see();
      await wait(1);
    }
    off();
    return f();
  };
  return { sim, link, cars, eng, r, ctx, b, go, gets, watch, end: async () => (b.off(), await link.close()) };
}

test('20 cars at 80 % track power: each gets its own limit × 80 %, whether the car takes the lower value or a share; at the start nobody is faster', async () => {
  const x = await rig({ n: 20, options: { maxSpeed: 204 } });
  try {
    x.cars[0].ccManual = { max: 90 };
    x.cars[1].ccManual = { max: 50 };
    await x.go('countdown');
    await x.go('running');
    const want = (i: number) => CC.speedValue([90, 50][i] ?? 100, 204);
    const most = (): number => Math.max(...x.cars.map((_, i) => Math.max(...x.gets(i + 1))));
    let top = 0;
    assert.equal(
      await x.watch(
        () => x.cars.every((_, i) => x.gets(i + 1).every((v: number) => v === want(i))),
        () => (top = Math.max(top, x.sim.state === 'run' ? most() : 0))
      ),
      true,
      JSON.stringify([x.sim.maxSpeed, x.sim.commands])
    );
    assert.equal(top, 204, 'never faster than the track power, also while the cars get their values one by one');
    assert.equal(x.sim.maxSpeed, 255, 'byte 1 is full');
    assert.deepEqual(
      [x.cars[0].ccLimit.pct, x.cars[1].ccLimit.pct, x.cars[2].ccLimit.pct],
      [72, 40, 80],
      'the Limit column: what the car gets'
    );
    assert.equal(CC.chipText(x.cars[2].ccLimit.why[0]), 'Track power 80 %');
    assert.deepEqual(
      x.r.logs.filter(l => l[0] === 'carcontrol-limit').map(l => [l[1], l[2].pct]),
      [
        [0, 90],
        [1, 50]
      ],
      'the log keeps the cars’ own limits'
    );
    // Race Control: the live power down to 60 %, at once for everybody, then in each car's own value
    x.b.act('power', 60);
    await wait(10);
    const now = CC.speedValue(60, 204);
    assert.ok(most() <= now, `at once: ${most()} of ${now}`);
    const low = (i: number) => CC.speedValue([90, 50][i] ?? 100, now);
    assert.equal(
      await x.watch(
        () => x.cars.every((_, i) => x.gets(i + 1).every((v: number) => v === low(i))),
        () => {}
      ),
      true
    );
    // one slot a car, as any top speed
    assert.deepEqual(x.link.slotsOf(5), [1, 2], 'beside the pit-lane speed, which every race sends');
  } finally {
    await x.end();
  }
});

test('full track power sends a car without a limit nothing, as before', async () => {
  const x = await rig({ n: 3 });
  try {
    x.cars[0].ccManual = { max: 80 };
    await x.go('countdown');
    await x.go('running');
    assert.equal(await until(() => x.sim.commands['1:2'] === 204), true);
    await wait(30);
    assert.deepEqual(Object.keys(x.sim.commands).sort(), ['1', '1:2'], 'and the pit-lane speed of every car');
    assert.equal(x.sim.maxSpeed, 255);
  } finally {
    await x.end();
  }
});

test('a yellow holds every car at the pace, never over the track power; the soft restart climbs from there without a jump', async () => {
  const x = await rig({ n: 4, options: { maxSpeed: 180, paceSpeed: 220 }, setup: { oxSoftRestart: 0.4, oxYellowPace: 50 } });
  try {
    x.cars[0].ccManual = { max: 90 };
    await x.go('countdown');
    await x.go('running');
    const want = (i: number) => CC.speedValue([90][i] ?? 100, 180);
    const settled = () => x.cars.every((_, i) => x.gets(i + 1).every((v: number) => v === want(i)));
    assert.equal(await x.watch(settled, () => {}), true);
    await x.go('running', 'yellow');
    assert.equal(await until(() => x.sim.maxSpeed === 90 && x.sim.state === 'flag'), true, '50 % of the maximum (180)');
    const at = x.gets(2);
    await x.go('running');
    const seen: number[][] = [at];
    assert.equal(
      await x.watch(settled, () => {
        const g = x.gets(2);
        if (g.join() !== seen[seen.length - 1].join()) seen.push(g);
      }),
      true
    );
    assert.ok(seen.length >= 5, `in steps: ${seen.length}`);
    for (let k = 1; k < seen.length; k++)
      for (const m of [0, 1]) {
        assert.ok(seen[k][m] >= seen[k - 1][m], 'never slower again');
        assert.ok(seen[k][m] - seen[k - 1][m] <= 60, `no jump: ${JSON.stringify(seen)}`);
      }
    // the pace is a share of the track power: at most the track power itself, and it follows a lower live track power
    x.ctx.setup.oxYellowPace = 140;
    await x.go('running', 'yellow');
    assert.equal(await until(() => x.sim.state === 'flag'), true);
    assert.equal(x.sim.maxSpeed, 180);
    x.ctx.setup.oxYellowPace = 50;
    x.b.act('power', 60);
    await x.go('running', 'yellow');
    assert.equal(await until(() => x.sim.maxSpeed === 54), true, '50 % of 60 % of 180');
    assert.equal(x.b.rules().pacePct, 21, 'Race Control: of full speed');
  } finally {
    await x.end();
  }
});

test('a session that takes no car that joins: a controller outside it stands while it runs, and drives again after it', async () => {
  const x = await rig({ n: 2, more: 2, joins: false });
  try {
    await until(() => x.link.cars().length === 4);
    await x.go('countdown');
    await x.go('running');
    assert.equal(
      await x.watch(
        () => x.gets(3)[0] === 0 && x.gets(4)[0] === 0,
        () => {}
      ),
      true,
      'controllers 3 and 4 stand'
    );
    assert.deepEqual([x.gets(1)[0], x.gets(2)[0]], [255, 255], 'the cars of the heat drive');
    assert.deepEqual(
      x.r.logs.filter(l => l[0] === 'oxigen-outside').map(l => l[2].id),
      [3, 4],
      'once in the race log'
    );
    assert.equal(x.r.notices.length, 0, 'and no alarm');
    // the next heat: controllers 3 and 4 drive, 1 and 2 stand
    await x.go('between');
    x.cars.forEach((c, i) => (c.lane = i + 2));
    await x.go('countdown');
    await x.go('running');
    assert.equal(
      await x.watch(
        () => x.gets(1)[0] === 0 && x.gets(2)[0] === 0 && x.gets(3)[0] === 255 && x.gets(4)[0] === 255,
        () => {}
      ),
      true
    );
    await x.go('finished');
    assert.equal(await until(() => x.sim.commands['1:2'] === 255), true, 'its own speed back after the session');
  } finally {
    await x.end();
  }
});

test('a session that takes joining cars leaves the other controllers alone', async () => {
  const x = await rig({ n: 2, more: 1, joins: true });
  try {
    await until(() => x.link.cars().length === 3);
    await x.go('countdown');
    await x.go('running');
    await until(() => x.sim.state === 'run');
    await wait(40);
    assert.equal(x.sim.commands['3:2'], undefined);
  } finally {
    await x.end();
  }
});
