// Every recording the recorded voices need: the ready-made sentences with every known word, every car, and the numbers, times and amounts.
// (made with the plan the app itself uses, renderer/recorded.ts, so that the two cannot differ)
const R = require('../../renderer/recorded.js'),
  A = require('../../renderer/announcer.js');
const BASE: Record<string, unknown> = {
  ...A.SAMPLE,
  carno: '1',
  othercarno: '2',
  ordercars: ['1', '2', '3'],
  consequence: 'a stop of 10 seconds',
  failure: 'Slow Puncture',
  reason: 'a late repair',
  weather: 'wet',
  resource: 'repair credits',
  requirement: '',
  place: '9'
};
const line = (id: string, l: string) => [id, l] as const;
const LINES = A.CALLS.filter((c: { id: string }) => !R.NAME_ONLY.includes(c.id)).flatMap((c: { id: string; lines: string[] }) =>
  [...c.lines, ...(R.ALSO[c.id] || [])].map(l => line(c.id, l))
);

function allKeys(): string[] {
  const out = new Set<string>(),
    add = (k: string[] | null) => (k || []).forEach(x => out.add(x));
  for (const [, l] of LINES) {
    add(R.plan(l, BASE));
    for (const p of R.partsOf(l)) {
      if (!p.slot) continue;
      // (a piece has one word filled in, so every word can be tried on its own; a car is a recording by itself)
      if (R.WORDS[p.slot]) R.WORDS[p.slot].forEach((x: string) => add(R.plan(l, { ...BASE, [p.slot]: x })));
    }
  }
  // (from heat 9 on the number is a recording of its own)
  for (const [, l] of LINES) if (l.includes('{heat}')) add(R.plan(l, { ...BASE, heat: '9' }));
  for (const w of R.SPEED_WHY) out.add(w + '.');
  for (const c of R.CARS) [`Car ${c},`, `Car ${c}.`, `and Car ${c}.`].forEach(k => out.add(k));
  for (const end of [true, false]) {
    const v = (x: string) => add(R.valueKeys(x, end));
    for (let n = 0; n < 100; n++) {
      v(String(n));
      if (n < 60) v(`${n}.${String(n).padStart(2, '0')}`);
      v(`1.${String(n).padStart(2, '0')}`);
      v(`0.${String(n).padStart(2, '0')} seconds`);
    }
    for (let n = 1; n <= 100; n++) for (const u of ['second', 'minute', 'lap', 'degree', 'point']) v(`${n} ${n === 1 ? u : u + 's'}`);
    for (let n = 0; n <= 100; n++) v(`${n} percent`);
    for (let n = 1; n < 10; n++)
      [`${n}00`, `${n}000`, `${n}00 points`, `0.${n} seconds`, `0.${n} laps`, `0.${n} litres`, `0.${n} points`].forEach(v);
    v('0.0 seconds');
    for (const u of ['litre', 'mile per hour', 'kilometre per hour', 'penalty point', 'mandatory stop']) {
      v('1 ' + u);
      v('2 ' + (u.includes(' per ') ? u.replace(' per', 's per') : u + 's'));
    }
    for (const w of [
      'a stop of 10 seconds',
      'minus 3 degrees',
      '10 seconds added and 1 lap taken away',
      'Disqualified',
      'No penalty',
      'less than a second',
      'less than a tenth of a second',
      '10 seconds added',
      'slowed to 60 % for 3 laps',
      'a drive-through within 3 laps',
      'not given back, 2 penalty points'
    ])
      v(w);
    if (end) ['a penalty point', 'penalty points', 'give it back', 'noted'].forEach(v); // (only ever the end of a sentence)
    v('0 degrees');
    v('0 points');
  }
  return [...out].sort();
}
module.exports = { allKeys, LINES, BASE };
if (require.main === module || process.argv.includes('--print')) console.log(JSON.stringify(allKeys(), null, 1));
