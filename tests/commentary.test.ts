// The calls of every moment of a race: their priority in the queue, the calls of a qualifying, a practice and the sectors, and what happens
// to an audio set that was saved before them. The real engine, announcer and sound queue; only the voice is replaced.
const assert = require('node:assert/strict');
const E = require('../renderer/engine.js'),
  A = require('../renderer/announcer.js'),
  S = require('../renderer/sound.js'),
  Sc = require('../renderer/safetycar.js');
const C = A.catalogue;
let count = 0;
function test(name: string, fn: () => void) {
  S.stop();
  S.resetCool();
  S.state.now = () => 0;
  fn();
  count++;
  console.log('ok ' + name);
}
type Out = SF.ObservedCall & { quiet?: boolean };
const people = ['Alex', 'Sam', 'Kim'].map((n, i) => ({ lane: i, driverId: 'abc'[i], driverName: n }));
const race = (cfg: Record<string, unknown> = {}, n = 2) => {
  const r = E.createRace({ type: 'race', laps: 100, minLap: 500, entries: people.slice(0, n), ...cfg });
  return r;
};
// a new set with some calls switched on or off; the announcer of it, started at the lights
const setOf = (on: string[] = [], off: string[] = []) => {
  const d = S.defaultSet('T');
  on.forEach(id => (d.calls[id].on = true));
  off.forEach(id => (d.calls[id].on = false));
  return d;
};
const watch = (r: SF.Race, set = setOf(), o: Record<string, unknown> = {}) => {
  const a: SF.AnnouncerTestHandle = A.create({ ...set, lapsToGo: [], minutesToGo: [], distances: [], ...o });
  a.observe(r, { phase: 'ready', now: 0 });
  r.start(0);
  a.observe(r, { phase: 'running', now: 0 });
  // what is said (a call that is off in the set, or only plays its background sounds, is left out)
  return (t: number, phase = 'running', extra: Record<string, unknown> = {}) =>
    (a.observe(r, { phase, now: t, ...extra }) as Out[]).filter(e => !e.quiet && S.choose(set, e.call, e.vars, () => 0, e.facts));
};
const ids = (es: Out[]) => es.map(e => e.call).join();
const text = (es: Out[], id: string, set = S.defaultSet()) => {
  const e = es.find(x => x.call === id);
  return e ? S.choose(set, id, e.vars, () => 0, e.facts)?.text : undefined;
};
// a voice that says nothing by itself: next() ends the sentence that is being said
const voice = () => {
  const said: string[] = [];
  let end: (() => void) | null = null;
  S.state.backend = {
    stop() {
      end = null;
    },
    file() {},
    speak(t: string, _o: unknown, done: () => void) {
      said.push(t);
      end = done;
    }
  };
  return {
    said,
    next: () => {
      const e = end;
      end = null;
      if (e) e();
    }
  };
};
const say = (d: SF.AudioSet, id: string, vars: Record<string, unknown> = {}) => S.say(d, id, { ...A.SAMPLE, ...vars }, () => 0);

test('every call has a priority, a title, and sentences that only use words it has; all but the numbers have at least two', () => {
  assert.equal(A.CALLS.length, 214);
  A.CALLS.forEach((c: SF.AnnouncerTestCall) => {
    assert.ok([1, 2, 3, 4].includes(C.rank(c.id)), c.id);
    assert.ok(c.id.startsWith('countdown') || c.lines.length >= 2, c.id + ' has one sentence');
    c.lines.forEach((l: string) => assert.deepEqual(C.inspect(l, c, A.SAMPLE), { unknown: [], missing: [] }, c.id + ': ' + l));
    assert.ok(C.title(c));
  });
  assert.equal(Object.values(S.defaultSet().calls as Record<string, { on?: boolean }>).filter(c => c.on).length, 168);
  Object.entries(C.LIKE as Record<string, [string]>).forEach(([id, [was]]) =>
    assert.ok(A.CALLS.some((c: SF.AnnouncerTestCall) => c.id === id) && A.CALLS.some((c: SF.AnnouncerTestCall) => c.id === was), id)
  );
});

test('a flag cuts off news but waits for a disqualification, and then goes first', () => {
  const d = setOf(),
    v = voice();
  say(d, 'overtake');
  say(d, 'yellowflag');
  assert.match(v.said[1], /^Yellow flag/);
  v.next();
  say(d, 'disqualified');
  say(d, 'fuellow');
  say(d, 'newleader');
  say(d, 'redflag');
  assert.equal(v.said.length, 3, 'the disqualification is not cut off');
  v.next();
  assert.match(v.said[3], /^Red flag/);
  v.next();
  assert.match(v.said[4], /low on fuel/, 'the warning that waited is still said');
  v.next();
  assert.equal(v.said.length, 5, 'the news that waited is dropped');
});

test('a newer flag replaces the older one; a lost connection does not', () => {
  const d = setOf(),
    v = voice();
  say(d, 'yellowflag');
  say(d, 'redflag');
  assert.match(v.said[1], /^Red flag/);
  say(d, 'hardwarelost');
  assert.equal(v.said.length, 2, 'the red flag is finished first');
  say(d, 'greenflag');
  assert.match(v.said[2], /^(We lost the|Connection lost)/, 'it waited longest');
  v.next();
  assert.match(v.said[3], /^Green flag/);
});

test('"too fast, it is yellow" is not said any more when the race is green', () => {
  const d = setOf(),
    v = voice();
  say(d, 'yellowfast');
  say(d, 'yellowfast', { driver: 'Sam' });
  say(d, 'fuellow');
  say(d, 'greenflag');
  v.next();
  v.next();
  assert.match(v.said[1], /^Green flag/);
  assert.match(v.said[2], /low on fuel/);
});

test('the finish and a red flag are no corrections of the Race Director', () => {
  const r = race({ laps: 3 }),
    w = watch(r, setOf(['resultcorrected', 'lapinvalid']));
  r.cross(0, 5000);
  r.cross(1, 5500);
  w(5500);
  r.setFlag('red', 6000);
  w(6000, 'paused');
  r.setFlag('red', 9000);
  w(9000);
  r.cross(0, 14000);
  assert.ok(!w(14000).some(e => e.call === 'lapinvalid'), 'the lap in which it was red');
  r.cross(1, 14500);
  r.cross(0, 19000);
  r.stop(20000);
  assert.ok(!w(20000, 'review').some(e => e.call === 'resultcorrected'));
  r.cars[1].extraMs += 5000;
  assert.ok(w(20000, 'review').some(e => e.call === 'resultcorrected'));
});

test('a red flag cuts off a must-hear call only when that goes on for long', () => {
  const d = setOf(),
    v = voice();
  let clock = 0;
  S.state.now = () => clock;
  say(d, 'disqualified');
  clock = 3000;
  say(d, 'redflag');
  assert.equal(v.said.length, 1);
  clock = 9000;
  say(d, 'redflag');
  assert.match(v.said[1], /^Red flag/);
});

test('a race that ends under the Safety Car: only the finish, no "racing again"', () => {
  const r = race({ safetycar: Sc.clean({}), yellow: { target: 15000, points: 0 } }),
    w = watch(r);
  r.cross(0, 5000);
  w(5000);
  r.setFlag('yellow', 6000);
  w(6000);
  r.stop(9000);
  const es = ids(w(9000, 'review'));
  assert.ok(es.includes('finished') && !es.includes('safetyin'), es);
});

test('a higher penalty after a served stop is a new stop, and a penalty at the finish is still said', () => {
  const r = race({
      laps: 3,
      penalty: E.penaltyConfig({
        ruleMode: 'custom',
        rules: [
          { from: 3, pit: 10 },
          { from: 6, pit: 20 }
        ]
      })
    }),
    w = watch(r);
  r.addPoints(0, 3, 1000);
  assert.equal(text(w(1000), 'penaltyconsequence'), 'Penalty for Alex: a stop of 10 seconds.');
  r.cars[0].pending = [];
  w(2000);
  r.addPoints(0, 3, 3000);
  assert.equal(text(w(3000), 'penaltyconsequence'), 'Penalty for Alex: a stop of 20 seconds.');
  r.stop(4000);
  r.addPoints(1, 1, 4000, 'swap');
  assert.ok(w(4000, 'review').some(e => e.call === 'penalty'));
  r.addPoints(1, 1, 4000);
  assert.ok(!w(4000, 'review').some(e => e.call === 'penalty'), 'points the Race Director gives in the review are not said');
});

test('sets of a profile of before still say penalty points; a round of a shootout has no first place in qualifying', () => {
  const d = S.normalize({ calls: { penalty: { on: false, lines: [] }, penaltyconsequence: { on: true, lines: [] } } });
  assert.equal(d.calls.penalty.on, true);
  const r = race({ type: 'qualifying', duration: 5 }),
    w = watch(r),
    heat = { idx: 0, count: 3 };
  r.cross(0, 5000);
  r.cross(1, 6000);
  w(6000, 'running', { heat });
  r.stop(7000);
  assert.equal(ids(w(7000, 'review', { heat })), 'heatend');
});

test('a connection that is lost during the start lights is said, also when the start is aborted by it', () => {
  const a = A.create(setOf()),
    r = race(),
    seen = (phase: string, connected: boolean) =>
      ids(a.observe(r, { phase, now: 0, hardware: { id: 'mega', name: 'SlotForge Mega', connected } }));
  seen('ready', true);
  seen('countdown', true);
  assert.match(seen('ready', false), /hardwarelost/);
});

test('the start is tied to the lights: it cuts off everything', () => {
  const d = setOf(),
    v = voice();
  say(d, 'disqualified');
  say(d, 'fuellow');
  say(d, 'countdown5');
  assert.equal(v.said[1], '5');
  assert.equal(S.state.queue.length, 0);
});

test('when it is busy the extras go first, then the news; warnings and awarded points stay', () => {
  const d = setOf(['heatpoints']),
    v = voice();
  say(d, 'newleader');
  say(d, 'personalbest');
  say(d, 'overtake');
  say(d, 'heatpoints', { driver: 'Kim' });
  say(d, 'pitin');
  say(d, 'pitout');
  assert.ok(!S.state.queue.some((q: { callId: string }) => q.callId === 'personalbest'));
  say(d, 'fuellow');
  assert.ok(!S.state.queue.some((q: { callId: string }) => q.callId === 'overtake'));
  assert.equal(S.state.queue[0].callId, 'heatpoints', 'the points of a heat are finished first');
  assert.equal(S.state.queue[1].callId, 'fuellow');
  assert.ok(S.state.queue.some((q: { callId: string }) => q.callId === 'heatpoints'));
  assert.equal(say(d, 'personalbest'), null, 'an extra does not push news away');
  assert.equal(v.said.length, 1);
});

test('whenQuiet comes once, after everything that waits', () => {
  const d = setOf(),
    v = voice();
  let n = 0;
  S.whenQuiet(() => n++);
  assert.equal(n, 1);
  say(d, 'newleader');
  say(d, 'overtake');
  S.whenQuiet(() => n++);
  v.next();
  assert.equal(n, 1);
  v.next();
  assert.equal(n, 2);
});

test('what follows a call that is dropped goes on once, when it is quiet', () => {
  const follow = (id: string, urgent: string[], quiet = false) => {
    S.stop();
    S.resetCool();
    const d = setOf(['weatherconditions']),
      v = voice();
    let went = 0;
    const at: number[] = [],
      go = () => {
        went++;
        at.push(v.said.length);
      };
    say(d, id);
    S.say(d, 'weatherconditions', { ...A.SAMPLE }, () => 0, quiet ? undefined : go);
    if (quiet) S.whenQuiet(go);
    urgent.forEach(x => say(d, x));
    assert.equal(went, 0, 'not while something is being said');
    for (let i = 0; i < 12; i++) v.next();
    assert.equal(went, 1, `${id}, ${urgent}`);
    assert.equal(at[0], v.said.length, 'after the last call');
    return v.said;
  };
  assert.match(follow('prerace', ['hardwarelost'])[1], /./);
  follow('prerace', ['hardwarelost', 'hardwareback']); // (dropped, and then the call it was hung on is dropped too)
  follow('prerace', ['hardwarelost'], true);
  follow('prerace', ['redflag']);
  // (too old when its turn comes, with another call still waiting)
  const d = setOf(['weatherconditions']),
    v = voice();
  let t = 0,
    went = 0;
  S.stop();
  S.resetCool();
  S.state.now = () => t;
  say(d, 'prerace');
  S.say(
    d,
    'weatherconditions',
    { ...A.SAMPLE },
    () => 0,
    () => went++
  );
  say(d, 'fuellow');
  S.state.queue.reverse(); // (the old one first)
  t = 13000;
  v.next();
  assert.deepEqual([v.said.length, went], [2, 0]);
  v.next();
  assert.equal(went, 1);
  assert.equal(follow('prerace', ['fuellow', 'tyreworn', 'penalty', 'lastlap']).length, 5, 'made way when it got busy');
});

test('the start waits for a call that came in during the call before it', () => {
  for (const id of ['prerace', 'restart']) {
    S.stop();
    S.resetCool();
    const d = setOf(),
      v = voice();
    let went = 0;
    S.say(
      d,
      id,
      { ...A.SAMPLE },
      () => 0,
      () => S.whenQuiet(() => went++)
    );
    say(d, 'hardwareback');
    v.next();
    assert.deepEqual([v.said.length, went], [2, 0], 'the connection call is being said');
    v.next();
    assert.equal(went, 1);
  }
  // (the weather call is off: the lights hang on the call before it; and a second call comes in while the first is said)
  S.stop();
  S.resetCool();
  const d = setOf(),
    v = voice();
  let went = 0;
  say(d, 'prerace');
  S.whenQuiet(() => went++);
  say(d, 'hardwareback');
  v.next();
  assert.deepEqual([v.said.length, went], [2, 0]);
  say(d, 'penalty');
  v.next();
  assert.deepEqual([v.said.length, went], [3, 0]);
  v.next();
  assert.equal(went, 1);
});

test('what follows a call that is cut off goes on once, after the call that cut it off; at once when all is stopped', () => {
  // (a sound file ends at once when it is cut off, the voice of the computer says so a moment later)
  for (const late of [false, true]) {
    S.stop();
    S.resetCool();
    let end: (() => void) | null = null,
      gone: (() => void) | null = null,
      went = 0;
    S.state.backend = {
      stop() {
        const e = end;
        end = null;
        if (late) gone = e;
        else if (e) e();
      },
      file() {},
      speak(_t: string, _o: unknown, done: () => void) {
        end = done;
      }
    };
    const over = () => {
      const e = end;
      end = null;
      e?.();
    };
    const d = setOf(['weatherconditions']);
    S.say(
      d,
      'weatherconditions',
      { ...A.SAMPLE },
      () => 0,
      () => went++
    );
    say(d, 'hardwarelost');
    (gone as (() => void) | null)?.();
    assert.equal(went, 0, 'the connection call is being said');
    over();
    assert.equal(went, 1);
    over();
    gone = null;
    S.say(
      d,
      'weatherconditions',
      { ...A.SAMPLE },
      () => 0,
      () => went++
    );
    S.stop();
    (gone as (() => void) | null)?.();
    assert.equal(went, 2, 'stopped: nothing to wait for');
  }
});

test('a set of before: ready-made sentences are renewed, own ones and the switches stay', () => {
  const old = {
    name: 'Club',
    calls: {
      newleader: { on: true, lines: [{ text: '{driver} takes the lead', file: '' }] },
      overtake: { on: false, cooldown: 9, lines: C.OLD_LINES.overtake.map((text: string) => ({ text, file: '' })) },
      winner: { on: true, lines: [{ text: '{driver} wins the race!' }] },
      finished: { on: true, lines: [{ text: 'Well raced, everybody' }] },
      prerace: { on: true, lines: [{ text: '', file: 'data:audio/wav;base64,AA' }] },
      pitin: { on: true, lines: [{ text: C.OLD_LINES.pitin[0] }, { text: 'In comes {driver}' }] },
      redflag: { on: false, lines: [] },
      trackmatelost: { on: true, lines: [{ text: 'No Trackmate!' }] }
    }
  };
  const d = S.normalize(old),
    lines = (id: string) => d.calls[id].lines.map((l: { text: string }) => l.text),
    now = (id: string) => A.CALLS.find((c: SF.AnnouncerTestCall) => c.id === id).lines;
  assert.deepEqual(lines('newleader'), now('newleader'));
  assert.deepEqual(lines('overtake'), now('overtake'));
  assert.equal(d.calls.overtake.on, false);
  assert.equal(d.calls.overtake.cooldown, 9);
  assert.deepEqual(lines('winner'), now('winner'));
  assert.deepEqual(d.calls.pitin.lines, old.calls.pitin.lines, 'a call with a sentence of the user keeps all of them');
  assert.deepEqual(lines('qualyend'), ['Well raced, everybody'], 'and it goes along to the call that takes its place');
  assert.equal(d.calls.practicestart.lines[0].file, 'data:audio/wav;base64,AA');
  assert.equal(d.calls.qualyup.on, false);
  assert.equal(d.calls.rivalpassed.on, false);
  assert.equal(d.calls.paused.on, false);
  assert.equal(d.calls.closing.on, false);
  assert.equal(d.calls.safetyout.on, false, 'a call that was off in every new set stays off');
  assert.equal(d.calls.firstleader.on, true);
  assert.equal(d.calls.hardwarelost.on, true);
  assert.deepEqual(lines('hardwarelost'), ['No Trackmate!']);
  assert.ok(!d.calls.trackmatelost);
  assert.equal(old.calls.winner.lines[0].text, '{driver} wins the race!', 'the saved set itself is not changed');
  assert.equal(
    S.normalize({ calls: { winner: { on: true, lines: [] } } }).calls.hardwarelost.on,
    false,
    'a set without the connection calls stays quiet about it'
  );
  assert.equal(
    S.choose(S.normalize({ calls: { prerace: { on: true, lines: [{ text: ' ' }] } } }), 'practicestart', {}),
    null,
    'an emptied sentence stays silent'
  );
  // once: a sentence of before that is typed in again later is the user's own
  d.calls.newleader.lines = [{ text: '{driver} takes the lead', file: '' }];
  assert.deepEqual(S.normalize(d).calls.newleader.lines, d.calls.newleader.lines);
  assert.deepEqual(S.normalize(S.normalize(d)), S.normalize(d));
  assert.equal(S.normalize({ name: 'x' }).calls.safetyout.on, true);
});

test('a qualifying is not told as a race', () => {
  const r = race({ type: 'qualifying', duration: 5 }, 3),
    w = watch(r, setOf(), { minutesToGo: [1] });
  r.cross(0, 6000);
  assert.equal(ids(w(6000)), '', 'the first time is no news');
  r.cross(1, 7000);
  assert.equal(ids(w(7000)), '', 'second in the order already: no place gained');
  r.cross(1, 12000);
  let es = w(12000);
  assert.equal(ids(es), 'qualyfastest');
  assert.equal(text(es, 'qualyfastest'), 'Sam goes fastest: 5.00!');
  r.cross(2, 12500);
  w(12500);
  r.cross(2, 18000);
  es = w(18000);
  assert.equal(ids(es), 'qualyup', 'not a personal best as well');
  assert.equal(text(es, 'qualyup'), 'Kim moves up to second: 5.50.');
  es = w(245000);
  assert.equal(text(es, 'qualytime'), '1 minute left in qualifying. Sam is fastest.');
  r.stop(250000);
  es = w(250000, 'review');
  assert.equal(ids(es), 'qualyend,pole,qualyplaces,qualyplaces');
  assert.equal(text(es, 'pole'), 'Sam is fastest, with 5.00!');
  assert.equal(text(es, 'qualyplaces'), 'Second fastest: Kim, 5.50.');
});

test('a practice has an end, no leader, no winner, and no word about a race', () => {
  const r = race({ type: 'practice' }),
    set = setOf(),
    w = watch(r, set);
  r.cross(0, 6000);
  r.cross(1, 7000);
  assert.equal(ids(w(7000)), '');
  r.cross(1, 11000);
  const es = w(11000);
  assert.equal(ids(es), 'fastestlap');
  assert.doesNotMatch(text(es, 'fastestlap')!, /race/);
  r.stop(20000);
  assert.equal(ids(w(20000, 'review')), 'practiceend');
});

test('the background sounds of a call that is replaced still play', () => {
  const r = race({ type: 'practice' }),
    a = A.create(setOf());
  a.observe(r, { phase: 'ready', now: 0 });
  r.start(0);
  r.cross(0, 5000);
  a.observe(r, { phase: 'running', now: 5000 });
  r.stop(6000);
  const es = a.observe(r, { phase: 'review', now: 6000 });
  assert.equal(es.find((e: Out) => e.call === 'finished').quiet, true);
});

test('the race: first leader, the lead, top three, back on the lead lap, and the gap at the finish', () => {
  const r = race({ laps: 12 }),
    w = watch(r, setOf(['order', 'unlapped', 'lapped', 'carfinish'], ['battle']), { leadEvery: 5 });
  r.cross(0, 5000);
  assert.equal(ids(w(5000)), 'firstleader');
  r.cross(1, 7000);
  w(7000);
  const heard: Out[] = [];
  for (let n = 2; n <= 12; n++) {
    r.cross(0, n * 5000);
    heard.push(...w(n * 5000));
    if (r.status === 'finished') break;
    r.cross(1, 2000 + n * 5000);
    heard.push(...w(2000 + n * 5000));
  }
  const of = (id: string) => heard.filter(e => e.call === id);
  assert.equal(of('leadgap').length, 2, 'laps 5 and 10');
  assert.equal(text(heard, 'leadgap'), 'Alex leads Sam by 2 seconds.');
  assert.equal(text(heard, 'order', setOf(['order'])), 'The order: Alex and Sam.');
  assert.equal(of('firstleader').length, 0);
  if (r.status !== 'finished') {
    r.stop(70000);
    heard.push(...w(70000, 'review'));
  }
  assert.equal(of('margin').length, 1);
  assert.ok(of('carfinish').length >= 1);
  // a lapped car that gets its lap back
  const r2 = race(),
    w2 = watch(r2, setOf(['unlapped', 'lapped']));
  [5000, 10000, 15000].forEach(t => r2.cross(0, t));
  r2.cross(1, 15500);
  let es = w2(15500);
  assert.ok(es.some(e => e.call === 'lapped'));
  r2.cross(1, 17000);
  r2.cross(1, 18500);
  es = w2(18500);
  assert.ok(
    es.some(e => e.call === 'unlapped'),
    ids(es)
  );
});

test('the Safety Car is said instead of the yellow and the green flag; a red flag over it is not "racing again"', () => {
  const mk = (set: SF.AudioSet) => {
    const r = race({ safetycar: Sc.clean({}), yellow: { target: 15000, points: 0 } });
    return { r, w: watch(r, set) };
  };
  let { r, w } = mk(setOf());
  r.setFlag('yellow', 1000);
  assert.equal(ids(w(1000)), 'safetyout,yellowtarget');
  r.setFlag('yellow', 2000);
  assert.equal(ids(w(2000)), 'safetyin');
  r.setFlag('yellow', 3000);
  w(3000);
  r.setFlag('red', 4000);
  assert.equal(ids(w(4000, 'paused')), 'redflag');
  r.setFlag('red', 5000);
  assert.equal(ids(w(5000)), 'greenflag');
  ({ r, w } = mk(setOf([], ['safetyout', 'safetyin'])));
  r.setFlag('yellow', 1000);
  assert.equal(ids(w(1000)), 'yellowflag,yellowtarget');
  r.setFlag('yellow', 2000);
  assert.equal(ids(w(2000)), 'greenflag');
});

test('a penalty says why, and what it costs only when it costs something new', () => {
  const r = race({
      yellow: { target: 15000, points: 1 },
      penalty: E.penaltyConfig({ timeRule: 'every', everyPoints: 2, everySeconds: 5, dqPoints: 0, types: [] })
    }),
    w = watch(r, setOf([], ['battle', 'firstleader', 'fastestlap', 'personalbest']));
  r.setFlag('yellow', 1000);
  r.cross(0, 2000);
  w(2000);
  r.cross(0, 8000);
  let es = w(8000);
  assert.equal(text(es, 'penalty'), 'Penalty for Alex: going too fast under yellow.');
  r.addPoints(0, 1, 9000);
  es = w(9000);
  assert.equal(ids(es), 'penaltyconsequence');
  assert.equal(text(es, 'penaltyconsequence'), 'Penalty for Alex: 5 seconds added.');
  r.addPoints(0, 1, 10000);
  es = w(10000);
  assert.equal(ids(es), 'penalty', 'the third point costs nothing more');
  assert.equal(text(es, 'penalty'), 'Penalty for Alex.', 'the Race Director gave it: no reason is known');
});

test('paused, resumed, an aborted start and time up', () => {
  const r = race(),
    w = watch(r);
  r.pause(1000);
  assert.equal(ids(w(1000, 'paused')), 'paused');
  r.resume(2000);
  assert.equal(ids(w(2000)), 'resumed');
  r.setFlag('red', 3000);
  assert.equal(ids(w(3000, 'paused')), 'redflag');
  r.setFlag('red', 4000);
  assert.equal(ids(w(4000)), 'greenflag');
  const a = A.create(setOf()),
    q = race(),
    seen = (phase: string, extra = {}) => ids(a.observe(q, { phase, now: 0, ...extra }));
  const heat = { idx: 1, count: 3 };
  seen('between', { heat });
  seen('countdown', { heat, lights: 1 });
  assert.equal(seen('between', { heat }), 'startaborted', 'the heat is not announced again');
  const t = race({ type: 'timed', duration: 1, endRule: 'lap' }),
    wt = watch(t);
  t.cross(0, 50000);
  t.cross(1, 51000);
  wt(51000);
  t.tick(60001);
  if (t.status !== 'finished') {
    assert.equal(ids(wt(60001)), 'timeup');
    assert.equal(ids(wt(60100)), '');
  }
});

test('between two heats: the leader over all heats and the end of the break', () => {
  const a = A.create(setOf()),
    r = race(),
    seen = (extra: Record<string, unknown>) =>
      a
        .observe(r, { phase: 'between', now: 0, heat: { idx: 1, count: 3, ...extra } })
        .map((e: Out) => e.call + ':' + (e.vars.left || e.vars.driver || ''));
  a.observe(r, { phase: 'review', now: 0 });
  const first = seen({ leader: { driver: 'Kim', heat: 1 }, breakLeft: 90 });
  assert.ok(first.includes('heatoverall:Kim'));
  assert.deepEqual(seen({ breakLeft: 60 }), ['breaktime:1 minute']);
  assert.deepEqual(seen({ breakLeft: 59 }), []);
  assert.deepEqual(seen({ breakLeft: 30 }), ['breaktime:30 seconds']);
});

test('a retired car is said once, a decision of the Race Director too', () => {
  const r = race({ fuel: { on: true, tank: 10, perLap: 4, rate: 1, empty: 'retire', pitHold: 2000 } }),
    w = watch(r, setOf([], ['fuellow', 'firstleader', 'fuelfinish', 'battle', 'newleader', 'fastestlap', 'personalbest', 'lastlap']));
  for (let n = 1; n <= 3; n++) {
    r.cross(0, n * 5000);
    if (n < 3) w(n * 5000);
  }
  const es = w(15000);
  assert.ok(es.some(e => e.call === 'outoffuel') && !es.some(e => e.call === 'retired'), ids(es));
});

test('the calls of the finish wait for each other in the right order', () => {
  const r = race({ laps: 2 }),
    w = watch(r),
    set = setOf(),
    v = voice();
  r.cross(0, 5000);
  r.cross(1, 6000);
  w(6000);
  r.cross(0, 10000);
  r.cross(1, 12000);
  w(12000).forEach(e => S.say(set, e.call, e.vars, () => 0, undefined, e.facts));
  for (let k = 0; k < 8; k++) v.next();
  const at = (re: RegExp) => v.said.findIndex(t => re.test(t));
  assert.ok(
    at(/^Chequered flag/) >= 0 && at(/^Chequered flag/) < at(/Alex is first/) && at(/Alex is first/) < at(/In second place: Sam/),
    v.said.join(' | ')
  );
  assert.ok(at(/The gap at the finish: 2 seconds/) > at(/In second place/));
});

test('Essential is only the start, the flags and the finish; Broadcast never repeats a warning less', () => {
  const on = (n: string) =>
    Object.entries(S.profile(S.defaultSet(), n).calls as Record<string, { on?: boolean; cooldown?: number }>).filter(([, c]) => c.on);
  assert.ok(on('Essential').length < 50);
  assert.equal(on('Club').length, 168);
  const b = S.profile(S.defaultSet(), 'Broadcast').calls;
  assert.ok(b.sectorpb.on && !b.resultsfinal.on);
  assert.ok(!b.servicecountdown.cooldown && b.overtake.cooldown === 20);
});
// ---- SlotForge Grid ----
const many = Array.from({ length: 20 }, (_, i) => ({ lane: i, driverId: 'd' + i, driverName: 'Driver ' + (i + 1) }));
const quietNews = ['firstleader', 'newleader', 'fastestlap', 'lastlap', 'firstlap', 'leadgap', 'order'];

test('with more than 8 cars, places and personal bests are only news for the first five', () => {
  const run = (n: number) => {
    const r = race({ entries: many.slice(0, n), minLap: 100 }),
      w = watch(r, setOf([], quietNews));
    let t = 0;
    const heard: Out[] = [];
    for (let k = 0; k < 5; k++) {
      // (every lap is faster than the one before; in the last lap the last car but one is passed by the last)
      const order = [...Array(n).keys()];
      if (k === 4) order.splice(n - 2, 2, n - 1, n - 2);
      order.forEach((c, p) => {
        const at = t + 10000 - k * 1000 + p * 100;
        r.cross(c, at);
        heard.push(...w(at));
      });
      t += 10000 - k * 1000;
    }
    return heard;
  };
  const big = run(20),
    small = run(6);
  assert.ok(
    small.some(e => e.call === 'overtake'),
    'with 6 cars the pass for fifth place is said'
  );
  assert.ok(!big.some(e => e.call === 'overtake'), 'with 20 cars the pass for place 19 is not');
  const pb = big.filter(e => e.call === 'personalbest').map(e => String(e.vars.driver));
  assert.ok(pb.length > 0 && pb.every(d => Number(d.split(' ')[1]) <= 5), pb.join());
});

test('winner first: the leader takes the flag, once, while the others finish their lap', () => {
  const r = race({ laps: 2, endRule: 'lap' }, 3),
    w = watch(r);
  [0, 1, 2].forEach(i => r.cross(i, 5000 + i * 1000));
  w(7000);
  r.cross(0, 10000);
  let es = w(10000);
  assert.equal(es.filter(e => e.call === 'leaderfinish').length, 1, ids(es));
  assert.match(String(text(es, 'leaderfinish')), /^Alex takes the flag!/);
  r.cross(1, 12000);
  es = w(12000);
  assert.ok(!es.some(e => e.call === 'leaderfinish'), 'once');
});

test('a penalty of a rule that has its own call is not said twice, and says why when that call is off', () => {
  const pen = { penalty: E.penaltyConfig({ dqPoints: 0, types: [] }) };
  const once = (why: string, event: string, x: Record<string, unknown>, off: string[] = []) => {
    const r = race(pen),
      w = watch(r, setOf([], off));
    r.logEvent(event, 0, 1000, x);
    r.addPoints(0, 1, 1000, why);
    return w(1000);
  };
  assert.equal(ids(once('jump', 'jumpstart', { rule: 'points' })), 'jumpstart');
  assert.equal(text(once('jump', 'jumpstart', { rule: 'points' }, ['jumpstart']), 'penalty'), 'Penalty for Alex: a jump start.');
  assert.equal(text(once('deslots', 'deslotlimit', {}), 'penalty'), 'Penalty for Alex: leaving the slot too often.');
});

test('sector times of the Check Lanes: the fastest sector at the sensor, once everybody has done two laps', () => {
  const r = race(),
    w = watch(r, setOf(['sectorpb'], [...quietNews, 'personalbest', 'battle', 'overtake'])),
    tr = require('../renderer/sectortimes.js').createTracker({ count: 3 });
  const at = [1000, 1100];
  const look = (t: number) => {
    r.cars.forEach((c: SF.Car, i: number) => (c.splits = tr.car(i)));
    return w(t).filter(e => e.call.startsWith('sector'));
  };
  const lap = (i: number, s: number[]) => {
    const heard: Out[] = [];
    s.forEach((ms, k) => {
      at[i] += ms;
      tr.cross(i, k < 2 ? k + 2 : 1, at[i]);
      if (k === 2) r.cross(i, at[i]);
      heard.push(...look(at[i]));
    });
    return heard;
  };
  [0, 1].forEach(i => (tr.cross(i, 1, at[i]), r.cross(i, at[i])));
  look(1100);
  assert.equal(ids([...lap(0, [2000, 2000, 2000]), ...lap(1, [2100, 2100, 2100])]), '', 'the first laps: nothing yet');
  let es = lap(1, [1900, 2200, 2050]);
  assert.equal(ids(es), 'sectorbest,sectorpb');
  assert.equal(text(es, 'sectorbest'), 'Sam is fastest in sector 1: 1.90!');
  es = lap(0, [1800, 1800, 1800]);
  assert.equal(ids(es), 'sectorbest,sectorbest,sectorall');
});

test('a track call and a power cut do not take the place of the flag that comes with them', () => {
  const d = setOf(),
    v = voice();
  say(d, 'yellowflag');
  say(d, 'trackcall', { driver: 'Sam' });
  say(d, 'trackcall', { driver: 'Kim' });
  say(d, 'trackfault');
  for (let k = 0; k < 4; k++) v.next();
  assert.equal(v.said.length, 4, v.said.join(' | '));
});

test('the pace car does not take the place of the flag', () => {
  const d = setOf(),
    v = voice();
  say(d, 'yellowflag');
  say(d, 'paceout');
  v.next();
  assert.equal(v.said.length, 2, v.said.join(' | '));
});

test('a sentence of your own stays, a ready-made one from before is renewed, and what was off stays off', () => {
  const old = C.OLD_LINES.yellowflag[0],
    d = S.normalize({
      calls: {
        yellowflag: { on: true, lines: [{ text: old }] },
        redflag: { on: true, lines: [{ text: 'Stop right now, everybody' }] },
        trackcall: { on: false, lines: [{ text: 'Help {driver}' }] }
      }
    });
  assert.notEqual(d.calls.yellowflag.lines[0].text, old);
  assert.equal(d.calls.redflag.lines[0].text, 'Stop right now, everybody');
  assert.equal(d.calls.trackcall.lines[0].text, 'Help {driver}');
});
S.stop();
console.log(`${count} commentary groups passed`);
