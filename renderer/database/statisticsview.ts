// database: Statistics (2.5.5, SlotForgeRestyle.md "Statistics"): Drivers, Cars and Tracks, each a picker (the club at a glance, a search, the order, a card
// for each) that opens a page: a driver's page (the Record Book's, renderer/database/recordbookview.js rbDriverPage), a car's and a track's. The figures are
// worked out by renderer/clubstats.js from the races the Record Book reads (rbLoad) and the saved laps. Time Token Sessions are not counted (Token Records).
// (part of renderer/database.js: loaded just before it by index.html; the parts share the page's global scope)
const stView: {
  kind: 'drivers' | 'cars' | 'tracks';
  id: string | null;
  tab: string;
  q: string;
  sort: string;
  from: string | null;
  /** (2.6.1) the pages a link was followed from (a car's driver, a track's car…), for Back */
  trail: { kind: 'drivers' | 'cars' | 'tracks'; id: string; tab: string }[];
  /** (SlotForge Grid, device statistics) the drivers' controller figures per 100 laps ('p100') or as totals ('tot') */
  per: string;
} = { kind: 'drivers', id: null, tab: 'overview', q: '', sort: '', from: null, trail: [], per: 'p100' };
// the saved laps, read once and kept while nothing is written (as the Record Book keeps its races)
let stLapCache: { epoch: unknown; laps: SF.LapFields[] } | null = null;
async function stLaps() {
  const epoch = api.writeEpoch ? api.writeEpoch() : null;
  if (epoch !== null && stLapCache && stLapCache.epoch === epoch) return stLapCache.laps;
  const laps = ((await api.list('laps')) || []) as SF.LapFields[];
  if (epoch !== null && api.writeEpoch!() === epoch) stLapCache = { epoch, laps };
  return laps;
}
const ST_SORTS: Record<string, [string, string][]> = {
  drivers: [
    ['wins', 'Wins'],
    ['races', 'Races'],
    ['best', 'Best lap'],
    ['name', 'A–Z']
  ],
  cars: [
    ['races', 'Races'],
    ['wins', 'Wins'],
    ['best', 'Best lap'],
    ['distance', 'Distance']
  ],
  tracks: [
    ['races', 'Races'],
    ['record', 'Record'],
    ['name', 'A–Z']
  ]
};
const stIcon = (d: string, s = 14) =>
  `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ST_ICON = {
  flag: stIcon('<path d="M5 21V4h11l-2 4 2 4H5"/>'),
  star: stIcon('<path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z"/>'),
  trophy: stIcon('<path d="M8 4h8v5a4 4 0 0 1-8 0zM5 5h3v3a3 3 0 0 1-3-3zM19 5h-3v3a3 3 0 0 0 3-3zM12 13v4M8 20h8"/>'),
  clock: stIcon('<circle cx="12" cy="13" r="7"/><path d="M12 9v4l3 2M10 3h4"/>'),
  wrench: stIcon('<path d="M14 6a4 4 0 0 0 5 5L11 19a2.1 2.1 0 0 1-3-3z"/>'),
  search: stIcon('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 15),
  back: stIcon('<path d="m15 6-6 6 6 6"/>', 16)
};

async function renderStatistics(box: HTMLElement) {
  manager = null;
  rbWatchPictures(box);
  const run = ++subRun;
  box.onclick = box.onchange = box.oninput = box.onkeydown = null;
  box.innerHTML = '<p role="status" aria-live="polite">Working out the statistics…</p>';
  let data, laps: SF.LapFields[], garage: SF.HomeReferenceGroup;
  try {
    [data, laps, garage] = await Promise.all([
      rbLoad(),
      stLaps(),
      readReferenceSet('slotcars').catch(() => ({ items: [], revision: null }) as SF.HomeReferenceGroup)
    ]);
  } catch (error: unknown) {
    if (run !== subRun) return;
    box.innerHTML = `<p role="alert">Could not work out the statistics: ${esc((error as Error).message)}</p><button class="btn" data-st-retry>Try again</button>`;
    box.querySelector('[data-st-retry]')!.addEventListener('click', () => renderStatistics(box));
    return;
  }
  if (run !== subRun) return;
  const { sessions, tracks, drivers, records, personal, refs } = data,
    cars = (garage.items || []) as SF.Slotcar[],
    helmet = rbHelmet(drivers),
    nameOfDriver = (id: string | undefined) => rbName(drivers, id) || rbName(refs.drivers, id) || 'Unknown',
    trackOf = (id: string | undefined) => tracks.find((t: SF.Track) => t.id === id) || null,
    trackName = (id: string | undefined) => (trackOf(id) || {}).name || rbName(refs.tracks, id) || 'Track',
    carRec = (id: string | undefined) => cars.find(c => c.id === id) || refs.slotcars.find((c: SF.Slotcar) => c.id === id) || null,
    carName = (id: string | undefined) => (carRec(id) ? titleOf('slotcars', carRec(id)) : 'Car');
  // the metres of a lap: the length of its lane (Speed), else of the track
  const lenOf = (t: string, lane: number | null) => {
    const tr = trackOf(t);
    if (!tr) return null;
    return lane === null ? (Number(tr.length) > 0 ? Number(tr.length) : null) : Speed.laneLength(tr, lane);
  };
  const unit = Speed.distUnitOf(state.settings),
    dist = (m: number) => (m > 0 ? Distance.text(m, unit) : '—'),
    lap = (ms: unknown) => RecordBook.lap(ms) || '—',
    day = (d: unknown) => RecordBook.day(String(d || '')),
    dayY = (d: unknown) => {
      const t = Date.parse(String(d || ''));
      return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    },
    plural = (n: number, a: string, b: string) => `${n} ${n === 1 ? a : b}`,
    pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) + '%' : '—');
  const carColours = (id: string | undefined) => {
    const r = carRec(id);
    if (!r || typeof Garage === 'undefined') return ['#8a93a0', '#22262c'];
    // (as the Slotcars list draws it: its own colour, else the colours of its Garage look)
    return Garage.carColors(r, r.colour ? [r.colour] : (typeof GarageLooks !== 'undefined' && GarageLooks.of(r.id).colors) || []);
  };
  const carPic = (id: string | undefined, cls = '') => {
    const r = carRec(id);
    return `<span class="st-pic${cls}"${r && cars.includes(r) ? ` data-dp-pic="${esc(id)}"` : ''} style="--cc:${esc(carColours(id)[0])}">${
      r && typeof Garage !== 'undefined' ? Garage.carSvg(carColours(id), Garage.numberOf(r, titleOf('slotcars', r)), r.id) : ''
    }</span>`;
  };
  const trackPic = (id: string | undefined) =>
    `<span class="st-trk" aria-hidden="true">${typeof Garage !== 'undefined' ? Garage.trackSvg((trackOf(id) || {}).lanes || 4) : ''}</span>`;
  const pos = (p: number) => (p >= 1 && p <= 3 ? `<span class="rb-pos p${p}">${p}</span>` : p > 0 ? String(p) : '—');
  const head = (k: string, sub = '') => `<div class="st-sech"><b>${k}</b>${sub ? ` <span>${sub}</span>` : ''}</div>`;
  const tile = (k: string, v: string | number, sub: string, cls = '') =>
    `<div class="st-tile${cls ? ' ' + cls : ''}"><div class="k">${k}</div><div class="v">${v}</div><div class="sub">${sub}</div></div>`;
  const statsOpts = { records, lenOf };
  if (!sessions.length) {
    box.innerHTML = `<div class="rr-empty"><span class="rr-emptyico" aria-hidden="true">${Icons.svg('flag', { size: 26, stroke: 1.6 })}</span><h3>No races yet</h3><p class="muted">The statistics of the drivers, the cars and the tracks fill in as races are saved. Run a race from the Home page.</p></div>`;
    return;
  }

  // ---------------------------------------------------------------- the pickers
  const club = ClubStats.club(sessions, laps, { lenOf });
  const clubStrip = () =>
    `<section class="st-club">${head('The club', `everything raced since ${esc(dayY(club.since))} · Time Token Sessions keep their own records`)}<div class="st-tiles six">
      ${tile('Races', club.races, 'races, heats and practice')}${tile('Laps', club.laps, 'every lap that counts')}${tile('Distance', esc(dist(club.metres)), 'driven by all cars')}
      ${club.topDriver ? tile('Most wins', esc(nameOfDriver(club.topDriver[0])), plural(club.topDriver[1], 'win', 'wins'), 'name gold') : tile('Most wins', '—', 'no race won yet', 'name')}
      ${club.topCar ? tile('Most raced car', esc(carName(club.topCar[0])), plural(club.topCar[1], 'race', 'races'), 'name') : ''}
      ${club.topTrack ? tile('Busiest track', esc(trackName(club.topTrack[0])), plural(club.topTrack[1], 'race', 'races'), 'name') : ''}</div></section>`;
  const tabsBar = () =>
    `<div class="st-gear" role="tablist" aria-label="Statistics of">${(
      [
        ['drivers', 'Drivers', drivers.length],
        ['cars', 'Cars', cars.length],
        ['tracks', 'Tracks', tracks.length]
      ] as [string, string, number][]
    )
      .map(
        ([k, t, n]) =>
          `<button type="button" role="tab" aria-selected="${k === stView.kind}" class="${k === stView.kind ? 'on' : ''}" data-st-kind="${k}">${t} <i>${n}</i></button>`
      )
      .join('')}</div>`;
  const sortOf = () => (ST_SORTS[stView.kind].some(s => s[0] === stView.sort) ? stView.sort : ST_SORTS[stView.kind][0][0]);
  const filterBar = (ph: string) =>
    `<div class="st-bar"><label class="st-search">${ST_ICON.search}<input type="search" data-st-q placeholder="${ph}" value="${esc(stView.q)}" aria-label="${ph}"></label><span class="st-sort">Sort by <span class="st-gear sm" role="group" aria-label="Sort by">${ST_SORTS[
      stView.kind
    ]
      .map(
        ([k, t]) =>
          `<button type="button" class="${k === sortOf() ? 'on' : ''}" aria-pressed="${k === sortOf()}" data-st-sort="${k}">${t}</button>`
      )
      .join('')}</span></span></div>`;
  const match = (name: string) => !stView.q.trim() || name.toLowerCase().includes(stView.q.trim().toLowerCase());
  function driverCards() {
    const list = drivers
      .map((d: SF.Driver) => ({ d, x: RecordBook.driver(sessions, d.id) }))
      .filter(({ d }: { d: SF.Driver }) => match(String(d.name || '')));
    const by: Record<string, (a: (typeof list)[number], b: (typeof list)[number]) => number> = {
      wins: (a, b) => b.x.wins - a.x.wins || b.x.races - a.x.races,
      races: (a, b) => b.x.races - a.x.races || b.x.wins - a.x.wins,
      best: (a, b) => (a.x.best || 1e12) - (b.x.best || 1e12),
      name: (a, b) => String(a.d.name).localeCompare(String(b.d.name))
    };
    return list
      .sort(by[sortOf()])
      .map(
        ({ d, x }: (typeof list)[number]) =>
          `<button type="button" class="st-card" data-st-open="${esc(d.id)}" style="--c:${esc(Garage.driverColor(d))}"><span class="top">${helmet(d.id)}<span><span class="h">${esc(d.name)}</span><span class="p">${
            x.races ? `${plural(x.races, 'race', 'races')} · last ${esc(day(x.last))}` : 'No races yet'
          }</span></span></span><span class="st-mini"><span><i>Wins</i><b>${x.wins}</b></span><span><i>Podiums</i><b>${x.podiums}</b></span><span><i>Best lap</i><b class="lap">${esc(
            lap(x.best)
          )}</b></span></span><span class="st-form"><i>Form</i>${
            x.form.length
              ? x.form
                  .slice(0, 6)
                  .reverse()
                  .map((p: string | number) => `<span class="fp p${esc(p)}">${esc(p)}</span>`)
                  .join('')
              : '<span class="muted">—</span>'
          }</span></button>`
      )
      .join('');
  }
  function carCards() {
    const list = cars.map(c => ({ c, x: ClubStats.car(sessions, laps, c.id, statsOpts) })).filter(({ c }) => match(titleOf('slotcars', c)));
    const by: Record<string, (a: (typeof list)[number], b: (typeof list)[number]) => number> = {
      races: (a, b) => b.x.races - a.x.races || b.x.wins - a.x.wins,
      wins: (a, b) => b.x.wins - a.x.wins || b.x.races - a.x.races,
      best: (a, b) => (a.x.best ? a.x.best.time : 1e12) - (b.x.best ? b.x.best.time : 1e12),
      distance: (a, b) => b.x.metres - a.x.metres
    };
    return list
      .sort(by[sortOf()])
      .map(
        ({ c, x }) =>
          `<button type="button" class="st-card" data-st-open="${esc(c.id)}" style="--c:${esc(carColours(c.id)[0])}"><span class="top">${carPic(c.id)}<span><span class="h">${esc(c.model || titleOf('slotcars', c))}</span><span class="p">${esc(
            [c.brand, c.scale].filter(Boolean).join(' · ')
          )}</span></span></span><span class="st-mini"><span><i>Races</i><b>${x.races}</b></span><span><i>Wins</i><b>${x.wins}</b></span><span><i>Best lap</i><b class="lap">${esc(
            lap(x.best && x.best.time)
          )}</b></span><span><i>Driven</i><b>${esc(dist(x.metres))}</b></span></span><span class="st-cfoot">${
            x.races ? `${plural(x.drivers.length, 'driver', 'drivers')} · last raced ${esc(day(x.last && x.last.date))}` : 'Not raced yet'
          }</span></button>`
      )
      .join('');
  }
  function trackCards() {
    const list = tracks
      .map((t: SF.Track) => ({ t, x: ClubStats.track(sessions, laps, t, statsOpts) }))
      .filter(({ t }: { t: SF.Track }) => match(String(t.name || '')));
    const by: Record<string, (a: (typeof list)[number], b: (typeof list)[number]) => number> = {
      races: (a, b) => b.x.races - a.x.races,
      record: (a, b) => (a.x.record ? a.x.record.time : 1e12) - (b.x.record ? b.x.record.time : 1e12),
      name: (a, b) => String(a.t.name).localeCompare(String(b.t.name))
    };
    return list
      .sort(by[sortOf()])
      .map(({ t, x }: (typeof list)[number]) => {
        const rec = x.record;
        return `<button type="button" class="st-card trk" data-st-open="${esc(t.id)}"><span class="top">${trackPic(t.id)}<span><span class="h">${esc(t.name)}</span><span class="p">${plural(
          Number(t.lanes) || 0,
          'lane',
          'lanes'
        )}${Number(t.length) > 0 ? ` · ${esc(dist(Number(t.length)))} a lap` : ''}</span></span></span><span class="st-mini"><span><i>Races</i><b>${x.races}</b></span><span><i>Laps</i><b>${x.laps}</b></span><span><i>Record</i><b class="gold">${esc(
          lap(rec && rec.time)
        )}</b></span></span><span class="st-cfoot">${
          rec
            ? `${helmet(rec.driverId)}<span>Record by <b>${esc(nameOfDriver(rec.driverId))}</b> · ${esc(carName(rec.carId))} · ${esc(day(rec.date || ''))}</span>`
            : 'No record yet'
        }</span></button>`;
      })
      .join('');
  }
  // (SlotForge Grid, device-statistics preview §2) the drivers' figures from the oXigen controllers: deslots, trigger, lane changes
  const controllers = () =>
    typeof DeviceStats === 'undefined'
      ? ''
      : DeviceStats.driverTableHtml(
          drivers.map((d: SF.Driver) => ({
            who: `<span class="ds-who">${helmet(d.id)}<button type="button" class="rb-link" data-st-open="${esc(d.id)}"><b>${esc(d.name)}</b></button></span>`,
            f: DeviceStats.driver(sessions, d.id)
          })),
          stView.per
        );
  function picker() {
    const cards = stView.kind === 'cars' ? carCards() : stView.kind === 'tracks' ? trackCards() : driverCards();
    const ph = stView.kind === 'cars' ? 'Find a car' : stView.kind === 'tracks' ? 'Find a track' : 'Find a driver';
    box.innerHTML = `<div class="st">${tabsBar()}${clubStrip()}${stView.kind === 'drivers' ? controllers() : ''}${filterBar(ph)}<div class="st-grid" data-st-grid>${cards || `<p class="muted">Nothing matches “${esc(stView.q)}”.</p>`}</div></div>`;
    rbDriverPics(box, garage.revision);
  }

  // ---------------------------------------------------------------- the charts
  function formChart(places: number[], colour: string) {
    if (!places.length) return '<p class="muted">No finishing place yet.</p>';
    const W = 560,
      H = 170,
      pad = 22,
      max = Math.max(4, ...places),
      x = (i: number) => pad + (places.length > 1 ? (i * (W - 2 * pad)) / (places.length - 1) : (W - 2 * pad) / 2),
      y = (p: number) => pad + ((p - 1) * (H - 2 * pad)) / (max - 1);
    const grid = Array.from(
      { length: max },
      (_, i) =>
        `<line x1="${pad}" x2="${W - pad}" y1="${y(i + 1)}" y2="${y(i + 1)}" class="g"/><text x="4" y="${y(i + 1) + 4}">${i + 1}</text>`
    ).join('');
    return `<svg class="st-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Finishing places, oldest first: ${places.join(', ')}">${grid}<polyline points="${places
      .map((p, i) => `${x(i)},${y(p)}`)
      .join(' ')}" fill="none" stroke="${esc(colour)}" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>${places
      .map((p, i) => `<circle cx="${x(i)}" cy="${y(p)}" r="${p === 1 ? 6 : 4.5}" fill="${p === 1 ? '#f2b33d' : esc(colour)}" class="dot"/>`)
      .join('')}</svg>`;
  }
  function recordChart(history: SF.LapFields[], all: SF.LapFields[]) {
    if (!all.length) return '<p class="muted">No laps here yet.</p>';
    const W = 560,
      H = 190,
      pad = 26,
      t0 = Date.parse(all[0].date || '') || 0,
      t1 = Date.parse(all[all.length - 1].date || '') || t0,
      // (a loop: Math.min(...times) throws on a track with more than about 120,000 laps)
      fastest = all.reduce((m, l) => (l.time < m ? l.time : m), Infinity),
      slowest = all.reduce((m, l) => (l.time > m ? l.time : m), -Infinity),
      lo = fastest * 0.98,
      hi = Math.min(slowest, fastest * 1.35),
      x = (d: string | undefined) => pad + (((Date.parse(d || '') || t0) - t0) / Math.max(1, t1 - t0)) * (W - 2 * pad),
      y = (t: number) => pad + ((Math.min(t, hi) - lo) / Math.max(1, hi - lo)) * (H - 2 * pad);
    let path = '';
    history.forEach((l, i) => (path += i ? ` H${x(l.date)} V${y(l.time)}` : `M${x(l.date)},${y(l.time)}`));
    path += ` H${W - pad}`;
    return `<svg class="st-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="The track record as it fell">${all
      .map(l => `<circle cx="${x(l.date)}" cy="${y(l.time)}" r="2.4" class="lapdot"/>`)
      .join('')}<path d="${path}" class="recline" vector-effect="non-scaling-stroke"/>${history
      .map(
        (l, i) =>
          `<circle cx="${x(l.date)}" cy="${y(l.time)}" r="${i === history.length - 1 ? 6 : 4}" class="rec${i === history.length - 1 ? ' now' : ''}"/>`
      )
      .join(
        ''
      )}<text x="${pad}" y="${H - 4}">${esc(day(all[0].date))}</text><text x="${W - pad}" y="${H - 4}" text-anchor="end">${esc(day(all[all.length - 1].date))}</text></svg>`;
  }
  const hl = (icon: string, a: string, b: string, v: string | number) =>
    `<div class="st-hl"><span class="ic">${icon}</span><span><b>${a}</b><small>${b}</small></span><span class="hv">${v}</span></div>`;
  // every race: the date, the race and its track, the driver and car, the place and the best lap (a race opens in place)
  const racesList = (rows: { s: SF.Session; x: SF.Standing }[], show: 'driver' | 'car' | 'both') =>
    rows.length
      ? `<table class="st-tab races"><thead><tr><th>Date</th><th>Race</th><th>Track</th>${show !== 'car' ? '<th>Driver</th>' : ''}${show !== 'driver' ? '<th>Car</th>' : ''}<th>Car no.</th><th>Place</th><th>Best lap</th></tr></thead><tbody>${rows
          .map(
            ({ s, x }) =>
              `<tr><td class="m">${esc(day(s.date))}</td><td><button type="button" class="rb-link" data-st-race="${esc(s.id)}">${esc(s.setupName || s.name || 'Race')}</button></td><td>${esc(trackName(s.trackId))}</td>${
                show !== 'car' ? `<td>${helmet(x.driverId)}${esc(nameOfDriver(x.driverId))}</td>` : ''
              }${show !== 'driver' ? `<td>${esc(carName(x.carId))}</td>` : ''}<td class="m">${Number.isInteger(x.lane) ? (x.lane as number) + 1 : '—'}</td><td>${
                ClubStats.RACING.includes(String(s.sessionType))
                  ? pos(x.dq ? 0 : Number(x.pos) || 0)
                  : '<span class="muted">practice</span>'
              }</td><td class="m lap">${esc(lap(x.best))}</td></tr>`
          )
          .join('')}</tbody></table>`
      : '<p class="muted">No races yet.</p>';
  const tabRow = (tabs: [string, string, number | null][], colour: string) =>
    `<div class="st-tabs" style="--dc:${esc(colour)}" role="tablist">${tabs
      .map(
        ([k, t, n]) =>
          `<button type="button" role="tab" aria-selected="${stView.tab === k}" class="${stView.tab === k ? 'on' : ''}" data-st-tab="${k}">${t}${n === null ? '' : ` <i>${n}</i>`}</button>`
      )
      .join('')}</div>`;
  // (what Back goes to: the page a link was followed from, the Record Book, or the list)
  const backText = (list: string) => (stView.trail.length ? 'Back' : stView.from === 'results' ? 'Record book' : list);
  const backBar = (label: string) =>
    `<div class="rb-back"><button type="button" class="btn ghost" data-st-back>${ST_ICON.back}${esc(label)}</button></div>`;

  // ---------------------------------------------------------------- a car
  // (SlotForge Grid, device-statistics preview §1 A) a car's deslots (seen by the device, estimated from slow laps), trigger and lane changes
  const controllersOf = (id: string) =>
    typeof DeviceStats === 'undefined' ? '' : DeviceStats.sectionHtml(DeviceStats.car(sessions, id, { laps, trackOf }));
  function carPage(id: string) {
    const c = carRec(id) || ({ id } as SF.Slotcar),
      x = ClubStats.car(sessions, laps, id, statsOpts),
      col = carColours(id)[0],
      svc = CarStats.details(c, laps, sessions, tracks),
      since = svc && svc.mileageSince ? Number(svc.mileageSince.distance) || 0 : 0;
    const hero = `<div class="st-hero" style="--dc:${esc(col)}">${carPic(id, ' big')}<div class="w"><div class="kick">Slotcar · statistics</div><h2>${esc(c.model || carName(id))}</h2><p>${esc(
      [c.brand, c.scale].filter(Boolean).join(' · ')
    )}${x.first ? ` · first raced ${esc(day(x.first.date))} · last raced ${esc(day(x.last && x.last.date))}` : ''} · ${plural(x.drivers.length, 'driver', 'drivers')} · ${plural(
      x.tracks.length,
      'track',
      'tracks'
    )}</p></div>${carRec(id) ? '<button type="button" class="btn" data-st-in="slotcars">Open in Slotcars</button>' : ''}</div>`;
    const tabs = tabRow(
      [
        ['overview', 'Overview', null],
        ['drivers', 'Drivers', x.drivers.length],
        ['tracks', 'Tracks', x.tracks.length],
        ['races', 'Every race', x.races]
      ],
      col
    );
    const winner = x.drivers.slice().sort((a, b) => b.wins - a.wins)[0];
    const tiles = `<div class="st-tiles seven">${tile('Races', x.races, plural(x.drivers.length, 'driver', 'drivers'))}${tile('Wins', x.wins, `${pct(x.wins, x.racing)} of races`)}${tile(
      'Podiums',
      x.podiums,
      `${pct(x.podiums, x.racing)} of races`
    )}${tile('Average place', x.avgPlace ? x.avgPlace.toFixed(1) : '—', `in ${plural(x.form.length, 'race', 'races')}`)}${tile('Laps', x.laps, esc(dist(x.metres)))}${tile(
      'Best lap',
      esc(lap(x.best && x.best.time)),
      x.best ? `${esc(trackName(x.best.trackId))} · ${esc(nameOfDriver(x.best.driverId))}` : 'no lap yet',
      'lap'
    )}${tile('Since service', esc(dist(since)), 'Reset in the Garage', 'svc')}</div>`;
    const highlights = `<section class="st-box">${head('Highlights')}${
      x.first
        ? hl(
            ST_ICON.flag,
            'First race',
            `${esc(x.first.setupName || 'Race')} · ${esc(trackName(x.first.trackId))}`,
            esc(dayY(x.first.date))
          )
        : ''
    }${x.firstWin ? hl(ST_ICON.star, 'First win', esc(nameOfDriver(x.firstWin.x.driverId)), esc(dayY(x.firstWin.s.date))) : ''}${
      winner && winner.wins ? hl(ST_ICON.trophy, 'Most wins in it', esc(nameOfDriver(winner.driverId)), winner.wins) : ''
    }${hl(ST_ICON.clock, 'Track records held', x.recordsHeld.map(t => esc(trackName(t))).join(', ') || 'none yet', x.recordsHeld.length)}${hl(
      ST_ICON.wrench,
      'Driven since its last service',
      'the Garage resets this',
      esc(dist(since))
    )}</section>`;
    const form = `<section class="st-box">${head('Form', 'finishing place, every race, oldest on the left')}${formChart(x.form, col)}</section>`;
    const drv = `<section class="st-box">${head('Drivers', 'who raced it, and how they did')}${
      x.drivers.length
        ? `<table class="st-tab"><thead><tr><th>Driver</th><th>Races</th><th>Wins</th><th>Avg</th><th>Best lap</th><th>Share</th></tr></thead><tbody>${x.drivers
            .map(
              d =>
                `<tr><td>${helmet(d.driverId)}<button type="button" class="rb-link" data-st-driver="${esc(d.driverId)}"><b>${esc(nameOfDriver(d.driverId))}</b></button></td><td>${d.races}</td><td>${d.wins}</td><td class="m">${
                  d.places.length ? (d.places.reduce((a, b) => a + b, 0) / d.places.length).toFixed(1) : '—'
                }</td><td class="m lap">${esc(lap(d.best))}</td><td><span class="st-share" style="--p:${(d.races / Math.max(1, x.races)) * 100}%;--c:${esc(col)}"></span></td></tr>`
            )
            .join('')}</tbody></table>`
        : '<p class="muted">Not raced yet.</p>'
    }</section>`;
    const trk = `<section class="st-box">${head('Tracks', 'its best lap and the record')}${
      x.tracks.length
        ? `<table class="st-tab"><thead><tr><th>Track</th><th>Races</th><th>Wins</th><th>Best lap</th><th>To record</th></tr></thead><tbody>${x.tracks
            .map(
              t =>
                `<tr><td><button type="button" class="rb-link" data-st-track="${esc(t.trackId)}"><b>${esc(trackName(t.trackId))}</b></button></td><td>${t.races}</td><td>${t.wins}</td><td class="m lap">${esc(
                  lap(t.best)
                )}</td><td class="m${t.holds ? ' gold' : ''}">${t.holds ? 'record' : t.record && t.best ? '+' + ((t.best - t.record) / 1000).toFixed(3) : '—'}</td></tr>`
            )
            .join('')}</tbody></table>`
        : '<p class="muted">Not raced yet.</p>'
    }</section>`;
    const body =
      stView.tab === 'drivers'
        ? drv
        : stView.tab === 'tracks'
          ? trk
          : stView.tab === 'races'
            ? `<section class="st-box">${head('Every race', 'newest first')}${racesList(x.rows, 'driver')}</section>`
            : tiles + controllersOf(id) + `<div class="st-two">${form}${highlights}</div><div class="st-two">${drv}${trk}</div>`;
    box.innerHTML = `<div class="st">${backBar(backText('Statistics · Cars'))}${hero}${tabs}${body}</div>`;
    rbDriverPics(box, garage.revision);
  }

  // ---------------------------------------------------------------- a track
  function trackPage(id: string) {
    const t = trackOf(id) || ({ id, name: trackName(id), lanes: 4 } as SF.Track),
      x = ClubStats.track(sessions, laps, t, statsOpts),
      col = '#4c9aff',
      rec = x.record;
    const hero = `<div class="st-hero trk" style="--dc:${col}">${trackPic(id)}<div class="w"><div class="kick">Track · statistics</div><h2>${esc(t.name)}</h2><p>${plural(
      Number(t.lanes) || 0,
      'lane',
      'lanes'
    )}${Number(t.length) > 0 ? ` · ${esc(dist(Number(t.length)))} a lap` : ''}${x.first ? ` · first race ${esc(day(x.first.date))} · last race ${esc(day(x.last && x.last.date))}` : ''} · ${plural(
      x.drivers,
      'driver',
      'drivers'
    )}</p></div>${trackOf(id) ? '<button type="button" class="btn" data-st-in="tracks">Open in Tracks</button>' : ''}</div>`;
    const tabs = tabRow(
      [
        ['overview', 'Overview', null],
        ['fastest', 'Fastest', x.fastest.length],
        ['cars', 'Cars', x.cars.length],
        ['races', 'Every race', x.races]
      ],
      col
    );
    const tiles = `<div class="st-tiles seven">${tile('Races', x.races, x.first ? `since ${esc(day(x.first.date))}` : 'none yet')}${tile('Laps', x.laps, esc(dist(x.metres)))}${tile(
      'Track record',
      esc(lap(rec && rec.time)),
      rec ? `${esc(nameOfDriver(rec.driverId))} · ${esc(day(rec.date || ''))}` : 'no record yet',
      'gold'
    )}${tile('Average lap', esc(lap(x.avgLap)), 'every clean lap')}${tile('Drivers', x.drivers, 'raced here')}${tile('Cars', x.cars.length, 'raced here')}${tile(
      'Record beaten',
      x.beaten + '×',
      'since the first race'
    )}</div>`;
    const ordered = x.cleanLaps.slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    const hist = `<section class="st-box">${head('The record', 'every lap (grey) and the record as it fell (gold)')}${recordChart(x.history, ordered)}<div class="st-steps">${x.history
      .slice(-4)
      .reverse()
      .map(
        (l, i) =>
          `<span class="${i ? '' : 'now'}">${helmet(l.driverId)}<b>${esc(nameOfDriver(l.driverId))}</b><em>${esc(lap(l.time))}</em><small>${esc(day(l.date || ''))} · ${esc(carName(l.carId))}</small></span>`
      )
      .join('')}</div></section>`;
    const fastest = `<section class="st-box">${head('Fastest drivers', "each driver's best lap here")}${
      x.fastest.length
        ? `<div class="st-tower">${(stView.tab === 'fastest' ? x.fastest : x.fastest.slice(0, 10))
            .map(
              (l, i) =>
                `<div class="row"><span class="p">${pos(i + 1)}</span>${helmet(l.driverId)}<button type="button" class="rb-link" data-st-driver="${esc(l.driverId)}"><b>${esc(nameOfDriver(l.driverId))}</b></button><small>${esc(
                  carName(l.carId)
                )}</small><em class="${i ? '' : 'gold'}">${esc(lap(l.time))}</em><span class="gap">${i ? '+' + ((l.time - x.fastest[0].time) / 1000).toFixed(3) : 'fastest'}</span></div>`
            )
            .join('')}</div>`
        : '<p class="muted">No laps here yet.</p>'
    }</section>`;
    const carsBox = `<section class="st-box">${head('Cars', 'their best lap here')}${
      x.cars.length
        ? `<div class="st-carrow">${x.cars
            .map(
              (cc, i) =>
                `<button type="button" class="cr" data-st-car="${esc(cc.carId)}">${carPic(cc.carId)}<span><b>${esc(carName(cc.carId))}</b><small>${plural(cc.races, 'race', 'races')} · ${plural(
                  cc.wins,
                  'win',
                  'wins'
                )}</small></span><em class="${i ? '' : 'gold'}">${esc(lap(cc.best))}</em></button>`
            )
            .join('')}</div>`
        : '<p class="muted">No cars raced here yet.</p>'
    }</section>`;
    const body =
      stView.tab === 'fastest'
        ? fastest
        : stView.tab === 'cars'
          ? carsBox
          : stView.tab === 'races'
            ? `<section class="st-box">${head('Every race', 'newest first')}${racesList(x.rows, 'both')}</section>`
            : tiles + `${hist}<div class="st-two">${fastest}${carsBox}</div>`; // (SlotForge Grid: no Lanes box; a digital car changes lanes)
    box.innerHTML = `<div class="st">${backBar(backText('Statistics · Tracks'))}${hero}${tabs}${body}</div>`;
    rbDriverPics(box, garage.revision);
  }

  // ---------------------------------------------------------------- a driver: the Record Book's page
  const driverPage = (id: string): void =>
    rbDriverPage(box, id, {
      cars,
      carRevision: garage.revision || null,
      sessions,
      personal,
      records,
      tracks,
      drivers,
      helmet,
      nameOfDriver,
      refs,
      laps, // (SlotForge Grid: the deslots guessed from slow laps where no device counted)
      backLabel: backText('Statistics · Drivers'),
      back: () => void goBack(),
      // (a rival opened from Head to head is the page now: a race's Back or a personal best taken out comes back to them)
      reload: (rid: string) => {
        if (rid && stView.id && rid !== stView.id)
          stView.trail.push({ kind: 'drivers', id: stView.id, tab: rbDriverView.tab || 'overview' }); // (a rival: Back comes to this driver)
        if (rid) stView.id = rid;
        void renderStatistics(box);
      },
      openRace: (sid: string, back?: SF.RecordBookBack) => rbOpenRace(box, sid, back)
    });

  // ---------------------------------------------------------------- moving about
  function goBack(): unknown {
    // (a page opened by a link: back to the page it was opened from)
    const prev = stView.trail.pop();
    if (prev) {
      Object.assign(stView, { kind: prev.kind, id: prev.id, tab: prev.tab });
      if (prev.kind === 'drivers') Object.assign(rbDriverView, { id: prev.id, tab: prev.tab, car: null });
      draw();
      if (window.scrollTo) window.scrollTo(0, 0);
      return;
    }
    const from = stView.from;
    Object.assign(stView, { id: null, tab: 'overview', from: null });
    rbDriverView.id = null;
    if (from === 'results') {
      state.sub = 'results';
      return drawSub();
    }
    return draw();
  }
  function open(kind: SF.StatisticsKind, id: string, from: string | null = stView.from, link = false) {
    if (link && stView.id)
      stView.trail.push({ kind: stView.kind, id: stView.id, tab: stView.kind === 'drivers' ? rbDriverView.tab || stView.tab : stView.tab });
    else if (!link) stView.trail = [];
    Object.assign(stView, { kind, id, tab: 'overview', from: link ? stView.from : from });
    if (kind === 'drivers') Object.assign(rbDriverView, { id, tab: 'overview', car: null });
    draw();
    if (window.scrollTo) window.scrollTo(0, 0);
  }
  function draw(): void {
    // (the driver page sets its own handlers on the box: the other pages put these back)
    box.onclick = onClick;
    box.oninput = onInput;
    if (!stView.id) return picker();
    if (stView.kind === 'cars') return carPage(stView.id);
    if (stView.kind === 'tracks') return trackPage(stView.id);
    return driverPage(stView.id);
  }
  function onClick(ev: MouseEvent): unknown {
    const b = (ev.target as Element).closest('button');
    if (!b || !box.contains(b)) return;
    if (b.dataset.stKind) {
      Object.assign(stView, {
        kind: b.dataset.stKind as SF.StatisticsKind,
        id: null,
        q: '',
        sort: '',
        tab: 'overview',
        from: null,
        trail: []
      });
      return draw();
    }
    if (b.dataset.stSort) {
      stView.sort = b.dataset.stSort;
      return draw();
    }
    if (b.dataset.stPer) {
      stView.per = b.dataset.stPer;
      return draw();
    }
    if (b.dataset.stOpen) return open(stView.kind, b.dataset.stOpen);
    if (b.dataset.stDriver) return open('drivers', b.dataset.stDriver, null, true);
    if (b.dataset.stCar) return open('cars', b.dataset.stCar, null, true);
    if (b.dataset.stTrack) return open('tracks', b.dataset.stTrack, null, true);
    if (b.hasAttribute('data-st-back')) return goBack();
    if (b.dataset.stTab) {
      stView.tab = b.dataset.stTab;
      draw();
      return window.scrollTo && window.scrollTo(0, 0);
    }
    if (b.dataset.stRace)
      return rbOpenRace(
        box,
        b.dataset.stRace,
        Object.assign(() => renderStatistics(box), {
          label: stView.kind === 'cars' ? carName(stView.id || '') : trackName(stView.id || '')
        })
      );
    if (b.dataset.stIn === 'slotcars') {
      state.focusCar = stView.id;
      state.sub = 'slotcars';
      return drawSub();
    }
    if (b.dataset.stIn === 'tracks') {
      state.focusTrack = stView.id;
      state.sub = 'tracks';
      return drawSub();
    }
    return undefined;
  }
  function onInput(ev: Event): void {
    const t = ev.target as HTMLInputElement;
    if (!t.hasAttribute('data-st-q')) return;
    stView.q = t.value;
    const grid = box.querySelector('[data-st-grid]');
    if (!grid) return;
    const cards = stView.kind === 'cars' ? carCards() : stView.kind === 'tracks' ? trackCards() : driverCards();
    grid.innerHTML = cards || `<p class="muted">Nothing matches “${esc(stView.q)}”.</p>`;
    void rbDriverPics(box, garage.revision);
  }
  draw();
}
// another page opens a driver's, a car's or a track's statistics (the Record Book, the lists of the Database)
function openStatistics(kind: SF.StatisticsKind, id: string, from: string | null = null) {
  Object.assign(stView, { kind, id, tab: 'overview', q: '', from, trail: [] });
  if (kind === 'drivers') Object.assign(rbDriverView, { id, tab: 'overview', car: null });
  state.tab = 'database';
  state.sub = 'statistics';
  return render();
}
