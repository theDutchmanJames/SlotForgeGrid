'use strict';
// (SlotForge Grid) A race opened from Results in shared-library mode keeps its device data: the incidents, sector times, trigger and lane
// changes of each car. The library keeps none of them (its classification has no place for them), so Grid takes them from its own private
// copy of the race, matched by the race's id. Always on a temporary library (fs.mkdtempSync), never the real one.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { SharedLibraryClient, gridOpenOptions } = require('../shared-library-client');
const SAVED = '2026-12-01T18:00:00.000Z',
  CARS = 3;

function place(t: import('node:test').TestContext) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'grid-device-')),
    closers: (() => Promise<unknown>)[] = [];
  t.after(async () => {
    for (const close of closers.reverse()) await close().catch(() => {});
    fs.rmSync(base, { recursive: true, force: true });
  });
  return { base, sharedRoot: path.join(base, 'shared'), appData: path.join(base, 'appdata'), closers };
}

async function openGrid(p: ReturnType<typeof place>, installationId = 'grid-installation') {
  const dir = path.join(p.base, 'grid-' + installationId);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(p.appData, { recursive: true });
  const Database = require('../db'),
    db: any = new Database(path.join(dir, 'slotforge-digital.json')); // any: db.ts, required untyped
  db.data.paddock = { sourceId: installationId };
  db.saveNow();
  const storage = new (require('../paddock-storage').JsonPaddockStorage)(db);
  const client = await SharedLibraryClient.open(gridOpenOptions({ installationId, storage, sharedRoot: p.sharedRoot, appData: p.appData }));
  const base = new (require('../data-repository'))(db),
    records = require('../shared-library-records').wrap(base, client),
    outbox = new (require('../json-delivery-store'))(db),
    pump = new (require('../shared-library-delivery'))(client, outbox);
  p.closers.push(async () => {
    await pump.close();
    await client.close();
    await db.writesIdle();
  });
  return { client, db, base, records, pump };
}

const device = (i: number) => ({
  incidents: { deslots: i + 1, resets: 1 },
  sectors: { best: [3000 + i, 3500 + i, null], theoretical: null },
  trigger: { mean: 70 + i, full: 40, lifts: 6, laps: 2, n: 50 },
  lanes: { up: 2, down: 1 + i, most: 2 },
  topSpeed: 2.5 + i / 10
});

/** a finished race of three cars, run through the real race engine and its Paddock journal, with device data on each result, saved and sent */
async function gridRace(g: Awaited<ReturnType<typeof openGrid>>, withDevice = true) {
  const { client, records, pump } = g;
  const s = await client.status(),
    ids: string[] = [];
  for (let i = 0; i < CARS; i++) {
    const saved = await client.save({ ...s, action: 'create', set: { name: 'Grid car ' + (i + 1) } });
    assert.equal(saved.state, 'committed', saved.error);
    ids.push(saved.receipt.car.id);
  }
  const captured = await client.prepare(ids);
  const Engine = require('../renderer/engine'),
    Journal = require('../renderer/paddockrace');
  const j: any = { ...captured, lanes: Array.from({ length: CARS }, () => 20), heats: [] }; // any: the race journal (renderer/paddockrace, required untyped) fills it in
  let wall = 100000;
  const entries = ids.map((carId, i) => ({ carId, driverId: 'driver-' + i, driverName: 'Driver ' + (i + 1), lane: i }));
  const e = Journal.attach(
    Engine.createRace({ type: 'race', laps: 50, minLap: 100, entries }),
    j,
    '1',
    () => wall,
    (t: number) => 100000 + t
  );
  e.start(0);
  for (const lap of [1, 2])
    for (let i = 0; i < CARS; i++) {
      const at = lap * 10000 + i * 50;
      wall = 100000 + at;
      e.cross(i, at);
    }
  e.stop(21000);
  e.paddockReview();
  j.classifiedTimes = Object.fromEntries(e.cars.map((c: SF.Car) => [c.carId, e.spentOf(c, e.endAt, true)]));
  const session: any = {
    // any: a saved session (SF.Session leaves paddockJournal unknown)
    id: 'grid-race',
    setupName: 'Grid device race',
    sessionType: 'race',
    trackId: 'grid-track',
    trackName: 'Grid track',
    date: SAVED,
    paddockJournal: j,
    standings: ids.map((carId, i) => ({
      carId,
      driverId: 'driver-' + i,
      driverName: 'Driver ' + (i + 1),
      pos: i + 1,
      laps: 2,
      total: 20000 + i * 50,
      best: 10000,
      ...(withDevice ? device(i) : {})
    }))
  };
  const laps = j.heats[0].entries.flatMap(
    (entry: { carId: string; driverId: string; lane: number; laps: { number: number; time: number }[] }) =>
      entry.laps.map(l => ({
        id: 'grid-lap-' + entry.lane + '-' + l.number,
        sessionId: session.id,
        carId: entry.carId,
        driverId: entry.driverId,
        trackId: 'grid-track',
        lane: entry.lane,
        lapNumber: l.number,
        time: l.time,
        valid: true,
        pit: false,
        date: SAVED,
        ...(withDevice ? { trap: 2 + l.number / 10 } : {})
      }))
  );
  const sid = await records.saveSession(session, laps);
  assert.equal((await pump.flush()).sent, 1, 'the race reached the library');
  return { sid, ids, laps };
}

/** the library's own original of the race left out, as when it is not current (the real app's races): the race is rebuilt from the library's
 * classification, which has no device data */
function rebuildFromClassification(client: any) {
  // any: the shared-library client (its engine handle is untyped wire)
  const read = client.handle.extensionRead.bind(client.handle);
  client.handle.extensionRead = (q: { namespace?: string }) => (q?.namespace === 'timing.historyOriginals' ? null : read(q));
}
const parts = (row: SF.Standing) => ({
  incidents: row.incidents,
  sectors: row.sectors,
  trigger: row.trigger,
  lanes: row.lanes,
  topSpeed: row.topSpeed
});

test('a race opened from Results in shared-library mode keeps its device data, and so does its PDF', async (t: import('node:test').TestContext) => {
  const p = place(t);
  const g = await openGrid(p);
  const { sid } = await gridRace(g);
  rebuildFromClassification(g.client);
  const page = await g.records.historyPage('racing');
  // opened from Results (lap times a page at a time)
  const opened = await g.records.historySession('racing', sid, { revision: page.revision });
  assert.ok(opened, 'the race opens');
  assert.equal(opened.session.readOnly, true, 'rebuilt from the shared library, not the private copy itself');
  assert.equal(opened.session.standings.length, CARS);
  for (let i = 0; i < CARS; i++) {
    const row = opened.session.standings.find((r: SF.Standing) => r.pos === i + 1);
    assert.deepEqual(parts(row), device(i), 'opened: car ' + (i + 1));
  }
  // Export to PDF: the whole race read in full (renderer/database/results.ts fullSession), then the race report
  const full = await g.records.historySession('racing', sid, { revision: page.revision, exportAll: true });
  for (let i = 0; i < CARS; i++)
    assert.deepEqual(parts(full.session.standings.find((r: SF.Standing) => r.pos === i + 1)), device(i), 'PDF: car ' + (i + 1));
  // (Scalextric Pro) the speed at the line of each lap
  assert.deepEqual([...new Set(full.laps.map((l: SF.Lap) => `${l.lapNumber}: ${l.trap}`))].sort(), ['1: 2.1', '2: 2.2']);
  const Report = require('../renderer/report');
  const html = Report.sessionHtml({
    session: full.session,
    laps: full.laps,
    tracks: full.refs.tracks,
    cars: full.refs.slotcars,
    options: {},
    unit: 'kmh',
    distUnit: 'm'
  });
  assert.match(html, /Controller incidents/, 'the PDF has the incidents page');
  assert.match(html, /From the controllers/, 'the PDF has the trigger and lane changes');
});

test('a race without device data (an older one) opens with nothing extra', async (t: import('node:test').TestContext) => {
  const p = place(t);
  const g = await openGrid(p);
  const { sid } = await gridRace(g, false);
  rebuildFromClassification(g.client);
  const page = await g.records.historyPage('racing');
  const opened = await g.records.historySession('racing', sid, { revision: page.revision, exportAll: true });
  assert.equal(opened.session.standings.length, CARS);
  for (const row of opened.session.standings)
    for (const k of ['incidents', 'sectors', 'trigger', 'lanes']) assert.equal(Object.hasOwn(row, k), false, k + ' is left out');
});

test('withDevice: matched by car and driver, never by name; a part already there is kept', () => {
  const { withDevice } = require('../shared-library-results');
  const rows: SF.Standing[] = [
    { carId: 'a', driverId: 'x', driverName: 'Same name' },
    { carId: 'b', driverId: 'y', driverName: 'Same name', incidents: { deslots: 9 } },
    { carId: 'c', driverId: 'z', driverName: 'Other' }
  ];
  withDevice(rows, [
    { carId: 'a', driverId: 'x', incidents: { deslots: 1 } },
    { carId: 'b', driverId: 'y', incidents: { deslots: 2 }, lanes: { up: 1, down: 0, most: 1 } },
    { carId: 'q', driverId: 'q', driverName: 'Other', incidents: { deslots: 3 } }
  ]);
  assert.deepEqual(rows[0].incidents, { deslots: 1 });
  assert.deepEqual(rows[1].incidents, { deslots: 9 }, 'kept');
  assert.deepEqual(rows[1].lanes, { up: 1, down: 0, most: 1 });
  assert.equal(rows[2].incidents, undefined, 'another car and driver with the same name get nothing');
  withDevice(rows, undefined); // (another installation's race: no private copy)
});

test("the Garage's deslots of a shared-library car come from Grid's own races", async (t: import('node:test').TestContext) => {
  const p = place(t);
  const g = await openGrid(p);
  const { ids } = await gridRace(g);
  for (let i = 0; i < CARS; i++) {
    const stats = await g.records.carStatistics(ids[i]);
    assert.equal(stats.shared, true);
    assert.equal(stats.deslots, i + 1, 'car ' + (i + 1) + ': the deslots the device saw');
    assert.equal(stats.deslotsSeen, i + 1);
  }
  // a car this app never raced: still not available
  const s = await g.client.status();
  const other = await g.client.save({ ...s, action: 'create', set: { name: 'Never raced' } });
  assert.equal((await g.records.carStatistics(other.receipt.car.id)).deslots, null);
});
