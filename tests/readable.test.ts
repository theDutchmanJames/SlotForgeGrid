// (1.1.5) What can be read on the background that is really drawn (frame.ts surfaceOf, readableOn, stateInks, readable), and the faults the
// widget gallery showed: titles on a coloured widget, the state colours of the timing hardware's widgets on a light theme.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const F = require('../renderer/frame.js'),
  W = require('../renderer/widgets.js'),
  P = require('../renderer/widgetpreview.js'),
  T = require('../renderer/timing.js');
const css = (f: string) => fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8');

test('the surface: what is behind shows through, a gradient counts as the mean of its stops, nothing known is nothing', () => {
  const layer = (color: string, image = 'none') => ({ color, image });
  assert.equal(F.surfaceOf([layer('rgb(255, 0, 0)')]), '#ff0000');
  assert.equal(F.surfaceOf([layer('rgba(255, 255, 255, 0.5)'), layer('rgb(0, 0, 0)')]), '#808080');
  assert.equal(F.surfaceOf([layer('rgba(0, 0, 0, 0)'), layer('rgb(18, 52, 86)')]), '#123456');
  assert.equal(F.surfaceOf([layer('color(srgb 1 1 1 / 0.5)'), layer('rgb(0, 0, 0)')]), '#808080');
  assert.equal(F.surfaceOf([layer('rgb(0, 0, 0)', 'linear-gradient(90deg, rgb(255, 0, 0), rgb(0, 0, 255))')]), '#800080');
  assert.equal(F.surfaceOf([layer('rgb(1, 2, 3)', 'url("a.png")')]), '#010203');
  assert.equal(F.surfaceOf([layer('rgba(0, 0, 0, 0)')]), '');
});

test('the state colours: as they are on the dark themes, dark enough on the light ones, and readable on every car colour', () => {
  const base: Record<string, string> = { ...Object.fromEntries(F.stateInks('#000000')) };
  for (const dark of ['#202832', '#15151e', '#0b0a16']) assert.deepEqual(Object.fromEntries(F.stateInks(dark)), base, dark);
  const tinted = (c: string, on: string) =>
    F.surfaceOf([
      { color: `rgba(${[1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)).join(', ')}, 0.2)`, image: '' },
      { color: `rgb(${[1, 3, 5].map(i => parseInt(on.slice(i, i + 2), 16)).join(', ')})`, image: '' }
    ]);
  for (const light of ['#f3f5f8', '#fbf7ee', '#ffffff'])
    for (const [k, c] of F.stateInks(light)) {
      const need = k.endsWith('-l') ? 3 : 4.5;
      assert.ok(F.contrast(c, light) >= need, `${k} ${c} on ${light}`);
      if (need > 3) assert.ok(F.contrast(c, tinted(base[k], light)) >= need - 0.05, `${k} on its chip`);
    }
  for (let lane = 0; lane < 20; lane++) {
    const on = F.laneColour({ lane }, {});
    for (const [k, c] of F.stateInks(on)) assert.ok(F.contrast(c, on) >= (k.endsWith('-l') ? 3 : 4), `${k} on car ${lane + 1}`);
  }
});

test('a title keeps its own colour where it reads, and else goes as far as it takes', () => {
  assert.equal(F.readableOn('#5b6b82', '#f3f5f8', 3), '#5b6b82');
  for (const [title, on] of [
    ['#5b6b82', '#7b3fe4'],
    ['#5b6b82', '#e03131'],
    ['#6f6350', '#e03131'],
    ['#5b6b82', '#1f3d66']
  ]) {
    const c = F.readableOn(title, on, 3);
    assert.notEqual(c, title);
    assert.ok(F.contrast(c, on) >= 3 && F.contrast(c, on) < 3.8, `${title} on ${on}: ${c}`);
  }
  // (the value is white: the title goes lighter too, although darker would be nearer)
  const up = F.readableOn('#5b6b82', '#e03131', 3.2, 0, '#ffffff');
  assert.ok(F.contrast(up, '#000000') > F.contrast('#e03131', '#000000') && F.contrast(up, '#e03131') >= 3.2);
});

test('the depth of a frame drawn as inset lines: the deepest line, no glow, no stripe along a side', () => {
  assert.equal(
    F.frameDepth('rgb(1, 2, 3) 0px 0px 0px 4.8px inset, rgb(4, 5, 6) 0px 0px 0px 7.296px inset, rgb(1, 2, 3) 0px 0px 0px 9.6px inset'),
    9.6
  );
  assert.equal(
    F.frameDepth('rgb(1, 2, 3) 11px 0px 0px 0px inset, rgba(0, 0, 0, 0.2) 0px 0px 20px 2px inset, rgb(1, 2, 3) 0px 0px 0px 5px'),
    0
  );
  assert.equal(F.frameDepth('none'), 0);
});

test('every state of the chips and figures takes its colour from the surface', () => {
  const s = css('styles.css');
  for (const rule of [
    '.oxw-chip.on',
    '.oxw-chip.lim',
    '.oxw-chip.ctl',
    '.oxw-chip.slow',
    '.oxw-chip.send',
    '.oxw-push.on',
    '.ccw-c.lim .ccw-big',
    '.ccw-c.stop .ccw-big',
    '.thw-c.zero .thw-big'
  ])
    assert.match(s.slice(s.indexOf(rule + '{')).split('}')[0], /color:var\(--st-/, rule);
  // (a widest size in em is too narrow for a long line at every text size: the Speed Limit drew tiny)
  assert.doesNotMatch(s, /\.(ccw|thw)-c\{[^}]*max-width:[\d.]+em/);
});

test('You vs the Ghost has a title as the others have; the Jump Start says it once; the class leader is a Leader', () => {
  assert.equal(W.titleOf({ type: 'ghostdelta', lane: 2 }), 'Car 3 vs ghost');
  assert.equal(W.titleOf({ type: 'ghostdelta', lane: 2, title: 'My own' }), 'My own');
  assert.doesNotMatch(css('ghostview.ts'), /yd-title/);
  assert.match(css('styles.css'), /\.lw>\.lw-title~\.lw-val \.cuw-name0\{display:none\}/);
  const w = { ...W.newWidget('classgap', 0, 0, 0) };
  assert.equal(T.content(w, P.state(w)).html, 'Leader');
});

test('Race Overview: up to 6 : 1 the race has a line of its own; Head to Head: the mark after a Heritage name has room for its slant', () => {
  const s = css('allinone.css');
  assert.match(s, /@container \(max-aspect-ratio:6\/1\)\{[\s\S]{0,400}"flag race race" "flag count people" "flag line line"/);
  assert.match(s, /wt-heritage \.aio-who>strong::after\{[^}]*margin-right:/);
});

test('a delta widget: the title ends before the badge beside the value, not before one below it', () => {
  const V = require('../renderer/widgetview.js'),
    g = globalThis as unknown as Record<string, unknown>,
    before = g.Delta;
  try {
    g.Delta = { fit() {} };
    const draw = (badge: unknown) => {
      const title = { offsetLeft: 8, style: { maxWidth: 'calc(100% - 16px)' } };
      V.adapters.delta({
        w: {},
        el: { classList: { toggle() {} }, querySelector: () => title },
        val: { offsetLeft: 4, querySelector: () => badge }
      });
      return title.style.maxWidth;
    };
    assert.equal(draw({ offsetLeft: 120 }), '110px');
    assert.equal(draw(null), 'calc(100% - 16px)');
  } finally {
    g.Delta = before;
  }
});

test('Fuel Level beside its value: the bar has the whole height, a theme bar keeps clear of a slant, and a figure too small to read is too small', () => {
  const s = css('styles.css');
  assert.match(
    s,
    /\.fuel-gauge:is\(\[data-fuel-placement=before\],\[data-fuel-placement=after\]\):not\(\.fg-vertical\)>\.fg-meter-space\{align-self:stretch\}/
  );
  // (laid over the widget it did not see the padding that keeps a value clear of a slanted side)
  assert.match(s, /\n\.fz\{position:relative;width:100%;height:100%;/);
  assert.match(css('frame.ts'), /:scope > \.fz > \.fz-pct[\s\S]{0,160}>= supportMin/);
});
