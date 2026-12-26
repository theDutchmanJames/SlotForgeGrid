// database: Results and Records › Racing Records as a Record Book (2.4.0, SlotForgeRestyle.md "Record Book"): the track records as cards, one filter bar,
// the races by month, a driver's personal bests and form, the history of a record, a driver's race history, a race opened in place, a result corrected
// after it was saved, the list as a CSV file. The words and the rows are made by renderer/recordbook.js.
// (part of renderer/database.js: loaded just before it by index.html; the parts share the page's global scope)
const rbView = { q: '', track: '', driver: '', kind: 'all', period: 'all', panel: '', allRecs: false, shown: 60 };
const rbIcon = (d: string, s = 14) =>
  `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const RB_ICON = {
  hist: rbIcon('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>'),
  more: rbIcon('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>', 16),
  search: rbIcon('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 15),
  back: rbIcon('<path d="m15 6-6 6 6 6"/>', 16),
  x: rbIcon('<path d="M6 6l12 12M18 6 6 18"/>', 16)
};
// everything the book needs: the sessions, the records (every page), the names. (audit 2026-11) Read once and kept while nothing is written: a filter, a
// search or Show more used to read every race and every record page again, seconds with a large history.
let rbCache: { epoch: number; at: number; data: Awaited<ReturnType<typeof rbRead>> } | null = null,
  rbReadAt = 0;
async function rbLoad() {
  const epoch = api.writeEpoch ? api.writeEpoch() : null;
  if (epoch !== null && rbCache && rbCache.epoch === epoch && Date.now() - rbCache.at < 10 * 60000) {
    rbReadAt = rbCache.at;
    return rbCache.data;
  }
  const data = await rbRead();
  rbReadAt = Date.now(); // (review: when it was really read, kept or not)
  if (epoch !== null && api.writeEpoch!() === epoch) rbCache = { epoch, at: Date.now(), data };
  return data;
}
// (2.5.2) when the book read what it shows (it keeps that for a while, to be quick), as 20:14
const rbAsOf = () => new Date(rbReadAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
async function rbRead() {
  const [sessions, tracks, driverSet, champs] = await Promise.all([
    api.list('sessions'),
    referenceList('tracks'),
    readReferenceSet('drivers'),
    api.list('championships').catch(() => [])
  ]);
  const drivers: SF.Driver[] = driverSet.items;
  const rev = driverSet.revision ?? null;
  if (rev !== rbPicRev) rbPics.clear(); // (the pictures of an older revision are not needed again)
  rbPicRev = rev; // (the drivers' own pictures are read with it, as the Drivers list does)
  const records: SF.RecordBookLap[] = [],
    personal: SF.RecordBookLap[] = [],
    refs: SF.RecordBookRefs = { drivers: [], slotcars: [], tracks: [], sessions: [] };
  let tc = null,
    pc = null,
    first = true,
    revision = null;
  while (first || tc || pc) {
    const page = await api.historyPage!('racing', { sessions: null, tracks: first || tc ? tc : null, personal: first || pc ? pc : null });
    revision = page.revision;
    if (first || tc) records.push(...page.tracks.items);
    if (first || pc) personal.push(...page.personal.items);
    for (const k of Object.keys(refs)) (refs as Record<string, SF.RecordBase[]>)[k].push(...(page.refs[k] || []));
    tc = page.tracks.next;
    pc = page.personal.next;
    first = false;
    if (records.length + personal.length > 20000) break; // (a page that never ends is not followed for ever)
  }
  return {
    sessions: sessions.filter(s => s && s.sessionType !== 'tokens'),
    tracks,
    drivers,
    champs,
    records,
    personal,
    refs,
    revision
  };
}
const rbName = (list: any, id: unknown) => (list.find((x: SF.RecordBase) => x.id === id) || {}).name || ''; // any: records of any kind, read for their name (a missing one reads {})
// a driver's picture: their own (the Avatar of the driver form), else the lane helmet that goes with their colour. The lists of names carry no
// pictures (to stay light with a big club): the helmet is drawn first and the driver's own picture put in when it has been read (rbDriverPictures)
let rbPicRev: unknown = null;
const rbPics = new Map<string, Promise<string | null>>();
const rbHelmet = (drivers: SF.Driver[]) => (id: string | undefined) => {
  const d = drivers.find((x: SF.Driver) => x.id === id) || { id };
  const own = typeof (d as SF.Driver).avatar === 'string' ? String((d as SF.Driver).avatar) : '';
  if (own) return `<img class="rb-helm rb-own" src="${esc(own)}" alt="">`;
  return typeof Garage !== 'undefined'
    ? `<img class="rb-helm" src="avatars/Lane${Garage.helmetOf(d)}.png" alt=""${id && rbPicRev !== null ? ` data-rb-drv="${esc(id)}"` : ''}>`
    : '';
};
// put the drivers' own pictures into the helmets of a part of the page (once per driver and revision; a driver without one keeps the helmet)
function rbDriverPictures(root: ParentNode | null) {
  if (!root || !api.cataloguePicture || rbPicRev === null) return;
  root.querySelectorAll('img[data-rb-drv]').forEach(n => {
    const img = n as HTMLImageElement,
      id = img.dataset.rbDrv || '';
    img.removeAttribute('data-rb-drv');
    const k = JSON.stringify([rbPicRev, id]);
    if (!rbPics.has(k))
      rbPics.set(
        k,
        Promise.resolve(api.cataloguePicture!('drivers', id, rbPicRev)).catch(() => {
          // (the data changed since the names were read: forget this answer and read the book again next time, with the new revision)
          rbPics.delete(k);
          rbCache = null;
          return null;
        })
      );
    rbPics.get(k)!.then(src => {
      if (src && typeof src === 'string' && img.isConnected) {
        img.src = src;
        img.classList.add('rb-own');
      }
    });
  });
}
// the pages that show drivers (the record book, Statistics) watch their box: whatever they draw gets the pictures
const rbPicWatch = new WeakSet<HTMLElement>();
function rbWatchPictures(box: HTMLElement) {
  if (rbPicWatch.has(box) || typeof MutationObserver === 'undefined') return rbDriverPictures(box);
  rbPicWatch.add(box);
  new MutationObserver(() => rbDriverPictures(box)).observe(box, { childList: true, subtree: true });
}
// a window of the book: a picture, a kicker and a title on top, the body, a foot
function rbWindow({ pic = '', kicker = '', title = '', body = '', foot = '' }) {
  const d = document.createElement('dialog');
  d.className = 'rb-win';
  d.innerHTML = `<div class="rb-whd"><span class="rb-wpic">${pic}</span><div><small>${esc(kicker)}</small><h2>${esc(title)}</h2></div><button type="button" class="btn ghost icon rb-x" data-close aria-label="Close" title="Close">${RB_ICON.x}</button></div><div class="rb-wbody">${body}</div>${foot ? `<div class="rb-wft">${foot}</div>` : ''}`;
  document.body.appendChild(d);
  rbDriverPictures(d);
  d.querySelector('[data-close]').onclick = () => d.close();
  d.onclose = () => d.remove();
  d.showModal();
  return d;
}
async function rbSaveCsv(text: string, name: string, msgEl?: HTMLElement | null) {
  try {
    const r = await api.shareSave(text, name, 'csv');
    if (msgEl) msgEl.textContent = r.saved ? 'Saved to ' + r.path : 'Not saved.';
  } catch (x: unknown) {
    if (msgEl) msgEl.textContent = 'Could not save: ' + (x as Error).message;
    else Dialog.alert('Could not save the list: ' + (x as Error).message);
  }
}

async function renderRecordBook(box: HTMLElement, o: { driver?: string } = {}): Promise<void> {
  manager = null;
  rbWatchPictures(box);
  const run = ++subRun;
  box.innerHTML = '<p role="status" aria-live="polite">Opening the record book…</p>';
  let data;
  try {
    data = await rbLoad();
  } catch (error: unknown) {
    if (run !== subRun) return;
    box.innerHTML = `<p role="alert">Could not load the results: ${esc((error as Error).message)}</p><button class="btn" data-rb-retry>Try again</button>`;
    box.querySelector('[data-rb-retry]').onclick = () => renderRecordBook(box);
    return;
  }
  if (run !== subRun) return;
  if (state.focusSession) {
    const id = state.focusSession;
    state.focusSession = null;
    return rbOpenRace(box, id);
  }
  const { sessions, tracks, drivers, champs, records, personal } = data,
    helmet = rbHelmet(drivers),
    nameOfDriver = (id: string | undefined) => rbName(drivers, id) || rbName(data.refs.drivers, id) || 'Unknown',
    carOf = (id: string | undefined) => {
      const c = data.refs.slotcars.find((x: SF.Slotcar) => x.id === id);
      return c ? titleOf('slotcars', c) : '';
    };
  if (!sessions.length) {
    box.innerHTML = `<div class="rr-empty"><span class="rr-emptyico" aria-hidden="true">${Icons.svg('flag', { size: 26, stroke: 1.6 })}</span><h3>No races yet</h3><p class="muted">No results yet. Run a race from the Home tab and every lap is saved here.</p></div>`;
    return;
  }
  // (2.5.5) a driver's page lives in Database › Statistics now: opened from here, its back button comes back to the book
  const openDriver = (id: string) => openStatistics('drivers', id, 'results');
  if (o.driver) return openDriver(o.driver);
  // the record of every track: the lap that holds it (records), its history from the races
  const recs = records
    .map((l: SF.RecordBookLap) => {
      const track = tracks.find((t: SF.Track) => t.id === l.trackId) || {
        id: l.trackId,
        name: rbName(data.refs.tracks, l.trackId) || '(deleted)',
        lanes: 0
      };
      const cur = {
        time: l.time,
        driverId: l.driverId,
        driverName: nameOfDriver(l.driverId),
        carName: carOf(l.carId),
        date: l.date,
        sessionId: l.sessionId,
        sessionName: (sessions.find((s: SF.Session) => s.id === l.sessionId) || {}).setupName || ''
      };
      return {
        track,
        lap: l,
        races: sessions.filter((s: SF.Session) => s.trackId === l.trackId).length,
        history: RecordBook.history(sessions, l.trackId, cur)
      };
    })
    .sort((a, b) => b.races - a.races);
  const recHtml = (r: SF.RecordBookTrackRecord) =>
    RecordBook.recordCard(r, {
      trackSvg: (n: SF.Num) => (typeof Garage !== 'undefined' ? Garage.trackSvg(n) : ''),
      helmet,
      icon: RB_ICON.hist,
      more: RB_ICON.more
    });
  // the filters and the list
  const f = rbView,
    base = RecordBook.filter(sessions, { ...f, kind: 'all' }),
    list = RecordBook.filter(sessions, f),
    kindChips = RecordBook.kinds(base),
    champName = (c: SF.Session['champ']) => rbName(champs, c && c.id) || 'Championship';
  const groups = RecordBook.months(list.slice(0, f.shown));
  // the driver of the panel: chosen, else the one of the filter, else who raced most lately
  const recent: Record<string, number> = {};
  for (const s of sessions.slice(-40))
    for (const x of s.standings || []) if (x.driverId) recent[x.driverId] = (recent[x.driverId] || 0) + 1;
  const panelId = f.panel || f.driver || Object.keys(recent).sort((a, b) => recent[b] - recent[a])[0] || (drivers[0] || {}).id || '';
  const me = RecordBook.driver(sessions, panelId);
  const myBests = personal
    .filter((l: SF.RecordBookLap) => l.driverId === panelId)
    .map((l: SF.RecordBookLap) => ({
      l,
      track: tracks.find((t: SF.Track) => t.id === l.trackId),
      rec: records.find((r: SF.RecordBookLap) => r.trackId === l.trackId)
    }))
    .sort((a, b) => String((a.track || {}).name || '').localeCompare(String((b.track || {}).name || '')));
  const opt = (v: string, label: string, cur: string) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
  const raced = drivers.filter((d: SF.Driver) =>
    sessions.some((s: SF.Session) => (s.standings || []).some((x: SF.Standing) => x.driverId === d.id))
  );
  const shownRecs = f.allRecs ? recs : recs.slice(0, 4);
  // (2.5.3, SlotForgeRestyle.md "Record Book") the three fastest drivers of a track by their personal best, next to the records: the track of the Track
  // filter, else the track of the first record card. Beside one or two record cards; under three or more (they keep the whole width, as before)
  const topTrack = (f.track && recs.find(r => r.track.id === f.track)) || shownRecs[0] || null,
    tops = topTrack ? RecordBook.topBests(personal, topTrack.track.id, 3) : [],
    topHtml = (l: any, k: number) => {
      // any: a lap of the personal bests (RecordBook.topBests gives it as LapFields): its day is read as it is
      const rec = topTrack.lap,
        isRec = rec && rec.id === l.id,
        gap =
          !rec || isRec || Number(l.time) < Number(rec.time)
            ? ''
            : Number(l.time) === Number(rec.time)
              ? 'equals the record'
              : '+' + ((l.time - rec.time) / 1000).toFixed(3);
      return `<button type="button" class="rb-top3" data-rb-driver="${esc(l.driverId)}" title="All the races of ${esc(nameOfDriver(l.driverId))}"><span class="hd"><span class="rb-pos p${k + 1}">${k + 1}</span>${helmet(l.driverId)}<b>${esc(nameOfDriver(l.driverId))}</b></span><span class="t">${esc(RecordBook.lap(l.time))}</span><small>${esc([carOf(l.carId), isRec ? 'track record' : gap, RecordBook.day(l.date)].filter(Boolean).join(' · '))}</small></button>`;
    },
    side = tops.length && shownRecs.length <= 2,
    // (2.5.4) the heading of each block as Track records has it: the title, a line beside it, and (on the right of the row) when the data was read
    asOf = `<span class="rb-asof">Data as of ${esc(rbAsOf())}<button type="button" class="btn" data-rb-refresh title="Read the results again now">↻ Refresh</button></span>`,
    recHead = `<div class="rb-h rb-rh"><h3>Track records</h3><span>The fastest lap ever driven on each track${recs.length > 4 ? ` · <button type="button" class="rb-link" data-rb-allrecs>${f.allRecs ? 'Show 4' : `All ${recs.length} tracks ›`}</button>` : ''}</span>${side ? '' : asOf}</div>`,
    topsHead = tops.length
      ? `<div class="rb-h rb-th"><h3>Personal bests</h3><span>The fastest drivers on ${esc(topTrack.track.name || 'this track')}</span></div>`
      : '',
    topsRow = tops.length
      ? `<div class="rb-tops-row" role="group" aria-label="Personal bests on ${esc(topTrack.track.name || 'the track')}">${tops.map(topHtml).join('')}</div>`
      : '',
    recsHtml = `<div class="rb-recs">${shownRecs.map(recHtml).join('')}</div>`;
  box.innerHTML = `<div class="rb">
<section class="rb-trsec" aria-label="Track records">${
    !recs.length
      ? `${recHead}<p class="muted">No records yet.</p>`
      : side
        ? `<div class="rb-top side" style="--n:${shownRecs.length}">${recHead}${topsHead}${asOf}${recsHtml}${topsRow}</div>` // (a grid: both headings in one row, so both rows of cards start on one line)
        : `${recHead}<div class="rb-top">${recsHtml}${tops.length ? `<div class="rb-tops">${topsHead}${topsRow}</div>` : ''}</div>`
  }</section>
<div class="rb-strip" role="search"><label class="rb-search">${RB_ICON.search}<span class="hs-vh">Find a race</span><input type="search" data-rb-q value="${esc(f.q)}" placeholder="Race or driver" maxlength="100"></label>
<label class="rb-sel"><span>Track</span><select data-rb-f="track">${opt('', 'All', f.track)}${tracks.map((t: SF.Track) => opt(t.id, t.name || 'Track', f.track)).join('')}</select></label>
<label class="rb-sel"><span>Driver</span><select data-rb-f="driver">${opt('', 'All', f.driver)}${raced.map((d: SF.Driver) => opt(d.id, d.name || 'Driver', f.driver)).join('')}</select></label>
<div class="rb-chips" role="group" aria-label="Kind">${kindChips.map(k => `<button type="button" class="gx-chip${k.id === f.kind ? ' on' : ''}${k.id === 'champ' ? ' ch' : ''}" data-rb-kind="${k.id}" aria-pressed="${k.id === f.kind}">${esc(k.label)}<small>${k.n}</small></button>`).join('')}</div>
<label class="rb-sel"><span>Period</span><select data-rb-f="period">${RecordBook.PERIODS.map(([v, l]) => opt(v, l, f.period)).join('')}</select></label>
<button type="button" class="btn ghost icon gx-more" data-rb-more aria-haspopup="menu" aria-label="More: save the list as CSV" title="More">${RB_ICON.more}</button></div>
<div class="rb-cols"><div class="rb-list">${
    list.length
      ? groups
          .map(
            g =>
              `<div class="rb-month"><b>${esc(g.label)}</b>${g.sessions.length} ${g.sessions.length === 1 ? 'session' : 'sessions'}</div><div class="rb-log">${g.sessions.map(s => RecordBook.rowHtml(s, { helmet, champName })).join('')}</div>`
          )
          .join('') +
        (list.length > f.shown
          ? `<button type="button" class="btn rb-moreraces" data-rb-show>Show ${Math.min(60, list.length - f.shown)} more of ${list.length - f.shown}</button>`
          : '')
      : `<div class="gx-empty small"><div><h3>Nothing found</h3><p>No race matches these filters.</p><div class="row"><button type="button" class="btn" data-rb-clear>Clear the filters</button></div></div></div>`
  }</div>
<aside class="rb-side">${
    panelId
      ? `<div class="rb-box"><div class="hd">${helmet(panelId)}<div><b>${esc(nameOfDriver(panelId))}</b><small>Personal bests</small></div><label class="rb-sel sm"><span class="hs-vh">Driver</span><select data-rb-panel>${raced.map((d: SF.Driver) => opt(d.id, d.name || 'Driver', panelId)).join('')}</select></label></div>${
          myBests.length
            ? myBests
                .map(({ l, track, rec }) => {
                  const isRec = rec && rec.id === l.id;
                  return `<div class="rb-pb"><span>${esc((track && track.name) || rbName(data.refs.tracks, l.trackId) || 'Track')}</span><b class="${isRec ? 'rec' : ''}">${esc(RecordBook.lap(l.time))}</b><small>${esc(RecordBook.day(l.date))}</small><small class="gap">${isRec ? 'track record' : rec ? '+' + ((l.time - rec.time) / 1000).toFixed(3) + ' to the record' : ''}</small></div>`;
                })
                .join('')
            : '<p class="muted rb-pad">No personal bests yet.</p>'
        }${me.form.length ? `<div class="ft"><span>Form, last ${me.form.length} races</span></div><div class="rb-form">${me.form.map(p => `<span class="${Number(p) >= 1 && Number(p) <= 3 ? 'rb-pos p' + p : ''}">${esc(p)}</span>`).join('')}</div>` : ''}<div class="ft"><span>${me.races} ${me.races === 1 ? 'race' : 'races'} · ${me.wins} ${me.wins === 1 ? 'win' : 'wins'}</span><button type="button" class="rb-link" data-rb-driver="${esc(panelId)}">Full history ›</button></div></div>`
      : ''
  }</aside></div></div>`;
  const redraw = () => renderRecordBook(box);
  let typing = 0;
  box.oninput = (ev: Event) => {
    if (!(ev.target as HTMLInputElement).matches('[data-rb-q]')) return;
    clearTimeout(typing);
    const v = (ev.target as HTMLInputElement).value;
    typing = setTimeout(async () => {
      rbView.q = v;
      rbView.shown = 60;
      await redraw();
      const i = box.querySelector('[data-rb-q]');
      if (i) {
        i.focus();
        i.setSelectionRange(i.value.length, i.value.length);
      }
    }, 300);
  };
  box.onchange = (ev: Event): Promise<void> | void => {
    const t = ev.target as SF.FormControl;
    if (t.dataset.rbF !== undefined) {
      (rbView as Record<string, unknown>)[t.dataset.rbF] = t.value;
      rbView.shown = 60;
      return redraw();
    }
    if (t.matches('[data-rb-panel]')) {
      rbView.panel = t.value;
      return redraw();
    }
  };
  const openRecord = (id: string) => {
    const r = recs.find(x => x.track.id === id);
    if (r) rbRecordWindow(r, { helmet, redraw, openRace: (sid: string) => rbOpenRace(box, sid) });
  };
  box.onkeydown = (ev: KeyboardEvent) => {
    const card = (ev.target as Element).closest && (ev.target as Element).closest('[data-rec]');
    if (card && ev.target === card && (ev.key === 'Enter' || ev.key === ' ')) {
      ev.preventDefault();
      openRecord(card.dataset.rec);
    }
  };
  box.onclick = async (ev: MouseEvent): Promise<void> => {
    if ((ev.target as Element).closest && (ev.target as Element).closest('[data-rb-refresh]')) {
      rbCache = null; // (2.5.2: read again now)
      return renderRecordBook(box, o);
    }
    const t = ev.target as Element;
    const b = t.closest('button');
    if (b && b.dataset.recMore) {
      const r = recs.find(x => x.track.id === b.dataset.recMore);
      if (!r) return;
      return garageMenu(
        b,
        [
          { act: 'history', label: 'History of the record' },
          { act: 'race', label: 'Open the race it was set in', disabled: !r.lap.sessionId },
          '-',
          {
            act: 'out',
            label: 'Take this lap out of the records…',
            disabled: !!r.lap.readOnly,
            note: r.lap.readOnly ? 'Recorded by another source' : ''
          }
        ],
        async (act: string) => {
          if (act === 'history') openRecord(r.track.id);
          if (act === 'race') rbOpenRace(box, r.lap.sessionId);
          if (act === 'out' && (await rbTakeOut(r.lap.id, 'track'))) redraw();
        }
      );
    }
    if (b && b.dataset.recHistory) return openRecord(b.dataset.recHistory);
    const card = t.closest('[data-rec]');
    if (card && !b) return openRecord(card.dataset.rec);
    if (!b) return;
    if (b.dataset.openRace) return rbOpenRace(box, b.dataset.openRace);
    if (b.hasAttribute('data-rb-allrecs')) {
      rbView.allRecs = !rbView.allRecs;
      return redraw();
    }
    if (b.dataset.rbKind) {
      rbView.kind = b.dataset.rbKind;
      rbView.shown = 60;
      return redraw();
    }
    if (b.hasAttribute('data-rb-show')) {
      rbView.shown += 60;
      return redraw();
    }
    if (b.hasAttribute('data-rb-clear')) {
      Object.assign(rbView, { q: '', track: '', driver: '', kind: 'all', period: 'all', shown: 60 });
      return redraw();
    }
    if (b.hasAttribute('data-rb-more'))
      return garageMenu(b, [{ act: 'csv', label: `Save these ${list.length} sessions as CSV…` }], () =>
        rbSaveCsv(RecordBook.csv(list), 'SlotForge results.csv')
      );
    if (b.dataset.rbDriver) return openDriver(b.dataset.rbDriver);
  };
}
// take a lap out of the track records (kind 'track') or the personal bests ('pb'): the lap stays in its race, the next fastest takes over
async function rbTakeOut(lapId: string, kind: string) {
  const isTrack = kind === 'track';
  if (
    !(await Dialog.confirm(
      `Take this lap out of the ${isTrack ? 'track records' : 'personal bests'}?\n\nOnly the record is removed. The lap stays in its race, and the next fastest lap takes over.`,
      { ok: isTrack ? 'Take out of the records' : 'Take out of the personal bests', danger: true }
    ))
  )
    return false;
  try {
    await api.update('laps', lapId, isTrack ? { noTrackRecord: true } : { noPersonalBest: true });
  } catch (x: unknown) {
    await Dialog.alert('Could not take the lap out of the records: ' + (x as Error).message); // (audit 2026-11)
    return false;
  }
  return true;
}
// the history of a track record: the record, who holds it, how long it stood, how often it was beaten; each time it was beaten, newest first
function rbRecordWindow(
  r: SF.RecordBookTrackRecord,
  o: { helmet: (id: string) => string; redraw: () => unknown; openRace: (sid: string) => void }
) {
  const h = r.history.slice().reverse(),
    now = new Date().toISOString();
  const d = rbWindow({
    pic: typeof Garage !== 'undefined' ? Garage.trackSvg(r.track.lanes) : '',
    kicker: 'Track record · history',
    title: r.track.name || 'Track',
    body: `<div class="rb-tiles c4"><div class="rb-tile"><small>The record</small><b class="fl">${esc(RecordBook.lap(h[0].time))}</b></div><div class="rb-tile"><small>Held by</small><b class="nm">${esc(h[0].name || 'Unknown')}</b></div><div class="rb-tile"><small>Stood for</small><b>${h[0].date ? RecordBook.daysBetween(h[0].date, now) + ' d' : '—'}</b></div><div class="rb-tile"><small>Times beaten</small><b>${h.length - 1}</b></div></div>
<div class="rb-tl">${h
      .map(
        (x, i: number) =>
          `<button type="button" class="rb-tli${i === 0 ? ' now' : ''}" ${x.sessionId ? `data-open-race="${esc(x.sessionId)}"` : 'disabled'}><span class="t">${esc(RecordBook.lap(x.time))}</span>${o.helmet(x.driverId)}<span class="n"><b>${esc(x.name || 'Unknown')}</b><small>${esc([x.car, x.race].filter(Boolean).join(' · '))}</small></span><span class="dl">${h[i + 1] ? '−' + ((h[i + 1].time - x.time) / 1000).toFixed(3) : 'first'}</span><span class="when">${esc(RecordBook.day(x.date))}${i > 0 && x.date && h[i - 1].date ? `<small>stood ${RecordBook.daysBetween(x.date, h[i - 1].date)} d</small>` : ''}</span></button>`
      )
      .join('')}</div>`,
    foot: `<small>Each time the record of ${esc(r.track.name || 'this track')} was beaten in a race, newest first. A lap taken out of the records is left out.</small><span class="sp"></span>${r.lap.readOnly ? '' : '<button type="button" class="btn" data-rb-out>Take the record out…</button>'}`
  });
  d.onclick = async (ev: MouseEvent): Promise<void> => {
    const row = (ev.target as Element).closest('[data-open-race]');
    if (row) {
      d.close();
      return o.openRace(row.dataset.openRace);
    }
    if ((ev.target as Element).closest('[data-rb-out]') && (await rbTakeOut(r.lap.id, 'track'))) {
      d.close();
      o.redraw();
    }
  };
}
// (2.5.4, SlotForgeRestyle.md "Driver Page") a driver's results and records, as a page in the book (it was a window): the hero, then Overview (the figures, the
// form, the highlights, the cars, the tracks, head to head and the last races), Cars, Tracks, Head to head and Every race (filtered by car, saved as CSV)
const rbDriverView = { id: null, tab: 'overview', car: null };
function rbDriverPage(box: HTMLElement, id: string, o: SF.RecordBookDriverOptions) {
  ++subRun; // (a race or a list still loading never paints over the page)
  box.onclick = box.onchange = box.oninput = box.onkeydown = null;
  const driverRec = (o.drivers || []).find((d: SF.Driver) => d.id === id) || { id },
    name = o.nameOfDriver(id),
    trackOf = (t: string | undefined) => (o.tracks || []).find((x: SF.Track) => x.id === t) || null,
    trackName = (t: string | undefined, s?: SF.Session) =>
      rbName(o.tracks || [], t) || rbName(o.refs.tracks || [], t) || (s && s.trackName) || 'Track',
    carRec = (c: string | undefined) =>
      (o.cars || []).find((x: SF.Slotcar) => x.id === c) || (o.refs.slotcars || []).find((x: SF.Slotcar) => x.id === c) || null,
    carName = (c: string | undefined, x?: SF.Standing) =>
      c && carRec(c) ? titleOf('slotcars', carRec(c)) : (x && x.carName) || (c ? 'Deleted car' : 'No car'),
    // the metres of a lap: the length of the lane, else (a race saved before 2.5.4 has no lane) the length of the track
    lenOf = (t: string, lane: number | null) =>
      !trackOf(t)
        ? null
        : lane === null
          ? Number(trackOf(t)!.length) > 0
            ? Number(trackOf(t)!.length)
            : null
          : typeof Speed !== 'undefined'
            ? Speed.laneLength(trackOf(t), lane)
            : null;
  const p = RecordBook.profile(o.sessions, id, { records: o.records, personal: o.personal, lenOf });
  const dc = typeof Garage !== 'undefined' ? Garage.driverColor(driverRec) : '#3b82f6';
  // the colours of a car: its own looks in the Garage, else its colour, else a grey
  const carColours = (c: string | undefined) => {
    const r = carRec(c);
    if (!r || typeof Garage === 'undefined') return ['#8a93a0', '#22262c'];
    const own = typeof GarageLooks !== 'undefined' ? GarageLooks.of(r.id).colors : null;
    return Garage.carColors(r, own || (r.colour ? [r.colour] : undefined));
  };
  const carDot = (c: string | undefined) => `<span class="dv-dot" style="background:${esc(carColours(c)[0])}"></span>`,
    carPic = (c: string | undefined) => {
      const r = carRec(c);
      return `<span class="dv-pic"${r ? ` data-dp-pic="${esc(c)}"` : ''} style="--cc:${esc(carColours(c)[0])}">${r && typeof Garage !== 'undefined' ? Garage.carSvg(carColours(c), Garage.numberOf(r, titleOf('slotcars', r)), r.id + 'dv') : ''}</span>`;
    };
  const pos = (x: SF.Standing) =>
    x.dq ? 'DQ' : Number(x.pos) >= 1 && Number(x.pos) <= 3 ? `<span class="rb-pos p${esc(x.pos)}">${esc(x.pos)}</span>` : esc(x.pos ?? '—');
  const pct = (v: number) => Math.round(v * 100) + '%',
    plural = (n: number, a: string, b: string) => `${n} ${n === 1 ? a : b}`,
    dist = (m: number) => {
      const unit = typeof Speed !== 'undefined' ? Speed.distUnitOf(state.settings) : 'm';
      return unit === 'ft'
        ? `${((m * 3.28084) / 5280).toFixed(m * 3.28084 >= 52800 ? 0 : 1)} miles`
        : `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km`;
    },
    longDay = (d: any) => {
      // any: a date, or nothing (Date.parse gives NaN then)
      const t = Date.parse(d);
      return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    };
  const bestRow = p.rows.find(r => Number(r.x.best) === p.best);
  const sec = (title: string, sub: string, inner: string, more = '') =>
    `<section class="dv-sec"><div class="hd"><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}<span class="sp"></span>${more}</div>${inner}</section>`;

  const tiles = () => `<div class="rb-tiles dv-tiles">
<div class="rb-tile"><small>Races</small><b>${p.races}</b><em>${p.racing === p.races ? 'all races' : `${p.racing} races · ${p.races - p.racing} other`}</em></div>
<div class="rb-tile"><small>Wins</small><b>${p.wins}</b><em>${p.racing ? pct(p.winShare) + ' of races' : '—'}</em></div>
<div class="rb-tile"><small>Podiums</small><b>${p.podiums}</b><em>${p.racing ? pct(p.podiumShare) + ' of races' : '—'}</em></div>
<div class="rb-tile"><small>Average place</small><b>${p.avgPlace === null ? '—' : p.avgPlace.toFixed(1)}</b><em>${p.racing ? 'in ' + plural(p.racing, 'race', 'races') : 'no races yet'}</em></div>
<div class="rb-tile"><small>Laps driven</small><b>${p.laps.toLocaleString('en-GB')}</b><em>${p.metres > 0 ? esc(dist(p.metres)) : 'distance not known'}</em></div>
<div class="rb-tile"><small>Best lap</small><b class="fl">${esc(RecordBook.lap(p.best) || '—')}</b><em>${bestRow ? esc(trackName(bestRow.s.trackId, bestRow.s)) : '—'}</em></div>
<div class="rb-tile"><small>Track records</small><b${p.held.length ? ' class="rec"' : ''}>${p.held.length}</b><em>of ${plural(p.trackCount, 'track', 'tracks')}</em></div></div>`;

  // (SlotForge Grid, device-statistics preview §1 A, §2) the deslots (seen by the device, estimated from slow laps), the trigger and the lane
  // changes of the oXigen races
  const devHtml = () =>
    typeof DeviceStats === 'undefined'
      ? ''
      : DeviceStats.sectionHtml(DeviceStats.driver(o.sessions, id, { laps: o.laps, trackOf: (t: string | undefined) => trackOf(t) }));
  const colour = (n: number) => (n === 1 ? '#f5c211' : n === 2 ? '#c8ced6' : n === 3 ? '#d08a4c' : 'var(--dc)');
  const formHtml = () => {
    const line = RecordBook.formLine(
      p.rows
        .filter((r: any) => ['race', 'timed', 'endurance', 'heats'].includes(r.s.sessionType) && !r.x.dq) // any: a race of the driver: its kind is looked up in a list of words, and it may have none
        .slice(0, 30)
        .map(r => Number(r.x.pos))
    );
    return line.points.length > 1
      ? `<section class="dv-sec dv-form"><div class="hd"><b>Form</b><span>finishing place, last ${line.points.length} races, oldest on the left</span></div><div class="dv-chart"><svg viewBox="0 0 ${line.width} ${line.height}" preserveAspectRatio="none" role="img" aria-label="Finishing places of the last ${line.points.length} races"><path d="M20 10H${line.width - 20}M20 ${line.height - 10}H${line.width - 20}" stroke="currentColor" stroke-opacity=".12"/><polyline points="${line.path}" fill="none" stroke="var(--dc)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>${line.points.map(q => `<circle cx="${q.x}" cy="${q.y}" r="4.5" fill="${colour(q.pos)}"><title>${q.pos}</title></circle>`).join('')}</svg></div></section>`
      : sec('Form', '', '<p class="muted dv-pad">The form shows after two races.</p>');
  };
  const ICO = { flag: 'flag', win: 'star', run: 'bolt', rec: 'timing', car: 'car' };
  const ico = (k: keyof typeof ICO) => (typeof Icons !== 'undefined' ? Icons.svg(ICO[k], { size: 15, stroke: 1.8 }) : '');
  // the car they won most with (a tie names them all, and no card gets the badge)
  const topCars = p.mostWins ? p.cars.filter(c => c.carId && c.wins === p.mostWins) : [],
    topCar = topCars.length === 1 && p.cars.length > 1 ? topCars[0] : null;
  const hlHtml = () =>
    sec(
      'Highlights',
      '',
      `<div class="dv-hl">${[
        p.first
          ? [
              'flag',
              'First race',
              [p.first.s.setupName || 'Race', trackName(p.first.s.trackId, p.first.s)].join(' · '),
              longDay(p.first.s.date)
            ]
          : null,
        [
          'win',
          'First win',
          p.firstWin ? [p.firstWin.s.setupName || 'Race', carName(p.firstWin.x.carId, p.firstWin.x)].join(' · ') : 'not yet',
          p.firstWin ? longDay(p.firstWin.s.date) : '—'
        ],
        ['run', 'Longest winning run', 'races won in a row', String(p.streak)],
        ['rec', 'Track records held', p.held.map(l => trackName(l.trackId)).join(', ') || 'none yet', String(p.held.length)],
        topCars.length ? ['car', 'Most wins with', topCars.map(c => carName(c.carId)).join(', '), String(p.mostWins)] : null
      ]
        .filter(Boolean)
        .map(([k, a, b, v]: any) => `<div><i>${ico(k)}</i><span>${esc(a)}<small>${esc(b)}</small></span><b>${esc(v)}</b></div>`) // any: a highlight: filter(Boolean) took out the empty ones, which the types do not see
        .join('')}</div>`
    );
  const carsHtml = () =>
    sec(
      'Cars',
      `${plural(p.cars.length, 'car', 'cars')} driven, most raced first`,
      p.cars.length
        ? `<div class="dv-cars">${p.cars
            .map(
              c => `<div class="dv-car" style="--cc:${esc(carColours(c.carId)[0])}">${c.carId && carRec(c.carId) ? `<button type="button" class="top${topCar && topCar.carId === c.carId ? ' badged' : ''}" data-dp-car="${esc(c.carId)}" title="Open ${esc(carName(c.carId))} in Slotcars">` : `<div class="top${topCar && topCar.carId === c.carId ? ' badged' : ''}">`}${carPic(c.carId)}<span><b class="n">${esc(carName(c.carId))}</b><small>${esc([carRec(c.carId) && carRec(c.carId)!.scale, `raced ${longDay(c.first)}${c.last && c.last !== c.first ? ' – ' + longDay(c.last) : ''}`].filter(Boolean).join(' · '))}</small></span>${topCar && topCar.carId === c.carId ? '<span class="dv-badge">Most wins</span>' : ''}${c.carId && carRec(c.carId) ? '</button>' : '</div>'}
<div class="share" title="${esc(plural(c.races, 'race', 'races'))} of ${p.races}"><span style="width:${Math.max(2, Math.round((100 * c.races) / Math.max(1, p.races)))}%"></span></div>
<div class="nums"><div><small>Races</small><b>${c.races}</b></div><div><small>Wins</small><b>${c.wins}</b></div><div><small>Podiums</small><b>${c.podiums}</b></div><div><small>Laps</small><b>${c.laps.toLocaleString('en-GB')}</b></div></div>
${c.tracks.map((t: { trackId: string; record?: boolean; best: number; races: number }) => `<div class="tr"><span>${esc(trackName(t.trackId))}</span><span class="fl${t.record ? ' rec' : ''}" title="${t.record ? 'Track record' : 'Best lap with this car'}">${esc(RecordBook.lap(t.best) || '—')}</span><small>${esc(plural(t.races, 'race', 'races'))}</small></div>`).join('')}</div>`
            )
            .join('')}</div>`
        : '<p class="muted dv-pad">No cars yet.</p>'
    );
  const tracksHtml = () =>
    sec(
      'Tracks',
      'personal best and the record',
      `<div class="rb-tbl"><div class="rb-tr dv-tk h"><span>Track</span><span>Races</span><span>Wins</span><span>Avg</span><span>Best lap</span><span>With</span><span>To record</span><span></span></div>${p.tracks
        .map(
          t =>
            `<div class="rb-tr dv-tk"><span><b>${esc(trackName(t.trackId))}</b></span><span class="m">${t.races || '—'}</span><span class="m">${t.races ? t.wins : '—'}</span><span class="m">${t.avg === null ? '—' : t.avg.toFixed(1)}</span><span class="m fl${t.holds ? ' rec' : ''}">${esc(RecordBook.lap(t.best) || '—')}</span><span>${t.best ? carDot(t.carId) + esc(carName(t.carId)) : ''}</span><span class="m">${t.holds ? '<span class="fl rec">record</span>' : t.gap !== null ? '+' + (t.gap / 1000).toFixed(3) : '—'}</span><span>${t.pb && !t.pb.readOnly ? `<button type="button" class="btn sm ghost" data-pb-out="${esc(t.pb.id)}" title="Take this lap out of the personal bests">Take out…</button>` : t.pb ? '<small class="muted" title="Recorded by another source">Other source</small>' : ''}</span></div>`
        )
        .join('')}</div>`
    );
  const rivalsHtml = () =>
    sec(
      'Head to head',
      'in the races they drove together',
      p.rivals.length
        ? `<div class="rb-tbl"><div class="rb-tr dv-rv h"><span>Rival</span><span>Races</span><span>Ahead</span><span></span></div>${p.rivals
            .map(
              r =>
                `<button type="button" class="rb-tr dv-rv" data-rb-driver="${esc(r.driverId)}" title="Open ${esc(o.nameOfDriver(r.driverId))}"><span class="who">${o.helmet(r.driverId)}<b>${esc(o.nameOfDriver(r.driverId) || r.name)}</b></span><span class="m">${r.races}</span><span><span class="dv-hh" role="img" aria-label="${esc(name)} ahead ${r.ahead} of ${r.races}"><span style="width:${(100 * r.ahead) / r.races}%"></span></span></span><span class="m">${r.ahead} – ${r.races - r.ahead}</span></button>`
            )
            .join('')}</div>`
        : '<p class="muted dv-pad">No races with other drivers yet.</p>'
    );
  const racesHtml = (n: number) => {
    const car = rbDriverView.car,
      list = car === null ? p.rows : p.rows.filter(r => (r.x.carId || '') === car),
      shown = n ? list.slice(0, n) : list,
      lanes = shown.some(r => Number.isInteger(r.x.lane)); // (races saved before 2.5.4 have no lane: no Lane column then)
    const chips =
      p.cars.length > 1
        ? `<div class="dv-chips" role="group" aria-label="Car"><button type="button" class="gx-chip${car === null ? ' on' : ''}" data-dp-only="" aria-pressed="${car === null}">All cars<small>${p.rows.length}</small></button>${p.cars.map(c => `<button type="button" class="gx-chip${car === c.carId ? ' on' : ''}" data-dp-only="${esc(c.carId)}" data-dp-has aria-pressed="${car === c.carId}">${carDot(c.carId)}${esc(carName(c.carId))}<small>${c.races}</small></button>`).join('')}</div>`
        : '';
    return sec(
      n ? 'Last races' : 'Every race',
      `${plural(list.length, 'session', 'sessions')}, newest first`,
      `${n ? '' : chips}<div class="rb-tbl${lanes ? '' : ' nolane'}"><div class="rb-tr dv-rc h"><span>Date</span><span>Race</span><span>Track</span><span>Car</span><span>Car no.</span><span>Place</span><span>Best</span><span>Laps</span><span>Points</span></div>${shown
        .map(
          ({ s, x }: any) =>
            // any: a race of the driver: its kind is looked up in a list of words, and it may have none
            `<button type="button" class="rb-tr dv-rc" data-open-race="${esc(s.id)}"><span class="m">${esc(longDay(s.date))}</span><span>${esc(s.setupName || (RecordBook.KIND as Record<string, string>)[s.sessionType] || 'Race')}</span><span>${esc(trackName(s.trackId, s))}</span><span>${carDot(x.carId)}${esc(carName(x.carId, x))}</span><span class="m">${Number.isInteger(x.lane) ? x.lane! + 1 : '—'}</span><span>${pos(x)}</span><span class="m fl">${esc(RecordBook.lap(x.best) || '—')}</span><span class="m">${esc(x.laps ?? '—')}</span><span class="m">${esc(x.points ?? '—')}</span></button>`
        )
        .join('')}</div>`,
      n
        ? list.length > n
          ? `<button type="button" class="rb-link" data-dp-tab="races">All ${list.length} ›</button>`
          : ''
        : `<span class="muted" role="status" data-csvmsg></span><button type="button" class="btn sm" data-rb-csv>Save as CSV…</button>`
    );
  };
  const TABS = [
    ['overview', 'Overview', ''],
    ['cars', 'Cars', p.cars.length],
    ['tracks', 'Tracks', p.tracks.length],
    ['rivals', 'Head to head', p.rivals.length],
    ['races', 'Every race', p.races]
  ];
  const draw = () => {
    const tab = rbDriverView.tab,
      body =
        tab === 'cars'
          ? carsHtml()
          : tab === 'tracks'
            ? tracksHtml()
            : tab === 'rivals'
              ? rivalsHtml()
              : tab === 'races'
                ? racesHtml(0)
                : !p.races && p.tracks.length
                  ? `<div class="rr-empty"><h3>No races here yet</h3><p class="muted">${esc(name)} has personal bests recorded by another source.</p></div>${tracksHtml()}`
                  : p.races
                    ? `${tiles()}${devHtml()}<div class="dv-two">${formHtml()}${hlHtml()}</div>${carsHtml()}<div class="dv-two">${tracksHtml()}${rivalsHtml()}</div>${racesHtml(8)}`
                    : `<div class="rr-empty"><h3>No races yet</h3><p class="muted">${esc(name)} has not raced yet. Every race they drive shows up here.</p></div>`;
    box.innerHTML = `<div class="rb-back"><button type="button" class="btn ghost" data-rb-back>${RB_ICON.back}${esc(o.backLabel || 'Record book')}</button></div><div class="dv" style="--dc:${esc(dc)}">
<div class="dv-hero">${o.helmet(id)}<div class="who"><small class="k">Driver · results and records</small><h2>${esc(name)}</h2><p>${esc(
      p.races
        ? [
            `Racing since ${longDay(p.first.s.date)}`,
            `last raced ${longDay(p.last)}`,
            plural(p.cars.length, 'car', 'cars'),
            plural(p.tracks.length, 'track', 'tracks')
          ].join(' · ')
        : 'No races yet'
    )}</p></div>${(o.drivers || []).some((d: SF.Driver) => d.id === id) ? '<button type="button" class="btn" data-dp-open>Open in Drivers</button>' : ''}</div>
<div class="dv-tabs" role="tablist">${TABS.map(([k, l, n]) => `<button type="button" role="tab" class="${k === tab ? 'on' : ''}" aria-selected="${k === tab}" data-dp-tab="${k}">${esc(l)}${n !== '' ? `<small>${n}</small>` : ''}</button>`).join('')}</div>
${body}</div>`;
    void rbDriverPics(box, o.carRevision);
  };
  box.onclick = async (ev: MouseEvent): Promise<void> => {
    const b = (ev.target as Element).closest('button');
    if (!b || !box.contains(b)) return; // (the click that drew this page, from a race's Back button, still bubbles up to here)
    if (b.hasAttribute('data-rb-back')) return o.back();
    if (b.dataset.dpTab) {
      rbDriverView.tab = b.dataset.dpTab;
      draw();
      return window.scrollTo && window.scrollTo(0, 0);
    }
    if (b.hasAttribute('data-dp-only')) {
      rbDriverView.car = b.hasAttribute('data-dp-has') ? b.dataset.dpOnly : null;
      return draw();
    }
    if (b.dataset.rbDriver) {
      Object.assign(rbDriverView, { id: b.dataset.rbDriver, tab: 'overview', car: null });
      return rbDriverPage(box, b.dataset.rbDriver, o);
    }
    if (b.dataset.openRace)
      return o.openRace(
        b.dataset.openRace,
        Object.assign(() => o.reload(id), { label: name }) // (back reads the book again: the race may have been corrected or deleted)
      );
    if (b.dataset.dpCar) {
      state.focusCar = b.dataset.dpCar;
      state.tab = 'database';
      state.sub = 'slotcars';
      return render();
    }
    if (b.hasAttribute('data-dp-open')) {
      state.focusDriver = id;
      state.tab = 'database';
      state.sub = 'drivers';
      return render();
    }
    if (b.dataset.pbOut && (await rbTakeOut(b.dataset.pbOut, 'pb'))) {
      rbCache = null; // (the personal bests are read again)
      return o.reload(id);
    }
    if (b.hasAttribute('data-rb-csv')) {
      const car = rbDriverView.car,
        rows = car === null ? p.rows : p.rows.filter(r => (r.x.carId || '') === car);
      rbSaveCsv(RecordBook.driverCsv({ ...p, rows }, name), `${name} - races.csv`, box.querySelector('[data-csvmsg]'));
    }
  };
  draw();
}
// the photos of the cars on a driver's page, after it is drawn (a car without one keeps its drawing)
async function rbDriverPics(box: HTMLElement, revision: unknown) {
  if (!api.cataloguePicture || !revision) return;
  const els = [...box.querySelectorAll('[data-dp-pic]')],
    ids = [...new Set(els.map(e => e.dataset.dpPic))],
    run = subRun;
  for (const id of ids) {
    let pic = '';
    try {
      pic = await (typeof CatalogueThumbnails === 'undefined'
        ? api.cataloguePicture('slotcars', id, revision)
        : CatalogueThumbnails.get(JSON.stringify(['slotcars', id, revision]), () => api.cataloguePicture!('slotcars', id, revision)));
    } catch {
      /* a missing picture keeps the drawing */
    }
    if (run !== subRun || !box.isConnected) return;
    if (typeof pic !== 'string' || !/^data:image\//i.test(pic)) continue;
    for (const e of box.querySelectorAll(`[data-dp-pic="${CSS.escape(id)}"]`)) {
      e.classList.add('photo');
      e.innerHTML = `<img src="${esc(pic)}" alt="">`;
    }
  }
}
// a race opened in place: back to the book, then the race report (lap times 100 at a time)
async function rbOpenRace(box: HTMLElement, id: string | undefined, back?: SF.RecordBookBack): Promise<void> {
  let offset = 0;
  const draw = async () => {
    const run = ++subRun;
    let page, detail, teamLaps;
    try {
      page = await api.historyPage!('racing', {});
      detail = await api.historySession('racing', id, { offset, revision: page.revision });
      teamLaps = await wholeRaceLaps('racing', id, detail, page.revision);
    } catch (error: unknown) {
      if (run !== subRun) return;
      box.innerHTML = `<p role="alert">Could not open the race: ${esc((error as Error).message)}</p><button class="btn" data-rb-back>Back</button>`;
      box.querySelector('[data-rb-back]').onclick = () => (back ? back() : renderRecordBook(box));
      return;
    }
    if (run !== subRun) return;
    if (!detail) return back ? back() : renderRecordBook(box);
    box.onclick = box.onchange = box.oninput = box.onkeydown = null;
    box.innerHTML = `<div class="rb-back"><button type="button" class="btn ghost" data-rb-back>${RB_ICON.back}${back ? esc(back.label || 'Back') : 'Record book'}</button>${detail.session.correction && detail.session.correction.length ? '<span class="rb-tag adj">Corrected</span>' : ''}</div><div class="rb-race"></div>`;
    const inner = box.querySelector('.rb-race');
    box.querySelector('[data-rb-back]').onclick = () => (back ? back() : renderRecordBook(box)); // (2.5.4: a race opened from a driver's page goes back to it)
    const refs = {};
    for (const k of ['sessions', 'tracks', 'drivers', 'slotcars'])
      (refs as Record<string, SF.RecordBase[]>)[k] = [...(page.refs[k] || []), ...(detail.refs[k] || [])];
    await renderResultsPool(inner, 'racing', {
      sessions: [detail.session],
      laps: detail.laps || [],
      refs,
      page: { ...page, tracks: { items: [] }, personal: { items: [] } },
      detail,
      teamLaps,
      reload: draw,
      only: true
    });
    const card = inner.querySelector('details.sess');
    if (!card) return;
    card.open = true;
    const paging = document.createElement('div');
    paging.className = 'row history-laps';
    paging.innerHTML = `<span>Lap times ${detail.total ? offset + 1 : 0}–${Math.min(detail.total, offset + 100)} of ${detail.total}</span><button class="btn" data-laps-prev ${offset ? '' : 'disabled'}>Previous laps</button><button class="btn" data-laps-next ${offset + 100 < detail.total ? '' : 'disabled'}>Next laps</button>`;
    const lh = card.querySelector('.rr-laphead');
    if (lh) lh.after(paging);
    paging.onclick = (ev: MouseEvent) => {
      ev.stopPropagation();
      if ((ev.target as Element).closest('[data-laps-prev]')) offset = Math.max(0, offset - 100);
      else if ((ev.target as Element).closest('[data-laps-next]')) offset += 100;
      else return;
      void draw();
    };
  };
  return draw();
}
// correct a saved result: add time, take laps away or put a car out, with a reason; the new order is shown as it is typed
async function rbCorrect(sessionId: string, done: () => unknown) {
  const all = await api.list('sessions'),
    s = all.find(x => x.id === sessionId);
  if (!s || !RecordBook.canCorrect(s)) {
    await Dialog.alert(
      'This result cannot be corrected here. A heat race or a race scored by points takes its order from the heats or the points.'
    );
    return;
  }
  const rows = (s.standings || []).map((x, i) => ({ x, i })).sort((a, b) => (Number(a.x.pos) || 99) - (Number(b.x.pos) || 99));
  const edits: Record<string, { ms?: number; laps?: number; dq?: boolean }> = {};
  const d = rbWindow({
    pic: typeof Garage !== 'undefined' ? Garage.trackSvg(4) : '',
    kicker: `Correct a result · ${s.setupName || 'Race'} · ${RecordBook.day((s as any).date)}`, // any: a session's date, which day() reads even when it is missing
    title: 'Correct the result',
    body: `<p class="muted rb-lead">Add time, take laps away or put a car out after the race was saved. The order is worked out again; the report says it was corrected, with your reason.</p>
<div class="rb-tbl rb-cortbl"><div class="rb-cor h"><span>Place</span><span>Driver</span><span>Laps</span><span>Add time (s)</span><span>Take laps</span><span>Out</span><span>New place</span></div>${rows
      .map(
        ({ x, i }) =>
          `<div class="rb-cor" data-row="${i}"><span>${Number(x.pos) <= 3 ? `<span class="rb-pos p${esc(x.pos)}">${esc(x.pos)}</span>` : esc(x.pos)}</span><span class="nm">${esc(x.driverName || x.teamName || '')}</span><span class="m">${esc(x.laps)}</span><input type="number" step="0.001" value="0" data-ms="${i}" aria-label="Seconds to add for ${esc(x.driverName || '')}"><input type="number" min="0" step="1" value="0" data-laps="${i}" aria-label="Laps to take away from ${esc(x.driverName || '')}"><label class="rb-out"><input type="checkbox" data-dq="${i}"${x.dq ? ' checked' : ''}> Out</label><span class="mv" data-mv="${i}">—</span></div>`
      )
      .join('')}</div>
<label class="rb-why">Why<input type="text" data-why maxlength="300" placeholder="Jump start, seen on the video after the race"></label>
${RecordBook.inChamp(s) ? '<div class="rb-champnote">This race is a round of a championship: its standings follow the new order (the points come from the places).</div>' : ''}<p class="error" data-err role="alert"></p>`,
    foot: `<small>Records and personal bests stay: a correction changes the order, not the laps.</small><span class="sp"></span><button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn primary" data-save>Save the correction</button>`
  });
  const preview = () => {
    const next = RecordBook.correct(s.standings as SF.Standing[], edits);
    for (const y of next) {
      const mv = d.querySelector(`[data-mv="${y.wasIndex}"]`),
        row = d.querySelector(`[data-row="${y.wasIndex}"]`);
      const moved = y.pos !== y.wasPos;
      mv.textContent = !moved ? (y.dq ? 'out' : '—') : y.pos! < y.wasPos! ? '▲ ' + y.pos : '▼ ' + y.pos;
      mv.className = 'mv' + (moved ? (y.pos! < y.wasPos! ? ' up' : ' dn') : '');
      row.classList.toggle('chg', !!edits[y.wasIndex as number] || moved);
    }
  };
  d.oninput = d.onchange = ev => {
    const t = ev.target as HTMLInputElement,
      i = t.dataset.ms ?? t.dataset.laps ?? t.dataset.dq;
    if (i === undefined) return;
    const e = (edits[i] = edits[i] || {});
    if (t.dataset.ms !== undefined) e.ms = Math.round((Number(t.value) || 0) * 1000);
    if (t.dataset.laps !== undefined) e.laps = Math.max(0, Math.floor(Number(t.value) || 0));
    if (t.dataset.dq !== undefined) e.dq = t.checked;
    preview();
  };
  d.querySelector('[data-cancel]').onclick = () => d.close();
  d.querySelector('[data-save]').onclick = async () => {
    const why = d.querySelector('[data-why]').value.trim();
    const changed = Object.entries(edits).some(
      ([i, e]) => e.ms || e.laps || (e.dq !== undefined && !!e.dq !== !!s.standings![i as any].dq) // any: an index from Object.entries (a string), used on the list as it is
    );
    if (!changed) {
      d.querySelector('[data-err]').textContent = 'Nothing is changed yet.';
      return;
    }
    if (!why) {
      d.querySelector('[data-err]').textContent = 'Say why, so the report can tell.';
      return;
    }
    const c = RecordBook.correction(s, edits, why);
    try {
      await api.update('sessions', s.id, {
        standings: c.standings,
        correction: [...(Array.isArray(s.correction) ? s.correction : []), c.entry],
        ...(s.champ ? { champ: s.champ } : {})
      });
      d.close();
      await done();
    } catch (x: unknown) {
      d.querySelector('[data-err]').textContent = 'It could not be saved: ' + (x as Error).message;
    }
  };
}
