// The frame of a widget on the timing page: its background and its border.
//  - Border: the theme's own line (the default), none at all, a shade made from the widget's background colour, or a colour of your own (1.46.0).
//    The shade slider runs from 0 (white) over 50 (the background colour itself) to 100 (black), in steps of 0.5.
//  - Border thickness (1.46.0): 0 to 40 layout units (a layout is 1000 units wide), in steps of 0.5, so it grows and shrinks with the page like the text does.
//    Empty is the standard thin line (1 px). It counts for every kind of border, a colour of your own or the theme's.
//  - Transparency (0 = solid, 100 = invisible) fades the background and the border together. The title and the value are not touched.
//    The layout has one setting for all its widgets; a widget can have its own, which wins.
//  - Corners: a layout-wide radius with an override per widget.
// Pure functions that make CSS text, so they can be tested without a screen. The colours are mixed by the browser (color-mix),
// which means a background that is a theme colour (var(--panel)) works too.
const FrameLib = (function (root: any) {
  // any: the page's window (or Node's globalThis), read for the sibling modules by name
  const safe = (v: unknown) => {
    const t = String(v ?? '').trim();
    return /^[#\w\s.,%()/-]{1,60}$/.test(t) && !/url|expression|import|@/i.test(t) ? t : '';
  };
  const number = <F>(v: unknown, lo: number, hi: number, fallback: F, step: number) => {
    const n = typeof v === 'string' && !v.trim() ? NaN : Number(v);
    if (!((typeof v === 'number' || typeof v === 'string') && Number.isFinite(n))) return fallback;
    return Math.round(Math.min(hi, Math.max(lo, n)) / step) * step;
  };

  const MODES: (string | undefined)[] = ['', 'shade', 'custom', 'off']; // '' = the theme's own border
  const DEFAULT_SHADE = 37.5; // a quarter white: halfway between the middle (50) and white (0)
  const mode = (w: SF.FrameWidget) => (MODES.includes(w.borderMode) ? w.borderMode : '');
  // a colour of your own: '#rgb' or '#rrggbb' (kept as '#rrggbb'); anything else is the start colour, a quiet grey that shows on a dark and on a light page
  const COLOR_START = '#8f98a3',
    PAGE_UNITS = 1000;
  const hex = (v: unknown) => {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(v ?? '').trim());
    if (!m) return '';
    const h = m[1].toLowerCase();
    return '#' + (h.length === 3 ? [...h].map(c => c + c).join('') : h);
  };
  const colorOf = (w: SF.FrameWidget) => hex(w.borderColor) || COLOR_START;
  // the thickness in layout units, 0 to 40 in half steps; null = nothing set (the standard thin line)
  const widthOf = (w: SF.FrameWidget) => number(w.borderWidth, 0, 40, null, 0.5);
  const shade = (w: SF.FrameWidget) => number(w.borderShade, 0, 100, DEFAULT_SHADE, 0.5);
  // Transparency: the widget's own setting if it has one (also 0, which is solid), otherwise the layout's (widgetTransparency), otherwise solid.
  const ownTransparency = (w: SF.FrameWidget) => number(w.transparency, 0, 100, null, 1); // null = follows the layout
  const layoutTransparency = (l: { widgetTransparency?: unknown } | null | undefined) => number(l && l.widgetTransparency, 0, 100, 0, 1);
  const transparency = (w: SF.FrameWidget, layout: SF.FrameLayout) => {
    const o = ownTransparency(w);
    return o !== null ? o : layoutTransparency(layout);
  };

  const pct = (n: number) => String(Math.round(n * 10) / 10);
  // the border colour that goes with a background: white (0) ... the background (50) ... black (100)
  const shadeOf = (bg: string, s: number) =>
    s === 50 ? bg : `color-mix(in srgb, ${s < 50 ? 'white' : 'black'} ${pct(Math.abs(50 - s) * 2)}%, ${bg})`;
  const fade = (c: string, t: number) => (t ? `color-mix(in srgb, ${c} ${100 - t}%, transparent)` : c);

  // What to set on a widget: { background, borderColor, backgroundClip }. An empty text leaves the style sheet in charge,
  // so a widget that never used these settings looks exactly as before.
  // bg: the colour of the background; classic: the colour of the theme's border.
  // U: the width of the page in layout units (1000), which the thickness of the border is a share of (in cqw, like the corners)
  const widthCss = (w: SF.FrameWidget, U: any) => {
    // any: the page's width in units, or nothing (compared with > 0)
    const t = widthOf(w);
    return t === null ? '' : `${Math.round((t / (U > 0 ? U : PAGE_UNITS)) * 100000) / 1000}cqw`;
  }; // (three decimals: a half unit on a page of 1000 is 0.05cqw)
  const style = (bgColor: string, w: SF.FrameWidget, classic: string, layout: SF.FrameLayout, U: any) => {
    // any: as widthCss
    if (modern(w, layout)) return modernStyle(bgColor, w, classic, layout, U);
    const bg = safe(bgColor) || 'var(--panel)',
      m = mode(w),
      t = transparency(w, layout),
      bw = widthCss(w, U);
    if (!m && !t) return { background: bg, borderColor: '', backgroundClip: '', borderWidth: bw };
    const line =
      m === 'off'
        ? 'transparent'
        : fade(m === 'shade' ? shadeOf(bg, shade(w)) : m === 'custom' ? colorOf(w) : safe(classic) || 'var(--line)', t);
    return { background: fade(bg, t), borderColor: line, backgroundClip: 'padding-box', borderWidth: bw };
  };
  const css = (bgColor: string, w: SF.FrameWidget, classic: string, layout: SF.FrameLayout, U?: any) => {
    // any: as widthCss
    const s = style(bgColor, w, classic, layout, U);
    return `background:${s.background}${s.borderColor ? `;border-color:${s.borderColor};background-clip:${s.backgroundClip}` : ''}${s.borderWidth ? `;border-width:${s.borderWidth}` : ''}`;
  };
  // How solid a widget is, 0 to 1 (the depth of the page, see styles.css, fades with the background so a see-through widget stays flat)
  const solidity = (w: SF.FrameWidget, layout: SF.FrameLayout) =>
    modern(w, layout)
      ? appearance(w, layout).fill === 'none'
        ? 0
        : appearance(w, layout).surfaceOpacity / 100
      : Math.round((100 - transparency(w, layout)) * 10) / 1000;

  // Lane colour is a visual treatment, independent of a widget's status/flash colours.
  // Missing settings preserve the original full-background look. Empty on a widget follows its layout.
  // "side" remains the stored value for the original left-hand treatment, so older
  // layouts keep their exact appearance.  The labels make its direction explicit.
  const LANE_STYLES = [
    ['full', 'Full Widget'],
    ['top', 'Top Stripe'],
    ['side', 'Left Stripe'],
    ['right', 'Right Stripe']
  ];
  const ownLaneStyle = (w: any) => ([...LANE_STYLES.map(x => x[0]), 'none'].includes(w && w.laneColorStyle) ? w.laneColorStyle : ''); // any: a widget or nothing (its lane colour style is tested with includes, which wants a string)
  const layoutLaneStyle = (layout: any) =>
    // any: a layout or nothing (read after the test of its lane colour style)
    LANE_STYLES.some(x => x[0] === (layout && layout.laneColorStyle)) ? layout.laneColorStyle : 'full';
  const laneStyle = (w: SF.FrameWidget | null | undefined, layout: SF.FrameLayout) => ownLaneStyle(w) || layoutLaneStyle(layout);
  const laneStripe = (w: SF.SizedFrameWidget, layout: SF.FrameLayout, color: string, U = PAGE_UNITS) => {
    if (modern(w, layout)) {
      const a = appearance(w, layout),
        c = sourceColour(a.accent, a.accentColor, a.accentShade, w, layout);
      if (a.accent === 'none' || !c) return { cls: '', css: '', color: '', size: '' };
      const size = `${(Math.min(a.accentWidth, (w.w || 1000) * 0.14, (w.h || 1000) * 0.14) / (U || 1000)) * 100}cqw`,
        ink = fade(c, 100 - a.accentOpacity),
        edge = a.edge === 'left' ? 'side' : a.edge;
      return { cls: ' lcstripe-' + edge, css: `--lane-stripe:${ink};--lane-size:${size}`, color: ink, size };
    }
    const mode = laneStyle(w, layout),
      c = safe(color);
    if (!c || (mode !== 'top' && mode !== 'side' && mode !== 'right')) return { cls: '', css: '', color: '', size: '' };
    // Fit even a five-unit widget. This paints inside the frame, without changing its saved geometry.
    const units = Math.min(4, Number(w.w) > 0 ? w.w * 0.14 : 4, Number(w.h) > 0 ? w.h * 0.14 : 4);
    const size = `${Math.round((units / (U > 0 ? U : PAGE_UNITS)) * 100000) / 1000}cqw`,
      ink = fade(c, transparency(w, layout));
    return { cls: ' lcstripe-' + mode, css: `--lane-stripe:${ink};--lane-size:${size}`, color: ink, size };
  };

  // Rounded corners: how round, from 0 (square) to 50 (fully round: a circle on a square widget, a pill on a long one), as a percent of the widget's
  // shorter side, so it looks the same at any size. A widget's own setting wins over the layout's. null = nothing set (the style sheet's own corners).
  const cornerPct = (v: unknown) => number(v, 0, 50, null, 0.5);
  const corner = (w: SF.SizedFrameWidget, layout: SF.FrameLayout, U: number) => {
    if (modern(w, layout) && appearance(w, layout).radiusPixels !== null)
      return `${(appearance(w, layout).radiusPixels! / (U || 1000)) * 100}cqw`;
    const own = cornerPct(w.radius),
      pct = own !== null ? own : cornerPct(layout && layout.radius);
    return pct === null || !(U > 0) ? '' : `${Math.round(((pct * Math.min(w.w, w.h)) / U) * 100) / 100}cqw`;
  };

  // what a layout keeps of the frame settings
  const pickLayout = (l: SF.FrameLayout) => ({
    ...(l?.widgetStyles
      ? {
          widgetStyles:
            (root.WidgetDesign || (typeof require !== 'undefined' ? require('./widgetdesign.js') : null))?.cleanStyles(l.widgetStyles) || []
        }
      : {}),
    radius: cornerPct(l && l.radius) ?? '',
    widgetTransparency: layoutTransparency(l),
    ...(layoutLaneStyle(l) !== 'full' ? { laneColorStyle: layoutLaneStyle(l) } : {}),
    ...(l?.widgetAppearance ? { widgetAppearance: cleanAppearance(l.widgetAppearance) } : {}),
    ...(l?.widgetFonts
      ? {
          widgetFonts:
            (root.WidgetFonts || (typeof require !== 'undefined' ? require('./widgetfonts.js') : null))?.clean(l.widgetFonts) || {}
        }
      : {})
  });

  // New settings are opt-in. Missing properties continue to resolve from the
  // original layout/widget settings, so opening an old layout never migrates it.
  const C = typeof module !== 'undefined' ? require!('./cars.js') : root.Cars;
  // (1.1.2, from SlotForge Timing 2.10.0) Timing Colours: how a time is coloured against the others, as on a Grand Prix timing screen (the
  // sector widgets, the last-laps bars). 'theme': each widget theme's own shades (allinone.css, --tc-*); 'custom': these four, in every theme.
  const TIMING_KEYS = ['tcBestColor', 'tcPbColor', 'tcSlowColor', 'tcNoneColor'];
  const TIMING_DEFAULTS = {
    tcSource: 'theme',
    tcBestColor: '#a44bf5',
    tcPbColor: '#2bd94a',
    tcSlowColor: '#ffd600',
    tcNoneColor: '#5b6470'
  };
  // black or white text on a colour, whichever reads better
  const inkOn = (c: string) => {
    const n = parseInt(c.slice(1), 16) || 0;
    return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150 ? '#0b0d10' : '#ffffff';
  };
  // the widget's own colours as CSS variables (nothing when it follows its theme)
  function timingColours(w: SF.FrameWidget = {}, l: SF.FrameLayout = {}) {
    const a = appearance(w, l) as Record<string, unknown>;
    if (a.tcSource !== 'custom') return '';
    return ['best', 'pb', 'slow', 'none']
      .map((k, i) => {
        const c = hex(a[TIMING_KEYS[i]]) || (TIMING_DEFAULTS as Record<string, string>)[TIMING_KEYS[i]];
        return `--tc-${k}:${c};--tc-${k}-ink:${inkOn(c)}`;
      })
      .join(';');
  }
  const PALETTE = C.extend(['#2f9fc5', '#76a747', '#e64d59', '#f0c329', '#ae82e8', '#f39436', '#e882b0', '#c4ccd8']); // (SlotForge Grid: 20 colours, the first 8 as before)
  const APP_CHOICES = {
    lapAppearance: ['both', 'surface', 'glow'],
    lapSource: ['event', 'lane'],
    tcSource: ['theme', 'custom'],
    fill: ['solid', 'gradient', 'none'],
    source: ['theme', 'lane', 'custom'],
    gradientSource: ['theme', 'lane', 'custom'],
    strength: ['subtle', 'medium', 'strong'],
    border: ['theme', 'shade', 'lane', 'custom', 'none'],
    accent: ['shade', 'lane', 'custom', 'none'],
    edge: ['top', 'left', 'right'],
    depth: ['follow', '0', '35', '55', '75'],
    spacing: ['legacy', 'compact', 'comfortable', 'custom'],
    highlightTarget: ['background', 'text', 'text-border']
  };
  const APP_NUMBERS = {
    paddingTop: [0, 60, 1],
    paddingRight: [0, 60, 1],
    paddingBottom: [0, 60, 1],
    paddingLeft: [0, 60, 1],
    contentGap: [0, 40, 1],
    lapIntensity: [5, 70, 1],
    lapDuration: [200, 1500, 50],
    gradientOpacity: [0, 100, 1],
    angle: [0, 359, 1],
    borderShade: [-100, 100, 1],
    accentShade: [-100, 100, 1],
    borderWidth: [0, 40, 0.5],
    accentWidth: [1, 20, 0.5],
    radiusPixels: [0, 250, 0.5],
    surfaceOpacity: [0, 100, 1],
    borderOpacity: [0, 100, 1],
    accentOpacity: [0, 100, 1],
    padding: [0, 60, 1]
  };
  function cleanAppearance(raw: any) {
    // any: an appearance as saved (an imported layout's too), checked here
    const a: Record<string, unknown> = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {},
      out: SF.WidgetAppearance = {};
    for (const [k, choices] of Object.entries(APP_CHOICES))
      if (choices.includes(String(a[k]))) (out as Record<string, unknown>)[k] = String(a[k]);
    for (const [k, [lo, hi, step]] of Object.entries(APP_NUMBERS)) {
      const v = number(a[k], lo, hi, null, step);
      if (v !== null) (out as Record<string, unknown>)[k] = v;
    }
    for (const k of [
      'baseColor',
      'gradientColor',
      'borderColor',
      'accentColor',
      'lapColor',
      'lapPbColor',
      'lapRecordColor',
      ...TIMING_KEYS
    ])
      if (hex(a[k])) (out as Record<string, unknown>)[k] = hex(a[k]);
    for (const k of ['separatePadding', 'highlights', 'lapEnabled', 'lapKeepRecords'])
      if (typeof a[k] === 'boolean') (out as Record<string, unknown>)[k] = a[k];
    return out;
  }
  // (Lap Highlights and Timing Colours do not change the frame: setting them keeps a widget's original look)
  const frameKey = (k: string) => !k.startsWith('lap') && !k.startsWith('tc');
  const modern = (w: SF.FrameWidget | null | undefined, l: SF.FrameLayout) =>
    !!(Object.keys(cleanAppearance(l?.widgetAppearance)).some(frameKey) || Object.keys(cleanAppearance(w?.appearance)).some(frameKey));
  function appearance(w: SF.FrameWidget = {}, l: SF.FrameLayout = {}) {
    const oldLane = laneStyle(w, l),
      oldOpacity = 100 - transparency(w, l),
      bound = C.isSlot(w.lane);
    return {
      fill: 'solid',
      source: hex(w.bgColor) ? 'custom' : oldLane === 'full' && bound ? 'lane' : 'theme',
      baseColor: hex(w.bgColor) || '#299ec3',
      strength: 'medium',
      angle: 135,
      border: mode(w) === 'off' ? 'none' : mode(w) || 'theme',
      borderColor: colorOf(w),
      borderShade: (50 - shade(w)) * 2,
      borderWidth: widthOf(w) ?? 1,
      accent: ['top', 'side', 'right'].includes(oldLane) ? 'lane' : 'none',
      accentColor: '#299ec3',
      accentShade: 40,
      edge: oldLane === 'top' ? 'top' : oldLane === 'right' ? 'right' : 'left',
      accentWidth: 4,
      radiusPixels: null,
      depth: 'follow',
      surfaceOpacity: oldOpacity,
      borderOpacity: oldOpacity,
      accentOpacity: oldOpacity,
      spacing: 'legacy',
      padding: 22,
      separatePadding: false,
      paddingTop: 10,
      paddingRight: 10,
      paddingBottom: 10,
      paddingLeft: 10,
      contentGap: 12,
      highlights: true,
      highlightTarget: 'background',
      gradientSource: bound ? 'lane' : 'theme',
      gradientColor: '#299ec3',
      gradientOpacity: 100,
      lapEnabled: true,
      lapAppearance: 'both',
      lapSource: 'event',
      lapKeepRecords: true,
      lapIntensity: 30,
      lapDuration: 500,
      lapColor: '#ffffff',
      lapPbColor: '#38d27a',
      lapRecordColor: '#b575ff',
      ...TIMING_DEFAULTS,
      ...gradientDefaults(l?.widgetAppearance),
      ...cleanAppearance(l?.widgetAppearance),
      ...gradientDefaults(w?.appearance),
      ...cleanAppearance(w?.appearance)
    };
  }
  // Retain a saved strength as opacity until the user changes the new control.
  // The base source remains independent; never blend a custom base into the theme.
  function gradientDefaults(raw: unknown) {
    const a: SF.WidgetAppearance = cleanAppearance(raw);
    return a.strength && !Object.hasOwn(a, 'gradientOpacity')
      ? { gradientOpacity: ({ subtle: 20, medium: 36, strong: 52 } as Record<string, number>)[a.strength] }
      : {};
  }
  function laneColour(w: any, l?: SF.FrameLayout) {
    // any: a widget or nothing: Number.isInteger checks its lane before it is compared and read with
    return C.isSlot(w?.lane) ? hex(l?.laneColors?.[w.lane]?.bg) || C.colourAt(PALETTE, w.lane) : '';
  }
  function baseColour(w: SF.FrameWidget, l: SF.FrameLayout) {
    const a = appearance(w, l);
    return a.source === 'custom' ? a.baseColor : a.source === 'lane' ? laneColour(w, l) || 'var(--panel)' : 'var(--panel)';
  }
  const tint = (c: string, s: number) => (s === 0 ? c : `color-mix(in srgb, ${s > 0 ? 'white' : 'black'} ${Math.abs(s)}%, ${c})`);
  function sourceColour(mode: string, c: string, shade: number, w: SF.FrameWidget, l: SF.FrameLayout) {
    return mode === 'none'
      ? ''
      : mode === 'custom'
        ? hex(c)
        : mode === 'lane'
          ? laneColour(w, l)
          : mode === 'theme'
            ? 'var(--line)'
            : tint(baseColour(w, l), shade);
  }
  function modernStyle(eventBg: string, w: SF.FrameWidget, _classic: string, l: SF.FrameLayout, U: number | undefined) {
    const a = appearance(w, l),
      base = baseColour(w, l),
      event = a.highlights && a.highlightTarget === 'background' && safe(eventBg) && safe(eventBg) !== base ? safe(eventBg) : '',
      colour = event || base;
    let bg = fade(colour, 100 - a.surfaceOpacity);
    if (a.fill === 'gradient' && !event) {
      const seed =
        a.gradientSource === 'custom'
          ? a.gradientColor
          : a.gradientSource === 'lane'
            ? laneColour(w, l) || 'var(--accent)'
            : 'var(--accent)';
      // Blend before applying surface opacity, so a transparent widget never
      // becomes more opaque where its gradient is strongest.
      const start = `color-mix(in srgb, ${seed} ${a.gradientOpacity}%, ${base})`;
      bg = `linear-gradient(${a.angle}deg, ${fade(start, 100 - a.surfaceOpacity)}, ${fade(base, 100 - a.surfaceOpacity)})`;
    }
    if (a.fill === 'none' && !event) bg = 'transparent';
    const border = sourceColour(a.border, a.borderColor, a.borderShade, w, l) || 'transparent';
    return {
      background: bg,
      borderColor: fade(border, 100 - a.borderOpacity),
      backgroundClip: 'padding-box',
      borderWidth: `${a.border === 'none' ? 0 : (a.borderWidth / (U || 1000)) * 100}cqw`
    };
  }
  const TYPE_NUMBERS = {
    outline: [0, 3, 0.25],
    titleSize: [6, 60],
    valueSize: [6, 200],
    supportSize: [6, 40],
    labelSize: [6, 32],
    minSize: [6, 60],
    iconSize: [16, 400]
  };
  function typography(w: any = {}) {
    // any: a widget or a part (its typography is read by key)
    const raw = w.typography || {},
      out: any = {
        // any: the sizes and choices, set by key
        mode: w.textSize ? 'manual' : 'auto',
        titleSize: w.titleSize || 12,
        valueSize: w.textSize || 30,
        supportSize: 13,
        labelSize: 11,
        minSize: 14,
        iconSize: 44,
        shrink: true,
        longText: 'wrap',
        textSource: w.textColor ? 'custom' : 'auto'
      };
    if (['pace', 'tyrelife'].includes(w.type) && Number(w.h) > 0)
      out.iconSize = Math.max(
        16,
        Math.min(400, Math.round((w.h * (Number(w.opt?.[w.type === 'pace' ? 'gaugeScale' : 'pictureScale']) || 55)) / 100))
      );
    for (const [k, choices] of Object.entries({
      mode: ['auto', 'manual'],
      longText: ['wrap', 'fit', 'ellipsis'],
      textSource: ['auto', 'theme', 'custom']
    }))
      if (choices.includes(raw[k])) out[k] = raw[k];
    for (const [k, [lo, hi]] of Object.entries<any>(TYPE_NUMBERS)) out[k] = number(raw[k], lo, hi, out[k], 1); // any: [lo, hi], or [lo, hi, step]
    if (typeof raw.shrink === 'boolean') out.shrink = raw.shrink;
    out.shadow = ['soft', 'strong'].includes(raw.shadow) ? raw.shadow : 'none';
    out.effectColor = hex(raw.effectColor) || '#101820';
    out.outline = number(raw.outline, 0, 3, 0, 0.25);
    return out;
  }
  const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mixHex = (a: string, b: string, f: number) =>
    '#' +
    rgb(a)
      .map((v, i) =>
        Math.round(v * f + rgb(b)[i] * (1 - f))
          .toString(16)
          .padStart(2, '0')
      )
      .join('');
  const luminance = (h: string) =>
    rgb(h)
      .map(v => {
        v /= 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      })
      .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a: string, b: string) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
  // ---- (1.1.5) what can be read on the background that is really drawn (the theme's, a race state's, the car's colour: only the page knows)
  type Rgba = [number, number, number, number];
  // the colours in a computed style: rgb(1, 2, 3), rgba(...), color(srgb .1 .2 .3 / .5), also the stops of a gradient
  function coloursIn(css: unknown): Rgba[] {
    return [...String(css ?? '').matchAll(/(rgba?|color)\(([^()]*)\)/g)].flatMap(([, kind, body]) => {
      const n = (body.replace('srgb', '').match(/-?[\d.]+(?:e-?\d+)?%?/g) || []).map(x =>
          x.endsWith('%') ? parseFloat(x) / 100 : Number(x)
        ),
        k = kind === 'color' ? 255 : 1;
      return n.length >= 3 && n.slice(0, 3).every(Number.isFinite) ? [[n[0] * k, n[1] * k, n[2] * k, n[3] ?? 1] as Rgba] : [];
    });
  }
  const hexOf = (c: number[]) =>
    '#' +
    c
      .slice(0, 3)
      .map(v =>
        Math.max(0, Math.min(255, Math.round(v)))
          .toString(16)
          .padStart(2, '0')
      )
      .join('');
  // a colour laid over another
  const over = (c: Rgba, under: string) => mixHex(hexOf(c), under, Math.max(0, Math.min(1, c[3])));
  // layers: the computed background colour and picture of an element and of what is behind it, the front one first. '' when nothing is known
  function surfaceOf(layers: { color: string; image: string }[]) {
    let out = '';
    for (const l of layers.slice().reverse()) {
      const flat = coloursIn(l.color)[0];
      if (flat && flat[3] > 0) out = out ? over(flat, out) : flat[3] > 0.5 ? hexOf(flat) : '';
      // (a gradient: the mean of its stops, each as much as it covers)
      const stops = l.image.includes('gradient') ? coloursIn(l.image) : [],
        sum = stops.reduce((n, s) => n + s[3], 0);
      if (sum > 0 && out)
        out = over([...[0, 1, 2].map(i => stops.reduce((n, s) => n + s[i] * s[3], 0) / sum), sum / stops.length] as unknown as Rgba, out);
    }
    return out;
  }
  // the shade of a colour nearest to it that reads on a surface (need: the contrast); tint: the surface is tinted with the colour itself (a chip)
  // to: the side to go first, where that is known (a title goes the way its value goes)
  function readableOn(base: string, surface: string, need: number, tint = 0, to = '') {
    const on = tint ? mixHex(base, surface, tint) : surface,
      good = (c: string) => Math.min(contrast(c, on), contrast(c, surface));
    if (good(base) >= need) return base;
    let best = base;
    for (let f = 0.05; to && f <= 1.001; f += 0.05) if (good(mixHex(to, base, f)) >= need) return mixHex(to, base, f);
    for (let f = 0.05; f <= 1.001; f += 0.05)
      for (const side of ['#000000', '#ffffff']) {
        const c = mixHex(side, base, f);
        if (good(c) >= need) return c;
        if (good(c) > good(best)) best = c;
      }
    return best;
  }
  // green, amber, red, blue and violet of a state: for small text (also on a chip tinted with them, 4.5:1) and, -l, for large figures (3:1)
  const STATE_INKS: [string, string, number, number][] = [
    ['--st-good', '#3ecf8e', 4.5, 0.2],
    ['--st-warn', '#f5c518', 4.5, 0.2],
    ['--st-bad', '#ff8a8e', 4.5, 0.2],
    ['--st-info', '#7fb0ff', 4.5, 0.2],
    ['--st-vio', '#c79bff', 4.5, 0.2],
    ['--st-good-l', '#3ecf8e', 3, 0],
    ['--st-warn-l', '#f2b705', 3, 0],
    ['--st-bad-l', '#e5484d', 3, 0],
    ['--st-slow-l', '#ff6b6b', 3, 0]
  ];
  const stateInks = (surface: string) =>
    STATE_INKS.map(([key, base, need, tint]): [string, string] => [key, readableOn(base, surface, need, tint)]);
  const BLOCKS = new Set(['ghost', 'carcontrol', 'oxrules']);
  // the widgets whose title lies on a picture (what is under it is not known: white with a dark edge reads on any)
  const PICTURES = new Set(['carpicture', 'teampicture']);
  const readSeen = new WeakMap<HTMLElement, { title: HTMLElement | null; block: boolean; look: string }>();
  /** The title of a widget, and the state colours of a widget of the timing hardware, in a shade that reads on the background as it is drawn now.
   *  Looked at again only when the widget's look changes (its classes, marks and own style). A colour the theme gives that reads already stays. */
  function readable(el: HTMLElement | null | undefined, w: SF.FrameWidget = {}) {
    if (!el?.dataset || !el.style || !root.getComputedStyle || !el.querySelector) return;
    let was = readSeen.get(el);
    if (!was) {
      was = {
        title: el.querySelector(':scope > .lw-title') as HTMLElement | null,
        block: BLOCKS.has(root.Widgets?.layoutOfWidget?.(w) || ''),
        look: ''
      };
      readSeen.set(el, was);
    }
    const { title, block } = was;
    if (!title && !block) return;
    const picture = PICTURES.has(w.type || '') && !!el.querySelector(':scope > .lw-val img'),
      look = [el.className, el.style.cssText, JSON.stringify(el.dataset), title?.className, title?.textContent, picture, themeKey()].join(
        '|'
      );
    if (look === was.look) return;
    const layers: { color: string; image: string }[] = [];
    for (let n: HTMLElement | null = el; n && layers.length < 8; n = n.parentElement) {
      const s = root.getComputedStyle(n);
      layers.push({ color: s.backgroundColor, image: s.backgroundImage });
      if ((coloursIn(s.backgroundColor)[0]?.[3] ?? 0) >= 0.99) break;
    }
    const surface = surfaceOf(layers);
    if (surface && block) for (const [k, c] of stateInks(surface)) el.style.setProperty(k, c);
    if (title) {
      for (const k of ['color', 'opacity', 'text-shadow']) title.style.removeProperty(k);
      if (picture) {
        title.style.setProperty('color', '#fff', 'important');
        title.style.setProperty('opacity', '1');
        title.style.setProperty('text-shadow', '0 0 .12em #000,0 0 .3em #000,0 0 .6em rgba(0,0,0,.8)');
      } else if (surface && !hex(w.textColor)) {
        const s = root.getComputedStyle(title),
          ink = coloursIn(s.color)[0];
        if (ink) {
          ink[3] *= Number(s.opacity) || 1;
          // (its own colour as far as it goes: a quiet title stays quiet, only as dark or as light as it takes)
          const drawn = over(ink, surface),
            value = coloursIn(root.getComputedStyle(el.querySelector(':scope > .lw-val') || el).color)[0],
            shade = readableOn(drawn, surface, 3.2, 0, !value ? '' : luminance(hexOf(value)) > luminance(surface) ? '#ffffff' : '#000000');
          if (shade !== drawn) {
            title.style.setProperty('color', shade, 'important');
            title.style.setProperty('opacity', '1');
          }
        }
      }
    }
    was.look = [el.className, el.style.cssText, JSON.stringify(el.dataset), title?.className, title?.textContent, picture, themeKey()].join(
      '|'
    );
  }
  let paletteCache: Record<string, string> | null = null,
    paletteKey = '';
  const themeKey = () => {
    const el = root.document?.documentElement;
    return el ? (el.getAttribute?.('style') || '') + '|' + el.dataset?.theme + '|' + el.dataset?.tone : '';
  };
  function palette() {
    const doc = root.document;
    if (!doc?.documentElement || !root.getComputedStyle) return null;
    const el = doc.documentElement,
      key = (el.getAttribute?.('style') || '') + '|' + el.dataset?.theme + '|' + el.dataset?.tone;
    if (key !== paletteKey || !paletteCache) {
      const s = root.getComputedStyle(el);
      paletteCache = Object.fromEntries(
        ['panel', 'bg', 'ink', 'accent'].map(k => [
          k,
          hex(s.getPropertyValue('--' + k)) || { panel: '#222831', bg: '#171b21', ink: '#e8e6e1', accent: '#e5484d' }[k]
        ])
      ) as Record<string, string>;
      paletteKey = key;
    }
    return paletteCache;
  }
  // (a widget theme: the theme's surface and page instead of the app theme's, widgetthemes.ts)
  const themeTokens = (w: SF.FrameWidget, l: SF.FrameLayout) => root.WidgetThemes?.tokens?.(w, l) || null;
  function surfaceSamples(w: SF.FrameWidget, l: SF.FrameLayout, eventBg?: string) {
    const p0 = palette();
    if (!p0) return null;
    const T = themeTokens(w, l),
      p = T ? { ...p0, panel: hex(T.panelHex) || p0.panel, bg: hex(T.page) || p0.bg, accent: hex(T.accent) || p0.accent } : p0;
    const a = appearance(w, l),
      base = a.source === 'theme' ? p.panel : a.source === 'custom' ? a.baseColor : laneColour(w, l) || p.panel;
    let ends = [base, base];
    if (a.fill === 'gradient') {
      const seed = a.gradientSource === 'custom' ? a.gradientColor : a.gradientSource === 'lane' ? laneColour(w, l) || p.accent : p.accent;
      ends = [mixHex(seed, base, a.gradientOpacity / 100), base];
    }
    const event = a.highlights && a.highlightTarget === 'background' && safe(eventBg) !== baseColour(w, l) && hex(eventBg);
    if (event) ends = [event, event];
    const opacity = a.fill === 'none' && !event ? 0 : a.surfaceOpacity / 100;
    return Array.from({ length: 9 }, (_, i) => mixHex(mixHex(ends[0], ends[1], i / 8), p.bg, opacity));
  }
  function inkFor(w: SF.FrameWidget, l: SF.FrameLayout, eventBg: string | undefined) {
    const p = palette(),
      points = surfaceSamples(w, l, eventBg);
    if (!p || !points) return '';
    // a themed widget keeps its theme's text colour while it reads well on what is behind it
    const T = themeTokens(w, l),
      own = hex(T?.ink),
      a = appearance(w, l),
      themeSurface =
        a.source === 'theme' &&
        a.fill !== 'none' &&
        a.surfaceOpacity >= 50 &&
        !(a.highlights && a.highlightTarget === 'background' && eventBg);
    if (own && themeSurface && Math.min(...points.map(x => contrast(own, x))) >= 3) return 'var(--ink)';
    return [own || p.ink, '#101820', '#ffffff'].sort(
      (x, y) => Math.min(...points.map(p => contrast(y, p))) - Math.min(...points.map(p => contrast(x, p)))
    )[0];
  }
  const stateInkCache = new Map();
  function stateInk(w: SF.FrameWidget, l: SF.FrameLayout, colour: string) {
    const p = palette(),
      seed = hex(colour);
    if (!seed || !p) return safe(colour);
    const a = appearance(w, l),
      key = JSON.stringify([
        seed,
        p,
        themeTokens(w, l)?.panelHex,
        themeTokens(w, l)?.page,
        baseColour(w, l),
        a.fill,
        a.gradientSource,
        a.gradientColor,
        a.gradientOpacity,
        laneColour(w, l),
        a.surfaceOpacity
      ]);
    if (stateInkCache.has(key)) return stateInkCache.get(key);
    const points = surfaceSamples(w, l),
      score = (c: string) => Math.min(...points!.map(bg => contrast(c, bg)));
    let best = seed,
      bestScore = score(seed);
    // Preserve the hue, using the smallest light/dark adjustment that reads well.
    if (bestScore < 4.5)
      outer: for (let step = 1; step <= 40; step++)
        for (const end of ['#000000', '#ffffff']) {
          const c = mixHex(end, seed, step / 40),
            s = score(c);
          if (s > bestScore) {
            best = c;
            bestScore = s;
          }
          if (s >= 4.5) {
            best = c;
            break outer;
          }
        }
    if (stateInkCache.size >= 128) stateInkCache.clear();
    stateInkCache.set(key, best);
    return best;
  }
  function stateText(w: SF.FrameWidget, l: SF.FrameLayout, out: SF.FrameColours = {}) {
    const a = appearance(w, l);
    if (!a.highlights || a.highlightTarget === 'background') return '';
    // Background + contrast text is the renderer's event signal. A plain lane
    // swatch has no contrast text, so its lane colour is not a race warning.
    const colour = out.bg && out.color ? safe(out.bg) : w.type === 'clock' && w.opt?.flagColour !== false ? safe(out.color) : '';
    return colour ? stateInk(w, l, colour) : '';
  }
  // Applied to both editor and live DOM. No timing state is changed.
  function present(el: SF.FrameElement, w: SF.SizedFrameWidget, l: SF.FrameLayout, out: SF.FrameColours = {}, refit: unknown) {
    if (!el?.style?.setProperty || !el.style.removeProperty || !el.classList) return;
    root.WidgetFonts?.apply(el, w, l, refit);
    const enhanced = modern(w, l),
      type = !!w.typography,
      a = appearance(w, l),
      t = typography(w),
      scale = ((el._sfBox ? el._sfBox.width : el.getBoundingClientRect?.().width) || w.w) / (w.w || 1000);
    if (enhanced) {
      el.classList.add('ws-appearance');
      el.dataset.wsDepth = a.depth;
      Object.assign(el.style, modernStyle(out.bg || baseColour(w, l), w, 'var(--line)', l, 1000));
      el.style.setProperty('--wf', String(solidity(w, l)));
      if (a.depth === 'follow') el.style.removeProperty('--depth');
      else el.style.setProperty('--depth', String(Number(a.depth) / 100));
      el.style.boxShadow = a.depth === '0' || solidity(w, l) === 0 ? 'none' : '';
      const stripe = laneStripe(w, l, laneColour(w, l));
      el.classList.remove('lcstripe-top', 'lcstripe-side', 'lcstripe-right');
      if (stripe.cls) el.classList.add(stripe.cls.trim());
      el.style.setProperty('--lane-size', stripe.size || '0px');
      el.style.setProperty('--lane-stripe', stripe.color || 'transparent');
      el.style.borderRadius = corner(w, l, 1000);
      if (a.spacing !== 'legacy') {
        el.classList.add('ws-spacing');
        el.style.setProperty('--ws-padding', (a.spacing === 'compact' ? 12 : a.spacing === 'comfortable' ? 22 : a.padding) * scale + 'px');
      } else {
        el.classList.remove('ws-spacing');
        el.style.removeProperty('--ws-padding');
      }
    }
    if (enhanced || type) {
      if (t.textSource === 'custom' && hex(w.textColor)) el.style.color = hex(w.textColor);
      else if (a.highlights && out.color) el.style.color = out.color;
      else el.style.color = t.textSource === 'theme' ? 'var(--ink)' : enhanced ? inkFor(w, l, out.bg) : w.textColor || '';
    }
    // Follow flags is the clock's explicit text-colour choice, independent of surface highlights.
    if (w.type === 'clock' && w.opt?.flagColour !== false) el.style.color = out.color || 'var(--clock-green)';
    const stateColour = stateText(w, l, out);
    if (stateColour) {
      el.dataset.wsStateText = '';
      el.style.setProperty('--ws-state-ink', stateColour);
      el.style.color = stateColour;
      if (a.highlightTarget === 'text-border') {
        el.style.borderColor = stateColour;
        el.style.borderWidth = `max(1px, ${Math.max(1, a.borderWidth) / 10}cqw)`;
      }
    } else {
      delete el.dataset.wsStateText;
      el.style.removeProperty('--ws-state-ink');
    }
    const split = a.separatePadding,
      hadSplit = el.dataset.wdPadding !== undefined;
    el.toggleAttribute('data-wd-padding', split);
    for (const side of ['Top', 'Right', 'Bottom', 'Left'])
      el.style.setProperty('--wd-pad-' + side.toLowerCase(), (a as any)['padding' + side] * scale + 'px'); // any: dynamic key
    // Every adapter shares these bounds, including media, charts and clocks
    // whose SVG fitting does not pass through Frame.fit's text search.
    const content = el.querySelector(':scope > .lw-val');
    if (content && split) {
      for (const side of ['top', 'right', 'bottom', 'left']) content.style[side] = el.style.getPropertyValue('--wd-pad-' + side);
      Object.assign(content.style, { padding: '0px', width: 'auto', height: 'auto' });
    } else if (content && hadSplit) {
      for (const key of ['top', 'right', 'bottom', 'left', 'padding', 'width', 'height']) content.style.removeProperty(key);
    }
    const customGap = Object.hasOwn(w.appearance || {}, 'contentGap') || Object.hasOwn(l?.widgetAppearance || {}, 'contentGap');
    el.toggleAttribute('data-wd-gap', customGap);
    el.style.setProperty('--wd-gap', a.contentGap * scale + 'px');
    // Rules may change even when the displayed number does not. Restore the base first.
    if (w.designRules?.length && !enhanced) {
      Object.assign(el.style, style(out.bg || baseColour(w, l), w, 'var(--line)', l, 1000));
      if (!type) el.style.color = stateColour || out.color || root.Widgets?.colorsOf(w, l)?.color || w.textColor || 'var(--ink)';
      const stripe = laneStripe(w, l, laneColour(w, l));
      el.classList.remove('lcstripe-top', 'lcstripe-side', 'lcstripe-right');
      if (stripe.cls) el.classList.add(stripe.cls.trim());
      el.style.setProperty('--lane-stripe', stripe.color || 'transparent');
      el.style.setProperty('--lane-size', stripe.size || '0px');
    }
    root.WidgetDesign?.decorate(el, w, out, l);
    // (Neon glow of the border, widgetthemes.css: the border's own colour as it is painted now, also a race-state or design-rule colour;
    // a border that is off has no glow)
    const borderNow = el.style.borderColor;
    if (borderNow && borderNow !== 'transparent') el.style.setProperty('--wg-border', borderNow);
    else if (borderNow === 'transparent') el.style.setProperty('--wg-border', 'transparent');
    else el.style.removeProperty('--wg-border');
    if (!type) return;
    if (t.mode === 'auto' && root.Widgets?.def) el.style.fontSize = (root.Widgets.def(w.type)?.textSize || 30) / 10 + 'cqw';
    el.classList.add('ws-type');
    el.dataset.wsSizing = t.mode;
    el.dataset.wsLong = t.longText;
    el.toggleAttribute('data-ws-icon', Object.hasOwn(w.typography!, 'iconSize'));
    for (const [k, css] of Object.entries({ valueSize: 'value', supportSize: 'support', labelSize: 'label', iconSize: 'icon' }))
      el.style.setProperty(
        '--ws-' + css,
        Math.max(k === 'iconSize' ? 0 : k === 'valueSize' && t.mode === 'auto' ? t.minSize : 6, t[k] * scale) + 'px'
      );
    el.style.setProperty('--ws-align', w.valueAlign || 'center');
    const value = el.querySelector('.lw-val'),
      title = el.querySelector('.lw-title');
    if (title) title.style.fontSize = Math.max(6, t.titleSize * scale) + 'px';
    if (value && !el.classList.contains('aio-widget'))
      value.style.fontSize = t.mode === 'manual' ? Math.max(6, t.valueSize * scale) + 'px' : '';
    if (value && !value.children.length) {
      value.style.whiteSpace = t.longText === 'wrap' ? 'normal' : 'nowrap';
      value.style.overflowWrap = t.longText === 'wrap' ? 'anywhere' : '';
      value.style.textOverflow = t.longText === 'ellipsis' ? 'ellipsis' : '';
      value.style.display = t.longText === 'ellipsis' ? 'block' : '';
      value.style.alignContent = t.longText === 'ellipsis' ? 'center' : '';
    }
  }

  // Bounded search works for both a very large manual size and a tiny frame.
  // Always leave the tested lower bound applied; never rely on a CSS transform.
  function fitSize(min: number, max: number, apply: (size: number) => void, fits: () => boolean) {
    min = Math.max(1, min);
    max = Math.max(min, max);
    apply(min);
    if (!fits()) return { size: min, fits: false };
    apply(max);
    if (fits()) return { size: max, fits: true };
    let lo = min,
      hi = max;
    for (let i = 0; i < 12 && hi - lo > 0.1; i++) {
      const mid = (lo + hi) / 2;
      apply(mid);
      if (fits()) lo = mid;
      else hi = mid;
    }
    const size = Math.max(min, Math.floor(lo * 10) / 10);
    apply(size);
    if (fits()) return { size, fits: true };
    // (a hair smaller can fit worse, where a line breaks elsewhere: the size that was seen to fit)
    apply(lo);
    return { size: lo, fits: fits() };
  }
  // Range bounds catch centred overflow that scrollWidth alone misses. Keep this
  // shared by the editor, live canvases, row cells and Builder text components.
  function textFits(node: any, box = node, vertical = true) {
    // any: an element: its text nodes are walked (every one has a parent element)
    const b = box.getBoundingClientRect(),
      s = root.getComputedStyle(box),
      p = (k: string) => parseFloat(s[k]) || 0;
    const left = b.left + p('paddingLeft'),
      right = b.right - p('paddingRight'),
      top = b.top + p('paddingTop'),
      bottom = b.bottom - p('paddingBottom');
    if (right <= left || bottom <= top) return false;
    const walk = node.ownerDocument.createTreeWalker(node, 4);
    let n;
    while ((n = walk.nextNode())) {
      if (!n.textContent.trim() || !n.parentElement.getClientRects().length || n.parentElement.closest('svg')) continue;
      const range = node.ownerDocument.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects())
        if (r.left < left - 0.75 || r.right > right + 0.75 || (vertical && (r.top < top - 0.75 || r.bottom > bottom + 0.75))) return false;
    }
    return true;
  }
  function fitText(node: HTMLElement, { min = 11, max = 200, box = node, shrink = true, vertical = true } = {}) {
    if (!shrink) {
      node.style.fontSize = max + 'px';
      return textFits(node, box, vertical);
    }
    return fitSize(
      min,
      max,
      (n: number) => {
        node.style.fontSize = n + 'px';
      },
      () => textFits(node, box, vertical)
    ).fits;
  }
  // (SlotForge Grid 1.1.5) the widgets of the timing hardware and the ghost are blocks laid out in em: their text is as large as lets the whole
  // block fit its widget, names and all (a text size of the user's own stays). The size found holds while only figures change; it is checked
  // again (one look at the page, no new layout) and only made smaller when a longer figure needs it.
  const blockFits = new WeakMap<HTMLElement, { key: string; size: number }>();
  // how far a frame drawn as inset lines (Heritage's pin-stripe) reaches into the widget, in pixels; a glow or a stripe along one side is none
  const frameDepth = (shadow: unknown) =>
    Math.max(0, ...[...String(shadow ?? '').matchAll(/(?:^|[\s,)])0px 0px 0px (\d+(?:\.\d+)?)px inset/g)].map(m => Number(m[1])));
  function fitBlock(v: HTMLElement, w: SF.FrameWidget = {}) {
    if (!v?.style || !v.clientWidth || !v.clientHeight || !root.getComputedStyle || typography(w).mode !== 'auto') return;
    const rows =
        v.firstElementChild?.children.length && v.childElementCount === 1 ? ([...v.firstElementChild.children] as HTMLElement[]) : [],
      em = (n: Element) => parseFloat(root.getComputedStyle(n).fontSize) || 0,
      whole = () => {
        const b = v.getBoundingClientRect();
        return (
          textFits(v) &&
          ([...v.querySelectorAll('*')] as HTMLElement[]).every(n => {
            if (n.closest('svg')) return true;
            // (every box whole, not only its text: the last row with its own edge; an inline element has no box of its own)
            if (!n.clientWidth && !n.scrollWidth) return true;
            const r = n.getBoundingClientRect();
            return (
              r.top >= b.top - 1 &&
              r.bottom <= b.bottom + 1 &&
              n.scrollWidth <= n.clientWidth + 1 &&
              // (a tall font's letters reach out of their line: that is no overflow)
              n.scrollHeight <= n.clientHeight + Math.max(1, em(n) * 0.6)
            );
          })
        );
      };
    // (clear of the widget's lower edge, where a theme has its frame; a padding of the user's own stays)
    const own = v.parentElement?.matches?.('.ws-spacing,[data-wd-padding]'),
      frame = v.parentElement ? frameDepth(root.getComputedStyle(v.parentElement).boxShadow) : 0,
      gap = Math.max(3, Math.min(8, Math.round(v.clientWidth * 0.016)), frame && Math.ceil(frame) + 2) + 'px';
    if (!own && v.style.bottom !== gap) v.style.bottom = gap;
    const set = (px: number) => {
      const s = px + 'px';
      if (v.style.fontSize !== s) v.style.fontSize = s;
    };
    // (what an earlier fit left out)
    v.querySelector('.fit-more')?.remove();
    for (const n of rows) if (n.style.display === 'none') n.style.display = '';
    const key = [v.clientWidth, v.clientHeight, fontEpoch, v.className, (v.textContent || '').replace(/\d+/g, '0')].join('|'),
      was = blockFits.get(v);
    let max = Math.min(v.clientHeight * 0.65, v.clientWidth * 0.2);
    if (was?.key === key) {
      set(was.size);
      if (whole()) return;
      max = was.size;
    }
    const r = fitSize(4, max, set, whole);
    // (a hair smaller: a text that just fits ends in an ellipsis all the same)
    const size = Math.max(4, Math.floor(r.size * 9.8) / 10);
    set(size);
    blockFits.set(v, { key, size });
    // (more rows than the widget has room for, even in the smallest text: whole rows only, and how many more there are)
    if (!r.fits && rows.length > 2) {
      const list = v.firstElementChild as HTMLElement,
        note = list.ownerDocument.createElement('small');
      note.className = 'fit-more';
      list.appendChild(note);
      for (let k = rows.length - 1; k > 0 && !whole(); k--) {
        rows[k].style.display = 'none';
        note.textContent = `+${rows.length - k} more · enlarge the widget`;
      }
    }
  }
  function fitTitle(el: HTMLElement | null | undefined, w: SF.FrameWidget = {}) {
    const title = el?.querySelector?.(':scope > .lw-title');
    // Title is a bounded independent top row, including left-aligned titles.
    if (title) {
      // a title without a size of its own grows and shrinks with the height of its widget, so it stays in its corner, clear of a centred value
      if (!w.titleSize && !w.typography?.titleSize)
        title.style.fontSize = `max(9px, min(1.2cqw, ${((el!.clientHeight || 100) * 0.16).toFixed(1)}px))`;
      const edge = Math.max(4, Math.min(12, Math.round((el!.clientHeight || 100) * 0.08)));
      Object.assign(title.style, {
        left: edge + 'px',
        right: edge + 'px',
        top: Math.round(edge / 2) + 'px',
        lineHeight: '1.1',
        maxWidth: `calc(100% - ${edge * 2}px)`,
        transform: '',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap'
      });
    }
    // The title is a layer of its own: the value sits where it would without one. Only a widget that fills up with lines (a list, a chart) keeps its
    // title as the heading above them: over them it would cover the first one.
    const value = el?.querySelector?.(':scope > .lw-val') as HTMLElement | null;
    if (!value?.style) return;
    if (title && fillsUp(w, value) && title.offsetHeight) {
      value.style.top = headingRoom(title) + 'px';
      value.dataset.heading = '1';
    } else if (value.dataset?.heading) {
      // (only a top that was set here: the widget's own padding stays)
      value.style.top = '';
      delete value.dataset.heading;
    }
  }
  const TITLE_ROW = new Set([
    'leaderboard',
    'heatlist',
    'nextheat',
    'needsattention',
    'recentevents',
    'stints',
    'lastlap',
    'racechart',
    'aiosectortower',
    // (the cards made of cells fill the whole widget: allinone.ts)
    'aiolane',
    'aiotiming',
    'aiodriver',
    'aiopit',
    'aiostrategy',
    'aiosectors',
    'aiobestsectors',
    // (SlotForge Grid) the widgets of the timing hardware and the ghost: rows or blocks that fill the widget (fitBlock)
    'speedlimits',
    'throttles',
    'kersall',
    'ghostfield',
    'oxrules',
    'cufuel',
    'cuhold',
    'ghostcar',
    'ghostdelta',
    'speedlimit',
    'throttle',
    'kers',
    'oxpush',
    'oxcar',
    'raceextra',
    'cubox',
    'cujump'
  ]);
  // (the Lap Times List with one lap is a value, not a list)
  // (a widget made in the Widget Studio and a plugin's widget are laid out in blocks from the top: those keep the heading too)
  const fillsUp = (w: SF.FrameWidget, v: HTMLElement) =>
    !!w.opt?.composition || w.type === 'pluginlane' || w.type === 'pluginrace'
      ? true
      : TITLE_ROW.has(w.type || '') && (w.type !== 'lastlap' || !!v.querySelector(':scope > .ll'));
  const headingRoom = (title: HTMLElement) => Math.round(title.offsetTop + title.offsetHeight + 4);
  // A line of text has room above and below its figures, and not the same in every font: the figures themselves go on the middle line of the widget.
  // Measured on a 0, once per font, so the values of one row of lanes keep one baseline whatever their letters are.
  const inkShift = new Map<string, number>(); // (font: how far to move, as a share of the text size)
  let inkCanvas: CanvasRenderingContext2D | null | undefined;
  function centreInk(v: HTMLElement, cs: CSSStyleDeclaration) {
    const font = `${cs.fontStyle} ${cs.fontWeight} 100px ${cs.fontFamily}`,
      key = fontEpoch + font;
    let share = inkShift.get(key);
    if (share === undefined) {
      share = 0;
      try {
        if (inkCanvas === undefined) inkCanvas = v.ownerDocument.createElement('canvas').getContext('2d');
        if (inkCanvas) {
          inkCanvas.font = font;
          const m = inkCanvas.measureText('0'),
            off = (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent)) / 200;
          if (Number.isFinite(off)) share = Math.max(-0.2, Math.min(0.2, -off));
        }
      } catch {
        /* no canvas: as the font has it */
      }
      inkShift.set(key, share);
    }
    // (only a value that is centred from top to bottom)
    if (cs.display === 'flex' ? cs.alignItems !== 'center' : cs.alignContent !== 'center') return;
    const px = share * (parseFloat(v.style.fontSize) || parseFloat(cs.fontSize) || 0);
    if (Math.abs(px) >= 0.5) v.style.transform = `translateY(${px.toFixed(1)}px)`;
  }
  const fitCache = new WeakMap();
  // (performance review) the classic leaderboard table: its size is fitted again only when what decides it changes (the box, the type size, the
  // longest text of each column, the rows). A new lap redraws the table, but its columns rarely get longer, so the measuring that found the
  // same size again is skipped
  const tableFits = new WeakMap<HTMLElement, { key: string; size: string; ok: boolean }>();
  const tableShape = (table: HTMLTableElement) => {
    const longest: number[] = [];
    for (const row of Array.from(table.rows))
      for (let c = 0; c < row.cells.length; c++) longest[c] = Math.max(longest[c] || 0, (row.cells[c].textContent || '').length);
    return table.rows.length + ':' + longest.join(',');
  };
  // (the same for the board drawn as rows of cells, widgetcards.ts: its columns and rows, and its texts with every digit as a 0)
  const boardShape = (box: HTMLElement) =>
    (box.firstElementChild?.getAttribute('style') || '') +
    '|' +
    (box.textContent || '').replace(/\d/g, '0') +
    '|' +
    (box.dataset.notitle || '');
  // (speed, 39 cars) the last fit of a classic table still holds: the same table class, the same rows and longest text in each column, the
  // same fonts. LiveCanvas then skips the fit after a lap only changed texts (the box, the title and the size stay; a resize or a font that
  // loaded fits again): the fit's reads made the browser lay out the page again on every update, about 1.8 ms a table at 39 cars
  function tableHolds(
    v: { _sfTableFit?: { epoch: number; cls: string; shape: string } | null; firstElementChild?: Element | null } | null
  ) {
    const f = v?._sfTableFit,
      t = v?.firstElementChild as HTMLTableElement | null | undefined;
    if (f && f.cls === 'board') return f.epoch === fontEpoch && t?.dataset?.aio === 'leaderboard' && boardShape(t) === f.shape;
    return !!(f && t && t.tagName === 'TABLE' && f.epoch === fontEpoch && t.className === f.cls && tableShape(t) === f.shape);
  }
  let fontEpoch = 0;
  root.document?.fonts?.addEventListener('loadingdone', () => {
    fontEpoch++;
  });
  // (from SlotForge Timing) does this font draw every digit equally wide? Then a card made of cells (allinone.ts) whose times only change
  // digits keeps its fitted size. Measured once per font (and again when a font has loaded); proportional figures say no.
  const digitWidths = new Map<string, boolean>();
  let digitCanvas: CanvasRenderingContext2D | null | undefined;
  function equalDigits(cs: CSSStyleDeclaration) {
    if (/proportional-nums/.test(cs.fontVariantNumeric || '') || /["']pnum["'](?!\s*(?:0|off))/.test(cs.fontFeatureSettings || ''))
      return false;
    if (/tabular-nums/.test(cs.fontVariantNumeric || '')) return true;
    const font = `${cs.fontStyle || 'normal'} ${cs.fontWeight || '400'} 100px ${cs.fontFamily}`,
      key = font + '|' + fontEpoch;
    let same = digitWidths.get(key);
    if (same === undefined) {
      if (digitCanvas === undefined) digitCanvas = root.document?.createElement?.('canvas')?.getContext?.('2d') || null;
      if (!digitCanvas) return false;
      digitCanvas.font = font;
      const zero = digitCanvas.measureText('0').width;
      same = zero > 0 && [...'123456789'].every(d => Math.abs(digitCanvas!.measureText(d).width - zero) < 0.01);
      digitWidths.set(key, same);
    }
    return same;
  }
  function fit(el: SF.FrameElement, w: SF.FrameWidget = {}) {
    if (!el?.querySelector || !root.getComputedStyle || !el.getBoundingClientRect) return false;
    const v = el.querySelector(':scope > .lw-val');
    if (v) {
      v._sfDigitsFit = null; // (set again below when this fit holds while only digits change)
      v._sfTableFit = null; // (and when it holds while only a classic table's texts change)
    }
    // (2.4.0) the editor measures all its widgets before it fits any (el._sfBox): reading a size after the last widget's fit made the browser lay out again
    const box = el._sfBox || { width: el.getBoundingClientRect().width, cw: el.clientWidth, ch: el.clientHeight };
    if (!v || !box.cw || !box.ch) return false;
    const t = typography(w),
      scale = box.width / (w.w || box.cw);
    const rowHeader = el.classList.contains('rcell') && el.parentElement?.classList.contains('rrow-head');
    const rowSize = el.classList.contains('rcell') && Number.isFinite(w.rowTextSize) ? Math.max(1, w.rowTextSize!) : null;
    // Row headers already scale with their saved design. A widget-size floor
    // must not enlarge them again inside a proportionally reduced header cell.
    const valueMin = rowHeader
        ? 1
        : rowSize !== null
          ? Math.min(6, rowSize)
          : t.mode === 'manual'
            ? Math.max(6, Math.min(t.minSize, t.valueSize * scale))
            : t.minSize,
      supportMin = rowSize !== null ? Math.min(6, rowSize) : t.mode === 'manual' ? 6 : Math.min(11, t.minSize);
    // A previous small-frame warning must not hide text from the next fit measurement.
    el.classList.remove('wf-crowded');
    v.style.transform = '';
    v.style.transformOrigin = '';
    fitTitle(el, w);
    const kind = w.layoutKind || root.Widgets?.layoutOfWidget(w) || 'text';
    const simple = !v.children.length,
      list = kind === 'list' && v.querySelector(':scope > .ll'),
      stock = kind === 'stock' && v.querySelector(':scope > .twav'),
      strategy = kind === 'strategy' && v.querySelector(':scope > .strategy-widget'),
      composition = kind === 'composition' && v.querySelector(':scope > .wc-root');
    const pitcontrol = kind === 'pitcontrol',
      gauge = kind === 'gauge',
      aio = kind === 'aio',
      richText = kind === 'text' || kind === 'flow' || pitcontrol;
    const rows = kind === 'rows',
      handled = simple || richText || list || stock || strategy || composition || gauge || aio || rows;
    if (!handled) return false;
    // Explicit spacing wins. Otherwise use a modest screen-pixel safety margin.
    const pad = el.classList.contains('rcell')
      ? Math.min(2, el.clientHeight * 0.1, el.clientWidth * 0.06)
      : el.classList.contains('ws-spacing')
        ? parseFloat(el.style.getPropertyValue('--ws-padding')) || 0
        : Math.min(10, el.clientWidth * 0.06, el.clientHeight * 0.06);
    el.classList.add('wf-fitted');
    Object.assign(v.style, {
      left: pad + 'px',
      right: pad + 'px',
      bottom: pad + 'px',
      top: pad + 'px',
      padding: '0px',
      width: 'auto',
      height: 'auto'
    });
    if (el.hasAttribute?.('data-wd-padding'))
      for (const side of ['top', 'right', 'bottom', 'left']) v.style[side] = el.style.getPropertyValue('--wd-pad-' + side);
    if (fillsUp(w, v)) {
      const title = el.querySelector(':scope > .lw-title') as HTMLElement | null;
      if (title && title.offsetHeight) v.style.top = Math.max(parseFloat(v.style.top) || 0, headingRoom(title)) + 'px';
    }
    const fuelGauge = v.querySelector(':scope > .fuel-gauge');
    if (fuelGauge) {
      const compact = v.clientHeight < 68 || (fuelGauge.classList.contains('fg-vertical') && v.clientWidth < 90);
      fuelGauge.classList.toggle('fg-compact', compact);
      const detail = fuelGauge.querySelector('.fg-detail');
      if (detail) detail.hidden = compact && !fuelGauge.hasAttribute('data-fuel-placement');
    }
    let ok = true;
    if (rows) {
      const table = v.querySelector(':scope > .lb');
      if (table) {
        // Keep the chosen type size when it fits; shrink the complete classic
        // table together so column spacing and flag proportions stay intact.
        const max = parseFloat(root.getComputedStyle(v).fontSize) || t.valueSize;
        const fits = () => textFits(table, v) && table.scrollWidth <= v.clientWidth + 1 && table.scrollHeight <= v.clientHeight + 1;
        const shape = tableShape(table),
          tkey = [box.cw, box.ch, max, t.minSize, t.mode, t.shrink, fontEpoch, table.className, shape].join('|'),
          was = tableFits.get(v);
        if (was && was.key === tkey) {
          v.style.fontSize = was.size;
          ok = was.ok;
        } else {
          ok = fits();
          if (!ok && (t.mode === 'auto' || t.shrink))
            ok = fitSize(
              Math.min(max, t.minSize / 0.8),
              max,
              (size: number) => {
                v.style.fontSize = size + 'px';
              },
              fits
            ).fits;
          tableFits.set(v, { key: tkey, size: v.style.fontSize, ok });
        }
        v._sfTableFit = { epoch: fontEpoch, cls: table.className, shape };
      } else root.Rows?.fitText(v);
    } else if (composition) {
      root.WidgetCompose?.fit(el, w);
      ok = !el.classList.contains('wc-crowded');
    } else if (aio) {
      ok = root.AllInOne?.fit(v, w, { scale, valueMin, supportMin, t }) !== false;
      const board = v.querySelector(':scope > .aio-box[data-aio=leaderboard]') as HTMLElement | null,
        figure = board?.querySelector('.aio-lb-v');
      // (in a font whose digits are equally wide only: else a new time may be wider)
      if (board && figure && equalDigits(root.getComputedStyle(figure)))
        v._sfTableFit = { epoch: fontEpoch, cls: 'board', shape: boardShape(board) };
    } else if (simple || richText || list || stock || strategy) {
      const numeric = /^[\d\s+−—:.,%×/-]+$/.test(v.textContent);
      // (a short phrase in a wide widget reads as one line: "14 laps to go"; a choice of the widget's own wins)
      const phrase =
        simple &&
        !numeric &&
        t.mode !== 'manual' &&
        !w.typography?.longText &&
        v.textContent.length <= 28 &&
        v.clientWidth > v.clientHeight * 1.8;
      v.style.whiteSpace = !rowHeader && !phrase && (simple || richText) && t.longText === 'wrap' && !numeric ? 'normal' : 'nowrap';
      v.style.overflowWrap = 'normal';
      let initial = t.mode === 'manual' ? (rowSize ?? t.valueSize * scale) : Math.min(512, Math.max(v.clientWidth, v.clientHeight));
      if (pitcontrol && t.mode !== 'manual') initial = Math.min(initial, 24);
      // Fit the whole grid uniformly, including lap numbers and column gaps.
      if (list) {
        if (t.mode === 'manual') initial = Math.max(valueMin, rowSize ?? t.valueSize * scale) / 0.8;
        list.style.maxWidth = 'none';
        list.style.flexShrink = '0';
        list.style.setProperty('--ll-space', scale + 'px');
        list.style.setProperty(
          '--lap-number-ch',
          String(Math.max(1, ...[...list.querySelectorAll('.lln')].map(n => n.textContent.trim().length)))
        );
      }
      if (stock) {
        // Tyre pictures are flexible; stock counts keep their readable size.
        // As large as the widget allows: in as many rows as give the largest tyres.
        const icons = [...stock.querySelectorAll('.twav-c')],
          lines = stock.querySelector('.twav-list') ? [icons.length || 1] : [1, 2, 3],
          sizeIn = (r: number) =>
            Math.min(
              (v.clientHeight / r) * 0.52,
              (v.clientWidth / Math.max(1, Math.ceil(icons.length / r))) * (lines.length > 1 ? 0.8 : 0.3)
            ),
          size = Math.max(8, ...lines.map(sizeIn));
        icons.forEach(n => {
          n.style.width = size + 'px';
          n.style.height = size + 'px';
        });
        const gap = Math.max(3, size * 0.14) + 'px';
        stock.style.gap = gap;
        stock.querySelectorAll('.twav-row2,.twav-row').forEach((n: HTMLElement) => (n.style.gap = gap));
        stock
          .querySelectorAll('.twav-row2')
          .forEach((n: HTMLElement) => Object.assign(n.style, { flexWrap: 'wrap', justifyContent: 'center' }));
        stock.querySelectorAll('.twav-team,.twav-next').forEach((n: HTMLElement) => (n.style.fontSize = Math.max(9, size * 0.2) + 'px'));
        if (t.mode === 'auto') initial = Math.min(initial, Math.max(t.minSize, size * 0.5));
      }
      const min = list
        ? valueMin / 0.8
        : strategy
          ? Math.max(valueMin, supportMin / 0.48)
          : pitcontrol
            ? Math.max(valueMin, supportMin)
            : valueMin;
      const computed = root.getComputedStyle(v),
        tabular = /^(?:"?SF (?:Inter|Roboto Mono|Barlow Condensed)|"?Segoe UI)/.test(computed.fontFamily) || equalDigits(computed);
      // (2.4.0 review, speed) plain text in a font with equal-width digits: the same fit holds while only digits change (read by LiveCanvas)
      v._sfDigitsFit = simple && tabular ? fontEpoch : null;
      const key = JSON.stringify([
        v.clientWidth,
        v.clientHeight,
        initial,
        min,
        t.mode,
        t.shrink,
        t.longText,
        w.numberFormat,
        tabular ? v.textContent.replace(/\d/g, '0') : v.textContent,
        w.opt,
        w.fonts,
        el.style.getPropertyValue('--wf-support-font'),
        computed.fontFamily,
        computed.fontWeight,
        computed.fontStyle,
        computed.letterSpacing,
        fontEpoch,
        v.querySelector(':scope > .plugin-view')?.innerHTML,
        pitcontrol ? [...v.querySelectorAll('.pcw-row')].filter(n => !n.hidden).length : null
      ]);
      const cached = fitCache.get(v);
      if (simple && t.longText === 'ellipsis' && !numeric) {
        // Shortening a description is an explicit user choice, not a fitting failure.
        v.style.fontSize = Math.max(min, Math.min(initial, v.clientHeight * 0.68)) + 'px';
        Object.assign(v.style, { display: 'block', alignContent: 'center', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
        ok = v.clientHeight >= min * 1.35;
      } else if (cached?.key === key) {
        v.style.fontSize = cached.size;
        ok = cached.ok;
        if (cached.wrap) v.style.whiteSpace = 'normal';
      } else {
        let wrap = false;
        if (v.querySelector(':scope > .plugin-view')) {
          // A metric must fit its own column, not merely the outer widget.
          const fits = () => textFits(v) && [...v.querySelectorAll('.pd-metric>span')].every(n => textFits(n, n.parentElement, false));
          if (t.mode === 'auto' || t.shrink)
            ok = fitSize(
              min,
              initial,
              (size: number) => {
                v.style.fontSize = size + 'px';
              },
              fits
            ).fits;
          else {
            v.style.fontSize = initial + 'px';
            ok = fits();
          }
        } else if (pitcontrol) {
          // Include row padding/backgrounds; glyphs fitting alone can still clip the last card.
          const fits = () =>
            textFits(v) && v.querySelector('.pcw').getBoundingClientRect().bottom <= v.getBoundingClientRect().bottom + 0.75;
          if (t.mode === 'auto' || t.shrink)
            ok = fitSize(
              min,
              initial,
              (size: number) => {
                v.style.fontSize = size + 'px';
              },
              fits
            ).fits;
          else {
            v.style.fontSize = initial + 'px';
            ok = fits();
          }
        } else ok = fitText(v, { min, max: initial, shrink: t.mode === 'auto' || t.shrink });
        // (a long name does not fit on one line at a readable size: on two, as before)
        if (!ok && phrase && t.longText === 'wrap') {
          wrap = true;
          v.style.whiteSpace = 'normal';
          ok = fitText(v, { min, max: initial, shrink: t.mode === 'auto' || t.shrink });
        }
        fitCache.set(v, { key, size: v.style.fontSize, ok, wrap });
      }
      if (simple) centreInk(v, computed);
    } else {
      if (gauge && t.mode === 'auto') {
        const hasPicture = !!v.querySelector('.twbox2,.psbox-gauge');
        const compactFuel = fuelGauge?.classList.contains('fg-compact') && !fuelGauge.classList.contains('fg-vertical');
        const placement = fuelGauge?.dataset.fuelPlacement;
        v.style.fontSize =
          Math.max(
            valueMin,
            Math.min(
              v.clientHeight *
                (placement === 'above' ? 0.25 : placement === 'overlay' ? 0.35 : compactFuel ? 0.65 : hasPicture ? 0.2 : 0.35),
              v.clientWidth * 0.18
            )
          ) + 'px';
      }
      const selector =
        '.twlf,.twgr,.twnm,.twpct,.twtemp,.twvalue,.twn>small,.twbar-details,.ftxt,.fnum,.fg-value,.fg-detail,.fg-warning,.tg-name,.pspill>span,.pssmall,.psp,.psbox>small,.psw>b,.psw>small';
      const targets = [...v.querySelectorAll(selector)].filter(n => !n.hidden && root.getComputedStyle(n).display !== 'none');
      targets.forEach(n => {
        n.style.removeProperty('font-size');
        n.style.lineHeight = fuelGauge ? '1.5' : '1.35';
      });
      // Text can fit while flex/grid has squeezed the quantity bar out of view.
      const layoutFits = () => {
        if (!textFits(v)) return false;
        if (!fuelGauge) return true;
        const b = v.getBoundingClientRect(),
          meter = fuelGauge.querySelector('.fg-meter'),
          m = meter.getBoundingClientRect(),
          values = meter.querySelector('.fg-values');
        return (
          m.width >= 6 &&
          m.height >= 6 &&
          m.left >= b.left - 0.75 &&
          m.right <= b.right + 0.75 &&
          m.top >= b.top - 0.75 &&
          m.bottom <= b.bottom + 0.75 &&
          (!values || textFits(values, meter))
        );
      };
      const mediaFloor = Math.min(40, v.clientHeight * 0.25);
      if (gauge) {
        const media = v.querySelector('.twbox2,.psbox-gauge');
        if (media) {
          const rows = [...media.children].filter(n => !n.matches('svg,.twpic,.twringw,.psgauge')).length;
          media.style.gridTemplateRows = `minmax(${mediaFloor}px,1fr)${' auto'.repeat(rows)}`;
          media.style.height = '100%';
        }
      }
      for (const n of targets) {
        const primary = n.matches('.psp,.twpct,.twvalue,.psw>b,.fnum,.fg-value'),
          min = primary ? valueMin : supportMin;
        const max = Math.max(min, parseFloat(root.getComputedStyle(n).fontSize) || min);
        // A local box constrains each label, then the final check covers siblings.
        ok = fitText(n, { min, max, box: n, shrink: t.mode === 'auto' || t.shrink, vertical: false }) && ok;
      }
      if (!layoutFits() && (t.mode === 'auto' || t.shrink)) {
        const sizes = targets.map(n => parseFloat(root.getComputedStyle(n).fontSize));
        fitSize(
          1,
          100,
          (p: number) =>
            targets.forEach((n, i) => {
              const min = n.matches('.psp,.twpct,.twvalue,.psw>b,.fnum,.fg-value') ? valueMin : supportMin;
              n.style.fontSize = Math.max(min, (sizes[i] * p) / 100) + 'px';
            }),
          layoutFits
        );
      }
      if (gauge) {
        const media = v.querySelector('.twbox2,.psbox-gauge');
        if (media) {
          const rows = [...media.children].filter(n => !n.matches('svg,.twpic,.twringw,.psgauge')),
            gap = parseFloat(root.getComputedStyle(media).rowGap) || 0;
          const room = Math.max(0, v.clientHeight - rows.reduce((n, x) => n + x.getBoundingClientRect().height, 0) - gap * rows.length);
          const preferred = Object.hasOwn(w.typography || {}, 'iconSize')
            ? t.iconSize * scale
            : (v.clientHeight * (Number(w.opt?.[w.type === 'pace' ? 'gaugeScale' : 'pictureScale']) || 55)) / 100;
          media.style.gridTemplateRows = `minmax(0, ${Math.max(Math.min(mediaFloor, preferred), Math.min(room, preferred))}px)${' auto'.repeat(rows.length)}`;
        }
      }
      // The final supporting-text layout can change the bar's available width.
      // Recheck its own clipping box, not only the outer widget boundary.
      for (const n of v.querySelectorAll('.ftxt'))
        ok =
          fitText(n, {
            min: supportMin,
            max: parseFloat(root.getComputedStyle(n).fontSize) || supportMin,
            box: n,
            shrink: t.mode === 'auto' || t.shrink
          }) && ok;
      ok = layoutFits() && (fuelGauge ? targets.every(n => textFits(n, n, false)) : ok);
      // (a theme's own fuel bar is sized by its widget, so it always fits: it is too small when its figure cannot be read)
      const own = v.querySelector(':scope > .fz > .fz-pct,:scope > .fz > .fz-top > .fz-pct');
      if (own) ok = ok && parseFloat(root.getComputedStyle(own).fontSize) >= supportMin;
    }
    el.classList.toggle('wf-crowded', !ok);
    el.dataset.fitStatus = ok ? 'fits' : 'too-small';
    return true;
  }

  const api = {
    fitTitle,
    timingColours,
    TIMING_KEYS,
    LANE_STYLES,
    ownLaneStyle,
    layoutLaneStyle,
    laneStyle,
    laneStripe,
    mode,
    shade,
    colorOf,
    widthOf,
    hex,
    solidity,
    COLOR_START,
    transparency,
    ownTransparency,
    layoutTransparency,
    pickLayout,
    shadeOf,
    style,
    css,
    cornerPct,
    corner,
    DEFAULT_SHADE,
    MODES,
    cleanAppearance,
    modern,
    appearance,
    laneColour,
    baseColour,
    typography,
    present,
    fit,
    fontEpoch: () => fontEpoch,
    tableHolds,
    fitSize,
    fitText,
    fitBlock,
    readable,
    frameDepth,
    surfaceOf,
    readableOn,
    stateInks,
    contrast,
    textFits,
    equalDigits,
    inkFor,
    stateText,
    themeKey,
    APP_CHOICES,
    APP_NUMBERS,
    TYPE_NUMBERS
  };
  root.Frame = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Frame: typeof FrameLib;
