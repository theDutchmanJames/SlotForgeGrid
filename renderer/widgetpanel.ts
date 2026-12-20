// (2026-12) The settings of a widget in the Layout Editor: main folders (Arrange, Content, Text, Look, Effects, Race states, Saved styles) with
// subfolders of one line inside. A line says how its subject is set; one subfolder is open at a time; a rare setting waits behind "More
// settings"; a setting that depends on another shows when that one is on; a setting that does nothing for the widget is left out.
// Pure functions that make HTML. Every control keeps its id and its data attributes, so the editor's handlers (editor.ts) work as they did.
const WidgetPanel = (() => {
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

  /** a control of the widget's own options (Widgets: its option's key, its kind and its HTML) */
  type Item = { key: string; type: string; html: string; label: string };
  /** a subfolder: keys are the settings it holds (paths in the widget), for the dot and Back to standard; find: its old names */
  type Sub = { name: string; main: string; more?: string; state?: string; keys?: string[]; find?: string };
  type Opt = Record<string, unknown>;

  // ---- Content: the subjects of each kind of widget ----
  // [name, the options, the rare ones (behind More settings)]; a subject without a name stands directly in the folder, above the others. A kind
  // that is not here shows its options directly. An option no subject names is shown directly too, so none is ever lost.
  type Subject = [string, string, string?];
  const LAYOUT: Subject = ['Layout', 'preset arrangement'];
  const DELTA: Subject[] = [
    ['Compare', 'measure compare targetLane leftShows showName'],
    ['Badge', 'direction style badgeScale arrow decimals', 'badgeOutline badgeBold badgeItalic holdSeconds'],
    ['Colours', 'fasterColor slowerColor equalColor']
  ];
  const NEWS = 'showflags showpenalty showdamage showfuel showtyres showpits showweather showresources showsystems';
  const SUBJECTS: Record<string, Subject[]> = {
    aiolane: [['Values', 'cell1 cell2'], ['Driver', 'avatar iconLayout car', '@iconSize'], LAYOUT],
    aiotiming: [['Values', 'cell0 cell1 cell2 last'], LAYOUT],
    aiodriver: [
      ['Values', 'cell0 cell1 cell2 cell3 cell4 cell5 cell6'],
      ['Driver', 'avatar iconLayout car stint', '@iconSize'],
      ['Extra lines', 'last history'],
      LAYOUT
    ],
    aiopit: [['What it shows', 'repairs penalties mandatory'], LAYOUT],
    aiorace: [['What it shows', 'tags track weather leader fastest progress'], LAYOUT],
    aiohead: [['Who', 'pair laneA laneB'], ['What it shows', 'avatar trend catch', '@iconSize'], LAYOUT],
    // (SlotForge Grid: the sector cards follow their car, or whoever leads the race)
    aiosectors: [['Which car', 'follow sectorwho'], ['What it shows', 'sectorlast'], LAYOUT],
    aiobestsectors: [['Which car', 'follow sectorwho'], ['Values', 'cell0 cell1 cell2'], LAYOUT],
    lights: [
      ['Style', 'lightStyle imageSet'],
      ['Lights per race state', '@lights']
    ],
    leaderboard: [
      ['Columns', 'colLaps colBest colGap colLast colCurrent colFuel colTyres colPace colHead'],
      ['Driver', 'driverBy colCar colFlag', 'colCallsign colNickname'],
      ['Timing hardware', 'devId devPit devLimit devThrottle devLink devInfo devFuel devSpecial'],
      ['Which cars', 'from to orderBy orderDir countOver'],
      ['Row design', 'design scale gaps fill']
    ],
    nextheat: [
      ['Heats', 'howmany title countdown'],
      ['Drivers', 'layout lanes']
    ],
    fuel: [
      ['Bar', 'barStyle dir thick', 'segments glow imageSet'],
      ['Figure', 'mode barValues valuePlacement'],
      ['Warnings', 'lowAt lowColor critAt critColor warningText']
    ],
    damage: [
      ['', 'show showNone'],
      ['Colours', 'amberColor redColor outColor']
    ],
    repairtimer: [
      ['', 'show'],
      ['Colours', 'soonColor dueColor standColor']
    ],
    carfailure: [
      ['', 'show showNone noneText'],
      ['Colours', 'amberColor redColor standColor outColor']
    ],
    bop: [
      ['', 'showPercent showOff'],
      ['Colours', 'helpColor hinderColor']
    ],
    swapsignal: [
      ['', 'when text'],
      ['Drivers', 'names show'],
      ['Colours and flash', 'flash soonColor dueColor offColor']
    ],
    lastlap: [
      ['Laps', 'columns lapsPerColumn lapNumbers lapColours latestLap'],
      ['Space between the laps', 'rowGap columnGap columnDivider']
    ],
    needsattention: [
      ['', 'lanes maxItems'],
      ['What it reports', NEWS],
      ['Each line', 'details laneLabels raceFlag']
    ],
    recentevents: [
      ['', 'lanes maxItems'],
      ['What it reports', NEWS],
      ['Each line', 'details laneLabels timestamps']
    ],
    tyrelife: [
      ['How it looks', 'look barStyle dir thick pictureScale', 'segments showIcon imageSet @iconSize'],
      ['What it shows', 'showPct showLeft showName', 'showGrip showBrake showTemperature showWhy'],
      ['Warnings and colours', 'showBox barWarning okColor warnColor critColor']
    ],
    tyresets: [
      ['', 'look imageSet'],
      ['Marks on the tyres', 'showRing showNext dim hideNo showTeam']
    ],
    pace: [
      ['', 'look gaugeScale @iconSize'],
      ['What it shows', 'showPct showWear showRef'],
      ['Colours', 'pushColor normalColor saveColor']
    ],
    wxconditions: [
      ['What it shows', 'showTrack showAir showWind showDir showDegrees'],
      ['Layout and units', 'layout units', 'imageSet'],
      ['Where the values come from', 'values @own']
    ],
    avatar: [['', 'imageSet avatarMirror frame @iconSize']],
    carpicture: [['', 'carMirror frame @iconSize']],
    teampicture: [['', 'team frame @iconSize']]
  };
  for (const t of ['dlaptime', 'dlaplap', 'davglap', 'dmedlap', 'dbestlap', 'drecordlap', 'dpitstop', 'dsessionrecord', 'dtrackrecord'])
    SUBJECTS[t] = DELTA;

  // a setting that only counts when another is so (besides the option's own `show`)
  const WHEN: Record<string, (o: Opt) => boolean> = {
    'aiolane.iconLayout': o => o.avatar !== false,
    'aiodriver.iconLayout': o => o.avatar !== false,
    'aiolane.@iconSize': o => o.avatar !== false,
    'aiodriver.@iconSize': o => o.avatar !== false,
    'aiohead.@iconSize': o => o.avatar !== false,
    'aiohead.laneA': o => o.pair === 'lanes',
    'aiohead.laneB': o => o.pair === 'lanes',
    'carfailure.noneText': o => o.showNone !== false,
    'swapsignal.show': o => o.names !== false,
    'swapsignal.offColor': o => o.flash !== false,
    'wxconditions.showDegrees': o => o.showDir !== false,
    'lastlap.columnGap': o => Number(o.columns) > 1,
    'lastlap.columnDivider': o => Number(o.columns) > 1
  };

  // a shorter name for an option; the full one stays as its tooltip, and Find knows both
  const NAMES: Record<string, string> = {
    imageSet: 'Picture set',
    'avatar.imageSet': 'Picture when a driver has none',
    preset: 'Start from',
    arrangement: 'Shape',
    iconLayout: 'Picture place',
    avatar: 'Picture of the driver',
    car: 'Car under the name',
    history: 'Last five laps as coloured bars',
    stint: 'Next driver swap',
    'currentdriver.stint': 'Time at the wheel',
    multipliers: 'What uses more, and how much',
    catch: 'Laps until the car behind is there',
    laneA: 'First car',
    laneB: 'Second car',
    // (SlotForge Grid) the car a card follows, the ghost and the marks of the timing hardware
    follow: 'Follows',
    sectorwho: 'Car number and driver',
    colCar: 'Car number',
    devId: 'Controller ID or address',
    devPit: 'In the pit lane',
    devLimit: 'Speed limit, or held',
    devThrottle: 'Throttle now',
    devLink: 'Link and battery of the controller',
    devInfo: 'State and race rules',
    devFuel: 'Fuel of the Control Unit',
    devSpecial: 'Rows of the ghost and pace car',
    'ghostcar.car': 'Car',
    rows: 'Most cars shown',
    showBrake: 'Brake of worn tyres (60%)',
    showWhy: 'What wore them in the last lap',
    tyreGrip: 'Grip on this tyre (78% · brake 55)',
    sectorlast: 'Last lap and its gap to the best',
    'aiobestsectors.cell2': 'Third value',
    'clock.countdown': 'Count down in a race by time',
    flagColour: 'Green, yellow and red with the flag',
    lapTotal: 'With the laps of the race (7/20)',
    warnColour: 'Amber when the time is almost up',
    flagMirror: 'Mirror the flag',
    imageMirror: 'Mirror the pictures',
    avatarMirror: 'Mirror the picture',
    carMirror: 'Mirror the picture',
    quiet: 'Only when the race is not green',
    code: 'Three-letter code (SVE)',
    recent: 'Only for 15 seconds after a new one',
    countOver: 'Count',
    colCurrent: 'Current lap',
    colTyres: 'Tyre life',
    colPace: 'Push & Save',
    colHead: 'Names above the columns',
    colFlag: 'Flag',
    driverBy: 'Name',
    colCallsign: 'Callsign in a column of its own',
    colNickname: 'Nickname in a column of its own',
    'heatlist.detail': 'Of a finished heat',
    'heatlist.lanes': 'Car number of each driver',
    figures: 'Points, laps or time of the result',
    'nextheat.title': 'Name of the heat',
    'nextheat.lanes': 'Car number of each driver',
    'nextheat.countdown': 'Countdown of the break',
    barStyle: 'Style',
    'fuel.mode': 'Show',
    barValues: 'Figure in',
    valuePlacement: 'Place of the figure',
    dir: 'Direction',
    thick: 'Thickness (%)',
    glow: 'Soft glow',
    warningText: 'Words "Low" and "Critical"',
    lowAt: 'Low below (%)',
    lowColor: 'Low colour',
    critAt: 'Critical below (%)',
    critColor: 'Critical colour',
    'damage.showNone': 'Say "No damage"',
    'damage.amberColor': 'Pit when you can',
    'damage.redColor': 'Pit as fast as you can, or late',
    'damage.outColor': 'Out of the race',
    'repairtimer.soonColor': 'Pit when you can',
    'repairtimer.dueColor': 'Pit as fast as you can, or late',
    'repairtimer.standColor': 'While it is repaired',
    'carfailure.showNone': 'A text when nothing failed',
    'carfailure.noneText': 'That text',
    'carfailure.amberColor': 'Pit when you can',
    'carfailure.redColor': 'Pit as fast as you can, or late',
    'carfailure.standColor': 'While it is repaired',
    'carfailure.outColor': 'Out of the race',
    'bop.showOff': 'Say "BoP off"',
    hinderColor: 'Held back',
    helpColor: 'Helped',
    sampleLaps: 'Laps the estimate is made of',
    'swaptimer.soonColor': 'Swap is near',
    'swaptimer.dueColor': 'Swap is due',
    'swapsignal.soonColor': 'Swap is near',
    'swapsignal.dueColor': 'Swap is due',
    'swapsignal.show': 'Names as',
    names: 'Who comes out and who steps in',
    flash: 'Flash while the swap is due',
    offColor: 'Dark colour of the flash',
    arrows: 'Arrow for places won or lost',
    'lapstogo.lastLap': 'Say "Last lap" at the end',
    battle: 'Mark a battle below (seconds; 0: never)',
    live: 'Count the heat being driven',
    words: 'With "to go" behind it',
    lapNumbers: 'Lap numbers',
    rowGap: 'Between the rows',
    columnGap: 'Between the columns',
    columnDivider: 'Line between the columns',
    lapColours: 'Colour the fast laps',
    latestLap: 'Newest lap',
    maxItems: 'Most lines shown',
    'needsattention.details': 'Second line with details',
    'recentevents.details': 'Second line with details',
    laneLabels: 'Car number',
    raceFlag: 'The flag of the race',
    timestamps: 'Time in the race',
    showdamage: 'Damage and failures',
    showpenalty: 'Penalties',
    showfuel: 'Fuel',
    showtyres: 'Tyres',
    showflags: 'Flags and track calls',
    showpits: 'Pit stops and swaps',
    showweather: 'Weather',
    showresources: 'Resources',
    showsystems: 'Systems switched on or off',
    compare: 'With',
    targetLane: 'Car',
    measure: 'What',
    leftShows: 'Left value',
    direction: 'Place',
    'dlaptime.style': 'Look',
    badgeScale: 'Size',
    arrow: 'Arrow',
    decimals: 'Decimals',
    badgeOutline: 'Outline thickness',
    badgeBold: 'Bold',
    badgeItalic: 'Italic',
    holdSeconds: 'Keep a finished lap for (seconds)',
    fasterColor: 'Faster',
    slowerColor: 'Slower',
    equalColor: 'Equal',
    tyreWarn: 'Amber when the car must change tyres',
    'tyrelife.look': 'Show it as',
    pictureScale: 'Size of the picture',
    segments: 'Number of segments',
    showIcon: 'Picture of the tyre',
    barWarning: 'Warning text when it is low',
    'tyrelife.showPct': 'Percentage',
    showLeft: 'Laps the tyres last',
    showGrip: 'Effect on the grip (+2%)',
    showTemperature: 'Temperature and its effect',
    'tyrelife.showName': 'Name of the tyre',
    showBox: 'Say BOX NOW when they are worn out',
    okColor: 'Good',
    warnColor: 'Low',
    'tyrelife.critColor': 'Critical',
    'tyresets.look': 'Show them as',
    showRing: 'Ring on the tyre on the car',
    'tyresets.showNext': 'NEXT on the tyre for the next stop',
    dim: 'Dim a tyre with no sets left',
    hideNo: 'Hide the tyres that are not allowed',
    showTeam: 'Team name when the sets are shared',
    'pace.look': 'Show it as',
    design: 'Design',
    scale: 'Size of the rows',
    gaps: 'Between the columns',
    'pace.showPct': 'Difference from the normal pace',
    showWear: 'What it does to tyres and fuel',
    showRef: 'Reference lap',
    pushColor: 'PUSH',
    normalColor: 'NORMAL',
    saveColor: 'SAVE',
    'wxforecast.show': 'Show it as',
    'wxforecast.showNext': 'What comes next, and when',
    'wxforecast.showGrip': 'Drying track and wet tolerance',
    wxLook: 'Pictures',
    values: 'The values come from',
    showTrack: 'Track temperature',
    showAir: 'Air temperature',
    showWind: 'Wind speed',
    showDir: 'Wind direction',
    showDegrees: 'Wind direction in degrees too',
    'wxconditions.layout': 'Put them'
  };
  const nameOf = (type: string, key: string) => {
    if (DELTA === SUBJECTS[type] && key === 'style') return 'Look';
    return NAMES[type + '.' + key] || (type === 'aiohead' && key === 'avatar' ? 'Pictures of the drivers' : NAMES[key]) || '';
  };
  const renamed = (type: string, it: Item) => {
    const short = nameOf(type, it.key),
      html = it.html.replace(/>The widget theme(?:'|&#39;)s own</g, '>As the theme<');
    return short && it.label && short !== it.label
      ? html.replace(esc(it.label), () => `<span title="${esc(it.label)}">${esc(short)}</span>`)
      : html;
  };

  // ---- is a setting the widget's own? ----
  // A path: 'textColor', 'opt.look', 'appearance.fill', 'typography.mode', 'fonts.title', 'effects.trail', 'glow.text', 'themeExtras'
  const G = globalThis as any; // any: the page's modules (Widgets, Frame), each looked at before it is used
  const standard = (w: SF.Widget, path: string): unknown => {
    const fresh = G.Widgets?.newWidget?.(w.type, w.lane) || {};
    const [a, b] = path.split('.');
    if (!b) return fresh[a];
    if (a === 'opt') {
      if (fresh.opt?.[b] !== undefined) return fresh.opt[b];
      const o = (G.Widgets?.def?.(w.type)?.options || []).find((x: { key: string }) => x.key === b);
      return o ? (o.defaultOf ? o.defaultOf({ ...w.opt, [b]: undefined }) : o.default) : undefined;
    }
    return undefined;
  };
  const value = (w: any, path: string) => path.split('.').reduce((o, k) => o?.[k], w); // any: dynamic key
  const isOwn = (w: SF.Widget, path: string, layout: SF.WidgetLayout) => {
    const v = value(w, path);
    if (v === undefined || v === null || v === '' || (typeof v === 'object' && !Object.keys(v).length)) return false;
    const [a, b] = path.split('.');
    const F = G.Frame;
    // (a value as it would be without it is no setting of its own)
    if (a === 'appearance' && F)
      return String(F.appearance({ ...w, appearance: { ...w.appearance, [b]: undefined } }, layout)[b]) !== String(v);
    if (a === 'typography' && F) return String(F.typography({ ...w, typography: { ...w.typography, [b]: undefined } })[b]) !== String(v);
    return JSON.stringify(v) !== JSON.stringify(standard(w, path));
  };
  // Back to standard: the settings of one subfolder off again (a setting of the widget as a new one has it)
  function reset(w: any, keys: string[]) {
    // any: dynamic key
    for (const path of keys) {
      const [a, b] = path.split('.');
      if (!b) {
        const v = standard(w, path);
        if (v === undefined) delete w[a];
        else w[a] = v;
      } else if (w[a]) {
        const fresh = a === 'opt' ? G.Widgets?.newWidget?.(w.type, w.lane)?.opt?.[b] : undefined;
        w[a] = { ...w[a] };
        if (fresh === undefined) delete w[a][b];
        else w[a][b] = fresh;
        if (a !== 'opt' && !Object.keys(w[a]).length) delete w[a];
      }
    }
  }

  // ---- the folders ----
  const DOT = '<i class="sub-dot" title="Changed for this widget"></i>';
  type Open = { folder: (name: string) => boolean; sub: (folder: string, name: string) => boolean; more: (id: string) => boolean };
  const back = (keys: string[]) =>
    `<button type="button" class="sub-reset" data-ws-action="sub-reset" data-keys="${esc(keys.join(' '))}">Back to standard</button>`;
  // how many settings wait behind More settings
  const count = (html: string) => (html.match(/<(?:select|input|textarea|button)\b/g) || []).length || 1;
  function subHtml(folder: string, s: Sub, sel: SF.Widget[], layout: SF.WidgetLayout, open: Open) {
    let { main, more = '' } = s;
    if (!main.trim()) [main, more] = [more, ''];
    if (!main.trim()) return { html: '', own: false };
    const id = folder + '|' + s.name,
      keys = s.keys || [],
      own = keys.some(k => sel.some(w => isOwn(w, k, layout)));
    return {
      own,
      html:
        `<details class="ws-sub" data-sub="${esc(id)}"${s.find ? ` data-find="${esc(s.find.toLowerCase())}"` : ''}${open.sub(folder, s.name) ? ' open' : ''}>` +
        `<summary><b>${esc(s.name)}</b><span class="sub-s">${esc(s.state || (folder === 'opts' ? (own ? 'My own' : 'Standard') : ''))}</span>${own ? DOT : ''}</summary><div class="sub-b">${main}` +
        (more.trim()
          ? `<details class="sub-more" data-submore="${esc(id)}"${open.more(id) ? ' open' : ''}><summary>More settings (${count(more)})</summary>${more}</details>`
          : '') +
        (own ? back(keys) : '') +
        '</div></details>'
    };
  }
  // quick: what stands directly in the folder, above its subfolders
  function folder(
    name: string,
    heading: string,
    parts: { quick?: string; quickKeys?: string[]; subs: Sub[]; state?: string },
    sel: SF.Widget[],
    layout: SF.WidgetLayout,
    open: Open
  ) {
    const subs = parts.subs.map(s => subHtml(name, s, sel, layout, open)),
      body = subs.map(s => s.html).join(''),
      keys = parts.quickKeys || [],
      quickOwn = keys.some(k => sel.some(w => isOwn(w, k, layout))),
      quick = parts.quick?.trim() ? `<div class="ws-quick">${parts.quick}${quickOwn ? back(keys) : ''}</div>` : '';
    if (!quick && !body) return '';
    const own = subs.some(s => s.own) || quickOwn;
    return (
      `<details class="sidegroup sg-subs" data-side="${name}"${open.folder(name) ? ' open' : ''}><summary>${heading}` +
      `<span class="sg-state">${esc(parts.state || '')}</span>${own ? DOT : ''}</summary>${quick}${body}</details>`
    );
  }

  // ---- the state line of a subject of Content ----
  const word = (items: Item[], key: string, opt: Opt) => {
    // (the words of the chosen option, as the control has them)
    const html = items.find(i => i.key === key)?.html || '',
      m = /<option value="[^"]*" selected>([^<]*)</.exec(html);
    if (m)
      return m[1]
        .replace(/&amp;/g, '&')
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/\s*\(.*$/, '')
        .replace(/^The widget theme's own$/, 'As the theme');
    return opt[key] === undefined ? '' : String(opt[key]);
  };
  function subjectState(type: string, name: string, keys: string[], items: Item[], opt: Opt) {
    const on = (k: string) => items.some(i => i.key === k && i.type === 'checkbox' && /\schecked/.test(i.html)),
      checks = keys.filter(k => items.some(i => i.key === k && i.type === 'checkbox'));
    if (type === 'fuel' && name === 'Warnings') return `${opt.lowAt ?? 25}% and ${opt.critAt ?? 10}%`;
    if (name === 'Values') return keys.filter(k => /^cell/.test(k) && word(items, k, opt) !== 'Nothing').length + ' shown';
    if (name === 'Columns') return checks.filter(k => k !== 'colHead' && on(k)).length + ' shown';
    if (name === 'Which cars') {
      const a = Number(opt.from) || 1,
        b = Number(opt.to) || 0;
      return b ? `P${a} to P${b}` : a > 1 ? `From P${a}` : 'All';
    }
    if (name === 'Lights per race state') return '7 states';
    if (name === 'Row design') return word(items, 'design', opt) || 'Standard table';
    if (name === 'Timing hardware') return checks.filter(on).length ? checks.filter(on).length + ' shown' : 'None';
    if (name === 'Which car' && keys.includes('follow')) return opt.follow === 'leader' ? 'Race leader' : 'Its own car';
    if (name === 'Extra lines') return String(checks.filter(on).length || 'None');
    if (name === 'Layout' && keys.includes('preset')) return word(items, 'preset', opt);
    if (name === 'Compare') return word(items, items.some(i => i.key === 'compare') ? 'compare' : 'measure', opt);
    if (name === 'Badge') return word(items, 'style', opt);
    if (name === 'Driver' && keys.includes('avatar')) return on('avatar') ? 'With picture' : 'Name only';
    if (name === 'What it shows' || name === 'What it reports' || name === 'Each line' || name === 'Marks on the tyres')
      return checks.filter(on).length + ' of ' + checks.length;
    if (name === 'Laps') return `${opt.columns ?? 1} × ${opt.lapsPerColumn ?? 1}`;
    const first = keys.find(k => items.some(i => i.key === k && ['select', 'imageset', 'rowdesign'].includes(i.type)));
    return first ? word(items, first, opt) : '';
  }
  // the Start Lights: one line per race state, with the lights that are on and their colour
  function lightsTable(items: Item[]) {
    const by = (k: string) => items.find(i => i.key === k)?.html || '',
      pick = (html: string, re: RegExp) => re.exec(html)?.[0] || '';
    return items
      .filter(i => /^lights_/.test(i.key))
      .map(i => {
        const st = i.key.slice(7),
          name = i.label.replace(/: lights on$/, '').replace(/^Pre-Race$/, 'Before the race');
        const n = pick(i.html, /<select[\s\S]*<\/select>/).replace('<select', `<select data-noseg aria-label="${esc(name)}: lights on"`),
          c = pick(by('lightcol_' + st), /<input[^>]*type="color"[^>]*>/).replace('<input', `<input aria-label="${esc(name)}: colour"`);
        return `<div class="field sub-state"><span class="lbl" title="${esc(i.label)}">${esc(name)}</span>${n}${c}</div>`;
      })
      .join('');
  }
  /** the Content folder: the widget's options in their subjects. extra: controls from elsewhere (@iconSize) */
  function content(type: string, items: Item[], opt: Opt, extra: Record<string, string> = {}) {
    const shown = items.filter(i => i.key !== 'sizeNote' && i.key !== 'lightsnote' && (WHEN[type + '.' + i.key]?.(opt) ?? true)),
      left = new Set(shown),
      subs: Sub[] = [];
    let quick = '',
      quickKeys: string[] = [];
    const take = (list = '') =>
      list
        .split(' ')
        .filter(Boolean)
        .map(k => {
          if (k === '@lights') {
            const rows = shown.filter(i => /^light(s|col)_/.test(i.key));
            rows.forEach(i => left.delete(i));
            return (
              lightsTable(rows) +
              (rows.length
                ? '<p class="muted hint">During the countdown the lights come on one by one. A picture set shows its own picture for each state.</p>'
                : '')
            );
          }
          if (k === '@own') {
            const rows = shown.filter(i => i.key.startsWith('own'));
            rows.forEach(i => left.delete(i));
            return rows.map(i => i.html).join('');
          }
          if (k[0] === '@') return (WHEN[type + '.' + k]?.(opt) ?? true) ? extra[k] || '' : '';
          const it = shown.find(i => i.key === k);
          if (!it) return '';
          left.delete(it);
          return renamed(type, it);
        })
        .join('');
    const paths = (list = '') =>
      list
        .split(' ')
        .filter(Boolean)
        .flatMap(k =>
          k === '@lights'
            ? items.filter(i => /^light(s|col)_/.test(i.key)).map(i => 'opt.' + i.key)
            : k === '@own'
              ? items.filter(i => i.key.startsWith('own') && i.type !== 'note').map(i => 'opt.' + i.key)
              : k === '@iconSize'
                ? ['typography.iconSize']
                : ['opt.' + k]
        );
    for (const [name, main, more] of SUBJECTS[type] || []) {
      const m = take(main),
        r = take(more),
        keys = [...paths(main), ...paths(more)];
      if (!name) {
        quick += m + r;
        quickKeys.push(...keys);
      } else if (m || r)
        subs.push({
          name: type === 'fuel' && name === 'Bar' && (opt.imageSet || ['images', 'number'].includes(String(opt.mode))) ? 'Pictures' : name,
          main: m,
          more: r,
          keys,
          state: subjectState(type, name, main.split(' '), shown, opt),
          find: 'what to show'
        });
    }
    // (what no subject names: first, so it is seen; a kind without subjects is all here)
    const rest = [...left];
    quick = rest.map(i => renamed(type, i)).join('') + quick;
    quickKeys = [...rest.filter(i => i.type !== 'note').map(i => 'opt.' + i.key), ...quickKeys];
    return { quick, quickKeys, subs };
  }

  // ---- the folders every widget shares ----
  // the kinds that colour a time against the others (Lap time colours)
  const TIMED = new Set([...['sector', 'bestsector'], ...['aiosectors', 'aiobestsectors', 'aiosectortower', 'leaderboard']]);
  const timed = (w: SF.Widget) => {
    const o = (w.opt || {}) as Opt;
    if (TIMED.has(w.type)) return true;
    if (w.type === 'lastlap') return o.lapColours === true;
    if (!['aiolane', 'aiotiming', 'aiodriver'].includes(w.type)) return false;
    // (a card: its best lap is purple when it is the fastest of all, and the last laps as bars)
    const cells = (G.Widgets?.def?.(w.type)?.options || []).filter((x: { key: string }) => /^cell/.test(x.key));
    return o.history === true || cells.some((x: { key: string; default?: unknown }) => (o[x.key] ?? x.default) === 'best');
  };
  // the kinds made of tiles with room between them
  const TILES = new Set(
    (
      'info heatlist nextheat damage repairtimer carfailure pace stints leaderboard enduroclock rcbanner trackrecord ' +
      'classposition start pause stop yellow red'
    ).split(' ')
  );
  const ap = (...keys: string[]) => keys.map(k => 'appearance.' + k),
    ty = (...keys: string[]) => keys.map(k => 'typography.' + k);
  const button = (action: string, label: string, scope = 'ws') =>
    `<button type="button" class="btn" data-${scope}-action="${action}">${esc(label)}</button>`;
  const hint = (text: string) => `<p class="muted hint">${esc(text)}</p>`;
  type Pair = [string, string];
  /** the pieces the editor draws itself (editor.ts sideHtml), by name */
  type Pieces = Record<
    'title' | 'titleAlign' | 'showTitle' | 'italic' | 'align' | 'theme' | 'touches' | 'borrowed' | 'slant' | 'angle' | 'laneStyle' | 'fx',
    string
  > & { glow: Record<string, string>; slanted: boolean };
  function shared(sel: SF.Widget[], layout: SF.WidgetLayout, p: Pieces) {
    const S = typeof WidgetSettings !== 'undefined' ? WidgetSettings : G.WidgetSettings, // (a script's own const is not on the window)
      F = G.Frame,
      T = G.WidgetThemes,
      w = sel[0],
      c = S.tools(w, layout, sel, undefined, undefined, true),
      a = c.a,
      t = c.t,
      every = (f: (x: SF.Widget) => boolean) => sel.every(f),
      some = (f: (x: SF.Widget) => boolean) => sel.some(f),
      card = every(x => /^aio/.test(x.type)),
      buttons = every(x => !!G.Widgets.def(x.type).button),
      special = every(x => ['racechart', 'leaderboard'].includes(x.type)),
      // (a widget for the whole race has no car colour; one that has it from before keeps the choice)
      laned = some(x => x.lane !== null && x.lane !== undefined),
      lane = (key: string): Pair[] => (laned || a[key] === 'lane' ? [['lane', 'Car colour']] : []),
      same = (f: (x: SF.Widget) => unknown) => every(x => JSON.stringify(f(x)) === JSON.stringify(f(w))),
      say = (f: (x: SF.Widget) => unknown, text: string) => (same(f) ? text : 'Different'),
      A = (x: SF.Widget) => F.appearance(x, layout),
      named = (list: Pair[], v: unknown) => list.find(x => x[0] === String(v))?.[1] || '';
    const fonts = (role: string, font: string, weight: string, bold?: number | null): { font: string; weight: string; note: string } =>
      G.WidgetFonts ? G.WidgetFonts.controls(w, layout, sel, role, { line: { font, weight, bold } }) : { font: '', weight: '', note: '' };

    // Text
    const shown = some(x => x.showTitle !== false),
      tf = fonts('title', 'Font', 'Weight', w.titleBold ? 700 : null),
      vf = fonts('value', 'Font', 'Weight', card ? null : w.valueBold === false ? 400 : null),
      sf = fonts('support', 'Small text', 'Its weight'),
      small = card || every(x => ['pace', 'tyrelife'].includes(x.type)),
      n = G.WidgetDesign?.formatOptions?.(w.numberFormat),
      numbers = !!n && every(x => G.WidgetDesign.FORMAT_TYPES.has(x.type)),
      pick = (key: string, label: string, v: unknown, list: Pair[]) =>
        `<label class="ws-control ws-line"><span>${esc(label)}</span><select data-wd-format="${key}">${list.map(([k, l]) => `<option value="${k}"${k === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`,
      tick = (key: string, label: string, v: boolean) =>
        `<label class="ws-control ws-line"><span>${esc(label)}</span><input type="checkbox" data-wd-format="${key}"${v ? ' checked' : ''}></label>`,
      family = String((w.fonts as Opt | undefined)?.value || ''),
      text: Sub[] = [];
    if (!buttons)
      text.push({
        name: 'Title',
        main: p.showTitle + (shown ? p.title + p.titleAlign + c.ty('titleSize', 'Size') : ''),
        more: shown ? tf.font + tf.weight + tf.note : '',
        state: say(x => [x.showTitle !== false, x.title], shown ? w.title || 'Standard' : 'Off'),
        keys: ['title', 'showTitle', 'titleAlign', 'titleSize', 'titleBold', ...ty('titleSize'), 'fonts.title', 'fonts.titleWeight'],
        find: 'widget title title alignment title in bold title font title weight title size'
      });
    if (!special)
      text.push({
        name: 'Size',
        main:
          c.ty('mode', '', [
            ['auto', 'Fits by itself'],
            ['manual', 'My size']
          ]) +
          (t.mode === 'manual'
            ? c.ty('valueSize', small ? 'Large value' : 'Size') +
              (small ? c.ty('supportSize', 'Small text') : '') +
              (card ? c.ty('labelSize', 'Names of the values') : '') +
              c.ty('shrink', 'Smaller when it does not fit')
            : '') +
          c.ty('longText', 'Long names', [
            ['wrap', 'On two lines'],
            ['fit', 'Smaller'],
            ['ellipsis', 'Cut off with …']
          ]),
        more: c.ty(
          'minSize',
          'Never smaller than (pixels)',
          null,
          'The least size on the screen. Make the widget larger, or show less, when it does not fit.'
        ),
        state: say(x => F.typography(x).mode, t.mode === 'manual' ? 'My size' : 'Fits by itself'),
        keys: ['textSize', ...ty('mode', 'valueSize', 'supportSize', 'labelSize', 'shrink', 'longText', 'minSize')],
        find: 'text sizing minimum value size primary value size supporting text size label size shrink to fit long names and descriptions'
      });
    text.push({
      name: 'Font and colour',
      main:
        vf.font +
        vf.weight +
        vf.note +
        p.italic +
        c.ty('textSource', 'Colour', [
          ['auto', 'Readable on the background'],
          ['theme', 'As the theme'],
          ['custom', 'My own']
        ]) +
        (t.textSource === 'custom'
          ? `<label class="ws-control ws-line"><span>My colour</span><input type="color" data-color="textColor" value="${esc(F.hex(w.textColor) || '#ffffff')}"></label>`
          : '') +
        p.align,
      more:
        sf.font +
        sf.weight +
        sf.note +
        `<div class="row">${button('font-scan', 'Fonts of this computer')}${button('font-highvis', 'High Visibility fonts')}</div>` +
        hint('Another computer that lacks a font of this one shows Inter instead.'),
      state: say(
        x => x.fonts,
        family ? (G.WidgetFonts?.FAMILIES?.[family]?.label || family.replace('local:', '')).replace(/ — .*/, '') : 'As the theme'
      ),
      keys: [
        'textColor',
        'valueBold',
        'valueItalic',
        'valueAlign',
        ...ty('textSource'),
        ...['fonts.value', 'fonts.valueWeight', 'fonts.support', 'fonts.supportWeight']
      ],
      find: 'fonts text colour automatic contrast value styling and alignment value in bold value in italic text alignment value font value weight supporting text font browse installed fonts'
    });
    if (numbers)
      text.push({
        name: 'Numbers',
        main:
          pick('digits', 'Decimals', n.digits, [['-1', 'Standard'], ...['0', '1', '2', '3'].map((x): Pair => [x, x])]) +
          pick('units', 'Unit', n.units, [
            ['beside', 'Beside'],
            ['below', 'Below'],
            ['hidden', 'Hidden']
          ]) +
          (['clock', 'totaltime', 'pitstop', 'tokenclock'].includes(w.type) ? tick('clock', 'Always with minutes (00:00)', n.clock) : ''),
        more:
          `<label class="ws-control ws-line"><span>Size of the decimals (%)</span><input type="number" min="50" max="100" data-wd-format="fraction" value="${n.fraction}"></label>` +
          tick('sign', 'A + before positive numbers', n.sign),
        state: say(x => x.numberFormat, n.digits < 0 ? 'Standard' : n.digits + (n.digits === 1 ? ' decimal' : ' decimals')),
        keys: ['numberFormat'],
        find: 'number formatting decimal places units fractional digit size leading minutes'
      });

    // Look
    const theme = T ? named(T.THEMES, T.of(w, layout)) : '',
      source = (key: string): Pair[] => [['theme', 'As the theme'], ...lane(key), ['custom', 'My own']],
      BORDER: Pair[] = [
        ['theme', 'As the theme'],
        ...lane('border'),
        ['shade', 'Shade of the background'],
        ['custom', 'My own'],
        ['none', 'No border']
      ],
      STRIPE: Pair[] = [['none', 'None'], ...lane('accent'), ['shade', 'Shade of the background'], ['custom', 'My own']],
      SPACE: Pair[] = [
        ['legacy', 'Standard'],
        ['compact', 'Tight'],
        ['comfortable', 'Roomy'],
        ['custom', 'My own']
      ],
      SHADE = 'Below 0 is darker, above 0 is lighter.',
      tiles = every(x => /^aio/.test(x.type) || TILES.has(x.type)),
      turns = S.directions as [number, string][];
    const look: Sub[] = [
      {
        name: 'Theme',
        main: p.theme + p.touches,
        more: p.borrowed,
        state: T ? say(x => T.of(x, layout), theme || 'Classic') : '',
        keys: ['theme', 'themeExtras'],
        find: 'widget theme theme touches touches from the other themes'
      },
      {
        name: 'Background',
        main:
          c.ap('fill', '', [
            ['solid', 'Solid'],
            ['gradient', 'Gradient'],
            ['none', 'None']
          ]) +
          (a.fill !== 'none'
            ? c.ap('source', 'Colour', source('source')) + (a.source === 'custom' ? c.ap('baseColor', 'My colour') : '')
            : '') +
          (a.fill === 'gradient'
            ? c.ap('gradientSource', 'Second colour', source('gradientSource')) +
              (a.gradientSource === 'custom' ? c.ap('gradientColor', 'My second colour') : '') +
              c.ap('gradientOpacity', 'How much of it') +
              c.ap('angle', 'Angle (degrees)', null, '0 points up, 90 right, 180 down, 270 left.')
            : '') +
          (a.fill !== 'none' ? c.ap('surfaceOpacity', 'Opacity') : ''),
        more:
          a.fill === 'gradient'
            ? `<label class="ws-control ws-line"><span>Direction</span><select data-ws="appearance" data-key="angle"><option value="" disabled${turns.some(x => x[0] === a.angle) ? '' : ' selected'}>My own angle</option>${turns.map(([v, l]) => `<option value="${v}"${a.angle === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label><div class="row">${button('reverse', 'Turn it round')}</div>`
            : '',
        state: say(
          x => [A(x).fill, A(x).source],
          a.fill === 'none' ? 'None' : a.fill === 'gradient' ? 'Gradient' : named(source('source'), a.source)
        ),
        keys: [
          'bgColor',
          'transparency',
          ...ap('fill', 'source', 'baseColor', 'gradientSource', 'gradientColor', 'gradientOpacity', 'strength', 'angle', 'surfaceOpacity')
        ],
        find: 'background fill style background opacity gradient opacity gradient colour direction preset reverse direction'
      },
      {
        name: 'Border',
        main:
          c.ap('border', 'Colour', BORDER) +
          (a.border === 'custom'
            ? c.ap('borderColor', 'My colour')
            : a.border === 'shade'
              ? c.ap('borderShade', 'Shade (%)', null, SHADE)
              : '') +
          (a.border !== 'none' ? c.ap('borderWidth', 'Thickness') + c.ap('borderOpacity', 'Opacity') : ''),
        state: say(x => A(x).border, named(BORDER, a.border)),
        keys: [
          ...['borderMode', 'borderColor', 'borderShade', 'borderWidth'],
          ...ap('border', 'borderColor', 'borderShade', 'borderWidth', 'borderOpacity')
        ],
        find: 'border colour border opacity thickness'
      },
      {
        name: 'Stripe',
        main:
          c.ap('accent', 'Colour', STRIPE) +
          (a.accent === 'custom'
            ? c.ap('accentColor', 'My colour')
            : a.accent === 'shade'
              ? c.ap('accentShade', 'Shade (%)', null, SHADE)
              : '') +
          (a.accent !== 'none'
            ? c.ap('edge', 'Side', [
                ['left', 'Left'],
                ['top', 'Top'],
                ['right', 'Right']
              ]) +
              c.ap('accentWidth', 'Thickness') +
              c.ap('accentOpacity', 'Opacity')
            : ''),
        state: say(x => A(x).accent, named(STRIPE, a.accent)),
        keys: [
          ...(p.laneStyle ? [] : ['laneColorStyle']),
          ...ap('accent', 'accentColor', 'accentShade', 'edge', 'accentWidth', 'accentOpacity')
        ],
        find: 'accent stripe accent colour accent position accent opacity'
      }
    ];
    if (p.laneStyle)
      look.push({
        name: 'Car colour of the rows',
        main: p.laneStyle,
        state: say(x => x.laneColorStyle, named([...F.LANE_STYLES, ['none', 'None']], F.laneStyle(w, layout))),
        keys: ['laneColorStyle'],
        find: 'leaderboard row car colours lane colours car colour style lane colour style'
      });
    look.push(
      {
        name: 'Shape',
        main:
          c.ap('radiusPixels', 'Round corners', null, 'Empty is the standard corner. 0 is square.') +
          c.ap('depth', 'Shadow', [
            ['follow', 'As the app'],
            ['0', 'None'],
            ['35', 'Soft'],
            ['55', 'Medium'],
            ['75', 'Strong']
          ]) +
          p.slant +
          (p.slanted ? p.angle : ''),
        state: say(
          x => [A(x).radiusPixels, x.slant],
          p.slanted ? 'Slanted' : a.radiusPixels === 0 ? 'Square' : a.radiusPixels ? 'Round' : 'Standard'
        ),
        keys: ['radius', 'slant', 'slantAngle', ...ap('radiusPixels', 'depth')],
        find: 'shape and depth corner radius rounded corners slant slant angle'
      },
      {
        name: 'Space inside',
        main:
          (a.separatePadding
            ? c.ap('separatePadding', 'Each side by itself') + ['Top', 'Right', 'Bottom', 'Left'].map(s => c.ap('padding' + s, s)).join('')
            : c.ap('spacing', 'Space', SPACE) + (a.spacing === 'custom' ? c.ap('padding', 'All sides') : '')) +
          (tiles ? c.ap('contentGap', 'Between the tiles') : ''),
        more: a.separatePadding ? '' : c.ap('separatePadding', 'Each side by itself'),
        state: say(x => [A(x).spacing, A(x).separatePadding], a.separatePadding ? 'Each side' : named(SPACE, a.spacing)),
        keys: ap(...['spacing', 'padding', 'separatePadding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'contentGap']),
        find: 'content spacing padding space between card items'
      }
    );

    // Effects
    const fx = T?.effectsOf(w, layout) || {},
      g = T?.glowOf(w) || {},
      on = (...xs: [unknown, string][]) =>
        xs
          .filter(x => x[0])
          .map(x => x[1])
          .join(', ') || 'None',
      styled = t.shadow !== 'none' || Number(t.outline) > 0,
      lit = [fx.trail, fx.wash, fx.outline, g.text, g.border, g.stripe, styled].filter(Boolean).length;
    const effects: Sub[] = [
      {
        name: 'Light in the car colour',
        main: p.fx,
        state: say(x => T?.effectsOf(x, layout), on([fx.trail, 'Trail'], [fx.wash, 'Side'], [fx.outline, 'Outline'])),
        keys: ['trail', 'trailStrength', 'trailLength', 'wash', 'washStrength', 'washFrom', 'washReach', 'outline', 'outlineStrength'].map(
          k => 'effects.' + k
        ),
        find: 'car light lane light light trail car wash lane wash outlined text'
      },
      {
        name: 'Glow',
        main: (p.glow.text || '') + (p.glow.border || '') + (a.accent !== 'none' || g.stripe ? p.glow.stripe || '' : ''),
        state: say(x => T?.glowOf(x), on([g.text, 'Text'], [g.border, 'Border'], [g.stripe, 'Stripe'])),
        keys: ['glow'],
        find: 'neon glow'
      },
      {
        name: 'Shadow and outline of the text',
        main:
          c.ty('shadow', 'Shadow', [
            ['none', 'None'],
            ['soft', 'Soft'],
            ['strong', 'Strong']
          ]) +
          c.ty('outline', 'Outline (pixels)') +
          (styled ? c.ty('effectColor', 'Colour') : ''),
        state: say(
          x => [F.typography(x).shadow, F.typography(x).outline],
          on([t.shadow !== 'none', 'Shadow'], [Number(t.outline) > 0, 'Outline'])
        ),
        keys: ty('shadow', 'outline', 'effectColor'),
        find: 'text outline & shadow text shadow outline width effect colour'
      }
    ];

    // Race states
    const flashes = laned || some(x => x.type === 'leaderboard'),
      byLap = a.lapSource === 'event',
      TARGET: Pair[] = [
        ['background', 'Background'],
        ['text', 'Text'],
        ['text-border', 'Text and border']
      ],
      states: Sub[] = [];
    if (flashes)
      states.push({
        name: 'Flash at every lap',
        main:
          c.ap('lapEnabled', 'Flash when a lap is driven') +
          (a.lapEnabled
            ? c.ap('lapAppearance', 'What flashes', [
                ['both', 'Widget and border'],
                ['surface', 'Widget'],
                ['glow', 'Border']
              ]) +
              c.ap('lapSource', 'Colour', [
                ['event', 'By the lap time'],
                ['lane', 'Car colour']
              ]) +
              '<div class="lap-settings-preview"><b>8.402</b><span class="muted"> · Preview</span></div><div class="row lap-preview-controls"><button type="button" class="btn" data-lap-preview="lap">Lap</button><button type="button" class="btn" data-lap-preview="pb">Personal best</button><button type="button" class="btn" data-lap-preview="record">Record</button></div>'
            : ''),
        more: a.lapEnabled
          ? c.ap('lapIntensity', 'Brightness') +
            c.ap('lapDuration', 'Length') +
            (byLap ? c.ap('lapColor', 'Ordinary lap') : c.ap('lapKeepRecords', 'Best laps and records in their own colour')) +
            (byLap || a.lapKeepRecords ? c.ap('lapPbColor', 'Personal best') + c.ap('lapRecordColor', 'Track record') : '')
          : '',
        state: say(x => A(x).lapEnabled, a.lapEnabled ? 'On' : 'Off'),
        keys: [
          'opt.pbColor',
          'opt.recordColor',
          ...ap('lapEnabled', 'lapAppearance', 'lapSource', 'lapKeepRecords', 'lapIntensity', 'lapDuration'),
          ...ap('lapColor', 'lapPbColor', 'lapRecordColor')
        ],
        find: 'lap highlights enable lap highlights intensity duration colour source event colours'
      });
    if (some(timed))
      states.push({
        name: 'Lap time colours',
        main:
          c.ap('tcSource', '', [
            ['theme', 'As the theme'],
            ['custom', 'My own']
          ]) +
          (a.tcSource === 'custom'
            ? c.ap('tcBestColor', 'Fastest of all') +
              c.ap('tcPbColor', 'Own best') +
              c.ap('tcSlowColor', 'Slower') +
              (some(x => /^aio.*sector/.test(x.type)) ? c.ap('tcNoneColor', 'No time') : '')
            : ''),
        state: say(x => A(x).tcSource, a.tcSource === 'custom' ? 'My own' : 'As the theme'),
        keys: ap('tcSource', 'tcBestColor', 'tcPbColor', 'tcSlowColor', 'tcNoneColor'),
        find: 'timing colours theme colours purple green yellow'
      });
    states.push({
      name: 'Warnings',
      main:
        c.ap('highlights', 'Colour the widget for a warning') + (a.highlights ? c.ap('highlightTarget', 'What is coloured', TARGET) : ''),
      state: say(x => [A(x).highlights, A(x).highlightTarget], a.highlights ? named(TARGET, a.highlightTarget) : 'Off'),
      keys: ap('highlights', 'highlightTarget'),
      find: 'race-state colours show race-state colours apply state colours to'
    });
    const design: { styles?: string; rules?: string } = G.WidgetDesign?.panels(w, layout) || {},
      rules = G.WidgetDesign?.cleanRules(w.designRules) || [];
    if (design.rules)
      states.push({
        name: 'My own rules',
        main: design.rules,
        state: rules.length ? `${rules.length} rule${rules.length === 1 ? '' : 's'}` : 'None',
        keys: ['designRules'],
        find: 'custom appearance rules'
      });

    // Saved styles
    const saved: { id: string; name: string }[] = G.WidgetDesign?.cleanStyles(layout.widgetStyles) || [],
      part = (re: RegExp) => re.exec(design.styles || '')?.[0] || '',
      list = part(/<select data-wd-style[\s\S]*?<\/select>/),
      manage = part(/<details class="wd-style-tools">[\s\S]*?<\/details>/)
        .replace(/<details class="wd-style-tools"><summary>[^<]*<\/summary>/, '')
        .replace(/<\/details>$/, '');
    const styles: Sub[] = [
      {
        name: 'Use a saved style',
        main: saved.length
          ? `<label class="ws-control ws-line"><span>Style</span>${list}</label><div class="row">${button('apply-style', 'Use it', 'wd')}${button('link-style', 'Use it and follow its changes', 'wd')}</div>`
          : // (the list stays in the page: the buttons read it)
            hint('No styles yet. Save the look of a widget below, then use it on any widget of this layout.') +
            `<span hidden>${list}</span>`,
        more: `<label class="ws-control ws-line"><span>New name</span><input type="text" data-wd-name maxlength="80" placeholder="to rename it"></label>${manage}`,
        state: say(x => x.appearanceStyle, saved.find(s => s.id === w.appearanceStyle)?.name || ''),
        find: 'saved appearance styles manage apply copy apply & link import export rename delete unlink'
      },
      {
        name: 'Save this look',
        main: `<label class="ws-control ws-line"><span>Name</span><input type="text" data-wd-name maxlength="80" placeholder="My style"></label><div class="row">${button('save-style', 'Save', 'wd')}</div>${hint('Keeps the whole look, as Copy the look does, without the colour rules and the decimals.')}`,
        find: 'save new style style name'
      },
      {
        name: 'Copy to other widgets',
        main:
          `<div class="row">${button('copy', 'Copy the look')}${button('paste', 'Paste the look')}${button('reset', 'Back to standard')}</div>` +
          hint(
            'Copies everything under Text, Look, Effects and Race states, and between two widgets of the same kind also its colours and style. The car, the place and size, the title text and what the widget shows stay as they are.'
          ),
        find: 'reuse appearance copy appearance paste appearance reset appearance overrides'
      }
    ];
    return {
      text: { subs: text, state: special ? '' : text.find(s => s.name === 'Size')?.state || '' },
      look: { subs: look, state: look[0].state },
      effects: { subs: effects, state: lit ? lit + ' on' : 'None' },
      states: { subs: states, state: flashes ? say(x => A(x).lapEnabled, a.lapEnabled ? 'Flash on' : 'Flash off') : '' },
      styles: { subs: styles, state: styles[0].state }
    };
  }

  return { content, shared, folder, reset, isOwn, SUBJECTS, NAMES, nameOf };
})();
if (typeof module !== 'undefined') module.exports = WidgetPanel;
