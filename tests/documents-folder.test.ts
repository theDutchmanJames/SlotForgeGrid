'use strict';
// Grid opens when Windows gives no Documents folder (a redirected or missing folder, a restricted account): Electron's getPath('documents')
// throws there, and Grid stopped with "Failed to get 'documents' path". main.ts documentsFolder() falls back to the home folder, then the profile.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const main = fs.readFileSync(path.join(__dirname, '..', 'main.ts'), 'utf8');
const source = (main.match(/^function documentsFolder\(\) \{[\s\S]*?\n\}/m) || [])[0];

function folderWith(paths: Record<string, string | null>) {
  const app = {
    getPath(name: string) {
      const p = paths[name];
      if (!p) throw new Error(`Failed to get '${name}' path`);
      return p;
    }
  };
  const js = String(source).replace(' as const', '');
  return vm.runInNewContext(js + '\ndocumentsFolder();', { app });
}

test('the Documents folder when Windows gives it; else the home folder; else the profile', () => {
  assert.ok(source, 'main.ts has documentsFolder()');
  assert.equal(folderWith({ documents: 'D', home: 'H', userData: 'U' }), 'D');
  assert.equal(folderWith({ documents: null, home: 'H', userData: 'U' }), 'H');
  assert.equal(folderWith({ documents: null, home: null, userData: 'U' }), 'U');
});

test('main.ts never asks Electron for the Documents folder directly', () => {
  assert.equal((main.match(/getPath\('documents'\)/g) || []).length, 0);
  assert.equal(
    (main.match(/documentsFolder\(\)/g) || []).length,
    4,
    'the backups, the rescued results, the diagnostics, and the function itself'
  );
});
