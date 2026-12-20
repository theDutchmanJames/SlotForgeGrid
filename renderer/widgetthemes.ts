// Widget themes: a whole look for the widgets of a layout (Endurance, Night Race, Heritage, Grand Prix TV), or for one widget of its own.
// A theme changes how a widget looks (its frame, type, numbers, the position and the lane colour), never where it sits or what it shows.
// The layout has one theme for all its widgets (layout.widgetTheme); a widget can have its own (widget.theme), which wins. No theme is Classic,
// the look of before. The looks themselves are in widgetthemes.css, keyed on the classes and data attributes set here.
// Pure functions that make class and attribute text, so they can be tested without a screen; decorate() marks the place and the fastest lap
// after the widgets are painted.
const WidgetThemesLib = (function (root: any) {
  // any: the page's window (or Node's globalThis), where the module is set
  const THEMES: [string, string][] = [
    ['', 'Classic'],
    ['endurance', 'Endurance'],
    ['nightrace', 'Night Race'],
    ['heritage', 'Heritage'],
    ['grandprix', 'Grand Prix TV']
  ];
  const KEYS = new Set(THEMES.map(t => t[0]).filter(Boolean));
  const clean = (v: unknown) => (typeof v === 'string' && KEYS.has(v) ? v : '');
  const layoutTheme = (l: { widgetTheme?: unknown } | null | undefined) => clean(l && l.widgetTheme);
  // A widget's own theme wins; 'classic' is a choice of its own (Classic on a themed layout); empty follows the layout.
  const of = (w: { theme?: unknown } | null | undefined, l: { widgetTheme?: unknown } | null | undefined) =>
    w && w.theme === 'classic' ? '' : clean(w && w.theme) || layoutTheme(l);
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
  // Slant: a slanted left side, right side or both, at an angle, for any widget (also Classic). A widget's own choice wins ('none' is no slant);
  // without one, a theme can slant some kinds (Endurance: the position on the left, the gap on the right).
  const SLANTS: [string, string][] = [
    ['none', 'None'],
    ['left', 'Left side'],
    ['right', 'Right side'],
    ['both', 'Both sides']
  ];
  const THEME_SLANTS: Record<string, Record<string, string>> = { endurance: { position: 'left', gap: 'right' } };
  const ANGLE = { min: 3, max: 40, standard: 12 };
  const ownSlant = (w: { slant?: unknown } | null | undefined) => (SLANTS.some(x => x[0] === (w && w.slant)) ? (w!.slant as string) : '');
  // the theme's slant for a kind of widget, '' when it has none
  const themeSlant = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => THEME_SLANTS[of(w, l)]?.[w.type] || '';
  const slantOf = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    const own = ownSlant(w),
      s = own || themeSlant(w, l);
    return s === 'none' ? '' : s;
  };
  const angleOf = (w: { slantAngle?: unknown } | null | undefined) => {
    const n = Number(w && w.slantAngle);
    return w && w.slantAngle != null && w.slantAngle !== '' && Number.isFinite(n)
      ? Math.min(ANGLE.max, Math.max(ANGLE.min, Math.round(n)))
      : ANGLE.standard;
  };
  // how far the slant comes in, as a share of the widget's width (layout units are square: a widget w wide and h high)
  const slantShare = (w: SF.Widget) => {
    const ratio = Number(w.h) > 0 && Number(w.w) > 0 ? Number(w.h) / Number(w.w) : 0.3;
    return Math.round(Math.min(45, Math.tan((angleOf(w) * Math.PI) / 180) * ratio * 100) * 100) / 100;
  };
  // The colours of a theme, as the app's own colour tokens on each widget (--panel, --ink, --muted, --line, --accent): every appearance setting
  // that uses "Theme" colours (the background, the border, the text, a gradient) then uses the theme's, and every setting of a widget's own
  // (a colour, Fill none, the opacity, a border, Rounded corners, a design rule) changes the theme's look as it changes Classic.
  // panel, line: what the page uses (may be see-through); panelHex: the same as a plain colour, for the automatic text colour (Frame.inkFor).
  interface Tokens {
    panel?: string;
    panelHex?: string;
    ink?: string;
    muted?: string;
    line?: string;
    accent?: string;
  }
  // a theme: its page colour, and its tokens by part (base: every widget; label: a text without a lane, as the column names; row: a lane's
  // widgets; then by kind)
  const TOKENS: Record<string, { page: string; parts: Record<string, Tokens> }> = {
    endurance: {
      page: '#0c1a2e',
      parts: {
        base: { panel: '#16304f', ink: '#ffffff', muted: '#7f93b0', line: '#2b5c94', accent: '#2b5c94' },
        info: { panel: '#f3f5f8', ink: '#0c1a2e', muted: '#5b6b82', line: '#c9d2de' },
        label: { panel: '#0c1a2e', ink: '#7f93b0', muted: '#7f93b0', line: '#0c1a2e' },
        row: { panel: '#f3f5f8', ink: '#1d2b40', muted: '#5b6b82', line: '#d5dbe3' },
        lap: { panel: '#e4e8ee', ink: '#5b6b82' },
        lastlap: { panel: '#e4e8ee' },
        position: { panel: '#1f3d66', ink: '#ffffff', line: '#1f3d66' },
        name: { ink: '#0c1a2e' },
        nickname: { ink: '#0c1a2e' },
        gap: { ink: '#c0262d' }
      }
    },
    nightrace: {
      page: '#07060d',
      parts: {
        base: {
          panel: 'rgba(20,24,48,.32)',
          panelHex: '#141830',
          ink: '#e9f6ff',
          muted: '#7f86a8',
          line: 'rgba(255,255,255,.12)',
          accent: '#00f0ff'
        },
        label: { panel: 'rgba(255,255,255,0)', panelHex: '#07060d', ink: '#7f86a8', muted: '#7f86a8', line: 'rgba(255,255,255,0)' },
        lap: { ink: '#8a90b0' },
        laptime: { ink: '#ffffff' },
        name: { ink: '#ffffff' },
        nickname: { ink: '#ffffff' },
        gap: { ink: '#00f0ff' }
      }
    },
    heritage: {
      page: '#efe5cf',
      parts: {
        base: { panel: '#1d2a44', ink: '#f3e9d2', muted: '#f3e9d2', line: '#f3e9d2', accent: '#c8322b' },
        info: { panel: '#c8322b', ink: '#f7eedb', muted: '#f7eedb', line: '#f3e9d2' },
        label: { panel: '#f7f0de', ink: '#1d2a44', muted: '#1d2a44', line: '#d8ccb0' },
        row: { panel: '#f7f0de', ink: '#1d2a44', muted: '#6d6250', line: '#d8ccb0' },
        lap: { ink: '#6d6250' },
        gap: { ink: '#c8322b' }
      }
    },
    // (2026-12) Grand Prix TV: dark glass panels as on a Grand Prix broadcast, white header plates, the red only as an edge
    grandprix: {
      page: '#1a1d23',
      parts: {
        base: {
          panel: 'rgba(21,21,30,.86)',
          panelHex: '#15151e',
          ink: '#ffffff',
          muted: '#9b9ba8',
          line: 'rgba(255,255,255,.1)',
          accent: '#e10600'
        },
        label: { panel: 'rgba(21,21,30,0)', panelHex: '#1a1d23', ink: '#9b9ba8', muted: '#9b9ba8', line: 'rgba(21,21,30,0)' },
        lap: { ink: '#9b9ba8' },
        gap: { ink: '#ffffff' }
      }
    }
  };
  const laneOf = (w: SF.Widget) =>
    ((typeof module !== 'undefined' ? require!('./cars.js') : root.Cars) as typeof CarsLib).isSlot(w.lane) ? (w.lane as number) : null;
  // the tokens of a themed widget, null for Classic
  function tokens(w: SF.Widget, l: SF.WidgetLayout | null | undefined): (Tokens & { page: string }) | null {
    const t = TOKENS[of(w, l)];
    if (!t) return null;
    const lane = laneOf(w),
      label = w.type === 'textrace' && lane === null;
    const out: Tokens = {
      ...t.parts.base,
      ...(lane !== null ? t.parts.row : {}),
      ...(label ? t.parts.label : {}),
      ...(t.parts[w.type] || {})
    };
    // (an older widget made see-through with Transparency shows the page behind it: the text of the header, made for the page, not the row's)
    const F = root.Frame;
    if (F && !F.modern?.(w, l) && Number(F.solidity?.(w, l)) < 0.5)
      Object.assign(out, { ink: t.parts.base.ink, muted: t.parts.base.muted });
    // (a gap or a lap number on a widget filled with its car colour has the text colour of the other per-car widgets: the theme's own, a red,
    // a bright blue or a grey made for the theme's surface, cannot be read on every car colour)
    if ((w.type === 'gap' || w.type === 'lap') && laneFilled(w, l)) out.ink = (t.parts.row || t.parts.base).ink ?? t.parts.base.ink;
    // (SlotForge Grid: the Lane Colour widget is dropped; an older layout's one shows the car roundel on the theme's panel, as Car Identity does)
    return { ...out, panelHex: out.panelHex || (/^#/.test(out.panel || '') ? out.panel : undefined), page: t.page };
  }
  // the theme's own touches, each one a switch of the widget (on unless it is switched off): theme -> [key, label, the kinds it is for]
  const EXTRAS: Record<string, [string, string, string[], boolean?][]> = {
    endurance: [
      ['italic', 'Italic (names, positions, the clock and the race info)', ['name', 'nickname', 'position', 'clock', 'info']],
      ['plate', 'Car-number plate before the name', ['name', 'nickname']],
      ['leader', 'LEADER in the gap of the leader', ['gap']],
      // (2026-12) the pit tags, the class band (Multi-Class) and the door-number plate (off to begin with: it changes the plate)
      ['tags', 'IN PIT and OUT LAP after the name', ['name', 'nickname', 'callsign']],
      ['classband', 'Class colour band beside the position (Multi-Class)', ['position'], false],
      ['door', 'Door-number plate (white, framed in the lane colour)', ['name', 'nickname'], false],
      // (2026-12) the position on the navy plate of the scoring board, gold for the leader: the theme's own position look, as a switch for a
      // Widget Studio part or a widget that borrows it (off to begin with: a placed Endurance position has it already)
      ['posplate', 'Position on a navy plate (gold for the leader)', ['position'], false]
    ],
    nightrace: [
      // (2026-12, the neon HUD on clear glass: cut corners, the neon edge, the place in a diamond; the light trail and the lane wash are Effects)
      ['cut', 'Cut corners', []],
      ['tubes', 'Neon edge (all round; a lane widget top and bottom)', []],
      ['diamond', 'Place in a neon diamond', ['position']],
      ['glow', 'Glow (the place, names, gaps, the fastest lap, the clock, the race info)', []],
      ['leader', 'LEADER in the gap of the leader', ['gap']]
    ],
    heritage: [
      ['italic', 'Italic race info', ['info']],
      ['roundel', 'Number roundel', ['position']],
      ['mark', 'Lane mark after the name', ['name', 'nickname']],
      ['frame', 'Pin-stripe frame', []],
      ['leader', 'WINNING in the gap of the leader', ['gap']],
      // (2026-12) the official programme: the rows a printed sheet with a dotted leader and typed figures; period objects for the header
      ['sheet', 'Printed results sheet (white page, dotted leader after the name)', []],
      ['typewriter', 'Typewriter figures', []],
      ['pennant', 'Race info on a red pennant', ['info']],
      ['enamel', 'Original start lights as enamel bulbs in brass rims', ['lights']]
    ],
    grandprix: [
      ['bar', 'Lane bar before the name', ['name', 'nickname', 'callsign']],
      ['p1', "The leader's position on white", ['position']],
      ['plate', 'Race info on a white plate with a red edge', ['info']],
      ['leader', 'LEADER in the gap of the leader', ['gap']],
      ['tags', 'IN PIT and OUT LAP after the name', ['name', 'nickname', 'callsign']],
      // (2026-12) the styling cues: the logo tile of the tower, a row that flashes when the car gains or loses a place, banners that wipe in,
      // the glass blurring what is behind it
      ['logo', 'Logo on a dark tile with a red edge (for the top of the tower)', ['logo']],
      ['flash', 'Flash green or red when the car gains or loses a place', []],
      ['wipe', 'Banners wipe in from the left', ['rcbanner', 'fastlap']],
      ['blur', 'Glass blur (the page behind is blurred)', []]
    ]
  };
  // the touches that apply to this widget (its theme's, for its kind or for every kind), with whether they are on
  // (2026-12) the touches of the widget's own theme (on unless switched off, a few off to begin with), then every touch of the other themes
  // for this kind of widget, off unless switched on: saved as '<theme>:<touch>' (any widget, Classic too, can borrow a theme's cue)
  const themeName = (t: string) => (THEMES.find(x => x[0] === t) || ['', t])[1];
  const fits = (kinds: string[], type: string) => !kinds.length || kinds.includes(type);
  const extrasOf = (w: SF.Widget, l: SF.WidgetLayout | null | undefined, withBorrowed = true) => {
    const t = of(w, l),
      x = (w.themeExtras || {}) as Record<string, unknown>;
    // (a placed Race Info is made of tiles: the plate and the italic text are only for one that is a part of a Widget Studio widget)
    const tiles = w.type === 'info' && Number.isFinite(w.w),
      shows = (key: string) => !(tiles && (key === 'plate' || key === 'italic'));
    const own = (EXTRAS[t] || [])
      .filter(([key, , kinds]) => fits(kinds, w.type) && shows(key))
      .map(([key, label, , std]) => {
        const v = x[key];
        return { key, label, std: std !== false, on: v === undefined ? std !== false : v !== false, from: '' };
      });
    if (!withBorrowed) return own;
    const borrowed = Object.keys(EXTRAS)
      .filter(o => o !== t)
      .flatMap(o =>
        EXTRAS[o]
          .filter(([key, , kinds]) => fits(kinds, w.type) && shows(key))
          .map(([key, label]) => ({
            key: `${o}:${key}`,
            label: `${label} (${themeName(o)})`,
            std: false,
            on: x[`${o}:${key}`] === true,
            from: o
          }))
      );
    return [...own, ...borrowed];
  };
  // (the widget borrows a touch from another theme: it is marked for the style sheet as a themed widget is, Classic too)
  // (the touches a widget borrows, read from its saved switches: cheap, it runs for every widget at every paint)
  const borrowedOf = (w: SF.Widget, l: SF.WidgetLayout | null | undefined): [string, string][] => {
    const x = w.themeExtras as Record<string, unknown> | undefined;
    if (!x) return [];
    let out: [string, string][] | null = null;
    for (const k in x) {
      const i = k.indexOf(':');
      if (i < 0 || x[k] !== true) continue;
      const o = k.slice(0, i),
        key = k.slice(i + 1);
      if (o === of(w, l) || !(EXTRAS[o] || []).some(([kk, , kinds]) => kk === key && fits(kinds, w.type))) continue;
      (out = out || []).push([o, key]);
    }
    return out || [];
  };
  const borrows = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => borrowedOf(w, l).length > 0;
  // Neon glow, for any widget (also Classic): the text, the border and the lane or accent stripe glow in their own colour, at a strength of
  // 10 to 100 (standard 60). widget.glow = { text, border, stripe, strength }.
  const GLOW = { min: 10, max: 100, standard: 60 };
  const GLOW_PARTS: [string, string][] = [
    ['text', 'Text'],
    ['border', 'Border'],
    ['stripe', 'Lane or accent stripe']
  ];
  // (each part has its own strength: textStrength, borderStrength, stripeStrength; a shared strength of before is the fallback)
  const clampStrength = (v: unknown, fallback: number) => {
    const n = Number(v);
    return v != null && v !== '' && Number.isFinite(n) ? Math.min(GLOW.max, Math.max(GLOW.min, Math.round(n))) : fallback;
  };
  const glowOf = (w: { glow?: unknown } | null | undefined) => {
    const g = (w && w.glow && typeof w.glow === 'object' ? w.glow : {}) as Record<string, unknown>;
    const shared = clampStrength(g.strength, GLOW.standard);
    return {
      text: g.text === true,
      border: g.border === true,
      stripe: g.stripe === true,
      textStrength: clampStrength(g.textStrength, shared),
      borderStrength: clampStrength(g.borderStrength, shared),
      stripeStrength: clampStrength(g.stripeStrength, shared)
    };
  };
  // the strengths as CSS custom properties, 0.1 to 1, for the parts that glow
  const glowVars = (w: { glow?: unknown } | null | undefined): [string, string][] => {
    const g = glowOf(w);
    return (['text', 'border', 'stripe'] as const).filter(k => g[k]).map(k => [`--wg-${k}-s`, String(g[`${k}Strength`] / 100)]);
  };
  const glowOn = (w: { glow?: unknown } | null | undefined) => {
    const g = glowOf(w);
    return g.text || g.border || g.stripe;
  };
  // Effects, for any widget (also Classic), each on its own and at its own strength (10 to 100, standard 60), in the lane colour (else the
  // accent): the Light trail (a glowing line under the text, short, long or full), the Lane wash (the lane colour bleeding in from a side, a
  // third, half or the whole way) and Outlined text (the value drawn as a glowing outline). widget.effects = { trail, trailStrength,
  // trailLength, wash, washStrength, washFrom, washReach, outline, outlineStrength }; a switch left out takes the theme's: Night Race has the
  // trail and the wash on names and the outline on positions (as its touches of before; a trail switched off then stays off).
  const FX = { min: 10, max: 100, standard: 60 };
  const FX_PARTS: [string, string][] = [
    ['trail', 'Light trail'],
    ['wash', 'Lane wash'],
    ['outline', 'Outlined text']
  ];
  const TRAIL_LENGTHS: [string, string][] = [
    ['short', 'Short'],
    ['long', 'Long'],
    ['full', 'Full width']
  ];
  const WASH_FROM: [string, string][] = [
    ['left', 'Left'],
    ['right', 'Right'],
    ['top', 'Top'],
    ['bottom', 'Bottom']
  ];
  const WASH_REACH: [string, string][] = [
    ['third', 'A third'],
    ['half', 'Half'],
    ['full', 'The whole widget']
  ];
  // the theme's effects for a kind of widget
  const THEME_FX: Record<string, Record<string, string[]>> = {
    nightrace: { trail: [], wash: ['name', 'nickname'], outline: [] } // (2026-12: the lane colour washes into the name; the place is a neon diamond, a touch)
  };
  const themeEffect = (w: SF.Widget, l: SF.WidgetLayout | null | undefined, part: string) => {
    if (!(THEME_FX[of(w, l)]?.[part] || []).includes(w.type)) return false;
    // (a Night Race touch switched off before this was an Effect: the trail took the wash with it, the glow the outline)
    const x = w.themeExtras || {};
    return !(part === 'outline' ? x.glow === false : x.trail === false);
  };
  const pick = (v: unknown, list: [string, string][], fallback: string) => (list.some(x => x[0] === v) ? (v as string) : fallback);
  function effectsOf(w: SF.Widget, l: SF.WidgetLayout | null | undefined) {
    const e = (w && w.effects && typeof w.effects === 'object' ? w.effects : {}) as Record<string, unknown>;
    const on = (part: string) => (typeof e[part] === 'boolean' ? (e[part] as boolean) : themeEffect(w, l, part));
    const strength = (part: string) => clampStrength(e[part + 'Strength'], FX.standard);
    return {
      trail: on('trail'),
      trailStrength: strength('trail'),
      trailLength: pick(e.trailLength, TRAIL_LENGTHS, 'long'),
      wash: on('wash'),
      washStrength: strength('wash'),
      washFrom: pick(e.washFrom, WASH_FROM, 'left'),
      washReach: pick(e.washReach, WASH_REACH, 'half'),
      outline: on('outline'),
      outlineStrength: strength('outline')
    };
  }
  // the effects as CSS custom properties: the strengths 0.1 to 1, where the trail ends (the room it leaves on the right), the wash's angle and
  // reach
  const fxVars = (w: SF.Widget, l: SF.WidgetLayout | null | undefined): [string, string][] => {
    const f = effectsOf(w, l),
      out: [string, string][] = [];
    if (f.trail)
      out.push(
        ['--wfx-trail-s', String(f.trailStrength / 100)],
        ['--wfx-trail-end', { short: '55%', long: '22%', full: '0%' }[f.trailLength]!]
      );
    if (f.wash)
      out.push(
        ['--wfx-wash-s', String(f.washStrength / 100)],
        ['--wfx-wash-dir', { left: '90deg', right: '270deg', top: '180deg', bottom: '0deg' }[f.washFrom]!],
        ['--wfx-wash-reach', { third: '40%', half: '75%', full: '100%' }[f.washReach]!]
      );
    if (f.outline) out.push(['--wfx-outline-s', String(f.outlineStrength / 100)]);
    return out;
  };
  const FX_VARS = ['--wfx-trail-s', '--wfx-trail-end', '--wfx-wash-s', '--wfx-wash-dir', '--wfx-wash-reach', '--wfx-outline-s'];
  const fxOn = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    const f = effectsOf(w, l);
    return f.trail || f.wash || f.outline;
  };
  // the lane colour the effects use: a themed widget has it already (attrs); a Classic one with an effect, or an All-in-One card (its lane
  // edge), gets it here
  const fxLane = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    if (of(w, l) || laneOf(w) === null || !(fxOn(w, l) || root.AllInOne?.TYPES?.has?.(w.type))) return '';
    const c = root.Frame?.laneColour?.(w, l) || '';
    return /^#[0-9a-f]{3,8}$/i.test(c) ? c : '';
  };
  // the colour of the effects, when it is not the lane colour: a widget filled with its lane colour (Classic's lane rows) has them in its text
  // colour, so an outline or a trail does not vanish into the surface (an All-in-One card's lane touches the same)
  const fxColour = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    if (laneOf(w) === null || !(fxOn(w, l) || root.AllInOne?.TYPES?.has?.(w.type))) return '';
    const lane = String(root.Frame?.laneColour?.(w, l) || ''),
      c = root.Widgets?.colorsOf?.(w, l) || {};
    if (!lane || String(c.bg || '').toLowerCase() !== lane.toLowerCase()) return '';
    const ink = String(c.color || '');
    return /^#[0-9a-f]{3,8}$/i.test(ink) ? ink : '#ffffff';
  };
  // the colour of the border that glows: the widget's own border colour (Frame), else the line of its theme (the paint keeps it up to date,
  // as a race-state colour can change it)
  const glowBorder = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    if (!glowOf(w).border) return '';
    // (the widget's real background, so a border shaded from it is the same colour as the one painted)
    const bg = String(root.Widgets?.colorsOf?.(w, l)?.bg || '');
    const c = String(root.Frame?.style?.(bg, w, 'var(--line)', l || {}, 1000)?.borderColor || '');
    return c && !/[;{}<>"']/.test(c) ? c : '';
  };
  // the class of a themed widget (' wt wt-endurance'), its touches that are on (' wt-x-plate'), its glow (' wg-text'), its effects
  // (' wfx-trail') and of a slant
  // (' wt-slant-left'); nothing for a plain Classic widget
  const classOf = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    const t = of(w, l),
      s = slantOf(w, l);
    return (
      (t ? ` wt wt-${t}` : '') +
      extrasOf(w, l, false)
        .filter(x => x.on)
        .map(x => ` wt-x-${x.key}`)
        .join('') +
      (b => b.map(([o, k]) => ` wt-b-${o}-${k}`).join('') + [...new Set(b.map(([o]) => o))].map(o => ` wtb wtb-${o}`).join(''))(
        borrowedOf(w, l)
      ) +
      GLOW_PARTS.map(([k]) => ((glowOf(w) as Record<string, unknown>)[k] ? ` wg-${k}` : '')).join('') +
      (f => FX_PARTS.map(([k]) => ((f as Record<string, unknown>)[k] ? ` wfx-${k}` : '')).join(''))(effectsOf(w, l)) +
      (s ? ` wt-slant-${s}` : '')
    );
  };
  const SAFE_COLOUR = /^(#[0-9a-f]{3,8}|rgba?\([0-9 ,.%]+\))$/i;
  // the tokens as CSS custom properties (--wt-solid: the surface as a plain colour, for what must not be see-through, as an error note)
  const tokenVars = (w: SF.Widget, l: SF.WidgetLayout | null | undefined): [string, string][] => {
    const t = tokens(w, l);
    if (!t) return [];
    const out = (['panel', 'ink', 'muted', 'line', 'accent'] as const)
      .filter(k => t[k] && SAFE_COLOUR.test(t[k]!))
      .map(k => ['--' + k, t[k]!] as [string, string]);
    if (t.panelHex && SAFE_COLOUR.test(t.panelHex)) out.push(['--wt-solid', t.panelHex]);
    return out;
  };
  // A widget that has a surface or a text colour of its own (its own or the lane's background, Fill none, a low opacity, Transparency, its
  // own text colour): the theme's surface touches (the leader's gold, the pin-stripe frame) and title colour stand back for it.
  const ownLook = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    if (!of(w, l) && !borrows(w, l)) return false;
    const F = root.Frame;
    if (!F) return false;
    if (F.hex?.(w.textColor) && (F.typography?.(w)?.textSource === 'custom' || !F.modern?.(w, l))) return true;
    if (F.modern?.(w, l)) {
      const a = F.appearance(w, l);
      return a.source !== 'theme' || a.fill === 'none' || a.surfaceOpacity < 50;
    }
    return !!root.Widgets?.colorsOf?.(w, l)?.bg || Number(F.solidity?.(w, l)) < 0.5;
  };
  // a widget filled with its car colour (the marks in the car colour would not be seen on it)
  const laneFilled = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    const lane = laneOf(w) === null ? '' : String(root.Frame?.laneColour?.(w, l) || '');
    return (
      !!lane &&
      String(root.Widgets?.colorsOf?.(w, l)?.bg || '').toLowerCase() === lane.toLowerCase() &&
      !(Number(root.Frame?.solidity?.(w, l)) < 0.5)
    );
  };
  // what the style sheet needs to know: the kind of widget, its car (1 to 39) and the car's colour
  function attrs(
    w: SF.Widget,
    l: SF.WidgetLayout | null | undefined
  ): { data: { wtK?: string; wtLane?: string; wtOwn?: string; wtFill?: string }; lane: string } {
    if (!of(w, l) && !borrows(w, l)) return { data: {}, lane: '' };
    const lane = laneOf(w);
    const colour = lane === null ? '' : root.Frame?.laneColour?.(w, l) || '';
    return {
      data: {
        wtK: w.type,
        ...(lane === null ? {} : { wtLane: String(lane + 1) }),
        ...(ownLook(w, l) ? { wtOwn: '1' } : {}),
        ...(laneFilled(w, l) ? { wtFill: '1' } : {})
      },
      lane: colour
    };
  }
  // the same as attribute text, for widgets drawn as HTML
  // (2026-12) a standard widget placed as a part of a Widget Studio widget: only the touches switched on for the part (n.themeExtras, saved as
  // '<theme>:<touch>' whatever the theme, none to begin with), in the theme of the widget around it. The part is no panel of its own
  // (widgetstudio.css .wc-part): a touch that restyles a whole widget shows on the part only when it is switched on.
  function partLook(
    n: { component?: string; themeExtras?: Record<string, unknown> } | null | undefined,
    outer: SF.Widget | null | undefined,
    l: SF.WidgetLayout | null | undefined
  ) {
    const ex = (n && n.themeExtras) || {},
      on = Object.keys(ex).filter(k => ex[k] === true && k.includes(':'));
    if (!n || !on.length) return { cls: '', attr: '' };
    const t = of(outer, l),
      te: Record<string, boolean> = {};
    for (const [key] of EXTRAS[t] || []) te[key] = ex[`${t}:${key}`] === true;
    for (const k of on) if (!k.startsWith(t + ':')) te[k] = true;
    const pw = {
      type: String(n.component || ''),
      lane: outer && Number.isInteger(outer.lane) ? outer.lane : null,
      theme: outer && outer.theme,
      themeExtras: te,
      effects: { trail: false, wash: false, outline: false },
      slant: 'none'
    } as unknown as SF.Widget;
    return { cls: ' lw wc-part' + classOf(pw, l), attr: attrText(pw, l) };
  }
  function attrText(w: SF.Widget, l: SF.WidgetLayout | null | undefined) {
    const a = attrs(w, l);
    return `${a.data.wtK ? ` data-wt-k="${esc(a.data.wtK)}"` : ''}${a.data.wtLane ? ` data-wt-lane="${esc(a.data.wtLane)}"` : ''}${a.data.wtOwn ? ' data-wt-own="1"' : ''}${a.data.wtFill ? ' data-wt-fill="1"' : ''}`;
  }
  // (2.6.1) the text on a lane colour (the Endurance car-number plate): dark on a light lane (yellow, white), else white
  function laneInk(hex: string) {
    let h = hex.slice(1);
    if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map(x => x + x).join('');
    const [r, g, b] = [0, 2, 4]
      .map(i => parseInt(h.slice(i, i + 2), 16) / 255)
      .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#111' : '#fff';
  }
  // (the leading ; ends a declaration before it that has none)
  const styleText = (w: SF.Widget, l: SF.WidgetLayout | null | undefined) => {
    const c = attrs(w, l).lane || fxLane(w, l);
    return (
      (c && /^#[0-9a-f]{3,8}$/i.test(c) ? `;--lanec:${c};--lanei:${laneInk(c)};` : '') +
      fxVars(w, l)
        .map(([k, v]) => `;${k}:${v};`)
        .join('') +
      (fc => (fc ? `;--wfx-c:${fc};` : ''))(fxColour(w, l)) +
      (slantOf(w, l) ? `;--wt-slant:${slantShare(w)}%;` : '') +
      glowVars(w)
        .map(([k, v]) => `;${k}:${v};`)
        .join('') +
      (gb => (gb ? `;--wg-border:${gb};` : ''))(glowBorder(w, l)) +
      tokenVars(w, l)
        .map(([k, v]) => `;${k}:${v};`)
        .join('')
    );
  };
  // on a mounted widget element
  function apply(el: HTMLElement, w: SF.Widget, l: SF.WidgetLayout | null | undefined) {
    const a = attrs(w, l);
    if (!el?.dataset) return;
    delete el.dataset.wtK;
    delete el.dataset.wtLane;
    delete el.dataset.wtOwn;
    delete el.dataset.wtFill;
    Object.assign(el.dataset, a.data);
    // (?.: a stand-in page in the tests may lack them)
    const lane = a.lane || fxLane(w, l);
    if (lane && /^#[0-9a-f]{3,8}$/i.test(lane)) {
      el.style?.setProperty?.('--lanec', lane);
      el.style?.setProperty?.('--lanei', laneInk(lane));
    } else {
      el.style?.removeProperty?.('--lanec');
      el.style?.removeProperty?.('--lanei');
    }
    const fc = fxColour(w, l);
    if (fc) el.style?.setProperty?.('--wfx-c', fc);
    else el.style?.removeProperty?.('--wfx-c');
    const fv = fxVars(w, l);
    for (const k of FX_VARS) {
      const v = fv.find(x => x[0] === k);
      if (v) el.style?.setProperty?.(k, v[1]);
      else el.style?.removeProperty?.(k);
    }
    if (slantOf(w, l)) el.style?.setProperty?.('--wt-slant', slantShare(w) + '%');
    else el.style?.removeProperty?.('--wt-slant');
    const gv = glowVars(w);
    for (const k of ['--wg-text-s', '--wg-border-s', '--wg-stripe-s']) {
      const v = gv.find(x => x[0] === k);
      if (v) el.style?.setProperty?.(k, v[1]);
      else el.style?.removeProperty?.(k);
    }
    const gb = glowBorder(w, l);
    if (gb) el.style?.setProperty?.('--wg-border', gb);
    else el.style?.removeProperty?.('--wg-border');
    const vars = tokenVars(w, l);
    for (const k of ['--panel', '--ink', '--muted', '--line', '--accent', '--wt-solid']) {
      const v = vars.find(x => x[0] === k);
      if (v) el.style?.setProperty?.(k, v[1]);
      else el.style?.removeProperty?.(k);
    }
  }
  // the page behind the widgets takes the layout's theme (its colour, glow or paper)
  function canvas(el: HTMLElement | null | undefined, l: SF.WidgetLayout | null | undefined) {
    if (!el?.classList) return;
    THEMES.forEach(([k]) => k && el.classList.remove('wt-canvas-' + k));
    const t = layoutTheme(l);
    if (t) el.classList.add('wt-canvas-' + t);
  }
  // a lap time as seconds: 1.234, 1:02.345 (anything else is not a time)
  const seconds = (text: string) => {
    const m = /^\s*(?:(\d+):)?(\d+(?:\.\d+)?)\s*$/.exec(text || '');
    return m ? Number(m[1] || 0) * 60 + Number(m[2]) : NaN;
  };
  // (a data attribute is only written when it changes: a paint runs many times a second)
  const mark = (el: HTMLElement, key: 'wtP' | 'wtFast' | 'wtLead' | 'wtLeadrow' | 'wtFlash' | 'wtPit' | 'wtClass', v: string | null) => {
    if (v === null) {
      if (key in el.dataset) delete el.dataset[key];
    } else if (el.dataset[key] !== v) el.dataset[key] = v;
  };
  // After a paint: the place of a Position widget (the leader can look different), the Gap widget of the leader (once it has a lap; the gap
  // is empty for every car before its first lap, so that alone does not tell) and the fastest Best lap of the race (of all Best lap widgets,
  // marked on the themed ones).
  // S: the race frame of the paint (carByLane, rowOf), when there is one
  // (2026-12) the place-change flash: a car whose place changed since the last paint (places change when cars cross the line) flashes for
  // 1.2 s, up for a place gained, down for a place lost (also the car that was passed, at once)
  const MOVED = new WeakMap<object, { pos: number; until: number; dir: string }>();
  function flashOf(car: { laps?: unknown[] } | null, pos: number | undefined) {
    if (!car || !Number.isInteger(pos)) return null;
    const now = Date.now(),
      r = MOVED.get(car);
    if (!r) {
      MOVED.set(car, { pos: pos as number, until: 0, dir: '' });
      return null;
    }
    if (pos !== r.pos) {
      r.dir = (pos as number) < r.pos ? 'up' : 'down';
      r.until = now + 1200;
      r.pos = pos as number;
    }
    return now < r.until ? r.dir : null;
  }
  function decorate(
    nodes: { w: SF.Widget; el: HTMLElement; val: HTMLElement; layout?: SF.WidgetLayout }[] | null | undefined,
    S?: { carByLane?: (lane: number) => { laps?: unknown[] } | null; rowOf?: (c: never) => { pos?: number } | undefined } | null
  ) {
    if (!nodes?.length) return;
    const best: { el: HTMLElement; s: number; themed: boolean }[] = [];
    // (2026-12) the standard widget parts of a Widget Studio widget with theme touches (.wc-part) are marked as a placed widget of their kind is,
    // in the lane of the widget around them
    const all = nodes.flatMap(n => {
      const parts = n?.el?.querySelectorAll?.('.wc-part');
      return parts?.length
        ? [
            n,
            ...[...parts].map(el => ({
              w: { type: (el as HTMLElement).dataset.wtK || '', lane: n.w.lane } as unknown as SF.Widget,
              el: el as HTMLElement,
              val: (el.querySelector('.lw-val') as HTMLElement | null) || (el as HTMLElement)
            }))
          ]
        : [n];
    });
    all.forEach(n => {
      if (!n?.el?.dataset) return;
      const themed = !!n.el.classList?.contains?.('wt') || !!n.el.classList?.contains?.('wtb'); // (?.: a stand-in page in the tests may lack it; wtb: a widget that borrows a theme's touch)
      if (n.w.type === 'bestlap') best.push({ el: n.el, s: seconds(n.val.textContent || ''), themed });
      if (!themed) return;
      // (2026-12) every widget of the leader's lane is marked, for a theme's leader row (Night Race lights it gold); the pit state of the car
      // (in the pits, or on its out lap) and its class colour (Multi-Class), for the themes' tags and class band
      if (Number.isInteger(n.w.lane) && S?.carByLane) {
        const lc = S.carByLane(n.w.lane as number) as
          ({ laps?: unknown[]; blockAt?: number | null; outlap?: boolean; classColor?: string } & Record<string, unknown>) | null;
        mark(n.el, 'wtLeadrow', !!lc && !!lc.laps?.length && S?.rowOf?.(lc as never)?.pos === 1 ? '1' : null);
        mark(n.el, 'wtFlash', flashOf(lc, S?.rowOf?.(lc as never)?.pos));
        mark(n.el, 'wtPit', !lc ? null : lc.blockAt !== null && lc.blockAt !== undefined ? 'in' : lc.outlap ? 'out' : null);
        const cc = lc && typeof lc.classColor === 'string' && /^#[0-9a-f]{3,8}$/i.test(lc.classColor) ? lc.classColor : '';
        mark(n.el, 'wtClass', cc ? '1' : null);
        if (cc) n.el.style?.setProperty?.('--wt-class', cc);
      }
      if (n.w.type === 'position') {
        const p = (n.val.querySelector?.('.pnum')?.textContent ?? n.val.textContent ?? '').trim(); // (the number, not the arrow of places gained)
        mark(n.el, 'wtP', /^\d{1,2}$/.test(p) ? p : null);
      } else if (n.w.type === 'gap') {
        const c = Number.isInteger(n.w.lane) && S?.carByLane ? S.carByLane(n.w.lane as number) : null;
        const lead = !!c && !!c.laps?.length && S?.rowOf?.(c as never)?.pos === 1;
        mark(n.el, 'wtLead', lead ? '1' : null);
      }
    });
    const min = Math.min(...best.map(b => (Number.isFinite(b.s) && b.s > 0 ? b.s : Infinity)));
    best.forEach(b => b.themed && mark(b.el, 'wtFast', Number.isFinite(min) && b.s === min ? '1' : null));
  }
  const api = {
    THEMES,
    TOKENS,
    GLOW,
    GLOW_PARTS,
    glowOf,
    FX,
    FX_PARTS,
    TRAIL_LENGTHS,
    WASH_FROM,
    WASH_REACH,
    effectsOf,
    themeEffect,
    glowOn,
    EXTRAS,
    tokens,
    extrasOf,
    borrows,
    ownLook,
    SLANTS,
    ANGLE,
    clean,
    of,
    layoutTheme,
    ownSlant,
    themeSlant,
    slantOf,
    angleOf,
    slantShare,
    classOf,
    attrs,
    attrText,
    partLook,
    styleText,
    apply,
    canvas,
    decorate,
    seconds
  };
  root.WidgetThemes = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var WidgetThemes: typeof WidgetThemesLib;
