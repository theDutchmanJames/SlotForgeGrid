// SQLite storage keeps an empty object inside a record (a car captured from the shared library has `technical: {}` when no technical
// field is filled in). A record's fields are stored one row per value with the record's shape beside them; a read of part of a record
// (sqlite-catalogue read with { exact: true }: the race's delivery original and guard, sqlite-outbox) must rebuild that part from the shape,
// or an empty object disappears, the race's original no longer matches the copy the shared library accepted, and that copy is never judged
// current. A plain read stays quick (no frame: car and list reads, guarded in history-read.test.ts).
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const Database = require('../db'),
  { migrateCopy } = require('../sqlite-migration'),
  { forkCopy, WorkingStore } = require('../sqlite-working'),
  Cat = require('../sqlite-catalogue');

test('an exact read of part of a SQLite record keeps its empty objects; the delivery guard reads exactly', (t: import('node:test').TestContext) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-empty-objects-')),
    file = path.join(dir, 'slotforge-timing.json');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = new Database(file);
  const delivery = {
    transport: 'engine',
    engineOriginals: {
      op1: {
        session: {
          id: 's1',
          paddockJournal: { captures: { c1: { name: 'Car', configuration: { carId: 'x', technical: {}, components: [] } } } }
        },
        laps: []
      }
    },
    guard: { version: 1, operations: [] },
    empty: {}
  };
  db.saveNow();
  migrateCopy({ source: file, destination: path.join(dir, 'copy') });
  forkCopy(path.join(dir, 'copy'), path.join(dir, 'work'));
  const store = new WorkingStore(path.join(dir, 'work'));
  try {
    store.transaction(() => store.putRecord('sessions', 's1', 0, { id: 's1', setupName: 'Race', evidence: delivery, note: {} }));
    assert.deepEqual(store.get('sessions', 's1').value.evidence, delivery, 'the whole record keeps them');
    const exact = (parts: string[], id = 's1') => Cat.read(store, 'sessions', id, parts, { exact: true });
    const originals = exact(['evidence', 'engineOriginals']);
    assert.deepEqual(originals.op1.session.paddockJournal.captures.c1.configuration.technical, {}, 'an empty object inside');
    assert.deepEqual(originals, delivery.engineOriginals);
    assert.deepEqual(exact(['evidence']), delivery);
    assert.deepEqual(exact(['evidence', 'empty']), {}, 'an empty object itself');
    assert.deepEqual(exact(['note']), {});
    assert.equal(exact(['missing']), undefined, 'a field that is not there stays undefined');
    assert.equal(exact(['evidence', 'missing']), undefined);
    assert.equal(exact(['evidence', 'guard', 'version', 'deeper']), undefined, 'a path through a value');
    assert.equal(exact(['note'], 'nope'), undefined, 'a record that is not there');
    assert.equal(exact(['setupName']), 'Race', 'a value');
    // the outbox reads a race's original evidence exactly (sqlite-outbox guard)
    assert.match(
      fs.readFileSync(path.join(__dirname, '..', 'sqlite-outbox.ts'), 'utf8'),
      /C\.read\(s, 'sessions', row\.owner\.slice\(8\), \['paddockDelivery', k\], \{ exact: true \}\)/
    );
  } finally {
    store.close();
  }
});
