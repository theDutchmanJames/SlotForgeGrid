// database: what the buttons and menus of the Garage lists do (2.4.0, SlotForgeRestyle.md "Garage"): the looks of a car kept by Timing (its livery colours and its
// service log, for a car of the shared library too), mark serviced, duplicate, archive, a race class for many cars at once, retire a driver, merge two drivers,
// and a club list of drivers read from a CSV file.
// (part of renderer/database.js: loaded just before it by index.html; the parts share the page's global scope)

// ---- the looks of a car: settings.garage.cars[id] = { colors: ['#rrggbb', …], log: [{ date, note, laps }] } ----
const GarageLooks = {
  of(id: string): SF.CarLookRecord {
    const g = state.settings && state.settings.garage;
    return (g && g.cars && g.cars[id]) || {};
  },
  async set(id: string, patch: SF.CarLookRecord) {
    const g = (state.settings && state.settings.garage) || {},
      cars = { ...(g.cars || {}) };
    const next = { ...(cars[id] || {}), ...patch };
    if (Array.isArray(next.colors) && !next.colors.length) delete next.colors;
    if (Array.isArray(next.log) && !next.log.length) delete next.log;
    if (next.arc && next.arc.min === undefined && next.arc.max === undefined) delete next.arc;
    if (Object.keys(next).length) cars[id] = next;
    else delete cars[id];
    state.settings = await api.setSettings({ garage: { ...g, cars } });
  },
  async log(id: string, entry: { note?: string; laps?: number }) {
    await GarageLooks.set(id, { log: Garage.logAdd(GarageLooks.of(id).log, { date: new Date().toISOString(), ...entry }) });
  }
};
// (a const of a page script is not on the window: the car editor, paddockshared.ts, looks for it there)
if (typeof window !== 'undefined') Object.assign(window, { GarageLooks });
// the lane colours as swatches (the field type 'color' of a form, and the livery of a car): a click sets the hidden box, and tells the form it changed
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('click', (ev: MouseEvent) => {
    const b = (ev.target as HTMLElement) && (ev.target as HTMLElement).closest && (ev.target as HTMLElement).closest('[data-swatch]');
    if (!b) return;
    const box = document.getElementById(b.dataset.for);
    if (!box) return;
    box.value = b.dataset.swatch;
    b.parentElement.querySelectorAll('[data-swatch]').forEach((x: HTMLElement) => {
      x.classList.toggle('on', x === b);
      x.setAttribute('aria-pressed', String(x === b));
    });
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('change', { bubbles: true }));
  });
  document.addEventListener('input', (ev: Event) => {
    const own =
      (ev.target as SF.FormControl) && (ev.target as SF.FormControl).matches && (ev.target as SF.FormControl).matches('[data-swatch-own]')
        ? (ev.target as SF.FormControl)
        : null;
    if (!own) return;
    const box = document.getElementById(own.dataset.for as string); // (no data-for: null, below)
    if (!box) return;
    box.value = own.value;
    own.parentElement!.querySelectorAll('[data-swatch]').forEach((x: HTMLElement) => {
      x.classList.remove('on');
      x.setAttribute('aria-pressed', 'false');
    });
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

// a small window of the app with a title, words, a body and buttons; resolves with the button pressed (its value) or null
function garageAsk({ title, lead = '', body = '', ok = 'OK', okDanger = false, read = () => true }: SF.GarageAskOptions) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.className = 'appdlg gx-ask';
    d.innerHTML = `<h3>${esc(title)}</h3><div class="appdlg-body">${lead ? `<p>${esc(lead)}</p>` : ''}${body}</div><p class="error" data-err role="alert"></p><div class="row appdlg-buttons"><button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn ${okDanger ? 'danger' : 'primary'}" data-ok>${esc(ok)}</button></div>`;
    document.body.appendChild(d);
    const done = (v: unknown) => {
      d.close();
      d.remove();
      resolve(v);
    };
    d.querySelector('[data-no]').onclick = () => done(null);
    d.querySelector('[data-ok]').onclick = () => {
      const v: unknown = read(d);
      if (v === false || v === undefined) return;
      if (typeof v === 'string' && v.startsWith('!')) {
        d.querySelector('[data-err]').textContent = v.slice(1);
        return;
      }
      done(v);
    };
    d.addEventListener('cancel', ev => {
      ev.preventDefault();
      done(null);
    });
    d.showModal();
    (d.querySelector('select,input') || d.querySelector('[data-ok]')).focus();
  });
}

// ---- cars ----
// a car of the shared library: its record, revision and service counters (the editor's own reading)
const libraryRead = (id: string) => api.libraryCar(id);
async function librarySaveOne(id: string, action: string, delta: Record<string, unknown> = {}) {
  const loaded = await libraryRead(id),
    { schema, car } = loaded;
  if (!car) throw Error('This car is no longer in the library.');
  const r = await api.librarySave({
    databaseId: schema.databaseId,
    recoveryId: schema.recoveryId,
    action,
    carId: car.id,
    expectedRevision: car.revision,
    ...delta
  });
  if (r.state !== 'committed') throw Error(r.error || 'The library has not applied it yet. Check Save history before trying again.');
  return r;
}
// mark a car serviced: the laps since the last service start again at 0, the day is today, one more service; a line in its service log
async function garageServiced(e: SF.Entity, item: SF.Slotcar, direct: boolean, note = '') {
  let before = CarStats.sinceOf(item);
  if (direct) {
    const loaded = await libraryRead(item.id);
    if (!loaded.service || !api.libraryService) throw Error('This library does not keep service counters.');
    before = Number(loaded.service.service.lapsSinceService) || 0;
    const r = await api.libraryService({
      databaseId: loaded.schema.databaseId,
      recoveryId: loaded.schema.recoveryId,
      carId: loaded.car.id,
      expectedCarRevision: loaded.car.revision,
      expectedRevision: loaded.service.service.revision,
      action: 'reset'
    });
    if (r.state !== 'committed') throw Error(r.error || 'The service is not saved yet. Check Save history before trying again.');
  } else
    await api.update(e, item.id, {
      lapsSinceService: 0,
      serviceDate: new Date().toISOString(),
      servicesDone: CarStats.servicesOf(item) + 1
    });
  await GarageLooks.log(item.id, { note, laps: before });
}
// a race class for many cars at once (or none)
async function garageSetClass(e: SF.Entity, items: SF.Slotcar[], direct: boolean) {
  const classes = state.refs.raceclasses || [];
  const v = (await garageAsk({
    title: `Race class for ${items.length} ${items.length === 1 ? 'car' : 'cars'}`,
    lead: 'Choose the class these cars race in.',
    body: `<label class="gx-asklab">Race class<select data-class><option value="">No class</option>${classes.map((c: SF.RaceClass) => `<option value="${esc(c.id)}">${esc(c.name || 'Unnamed class')}</option>`).join('')}</select></label>`,
    ok: 'Set class',
    read: (d: HTMLDialogElement) => ({ id: d.querySelector('[data-class]').value })
  })) as { id: string } | null;
  if (!v) return false;
  const name = (classes.find((c: SF.RaceClass) => c.id === v.id) || {}).name || '';
  for (const i of items)
    if (direct) await librarySaveOne(i.id, 'patch', name ? { set: { raceClass: name }, clear: [] } : { set: {}, clear: ['raceClass'] });
    else await api.update(e, i.id, { raceClass: v.id });
  return true;
}
// duplicate a car: the same car with no number, no laps and no service history (a photo is not copied)
const COPY_SKIP = [
  'id',
  'number',
  'lapsDriven',
  'lapsSinceService',
  'serviceDate',
  'servicesDone',
  'picture',
  'pictureFrame',
  'extraPictures',
  'paddock',
  'custom',
  'revision',
  'carreraSpeed', // (a copy is another car: its chip was not programmed)
  'carreraBrake',
  'carreraTank',
  'carreraProgrammed'
];

// ---- program a Carrera car (SlotForge Grid, phase 7): its speed, brake and tank written to its chip by the Control Unit (J words 0/1/2) ----
// The window (Garage.programHtml) warns that it changes the car for good, that only this car may be on the track and that the address must be
// right, shows what will be written (live, as the values change), and needs a tick. The values the Control Unit acknowledged are kept on the car
// (carreraSpeed/Brake/Tank and carreraProgrammed; for a car of the shared library in the looks Timing keeps)
async function garageProgram(e: SF.Entity, item: SF.Slotcar, direct: boolean) {
  if (typeof CarreraUi === 'undefined') {
    await Dialog.alert('This version of SlotForge cannot program Carrera cars.');
    return false;
  }
  const title = Garage.numberOf(item, '') ? `${titleOfCar(item)} #${Garage.numberOf(item, '')}` : titleOfCar(item);
  const kept = direct ? GarageLooks.of(item.id).carrera || null : null,
    vi = CarreraUi.link.versionInfo;
  const ask = garageAsk({
    title: `Program ${title}`,
    lead: 'Write a speed, a brake and a tank size to the chip of this Carrera car, through the Control Unit.',
    body: Garage.programHtml(item, {
      address: (kept && kept.address) || 1,
      values: Garage.carreraValues(item, kept),
      vi,
      why: CarreraUi.programBlocked(),
      virtual: !!CarreraUi.sim,
      title
    }),
    ok: 'Write to the car',
    okDanger: true,
    read: (d: HTMLDialogElement) => {
      const q = (s: string) => d.querySelector(s) as HTMLInputElement | null;
      const r = Garage.programValues({
        address: q('[data-cu-address]')?.value,
        speed: q('[data-cu-set="speed"]')?.value,
        brake: q('[data-cu-set="brake"]')?.value,
        tank: q('[data-cu-set="tank"]')?.value,
        alone: !!q('[data-cu-alone]')?.checked
      });
      if ('error' in r) return '!' + r.error;
      const why = CarreraUi.programBlocked();
      return why ? '!' + why : r;
    }
  });
  // what will be written follows the address and the values as they are typed
  const d = [...document.querySelectorAll('dialog.gx-ask')].pop() as HTMLDialogElement | undefined;
  if (d)
    d.addEventListener('input', () => {
      const q = (s: string) => d.querySelector(s) as HTMLInputElement | null;
      const address = Number(q('[data-cu-address]')?.value) || 1,
        values = Garage.carreraValues({
          carreraSpeed: q('[data-cu-set="speed"]')?.value,
          carreraBrake: q('[data-cu-set="brake"]')?.value,
          carreraTank: q('[data-cu-set="tank"]')?.value
        });
      const plan = d.querySelector('[data-cu-plan]'),
        warn = d.querySelector('[data-cu-warn]'),
        addr = d.querySelector('[data-cu-alone-addr]');
      if (plan) plan.innerHTML = Garage.programPlanHtml(Garage.programPlan(address, values, vi), address);
      if (warn)
        warn.innerHTML = Garage.programWarnings(address, vi)
          .map((w: string) => `<li>${esc(w)}</li>`)
          .join('');
      if (addr) addr.textContent = String(address);
    });
  const v = (await ask) as { address: number; values: Partial<Record<SF.CarreraSetting, number>> } | null;
  if (!v) return false;
  const r = await CarreraUi.program(v.address, v.values);
  const written = r.written,
    at = new Date().toISOString();
  if (Object.keys(written).length) {
    if (direct) await GarageLooks.set(item.id, { carrera: { ...(kept || {}), ...written, at, address: v.address } });
    else {
      const patch: Record<string, unknown> = { carreraProgrammed: at };
      if (written.speed !== undefined) patch.carreraSpeed = written.speed;
      if (written.brake !== undefined) patch.carreraBrake = written.brake;
      if (written.tank !== undefined) patch.carreraTank = written.tank;
      await api.update(e, item.id, patch);
    }
  }
  const said = Object.entries(written)
    .map(([k, n]) => `${k} ${n}`)
    .join(', ');
  await Dialog.alert(
    r.why
      ? `Nothing was written: ${r.why}`
      : `${said ? `Written to the car at address ${v.address}: ${said}.` : 'Nothing was written.'}${r.failed.length ? ` The Control Unit did not answer for: ${r.failed.join(', ')}; try again.` : ''}${r.skipped.length ? ' The tank was left out (cars 5 and 6, firmware 3.36 and newer).' : ''}${CarreraUi.sim ? ' (The virtual Control Unit: no real car was changed.)' : ''}`
  );
  return Object.keys(written).length > 0;
}
const titleOfCar = (item: SF.Slotcar) =>
  [item.brand, item.manufacturer, item.model]
    .map(x => String(x || '').trim())
    .filter(Boolean)
    .join(' ') || 'this car';
function carCopy(full: any) {
  // any: a record as stored, copied field by field (its custom fields too)
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(full || {})) if (!COPY_SKIP.includes(k) && v !== undefined && v !== null) out[k] = v;
  if (full && full.custom) out.custom = { ...full.custom };
  return out;
}

// ---- drivers ----
async function garageRetire(items: SF.Driver[], retired: boolean) {
  for (const i of items) await api.update('drivers', i.id, { retired: retired ? 'retired' : '' });
}
// merge a driver into another: the other keeps the name and gets every race, lap and record of this one; this one is gone
async function garageMerge(from: SF.Driver, all: SF.Driver[]) {
  if (typeof api.mergeDrivers !== 'function') {
    await Dialog.alert('This version of Grid cannot merge drivers.');
    return false;
  }
  const others = all.filter((d: SF.Driver) => d.id !== from.id),
    alike = Garage.lookAlikes(from, others).map((d: SF.Driver) => d.id),
    ordered = [...others.filter((d: SF.Driver) => alike.includes(d.id)), ...others.filter((d: SF.Driver) => !alike.includes(d.id))];
  if (!ordered.length) {
    await Dialog.alert('There is no other driver to merge with.');
    return false;
  }
  const v = await garageAsk({
    title: `Merge ${from.name || 'this driver'}`,
    lead: `Choose the driver to keep. ${from.name || 'This driver'}'s races, laps, records, teams and championship places move to them, and ${from.name || 'this driver'} is removed.`,
    body: `<label class="gx-asklab">Keep<select data-into>${ordered.map((d, n) => `<option value="${esc(d.id)}">${esc(d.name || 'Unnamed')}${n < alike.length ? ' · looks the same' : ''}</option>`).join('')}</select></label><p class="muted">This can't be undone. Make a backup first if you are unsure (App Settings › Backups and storage).</p>`,
    ok: 'Merge drivers',
    okDanger: true,
    read: (d: HTMLDialogElement) => d.querySelector('[data-into]').value
  });
  if (!v) return false;
  const r = await api.mergeDrivers(from.id, v);
  if (r && r.unsupported) {
    await Dialog.alert(r.reason || 'Merging drivers is not available with this database.');
    return false;
  }
  return true;
}
// read a club list (CSV) and add the drivers that are new
async function garageImport() {
  const file = (await new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.txt,text/csv';
    input.onchange = () => resolve(input.files && input.files[0]);
    input.click();
  })) as File | null | undefined;
  if (!file) return false;
  if (file.size > 2e6) {
    await Dialog.alert('That file is too big for a club list (more than 2 MB).');
    return false;
  }
  const text = await file.text(),
    existing = await referenceList('drivers'),
    r = Garage.roster(text, existing, typeof COUNTRIES !== 'undefined' ? COUNTRIES : []);
  if (!r.drivers.length) {
    await Dialog.alert(
      r.skipped.length
        ? `Nothing to add: ${r.skipped.length} ${r.skipped.length === 1 ? 'line was' : 'lines were'} skipped (${[...new Set(r.skipped.map(s => s.why))].join(', ')}).`
        : 'No drivers were found in that file. The first line can name the columns: Name, Nickname, Callsign, Country.'
    );
    return false;
  }
  const rows = r.drivers
    .slice(0, 12)
    .map(
      d =>
        `<li><b>${esc(d.name)}</b>${d.nickname ? ` “${esc(d.nickname)}”` : ''}${d.callsign ? ` <code>${esc(d.callsign)}</code>` : ''}${d.flag ? ` <span class="fi fi-${esc(d.flag.toLowerCase())}"></span>` : ''}</li>`
    )
    .join('');
  const ok = await garageAsk({
    title: `Add ${r.drivers.length} ${r.drivers.length === 1 ? 'driver' : 'drivers'}`,
    lead: `From ${file.name}. Columns read: ${r.columns.join(', ')}.`,
    body: `<ul class="gx-asklist">${rows}${r.drivers.length > 12 ? `<li class="muted">and ${r.drivers.length - 12} more</li>` : ''}</ul>${
      r.skipped.length
        ? `<p class="muted">Skipped ${r.skipped.length}: ${esc(
            r.skipped
              .slice(0, 6)
              .map(s => `${s.name} (${s.why})`)
              .join(', ')
          )}${r.skipped.length > 6 ? ', …' : ''}.</p>`
        : ''
    }`,
    ok: `Add ${r.drivers.length}`
  });
  if (!ok) return false;
  for (const d of r.drivers) await api.add('drivers', d);
  return true;
}

// ---- the page ----
// what the cards of a list need to know: names, figures from the races, classes, service, the looks of a car
const garageView = { filter: {}, sort: {}, picked: new Map() };
function garageContext(e: string, items: { id: string }[], stats: ReturnType<typeof Garage.statsOf>, direct: boolean) {
  const map = (
      { slotcars: 'cars', drivers: 'drivers', tracks: 'tracks', teams: 'teams' } as Record<string, 'cars' | 'drivers' | 'tracks' | 'teams'>
    )[e],
    of = stats[map] || new Map();
  let most = '';
  if (e === 'tracks') {
    let n = 0;
    for (const i of items) {
      const r = (of.get(i.id) || {}).races || 0;
      if (r > n) {
        n = r;
        most = i.id;
      }
    }
  }
  return {
    direct,
    most,
    title: (i: SF.RecordBase) => titleOf(e, i),
    stat: (i: SF.RecordBase) => of.get(i.id),
    laps: (i: SF.Slotcar) => (e === 'slotcars' ? CarStats.lapsDriven(i) || (of.get(i.id) || {}).laps || 0 : 0),
    due: (i: SF.Slotcar) => e === 'slotcars' && CarStats.status(i).due,
    archived: (i: any) => !!(i.archived || (i.paddock && i.paddock.archived)), // any: a record of the list: a car of the shared library is archived in its paddock part
    className: (i: SF.Slotcar) => {
      if (!i.raceClass) return '';
      const c = (state.refs.raceclasses || []).find((x: SF.RaceClass) => x.id === i.raceClass);
      return c
        ? c.name || ''
        : typeof i.raceClass === 'string' && i.raceClass.length < 40 && !/^[0-9a-f-]{20,}$/i.test(i.raceClass)
          ? i.raceClass
          : '';
    },
    colors: (i: SF.Slotcar) => GarageLooks.of(i.id).colors || (i.colour ? [i.colour] : undefined),
    dist: (n: number) => (typeof Distance !== 'undefined' ? Distance.text(n, dUnit()) : n + ' m')
  };
}
// a menu that opens under its button; a click on an item calls act(name); a click elsewhere or Escape closes it
let garageMenuClose = () => {};
function garageMenu(button: HTMLElement, items: ('-' | SF.GarageMenuItem)[], act: (name: string) => void) {
  garageMenuClose();
  const layer = document.createElement('div');
  layer.className = 'gx-menulayer';
  layer.innerHTML = Garage.menuHtml(items);
  document.body.appendChild(layer);
  const menu = layer.firstElementChild as HTMLElement,
    r = button.getBoundingClientRect();
  const w = menu.offsetWidth || 220,
    h = menu.offsetHeight || 200;
  menu.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
  menu.style.top = (r.bottom + h + 8 > window.innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
  button.setAttribute('aria-expanded', 'true');
  const close = () => {
    layer.remove();
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', away, true);
    document.removeEventListener('keydown', key, true);
    garageMenuClose = () => {};
  };
  const away = (ev: MouseEvent) => {
    if (!menu.contains(ev.target as Node)) close();
  };
  const key = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      close();
      button.focus();
    }
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      const all = [...menu.querySelectorAll('button:not([disabled])')],
        at = all.indexOf(document.activeElement);
      (all[(at + (ev.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length] || all[0])?.focus();
    }
  };
  menu.onclick = (ev: MouseEvent) => {
    const b = (ev.target as HTMLElement).closest('[data-act]');
    if (!b || b.disabled) return;
    close();
    act(b.dataset.act);
  };
  document.addEventListener('mousedown', away, true);
  document.addEventListener('keydown', key, true);
  garageMenuClose = close;
  menu.querySelector('button:not([disabled])')?.focus();
}
// the items of the More menu of a card
function garageCardMenu(e: string, i: SF.RecordBase, direct: boolean): ('-' | SF.GarageMenuItem)[] {
  if (e === 'slotcars')
    return [
      { act: 'edit', label: 'Edit' },
      { act: 'duplicate', label: 'Duplicate' },
      { act: 'service', label: 'Mark serviced' },
      ...(Garage.programOffered(i, typeof Hardware !== 'undefined' ? Hardware.timingChosen(state.settings || {}) : '')
        ? [{ act: 'program', label: 'Program car (Carrera)…', note: 'Writes speed, brake and tank to the car: one car on the track' }]
        : []),
      '-',
      direct ? { act: 'archive', label: i.archived ? 'Restore…' : 'Archive…' } : { act: 'delete', label: 'Delete…', danger: true }
    ];
  if (e === 'drivers')
    return [
      { act: 'edit', label: 'Edit' },
      { act: 'merge', label: 'Merge with another driver…' },
      i.retired ? { act: 'unretire', label: 'Back to racing' } : { act: 'retire', label: 'Retire' },
      '-',
      { act: 'delete', label: 'Delete…', danger: true, note: 'Retire keeps their results' }
    ];
  if (e === 'tracks')
    return [
      { act: 'edit', label: 'Edit' },
      { act: 'design', label: 'Track design' },
      '-',
      { act: 'delete', label: 'Delete…', danger: true }
    ];
  return [{ act: 'edit', label: 'Edit' }, '-', { act: 'delete', label: 'Delete…', danger: true }];
}
