const TrackDesign = require('./renderer/trackdesign');
// Export and import of items as a file: pick items (and what they use), write them to a file, add them to another database as copies.
// Pure functions over the database's data object, so they can be tested without Electron.
const crypto = require('crypto');
const schema = require('./schema');
const RaceLimit = require('./renderer/racelimit.js'); // what limits a race (1.62.0)

// (SlotForge Grid) its own export format; SlotForge Timing's exports are read too, but only the items that mean the same in a digital
// race: drivers, teams, classes, cars, tracks (one length), race systems, pictures, sounds and layouts. Timing's race setups (lanes, rotations),
// championships and results are left out.
const FORMAT = 'slotforge-digital-export', // (the old id on purpose: files exported when the app was SlotForge Digital still import)
  TIMING_FORMATS = ['slotforge-timing-export', 'slot-lap-timer-export'],
  TIMING_SKIPS = ['rotationsetups', 'racesetups', 'championships', 'sessions', 'laps'],
  FILE_VERSION = 1;
const fromTiming = (bundle: { format?: unknown }) => TIMING_FORMATS.includes(bundle.format as string);
// the order rows are added in on import (what is used comes before what uses it)
// (SlotForge Grid, phase 6) no 'rotationsetups': lane rotations are gone. A file that still holds them imports without them (a kind that is
// not in this list is never read), and a race setup's old `rotation` link is no longer followed.
const ORDER = [
  'resourcesystems',
  'raceclasses',
  'tracks',
  'slotcars',
  'virtualrivalsystems',
  'drivers',
  'teams',
  'multiclasssystems',
  'fuelrules',
  'penaltysystems',
  'damagesystems',
  'tyrewearsystems',
  'safetycarsystems',
  'pushsavesystems',
  'weathersystems',
  'bopsystems',
  'tokensystems',
  'imagesets',
  'audiosets',
  'chartdesigns',
  'rowdesigns',
  'customwidgets',
  'layouts',
  'racesetups',
  'championships',
  'sessions',
  'laps'
];
const clone = (x: unknown) => JSON.parse(JSON.stringify(x));
// (SlotForge Grid) the one length of a Timing track from its lane lengths (a list, or text such as "15.4, 15.8"): the mean of those that are
// numbers above 0, rounded as shared-library-results.ts meanLength rounds it; '' when there are none
const meanOfLanes = (lengths: unknown) => {
  const list = Array.isArray(lengths) ? lengths : typeof lengths === 'string' ? lengths.split(/[,;]/) : [];
  const ok = list
    .map(v => (typeof v === 'string' ? v.trim() : v))
    .filter(v => v !== '' && v !== null)
    .map(Number)
    .filter(n => Number.isFinite(n) && n > 0);
  return ok.length ? Math.round((ok.reduce((a, b) => a + b, 0) / ok.length) * 1e6) / 1e6 : '';
};
// the group of a form that an extra field is shown in: a group of that form in this version, otherwise '' (More)
const groupOf = (e: string, g?: unknown) =>
  typeof g === 'string' && (schema[e].groups || []).some((x: { id: string }) => x.id === g) ? g : '';

// Every link from one row to another: { entity: what it points to, get(), set(id) }
function refsOf(entity: string, row: any) {
  // any: a row of any kind, read and changed by a computed name (dynamic key)
  const out = [],
    field = (key: string, target: string) => {
      if (row[key] !== undefined && row[key] !== '' && row[key] !== null)
        out.push({
          entity: target,
          get: () => row[key],
          set: (v: string) => {
            row[key] = v;
          }
        });
    };
  const field2 = (o: any, key: string, target: string) => {
    // any: a part of a row, read and changed by a computed name (dynamic key)
    if (o && o[key])
      out.push({
        entity: target,
        get: () => o[key],
        set: (v: string) => {
          o[key] = v;
        }
      });
  };
  const composition = (doc: any) => {
    // any: a composition, as stored (walked with checks)
    let count = 0;
    const walk = (node: any, depth = 0) => {
      // any: a node of a composition, as stored (walked with checks)
      if (!node || depth > 6 || ++count > 80) return;
      if (node.kind === 'component') {
        const o = node.options || {};
        if (o.imageSet !== 'none') field2(o, 'imageSet', 'imagesets');
        field2(o, 'team', 'teams');
        if (node.component === 'racechart') field2(o, 'chartDesign', 'chartdesigns');
      }
      if (Array.isArray(node.children)) node.children.forEach((n: unknown) => walk(n, depth + 1));
    };
    walk(doc?.root);
  };
  const widgets = (list: SF.Widget[] | undefined, withDesign: boolean) =>
    (list || []).forEach((w: SF.Widget) => {
      const o = w && w.opt;
      if (!o) return;
      if (o.composition) composition(o.composition);
      if (o.imageSet !== 'none') field2(o, 'imageSet', 'imagesets'); // ('none' means "no avatars": not a link, kept as it is)
      field2(o, 'team', 'teams'); // (a widget fixed to one team, like those embedded in a composition)
      if (w.type === 'racechart') field2(o, 'chartDesign', 'chartdesigns');
      if (withDesign && o.design !== 'none') field2(o, 'design', 'rowdesigns');
    });
  if (['slotcars', 'drivers', 'teams'].includes(entity)) field('raceClass', 'raceclasses');
  const classRefs = (p: any) => {
    // any: a Multi-Class system, or a session's copy of one, as stored
    (p?.classes || []).forEach((c: unknown) => field2(c, 'id', 'raceclasses'));
    (p?.driverClasses || []).forEach((c: unknown) => {
      field2(c, 'driverId', 'drivers');
      field2(c, 'classId', 'raceclasses');
    });
  };
  if (entity === 'multiclasssystems') classRefs(row);
  if (entity === 'racesetups') {
    field('multiClass', 'multiclasssystems');
    field('resourceSystem', 'resourcesystems');
  }
  if (entity === 'sessions') {
    classRefs(row.multiclass);
    // Overall identity links are registered below. Register every field once:
    // importing twice would try to remap an already imported id and clear it.
    (row.standings || []).forEach((r: any) => {
      // any: a row of a session's standings, as stored (its drivers and stints are not in SF.Standing)
      field2(r, 'raceClass', 'raceclasses');
      field2(r, 'bestBy', 'drivers');
      (r.drivers || []).forEach((d: unknown) => field2(d, 'driverId', 'drivers'));
      (r.stints || []).forEach((d: unknown) => field2(d, 'driverId', 'drivers'));
    });
    for (const r of [...(row.classStandings || []), ...(row.heatResults || []).flatMap((h: SF.HeatResult) => h.rows || [])]) {
      field2(r, 'raceClass', 'raceclasses');
      field2(r, 'driverId', 'drivers');
      field2(r, 'carId', 'slotcars');
      field2(r, 'teamId', 'teams');
      field2(r, 'bestBy', 'drivers');
      (r.drivers || []).forEach((d: unknown) => field2(d, 'driverId', 'drivers'));
      (r.stints || []).forEach((d: unknown) => field2(d, 'driverId', 'drivers'));
    }
  }
  if (entity === 'virtualrivalsystems') field('trackId', 'tracks');
  // (2.4.0 review) the track links of a fuel rule, a safety car system and a push and save system go along too; a fuel rule whose pace track
  // did not come along uses a constant amount, as when its track is removed
  if (entity === 'fuelrules' && row.paceTrack)
    out.push({
      entity: 'tracks',
      get: () => row.paceTrack,
      set: (v: string) => {
        row.paceTrack = v;
        if (!v) row.paceSource = 'constant';
      }
    });
  if (entity === 'safetycarsystems') field('safetyTrack', 'tracks');
  if (entity === 'pushsavesystems') field('previewTrack', 'tracks');
  if (entity === 'drivers') field('virtualRivalSystem', 'virtualrivalsystems');
  if (entity === 'racesetups') {
    field('track', 'tracks');
    field('layout', 'layouts');
    field('layout2', 'layouts');
    field('penaltySystem', 'penaltysystems');
    field('damageSystem', 'damagesystems');
    field('fuelRules', 'fuelrules');
    field('tyreWear', 'tyrewearsystems');
    field('safetyCar', 'safetycarsystems');
    field('pushSave', 'pushsavesystems');
    field('bopSystem', 'bopsystems');
    field('tokenSystem', 'tokensystems');
    field('weather', 'weathersystems');
    field('audioSet', 'audiosets');
  }
  if (entity === 'audiosets')
    Object.values<any>(row.calls || {}).forEach(c =>
      // any: an audio set's calls, as stored (checked here)
      ((c && c.lines) || []).forEach((l: any) => {
        // any: a line of a call, as stored (checked here)
        if (l && l.only && l.only.driver)
          out.push({
            entity: 'drivers',
            get: () => l.only.driver,
            set: (v: string) => {
              l.only.driver = v || 'gone';
            }
          });
      })
    ); // ("only for this driver" in a sentence; a driver that did not come along stays a name nobody has, so the sentence is not said for everybody)
  if (entity === 'championships') {
    // (rounds: the track, sessions: the race setup, roster: the driver and the team. What did not come along is empty: see apply)
    (row.rounds || []).forEach((r: { sessions?: unknown[] }) => {
      field2(r, 'track', 'tracks');
      (r.sessions || []).forEach((x: unknown) => field2(x, 'setup', 'racesetups'));
    });
    (row.roster || []).forEach((x: unknown) => {
      field2(x, 'driver', 'drivers');
      field2(x, 'team', 'teams');
    });
  }
  if (entity === 'teams')
    (Array.isArray(row.drivers) ? row.drivers : []).forEach((id: string, i: number) => {
      if (id)
        out.push({
          entity: 'drivers',
          get: () => row.drivers[i],
          set: (v: string) => {
            row.drivers[i] = v;
          }
        });
    }); // (a driver that did not come along leaves the team)
  if (entity === 'layouts') widgets(row.widgets, true);
  if (entity === 'rowdesigns') {
    widgets(row.widgets, false);
    field('classId', 'raceclasses');
  }
  if (entity === 'customwidgets' && row.composition) composition(row.composition);
  if (entity === 'sessions') {
    field('trackId', 'tracks');
    (row.standings || []).forEach((s: SF.Standing) => {
      if (s.driverId)
        out.push({
          entity: 'drivers',
          get: () => s.driverId,
          set: (v: string) => {
            s.driverId = v;
          }
        });
      if (s.carId)
        out.push({
          entity: 'slotcars',
          get: () => s.carId,
          set: (v: string) => {
            s.carId = v;
          }
        });
      if (s.teamId)
        out.push({
          entity: 'teams',
          get: () => s.teamId,
          set: (v: string) => {
            s.teamId = v;
          }
        });
    });
  }
  if (entity === 'sessions') {
    (row.virtualRivals || [])
      .flatMap((x: { rivals?: unknown[] }) => x.rivals || [x])
      .forEach((r: any) => {
        // any: a virtual rival of a session, as stored
        field2(r, 'driverId', 'drivers');
        field2(r.profile, 'trackId', 'tracks');
      });
    (row.rivalClassification || []).forEach((r: unknown) => field2(r, 'driverId', 'drivers'));
  }
  if (entity === 'laps') {
    field('sessionId', 'sessions');
    field('trackId', 'tracks');
    field('driverId', 'drivers');
    field('carId', 'slotcars');
    field('teamId', 'teams');
  } // (the laps of a team race carry the team: the results of that team are made of them)
  return out;
}

// picks: { entity: [ids] }. withDeps: also take what the picked items use. Sessions always take theirs and their laps.
function collect(data: any, picks: SF.TransferPicks | null | undefined, withDeps = true, info: SF.TransferInfo = {}) {
  // any: db.ts's data (SF.DatabaseFile) or a storage reader (sqlite-bulk.ts reader), told apart by whether it has findRecord, a check that does not narrow a union of the two
  // Storage readers can resolve only the selected records, without loading the catalogue.
  const find = (e: string, id: string) =>
    typeof data.findRecord === 'function' ? data.findRecord(e, id) : (data[e] || []).find((r: { id: string }) => r.id === id);
  const laps = (id: string) =>
    typeof data.lapsFor === 'function' ? data.lapsFor(id) : (data.laps || []).filter((l: SF.Lap) => l.sessionId === id);
  const tyres = (compound: string) =>
    typeof data.tyresFor === 'function'
      ? data.tyresFor(compound)
      : (data.tyrewearsystems || []).filter((s: any) => s.tyres && s.tyres[compound]); // any: a Tyre Wear System's tyres, by a computed name (dynamic key)
  const have: Record<string, Map<string, any>> = {}, // any: a row of any kind, as stored
    queue: [string, any, boolean][] = []; // any: a row of any kind, as stored
  const take = (entity: string, row: any, deps: boolean) => {
    // any: a row of any kind, as stored
    const s = have[entity] || (have[entity] = new Map<string, any>()); // any: a row of any kind, as stored
    if (s.has(row.id)) return;
    s.set(row.id, row);
    queue.push([entity, row, deps]);
  };
  Object.entries(picks || {}).forEach(([entity, ids]) => {
    if (!Object.hasOwn(schema, entity)) return;
    (ids || []).forEach((id: string) => {
      const row = find(entity, id);
      if (row) take(entity, row, withDeps || entity === 'sessions');
    });
  });
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const [entity, row, deps] = queue[cursor];
    if (entity === 'sessions') for (const l of laps(row.id)) take('laps', l, true);
    if (!deps) continue;
    // Deleted catalogue labels still belong to historical results. Carry their
    // frozen definitions so importing a session can remap its class identities.
    if (entity === 'sessions')
      (row.multiclass?.classes || []).forEach((c: { id?: string; name?: string; color?: string; icon?: string }) => {
        if (c.id && !find('raceclasses', c.id)) take('raceclasses', { id: c.id, name: c.name, color: c.color, icon: c.icon }, true);
      });
    // A custom compound is embedded in its Tyre Wear System rather than being
    // a database row. Bring matching systems with a car when dependencies are
    // requested, so importing the car does not silently lose its starting tyre.
    if (entity === 'slotcars' && /^C_[A-F0-9]{16,32}$/.test(row.tyreCompound || '')) {
      for (const s of tyres(row.tyreCompound)) take('tyrewearsystems', s, true);
    }
    refsOf(entity, row).forEach(r => {
      const t = find(r.entity, r.get());
      if (t) take(r.entity, t, true);
    });
  }
  const items: Record<string, any[]> = {}, // any: a row of any kind, as stored
    customFields: Record<string, unknown> = {};
  ORDER.forEach(e => {
    if (!have[e]) return;
    items[e] = [...have[e].values()].map(row => {
      const out = clone(row);
      delete out.paddock;
      delete out.paddockJournal;
      delete out.paddockDelivery;
      if (e === 'sessions') {
        delete out.resourceRunId;
        delete out.saveKey;
      }
      return out;
    });
    const used = new Set<string>();
    items[e].forEach((r: { custom?: object }) => Object.keys(r.custom || {}).forEach(k => used.add(k)));
    const defs = ((data.customFields || {})[e] || []).filter((f: { id: string }) => used.has(f.id));
    if (defs.length) customFields[e] = clone(defs);
  });
  return {
    format: FORMAT,
    fileVersion: FILE_VERSION,
    app: info.app || 'SlotForge Grid',
    appVersion: info.version || '',
    exported: info.date || new Date().toISOString(),
    items,
    customFields
  };
}

// What the picked items use (transitively), apart from the picked items themselves: { entity: [{ id, required }] }. Laps are not listed (they belong to their session).
// required: a picked session cannot do without it.
function dependencies(data: any, picks: SF.TransferPicks | null | undefined) {
  // any: forwarded unchanged to collect (db.ts's data or a storage reader)
  const all = collect(data, picks, true).items,
    forced = collect(data, { sessions: (picks && picks.sessions) || [] }, false).items,
    out: Record<string, { id: string; required: boolean }[]> = {};
  ORDER.forEach(e => {
    if (e === 'laps' || !all[e]) return;
    const mine = new Set<string>((picks && picks[e]) || []),
      need = new Set<string>((forced[e] || []).map((r: { id: string }) => r.id)),
      list = all[e].filter((r: { id: string }) => !mine.has(r.id)).map((r: { id: string }) => ({ id: r.id, required: need.has(r.id) }));
    if (list.length) out[e] = list;
  });
  return out;
}

// a file from SlotForge Timing without the items that are left out (the file itself is not changed)
function forDigital(bundle: any) {
  // any: imported file, checked by check()
  if (!bundle || typeof bundle !== 'object' || !fromTiming(bundle) || !bundle.items || typeof bundle.items !== 'object') return bundle;
  const items = { ...bundle.items };
  TIMING_SKIPS.forEach(e => delete items[e]);
  return { ...bundle, items };
}
const SKIP_WORDS: Record<string, string> = {
  rotationsetups: 'lane rotations',
  racesetups: 'race setups',
  championships: 'championships',
  sessions: 'results',
  laps: 'laps'
};
const titleOf = (entity: string, row: any) => {
  // any: a row of any kind, read by a computed name (dynamic key)
  const k = schema[entity] && schema[entity].title;
  return k
    ? k
        .map((x: string) => row[x])
        .filter((x?: string | number) => x !== undefined && x !== '')
        .join(' ')
    : '';
};

// (SlotForge Grid) a digital car changes lanes: a track from SlotForge Timing comes in with its one length, without lane lengths (a track with
// lane lengths only: their mean, the rule of shared-library-results.ts meanLength), and a race setup without distances per lane (every car drives
// the same distance). For a copy (apply) and for Replace mine (plan) alike.
function digital(e: string, row: Record<string, any>) {
  // any: a row of an imported file, its lane fields read and removed by name
  if (e === 'tracks') {
    if (!(Number(row.length) > 0)) {
      const mean = meanOfLanes(row.laneLengths);
      if (mean) row.length = mean;
    }
    for (const k of ['laneModifier', 'outsideLane', 'laneSpacing', 'netTurns', 'laneLengths']) delete row[k];
  }
  if (e === 'racesetups') for (const k of ['distanceMode', 'laneDistances']) delete row[k];
  return row;
}
// (SlotForge Grid) the fields SlotForge Timing does not have: a file from Timing never has them, so Replace mine keeps mine
const GRID_ONLY: Record<string, string[]> = {
  tracks: ['cars'],
  slotcars: ['carreraSpeed', 'carreraBrake', 'carreraTank', 'carreraProgrammed']
};

// is this a file of ours? -> { ok, error, summary: { entity: { count, names } } }
type TransferCheck = {
  ok: boolean;
  error?: string;
  summary?: Record<string, { count: number; names: string[] }>;
  /** a file from SlotForge Timing, and what of it is left out */
  fromTiming?: boolean;
  note?: string;
};
function check(bundle: any): TransferCheck {
  // any: imported file, checked below
  if (!bundle || typeof bundle !== 'object' || (bundle.format !== FORMAT && !fromTiming(bundle)))
    return { ok: false, error: 'This is not an export file from SlotForge Grid or SlotForge Timing.' };
  if (!(bundle.fileVersion <= FILE_VERSION))
    return { ok: false, error: 'This file comes from a newer version of the app. Update the app first.' };
  if (!bundle.items || typeof bundle.items !== 'object') return { ok: false, error: 'The file is empty.' };
  const summary: Record<string, { count: number; names: string[] }> = {};
  const timing = fromTiming(bundle),
    left: string[] = [];
  // (a Timing file can hold kinds Grid has no more, as lane rotations: they are named in the note too)
  for (const e of timing ? [...ORDER, ...TIMING_SKIPS.filter(k => !ORDER.includes(k))] : ORDER) {
    const list = bundle.items[e];
    if (list === undefined) continue;
    if (timing && TIMING_SKIPS.includes(e)) {
      if (Array.isArray(list) && list.length) left.push(e);
      continue;
    }
    if (!Array.isArray(list) || list.some(r => !r || typeof r !== 'object' || Array.isArray(r) || typeof r.id !== 'string' || !r.id.trim()))
      return { ok: false, error: `The file is damaged (${e}).` };
    if (new Set<unknown>(list.map(r => r.id)).size !== list.length)
      return { ok: false, error: `The file contains duplicate identities (${e}).` };
    if (e === 'sessions' && list.some(r => !Array.isArray(r.standings)))
      return { ok: false, error: 'The file is damaged (sessions without results).' };
    if (list.length) summary[e] = { count: list.length, names: list.slice(0, 12).map(r => titleOf(e, r)) };
  }
  const note = left.length
    ? `From SlotForge Timing: ${left
        .sort((a, b) => TIMING_SKIPS.indexOf(a) - TIMING_SKIPS.indexOf(b))
        .map(e => SKIP_WORDS[e] || e)
        .join(', ')} are not imported (they belong to lane racing).`
    : '';
  return Object.keys(summary).length
    ? { ok: true, summary, ...(timing ? { fromTiming: true, note } : {}) }
    : { ok: false, error: timing && left.length ? note + ' Nothing else is in the file.' : 'The file has nothing to import.' };
}

// Adds everything in the bundle to the database as new copies (new ids; links between the copies are kept; a clash of names gets "(imported)").
// All or nothing: a damaged file that fails halfway leaves the database as it was.
function apply(
  db: { data: SF.DatabaseFile; touch?: (row: unknown) => void; saveNow?: () => void; save?: () => void }, // (db.ts's Database, or sqlite-bulk.ts's stand-in: its data and saveNow)
  bundle: any, // any: imported file, checked by check()
  // others: rows that are already there besides db.data, for the clash of names (the shared library's cars, when the import goes into the
  // library through an empty table: shared-library-import.ts prepare)
  o: { others?: Record<string, unknown[] | undefined> } = {}
) {
  const c = check(bundle);
  if (!c.ok) throw new Error(c.error);
  bundle = forDigital(bundle);
  const d = db.data,
    map = Object.create(null),
    counts: Record<string, number> = {},
    had: Record<string, number> = {};
  ORDER.forEach(e => {
    map[e] = Object.create(null);
    had[e] = d[e].length;
    // (2.4.0, Backup Vault: bundle.keep[e][file id] = the id it gets: an item of mine it is linked to (skipped or replaced), or the id chosen
    // beforehand for a copy, so a replaced item can be linked to the copies)
    const keep = bundle.keep && bundle.keep[e];
    if (keep && typeof keep === 'object') Object.keys(keep).forEach(k => typeof keep[k] === 'string' && keep[k] && (map[e][k] = keep[k]));
  });
  const hadFields = Object.entries<SF.DbCustomField[]>(d.customFields).map(([e, list]): [string, number] => [e, list.length]);
  const rollback = () => {
    ORDER.forEach(e => {
      d[e].length = had[e];
    });
    hadFields.forEach(([e, n]) => {
      d.customFields[e].length = n;
    });
  };
  try {
    const fieldMap = Object.create(null); // custom field ids of the file -> ours
    Object.entries<any>(bundle.customFields || {}).forEach(([e, defs]) => {
      // any: imported file, checked here
      if (!schema[e] || !Array.isArray(defs)) return;
      defs.forEach(f => {
        if (!f || typeof f !== 'object') return;
        const mine =
          d.customFields[e].find((x: { label?: string; type?: string }) => x.label === f.label && x.type === f.type) ||
          (d.customFields[e].push({
            id: crypto.randomUUID().slice(0, 8),
            label: f.label,
            type: f.type,
            options: clone(f.options || []),
            group: groupOf(e, f.group)
          }),
          d.customFields[e][d.customFields[e].length - 1]);
        (fieldMap[e] = fieldMap[e] || Object.create(null))[f.id] = mine.id;
      });
    });
    // (2.5.2, follow-up audit) a race rescued to a file is skipped, with its laps, when that same race was saved here after all (its race key)
    const rescuedHere = new Set<unknown>(),
      savedKey =
        typeof d.savedKey === 'function'
          ? d.savedKey
          : (k: string) => d.sessions.some((x: SF.Session) => x.saveKey === k) || (d.deletedSaveKeys || []).includes(k);
    for (const e of ORDER) {
      for (const src of bundle.items[e] || []) {
        if (e === 'sessions' && typeof src.rescueKey === 'string' && src.rescueKey && savedKey(src.rescueKey)) {
          rescuedHere.add(src.id);
          continue;
        }
        if (e === 'laps' && rescuedHere.has(src.sessionId)) continue;
        const row = clone(src);
        delete row.paddock;
        delete row.paddockJournal;
        delete row.paddockDelivery;
        if (e === 'sessions') {
          delete row.resourceRunId;
          delete row.saveKey;
        }
        if (e === 'tracks' && Object.hasOwn(row, 'trackDesign')) row.trackDesign = TrackDesign.validateSaved(row.trackDesign);
        digital(e, row);
        const oldId = row.id;
        row.id = map[e][oldId] && !d[e].some((x: { id: string }) => x.id === map[e][oldId]) ? map[e][oldId] : crypto.randomUUID();
        map[e][oldId] = row.id;
        refsOf(e, row).forEach(r => r.set(map[r.entity] && map[r.entity][r.get()] !== undefined ? map[r.entity][r.get()] : ''));
        if (e === 'racesetups') {
          RaceLimit.upgrade(row);
          RaceLimit.upgradeScoring(row);
        } // (a file made before 1.62.0 may hold a Timed race: that is a Race limited by a time now; one from before 1.65.0 has heats of a time that count laps or points)
        if (e === 'teams') row.drivers = (Array.isArray(row.drivers) ? row.drivers : []).filter(Boolean);
        if (e === 'championships') row.roster = (Array.isArray(row.roster) ? row.roster : []).filter((x: any) => x && x.driver); // any: imported file, checked here (a driver that did not come along is not in the roster)
        if (e === 'sessions' && row.champ) {
          const m = map.championships[row.champ.id];
          if (m) row.champ.id = m;
          else delete row.champ;
        } // (a race that counted for a championship that did not come along is a normal race)
        if (row.custom) {
          const m: Record<string, unknown> = {};
          Object.entries<unknown>(row.custom).forEach(([k, v]) => {
            if (fieldMap[e] && fieldMap[e][k]) m[fieldMap[e][k]] = v;
          });
          row.custom = m;
        } else row.custom = {};
        // a clash of titles (the whole title: a car is brand + make + model) is marked on the last part that has text
        const parts =
            e === 'sessions' || e === 'laps'
              ? []
              : (schema[e].title || []).filter((k: string) => typeof row[k] === 'string' && row[k] !== ''),
          title = parts.length ? titleOf(e, row) : '';
        if (title && [...d[e], ...((o.others && o.others[e]) || [])].some((x: unknown) => titleOf(e, x) === title))
          row[parts[parts.length - 1]] += ' (imported)';
        d[e].push(row);
        counts[e] = (counts[e] || 0) + 1;
      }
    }
  } catch {
    rollback();
    throw new Error('Nothing was imported: the file is damaged.');
  }
  // (audit 2026-11) laps imported for a car that was already here count on its lap counters (service reminders), as a saved race does; a car that came in
  // with the file brings its own counters
  const counted = [];
  try {
    const CarStats = require('./renderer/carstats.js'),
      dateOf = new Map<string, string | undefined>(d.sessions.slice(had.sessions).map((x: SF.Session) => [x.id, x.date]));
    const old = new Map<string, any>(d.slotcars.slice(0, had.slotcars).map((c: SF.Slotcar) => [c.id, c])); // any: a car of db.ts's data, its lap counters added to as numbers (SF.Slotcar has them as Num)
    const replaced = new Set<unknown>(Array.isArray(bundle.replaced) ? bundle.replaced : []);
    for (const l of d.laps.slice(had.laps)) {
      const car = old.get(l.carId);
      if (!car || replaced.has('slotcars:' + car.id)) continue;
      counted.push([car, car.lapsSinceService, car.lapsDriven]);
      if (CarStats.afterService(car, l, dateOf.get(l.sessionId) || l.date)) car.lapsSinceService = CarStats.sinceOf(car) + 1;
      car.lapsDriven = (car.lapsDriven || 0) + 1;
      if (db.touch) db.touch(car);
    }
  } catch {
    /* the counters are a convenience: the import itself stands */
  }
  try {
    (db.saveNow || db.save)!.call(db); // (the Database has save, the stand-in saveNow)
  } catch (x) {
    for (const [car, since, driven] of counted.reverse()) {
      car.lapsSinceService = since;
      car.lapsDriven = driven;
    }
    rollback();
    throw x;
  } // (1.61.2: written at once even when the database writes its changes in the background: all or nothing)
  if (counts.laps === undefined) delete counts.laps;
  return counts;
}

// (2.4.0, SlotForgeRestyle.md "Backup Vault") Import: which items of a file are already here. existing: { entity: [{ id, ...the keys of its title }] }
// -> [{ e, id, title, match: { id, title } | null, how: 'id' | 'name' }]: the same identity (a file made from this database), or else the same name
const MATCHED = (e: string) => e !== 'laps';
function matches(bundle: any, existing: Record<string, SF.RecordBase[] | undefined> | null | undefined) {
  // any: imported file, checked by check()
  const timing = !!bundle && fromTiming(bundle);
  bundle = forDigital(bundle);
  const out = [];
  for (const e of ORDER) {
    if (!MATCHED(e)) continue;
    const mine = (existing && existing[e]) || [];
    for (const row of (bundle.items && bundle.items[e]) || []) {
      const title = e === 'sessions' ? [row.setupName, row.date].filter(Boolean).join(' · ') : titleOf(e, row),
        byId = mine.find((x: SF.RecordBase) => x.id === row.id),
        byName = !byId && e !== 'sessions' && title ? mine.find((x: SF.RecordBase) => titleOf(e, x) === title) : null,
        m = byId || byName;
      out.push({
        e,
        id: row.id,
        title,
        match: m ? { id: m.id, title: e === 'sessions' ? [m.setupName, m.date].filter(Boolean).join(' · ') : titleOf(e, m) } : null,
        how: byId ? 'id' : byName ? 'name' : '',
        // (a slotcar from SlotForge Timing with the name of one that is here is that car: skipped unless chosen, so it is not doubled)
        ...(timing && e === 'slotcars' && byName ? { suggest: 'skip' } : {})
      });
    }
  }
  return out;
}
// The import as chosen: choices['e:id'] = 'copy' (the standard), 'replace' (an item that is already here takes the file's content) or 'skip'.
// -> { bundle: what is added (with keep: links to my items, and the ids of the copies chosen now), replace: [{ e, id (mine), row (the file's, its
// links pointing at the ids it gets) }], skipped }. newId: makes an id (crypto.randomUUID). A sessions or a lap is never replaced.
function plan(
  bundle: any, // any: imported file, checked by check()
  list: ReturnType<typeof matches>,
  choices: Record<string, string> | null | undefined,
  newId = (): string => crypto.randomUUID()
) {
  const b = clone(forDigital(bundle)),
    keep: Record<string, Record<string, string>> = {},
    drop: Record<string, Set<unknown>> = {},
    replace = [];
  let skipped = 0;
  for (const m of list) {
    const how = (choices && choices[m.e + ':' + m.id]) || ('suggest' in m && m.suggest) || 'copy';
    ((keep[m.e] = keep[m.e] || {}), (drop[m.e] = drop[m.e] || new Set<unknown>()));
    if (how === 'skip') {
      drop[m.e].add(m.id);
      skipped++;
      if (m.match) keep[m.e][m.id] = m.match.id;
    } else if (how === 'replace' && m.match && m.e !== 'sessions') {
      drop[m.e].add(m.id);
      keep[m.e][m.id] = m.match.id;
      replace.push({ e: m.e, id: m.match.id, from: m.id });
    } else keep[m.e][m.id] = newId();
  }
  for (const e of Object.keys(drop)) if (b.items[e]) b.items[e] = b.items[e].filter((r: { id: string }) => !drop[e].has(r.id));
  // the laps of a session that is skipped go with it
  const goneSessions = drop.sessions || new Set<unknown>();
  if (goneSessions.size && b.items.laps) b.items.laps = b.items.laps.filter((l: SF.Lap) => !goneSessions.has(l.sessionId));
  // (2.5.2) a rescued results file names the links it keeps as they are (its drivers, car and track, which are not in the file); the choices win
  if (bundle.keep && typeof bundle.keep === 'object')
    for (const [e, ids] of Object.entries<unknown>(bundle.keep))
      if (ids && typeof ids === 'object')
        for (const [k, v] of Object.entries<any>(ids))
          // any: imported file, checked here
          if (typeof v === 'string' && !(keep[e] && keep[e][k])) (keep[e] = keep[e] || {})[k] = v;
  b.keep = keep;
  b.replaced = replace.map(r => r.e + ':' + r.id); // (follow-up audit: a replaced car brings its own lap counts)
  const timing = fromTiming(bundle);
  const rows = replace.map(r => {
    const row = digital(r.e, clone((bundle.items[r.e] || []).find((x: { id: string }) => x.id === r.from)));
    delete row.id;
    delete row.paddock;
    delete row.paddockJournal;
    delete row.paddockDelivery;
    delete row.custom;
    refsOf(r.e, row).forEach(ref => ref.set((keep[ref.entity] && keep[ref.entity][ref.get()]) || ''));
    // (2.4.0 review) as for a copy: a driver that did not come along leaves the team and the roster, an older race setup is brought up to date
    if (r.e === 'teams') row.drivers = (Array.isArray(row.drivers) ? row.drivers : []).filter(Boolean);
    if (r.e === 'championships') row.roster = (Array.isArray(row.roster) ? row.roster : []).filter((x: any) => x && x.driver); // any: imported file, checked here
    if (r.e === 'racesetups') {
      RaceLimit.upgrade(row);
      RaceLimit.upgradeScoring(row);
    }
    // (a setting the file does not have is empty there: mine is emptied too, so it ends up the same as the file's)
    // (a file from SlotForge Timing does not know the fields of Grid alone: those stay mine)
    ((schema[r.e] && schema[r.e].fields) || []).forEach((f: { key: string; type?: string }) => {
      if (!Object.hasOwn(row, f.key) && !(timing && (GRID_ONLY[r.e] || []).includes(f.key))) row[f.key] = f.type === 'members' ? [] : '';
    });
    return { e: r.e, id: r.id, row };
  });
  return { bundle: b, replace: rows, skipped };
}

module.exports = { FORMAT, TIMING_FORMATS, ORDER, forDigital, collect, dependencies, check, apply, titleOf, refsOf, matches, plan };
type TransferModule = {
  FORMAT: typeof FORMAT;
  TIMING_FORMATS: typeof TIMING_FORMATS;
  forDigital: typeof forDigital;
  ORDER: typeof ORDER;
  collect: typeof collect;
  dependencies: typeof dependencies;
  check: typeof check;
  apply: typeof apply;
  titleOf: typeof titleOf;
  refsOf: typeof refsOf;
  matches: typeof matches;
  plan: typeof plan;
}; // (the module as main.ts requires it)
export type { TransferModule }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3; the type is exported for main.ts)
