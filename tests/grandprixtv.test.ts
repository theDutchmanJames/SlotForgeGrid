// (2026-12) Grand Prix TV: the theme, and the broadcast features that came with it (any theme can use them): the three-letter code, the
// interval, the arrow of places gained, the lap colours, the tyre ring, the Race Control and Fastest Lap banners, the Starting Grid, the
// last five laps and "catch in" on the All-in-One cards, and the result card.
const assert = require('assert/strict');
const W = require('../renderer/widgets'),
  P = require('../renderer/widgetpreview'),
  T = require('../renderer/timing'),
  WT = require('../renderer/widgetthemes'),
  RO = require('../renderer/raceover');
let checks = 0;
const ok = (name: string, cond: unknown) => {
  assert.ok(cond, name);
  checks++;
  console.log('ok   ' + name);
};
const content = (type: string, opt: Record<string, unknown> = {}, lane: number | undefined = 0) => {
  const w = { ...W.newWidget(type, 1, 0, 0), ...(lane === undefined ? {} : { lane }), opt: { ...(W.newWidget(type, 1, 0, 0).opt || {}), ...opt } };
  return T.content(w, P.state(w)).html as string;
};

// ---- the theme
ok('Grand Prix TV is a widget theme (grandprix), after the others', WT.THEMES.at(-1)[0] === 'grandprix' && WT.THEMES.at(-1)[1] === 'Grand Prix TV');
const tk = WT.tokens({ type: 'name', lane: 0 }, { widgetTheme: 'grandprix' });
ok('...its widgets are dark glass with white text and the red as the accent', tk.panel === 'rgba(21,21,30,.86)' && tk.panelHex === '#15151e' && tk.ink === '#ffffff' && tk.accent === '#e10600');
const touches = (type: string) => WT.extrasOf({ type }, { widgetTheme: 'grandprix' }).map((x: { key: string }) => x.key);
ok('...its touches: the lane bar on names, the leader on white, the race info plate, LEADER', touches('name').includes('bar') && touches('name').includes('tags') && touches('position').includes('p1') && touches('info').includes('plate') && touches('gap').includes('leader') && touches('logo').includes('logo') && touches('rcbanner').includes('wipe'));

// ---- the three-letter code
ok('the code of a driver is the callsign', W.codeOf({ callsign: 'abc', driverName: 'Sven' }) === 'ABC');
ok('...else the first three letters of the name, in capitals, without spaces or dots', W.codeOf({ driverName: 'jo anne' }) === 'JOA' && W.codeOf({ driverName: 'Ö.Kim' }) === 'ÖKI' && W.codeOf(null) === '');
ok('Driver Name can show the code', W.def('name').options.some((o: { key: string }) => o.key === 'code') && content('name', { code: true }) === 'P1' && content('name') === 'James');

// ---- the interval
const gapOpt = W.def('gap').options.find((o: { key: string }) => o.key === 'to');
ok('Gap to Leader can show the interval to the car ahead', gapOpt && gapOpt.default === 'leader' && gapOpt.choices.map((c: string[]) => c[0]).join() === 'leader,ahead');
const leaderLane = (() => {
  for (let l = 0; l < 8; l++) if (content('position', {}, l) === '1') return l;
  return 0;
})();
const otherLane = (leaderLane + 1) % 8;
ok('...the leader has no interval (LEADER in a theme)', content('gap', { to: 'ahead' }, leaderLane) === '');
ok('...the others a time to the car ahead', /^\+\d/.test(content('gap', { to: 'ahead' }, otherLane)));

// ---- the arrow of places gained
ok('Position offers the arrow, off to begin with', W.def('position').options[0].key === 'arrows' && W.def('position').options[0].default === false);
ok('...with the arrow on, the number is marked so a theme still reads the place', /^<span class="pnum">\d+<\/span>/.test(content('position', { arrows: true })));
ok('...without it the position is the number alone', /^\d+$/.test(content('position')));

// ---- the lap colours
ok('the Lap Times List can colour its laps, off to begin with', W.def('lastlap').options.some((o: { key: string; default: boolean }) => o.key === 'lapColours' && o.default === false));
const coloured = content('lastlap', { lapColours: true, lapsPerColumn: 5 });
ok('...each lap purple, green or yellow', /llc-(purple|green|yellow)/.test(coloured) && !/llc-/.test(content('lastlap', { lapsPerColumn: 5 })));
const one = (() => { const w = { ...W.newWidget('lastlap', 0, 0, 0), opt: { lapColours: true } }; return T.content(w, P.state(w)); })();
ok('...also when one lap is shown: the text colour', /^\d+\.\d{3}$/.test(one.html) && /^var\(--tc-text-(purple|green|yellow),#[0-9a-f]{6}\)$/.test(one.color));
{
  // (2026-12, from SlotForge Timing a3a3c4b) a theme with light lane cells darkens the colours (Endurance, Heritage); Heritage's typewriter ink leaves a coloured time alone
  const css = require('fs').readFileSync(require('path').join(__dirname, '../renderer/widgetthemes.css'), 'utf8');
  for (const th of ['endurance', 'heritage'])
    ok(`...${th} sets darker text shades for its light lane cells`, new RegExp(`\\.lw\\.wt-${th}\\[data-wt-lane\\]:not\\(\\[data-wt-own\\]\\)\\{--tc-text-purple:#[0-9a-f]{6};--tc-text-green:#[0-9a-f]{6};--tc-text-yellow:#[0-9a-f]{6}\\}`).test(css));
  ok("...Heritage's typewriter ink skips a coloured time", /wt-heritage\.wt-x-typewriter[^{]*:not\(\[data-wt-k=gap\],\[data-wt-tint\]\)>\.lw-val\{color:#24314d\}/.test(css));
}
let purple = 0;
for (let l = 0; l < 8; l++) if (/llc-purple/.test(content('lastlap', { lapColours: true, lapsPerColumn: 30, columns: 3 }, l))) purple++;
ok('...exactly one driver has the purple lap (the fastest of the session)', purple === 1);

// ---- the tyre ring
ok('Current Tyres can be a ring with the letter', W.def('tyre').options[1].choices.some((c: string[]) => c[0] === 'ring'));
ok('...in the colour of the tyre', /^<svg class="tyring"[^>]*><circle [^>]*stroke="#[0-9a-f]{6}"[^>]*\/><text [^>]*>[A-Z]{1,2}<\/text><\/svg>$/i.test(content('tyre', { tyreShow: 'ring' })));

// ---- the new widgets
for (const type of ['rcbanner', 'fastlap', 'startgrid'])
  ok(`${type} is in the Race folder, for the whole race`, W.def(type) && W.def(type).group === 'Race' && !W.def(type).perLane);
ok('the Race Control banner says the race state and a message', /^<span class="rcb rcb-(green|white)"><b>(GREEN FLAG|LAST LAP)<\/b>/.test(content('rcbanner', {}, undefined)));
const quiet = content('rcbanner', { quiet: true }, undefined);
ok('...and can be quiet under green (only the last lap still shows)', quiet === '' || /^<span class="rcb rcb-white"><b>LAST LAP<\/b>/.test(quiet));
const fl = content('fastlap', {}, undefined);
ok('the Fastest Lap banner says who and the time, as a code', /<span class="flb">/.test(fl) && /<b>[A-Z0-9]{1,3} \d+\.\d{3}<\/b>/.test(fl));
ok('...or the name', /<b>[A-Za-z]+ \d+\.\d{3}<\/b>/.test(content('fastlap', { code: false }, undefined)));
const grid = content('startgrid', {}, undefined);
ok('the Starting Grid shows every car in order, two by two', /sgrid sgrid-two/.test(grid) && (grid.match(/class="sg"/g) || []).length === 8 && /<b>1<\/b>/.test(grid) && /<b>8<\/b>/.test(grid));
ok('...or one under the other, with codes', !/sgrid-two/.test(content('startgrid', { columns: '1', code: true }, undefined)));

// ---- the All-in-One cards
ok('the Driver Dashboard can show the last five laps as coloured bars, off to begin with', /aio-hist/.test(content('aiodriver', { history: true })) && !/aio-hist/.test(content('aiodriver')));
ok('...five bars, each purple, green or yellow', (content('aiodriver', { history: true }).match(/<i class="aio-h-(purple|green|yellow)"><\/i>/g) || []).length === 5);
ok('Head to Head offers the laps to catch, on with the trend', require('../renderer/allinone').clean({}).catch === true);

// ---- the result card
const f = {
  winner: { pos: 1, name: 'Sven <b>', car: 'Ferrari', lane: 0, total: 61234 },
  rows: [
    { pos: 1, name: 'Sven <b>', lane: 0, total: 61234, gap: '' },
    { pos: 2, name: 'Kim', lane: 2, total: 62000, gap: '+0.766' },
    { pos: 3, name: 'Lisa', lane: 5, out: 'Retired' }
  ],
  fastest: { name: 'Kim', time: 986, lap: 29 }
};
const card = RO.shareCardHtml({ f, title: 'Club Sprint', track: 'Kingswood', date: '10 December 2026', laneColor: () => '#3b82f6', picture: 'javascript:alert(1)' });
ok('the result card is one page of 1080 x 1350 with its fonts to fill in', /^<!doctype html>/.test(card) && /width:1080px;height:1350px/.test(card) && card.includes('/*SF-CARD-FONTS*/'));
ok('...the winner, every finisher with the gap, the retired and the fastest lap', card.includes('Sven &lt;b&gt;') && !card.includes('Sven <b>') && card.includes('+0.766') && card.includes('Retired') && /Fastest lap · Kim/.test(card));
ok('...no script, and a picture only as image data', !/<script/i.test(card) && !card.includes('javascript:'));
ok('...a picture as data goes in', /<img class="helm" src="data:image\/png;base64,AAAA"/.test(RO.shareCardHtml({ f, picture: 'data:image/png;base64,AAAA' })));
ok('the race-over screen offers it', /data-ro="share"/.test(RO.overHtml({ f: { ...f, story: null, moments: [], per: [] }, again: false })));

console.log(`GRAND PRIX TV PASSED: ${checks} checks`);
