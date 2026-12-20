// The settings of a widget in folders with subfolders (renderer/widgetpanel.ts): every option has its place, a setting shows only when it
// counts, the dot and Back to standard follow the widget's own settings.
const assert = require('assert/strict');
const g = globalThis as any; // any: the page's modules, by name
g.Frame = require('../renderer/frame');
g.Widgets = require('../renderer/widgets');
g.AllInOne = require('../renderer/allinone');
g.WidgetThemes = require('../renderer/widgetthemes');
g.WidgetDesign = require('../renderer/widgetdesign');
g.WidgetFonts = require('../renderer/widgetfonts');
g.WidgetSettings = require('../renderer/widgetsettings');
const P = require('../renderer/widgetpanel');

const layout = (o = {}) => ({ name: 'L', ratioW: 16, ratioH: 9, widgets: [], laneColors: [], ...o }) as any;
const make = (type: string, opt = {}, lane: number | null = 0) => {
  const w = g.Widgets.newWidget(type, lane, 0, 0);
  w.opt = { ...w.opt, ...opt };
  return w;
};
const items = (w: any) =>
  (g.Widgets.def(w.type).options || []).map((o: any) => ({
    key: o.key,
    type: o.type,
    label: String(o.label || ''),
    html: `<label>${o.label}</label><input data-opt="${o.key}">`
  }));
const pieces = {
  ...Object.fromEntries(
    ['title', 'titleAlign', 'showTitle', 'italic', 'align', 'theme', 'touches', 'borrowed', 'slant', 'angle', 'laneStyle', 'fx'].map(k => [k, `<i>${k}</i>`])
  ),
  glow: { text: '<i>gt</i>', border: '<i>gb</i>', stripe: '<i>gs</i>' },
  slanted: false
};
const names = (xs: { name: string }[]) => xs.map(x => x.name);

// every subject names options that exist, and no option is ever lost
for (const d of g.Widgets.REGISTRY) {
  const keys = new Set((d.options || []).map((o: any) => o.key));
  for (const [, main, more = ''] of P.SUBJECTS[d.type] || [])
    for (const k of `${main} ${more}`.split(' '))
      if (k && k[0] !== '@' && !['showName', 'holdSeconds', 'measure', 'compare', 'targetLane', 'leftShows', 'showsystems'].includes(k))
        assert.ok(keys.has(k), `${d.type}: ${k} is an option`);
  const w = make(d.type, { pair: 'lanes', columns: 3, mode: d.type === 'fuel' ? 'images' : undefined }),
    c = P.content(d.type, items(w), w.opt, { '@iconSize': '' }),
    html = c.quick + c.subs.map((s: any) => s.main + (s.more || '')).join('');
  for (const o of d.options || [])
    if (o.type !== 'note' && !/^(lights|lightcol)_/.test(o.key)) assert.ok(html.includes(`data-opt="${o.key}"`), `${d.type}: ${o.key} has a place`);
}

// the subjects and what they say
{
  const w = make('fuel'),
    c = P.content('fuel', items(w), w.opt);
  assert.deepEqual(names(c.subs), ['Bar', 'Figure', 'Warnings']);
  assert.equal(c.subs[2].state, '25% and 10%');
  assert.ok(c.subs[2].main.includes('title="Warning colour below (% of tank)">Low below (%)'), 'the full name stays as the tooltip');
  const z = P.content('clock', items(make('clock', {}, null)), {});
  assert.equal(z.subs.length, 0, 'a widget with a few options shows them directly');
}

// (SlotForge Grid) the sector cards: the car they follow; the leaderboard: the car number and the columns of the timing hardware
{
  for (const type of ['aiosectors', 'aiobestsectors']) {
    const own = P.content(type, items(make(type)), make(type).opt).subs.find((x: any) => x.name === 'Which car'),
      lead = make(type, { follow: 'leader' }),
      led = P.content(type, items(lead), lead.opt).subs.find((x: any) => x.name === 'Which car');
    assert.ok(own.main.includes('data-opt="follow"') && own.main.includes('data-opt="sectorwho"'), type);
    assert.deepEqual([own.state, led.state], ['Its own car', 'The race leader']);
    assert.ok(own.keys.includes('opt.follow'));
    assert.equal(P.isOwn(lead, 'opt.follow', layout()), true);
    P.reset(lead, ['opt.follow']);
    assert.equal(lead.opt.follow, undefined, 'Back to standard: its own car');
  }
  const b = make('leaderboard', {}, null),
    subs = P.content('leaderboard', items(b), b.opt).subs;
  assert.ok(subs.find((x: any) => x.name === 'Driver').main.includes('data-opt="colCar"'));
  const hw = subs.find((x: any) => x.name === 'From the timing hardware');
  assert.equal(hw.state, 'None');
  assert.equal((hw.main.match(/data-opt="dev/g) || []).length, 8, 'every device column');
  // every kind of Grid's own has its settings in the folder, named as what you see
  for (const type of ['ghostcar', 'ghostfield', 'speedlimits', 'throttles', 'cufuel', 'sector', 'bestsector']) {
    const w = make(type),
      c = P.content(type, items(w), w.opt);
    for (const o of g.Widgets.def(type).options) assert.ok(c.quick.includes(`data-opt="${o.key}"`), `${type}: ${o.key}`);
  }
  assert.equal(P.nameOf('ghostcar', 'car'), 'Car');
  const text = JSON.stringify([P.NAMES, P.SUBJECTS]) + JSON.stringify(P.shared([make('lap')], layout(), pieces));
  assert.doesNotMatch(text.replace(/"find":"[^"]*"/g, ''), /\b[Ll]ane (number|colour)|the lane/, 'a car is called a car');
}

// a picture set draws pictures whatever Show says: it can always be chosen and taken off
for (const opt of [{}, { imageSet: 's1' }, { mode: 'number' }, { mode: 'images' }]) {
  const w = make('fuel', opt),
    c = P.content('fuel', items(w), w.opt);
  assert.ok(c.subs.some((x: any) => (x.main + (x.more || '')).includes('data-opt="imageSet"')), JSON.stringify(opt));
}
// what stands directly in a folder has its way back too
{
  const w = make('avatar');
  w.typography = { iconSize: 90 };
  const c = P.content('avatar', items(w), w.opt, { '@iconSize': '<input>' });
  const html = P.folder('opts', '', c, [w], layout(), { folder: () => true, sub: () => false, more: () => false });
  assert.match(html, /ws-quick[^]*data-keys="[^"]*typography.iconSize/);
  P.reset(w, ['typography.iconSize']);
  assert.equal(w.typography, undefined);
}

// what counts for this widget
{
  const lane = P.shared([make('lap')], layout(), pieces),
    race = P.shared([make('fastlap', {}, null)], layout(), pieces),
    board = P.shared([make('leaderboard', {}, null)], layout(), pieces);
  const stripe = (s: any) => s.look.subs.find((x: any) => x.name === 'Stripe').main;
  assert.ok(stripe(lane).includes('value="lane"') && !stripe(race).includes('value="lane"'), 'no lane colour without a lane');
  assert.ok(names(lane.states.subs).includes('Flash at every lap') && !names(race.states.subs).includes('Flash at every lap'));
  assert.ok(names(board.states.subs).includes('Flash at every lap') && names(board.states.subs).includes('Lap time colours'));
  assert.ok(!names(lane.states.subs).includes('Lap time colours') && names(P.shared([make('sector')], layout(), pieces).states.subs).includes('Lap time colours'));
  assert.ok(!names(board.text.subs).includes('Size'), 'the leaderboard sizes its own text');
  const off = make('lap');
  off.showTitle = false;
  const title = P.shared([off], layout(), pieces).text.subs[0];
  assert.equal(title.state, 'Off');
  assert.ok(!title.main.includes('<i>title</i>') && !title.more);
  const two = P.shared([make('lap'), { ...make('lap'), appearance: { border: 'none' } }], layout(), pieces);
  assert.equal(two.look.subs.find((x: any) => x.name === 'Border').state, 'Different');
}

// its own, and back to standard
{
  const L = layout({ widgetAppearance: { borderWidth: 5 } }),
    w = make('tyrelife', { look: 'ring' });
  w.appearance = { borderWidth: 5, fill: 'gradient' };
  w.textSize = 40;
  w.glow = { text: true };
  assert.equal(P.isOwn(w, 'appearance.borderWidth', L), false, 'as the layout has it');
  assert.equal(P.isOwn(w, 'appearance.fill', L), true);
  assert.equal(P.isOwn(w, 'opt.barStyle', L), false, 'as a new widget has it');
  assert.equal(P.isOwn(w, 'opt.look', L), true);
  P.reset(w, ['appearance.fill', 'opt.look', 'opt.barStyle', 'textSize', 'glow', 'effects.trail']);
  assert.deepEqual([w.appearance, w.opt, w.textSize, w.glow], [{ borderWidth: 5 }, { barStyle: 'original' }, '', undefined]);
  for (const d of g.Widgets.REGISTRY) {
    const fresh = make(d.type, {}, d.perLane ? 0 : null),
      s = P.shared([fresh], layout(), pieces);
    for (const f of Object.values(s) as any[])
      for (const x of f.subs) for (const k of x.keys || []) assert.equal(P.isOwn(fresh, k, layout()), false, `${d.type}: a new widget has no dot (${k})`);
  }
}

// the HTML: one open at a time is the editor's; here: the open one, the dot, More settings and Back to standard
{
  const w = make('lap');
  w.appearance = { border: 'none' };
  const html = P.folder('frame', '<b>Look</b>', { subs: [{ name: 'Border', main: 'M', more: '<select></select><button></button>', keys: ['appearance.border'], find: 'Old Name' }] }, [w], layout(), {
    folder: () => true,
    sub: () => true,
    more: () => false
  });
  assert.match(html, /<details class="sidegroup sg-subs" data-side="frame" open>/);
  assert.match(html, /data-sub="frame\|Border" data-find="old name" open>/);
  assert.match(html, /More settings \(2\)/);
  assert.match(html, /data-ws-action="sub-reset" data-keys="appearance.border"/);
  assert.equal(P.folder('x', '', { subs: [{ name: 'Empty', main: '' }] }, [w], layout(), { folder: () => true, sub: () => true, more: () => true }), '');
}
console.log('widgetpanel: ok');
