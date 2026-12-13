'use strict';
// (long-run check, 2026-12) a complete backup restores completely: the library restore (library:restore) stages the backup's private part too
// (drivers, tracks, races, laps, settings: timing-private.sqlite-backup), and a finished restore does not leave copies of the library behind.
// The whole round trip in the real app: tools/qa/backup-roundtrip.cts (npm run test:backup-roundtrip:electron).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const Restore = require('../shared-library-restore.js');
const { code, has } = require('./source.cts');

const uuid = () => require('node:crypto').randomUUID();
// a profile with restore folders as restores leave them: an older one, a held one, and the one that is completing now (phase 'restored')
function profileWithRestores() {
  const profile = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-restore-tidy-'))),
    root = path.join(profile, 'shared-library-restores');
  const folder = (id: string, extra: string[] = []) => {
    const dir = path.join(root, id);
    fs.mkdirSync(path.join(dir, 'before'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'source.sfpbackup'), 'x'.repeat(1000));
    fs.writeFileSync(path.join(dir, 'before', 'library.sfpbackup'), 'y'.repeat(1000));
    extra.forEach(f => fs.writeFileSync(path.join(dir, f), '{}'));
    return dir;
  };
  const older = folder(uuid()),
    held = folder(uuid(), ['held-request.json']),
    id = uuid(),
    now = folder(id);
  const result = { databaseId: 'db-2', recoveryId: 'rec-2' };
  fs.writeFileSync(
    path.join(profile, 'shared-library-restore.json'),
    JSON.stringify({
      format: Restore.FORMAT,
      version: 1,
      phase: 'restored',
      request: { databaseId: 'db-1', recoveryId: 'rec-1', revision: 1, operationId: id, source: path.join(now, 'source.sfpbackup') },
      sha256: 'a'.repeat(64),
      sourceId: 'me',
      before: path.join(now, 'before'),
      result
    })
  );
  return { profile, older, held, now, client: { status: async () => result } };
}

test('a completed library restore removes the copy it restored from and older restore folders; the newest before-restore backup and a held restore stay', async () => {
  const p = profileWithRestores();
  try {
    await Restore.complete(p.client, p.profile);
    assert.equal(Restore.read(p.profile).phase, 'complete');
    assert.ok(!fs.existsSync(path.join(p.now, 'source.sfpbackup')), 'the copy of the backup is gone');
    assert.ok(fs.existsSync(path.join(p.now, 'before', 'library.sfpbackup')), 'the before-restore backup stays');
    assert.ok(!fs.existsSync(p.older), 'an older restore folder is gone');
    assert.ok(fs.existsSync(path.join(p.held, 'source.sfpbackup')), 'a held restore keeps everything');
  } finally {
    fs.rmSync(p.profile, { recursive: true, force: true });
  }
});

test('library:restore stages the private part of the backup before the library restore is scheduled', () => {
  const main = code('main.js');
  assert.ok(has(main, 'beforePublish: () => stagePrivateRestore(choice.filePaths[0])'));
  assert.ok(has(main, 'withPrivate: true'));
  // the restore that runs on the next start knows this installation by the private database it staged (its id changes with that database)
  assert.ok(has(code('shared-library-restore.js'), 'A.selected(profile)?.requestId === j.privateRestoreId'));
  assert.ok(has(main, 'Activation.requestNativeRestore(userData, native)'));
  assert.ok(has(main, "path.join(folder, 'timing-private.sqlite-backup')"));
  // the same version in every backup (package.json, as the automatic ones)
  assert.ok(!/backupSnapshot\([^)]*app\.getVersion\(\)/.test(main) && !/bulkStorage\.backup\([^)]*app\.getVersion\(\)/.test(main));
  // the staged copy of a restored private database goes once it is active
  assert.ok(has(code('storage-activation.js'), "fs.rmSync(path.join(root, 'sqlite', 'restore-input-' + pending.id"));
});
