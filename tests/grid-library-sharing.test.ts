'use strict';
// SlotForge Grid shares the machine-wide SlotForge library with Timing and Paddock. With the real library engine, always on a temporary
// library (fs.mkdtempSync) and a temporary app data folder, never the real ones:
//   (a) opening the library from Grid never adopts an older Timing profile (Timing adopts its own data itself);
//   (b) a finished race of 39 cars written by Grid is read by Timing's own copy of the engine, and survives its backup and restore;
//   (c) Grid's results, records, Home and car statistics hold only Grid's races, not a race Timing adopted into the same library;
//   (d) Grid's copy of the library is the one Timing ships (the same MANIFEST.json).
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { SharedLibraryClient, gridOpenOptions } = require('../shared-library-client');
const TIMING = path.resolve(__dirname, '..', '..', 'Timing'),
  TIMING_LIBRARY = path.join(TIMING, 'vendor', 'slotforge-library'),
  timingHere = fs.existsSync(path.join(TIMING_LIBRARY, 'index.cjs')),
  // (a worktree lives three folders deeper: .claude/worktrees/<name>)
  timingFolder = timingHere
    ? TIMING_LIBRARY
    : path.resolve(__dirname, '..', '..', '..', '..', '..', 'Timing', 'vendor', 'slotforge-library');
const timingPresent = fs.existsSync(path.join(timingFolder, 'index.cjs'));
const CARS = 39;
const SAVED = '2026-12-01T18:00:00.000Z';

/** a temporary folder with a library root and an app data folder (holding an older Timing profile with one race), removed afterwards */
function place(t: import('node:test').TestContext) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'grid-library-')),
    sharedRoot = path.join(base, 'shared'),
    appData = path.join(base, 'appdata'),
    profile = path.join(appData, 'slotforge-timing');
  fs.mkdirSync(profile, { recursive: true });
  const laps = [8100, 7900, 8000].map((time, i) => ({
    id: 'timing-lap-' + i,
    sessionId: 'timing-race',
    carId: 'timing-car',
    driverId: 'timing-driver',
    trackId: 'timing-track',
    lane: 1,
    lapNumber: i + 1,
    time,
    date: '2026-11-20T19:00:00.000Z'
  }));
  const raw = {
    version: 1,
    paddock: { sourceId: 'timing-installation' },
    slotcars: [{ id: 'timing-car', brand: 'Slot.it', model: 'Timing only car' }],
    drivers: [{ id: 'timing-driver', name: 'Timing driver' }],
    tracks: [{ id: 'timing-track', name: 'Timing track', length: 20, lanes: 1, laneModifier: 'none' }],
    teams: [],
    raceclasses: [],
    sessions: [
      {
        id: 'timing-race',
        sessionType: 'race',
        setupName: 'Timing race',
        trackId: 'timing-track',
        trackName: 'Timing track',
        date: '2026-11-20T19:00:00.000Z',
        standings: [
          { pos: 1, carId: 'timing-car', driverId: 'timing-driver', driverName: 'Timing driver', laps: 3, best: 7900, total: 24000 }
        ]
      }
    ],
    laps
  };
  fs.writeFileSync(path.join(profile, 'slotforge-timing.json'), JSON.stringify(raw));
  const profileBytes = fs.readFileSync(path.join(profile, 'slotforge-timing.json'));
  const closers: (() => Promise<unknown>)[] = [];
  t.after(async () => {
    for (const close of closers.reverse()) await close().catch(() => {});
    assert.deepEqual(fs.readFileSync(path.join(profile, 'slotforge-timing.json')), profileBytes, 'the Timing profile is only read');
    fs.rmSync(base, { recursive: true, force: true });
  });
  return { base, sharedRoot, appData, profile, closers };
}

/** Grid's side: its own JSON database, the save journal, and the library opened the way main.ts opens it */
async function openGrid(p: ReturnType<typeof place>, installationId = 'grid-installation') {
  const dir = path.join(p.base, 'grid-' + installationId);
  fs.mkdirSync(dir, { recursive: true });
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

/** a finished race of 39 cars (every slot Grid has), run through the real race engine and its Paddock journal, saved by Grid and sent */
async function gridRace(g: Awaited<ReturnType<typeof openGrid>>) {
  const { client, records, pump } = g;
  const s = await client.status(),
    ids: string[] = [];
  for (let i = 0; i < CARS; i++) {
    const saved = await client.save({ ...s, action: 'create', set: { name: 'Grid car ' + (i + 1) } });
    assert.equal(saved.state, 'committed', saved.error);
    ids.push(saved.receipt.car.id);
  }
  assert.equal(new Set(ids).size, CARS, 'every car has its own id');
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
    setupName: 'Grid 39',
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
      best: 10000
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
        date: SAVED
      }))
  );
  assert.equal(laps.length, CARS * 2);
  const sid = await records.saveSession(session, laps);
  assert.equal((await pump.flush()).sent, 1, 'the race reached the library');
  return { sid, ids, laps };
}

const timingEngine = () => require(path.join(timingFolder, 'index.cjs'));
const adoptedFiles = (root: string) =>
  fs.existsSync(root) ? fs.readdirSync(root).filter((f: string) => f.startsWith('adopted-timing-')) : [];

test('(a) Grid opens the library without adopting the older Timing profile in app data', async (t: import('node:test').TestContext) => {
  const p = place(t);
  const g = await openGrid(p);
  assert.deepEqual((await g.client.handle.bootstrapInfo()).adoption, [], 'no adoption');
  assert.deepEqual(adoptedFiles(p.sharedRoot), [], 'no adopted-timing-* receipt');
  assert.equal((await g.client.catalogueOverview?.())?.cars?.length ?? 0, 0);
  assert.equal(g.client.installationId, 'grid-installation');
  // the same app data does hold a profile the library would adopt: what main.ts used to do without legacyProfiles: []
  const control = path.join(p.base, 'control'),
    engine = require('../vendor/slotforge-library/index.cjs'),
    h = await engine.open({ application: 'SlotForge Timing', installationId: 'control', sharedRoot: control, appData: p.appData });
  p.closers.push(() => h.close());
  assert.equal((await h.bootstrapInfo()).adoption.length, 1, 'the fixture profile is a real Timing profile');
  assert.equal(adoptedFiles(control).length, 1);
});

test(
  '(b) a finished 39-car race written by Grid is read by Timing, and survives backup and restore',
  { skip: !timingPresent && 'SlotForge Timing is not next to this folder' },
  async (t: import('node:test').TestContext) => {
    const p = place(t);
    const g = await openGrid(p);
    const { sid, ids } = await gridRace(g);
    const timing = timingEngine(),
      h = await timing.open({
        application: 'SlotForge Timing',
        installationId: 'timing-installation',
        sharedRoot: p.sharedRoot,
        legacyProfiles: []
      });
    p.closers.push(() => h.close());
    const s = await h.status();
    assert.equal(s.databaseId, (await g.client.status()).databaseId, 'the same library');
    // historyRead: the list, the race, and the laps of a car
    const list = await h.historyRead({ kind: 'sessions' });
    assert.equal(list.entries.length, 1);
    assert.equal(list.entries[0].sourceId, 'grid-installation');
    assert.equal(list.entries[0].sessionId, sid);
    const detail = await h.historyRead({ kind: 'detail', sourceId: 'grid-installation', sessionId: sid });
    assert.equal(detail.accepted.state, 'active');
    const race = detail.body.race || detail.body.payload;
    assert.equal(race.participants.length, CARS, 'every car of the race');
    const last = race.participants[CARS - 1];
    const laps = await h.historyRead({
      kind: 'laps',
      sourceId: 'grid-installation',
      sessionId: sid,
      participantId: last.id,
      token: detail.resultToken
    });
    assert.equal(laps.laps.length, 2);
    // timingRead: results, records, Home and a car's statistics
    const results = await h.timingRead({ kind: 'resultSessions' });
    assert.deepEqual(
      results.rows.map((r: { sourceId: string; sessionId: string }) => [r.sourceId, r.sessionId]),
      [['grid-installation', sid]]
    );
    const records = await h.timingRead({ kind: 'records', scope: 'track', grouping: 'timing' });
    assert(records.rows.length >= 1, 'a track record');
    assert(records.rows.every((r: { sourceId: string }) => r.sourceId === 'grid-installation'));
    const home = await h.timingRead({ kind: 'home', weekStart: '2026-11-30T00:00:00.000Z' });
    assert.equal(home.databaseId, s.databaseId);
    const stats = await h.timingRead({ kind: 'carStatistics', carId: ids[CARS - 1], limit: 100 });
    assert.equal(stats.summary.recordedLaps, 2);
    assert.equal(stats.summary.acceptedSessions, 1);
    // (library 1.2.1) the race is recorded by SlotForge Grid: Timing's own filter leaves it out, Grid's finds it
    const sources = await h.sources();
    assert.deepEqual(
      sources.rows
        .filter((r: { sourceId: string }) => r.sourceId === 'grid-installation')
        .map((r: { application: string }) => r.application),
      ['SlotForge Grid']
    );
    assert.equal(
      (await h.timingRead({ kind: 'resultSessions', application: 'SlotForge Timing' })).rows.filter(
        (r: { sourceId?: string }) => r.sourceId === 'grid-installation'
      ).length,
      0
    );
    assert(
      (await h.historyRead({ kind: 'sessions', application: 'SlotForge Grid' })).entries.some(
        (e: { sourceId?: string }) => e.sourceId === 'grid-installation'
      ),
      'Grid finds its race by its application'
    );
    // Timing makes a backup, and restores it into a second library
    const backup = path.join(p.base, 'timing-backup.sfpbackup');
    const made = await h.backup({ databaseId: s.databaseId, recoveryId: s.recoveryId, revision: s.revision, destination: backup });
    assert.equal(path.resolve(made.path), path.resolve(backup));
    const second = path.join(p.base, 'second'),
      r = await timing.open({
        application: 'SlotForge Timing',
        installationId: 'timing-installation',
        sharedRoot: second,
        legacyProfiles: []
      });
    let reopened = r;
    p.closers.push(() => reopened.close());
    const before = await r.status(),
      restored = await r.restore({
        databaseId: before.databaseId,
        recoveryId: before.recoveryId,
        revision: before.revision,
        operationId: 'grid-restore-check',
        source: backup
      });
    assert.equal(restored.status, 'restored');
    await r.close();
    reopened = await timing.open({
      application: 'SlotForge Timing',
      installationId: 'timing-installation',
      sharedRoot: second,
      legacyProfiles: []
    });
    const again = await reopened.historyRead({ kind: 'detail', sourceId: 'grid-installation', sessionId: sid });
    assert.equal((again.body.race || again.body.payload).participants.length, CARS);
    assert.equal((await reopened.timingRead({ kind: 'carStatistics', carId: ids[0], limit: 100 })).summary.recordedLaps, 2);
    const file = (await reopened.status()).file;
    await reopened.close();
    // a full (not deferred) load of the restored library by Timing's engine
    const { Store } = require(path.join(timingFolder, 'engine', 'src', 'store.cjs'));
    const store = new Store(file);
    assert.equal(store.data.id, restored.databaseId);
    assert.equal(store.data.cars.length, CARS, 'the 39 cars of the race');
    const held = store.data.timing.sessions.filter((x: unknown) => JSON.stringify(x).includes(sid));
    assert.equal(held.length, 1, 'the race of Grid is in the loaded library');
    assert.equal(JSON.stringify(held[0]).includes('grid-installation'), true);
  }
);

test('(c) Grid shows only its own races, not a race Timing adopted into the same library', async (t: import('node:test').TestContext) => {
  const p = place(t);
  const g = await openGrid(p);
  const { sid, ids } = await gridRace(g);
  // Timing opens the same library and adopts its own older profile (its race comes in under Timing's source)
  const engine = timingPresent ? timingEngine() : require('../vendor/slotforge-library/index.cjs'),
    h = await engine.open({
      application: 'SlotForge Timing',
      installationId: 'timing-installation',
      sharedRoot: p.sharedRoot,
      appData: p.appData
    });
  p.closers.push(() => h.close());
  const adopted = (await h.bootstrapInfo()).adoption;
  assert.equal(adopted.length, 1, 'Timing adopted its profile');
  const timingSource = adopted[0].sourceId;
  assert.notEqual(timingSource, g.client.installationId);
  const all = await h.timingRead({ kind: 'resultSessions' });
  assert.deepEqual(
    new Set(all.rows.map((r: { sourceId: string }) => r.sourceId)),
    new Set([timingSource, 'grid-installation']),
    'the library holds both'
  );
  const timingCar = (await h.historyRead({ kind: 'sessions', sourceId: timingSource })).entries[0];
  assert(timingCar, 'the adopted race is in the library');
  // Results
  const page = await g.records.historyPage('racing');
  assert.deepEqual(
    page.sessions.items.map((s: { id: string }) => s.id),
    [sid]
  );
  const foreign = 'shared:' + JSON.stringify([timingSource, 'timing-race']);
  assert.equal(await g.records.historySession('racing', foreign, { revision: page.revision }), null, 'not even by its id');
  // Records
  const names = (items: { trackName?: string; trackId?: string }[]) => items.map(l => l.trackId);
  assert(page.tracks.items.length >= 1);
  assert(!names(page.tracks.items).some(id => String(id).includes('timing-track')), 'no track record of the Timing race');
  assert(!names(page.personal.items).some(id => String(id).includes('timing-track')), 'no personal best of the Timing race');
  // Home
  const home = await g.records.homeStatistics({
    trackId: '',
    grid: [],
    driverIds: [],
    now: '2026-12-02T12:00:00.000Z',
    boards: [
      { key: 'glance', count: 5, scope: 'all', period: 'all' },
      { key: 'records', count: 10, scope: 'all', period: 'all' }
    ]
  });
  assert.equal(home.cards.glance.glance.laps, CARS * 2, 'only the laps of the Grid race');
  assert(!home.cards.records.records.some((r: { trackName: string }) => r.trackName === 'Timing track'));
  // the race list and statistics of the history reads (the Paddock history screens)
  const listed = await g.client.history({ kind: 'list' });
  assert(
    listed.value.results.every((r: { sourceId?: string; source?: { id: string } }) => (r.sourceId ?? r.source?.id) === 'grid-installation')
  );
  const originals = await g.client.originalHistory({ kind: 'sessions', state: 'all' });
  assert(originals.rows.every((r: { sourceId: string }) => r.sourceId === 'grid-installation'));
  // a shared car stays shared: Grid still sees the car Timing adopted, but without the Timing race in its statistics
  const cars = await g.client.handle.catalogue({ limit: 100 });
  assert(cars.cars.length > CARS, 'the Timing car is in the shared library too');
  const stats = await g.records.carStatistics(ids[0]);
  assert.equal(stats.sessions, 1);
  assert.equal(stats.mileage.laps, 2);
});

test(
  '(d) Grid ships the same shared library as Timing (MANIFEST.json)',
  { skip: !timingPresent && 'SlotForge Timing is not next to this folder' },
  () => {
    const ours = fs.readFileSync(path.join(__dirname, '..', 'vendor', 'slotforge-library', 'MANIFEST.json'), 'utf8'),
      theirs = fs.readFileSync(path.join(timingFolder, 'MANIFEST.json'), 'utf8');
    assert.equal(ours, theirs, "vendor/slotforge-library differs from Timing's copy: update both together");
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vendor', 'slotforge-library', 'package.json'), 'utf8')).version,
      JSON.parse(fs.readFileSync(path.join(timingFolder, 'package.json'), 'utf8')).version
    );
  }
);
