// The types of set m3 of docs/typescript-plan.md, phase 8 (the main process's storage: the JSON database, the SQLite store and its client, the
// shared car library's reads and writes, Paddock, the history, the backups, the parallel port and the smaller main-process files beside them):
// the shapes those files make and pass around that the shared types and the other sets' files (m1, m2) do not already name.
declare namespace SF {
  // ---- db.ts: the JSON database ----
  /** the database file as it is read (db.ts load/ensure): the app's settings, the extra fields and a table per kind of record */
  interface DatabaseFile {
    version?: number;
    settings: Settings;
    /** the user's own fields, per kind of record */
    customFields: Record<string, DbCustomField[]>;
    /** the save keys of races that were saved and then deleted (the last 500) */
    deletedSaveKeys?: string[];
    [table: string]: any; // any: dynamic key (a table read by the entity name a caller gives; older files are upgraded in place: a count saved as text, a setup's old fuel fields)
  }
  /** a user's own field of a kind of record (db.ts addCustomField) */
  interface DbCustomField extends CustomFieldDef {
    id: string;
  }
  /** what addCustomField is given (the Database tab's new field) */
  interface DbCustomFieldInput {
    label: string;
    type: string;
    options?: string[];
    group?: unknown;
  }
  /** someone waiting for a background write (db.ts LatestWriter, Database.saveBg): told when the text is on the disk */
  interface DbWriteWaiter {
    resolve(written: boolean): void;
    reject(reason: unknown): void;
  }
  /** the newest text waiting for its turn in a LatestWriter (db.ts) */
  interface DbWriteJob {
    text: string;
    waiters: DbWriteWaiter[];
  }
  /** the counts of a LatestWriter and of the race save (db.ts; the Performance report shows them) */
  interface DbWriteStats {
    writes: number;
    lastMs: number;
    maxMs: number;
    failed: number;
  }
  /** the counts of the full saves of the database file (db.ts Database.stats) */
  interface DbSaveStats {
    saves: number;
    lastMs: number;
    maxMs: number;
    textMs: number;
    fileMs: number;
    bytes: number;
    failed: number;
    background: boolean;
    bgSaves: number;
    bgMaxMs: number;
  }
  /** what a full save measured (db.ts saveSync, runSave: noteSave) */
  interface DbSaveNote {
    text: bigint;
    file: bigint;
    chars: number;
    background: boolean;
  }
  /** what Database.onSave is told about a full save (main.ts gives it to the Performance report) */
  interface DbSaveReport {
    ms: number;
    textMs: number;
    fileMs: number;
    bytes: number;
    background: boolean;
  }
  /** the background save of the database file (db.ts Database.fsave) */
  interface DbFileSave {
    running: boolean;
    again: boolean;
    renaming: boolean;
    waiters: DbWriteWaiter[];
    idle: ((value?: unknown) => void)[];
  }
  /** a write or a clear of the race save (db.ts queueResume); its waiters are set when it is queued */
  type DbResumeJob = { op: 'write'; text: string; waiters?: ((ok: boolean) => void)[] } | { op: 'clear'; waiters?: ((ok: boolean) => void)[] };
  /** the queue of the race save (db.ts Database.rq) */
  interface DbResumeQueue {
    running: boolean;
    next: DbResumeJob | null;
    waiters: unknown[];
    idle: ((value?: unknown) => void)[];
    stats: DbWriteStats;
  }
  /** the biggest tables by the size of their text (db.ts dbStats, kept for a minute) */
  interface DbTableSizes {
    at: number;
    list: { name: string; bytes: number }[];
    total?: number;
  }
  /** a table as tablesNow keeps it to put it back (db.ts): missing, a copy, or its list with the own fields of its rows */
  interface DbSavedTable {
    missing?: boolean;
    list?: unknown[];
    rows?: [Record<string, unknown>, Record<string, unknown>][];
    copy?: unknown;
  }

  // ---- paddock.ts: the client of a Paddock Dealership or local library ----
  /** an error of a Paddock request (paddock.ts request, hostRequest): its code, the HTTP status and when to try again */
  interface PaddockClientError extends Error {
    code?: string;
    httpStatus?: number;
    retryAfterMs?: number;
    retryAt?: number;
    details?: unknown;
    /** copied from Paddock's reply when it gives them */
    databaseId?: unknown;
    recoveryId?: unknown;
    current?: unknown;
  }
  /** the saved connection to Paddock (the Paddock storage's connection(): a Dealership on the network, or the local library) */
  interface PaddockClientConnection {
    mode?: string;
    address: string;
    databaseId: string;
    name?: string;
    results?: boolean;
    timing?: boolean;
    wishlistFiltering?: number;
    automatic?: boolean;
    localKey?: string;
    historyGuard?: unknown;
  }
  /** the configuration Paddock captured of a car (a car profile's configuration; a linked slotcar keeps it) */
  interface PaddockClientConfiguration {
    carId: string;
    databaseId: string;
    signature: string;
    capturedAt: string;
    carRevision?: number;
    technical?: { motor?: string; pinion?: string; gear?: string; rearTyres?: string; weight?: string };
  }
  /** a slotcar's link to its Paddock car (slotcar.paddock: paddock.ts profilePatch) */
  interface PaddockClientCarLink {
    databaseId: string;
    carId: string;
    name: string;
    archived: boolean;
    availability: string;
    configuration?: PaddockClientConfiguration;
    mediaHash?: string;
  }
  /** a slotcar as the Paddock storage's cars() gives it: the record, its revision and its class's name */
  interface PaddockClientStoredCar {
    value: Slotcar & { paddock?: PaddockClientCarLink };
    revision: unknown;
    raceClassName: string;
    pictureKey?: string;
  }
  /** a slotcar that is linked to a Paddock car (cars() of a Paddock database) */
  interface PaddockClientLinkedCar extends PaddockClientStoredCar {
    value: Slotcar & { paddock: PaddockClientCarLink };
  }
  /** a car of a Paddock catalogue (/v1/collection, the scalable listing, the cached catalogue), after its checks */
  interface PaddockClientPublicCar {
    id: string;
    name: string;
    maker?: string;
    marque?: string;
    model?: string;
    scale?: string;
    raceClass?: string;
    picture?: string;
    availability?: string;
    archived?: boolean;
    /** its photo, on the scalable listing only (paddock-scalable.ts media checked it) */
    media?: PaddockMediaRef | null;
    [field: string]: unknown;
  }
  /** the picture of a catalogue car, by its key (paddock.ts images: catalogueView, catalogueImage, picture) */
  interface PaddockClientImage {
    databaseId: string;
    key: string;
    source?: string;
    picture?: string;
    media?: PaddockMediaRef | null;
    localId?: string;
    localKey?: string;
    localHash?: string;
    localSource?: string;
  }
  /** a Paddock found on the local network (paddock.ts discover) */
  interface PaddockClientHost {
    id: string;
    name: string;
    address: string;
  }
  /** a car profile from Paddock (/v1/timing/cars/:id or the scalable profile), after validateProfile */
  interface PaddockClientProfile {
    integrationVersion: number;
    databaseId: string;
    car: {
      id: string;
      name: string;
      maker?: string;
      marque?: string;
      model?: string;
      scale?: string;
      picture?: string;
      raceClass?: string;
      archived?: boolean;
      availability?: string;
    };
    configuration: PaddockClientConfiguration;
    media?: { hash?: string } | null;
  }

  // ---- the shared car library (shared-library-*.ts) ----
  /** an error with the code the library, Paddock or the storage gave it (read in a catch by its code) */
  interface CodedFailure extends Error {
    code?: string;
    details?: unknown;
  }
  /** a save of the shared library's journal (the Paddock storage's sharedRead: shared-library-client.ts operations) */
  interface SharedSaveRow {
    id: string;
    transport?: string;
    state?: string;
    code?: string;
    request: { databaseId?: string; carId?: string; action?: string; [field: string]: unknown };
  }
  /** a car save as shared-library-client.ts save() makes it for the journal */
  interface SharedSaveRequest {
    version: number;
    databaseId: unknown;
    recoveryId: unknown;
    sourceId: string;
    operationId: string;
    action: unknown;
    timingExtras?: { sourceId?: unknown };
    timingSettings?: unknown;
    [field: string]: unknown;
  }
  /** what the shared library's reads need of its client (shared-library-client.ts SharedLibraryClient gives it to shared-library-reads.ts and the others) */
  interface SharedLibraryReadClient {
    installationId: string;
    handle: import('../../vendor/slotforge-library/index.cjs').Handle;
    /** the library's status: who it is, and which restore of it */
    status(): Promise<{ databaseId?: unknown; recoveryId?: unknown; revision?: unknown }>;
    /** the library's id of a car of this computer, and back */
    canonicalId(id: string): string;
    localId(id: string): string;
    /** the save journal (one of the Paddock storages) */
    storage?: { summary?: unknown };
  }
  /** a record (a track record or a personal best) as the history pages hold it: from the library (shared-library-reads.ts mappedRecord) or a local lap */
  interface SharedLibraryRecordLike {
    trackId?: string;
    driverId?: string;
    time?: unknown;
  }
  // ---- paddock-rich-mapper.ts: a saved session as Paddock's history-v1 bundle ----
  /** a place in a classification of the bundle (paddock-rich-mapper.ts context award): overall, in a class, a heat or a final */
  interface RichAward {
    participantId: string;
    scope: string;
    scopeId: string | null;
    classId: string | null;
    position: number | null;
    status: string;
    laps: number | null;
    elapsedMs: number | null;
    points: number | null;
    score: number | null;
    scoreUnit: string | null;
    gap: { value: number; unit: string } | null;
    countedHeatIds: string[];
    droppedHeatIds: string[];
    incomplete: boolean | null;
    estimated: boolean | null;
    effects: { kind: string; amount: number; reason: string }[];
  }
  // ---- the history reads (history-read.ts, setup-history-read.ts, sqlite-history.ts) ----
  /** the Database as the JSON reads use it: its data (db.ts Database) */
  interface JsonDatabaseHandle {
    data: DatabaseFile;
  }
  /** where a page of the history continues (history-read.ts page: next; options() checks the one a page asks for) */
  interface HistoryCursor {
    pool: string;
    section: string;
    revision: string;
    offset: number;
  }
  // ---- sqlite-client.ts: the SQLite worker's client ----
  /** a request waiting for the SQLite worker's answer (sqlite-client.ts send) */
  interface SqliteJob {
    resolve(value: unknown): void;
    reject(reason: unknown): void;
    timer: any; // any: a timer, or null until the worker begins the request; given to clearTimeout (whose Node type takes no null)
  }
  /** a message of the SQLite worker (sqlite-worker.js): the request has started, a step of its progress, or its answer */
  interface SqliteWorkerReply {
    id: number;
    started?: boolean;
    progress?: unknown;
    error?: { message: string; code?: string };
    value?: unknown;
  }
  // ---- update-check.cts: "A new version is available" ----
  /** which copy of the app runs (update-check.cts kindOf, fileFor): the platform, and whether it is the portable app or an AppImage */
  interface UpdateEdition {
    platform?: string;
    arch?: string;
    portable?: boolean;
    appImage?: boolean;
  }
  /** the newest release as update-check.cts keeps it (release(): the version, the notes and the downloads of GitHub's answer) */
  interface UpdateRelease {
    version: string;
    tag: string;
    publishedAt: number | null;
    notes: { title?: string; text: string }[];
    assets: { name: string; size: number; sha256?: string }[];
  }
  /** what update-check.cts keeps in update-check.json */
  interface UpdateCheckState {
    enabled: boolean;
    lastCheck: number | null;
    latest: UpdateRelease | null;
    skipped: string | null;
    lastError: string | null;
  }
  /** the download of a new version (update-check.cts startDownload: status().download) */
  interface UpdateDownload {
    state: string;
    version?: string;
    name?: string;
    received?: number;
    total?: number;
    file?: string;
    error?: string | null;
    cancelled?: boolean;
  }
  /** what an UpdateCheck is made with (main.ts) */
  interface UpdateCheckOptions {
    profile: string;
    current: string;
    homepage?: string | null;
    fetch: (url: string, init: RequestInit) => Promise<Response>;
    appName?: string;
    artifactPrefix?: string;
    userAgent?: string;
    automatic?: boolean;
    edition?: UpdateEdition;
    downloads?: string;
    onChange?: () => void;
    now?: () => number;
  }
  // ---- the SQLite storage (sqlite-store.ts, and the commands and reads that get the working store) ----
  /** a prepared statement of node:sqlite, as the storage reads its rows: a row holds the columns its SQL selects */
  interface SqliteStatement {
    get(...params: unknown[]): any; // any: a row of SQLite (the columns its SQL selects), or undefined
    all(...params: unknown[]): any[]; // any: rows of SQLite (the columns their SQL selects)
    run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
    iterate(...params: unknown[]): IterableIterator<any>; // any: rows of SQLite (the columns their SQL selects)
  }
  /** a picture or sound kept apart from its record (sqlite-store.ts get, field) */
  interface SqliteAssetInfo {
    path: (string | number)[];
    mime: string;
    digest: string;
    size: number;
  }
  /** the working SQLite store as a storage command or read gets it (sqlite-working.ts WorkingStore): its records, fields and revisions */
  interface SqliteWorkSession {
    statement(sql: string): SqliteStatement;
    get(entity: string, id: string, includeMedia?: boolean): { value: any; assets: SqliteAssetInfo[] } | null; // any: a stored record of any kind
    field(entity: string, id: string, parts: unknown): { present: boolean; value?: any; assets?: SqliteAssetInfo[] }; // any: a stored field of any kind
    replace(entity: string, id: string, value: unknown): void;
    insert(entity: string, row: unknown): void;
    erase(entity: string, id: string): void;
    expect(entity: string, id: string, expected: number): void;
    revision(entity: string, id: string): number;
    checkpoint(name: string): void;
    /** a picture or sound of a record, its bytes a Buffer */
    asset(entity: string, id: string, parts: string[]): { mime: string; bytes: { toString(encoding: 'base64'): string }; digest: string } | null;
    /** runs fn in one transaction of SQLite */
    transaction<T>(fn: () => T): T;
    /** the open database (node:sqlite DatabaseSync: a working store is open while it is used) */
    db: { exec(sql: string): void };
    /** the records changed in the running command, by entity and id */
    changed: Map<string, { entity: string; id: string }>;
  }
  /** how a stored record is kept (sqlite-store.ts encode): a field of JSON at a path, or an object of named parts */
  type SqliteRecordShape = ['field', string] | ['object', [string, SqliteRecordShape][]];
  /** the journal of an import into the shared library (shared-library-import.ts prepare: shared-library-import.json), with its ids frozen first */
  interface SharedImportJournal {
    format: 'slotforge-shared-import';
    version: number;
    phase: 'prepared' | 'complete';
    id: string;
    inputHash: string;
    databaseId: unknown;
    recoveryId: unknown;
    sourceId: string;
    items: unknown;
    itemsHash: string;
    counts: unknown;
    /** the operation id of every car and session, by 'slotcars:<id>' or 'sessions:<id>' */
    operations: Record<string, string>;
    fields?: Record<string, { fieldId: string; operationId: string }>;
    orphans?: string;
    completedAt?: string;
  }
  // ---- parallelport.ts: the parallel port's native helper ----
  /** a reading of the port the helper sent (parallelport.ts packet: a 'sample', after its checks) */
  interface ParallelSample {
    type: string;
    seq: number;
    at: number;
    status: number;
    control: number;
    gap: number;
  }
  /** someone waiting for an answer of the helper (parallelport.ts waiting) */
  interface ParallelWaiter {
    type: string;
    id?: number;
    resolve(value: unknown): void;
    reject(reason: unknown): void;
    timer: any; // any: a timer, or null until it is set; given to clearTimeout (whose Node type takes no null)
  }
  // ---- storage-lifecycle.ts: the settings and the race save, through either storage ----
  /** what the JSON lifecycle backend uses of the Database (db.ts) */
  interface LifecycleDatabase {
    getSettings(): Settings;
    sw: { whenIdle(): Promise<unknown>; write(text: string): Promise<unknown> };
    data: { settings: Settings };
    resumeIdle(): Promise<unknown>;
    getResume(): unknown;
    saveResumeAsync(snapshot: unknown): Promise<unknown>;
    clearResumeAsync(): Promise<unknown>;
    writesPending(): boolean;
    writesIdle(): Promise<unknown>;
    dbStats(): unknown;
    resumeStats(): unknown;
  }
  /** what the SQLite lifecycle backend uses of the SQLite worker's client (sqlite-client.ts) */
  interface LifecycleSqliteClient {
    snapshot(entity: string, id: string, includeMedia?: boolean): Promise<any>; // any: wire data (the worker's answer: the record and its revision)
    command(command: unknown): Promise<unknown>;
    pending: Map<number, unknown>;
    lifecycleBarrier(): Promise<unknown>;
    lifecycleDiagnostics(): Promise<unknown>;
    close(): Promise<unknown>;
    failure: unknown;
  }
  /** a storage of the settings and the race save (storage-lifecycle.ts JsonLifecycleBackend, SqliteLifecycleBackend) */
  interface LifecycleBackend {
    settings(): Settings | Promise<Settings>;
    saveSettings(patch: Settings, id: string): Promise<Settings>;
    resume(): Promise<unknown>;
    saveResume(snapshot: unknown, id: string): Promise<unknown>;
    clearResume(id: string): Promise<unknown>;
    pending(): boolean;
    idle(): Promise<unknown>;
    close?(): Promise<unknown>;
    failed?(): boolean;
    diagnostics(): unknown;
  }
  /** the recovery of a resource race (resource-store.ts ResourceStore), as the storage lifecycle uses it */
  interface LifecycleResources {
    read(): Promise<{ checkpoint?: unknown } | null>;
    save(snapshot: unknown): Promise<unknown>;
    clear(): Promise<unknown>;
    pending?: number;
    idle(): Promise<unknown>;
  }
  /** a plugin of the plugin store, as the display host lists its displays (plugindisplayhost.ts catalog, resolve) */
  interface DisplayHostPlugin {
    current: {
      manifest: {
        id: string;
        name: string;
        version: string;
        /** the widgets, pages and tools it contributes, by kind */
        display?: Record<string, { id: string; scope?: string; settings: { id: string }[] }[]>;
      };
    };
  }
  // ---- car-statistics.ts: a car's statistics, as parts that add up ----
  /** the statistics of a car from some of its laps (car-statistics.ts contribution; merge adds them up) */
  interface CarContribution {
    mileage: { laps: number; distance: number | null };
    since: { laps: number; distance: number | null };
    /** when it last drove (ms) */
    last: number | null;
    sessions: string[];
    deslots: number;
    /** (SlotForge Grid) of the deslots, the ones the device saw (the rest: slow laps where no device counted) */
    seen?: number;
    tracks: CarTrackPart[];
    /** the number of races (merge) */
    sessionCount?: number;
  }
  /** a car's laps on one track (car-statistics.ts contribution) */
  interface CarTrackPart {
    trackId: string | undefined;
    /** the ordinal of its first lap there */
    first: number;
    laps: number;
    best: number;
    total: number;
    count: number;
  }
  /** a field of the shared library's custom schema (shared-library-fields.ts: customSchema, customRead) */
  interface SharedFieldDefinition {
    id: string;
    type?: string;
    options?: string[];
    /** the Timing field it was made from */
    legacy?: { sourceId?: string; fieldId?: string };
    [field: string]: unknown;
  }
  // ---- perfstats.ts: the Performance line ----
  /** what the performance collector is given (main.ts: Electron's app and screen, os, process, the storage; the tests give their own) */
  interface PerfCollectorDeps {
    now?: () => number;
    setInterval?: (fn: () => void, ms: number) => unknown;
    clearInterval?: (timer: any) => void; // any: the timer that setInterval gave (Node's, or the tests' own)
    readText(path: string): unknown;
    app: {
      getGPUInfo(kind: string): Promise<any>; // any: Electron's GPU information (its fields differ by platform: read with checks)
      getAppMetrics(): PerfProcessMetric[];
      getGPUFeatureStatus(): unknown;
    };
    screen: { getPrimaryDisplay(): { size: { width: number; height: number }; scaleFactor: number }; getAllDisplays(): unknown[] };
    os: {
      cpus(): { model: string }[];
      platform(): string;
      arch(): string;
      release(): string;
      totalmem(): number;
      freemem(): number;
      loadavg(): number[];
    };
    process: { env?: Record<string, string | undefined>; argv?: string[]; versions?: Record<string, string | undefined> };
    db?: { resumeStats?(): unknown; dbStats?(): unknown };
    storage?: { diagnostics(): Promise<{ database?: unknown; save?: unknown; backend?: unknown }> };
    windows?: () => unknown[];
    version?: string;
  }
  /** a process of the app as Electron measures it (app.getAppMetrics) */
  interface PerfProcessMetric {
    type: string;
    pid: number;
    cpu?: { percentCPUUsage: number };
    memory?: { workingSetSize: number };
  }
  /** what the collector keeps between two questions (perfstats.ts createCollector) */
  interface PerfCollectorState {
    timer: any; // any: the timer that setInterval gave (Node's, or the tests' own), or null
    last: number;
    /** [when, how long the core was stuck] of the last minute */
    lags: [number, number][];
    all: number;
    asked: number;
    gpuDevice: string | null;
    stalls: { at: number; ms: number }[];
    marks: { at: number; text: string }[];
  }
  /** the answer of the collector (perfstats.ts collect; renderer/perf.ts makes the line and the report of it) */
  interface PerfReport {
    at: number;
    metrics?: { type: string; pid: number; cpu: number | undefined; memMB: number }[];
    gpuStatus?: unknown;
    gpuDevice?: string;
    display?: { width?: number; height?: number; scale?: number; count?: number };
    session?: string;
    switches?: string[];
    os?: {
      platform?: string;
      arch?: string;
      release?: string;
      cpuModel?: string;
      cpus?: number;
      memoryMB?: number;
      freeMB?: number;
      load?: number[];
      model?: string;
    };
    thermal?: { tempC?: number | null; mhz?: number | null; maxMhz?: number | null; governor?: string };
    versions?: { app: string; electron: string; chrome: string; node: string };
    lag?: { max10: number; max60: number; all: number };
    save?: unknown;
    database?: unknown;
    storageBackend?: unknown;
    stalls?: { at: number; ms: number }[];
    marks?: { at: number; text: string }[];
    windows?: unknown[];
  }
  /** what the watcher of slow saves and lists is given (perfstats.ts createWatcher) */
  interface PerfWatcherDeps {
    mark(text: string): void;
    hr?: () => number;
    soon?: (fn: () => void) => unknown;
    sizeOf?: (value: unknown) => number;
    min?: unknown;
  }
  /** what "Save diagnostics" writes down (diagnostics.ts report; main.ts gathers it): each part is printed as it is */
  interface DiagnosticsInfo {
    when?: number;
    app?: unknown;
    versions?: unknown;
    system?: unknown;
    storage?: unknown;
    timing?: unknown;
    network?: unknown;
    library?: unknown;
    plugins?: unknown;
    update?: unknown;
    settings?: Settings | null;
    errors?: string[];
  }
  /** what the automatic backups are made with (auto-backup.ts createAutoBackup; main.ts gives the app's) */
  interface AutoBackupOptions {
    settings(): Settings;
    defaultFolder: string;
    stateFile: string;
    /** a reason not to run now (a race, an import), or '' */
    busy?: () => string;
    /** makes the backup at target (a folder when folderKind) */
    make(target: string, folderKind: boolean): Promise<unknown>;
    afterMake?: (target: string, info: { kind: string; note: string; reason: string }) => Promise<unknown>;
    /** true when the backup is a folder (with the shared library) */
    folderKind?: () => boolean;
    now?: () => number;
    onChange?: (status: unknown) => void;
  }
  /** an image set or an audio set as its overview needs it (media-set-read.ts summary: the slots that hold a picture, the calls that are on) */
  interface MediaSetRecordView {
    id: string;
    name?: unknown;
    kind?: unknown;
    steps?: unknown;
    voice?: unknown;
    images?: Record<string, unknown>;
    calls?: Record<string, { on?: unknown } | null>;
  }
  /** a Timing slotcar as the shared library adopts it (integration/timing-legacy/project.cts car: data) */
  interface LegacyCarProjection {
    name: string;
    maker: string;
    marque: string;
    model: string;
    reference: string;
    scale: string;
    technical: { motor?: string; rearTyres?: string; pinion?: string; gear?: string; weight?: string };
    photos?: { id: string; name: string; data: string }[];
    picture?: string;
    raceClass?: string;
    /** number, livery: copied as text */
    [field: string]: unknown;
  }
  /** a local Paddock library's discovery file (paddock-local-discovery.ts descriptor, after its checks) */
  interface PaddockLocalDescriptor {
    format: 'slotforge-local-library';
    version: 1;
    instanceId: string;
    pid: number;
    address: string;
    token: string;
    databaseId: string;
    name: string;
  }
  /** a local Paddock library found by a scan (paddock-local-discovery.ts): its checked descriptor, with the key it was found under */
  type PaddockLocalFound = PaddockLocalDescriptor & { key: string };
}
