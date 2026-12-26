// Made by tools/types-from-preload.cts from preload.js and the renderer: do not change it by hand (run node tools/types-from-preload.cts after a change).
// Every method of window.api, typed loosely (any) until it is typed by hand in api.d.ts (docs/typescript-plan.md, phase 1). A method the page
// checks for before it calls it is optional (?): a phone or a second screen has a smaller api (renderer/webapi.js).
declare namespace SF {
  interface ApiGenerated { // any: untrusted IPC payload (a method not typed by hand yet in api.d.ts: what it sends goes to main as it is, and its answer is main's)
    /** sends 'startup:ready' */
    startupReady?(): void;
    onThumbnailJob(fn: any): any;
    /** sends 'library:thumbnail-ready' */
    thumbnailReady(): void;
    /** sends 'library:thumbnail-result' */
    thumbnailResult(id: any, data: any): void;
    /** asks 'paddock:status' */
    paddockStatus?(): Promise<any>;
    /** asks 'paddock:keep' */
    paddockKeep?(action: any): Promise<any>;
    /** asks 'library:status' */
    libraryStatus?(): Promise<any>;
    /** asks 'library:car' */
    libraryCar(id: any): Promise<any>;
    /** asks 'library:save' */
    librarySave(input: any): Promise<any>;
    /** asks 'library:service' */
    libraryService?(input: any): Promise<any>;
    /** asks 'library:saves' */
    librarySaves(): Promise<any>;
    /** asks 'library:original-history' */
    libraryOriginalHistory(options: any): Promise<any>;
    /** asks 'library:restore' */
    libraryRestore(backupId: any): Promise<any>;
    /** asks 'library:retry' */
    libraryRetry(id: any): Promise<any>;
    /** asks 'library:results' */
    libraryResults?(): Promise<any>;
    /** asks 'library:results-retry' */
    libraryResultsRetry?(): Promise<any>;
    /** asks 'library:results-remove' */
    libraryResultsRemove?(id: any): Promise<any>;
    /** asks 'library:resolve' */
    libraryResolve(id: any): Promise<any>;
    /** asks 'paddock:collection-migration' */
    paddockCollectionMigration?(options: any): Promise<any>;
    /** asks 'paddock:historical-review' */
    paddockHistoricalReview?(options: any): Promise<any>;
    /** asks 'paddock:history' */
    paddockHistory(options: any): Promise<any>;
    /** asks 'paddock:discover' */
    paddockDiscover(): Promise<any>;
    /** asks 'paddock:shared-car' */
    paddockSharedCar(id: any): Promise<any>;
    /** asks 'paddock:shared-save' */
    paddockSharedSave(input: any): Promise<any>;
    /** asks 'paddock:shared-saves' */
    paddockSharedSaves(): Promise<any>;
    /** asks 'paddock:shared-resolve' */
    paddockSharedResolve(id: any): Promise<any>;
    /** asks 'paddock:shared-retry' */
    paddockSharedRetry(id: any): Promise<any>;
    /** asks 'paddock:local-start' */
    paddockLocalStart(): Promise<any>;
    /** asks 'paddock:local-discover' */
    paddockLocalDiscover(): Promise<any>;
    /** asks 'paddock:transfers' */
    paddockTransfers(): Promise<any>;
    /** asks 'paddock:transfer-create' */
    paddockTransferCreate(items: any): Promise<any>;
    /** asks 'paddock:transfer-refresh' */
    paddockTransferRefresh(id: any): Promise<any>;
    /** asks 'paddock:transfer-cancel' */
    paddockTransferCancel(id: any): Promise<any>;
    /** asks 'paddock:transfer-preview' */
    paddockTransferPreview(id: any): Promise<any>;
    /** asks 'paddock:transfer-origin' */
    paddockTransferOrigin(id: any): Promise<any>;
    /** asks 'paddock:transfer-accept' */
    paddockTransferAccept(id: any, expected: any): Promise<any>;
    /** asks 'paddock:connect' */
    paddockConnect(value: any): Promise<any>;
    /** asks 'paddock:disconnect' */
    paddockDisconnect(forget: any): Promise<any>;
    /** asks 'paddock:browse' */
    paddockBrowse(): Promise<any>;
    /** asks 'paddock:catalogue' */
    paddockCatalogue?(force?: any): Promise<any>;
    /** asks 'paddock:picture' */
    paddockPicture(id: any, key: any): Promise<any>;
    /** asks 'paddock:locals' */
    paddockLocalCars(): Promise<any>;
    /** asks 'paddock:link' */
    paddockLink(id: any, localId: any): Promise<any>;
    /** asks 'paddock:refresh' */
    paddockRefresh(): Promise<any>;
    /** asks 'paddock:prepare' */
    paddockPrepare?(ids: any): Promise<any>;
    /** asks 'paddock:retry' */
    paddockRetry(): Promise<any>;
    /** asks 'paddock:receipt' */
    paddockCheckReceipt(id: any): Promise<any>;
    /** asks 'plugins:displayCatalog' */
    pluginDisplayCatalog?(): Promise<any>;
    /** asks 'plugins:ruleCatalog' */
    pluginRuleCatalog?(): Promise<any>;
    /** asks 'plugins:rulePrepare' */
    pluginRulePrepare?(id: any, saved: any): Promise<any>;
    /** asks 'plugins:displayRender' */
    pluginDisplayRender?(snapshot: any, requests: any): Promise<any>;
    /** asks 'plugins:displayTool' */
    pluginDisplayTool(request: any): Promise<any>;
    /** asks 'plugins:list' */
    pluginsList?(): Promise<any>;
    /** asks 'plugins:open' */
    pluginsOpen(): Promise<any>;
    /** asks 'plugins:cancel' */
    pluginsCancel(): Promise<any>;
    /** asks 'plugins:install' */
    pluginsInstall(): Promise<any>;
    /** asks 'plugins:start' */
    pluginsStart(id: any, digest: any, trust: any): Promise<any>;
    /** asks 'plugins:stop' */
    pluginsStop(id: any): Promise<any>;
    /** asks 'plugins:settings' */
    pluginsSettings(id: any, values: any): Promise<any>;
    /** asks 'plugins:command' */
    pluginsCommand(id: any, command: any): Promise<any>;
    /** asks 'plugins:rollback' */
    pluginsRollback(id: any): Promise<any>;
    /** asks 'plugins:remove' */
    pluginsRemove(id: any, deleteData?: any): Promise<any>;
    /** asks 'plugins:disableAll' */
    pluginsDisableAll(): Promise<any>;
    /** asks 'plugins:restartSafe' */
    pluginsRestartSafe(): Promise<any>;
    /** asks 'packs:list' */
    packsList?(): Promise<any>;
    /** asks 'packs:open' */
    packsOpen(): Promise<any>;
    /** asks 'packs:cancel' */
    packsCancel(): Promise<any>;
    /** asks 'packs:install' */
    packsInstall(): Promise<any>;
    /** asks 'packs:enable' */
    packsEnable(id: any, on: any): Promise<any>;
    /** asks 'packs:remove' */
    packsRemove(id: any): Promise<any>;
    /** asks 'packs:rollback' */
    packsRollback(id: any): Promise<any>;
    /** asks 'packs:disableAll' */
    packsDisableAll(): Promise<any>;
    /** asks 'packs:recover' */
    packsRecover(): Promise<any>;
    /** asks 'packs:copy' */
    packsCopy(id: any): Promise<any>;
    /** asks 'packs:theme' */
    packsTheme(id: any, theme: any): Promise<any>;
    /** asks 'packs:export' */
    packsExport(id: any): Promise<any>;
    /** asks 'packs:create' */
    packsCreate(picks: any, manifest: any, themes: any): Promise<any>;
    /** asks 'schema' */
    schema(): Promise<any>;
    /** asks 'db:path' */
    dbPath(): Promise<any>;
    /** asks 'voices:pack' */
    voicePack(id: any): Promise<any>;
    /** asks 'voices:report' */
    voiceReport(): Promise<any>;
    /** asks 'db:list' */
    list(entity: any): Promise<any>;
    /** asks 'db:get' */
    getRecord?(entity: any, id: any): Promise<any>;
    /** asks 'db:home-statistics' */
    homeStatistics?(options: any): Promise<any>;
    /** asks 'db:home-sessions' */
    homeSessions?(options: any): Promise<any>;
    /** asks 'db:race-season' */
    raceSeason?(options: any): Promise<any>;
    /** asks 'db:race-charts' */
    raceCharts?(ids: any): Promise<any>;
    /** asks 'db:race-inputs' */
    raceInputs?(options: any): Promise<any>;
    /** asks 'db:editor-read' */
    editorRead?(kind: any, entity: any, value: any): Promise<any>;
    /** asks 'db:reference-page' */
    referencePage?(entity: any, options: any): Promise<any>;
    /** asks 'db:reference-details' */
    referenceDetails?(entity: any, ids: any, revision: any): Promise<any>;
    /** asks 'db:history-page' */
    historyPage?(pool: any, options: any): Promise<any>;
    /** asks 'db:history-session' */
    historySession(pool: any, id: any, options: any): Promise<any>;
    /** asks 'db:car-statistics' */
    carStatistics?(id: any): Promise<any>;
    /** asks 'db:driver-progress' */
    driverProgress?(id: any): Promise<any>;
    /** asks 'db:catalogue' */
    catalogue?(entity: any, options: any): Promise<any>;
    /** asks 'db:catalogue-picture' */
    cataloguePicture?(entity: any, id: any, revision: any): Promise<any>;
    /** asks 'db:add' */
    add(entity: any, item: any): Promise<any>;
    /** asks 'db:update' */
    update(entity: any, id: any, patch: any): Promise<any>;
    /** asks 'db:remove' */
    remove(entity: any, id: any): Promise<any>;
    /** asks 'db:merge-drivers' */
    mergeDrivers?(from: any, into: any): Promise<any>;
    /** asks 'db:linked' */
    linkedLaps(entity: any, id: any): Promise<any>;
    /** asks 'session:save' */
    saveSession(session: any, laps: any): Promise<any>;
    /** asks 'session:remove' */
    removeSession(id: any): Promise<any>;
    /** asks 'transfer:deps' */
    exportDeps?(picks: any): Promise<any>;
    /** asks 'transfer:choices' */
    transferChoices?(): Promise<any>;
    /** asks 'backup:native-save' */
    nativeBackup(): Promise<any>;
    /** asks 'backup:native-restore' */
    nativeRestore(): Promise<any>;
    /** asks 'transfer:export' */
    exportData?(picks: any, extras: any, fileName: any): Promise<any>;
    /** asks 'transfer:open' */
    importOpen(): Promise<any>;
    /** asks 'transfer:apply' */
    importApply(choices: any): Promise<any>;
    /** asks 'transfer:cancel' */
    importCancel(): Promise<any>;
    /** asks 'storage:status' */
    storageStatus?(): Promise<any>;
    /** asks 'storage:activate' */
    activateSqlite(): Promise<any>;
    /** asks 'backup:save' */
    backupSave(): Promise<any>;
    /** asks 'backup:open' */
    backupOpen(): Promise<any>;
    /** asks 'backup:restore' */
    backupRestore(): Promise<any>;
    /** asks 'backup:cancel' */
    backupCancel?(): Promise<any>;
    /** asks 'autobackup:status' */
    autoBackupStatus?(): Promise<any>;
    /** asks 'autobackup:now' */
    autoBackupNow(): Promise<any>;
    /** asks 'backups:list' */
    backupList?(): Promise<any>;
    /** asks 'backups:summary' */
    backupSummary?(id: any): Promise<any>;
    /** asks 'backups:make' */
    backupMake?(o: any): Promise<any>;
    /** asks 'backups:show' */
    backupShow(id: any): Promise<any>;
    /** asks 'backups:pick' */
    backupPick(id: any): Promise<any>;
    /** asks 'autobackup:folder' */
    autoBackupFolder(): Promise<any>;
    /** asks 'autobackup:open' */
    autoBackupOpen?(): Promise<any>;
    onAutoBackup(f: any): any;
    /** asks 'pdf:export' */
    exportPdf(html: any, name: any): Promise<any>;
    /** asks 'png:export' */
    exportPng(html: any, name: any): Promise<any>;
    /** asks 'share:save' */
    shareSave(text: any, name: any, kind: any): Promise<any>;
    /** asks 'custom:list' */
    customFields(entity: any): Promise<any>;
    /** asks 'custom:add' */
    addCustomField(entity: any, field: any): Promise<any>;
    /** asks 'custom:remove' */
    removeCustomField(entity: any, id: any): Promise<any>;
    /** asks 'custom:group' */
    setCustomFieldGroup(entity: any, id: any, group: any): Promise<any>;
    setZoom?(factor: any): any;
    /** asks 'settings:get' */
    getSettings(): Promise<any>;
    /** asks 'settings:set' */
    setSettings(patch: any): Promise<any>;
    /** asks 'perf:stats' */
    perfStats(): Promise<any>;
    /** asks 'resources:begin' */
    resourceBegin(id: any, context: any): Promise<any>;
    /** asks 'resources:ledger' */
    resourceLedger(): Promise<any>;
    /** asks 'resume:get' */
    getResume?(): Promise<any>;
    /** asks 'resume:save' */
    saveResume?(snap: any): Promise<any>;
    /** asks 'resume:clear' */
    clearResume?(): Promise<any>;
    /** asks 'update:action' */
    updateCheck(action: any, payload: any): Promise<any>;
    onUpdateChange(callback: any): any;
    /** asks 'diagnostics:save' */
    diagnosticsSave(): Promise<any>;
    /** sends 'live:static' */
    liveStatic?(s: any): void;
    /** sends 'live:push' */
    livePush?(d: any): void;
    /** sends 'live:command' */
    liveCommand(c: any): void;
    onCommand(f: any): any;
    /** asks 'live:get' */
    liveGet(): Promise<any>;
    /** asks 'race:awake' */
    raceAwake?(on: any): Promise<any>;
    /** asks 'results:rescue' */
    rescueResults?(session: any, laps: any, name: any): Promise<any>;
    writeEpoch?(): any;
    /** sends 'live:closed' */
    liveClosed?(): void;
    /** sends 'home:changed' */
    homeChanged(): void;
    onLiveClosed(f: any): any;
    onSettingsChanged(f: any): any;
    onHomeChanged(f: any): any;
    /** asks 'live:fullscreen' */
    liveFullscreen(on: any): Promise<any>;
    /** asks 'win:fullscreen' */
    windowFullscreen?(on: any): Promise<any>;
    /** asks 'live:open' */
    liveOpen(): Promise<any>;
    /** asks 'net:status' */
    netStatus?(): Promise<any>;
    /** asks 'net:pair' */
    netPair(): Promise<any>;
    onHwChoose?(f: any): any;
    /** sends 'hw:chosen' */
    hwChosen(id: any): void;
    /** sends 'hw:auto-pick' */
    hwAutoPick(wish: any): void;
    onUnsavedQuery?(f: any): any;
    onLiveStatic(f: any): any;
    onLive(f: any): any;
    onLiveResync?(f: any): any;
  }
}
