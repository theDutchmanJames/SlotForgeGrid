// SlotForge Grid: the results per driver in a team (docs/previews/driver-results.html; asked by a club that races oXigen in teams): what each
// driver did in the team's car, the time driven, stints, laps, average, best lap and off-tracks, for an Endurance Race with driver swaps and for
// heats raced by teams.
//   - teamsOf() works it out from a saved session and its laps (race.ts saves which laps ran under a flag and how often the car left the track);
//   - blockHtml() is the part of Database › Results (database/results.ts), with detailHtml() for the driver that was clicked;
//   - pdfTeams() and pdfPage() are the same for the race report (report.ts).
// The average leaves out the first lap of a race, laps through the pit lane, laps under a flag and laps marked invalid in the review; a lap that
// was taken out in the review is not saved at all. Off-tracks are shown only when the car itself reports them (session.offTracks).
const DriverResultsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Lap = SF.LapFields;
  type Stint = {
    n: number;
    driver: string;
    name: string;
    heat: number;
    final: string;
    from: number | null;
    to: number | null;
    ms: number;
    meters: number;
    laps: Lap[];
  };
  type Driver = {
    key: string;
    name: string;
    team: Team;
    nth: number;
    ms: number;
    meters: number;
    share: number;
    stints: Stint[];
    laps: Lap[];
    avg: number | null;
    best: number | null;
    offs: number | null;
  };
  type Team = {
    row: SF.Standing;
    i: number;
    name: string;
    slot: number | null;
    color: string;
    stints: Stint[];
    drivers: Driver[];
    laps: Lap[];
  };
  type Opt = { distUnit?: string };
  const node = typeof module !== 'undefined',
    ST = () => (node ? require!('./stats.js') : root.Stats),
    E = () => (node ? require!('./engine.js') : root.RaceEngine),
    C = () => (node ? require!('./cars.js') : root.Cars),
    Sp = () => (node ? require!('./speed.js') : root.Speed);
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]!
    );
  const clock = (ms: number): string => ST().clockOf(ms);
  const time = (ms: number | null) => (ms !== null && ms > 0 ? String(E().fmtTime(ms)) : '–');
  const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
  const lapNo = (l: Lap) => Number(l.lapNumber) || 0;

  /** a lap that says something about the driver's pace */
  const counts = (l: Lap) => l.time > 0 && lapNo(l) !== 1 && !l.pit && !l.pitLane && !l.yellow && !l.redFlag && !l.invalid;
  const average = (laps: Lap[]) => {
    const c = laps.filter(counts);
    return c.length ? c.reduce((n, l) => n + l.time, 0) / c.length : null;
  };
  const bestOf = (laps: Lap[]) =>
    laps.reduce<number | null>(
      (b, l) => (l.time > 0 && !l.invalid && !l.tooSlow && !l.redFlag && !l.pit && !l.notClean && (b === null || l.time < b) ? l.time : b),
      null
    );
  const offsOf = (laps: Lap[]) => laps.reduce((n, l) => n + (Number(l.offs) || 0), 0);

  // the stints of a team with their laps. A stint says how many laps it had, so its laps are the next ones of its heat; heats raced by a team
  // without driver swaps have no stints: a driver's laps in a heat are one
  function stintsOf(x: SF.Standing, laps: Lap[]): Stint[] {
    const saved = (Array.isArray(x.stints) ? x.stints : []) as SF.SavedStint[],
      heatOf = (l: Lap) => Number(l.heat) || 0;
    if (saved.length) {
      const done = new Map<number, number>();
      return saved.map((s, k) => {
        const heat = Number(s.heat) || 0,
          a = done.get(heat) || 0,
          b = a + (Number(s.laps) || 0);
        done.set(heat, b);
        return {
          n: k + 1,
          driver: s.driverId || s.driverName || '',
          name: s.driverName || '?',
          heat,
          final: String(s.final || ''),
          from: Number.isFinite(s.from) ? s.from : null,
          to: Number.isFinite(s.to) ? s.to : null,
          ms: Math.max(0, Number(s.ms) || 0),
          meters: Number(s.meters) || 0,
          laps: laps.filter(l => heatOf(l) === heat && lapNo(l) > a && lapNo(l) <= b)
        };
      });
    }
    const names = new Map(
        ((x.drivers || []) as { driverId?: string; driverName?: string }[]).map(d => [d.driverId || '', d.driverName || ''])
      ),
      out: Stint[] = [];
    laps.forEach(l => {
      const last = out[out.length - 1],
        id = l.driverId || '',
        heat = heatOf(l);
      if (last && last.heat === heat && last.driver === id) {
        last.laps.push(l);
        last.ms += l.time;
      } else
        out.push({
          n: out.length + 1,
          driver: id,
          name: names.get(id) || '?',
          heat,
          final: String(l.final || ''),
          from: null,
          to: null,
          ms: l.time,
          meters: 0,
          laps: [l]
        });
    });
    return out;
  }

  /** the teams of a saved session in the order of the result, each with its stints and its drivers; [] for a race without teams that raced as one */
  function teamsOf(session: SF.Session | null | undefined, laps: Lap[] | null | undefined): Team[] {
    if (!session || !Array.isArray(session.standings)) return [];
    const known = session.offTracks === true,
      own = (laps || []).filter(l => !l.sessionId || !session.id || l.sessionId === session.id);
    return session.standings.flatMap((x, i) => {
      if (!x.asTeam) return [];
      const mine = (ST().ownLaps(x, own) as Lap[])
          .slice()
          .sort((a, b) => (Number(a.heat) || 0) - (Number(b.heat) || 0) || lapNo(a) - lapNo(b)),
        stints = stintsOf(x, mine);
      if (!stints.length) return [];
      const lanes = [...new Set(mine.map(l => Number(l.lane) || 0))],
        slot = lanes.length === 1 && C().isSlot(lanes[0]! - 1) ? lanes[0]! - 1 : null,
        team: Team = {
          row: x,
          i,
          name: x.teamName || x.driverName || '',
          slot,
          color: slot === null ? '#8d98a8' : C().colourAt(C().APP, slot),
          stints,
          drivers: [],
          laps: mine
        },
        total = stints.reduce((n, s) => n + s.ms, 0);
      stints.forEach(s => {
        let d = team.drivers.find(y => y.key === s.driver);
        if (!d) {
          d = {
            key: s.driver,
            name: s.name,
            team,
            nth: team.drivers.length,
            ms: 0,
            meters: 0,
            share: 0,
            stints: [],
            laps: [],
            avg: null,
            best: null,
            offs: null
          };
          team.drivers.push(d);
        }
        d.stints.push(s);
        d.laps.push(...s.laps);
        d.ms += s.ms;
        d.meters += s.meters;
      });
      team.drivers.forEach(d => {
        d.share = total > 0 ? d.ms / total : 0;
        d.avg = average(d.laps);
        d.best = bestOf(d.laps);
        d.offs = known ? offsOf(d.laps) : null;
      });
      return [team];
    });
  }

  // ---- the tables ----
  const SHADES = [100, 68, 42, 84, 55, 30];
  /** a driver's own shade of the colour of the car */
  const shade = (d: { nth: number; team: Team }) =>
    `color-mix(in srgb,${d.team.color} ${SHADES[d.nth % SHADES.length]}%,${d.nth % 2 ? '#dfe3e8' : '#f4f6f8'})`;
  const least = (list: (number | null)[]) => list.reduce<number | null>((b, v) => (v !== null && (b === null || v < b) ? v : b), null);
  const heatText = (s: Stint) => (s.heat ? (s.final ? 'Final ' + s.final : 'Heat ' + s.heat) : '');
  const dist = (m: number, o: Opt) => (m > 0 ? String(Sp().distText(m, o.distUnit)) : '');

  function tableHtml(list: Driver[], all: Driver[], o: Opt & { button?: boolean; numbered?: boolean; open?: string }) {
    const offs = all.some(d => d.offs !== null),
      quick = least(all.map(d => d.avg)),
      fast = least(all.map(d => d.best));
    const row = (d: Driver, k: number) => {
      const id = idOf(d),
        name = o.button
          ? `<button type="button" class="dr-link" data-dr-open="${esc(id)}" aria-expanded="${o.open === id}">${esc(d.name)}</button>`
          : `<b>${esc(d.name)}</b>`;
      return `<tr${o.open === id ? ' class="dr-on"' : ''}><td>${o.numbered ? `<span class="dr-n">${k + 1}</span>` : ''}<i class="dr-dot" style="background:${shade(d)}"></i>${name}${o.numbered ? ` <small>${esc(d.team.name)}</small>` : ''}</td><td>${clock(d.ms)} <small>${Math.round(d.share * 100)}%${d.meters > 0 ? ' · ' + esc(dist(d.meters, o)) : ''}</small></td><td>${d.stints.length}</td><td>${d.laps.length}</td><td${d.avg !== null && d.avg === quick ? ' class="dr-best"' : ''}>${time(d.avg)}</td><td${d.best !== null && d.best === fast ? ' class="dr-best"' : ''}>${time(d.best)}</td>${offs ? `<td>${d.offs ?? '–'}</td><td>${d.offs === null || !d.laps.length ? '–' : ((d.offs / d.laps.length) * 100).toFixed(1)}</td>` : ''}</tr>`;
    };
    return `<div class="dr-scroll"><table class="dr-table"><thead><tr><th>Driver</th><th>Time driven</th><th>Stints</th><th>Laps</th><th>Average</th><th>Best lap</th>${offs ? '<th>Off-tracks</th><th>Per 100 laps</th>' : ''}</tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>`;
  }
  // who drove when: a strip with a part for every stint, as wide as it was long
  const stripHtml = (t: Team) =>
    `<div class="dr-strip" role="img" aria-label="${esc('Who drove when: ' + t.stints.map(s => `${s.name} ${clock(s.ms)}`).join(', '))}">${t.stints
      .map(s => {
        const d = t.drivers.find(y => y.key === s.driver)!,
          when = s.from !== null && s.to !== null ? `${clock(s.from)} to ${clock(s.to)}` : clock(s.ms);
        return `<span style="flex:${Math.max(1, Math.round(s.ms / 1000))} 1 0;background:${shade(d)}" title="${esc([s.name, heatText(s), when, many(s.laps.length, 'lap', 'laps')].filter(Boolean).join(', '))}">${esc(s.name)}</span>`;
      })
      .join('')}</div>`;
  // (on paper the number is text: the roundel of the screen gets its number from the app's style sheet)
  const mark = (t: Team, print = false) =>
    t.slot === null
      ? ''
      : print
        ? `<b class="dr-num" style="background:${t.color};color:${C().inkOn(t.color)}">${t.slot + 1}</b>`
        : C().roundel(t.slot, t.color);
  const teamHead = (t: Team, print = false) => {
    const swaps = Number(t.row.swaps) || 0;
    return `<div class="dr-head"><b class="dr-pos">${esc(t.row.dq ? 'DQ' : (t.row.pos ?? t.i + 1))}</b>${mark(t, print)}<strong>${esc(t.name)}</strong><small>${many(t.laps.length, 'lap', 'laps')}${swaps ? ' · ' + many(swaps, 'swap', 'swaps') : ''}</small></div>`;
  };
  const byPace = (all: Driver[]) => [...all].sort((a, b) => (a.avg ?? Infinity) - (b.avg ?? Infinity) || a.name.localeCompare(b.name));
  const idOf = (d: Driver) => `${d.team.i}:${d.key}`;

  // ---- one driver ----
  /** the laps of a driver as a line for each stint: the off-tracks and the laps through the pit lane marked, a very slow lap on the top line */
  function chartHtml(d: Driver) {
    const stints = d.stints.filter(s => s.laps.length);
    if (!stints.length || d.best === null) return '';
    const W = 1000,
      H = 230,
      L = 52,
      R = 10,
      T = 12,
      B = 28,
      gap = Math.max(1, Math.round(d.laps.length * 0.03)),
      n = d.laps.length + (stints.length - 1) * gap,
      base = d.avg ?? d.best,
      lo = d.best - Math.max(100, (base - d.best) * 0.3),
      hi = base + Math.max(500, base * 0.16, (base - d.best) * 1.5),
      X = (k: number) => L + (k / Math.max(1, n - 1)) * (W - L - R),
      Y = (ms: number) => T + (1 - (Math.max(lo, Math.min(hi, ms)) - lo) / (hi - lo)) * (H - T - B),
      step = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 60000].find(v => (hi - lo) / v <= 6) || 120000;
    let grid = '',
      lines = '',
      marks = '',
      labels = '',
      k = 0,
      free = 0;
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step)
      grid += `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="dr-grid"/><text x="${L - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${(v / 1000).toFixed(1)}</text>`;
    stints.forEach(s => {
      const from = X(k),
        text = `${heatText(s) || 'Stint ' + s.n} · from lap ${lapNo(s.laps[0]!)}`;
      const pts = s.laps.map(l => {
        const x = X(k++),
          y = Y(l.time),
          at = `Lap ${lapNo(l)}`;
        if (Number(l.offs) > 0)
          marks += `<path d="M${x.toFixed(1)} ${(y + 9).toFixed(1)}l-6 10h12z" class="dr-off"><title>${at}: ${many(Number(l.offs), 'off-track', 'off-tracks')}, ${time(l.time)}</title></path>`;
        if (l.pit || l.pitLane)
          marks += `<rect x="${(x - 4).toFixed(1)}" y="${(y - 4).toFixed(1)}" width="8" height="8" class="dr-pit"><title>${at}: pit lane, ${time(l.time)}</title></rect>`;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });
      lines +=
        pts.length > 1
          ? `<polyline points="${pts.join(' ')}" fill="none" stroke="${d.team.color}" stroke-width="2" stroke-linejoin="round"/>`
          : `<circle cx="${pts[0]!.split(',')[0]}" cy="${pts[0]!.split(',')[1]}" r="3" fill="${d.team.color}"/>`;
      if (from >= free && from + text.length * 7 <= W) {
        labels += `<text x="${from.toFixed(1)}" y="${H - 6}">${esc(text)}</text>`;
        free = from + text.length * 7 + 10;
      }
      k += gap;
    });
    return `<div class="dr-scroll"><svg class="dr-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc('Lap times of ' + d.name)}">${grid}${lines}${marks}${labels}</svg></div><p class="dr-key"><span>Lower is quicker</span>${d.offs === null ? '' : '<span><i class="dr-warn">▲</i> off-track</span>'}<span>■ lap through the pit lane</span><span>A lap above the top line is drawn on it</span></p>`;
  }
  /** everything about one driver; o.print: for the PDF, with the laps open */
  function detailHtml(d: Driver, o: Opt & { print?: boolean }) {
    const offs = d.offs !== null,
      timed = d.stints.some(s => s.from !== null),
      heats = d.stints.some(s => s.heat),
      fact = (v: string | number, k: string) => `<div><b>${esc(v)}</b><span>${esc(k)}</span></div>`;
    const laps = d.stints
      .flatMap(s => s.laps)
      .map(
        l =>
          `<span${l.invalid ? ' class="dr-bad"' : ''}><i>${l.heat ? `H${esc(l.heat)} ` : ''}${lapNo(l)}${Number(l.offs) > 0 ? ' <em class="dr-warn">▲</em>' : ''}${l.pit || l.pitLane ? ' ■' : ''}</i><b${l.time === d.best && !l.invalid && !l.pit ? ' class="dr-best"' : ''}>${time(l.time)}</b></span>`
      )
      .join('');
    const list = `<div class="dr-laps">${laps}</div>`,
      title = `All ${many(d.laps.length, 'lap', 'laps')}`;
    return `<div class="dr-facts">${fact(clock(d.ms), 'driven in ' + many(d.stints.length, 'stint', 'stints'))}${d.meters > 0 ? fact(dist(d.meters, o), 'driven') : ''}${fact(d.laps.length, d.laps.length === 1 ? 'lap' : 'laps')}${fact(time(d.avg), 'average')}${fact(time(d.best), 'best lap')}${offs ? fact(d.offs!, d.offs === 1 ? 'off-track' : 'off-tracks') : ''}</div>
      ${chartHtml(d)}
      <div class="dr-scroll"><table class="dr-table"><thead><tr><th>Stint</th>${heats ? '<th>Race</th>' : ''}${timed ? '<th>From</th><th>To</th>' : '<th>Time driven</th>'}<th>Laps</th><th>Average</th><th>Best lap</th>${offs ? '<th>Off-tracks</th>' : ''}</tr></thead><tbody>${d.stints
        .map(
          s =>
            `<tr><td>${s.n}</td>${heats ? `<td>${esc(heatText(s))}</td>` : ''}${timed ? `<td>${s.from === null ? '–' : clock(s.from)}</td><td>${s.to === null ? '–' : clock(s.to)}</td>` : `<td>${clock(s.ms)}</td>`}<td>${s.laps.length}</td><td>${time(average(s.laps))}</td><td>${time(bestOf(s.laps))}</td>${offs ? `<td>${offsOf(s.laps)}</td>` : ''}</tr>`
        )
        .join('')}</tbody></table></div>
      ${!d.laps.length ? '' : o.print ? `<h2 class="rp-h">${title}</h2>${list}` : `<details class="dr-all"><summary>${title}</summary>${list}</details>`}`;
  }

  // ---- Database › Results ----
  /** per session: which list is shown, and the driver that is open (kept while the page is drawn again) */
  const ui = new Map<string, { view: 'team' | 'all'; open: string }>();
  const uiOf = (id: string) => {
    let u = ui.get(id);
    if (!u) ui.set(id, (u = { view: 'team', open: '' }));
    return u;
  };
  const NOTE = (offs: boolean) =>
    `The average leaves out the first lap, laps through the pit lane, laps under a flag and laps marked invalid.${offs ? ' The cars report their off-tracks themselves.' : ''}`;
  function blockHtml(session: SF.Session, laps: Lap[], o: Opt = {}) {
    const teams = teamsOf(session, laps),
      all = teams.flatMap(t => t.drivers);
    if (!all.length) return '';
    const u = uiOf(String(session.id || '')),
      open = all.find(d => idOf(d) === u.open),
      tab = (v: string, label: string) =>
        `<button type="button" class="btn sm${u.view === v ? ' on' : ''}" data-dr-view="${v}" aria-pressed="${u.view === v}">${label}</button>`,
      detail = (d: Driver) =>
        `<section class="dr-detail" aria-label="${esc(d.name)}"><header><i class="dr-dot" style="background:${shade(d)}"></i><strong>${esc(d.name)}</strong><small>${esc(d.team.name)}</small><button type="button" class="btn sm" data-dr-open="${esc(idOf(d))}" data-dr-close="1">Close</button></header>${detailHtml(d, o)}</section>`,
      tbl = { ...o, button: true, open: u.open };
    const body =
      u.view === 'all'
        ? `<article class="dr-team">${tableHtml(byPace(all), all, { ...tbl, numbered: true })}${open ? detail(open) : ''}</article>`
        : teams
            .map(
              t =>
                `<article class="dr-team">${teamHead(t)}${stripHtml(t)}${tableHtml(t.drivers, all, tbl)}${open && open.team === t ? detail(open) : ''}</article>`
            )
            .join('');
    return `<h4>Results per driver</h4><div class="dr-bar" role="group" aria-label="Show the drivers">${tab('team', 'Per team')}${tab('all', 'All drivers')}<small class="muted">${u.view === 'all' ? 'Quickest average first. ' : ''}Click a driver for every lap.</small></div>${body}<p class="muted dr-note">${NOTE(all.some(d => d.offs !== null))}</p>`;
  }
  /** a click in the block: true when something changed and it has to be drawn again */
  function click(id: string, b: { dataset: DOMStringMap }) {
    const u = uiOf(id),
      v = b.dataset.drView,
      d = b.dataset.drOpen;
    if (v === 'team' || v === 'all') u.view = v;
    else if (d !== undefined) u.open = u.open === d ? '' : d;
    else return false;
    return true;
  }

  // ---- the race report ----
  /** the drivers of every team, on the pages of the results */
  function pdfTeams(session: SF.Session, laps: Lap[], o: Opt = {}) {
    const teams = teamsOf(session, laps),
      all = teams.flatMap(t => t.drivers);
    if (!all.length) return '';
    return `<h2>Results per driver</h2>${teams.map(t => `<div class="dr-team">${teamHead(t, true)}${stripHtml(t)}${tableHtml(t.drivers, all, o)}</div>`).join('')}<p class="sub">${NOTE(all.some(d => d.offs !== null))}</p>`;
  }
  /** a page for every driver of every team: [] for a race without teams */
  function pdfPages(session: SF.Session, laps: Lap[], o: Opt & { title?: string } = {}) {
    return teamsOf(session, laps).flatMap(t =>
      t.drivers.map(
        d =>
          `<section class="page2 dr-page"><span class="rp-k">Driver in a team</span><h1>${esc(d.name)}</h1><p class="meta">${mark(t, true)} ${esc(t.name)} &middot; ${esc([o.title, session.trackName].filter(Boolean).join(' · '))}</p>${detailHtml(d, { ...o, print: true })}<p class="sub">${NOTE(d.offs !== null)}</p></section>`
      )
    );
  }
  const PRINT = `
      .dr-team { margin: 0 0 10pt; padding: 6pt 8pt; border: .8pt solid var(--line); border-radius: 6pt; break-inside: avoid; }
      .dr-head { display: flex; align-items: center; gap: 6pt; } .dr-head strong { font-size: 11pt; } .dr-pos { font-size: 12pt; }
      .dr-num { display: inline-grid; place-items: center; width: 15pt; height: 15pt; border-radius: 50%; font-size: 8pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .dr-team small, .dr-page small { color: var(--mut, #666); font-size: 7.6pt; font-weight: 400; }
      .dr-strip { display: flex; gap: 1.5pt; margin: 5pt 0; } .dr-strip span { min-width: 0; height: 13pt; padding: 0 3pt; border-radius: 2pt; font-size: 7.4pt; line-height: 13pt; font-weight: 600; color: #15181d; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .dr-table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; } .dr-table th { font-size: 7.4pt; color: var(--mut, #666); text-align: right; padding: 3pt 5pt; } .dr-table td { text-align: right; padding: 3pt 5pt; border-top: .6pt solid var(--line); white-space: nowrap; } .dr-table :is(th, td):first-child { text-align: left; }
      .dr-dot { display: inline-block; width: 7pt; height: 7pt; border-radius: 2pt; margin-right: 5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; } .dr-best { color: var(--best, #7c3aed); font-weight: 700; }
      .dr-facts { display: flex; flex-wrap: wrap; gap: 6pt 22pt; margin: 8pt 0; } .dr-facts b { display: block; font-size: 14pt; } .dr-facts span { color: var(--mut, #666); font-size: 7.6pt; }
      .dr-chart { display: block; width: 100%; height: auto; fill: #5a6270; font-size: 13px; } .dr-grid { stroke: #d9dde3; } .dr-off { fill: #c26a00; } .dr-pit { fill: #5a6270; }
      .dr-key { display: flex; flex-wrap: wrap; gap: 2pt 14pt; font-size: 7.6pt; color: var(--mut, #666); } .dr-key i, .dr-warn { font-style: normal; color: #c26a00; }
      .dr-laps { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 0 10pt; font-size: 7.8pt; font-variant-numeric: tabular-nums; } .dr-laps span { display: flex; justify-content: space-between; border-bottom: .5pt solid var(--line); padding: 1.6pt 0; break-inside: avoid; } .dr-laps i { font-style: normal; color: var(--mut, #666); } .dr-laps b { font-weight: 400; } .dr-laps b.dr-best { font-weight: 700; } .dr-bad b { text-decoration: line-through; }`;

  const api = { teamsOf, blockHtml, click, pdfTeams, pdfPages, PRINT, ui };
  root.DriverResults = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DriverResults: typeof DriverResultsLib;
