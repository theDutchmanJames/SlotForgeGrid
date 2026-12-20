// (1.1.5) Saved styles hold the whole look of a widget (widgetdesign.ts snapshot, cleanLook, applyStyle; widgetsettings.ts lookOf, applyLook):
// read where only frame.ts is loaded, never a link or a choice of car or content, and nothing of the layout fixed on a widget of that layout.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm'),
  Module = require('node:module');
const g = globalThis as any; // any: the page's globals, read by name
g.Frame = require('../renderer/frame.js');
g.WidgetThemes = require('../renderer/widgetthemes.js');
g.WidgetFonts = require('../renderer/widgetfonts.js');
g.Widgets = require('../renderer/widgets.js');
g.WidgetDesign = require('../renderer/widgetdesign.js');
g.WidgetSettings = require('../renderer/widgetsettings.js');
const { Widgets: W, WidgetDesign: D, WidgetSettings: WS } = g;

const layout = (more = {}) => ({ widgets: [], laneColors: [], ...more }) as any; // any: a layout of these tests
const make = (type: string, lane: number | null, more = {}) => ({ ...W.newWidget(type, lane, 0, 0), ...structuredClone(more) });
const themed = {
  theme: 'nightrace',
  glow: { text: true, textStrength: 80 },
  effects: { trail: true, washFrom: 'right' },
  slant: 'left',
  slantAngle: 20,
  fonts: { value: 'inter' },
  radius: 8
};

test('a style is read the same where only frame.ts is loaded (main process, worker, a viewer)', () => {
  const l = layout({ widgetTheme: 'heritage' });
  D.saveStyle(l, make('fuel', 0, { ...themed, opt: { barStyle: 'digital' } }), 'Club');
  const loaded: string[] = [];
  // a page or process with frame.ts and nothing else: what it asks for is loaded, and noted
  const load = (name: string): any => {
    // any: a module of the app
    loaded.push(name);
    const file = path.join(__dirname, '../renderer', name),
      m = { exports: {} as any }; // any: its exports
    const src = fs.existsSync(file)
      ? fs.readFileSync(file, 'utf8')
      : Module.stripTypeScriptTypes(fs.readFileSync(file.replace(/\.js$/, '.ts'), 'utf8'), { mode: 'transform' });
    ctx.module = m;
    const fn = vm.runInContext(`(function (module, require) {${src}\n})`, ctx);
    fn(m, (n: string) => load(path.basename(n)));
    return m.exports;
  };
  const ctx: any = vm.createContext({ console }); // any: an empty global scope
  const F = load('frame.js');
  assert.deepEqual(JSON.parse(JSON.stringify(F.pickLayout(l).widgetStyles)), l.widgetStyles);
  assert.deepEqual(
    loaded.filter(n => /widgetsettings|^widgets\.js/.test(n)),
    [],
    'the settings and the widgets are not needed'
  );
});

test('no widget option that links to a record, or says which car or content is shown, is ever in a style', () => {
  const LINKS = new Set(['imageset', 'rowdesign', 'chartdesign', 'team', 'image', 'frame']),
    CONTENT =
      /^(follow|lane[AB]?|lanes|targetLane|compare|measure|leftShows|car|third|rows|pair|cell\d|preset|dev[A-Z]\w*|col[A-Z][a-z]\w*|orderBy|driverBy|from|to|show|source|sector|text|team)$/;
  const colours = /Color$/; // (a colour of an option is look)
  let links = 0,
    content = 0;
  for (const { type } of Object.values(W.REGISTRY) as { type: string }[]) {
    const options = W.def(type)?.options || [];
    // every option of the widget set to something of its own
    const opt = Object.fromEntries(
      options.map((o: any) => [
        // any: one option of the registry
        o.key,
        o.type === 'color'
          ? '#123456'
          : o.type === 'checkbox'
            ? true
            : o.type === 'range' || o.type === 'number'
              ? (o.min ?? 1)
              : o.type === 'select'
                ? o.choices?.at(-1)?.[0]
                : 'REC-1'
      ])
    );
    const kept = D.saveStyle(layout(), make(type, 0, { opt }), type).style.opt || {};
    for (const o of options) {
      if (LINKS.has(o.type)) links++;
      if (CONTENT.test(o.key)) content++;
      if (LINKS.has(o.type) || (CONTENT.test(o.key) && !colours.test(o.key))) assert.ok(!Object.hasOwn(kept, o.key), `${type}.${o.key}`);
    }
    assert.ok(!JSON.stringify(kept).includes('REC-1'), type + ' keeps no id');
    for (const k of WS.NOT_IN_STYLE) assert.ok(!Object.hasOwn(kept, k), `${type}.${k}`);
  }
  assert.ok(links > 8 && content > 40, 'the widgets still have such options');
  // and one that gets a style keeps its own
  const from = make('aiosectors', 0, { ...themed, opt: { follow: 'leader' } }),
    to = make('aiosectors', 3, { opt: { follow: 'lane' } });
  D.applyStyle(to, D.saveStyle(layout(), from, 'x'), false, layout());
  assert.deepEqual([to.theme, to.opt.follow, to.lane], ['nightrace', 'lane', 3]);
});

test('what a widget leaves to its layout stays with the layout, also linked and after an update', () => {
  const l = layout({
    widgetTheme: 'heritage',
    laneColorStyle: 'top',
    widgetTransparency: 30,
    radius: 12,
    widgetFonts: { title: 'inter', value: 'inter' },
    widgetAppearance: { fill: 'gradient', angle: 80, border: 'custom', borderColor: '#abcdef' }
  });
  const src = make('lap', 0, { glow: { text: true } }),
    plain = make('lap', 1),
    kinds = [plain, make('fuel', 2), make('speedlimit', 3)],
    s = D.saveStyle(l, src, 'Plain');
  l.widgets = [src, ...kinds];
  const free = (w: any) => {
    // any: a widget's settings, by name
    for (const k of ['theme', 'laneColorStyle', 'transparency', 'radius', 'fonts', 'appearance'])
      assert.ok(w[k] === undefined || w[k] === '' || JSON.stringify(w[k]) === '{}', `${w.type}.${k}: ${JSON.stringify(w[k])}`);
  };
  for (const w of kinds) {
    D.applyStyle(w, s, true, l);
    assert.deepEqual(w.glow, { text: true });
    free(w);
  }
  src.glow = { border: true };
  D.updateStyle(l, src, s.id);
  for (const w of kinds) {
    assert.deepEqual([w.glow, w.appearanceStyle], [{ border: true }, s.id]);
    free(w);
  }
  // in another layout it is fixed, so the widget looks as it did
  const other = make('lap', 0);
  D.applyStyle(other, s, false, layout());
  assert.deepEqual([other.theme, other.laneColorStyle, other.transparency, other.radius], ['heritage', 'top', 30, 12]);
});
