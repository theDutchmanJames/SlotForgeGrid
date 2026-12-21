// Live timing canvas. The returned node array also owns update/resize/dispose.
// Existing callers can keep using paint(nodes); all presentation uses WidgetView.
const LiveCanvas = (() => {
  const mounted = new WeakMap();
  const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const lap = () => (typeof LapHighlights !== 'undefined' ? LapHighlights : require!('./laphighlights.js'));
  const view = () => (typeof WidgetView !== 'undefined' ? WidgetView : require!('./widgetview.js'));
  function fail(n: any, error: any) {
    // any: a mounted widget node (WidgetView.mount) that keeps its own drawing state; any: a thrown error (its message is read)
    if (n.disposed) return;
    const message = String(error?.message || error);
    if (n.error !== message) console.error('A widget could not be drawn (' + n.w?.type + '):', error);
    n.error = message;
    n.retryAt = clock() + 1000;
    n.el.classList?.add('widget-error');
    if (n.el.setAttribute) n.el.setAttribute('data-widget-error', 'Widget unavailable — retrying');
  }
  function protect(n: any, fn: () => void) {
    // any: a mounted widget node
    if (n.disposed || (n.error && clock() < n.retryAt)) return;
    try {
      fn();
      // (speed) only a widget that had an error loses its mark: removing a class that is not there writes the attribute all the same, for
      // every widget in every update
      if (n.error || n.el.classList?.contains?.('widget-error')) {
        n.el.classList?.remove('widget-error');
        n.el.removeAttribute?.('data-widget-error');
      }
      n.error = null;
      n.retryAt = 0;
    } catch (error) {
      fail(n, error);
    }
  }
  function fitValue(n: any, out = n?.out || {}, tm?: any) {
    // any: a mounted widget node; any: the paint timer (its optional note is called later, in a closure)
    view().fit(n, out, { refit: () => schedule(n), note: tm?.note ? (r: any) => tm.note(n.w.type, r) : undefined }); // any: what the fit reports, passed on to the timer
  }
  function schedule(n: any) {
    // any: a mounted widget node
    if (n.disposed || n.raf != null || typeof requestAnimationFrame === 'undefined') return;
    n.raf = requestAnimationFrame(() => {
      n.raf = null;
      n.chartSize = null; // (2.4.0 review, speed: the race chart measures its box again after a resize, not on every frame)
      if (!n.disposed && n.el.isConnected)
        protect(n, () => {
          fitValue(n);
          if (view().kind(n.w) === 'delta' && typeof PerfUI !== 'undefined') PerfUI.deltaNote?.(n.w.type, { why: 'resize' });
        });
    });
  }
  function dispose(nodes: any) {
    // any: the mounted nodes of a canvas (an array that also keeps disposed, update ...)
    if (!nodes || nodes.disposed) return;
    nodes.disposed = true;
    for (const n of nodes) {
      n.disposed = true;
      lap().dispose(n);
      n.observer?.disconnect();
      if (n.raf != null && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(n.raf);
      n.raf = null;
    }
  }
  // (SlotForge Grid) a widget of one car whose slot has no car: on a digital track an empty slot draws nothing, not even its frame (a car
  // that hops in fills it). A widget that shows one chosen team needs no car
  const W_ = (): typeof WidgetsLib => (typeof Widgets !== 'undefined' ? Widgets : require!('./widgets.js'));
  function emptySlot(w: SF.Widget, S: { carByLane?: (lane: number | null | undefined) => unknown } | null | undefined) {
    if (!S || typeof S.carByLane !== 'function') return false; // (a frame that cannot say: drawn as before)
    const Wl = W_(),
      d = Wl && typeof Wl.def === 'function' ? Wl.def(w.type) : null;
    if (!d || !d.perLane) return false;
    if ((w.type === 'teamname' || w.type === 'teampicture') && w.opt && (w.opt as { team?: unknown }).team) return false;
    if ((w.opt as { follow?: unknown } | undefined)?.follow === 'leader' && /^aio(best)?sectors$/.test(w.type)) return false; // (1.1.3: it shows the leader, whoever that is)
    return !S.carByLane(w.lane);
  }
  // (SlotForge Grid 1.1.3) the rows follow the race: in a built-in rows layout (placeRows: Carrera 6+2, Digital 8) each car's row moves to
  // its place once the lights are out, the leader's row at the top; before the start the rows stay in car order. Returns how far each car
  // slot's widgets move, in layout units (a slot that does not move is left out). Rows without a place (a car not in the standings) follow
  // the placed ones in car order; a car without a row (the ghost and pace car, a slot past the rows) is passed over
  function placeShift(layout: SF.WidgetLayout | null | undefined, S: any): Map<number, number> {
    // any: the live race state (Timing's frame, untyped)
    const out = new Map<number, number>(),
      pr = layout?.placeRows;
    if (!pr || !Array.isArray(pr.lanes) || !pr.lanes.length || !S || typeof S.standings !== 'function') return out;
    if (!S.phase || S.phase === 'ready' || S.phase === 'countdown') return out;
    const home = pr.lanes,
      order: number[] = [];
    (S.standings() || []).forEach((x: { car?: { lane?: number } } | null) => {
      const l = x?.car?.lane;
      if (Number.isInteger(l) && home.includes(l!) && !order.includes(l!)) order.push(l!);
    });
    home.forEach(l => {
      if (!order.includes(l)) order.push(l);
    });
    order.forEach((l, k) => {
      const d = (k - home.indexOf(l)) * pr.step;
      if (d) out.set(l, d);
    });
    return out;
  }
  // (a widget of a row: inside the band of the rows; a car's widget elsewhere in the layout, such as Carrera 6+2's Sector Bar, is not one)
  function inRows(w: { lane?: number | null; y?: number }, pr: SF.WidgetLayout['placeRows']) {
    if (!pr || !Number.isInteger(w.lane) || !pr.lanes.includes(w.lane!)) return false;
    const y = Number(w.y);
    return y >= pr.top && y < pr.top + pr.lanes.length * pr.step;
  }
  const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // moves the rows of a painted canvas to their places (placeShift): only a row whose place changed is touched; it slides there
  function placeRows(nodes: any[], S: any) {
    // any: the mounted widget nodes; any: the live race state
    const l = nodes[0]?.layout as SF.WidgetLayout | undefined;
    if (!l?.placeRows) return;
    const shift = placeShift(l, S),
      H = W_().heightOf(l);
    nodes.forEach((n: any) => {
      // any: a mounted widget node
      if (!n.el?.style || !inRows(n.w, l.placeRows)) return;
      const dy = shift.get(n.w.lane) || 0;
      if ((n.rowDy || 0) === dy) return;
      n.el.style.transition = calm() ? '' : 'top .45s ease';
      n.el.style.top = ((n.w.y + dy) / H) * 100 + '%';
      n.rowDy = dy;
    });
  }
  function build(canvas: any, layout: any, lanes: number, o: any = {}) {
    // any: the canvas element (it keeps its mounted nodes); any: the layout, as WidgetView.mount takes it; any: the options passed on to WidgetView.mount
    dispose(mounted.get(canvas));
    const nodes: any[] = []; // any: mounted widget nodes (WidgetView.mount)
    mounted.set(canvas, nodes);
    canvas.innerHTML = '';
    canvas.style.aspectRatio = `${layout.ratioW} / ${layout.ratioH}`;
    canvas.style.width = `min(100%, calc((100vh - ${o.maxH ?? 190}px) * ${layout.ratioW / layout.ratioH}))`;
    const back = Backdrop.node(layout);
    if (back) canvas.appendChild(back);
    if (typeof WidgetThemes !== 'undefined') WidgetThemes.canvas(canvas, layout);
    for (const w of layout.widgets) {
      const d = Widgets.def(w.type);
      if (!d || (d.perLane && w.lane >= lanes) || (d.button && !o.onButton)) continue;
      const n = view().mount(canvas, w, layout, o);
      nodes.push(n);
      // One observer per frame, shared by every adapter; callbacks never size
      // synchronously inside ResizeObserver delivery.
      if (typeof ResizeObserver !== 'undefined') {
        n.observer = new ResizeObserver(() => schedule(n));
        n.observer.observe(n.el);
      }
    }
    Object.defineProperties(nodes, {
      update: { value: (S: any, tm: SF.PaintTimer | null | undefined) => paint(nodes, S, tm) }, // any: the live race state (Timing's frame, untyped)
      resize: { value: () => nodes.forEach(n => schedule(n)) },
      dispose: { value: () => dispose(nodes) }
    });
    if (o.imageSets && Widgets.prepareLights) Widgets.prepareLights(layout, o.imageSets);
    return nodes;
  }
  // (audit 2026-11, speed) drawNode writes; what it returns measures and fits. paint() writes every widget first and fits them all after, so the
  // page is laid out once for the fitting, not once per widget. The theme is read once per paint.
  function drawNode(n: any, S: any, tm: SF.PaintTimer | null | undefined, theme: string | null | undefined) {
    // any: a mounted widget node; any: the live race state (Timing's frame, untyped)
    const t0 = tm ? tm.now() : 0,
      L = n.last;
    const inputKey = n.w.designRules?.length ? null : Timing.contentKey?.(n.w, S);
    const out =
      inputKey != null && inputKey === n.inputKey && n.out
        ? n.out
        : Timing.content(
            n.w.type === 'racechart'
              ? { ...n.w, chartSize: n.chartSize || (n.chartSize = { width: n.val.clientWidth, height: n.val.clientHeight }) }
              : n.w,
            S
          );
    const themeKey = theme !== undefined ? theme : Frame.themeKey?.() || '';
    const contentChanged = !L || L[0] !== out.html;
    const appearanceChanged =
      !L || L[1] !== out.color || L[2] !== out.bg || n.themeKey !== themeKey || L[4] !== JSON.stringify(out.designRule);
    const disabledChanged = !L || L[3] !== out.disabled;
    if (out.chartTrack && typeof ChartWidgets !== 'undefined') ChartWidgets.updateTrack(n, out, S);
    if (!contentChanged) view().updateComponents?.(n, out);
    if (!contentChanged && !appearanceChanged && !disabledChanged && !n.error) {
      lap().update(n, S);
      if (tm) tm.add(n.w.type, tm.now() - t0, 0, 0);
      return;
    }
    const t1 = tm ? tm.now() : 0;
    if (contentChanged) {
      // (performance review 2026-12) the classic leaderboard table is changed in place (WidgetView.patchTable), the rest is set anew
      if (!view().patchTable?.(n.val, out.html)) n.val.innerHTML = out.html;
      if (out.chartTrack && typeof ChartWidgets !== 'undefined') {
        n.chartTrackFrame = null;
        ChartWidgets.updateTrack(n, out, S);
      }
    }
    if (out.button) n.val.disabled = !!out.disabled;
    if (appearanceChanged || n.error) {
      n.el.style.color = out.color || n.base.color || 'var(--ink)';
      // (a colour of the race state, such as the clock's flag colour: a theme's gradient text stands back for it)
      if (out.color && out.color !== 'var(--ink)')
        n.el.setAttribute?.('data-wt-tint', '1'); // (not the plain ink of a clock before the start)
      else n.el.removeAttribute?.('data-wt-tint');
      Object.assign(n.el.style, Frame.style(out.bg || n.base.bg, n.w, 'var(--line)', n.layout, Widgets.U));
      n.el.style.setProperty?.('--wf', String(Frame.solidity(n.w, n.layout)));
    }
    const t2 = tm ? tm.now() : 0;
    const wasError = !!n.error; // (protect() clears it before the fit runs)
    return () => {
      const t3 = tm ? tm.now() : 0;
      finishNode(n, S, tm, { out, L, contentChanged, appearanceChanged, inputKey, themeKey, wasError });
      if (tm) tm.add(n.w.type, t1 - t0, t2 - t1, tm.now() - t3);
    };
  }
  function finishNode(
    n: any, // any: a mounted widget node
    S: any, // any: the live race state
    tm: SF.PaintTimer | null | undefined,
    { out, L, contentChanged, appearanceChanged, inputKey, themeKey, wasError }: any // any: what drawNode worked out (Timing.content's output and the last drawing)
  ) {
    // Colours/control state do not rebuild SVG, images or compound child nodes.
    // (2.4.0 review, speed) a running lap timer: only digits changed in plain text whose font has equal-width digits, so the last fit still holds
    // and the forced layouts of a new fit are skipped. A resize or a font that loaded still fits again.
    const digitsOnly =
      contentChanged &&
      !appearanceChanged &&
      !wasError &&
      L &&
      n.val._sfDigitsFit != null &&
      n.val._sfDigitsFit === Frame.fontEpoch?.() &&
      view().kind(n.w) === 'text' &&
      !/[<&]/.test(out.html) &&
      !/[<&]/.test(L[0]) &&
      out.html.length === L[0].length &&
      out.html.replace(/\d/g, '0') === L[0].replace(/\d/g, '0');
    // (speed, 39 cars) the classic leaderboard table: only its texts changed and its last fit still holds (Frame.tableHolds)
    const tableOnly = !digitsOnly && contentChanged && !appearanceChanged && !wasError && !!L && !!Frame.tableHolds?.(n.val);
    if ((contentChanged || appearanceChanged || wasError) && !digitsOnly && !tableOnly) fitValue(n, out, tm);
    else if (digitsOnly || tableOnly) view().updateComponents?.(n, out);
    // Only a fully successful update becomes the unchanged-output baseline.
    lap().update(n, S);
    n.last = [out.html, out.color, out.bg, out.disabled, JSON.stringify(out.designRule)];
    n.out = out;
    n.inputKey = inputKey;
    n.themeKey = themeKey;
  }
  // (1.1.5) a sector card that follows the race leader (AllInOne.followLane) is the leader's card: the car's colour of the layout, the theme's
  // and the stripe, and the lap highlight change with the lead, as what it shows does. n.own: the widget as the layout has it
  function follow(n: any, S: any) {
    // any: a mounted widget node; any: the live race state
    const own: SF.Widget = n.own || n.w;
    if (own.opt?.follow !== 'leader' || typeof AllInOne === 'undefined') return;
    const led = AllInOne.followLane(own, S),
      lane = led === null ? own.lane : led;
    if (lane === n.w.lane) return;
    n.own = own;
    n.w = { ...own, lane };
    n.base = Widgets.colorsOf(n.w, n.layout);
    if (typeof WidgetThemes !== 'undefined') WidgetThemes.apply(n.el, n.w, n.layout);
    const stripe = Frame.laneStripe(n.w, n.layout, Widgets.laneBackgroundOf(n.w, n.layout), Widgets.U);
    if (stripe.cls) {
      n.el.classList.add(stripe.cls.trim());
      n.el.style.setProperty('--lane-stripe', stripe.color);
      n.el.style.setProperty('--lane-size', stripe.size);
    }
    n.last = null; // (drawn and coloured anew)
    n.inputKey = undefined;
  }
  // (2026-12) a font loads when it is first used (a widget theme's: Titillium Web, Courier Prime): every canvas then draws and fits its
  // widgets again on its next paint, also the ones whose value did not change (a flag, a header), so none keeps a size measured before
  let fontLoads = 0;
  if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', () => fontLoads++);
  function paint(nodes: any, S: any, tm?: SF.PaintTimer | null) {
    // any: the mounted nodes of a canvas; any: the live race state (Timing's frame, untyped)
    if (!nodes || nodes.disposed) return;
    if (nodes._sfFonts !== fontLoads) {
      if (nodes._sfFonts !== undefined)
        nodes.forEach?.((n: { last: unknown; inputKey?: unknown }) => ((n.last = null), (n.inputKey = undefined)));
      nodes._sfFonts = fontLoads;
    }
    const frame = Timing.beginFrame ? Timing.beginFrame(S) : S,
      theme = Frame.themeKey?.() || '',
      fits: [unknown, () => void][] = [];
    nodes.forEach((n: any) =>
      // any: a mounted widget node
      protect(n, () => {
        const off = emptySlot(n.w, frame);
        if (n.el.style && n.slotOff !== off) {
          n.slotOff = off;
          n.el.style.visibility = off ? 'hidden' : '';
        }
        if (off) return;
        follow(n, frame);
        const fit = drawNode(n, frame, tm, theme);
        if (fit) fits.push([n, fit]);
      })
    );
    fits.forEach(([n, fit]) => protect(n, fit));
    placeRows(nodes, frame);
    if (typeof WidgetThemes !== 'undefined') WidgetThemes.decorate(nodes, frame); // (the leader's place and the fastest lap, for a widget theme)
    nodes.forEach((n: { el: HTMLElement; w: SF.Widget }) => Frame.readable?.(n.el, n.w)); // (on the background those marks give)
  }
  // The fullscreen view: only the widgets of the layout, as large as the window allows, without the buttons (the race is run with the keys).
  // A small bar with a way out appears when the pointer moves (or the screen is touched) and goes away again after a moment. Esc closes the view.
  // o.onClose runs once, when the view is closed (by the button, Esc or close()). Returns { nodes, root, close }: paint the nodes like those of build().
  function fullView(layout: SF.WidgetLayout, lanes: number, o: { onClose?: () => void } = {}) {
    const root = document.createElement('div'),
      canvas = document.createElement('div'),
      bar = document.createElement('div'),
      exit = document.createElement('button');
    root.className = 'fullview';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Timing page, full screen');
    canvas.className = 'canvas live';
    bar.className = 'fv-bar';
    exit.className = 'btn';
    exit.type = 'button';
    exit.textContent = 'Exit full screen';
    bar.appendChild(exit);
    root.appendChild(canvas);
    root.appendChild(bar);
    document.body.appendChild(root);
    document.body.classList?.add('fv-open');
    const view: { nodes: ReturnType<typeof build>; root: HTMLElement; close: () => void; relayout?: (l: SF.WidgetLayout) => void } = {
      nodes: build(canvas, Widgets.withoutControls(layout, lanes).layout, lanes, { maxH: 0 }),
      root,
      close
    };
    // (2.5.2) the same page with another layout, without leaving full screen (Solo: the followed lane changed)
    view.relayout = (l: SF.WidgetLayout) => {
      if (!closed) view.nodes = build(canvas, Widgets.withoutControls(l, lanes).layout, lanes, { maxH: 0 });
    };
    let timer: ReturnType<typeof setTimeout> | null = null,
      closed = false;
    const show = () => {
      root.classList.add('show');
      clearTimeout(timer as ReturnType<typeof setTimeout>); // (null too: it clears nothing)
      timer = setTimeout(() => root.classList.remove('show'), 2500);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') close();
    };
    function close() {
      if (closed) return;
      closed = true;
      dispose(view.nodes);
      clearTimeout(timer as ReturnType<typeof setTimeout>); // (null too: it clears nothing)
      document.removeEventListener('keydown', onKey);
      if (root.parentNode) root.parentNode.removeChild(root);
      if (!document.querySelector?.('.fullview')) document.body.classList?.remove('fv-open');
      if (o.onClose) o.onClose();
    }
    root.onpointermove = show;
    root.onpointerdown = show;
    exit.onclick = close;
    document.addEventListener('keydown', onKey);
    show();
    return view;
  }
  return { build, paint, fullView, fitValue, dispose, emptySlot, placeShift, inRows, follow };
})();
if (typeof module !== 'undefined') module.exports = LiveCanvas;
