// After the race (2.4.0, SlotForgeRestyle.md "Chequered Flag"): the screens the race page shows when a race is over, like the graphics of a race
// broadcast, made to be read from a few metres away (2026-12): a band with who won and two or three facts, one subject at a time that fills the
// screen (the result, the title fight of a championship, the photo finish, the race story; in a break the next heat, the last one, the standings,
// the heats), and a bar with the actions and the subjects. Nothing scrolls unless there are more rows than fit. Every size is in --ro-u, a 1920th of
// the width of the screen (styles.css), so it looks the same on every screen and on the second screen. Pure: it works out the figures and builds
// HTML; race.js gives it what it knows and wires the buttons (data-ro="...").
// (TypeScript, phase 2) the options race.js passes (laneColor, photo, tv, event, ...) are read by name: typed when race.js is converted
type ROOptions = Record<string, any>; // any: the options race.ts passes (laneColor, photo, tv, event, ...), read by name
const RaceOverLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const E: typeof RaceEngine = typeof module !== 'undefined' ? require!('./engine.js') : root.RaceEngine; // (the race engine: typed when engine.js is converted)
  const RR: any = typeof module !== 'undefined' ? require!('./racereport.js') : root.RaceReport; // any: the race report module (RaceReport's own typing makes figures' rows untyped wire data)
  const esc = (s: unknown): string =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const t = (ms: number): string => (Number.isFinite(ms) && ms > 0 ? E.fmtTime(ms) : '–');
  const s3 = (ms: number): string => (Number.isFinite(ms) ? (ms / 1000).toFixed(3) : '–');
  const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) / 100 : 0);
  const plural = (n: SF.Num, one: string, more: string): string => `${n} ${n === 1 ? one : more}`;
  const C = (typeof module !== 'undefined' ? require!('./cars.js') : root.Cars) as typeof CarsLib;
  const PALETTE = C.extend(['#e5484d', '#3b82f6', '#f5c211', '#3ecf8e', '#a855f7', '#f97316', '#14b8a6', '#ec4899']);
  const colorOf = (o: ROOptions | null | undefined, lane: number | null | undefined): string =>
    Number.isInteger(lane) && lane! >= 0 ? (o && o.laneColor ? o.laneColor(lane) : PALETTE[lane! % PALETTE.length]) : '';
  // the picture of a car: the driver's own avatar, else the helmet of the car (renderer/avatars: 8 helmets; car 9 on takes them again, its roundel
  // next to it tells it apart)
  const pictureOf = (x: { avatar?: string } | null | undefined, lane: number | null | undefined): string =>
    (x && x.avatar) || (C.isSlot(lane) ? `avatars/Lane${(lane % 8) + 1}.png` : '');
  // (SlotForge Grid, phase 4) the car roundel: its number on its colour (a pattern from car 21)
  const roundel = (o: ROOptions | null | undefined, lane: number | null | undefined, size?: string): string =>
    C.isSlot(lane) ? C.roundel(lane, colorOf(o, lane), size ? { size } : {}) : '';
  const TWO_COLUMNS = 12; // (a list of 12 cars or more stands in two columns side by side, so 20 cars fit on the screen)
  const BIG_TILES = 8; // (the line-up of the next heat: up to 8 large tiles; more cars: small ones)
  const STORY_ROWS = 12; // (the race story of a big field: the lines of the first 12 cars)
  const SHARE_ROWS = 10; // (the result card: the top 10, then "and N more")
  const PF_ROWS = 12; // (the photo finish of a big field: the first 12 cars, the rest are in the classification)

  const heatsOf = (session: { sessionType?: string }): boolean => session.sessionType === 'heats'; // (an event: places come from points or laps of heats)

  // ---- the figures (pure, tested) ----
  // rows: the standings of the session, each with lane (0-based or null) and avatar from race.js. recordBefore: the track record before this race (ms).
  function figures(session: SF.Session, laps: SF.LapFields[] | null | undefined, o: ROOptions = {}) {
    const rows = (session.standings || []).map((x, i, all) => ({
      pos: x.pos,
      name: (x.asTeam && x.teamName) || x.driverName || '',
      car: x.carName || '',
      lane: Number.isInteger(x.lane) ? x.lane : null,
      avatar: x.avatar || '',
      laps: x.laps,
      total: typeof x.total === 'number' ? x.total + (x.penalty || 0) + (x.adjMs || 0) : null,
      raw: typeof x.total === 'number' ? x.total : null, // (2.5.3: the time on the track, without penalties or corrections: the Photo finish)
      best: Number(x.best) > 0 ? Number(x.best) : null,
      points: x.points,
      byPoints: session.resultBy === 'points' && Number.isFinite(x.points),
      gap: RR.gapText(session, all, i),
      out: x.dq ? 'Disqualified' : x.retired ? 'Retired' : ''
    }));
    // (a penalty or a correction counts in the result: the gap is the one of the classified times, not of the times on the track)
    if (!['practice', 'qualifying'].includes(String(session.sessionType)) && !heatsOf(session) && session.resultBy !== 'points')
      (session.standings || []).forEach((x, i, all) => {
        const lead = all[0],
          own = (y: SF.Standing) => Number(y.penalty) || Number(y.adjMs) || 0;
        if (!i || (!own(x) && !own(lead)) || x.laps !== lead.laps) return;
        const d = Number(rows[i].total) - Number(rows[0].total);
        if (rows[i].total !== null && rows[0].total !== null && d >= 0) rows[i].gap = `+${s3(d)} s`;
      });
    const F = RR.facts(session, laps || []),
      S = RR.story(session, F),
      fastest = F.fastest ? { name: F.fastest.name, time: F.fastest.time, lap: F.fastest.n } : null;
    const before = Number.isFinite(o.recordBefore) && o.recordBefore > 0 ? o.recordBefore : null,
      record =
        fastest && (before === null || fastest.time < before) && o.recordBefore !== undefined
          ? { before, now: fastest.time, by: fastest.name }
          : null;
    const moments = [];
    let changes = 0;
    if (S) {
      const names = F.per.map(
          (p: { x: { asTeam?: boolean; teamName?: string; driverName?: string } }) => (p.x.asTeam && p.x.teamName) || p.x.driverName
        ),
        leaderAt = (k: number) => S.pos.findIndex((a: number[]) => a[k] === 1);
      let lead = leaderAt(0),
        lastChange = 0;
      for (let k = 1; k < S.K; k++) {
        const now = leaderAt(k);
        if (now < 0 || now === lead) continue;
        changes++;
        lastChange = k;
        moments.push({
          lap: k + 1,
          who: now,
          text: lead >= 0 ? `${names[now]} passes ${names[lead]} for the lead` : `${names[now]} takes the lead`
        });
        lead = now;
      }
      const end = S.K - lastChange;
      if (changes && end >= 3 && lead >= 0)
        moments.push({ lap: lastChange + 1, who: lead, text: `${names[lead]} leads the last ${end} laps`, kind: 'hold' });
      if (!changes && lead >= 0) moments.push({ lap: 1, who: lead, text: `${names[lead]} leads from start to finish`, kind: 'hold' });
      if (record) {
        const who = names.indexOf(record.by);
        moments.push({
          lap: fastest!.lap,
          who,
          text: `${s3(record.now)}: ${record.before ? 'new track record' : 'the first track record'}${o.trackName ? ' on ' + o.trackName : ''}`,
          kind: 'record'
        });
      }
      moments.sort((a, b) => a.lap - b.lap);
      // (a long race: the first lead change, the last ones and the record; at most six)
      while (moments.length > 6) moments.splice(1, 1);
    }
    return { rows, winner: rows[0] || null, fastest, record, changes, moments, story: S, per: F.per, laps: (laps || []).length };
  }

  // ---- the parts ----
  const chip = (label: string, value: unknown, tone?: string): string =>
    `<span class="ro-chip${tone ? ' ' + tone : ''}"><small>${esc(label)}</small><b>${value}</b></span>`;
  // a long name where the room is small (a fact, the photo finish, the race story): "Christopher Montgomery" is "C. Montgomery"
  const brief = (name: unknown): string => {
    const s = String(name ?? '').trim(),
      at = s.indexOf(' ');
    return s.length > 14 && at > 1 ? s[0] + '. ' + s.slice(at + 1) : s;
  };
  // how wide a capital of the headline's font is, as a share of its size, per look: the headline is as large as fits on one line, or on two
  const CAP: Record<string, number> = { '': 0.45, heritage: 0.45, grandprix: 0.63, endurance: 0.7, nightrace: 0.68 };
  function headline(text: string, look: string, chips: number, picture: boolean, kicker: string, two: boolean): number {
    // chips: the width of the facts beside it; kicker: the line above it, on two lines when it is long or a
    // championship is on the first (two)
    const room = 1920 - 80 - (picture ? 330 : 0) - chips,
      low = two || kicker.length * 12.2 > room ? 0.84 : 1,
      n = Math.max(4, text.length) * (CAP[look] ?? 0.45);
    return Math.round(
      Math.max(
        44,
        Math.min(168 * low, Math.max(room / n, Math.min(100 * low, (2 * room * 0.82) / n), Math.min(70 * low, (3 * room * 0.78) / n)))
      )
    );
  }
  // the band on top: a chequered strip, the kicker, the headline (the second part grey), the facts, the picture with the car's number
  function hero(o: {
    kicker?: string;
    big?: string;
    more?: string;
    sub?: string;
    chips?: string;
    picture?: string;
    color?: string;
    look?: string;
    car?: string;
  }): string {
    const text = `${o.big || ''}${o.more ? ' ' + o.more : ''}`,
      n = ((o.chips || '').match(/class="ro-chip( ch)?|class="ro-tvcount/g) || []).reduce((w, x) => w + (/ ch$/.test(x) ? 440 : 280), 0);
    return `<div class="ro-hero"${o.color ? ` style="--c:${esc(o.color)}"` : ''}><div class="ro-chq" aria-hidden="true"></div><div class="ro-words"><div class="ro-k">${o.kicker || ''}</div><h2 class="ro-big" style="--bf:${headline(text, o.look || '', n, !!o.picture, (o.kicker || '').replace(/<[^>]*>/g, ''), /ro-chk/.test(o.kicker || ''))}">${esc(o.big)}${o.more ? ` <em>${esc(o.more)}</em>` : ''}</h2>${o.sub ? `<p class="ro-sub">${o.sub}</p>` : ''}</div>${o.chips ? `<div class="ro-chips">${o.chips}</div>` : ''}${o.picture ? `<div class="ro-helm" aria-hidden="true"><img src="${esc(o.picture)}" alt="">${o.car || ''}</div>` : ''}</div>`;
  }
  type View = { id: string; name: string; html: string };
  // the subjects, one shown at a time; on: the one that is shown (the first one when it is not there)
  function viewsHtml(views: View[], on?: string): string {
    const at = views.find(v => v.id === on) || views[0];
    return `<div class="ro-views">${views.map(v => `<section class="ro-view${v === at ? ' on' : ''}" data-view="${esc(v.id)}" aria-label="${esc(v.name)}">${v.html}</section>`).join('')}</div>`;
  }
  // the bar along the bottom: the actions (the seldom used ones under More), what was saved, and the subjects as buttons
  function barHtml(main: string, more: string, saved: string | undefined, views: View[], on?: string): string {
    const at = views.find(v => v.id === on) || views[0];
    return `<div class="ro-bar" role="group" aria-label="What next">${main}${more ? `<details class="ro-menu"><summary class="btn">More</summary><div class="ro-menuin">${more}</div></details>` : ''}${saved ? `<span class="ro-saved" role="status">${saved}</span>` : '<span class="ro-saved" role="status"></span>'}${
      views.length > 1
        ? `<div class="ro-tabs" role="group" aria-label="What to show">${views.map(v => `<button type="button" data-ro="view:${esc(v.id)}" aria-pressed="${v === at}">${esc(v.name)}</button>`).join('')}</div>`
        : ''
    }</div>`;
  }
  // another subject (in the page): true when it is there
  function show(host: ParentNode | null | undefined, id: string): boolean {
    const views = [...(host?.querySelectorAll?.('.ro-view') || [])] as HTMLElement[];
    if (!views.some(v => v.dataset.view === id)) return false;
    views.forEach(v => v.classList.toggle('on', v.dataset.view === id));
    host!
      .querySelectorAll('[data-ro^="view:"]')
      .forEach(b => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.ro === 'view:' + id)));
    return true;
  }
  const btn = (act: string, label: string, primary?: boolean): string =>
    `<button type="button" class="btn${primary ? ' primary' : ''}" data-ro="${act}">${esc(label)}</button>`;
  // (the longest name of a list, so that every name fits: styles.css makes the names of the whole list smaller, not one of them)
  const longest = (names: unknown[]): number => Math.max(6, Math.min(26, ...[Math.max(0, ...names.map(x => String(x ?? '').length))]));
  // the first place of a row: the car's number on its colour; a driver without a car: a stripe
  const carCell = (o: ROOptions, lane: number | null | undefined): string =>
    roundel(o, lane) ? `<span class="ro-car" role="cell">${roundel(o, lane)}</span>` : '<span class="ro-str" aria-hidden="true"></span>';
  const posCls = (pos: unknown, small?: boolean): string => `ro-pos${small ? ' sm' : ''} p${esc(pos)}${Number(pos) > 9 ? ' dd' : ''}`; // (dd: two figures)
  const perColumn = (n: number): number => (n >= TWO_COLUMNS ? Math.ceil(n / 2) : n); // (the rows of one column)
  // a list of rows that fills the screen; with more rows than fit it scrolls (on the second screen by itself)
  const listHtml = (body: string): string => `<div class="ro-list" tabindex="-1">${body}</div>`;
  // a table in one column, or from 12 rows on in two side by side (table: a part of the rows, which part, whether there are two)
  const columns = <T>(rows: T[], table: (list: T[], k: number, two: boolean) => string, fits = true): string => {
    const two = fits && rows.length >= TWO_COLUMNS,
      n = perColumn(rows.length);
    return two ? `<div class="ro-sts">${table(rows.slice(0, n), 0, true)}${table(rows.slice(n), 1, true)}</div>` : table(rows, 0, false);
  };
  // the first column of the winner: what the race was about (its time; its laps in a race by time; its points)
  const leadText = (x: any, o: ROOptions): string =>
    // any: a row of figures
    KIND_WORD[kindOf(o)]
      ? kindOf(o) === 'qualifying'
        ? 'Pole'
        : 'Fastest'
      : x.byPoints
        ? `${num(x.points)} pts`
        : o.lead === 'laps' || !Number.isFinite(x.total) || !x.total
          ? plural(x.laps ?? 0, 'lap', 'laps')
          : t(x.total);
  const bare = (gap: string): string => gap.replace(/ s$/, ''); // (a gap in seconds needs no unit)
  // the classification: the place in gold, silver or bronze, the car's numbered roundel and helmet, the name with the slot car, the gap, the best lap
  // (purple: the fastest of all). From 12 cars on two columns, first the left one, without the helmet and the slot car. o.points: a heat, with the
  // points it gave in place of the best lap
  function tower(rows: any[], o: ROOptions = {}): string {
    // any: rows of figures (their avatar and laps are read loosely)
    const fast = o.fastest ? o.fastest.time : null,
      two = rows.length >= TWO_COLUMNS,
      last = o.points ? 'Points' : 'Best lap',
      gapHead = KIND_WORD[kindOf(o)] ? 'Gap' : rows[0]?.byPoints ? 'Points and gap' : o.lead === 'laps' ? 'Laps and gap' : 'Time and gap';
    const head = `<div class="ro-row hd"><h3>${esc(o.title || 'Classification')}</h3><span>${gapHead}</span><span>${last}</span></div>`;
    return (
      (two
        ? `<div class="ro-heads">${head}<div class="ro-row hd" aria-hidden="true"><i></i><span>Gap</span><span>${last}</span></div></div>`
        : head) +
      listHtml(
        `<div class="ro-tower${two ? ' ro-two' : ''}" role="table" aria-label="${esc(o.title || 'Classification')}" style="--n:${perColumn(rows.length)};--len:${longest(rows.map(x => x.name))}">${rows
          .map((x, i) => {
            const c = colorOf(o, x.lane),
              pic = pictureOf(x, x.lane),
              gap = x.out || (x.gap ? bare(x.gap) : i === 0 ? leadText(x, o) : '–'),
              end = o.points
                ? Number.isFinite(x.points)
                  ? `<span class="ro-best pts" role="cell">+${esc(num(x.points))}</span>`
                  : '<span class="ro-best" role="cell"></span>'
                : `<span class="ro-best${fast && x.best === fast ? ' fl' : ''}" role="cell"><i>${esc(x.best ? s3(x.best) : '–')}</i></span>`;
            return `<div class="ro-row" role="row"${c ? ` style="--c:${esc(c)}"` : ''}><span class="${posCls(x.pos)}" role="cell">${esc(x.pos)}</span>${carCell(o, x.lane)}${two ? '' : pic ? `<img class="ro-av" src="${esc(pic)}" alt="">` : '<span class="ro-av"></span>'}<span class="ro-nm" role="cell"><b>${esc(x.name)}</b>${two ? '' : `<small>${esc([x.car, x.out && x.laps !== undefined ? plural(x.laps, 'lap', 'laps') : ''].filter(Boolean).join(' · '))}</small>`}</span><span class="ro-gap${x.out ? ' out' : i === 0 ? ' lead' : ''}" role="cell">${esc(gap)}</span>${end}</div>`;
          })
          .join('')}</div>`
      )
    );
  }
  // the race story: the place of every driver after every lap, in the car colours, and the moments beside it
  function storyCard(f: ReturnType<typeof figures>, o: ROOptions = {}): string {
    const S = f.story;
    if (!S) return '';
    // (the lines on the left, every driver's car and name at the end of its line: no legend to look up; a big field: the first 12)
    const W = 1130,
      n = Math.min(S.n, STORY_ROWS),
      more = S.n - n,
      H = 560,
      L = 40,
      T = 34,
      B = 62,
      pw = 730,
      ph = H - T - B;
    const x = (k: number) => L + (S.K === 1 ? 0 : (k * pw) / (S.K - 1)),
      y = (p: number) => T + (n === 1 ? 0 : ((p - 1) * ph) / (n - 1));
    const step = Math.max(1, Math.ceil(S.K / 6)),
      short = (x: string) => (brief(x).length > 18 ? brief(x).slice(0, 17).trim() + '…' : brief(x)),
      names = f.per.map(
        (p: { x: { asTeam?: boolean; teamName?: string; driverName?: string } }) => (p.x.asTeam && p.x.teamName) || p.x.driverName
      ),
      long = Math.max(4, ...names.slice(0, n).map((nm: string) => short(String(nm ?? '')).length)),
      fs = Math.min(54, n > 1 ? (ph / (n - 1)) * 0.78 : 54, (W - L - pw - 30) / (1.45 + long * (CAP[o.look] ?? 0.45))),
      laneOf = (i: number) => f.rows[i] && f.rows[i].lane;
    let svg = `<svg class="ro-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="The place of every driver after every lap">`;
    for (let p = 1; p <= n; p++) svg += `<line class="ro-gl" x1="${L}" x2="${L + pw}" y1="${y(p).toFixed(1)}" y2="${y(p).toFixed(1)}"/>`;
    for (let p = 1; p <= n; p++) svg += `<text class="ro-xl" x="18" y="${(y(p) + 8).toFixed(1)}">${p}</text>`;
    for (let k = 0; k < S.K; k++)
      if (k === 0 || ((k + 1) % step === 0 && x(k) > L + 90))
        svg += `<text class="ro-xl" x="${x(k).toFixed(1)}" y="${H - 8}">${k === 0 ? 'Lap 1' : k + 1}</text>`;
    const colours = f.per.map(
      (_p: unknown, i: number) => colorOf(o, Number.isInteger(laneOf(i)) ? laneOf(i) : i) || PALETTE[i % PALETTE.length]
    );
    // (a car that was further back than the last place drawn comes in from below: the lines end at the edge)
    svg += `<svg x="0" y="0" width="${W}" height="${more > 0 ? (y(n) + 14).toFixed(0) : H}">`;
    for (let i = n - 1; i >= 0; i--) {
      const pts = S.pos[i].map((r: number, k: number) => (r ? `${x(k).toFixed(1)},${y(r).toFixed(1)}` : '')).filter(Boolean);
      if (pts.length)
        svg += `<polyline class="ro-ln${i === 0 ? ' win' : ''}" points="${pts.join(' ')}" style="stroke:${esc(colours[i])};color:${esc(colours[i])}"/>`;
    }
    svg += '</svg>';
    names.slice(0, n).forEach((nm: string, i: number) => {
      const at = y(i + 1),
        lane = laneOf(i),
        r = fs * 0.56,
        cx = L + pw + 22 + r,
        ink = C.inkOn(colours[i]);
      if (C.isSlot(lane))
        svg += `<circle class="ro-sc${C.repeats(lane) ? ' ring' : ''}" cx="${cx.toFixed(1)}" cy="${at.toFixed(1)}" r="${r.toFixed(1)}" style="fill:${esc(colours[i])}"/><text class="ro-sn" x="${cx.toFixed(1)}" y="${(at + fs * 0.25).toFixed(1)}" style="font-size:${(fs * 0.72).toFixed(0)}px;fill:${ink}">${lane + 1}</text>`;
      svg += `<text class="ro-yl" x="${(cx + r + fs * 0.24).toFixed(1)}" y="${(at + fs * 0.34).toFixed(1)}" style="font-size:${fs.toFixed(0)}px">${esc(short(nm))}</text>`;
    });
    if (more > 0)
      svg += `<text class="ro-xl more" x="${(L + pw + 22 + fs * 1.36).toFixed(1)}" y="${H - 8}">and ${more} more ${more === 1 ? 'car' : 'cars'}</text>`;
    svg += '</svg>';
    const moments = f.moments.length
      ? `<ul class="ro-mom">${f.moments.map((m: { lap: number; who: number; text: string; kind?: string }) => `<li class="${esc(m.kind || '')}"><span class="lap">Lap ${esc(m.lap)}</span>${roundel(o, laneOf(m.who)) || `<i style="--c:${esc(colours[m.who] || 'var(--muted)')}"></i>`}<span>${esc(m.text)}</span></li>`).join('')}</ul>`
      : '';
    return `<div class="ro-story${moments ? '' : ' solo'}"><div class="ro-card">${svg}</div>${moments ? `<div class="ro-card">${moments}</div>` : ''}</div>`;
  }
  // the facts of a race in the band: the margin, the fastest lap (purple) and who drove it, a new track record (gold). room: how many fit
  function raceChips(f: ReturnType<typeof figures>, o: ROOptions = {}, room = 3): string {
    const second = f.rows[1],
      by = second && second.gap && !second.out ? bare(second.gap.replace(/^[+−]/, '')) : '',
      word = { qualifying: 'Pole by', practice: 'Faster by' }[kindOf(o)] || 'Won by',
      list = [
        by ? chip(word, esc(by)) : '',
        f.record && room < 3 ? '' : f.fastest ? chip(`Fastest lap · ${brief(f.fastest.name)}`, esc(s3(f.fastest.time)), 'fl') : '',
        f.record ? chip(f.record.before ? 'New track record' : 'First track record', esc(s3(f.record.now)), 'rec') : ''
      ].filter(Boolean);
    return list.slice(0, room).join('');
  }
  // the actions after a race: the ones you need at once, and the others (under More)
  const mainActions = (o: ROOptions, first: string): string =>
    first +
    (o.again ? btn('again', o.shootout ? 'Run the shootout again' : o.event ? 'Run the event again' : 'Race again') : '') +
    btn('print', 'Print the race report');
  const moreActions = (o: ROOptions): string =>
    btn('results', 'Open in Results') +
    btn('share', 'Save a result card (PNG)') +
    (o.announce ? btn('announce', 'Announce the result') : '');

  // the title fight of a championship after this race, as big as the race: the rounds, the first three, the standings with this race's points
  // view: ChampPts.awardView; o.awarded (the points are in the standings), o.next ({ label, track, date, sessions, lanes }) for the band under it
  function champCard(view: any, o: ROOptions = {}): string {
    // any: ChampPts.awardView (untyped)
    if (!view || view.state !== 'race' || !view.after) return '';
    const after = view.after.drivers || [],
      gain = new Map<string | undefined, SF.ChampEntrant & SF.ChampFigures>(
        (view.rows || [])
          .filter((x: SF.ChampEntrant & SF.ChampFigures) => !x.guest)
          .map((x: SF.ChampEntrant & SF.ChampFigures) => [x.driverId, x])
      ),
      top = after.length ? after[0].total : 0;
    const mv = (d: SF.ChampDriverRow) => {
      const g = gain.get(d.id),
        was = g && g.posBefore,
        diff = was ? was - d.pos! : 0; // (the standings give every driver a place)
      return diff > 0
        ? `<span class="ro-mv up">▲ ${diff}</span>`
        : diff < 0
          ? `<span class="ro-mv dn">▼ ${-diff}</span>`
          : '<span class="ro-mv eq">–</span>';
    };
    const plus = (d: SF.ChampDriverRow) => {
      const g = gain.get(d.id);
      return g && g.change ? `<span class="ro-plus">+${esc(num(g.change))}</span>` : '<span class="ro-plus none">0</span>';
    };
    const gapOf = (d: SF.ChampDriverRow) => (d.pos === 1 ? 'Leader' : top - d.total > 0 ? `−${num(top - d.total)}` : 'Level'); // (Level: as many points as the leader, behind on countback)
    // (a big roster: everyone with points (at least three rows); the drivers without a point are one line)
    const shown = after.filter(
        (d: SF.ChampDriverRow, i: number) => i < 3 || (gain.get(d.id) && gain.get(d.id)!.change) || Number(d.total) > 0
      ),
      zero = after.length - shown.length;
    // (the car a driver raced in this race; o.lanes: by name)
    const tableOf = (list: SF.ChampDriverRow[], k: number, two: boolean) =>
      `<table class="ro-st" style="--n:${perColumn(shown.length)};--len:${longest(shown.map((d: SF.ChampDriverRow) => d.name))};--nw:${two ? 480 : 1150}"><thead><tr><th colspan="2"><h3>${k ? '' : 'Title fight'}</h3></th><th class="r">Gap</th><th class="c">Move</th><th class="r">${two ? 'Race' : 'This race'}</th><th class="r">Points</th></tr></thead><tbody>${list
        .map(
          (d: SF.ChampDriverRow) =>
            `<tr><td><span class="${posCls(d.pos, true)}">${esc(d.pos)}</span></td><td>${carCell(o, o.lanes ? o.lanes.get(d.name) : null)}<b>${esc(d.name)}</b></td><td class="r h">${esc(d.pos === 1 ? '' : gapOf(d))}</td><td class="c">${mv(d)}</td><td class="r">${plus(d)}</td><td class="ro-pts" style="--w:${top > 0 ? Math.round((100 * d.total) / top) : 0}%">${esc(num(d.total))}<i></i></td></tr>`
        )
        .join('')}</tbody></table>`;
    const table =
      columns(shown, tableOf) +
      (zero ? `<p class="ro-more">${esc(plural(zero, 'more driver', 'more drivers'))} without points yet</p>` : '');
    const award = o.awarded
      ? `<div class="ro-aw" role="status"><span>✓ The points of this race are in the standings</span>${btn('champ-undo', 'Undo')}<button type="button" class="btn ro-quietdanger" data-ro="champ-off">Do not count this race</button></div>`
      : `<div class="ro-aw wait" role="status"><span>These points are not in the standings yet</span>${btn('champ-award', 'Award these points', true)}<button type="button" class="btn ro-quietdanger" data-ro="champ-off">Do not count this race</button></div>`;
    const notes = (view.notes || []).length
      ? `<div class="ro-notes">${view.notes.map((n: string) => `<p>${esc(n)}</p>`).join('')}</div>`
      : '';
    return listHtml(table) + `<div class="ro-title">${award}${notes}</div>`;
  }
  function nextRound(next: any, name: string): string {
    // any: the next round (race.ts roChamp), whose sessions may be missing
    if (!next)
      return `<section class="ro-next done"><span class="ro-k">${esc(name)}</span><h3 class="ro-nh">The season is complete</h3></section>`;
    return `<section class="ro-next"><span class="ro-k">Next</span><h3 class="ro-nh">${esc(next.label)}${next.track ? ' · ' + esc(next.track) : ''}</h3><p class="ro-sub">${[next.date, next.cars ? 'up to ' + plural(next.cars, 'car', 'cars') : ''].filter(Boolean).map(esc).join(' · ')}</p>${
      (next.sessions || []).length
        ? `<div class="ro-ses">${next.sessions.map((x: string) => `<span>${esc(x)}</span>`).join('<i aria-hidden="true">→</i>')}</div>`
        : ''
    }</section>`;
  }

  // (2.5.3, SlotForgeRestyle.md "Photo Finish") where every car was when the winner crossed the line: a track strip with the finish line, each car of the
  // winner's lap at its place, the gap in time and, with the length of its lane, in metres (the gap at the car's own speed on its best lap). A car more
  // than a lap away, a lap or more down, or out of the race is a dimmed line without a car. o.photo: { lens: [metres per lane], unit: 'm' | 'ft' }.
  function photoFinish(f: ReturnType<typeof figures>, o: ROOptions = {}): string {
    const p = o.photo,
      rows = f.rows || [],
      w = rows[0];
    if (!p || rows.length < 2 || !w || !Number.isFinite(w.total) || w.out) return '';
    const lens = (Array.isArray(p.lens) ? p.lens : []).map(Number),
      anyLen = lens.find((x: number) => x > 0) || null,
      lenOf = (x: { lane: number | null | undefined }): number | null =>
        Number.isInteger(x.lane) && lens[x.lane!] > 0 ? lens[x.lane!] : anyLen;
    const ft = p.unit === 'ft',
      dist = (m: number) =>
        ft
          ? m < 0.3048
            ? Math.round(m * 39.3701) + ' in'
            : (m * 3.28084).toFixed(1) + ' ft'
          : m < 1
            ? Math.round(m * 100) + ' cm'
            : m.toFixed(1) + ' m';
    // every row: its gap in ms (the same laps only, the time on the track: penalties and corrections are not where the car was), the metres, and whether
    // it is on the strip (within a lap of the line). When a penalty or correction put a car behind that was on the track ahead, there is no photo.
    const raw = (x: { raw: number | null; total: number | null }) => (Number.isFinite(x.raw) ? x.raw : x.total),
      wr = raw(w)!; // (the winner's time is finite: checked above)
    if (rows.some(x => x !== w && !x.out && x.laps === w.laps && Number.isFinite(raw(x)) && raw(x)! < wr)) return '';
    const at = rows.map((x, i: number) => {
      if (i === 0) return { x, gap: 0, m: 0, on: true };
      if (x.out || x.laps !== w.laps || !Number.isFinite(raw(x))) return { x, on: false };
      const gap = raw(x)! - wr,
        len = lenOf(x),
        m = len && x.best ? (len * gap) / x.best : null,
        within = x.best ? gap <= x.best : false;
      return { x, gap, m, on: within, laps: x.best ? gap / x.best : null };
    });
    const metric = (a: (typeof at)[number]) => (anyLen ? a.m : a.gap),
      shown = at.filter(a => a.on),
      far = Math.max(anyLen ? 1.5 : 300, ...shown.map(a => Number(metric(a)) || 0));
    const line = (a: (typeof at)[number]) => {
      const x = a.x,
        c = colorOf(o, x.lane),
        has = a.m !== null && a.m !== undefined,
        back = a.laps ? (a.laps < 1.05 ? 'a lap back' : `${a.laps.toFixed(1)} laps back`) : '',
        s =
          x === w
            ? '<small>Winner</small>'
            : a.on
              ? a.gap === 0
                ? '<small>Dead heat</small>'
                : `<small${has ? ' class="t"' : ''}>${esc('+' + s3(a.gap!) + ' s')}</small>${has ? `<em>${esc(dist(a.m!))}</em>` : ''}`
              : `<small>${esc(x.out || x.gap || '')}</small>${back ? `<em>${esc(back)}</em>` : ''}`;
      const where = a.on ? Math.min(1, (Number(metric(a)) || 0) / far) : 0;
      return `<div class="ro-pfr${a.on ? '' : ' down'}"${c ? ` style="--c:${esc(c)}"` : ''}><span class="who"><span class="${posCls(x.pos)}">${esc(x.pos)}</span>${carCell(o, x.lane)}<b>${esc(brief(x.name))}</b>${s}</span><span class="ro-pfl" style="--p:${where.toFixed(3)}">${a.on ? `<i class="ro-pfcar"${c ? ` style="color:${C.inkOn(c)}"` : ''}>${Number.isInteger(x.lane) ? x.lane! + 1 : ''}</i>${x !== w ? '<i class="ro-pfgap"></i>' : ''}` : ''}</span></div>`;
    };
    // the length of a lap in the note: one length, or the shortest and the longest lane when they differ
    const used: number[] = [
        ...new Set<number>(
          rows
            .map(lenOf)
            .filter((x: any): x is number => x > 0) // any: a lap length or null (null > 0 is false, a comparison TypeScript refuses)
            .map((x: number) => Math.round(x * 100) / 100)
        )
      ],
      lapText = !used.length
        ? ''
        : used.length === 1
          ? dist(used[0]) + ' lap'
          : `${dist(Math.min(...used))} to ${dist(Math.max(...used))} a lap`;
    // the line under the strip: the first car behind the winner on the strip; a dead heat; or nobody within a lap
    const next = at.slice(1).find(a => a.on);
    const say = !next
      ? `No other car was within a lap of ${brief(w.name)} at the line.`
      : next.gap === 0
        ? `${brief(w.name)} and ${brief(next.x.name)} crossed the line together.`
        : `${brief(w.name)} beat ${brief(next.x.name)} by ${next.m !== null && next.m !== undefined ? dist(next.m) : s3(next.gap!) + ' s'}.`;
    return `<div class="ro-row hd"><h3>Photo finish</h3><span class="ro-pfnote" title="The distance is the gap in time at each car’s own speed on its best lap">${esc(say.replace(/\.$/, ''))}${lapText ? ' · ' + esc(lapText) : ''}</span></div><div class="ro-pfs" role="img" aria-label="${esc(say)}" style="--n:${Math.min(at.length, PF_ROWS)};--len:${longest(rows.slice(0, PF_ROWS).map(x => brief(x.name)))}"><i class="ro-pfline" aria-hidden="true"></i>${at.slice(0, PF_ROWS).map(line).join('')}</div>${at.length > PF_ROWS ? `<p class="ro-more">and ${at.length - PF_ROWS} more ${at.length - PF_ROWS === 1 ? 'car' : 'cars'} (in the classification)</p>` : ''}`;
  }

  // ---- the screens ----
  // Race over (a race, or the event of heats when o.event): o = { session, f (figures), kicker, champ: { view, awarded, next, name }, again, announce, saved, laneColor }
  // what the session was: a practice and a qualifying are not won (the first is the fastest, or on pole)
  const kindOf = (o: ROOptions): string => String(o.kind || ''); // (o.kind: the setup's session type)
  const KIND_WORD: Record<string, string> = { qualifying: 'takes pole', practice: 'is fastest' };
  function overHtml(o: ROOptions): string {
    const f = o.f,
      w = f.winner,
      ch = o.champ && o.champ.view && o.champ.view.state === 'race' ? o.champ : null;
    if (!w) return emptyHtml(o);
    const after = (ch && ch.view.after.drivers) || [],
      mine = after.findIndex((d: SF.ChampDriverRow) => d.name === w.name),
      leads = !!(ch && ch.awarded && mine === 0);
    const champChip = ch && after.length ? chip(ch.name, `P${mine + 1 || '–'} · ${num((after[mine] || {}).total || 0)} pts`, 'ch') : '';
    const kicker =
      (ch
        ? `<span class="ro-chk">${esc(ch.name)} · ${esc(ch.view.roundLabel || 'round ' + ch.view.round)} of ${esc(ch.view.total)}</span>`
        : '') + esc(o.kicker || '');
    const top = hero({
      kicker,
      big: w.name, // (2.7.1: a Qualy Shootout is an event of rounds that ends in a pole)
      more: (o.event && !o.shootout ? 'wins the event' : KIND_WORD[kindOf(o)] || 'wins') + (leads ? ' & leads' : ''),
      chips: champChip + (o.eventChips ? o.eventChips.slice(0, champChip ? 2 : 3).join('') : raceChips(f, o, champChip ? 2 : 3)),
      picture: pictureOf(w, w.lane),
      color: colorOf(o, w.lane),
      car: roundel(o, w.lane), // (the helmets come again from car 9: the number tells the cars apart)
      look: LOOKS.includes(o.look) ? o.look : ''
    });
    const views: View[] = [];
    const add = (id: string, name: string, html: string) => html && views.push({ id, name, html });
    // (the drivers of the championship who raced have the number of their car)
    const lanes = new Map(f.rows.map((x: { name: string; lane: number | null }) => [x.name, x.lane])),
      fight = ch && { ...ch, lanes, laneColor: o.laneColor };
    if (o.event) {
      add('result', o.shootout ? 'The rounds' : 'Standings', o.standings ? listHtml(o.standings) : '');
      if (ch) add('title', 'Title fight', champCard(ch.view, fight) + (o.tv ? '' : nextRound(ch.next, ch.name)));
      if (o.last) add('last', o.last.name, heatResult(o.last, o));
      add('heats', o.shootout ? 'Every round' : 'The heats', (o.track || []).length ? heatTrack(o.track, !!o.shootout, o) : '');
    } else {
      add('result', 'Result', tower(f.rows, { ...o, fastest: f.fastest, title: ch ? 'This race' : 'Classification' }));
      if (ch) add('title', 'Title fight', champCard(ch.view, fight) + (o.tv ? '' : nextRound(ch.next, ch.name)));
      add('photo', 'Photo finish', photoFinish(f, o));
      add('story', 'Race story', storyCard(f, o));
    }
    // (2.4.0) what the review changed: for the desk, not for the room
    if (!o.tv) add('checked', 'Changes', checkedHtml(o.checked));
    const goLabel = ch && ch.next ? `Go to ${ch.next.short || 'the next round'}` : '';
    const first = o.goPart
      ? btn('event-next', o.goPart, true)
      : goLabel
        ? btn('champ-next', goLabel, true) + btn('home', 'Back to Home')
        : btn('home', 'Back to Home', true);
    const bar = o.tv
      ? tvFoot(o.foot)
      : barHtml(mainActions({ ...o, again: o.again && !ch }, first), moreActions(o), o.saved, views, o.view); // (a championship goes on to its next session: Go to … instead of Race again)
    return `<div class="ro-screen${lookCls(o)}${KIND_WORD[kindOf(o)] ? ' ro-kind-' + esc(kindOf(o)) : ''}">${top}${viewsHtml(views, o.view)}${bar}</div>`;
  }
  // nothing to show (no driver in the standings): the actions only
  function emptyHtml(o: ROOptions): string {
    const bar = o.tv ? tvFoot(o.foot) : barHtml(mainActions(o, btn('home', 'Back to Home', true)), moreActions(o), o.saved, []);
    return `<div class="ro-screen${lookCls(o)}">${hero({ kicker: esc(o.kicker || ''), big: 'Race over', sub: 'No laps were counted.', look: o.look })}<div class="ro-views"></div>${bar}</div>`;
  }
  // the heats as a strip: done (with the winner), next, later
  // fastest (2.7.1): a Qualy Shootout, whose rounds are not won: the fastest of each round
  function heatTrack(list: SF.HeatBoardEntry[], fastest?: boolean, o: ROOptions = {}): string {
    return listHtml(
      `<ul class="ro-trk" aria-label="${fastest ? 'The rounds' : 'The heats'}" style="--n:${list.length}">${list
        .map(
          h =>
            `<li class="${h.state === 'done' ? 'done' : h.state === 'next' || h.state === 'current' ? 'next' : 'later'}"${h.state === 'next' ? ' aria-current="step"' : ''}><b>${esc(h.name)}</b><span>${h.state === 'done' && h.winner ? roundel(o, ((h.rows || []).find((y: { name?: string }) => y.name === h.winner!.name) || {}).lane) : ''}${h.state === 'done' && h.winner ? (fastest ? ((h.rows || []).some((y: { best?: number | null }) => Number(y.best) > 0) ? 'fastest: ' + esc(h.winner.name) : 'no lap') : esc(h.winner.name) + ' won') : h.again ? 'run again' : h.state === 'next' ? 'next' : '&nbsp;'}${h.state === 'done' && h.reruns ? ` <i class="ro-tag">${h.reruns === 1 ? 'Run twice' : 'Run ' + (h.reruns + 1) + ' times'}</i>` : ''}${h.state === 'done' && h.changes ? ` <i class="ro-tag">${h.changes} ${h.changes === 1 ? 'change' : 'changes'}</i>` : ''}</span></li>`
        )
        .join('')}</ul>`
    );
  }
  // (many heats: H1, H2 … above their columns)
  const shortHeat = (name: string, n: number): string =>
    n > 5 ? name.replace(/^(H)eat (\d+)$/, '$1$2').replace(/^(R)ound (\d+).*$/, '$1$2') : name;
  // the standings of an event of heats: a column per heat (the best score of every heat lit), the final, this heat's points, the total with a bar
  // rows: [{ pos, name, lane, heats: [pts|null per heat], final, add, move, total }]; o.byPoints, o.heatNames, o.showAdd, o.showMove
  function heatStandings(rows: any[], o: ROOptions = {}) {
    // any: the standings rows race.ts builds (roHeatRows; read by name)
    if (o.byBest) return bestStandings(rows, o);
    const names = o.heatNames || [],
      tops = names.map((_: string, k: number) =>
        rows.reduce((m, r) => (Number.isFinite(r.heats[k]) && r.heats[k] > m ? r.heats[k] : m), -Infinity)
      ),
      top = rows.reduce((m, r) => (Number.isFinite(r.total) && r.total > m ? r.total : m), 0);
    const list = rows.slice(0, o.limit || rows.length),
      wide = names.length + (o.showMove ? 1 : 0) + (o.showAdd ? 1 : 0) + (o.finals ? 1 : 0); // (the columns between the name and the total)
    const head = (k: number) =>
      `<tr><th colspan="2"><h3>${k ? '' : esc(o.title || 'Standings')}</h3></th>${o.showMove ? '<th class="c">Move</th>' : ''}${names.map((n: string) => `<th class="c h">${esc(shortHeat(n, names.length))}</th>`).join('')}${o.finals ? '<th class="c">Final</th>' : ''}${o.showAdd ? '<th class="r">This heat</th>' : ''}<th class="r">${o.byPoints ? 'Points' : 'Laps'}</th></tr>`;
    const body = list.map(r => {
      const c = colorOf(o, r.lane),
        mv = !o.showMove
          ? ''
          : `<td class="c">${r.move > 0 ? `<span class="ro-mv up">▲ ${r.move}</span>` : r.move < 0 ? `<span class="ro-mv dn">▼ ${-r.move}</span>` : '<span class="ro-mv eq">–</span>'}</td>`;
      return `<tr><td><span class="${posCls(r.pos, true)}">${esc(r.pos)}</span></td><td${c ? ` style="--c:${esc(c)}"` : ''}>${carCell(o, r.lane)}<b>${esc(r.name)}</b></td>${mv}${names
        .map((_: string, k: number) => {
          const v = r.heats[k];
          return `<td class="h${!Number.isFinite(v) ? ' no' : o.byPoints && v === tops[k] && v > 0 ? ' top' : ''}">${Number.isFinite(v) ? esc(num(v)) : '–'}</td>`;
        })
        .join(
          ''
        )}${o.finals ? `<td class="h">${esc(r.final || '–')}</td>` : ''}${o.showAdd ? `<td class="r">${Number.isFinite(r.add) ? `<span class="ro-plus">+${esc(num(r.add))}</span>` : ''}</td>` : ''}<td class="ro-pts" style="--w:${top > 0 ? Math.round((100 * (r.total || 0)) / top) : 0}%">${esc(num(r.total))}<i></i></td></tr>`;
    });
    // (a big field in two columns, when the columns of the heats fit in half the screen; else one list that scrolls)
    return columns(
      body,
      (part, k, two) =>
        `<table class="ro-st" style="--n:${two ? perColumn(list.length) : list.length};--hn:${names.length};--len:${longest(list.map(r => r.name))};--nw:${two ? 922 - 130 - wide * 88 : 1864 - 260 - names.length * Math.max(62, 150 - names.length * 8) - (o.showMove ? 130 : 0) - (o.finals ? 130 : 0) - (o.showAdd ? 190 : 0)}"><thead>${head(k)}</thead><tbody>${part.join('')}</tbody></table>`,
      wide <= 5
    );
  }
  // (2.7.1) a Qualy Shootout: the best lap of every round (the fastest of the round lit) and the fastest of all, with the gap to pole
  function bestStandings(rows: any[], o: ROOptions = {}) {
    // any: the standings rows race.ts builds (roHeatRows; read by name)
    const names = o.heatNames || [],
      tops = names.map((_: string, k: number) =>
        rows.reduce((m, r) => (Number.isFinite(r.heats[k]) && (m === null || r.heats[k] < m) ? r.heats[k] : m), null as number | null)
      ),
      pole = rows.find(r => Number.isFinite(r.total));
    const list = rows.slice(0, o.limit || rows.length);
    const head = (k: number) =>
      `<tr><th colspan="2"><h3>${k ? '' : esc(o.title || 'The rounds')}</h3></th>${o.showMove ? '<th class="c">Move</th>' : ''}${names.map((n: string) => `<th class="c h">${esc(shortHeat(n, names.length))}</th>`).join('')}<th class="r">Best lap</th><th class="r">Gap</th></tr>`;
    const body = list.map(r => {
      const c = colorOf(o, r.lane),
        mv = !o.showMove
          ? ''
          : `<td class="c">${r.move > 0 ? `<span class="ro-mv up">▲ ${r.move}</span>` : r.move < 0 ? `<span class="ro-mv dn">▼ ${-r.move}</span>` : '<span class="ro-mv eq">–</span>'}</td>`,
        gap = pole && r !== pole && Number.isFinite(r.total) ? '+' + ((r.total - pole.total) / 1000).toFixed(3) : '';
      return `<tr><td><span class="${posCls(r.pos, true)}">${esc(r.pos)}</span></td><td${c ? ` style="--c:${esc(c)}"` : ''}>${carCell(o, r.lane)}<b>${esc(r.name)}</b></td>${mv}${names
        .map((_: string, k: number) => {
          const v = r.heats[k];
          return `<td class="h${!Number.isFinite(v) ? ' no' : v === tops[k] ? ' top' : ''}">${Number.isFinite(v) ? esc(t(v)) : '–'}</td>`;
        })
        .join('')}<td class="r"><b>${Number.isFinite(r.total) ? esc(t(r.total)) : '–'}</b></td><td class="r">${esc(gap)}</td></tr>`;
    });
    return columns(
      body,
      (part, k, two) =>
        `<table class="ro-st ro-bestst" style="--n:${two ? perColumn(list.length) : list.length};--hn:${names.length};--len:${longest(list.map(r => r.name))};--nw:${two ? 922 - 260 - names.length * 110 - (o.showMove ? 80 : 0) : 1864 - 560 - names.length * 170 - (o.showMove ? 130 : 0)}"><thead>${head(k)}</thead><tbody>${part.join('')}</tbody></table>`,
      names.length <= 3
    );
  }
  // the result of one heat (or a final): as the classification, with the points it gave
  function heatResult(h: any, o: ROOptions = {}): string {
    // any: a heat as the result board wants it (its lanes may be null)
    const rows = h.rows || [];
    if (!rows.length) return '';
    // (a round of a Qualy Shootout is ranked by its best laps: the gap and the best lap, as a practice)
    const round = !!(o.rounds || o.shootout);
    return tower(rows, {
      laneColor: o.laneColor,
      look: o.look,
      kind: round ? 'practice' : '',
      lead: 'laps',
      points: !!o.byPoints && !round,
      fastest: h.fastest,
      title: h.name
    });
  }
  // (2.4.0, SlotForgeRestyle.md "Finalize Review") what the review changed in a race before it was saved, under its result: ck = { reruns, changes: [{ kind, name, text, from, to }] }
  const ord = (n: number | null | undefined): string =>
    Number.isInteger(n) ? n + (n! % 100 >= 11 && n! % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n! % 10] || 'th') : 'DQ';
  function checkedHtml(ck: {
    reruns?: number;
    changes?: { name: string; text: string; from: number | null; to: number | null }[];
  }): string {
    const list = (ck && ck.changes) || [];
    if (!list.length && !(ck && ck.reruns)) return '';
    const n = list.length;
    return `<div class="ro-checked"><span class="k">Result checked${n ? ` · ${n} ${n === 1 ? 'change' : 'changes'}` : ''}</span><ul>${ck.reruns ? `<li>Run again ${ck.reruns === 1 ? 'once' : ck.reruns + ' times'}: only the run that was finalized counts</li>` : ''}${list
      .map(
        (c: { name: string; text: string; from: number | null; to: number | null }) =>
          `<li><b>${esc(c.name)}</b> · ${esc(c.text)}${c.from !== c.to ? ` <em>${ord(c.from)} → ${ord(c.to)}</em>` : ''}</li>`
      )
      .join('')}</ul></div>`;
  }
  // the runs of a race that were set aside with Run again (the break before it is run again)
  function asideHtml(a: { name?: string; runs?: { result: string; changes: number }[] }): string {
    const runs = (a && a.runs) || [];
    return `<div class="ro-aside">${runs
      .map(
        (r: { result: string; changes: number }, i: number) =>
          `<p>${runs.length > 1 ? `Run ${i + 1}` : 'The first run'} is set aside: <s>${esc(r.result)}</s>${r.changes ? ` <small>(with ${r.changes} ${r.changes === 1 ? 'change' : 'changes'} made in its review)</small>` : ''}</p>`
      )
      .join('')}<p>When ${esc(
      String(a.name || '')
        .replace(/^Heat/, 'heat')
        .replace(/^Final/, 'final')
    )} is run again, only that run counts in the standings.</p></div>`;
  }
  // the break between two heats: the next heat big with its line-up as lane tiles and Start; the heats; the standings; the heat that was just driven
  // o = { kicker, next: { name, line, drivers: [{ name, car, lane, avatar, total }] }, startable, startNote, track (heat list), standings, top (the
  // first few of them, when there are more than fit under the line-up), last, byPoints, saved, view }
  function breakHtml(o: ROOptions): string {
    const nx = o.next || { name: 'The next heat', drivers: [] };
    // (up to 8 cars: large tiles with the number and the helmet; more: small tiles with the car's numbered roundel and the name)
    const many = nx.drivers.length > BIG_TILES,
      across = !many ? nx.drivers.length : nx.drivers.length > 24 ? 6 : 4;
    const tiles = nx.drivers.length
      ? `<div class="ro-lu${many ? ' ro-many' : ''}" aria-label="The line-up of ${esc(nx.name)}" style="--ln:${across};--lr:${Math.ceil(nx.drivers.length / across)};--len:${longest(nx.drivers.map((d: SF.RaceBreakDriver) => d.name))}">${nx.drivers
          .map((d: SF.RaceBreakDriver, i: number) => {
            // (no car yet: a helmet in grey)
            const c = colorOf(o, d.lane),
              noLane = !Number.isInteger(d.lane),
              cls = `ro-lt${noLane ? ' nolane' : ''}"${c ? ` style="--c:${esc(c)}"` : ''}`,
              pts = o.byPoints && Number.isFinite(d.total) ? `<span class="pt">${esc(num(d.total))} pts</span>` : '';
            if (many) return `<div class="${cls}>${carCell(o, d.lane)}<b>${esc(d.name)}</b>${pts}</div>`;
            const pic = pictureOf(d, d.lane) || pictureOf(null, i % 8);
            return `<div class="${cls}><span class="n">${Number.isInteger(d.lane) ? d.lane! + 1 : '–'}</span>${pts}${pic ? `<img src="${esc(pic)}" alt="">` : '<span class="ro-noimg"></span>'}<b>${esc(d.name)}</b><small>${esc(d.car || '')}</small></div>`;
          })
          .join('')}</div>`
      : '';
    const start = nx.name.replace(/^Heat/, 'heat').replace(/^Final/, 'final');
    const count = `<div class="ro-tvcount" data-tv-left hidden><small>Starts in</small><b></b></div>`,
      won = o.last && o.last.rows && o.last.rows[0];
    const chips =
      count +
      (won && !o.rounds ? chip(`${o.last.name} won by`, esc(brief(won.name)), 'rec') : '') +
      (o.last && o.last.fastest ? chip(`Fastest lap · ${brief(o.last.fastest.name)}`, esc(s3(o.last.fastest.time)), 'fl') : '');
    const top = hero({
      kicker: esc(o.kicker || ''),
      big: nx.name,
      more: o.again ? 'run again' : 'next up',
      sub: o.startable || o.tv ? esc(nx.line || '') : esc(o.startNote || nx.line || ''),
      chips,
      color: 'var(--accent)',
      look: LOOKS.includes(o.look) ? o.look : ''
    });
    const picks = o.picks && !o.tv ? `<div class="ro-picks" id="ro-picks"></div>` : '';
    const views: View[] = [];
    const add = (id: string, name: string, html: string) => html && views.push({ id, name, html });
    add(
      'next',
      o.rounds ? 'Next round' : 'Next heat',
      `${tiles}${picks}${o.top || o.standings ? `<div class="ro-mini">${listHtml(o.top || o.standings)}</div>` : ''}`
    );
    if (o.aside) add('last', 'Set aside', asideHtml(o.aside));
    else if (o.last) add('last', o.last.name, heatResult(o.last, o));
    if (o.top || (o.standings && !o.tv)) add('standings', 'Standings', listHtml(o.standings));
    add('heats', o.rounds ? 'Every round' : 'The heats', (o.track || []).length ? heatTrack(o.track, !!o.rounds, o) : '');
    if (!o.tv && o.last) add('checked', 'Changes', checkedHtml(o.last.checked));
    const main =
        (o.startable
          ? `<button type="button" class="btn primary ro-start" data-ro="start" title="Space starts it too">Start ${esc(start)}</button>`
          : '') +
        btn('screen', 'Show the race screen') +
        btn('heatprint', o.rounds ? 'Print the rounds' : 'Print the heat list'),
      more = `<button type="button" class="btn ro-quietdanger" data-ro="endevent">${o.rounds ? 'End the shootout…' : 'End the event…'}</button>`;
    return `<div class="ro-screen brk${lookCls(o)}">${top}${viewsHtml(views, o.view)}${o.tv ? tvFoot(o.foot) : barHtml(main, more, o.saved, views, o.view)}</div>`;
  }

  // (the second screen) the line along the bottom: a small kicker, what comes next in Barlow, and the name of the app on the right
  function tvFoot(f: { kicker?: string; items?: { cls?: string; text: string }[]; note?: string } | null | undefined): string {
    if (!f) return '';
    return `<div class="ro-tvfoot"><span class="k">${esc(f.kicker || '')}</span>${(f.items || []).map((x: { cls?: string; text: string }) => `<b class="${esc(x.cls || '')}">${esc(x.text)}</b>`).join('')}${f.note ? `<span class="n">${esc(f.note)}</span>` : ''}<span class="r">SlotForge Grid</span></div>`;
  }
  // the screens for the second screen (the Live Race window): the same, without the buttons, on one 16:9 screen (.ro-tv), the line along the bottom
  // (2026-12) the shareable result card: one picture of 1080 x 1350 (a portrait post) in the look of Grand Prix TV: the winner big with the
  // helmet, every finisher with the lane bar and the gap, the fastest lap on purple, the race, the track and the date. A static page (no
  // script): the main process turns it into a PNG. o: { f (figures), title, track, date, laneColor, picture (a data: URL or nothing) }
  function shareCardHtml(o: ROOptions): string {
    const f = o.f || {},
      w = f.winner,
      all: any[] = f.rows || [], // any: a row of figures()
      rows = all.slice(0, SHARE_ROWS), // (SlotForge Grid: the top 10, then "and N more")
      more = all.length - rows.length,
      n = Math.max(1, rows.length + (more > 0 ? 1 : 0)),
      rowH = Math.max(40, Math.min(78, Math.floor(536 / n) - 8));
    const lane = (x: any) => esc(colorOf(o, x.lane) || '#8f98a3'); // any: a row of figures()
    // the car: its number on its colour; from car 21 with stripes and a ring (the colour comes back)
    const num = (x: any) =>
      // any: a row of figures()
      C.isSlot(x.lane)
        ? `<i class="c${C.repeats(x.lane) ? ' ring' : ''}" style="background-color:${lane(x)};color:${C.inkOn(colorOf(o, x.lane) || '#8f98a3')}">${x.lane + 1}</i>`
        : `<i class="c" style="background-color:${lane(x)}"></i>`;
    const right = (x: any, i: number) =>
      // any: a row of figures()
      x.out ? esc(x.out) : i === 0 ? esc(t(x.total)) : esc(x.gap || '–');
    const list =
      rows
        .map(
          (x, i) =>
            `<div class="r${i === 0 ? ' p1' : ''}" style="height:${rowH}px;font-size:${Math.round(Math.min(34, rowH * 0.5))}px"><b class="p">${esc(x.pos)}</b>${num(x)}<span class="n">${esc(x.name)}</span><span class="v">${right(x, i)}</span></div>`
        )
        .join('') + (more > 0 ? `<div class="more" style="height:${rowH}px">and ${more} more</div>` : '');
    const fast = f.fastest
      ? `<div class="fl"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/></svg></span><span class="n">Fastest lap · ${esc(f.fastest.name)}</span><span class="v">${esc(t(f.fastest.time))}</span></div>`
      : '';
    const pic = /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(o.picture || '')
      ? `<img class="helm" src="${o.picture}" alt="">`
      : '';
    return `<!doctype html><html><head><meta charset="utf-8"><style>/*SF-CARD-FONTS*/
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1350px;overflow:hidden}
body{font-family:'SF Titillium',sans-serif;color:#fff;background:#1a1d23 linear-gradient(170deg,#2c3038 0%,#1a1d23 45%,#2e3239 78%,#1e2126 100%);position:relative}
.top{position:absolute;left:56px;top:56px;right:56px;height:86px;display:flex;align-items:center;background:#fff;color:#15151e;border-radius:4px;box-shadow:inset 18px 0 0 #e10600;padding:0 34px 0 46px}
.top b{font-weight:900;font-size:40px;letter-spacing:.02em;text-transform:uppercase;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.top span{font-weight:700;font-size:22px;letter-spacing:.16em;color:#606066;text-transform:uppercase;white-space:nowrap}
.hero{position:absolute;left:56px;right:56px;top:166px;height:400px;border-radius:4px;overflow:hidden;background:rgba(21,21,30,.86)}
.helm{position:absolute;right:0;top:0;height:400px;width:400px;object-fit:cover;background:#ece6da}
.hero .bar{position:absolute;left:0;top:0;bottom:0;width:14px;background:${w ? lane(w) : '#8f98a3'}}
.hero .k{position:absolute;left:52px;top:44px;font-weight:700;font-size:24px;letter-spacing:.18em;color:#9b9ba8;text-transform:uppercase}
.hero .pp{position:absolute;left:46px;top:70px;font-weight:900;font-size:190px;line-height:1}
.hero .w{position:absolute;left:52px;bottom:96px;right:430px;font-weight:900;font-size:68px;line-height:1;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hero .s{position:absolute;left:54px;bottom:50px;right:430px;font-weight:600;font-size:26px;color:#cfcfd8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.list{position:absolute;left:56px;right:56px;top:590px;display:flex;flex-direction:column;gap:8px}
.r{display:grid;grid-template-columns:86px auto 1fr auto;align-items:center;background:rgba(21,21,30,.86);border-radius:4px;overflow:hidden;font-size:34px}
.r .p{height:100%;display:grid;place-items:center;font-weight:700}
.r.p1 .p{background:#fff;color:#15151e}
.r i.c{height:2em;width:2em;margin-left:14px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-weight:800;font-size:.75em;line-height:1}
.r i.c.ring{background-image:repeating-linear-gradient(135deg,transparent 0 6px,rgba(0,0,0,.38) 6px 10px);box-shadow:inset 0 0 0 3px #fff;color:#fff!important;text-shadow:0 0 4px #000}
.more{display:flex;align-items:center;padding-left:24px;font-weight:700;font-size:28px;letter-spacing:.06em;text-transform:uppercase;color:#9b9ba8;background:rgba(21,21,30,.6);border-radius:4px}
.r .n{padding-left:24px;font-weight:700;text-transform:uppercase;letter-spacing:.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.r .v{padding:0 28px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.fl{position:absolute;left:56px;right:56px;bottom:142px;height:82px;display:grid;grid-template-columns:82px 1fr auto;align-items:center;background:rgba(21,21,30,.86);border-radius:4px;overflow:hidden;font-size:32px}
.fl .ic{height:100%;display:grid;place-items:center;background:#a44bf5}.fl svg{width:44px;height:44px}
.fl .n{padding-left:24px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fl .v{padding:0 28px;font-weight:700;color:#d2b0ff;font-variant-numeric:tabular-nums}
.foot{position:absolute;left:56px;right:56px;bottom:44px;display:flex;justify-content:space-between;align-items:flex-end;font-size:22px;font-weight:700;letter-spacing:.14em;color:#9b9ba8;text-transform:uppercase}
.foot b{display:block;color:#fff;font-size:28px;letter-spacing:.04em}
</style></head><body>
<div class="top"><b>${esc(o.title || 'Race result')}</b><span>Result</span></div>
<div class="hero"><i class="bar"></i>${pic}<div class="k">Winner</div><div class="pp">P1</div><div class="w">${esc(w ? w.name : '')}</div><div class="s">${esc([w && w.car, w && w.total ? t(w.total) : ''].filter(Boolean).join(' · '))}</div></div>
<div class="list">${list}</div>
${fast}
<div class="foot"><div><b>${esc(o.track || '')}</b>${esc(o.date || '')}</div><div>SlotForge Grid</div></div>
</body></html>`;
  }
  // (2026-12) the look of the screens after a race: Customization › Race Results Screen. 'follow' (the standard): the theme of the layout the race
  // used; 'classic'; or a widget theme's own look
  const LOOKS = ['endurance', 'nightrace', 'heritage', 'grandprix'];
  const lookOf = (setting: unknown, layoutTheme: unknown): string => {
    const s = typeof setting === 'string' ? setting : 'follow';
    if (s === 'classic') return '';
    if (LOOKS.includes(s)) return s;
    return typeof layoutTheme === 'string' && LOOKS.includes(layoutTheme) ? layoutTheme : '';
  };
  const lookCls = (o: ROOptions | null | undefined): string => (o && LOOKS.includes(o.look) ? ` rot rot-${o.look}` : '');
  const tvHtml = (kind: string, o: ROOptions): string =>
    `<div class="ro-host ro-tv">${kind === 'break' ? breakHtml({ ...o, tv: true }) : overHtml({ ...o, tv: true })}</div>`;

  const api = {
    LOOKS,
    lookOf,
    tvHtml,
    shareCardHtml,
    tvFoot,
    chip,
    brief,
    show,
    figures,
    overHtml,
    breakHtml,
    heatStandings,
    heatResult,
    heatTrack,
    checkedHtml,
    asideHtml,
    champCard,
    nextRound,
    tower,
    storyCard,
    photoFinish,
    raceChips,
    pictureOf,
    hero
  };
  root.RaceOver = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RaceOver: typeof RaceOverLib;
