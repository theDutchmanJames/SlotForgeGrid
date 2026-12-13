// (2.4.0, SlotForgeRestyle.md "Record Book") Results and Records as a record book: a card for the record of every track and the history of that record,
// the races of the club grouped by month with their winner and podium, filters, a driver's personal bests and form, a driver's race history, a result
// corrected after it was saved, and the list as a CSV file.
// Pure: it makes text and numbers only, so it can be tested without a screen. renderer/database/recordbookview.js draws it and wires the buttons.
/** the options the Record Book's cards are drawn with (database/recordbookview.ts): the drawings and icons as HTML, and the time now (ISO) */
type RBOptions = {
  now?: string;
  trackSvg?: (lanes: SF.Num) => string;
  helmet?: (driverId: string | undefined) => string;
  icon?: string;
  more?: string;
  champName?: (champ: SF.ChampTag | undefined) => string;
};
/** a row of a session's standings, with the session it is in (RecordBook.driver) */
type RBRow = { s: SF.Session; x: SF.Standing };
/** a row of the standings while a result is corrected: with its place and index before the correction (not saved) */
type RBCorrected = SF.Standing & { wasPos?: SF.Num | null; wasIndex?: number };
const RecordBookLib = (function (root: any) {
  // any: the page's global object (window), given RecordBook below
  'use strict';
  const esc = (v: unknown): string =>
    String(v ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const lap = (ms: unknown): string => {
    if (!(Number(ms) > 0)) return '';
    const s = Number(ms) / 1000;
    return s < 60 ? s.toFixed(3) : `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, '0')}`;
  };
  const DAY = 864e5;
  // (2.4.0 review, speed) one date formatter per pattern: a new one on every row made long lists slow to draw
  const FMT: Record<string, Intl.DateTimeFormat> = {},
    fmt = (k: string, o: Intl.DateTimeFormatOptions) => FMT[k] || (FMT[k] = new Intl.DateTimeFormat('en-GB', o));
  const day = (iso: string): string => {
    const t = Date.parse(iso);
    return Number.isFinite(t) ? fmt('day', { day: 'numeric', month: 'short' }).format(t) : '';
  };
  const daysBetween = (a: string, b: string): number => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / DAY));
  const RACING = ['race', 'timed', 'endurance', 'heats'];
  const KIND = {
    race: 'Race',
    timed: 'Timed race',
    heats: 'Heats',
    practice: 'Practice',
    qualifying: 'Qualifying',
    endurance: 'Endurance'
  };
  const sorted = (st: SF.Standing[] | null | undefined): SF.Standing[] =>
    Array.isArray(st) ? st.slice().sort((a, b) => (Number(a.pos) || 99) - (Number(b.pos) || 99)) : [];
  const inChamp = (s: SF.Session | null | undefined): boolean =>
    !!(s && s.champ && typeof s.champ === 'object' && s.champ.id && !s.champ.off);

  // ---- the records ----
  // the history of the record of a track: each time a race saved a lap faster than the record before it, oldest first. A lap that was taken out of the records
  // (faster than the record of now) is left out; the record of now (from the laps) ends the list.
  function history(sessions: SF.Session[] | null | undefined, trackId: string, current: SF.RecordBookCurrent) {
    const list = (Array.isArray(sessions) ? sessions : [])
      .filter(s => s && s.trackId === trackId && s.sessionType !== 'tokens')
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    const floor = current && Number(current.time) > 0 ? Number(current.time) : 0;
    const out = [];
    let best = Infinity;
    for (const s of list)
      for (const x of s.standings || []) {
        const t = Number(x && x.best);
        if (!(t > 0) || t >= best || (floor && t < floor)) continue;
        best = t;
        out.push({
          time: t,
          driverId: x.driverId || '',
          name: x.driverName || x.teamName || '',
          car: x.carName || '',
          date: s.date || '',
          race: s.setupName || '',
          sessionId: s.id
        });
      }
    if (floor && (!out.length || out[out.length - 1].time !== floor))
      out.push({
        time: floor,
        driverId: current.driverId || '',
        name: current.driverName || '',
        car: current.carName || '',
        date: current.date || '',
        race: current.sessionName || '',
        sessionId: current.sessionId || ''
      });
    return out;
  }
  // (2.5.3) the fastest drivers of a track: their personal bests (one per driver), fastest first; the earlier lap first on a tie. Never a Guest, also not one
  // of another computer of the shared library (its driver is then shared:["source",""])
  function topBests(personal: SF.LapFields[] | null | undefined, trackId: string, n = 3): SF.LapFields[] {
    return (Array.isArray(personal) ? personal : [])
      .filter(l => l && l.trackId === trackId && l.driverId && !/^shared:\[.*,""\]$/.test(l.driverId) && Number(l.time) > 0)
      .sort((a, b) => Number(a.time) - Number(b.time) || String(a.date || '').localeCompare(String(b.date || '')))
      .slice(0, n);
  }
  // the card of a track record: the track drawn, its name and lanes, the time, the holder with their helmet, set and stood, how often it was beaten
  function recordCard(r: { history: ReturnType<typeof history>; track: SF.Track; races: number }, o: RBOptions = {}): string {
    // (a track without lanes is drawn with one: Garage.trackSvg takes anything, though recordbookview.ts types it SF.Num)
    const cur = r.history[r.history.length - 1],
      beaten = r.history.length - 1,
      now = o.now || new Date().toISOString(),
      fresh = cur.date && daysBetween(cur.date, now) < 3;
    return `<article class="rb-rec" data-rec="${esc(r.track.id)}" tabindex="0" aria-label="The record of ${esc(r.track.name)}: ${esc(lap(cur.time))} by ${esc(cur.name)}">${fresh ? '<span class="rb-new">New</span>' : ''}<div class="rb-rtop">${o.trackSvg ? o.trackSvg(r.track.lanes as SF.Num) : ''}<div><b>${esc(r.track.name || 'Track')}</b><small>${r.track.lanes ? esc(r.track.lanes) + ' lanes · ' : ''}${r.races} ${r.races === 1 ? 'race' : 'races'}</small></div></div>
<div class="rb-rmid"><div class="rb-time">${esc(lap(cur.time))}</div><div class="rb-who">${o.helmet ? o.helmet(cur.driverId) : ''}<span><b>${esc(cur.name || 'Unknown')}</b><small>${esc(cur.car)}</small></span></div></div>
<div class="rb-rbot"><span${cur.date ? ` title="Stood ${daysBetween(cur.date, now)} days"` : ''}>${cur.date ? `Set ${esc(day(cur.date))}` : ''}</span><button type="button" class="rb-link" data-rec-history="${esc(r.track.id)}">${o.icon || ''}${beaten ? `Beaten ${beaten}×` : 'History'}</button><button type="button" class="btn sm ghost icon rb-more" data-rec-more="${esc(r.track.id)}" aria-haspopup="menu" aria-label="More for the record of ${esc(r.track.name)}" title="More">${o.more || '⋯'}</button></div></article>`;
  }

  // ---- the races ----
  const PERIODS = [
    ['all', 'All time'],
    ['year', 'This year'],
    ['month', 'This month'],
    ['30', 'Last 30 days']
  ];
  const KINDS: [string, string, (s: SF.Session) => boolean][] = [
    ['all', 'All', () => true],
    ['race', 'Races', s => ['race', 'timed', 'endurance'].includes(s.sessionType as string)],
    ['heats', 'Heats', s => s.sessionType === 'heats'],
    ['practice', 'Practice', s => s.sessionType === 'practice'],
    ['qualifying', 'Qualifying', s => s.sessionType === 'qualifying'],
    ['champ', 'Championship', inChamp]
  ];
  const fold = (t: unknown): string =>
    String(t ?? '')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  // the sessions that the filters let through, newest first: f = { q, track, driver, kind, period }
  function filter(
    sessions: SF.Session[],
    f: { q?: string; track?: string; driver?: string; kind?: string; period?: string } = {},
    nowIso?: string
  ): SF.Session[] {
    const now = new Date(nowIso || Date.now()),
      q = fold(f.q).trim();
    const from =
      f.period === 'year'
        ? new Date(now.getFullYear(), 0, 1).getTime()
        : f.period === 'month'
          ? new Date(now.getFullYear(), now.getMonth(), 1).getTime()
          : f.period === '30'
            ? now.getTime() - 30 * DAY
            : -Infinity;
    const kind = (KINDS.find(k => k[0] === f.kind) || KINDS[0])[2];
    return (Array.isArray(sessions) ? sessions : [])
      .filter(s => s && s.sessionType !== 'tokens')
      .filter(s => !f.track || s.trackId === f.track)
      .filter(s => !f.driver || (s.standings || []).some((x: SF.Standing) => x && x.driverId === f.driver))
      .filter(s => (Date.parse(s.date as string) || 0) >= from)
      .filter(kind)
      .filter(
        s => !q || fold([s.setupName, s.trackName, ...(s.standings || []).map((x: SF.Standing) => x && x.driverName)].join(' ')).includes(q)
      )
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }
  // the kinds with their counts for the chips (after the other filters)
  function kinds(sessions: SF.Session[]): { id: string; label: string; n: number }[] {
    return KINDS.map(([id, label, test]) => ({ id, label, n: sessions.filter(test).length })).filter(k => k.id === 'all' || k.n > 0);
  }
  // [{ key, label, sessions }] by month, newest first
  function months(sessions: SF.Session[]): { key: string; label: string; sessions: SF.Session[] }[] {
    const out: { key: string; label: string; sessions: SF.Session[] }[] = [];
    for (const s of sessions) {
      const t = Date.parse(s.date as string),
        key = Number.isFinite(t) ? new Date(t).toISOString().slice(0, 7) : 'none';
      let g = out[out.length - 1];
      if (!g || g.key !== key) {
        g = {
          key,
          label: Number.isFinite(t) ? fmt('month', { month: 'long', year: 'numeric' }).format(t) : 'No date',
          sessions: []
        };
        out.push(g);
      }
      g.sessions.push(s);
    }
    return out;
  }
  // a race as a row: the date, the name with its kind, track and championship round, the winner and the podium (the fastest in practice), the best lap
  function rowHtml(s: SF.Session, o: RBOptions = {}): string {
    const st = sorted(s.standings),
      win = RACING.includes(s.sessionType as string),
      first = st[0],
      fast = st.reduce((m: SF.Standing | null, x) => (Number(x.best) > 0 && (!m || Number(x.best) < Number(m.best)) ? x : m), null),
      t = Date.parse(s.date as string),
      d = Number.isFinite(t) ? new Date(t) : null;
    const who = !first
      ? '<small>No results</small>'
      : win && Number(first.pos) === 1 && !first.dq
        ? `<span class="w"><span class="rb-pos p1">1</span>${o.helmet ? o.helmet(first.driverId) : ''}<b>${esc(first.driverName || first.teamName)}</b></span><small>${esc(
            st
              .slice(1, 3)
              .map(x => x.driverName || x.teamName)
              .filter(Boolean)
              .join(' · ')
          )}</small>`
        : fast
          ? `<span class="w">${o.helmet ? o.helmet(fast.driverId) : ''}<b>${esc(fast.driverName || fast.teamName)}</b></span><small>fastest</small>`
          : '<small>No laps</small>';
    const round = inChamp(s)
      ? `<span class="rb-tag ch">${esc(o.champName ? o.champName(s.champ) : 'Championship')}${s.champ!.round ? ' · R' + esc(s.champ!.round) : ''}</span>`
      : '';
    return `<button type="button" class="rb-row" data-open-race="${esc(s.id)}"><span class="rb-date"><b>${d ? d.getDate() : '–'}</b><small>${d ? esc(fmt('mon', { month: 'short' }).format(d)) : ''}</small></span><span class="rb-what"><b>${esc(s.setupName || 'Race')}</b><small><span class="rb-tag">${esc((KIND as Record<string, string>)[s.sessionType as string] || s.sessionType || 'Session')}</span>${esc(s.trackName || '')}${round}${s.correction && s.correction.length ? '<span class="rb-tag adj">Corrected</span>' : ''}</small></span><span class="rb-pod">${who}</span><span class="rb-best">${fast ? esc(lap(fast.best)) : '—'}<small>best lap</small></span><span class="rb-chev" aria-hidden="true">›</span></button>`;
  }

  // ---- a driver ----
  // races, wins, podiums, best lap, last raced, and every race (newest first) with the place, the best lap and the points
  function driver(sessions: SF.Session[] | null | undefined, id: string) {
    const rows: RBRow[] = [];
    for (const s of Array.isArray(sessions) ? sessions : []) {
      if (!s || s.sessionType === 'tokens') continue;
      const x = (s.standings || []).find(r => r && r.driverId === id);
      if (x) rows.push({ s, x });
    }
    rows.sort((a, b) => String(b.s.date || '').localeCompare(String(a.s.date || '')));
    const racing = rows.filter(r => RACING.includes(r.s.sessionType as string));
    const out = {
      races: rows.length,
      wins: racing.filter(r => Number(r.x.pos) === 1 && !r.x.dq).length,
      podiums: racing.filter(r => Number(r.x.pos) >= 1 && Number(r.x.pos) <= 3 && !r.x.dq).length,
      best: rows.reduce((m, r) => (Number(r.x.best) > 0 && (!m || Number(r.x.best) < m) ? Number(r.x.best) : m), 0),
      last: rows.length ? rows[0].s.date : '',
      rows,
      form: racing.slice(0, 8).map(r => (r.x.dq ? 'DQ' : Number(r.x.pos) || '–'))
    };
    return out;
  }
  // (2.5.4, SlotForgeRestyle.md "Driver Page") everything about a driver for their page: driver() and the share of races won and on the podium, the average
  // place, the laps and the distance, the first race and first win, the longest winning run, the track records held, and grouped by car, by track and by rival.
  // o: { records: [lap] (the record lap of every track), personal: [lap] (the personal bests), lenOf(trackId, lane or null) → metres of a lap or null }
  function profile(
    sessions: SF.Session[] | null | undefined,
    id: string,
    o: { records?: SF.LapFields[]; personal?: SF.LapFields[]; lenOf?: (trackId: string, lane: number | null) => number | null } = {}
  ) {
    const me = driver(sessions, id),
      place = (x: SF.Standing) => (x.dq ? 0 : Number(x.pos) || 0),
      racing = me.rows.filter(r => RACING.includes(r.s.sessionType as string)),
      placed = racing.filter(r => place(r.x) > 0),
      old = me.rows.slice().reverse(),
      oldRacing = racing.slice().reverse(),
      records = (Array.isArray(o.records) ? o.records : []).filter(l => l && l.trackId),
      personal = (Array.isArray(o.personal) ? o.personal : []).filter(l => l && l.driverId === id),
      bestOf = (x: SF.Standing) => (Number(x.best) > 0 ? Number(x.best) : 0);
    let laps = 0,
      metres = 0,
      run = 0,
      streak = 0;
    for (const { s, x } of me.rows) {
      const n = Math.max(0, Math.round(Number(x.laps)) || 0),
        len = n && typeof o.lenOf === 'function' ? Number(o.lenOf(s.trackId as string, Number.isInteger(x.lane) ? x.lane! : null)) : 0; // (a lane that is not known: lenOf says the track length)
      laps += n;
      if (len > 0) metres += n * len;
    }
    for (const { x } of oldRacing) streak = Math.max(streak, (run = place(x) === 1 ? run + 1 : 0));
    const win = oldRacing.find(r => place(r.x) === 1);
    const recOf = (t: string) => records.find(l => l.trackId === t) || null,
      held = records.filter(l => l.driverId === id);
    // by car: the races, wins, podiums and laps with it, when it was first and last raced, its best lap on every track (fastest first)
    const cars = new Map();
    for (const { s, x } of old) {
      const k = x.carId || '',
        c = cars.get(k) || { carId: k, races: 0, wins: 0, podiums: 0, laps: 0, first: s.date || '', last: '', tracks: new Map() };
      c.races++;
      if (RACING.includes(s.sessionType as string) && place(x) === 1) c.wins++;
      if (RACING.includes(s.sessionType as string) && place(x) >= 1 && place(x) <= 3) c.podiums++;
      c.laps += Math.max(0, Math.round(Number(x.laps)) || 0);
      c.last = s.date || c.last;
      if (s.trackId) {
        const t = c.tracks.get(s.trackId) || { trackId: s.trackId, best: 0, races: 0 };
        t.races++;
        if (bestOf(x) && (!t.best || bestOf(x) < t.best)) t.best = bestOf(x);
        c.tracks.set(s.trackId, t);
      }
      cars.set(k, c);
    }
    const carList = [...cars.values()]
      .map(c => {
        const tracks = [...c.tracks.values()].sort((a, b) => b.races - a.races || (a.best || 1e12) - (b.best || 1e12));
        return {
          ...c,
          tracks: tracks.map(t => ({
            ...t,
            record: !!(
              recOf(t.trackId) &&
              recOf(t.trackId)!.driverId === id &&
              recOf(t.trackId)!.carId === c.carId &&
              recOf(t.trackId)!.time === t.best
            )
          }))
        };
      })
      .sort((a, b) => b.races - a.races || b.wins - a.wins);
    const mostWins = Math.max(0, ...carList.filter(c => c.carId).map(c => c.wins));
    // by track: races, wins, the average place, the personal best (the lap of the records, else the best of the races) and its car, the record and the gap to it
    const tracks = new Map();
    for (const { s, x } of me.rows) {
      if (!s.trackId) continue;
      const t = tracks.get(s.trackId) || {
        trackId: s.trackId,
        name: s.trackName || '',
        races: 0,
        wins: 0,
        sum: 0,
        placed: 0,
        best: 0,
        carId: ''
      };
      t.races++;
      if (RACING.includes(s.sessionType as string) && place(x) > 0) {
        t.sum += place(x);
        t.placed++;
        if (place(x) === 1) t.wins++;
      }
      if (bestOf(x) && (!t.best || bestOf(x) < t.best)) ((t.best = bestOf(x)), (t.carId = x.carId || ''));
      tracks.set(s.trackId, t);
    }
    // a personal best on a track without a race here (recorded by another source, or its race was deleted) still has its track
    for (const l of personal)
      if (!tracks.has(l.trackId))
        tracks.set(l.trackId, { trackId: l.trackId, name: '', races: 0, wins: 0, sum: 0, placed: 0, best: 0, carId: '' });
    const trackList = [...tracks.values()]
      .map(t => {
        const pb = personal.find(l => l.trackId === t.trackId),
          rec = recOf(t.trackId),
          best = pb && Number(pb.time) > 0 ? Number(pb.time) : t.best,
          carId = pb && Number(pb.time) > 0 ? pb.carId || '' : t.carId;
        return {
          trackId: t.trackId,
          name: t.name,
          races: t.races,
          wins: t.wins,
          avg: t.placed ? t.sum / t.placed : null,
          best,
          carId,
          pb: pb || null,
          record: rec ? Number(rec.time) : 0,
          holds: !!(rec && rec.driverId === id),
          gap: rec && best && !(rec.driverId === id) && best > Number(rec.time) ? best - Number(rec.time) : null // (a lap taken out of the records only can be faster)
        };
      })
      .sort((a, b) => b.races - a.races || (a.best || 1e12) - (b.best || 1e12));
    // the rivals: in the races both drove (not as a team), how often each finished ahead
    const rivals = new Map();
    for (const { s, x } of racing) {
      if (!place(x)) continue;
      for (const y of s.standings || []) {
        if (!y || !y.driverId || y.driverId === id || !place(y)) continue;
        const r = rivals.get(y.driverId) || { driverId: y.driverId, name: y.driverName || '', races: 0, ahead: 0 };
        r.races++;
        if (place(x) < place(y)) r.ahead++;
        rivals.set(y.driverId, r);
      }
    }
    return {
      ...me,
      racing: racing.length,
      winShare: racing.length ? me.wins / racing.length : 0,
      podiumShare: racing.length ? me.podiums / racing.length : 0,
      avgPlace: placed.length ? placed.reduce((n, r) => n + place(r.x), 0) / placed.length : null,
      laps,
      metres,
      first: old[0] || null,
      firstWin: win || null,
      streak,
      held,
      trackCount: records.length,
      cars: carList,
      mostWins,
      tracks: trackList,
      rivals: [...rivals.values()].sort((a, b) => b.races - a.races || b.ahead - a.ahead)
    };
  }
  // the finishing places of the last races as a line (oldest left): { width, height, path, points: [{ x, y, pos }] }
  function formLine(positions: number[], w = 940, h = 120) {
    const list = positions.filter(p => Number.isFinite(p)).reverse(),
      max = Math.max(4, ...list);
    const pts = list.map((p, i) => ({
      x: Math.round(20 + (i * (w - 40)) / Math.max(1, list.length - 1)),
      y: Math.round(10 + ((p - 1) * (h - 20)) / (max - 1)),
      pos: p
    }));
    return { width: w, height: h, max, points: pts, path: pts.map(p => p.x + ',' + p.y).join(' ') };
  }

  // ---- correct a saved result ----
  // a race, a timed race or an endurance race can be corrected; heats and races scored by points cannot (their order comes from the heats or the points)
  const canCorrect = (s: SF.Session | null | undefined): boolean =>
    !!s && ['race', 'timed', 'endurance'].includes(s.sessionType as string) && s.resultBy !== 'points' && !s.heatResults && !s.readOnly;
  const timeOf = (x: SF.Standing): number => (typeof x.total === 'number' ? x.total + (x.penalty || 0) + (x.adjMs || 0) : Infinity);
  // the standings after the changes: edits = { [index]: { ms, laps, dq } } (time added in ms, laps taken away, out); a new order, the old place kept as wasPos
  function correct(
    standings: SF.Standing[],
    edits: Record<number, { ms?: number; laps?: number; dq?: boolean }> = {}
  ): (RBCorrected & { pos: SF.Num })[] {
    const rows = (Array.isArray(standings) ? standings : []).map((x, i) => {
      const e = edits[i] || {},
        ms = Math.round(Number(e.ms) || 0),
        lapsOff = Math.max(0, Math.floor(Number(e.laps) || 0)),
        y: RBCorrected = { ...x };
      if (ms) y.adjMs = (x.adjMs || 0) + ms;
      if (lapsOff) {
        y.laps = Math.max(0, (Number(x.laps) || 0) - lapsOff);
        y.adjLaps = (x.adjLaps || 0) - lapsOff;
      }
      if (e.dq !== undefined) y.dq = !!e.dq;
      if (!y.dq) delete y.dq;
      y.wasPos = x.pos;
      y.wasIndex = i;
      return y;
    });
    const out = (x: RBCorrected) => !!x.dq;
    const order = rows
      .map((x, i) => ({ x, i }))
      .sort((a, b) => {
        if (out(a.x) !== out(b.x)) return out(a.x) ? 1 : -1;
        if (!!a.x.retired !== !!b.x.retired) return a.x.retired ? 1 : -1; // (as the race ranks them: a retired car behind every car still running, whatever its laps)
        return (
          (Number(b.x.laps) || 0) - (Number(a.x.laps) || 0) || timeOf(a.x) - timeOf(b.x) || (Number(a.x.pos) || 0) - (Number(b.x.pos) || 0)
        );
      });
    return order.map(({ x }, n) => ({ ...x, pos: n + 1 }));
  }
  // what is saved: the new standings (without wasPos) and a line for the correction list of the session
  function correction(
    s: SF.Session,
    edits: Record<number, { ms?: number; laps?: number; dq?: boolean }>,
    reason: string,
    whenIso?: string
  ) {
    const next = correct(s.standings as SF.Standing[], edits);
    const changes = next
      .filter(x => x.pos !== x.wasPos || edits[x.wasIndex!])
      .map(x => {
        const e = edits[x.wasIndex!] || {};
        return {
          driverId: x.driverId || '',
          name: x.driverName || x.teamName || '',
          from: x.wasPos,
          to: x.pos,
          ...(Number(e.ms) ? { ms: Math.round(Number(e.ms)) } : {}),
          ...(Number(e.laps) ? { laps: -Math.floor(Number(e.laps)) } : {}),
          ...(e.dq ? { dq: true } : {})
        };
      });
    return {
      standings: next.map(x => {
        const y: RBCorrected = { ...x };
        delete y.wasPos;
        delete y.wasIndex;
        return y;
      }),
      entry: {
        date: whenIso || new Date().toISOString(),
        reason: String(reason || '')
          .trim()
          .slice(0, 300),
        changes
      }
    };
  }
  const correctionText = (s: SF.Session): string =>
    (Array.isArray(s && s.correction) ? s.correction : [])!
      .map(
        c =>
          `Corrected on ${day(c.date!)}${c.reason ? ': ' + c.reason : ''}${(c.changes || []).length ? ' (' + c.changes!.map(x => `${x.name} ${x.from} → ${x.to}`).join(', ') + ')' : ''}.`
      )
      .join(' ');

  // ---- the list as a CSV file ----
  const cell = (v: unknown): string => {
    const t = String(v ?? '');
    return /[",;\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  };
  function csv(sessions: SF.Session[]): string {
    const head = ['Date', 'Session', 'Kind', 'Track', 'Championship round', 'Winner', 'Second', 'Third', 'Best lap', 'Best lap by'];
    const lines = sessions.map(s => {
      const st = sorted(s.standings),
        fast = st.reduce((m: SF.Standing | null, x) => (Number(x.best) > 0 && (!m || Number(x.best) < Number(m.best)) ? x : m), null),
        win = RACING.includes(s.sessionType as string);
      return [
        String(s.date || '')
          .slice(0, 16)
          .replace('T', ' '),
        s.setupName || '',
        (KIND as Record<string, string>)[s.sessionType as string] || s.sessionType || '',
        s.trackName || '',
        inChamp(s) && s.champ!.round ? s.champ!.round : '',
        win && st[0] ? st[0].driverName || st[0].teamName || '' : '',
        win && st[1] ? st[1].driverName || st[1].teamName || '' : '',
        win && st[2] ? st[2].driverName || st[2].teamName || '' : '',
        fast ? lap(fast.best) : '',
        fast ? fast.driverName || '' : ''
      ]
        .map(cell)
        .join(',');
    });
    return [head.join(','), ...lines].join('\r\n') + '\r\n';
  }
  function driverCsv(d: { rows: RBRow[] }, _name: string): string {
    const head = ['Date', 'Session', 'Kind', 'Track', 'Place', 'Laps', 'Best lap', 'Points', 'Car', 'Car no.']; // (2.5.4: the car and the lane; SlotForge Grid: the car slot)
    return (
      [
        head.join(','),
        ...d.rows.map(({ s, x }) =>
          [
            String(s.date || '')
              .slice(0, 16)
              .replace('T', ' '),
            s.setupName || '',
            (KIND as Record<string, string>)[s.sessionType as string] || '',
            s.trackName || '',
            x.dq ? 'DQ' : x.pos,
            x.laps ?? '',
            lap(x.best),
            x.points ?? '',
            x.carName || '',
            Number.isInteger(x.lane) ? x.lane! + 1 : ''
          ]
            .map(cell)
            .join(',')
        )
      ].join('\r\n') + '\r\n'
    );
  }

  const api = {
    lap,
    day,
    daysBetween,
    KIND,
    PERIODS,
    KINDS,
    inChamp,
    history,
    recordCard,
    topBests,
    filter,
    kinds,
    months,
    rowHtml,
    driver,
    profile,
    formLine,
    canCorrect,
    correct,
    correction,
    correctionText,
    csv,
    driverCsv
  };
  root.RecordBook = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RecordBook: typeof RecordBookLib;
