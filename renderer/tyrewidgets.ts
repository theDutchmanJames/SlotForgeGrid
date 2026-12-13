// The Tyre Degradation widget (1.40.0): how much life the tyres of a lane's car have left. Pure: what it shows is worked out from the race (tyrewear.js view rows) and the settings of the widget, and drawn as small pictures (SVG)
// or as the bar of the Fuel widget. The register of the widgets (widgets.js) takes the options and the sample from here, the page that draws the widgets (timing.js) takes the content, and the Driver stats grid and the
// Leaderboard take cellHtml. Looks: a flat compound icon with a life indicator, your own tyre picture with a ring that empties, a horizontal or vertical bar, or a number.
// 1.41.0: the Available Tyres widget (setsRowHtml, SETS_OPTIONS): how many sets of every tyre are left in the box of the car (or the team), with a ring on the tyre that is on the car and NEXT on the tyre that goes on at the next stop.
const TyreWidgetsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  const Wx = typeof module !== 'undefined' ? require!('./weather.js') : root.Wx;
  const Tw = typeof module !== 'undefined' ? require!('./tyrewear.js') : root.TyreWear;
  const Ww = typeof module !== 'undefined' ? require!('./weatherwidgets.js') : root.WxW;
  const esc = (x: string | null | undefined) =>
    String(x ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([0-9 ,.%]+\)|hsla?\([0-9 ,.%]+\)|var\(--[a-z-]+\)|[a-z]+)$/i;
  const cssVal = (v: unknown) => (typeof v === 'string' && COLOR.test(v.trim()) ? v.trim() : '');
  const clampInt = (v: number, lo: number, hi: number, d: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
  };

  const LOOKS = [
    ['wear', 'Tyre with a life indicator'],
    ['ring', 'The tyre picture with a ring that empties'],
    ['bar', 'A bar'],
    ['number', 'A number only']
  ];
  const isBar = (o: SF.WidgetOptions | null | undefined) => (o && o.look) === 'bar';
  // Resolve older saved options without rewriting them or changing their geometry.
  const barStyleOf = (o: SF.WidgetOptions = {}) =>
    ['legacy', 'original', 'digital', 'scale'].includes(o.barStyle as string)
      ? o.barStyle
      : ['showIcon', 'barWarning', 'imageSet'].some(k => Object.hasOwn(o, k))
        ? 'original'
        : 'legacy';
  const modernBar = (o: SF.WidgetOptions) => isBar(o) && barStyleOf(o) !== 'legacy';
  const hasPicture = (o: SF.WidgetOptions | null | undefined) => ['wear', 'ring'].includes((o && o.look) || 'wear');
  const OPTIONS = [
    {
      key: 'imageSet',
      label: 'Picture set (made under Customization > Picture sets)',
      type: 'imageset',
      kind: 'tyres',
      noneLabel: 'None (the tyres are drawn)',
      default: '',
      show: (o: SF.WidgetOptions) => o.look === 'ring' || modernBar(o)
    },
    { key: 'look', label: 'Show the tyre life as', type: 'select', default: 'wear', rerender: true, choices: LOOKS },
    {
      key: 'barStyle',
      label: 'Tyre Wear bar style',
      type: 'select',
      default: 'legacy',
      defaultOf: barStyleOf,
      rerender: true,
      choices: [
        ['legacy', 'Classic (saved layouts)'],
        ['original', 'Original'],
        ['digital', 'Digital Segments'],
        ['scale', 'Wear Scale']
      ],
      show: isBar,
      hintOf: (v: string) =>
        v === 'legacy' ? 'Preserves the older bar layout. Choose another style to use the compound icon and low-life warning controls.' : ''
    },
    {
      key: 'segments',
      label: 'Digital segments',
      type: 'number',
      default: 12,
      min: 8,
      max: 20,
      step: 1,
      show: (o: SF.WidgetOptions) => isBar(o) && o.barStyle === 'digital'
    },
    { key: 'showIcon', label: 'Show the compound icon', type: 'checkbox', default: true, show: modernBar },
    { key: 'barWarning', label: 'Show low-life warning text', type: 'checkbox', default: true, show: modernBar },
    {
      key: 'pictureScale',
      label: 'Tyre picture size',
      type: 'range',
      default: 55,
      min: 20,
      max: 80,
      step: 1,
      unit: '%',
      show: hasPicture,
      hint: 'The picture may shrink below this share when the text needs room. The words keep their chosen widget size.'
    },
    {
      key: 'dir',
      label: 'Bar direction',
      type: 'select',
      default: 'horizontal',
      choices: [
        ['horizontal', 'Horizontal (empties to the left)'],
        ['vertical', 'Vertical (empties downwards)']
      ],
      show: isBar
    },
    { key: 'thick', label: 'Bar thickness (% of the widget)', type: 'number', default: 60, min: 10, max: 100, step: 5, show: isBar },
    { key: 'showPct', label: 'Show the percentage (62%)', type: 'checkbox', default: true },
    {
      key: 'showLeft',
      label: 'Show the laps left (14 laps left), in a Distance Race the metres or feet left',
      type: 'checkbox',
      default: true
    },
    { key: 'showGrip', label: 'Show the grip effect now (+2%)', type: 'checkbox', default: true },
    { key: 'showTemperature', label: 'Show simulated temperature and wear effect', type: 'checkbox', default: false },
    // (race systems rework WT4, WT5) the brake of a worn set, and where the wear of the last lap came from
    { key: 'showBrake', label: 'Show the brake of a worn set (brake 60%)', type: 'checkbox', default: false },
    {
      key: 'showWhy',
      label: 'Show where the wear of the last lap came from (trigger, lane changes, deslots)',
      type: 'checkbox',
      default: false
    },
    { key: 'showName', label: 'Show the name of the tyre (Soft)', type: 'checkbox', default: false },
    { key: 'showBox', label: 'Say BOX NOW when the tyres are worn out', type: 'checkbox', default: true },
    { key: 'okColor', label: 'Colour of the life', type: 'color', default: '#3ecf8e' },
    {
      key: 'warnColor',
      label: 'Warning colour (at the warning level of the Tyre Wear System, 25% to begin with)',
      type: 'color',
      default: '#ffb84d'
    },
    { key: 'critColor', label: 'Critical colour (at the critical level, 10% to begin with, and at 0%)', type: 'color', default: '#e5484d' }
  ];
  const DEFAULTS = Object.fromEntries(OPTIONS.map(o => [o.key, o.default]));
  const optOf = (opt: SF.WidgetOptions | null | undefined, k: string) => (opt && opt[k] !== undefined ? opt[k] : DEFAULTS[k]);
  const pictureScale = (opt: SF.WidgetOptions | null | undefined) => clampInt(optOf(opt, 'pictureScale'), 20, 80, 55);
  const look = (opt: SF.WidgetOptions | null | undefined) => {
    const l = optOf(opt, 'look');
    return l === 'cell' || LOOKS.some(x => x[0] === l) ? l : 'wear';
  }; // ('cell' is the look of the Tyres cell of the grids, not one to choose)
  const colorOf = (opt: SF.WidgetOptions | null | undefined, level: string) =>
    cssVal(optOf(opt, level === 'ok' ? 'okColor' : level === 'warn' ? 'warnColor' : 'critColor')) ||
    DEFAULTS[level === 'ok' ? 'okColor' : level === 'warn' ? 'warnColor' : 'critColor'];
  const letterOf = (code: string) => (code === 'INT' ? 'I' : code);

  // (2026-12) the widget's theme rides along with the options (never saved: only the content of a moment gets it)
  const themeOf = (o: SF.WidgetOptions | null | undefined) => String((o && o._wtTheme) || '');
  const withTheme = (o: SF.WidgetOptions, theme: string) => (theme ? { ...o, _wtTheme: theme } : o);
  // ---- the pictures ----
  // Flat compound artwork with a separate outer life indicator; the compound markings stay intact.
  function wearSvg(code: string, life: number, cls?: string) {
    const L = Math.max(0, Math.min(100, Number(life) || 0));
    return Ww.tyreSvg(code, cls || 'twpic')
      .replace(' tyres"', ` tyres, ${Math.round(L)}% life"`)
      .replace(
        '</svg>',
        `<circle class="tyre-life-ring" cx="50" cy="50" r="47" fill="none" stroke="#5b616c" stroke-width="3" pathLength="100" stroke-dasharray="${L.toFixed(2)} 100" transform="rotate(-90 50 50)"/></svg>`
      );
  }

  // a life ring round something: the ring empties clockwise from the top as the life goes down (r=46 and pathLength=100, so the dash is the life in %)
  function ringSvg(life: number, color: string | number | boolean) {
    const L = Math.max(0, Math.min(100, Number(life) || 0));
    return (
      `<svg class="twring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="none" stroke="#343b47" stroke-width="5"/>` +
      (L > 0
        ? `<circle cx="50" cy="50" r="46" fill="none" stroke="${color}" stroke-width="5" pathLength="100" stroke-dasharray="${L.toFixed(2)} 100" transform="rotate(-90 50 50)"/>`
        : '') +
      '</svg>'
    );
  }
  // the tyre picture inside the ring: a picture of your own (picture set) or the drawn tyre
  const inner = (code: string, opt: SF.WidgetOptions | null | undefined) =>
    opt && opt.tyreImages && opt.tyreImages[code]
      ? Ww.icon('tyre', code, opt.tyreImages, 0, false)
      : themeOf(opt)
        ? Ww.tyreSvg(code, 'twin', themeOf(opt))
        : wearSvg(code, 100, 'twin');

  // ---- the words under the picture ----
  // r: a row of TyreWear.view (shown, level, code, tyre, leftText, effect, effectText, fitting, fitLeft)
  const temperatureText = (r: SF.TyreRow, opt: SF.WidgetOptions | null | undefined) =>
    optOf(opt, 'showTemperature') && r.temperature
      ? `Simulated: ${r.temperature.label} · ${Math.round(r.temperature.value)}°C · wear ×${r.temperature.multiplier.toFixed(2)}`
      : '';
  const temperatureHtml = (r: SF.TyreRow, opt: SF.WidgetOptions | null | undefined) =>
    esc(temperatureText(r, opt)).replace(' · wear', '<br>wear');
  function lines(r: SF.TyreRow, opt: SF.WidgetOptions | null | undefined, withPct: boolean) {
    const out = [],
      st = Tw.stateOf(r),
      colour = colorOf(opt, r.level === 'out' ? 'crit' : r.level);
    if (withPct && optOf(opt, 'showPct') !== false) out.push(`<b class="twpct" style="color:${colour}">${r.shown}%</b>`);
    if (optOf(opt, 'showName') === true) out.push(`<span class="twnm">${esc(r.tyre)}</span>`);
    if (temperatureText(r, opt)) out.push(`<span class="twtemp">${temperatureHtml(r, opt)}</span>`);
    if (r.fitting) out.push(`<span class="twlf twfit">${esc(st.text)}</span>`);
    else if (r.level === 'out' && optOf(opt, 'showBox') !== false) out.push('<b class="twbox">BOX NOW</b>');
    else if (optOf(opt, 'showLeft') !== false)
      out.push(`<span class="twlf">${esc(r.leftText)}${r.leftText === 'no wear' ? '' : ' left'}</span>`);
    if (optOf(opt, 'showGrip') !== false && r.effect !== null && r.effect !== undefined)
      out.push(`<span class="twgr ${r.effect > 0 ? 'up' : r.effect < 0 ? 'down' : ''}">grip ${esc(r.effectText)}</span>`);
    if (optOf(opt, 'showBrake') === true && Number(r.brake) < 100)
      out.push(`<span class="twgr down">brake ${esc(String(r.brake))}%</span>`);
    if (optOf(opt, 'showWhy') === true && r.whyText) out.push(`<span class="twlf">${esc(r.whyText)}</span>`);
    return out.length ? `<span class="twl">${out.join('')}</span>` : '';
  }

  // the content of the widget for one row: { html, bg?, color? }
  function rowHtml(r: SF.TyreRow | null | undefined, opt: SF.WidgetOptions) {
    if (!r) return { html: '–' };
    const lk = look(opt),
      colour = colorOf(opt, r.level === 'out' ? 'crit' : r.level),
      out = r.level === 'out' && !r.fitting ? { bg: '#4a1f22' } : {}; // (worn out: the widget turns dark red)
    if (lk === 'cell') return { html: cellHtml(r), ...out };
    if (lk === 'number') {
      // one line: the percentage and what is left (and BOX when it is worn out)
      const parts = [];
      if (optOf(opt, 'showPct') !== false) parts.push(`${r.shown}%`);
      if (optOf(opt, 'showLeft') !== false && !(r.level === 'out' && optOf(opt, 'showBox') !== false)) parts.push(r.leftText);
      if (r.level === 'out' && optOf(opt, 'showBox') !== false) parts.push('BOX');
      const sub = [
        temperatureHtml(r, opt),
        optOf(opt, 'showName') === true ? esc(r.tyre) : '',
        optOf(opt, 'showGrip') !== false && r.effect !== null && r.effect !== undefined ? `grip ${esc(r.effectText)}` : ''
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        html: `<span class="twn" style="color:${colour}">${parts.length ? `<span class="twvalue">${esc(parts.join(' · '))}</span>` : ''}${sub ? `<small>${sub}</small>` : ''}</span>`,
        ...out
      };
    }
    // Classic is an explicit compatibility style; older options resolve to it without mutation.
    if (lk === 'bar' && barStyleOf(opt) !== 'legacy') return { html: styledBar(r, opt), ...out };
    if (lk === 'bar') {
      const vert = optOf(opt, 'dir') === 'vertical',
        th = clampInt(optOf(opt, 'thick'), 10, 100, 60),
        size = Math.round(Math.max(0, Math.min(100, r.life)) * 10) / 10;
      const box = r.level === 'out' && optOf(opt, 'showBox') !== false,
        pct = optOf(opt, 'showPct') !== false ? `${r.shown}%` : '',
        left = optOf(opt, 'showLeft') !== false && !box ? r.leftText : '';
      // Vertical bars keep their short value inside; the remaining selected facts
      // go underneath, rather than silently disappearing when percentage is on.
      const txt = vert ? (box ? 'BOX' : pct || left) : [pct, left, box ? 'BOX' : ''].filter(Boolean).join(' · ');
      const bar = `<span class="fbar${vert ? ' fv' : ''}" style="--th:${th}"><span class="ffill" style="${vert ? 'height' : 'width'}:${size}%;background:${colour}"></span>${txt ? `<span class="ftxt">${esc(txt)}</span>` : ''}</span>`;
      const extra = [
        optOf(opt, 'showName') === true ? esc(r.tyre) : '',
        vert && pct && left ? esc(left) : '',
        optOf(opt, 'showGrip') !== false && r.effect !== null && r.effect !== undefined ? `grip ${esc(r.effectText)}` : '',
        temperatureHtml(r, opt)
      ]
        .filter(Boolean)
        .join('<br>');
      const content = vert
        ? bar
        : `<span class="twbarw"><span class="twchip2 tyre-flat">${Ww.tyreSvg(r.icon || r.code, '', themeOf(opt))}</span>${bar}</span>`;
      return {
        html: extra ? `<span class="tt-widgetbar">${content}<small class="twbar-details">${extra}</small></span>` : content,
        ...out
      };
    }
    const pic =
      lk === 'ring'
        ? `<span class="twringw">${ringSvg(r.life, colour)}<span class="twinner">${inner(r.icon || r.code, opt)}</span></span>`
        : wearSvg(r.icon || r.code, r.life, 'twpic');
    return { html: `<span class="twbox2" style="--tw-media:${pictureScale(opt)}%">${pic}${lines(r, opt, true)}</span>`, ...out };
  }

  function styledBar(r: SF.TyreRow, opt: SF.WidgetOptions) {
    const W = typeof module !== 'undefined' ? require!('./widgets') : root.Widgets;
    const colour = colorOf(opt, r.level === 'out' ? 'crit' : r.level),
      vert = optOf(opt, 'dir') === 'vertical';
    const fitting = r.fitting ? Tw.stateOf(r).text : '',
      box = r.level === 'out' && optOf(opt, 'showBox') !== false;
    const message =
      fitting ||
      (box
        ? 'BOX NOW'
        : optOf(opt, 'barWarning') !== false && ['warn', 'crit'].includes(r.level)
          ? r.level === 'crit'
            ? 'Change tyres'
            : 'Tyres wearing low'
          : '');
    const left = optOf(opt, 'showLeft') !== false && !box && !fitting ? r.leftText + (r.leftText === 'no wear' ? '' : ' left') : '';
    const primary = optOf(opt, 'showPct') !== false ? `${r.shown}%` : left;
    const detail = [
      optOf(opt, 'showPct') !== false ? left : '',
      optOf(opt, 'showGrip') !== false && r.effect != null ? 'grip ' + r.effectText : '',
      temperatureText(r, opt)
    ]
      .filter(Boolean)
      .map(esc)
      .join('<br>');
    const icon = optOf(opt, 'showIcon') !== false ? Ww.icon('tyre', r.icon || r.code, opt.tyreImages, 0, false, themeOf(opt)) : '';
    const name = optOf(opt, 'showName') === true ? `<span class="tg-name">${esc(r.tyre)}</span>` : '';
    return W.quantityBarHtml({
      style: ['digital', 'scale'].includes(opt.barStyle as string) ? opt.barStyle : 'original',
      vert,
      th: clampInt(optOf(opt, 'thick'), 10, 100, 60),
      size: Math.round(Math.max(0, Math.min(100, Number(r.life) || 0)) * 10) / 10,
      colour,
      warning: 25,
      message: esc(message),
      main: esc(primary),
      detail,
      segments: optOf(opt, 'segments'),
      label: `${r.tyre}, ${r.shown}% tyre life`,
      tyre: true,
      reserve: false,
      scaleLabels: ['0%', '50%', '100%'],
      header: icon || name ? `<span class="tg-head">${icon}${name}</span>` : ''
    });
  }

  // the content for the car of a lane: c is the car of the race, S the race the widgets are drawn from (S.eng), t the clock
  // (theme: the widget's theme: its own small tyre pictures, 2026-12; the Wear picture with its life ring stays the standard tyre)
  function content(opt: SF.WidgetOptions, c: SF.Car | null | undefined, S: { eng?: SF.Race } | null | undefined, t: number, theme = '') {
    const eng = S && S.eng;
    if (!eng || !eng.tyrewear || !c) return { html: '–' };
    const v = Tw.view(eng, [c.lane], t);
    return rowHtml(v.rows[0], withTheme(opt, theme));
  }

  // ---- the made-up values of the layout editor ----
  const SAMPLE_LIFE = [100, 62, 35, 12, 0],
    SAMPLE_TYRES = ['S', 'M', 'H', 'SS', 'S'];
  function sampleRow(l: number) {
    const k = l % SAMPLE_LIFE.length,
      life = SAMPLE_LIFE[k],
      code = SAMPLE_TYRES[k],
      ty = Wx.tyreOf(code),
      cfg = { warn: 25, crit: 10 },
      eff = [5, 2, 0, -9, -30][k];
    return {
      temperature: Tw.Temperature.view({}, code, [40, 75, 105, 80, 90][k]),
      lane: l,
      code,
      tyre: ty.name,
      color: ty.color,
      life,
      shown: Tw.shownLife(life),
      level: Tw.levelOf(cfg, life),
      effect: eff,
      effectText: Tw.effectText(eff),
      leftText: `${Math.ceil(life / 4.5)} laps`,
      lapsLeft: life / 4.5,
      fitting: null,
      fitLeft: null,
      stops: 0
    };
  }
  const sample = (l: number, w: Partial<SF.Widget> | null | undefined) => rowHtml(sampleRow(l), (w && w.opt) || {}).html;

  // ---- the Available Tyres widget (1.41.0): the sets that are left of every tyre ----
  const SET_LOOKS = [
    ['tyres', 'Tyres with a number'],
    ['dots', 'Tyres with a dot for each set (full = still in the box)'],
    ['list', 'A list'],
    ['number', 'A number only (7 sets left)']
  ];
  const setLook = (o: SF.WidgetOptions | null | undefined) => (o && o.look) || 'tyres';
  const hasTyres = (o: SF.WidgetOptions | null | undefined) => ['tyres', 'dots'].includes(setLook(o));
  const SETS_OPTIONS = [
    {
      key: 'imageSet',
      label: 'Picture set (made under Customization > Picture sets)',
      type: 'imageset',
      kind: 'tyres',
      noneLabel: 'None (the tyres are drawn)',
      default: '',
      show: (o: SF.WidgetOptions) => setLook(o) !== 'number'
    },
    { key: 'look', label: 'Show the sets as', type: 'select', default: 'tyres', rerender: true, choices: SET_LOOKS },
    { key: 'showRing', label: 'Ring on the tyre that is on the car', type: 'checkbox', default: true, show: hasTyres },
    {
      key: 'showNext',
      label: 'NEXT on the tyre that goes on at the next stop (the one the Race Director queued, or the one the weather asks for)',
      type: 'checkbox',
      default: true,
      show: hasTyres
    },
    {
      key: 'dim',
      label: 'Dim a tyre with no sets left',
      type: 'checkbox',
      default: true,
      show: (o: SF.WidgetOptions) => setLook(o) !== 'number'
    },
    {
      key: 'hideNo',
      label: 'Hide the tyres this race does not allow (0 sets)',
      type: 'checkbox',
      default: false,
      show: (o: SF.WidgetOptions) => setLook(o) !== 'number'
    },
    { key: 'showTeam', label: 'Show the team name when the sets are shared', type: 'checkbox', default: true }
  ];
  const SETS_DEFAULTS = Object.fromEntries(SETS_OPTIONS.map(o => [o.key, o.default]));
  const sopt = (opt: SF.WidgetOptions | null | undefined, k: string) => (opt && opt[k] !== undefined ? opt[k] : SETS_DEFAULTS[k]);
  const andList = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] || '');
  // r: a row of TyreWear.view with sets (the sets left of every tyre, setsStart: how many there were), own (the tyre it races on), code (the tyre on the car), next ({ code, kind }), setsTotal, setsMode, teamName, teamDrivers
  function setsRowHtml(r: SF.TyreSetsRow | null | undefined, opt: SF.WidgetOptions | null | undefined) {
    if (!r) return { html: '–' };
    if (!r.sets) return { html: '<span class="twavn">No limit on the sets</span>' };
    const lk = SET_LOOKS.some(x => x[0] === setLook(opt)) ? setLook(opt) : 'tyres',
      start = r.setsStart || {};
    const dim = sopt(opt, 'dim') !== false,
      next = sopt(opt, 'showNext') !== false && r.next && r.next.kind !== 'same' ? r.next.code : '',
      ring = sopt(opt, 'showRing') !== false;
    const team =
      sopt(opt, 'showTeam') !== false && r.setsMode === 'team' && r.teamName
        ? `<span class="twav-team"><small>Shared by</small><b>${esc(r.teamName)}</b>${r.teamDrivers && r.teamDrivers.length ? `<small>${esc(andList(r.teamDrivers))}</small>` : ''}</span>`
        : '';
    const tyres = (r.catalog || Wx.TYRES).filter(
        (t: SF.TyreDef) => !(sopt(opt, 'hideNo') === true && Number(start[t.code]) === 0 && !(r.sets![t.code] > 0))
      ),
      zero = (t: SF.TyreDef) => !(r.sets![t.code] > 0);
    const pic = (t: SF.TyreDef) =>
      `<span class="twav-c${ring && t.code === r.code && lk !== 'list' ? ' on' : ''}" style="--tc:${t.color}">${Ww.icon('tyre', t.icon || t.code, opt && opt.tyreImages, 0, false, themeOf(opt))}</span>`;
    let body;
    if (lk === 'number') {
      const n = r.setsTotal,
        cnt = Math.max(0, Number(n) || 0);
      body = `<span class="twav-big"><b>${cnt}</b><span>${cnt === 1 ? 'set' : 'sets'} left</span></span>`;
    } else if (lk === 'list') {
      body = `<span class="twav-list">${tyres.map((t: SF.TyreDef) => `<span class="twav-row${dim && zero(t) ? ' zero' : ''}">${pic(t)}<span class="twav-nm">${esc(t.name)}</span><b>${r.sets![t.code]}</b></span>`).join('')}</span>`;
    } else {
      body = `<span class="twav-row2">${tyres
        .map((t: SF.TyreDef) => {
          const n = Math.max(0, Number(r.sets![t.code]) || 0),
            tot = Math.max(n, Number(start[t.code]) || 0);
          const under =
            lk === 'dots'
              ? `<span class="twav-dots">${Array.from({ length: Math.min(tot, 8) }, (_, i) => `<i class="${i < n ? 'f' : ''}"></i>`).join('')}</span>`
              : `<b class="twav-n">${n}</b>`;
          return `<span class="twav-t${dim && zero(t) ? ' zero' : ''}" data-tyre="${t.code}">${next === t.code ? '<em class="twav-next">NEXT</em>' : ''}${pic(t)}${under}</span>`;
        })
        .join('')}</span>`;
    }
    return { html: `<span class="twav${team ? ' withteam' : ''}">${team}${body}</span>` };
  }
  // the content for the car of a lane: the sets of its box (the box of the team when the sets are shared)
  function setsContent(opt: SF.WidgetOptions, c: SF.Car, S: { eng?: SF.Race } | null | undefined, t: number, theme = '') {
    const eng = S && S.eng;
    if (!eng || !eng.tyrewear || !c) return { html: '–' };
    return setsRowHtml(Tw.view(eng, [c.lane], t).rows[0], withTheme(opt, theme));
  }
  // made-up values of the layout editor: a Soft on the car, a Supersoft queued, no Wet sets left
  function setsSampleRow(l: number) {
    const sets = { H: 2, M: 1, S: 1, SS: 1, INT: 2, W: 0 },
      start = { H: 2, M: 2, S: 2, SS: 1, INT: 2, W: 2 },
      k = l % 2;
    return {
      lane: l,
      code: 'S',
      own: 'S',
      sets,
      setsStart: start,
      setsTotal: Tw.setsTotal(sets),
      setsMode: k ? 'team' : 'car',
      teamName: k ? 'Team Red' : '',
      teamDrivers: k ? ['Dutch', 'Maria'] : [],
      next: { code: 'SS', kind: 'queued' },
      queued: 'SS',
      fitting: null
    };
  }
  const setsSample = (l: number, w: Partial<SF.Widget> | null | undefined) => setsRowHtml(setsSampleRow(l), (w && w.opt) || {}).html;

  // ---- one cell in a table: the Driver stats grid and the Leaderboard (a small tyre chip, the life, a mini bar; amber and red follow the warning levels) ----
  function cellHtml(r: SF.TyreRow | null | undefined, theme = '') {
    if (!r) return '–';
    const col = colorOf(null, r.level === 'out' ? 'crit' : r.level);
    return `<span class="twcell tw-${esc(r.level)}"><span class="twchip2 tyre-flat">${Ww.tyreSvg(r.icon || r.code, '', theme)}</span><b style="color:${col}">${r.shown}%</b><span class="twmini"><i style="width:${Math.max(0, Math.min(100, r.life)).toFixed(1)}%;background:${col}"></i></span></span>`;
  }
  // the text of the cell for a place that wants plain text (a PDF, a text widget): "S 62%", "–" when the race has no tyre wear
  const cellText = (r: SF.TyreRow | null | undefined) => (r ? `${letterOf(r.icon || r.code)} ${r.shown}%` : '–');

  const api = {
    SETS_OPTIONS,
    SET_LOOKS,
    SETS_DEFAULTS,
    setsRowHtml,
    setsContent,
    setsSampleRow,
    setsSample,
    OPTIONS,
    LOOKS,
    DEFAULTS,
    wearSvg,
    ringSvg,
    lines,
    rowHtml,
    content,
    sampleRow,
    sample,
    cellHtml,
    cellText,
    look,
    pictureScale
  };
  root.TyreWidgets = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var TyreWidgets: typeof TyreWidgetsLib;
