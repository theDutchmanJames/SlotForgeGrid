let resourceEditor: SF.ResourceEditorState | null = null;
const resourceLabel = (k: string) =>
  k === 'damage'
    ? 'damage repair'
    : k === 'failure'
      ? 'failure repair'
      : k === 'repair'
        ? 'Repair credits'
        : k === 'component'
          ? 'Replacement components'
          : k === 'push'
            ? 'Push charges'
            : k.startsWith('tyre:')
              ? k.slice(5) + ' tyre sets'
              : k;
// (BC10) the engine of a car on the live Resources panel: minutes at full throttle used of its life, and used up
const engineCell = (eng: SF.RaceScreenEngine, c: SF.Car) => {
  const e =
    typeof eng.resourceEngine === 'function' ? (eng.resourceEngine(c) as { used: number; life: number; worn: boolean } | null) : null;
  return e ? `<span data-res-eng="${eng.cars.indexOf(c)}">Engine<strong>${engineText(e)}</strong></span>` : '';
};
const engineText = (e: { used: number; life: number; worn: boolean }) => `${e.used} / ${e.life} min${e.worn ? ' · used up' : ''}`;
async function renderResources(box: HTMLElement) {
  manager = null;
  const [profiles, setups, tyreSystems, ledger] = await Promise.all([
    api.list('resourcesystems'),
    api.list('racesetups'),
    api.list('tyrewearsystems'),
    api.resourceLedger()
  ]);
  const defs = {};
  tyreSystems.forEach(s => Object.assign(defs, s.tyres || {}));
  const catalog = Wx.withTyres(defs).TYRES;
  if (!resourceEditor) {
    // (2.4.0) cards, as on the other system pages; the words about it are in the note above (editor.js, SETUP_NOTES)
    box.innerHTML = `<div class="row"><button class="btn primary" id="resource-new"${profiles.length ? '' : ' hidden'}>＋ New resource system</button></div>${
      profiles.length
        ? `<div class="rscards syscards">${profiles
            .map(p =>
              sysCardHtml({
                look: 'resource',
                icon: 'resources',
                eyebrow: 'Resource system',
                name: p.name,
                facts: [
                  ['One box per', String(p.owner || '').replace(/^./, c => c.toUpperCase())],
                  ['Lasts for', String(p.scope || '').replace(/^./, c => c.toUpperCase())]
                ],
                used: setups.filter(r => r && r.resourceSystem === p.id).map(r => r.name),
                actions: `<button class="btn" data-resource-edit="${esc(p.id)}">Edit</button><button class="btn" data-resource-copy="${esc(p.id)}">Duplicate</button><button class="btn danger" data-resource-delete="${esc(p.id)}">Delete</button>`
              })
            )
            .join('')}</div>`
        : typeof EmptyCard !== 'undefined'
          ? EmptyCard.html('resource', { proxy: 'resource-new' })
          : '<p class="muted">No resource systems yet.</p>'
    }`;
    box.oninput = box.onchange = null;
    box.onclick = async (e: MouseEvent) => {
      const b = (e.target as Element).closest('button');
      if (!b || b.hasAttribute('data-ec-proxy')) return; // (the Empty Card's button clicks #resource-new itself)
      try {
        if (b.id === 'resource-new') resourceEditor = { draft: Resources.clean(), dirty: false };
        const p = profiles.find(x => x.id === (b.dataset.resourceEdit || b.dataset.resourceCopy || b.dataset.resourceDelete));
        if (b.dataset.resourceEdit && p) resourceEditor = { id: p.id, draft: Resources.clean(p), dirty: false };
        if (b.dataset.resourceCopy && p) await api.add('resourcesystems', { ...Resources.clean(p), name: p.name + ' (copy)' });
        if (
          b.dataset.resourceDelete &&
          p &&
          (await Dialog.confirm('Delete this Resource System? Its spending history remains; setups using it will need another system.', {
            ok: 'Delete',
            danger: true
          }))
        )
          await api.remove('resourcesystems', p.id);
        renderResources(box);
      } catch (x: unknown) {
        Dialog.alert('Could not save: ' + (x as Error).message);
      }
    };
    return;
  }
  const ed = resourceEditor,
    d = ed.draft,
    q = (s: string) => box.querySelector(s),
    icon = (n: string) => Icons.svg(n, { size: 18 });
  catalog.forEach((t: SF.TyreDef) => {
    if (!(t.code in d.tyres)) d.tyres[t.code] = 0;
  });
  const choice = (k: string, label: string, values: string[][]) =>
    `<label class="field">${label}<select data-resource="${k}">${values.map(([v, n]) => `<option value="${v}"${d[k] === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`;
  const toggle = (k: string, label: string) =>
    `<label class="inline"><input type="checkbox" data-resource="${k}"${d[k] ? ' checked' : ''}>${label}</label>`;
  const amount = (k: string, label: string) =>
    `<label class="field">${label}<input type="number" min="0" max="100000" step="1" data-resource="${k}" value="${d[k]}"></label>`;
  const accounts = Object.values<SF.ResourceAccount>(ledger.accounts).filter(a => a.profileId === ed.id),
    history = ledger.history.filter((e: SF.ResourceLedgerEntry) => e.profileId === ed.id);
  const sections = [
    {
      id: 'allocation',
      title: 'Allocation',
      ask: 'Who shares the supplies, and for how long?',
      icon: 'layers',
      open: true,
      body:
        choice('owner', 'Supplies belong to', [
          ['driver', 'Driver'],
          ['car', 'Slotcar'],
          ['team', 'Team — shared by all its drivers']
        ]) +
        choice('scope', 'Allocation lasts for', [
          ['race', 'One race / each individual heat'],
          ['event', 'Whole event — all heats and finals'],
          ['championship', 'Whole championship — all loaded sessions']
        ]) +
        `<div class="resource-note">Event supplies follow their owner from heat to heat. Championship supplies carry between events, practice and qualifying loaded from that championship. Starting a new championship creates a new allocation.</div>`
    },
    {
      id: 'tyres',
      title: 'Tyre sets',
      ask: 'How many fresh sets may each owner use?',
      icon: 'tyre',
      open: true,
      body:
        toggle('tyresOn', 'Limit tyre sets') +
        `<div class="resource-grid" data-resource-limit="tyresOn">${catalog.map((t: SF.TyreDef) => `<label class="resource-tile" style="--resource-tint:${t.color}"><span>${esc(t.name)}</span><small>${esc(t.code)} · fresh sets</small><input type="number" aria-label="${esc(t.name)} sets" min="0" max="100000" step="1" data-resource-tyre="${esc(t.code)}" value="${d.tyres[t.code] || 0}"></label>`).join('')}</div><p class="muted">The starting set counts. A completed tyre change takes one new set. These limits replace Tyre Wear’s set limits; wear, weather, change time and mandatory stops still apply. Zero means unavailable. With this limit off, existing tyre-set rules apply.</p>`
    },
    {
      id: 'repairs',
      title: 'Repairs & components',
      ask: 'How much workshop support is available?',
      icon: 'damage',
      body: `<div class="resource-grid"><div class="resource-tile resource-repair">${toggle('repairsOn', 'Limit repair credits')}<div data-resource-limit="repairsOn">${amount('repairs', 'Credits per owner')}</div><small>One credit per completed damage repair; one per completed failure repair. Repairing both uses two.</small></div><div class="resource-tile resource-component">${toggle('componentsOn', 'Limit replacement components')}<div data-resource-limit="componentsOn">${amount('components', 'Components per owner')}</div><small>One component per completed failure repair, in addition to its repair credit when enabled. This is a generic allowance, not individual part inventory.</small></div></div><p class="muted">The Damage System decides repair duration and failure behaviour. Out of supplies? The affected work stays undone. The director can grant supplies with a reason. Retirement and disqualification do not spend repair credits.</p>`
    },
    // (race systems rework, BC10) resources from the device: engine life at full throttle, a repair credit per deslot over the limit, push charges
    {
      id: 'device',
      title: 'From the device',
      ask: 'What the cars use up on the track',
      icon: 'speed',
      body: `<div class="resource-grid"><div class="resource-tile resource-engine">${toggle('engineOn', 'Engine life')}<div data-resource-limit="engineOn">${amount('engineMinutes', 'Minutes at full throttle a component')}</div><small>From the trigger (oXigen): the time each lap spends at full throttle. A used-up engine runs on at ${Resources.ENGINE_WORN_PCT} % top speed until the next stop fits the spare (+${Resources.ENGINE_FIT_MS / 1000} s, a component when they are limited).</small></div><div class="resource-tile resource-deslot">${toggle('deslotOn', 'A repair credit per deslot over the limit')}<div data-resource-limit="deslotOn">${amount('deslotFree', 'Free deslots in a race')}</div><small>Every deslot after these costs one repair credit (needs Limit repair credits). A rookie has the 2 more free deslots of rookie protection.</small></div><div class="resource-tile resource-push">${toggle('pushOn', 'Push charges')}<div data-resource-limit="pushOn">${amount('pushes', 'Push-to-pass presses for the event')}</div><small>oXigen push-to-pass: each push takes one. None left, no push.</small></div></div>`
    },
    {
      id: 'balances',
      title: 'Balances & history',
      ask: 'Where have the supplies gone?',
      icon: 'history',
      body: `<p class="muted">Existing accounts keep their balance when you edit this profile. New limits apply to new allocations. During racing, open the Resources folder to grant or remove supplies with a recorded reason.</p><div class="resource-accounts">${
        accounts
          .slice(-100)
          .reverse()
          .map(
            a =>
              `<div class="resource-tile"><b>${esc(a.name)}</b><small>${esc(a.scopeName || a.scope)}${a.createdAt ? ' · ' + esc(new Date(a.createdAt).toLocaleString()) : ''}</small><p>${Object.entries(
                a.balance
              )
                .map(([k, n]) => `${esc(resourceLabel(k))}: <b>${n}</b>`)
                .join(' · ')}</p></div>`
          )
          .join('') || '<p>No supplies used yet.</p>'
      }</div><details><summary>Transaction history (${history.length})</summary><div class="wrap"><table class="fields"><tr><th>When</th><th>Owner</th><th>Change</th><th>Reason</th></tr>${history
        .slice(-100)
        .reverse()
        .map(
          (e: SF.ResourceLedgerEntry) =>
            `<tr><td>${esc(new Date(e.date).toLocaleString())}</td><td>${esc(e.ownerName)}</td><td>${Object.entries(e.delta)
              .map(([k, n]) => `${n > 0 ? '+' : ''}${n} ${esc(resourceLabel(k))}`)
              .join(', ')}</td><td>${esc(e.reason)}</td></tr>`
        )
        .join(
          ''
        )}</table></div><p class="muted">Showing the latest 100 transactions. Full history is retained in the database backup. Awarding points or deleting results does not refund supplies.</p></details>`
    }
  ];
  box.innerHTML = RailForm.shell({
    page: true,
    cls: 'setupform ss-resource',
    formId: 'resource-form',
    eyebrow: 'Resource System',
    tile: icon('resources'),
    name: `<input class="rsname" aria-label="System name" data-resource="name" maxlength="100" value="${esc(d.name)}">`,
    sections: sections.map(s => ({ ...s, body: '<div class="resource-section">' + s.body + '</div>' })),
    icon,
    navLabel: 'Resource settings',
    used: setups.filter(s => ed.id && s.resourceSystem === ed.id).map(s => s.name),
    usedNone: 'Select this under Race Setup › Rules and Systems',
    say: '<div class="rssaytext"><span class="rseye">IN PLAIN WORDS</span><p id="resource-plain"></p></div>',
    foot: '<p role="alert" class="error" id="resource-error"></p><button class="btn" type="button" id="resource-back">Back to systems</button><button class="btn primary" type="submit" id="resource-save">Save system</button>'
  });
  function refresh() {
    const bad = Array.from<HTMLInputElement>(box.querySelectorAll('input[type=number]')).some(
      x => !x.disabled && (!x.checkValidity() || x.value === '')
    );
    q('#resource-save').disabled = bad || !d.name.trim() || !!ed.saving;
    q('#resource-error').textContent = bad ? 'Use whole numbers from 0 to 100,000.' : '';
    q('#rsready').textContent = ed.saving ? 'Saving…' : ed.dirty ? 'Unsaved changes' : ed.id ? 'Saved' : 'Not saved yet';
    q('#rsready').classList.toggle('ok', !!ed.id && !ed.dirty);
    q('#rspills').innerHTML = `<span class="rspill">Per ${esc(d.owner)}</span><span class="rspill">${esc(d.scope)}</span>`;
    q('#resource-plain').textContent =
      `Each ${d.owner === 'car' ? 'slotcar' : d.owner} shares its supplies for ${d.scope === 'race' ? 'one race or heat' : d.scope === 'event' ? 'the whole event' : 'the whole championship'}. ${d.tyresOn ? 'Fresh tyre sets are limited.' : 'Existing tyre-set rules apply.'} ${d.repairsOn ? d.repairs + ' repair credits.' : ''} ${d.componentsOn ? d.components + ' replacement components.' : ''} ${d.engineOn ? `An engine lasts ${d.engineMinutes} minutes at full throttle.` : ''} ${d.deslotOn ? `Every deslot over ${d.deslotFree} costs a repair credit.` : ''} ${d.pushOn ? `${d.pushes} push charges.` : ''} Supplies are spent when work is completed.`;
    box.querySelectorAll('[data-resource-limit]').forEach((el: HTMLElement) => {
      el.classList.toggle('resource-disabled', !d[el.dataset.resourceLimit!]);
      el.querySelectorAll('input').forEach((x: HTMLInputElement) => (x.disabled = !d[el.dataset.resourceLimit!]));
    });
    RailForm.sync(
      (id: string) => box.querySelector('#' + id),
      {
        allocation: { rail: 'Per ' + d.owner, state: 'ok' },
        tyres: { rail: d.tyresOn ? 'Limited sets' : 'Existing rules', state: 'ok' },
        repairs: { rail: d.repairsOn || d.componentsOn ? 'Limited supplies' : 'Unlimited', state: 'ok' },
        device: { rail: d.engineOn || d.deslotOn || d.pushOn ? 'From the device' : 'Off', state: 'ok' },
        balances: { rail: accounts.length + ' allocations', state: 'ok' }
      },
      null,
      ed.rail || 'allocation'
    );
  }
  box.oninput = (e: Event) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t.dataset.resource) {
      d[t.dataset.resource] = t.type === 'checkbox' ? (t as HTMLInputElement).checked : t.type === 'number' ? Number(t.value) : t.value;
      ed.dirty = true;
      refresh();
    }
    if (t.dataset.resourceTyre) {
      d.tyres[t.dataset.resourceTyre] = Number(t.value);
      ed.dirty = true;
      refresh();
    }
  };
  box.onchange = null;
  box.onclick = async (e: MouseEvent) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    if (b.dataset.rail) {
      ed.rail = b.dataset.rail;
      q(`[data-fg="${ed.rail}"]`).open = true;
      q(`[data-fg="${ed.rail}"]`).scrollIntoView({ block: 'nearest' });
      refresh();
    }
    if (b.id === 'resource-back') {
      if (ed.dirty && !(await Dialog.confirm('Discard unsaved resource changes?', { ok: 'Discard changes', danger: true }))) return;
      if (resourceEditor !== ed) return; // (the editor was left another way while the question was open)
      resourceEditor = null;
      renderResources(box);
    }
  };
  q('#resource-form').onsubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (q('#resource-save').disabled) return;
    ed.saving = true;
    q('#resource-form').inert = true;
    refresh();
    try {
      const data = Resources.clean(d);
      if (ed.id) await api.update('resourcesystems', ed.id, data);
      else ed.id = (await api.add('resourcesystems', data)).id;
      ed.draft = data;
      ed.dirty = false;
      ed.saving = false;
      renderResources(box);
    } catch (x: unknown) {
      ed.saving = false;
      q('#resource-form').inert = false;
      refresh();
      q('#resource-error').textContent = 'Could not save: ' + (x as Error).message;
    }
  };
  refresh();
}

// Kept separate from the lane controls so every race layout has the same stock controls.
function resourceRacePanel(
  box: HTMLElement | null,
  eng: SF.RaceScreenEngine,
  phase: string,
  onChange: () => Promise<void>,
  onRetry: () => Promise<void>,
  fault = false
) {
  if (!box || !eng.resources) return;
  // (resources.ts attach gives the race its resources, its heat, resourceBalance and resourceAdjust together)
  const s = eng.resources as SF.ResourceState,
    kinds = Object.keys(Resources.limits(s.profile));
  const balances = eng.cars.map((c: SF.Car) => eng.resourceBalance!(c));
  // (review QA3) what the panel is built from: the owners, the heat, the phase, a car waiting for supplies, a worn engine. A push, a repair
  // or the engine's minutes change only figures: those are written into the panel as it is (refresh), not by building it again
  const sig = JSON.stringify([
    s.profile.name,
    eng.resourceHeat,
    phase,
    fault,
    kinds,
    eng.cars.map((c: SF.Car) => [c.driverId, c.resourceBlocked, !!c.engWorn])
  ]);
  const txHtml = () =>
    `<summary>This event’s transactions (${s.events.length})</summary>${
      s.events
        .slice(-30)
        .reverse()
        .map(
          e =>
            `<p>${esc(s.accounts[e.account]?.name)} · ${Object.entries(e.delta)
              .map(([k, n]) => `${n > 0 ? '+' : ''}${n} ${esc(resourceLabel(k))}`)
              .join(', ')} · ${esc(e.reason)}</p>`
        )
        .join('') || '<p>Nothing spent yet.</p>'
    }`;
  const engs = eng.cars.map((c: SF.Car) => {
    const e =
      typeof eng.resourceEngine === 'function' ? (eng.resourceEngine(c) as { used: number; life: number; worn: boolean } | null) : null;
    return e ? engineText(e) : '';
  });
  const refresh = () => {
    // (the figures as they are written: nothing is looked up in the page when none changed)
    const now = JSON.stringify([balances, engs, s.revision]),
      held = box as HTMLElement & { _resNow?: string; _resEls?: { bal: Map<string, Element>; eng: Map<string, Element> } };
    if (held._resNow === now) return;
    held._resNow = now;
    // (the figures' elements, found once after the panel was built)
    const els = held._resEls || (held._resEls = { bal: new Map(), eng: new Map() });
    if (!els.bal.size) {
      box.querySelectorAll('[data-res-bal]').forEach(el => els.bal.set((el as HTMLElement).dataset.resBal!, el));
      box.querySelectorAll('[data-res-eng] > strong').forEach(el => els.eng.set((el.parentElement as HTMLElement).dataset.resEng!, el));
    }
    balances.forEach((b: Record<string, number>, i: number) =>
      kinds.forEach(k => {
        const el = els.bal.get(`${i}:${k}`),
          v = String(b[k] || 0);
        if (el && el.textContent !== v) el.textContent = v;
      })
    );
    engs.forEach((text: string, i: number) => {
      const el = text ? els.eng.get(String(i)) : null;
      if (el && el.textContent !== text) el.textContent = text;
    });
    const tx = box.querySelector('[data-res-tx]') as HTMLElement | null;
    if (tx && tx.dataset.rev !== String(s.revision)) {
      tx.dataset.rev = String(s.revision);
      tx.innerHTML = txHtml();
    }
  };
  if (box.dataset.signature === sig) return refresh();
  box.dataset.signature = sig;
  const focused = box.contains(document.activeElement);
  if (focused) {
    box.dataset.signature = '';
    return;
  }
  box.innerHTML = `<p class="muted">${esc(s.profile.name)} · per ${esc(s.profile.owner)} · ${esc(s.profile.scope)}. Balances follow the owner, not the car.</p><div class="resource-grid">${eng.cars.map((c: SF.Car, i: number) => `<div class="resource-tile"><b>${esc(Resources.owner(s.profile, c) ? Resources.account(s, c, eng.resourceHeat as number).name : 'Missing ' + s.profile.owner)}</b><small>Lane ${c.lane + 1}${c.resourceBlocked ? ' · Waiting for ' + esc(resourceLabel(c.resourceBlocked)) : ''}</small><div class="resource-balances">${kinds.map(k => `<span>${esc(resourceLabel(k))}<strong data-res-bal="${i}:${esc(k)}">${balances[i][k] || 0}</strong></span>`).join('') || '<span>No resource limits enabled</span>'}${engineCell(eng, c)}</div><details><summary>Director adjustment</summary><label class="field">Resource<select data-stock-kind="${i}">${kinds.map(k => `<option value="${esc(k)}">${esc(resourceLabel(k))}</option>`).join('')}</select></label><label class="field">Change (+ grant / − remove)<input data-stock-amount="${i}" type="number" min="-100000" max="100000" step="1" value="1"></label><label class="field">Reason<input data-stock-reason="${i}" maxlength="180" placeholder="e.g. replacement supplied"></label><button class="btn" data-stock-apply="${i}"${phase === 'finished' ? ' disabled' : ''}>Apply adjustment</button></details></div>`).join('')}</div><p role="alert" class="error" data-stock-error>${fault ? 'Resources could not be saved. Retry before resuming.' : ''}</p><button type="button" class="btn" data-stock-retry${fault ? '' : ' hidden'}>Retry saving resources</button><details data-res-tx data-rev="${s.revision}">${txHtml()}</details>`;
  (box as HTMLElement & { _resNow?: string })._resNow = JSON.stringify([balances, engs, s.revision]);
  delete (box as HTMLElement & { _resEls?: unknown })._resEls; // (a new panel: its elements are found again)
  box.onclick = async (e: MouseEvent) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    if (b.hasAttribute('data-stock-retry')) return onRetry();
    if (b.dataset.stockApply !== undefined) {
      const i = Number(b.dataset.stockApply),
        val = (sel: string) => box.querySelector(`[${sel}="${i}"]`).value;
      if (
        !eng.resourceAdjust!(
          i,
          val('data-stock-kind'),
          Number(val('data-stock-amount')),
          val('data-stock-reason'),
          eng.elapsed(performance.now())
        )
      ) {
        box.querySelector('[data-stock-error]').textContent =
          'Enter a non-zero whole-number change and a reason. Balances cannot become negative.';
        return;
      }
      b.blur();
      box.dataset.signature = '';
      await onChange();
    }
  };
}

function resourceHistoryHtml(session: SF.Session | null | undefined) {
  const s = session?.resources as SF.ResourceState | undefined;
  if (!s) return '';
  return `<details class="card"><summary>Resource usage · ${esc(s.profile.name)}</summary><p>Per ${esc(s.profile.owner)} · ${esc(s.profile.scope)}. Supplies remain spent independently of result approval.</p><div class="wrap"><table class="fields"><tr><th>Owner</th><th>Change</th><th>Reason</th></tr>${s.events
    .map(
      e =>
        `<tr><td>${esc(s.accounts[e.account]?.name || 'Owner')}</td><td>${Object.entries(e.delta)
          .map(([k, n]) => `${n > 0 ? '+' : ''}${n} ${esc(resourceLabel(k))}`)
          .join(', ')}</td><td>${esc(e.reason)}</td></tr>`
    )
    .join('')}</table></div></details>`;
}
