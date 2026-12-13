// A complete backup: the whole database in one file (every item, layout, picture, setting, session and lap), and restoring it.
const schema = require('./schema');
const MARK = 'slotforge-digital-backup'; // (the old id on purpose: backups made before the app was called Grid still restore)
// (SlotForge Grid) a backup of SlotForge Timing is a whole lane-racing database: it is not restored here (Export in Timing, Import here)
const TIMING_MARKS = ['slotforge-timing-backup', 'slot-lap-timer-backup'];
// ... and so are its native SQLite backups and its shared-library backups (sqlite-bulk.ts and shared-library-backup.ts: Grid has its own formats)
const TIMING_FORMATS = ['slotforge-timing-sqlite-backup', 'slotforge-timing-shared-backup'];
const TIMING_REFUSAL =
  'This is a backup of SlotForge Timing. Grid does not restore it: in Timing, use Export for the drivers, cars, tracks and systems you want, and Import that file here.';
// a native or shared-library backup of Timing (format: its manifest's format) is refused with the words of a Timing JSON backup
function refuseTiming(format: unknown) {
  if (TIMING_FORMATS.includes(String(format))) throw Error(TIMING_REFUSAL);
}
const SAFE_ID = /^[\w-]{1,64}$/; // the ids of custom fields are made by the app (8 hex digits); anything else in a file could add HTML to a screen
const plain = (x: unknown) => typeof x === 'object' && x !== null && !Array.isArray(x);

// info: { version } the app version that makes the backup
function make(data: unknown, info: { version?: string } = {}) {
  return { app: MARK, appVersion: info.version || '', date: new Date().toISOString(), data };
}

// Is this a backup file from this app? On success: a summary with the number of items per kind.
function check(bundle: any) {
  // any: parsed JSON (a backup file, checked here)
  if (bundle && typeof bundle === 'object' && TIMING_MARKS.includes(bundle.app)) return { ok: false, error: TIMING_REFUSAL };
  if (!bundle || typeof bundle !== 'object' || bundle.app !== MARK)
    return { ok: false, error: 'This is not a backup file from this app. (Items exported with Export are added with Import instead.)' };
  const d = bundle.data;
  if (!plain(d)) return { ok: false, error: 'The backup file is damaged: it has no data.' };
  for (const name of Object.keys(schema)) {
    if (d[name] === undefined) continue;
    if (!Array.isArray(d[name])) return { ok: false, error: `The backup file is damaged: "${name}" is not a list.` };
    if (!d[name].every(plain)) return { ok: false, error: `The backup file is damaged: "${name}" has an item that cannot be read.` };
    if (!d[name].every(r => typeof r.id === 'string' && r.id))
      return { ok: false, error: `The backup file is damaged: "${name}" has an item without an identity.` };
    if (new Set<unknown>(d[name].map(r => r.id)).size !== d[name].length)
      return { ok: false, error: `The backup file is damaged: "${name}" has two items with the same identity.` };
  }
  if (d.settings !== undefined && !plain(d.settings))
    return { ok: false, error: 'The backup file is damaged: the settings are not readable.' };
  if (
    d.customFields !== undefined &&
    !(
      plain(d.customFields) &&
      Object.values<unknown>(d.customFields).every(
        list => Array.isArray(list) && list.every(f => plain(f) && typeof f.id === 'string' && SAFE_ID.test(f.id))
      )
    )
  )
    return { ok: false, error: 'The backup file is damaged: the custom fields are not readable.' };
  const counts: Record<string, number> = {};
  for (const name of Object.keys(schema)) if (Array.isArray(d[name]) && d[name].length) counts[name] = d[name].length;
  return {
    ok: true,
    date: bundle.date || '',
    appVersion: bundle.appVersion || '',
    counts,
    laps: Array.isArray(d.laps) ? d.laps.length : 0
  };
}

module.exports = { make, check, MARK, TIMING_FORMATS, TIMING_REFUSAL, refuseTiming };
type BackupModule = { make: typeof make; check: typeof check; MARK: typeof MARK }; // (the module as main.ts requires it)
export type { BackupModule }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3; the type is exported for main.ts)
