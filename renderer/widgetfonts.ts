// Shared presentation only: saved font references never contain local font files.
const WidgetFontsLib = (function (root: any) {
  // any: the page's window or Node's globalThis: read by name (document, fonts, FontFace ...)
  'use strict';
  const FAMILIES = {
    theme: { label: 'Original / theme', family: '"Segoe UI", system-ui, sans-serif', weights: [400, 700] },
    inter: {
      label: 'Inter — clear and versatile',
      family: '"SF Inter", sans-serif',
      weights: [100, 200, 300, 400, 500, 600, 700, 800, 900]
    },
    highvis: { label: 'High Visibility — Inter Black', family: '"SF Inter", sans-serif', weights: [900] },
    condensed: { label: 'Barlow Condensed — compact', family: '"SF Barlow Condensed", sans-serif', weights: [400, 700, 900] },
    mono: { label: 'Roboto Mono — timing figures', family: '"SF Roboto Mono", monospace', weights: [100, 200, 300, 400, 500, 600, 700] },
    titillium: { label: 'Titillium Web — broadcast', family: '"SF Titillium", sans-serif', weights: [400, 600, 700, 900] },
    typewriter: { label: 'Courier Prime — typewriter', family: '"SF Courier Prime", monospace', weights: [400, 700] },
    techno: { label: 'Chakra Petch — techno', family: '"SF Chakra Petch", sans-serif', weights: [500, 600, 700] }
  };
  const roles = ['title', 'value', 'support'],
    local = new Map(),
    loads = new Map(),
    states = new Map(),
    bindings = new WeakMap(),
    settled = new Set();
  const loadKey = (id: string, weight: number, italic?: boolean) => id + ':' + weight + ':' + !!italic;
  const ready = (id: string, weight: number, italic?: boolean) =>
    id === 'theme' || !root.document?.fonts || settled.has(loadKey(id, weight, italic));
  const notifications = new Map();
  let notificationFrame: number | null = null;
  function notify(el: HTMLElement, binding: { key: string; refit?: () => void }) {
    notifications.set(el, binding);
    if (notificationFrame !== null) return;
    notificationFrame = root.requestAnimationFrame(() => {
      notificationFrame = null;
      const elements = [];
      for (const [node, b] of notifications)
        if (node.isConnected && bindings.get(node) === b) {
          b.refit?.();
          elements.push(node);
        }
      notifications.clear();
      if (elements.length) root.dispatchEvent(new root.CustomEvent('widget-fonts-ready', { detail: { elements } }));
    });
  }
  const esc = (v: string) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const quote = (v: string) => '"' + String(v).replace(/[\\"]/g, '\\$&') + '"';
  const valid = (id?: string) =>
    typeof id === 'string' && (Object.hasOwn(FAMILIES, id) || /^local:[^\x00-\x1f\x7f"'<>;{}\\]{1,120}$/.test(id));
  function clean(raw: any) {
    // any: saved font choices, checked here
    const out: Record<string, string | number> = {};
    for (const role of roles) {
      const id = raw?.[role];
      if (valid(id) || (role === 'support' && id === 'same')) (out as Record<string, string | number>)[role] = id;
      const w = Number(raw?.[role + 'Weight']);
      if (Number.isInteger(w) && w >= 100 && w <= 900 && w % 100 === 0) (out as Record<string, string | number>)[role + 'Weight'] = w;
    }
    return out;
  }
  const enabled = (w: SF.WidgetFontOwner | null | undefined, l: SF.WidgetFontLayout | null | undefined) =>
    Object.keys(clean(w?.fonts)).length + Object.keys(clean(l?.widgetFonts)).length > 0;
  const family = (id: string) =>
    (FAMILIES as Record<string, { family: string; weights: number[] }>)[id]?.family ||
    (valid(id) ? quote(id.slice(6)) + ', "SF Inter", sans-serif' : FAMILIES.theme.family);
  const weights = (id: string) =>
    (FAMILIES as Record<string, { family: string; weights: number[] }>)[id]?.weights ||
    local.get(id)?.weights || [100, 200, 300, 400, 500, 600, 700, 800, 900];
  function resolve(w: SF.WidgetFontOwner = {}, l: SF.WidgetFontLayout = {}) {
    const own = clean(w.fonts),
      base = clean(l.widgetFonts),
      r: any = { ...base, ...own }; // any: per role a font id and a weight, rewritten as they resolve
    for (const role of roles) {
      let id = r[role] || (role === 'support' ? 'same' : 'theme');
      if (id === 'same') id = r.value || 'theme';
      r[role] = id;
      const requested = r[role + 'Weight'];
      r[role + 'Weight'] =
        id === 'highvis'
          ? 900
          : requested
            ? id.startsWith('local:')
              ? requested
              : weights(id).reduce((a: number, b: number) => (Math.abs(b - requested) < Math.abs(a - requested) ? b : a))
            : null;
    }
    return r;
  }
  const status = (id: string) => (id?.startsWith('local:') ? states.get(id) || 'Checking this device…' : '');
  function updateStatus() {
    if (!root.document) return;
    root.document.querySelectorAll('[data-wf-status]').forEach((e: HTMLElement) => (e.textContent = status(e.dataset.wfStatus!)));
  }
  function load(id: string, weight = 400, italic = false) {
    if (!root.document?.fonts || id === 'theme') return Promise.resolve();
    const key = loadKey(id, weight, italic);
    if (loads.has(key)) return loads.get(key);
    const p = (async () => {
      if (id.startsWith('local:')) {
        try {
          await new root.FontFace('sf-local-probe', `local(${quote(id.slice(6))})`).load();
          states.set(id, 'Available on this device. Other devices may use Inter.');
        } catch {
          states.set(id, 'Not available here — using bundled Inter. Saved selection is kept.');
        }
        await root.document.fonts.load(`${italic ? 'italic ' : ''}${weight} 24px "SF Inter"`);
      }
      await root.document.fonts.load(`${italic ? 'italic ' : ''}${weight} 24px ${family(id)}`);
    })()
      .catch(() => {
        states.set(id, 'Font could not load. Using the fallback font.');
      })
      .then(() => root.document.fonts.ready)
      .finally(() => {
        settled.add(key);
        updateStatus();
      });
    loads.set(key, p);
    return p;
  }
  function declarations(w: SF.WidgetFontOwner, l: SF.WidgetFontLayout) {
    if (!enabled(w, l)) return '';
    const r = resolve(w, l);
    return roles
      .map(role => `--wf-${role}-font:${family(r[role])}${r[role + 'Weight'] ? ';--wf-' + role + '-weight:' + r[role + 'Weight'] : ''}`)
      .join(';');
  }
  function configured(w: SF.WidgetFontOwner, l: SF.WidgetFontLayout) {
    const raw: Record<string, string | number> = { ...clean(l?.widgetFonts), ...clean(w?.fonts) };
    return { title: !!raw.title, value: !!raw.value, support: raw.support && raw.support !== 'same' ? true : !!raw.value };
  }
  function attributes(w: SF.WidgetFontOwner, l: SF.WidgetFontLayout, header = false) {
    if (!enabled(w, l)) return '';
    const flags = configured(w, l),
      r = resolve(w, l);
    return (
      ' data-wf' +
      roles
        .map(
          role =>
            ((flags as Record<string, boolean>)[role] ? ' data-wf-' + role + '-font' : '') +
            (r[role + 'Weight'] ? ' data-wf-' + role + '-weight' : '')
        )
        .join('') +
      (header ? ' data-wf-header' : '')
    );
  }
  function apply(el: HTMLElement, w: SF.WidgetFontOwner, l: SF.WidgetFontLayout, refit?: () => void) {
    if (!el?.style) return;
    const on = enabled(w, l),
      r = resolve(w, l),
      flags = configured(w, l);
    const key = JSON.stringify([r, flags, !!w.valueItalic, !!w.titleItalic]),
      prior = bindings.get(el);
    if (on && prior?.key === key) {
      if (refit) prior.refit = refit;
      return;
    }
    el.toggleAttribute('data-wf', on);
    for (const role of roles) {
      el.toggleAttribute('data-wf-' + role + '-font', on && (flags as Record<string, boolean>)[role]);
      el.toggleAttribute('data-wf-' + role + '-weight', on && !!r[role + 'Weight']);
      for (const [suffix, value] of [
        ['font', family(r[role])],
        ['weight', r[role + 'Weight']]
      ]) {
        const key = '--wf-' + role + '-' + suffix;
        if (on && value) el.style.setProperty(key, String(value));
        else el.style.removeProperty(key);
      }
    }
    if (!on) {
      bindings.delete(el);
      return;
    }
    const binding = { key, refit: refit || prior?.refit };
    bindings.set(el, binding);
    const requests = roles.map((role): [string, number, boolean | undefined] => [
      r[role],
      r[role + 'Weight'] || (role === 'title' ? (w.titleBold ? 700 : 400) : w.valueBold === false ? 400 : 700),
      role === 'title' ? w.titleItalic : w.valueItalic
    ]);
    // The caller fits synchronously after applying these styles. A cached,
    // already-loaded font needs no second fit merely because a node is new.
    if (requests.every(args => ready(...(args as [string, number, boolean | undefined])))) return;
    Promise.all(requests.map(args => load(...(args as [string, number, boolean | undefined])))).then(() => {
      if (!el.isConnected || bindings.get(el) !== binding) return;
      notify(el, binding);
    });
  }
  // Used by leaderboard HTML, which is also rendered without a live canvas.
  function rowStyle(w: SF.WidgetFontOwner, l: SF.WidgetFontLayout, header = false) {
    if (!enabled(w, l)) return '';
    const r = resolve(w, l),
      role = header ? 'title' : 'value';
    roles.forEach(k => load(r[k], r[k + 'Weight'] || 400));
    return esc(`;font-family:${family(r[role])}${r[role + 'Weight'] ? ';font-weight:' + r[role + 'Weight'] : ''};${declarations(w, l)}`);
  }
  async function scan() {
    if (typeof root.queryLocalFonts !== 'function')
      throw Error('Installed-font browsing is unavailable here. Use the desktop app, or choose a bundled font.');
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const fonts = await Promise.race([
      root.queryLocalFonts(),
      new Promise((_, reject) => {
        timeout = root.setTimeout(
          () => reject(Error('Font browsing did not respond. Keep the app window active and try again; bundled fonts remain available.')),
          15000
        );
      })
    ]).finally(() => root.clearTimeout(timeout));
    local.clear();
    for (const f of fonts) {
      const id = 'local:' + f.family;
      if (!valid(id)) continue;
      const entry = local.get(id) || { label: f.family, weights: [] };
      const style = f.style.toLowerCase();
      const weight = /black|heavy/.test(style)
        ? 900
        : /extra.?bold|ultra.?bold/.test(style)
          ? 800
          : /semi.?bold|demi/.test(style)
            ? 600
            : /bold/.test(style)
              ? 700
              : /medium/.test(style)
                ? 500
                : /extra.?light|ultra.?light/.test(style)
                  ? 200
                  : /light/.test(style)
                    ? 300
                    : /thin/.test(style)
                      ? 100
                      : 400;
      if (!entry.weights.includes(weight)) entry.weights.push(weight);
      entry.weights.sort((a: number, b: number) => a - b);
      local.set(id, entry);
    }
    return local.size;
  }
  // One kind of lettering (title, value, support): its font and its weight, each a control; note: is the font on this computer. line: as one line
  // each under these names (the subfolders of the Layout Editor), with the weight the older Bold switches stand for
  function controls(
    w: SF.WidgetFontOwner,
    l: SF.WidgetFontLayout,
    selection = [w],
    role: string,
    { defaults = false, line = null as { font: string; weight: string; bold?: number | null } | null } = {}
  ) {
    const own = clean(w.fonts),
      resolved = resolve(w, l),
      ownWeight =
        (own as Record<string, string | number>)[role + 'Weight'] || (resolved[role + 'Weight'] ? undefined : line?.bold || undefined);
    if (line && enabled(w, l)) load(resolved[role], resolved[role + 'Weight'] || 400);
    const mixed = selection.some(
      x => (clean(x.fonts) as Record<string, string | number>)[role] !== (own as Record<string, string | number>)[role]
    );
    const selected = (own as Record<string, string>)[role] || '';
    const opts = [
      ['', defaults ? 'Original / default' : line ? 'As the theme' : 'Follow layout'],
      ...(role === 'support' ? [['same', 'Same as value']] : []),
      ...Object.entries(FAMILIES).map(([id, f]) => [id, f.label]),
      ...Array.from(local, ([id, f]) => [id, f.label]).sort((a, b) => a[1].localeCompare(b[1]))
    ];
    if (selected.startsWith('local:') && !local.has(selected)) opts.push([selected, selected.slice(6) + ' (saved font)']);
    const option = ([id, label]: string[]) =>
      `<option value="${esc(id)}"${!mixed && selected === id ? ' selected' : ''}>${esc(label)}</option>`;
    const installed = opts.filter(([id]) => id.startsWith('local:'));
    const menu =
      opts
        .filter(([id]) => !id || id === 'same')
        .map(option)
        .join('') +
      '<optgroup label="Bundled / original">' +
      opts
        .filter(([id]) => Object.hasOwn(FAMILIES, id))
        .map(option)
        .join('') +
      '</optgroup>' +
      (installed.length
        ? '<optgroup label="Installed on this computer / saved selection">' + installed.map(option).join('') + '</optgroup>'
        : '');
    const name = { title: 'Title', value: 'Value', support: 'Supporting text' }[role];
    const weightKey = role + 'Weight',
      weightMixed = selection.some(
        x => (clean(x.fonts) as Record<string, string | number>)[weightKey] !== (own as Record<string, string | number>)[weightKey]
      );
    const font = `<label class="ws-control${line ? ' ws-line' : ''}"><span>${line ? line.font : name + ' font'}</span><select data-ws="fonts" data-key="${role}" aria-label="${name} font">${mixed ? '<option selected disabled value="">Different values</option>' : ''}${menu}</select></label>`,
      weight = `<label class="ws-control${line ? ' ws-line' : ''}"><span>${line ? line.weight : name + ' weight'}</span><select data-ws="fonts" data-key="${weightKey}">${weightMixed ? '<option selected disabled value="">Different values</option>' : ''}<option value=""${!weightMixed && !ownWeight ? ' selected' : ''}>${resolved[role] === 'highvis' ? 'Black (900)' : line ? 'As the theme' : 'Follow layout / original'}</option>${weights(
        resolved[role]
      )
        .map(
          (n: number) =>
            `<option value="${n}"${!weightMixed && ownWeight === n ? ' selected' : ''}>${({ 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' } as Record<number, string>)[n] || 'Light'} (${n})</option>`
        )
        .join('')}</select></label>`;
    const note = resolved[role].startsWith('local:')
      ? `<small class="wf-status" data-wf-status="${esc(resolved[role])}">${esc(status(resolved[role]))}</small>`
      : '';
    return { font, weight, note };
  }
  function panel(w: SF.WidgetFontOwner, l: SF.WidgetFontLayout, selection = [w], defaults = false) {
    const resolved = resolve(w, l);
    if (enabled(w, l)) roles.forEach(role => load(resolved[role], resolved[role + 'Weight'] || 400));
    const html = roles
      .map(role => {
        const c = controls(w, l, selection, role, { defaults });
        return c.font + c.weight + c.note;
      })
      .join('');
    return `<section class="ws-section" data-ws-group="fonts"><h4>Fonts</h4><div class="ws-fields">${html}</div><div class="wf-preview" style="${esc(declarations(w, l))}" data-wf><small>BEST LAP · James</small><strong>01:23.456</strong><span>Tyres 75% · +0.250</span></div><div class="row"><button type="button" class="btn" data-ws-action="font-scan">Browse installed fonts</button><button type="button" class="btn" data-ws-action="font-highvis">High Visibility fonts</button><button type="button" class="btn" data-ws-action="font-reset">Use ${defaults ? 'original' : 'layout'} fonts</button></div><p class="muted hint">Bundled fonts work offline on every display. Installed fonts stay on this computer; other devices use Inter if missing. Fonts change lettering, not widget size. Text sizing and Shrink to fit still apply. Digital clock segments and icon artwork keep their design.</p></section>`;
  }
  function change(w: SF.WidgetFontOwner, key: string, value: string | number) {
    const next = clean(w.fonts);
    if (value === '') delete (next as Record<string, string | number>)[key];
    else (next as Record<string, string | number>)[key] = value;
    if (roles.includes(key)) delete (next as Record<string, string | number>)[key + 'Weight'];
    w.fonts = clean(next);
    if (!Object.keys(w.fonts).length) delete w.fonts;
  }
  function highVisibility(w: SF.WidgetFontOwner) {
    w.fonts = { title: 'highvis', value: 'highvis', support: 'inter', supportWeight: 700 };
  }
  const api = {
    FAMILIES,
    clean,
    enabled,
    resolve,
    family,
    weights,
    apply,
    rowStyle,
    attributes,
    panel,
    controls,
    change,
    scan,
    load,
    status,
    highVisibility
  };
  root.WidgetFonts = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window === 'undefined' ? globalThis : window);
declare var WidgetFonts: typeof WidgetFontsLib;
