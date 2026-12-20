// (2026-12) The widget themes made their own: Night Race neon glass, Heritage the official programme, Endurance's clock, stints and tags, and
// Grand Prix TV's styling cues. The widgets they brought (Gap Line, Endurance Clock, Stint Timeline) work in every theme; the touches and the
// marks the themes read (the leader's row, the pit state, the class colour, the place-change flash, the stopwatch's seconds) are tested here.
const assert = require('assert/strict');
const W = require('../renderer/widgets'),
  P = require('../renderer/widgetpreview'),
  T = require('../renderer/timing'),
  WT = require('../renderer/widgetthemes');
let checks = 0;
const ok = (name: string, cond: unknown) => {
  assert.ok(cond, name);
  checks++;
  console.log('ok   ' + name);
};
const run = (type: string, opt: Record<string, unknown> = {}, setup: Record<string, unknown> | null = null) => {
  const base = W.newWidget(type, 0, 0, 0),
    w = { ...base, opt: { ...(base.opt || {}), ...opt } },
    S = P.state(w);
  if (setup) S.setup = { ...S.setup, ...setup };
  return T.content(w, S).html as string;
};
const keys = (type: string, theme: string, extra: Record<string, unknown> = {}) =>
  WT.extrasOf({ type, lane: 0, ...extra }, { widgetTheme: theme })
    .filter((x: { on: boolean }) => x.on)
    .map((x: { key: string }) => x.key);

// ---- the new widgets, in the right folders
ok('Gap Line, Endurance Clock and Stint Timeline are widgets for the whole race', ['gapline', 'enduroclock', 'stints'].every(t => W.def(t) && !W.def(t).perLane));
ok('...in Position and Progress, Race, Team and Swaps', W.def('gapline').group === 'Position and Progress' && W.def('enduroclock').group === 'Race' && W.def('stints').group === 'Team and Swaps');

// ---- the Gap Line
const gl = run('gapline');
ok('the Gap Line places every car on the line, the leader first and marked', /^<span class="gpl"><i class="gpl-line"><\/i><span class="gpl-d gpl-lead" style="left:3%/.test(gl) && (gl.match(/class="gpl-d/g) || []).length === 8);
ok('...two cars close together are a battle, with their gap', /class="gpl-b"[^>]*><small>\d+\.\d{3}<\/small>/.test(gl));
ok('...no battles when the setting is 0', !/gpl-b/.test(run('gapline', { battle: 0 })));
ok('...the names can be codes', /<b>[A-Z0-9]{1,3}<\/b>/.test(run('gapline', { code: true })));

// ---- the Endurance Clock
ok('the Endurance Clock of a race of three hours: HOUR n OF 3, the time left and the day-to-night bar', />Time left<\/small><b>[23]:\d\d:\d\d<.*>Hour<\/small><b>1<i>\/ 3<.*aio-dn/.test(run('enduroclock', {}, { sessionType: 'race', raceBy: 'time', duration: 180 })));
ok('...an hour or less: the minute', />Minute<\/small><b>\d+<i>\/ 60</.test(run('enduroclock', {}, { sessionType: 'race', raceBy: 'time', duration: 60 })));
ok('...without the bar when it is switched off', !/aio-dn/.test(run('enduroclock', { daynight: false }, { sessionType: 'race', raceBy: 'time', duration: 180 })));
ok('...a race over laps: the lap of the race', />Lap<\/small><b>\d+<i>\/ \d+</.test(run('enduroclock', {}, { sessionType: 'race', raceBy: 'laps', laps: 40 })));

// ---- the Stint Timeline
const st = run('stints');
ok('the Stint Timeline shows each team, the driver at the wheel marked, and who is next', /<b>(<span>)?Team /.test(st) && /aio-tl-now/.test(st) && /aio-tl-rest[^>]*><b>\w/.test(st));
ok('...without who is next when that is switched off', !/aio-tl-rest[^>]*><b>/.test(run('stints', { next: false })));

// ---- the touches of the themes
ok('Night Race (the neon HUD on glass): cut corners, the neon edge, the diamond, glow on a position', keys('position', 'nightrace').join() === 'cut,tubes,diamond,glow');
ok('Heritage: the printed sheet and the typewriter figures on every widget, the pennant on the race info, the enamel lights (the stopwatch is gone)', keys('lastlap', 'heritage').join() === 'frame,sheet,typewriter' && keys('info', 'heritage').includes('pennant') && !keys('clock', 'heritage').includes('stopwatch') && keys('lights', 'heritage').includes('enamel'));
ok('Endurance: the pit tags on a name; the door-number plate is off to begin with', keys('name', 'endurance').join() === 'italic,plate,tags' && keys('name', 'endurance', { themeExtras: { door: true } }).includes('door'));
ok('...the class band on the position, off to begin with', !keys('position', 'endurance').includes('classband') && keys('position', 'endurance', { themeExtras: { classband: true } }).includes('classband'));
ok('Grand Prix TV: the logo tile, the banner wipe, the place flash and the glass blur', keys('logo', 'grandprix').includes('logo') && keys('rcbanner', 'grandprix').includes('wipe') && ['flash', 'blur'].every(k => keys('gap', 'grandprix').includes(k)));

// ---- what decorate marks for the themes
const el = () => {
  const data: Record<string, string> = {},
    style: Record<string, string> = {};
  return { dataset: data, classList: { contains: (c: string) => c === 'wt' }, style: { setProperty: (k: string, v: string) => (style[k] = v) }, _style: style };
};
const leader = { laps: [1, 2], blockAt: null, outlap: false, classColor: '#d8a21a' },
  pitted = { laps: [1], blockAt: 1000, outlap: false },
  outlap = { laps: [1], blockAt: null, outlap: true };
const cars = [leader, pitted, outlap];
const S = { carByLane: (l: number) => cars[l] || null, rowOf: (c: unknown) => ({ pos: cars.indexOf(c as never) + 1 }) };
const a = el(),
  b = el(),
  c = el(),
  clock = el();
WT.decorate(
  [
    { w: { type: 'name', lane: 0 }, el: a, val: { textContent: 'Sven' } },
    { w: { type: 'name', lane: 1 }, el: b, val: { textContent: 'Kim' } },
    { w: { type: 'name', lane: 2 }, el: c, val: { textContent: 'Lisa' } },
    { w: { type: 'clock', lane: null }, el: clock, val: { textContent: '02:32.5' } }
  ],
  S
);
ok("the leader's row is marked on every widget of its lane", a.dataset.wtLeadrow === '1' && !b.dataset.wtLeadrow);
ok('...the pit state: in the pits, on the out lap', b.dataset.wtPit === 'in' && c.dataset.wtPit === 'out' && !a.dataset.wtPit);
ok('...the class colour of the car (Multi-Class)', a.dataset.wtClass === '1' && a._style['--wt-class'] === '#d8a21a' && !b.dataset.wtClass);
// the place-change flash: a car that gains a place when it crosses the line flashes up, the one it passed flashes down
const p1 = { laps: [1] },
  p2 = { laps: [1] };
let order = [p1, p2];
const S2 = { carByLane: (l: number) => [p1, p2][l], rowOf: (x: unknown) => ({ pos: order.indexOf(x as never) + 1 }) };
const e1 = el(),
  e2 = el();
const nodes = [
  { w: { type: 'position', lane: 0 }, el: e1, val: { textContent: '1' } },
  { w: { type: 'position', lane: 1 }, el: e2, val: { textContent: '2' } }
];
WT.decorate(nodes, S2);
ok('no flash before anything changed', !e1.dataset.wtFlash && !e2.dataset.wtFlash);
p2.laps.push(2); // (only the car that passes crosses the line: the car it passed flashes at once too)
order = [p2, p1];
WT.decorate(nodes, S2);
ok('...a place gained flashes up, a place lost flashes down', e2.dataset.wtFlash === 'up' && e1.dataset.wtFlash === 'down');

// ---- the start lights, flag and race clock of each theme (2026-12): a widget without a style of its own takes its theme's
ok("each theme's own style: Grand Prix TV the gantry, Endurance the LED beam, Heritage the enamel board, Night Race the neon gate; Classic keeps Original", W.lightStyleIn({}, 'grandprix') === 'gantry' && W.lightStyleIn({}, 'endurance') === 'ledbeam' && W.lightStyleIn({ lightStyle: 'theme' }, 'heritage') === 'enamel' && W.lightStyleIn({}, 'nightrace') === 'neongate' && W.lightStyleIn({}, '') === 'classic' && W.lightStyleIn({ lightStyle: 'theme' }, '') === 'classic');
ok('...a style of its own wins (Endurance can be the scoring board)', W.lightStyleIn({ lightStyle: 'scoreboard' }, 'endurance') === 'scoreboard' && W.lightStyleIn({ lightStyle: 'bar' }, 'grandprix') === 'bar');
ok('...the flags: the race-control chip, the flag on a plate, the painted cloth, the flooded glass; pictures and the old text choice keep theirs', W.flagStyleIn({}, 'grandprix') === 'chip' && W.flagStyleIn({}, 'endurance') === 'band' && W.flagStyleIn({}, 'heritage') === 'cloth' && W.flagStyleIn({}, 'nightrace') === 'flood' && W.flagStyleIn({ imageSet: 'x' }, 'heritage') === 'images' && W.flagStyleIn({ flagShow: 'text' }, 'heritage') === 'text' && W.flagStyleIn({ img_red: 'r.png' }, 'heritage') === 'images' && W.flagStyleIn({ flagStyle: 'theme' }, '') === 'flags' && W.flagChoiceOf({}) === 'theme' && W.flagChoiceOf({ flagStyle: 'leds' }) === 'leds');
ok('...the clocks: the plate, the scoring tile, the scoreboard drums (Heritage can have the enamel plate)', W.clockStyleIn({ type: 'clock', opt: {} }, 'grandprix') === 'gpplate' && W.clockStyleIn({ type: 'clock', opt: {} }, 'endurance') === 'scoring' && W.clockStyleIn({ type: 'clock', opt: {} }, 'heritage') === 'drums' && W.clockStyleIn({ type: 'clock', opt: { style: 'enamel' } }, 'heritage') === 'enamel' && W.clockStyleIn({ type: 'clock', opt: {} }, 'nightrace') === 'trail' && W.clockStyleIn({ type: 'clock', opt: {} }, '') === 'classic');
ok('...and a widget with no theme style is fitted as text (only Digital, Pit Wall and LED board fit as clocks)', W.layoutOfWidget({ type: 'clock', opt: { style: 'drums' } }) !== 'clock' && W.layoutOfWidget({ type: 'clock', opt: { style: 'led' } }) === 'clock');
const beam = W.lightsHtml(3, null, '#d62828', 'ledbeam', '3 / 5');
ok('the LED beam: five panels of 25 LEDs, three lit, only the lights (the widget is the housing)', /slsvg-ledbeam/.test(beam) && (beam.match(/fill="#d62828"/g) || []).length === 3 * 25 && !beam.includes('3 / 5'));
ok('...the scoring board and the enamel board draw five lamps', ['scoreboard', 'enamel'].every(st => W.lightsHtml(5, null, '#2bff6e', st).includes('slsvg-' + st)));
ok('...for 3 s after the start: lights out, green, they are off', /AND AWAY WE GO/.test(W.lightsGoHtml('gantry')) && /GREEN · GO/.test(W.lightsGoHtml('ledbeam')) && /THEY'RE OFF/.test(W.lightsGoHtml('enamel')) && W.lightsGoHtml('classic') === '');
ok('the theme flags say the state and its call', /fl3-chip/.test(W.themeFlagHtml('chip', 'running')) && W.themeFlagHtml('chip', 'running').includes('GREEN') && W.themeFlagHtml('chip', 'yellow', true).includes('SC') && W.themeFlagHtml('band', 'yellow', true).includes('FULL COURSE YELLOW') && W.themeFlagHtml('cloth', 'red').includes('Race stopped') && /fl3-chq/.test(W.themeFlagHtml('chip', 'finished')));
const ck = (style: string, more: Record<string, unknown> = {}) => W.clockHtml({ type: 'clock', opt: { style } }, '04:51.2', 'running', true, more);
ok('the theme clocks: big plain figures, and what they count', /ck-gp/.test(ck('gpplate', { share: 0.5 })) && /width:50%/.test(ck('gpplate', { share: 0.5 })) && /Time left/.test(ck('gpplate')) && /To go/.test(ck('scoring')) && (ck('drums').match(/<i>\d<\/i>/g) || []).length === 5 && /ck-en-r"><b>35<\/b><small>of 40/.test(ck('enamel', { lap: 35, laps: 40 })));

// ---- Night Race (2026-12): the neon gate, the flooded glass, the light trail
const gate = W.lightsHtml(3, null, '#d62828', 'neongate', '3 / 5');
ok('the neon gate: five glass prisms, three flooded with light, only the lights', /slsvg-neongate/.test(gate) && (gate.match(/class="sl on"/g) || []).length === 3 && (gate.match(/class="sl"/g) || []).length === 2 && !gate.includes('3 / 5'));
ok('...and a big GO for 3 s after the start', /slsvg-go/.test(W.lightsGoHtml('neongate')) && />GO</.test(W.lightsGoHtml('neongate')));
const flood = (st: string, sc = false, last = false) => W.themeFlagHtml('flood', st, sc, last);
ok('the flooded glass flag: one big word for each state, its call under it', /fl3-nr" data-st="running"><b>GREEN<\/b><small>Track clear/.test(flood('running')) && /data-st="sc"><b>SAFETY CAR/.test(flood('yellow', true)) && /data-st="yellow"><b>YELLOW/.test(flood('yellow')) && /data-st="red"><b>RED FLAG/.test(flood('red')) && /data-st="last"><b>LAST LAP/.test(flood('running', false, true)) && /data-st="fin"><b>FINISH<\/b><\/span>/.test(flood('finished')) && /data-st="ready"/.test(flood('nonsense')));
{
  // (from SlotForge Timing 2.10.3) the warning of a random yellow flag flashes, twice a second, in the theme styles too
  const at = (now: number, soon: boolean) => {
    const w = { ...W.newWidget('flag', 0, 0, 0), opt: {}, theme: 'nightrace' },
      S = P.state(w);
    S.phase = 'running';
    S.now = now;
    S.eng = Object.assign(Object.create(S.eng), { rndSoon: soon, yellow: null, status: 'running' });
    return T.content(w, S).html as string;
  };
  ok('the warning of a random yellow flag flashes in the theme flags too', /data-st="(?:yellow|sc)"/.test(at(1000, true)) && !/opacity:\.25/.test(at(1000, true)) && /^<span style="opacity:\.25" [^>]*data-st="(?:yellow|sc)"/.test(at(1500, true)) && !/opacity|data-st="(?:yellow|sc)"/.test(at(1500, false)));
}
const nr = (more: Record<string, unknown>, remaining = true) => W.clockHtml({ type: 'clock', opt: { style: 'trail' } }, '04:51.2', 'running', remaining, more);
ok('the light trail clock: big figures and the race as a trail; the laps without a time limit; magenta at the very end', /ck-nr"/.test(nr({ share: 0.25 })) && /width:25%/.test(nr({ share: 0.25 })) && /Time left/.test(nr({})) && !/ck-nr-bar/.test(nr({})) && /Lap 3 \/ 10/.test(nr({ lap: 3, laps: 10 }, false)) && /width:20%/.test(nr({ lap: 3, laps: 10 }, false)) && /ck-nr ck-final/.test(nr({ final: true })) && /width:100%/.test(W.clockHtml({ type: 'clock', opt: { style: 'trail' } }, '04:51.2', 'finished', false, { lap: 10, laps: 10 })));

// ---- (2026-12) the tyres and the weather of the themes (Grand Prix TV and Classic keep the standard tyre)
const WxW = require('../renderer/weatherwidgets.js');
ok('the theme tyres: the Endurance wheel, the Heritage tag, the Night Race hexagon; Grand Prix TV and Classic the standard one', WxW.tyreSvg('S', 'x', '') === WxW.tyreSvg('S', 'x', 'grandprix') && /twe-t/.test(WxW.tyreSvg('S', 'x', 'endurance')) && /SOFT/.test(WxW.tyreSvg('S', 'x', 'heritage')) && /<polygon/.test(WxW.tyreSvg('INT', 'x', 'nightrace')) && />I</.test(WxW.tyreSvg('INT', 'x', 'nightrace')));
ok('...and the weather of every theme', ['grandprix', 'endurance', 'heritage', 'nightrace'].every(t => ['dry', 'cloudy', 'wet', 'clearing'].every(st => WxW.stateSvg(st, 'x', t) !== WxW.stateSvg(st, 'x', ''))) && /CLEARING/.test(WxW.stateSvg('clearing', 'x', 'endurance')));
ok('...a picture set still wins', /<img/.test(WxW.icon('tyre', 'S', { S: 'a.png' }, 0, true, 'endurance')) && /<img/.test(WxW.icon('state', 'wet', { wet: 'w.png' }, 0, true, 'nightrace')));
const Tyw = require('../renderer/tyrewidgets.js');
const tyRow = { code: 'S', icon: 'S', shown: 60, level: 'ok', life: 60 };
ok('...the tyre cells of the leaderboard and Tyre Life use the theme tyre too', /twe-t/.test(Tyw.cellHtml(tyRow, 'endurance')) && !/twe-t/.test(Tyw.cellHtml(tyRow)));
const W2 = require('../renderer/widgets.js');
ok('...an empty tank is low in a theme fuel bar, even with the warning level at 0', /fz-low[^>]*>.*fz-call">BOX</.test(W2.fuelHtml(0, 100, { mode: 'bar', lowAt: 0 }, { theme: 'grandprix' })));
console.log(`THEME WIDGETS PASSED: ${checks} checks`);
