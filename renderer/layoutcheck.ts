// (2.4.0, SlotForgeRestyle.md "Try It") what the Layout Editor checks and tells: the words of a custom text a widget does not know ({lapsleft} on a
// lane), the race setups that use a layout (main screen or second display), and what deleting a layout changes in them. Pure: editor.js shows it,
// tests/layouttry.test.js checks it in Node.
const LayoutCheckLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): Widgets is read from it and LayoutCheck is set on it
  'use strict';
  const W = () => (typeof module !== 'undefined' ? require!('./widgets.js') : root.Widgets);
  const LANE = () => W().TEXT_LANE_VARS.map((v: string[]) => v[0]),
    RACE = () => W().TEXT_RACE_VARS.map((v: string[]) => v[0]);
  // the same thing for a lane and for the whole race
  const SAME = {
    lapsleft: 'lapstogo',
    lapstogo: 'lapsleft',
    racedistance: 'distleft',
    distleft: 'racedistance',
    trackrecord: 'record',
    record: 'trackrecord',
    racename: 'session',
    setup: 'session'
  };
  // one letter wrong, missing, extra or two swapped, twice at most ("nmae" for "name")
  function dist(a: string, b: string) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    return d[a.length][b.length];
  }
  const prefix = (a: string, b: string) => {
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return i;
  };
  // the words of a custom text widget it does not fill: [{ word, other: 'race' | 'lane' | '', suggest }]
  function unknownWords(w: SF.Widget | null | undefined) {
    if (!w || !['textlane', 'textrace'].includes(w.type)) return [];
    const opt = w.opt || {};
    if (opt.composition) return []; // (a composed text picks its values from a list: nothing typed by hand)
    const lane = w.type === 'textlane',
      text = opt.text ?? (lane ? W().TEXT_LANE_DEFAULT : W().TEXT_RACE_DEFAULT),
      own = lane ? LANE() : RACE(),
      other = lane ? RACE() : LANE();
    const seen = new Set(),
      out: SF.LayoutWord[] = [];
    String(text).replace(/\{(\w+)\}/g, (m, k) => {
      if (own.includes(k) || seen.has(k)) return m;
      seen.add(k);
      const typo = own
          .map((x: string) => [x, dist(x, k)])
          .filter(([, n]: [string, number]) => n <= (k.length > 4 ? 2 : 1))
          .sort((a: [string, number], b: [string, number]) => a[1] - b[1])[0],
        start = own
          .map((x: string) => [x, prefix(x, k)])
          .filter(([, n]: [string, number]) => n >= Math.max(4, Math.ceil(k.length * 0.6))) // (most of the word: "race" alone does not make {racename} {racedistance})
          .sort((a: [string, number], b: [string, number]) => b[1] - a[1] || a[0].length - b[0].length)[0];
      const head = own.filter((x: string) => x.length >= 4 && k.startsWith(x)).sort((a: string, b: string) => b.length - a.length)[0]; // ("bestlap": {best})
      const suggest =
        ((SAME as Record<string, string>)[k] && own.includes((SAME as Record<string, string>)[k]) && (SAME as Record<string, string>)[k]) ||
        (typo && typo[0]) ||
        head ||
        (start && start[0]) ||
        '';
      out.push({ word: k, other: other.includes(k) ? (lane ? 'race' : 'lane') : '', suggest });
      return m;
    });
    return out;
  }
  // the widgets of a layout with words they do not know: [{ index, title, lane, words }]
  function problems(layout: { widgets?: SF.Widget[] } | null | undefined) {
    return ((layout && layout.widgets) || [])
      .map((w: SF.Widget, index: number) => ({ index, w, words: unknownWords(w) }))
      .filter(x => x.words.length)
      .map(({ index, w, words }) => ({
        index,
        title: w.title || (w.type === 'textlane' ? 'Custom text (per lane)' : 'Custom text (race)'),
        lane: w.type === 'textlane' ? (w.lane || 0) + 1 : 0,
        words
      }));
  }
  // one line of advice for a word
  function advice(x: SF.LayoutWord, type: string) {
    const where = type === 'textlane' ? 'a car' : 'the whole race';
    if (x.other === 'race')
      return `{${x.word}} is a word of the whole race, not of a car. ${x.suggest ? `On a car use {${x.suggest}}, or put it in a race text widget.` : 'Put it in a race text widget.'}`;
    if (x.other === 'lane')
      return `{${x.word}} is a word of a car, not of the whole race. ${x.suggest ? `Use {${x.suggest}}, or put it in a per-car text widget.` : 'Put it in a per-car text widget.'}`;
    return `{${x.word}} is not a word of ${where}.${x.suggest ? ` Did you mean {${x.suggest}}?` : ''} It shows as typed.`;
  }
  // the race setups that use a layout: [{ id, name, screen: 'main' | 'second' }]
  function usedBy(setups: SF.RaceSetup[] | null | undefined, id: string) {
    const out: { id: string; name: string; screen: string }[] = [];
    (setups || []).forEach((s: SF.RaceSetup) => {
      if (!s || !id) return;
      if (s.layout === id) out.push({ id: s.id, name: s.name || '(unnamed)', screen: 'main' });
      if (s.layout2 === id) out.push({ id: s.id, name: s.name || '(unnamed)', screen: 'second' });
    });
    return out;
  }
  // deleting a layout: the changes to the race setups that use it, with what they use instead ('' = the default layout; on the second display:
  // the same as the main screen) -> [{ id, patch }]
  function deletePlan(setups: SF.RaceSetup[] | null | undefined, id: string, instead = '') {
    const by = new Map();
    usedBy(setups, id).forEach(u => {
      const p = by.get(u.id) || {};
      p[u.screen === 'main' ? 'layout' : 'layout2'] = instead === id ? '' : instead || '';
      by.set(u.id, p);
    });
    return [...by].map(([sid, patch]) => ({ id: sid, patch }));
  }
  // (2.4.0) the layouts and leaderboard rows whose widgets use a chart design or a picture set (its id in a widget's options) -> [names]
  function layoutsUsing(id: string, lists: any) {
    // any: lists of layouts and row designs, joined with [].concat (which the types would take as never[])
    if (!id) return [];
    const has = (w: SF.Widget | null | undefined) => w && w.opt && JSON.stringify(w.opt).includes(JSON.stringify(String(id)));
    return []
      .concat(...(lists || []).map((l: unknown) => l || []))
      .filter((l: { widgets?: SF.Widget[] } | null) => l && (l.widgets || []).some(has))
      .map((l: { name?: string }) => l.name || '(unnamed)');
  }
  // the line on a card: "Used in 2 layouts · QA layout, Club night TV" (as the Widget Builder says it)
  function usesLine(names: string[]) {
    const esc = (s: string | null | undefined) =>
      String(s ?? '').replace(
        /[&<>"']/g,
        c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
      );
    return names.length
      ? `Used in <b>${names.length} ${names.length === 1 ? 'layout' : 'layouts'}</b> · ${esc(names.slice(0, 3).join(', '))}${names.length > 3 ? ' +' + (names.length - 3) : ''}`
      : '<span class="lt-none">Not in a layout yet</span>';
  }
  const api = { unknownWords, problems, advice, usedBy, deletePlan, layoutsUsing, usesLine };
  root.LayoutCheck = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LayoutCheck: typeof LayoutCheckLib;
