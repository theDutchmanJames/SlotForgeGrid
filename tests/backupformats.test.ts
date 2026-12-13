'use strict';
// SlotForge Grid: its native SQLite backups and its shared-library backups have formats of their own, and a backup of SlotForge Timing in
// either format is refused with the words of a Timing JSON backup (Export in Timing, Import here), as backup.ts refuses those.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const Backup = require('../backup.js');
const Bulk = require('../sqlite-bulk.js');
const Shared = require('../shared-library-backup.js');

const TIMING_WORDS = /This is a backup of SlotForge Timing\. Grid does not restore it: in Timing, use Export/;

const folder = (manifest: Record<string, unknown>) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-backup-format-'));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(dir, 'snapshot.sqlite'), '');
  fs.writeFileSync(path.join(dir, 'library.sfpbackup'), '');
  return dir;
};

test('Grid writes backups of its own formats', () => {
  assert.equal(Bulk.FORMAT, 'slotforge-digital-sqlite-backup');
  assert.equal(Shared.FORMAT, 'slotforge-digital-shared-backup');
  assert.deepEqual(Backup.TIMING_FORMATS, ['slotforge-timing-sqlite-backup', 'slotforge-timing-shared-backup']);
});

test('a native SQLite backup of Timing is refused, with the words of a Timing JSON backup', () => {
  const words = Backup.check({ app: 'slotforge-timing-backup', data: {} }).error;
  assert.equal(Backup.TIMING_REFUSAL, words, 'the same message as a Timing JSON backup');
  const dir = folder({ format: 'slotforge-timing-sqlite-backup', version: 1, state: 'verified', sha256: 'a'.repeat(64) });
  try {
    assert.throws(() => Bulk.restore(dir, path.join(dir, 'out')), TIMING_WORDS);
    assert.ok(!fs.existsSync(path.join(dir, 'out')), 'nothing restored');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a shared-library backup of Timing is refused, with the words of a Timing JSON backup', async () => {
  const dir = folder({
    format: 'slotforge-timing-shared-backup',
    version: 1,
    state: 'verified',
    backend: 'sqlite',
    files: [{ path: 'library.sfpbackup' }]
  });
  try {
    await assert.rejects(Shared.verify(dir), TIMING_WORDS);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the native restore of main.ts checks the format before it stages anything', () => {
  const { code, has } = require('./source.cts');
  assert.ok(has(code('storage-activation.js'), 'B.refuseTiming(manifest.format, source);'));
});

// (long-run check, 2026-12) Grid's own backups made before the formats were renamed (as SlotForge Digital, until 2026-12-12) carry Timing's format
// ids: they are Grid's by their names (SlotForge-Digital-..., or in Documents\SlotForge Digital backups) and restore; Timing's stay refused.
const sha = (file: string) => require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function oldOwnBackup(parent: string, name: string) {
  const dir = path.join(parent, name),
    inner = path.join(dir, 'timing-private.sqlite-backup');
  fs.mkdirSync(inner, { recursive: true });
  fs.writeFileSync(path.join(dir, 'library.sfpbackup'), 'library bytes');
  fs.writeFileSync(path.join(inner, 'snapshot.sqlite'), 'snapshot bytes');
  // the manifests as SlotForge Digital 2.7.0 wrote them (the shape of the real ones in Documents\SlotForge Digital backups)
  fs.writeFileSync(
    path.join(inner, 'manifest.json'),
    JSON.stringify({
      format: 'slotforge-timing-sqlite-backup',
      version: 1,
      state: 'verified',
      date: '2026-12-12T13:20:08.153Z',
      appVersion: '2.7.0',
      sha256: sha(path.join(inner, 'snapshot.sqlite')),
      records: 5,
      assets: 1
    })
  );
  const files = ['library.sfpbackup', 'timing-private.sqlite-backup/manifest.json', 'timing-private.sqlite-backup/snapshot.sqlite'].map(
    f => ({
      path: f,
      bytes: fs.statSync(path.join(dir, f)).size,
      sha256: sha(path.join(dir, f))
    })
  );
  fs.writeFileSync(
    path.join(dir, 'manifest.json'),
    JSON.stringify({
      format: 'slotforge-timing-shared-backup',
      version: 1,
      state: 'verified',
      appVersion: '2.7.0',
      createdAt: '2026-12-12T13:20:07.000Z',
      backend: 'sqlite',
      sourceId: 'legacy-815b',
      library: { databaseId: 'd', recoveryId: 'r', revision: 1 },
      files
    })
  );
  return dir;
}

test("Grid's own older backups (named SlotForge-Digital-..., or in SlotForge Digital backups) are Grid's, and restore", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-backup-own-'));
  try {
    const auto = oldOwnBackup(path.join(root, 'SlotForge Digital backups'), 'SlotForge-Digital-auto-2026-12-12-142007.slotforge-backup');
    const hand = oldOwnBackup(root, 'SlotForge-Digital-2026-12-12.slotforge-backup');
    const renamed = oldOwnBackup(path.join(root, 'SlotForge Digital backups'), 'before the big race.slotforge-backup');
    for (const dir of [auto, hand, renamed]) {
      const m = await Shared.verify(dir);
      assert.equal(m.format, 'slotforge-timing-shared-backup', path.basename(dir));
      assert.equal(Backup.ownLegacy(path.join(dir, 'timing-private.sqlite-backup')), true, 'the private snapshot inside it too');
      // (the native restore of that snapshot gets past the format: it stops only at the bytes, which are not a database here)
      assert.throws(
        () => Bulk.restore(path.join(dir, 'timing-private.sqlite-backup'), path.join(root, 'out-' + path.basename(dir))),
        (e: Error) => !TIMING_WORDS.test(e.message) && !/Unsupported/.test(e.message)
      );
    }
    assert.equal(Backup.formatOf('slotforge-timing-shared-backup', auto), Shared.FORMAT);
    assert.equal(Backup.formatOf('slotforge-timing-sqlite-backup', path.join(hand, 'timing-private.sqlite-backup')), Bulk.FORMAT);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('...the same backups of Timing (named SlotForge-Timing-..., in SlotForge Timing backups, or any other name) are still refused', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-backup-timing-'));
  try {
    for (const dir of [
      oldOwnBackup(path.join(root, 'SlotForge Timing backups'), 'SlotForge-Timing-auto-2026-12-12-142007.slotforge-backup'),
      oldOwnBackup(root, 'SlotForge-Timing-2026-12-12.slotforge-backup'),
      oldOwnBackup(root, 'my backup.slotforge-backup')
    ]) {
      await assert.rejects(Shared.verify(dir), TIMING_WORDS, path.basename(dir));
      assert.throws(() => Bulk.restore(path.join(dir, 'timing-private.sqlite-backup'), path.join(root, 'out')), TIMING_WORDS);
      assert.equal(Backup.ownLegacy(dir), false);
    }
    assert.ok(!fs.existsSync(path.join(root, 'out')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
