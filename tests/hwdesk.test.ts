'use strict';
// 2.4.0: App Settings › Timing Hardware as a Timing Desk (renderer/hwdesk.js, hwdeskview.js, SlotForgeRestyle.md "Timing Desk"): the overview with the big card and
// the live lanes, the interfaces as cards with Connect & use, the sections of an interface as tabs, Diagnostics behind a switch,
// a car over each lane, the Forgotten devices, the DS serial settings remembered.
const test = require('node:test'),
  assert = require('node:assert/strict');
const D = require('../renderer/hwdesk.js');
const { code, has } = require('./source.cjs');

test('how an interface stands, and its card', () => {
  // (SlotForge Digital: no interface yet; a stand-in for the oXigen dongle of phase 3)
  const dev = { id: 'oxigen', name: 'oXigen dongle', sub: 'USB', map: '', diag: [] };
  const ctx = { chosen: 'oxigen', connected: { oxigen: true }, remembered: { oxigen: 'remembered device' } };
  assert.deepEqual(D.standing('oxigen', ctx), { tone: 'use', text: 'In use · connected' });
  assert.deepEqual(D.standing('oxigen', { ...ctx, connected: {} }), { tone: 'warn', text: 'In use · not connected' });
  assert.deepEqual(D.standing('oxigen', { ...ctx, chosen: 'none', connected: {} }), { tone: 'ready', text: 'Ready · remembered device' });
  assert.deepEqual(D.standing('oxigen', { ...ctx, chosen: 'none' }), { tone: 'ready', text: 'Connected · not counting laps' });
  assert.deepEqual(D.standing('parallel', ctx), { tone: 'off', text: 'Not set up' });
  const tm = D.cardHtml(dev, D.standing('oxigen', ctx));
  assert.match(tm, /class="hd-card use"/);
  assert.doesNotMatch(tm, /data-hd-use/, 'the one in use has no Connect & use');
  const ard = D.cardHtml(dev, D.standing('oxigen', { ...ctx, chosen: 'none', connected: {} }), { primary: true });
  assert.match(ard, /<button type="button" class="btn sm primary" data-hd-use="oxigen">Connect &amp; use<\/button>/);
  assert.match(D.soonCard(), /oXigen Digital.*Coming later/s);
  assert.deepEqual(
    D.DEVICES.map((d: { id: string }) => d.id),
    [],
    'no interface until the digital links of phase 3; no Other page'
  );
  assert.equal(D.deviceOf('ds'), null);
});

test('the big card and the live lanes', () => {
  const h = D.heroHtml({
    id: 'none',
    kicker: 'Timing hardware',
    name: 'Nothing counts laps yet',
    tone: 'none',
    state: 'Laps are only counted by hand',
    actions: [{ id: 'find', label: 'Find my interface', primary: true }]
  });
  assert.match(h, /<section class="hd-hero warn"/);
  assert.match(h, /<h1>Nothing counts laps yet<\/h1>/);
  assert.match(h, /data-hd-act="find"/);
  const T = { hits: [3, 0], last: [9500, null], lap: [5214, null] };
  const lanes = D.laneCardsHtml(T, { now: 10000, sensors: [0, 2] });
  assert.match(lanes, /<b>Lane 1<\/b><span class="hd-led hit"/);
  assert.match(lanes, /<div class="t">5\.214<\/div><small>last lap · just now<\/small><div class="sensor">sensor A · 3 crossings<\/div>/);
  assert.match(lanes, /sensor C · 0 crossings/);
});

test('forgotten devices, and the page: the desk in App Settings, section tabs, Diagnostics, no DS page, retired drivers', () => {
  assert.match(D.forgottenHtml([]), /No forgotten devices/);
  assert.match(
    D.forgottenHtml(['2341:0043'], () => 'Arduino Uno'),
    /<b>Arduino Uno<\/b><small>USB 2341:0043[^]*data-hd-unforget="2341:0043">Ask again/
  );
  const app = code('renderer/app.js'),
    view = code('renderer/hwdeskview.js'),
    rail = code('renderer/generalpage.js'),
    dsGone = !require('node:fs').existsSync(require('node:path').join(__dirname, '..', 'renderer', 'dsui.ts'));
  assert(has(app, 'return renderTimingDesk(box);'));
  assert(!app.includes("['other', 'Other']") && !app.includes('id="hw-use"'), 'no dropdown, no Other page');
  assert(
    has(view, 'if ((await setTimingHw(id)) === false) return;') && has(view, 'await DESK_CONNECT[id]();'),
    'Connect & use: in use, then connect'
  );
  assert(
    has(
      view,
      'state.settings = await api.setSettings({ hwIgnored: (state.settings.hwIgnored || []).filter(k => k !== b.dataset.hdUnforget) });'
    )
  );
  assert(has(rail, "secTabs: '#hwhero',") && has(rail, "bar.className = 'sr-sectabs';"), 'the sections of an interface as tabs');
  assert(has(rail, 'dev.diag.includes(id)'), 'Diagnostics sections only when switched on');
  assert(dsGone, 'the DS Electronics page is gone (SlotForge Digital)');
  const html = code('renderer/index.html');
  assert(html.includes('hwdesk.js') && html.includes('hwdeskview.js'));
});
