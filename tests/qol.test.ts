'use strict';
// The small quality-of-life batch of 2.5.2 (docs/qol-2026-11-26.md: A1–A6, B1, C1, C2, D1; B2 and B3, Draw lanes and Clear all, were taken out again).
const test = require('node:test'),
  assert = require('node:assert/strict'),
  vm = require('node:vm');
const { code, has } = require('./source.cjs');

test('A1: the computer stays awake while a race is on, and is let go when the race is left', () => {
  const main = code('main.js'),
    race = code('renderer/race.js');
  assert(has(main, "awakeId = powerSaveBlocker.start('prevent-display-sleep');"));
  assert(has(main, 'if (awakeId !== null && powerSaveBlocker.isStarted(awakeId)) powerSaveBlocker.stop(awakeId);'));
  assert(has(main, "wc.on('render-process-gone', off);") && has(main, "wc.on('did-start-navigation', nav);"), 'a reload or a crash of the window lets go too');
  assert(has(code('preload.js'), "raceAwake: on => call('race:awake', !!on),"));
  assert(has(race, "const awake = ['countdown', 'running', 'paused', 'between', 'review'].includes(live.phase) || !!live.saving || !!live.rescue;"), 'also while the results are saved, or wait for Retry');
  assert(has(race, 'if (live.awake && api.raceAwake) api.raceAwake(false).catch(() => {});'), 'leaving the race lets the computer sleep again');
});

test('A2: a lap counted by hand can be taken back with Ctrl + Shift + the lane number, and the next lap is timed from the crossing before', () => {
  const E = require('../renderer/engine.js'),
    r = E.createRace({ type: 'race', laps: 30, entries: [{ lane: 0 }] });
  r.start(0);
  r.cross(0, 100);
  r.cross(0, 5100); // a real lap of 5 s
  r.cross(0, 6000); // a lap counted by hand by mistake
  const c = r.cars[0],
    gone = c.laps[1];
  assert.equal(r.removeLap(0, 1, true), true);
  c.last -= gone; // (what undoHandLap does)
  r.cross(0, 10100);
  assert.equal(c.laps.length, 2);
  assert.equal(Math.round(c.laps[1]), 5000, 'the next real lap is a whole lap, not the part after the mistake');
  const race = code('renderer/race.js');
  assert(has(race, '(ev.shiftKey ? undoHandLap : actions.call)(l);'));
  assert(has(race, 'function raceButtonsAndKeys({ actions, crossLane, lanes, layout, togglePit, ui, update, undoHandLap }) {') && has(race, 'raceButtonsAndKeys({ actions, crossLane, lanes, layout, togglePit, ui, update, undoHandLap });'), 'the key handler gets it (it lives in another function)');
  assert(has(race, 'if (!c || c.done || h.n !== c.laps.length - 1) {'), 'only the latest lap of a car that is still racing');
});

test('A3: Undo DNF in the review classifies the car by its laps again, and can be done again', () => {
  const E = require('../renderer/engine.js'),
    Review = require('../renderer/review.js');
  const r = E.createRace({ type: 'race', laps: 3, endRule: 'all', entries: [{ lane: 0 }, { lane: 1 }] });
  r.start(0);
  r.cross(0, 100);
  r.cross(1, 100);
  r.cross(1, 5000);
  r.cross(1, 9000);
  r.retire(1, 9500);
  r.cross(0, 10000);
  r.cross(0, 14000);
  r.cross(0, 18000);
  assert.equal(r.status, 'finished');
  assert.equal(r.standings().find((x: { car: { lane: number } }) => x.car.lane === 1).pos, 2, 'the DNF car is behind');
  const changes: unknown[] = [];
  Review.record(r, { op: 'undnf', car: 1 }, changes);
  assert.equal(r.cars[1].retired, false);
  assert.equal(r.cars[1].retiredBy, '');
  assert.equal(changes.length, 1);
  Review.undo(r, changes);
  assert.equal(r.cars[1].retiredBy, 'director', 'Undo gives the DNF back');
  assert.equal(r.setDnf(0, false), false, 'a car that was not retired by the Race Director is left alone');
  assert.equal(r.setDnf(0, true), false, 'and a DNF is not made in the check for a car that raced on (a phone cannot either)');
  assert.equal(r.cars[1].retiredAt !== null, true, 'the time of the DNF is back with it');
  assert.equal(require('../server.js').cleanCommand({ type: 'review', op: 'undnf', car: 1 }).op, 'undnf', 'the phone may send it');
});

test('A4–A6: the race in the phone header, a quick reconnect, Saving the results…', () => {
  const view = code('renderer/liveview.js'),
    web = code('renderer/webapi.js');
  assert(has(view, 'function controlTitle(d) {'));
  assert(has(view, "isControl(page) ? controlTitle(d) : V.stat().title,"));
  assert(has(web, 'liveReconnect: () => reconnectNow(true),'));
  assert(has(web, "window.addEventListener('online', () => {"));
  assert(has(view, 'el.onclick = () => api.liveReconnect();'));
  assert(has(code('renderer/race.js'), "ui('msg').textContent = 'Saving the results…';"));
});

test('B1, C1: greyed-out drivers and cars, a deleted layout or system in the race check', () => {
  const L = code('renderer/landing.js');
  // optionsOf, run on its own: a car on another lane is grey and cannot be picked twice
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'renderer', 'landing.js'), 'utf8'),
    start = src.indexOf('const optionsOf = '),
    end = src.indexOf('\n\n', start);
  const ctx: any = { esc: (x: string) => String(x), titleOf: (_e: string, i: { name: string }) => i.name }; // any: sandbox value (the script puts optionsOf on it as o)
  vm.createContext(ctx);
  vm.runInContext(src.slice(start, end) + ';this.o=optionsOf;', ctx);
  const html = ctx.o('slotcars', [{ id: 'a', name: 'Audi' }, { id: 'b', name: 'BMW' }], 'a', '(choose)', new Map([['b', 'on lane 2']]));
  assert(/value="b" disabled>BMW · on lane 2</.test(html), html);
  assert(/value="a" selected>Audi</.test(html), 'the row\'s own choice stays');
  assert(has(L, "if (display || (key === 'driverId' && withTeam) || (key === 'carId' && seats)) return null;"), 'team races and Swap Seats keep their rules, the second screen draws no lists');
  assert(!has(L, 'drawlanes') && !has(L, 'clearlanes') && !has(L, 'hs-tools'), 'Draw lanes and Clear all are gone again (they broke up the Start a race card)');
  const RC = require('../renderer/racecheck.js');
  const items = RC.build({ hasSetup: true, entries: 2, lanes: 2, missing: ['Its Fuel system was deleted: the race runs without it.'] }).sections.find((x: { key: string }) => x.key === 'race').items;
  const warn = items.find((x: { title: string }) => x.title === 'About the race setup');
  assert(warn && warn.level === 'warn' && /Fuel system was deleted/.test(warn.sub));
  assert(has(L, "missing.push('Its layout has no Followed widgets"), 'C1');
});

test('C2: in a choice dialog the arrow keys move the choice and Enter answers', () => {
  const D = code('renderer/dialogs.js');
  assert(has(D, "const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key];"));
  assert(has(D, "} else if (ev.key === 'Enter') {"));
});

test('D1: the Record Book says when it read its data, and Refresh reads it again', () => {
  const R = code('renderer/database/recordbookview.js');
  assert(has(R, 'Data as of ${esc(rbAsOf())}'));
  assert(has(R, 'rbCache = null; // (2.5.2: read again now)'));
});

test('Record Book: the three fastest drivers of a track by their personal best, next to the records', () => {
  const RB = require('../renderer/recordbook.js');
  const l = (id: string, t: string, d: string, ms: number, date: string) => ({ id, trackId: t, driverId: d, time: ms, date });
  const pb = [l('a', 't1', 'd1', 6700, '2026-11-01'), l('b', 't1', 'd2', 6574, '2026-11-07'), l('c', 't2', 'd3', 3900, ''), l('d', 't1', 'd3', 6700, '2026-10-01'), l('e', 't1', 'd4', 6900, ''), l('f', 't1', '', 6000, ''), l('g', 't1', 'shared:["pc2",""]', 6100, '')];
  assert.deepEqual(RB.topBests(pb, 't1').map((x: { id: string }) => x.id), ['b', 'd', 'a'], 'fastest first, the earlier lap first on a tie, only three, never a Guest (also not one of another computer)');
  assert.deepEqual(RB.topBests(pb, 't2').map((x: { id: string }) => x.id), ['c'], 'a track with one driver shows one');
  assert.deepEqual(RB.topBests(null, 't1'), []);
  const V = code('renderer/database/recordbookview.js');
  assert(has(V, "const topTrack = (f.track && recs.find(r => r.track.id === f.track)) || shownRecs[0] || null,"), 'the track of the Track filter, else the first record card');
  assert(has(V, "'equals the record'"), 'a lap as fast as the record does not say +0.000');
  assert(has(V, "side = tops.length && shownRecs.length <= 2,"), 'beside one or two record cards, under more (the records keep the whole width)');
  assert(has(V, '<button type="button" class="rb-top3" data-rb-driver="${esc(l.driverId)}"'), 'a card opens the driver');
});

test('Home: Start a race sits halfway over the cover photo (its rule no longer waits for the old update notice, gone in 2.5.0)', () => {
  const css = code('renderer/styles.css'),
    home = code('renderer/landing.js');
  assert(has(css, '.hm-hero+#hm-detect[hidden]+#hmc-start{margin-top:-62px}'));
  assert.equal(css.split('.hm-hero:has(+#hm-detect[hidden]+#hmc-start)').length - 1, 3, 'the band and the logo make room by the same rule');
  assert(has(home, "${display ? '' : customHtml() + resumeHtml}"), 'the second screen has nothing between the photo and the card');
  assert(!has(css, '#hm-update'), 'no rule waits for an element Home no longer has');
  assert(has(home, '<div id="hm-detect" hidden></div>') && !has(home, 'id="hm-update"'));
});

test('Head to head counts the podiums of each in the races together, and the run of races in a row one finished ahead, the latest first', () => {
  const H = require('../renderer/homestats.js');
  const race = (date: string, order: [string, number][]) => ({ sessionType: 'race', date, standings: order.map(([id, pos]) => ({ driverId: id, pos, best: 6600 + pos })) });
  const r = H.headToHead({ sessions: [race('2026-11-07', [['a', 1], ['b', 2]]), race('2026-10-30', [['c', 1], ['a', 2], ['x', 3], ['b', 4]]), race('2026-10-20', [['b', 1], ['a', 2]]), race('2026-10-10', [['a', 1], ['b', 2]])], driverIds: ['a', 'b'], driverName: (x: string) => x });
  assert.deepEqual(r.wins, [[0, 3], [1, 0]]);
  assert.deepEqual(r.podiums, [[0, 4], [3, 0]], 'a 4th place is no podium');
  assert.deepEqual(r.run, [[0, 2], [0, 0]], 'the run ends at the first race the other was ahead');
});

test('Personal bests on the grid give the car and the day of the lap, also from the shared library', () => {
  const H = require('../renderer/homestats.js');
  const laps = [{ sessionType: 'race', trackId: 't', driverId: 'a', carId: 'c1', time: 6600, date: '2026-11-01' }, { trackId: 't', driverId: 'a', carId: 'c2', time: 6574, date: '2026-11-07' }];
  const g = H.gridBests({ laps, trackId: 't', grid: [{ driverId: 'a', color: '#f00' }], driverName: () => 'A', carName: (id: string) => ({ c2: 'Audi' } as Record<string, string>)[id] });
  assert.equal(g[0].time, 6574);
  assert.equal(g[0].car, 'Audi');
  assert.equal(g[0].date, '2026-11-07');
  const R = code('shared-library-reads.js');
  assert(has(R, "car: (r && r.carName) || '',") && has(R, "date: (r && (r.startedAt || r.savedAt)) || ''"));
});

test('Timing Screen in a light theme: the columns fade into white, with dark text', () => {
  const css = code('renderer/styles.css');
  assert(has(css, "html[data-header-brand-ink='dark'] .hm-grid .hm-cell>.card.hm-ts{color:var(--ink);--tsm:color-mix(in srgb,var(--muted) 70%,var(--ink));"));
  assert(has(css, 'linear-gradient(180deg,color-mix(in srgb,var(--a) 24%,var(--panel)),var(--panel) 74%)'));
  assert(has(code('renderer/themeui.js'), "root.dataset.headerBrandInk = custom"), 'the page says when its panels are light');
});

test('Race over: the Photo finish shows where every car was when the winner crossed the line, in time and in metres', () => {
  const RO = require('../renderer/raceover.js');
  const row = (pos: number, name: string, lane: number, laps: number, total: number | null, best: number, more: { gap?: string; out?: string; raw?: number } = {}) => ({ pos, name, lane, laps, total, best, gap: '', out: '', ...more });
  const f = { rows: [row(1, 'Sven', 0, 6, 6206, 987), row(2, 'Bjorn <b>', 1, 6, 6591, 1026), row(3, 'Kim', 2, 6, 7232, 1115), row(4, 'Joanne', 3, 6, 9659, 1491), row(5, 'Lee', 0, 5, 9000, 1500, { gap: '+1 lap' }), row(6, 'Max', 1, 3, null, 1200, { out: 'Retired' })] };
  const h = RO.photoFinish(f, { photo: { lens: [12, 12, 12, 12], unit: 'm' } });
  assert(h.includes('where every car was when Sven crossed the line · 12.0 m lap'));
  assert(h.includes('<b>Bjorn &lt;b&gt;</b><small class="t">+0.385 s</small><em>4.5 m behind</em>'), 'the gap at the car’s own speed on its best lap: 12 m × 0.385 / 1.026');
  assert(h.includes('<b>Kim</b><small class="t">+1.026 s</small><em>11.0 m behind</em>'));
  assert(h.includes('<b>Joanne</b><small></small><em>2.3 laps back</em>'), 'more than a lap away: dimmed, how many laps back');
  assert(h.includes('<b>Lee</b><small>+1 lap</small>') && h.includes('<b>Max</b><small>Retired</small>'));
  assert.equal(h.split('class="ro-pfcar"').length - 1, 3, 'a car on the strip for the winner and the two within a lap');
  assert(h.includes('Sven beat Bjorn &lt;b&gt; by 4.5 m.'));
  const ft = RO.photoFinish(f, { photo: { lens: [12], unit: 'ft' } });
  assert(ft.includes('<em>14.8 ft behind</em>') && ft.includes('39.4 ft lap'), 'in feet on a screen in feet; a lane without its own length uses the length of the track');
  assert(RO.photoFinish(f, { photo: { lens: [10.1, 11.4, 12.7, 13.9] } }).includes('10.1 m to 13.9 m a lap'), 'lengths that differ: the shortest and the longest');
  const none = RO.photoFinish(f, { photo: { lens: [], unit: 'm' } });
  assert(none.includes('<b>Bjorn &lt;b&gt;</b><small>+0.385 s</small></span>') && !none.includes(' m behind') && none.includes('Sven beat Bjorn &lt;b&gt; by 0.385 s.'), 'a track without a length: the time only');
  assert.equal(RO.photoFinish(f, {}), '', 'a race by points, Time Tokens or Solo: no Photo finish (race.js passes no photo)');
  assert(RO.photoFinish({ rows: [f.rows[0], row(2, 'Lee', 1, 5, 9000, 1500, { gap: '+1 lap' })] }, { photo: { lens: [12] } }).includes('No other car was within a lap of Sven at the line.'));
  const tie = RO.photoFinish({ rows: [f.rows[0], row(2, 'Bjorn', 1, 6, 6206, 1026)] }, { photo: { lens: [12] } });
  assert(tie.includes('<small>Dead heat</small>') && tie.includes('Sven and Bjorn crossed the line together.'), 'a tie');
  const pen = RO.photoFinish({ rows: [row(1, 'Sven', 0, 6, 6206, 987, { raw: 6206 }), row(2, 'Bjorn', 1, 6, 11591, 1026, { raw: 6591 })] }, { photo: { lens: [12] } });
  assert(pen.includes('<small class="t">+0.385 s</small><em>4.5 m behind</em>'), 'a 5 s penalty is not where the car was on the track: the time on the track counts');
  assert.equal(RO.photoFinish({ rows: [row(1, 'Sven', 0, 6, 9206, 987, { raw: 6206 }), row(2, 'Bjorn', 1, 6, 9591, 1026, { raw: 6000 })] }, { photo: { lens: [12] } }), '', 'a correction put the car that was ahead on the track behind: no photo');
  assert(RO.photoFinish({ rows: [f.rows[0], row(2, 'Ann', 1, 6, 7250, 1000)] }, { photo: { lens: [12] } }).includes('<em>a lap back</em>'), 'just over a lap: a lap back, not 1.0 laps back');
  assert(has(code('renderer/race.js'), '!Distance.isOn(setup) && !Distance.compareOn(setup)'), 'a race by distance: the lanes drive different laps, no photo');
  const race = code('renderer/race.js');
  assert(has(race, "!heats && !tokens && !solo && ['race', 'timed', 'endurance'].includes(setup.sessionType) && setup.resultBy !== 'points'"));
  assert(has(code('renderer/raceover.js'), "const photo = o.event || o.tv ? '' : photoFinish(f, o);"), 'not on the second screen or the event over screen');
});
