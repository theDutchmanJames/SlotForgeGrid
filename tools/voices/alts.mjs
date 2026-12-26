// for every recording the sentence and the 12 others that look most like it, in plain words
import fs from 'fs';
import { say } from './say.mjs';
const v = process.argv[2],
  d = JSON.parse(fs.readFileSync(`packs/${v}.json`)),
  plain = k =>
    say(k)
      .toLowerCase()
      .replace(/\beigh\b/g, 'a')
      .replace(/[^a-z' -]/g, ' ')
      .replace(/-/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
const all = [...new Set(Object.keys(JSON.parse(fs.readFileSync('names.json'))).map(plain))],
  W = all.map(t => new Set(t.split(' ')));
const D = 'zero|one|two|three|four|five|six|seven|eight|nine',
  two = new RegExp(`^(${D}) (${D})$`),
  nums = D.split('|');
const out = Object.entries(d.clips).map(([key, [at, n]]) => {
  const t = plain(key),
    w = t.split(' '),
    s = [],
    m = two.exec(t);
  // (two loose digits are too short to be recognised alone: they are heard after "four point", against every pair that differs in one digit)
  if (m)
    return {
      key,
      at,
      n,
      pre: '4 point',
      alt: [t, ...nums.filter(x => x !== m[1]).map(x => x + ' ' + m[2]), ...nums.filter(x => x !== m[2]).map(x => m[1] + ' ' + x)].map(
        x => 'four point ' + x
      )
    };
  if (w.length === 1 && w[0].length < 12 && nums.includes(w[0]))
    return { key, at, n, pre: '4 point', alt: [t, ...nums.filter(x => x !== t)].map(x => 'four point ' + x) };
  all.forEach((x, i) => {
    if (x === t) return;
    const xs = x.split(' ');
    let same = 0;
    for (const y of w) if (W[i].has(y)) same++;
    s.push([same / Math.max(w.length, xs.length) - Math.abs(w.length - xs.length) * 0.05, x]);
  });
  return {
    key,
    at,
    n,
    alt: [
      t,
      ...s
        .sort((a, b) => b[0] - a[0])
        .slice(0, 12)
        .map(x => x[1])
    ]
  };
});
for (const o of out)
  if (o.pre) {
    const c = d.clips[o.pre];
    if (c) o.p = c;
    else delete o.p;
  }
fs.writeFileSync(`packs/${v}-check.json`, JSON.stringify(out));
console.log(v, out.length);
