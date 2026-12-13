// Dedicated editor: replay data is copied on explicit source selection, never
// silently re-read when a saved profile is reopened or a source is deleted.
let rivalEditor: SF.RivalEditor | null = null;
async function renderVirtualRivals(box: any) {
  // any: the page's box: isConnected is checked again after every await (a typed element keeps it narrowed to true), and its handlers read e.target as the form's own input
  manager = null;
  const opening = rivalEditor;
  const [profiles, drivers] = await Promise.all([
    api.list('virtualrivalsystems'),
    typeof referenceList === 'function' ? referenceList('drivers') : api.list('drivers')
  ]);
  if (rivalEditor !== opening || box.isConnected === false) return;
  let sessions: SF.Session[] = [],
    laps: SF.Lap[] = [],
    tracks: SF.Track[] = [];
  const readSource = async (id: string): Promise<SF.RivalSource> => {
    const detail = await EditorData.setupHistory(api, 'rival-laps', { id });
    return { session: detail.session, laps: detail.items, track: detail.track };
  };
  const applySource = (detail: SF.RivalSource) => {
    laps = detail.laps;
    tracks = detail.track ? [detail.track] : [];
    if (detail.session) sessions = sessions.map(s => (s.id === detail.session!.id ? detail.session! : s));
  };
  if (opening) {
    if (api.editorRead) {
      sessions = (await EditorData.setupHistory(api, 'rival-sources')).items;
      if (sessions.some(s => s.id === opening.draft.sourceId)) applySource(await readSource(opening.draft.sourceId));
    } else
      [sessions, laps, tracks] = (await Promise.all(['sessions', 'laps', 'tracks'].map(e => api.list(e as SF.Entity)))) as [
        SF.Session[],
        SF.Lap[],
        SF.Track[]
      ];
    if (rivalEditor !== opening || box.isConnected === false) return;
  }
  const V = VirtualRival,
    icon = (n: string) => Icons.svg(n, { size: 18 }),
    used = (id: string | null | undefined) => drivers.filter((d: SF.Driver) => d.driverType === 'virtual' && d.virtualRivalSystem === id);
  if (!rivalEditor) {
    // (2.4.0) cards, as on the other system pages; the words about it are in the note above (editor.js, SETUP_NOTES)
    box.innerHTML = `<div class="row"><button class="btn primary" id="rival-new" data-rival-new${profiles.length ? '' : ' hidden'}>＋ New virtual rival system</button></div>${
      profiles.length
        ? `<div class="rscards syscards">${profiles
            .map(p =>
              sysCardHtml({
                look: 'vr',
                icon: 'timing',
                eyebrow: 'Virtual rival system',
                name: p.name,
                facts: [
                  ['Track', p.trackName || ''],
                  ['Replay', V.sequence(p).length + ' laps']
                ],
                used: used(p.id).map((d: SF.Driver) => d.name),
                what: 'driver',
                empty: 'Link it to a virtual driver in Database.',
                actions: `<button class="btn" data-rival-edit="${esc(p.id)}">Edit</button><button class="btn" data-rival-copy="${esc(p.id)}">Duplicate</button><button class="btn danger" data-rival-delete="${esc(p.id)}">Delete</button>`
              })
            )
            .join('')}</div>`
        : typeof EmptyCard !== 'undefined'
          ? EmptyCard.html('virtualrival', { proxy: 'rival-new' })
          : '<p class="muted">No virtual rival systems yet. Start with a saved race or practice recording.</p>'
    }`;
    box.onchange = box.oninput = null;
    box.onclick = async (e: SF.DomEventOn<HTMLElement, MouseEvent>) => {
      const b = e.target.closest('button');
      if (!b) return;
      try {
        if (b.hasAttribute('data-rival-new')) {
          rivalEditor = { id: null, draft: V.clean(), dirty: false };
          return renderVirtualRivals(box);
        }
        const p = profiles.find(x => x.id === (b.dataset.rivalEdit || b.dataset.rivalCopy || b.dataset.rivalDelete));
        if (!p) return;
        if (b.dataset.rivalEdit) {
          rivalEditor = { id: p.id, draft: V.clean(p), dirty: false };
          return renderVirtualRivals(box);
        }
        if (b.dataset.rivalCopy) {
          await api.add('virtualrivalsystems', { ...V.clean(p), name: p.name + ' (copy)' });
          return renderVirtualRivals(box);
        }
        if (
          b.dataset.rivalDelete &&
          (await Dialog.confirm('Delete ' + p.name + '? Linked drivers will need another system before they can race.', {
            ok: 'Delete',
            danger: true
          }))
        ) {
          await api.remove('virtualrivalsystems', p.id);
          return renderVirtualRivals(box);
        }
      } catch (x: unknown) {
        Dialog.alert('Could not save the Virtual Rival System: ' + (x as Error).message);
      }
    };
    return;
  }
  const ed = rivalEditor,
    d = ed.draft,
    q = (s: string) => box.querySelector(s),
    opts = (items: unknown[][], id: unknown) =>
      items.map(([v, n]) => `<option value="${esc(v)}"${String(v) === String(id) ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const input = (key: string, label: string, type = 'number', extra = '') =>
    `<label class="field">${esc(label)}<input data-vr="${key}" type="${type}" value="${esc(d[key])}" ${extra}></label>`;
  const select = (key: string, label: string, items: unknown[][]) =>
    `<label class="field">${esc(label)}<select data-vr="${key}">${opts(items, d[key])}</select></label>`;
  const check = (key: string, label: string) =>
    `<label class="inline"><input type="checkbox" data-vr="${key}"${d[key] ? ' checked' : ''}> ${esc(label)}</label>`;
  const sourceIds = new Set(laps.filter(l => !l.virtualRival && !l.token).map(l => l.sessionId));
  const sources = api.editorRead ? sessions : sessions.filter(s => sourceIds.has(s.id));
  const sourceBody = `<div class="fgrid"><label class="field full">Saved session<select id="vr-source"><option value="">Choose a recording…</option>${opts(
    sources.map(s => [s.id, (s.setupName || 'Session') + ' · ' + (s.date || '').slice(0, 10)]),
    d.sourceId
  )}</select></label><label class="field">Recorded driver<select id="vr-person"></select></label><label class="field" id="vr-heat-field">Heat<select id="vr-heat"></select></label></div><div id="vr-source-card" class="vr-info"></div><p class="muted">The recording is copied into this system. Deleting its original session will not break the replay. Choosing another source replaces the copy.</p>`;
  const sections = [
    {
      id: 'source',
      title: 'Source recording',
      ask: 'Whose recorded laps should the rival use?',
      icon: 'timing',
      open: true,
      body: sourceBody
    },
    {
      id: 'sequence',
      title: 'Lap sequence',
      ask: 'Which part of the recording should be replayed?',
      icon: 'timing',
      open: true,
      body: `<div class="fgrid">${input('from', 'From recorded lap', 'number', 'min="1" step="1"')}${input('to', 'Through recorded lap', 'number', 'min="1" step="1"')}</div>${check('includePits', 'Include recorded pit laps')}<p class="muted">Invalid and red-flag-interrupted laps are excluded. Retained pit time is replayed once; new fuel, tyre, damage and Service Stop rules do not add work to the rival.</p><div class="vr-info"><b>Selected lap sequence</b><svg id="vr-chart" role="img" aria-label="Replay lap times"></svg><p id="vr-chart-detail" class="muted">Recorded times (dashed) and replay times (solid).</p><div class="vr-metrics" id="vr-metrics"></div></div>`
    },
    {
      id: 'playback',
      title: 'Pace & playback',
      ask: 'How fast, and what happens when the sequence ends?',
      icon: 'clock',
      open: false,
      body: `<div class="vr-info"><label>Replay speed <input id="vr-speed-slider" type="range" min="80" max="120" step="1" value="${d.speed}"></label>${input('speed', 'Replay speed (%)', 'number', 'min="80" max="120" step="1"')}<p id="vr-speed-example"></p></div><div class="fgrid">${select(
        'end',
        'At the end of the sequence',
        [
          ['finish', 'Finish the replay'],
          ['repeat', 'Repeat the sequence'],
          ['reference', 'Continue at a reference pace']
        ]
      )}<div id="vr-reference">${input('reference', 'Reference lap (seconds at 100%)', 'number', 'min="0.1" max="3600" step="0.001"')}</div></div><p id="vr-end-note" class="muted"></p><p class="muted">Replay begins when the race clock starts. Pauses and red flags freeze it; yellow flags keep it running. First-lap timing rules only apply to physical cars. The replay must use the same track.</p>`
    },
    {
      id: 'participation',
      title: 'Race participation',
      ask: 'A comparison, or a classified opponent?',
      icon: 'racesetups',
      optional: true,
      body: `<div class="vr-choices">${[
        ['comparison', 'Comparison only', 'Appears beside the field without changing race positions.'],
        ['competitor', 'Race competitor', 'Receives a position in this race.']
      ]
        .map(
          ([v, title, note]) =>
            `<button type="button" class="btn" data-vr-mode="${v}" aria-pressed="${d.mode === v}"><strong>${title}</strong><small>${note}</small></button>`
        )
        .join(
          ''
        )}</div><div id="vr-finish-field">${check('canFinish', 'Allow this rival to trigger a leader-finish race')}</div><p class="muted">Virtual laps never create personal bests, physical track records or car mileage. Heat and championship points remain based on the physical field; replay comparisons restart for each heat.</p>`
    }
  ];
  box.innerHTML = RailForm.shell({
    page: true,
    cls: 'setupform ss-vr',
    formId: 'vr-form',
    eyebrow: 'Virtual Rival System',
    tile: icon('timing'),
    name: `<input class="rsname" aria-label="System name" data-vr="name" value="${esc(d.name)}" maxlength="160">`,
    sections,
    icon,
    used: used(ed.id).map((x: SF.Driver) => x.name),
    usedNone: 'No virtual driver uses this system yet',
    navLabel: 'Virtual Rival settings',
    say: '<div class="rssaytext"><span class="rseye">IN PLAIN WORDS</span><p id="vr-plain"></p></div>',
    foot: '<p id="vr-error" class="error" role="alert"></p><span class="muted rsdef">Link this system in Database › Drivers.</span><button class="btn" type="button" id="vr-back">Back to systems</button><button class="btn primary" type="submit" id="vr-save">Save system</button>'
  });
  const sourceOptions = () => {
    const s = sessions.find(x => x.id === q('#vr-source').value),
      mine = laps.filter(l => l.sessionId === s?.id && !l.virtualRival && !l.token),
      ids = [...new Set(mine.map(l => l.driverId).filter(Boolean))];
    q('#vr-person').innerHTML =
      '<option value="">Choose a driver…</option>' +
      opts(
        ids.map(id => [
          id,
          (s!.standings || []).find(x => x.driverId === id)?.driverName || // (s is found here: the ids come from its laps)
            drivers.find((x: SF.Driver) => x.id === id)?.name ||
            'Recorded driver'
        ]),
        d.sourceDriverId
      );
    heatOptions();
  };
  const heatOptions = () => {
    const mine = laps.filter(l => l.sessionId === q('#vr-source').value && l.driverId === q('#vr-person').value),
      keys = [...new Set(mine.map(l => String(l.heat || '')))];
    q('#vr-heat').innerHTML = opts(
      keys.map(k => [k, k ? 'Heat ' + k : 'Single session']),
      d.sourceHeat || ''
    );
    q('#vr-heat-field').hidden = keys.length < 2;
  };
  const loadSource = () => {
    const s = sessions.find(x => x.id === q('#vr-source').value),
      id = q('#vr-person').value;
    if (!s || !id) {
      q('#vr-error').textContent = 'Choose both a session and its recorded driver to replace the saved copy.';
      return;
    }
    ed.sourcePending = false;
    ed.heat = q('#vr-heat').value;
    Object.assign(d, V.capture(s, laps, id, ed.heat));
    if (!d.sourceName) d.sourceName = drivers.find((x: SF.Driver) => x.id === id)?.name || 'Recorded driver';
    const track = tracks.find(t => t.id === d.trackId),
      lap = laps.find(l => l.sessionId === s.id && l.driverId === id && String(l.heat || '') === ed.heat);
    d.laneLength = track ? Number(Speed.laneLength(track, Math.max(0, (lap?.lane || 1) - 1))) || 0 : 0;
    ed.dirty = true;
    ['from', 'to'].forEach(k => (q(`[data-vr="${k}"]`).value = d[k]));
    refresh();
  };
  function chart() {
    const svg = q('#vr-chart');
    if (!svg || !svg.clientWidth) return;
    const a = V.sequence(d);
    if (!a.length) {
      svg.innerHTML = '';
      return;
    }
    const w = svg.clientWidth,
      h = 200,
      L = 55,
      R = w - 15,
      T = 25,
      B = 155;
    let low = Infinity,
      high = 0;
    for (const p of a) {
      low = Math.min(low, p.time, (p.time * d.speed) / 100);
      high = Math.max(high, p.time, (p.time * d.speed) / 100);
    }
    const lo = Math.max(0, low / 1000 - 0.2),
      hi = high / 1000 + 0.2;
    // Bound SVG complexity while retaining each bucket's peaks and troughs.
    const sampled: number[] = [],
      bucket = Math.max(1, Math.ceil(a.length / 300));
    for (let i = 0; i < a.length; i += bucket) {
      let min = i,
        max = i;
      for (let j = i; j < Math.min(a.length, i + bucket); j++) {
        if (a[j].time < a[min].time) min = j;
        if (a[j].time > a[max].time) max = j;
      }
      for (const j of [...new Set([i, min, max, Math.min(a.length - 1, i + bucket - 1)])].sort((x, y) => x - y)) sampled.push(j);
    }
    const x = (i: number) => L + (R - L) * (a.length === 1 ? 0.5 : i / (a.length - 1)),
      y = (n: number) => B - ((n / 1000 - lo) / (hi - lo)) * (B - T),
      path = (f: (p: { time: number }) => number) => sampled.map((i, k) => (k ? 'L' : 'M') + x(i) + ',' + y(f(a[i]))).join(' ');
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.innerHTML = `<title>Recorded and replay lap times, seconds</title><text x="${L}" y="14">Lap time · seconds</text>${[0, 1, 2, 3]
      .map(i => {
        const v = lo + ((hi - lo) * i) / 3;
        return `<line x1="${L}" x2="${R}" y1="${y(v * 1000)}" y2="${y(v * 1000)}"/><text x="${L - 6}" y="${y(v * 1000) + 4}" text-anchor="end">${v.toFixed(1)}</text>`;
      })
      .join(
        ''
      )}<path d="${path(p => (p.time * d.speed) / 100)}" class="vr-original"/><path d="${path(p => p.time)}" class="vr-replay"/><text x="${L}" y="175">1</text><text x="${R}" y="175" text-anchor="end">${a.length}</text><text x="${w / 2}" y="197" text-anchor="middle">Replay lap</text>`;
    svg.onpointermove = (e: PointerEvent) => {
      const i = Math.min(
          a.length - 1,
          Math.max(0, Math.round(((e.clientX - svg.getBoundingClientRect().left - L) / (R - L)) * (a.length - 1)))
        ),
        p = a[i];
      q('#vr-chart-detail').textContent =
        `Replay lap ${i + 1} · recorded lap ${p.lap} · ${((p.time * d.speed) / 100 / 1000).toFixed(3)} s → ${(p.time / 1000).toFixed(3)} s`;
    };
  }
  function refresh() {
    const a = V.sequence(d),
      sorted = a.map((l: { time: number }) => l.time).sort((a: number, b: number) => a - b),
      n = sorted.length,
      med = n ? (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2 : 0,
      bad = V.issues(d);
    q('#vr-save').disabled = !!bad.length || !d.name.trim() || !!ed.saving || !!ed.sourcePending;
    q('#vr-error').textContent = bad.join(' ');
    q('#rsready').textContent = ed.saving ? 'Saving…' : ed.dirty ? 'Unsaved changes' : ed.id ? 'Saved' : 'Not saved yet';
    q('#rsready').classList.toggle('ok', !!ed.id && !ed.dirty && !ed.saving);
    q('#rspills').innerHTML =
      `<span class="rspill">${a.length} replay laps</span><span class="rspill">${d.mode === 'competitor' ? 'Race competitor' : 'Comparison only'}</span>`;
    q('#vr-plain').textContent =
      `Replay ${d.sourceName || 'a recorded driver'}’s ${a.length} eligible laps at ${d.speed}% speed. ${d.mode === 'competitor' ? 'The virtual driver receives a race position.' : 'Compare without changing physical race positions.'}`;
    q('#vr-source-card').textContent = d.recording.length
      ? `${d.sourceName} · ${d.carName || 'Recorded car'} · ${d.trackName} · ${d.recording.length} recorded laps · saved copy`
      : 'No recording selected yet.';
    q('#vr-metrics').innerHTML =
      `<span>Replay laps<strong>${a.length}</strong></span><span>Median lap<strong>${(med / 1000).toFixed(3)} s</strong></span><span>Sequence duration<strong>${RaceEngine.fmtTime(a.reduce((s: number, l: { time: number }) => s + l.time, 0))}</strong></span>`;
    q('#vr-speed-example').textContent = `Recorded ${((med * d.speed) / 100 / 1000).toFixed(3)} s → Replay ${(med / 1000).toFixed(3)} s`;
    q('#vr-speed-slider').value = d.speed;
    q('#vr-reference').hidden = d.end !== 'reference';
    q('#vr-finish-field').hidden = d.mode !== 'competitor';
    q('#vr-end-note').textContent =
      d.end === 'repeat'
        ? 'The selected sequence repeats, including retained pit laps, until the race ends.'
        : d.end === 'reference'
          ? `After the sequence, each replay lap takes ${((d.reference * 100) / d.speed).toFixed(3)} seconds.`
          : 'The rival stops when the selected sequence ends. Physical racers continue under their own finish rules.';
    box.querySelectorAll('[data-vr-mode]').forEach((b: HTMLElement) => b.setAttribute('aria-pressed', String(b.dataset.vrMode === d.mode)));
    RailForm.sync(
      (id: string) => box.querySelector('#' + id),
      {
        source: { rail: d.sourceName || 'Choose recording', state: d.recording.length ? 'ok' : 'todo' },
        sequence: { rail: a.length + ' eligible laps', state: a.length ? 'ok' : 'todo' },
        playback: { rail: d.speed + '% · ' + d.end, state: 'ok' },
        participation: { rail: d.mode === 'competitor' ? 'Classified' : 'Comparison only', state: 'ok' }
      },
      null,
      ed.rail || 'source'
    );
    chart();
  }
  sourceOptions();
  refresh();
  if (ed.observer) ed.observer.disconnect();
  ed.observer = new ResizeObserver(chart);
  ed.observer.observe(q('#vr-chart'));
  box.oninput = (e: SF.DomEventOn<HTMLInputElement>) => {
    const k = e.target.dataset.vr;
    if (!k && e.target.id !== 'vr-speed-slider') return;
    const key = k || 'speed',
      before = d[key];
    d[key] =
      e.target.type === 'checkbox'
        ? e.target.checked
        : e.target.type === 'number' || e.target.type === 'range'
          ? Number(e.target.value)
          : e.target.value;
    ed.dirty = true;
    if (key === 'speed') {
      // (2.4.0 review) a number being typed is not clamped at every key (9 → 80): it is kept when it is in range, and clamped when the box is left
      if (e.target.type === 'number' && !(d.speed >= 80 && d.speed <= 120)) d.speed = before as number;
      else {
        d.speed = Math.min(120, Math.max(80, d.speed || 100));
        if (e.target.type !== 'number') q('[data-vr=speed]').value = d.speed;
      }
    }
    refresh();
  };
  let sourceRun = 0;
  box.onchange = async (e: any) => {
    // any: a change in the form: e.target is its input, whose value is set to a number below (the DOM makes it text)
    if (e.target.dataset && e.target.dataset.vr === 'speed') {
      // (2.4.0 review) the speed box is left: what was typed is clamped to 80–120 %
      d.speed = Math.min(120, Math.max(80, Number(e.target.value) || 100));
      e.target.value = d.speed;
      ed.dirty = true;
      refresh();
      return;
    }
    if (e.target.id === 'vr-source') {
      const control = e.target,
        id = control.value,
        run = ++sourceRun;
      ed.sourcePending = true;
      if (api.editorRead) {
        laps = [];
        tracks = [];
        q('#vr-person').innerHTML = '<option value="">Choose a driver…</option>';
        q('#vr-person').disabled = true;
        q('#vr-heat').disabled = true;
        refresh();
        try {
          const detail: SF.RivalSource = id ? await readSource(id) : { laps: [], track: null };
          if (run !== sourceRun || rivalEditor !== ed || box.isConnected === false || q('#vr-source') !== control) return;
          applySource(detail);
          if (id && !detail.session) throw Error('This recording no longer exists. Reopen the editor and choose another recording.');
        } catch (error: unknown) {
          if (run === sourceRun && rivalEditor === ed && box.isConnected !== false && q('#vr-source') === control) {
            q('#vr-error').textContent = (error as Error).message;
          }
          return;
        }
        q('#vr-person').disabled = false;
        q('#vr-heat').disabled = false;
      }
      sourceOptions();
      refresh();
      q('#vr-error').textContent = 'Choose a recorded driver to copy its laps.';
      // (2.4.0 review) the driver of the saved copy also drove this one and is chosen already: no change comes, so the laps are copied now
      if (q('#vr-person').value) loadSource();
    }
    if (e.target.id === 'vr-person') {
      heatOptions();
      loadSource();
    }
    if (e.target.id === 'vr-heat') loadSource();
  };
  box.onclick = async (e: SF.DomEventOn<HTMLElement, MouseEvent>) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.rail) {
      ed.rail = b.dataset.rail;
      const sec = q(`[data-fg="${ed.rail}"]`);
      sec.open = true;
      sec.scrollIntoView({ block: 'nearest' });
      refresh();
    }
    if (b.dataset.vrMode) {
      d.mode = b.dataset.vrMode;
      ed.dirty = true;
      refresh();
    }
    if (b.id === 'vr-back') {
      if (ed.dirty && !(await Dialog.confirm('Discard unsaved Virtual Rival changes?', { ok: 'Discard changes', danger: true }))) return;
      if (rivalEditor !== ed) return; // (the editor was left another way while the question was open)
      ed.observer!.disconnect();
      rivalEditor = null;
      renderVirtualRivals(box);
    }
  };
  q('#vr-form').onsubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (q('#vr-save').disabled) return;
    ed.saving = true;
    refresh();
    try {
      const data = V.clean(d);
      if (ed.id) await api.update('virtualrivalsystems', ed.id, data);
      else ed.id = (await api.add('virtualrivalsystems', data)).id;
      ed.dirty = false;
      ed.saving = false;
      refresh();
    } catch (x: unknown) {
      ed.saving = false;
      refresh();
      q('#vr-error').textContent = 'Could not save: ' + (x as Error).message;
    }
  };
}
