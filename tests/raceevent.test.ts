// One event of practice, qualifying and the race in one race setup (renderer/raceevent.ts).
const test = require('node:test'),
  assert = require('node:assert/strict');
const V = require('../renderer/raceevent.js'),
  RE = require('../renderer/engine.js'),
  En = require('../renderer/endurance.js'),
  Q = require('../renderer/qualgrid.js'),
  W = require('../renderer/setupwords.js'),
  Report = require('../renderer/report.js');
const setup = (o = {}) => ({
  id: 's1',
  name: 'Club',
  sessionType: 'race',
  raceBy: 'laps',
  laps: 10,
  evPractice: 45,
  evQualifying: 20,
  ...o
});
const id = () => 'e1';

test('the parts of a setup', () => {
  const of = (o: object) => V.partsOf(setup(o)).map((p: SF.EventPart) => p.part);
  assert.deepEqual(of({}), ['practice', 'qualifying', 'race']);
  assert.deepEqual(of({ evPractice: 0 }), ['qualifying', 'race']);
  assert.deepEqual(of({ evQualifying: '' }), ['practice', 'race']);
  assert.deepEqual(of({ evPractice: 0, evQualifying: 0 }), []);
  assert.deepEqual(of({ sessionType: 'heats' }), []);
  assert.deepEqual(of({ sessionType: 'practice' }), []);
  assert.deepEqual(of({ sessionType: 'endurance', enduranceBy: 'heats' }), []);
  assert.equal(of({ sessionType: 'endurance', enduranceBy: 'time' }).length, 3);
});

test('the event goes from part to part, keeps the results and is over after the race', () => {
  const s = setup();
  let tag: SF.EventTag | null = null;
  const seen: string[] = [];
  for (let k = 0; k < 3; k++) {
    const st: SF.EventState = V.stateOf(tag, s);
    seen.push(st.now.part);
    const run = { ...V.choose(st, 's1', st.now.part, id), parts: st.parts };
    tag = V.after(run, V.kept(st.now.part, 'x' + k, [{ driverId: 'a', driverName: 'Anna', laps: 3, best: 5000 }]));
    if (k === 1)
      assert.deepEqual(
        tag!.before.map(b => [b.part, b.sessionId]),
        [
          ['practice', 'x0'],
          ['qualifying', 'x1']
        ]
      );
  }
  assert.deepEqual(seen, ['practice', 'qualifying', 'race']);
  assert.equal(tag, null);
});

test('a part that is run again replaces the first run; a skipped part has no result; another setup starts fresh', () => {
  const s = setup(),
    done = V.kept('practice', 'x0', []),
    st = V.stateOf({ id: 'e1', setupId: 's1', part: 'qualifying', before: [done] }, s),
    again = V.choose(st, 's1', 'practice', id);
  assert.equal(again.id, 'e1');
  const next = V.after({ ...again, parts: st.parts }, V.kept('practice', 'x9', []));
  assert.deepEqual(
    next.before.map((b: SF.EventDone) => b.sessionId),
    ['x9']
  );
  const skipped = V.stateOf(V.choose(V.stateOf(null, s), 's1', 'race', id), s);
  assert.equal(V.gridOf(skipped), null);
  assert.match(V.stripHtml(skipped, '10 laps'), /Skipped/);
  assert.equal(V.stateOf(next, setup({ id: 's2' })).now.part, 'practice');
  assert.equal(
    V.stateOf({ id: 'e1', setupId: 's1', part: 'practice', before: [] }, setup({ evPractice: 0 })).now.part,
    'qualifying',
    'a part that was taken out of the setup'
  );
});

test('the qualifying sets the grid, by team when teams race', () => {
  const rows = [
    { asTeam: true, teamId: 't2', teamName: 'Two', driverId: 'c', driverName: 'Cleo', laps: 5, best: 4000 },
    { asTeam: true, teamId: 't1', teamName: 'One', driverId: 'b', driverName: 'Ben', laps: 6, best: 4100 }
  ];
  const g = Q.order(
    [
      { slot: 0, driverId: 't1', name: 'One' },
      { slot: 1, driverId: 't2', name: 'Two' }
    ],
    V.gridOf({ before: [V.kept('qualifying', 'x', rows)] }),
    'qual'
  );
  assert.deepEqual(
    g.map((x: { name: string; best: number }) => [x.name, x.best]),
    [
      ['Two', 4000],
      ['One', 4100]
    ]
  );
});

test('practice and qualifying of an endurance race: the teams swap freely, without penalties', () => {
  const s = setup({
    sessionType: 'endurance',
    enduranceBy: 'laps',
    swapMode: 'every',
    swapEvery: 5,
    swapUnit: 'laps',
    swapPenalty: 3,
    totalMin: 10,
    minPenalty: 5
  });
  for (const part of V.partsOf(s).slice(0, 2)) {
    const x = En.effective(V.setupFor(s, part));
    assert.equal(x.sessionType, part.part);
    assert.equal(x.duration, part.minutes);
    const R = RE.createRace({
      type: x.sessionType,
      practiceBy: x.practiceBy === 'time' ? 'time' : 'none',
      duration: x.duration,
      endurance: x.endurance,
      minLap: 0.1,
      entries: [
        {
          lane: 0,
          driverId: 'a',
          driverName: 'Anna',
          roster: [
            { id: 'a', name: 'Anna' },
            { id: 'b', name: 'Ben' }
          ]
        }
      ]
    });
    R.start(0);
    for (let k = 1; k <= 4; k++) R.cross(0, k * 5000);
    assert.ok(R.swap(0, 21000), part.part + ': a swap');
    assert.equal(R.cars[0].driverId, 'b');
    R.cross(0, 26000);
    R.tick(27000);
    assert.equal(
      R.events.some((e: { type: string }) => ['swapdue', 'swaplate', 'swapshort'].includes(e.type)),
      false
    );
  }
  assert.equal(V.setupFor(s, V.partsOf(s)[2]), s, 'the race is the setup itself');
});

test('the words of the setup, the results page and the PDF', () => {
  assert.match(
    W.plain(W.describe(setup({ track: 't' }), { trackName: 'Club' }).say),
    /Before the race: a practice of 45 minutes, then a qualifying of 20 minutes\./
  );
  assert.doesNotMatch(W.plain(W.describe(setup({ evPractice: 0, evQualifying: 0 }), {}).say), /Before the race/);
  const ev = {
    id: 'e',
    part: 'race',
    before: [V.kept('qualifying', 'x"1', [{ driverId: 'a', driverName: 'An<na', laps: 3, best: 5123 }])]
  };
  const html = V.resultsHtml(ev, true);
  assert.match(html, /An&lt;na<\/td><td>5\.123/);
  assert.match(html, /data-evopen="x&quot;1"/);
  assert.equal(V.resultsHtml({ id: 'e', part: 'practice', before: [] }), '');
  assert.equal(V.resultsHtml(undefined), '');
  const pdf = Report.sessionHtml({
    session: { setupName: 'Club', sessionType: 'race', date: '2026-12-26T12:00:00Z', standings: [], raceEvent: ev },
    laps: [],
    tracks: [],
    cars: []
  });
  assert.match(pdf, /Before the race/);
  assert.doesNotMatch(pdf, /data-evopen/);
});

test('two events at once keep their own place; the finished parts follow their saved sessions', async () => {
  const a = { id: 'e1', setupId: 's1', part: 'race' },
    b = { id: 'e2', setupId: 's2', part: 'qualifying' };
  const both = V.withTag(V.withTag(undefined, 's1', a), 's2', b);
  assert.deepEqual(both, { s1: a, s2: b });
  assert.deepEqual(V.withTag(both, 's1', null), { s2: b });
  const row = (driverId: string) => ({ driverId, driverName: driverId, laps: 3, best: 5000 });
  const st = V.stateOf({ ...a, before: ['practice', 'qualifying'].map((p, i) => V.kept(p, 'x' + i, [row('a'), row('b')])) }, setup());
  const order = (x: SF.EventState) => (V.gridOf(x) || []).map((r: { driverId: string }) => r.driverId);
  assert.deepEqual(order(await V.refresh(st, async () => ({ standings: [row('b'), row('a')] }))), ['b', 'a'], 'corrected');
  assert.deepEqual(
    (await V.refresh(st, async (id: string) => (id === 'x1' ? null : { standings: [row('a')] }))).before.map((x: SF.EventDone) => x.part),
    ['practice'],
    'deleted'
  );
  assert.deepEqual(
    order(
      await V.refresh(st, async () => {
        throw Error('busy');
      })
    ),
    ['a', 'b'],
    'not readable: as kept'
  );
  assert.equal(V.setupFor(setup({ resourceSystem: 'r' }), V.partsOf(setup())[0]).resourceSystem, '');
});
