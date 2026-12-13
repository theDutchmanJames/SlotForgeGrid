// Championships on screen (1.55.0): the list and the editor in Race Setup > Championships. What a championship is and every change to it is in championship.js;
// this file draws it and passes on what is clicked. The next session of a championship waits on the Home tab (landing.js).
let chEd: any = null; // any: SF.ChampEditor or null (the editor's handlers read it after an await, before they check it); the championship being edited: { id, draft, dirty, open (the ids of the rounds that are open), sections (the sections that are open), rail (the row of the rail that is marked), lists, msg, history }

// the lists the page needs (race setups for the sessions, tracks for the rounds, drivers and teams for the roster, saved sessions for what was driven)
async function champLists(champIds: string[]) {
  const [setups, tracks, drivers, teams, sessions] = await Promise.all([
    api.list('racesetups'),
    ...['tracks', 'drivers', 'teams'].map(e => (typeof referenceList === 'function' ? referenceList(e) : api.list(e as SF.Entity))),
    api.editorRead
      ? EditorData.setupHistory(api, 'champ-progress', { champIds }).then((p: { items: SF.Session[] }) => p.items)
      : api.list('sessions')
  ]);
  return { setups: setups || [], tracks: tracks || [], drivers: drivers || [], teams: teams || [], sessions: sessions || [] };
}

async function renderChampionships(box: SF.ChampBox) {
  manager = null;
  const opening = chEd,
    request = {};
  box.champListRequest = request;
  const list = (await api.list('championships')).map(r => ({ raw: r, c: Champ.clean(r, true) }));
  const L = await champLists(opening ? (opening.id ? [opening.id] : []) : list.map(r => r.raw.id));
  if (box.champListRequest !== request || chEd !== opening || box.isConnected === false) return;
  if (chEd) {
    chEd.lists = L;
    return renderChampionshipEditor(box);
  }
  const row = ({ raw, c }: { raw: SF.Championship; c: SF.SavedChamp }) => {
    const p = Champ.progress(c, L.sessions),
      bad = Champ.problems(c, L);
    // (2.4.0) a card, as the race setups: its size, how far it is driven (a bar), and what is not right yet
    const pct = p.total ? Math.round((100 * p.driven) / p.total) : 0;
    return `<article class="rscard syscard ss-ch" data-champ="${esc(raw.id)}"><div class="rsidentity" data-kind="system"><div class="rshead"><span class="rstile">${Icons.svg('championship', { size: 22 })}</span><div class="rstitle"><div class="rseye">Championship</div><div class="rsname">${esc(c.name || '(unnamed)')}</div></div></div><div class="rspills">${String(
      Champ.describe(c)
    )
      .split(' · ')
      .map((x: string) => `<span class="rspill">${esc(x)}</span>`)
      .join('')}</div></div>
      <section class="rslinked"><div class="rslinked-head"><strong>Driven</strong><span>${p.total ? `${p.driven} of ${p.total} sessions driven${p.complete ? ' · finished' : ''}` : 'nothing to drive yet'}</span></div><div class="chprog${p.complete ? ' full' : ''}"><i style="width:${pct}%"></i></div>${bad.length ? `<ul class="issues">${bad.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}</section>
      <div class="row rsactions"><button class="btn" data-edit="${esc(raw.id)}">Edit</button><button class="btn" data-dup="${esc(raw.id)}">Duplicate</button><button class="btn danger" data-del="${esc(raw.id)}">Delete</button></div></article>`;
  };
  box.innerHTML =
    `
    <div class="row"><button class="btn primary" id="newch"${list.length ? '' : ' hidden'}>＋ New championship</button></div>
    ` +
    (list.length
      ? `<div class="rscards champcards" id="chlist">${list.map(row).join('')}</div>`
      : `<div id="chlist">${typeof EmptyCard !== 'undefined' ? EmptyCard.html('championship', { proxy: 'newch' }) : '<p class="muted">No championships yet.</p>'}</div>`);
  box.onclick = async (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.id === 'newch') {
      chEd = { id: null, draft: Champ.blank(), dirty: true, open: new Set(), lists: L, msg: '' };
      chEd.open.add(chEd.draft.rounds[0].id);
      return renderChampionships(box);
    }
    const r = list.find(x => x.raw.id === (b.dataset.edit || b.dataset.dup || b.dataset.del));
    if (!r) return;
    if (b.dataset.edit) {
      chEd = { id: r.raw.id, draft: clone(r.c), dirty: false, open: new Set(), lists: L, msg: '' };
      const n = Champ.progress(r.c, L.sessions).next;
      chEd.open.add((n ? r.c.rounds[n.round] : r.c.rounds[0] || { id: '' }).id);
      return renderChampionships(box);
    }
    if (b.dataset.dup) {
      const x: SF.SavedChamp = clone(r.c);
      x.name = (x.name + ' (copy)').slice(0, Champ.LIMITS.name);
      delete x.adjustments; // (2.4.0 review) the points given by hand belong to the season of the original, not to the copy
      x.rounds.forEach((q: { id?: string; sessions: { id?: string; skipped?: boolean }[] }) => {
        delete q.id;
        q.sessions.forEach(s => {
          delete s.id;
          delete s.skipped;
        });
      });
      await api.add('championships', Champ.clean(x));
      return renderChampionships(box);
    }
    if (
      b.dataset.del &&
      (await Dialog.confirm(
        `Delete the championship "${r.c.name}"?\n\nThe races that were driven for it stay in Results and Records, as normal races.\n\nThis can't be undone.`,
        { ok: 'Delete', danger: true }
      ))
    ) {
      await api.remove('championships', r.raw.id);
      renderChampionships(box);
    }
  };
  box.onchange = box.oninput = box.onpointerdown = null;
}

// 1.78.0: the editor has the look of the system forms: a header, a rail and sections that fold (the design is board 10 in docs/ui-reference/race-systems). id: the section and its row in the rail;
// dom: the id of the card. The words (the sentence, the pills, the notes of the rail) are made in championshipwords.js.
const CH_SECTIONS = [
  { id: 'rounds', dom: 'ch-roundsbox', title: 'Rounds', ask: 'The rounds, and the sessions you drive in each', icon: 'flag' },
  { id: 'points', dom: 'ch-pointsbox', title: 'Points table', ask: 'How many points does each finishing place get?', icon: 'star' },
  { id: 'roster', dom: 'ch-rosterbox', title: 'Roster', ask: 'Who drives this championship?', icon: 'driver' },
  {
    id: 'bonus',
    dom: 'ch-bonusbox',
    title: 'Bonus points',
    ask: 'Extra points for the fastest lap, the pole and the start',
    icon: 'bolt',
    optional: true
  },
  {
    id: 'drops',
    dom: 'ch-dropsbox',
    title: 'Dropped results',
    ask: 'The worst round results that do not count',
    icon: 'trash',
    optional: true
  },
  {
    id: 'teams',
    dom: 'ch-teamsbox',
    title: 'Teams, ties and sprints',
    railTitle: 'Teams and ties',
    ask: 'Team points, who wins a tie, and what a sprint is worth',
    icon: 'users',
    optional: true
  }
];
// the sections that are open when the editor opens: the rounds, the points and the roster, and the others when something in them is not the standard
const chOpenAtStart = (d: SF.ChampRecord) => {
  const s = new Set(['rounds', 'points', 'roster']);
  if (ChampWords.bonusBits(d).length) s.add('bonus');
  if (d.drops) s.add('drops');
  if (ChampWords.teamBits(d).length) s.add('teams');
  return s;
};
// (2.4.0 review) what the editor writes keeps what was saved elsewhere meanwhile: the adjustments of the standings, and a skipped session (Home) whose
// race setup the editor did not change. data: the record the editor writes; saved: the record as it is stored now (or null)
function champKeepSaved(data: SF.ChampRecord, saved: SF.Championship | null) {
  if (!saved) return data;
  const out = JSON.parse(JSON.stringify(data));
  if (Array.isArray(saved.adjustments) && saved.adjustments.length) out.adjustments = JSON.parse(JSON.stringify(saved.adjustments));
  else delete out.adjustments;
  const was = new Map<string, SF.ChampSession>();
  (saved.rounds || []).forEach((r: SF.ChampRound) => (r.sessions || []).forEach((s: SF.ChampSession) => was.set(r.id + ':' + s.id, s)));
  out.rounds.forEach((r: SF.ChampRound) =>
    r.sessions.forEach((s: SF.ChampSession) => {
      const w = was.get(r.id + ':' + s.id);
      if (!w || w.setup !== s.setup) return;
      if (w.skipped === true) s.skipped = true;
      else delete s.skipped;
    })
  );
  return out;
}
const CH_SPRINT_HINT = { nearest: '12.5 becomes 13', up: '12.2 becomes 13', down: '12.8 becomes 12', none: '12.5 stays 12.5' };

function renderChampionshipEditor(box: SF.ChampBox) {
  const d: SF.ChampRecord = chEd.draft,
    L: SF.ChampEditorLists = chEd.lists,
    $ = (id: string) => document.getElementById(id);
  if (!chEd.sections) chEd.sections = chOpenAtStart(d); // (the sections that are open; what you open or close is kept while you edit)
  if (!chEd.rail) chEd.rail = 'rounds'; // (the row of the rail that is marked: the section that was opened last)
  const I = (name: string, size?: number) => Icons.svg(name, { size: size || 16, stroke: 2 });
  const kindWord = Champ.KIND_LABEL;
  const setupOf = (id: string) => L.setups.find((s: SF.RaceSetup) => s.id === id) || null;
  const wctx = () => ({ setups: L.setups, tracks: L.tracks, sessions: L.sessions, id: chEd.id, saved: !!chEd.id });
  const prog = () => Champ.progress({ ...d, id: chEd.id }, L.sessions);
  const nameOf = (list: SF.RecordBase[], e: string, id: string) => {
    const x = list.find((r: SF.RecordBase) => r.id === id);
    return x ? titleOf(e, x) || '(unnamed)' : '';
  };
  const note = (tone: string, html: string) =>
    `<div class="rsnote ${tone}"><span class="rsnic">${Icons.svg(tone === 'warn' ? 'alert' : tone === 'good' ? 'check' : 'info', { size: 18, stroke: 1.8 })}</span><span>${html}</span></div>`;

  // ---- the rounds, the sessions and the roster ----
  const setupOptions = (s: SF.ChampSession) => {
    const ok = L.setups.filter((x: SF.RaceSetup) => Champ.kindOf(x)),
      cur = s.setup && !ok.some((x: SF.RaceSetup) => x.id === s.setup) ? setupOf(s.setup) : null;
    return (
      `<option value="">(choose a race setup)</option>` +
      ok
        .map(
          (x: SF.RaceSetup) => `<option value="${esc(x.id)}"${x.id === s.setup ? ' selected' : ''}>${esc(x.name || '(unnamed)')}</option>`
        )
        .join('') +
      (s.setup && !ok.some((x: SF.RaceSetup) => x.id === s.setup)
        ? `<option value="${esc(s.setup)}" selected>${cur ? esc((cur.name || '(unnamed)') + ' (a Time Token Session: not allowed)') : '(this race setup was deleted)'}</option>`
        : '')
    );
  };
  const sessionHtml = (r: SF.ChampRound, i: number, s: SF.ChampSession, k: number) => {
    const setup = setupOf(s.setup),
      kind = Champ.kindOf(setup),
      last = r.sessions.length - 1;
    const pts =
      kind === 'race'
        ? `<select data-sf="${i}:${k}:share" aria-label="Points count for session ${k + 1} of round ${i + 1}">${Champ.SHARES.map(v => `<option value="${v}"${v === s.share ? ' selected' : ''}>${v === 100 ? '100% (full points)' : v === 50 ? '50% (a sprint)' : 'None'}</option>`).join('')}</select>`
        : kind === 'qualifying'
          ? '<span class="muted">sets the grid of the race</span>'
          : kind === 'practice'
            ? '<span class="muted">never gives points</span>'
            : '<span class="muted">–</span>';
    return `<div class="chses" data-ses="${i}:${k}"><span class="chnum">${k + 1}</span>
      <select data-sf="${i}:${k}:setup" aria-label="Race setup of session ${k + 1} of round ${i + 1}">${setupOptions(s)}</select>
      <span class="chkind${kind ? ' k-' + kind : ''}">${kind ? esc(kindWord[kind]) : '–'}</span><span class="chpts">${pts}</span>
      <span class="chbtns"><button type="button" class="ib" data-sup="${i}:${k}" aria-label="Move session ${k + 1} of round ${i + 1} up" title="Move up"${k === 0 ? ' disabled' : ''}>${I('up')}</button><button type="button" class="ib" data-sdown="${i}:${k}" aria-label="Move session ${k + 1} of round ${i + 1} down" title="Move down"${k === last ? ' disabled' : ''}>${I('down')}</button><button type="button" class="ib" data-sdel="${i}:${k}" aria-label="Remove session ${k + 1} of round ${i + 1}" title="Remove this session">${I('x')}</button></span></div>`;
  };
  const roundHtml = (r: SF.ChampRound, i: number, p: ReturnType<typeof Champ.progress>, looks: boolean[]) => {
    const st = p.rounds[i],
      pill = ChampWords.roundPill(st.state, looks[i]),
      open = chEd.open.has(r.id);
    const track = nameOf(L.tracks, 'tracks', r.track);
    return (
      `<details class="chround${st.state === 'next' ? ' next' : ''}${looks[i] ? ' look' : ''}" data-round="${i}"${open ? ' open' : ''}><summary><span class="chrn">Round ${i + 1}</span><span class="chrdate">${esc(Champ.dateText(r.date, { short: true }))}</span><span class="chrname">${esc(r.name)}</span><span class="chrtrack muted">${esc(track || (r.track ? '(deleted track)' : 'track of the race setup'))}</span>` +
      `<span class="muted">${r.sessions.length} ${r.sessions.length === 1 ? 'session' : 'sessions'}${st.driven ? ` · ${st.driven} driven` : ''}</span>${pill ? `<span class="chpill ${pill.tone}">${esc(pill.text)}</span>` : ''}</summary>
      <div class="chrbody"><div class="fgrid c3">
        <div class="field"><label for="ch-rn-${i}">Round name</label><input type="text" id="ch-rn-${i}" data-rf="${i}:name" value="${esc(r.name)}" maxlength="${Champ.LIMITS.roundName}" placeholder="Round ${i + 1}"></div>
        <div class="field"><label for="ch-rt-${i}">Track</label><select id="ch-rt-${i}" data-rf="${i}:track"><option value="">(the track of the race setup)</option>${L.tracks.map((t: SF.Track) => `<option value="${esc(t.id)}"${t.id === r.track ? ' selected' : ''}>${esc(t.name || '(unnamed)')}</option>`).join('')}</select></div>
        <div class="field"><label for="ch-rd-${i}">Date (optional)</label><input type="date" id="ch-rd-${i}" data-rf="${i}:date" value="${esc(Champ.dateOf(r.date))}">${r.date && !Champ.dateOf(r.date) ? `<span class="hint chdatewas">Written before as “${esc(r.date)}”: choose the date.</span>` : ''}</div></div>
        <h4>Sessions of this round, in the order you drive them</h4>
        ${r.sessions.length ? `<div class="chses chh" aria-hidden="true"><span></span><span>Race setup</span><span>Kind</span><span>Points</span><span></span></div>${r.sessions.map((s: SF.ChampSession, k: number) => sessionHtml(r, i, s, k)).join('')}` : '<p class="muted">No sessions yet. Add a practice, a qualifying or a race.</p>'}
        <div class="row"><button type="button" class="btn" data-sadd="${i}"${r.sessions.length >= Champ.LIMITS.sessions ? ' disabled' : ''}>${I('plus')} Add a session</button>
          <button type="button" class="btn" data-rup="${i}"${i === 0 ? ' disabled' : ''}>${I('up')} Move this round up</button><button type="button" class="btn" data-rdown="${i}"${i === d.rounds.length - 1 ? ' disabled' : ''}>${I('down')} Move this round down</button>
          <span class="chgrow"></span><button type="button" class="btn danger" data-rdel="${i}">${I('trash')} Delete this round</button></div></div></details>`
    );
  };
  const roundsHtml = () => {
    const p = prog(),
      looks = ChampWords.looks(d, wctx());
    return d.rounds.length
      ? d.rounds.map((r: SF.ChampRound, i: number) => roundHtml(r, i, p, looks)).join('')
      : '<p class="muted">No rounds yet. Add the first round.</p>';
  };
  const remarksHtml = () =>
    ChampWords.remarks(d, wctx())
      .map((t: string) => note('warn', esc(t)))
      .join('');
  const rosterHtml = () => {
    const have = new Set(d.roster.map((x: SF.ChampRosterEntry) => x.driver)),
      free = L.drivers.filter((x: SF.Driver) => !have.has(x.id));
    return (
      (d.roster.length
        ? `<div class="wrap"><table class="fields chroster"><thead><tr><th>Driver</th><th>Team</th><th>Joins in round</th><th></th></tr></thead><tbody>${d.roster
            .map((x: SF.ChampRosterEntry) => {
              const nm = nameOf(L.drivers, 'drivers', x.driver) || '(deleted driver)';
              return `<tr data-xrow="${esc(x.driver)}"><td><span class="chav" aria-hidden="true">${esc(nm.charAt(0).toUpperCase())}</span><strong>${esc(nm)}</strong></td>
        <td><select data-xf="${esc(x.driver)}:team" aria-label="Team of ${esc(nm)}"><option value="">(no team)</option>${L.teams.map((t: SF.Team) => `<option value="${esc(t.id)}"${t.id === x.team ? ' selected' : ''}>${esc(titleOf('teams', t) || '(unnamed)')}</option>`).join('')}</select></td>
        <td><input type="number" min="1" max="${Champ.LIMITS.rounds}" data-xf="${esc(x.driver)}:from" value="${x.from}" aria-label="Round that ${esc(nm)} joins in"></td>
        <td><button type="button" class="ib" data-xdel="${esc(x.driver)}" aria-label="Remove ${esc(nm)} from the roster" title="Remove from the roster">${I('x')}</button></td></tr>`;
            })
            .join('')}</tbody></table></div>`
        : note('info', 'The roster is empty. Add the drivers who drive this championship.')) +
      `<div class="row"><select id="ch-adddriver" aria-label="Add a driver to the roster"${free.length && d.roster.length < Champ.LIMITS.roster ? '' : ' disabled'}><option value="">Add a driver...</option>${free.map((x: SF.Driver) => `<option value="${esc(x.id)}">${esc(titleOf('drivers', x) || '(unnamed)')}</option>`).join('')}</select>
        <select id="ch-addteam" aria-label="Add all drivers of a team to the roster"${L.teams.length ? '' : ' disabled'}><option value="">Add all drivers of a team...</option>${L.teams.map((t: SF.Team) => `<option value="${esc(t.id)}">${esc(titleOf('teams', t) || '(unnamed)')}</option>`).join('')}</select></div>`
    );
  };

  // ---- the points: the table, the bonuses, the dropped results, the teams and the ties ----
  const ordinal = (n: number) => {
    const m = n % 100,
      k = n % 10;
    return n + (m >= 11 && m <= 13 ? 'th' : k === 1 ? 'st' : k === 2 ? 'nd' : k === 3 ? 'rd' : 'th');
  };
  const numIn = (key: string, id: string) => `<input type="number" step="any" min="0" id="${id}" data-pf="rule:${key}" value="${d[key]}">`;
  const question = (id: string, text: string, small?: string) =>
    `<span class="fu-q" id="${id}">${esc(text)}${small ? ` <small class="muted">${esc(small)}</small>` : ''}</span>`;
  const cards = (key: string, list: string[][]) =>
    `<div class="fu-cards fu-c3" role="group" aria-labelledby="ch-q-${key}">${list.map(([v, title, line]: string[]) => `<button type="button" class="fu-card${d[key] === v ? ' on' : ''}" aria-pressed="${d[key] === v}" data-pick="${key}" data-val="${v}"><span class="fu-ct"><b>${esc(title)}</b></span>${line ? `<span class="fu-cd">${esc(line)}</span>` : ''}<span class="fu-ck" aria-hidden="true">${Icons.svg('check', { size: 14, stroke: 3 })}</span></button>`).join('')}</div>`;

  // (2.4.0, SlotForgeRestyle.md "Season Calendar") the season on a line: a dot per round with a date (filled when driven, ringed when next), today
  const seasonHtml = () => {
    const p = prog(),
      dated = d.rounds
        .map((r: SF.ChampRound, i: number) => ({ r, i, iso: Champ.dateOf(r.date), st: (p.rounds[i] || {}).state }))
        .filter(x => x.iso);
    if (!dated.length) return '<p class="muted chseason-none">Give the rounds a date to see the season here.</p>';
    const t = (x: string) => Date.parse(x + 'T12:00:00'),
      lo = Math.min(...dated.map(x => t(x.iso))),
      hi = Math.max(...dated.map(x => t(x.iso))),
      span = Math.max(hi - lo, 864e5),
      at = (ms: number) => (dated.length === 1 ? 50 : Math.max(0, Math.min(100, ((ms - lo) / span) * 100))),
      now = Date.now(),
      todayIso = new Date(now - new Date(now).getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    const next = d.rounds
      .map((r: SF.ChampRound, i: number) => ({ i, iso: Champ.dateOf(r.date), st: (p.rounds[i] || {}).state }))
      .find(x => x.st === 'next');
    const days = next && next.iso ? Math.round((t(next.iso) - t(todayIso)) / 864e5) : null;
    const when =
      days === null
        ? ''
        : days < 0
          ? ` · round ${next!.i + 1} was due ${-days === 1 ? 'yesterday' : -days + ' days ago'}`
          : days === 0
            ? ` · round ${next!.i + 1} is today`
            : days < 14
              ? ` · round ${next!.i + 1} is in ${days} ${days === 1 ? 'day' : 'days'}`
              : ` · round ${next!.i + 1} is in ${Math.round(days / 7)} weeks`;
    const doneTo = dated.filter(x => x.st === 'done').reduce((m: number, x) => Math.max(m, at(t(x.iso))), 0);
    const months = [];
    for (let m = new Date(lo); m.getTime() <= hi; m = new Date(m.getFullYear(), m.getMonth() + 1, 1))
      months.push(m.toLocaleDateString('en-GB', { month: 'short' }));
    return `<div class="chstrip"><div class="chstrip-k"><b>The season</b><small>${esc(Champ.dateText(dated[0].iso))}${dated.length > 1 ? ' – ' + esc(Champ.dateText(dated[dated.length - 1].iso)) : ''}${esc(when)}</small></div>
      <div class="chstrip-line"><span class="chstrip-done" style="width:${doneTo}%"></span>${dated.map(x => `<span class="chstrip-dot ${x.st === 'done' ? 'done' : x.st === 'next' ? 'next' : ''}" style="left:${at(t(x.iso))}%" title="${esc(Champ.roundLabel(d, x.i) + ' · ' + Champ.dateText(x.iso))}"><i></i><small>R${x.i + 1} · ${esc(new Date(x.iso + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</small></span>`).join('')}${now >= lo - 864e5 && now <= hi + 864e5 ? `<span class="chstrip-today" style="left:${at(now)}%"><span>Today</span></span>` : ''}</div>
      <div class="chstrip-m">${[...new Set(months)].map(m => `<span>${esc(m)}</span>`).join('')}</div></div>`;
  };
  const fillHtml = () => {
    const first = d.rounds.map((r: SF.ChampRound) => Champ.dateOf(r.date)).find(Boolean) || new Date().toISOString().slice(0, 10),
      missing = d.rounds.filter((r: SF.ChampRound) => !Champ.dateOf(r.date)).length;
    return `<div class="chfill"><span>Fill the dates: from</span><input type="date" id="ch-fillfrom" value="${esc(first)}" aria-label="The date of the first round"><span>every</span><select id="ch-fillevery" aria-label="How often"><option value="week">week</option><option value="2weeks" selected>2 weeks</option><option value="month">month</option></select><button type="button" class="btn sm" id="ch-fill"${missing ? '' : ' disabled'}>Fill ${missing ? missing + ' ' + (missing === 1 ? 'round' : 'rounds') : 'the rounds'} without a date</button><span class="chgrow"></span><button type="button" class="btn sm" id="ch-ics"${d.rounds.some((r: SF.ChampRound) => Champ.dateOf(r.date)) ? '' : ' disabled'}>Save the calendar (.ics)…</button></div>`;
  };
  const roundsBody =
    () => `<div class="fgrid"><div class="field full">${note('info', 'Every session uses one of your race setups, so a championship can mix a short sprint with a long final. <b>The kind comes from the race setup</b>: Race, Qualifying or Practice. A round with no track of its own uses the track of the race setup. A round that is driven keeps its results: changing its sessions afterwards does not change races that were saved. A Time Token Session can not be part of a championship.')}
      <div class="row"><button type="button" class="btn" id="ch-addround"${d.rounds.length >= Champ.LIMITS.rounds ? ' disabled' : ''} title="A new round starts with the sessions of the round before it">${I('plus')} Add a round</button>
        <button type="button" class="btn" id="ch-copyfirst"${d.rounds.length < 2 ? ' disabled' : ''} title="Gives every other round the sessions of round 1">${I('layers')} Copy the sessions of round 1 to all rounds</button><span class="muted hint">A new round starts with the sessions of the round before it.</span></div>
      <div id="ch-remarks" class="chremarks">${remarksHtml()}</div>
      <div id="ch-season" class="pl">${seasonHtml()}</div><div id="ch-fillbox" class="pl">${fillHtml()}</div>
      <div id="ch-rounds">${roundsHtml()}</div></div></div>`;
  const pointsBody = () => {
    const pre = Champ.presetOf(d),
      table = d.pointsMode === 'table',
      n = d.points.length;
    const presets =
      Champ.PRESETS.map(
        p => `<button type="button" class="btn${pre === p.id ? ' on' : ''}" data-preset="${p.id}">${esc(p.label)}</button>`
      ).join('') + `<button type="button" class="btn${pre === 'own' ? ' on' : ''}" data-preset="own">My own</button>`;
    return `<div class="fgrid"><div class="field full">${note('info', 'Only a race gives points. They are worked out from the saved result of the race, and you award them after the race (a panel on the race screen and in Results and Records). The standings are in Database &gt; Results and Records &gt; Championships.')}
      ${question('ch-q-preset', 'Start from a ready-made table', 'You can change every number.')}<div class="row" id="ch-presets" role="group" aria-labelledby="ch-q-preset">${presets}</div></div>
      ${
        table
          ? `<div class="field full"><div class="chplaces">${d.points.map((v: number, i: number) => `<div class="field"><label for="ch-pl-${i}">${ordinal(i + 1)}</label><input type="number" step="any" min="0" max="${Champ.LIMITS.points}" id="ch-pl-${i}" data-pf="place:${i}" value="${v}"></div>`).join('')}</div>
        <div class="row"><button type="button" class="btn" data-padd="1"${n >= Champ.LIMITS.places ? ' disabled' : ''}>${I('plus')} Add a place</button><button type="button" class="btn" data-prem="1"${n <= 1 ? ' disabled' : ''}>Remove the last place</button></div></div>
        <div class="field"><label for="ch-p-pointsRest">Every finisher after ${ordinal(n)} gets (points)</label>${numIn('pointsRest', 'ch-p-pointsRest')}</div>`
          : `<div class="field full"><p class="muted">A finisher gets one point for every car that finished behind him or is out. With 4 cars the winner gets 3 points, the second 2, the third 1 and the last 0.</p></div>`
      }
      <div class="field full"><span class="muted hint">A car that was disqualified or did not finish gets no points for its place. A car that finished, even many laps down, counts as a finisher.</span></div></div>`;
  };
  const rosterBody = () => `<div class="fgrid"><div class="field full"><div id="ch-roster">${rosterHtml()}</div></div>
      <div class="field full"><button type="button" role="switch" class="fu-sw${d.guestRule ? ' on' : ''}" id="ch-guest" aria-checked="${!!d.guestRule}" data-guest="1"><span class="fu-tg" aria-hidden="true"></span><span class="fu-swt"><b>A driver who is not in the roster drives as a guest.</b><span class="muted hint">He gets no points, and the drivers behind him move up one place. Switched off: the places stay as they are, and nobody moves up.</span></span></button></div>
      <div class="field full"><span class="muted hint">The drivers come from Database &gt; Drivers and Teams. On the Home tab they are listed first in the driver boxes of a session of this championship; another driver drives as a guest. A driver who joins later (the Joins in round column) is in the roster from that round.</span></div></div>`;
  const bonusBody =
    () => `<div class="fgrid"><div class="field"><label for="ch-p-bonusFast">Fastest lap of the race (points)</label>${numIn('bonusFast', 'ch-p-bonusFast')}</div>
      <div class="field"><label for="ch-p-bonusFastTop">Only when the driver finishes in the first (places)</label>${numIn('bonusFastTop', 'ch-p-bonusFastTop')}</div>
      <div class="field"><label for="ch-p-bonusPole">Pole position, fastest in qualifying (points)</label>${numIn('bonusPole', 'ch-p-bonusPole')}</div>
      <div class="field"><label for="ch-p-bonusStart">Starting the race (points for every driver)</label>${numIn('bonusStart', 'ch-p-bonusStart')}</div>
      <div class="field full"><span class="muted hint">Bonus points are added to the points of the race. The fastest lap is the best lap of a car that finished; the pole bonus goes to the driver who was fastest in the qualifying of the same round, if he starts the race.</span></div></div>`;
  const dropsBody =
    () => `<div class="fgrid"><div class="field"><label for="ch-p-drops">The worst round results that do not count (per driver and per team)</label>${numIn('drops', 'ch-p-drops')}</div>
      <div class="field">${note('good', `<b id="ch-dropsaid">${esc(ChampWords.dropSaid(d, wctx()))}</b> A dropped result is crossed out in the standings.`)}</div>
      <div class="field full"><span class="muted hint">Drivers and teams are dropped on their own: a team can drop a round that none of its drivers dropped.</span></div></div>`;
  const teamsBody = () => `<div class="fgrid"><div class="field full">${question('ch-q-teamMode', 'Team points in a race')}${cards(
    'teamMode',
    [
      ['best', 'The best drivers of the team', 'The best finishers of the team count. How many: below.'],
      ['all', 'All drivers of the team', 'Everybody who drives adds points.'],
      ['none', 'No team standings', 'Only the drivers get points.']
    ]
  )}</div>
      <div class="field chbottom"><label for="ch-p-teamBest">How many drivers of a team count</label><input type="number" step="1" min="1" max="${Champ.LIMITS.teamBest}" id="ch-p-teamBest" data-pf="rule:teamBest" value="${d.teamBest}"${d.teamMode === 'best' ? '' : ' disabled'}></div>
      <div class="field chbottom"><label for="ch-p-teamMin">A driver needs at least this share of the laps of his team (percent, 0 = no minimum)</label><input type="number" step="1" min="0" max="${Champ.LIMITS.teamMin}" id="ch-p-teamMin" data-pf="rule:teamMin" value="${d.teamMin}"${d.teamRace === 'team' ? ' disabled' : ''}></div>
      <div class="field full">${question('ch-q-teamRace', 'A race of teams gives the drivers who drove for a team', 'An Endurance Race, or a heat race for teams')}${cards(
        'teamRace',
        [
          ['every', 'The points of the team', 'Every driver who drove gets them.'],
          ['split', 'A share of the points', 'By the laps each one drove.'],
          ['team', 'Nothing', 'Only the team gets points.']
        ]
      )}</div>
      <div class="field full">${question('ch-q-tie', 'A tie in the standings is decided by')}${cards('tie', [
        ['wins', 'Most wins', 'Then most 2nd places, and so on.'],
        ['last', 'The best result of the last round', ''],
        ['qual', 'The best qualifying results', 'Most poles, then most 2nd places, and so on.']
      ])}</div>
      <div class="field full">${question('ch-q-sprintRound', 'A race at 50% (a sprint) gives half of the points, rounded')}<div class="fu-seg" role="group" aria-labelledby="ch-q-sprintRound">${[
        ['nearest', 'To the nearest'],
        ['up', 'Up'],
        ['down', 'Down'],
        ['none', 'Not rounded']
      ]
        .map(
          ([v, t]) =>
            `<button type="button" class="fu-b${d.sprintRound === v ? ' on' : ''}" aria-pressed="${d.sprintRound === v}" data-pick="sprintRound" data-val="${v}">${t}</button>`
        )
        .join('')}</div>
        <span class="muted hint" id="ch-sprinthint">${esc((CH_SPRINT_HINT as Record<string, string>)[d.sprintRound] || '')}</span></div>
      <div class="field full"><span class="muted hint">A team that races as a team always gets the points of its place once, in the Teams standings. Fastest lap: the team and the driver who set the lap. Pole: the team of the pole sitter, and him if he drove. Starting the race: the team and every driver who drove. When two drivers or teams are still level, the order of the roster decides.</span></div></div>`;
  const BODY = { rounds: roundsBody, points: pointsBody, roster: rosterBody, bonus: bonusBody, drops: dropsBody, teams: teamsBody };
  const sayHtml = (parts: { t: string; b?: boolean }[]) =>
    `<span class="rsic rssayic">${Icons.svg('say', { size: 20, stroke: 1.7 })}</span><div class="rssaytext"><span class="rseye">In plain words</span><p>${parts.map(p => (p.b ? `<b>${esc(p.t)}</b>` : esc(p.t))).join('')}</p></div>`;
  const drivenHtml = (w: { head: string; pct: number; note: string }) =>
    `<span class="rsrl">Driven so far</span><span class="rsun"><span class="rsunic">${Icons.svg('check', { size: 15, stroke: 2.2 })}</span><b id="ch-drivenhead">${esc(w.head)}</b></span><div class="rspbar" role="img" aria-label="${esc(w.head)}"><i style="width:${w.pct}%"></i></div><span class="muted" id="ch-drivennote">${esc(w.note)}</span>`;
  const words = ChampWords.describe(d, wctx());

  box.innerHTML = RailForm.shell({
    page: true,
    tag: 'div',
    formId: 'ch-form',
    eyebrow: `${chEd.id ? 'Edit' : 'New'} championship`,
    cls: 'setupform ss-ch',
    icon: (n: string) => Icons.svg(n, { size: 20, stroke: 1.7 }),
    tile: Icons.svg('championship', { size: 26, stroke: 1.6 }),
    navLabel: 'The sections of this championship',
    caption: 'This championship',
    usedHtml: `<div class="rsused rsdriven" id="rs-used">${drivenHtml(words.driven)}</div>`,
    name: `<div class="field"><label for="ch-name">Name</label><input type="text" id="ch-name" value="${esc(d.name)}" maxlength="${Champ.LIMITS.name}" aria-describedby="ch-namehint"><span class="muted hint rsnamehint" id="ch-namehint">The name shows on the Home tab, on the race screen and in the results of every session of this championship.</span></div>`,
    tools: `<button type="button" class="ib" id="ch-undo" title="Undo the last change (Ctrl+Z)" aria-label="Undo" disabled>${I('undo', 18)}</button><button type="button" class="ib" id="ch-redo" title="Redo (Ctrl+Y)" aria-label="Redo" disabled>${I('redo', 18)}</button>`,
    say: sayHtml(words.say),
    sections: CH_SECTIONS.map(x => ({
      id: x.id,
      domId: x.dom,
      title: x.title,
      railTitle: x.railTitle,
      ask: x.ask,
      icon: x.icon,
      optional: !!x.optional,
      open: chEd.sections.has(x.id),
      body: (BODY as Record<string, () => string>)[x.id]()
    })),
    foot: '<span class="muted rsdef">Nothing is written until you press Save. Back asks first if something is not saved.</span><span id="ch-msg" class="muted rsmsg" role="status"></span><button class="btn" type="button" id="ch-back">Back</button><button class="btn primary" type="button" id="ch-save">Save championship</button>'
  });
  // the header, the sentence, the rail and the box under it follow what is done (the words are made in championshipwords.js)
  const frame = () => {
    const w = ChampWords.describe(d, wctx()),
      info = ChampWords.rail(d, wctx());
    const pills = $('rspills'),
      ready = $('rsready'),
      sayBox = $('rssay'),
      used = $('rs-used'),
      remarks = $('ch-remarks');
    if (pills) pills.innerHTML = w.pills.map(p => `<span class="rspill${p.tone ? ' ' + p.tone : ''}">${esc(p.text)}</span>`).join('');
    if (ready) {
      ready.className = 'rsready' + (w.ready.ok ? ' ok' : '');
      ready.innerHTML = `${Icons.svg(w.ready.ok ? 'check' : 'penalty', { size: 15, stroke: 2 })}${esc(w.ready.text)}`;
    }
    if (sayBox) sayBox.innerHTML = sayHtml(w.say);
    if (used) used.innerHTML = drivenHtml(w.driven);
    if (remarks) remarks.innerHTML = remarksHtml();
    RailForm.sync((id: string) => document.getElementById(id), info, null, chEd.rail);
  };
  frame();
  if (chEd.msg) {
    $('ch-msg').textContent = chEd.msg;
    chEd.msg = '';
  }

  // ---- undo and redo, and the helpers that change the draft ----
  const U = draftUndo(chEd, 'ch', () => renderChampionshipEditor(box)),
    mark = U.mark,
    step = U.step;
  const say = (t: string) => {
    const m = $('ch-msg');
    if (m) m.textContent = t;
  };
  const scrolled = (fn: () => void) => {
    const y = typeof window !== 'undefined' && typeof window.scrollY === 'number' ? window.scrollY : null;
    fn();
    if (y !== null && window.scrollTo) window.scrollTo(0, y);
  };
  const KEYS = ['sf', 'rf', 'xf', 'pf', 'preset', 'padd', 'prem', 'sup', 'sdown', 'sdel', 'sadd', 'rup', 'rdown', 'rdel', 'xdel']; // (the control that has the cursor keeps it when the page is drawn again)
  const redraw = () => {
    const a = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null,
      ds: DOMStringMap = (a && a.dataset) || {},
      k = KEYS.find((x: string) => ds[x] !== undefined),
      id = a && a.id;
    scrolled(() => renderChampionshipEditor(box));
    const n = k ? box.querySelector(`[data-${k}="${ds[k]}"]`) : id ? $(id) : null;
    if (n && n.focus) n.focus();
  };
  // a change from championship.js: { rec } goes into the draft (one step to undo), { error } is said. quiet: the page is not drawn again (a number or a team that was typed or chosen: nothing else on the page depends on it)
  const apply = (res: { error?: string; rec?: SF.ChampRecord }, quiet?: boolean) => {
    if (res.error) {
      say(res.error);
      return false;
    }
    Object.keys(d).forEach(k => delete d[k]);
    Object.assign(d, res.rec);
    step();
    if (!quiet) redraw();
    else frame();
    return true;
  };
  // how many saved sessions were driven in a round or a session (they stay in the results, but are no longer part of the championship when it goes)
  const drivenIn = (r: SF.ChampRound, s?: SF.ChampSession) =>
    r.sessions.filter((x: SF.ChampSession) => (!s || x.id === s.id) && prog().done.has(Champ.keyOf(r.id, x.id))).length;
  const idx = (v: string) => String(v).split(':').map(Number);

  // (2.4.0) fill the dates of the rounds that have none; the calendar as a file
  if (box._chCal && box.removeEventListener) box.removeEventListener('click', box._chCal); // (the editor is drawn again after a change: one listener, of this drawing)
  box._chCal = async (ev: MouseEvent) => {
    const b = ev.target && (ev.target as Element).closest ? (ev.target as Element).closest('#ch-fill,#ch-ics') : null;
    if (!b || !box.contains(b)) return;
    if (b.id === 'ch-fill') return apply(Champ.fillDates(d, $('ch-fillfrom').value, $('ch-fillevery').value));
    const cal = Champ.calendar(d, { tracks: L.tracks, setups: L.setups });
    if (!cal.events) return say('Give the rounds a date first.');
    try {
      const r = await api.shareSave(cal.text, `${(d.name || 'Championship').replace(/[\\/:*?"<>|]/g, ' ')} calendar.ics`, 'ics');
      say(r && r.saved ? `The calendar is saved (${cal.events} ${cal.events === 1 ? 'round' : 'rounds'}): ${r.path}` : 'Not saved.');
    } catch (x: unknown) {
      say('Could not save the calendar: ' + (x as Error).message);
    }
  };
  if (box.addEventListener) box.addEventListener('click', box._chCal);
  // ---- the header and the bar ----
  $('ch-name').oninput = (e: SF.DomEventOn<HTMLInputElement>) => {
    d.name = e.target.value;
    mark();
    frame();
  };
  let saving = false; // (a second click while the first is being written would add the championship twice)
  $('ch-save').onclick = async () => {
    if (saving) return;
    if (!String(d.name).trim()) {
      say('Please give the championship a name.');
      return;
    }
    saving = true;
    try {
      U.hist.touch();
      const token = U.hist.commit(); // (the state that is written is the one the steps call saved)
      let data = clone(Champ.clean(d));
      // (2.4.0 review) the adjustments (standings) and the skipped sessions (Home) are changed elsewhere while the editor is open: the saved ones stay
      if (chEd.id)
        data = champKeepSaved(
          data,
          await Promise.resolve()
            .then(() => api.getRecord!('championships', chEd.id))
            .catch(() => null)
        );
      if (chEd.id) await api.update('championships', chEd.id, data);
      else {
        const row = await api.add('championships', data);
        chEd.id = row.id;
      }
      U.hist.markSaved(token);
      chEd.dirty = !U.hist.isClean();
      say('Saved.');
      frame(); // (a championship that is saved shows on the Home tab)
    } catch (x) {
      say('Could not save: ' + (x && (x as Error).message ? (x as Error).message : x)); // (2.4.0 review)
    } finally {
      saving = false;
    }
  };
  $('ch-back').onclick = async () => {
    if (
      chEd.dirty &&
      !(await Dialog.confirm('Discard your unsaved changes to this championship?', { ok: 'Discard changes', danger: true }))
    )
      return;
    if (!chEd || chEd.draft !== d) return; // (the editor was left another way while the question was open)
    draftUndoEnd(chEd);
    chEd = null;
    renderChampionships(box);
  };
  $('ch-addround').onclick = () => {
    const res = Champ.addRound(d);
    if (!res.error) chEd.open.add(res.rec.rounds[res.rec.rounds.length - 1].id);
    apply(res);
  };
  $('ch-copyfirst').onclick = async () => {
    if (
      d.rounds.slice(1).some((r: SF.ChampRound) => r.sessions.length) &&
      !(await Dialog.confirm(
        'Give every other round the sessions of round 1?\n\nThe sessions they have now are replaced. Undo brings them back.',
        { ok: 'Replace sessions', danger: true }
      ))
    )
      return;
    if (!chEd || chEd.draft !== d) return;
    apply(Champ.copyFirstToAll(d));
  };

  // ---- the sections: what is open is kept while you edit, and the rail points at the section that was opened last ----
  CH_SECTIONS.forEach(x => {
    const el = $(x.dom);
    if (!el) return;
    el.ontoggle = () => {
      if (el.open === true) {
        const fresh = !chEd.sections.has(x.id);
        chEd.sections.add(x.id);
        if (fresh) {
          chEd.rail = x.id;
          frame();
        }
      } else chEd.sections.delete(x.id);
    };
  });

  // ---- the clicks: the rail, the rounds, the sessions, the roster and the choices ----
  box.onclick = async (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
    const t = ev.target,
      sum = t.closest && t.closest('summary');
    if (sum) {
      const dt = sum.parentElement,
        r = d.rounds[Number(dt.dataset && dt.dataset.round)];
      if (r) {
        if (dt.open) chEd.open.delete(r.id);
        else chEd.open.add(r.id);
      }
      return;
    } // (the click comes before the page opens or closes the round)
    const b = t.closest && t.closest('button');
    if (!b || !b.dataset || b.disabled) return;
    const ds = b.dataset;
    if (ds.rail !== undefined) {
      // a row of the rail: open that section and go to it
      const sec = CH_SECTIONS.find(x => x.id === ds.rail),
        el = sec && $(sec.dom);
      if (!el) return;
      el.open = true;
      chEd.sections.add(ds.rail);
      chEd.rail = ds.rail;
      frame();
      const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
      const head = el.querySelector && el.querySelector('summary');
      if (head && typeof head.focus === 'function') head.focus({ preventScroll: true });
      return;
    }
    if (ds.pick !== undefined) {
      apply(Champ.setRule(d, ds.pick, ds.val), true);
      pointsChanged();
      return;
    } // (a card or a button of a choice: the team points, the tie, the sprint)
    if (ds.guest !== undefined) {
      apply(Champ.setRule(d, 'guestRule', !d.guestRule));
      return;
    }
    if (ds.sadd !== undefined) {
      const i = Number(ds.sadd);
      if (d.rounds[i]) chEd.open.add(d.rounds[i].id);
      apply(Champ.addSession(d, i, ''));
      return;
    }
    if (ds.sdel !== undefined) {
      const [i, k] = idx(ds.sdel),
        r = d.rounds[i],
        s = r && r.sessions[k];
      if (!s) return;
      if (
        drivenIn(r, s) &&
        !(await Dialog.confirm(
          `Session ${k + 1} of round ${i + 1} was driven, and its race is saved. The race stays in the results, but is no longer part of the championship.\n\nRemove the session?`,
          { ok: 'Remove session', danger: true }
        ))
      )
        return;
      if (!chEd || chEd.draft !== d || d.rounds[i] !== r || r.sessions[k] !== s) return; // (an undo while the question was open moved it)
      apply(Champ.removeSession(d, i, k));
      return;
    }
    if (ds.sup !== undefined) {
      const [i, k] = idx(ds.sup);
      apply(Champ.moveSession(d, i, k, -1));
      return;
    }
    if (ds.sdown !== undefined) {
      const [i, k] = idx(ds.sdown);
      apply(Champ.moveSession(d, i, k, 1));
      return;
    }
    if (ds.rup !== undefined) {
      apply(Champ.moveRound(d, Number(ds.rup), -1));
      return;
    }
    if (ds.rdown !== undefined) {
      apply(Champ.moveRound(d, Number(ds.rdown), 1));
      return;
    }
    if (ds.rdel !== undefined) {
      const i = Number(ds.rdel),
        r = d.rounds[i];
      if (!r) return;
      const n = drivenIn(r);
      if (
        n &&
        !(await Dialog.confirm(
          `Round ${i + 1} has ${n} ${n === 1 ? 'session' : 'sessions'} that ${n === 1 ? 'was' : 'were'} driven, and the races are saved. They stay in the results, but are no longer part of the championship.\n\nDelete the round?`,
          { ok: 'Delete round', danger: true }
        ))
      )
        return;
      if (!chEd || chEd.draft !== d || d.rounds[i] !== r) return;
      apply(Champ.removeRound(d, i));
      return;
    }
    if (ds.xdel !== undefined) {
      apply(Champ.removeDriver(d, ds.xdel));
      return;
    }
    if (ds.preset !== undefined) {
      apply(Champ.applyPreset(d, ds.preset));
      return;
    }
    if (ds.padd !== undefined) {
      apply(Champ.addPlace(d));
      return;
    }
    if (ds.prem !== undefined) {
      apply(Champ.removePlace(d));
      return;
    }
  };
  box.oninput = (e: SF.DomEventOn<SF.ChampEditorControl>) => {
    // a name or a date or a number: kept in the draft as it is typed (the page is not drawn again, so the cursor stays)
    const t = e.target,
      ds: DOMStringMap = t.dataset || {};
    if (ds.rf !== undefined) {
      const [i, key] = String(ds.rf).split(':'),
        res = key === 'name' || key === 'date' ? Champ.setRound(d, Number(i), { [key]: t.value }) : null;
      if (res && !res.error) {
        d.rounds[Number(i)][key as 'name' | 'date'] = res.rec.rounds[Number(i)][key as 'name' | 'date'];
        mark();
        if (key === 'name') {
          const n = box.querySelector(`[data-round="${i}"] .chrname`);
          if (n) n.textContent = d.rounds[Number(i)].name;
        }
        if (key === 'date') {
          const n = box.querySelector(`[data-round="${i}"] .chrdate`);
          if (n) n.textContent = Champ.dateText(d.rounds[Number(i)].date, { short: true });
          if ($('ch-season')) $('ch-season').innerHTML = seasonHtml();
          if ($('ch-fillbox')) $('ch-fillbox').innerHTML = fillHtml();
        }
        frame();
      }
    }
  };
  // the points: a place, a bonus, a rule. It is kept as soon as it is changed (the page is not drawn again; what depends on it is changed where it is)
  function pointsChanged() {
    const pre = Champ.presetOf(d),
      dr = $('ch-dropsaid'),
      tb = $('ch-p-teamBest'),
      tm = $('ch-p-teamMin'),
      sh = $('ch-sprinthint');
    box.querySelectorAll('[data-preset]').forEach((b: HTMLButtonElement) => {
      if (b.classList) b.classList.toggle('on', b.dataset.preset === pre);
    });
    box.querySelectorAll('[data-pick]').forEach((b: HTMLButtonElement) => {
      const on = d[b.dataset.pick!] === b.dataset.val;
      if (b.classList) b.classList.toggle('on', on);
      if (typeof b.setAttribute === 'function') b.setAttribute('aria-pressed', String(on));
    });
    if (dr) dr.textContent = ChampWords.dropSaid(d, wctx());
    if (tb) tb.disabled = d.teamMode !== 'best';
    if (tm) tm.disabled = d.teamRace === 'team';
    if (sh) sh.textContent = (CH_SPRINT_HINT as Record<string, string>)[d.sprintRound] || '';
  }
  box.onchange = (e: SF.DomEventOn<SF.ChampEditorControl>) => {
    const t = e.target,
      ds: DOMStringMap = t.dataset || {};
    if (ds.pf !== undefined) {
      const at = String(ds.pf).indexOf(':'),
        kind = ds.pf.slice(0, at),
        key = ds.pf.slice(at + 1);
      const res = kind === 'place' ? Champ.setPlace(d, Number(key), t.value) : Champ.setRule(d, key, t.value);
      if (res.error) {
        say(res.error);
        t.value = kind === 'place' ? d.points[Number(key)] : d[key];
        return;
      }
      apply(res, true);
      t.value = kind === 'place' ? d.points[Number(key)] : d[key]; // (the number as it was kept: two decimals, in range)
      pointsChanged();
      return;
    }
    if (ds.rf !== undefined) {
      const [i, key] = String(ds.rf).split(':');
      if (key === 'track') apply(Champ.setRound(d, Number(i), { track: t.value }));
      else step();
      return;
    }
    if (ds.sf !== undefined) {
      const [i, k, key] = String(ds.sf).split(':');
      apply(Champ.setSession(d, Number(i), Number(k), { [key]: t.value }), key === 'share');
      if (key === 'share') pointsChanged();
      return;
    }
    if (ds.xf !== undefined) {
      const at = String(ds.xf).lastIndexOf(':'),
        driver = String(ds.xf).slice(0, at),
        key = String(ds.xf).slice(at + 1);
      apply(Champ.setRoster(d, driver, { [key]: t.value }), true);
      return;
    }
    if (t.id === 'ch-adddriver' && t.value) {
      apply(Champ.addDriver(d, t.value, Champ.teamOfDriver(L.teams, t.value)));
      return;
    }
    if (t.id === 'ch-addteam' && t.value) {
      const team = L.teams.find((x: SF.Team) => x.id === t.value),
        res = Champ.addTeam(d, team, L.drivers);
      if (res.error) {
        say(res.error);
        t.value = '';
        return;
      }
      apply(res);
      say(`Added ${res.added} ${res.added === 1 ? 'driver' : 'drivers'}.`);
    }
  };
}

// ---- the points after a race, and the standings (1.56.0) ----
// The pure parts are in champpoints.js (what a race gives, the standings, what the panel says); this is the screen.
const champCtx = (D: Awaited<ReturnType<typeof champData>>) => ({
  drivers: D.drivers.map((x: SF.Driver) => ({ id: x.id, name: titleOf('drivers', x) })),
  teams: D.teams.map((x: SF.Team) => ({ id: x.id, name: titleOf('teams', x) })),
  setups: D.setups
});
async function champData(selection: { sessionIds?: string[]; champId?: string } = {}) {
  const [champs, drivers, teams, setups] = await Promise.all([
    api.list('championships'),
    ...['drivers', 'teams'].map(e => (typeof referenceList === 'function' ? referenceList(e) : api.list(e as SF.Entity))),
    api.list('racesetups')
  ]);
  let sessions;
  if (api.editorRead) {
    let filter: Record<string, unknown> = selection;
    if (!selection.sessionIds) {
      let id = champs.find(c => c.id === selection.champId)?.id;
      if (!id) {
        const recent = (await EditorData.setupHistory(api, 'champ-progress', { champIds: champs.map(c => c.id) })).items.sort(
          (a: SF.ChampSavedSession, b: SF.ChampSavedSession) => String(b.date).localeCompare(String(a.date))
        )[0];
        id = recent?.champ?.id || champs[0]?.id;
      }
      filter = { champIds: id ? [id] : [] };
    }
    sessions = (await EditorData.setupHistory(api, 'champ-sessions', filter)).items;
  } else sessions = await api.list('sessions');
  return {
    champs: (champs || []).map(r => Champ.clean(r, true)),
    sessions: (sessions || []).map((x: SF.ChampSavedSession) => (Array.isArray(x.standings) ? x : { ...x, standings: [] })),
    drivers: drivers || [],
    teams: teams || [],
    setups: setups || []
  };
}
let champView: SF.ChampView = { id: '', which: 'drivers', all: false }; // (2.4.0: all: the roster drivers who have not raced yet are shown too) // the standings page: the championship that is shown, and Drivers, Teams or Rounds

// The panel for one saved session of a championship: the points of a race and what to do with them.
function champPanelHtml(
  c: SF.SavedChamp,
  v: any, // any: champpoints.ts awardView, a union whose qualifying member has a state of any kind, so the checks of state below do not narrow it
  s: SF.ChampSavedSession
) {
  const F = ChampPts.fmt,
    id = esc(s.id),
    name = esc(c.name || 'Championship'),
    head = (t: string) => `<div class="chphead"><b>${t}</b></div>`;
  const btn = (act: string, label: string, cls?: string) =>
    `<button type="button" class="btn${cls ? ' ' + cls : ''}" data-cp="${act}" data-sid="${id}">${label}</button>`;
  const wrap = (h: string, body: string, buttons?: string) =>
    `<div class="chpanel">${h}${body}${buttons ? `<div class="chpbtns">${buttons}</div>` : ''}</div>`;
  const note = (t: string) => `<p class="chpnote muted">${t}</p>`;
  const title = `Championship points: ${name}, Round ${v.round}`;
  if (v.state === 'notfound')
    return wrap(
      head(title),
      note('This session is not part of the championship any more (its round or session was removed). The race stays in the results.')
    );
  if (v.state === 'off')
    return wrap(
      head(title),
      note('Not counted: this race is not a driven session of the championship, and it gives no points.'),
      btn('on', 'Count it again')
    );
  if (v.state === 'practice') return wrap(head(title), note('Practice: nothing to award. The results are saved as always.'));
  if (v.state === 'qualifying')
    return wrap(
      head(title),
      note(
        `Qualifying: the grid for the race of this round.${c.bonusPole > 0 ? (v.pole ? ` Pole position: ${esc(v.pole)}. ${F(c.bonusPole)} bonus ${c.bonusPole === 1 ? 'point' : 'points'} if he starts the race.` : '') : ' This championship has no bonus for pole position.'}`
      )
    );
  if (v.state === 'noshare')
    return wrap(
      head(title),
      note('This race counts for no points (Race Setup > Championships, the points of the session). It stays in the results.')
    );
  const cols = [c.bonusFast > 0 && 'fast', c.bonusPole > 0 && 'pole', c.bonusStart > 0 && 'start'].filter(Boolean),
    sprint = v.share !== 100,
    anyTeam = v.rows.some((x: SF.ChampEntrant) => x.kind === 'team');
  const lapText = (ms: number) => esc(RaceEngine.fmtTime(ms));
  const dash = '<span class="muted">–</span>';
  // a line of the table: a driver, a team that raced as a team (1.57.0), or a driver under the team he drove for
  const lineHtml = (x: any, member: boolean) => {
    // any: a line of v.rows (an entrant, SF.ChampEntrant) or of its members (SF.ChampMember), with its figures: read by the fields of either
    const nopts = member && (x.noPoints || x.short),
      cls = x.guest ? 'chguest' : member ? 'chmember' : x.out ? 'chout' : x.kind === 'team' ? 'chteam' : '';
    const first = member ? '' : x.guest ? 'guest' : x.out ? esc(x.outText) : x.place;
    const who = member
      ? `<span class="chmem">${esc(x.name)}</span> <span class="muted">${x.laps} ${x.laps === 1 ? 'lap' : 'laps'}${x.short ? ', too few' : ''}</span>`
      : `<b>${esc(x.name)}</b>${x.kind === 'team' ? ' <span class="muted">team</span>' : ''}`;
    const fast = member
      ? x.fastest
        ? `<b class="fl">+${F(x.fastest)}</b>`
        : dash
      : x.fastest
        ? `<b class="fl">+${F(x.fastest)}</b> <span class="muted">${lapText(x.best)}</span>`
        : v.fastest && v.fastest.shown === x.shown
          ? `<span class="muted">${lapText(x.best)}</span>`
          : dash;
    return `<tr class="${cls}"><td>${first}</td><td>${who}</td>
    <td class="r">${nopts ? (x.noPoints ? dash : '0') : F(sprint ? x.pts : x.base)}</td>
    ${cols.includes('fast') ? `<td class="r">${nopts ? dash : fast}</td>` : ''}
    ${cols.includes('pole') ? `<td class="r">${!nopts && x.pole ? `<b class="fl">+${F(x.pole)}</b>` : dash}</td>` : ''}
    ${cols.includes('start') ? `<td class="r">${!nopts && x.start ? `+${F(x.start)}` : dash}</td>` : ''}
    <td class="r"><b>${x.guest || nopts || x.total === null ? '–' : F(x.round)}</b></td><td class="r"><b>${x.guest || nopts || x.total === null ? '–' : F(x.total)}</b></td><td class="r ${x.change > 0 ? 'pos' : 'muted'}">${x.guest || nopts || x.total === null ? '' : esc(ChampPts.signed(x.change))}</td></tr>`;
  };
  const rowHtml = (x: SF.ChampEntrant) => lineHtml(x, false) + (x.members || []).map((m: SF.ChampMember) => lineHtml(m, true)).join('');
  const table = `<div class="wrap"><table class="fields chpt"><thead><tr><th>Pos</th><th>${anyTeam ? 'Driver or team' : 'Driver'}</th><th class="r">Race points${sprint ? ` (at ${v.share}%)` : ''}</th>${cols.includes('fast') ? '<th class="r">Fastest lap</th>' : ''}${cols.includes('pole') ? '<th class="r">Pole</th>' : ''}${cols.includes('start') ? '<th class="r">Start</th>' : ''}<th class="r">This round</th><th class="r">Total now</th><th class="r">Change</th></tr></thead><tbody>${v.rows.map(rowHtml).join('')}</tbody></table></div>`;
  const notes = [...v.notes.map(esc)];
  if (sprint)
    notes.push(
      `This race counts at ${v.share}%: the points of the place and the bonuses are halved together, ${({ nearest: 'rounded to the nearest point', up: 'rounded up', down: 'rounded down', none: 'not rounded' } as Record<string, string>)[c.sprintRound]}.`
    );
  if (c.bonusFast > 0 && v.fastest && !v.fastest.got)
    notes.push(
      `The fastest lap (${esc(v.fastest.name)}${v.fastest.team && v.fastest.team !== v.fastest.name ? ' of ' + esc(v.fastest.team) : ''}) gives no bonus: it is outside the first ${c.bonusFastTop} places, or by a guest.`
    );
  if (c.bonusPole > 0)
    notes.push(
      !v.pole
        ? 'No qualifying session was driven in this round (or nobody set a lap), so nobody gets the pole bonus.'
        : v.pole.got
          ? ''
          : v.pole.team
            ? `The pole bonus (${esc(v.pole.name)} of ${esc(v.pole.team)}) is not given: the team was disqualified or is a guest.`
            : `The pole bonus (${esc(v.pole.name)}) is not given: he did not start the race, was disqualified, or is a guest.`
    );
  if (v.teams && v.teams.length)
    notes.push(`Teams, this round: ${v.teams.map((t: { name: string; pts: number }) => `${esc(t.name)} ${F(t.pts)}`).join(', ')}.`);
  const lines = notes
    .filter(Boolean)
    .map(t => `<div>${t}</div>`)
    .join('');
  if (v.awarded) {
    const left = `${v.decided} of ${v.total} ${v.total === 1 ? 'round' : 'rounds'} driven`;
    return wrap(
      head(title) + `<span class="muted chpstate">Points awarded${v.awarded === 'now' ? '' : ' ' + esc(dateText(v.awarded))}</span>`,
      table +
        (lines ? `<div class="chpnote muted">${lines}</div>` : '') +
        `<div class="chpdone"><span class="chpcheck" aria-hidden="true">✓</span><div><b>Points awarded</b><div class="muted">${name} now has ${left}.${v.lead ? ' ' + esc(v.lead) + '.' : ''}</div></div></div>`,
      btn('open', 'Open standings') +
        btn('undo', 'Undo') +
        '<span class="muted">Undo takes the points of this race out of the standings again. A race is awarded once: if you award a race again (after a re-run, say), its earlier points are replaced.</span>'
    );
  }
  return wrap(
    head(title) + '<span class="muted chpstate">Not awarded yet</span>',
    table + (lines ? `<div class="chpnote muted">${lines}</div>` : ''),
    btn('award', 'Award these points', 'primary') +
      btn('off', 'Do not count this race') +
      '<span class="muted">You can still change penalties in the lap review first; the points are worked out from the final result.</span>'
  );
}

// Fills the panels (boxes with data-cpbox = the id of a saved session) and wires their buttons. onDone: what to do after a button changed something (default: fill them again).
async function champPanelsFor(boxes: SF.ChampPanelBox[], onDone: ((s: SF.ChampSavedSession) => unknown) | null | undefined) {
  if (!boxes.length) return;
  const D = await champData({ sessionIds: boxes.map((b: SF.ChampPanelBox) => b.dataset.cpbox!) }),
    ctx = champCtx(D),
    msgOf = (b: SF.ChampPanelBox) => b.querySelector && b.querySelector('.chpmsg');
  const fill = () =>
    boxes.forEach((b: SF.ChampPanelBox) => {
      const s = D.sessions.find((x: SF.ChampSavedSession) => x.id === b.dataset.cpbox),
        c = s && s.champ && D.champs.find(x => x.id === s.champ.id);
      const classes = s?.multiclass?.pointsMode === 'overall' ? [] : s?.multiclass?.classes || [],
        scope = b.dataset.mcScope || (s?.multiclass?.pointsMode === 'class' ? classes[0]?.id : '') || '';
      const picker = classes.length
        ? `<label class="field">Preview points<select data-cp-class>${s.multiclass.pointsMode !== 'class' ? '<option value="">Overall</option>' : ''}${classes.map((k: SF.ChampClassChoice) => `<option value="${esc(k.id)}"${scope === k.id ? ' selected' : ''}>${esc(k.name)}</option>`).join('')}</select><small>Award or Undo applies to this entire session, including every class.</small></label>`
        : '';
      b.innerHTML = c ? picker + champPanelHtml(c, ChampPts.awardView(c, s, D.sessions, { ...ctx, classId: scope }), s) : '';
      // (SlotForge Grid, Carrera C4) Balance of Power between the rounds as a speed level per car, a suggestion for Program the field
      if (c && typeof Garage !== 'undefined' && typeof Hardware !== 'undefined' && Hardware.timingChosen(state.settings) === 'carrera')
        b.innerHTML += Garage.bopCardHtml(Garage.bopSpeedPlan(D.sessions, c.id || ''), c.name || 'Championship');
      b.hidden = !b.innerHTML;
      b.onchange = (e: SF.DomEventOn<HTMLSelectElement>) => {
        if (e.target.hasAttribute('data-cp-class')) {
          b.dataset.mcScope = e.target.value;
          fill();
        }
      };
      b.onclick = async (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
        const btn = ev.target.closest && ev.target.closest('[data-cp]');
        if (!btn) return;
        const act = btn.dataset.cp;
        if (act === 'open') {
          champView.classId = scope;
          champView.id = s.champ.id;
          champView.which = 'drivers';
          state.resultsSub = 'champs';
          state.tab = 'database';
          state.sub = 'results';
          render();
          return;
        }
        if (
          act === 'off' &&
          !(await Dialog.confirm(
            'Do not count this race for the championship?\n\nIt stays in the results as a normal race and gives no points, and the Home tab offers the session again. You can count it again later.',
            { ok: 'Do not count it' }
          ))
        )
          return;
        try {
          for (const p of ChampPts.awardPatches(D.sessions, s, act, new Date().toISOString()))
            await api.update('sessions', p.id, { champ: p.champ });
        } catch (x: unknown) {
          const old = msgOf(b); // (2.4.0: one message, not a new one under the last for every try)
          if (old) old.remove();
          b.insertAdjacentHTML
            ? b.insertAdjacentHTML('beforeend', `<p class="chpmsg" role="alert">Could not save: ${esc((x as Error).message)}</p>`)
            : null;
          return;
        }
        if (act === 'award') {
          try {
            const sessions = api.editorRead
                ? (await EditorData.setupHistory(api, 'champ-sessions', { champIds: [s.champ.id] })).items
                : await api.list('sessions'),
              saved = sessions.find((x: SF.ChampSavedSession) => x.id === s.id),
              setId = saved?.audioSetId;
            if (setId && typeof Sound !== 'undefined') {
              const set = await api.getRecord!('audiosets', setId);
              if (set) {
                const v = ChampPts.awardView(c, saved, sessions, ctx);
                AudioCalls.champCalls(v).forEach(e =>
                  Sound.say(
                    Sound.normalize(set),
                    e.call,
                    {
                      track: saved.trackName || '',
                      race: saved.setupName || '',
                      session: saved.sessionType || '',
                      round: v.round,
                      ...e.vars
                    },
                    undefined,
                    undefined,
                    e.facts
                  )
                );
              }
            }
          } catch (audioError) {
            /* Awards remain saved if audio is unavailable. */
          }
        }
        if (onDone) await onDone(s);
        else await champPanelsFor(boxes, onDone);
      };
    });
  fill();
}
const champPanelsIn = (root: ParentNode, onDone: ((s: SF.ChampSavedSession) => unknown) | null | undefined) =>
  champPanelsFor([...root.querySelectorAll('[data-cpbox]')], onDone);

// ---- Database > Results and Records > Championships: the standings ----
// (2.4.0, SlotForgeRestyle.md "Title Fight") src: the rows of the standings in the order of the table (drivers or teams): the best score of every round is lit, and the total has a bar
const champTableHtml = (t: SF.ChampTable, src: (SF.ChampDriverRow | SF.ChampTeamRow)[] | null) => {
  const first = 3,
    n = src && src[0] ? src[0].cells.length : 0,
    top = Array.from(
      { length: n },
      (_, k) => Math.max(0, ...src!.map((r: any) => (r.cells[k].state === 'score' && !r.cells[k].dropped ? r.cells[k].pts : 0))) // any: a row whose cell r.cells[k] is narrowed by its state, which TypeScript does not follow through an index
    ),
    most = src ? Math.max(0, ...src.map(r => r.total)) : 0;
  const extra = (ri: number, i: number) => {
    const row = src && src[ri],
      k = i - first;
    if (!row) return '';
    if (k >= 0 && k < n) {
      const x: SF.ChampCell = row.cells[k];
      return x.state === 'score' && !x.dropped && top[k] > 0 && x.pts === top[k] ? 'chtop' : '';
    }
    return '';
  };
  const ptsAt = t.columns.findIndex(c => c.label === 'Points'); // (2.4.0: an Adj. column can stand before it)
  const bar = (ri: number, i: number) =>
    src && src[ri] && i === (ptsAt >= 0 ? ptsAt : first + n) && most > 0
      ? `<i class="chbar" style="--w:${Math.round((src[ri].total / most) * 100)}%"></i>`
      : '';
  return (
    `<div class="wrap chwrap"><table class="fields chtable${t.rows.some((r: SF.ChampTableRow) => r.lead) ? ' chlead' : ''}"><thead><tr>${t.columns.map(c => `<th${c.r ? ' class="r"' : ''}${c.title ? ` title="${esc(c.title)}"` : ''}>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${t.rows
      .map(
        (r: SF.ChampTableRow, ri: number) =>
          `<tr${r.lead ? ' class="lead"' : ''}${r.hidden ? ' hidden' : ''}>${r.cells.map((c, i: number) => `<td class="${[(t.columns[i] || {}).r ? 'r' : '', c.cls, extra(ri, i)].filter(Boolean).join(' ')}"${c.title ? ` title="${esc(c.title)}"` : ''}>${c.b ? `<b${c.big ? ' class="big"' : ''}>${esc(c.t)}</b>` : esc(c.t)}${bar(ri, i)}</td>`).join('')}</tr>`
      )
      .join('')}</tbody></table></div>` +
    (t.legend && t.legend.length
      ? `<p class="muted chlegend">${t.legend.map(l => `<span class="${esc(l.cls)}">${esc(l.text)}</span>`).join(' &nbsp;&middot;&nbsp; ')}</p>`
      : '')
  );
};

// (2.4.0, SlotForgeRestyle.md "Season Calendar") the adjustments of a championship: a card under the drivers' standings, and the question to add one
function champAdjHtml(st: SF.ChampStandings) {
  const list = st.adjustments || [];
  return `<section class="chadj"><div class="chadj-h"><h3>Adjustments</h3><small>points given or taken by hand, with the reason; they count in the standings and show in the PDF</small><span class="chgrow"></span><button type="button" class="btn sm primary" id="chs-adjust">Adjust points…</button></div>${
    list.length
      ? `<ul>${list
          .map(
            (a: SF.ChampAdjustmentView) =>
              `<li><em class="${a.points < 0 ? 'neg' : 'pos'}">${esc(ChampPts.signed(a.points))}</em><b>${esc(a.name)}</b><span>${esc(a.reason)}</span><small>${esc([a.roundLabel, a.date ? Champ.dateText(a.date, { short: true }) : ''].filter(Boolean).join(' · ') || 'the whole season')}</small><button type="button" class="btn sm ghost" data-adj-del="${esc(a.id)}">Remove…</button></li>`
          )
          .join('')}</ul>`
      : '<p class="muted chadj-none">None. A penalty decided after a race, or a correction, goes here with its reason.</p>'
  }</section>`;
}
// -> the championship with the adjustment added, or null
function champAdjustAsk(c: SF.SavedChamp, D: Awaited<ReturnType<typeof champData>>, ctx: SF.ChampContext, st: SF.ChampStandings) {
  return new Promise<SF.ChampRecord | null>(resolve => {
    const d = document.createElement('dialog');
    d.className = 'appdlg chadj-dlg';
    const drivers = st.drivers;
    if (!drivers.length) return resolve(null);
    const todayIso = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    const lastDone = [...st.board].reverse().find(b => b.decided);
    const roundDefault = lastDone ? c.rounds[lastDone.ri].id : '';
    d.innerHTML = `<h3>Adjust points</h3><div class="appdlg-body chadj-f">
      <label>Driver<select data-a="driver">${drivers.map(x => `<option value="${esc(x.id)}">${esc(x.name)} · ${esc(ChampPts.fmt(x.total))} points</option>`).join('')}</select></label>
      <div class="chadj-row"><span class="bs-gearsel" role="group" aria-label="Give or take"><button type="button" class="on" data-a-sign="-1" aria-pressed="true">Take off</button><button type="button" data-a-sign="1" aria-pressed="false">Give</button></span><label>Points<input type="number" min="0" step="any" value="5" data-a="points"></label></div>
      <label>Reason (shown in the standings and the PDF)<input maxlength="${Champ.LIMITS.reason}" data-a="reason" placeholder="For instance: Jump start in round 3 (Race Director decision)"></label>
      <label>For round<select data-a="round"><option value="">The whole season</option>${c.rounds.map((r: SF.ChampRound, i: number) => `<option value="${esc(r.id)}"${r.id === roundDefault ? ' selected' : ''}>${esc(Champ.roundLabel(c, i))}${r.date ? ' · ' + esc(Champ.dateText(r.date, { short: true })) : ''}</option>`).join('')}</select></label>
      <p class="chadj-say" data-a-say></p><p class="error" data-a-err role="alert"></p></div>
      <div class="row appdlg-buttons"><button type="button" class="btn" data-a-no>Cancel</button><button type="button" class="btn primary" data-a-ok>Take off 5 points</button></div>`;
    document.body.appendChild(d);
    let sign = -1;
    const val = (k: string) => d.querySelector(`[data-a="${k}"]`).value;
    const draft = () => ({
      driver: val('driver'),
      points: sign * Math.abs(Number(val('points')) || 0),
      reason: val('reason'),
      round: val('round'),
      date: todayIso
    });
    const say = (): string | void => {
      const a = draft(),
        before = drivers.find(x => x.id === a.driver),
        res = Champ.addAdjustment(c, { ...a, reason: a.reason || '-' }),
        n = Math.abs(a.points);
      d.querySelector('[data-a-ok]').textContent = `${sign < 0 ? 'Take off' : 'Give'} ${ChampPts.fmt(n)} ${n === 1 ? 'point' : 'points'}`;
      const out = d.querySelector('[data-a-say]');
      if (res.error || !before) return (out.textContent = '');
      const after = ChampPts.standings(res.rec, D.sessions, ctx).drivers.find((x: SF.ChampDriverRow) => x.id === a.driver),
        lead = ChampPts.standings(res.rec, D.sessions, ctx).drivers[0];
      const ord = (p: number) => p + (p % 100 >= 11 && p % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][p % 10] || 'th');
      out.innerHTML = `${esc(before.name)}: <b>${esc(ChampPts.fmt(before.total))} → ${esc(ChampPts.fmt(after.total))}</b> points, ${after.pos === before.pos ? 'still' : 'now'} <b>${ord(after.pos)}</b>${after.pos > 1 ? ` (${esc(ChampPts.fmt(lead.total - after.total))} behind ${esc(lead.name)})` : ''}.`;
    };
    const done = (v: SF.ChampRecord | null) => {
      d.close();
      d.remove();
      resolve(v);
    };
    d.addEventListener('input', say);
    d.addEventListener('change', say);
    d.addEventListener('click', (ev: MouseEvent) => {
      const b = (ev.target as Element).closest && (ev.target as Element).closest('[data-a-sign],[data-a-no],[data-a-ok]');
      if (!b) return;
      if (b.dataset.aSign) {
        sign = Number(b.dataset.aSign);
        d.querySelectorAll('[data-a-sign]').forEach(x => {
          x.classList.toggle('on', x === b);
          x.setAttribute('aria-pressed', String(x === b));
        });
        return say();
      }
      if (b.dataset.aNo !== undefined) return done(null);
      const res = Champ.addAdjustment(c, draft());
      if (res.error) return (d.querySelector('[data-a-err]').textContent = res.error);
      done(res.rec);
    });
    d.addEventListener('cancel', ev => {
      ev.preventDefault();
      done(null);
    });
    d.showModal();
    say();
    d.querySelector('[data-a="reason"]').focus();
  });
}
async function renderChampStandings(box: SF.ChampBox) {
  const selectedId = champView.id,
    request = {};
  box.champStandingsRequest = request;
  const D = await champData({ champId: selectedId });
  if (box.champStandingsRequest !== request || champView.id !== selectedId || box.isConnected === false) return;
  if (!D.champs.length) {
    box.innerHTML =
      '<p class="muted">No championships yet. Make one in Race Setup > Championships. After a race of a championship, its points are awarded here.</p>';
    return;
  }
  let c = D.champs.find(x => x.id === champView.id);
  if (!c) {
    // the championship that was raced last, else the first
    const last = D.sessions
      .filter((s: SF.ChampSavedSession) => s.champ && D.champs.some(x => x.id === s.champ!.id))
      .sort((a: SF.ChampSavedSession, b: SF.ChampSavedSession) => String(b.date).localeCompare(String(a.date)))[0];
    c = (last && D.champs.find(x => x.id === last.champ.id)) || D.champs[0];
    champView.id = c!.id;
  }
  const classChoices: SF.ChampClassChoice[] = [
    ...new Map<string, SF.ChampClassChoice>(
      D.sessions
        .filter((s: SF.ChampSavedSession) => s.champ?.id === c!.id)
        .flatMap((s: SF.ChampSavedSession) => s.multiclass?.classes || [])
        .map((x: SF.ChampClassChoice): [string, SF.ChampClassChoice] => [x.id, x])
    ).values()
  ];
  if (!classChoices.some(x => x.id === champView.classId)) champView.classId = '';
  const ctx = { ...champCtx(D), classId: champView.classId },
    st = ChampPts.standings(c, D.sessions, ctx),
    pending = ChampPts.pendingOf(c, D.sessions);
  const which = champView.which === 'teams' && st.teams ? 'teams' : champView.which === 'rounds' ? 'rounds' : 'drivers';
  const t = ChampPts.tableOf(c, st, which),
    lead = ChampPts.leadText(st),
    more = ChampPts.remainingNote(c, st, D.setups);
  if (champView.classId) t.title = (classChoices.find(x => x.id === champView.classId)?.name || 'Class') + ' · ' + t.title;
  // (2.4.0, Season Calendar) the drivers of the roster who have not raced (no points, no adjustment) are folded away
  const quiet = which === 'drivers' ? t.rows.filter(r => r.raced === false).length : 0;
  if (quiet && !champView.all && quiet < t.rows.length) t.rows.forEach((r: SF.ChampTableRow) => (r.hidden = r.raced === false));
  const next = st.board.find((b: SF.ChampBoardRound) => !b.decided),
    stateOf = (b: SF.ChampBoardRound) => (b.decided ? 'done' : b === next ? 'next' : 'later'),
    tagOf = (b: SF.ChampBoardRound) => (b.decided ? 'Done' : b === next ? 'Next' : 'Later');
  const board = `<div class="chrounds">${st.board.map((b: SF.ChampBoardRound) => `<div class="chrc${b.decided ? '' : ' open'}${b === next ? ' next' : ''}"><div class="chrc-top"><span class="muted">${esc(b.label)}</span><span class="chrc-tag">${tagOf(b)}</span></div>${b.decided ? `<small class="muted">Winner</small><b>${esc(b.winner || '–')}</b>${b.date ? `<small class="muted">${esc(b.date)}</small>` : ''}` : `<span class="muted">${esc(b.date || 'not driven')}</span>`}</div>`).join('')}</div>`;
  const doneN = st.board.filter((b: SF.ChampBoardRound) => b.decided).length,
    season = `<div class="chseason"><div class="chs-head"><b>${esc(c!.name || 'Championship')}</b><small>${doneN ? `${doneN} of ${st.board.length} rounds driven` : `${st.board.length} ${st.board.length === 1 ? 'round' : 'rounds'}, none driven yet`}</small></div><ol class="chs-track" aria-label="The rounds">${st.board
      .map(
        (b: SF.ChampBoardRound) =>
          `<li class="${stateOf(b)}" title="${esc(b.label + (b.date ? ' · ' + b.date : ''))}"><span>R${b.ri + 1}</span></li>`
      )
      .join(
        ''
      )}</ol>${next ? `<div class="chs-next"><small>Next round</small><b>${esc(next.label)}</b>${next.date ? `<small>${esc(next.date)}</small>` : ''}</div>` : doneN ? '<div class="chs-next"><small>The season</small><b>Complete</b></div>' : ''}</div>`;
  const src = which === 'teams' ? st.teams : which === 'drivers' ? st.drivers : null,
    podium =
      src && st.decided && src.length
        ? `<div class="chpod">${src
            .slice(0, 3)
            .map(
              (r: any, i: number) =>
                // any: a driver or a team of the standings (SF.ChampDriverRow, SF.ChampTeamRow), read by the fields of the kind that which says
                `<div class="chp chp${i + 1}"><span class="chp-pl">${r.pos}</span><span class="chp-w"><b>${esc(r.name)}</b><small>${esc(which === 'teams' ? r.drivers.join(', ') : [r.teamName, r.wins ? r.wins + (r.wins === 1 ? ' win' : ' wins') : ''].filter(Boolean).join(' · '))}</small></span><span class="chp-pts"><strong>${esc(ChampPts.fmt(r.total))}</strong><small>${i ? esc(ChampPts.signed(r.behind)) : 'points'}</small></span></div>`
            )
            .join('')}</div>`
        : '';
  box.innerHTML = `<div class="chstbar"><label class="field"><span class="muted">Championship</span><select id="chs-pick" aria-label="Championship">${D.champs.map(x => `<option value="${esc(x.id)}"${x.id === c!.id ? ' selected' : ''}>${esc(x.name || '(unnamed)')}</option>`).join('')}</select></label>
      ${classChoices.length ? `<label class="field">Classification<select id="chs-class"><option value="">Overall</option>${classChoices.map(x => `<option value="${esc(x.id)}"${champView.classId === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}<div class="sub" id="chs-which" role="tablist"></div><button class="btn" id="chs-pdf" type="button">Export to PDF</button><span class="muted" id="chs-msg" role="status"></span></div>
    ${season}
    ${lead || more ? `<p class="chlead">${lead ? `<b>${esc(lead)}.</b> ` : ''}${esc(more)}</p>` : ''}
    ${pending.length ? `<p class="hint2 chpending">${pending.length} ${pending.length === 1 ? 'race of this championship is' : 'races of this championship are'} saved but not awarded yet, so ${pending.length === 1 ? 'it is' : 'they are'} not in the standings. Open ${pending.length === 1 ? 'it' : 'one'} in Racing Records to award the points.</p>` : ''}
    ${podium}
    <section class="chsec"><h3>${esc(t.title)}</h3>${t.note && which !== 'rounds' ? `<p class="hint2">${esc(t.note)}</p>` : ''}${which === 'rounds' ? `<p class="hint2">Winner of each race</p>${board}` : champTableHtml(t, src)}${quiet && quiet < t.rows.length ? `<div class="chquiet"><button type="button" class="btn sm ghost" id="chs-all" aria-expanded="${champView.all}">${champView.all ? '▾ Fold away' : '▸'} ${quiet} ${quiet === 1 ? 'driver' : 'drivers'} of the roster, not raced yet</button></div>` : ''}</section>
    ${which === 'drivers' && !champView.classId ? champAdjHtml(st) : ''}`;
  renderTabs(
    byId('chs-which'),
    [['drivers', 'Drivers'], ...(st.teams ? [['teams', 'Teams']] : []), ['rounds', 'Rounds']],
    which,
    (id: string) => {
      champView.which = id;
      renderChampStandings(box);
    }
  );
  if (byId('chs-all'))
    byId('chs-all').onclick = () => {
      champView.all = !champView.all;
      renderChampStandings(box);
    };
  // (2.4.0) points given or taken by hand, with the reason
  box.querySelectorAll('[data-adj-del]').forEach(
    (b: HTMLButtonElement) =>
      (b.onclick = async () => {
        const a = (c!.adjustments || []).find(x => x.id === b.dataset.adjDel);
        if (!a) return;
        const who = (st.adjustments.find((x: SF.ChampAdjustmentView) => x.id === a.id) || {}).name || 'the driver';
        if (
          !(await Dialog.confirm(
            `Remove the adjustment of ${ChampPts.signed(a.points)} for ${who} (“${a.reason}”)? The standings count without it.`,
            { ok: 'Remove', danger: true }
          ))
        )
          return;
        const r = Champ.removeAdjustment(c, a.id);
        if (r.error) return;
        await api.update('championships', c!.id, { adjustments: r.rec.adjustments || [] });
        renderChampStandings(box);
      })
  );
  if (byId('chs-adjust'))
    byId('chs-adjust').onclick = async () => {
      const rec = await champAdjustAsk(c!, D, ctx, st);
      if (!rec) return;
      await api.update('championships', c!.id, { adjustments: rec.adjustments || [] });
      renderChampStandings(box);
    };
  if (byId('chs-class'))
    byId('chs-class').onchange = (e: SF.DomEventOn<HTMLSelectElement>) => {
      champView.classId = e.target.value;
      renderChampStandings(box);
    };
  byId('chs-pick').onchange = (e: SF.DomEventOn<HTMLSelectElement>) => {
    champView.id = e.target.value;
    renderChampStandings(box);
  };
  byId('chs-pdf').onclick = async () => {
    const msg = byId('chs-msg');
    msg.textContent = 'Making the PDF...';
    try {
      const res = await api.exportPdf(
        Report.standingsHtml({ mono: state.settings.pdfMode === 'mono', championship: c!.name || 'Championship', table: t, lead }),
        Report.standingsFileName(c!.name, which)
      );
      msg.textContent = res.saved ? 'Saved to ' + res.path : 'Export cancelled.';
    } catch (x: unknown) {
      msg.textContent = 'Could not make the PDF: ' + (x as Error).message;
    }
  };
}
