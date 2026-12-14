// The results wall on the second screen.  Its settings are deliberately small:
// The Results Wall shown on the second screen after a race. The engine and the
// live Heat/Championship state remain the source of truth for every total.
const ResultsView = (() => {
  const Statistics = typeof module !== 'undefined' ? require!('./stats.js') : globalThis.Stats;
  const Rows = typeof module !== 'undefined' ? require!('./rows.js') : globalThis.Rows;
  const METRICS = [
    ['laps', 'Laps'],
    ['total', 'Total time driven'],
    ['gap', 'Gap to leader'],
    ['best', 'Best legal lap'],
    ['average', 'Average lap'],
    ['consistency', 'Consistency'],
    ['heatpoints', 'Heat points'],
    ['champpoints', 'Championship points'],
    ['penalties', 'Penalty points'],
    ['invalid', 'Invalid laps'],
    ['pit', 'Pit laps']
  ];
  const COMPARE_METRICS = METRICS.filter(([key]) => key !== 'gap');
  const KEYS = new Set(METRICS.map(x => x[0])),
    COMPARE_KEYS = new Set(COMPARE_METRICS.map(x => x[0]));
  const escText = (s: string | null | undefined) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const cleanKey = (v: unknown, d: string, keys = KEYS) => (keys.has(v as string) ? (v as string) : d); // (a stored value, kept only when it is one of the keys)
  const cleanFact = (v: string | undefined, d: string, optional?: boolean) => (optional && v === 'none' ? 'none' : cleanKey(v, d));
  const clean = (v: any) => {
    // any: parsed JSON, checked below (the setting as saved)
    const x = v && typeof v === 'object' ? v : {},
      summary = Array.isArray(x.summary) ? x.summary : [];
    // A finished race always has a podium. Keep old saved `winner` values harmless,
    // but do not let an outdated switch hide the classification's first place.
    return {
      summary: [
        cleanFact(summary[0], 'laps'),
        cleanFact(summary[1], 'best', true),
        cleanFact(summary[2], 'average', true),
        cleanFact(summary[3], 'consistency', true)
      ],
      comparison: x.comparison === 'none' ? 'none' : cleanKey(x.comparison, 'best', COMPARE_KEYS),
      // Only fields of five or more can replace cards with a reusable row design.
      // Older settings retain the existing card presentation.
      largeField: x.largeField === 'leaderboard' ? 'leaderboard' : 'cards',
      leaderboardDesign: typeof x.leaderboardDesign === 'string' ? x.leaderboardDesign : '',
      // (2.4.0) what the second screen shows after a race: the broadcast (raceover.js, as the race window) or this Results Wall. A Results Wall that was
      // saved before 2.4.0 (settings without the choice) stays; a new one starts with the broadcast.
      after: x.after === 'mine' || x.after === 'broadcast' ? x.after : Object.keys(x).length ? 'mine' : 'broadcast',
      winner: true
    };
  };
  const label = (k: string) => (METRICS.find(x => x[0] === k) || ['', k])[1];
  const average = (c: SF.Car) => {
    const a = RaceEngine.averageLaps(c);
    return a.length ? a.reduce((n: number, t: number) => n + t, 0) / a.length : null;
  }; // (pit laps are left out, as Help and Statistics say)
  const spread = (c: SF.Car) => Statistics.consistency(RaceEngine.averageLaps(c));
  const number = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
  const shortNumber = (v: string | number | null) => {
    const n = number(v);
    return n === null ? '–' : String(Math.round(n * 100) / 100);
  };
  const pointsFrom = (
    source: any, // any: the heat or championship points as the race keeps them (pts, or done: a list or a Map), read with checks
    c: { participant?: number; asTeam?: boolean; teamId?: string; driverId?: string; lane?: number },
    kind: string
  ) => {
    if (!source || typeof source !== 'object') return null;
    if (kind === 'championship') {
      const r = (Array.isArray(source.pts) ? source.pts : []).find(
        (x: number[]) => Array.isArray(x) && Number(x[0]) === Number(c.participant)
      );
      return r ? number(r[1]) : null;
    }
    const list = Array.isArray(source.done) ? source.done : source.done instanceof Map ? [...source.done] : [],
      id = c.asTeam ? c.teamId : c.driverId,
      r = list.find((x: (string | number)[]) => Array.isArray(x) && x[0] === id);
    return r ? number(r[1]) : null;
  };
  function value(
    eng: any, // any: the race engine, or a sample made from it
    c: any, // any: a car of the standings, or a heat's result row (resultStats)
    key: string,
    ctx: { heatPoints?: unknown; season?: unknown } = {},
    row: { gap?: unknown } | null = null
  ) {
    if (c.resultStats && Object.prototype.hasOwnProperty.call(c.resultStats, key)) return c.resultStats[key];
    if (key === 'laps') return eng.lapsOf(c);
    if (key === 'total') return typeof eng.timeOf === 'function' ? number(eng.timeOf(c)) : number(c.total);
    if (key === 'gap') return row && typeof row.gap === 'string' ? row.gap : null;
    if (key === 'best') return c.best === null || c.best === undefined ? null : c.best;
    if (key === 'average') return average(c);
    if (key === 'consistency') return spread(c);
    if (c.virtualRival && ['heatpoints', 'champpoints', 'penalties'].includes(key)) return null;
    if (key === 'heatpoints') return pointsFrom(ctx.heatPoints, c, 'heat');
    if (key === 'champpoints') return pointsFrom(ctx.season, c, 'championship');
    if (key === 'penalties') return c.points || 0;
    if (key === 'invalid') return new Set([...(c.invalid || []), ...(c.removed || [])]).size;
    if (key === 'pit') return (c.pitLaps || []).length;
    return null;
  }
  const timeMetric = (key: string) => ['total', 'best', 'average', 'consistency'].includes(key);
  const show = (key: string, v: string | number | null, row: { pos?: number } | null) =>
    key === 'gap'
      ? row && row.pos === 1
        ? 'Leader'
        : v || '–'
      : timeMetric(key)
        ? v === null || v === undefined
          ? '–'
          : RaceEngine.fmtTime(v)
        : shortNumber(v);
  const lowWins = (key: string) => ['total', 'best', 'average', 'consistency', 'penalties', 'invalid', 'pit'].includes(key);
  const avatar = (c: SF.Car) => {
    const own = typeof c.avatar === 'string' ? c.avatar : '',
      fallback =
        !own && typeof Avatars !== 'undefined' && Avatars && typeof Avatars.forLane === 'function' ? Avatars.forLane({}, c.lane) : '',
      src = own || fallback;
    return src
      ? `<span class="result-avatar"><img src="${escText(src)}" alt=""></span>`
      : `<span class="result-avatar result-avatar-letter">${escText((c.driverName || '?').trim().charAt(0).toUpperCase() || '?')}</span>`;
  };
  const position = (x: { car: SF.Car; pos: number }) => `<b class="result-place">${x.car.dq ? 'DQ' : x.pos}</b>`;
  // (SlotForge Grid, phase 4) the car: its roundel (number on its colour, a pattern from car 21); a valid colour of the layout, else the app's
  const CarsM: typeof CarsLib = typeof module !== 'undefined' ? require!('./cars.js') : globalThis.Cars;
  const HEX = /^#[0-9a-f]{3,8}$/i;
  const carColour = (layout: { laneColors?: { bg?: string }[] } | null | undefined, lane: number) => {
    const bg = (layout && layout.laneColors && layout.laneColors[lane] && layout.laneColors[lane].bg) || '';
    return HEX.test(bg) ? bg : ''; // (else the app's car colours: Cars.roundel)
  };
  const roundel = (c: SF.Car, layout: { laneColors?: { bg?: string }[] } | null | undefined) =>
    c && !c.aggregate && !c.virtualRival && CarsM && CarsM.isSlot(c.lane) ? CarsM.roundel(c.lane, carColour(layout, c.lane)) : '';
  // the line under the name: the slot car, and what the entry is when it is not a car of the race (a heat event, a virtual competitor)
  const kindText = (c: SF.Car) =>
    c.aggregate
      ? 'Heat event'
      : c.virtualRival
        ? c.comparisonOnly
          ? 'Virtual · comparison'
          : 'Virtual competitor'
        : c.joined
          ? `Joined lap ${c.joined.lap}` // (SlotForge Grid, Carrera: it hopped in)
          : '';
  // more than this many cards after the podium: compact rows in two columns instead (39 cars fit one screen)
  const MANY = 8;
  // One zero-inclusive numeric scale for the axis and every bar. Negative
  // competition points extend left of zero instead of disappearing.
  function comparisonScale(values: any) {
    // any: the values compared (only the finite numbers are drawn)
    const nums = values.filter(Number.isFinite),
      min = Math.min(0, ...nums),
      max = Math.max(0, ...nums);
    const hi = max === min ? min + 1 : max,
      span = hi - min;
    return {
      min,
      max: hi,
      zero: (-min / span) * 100,
      ticks: [min, min + span / 2, hi],
      bar: (v: number) => ({ left: ((Math.min(0, v) - min) / span) * 100, width: (Math.abs(v) / span) * 100 })
    };
  }
  const axisUnit = (key: string) =>
    timeMetric(key) ? 'Seconds' : key === 'laps' || key === 'invalid' || key === 'pit' ? 'Laps' : 'Points';
  const axisNumber = (key: string, value: number) => String(Number((timeMetric(key) ? value / 1000 : value).toFixed(6)));
  function html(eng: any, settings: any, o: any = {}) {
    // any: the race engine, or a sample made from it (its standings read with checks); any: the settings as saved (clean checks them); any: what the page passes (phase, heat, layout, rowDesigns ...)
    const MC = typeof module !== 'undefined' ? require!('./multiclass.js') : typeof MultiClass !== 'undefined' ? MultiClass : null;
    const eventRows = o.phase === 'finished' && eng.multiclass && o.heat?.resultRows;
    const opt = clean(settings),
      st = eventRows?.length
        ? eventRows.map((r: any) => ({ ...r, car: { ...r, laps: [], best: r.resultStats.best } })) // any: a heat's result row (resultStats), made into a row of the standings
        : eng.displayStandings
          ? eng.displayStandings()
          : eng.standings(),
      phase = o.phase === 'review' ? 'Provisional — director review in progress' : 'Final classification',
      ctx = { heatPoints: o.heatPoints, season: o.season };
    const rows = st.map((x: any) => ({
      // any: a row of the standings, or of a heat's results
      ...x,
      facts: opt.summary.map(k => (k === 'none' ? null : { key: k, value: value(eng, x.car, k, ctx, x) }))
    }));
    const winner = (x: any) =>
        // any: a row of the standings, with its facts
        Stats.isWinner({ sessionType: eng.type }, { pos: x.pos, dq: x.car.dq, retired: x.car.retired, laps: value(eng, x.car, 'laps') }),
      win = rows.find(winner);
    const card = (x: any) => {
      // any: a row of the standings, with its facts
      const c = x.car,
        lane = (o.layout && o.layout.laneColors && o.layout.laneColors[c.lane]) || {},
        colour = /^#[0-9a-f]{3,8}$/i.test(lane.bg || '') ? lane.bg : '#4c9aff',
        facts = x.facts.filter(Boolean),
        featured = facts[0] || { key: 'laps', value: value(eng, c, 'laps', ctx, x) };
      return `<article class="result-card${c.dq ? ' dq' : ''}" style="--lane-stripe:${escText(colour)}"><header class="result-cardhead"><span class="result-ident">${avatar(c)}${position(x)}</span><div><strong>${escText(c.driverName)}</strong>${MC ? MC.badge(x) : ''}<span>${roundel(c, o.layout)}${escText(c.carName || 'No car selected')}${kindText(c) ? ' · ' + kindText(c) : ''}</span></div></header><div class="result-summary"><div class="result-feature"><span>${escText(label(featured.key))}</span><strong>${escText(show(featured.key, featured.value, x))}</strong></div>${facts
        .slice(1)
        .map(
          (f: { key: string; value: string | number | null }) =>
            `<div><span>${escText(label(f.key))}</span><strong>${escText(show(f.key, f.value, x))}</strong></div>`
        ) // (a fact)
        .join(
          ''
        )}</div>${c.dq ? '<p class="result-state">Disqualified</p>' : c.retired ? '<p class="result-state">Did not finish</p>' : ''}</article>`;
    };
    const placeWord = (n: number) => (n === 1 ? 'Winner' : n === 2 ? 'Second place' : 'Third place');
    const podiumTone = (n: number) => (n === 1 ? 'gold' : n === 2 ? 'silver' : 'bronze');
    const spotlight = (x: any, n: number, featured: boolean) => {
      // any: a row of the standings, with its facts
      const c = x.car,
        lane = (o.layout && o.layout.laneColors && o.layout.laneColors[c.lane]) || {},
        colour = /^#[0-9a-f]{3,8}$/i.test(lane.bg || '') ? lane.bg : '#4c9aff',
        facts = x.facts.filter(Boolean),
        primary = facts[0] || { key: 'laps', value: value(eng, c, 'laps', ctx, x) },
        tone = podiumTone(n);
      return `<article class="results-spotlight results-spotlight-${tone}${featured ? ' results-spotlight-featured' : ''}" style="--lane-stripe:${escText(colour)}"><header class="results-spotlight-head"><span class="result-ident">${avatar(c)}${position(x)}</span><div><p>${placeWord(n)}</p><h2>${escText(c.driverName)}</h2>${MC ? MC.badge(x) : ''}<span>${roundel(c, o.layout)}${escText(c.carName || 'No car selected')}${kindText(c) ? ' · ' + kindText(c) : ''}</span></div></header><div class="results-spotlight-summary"><div class="result-feature"><span>${escText(label(primary.key))}</span><strong>${escText(show(primary.key, primary.value, x))}</strong></div>${facts
        .slice(1)
        .map(
          (f: { key: string; value: string | number | null }) =>
            `<div><span>${escText(label(f.key))}</span><strong>${escText(show(f.key, f.value, x))}</strong></div>`
        ) // (a fact)
        .join(
          ''
        )}</div>${c.dq ? '<p class="result-state">Disqualified</p>' : c.retired ? '<p class="result-state">Did not finish</p>' : ''}</article>`;
    };
    const designs = Array.isArray(o.rowDesigns) ? o.rowDesigns : o.shared && Array.isArray(o.shared.rowDesigns) ? o.shared.rowDesigns : [];
    const rowDesign = opt.leaderboardDesign && designs.find((x: SF.RowDesign | null) => x && x.id === opt.leaderboardDesign);
    // A missing/deleted design must never leave a finished race without results.
    const listMode = rows.length > 4 && opt.largeField === 'leaderboard' && !!rowDesign && !!o.shared;
    const podium = listMode
      ? win
        ? [win]
        : []
      : win
        ? [win, ...rows.filter((x: any) => x !== win && !x.car.comparisonOnly && !x.car.dq && !x.car.retired).slice(0, 2)] // any: a row of the standings, with its facts
        : [];
    const podiumHtml = podium.length
      ? `<section class="results-podium results-podium-${podium.length}">${podium.map((x, i) => spotlight(x, i + 1, i === 0)).join('')}</section>`
      : '';
    const classification = listMode
      ? `<section class="results-classification"><header><div><span>Full classification</span><strong>${escText(rowDesign.name || 'Leaderboard rows')}</strong></div><em>All ${rows.length} results</em></header>${Rows.html(rowDesign, eventRows ? { ...o.shared, season: null, past: null } : o.shared, undefined, { components: o.components, ...(eventRows ? { countOver: 'all' } : {}) })}</section>`
      : '';
    const cards = listMode ? [] : podium.length ? rows.filter((x: any) => !podium.includes(x)) : rows, // any: a row of the standings, with its facts
      compare =
        opt.comparison === 'none'
          ? []
          : rows.map((x: any) => ({ x, value: value(eng, x.car, opt.comparison, ctx, x) })).filter((x: any) => Number.isFinite(x.value)), // any: a row of the standings; any: a row with its value to compare
      nums = compare.map((x: any) => x.value), // any: a row with its value to compare
      lower = lowWins(opt.comparison),
      scale = comparisonScale(nums);
    const chart = compare.length
      ? `<section class="results-chart"><header><div><span>Race comparison</span><strong>${escText(label(opt.comparison))}</strong></div><em>${lower ? 'Lower is better' : 'Higher is better'} · Bars start at zero</em></header><div class="results-chart-axis" aria-label="${escText(axisUnit(opt.comparison))}, ${axisNumber(opt.comparison, scale.min)} to ${axisNumber(opt.comparison, scale.max)}"><span>${axisUnit(opt.comparison)}</span><div class="results-chart-ticks">${scale.ticks.map(n => `<span>${axisNumber(opt.comparison, n)}</span>`).join('')}</div></div><div class="results-chart-bars">${compare
          .map(({ x, value: v }: any) => {
            // any: a row with its value to compare
            const lane = (o.layout && o.layout.laneColors && o.layout.laneColors[x.car.lane]) || {},
              colour = /^#[0-9a-f]{3,8}$/i.test(lane.bg || '') ? lane.bg : '#4c9aff';
            return `<div class="results-chart-row"><span>${escText(x.car.driverName)}</span><i style="--chart-zero:${scale.zero}%"><b style="width:${scale.bar(v).width}%;margin-left:${scale.bar(v).left}%;background:${escText(colour)}"></b></i><strong>${escText(show(opt.comparison, v, x))}</strong></div>`;
          })
          .join('')}</div></section>`
      : '';
    // (SlotForge Grid) a big field: after the podium a compact row for every car, in two columns (the first half left)
    const row = (x: any) => {
      // any: a row of the standings, with its facts
      const c = x.car,
        facts = x.facts.filter(Boolean),
        featured = facts[0] || { key: 'laps', value: value(eng, c, 'laps', ctx, x) };
      return `<article class="result-row${c.dq ? ' dq' : ''}">${position(x)}${roundel(c, o.layout) || '<span></span>'}<div class="result-rowname"><strong>${escText(c.driverName)}</strong>${MC ? MC.badge(x) : ''}<span>${escText([c.carName, kindText(c), c.dq ? 'Disqualified' : c.retired ? 'Did not finish' : ''].filter(Boolean).join(' · '))}</span></div>${[
        featured,
        ...facts.slice(1, 3)
      ]
        .map(
          (f: { key: string; value: string | number | null }) =>
            `<div class="result-rowfact"><span>${escText(label(f.key))}</span><strong>${escText(show(f.key, f.value, x))}</strong></div>`
        )
        .join('')}</article>`;
    };
    const many = cards.length > MANY;
    const countClass = many ? ' results-many' : cards.length ? ` results-count-${Math.min(cards.length, 8)}` : ' results-count-0',
      compareNote = opt.comparison === 'none' ? 'Comparison chart off' : `Comparing ${label(opt.comparison).toLowerCase()}`;
    const classRows = o.phase === 'finished' && o.heat?.classRows?.length ? o.heat.classRows : eng.classStandings?.() || [];
    return `<section class="results-wall"><header class="results-head"><div><p class="eyebrow">${escText(phase)}</p><h2>Race results</h2><p class="muted">${escText(o.title || '')}</p></div><div class="results-compare-note">${escText(compareNote)}</div></header><div class="results-stage">${podiumHtml}${MC && eng.classStandings ? MC.resultsHtml(classRows, eng.multiclass, true) : ''}${classification}<div class="results-grid${countClass}"${many ? ` style="--rows:${Math.ceil(cards.length / 2)}"` : ''}>${cards.map(many ? row : card).join('') || ''}</div>${chart || (rows.length ? '<p class="results-chart-off">Choose a comparison chart in Customization › Race Results.</p>' : '<p class="muted">No results yet.</p>')}</div></section>`;
  }
  const api = { comparisonScale, METRICS, COMPARE_METRICS, clean, label, value, html };
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})();
