'use strict';
// The recorded voices (renderer/recorded.ts), which call a driver by the number of the car (Car 1 to Car 39): which recordings a sentence needs, what is said when there is none, and the packs that come with the app.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const R = require('../renderer/recorded.js'),
  S = require('../renderer/sound.js'),
  A = require('../renderer/announcer.js'),
  { allKeys, LINES, BASE } = require('../tools/voices/keys.cts');
const VARS = { driver: 'Alex', name: 'Alex', carno: 12, other: 'Sam', othercarno: 7, position: 'second', time: '4.82', gap: '0.8 seconds' };
const setOf = (voice: string) => {
  const d = S.defaultSet('t');
  for (const c of Object.values<{ on: boolean }>(d.calls)) c.on = true;
  return { ...d, voice };
};
const first = () => 0;

test('a driver is called by the number of the car, and a lap time is two recordings', () => {
  assert.deepEqual(R.plan('{driver} takes the lead!', VARS), ['Car 12,', 'takes the lead!']);
  assert.deepEqual(R.plan('Fastest lap of the race! {driver}, {time}.', VARS), ['Fastest lap of the race!', 'Car 12,', '4 point', '8 2.']);
  assert.deepEqual(R.valueKeys('4.824', true), ['4 point', '8 2.']); // (two decimals)
  assert.deepEqual(R.valueKeys('1 minute 5.12', true), ['1 minute,', '5 point', '1 2.']);
  assert.deepEqual(R.valueKeys('0.12 seconds', true), ['0 point', '1 2 seconds.']);
});

test('Car 1 to Car 39 can be said, as a number and as text; other numbers cannot', () => {
  const lead = (carno: unknown) => R.plan('{driver} takes the lead!', { driver: 'Alex', carno });
  for (let n = 1; n <= 39; n++) for (const v of [n, String(n)]) assert.deepEqual(lead(v), [`Car ${n},`, 'takes the lead!']);
  for (const v of [0, 40, '40', -1, 1.5, '', null, undefined, 'x']) assert.equal(lead(v), null, String(v));
  const passes = (othercarno: unknown) => R.plan('{driver} passes {other}.', { ...VARS, othercarno });
  assert.deepEqual(passes(39), ['Car 12,', 'passes', 'Car 39.']);
  assert.equal(passes(40), null);
  assert.equal(passes(undefined), null);
});

test('two persons in one sentence, each with their own car', () => {
  assert.deepEqual(R.plan('{driver} passes {other} for {position} place.', VARS), ['Car 12,', 'passes', 'Car 7,', 'for second place.']);
  assert.deepEqual(R.plan('{other} laps {driver}.', VARS), ['Car 7,', 'laps', 'Car 12.']);
  assert.deepEqual(R.plan('{driver} and {other} are fighting!', VARS), ['Car 12,', 'and', 'Car 7,', 'are fighting!']);
});

test('a car at the end of a sentence is the recording that ends there', () => {
  assert.deepEqual(R.plan('Penalty for {driver}.', VARS), ['Penalty for', 'Car 12.']);
  assert.deepEqual(R.plan('What a fight between {driver} and {other}!', VARS), ['What a fight between', 'Car 12,', 'and', 'Car 7.']);
  assert.deepEqual(R.plan('Penalty for {driver}', VARS), ['Penalty for', 'Car 12.']); // (no full stop in the sentence: it ends there too)
  assert.deepEqual(R.plan('Penalty for {driver}: {gap}.', VARS), ['Penalty for', 'Car 12,', '0 point', '8 seconds.']);
});

test('"car {carno}" in a sentence is one recording, not "car" and a number', () => {
  const keys = ['Is', 'Car 12,', 'stuck? Check', 'Car 12.'];
  assert.deepEqual(R.plan('Is {driver} stuck? Check car {carno}.', VARS), keys);
  assert.equal(R.words(keys), 'Is Car 12 stuck? Check Car 12.');
  assert.deepEqual(R.plan('Car {carno} is free.', { carno: 39 }), ['Car 39,', 'is free.']);
});

test('two sentences in a row in one call', () => {
  assert.deepEqual(R.plan('{other}, watch out. {driver} is coming.', VARS), ['Car 7,', 'watch out.', 'Car 12,', 'is coming.']);
  assert.deepEqual(R.plan('{time} for {driver}. That is first place!', VARS), [
    '4 point',
    '8 2,',
    'for',
    'Car 12.',
    'That is first place!'
  ]);
  assert.deepEqual(R.plan('Who is next? Car {carno} is free.', VARS), ['Who is next?', 'Car 12,', 'is free.']);
});

test('the order of the first cars', () => {
  const order = (ordercars: unknown) => R.plan('The order: {order}.', { ...VARS, order: 'Alex, Sam and Kim', ordercars });
  assert.deepEqual(order([12, 7, 3]), ['The order:', 'Car 12,', 'Car 7,', 'and Car 3.']);
  assert.deepEqual(order(['39', '1']), ['The order:', 'Car 39,', 'and Car 1.']);
  assert.deepEqual(order([5]), ['The order:', 'Car 5.']);
  assert.equal(R.words(order([12, 7, 3])), 'The order: Car 12, Car 7 and Car 3.');
  for (const v of [[], [12, 40, 3], [12, '', 3], undefined]) assert.equal(order(v), null); // (never an order with a car left out)
});

test('the pieces are joined with a short pause, and no pause at the end', () => {
  const rate = 1000,
    size = 10;
  // how many samples it is quiet after the first of two pieces
  const pause = (a: string, b: string) => {
    const piece = () => new Float32Array(size).fill(0.5),
      w = new DataView(R.wave([piece(), piece()], [a, b], rate)),
      at = (i: number) => w.getInt16(44 + i * 2, true),
      n = (w.byteLength - 44) / 2,
      gap = n - 2 * size;
    assert.equal(w.getUint32(40, true), n * 2, 'the length in the file is right');
    for (let i = 0; i < n; i++) assert.equal(at(i) !== 0, i < size || i >= size + gap, `sample ${i} of ${a} ${b}`);
    return gap;
  };
  const sentence = pause('watch out.', 'Car 12,'),
    colon = pause('The order:', 'Car 12,'),
    afterCar = pause('Car 12,', 'takes the lead!'),
    beforeCar = pause('passes', 'Car 7,');
  assert.ok(sentence > colon && colon > afterCar && afterCar > 0, 'a new sentence waits longest, then a colon, then a car');
  assert.ok(beforeCar > 0 && beforeCar <= afterCar, 'a short pause before a car');
  assert.ok(sentence < rate / 2, 'never long');
  assert.equal(pause('4 point', '8 2.'), 0, 'a lap time is said in one go');
  const one = R.wave([new Float32Array(size)], ['Car 12.'], rate);
  assert.equal(one.byteLength, 44 + size * 2, 'nothing after the last piece');
});

test('without a car, or with a word that is not recorded, there is no recording', () => {
  assert.equal(R.plan('{driver} takes the lead!', { driver: 'Alex' }), null);
  assert.equal(R.plan('Welcome to {track}!', { ...VARS, track: 'Club Oval' }), null);
  assert.equal(R.plan('{driver} goes to {tyre} tyres.', { ...VARS, tyre: 'My own mix' }), null);
});

test('every ready-made call can be said by a recorded voice, except those that need a name', () => {
  for (const c of A.CALLS) {
    const some = [...c.lines, ...(R.ALSO[c.id] || [])].some((l: string) => R.plan(l, BASE));
    assert.ok(some || R.NAME_ONLY.includes(c.id), c.id);
  }
});

test('the list of recordings has everything the calls ask for, for every car and every amount', () => {
  const keys = new Set(allKeys());
  const need = (list: string[] | null, what: string) => (list || []).forEach(k => assert.ok(keys.has(k), `${what}: ${k}`));
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const oneOf = (list: string[]) => list[rnd(list.length)];
  const amounts = [
    '5.12',
    '12.034',
    '59.99',
    '0.8 seconds',
    '0.04 seconds',
    '1 minute 5.1',
    '37 seconds',
    '2 minutes',
    '1 lap',
    '27 laps',
    '60 laps',
    '250',
    '1204',
    '8.5'
  ];
  for (let i = 0; i < 60; i++)
    for (const [id, l] of LINES) {
      const v: Record<string, unknown> = {
        ...BASE,
        carno: oneOf(R.CARS),
        othercarno: oneOf(R.CARS),
        ordercars: [oneOf(R.CARS), oneOf(R.CARS), oneOf(R.CARS)]
      };
      for (const [k, words] of Object.entries<string[]>(R.WORDS)) v[k] = oneOf(words);
      for (const k of [
        'time',
        'gap',
        'left',
        'fuel',
        'laps',
        'seconds',
        'points',
        'record',
        'off',
        'target',
        'added',
        'consequence',
        'lap'
      ])
        if (k in v) v[k] = oneOf(amounts);
      need(R.plan(l, v), id);
    }
  // every car in every sentence, at every place
  for (const [id, l] of LINES)
    if (R.plan(l, BASE))
      for (const c of R.CARS) {
        const keys = R.plan(l, { ...BASE, carno: c, othercarno: c, ordercars: [c, c, c] });
        assert.ok(keys, `${id}: ${l} (Car ${c})`);
        need(keys, id);
      }
  for (const [id, l] of LINES)
    for (const [heat, heats] of [
      ['3', '12'],
      ['9', '12'],
      ['23', '24']
    ])
      need(R.plan(l, { ...BASE, heat, heats }), id);
  for (const u of ['seconds', 'litres', 'laps', 'percent', 'points'])
    for (let n = 0; n < 2000; n += 13)
      for (const end of [true, false]) {
        const k = R.valueKeys(`${n / 10} ${u}`, end);
        assert.ok(k, `${n / 10} ${u}`);
        need(k, u);
      }
  for (let n = 0; n < 6000; n += 7) for (const end of [true, false]) need(R.valueKeys((n / 100).toFixed(2), end), String(n));
  for (let n = 0; n < 1300; n++)
    for (const u of ['', ' laps', ' seconds', ' percent', ' points', ' degrees', ' litres']) need(R.valueKeys(n + u, true), n + u);
});

test('from ninth place on the place is said as a number', () => {
  const keys = new Set(allKeys()),
    heart = setOf('recorded:heart');
  const say = (position: string, place: number) =>
    S.choose({ ...heart, unrecorded: 'silent' }, 'racesummary', { ...VARS, position, place, lapscompleted: 5 }, first);
  assert.match(say('eighth', 8).text, /eighth/);
  for (let n = 9; n <= 39; n++) {
    const said = say(A.ordinal(n), n);
    assert.ok(said?.keys, 'place ' + n);
    assert.deepEqual(
      said.keys.filter((k: string) => !keys.has(k)),
      [],
      'place ' + n
    );
    assert.match(said.text, new RegExp(`\\b${n}\\.$`));
  }
});

test('a set with a recorded voice: the recordings, else the computer, else silence', () => {
  const heart = setOf('recorded:heart');
  const lead = S.choose(heart, 'newleader', VARS, first);
  assert.equal(lead.text, 'Car 12 takes the lead!');
  assert.deepEqual([lead.keys, lead.spoken], [['Car 12,', 'takes the lead!'], 'Alex takes the lead!']);
  // a sentence of the user is said by the computer, or left out
  const own = { newleader: { on: true, lines: [{ text: 'Go {driver}, go!', file: '' }] } };
  assert.deepEqual(S.choose({ ...heart, calls: own }, 'newleader', VARS, first), { text: 'Go Alex, go!' });
  assert.equal(S.choose({ ...heart, calls: own, unrecorded: 'silent' }, 'newleader', VARS, first), null);
  // no car: the name, by the computer
  assert.equal(S.choose(heart, 'finalwinner', { driver: 'Alex' }, first).text, 'It is official: Alex wins!');
  assert.equal(S.choose({ ...heart, unrecorded: 'silent' }, 'finalwinner', { driver: 'Alex' }, first), null);
  assert.equal(S.choose(heart, 'champwinner', { driver: 'Alex', carno: 3 }, first).keys, undefined);
  // a word that is not recorded is left out of the sentence
  assert.deepEqual(S.choose(heart, 'welcome', { track: 'Club Oval' }, first).keys, ['Welcome, racers!']);
  // a call that is off stays off, and a voice of the computer has no recordings
  assert.equal(S.choose({ ...heart, calls: { newleader: { ...heart.calls.newleader, on: false } } }, 'newleader', VARS, first), null);
  assert.deepEqual(S.choose(setOf(''), 'newleader', VARS, first), { text: 'Alex takes the lead!' });
});

test('amounts that need care', () => {
  assert.deepEqual(R.valueKeys('72.5 seconds', true), ['1 minute,', '12 point', '5 seconds.']);
  assert.deepEqual(R.valueKeys('62.3 litres', true), ['62,', 'litres.']);
  assert.deepEqual(R.valueKeys('2.00 seconds', true), ['2 seconds.']);
  assert.deepEqual(R.valueKeys('1.002 seconds', false), ['1 second,']);
  assert.deepEqual(R.valueKeys('60.00 seconds', true), ['1 minute.']);
  assert.deepEqual(R.valueKeys('1 minute 0.002 seconds', true), ['1 minute.']);
  assert.deepEqual(R.valueKeys('0.004 seconds', true), ['less than a tenth of a second.']);
});

test('the sound of the user is played when the sentence with it is not recorded', () => {
  const line = { text: 'Welcome to {track}!', file: 'data:audio/wav;base64,AA', mode: 'both' };
  const set = { ...setOf('recorded:heart'), unrecorded: 'silent', calls: { welcome: { on: true, lines: [line] } } };
  assert.deepEqual(S.choose(set, 'welcome', { track: 'Club Oval' }, first), { file: line.file });
  const said = S.choose({ ...set, unrecorded: 'computer' }, 'welcome', { track: 'Club Oval' }, first);
  assert.deepEqual(said, { file: line.file, text: 'Welcome to Club Oval!' });
});

test('the list of voices shows the voice of the set, also when this computer does not have it', () => {
  const chosen = (v: string, voices: object[] = []) => /value="([^"]*)" selected/.exec(R.options(v, voices, 'Default voice'))?.[1];
  assert.deepEqual(
    ['', 'recorded:emma', 'Hazel'].map(v => chosen(v)),
    ['', 'recorded:emma', 'Hazel']
  );
  assert.equal(R.options('Hazel', [{ name: 'Hazel' }], 'Default voice').split('Hazel').length, 3);
});

test('a race says the car of the winner; heats, where a driver has more than one car, the name', () => {
  const AC = require('../renderer/audiocalls.js');
  (global as any).Announcer = (global as any).Announcer || A; // any: Node's global, where audiocalls.js looks for the announcer
  const row = { pos: 1, driverName: 'Team Red', driverId: '', laps: 5 };
  const carno = (r: object) =>
    AC.resultCalls({ sessionType: 'race', standings: [r] }).find((c: { call: string }) => c.call === 'finalwinner').vars.carno;
  assert.equal(carno({ ...row, lane: 2 }), 3);
  assert.equal(carno(row), undefined);
});

test('in a race every call about two drivers or the first three has the cars, not only the names', () => {
  const E = require('../renderer/engine.js');
  const race = E.createRace({
    type: 'race',
    laps: 12,
    minLap: 500,
    entries: ['Alex', 'Sam', 'Kim'].map((n, i) => ({ lane: [0, 11, 38][i], driverId: 'abc'[i], driverName: n }))
  });
  const carOf: Record<string, number> = { Alex: 1, Sam: 12, Kim: 39 };
  const heart = setOf('recorded:heart'),
    a = A.create({ ...heart, lapsToGo: [], minutesToGo: [], distances: [] });
  type Out = { call: string; vars: Record<string, unknown> };
  const out: Out[] = [];
  const look = (phase: string, now: number) => out.push(...a.observe(race, { phase, now }));
  look('ready', 0);
  race.start(0);
  look('running', 0);
  // Sam passes Kim in lap 3 and Alex in lap 6; Kim becomes slow and is lapped
  const crossings = [
    ...Array.from({ length: 12 }, (_, i) => [0, 5000 * (i + 1)]),
    ...Array.from({ length: 12 }, (_, i) => [1, 300 + 5000 * (i + 1) - (i > 4 ? 600 : 0)]),
    ...Array.from({ length: 8 }, (_, i) => [2, i < 2 ? 100 + 5000 * (i + 1) : 10100 + 7600 * (i - 1)])
  ].sort((x, y) => x[1] - y[1]);
  for (const [car, at] of crossings) {
    race.cross(car, at);
    look('running', at);
  }
  const two = out.filter(e => typeof e.vars.other === 'string' && e.vars.other);
  for (const e of two) {
    assert.equal(Number(e.vars.carno), carOf[String(e.vars.driver)], e.call);
    assert.equal(Number(e.vars.othercarno), carOf[String(e.vars.other)], e.call);
  }
  const calls = new Set(out.map(e => e.call));
  for (const id of ['newleader', 'overtake', 'lapped', 'order', 'leadgap'])
    assert.ok(calls.has(id), id + ' was called: ' + [...calls].join());
  for (const e of out.filter(x => x.call === 'order')) {
    const names = String(e.vars.order).split(/, | and /);
    assert.deepEqual(
      (e.vars.ordercars as unknown[]).map(Number),
      names.map(n => carOf[n])
    );
  }
  // and the recorded voice says every one of them
  for (const e of [...two, ...out.filter(x => x.call === 'order')]) assert.ok(S.choose(heart, e.call, e.vars, first)?.keys, e.call);
});

test('a set made before the recorded voices keeps its voice', () => {
  assert.equal(S.normalize({ name: 'Old', voice: 'Microsoft Hazel', calls: {} }).voice, 'Microsoft Hazel');
  assert.equal(S.normalize({ name: 'Old', calls: {} }).voice, '');
  assert.equal(R.idOf('recorded:nobody'), '');
});

test('the queue plays the recordings, and the computer speaks when they cannot be read', () => {
  const said: string[] = [];
  const keep = S.state.backend;
  let broken = false;
  S.state.backend = {
    speak: (t: string, _o: unknown, done: () => void) => (said.push('speak ' + t), done()),
    file: (_f: string, _o: unknown, done: () => void) => done(),
    recorded: (k: string[], _o: unknown, done: () => void, failed: () => void) =>
      broken ? failed() : (said.push('recorded ' + k.join('|')), done()),
    stop() {}
  };
  let after = 0;
  S.say(setOf('recorded:emma'), 'newleader', VARS, first, () => after++);
  broken = true;
  S.say(setOf('recorded:emma'), 'newleader', VARS, first, () => after++);
  S.state.backend = keep;
  assert.deepEqual(said, ['recorded Car 12,|takes the lead!', 'speak Alex takes the lead!']);
  assert.equal(after, 2);
});

test('every voice that comes with the app has every recording', () => {
  const keys = allKeys();
  for (const v of R.VOICES) {
    const p = R.openPack(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'voices', v.id + '.pack')));
    assert.deepEqual(
      keys.filter((k: string) => !p.clips[k]),
      [],
      v.name
    );
    for (const [from, size] of Object.values<[number, number]>(p.clips)) {
      assert.equal(String.fromCharCode(...p.data.subarray(from, from + 4)), 'OggS');
      assert.ok(size > 200 && from + size <= p.data.length);
    }
  }
});

test('without a chosen voice an English voice of the computer reads the calls, which are in English', () => {
  const nl = { name: 'Frank', lang: 'nl-NL', default: true, localService: true },
    us = { name: 'David', lang: 'en-US', default: false, localService: true },
    online = { name: 'Aria', lang: 'en-GB', default: false, localService: false };
  assert.equal(S.voiceFor('', [nl, online, us]), us);
  assert.equal(S.voiceFor('', [nl, online]), online);
  assert.equal(S.voiceFor('Aria', [us, online]), online, 'a chosen English voice stays');
  assert.equal(S.voiceFor('Frank', [us, nl]), us, 'a voice of another language is not used');
  const list = R.options('Frank', [nl, us], 'Computer');
  assert.ok(list.includes('David') && !list.includes('Frank'), 'and not offered');
  assert.match(list, /<option value="" selected>Computer/);
  assert.match(R.options('Gone', [us], 'Computer'), /selected>Gone \(not on this computer\)/);
  assert.equal(S.voiceFor('Not here', [nl, us]), us);
  assert.equal(S.voiceFor('', [nl]), undefined);
  assert.match(S.defaultVoice([nl, us]), /English voice \(David\)/);
  assert.match(S.defaultVoice([nl]), /no English voice/);
});

test('every reason the app gives for a penalty or a lower speed has a recording', () => {
  const src = fs.readFileSync(path.join(__dirname, '../renderer/audiocalls.ts'), 'utf8'),
    listed = (name: string) =>
      [
        ...new RegExp(`const ${name}: Record<string, string> = \\{([\\s\\S]*?)\\n  \\};`)
          .exec(src)![1]
          .replace(/\/\/.*/g, '')
          .matchAll(/: '([^']+)'/g)
      ].map(m => m[1]),
    keys = new Set(allKeys());
  assert.ok(listed('REASONS').length > 10 && listed('SPEED_WHY').length === 10);
  for (const r of listed('REASONS')) assert.ok(R.plan('{driver} gets a penalty for {reason}.', { ...VARS, carno: 3, reason: r }), r);
  for (const w of listed('SPEED_WHY')) {
    const said = R.plan('{driver} is slowed to {limit} percent. {reason}', { carno: 3, limit: 60, reason: w + '.' });
    assert.ok(said?.every((k: string) => keys.has(k)) && said.at(-1) === w + '.', w);
  }
  assert.deepEqual(R.plan('{driver}, slow. {reason}', { carno: 3, reason: 'A full tank and Worn tyres.' })?.slice(-2), [
    'A full tank.',
    'Worn tyres.'
  ]);
  assert.deepEqual(R.valueKeys('1 minute 0.002', true), R.valueKeys('1 minute', true));
});
