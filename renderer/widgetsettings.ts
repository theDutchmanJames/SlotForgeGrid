// Presentation controls only. Racing data, lane bindings and widget options are never copied.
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
  // (2026-12) What is set in a folder, as chips under its heading, so a closed folder tells it; a chip of a setting of the widget's own (not
  // the layout's) is marked, and so is the folder (a dot). Several widgets: their shared values only.
  function folderSummary(name: string, sel: SF.Widget[], layout: SF.WidgetLayout) {
    if (!sel?.length) return '';
    const G = globalThis as any; // any: the page's modules (Widgets, WidgetThemes, AllInOne), each looked at before it is used
    const w = sel[0],
      W = G.Widgets,
      T = G.WidgetThemes;
    const same = (f: (x: SF.Widget) => unknown) => sel.every(x => JSON.stringify(f(x)) === JSON.stringify(f(w)));
    const chips: [string, boolean][] = [];
    const add = (text: string, own = false, f?: (x: SF.Widget) => unknown) => {
      if (text && (!f || same(f))) chips.push([text, own]);
    };
    if (name === 'arrange' && sel.length === 1) {
      add(`x ${Math.round(Number(w.x) || 0)} · y ${Math.round(Number(w.y) || 0)}`);
      add(`${Math.round(Number(w.w) || 0)} × ${Math.round(Number(w.h) || 0)}`);
    }
    if (name === 'opts' && W) {
      if (w.type === 'clock')
        add(W.CLOCK_STYLES.find((x: string[]) => x[0] === W.clockStyleOf(w))?.[1] || '', false, x => W.clockStyleOf(x));
      if (w.type === 'lights')
        add(W.LIGHT_STYLES.find((x: string[]) => x[0] === W.lightStyleOf(w.opt))?.[1] || '', false, x => W.lightStyleOf(x.opt));
      if (G.AllInOne?.TYPES?.has(w.type))
        add(
          ({ compact: 'Compact', standard: 'Standard', detailed: 'Detailed' } as Record<string, string>)[G.AllInOne.clean(w.opt).preset] ||
            '',
          false,
          x => G.AllInOne.clean(x.opt).preset
        );
    }
    // (a cell of a leaderboard row: it has a header text, not a title, and a text size; its theme is the one it is previewed in, not its own)
    const row = layout?.kind === 'row';
    if (name === 'title') {
      if (row) add(`Text size ${w.textSize || W?.def(w.type)?.textSize || ''}`, false, x => x.textSize);
      else {
        add(w.showTitle ? 'Title' : 'No title', false, x => !!x.showTitle);
        add(Frame.typography(w).mode === 'manual' ? 'Manual size' : 'Automatic size', !!w.typography?.mode, x => Frame.typography(x).mode);
      }
      if (w.fonts && Object.keys(w.fonts).length) add('Own fonts', true, x => x.fonts);
    }
    if (name === 'frame' && row) {
      if (w.bgColor) add('Own colour', true, x => x.bgColor);
      const slant = T?.slantOf(w, layout);
      if (slant) add('Slant ' + slant, !!w.slant, x => T.slantOf(x, layout));
    }
    if (name === 'frame' && T && !row) {
      const theme = T.of(w, layout);
      add(T.THEMES.find((x: string[]) => x[0] === theme)?.[1] || 'Classic', !!w.theme, x => T.of(x, layout));
      if (Frame.modern?.(w, layout)) {
        const a = Frame.appearance(w, layout);
        add(
          ({ theme: 'Theme surface', lane: 'Car colour', custom: 'Own colour' } as Record<string, string>)[a.source] || '',
          a.source !== 'theme',
          x => Frame.appearance(x, layout).source
        );
      }
      const slant = T.slantOf(w, layout);
      if (slant)
        add('Slant: ' + (T.SLANTS.find((x: string[]) => x[0] === slant)?.[1] || slant).toLowerCase(), !!w.slant, x => T.slantOf(x, layout));
    }
    if (name === 'effects' && T) {
      const f = T.effectsOf(w, layout),
        g = T.glowOf(w);
      const own = (k: string) => typeof (w.effects as Record<string, unknown> | undefined)?.[k] === 'boolean';
      const fx = (x: SF.Widget) => T.effectsOf(x, layout);
      if (f.trail) add('Light trail ' + f.trailStrength, own('trail'), x => [fx(x).trail, fx(x).trailStrength]);
      if (f.wash) add('Lane wash ' + f.washStrength, own('wash'), x => [fx(x).wash, fx(x).washStrength]);
      if (f.outline) add('Outlined ' + f.outlineStrength, own('outline'), x => [fx(x).outline, fx(x).outlineStrength]);
      for (const [k, label] of [
        ['text', 'Text glow'],
        ['border', 'Border glow'],
        ['stripe', 'Stripe glow']
      ] as const)
        if (g[k]) add(label + ' ' + g[`${k}Strength`], true, x => [T.glowOf(x)[k], T.glowOf(x)[`${k}Strength`]]);
      if (!chips.length) add(sel.length > 1 && !same(x => [T.effectsOf(x, layout), T.glowOf(x)]) ? 'Different' : 'None');
    }
    if (name === 'status')
      add(
        Frame.appearance(w, layout).lapEnabled ? 'Lap Highlights on' : 'Lap Highlights off',
        false,
        x => Frame.appearance(x, layout).lapEnabled
      );
    // (1.1.2) Timing Colours of your own
    if (name === 'status' && Frame.appearance(w, layout).tcSource === 'custom')
      add('My timing colours', Object.hasOwn(w.appearance || {}, 'tcSource'), x => Frame.appearance(x, layout).tcSource);
    if (!chips.length) return '';
    const dot = chips.some(c => c[1]) ? '<span class="sg-dot" title="This widget has settings of its own here"></span>' : '';
    return `${dot}<span class="sg-sum">${chips.map(([t, own]) => `<span class="sg-chip${own ? ' sg-own' : ''}">${esc(t)}</span>`).join('')}</span>`;
  }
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
      else if (typeof v === 'boolean') field = `<input type="checkbox" ${data} ${v ? 'checked' : ''}>`;
      else if (key.endsWith('Color')) field = `<input type="color" ${data} value="${esc(v)}">`;
      else if (['lapIntensity', 'lapDuration'].includes(key)) {
        const [min, max, step] = (Frame.APP_NUMBERS as Record<string, number[]>)[key];
        field = `<output>${v}${key === 'lapDuration' ? ' ms' : '%'}</output><input type="range" ${data} min="${min}" max="${max}" step="${step}" value="${v}">`;
      } else {
        const [min, max, step = 1] = ((scope === 'appearance' ? Frame.APP_NUMBERS : Frame.TYPE_NUMBERS) as Record<string, number[]>)[key];
        field = `<input type="number" ${data} min="${min}" max="${max}" step="${step}" value="${mixed || v == null ? '' : esc(v)}" placeholder="${mixed ? 'Different values' : 'Original'}">`;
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
      return `<label class="ws-control${compact ? ' ws-compact' : ''}"><span>${esc(label)}</span>${field}${hint ? `<small>${esc(hint)}</small>` : ''}</label>${scope === 'appearance' && !Object.values(resetKeys).some(keys => keys.includes(key)) && selection.some(x => Object.hasOwn(x.appearance || {}, key)) ? `<button class="btn ws-inherit" data-ws-action="inherit" data-key="${key}">Use layout / original</button>` : ''}${key === 'iconSize' && selection.some(x => Object.hasOwn(x.typography || {}, key)) ? '<button class="btn ws-inherit" data-ws-action="icon-reset">Use original picture sizing</button>' : ''}`;
    };
    const ap = (k: string, label: string, choices?: string[] | string[][] | null, hint?: string) =>
        control('appearance', k, label, choices, hint),
      ty = (k: string, label: string, choices?: string[] | string[][] | null, hint?: string) =>
        control('typography', k, label, choices, hint);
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
              '<div class="row"><button type="button" class="btn" data-ws-action="copy">Copy appearance</button><button type="button" class="btn" data-ws-action="paste">Paste appearance</button><button type="button" class="btn" data-ws-action="reset">Reset appearance overrides</button></div><p class="muted hint">Copy includes colours, border, accent, depth and spacing. Car, content and text settings stay unchanged.</p>',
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
  // Whitelist legacy fields as well so copying an original widget is useful.
  let clipboard: { appearance: SF.WidgetAppearance } | null = null;
  function copy(w: SF.SizedFrameWidget, layout: SF.FrameLayout) {
    const a: SF.WidgetAppearance = Frame.appearance(w, layout);
    if (a.radiusPixels === null) {
      const r = Frame.cornerPct(w.radius) ?? Frame.cornerPct(layout?.radius);
      if (r !== null) a.radiusPixels = (r * Math.min(w.w, w.h)) / 100;
    }
    clipboard = { appearance: Frame.cleanAppearance(a) };
    return true;
  }
  function paste(w: SF.FrameWidget) {
    if (!clipboard) return false;
    w.appearance = JSON.parse(JSON.stringify(clipboard.appearance));
    return true;
  }
  return { panel, change, copy, paste, directions, section, folderHeading, folderSummary, resetGroup };
})();
if (typeof module !== 'undefined') module.exports = WidgetSettings;
