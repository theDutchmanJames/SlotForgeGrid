// Presentation controls only. Racing data, lane bindings and what a widget shows are never copied.
const WidgetSettings = (() => {
  const esc = (v: string | number) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const labels = {
    solid: 'Solid',
    gradient: 'Gradient',
    none: 'None',
    theme: 'Theme',
    lane: 'Car colour',
    custom: 'Custom',
    shade: 'Shade of background',
    subtle: 'Subtle',
    medium: 'Medium',
    strong: 'Strong',
    top: 'Top',
    left: 'Left',
    right: 'Right',
    follow: 'Follow app',
    0: 'Flat',
    35: 'Soft lift',
    55: 'Medium',
    75: 'Thick card',
    legacy: 'Original spacing',
    compact: 'Compact',
    comfortable: 'Comfortable',
    auto: 'Automatic',
    manual: 'Manual',
    wrap: 'Wrap',
    fit: 'Fit on one line',
    ellipsis: 'Shorten with …'
  };
  const directions = [
    [135, '↘ Top left → bottom right'],
    [180, '↓ Top → bottom'],
    [225, '↙ Top right → bottom left'],
    [270, '← Right → left'],
    [315, '↖ Bottom right → top left'],
    [0, '↑ Bottom → top'],
    [45, '↗ Bottom left → top right'],
    [90, '→ Left → right']
  ];
  const resetKeys = {
    'lap-highlights': [
      'lapEnabled',
      'lapAppearance',
      'lapSource',
      'lapKeepRecords',
      'lapIntensity',
      'lapDuration',
      'lapColor',
      'lapPbColor',
      'lapRecordColor'
    ],
    background: [
      'fill',
      'source',
      'baseColor',
      'gradientSource',
      'gradientColor',
      'gradientOpacity',
      'strength',
      'angle',
      'surfaceOpacity'
    ],
    'timing-colours': ['tcSource', 'tcBestColor', 'tcPbColor', 'tcSlowColor', 'tcNoneColor'],
    border: ['border', 'borderColor', 'borderShade', 'borderWidth', 'borderOpacity'],
    accent: ['accent', 'accentColor', 'accentShade', 'edge', 'accentWidth', 'accentOpacity']
  };
  const icon = (name: string) => (typeof Icons !== 'undefined' ? Icons.svg(name, { size: 17 }) : '');
  const folderIcons = {
    arrange: 'move',
    place: 'move',
    opts: 'lines',
    title: 'text',
    text: 'alignleft',
    frame: 'custom',
    advanced: 'layers',
    status: 'flag',
    effects: 'bolt',
    more: 'more'
  };
  const folderHeading = (name: string, label: string) =>
    icon((folderIcons as Record<string, string>)[name] || 'sliders') + `<span>${esc(label)}</span>`;
  function section(name: string, label: string, body: string, iconName = 'sliders', footer = '') {
    return body.trim()
      ? `<section class="ws-section" data-ws-group="${name}" aria-label="${esc(label)}"><h4>${icon(iconName)}<span>${esc(label)}</span></h4><div class="ws-fields">${body}</div>${footer}</section>`
      : '';
  }
  // Removing a group only clears its new overrides. Original widget fields and
  // layout defaults stay intact, as do every other appearance group and content.
  function resetGroup(w: SF.FrameWidget, name: string) {
    if (name === 'lap-highlights' && w.opt) {
      delete w.opt.pbColor;
      delete w.opt.recordColor;
    }
    if (!Object.hasOwn(resetKeys, name) || !w.appearance) return;
    const next = { ...w.appearance };
    for (const key of (resetKeys as Record<string, string[]>)[name]) delete (next as Record<string, unknown>)[key];
    if (Object.keys(next).length) w.appearance = next;
    else delete w.appearance;
  }
  // The controls of the shared settings: ap for `appearance`, ty for `typography`. a and t are the values in force. bare: one line each, for the
  // subfolders of the Layout Editor (widgetpanel.ts)
  function tools(
    w: any, // any: a widget, or the draft of a layout's defaults
    layout: Partial<SF.WidgetLayout> & SF.WidgetFontLayout,
    selection = [w],
    a: any = typeof LapHighlights !== 'undefined' ? LapHighlights.settings(w, layout) : Frame.appearance(w, layout), // any: read by key
    t: any = Frame.typography(w), // any: read by key
    bare = false
  ) {
    const control = (scope: string, key: string, label: string, choices?: string[] | string[][] | null, hint = '') => {
      const source = scope === 'appearance' ? a : t,
        values = selection.map(x => (scope === 'appearance' ? Frame.appearance(x, layout) : Frame.typography(x))[key]),
        mixed = values.some(v => v !== values[0]),
        v = source[key],
        data = `data-ws="${scope}" data-key="${key}"`;
      let field;
      if (choices)
        field = `<select ${data}>${mixed ? '<option value="" disabled selected>Different values</option>' : ''}${choices
          .map((item: string | string[]) => {
            const [value, name] = Array.isArray(item) ? item : [item, (labels as Record<string, string>)[item] || item];
            return `<option value="${esc(value)}"${!mixed && String(value) === String(v) ? ' selected' : ''}>${esc(name)}</option>`;
          })
          .join('')}</select>`;
      else if (bare && scope === 'appearance' && key.endsWith('Opacity'))
        field = `<output>${mixed ? '–' : v + '%'}</output><input type="range" ${data} min="0" max="100" step="5" value="${v}">`;
      else if (typeof v === 'boolean') field = `<input type="checkbox" ${data} ${v ? 'checked' : ''}>`;
      else if (key.endsWith('Color')) field = `<input type="color" ${data} value="${esc(v)}">`;
      else if (['lapIntensity', 'lapDuration'].includes(key)) {
        const [min, max, step] = (Frame.APP_NUMBERS as Record<string, number[]>)[key];
        field = `<output>${v}${key === 'lapDuration' ? ' ms' : '%'}</output><input type="range" ${data} min="${min}" max="${max}" step="${step}" value="${v}">`;
      } else {
        const [min, max, step = 1] = ((scope === 'appearance' ? Frame.APP_NUMBERS : Frame.TYPE_NUMBERS) as Record<string, number[]>)[key];
        field = `<input type="number" ${data} min="${min}" max="${max}" step="${step}" value="${mixed || v == null ? '' : esc(v)}" placeholder="${mixed ? (bare ? 'differ' : 'Different values') : bare ? 'auto' : 'Original'}">`;
      }
      const compact =
        [
          'fill',
          'source',
          'strength',
          'angle',
          'borderShade',
          'borderWidth',
          'edge',
          'accentWidth',
          'valueSize',
          'supportSize',
          'labelSize',
          'depth',
          'radiusPixels'
        ].includes(key) && !hint;
      if (bare)
        // (2026-12, the subfolders: one line each; Back to standard is per subfolder; a control without a name is a choice over the full width)
        return `<label class="ws-control ws-line${label ? '' : ' ws-bare'}"${hint ? ` title="${esc(hint)}"` : ''}><span>${esc(label)}</span>${field}</label>`;
      return `<label class="ws-control${compact ? ' ws-compact' : ''}"><span>${esc(label)}</span>${field}${hint ? `<small>${esc(hint)}</small>` : ''}</label>${scope === 'appearance' && !Object.values(resetKeys).some(keys => keys.includes(key)) && selection.some(x => Object.hasOwn(x.appearance || {}, key)) ? `<button class="btn ws-inherit" data-ws-action="inherit" data-key="${key}">Use layout / original</button>` : ''}${key === 'iconSize' && selection.some(x => Object.hasOwn(x.typography || {}, key)) ? '<button class="btn ws-inherit" data-ws-action="icon-reset">Use original picture sizing</button>' : ''}`;
    };
    const ap = (k: string, label: string, choices?: string[] | string[][] | null, hint?: string) =>
        control('appearance', k, label, choices, hint),
      ty = (k: string, label: string, choices?: string[] | string[][] | null, hint?: string) =>
        control('typography', k, label, choices, hint);
    return { ap, ty, a, t };
  }
  function panel(
    w: any, // any: a widget, or the editor's draft of a layout's defaults (editor.ts), which WidgetDesign.panels reads as a widget
    layout: Partial<SF.WidgetLayout> & SF.WidgetFontLayout,
    selection = [w],
    { defaults = false } = {}
  ) {
    const design: { format?: string; styles?: string; rules?: string } =
      typeof WidgetDesign !== 'undefined' ? WidgetDesign.panels(w, layout) : {};
    const a = typeof LapHighlights !== 'undefined' ? LapHighlights.settings(w, layout) : Frame.appearance(w, layout),
      t = Frame.typography(w);
    const composite = /^aio/.test(w.type),
      picture = composite || ['pace', 'tyrelife', 'avatar', 'carpicture', 'teampicture', 'image'].includes(w.type),
      special = ['racechart', 'leaderboard'].includes(w.type);
    const { ap, ty } = tools(w, layout, selection, a, t);
    const colours = (key: string, label: string) =>
      ap(key, label, (Frame.APP_CHOICES as Record<string, string[]>)[key]) +
      (a[key] === 'custom'
        ? ap(key + 'Color', 'Custom colour')
        : a[key] === 'shade'
          ? ap(key + 'Shade', 'Shade (%)', null, 'Negative darkens; positive lightens.')
          : '') +
      (a[key] !== 'none' ? ap(key + 'Width', 'Thickness (layout units)') : '');
    const reset = (name: string) =>
      `<button type="button" class="btn ws-group-reset" data-ws-action="reset-group" data-group="${name}"${selection.some(x => (resetKeys as Record<string, string[]>)[name].some((k: string) => Object.hasOwn(x.appearance || {}, k)) || (name === 'lap-highlights' && (x.opt?.pbColor || x.opt?.recordColor))) ? '' : ' disabled'}>Use ${defaults ? 'original' : 'layout / original'} ${name === 'lap-highlights' ? 'Lap Highlights' : name === 'timing-colours' ? 'Timing Colours' : name}</button>`;
    const background =
      ap('fill', 'Fill style', Frame.APP_CHOICES.fill) +
      (a.fill !== 'none'
        ? ap('source', 'Background colour', Frame.APP_CHOICES.source) +
          (a.source === 'custom' ? ap('baseColor', 'Custom background colour') : '')
        : '') +
      (a.fill === 'gradient'
        ? ap('gradientSource', 'Gradient colour', Frame.APP_CHOICES.gradientSource) +
          (a.gradientSource === 'custom' ? ap('gradientColor', 'Custom gradient colour') : '') +
          ap(
            'gradientOpacity',
            'Gradient opacity (%)',
            null,
            'Fades from this opacity to transparent over your chosen background colour.'
          ) +
          ap('angle', 'Angle (degrees)', null, '0° points up, 90° right, 180° down, 270° left.') +
          `<label class="ws-control">Direction preset<select data-ws="appearance" data-key="angle"><option value="" disabled${directions.some(x => x[0] === a.angle) ? '' : ' selected'}>Custom angle</option>${directions.map(([v, n]) => `<option value="${v}"${a.angle === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label><button type="button" class="btn" data-ws-action="reverse">Reverse direction</button>`
        : '') +
      ap('surfaceOpacity', 'Background opacity (%)');
    return {
      fonts: typeof WidgetFonts !== 'undefined' ? WidgetFonts.panel(w, layout, selection, defaults) : '',
      titleSize: ty('titleSize', 'Title size'),
      text:
        section(
          'sizing',
          'Text sizing',
          (special
            ? '<p class="muted hint">Chart and leaderboard contents use their own saved designs and sizing controls.</p>'
            : ty('mode', 'Text sizing', ['auto', 'manual']) +
              (t.mode === 'manual'
                ? ty('valueSize', 'Primary value size') +
                  (composite || ['pace', 'tyrelife'].includes(w.type) ? ty('supportSize', 'Supporting text size') : '') +
                  (composite ? ty('labelSize', 'Label size') : '')
                : '') +
              (t.mode === 'manual' ? ty('shrink', 'Shrink to fit') : '') +
              ty(
                'minSize',
                'Minimum value size',
                null,
                'Screen-pixel floor for automatic sizing and shrink-to-fit. Supporting text can shrink with it, down to 6px. A smaller manual value size is respected. Enlarge the widget or show fewer fields when it cannot fit.'
              )) +
            (!special ? ty('longText', 'Long names and descriptions', ['wrap', 'fit', 'ellipsis']) : '') +
            '<p class="muted hint">Manual sizes use a 1000-unit layout width. Automatic fits the available space; lists use one consistent size and cards preserve their text hierarchy.</p>',
          'text'
        ) +
        (picture
          ? section(
              'pictures',
              'Pictures and gauges',
              ty(
                'iconSize',
                'Picture / avatar / gauge size',
                null,
                'Layout units; scales with the page. Overrides the picture or gauge size under Content once changed.'
              ),
              'screen'
            )
          : '') +
        section('format', 'Number formatting', design.format || '', 'text') +
        section(
          'effects',
          'Text outline & shadow',
          ty('outline', 'Outline width (screen pixels)') +
            ty('effectColor', 'Effect colour') +
            ty('shadow', 'Text shadow', [
              ['none', 'None'],
              ['soft', 'Soft'],
              ['strong', 'Strong']
            ]),
          'text'
        ) +
        section(
          'textcolour',
          'Text colour',
          ty('textSource', 'Colour source', [
            ['auto', 'Automatic contrast'],
            ['theme', 'Theme'],
            ['custom', 'Custom']
          ]) +
            (t.textSource === 'custom'
              ? '<label class="ws-control">Custom text colour<input type="color" data-color="textColor" value="' +
                esc(Frame.hex(w.textColor) || '#ffffff') +
                '"></label>'
              : ''),
          'custom'
        ),
      appearance:
        section('background', 'Background', background, 'paint', reset('background')) +
        section(
          'border',
          'Border',
          colours('border', 'Border colour') + ap('borderOpacity', 'Border opacity (%)'),
          'square',
          reset('border')
        ) +
        section(
          'accent',
          'Accent stripe',
          colours('accent', 'Accent colour') +
            (a.accent !== 'none' ? ap('edge', 'Accent position', Frame.APP_CHOICES.edge) : '') +
            ap('accentOpacity', 'Accent opacity (%)'),
          'stripe',
          reset('accent')
        ) +
        '<p class="muted hint">Car colour uses this widget’s car. Without saved car colours, the standard car colours are used. Global widgets use the theme background and have no car accent.</p>',
      advanced:
        section(
          'shape',
          'Shape and depth',
          ap('depth', 'Depth', Frame.APP_CHOICES.depth) +
            ap('radiusPixels', 'Corner radius (layout units)', null, 'Empty retains the original radius. Accents follow the same curve.'),
          'layers'
        ) +
        section(
          'spacing',
          'Content spacing',
          ap('spacing', 'Content spacing', Frame.APP_CHOICES.spacing) +
            (a.spacing === 'custom' ? ap('padding', 'Padding (layout units)') : '') +
            ap('separatePadding', 'Set each side separately') +
            (a.separatePadding ? ['Top', 'Right', 'Bottom', 'Left'].map(side => ap('padding' + side, side + ' padding')).join('') : '') +
            ap('contentGap', 'Space between card items', null, 'Applies to All-in-One card rows and icon spacing; uses layout units.'),
          'sliders'
        ) +
        (defaults ? '' : section('styles', 'Saved appearance styles', design.styles || '', 'layers')) +
        (defaults
          ? ''
          : section(
              'reuse',
              'Reuse appearance',
              '<div class="row"><button type="button" class="btn" data-ws-action="copy">Copy appearance</button><button type="button" class="btn" data-ws-action="paste">Paste appearance</button><button type="button" class="btn" data-ws-action="reset">Reset appearance overrides</button></div><p class="muted hint">Copies everything under Text, Look, Effects and Race states, and between two widgets of the same kind also its colours and style. The car, the place and size, the title text and what the widget shows stay as they are.</p>',
              'layers'
            )),
      status:
        (defaults ? '' : section('rules', 'Custom appearance rules', design.rules || '', 'flag')) +
        section(
          'lap-highlights',
          'Lap Highlights',
          ap(
            'lapEnabled',
            'Enable Lap Highlights',
            null,
            'A single inward pulse on this car’s widgets when a lap is recorded. Race-wide widgets stay steady; leaderboards highlight the driver’s row.'
          ) +
            (a.lapEnabled
              ? ap('lapAppearance', 'Appearance', [
                  ['both', 'Surface illumination + Border glow'],
                  ['surface', 'Surface illumination'],
                  ['glow', 'Border glow']
                ]) +
                ap('lapIntensity', 'Intensity') +
                ap('lapDuration', 'Duration') +
                ap('lapSource', 'Colour source', [
                  ['event', 'Event colours'],
                  ['lane', 'Car colour']
                ]) +
                (a.lapSource === 'lane' ? ap('lapKeepRecords', 'Keep event colours for best laps & records') : '') +
                (a.lapSource === 'event' ? ap('lapColor', 'Lap recorded colour') : '') +
                (a.lapSource === 'event' || a.lapKeepRecords
                  ? ap('lapPbColor', 'Personal best colour') + ap('lapRecordColor', 'Track record colour')
                  : '')
              : '') +
            `<div class="lap-settings-preview" style="position:relative;isolation:isolate;border-radius:14px;padding:14px;background:var(--panel);border:1px solid var(--line)"><b>8.402</b><span class="muted"> · Preview</span></div><div class="lap-preview-controls"><button type="button" class="btn" data-lap-preview="lap">Lap recorded</button><button type="button" class="btn" data-lap-preview="pb">Personal best</button><button type="button" class="btn" data-lap-preview="record">Track record</button></div>`,
          'sparkles',
          reset('lap-highlights')
        ) +
        // (1.1.2) Timing Colours: the sector widgets and the last-laps bars colour a time against the others
        section(
          'timing-colours',
          'Timing Colours',
          ap(
            'tcSource',
            'Colours',
            [
              ['theme', 'Theme colours'],
              ['custom', 'My colours']
            ],
            "Purple for the fastest of all, green for a car's own best, yellow for slower, grey for no time: in the sector widgets and the last-laps bars. Theme colours: each widget theme's own shades. My colours: the four below, in every theme."
          ) +
            (a.tcSource === 'custom'
              ? ap('tcBestColor', 'Fastest of all') +
                ap('tcPbColor', 'Own best') +
                ap('tcSlowColor', 'Slower') +
                ap('tcNoneColor', 'No time')
              : ''),
          'paint',
          reset('timing-colours')
        ) +
        section(
          'warnings',
          'Race-state colours',
          ap(
            'highlights',
            'Show race-state colours',
            null,
            'Highlights ongoing race states and warnings. Lap Highlights above are independent. Values, state badges and warning icons remain visible when this is off.'
          ) +
            ap(
              'highlightTarget',
              'Apply state colours to',
              [
                ['background', 'Background'],
                ['text', 'Text'],
                ['text-border', 'Text + Border']
              ],
              a.highlightTarget === 'background'
                ? 'Temporarily replaces the background, as before.'
                : 'Keeps your background and gradient. State text temporarily overrides your text colour and adjusts for contrast.' +
                    (a.highlightTarget === 'text-border' ? ' Also shows a visible state border, even when the normal border is off.' : '')
            ),
          'flag'
        )
    };
  }
  function change(w: SF.FrameWidget & SF.WidgetFontOwner, scope: string, key: string, value: string | number) {
    if (scope === 'fonts' && typeof WidgetFonts !== 'undefined') {
      WidgetFonts.change(w, key, value);
      // (2026-12) the weight is the one setting for bold too: the older Bold switches give way to what is chosen here
      const old = w as { titleBold?: boolean; valueBold?: boolean };
      if (key === 'titleWeight' && old.titleBold) old.titleBold = false;
      if (key === 'valueWeight' && old.valueBold === false) old.valueBold = true;
    } else if (scope === 'appearance') {
      const next: Record<string, unknown> = { ...w.appearance };
      if (value === '') delete next[key];
      else next[key] = value;
      w.appearance = Frame.cleanAppearance(next);
    } else if (scope === 'typography') {
      const next = { ...w.typography, [key]: value };
      const clean = Frame.typography({ typography: next });
      w.typography = Object.fromEntries(
        Object.keys(next)
          .filter(k => Object.hasOwn(clean, k))
          .map(k => [k, clean[k]])
      );
      if (key === 'textSource' && value === 'custom' && !Frame.hex(w.textColor)) w.textColor = '#ffffff';
    }
  }
  // ---- Copy and paste the look ----
  // (2026-12) Everything that makes a widget look as it does, as the widget has it set: a setting it leaves to the theme or the layout stays left
  // to it. (Before, only `appearance` went along, worked out in full: the fonts, the text, the theme, the effects and the slant stayed behind, and
  // the colours of a theme were fixed on the pasted widget.) Never copied: its lane, place, size, title text and what it shows.
  const LOOK_KEYS = [
    'theme',
    'themeExtras',
    'glow',
    'effects',
    'slant',
    'slantAngle',
    'appearance',
    'typography',
    'fonts',
    'textColor',
    'bgColor',
    'textSize',
    'titleSize',
    'titleAlign',
    'titleBold',
    'showTitle',
    'valueAlign',
    'valueBold',
    'valueItalic',
    'borderMode',
    'borderColor',
    'borderShade',
    'borderWidth',
    'radius',
    'transparency',
    'laneColorStyle',
    'numberFormat'
  ];
  // the widget's own options that are look, not content (besides every colour and every size slider); only from a widget of the same kind
  const LOOK_OPTS = new Set(
    (
      'style lightStyle flagStyle barStyle look tyreLook wxLook imageSet flagMirror imageMirror avatarMirror carMirror dir thick segments valuePlacement direction arrow ' +
      'badgeBold badgeItalic lapColours columnDivider rowGap columnGap latestLap flagColour warnColour arrangement iconLayout layout tone fit glow dim ' +
      'design fill daynight flash'
    ).split(' ')
  );
  // what a saved style leaves to the widget: the size of the picture, and the choice of a picture set or a row design (a link to something else of this
  // computer: it would point at nothing after an import)
  const NOT_IN_STYLE = new Set(['gaugeScale', 'pictureScale', 'imageSet', 'design']);
  const plain = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  // what a layout gives a widget that has no setting of its own
  const layoutLook = (l: any) => ({
    // any: a layout, or nothing (its defaults, by name)
    theme: (typeof WidgetThemes !== 'undefined' ? WidgetThemes.layoutTheme(l) : l?.widgetTheme) || 'classic',
    laneColorStyle: Frame.layoutLaneStyle(l),
    transparency: Frame.layoutTransparency(l),
    radius: l?.radius ?? '',
    appearance: Frame.cleanAppearance(l?.widgetAppearance),
    fonts: plain(l?.widgetFonts) || {}
  });
  type Look = Record<string, unknown>;
  /** the whole look of a widget: what it has set itself (look, and opt: the look options of its kind), its colour rules, what its layout gave it
   *  (from), and its appearance worked out in full */
  type WholeLook = { look: Look; type: string; opt: Look; rules: unknown[]; from: ReturnType<typeof layoutLook>; full: Look };
  let clipboard: WholeLook | null = null;
  const optsOf = (type: string): { key: string; type: string; choices?: [unknown, string][] }[] =>
    (typeof Widgets !== 'undefined' && Widgets.def(type)?.options) || [];
  const lookOpt = (o: { key: string; type: string }) => o.type === 'color' || o.type === 'range' || LOOK_OPTS.has(o.key);
  function lookOf(w: any, layout: SF.FrameLayout): WholeLook {
    // any: dynamic key (a widget's look settings, by name)
    const look: Look = {};
    for (const k of LOOK_KEYS) if (w[k] !== undefined) look[k] = plain(w[k]);
    if (look.appearance) {
      // (a corner in percent is of the widget's own size: in pixels it is the same corner on a widget of another size)
      const a = Frame.cleanAppearance(look.appearance),
        r = Frame.cornerPct(w.radius);
      if (!Object.hasOwn(a, 'radiusPixels') && r !== null) a.radiusPixels = (r * Math.min(w.w, w.h)) / 100;
      look.appearance = Frame.cleanAppearance(a);
    }
    const opt: Look = {};
    for (const o of optsOf(w.type)) if (lookOpt(o) && w.opt?.[o.key] !== undefined) opt[o.key] = plain(w.opt[o.key]);
    return {
      look,
      type: w.type,
      opt,
      rules: plain(w.designRules) || [],
      from: layoutLook(layout),
      full: Frame.cleanAppearance(Frame.appearance(w, layout)) as Look
    };
  }
  function copy(w: SF.Widget, layout: SF.FrameLayout) {
    clipboard = lookOf(w, layout);
    return true;
  }
  // Back to standard, for the whole look: the widget as a new one has it (its lane, place, title text and content stay)
  function resetLook(w: any) {
    // any: dynamic key
    const fresh = typeof Widgets !== 'undefined' ? Widgets.newWidget(w.type, w.lane) : {};
    for (const k of LOOK_KEYS)
      if (fresh[k] === undefined) delete w[k];
      else w[k] = plain(fresh[k]);
    for (const o of optsOf(w.type)) {
      if (!lookOpt(o) || w.opt?.[o.key] === undefined) continue;
      if (fresh.opt?.[o.key] === undefined) delete w.opt[o.key];
      else w.opt[o.key] = plain(fresh.opt[o.key]);
    }
    delete w.designRules;
    delete w.appearanceStyle;
  }
  function paste(w: SF.Widget, layout: SF.FrameLayout) {
    if (!clipboard) return false;
    applyLook(w, clipboard, layout);
    return true;
  }
  // a look on a widget. style: from a saved style (widgetdesign.ts), which never changes the colour rules, the number format or the picture size
  function applyLook(w: any, from0: WholeLook, layout: SF.FrameLayout, style = false) {
    // any: dynamic key (a widget's look settings, by name)
    const { look, type, opt, rules, from, full } = from0,
      same = w.type === type,
      next = plain(look),
      to = layoutLook(layout),
      differs = (k: keyof typeof from) => JSON.stringify(from[k]) !== JSON.stringify(to[k]);
    // pasted in another layout: what the widget took from its own layout, and this layout gives otherwise, is set on the widget itself
    if (!next.theme && differs('theme')) next.theme = from.theme;
    if (!next.laneColorStyle && differs('laneColorStyle')) next.laneColorStyle = from.laneColorStyle;
    if ((next.transparency ?? '') === '' && differs('transparency')) next.transparency = from.transparency;
    if ((next.radius ?? '') === '' && from.radius !== '' && differs('radius')) next.radius = from.radius;
    if (differs('fonts')) {
      const f: Look = { ...from.fonts, ...(next.fonts as Look) };
      // (a font this layout gives and the first one did not: the theme's own)
      for (const role of ['title', 'value', 'support'])
        if ((to.fonts as Look)[role] && !f[role]) f[role] = role === 'support' ? 'same' : 'theme';
      next.fonts = f;
    }
    if (differs('appearance')) {
      const a: Look = { ...from.appearance, ...(next.appearance as Look) };
      for (const k of Object.keys(to.appearance)) if (!Object.hasOwn(a, k) && Object.hasOwn(full, k)) a[k] = full[k];
      next.appearance = a;
    }
    const W = typeof Widgets !== 'undefined' ? Widgets : null,
      own = w.typography?.iconSize;
    for (const k of LOOK_KEYS) {
      if (style && k === 'numberFormat') continue;
      // a widget that never has a title keeps it so; the decimals are for a widget that shows a number; the lane colours of the Leaderboard are
      // those of its rows
      if (k === 'showTitle' && W && (W.def(type)?.noTitle || W.def(w.type)?.noTitle)) continue;
      if (k === 'numberFormat' && typeof WidgetDesign !== 'undefined' && !WidgetDesign.FORMAT_TYPES.has(w.type)) continue;
      if (k === 'numberFormat' && typeof WidgetDesign !== 'undefined' && !WidgetDesign.FORMAT_TYPES.has(type)) continue;
      if (k === 'laneColorStyle' && (type === 'leaderboard') !== (w.type === 'leaderboard')) continue;
      if (next[k] === undefined) delete w[k];
      else w[k] = plain(next[k]);
    }
    // (the touches of a theme are per kind of widget: only those this one has)
    if (w.themeExtras && !same && typeof WidgetThemes !== 'undefined') {
      const has = new Set(WidgetThemes.extrasOf(w, layout as SF.WidgetLayout).map((e: { key: string }) => e.key));
      w.themeExtras = Object.fromEntries(Object.entries(w.themeExtras).filter(([k]) => has.has(k)));
      if (!Object.keys(w.themeExtras).length) delete w.themeExtras;
    }
    if (!same || style) {
      // (the size of the picture belongs to the kind of widget)
      if (w.typography) delete w.typography.iconSize;
      if (own !== undefined) w.typography = { ...w.typography, iconSize: own };
      if (w.typography && !Object.keys(w.typography).length) delete w.typography;
    }
    if (same)
      for (const o of optsOf(type)) {
        if (!lookOpt(o) || (style && NOT_IN_STYLE.has(o.key))) continue;
        // (a style from a file: only a choice this option has)
        if (opt[o.key] !== undefined && o.type === 'select' && o.choices && !o.choices.some(c => String(c[0]) === String(opt[o.key])))
          continue;
        w.opt = w.opt || {};
        if (opt[o.key] === undefined) delete w.opt[o.key];
        else w.opt[o.key] = plain(opt[o.key]);
      }
    // (its own rules stay when the copied widget has none)
    if (rules.length && !style) w.designRules = plain(rules);
    // (it no longer follows a saved style: an update of that style would take the pasted look away)
    delete w.appearanceStyle;
  }
  return { panel, tools, change, copy, paste, lookOf, applyLook, NOT_IN_STYLE, resetLook, directions, section, folderHeading, resetGroup };
})();
if (typeof module !== 'undefined') module.exports = WidgetSettings;
