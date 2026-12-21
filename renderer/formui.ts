// The controls of a form that are made of buttons (1.70.0): a switch for a yes or no question, a row of buttons for a short choice (segmented), cards for a choice that needs a line of
// explaining, a row of boxes for a list of numbers, and the picker for the kind of a race setup (see setupwords.js). Pure functions that make HTML, so they can be tested without a screen.
// Every control is only a face for a setting that is stored as before: the setting stays in the form as a hidden field (a select, or a text), the buttons change its value, and the form
// reads, shows and saves that one value. So the stored values of a setting do not change and an old setting opens as it was. A setting says which control it has with `ui`:
//   'switch' (+ `on`: the stored value of On, the other option is Off)   'seg' / 'cards' (+ `offer`: the values that are offered, in this order; `full`: use the whole width)
//   'boxes' (a list of numbers, 1st, 2nd, 3rd and so on)   'kind' (the picker of a race setup)
//   'sentence' (1.73.0: two numbers in one line of words, "Every [5] points add [5] seconds": `sentence` = [the word before the first number, its unit, the word between, the unit of the second number],
//   `with` = the setting of the second number, which has `ui: 'with'` and is drawn by the first)
//   'cell' (1.74.0: a number that sits in a table of the form, which draws it itself: this control draws nothing)   `third: true` on a switch (three switches share one row)
//   `{unit}` (1.74.0) as the unit of a sentence, or as the `suffix` of a number: the word that the form has chosen, laps or minutes (syncUnits writes it again when that choice changes)
// The text of a switch is the label of the setting. A card has a line under its name: the third part of its option ([value, name, line]).
const FormUILib = (function (root: any) {
  // any: the page's window or Node's globalThis: ListNum is read by name
  const esc = (s: string | number | null | undefined) =>
    String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const nth = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10 > 3 ? 0 : n % 10]}`; // 1st, 2nd, 3rd, 4th ... 11th, 12th, 21st
  const MAX_BOXES = 12;
  const maxOf = (f?: { boxWord?: string } | null) => (f && f.boxWord === 'round' ? 10 : MAX_BOXES); // (a Qualy Shootout has up to 10 rounds) // the boxes of a list of numbers: how many positions a person can add (a list that has more is shown whole)

  // the setting itself, hidden: the form reads it as it reads any select
  const hiddenSelect = (f: SF.FormUISetting, v: string) =>
    `<select id="f-${esc(f.id)}" hidden tabindex="-1" aria-hidden="true">${f.options.map((o: string[]) => `<option value="${esc(o[0])}"${o[0] === v ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
  // the options that are offered as buttons: all of them, or the ones the setting lists (a stored value that is not offered stays in the hidden select)
  const offered = (f: any) =>
    // any: a setting (its offered options are found with find, which TypeScript cannot narrow)
    Array.isArray(f.offer) ? f.offer.map((k: string) => f.options.find((o: string[]) => o[0] === k)).filter(Boolean) : f.options;
  const hint = (f: SF.FormUISetting, text?: string) => (text ? `<span class="muted hint" id="hn-${esc(f.id)}">${esc(text)}</span>` : '');
  const wrap = (f: SF.FormUISetting, cls: string, inner: string) =>
    `<div class="field${f.full || cls.includes('full') ? ' full' : ''} fu ${cls}" data-key="${esc(f.id)}">${inner}</div>`;
  // (SlotForge Grid) `tag`: a short line beside the question (a choice that waits for something)
  const question = (f: SF.FormUISetting, label: string | undefined) =>
    `<span class="fu-q" id="ql-${esc(f.id)}">${esc(label)}${f.optional && f.optionalMark !== false ? ' <span class="muted">(optional)</span>' : ''}${f.tag ? ` <span class="fu-tag">${esc(f.tag)}</span>` : ''}</span>`;

  // a row of buttons, one of them chosen
  function seg(f: SF.FormUISetting, v: string, ctx: SF.FormUIContext) {
    return wrap(
      f,
      'fu-segfield',
      `${question(f, ctx.label)}<div class="fu-seg" role="group" aria-labelledby="ql-${esc(f.id)}" data-ctl="${esc(f.id)}">` +
        offered(f)
          .map(
            (o: string[]) =>
              `<button type="button" class="fu-b${o[0] === v ? ' on' : ''}" aria-pressed="${o[0] === v}" data-pick="${esc(f.id)}" data-val="${esc(o[0])}"${(f.disable || []).includes(o[0]) ? ` disabled${f.disableWhy ? ` title="${esc(f.disableWhy)}"` : ''}` : ''}>${esc(o[1])}</button>`
          )
          .join('') +
        `</div>${hiddenSelect(f, v)}${hint(f, ctx.hint)}`
    );
  }
  // cards: a name and a line, one of them chosen
  function cards(f: SF.FormUISetting, v: string, ctx: SF.FormUIContext) {
    const icon = (k: string) => (ctx.icon && f.icons && f.icons[k] ? `<span class="fu-ci">${ctx.icon(f.icons[k])}</span>` : '');
    return wrap(
      f,
      'fu-cardfield full',
      `${question(f, ctx.label)}<div class="fu-cards" role="group" aria-labelledby="ql-${esc(f.id)}" data-ctl="${esc(f.id)}">` +
        offered(f)
          .map(
            (o: string[]) =>
              `<button type="button" class="fu-card${o[0] === v ? ' on' : ''}" aria-pressed="${o[0] === v}" data-pick="${esc(f.id)}" data-val="${esc(o[0])}"><span class="fu-ct">${icon(o[0])}<b>${esc(o[1])}</b></span>${o[2] ? `<span class="fu-cd">${esc(o[2])}</span>` : ''}${ctx.icon ? `<span class="fu-ck" aria-hidden="true">${ctx.icon('check')}</span>` : ''}</button>`
          )
          .join('') +
        `</div>${hiddenSelect(f, v)}${hint(f, ctx.hint)}`
    );
  }
  // a switch: On stores `on`, Off stores the other option
  const offOf = (f: SF.FormUISetting) => (f.options.find((o: string[]) => o[0] !== f.on) || [''])[0];
  function switchField(f: SF.FormUISetting, v: string, ctx: SF.FormUIContext) {
    const on = v === f.on;
    return wrap(
      f,
      f.third ? 'fu-switchfield' : 'fu-switchfield full',
      `<button type="button" role="switch" class="fu-sw${on ? ' on' : ''}" aria-checked="${on}" aria-labelledby="ql-${esc(f.id)}"${ctx.hint ? ` aria-describedby="hn-${esc(f.id)}"` : ''} data-pick="${esc(f.id)}" data-on="${esc(f.on)}" data-off="${esc(offOf(f))}">` +
        `<span class="fu-tg" aria-hidden="true"></span><span class="fu-swt"><b id="ql-${esc(f.id)}">${esc(ctx.label)}</b>${hint(f, ctx.hint)}</span></button>${hiddenSelect(f, v)}`
    );
  }
  // the numbers of a list as text ("10, 8, 6") -> the numbers as text, in order (a comma or a space or a semicolon between them)
  const listOf = (text?: string | null) =>
    root.ListNum
      ? root.ListNum.items(text)
      : String(text === undefined || text === null ? '' : text)
          .split(/[\s;,]+/)
          .filter(Boolean);
  // word (2.7.1): 'round' for the minutes of the rounds of a Qualy Shootout ("Round 1"), otherwise the points of the places ("1st")
  const boxRows = (id: string, list: string[], word?: string) =>
    list
      .map(
        (x: string, i: number) =>
          `<label class="fu-box"><small>${word === 'round' ? `Round ${i + 1}` : nth(i + 1)}</small><input type="number" step="any" min="0" data-pbf="${esc(id)}" data-pb="${i}" value="${esc(x)}" aria-label="${word === 'round' ? `Minutes of round ${i + 1}` : `Points for ${nth(i + 1)} place`}"></label>`
      )
      .join('');
  // a list of numbers in boxes: the list is kept in the hidden text field, as it always was ("10, 8, 6, 5")
  function boxes(f: SF.FormUISetting, v: string, ctx: SF.FormUIContext) {
    const list = listOf(v);
    return wrap(
      f,
      'fu-boxfield full',
      `${question(f, ctx.label)}<div class="fu-boxes" role="group" aria-labelledby="ql-${esc(f.id)}"><span class="fu-boxlist" id="pb-${esc(f.id)}"${f.boxWord ? ` data-pbword="${esc(f.boxWord)}"` : ''}>${boxRows(f.id, list, f.boxWord)}</span>` +
        `<button type="button" class="btn small" id="pb-add-${esc(f.id)}" data-pbadd="${esc(f.id)}" aria-label="${f.boxWord === 'round' ? 'Add a round' : 'Add a place'}"${list.length >= maxOf(f) ? ' disabled' : ''}>+</button>` +
        `<button type="button" class="btn small" id="pb-drop-${esc(f.id)}" data-pbdrop="${esc(f.id)}" aria-label="${f.boxWord === 'round' ? 'Take the last round away' : 'Take the last place away'}"${list.length <= 1 ? ' disabled' : ''}>&minus;</button></div>` +
        `<input id="f-${esc(f.id)}" type="text" hidden tabindex="-1" aria-hidden="true" value="${esc(v)}">${hint(f, ctx.hint)}`
    );
  }
  // the picker of a race setup: what kind of session, one race or heats, and do the teams swap drivers. p: { kinds, formats, swaps: [title, line] } (setupwords.js); now: the answers now
  // (2.4.0, Setup Sheet) six kinds: Heats and Endurance are kinds of their own (a race in heats, a race with driver swaps); the switch for a team
  // that swaps drivers is only there for heats. What is stored stays the same (sessionType, enduranceBy).
  const cardOf = (now: SF.SetupParts) =>
    now.kind !== 'race' ? now.kind : now.swaps && now.format !== 'heats' ? 'endurance' : now.format === 'heats' ? 'heats' : 'race';
  function kind(f: SF.FormUISetting, v: string, ctx: SF.FormUIContext & Required<Pick<SF.FormUIContext, 'picker' | 'parts'>>) {
    const p = ctx.picker,
      now = ctx.parts,
      at = cardOf(now),
      ic = (k: string) => (ctx.icon && p.icons && p.icons[k] ? `<span class="fu-ci">${ctx.icon(p.icons[k])}</span>` : '');
    const card = (attr: string, id: string, name: string, line: string, on: boolean) =>
      `<button type="button" class="fu-card${on ? ' on' : ''}" aria-pressed="${on}" ${attr}="${esc(id)}"><span class="fu-ct">${ic(id)}<b>${esc(name)}</b></span><span class="fu-cd">${esc(line)}</span>${ctx.icon ? `<span class="fu-ck" aria-hidden="true">${ctx.icon('check')}</span>` : ''}</button>`;
    return wrap(
      f,
      'fu-kindfield full',
      `${question(f, ctx.label)}<div class="fu-cards fu-c${p.kinds.length > 4 ? 3 : 4}" role="group" aria-labelledby="ql-${esc(f.id)}" data-ctl="kind">${p.kinds.map((k: string[]) => card('data-kind', k[0], k[1], k[2], at === k[0])).join('')}</div>${hint(f, ctx.hint)}` +
        `<div class="fu-race" id="fu-race"${at === 'heats' ? '' : ' hidden'}>` +
        `<button type="button" role="switch" class="fu-sw${now.swaps ? ' on' : ''}" aria-checked="${now.swaps}" aria-labelledby="ql-swaps" aria-describedby="hn-swaps" data-swaps="1"><span class="fu-tg" aria-hidden="true"></span><span class="fu-swt"><b id="ql-swaps">${esc(p.swaps[0])}</b><span class="muted hint" id="hn-swaps">${esc(p.swaps[1])}</span></span></button></div>${hiddenSelect(f, v)}`
    );
  }

  // two numbers in a line of words. ctx.partner: { f (the second setting), v (its value) }. Both numbers are ordinary number fields, with the ids that every setting has, so the form reads and saves them as before.
  // The unit of a number can follow another setting (1.74.0): "{unit}" as the unit of a sentence, or as the `suffix` of a number, is the word that the form has chosen (laps or minutes); the form
  // writes it again when that choice changes (syncUnits). ctx.unitWord: the word now.
  const UNIT = '{unit}';
  const unitSpan = (unit: string, ctx: SF.FormUIContext | null | undefined) =>
    unit === UNIT ? `<span data-unitword="1">${esc((ctx && ctx.unitWord) || 'laps')}</span>` : `<span>${esc(unit)}</span>`;
  function sentence(f: SF.FormUISetting, v: number | undefined, ctx: SF.FormUIContext) {
    const p = ctx.partner,
      w = Array.isArray(f.sentence) ? f.sentence : ['', '', '', ''];
    const box = (g: { id: string; min?: number | string; label?: string }, val: number | string | undefined, unit: string) =>
      `<span class="inunit"><input id="f-${esc(g.id)}" type="number" step="any"${g.min !== undefined ? ` min="${esc(g.min)}"` : ''} value="${esc(val)}" aria-label="${esc(g.label)}">${unitSpan(unit, ctx)}</span>`;
    return wrap(
      f,
      'fu-sentfield full',
      `<div class="fu-sent"><span>${esc(w[0])}</span>${box(f, v, w[1])}<span>${esc(w[2])}</span>${p ? box(p.f, p.v, w[3]) : ''}</div>${hint(f, ctx.hint)}`
    );
  }
  // the second number of a sentence is drawn by the first one, and so is a number that sits in a table (`ui: 'cell'`, 1.74.0: the table draws it, see database.js)
  const partOf = () => '';

  // (SlotForge Grid, docs/previews/ghost-speed-level.html A) the Carrera ghost car's level now: a number 1-15 with "of 15", and its partner
  // (`with`, a setting of two options: 'on' known, 'off' not sure) as the switch "Not sure" beside it, kept in a hidden select as every switch is
  function ghostLevel(f: SF.FormUISetting, v: string | number | undefined, ctx: SF.FormUIContext) {
    const p = ctx.partner,
      unk = !!p && p.v === 'off';
    const sw = p
      ? `<span class="gl-unkf" data-key="${esc(p.f.id)}"><button type="button" role="switch" class="fu-sw${unk ? ' on' : ''}" aria-checked="${unk}" data-pick="${esc(p.f.id)}" data-on="off" data-off="on"><span class="fu-tg" aria-hidden="true"></span><span class="fu-swt">${esc(p.f.label)}</span></button>${hiddenSelect(p.f as SF.FormUISetting, unk ? 'off' : 'on')}</span>`
      : '';
    return `<div class="field full gl-field" data-key="${esc(f.id)}"><label for="f-${esc(f.id)}">${esc(ctx.label)}</label><div class="gl-lvf${unk ? ' unk' : ''}"><input id="f-${esc(f.id)}" type="number" min="1" max="15" step="1" value="${esc(unk ? '' : v)}" placeholder="${unk ? '?' : ''}"${unk ? ' disabled' : ''}><span class="of">of 15</span><span class="muted hint">the trigger step it was taught at</span>${sw}</div></div>`;
  }

  const CONTROLS = { seg, cards, switch: switchField, boxes, kind, sentence, with: partOf, cell: partOf, ghostlevel: ghostLevel };
  const has = (ui: string) => Object.prototype.hasOwnProperty.call(CONTROLS, ui);
  // the whole field: f the setting (with id), v its value, ctx { label, hint, icon(name) -> svg text, picker, parts }
  // a select that has no value (a setting from before the setting existed) holds its first option, as the form always did: the buttons show that one
  const norm = (f: SF.FormUISetting, v?: string | number) =>
    Array.isArray(f.options) && !f.options.some((o: string[]) => o[0] === v) ? f.options[0][0] : v;
  const field = (f: SF.FormUISetting, v: string | number | undefined, ctx: SF.FormUIContext | null | undefined) =>
    (CONTROLS as any)[f.ui](f, f.ui === 'boxes' ? v : norm(f, v), ctx || {}); // any: dynamic key (the control the setting names)

  // ---- after a change: the buttons show the value that the form holds ----
  const setOn = (b: Element, on: boolean, attr?: string) => {
    b.classList.toggle('on', on);
    b.setAttribute(attr || 'aria-pressed', String(on));
  }; // (a button that is pressed, or a switch that is checked)
  // a seg, cards or a switch of the setting `key`, now holding `v`
  function sync(rootEl: ParentNode | null | undefined, f: SF.FormUISetting, v: string) {
    if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return;
    if (f.ui === 'switch') {
      Array.from(rootEl.querySelectorAll(`[data-pick="${f.id}"]`)).forEach(b => setOn(b, v === f.on, 'aria-checked'));
      return;
    }
    if (f.ui === 'seg' || f.ui === 'cards')
      Array.from<HTMLElement>(rootEl.querySelectorAll(`[data-pick="${f.id}"]`)).forEach(b => setOn(b, (b.dataset || {}).val === v));
  }
  // the words of the units, written again after the choice changed: words = { unit: 'laps' | 'minutes', temp: '°C' | '°F', speed: 'km/h' | 'mph' }
  function syncUnits(rootEl: ParentNode | null | undefined, words: Record<string, string | undefined> | null | undefined) {
    if (!rootEl || typeof rootEl.querySelectorAll !== 'function' || !words) return;
    Array.from<HTMLElement>(rootEl.querySelectorAll('[data-unitword]')).forEach(el => {
      if (words.unit !== undefined) el.textContent = words.unit;
    });
    Array.from<any>(rootEl.querySelectorAll('[data-condunit]')).forEach(el => {
      // any: an element of the form (its unit word is read by a dynamic key)
      const w = words[(el.dataset || {}).condunit];
      if (w !== undefined) el.textContent = w;
    });
  }
  // the picker: now = { kind, format, swaps }
  function syncKind(rootEl: ParentNode | null | undefined, byId: (id: string) => HTMLElement | null, now: SF.SetupParts) {
    if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return;
    Array.from<HTMLElement>(rootEl.querySelectorAll('[data-kind]')).forEach(b => setOn(b, (b.dataset || {}).kind === cardOf(now)));
    Array.from<HTMLElement>(rootEl.querySelectorAll('[data-format]')).forEach(b => setOn(b, (b.dataset || {}).format === now.format));
    Array.from(rootEl.querySelectorAll('[data-swaps]')).forEach(b => setOn(b, !!now.swaps, 'aria-checked'));
    const race = byId('fu-race');
    if (race) race.hidden = cardOf(now) !== 'heats';
  }
  // the boxes of a list: the numbers of a list as text, the list as text again, the boxes drawn again after a place is added or taken away
  const joinList = (list: string[]) => list.join(', ');
  // word 'round': a new round takes the length of the one before it; a new place one point less than the one before it
  const addPlace = (list: string[], word?: string) => {
    const last = Number(String(list[list.length - 1] === undefined ? '' : list[list.length - 1]).replace(',', '.'));
    if (word === 'round') return [...list, String(Number.isFinite(last) && last > 0 ? last : 5)];
    return [...list, String(Number.isFinite(last) && last > 0 ? Math.max(0, last - 1) : 0)];
  };
  const dropPlace = (list: string[]) => (list.length > 1 ? list.slice(0, -1) : list);

  const api = {
    field,
    has,
    sync,
    syncKind,
    syncUnits,
    unitSpan,
    UNIT,
    boxRows,
    listOf,
    joinList,
    addPlace,
    dropPlace,
    nth,
    MAX_BOXES,
    maxOf
  };
  root.FormUI = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var FormUI: typeof FormUILib;
