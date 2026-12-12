'use strict';
// SlotForge Digital (docs/previews/ghost-speed-level.html, "15 steps, all A"): the Carrera ghost car's speed as a level 1-15 (renderer/ghostlevel.ts).
// The median and the clean-lap filter, the share a level changes the lap by (assumed 3.5 %, learned per track from laps at two levels), how sure
// the advice is (No advice, Rough, Fair, Good), out of reach, taught by hand, the level not known, what is kept per track, the words of the
// setup box, the widget, Race Control and the how-to window, and the race: the level logged with each ghost-lap and the notice said once.
const test = require('node:test');
const assert = require('node:assert/strict');
const GL = require('../renderer/ghostlevel.js');
const V = require('../renderer/virtualrival.js');
const E = require('../renderer/engine.js');
const GV = require('../renderer/ghostview.js');

type Rec = Record<string, any>; // any: the races, events and advice read back by the tests
const strip = (h: string) =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/** the text as it reads (a tag is no space) */
const words = (h: string) =>
  h
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const lap = (lapMs: number, level: number | null = 6) => ({ type: 'ghost-lap', lapMs, level });
const at = (level: number, laps: number[]) => ({ level, laps, n: laps.length, at: '' });
const many = (ms: number, n: number) => Array.from({ length: n }, () => ms);

test('the median and how much the laps vary', () => {
  assert.equal(GL.median([7900, 7800, 8100]), 7900);
  assert.equal(GL.median([7800, 7900, 8000, 8100]), 7950, 'an even count: the middle two');
  assert.equal(GL.median([]), null);
  assert.equal(GL.spread(many(7900, 5)), 0);
  assert.ok(Math.abs(GL.spread([7900, 7900, 8058, 7742, 7900]) - 0) < 1e-9, 'the median distance: most laps on the median');
  assert.ok(Math.abs(GL.spread([7742, 7900, 8058]) - 158 / 7900) < 1e-9);
  assert.equal(GL.levelOf('8'), 8);
  assert.equal(GL.levelOf(0), null, '0 = stands: no level');
  assert.equal(GL.levelOf(16), null);
  assert.equal(GL.levelOf(''), null);
});

test('the clean laps: green flag, no deslot, not the first lap after the start, within 15 % of the median', () => {
  const ev = [
    { type: 'ghost-out' },
    lap(8400), // (the first lap after the start)
    lap(7900),
    lap(7950),
    { type: 'raceflag', flag: 'yellow' },
    lap(9100), // (under yellow)
    { type: 'raceflag', flag: '' },
    lap(8300), // (the yellow was out when this lap began)
    lap(7850),
    { type: 'ghost-deslot' },
    { type: 'ghost-ontrack' },
    lap(12000), // (it left the slot)
    lap(7920),
    lap(9200), // (more than 15 % off the median: a lap it stood in)
    lap(7880, null) // (at a level that is not known)
  ];
  const c = GL.cleanLaps(ev);
  assert.deepEqual(
    c.map((x: Rec) => x.lapMs),
    [7900, 7950, 7850, 7920, 7880]
  );
  assert.deepEqual(
    c.map((x: Rec) => x.level),
    [6, 6, 6, 6, null]
  );
  // a lane change through a longer lane still counts: within 15 %
  assert.equal(GL.cleanLaps([{ type: 'ghost-out' }, lap(7900), lap(7900), lap(8800), lap(7900)]).length, 3);
  assert.deepEqual(GL.cleanLaps(null), []);
});

test('the share a level changes the lap: assumed 3.5 %, learned on the log lap time once there are laps at two levels', () => {
  assert.equal(GL.SHARE, 0.035);
  assert.equal(GL.fit([{ level: 6, median: 7900, n: 14, spread: 0 }]), null, 'one level: nothing to learn');
  const f = GL.fit([
    { level: 6, median: 7900, n: 14, spread: 0 },
    { level: 9, median: 7120, n: 8, spread: 0 }
  ]);
  assert.ok(Math.abs(f.share - 0.0341) < 0.0005, 'the preview: 3.4 % a level, ' + f.share);
  // three levels on one line: exactly the share of that line, whatever the weights
  const line = (L: number) => 8000 * Math.pow(0.97, L - 5);
  const g = GL.fit([5, 8, 12].map(L => ({ level: L, median: line(L), n: L, spread: 0 })));
  assert.ok(Math.abs(g.share - 0.03) < 1e-9);
  assert.equal(
    GL.fit([
      { level: 6, median: 7900, n: 5, spread: 0 },
      { level: 9, median: 8200, n: 5, spread: 0 }
    ]),
    null,
    'a faster level that laps slower makes no sense: the assumed share'
  );
});

test('the advice and how sure it is: No advice, Rough, Fair, Good', () => {
  // fewer than 3 clean laps
  const none = GL.advise({ levels: [at(6, [7900, 7910])], now: 6, target: 7400 });
  assert.deepEqual([none.kind, none.tier, none.dots, none.words], ['none', 'none', 0, 'No advice']);
  // laps at one level: the assumed share, a range of ±1
  const rough = GL.advise({ levels: [at(6, many(7900, 5))], now: 6, target: 7400 });
  assert.deepEqual([rough.kind, rough.tier, rough.dots, rough.level, rough.range, rough.learned], ['level', 'rough', 1, 8, [7, 9], false]);
  assert.ok(Math.abs(rough.lapAt - 7900 * 0.965 ** 2) < 1e-6, 'lap(8) = lap(6) × (1 − 3.5 %)²');
  assert.ok(Math.abs(rough.off - 504 / 7400) < 0.01);
  // two levels, steady, the advice between them: Good (the preview: 6 at 7.90 s, 9 at 7.12 s, target 7.400 s: level 8 at about 7.37 s)
  const good = GL.advise({ levels: [at(6, many(7900, 14)), at(9, many(7120, 8))], now: 6, target: 7400 });
  assert.deepEqual([good.tier, good.dots, good.level, good.learned, good.range], ['good', 3, 8, true, null]);
  assert.equal((good.lapAt / 1000).toFixed(2), '7.37');
  assert.equal((good.at(7) / 1000).toFixed(2), '7.63');
  assert.equal(good.same, false);
  // the laps vary by more than 2 %: Fair
  const wobbly = [7500, 7900, 8300, 7900, 7600, 8200, 7900];
  const fair = GL.advise({ levels: [at(6, wobbly), at(9, many(7120, 8))], now: 6, target: 7400 });
  assert.equal(fair.tier, 'fair');
  // the advice outside the levels measured: Fair
  const outside = GL.advise({ levels: [at(6, many(7900, 6)), at(7, many(7630, 6))], now: 6, target: 6900 });
  assert.deepEqual([outside.tier, outside.level], ['fair', 10]);
  // on target: keep it
  const keep = GL.advise({ levels: [at(8, many(7390, 6))], now: 8, target: 7400 });
  assert.deepEqual([keep.level, keep.same], [8, true]);
  assert.equal(GL.advise({ levels: [at(6, many(7900, 5))], now: 6, target: 0 }).kind, 'none', 'no target');
});

test('out of reach: faster than level 15 or slower than level 1 is predicted to lap', () => {
  const fast = GL.advise({ levels: [at(6, many(7900, 5))], now: 6, target: 5000 });
  assert.deepEqual([fast.level, fast.out], [15, 'fast']);
  assert.ok(fast.edgeLap > 5000);
  const slow = GL.advise({ levels: [at(6, many(7900, 5))], now: 6, target: 12000 });
  assert.deepEqual([slow.level, slow.out], [1, 'slow']);
  const edge = GL.advise({ levels: [at(6, many(7900, 5))], now: 6, target: Math.round(7900 * 0.965 ** 9) });
  assert.deepEqual([edge.level, edge.out], [15, null], 'level 15 reaches it');
  assert.match(strip(GL.setupHtml(fast, { track: 'Club' })), /Level 15 gives about \d\.\d\d s: the 5\.000 s target is out of reach\./);
});

test('taught by hand: the laps say it runs like another level; the level the user typed stays', () => {
  const line = (L: number) => 8000 * Math.pow(0.965, L - 5);
  const a = GL.advise({
    levels: [at(4, many(line(4), 6)), at(6, many(line(7), 6)), at(9, many(line(9), 6)), at(11, many(line(11), 6))],
    now: 6,
    target: 7000
  });
  assert.ok(a.behaves, 'it behaves like 6-7');
  assert.deepEqual([a.behaves.lo, a.behaves.hi], [6, 7]);
  assert.match(words(GL.setupHtml(a, {})), /runs like level 6–7, not 6/);
  const b = GL.advise({ levels: [at(4, many(line(4), 6)), at(6, many(line(6), 6)), at(9, many(line(9), 6))], now: 6, target: 7000 });
  assert.equal(b.behaves, null, 'on the line: nothing to say');
});

test('the level now is not known: how many levels to add', () => {
  const a = GL.advise({ levels: [], now: null, target: 7400, unknown: many(7900, 5) });
  assert.deepEqual([a.kind, a.steps, a.tier], ['steps', 2, 'rough']);
  assert.equal(strip(GL.setupHtml(a, {})).includes('About 2 levels faster than now'), true);
  assert.match(words(GL.setupHtml(a, {})), /It laps in 7\.90 s; 7\.400 s is 6\.3 % faster/);
  assert.equal(GL.advise({ levels: [], now: null, target: 7400, unknown: [7900] }).kind, 'none');
});

test('what is kept per track: the clean laps per level (the last 40), the laps at an unknown level, the level it last ran at', () => {
  const laps = [...many(7900, 5).map(x => ({ lapMs: x, level: 6 })), { lapMs: 7120, level: 9 }];
  const s1 = GL.learn({ other: { levels: [] } }, 't1', laps, { level: 6, known: true, at: '2026-12-12' });
  assert.ok(s1.other, 'the other tracks are kept');
  assert.deepEqual(
    s1.t1.levels.map((x: Rec) => [x.level, x.laps.length, x.n]),
    [
      [6, 5, 5],
      [9, 1, 1]
    ]
  );
  assert.deepEqual([s1.t1.level, s1.t1.known], [6, true]);
  const s2 = GL.learn(
    s1,
    't1',
    many(7880, 40).map(x => ({ lapMs: x, level: 6 })),
    { level: 8 }
  );
  assert.deepEqual([s2.t1.levels[0].laps.length, s2.t1.levels[0].n, s2.t1.level], [40, 45, 8], 'the last 40 kept, 45 counted');
  const s3 = GL.learn(
    s2,
    't1',
    many(7700, 4).map(x => ({ lapMs: x, level: null })),
    { known: false }
  );
  assert.deepEqual([s3.t1.unknown.laps.length, s3.t1.known, s3.t1.level], [4, false, 8]);
  const e = GL.entryOf({ ghostLevels: s3 }, 't1');
  assert.equal(e.levels.length, 2);
  assert.equal(GL.entryOf({ ghostLevels: s3 }, 'nope'), null);
  assert.deepEqual(
    GL.cleanEntry({
      levels: [
        { level: 99, laps: [1] },
        { level: 3, laps: ['x', 7000] }
      ]
    }).levels.map((x: Rec) => x.level),
    [3]
  );
  // what the race plans from: the track's laps with this session's added
  const m = GL.merge(
    [at(6, many(7900, 3))],
    [
      { lapMs: 7100, level: 9 },
      { lapMs: 7910, level: 6 },
      { lapMs: 7000, level: null }
    ]
  );
  assert.deepEqual(
    m.map((x: Rec) => [x.level, x.laps.length]),
    [
      [6, 4],
      [9, 1]
    ]
  );
});

test('the words: the setup box, the widget footer, the Race Control pill, notice and card, and the how-to window', () => {
  const empty = strip(GL.setupHtml(GL.advise({ levels: [], now: 6, target: 7400 }), {}));
  assert.match(empty, /No laps of the ghost on this track yet Let it run 3 clean laps at the level it has now/);
  const good = GL.advise({ levels: [at(6, many(7900, 14)), at(9, many(7120, 8))], now: 6, target: 7400 });
  const box = strip(GL.setupHtml(good, { track: 'Club circuit' }));
  assert.match(box, /Advice for a 7\.400 s lap Program level 8 about 7\.37 s Good/);
  assert.match(box, /Learned on Club circuit level 6 7\.90 s · 14 laps level 9 7\.12 s · 8 laps 3\.4 % a level/);
  assert.match(box, /Now: 6 \(7\.90 s\) Program: 8 \(≈ 7\.37 s\) Level 7 would give ≈ 7\.63 s, level 9 ≈ 7\.12 s/);
  assert.match(GL.setupHtml(good, {}), /data-ghosthow="1">How to program it/);
  const rough = strip(GL.setupHtml(GL.advise({ levels: [at(6, many(7900, 5))], now: 6, target: 7400 }), {}));
  assert.match(
    rough,
    /Program level 8 7 to 9 Rough .*Level 6 laps in 7\.90 s \(5 laps\)\. .* After the next run at 8 the advice becomes sure\./
  );
  // the widget: one line in the footer
  const r = { advice: good, session: 14, here: 14, level: 6 };
  assert.equal(strip(GL.footHtml(r)), 'Level 6 → about 6.8 % slow Program 8');
  assert.equal(
    strip(GL.footHtml({ advice: GL.advise({ levels: [], now: 6, target: 7400 }), session: 2, level: 6 })),
    'Level 6 · timing it advice after 3 clean laps'
  );
  const on = GL.advise({ levels: [at(8, many(7388, 11))], now: 8, target: 7400 });
  assert.equal(strip(GL.footHtml({ advice: on, session: 11, level: 8 })), 'Level 8 · laps on target Keep 8');
  // Race Control
  assert.equal(strip(GL.pillHtml(r, 7918)), 'Ghost 7.90 · level 6 → 8');
  assert.equal(
    GL.noticeText(r),
    'Ghost car: level 6 laps in 7.90 s, the target is 7.40 s. Program level 8 before the next session: about 7.37 s.'
  );
  assert.match(GL.noticeHtml(r), /data-ghosthow="1"/);
  assert.match(
    words(GL.cardHtml(r)),
    /^Ghost car · before the next sessionLevel 6 lapped in 7\.90 s \(median of 14 clean laps\); the target is 7\.40 s\. Program level 8: about 7\.37 s\.GoodHow to program itNot now$/
  );
  assert.equal(GL.cardHtml({ advice: GL.advise({ levels: [], now: 6, target: 7400 }), session: 0, level: 6 }), '');
  assert.equal(GL.keyOf(r), 'level:8');
  // the how-to window, by hand
  const how = strip(GL.howToHtml(8));
  assert.match(how, /Program the ghost car · level 8/);
  assert.match(
    how,
    /Press CODE twice.*Press the lane button of the controller you teach with.*Wait for the middle LED: the car's lights blink/
  );
  assert.match(how, /Hold the trigger at level 8 A little more than half way/);
  assert.match(how, /0 8 of 15 15/);
  assert.match(how, /Press the lane button again The speed is stored/);
  assert.match(how, /I've done it: level 8$/);
});

test('the race: the level logged with each ghost-lap, the notice said once when the advice is ready or changes, the widget', () => {
  const g = V.ghostOptions({ sessionType: 'practice', ghost: 'pacer', ghostLap: 7.4, ghostLevel: 6 }, 'carrera');
  assert.deepEqual([g.drive, g.level], ['cu', 6]);
  assert.equal(
    V.ghostOptions({ sessionType: 'practice', ghost: 'pacer', ghostLevel: 6, ghostLevelKnown: 'off' }, 'carrera').level,
    undefined,
    'Not sure'
  );
  assert.equal(
    V.ghostOptions({ sessionType: 'practice', ghost: 'pacer', ghostLevel: 6 }, 'oxigen').level,
    undefined,
    'only the Carrera ghost car'
  );
  const learned = [at(9, many(7120, 8))];
  const r = E.createRace({
    type: 'practice',
    entries: [{ lane: 0, driverId: 'd', driverName: 'Alex', carId: 'c' }],
    virtualRivals: [V.ghostEntry({ ...g, learned })]
  });
  r.start(0);
  const said: string[] = [],
    advice: Rec[] = [];
  const h = V.ghostHook(
    () => r,
    () => 0,
    (t: string) => said.push(t),
    (a: Rec) => advice.push(a)
  );
  h.lap(1000); // (its clock starts)
  for (let k = 1; k <= 6; k++) h.lap(1000 + k * 7900, 7900);
  const logged = r.events.filter((e: Rec) => e.type === 'ghost-lap');
  assert.ok(logged.length === 6 && logged.every((e: Rec) => e.level === 6), 'the level with each lap');
  assert.equal(advice.length, 1, 'said once');
  assert.equal(said.length, 0, 'the screen that draws the notice says it, not the status line too');
  assert.match(
    GL.noticeText(advice[0]),
    /^Ghost car: level 6 laps in 7\.90 s, the target is 7\.40 s\. Program level 8 before the next session/
  );
  assert.equal(advice[0].advice.tier, 'good', 'the track had laps at 9: Good');
  // the widget's footer and its median
  const card = strip(GV.ghostCardHtml(r, 0, {}));
  assert.match(card, /Pacer · ghost car 7 · level 6/);
  assert.match(card, /Last \(median\) 7\.900 \+0\.500/);
  assert.match(card, /Level 6 → about 6\.8 % slow Program 8$/);
  assert.equal(GV.levelAdvice(r).level, 6);
});
