// (2026-12, the widget review) The widgets drawn as cells, in the language of the All-in-One cards (allinone.ts, allinone.css): every value as
// large as its own cell allows, its label small in the corner, a layout per shape, the look of the widget theme.
// Race: Race Lap Counter, Race Info, Endurance Clock, Race Control Banner, Leaderboard (the classic one), Heat List, Next Heat, Safety Car Target.
// Car: Damage, Repair Timer, Car Failure, Balance of Power, Push & Save, Class, Class position. Others: Track Record, Stint Timeline, the buttons.
// Only a placed widget is a card. A cell of a row design, a part of a Widget Studio widget and the driver grid keep the plain text of timing.ts:
// this module gives null for what it does not draw.
const WidgetCardsLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const Aio = typeof module !== 'undefined' ? require!('./allinone.js') : root.AllInOne;
  const Ps = typeof module !== 'undefined' ? require!('./pushsave.js') : root.PushSave;
  const Dm = () => (typeof module !== 'undefined' ? require!('./damage.js') : root.Damage);
  const En = () => (typeof module !== 'undefined' ? require!('./endurance.js') : root.Endurance);
  const { esc, isWord } = Aio;
  // The user's own title of the widget being drawn. Above a list it is a row; on the others it takes the place of the first label where that
  // only names the widget, and stands before it where it says something (how late, what repairs). Title off: no label that only names.
  let own = '',
    bare = false;
  const NAMES = new Set(
    ['Damage', 'Repair', 'Car failure', 'Balance of Power', 'Push & Save', 'Class', 'Class position', 'Track record', 'Race laps'].concat(
      'Safety Car'
    )
  );
  function titled(title: string, off: boolean, draw: () => string | null) {
    own = title;
    bare = off;
    try {
      return draw();
    } finally {
      own = '';
      bare = false;
    }
  }
  const box = (o: { cells: Cells; plans: unknown[]; cut: number[]; cls?: string; list?: boolean }): string => {
    const first = Object.keys(o.cells).find(id => o.cells[id]);
    if (first && !o.list && (own || bare)) {
      const c = o.cells[first]!,
        named = NAMES.has(c.label || '');
      o.cells[first] = { ...c, label: own ? (named || !c.label ? own : `${own} · ${c.label}`) : named ? '' : c.label };
    }
    return Aio.cells({ ...o, title: o.list ? own : '' });
  };
  type Cell = {
    label?: string;
    html: string;
    cls?: string;
    vars?: string;
    after?: string;
    own?: string;
    group?: string;
    n?: number;
  };
  type Cells = Record<string, Cell | null>;

  const hex = (c: unknown) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? String(c) : '');
  const unit = (n: string | number, u: string) => `${esc(String(n))}<i class="aio-unit">${esc(u)}</i>`;
  const of = (a: number, b: number) => `${a}<i>/ ${b}</i>`;
  const word = (html: string, o: Partial<Cell> = {}): Cell => ({ html, ...o, cls: 'aio-word ' + (o.cls || '') });
  // a cell filled with a colour: the state it stands for
  const act = (html: string, colour: string, ink: string, o: Partial<Cell> = {}): Cell => ({
    html,
    ...o,
    cls: `${isWord(html.replace(/<[^>]*>/g, '')) ? 'aio-word ' : ''}aio-act ${o.cls || ''}`,
    vars: `--st:${colour};--on-st:${ink}${o.vars ? ';' + o.vars : ''}`
  });
  // a word of two or more words on two lines (split at the space nearest the middle)
  function twoLines(text: string): Partial<Cell> & { html: string } {
    const spaces = [...text].map((ch, i) => (ch === ' ' ? i : -1)).filter(i => i > 0);
    if (!spaces.length) return { html: esc(text) };
    const at = spaces.reduce((a, b) => (Math.abs(b - text.length / 2) < Math.abs(a - text.length / 2) ? b : a)),
      a = text.slice(0, at),
      b = text.slice(at + 1);
    return { html: `<span>${esc(a)} </span><span>${esc(b)}</span>`, cls: 'aio-lines', n: Math.max(a.length, b.length) };
  }
  const longest = (xs: string[]) => Math.max(1, ...xs.map(x => x.length));
  // (names of one list have one size, set by the longest of ordinary length: a longer one stands on two lines or is smaller by itself, so it
  // does not make everybody else's small)
  const LONG = 12;
  const nameWidth = (xs: string[]) => longest(xs.map(x => x.slice(0, LONG)));

  // ---- one or two values ----
  const H: unknown = ['h', [1.5, 'a'], [1, 'b']],
    V: unknown = ['v', [1.25, 'a'], [1, 'b']];
  const pair = (cells: Cells, cut = 1.7, wide: unknown = H, tall: unknown = V) =>
    box({ cells, plans: [wide, wide, tall, tall], cut: [9, cut, 0.5] });

  // what a car has to pit for and when, as a short word: "Any time", "ASAP", "Now", "2 laps"
  function whenCell(lapsLeft: number | null | undefined, urgent: boolean): { html: string; late: string } {
    if (lapsLeft === null || lapsLeft === undefined) return { html: urgent ? 'ASAP' : 'Any time', late: '' };
    if (lapsLeft <= 0) return { html: 'Now', late: lapsLeft < 0 ? `${-lapsLeft} ${lapsLeft === -1 ? 'lap' : 'laps'} late` : '' };
    return { html: unit(lapsLeft, lapsLeft === 1 ? 'lap' : 'laps'), late: '' };
  }

  // ---- the race ----
  const FLAG =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3v19h2.2v-7c3-1 5 1 8 1 2.600 0 3.800-.8 3.800-.8V4.800s-1.200.8-3.800.8c-3 0-5-2-8-1V3z" fill="currentColor"/></svg>';
  const ICONS: Record<string, string> = {
    start:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.200v15.600a1 1 0 0 0 1.500.86l13-7.800a1 1 0 0 0 0-1.720l-13-7.800A1 1 0 0 0 7 4.200z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.500 4h4.500v16H5.500zM14 4h4.500v16H14z" fill="currentColor"/></svg>',
    stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.500" y="4.500" width="15" height="15" rx="1.500" fill="currentColor"/></svg>',
    yellow: FLAG,
    red: FLAG,
    sc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h8v2.200l1.200.3L19 11.500l2 .9V17h-2a2.200 2.200 0 0 1-4.400 0H9.400A2.200 2.200 0 0 1 5 17H3v-4.600l2-.9 1.800-4 1.200-.3zM8.300 8.800 7.200 11.400h9.600l-1.100-2.600z" fill="currentColor"/></svg>'
  };
  const icon = (key: string, colour: string, ink: string): Cell => ({
    html: '',
    cls: 'aio-act aio-icon',
    vars: `--st:${colour};--on-st:${ink}`,
    own: ICONS[key] || FLAG
  });

  // the five buttons: an icon in the colour of what they do, and the word; a flag that is out fills the whole button
  const BUTTONS: Record<string, [string, string]> = {
    start: ['#2bbd62', '#06210c'],
    pause: ['#ffb020', '#1d1400'],
    stop: ['#5b6675', '#fff'],
    yellow: ['#ffd400', '#1a1500'],
    red: ['#e0202b', '#fff']
  };
  function button(type: string, label: string, o: { on?: boolean; resume?: boolean } = {}) {
    const [colour, ink] = (o.resume ? BUTTONS.start : BUTTONS[type]) || BUTTONS.stop,
      key = o.resume ? 'start' : /safety/i.test(label) ? 'sc' : type,
      t = twoLines(label);
    return box({
      cells: {
        a: icon(key, colour, ink),
        b: o.on ? act(t.html, colour, ink, { cls: 'aio-word ' + (t.cls || ''), n: t.n }) : word(t.html, { cls: t.cls, n: t.n })
      },
      plans: [
        ['h', [0.5, 'a'], [2, 'b']],
        ['h', [0.62, 'a'], [1.4, 'b']],
        ['v', [1.2, 'a'], [1, 'b']],
        ['v', [1.2, 'a'], [1, 'b']]
      ],
      cut: [3, 1.3, 0.5],
      cls: 'aio-button'
    });
  }

  // the state of the race as Race Control says it: the flag and its message
  const BANNER: Record<string, [string, string, string?]> = {
    yellow: ['#ffd600', '#1a1500'],
    red: ['#e10600', '#fff', 'aio-st-bad'],
    grey: ['#8a93a0', '#14161c'],
    blue: ['#4c9aff', '#06121f'],
    white: ['#ffffff', '#15151e'],
    green: ['#2bd94a', '#06210c'],
    chequer: ['#ffffff', '#15151e', 'aio-chq']
  };
  // (said and msg come escaped from the timing screen)
  function banner(kind: string, said: string, msg: string) {
    const [colour, ink, cls] = BANNER[kind] || BANNER.green;
    return box({
      cells: {
        a: {
          html: '',
          cls: `aio-act aio-icon ${cls || ''}`,
          vars: `--st:${colour};--on-st:${ink}`,
          own: kind === 'chequer' ? '<span></span>' : FLAG
        },
        b: act(said, colour, ink, { cls: `aio-word ${cls === 'aio-st-bad' ? cls : ''}` }),
        c: msg ? word(msg) : null
      },
      plans: [
        ['h', [0.16, 'a'], [1, 'b'], [1, 'c']],
        ['v', [1.1, ['h', [0.3, 'a'], [1, 'b']]], [1, 'c']],
        ['v', [1.1, ['h', [0.3, 'a'], [1, 'b']]], [1, 'c']],
        ['v', [1, 'a'], [1, 'b'], [1, 'c']]
      ],
      cut: [4.5, 2, 0.8],
      cls: 'aio-banner'
    });
  }

  // the time left as a clock: hours too when there are
  const timeLeft = (ms: number, h: any): string => (En()?.clock ? En().clock(ms) : h.mmss(ms)); // any: timing.ts's helpers
  // a progress from day into night with a marker (Endurance Clock)
  const dayNight = (share: number): Cell => ({
    html: '',
    cls: 'aio-dn',
    own: `<span role="img" aria-label="${Math.round(share * 100)}% of the race"><i style="left:${(share * 100).toFixed(1)}%"></i></span>`
  });
  function enduro(S: any, opt: SF.WidgetOptions, t: number, h: any) {
    // any: the frame of the timing screen; any: what timing.ts worked out for this widget (its own helpers)
    const limit = h.timeLimit(S.setup),
      el = Math.max(0, S.eng.elapsed(t)),
      rl = h.raceLaps(S),
      cells: Cells = {};
    let share = 0;
    if (limit) {
      const hours = limit > 3600000,
        one = hours ? 3600000 : 60000,
        all = Math.ceil(limit / one),
        left = Math.max(0, limit - el);
      share = Math.max(0, Math.min(1, el / limit));
      cells.a = { label: 'Time left', html: esc(timeLeft(left, h)), cls: 'aio-hero' };
      cells.b = { label: hours ? 'Hour' : 'Minute', html: of(Math.min(all, Math.floor(el / one) + 1), all) };
    } else if (rl.total) {
      share = Math.max(0, Math.min(1, rl.most / rl.total));
      cells.a = { label: 'Lap', html: of(Math.min(rl.most + 1, rl.total), rl.total), cls: 'aio-hero' };
      cells.b = { label: 'Laps to go', html: String(Math.max(0, rl.total - rl.most)) };
    } else return null;
    if (opt.daynight !== false) cells.c = dayNight(share);
    const top = ['h', [1.6, 'a'], [1, 'b']];
    return box({
      cells,
      plans: [
        ['v', [1, top], [0.22, 'c']],
        ['v', [1, top], [0.2, 'c']],
        ['v', [1.2, 'a'], [0.9, 'b'], [0.3, 'c']],
        ['v', [1, 'a'], [0.9, 'b'], [0.2, 'c']]
      ],
      cut: [4, 1.7, 0.6]
    });
  }
  function info(S: any, t: number, h: any) {
    // any: the frame of the timing screen; any: timing.ts's helpers
    const rl = h.raceLaps(S),
      time = h.timeLimit(S.setup),
      cells: Cells = {};
    if (S.heat)
      cells.a = S.heat.final
        ? word(esc(String(S.heat.final)), { label: 'Final' })
        : { label: 'Heat', html: of(Math.min(S.heat.idx + 1, S.heat.count), S.heat.count) };
    if (rl.total) {
      const left = Math.max(0, rl.total - rl.most);
      cells.b = { label: left === 1 ? 'Lap to go' : 'Laps to go', html: String(left), cls: 'aio-hero' };
    } else if (time) cells.b = { label: 'Time left', html: esc(timeLeft(Math.max(0, time - S.eng.elapsed(t)), h)), cls: 'aio-hero' };
    else if (!S.heat) cells.b = word(S.setup.sessionType === 'tokens' ? 'Time tokens' : 'Free practice', { label: 'Session' });
    if (S.heat && S.phase === 'between' && Number(S.heat.breakLeft) > 0)
      cells.c = {
        label: S.heat.final ? 'Next final in' : 'Next heat in',
        html: esc(h.mmss(S.heat.breakLeft * 1000)),
        cls: 'aio-tile aio-st-warn'
      };
    const row = ['h', [1, 'a'], [1.3, 'b'], [1.2, 'c']],
      col = ['v', [1, 'a'], [1.2, 'b'], [1, 'c']];
    return box({ cells, plans: [row, row, col, col], cut: [9, 1.5, 0.5] });
  }
  function safetyTarget(m: { value: string; note: string }, details: boolean) {
    if (m.value === 'DQ' || m.value === 'OUT')
      return box({ cells: { a: word(m.value, { label: 'Safety Car', cls: 'aio-off' }) }, plans: ['a', 'a', 'a', 'a'], cut: [9, 2, 1] });
    if (m.value === '—')
      return box({
        cells: { a: word(/deployed|off/.test(m.note) ? 'Not out' : '—', { label: 'Safety Car', cls: 'aio-off' }) },
        plans: ['a', 'a', 'a', 'a'],
        cut: [9, 2, 1]
      });
    // (SlotForge Grid: the device holds the pace, so there is no target lap: what holds the field)
    if (!/^[\d:.]+(?: s)?$/.test(m.value)) {
      const [by, ...more] = m.note.split(' · ');
      return pair(
        {
          a: act(esc(m.value), '#ffd400', '#1a1500', { label: 'Safety Car', cls: 'aio-word' }),
          b:
            details && by
              ? word(twoLines(by.replace(/^Held by the /, '')).html, {
                  ...twoLines(by.replace(/^Held by the /, '')),
                  label: ['Held by', ...more].join(' · '),
                  cls: 'aio-word aio-lines'
                })
              : null
        },
        1.5
      );
    }
    const d = /Last lap ([−+][\d.]+) s · (.+)$/.exec(m.note),
      fast = !!d && /fast/.test(d[2]);
    return pair(
      {
        a: { label: 'Minimum lap', html: esc(m.value.replace(/ s$/, '')), cls: 'aio-hero' },
        b:
          d && details
            ? act(esc(d[1]), fast ? '#e5202e' : '#37c978', fast ? '#fff' : '#14161c', {
                label: fast ? 'Last lap: too fast' : 'Last lap: OK',
                cls: fast ? 'aio-st-bad' : 'aio-st-ok'
              })
            : null
      },
      1.5
    );
  }

  // ---- heats ----
  type Driver = { lane: number; name: string };
  const laneTile = (lane: number, text: string, h: any) => {
    // any: timing.ts's helpers
    const c = lane >= 0 ? hex(h.laneColour(lane)) : '';
    return `<i class="aio-ln" style="--lc:${c || '#8f98a3'};--li:${c ? h.contrast(c) : '#14161c'}">${esc(text)}</i>`;
  };
  const driverCell = (d: Driver, h: any, o: Partial<Cell> & { mark?: string; nums?: boolean } = {}): Cell => {
    const { mark, nums, ...rest } = o,
      name = d.name || '—',
      tile = nums === false && !mark ? '' : laneTile(d.lane, mark ?? (d.lane >= 0 ? String(d.lane + 1) : '·'), h),
      room = tile ? 2 : 0,
      split: Partial<Cell> & { html: string } = name.length > LONG ? twoLines(name) : { html: esc(name) };
    return {
      ...rest,
      html: split.html,
      ...(name.length > LONG ? { group: undefined, n: (split.n || name.length) + room } : { n: (rest.n || name.length) + room }),
      cls: `aio-word ${tile ? 'aio-driver ' : ''}${split.cls || ''} ${o.cls || ''}`,
      own: `${tile}<b>${split.html}</b>`
    };
  };
  const byLane = (x: { drivers?: Driver[] }) =>
    [...(x.drivers || [])].sort((a, b) => (a.lane < 0 ? 1e6 : a.lane) - (b.lane < 0 ? 1e6 : b.lane));
  function heatList(heat: any, phase: string, o: { show: string; detail: string; nums: boolean; figures: boolean }, h: any) {
    // any: the heat info of the race; any: timing.ts's helpers (figure: the points, laps or time of a place)
    const all = heat?.list || [];
    if (!all.length) return null;
    const racing = ['countdown', 'running', 'paused', 'review'].includes(phase),
      idx = Math.max(0, heat.idx || 0),
      start = o.show === 'all' ? 0 : Math.max(0, Math.min(idx, all.length - (o.show === 'near' ? 3 : 1))),
      shown = o.show === 'near' ? all.slice(start, start + 3) : all.slice(start);
    const names = shown.flatMap((x: any) => byLane(x).map((d: Driver) => d.name || '—')), // any: a heat of the list
      n = nameWidth(names),
      won = (x: any) => (o.detail === 'winner' ? (x.rows || []).find((r: any) => r.pos === 1) : null), // any: a heat; any: a place of its result
      cells: Cells = {},
      wide: unknown[] = ['v'],
      tall: unknown[] = ['v'];
    shown.forEach((x: any, k: number) => {
      // any: a heat of the list
      const i = start + k,
        state = i < idx ? 'done' : i === idx ? (racing ? 'now' : 'next') : 'later',
        id = 'h' + k;
      cells[id] = word(esc(x.name), {
        label: state === 'now' ? 'Racing now' : state === 'next' ? 'Next' : state === 'done' ? 'Done' : '',
        cls: state === 'now' ? 'aio-act aio-st-ok' : state === 'next' ? 'aio-act aio-st-warn' : 'aio-quiet',
        group: 'heat',
        n: longest(shown.map((y: any) => String(y.name)))
      });
      const w = won(x),
        places = o.detail === 'all' && x.rows?.length ? x.rows : null,
        list: unknown[] = ['h'];
      let marked = false;
      (places || byLane(x)).forEach((d: any, j: number) => {
        // any: a driver of the heat, or a place of its result
        const lane = places ? ((x.drivers || []).find((y: Driver) => y.name === d.name)?.lane ?? -1) : d.lane,
          best = !places && !!w && w.name === d.name && !marked;
        if (best) marked = true; // (two drivers of one name: one winner)
        cells[`${id}d${j}`] = driverCell({ lane, name: d.name }, h, {
          group: 'driver',
          n,
          nums: o.nums,
          cls: best ? 'aio-won' : state === 'done' && !places ? 'aio-past' : '',
          ...(best ? { label: o.figures ? `Winner · ${h.figure(w)}` : 'Winner' } : {}),
          ...(places ? { mark: 'P' + d.pos, label: o.figures ? h.figure(d) : '' } : {})
        });
        list.push([1, `${id}d${j}`]);
      });
      wide.push([1, ['h', [0.95, id], [Math.max(2, list.length - 1), list]]]);
      tall.push([1.8, ['v', [0.8, id], [1, list]]]);
    });
    return box({ cells, plans: [wide, wide, tall, tall], cut: [9, 1.5, 0.5], list: true });
  }
  function nextHeat(
    heat: any,
    phase: string,
    o: { many: number; title: boolean; nums: boolean; line: boolean; countdown: boolean },
    h: any
  ) {
    // any: the heat info of the race; any: timing.ts's helpers
    const all = heat?.list || [];
    if (!all.length) return null;
    const racing = ['countdown', 'running', 'paused', 'review'].includes(phase),
      idx = Math.max(0, heat.idx || 0),
      first = racing ? idx + 1 : idx;
    if (first >= all.length)
      return box({
        cells: { a: word(racing ? 'Last heat' : 'Race finished', { label: 'Next heat' }) },
        plans: ['a', 'a', 'a', 'a'],
        cut: [9, 2, 1]
      });
    const shown = all.slice(first, first + o.many),
      n = nameWidth(shown.flatMap((x: any) => byLane(x).map((d: Driver) => d.name || '—'))), // any: a heat of the list
      count = Number(heat.count) || 0,
      left = Number(heat.breakLeft) || 0,
      cells: Cells = {},
      blocks: unknown[] = [],
      lines: unknown[] = [];
    shown.forEach((x: any, k: number) => {
      // any: a heat of the list
      const id = 'h' + k,
        i = first + k,
        ds = byLane(x);
      if (o.title) {
        const m = /^(.*\D)(\d+)$/.exec(String(x.name));
        cells[id] = word(esc(x.name) + (m && count && i < count ? `<i>of ${count}</i>` : ''), {
          label: k === 0 ? 'Next' : 'Then',
          cls: k === 0 ? 'aio-hero' : 'aio-quiet',
          group: 'heat'
        });
      }
      if (k === 0 && phase === 'between' && left > 0 && o.countdown)
        cells[id + 'c'] = { label: 'Starts in', html: esc(h.clockSecs(left)), cls: 'aio-tile aio-st-warn' };
      const col: unknown[] = ['v'],
        row: unknown[] = ['h'];
      ds.forEach((d, j) => {
        cells[`${id}d${j}`] = driverCell(d, h, { group: 'driver', n, nums: o.nums });
        col.push([1, `${id}d${j}`]);
        row.push([1, `${id}d${j}`]);
      });
      // (two columns in a wide widget: the names twice as large)
      const half = Math.ceil(ds.length / 2),
        two = ['h', [1, ['v', ...col.slice(1, 1 + half)]], [1, ['v', ...col.slice(1 + half)]]],
        head = ['h', [1.5, id], [1, id + 'c']],
        rows = Math.max(1, ds.length);
      blocks.push([1, ['v', [1.1, head], [o.line ? 1.2 : rows * 0.9, o.line ? row : col]]]);
      lines.push([1, ['v', [1.1, head], [o.line ? 1.2 : half * 0.95, o.line ? row : ds.length > 2 ? two : col]]]);
    });
    return box({
      cells,
      plans: [
        ['h', ...lines],
        ['h', ...lines],
        ['h', ...blocks],
        ['v', ...blocks]
      ],
      cut: [3, 1.5 * shown.length, 0.6],
      list: true
    });
  }

  // ---- the car ----
  const contrastOf = (h: any, c: string) => h.contrast(c); // any: timing.ts's helpers
  function damage(d: any, name: string, opt: SF.WidgetOptions, h: any) {
    // any: the car's damage (SF.DamageView and its lapsLeft, tone); any: timing.ts's helpers
    if (!d) return null;
    const one = (c: Cell) => box({ cells: { a: c }, plans: ['a', 'a', 'a', 'a'], cut: [9, 2, 1] });
    if (d.out) {
      const bg = d.out === 'dq' ? '#d62828' : hex(opt.outColor) || '#555b66';
      return one(act(d.out === 'dq' ? 'DQ' : 'Retired', bg, contrastOf(h, bg), { label: 'Damage', cls: 'aio-word' }));
    }
    if (!d.points)
      return opt.showNone === false
        ? ''
        : one(opt.show === 'points' ? { label: 'Damage', html: '0' } : word('None', { label: 'Damage', cls: 'aio-tile aio-st-ok' }));
    const late = d.lapsLeft !== null && d.lapsLeft < 0,
      red = late || d.tone === 'red' || d.tone === 'out',
      bg = red ? hex(opt.redColor) || '#e03131' : d.tone === 'amber' ? hex(opt.amberColor) || '#ffb000' : '',
      short = name.replace(/ damage$/i, ''),
      tone = red ? 'aio-st-bad' : '',
      level = bg
        ? act(esc(short), bg, contrastOf(h, bg), { label: 'Damage', cls: 'aio-word ' + tone })
        : word(esc(short), { label: 'Damage' }),
      points: Cell = bg
        ? act(String(d.points), bg, contrastOf(h, bg), { label: opt.show === 'points' ? 'Damage' : 'Points', cls: tone })
        : { label: 'Points', html: String(d.points) };
    if (opt.show === 'points') return one(points);
    if (opt.show === 'level') return one(level);
    return pair({ a: level, b: { label: 'Points', html: String(d.points) } }, 1.5, ['h', [2, 'a'], [1, 'b']]);
  }
  function repair(d: any, opt: SF.WidgetOptions, h: any, hold?: { left: number | null; label?: string } | null) {
    // any: the car's damage, as damage(); any: timing.ts's helpers. hold: the device holds the car in the pit lane (its time, or until its work is done)
    if (!d) return null;
    const clockOnly = opt.show === 'clock',
      one = (c: Cell) => box({ cells: { a: c }, plans: ['a', 'a', 'a', 'a'], cut: [9, 2, 1] });
    if (d.out) return clockOnly ? '' : one(word(d.out === 'dq' ? 'DQ' : 'Out', { label: 'Repair' }));
    if (hold) {
      const bg = hex(opt.standColor) || '#3ddc84',
        left = hold.left === null ? '' : Dm().secClock(hold.left);
      if (clockOnly && !left) return '';
      return one(act(left || 'Held', bg, contrastOf(h, bg), { label: left ? 'Held in the pit lane' : 'In the pit lane' }));
    }
    if (d.standLeft !== null) {
      const bg = hex(opt.standColor) || '#3ddc84',
        clock = act(Dm().secClock(d.standLeft), bg, contrastOf(h, bg), { label: 'Repairing' });
      return one(clock);
    }
    if (!(d.points > 0) || d.level < 0) return clockOnly ? '' : one(word('None', { label: 'Repair', cls: 'aio-tile aio-st-ok' }));
    const late = d.lapsLeft !== null && d.lapsLeft < 0,
      bg = late || d.urgent ? hex(opt.dueColor) || '#e03131' : hex(opt.soonColor) || '#ffb000',
      tone = late || d.urgent ? 'aio-st-bad' : '',
      w = whenCell(d.lapsLeft, d.urgent),
      clock = d.action === 'repair' && d.seconds > 0 ? Dm().secClock(d.seconds * 1000) : '';
    if (clockOnly) return clock ? one(act(clock, bg, contrastOf(h, bg), { label: 'Repair', cls: tone })) : '';
    return pair(
      {
        a: act(w.html, bg, contrastOf(h, bg), { label: w.late ? `Pit for repair · ${w.late}` : 'Pit for repair', cls: tone }),
        b: clock ? { label: 'Takes', html: clock } : null
      },
      1.5
    );
  }
  function failure(f: any, opt: SF.WidgetOptions, h: any) {
    // any: the car's failure (engine.ts failureOf); any: timing.ts's helpers
    if (!f) return null;
    const one = (c: Cell) => box({ cells: { a: c }, plans: ['a', 'a', 'a', 'a'], cut: [9, 2, 1] });
    if (f.out) {
      const bg = f.out === 'dq' ? '#d62828' : hex(opt.outColor) || '#555b66';
      return one(act(f.out === 'dq' ? 'DQ' : 'Retired', bg, contrastOf(h, bg), { label: 'Car failure', cls: 'aio-word' }));
    }
    if (!f.active) {
      const none = String(opt.noneText ?? '').trim();
      return opt.showNone === false ? '' : one(word(esc(none || 'None'), { label: 'Car failure', cls: 'aio-tile aio-st-ok' }));
    }
    const late = f.lapsLeft !== null && f.lapsLeft < 0,
      red = late || f.tone === 'red' || f.tone === 'out',
      standing = f.standLeft !== null,
      bg = standing ? hex(opt.standColor) || '#3ddc84' : red ? hex(opt.redColor) || '#e03131' : hex(opt.amberColor) || '#ffb000',
      name: Partial<Cell> & { html: string } = f.name.length > 9 ? twoLines(f.name) : { html: esc(f.name) },
      lead = act(name.html, bg, contrastOf(h, bg), {
        label: 'Car failure',
        cls: `aio-word ${name.cls || ''} ${red && !standing ? 'aio-st-bad' : ''}`,
        n: name.n
      });
    if (opt.show === 'name') return one(lead);
    const w = whenCell(f.lapsLeft, f.urgent);
    return pair(
      {
        a: lead,
        b: standing
          ? { label: 'Repairing', html: Dm().secClock(f.standLeft) }
          : { label: w.late ? `Pit · ${w.late}` : 'Pit', html: w.html, cls: isWord(w.html) ? 'aio-word' : '' }
      },
      1.5
    );
  }
  function balance(pct: number, opt: SF.WidgetOptions, h: any) {
    // any: timing.ts's helpers
    const one = (c: Cell) => box({ cells: { a: c }, plans: ['a', 'a', 'a', 'a'], cut: [9, 2, 1] });
    if (!pct) return opt.showOff === false ? '' : one(word('Off', { label: 'Balance of Power', cls: 'aio-off' }));
    const bg = pct < 0 ? hex(opt.hinderColor) || '#ff8c00' : hex(opt.helpColor) || '#3ddc84',
      label = pct < 0 ? 'BoP · held back' : 'BoP · helped',
      arrow = `<i class="aio-arrow">${pct < 0 ? '▼' : '▲'}</i>`;
    return one(
      opt.showPercent === false
        ? act(pct < 0 ? 'Held back' : 'Helped', bg, contrastOf(h, bg), { label: 'Balance of Power', cls: 'aio-word' })
        : act(`${arrow}${pct < 0 ? '−' : '+'}${Math.abs(Math.round(pct * 10) / 10)}<i class="aio-unit">%</i>`, bg, contrastOf(h, bg), {
            label
          })
    );
  }
  // Push & Save as a badge, or the wear only (the gauge and the bar keep their own drawing: pacewidgets.ts)
  function pace(p: any, cfg: any, opt: SF.WidgetOptions, h: any) {
    // any: the pace of the car (pushsave.ts); any: the system's settings; any: timing.ts's helpers
    if (!p || !cfg) return null;
    const tyres: Cell | null = cfg.tyres?.on ? { label: 'Tyre wear', html: esc(Ps.multText(p.tyres)) } : null,
      fuel: Cell | null = cfg.fuel?.on ? { label: 'Fuel use', html: esc(Ps.multText(p.fuel)) } : null;
    if (opt.look === 'wear')
      return tyres || fuel
        ? pair({ a: tyres || fuel, b: tyres ? fuel : null }, 1.5, ['h', [1, 'a'], [1, 'b']], ['v', [1, 'a'], [1, 'b']])
        : null;
    if (opt.look && opt.look !== 'badge') return null;
    const known = p.p !== null && p.p !== undefined,
      kind = known ? p.kind : 'normal',
      bg =
        hex(kind === 'push' ? opt.pushColor : kind === 'save' ? opt.saveColor : opt.normalColor) ||
        ({ push: '#ff6b6f', save: '#3ecf8e', normal: '#c9ced6' } as Record<string, string>)[kind],
      wear = opt.showWear !== false,
      pct = /^([−+-]?[\d.]+)\s*%$/.exec(String(known ? Ps.pctText(p.p) : '')),
      cells: Cells = {
        a: act(esc(Ps.kindText(kind)), bg, contrastOf(h, bg), { label: 'Push & Save', cls: 'aio-word' }),
        b:
          opt.showPct === false && known
            ? null
            : pct
              ? { label: 'To benchmark', html: unit(pct[1], '%') }
              : word(esc(Ps.whyText(p.why) || '—'), { cls: 'aio-off' }),
        c: wear ? tyres : null,
        d: wear ? fuel : null,
        e:
          opt.showRef === true
            ? { label: p.src ? `Reference: ${Ps.sourceText(p.src)}` : 'Reference lap', html: p.ref > 0 ? (p.ref / 1000).toFixed(3) : '—' }
            : null
      },
      rest = [
        [1, 'b'],
        [1, 'c'],
        [1, 'd'],
        [1, 'e']
      ];
    return box({
      cells,
      plans: [
        ['h', [1.6, 'a'], ...rest],
        ['v', [1.2, 'a'], [1, ['h', ...rest]]],
        ['v', [1, 'a'], [0.95, 'b'], [0.95, ['h', [1, 'c'], [1, 'd']]], [0.8, 'e']],
        ['v', [1, 'a'], ...rest]
      ],
      cut: [3, 1.55, 0.5]
    });
  }
  function raceClass(type: string, x: any, h: any) {
    // any: the row of the car with its class (multiclass.ts); any: timing.ts's helpers
    if (!x?.className) return null;
    const bg = hex(x.classColor) || '#5b6675',
      name = (o: Partial<Cell>) => act(esc(x.className), bg, contrastOf(h, bg), { ...o, cls: 'aio-word' });
    if (type === 'classname') {
      const svg = x.classIcon && x.classIcon !== 'none' && root.Icons ? root.Icons.svg(x.classIcon, { size: 24 }) : '',
        row = ['h', [1, 'a'], [0.3, 'b']];
      return box({
        cells: {
          a: name({ label: 'Class' }),
          b: svg ? { html: '', cls: 'aio-act aio-icon', vars: `--st:${bg};--on-st:${contrastOf(h, bg)}`, own: svg } : null
        },
        plans: [row, row, row, 'a'],
        cut: [9, 2, 1]
      });
    }
    return pair(
      { a: { label: 'Class position', html: esc(x.classPos ?? '—'), cls: 'aio-hero' }, b: name({}) },
      1.9,
      ['h', [1, 'a'], [1.3, 'b']],
      ['v', [1.7, 'a'], [1, 'b']]
    );
  }

  // ---- the stint timeline: per car who drove when, who is at the wheel and who is next ----
  function stints(S: any, opt: SF.WidgetOptions, t: number, h: any) {
    // any: the frame of the timing screen; any: timing.ts's helpers
    if (!S.eng.endurance) return null;
    const cars = S.eng.cars.filter((x: SF.Car) => x.en && !x.virtual);
    if (!cars.length) return null;
    const el = Math.max(0, S.eng.elapsed(t)),
      limit = h.timeLimit(S.setup),
      rl = h.raceLaps(S),
      // (by time, or by laps in a race of laps: a bar is as long as its share of the whole race)
      byLaps = !limit && rl.total > 0,
      cells: Cells = {},
      plan: unknown[] = ['v'],
      names = cars.map((x: SF.Car) => x.teamName || x.driverName || '');
    cars.forEach((x: SF.Car, k: number) => {
      const all = En().stints(x.en, el, x.laps.length),
        look = h.swapLook(S, x, t),
        whole = byLaps ? rl.total : Math.max(limit, el, 1),
        done = byLaps ? x.laps.length : el,
        colour = hex(h.laneColour(x.lane)) || '#8f98a3',
        next = opt.next !== false && look?.next ? h.rosterName(x, look.next) : '',
        chip = look && En().chipOf ? En().chipOf(S.eng.endurance, look).text : '';
      const bars = all
        .map((s: any, j: number) => {
          // any: a stint (endurance.ts)
          const size = byLaps ? s.laps : s.ms;
          const share = (size / whole) * 100,
            thin = share < 7 && !s.now; // (too short for a name: its length is what it says)
          return `<i class="aio-tls${s.now ? ' aio-tl-now' : j % 2 ? ' aio-tl-alt' : ''}" style="flex-grow:${Math.max(0.5, share).toFixed(1)}">${thin ? '' : `<b>${esc(h.rosterName(x, s.d) || '?')}</b><small>${s.laps} ${s.laps === 1 ? 'lap' : 'laps'}</small>`}</i>`;
        })
        .join('');
      const rest = Math.max(0, whole - done);
      cells['t' + k] = driverCell({ lane: x.lane, name: names[k] }, h, { group: 'team', n: nameWidth(names) });
      cells['l' + k] = {
        html: '',
        cls: 'aio-timeline',
        vars: `--lc:${colour};--li:${h.contrast(colour)}`,
        own: `<span>${bars}${rest > 0 ? `<i class="aio-tls aio-tl-rest" style="flex-grow:${((rest / whole) * 100).toFixed(1)}">${next ? `<b>${esc(next)}</b><small>${esc(chip || 'next')}</small>` : ''}</i>` : ''}</span>`
      };
      plan.push([1, ['h', [1, 't' + k], [3.4, 'l' + k]]]);
    });
    return box({ cells, plans: [plan, plan, plan, plan], cut: [9, 2, 1], list: true });
  }

  // ---- the leaderboard (the classic one; a row design draws itself: rows.ts) ----
  // Every row fills its share of the widget; the columns are as wide as their longest text, so all rows line up and the text is as large as
  // fits (one size for the whole board: --rows and --em in allinone.css).
  type Column = { key: string; head: string; cls?: string; name?: boolean };
  // (SlotForge Grid) the room of the device columns (devicefields.ts: marks, not text)
  const DEVICE: Record<string, number> = { id: 2.8, thr: 5, link: 5.2, batt: 4.4, pit: 3.2, lim: 5.4, fuel: 6.4, info: 7, dev: 10 };
  function leaderboard(
    rows: any[],
    columns: Column[],
    o: { head: boolean; cell: (r: any, key: string) => string; contrast: (c: string) => string }
  ) {
    // any: the rows timing.ts made for the classic board
    if (!rows.length) return null;
    // (a column nobody has anything in takes no room: the flags of drivers without one)
    columns = columns.filter(c => c.key !== 'flag' || rows.some(r => r.flag));
    const text = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&[#\w]+;/g, '0');
    const grid = rows.map(r => columns.map(c => (c.key === 'gap' && !r.gap && r.pos === 1 ? 'Leader' : o.cell(r, c.key))));
    const widths = columns.map((c, i) => {
      const most = Math.max(...grid.map(g => Math.min(c.name ? LONG : 99, text(g[i]).length)), o.head ? c.head.length * 0.62 : 0);
      return c.key === 'pos'
        ? 2.1
        : c.key === 'flag'
          ? 1.7
          : c.key === 'car'
            ? 2
            : c.key.startsWith('dv_')
              ? DEVICE[c.key.slice(3)] || 5
              : c.key === 'tyres'
                ? 4.6
                : c.key === 'pace'
                  ? 6
                  : Math.max(1.6, most * (c.name ? 0.8 : 0.62) + (c.name ? 1.2 : 0.9));
    });
    const tracks = widths.map(w => `minmax(0,${w.toFixed(2)}fr)`).join(' '),
      em = widths.reduce((a, b) => a + b, 0);
    const line = (r: any, i: number) => {
      // any: a row of the board
      const bg = hex(r.bg) || '',
        lane = bg || hex(r.laneBg) || '',
        // (the roundel carries the car's colour: no stripe as well)
        stripe =
          !columns.some(c => c.key === 'car') && hex(r.laneBg) && ['top', 'side', 'right'].includes(r.laneColorStyle)
            ? ' aio-lb-' + r.laneColorStyle
            : '';
      const rc = String(r.rowCls || ''), // (a retired car; the ghost and pace car rows, which are not classified)
        kindOf = `${/\bout\b/.test(rc) ? ' aio-lb-out' : ''}${/\bspecial\b/.test(rc) ? ' aio-lb-special' : ''}`;
      return `<div class="aio-lbr${bg ? ' aio-lb-full' : ''}${stripe}${kindOf}"${Number.isInteger(r.lane) ? ` data-lap-lane="${r.lane}"` : ''} style="--lc:${lane || '#8f98a3'};${stripe ? `--ls:${hex(r.laneBg) || lane || '#8f98a3'};` : ''}--li:${hex(r.color) || (lane ? o.contrast(lane) : '#fff')}">${columns
        .map((c, k) => {
          const v = grid[i][k],
            kind =
              c.key === 'pos'
                ? `aio-lb-pos${r.pos === 1 ? ' aio-lb-p1' : ''}`
                : c.name
                  ? 'aio-lb-name'
                  : c.key === 'flag' || c.key === 'car'
                    ? 'aio-lb-' + c.key
                    : c.key.startsWith('dv_')
                      ? 'aio-lb-dv'
                      : 'aio-lb-v';
          return `<span class="${kind} lb-${c.key}${c.key === 'best' && r.fastest ? ' aio-lb-fast' : ''}${v === 'Leader' ? ' aio-lb-lead' : ''}">${c.name ? `<b${text(v).length > LONG ? ` style="font-size:${(LONG / text(v).length).toFixed(2)}em"` : ''}>${v}</b>` : v}</span>`;
        })
        .join('')}</div>`;
    };
    const head = o.head
      ? `<div class="aio-lbh">${columns.map(c => `<span${c.name ? ' class="aio-lb-name"' : ''}>${esc(c.head)}</span>`).join('')}</div>`
      : '';
    return `<div class="aio-box aio-auto" data-aio="leaderboard" data-cut="9,2,1"${own ? '' : ' data-notitle="1"'}><div class="aio-content aio-cells aio-lb" style="--rows:${rows.length + (head ? 0.55 : 0)};--em:${em.toFixed(1)};--tracks:${tracks}">${head}${rows.map(line).join('')}</div></div>`;
  }

  const record = (time: string, name: string, title: string) => {
    const setBy: Partial<Cell> & { html: string } = name.length > 10 ? twoLines(name) : { html: esc(name) };
    return pair(
      {
        a: { label: title, html: esc(time), cls: 'aio-hero' },
        b: name ? word(setBy.html, { label: 'Set by', cls: setBy.cls, n: setBy.n }) : null
      },
      1.9
    );
  };
  const raceLaps = (cur: number, total: number, label: string) =>
    box({
      cells: { a: { label, html: total ? of(cur, total) : String(cur), cls: 'aio-bare' } },
      plans: ['a', 'a', 'a', 'a'],
      cut: [9, 2, 1]
    });

  const api = {
    titled,
    button,
    banner,
    enduro,
    info,
    safetyTarget,
    heatList,
    nextHeat,
    damage,
    repair,
    failure,
    balance,
    pace,
    raceClass,
    stints,
    leaderboard,
    record,
    raceLaps
  };
  root.WidgetCards = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var WidgetCards: typeof WidgetCardsLib;
