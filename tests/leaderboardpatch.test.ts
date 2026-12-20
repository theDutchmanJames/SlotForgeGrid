// (performance review 2026-12) WidgetView.patchTable: the classic leaderboard table brought up to date in place (renderer/widgetview.ts).
// Against a small stand-in page (this repo has no jsdom): elements, text nodes, attributes and a parser for the plain HTML the leaderboard makes.
// The checks: the result is the new table exactly; texts change in place (the same nodes); rows come and go at the end; an emptied cell keeps
// an empty text node; LapHighlights' layers stay in a cell while the row shows the same lane and go when it shows another; anything else is
// left to innerHTML (false).
const assert = require('node:assert/strict');

class FakeNode {
  nodeType: number;
  parentNode: FakeEl | FakeFragment | null = null;
  constructor(nodeType: number) {
    this.nodeType = nodeType;
  }
}
class FakeText extends FakeNode {
  data: string;
  constructor(data: string) {
    super(3);
    this.data = data;
  }
}
class FakeParent extends FakeNode {
  childNodes: FakeNode[] = [];
  get firstElementChild(): FakeEl | null {
    return (this.childNodes.find(c => c.nodeType === 1) as FakeEl | undefined) || null;
  }
  insertBefore(n: FakeNode, ref: FakeNode | null) {
    if (n.parentNode) n.parentNode.removeChild(n);
    const i = ref ? this.childNodes.indexOf(ref) : -1;
    if (ref && i < 0) throw new Error('insertBefore: not a child');
    this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n);
    n.parentNode = this as unknown as FakeEl;
    mutations.push('insert');
    return n;
  }
  appendChild(n: FakeNode) {
    return this.insertBefore(n, null);
  }
  removeChild(n: FakeNode) {
    const i = this.childNodes.indexOf(n);
    if (i < 0) throw new Error('removeChild: not a child');
    this.childNodes.splice(i, 1);
    n.parentNode = null;
    mutations.push('remove');
    return n;
  }
  replaceChild(n: FakeNode, old: FakeNode) {
    this.insertBefore(n, old);
    this.removeChild(old);
    return old;
  }
}
class FakeFragment extends FakeParent {
  constructor() {
    super(11);
  }
}
class FakeEl extends FakeParent {
  tagName: string;
  attrs = new Map<string, string>();
  constructor(tag: string) {
    super(1);
    this.tagName = tag.toUpperCase();
  }
  get attributes() {
    return [...this.attrs].map(([name, value]) => ({ name, value }));
  }
  getAttributeNames() {
    return [...this.attrs.keys()];
  }
  getAttribute(k: string) {
    return this.attrs.has(k) ? this.attrs.get(k)! : null;
  }
  hasAttribute(k: string) {
    return this.attrs.has(k);
  }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, String(v));
  }
  removeAttribute(k: string) {
    this.attrs.delete(k);
  }
  get classList() {
    return { contains: (c: string) => (this.getAttribute('class') || '').split(/\s+/).includes(c) };
  }
  querySelectorAll(sel: string) {
    const m = /^\[([\w-]+)\]$/.exec(sel);
    if (!m) throw new Error('selector not in the stand-in: ' + sel);
    const out: FakeEl[] = [];
    const walk = (p: FakeParent) =>
      p.childNodes.forEach(c => {
        if (c instanceof FakeEl) {
          if (c.hasAttribute(m[1])) out.push(c);
          walk(c);
        }
      });
    walk(this);
    return out;
  }
  set innerHTML(html: string) {
    this.childNodes.forEach(c => (c.parentNode = null));
    this.childNodes = [];
    parse(html)
      .childNodes.slice()
      .forEach(c => this.appendChild(c));
  }
  get innerHTML() {
    return this.childNodes.map(serial).join('');
  }
}
let mutations: string[] = [];
// the parser: tags with quoted attributes, closing tags, text; <table> gets its <tbody> as the browser's parser gives it
function parse(html: string) {
  const frag = new FakeFragment();
  const stack: FakeParent[] = [frag];
  const re = /<\/(\w+)>|<(\w+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>|([^<]+)/g;
  let m: RegExpExecArray | null;
  const top = () => stack[stack.length - 1];
  while ((m = re.exec(html))) {
    if (m[1]) {
      const tag = m[1].toUpperCase();
      while (stack.length > 1 && (top() as FakeEl).tagName !== tag) stack.pop(); // (the implied tbody)
      stack.pop();
    } else if (m[2]) {
      const el = new FakeEl(m[2]);
      for (const a of m[3].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) el.setAttribute(a[1], a[2] ?? '');
      if (el.tagName === 'TR' && (top() as FakeEl).tagName === 'TABLE') {
        const body = new FakeEl('tbody');
        top().childNodes.push(body);
        body.parentNode = top() as FakeEl;
        stack.push(body);
      }
      top().childNodes.push(el);
      el.parentNode = top() as FakeEl;
      if (!/^(BR|IMG|INPUT)$/.test(el.tagName)) stack.push(el);
    } else if (m[4]) {
      const t = new FakeText(m[4]);
      top().childNodes.push(t);
      t.parentNode = top() as FakeEl;
    }
  }
  return frag;
}
function serial(n: FakeNode): string {
  if (n instanceof FakeText) return n.data;
  const e = n as FakeEl;
  const attrs = e.attributes
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .map(a => ` ${a.name}="${a.value}"`)
    .join('');
  return `<${e.tagName.toLowerCase()}${attrs}>${e.childNodes.map(serial).join('')}</${e.tagName.toLowerCase()}>`;
}
// what the page shows: the serialization without the lap layers, their marks and empty texts
const shown = (el: FakeEl) =>
  el.innerHTML.replace(/<span class="lap-highlight[^"]*">\s*<\/span>/g, '').replace(/ data-lap-pulse="[^"]*"/g, '');
const cancelled: FakeEl[] = [];
const g = globalThis as Record<string, unknown>;
g.document = {
  createElement: (tag: string) => {
    if (tag !== 'template') return new FakeEl(tag);
    const t = { content: new FakeFragment() };
    Object.defineProperty(t, 'innerHTML', {
      set: (h: string) => {
        t.content = parse(h);
      }
    });
    return t;
  }
};
g.LapHighlights = { cancel: (el: FakeEl) => cancelled.push(el) };
const V = require('../renderer/widgetview');
const Widgets = require('../renderer/widgets');

const row = (lane: number, pos: number, name: string, gap: string, extra = '') =>
  `<tr data-lap-lane="${lane}"${extra}><td class="lb-pos">${pos}</td><td class="lb-name">${name}</td><td class="lb-gap">${gap}</td></tr>`;
const table = (...rows: string[]) => `<table class="lb">${rows.join('')}</table>`;
const box = (html: string) => {
  const val = new FakeEl('span');
  val.innerHTML = html;
  return val;
};

// texts change in place: the same rows and cells, no node goes in or out
{
  const val = box(table(row(0, 1, 'Ann', ''), row(1, 2, 'Bob', '+1.0')));
  const cells = val.querySelectorAll('[class]');
  mutations = [];
  const next = table(row(1, 1, 'Bob', ''), row(0, 2, 'Ann', '+0.5'));
  assert.equal(V.patchTable(val, next), true);
  const moved = mutations.slice();
  assert.equal(shown(val), box(next).innerHTML);
  assert.deepEqual(val.querySelectorAll('[class]'), cells, 'the same elements');
  assert.deepEqual(moved, [], 'no node went in or out: ' + moved.join(','));
}
// (1.1.5) the board drawn as rows of cells: changed in place too, and its box keeps what the fitter set on it
{
  const line = (lane: number, pos: number, name: string, best: string, cls = 'aio-lb-v lb-best') =>
    `<div class="aio-lbr" data-lap-lane="${lane}" style="--lc:#111"><span class="aio-lb-pos lb-pos">${pos}</span><span class="aio-lb-name lb-name"><b>${name}</b></span><span class="${cls}">${best}</span></div>`;
  const board = (...rows: string[]) =>
    `<div class="aio-box aio-auto" data-aio="leaderboard" data-cut="9,2,1" data-notitle="1"><div class="aio-content aio-cells aio-lb" style="--rows:${rows.length}">${rows.join('')}</div></div>`;
  const val = box(board(line(0, 1, 'Ann', '8.402'), line(1, 2, 'Bob', '8.511'))),
    at = val.childNodes[0] as FakeEl,
    cells = val.querySelectorAll('[class]');
  at.setAttribute('data-shape', 'wide');
  at.setAttribute('style', '--aio-lk:.8');
  mutations = [];
  const next = board(line(1, 1, 'Bob', '8.390', 'aio-lb-v lb-best aio-lb-fast'), line(0, 2, 'Ann', '8.402'));
  assert.equal(V.patchTable(val, next), true);
  assert.deepEqual(val.querySelectorAll('[class]'), cells, 'the same elements');
  assert.deepEqual(mutations, [], 'no node went in or out');
  assert.equal(at.getAttribute('data-shape'), 'wide');
  assert.equal(at.getAttribute('style'), '--aio-lk:.8');
  assert.equal((at.childNodes[0] as FakeEl).innerHTML, ((box(next).childNodes[0] as FakeEl).childNodes[0] as FakeEl).innerHTML);
  // another widget, or the table of before: set anew
  assert.equal(V.patchTable(val, table(row(0, 1, 'Ann', ''))), false);
  assert.equal(V.patchTable(box(table(row(0, 1, 'Ann', ''))), next), false);
  assert.equal(V.patchTable(val, next.replace(' data-notitle="1"', '')), false, 'its title came or went');
}
// an emptied cell keeps its text node (empty); it fills again in place
{
  const val = box(table(row(0, 1, 'Ann', '+1.0')));
  const gap = val.querySelectorAll('[class]').find(e => e.getAttribute('class') === 'lb-gap')!;
  const text = gap.childNodes[0];
  mutations = [];
  assert.equal(V.patchTable(val, table(row(0, 1, 'Ann', ''))), true);
  assert.equal(gap.childNodes.length, 1);
  assert.equal(gap.childNodes[0], text);
  assert.equal((text as FakeText).data, '');
  assert.equal(V.patchTable(val, table(row(0, 1, 'Ann', '+2.0'))), true);
  assert.equal(gap.childNodes[0], text);
  assert.equal((text as FakeText).data, '+2.0');
  assert.deepEqual(mutations, []);
  // a cell that had no text gets one (a text node in, never an element)
  const val2 = box(table(row(0, 1, 'Ann', '')));
  mutations = [];
  assert.equal(V.patchTable(val2, table(row(0, 1, 'Ann', '+3.0'))), true);
  assert.deepEqual(mutations, ['remove', 'insert'], 'one text node, out of the template and into the cell');
  assert.equal(shown(val2), box(table(row(0, 1, 'Ann', '+3.0'))).innerHTML);
}
// attributes: changed, added, taken away
{
  const val = box(table(row(0, 1, 'Ann', '', ' class="out" style="color:red"')));
  const next = table(row(0, 1, 'Ann', '', ' style="background:#123"'));
  assert.equal(V.patchTable(val, next), true);
  assert.equal(shown(val), box(next).innerHTML);
}
// rows come and go at the end; the rows that stay are the same elements
{
  const val = box(table(row(0, 1, 'Ann', ''), row(1, 2, 'Bob', '')));
  const first = val.querySelectorAll('[data-lap-lane]')[0];
  let next = table(row(0, 1, 'Ann', ''), row(1, 2, 'Bob', ''), row(2, 3, 'Cy', ''));
  assert.equal(V.patchTable(val, next), true);
  assert.equal(shown(val), box(next).innerHTML);
  assert.equal(val.querySelectorAll('[data-lap-lane]')[0], first);
  next = table(row(2, 1, 'Cy', ''));
  assert.equal(V.patchTable(val, next), true);
  assert.equal(shown(val), box(next).innerHTML);
  assert.equal(val.querySelectorAll('[data-lap-lane]')[0], first);
}
// a cell whose structure changes: that cell's content is replaced, the rest is patched
{
  const val = box(table(row(0, 1, 'Ann', '')));
  const next = table(row(0, 1, '<b>Ghost</b>', ''));
  assert.equal(V.patchTable(val, next), true);
  assert.equal(shown(val), box(next).innerHTML);
}
// LapHighlights' layers: kept while the row shows the same lane, gone (and their mark) when it shows another lane
{
  const val = box(table(row(0, 1, 'Ann', '+1'), row(1, 2, 'Bob', '+2')));
  const [r0, r1] = val.querySelectorAll('[data-lap-lane]');
  for (const r of [r0, r1])
    for (const td of r.childNodes as FakeEl[]) {
      td.setAttribute('data-lap-pulse', 'k');
      const layer = new FakeEl('span');
      layer.setAttribute('class', 'lap-highlight lap-highlight-surface');
      td.appendChild(layer);
    }
  cancelled.length = 0;
  let next = table(row(0, 1, 'Ann', '+1.5'), row(1, 2, 'Bob', '+2.5'));
  assert.equal(V.patchTable(val, next), true);
  assert.equal(shown(val), box(next).innerHTML);
  assert.equal(val.querySelectorAll('[data-lap-pulse]').length, 6, 'the marks stay');
  assert.equal(cancelled.length, 0);
  const gap = (r0.childNodes as FakeEl[])[2];
  assert.equal(gap.childNodes.length, 2, 'the text and the layer');
  assert.equal((gap.childNodes[0] as FakeText).data, '+1.5', 'the text stays before the layer');
  next = table(row(1, 1, 'Bob', ''), row(0, 2, 'Ann', '+0.1'));
  assert.equal(V.patchTable(val, next), true);
  assert.equal(shown(val), box(next).innerHTML);
  assert.equal(val.querySelectorAll('[data-lap-pulse]').length, 0, 'the marks went');
  assert.equal(cancelled.length, 8, 'every row and cell of the two rows: ' + cancelled.length);
}
// not a classic table (or none yet): nothing is done, the caller sets innerHTML
{
  const val = box('<div class="rrows"></div>');
  assert.equal(V.patchTable(val, table(row(0, 1, 'Ann', ''))), false);
  assert.equal(val.innerHTML, '<div class="rrows"></div>');
  const val2 = box(table(row(0, 1, 'Ann', '')));
  assert.equal(V.patchTable(val2, '<div class="rrows"></div>'), false);
  assert.equal(V.patchTable(new FakeEl('span'), table(row(0, 1, 'Ann', ''))), false);
}
// the real leaderboard markup (Widgets.leaderHtml): from one standing to the next
{
  const rows = (names: string[]) =>
    names.map((n, i) => ({
      pos: i + 1,
      name: n,
      laps: 10 - i,
      best: (5 + i / 10).toFixed(3),
      gap: i ? '+' + i + '.000' : '',
      lane: ['Ann', 'Bob', 'Cy', 'Di'].indexOf(n),
      flag: i % 2 ? 'nl' : ''
    }));
  const a = Widgets.leaderHtml(rows(['Ann', 'Bob', 'Cy']), {}),
    b = Widgets.leaderHtml(rows(['Bob', 'Ann', 'Di', 'Cy']), {});
  const val = box(a);
  assert.equal(V.patchTable(val, b), true);
  assert.equal(shown(val), box(b).innerHTML);
  assert.equal(V.patchTable(val, a), true);
  assert.equal(shown(val), box(a).innerHTML);
}
console.log('leaderboard patch: all checks passed');
