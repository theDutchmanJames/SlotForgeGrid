// (performance review 2026-12) The :has() rules of the renderer's style sheets and the speed of the race screen.
// When a :has() rule styles something inside the element it is about (`.lw:has(.x) .y span`), Chromium cannot tell which elements that is:
// whenever the page's content changes (a row goes in, a lap highlight, a text), it works out the style again of EVERY element in the page
// that could be the last part of such a rule. With a bare tag there (span, td, b, small, input) that was some 2,400 elements on the race
// screen at 39 cars, about 20 ms on every update. So the last part of such a rule names a class, an id or an attribute (or the rule does
// without :has()). The few rules below that still end in a tag style elements of which a page has only a handful.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const DIR = path.join(__dirname, '..', 'renderer');
const ALLOWED = new Set([
  'dialog:has(.formgrid) form',
  '.hm-hero:has(+#hm-detect[hidden]+#hmc-start)>.homehead.withlogo>.hlogo>img',
  '.hm-hero:has(+#hm-detect[hidden]+#hmc-start)>.homehead.withlogo>.hlogo.over>img',
  '#hmc-start .hs-lanes:has(>.lane:nth-child(4)) .hs-fields>.hs-sel:first-child>select',
  '#hmc-start .hs-lanes:has(>.lane:nth-child(4)) .hs-fields>.hs-sel>select',
  '.pb-tool:is([aria-pressed="true"],:has(input:checked)) svg',
  'html .audio-editor details.cue-only:has(.muted:not(:empty))>summary',
  'html #raceactive table:has(#overall) th',
  'html:has(.rsform.sy-pop) :is(body,#view)'
]);
// the selectors of a style sheet (comments and declaration blocks taken out; at-rule preludes skipped)
function selectors(css: string) {
  const out: string[] = [];
  const s = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0,
    start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{') {
      const head = s.slice(start, i).trim();
      if (head && !head.startsWith('@')) out.push(head);
      depth++;
      start = i + 1;
    } else if (s[i] === '}') {
      depth--;
      start = i + 1;
    } else if (s[i] === ';' && depth >= 0) start = i + 1;
  }
  return out;
}
// split at top-level commas
function complexes(sel: string) {
  const out: string[] = [];
  let d = 0,
    from = 0;
  for (let i = 0; i < sel.length; i++) {
    if (sel[i] === '(') d++;
    else if (sel[i] === ')') d--;
    else if (sel[i] === ',' && !d) {
      out.push(sel.slice(from, i).trim());
      from = i + 1;
    }
  }
  out.push(sel.slice(from).trim());
  return out;
}
// what follows the last :has(...) of a complex selector, at the top level (null: no :has there)
function afterHas(c: string) {
  let i = c.lastIndexOf(':has(');
  if (i < 0) return null;
  // the :has of a nested :is()/:not() counts from the closing of that group
  let d = 0;
  for (let j = i + 4; j < c.length; j++) {
    if (c[j] === '(') d++;
    else if (c[j] === ')' && --d === 0) {
      i = j + 1;
      break;
    }
  }
  let rest = c.slice(i);
  while (rest.startsWith(')')) rest = rest.slice(1);
  return rest;
}
const norm = (c: string) => c.replace(/\s*([>+~])\s*/g, '$1').replace(/\s+/g, ' ');
const bad: string[] = [],
  values: string[] = [];
let checked = 0;
for (const f of fs.readdirSync(DIR).filter((f: string) => f.endsWith('.css'))) {
  for (const sel of selectors(fs.readFileSync(path.join(DIR, f), 'utf8')))
    for (const c of complexes(sel)) {
      const rest = afterHas(c);
      if (rest === null) continue;
      checked++;
      // (more of the :has element's own compound, :nth-child(3n+2) too: still the element itself)
      let k = 0;
      for (let d = 0; k < rest.length && (d || !/[\s>+~]/.test(rest[k])); k++) d += rest[k] === '(' ? 1 : rest[k] === ')' ? -1 : 0;
      const tail = rest.slice(k);
      if (!tail.trim()) continue; // (the rule styles the :has element itself)
      const last = tail
        .trim()
        .split(/\s*[\s>+~]\s*/)
        .pop()!
        .replace(/::[\w-]+(\([^)]*\))?$/, '');
      const named = /[.#[]/.test(last.replace(/:(not|is|where)\([^)]*\)/g, ''));
      if (!named && !ALLOWED.has(norm(c))) bad.push(f + ': ' + c);
      // (the value of a widget is on the race screen some 170 times with 19 cars: such a rule looks at the value itself, .lw-val:has(...))
      if (/^\.lw-val\b/.test(last)) values.push(f + ': ' + c);
    }
}
assert(checked > 100, 'the :has() rules were found (' + checked + ')');
assert.deepEqual(bad, [], 'a :has() rule styles a bare tag inside its element (see the top of this file):\n' + bad.join('\n'));
assert.deepEqual(values, [], 'a :has() rule on a widget styles its value: put the :has() on .lw-val itself\n' + values.join('\n'));
console.log('has-invalidation: ' + checked + ' :has() selectors checked');
