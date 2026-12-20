// (1.1.5) The four removed widgets (Driver Results Card, Starting Grid, Lap Validity, Ideal Lap): a layout that still has one loads, shows live
// without it and keeps it when it is saved; no built-in layout uses one.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const W = require('../renderer/widgets.js'),
  P = require('../renderer/widgetpreview.js'),
  Rows = require('../renderer/rows.js');
const GONE = ['aioresults', 'startgrid', 'lapvalidity', 'ideallap'];
const ROOT = path.join(__dirname, '..');

test('they are in no list and no file of the app', () => {
  for (const t of GONE) {
    assert.equal(W.def(t), undefined, t);
    assert.ok(!Object.values(W.LAYOUTS || {}).some(l => (l as string[]).includes(t)), t + ' in a layout kind');
  }
  for (const f of fs.readdirSync(path.join(ROOT, 'renderer')).filter((n: string) => /\.(ts|css|html)$/.test(n)))
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'renderer', f), 'utf8'), /\b(aioresults|startgrid|lapvalidity|ideallap)\b/, f);
});

test('no built-in layout uses one, and every widget in them is known', () => {
  const all = [...W.BUILT_INS.map((b: { make: () => SF.WidgetLayout }) => b.make()), W.tokenLayout(), W.tokenLayout(12), W.tokenLayout(30)];
  for (const l of all) for (const w of l.widgets) assert.ok(W.def(w.type), `${l.name}: ${w.type}`);
});

test('a layout that still has one shows live without it, and the editor keeps it for the save', () => {
  const widgets = [...GONE.map(t => ({ type: t, lane: 0, x: 0, y: 0, w: 200, h: 100 })), W.newWidget('bestlap', 0, 0, 120)],
    layout = { ...W.defaultLayout(), widgets };
  // the live canvas: a page of plain objects, enough for build
  const made: string[] = [];
  const g = globalThis as unknown as Record<string, unknown>,
    before = { Widgets: g.Widgets, WidgetView: g.WidgetView, Backdrop: g.Backdrop, LiveCanvas: g.LiveCanvas };
  try {
    g.Widgets = W;
    g.Backdrop = { node: () => null };
    g.WidgetView = { mount: (_c: unknown, w: SF.Widget) => (made.push(w.type), { w, el: {}, val: {} }) };
    const LC = require('../renderer/canvas.js');
    LC.build({ style: {}, appendChild: () => {}, innerHTML: '' }, layout, 8, {});
  } finally {
    Object.assign(g, before);
  }
  assert.deepEqual(made, ['bestlap']);
  // the editor's own two functions, from its source
  const src = fs.readFileSync(path.join(ROOT, 'renderer', 'editor.ts'), 'utf8');
  const unknown = /const unknownWidgets = \(list: unknown\) => (.*);/.exec(src)![1];
  const kept = new Function('Widgets', 'list', 'return ' + unknown)(W, widgets);
  assert.deepEqual(
    kept.map((w: SF.Widget) => w.type),
    GONE
  );
  assert.match(src, /widgets: \[\.\.\.d\.widgets, \.\.\.\(ed\.unknown \|\| \[\]\)\]/);
});

test('a row design that still has one draws the other cells', () => {
  const cell = (type: string, x: number) => ({ type, x, y: 0, w: 200, h: 70, lane: null }),
    S = P.state({ type: 'leaderboard' }, { layout: {}, imageSets: [], chartDesigns: [] }),
    D = { ...Rows.defaultDesign(), header: true, widgets: [...GONE.map((t, i) => cell(t, i * 200)), cell('bestlap', 800)] };
  const html = Rows.html(D, S),
    rows = (html.match(/class="rrow /g) || []).length,
    cells = (html.match(/rcell/g) || []).length;
  assert.ok(rows >= 2, 'the header and the cars: ' + rows);
  assert.equal(cells, rows, 'one cell in every row: the best lap');
});
