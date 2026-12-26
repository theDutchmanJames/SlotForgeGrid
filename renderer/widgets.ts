// The widget register, the layout geometry (moving, resizing, snapping) and the built-in default layout.
// The layout editor and the live timing page both read their widget list from REGISTRY.
const WidgetsLib = (function (root: any) {
  // any: the page's window (or Node's globalThis), read for the sibling modules by name
  const U = 1000; // a layout is always 1000 units wide; its height follows the proportions
  const GRID = 5; // grid size in units
  const CarsM = (typeof module !== 'undefined' ? require!('./cars.js') : root.Cars) as typeof CarsLib; // (SlotForge Grid) cars, colours, the roundel
  const LANES = CarsM.MAX_CARS; // most cars (slots) a layout can use (SlotForge Grid: 39, was 8 lanes)
  const BUILT_IN_LANES = 8; // the rows of the built-in layout "Digital 8" (and the Time Token layout); more cars: "Digital 20" and "Digital 39"
  const MAG = 3; // how close (in units) another widget's edge pulls a moving widget (it was 8 before 1.46.1, wider than one grid step)
  const MIN = 5; // smallest widget size (one grid step: 0.5% of the width; it was 40 before 1.34.1)

  const PM = typeof module !== 'undefined' ? require!('./picmemo.js') : root.PicMemo; // the text of a picture is built once (1.60.2)
  const link = (src: string) => (PM && typeof PM.link === 'function' ? PM.link(src) : src); // a big picture as a short link, once the app has switched that on (1.60.6, picmemo.js): the page is not given the picture itself
  const SITE_AV = PM.site(),
    SITE_IMG = PM.site(),
    SITE_FLAG = PM.site(),
    SITE_FUEL = PM.site(),
    SITE_LIGHTS = PM.site();
  const Dl = typeof module !== 'undefined' ? require!('./delta.js') : root.Delta; // the Delta Timers (what is compared, and the badge)
  const Bo = typeof module !== 'undefined' ? require!('./boardorder.js') : root.BoardOrder; // the order of a leaderboard (Order by)
  const Ww = typeof module !== 'undefined' ? require!('./weatherwidgets.js') : root.WxW; // Weather widget options
  const Tyw = typeof module !== 'undefined' ? require!('./tyrewidgets.js') : root.TyreWidgets; // Tyre Wear widget options
  const Pw = typeof module !== 'undefined' ? require!('./pacewidgets.js') : root.PaceW; // Push & Save widget options
  const Re = typeof module !== 'undefined' ? require!('./engine.js') : root.RaceEngine; // the one way a time is written
  const Ds = typeof module !== 'undefined' ? require!('./distance.js') : root.Distance; // Distance Racing: the distance widgets (the options, the words)
  const Aio = typeof module !== 'undefined' ? require!('./allinone.js') : root.AllInOne;
  const Stw = typeof module !== 'undefined' ? require!('./strategywidgets.js') : root.StrategyWidgets;
  const Pcw = typeof module !== 'undefined' ? require!('./pitwidgets.js') : root.PitWidgets;
  const T = (type: string, label: string, group: string, o: any) => ({
    // any: a kind's own fields (its option list is a loose literal)
    type,
    label,
    group,
    perLane: false,
    w: 150,
    h: 60,
    textSize: 30,
    options: [],
    button: false,
    ...o,
    ...(o.button ? {} : { sample: runtimeSample(type) })
  });
  const TIME_OPTIONS = [{ key: 'holdSeconds', label: 'Show finished lap for (seconds)', type: 'number', default: 3 }];

  const esc = (x?: string | number | null) =>
    String(x ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  // A colour that is put into a style: only plain colour text (#fa0, rgb(1,2,3), var(--accent), a name) gets through, so a damaged or imported file can never add anything else to the page.
  const cssVal = (v?: string) => {
    const t = String(v ?? '').trim();
    return /^[#\w\s.,%()-]{1,60}$/.test(t) && !/url|expression|import|@/i.test(t) ? t : '';
  };
  const frameModule = () => (typeof module !== 'undefined' ? require!('./frame.js') : root.Frame);
  const clampInt = (v: string | number | undefined, lo: number, hi: number, dflt: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
  };

  // Last lap: newest first, top-left; fills a column from the top, then continues in the next column.
  const LAST_OPTIONS = [
    { key: 'lapsPerColumn', label: 'Laps per column', type: 'number', default: 1, min: 1, max: 30, step: 1 },
    { key: 'columns', label: 'Columns (1 to 6)', type: 'number', default: 1, min: 1, max: 6, step: 1 },
    { key: 'lapNumbers', label: 'Show lap numbers (when more than one lap is shown)', type: 'checkbox', default: true },
    { key: 'rowGap', label: 'Space between lap rows', type: 'number', default: 3, min: 0, max: 16, step: 1 },
    {
      key: 'columnGap',
      label: 'Extra space between columns',
      type: 'number',
      default: 0,
      min: 0,
      max: 160,
      step: 1,
      hint: 'Adds space between lap columns. 0 keeps the standard spacing. Scales with the widget; automatic sizing still keeps the laps inside it.'
    },
    { key: 'columnDivider', label: 'Divider between columns', type: 'checkbox', default: true },
    {
      key: 'lapColours',
      label: 'Colour the laps: purple the fastest of the session, green a personal best, yellow slower',
      type: 'checkbox',
      default: false
    },
    {
      key: 'latestLap',
      label: 'Emphasise newest lap',
      type: 'select',
      default: 'row',
      choices: [
        ['row', 'Highlight first row'],
        ['spotlight', 'Separate latest-lap header'],
        ['none', 'No highlight']
      ]
    }
  ];
  // items: lap times as text, or { n: lap number, t: text }
  function lapListHtml(items: any, perColumn: number | undefined, columns?: number, numbers = true, opt: any = {}) {
    // any: a lap's text, or { n, t }: read as either; any: the widget's options (latestLap is tested with includes, which wants a string)
    const per = clampInt(perColumn, 1, 30, 1),
      cols = clampInt(columns, 1, 6, 1),
      shown = items.slice(0, per * cols);
    if (!shown.length) return '–';
    if (per * cols === 1) return esc(shown[0]?.t !== undefined ? shown[0].t : shown[0]); // (a single lap's colour is the widget's text colour: timing.ts)
    const emphasis = ['none', 'spotlight'].includes(opt.latestLap) ? opt.latestLap : 'row',
      gap = clampInt(opt.rowGap, 0, 16, 3),
      columnGap = clampInt(opt.columnGap, 0, 160, 0);
    const row = (it: any, latest = false) =>
      // any: an item of items
      `<span class="lli${latest ? ' ll-newest' : ''}${it.c ? ' llc llc-' + esc(it.c) : ''}">${numbers && it.n !== undefined ? `<span class="lln">${esc(it.n)}</span>` : ''}<span class="llt">${esc(it.t !== undefined ? it.t : it)}</span></span>`;
    const spotlight = emphasis === 'spotlight',
      rest = spotlight ? shown.slice(1) : shown,
      rows = Math.min(per, rest.length),
      chunks = [];
    for (let i = 0; i < rest.length; i += rows)
      chunks.push(
        `<span class="llcol">${rest
          .slice(i, i + rows)
          .map((it: any, j: number) => row(it, !spotlight && emphasis === 'row' && i + j === 0)) // any: an item of items
          .join('')}</span>`
      );
    return `<span class="ll ll-layout${opt.columnDivider === false ? '' : ' ll-dividers'}" style="--ll-gap:${gap};--ll-column-gap:${columnGap};--ll-cols:${chunks.length || 1}">${spotlight ? `<span class="ll-latest"><small>Latest lap</small>${row(shown[0])}</span>` : ''}<span class="ll-columns">${chunks.join('')}</span></span>`;
  }

  // Custom text widgets: a line of text with {variables}. Unknown {words} stay as typed so a typo is easy to see.
  const TEXT_LANE_VARS = [
    ['name', 'Driver name'],
    ['nickname', 'Nickname'],
    ['callsign', 'Callsign'],
    ['team', 'Team name'],
    ['car', 'Slotcar'],
    ['lane', 'Car number'],
    ['position', 'Position'],
    ['lap', 'Current lap'],
    ['laps', 'Laps completed'],
    ['laptime', 'Current lap time'],
    ['last', 'Last lap'],
    ['best', 'Best lap'],
    ['avg', 'Average lap'],
    ['median', 'Median lap'],
    ['record', 'Personal record lap'],
    ['gap', 'Gap to leader'],
    ['fuel', 'Fuel left (litres)'],
    ['fuelpct', 'Fuel left (%)'],
    ['bop', 'Balance of Power (\u221220% hindered, +10% helped, a dash when it is off)'],
    ['penpoints', 'Penalty points'],
    ['pentime', 'Penalty time'],
    ['champ', 'Championship points'],
    ['pits', 'Pit stops made'],
    ['tyre', 'Tyres of the car (Soft, Wet...)'],
    ['grip', 'The grip the weather leaves the car on its tyre (78% · brake 55; 100% at full grip)'],
    ['pit', 'Last pit stop time'],
    ['speed', 'Speed (scaled km/h)'],
    ['speedreal', 'Speed (real km/h)'],
    ['damage', 'Damage points (Damage System)'],
    ['damagelevel', 'Damage level (Light damage, Heavy damage...)'],
    ['repairs', 'Repairs made (Damage System)'],
    ['failure', 'Car failure now (Slow Puncture; No failure; a dash in a race without Car Failures)'],
    ['failures', 'Failures the car has had (Car Failures)'],
    ['distance', 'Distance driven (84 m), or the track has no length: a dash'],
    ['distleft', 'Distance to go to the finish (19 m; a dash in a race with no laps or distance)'],
    ['lapstogo', 'Laps to go (a dash in a race with no laps or distance)'],
    ['nextdriver', 'Next driver of the team (Endurance Race)'],
    ['swap', 'Time to the next driver swap (Endurance Race)'],
    ['stint', 'How long the driver has been at the wheel (Endurance Race)'],
    ['ghostdelta', "Last lap minus the ghost car's pace (−0.212: faster; a dash without a ghost)"],
    ['ghostbeaten', 'Laps that beat the ghost car, of the laps driven (9/13)'],
    ['oxinfo', 'What the oXigen controller says: On track, In the pit lane, Off the track 3 s (empty without oXigen)'],
    ['oxpush', 'Push-to-pass now (PUSH 4 s; empty when not pushing)'],
    ['kers', 'KERS of the car (65 %, READY, BOOST 3 s; empty without KERS)']
  ];
  const TEXT_RACE_VARS = [
    ['clock', 'Race clock (counting up)'],
    ['timeleft', 'Time left'],
    ['lapsleft', 'Laps left'],
    ['lapstotal', 'Lap limit'],
    ['racedistance', 'Distance of the race (a dash when the race is not set to a distance)'],
    ['leader', 'Leader'],
    ['flag', 'Flag / race state'],
    ['heat', 'Heat'],
    ['track', 'Track name'],
    ['session', 'Race setup name'],
    ['type', 'Session type'],
    ['sessionrecord', 'Session record lap'],
    ['sessionrecordby', 'Session record driver'],
    ['trackrecord', 'Track record lap'],
    ['trackrecordby', 'Track record driver'],
    ['yellowtarget', 'Yellow flag target lap time (empty when there is none)'],
    ['ghosttarget', "The ghost car's pace now (a dash without a ghost)"],
    ['ghostlast', "The ghost car's last lap"],
    ['ghostlaps', "The ghost car's laps"],
    ['ghostgap', "The ghost car's gap to the leader (+1 lap, +0.512)"],
    ['ghoststate', 'The ghost car: On track, Stands, Deslotted or In'],
    ['pacecar', 'Pace car out (Carrera) or Pace speed (oXigen under yellow); empty when not'],
    ['oxlanes', 'oXigen lane changes: Lanes locked or Lanes free (empty without the race rules)'],
    ['oxpower', 'oXigen track power (100 %; empty without the race rules)'],
    ['weather', 'Weather now (Dry, Cloudy, Wet, Clearing; a dash without a weather system)'],
    ['nextweather', 'The next change of the weather and when (Rain in 3 laps; empty when there is none)'],
    ['drying', 'The drying track (Drying 50%) or the wet tolerance (Deslots × 0.5); empty otherwise'],
    ['tracktemp', 'Track temperature (30 \u00B0C)'],
    ['airtemp', 'Air temperature (24 \u00B0C)'],
    ['windspeed', 'Wind speed (10 km/h)'],
    ['winddir', 'Wind direction (SW)']
  ];
  const TEXT_LANE_DEFAULT = '{position}. {name}  {best}',
    TEXT_RACE_DEFAULT = '{timeleft} left';
  const fillText = (text: string, vars: Record<string, unknown>) =>
    esc(String(text ?? '')).replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k] ?? '') : m));
  const textOpts = (vars: string[][], dflt: string) => [
    { key: 'text', label: 'Text, with {variables}', type: 'text', default: dflt },
    { key: 'vars', label: 'Variables: ' + vars.map((v: string[]) => '{' + v[0] + '} ' + v[1]).join(', '), type: 'note' }
  ];

  // (2026-12) The Light style of the Start Lights: Original (the round lights, coloured by the theme's accent in the countdown), or a picture
  // of its own drawn in the colour of the race state: Gantry (two lamps per light in housings on a beam), LED cluster, Light bar, Neon rings,
  // Classic bulbs and Tower (the five lights one above the other). Each is one picture that scales to the widget; a picture set wins.
  const LIGHT_STYLES: [string, string][] = [
    ['theme', "The widget theme's own"],
    ['classic', 'Original'],
    ['gantry', 'Gantry'],
    ['led', 'LED cluster'],
    ['bar', 'Light bar'],
    ['neon', 'Neon rings'],
    ['bulbs', 'Classic bulbs'],
    ['tower', 'Tower'],
    ['ledbeam', 'LED beam (Endurance)'],
    ['scoreboard', 'Scoring board (Endurance)'],
    ['enamel', 'Enamel board (Heritage)'],
    ['neongate', 'Neon gate (Night Race)']
  ];
  // (2026-12) the start lights, flag and clock of each widget theme: a widget that has no style of its own (or "The widget theme's own")
  // takes its theme's; Classic keeps the look of before
  const THEME_LIGHTS: Record<string, string> = { grandprix: 'gantry', endurance: 'ledbeam', heritage: 'enamel', nightrace: 'neongate' };
  const THEME_FLAGS: Record<string, string> = { grandprix: 'chip', endurance: 'band', heritage: 'cloth', nightrace: 'flood' };
  const THEME_CLOCKS: Record<string, string> = { grandprix: 'gpplate', endurance: 'scoring', heritage: 'drums', nightrace: 'trail' };
  const themeStyle = (raw: unknown, theme: string, map: Record<string, string>) =>
    (!raw || raw === 'theme') && map[theme] ? map[theme] : '';
  // ("The widget theme's own" is no look by itself: without a theme it is Original)
  const lightStyleOf = (opt: SF.WidgetOptions | null | undefined) =>
    opt?.lightStyle !== 'theme' && LIGHT_STYLES.some(x => x[0] === opt?.lightStyle) ? (opt!.lightStyle as string) : 'classic';
  // (a colour as it may sit in an id: the definitions of a picture are named after their style and colour, so two widgets that share a
  // name share the same definitions)
  const idOf = (style: string, c: string) => 'sl-' + style + '-' + c.replace(/[^0-9a-z]/gi, '');
  const LIGHT_DRAW: Record<string, (on: number, c: string) => string> = {
    // Endurance A: one housing, a navy header with the count, five square panels of 5 x 5 LEDs
    ledbeam: (n, c) =>
      `<svg class="slsvg slsvg-ledbeam" viewBox="44 38 378 82" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Start lights">${[
        0, 1, 2, 3, 4
      ]
        .map(i => {
          const x = 52 + i * 74,
            on = i < n;
          let dots = '';
          for (let r = 0; r < 5; r++)
            for (let q = 0; q < 5; q++) dots += `<circle cx="${x + 9 + q * 11}" cy="${57 + r * 11}" r="4" fill="${on ? c : '#1a2235'}"/>`;
          return `<rect x="${x}" y="46" width="66" height="66" rx="6" fill="#060c17" stroke="#1a2c48" stroke-width="2"/>${on ? `<rect x="${x}" y="46" width="66" height="66" rx="6" fill="none" stroke="${c}" stroke-opacity=".35" stroke-width="6" style="filter:blur(4px)"/>` : ''}${dots}`;
        })
        .join('')}</svg>`,
    // Endurance B: the white scoring board, a navy header with the count, round lamps in square bezels, the gold edge
    scoreboard: (n, c) =>
      `<svg class="slsvg slsvg-scoreboard" viewBox="46 40 374 78" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Start lights">${[
        0, 1, 2, 3, 4
      ]
        .map(i => {
          const x = 52 + i * 74,
            on = i < n;
          return `<rect x="${x}" y="46" width="66" height="66" rx="8" fill="#0c1a2e" stroke="#2b5c94" stroke-width="3"/><circle cx="${x + 33}" cy="79" r="23" fill="${on ? c : '#16243a'}"${on ? ` style="filter:drop-shadow(0 0 8px ${c})"` : ''}/>${on ? `<circle cx="${x + 27}" cy="72" r="7" fill="#fff" opacity=".45"/>` : ''}`;
        })
        .join('')}</svg>`,
    // Heritage: a riveted enamel board, bulbs in brass rims
    enamel: (n, c) =>
      `<svg class="slsvg slsvg-enamel" viewBox="31 31 398 78" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Start lights">${[
        0, 1, 2, 3, 4
      ]
        .map(i => {
          const x = 70 + i * 80,
            on = i < n;
          return `<circle cx="${x}" cy="70" r="33" fill="#6d5426"/><circle cx="${x}" cy="70" r="30" fill="#b08d4a"/><circle cx="${x}" cy="70" r="25" fill="${on ? c : '#2c3c5c'}"${on ? ` style="filter:drop-shadow(0 0 7px ${c})"` : ''}/><circle cx="${x - 8}" cy="61" r="7" fill="#fff" opacity="${on ? '.45' : '.12'}"/>`;
        })
        .join('')}</svg>`,
    // Night Race: the neon gate, five tall glass prisms with cut corners; a lit light floods its whole prism, a white-hot neon line in it
    // (read from across the room: blocks of light, not dots); the header counts the lights
    neongate: (n, c) => {
      const id = idOf('neongate', c);
      return `<svg class="slsvg slsvg-neongate" viewBox="2 28 456 120" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Start lights"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".3" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity=".82"/></linearGradient><filter id="${id}-f" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="6"/></filter><filter id="${id}-c" x="-300%" y="-20%" width="700%" height="140%"><feGaussianBlur stdDeviation="2.5"/></filter></defs>${[
        0, 1, 2, 3, 4
      ]
        .map(i => {
          const x = 12 + i * 90,
            on = i < n,
            d = `M${x + 10} 34H${x + 76}V130L${x + 66} 140H${x}V44Z`;
          return on
            ? `<path d="${d}" fill="${c}" opacity=".7" filter="url(#${id}-f)"/><path class="sl on" d="${d}" style="fill:url(#${id})" stroke="#fff" stroke-opacity=".7" stroke-width="2"/><path d="M${x + 10} 34H${x + 40}L${x} 74V44Z" fill="#fff" opacity=".16"/><rect x="${x + 35}" y="56" width="6" height="62" rx="3" fill="#fff" filter="url(#${id}-c)"/><rect x="${x + 36}" y="56" width="4" height="62" rx="2" fill="#fff"/>`
            : `<path class="sl" d="${d}" style="fill:rgba(30,8,20,.5)" stroke="${c}" stroke-opacity=".5" stroke-width="2"/><rect x="${x + 36}" y="56" width="4" height="62" rx="2" fill="${c}" opacity=".22"/>`;
        })
        .join('')}</svg>`;
    },
    // (2026-12) five pods of two lamps, each its own picture in a row under the beam: the pods grow with the widget's height and the room
    // between them spreads with its width (one picture of the whole gantry kept the lamps small in a wide widget)
    gantry: (n, c) => {
      const id = idOf('gantry', c);
      const defs = `<defs><radialGradient id="${id}" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".25" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity=".85"/></radialGradient><filter id="${id}-f" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter></defs>`;
      return `<span class="slsvg slsvg-gantry slrow" role="img" aria-label="Start lights">${[0, 1, 2, 3, 4]
        .map(i => {
          const on = i < n;
          return `<svg class="slpod" viewBox="-6 -4 96 152" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${i ? '' : defs}<rect x="35" y="-4" width="14" height="10" fill="#2a2f36"/><rect x="0" y="4" width="84" height="140" rx="14" fill="#0b0d10" stroke="#30363f" stroke-width="3"/>${[
            40, 108
          ]
            .map(
              cy =>
                `${on ? `<circle cx="42" cy="${cy}" r="33" fill="${c}" filter="url(#${id}-f)" opacity=".9"/>` : ''}<circle class="sl${on ? ' on' : ''}" cx="42" cy="${cy}" r="28" style="fill:${on ? `url(#${id})` : `color-mix(in srgb,${c} 18%,#0b0d10)`}" stroke="#05060a" stroke-width="3"/>`
            )
            .join('')}</svg>`;
        })
        .join('')}</span>`;
    },
    led: (n, c) => {
      const id = idOf('led', c),
        pts: [number, number][] = [];
      for (let r = -3; r <= 3; r++)
        for (let q = -3; q <= 3; q++) {
          const x = q * 11 + (r & 1 ? 5.5 : 0),
            y = r * 9.6;
          if (x * x + y * y <= 33 * 33) pts.push([x, y]);
        }
      return `<svg class="slsvg slsvg-led" viewBox="-6 -6 532 122" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Start lights"><defs><filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4"/></filter></defs>${[
        0, 1, 2, 3, 4
      ]
        .map(i => {
          const cx = 52 + i * 104,
            on = i < n;
          return `<circle class="sl${on ? ' on' : ''}" cx="${cx}" cy="55" r="47" style="fill:#07080b" stroke="#2d333c" stroke-width="3"/>${on ? `<g filter="url(#${id})">${pts.map(([x, y]) => `<circle cx="${cx + x}" cy="${55 + y}" r="4.6" fill="${c}"/>`).join('')}</g>` : ''}${pts.map(([x, y]) => `<circle cx="${cx + x}" cy="${55 + y}" r="3.6" style="fill:${on ? `color-mix(in srgb,${c} 70%,#fff)` : '#1c2027'}"/>`).join('')}`;
        })
        .join('')}</svg>`;
    },
    bar: (n, c) => {
      const id = idOf('bar', c);
      return `<svg class="slsvg slsvg-bar" viewBox="-6 0 532 90" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Start lights"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in srgb,${c} 55%,#fff)"/><stop offset=".45" stop-color="${c}"/><stop offset="1" style="stop-color:color-mix(in srgb,${c} 70%,#000)"/></linearGradient><filter id="${id}-f" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="6"/></filter></defs><rect x="2" y="12" width="516" height="66" rx="14" fill="#07080b" stroke="#2d333c" stroke-width="3"/>${[
        0, 1, 2, 3, 4
      ]
        .map(i => {
          const x = 14 + i * 100,
            on = i < n;
          return `${on ? `<rect x="${x}" y="24" width="92" height="42" rx="7" fill="${c}" filter="url(#${id}-f)" opacity=".85"/>` : ''}<rect class="sl${on ? ' on' : ''}" x="${x}" y="24" width="92" height="42" rx="7" style="fill:${on ? `url(#${id})` : `color-mix(in srgb,${c} 18%,#0b0d10)`}"/>${on ? `<rect x="${x + 6}" y="28" width="80" height="7" rx="3.5" fill="#fff" opacity=".35"/>` : ''}`;
        })
        .join('')}</svg>`;
    },
    neon: (n, c) => {
      const id = idOf('neon', c);
      return `<svg class="slsvg slsvg-neon" viewBox="-6 -6 532 122" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Start lights"><defs><filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter></defs>${[
        0, 1, 2, 3, 4
      ]
        .map(i => {
          const cx = 52 + i * 104;
          return i < n
            ? `<circle cx="${cx}" cy="55" r="40" fill="none" stroke="${c}" stroke-width="9" filter="url(#${id})"/><circle cx="${cx}" cy="55" r="30" fill="${c}" opacity=".28" filter="url(#${id})"/><circle class="sl on" cx="${cx}" cy="55" r="40" style="fill:none;stroke:color-mix(in srgb,${c} 55%,#fff)" stroke-width="4"/><circle cx="${cx}" cy="55" r="22" fill="${c}" opacity=".9" filter="url(#${id})"/><circle cx="${cx}" cy="55" r="12" style="fill:color-mix(in srgb,${c} 40%,#fff)"/>`
            : `<circle class="sl" cx="${cx}" cy="55" r="40" style="fill:none;stroke:color-mix(in srgb,${c} 30%,#2a2f38)" stroke-width="4"/>`;
        })
        .join('')}</svg>`;
    },
    bulbs: (n, c) => {
      const id = idOf('bulbs', c);
      return `<svg class="slsvg slsvg-bulbs" viewBox="-6 -6 532 122" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Start lights"><defs><linearGradient id="${id}-c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6f8"/><stop offset=".45" stop-color="#8d949c"/><stop offset=".7" stop-color="#d9dde1"/><stop offset="1" stop-color="#5d646c"/></linearGradient><radialGradient id="${id}-o" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#fffbe8"/><stop offset=".3" style="stop-color:color-mix(in srgb,${c} 75%,#fff6c8)"/><stop offset="1" style="stop-color:color-mix(in srgb,${c} 80%,#000)"/></radialGradient><radialGradient id="${id}-x" cx=".38" cy=".32" r=".8"><stop offset="0" style="stop-color:color-mix(in srgb,${c} 35%,#555)"/><stop offset="1" style="stop-color:color-mix(in srgb,${c} 20%,#0b0b0b)"/></radialGradient><filter id="${id}-f" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="8"/></filter></defs>${[
        0, 1, 2, 3, 4
      ]
        .map(i => {
          const cx = 52 + i * 104,
            on = i < n;
          return `${on ? `<circle cx="${cx}" cy="55" r="44" fill="${c}" opacity=".55" filter="url(#${id}-f)"/>` : ''}<circle cx="${cx}" cy="55" r="44" fill="url(#${id}-c)"/><circle cx="${cx}" cy="55" r="36" fill="#101214"/><circle class="sl${on ? ' on' : ''}" cx="${cx}" cy="55" r="33" style="fill:url(#${id}-${on ? 'o' : 'x'})"/><ellipse cx="${cx - 11}" cy="42" rx="10" ry="6" fill="#fff" opacity="${on ? 0.7 : 0.25}" transform="rotate(-30 ${cx - 11} 42)"/>`;
        })
        .join('')}</svg>`;
    },
    tower: (n, c) => {
      const id = idOf('tower', c);
      return `<svg class="slsvg slsvg-tower" viewBox="0 -6 120 532" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Start lights"><defs><filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="7"/></filter></defs><rect x="14" y="4" width="92" height="512" rx="20" fill="#07080b" stroke="#2d333c" stroke-width="3"/>${[
        0, 1, 2, 3, 4
      ]
        .map(i => {
          const cy = 56 + i * 102,
            on = i < n;
          return `${on ? `<circle cx="60" cy="${cy}" r="38" fill="${c}" filter="url(#${id})" opacity=".85"/>` : ''}<circle class="sl${on ? ' on' : ''}" cx="60" cy="${cy}" r="34" style="fill:${on ? c : `color-mix(in srgb,${c} 18%,#0b0d10)`}" stroke="#05060a" stroke-width="3"/>${on ? `<circle cx="50" cy="${cy - 10}" r="9" fill="#fff" opacity=".45"/>` : ''}`;
        })
        .join('')}</svg>`;
    }
  };
  // The start lights: five circles drawn as one picture that scales to the widget, so they stay round at any size or shape.
  // pics: { on, off } pictures from a picture set (a light without a picture is drawn as a plain circle)
  // pics: { on, off } (one lit and one unlit picture for all five lights), or { pick(i, lit) } that gives the picture of light i (0 to 4), as the picture grid of a set does
  // (2026-12: room around the five lights, so they keep clear of the widget's edges)
  // style: a Light style (LIGHT_STYLES); a style of its own is drawn in the colour (the countdown's red without one), unless a picture set has
  // pictures for the lights
  // (2026-12) the moment after the start, for 3 s, on the theme boards
  const LIGHT_GO: Record<string, string> = {
    gantry: `<svg class="slsvg slsvg-go" viewBox="0 0 460 140" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Lights out"><rect width="460" height="140" rx="4" fill="#fff"/><rect width="16" height="140" fill="#e10600"/><text x="40" y="54" font-family="SF Titillium,Segoe UI,sans-serif" font-weight="700" font-size="17" letter-spacing="3" fill="#606066">LIGHTS OUT</text><text x="38" y="104" font-family="SF Titillium,Segoe UI,sans-serif" font-weight="900" font-size="46" fill="#15151e">AND AWAY WE GO</text></svg>`,
    ledbeam: `<svg class="slsvg slsvg-go" viewBox="0 0 460 140" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Green"><rect width="460" height="140" rx="4" fill="#21c25a"/><rect y="134" width="460" height="6" fill="#0b6a2c"/><text x="230" y="90" text-anchor="middle" font-family="SF Inter,Segoe UI,sans-serif" font-style="italic" font-weight="900" font-size="54" fill="#06210c">GREEN · GO</text></svg>`,
    scoreboard: `<svg class="slsvg slsvg-go" viewBox="0 0 460 140" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Green"><rect width="460" height="140" rx="4" fill="#f3f5f8"/><rect y="134" width="460" height="6" fill="#21c25a"/><text x="230" y="44" text-anchor="middle" font-family="SF Inter,Segoe UI,sans-serif" font-weight="800" font-size="14" letter-spacing="2.5" fill="#5b6b82">START</text><text x="230" y="102" text-anchor="middle" font-family="SF Inter,Segoe UI,sans-serif" font-style="italic" font-weight="900" font-size="54" fill="#0c1a2e">GREEN · GO</text></svg>`,
    enamel: `<svg class="slsvg slsvg-go" viewBox="0 0 460 140" preserveAspectRatio="xMidYMid meet" role="img" aria-label="They're off"><path d="M0 8 H460 L428 70 L460 132 H0 L32 70 Z" fill="#c8322b"/><path d="M14 20 H440 L412 70 L440 120 H14 L42 70 Z" fill="none" stroke="#f7eedb" stroke-width="2"/><text x="230" y="90" text-anchor="middle" font-family="SF Barlow Condensed,Bahnschrift,sans-serif" font-style="italic" font-weight="900" font-size="58" fill="#f7eedb" stroke="#1d2a44" stroke-width="1.5" paint-order="stroke">THEY'RE OFF!</text></svg>`,
    neongate: `<svg class="slsvg slsvg-go" viewBox="2 28 456 120" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Go"><defs><filter id="sl-ng-go" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="7"/></filter></defs>${[
      0, 1, 2, 3, 4
    ]
      .map(i => {
        const x = 12 + i * 90;
        return `<path d="M${x + 10} 34H${x + 76}V130L${x + 66} 140H${x}V44Z" fill="#19e07a" stroke="#c8ffe0" stroke-opacity=".8" stroke-width="2"/>`;
      })
      .join(
        ''
      )}<text x="230" y="118" text-anchor="middle" font-family="SF Chakra Petch,Segoe UI,sans-serif" font-weight="700" font-size="96" letter-spacing="6" fill="#19e07a" filter="url(#sl-ng-go)">GO</text><text x="230" y="118" text-anchor="middle" font-family="SF Chakra Petch,Segoe UI,sans-serif" font-weight="700" font-size="96" letter-spacing="6" fill="#fff" stroke="#03361b" stroke-width="5" paint-order="stroke">GO</text></svg>`
  };
  const lightsGoHtml = (style: string) => LIGHT_GO[style] || '';
  const lightsHtml = (on: number, pics: SF.StartLightPictures | null | undefined, color?: string, style = 'classic', word = '') => {
    void word; // (2026-12: the theme boards draw only their lights now; the word is kept in the memo key below)
    const lit = (i: number) => i < on,
      srcs = [0, 1, 2, 3, 4].map(i =>
        pics ? (typeof pics.pick === 'function' ? pics.pick(i, lit(i)) : lit(i) ? pics.on : pics.off) : undefined
      ); // (what picture each light has, looked at before the text is made: 1.60.2)
    const draw = LIGHT_DRAW[style];
    if (draw && !srcs.some(Boolean)) {
      const c = /^#[0-9a-f]{3,8}$/i.test(String(cssVal(color) || '')) ? String(cssVal(color)) : '#d62828';
      return PM.once(SITE_LIGHTS, [on, c, style, word], () => draw(Math.max(0, Math.min(5, Number(on) || 0)), c));
    }
    return PM.once(
      SITE_LIGHTS,
      [on, cssVal(color), ...srcs.map(x => x || '')],
      () =>
        `<svg class="slsvg" viewBox="-18 -16 536 132" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Start lights">${[
          0, 1, 2, 3, 4
        ]
          .map(i => {
            const src = srcs[i],
              cls = 'sl' + (lit(i) ? ' on' : '');
            return src
              ? `<image class="${cls}" href="${esc(link(src))}" x="${i * 100 + 4}" y="4" width="92" height="92" preserveAspectRatio="xMidYMid meet"/>`
              : `<circle class="${cls}" cx="${50 + i * 100}" cy="50" r="42"${lit(i) && cssVal(color) ? ` style="fill:${cssVal(color)}"` : ''}/>`;
          })
          .join('')}</svg>`
    );
  };
  // The Race flag widget's pictures, drawn like the pictures on the Live Race tiles (24 x 24, a rounded line in the text colour) with the colour of the
  // flag filled in: a waving flag on a pole (it can be mirrored, for a flag on the right of the page) or a round LED. One picture that scales to the widget
  // (the lights do the same). The chequered flag of the end of a heat or race is cut from the same curve as the cloth, so the squares bend with it.
  const FLAG_COLORS = { ready: '#4c9aff', running: '#2ecc40', paused: '#8a93a0', yellow: '#ffd400', red: '#d62828' };
  const FLAG_NAMES = {
    ready: 'Pre-Race',
    running: 'Racing (green flag)',
    paused: 'Paused',
    between: 'Heat finished (chequered flag)',
    finished: 'Finished (chequered flag)',
    yellow: 'Yellow flag',
    red: 'Red flag'
  };
  const FLAG_STYLES = [
    ['theme', "The widget theme's own"],
    ['flags', 'Flags'],
    ['leds', 'LEDs'],
    ['text', 'Text (uses Race-state colours)'],
    ['images', 'Image set (made under Customization > Picture sets)'],
    ['chip', 'Race-control chip (Grand Prix TV)'],
    ['band', 'Flag on a plate (Endurance)'],
    ['cloth', 'Painted cloth flag (Heritage)'],
    ['flood', 'Flooded glass (Night Race)']
  ];
  // What the widget shows. A widget made before there was a choice: a picture set or pictures of its own mean "images", the old "text" choice stays text, the rest is flags.
  const flagStyleOf = (o: SF.WidgetOptions | null | undefined) => {
    o = o || {};
    if (FLAG_STYLES.some(x => x[0] === o.flagStyle)) return o.flagStyle;
    return o.imageSet || ['ready', 'running', 'paused', 'between', 'finished', 'yellow', 'red'].some(k => o['img_' + k])
      ? 'images'
      : o.flagShow === 'text'
        ? 'text'
        : 'flags';
  };
  // (2026-12) the theme flags: the race state's word and its call, drawn the theme's way
  const FLAG_WORDS: Record<string, [string, string]> = {
    ready: ['READY', 'Pre-race'],
    countdown: ['READY', 'Starting'],
    running: ['GREEN', 'Track clear'],
    paused: ['PAUSED', 'Cars stopped'],
    between: ['CHEQUERED', 'Heat finished'],
    finished: ['CHEQUERED', 'Finish'],
    yellow: ['YELLOW', 'Slow down'],
    red: ['RED', 'Race stopped']
  };
  const FLAG_TINT: Record<string, [string, string]> = {
    ready: ['#4c9aff', '#fff'],
    countdown: ['#4c9aff', '#fff'],
    running: ['#2bd94a', '#06210c'],
    paused: ['#8a93a0', '#fff'],
    yellow: ['#ffd600', '#111'],
    red: ['#e10600', '#fff']
  };
  const chequer = (id: string, a: string, b: string, size = 10) =>
    `<pattern id="${id}" width="${size * 2}" height="${size * 2}" patternUnits="userSpaceOnUse"><rect width="${size * 2}" height="${size * 2}" fill="${a}"/><rect width="${size}" height="${size}" fill="${b}"/><rect x="${size}" y="${size}" width="${size}" height="${size}" fill="${b}"/></pattern>`;
  // (Night Race: the glass floods with the flag colour, one big word; the colour alone tells the state from the back of the room)
  const FLOOD_WORDS: Record<string, [string, string]> = {
    ready: ['READY', 'Pre-race'],
    countdown: ['READY', 'Starting'],
    running: ['GREEN', 'Track clear'],
    last: ['LAST LAP', 'One to go'],
    paused: ['PAUSED', 'Cars stopped'],
    yellow: ['YELLOW', 'No overtaking'],
    sc: ['SAFETY CAR', 'Hold position'],
    red: ['RED FLAG', 'Race stopped'],
    fin: ['FINISH', '']
  };
  function themeFlagHtml(style: string, st: string, sc = false, last = false) {
    if (style === 'flood') {
      const key =
        st === 'between' || st === 'finished'
          ? 'fin'
          : st === 'yellow' && sc
            ? 'sc'
            : st === 'running' && last
              ? 'last'
              : FLOOD_WORDS[st]
                ? st
                : 'ready';
      const [word, call] = FLOOD_WORDS[key];
      return `<span class="fl3 fl3-nr" data-st="${key}"><b>${esc(word)}</b>${call ? `<small>${esc(call)}</small>` : ''}</span>`;
    }
    const [word0, call0] = FLAG_WORDS[st] || FLAG_WORDS.ready,
      fin = st === 'between' || st === 'finished',
      word = st === 'yellow' && sc ? (style === 'chip' ? 'SC' : style === 'band' ? 'FULL COURSE YELLOW' : 'YELLOW') : word0,
      call = st === 'yellow' && sc ? (style === 'band' ? 'Safety car · no overtaking' : 'Safety car') : call0,
      [bg, ink] = FLAG_TINT[st] || FLAG_TINT.ready;
    const stKey = fin ? 'fin' : st === 'yellow' && sc ? 'sc' : st;
    if (style === 'chip')
      return `<span class="fl3 fl3-chip" data-st="${esc(stKey)}"><b style="background:${fin ? '#fff' : bg};color:${fin ? '#15151e' : ink}">${fin ? '<i class="fl3-chq"></i>' : esc(word)}</b><span>${esc(call.toUpperCase())}</span></span>`;
    const pole = `<path d="M5 3v19h2v-7c3-1 5 1 8 1s4-1 4-1V5s-1 1-4 1-5-2-8-1V3z"/>`;
    if (style === 'band')
      return `<span class="fl3 fl3-band" data-st="${esc(stKey)}"><i style="background:${fin ? 'repeating-conic-gradient(#fff 0 25%,#0c1a2e 0 50%) 0 0/.5em .5em' : bg}">${fin ? '' : `<svg viewBox="0 0 24 24" fill="${ink}">${pole}</svg>`}</i><span><b>${esc(fin ? 'CHEQUERED' : word)}</b><small>${esc(call)}</small></span></span>`;
    // Heritage: a painted cloth flag on a wooden pole, its call typed below
    const fill = fin ? 'url(#fl3-chq-he)' : { running: '#2e9e4e', yellow: '#f2c230', red: '#c8322b', paused: '#8a93a0' }[st] || '#3b6fb6';
    return `<span class="fl3 fl3-cloth"><svg viewBox="0 0 260 130" role="img" aria-label="${esc(word)}"><defs>${chequer('fl3-chq-he', '#f7eedb', '#1d2a44')}<linearGradient id="fl3-fold" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".22"/><stop offset=".3" stop-color="#fff" stop-opacity=".16"/><stop offset=".55" stop-color="#000" stop-opacity=".16"/><stop offset=".8" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></linearGradient></defs><rect x="20" y="6" width="8" height="122" rx="2" fill="#6b4a2a"/><circle cx="24" cy="6" r="6" fill="#b08d4a"/><path d="M28 12 C100 -4 160 34 240 14 L240 96 C160 116 100 78 28 94 Z" fill="${fill}" stroke="#1d2a44" stroke-width="3"/><path d="M28 12 C100 -4 160 34 240 14 L240 96 C160 116 100 78 28 94 Z" fill="url(#fl3-fold)"/></svg><small>${esc((fin ? 'Chequered' : word.charAt(0) + word.slice(1).toLowerCase()) + ' · ' + call)}</small></span>`;
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const chequeredStates = ['between', 'finished'],
    isChequered = (st: string) => chequeredStates.includes(st),
    fillOf = (st: string) => (isChequered(st) ? '#fff' : (FLAG_COLORS as Record<string, string>)[st] || FLAG_COLORS.ready);
  const svg = (label: string, inner: string) =>
    `<svg class="flagsvg" viewBox="2.5 2 17 21" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(label)}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  const flagGeometry = (() => {
    const X0 = 5.5,
      X1 = 18.5,
      Y0 = 4.5,
      H = 9,
      wave = (x: number) => -1.3 * Math.sin((2 * Math.PI * (x - X0)) / (X1 - X0));
    const pt = (x: number, y: number) => `${r2(x)} ${r2(y + wave(x))}`,
      edge = (xa: number, xb: number, y: number, n: number) =>
        Array.from({ length: n + 1 }, (_, i) => pt(xa + ((xb - xa) * i) / n, y)).join('L');
    const cell = (i: number, j: number, cols: number, rows: number) => {
      const xa = X0 + ((X1 - X0) * i) / cols,
        xb = X0 + ((X1 - X0) * (i + 1)) / cols,
        ya = Y0 + (H * j) / rows,
        yb = Y0 + (H * (j + 1)) / rows;
      return `M${edge(xa, xb, ya, 6)}L${edge(xb, xa, yb, 6)}Z`;
    };
    let dark = '';
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) dark += cell(i, j, 4, 3);
    return { cloth: `M${edge(X0, X1, Y0, 26)}L${edge(X1, X0, Y0 + H, 26)}Z`, dark };
  })();
  // o.mirror: the pole on the right and the flag flying to the left (mirrored around the middle of the picture)
  const flagHtml = (state: string, o?: { mirror?: boolean } | null) => {
    const chequered = isChequered(state),
      inner =
        `<path d="M5.5 21.5V3"/><path d="M3.5 21.5h4"/><path d="${flagGeometry.cloth}" fill="${fillOf(state)}"/>` +
        (chequered ? `<path d="${flagGeometry.dark}" fill="#111" stroke="none"/><path d="${flagGeometry.cloth}"/>` : '') +
        (state === 'paused' ? '<path d="M10.8 7.6v4.6M13.8 8.2v4.6" stroke="#fff" stroke-width="1.8"/>' : '');
    return svg(
      (FLAG_NAMES as Record<string, string>)[state] || state,
      o && o.mirror ? `<g transform="matrix(-1 0 0 1 22 0)">${inner}</g>` : inner
    );
  };
  // The LED: a round lens in the colour of the flag, a glow around it and a base. The chequered state is a chequered lens (squares cut by the circle).
  const ledGeometry = (() => {
    const CX = 11,
      CY = 10.4,
      R = 5.6,
      N = 64,
      circle = Array.from({ length: N }, (_, i) => [CX + R * Math.cos((2 * Math.PI * i) / N), CY + R * Math.sin((2 * Math.PI * i) / N)]);
    const cross = (a: number[], b: number[], p: number[]) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const clip = (subject: number[][]) => {
      // Sutherland-Hodgman: the part of a polygon inside the (convex, counter-clockwise) circle
      let out = subject;
      for (let i = 0; i < circle.length && out.length; i++) {
        const a = circle[i],
          b = circle[(i + 1) % circle.length],
          input = out;
        out = [];
        input.forEach((p: number[], k: number) => {
          const q = input[(k + 1) % input.length],
            pin = cross(a, b, p) >= 0,
            qin = cross(a, b, q) >= 0;
          if (pin) out.push(p);
          if (pin !== qin) {
            const t = cross(a, b, p) / (cross(a, b, p) - cross(a, b, q));
            out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
          }
        });
      }
      return out;
    };
    const poly = (pts: number[][]) => (pts.length ? `M${pts.map((p: number[]) => `${r2(p[0])} ${r2(p[1])}`).join('L')}Z` : '');
    let dark = '';
    const n = 4,
      step = (2 * R) / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        if ((i + j) % 2 === 0) {
          const x = CX - R + i * step,
            y = CY - R + j * step;
          dark += poly(
            clip([
              [x, y],
              [x + step, y],
              [x + step, y + step],
              [x, y + step]
            ])
          );
        }
    return { CX, CY, R, dark };
  })();
  const ledHtml = (state: string) => {
    const g = ledGeometry,
      chequered = isChequered(state),
      colour = fillOf(state);
    return svg(
      (FLAG_NAMES as Record<string, string>)[state] || state,
      (chequered ? '' : `<circle cx="${g.CX}" cy="${g.CY}" r="7.5" stroke="${colour}" stroke-width="1.2" opacity=".45"/>`) +
        `<path d="M7.6 18.2h6.8v3.3H7.6z"/><path d="M8.6 16.2v2M13.4 16.2v2"/>` +
        `<circle cx="${g.CX}" cy="${g.CY}" r="${g.R}" fill="${colour}"/>` +
        (chequered ? `<path d="${g.dark}" fill="#111" stroke="none"/><circle cx="${g.CX}" cy="${g.CY}" r="${g.R}"/>` : '') +
        (state === 'paused'
          ? '<path d="M9.6 7.8v5.2M12.6 7.8v5.2" stroke="#fff" stroke-width="1.8"/>'
          : chequered
            ? ''
            : `<path d="M8.4 8.6a3.4 3.4 0 0 1 2.2-2" stroke="#fff" stroke-width="1.3" opacity=".7"/>`)
    );
  };
  // Custom image widgets: a fixed picture, or the first rule that matches picks another one. A rule compares a {variable} with a value.
  const IMG_OPS = [
    ['=', 'is'],
    ['!=', 'is not'],
    ['<', 'is less than'],
    ['>', 'is more than'],
    ['<=', 'is at most'],
    ['>=', 'is at least']
  ];
  // a number in the text of a variable: "30", "30 °C", "10 km/h", "84 m", "+2 s", "50%", "1:05.123" (a time is worth its seconds); anything else is not a number
  const numOf = (x: string) => {
    const t = String(x ?? '').trim();
    let m = /^([-+]?)(\d+):(\d{1,2}(?:[.,]\d+)?)$/.exec(t);
    if (m) return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + parseFloat(m[3].replace(',', '.')));
    m = /^[-+]?\d+(?:[.,]\d+)?(?=\s*(?:%|°\s?[A-Za-z]?|[A-Za-z]{1,6}(?:\/[A-Za-z]{1,4})?)?$)/.exec(t);
    return m ? parseFloat(m[0].replace(',', '.')) : NaN;
  };
  const pureNum = (t: string) => /^[-+]?\d+(?:[.,]\d+)?$/.test(t);
  const unesc = (t: string) =>
    t
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&'); // (the values of the variables are made safe for the page: a name with an & is compared as typed)
  // (2.4.0) a rule of a simple picture: its condition, and every condition of its "and" list
  function ruleHolds(r: any, vars: Record<string, unknown>) {
    // any: a rule as saved (an imported layout's too): its and list is checked as it is read
    return (
      oneHolds(r, vars) &&
      (Array.isArray(r && r.and) ? r.and : []).every((c: Pick<SF.WidgetImageRule, 'var' | 'op' | 'value'>) => oneHolds(c, vars))
    );
  }
  function oneHolds(r: Partial<Pick<SF.WidgetImageRule, 'var' | 'op' | 'value'>> | null | undefined, vars: Record<string, unknown>) {
    if (!r || !r.var || !Object.prototype.hasOwnProperty.call(vars, r.var)) return false;
    const a = unesc(String(vars[r.var] ?? '').trim()),
      b = String(r.value ?? '').trim(),
      na = numOf(a),
      nb = numOf(b),
      num = Number.isFinite(na) && Number.isFinite(nb);
    const eq = num && (pureNum(a) || pureNum(b)) ? na === nb : a.toLowerCase() === b.toLowerCase(); // ("2 Fast" is not "2 Furious": two texts with a number in them are compared as texts)
    switch (r.op) {
      case '!=':
        return !eq;
      case '<':
        return num && na < nb;
      case '>':
        return num && na > nb;
      case '<=':
        return num && na <= nb;
      case '>=':
        return num && na >= nb;
      default:
        return eq;
    }
  }
  const pickImage = (opt: SF.WidgetOptions | null | undefined, vars: Record<string, unknown>) => {
    const hit = ((opt && opt.rules) || []).find((r: SF.WidgetImageRule) => r.image && ruleHolds(r, vars));
    return hit ? hit.image : (opt && opt.image) || '';
  };
  // a picture of the Race flag widget (a picture set): mirror flips it left to right
  const flagImgHtml = (src: string, alt: string, mirror: boolean) =>
    PM.once(
      SITE_FLAG,
      [src, alt || '', !!mirror],
      () => `<img class="flagimg" src="${esc(link(src))}" alt="${esc(alt || '')}"${mirror ? ' style="transform:scaleX(-1)"' : ''}>`
    );
  const imageHtml = (src: string | undefined, fit?: string) =>
    src
      ? PM.once(
          SITE_IMG,
          [src, fit === 'cover'],
          () =>
            `<img class="flagimg" src="${esc(link(src))}" alt=""${fit === 'cover' ? ' style="width:100%;height:100%;object-fit:cover"' : ''}>`
        )
      : '';

  // Race flag: one optional picture per state; a state without a picture shows its name instead.
  const FLAG_STATES = [
    ['ready', 'Pre-Race'],
    ['running', 'Racing (green flag)'],
    ['paused', 'Paused'],
    ['between', 'Heat finished'],
    ['finished', 'Finished (chequered flag)'],
    ['yellow', 'Yellow flag'],
    ['red', 'Red flag']
  ];
  const SET_OPTION = (kind: string) => ({
    key: 'imageSet',
    label: 'Picture set (made under Customization > Picture sets)',
    type: 'imageset',
    kind,
    default: ''
  });
  // Flag style: flags, LEDs, text or the pictures of a picture set (Customization > Picture sets). `when` says for which styles an option shows.
  const FLAG_OPTIONS = [
    { key: 'flagStyle', label: 'Show the race state as', type: 'select', default: 'theme', choices: FLAG_STYLES },
    {
      key: 'flagMirror',
      label: 'Mirror the flag (the pole on the right, the flag flies to the left)',
      type: 'checkbox',
      default: false,
      when: ['flags']
    },
    { ...SET_OPTION('flag'), when: ['images'] },
    { key: 'imageMirror', label: 'Mirror the pictures (flip them left to right)', type: 'checkbox', default: false, when: ['images'] }
  ];
  // Start lights follow the race state too: for each state (the countdown lights them one by one) how many of the five lights are on, and in what colour
  const LIGHT_STATES = FLAG_STATES;
  // The picture grid of a Start lights set. A picture is stored under a key: `row` for all five lights, or `row_n` for light n (1 to 5).
  // The rows are Lights off, Countdown (the row that used to be called Light on) and one per race state (the same states as the Race flag widget). A set made before the grid (only `on` and `off`) is a grid with two rows filled in.
  const LIGHT_ROWS = [['off', 'Lights off'], ['on', 'Countdown'], ...FLAG_STATES];
  const LIGHT_COLS = [['', 'All lights'], ...[1, 2, 3, 4, 5].map(n => [String(n), 'Light ' + n])];
  const lightKey = (row: string, n: string) => (n ? row + '_' + n : row);
  // The keys to look at, best first, for light i (0 to 4) of the Start lights in race state `state`: lit or not.
  // A lit light in a race state looks for that state's picture of the light, then of all lights, and nowhere else: every row stands on its own, so a Countdown picture is only used for the countdown (1.28.1; before, a state with no picture borrowed the Countdown one).
  // The countdown (and a state with no row of its own) uses Countdown. A light that is not lit uses Lights off.
  const lightKeys = (state: string, i: number, lit: boolean) => {
    const n = i + 1;
    if (!lit) return ['off_' + n, 'off'];
    return LIGHT_STATES.some(([k]) => k === state) ? [state + '_' + n, state] : ['on_' + n, 'on'];
  };
  const lightPic = (images: Record<string, string> | null | undefined, state: string, i: number, lit: boolean) => {
    const im = images || {};
    for (const k of lightKeys(state, i, lit)) if (im[k]) return im[k];
    return '';
  };
  // Which key would a cell of the grid use if it had no picture of its own (so the editor can show it dimmed)? '' when nothing is behind it.
  // A cell of one light uses the picture of all lights of its own row (every row stands on its own, 1.28.1); a cell of all lights has nothing behind it.
  const lightBehind = (images: Record<string, string> | null | undefined, key: string) => {
    const im = images || {},
      m = /^([a-z]+)(?:_([1-5]))?$/.exec(key);
    if (!m) return '';
    return m[2] && im[m[1]] ? m[1] : '';
  };
  const LIGHT_COLORS = {
    ready: '#4c9aff',
    running: '#2ecc40',
    paused: '#ffd400',
    between: '#4c9aff',
    finished: '#ffffff',
    yellow: '#ffd400',
    red: '#d62828'
  };
  const lightColor = (opt: SF.WidgetOptions | null | undefined, st: string) =>
    (opt && opt['lightcol_' + st]) || (LIGHT_COLORS as Record<string, string>)[st] || '#4c9aff';
  const lightCount = (opt: SF.WidgetOptions | null | undefined, st: string) => clampInt(opt && opt['lights_' + st], 0, 5, 0);
  const LIGHTS_OPTIONS = [
    {
      key: 'lightStyle',
      label: 'Light style',
      type: 'select',
      default: 'classic',
      choices: LIGHT_STYLES,
      hint: 'Original draws the round lights of before. Gantry, LED cluster, Light bar, Neon rings, Classic bulbs and Tower each draw the lights their own way, in the colour of the race state. A picture set wins over the style.'
    },
    SET_OPTION('lights'),
    {
      key: 'lightsnote',
      type: 'note',
      label:
        'While the race counts down the lights come on one by one. For every other state of the race you can choose how many of the five lights are on, and their colour (a colour is used for round lights; a picture set shows the pictures it has for that state of the race, see Customization > Picture sets). Unset states follow the racing flags. These widget choices override the display of individual states.'
    },
    ...LIGHT_STATES.flatMap(([k, label]) => [
      {
        key: 'lights_' + k,
        label: `${label}: lights on`,
        type: 'select',
        default: '0',
        choices: [
          ['0', 'None'],
          ['1', '1 light'],
          ['2', '2 lights'],
          ['3', '3 lights'],
          ['4', '4 lights'],
          ['5', 'All 5 lights']
        ]
      },
      { key: 'lightcol_' + k, label: `${label}: colour`, type: 'color', default: (LIGHT_COLORS as Record<string, string>)[k] }
    ])
  ];
  const CLOCK_STYLES = [
    ['theme', "The widget theme's own"],
    ['classic', 'Original'],
    ['digital', 'Digital'],
    ['pitwall', 'Pit Wall'],
    ['led', 'LED board'],
    ['gpplate', 'Plate (Grand Prix TV)'],
    ['scoring', 'Scoring tile (Endurance)'],
    ['drums', 'Scoreboard drums (Heritage)'],
    ['enamel', 'Enamel plate (Heritage)'],
    ['trail', 'Light trail (Night Race)']
  ];
  // (2026-12) the clock styles drawn by Clock fitting (the others are text that the widget fits as any value)
  const FITTED_CLOCKS = ['digital', 'pitwall', 'led'];
  // Resolve old choices without rewriting saved layouts: plain clocks remain plain.
  const clockStyleOf = (w: SF.Widget | null | undefined) => {
    const s = w?.type === 'clock' ? w.opt?.style : '';
    return s === 'timing' ? 'pitwall' : s !== 'theme' && CLOCK_STYLES.some(x => x[0] === s) ? s : 'classic';
  };
  // the clock style a widget shows: its own, else (none, or "The widget theme's own") its theme's
  const clockStyleIn = (w: SF.Widget | null | undefined, theme: string) =>
    themeStyle(w?.opt?.style, theme, THEME_CLOCKS) || clockStyleOf(w);
  const lightStyleIn = (opt: SF.WidgetOptions | null | undefined, theme: string) =>
    themeStyle(opt?.lightStyle, theme, THEME_LIGHTS) || lightStyleOf(opt);
  // (a widget from before the choice keeps what it had: pictures, the old text; only one that would be Flags takes the theme's)
  const flagStyleIn = (o: SF.WidgetOptions | null | undefined, theme: string) =>
    (flagStyleOf({ ...(o || {}), flagStyle: undefined }) === 'flags' && themeStyle(o?.flagStyle, theme, THEME_FLAGS)) ||
    (o?.flagStyle === 'theme' ? 'flags' : flagStyleOf(o));
  // the choice the editor shows: a widget without a choice of its own that would be Flags shows "The widget theme's own"
  const flagChoiceOf = (o: SF.WidgetOptions | null | undefined) => (!o?.flagStyle && flagStyleOf(o) === 'flags' ? 'theme' : flagStyleOf(o));
  const clockClassOf = (w: SF.Widget | null | undefined, theme = '') => {
    const s = w?.type === 'clock' ? clockStyleIn(w, theme) : 'classic';
    return s === 'classic' ? '' : ` clock-${s}`;
  };
  const CLOCK_OPTIONS = [
    {
      key: 'style',
      label: 'Clock style',
      type: 'select',
      default: 'classic',
      choices: CLOCK_STYLES,
      hint: 'Original uses your normal text settings. Digital uses seven-segment digits. Pit Wall separates seconds and tenths with a race-status label. LED board shows the time as glowing dots on a black board, like a scoreboard beside the track.'
    },
    { key: 'countdown', label: 'Count down when the race has a time limit', type: 'checkbox', default: true },
    { key: 'flagColour', label: 'Follow flags — green, yellow and red text', type: 'checkbox', default: true }
  ];
  const CLOCK_SEGMENTS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgecd', 'abc', 'abcdefg', 'abfgcd'];
  const CLOCK_STATES = {
    running: ['RACING', 'GREEN FLAG'],
    yellow: ['CAUTION', 'YELLOW FLAG'],
    red: ['STOPPED', 'RED FLAG'],
    paused: ['PAUSED', 'PAUSED'],
    ready: ['READY', 'READY'],
    countdown: ['STARTING', 'STARTING'],
    finished: ['FINISHED', 'CHEQUERED FLAG'],
    between: ['FINISHED', 'CHEQUERED FLAG']
  };
  function clockHtml(
    w: SF.Widget,
    time: string,
    state = 'running',
    remaining = false,
    more: { theme?: string; share?: number; lap?: number; laps?: number; final?: boolean } = {}
  ) {
    const style = clockStyleIn(w, more.theme || '');
    if (style === 'classic') return esc(time);
    const say = remaining ? 'Time left' : 'Elapsed';
    // (2026-12) the theme clocks: big plain figures first, the theme in the frame
    if (style === 'gpplate') {
      const bar =
        remaining && Number.isFinite(more.share)
          ? `<span class="ck-gp-bar"><i style="width:${Math.round(Math.max(0, Math.min(1, more.share as number)) * 100)}%"></i></span>`
          : '';
      return `<span class="ck ck-gp"><small>${say}</small><b>${esc(time)}<s class="ck-pad" aria-hidden="true">0</s></b>${bar}</span>`; // (ck-pad: the fit measures text, so an invisible figure keeps the edge clear)
    }
    // Night Race: big neon figures; under them the race as a light trail that fills to the finish (the time, else the laps); magenta in
    // the last 10 seconds or on the last lap
    if (style === 'trail') {
      const lapRace = !remaining && !!more.lap && !!more.laps,
        // (a finished race: the trail reaches the finish)
        share = isChequered(state) ? 1 : remaining ? more.share : lapRace ? ((more.lap as number) - 1) / (more.laps as number) : undefined,
        bar = Number.isFinite(share)
          ? `<span class="ck-nr-bar"><i style="width:${Math.round(Math.max(0, Math.min(1, share as number)) * 100)}%"></i></span>`
          : '';
      return `<span class="ck ck-nr${more.final ? ' ck-final' : ''}"><small>${lapRace ? `Lap ${more.lap} / ${more.laps}` : say}</small><b>${esc(time)}<s class="ck-pad" aria-hidden="true">0</s></b>${bar}</span>`;
    }
    if (style === 'scoring')
      return `<span class="ck ck-sc"><small>${remaining ? 'To go' : 'Elapsed'}</small><b>${esc(time)}<s class="ck-pad" aria-hidden="true">0</s></b></span>`;
    if (style === 'drums')
      return `<span class="ck ck-dr"><small>${remaining ? 'Time to go' : 'Elapsed'}</small><span class="ck-dr-t">${[...time]
        .map(c => (/\d/.test(c) ? `<i>${c}</i>` : `<u>${esc(c)}</u>`))
        .join('')}<s class="ck-pad" aria-hidden="true">0</s></span></span>`;
    if (style === 'enamel')
      return `<span class="ck ck-en"><span><small>${remaining ? 'Time to go' : 'Elapsed'}</small><b>${esc(time)}<s class="ck-pad" aria-hidden="true">0</s></b></span>${more.lap && more.laps ? `<span class="ck-en-r"><b>${more.lap}</b><small>of ${more.laps}</small></span>` : ''}</span>`;
    const label = (CLOCK_STATES as Record<string, string[]>)[state] || CLOCK_STATES.ready;
    if (style === 'digital')
      return `<span class="rc-digital" role="img" aria-label="${esc(time + ' · ' + label[0])}">${[...time].map(c => (/\d/.test(c) ? `<span class="rc-digit" aria-hidden="true">${[...'abcdefg'].map(s => `<i class="rc-seg-${s}${CLOCK_SEGMENTS[Number(c)].includes(s) ? ' on' : ''}"></i>`).join('')}</span>` : `<span aria-hidden="true" class="rc-punct ${c === ':' ? 'rc-colon' : 'rc-dot'}"></span>`)).join('')}</span>`;
    // LED board: the time as glowing dots on a black board; red, or the colour of the flag while the clock follows the flags
    if (style === 'led') {
      const flag = w.opt?.flagColour !== false && ['running', 'yellow', 'red'].includes(state) ? ` data-flag="${state}"` : '';
      return `<span class="rc-led"${flag} role="img" aria-label="${esc(time + ' · ' + label[0])}"><span class="rc-led-time" aria-hidden="true">${esc(time)}</span></span>`;
    }
    const [whole, tenth] = time.split('.');
    return `<span class="rc-pitwall"><span class="rc-pw-head"><b>${label[0]}</b></span><span class="rc-pw-display"><span class="rc-pw-whole"><strong>${esc(whole)}</strong><small>MINUTES : SECONDS</small></span><span class="rc-pw-fraction"><strong>.${esc(tenth || '0')}</strong><small>TENTHS</small></span></span><span class="rc-pw-foot"><span>${remaining ? 'REMAINING' : 'ELAPSED'}</span><span>${label[1]}</span></span></span>`;
  }
  function fitClock(el: HTMLElement, w: SF.Widget) {
    if (w?.type !== 'clock' || !FITTED_CLOCKS.includes(clockStyleOf(w) || '') || !el?.querySelector) return;
    const v = el.querySelector('.lw-val');
    if (!v) return;
    v.style.transform = '';
    if (!el.hasAttribute?.('data-wd-padding')) {
      v.style.top = '0px';
      v.style.bottom = '0px';
    }
    const padding = root.getComputedStyle?.(v),
      p = (k: string) => parseFloat(padding?.[k]) || 0;
    const width = v.clientWidth - p('paddingLeft') - p('paddingRight'),
      height = v.clientHeight - p('paddingTop') - p('paddingBottom');
    if (width <= 0 || height <= 0) return;
    const F = frameModule(),
      manual = w.typography?.mode === 'manual' || (!w.typography?.mode && !!w.textSize),
      requested = F?.typography(w).valueSize * (el.clientWidth / (w.w || 1000));
    if (clockStyleOf(w) === 'led') {
      // Roboto Mono: every character is .6 of the size wide
      const top = 0;
      el.style.setProperty('--rc-led-top', top + 'px');
      const chars = v.querySelector('.rc-led-time')?.textContent.length || 7;
      const available = Math.min((height - top) * 0.7, (width - 24) / (chars * 0.62));
      el.style.setProperty('--rc-led-size', Math.max(1, Math.min(available, manual ? requested * 1.2 : available)) + 'px');
    } else if (clockStyleOf(w) === 'digital') {
      const count = v.querySelectorAll('.rc-digit').length,
        punct = v.querySelectorAll('.rc-punct').length;
      const available = Math.min(height * 0.82, (width - 16) / (count * 0.66 + punct * 0.23));
      el.style.setProperty('--rc-digit-height', Math.max(1, Math.min(available, manual ? requested * 1.4 : available)) + 'px');
    } else {
      const compact = height < 125 || width < 260;
      el.classList.toggle('rc-compact', compact);
      const digits = v.querySelector('.rc-pw-whole strong')?.textContent.length || 5;
      const available = Math.min(height * (compact ? 0.72 : 0.4), (width - 32) / (digits * 0.62 + 1.6));
      el.style.setProperty('--rc-number', Math.max(1, Math.min(available, manual ? requested : available)) + 'px');
    }
  }
  const GAP_OPTIONS = [
    {
      key: 'display',
      label: 'Display',
      type: 'select',
      default: 'time',
      choices: [
        ['time', 'Time gap'],
        ['laps', 'Estimated gap in laps'],
        ['both', 'Time and estimated laps']
      ],
      hint: 'The lap estimate converts the adjusted timing gap using the leader’s median valid lap. It stays as a time gap until there is enough lap data.'
    },
    {
      key: 'to',
      label: 'Gap to',
      type: 'select',
      default: 'leader',
      choices: [
        ['leader', 'The leader'],
        ['ahead', 'The car ahead (interval)']
      ],
      hint: 'The interval is the time to the car one place ahead, as on a Grand Prix timing tower.'
    }
  ];
  // (2026-12) the broadcast widgets: the Race Control banner (the race state as a coloured block and a message), the Fastest Lap banner and the
  // Starting Grid (removed in 1.1.5)
  const RCB_OPTIONS = [
    {
      key: 'quiet',
      label: 'Only show a message when the race is not under green',
      type: 'checkbox',
      default: false,
      hint: 'Under green the banner is empty. Set its Background to None so nothing shows until the next flag, the last lap or the finish.'
    }
  ];
  const FLB_OPTIONS = [
    { key: 'code', label: 'Show the driver as a three-letter code (SVE)', type: 'checkbox', default: true },
    { key: 'recent', label: 'Only show it for 15 seconds after a new fastest lap', type: 'checkbox', default: false }
  ];
  // (2026-12) the Gap Line: every car on one line, placed by its gap to the leader; two cars close together are marked as a battle
  const GAPLINE_OPTIONS = [
    { key: 'code', label: 'Show the drivers as three-letter codes (SVE)', type: 'checkbox', default: false },
    {
      key: 'battle',
      label: 'Mark a battle when two cars are this close (seconds; 0: never)',
      type: 'number',
      default: 1,
      min: 0,
      max: 10,
      step: 0.1
    }
  ];
  // (2026-12) the Endurance Clock: the hour of the race (HOUR 3 OF 6; a race under an hour: its minutes), the time left and a bar from day into
  // night; the Stint Timeline: the stints of every team that swaps drivers (Endurance Race), the one at the wheel now and who is next
  const ENDURO_OPTIONS = [{ key: 'daynight', label: 'Bar from day into night', type: 'checkbox', default: true }];
  const STINTS_OPTIONS = [{ key: 'next', label: 'Show who is next', type: 'checkbox', default: true }];
  // (2026-12) Driver Name: the name, or a three-letter code as on a timing tower (the callsign, else the first three letters of the name)
  const NAME_OPTIONS = [{ key: 'code', label: 'Show as a three-letter code (SVE)', type: 'checkbox', default: false }];
  // (2026-12) Position: an arrow with the places gained or lost over the car's last lap
  const POSITION_OPTIONS = [{ key: 'arrows', label: 'Arrow for places gained or lost on the last lap', type: 'checkbox', default: false }];
  // the three-letter code of a driver: the callsign, else the first three letters of the name (no spaces), in capitals
  const codeOf = (c: { callsign?: string | null; driverName?: string | null } | null | undefined) =>
    String((c && c.callsign) || String((c && c.driverName) || '').replace(/[^\p{L}\p{N}]/gu, ''))
      .slice(0, 3)
      .toUpperCase();
  const RECORD_OPTIONS = [{ key: 'showName', label: 'Show who set it', type: 'checkbox', default: true }];
  const DEVICE_SWITCHES: [string, string, string][] = (
    (typeof module !== 'undefined' ? require!('./devicefields.js') : root.DeviceFields) as typeof DeviceFieldsLib
  ).SWITCHES;
  const LEADER_OPTIONS = [
    { key: 'design', label: 'Row design', type: 'rowdesign', default: '' },
    {
      key: 'countOver',
      label: 'Count over',
      type: 'select',
      default: 'heat',
      choices: [
        ['heat', 'This race or heat'],
        ['all', 'All heats and rounds so far']
      ],
      hint: 'In a race of heats, or a race of a championship that gives points, "All heats and rounds so far" lists every driver of the race, with the race that is racing counted as it stands, and every column remembers what came before: the total time and the laps add up, the best lap is the best of all, the average and the median lap are those of all laps, the points add up. A race of a championship is in the order of the standings of the championship, and its points are the points of the championship. Columns that cannot add up (the lap that is running, fuel, tyres, penalties) show the car that is on track now and a dash for a driver who is not racing. In any other race this setting does nothing.'
    },
    {
      key: 'from',
      label: 'From place',
      type: 'number',
      default: 1,
      min: 1,
      max: 99,
      step: 1,
      hint: 'The first place the leaderboard shows. 1 shows from the leader.'
    },
    {
      key: 'to',
      label: 'To place',
      type: 'number',
      default: 0,
      min: 0,
      max: 99,
      step: 1,
      hint: 'The last place the leaderboard shows. 0 shows to the last place. With From place 5 and To place 8 it shows places 5 to 8.'
    },
    {
      key: 'orderBy',
      label: 'Order by',
      type: 'select',
      default: 'position',
      rerender: true,
      choices: Bo.CHOICES,
      hintOf: (v: string) => Bo.hintOf(v)
    },
    {
      key: 'orderDir',
      label: 'Best or worst on top',
      type: 'select',
      default: 'best',
      show: (o: SF.WidgetOptions) => Bo.isOrdered(o),
      choices: Bo.DIRECTIONS
    },
    {
      key: 'scale',
      rowsOnly: true,
      label: 'Size of the rows',
      type: 'range',
      default: 100,
      min: 20,
      max: 100,
      step: 1,
      unit: '%',
      hint: '100% is as large as fits in the widget frame: with many drivers the rows shrink as a whole (text with them) so all of them stay inside. Less makes them smaller.'
    },
    {
      key: 'gaps',
      rowsOnly: true,
      label: 'Space between the columns',
      type: 'range',
      default: 100,
      min: 0,
      max: 100,
      step: 1,
      unit: '%',
      hint: '100% keeps the columns where the design has put them. Less closes up the blank space between them: the rows get narrower, so they can be drawn larger and the text gets bigger. Good for a tall, narrow widget.'
    },
    {
      key: 'fill',
      rowsOnly: true,
      label: 'Fill the frame',
      type: 'select',
      default: 'off',
      choices: [
        ['off', 'Off: the rows keep the shape of the design'],
        ['rows', 'Taller rows'],
        ['gaps', 'More space between the rows']
      ],
      hint: 'In a tall frame the rows keep the shape of the design and the empty space is under the last row. Taller rows: the rows grow taller until they fill the frame (the text keeps its size). More space between the rows: they keep their shape and the empty space goes between them. A frame that the rows already fill (for example a wide frame with many drivers) does not change. Size of the rows still applies: at 50% the board fills half the frame.'
    },
    {
      key: 'driverBy',
      classic: true,
      label: 'Driver column shows',
      type: 'select',
      default: 'name',
      choices: [
        ['name', 'Name'],
        ['nickname', 'Nickname'],
        ['callsign', 'Callsign']
      ]
    },
    { key: 'colHead', classic: true, label: 'Names of the columns above them', type: 'checkbox', default: true },
    {
      key: 'colCar',
      classic: true,
      label: 'Car number (in the colour of the car)',
      type: 'checkbox',
      default: true,
      hint: 'The car roundel: the number of the car on its colour. From car 21 a colour comes back, with stripes and a ring. With it on, a row has no colour stripe: the roundel carries the colour.'
    },
    { key: 'colFlag', classic: true, label: 'Driver flag', type: 'checkbox', default: true },
    { key: 'colLaps', classic: true, label: 'Laps', type: 'checkbox', default: true },
    { key: 'colBest', classic: true, label: 'Best lap', type: 'checkbox', default: true },
    { key: 'colGap', classic: true, label: 'Gap to leader', type: 'checkbox', default: true },
    { key: 'colCallsign', classic: true, label: 'Callsign column', type: 'checkbox', default: false },
    { key: 'colNickname', classic: true, label: 'Nickname column', type: 'checkbox', default: false },
    { key: 'colLast', classic: true, label: 'Last lap', type: 'checkbox', default: false },
    { key: 'colCurrent', classic: true, label: 'Current lap time', type: 'checkbox', default: false },
    { key: 'colFuel', classic: true, label: 'Fuel left', type: 'checkbox', default: false },
    { key: 'colXfuel', classic: true, label: 'Fuel left in %, with a bar', type: 'checkbox', default: false },
    { key: 'colXtyres', classic: true, label: 'Tyre changes made', type: 'checkbox', default: false },
    { key: 'colXoffs', classic: true, label: 'Off-tracks', type: 'checkbox', default: false },
    { key: 'colTyres', classic: true, label: 'Tyre life (a race with a Tyre Wear System)', type: 'checkbox', default: false },
    {
      key: 'colPace',
      classic: true,
      label: 'Pace: PUSH, NORMAL or SAVE (a race with a Push and Save System)',
      type: 'checkbox',
      default: false
    },
    // (SlotForge Grid) the device columns (devicefields.ts): what the oXigen dongle or the Carrera Control Unit reports about each car. Live
    // Race shows them under Board · Device, and hides a switch of a device that is not in use
    ...DEVICE_SWITCHES.map(([key, label, device]: [string, string, string]) => ({
      key,
      classic: true,
      device,
      label,
      type: 'checkbox',
      default: false
    }))
  ];
  const optOf = (o: SF.WidgetOptions | null | undefined, key: string) => {
    const d = LEADER_OPTIONS.find(x => x.key === key);
    return o && o[key] !== undefined ? o[key] : d!.default;
  };
  // rows: [{ pos, flag, name, nickname, callsign, laps, best, last, current, gap, color, bg }] (already formatted text)
  // the columns of the classic leaderboard (what shows, its heading, whether it is the driver) and what stands in them
  const leaderColumns = (opt: SF.WidgetOptions, rows?: SF.LeaderboardRow[]): [string, string, unknown][] => {
    const on = (k: string) => optOf(opt, k),
      by = on('driverBy');
    const carCol = on('colCar') !== false && !!rows?.some(r => Number.isInteger(r.lane));
    const cols = [
      ['Pos', 'pos', true],
      ['', 'car', carCol],
      ['', 'flag', on('colFlag')],
      ['Driver', by, true],
      ['Callsign', 'callsign', on('colCallsign') && by !== 'callsign'],
      ['Nickname', 'nickname', on('colNickname') && by !== 'nickname'],
      ['Laps', 'laps', on('colLaps')],
      ['Best', 'best', on('colBest')],
      ['Last', 'last', on('colLast')],
      ['Current', 'current', on('colCurrent')],
      ['Fuel', 'fuel', on('colFuel')],
      ['Tyres', 'tyres', on('colTyres')],
      ['Pace', 'pace', on('colPace')],
      ['Fuel', 'x_fuel', on('colXfuel')],
      ['Tyres', 'x_tyres', on('colXtyres')],
      ['Off', 'x_offs', on('colXoffs')],
      ['Gap', 'gap', on('colGap')]
    ].filter(c => c[2]) as [string, string, unknown][];
    // (SlotForge Grid) the device columns (devicefields.ts: the cells come made, as dv_<column>); on a phone they fold into one Device cell
    // and the row keeps only the place, the car, the driver and the gap
    const dv = Array.isArray(opt.dvCols) ? (opt.dvCols as string[]) : [];
    if (dv.length && opt.devMode === 'phone') cols.splice(0, cols.length, ...cols.filter(c => ['pos', 'car', by, 'gap'].includes(c[1])));
    dv.forEach(k => cols.push([String(opt['dvHead_' + k] ?? ''), 'dv_' + k, true]));
    return cols;
  };
  const leaderCols = (opt: SF.WidgetOptions, rows?: SF.LeaderboardRow[]) =>
    leaderColumns(opt, rows).map(([head, key]) => ({
      key,
      head: key === 'pos' ? '' : head,
      name: ['name', 'nickname', 'callsign'].includes(key)
    }));
  // (by: the column that names the driver; the ghost and pace car rows have their words there)
  const leaderCell = (r: SF.LeaderboardRow, k: string, by = 'name') =>
    k.startsWith('dv_') || k.startsWith('x_') // (made cells: devicefields.ts, raceextras.ts)
      ? String(r[k] ?? '')
      : k === 'flag'
        ? r.flag
          ? `<span class="fi fi-${esc(String(r.flag).toLowerCase())}"></span>`
          : ''
        : k === 'car'
          ? r.roundel
            ? String(r.roundel)
            : CarsM.roundel(r.lane, r.carColor ? String(r.carColor) : '')
          : r.nameHtml && k === by
            ? String(r.nameHtml) // (a ghost or pace car row: its words come made, devicefields.ts)
            : k === 'tyres'
              ? r.tyres || '–'
              : k === 'pace'
                ? r.pace || '–'
                : esc(r[k]); // (tyres and pace: the cells that tyrewidgets.js and pacewidgets.js made, already safe)
  function leaderHtml(rows: SF.LeaderboardRow[], opt: SF.WidgetOptions) {
    const cols = leaderColumns(opt, rows),
      by = String(optOf(opt, 'driverBy')),
      cell = (r: SF.LeaderboardRow, k: string) => leaderCell(r, k, by),
      carCol = cols.some(c => c[1] === 'car'),
      dv = cols.filter(c => c[1].startsWith('dv_'));
    const td = (r: SF.LeaderboardRow, k: string) =>
      k.startsWith('dv_')
        ? `<td class="lb-dv${k === dv[0][1] ? ' dv-first' : ''}" data-th="${esc(String(opt['dvHead_' + k.slice(3)] ?? ''))}">${cell(r, k)}</td>`
        : `<td class="lb-${k}"${k === 'pos' && r.special ? ' title="Not classified"' : ''}>${cell(r, k)}</td>`;
    return `<table class="lb${dv.length ? ' lb-dv-on' : ''}">${rows
      .map((r: SF.LeaderboardRow) => {
        const F = frameModule(),
          stripe =
            F && !carCol // (the roundel carries the car's colour: no stripe as well)
              ? F.laneStripe({ laneColorStyle: r.laneColorStyle, w: 1000, h: 70, transparency: r.laneTransparency }, null, cssVal(r.laneBg))
              : { cls: '', css: '' },
          style = `${cssVal(r.bg) ? 'background:' + cssVal(r.bg) + ';' : ''}${cssVal(r.color) ? 'color:' + cssVal(r.color) + ';' : ''}${stripe.css}`;
        // Keep the classic markup byte-for-byte when no stripe was requested.
        const rc = r.rowCls ? String(r.rowCls) : ''; // (the device columns: a retired car, a ghost or pace car row)
        if (!stripe.cls)
          return `<tr${Number.isInteger(r.lane) ? ` data-lap-lane="${r.lane}"` : ''}${rc ? ` class="${rc}"` : ''}${cssVal(r.bg) || cssVal(r.color) ? ` style="${cssVal(r.bg) ? 'background:' + cssVal(r.bg) + ';' : ''}${cssVal(r.color) ? 'color:' + cssVal(r.color) : ''}"` : ''}>${cols.map(c => td(r, c[1])).join('')}</tr>`;
        return `<tr${Number.isInteger(r.lane) ? ` data-lap-lane="${r.lane}"` : ''} class="${(stripe.cls.trim() + ' ' + rc).trim()}" style="${style}">${cols.map(c => td(r, c[1])).join('')}</tr>`;
      })
      .join('')}</table>`;
  }

  // The Heat List: every heat of a heat-based race with its drivers, and who won it. heat: the heat info of the race (idx: the heat that is racing or is next, by: what the heats
  // are counted by, list: [{ name, label, drivers: [{lane, name}], rows: [{pos, name, points, laps, tm, fin}] }]); phase: the state of the race.
  const HEATLIST_OPTIONS = [
    {
      key: 'show',
      label: 'Heats shown',
      type: 'select',
      default: 'all',
      choices: [
        ['all', 'All heats'],
        ['upcoming', 'From the heat that is racing'],
        ['near', 'The heat that is racing and the two after it']
      ],
      hint: 'The heat that is racing (or is next) is marked.'
    },
    {
      key: 'detail',
      label: 'Result of a finished heat',
      type: 'select',
      default: 'winner',
      choices: [
        ['winner', 'The winner'],
        ['all', 'Every place'],
        ['none', 'Nothing']
      ]
    },
    { key: 'lanes', label: 'Car numbers in front of the drivers', type: 'checkbox', default: true },
    { key: 'figures', label: 'Points, laps or time next to the names of the result', type: 'checkbox', default: true }
  ];
  const hlOn = (o: SF.WidgetOptions | null | undefined, k: string) => {
    const d = HEATLIST_OPTIONS.find(x => x.key === k);
    return o && o[k] !== undefined ? o[k] : d!.default;
  };
  const timeText = (ms: number) => Re.fmtTime(ms);
  const hlFigure = (r: SF.HeatLiteRow, by: string) =>
    by === 'points'
      ? String(r.points || 0)
      : by === 'time'
        ? r.tm !== undefined && r.tm !== null
          ? timeText(r.tm) + (r.fin === 0 ? '*' : '')
          : r.fin === 0
            ? 'DNF'
            : ''
        : `${r.laps}`;
  function heatListHtml(heat: SF.HeatWidgetInfo, phase: string, opt: SF.WidgetOptions) {
    const all = (heat && heat.list) || [];
    if (!all.length) return '\u2013';
    const racing = ['countdown', 'running', 'paused', 'review'].includes(phase),
      idx = Math.max(0, heat.idx || 0),
      by = heat.by || 'laps';
    const items = all.map((x: SF.HeatLiteEntry, i: number) => ({
      ...x,
      state: i < idx ? 'done' : i === idx ? (racing ? 'current' : 'next') : 'later'
    }));
    const show = hlOn(opt, 'show'),
      start = show === 'all' ? 0 : Math.max(0, Math.min(idx, items.length - (show === 'near' ? 3 : 1)));
    const shown = show === 'all' ? items : show === 'near' ? items.slice(start, start + 3) : items.slice(start);
    const detail = hlOn(opt, 'detail'),
      withNums = hlOn(opt, 'lanes') !== false,
      figs = hlOn(opt, 'figures') !== false;
    const cellOf = (x: SF.HeatLiteEntry) => {
      if (detail === 'none' || !x.rows || !x.rows.length) return '';
      const rows = detail === 'all' ? x.rows : x.rows.filter((r: SF.HeatLiteRow) => r.pos === 1);
      return rows
        .map(
          (r: SF.HeatLiteRow) =>
            `${detail === 'all' ? esc(r.pos) + ' ' : '\u2605 '}${esc(r.name)}${figs && hlFigure(r, by) ? ' ' + esc(hlFigure(r, by)) : ''}`
        )
        .join(' \u00b7 ');
    };
    return `<table class="hlw">${shown.map((x: SF.HeatLiteEntry & { state: string }) => `<tr class="hlw-${x.state}"><td class="hlw-n">${esc(x.name)}</td><td class="hlw-d">${(x.drivers || []).map((d: SF.HeatLiteDriver) => `${withNums && d.lane >= 0 ? d.lane + 1 + ': ' : ''}${esc(d.name)}`).join(' \u00b7 ')}</td><td class="hlw-win">${cellOf(x)}</td></tr>`).join('')}</table>`;
  }
  // The Next Heat widget (1.62.0): the drivers of the heat that comes next, with their lanes. heat and phase are those of the Heat List. The heat at heat.idx is the one that is racing
  // (countdown, running, paused) or has just finished and waits for the check (review), so the next one is the heat after it; before the start and between two heats it is the heat at heat.idx.
  const NEXTHEAT_OPTIONS = [
    {
      key: 'howmany',
      label: 'Heats shown',
      type: 'select',
      default: '1',
      choices: [
        ['1', 'The next heat'],
        ['2', 'The next two heats'],
        ['3', 'The next three heats']
      ]
    },
    { key: 'title', label: 'Name of the heat above the drivers', type: 'checkbox', default: true },
    { key: 'lanes', label: 'Car numbers in front of the drivers', type: 'checkbox', default: true },
    {
      key: 'layout',
      label: 'The drivers are shown',
      type: 'select',
      default: 'list',
      choices: [
        ['list', 'One under the other'],
        ['line', 'On one line']
      ]
    },
    {
      key: 'countdown',
      label: 'Countdown of the break between two heats',
      type: 'checkbox',
      default: true,
      hint: 'Shown with the next heat while the race counts down to its start (a break set in the Race Setup).'
    }
  ];
  const nhOn = (o: SF.WidgetOptions | null | undefined, k: string) => {
    const d = NEXTHEAT_OPTIONS.find(x => x.key === k);
    return o && o[k] !== undefined ? o[k] : d!.default;
  };
  const clockSecs = (s: number) => {
    const n = Math.max(0, Math.round(Number(s) || 0)),
      h = Math.floor(n / 3600),
      m = Math.floor((n % 3600) / 60),
      x = String(n % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
  };
  function nextHeatHtml(heat: SF.HeatWidgetInfo, phase: string, opt: SF.WidgetOptions) {
    const all = (heat && heat.list) || [];
    if (!all.length) return '–';
    const racing = ['countdown', 'running', 'paused', 'review'].includes(phase),
      idx = Math.max(0, heat.idx || 0),
      first = racing ? idx + 1 : idx;
    if (first >= all.length) return `<span class="nhw-none">${racing ? 'This is the last heat' : 'Race finished'}</span>`;
    const many = Math.max(1, Math.min(3, Math.floor(Number(nhOn(opt, 'howmany'))) || 1)),
      withNums = nhOn(opt, 'lanes') !== false,
      line = nhOn(opt, 'layout') === 'line';
    const count = Number(heat.count) || 0,
      left = Number(heat.breakLeft) || 0;
    const blocks = all.slice(first, first + many).map((x: SF.HeatLiteEntry, k: number) => {
      const i = first + k,
        ds = (x.drivers || [])
          .slice()
          .sort((a: SF.HeatLiteDriver, b: SF.HeatLiteDriver) => (a.lane < 0 ? 1e6 : a.lane) - (b.lane < 0 ? 1e6 : b.lane) || 0);
      const name = esc(x.name) + (count && i < count ? ` of ${count}` : ''),
        head = nhOn(opt, 'title') === false ? '' : `<div class="nhw-t">${k === 0 ? 'Next: ' : ''}${name}</div>`;
      const who = ds.map((d: SF.HeatLiteDriver) => `${withNums && d.lane >= 0 ? d.lane + 1 + ': ' : ''}${esc(d.name)}`);
      const body = line
        ? `<div class="nhw-d">${who.join(' · ')}</div>`
        : `<div class="nhw-d nhw-list">${who.map((w: string) => `<div>${w}</div>`).join('')}</div>`;
      const clock =
        k === 0 && phase === 'between' && left > 0 && nhOn(opt, 'countdown') !== false
          ? `<div class="nhw-c">Starts in ${clockSecs(left)}</div>`
          : '';
      return `<div class="nhw-b">${head}${body}${clock}</div>`;
    });
    return `<div class="nhw">${blocks.join('')}</div>`;
  }
  // The Total Time widget (1.63.0): how long a driver has been racing. It counts up from the start and stops when the car has finished (all its laps or its distance driven, or the time is up and
  // it has crossed the line). Over the heats of a heat race it can add up the heats that are done and the one that is racing. scope: this race or heat / all heats so far / both. penalties: with
  // the time penalties and the corrections of the review (the time the results count) or without them (the time on the clock).
  const TOTALTIME_OPTIONS = [
    {
      key: 'scope',
      label: 'Time of',
      type: 'select',
      default: 'heat',
      choices: [
        ['heat', 'This race or heat'],
        ['all', 'All heats so far (the heats that are done, plus this one)'],
        ['both', 'Both: this heat, with all heats so far beside it']
      ]
    },
    {
      key: 'penalties',
      label: 'Penalties',
      type: 'select',
      default: 'with',
      choices: [
        ['with', 'With penalties: the time the results count'],
        ['without', 'Without penalties: the time on the clock']
      ]
    }
  ];
  const ttScope = (o: SF.WidgetOptions | null | undefined) => (o && (o.scope === 'all' || o.scope === 'both') ? o.scope : 'heat'),
    ttPenalties = (o: SF.WidgetOptions | null | undefined) => !(o && o.penalties === 'without');
  // v: { heat, all } in milliseconds (a missing or not finite one is a dash)
  function totalTimeHtml(v: { heat: number; all: number }, opt: SF.WidgetOptions) {
    const sc = ttScope(opt),
      text = (x: number) => Re.fmtTime(x); // (a time that is not a number is a dash)
    return sc === 'all'
      ? text(v && v.all)
      : sc === 'both'
        ? `${text(v && v.heat)}<small class="rn">${text(v && v.all)} in all</small>`
        : text(v && v.heat);
  }
  // Picture framing: zoom (1 to 4) and where the picture sits. x and y run from -1 to 1 (0 = centred); the picture can
  // never be moved so far that the frame shows an empty edge.
  const frameOf = (f: SF.PictureFrame | null | undefined) => ({
    zoom: Math.max(1, Math.min(4, Number(f && f.zoom) || 1)),
    x: Math.max(-1, Math.min(1, Number(f && f.x) || 0)),
    y: Math.max(-1, Math.min(1, Number(f && f.y) || 0))
  });
  const frameTransform = (f: SF.PictureFrame | null | undefined) => {
    const g = frameOf(f),
      k = ((g.zoom - 1) / 2) * 100,
      r = (v: number) => Math.round(v * 100) / 100;
    return `translate(${r(g.x * k)}%, ${r(g.y * k)}%) scale(${r(g.zoom)})`;
  };
  // dx, dy: how far the pointer moved, as a fraction of the frame's width / height
  const panFrame = (f: SF.PictureFrame | null | undefined, dx: number, dy: number) => {
    const g = frameOf(f),
      k = (g.zoom - 1) / 2;
    return k <= 0 ? g : frameOf({ zoom: g.zoom, x: g.x + dx / k, y: g.y + dy / k });
  };
  const zoomFrame = (f: SF.PictureFrame | null | undefined, zoom: number) => frameOf({ ...frameOf(f), zoom });
  // A picture set chosen in a widget stands in for the pictures that were uploaded in the widget itself. A set that no longer exists is ignored.
  // A Logo widget without a picture of its own shows the club logo from App Settings (`clubLogo`); a picture of its own wins.
  function resolveOpt(w: SF.Widget, sets: SF.ImageSet[] | null | undefined, clubLogo?: string) {
    const o = (w && w.opt) || {};
    if (w && w.type === 'logo' && !o.image && clubLogo) return { ...o, image: clubLogo };
    if (!o.imageSet) return o;
    const set = (sets || []).find((x: SF.ImageSet) => x.id === o.imageSet);
    if (!set) return o;
    if (w.type === 'fuel' && set.kind === 'fuel') return { ...o, mode: 'images', steps: set.steps, stepImages: set.images || [] };
    if (w.type === 'lights' && set.kind === 'lights')
      return { ...o, lightOn: (set.images || {}).on || '', lightOff: (set.images || {}).off || '', lightImages: set.images || {} };
    if (w.type === 'avatar' && set.kind === 'avatars') return { ...o, laneAvatars: set.images || {} };
    if (w.type === 'tyre' && set.kind === 'tyres') return { ...o, tyreImages: set.images || {} };
    if ((w.type === 'tyrelife' || w.type === 'tyresets') && set.kind === 'tyres') return { ...o, tyreImages: set.images || {} };
    if (w.type === 'wxforecast' && set.kind === 'weather') return { ...o, stateImages: set.images || {} };
    if (w.type === 'wxconditions' && set.kind === 'conditions') return { ...o, condImages: set.images || {} };
    if (w.type === 'flag' && set.kind === 'flag') {
      const r = { ...o };
      FLAG_STATES.forEach(([k]) => {
        r['img_' + k] = (set.images || {})[k] || '';
      });
      return r;
    }
    return o;
  }
  // 1.60.8: the pictures of the Start lights widgets of a layout, in the order they are needed (the countdown first: each light off, then on; then the rest of the set), so they can be made ready
  // before the race (PicMemo.prepare). sets: the picture sets as the race has them. A widget with pictures of its own (lightImages) counts too.
  const lightSetPictures = (images: Record<string, string> | null | undefined) => {
    const im = images || {},
      out: string[] = [],
      seen = new Set(),
      add = (x: string | number) => {
        if (typeof x === 'string' && x && !seen.has(x)) {
          seen.add(x);
          out.push(x);
        }
      };
    for (let i = 0; i < 5; i++) {
      add(lightPic(im, 'countdown', i, false));
      add(lightPic(im, 'countdown', i, true));
    }
    Object.keys(im).forEach(k => add(im[k]));
    return out;
  };
  const lightPictures = (layout: SF.WidgetLayout | null | undefined, sets: SF.ImageSet[] | null | undefined) => {
    const out: string[] = [],
      seen = new Set();
    ((layout && layout.widgets) || []).forEach((w: SF.Widget) => {
      if (!w || w.type !== 'lights') return;
      lightSetPictures(resolveOpt(w, sets).lightImages).forEach(x => {
        if (!seen.has(x)) {
          seen.add(x);
          out.push(x);
        }
      });
    });
    return out;
  };
  const prepareLights = (layout: SF.WidgetLayout | null | undefined, sets: SF.ImageSet[] | null | undefined) => {
    try {
      return PM && typeof PM.prepare === 'function' ? PM.prepare(lightPictures(layout, sets)) : 0;
    } catch (x) {
      return 0;
    }
  }; // (making pictures ready is never worth a failure of the race screen)
  // an avatar or a slotcar picture in its round (or square) frame, with the position and zoom of the widget; mirror flips the picture left to right inside the frame
  const avatarHtml = (src: string, opt: SF.WidgetOptions | null | undefined) => {
    const ft = frameTransform(opt && opt.frame),
      mirror = !!(opt && opt.avatarMirror);
    return PM.once(
      SITE_AV,
      [src, ft, mirror],
      () =>
        `<span class="avframe"><img class="avimg" src="${esc(link(src))}" alt="" style="transform:${ft}${mirror ? ' scaleX(-1)' : ''}"></span>`
    );
  };
  // The Avatar widget: the driver's picture, or when the driver has none the avatar of the lane (the standard ones, or a picture set of the kind Avatars)
  // Team Name and Team Picture (1.8.0): the team of the lane (a team chosen on Home), or one team from Database > Teams that the widget always shows
  const TEAM_OPTION = { key: 'team', label: 'Team to show', type: 'team', default: '' };
  // Endurance Race: the driver at the wheel, the driver who is next, and the time to the swap
  const DRIVER_SHOW = {
    key: 'show',
    label: 'Show',
    type: 'select',
    default: 'name',
    choices: [
      ['name', 'The name'],
      ['nickname', 'The nickname'],
      ['callsign', 'The callsign']
    ]
  };
  const CURDRIVER_OPTIONS = [
    DRIVER_SHOW,
    { key: 'stint', label: 'Add how long he has been at the wheel', type: 'checkbox', default: false }
  ];
  const NEXTDRIVER_OPTIONS = [DRIVER_SHOW, { key: 'prefix', label: 'Put "Next:" in front', type: 'checkbox', default: false }];
  const SWAPTIMER_OPTIONS = [
    {
      key: 'show',
      label: 'Show',
      type: 'select',
      default: 'words',
      choices: [
        ['words', 'Words ("Swap in 12:30", or "Swap in 12 m" when the swaps are counted in distance)'],
        ['clock', 'Only the time or distance (12:30, 12 m)']
      ]
    },
    { key: 'soonColor', label: 'Colour when the swap is near (the warning of the race setup)', type: 'color', default: '#ffb000' },
    { key: 'dueColor', label: 'Colour when the swap is due', type: 'color', default: '#e03131' }
  ];
  // 1.35.1: the Swap Signal: big, flashing, and there until the swap is made. Who comes out and who steps in is under the word.
  const SWAPSIGNAL_OPTIONS = [
    {
      key: 'when',
      label: 'Show it',
      type: 'select',
      default: 'due',
      choices: [
        ['due', 'When the swap is due (it stays until the swap is made)'],
        ['soon', 'Also in the warning before the swap (in the warning colour)']
      ]
    },
    { key: 'text', label: 'The word', type: 'text', default: 'SWAP' },
    { key: 'names', label: 'Show who comes out and who steps in ("Alex \u2192 Sam")', type: 'checkbox', default: true },
    { ...DRIVER_SHOW, label: 'Show the drivers by' },
    { key: 'flash', label: 'Flash while the swap is due', type: 'checkbox', default: true },
    { key: 'soonColor', label: 'Colour of the warning', type: 'color', default: '#ffb000' },
    { key: 'dueColor', label: 'Colour when the swap is due', type: 'color', default: '#e03131' },
    { key: 'offColor', label: 'Colour of the dark flash', type: 'color', default: '#6b1414' }
  ];
  // Damage System: the damage of the car and the repair it needs (see damage.js)
  const DAMAGE_OPTIONS = [
    {
      key: 'show',
      label: 'Show',
      type: 'select',
      default: 'both',
      choices: [
        ['both', 'The level and the points ("Medium damage \u00b7 6")'],
        ['level', 'Only the level'],
        ['points', 'Only the points']
      ]
    },
    { key: 'showNone', label: 'Show "No damage" when the car has none (turn off to show nothing)', type: 'checkbox', default: true },
    { key: 'amberColor', label: 'Colour of a level to pit for whenever you can', type: 'color', default: '#ffb000' },
    {
      key: 'redColor',
      label: 'Colour of a level to pit for as fast as you can, of a level that ends the car, and of a car that is late',
      type: 'color',
      default: '#e03131'
    },
    { key: 'outColor', label: 'Colour of a car that is retired by damage', type: 'color', default: '#555b66' }
  ];
  const REPAIRTIMER_OPTIONS = [
    {
      key: 'show',
      label: 'Show',
      type: 'select',
      default: 'words',
      choices: [
        ['words', 'Words ("Pit in 2 laps \u00b7 0:15", "Repairing 0:07")'],
        ['clock', 'Only the clock (the time in the pits)']
      ]
    },
    { key: 'soonColor', label: 'Colour when the car should pit whenever it can', type: 'color', default: '#ffb000' },
    { key: 'dueColor', label: 'Colour when the car should pit as fast as it can, or is late', type: 'color', default: '#e03131' },
    { key: 'standColor', label: 'Colour while the car is being repaired', type: 'color', default: '#3ddc84' }
  ];
  // Car Failures (1.43.0): the failure the car has now (see failures.js)
  const CARFAILURE_OPTIONS = [
    {
      key: 'show',
      label: 'Show',
      type: 'select',
      default: 'words',
      choices: [
        ['words', 'The name and what it asks ("Slow Puncture \u00b7 Pit in 2 laps")'],
        ['name', 'Only the name']
      ]
    },
    { key: 'showNone', label: 'Show a text when the car has no failure (turn off to show nothing)', type: 'checkbox', default: true },
    { key: 'noneText', label: 'The text when the car has no failure', type: 'text', default: 'No failure' },
    { key: 'amberColor', label: 'Colour of a failure to pit for whenever you can', type: 'color', default: '#ffb000' },
    {
      key: 'redColor',
      label: 'Colour of a failure to pit for as fast as you can, of a failure that ends the car, and of a car that is late',
      type: 'color',
      default: '#e03131'
    },
    { key: 'standColor', label: 'Colour while the car is being repaired', type: 'color', default: '#3ddc84' },
    { key: 'outColor', label: 'Colour of a car that is retired by a failure', type: 'color', default: '#555b66' }
  ];
  const TEAMPIC_OPTIONS = [TEAM_OPTION, { key: 'frame', label: 'Picture position and zoom', type: 'frame', from: 'team' }];
  const AVATAR_OPTIONS = [
    { ...SET_OPTION('avatars'), label: 'Avatars for a driver without a picture (sets are made under Customization > Picture sets)' },
    { key: 'avatarMirror', label: 'Mirror the pictures (flip them left to right)', type: 'checkbox', default: false },
    { key: 'frame', label: 'Picture position and zoom', type: 'frame', from: 'avatar' }
  ];
  const CARPIC_OPTIONS = [
    { key: 'carMirror', label: 'Mirror the picture (flip it left to right)', type: 'checkbox', default: false }, // (1.30.1: as the Avatar widget has)
    { key: 'frame', label: 'Picture position and zoom', type: 'frame', from: 'car' }
  ];

  // (2026-12) Car Make Logo: the logo of the car make of the car in the lane (one for every car of the make, set in the car's form)
  const MAKELOGO_OPTIONS = [
    {
      key: 'fit',
      label: 'Fit',
      type: 'select',
      choices: [
        ['contain', 'Show the whole logo'],
        ['cover', 'Fill the widget (may crop)']
      ],
      default: 'contain'
    },
    {
      key: 'tone',
      label: 'Colour',
      type: 'select',
      choices: [
        ['', 'As uploaded'],
        ['light', 'Light (one colour, for a dark background)'],
        ['dark', 'Dark (one colour, for a light background)']
      ],
      default: ''
    },
    {
      key: 'noLogo',
      label: 'When the make has no logo',
      type: 'select',
      choices: [
        ['name', "Show the make's name"],
        ['none', 'Show nothing']
      ],
      default: 'name'
    }
  ];

  // Fuel widget: a number, a bar, both, or one of your own pictures from full to empty.
  const FUEL_OPTIONS: SF.WidgetOptionSpec[] = [
    SET_OPTION('fuel'),
    {
      key: 'mode',
      label: 'Show fuel as',
      type: 'select',
      default: 'both',
      rerender: true,
      choices: [
        ['number', 'Number'],
        ['bar', 'Bar'],
        ['both', 'Bar and number'],
        ['images', 'Pictures from the picture set']
      ]
    },
    {
      key: 'barStyle',
      label: 'Fuel Bar style',
      type: 'select',
      default: 'theme',
      rerender: true,
      choices: [
        ['theme', "The widget theme's own"],
        ['original', 'Original'],
        ['digital', 'Digital Segments'],
        ['scale', 'Reserve Scale'],
        ['strip', 'Fuel Strip']
      ],
      show: (o: SF.WidgetOptions) => fuelIsBar(o)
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
      show: (o: SF.WidgetOptions) => fuelIsBar(o)
    }, // (1.39.3)
    {
      key: 'thick',
      label: 'Bar thickness (% of the widget)',
      type: 'number',
      default: 60,
      min: 10,
      max: 100,
      step: 5,
      show: (o: SF.WidgetOptions) => fuelIsBar(o)
    },
    {
      key: 'segments',
      label: 'Digital segments',
      type: 'number',
      default: 12,
      min: 8,
      max: 20,
      step: 1,
      show: (o: SF.WidgetOptions) => fuelIsBar(o) && fuelOpt(o, 'barStyle') === 'digital'
    },
    {
      key: 'glow',
      label: 'Soft digital glow (no animation)',
      type: 'checkbox',
      default: true,
      show: (o: SF.WidgetOptions) => fuelIsBar(o) && fuelOpt(o, 'barStyle') === 'digital'
    },
    {
      key: 'barValues',
      label: 'Fuel values',
      type: 'select',
      default: 'auto',
      choices: [
        ['auto', 'Style default'],
        ['litres', 'Litres'],
        ['percent', 'Percentage'],
        ['both', 'Percentage and litres / capacity']
      ],
      show: (o: SF.WidgetOptions) => fuelOpt(o, 'mode') === 'both',
      hint: 'Original defaults to litres; Digital Segments and Reserve Scale show percentage and litres / capacity. Choose Bar instead of Bar and number to hide values.'
    },
    {
      key: 'valuePlacement',
      label: 'Fuel value placement',
      type: 'select',
      default: 'overlay',
      choices: [
        ['overlay', "Over the bar (a theme's own bar: before it)"],
        ['before', 'Before the bar'],
        ['after', 'After the bar'],
        ['above', 'Above the bar']
      ],
      show: (o: SF.WidgetOptions) => fuelOpt(o, 'mode') === 'both',
      hint: 'Over and above keep the full bar width; before and after put the value beside it.'
    },
    {
      key: 'warningText',
      label: 'Low / critical warning text',
      type: 'select',
      default: 'auto',
      choices: [
        ['auto', 'Style default'],
        ['show', 'Show'],
        ['hide', 'Hide']
      ],
      show: (o: SF.WidgetOptions) => fuelIsBar(o),
      hint: 'Shown by default on Digital Segments and Reserve Scale. Original keeps its existing display. Warnings use the thresholds below; Reserve Scale marks the warning threshold.'
    },
    { key: 'lowAt', label: 'Warning colour below (% of tank)', type: 'number', default: 25, min: 0, max: 100, step: 1 },
    { key: 'lowColor', label: 'Warning colour', type: 'color', default: '#ffd400' },
    { key: 'critAt', label: 'Critical colour below (% of tank)', type: 'number', default: 10, min: 0, max: 100, step: 1 },
    { key: 'critColor', label: 'Critical colour', type: 'color', default: '#d62828' }
  ]; // pictures come from a picture set (Customization > Picture sets)
  const fuelOpt = (o: SF.WidgetOptions | null | undefined, k: string) =>
    o && o[k] !== undefined ? o[k] : FUEL_OPTIONS.find((x: SF.WidgetOptionSpec) => x.key === k)!.default;
  function fuelIsBar(o: SF.WidgetOptions | null | undefined) {
    const m = fuelOpt(o, 'mode');
    return m === 'bar' || m === 'both';
  } // (the direction and the thickness only matter for a bar)
  // which of n pictures (0 = full ... n-1 = empty) belongs to a fraction of the tank
  const fuelStep = (frac: number, n: number) => Math.max(0, Math.min(n - 1, n - Math.ceil(Math.max(0, Math.min(1, frac)) * n - 1e-9)));
  // Fuel is a quantity, not a theme accent: blend full -> warning -> critical.
  // Keep saved warning colours/thresholds; number and picture modes retain theirs.
  function fuelBarColour(pct: number, opt: SF.WidgetOptions | null | undefined) {
    const threshold = (key: string, fallback: number) => {
      const n = Number(fuelOpt(opt, key));
      return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : fallback;
    };
    const critical = threshold('critAt', 10),
      warning = Math.max(critical, threshold('lowAt', 25));
    const green = '#2fb86a',
      yellow = cssVal(fuelOpt(opt, 'lowColor')) || '#ffd400',
      red = cssVal(fuelOpt(opt, 'critColor')) || '#d62828';
    const blend = (from: string, to: string, amount: number) => {
      if (amount <= 0) return from;
      if (amount >= 1) return to;
      const rgb = (colour: string) => {
        const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(colour);
        if (!hex) return null;
        const full =
          hex[1].length === 3
            ? hex[1]
                .split('')
                .map(c => c + c)
                .join('')
            : hex[1];
        return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16));
      };
      const a = rgb(from),
        b = rgb(to);
      if (a && b)
        return (
          '#' +
          a
            .map((v, i) =>
              Math.round(v + (b[i] - v) * amount)
                .toString(16)
                .padStart(2, '0')
            )
            .join('')
        );
      // Imported layouts may contain named/rgb colours rather than colour-picker hex.
      return `color-mix(in srgb, ${from} ${(1 - amount) * 100}%, ${to})`;
    };
    if (pct >= 100) return green;
    if (pct <= critical) return red;
    if (pct >= warning) return blend(yellow, green, (pct - warning) / (100 - warning));
    return blend(red, yellow, (pct - critical) / (warning - critical));
  }

  // (2026-12) the fuel bars of the widget themes, drawn on the widget's own surface (no picture with a frame of its own inside the widget):
  // the percentage before, after or above the bar (Fuel value placement), the bar in the theme's manner. It grows with the widget
  // (styles.css .fz). Low (below the widget's warning level): the theme's low colour and a short call (BOX, PIT, REFUEL).
  // Classic keeps its own bars.
  const FUEL_DRAW: Record<string, { segments: number; low: string }> = {
    grandprix: { segments: 20, low: 'BOX' }, // Grand Prix TV: twenty slim white segments; red when low
    endurance: { segments: 10, low: 'PIT' }, // Endurance: the scoring band's ten slanted navy cells; amber when low
    heritage: { segments: 0, low: 'REFUEL' }, // Heritage: a petrol sight glass with brass E and F ends; red when low
    nightrace: { segments: 16, low: 'PIT' } // Night Race: sixteen neon segments, cyan; magenta when low
  };
  function fuelThemed(theme: string, pct: number, low: boolean, place: string) {
    const d = FUEL_DRAW[theme],
      p = Math.round(pct);
    const bar = d.segments
      ? `<span class="fz-bar">${Array.from({ length: d.segments }, (_, i) => `<i${i < Math.round((pct / 100) * d.segments) ? ' class="on"' : ''}></i>`).join('')}</span>`
      : `<span class="fz-bar"><span class="fz-fill" style="width:${Math.max(0, Math.min(100, pct)).toFixed(1)}%"></span>${[25, 50, 75].map(t => `<span class="fz-tick" style="left:${t}%"></span>`).join('')}<span class="fz-cap fz-e">E</span><span class="fz-cap fz-f">F</span></span>`;
    // (one row: the percentage beside the bar; above: over it. Low: the theme's call in place of nothing, after it all)
    const num = place === 'none' ? '' : `<b class="fz-pct">${p}<small>%</small></b>`,
      call = low ? `<span class="fz-call">${d.low}</span>` : '';
    const inner =
      place === 'above' ? `<span class="fz-top">${num}${call}</span>${bar}` : place === 'after' ? call + bar + num : num + bar + call;
    return `<span class="fz fz-${theme} fz-${place}${low ? ' fz-low' : ''}" style="--fz-d:${String(p).length}" role="img" aria-label="Fuel ${p}%${low ? ', low' : ''}">${inner}</span>`;
  }
  function fuelHtml(litres: number, tank: number, opt: SF.WidgetOptions | null | undefined, more: { theme?: string } = {}) {
    if (!Number.isFinite(litres) || !Number.isFinite(tank) || !(tank > 0)) return '–';
    const frac = Math.max(0, Math.min(1, litres / tank)),
      pct = frac * 100;
    // (2026-12) a bar with no style of its own (or "The widget theme's own") in a theme with a bar of its own: the theme's picture
    const theme = more.theme || '';
    if (FUEL_DRAW[theme] && fuelIsBar(opt) && fuelOpt(opt, 'barStyle') === 'theme') {
      const low = pct <= 0 || pct < Number(fuelOpt(opt, 'lowAt')), // (an empty tank is always low)
        place = fuelOpt(opt, 'mode') === 'bar' ? 'none' : fuelOpt(opt, 'valuePlacement');
      return fuelThemed(theme, pct, low, ['after', 'above', 'none'].includes(place) ? place : 'before');
    }
    const col = cssVal(
      pct < fuelOpt(opt, 'critAt') ? fuelOpt(opt, 'critColor') : pct < fuelOpt(opt, 'lowAt') ? fuelOpt(opt, 'lowColor') : ''
    );
    const txt = `${(Math.floor(litres * 10 + 1e-9) / 10).toFixed(1).replace(/\.0$/, '')} L`,
      mode = fuelOpt(opt, 'mode');
    if (mode === 'images') {
      const n = clampInt(opt && opt.steps !== undefined ? opt.steps : 10, 2, 20, 10),
        step = fuelStep(frac, n),
        img = ((opt && opt.stepImages) || [])[step];
      // (1.60.2: the words of the picture follow the picture, not the litres: with the litres in them the text changed with every tenth of a litre, so the whole picture was put in the page again at every update while a car filled up)
      if (img) {
        const alt = `Fuel about ${Math.round((100 * (n - 1 - step)) / (n - 1))}%`;
        return PM.once(SITE_FUEL, [img, alt], () => `<img class="fuelimg" src="${esc(link(img))}" alt="${alt}">`);
      }
    }
    const num = `<span class="fnum"${col ? ` style="color:${col}"` : ''}>${txt}</span>`;
    if (mode === 'number' || mode === 'images') return num;
    // 1.39.3: the bar can stand up (it empties downwards) and its thickness is a share of the widget (the style sheet sizes it with the widget: `.fbar` in styles.css)
    const vert = fuelOpt(opt, 'dir') === 'vertical',
      th = clampInt(fuelOpt(opt, 'thick'), 10, 100, 60),
      size = Math.round(pct * 10) / 10;
    // (2.4.0) the Fuel Strip: a dark pill with FUEL, a thin bar from green to the fuel colour, and the value in figures (SlotForgeRestyle.md "Widget Workshop")
    if (fuelOpt(opt, 'barStyle') === 'strip') {
      const v = fuelOpt(opt, 'barValues'),
        shown = v === 'litres' ? txt : v === 'both' ? `${Math.round(size)}% · ${txt}` : `${Math.round(size)}%`;
      const first = fuelOpt(opt, 'valuePlacement') === 'before';
      return `<span class="fstrip${vert ? ' fv' : ''}" style="--th:${th}"><small>FUEL</small>${mode === 'both' && first ? `<b>${shown}</b>` : ''}<span class="fstrack"><span class="fsfill" style="${vert ? 'height' : 'width'}:${size}%;--fc:${fuelBarColour(pct, opt)}"></span></span>${mode === 'both' && !first ? `<b>${shown}</b>` : ''}</span>`;
    }
    const style = ['digital', 'scale'].includes(fuelOpt(opt, 'barStyle')) ? fuelOpt(opt, 'barStyle') : 'original';
    const chosen = fuelOpt(opt, 'barValues'),
      format = ['litres', 'percent', 'both'].includes(chosen) ? chosen : style === 'original' ? 'litres' : 'both';
    const capacity = `${Math.floor(tank * 10 + 1e-9) / 10} L`,
      percent = `${size}%`;
    const main = format === 'litres' ? txt : percent,
      detail = format === 'both' ? `${Math.floor(litres * 10 + 1e-9) / 10} / ${capacity}` : '';
    const limit = (k: string, d: number) => {
      const n = Number(fuelOpt(opt, k));
      return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : d;
    };
    const critical = limit('critAt', 10),
      warning = Math.max(critical, limit('lowAt', 25));
    const warnings = fuelOpt(opt, 'warningText') === 'show' || (fuelOpt(opt, 'warningText') !== 'hide' && style !== 'original');
    const message = warnings ? (pct <= 0 ? 'EMPTY' : pct <= critical ? 'CRITICAL' : pct <= warning ? 'LOW FUEL' : '') : '';
    const colour = fuelBarColour(pct, opt);
    // Preserve the original markup and dimensions for existing layouts.
    if (style === 'original' && !warnings && format !== 'both' && fuelOpt(opt, 'valuePlacement') === 'overlay')
      return `<span class="fbar${vert ? ' fv' : ''}" style="--th:${th}"><span class="ffill" style="${vert ? 'height' : 'width'}:${size}%;background:${colour}"></span>${mode === 'both' ? `<span class="ftxt">${main}</span>` : ''}</span>`;
    return quantityBarHtml({
      placement: ['above', 'before', 'after'].includes(fuelOpt(opt, 'valuePlacement')) ? fuelOpt(opt, 'valuePlacement') : 'overlay',
      style,
      vert,
      th,
      size,
      colour,
      warning,
      message,
      main: mode === 'both' ? main : '',
      detail: mode === 'both' ? detail : '',
      segments: fuelOpt(opt, 'segments'),
      glow: fuelOpt(opt, 'glow'),
      label: `Fuel ${percent}${message ? ', ' + message : ''}`
    });
  }
  // Shared quantity geometry; callers supply their own units, colours and race state.
  function quantityBarHtml({
    style = 'original',
    vert = false,
    th = 60,
    size = 0,
    colour,
    warning = 25,
    message = '',
    main = '',
    detail = '',
    segments = 12,
    glow = false,
    label = '',
    header = '',
    tyre = false,
    scaleLabels = ['E', '½', 'F'],
    reserve = true,
    placement = ''
  }: SF.QuantityBarParts) {
    // A selected supporting fact becomes the primary fact when it is the only content.
    if (!main && detail) {
      main = detail;
      detail = '';
    }
    let meter;
    if (style === 'digital') {
      const count = clampInt(segments, 8, 20, 12);
      meter = `<span class="fg-meter fg-digital${glow === true ? ' fg-glow' : ''}">${Array.from({ length: count }, (_, i) => {
        const lit = Math.round(Math.max(0, Math.min(100, size * count - i * 100)) * 1000) / 1000;
        return `<i class="fg-segment${lit > 0 ? ' fg-lit' : ''}">${lit > 0 ? `<b style="--lit:${lit}%"></b>` : ''}</i>`;
      }).join('')}</span>`;
    } else
      meter = `<span class="fg-meter fg-solid"><i class="fg-fill"></i>${style === 'scale' ? '<span class="fg-ticks"><i></i><i></i><i></i></span>' + (reserve ? '<i class="fg-reserve"></i>' : '') : ''}</span>`;
    const values = main
      ? `<span class="fg-values${detail ? '' : ' fg-single'}"><strong class="fg-value">${main}</strong>${detail ? `<span class="fg-detail">${detail}</span>` : ''}</span>`
      : '';
    if (placement === 'overlay') meter = meter.replace(/<\/span>$/, values + '</span>');
    return `<span class="${tyre ? 'tyre-gauge ' : ''}fuel-gauge fg-${style}${vert ? ' fg-vertical' : ''}" ${placement ? `data-fuel-placement="${placement}"` : ''} style="--th:${th};--fuel:${colour};--amount:${size}%;--reserve:${warning}%" role="img" aria-label="${esc(label)}">${placement === 'above' || placement === 'before' ? values : ''}${header}${message ? `<span class="fg-warning">${message}</span>` : ''}<span class="fg-meter-space">${meter}${style === 'scale' ? `<span class="fg-scale-labels">${scaleLabels.map((x: string) => `<span>${esc(x)}</span>`).join('')}</span>` : ''}</span>${!placement || placement === 'after' ? values : ''}</span>`;
  }

  // Speed: average speed over a lap from the track length. Real = the car's actual speed; scaled = as if the car were full size (1:1).
  const SPEED_OPTIONS = [
    {
      key: 'mode',
      label: 'Show',
      type: 'select',
      default: 'scaled',
      choices: [
        ['scaled', 'Scaled speed (as a real car)'],
        ['real', 'Real speed (the slotcar itself)'],
        ['trap', 'Speed trap at the line (scaled)'],
        ['trapreal', 'Speed trap at the line (real)']
      ]
    },
    {
      key: 'unit',
      label: 'Unit',
      type: 'select',
      default: 'kmh',
      choices: [
        ['kmh', 'Kilometres per hour'],
        ['mph', 'Miles per hour']
      ]
    },
    {
      key: 'source',
      label: 'Based on',
      type: 'select',
      default: 'last',
      choices: [
        ['last', 'Last lap'],
        ['best', 'Best lap'],
        ['average', 'Average lap']
      ]
    },
    { key: 'showUnit', label: 'Show the unit (km/h or mph)', type: 'checkbox', default: true }
  ];

  // Penalty points of a driver, and the time penalty they have turned into
  const PENALTY_OPTIONS = [
    {
      key: 'show',
      label: 'Show',
      type: 'select',
      default: 'points',
      choices: [
        ['points', 'Penalty points'],
        ['time', 'Time penalty (seconds)'],
        ['both', 'Both']
      ]
    }
  ];

  // Championship points of a heat or round robin race (needs "The overall winner is: Points")
  const CHAMP_OPTIONS = [
    {
      key: 'live',
      label: 'Count the current heat as if it ended now (turn off to count finished heats only)',
      type: 'checkbox',
      default: true
    }
  ];

  // Token Clock (Time Token Sessions): the paid time that is left on a lane
  // Race Laps: the laps of the race as a whole (the leader's lap, not the lap of one driver), counting up (7/20) or down (13 laps left)
  const RACELAPS_OPTIONS = [
    {
      key: 'lapCount',
      label: 'Count',
      type: 'select',
      default: 'up',
      rerender: true,
      choices: [
        ['up', 'Up: the lap the leader is on (7/20)'],
        ['down', 'Down: the laps left (13)']
      ]
    },
    {
      key: 'lapTotal',
      label: 'Show the number of laps of the race when counting up (7/20)',
      type: 'checkbox',
      default: true,
      show: (o: SF.WidgetOptions) => !o || o.lapCount !== 'down'
    }
  ];
  const lapCountOf = (o: SF.WidgetOptions | null | undefined) => (o && o.lapCount === 'down' ? 'down' : 'up'),
    lapTotalOn = (o: SF.WidgetOptions | null | undefined) => !(o && o.lapTotal === false);
  // Balance of Power: shows whether the car is hindered or helped (Race Setup > Balance of Power)
  const BOP_OPTIONS = [
    { key: 'showPercent', label: 'Show the percentage', type: 'checkbox', default: true },
    { key: 'showOff', label: 'Show "BoP off" when it is not applied (turn off to show nothing)', type: 'checkbox', default: true },
    { key: 'hinderColor', label: 'Colour when the car is hindered', type: 'color', default: '#ff8c00' },
    { key: 'helpColor', label: 'Colour when the car is helped', type: 'color', default: '#3ddc84' }
  ];
  const TOKENCLOCK_OPTIONS = [
    {
      key: 'warnColour',
      label: 'Turn amber when the time is almost up (the colour and the number of seconds are set in Race Setup > Time Tokens)',
      type: 'checkbox',
      default: true
    }
  ];

  // (SlotForge Grid, phase 7) the ghost car and pace car widgets (ghostview.ts; design preview "Ghost car and pace car widgets", option A)
  const GHOSTCAR_OPTIONS = [
    {
      key: 'car',
      label: 'Car',
      type: 'select',
      default: 'ghost',
      choices: [
        ['ghost', 'Ghost car'],
        ['pace', 'Pace car (Carrera 8; on oXigen the pace speed under yellow)']
      ]
    },
    {
      key: 'third',
      label: 'Third figure',
      type: 'select',
      default: 'laps',
      show: (o: SF.WidgetOptions) => String(o.car ?? '') !== 'pace',
      choices: [
        ['laps', 'Laps of the ghost'],
        ['gap', 'Gap to the leader']
      ]
    }
  ];
  const GHOSTFIELD_OPTIONS = [{ key: 'rows', label: 'Cars shown (by best lap)', type: 'number', default: 6, min: 1, max: 39, step: 1 }];
  // (1.1.2) the Sectors folder: which sector of the track (1-12, as many as it has Check Lanes; timing.ts)
  const SECTOR_OPTIONS = [{ key: 'sector', label: 'Sector', type: 'number', default: 1, min: 1, max: 12, step: 1 }];
  const runtimeSample = (type: string) => (lane: number | null, widget: Partial<SF.Widget>) => {
    const preview = typeof module !== 'undefined' ? require!('./widgetpreview.js') : root.WidgetPreview;
    return preview.content({ ...widget, type, lane: lane || 0 }).html;
  };
  const REGISTRY = [
    // ---- Race ----
    T('clock', 'Race Clock', 'Race', { title: 'Race clock', w: 200, options: CLOCK_OPTIONS }),
    T('racelaps', 'Race Lap Counter', 'Race', { title: 'Race laps', w: 140, options: RACELAPS_OPTIONS }),
    T('tokenclock', 'Token Clock', 'Race', { title: 'Token clock', perLane: true, w: 200, options: TOKENCLOCK_OPTIONS }),
    T('lights', 'Start Lights', 'Race', { title: 'Start lights', w: 180, options: LIGHTS_OPTIONS }),
    T('flag', 'Race Flag', 'Race', { title: 'Race flag', w: 180, optsLabel: 'Flag style', options: FLAG_OPTIONS }),
    T('info', 'Race Info', 'Race', { title: 'Race info', w: 300 }),
    T('enduroclock', 'Endurance Clock', 'Race', { title: 'Race clock', w: 460, h: 200, options: ENDURO_OPTIONS }),
    T('rcbanner', 'Race Control Banner', 'Race', { title: 'Race control', w: 620, h: 70, options: RCB_OPTIONS }),
    T('fastlap', 'Fastest Lap Banner', 'Race', { title: 'Fastest lap', w: 340, h: 90, options: FLB_OPTIONS }),
    T('leaderboard', 'Leaderboard', 'Race', { w: 420, h: 220, textSize: 18, options: LEADER_OPTIONS }),
    T('heatlist', 'Heat List', 'Race', { title: 'Heat list', w: 460, h: 200, textSize: 18, options: HEATLIST_OPTIONS }),
    T('nextheat', 'Next Heat', 'Race', { title: 'Next heat', w: 300, h: 160, textSize: 22, options: NEXTHEAT_OPTIONS }),
    T('logo', 'Logo', 'Race', {
      w: 200,
      h: 100,
      noTitle: true,
      options: [
        { key: 'image', label: 'Logo picture', type: 'image', fallback: 'clubLogo' },
        {
          key: 'fit',
          label: 'Fit',
          type: 'select',
          choices: [
            ['contain', 'Show the whole logo'],
            ['cover', 'Fill the widget (may crop)']
          ],
          default: 'contain'
        }
      ]
    }),
    // ---- Driver ----
    T('name', 'Driver Name', 'Driver', { title: 'Name', perLane: true, w: 200, options: NAME_OPTIONS }),
    T('nickname', 'Driver Nickname', 'Driver', { title: 'Nickname', perLane: true, w: 170 }),
    T('callsign', 'Driver Callsign', 'Driver', { title: 'Callsign', perLane: true, w: 100 }),
    T('avatar', 'Driver Avatar', 'Driver', { title: 'Avatar', perLane: true, w: 80, h: 80, options: AVATAR_OPTIONS }),
    T('driverflag', 'Driver Flag', 'Driver', { title: 'Driver flag', perLane: true, w: 90 }),
    // (SlotForge Grid, phase 4) Car Identity: the car's number on its colour, the one mark of a car on every screen. The Lane Colour widget is
    // dropped: it is out of the list (hidden), and a layout that has one still loads and shows the car's roundel in its place (timing.ts).
    T('carid', 'Car Identity', 'Driver', { title: 'Car', perLane: true, w: 60, h: 60, noTitle: true }),
    T('lanecolor', 'Car Colour', 'Driver', { title: 'Car colour', perLane: true, w: 60, hidden: true, replacedBy: 'carid' }),
    // ---- Slotcar ----
    T('carpicture', 'Slotcar Picture', 'Slotcar', { title: 'Slotcar picture', perLane: true, w: 160, h: 100, options: CARPIC_OPTIONS }),
    T('makelogo', 'Car Make Logo', 'Slotcar', {
      title: 'Car make logo',
      perLane: true,
      w: 90,
      h: 90,
      noTitle: true,
      options: MAKELOGO_OPTIONS
    }),
    T('carname', 'Slotcar Name', 'Slotcar', { title: 'Slotcar', perLane: true, w: 260 }),
    T('fuel', 'Fuel Level', 'Slotcar', { title: 'Fuel', perLane: true, w: 200, options: FUEL_OPTIONS }),
    T('damage', 'Damage', 'Slotcar', { title: 'Damage', perLane: true, w: 230, options: DAMAGE_OPTIONS }),
    T('repairtimer', 'Repair Timer', 'Slotcar', { title: 'Repair timer', perLane: true, w: 260, options: REPAIRTIMER_OPTIONS }),
    T('carfailure', 'Car Failure', 'Slotcar', { title: 'Car failure', perLane: true, w: 300, options: CARFAILURE_OPTIONS }),
    T('penalty', 'Penalty Points', 'Slotcar', { title: 'Penalty', perLane: true, w: 150, options: PENALTY_OPTIONS }),
    T('bop', 'Balance of Power', 'Slotcar', { title: 'Balance of Power', perLane: true, w: 170, options: BOP_OPTIONS }),
    T('speed', 'Slotcar Speed', 'Slotcar', { title: 'Speed', perLane: true, w: 190, options: SPEED_OPTIONS }),
    // ---- Team and Swaps ----
    T('teamname', 'Team Name', 'Team and Swaps', { title: 'Team', perLane: true, w: 220, options: [TEAM_OPTION] }),
    T('teampicture', 'Team Picture', 'Team and Swaps', { title: 'Team picture', perLane: true, w: 100, h: 100, options: TEAMPIC_OPTIONS }),
    T('stints', 'Stint Timeline', 'Team and Swaps', { title: 'Stints', w: 900, h: 220, textSize: 18, options: STINTS_OPTIONS }),
    T('currentdriver', 'Current Driver', 'Team and Swaps', { title: 'Current driver', perLane: true, w: 260, options: CURDRIVER_OPTIONS }),
    T('nextdriver', 'Next Driver', 'Team and Swaps', { title: 'Next driver', perLane: true, w: 260, options: NEXTDRIVER_OPTIONS }),
    T('swaptimer', 'Driver Swap Timer', 'Team and Swaps', { title: 'Swap timer', perLane: true, w: 230, options: SWAPTIMER_OPTIONS }),
    T('swapsignal', 'Driver Swap Signal', 'Team and Swaps', {
      title: 'Swap signal',
      perLane: true,
      w: 260,
      h: 110,
      options: SWAPSIGNAL_OPTIONS
    }),
    // ---- Position and Progress ----
    T('position', 'Position in Race', 'Position and Progress', { title: 'Position', perLane: true, w: 70, options: POSITION_OPTIONS }),
    T('gap', 'Gap to Leader', 'Position and Progress', { title: 'Gap to leader', perLane: true, w: 130, options: GAP_OPTIONS }), // (2026-12: or the interval to the car ahead)
    T('lap', 'Lap Number', 'Position and Progress', { title: 'Lap', perLane: true, w: 100 }),
    T('lapstogo', 'Laps To Go', 'Position and Progress', { title: 'Laps to go', perLane: true, w: 170, options: Ds.LAPSTOGO_OPTIONS }),
    T('distance', 'Distance Driven', 'Position and Progress', {
      title: 'Distance driven',
      perLane: true,
      w: 200,
      options: Ds.DISTANCE_OPTIONS
    }),
    T('distleft', 'Distance To Go', 'Position and Progress', {
      title: 'Distance to go',
      perLane: true,
      w: 200,
      options: Ds.DISTLEFT_OPTIONS
    }),
    T('gapline', 'Gap Line', 'Position and Progress', {
      title: 'Gap to the leader',
      w: 900,
      h: 140,
      textSize: 18,
      options: GAPLINE_OPTIONS
    }),
    T('champpoints', 'Championship Points', 'Position and Progress', { title: 'Points', perLane: true, w: 150, options: CHAMP_OPTIONS }),
    // ---- Lap Times and Records ----
    T('laptime', 'Current Lap Time', 'Lap Times and Records', { title: 'Lap time', perLane: true, w: 150, options: TIME_OPTIONS }),
    T('totaltime', 'Total Time', 'Lap Times and Records', { title: 'Total time', perLane: true, w: 200, options: TOTALTIME_OPTIONS }), // (1.63.0: how long the driver has been racing, see totalTimeHtml)
    T('lastlap', 'Lap Times List', 'Lap Times and Records', { title: 'Last lap', perLane: true, options: LAST_OPTIONS }),
    T('bestlap', 'Best Lap (this session)', 'Lap Times and Records', { title: 'Best lap', perLane: true }),
    T('avglap', 'Average Lap', 'Lap Times and Records', { title: 'Average lap', perLane: true }),
    T('medlap', 'Median Lap', 'Lap Times and Records', { title: 'Median lap', perLane: true }),
    T('pitstop', 'Pitstop Time', 'Lap Times and Records', { title: 'Pitstop time', perLane: true, w: 150 }),
    T('recordlap', 'Personal Best Lap', 'Lap Times and Records', { title: 'Record lap time', perLane: true }),
    T('sessionrecord', 'Session Record Lap', 'Lap Times and Records', { title: 'Session record lap', w: 220, options: RECORD_OPTIONS }),
    T('trackrecord', 'Track Record', 'Lap Times and Records', { title: 'Track record (ever set)', w: 220, options: RECORD_OPTIONS }),
    // ---- Sectors ---- (1.1.2, from SlotForge Timing 2.10.0: the sector times from the Carrera Check Lanes, sectortimes.ts; the title names the sector)
    T('sector', 'Sector', 'Sectors', { title: 'Sector', perLane: true, w: 150, options: SECTOR_OPTIONS }),
    T('bestsector', 'Best Sector', 'Sectors', { title: 'Best sector', perLane: true, w: 150, options: SECTOR_OPTIONS }),
    // ---- Ghost and Pace Car (phase 7: the ghost car, the Carrera pace car and the oXigen pace speed; ghostview.ts) ----
    T('ghostcar', 'Ghost Car', 'Ghost and Pace Car', { title: 'Ghost car', w: 270, h: 150, textSize: 10, options: GHOSTCAR_OPTIONS }),
    T('ghostfield', 'Ghost vs the Field', 'Ghost and Pace Car', {
      title: 'Ghost vs the field',
      w: 320,
      h: 225,
      textSize: 10,
      options: GHOSTFIELD_OPTIONS
    }),
    // (You vs the Ghost names its car in its title, "Car 3 vs ghost": titleOf)
    T('ghostdelta', 'You vs the Ghost', 'Ghost and Pace Car', {
      title: 'vs ghost',
      perLane: true,
      w: 185,
      h: 110,
      textSize: 10
    }),
    // ---- Car Control (oXigen speed effects: what car control does to the cars; carcontrolui.ts) ----
    T('speedlimits', 'Speed Limits', 'Car Control', {
      title: 'Top speed per car',
      w: 340,
      h: 220,
      textSize: 10,
      options: [
        { key: 'rows', label: 'Cars shown', type: 'number', default: 8, min: 1, max: 39, step: 1 },
        { key: 'only', label: 'Only cars that are limited', type: 'checkbox', default: false }
      ]
    }),
    T('speedlimit', 'Speed Limit', 'Car Control', { title: 'Top speed', perLane: true, w: 200, h: 110, textSize: 10 }),
    // ---- Driver data (SlotForge Grid, O11: what the oXigen controllers report about the driver; devicestats.ts reads car.thr and car.thrLap,
    // which every screen gets with the cars) ----
    T('throttles', 'Throttle', 'Driver data', {
      title: 'Trigger per car',
      w: 340,
      h: 220,
      textSize: 10,
      options: [{ key: 'rows', label: 'Cars shown', type: 'number', default: 8, min: 1, max: 39, step: 1 }]
    }),
    T('throttle', 'Car Throttle', 'Driver data', { title: 'Trigger', perLane: true, w: 220, h: 130, textSize: 10 }),
    // ---- KERS (push-to-pass that charges again, oxigenrules.ts kersOf): Scalextric Pro and oXigen ----
    T('kersall', 'KERS', 'Driver data', {
      title: 'KERS per car',
      w: 340,
      h: 220,
      textSize: 10,
      options: [{ key: 'rows', label: 'Cars shown', type: 'number', default: 8, min: 1, max: 39, step: 1 }]
    }),
    T('kers', 'Car KERS', 'Driver data', { title: 'KERS', perLane: true, w: 220, h: 110, textSize: 10 }),
    // ---- oXigen Race Rules (the rules the controllers enforce; oxigenrules.ts reads the race log and car.dev, as every screen gets them) ----
    T('oxrules', 'Track Rules', 'oXigen Race Rules', { title: 'Track rules', w: 260, h: 150, textSize: 10 }),
    T('oxpush', 'Push-to-Pass', 'oXigen Race Rules', { title: 'Push-to-pass', perLane: true, w: 180, h: 100, textSize: 10 }),
    T('oxcar', 'Car Rules', 'oXigen Race Rules', { title: 'Car rules', perLane: true, w: 240, h: 70, textSize: 10 }),
    // ---- Carrera Control Unit (C1, C2, C20, the pit limiter; carreraview.ts): the CU's fuel strategy, a car's box call, the jump start, held cars ----
    T('cufuel', 'CU Fuel Strategy', 'Carrera Control Unit', {
      title: 'Fuel strategy',
      w: 420,
      h: 210,
      textSize: 10,
      options: [{ key: 'rows', label: 'Cars shown', type: 'number', default: 6, min: 1, max: 8, step: 1 }]
    }),
    T('cubox', 'Box Call', 'Carrera Control Unit', { title: 'Box', perLane: true, w: 200, h: 80, textSize: 14 }),
    T('cujump', 'Jump Start', 'Carrera Control Unit', { title: 'Jump start', w: 260, h: 110, textSize: 10 }),
    T('cuhold', 'Held Cars', 'Carrera Control Unit', { title: 'Held cars', w: 300, h: 150, textSize: 10 }),
    // ---- Delta Timers ----
    // Delta Timers: the ordinary widget's time on the left and, on the right, a green (faster) or red (slower) badge with the difference (see delta.js)
    ...Object.keys(Dl.KINDS).map(type => {
      const k = Dl.KINDS[type];
      return T(type, k.label, 'Delta Timers', {
        title: k.title,
        perLane: true,
        w: k.record ? 340 : 290,
        options: [...Dl.optionsFor(type), ...(type === 'dlaptime' ? TIME_OPTIONS : k.record ? RECORD_OPTIONS : [])]
      });
    }),
    // ---- Tyres ----
    T('raceextra', 'Fuel, Tyre Change or Off-tracks', 'Slotcar', {
      title: 'Car',
      perLane: true,
      w: 100,
      textSize: 22,
      options: [
        {
          key: 'show',
          label: 'What it shows',
          type: 'select',
          default: 'fuel',
          choices: [
            ['fuel', 'Fuel left in %, with a bar'],
            ['tyres', 'Tyre changes made'],
            ['offs', 'Off-tracks']
          ]
        }
      ]
    }),
    T('tyre', 'Current Tyres', 'Tyres', { title: 'Tyres', perLane: true, w: 140, h: 80, textSize: 22, options: Ww.TYRE_OPTIONS }),
    T('tyrelife', 'Tyre Wear', 'Tyres', { title: 'Tyres', perLane: true, w: 160, h: 170, textSize: 22, options: Tyw.OPTIONS }), // (1.40.0: how much life the tyres of the car have left, see tyrewidgets.js)
    T('tyresets', 'Available Tyres', 'Tyres', {
      title: 'Available tyres',
      perLane: true,
      w: 360,
      h: 90,
      textSize: 20,
      options: Tyw.SETS_OPTIONS
    }), // (1.41.0: the sets that are left of every tyre, see tyrewidgets.js)
    T('pace', 'Push & Save', 'Push & Save', { title: 'Pace', perLane: true, w: 170, h: 100, textSize: 22, options: Pw.OPTIONS }), // (1.54.0: how hard the car is driven and what it does to the tyres and the fuel, see pacewidgets.js)
    // ---- Weather ----
    T('wxforecast', 'Weather Forecast', 'Weather', { title: 'Weather', w: 240, h: 80, options: Ww.FORECAST_OPTIONS }),
    T('wxconditions', 'Track Conditions', 'Weather', { title: 'Track conditions', w: 500, h: 60, textSize: 20, options: Ww.COND_OPTIONS }),
    T('racechart', 'Race Chart', 'Charts', {
      w: 480,
      h: 300,
      textSize: 16,
      options: [
        { key: 'chartDesign', label: 'Saved chart design', type: 'chartdesign', default: '', rerender: true },
        {
          key: 'trackDrawing',
          label: 'Live Track appearance',
          type: 'select',
          default: 'inherit',
          liveTrackOnly: true,
          choices: [
            ['inherit', 'Use chart design'],
            ['oval', 'Original · Coloured Lanes'],
            ['design', 'Circuit Artwork']
          ],
          hint: 'Both styles follow the race track’s imported layout. This overrides appearance for this widget only. Without a confirmed layout, the original oval is used. Preview imported tracks in Chart Editor.'
        }
      ]
    }),
    // ---- Custom ----
    T('textlane', 'Custom text (per car)', 'Custom', {
      hidden: true,
      perLane: true,
      w: 300,
      noTitle: true,
      options: textOpts(TEXT_LANE_VARS, TEXT_LANE_DEFAULT)
    }),
    T('textrace', 'Custom text (race)', 'Custom', {
      hidden: true,
      w: 300,
      noTitle: true,
      options: textOpts(TEXT_RACE_VARS, TEXT_RACE_DEFAULT)
    }),
    T('imagelane', 'Custom image (per car)', 'Custom', { hidden: true, perLane: true, w: 150, h: 150, noTitle: true }),
    T('imagerace', 'Custom image (race)', 'Custom', { hidden: true, w: 150, h: 150, noTitle: true }),
    // ---- Controls ----
    T('start', 'Start Button', 'Controls', { w: 140, title: 'Start', button: true, sample: 'Start' }),
    T('pause', 'Pause / Resume Button', 'Controls', { w: 170, title: 'Pause / Resume', button: true, sample: 'Pause' }),
    T('stop', 'Stop Button', 'Controls', { w: 120, title: 'Stop', button: true, sample: 'Stop' }),
    T('yellow', 'Yellow Flag Button', 'Controls', { w: 170, title: 'Yellow flag', button: true, sample: 'Yellow flag' }),
    T('red', 'Red Flag Button', 'Controls', { w: 150, title: 'Red flag', button: true, sample: 'Red flag' })
  ];
  // Insert each addition beside its existing folder, keeping palette and row-editor order stable.
  Stw.DEFINITIONS.forEach(([type, label, group, options]: [string, string, string, SF.WidgetOptionSpec[]]) => {
    const def = T(type, label, group, { perLane: true, w: 240, h: 130, textSize: 30, options });
    const last = REGISTRY.map(x => x.group).lastIndexOf(group);
    REGISTRY.splice(last < 0 ? REGISTRY.findIndex(x => x.group === 'Delta Timers') : last + 1, 0, def);
  });
  REGISTRY.splice(
    REGISTRY.map(x => x.group).lastIndexOf('Position and Progress') + 1,
    0,
    ...[
      ['classname', 'Class'],
      ['classposition', 'Class position'],
      ['classgap', 'Gap to class leader'],
      ['classpoints', 'Class points'],
      ['classbest', 'Class best lap']
    ].map(([type, label]) => T(type, label, 'Multi-Class', { perLane: true, w: 180, h: 85, textSize: 32 }))
  );
  REGISTRY.unshift(
    ...Aio.DEFINITIONS.map(([type, label, w, h]: [string, string, number, number]) =>
      T(type, label, 'All-in-One', {
        perLane: !['aiorace', 'aiohead', 'aiosectortower'].includes(type),
        layoutOnly: true,
        w,
        h,
        noTitle: true,
        textSize: 30,
        options: Aio.options(type)
      })
    )
  );
  REGISTRY.splice(
    REGISTRY.map(x => x.group).lastIndexOf('Pit Stops') + 1,
    0,
    ...[
      ['needsattention', 'Needs Attention'],
      ['recentevents', 'Recent Events']
    ].map(([type, label]) => T(type, label, 'Pit Stops', { w: 460, h: 360, textSize: 22, options: Pcw.options(type), layoutOnly: true }))
  );
  REGISTRY.splice(
    REGISTRY.findIndex(d => d.group === 'Custom'),
    0,
    T('pluginlane', 'Plugin car widget', 'Plugins', { perLane: true, layoutOnly: true, w: 240, h: 160, textSize: 28, noTitle: true }),
    T('pluginrace', 'Plugin race widget', 'Plugins', { layoutOnly: true, w: 400, h: 220, textSize: 28, noTitle: true })
  );
  // (2.4.0 review, speed) looked up in a map, built again whenever the list grows; the live page asks this for every widget on every frame
  const DEF_MAP = new Map();
  let defLen = -1;
  const def = (type: unknown) => {
    if (defLen !== REGISTRY.length) {
      DEF_MAP.clear();
      for (const d of REGISTRY) if (!DEF_MAP.has(d.type)) DEF_MAP.set(d.type, d);
      defLen = REGISTRY.length;
    }
    return DEF_MAP.get(type);
  };
  // All content previews use the same formatter as the live race. Controls keep
  // their static labels; they have no simulated hardware action.
  const sampleOf = (d: SF.WidgetKind, lane: number | null, widget: Partial<SF.Widget>) => {
    if (!d) return '';
    if (d.button) return (Number.isFinite(widget?.w) && root.WidgetCards?.button(d.type, d.sample || d.label)) || d.sample || d.label;
    return runtimeSample(d.type)(lane, widget);
  };
  const uid = () => Math.random().toString(36).slice(2, 10);
  const heightOf = (layout: SF.WidgetLayout) => Math.round((U * layout.ratioH) / layout.ratioW);
  // A layout as a page without buttons shows it (the Live Race pages, the fullscreen view): the control widgets (Start, Pause, Stop, the flags) are left out,
  // and widgets of lanes the track does not have too. When the controls sat at the bottom, the empty strip they leave is cut off, with the same margin below the
  // widgets as there is above them, so the widgets fill the page. { layout, cut }: the layout to build (the proportions changed when something was cut) and how many units were cut.
  const withoutControls = (layout: SF.WidgetLayout, lanes: number) => {
    const H = heightOf(layout),
      has = (w: SF.Widget) => {
        const d = def(w.type);
        return d && (!d.perLane || w.lane! < lanes);
      };
    const shown = layout.widgets.filter((w: SF.Widget) => has(w) && !def(w.type).button),
      gone = layout.widgets.some((w: SF.Widget) => has(w) && def(w.type).button);
    if (!gone || !shown.length) return { layout, cut: 0 };
    const top = Math.max(0, Math.min(...shown.map((w: SF.Widget) => w.y!))),
      h = Math.min(H, Math.max(1, Math.round(Math.max(...shown.map((w: SF.Widget) => w.y! + w.h)) + top)));
    if (h >= H) return { layout, cut: 0 };
    return { layout: { ...layout, ratioH: (layout.ratioW * h) / U }, cut: H - h };
  };

  // ---- geometry ----
  // Snap a position (or a moving edge): pull to a nearby edge of another widget, otherwise to the grid.
  // snap: false = free (whole units), true = the grid and the magnets, 'grid' = the grid only (hold Ctrl while dragging).
  function snapMove(pos: number, size: number, targets: number[], snap: string | boolean) {
    if (!snap) return Math.round(pos);
    if (snap === 'grid') return Math.round(pos / GRID) * GRID;
    let best = null;
    for (const t of targets)
      for (const d of [t - pos, t - (pos + size)]) if (Math.abs(d) <= MAG && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    return best === null ? Math.round(pos / GRID) * GRID : Math.round((pos + best) * 100) / 100; // (a hundredth of a unit: no 96.99999999999999 in a saved layout)
  }
  function snapEdge(v: number, targets: number[], snap: string | boolean) {
    if (!snap) return Math.round(v);
    if (snap === 'grid') return Math.round(v / GRID) * GRID;
    let best = null;
    for (const t of targets) {
      const d = t - v;
      if (Math.abs(d) <= MAG && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    }
    return best === null ? Math.round(v / GRID) * GRID : v + best; // (v + (t - v) is exactly t, so no rounding is needed here)
  }
  const edgesX = (others: any, W: number, g: SF.LayoutGuides | null | undefined) => [
    // any: widgets (SF.Widget's x and y are optional: a placed widget has them)
    0,
    W,
    ...((g && g.v) || []),
    ...others.flatMap((o: any) => [o.x, o.x + o.w]) // any: one of them
  ];
  const edgesY = (others: any, H: number, g: SF.LayoutGuides | null | undefined) => [
    // any: widgets (SF.Widget's x and y are optional: a placed widget has them)
    0,
    H,
    ...((g && g.h) || []),
    ...others.flatMap((o: any) => [o.y, o.y + o.h]) // any: one of them
  ];
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

  function moveWidget(
    w: SF.LayoutRect,
    dx: number,
    dy: number,
    others: any, // any: widgets, as edgesX
    W: number,
    H: number,
    snap: string | boolean,
    guides: SF.LayoutGuides | null | undefined
  ) {
    const x = snapMove(w.x + dx, w.w, edgesX(others, W, guides), snap),
      y = snapMove(w.y + dy, w.h, edgesY(others, H, guides), snap);
    return { x: clamp(x, 0, W - w.w), y: clamp(y, 0, H - w.h) };
  }
  // handle: 'nw' | 'ne' | 'sw' | 'se' (the corner being dragged)
  function resizeWidget(
    w: any, // any: a widget or a box (SF.Widget's x and y are optional: a placed widget has them)
    handle: string,
    dx: number,
    dy: number,
    others: any, // any: widgets, as edgesX
    W: number,
    H: number,
    snap: string | boolean,
    guides: SF.LayoutGuides | null | undefined
  ) {
    let l = w.x,
      r = w.x + w.w,
      t = w.y,
      b = w.y + w.h;
    if (handle.includes('w')) l = snapEdge(l + dx, edgesX(others, W, guides), snap);
    if (handle.includes('e')) r = snapEdge(r + dx, edgesX(others, W, guides), snap);
    if (handle.includes('n')) t = snapEdge(t + dy, edgesY(others, H, guides), snap);
    if (handle.includes('s')) b = snapEdge(b + dy, edgesY(others, H, guides), snap);
    l = clamp(l, 0, W);
    r = clamp(r, 0, W);
    t = clamp(t, 0, H);
    b = clamp(b, 0, H);
    if (r - l < MIN) {
      if (handle.includes('e')) r = Math.min(W, l + MIN);
      else l = r - MIN;
    }
    if (b - t < MIN) {
      if (handle.includes('s')) b = Math.min(H, t + MIN);
      else t = b - MIN;
    }
    return { x: l, y: t, w: r - l, h: b - t };
  }

  // The lines to draw while dragging: where an edge of the box lines up exactly with an edge of another widget or a guideline
  // (the page's own edges are left out). { v: [x...], h: [y...] }
  function snapLines(box: SF.LayoutRect, others: any, W: number, H: number, guides: SF.LayoutGuides | null | undefined) {
    // any: widgets, as edgesX
    const near = (a: number, b: number) => Math.abs(a - b) < 0.01,
      hit = (edges: number[], mine: number[]) => [
        ...new Set(mine.filter((m: number) => edges.some((e: number) => near(e, m))).map((m: number) => Math.round(m * 100) / 100))
      ];
    const ex = edgesX(others, W, guides).filter(e => e > 0 && e < W),
      ey = edgesY(others, H, guides).filter(e => e > 0 && e < H);
    return { v: hit(ex, [box.x, box.x + box.w]), h: hit(ey, [box.y, box.y + box.h]) };
  }
  // Tidy to the grid: every edge goes to the nearest grid line (or the page's edge when that is closer), so widgets that touched still touch.
  // Returns the new { x, y, w, h } for each widget in the list, in the same order.
  function tidy(list: any, W: number, H: number) {
    // any: widgets, as edgesX
    const edge = (v: number, max: number) => {
      const g = clamp(Math.round(v / GRID) * GRID, 0, max);
      return Math.abs(max - v) < Math.abs(g - v) ? max : g;
    };
    return list.map((w: any) => {
      // any: one of them
      let l = edge(w.x, W),
        r = edge(w.x + w.w, W),
        t = edge(w.y, H),
        b = edge(w.y + w.h, H);
      if (r - l < MIN) {
        if (l + MIN <= W) r = l + MIN;
        else l = r - MIN;
      }
      if (b - t < MIN) {
        if (t + MIN <= H) b = t + MIN;
        else t = b - MIN;
      }
      return { x: l, y: t, w: r - l, h: b - t };
    });
  }

  // ---- arranging several widgets (1.47.0) ----
  // Each of these takes the widgets (anything with x, y, w, h) and gives back the new { x, y, w, h } for each one, in the same order. Nothing is changed in place.
  // where: 'left' | 'center' | 'right' (across) or 'top' | 'middle' | 'bottom' (down); to: the box they line up with ({ x, y, w, h }: the selection's box, or the page for one widget)
  function alignRects(list: any, where: string, to: SF.LayoutRect) {
    // any: widgets, as edgesX
    return list.map((g: any) => {
      // any: one of them
      const q = { x: g.x, y: g.y, w: g.w, h: g.h };
      if (where === 'left') q.x = to.x;
      else if (where === 'right') q.x = to.x + to.w - g.w;
      else if (where === 'center') q.x = r2(to.x + (to.w - g.w) / 2);
      else if (where === 'top') q.y = to.y;
      else if (where === 'bottom') q.y = to.y + to.h - g.h;
      else if (where === 'middle') q.y = r2(to.y + (to.h - g.h) / 2);
      return q;
    });
  }
  // The same gap between neighbours: the first and the last (by place) stay, the ones between spread out. axis: 'x' (across) or 'y' (down).
  // Gives null when the widgets are wider together than the room between the outer ones (there would be no gap).
  function distributeRects(list: any, axis: string) {
    // any: widgets, as edgesX
    const pos = axis === 'x' ? 'x' : 'y',
      size = axis === 'x' ? 'w' : 'h';
    const order = list.map((_g: any, i: number) => i).sort((a: number, b: number) => list[a][pos] - list[b][pos] || a - b); // any: one of them
    if (order.length < 3) return list.map((g: any) => ({ x: g.x, y: g.y, w: g.w, h: g.h })); // any: one of them
    const first = list[order[0]],
      last = list[order[order.length - 1]];
    const span = last[pos] + last[size] - first[pos],
      used = order.reduce((n: number, i: number) => n + list[i][size], 0),
      gap = (span - used) / (order.length - 1);
    if (gap < 0) return null;
    const out: SF.LayoutRect[] = list.map((g: any) => ({ x: g.x, y: g.y, w: g.w, h: g.h })); // any: one of them
    let at = first[pos];
    order.forEach((i: number) => {
      out[i][pos] = r2(at);
      at += list[i][size] + gap;
    });
    return out;
  }
  // Mirrored places. kind: 'sel-x' left to right inside the box of the list, 'page-x' around the middle of the page, 'sel-y' top to bottom inside the box of the list
  function mirrorRects(list: any, kind: string, W: number, _H: number) {
    // any: widgets, as edgesX
    const b = bbox(list);
    return list.map((g: any) => {
      // any: one of them
      const q = { x: g.x, y: g.y, w: g.w, h: g.h };
      if (kind === 'sel-x') q.x = r2(2 * b.x + b.w - g.x - g.w);
      else if (kind === 'page-x') q.x = r2(W - g.x - g.w);
      else if (kind === 'sel-y') q.y = r2(2 * b.y + b.h - g.y - g.h);
      return q;
    });
  }
  // A widget mirrored left to right also swaps its left and right text alignment (center stays) and flips its pictures when it has a Mirror setting.
  // Gives only what changes: { titleAlign, valueAlign, opt } (opt is a complete new copy of the widget's settings).
  const MIRROR_KEYS = ['carMirror', 'avatarMirror', 'flagMirror', 'imageMirror'];
  function mirrorSettings(w: SF.Widget) {
    const d = def(w.type),
      out: { titleAlign?: string; valueAlign?: string; opt?: SF.WidgetOptions } = {},
      swap = (a: string | undefined) => (a === 'left' ? 'right' : a === 'right' ? 'left' : a);
    if (!d.button) {
      const t = titleAlignOf(w);
      if (t !== 'center') out.titleAlign = swap(t);
      {
        const v = valueAlignOf(w);
        if (v !== 'center') out.valueAlign = swap(v);
      } // (a Leaderboard has no text alignment: valueAlignOf says center)
    }
    const keys = MIRROR_KEYS.filter(k => (d.options || []).some((o: SF.WidgetOptionSpec) => o.key === k));
    if (keys.length) {
      out.opt = { ...(w.opt || {}) };
      keys.forEach(k => {
        out.opt![k] = !out.opt![k];
      });
    }
    return out;
  }
  // Resizing several widgets at once: the box that held them (box0) became nb; every widget keeps its place in it (its edges scale with the box).
  // An edge that was the edge of the box goes exactly where the box's edge went (so a magnet or a guideline stays exact); the others go to the grid when snapping (snap is true or 'grid') or to whole units.
  function scaleGroup(from: any, box0: SF.LayoutRect, nb: SF.LayoutRect, snap: string | boolean, W: number, H: number) {
    // any: widgets, as edgesX
    const sx = box0.w > 0 ? nb.w / box0.w : 1,
      sy = box0.h > 0 ? nb.h / box0.h : 1;
    // (2.4.0 review) the axis is named: with the same scale across and down, the bottom edge was taken for a right edge
    const edge = (v: number, lo: number, newLo: number, scale: number, across: boolean) => {
      if (v === lo) return newLo;
      if (v === lo + (across ? box0.w : box0.h)) return newLo + (across ? nb.w : nb.h);
      if (scale === 1) return newLo + (v - lo); // (this way is not resized: the widgets are not moved to the grid)
      const at = newLo + (v - lo) * scale;
      return snap ? Math.round(at / GRID) * GRID : Math.round(at);
    };
    return from.map((g: any) => {
      // any: one of them
      let l = edge(g.x, box0.x, nb.x, sx, true),
        r = edge(g.x + g.w, box0.x, nb.x, sx, true),
        t = edge(g.y, box0.y, nb.y, sy, false),
        b = edge(g.y + g.h, box0.y, nb.y, sy, false);
      l = clamp(l, 0, W);
      r = clamp(r, 0, W);
      t = clamp(t, 0, H);
      b = clamp(b, 0, H);
      if (r - l < MIN) {
        if (l + MIN <= W) r = l + MIN;
        else l = r - MIN;
      }
      if (b - t < MIN) {
        if (t + MIN <= H) b = t + MIN;
        else t = b - MIN;
      }
      return { x: r2(l), y: r2(t), w: r2(r - l), h: r2(b - t) };
    });
  }

  // Explicit presentation adapters. Saved layouts retain only their existing type.
  const LAYOUT_GROUPS = {
    list: ['lastlap'],
    stock: ['tyresets'],
    gauge: ['tyrelife', 'pace', 'fuel'],
    rows: ['leaderboard'],
    weather: ['tyre', 'wxforecast', 'wxconditions'],
    delta: ['dlaptime', 'dlaplap', 'davglap', 'dmedlap', 'dbestlap', 'drecordlap', 'dpitstop', 'dsessionrecord', 'dtrackrecord'],
    media: [
      'lights',
      'flag',
      'logo',
      'avatar',
      'driverflag',
      'carid',
      'lanecolor',
      'carpicture',
      'makelogo',
      'teampicture',
      'imagelane',
      'imagerace'
    ],
    chart: ['racechart'],
    ghost: ['ghostcar', 'ghostfield', 'ghostdelta', 'cufuel', 'cubox', 'cujump', 'cuhold'],
    carcontrol: ['speedlimits', 'speedlimit', 'throttles', 'throttle'], // (the Throttle widgets are laid out the same way: blocks in em)
    oxrules: ['oxrules', 'oxpush', 'oxcar', 'kersall', 'kers'],
    flow: ['heatlist', 'nextheat', 'sessionrecord', 'trackrecord', 'classname'],
    pitcontrol: ['needsattention', 'recentevents']
  };
  for (const d of REGISTRY) {
    d.layout =
      Object.entries(LAYOUT_GROUPS).find(([, types]) => types.includes(d.type))?.[0] ||
      (Aio.TYPES.has(d.type) ? 'aio' : Stw.TYPES?.has(d.type) ? 'strategy' : 'text');
    d.updates = ['name', 'nickname', 'callsign', 'carname'].includes(d.type) ? 'identity' : 'frame';
  }
  function layoutOfWidget(w: any) {
    // any: a widget (its opt.style is tested with includes, which wants a string)
    if (w.opt?.composition) return 'composition';
    if (w.type === 'clock' && FITTED_CLOCKS.includes(clockStyleOf(w) || '')) return 'clock';
    return def(w.type)?.layout || 'text';
  }

  const newWidget = (type: string, lane?: number | null, x?: number, y?: number): any => {
    // any: an SF.Widget, but editor.ts (set r2) still reads its x, y and lane as plain numbers (typing it surfaces 4 errors there)
    const d = def(type);
    return {
      id: uid(),
      type,
      lane: d.perLane ? lane || 0 : null,
      x,
      y,
      w: d.w,
      h: d.h,
      textSize: '',
      textColor: '',
      bgColor: '',
      title: '',
      showTitle: !d.noTitle,
      titleSize: '',
      titleBold: false,
      valueBold: true,
      valueItalic: false,
      opt: type === 'tyrelife' ? { barStyle: 'original' } : {}
    };
  };

  // ---- groups, titles, colours, guidelines, duplicating ----
  const bbox = (list: any) => {
    // any: widgets, as edgesX
    const l = Math.min(...list.map((g: any) => g.x)), // any: one of them
      t = Math.min(...list.map((g: any) => g.y)); // any: one of them
    return { x: l, y: t, w: Math.max(...list.map((g: any) => g.x + g.w)) - l, h: Math.max(...list.map((g: any) => g.y + g.h)) - t }; // any: one of them; any: one of them
  };
  // A widget's own colour wins, then its lane's colour, then the theme (an empty string means "theme").
  const colorsOf = (w: SF.Widget, layout: SF.WidgetLayout | null | undefined) => {
    const lc = (layout && layout.laneColors && w.lane !== null && w.lane !== undefined && layout.laneColors[w.lane]) || {};
    const F = frameModule(),
      mode = F ? F.laneStyle(w, layout) : 'full';
    if (w.type === 'clock' && w.opt?.flagColour !== false)
      return { color: 'var(--clock-green)', bg: F?.modern(w, layout) ? F.baseColour(w, layout) : w.bgColor || '' };
    if (F?.modern(w, layout)) return { color: w.textColor || '', bg: F.baseColour(w, layout) };
    if (mode !== 'full' && def(w.type)?.perLane)
      return { color: w.textColor || (w.bgColor ? (F.hex(w.bgColor) ? Dl.onColor(w.bgColor) : lc.text || '') : ''), bg: w.bgColor || '' };
    return { color: w.textColor || lc.text || '', bg: w.bgColor || lc.bg || '' };
  };
  const laneBackgroundOf = (w: any, layout: SF.WidgetLayout | undefined) =>
    // any: a widget: Number.isInteger checks its lane before it is compared and read with
    def(w.type)?.perLane && Number.isInteger(w.lane) && w.lane >= 0 && w.lane < LANES
      ? cssVal(layout && layout.laneColors && layout.laneColors[w.lane]?.bg)
      : '';
  // Text styling shared by the editor and the live page. Old layouts without these
  // settings look as before (bold value). Titles are overlays, so they never move
  // the displayed value away from the mathematical centre of its widget.
  // (a widget theme can change what is not set: the weight, italic and alignment come from --wt-* when the widget has no choice of its own;
  // without a theme they fall back to the standard ones, so a Classic widget looks exactly as before)
  const valueStyleOf = (w: SF.Widget) => {
    const a = valueAlignOf(w),
      justify = a === 'left' ? 'flex-start' : a === 'right' ? 'flex-end' : 'center',
      own = !!w.valueAlign && w.type !== 'leaderboard';
    // (bold, the standard, is the theme's weight; italic off is the theme's style: a theme's italics are a switch of the theme)
    const weight = w.valueBold === false ? '400' : 'var(--wt-weight,600)',
      italic = w.valueItalic ? 'font-style:italic;' : 'font-style:var(--wt-style,normal);';
    return `font-weight:${weight};${italic}justify-content:${own ? justify : `var(--wt-justify,${justify})`};text-align:${own ? a : `var(--wt-align,${a})`};`;
  };
  const titleStyleOf = (w: SF.Widget) => {
    const a = titleAlignOf(w);
    // The title is a layer of its own in the corner (1.1.5): it never moves the value (Frame.fitTitle).
    // Kept titleSpace data from older layouts is still ignored.
    const pos = `left:12px;right:12px;top:6px;text-align:${a};`;
    return `font-size:${(w.titleSize || 12) / 10}cqw;${w.type === 'clock' ? 'color:var(--muted);' : ''}${w.titleBold ? 'font-weight:700;' : ''}${pos}`;
  };
  // Alignment of the title and of the text (the value) in a widget: left, center or right. The standard is what the widgets always did: title left, value centered.
  // The Leaderboard has no text alignment (its columns come from the layout you make); a Leaderboard still has a title. A header cell of a row design follows its column.
  const ALIGNS = [
    ['left', 'Left'],
    ['center', 'Center'],
    ['right', 'Right']
  ];
  const alignOf = (v: string | undefined, standard: string) => (ALIGNS.some(a => a[0] === v) ? v : standard);
  const titleAlignOf = (w: SF.Widget) => alignOf(w && w.titleAlign, 'left'),
    valueAlignOf = (w: SF.Widget) =>
      w && w.type === 'leaderboard' ? 'center' : alignOf(w && w.valueAlign, Pcw.TYPES.has(w?.type) ? 'left' : 'center');
  const alignClassOf = (w: SF.Widget) =>
    (titleAlignOf(w) === 'left' ? '' : titleAlignOf(w) === 'center' ? ' ta-c' : ' ta-r') +
    (valueAlignOf(w) === 'center' ? '' : valueAlignOf(w) === 'left' ? ' va-l' : ' va-r');
  // (1.1.2) the sector a Sector or Best Sector widget shows (1-12)
  const sectorOf = (opt: SF.WidgetOptions | null | undefined) => clampInt(opt?.sector, 1, 12, 1);
  const titleOf = (w: SF.Widget) =>
    (w.title && w.title.trim()) ||
    (w.type === 'ghostcar' && String(w.opt?.car ?? '') === 'pace' ? 'Pace car' : '') ||
    (w.type === 'speed' && ['trap', 'trapreal'].includes(String(w.opt?.mode ?? '')) ? 'Speed trap' : '') ||
    (w.type === 'ghostdelta' && Number.isInteger(w.lane) ? `Car ${w.lane! + 1} vs ghost` : '') ||
    (w.type === 'sector' ? 'Sector ' + sectorOf(w.opt) : w.type === 'bestsector' ? 'Best S' + sectorOf(w.opt) : '') ||
    def(w.type).title ||
    def(w.type).label;
  const showTitleOf = (w: SF.Widget) => w.showTitle !== false && !def(w.type).button;
  // dir: 'vertical' | 'horizontal' | 'both'; count lanes give count - 1 evenly spaced lines
  function guidesFor(count: number, dir: string, W: number, H: number) {
    const at = (len: number, i: number) => Math.round(((len * i) / count) * 100) / 100,
      v = [],
      h = [];
    for (let i = 1; i < count; i++) {
      if (dir !== 'horizontal') v.push(at(W, i));
      if (dir !== 'vertical') h.push(at(H, i));
    }
    return { v, h };
  }
  // Copies of the selection for the next lane, one step away (default: just below the group).
  function duplicateWidgets(sel: any, step: { x: number; y: number } | null | undefined, W: number, H: number) {
    // any: widgets, as edgesX
    const box = bbox(sel),
      s = step || { x: 0, y: box.h + 2 * GRID };
    let dx = clamp(s.x, -box.x, W - box.x - box.w),
      dy = clamp(s.y, -box.y, H - box.y - box.h);
    // (2.4.0 review) no room below (the bottom of the page, a row design): beside it, so the copies do not lie exactly on the originals
    if (!step && Math.abs(dy) < box.h && Math.abs(dx) < box.w) {
      const right = clamp(box.w + 2 * GRID, -box.x, W - box.x - box.w),
        left = clamp(-(box.w + 2 * GRID), -box.x, W - box.x - box.w),
        side = Math.abs(right) >= box.w ? right : Math.abs(left) >= box.w ? left : null;
      if (side !== null) dx = side; // (dy stays what fits: a copy never leaves the page)
    }
    return sel.map((g: any) => {
      // any: one of them
      const copy = {
        ...JSON.parse(JSON.stringify(g)),
        id: uid(),
        x: g.x + dx,
        y: g.y + dy,
        lane: g.lane === null || g.lane === undefined ? g.lane : Math.min(LANES - 1, g.lane + 1)
      };
      delete copy.follow; // (audit 2026-11: a copy for the next lane shows that lane, not the followed one again)
      return copy;
    });
  }
  // The saved order is the paint order: later widgets appear in front of earlier
  // ones, including their shadows. Move a selection by one neighbouring layer or
  // all the way to either edge without changing its internal order.
  function stackWidgets(list: SF.Widget[], selected: SF.Widget[] | null | undefined, where: string) {
    const all = Array.isArray(list) ? [...list] : [],
      pick = new Set(selected || []);
    if (!pick.size || !['front', 'forward', 'backward', 'back'].includes(where)) return all;
    if (where === 'front') return [...all.filter(w => !pick.has(w)), ...all.filter(w => pick.has(w))];
    if (where === 'back') return [...all.filter(w => pick.has(w)), ...all.filter(w => !pick.has(w))];
    if (where === 'forward')
      for (let i = all.length - 2; i >= 0; i--) if (pick.has(all[i]) && !pick.has(all[i + 1])) [all[i], all[i + 1]] = [all[i + 1], all[i]];
    if (where === 'backward')
      for (let i = 1; i < all.length; i++) if (pick.has(all[i]) && !pick.has(all[i - 1])) [all[i], all[i - 1]] = [all[i - 1], all[i]];
    return all;
  }
  const stepFrom = (srcBox: SF.LayoutRect, copies: SF.Widget[]) => {
    const b = bbox(copies);
    return { x: b.x - srcBox.x, y: b.y - srcBox.y };
  };

  // the lanes of a track: a number, or (an older track) a list of its lanes
  const trackLanes = (track: { lanes?: unknown; laneCount?: unknown } | null | undefined) =>
    Array.isArray(track?.lanes) ? track!.lanes.length : Math.floor(Number(track?.lanes) || Number(track?.laneCount) || 0);
  // (SlotForge Grid, plan §7 "Built-in layouts", phase 4) The built-in layouts, chosen by the number of cars of the race (not the lanes):
  //   "Carrera 6+2": Carrera Digital, six cars as rows, then the ghost car (car 7) and the pace car (car 8) as two slim rows, and the Sector Bar;
  //   "Digital 8":   up to 8 cars, a row each (the race header, a header row with the names of the columns, the controls);
  //   "Digital 20":  9 to 20 cars, one leaderboard tower;
  //   "Digital 39":  21 to 39 cars, two towers side by side (places 1-20 and 21-39).
  // A row starts with the car's roundel (Car Identity). The race window and the second screen leave the controls out (the Race Control bar has them).
  type LayoutAdd = (type: string, x: number, y: number, w: number, h: number, lane?: number, opt?: SF.WidgetOptions) => void;
  function blank(id: string, name: string): [SF.WidgetLayout, LayoutAdd] {
    const L: SF.WidgetLayout = { id, name, ratioW: 16, ratioH: 9, widgets: [], guides: { v: [], h: [] }, laneColors: [] };
    const add: LayoutAdd = (type, x, y, w, h, lane, opt) => {
      const g = newWidget(type, lane, x, y);
      g.w = w;
      g.h = h;
      if (opt) g.opt = { ...(g.opt || {}), ...opt };
      L.widgets.push(g);
    };
    return [L, add];
  }
  const header = (add: LayoutAdd) => {
    add('clock', 10, 10, 200, 60);
    add('info', 220, 10, 330, 60);
    add('flag', 560, 10, 200, 60);
    add('lights', 770, 10, 220, 60);
  };
  // (narrow: Carrera 6+2, where the Sector Bar is beside them)
  const controls = (add: LayoutAdd, narrow = false) => {
    if (narrow) {
      add('start', 10, 490, 90, 62);
      add('pause', 105, 490, 100, 62);
      add('stop', 210, 490, 80, 62);
      add('yellow', 295, 490, 85, 62);
      add('red', 385, 490, 85, 62);
      return;
    }
    add('start', 10, 490, 150, 62);
    add('pause', 170, 490, 170, 62);
    add('stop', 350, 490, 120, 62);
    add('yellow', 480, 490, 170, 62);
    add('red', 660, 490, 150, 62);
  };
  // the columns of a row of the rows layouts: [type, x, w, the name in the header row]
  const ROW_COLS: [string, number, number, string][] = [
    ['position', 50, 50, 'Pos'],
    ['name', 105, 245, 'Driver'],
    ['lap', 355, 95, 'Lap'],
    ['laptime', 455, 135, 'Lap time'],
    ['lastlap', 595, 135, 'Last lap'],
    ['bestlap', 735, 135, 'Best lap'],
    ['gap', 875, 115, 'Gap']
  ];
  // (raceextras.ts) with fuel, tyre changes or off-tracks: their columns before the gap; the lap time makes way (it says nearly what Last lap says)
  const EXTRA_COLS: Record<string, [string, number]> = { fuel: ['Fuel', 95], tyres: ['Tyres', 75], offs: ['Off-tracks', 80] };
  function rowCols(extras?: string[] | null): [string, number, number, string][] {
    const list = (extras || []).filter(k => EXTRA_COLS[k]);
    if (!list.length) return ROW_COLS;
    const cols: [string, number, string][] = [
      ['position', 50, 'Pos'],
      ['name', 0, 'Driver'],
      ['lap', 85, 'Lap'],
      ['lastlap', 115, 'Last lap'],
      ['bestlap', 115, 'Best lap'],
      ...list.map((k): [string, number, string] => ['raceextra:' + k, EXTRA_COLS[k]![1], EXTRA_COLS[k]![0]]),
      ['gap', 105, 'Gap']
    ];
    cols[1]![1] = 940 - cols.reduce((n, c) => n + c[1], 0) - 5 * (cols.length - 1);
    let x = 50;
    return cols.map(([type, w, text]) => {
      const at = x;
      x += w + 5;
      return [type, at, w, text];
    });
  }
  const addCell = (add: LayoutAdd, [type, x, w]: [string, number, number, string], y: number, h: number, lane: number) => {
    const [t, show] = type.split(':');
    add(t!, x, y, w, h, lane, show ? { show } : undefined);
  };
  // the names of the columns once, as a header row, so a cell has no title of its own over its value
  const headerRow = (L: SF.WidgetLayout, add: LayoutAdd, cols: [string, number, number, string][], y = 78) =>
    cols.forEach(([, x, w, text]) => {
      add('textrace', x, y, w, 22);
      const g = L.widgets[L.widgets.length - 1];
      g.opt = { text };
      g.textSize = '9';
      g.textColor = '#98a0ab';
    });
  const untitled = (L: SF.WidgetLayout) =>
    L.widgets.forEach((g: SF.Widget) => {
      if (g.lane !== null && g.lane !== undefined) g.showTitle = false;
    });
  // "Digital 8": eight rows, each the car's roundel and seven cells
  // slots (oXigen "On the track"): the car slots of the race, a row each from the top, in slot order (a controller ID without a car leaves no
  // empty row); none given: cars 1-8
  function digital8Layout(slots?: number[] | null, extras?: string[] | null) {
    const [L, add] = blank('digital8', 'Digital 8'),
      cols = rowCols(extras);
    header(add);
    headerRow(L, add, cols);
    const rows = Array.isArray(slots)
      ? [...new Set(slots.filter(s => Number.isInteger(s) && s >= 0))].sort((a, b) => a - b).slice(0, BUILT_IN_LANES)
      : Array.from({ length: BUILT_IN_LANES }, (_, k) => k);
    rows.forEach((lane, k) => {
      const y = 104 + k * 47,
        h = 43;
      add('carid', 10, y, 35, h, lane);
      cols.forEach(c => addCell(add, c, y, h, lane));
    });
    L.placeRows = { lanes: rows, top: 104, step: 47 }; // (1.1.3: the rows follow the race, canvas.ts placeShift)
    untitled(L);
    controls(add);
    return L;
  }
  // "Carrera 6+2": six cars as rows; the ghost car and the pace car (cars 7 and 8, which a Control Unit races by itself) as two slim rows
  // that show only what they drive (no position or gap: they are not in the classification); (1.1.2) the Sector Bar (1.1.3: of the leader) below
  // them, beside narrower controls (the Check Lanes' sector times; it replaces the Sector Times widget). slots (Carrera "On the track"): the car slots of
  // the race, a row each from the top, in slot order, so an address without a car leaves no empty row (none given: all six)
  function carreraLayout(slots?: number[] | null, extras?: string[] | null) {
    const [L, add] = blank('carrera62', 'Carrera 6+2'),
      cols = rowCols(extras);
    header(add);
    headerRow(L, add, cols);
    const rows = Array.isArray(slots)
      ? [...new Set(slots.filter(s => Number.isInteger(s) && s >= 0 && s < 6))].sort((a, b) => a - b)
      : [0, 1, 2, 3, 4, 5];
    rows.forEach((lane, k) => {
      const y = 104 + k * 46,
        h = 42;
      add('carid', 10, y, 35, h, lane);
      cols.forEach(c => addCell(add, c, y, h, lane));
    });
    L.placeRows = { lanes: rows, top: 104, step: 46 }; // (1.1.3: the six car rows follow the race; the ghost and pace car rows stay, canvas.ts placeShift)
    [
      [6, 'Ghost car'],
      [7, 'Pace car']
    ].forEach(([lane, text], k) => {
      const y = 382 + k * 32,
        h = 28;
      add('carid', 15, y, 25, h, lane as number);
      const lap = cols.find(c => c[0] === 'lap')!;
      add('textlane', 50, y, lap[1] - 55, h, lane as number, { text: text + ' · {name}' });
      cols.filter(c => ['lap', 'lastlap', 'bestlap'].includes(c[0])).forEach(c => addCell(add, c, y, h, lane as number));
    });
    untitled(L);
    // (1.1.2) the Sector Bar, set to follow the race leader (1.1.3): the sectors from the Check Lanes (a note when the track has none)
    add('aiosectors', 480, 448, 510, 104, rows[0] ?? 0, { follow: 'leader' }); // (1.1.3: it follows the leader)
    controls(add, true);
    return L;
  }
  // "Digital 20" (9-20 cars) is one leaderboard tower; "Digital 39" (21-39 cars) two towers side by side (places 1-20 and 21-39)
  function manyLayout(lanes: number, extras?: string[] | null) {
    const two = lanes > 20,
      more = Object.fromEntries((extras || []).filter(k => EXTRA_COLS[k]).map(k => ['colX' + k, true]));
    const [L, add] = blank(two ? 'digital39' : 'digital20', two ? 'Digital 39' : 'Digital 20');
    header(add);
    if (two) {
      add('leaderboard', 10, 78, 485, 404, undefined, { from: 1, to: 20, ...more });
      add('leaderboard', 505, 78, 485, 404, undefined, { from: 21, to: 0, ...more });
    } else add('leaderboard', 10, 78, 980, 404, undefined, { from: 1, to: 0, ...more });
    controls(add);
    return L;
  }
  // the built-in layouts, as the layout list offers them
  const BUILT_INS = [
    {
      id: 'carrera62',
      name: 'Carrera 6+2',
      note: 'Used when a race setup has none, with Carrera Digital: six cars, the ghost car and the pace car',
      make: () => carreraLayout()
    },
    {
      id: 'digital8',
      name: 'Digital 8',
      note: 'Used when a race setup has none, for up to 8 cars: a row for each car',
      make: () => digital8Layout()
    },
    {
      id: 'digital20',
      name: 'Digital 20',
      note: 'Used when a race setup has none, for 9 to 20 cars: one leaderboard',
      make: () => manyLayout(20)
    },
    {
      id: 'digital39',
      name: 'Digital 39',
      note: 'Used when a race setup has none, for 21 to 39 cars: two leaderboards',
      make: () => manyLayout(39)
    }
  ];
  // the built-in layout of a race that has none of its own: by its number of cars; system: the timing hardware ('carrera': Carrera 6+2)
  // extras (raceextras.ts wanted): the columns this race needs
  function defaultLayout(cars?: number, system?: string, slots?: number[] | null, extras?: string[] | null) {
    if (system === 'carrera') return carreraLayout(slots, extras);
    // (oXigen "On the track") the cars of the race decide, not the 39 controller IDs: a row each up to 8, else the leaderboards
    if (Array.isArray(slots)) return slots.length > BUILT_IN_LANES ? manyLayout(slots.length, extras) : digital8Layout(slots, extras);
    if (Number(cars) > 8) return manyLayout(Number(cars), extras);
    return digital8Layout(null, extras);
  }

  // The built-in layout for a Time Token Session: a header, then one row per car (cars: the cars of the session, eight when not given):
  // car, driver, Token Clock, last lap, best lap; and the controls. Up to eight cars the rows are as tall as those of "Digital 8"; more cars
  // make a tower as "Digital 20" does (9-20 cars), or two towers side by side as "Digital 39" does (21-39 cars: cars 1-20 and 21-39), with
  // a header row with the names of the columns. The rows stay in the order of the cars: a token session is not a race of places.
  function tokenLayout(cars?: number) {
    const n = Math.max(1, Math.min(LANES, Math.floor(Number(cars)) || BUILT_IN_LANES));
    const [L, add] = blank('default-tokens', 'Default token layout');
    add('info', 10, 10, 330, 60);
    add('flag', 350, 10, 200, 60);
    if (n <= BUILT_IN_LANES) {
      for (let lane = 0; lane < n; lane++) {
        const y = 80 + lane * 52,
          h = 46;
        add('textlane', 10, y, 110, h, lane, { text: 'Car {lane}' });
        add('name', 125, y, 250, h, lane);
        add('tokenclock', 380, y, 200, h, lane);
        add('lastlap', 585, y, 190, h, lane);
        add('bestlap', 780, y, 210, h, lane);
      }
    } else {
      const two = n > 20,
        perTower = two ? 20 : n,
        step = Math.min(47, Math.floor(390 / perTower)),
        h = step - 2;
      // [type, x, w, the name in the header row], from the left of a tower
      const cols: [string, number, number, string][] = two
        ? [
            ['carid', 0, 25, ''],
            ['name', 30, 135, 'Driver'],
            ['tokenclock', 170, 125, 'Token Clock'],
            ['lastlap', 300, 90, 'Last lap'],
            ['bestlap', 395, 90, 'Best lap']
          ]
        : [
            ['carid', 0, 35, ''],
            ['name', 40, 300, 'Driver'],
            ['tokenclock', 345, 220, 'Token Clock'],
            ['lastlap', 570, 200, 'Last lap'],
            ['bestlap', 775, 205, 'Best lap']
          ];
      for (let t = 0; t < (two ? 2 : 1); t++) {
        const x0 = 10 + t * 495;
        headerRow(
          L,
          add,
          cols.filter(c => c[3]).map(([type, x, w, text]) => [type, x0 + x, w, text] as [string, number, number, string])
        );
        for (let k = 0; k < perTower; k++) {
          const lane = t * 20 + k;
          if (lane >= n) break;
          const y = 104 + k * step;
          cols.forEach(([type, x, w]) => add(type, x0 + x, y, w, h, lane));
        }
      }
      untitled(L);
    }
    add('start', 10, 500, 150, 52);
    add('pause', 170, 500, 170, 52);
    add('stop', 350, 500, 120, 52);
    return L;
  }

  const picSites = { av: SITE_AV, img: SITE_IMG, flag: SITE_FLAG, fuel: SITE_FUEL, lights: SITE_LIGHTS }; // (where the text of the pictures is kept: for the tests)
  const api = {
    layoutOfWidget,
    clockHtml,
    fitClock,
    lightPictures,
    lightSetPictures,
    prepareLights,
    picSites,
    heatListHtml,
    hlOn,
    hlFigure,
    nhOn,
    clockSecs,
    leaderCols,
    leaderCell,
    HEATLIST_OPTIONS,
    nextHeatHtml,
    NEXTHEAT_OPTIONS,
    totalTimeHtml,
    TOTALTIME_OPTIONS,
    ttScope,
    ttPenalties,
    tokenLayout,
    trackLanes,
    cssVal,
    lightsHtml,
    flagHtml,
    ledHtml,
    flagStyleOf,
    flagStyleIn,
    flagChoiceOf,
    themeFlagHtml,
    lightStyleIn,
    clockStyleIn,
    lightsGoHtml,
    THEME_LIGHTS,
    THEME_FLAGS,
    THEME_CLOCKS,
    FLAG_STYLES,
    FLAG_COLORS,
    lightColor,
    LIGHT_STYLES,
    lightStyleOf,
    lightCount,
    LIGHT_ROWS,
    LIGHT_COLS,
    lightKey,
    lightKeys,
    lightPic,
    lightBehind,
    IMG_OPS,
    ruleHolds,
    pickImage,
    imageHtml,
    flagImgHtml,
    avatarHtml,
    fillText,
    TEXT_LANE_VARS,
    TEXT_RACE_VARS,
    TEXT_LANE_DEFAULT,
    TEXT_RACE_DEFAULT,
    U,
    GRID,
    MIN,
    MAG,
    LANES,
    bbox,
    colorsOf,
    laneBackgroundOf,
    titleOf,
    sectorOf,
    showTitleOf,
    guidesFor,
    duplicateWidgets,
    stackWidgets,
    stepFrom,
    REGISTRY,
    def,
    valueStyleOf,
    titleStyleOf,
    ALIGNS,
    titleAlignOf,
    valueAlignOf,
    alignClassOf,
    lapCountOf,
    lapTotalOn,
    sampleOf,
    fuelHtml,
    frameOf,
    frameTransform,
    panFrame,
    zoomFrame,
    lapListHtml,
    codeOf,
    leaderHtml,
    clampInt,
    FLAG_STATES,
    CLOCK_STYLES,
    clockStyleOf,
    clockClassOf,
    GAP_OPTIONS,
    resolveOpt,
    quantityBarHtml,
    heightOf,
    withoutControls,
    moveWidget,
    resizeWidget,
    snapLines,
    tidy,
    alignRects,
    distributeRects,
    mirrorRects,
    mirrorSettings,
    MIRROR_KEYS,
    scaleGroup,
    newWidget,
    defaultLayout,
    manyLayout,
    digital8Layout,
    carreraLayout,
    BUILT_INS
  };
  root.Widgets = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Widgets: typeof WidgetsLib;
