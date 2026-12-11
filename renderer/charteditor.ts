// Separate saved chart designs; Layout Editor only places and links widgets.
let chartEd: any = null, // any: the chart design being edited: { id, draft (read and written by field name), dirty, previewTrack, previewTheme, narrow }
  chartPreviewTracks: SF.Track[] = [],
  chartListObserver: ResizeObserver | null = null; // (2.4.0 review: the ResizeObserver of the cards of the list)
async function refreshRaceCharts() {
  if (typeof live !== 'undefined' && live && live.alive && live.reloadCharts) await live.reloadCharts();
}
async function renderChartEditor(box: HTMLElement) {
  manager = null;
  chartPreviewTracks = (await api.list('tracks')).filter(t => t.trackDesign);
  if (chartEd) return renderChartForm(box);
  const designs = await api.list('chartdesigns');
  // (2.4.0) every design is a card with a small version of the chart, drawn from the sample race (at 640 × 360 and scaled to the card)
  const valueOf = (d: ReturnType<typeof ChartWidgets.clean>) =>
    ['track', 'position'].includes(d.style)
      ? 'Recorded / estimated positions'
      : ['box', 'hist', 'heat'].includes(d.style)
        ? 'Eligible lap times'
        : ChartWidgets.METRICS.find(x => x[0] === d.metric)![1];
  box.innerHTML = `<div class="row"><button class="btn primary" id="chart-new"${designs.length ? '' : ' hidden'}>＋ New chart design</button></div>${
    designs.length
      ? `<div class="lgrid">${designs
          .map(r => {
            const d = ChartWidgets.clean(r);
            return `<div class="card lcard"><div class="lsketch lchart" data-chart-preview="${esc(r.id)}"></div><div class="lbody"><h3>${esc(d.name)}</h3><p class="muted">${esc(valueOf(d))}</p><div class="lmeta"><span>${esc(ChartWidgets.STYLES.find(x => x[0] === d.style)![1])}</span></div><div class="lt-usedline" data-lt-uses="${esc(r.id)}"></div></div><div class="lactions"><button class="btn" data-chart-edit="${esc(r.id)}">Edit</button><button class="btn" data-chart-copy="${esc(r.id)}">Duplicate</button><button class="btn danger" data-chart-delete="${esc(r.id)}">Delete</button></div></div>`;
          })
          .join('')}</div>`
      : typeof EmptyCard !== 'undefined'
        ? EmptyCard.html('charts', { proxy: 'chart-new' })
        : '<div class="lempty"><p class="muted">No chart designs yet.</p></div>'
  }<p id="chart-list-message" role="status"></p>`;
  if (typeof LayoutTry !== 'undefined') LayoutTry.uses(box).catch(() => {}); // (2.4.0: the layouts that use each design)
  // (2.4.0 review) one observer for all the cards of the list; the one of the list drawn before is let go (it held the old cards)
  chartListObserver?.disconnect();
  chartListObserver = null;
  const fits = new Map();
  if (typeof ResizeObserver !== 'undefined')
    chartListObserver = new ResizeObserver(entries => entries.forEach(e => fits.get(e.target)?.()));
  if (typeof document !== 'undefined' && box.querySelector)
    designs.forEach(r => {
      const el = box.querySelector(`[data-chart-preview="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(r.id) : r.id}"]`);
      if (!el) return;
      const d = ChartWidgets.clean(r);
      if (d.style === 'track') {
        el.innerHTML = `<span class="lchart-icon">${Icons.svg('timing', { size: 34, stroke: 1.4 })}<small>Track map</small></span>`;
        return;
      }
      try {
        el.innerHTML = `<div class="lchart-stage">${ChartWidgets.sample(d, 640, 360)}</div>`;
        const stage = el.firstChild,
          fit = () => stage.isConnected && (stage.style.transform = `scale(${(el.clientWidth || 640) / 640})`);
        fit();
        if (chartListObserver) {
          fits.set(el, fit);
          chartListObserver.observe(el);
        }
      } catch {
        el.innerHTML = '<span class="muted">No preview</span>';
      }
    });
  box.onclick = async (ev: MouseEvent) => {
    const b = (ev.target as HTMLElement).closest('button');
    if (!b) return;
    try {
      if (b.id === 'chart-new') {
        chartEd = { id: null, draft: ChartWidgets.clean(), dirty: true };
        return renderChartForm(box);
      }
      const r = designs.find(r => r.id === (b.dataset.chartEdit || b.dataset.chartCopy || b.dataset.chartDelete));
      if (!r) return;
      if (b.dataset.chartEdit) {
        chartEd = { id: r.id, draft: ChartWidgets.clean(r), dirty: false };
        return renderChartForm(box);
      }
      if (b.dataset.chartCopy) await api.add('chartdesigns', { ...ChartWidgets.clean(r), name: r.name + ' (copy)' });
      if (b.dataset.chartDelete) {
        if (
          !(await Dialog.confirm(`Delete chart "${r.name}"? Widgets using it will ask for another design. This cannot be undone.`, {
            ok: 'Delete',
            danger: true
          }))
        )
          return;
        await api.remove('chartdesigns', r.id);
        await refreshRaceCharts();
        if (chartEd || box.isConnected === false) return; // (the list was left while the question was open)
      }
      return renderChartEditor(box);
    } catch (e: unknown) {
      box.querySelector('#chart-list-message').textContent = 'Could not save: ' + (e as Error).message;
    }
  };
}
function renderChartForm(box: HTMLElement) {
  box.onclick = null;
  const ed = chartEd,
    d = ed.draft,
    sampleCars = ChartWidgets.sampleState().eng.cars;
  const options = (key: string, list: (string | number)[][]) =>
    list
      .map(
        ([v, label]: (string | number)[]) => `<option value="${v}"${String(d[key]) === String(v) ? ' selected' : ''}>${esc(label)}</option>`
      )
      .join('');
  const select = (key: string, label: string, list: (string | number)[][]) =>
    `<label class="field">${label}<select data-chart-field="${key}">${options(key, list)}</select></label>`;
  const number = (key: string, label: string, min: number, max: number, step = 1) =>
    `<label class="field">${label}<input type="number" data-chart-field="${key}" min="${min}" max="${max}" step="${step}" value="${d[key]}"></label>`;
  const toggle = (key: string, label: string) =>
    `<label class="chart-switch">${label}<input type="checkbox" data-chart-field="${key}"${d[key] ? ' checked' : ''}></label>`;
  const folder = (name: string, content: string, open = false) =>
    `<details${open ? ' open' : ''}><summary>${name}</summary><div class="chart-fields">${content}</div></details>`;
  // (2.4.0) the Pit Board on top: back to the charts, the name and the note, the saved state and Save; the kinds of chart as one quiet choice below
  box.innerHTML = `<div class="chart-editor">${pitBoard({
    back: 'Chart designs',
    backId: 'chart-back',
    eyebrow: ed.id ? 'Chart design' : 'New chart design',
    name: `<input type="text" class="pb-name" data-chart-field="name" maxlength="100" value="${esc(d.name)}" aria-label="Design name">`,
    note: `<input type="text" class="pb-note" data-chart-field="note" maxlength="500" value="${esc(d.note)}" placeholder="Click to add a note" aria-label="Note">`,
    msgId: 'chart-save-message',
    saveId: 'chart-save',
    save: 'Save chart',
    tools:
      pbGroup(
        'Kind',
        `<span class="seg chart-style-choices" role="group" aria-label="Kind of chart">${ChartWidgets.STYLES.map(([v, label]) => `<button type="button" class="btn${v === d.style ? ' on' : ''}" data-chart-style="${v}" aria-pressed="${v === d.style}">${label}</button>`).join('')}</span>`
      ) +
      `<div class="pb-grp end"><label class="pb-tool pb-toggle" title="See how the chart looks in a narrow widget"><input type="checkbox" id="chart-narrow"${ed.narrow ? ' checked' : ''}>${pbIcon('screen')}<span>Narrow widget</span></label></div>`
  })}<div class="chart-editor-grid"><div><div class="chart-preview-head"><span id="chart-preview-description">Sample race · ${sampleCars.length} available lanes · ${Math.max(0, ...sampleCars.map((c: { laps: unknown[] }) => c.laps.length))} completed laps per lane</span>${typeof WidgetThemes !== 'undefined' ? `<label>Widget theme<select id="chart-preview-theme">${WidgetThemes.THEMES.map(([k, t]) => `<option value="${esc(k)}"${k === (ed.previewTheme || '') ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : ''}</div><div class="chart-preview-frame"><div id="chart-preview" class="chart-preview${ed.narrow ? ' narrow' : ''}"></div></div><div class="chart-words"><b>IN PLAIN WORDS</b><p id="chart-words"></p></div></div><aside class="chart-settings">${folder(
    'Compare',
    `<div id="chart-metric">${select('metric', 'Value', ChartWidgets.METRICS)}</div>` +
      toggle('virtual', 'Include virtual rivals') +
      select('drivers', 'Drivers', [
        ['all', 'All active lanes'],
        ['selected', 'Selected lanes'],
        ['one', 'One lane']
      ]) +
      `<div id="chart-lanes" class="chart-lanes">${Array.from({ length: Cars.MAX_CARS }, (_, i) => `<label><input type="checkbox" data-chart-lane="${i}"${d.lanes.includes(i) ? ' checked' : ''}>Lane ${i + 1}</label>`).join('')}</div><div id="chart-one">${select(
        'lane',
        'Lane',
        Array.from({ length: Cars.MAX_CARS }, (_, i) => [i, 'Lane ' + (i + 1)])
      )}</div><div id="chart-aggregate">${select('aggregate', 'Calculate using', [
        ['all', 'All eligible laps so far'],
        ['rolling', 'Recent eligible laps']
      ])}<div id="chart-window">${number('window', 'Recent eligible laps', 2, 100)}</div></div>`,
    true
  )}${folder(
    'Style Settings',
    `<div id="chart-track-options">${select('trackDrawing', 'Appearance', [
      ['oval', 'Original · Coloured Lanes'],
      ['design', 'Circuit Artwork']
    ])}<label class="field" id="chart-track-preview-field">Preview track<select id="chart-track-preview">${chartPreviewTracks.length ? chartPreviewTracks.map((t, _i) => `<option value="${esc(t.id)}"${(ed.previewTrack || chartPreviewTracks[0]?.id) === t.id ? ' selected' : ''}>${esc(t.name)}</option>`).join('') : '<option value="">No imported tracks yet</option>'}</select></label><p class="muted">Both appearances follow the imported layout of the track selected in Race Setup, including its sensor position, direction and movement profile. Coloured Lanes keeps the original simple look; Circuit Artwork adds the road pieces and markings. Import and confirm the layout in Database → Tracks → Track design. Without a usable layout, both use the original oval and its direction below. The preview track is only for this editor. Each widget can override the appearance in Layout Editor.</p>${select(
      'direction',
      'Fallback oval direction',
      [
        ['cw', 'Clockwise'],
        ['ccw', 'Counterclockwise']
      ]
    )}${select('pace', 'Estimate lap progress using', [
      ['median', 'Median of last 5 eligible laps'],
      ['average', 'Average of last 5 eligible laps'],
      ['last', 'Last eligible lap'],
      ['track', 'Track target lap time'],
      ['profile', 'Imported tuning profile (estimated lap time)']
    ])}${select('motion', 'Movement', [
      ['10', 'Balanced · up to 10 updates / second'],
      ['4', 'Economy · up to 4 updates / second'],
      ['0', 'Crossings only']
    ])}<p class="muted">The imported tuning profile controls acceleration, braking and cornering in both appearances. Choose Imported tuning profile to also use its calculated lap duration, even before a timed lap exists; other choices scale that movement to your selected lap benchmark. Virtual rivals keep their replay duration. Estimated position only. Cars wait near the line when overdue. Pauses freeze movement; pits and finishes stop it. Virtual rivals use their replay timing. Reduced-motion preferences use crossings only. Editor previews are static.</p></div><div id="chart-box-options">${select(
      'whisker',
      'Whiskers',
      [
        ['range', 'Fastest to slowest eligible lap'],
        ['iqr', '1.5 × IQR · show outliers']
      ]
    )}<p class="muted">The box contains the middle 50% of laps. The line is the median. Outliers remain valid samples.</p></div><div id="chart-hist-options">${select(
      'bin',
      'Lap-time bucket width',
      [
        ['0.1', '0.10 seconds'],
        ['0.2', '0.20 seconds'],
        ['0.5', '0.50 seconds']
      ]
    )}${select('frequency', 'Bar height', [
      ['count', 'Number of laps'],
      ['percent', 'Percentage of eligible laps']
    ])}<p class="muted">All drivers share the same bins and scale. Very wide time ranges automatically widen bins to keep the chart readable.</p></div><div id="chart-heat-options">${select(
      'heatReference',
      'Compare each lap with',
      [
        ['track', 'Track target lap time'],
        ['median', 'Each driver’s median in shown history']
      ]
    )}${toggle('labels', 'Show lap times in cells')}<p class="muted">Blue is faster; amber is slower. Missing or excluded laps keep their column. Narrow widgets show fewer recent columns.</p></div><div id="chart-position-options"><p class="muted">Recorded crossing order on the common race clock, with first place at the top. This is lap-count progress, not final classification: penalties, review changes, sectors and comparison-only rivals are excluded. For practice and qualifying, use Lap Trend to compare performance.</p></div>`,
    true
  )}${folder(
    'History',
    select('history', 'Show', [
      ['10', 'Last 10 laps'],
      ['20', 'Last 20 laps'],
      ['50', 'Last 50 laps'],
      ['100', 'Last 100 laps'],
      ['all', 'Whole race']
    ]) + '<p class="muted" id="chart-history-note"></p>',
    true
  )}${folder(
    'Reference',
    select('reference', 'Reference line', [
      ['track', 'Race track target lap time'],
      ['record', 'Track record'],
      ['personal', 'Each driver’s personal best'],
      ['manual', 'Manual target'],
      ['none', 'None']
    ]) +
      `<div id="chart-manual">${number('manual', 'Manual target (seconds)', 0.001, 3600, 0.001)}</div><p class="muted">Uses the track and drivers of the race. Missing references stay unavailable; no time is guessed. Negative delta means faster.</p>`
  )}${folder('Which Laps Count', toggle('pits', 'Include pit laps') + toggle('excluded', 'Mark excluded laps') + '<p class="muted">Invalid, removed, red-flag and interrupted laps never affect chart statistics. Markers show gaps in the history.</p>')}${folder(
    'Appearance',
    toggle('legend', 'Driver legend') +
      `<div id="chart-lines">${toggle('points', 'Point markers')}${toggle('patterns', 'Different line patterns')}${number('thickness', 'Line thickness (px)', 1, 5, 0.5)}</div>` +
      select('scale', 'Time axis', [
        ['auto', 'Automatic range'],
        ['fixed', 'Fixed range']
      ]) +
      `<div id="chart-limits" class="formgrid">${number('min', 'Minimum (seconds)', -3600, 3600, 0.1)}${number('max', 'Maximum (seconds)', -3600, 3600, 0.1)}</div><p class="muted">Lane colours follow the layout. Comparison bars always start at zero.</p>`
  )}</aside></div></div>`;
  const preview = box.querySelector('#chart-preview'),
    message = box.querySelector('#chart-save-message');
  const paint = () => {
    if (!preview.isConnected) return;
    preview.style.height = (({ hist: 660, box: 480, heat: 480, track: 500 } as Record<string, number>)[ed.draft.style] || 340) + 'px';
    const track = ed.draft.style === 'track' ? chartPreviewTracks.find(t => t.id === (ed.previewTrack || chartPreviewTracks[0]?.id)) : null;
    const sample = ChartWidgets.sampleState();
    if (track) {
      sample.track = track;
      sample.eng = { ...sample.eng, cars: sample.eng.cars.filter((c: { lane: number }) => c.lane < Number(track.lanes)), rivals: [] };
    }
    box.querySelector('#chart-preview-description').textContent =
      `Sample race · ${sample.eng.cars.length} preview lanes · ${Math.max(0, ...sample.eng.cars.map((c: { laps: unknown[] }) => c.laps.length))} completed laps per lane`;
    // (2026-12) the look of a widget theme, as a placed chart has it: the preview is the widget (a preview only, nothing is saved)
    const theme = typeof WidgetThemes !== 'undefined' ? WidgetThemes.clean(ed.previewTheme) || '' : '';
    const cw = { type: 'racechart', options: {}, lane: null } as unknown as SF.Widget,
      TL = { widgetTheme: theme, laneColors: Widgets.LANES } as unknown as SF.WidgetLayout;
    preview.className =
      'chart-preview' + (ed.narrow ? ' narrow' : '') + (theme ? ' lw live chart-widget chart-themed' + WidgetThemes.classOf(cw, TL) : '');
    if (typeof WidgetThemes !== 'undefined') WidgetThemes.apply(preview, cw, TL);
    const frame = preview.closest('.chart-preview-frame') as HTMLElement | null;
    if (frame) frame.style.background = (theme && WidgetThemes.TOKENS[theme]?.page) || '';
    preview.innerHTML = ChartWidgets.html(ChartWidgets.model(ed.draft, sample), preview.clientWidth - 24, preview.clientHeight - 24);
  };
  const refresh = () => {
    const q = (id: string) => box.querySelector('#chart-' + id),
      style = ed.draft.style,
      bars = style === 'bars',
      extra = ['track', 'box', 'hist', 'position', 'heat'].includes(style);
    for (const k of ['track', 'box', 'hist', 'position', 'heat']) q(k + '-options').hidden = style !== k;
    q('metric').hidden = extra;
    q('track-preview-field').hidden = false;
    box.querySelector('[data-chart-field="direction"]').closest('label').hidden = false;
    q('track-options').closest('details').hidden = !extra;
    box.querySelector('[data-chart-field="points"]').closest('label').hidden = style === 'position';
    box.querySelector('[data-chart-field="excluded"]').closest('label').hidden = !['trend', 'delta', 'heat'].includes(style);
    box.querySelector('[data-chart-field="reference"]').closest('details').hidden = extra;
    box.querySelector('[data-chart-field="pits"]').closest('details').hidden = style === 'position';
    q('lanes').hidden = ed.draft.drivers !== 'selected';
    q('one').hidden = ed.draft.drivers !== 'one';
    q('aggregate').hidden = extra || !['average', 'median'].includes(ed.draft.metric);
    q('window').hidden = ed.draft.aggregate !== 'rolling';
    q('manual').hidden = ed.draft.reference !== 'manual';
    q('limits').hidden = extra || bars || ed.draft.scale !== 'fixed';
    q('lines').hidden = bars || (extra && style !== 'position');
    box.querySelector('[data-chart-field="history"]').disabled = bars || style === 'track';
    box.querySelector('[data-chart-field="scale"]').closest('label').hidden = extra;
    box.querySelector('[data-chart-field="scale"]').disabled = bars || extra;
    const ref = box.querySelector('[data-chart-field="reference"]');
    ref.querySelector('[value="none"]').disabled = ed.draft.style === 'delta';
    ref.value = ed.draft.reference;
    q('history-note').textContent =
      style === 'track'
        ? 'The tracker uses the latest eligible pace samples.'
        : style === 'position'
          ? 'History shows recent confirmed crossings across all selected drivers (the lap limit × driver count).'
          : bars
            ? 'Each bar is the latest eligible value. Average and median use the chosen calculation window.'
            : 'Drivers align by completed lap number, not by arrival time.';
    q('words').textContent =
      `Compare ${ed.draft.drivers === 'one' ? 'lane ' + (Number(ed.draft.lane) + 1) : ed.draft.drivers === 'selected' ? 'selected lanes' : 'all active lanes'} using ${extra ? ChartWidgets.STYLES.find(x => x[0] === style)![1].toLowerCase() : ChartWidgets.METRICS.find(x => x[0] === ed.draft.metric)![1].toLowerCase()}. ${ed.draft.pits ? 'Include' : 'Exclude'} pit laps. Invalid laps never count. This display does not change any race calculations.`;
    if (style === 'position')
      q('words').textContent =
        'Compare recorded crossing order on the race clock. Every counted crossing contributes to progress, including laps excluded from best-lap records. This is not the penalty-adjusted result.';
    paint();
  };
  box.oninput = (ev: Event) => {
    const t = ev.target as SF.FormControl,
      k = t.dataset.chartField;
    if (t.id === 'chart-track-preview') {
      ed.previewTrack = t.value;
      paint();
      return;
    }
    if (t.id === 'chart-preview-theme') {
      ed.previewTheme = t.value;
      paint();
      return;
    }
    if (t.id === 'chart-narrow') {
      ed.narrow = (t as HTMLInputElement).checked;
      preview.classList.toggle('narrow', ed.narrow);
      paint();
      return;
    }
    if (t.dataset.chartLane !== undefined) {
      const i = +t.dataset.chartLane;
      ed.draft.lanes = (t as HTMLInputElement).checked
        ? [...new Set([...ed.draft.lanes, i])]
        : ed.draft.lanes.filter((n: number) => n !== i);
    } else if (k)
      ed.draft[k] =
        t.type === 'checkbox' ? (t as HTMLInputElement).checked : t.type === 'number' || k === 'lane' ? Number(t.value) : t.value;
    else return;
    ed.dirty = true;
    message.textContent = 'Unsaved changes';
    refresh();
  };
  box.onclick = (ev: MouseEvent) => {
    const b = (ev.target as HTMLElement).closest('[data-chart-style]');
    if (!b) return;
    ed.draft.style = b.dataset.chartStyle;
    if (ed.draft.style === 'delta' && ed.draft.reference === 'none') ed.draft.reference = 'track';
    if (ed.draft.style === 'delta') {
      ed.draft.min = -1;
      ed.draft.max = 1;
    } else {
      ed.draft.min = 9;
      ed.draft.max = 12;
    }
    ed.dirty = true;
    renderChartForm(box);
  };
  pbWatch(box, () => ed.dirty);
  box.querySelector('#chart-back').onclick = async () => {
    if (
      ed.dirty &&
      !(await Dialog.confirm('Discard unsaved changes to this chart?', { ok: 'Discard changes', cancel: 'Keep editing', danger: true }))
    )
      return;
    if (chartEd !== ed) return; // (the chart was left while the question was open)
    if (ed.observer) ed.observer.disconnect();
    chartEd = null;
    box.oninput = null;
    renderChartEditor(box);
  };
  box.querySelector('#chart-save').onclick = async () => {
    if (!ed.draft.name.trim()) {
      message.textContent = 'Enter a design name.';
      return;
    }
    const invalid = [...box.querySelectorAll('input[type="number"]')].find(
      input => input.getClientRects().length && !input.checkValidity()
    );
    if (invalid) {
      invalid.reportValidity();
      message.textContent = 'Check the highlighted number before saving.';
      return;
    }
    if (['trend', 'delta'].includes(ed.draft.style) && ed.draft.scale === 'fixed' && !(ed.draft.max > ed.draft.min)) {
      message.textContent = 'Maximum must be greater than minimum.';
      return;
    }
    const data = ChartWidgets.clean(ed.draft),
      token = JSON.stringify(ed.draft),
      button = box.querySelector('#chart-save');
    button.disabled = true;
    try {
      if (ed.id) await api.update('chartdesigns', ed.id, data);
      else ed.id = (await api.add('chartdesigns', data)).id;
      ed.dirty = JSON.stringify(ed.draft) !== token;
      await refreshRaceCharts();
      message.textContent = ed.dirty ? 'New changes still need saving.' : 'Saved. Every widget using this design is updated.';
    } catch (e: unknown) {
      message.textContent = 'Could not save: ' + (e as Error).message;
    } finally {
      button.disabled = false;
    }
  };
  refresh();
  // Observe size only; defer writes to avoid resize loops in embedded previews.
  if (ed.observer) ed.observer.disconnect();
  let pending = false,
    last = '';
  ed.observer = new ResizeObserver(() => {
    const size = preview.clientWidth + ':' + preview.clientHeight;
    if (size === last || pending) return;
    last = size;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      paint();
    });
  });
  ed.observer.observe(preview);
}
