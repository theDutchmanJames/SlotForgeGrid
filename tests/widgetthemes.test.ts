const assert = require('assert/strict');
const test = require('node:test');
require('../renderer/frame');
const WT = require('../renderer/widgetthemes');
const WV = require('../renderer/widgetview');
require('../renderer/widgets');

/** a mounted widget as decorate() reads it: its widget, element and value element (a stand-in for the DOM) */
interface ThemeNode {
  w: { type: string; lane?: number | null };
  el: { classList: { contains(c: string): boolean }; dataset: Record<string, string | undefined> };
  val: { textContent: string };
}
const node = (type: string, text: string, themed = true): ThemeNode => ({
  w: { type },
  el: { classList: { contains: (c: string) => themed && c === 'wt' }, dataset: {} },
  val: { textContent: text }
});

test('a widget takes its own theme, else the layout theme; Classic on a themed layout is a choice of its own', () => {
  assert.equal(WT.of({}, {}), '');
  assert.equal(WT.of({}, { widgetTheme: 'endurance' }), 'endurance');
  assert.equal(WT.of({ theme: 'heritage' }, { widgetTheme: 'endurance' }), 'heritage');
  assert.equal(WT.of({ theme: 'classic' }, { widgetTheme: 'nightrace' }), '');
  assert.equal(WT.of({ theme: '<script>' }, { widgetTheme: 'nightrace' }), 'nightrace', 'an unknown theme follows the layout');
  assert.equal(WT.layoutTheme({ widgetTheme: 'disco' }), '', 'an unknown layout theme is Classic');
  assert.deepEqual(
    WT.THEMES.map((t: string[]) => t[0]),
    ['', 'endurance', 'nightrace', 'heritage', 'grandprix']
  );
});

test('a themed widget has its class, kind, lane and lane colour; a Classic one has nothing extra', () => {
  const l = { widgetTheme: 'endurance', laneColors: [{ bg: '#123456' }] };
  const name = { type: 'name', lane: 0 },
    clock = { type: 'clock', lane: null };
  assert.equal(
    WT.classOf(name, l),
    ' wt wt-endurance wt-x-italic wt-x-plate wt-x-tags',
    'with its touches (italic, the car-number plate, the pit tags) on; the door plate is off to begin with'
  );
  assert.equal(WT.classOf({ ...name, themeExtras: { plate: false } }, l), ' wt wt-endurance wt-x-italic wt-x-tags', 'a touch switched off');
  assert.match(WT.classOf({ ...name, themeExtras: { door: true } }, l), / wt-x-door/, 'a touch that is off to begin with, switched on');
  assert.equal(
    WT.attrText(name, l),
    ' data-wt-k="name" data-wt-lane="1" data-wt-own="1" data-wt-fill="1"',
    'on its own lane colour: a look of its own, and filled with that colour'
  );
  assert.equal(WT.attrText(name, { widgetTheme: 'endurance' }), ' data-wt-k="name" data-wt-lane="1"');
  assert.match(WT.styleText(name, l), /^;--lanec:#123456;/);
  assert.match(
    WT.styleText(name, l),
    /;--panel:#f3f5f8;;--ink:#0c1a2e;/,
    "the theme's colours as the app's tokens: a row of Endurance, a name"
  );
  assert.equal(WT.attrText(clock, l), ' data-wt-k="clock"');
  assert.doesNotMatch(WT.styleText(clock, l), /--lanec/);
  assert.match(WT.styleText(clock, l), /;--panel:#16304f;/, 'the header tiles of Endurance');
  assert.equal(WT.classOf(name, {}), '');
  assert.equal(WT.attrText(name, {}), '');
  assert.match(
    WT.styleText({ type: 'name', lane: 2 }, { widgetTheme: 'heritage' }),
    /^;--lanec:#[0-9a-f]{6};/i,
    'a lane without its own colour gets the standard one'
  );
});

test('the widget HTML of WidgetView carries the theme', () => {
  const l = { name: 'L', ratioW: 16, ratioH: 9, widgets: [], widgetTheme: 'nightrace' };
  const html = WV.html({ id: 'a', type: 'name', lane: 1, x: 0, y: 0, w: 100, h: 40 }, l, 'Kim');
  assert.match(html, /class="lw[^"]* wt wt-nightrace/);
  assert.match(html, /data-wt-k="name" data-wt-lane="2"/);
  assert.match(html, /--lanec:#[0-9a-f]{6};/i);
  assert.doesNotMatch(
    WV.html({ id: 'b', type: 'name', lane: 1, x: 0, y: 0, w: 100, h: 40 }, { ...l, widgetTheme: '' }, 'Kim'),
    /class="[^"]*wt|data-wt|--panel:/
  );
  // a lane stripe ends its style without a ; the theme's lane colour must still be a declaration of its own
  const striped = WV.html(
    { id: 'c', type: 'name', lane: 0, x: 0, y: 0, w: 100, h: 40 },
    { ...l, laneColorStyle: 'side', laneColors: [{ bg: '#ff0000' }] },
    'Kim'
  );
  const style = /style="([^"]*)"/.exec(striped)![1];
  assert.match(style, /(^|;)--lanec:#[0-9a-f]{6};/i, style);
  assert.match(style, /--lane-size:[\d.]+cqw;/, 'the stripe is there and ends before the lane colour');
  assert.doesNotMatch(style, /cqw--lanec/);
  // (2026-12) a row cell takes the theme the Leaderboard Editor previews it in, as the live rows take the leaderboard's; none without one
  assert.match(
    WV.html({ id: 'd', type: 'name', lane: 0, x: 0, y: 0, w: 100, h: 40 }, l, 'Kim', { row: true }),
    /class="lw[^"]* wt wt-nightrace/
  );
  assert.doesNotMatch(
    WV.html({ id: 'e', type: 'name', lane: 0, x: 0, y: 0, w: 100, h: 40 }, { ...l, widgetTheme: '' }, 'Kim', { row: true }),
    /class="[^"]*wt|data-wt|--panel:/,
    'a row cell without a theme is not themed'
  );
});

test('after a paint the leader and the fastest Best lap are marked', () => {
  const nodes = [
    node('position', '1'),
    node('position', '2'),
    node('bestlap', '1.020'),
    node('bestlap', '0.988'),
    node('bestlap', '1:02.100'),
    node('bestlap', '–')
  ];
  WT.decorate(nodes);
  assert.equal(nodes[0].el.dataset.wtP, '1');
  assert.equal(nodes[1].el.dataset.wtP, '2');
  assert.deepEqual(
    nodes.slice(2).map(n => n.el.dataset.wtFast),
    [undefined, '1', undefined, undefined]
  );
  nodes[3].val.textContent = '1.500';
  WT.decorate(nodes);
  assert.deepEqual(
    nodes.slice(2).map(n => n.el.dataset.wtFast),
    ['1', undefined, undefined, undefined],
    'the mark moves with the fastest lap'
  );
  // the fastest of all Best lap widgets: a faster one on a Classic widget means no themed one is purple
  const mixed = [node('bestlap', '0.950', false), node('bestlap', '0.988')];
  WT.decorate(mixed);
  assert.equal(mixed[1].el.dataset.wtFast, undefined);
  const classic = [node('position', '1', false)];
  WT.decorate(classic);
  assert.equal(classic[0].el.dataset.wtP, undefined, 'a Classic widget is left alone');
  assert.equal(WT.seconds('1:02.345'), 62.345);
  assert(Number.isNaN(WT.seconds('Leader')));
});

test('LEADER is only on the Gap widget of the leader once it has a lap (every gap is empty before the first lap)', () => {
  const cars = [{ laps: [] as unknown[] }, { laps: [1] }];
  const gap = (lane: number) => ({ ...node('gap', ''), w: { type: 'gap', lane } });
  const nodes = [gap(0), gap(1)];
  const S = { carByLane: (lane: number) => cars[lane], rowOf: (c: { laps: unknown[] }) => ({ pos: c === cars[0] ? 1 : 2 }) };
  WT.decorate(nodes, S);
  assert.deepEqual(
    nodes.map(n => n.el.dataset.wtLead),
    [undefined, undefined],
    'the leader without a lap yet'
  );
  cars[0].laps.push(1);
  WT.decorate(nodes, S);
  assert.deepEqual(
    nodes.map(n => n.el.dataset.wtLead),
    ['1', undefined]
  );
  WT.decorate(nodes);
  assert.deepEqual(
    nodes.map(n => n.el.dataset.wtLead),
    [undefined, undefined],
    'without a race frame nobody leads'
  );
});

test('Slant: any widget can have a slanted side at an angle; without its own, a theme can slant some kinds', () => {
  const plain = { type: 'name', w: 200, h: 50 },
    endurance = { widgetTheme: 'endurance' };
  assert.equal(WT.slantOf(plain, {}), '', 'no slant by default');
  assert.equal(WT.slantOf({ ...plain, slant: 'right' }, {}), 'right', 'also on a Classic widget');
  assert.equal(WT.classOf({ ...plain, slant: 'right' }, {}), ' wt-slant-right');
  assert.equal(WT.slantOf({ type: 'position', w: 60, h: 43 }, endurance), 'left', "Endurance's position");
  assert.equal(WT.slantOf({ type: 'gap', w: 115, h: 43 }, endurance), 'right');
  assert.equal(WT.slantOf({ type: 'info', w: 330, h: 60 }, endurance), '', 'the race info is made of tiles now: straight');
  assert.equal(WT.slantOf({ type: 'position', w: 60, h: 43, slant: 'none' }, endurance), '', 'None wins over the theme');
  assert.equal(WT.slantOf({ type: 'position', w: 60, h: 43, slant: 'oblique' }, endurance), 'left', 'an unknown slant takes the theme');
  assert.equal(WT.angleOf({}), 12);
  assert.equal(WT.angleOf({ slantAngle: '90' }), 40);
  assert.equal(WT.angleOf({ slantAngle: 1 }), 3);
  // tan(12°) x 50/200 = 5.31% of the width; a steeper angle or a taller widget comes in further
  assert.equal(WT.slantShare(plain), 5.31);
  assert(WT.slantShare({ ...plain, slantAngle: 30 }) > WT.slantShare(plain));
  assert.match(WT.styleText({ ...plain, slant: 'left' }, {}), /;--wt-slant:5\.31%;/);
  assert.equal(WT.styleText(plain, {}), '');
});

test('apply() keeps a mounted widget up to date: a resize changes the slant, no theme and no slant clear it', () => {
  const props = new Map<string, string>();
  const el = {
    dataset: {} as Record<string, string | undefined>,
    style: { setProperty: (k: string, v: string) => props.set(k, v), removeProperty: (k: string) => props.delete(k) }
  };
  const w = { type: 'name', lane: 0, w: 200, h: 50, slant: 'left' },
    l = { widgetTheme: 'endurance' };
  WT.apply(el, w, l);
  assert.equal(props.get('--wt-slant'), '5.31%');
  assert.equal(el.dataset.wtK, 'name');
  assert(props.has('--lanec'));
  w.h = 100; // (taller: the same angle comes in twice as far)
  WT.apply(el, w, l);
  assert.equal(props.get('--wt-slant'), '10.63%');
  WT.apply(el, { ...w, slant: 'none' }, {});
  assert(!props.has('--wt-slant') && !props.has('--lanec') && el.dataset.wtK === undefined);
  assert.equal(WT.angleOf({ slantAngle: null }), 12, 'no angle is the standard one');
});

test("a theme's colours are tokens per part; the dropped Lane Colour widget (it shows the car roundel) takes the panel of a row", () => {
  const e = { widgetTheme: 'endurance' };
  assert.equal(WT.tokens({ type: 'clock' }, e).panel, '#16304f');
  assert.equal(WT.tokens({ type: 'textrace' }, e).panel, '#0c1a2e', 'a column name');
  assert.equal(WT.tokens({ type: 'textrace', lane: 0 }, e).panel, '#f3f5f8', 'a text in a lane row');
  assert.equal(WT.tokens({ type: 'gap', lane: 0 }, e).ink, '#c0262d');
  const red = { laneColors: [{ bg: '#e5484d' }] };
  for (const [theme, ink] of [
    ['endurance', '#1d2b40'],
    ['nightrace', '#e9f6ff'],
    ['heritage', '#1d2a44']
  ])
    for (const type of ['gap', 'lap'])
      assert.equal(
        WT.tokens({ type, lane: 0 }, { widgetTheme: theme, ...red }).ink,
        ink,
        `${theme}: a ${type} on its lane colour is readable`
      );
  assert.equal(
    WT.tokens({ type: 'gap', lane: 0 }, { ...e, ...red, laneColorStyle: 'side' }).ink,
    '#c0262d',
    'on the surface of the theme it keeps its red'
  );
  assert.equal(WT.tokens({ type: 'lanecolor', lane: 0 }, { ...e, laneColors: [{ bg: '#00ff00' }] }).panel, '#f3f5f8');
  assert.equal(WT.tokens({ type: 'clock' }, {}), null, 'Classic has none');
  const night = WT.tokens({ type: 'laptime', lane: 1 }, { widgetTheme: 'nightrace' });
  assert.equal(night.panelHex, '#141830', 'a see-through surface has a plain colour for the automatic text colour');
  assert.equal(night.page, '#07060d');
  assert.deepEqual(
    WT.extrasOf({ type: 'name', lane: 0, themeExtras: { trail: false } }, { widgetTheme: 'nightrace' })
      .filter((x: { from: string }) => !x.from)
      .map((x: { key: string; on: boolean }) => [x.key, x.on]),
    [
      ['cut', true],
      ['tubes', true],
      ['glow', true]
    ],
    'the light trail is an Effect now; the neon HUD on glass (2026-12) has cut corners and the neon edge'
  );
});

test('Effects: any widget, in any theme, can have a Light trail, a Lane wash and Outlined text, each at its own strength', () => {
  const night = { widgetTheme: 'nightrace' };
  // Night Race: the lane wash on names (the HUD on glass, 2026-12: no light trail); the position is a neon diamond, not an outline
  assert.match(WT.classOf({ type: 'name', lane: 0 }, night), / wfx-wash$/);
  assert.doesNotMatch(WT.classOf({ type: 'name', lane: 0 }, night), /wfx-trail/);
  assert.doesNotMatch(WT.classOf({ type: 'position', lane: 0 }, night), /wfx-outline/);
  assert.match(WT.classOf({ type: 'position', lane: 0 }, night), /wt-x-diamond/);
  assert.doesNotMatch(WT.classOf({ type: 'laptime', lane: 0 }, night), /wfx/);
  // a Night Race trail switched off before this was an Effect stays off, with its wash; a glow switched off takes the outline
  assert.doesNotMatch(WT.classOf({ type: 'name', lane: 0, themeExtras: { trail: false } }, night), /wfx/);
  assert.doesNotMatch(WT.classOf({ type: 'position', lane: 0, themeExtras: { glow: false } }, night), /wfx/);
  // the widget's own switch wins, both ways
  assert.doesNotMatch(WT.classOf({ type: 'name', lane: 0, effects: { wash: false } }, night), /wfx/);
  assert.match(WT.classOf({ type: 'name', lane: 0, effects: { trail: true } }, night), / wfx-trail wfx-wash$/);
  const w = {
    type: 'laptime',
    lane: 1,
    effects: {
      trail: true,
      trailStrength: 90,
      trailLength: 'short',
      wash: true,
      washFrom: 'right',
      washReach: 'full',
      outline: true,
      outlineStrength: 5
    }
  };
  assert.equal(WT.classOf(w, {}), ' wfx-trail wfx-wash wfx-outline', 'also on a Classic widget');
  assert.deepEqual(WT.effectsOf(w, {}), {
    trail: true,
    trailStrength: 90,
    trailLength: 'short',
    wash: true,
    washStrength: 60,
    washFrom: 'right',
    washReach: 'full',
    outline: true,
    outlineStrength: 10
  });
  const style = WT.styleText(w, { laneColors: [{ bg: '#ff0000' }, { bg: '#00ff00' }] });
  assert.match(style, /;--lanec:#00ff00;/, 'a Classic widget with an effect gets its lane colour');
  assert.match(
    style,
    /;--wfx-trail-s:0\.9;;--wfx-trail-end:55%;;--wfx-wash-s:0\.6;;--wfx-wash-dir:270deg;;--wfx-wash-reach:100%;;--wfx-outline-s:0\.1;/
  );
  assert.doesNotMatch(
    WT.styleText({ type: 'laptime', lane: 1 }, { laneColors: [{}, { bg: '#00ff00' }] }),
    /--lanec|--wfx/,
    'nothing without an effect'
  );
  // odd values fall back
  assert.deepEqual(
    (({ trailLength, washFrom, washReach }) => [trailLength, washFrom, washReach])(
      WT.effectsOf({ type: 'name', effects: { trailLength: 'x', washFrom: 1, washReach: null } }, {})
    ),
    ['long', 'left', 'half']
  );
  assert.equal(WT.classOf({ type: 'name', effects: { trail: 'yes' } }, {}), '', 'only true switches an effect on');
  assert.deepEqual(
    WT.extrasOf({ type: 'position', lane: 0 }, night)
      .filter((x: { from: string }) => !x.from)
      .map((x: { key: string }) => x.key),
    ['cut', 'tubes', 'diamond', 'glow'],
    'a position (2026-12, the neon HUD on glass): cut corners, the neon edge, the diamond and the glow'
  );
});

test('Neon glow: any widget, in any theme, can glow its text, border and stripe, each at its own strength', () => {
  const w = { type: 'laptime', lane: 0, glow: { text: true, border: true, textStrength: 30, borderStrength: 90 } };
  assert.deepEqual(WT.glowOf(w), { text: true, border: true, stripe: false, textStrength: 30, borderStrength: 90, stripeStrength: 60 });
  assert.equal(WT.classOf(w, {}), ' wg-text wg-border', 'also on a Classic widget');
  assert.match(WT.classOf(w, { widgetTheme: 'heritage' }), / wt wt-heritage wt-x-frame wt-x-sheet wt-x-typewriter wg-text wg-border$/);
  assert.match(WT.styleText(w, {}), /;--wg-text-s:0\.3;;--wg-border-s:0\.9;/);
  assert.doesNotMatch(WT.styleText(w, {}), /--wg-stripe-s/, 'only the parts that glow');
  assert.equal(WT.glowOf({ glow: { stripe: true, stripeStrength: 500 } }).stripeStrength, 100);
  assert.equal(WT.glowOf({ glow: { stripe: true } }).stripeStrength, 60, 'the standard strength');
  assert.equal(WT.glowOf({ glow: { text: true, strength: 40 } }).textStrength, 40, 'a shared strength of before is the fallback');
  assert.equal(WT.glowOn({ glow: { textStrength: 50 } }), false, 'a strength alone does not glow');
  assert.equal(WT.classOf({ type: 'laptime', glow: { text: 'yes' } }, {}), '', 'only true switches a part on');
});

test("a widget with a look of its own (its own or the lane's surface, see-through, its own text colour) is marked, so the theme's touches stand back", () => {
  const e = { widgetTheme: 'endurance' };
  assert.equal(WT.ownLook({ type: 'position', lane: 0 }, e), false, "the theme's own surface");
  assert.equal(WT.ownLook({ type: 'position', lane: 0, appearance: { fill: 'none' } }, e), true, 'Fill none');
  assert.equal(WT.ownLook({ type: 'position', lane: 0, appearance: { surfaceOpacity: 20 } }, e), true, 'a low opacity');
  assert.equal(
    WT.ownLook({ type: 'position', lane: 0, appearance: { source: 'custom', baseColor: '#ff0000' } }, e),
    true,
    'its own colour'
  );
  assert.equal(WT.ownLook({ type: 'position', lane: 0, textColor: '#00ff00' }, e), true, 'its own text colour');
  assert.equal(WT.ownLook({ type: 'position', lane: 0, transparency: 80 }, e), true, 'Transparency');
  assert.equal(WT.ownLook({ type: 'position', lane: 0, appearance: { fill: 'none' } }, {}), false, 'Classic: nothing to stand back from');
});
