// One presentation/layout contract for live widgets, previews and embedded cells.
// Adapters own content layout, Frame owns appearance and safe text geometry.
const WidgetViewLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): Widgets, Frame and the other modules are read from it by name
  const get = (name: string) => root[name];
  const esc = (value: string | null | undefined) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      c =>
        (
          ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
          }) as Record<string, string>
        )[c]
    );
  function kind(w: SF.WidgetViewNode['w']) {
    return get('Widgets').layoutOfWidget(w);
  }
  // (l: the layout, for its widget theme)
  function classes(w: SF.Widget, l?: SF.WidgetLayout | null) {
    const W = get('Widgets'),
      d = W.def(w.type);
    return (
      (l ? get('WidgetThemes')?.classOf(w, l) || '' : '') +
      (d?.button ? ' btnw' : '') +
      W.alignClassOf(w) +
      W.clockClassOf(w, l ? get('WidgetThemes')?.of(w, l) || '' : '') +
      (d?.layout === 'chart' ? ' chart-widget' : '') +
      (d?.layout === 'aio' ? ' aio-widget' : '')
    );
  }
  // (1.1.2) the widget's own Timing Colours, as CSS variables (frame.ts)
  const timing = (w: SF.Widget, l: SF.WidgetLayout) => {
    const css = get('Frame').timingColours?.(w, l);
    return css ? ';' + css : '';
  };
  function style(w: SF.Widget, l: SF.WidgetLayout, { row = false } = {}) {
    const W = get('Widgets'),
      F = get('Frame'),
      d = W.def(w.type),
      U = W.U,
      H = W.heightOf(l),
      c = W.colorsOf(w, l);
    const stripe = row ? null : F.laneStripe(w, l, W.laneBackgroundOf(w, l), U);
    const radius = row ? '' : F.corner(w, l, U);
    return `left:${(w.x! / U) * 100}%;top:${(w.y! / H) * 100}%;width:${(w.w / U) * 100}%;height:${(w.h / H) * 100}%;font-size:${(w.textSize || d.textSize) / 10}cqw;color:${W.cssVal(c.color) || 'var(--ink)'};${F.css(c.bg, w, 'var(--line)', l, U)};--wf:${F.solidity(w, l)};${radius ? 'border-radius:' + radius + ';' : ''}${stripe?.css || ''}${row ? '' : timing(w, l)}`;
  }
  function html(
    w: SF.Widget,
    l: SF.WidgetLayout,
    content: string,
    { row = false, extraClass = '', attributes = '', decoration = '' } = {}
  ) {
    const W = get('Widgets'),
      F = get('Frame'),
      stripe = row ? null : F.laneStripe(w, l, W.laneBackgroundOf(w, l), W.U);
    // (2026-12) a row cell takes the theme the Leaderboard Editor previews it in (l.widgetTheme) and its own Effects, glow and slant, as the live rows do
    const T = get('WidgetThemes');
    return `<div class="lw${extraClass}${classes(w, l)}${stripe?.cls || ''}" ${attributes}${T ? T.attrText(w, l) : ''} style="${style(w, l, { row })}${T ? T.styleText(w, l) : ''}">${!row && W.showTitleOf(w) ? `<span class="lw-title" style="${W.titleStyleOf(w)}">${esc(W.titleOf(w))}</span>` : ''}<span class="lw-val" style="${W.valueStyleOf(w)}">${content}</span>${decoration}</div>`;
  }
  function mount(canvas: HTMLElement, w: SF.Widget, l: SF.WidgetLayout, o: { onButton?: (type: string) => void } = {}) {
    const W = get('Widgets'),
      F = get('Frame'),
      d = W.def(w.type),
      el = root.document.createElement('div'),
      val = root.document.createElement(d.button ? 'button' : 'span');
    el.className = 'lw live' + classes(w, l);
    val.className = 'lw-val';
    el.style.cssText = style(w, l);
    get('WidgetThemes')?.apply(el, w, l);
    if (!d.button) val.style.cssText = W.valueStyleOf(w);
    let tit = null;
    if (W.showTitleOf(w)) {
      tit = root.document.createElement('span');
      tit.className = 'lw-title';
      tit.textContent = W.titleOf(w);
      tit.style.cssText = W.titleStyleOf(w);
      el.appendChild(tit);
    }
    const stripe = F.laneStripe(w, l, W.laneBackgroundOf(w, l), W.U);
    if (stripe.cls) {
      el.className += stripe.cls;
      el.style.setProperty('--lane-stripe', stripe.color);
      el.style.setProperty('--lane-size', stripe.size);
    }
    if (d.button)
      val.onclick = (ev: MouseEvent & { currentTarget: HTMLElement | null }) => {
        ev?.currentTarget?.blur?.();
        o.onButton?.(w.type);
      };
    el.appendChild(val);
    canvas.appendChild(el);
    return { w, el, val, tit, layout: l, base: W.colorsOf(w, l), last: null };
  }
  const adapters = {
    text: (n: SF.WidgetViewNode) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'text' }),
    list: (n: SF.WidgetViewNode) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'list' }),
    stock: (n: SF.WidgetViewNode) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'stock' }),
    strategy: (n: SF.WidgetViewNode) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'strategy' }),
    pitcontrol: (n: SF.WidgetViewNode) => get('PitWidgets').fit(n),
    gauge: (n: SF.WidgetViewNode) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'gauge' }),
    aio: (n: SF.WidgetViewNode) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'aio' }),
    composition: (n: SF.WidgetViewNode) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'composition' }),
    clock: (n: SF.WidgetViewNode) => get('Widgets').fitClock(n.el, n.w),
    rows: (n: SF.WidgetViewNode) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'rows' }),
    weather: (n: SF.WidgetViewNode) => {
      // The weather adapter adds an inner shrink factor. Remove the previous
      // factor before fitting the outer text after a resize (fresh DOM has none).
      const inner = n.val.firstElementChild as HTMLElement | null;
      if (/(^|\s)(wxw|wxt)(\s|$)/.test(String(inner?.className || ''))) inner!.style.fontSize = '';
      get('Frame').fit(n.el, { ...n.w, layoutKind: 'text' });
      return get('WxW')?.fit(n.val);
    },
    delta: (n: SF.WidgetViewNode, o: { note?: unknown } | undefined) => {
      const D = get('Delta');
      n.el?.classList?.toggle?.('dlt-own', n.w?.typography?.mode === 'manual' || (!n.w?.typography?.mode && !!n.w?.textSize));
      if (D?.fitQuick) D.fitQuick(n.val, undefined, o?.note);
      else D?.fit(n.val);
      // (the badge beside the value: the title stops before it; a badge below the value leaves it the whole width)
      const title = n.el?.querySelector?.(':scope > .lw-title') as HTMLElement | null,
        badge = n.val?.querySelector?.(':scope > .dlt:not(.dlt-col) > .dlt-badge') as HTMLElement | null;
      if (title && badge) {
        const room = n.val.offsetLeft + badge.offsetLeft - title.offsetLeft - 6;
        title.style.maxWidth = room > 0 ? room + 'px' : title.style.maxWidth;
      }
    },
    // Media and SVG charts already size their own content with CSS/viewBox.
    media: () => {},
    // (SlotForge Grid) blocks laid out in em, sized as one (Frame.fitBlock): the oXigen race rules (oxigenrules.ts), the ghost, the pace car and
    // the Control Unit (ghostview.ts, carreraview.ts), the speed limits and the throttle (carcontrolui.ts, devicestats.ts)
    oxrules: (n: SF.WidgetViewNode) => get('Frame').fitBlock?.(n.val, n.w),
    ghost: (n: SF.WidgetViewNode) => get('Frame').fitBlock?.(n.val, n.w),
    carcontrol: (n: SF.WidgetViewNode) => get('Frame').fitBlock?.(n.val, n.w),
    chart: () => {},
    flow: (n: SF.WidgetViewNode) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'text' })
  };
  // Embedded charts share the host's paint/fit lifecycle. Weak keys keep state
  // scoped to mounted DOM; removing a composition needs no timer cleanup.
  const componentCells = new WeakMap();
  function paintComponent(cell: SF.WidgetComponentCell) {
    const { el, val, descriptor } = cell;
    if (!el.isConnected || !el.clientWidth || !el.clientHeight) return;
    const out = descriptor!.render({ width: el.clientWidth, height: el.clientHeight });
    if (cell.html !== out.html) {
      val.innerHTML = out.html;
      cell.html = out.html;
      cell.chartTrackFrame = null;
    }
    if (out.chartTrack) get('ChartWidgets')?.updateTrack(cell, out, descriptor!.state);
  }
  function updateComponents(n: Pick<SF.WidgetViewNode, 'val'>, out: { components?: SF.WidgetComponentDescriptor[] } = {}) {
    if (!out.components?.length) return;
    const descriptors = new Map<string, SF.WidgetComponentDescriptor>(
      out.components.map((d): [string, SF.WidgetComponentDescriptor] => [d.id, d])
    );
    n.val.querySelectorAll('[data-wc-component]').forEach((el: HTMLElement) => {
      const descriptor = descriptors.get(el.dataset.wcComponent!);
      if (!descriptor) return;
      const val = el.querySelector(':scope > .lw-val');
      if (!val) return;
      let cell = componentCells.get(el);
      if (!cell) {
        cell = { el, val };
        componentCells.set(el, cell);
      }
      cell.descriptor = descriptor;
      paintComponent(cell);
    });
  }
  function fit(
    n: SF.WidgetViewNode,
    out: { components?: SF.WidgetComponentDescriptor[] } = {},
    o: { cell?: boolean; refit?: unknown; note?: unknown } = {}
  ) {
    if (!n?.val?.style || !n.el?.classList) return;
    // (2026-12, the widget review) a widget drawn as cells (widgetcards.ts) is laid out and sized as the All-in-One cards are
    const box = n.val.querySelector?.(':scope > .aio-box') as HTMLElement | null,
      card = !!box && !get('AllInOne')?.TYPES.has(n.w.type);
    if (!get('AllInOne')?.TYPES.has(n.w.type)) {
      n.el.classList.toggle?.('aio-widget', card);
      n.el.classList.toggle?.('cell-card', card);
      n.el.classList.toggle?.('card-notitle', card && !!box!.dataset.notitle);
    }
    if (!o.cell) get('Frame').present(n.el, n.w, n.layout, out, o.refit);
    if (!o.cell) get('Frame').fitTitle?.(n.el, n.w);
    // (2026-12) a theme's flag (chip, plate, cloth, flooded glass) is words in a flag widget, which is otherwise a picture: fitted as text
    // (2.10.3: and so is the flag as plain text: "YELLOW FLAG" ran out of a small widget)
    const words = n.val.querySelector?.(':scope > .fl3') || (n.w.type === 'flag' && !n.val.firstElementChild && !!n.val.textContent);
    const k = card ? 'aio' : kind(n.w) === 'media' && words ? 'text' : kind(n.w);
    const result = (adapters as Record<string, (n: SF.WidgetViewNode, o: { note?: unknown }) => unknown>)[k](n, o);
    updateComponents(n, out);
    if (!o.cell) get('Frame').readable?.(n.el, n.w);
    return result;
  }
  // A row/component only needs fit options, not pictures or a second copy of a
  // composition. These attributes retain its identity through HTML generation.
  function attributes(w: SF.WidgetViewNode['w']) {
    const opt = {};
    for (const key of ['style', 'look', 'gaugeScale', 'pictureScale'])
      if (w.opt?.[key] !== undefined) (opt as Record<string, unknown>)[key] = w.opt[key];
    return `data-wv-type="${esc(w.type)}" data-wv-fit="${esc(JSON.stringify({ opt, composition: !!w.opt?.composition, typography: w.typography }))}"`;
  }
  // (audit 2026-11, speed) many cells at once: every size is cleared, then all are measured, then each is fitted, so the page is laid out once
  // for the measuring, not once per cell
  function fitCells(els: HTMLElement[], parent: { typography?: SF.WidgetTypography } = {}) {
    const vals = els.map((el: HTMLElement) => el?.querySelector?.(':scope > .lw-val') || null);
    vals.forEach((v: HTMLElement | null) => {
      if (v) v.style.fontSize = '';
    });
    const pre = els.map((el: HTMLElement, i: number) =>
      vals[i] && el.clientWidth ? { w: el.clientWidth, size: parseFloat(root.getComputedStyle(vals[i]).fontSize) || 20 } : null
    );
    els.forEach((el: HTMLElement, i: number) => {
      if (pre[i]) fitCell(el, parent, pre[i]);
    });
  }
  function fitCell(el: HTMLElement, parent: { typography?: SF.WidgetTypography } = {}, pre: { w: number; size: number } | null = null) {
    const val = el?.querySelector?.(':scope > .lw-val');
    if (!val || !(pre ? pre.w : el.clientWidth)) return;
    let saved: any = {}; // any: parsed JSON (data-wv-fit), read with a fallback for every field
    try {
      saved = JSON.parse(el.dataset.wvFit || '{}');
    } catch {
      /* older markup */
    }
    if (!pre) val.style.fontSize = '';
    const size = pre ? pre.size : parseFloat(root.getComputedStyle(val).fontSize) || 20;
    const w = {
      type: el.dataset.wvType || 'rowcell',
      w: pre ? pre.w : el.clientWidth,
      // Render-only size from the proportionally scaled row, never saved.
      ...(!saved.typography && !parent.typography && el.closest('.rrow') ? { rowTextSize: size } : {}),
      opt: saved.opt || {},
      typography: saved.typography ||
        parent.typography || {
          mode: 'manual',
          valueSize: size,
          minSize: 11,
          shrink: true
        }
    };
    if (saved.composition) w.opt.composition = true;
    fit({ el, val, w, layout: {} }, {}, { cell: true });
    const cell = componentCells.get(el);
    if (cell) paintComponent(cell);
  }
  // (performance review 2026-12) the classic leaderboard table is brought up to date in place: a new lap changes a few texts, and putting new
  // rows in the page (innerHTML) made the browser work out the style of every new cell again (about 7 ms for two 20-row tables, and before the
  // :has() rules of styles.css were narrowed, about 20 ms). The new HTML is parsed off the page (a template), then only what differs is changed:
  // a text, an attribute; an element only where the structure differs, rows only at the end. A text that empties keeps its (empty) text node,
  // since taking a node out is a change of structure. LapHighlights' layers in a cell are kept (and so is its mark, data-lap-pulse), unless the
  // row now shows another lane: then they go, and LapHighlights puts them on the row of that lane. Returns false (nothing done) when the box
  // does not hold a classic table yet, or the new HTML is not one: the caller then sets innerHTML.
  const LAYER = 'lap-highlight',
    PULSE = 'data-lap-pulse';
  const isLayer = (x: Node) => x.nodeType === 1 && (x as Element).classList.contains(LAYER);
  function dropLaps(el: Element) {
    const L = get('LapHighlights');
    for (const x of [el, ...Array.from(el.querySelectorAll('[' + PULSE + ']'))]) {
      L?.cancel(x);
      x.removeAttribute(PULSE);
    }
  }
  function patchNode(a: Node, b: Node): boolean {
    if (a.nodeType !== b.nodeType) return false;
    if (a.nodeType === 3 || a.nodeType === 8) {
      if ((a as CharacterData).data !== (b as CharacterData).data) (a as CharacterData).data = (b as CharacterData).data;
      return true;
    }
    if (a.nodeType !== 1 || (a as Element).tagName !== (b as Element).tagName) return false;
    const x = a as Element,
      y = b as Element;
    if (x.getAttribute('data-lap-lane') !== y.getAttribute('data-lap-lane')) dropLaps(x);
    for (const { name, value } of Array.from(y.attributes)) if (x.getAttribute(name) !== value) x.setAttribute(name, value);
    for (const name of x.getAttributeNames()) if (name !== PULSE && !y.hasAttribute(name)) x.removeAttribute(name);
    patchKids(x, y);
    return true;
  }
  function patchKids(a: Element, b: Node) {
    const have = Array.from(a.childNodes).filter(x => !isLayer(x)),
      want = Array.from(b.childNodes),
      before = Array.from(a.childNodes).find(isLayer) || null; // (new nodes go before the layers)
    for (let i = 0; i < want.length; i++) {
      if (i >= have.length) a.insertBefore(want[i], before);
      else if (!patchNode(have[i], want[i])) a.replaceChild(want[i], have[i]);
    }
    for (let i = want.length; i < have.length; i++)
      if (have[i].nodeType === 3) (have[i] as Text).data = '';
      else a.removeChild(have[i]);
  }
  // (1.1.5) the leaderboard drawn as rows of cells (widgetcards.ts): the same, below its box. The box keeps what the fitter set on it (its
  // shape, its sizes: AllInOne.fit), so only its content is compared.
  function patchBoard(val: HTMLElement, html: string) {
    const now = val.firstElementChild as HTMLElement | null;
    if (now?.getAttribute?.('data-aio') !== 'leaderboard' || val.childNodes.length !== 1) return false;
    const t = root.document.createElement('template');
    t.innerHTML = html;
    const next = t.content.firstElementChild as HTMLElement | null,
      a = now.firstElementChild,
      b = next?.firstElementChild;
    if (!next || !a || !b || t.content.childNodes.length !== 1 || now.getAttribute('data-notitle') !== next.getAttribute('data-notitle'))
      return false;
    return patchNode(a, b);
  }
  function patchTable(val: HTMLElement, html: string) {
    if (/^<div class="aio-box aio-auto" data-aio="leaderboard"/.test(html)) return patchBoard(val, html);
    const now = val.firstElementChild;
    if (
      !/^<table class="lb[ "]/.test(html) ||
      !now ||
      now.tagName !== 'TABLE' ||
      !now.classList.contains('lb') ||
      val.childNodes.length !== 1
    )
      return false;
    const t = root.document.createElement('template');
    t.innerHTML = html;
    const next = t.content.firstElementChild;
    if (!next || t.content.childNodes.length !== 1 || !patchNode(now, next)) return false;
    return true;
  }
  const api = {
    kind,
    classes,
    style,
    html,
    mount,
    fit,
    fitCell,
    fitCells,
    attributes,
    updateComponents,
    patchTable,
    adapters
  };
  root.WidgetView = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var WidgetView: typeof WidgetViewLib;
