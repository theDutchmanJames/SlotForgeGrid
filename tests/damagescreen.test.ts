// 1.10.0: the Damage System on screen: the damage panel of the race screen (the buttons give and take back damage points), the Race Director command, the automatic deslot from the track,
// the repair in the pits, leaving too early, a car that damage retires, what is shared with other windows and what is saved, against a stand-in for the app window.
const vm = require('vm'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..') + '/';
const schema = require(R + 'schema.js');
/** The live race engine (live.engine()), its Damage System read without a check (a race of this test has one, or the test compares with null). */
interface DamageScreenRace extends SF.Race { damage: SF.DamageSettings }
/** What Damage.view gives the damage panel (renderer/damage.ts): a row for each lane. */
interface DamageScreenView { rows: { give: boolean; take: boolean; points: number; chip: string; note: string; kind: string }[] }
/** A row of a saved result (standings, or the rows of a heat) with what the damage did, as this test reads it: the figures are there only for a car with damage. */
interface DamageScreenSavedRow { driverId?: string; participant?: number; damageOut?: string; damageNote?: string; damagePoints?: number; repairs?: number; repairMs?: number }
let fails = 0, reachedEnd = false;
process.on('exit', code => { if (code === 0 && !reachedEnd) { console.log('FAIL the test stopped before its end (something waited for ever)'); process.exitCode = 1; } });
process.on('unhandledRejection', (e: unknown) => { console.log('UNHANDLED:', (e as Error).stack || (e as Error).message); process.exit(1); });
// (the stand-in does not read html: when the whole editor is drawn again, the parts inside it are given the html that the real page would have, as the real page does)
const parts = ['ro-pool', 'ro-hold', 'ro-grid', 'ro-remarks', 'ro-names', 'ro-groups', 'ro-how', 'ro-genopts', 'ro-msg'];
const syncParts = (html: string) => parts.forEach(id => {
  const open = html.indexOf(`id="${id}"`); if (open < 0) return;
  const start = html.indexOf('>', open) + 1, tag = /<(\w+)/.exec(html.slice(html.lastIndexOf('<', open)))![1], re = new RegExp(`<(/?)${tag}\\b`, 'g'); re.lastIndex = start;
  let depth = 1, m, end = html.length; while ((m = re.exec(html))) { depth += m[1] ? -1 : 1; if (depth === 0) { end = m.index; break; } }
  const el = els[id] || (els[id] = mk()); el.innerHTML = html.slice(start, end); if (id === 'ro-msg') el.textContent = '';
});
const mk = (id?: string) => new Proxy({ innerHTML: '', style: {}, dataset: {}, hidden: false, value: '', checked: false, disabled: false, classList: { add() {}, remove() {}, toggle() {} } },
  { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : k === 'parentElement' ? mk() : () => mk()), set: (t, k, v) => { (t as Record<string | symbol, unknown>)[k] = v; if (id === 'setupmgr' && k === 'innerHTML') syncParts(String(v)); return true; } });
const els: Record<string, SF.ScreenTestElement> = {};
const keyListeners = new Set(); const document = { addEventListener(t: string, f: unknown) { if (t === 'keydown') keyListeners.add(f); }, removeEventListener(t: string, f: unknown) { if (t === 'keydown') keyListeners.delete(f); }, querySelector: () => mk(), querySelectorAll: () => [mk(), mk(), mk()],
  getElementById: (id: string) => els[id] || (els[id] = mk(id)), documentElement: { dataset: {}, style: { setProperty() {} } }, body: { contains: () => true }, createElement: () => mk() };
const store: any = { // any: test fake (the database: its records are read below without checks)
  tracks: [{ id: 't1', name: 'Living room', lanes: 2 }, { id: 't4', name: 'Big track', lanes: 4 }],
  drivers: [{ id: 'd1', name: 'Alex', nickname: 'Speedy', callsign: 'Alpha', flag: 'NL', avatar: 'av1' }, { id: 'd2', name: 'Sam' }, { id: 'd3', name: 'Kim' }, { id: 'd4', name: 'Lee' }],
  slotcars: [1, 2, 3, 4].map(i => ({ id: 'c' + i, brand: 'Car' + i, ...(i === 1 ? { tyreCompound: 'S' } : {}) })), racesetups: [], rotationsetups: [], teams: [], weathersystems: [], fuelrules: [{ id: 'f1', name: 'Standard', tank: 100, perLap: 2, rate: 10, empty: 'retire' }], layouts: [], rowdesigns: [], sessions: [], laps: []
};
const saved: [any, SF.NewLap[]][] = [], writes = []; // any: test fake (the saved results, read deep below without checks: which fields are there depends on the case)
const sent: SF.ScreenTestSent<any, any> = { stat: null, dyn: null, n: 0, last: null, log: [], gaps: 0 }, cbs: SF.ScreenTestListeners = { stat: [], dyn: [], cmd: [] }, cmds = []; // any: wire data (the static part as the app shares it, parsed JSON); any: wire data (the merged state, parsed JSON); what the race window shares with other windows (as plain text, like the real link)
// like the app does: the messages of the race window are put together into the whole state (sent.dyn), which a window that opens late is given; sent.last is the last message as it was sent
const merge = (state: unknown, m: unknown) => vm.runInContext('LiveShare', ctx).applyDynamic(state, m);
const api: any = { liveStatic: (s: unknown) => { sent.stat = JSON.parse(JSON.stringify(s)); sent.dyn = null; sent.last = null; }, livePush: (d: unknown) => { const m: unknown = JSON.parse(JSON.stringify(d)); sent.last = m; sent.log.push(m); sent.n++; const r = merge(sent.dyn, m); if (r.ok) { if (!r.stale) sent.dyn = r.state; } else { sent.dyn = null; sent.gaps++; } }, // any: test fake (the app interface: its functions are wrapped and more are added below)
  liveGet: async () => JSON.parse(JSON.stringify({ stat: sent.stat, dyn: sent.dyn })), onLive: (f: SF.ScreenTestListener) => { cbs.dyn.push(f); return () => {}; }, onLiveStatic: (f: SF.ScreenTestListener) => { cbs.stat.push(f); return () => {}; }, liveOpen: async () => ({ second: true }), liveCommand: (c: unknown) => { cmds.push(c); cbs.cmd.forEach((f) => f(JSON.parse(JSON.stringify(c)))); }, onCommand: (f: (c: unknown) => void) => { cbs.cmd.push(f); return () => { cbs.cmd = cbs.cmd.filter((x) => x !== f); }; },
  schema: async () => schema, getSettings: async () => ({ theme: 'dark', rules: 'Be kind. No bumping.' }), setSettings: async (p: Partial<SF.Settings>) => ({ ...(ctx.__ready ? vm.runInContext('state.settings', ctx) : {}), ...p }), dbPath: async () => 'x',
  list: async (e: string) => JSON.parse(JSON.stringify(store[e] || [])), customFields: async () => [], linkedLaps: async () => 0,
  saveSession: async (s: SF.NewSession, l: SF.NewLap[]) => { saved.push([s, l]); },
  add: async (e: string, item: Record<string, unknown>) => { const row = { ...item, id: 'N' + (store[e].length + 1) }; store[e].push(row); writes.push(['add', e, JSON.parse(JSON.stringify(item))]); return row; },
  update: async (e: string, id: string, p: Record<string, unknown>) => { writes.push(['update', e, id, JSON.parse(JSON.stringify(p))]); const r = store[e].find((x: { id: string }) => x.id === id); Object.assign(r, p); return r; },
  remove: async (e: string, id: string) => { writes.push(['remove', e, id]); store[e] = store[e].filter((x: { id: string }) => x.id !== id); } };
// the file that keeps a race that is running (the main program writes it next to the database)
const kept = { snap: null, saves: 0, clears: 0 };
api.saveResume = async (snap: unknown) => { kept.snap = JSON.parse(JSON.stringify(snap)); kept.saves++; return true; }; api.getResume = async () => (kept.snap ? JSON.parse(JSON.stringify(kept.snap)) : null); api.clearResume = async () => { kept.snap = null; kept.clears++; return true; };
// the app reports a screen that could not be drawn with console.error: that is a failed test (unless the test expects it)
const appConsole = { ...console, expected: false, seen: 0, error: (...a: unknown[]) => { if (appConsole.expected) { appConsole.seen++; return; } console.log('FAIL the app reported an error: ' + a.map(x => (x && (x as Error).stack) || x).join(' ').slice(0, 300)); fails++; } };
// the real app passes everything through Electron's structured clone, which refuses a function ("An object could not be cloned"): every call of the app interface is checked the same way here
for (const k of Object.keys(api)) { const f = api[k]; if (typeof f === 'function') api[k] = (...x: unknown[]) => { x.forEach(v => { if (typeof v !== 'function') structuredClone(v); }); return f(...x); }; }
const ctx = vm.createContext({ document, api, console: appConsole, Intl, URL, Image: function () {}, confirm: () => true, alert() {}, setTimeout, clearTimeout, setInterval, clearInterval, performance });
ctx.__ready = true; ctx.window = ctx; ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
for (const f of require('./renderer-scripts.cjs').expand(['listnum.js', 'bop.js', 'weather.js', 'tyretemperature.js', 'tyrewear.js', 'safetycar.js', 'pushsave.js', 'racelimit.js', 'endurance.js', 'failures.js', 'damage.js', 'multiclass.js', 'virtualrival.js', 'engine.js', 'heats.js', 'championship.js', 'champpoints.js', 'season.js', 'tokens.js', 'speed.js', 'distance.js','stats.js','homestats.js','carstats.js','viewset.js','picture.js','uiscale.js','depth.js','theme.js','banner.js', 'icons.js', 'delta.js','avatars.js', 'picmemo.js', 'weatherwidgets.js', 'tyrewidgets.js', 'pacewidgets.js', 'boardorder.js', 'strategywidgets.js', 'pitwidgets.js', 'allinone.js', 'chartextras.js', 'chartwidgets.js', 'widgets.js', 'frame.js', 'laphighlights.js', 'widgetview.js', 'backdrop.js','audiocalls.js','announcer.js','sound.js', 'timing.js', 'rows.js', 'richtext.js', 'racereport.js', 'report.js', 'canvas.js', 'liveshare.js','widgetpreview.js', 'review.js', 'adjustpad.js', 'adjustui.js', 'dirfolder.js', 'penaltyui.js', 'championshipwords.js', 'padui.js','livegrid.js', 'homegrid.js', 'drivergrid.js', 'homecards.js', 'liveview.js', 'setupwords.js', 'systemwords.js', 'formui.js', 'railform.js', 'temperatureeditor.js', 'database.js', 'landing.js', 'race.js', 'undo.js', 'editordata.js', 'editor.js', 'charteditor.js','tokenui.js', 'bopui.js', 'enduranceui.js', 'damageui.js', 'weatherui.js', 'tyreui.js', 'pushsaveui.js', 'virtualrivalui.js', 'championshipui.js', 'audiostudio.js','audioedit.js','widgetbuilder.js','transferui.js','themeui.js','hardware.js','hardwarepage.js', 'app.js'])) vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
const run = <T = unknown>(s: string): T => vm.runInContext(s, ctx), E = (id: string) => document.getElementById(id);
const say = (m: string, c: boolean | null) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (cond: () => unknown, ms = 8000) => { for (let t = 0; t < ms && !cond(); t += 25) await wait(25); };
const key = (k: string) => run<{ key(e: object): unknown }>('live').key({ key: k, target: { matches: () => false }, preventDefault() {} });
const phase = () => run<string>('live.phase');
const rows = (...ids: number[]) => ids.map(i => ({ driverId: 'd' + i, carId: 'c' + i }));
const openRace = async (setup: Record<string, unknown>, track: unknown, r: unknown, extra: Record<string, unknown> = {}) => { setup = { restartAfterRed: 'resume', ...setup }; run(`state.speed=40; state.autoFinalize = true; state.race=${JSON.stringify({ setup, track, rows: r, ...extra })}; state.tab='race'`); await run('render()'); await wait(30); };
const eng = () => run<DamageScreenRace>('live.engine()');

const events = (type: string) => eng().events.filter((e: SF.RaceEvent) => e.type === type);
const give = (lane: number, n: number) => E('dmpanel').onclick({ target: { closest: () => ({ disabled: false, dataset: { n: String(n) }, blur() {}, closest: () => ({ dataset: { lane: String(lane) } }) }) } });
const car = (i: number) => eng().cars[i];
const view = () => run<DamageScreenView>('Damage.view(live.engine(), [0, 1], performance.now(), live.phase)');

(async () => {
  await wait(50); ctx.__sent = sent;
  store.damagesystems = [{ id: 'dm1', name: 'Standard', stop: 'overlap', deslotPoints: 1, latePoints: 1, earlyPoints: 1,
    levels: [{ name: 'Light damage', from: 3, seconds: 0.2, urgency: 'whenever', within: 0, action: 'repair' }, { name: 'Heavy damage', from: 9, seconds: 0.2, urgency: 'asap', within: 2, action: 'repair' }, { name: 'Critical damage', from: 10, seconds: 0, urgency: 'asap', within: 1, action: 'retire' }],
    incidents: [{ name: 'Contact', points: 2 }, { name: 'Hard crash', points: 4 }] }];
  store.penaltysystems = [{ id: 'p1', name: 'Standard', everyPoints: 5, everySeconds: 5 }];
  const dsetup = (over?: Record<string, unknown>) => ({ id: 'ds1', name: 'Damage race', sessionType: 'race', laps: 5, endRule: 'all', damageSystem: 'dm1', penaltySystem: 'p1', pitHold: 0.1, layout: '', ...over });
  const track = { ...store.tracks[0], deslotTime: 0 };
  const lapOn = async (lane: number) => { key(String(lane + 1)); await wait(80); };
  const give1 = async (lane: number, n: number) => { await give(lane, n); await wait(20); };

  // ---------- the race with a Damage System ----------
  await openRace(dsetup(), track, rows(1, 2));
  say('the race has the rules of the Damage System: three levels, two incidents, and no deslot time (the track has none)', eng().damage && eng().damage.levels.map((l) => l.name).join() === 'Light damage,Heavy damage,Critical damage' && eng().damage.incidents.map((x) => x.name + x.points).join() === 'Contact2,Hard crash4' && eng().damage.deslotMs === 0);
  say('...the damage panel is there, with a button for every incident and for taking points back', !!run('live.dmPanel') && E('dmpanel').hidden === false && E('dmpanel').innerHTML.includes('Contact +2') && E('dmpanel').innerHTML.includes('Hard crash +4') && E('dmpanel').innerHTML.includes('Take back one damage point on car 1'));
  say('...before the start no damage can be given, and the panel says nothing is to be given or taken', eng().addDamage(0, 2, 10) === false && view().rows.every((r) => !r.give && !r.take));
  key(' '); await until(() => phase() === 'running', 5000); await wait(60);
  say('while racing the buttons can give, but not take back where there is no damage', view().rows.every((r) => r.give && !r.take && r.points === 0 && r.chip === 'No damage'));
  await give1(0, 2);
  say('the button "Contact +2" gives lane 1 two damage points (not lane 2), logged as a damage event', car(0).dmg === 2 && car(1).dmg === 0 && events('damage').length === 1 && events('damage')[0].delta === 2 && events('damage')[0].car === 0);
  say('...the panel now shows them: "Minor damage" below the first level, and the points can be taken back', view().rows[0].points === 2 && view().rows[0].chip === 'Minor damage' && view().rows[0].take === true && view().rows[1].take === false);
  await give1(0, 2);
  say('four points is Light damage: pit whenever you can, 0.2 seconds in the pits; the level is logged once', car(0).dmg === 4 && view().rows[0].chip === 'Light damage' && /^Pit whenever you can, 0.2 seconds in the pits$/.test(view().rows[0].note) && events('damagelevel').length === 1 && view().rows[0].kind === 'amber');
  await give1(0, -1);
  say('"-1" takes a point back (3: still Light damage)', car(0).dmg === 3 && view().rows[0].chip === 'Light damage');
  api.liveCommand({ type: 'damage', lane: 1, n: 4 }); await wait(60);
  say('the Race Director page gives damage by command: lane 2 has 4 points, and a lane that does not exist, nothing or a strange number do nothing', car(1).dmg === 4 && (api.liveCommand({ type: 'damage', lane: 9, n: 2 }), api.liveCommand({ type: 'damage', lane: 0, n: 0 }), api.liveCommand({ type: 'damage', n: 2 }), api.liveCommand({ type: 'damage', lane: 0, n: 'x' }), true));
  await wait(60);
  say('...(and nothing else changed)', car(0).dmg === 3 && car(1).dmg === 4 && events('damage').length === 4);
  await wait(300);
  say('what is shared with the other windows: the rules in the settings and the damage of the cars', sent.stat!.cfg.damage && sent.stat!.cfg.damage.levels.length === 3 && !('rnd' in sent.stat!.cfg) && sent.dyn!.cars[0].dmg === 3 && sent.dyn!.cars[1].dmg === 4 && sent.dyn!.cars[1].dmgLvl === 0);
  say('...and a race that is continued after a crash keeps the damage (the snapshot of the race has it)', kept.snap && JSON.stringify(kept.snap).includes('"dmg":3') && JSON.stringify(kept.snap).includes('"dmg":4'));

  // the repair: lane 1 goes to the pits, stands still for 0.2 seconds, and the damage is gone
  run('live.pitBtns[0].b.onclick()'); await wait(60);
  say('on the sensor, before the pit stop has started, nothing is repaired', car(0).dmg === 3 && events('repaired').length === 0);
  await until(() => car(0).dmg === 0, 3000); // (the repair's 0.2 s on the race clock: a busy processor only makes the wait longer)
  say('standing long enough in the pits repairs the car: no damage, one repair, "repaired" is logged with the time', car(0).dmg === 0 && car(0).repairs.length === 1 && events('repaired').length === 1 && events('repaired')[0].car === 0 && events('repaired')[0].ms! >= 190 && view().rows[0].chip === 'No damage');
  run('live.pitBtns[0].b.onclick()'); await wait(40);
  say('...leaving afterwards costs nothing', car(0).points === 0 && events('repairearly').length === 0);

  // leaving too early: the damage stays, and there is a penalty point
  await give1(0, 4);
  run('live.pitBtns[0].b.onclick()'); await wait(150);
  run('live.pitBtns[0].b.onclick()'); await wait(60);
  say('a car that leaves the pits before the repair is done keeps its damage and gets a penalty point', car(0).dmg === 4 && car(0).points === 1 && events('repairearly').length === 1);

  // a hard crash: critical damage, and the car is retired when it stops in the pits
  await give1(0, 4); await give1(0, 4); await give1(0, 2);
  say('ten points is Critical damage: the car should come in to retire (laps keep counting until it stops in the pits)', car(0).dmg === 14 && view().rows[0].chip === 'Critical damage' && view().rows[0].note.includes('the car is retired') && !car(0).done);
  await lapOn(0);
  say('...it still counts laps', car(0).laps.length >= 1 && !car(0).done);
  run('live.pitBtns[0].b.onclick()'); await until(() => car(0).dmgOut === 'retire', 3000);
  say('on the sensor in the pits it is retired by damage: out of the race, with its result kept', car(0).dmgOut === 'retire' && car(0).done === true && car(0).retired === true && events('damageout').length === 1 && view().rows[0].chip === 'Retired' && view().rows[0].give === false);
  say('...a retired car takes no more damage', (await give1(0, 2), car(0).dmg === 14));
  run('live.pitBtns[0].b.onclick()'); await wait(40);
  for (let n = 0; n < 10 && car(1).laps.length < 5; n++) await lapOn(1);
  await wait(100); await until(() => phase() === 'finished', 5000); await wait(200);
  const s1 = saved[0] && saved[0][0];
  say('the race is saved: the damage note and the figures of every car, and the retired one is marked as out by damage', saved.length === 1 && s1.standings.length === 2);
  const out = s1.standings.find((x: DamageScreenSavedRow) => x.damageOut), other = s1.standings.find((x: DamageScreenSavedRow) => !x.damageOut);
  say('...the car that damage put out: retired, with the note, the points, the repair and the time in the pits', out && out.retired === true && out.damageOut === 'retire' && out.damagePoints === 18 && out.repairs === 1 && out.repairMs >= 190 && /retired by damage/.test(out.damageNote) && /1 repair/.test(out.damageNote) && /left the pits too early once/.test(out.damageNote) && /late for the pits once/.test(out.damageNote));
  say('...the other car: its points and what was not repaired', other && /^4 damage points, 4 damage points not repaired$/.test(other.damageNote) && !other.damageOut);
  say('...the results say why a car is out (not "out of fuel")', run(`Stats.outText(${JSON.stringify(out)})`) === 'retired, too much damage' && run<string>(`Stats.notesText(${JSON.stringify(other)})`).startsWith('Damage: '));
  say('...and its penalty points (one for leaving early, one for being late for the pits) are in the result', out.penaltyPoints === 2);
  run('state.race = null; live = null'); saved.length = 0;

  // ---------- the automatic deslot: a lap that is slower than the deslot time of the track ----------
  await openRace(dsetup({ id: 'ds2' }), { ...track, deslotTime: 0.35 }, rows(1, 2));
  say('the deslot time of the track is in the rules of the race (in milliseconds)', eng().damage.deslotMs === 350 && eng().damage.deslotPoints === 1);
  key(' '); await until(() => phase() === 'running', 5000); await wait(450);
  await lapOn(0);
  say('a first lap slower than the deslot time is a deslot: one damage point, logged as a deslot', car(0).dmg === 1 && events('damage').length === 1 && events('damage')[0].why === 'deslot');
  await lapOn(0); await lapOn(0);
  say('...quick laps after it give nothing more', car(0).dmg === 1);
  await wait(450); await lapOn(0);
  say('...another slow lap is another deslot (2 points), lane 2 has none', car(0).dmg === 2 && car(1).dmg === 0);
  run('state.race = null; live = null'); saved.length = 0;

  // ---------- a race without a Damage System ----------
  await openRace(dsetup({ id: 'ds3', damageSystem: '' }), { ...track, deslotTime: 0.35 }, rows(1, 2));
  say('a race without a Damage System has no damage, no panel, and a slow lap is no deslot', eng().damage === null && !run('live.dmPanel'));
  key(' '); await until(() => phase() === 'running', 5000); await wait(450); await lapOn(0);
  say('...nothing is given, and the Race Director command does nothing', car(0).dmg === 0 && (api.liveCommand({ type: 'damage', lane: 0, n: 2 }), await wait(60), car(0).dmg === 0));
  run('state.race = null; live = null');


  // ---------- 1.13.0: the Adjust panel on the Race tab: the pads of the Race Director page, for the race in this window ----------
  const adjFakes = () => { // (stand-in buttons for the panel: the fake page does not parse HTML)
    const mkb = (dataset: Record<string, string>, extra: Record<string, unknown> = {}): { dataset: Record<string, string>; disabled: boolean; hidden: boolean; [field: string]: unknown } => ({ dataset, disabled: false, hidden: false, ...extra });
    const laneB = [0, 1].map(l => mkb({ adjLane: String(l) }, { setAttribute(k: string, v: string) { this[k] = v; }, querySelector: () => ({ textContent: '' }) }));
    const pads = ['points', 'damage', 'time', 'laps', 'champ'].map(id => ({ dataset: { pad: id }, hidden: false, btns: [mkb({ sign: '1' }), mkb({ sign: '-1' })], querySelectorAll() { return this.btns; } }));
    const undoB = mkb({}), layB = ['h', 'v'].map(v => mkb({ adjLayout: v }, { setAttribute(k: string, x: string) { this[k] = x; } }));
    E('adjpanel').querySelectorAll = (sel: string) => (sel === '[data-adj-lane]' ? laneB : sel === '.pad' ? pads : sel === '[data-adj-undo]' ? [undoB] : sel === '[data-adj-layout]' ? layB : []);
    const clickA = async (sel: string, dataset: Record<string, string>, extra: Record<string, unknown> = {}) => { E('adjpanel').onclick({ target: { closest: (x: string) => (x === sel ? { dataset, disabled: false, ...extra } : null) } }); await wait(20); };
    return { laneB, pads, undoB, layB, clickA };
  };
  await openRace(dsetup({ id: 'ds4' }), track, rows(1, 2));
  {
    const A = adjFakes();
    say('a race with penalty and damage systems has an Adjust folder on the Race tab (no button to open it any more), but it says the pads work once the race runs', !!run('live.adjPanel') && E('fd-adjust').hidden === false && !fs.readFileSync(R + 'renderer/race.js', 'utf8').includes('id="adjbtn"') && E('radj-who').textContent.includes('running or paused'));
    key(' '); await until(() => phase() === 'running', 5000); await wait(80);
    const box = E('adjpanel').innerHTML;
    say('while the race runs the folder is there with a button for every lane, the five pads in order, Undo and the layout buttons (the folder has the name, the panel needs no title)', E('fd-adjust').hidden === false && !box.includes('<strong>Adjust</strong>') && ['data-adj-lane="0"', 'data-adj-lane="1"'].every(x => box.includes(x))
      && ['points', 'damage', 'time', 'laps', 'champ'].map(g => box.indexOf(`data-pad="${g}"`)).every((x, i, a) => x > 0 && (i === 0 || x > a[i - 1])) && box.includes('data-adj-undo') && box.includes('data-adj-layout="v"') && box.includes('pad-h'));
    say('...no lane is picked yet: it says so, every pad and Undo are switched off', E('radj-who').textContent.includes('Choose a car') && A.pads.every(p => p.btns.every(b => b.disabled)) && A.undoB.disabled === true && E('radj-last').textContent === 'Nothing adjusted yet.');
    say('...the pads of this race: penalty points, damage points, time and laps; no championship points (no heat race)', A.pads.map(p => p.hidden).join() === 'false,false,false,false,true');
    const nm = car(1).driverName;
    await A.clickA('[data-adj-lane]', { adjLane: '1' });
    say('picking lane 2 shows "Car 2 · driver", marks the button and switches the pads on (nothing to take back yet: penalty minus, damage minus)', E('radj-who').textContent === `Car 2 · ${nm}` && A.laneB[1]['aria-pressed'] === 'true' && A.laneB[0]['aria-pressed'] === 'false'
      && A.pads[0].btns[0].disabled === false && A.pads[0].btns[1].disabled === true && A.pads[1].btns[0].disabled === false && A.pads[1].btns[1].disabled === true && A.pads[2].btns.every(b => !b.disabled));
    await A.clickA('[data-pad-do]', { padDo: 'time', v: '10', sign: '1' });
    say('+10 s adds ten seconds to lane 2 straight away (no command round trip), and the line says so, with Undo ready', car(1).adjMs === 10000 && car(0).adjMs === 0 && E('radj-last').textContent === `Last: +10 s to ${nm}` && A.undoB.disabled === false);
    await A.clickA('[data-pad-do]', { padDo: 'laps', v: '2', sign: '1' });
    say('+2 laps: the standings count them', car(1).adjLaps === 2 && eng().lapsOf(car(1)) === car(1).laps.length + 2 && E('radj-last').textContent === `Last: +2 laps to ${nm}`);
    await A.clickA('[data-pad-do]', { padDo: 'points', v: '2', sign: '1' });
    say('+2 penalty points (the penalty system), and now the minus button is on', car(1).points === 2 && A.pads[0].btns[1].disabled === false);
    await A.clickA('[data-pad-do]', { padDo: 'damage', v: '2', sign: '1' });
    say('+2 damage points go through the damage system (logged as damage), and the damage minus is on', car(1).dmg === 2 && events('damage').length === 1 && events('damage')[0].why === 'director' && A.pads[1].btns[1].disabled === false);
    await A.clickA('[data-pad-do]', { padDo: 'points', v: '5', sign: '-1' });
    say('−5 penalty points takes the car to zero, not below it', car(1).points === 0 && E('radj-last').textContent === `Last: −5 penalty points from ${nm}`);
    await A.clickA('[data-adj-undo]', {});
    say('Undo takes back what really happened (the two points that went, not five), and the line names the press that was undone', car(1).points === 2 && E('radj-last').textContent === `Undone: −5 penalty points from ${nm}`);
    for (let n = 0; n < 4; n++) await A.clickA('[data-adj-undo]', {});
    say('...the rest one by one: damage, penalty points, laps and time are back where they were, and nothing is left to undo', car(1).dmg === 0 && car(1).points === 0 && car(1).adjLaps === 0 && car(1).adjMs === 0 && A.undoB.disabled === true);
    await A.clickA('[data-adj-undo]', {});
    await A.clickA('[data-pad-do]', { padDo: 'time', sign: '1', other: '1' }, { closest: () => ({ querySelector: () => ({ value: '2.5' }) }) });
    say('Undo with nothing to undo does nothing; the field for another amount works the same: 2.5 s', car(1).adjMs === 2500 && E('radj-last').textContent === `Last: +2.5 s to ${nm}`);
    await A.clickA('[data-pad-do]', { padDo: 'time', sign: '1', other: '1' }, { closest: () => ({ querySelector: () => ({ value: '' }) }) });
    say('...an empty field does nothing', car(1).adjMs === 2500);
    await A.clickA('[data-adj-layout]', { adjLayout: 'v' }); await wait(60);
    say('Vertical: the layout is saved in the settings and the pads are drawn as rows', run('state.settings.padLayout') === 'v' && E('adjpanel').innerHTML.includes('pad-v') && !E('adjpanel').innerHTML.includes('pad-h'));
    await A.clickA('[data-adj-layout]', { adjLayout: 'h' }); await wait(60);
    say('...and Horizontal again', run('state.settings.padLayout') === 'h' && E('adjpanel').innerHTML.includes('pad-h'));
    await A.clickA('[data-adj-lane]', { adjLane: '0' });
    say('another lane can be picked (the pads act on lane 1 then)', E('radj-who').textContent === `Car 1 · ${car(0).driverName}`);
    run('live.actions.pause()'); await wait(60);
    await A.clickA('[data-pad-do]', { padDo: 'laps', v: '1', sign: '1' });
    say('the pads work while the race is paused, too', phase() === 'paused' && E('fd-adjust').hidden === false && car(0).adjLaps === 1);
    run('live.actions.pause()'); await wait(60);
  }
  run('state.race = null; live = null'); saved.length = 0;

  // a race with a penalty system but no Damage System has no damage pad; a practice without either has no Adjust button at all; a Time Token Session has no panel
  await openRace(dsetup({ id: 'ds5', damageSystem: '' }), track, rows(1, 2));
  {
    const A = adjFakes();
    key(' '); await until(() => phase() === 'running', 5000); await wait(80);
    say('without a Damage System the damage pad is hidden (penalty points, time and laps are there)', A.pads.map(p => p.hidden).join() === 'false,true,false,false,true');
  }
  run('state.race = null; live = null'); saved.length = 0;
  await openRace(dsetup({ id: 'ds6', sessionType: 'practice', duration: 5, damageSystem: '', penaltySystem: '' }), track, rows(1, 2));
  key(' '); await until(() => phase() === 'running', 5000); await wait(80);
  say('a practice has nothing to adjust (no penalty system, no damage system, no race time): no Adjust folder', !!run('live.adjPanel') && E('fd-adjust').hidden === true);
  run('state.race = null; live = null'); saved.length = 0;

  // ---------- a heat-based race (1.23.0): every heat starts without damage; the saved heats and the standings say what the damage did ----------
  {
    await openRace(dsetup({ id: 'ds7', name: 'Damage heats', sessionType: 'heats', heatBy: 'laps', laps: 2, heatPlan: 'manual', heats: 2, resultBy: 'laps' }), track, rows(1, 2));
    key(' '); await until(() => phase() === 'running', 5000); await wait(60);
    const onLane1 = () => eng().cars.find((c: SF.Car) => c.lane === 0)!; // (the car on lane 1: the lanes are drawn for every heat, so it can be either driver)
    const p1 = onLane1().participant!;
    await give1(0, 4);
    run('live.pitBtns[0].b.onclick()'); await wait(400); run('live.pitBtns[0].b.onclick()'); await wait(40); // (repaired, then away again)
    await give1(0, 2);
    for (let n = 0; n < 3; n++) { key('1'); key('2'); await wait(80); }
    await until(() => phase() === 'between', 4000); await wait(100);
    key(' '); await until(() => phase() === 'running', 4000); await wait(60);
    const p2 = onLane1().participant!;
    say('the next heat starts without damage (the damage of the first heat is in the result of that heat)', onLane1().dmg === 0 && onLane1().dmgTotal === 0 && onLane1().repairs.length === 0);
    await give1(0, 4); await give1(0, 4); await give1(0, 4);
    run('live.pitBtns[0].b.onclick()'); await wait(300);
    for (let n = 0; n < 3; n++) { key('2'); await wait(80); } // (the other car drives the heat to its end)
    await until(() => phase() === 'finished', 4000); await wait(200);
    const s2 = saved.at(-1) && saved.at(-1)![0], hr = (s2 && s2.heatResults) || [], rowOf = (h: number, p: number) => ((hr[h] || {}).rows || []).find((x: DamageScreenSavedRow) => x.participant === p) || {};
    const q1 = 1 - p1, q2 = 1 - p2, stOf = (p: number) => ((s2 && s2.standings) || []).find((x: DamageScreenSavedRow) => x.driverId === 'd' + (p + 1)) || {};
    say('the heats are saved with what the damage did to each car in that heat: the note and the figures (a car without damage has none)', hr.length === 2 && /^6 damage points, 1 repair \(\d+(\.\d)? seconds? in the pits\), 2 damage points not repaired$/.test(rowOf(0, p1).damageNote) && rowOf(0, p1).damagePoints === 6 && rowOf(0, p1).repairs === 1 && rowOf(0, p1).repairMs >= 190 && !('damageOut' in rowOf(0, p1)) && !('damageNote' in rowOf(0, q1)) && !('damageNote' in rowOf(1, q2)));
    say('...the heat that damage put a car out of says so', rowOf(1, p2).damageNote === '12 damage points, retired by damage' && rowOf(1, p2).damageOut === 'retire' && rowOf(1, p2).damagePoints === 12 && rowOf(1, p2).repairs === 0);
    const inPits = '\\d+(\\.\\d)? seconds? in the pits', mine = stOf(p1), other = stOf(q1);
    say('the standings add up the damage of every driver (and a driver without damage has no note)', p1 !== p2
      ? new RegExp(`^6 damage points in 1 heat, 1 repair \\(${inPits}\\)$`).test(mine.damageNote) && mine.damagePoints === 6 && mine.repairs === 1 && mine.repairMs >= 190 && stOf(p2).damageNote === '12 damage points in 1 heat, retired by damage in 1 heat' && stOf(p2).damagePoints === 12 && stOf(p2).repairs === 0
      : new RegExp(`^18 damage points in 2 heats, 1 repair \\(${inPits}\\), retired by damage in 1 heat$`).test(mine.damageNote) && mine.damagePoints === 18 && mine.repairs === 1 && mine.repairMs >= 190 && !('damageNote' in other) && !('damagePoints' in other));
    say('...the results table shows it behind the name, in the lines of the heats too', run<string>(`Stats.notesText(${JSON.stringify(stOf(p2))})`).startsWith('Damage: ') && run<string>(`Stats.notesText(${JSON.stringify(stOf(p2))})`).includes('retired by damage in 1 heat') && run(`Stats.notesText(${JSON.stringify(rowOf(1, p2))})`) === 'Damage: 12 damage points, retired by damage');
    run('state.race = null; live = null'); saved.length = 0;
  }

  reachedEnd = true;
  console.log(fails ? fails + ' DAMAGE SCREEN TESTS FAILED' : 'ALL DAMAGE SCREEN TESTS PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
