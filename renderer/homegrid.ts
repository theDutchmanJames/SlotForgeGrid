// The cards of the Home tab in a grid (1.25.0). Which card sits in which cell is set under Customize on Home, the way the Leaderboard page sets its boards (livegrid.js):
// the grid is picked with the little squares (up to 6 columns by 4 rows), a card is chosen for every cell, and a card can cover more cells (wider, taller).
// Pure rules, no page and no settings store. The grid is { cols, rows, boards: [{ c, r, w, h, opt }] } as in livegrid.js, and opt.card says which card the board is
// (plus the options of that card). The rules of the grid itself (limits, no overlap, reading order) are those of livegrid.js; this file adds:
// - the list of cards, and the options of each card;
// - every card at most once, and a card it does not know is dropped;
// - the Start a race card is always there (a grid that lost it gets it back in the first free cell);
// - the grid that is used until one is saved: the Home of before 1.25.0 (Start a race on the left, three cards on the right).
// 1.26.0: two cards that are for show, set by hand under Customize: Weather (the weather and the conditions of the track) and Tyres Available (tyres of the weather
// system with a name of your own). Their options have more kinds than the others: a number, a line of text, a picture set, and rows (a tyre is one row of three options).
const HomeGridLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const LG = typeof module !== 'undefined' ? require!('./livegrid.js') : root.LiveGrid;

  const yesNo = (key: string, label: string, on: boolean) => ({ key, label, type: 'check', default: on });
  const COUNTS = [
    ['3', '3'],
    ['5', '5'],
    ['8', '8'],
    ['10', '10']
  ];
  // Where a shortcut goes: a tab, and maybe a page inside it. 'live' opens the Live Race window.
  const SHORTCUTS = [
    { key: 'results', label: 'Results and Records', on: true, to: { tab: 'database', sub: 'results' } },
    { key: 'drivers', label: 'Drivers', on: true, to: { tab: 'database', sub: 'drivers' } },
    { key: 'slotcars', label: 'Slotcars', on: true, to: { tab: 'database', sub: 'slotcars' } },
    { key: 'tracks', label: 'Tracks', on: true, to: { tab: 'database', sub: 'tracks' } },
    { key: 'teams', label: 'Teams', on: false, to: { tab: 'database', sub: 'teams' } },
    { key: 'setup', label: 'Race Setup', on: true, to: { tab: 'setup' } },
    { key: 'custom', label: 'Customization', on: false, to: { tab: 'custom' } },
    { key: 'settings', label: 'App Settings', on: false, to: { tab: 'settings' } },
    { key: 'rules', label: 'Racing Rules', on: false, to: { tab: 'rules' } },
    { key: 'live', label: 'Live Race', on: false, to: null }, // (Live Race opens its own window)
    { key: 'help', label: 'Help', on: true, to: { tab: 'settings', settingsSub: 'help' } }
  ];
  const CARDS: SF.HomeCard[] = [
    // (each card has its own options: typed later)
    {
      key: 'start',
      label: 'Start a race',
      note: 'The race setup, the lanes and the Start button. It is always on Home, across the top (2.4.0): the grid is for the cards under it.',
      fixed: true,
      options: []
    },
    {
      key: 'record',
      label: 'Record to beat',
      note: 'The fastest lap on the track of the race setup, and who on the grid is closest',
      options: []
    },
    { key: 'last', label: 'Last race', note: 'The podium of the last race and its fastest lap', options: [] },
    { key: 'glance', label: 'At a glance', note: 'Races, laps and distance, and who won most', options: [] },
    {
      key: 'recent',
      label: 'Recent races',
      note: 'The latest races with their winners; click one to open its results',
      options: [{ key: 'count', label: 'How many races', type: 'select', choices: COUNTS, default: '5' }]
    },
    {
      key: 'fastest',
      label: 'Fastest laps this week',
      note: 'The best lap of every driver since Monday',
      options: [
        {
          key: 'scope',
          label: 'Tracks',
          type: 'select',
          choices: [
            ['track', 'The track of the race setup'],
            ['all', 'All tracks (a list for every track)']
          ],
          default: 'track'
        },
        { key: 'count', label: 'Laps per track', type: 'select', choices: COUNTS, default: '5' }
      ]
    },
    { key: 'records', label: 'Records on all tracks', note: 'The fastest lap of every track', options: [] },
    {
      key: 'top',
      label: 'Top drivers',
      note: 'Who has won the most races',
      options: [
        {
          key: 'period',
          label: 'Count the wins of',
          type: 'select',
          choices: [
            ['year', 'This year'],
            ['all', 'All time']
          ],
          default: 'year'
        },
        { key: 'count', label: 'How many drivers', type: 'select', choices: COUNTS, default: '5' }
      ]
    },
    {
      key: 'bests',
      label: 'Personal Bests for Drivers on the Grid',
      note: 'The best lap on this track of every driver in the lanes',
      options: []
    },
    { key: 'rules', label: 'Rules of this race', note: 'Length, penalties, damage, fuel and weather of the race setup', options: [] },
    {
      key: 'shortcuts',
      label: 'Shortcuts',
      note: 'One click to the pages you use most',
      options: SHORTCUTS.map(s => yesNo('go_' + s.key, s.label, s.on))
    }
  ];
  // 1.26.0 Weather: the states of the weather system, and where the four values go
  const WEATHER_STATES = [
    ['dry', 'Dry'],
    ['cloudy', 'Cloudy'],
    ['wet', 'Wet'],
    ['clearing', 'Clearing']
  ];
  // The tyres of the weather system (weather.js), in its order. A card of tyres has a row for each (a test keeps this list the same as weather.js has).
  const TYRE_PRESETS = [
    ['H', 'Hard'],
    ['M', 'Medium'],
    ['S', 'Soft'],
    ['SS', 'Supersoft'],
    ['US', 'Ultrasoft'],
    ['HS', 'Hypersoft'],
    ['SH', 'Superhard'],
    ['INT', 'Intermediate'],
    ['W', 'Wet']
  ];
  const TYRES_ON = ['H', 'M', 'S']; // (the tyres that are ticked in a new card)
  const IMAGES = (key: string, label: string, kind: string) => ({
    key,
    label: label + ' (a picture set made under Customization > Picture sets; none: they are drawn)',
    type: 'imageset',
    kind,
    default: ''
  });
  CARDS.push(
    {
      key: 'weather',
      label: 'Weather',
      note: 'The weather and the conditions of the track, as you type them here. The card is for show: it does not follow a race',
      options: [
        { key: 'state', label: 'The weather', type: 'select', choices: WEATHER_STATES, default: 'dry' },
        {
          key: 'line',
          label: 'A line under it (your own words, or empty)',
          type: 'text',
          max: 40,
          default: '',
          placeholder: 'Clearing after lunch'
        },
        {
          key: 'units',
          label: 'Units (the numbers below change with them)',
          type: 'select',
          choices: [
            ['metric', 'Celsius and km/h'],
            ['imperial', 'Fahrenheit and mph']
          ],
          default: 'metric'
        },
        { key: 'track', label: 'Track temperature', type: 'number', min: -60, max: 150, default: 30, unit: 'temp' },
        { key: 'air', label: 'Air temperature', type: 'number', min: -60, max: 150, default: 24, unit: 'temp' },
        { key: 'wind', label: 'Wind speed', type: 'number', min: 0, max: 400, default: 10, unit: 'speed' },
        {
          key: 'dir',
          label: 'Wind comes from (degrees: 0 north, 90 east, 180 south, 270 west)',
          type: 'number',
          min: 0,
          max: 359,
          default: 225
        },
        yesNo('showTrack', 'Show the track temperature', true),
        yesNo('showAir', 'Show the air temperature', true),
        yesNo('showWind', 'Show the wind speed', true),
        yesNo('showDir', 'Show the wind direction (SW)', true),
        yesNo('showDegrees', 'Show the wind direction in degrees too (SW 225°)', false),
        {
          key: 'layout',
          label: 'Put the four values',
          type: 'select',
          choices: [
            ['grid', 'Two by two'],
            ['row', 'In a row'],
            ['column', 'In a column']
          ],
          default: 'grid'
        },
        IMAGES('weatherSet', 'Pictures of the weather', 'weather'),
        IMAGES('condSet', 'Icons of the four values', 'conditions')
      ]
    },
    {
      key: 'tyres',
      label: 'Tyres Available',
      note: 'Tyres of the weather system with a name of your own, and how many you have. The card is for show: it does not follow a race',
      options: [
        ...TYRE_PRESETS.flatMap(([code, name]) => [
          { key: 'on_' + code, label: name, type: 'check', default: TYRES_ON.includes(code), row: code },
          {
            key: 'name_' + code,
            label: `Your name for ${name}`,
            type: 'text',
            max: 24,
            default: '',
            placeholder: `Name (${name})`,
            row: code
          },
          {
            key: 'count_' + code,
            label: `How many sets of ${name}`,
            type: 'number',
            min: 0,
            max: 99,
            default: 4,
            suffix: 'sets',
            row: code
          }
        ]),
        yesNo('showCount', 'Show how many there are of each', false),
        {
          key: 'layout',
          label: 'Put the tyres',
          type: 'select',
          choices: [
            ['column', 'In a column'],
            ['row', 'In a row']
          ],
          default: 'column'
        },
        IMAGES('tyreSet', 'Pictures of the tyres', 'tyres')
      ]
    }
  );
  // 1.28.0 Notes: your own words, for show. Car Mileage: laps and distance of every slotcar, from the saved races
  CARDS.push(
    {
      key: 'notes',
      label: 'Notes',
      note: 'Your own words: the plan of the club night, the rules of the evening, who marshals. The card is for show: it says what you type here',
      options: [
        { key: 'title', label: 'Title of the card', type: 'text', max: 40, default: 'Notes', placeholder: 'Notes' },
        {
          key: 'text',
          label: 'Your notes (a new line stays a new line)',
          type: 'longtext',
          max: 600,
          rows: 6,
          default: '',
          placeholder: 'Doors open 19:00, first heat 19:30.'
        },
        {
          key: 'size',
          label: 'Size of the text',
          type: 'select',
          choices: [
            ['normal', 'Normal'],
            ['large', 'Large']
          ],
          default: 'normal'
        },
        yesNo('showTitle', 'Show the title', true)
      ]
    },
    {
      key: 'mileage',
      label: 'Car Mileage',
      note: 'The slotcars that have driven the most: the laps and the distance, counted from your saved races',
      options: [
        {
          key: 'show',
          label: 'Show',
          type: 'select',
          choices: [
            ['both', 'Laps and distance'],
            ['laps', 'Laps'],
            ['distance', 'Distance']
          ],
          default: 'both'
        },
        { key: 'count', label: 'Cars shown', type: 'select', choices: COUNTS, default: '5' },
        {
          key: 'period',
          label: 'Count',
          type: 'select',
          choices: [
            ['all', 'All time'],
            ['year', 'This year']
          ],
          default: 'all'
        },
        yesNo('pics', 'Show the picture of the car (from Database > Slot Cars)', true),
        yesNo('bars', 'Show a bar for each car', true)
      ]
    },
    {
      key: 'service',
      label: 'Service Due',
      note: 'The slotcars that need servicing, or soon will: the laps since the last service against the service interval (set in Database > Slotcars, in the Statistics folder). Click a car to open its card',
      options: [
        {
          key: 'show',
          label: 'Show',
          type: 'select',
          choices: [
            ['soon', 'Due and coming up'],
            ['due', 'Due only']
          ],
          default: 'soon'
        },
        {
          key: 'within',
          label: 'Coming up means within',
          type: 'select',
          choices: [
            ['5', '5% of the interval'],
            ['10', '10% of the interval'],
            ['20', '20% of the interval'],
            ['25', '25% of the interval']
          ],
          default: '10'
        },
        { key: 'count', label: 'Cars shown', type: 'select', choices: COUNTS, default: '5' },
        yesNo('bars', 'Show a bar for each car', true),
        yesNo('pics', 'Show the picture of the car (from Database > Slot Cars)', true)
      ]
    },
    // 2.4.0: seven new cards
    {
      key: 'lanes',
      label: 'Lane balance',
      note: 'The best lap of every lane on the track of the race setup: is every lane as fast?',
      options: []
    },
    {
      key: 'form',
      label: 'Grid form',
      note: 'The drivers in the lanes, with the places of their last races',
      options: []
    },
    {
      key: 'h2h',
      label: 'Head to head',
      note: 'Two drivers in the lanes: who finished ahead more often. More drivers: a table of all of them',
      options: []
    },
    {
      key: 'champ',
      label: 'Championship',
      note: 'The standings of the championship chosen in Start a race (else the newest), the rounds and the next one',
      options: [{ key: 'count', label: 'Drivers shown', type: 'select', choices: COUNTS, default: '5' }]
    },
    {
      key: 'heats',
      label: 'Heat standings',
      note: 'The overall standings of the last heat-based race',
      options: [{ key: 'count', label: 'Drivers shown', type: 'select', choices: COUNTS, default: '8' }]
    },
    {
      key: 'countdown',
      label: 'Countdown',
      note: 'The days, hours and minutes to your next club night or event. The card is for show: it says what you type here',
      options: [
        { key: 'title', label: 'What is coming', type: 'text', max: 40, default: 'Club night', placeholder: 'Club night' },
        { key: 'when', label: 'When', type: 'text', input: 'datetime-local', max: 16, default: '', placeholder: '2026-11-22T19:30' },
        { key: 'where', label: 'Where (or empty)', type: 'text', max: 60, default: '', placeholder: 'Slotrace Circuit' },
        { key: 'done', label: 'At zero it says', type: 'text', max: 40, default: 'Race night!', placeholder: 'Race night!' }
      ]
    },
    {
      key: 'milestones',
      label: 'Milestones',
      note: 'The next round numbers of the drivers and cars on the grid: races, wins and laps',
      options: [{ key: 'count', label: 'Milestones shown', type: 'select', choices: COUNTS, default: '3' }]
    },
    // SlotForge Digital (product plan §9): the controllers and the device, live from the oXigen dongle or the Carrera Control Unit
    {
      key: 'controllers',
      label: 'Controllers & batteries',
      note: 'Every controller or car the timing device has seen: its battery, its link and the car of the grid it drives',
      options: []
    },
    {
      key: 'device',
      label: 'Dongle / Control Unit',
      note: 'The oXigen dongle or the Carrera Control Unit: connected or not, its firmware, and the controllers that need a look',
      options: []
    }
  );
  const KEYS = CARDS.map(c => c.key);
  const info = (key: string): SF.HomeCard | null => CARDS.find(c => c.key === key) || null;
  const cardOf = (b: { opt?: { card?: unknown } } | null | undefined) => (b && b.opt && typeof b.opt.card === 'string' ? b.opt.card : '');

  // The usual Home (2.4.0): under Start a race, which runs across the top and is not in the grid, the record, the last race and the totals in one row.
  const DEFAULT = {
    cols: 3,
    rows: 1,
    boards: [
      { c: 1, r: 1, w: 1, h: 1, opt: { card: 'record' } },
      { c: 2, r: 1, w: 1, h: 1, opt: { card: 'last' } },
      { c: 3, r: 1, w: 1, h: 1, opt: { card: 'glance' } }
    ]
  };

  // A grid saved before 2.4.0 has Start a race in it. It is taken out, and the other cards move up and left into the room it leaves, in reading order and
  // each as wide and tall as it was (the first place where it fits, row by row), so nothing is lost and no empty cells are left where it was.
  function packed(g: SF.HomeGrid) {
    const cols = g.cols,
      boards: SF.HomeGridBoard[] = [],
      free = (c: number, r: number, w: number, h: number) =>
        !boards.some(o => c < o.c + o.w && o.c < c + w && r < o.r + o.h && o.r < r + h);
    for (const b of g.boards.filter((x: SF.HomeGridBoard) => cardOf(x) !== 'start')) {
      const w = Math.min(b.w, cols);
      let at = null;
      for (let r = 1; r + b.h - 1 <= LG.MAXR && !at; r++)
        for (let c = 1; c + w - 1 <= cols && !at; c++) if (free(c, r, w, b.h)) at = { c, r };
      if (at) boards.push({ ...b, c: at.c, r: at.r, w });
    }
    const rows = Math.max(1, ...boards.map(b => b.r + b.h - 1));
    return { cols, rows, boards };
  }

  // Any grid (from the settings, a file, a mistake) made into one that holds together: only known cards, each once, and the grid rules of livegrid.js.
  // Start a race is never in it (2.4.0): a grid of before that has it is packed (above).
  function tidy(g: any) {
    // any: a grid from anywhere (the settings, a file, a mistake), checked here
    const seen = new Set();
    const boards = (g && Array.isArray(g.boards) ? g.boards : []).filter((b: SF.HomeGridBoard) => {
      const k = cardOf(b);
      if (!KEYS.includes(k) || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const out = LG.clean({ cols: g && g.cols, rows: g && g.rows, boards });
    return out.boards.some((b: SF.HomeGridBoard) => cardOf(b) === 'start') ? LG.clean(packed(out)) : out;
  }
  const gridOf = (s: { homeGrid?: unknown } | null | undefined) =>
    tidy(s && s.homeGrid && typeof s.homeGrid === 'object' && !Array.isArray(s.homeGrid) ? s.homeGrid : DEFAULT);
  const same = (a: unknown, b: unknown) => JSON.stringify(tidy(a)) === JSON.stringify(tidy(b));
  const isDefault = (g: unknown) => same(g, DEFAULT);

  const used = (g: SF.HomeGrid | null | undefined) => new Set((g && g.boards ? g.boards : []).map(cardOf));
  // The cards a cell can have: the ones that are not in the grid yet (Start a race is never offered, it is across the top of Home), and the card the cell has now.
  const available = (g: SF.HomeGrid, i: number) => {
    const u = used(g),
      now = g.boards[i] ? cardOf(g.boards[i]) : '';
    return CARDS.filter(c => !c.fixed && (!u.has(c.key) || c.key === now));
  };

  // A number in the other units (1.26.0): a temperature in Celsius or Fahrenheit, a speed in km/h or mph; whole, and inside the limits of the option (the same sums as weather.js).
  const convert = (o: SF.HomeCardOption, v: number, to: string) => {
    const n =
      o.unit === 'temp' ? (to === 'imperial' ? (v * 9) / 5 + 32 : ((v - 32) * 5) / 9) : to === 'imperial' ? v * 0.621371 : v / 0.621371;
    return Math.min(o.max!, Math.max(o.min!, Math.round(n)));
  };
  // The value of an option of a board: what was chosen when it is one of the choices, else the default. A "check" is true or false; a "number" is a whole number
  // inside its limits (its default, in the units of the card, when it was never typed); a "text" is a line of at most `max` characters, a "longtext" the same with new lines kept (1.28.0); a picture set is the id of a set.
  function optionOf(board: SF.HomeGridBoard | null | undefined, name: string): any {
    // any: the value by the option's type: true or false, a number or a text (callers read it as that)
    const card = info(cardOf(board)),
      o = card && card.options.find((x: SF.HomeCardOption) => x.key === name);
    if (!o) return undefined;
    const v = board && board.opt ? board.opt[name] : undefined;
    if (o.type === 'check') return typeof v === 'boolean' ? v : o.default;
    if (o.type === 'text') return typeof v === 'string' ? v.trim().slice(0, o.max) : o.default;
    if (o.type === 'longtext') return typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, o.max) : o.default; // (lines stay lines)
    if (o.type === 'imageset') return typeof v === 'string' && v.length <= 64 ? v : '';
    if (o.type === 'number') {
      const n = typeof v === 'string' && v.trim() !== '' ? Number(v.replace(',', '.')) : v;
      if (typeof n === 'number' && Number.isFinite(n)) return Math.min(o.max!, Math.max(o.min!, Math.round(n)));
      return o.unit && optionOf(board, 'units') === 'imperial' ? convert(o, o.default as number, 'imperial') : o.default;
    }
    return o.choices!.some(([k]: string[]) => k === String(v)) ? String(v) : o.default;
  }
  // The pages that are on in a Shortcuts card, in the order of the list.
  const shortcutsOf = (board: SF.HomeGridBoard | null | undefined) => SHORTCUTS.filter(s => optionOf(board, 'go_' + s.key));
  // The tyres that are ticked in a Tyres Available card, in the order of the weather system: { code, preset (Soft), name (the name you gave it, else the preset), count }.
  const tyresOf = (board: SF.HomeGridBoard | null | undefined) =>
    TYRE_PRESETS.filter(([code]) => optionOf(board, 'on_' + code)).map(([code, preset]) => ({
      code,
      preset,
      name: optionOf(board, 'name_' + code) || preset,
      count: optionOf(board, 'count_' + code)
    }));

  // The changes. Each gives a new grid and leaves the old one alone; a change that cannot be made gives the grid back as it was.
  const resize = (g: SF.HomeGrid, cols: number, rows: number) => tidy(LG.resize(g, cols, rows));
  function add(g: SF.HomeGrid, c: number, r: number, key: string) {
    const card = info(key);
    return !card || card.fixed || used(g).has(key) ? g : tidy(LG.add(g, c, r, { card: key }));
  }
  function remove(g: SF.HomeGrid, i: number) {
    const b = g.boards[i];
    return !b || cardOf(b) === 'start' ? g : tidy(LG.remove(g, i));
  }
  function setCard(g: SF.HomeGrid, i: number, key: string) {
    const b = g.boards[i],
      card = info(key);
    return !b || cardOf(b) === 'start' || !card || card.fixed || (used(g).has(key) && cardOf(b) !== key)
      ? g
      : cardOf(b) === key
        ? g
        : tidy(LG.setOptAll(g, i, { card: key }));
  }
  function setOpt(g: SF.HomeGrid, i: number, patch: Record<string, unknown> | null | undefined) {
    // only the options of the card of that board
    const b = g.boards[i],
      card = b && info(cardOf(b));
    if (!card) return g;
    const keep: Record<string, unknown> = {};
    Object.keys(patch || {}).forEach(k => {
      if (card.options.some((o: SF.HomeCardOption) => o.key === k)) keep[k] = patch![k];
    });
    const u = card.options.find((o: SF.HomeCardOption) => o.key === 'units');
    if (u && keep.units !== undefined) {
      // other units: the numbers that go with them are changed too (31 °C becomes 88 °F), unless the same change brings its own number
      const from = optionOf(b, 'units'),
        to = u.choices!.some(([k]: string[]) => k === String(keep.units)) ? String(keep.units) : from;
      if (to !== from)
        card.options
          .filter((o: SF.HomeCardOption) => o.unit)
          .forEach((o: SF.HomeCardOption) => {
            if (!(o.key in keep)) keep[o.key] = convert(o, optionOf(b, o.key), to);
          });
    }
    return tidy(LG.setOpt(g, i, keep));
  }
  const setSpan = (g: SF.HomeGrid, i: number, w: number, h: string | number) => tidy(LG.setSpan(g, i, w, h));

  const api = {
    CARDS,
    KEYS,
    SHORTCUTS,
    DEFAULT,
    MAXC: LG.MAXC,
    MAXR: LG.MAXR,
    info,
    cardOf,
    tidy,
    gridOf,
    same,
    isDefault,
    used,
    available,
    optionOf,
    shortcutsOf,
    tyresOf,
    TYRE_PRESETS,
    WEATHER_STATES,
    cells: LG.cells,
    maxSpan: LG.maxSpan,
    sizeText: LG.sizeText,
    where: LG.where,
    resize,
    add,
    remove,
    setCard,
    setOpt,
    setSpan
  };
  root.HomeGrid = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HomeGrid: typeof HomeGridLib;
