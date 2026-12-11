// 1.60.0: the page is only written to when a value is different (renderer/quiet.js), and a widget whose text changes is not given the same colours again (renderer/canvas.js).
// Against a stand-in for the window with the same classes and setters as a browser (a write that is done is counted).
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..') + '/';
const Quiet = require(R + 'renderer/quiet.js');
let fails = 0;
const say = (m: string, c: boolean) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

/** the page globals the painter (renderer/canvas.js) reads, which these tests stand in for and take away again */
type QuietGlobals = typeof globalThis & {
  Timing?: { content(): unknown };
  Widgets?: { U: number; layoutOfWidget: unknown };
  Rows?: { fitText(el: unknown): void };
  WxW?: { fit(): void };
  Delta?: { fitQuick?: (root: unknown, measure: unknown, note: ((what: { why: string }) => void) | undefined) => void; fit(root: unknown): unknown };
};
/** the timer the painter is handed (LiveCanvas.paint's third argument): what each widget took is added to it */
interface QuietTimer { now(): number; adds: (string | number)[][]; add(...a: (string | number)[]): number }

// ---- a window like a browser's, where every write that is done is counted ----
const writes = [];
class Node_ {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare childNodes: Node_[];
  declare data: string;
  declare nodeType: number;
  constructor(type = 1) { this.nodeType = type; this.childNodes = []; this.data = ''; }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map((c: Node_) => c.textContent).join(''); }
  set textContent(v: string | number | null) { writes.push('textContent'); const s = v === null ? '' : String(v); if (this.nodeType === 3) this.data = s; else { this.childNodes = s === '' ? [] : [Object.assign(new Node_(3), { data: s })]; } }
}
class Element_ extends Node_ {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare _class: string;
  declare attrs: Record<string, string>;
  constructor() { super(1); this.attrs = {}; this._class = ''; }
  get className() { return this._class; } set className(v) { writes.push('className'); this._class = String(v); }
  setAttribute(n: string, v: string | number | boolean) { writes.push('setAttribute'); this.attrs[n] = String(v); }
  getAttribute(n: string) { return n in this.attrs ? this.attrs[n] : null; }
}
class HTMLElement_ extends Element_ {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare _hidden: boolean | string;
  declare _title: string;
  declare childNodes: Node_[];
  constructor() { super(); this._hidden = false; this._title = ''; }
  get hidden() { return this._hidden; } set hidden(v: unknown) { writes.push('hidden'); this._hidden = v === 'until-found' ? v : !!v; }
  get title() { return this._title; } set title(v: unknown) { writes.push('title'); this._title = String(v); }
}
class HTMLButtonElement_ extends HTMLElement_ { declare _d: boolean; constructor() { super(); this._d = false; } get disabled() { return this._d; } set disabled(v: unknown) { writes.push('disabled'); this._d = !!v; } }
class HTMLInputElement_ extends HTMLElement_ { declare _d: boolean; constructor() { super(); this._d = false; } get disabled() { return this._d; } set disabled(v: unknown) { writes.push('disabled'); this._d = !!v; } }
class HTMLSelectElement_ extends HTMLElement_ { declare _d: boolean; constructor() { super(); this._d = false; } get disabled() { return this._d; } set disabled(v: unknown) { writes.push('disabled'); this._d = !!v; } }
class HTMLTextAreaElement_ extends HTMLElement_ { declare _d: boolean; constructor() { super(); this._d = false; } get disabled() { return this._d; } set disabled(v: unknown) { writes.push('disabled'); this._d = !!v; } }
class CSSStyleDeclaration_ {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare p: Record<string, [string, string]>;
  constructor() { this.p = {}; }
  setProperty(n: string, v: string | null | undefined, pr?: string | null) { writes.push('setProperty'); if (v === null || v === '') delete this.p[n]; else this.p[n] = [String(v), pr || '']; }
  getPropertyValue(n: string) { return this.p[n] ? this.p[n][0] : ''; }
  getPropertyPriority(n: string) { return this.p[n] ? this.p[n][1] : ''; }
}
const win = { Node: Node_, Element: Element_, HTMLElement: HTMLElement_, HTMLButtonElement: HTMLButtonElement_, HTMLInputElement: HTMLInputElement_, HTMLSelectElement: HTMLSelectElement_, HTMLTextAreaElement: HTMLTextAreaElement_, CSSStyleDeclaration: CSSStyleDeclaration_ };

const patched = Quiet.install(win);
say('install puts the check on ten ways of writing (text, class, hidden, title, disabled of four kinds of element, attribute, style property)', patched === 10);
say('...a second install changes nothing (no check on top of a check)', Quiet.install(win) === 0);
const count = (f: () => void) => { writes.length = 0; const s0 = Quiet.skipped(); f(); return { done: writes.length, skipped: Quiet.skipped() - s0 }; };
const done = (f: () => void) => count(f).done, skipped = (f: () => void) => count(f).skipped;

{ const el = new HTMLButtonElement_();
  say('text: a first text is written; the same text again is left out; another text is written', done(() => { el.textContent = 'Pit 1'; }) === 1 && done(() => { el.textContent = 'Pit 1'; }) === 0 && done(() => { el.textContent = 'Leave pit 1'; }) === 1 && el.textContent === 'Leave pit 1');
  say('...and the writes that were left out are counted', skipped(() => { el.textContent = 'Leave pit 1'; el.textContent = 'Leave pit 1'; }) === 2);
  const e = new HTMLElement_();
  say('text: an empty element that gets "" (or null) is left alone; one with text is emptied', done(() => { e.textContent = ''; e.textContent = null; }) === 0 && done(() => { e.textContent = 'x'; }) === 1 && done(() => { e.textContent = ''; }) === 1 && e.childNodes.length === 0);
  const parent = new HTMLElement_(); parent.childNodes = [new HTMLElement_()];
  say('text: "" on an element that has child elements still empties it (the text of the children is empty, the children are not)', done(() => { parent.textContent = ''; }) === 1 && parent.childNodes.length === 0);
  const two = new HTMLElement_(); two.childNodes = [Object.assign(new Node_(3), { data: 'a' }), Object.assign(new Node_(3), { data: 'b' })];
  say('text: an element with two text nodes is written, also when the text is the same ("ab"), so it ends with one', done(() => { two.textContent = 'ab'; }) === 1 && two.childNodes.length === 1);
  const t = Object.assign(new Node_(3), { data: 'q' });
  say('text: a text node itself is always written', done(() => { t.textContent = 'q'; }) === 1);
  say('text: a number is compared as text (5 over "5" is left out)', done(() => { e.textContent = 5; }) === 1 && done(() => { e.textContent = 5; e.textContent = '5'; }) === 0); }

{ const el = new HTMLElement_();
  say('hidden: false over false is left out; true is written once, then left out; false again is written', done(() => { el.hidden = false; }) === 0 && done(() => { el.hidden = true; }) === 1 && done(() => { el.hidden = true; }) === 0 && done(() => { el.hidden = false; }) === 1);
  say('hidden: only a real true or false is compared (1, "until-found" and the like are written as always)', done(() => { el.hidden = 0; }) === 1 && done(() => { el.hidden = 'until-found'; }) === 1 && done(() => { el.hidden = 'until-found'; }) === 1);
  say('title: the same title is left out; another is written; a number is compared as text', done(() => { el.title = 'Not now'; }) === 1 && done(() => { el.title = 'Not now'; }) === 0 && done(() => { el.title = 'Lap'; }) === 1 && done(() => { el.title = 3; el.title = '3'; }) === 1);
  const c = new HTMLElement_();
  say('class: the same class name is left out, another is written', done(() => { c.className = 'row ok'; }) === 1 && done(() => { c.className = 'row ok'; }) === 0 && done(() => { c.className = 'row warn'; }) === 1); }

for (const [name, K] of [['button', HTMLButtonElement_], ['input', HTMLInputElement_], ['select', HTMLSelectElement_], ['textarea', HTMLTextAreaElement_]] as [string, typeof HTMLButtonElement_][]) {
  const el = new K();
  say(`disabled (${name}): the same is left out, a change is written, any truthy value counts as true`, done(() => { el.disabled = false; }) === 0 && done(() => { el.disabled = true; }) === 1 && done(() => { el.disabled = true; }) === 0 && done(() => { el.disabled = 1; el.disabled = 'yes'; }) === 0 && done(() => { el.disabled = 0; }) === 1 && el.disabled === false);
}

{ const el = new HTMLElement_();
  say('attribute: a first value is written; the same value again is left out; another value is written', done(() => { el.setAttribute('aria-pressed', 'false'); }) === 1 && done(() => { el.setAttribute('aria-pressed', 'false'); }) === 0 && done(() => { el.setAttribute('aria-pressed', 'true'); }) === 1 && el.getAttribute('aria-pressed') === 'true');
  say('attribute: a number or a boolean is compared as text (5 over "5", true over "true")', done(() => { el.setAttribute('data-n', '5'); el.setAttribute('data-n', 5); el.setAttribute('aria-pressed', true); }) === 1);
  say('attribute: another attribute is its own (aria-pressed true does not hide a data-active false)', done(() => { el.setAttribute('data-active', 'false'); }) === 1); }

{ const s = new CSSStyleDeclaration_();
  say('style property: a first value is written; the same again is left out; another is written', done(() => { s.setProperty('--wf', '0.35'); }) === 1 && done(() => { s.setProperty('--wf', '0.35'); }) === 0 && done(() => { s.setProperty('--wf', '0.5'); }) === 1);
  say('style property: the same value with another priority is written (important)', done(() => { s.setProperty('--wf', '0.5', 'important'); }) === 1 && done(() => { s.setProperty('--wf', '0.5', 'important'); }) === 0 && done(() => { s.setProperty('--wf', '0.5'); }) === 1);
  say('style property: null takes the property out (written), and a property that was never set is not "the same" as an empty text', done(() => { s.setProperty('--wf', null); }) === 1 && done(() => { s.setProperty('--other', null); }) === 1); }

{ // a check that fails must never keep a write from happening
  const bad = new HTMLElement_(); bad.getAttribute = () => { throw new Error('no'); };
  say('when the check itself fails, the write is done as always', done(() => { bad.setAttribute('a', '1'); }) === 1);
  say('install with nothing, or with a window that has no classes, does nothing and does not fail', Quiet.install(null) === 0 && Quiet.install({}) === 0 && Quiet.install({ Node: {} }) === 0); }

{ // a window whose classes can not be changed
  const frozen = {}; Object.defineProperty(frozen, 'Element', { get() { throw new Error('locked'); } });
  let r; try { r = Quiet.install(frozen); } catch (x) { r = 'threw'; }
  say('a window that refuses the change leaves the page to write as always (install does not throw)', r === 0); }

// ---- the edges (found by breaking the guard on purpose) ----
{ const t = Object.assign(new Node_(3), { data: 'q' });
  say('text: "" on a text node itself empties it (a text node has no children, so it is not "already empty")', done(() => { t.textContent = ''; }) === 1 && t.data === '');
  const ab = new HTMLElement_(); ab.childNodes = [Object.assign(new Node_(3), { data: 'ab' }), Object.assign(new Node_(3), { data: 'cd' })];
  say('text: two text nodes whose first one is the text asked for are still written ("ab" over "ab" + "cd")', done(() => { ab.textContent = 'ab'; }) === 1 && ab.childNodes.length === 1 && ab.textContent === 'ab');
  const cm = new HTMLElement_(); cm.childNodes = [Object.assign(new Node_(8), { data: 'x' })];
  say('text: an element whose only child is a comment with that text is written (a comment is not a text)', done(() => { cm.textContent = 'x'; }) === 1 && cm.childNodes[0].nodeType === 3);
  say('class: a class that is not a text (the class of a drawing is an object) is never "the same"', Quiet.SAME.className({ className: {} }, 'x') === false && Quiet.SAME.className({ className: {} }, '[object Object]') === false);
  const th = new HTMLElement_(); Object.defineProperty(th, 'firstChild', { get() { throw new Error('no'); } });
  say('text: when the check fails the write is done as always', done(() => { th.textContent = 'a'; }) === 1);
  const s = new CSSStyleDeclaration_(); s.setProperty('--n', 'null');
  say('style property: null takes away a property whose value is the word null (written, not "the same")', done(() => { s.setProperty('--n', null); }) === 1 && s.getPropertyValue('--n') === ''); }

// ---- on the page: it puts itself in place (only in a window with classes and a document) ----
{ const vm = require('vm'), code = fs.readFileSync(R + 'renderer/quiet.js', 'utf8');
  const page = (withDocument: boolean) => {
    let n = 0; const ctx = vm.createContext({}); ctx.window = ctx; if (withDocument) ctx.document = {};
    ctx.Node = class { declare firstChild: unknown; declare nodeType: number; constructor() { this.nodeType = 1; this.firstChild = null; } get textContent() { return ''; } set textContent(_v) { n++; } };
    vm.runInContext(code, ctx);
    const el = new ctx.Node(); el.textContent = ''; el.textContent = '';
    return { writes: n, Quiet: ctx.Quiet };
  };
  const a = page(true), b = page(false);
  say('on a page (a window with a document) quiet.js is on by itself: an empty element given "" twice is not written', a.writes === 0 && a.Quiet.skipped() === 2);
  say('...and without a document it does not touch anything (but the module is there)', b.writes === 2 && b.Quiet.skipped() === 0 && typeof b.Quiet.install === 'function'); }

// ---- the page loads it first ----
{ const html = fs.readFileSync(R + 'renderer/index.html', 'utf8'), tags = html.match(/<script src="[^"]+"><\/script>/g) || [];
  const at = (n: string) => tags.findIndex((t: string) => t.includes('"' + n + '"'));
  say('index.html loads quiet.js, right after webapi.js and before every other script of the app', at('webapi.js') === 0 && at('quiet.js') === 1 && at('cars.js') === 2 && at('listnum.js') === 3); }

// ---- a widget whose text changes is not given the same colours again ----
{ const LiveCanvas = require(R + 'renderer/canvas.js');
  let out = { html: '1', color: '', bg: '' }, styleCalls = 0, solid = 0;
  (globalThis as QuietGlobals).Timing = { content: () => out };
  (globalThis as QuietGlobals).Widgets = { U: 1000, layoutOfWidget: require(R + 'renderer/widgets.js').layoutOfWidget };
  globalThis.Frame = { present(){}, fit(){}, style: () => { styleCalls++; return { background: 'x' }; }, solidity: () => { solid++; return 1; } };
  const sets: (string | symbol)[] = []; const style = new Proxy({}, { set: (t, k, v) => { sets.push(k); (t as Record<PropertyKey, unknown>)[k] = v; return true; }, get: (t, k) => (k === 'setProperty' ? (a: string, b: string) => { sets.push(a); (t as Record<PropertyKey, unknown>)[a] = b; } : (t as Record<PropertyKey, unknown>)[k]) });
  const n = { w: {}, layout: {}, el: { style, classList: {add(){},remove(){}} }, val: { style: {}, innerHTML: '' }, base: {}, last: null };
  const paint = () => LiveCanvas.paint([n], {});
  paint();
  say('the first paint gives the widget its colours (colour, background, border, solidity)', styleCalls === 1 && solid === 1 && sets.includes('color') && sets.includes('--wf') && n.val.innerHTML === '1');
  sets.length = 0; out = { html: '2', color: '', bg: '' }; paint();
  say('the text changes ten times a second but the colours do not: the new text is drawn, the colours are not written again', n.val.innerHTML === '2' && styleCalls === 1 && solid === 1 && sets.length === 0);
  out = { html: '2', color: '', bg: '' }; paint(); out = { html: '2', color: '', bg: '' }; paint();
  say('nothing changed at all: nothing is written', styleCalls === 1 && n.val.innerHTML === '2');
  out = { html: '2', color: '', bg: '#ffd400' }; paint();
  say('the background changes (a flag): the colours are written again, once', styleCalls === 2 && solid === 2);
  out = { html: '2', color: '#fff', bg: '#ffd400' }; paint();
  say('...and so does the text colour', styleCalls === 3);
  out = { html: '3', color: '#fff', bg: '#ffd400' }; paint(); out = { html: '4', color: '#fff', bg: '#ffd400' }; paint();
  say('...and then the same colours are left alone again while the text goes on changing', styleCalls === 3 && n.val.innerHTML === '4');
  out = { html: '4', color: '', bg: '' }; paint();
  say('back to the first colours: they are written again (the last colours are kept, not the first)', styleCalls === 4);
  delete (globalThis as QuietGlobals).Timing; delete (globalThis as QuietGlobals).Widgets; delete globalThis.Frame; }

// ---- the painter tells how long each part of a widget took (1.60.1: for the Performance report; nothing is measured when nobody asks) ----
{ const LiveCanvas = require(R + 'renderer/canvas.js');
  let T = 0, out: { html?: string; color?: string; bg?: string; boom?: boolean } = { html: '1', color: '', bg: '' }, nowCalls = 0;
  const tm: QuietTimer = { now: () => { nowCalls++; return T; }, adds: [], add: (...a) => tm.adds.push(a) };
  (globalThis as QuietGlobals).Timing = { content: () => { T += 5; if (out.boom) throw new Error('x'); return out; } };
  (globalThis as QuietGlobals).Widgets = { U: 1000, layoutOfWidget: require(R + 'renderer/widgets.js').layoutOfWidget };
  globalThis.Frame = { present(){}, fit(el: unknown,w: { layoutKind?: string }){if(w.layoutKind==="rows")(globalThis as QuietGlobals).Rows!.fitText(el);}, style: () => { T += 2; return {}; }, solidity: () => 1 };
  (globalThis as QuietGlobals).Rows = { fitText: () => { T += 11; } };
  (globalThis as QuietGlobals).WxW = { fit: () => { T += 13; } };
  const mkNode = (type: string) => { const style = new Proxy({}, { set: (t, k, v) => { (t as Record<PropertyKey, unknown>)[k] = v; return true; }, get: (t, k) => (k === 'setProperty' ? (a: string, b: string) => { (t as Record<PropertyKey, unknown>)[a] = b; } : (t as Record<PropertyKey, unknown>)[k]) });
    return { w: { type }, layout: {}, el: { style, classList: {add(){},remove(){}} }, val: { style: {}, _h: '', set innerHTML(v) { T += 7; this._h = v; }, get innerHTML() { return this._h; }, querySelectorAll: () => [] }, base: {}, last: null }; };
  const n = mkNode('laptime');
  LiveCanvas.paint([n], {}, tm);
  say('with a timer: a widget that is drawn says its type and the three times: text 5, page 7 + 2 (the colours), fit 0', tm.adds.length === 1 && tm.adds[0][0] === 'laptime' && tm.adds[0][1] === 5 && tm.adds[0][2] === 9 && tm.adds[0][3] === 0);
  tm.adds.length = 0; LiveCanvas.paint([n], {}, tm);
  say('...a widget whose text did not change says only the time of making its text (nothing was written, nothing fitted)', tm.adds.length === 1 && tm.adds[0][1] === 5 && tm.adds[0][2] === 0 && tm.adds[0][3] === 0);
  n.w.type='leaderboard'; tm.adds.length = 0; out = { html: '<div class="rrows">x</div>', color: '', bg: '' }; LiveCanvas.paint([n], {}, tm);
  say('...a leaderboard of row designs: the fitting of its text is counted as fit (11), apart from the page (7)', tm.adds[0][1] === 5 && tm.adds[0][2] === 7 && tm.adds[0][3] === 11);
  n.w.type='wxforecast'; tm.adds.length = 0; out = { html: '<div class="wxw">x</div>', color: '#fff', bg: '' }; LiveCanvas.paint([n], {}, tm);
  say('...a weather widget: its fit (13) is counted as fit, and the new colours (2) as page: 7 + 2', tm.adds[0][1] === 5 && tm.adds[0][2] === 9 && tm.adds[0][3] === 13);
  tm.adds.length = 0; out = { boom: true }; const b: ReturnType<typeof mkNode> & { failed?: boolean } = mkNode('lastlap'); b.failed = true; LiveCanvas.paint([b], {}, tm);
  say('...a widget that fails says nothing (and the others go on)', tm.adds.length === 0);
  out = { html: '1', color: '', bg: '' }; tm.adds.length = 0; LiveCanvas.paint([mkNode('a'), mkNode('b'), mkNode('c')], {}, tm);
  say('...every widget says its own type, in order', tm.adds.map((a: (string | number)[]) => a[0]).join() === 'a,b,c');
  nowCalls = 0; LiveCanvas.paint([mkNode('d')], {}); LiveCanvas.paint([mkNode('d')], {}, null); LiveCanvas.paint([mkNode('d')], {}, undefined);
  say('without a timer nothing is measured (the clock is not read at all)', nowCalls === 0);
  const n2 = mkNode('e'); LiveCanvas.paint([n2], {}); LiveCanvas.paint([n2], {}, tm);
  say('...and the result on the page is the same with or without the timer', n2.val.innerHTML === '1');
  delete (globalThis as QuietGlobals).Timing; delete (globalThis as QuietGlobals).Widgets; delete globalThis.Frame; delete (globalThis as QuietGlobals).Rows; delete (globalThis as QuietGlobals).WxW; }

// ---- 1.60.2: a widget is compared part by part, not as one long text ----
{ const LiveCanvas = require(R + 'renderer/canvas.js');
  let out: { html: string; color: string; bg: string; disabled?: boolean } = { html: 'a', color: '', bg: '', disabled: false }, writes = 0, contentCalls = 0, T = 0;
  (globalThis as QuietGlobals).Timing = { content: () => { contentCalls++; T += 3; return out; } };
  (globalThis as QuietGlobals).Widgets = { U: 1000, layoutOfWidget: require(R + 'renderer/widgets.js').layoutOfWidget };
  globalThis.Frame = { present(){}, fit(){}, style: () => ({}), solidity: () => 1 };
  const style = new Proxy({}, { set: (t, k, v) => { (t as Record<PropertyKey, unknown>)[k] = v; return true; }, get: (t, k) => (k === 'setProperty' ? (a: string, b: string) => { (t as Record<PropertyKey, unknown>)[a] = b; } : (t as Record<PropertyKey, unknown>)[k]) });
  const n = { w: { type: 'x' }, layout: {}, el: { style, classList: {add(){},remove(){}} }, val: { style: {}, set innerHTML(v) { writes++; (this as { _h?: unknown })._h = v; }, get innerHTML(): unknown { return (this as { _h?: unknown })._h; } }, base: {}, last: null };
  const paint: (tm?: unknown) => unknown = tm => LiveCanvas.paint([n], {}, tm);
  paint(); say('the first paint writes the widget', writes === 1 && n.val.innerHTML === 'a');
  out = { html: 'a', color: '', bg: '', disabled: false }; paint();
  say('the same text, colour, background and state again: nothing is written', writes === 1);
  out = { html: 'b', color: '', bg: '', disabled: false }; paint(); say('another text: written', writes === 2 && n.val.innerHTML === 'b');
  out = { html: 'b', color: '#f00', bg: '', disabled: false }; paint(); say('...another colour retains content', writes === 2);
  out = { html: 'b', color: '#f00', bg: '#000', disabled: false }; paint(); say('...another background retains content', writes === 2);
  out = { html: 'b', color: '#f00', bg: '#000', disabled: true }; paint(); say('...a disabled change retains content', writes === 2);
  out = { html: 'b', color: '#f00', bg: '#000', disabled: true }; paint(); say('...and then the same again: nothing', writes === 2);
  n.last = null; paint(); say('a widget that is told to forget what it showed (the Race tab is shown again) is drawn once more', writes === 3);
  out = { html: 'b', color: '#f00', bg: '#000', disabled: undefined }; paint(); say('...a removed disabled state retains content', writes === 3);
  const big = 'x'.repeat(3e6); const same = big + 'y'; out = { html: same, color: '', bg: '' }; paint(); const w1 = writes;
  out = { html: same, color: '', bg: '' }; paint(); say('a text of three million characters that is the very same text is recognised without writing', writes === w1);
  out = { html: big + 'y', color: '', bg: '' }; paint(); say('...an equal text made again is also recognised', writes === w1);
  out = { html: big + 'z', color: '', bg: '' }; paint(); say('...one character different is written', writes === w1 + 1);
  const tm: QuietTimer = { now: () => T, adds: [], add: (...a) => tm.adds.push(a) };
  out = { html: 'q', color: '', bg: '' }; paint(tm); tm.adds.length = 0; T = 0; paint(tm);
  say('with a timer an unchanged widget says its type and the time of making the text (and seeing that it is the same), nothing for the page or the fit', tm.adds.length === 1 && tm.adds[0][0] === 'x' && tm.adds[0][1] === 3 && tm.adds[0][2] === 0 && tm.adds[0][3] === 0);
  delete (globalThis as QuietGlobals).Timing; delete (globalThis as QuietGlobals).Widgets; delete globalThis.Frame; }

// ---- 1.60.5: a Delta Timer badge is fitted with fitQuick, and the timer hears how it went ----
{ const LiveCanvas = require(R + 'renderer/canvas.js');
  let out = { html: '<span class="dlt-badge">1</span>', color: '', bg: '' }, T = 0; const calls: unknown[][] = [];
  (globalThis as QuietGlobals).Timing = { content: () => out };
  (globalThis as QuietGlobals).Widgets = { U: 1000, layoutOfWidget: require(R + 'renderer/widgets.js').layoutOfWidget };
  globalThis.Frame = { present(){}, fit(){}, style: () => ({}), solidity: () => 1 };
  (globalThis as QuietGlobals).Delta = { fitQuick: (root: unknown, measure: unknown, note: ((what: { why: string }) => void) | undefined) => { calls.push(['quick', root, measure, note]); if (note) note({ why: 'first' }); }, fit: (root: unknown) => calls.push(['fit', root]) };
  const style = new Proxy({}, { set: (t, k, v) => { (t as Record<PropertyKey, unknown>)[k] = v; return true; }, get: (t, k) => (k === 'setProperty' ? (a: string, b: string) => { (t as Record<PropertyKey, unknown>)[a] = b; } : (t as Record<PropertyKey, unknown>)[k]) });
  const mk = (type: string) => ({ w: { type }, layout: {}, el: { style, classList: {add(){},remove(){}} }, val: { style: {}, innerHTML: '', id: type }, base: {}, last: null });
  const heard: [string, { why: string }][] = []; const tm = { now: () => T, add: () => {}, note: (type: string, what: { why: string }) => heard.push([type, what]) };
  const a = mk('dlaptime');
  LiveCanvas.paint([a], {}, tm);
  say('a widget with a Delta badge is fitted with fitQuick, given its own value box, no measure of its own, and a note', calls.length === 1 && calls[0][0] === 'quick' && calls[0][1] === a.val && calls[0][2] === undefined && typeof calls[0][3] === 'function');
  say('...and the note tells the timer the type of the widget and what happened to the badge', heard.length === 1 && heard[0][0] === 'dlaptime' && heard[0][1].why === 'first');
  calls.length = 0; heard.length = 0; const b = mk('dbestlap'); LiveCanvas.paint([b], {});
  say('without a timer there is no note (nothing to tell, nothing made)', calls.length === 1 && calls[0][3] === undefined && heard.length === 0);
  calls.length = 0; LiveCanvas.paint([mk('dlaplap')], {}, { now: () => T, add: () => {} });
  say('...a timer of an older kind (no note) is fine too', calls.length === 1 && calls[0][3] === undefined);
  calls.length = 0; heard.length = 0; const c = mk('dsessionrecord'); LiveCanvas.paint([c], {}, tm); LiveCanvas.paint([c], {}, tm);
  say('a widget whose text did not change is not fitted again, and tells nothing', calls.length === 1 && heard.length === 1);
  delete (globalThis as QuietGlobals).Delta!.fitQuick; calls.length = 0; LiveCanvas.paint([mk('dlaptime')], {}, tm);
  say('an older Delta without fitQuick (a stand-in) is fitted with fit(), as before', calls.length === 1 && calls[0][0] === 'fit');
  out = { html: '<b>no badge</b>', color: '', bg: '' }; calls.length = 0; LiveCanvas.paint([mk('laptime')], {}, tm);
  say('a widget without a badge does not call the Delta fit at all', calls.length === 0);
  delete (globalThis as QuietGlobals).Timing; delete (globalThis as QuietGlobals).Widgets; delete globalThis.Frame; delete (globalThis as QuietGlobals).Delta; }

console.log(fails ? `\n${fails} FAILED` : '\nquiet PASSED');
process.exit(fails ? 1 : 0);
