let multiEditor: SF.MultiClassEditor | null = null;
async function renderMultiClass(box: HTMLElement) {
  manager = null;
  const [profiles, defs, setups, cars, allDrivers] = await Promise.all(
    ['multiclasssystems', 'raceclasses', 'racesetups', 'slotcars', 'drivers'].map(e => api.list(e as SF.Entity))
  );
  const drivers = allDrivers.filter(d => d.driverType !== 'virtual');
  const M = MultiClass,
    icon = (n: string) => Icons.svg(n, { size: 18 });
  async function removeClass(id: string) {
    const c = (multiEditor?.defs || defs).find((c: SF.MultiClassDef) => c.id === id);
    if (!c) return false;
    if (c.fresh) return Dialog.confirm(`Remove the unsaved class "${c.name}"?`, { ok: 'Remove', danger: true });
    const [cars, drivers, teams, systems] = await Promise.all(
      ['slotcars', 'drivers', 'teams', 'multiclasssystems'].map(e => api.list(e as SF.Entity))
    );
    const count = (rows: SF.RecordBase[]) => rows.filter(r => r.raceClass === id).length;
    const linked = systems.filter(
      (p: SF.MultiClassSystem) =>
        (p.classes || []).some((c: { id: string }) => c.id === id) ||
        (p.driverClasses || []).some((a: { classId: string }) => a.classId === id)
    );
    if (
      !(await Dialog.confirm(
        `Delete Race Class "${c.name}" from the database?\n\nThis clears the label from ${count(cars)} slotcars, ${count(drivers)} driver defaults and ${count(teams)} team defaults. It removes the class and its driver assignments from ${linked.length} Multi-Class systems.\n\nAffected systems may need new classes and driver assignments before another race can start. Recorded results and events already started keep their saved classes.\n\nDeletion is immediate and cannot be undone by leaving this editor.`,
        { ok: 'Delete class', danger: true }
      ))
    )
      return false;
    await api.remove('raceclasses', id);
    return true;
  }
  const deleteButton = (c: SF.MultiClassDef) =>
    `<button class="btn danger mc-remove-class" type="button" data-mc-class-delete="${esc(c.id)}" aria-label="Delete Race Class ${esc(c.name)}">Delete class</button>`;
  if (!multiEditor) {
    // (2.4.0) cards, as on the other system pages; the words about it are in the note above (editor.js, SETUP_NOTES)
    box.innerHTML = `<div class="row"><button type="button" class="btn primary" id="mc-new"${profiles.length ? '' : ' hidden'}>＋ New multi-class system</button></div>${
      profiles.length
        ? `<div class="rscards syscards">${profiles
            .map((p: SF.MultiClassSystem) =>
              sysCardHtml({
                look: 'mc',
                icon: 'layers',
                eyebrow: 'Multi-class system',
                name: p.name,
                facts: [
                  [
                    'Classes',
                    (p.classes || []).map((c: { id: string }) => defs.find(d => d.id === c.id)?.name || 'Missing class').join(', ') ||
                      'None yet'
                  ],
                  ['Heats', p.heats === 'separate' ? 'Separate classes' : 'Mixed classes'],
                  ['Drivers', String((p.driverClasses || []).length)]
                ],
                used: setups.filter(r => r && r.multiClass === p.id).map(r => r.name),
                actions: `<button class="btn" data-mc-edit="${esc(p.id)}">Edit</button><button class="btn" data-mc-copy="${esc(p.id)}">Duplicate</button><button class="btn danger" data-mc-delete="${esc(p.id)}">Delete</button>`
              })
            )
            .join('')}</div>`
        : typeof EmptyCard !== 'undefined'
          ? EmptyCard.html('multiclass', { proxy: 'mc-new' })
          : '<p class="muted">No multi-class systems yet.</p>'
    }`;
    box.innerHTML += `<details class="mc-info"><summary>Race Class labels · ${defs.length}</summary><p class="muted">All database labels, including labels no longer used by a car. Deleting a label also removes its current assignments; saved race results keep their classes.</p>${defs.map(c => `<div class="mc-label-row"><span><b>${esc(c.name)}</b> · ${cars.filter(car => car.raceClass === c.id).length} slotcars</span>${deleteButton(c)}</div>`).join('') || '<p>No Race Class labels yet. Create them in Database → Slotcars.</p>'}</details>`;
    box.oninput = box.onchange = null;
    box.onclick = async e => {
      const b = (e.target as Element).closest('button');
      if (!b) return;
      try {
        if (b.dataset.mcClassDelete) {
          b.disabled = true;
          try {
            if (await removeClass(b.dataset.mcClassDelete)) return renderMultiClass(box);
          } finally {
            b.disabled = false;
          }
          return;
        }
        if (b.id === 'mc-new') {
          multiEditor = { draft: M.clean({ assignment: 'roster' }), defs: structuredClone(defs), dirty: false };
          return renderMultiClass(box);
        }
        const p = profiles.find(x => x.id === (b.dataset.mcEdit || b.dataset.mcCopy || b.dataset.mcDelete));
        if (!p) return;
        if (b.dataset.mcEdit) {
          multiEditor = { id: p.id, draft: M.clean(p), defs: structuredClone(defs), dirty: false };
          return renderMultiClass(box);
        }
        if (b.dataset.mcCopy) {
          await api.add('multiclasssystems', { ...M.clean(p), name: p.name + ' (copy)' });
          return renderMultiClass(box);
        }
        if (
          b.dataset.mcDelete &&
          (await Dialog.confirm('Delete this system? Race setups using it will need a replacement before starting.', {
            ok: 'Delete',
            danger: true
          }))
        ) {
          await api.remove('multiclasssystems', p.id);
          return renderMultiClass(box);
        }
      } catch (x: unknown) {
        Dialog.alert('Could not save: ' + (x as Error).message);
      }
    };
    return;
  }
  multiEditor.defs = defs
    .map(c => multiEditor!.defs.find(old => old.id === c.id && old.changed) || c)
    .concat(multiEditor.defs.filter(c => c.fresh));
  const ed = multiEditor,
    d = ed.draft,
    q = (s: string) => box.querySelector(s),
    options = (pairs: string[][], v: unknown) =>
      pairs.map(([id, name]) => `<option value="${esc(id)}"${id === v ? ' selected' : ''}>${esc(name)}</option>`).join('');
  const select = (key: string, label: string, pairs: string[][]) =>
    `<label class="field">${label}<select data-mc="${key}">${options(pairs, d[key])}</select></label>`;
  const sections = [
    {
      id: 'classes',
      title: 'Classes',
      ask: 'Who competes in each category?',
      icon: 'layers',
      open: true,
      body: `<p class="muted">Choose which Race Class labels from your slotcars compete in this event. Colours and icons are shared; completed races keep their original definitions.</p><div id="mc-classes"></div><button class="btn" type="button" id="mc-cars">Manage Race Class labels in Slotcars</button>${d.assignment !== 'roster' ? '<button class="btn" type="button" id="mc-add">Create a class (legacy)</button>' : ''}`
    },
    {
      id: 'assignments',
      title: 'Defaults',
      ask: 'The class a driver starts in (optional)',
      icon: 'driver',
      open: true,
      body:
        (d.assignment !== 'roster'
          ? `<div class="mc-info">This existing system uses ${esc(d.assignment)} defaults. Its behavior is preserved until you switch. <button type="button" class="btn" id="mc-use-roster">Use driver assignments and matching cars</button></div>`
          : '') +
        `<div class="mc-info">The class of every entry is chosen on Home, on its car's line, for each race (and kept with the race setup). Here you can give drivers the class they start in; Home's <b>Copy these classes to the Multi-Class System</b> fills it from a race. On Home, a driver can only choose slotcars carrying the label of their class.</div><div id="mc-drivers"></div><div class="mc-info"><p>For teams or endurance swaps, assign every driver sharing the car to the same class. Assignments lock for the event and survive heats and driver swaps.</p></div>`
    },
    {
      id: 'heats',
      title: 'Heats',
      ask: 'Should classes share the track?',
      icon: 'rotation',
      body:
        select('heats', 'Classes race', [
          ['mixed', 'Together in mixed heats'],
          ['separate', 'In separate class heats']
        ]) +
        `<p class="muted">Separate heats split the existing heat plan by class and preserve each entry’s car. They can use more heats with empty places. Overall A/B finals require mixed heats; separate-class finals are not generated. Every race still uses one shared clock and its existing finish rule.</p>`
    },
    // (race systems rework, BC4, option A) the class sets a cap: top speed, brake and pit-lane speed on oXigen, a speed value on Carrera
    {
      id: 'track',
      title: 'On the track',
      ask: 'How fast each class may go',
      icon: 'speed',
      body: `<div id="mc-caps"></div><div class="mc-info">The class cap is one more source of car control (oXigen): the lowest of class, damage, weather and BoP wins, and BoP balances the cars within a class. On Carrera the speed value and the brake are programmed at the start (Race Control before the start: Program the classes). Empty: no cap.</div>`
    },
    {
      id: 'points',
      title: 'Points',
      ask: 'Which competitions award points?',
      icon: 'championship',
      body:
        select('pointsMode', 'Award points for', [
          ['both', 'Overall and class — separate scores'],
          ['class', 'Class standings only'],
          ['overall', 'Overall standings only']
        ]) +
        `<div class="mc-info">Class points are recalculated from class positions. A driver can earn 15 overall points and 25 class points; these are never added together. Empty class tables inherit the existing heat or championship table.<p>Fastest-lap bonuses, ties, guests, dropped results and team scoring follow the existing competition rules within each class.</p></div><div id="mc-points"></div>`
    },
    {
      id: 'display',
      title: 'Displays & audio',
      ask: 'How should spectators follow the classes?',
      icon: 'screen',
      body:
        select('display', 'Default classification view', [
          ['grouped', 'Grouped by class'],
          ['overall', 'Overall with class badges']
        ]) +
        `<label class="inline"><input type="checkbox" data-mc="announcements"${d.announcements ? ' checked' : ''}> Enable class leader and winner announcements</label><p class="muted">Choose Overall, One class or Grouped by class in the Leaderboard Editor. Add Class, Class position, Class gap, Class points and Class best lap cells. Results retain the overall Victory Spotlight and add class winners. Audio Set call settings still apply.</p><div class="mc-info">Virtual rivals remain comparisons in a multi-class event. They do not receive official class positions or points.</div>`
    }
  ];
  box.innerHTML = RailForm.shell({
    page: true,
    cls: 'setupform ss-mc',
    formId: 'mc-form',
    eyebrow: 'Multi-Class System',
    tile: icon('layers'),
    name: `<input class="rsname" aria-label="System name" data-mc="name" value="${esc(d.name)}" maxlength="100">`,
    sections,
    icon,
    navLabel: 'Multi-Class settings',
    used: setups.filter(s => ed.id && s.multiClass === ed.id).map(s => s.name),
    usedNone: 'Select this system under Race Setup › Rules and Systems',
    say: '<div class="rssaytext"><span class="rseye">IN PLAIN WORDS</span><p id="mc-plain"></p></div>',
    foot: '<p class="error" id="mc-error" role="alert"></p><button class="btn" type="button" id="mc-back">Back to systems</button><button class="btn primary" id="mc-save" type="submit">Save system</button>'
  });
  function rows() {
    q('#mc-classes').innerHTML =
      ed.defs
        .map(
          c =>
            `<div class="mc-class-edit" style="--mc:${/^#[0-9a-f]{6}$/i.test(c.color!) ? c.color : '#63b9db'}"><input type="checkbox" aria-label="Include ${esc(c.name)}" data-include="${esc(c.id)}"${d.classes.some(x => x.id === c.id) ? ' checked' : ''}>${d.assignment !== 'roster' ? `<input aria-label="Class name" data-class="${esc(c.id)}" data-field="name" value="${esc(c.name)}" maxlength="60">` : `<div><b>${esc(c.name)}</b><small class="muted">${cars.filter(car => car.raceClass === c.id).length} slotcar${cars.filter(car => car.raceClass === c.id).length === 1 ? '' : 's'}</small></div>`}<input type="color" aria-label="Class colour" data-class="${esc(c.id)}" data-field="color" value="${esc(c.color || '#63b9db')}"><select aria-label="Class icon" data-class="${esc(c.id)}" data-field="icon">${options(
              [
                ['car', 'Car'],
                ['driver', 'Driver'],
                ['layers', 'Team'],
                ['none', 'No icon'],
                ['racesetups', 'Flag']
              ],
              c.icon || 'car'
            )}</select>${deleteButton(c)}</div>`
        )
        .join('') ||
      '<p>No slotcars have a Race Class yet. Open Database → Slotcars, edit a car and choose or create its Race Class in Basics. Save the car, then return here.</p>';
    driverRows();
    capRows();
    q('#mc-points').innerHTML = d.classes
      .map(
        c =>
          `<label class="field">${esc(ed.defs.find(x => x.id === c.id)?.name || 'Missing class')} · points from 1st place<input data-points="${esc(c.id)}" value="${c.points.join(', ')}" placeholder="Use existing points table"><small>Comma-separated points, e.g. 25, 18, 15, 12</small></label>`
      )
      .join('');
  }
  // (BC4) the caps of each class: top speed, brake, pit lane (%) and the Carrera speed value (0-15); the placeholders suggest by the name
  function capRows() {
    const box2 = q('#mc-caps');
    if (!box2) return;
    const cell = (c: Record<string, unknown>, k: string, ph: unknown, max: number) =>
      `<td class="n"><input type="number" min="0" max="${max}" step="1" data-cap="${esc(String(c.id))}:${k}" value="${c[k] === undefined || c[k] === null ? '' : esc(String(c[k]))}" placeholder="${ph === undefined || ph === null ? '–' : esc(String(ph))}" aria-label="${esc(k)}"></td>`;
    box2.innerHTML = d.classes.length
      ? `<table class="rt mc-caps"><thead><tr><th>Class</th><th class="n">Top speed %</th><th class="n">Brake %</th><th class="n">Pit lane %</th><th class="n">Carrera speed</th></tr></thead><tbody>${d.classes
          .map(c0 => {
            const c = c0 as unknown as Record<string, unknown>,
              def = ed.defs.find(x => x.id === c.id),
              sug = M.suggestCaps(def?.name) || { speed: 100, brake: 100, pit: 100, cu: '' };
            return `<tr><td><span class="mc-dot" style="background:${esc(def?.color || '#63b9db')}"></span><b>${esc(def?.name || 'Missing class')}</b></td>${cell(c, 'speed', sug.speed, 100)}${cell(c, 'brake', sug.brake, 100)}${cell(c, 'pit', sug.pit, 100)}${cell(c, 'cu', sug.cu, 15)}</tr>`;
          })
          .join('')}</tbody></table>`
      : '<p class="muted">Include a class first.</p>';
  }
  function driverRows() {
    q('#mc-drivers').innerHTML =
      d.assignment === 'roster'
        ? drivers
            .map(
              driver =>
                `<label class="field mc-driver-row"><span>${esc(driver.name || 'Unnamed driver')}</span><select data-driver-class="${esc(driver.id)}" aria-label="Race Class for ${esc(driver.name)}"><option value="">No default class</option>${options(
                  d.classes.map(c => [c.id, ed.defs.find(x => x.id === c.id)?.name || 'Missing class']),
                  M.driverClass(d, driver.id)
                )}</select></label>`
            )
            .join('') || '<p>Add drivers in Database → Drivers first.</p>'
        : '<p>Switch above to assign drivers and restrict their car choices.</p>';
  }
  function refresh() {
    const errors = [];
    if (!d.name.trim()) errors.push('Give the system a name.');
    if (d.classes.length > 24) errors.push('Choose at most 24 classes per system.');
    if (!d.classes.length) errors.push('Select at least one class.');
    if (d.assignment === 'roster') {
      if (d.classes.some(c => !cars.some(car => car.raceClass === c.id))) errors.push('Every selected class needs a labelled slotcar.');
      // (2.4.0: the class of every entry is chosen on Home for the race; the driver defaults here are optional)
    }
    if (d.classes.some(c => !ed.defs.find(x => x.id === c.id)?.name!.trim())) errors.push('Each included class needs a name.');
    const names = d.classes.map(c =>
      ed.defs
        .find(x => x.id === c.id)
        ?.name!.trim()
        .toLowerCase()
    );
    if (new Set(names).size !== names.length) errors.push('Use distinct class names.');
    ed.badPoints = !!box.querySelector('#mc-points [data-invalid="yes"]'); // (2.4.0 review) from the fields there are now: a field drawn again or gone no longer blocks Save
    if (ed.badPoints) errors.push('Points must be comma-separated numbers from 0 to 1000.');
    q('#mc-error').textContent = errors.join(' ');
    q('#mc-save').disabled = !!errors.length || !!ed.saving;
    q('#rsready').classList.toggle('ok', !!ed.id && !ed.dirty && !ed.saving);
    q('#rsready').textContent = ed.saving ? 'Saving…' : ed.dirty ? 'Unsaved changes' : ed.id ? 'Saved' : 'Not saved yet';
    q('#rspills').innerHTML =
      `<span class="rspill">${d.classes.length} classes</span><span class="rspill">${d.heats === 'mixed' ? 'Mixed heats' : 'Separate heats'}</span>`;
    q('#mc-plain').textContent =
      `Race ${d.classes.map(c => ed.defs.find(x => x.id === c.id)?.name || 'Unnamed').join(', ') || 'your selected classes'} with ${d.heats === 'mixed' ? 'everyone sharing the track' : 'separate heats for each class'}. Award ${d.pointsMode === 'both' ? 'overall and class points separately' : d.pointsMode + ' points'}.`;
    RailForm.sync(
      (id: string) => box.querySelector('#' + id),
      {
        classes: { rail: d.classes.length + ' classes', state: d.classes.length ? 'ok' : 'todo' },
        assignments: {
          rail:
            d.assignment === 'roster'
              ? d.driverClasses.filter(a => d.classes.some(c => c.id === a.classId)).length + ' drivers'
              : 'Legacy ' + d.assignment,
          state: d.assignment !== 'roster' || d.driverClasses.length ? 'ok' : 'todo'
        },
        heats: { rail: d.heats === 'mixed' ? 'Mixed classes' : 'Separate classes', state: 'ok' },
        track: {
          rail: d.classes.some(c => Object.keys(M.capsOf(c)).length) ? 'Class caps' : 'No caps',
          state: 'ok'
        },
        points: { rail: d.pointsMode === 'both' ? 'Overall + class' : d.pointsMode, state: 'ok' },
        display: { rail: d.display, state: 'ok' }
      },
      null,
      ed.rail || 'classes'
    );
  }
  rows();
  refresh();
  box.oninput = e => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t.dataset.mc) {
      d[t.dataset.mc] = t.type === 'checkbox' ? (t as HTMLInputElement).checked : t.value;
      ed.dirty = true;
      refresh();
    }
    if (t.dataset.class) {
      const c = ed.defs.find(x => x.id === t.dataset.class);
      c![t.dataset.field!] = t.value;
      c!.changed = true;
      ed.dirty = true;
      if (t.dataset.field === 'color') t.closest('.mc-class-edit').style.setProperty('--mc', t.value);
      refresh();
    }
    if (t.dataset.cap) {
      const [id, k] = t.dataset.cap.split(':'),
        c = d.classes.find(x => x.id === id) as unknown as Record<string, unknown> | undefined;
      if (c) {
        if (t.value === '') delete c[k];
        else c[k] = Number(t.value);
        ed.dirty = true;
        refresh();
      }
      return;
    }
    if (t.dataset.points) {
      const parts = t.value.split(',').filter((x: string) => x.trim());
      t.dataset.invalid = parts.some((x: string) => !Number.isFinite(Number(x)) || Number(x) < 0 || Number(x) > 1000) ? 'yes' : '';
      ed.badPoints = !!box.querySelector('[data-invalid="yes"]');
      d.classes.find(x => x.id === t.dataset.points)!.points = M.table(t.value);
      ed.dirty = true;
      refresh();
    }
  };
  box.onchange = e => {
    if ((e.target as HTMLSelectElement).dataset.driverClass) {
      const id = (e.target as HTMLSelectElement).dataset.driverClass!;
      d.driverClasses = d.driverClasses.filter(a => a.driverId !== id);
      if ((e.target as HTMLSelectElement).value) d.driverClasses.push({ driverId: id, classId: (e.target as HTMLSelectElement).value });
      ed.dirty = true;
      refresh();
      return;
    }
    if ((e.target as HTMLInputElement).dataset.include) {
      const id = (e.target as HTMLInputElement).dataset.include!;
      d.classes = d.classes.filter(c => c.id !== id);
      if ((e.target as HTMLInputElement).checked)
        d.classes.push({ id, points: [], ...(M.suggestCaps(ed.defs.find(x => x.id === id)?.name) || {}) });
      d.driverClasses = d.driverClasses.filter(a => d.classes.some(c => c.id === a.classId));
      ed.dirty = true;
      rows();
      refresh();
    }
  };
  box.onclick = async e => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    if (b.dataset.mcClassDelete) {
      b.disabled = true;
      try {
        const id = b.dataset.mcClassDelete;
        if (await removeClass(id)) {
          if (multiEditor !== ed) return; // (the editor was left while the question was open: the class is gone from the database, the list shows it)
          ed.defs = ed.defs.filter(c => c.id !== id);
          d.classes = d.classes.filter(c => c.id !== id);
          d.driverClasses = d.driverClasses.filter(a => a.classId !== id);
          ed.dirty = true;
          await renderMultiClass(box);
        }
      } catch (x: unknown) {
        Dialog.alert('Could not delete class: ' + (x as Error).message);
      } finally {
        b.disabled = false;
      }
      return;
    }
    if (b.id === 'mc-cars') {
      state.tab = 'database';
      state.sub = 'slotcars';
      render();
      return;
    }
    if (b.id === 'mc-use-roster') {
      d.assignment = 'roster';
      ed.dirty = true;
      renderMultiClass(box);
      return;
    }
    if (b.id === 'mc-add') {
      if (ed.defs.length >= 100) {
        q('#mc-error').textContent = 'The database already has 100 classes.';
        return;
      }
      const id = 'new-' + Date.now() + '-' + ed.defs.length;
      ed.defs.push({ id, name: 'New class', color: '#63b9db', icon: 'car', changed: true, fresh: true });
      d.classes.push({ id, points: [] });
      ed.dirty = true;
      rows();
      refresh();
    }
    if (b.dataset.rail) {
      ed.rail = b.dataset.rail;
      q(`[data-fg="${ed.rail}"]`).open = true;
      q(`[data-fg="${ed.rail}"]`).scrollIntoView({ block: 'nearest' });
      refresh();
    }
    if (b.id === 'mc-back') {
      if (ed.dirty && !(await Dialog.confirm('Discard unsaved Multi-Class changes?', { ok: 'Discard changes', danger: true }))) return;
      if (multiEditor !== ed) return; // (the editor was left another way while the question was open)
      multiEditor = null;
      renderMultiClass(box);
    }
  };
  q('#mc-form').onsubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (q('#mc-save').disabled) return;
    ed.saving = true;
    q('#mc-form').inert = true;
    refresh();
    try {
      for (const c of ed.defs.filter(c => c.changed)) {
        const record = { name: c.name!.trim(), color: c.color, icon: c.icon };
        if (c.fresh) {
          const saved = await api.add('raceclasses', record),
            old = c.id;
          c.id = saved.id;
          c.fresh = false;
          d.classes.forEach(k => {
            if (k.id === old) k.id = c.id;
          });
          d.driverClasses.forEach(a => {
            if (a.classId === old) a.classId = c.id; // (2.4.0 review) the driver defaults follow the class to its saved id
          });
        } else await api.update('raceclasses', c.id, record);
        c.changed = false;
      }
      const data = M.clean({ ...d, classes: d.classes.map(c => ({ ...c, ...ed.defs.find(x => x.id === c.id) })) });
      if (ed.id) await api.update('multiclasssystems', ed.id, data);
      else ed.id = (await api.add('multiclasssystems', data)).id;
      ed.draft = data;
      ed.saving = false;
      ed.dirty = false;
      renderMultiClass(box);
    } catch (x: unknown) {
      ed.saving = false;
      q('#mc-form').inert = false;
      rows();
      refresh();
      q('#mc-error').textContent = 'Could not save: ' + (x as Error).message;
    }
  };
}
