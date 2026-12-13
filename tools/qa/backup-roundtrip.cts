'use strict';
// npm run test:backup-roundtrip:electron
// The backup round trip in the real app, off-screen (offscreen.cjs), every profile and shared library in a temporary folder:
//   1. profile A: a track, drivers, a car, settings and two races with laps; Back up makes a complete backup; Timing's backups (fixtures/backup)
//      are refused;
//   2. profile B (clean): Restore the shared library from that backup, restart: the tracks, drivers, cars, races, laps and settings are all back,
//      and the restore left no copy of the library and no staged database behind;
//   3. profile C (clean): the same with the backup as SlotForge Digital wrote it before the formats were renamed (Timing's format ids, named
//      SlotForge-Digital-auto-..., in "SlotForge Digital backups"): Grid's own, so it restores the same way.
// Exit code 0 when every check passes. The run folder is removed after a pass (kept after a failure: its path is printed).
const { spawn } = require('node:child_process'),
  crypto = require('node:crypto'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..'),
  FIXTURES = path.join(__dirname, 'fixtures', 'backup');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-backup-qa-'));
const say = (...a: unknown[]) => console.log('[backup-roundtrip]', new Date().toISOString().slice(11, 19), ...a);
const read = (f: string) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  } catch {
    return null;
  }
};
function phase(name: string, profile: string, backup: string, label = name) {
  return new Promise<number | null>(resolve => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_OPTIONS: `--require "${path.join(__dirname, 'offscreen.cjs').split(path.sep).join('/')}"`,
      SF_QA_LOCALAPPDATA: path.join(dir, profile + '-local'),
      SF_NO_AUTO_BACKUP: '1',
      SF_NO_UPDATE_CHECK: '1',
      SF_BACKUP_QA: JSON.stringify({
        phase: name,
        dir: path.join(dir, label),
        appData: path.join(dir, profile),
        backup,
        fixtures: FIXTURES
      })
    };
    delete env.SF_QA_REAL_LOCALAPPDATA;
    delete env.SF_QA_AUTO_BACKUP;
    fs.mkdirSync(path.join(dir, label), { recursive: true });
    fs.mkdirSync(path.join(dir, profile + '-local'), { recursive: true });
    const c = spawn(
      process.execPath,
      [path.join(ROOT, 'tools', 'node-ts.cts'), '--electron', path.join(__dirname, 'backup-roundtrip-electron.cts')],
      {
        cwd: ROOT,
        env,
        stdio: ['ignore', 'pipe', 'pipe']
      }
    );
    const out = fs.createWriteStream(path.join(dir, label + '.log'));
    c.stdout!.on('data', (d: Buffer) => out.write(d));
    c.stderr!.on('data', (d: Buffer) => out.write(d));
    c.on('exit', (code: number | null) => (say(label, 'in profile', profile, 'exit', code), resolve(code)));
  });
}
// the backup as SlotForge Digital wrote it before 2026-12-12: Timing's format ids, its name and folder (the checksums follow the changed manifest)
function asOldDigital(source: string) {
  const target = path.join(dir, 'backups', 'SlotForge Digital backups', 'SlotForge-Digital-auto-2026-12-12-142007.slotforge-backup');
  fs.cpSync(source, target, { recursive: true });
  const inner = path.join(target, 'timing-private.sqlite-backup', 'manifest.json'),
    outer = path.join(target, 'manifest.json');
  fs.writeFileSync(
    inner,
    JSON.stringify(
      { ...JSON.parse(fs.readFileSync(inner, 'utf8')), format: 'slotforge-timing-sqlite-backup', appVersion: '2.7.0' },
      null,
      2
    )
  );
  const m = JSON.parse(fs.readFileSync(outer, 'utf8'));
  m.format = 'slotforge-timing-shared-backup';
  m.appVersion = '2.7.0';
  for (const f of m.files)
    if (f.path === 'timing-private.sqlite-backup/manifest.json') {
      const bytes = fs.readFileSync(inner);
      f.bytes = bytes.length;
      f.sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    }
  fs.writeFileSync(outer, JSON.stringify(m, null, 2));
  return target;
}
// keys that change with every open or restore by design
const VOLATILE =
  /^(recoveryId|revision|changeCursor|cursor|updatedAt|lastOpened|windowBounds|window|lastSeen|cacheStamp|libraryRevision|epoch|bindingToken|sharedLibrary)$/;
const strip = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(strip)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .filter(k => !VOLATILE.test(k))
            .map(k => [k, strip((v as Record<string, unknown>)[k])])
        )
      : v;
type Row = { id: string };
function compare(
  a: {
    entities: Record<string, Row[]>;
    settings: Record<string, unknown>;
    history: unknown;
    device?: [string, unknown[][] | null][];
    deslots?: [string, number | null][];
  },
  b: typeof a,
  label: string,
  fails: string[]
) {
  for (const e of ['tracks', 'drivers', 'slotcars', 'sessions', 'laps']) {
    const x = Array.isArray(a.entities[e]) ? a.entities[e] : [],
      y = Array.isArray(b.entities[e]) ? b.entities[e] : [];
    if (!x.length) fails.push(`${label}: the backup has no ${e} to compare`);
    const by = new Map(y.map(r => [r.id, JSON.stringify(strip(r))]));
    const missing = x.filter(r => !by.has(r.id)).length,
      changed = x.filter(r => by.has(r.id) && by.get(r.id) !== JSON.stringify(strip(r))).length;
    say(`${label}: ${e} ${x.length} -> ${y.length} (missing ${missing}, changed ${changed})`);
    if (missing || changed || y.length !== x.length)
      fails.push(`${label}: ${e} did not come back as they were (${x.length} -> ${y.length}, missing ${missing}, changed ${changed})`);
  }
  if (b.settings?.qaBackupMarker !== 'round-trip' || b.settings?.units !== a.settings?.units)
    fails.push(`${label}: the settings did not come back`);
  if (JSON.stringify(a.history) !== JSON.stringify(b.history))
    fails.push(`${label}: the race history differs (${JSON.stringify(a.history)} -> ${JSON.stringify(b.history)})`);
  // (SlotForge Grid) each race as Results opens it keeps the device data of its results, and each car its deslots
  const device = (d: unknown) => JSON.stringify(d);
  if (
    !Array.isArray(a.device) ||
    !a.device.length ||
    !a.device.every(([, rows]) => Array.isArray(rows) && rows.every(r => r[1] && r[2] && r[3] && r[4]))
  )
    fails.push(
      `${label}: the races opened from Results did not have their device data before the backup: ${device(a.device).slice(0, 300)}`
    );
  else if (device(a.device) !== device(b.device))
    fails.push(`${label}: the device data of the races opened from Results did not come back (${device(b.device).slice(0, 300)})`);
  if (!Array.isArray(a.deslots) || !a.deslots.some(([, n]) => n === 12) || device(a.deslots) !== device(b.deslots))
    fails.push(`${label}: the deslots of the car did not come back (${device(a.deslots)} -> ${device(b.deslots)})`);
  say(`${label}: device data of ${Array.isArray(b.device) ? b.device.length : 0} races, deslots ${device(b.deslots)}`);
}
(async () => {
  const fails: string[] = [];
  const backup = path.join(dir, 'backups', 'SlotForge-Grid-qa.slotforge-backup');
  fs.mkdirSync(path.dirname(backup), { recursive: true });
  if ((await phase('make', 'A', backup)) !== 0) fails.push('making the backup failed: see ' + path.join(dir, 'make.log'));
  const made = read('make/make.json');
  if (!made?.backup?.ok || !made.backup.value?.saved) fails.push('Back up did not save a backup: ' + JSON.stringify(made?.backup));
  for (const [f, r] of Object.entries<{ ok: boolean; value?: { ok?: boolean; error?: string }; error?: string }>(made?.refused || {})) {
    const words = r.ok ? r.value?.error || '' : r.error || '';
    if ((r.ok && r.value?.ok !== false) || !/backup of SlotForge Timing/.test(words))
      fails.push(`a Timing backup was not refused as one: ${f} ${JSON.stringify(r)}`);
  }
  const before = read('make/dump-make.json');
  if (!fails.length) {
    for (const [profile, source] of [
      ['B', backup],
      ['C', asOldDigital(backup)]
    ]) {
      const label = profile === 'B' ? 'restore' : 'restore of the old SlotForge Digital backup';
      if ((await phase('restore', profile, source, profile + '-restore')) !== 0) fails.push(`${label}: the restore phase failed`);
      const r = read(profile + '-restore/restore.json');
      if (!r?.relaunch || r.errorBoxes?.length)
        fails.push(`${label}: the restore was not scheduled: ${JSON.stringify({ reply: r?.reply, errors: r?.errorBoxes })}`);
      if ((await phase('after', profile, source, profile + '-after')) !== 0)
        fails.push(`${label}: the app did not start after the restore`);
      const after = read(profile + '-after/dump-after.json'),
        left = read(profile + '-after/after.json')?.leftovers;
      if (!after) fails.push(`${label}: nothing read after the restore`);
      else compare(before, after, label, fails);
      say(`${label}: left in the profile: ${JSON.stringify(left)}`);
      // (the before-restore backup of a clean profile is small; the copy of the backup it restored from, as big as the backup, must be gone)
      if (!left || left.restoreInputs !== 0 || !(left.sharedLibraryRestores < left.backup))
        fails.push(`${label}: the restore left copies behind: ${JSON.stringify(left)}`);
    }
  }
  if (fails.length) {
    fails.forEach(f => say('FAIL', f));
    say('run folder kept:', dir);
    process.exit(1);
  }
  say('PASS');
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(0);
})();
