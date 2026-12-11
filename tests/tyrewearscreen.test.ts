// 1.40.0: Tyre Wear on screen: the Tyre Wear Systems page (a sub-tab of Race Setup between Damage Systems and Weather Systems) and its form (the tyre table, the weather table, the grip curve),
// the race setup field, the engine the race window builds, the Tyre Change folder (life, grip effect, what is left, the state) and what is shared with the other windows, against a stand-in for the app window.
const vm = require('vm'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..') + '/';
const schema = require(R + 'schema.js');
/** the fake app interface: a stand-in for every api call the page makes; the tests add some */
interface TwFakeApi {
  [call: string]: (...args: any[]) => any; // any: test fake (a stand-in takes what its app call takes); any: test fake (and returns what it returns)
}
/** what the race window shares with other windows (as plain text, like the real link) */
interface TwSent {
  stat: { cfg: SF.Race['cfg'] } | null;
  dyn: { cars: SF.Car[]; twTeams?: unknown } | null;
  n: number;
  last: unknown;
  log: unknown[];
  gaps: number;
}
/** a stint of a car's tyres (engine.ts twStint), with the heat it was in (a heat race) */
type TwStint = SF.TyreStint & { heat?: number };
/** a car's tyres as the race window adds them up over the heats (live.tyreBy) */
interface TwTyreTally {
  stints: TwStint[];
  stops: number;
  worn: number;
  ms: number;
}
/** the tyres of a row of a saved result (race.ts, from the engine's twStintsOf) */
interface TwSavedTyres extends TwTyreTally {
  last: string;
  unit: string;
  warn: number;
  crit: number;
}
/** a row of a saved result of a race with a Tyre Wear System (the tests of a race without one check that it has no tyres) */
interface TwSavedRow extends SF.Standing {
  tyres: TwSavedTyres;
}
/** a session the stand-in saveSession was handed */
interface TwSavedSession extends SF.NewSession {
  standings: TwSavedRow[];
}
/** a tyre wear system as the form saves it (api.add): every field cleaned */
interface TwSavedSystem {
  name: string;
  tyres: Record<string, { wear: number; bonus: number }>;
  mult: Record<string, Record<string, number>>;
  unit: string;
  zero: string;
  zeroPoints: number;
  changeSeconds: number;
  stop: string;
  practice: string;
  warn: number;
  crit: number;
  setsMode: string;
  sets: Record<string, number>;
}
/** a car of the race window's engine with Tyre Wear: it always has its sets */
interface TwCar extends SF.Car {
  twSets: Record<string, number>;
}
/** the race window's engine (live.engine()), the parts these tests read; tyrewear is null in a race without a system (the tests compare it before they read it) */
interface TwEngine {
  cars: TwCar[];
  tyrewear: SF.TyreWearSettings;
  fuel: SF.FuelSettings;
  twOf(i: number, t: number): SF.TyreView & { next: { kind: string } };
  mandOf: SF.Race['mandOf'];
  block(i: number, t: number): boolean;
  unblock(i: number, t: number): boolean;
}
/** isShown (editor.ts): whether a field of a form is asked, given the values of the others */
type TwIsShown = (f: SF.SchemaPickFieldDef, get: (k: string) => unknown) => boolean;
/** a part of a row of the Tyre Change folder (the fakes below) */
interface TwPart {
  textContent: string;
  style: Record<string, string>;
  dataset: Record<string, string>;
  className: string;
  classList: { add(): void; remove(): void };
  hidden?: boolean;
}
/** the select of a lane's own tyre (the fakes below) */
interface TwOwnSelect {
  value: string;
  disabled: boolean;
}
/** the parts of a row of the Tyre Change folder, by their data-ty name, and the select of its tyre */
type TwLaneParts = Record<string, TwPart> & { own?: TwOwnSelect };
/** a chip of the sets that are left (the fakes below) */
interface TwChip {
  classes: Set<string>;
  classList: { toggle(k: string, on: boolean): void };
  querySelector: () => TwPart;
  n: TwPart;
}
/** the list of the next stop of a lane (the fakes below) */
interface TwNextList {
  value: string;
  disabled: boolean;
  options: { value: string; textContent: string; disabled: boolean; hidden: boolean }[];
}
/** TyrePanel (renderer/tyreui.js): builds the Tyre Change folder into a box */
interface TwTyrePanel {
  build(box: unknown, o: unknown): { update(): void };
}
/** the snapshot of a race that is interrupted (api.saveResume): in a heat race the tyres of the heats that are done */
interface TwResume {
  heat?: { tyreBy: [unknown, TwTyreTally][] };
}
let fails = 0;
process.on('unhandledRejection', (e: unknown) => { console.log('UNHANDLED:', (e as Error).stack || (e as Error).message); process.exit(1); });
const mk = (): SF.ScreenTestElement => new Proxy({ innerHTML: '', style: {}, dataset: {}, hidden: false, value: '', checked: false, disabled: false, classList: { add() {}, remove() {}, toggle() {} } },
  { get: (t, k) => (k in t ? (t as Record<PropertyKey, unknown>)[k] : k === 'parentElement' ? mk() : () => mk()), set: (t, k, v) => { (t as Record<PropertyKey, unknown>)[k] = v; return true; } });
const els: Record<string, SF.ScreenTestElement> = {};
const keyListeners = new Set(); const document = { addEventListener(t: string, f: unknown) { if (t === 'keydown') keyListeners.add(f); }, removeEventListener(t: string, f: unknown) { if (t === 'keydown') keyListeners.delete(f); }, querySelector: () => mk(), querySelectorAll: () => [mk(), mk(), mk()],
  getElementById: (id: string) => els[id] || (els[id] = mk()), documentElement: { dataset: {}, style: { setProperty() {} } }, body: { contains: () => true }, createElement: () => mk() };
const store: Record<string, SF.RecordBase[]> = {
  tracks: [{ id: 't1', name: 'Living room', lanes: 2 }, { id: 't4', name: 'Big track', lanes: 4 }],
  drivers: [{ id: 'd1', name: 'Alex', nickname: 'Speedy', flag: 'NL' }, { id: 'd2', name: 'Sam' }, { id: 'd3', name: 'Kim' }, { id: 'd4', name: 'Lee' }],
  slotcars: [1, 2, 3, 4].map(i => ({ id: 'c' + i, brand: 'Car' + i, ...(i === 1 ? { tyreCompound: 'S' } : {}) })), racesetups: [], weathersystems: [], fuelrules: [{ id: 'f1', name: 'Standard', tank: 100, perLap: 2, rate: 10, empty: 'retire' }], layouts: [], rowdesigns: [], sessions: [], laps: []
};
const saved: [TwSavedSession, unknown][] = [], added: [string, TwSavedSystem][] = [], updated = [];
const sent: TwSent = { stat: null, dyn: null, n: 0, last: null, log: [], gaps: 0 }, cbs: SF.ScreenTestListeners = { stat: [], dyn: [], cmd: [] }, cmds = []; // what the race window shares with other windows (as plain text, like the real link)
// like the app does: the messages of the race window are put together into the whole state (sent.dyn), which a window that opens late is given; sent.last is the last message as it was sent
const merge = (state: unknown, m: unknown) => vm.runInContext('LiveShare', ctx).applyDynamic(state, m);
const api: TwFakeApi = { liveStatic: (s: unknown) => { sent.stat = JSON.parse(JSON.stringify(structuredClone(s))); sent.dyn = null; sent.last = null; }, livePush: (d: unknown) => { const m: unknown = JSON.parse(JSON.stringify(structuredClone(d))); sent.last = m; sent.log.push(m); sent.n++; const r = merge(sent.dyn, m); if (r.ok) { if (!r.stale) sent.dyn = r.state; } else { sent.dyn = null; sent.gaps++; } },
  liveGet: async () => JSON.parse(JSON.stringify({ stat: sent.stat, dyn: sent.dyn })), onLive: (f: SF.ScreenTestListener) => { cbs.dyn.push(f); return () => {}; }, onLiveStatic: (f: SF.ScreenTestListener) => { cbs.stat.push(f); return () => {}; }, liveOpen: async () => ({ second: true }), liveCommand: (c: unknown) => { cmds.push(c); cbs.cmd.forEach((f) => f(JSON.parse(JSON.stringify(c)))); }, onCommand: (f: SF.ScreenTestListener) => { cbs.cmd.push(f); return () => { cbs.cmd = cbs.cmd.filter((x) => x !== f); }; },
  schema: async () => schema, getSettings: async () => ({ theme: 'dark', rules: 'Be kind. No bumping.' }), setSettings: async (p: SF.Settings) => ({ ...(ctx.__ready ? vm.runInContext('state.settings', ctx) : {}), ...p }), dbPath: async () => 'x',
  list: async (e: string) => JSON.parse(JSON.stringify(store[e] || [])), customFields: async () => [], linkedLaps: async () => 0,
  saveSession: async (s: TwSavedSession, l: unknown) => { saved.push([s, l]); }, add: async (e: string, rec: TwSavedSystem) => { added.push([e, rec]); return {}; }, update: async (e: string, id: unknown, rec: unknown) => { updated.push([e, id, rec]); return {}; }, remove: async () => {} };
// the app reports a screen that could not be drawn with console.error: that is a failed test (unless the test expects it)
const appConsole = { ...console, expected: false, seen: 0, error: (...a: unknown[]) => { if (appConsole.expected) { appConsole.seen++; return; } console.log('FAIL the app reported an error: ' + a.map(x => (x && (x as Error).stack) || x).join(' ').slice(0, 300)); fails++; } };
// the real app passes everything through Electron's structured clone, which refuses a function ("An object could not be cloned"): every call of the app interface is checked the same way here
for (const k of Object.keys(api)) { const f = api[k]; if (typeof f === 'function') api[k] = (...x: unknown[]) => { x.forEach(v => { if (typeof v !== 'function') structuredClone(v); }); return f(...x); }; }
const ctx = vm.createContext({ document, api, console: appConsole, Intl, URL, Image: function () {}, confirm: () => true, alert() {}, setTimeout, clearTimeout, setInterval, clearInterval, performance });
ctx.__ready = true; ctx.window = ctx; ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
for (const f of require('./renderer-scripts.cjs').expand(['listnum.js', 'bop.js', 'weather.js', 'tyretemperature.js', 'tyrewear.js', 'safetycar.js', 'pushsave.js', 'racelimit.js', 'endurance.js', 'failures.js', 'damage.js', 'multiclass.js', 'virtualrival.js', 'engine.js', 'heats.js', 'rotation.js', 'championship.js', 'champpoints.js', 'season.js', 'tokens.js', 'speed.js', 'distance.js','stats.js','homestats.js','carstats.js','viewset.js','picture.js','uiscale.js','depth.js','theme.js','banner.js', 'icons.js', 'delta.js','avatars.js', 'picmemo.js', 'weatherwidgets.js', 'tyrewidgets.js', 'pacewidgets.js', 'boardorder.js', 'strategywidgets.js', 'pitwidgets.js', 'allinone.js', 'chartextras.js', 'chartwidgets.js', 'widgets.js', 'frame.js', 'laphighlights.js', 'widgetview.js', 'backdrop.js','audiocalls.js','announcer.js','sound.js', 'timing.js', 'rows.js', 'richtext.js', 'canvas.js', 'liveshare.js','widgetpreview.js', 'review.js', 'adjustpad.js', 'adjustui.js', 'dirfolder.js', 'penaltyui.js', 'rotationwords.js', 'championshipwords.js', 'rotationdrag.js','padui.js','livegrid.js', 'homegrid.js', 'drivergrid.js', 'homecards.js', 'liveview.js', 'setupwords.js', 'systemwords.js', 'formui.js', 'railform.js', 'temperatureeditor.js', 'database.js', 'landing.js', 'race.js', 'undo.js', 'editordata.js', 'editor.js', 'charteditor.js','tokenui.js', 'bopui.js', 'damageui.js', 'weatherui.js', 'tyreui.js', 'pushsaveui.js', 'virtualrivalui.js', 'rotationui.js', 'championshipui.js', 'audiostudio.js','audioedit.js','widgetbuilder.js','transferui.js','themeui.js','hardware.js','hardwarepage.js', 'dsui.js', 'app.js'])) vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
const run = <T = unknown>(s: string): T => vm.runInContext(s, ctx), E = (id: string) => document.getElementById(id);
const say = (m: string, c: boolean | null | undefined) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (cond: () => boolean, ms = 8000) => { for (let t = 0; t < ms && !cond(); t += 25) await wait(25); };
const key = (k: string) => run<{ key(ev: unknown): void }>('live').key({ key: k, target: { matches: () => false }, preventDefault() {} });
const phase = () => run<string>('live.phase');
const rows = (...ids: number[]) => ids.map(i => ({ driverId: 'd' + i, carId: 'c' + i }));
const openRace = async (setup: Record<string, unknown>, track: unknown, r: unknown, extra: Record<string, unknown> = {}) => { setup = { restartAfterRed: 'resume', ...setup }; run(`state.speed=40; state.race=${JSON.stringify({ setup, track, rows: r, ...extra })}; state.tab='race'`); await run('render()'); };
(async () => {
  await wait(50); run('state.autoFinalize = true'); ctx.__sent = sent;
  const eng = () => run<TwEngine>('live.engine()'), TW = () => vm.runInContext('TyreWear', ctx), same_ = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const rec = { id: 'tw1', name: 'Club tyres', unit: 'lap', zero: 'points', zeroPoints: 2, changeSeconds: 0, effect: 'on', eUse: 'on', eRate: 'on', eTank: 'off' };
  store.tyrewearsystems = [rec];
  store.penaltysystems = [{ id: 'p1', name: 'Points', timeRule: 'every', everyPoints: 5, everySeconds: 5 }];
  const setupTw = { id: 's-tw', name: 'Tyre race', sessionType: 'race', laps: 12, layout: '', lightsMin: 0, lightsMax: 0, fuelRules: 'f1', penaltySystem: 'p1', tyreWear: 'tw1', endRule: 'all', pitHold: 0.1 };

  // ---------- the Tyre Wear Systems page ----------
  run("state.settings = { theme: 'dark' }; state.tab = 'setup'; state.setupSub = 'tyrewear'"); await run('render()'); await wait(50);
  const tabs = E('setuptabs').innerHTML;
  say('Race Setup exposes Tyre Wear with all race systems before the remaining folders', tabs.includes('Tyre Wear Systems') && tabs.indexOf('Fuel Systems') < tabs.indexOf('Tyre Wear Systems') && tabs.indexOf('Penalty Systems') < tabs.indexOf('Tyre Wear Systems') && tabs.indexOf('Tyre Wear Systems') < tabs.indexOf('<span class="sslabel">Events</span>'));
  say('...it is not in the Database tab', !run<Record<string, { database?: unknown }>>('state.schema').tyrewearsystems.database && !(run<string>("typeof DB_TABS !== 'undefined' ? JSON.stringify(DB_TABS) : ''") || '').includes('tyrewear'));
  say('...with a note that says what a tyre wear system is, and that a race setup chooses one', E('setupnote').innerHTML.includes('A tyre wear system makes the tyres lose life') && E('setupnote').innerHTML.includes('Choose one in a race setup'));
  say('...the sets are listed and kept like the other rule sets (the page lists the sets of that kind)', E('setupmgr').innerHTML.includes('Club tyres') && run('state.schema.tyrewearsystems.plural') === 'Tyre wear systems');

  // ---------- the fields ----------
  { const F = run<SF.SchemaPickFieldDef[]>('state.schema.racesetups.fields'), isShown = run<TwIsShown>('isShown'), f = F.find((x) => x.key === 'tyreWear') as SF.SchemaPickFieldDef, shown = (type: string) => isShown(f, (k: string) => ({ sessionType: type } as Record<string, string>)[k]);
    say('a race setup has a Tyre wear system field in the rules: a choice of the systems, "No tyre wear" to begin with', f && f.group === 'rules' && f.type === 'ref' && f.ref === 'tyrewearsystems' && f.blank === 'No tyre wear' && f.hint!.includes('Every heat starts on fresh tyres'));
    say('...it is asked for every kind of racing and not for a Time Token Session', ['race', 'heats', 'endurance', 'practice', 'qualifying'].every(shown) && !shown('tokens'));
    const keys = F.map((x) => x.key); say('...it sits after Safety Car and before Weather, alongside the systems that affect it', keys.indexOf('safetyCar') < keys.indexOf('tyreWear') && keys.indexOf('tyreWear') < keys.indexOf('weather')); }
  { const fs = run<SF.SchemaPickFieldDef[]>('state.schema.tyrewearsystems.fields'), by = (k: string) => fs.find((x) => x.key === k) as SF.SchemaPickFieldDef, D = TW().DEFAULTS, shown = (key: string, r: Record<string, string>) => run<TwIsShown>('isShown')(by(key), (k: string) => r[k]);
    say('the tyre wear system has the standard settings of the code as its defaults (so a record and the engine mean the same)', fs.filter((x) => x.default !== undefined).every((x) => x.default === D[x.key]) && by('unit').default === 'lap' && by('changeSeconds').default === 4 && by('warn').default === 25 && by('crit').default === 10);
    say('...two special fields: the tyre table and the weather table', by('tyres').type === 'tyretable' && by('mult').type === 'wxmult');
    say('...the levers are asked only when the effect is on, the penalty points only for that rule at 0%', shown('eUse', { effect: 'on' }) && !shown('eUse', { effect: 'off' }) && shown('eTank', { effect: 'on' }) && shown('zeroPoints', { zero: 'points' }) && !shown('zeroPoints', { zero: 'retire' }) && !shown('zeroPoints', { zero: 'lap' }) && !shown('zeroPoints', { zero: 'none' }));
    say('...the groups include temperature after the tyres, then effects, pit stops, weather, mandatory stops, sets and warnings', run<{ id: string }[]>('state.schema.tyrewearsystems.groups').map((g) => g.id).join() === 'basics,tyres,temperature,effect,pit,weather,mand,sets,warn' && by('practice').group === 'basics' && by('qualifying').group === 'basics' && !by('paceWear') && !by('paceStrength') && fs.every((x) => run<{ id: string }[]>('state.schema.tyrewearsystems.groups').some((g) => g.id === x.group)));
    say('...the choices are those of the code (zero rules, the ways to count; 1.75.0: shorter names with a line, the stored values are the same)', same_(by('zero').options!.map((o: string[]) => o[0]), TW().ZERO.map((o: string[]) => o[0])) && same_(by('mandPenalty').options!.map((o: string[]) => o[0]), TW().MAND_PENALTIES.map((o: string[]) => o[0])) && by('unit').options!.map((o: string[]) => o[0]).join() === 'lap,distance' && by('stop').options!.map((o: string[]) => o[0]).join() === 'overlap,add'); }

  { const fs = run<SF.SchemaPickFieldDef[]>('state.schema.tyrewearsystems.fields'), by = (k: string) => fs.find((x) => x.key === k) as SF.SchemaPickFieldDef, shown = (key: string, r: Record<string, string>) => run<TwIsShown>('isShown')(by(key), (k: string) => r[k]);
    say('the sets of tyres: a choice of who owns the sets (no limit, each car, the team) and a row of compound numbers', by('setsMode').group === 'sets' && same_(by('setsMode').options!.map((o: string[]) => o[0]), TW().SETS_MODES.map((o: string[]) => o[0])) && by('setsMode').default === 'car' && by('sets').type === 'tyresets' && by('sets').group === 'sets');
    say('...the numbers are asked only when there is a limit (each car, or the team)', shown('sets', { setsMode: 'car' }) && shown('sets', { setsMode: 'team' }) && !shown('sets', { setsMode: 'none' }));
    say('...and the hint says what happens when a set is gone', by('sets').hint!.includes('can not be fitted or queued') && by('sets').hint!.includes('0 means that tyre is not allowed')); }

  // ---------- the form ----------
  run("openForm('tyrewearsystems', null)"); await wait(30);
  { const h = E('dlg').innerHTML;
    say('the form of a new system has all nine tyres, led by the readable median-pace lifetime, with performance tuning kept optional', h.includes('id="tw-table"') && ['Hard', 'Medium', 'Soft', 'Supersoft', 'Ultrasoft', 'Hypersoft', 'Superhard', 'Intermediate', 'Wet'].every(n => h.includes(n)) && h.includes('Lasts about at normal pace') && (h.match(/data-twlife=/g) || []).length === 9 && h.includes('Tyre Performance — Soft') && (h.match(/data-twk="wear"/g) || []).length === 0 && (h.match(/data-twk="hind"/g) || []).length === 1);
    say('every Tyre Performance button is usable, including the initially selected Soft', (h.match(/>Tyre Performance<\/button>/g) || []).length === 9 && !/<button[^>]*data-twsel="[^"]+"[^>]*disabled/.test(h));
    say('...it starts as the Standard system: a Soft lasts about 22.2 laps, a Hard 50, and the optional Soft profile retains its +5% bonus', /data-twlife="S" value="22\.2"/.test(h) && /data-twlife="H" value="50"/.test(h) && /data-tw="S" data-twk="bonus"[^>]*value="5"/.test(h));
    say('...ready-made systems to start from: Standard, Sprint and Endurance', ['standard', 'sprint', 'endurance'].every(k => h.includes(`data-twpreset="${k}"`)));
    say('...the grip curve of one tyre (the Soft) with what the numbers do', h.includes('id="tw-curve"') && h.includes('<svg viewBox="0 0 440 235"') && h.includes('+5% new') && h.includes('cliff at 30%') && h.includes('−30% at 0%') && h.includes('<strong>Soft.</strong>'));
    say('...the weather table: four weathers by dry, Intermediate and Wet tyres (12 numbers), as in the system', (h.match(/data-twm="/g) || []).length === 12 && /data-twm="wet" data-twmc="dry"[^>]*value="2.5"/.test(h) && /data-twm="wet" data-twmc="wet"[^>]*value="0.5"/.test(h));
    say('...the other fields are there too: the unit, effect, the rule at 0%, pit time and warning levels', ['f-unit', 'f-effect', 'f-zero', 'f-changeSeconds', 'f-warn', 'f-crit', 'f-practice', 'f-qualifying', 'f-stop'].every(id => h.includes(`id="${id}"`)));
    say('the sets: a row of nine numbers, one per tyre, with sensible historical defaults (a set per car)', h.includes('id="tw-sets"') && (h.match(/data-tws="/g) || []).length === 9 && /data-tws="H"[^>]*value="2"/.test(h) && /data-tws="SS"[^>]*value="1"/.test(h) && /data-tws="US"[^>]*value="1"/.test(h) && /data-tws="HS"[^>]*value="1"/.test(h) && /data-tws="SH"[^>]*value="2"/.test(h) && /data-tws="W"[^>]*value="2"/.test(h) && /<option value="car" selected>/.test(h));
    say('...with the choice of who owns them: no limit, each car, the team', ['none', 'car', 'team'].every(k => h.includes(`<option value="${k}"`)) && h.includes('Each car has its own') && h.includes('The team shares them') && h.includes('No limit')); }
  { const click = (d: Record<string, string>) => run<SF.ScreenTestElement>('dlg').onclick({ target: { dataset: d, closest: () => ({ dataset: d }), tagName: 'BUTTON' } });
    run<SF.ScreenTestElement>('dlg').onclick && click({ twpreset: 'sprint' });
    say('the Sprint button fills the table with the Sprint numbers (a Soft lasts 12.5 laps)', /data-twlife="S" value="12\.5"/.test(E('tw-box').innerHTML));
    click({ twpreset: 'endurance' });
    say('...Endurance wears slowly (a Soft lasts about 45.5 laps)', /data-twlife="S" value="45\.5"/.test(E('tw-box').innerHTML));
    click({ twsel: 'SS' });
    say('a tyre can be picked to see its grip curve: the Supersoft has +8% when new, its cliff at 35% and -35% at 0%', E('tw-box').innerHTML.includes('+8% new') && E('tw-box').innerHTML.includes('cliff at 35%') && E('tw-box').innerHTML.includes('−35% at 0%') && E('tw-box').innerHTML.includes('data-tw="SS" data-twk="bonus"'));
    run<SF.ScreenTestElement>('dlg').querySelector = () => mk();
    run<SF.ScreenTestElement>('dlg').oninput({ target: { dataset: { twlife: 'S' }, value: '10' } });
    say('typing another tyre’s target life leaves the selected performance profile in place', E('tw-box').innerHTML.includes('data-tw="SS" data-twk="bonus"'));
    click({twsel:'S'});
    run<SF.ScreenTestElement>('dlg').oninput({ target: { dataset: { tw: 'S', twk: 'bonus' }, value: '12' } });
    say('...a bigger fresh bonus is in the curve at once', E('tw-curve').innerHTML.includes('+12% new'));
    // per distance: the heading and the lasts about change
    run<SF.ScreenTestElement>('dlg').onchange({ target: { id: 'f-unit', value: 'distance', dataset: {}, tagName: 'SELECT' } }); await wait(10);
    say('counting per distance changes the heading and the target-life unit (10% per 100 m becomes 1000 m)', E('tw-box').innerHTML.includes('Wear per 100 m (%)') && /data-twlife="S" value="1000"/.test(E('tw-box').innerHTML) && /data-twlife="H" value="10000"/.test(E('tw-box').innerHTML));
    run<SF.ScreenTestElement>('dlg').onchange({ target: { id: 'f-unit', value: 'lap', dataset: {}, tagName: 'SELECT' } }); await wait(10);
    say('...and back to laps', E('tw-box').innerHTML.includes('Wear per lap (%)') && /data-twlife="S" value="10"/.test(E('tw-box').innerHTML) && /data-twlife="H" value="100"/.test(E('tw-box').innerHTML)); }
  { run<SF.ScreenTestElement>('dlg').oninput({ target: { dataset: { twm: 'wet', twmc: 'dry' }, value: '4' } });
    run<SF.ScreenTestElement>('dlg').oninput({ target: { dataset: { tws: 'SS' }, value: '3' } }); run<SF.ScreenTestElement>('dlg').oninput({ target: { dataset: { tws: 'W' }, value: '0' } });
    const set = (k: string, v: string) => { E('f-' + k).value = v; };
    set('setsMode', 'team'); set('name', 'My tyres'); set('unit', 'lap'); set('effect', 'on'); set('eUse', 'on'); set('eRate', 'on'); set('eTank', 'off'); set('zero', 'points'); set('zeroPoints', '3'); set('changeSeconds', '5'); set('stop', 'add'); set('practice', 'on'); set('qualifying', 'off'); set('warn', '20'); set('crit', '30');
    await E('frm').onsubmit({ preventDefault() {} });
    say('a red level above the amber level is refused, and nothing is saved', E('err').textContent.includes('critical (red) level must be at or below') && added.length === 0);
    set('crit', '8'); await E('frm').onsubmit({ preventDefault() {} }); await wait(20);
    const r = ((added[0] || [])[1] || {}) as TwSavedSystem;
    say('saving keeps the table (cleaned: every number a number), the weather table, and the settings', added.length === 1 && added[0][0] === 'tyrewearsystems' && r.name === 'My tyres' && r.tyres.S.wear === 10 && r.tyres.S.bonus === 12 && r.tyres.H.wear === 1 && r.mult.wet.dry === 4 && r.mult.wet.wet === 0.5 && r.unit === 'lap' && r.zero === 'points' && r.zeroPoints === 3 && r.changeSeconds === 5 && r.stop === 'add' && r.practice === 'on' && r.warn === 20 && r.crit === 8);
    say('...and the sets: the way they are shared and the number of every tyre (cleaned)', r.setsMode === 'team' && same_(r.sets, { H: 2, M: 2, S: 2, SS: 3, US: 1, HS: 1, SH: 2, INT: 2, W: 0 }) && TW().clean(r).sets.mode === 'team' && TW().clean(r).sets.n.SS === 3 && TW().clean(r).sets.n.W === 0);
    say('...and the engine reads it back as the same numbers (record, clean, engine)', (() => { const c = TW().clean(r, { laneLen: [15], disp: 'm' }); return c.tyres.S.wear === 10 && c.changeMs === 5000 && c.stop === 'add' && c.practice === true && c.qualifying === false && c.warn === 20 && c.crit === 8 && c.mult.wet.dry === 4; })()); }
  { run("openForm('tyrewearsystems', " + JSON.stringify({ id: 'x1', name: 'Old', unit: 'distance', tyres: { S: { wear: 30, bonus: 0, cliff: 30, hind: 30 } } }) + ")"); await wait(30);
    const h = E('dlg').innerHTML;
    say('1.41.0: a system from before the sets (nothing about sets in the record) opens as "No limit": what it does', /<select id="f-setsMode" hidden/.test(h) && !/<option value="(car|team)" selected>/.test(h) && /<option value="none" selected>/.test(h));
    say('editing a system shows its median-pace life (a Soft at 30% per 100 m lasts 333 m), and a tyre it does not name has the Standard life', h.includes('Wear per 100 m (%)') && /data-twlife="S" value="333\.3"/.test(h) && /data-twlife="H" value="5000"/.test(h)); }

  // ---------- the race window ----------
  store.racesetups = [setupTw];
  await openRace(setupTw, store.tracks[0], rows(1, 2)); await wait(50);
  say('a race with a tyre wear system gets its settings in the engine', !!eng().tyrewear && eng().tyrewear.unit === 'lap' && eng().tyrewear.zero === 'points' && eng().tyrewear.zeroPoints === 2 && eng().tyrewear.changeMs === 0 && eng().tyrewear.tyres.S.wear === 4.5 && eng().cars.every((c: SF.Car) => c.twLife === 100));
  say('...the lane lengths and the distance unit of the app go with it (for a system that counts per distance)', Array.isArray(eng().tyrewear.laneLen) && eng().tyrewear.laneLen.length === 2 && eng().tyrewear.disp === 'm');
  say('...the Tyre Change folder shows the life, what is left, the grip effect and the state', E('typanel').hidden === false && ['<th>Life</th>', '<th>Left</th>', '<th>Grip effect</th>', '<th>State</th>'].every(x => E('typanel').innerHTML.includes(x)) && E('typanel').innerHTML.includes('data-ty="bar"'));
  { const off = { ...setupTw, tyreWear: '' }; await openRace(off, store.tracks[0], rows(1, 2)); await wait(30);
    say('a race setup with no tyre wear has none: nothing in the engine, the folder is as it was (no life columns)', eng().tyrewear === null && !E('typanel').innerHTML.includes('<th>Life</th>') && eng().cars.every((c: SF.Car) => c.tw === 0));
    const prac = { ...setupTw, sessionType: 'practice' }; await openRace(prac, store.tracks[0], rows(1, 2)); await wait(30);
    say('...practice has none, unless the system says so', eng().tyrewear === null);
    store.tyrewearsystems = [{ ...rec, practice: 'on' }]; await openRace(prac, store.tracks[0], rows(1, 2)); await wait(30);
    say('...a system with Practice on makes the practice wear the tyres', eng().tyrewear !== null && eng().tyrewear.practice === true);
    const qual = { ...setupTw, sessionType: 'qualifying', duration: 5 }; await openRace(qual, store.tracks[0], rows(1, 2)); await wait(30);
    say('...and qualifying stays without when only Practice is on', eng().tyrewear === null);
    store.tyrewearsystems = [rec];
    const timed = { ...setupTw, sessionType: 'timed', duration: 5 }; await openRace(timed, store.tracks[0], rows(1, 2)); await wait(30);
    say('...a timed race has it', eng().tyrewear !== null);
    const nofuel = { ...setupTw, fuelRules: '' }; await openRace(nofuel, store.tracks[0], rows(1, 2)); await wait(30);
    say('...a race without a fuel system has it too (the 0% rule and the display need no fuel; the grip effect is off)', eng().tyrewear !== null && eng().fuel.on === false && eng().cars.every((c: SF.Car) => c.tw === 0));
    const gone = { ...setupTw, tyreWear: 'tw-deleted' }; await openRace(gone, store.tracks[0], rows(1, 2)); await wait(30);
    say('...a race setup whose system is gone has none', eng().tyrewear === null);
    const tok = { ...setupTw, sessionType: 'tokens' }; await openRace(tok, store.tracks[0], rows(1, 2)); await wait(30);
    say('...a Time Token Session never has it', eng().tyrewear === null);
    const dist = { ...setupTw, id: 's-d' }; store.tyrewearsystems = [{ ...rec, unit: 'distance' }]; store.tracks[0].laneLengths = '12, 15'; store.tracks[0].laneModifier = 'measured'; store.tracks[0].length = 12;
    await openRace(dist, store.tracks[0], rows(1, 2)); await wait(30);
    say('...a system that counts per distance gets the length of every lane of the track', eng().tyrewear.unit === 'distance' && eng().tyrewear.laneLen.join() === '12,15');
    store.tyrewearsystems = [rec]; delete store.tracks[0].laneLengths; delete store.tracks[0].laneModifier; delete store.tracks[0].length; }

  // ---------- a race: laps wear the tyres, the folder follows, the other windows get it ----------
  await openRace(setupTw, store.tracks[0], rows(1, 2)); await wait(50);
  const car = (i: number) => eng().cars[i], lap = async () => { key('1'); key('2'); await wait(80); };
  key(' '); await until(() => phase() === 'running', 3000); await wait(60);
  await lap(); await lap();
  say('two laps wear a Soft by 9% (91% left) and a Medium by 6% (94%); the lap times are what was measured', Math.abs(car(0).twLife - 91) < 1e-6 && Math.abs(car(1).twLife - 94) < 1e-6 && car(0).laps.length === 2);
  say('...the grip curve works through the fuel levers: a Soft that is new gives +5% (fading), so the car is helped', car(0).tw >= 3 && car(0).tw <= 5 && car(1).tw >= 1);
  await wait(300);
  say('...what is shared with the other windows: the settings, and the life, the effect and the stops of every car', !!sent.stat!.cfg.tyrewear && sent.stat!.cfg.tyrewear.tyres.S.wear === 4.5 && sent.dyn && sent.dyn.cars.every((c) => typeof c.twLife === 'number' && c.twStops === 0 && c.twDoneAt !== undefined) && Math.abs(sent.dyn.cars[0].twLife - 91) < 1e-6);
  { const viewer = vm.runInContext('RaceEngine', ctx).createRace({ ...sent.stat!.cfg, entries: sent.stat!.cfg.entries.map((e: SF.RaceEntry) => ({ ...e })) });
    say('...a window that follows rebuilds the same tyre wear from them', !!viewer.tyrewear && viewer.twOf(0, 0) !== null); }
  { // the folder's table, drawn from the live engine (a stand-in for the page)
    const parts: Record<number, TwLaneParts> = {}; const part = (): TwPart => ({ textContent: '', style: {}, dataset: {}, className: '', classList: { add() {}, remove() {} } });
    const trs: Record<string, unknown> = {}; [0, 1].forEach(l => { parts[l] = {}; ['who', 'tyre', 'life', 'bar', 'left', 'effect', 'state'].forEach(k => { parts[l][k] = part(); }); (parts[l] as { own?: TwOwnSelect }).own = { value: 'M', disabled: false };
      trs[l] = { dataset: {}, classList: { add() {}, remove() {} }, querySelector: (sel: string) => { const m = /data-ty="(\w+)"/.exec(sel); return m ? parts[l][m[1]] : /select/.test(sel) ? parts[l].own : null; } }; });
    const box = { hidden: true, innerHTML: '', querySelector: (sel: string) => { const t = /tr\[data-lane="(\d+)"\]/.exec(sel); return t ? trs[t[1]] : mk(); } };
    const p = run<TwTyrePanel>('TyrePanel').build(box, { eng: () => eng(), lanes: [0, 1], phase: () => 'running', now: () => performance.now(), wear: true, weather: false, setTyre: () => {} }); p.update();
    say('the Tyre Change folder shows a Soft at 91% with the bar at 91%, what is left, the grip effect and that it is driving', parts[0].life.textContent === '91%' && parts[0].bar.style.width === '91%' && /^\d+ laps$/.test(parts[0].left.textContent) && /^\+\d+%$/.test(parts[0].effect.textContent) && parts[0].state.textContent === 'Driving' && parts[0].tyre.textContent === 'S Soft' && parts[1].life.textContent === '94%');
    say('...the amber level is amber, the red level red, and a worn out set says Box now', (() => { car(0).twLife = 20; p.update(); const a = parts[0].state.textContent; car(0).twLife = 6; p.update(); const b = parts[0].state.textContent; car(0).twLife = 0; p.update(); const c = parts[0].state.textContent; car(0).twLife = 91; p.update(); return a === 'Driving' && b === 'Box soon' && c === 'Box now' && parts[0].life.textContent === '91%'; })());
    const plain = { hidden: false, innerHTML: '', querySelector: () => mk() }; const q = run<TwTyrePanel>('TyrePanel').build(plain, { eng: () => eng(), lanes: [0], phase: () => 'running', wear: false, weather: false, setTyre: () => {} });
    say('a race without tyre wear builds the folder as before', !plain.innerHTML.includes('<th>Life</th>') && plain.innerHTML.includes('<th>Tyre choice</th>') && !!q); }
  // ---------- 1.41.0: the sets, the next stop, the correction ----------
  { key('s'); await until(() => phase() === 'finished', 3000);
    store.tyrewearsystems = [{ ...rec, setsMode: 'car', sets: { H: 2, M: 2, S: 2, SS: 1, US: 1, HS: 1, SH: 2, INT: 2, W: 2 } }];
    await openRace(setupTw, store.tracks[0], rows(1, 2)); await wait(50);
    say('a race with a system that has sets gives the engine the way they are shared and the numbers', eng().tyrewear.sets.mode === 'car' && eng().tyrewear.sets.n.SS === 1 && eng().tyrewear.sets.n.H === 2);
    say('...every car starts on a set of its tyre: car 1 (Soft) has 1 Soft left, car 2 (Medium) has 1 Medium left', same_(eng().cars[0].twSets, { H: 2, M: 2, S: 1, SS: 1, US: 1, HS: 1, SH: 2, INT: 2, W: 2 }) && same_(eng().cars[1].twSets, { H: 2, M: 1, S: 2, SS: 1, US: 1, HS: 1, SH: 2, INT: 2, W: 2 }));
    { const h = E('typanel').innerHTML;
      say('the Tyre Change folder has the next stop, the sets left of every car and the correction of the Race Director', ['<th>Next stop</th>', '<th>Sets left</th>', '<th>Tyres now</th>', 'data-ty-next="0"', 'data-ty-next="1"', 'Correct the tyres now', 'data-ty-fix="1"', 'data-ty-fixlane', 'data-ty-fixtyre', 'data-sc="SS"'].every(x => h.includes(x)));
      say('...the list of the next stop starts with "Same" and has all nine tyres; the correction does too', /<select data-ty-next="0"[^>]*><option value="">Same<\/option><option value="H">Hard<\/option>/.test(h) && h.includes('<option value="US">Ultrasoft</option>') && h.includes('<option value="W">Wet</option>'));
      say('...it is not the "Tyre choice" list any more (that is the correction below the table)', !h.includes('<th>Tyre choice</th>') && !h.includes('data-ty-own')); }
    key(' '); await until(() => phase() === 'running', 3000); await wait(60);
    api.liveCommand({ type: 'tyrenext', lane: 0, tyre: 'SS' }); await wait(30);
    say('the Race Director page queues a tyre for the next stop of a lane: the race window keeps it', eng().cars[0].twNext === 'SS' && eng().twOf(0, 0).queued === 'SS' && eng().twOf(0, 0).next.kind === 'queued');
    api.liveCommand({ type: 'tyrenext', lane: 0, tyre: '' }); await wait(30);
    say('...an empty tyre is "the same tyre" and clears it', eng().cars[0].twNext === '');
    api.liveCommand({ type: 'tyrenext', lane: 0, tyre: 'SS' }); api.liveCommand({ type: 'tyrenext', lane: 0, tyre: 'XX' }); api.liveCommand({ type: 'tyrenext', lane: 7, tyre: 'H' }); api.liveCommand({ type: 'tyrenext' }); await wait(30);
    say('...a tyre that is no tyre, a lane that is not there, or no tyre at all is ignored', eng().cars[0].twNext === 'SS' && eng().cars[1].twNext !== 'XX' && eng().cars.length === 2);
    { const wasPhase = phase(); run("live.phase = 'review'"); run<(lane: number, tyre: string) => void>('live.actions.tyreNext')(1, 'H'); const kept = eng().cars[1].twNext || ''; run("live.phase = 'running'");
      say('in the review after the race nothing can be queued any more', kept === '' && wasPhase === 'running'); }
    say('...a race without weather can queue every tyre, Intermediate and Wet too', (run<(lane: number, tyre: string) => void>('live.actions.tyreNext')(1, 'W'), eng().cars[1].twNext === 'W') && (run<(lane: number, tyre: string) => void>('live.actions.tyreNext')(1, ''), eng().cars[1].twNext === ''));
    { const q = eng().cars[1]; q.twSets.H = 0; run<(lane: number, tyre: string) => void>('live.actions.tyreNext')(1, 'H'); say('...a tyre with no sets left can not be queued', !q.twNext); q.twSets.H = 2; }
    await wait(400); // (the race window shares its state at most about ten times a second: wait for the message that has the queue)
    say('what is shared with the other windows: the box of every car and what is queued', sent.dyn && sent.dyn.cars.every((c) => c.twSets && typeof c.twSets.S === 'number') && sent.dyn.cars[0].twNext === 'SS' && 'twTeams' in sent.dyn);
    { const viewer = vm.runInContext('RaceEngine', ctx).createRace({ ...sent.stat!.cfg, entries: sent.stat!.cfg.entries.map((e: SF.RaceEntry) => ({ ...e })) });
      say('...a window that follows rebuilds the sets from the settings', !!viewer.tyrewear && viewer.tyrewear.sets.mode === 'car' && !!viewer.twOf(0, 0).sets); }
    { // the folder's table with sets, drawn from the live engine (a stand-in for the page)
      const queued: [number, string][] = [], fixed: [number, string, boolean][] = []; const part = (): TwPart => ({ textContent: '', style: {}, dataset: {}, className: '', classList: { add() {}, remove() {} } });
      const parts: Record<number, TwLaneParts> = {}, chips: Record<number, Record<string, TwChip>> = {}, nx: Record<number, TwNextList> = {}, trs: Record<string, unknown> = {};
      [0, 1].forEach(l => { parts[l] = {}; ['who', 'tyre', 'life', 'bar', 'left', 'effect', 'state', 'nnote'].forEach(k => { parts[l][k] = part(); });
        chips[l] = {}; ['H', 'M', 'S', 'SS', 'US', 'HS', 'SH', 'INT', 'W'].forEach(c => { const n = part(); chips[l][c] = { classes: new Set(), classList: { toggle(k: string, on: boolean) { if (on) chips[l][c].classes.add(k); else chips[l][c].classes.delete(k); } }, querySelector: () => n, n }; });
        nx[l] = { value: '', disabled: false, options: ['', 'H', 'M', 'S', 'SS', 'US', 'HS', 'SH', 'INT', 'W'].map(v => ({ value: v, textContent: '', disabled: false, hidden: false })) };
        trs[l] = { dataset: {}, classList: { add() {}, remove() {} }, querySelector: (sel: string) => { const m = /data-ty="(\w+)"/.exec(sel), c = /data-sc="(\w+)"/.exec(sel); return m ? parts[l][m[1]] : c ? chips[l][c[1]] : /data-ty-next/.test(sel) ? nx[l] : null; } }; });
      const wxn = part(), mnn = part(), fix = { disabled: false }, laneSel = { value: '1' }, tyreSel = { value: 'H' };
      const box: SF.ScreenTestBox = { hidden: true, innerHTML: '', querySelector: (sel: string) => { const t = /tr\[data-lane="(\d+)"\]/.exec(sel); return t ? trs[t[1]] : /wxnote/.test(sel) ? wxn : /mandnote/.test(sel) ? mnn : /data-ty-fix\]/.test(sel) ? fix : /fixlane/.test(sel) ? laneSel : /fixtyre/.test(sel) ? tyreSel : null; } };
      const p = run<TwTyrePanel>('TyrePanel').build(box, { eng: () => eng(), lanes: [0, 1], phase: () => 'running', now: () => performance.now(), wear: true, sets: true, weather: false, setTyre: (l: number, c: string, sv: boolean) => fixed.push([l, c, sv]), queue: (l: number, c: string) => queued.push([l, c]) }); p.update();
      say('the table shows the sets that are left of every tyre (dim at 0), and the tyre that is queued', chips[0].S.n.textContent === '1' && chips[0].H.n.textContent === '2' && chips[1].M.n.textContent === '1' && nx[0].value === 'SS' && nx[1].value === '');
      say('...the choices of the next stop say how many sets there are, hide the tyre the car is on, and the note says who decided', nx[0].options[0].textContent === 'Same (Soft · 1 set)' && nx[0].options[4].textContent === 'Supersoft (1 set)' && nx[0].options[3].hidden === true && nx[1].options[2].hidden === true && parts[0].nnote.textContent === 'Queued by the Race Director' && parts[1].nnote.textContent === 'Nothing queued');
      eng().cars[0].twSets.SS = 0; eng().cars[0].twSets.INT = 0; p.update();
      say('...a tyre with no sets left is dim and can not be picked (and the queued tyre stays in the list)', chips[0].SS.classes.has('zero') && chips[0].INT.classes.has('zero') && !chips[0].H.classes.has('zero') && nx[0].options[8].disabled === true && nx[0].options[4].disabled === false && nx[1].options[4].disabled === false);
      eng().cars[0].twSets.SS = 1; eng().cars[0].twSets.INT = 2;
      box.onchange({ target: { dataset: { tyNext: '1' }, value: 'H', disabled: false, blur() {} } });
      say('picking a tyre in the next stop list sends the lane and the tyre', same_(queued, [[1, 'H']]));
      box.onchange({ target: { dataset: { tyNext: '1' }, value: '', disabled: false, blur() {} } });
      box.onchange({ target: { dataset: { tyNext: '1' }, value: 'S', disabled: true, blur() {} } });
      say('...the list that is shut (disabled) sends nothing, and "Same" sends an empty tyre', same_(queued, [[1, 'H'], [1, '']]));
      box.onclick({ target: { closest: (s: string) => (/data-ty-fix/.test(s) ? { disabled: false } : null) } });
      box.onclick({ target: { closest: () => null } });
      say('the correction: Change sends the lane and the tyre that are chosen below the table, with the tick box; a click elsewhere does nothing', same_(fixed, [[1, 'H', false]]));
      eng().cars[0].blockAt = null; run("live.phase = 'review'"); const q = run<TwTyrePanel>('TyrePanel').build(box, { eng: () => eng(), lanes: [0, 1], phase: () => 'review', now: () => performance.now(), wear: true, sets: true, weather: false, setTyre() {}, queue() {} }); q.update(); run("live.phase = 'running'");
      say('...after the race the next stop lists and the Change button are shut', nx[0].disabled === true && fix.disabled === true);
      const fitting = eng().twOf; eng().twOf = (i: number, t: number) => ({ ...fitting(i, t), fitting: 'SS', fitLeft: 1500 }); p.update(); eng().twOf = fitting;
      say('...a car whose tyres are being changed has its list shut and says so', nx[0].disabled === true && parts[0].nnote.textContent === 'The tyres are being changed now' && /^Fitting Supersoft/.test(parts[0].state.textContent));
      p.update();
      say('...and it opens again when the tyres are on', nx[0].disabled === false && parts[0].nnote.textContent === 'Queued by the Race Director');
      say('1.52.0: a race with no mandatory stops has no line for them in the folder', mnn.hidden === true && mnn.textContent === '');
      const mandOf = eng().mandOf; eng().mandOf = (i: number) => ({ stops: i, need: 1, two: false, dry: 1, wet: false, stopsOk: i >= 1, tyresOk: true, ok: i >= 1, judged: false, rule: 'Mandatory: at least 1 stop for tyres (30 s added to the race time if not)' }); p.update();
      say('...with them the folder says the rule and where each lane stands (lane numbers from 1)', mnn.hidden === false && mnn.textContent.startsWith('Mandatory: at least 1 stop for tyres (30 s added to the race time if not). Lane 1: ') && mnn.textContent.includes(' · Lane 2: ') && mnn.textContent.includes('stops 0 of 1') && mnn.textContent.includes('done'));
      eng().mandOf = mandOf; p.update();
      say('...and the line goes away again when the rule does', mnn.hidden === true); }
  }

  // ---------- 1.42.0: the tyre stints go with the result ----------
  { key('s'); await until(() => phase() === 'finished', 3000);
    saved.length = 0; store.tyrewearsystems = [{ ...rec }];
    await openRace({ ...setupTw, laps: 4 }, store.tracks[0], rows(1, 2)); await wait(50);
    key(' '); await until(() => phase() === 'running', 3000); await wait(60);
    for (let n = 0; n < 8 && phase() !== 'finished'; n++) await lap();
    await until(() => saved.length > 0, 4000); await wait(100);
    const st = saved[0] && saved[0][0], rowsOf = st ? st.standings : [], soft = rowsOf.find((x) => x.tyres && x.tyres.last === 'S')!, med = rowsOf.find((x) => x.tyres && x.tyres.last === 'M')!;
    say('the race is saved with the tyre stints of every car: the stints, the stops, the tyre at the flag', saved.length === 1 && rowsOf.length === 2 && !!soft && !!med && soft.tyres.stints.length === 1 && med.tyres.stints.length === 1 && soft.tyres.stops === 0 && soft.tyres.ms === 0);
    say('...a Soft that drove 4 laps has 82% left, a Medium 88%, counted in laps, with the levels of the system', !!soft && soft.tyres.stints[0].laps === 4 && soft.tyres.stints[0].life === 82 && med.tyres.stints[0].laps === 4 && med.tyres.stints[0].life === 88 && soft.tyres.unit === 'lap' && soft.tyres.warn === 25 && soft.tyres.crit === 10);
    say('...the lap times and the results are what was measured (the wear is not in them)', rowsOf.every((x) => x.laps === 4 && Number.isFinite(x.best)) && !JSON.stringify(rowsOf).includes('twLife'));
    saved.length = 0;
    await openRace({ ...setupTw, laps: 3, tyreWear: '' }, store.tracks[0], rows(1, 2)); await wait(50);
    key(' '); await until(() => phase() === 'running', 3000); await wait(60);
    for (let n = 0; n < 6 && phase() !== 'finished'; n++) await lap();
    await until(() => saved.length > 0, 4000); await wait(100);
    say('a race with no tyre wear system saves rows as before (no tyres in them)', saved.length === 1 && saved[0][0].standings.length === 2 && saved[0][0].standings.every((x) => !('tyres' in x))); }
    // a heat race: every heat starts on fresh tyres, the stints of the heats are added up for the result (the Soft wears out in 3 laps here, and its car stops once in every heat)
    saved.length = 0; store.tyrewearsystems = [{ ...rec, changeSeconds: 0.2, tyres: { S: { wear: 40 } } }];
    let resume = null as TwResume | null; api.saveResume = async (snap: unknown) => { resume = JSON.parse(JSON.stringify(snap)); return true; };
    const heatSetup = { id: 'hr-tw', name: 'Heat night', sessionType: 'heats', heatBy: 'laps', laps: 5, heatPlan: 'manual', heats: 2, resultBy: 'laps', fuelRules: 'f1', lightsMin: 0, lightsMax: 0, endRule: 'all', layout: '', tyreWear: 'tw1', pitHold: 0.1 };
    const plan2 = [[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 1, lane: 0 }, { p: 0, lane: 1 }]];
    const lapOn = async (lane: number) => { key(String(lane + 1)); await wait(60); };
    await openRace(heatSetup, store.tracks[0], rows(1, 2), { schedule: plan2 }); await wait(50);
    let after1 = null;
    for (let h = 1; h <= 2; h++) {
      key(' '); await until(() => phase() === 'running', 5000); await wait(60);
      const sl = eng().cars.findIndex((c: SF.Car) => c.tyre === 'S'), ol = 1 - sl; // (the lane of the Soft car in this heat: the cars swap lanes in heat 2)
      for (let n = 0; n < 3; n++) { await lapOn(sl); await lapOn(ol); }
      const e = eng(); e.block(sl, run<number>('performance.now()')); await wait(500); e.unblock(sl, run<number>('performance.now()')); await wait(60); // (the Soft car stops: its 4th lap, on worn out tyres, then a fresh set)
      await lapOn(ol); await lapOn(sl); await lapOn(ol);
      if (h === 1) { await until(() => phase() === 'between', 6000); await wait(250); after1 = JSON.parse(JSON.stringify([...run<Map<unknown, TwTyreTally>>('live.tyreBy').values()]));
        say('after heat 1 the stints of the heat are kept for the result (one list for each driver)', after1.length === 2 && after1.every((x: TwTyreTally) => x.stints.length >= 1 && x.stints.every((q) => q.heat === 1)));
        say('...the Soft car: two stints (4 laps with the last one on worn out tyres, then 1 lap on the fresh set), one stop that took time', after1.some((x: TwTyreTally) => x.stints.length === 2 && x.stints[0].laps === 4 && x.stints[0].worn === 1 && x.stints[1].laps === 1 && x.stops === 1 && x.ms > 0 && x.worn === 1));
        say('...and the snapshot that is kept for a race that is interrupted has them too (a resumed race has the result of the heats that are done)', !!resume && resume.heat && Array.isArray(resume.heat.tyreBy) && resume.heat.tyreBy.length === 2 && resume.heat.tyreBy.every(([, v]) => v.stints.length >= 1)); }
    }
    await until(() => saved.length > 0, 8000); await wait(150);
    const hs = saved[0] && saved[0][0], hr = hs ? hs.standings : [], soft = hr.find((x) => x.tyres && x.tyres.stints.some((q) => q.worn > 0))!, other = hr.find((x) => x !== soft)!;
    say('the heat race is saved with the stints of both heats for every driver, tagged with their heat', saved.length === 1 && hr.length === 2 && !!soft && soft.tyres.stints.length === 4 && [1, 1, 2, 2].every((h, k) => soft.tyres.stints[k].heat === h) && other.tyres.stints.every((q) => q.heat === 1 || q.heat === 2) && other.tyres.stints.length === 2);
    say('...the stops, the time the tyres took and the laps on worn out tyres of the heats are added up (2 stops, 2 worn laps, twice the time of one heat)', soft.tyres.stops === 2 && soft.tyres.worn === 2 && soft.tyres.ms > after1.find((x: TwTyreTally) => x.stops === 1).ms * 1.5 && other.tyres.stops === 0 && other.tyres.worn === 0);
    say('...the Soft car ends on the fresh set of the last heat (the tyre at the flag), each heat on a new set of tyres', soft.tyres.last === 'S' && soft.tyres.stints.map((q) => q.life).join() !== '' && soft.tyres.stints[0].life === 0 && soft.tyres.stints[1].life === 60 && soft.tyres.stints[2].life === 0 && soft.tyres.stints[3].life === 60);

  key('s'); await until(() => phase() === 'finished', 3000); await wait(100);

  console.log(fails ?  fails + ' TYRE WEAR SCREEN TESTS FAILED' : 'ALL TYRE WEAR SCREEN TESTS PASSED'); process.exit(fails ? 1 : 0);
})();
