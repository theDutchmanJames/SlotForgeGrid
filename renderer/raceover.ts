// After the race (2.4.0, SlotForgeRestyle.md "Chequered Flag"): the screens the race page shows when a race is over, like the graphics of a race
// broadcast. Race over (the winner big, with the lane's helmet, the highlights, the actions; the classification as a timing tower and the race story),
// the same with the title fight of a championship next to it (as big as the race), the break between two heats (the next heat and its line-up,
// the standings with a column per heat) and Event over (the last heat or final is done). Pure: it works out the figures and builds HTML; race.js
// gives it what it knows and wires the buttons (data-ro="...").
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
  // (SlotForge Digital, phase 4) the car roundel: its number on its colour (a pattern from car 21)
  const roundel = (o: ROOptions | null | undefined, lane: number | null | undefined, size?: string): string =>
    C.isSlot(lane) ? C.roundel(lane, colorOf(o, lane), size ? { size } : {}) : '';
  // the rows of the classification up to which it is one column; more: two columns side by side (impact study §11.8)
  const ONE_COLUMN = 20;
  const SHARE_ROWS = 10; // (the result card: the top 10, then "and N more")
  const PF_ROWS = 12; // (the photo finish of a big field: the first 12 cars, the rest are in the classification)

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
      gap: RR.gapText(session, all, i),
      out: x.dq ? 'Disqualified' : x.retired ? 'Retired' : ''
    }));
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
  // the band on top: a chequered strip, the kicker, the headline (the second part grey), what happened, the highlights, the picture with its place, the actions
  function hero({
    kicker,
    big,
    more,
    sub,
    chips,
    picture,
    place,
    bar,
    saved
  }: {
    kicker?: string;
    big?: string;
    more?: string;
    sub?: string;
    chips?: string;
    picture?: string;
    place?: unknown;
    bar?: string;
    saved?: unknown;
  }): string {
    return `<div class="ro-hero"><div class="ro-chq" aria-hidden="true"></div><div class="ro-hin"><div class="ro-words"><div class="ro-k">${kicker}</div><h2 class="ro-big">${esc(big)}${more ? ` <em>${esc(more)}</em>` : ''}</h2>${sub ? `<p class="ro-sub">${sub}</p>` : ''}${chips ? `<div class="ro-chips">${chips}</div>` : ''}</div>${
      picture
        ? `<div class="ro-helm" aria-hidden="true">${place ? `<span class="ro-place p${esc(place)}">${esc(place)}</span>` : ''}<img src="${esc(picture)}" alt=""></div>`
        : ''
    }</div><div class="ro-bar" role="group" aria-label="What next">${bar}${saved ? `<span class="ro-saved" role="status">${saved}</span>` : ''}</div></div>`;
  }
  const btn = (act: string, label: string, primary?: boolean): string =>
    `<button type="button" class="btn${primary ? ' primary' : ''}" data-ro="${act}">${esc(label)}</button>`;
  const card = (title: string, note: string, body: string, cls?: string): string =>
    `<section class="ro-card${cls ? ' ' + cls : ''}"><div class="ro-ch"><h3>${esc(title)}</h3>${note ? `<small>${note}</small>` : ''}</div>${body}</section>`;
  // the classification as a timing tower: the place in gold, silver or bronze, the lane stripe and helmet, laps, time, the gap, the best lap (purple: the fastest of all)
  // (SlotForge Digital, phase 4) the car is its roundel; more than 8 rows are compact; more than 20 stand in two columns (places 1-20, 21 on)
  function tower(rows: any[], o: ROOptions = {}): string {
    // any: rows of figures (their avatar and laps are read loosely)
    const fast = o.fastest ? o.fastest.time : null,
      many = rows.length > 8,
      two = rows.length > ONE_COLUMN;
    const head = `<div class="ro-row hd" aria-hidden="true"><span>Pos</span><span></span><span></span><span>Driver</span><span class="r">Laps</span><span class="r">Time</span><span class="r">Gap</span><span class="r">Best</span></div>`;
    const one = (list: any[]) =>
      // any: rows of figures
      `<div class="ro-tower${many ? ' ro-many' : ''}" role="table" aria-label="Classification${two ? ', places ' + list[0].pos + ' to ' + list[list.length - 1].pos : ''}">${head}${list
        .map(x => {
          const c = colorOf(o, x.lane),
            pic = pictureOf(x, x.lane),
            car = o.compact ? x.car.replace(/\s+#\d+$/, '') : x.car;
          return `<div class="ro-row" role="row"${c ? ` style="--c:${esc(c)}"` : ''}><span class="ro-pos p${esc(x.pos)}" role="cell">${esc(x.pos)}</span>${roundel(o, x.lane) ? `<span class="ro-car" role="cell">${roundel(o, x.lane)}</span>` : '<span class="ro-str" aria-hidden="true"></span>'}${pic ? `<img class="ro-av" src="${esc(pic)}" alt="">` : '<span></span>'}<span class="ro-nm" role="cell"><b>${esc(x.name)}</b><small>${esc(car)}${x.out ? (car ? ' · ' : '') + esc(x.out) : ''}</small></span><span class="r" role="cell">${esc(x.laps ?? '–')}</span><span class="r" role="cell">${esc(t(x.total))}</span><span class="ro-gap${x.gap ? '' : ' lead'}" role="cell">${esc(x.gap || (x.pos === 1 ? 'Winner' : '–'))}</span><span class="ro-best${fast && x.best === fast ? ' fl' : ''}" role="cell">${esc(x.best ? s3(x.best) : '–')}</span></div>`;
        })
        .join('')}</div>`;
    return two ? `<div class="ro-towers">${one(rows.slice(0, ONE_COLUMN))}${one(rows.slice(ONE_COLUMN))}</div>` : one(rows);
  }
  // the race story: the place of every driver after every lap, in lane colours, and the moments under it
  function storyCard(f: ReturnType<typeof figures>, o: ROOptions = {}): string {
    const S = f.story;
    if (!S) return '';
    const W = 520,
      n = S.n,
      H = Math.max(110, Math.min(220, 40 * n)),
      L = 26,
      T = 12,
      B = 20,
      pw = W - L - 10,
      ph = H - T - B;
    const x = (k: number) => L + (S.K === 1 ? 0 : (k * pw) / (S.K - 1)),
      y = (p: number) => T + (n === 1 ? 0 : ((p - 1) * ph) / (n - 1));
    const step = S.K > 150 ? 25 : S.K > 60 ? 10 : 5;
    let svg = `<svg class="ro-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="The place of every driver after every lap">`;
    for (let p = 1; p <= n; p++)
      svg += `<line class="ro-gl" x1="${L}" x2="${W - 10}" y1="${y(p)}" y2="${y(p)}"/><text class="ro-yl" x="${L - 8}" y="${y(p) + 4}">${p}</text>`;
    for (let k = 0; k < S.K; k++)
      if (k === 0 || (k + 1) % step === 0) svg += `<text class="ro-xl" x="${x(k).toFixed(1)}" y="${H - 4}">${k + 1}</text>`;
    const colours = f.per.map(
      (_p: unknown, i: number) =>
        colorOf(o, Number.isInteger(f.rows[i] && f.rows[i].lane) ? f.rows[i].lane : i) || PALETTE[i % PALETTE.length]
    );
    for (let i = S.pos.length - 1; i >= 0; i--) {
      const pts = S.pos[i].map((r: number, k: number) => (r ? `${x(k).toFixed(1)},${y(r).toFixed(1)}` : '')).filter(Boolean);
      if (pts.length)
        svg += `<polyline class="ro-ln${i === 0 ? ' win' : ''}" points="${pts.join(' ')}" style="stroke:${esc(colours[i])}"/>`;
    }
    svg += '</svg>';
    const names = f.per.map(
      (p: { x: { asTeam?: boolean; teamName?: string; driverName?: string } }) => (p.x.asTeam && p.x.teamName) || p.x.driverName
    );
    const legend = `<div class="ro-legend">${names.map((nm: string, i: number) => `<span style="--c:${esc(colours[i])}">${esc(nm)}</span>`).join('')}</div>`;
    const moments = f.moments.length
      ? `<ul class="ro-mom">${f.moments.map((m: { lap: number; who: number; text: string; kind?: string }) => `<li class="${esc(m.kind || '')}"><span class="lap">Lap ${esc(m.lap)}</span><i style="--c:${esc(colours[m.who] || 'var(--muted)')}"></i><span>${esc(m.text)}</span></li>`).join('')}</ul>`
      : '';
    return card('Race story', 'place on every lap', svg + legend + moments, 'ro-story');
  }
  // the highlights of a race, as chips: the fastest lap (purple), a new track record (gold), lead changes, laps
  function raceChips(f: ReturnType<typeof figures>): string {
    return (
      (f.fastest ? chip('Fastest lap', `${esc(s3(f.fastest.time))} · ${esc(f.fastest.name)}`, 'fl') : '') +
      (f.record ? chip('Track record', `${esc(s3(f.record.now))} · ${f.record.before ? 'new' : 'first'}`, 'rec') : '') +
      (f.story && f.story.n > 1 && f.changes ? chip('Lead changes', esc(f.changes)) : '') +
      chip('Laps', esc(f.laps))
    );
  }
  // what the winner did, in one line: car, lane, laps and time, the margin
  function winLine(f: any, o: ROOptions = {}): string {
    // any: figures (the winner's lane and laps are read loosely)
    const w = f.winner;
    if (!w) return '';
    const second = f.rows[1];
    return [
      w.car && esc(w.car),
      Number.isInteger(w.lane) ? roundel(o, w.lane, 'sm') || 'car ' + (w.lane + 1) : '',
      w.laps !== undefined ? `${esc(plural(w.laps, 'lap', 'laps'))} in <b>${esc(t(w.total))}</b>` : '',
      second && second.gap ? `<b>${esc(second.gap.replace(/^\+/, ''))}</b> ahead of ${esc(second.name)}` : ''
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const actionsBar = (o: ROOptions, first: string): string =>
    first +
    (o.again ? btn('again', o.shootout ? 'Run the shootout again' : o.event ? 'Run the event again' : 'Race again') : '') +
    btn('print', 'Print the race report') +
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
    const cols = view.after.cols || [],
      at = view.round - 1,
      rounds = view.total || cols.length;
    const track = `<ul class="ro-trk ch" aria-label="The rounds">${Array.from({ length: rounds }, (_, i) => `<li class="${i <= at ? 'done' : i === at + 1 ? 'next' : 'later'}"><b>R${i + 1}</b></li>`).join('')}</ul>`;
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
    const pod = after
      .slice(0, 3)
      .map(
        (d: SF.ChampDriverRow) =>
          `<div class="ro-pc p${esc(d.pos)}"><div class="t"><i>${esc(d.pos)}</i><b>${esc(d.name)}</b></div><div class="v">${esc(num(d.total))} <small>pts</small></div><div class="d">${mv(d)} <span>${esc(gapOf(d))}</span> ${plus(d)}</div></div>`
      )
      .join('');
    // (a big roster: everyone with points (at least three rows); the drivers without a point are one line)
    const shown = after.filter(
        (d: SF.ChampDriverRow, i: number) => i < 3 || (gain.get(d.id) && gain.get(d.id)!.change) || Number(d.total) > 0
      ),
      zero = after.length - shown.length;
    const table = `<table class="ro-st"><thead><tr><th>Pos</th><th>Driver</th><th class="c">Move</th><th class="r">This race</th><th class="r">Total</th></tr></thead><tbody>${shown
      .map(
        (d: SF.ChampDriverRow) =>
          `<tr><td><span class="ro-pos sm p${esc(d.pos)}">${esc(d.pos)}</span></td><td><b>${esc(d.name)}</b> <small class="ro-mut">${esc(d.pos === 1 ? '' : gapOf(d))}</small></td><td class="c">${mv(d)}</td><td class="r">${plus(d)}</td><td class="ro-pts" style="--w:${top > 0 ? Math.round((100 * d.total) / top) : 0}%">${esc(num(d.total))}<i></i></td></tr>`
      )
      .join(
        ''
      )}</tbody></table>${zero ? `<p class="ro-more">${esc(plural(zero, 'more driver', 'more drivers'))} without points yet</p>` : ''}`;
    const award = o.awarded
      ? `<div class="ro-aw" role="status"><span>✓ The points of this race are in the standings</span>${btn('champ-undo', 'Undo')}<button type="button" class="btn ro-quietdanger" data-ro="champ-off">Do not count this race</button></div>`
      : `<div class="ro-aw wait" role="status"><span>These points are not in the standings yet</span>${btn('champ-award', 'Award these points', true)}<button type="button" class="btn ro-quietdanger" data-ro="champ-off">Do not count this race</button></div>`;
    const notes = (view.notes || []).length
      ? `<div class="ro-notes">${view.notes.map((n: string) => `<p>${esc(n)}</p>`).join('')}</div>`
      : '';
    return card(
      'Title fight',
      `${esc(view.name)} · after ${esc(view.roundLabel || 'round ' + view.round)} of ${esc(rounds)}`,
      track + `<div class="ro-pod">${pod}</div>` + table + award + notes,
      'ro-title'
    );
  }
  function nextRound(next: any, name: string): string {
    // any: the next round (race.ts roChamp), whose sessions may be missing
    if (!next)
      return `<section class="ro-next done"><div><div class="ro-k">${esc(name)}</div><h3 class="ro-nh">The season is complete</h3><p class="ro-sub">Every round is driven. The final standings are in Database › Results › Championships.</p></div></section>`;
    return `<section class="ro-next"><div><div class="ro-k">Next in ${esc(name)}</div><h3 class="ro-nh">${esc(next.label)}${next.track ? ' · ' + esc(next.track) : ''}</h3><p class="ro-sub">${[next.date, next.lanes ? plural(next.lanes, 'lane', 'lanes') : ''].filter(Boolean).map(esc).join(' · ')}</p>${
      (next.sessions || []).length
        ? `<div class="ro-ses">${next.sessions.map((s: string) => `<span>${esc(s)}</span>`).join('<i aria-hidden="true">→</i>')}</div>`
        : ''
    }</div><p class="ro-sub ro-nhint">${esc(next.goLabel || 'Go to the next round')} opens Home with its first session loaded.</p></section>`;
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
                : `<small${has ? ' class="t"' : ''}>${esc('+' + s3(a.gap!) + ' s')}</small>${has ? `<em>${esc(dist(a.m!))} behind</em>` : ''}`
              : `<small>${esc(x.out || x.gap || '')}</small>${back ? `<em>${esc(back)}</em>` : ''}`;
      const where = a.on ? Math.min(1, (Number(metric(a)) || 0) / far) : 0;
      return `<div class="ro-pfr${a.on ? '' : ' down'}"${c ? ` style="--c:${esc(c)}"` : ''}><span class="who"><span class="ro-pos p${esc(x.pos)}">${esc(x.pos)}</span><b>${esc(x.name)}</b>${s}</span><span class="ro-pfl" style="--p:${where.toFixed(3)}">${a.on ? `<i class="ro-pfcar"></i>${x !== w ? '<i class="ro-pfgap"></i>' : ''}` : ''}</span></div>`;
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
          : `lanes ${dist(Math.min(...used))} to ${dist(Math.max(...used))}`;
    // the line under the strip: the first car behind the winner on the strip; a dead heat; or nobody within a lap
    const next = at.slice(1).find(a => a.on);
    const say = !next
      ? `No other car was within a lap of ${w.name} at the line.`
      : next.gap === 0
        ? `${w.name} and ${next.x.name} crossed the line together.`
        : `${w.name} beat ${next.x.name} by ${next.m !== null && next.m !== undefined ? dist(next.m) : s3(next.gap!) + ' s'}.`;
    return card(
      'Photo finish',
      `where every car was when ${esc(w.name)} crossed the line${lapText ? ' · ' + esc(lapText) : ''}`,
      `<div class="ro-pfs" role="img" aria-label="${esc(say)}"><i class="ro-pfline" aria-hidden="true"></i><span class="ro-pffin" aria-hidden="true">Finish</span>${at.slice(0, PF_ROWS).map(line).join('')}</div>${at.length > PF_ROWS ? `<p class="ro-more">and ${at.length - PF_ROWS} more ${at.length - PF_ROWS === 1 ? 'car' : 'cars'} (in the classification)</p>` : ''}<p class="ro-pfnote">${esc(say)}${anyLen ? ' The distance is the gap in time at each car’s own speed on its best lap.' : ''}</p>`,
      'ro-pf'
    );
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
    const leadsNow = ch && (ch.view.after.drivers || [])[0],
      leads = !!(leadsNow && w && leadsNow.name === w.name && ch.awarded);
    const champChip =
      ch && leadsNow
        ? chip(
            ch.name,
            `P${(ch.view.after.drivers || []).findIndex((d: SF.ChampDriverRow) => d.name === w.name) + 1 || '–'} · ${num(((ch.view.after.drivers || []).find((d: SF.ChampDriverRow) => d.name === w.name) || {}).total || 0)} pts`,
            'ch'
          )
        : '';
    const goLabel = ch && ch.next ? `Go to ${ch.next.short || 'the next round'}` : '';
    const first = goLabel ? btn('champ-next', goLabel, true) + btn('home', 'Back to Home') : btn('home', 'Back to Home', true);
    const kicker =
      (ch
        ? `<span class="ro-chk">${esc(ch.name)} · ${esc(ch.view.roundLabel || 'round ' + ch.view.round)} of ${esc(ch.view.total)}</span> · `
        : '') + esc(o.kicker || '');
    const top = hero({
      kicker,
      big: o.event && !o.shootout ? w.name : `${w.name} ${KIND_WORD[kindOf(o)] || 'wins'}`, // (2.7.1: a Qualy Shootout is an event of rounds that ends in a pole)
      more: o.shootout ? (leads ? '& leads' : '') : o.event ? 'wins the event' : leads ? '& leads' : '',
      sub: o.eventLine || winLine(f, o),
      chips: champChip + (o.eventChips || raceChips(f)),
      picture: pictureOf(w, w.lane),
      place: 1,
      bar: actionsBar({ ...o, again: o.again && !ch }, first), // (a championship goes on to its next session: Go to … instead of Race again)
      saved: o.saved
    });
    const left = o.event
      ? o.standingsCard
      : card(
          ch ? 'This race' : 'Classification',
          esc(o.note || ''),
          tower(f.rows, { ...o, fastest: f.fastest, compact: !!ch }) + checkedHtml(o.checked)
        );
    const right = ch
      ? champCard(ch.view, ch)
      : o.event
        ? o.finalCard || card('Highlights', '', `<div class="ro-chips">${raceChips(f)}</div>`)
        : storyCard(f, o) || card('Highlights', '', `<div class="ro-chips">${raceChips(f)}</div>`);
    const photo = o.event || o.tv ? '' : photoFinish(f, o); // (2.5.3: not on the second screen, its screen has no room to spare)
    const wide = !o.event && (f.rows || []).length > ONE_COLUMN; // (two columns of the classification: the card takes the width, the story goes under it)
    return `<div class="ro-screen${lookCls(o)}${KIND_WORD[kindOf(o)] ? ' ro-kind-' + esc(kindOf(o)) : ''}${wide ? ' ro-field' : ''}">${top}${o.event ? o.trackCard || '' : ''}${photo}<div class="ro-main${ch ? ' eq' : ''}${wide ? ' ro-wide' : ''}">${left}${right}</div>${ch && !o.tv ? nextRound(ch.next, ch.name) : ''}${o.tv ? tvFoot(o.foot) : ''}</div>`;
  }
  // nothing to show (no driver in the standings): the actions only
  function emptyHtml(o: ROOptions): string {
    return `<div class="ro-screen${lookCls(o)}">${hero({ kicker: esc(o.kicker || ''), big: 'Race over', sub: 'No laps were counted.', bar: actionsBar({ ...o, again: o.again }, btn('home', 'Back to Home', true)), saved: o.saved })}</div>`;
  }
  // the heats as a strip: done (with the winner), next, later
  // fastest (2.7.1): a Qualy Shootout, whose rounds are not won: the fastest of each round
  function heatTrack(list: SF.HeatBoardEntry[], fastest?: boolean): string {
    return `<section class="ro-card ro-heats"><ul class="ro-trk" aria-label="${fastest ? 'The rounds' : 'The heats'}">${list
      .map(
        h =>
          `<li class="${h.state === 'done' ? 'done' : h.state === 'next' || h.state === 'current' ? 'next' : 'later'}"${h.state === 'next' ? ' aria-current="step"' : ''}><b>${esc(h.name)}</b><span>${h.state === 'done' && h.winner ? (fastest ? ((h.rows || []).some((y: { best?: number | null }) => Number(y.best) > 0) ? 'fastest: ' + esc(h.winner.name) : 'no lap') : esc(h.winner.name) + ' won') : h.again ? 'run again' : h.state === 'next' ? 'next' : '&nbsp;'}${h.state === 'done' && h.reruns ? ` <i class="ro-tag">${h.reruns === 1 ? 'Run twice' : 'Run ' + (h.reruns + 1) + ' times'}</i>` : ''}${h.state === 'done' && h.changes ? ` <i class="ro-tag">${h.changes} ${h.changes === 1 ? 'change' : 'changes'}</i>` : ''}</span></li>`
      )
      .join('')}</ul></section>`;
  }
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
    const head = `<tr><th>Pos</th><th>Driver</th>${o.showMove ? '<th class="c">Move</th>' : ''}${names.map((n: string) => `<th class="c">${esc(n)}</th>`).join('')}${o.finals ? '<th class="c">Final</th>' : ''}${o.showAdd ? '<th class="r">This heat</th>' : ''}<th class="r">${o.byPoints ? 'Points' : 'Laps'}</th></tr>`;
    const body = rows
      .map(r => {
        const c = colorOf(o, r.lane),
          mv = !o.showMove
            ? ''
            : `<td class="c">${r.move > 0 ? `<span class="ro-mv up">▲ ${r.move}</span>` : r.move < 0 ? `<span class="ro-mv dn">▼ ${-r.move}</span>` : '<span class="ro-mv eq">–</span>'}</td>`;
        return `<tr><td><span class="ro-pos sm p${esc(r.pos)}">${esc(r.pos)}</span></td><td${c ? ` style="--c:${esc(c)}"` : ''}><span class="ro-dot"></span><b>${esc(r.name)}</b></td>${mv}${names
          .map((_: string, k: number) => {
            const v = r.heats[k];
            return `<td class="h${!Number.isFinite(v) ? ' no' : o.byPoints && v === tops[k] && v > 0 ? ' top' : ''}">${Number.isFinite(v) ? esc(num(v)) : '–'}</td>`;
          })
          .join(
            ''
          )}${o.finals ? `<td class="h">${esc(r.final || '–')}</td>` : ''}${o.showAdd ? `<td class="r">${Number.isFinite(r.add) ? `<span class="ro-plus">+${esc(num(r.add))}</span>` : ''}</td>` : ''}<td class="ro-pts" style="--w:${top > 0 ? Math.round((100 * (r.total || 0)) / top) : 0}%">${esc(num(r.total))}<i></i></td></tr>`;
      })
      .join('');
    return `<table class="ro-st">${head}${body}</table>`;
  }
  // (2.7.1) a Qualy Shootout: the best lap of every round (the fastest of the round lit) and the fastest of all, with the gap to pole
  function bestStandings(rows: any[], o: ROOptions = {}) {
    // any: the standings rows race.ts builds (roHeatRows; read by name)
    const names = o.heatNames || [],
      tops = names.map((_: string, k: number) =>
        rows.reduce((m, r) => (Number.isFinite(r.heats[k]) && (m === null || r.heats[k] < m) ? r.heats[k] : m), null as number | null)
      ),
      pole = rows.find(r => Number.isFinite(r.total));
    const head = `<tr><th>Pos</th><th>Driver</th>${o.showMove ? '<th class="c">Move</th>' : ''}${names.map((n: string) => `<th class="c">${esc(n)}</th>`).join('')}<th class="r">Best lap</th><th class="r">Gap</th></tr>`;
    const body = rows
      .map(r => {
        const c = colorOf(o, r.lane),
          mv = !o.showMove
            ? ''
            : `<td class="c">${r.move > 0 ? `<span class="ro-mv up">▲ ${r.move}</span>` : r.move < 0 ? `<span class="ro-mv dn">▼ ${-r.move}</span>` : '<span class="ro-mv eq">–</span>'}</td>`,
          gap = pole && r !== pole && Number.isFinite(r.total) ? '+' + ((r.total - pole.total) / 1000).toFixed(3) : '';
        return `<tr><td><span class="ro-pos sm p${esc(r.pos)}">${esc(r.pos)}</span></td><td${c ? ` style="--c:${esc(c)}"` : ''}><span class="ro-dot"></span><b>${esc(r.name)}</b></td>${mv}${names
          .map((_: string, k: number) => {
            const v = r.heats[k];
            return `<td class="h${!Number.isFinite(v) ? ' no' : v === tops[k] ? ' top' : ''}">${Number.isFinite(v) ? esc(t(v)) : '–'}</td>`;
          })
          .join('')}<td class="r"><b>${Number.isFinite(r.total) ? esc(t(r.total)) : '–'}</b></td><td class="r">${esc(gap)}</td></tr>`;
      })
      .join('');
    return `<table class="ro-st ro-best">${head}${body}</table>`;
  }
  // the result of one heat (or a final) as a result board: the winner in a gold lower third, the others with the gap and the points
  function heatResult(h: any, o: ROOptions = {}): string {
    // any: a heat as the result board wants it (its lanes may be null)
    const rows = h.rows || [];
    if (!rows.length) return '';
    const w = rows[0],
      wc = colorOf(o, w.lane);
    const pts = (r: { points?: number }) =>
      o.byPoints && Number.isFinite(r.points) ? `<span class="ro-plus">+${esc(num(r.points))}</span>` : '';
    return `<div class="ro-wb"><div class="w"${wc ? ` style="--c:${esc(wc)}"` : ''}>${pictureOf(w, w.lane) ? `<img src="${esc(pictureOf(w, w.lane))}" alt="">` : '<span></span>'}<div><b>${esc(w.name)}</b><small>${esc([w.car, Number.isInteger(w.lane) ? 'car ' + (w.lane + 1) : '', w.laps !== undefined ? plural(w.laps, 'lap', 'laps') : ''].filter(Boolean).join(' · '))}</small></div>${pts(w)}</div>${rows
      .slice(1)
      .map((r: { pos: number; name: string; lane: number | null; gap?: string; points?: number }) => {
        const c = colorOf(o, r.lane);
        return `<div class="o"${c ? ` style="--c:${esc(c)}"` : ''}><span class="p">${esc(r.pos)}</span><span class="ro-dot"></span><span>${esc(r.name)}</span><span class="ro-gap">${esc(r.gap || '')}</span>${pts(r)}</div>`;
      })
      .join('')}</div>`;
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
  // o = { kicker, next: { name, line, drivers: [{ name, car, lane, avatar, total }] }, startable, startNote, track (heat list), standings, last, byPoints, saved }
  function breakHtml(o: ROOptions): string {
    const nx = o.next || { name: 'The next heat', drivers: [] };
    const tiles = nx.drivers.length
      ? `<div class="ro-lu" aria-label="The line-up of ${esc(nx.name)}">${nx.drivers
          .map((d: SF.RaceBreakDriver, i: number) => {
            // (a final before the lanes are chosen: no lane yet, so a helmet in grey)
            const c = colorOf(o, d.lane),
              noLane = !Number.isInteger(d.lane),
              pic = pictureOf(d, d.lane) || pictureOf(null, i % 8);
            return `<div class="ro-lt${noLane ? ' nolane' : ''}"${c ? ` style="--c:${esc(c)}"` : ''}><span class="n">${Number.isInteger(d.lane) ? d.lane! + 1 : '–'}</span>${o.byPoints && Number.isFinite(d.total) ? `<span class="pt">${esc(num(d.total))} pts</span>` : ''}${pic ? `<img src="${esc(pic)}" alt="">` : '<span class="ro-noimg"></span>'}<b>${esc(d.name)}</b><small>${esc(d.car || '')}</small></div>`;
          })
          .join('')}</div>`
      : '';
    const go = o.tv
      ? `<div class="ro-tvcount" data-tv-left hidden><small>Starts in</small><b></b></div>`
      : o.startable
        ? `<div class="ro-go"><button type="button" class="btn primary ro-start" data-ro="start">Start ${esc(nx.name.replace(/^Heat/, 'heat').replace(/^Final/, 'final'))}</button><kbd>Space</kbd><span>starts it too</span></div>`
        : `<div class="ro-go"><p class="ro-sub">${esc(o.startNote || 'Choose the lanes of the final first.')}</p></div>`;
    const top = `<div class="ro-hero brk"><div class="ro-chq" aria-hidden="true"></div><div class="ro-hin"><div class="ro-words"><div class="ro-k">${esc(o.kicker || '')}</div><h2 class="ro-big">${esc(nx.name)} <em>${o.again ? 'run again' : 'next up'}</em></h2>${nx.line ? `<p class="ro-sub">${esc(nx.line)}</p>` : ''}${go}</div>${tiles}</div><div class="ro-bar" role="group" aria-label="The break">${btn('screen', 'Show the race screen')}${btn('heatprint', o.rounds ? 'Print the rounds' : 'Print the heat list')}<span class="ro-grow"></span><button type="button" class="btn ro-quietdanger" data-ro="endevent">${o.rounds ? 'End the shootout…' : 'End the event…'}</button>${o.saved ? `<span class="ro-saved" role="status">${o.saved}</span>` : ''}</div></div>`;
    const picks = o.picks && !o.tv ? `<div class="ro-picks" id="ro-picks"></div>` : '';
    return `<div class="ro-screen${lookCls(o)}">${top}${picks}${heatTrack(o.track || [], !!o.rounds)}<div class="ro-main">${card('Standings', esc(o.standingsNote || ''), o.standings)}${o.aside ? card(o.aside.name, 'set aside · not counted', asideHtml(o.aside), 'ro-againcard') : o.last ? card(o.last.name, esc(o.last.note || ''), heatResult(o.last, o) + (o.last.fastest ? `<div class="ro-chips">${chip('Fastest lap', `${esc(s3(o.last.fastest.time))} · ${esc(o.last.fastest.name)}`, 'fl')}</div>` : '') + checkedHtml(o.last.checked)) : ''}</div>${o.tv ? tvFoot(o.foot) : ''}</div>`;
  }

  // (the second screen) the line along the bottom: a small kicker, what comes next in Barlow, and the name of the app on the right
  function tvFoot(f: { kicker?: string; items?: { cls?: string; text: string }[]; note?: string } | null | undefined): string {
    if (!f) return '';
    return `<div class="ro-tvfoot"><span class="k">${esc(f.kicker || '')}</span>${(f.items || []).map((x: { cls?: string; text: string }) => `<b class="${esc(x.cls || '')}">${esc(x.text)}</b>`).join('')}${f.note ? `<span class="n">${esc(f.note)}</span>` : ''}<span class="r">SlotForge Digital</span></div>`;
  }
  // the screens for the second screen (the Live Race window): the same, without the buttons, on one 16:9 screen (.ro-tv), the line along the bottom
  // (2026-12) the shareable result card: one picture of 1080 x 1350 (a portrait post) in the look of Grand Prix TV: the winner big with the
  // helmet, every finisher with the lane bar and the gap, the fastest lap on purple, the race, the track and the date. A static page (no
  // script): the main process turns it into a PNG. o: { f (figures), title, track, date, laneColor, picture (a data: URL or nothing) }
  function shareCardHtml(o: ROOptions): string {
    const f = o.f || {},
      w = f.winner,
      all: any[] = f.rows || [], // any: a row of figures()
      rows = all.slice(0, SHARE_ROWS), // (SlotForge Digital: the top 10, then "and N more")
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
.r i.c{height:1.35em;width:1.35em;margin-left:14px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-weight:800;font-size:.72em;line-height:1}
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
<div class="foot"><div><b>${esc(o.track || '')}</b>${esc(o.date || '')}</div><div>SlotForge Digital</div></div>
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
    card,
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
    winLine,
    pictureOf,
    hero
  };
  root.RaceOver = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RaceOver: typeof RaceOverLib;
