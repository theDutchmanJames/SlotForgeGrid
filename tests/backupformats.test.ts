'use strict';
// SlotForge Digital: its native SQLite backups and its shared-library backups have formats of their own, and a backup of SlotForge Timing in
// either format is refused with the words of a Timing JSON backup (Export in Timing, Import here), as backup.ts refuses those.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const Backup = require('../backup.js');
const Bulk = require('../sqlite-bulk.js');
const Shared = require('../shared-library-backup.js');

const TIMING_WORDS = /This is a backup of SlotForge Timing\. SlotForge Digital does not restore it: in Timing, use Export/;

const folder = (manifest: Record<string, unknown>) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-backup-format-'));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(dir, 'snapshot.sqlite'), '');
  fs.writeFileSync(path.join(dir, 'library.sfpbackup'), '');
  return dir;
};

test('Digital writes backups of its own formats', () => {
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
  assert.ok(has(code('storage-activation.js'), "require('./backup').refuseTiming(manifest.format);"));
});
