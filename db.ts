// The database: one JSON file on the user's PC, kept behind this small interface
// so the storage underneath can change later without touching the rest of the app.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const schema = require('./schema');
const CarStats = require('./renderer/carstats.js'); // the slotcar statistics (1.30.0): which laps count since the last service
const RaceLimit = require('./renderer/racelimit.js'); // what limits a race (1.62.0)

const TrackDesign = require('./renderer/trackdesign.js');
const PaddockRecords = require('./paddockrecords');
const VERSION = 1;

// 1.86.0: Track Call used to combine its action and its power behaviour in one
// value. Race Settings now keeps those choices separately, so a setup is easier
// to read and every timing interface can use the same rule.
const legacyTrackCall = (value: unknown) => {
  const old = String(value || 'yellowred');
  const table = {
    yellowred: ['yellowred', 'on', 'on'],
    yellowredcut: ['yellowred', 'on', 'off'],
    yellow: ['yellow', 'on', 'on'],
    yellowcut: ['yellow', 'off', 'on'],
    red: ['red', 'on', 'on'],
    redcut: ['red', 'on', 'off'],
    power: ['power', 'on', 'on'],
    none: ['none', 'on', 'on']
  };
  const [trackCallAction, trackCallYellowPower, trackCallRedPower] = (table as Record<string, string[]>)[old] || table.yellowred;
  return { trackCallAction, trackCallYellowPower, trackCallRedPower };
};

// Windows does not let a file be renamed while another process has it open. A short retry keeps a
// harmless read (an antivirus scan, backup, or the Performance report) from turning into a failed save.
const RENAME_RETRY_DELAYS = [25, 50, 100, 200, 400, 800, 1600, 3200];
async function renameAsyncWithRetry(from: string, to: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.promises.rename(from, to);
      return;
    } catch (x) {
      if (
        !x ||
        !(['EPERM', 'EACCES', 'EBUSY'] as unknown[]).includes((x as NodeJS.ErrnoException).code) ||
        attempt === RENAME_RETRY_DELAYS.length
      )
        throw x;
      await new Promise(resolve => setTimeout(resolve, RENAME_RETRY_DELAYS[attempt]));
    }
  }
}

// (2.4.0 review) the same retry for a save in the program's own time (an import, a restore, saving with the background switched off); a rename that
// still fails removes its temporary file
function renameSyncWithRetry(from: string, to: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (x) {
      // (the core waits here, so at most five short tries: under a second in all)
      if (!x || !(['EPERM', 'EACCES', 'EBUSY'] as unknown[]).includes((x as NodeJS.ErrnoException).code) || attempt === 5) {
        try {
          fs.unlinkSync(from);
        } catch {
          /* nothing to clean up */
        }
        throw x;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RENAME_RETRY_DELAYS[attempt]);
    }
  }
}

// Written whole to a file of its own, flushed to the disk, then renamed over the real file: a crash or a power cut leaves the earlier version, never half of a new one.
function writeAtomic(file: string, text: string) {
  const tmp = file + '.tmp',
    fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, text);
    try {
      fs.fsyncSync(fd);
    } catch {
      /* not every file system can flush */
    }
  } finally {
    fs.closeSync(fd);
  }
  renameSyncWithRetry(tmp, file);
}

// The same, without making the program wait for the disk (1.60.0): the writing and the flushing are done by the system's helper threads. The race save is written like this every
// few seconds in a race: on an SD card (a Raspberry Pi) flushing to the disk can take a long time, and a program that waits for it makes the window stutter.
async function writeAtomicAsync(file: string, text: string) {
  const tmp = file + '.tmp',
    fh = await fs.promises.open(tmp, 'w');
  try {
    await fh.writeFile(text);
    try {
      await fh.sync();
    } catch {
      /* not every file system can flush */
    }
  } finally {
    await fh.close();
  }
  await renameAsyncWithRetry(tmp, file);
}

// 1.61.2: the text of the database file is made and written in pieces (a picture in an item can be megabytes). A big text is cut in slices of a million characters, and a slice never
// ends between the two halves of a character that is made of two (an emoji): the file would get a wrong character there.
const SLICE = 1000000;
function* slicesOf(s: string, size = SLICE) {
  for (let p = 0; p < s.length;) {
    let e = Math.min(p + size, s.length);
    if (e < s.length) {
      const c = s.charCodeAt(e - 1);
      if (c >= 0xd800 && c <= 0xdbff) e++;
    }
    yield s.slice(p, e);
    p = e;
  }
}

// The pieces written one after the other, in the program's own time (the start, a restore, an import): the same file as writeAtomic gives for the pieces put together.
function writeChunksSync(file: string, chunks: string[]) {
  const tmp = file + '.tmp',
    fd = fs.openSync(tmp, 'w');
  try {
    try {
      for (const c of chunks) for (const s of slicesOf(c)) fs.writeSync(fd, s);
      try {
        fs.fsyncSync(fd);
      } catch {
        /* not every file system can flush */
      }
    } finally {
      fs.closeSync(fd);
    }
    renameSyncWithRetry(tmp, file);
  } catch (x) {
    try {
      fs.rmSync(tmp, { force: true }); // (follow-up audit: a write that failed leaves no half file behind)
    } catch {
      /* it stays */
    }
    throw x;
  }
}

// The pieces written in the background, by the system's helper threads. The file gets a name of its own while it is written ('.bg.tmp'), so a save in the program's own time can never
// write into it. The last step, the rename over the old file, is done by the helper threads too (the system frees the old file's space in that call: about 65 ms for a file of 150 MB,
// too long for the core). Right before it the question 'is this still the newest?' (current()) is asked, and renaming(true/false) tells while the rename is on its way.
async function writeChunksAsync(file: string, chunks: string[], current: () => boolean, renaming: (on: boolean) => void) {
  const tmp = file + '.bg.tmp',
    fh = await fs.promises.open(tmp, 'w');
  let done = false;
  try {
    for (const c of chunks) for (const s of slicesOf(c)) await fh.writeFile(s);
    try {
      await fh.sync();
    } catch {
      /* not every file system can flush */
    }
    done = true;
  } finally {
    await fh.close();
    if (!done) {
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* nothing to clean up */
      }
    }
  }
  if (!current()) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* already gone */
    }
    return false;
  }
  renaming(true);
  try {
    await renameAsyncWithRetry(tmp, file);
  } finally {
    renaming(false);
  }
  return true;
}

// 1.61.0: a file that is written in the background, one write at a time. While one write is on its way only the newest text waits for its turn (the file only ever holds the latest
// state), and everyone who asked for a write that was replaced is answered when the newer text is on the disk (or told that it could not be written). Used for the settings file.
class LatestWriter {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare file: string;
  declare idle: ((value?: unknown) => void)[];
  declare next: SF.DbWriteJob | null;
  declare running: boolean;
  declare stats: SF.DbWriteStats;
  declare written: string | null;
  constructor(file: string) {
    this.file = file;
    this.running = false;
    this.next = null;
    this.idle = [];
    this.written = null;
    this.stats = { writes: 0, lastMs: 0, maxMs: 0, failed: 0 };
  }
  pending() {
    return this.running || !!this.next;
  }
  // asking for the text that is already in the file, with nothing on its way, is answered at once (nothing is written)
  write(text: string) {
    if (!this.pending() && text === this.written) return Promise.resolve(true);
    return new Promise((resolve, reject) => {
      const job = this.next || (this.next = { text, waiters: [] });
      job.text = text;
      job.waiters.push({ resolve, reject });
      if (!this.running) this.run();
    });
  }
  // at once, in the program's own time: for the moments nothing else is writing (the start of the program, a restore). Gives false when a write is on its way (then ask write() instead).
  writeNow(text: string) {
    if (this.pending()) return false;
    if (text !== this.written) {
      writeAtomic(this.file, text);
      this.written = text;
    }
    return true;
  }
  async run() {
    this.running = true;
    while (this.next) {
      const job = this.next;
      this.next = null;
      let err = null;
      const t0 = process.hrtime.bigint();
      try {
        await writeAtomicAsync(this.file, job.text);
        this.written = job.text;
        this.stats.writes++;
        const ms = Math.round(Number(process.hrtime.bigint() - t0) / 1e5) / 10;
        this.stats.lastMs = ms;
        this.stats.maxMs = Math.max(this.stats.maxMs, ms);
      } catch (x) {
        err = x || new Error('The file could not be written.');
        this.stats.failed++;
      }
      job.waiters.forEach((w: SF.DbWriteWaiter) => (err ? w.reject(err) : w.resolve(true)));
    }
    this.running = false;
    this.idle.splice(0).forEach((r: (value?: unknown) => void) => r());
  }
  // resolves when nothing is being written or waiting to be
  whenIdle() {
    return this.pending() ? new Promise(r => this.idle.push(r)) : Promise.resolve();
  }
}

// 1.61.0: about how many characters a piece of data takes in the file, found by adding up the lengths of its texts (a picture is one text: no copying, no turning it into text)
function approxSize(v: unknown): number {
  if (typeof v === 'string') return v.length + 2;
  if (typeof v === 'number') return 8;
  if (typeof v === 'boolean') return 5;
  if (v === null || v === undefined) return 4;
  if (Array.isArray(v)) {
    let n = 2;
    for (let i = 0; i < v.length; i++) n += approxSize(v[i]) + 2;
    return n;
  }
  if (typeof v === 'object') {
    let n = 2;
    for (const k in v) n += k.length + 5 + approxSize((v as Record<string, unknown>)[k]);
    return n;
  }
  return 0;
}

// The settings are kept in a file of their own next to the database (1.61.0), 'name.settings.json' for 'name.json': a setting is changed all over the program, and the database
// holds every picture and sound, so writing it whole for each change stalled the core of the program for a third of a second to more than a second.
const settingsFileOf = (file: string) => String(file).replace(/\.json$/, '') + '.settings.json';

class Database {
  // (TypeScript: the helpers set on the class below it, type-only)
  declare static writeAtomic: typeof writeAtomic;
  declare static writeChunksSync: typeof writeChunksSync;
  declare static renameSyncWithRetry: typeof renameSyncWithRetry;
  declare static LatestWriter: typeof LatestWriter;
  declare static approxSize: typeof approxSize;
  declare static settingsFileOf: typeof settingsFileOf;
  declare static slicesOf: typeof slicesOf;
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare bg: boolean;
  declare catalogueEpoch: number | undefined;
  /** the identity of the catalogue's revisions, made by catalogue-read.ts on its first read */
  declare catalogueIdentity: string | undefined;
  declare data: SF.DatabaseFile;
  declare file: string;
  declare fsave: SF.DbFileSave;
  declare lastSave: Promise<unknown> | null;
  declare lastUndo: (() => void) | null;
  declare onSave: ((report: SF.DbSaveReport) => void) | null;
  declare opSeq: number | undefined;
  declare rewriting: boolean | undefined;
  declare rq: SF.DbResumeQueue | undefined;
  declare settingsPath: string;
  declare sizes: SF.DbTableSizes;
  declare stats: SF.DbSaveStats;
  declare sw: LatestWriter;
  declare syncGen: number;
  declare texts: WeakMap<object, string>;
  declare undo: Map<string, () => void>;
  declare undoing: boolean | undefined;
  constructor(file: string) {
    this.file = file;
    this.settingsPath = settingsFileOf(file);
    this.sw = new LatestWriter(this.settingsPath);
    this.stats = { saves: 0, lastMs: 0, maxMs: 0, textMs: 0, fileMs: 0, bytes: 0, failed: 0, background: false, bgSaves: 0, bgMaxMs: 0 }; // the full saves of the database file (the Performance report shows them)
    this.sizes = { at: 0, list: [] };
    this.onSave = null; // (1.61.1: the program may ask to be told about every full save: how long it took; main.js uses it for the Performance report)
    // 1.61.2: the text of each item as it stands in the file, so a save only makes the text again of what changed (an item is a row of a table: a driver, a slotcar, a lap ...). Whoever
    // changes an item must say so (touch, touchAll): an item that is not touched keeps the text it had, also in the file.
    this.texts = new WeakMap();
    this.bg = false; // true: a change is written in the background (main.js switches it on); false: in the program's own time, the change waits for the disk (the tests, and the choice 'off')
    this.fsave = { running: false, again: false, renaming: false, waiters: [], idle: [] };
    this.syncGen = 0; // counts the saves in the program's own time: a background write that started before one of them must not replace its file
    this.lastSave = null; // the answer of the newest change that is written in the background (saved() gives it)
    this.undo = new Map<string, () => void>(); // how to take a finished race out again when it could not be written in the background (see saveSessionAsync)
    try {
      fs.unlinkSync(file + '.bg.tmp');
    } catch {
      /* nothing was left by a stopped program */
    }
    this.data = this.load();
    this.loadSettingsFile();
    this.ensure();
    this.save();
    try {
      this.sw.writeNow(this.settingsText());
    } catch {
      /* the database file holds the settings too; every change is written to the settings file again */
    }
  }
  // The settings file, when there is one, holds the latest settings (every change is written there before anything else could be older). No file yet (the first start of
  // 1.61.0): the settings of the database file are used, and the file is made. A file that cannot be understood is kept under another name, as for the database.
  loadSettingsFile() {
    let text;
    try {
      text = fs.readFileSync(this.settingsPath, 'utf8');
    } catch (x) {
      if (x && (x as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw new Error(
        'The settings file cannot be read (' +
          ((x && (x as NodeJS.ErrnoException).code) || x) +
          '): ' +
          this.settingsPath +
          '. Close other programs that use it and start SlotForge Digital again. Nothing was changed.'
      );
    }
    try {
      const s = JSON.parse(text);
      if (s && typeof s === 'object' && !Array.isArray(s)) {
        this.data.settings = s;
        this.sw.written = text;
        return;
      }
    } catch {
      /* damaged, see below */
    }
    try {
      fs.copyFileSync(this.settingsPath, this.settingsPath.replace(/\.json$/, '') + '.damaged-' + Date.now() + '.json');
    } catch (x) {
      throw new Error(
        'The settings file is damaged and a copy of it could not be kept (' +
          ((x && (x as NodeJS.ErrnoException).code) || x) +
          '): ' +
          this.settingsPath +
          '. Nothing was changed.'
      );
    }
  }
  settingsText() {
    return JSON.stringify(this.data.settings, null, 2);
  }
  load() {
    let text;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch (x) {
      if (x && (x as NodeJS.ErrnoException).code === 'ENOENT') return {}; // no file yet: a fresh start
      // The file is there but cannot be read right now (locked by a virus scanner or a backup program, no permission): starting "fresh" would overwrite it with an empty database on the next save
      throw new Error(
        'The database file cannot be read (' +
          ((x && (x as NodeJS.ErrnoException).code) || x) +
          '): ' +
          this.file +
          '. Close other programs that use it and start SlotForge Digital again. Nothing was changed.'
      );
    }
    try {
      const d = JSON.parse(text);
      if (d && typeof d === 'object' && !Array.isArray(d)) return d;
    } catch {
      /* damaged, see below */
    }
    // The file exists but cannot be understood: keep it (the app would otherwise overwrite it with an empty database) and start fresh
    try {
      fs.copyFileSync(this.file, this.file.replace(/\.json$/, '') + '.damaged-' + Date.now() + '.json');
    } catch (x) {
      throw new Error(
        'The database file is damaged and a copy of it could not be kept (' +
          ((x && (x as NodeJS.ErrnoException).code) || x) +
          '): ' +
          this.file +
          '. Nothing was changed.'
      ); // (no copy, no overwrite)
    }
    return {};
  }
  ensure() {
    const d = this.data;
    d.version = d.version || VERSION;
    d.settings = Object.assign({ theme: 'dark' }, d.settings);
    d.customFields = d.customFields || {};
    for (const name of Object.keys(schema)) {
      d[name] = d[name] || [];
      d.customFields[name] = d.customFields[name] || [];
    }
    // older race setups had their fuel settings inside the setup: turn them into a fuel rule
    for (const r of d.racesetups) {
      if (r.fuel === 'on' && !r.fuelRules) {
        const rule = {
          id: crypto.randomUUID(),
          custom: {},
          name: `${r.name || 'Race setup'} fuel`,
          tank: r.fuelTank ?? 120,
          perLap: r.fuelPerLap ?? 1,
          paceSource: 'constant',
          paceTrack: '',
          paceManual: '',
          empty: r.fuelEmpty || 'retire',
          rate: r.fuelRate ?? 10
        };
        d.fuelrules.push(rule);
        r.fuelRules = rule.id;
      }
      if (r.firstLap === undefined) r.firstLap = 'skip'; // new in 0.32: the lap from the grid is not counted
      RaceLimit.upgrade(r); // new in 1.62.0: the session type Timed race is a Race limited by a time
      RaceLimit.upgradeScoring(r); // new in 1.65.0: heats limited by a time keep what they counted by (laps or points) in their own setting
      if (r.trackCallAction === undefined) Object.assign(r, legacyTrackCall(r.trackcall));
      if (r.trackCallYellowPower === undefined) r.trackCallYellowPower = 'on';
      if (r.trackCallRedPower === undefined) r.trackCallRedPower = 'on';
      // These two per-setup overrides were deliberately retired. Safety Car now
      // owns Yellow behaviour, and Adjust pads use the App Settings values.
      ['trackcall', 'lightsAfter', 'yellowTarget', 'yellowPoints', 'padPoints', 'padDamage', 'padSeconds', 'padLaps', 'padChamp'].forEach(
        k => {
          delete r[k];
        }
      );
      ['fuel', 'fuelTank', 'fuelPerLap', 'fuelEmpty', 'fuelRate'].forEach(k => {
        delete r[k];
      });
    }
    // Fuel Systems before 1.87 calculated a different consumption for faster and slower
    // laps. Preserve that established race behaviour while exposing the old target as the
    // new Manual reference. New Fuel Systems use a fixed amount; Push & Save owns all new
    // pace-related fuel variation.
    for (const f of d.fuelrules) {
      if (f.paceSource === undefined) {
        const target = Number(f.targetLap);
        f.paceSource = Number.isFinite(target) && target > 0 ? 'manual' : 'constant';
        f.paceTrack = '';
        f.paceManual = Number.isFinite(target) && target > 0 ? target : '';
        if (Number.isFinite(target) && target > 0) f.legacyPace = true;
      }
    }
    // new in 1.30.0: the laps since the last service. A car from before that has had no service yet, so every lap it has driven counts.
    for (const c of d.slotcars) if (!Number.isFinite(c.lapsSinceService)) c.lapsSinceService = CarStats.sinceOf(c);
  }
  // 1.61.2: say that an item was changed in place (its text in the file has to be made again), or that anything may have been changed (every text is made again)
  touch(item: object) {
    this.catalogueEpoch = (this.catalogueEpoch || 0) + 1;
    this.texts.delete(item);
  } // (a WeakMap says 'no' to anything that is not an object)
  touchAll() {
    this.catalogueEpoch = (this.catalogueEpoch || 0) + 1;
    this.texts = new WeakMap();
  }
  // The file as a list of pieces of text, which put together are exactly JSON.stringify(this.data, null, 2): the same layout as before, so every older version reads it. A table (a list
  // of items) is written item by item and the text of an item that was not touched is taken from the last time; everything else (the settings, the extra fields, the version) is made
  // again every time. This takes the core a few milliseconds when little changed, and as long as the old way when everything has to be made again.
  fileChunks() {
    const d = this.data,
      texts = this.texts,
      out = ['{'],
      isObj = (x: unknown) => x !== null && typeof x === 'object';
    let first = true,
      chars = 1;
    const push = (s: string) => {
      out.push(s);
      chars += s.length;
    };
    for (const key of Object.keys(d)) {
      const v = d[key];
      if (Array.isArray(v) && v.length) {
        push((first ? '\n  ' : ',\n  ') + JSON.stringify(key) + ': [');
        first = false;
        let group = '';
        for (let i = 0; i < v.length; i++) {
          const item = v[i];
          let t = texts.get(item);
          if (t === undefined) {
            t = (JSON.stringify(item, null, 2) ?? 'null').replace(/\n/g, '\n    ');
            if (isObj(item)) texts.set(item, t);
          }
          const piece = (i ? ',\n    ' : '\n    ') + t;
          if (piece.length > 200000) {
            if (group) {
              push(group);
              group = '';
            }
            push(piece);
          } else {
            group += piece;
            if (group.length > 500000) {
              push(group);
              group = '';
            }
          }
        }
        if (group) push(group);
        push('\n  ]');
      } else {
        const t = JSON.stringify(v, null, 2);
        if (t === undefined) continue; // (a value that has no text in JSON: left out, as JSON.stringify does)
        push((first ? '\n  ' : ',\n  ') + JSON.stringify(key) + ': ' + t.replace(/\n/g, '\n  '));
        first = false;
      }
    }
    push(first ? '}' : '\n}');
    return { chunks: out, chars };
  }
  // What the program calls when it has changed something and does not say what: every text is made again, and the change is written (in the background when that is switched on)
  save() {
    this.touchAll();
    return this.commit();
  }
  // The same, in the program's own time whatever is switched on (an import, a restore): it throws when the disk will not take it, and nothing else is writing at the same time
  saveNow() {
    this.touchAll();
    this.saveSync();
  }
  // A change is done in memory; now it has to get to the file. In the background (bg): the answer is a promise that is kept when the file has it, or broken with the reason; saved() gives
  // the newest of these. In the program's own time: it is written before this returns, and a disk that will not take it is an error here.
  commit() {
    this.catalogueEpoch = (this.catalogueEpoch || 0) + 1;
    if (!this.undoing) this.opSeq = (this.opSeq || 0) + 1; // (2.2.5: counts the changes; writing again after an undo is no change)
    if (!this.bg) {
      this.lastSave = null;
      this.saveSync();
      return null;
    }
    const p = this.saveBg();
    p.catch(() => {
      /* whoever waits for saved() gets the reason; the others look at the failed count in the report */
    });
    this.lastSave = p;
    return p;
  }
  saved() {
    return this.lastSave || Promise.resolve(true);
  }
  saveSync() {
    this.syncGen++;
    const t0 = process.hrtime.bigint(),
      { chunks, chars } = this.fileChunks(),
      t1 = process.hrtime.bigint(),
      st = this.stats;
    try {
      writeChunksSync(this.file, chunks);
    } catch (x) {
      st.failed++;
      throw x;
    }
    const t2 = process.hrtime.bigint();
    // (a write in the background that is just renaming its older text over the file would put that older text back: it writes the newest state once more right after)
    if (this.fsave.renaming) this.fsave.again = true;
    this.noteSave({ text: t1 - t0, file: t2 - t1, chars, background: false });
  }
  // the numbers of a full save (the Performance report shows them). ms = how long the core was busy: all of it in the program's own time, only the making of the text in the background
  noteSave({ text, file, chars, background }: SF.DbSaveNote) {
    const ms = (d: bigint) => Math.round(Number(d) / 1e5) / 10,
      st = this.stats;
    st.saves++;
    st.textMs = ms(text);
    st.fileMs = ms(file);
    st.lastMs = background ? st.textMs : ms(text + file);
    st.maxMs = Math.max(st.maxMs, st.lastMs);
    st.bytes = chars;
    st.background = background;
    if (background) {
      st.bgSaves++;
      st.bgMaxMs = Math.max(st.bgMaxMs, st.textMs);
    }
    if (this.onSave) {
      try {
        this.onSave({ ms: st.lastMs, textMs: st.textMs, fileMs: st.fileMs, bytes: st.bytes, background });
      } catch {
        /* a note for the report must never stop a save */
      }
    }
  }
  // In the background, one write at a time: while one is on its way, the changes that come are written together by the next one (the file only ever holds the newest state). The text is made
  // in one go at the start of a write (so the file is always one state of the database, never half of two), the writing is done by the system's helper threads.
  saveBg() {
    const f = this.fsave;
    return new Promise((resolve, reject) => {
      f.waiters.push({ resolve, reject });
      f.again = true;
      if (!f.running) this.runSave();
    });
  }
  async runSave() {
    const f = this.fsave;
    f.running = true;
    try {
      while (f.again) {
        f.again = false;
        const batch = f.waiters.splice(0),
          gen = this.syncGen,
          st = this.stats;
        let err: Error | null = null;
        try {
          const t0 = process.hrtime.bigint(),
            { chunks, chars } = this.fileChunks(),
            t1 = process.hrtime.bigint();
          const renamed = await writeChunksAsync(
              this.file,
              chunks,
              () => this.syncGen === gen,
              (on: boolean) => {
                f.renaming = on;
              }
            ),
            t2 = process.hrtime.bigint();
          if (renamed) this.noteSave({ text: t1 - t0, file: t2 - t1, chars, background: true });
        } catch (x) {
          err = (x as Error) || new Error('The database file could not be written.');
          st.failed++;
          console.error('[database]', (err && err.message) || err);
        }
        if (err)
          batch
            .slice()
            .reverse()
            .forEach((w: SF.DbWriteWaiter) => w.reject(err));
        else batch.forEach((w: SF.DbWriteWaiter) => w.resolve(true)); // (2.2.5: the latest change is taken back first)
        if (err && f.again) await new Promise(r => setImmediate(r)); // (and the undos run before the next write makes its text)
      }
    } finally {
      f.running = false;
      f.idle.splice(0).forEach((r: (value?: unknown) => void) => r());
    }
  }
  filePending() {
    return this.fsave.running || !!this.rewriting;
  } // (a change that asks for another round while a write is running is picked up by that same run)
  // resolves when no change is on its way to the database file
  fileIdle(): Promise<unknown> {
    if (this.rewriting) return new Promise(r => setImmediate(r)).then((): Promise<unknown> => this.fileIdle());
    return this.fsave.running ? new Promise(r => this.fsave.idle.push(r)) : Promise.resolve();
  } // (a write after an undo that is about to start counts too)
  check(entity: string) {
    if (!Object.hasOwn(schema, entity)) throw new Error('Unknown item type: ' + entity);
  }
  list(entity: string) {
    this.check(entity);
    return this.data[entity];
  }
  // Targeted read boundary. The JSON adapter still scans its in-memory table;
  // a future indexed backend can replace it without sending a whole list to UI.
  getRecord(entity: string, id: string) {
    this.check(entity);
    const row = this.data[entity].find((r: SF.RecordBase) => r.id === id);
    return row === undefined ? null : structuredClone(row);
  }
  isPaddockLinkedCar(id: string) {
    return !!this.data.slotcars.find((row: SF.Slotcar) => row.id === id)?.paddock;
  }
  localCarSummaries() {
    return this.data.slotcars.map((row: SF.Slotcar & { paddock?: { databaseId: string; carId: string } }) => ({
      id: row.id,
      brand: row.brand,
      manufacturer: row.manufacturer,
      model: row.model,
      paddock: row.paddock ? { databaseId: row.paddock.databaseId, carId: row.paddock.carId } : null
    }));
  }
  // (audit 2.2.5) A change whose write fails is taken back, as saveSession does: at once when the file is written in the program's own time, or by
  // takeUndo() when a background write fails (DataRepository does that). Undoing never overwrites what was changed again since: per field,
  // or for a removal only when nothing at all was changed after it.
  guard(undo: (unchanged: boolean) => void) {
    let p;
    try {
      p = this.commit();
    } catch (x) {
      undo(true);
      this.touchAll();
      throw x;
    }
    const seq = this.opSeq; // (undo(unchanged): whether no other change was made since this one was written)
    this.lastUndo = p
      ? () => {
          undo(this.opSeq === seq);
          this.touchAll();
          this.rewrite();
        }
      : null;
    return p;
  }
  takeUndo() {
    const u = this.lastUndo;
    this.lastUndo = null;
    return u;
  }
  // after an undo the file is written again, so that it never keeps a change that was reported as failed (a write that was already on its way may have
  // taken it along); the undos of one failed write all run first (they are in the same turn), then one write follows
  rewrite() {
    if (!this.bg || this.rewriting) return;
    this.rewriting = true;
    setImmediate(() => {
      this.rewriting = false;
      this.undoing = true;
      try {
        this.commit();
      } finally {
        this.undoing = false;
      }
    });
  }
  // What a removal may change, kept to put it back. The rows themselves stay the same objects (a copy of their own fields is kept), so whatever still holds
  // a row keeps holding the real one; small tables of settings are copied whole. Laps are only ever taken out, never changed: the list is enough.
  tablesNow(names: string[]) {
    const out = {};
    for (const n of new Set<string>(names)) {
      const t = this.data[n];
      if (t === undefined) (out as Record<string, SF.DbSavedTable>)[n] = { missing: true };
      else if (n === 'laps') (out as Record<string, SF.DbSavedTable>)[n] = { list: t.slice() };
      else if (n === 'slotcars' || n === 'sessions')
        (out as Record<string, SF.DbSavedTable>)[n] = {
          list: t.slice(),
          rows: t.map((r: Record<string, unknown> & { paddockDelivery?: object }) => [
            r,
            { ...r, ...(r.paddockDelivery ? { paddockDelivery: { ...r.paddockDelivery } } : {}) }
          ])
        };
      else (out as Record<string, SF.DbSavedTable>)[n] = { copy: structuredClone(t) };
    }
    return out;
  }
  putBack(saved: Record<string, SF.DbSavedTable>) {
    for (const [n, s] of Object.entries<SF.DbSavedTable>(saved)) {
      if (s.missing) {
        delete this.data[n];
        continue;
      }
      if (s.copy !== undefined) {
        this.data[n] = s.copy;
        continue;
      }
      this.data[n] = s.list;
      for (const [row, own] of s.rows || []) {
        for (const k of Object.keys(row)) if (!Object.hasOwn(own, k)) delete row[k];
        Object.assign(row, own);
      }
    }
  }
  untilChanged(saved: Record<string, SF.DbSavedTable>) {
    return (unchanged: boolean) => {
      if (unchanged) this.putBack(saved);
    };
  }
  removalTables(entity: string) {
    const lapsToo = ['tracks', 'drivers', 'slotcars', 'laps'].includes(entity);
    return [
      ...require('./record-cascades').dependencies(entity),
      ...(lapsToo ? ['laps', 'slotcars', 'sessions', 'paddock'] : []),
      ...(entity === 'raceclasses' ? ['slotcars', 'drivers', 'teams'] : [])
    ];
  }
  add(entity: string, item: Record<string, unknown>) {
    this.check(entity);
    if (entity === 'tracks' && Object.hasOwn(item, 'trackDesign'))
      item = { ...item, trackDesign: TrackDesign.validateSaved(item.trackDesign) };
    const row = Object.assign({ custom: {} }, item, { id: crypto.randomUUID() });
    this.data[entity].push(row);
    this.guard(() => {
      const list = this.data[entity],
        i = list.indexOf(row);
      if (i >= 0) list.splice(i, 1);
    });
    return row;
  }
  update(entity: string, id: string, patch: Record<string, unknown>) {
    this.check(entity);
    if (entity === 'tracks' && Object.hasOwn(patch, 'trackDesign'))
      patch = { ...patch, trackDesign: TrackDesign.validateSaved(patch.trackDesign) };
    const row = this.data[entity].find((r: SF.RecordBase) => r.id === id);
    if (!row) throw new Error('Not found');
    const keys = Object.keys(patch).filter(k => k !== 'id'),
      before = Object.fromEntries(keys.map(k => [k, Object.hasOwn(row, k) ? { v: row[k] } : null]));
    Object.assign(row, patch, { id });
    const after = Object.fromEntries(keys.map(k => [k, row[k]]));
    this.touch(row);
    const session =
        entity === 'laps' ? this.data.sessions.find((s: SF.Session) => s.id === row.sessionId) : entity === 'sessions' ? row : null,
      delivery = session ? session.paddockDelivery : undefined;
    if (entity === 'laps') {
      if (session) {
        PaddockRecords.revise(this.data, session);
        this.touch(session);
      }
    }
    if (
      entity === 'sessions' &&
      row.paddockDelivery?.transport === 'engine' &&
      (Object.hasOwn(patch, 'champ') || Object.hasOwn(patch, 'standings'))
    )
      PaddockRecords.revise(this.data, row);
    const revised = session ? session.paddockDelivery : undefined;
    this.guard(() => {
      for (const k of keys) {
        if (!Object.is(row[k], after[k])) continue;
        if (before[k]) row[k] = before[k].v;
        else delete row[k];
      }
      if (session && session.paddockDelivery === revised && revised !== delivery) session.paddockDelivery = delivery;
    });
    return row;
  }
  // Laps are removed together with whatever they belong to; cars' laps-driven counters follow.
  removeLapsWhere(pred: (lap: SF.Lap) => boolean) {
    const gone = this.data.laps.filter(pred),
      sessionDate = new Map<string, string | undefined>(this.data.sessions.map((s: SF.Session) => [s.id, s.date]));
    this.data.laps = this.data.laps.filter((l: SF.Lap) => !pred(l));
    for (const l of gone) {
      const car = this.data.slotcars.find((c: SF.Slotcar) => c.id === l.carId);
      if (car) {
        if (CarStats.afterService(car, l, sessionDate.get(l.sessionId))) car.lapsSinceService = Math.max(0, CarStats.sinceOf(car) - 1); // (a lap from before the last service was not in that count)
        car.lapsDriven = Math.max(0, (car.lapsDriven || 0) - 1);
        this.touch(car);
      }
    }
  }
  linkedLaps(entity: string, id: string) {
    const key = ({ tracks: 'trackId', drivers: 'driverId', slotcars: 'carId' } as Record<string, string>)[entity];
    return key ? this.data.laps.filter((l: SF.Lap) => l[key] === id).length : 0;
  }
  // (2.4.0) App Settings > Shared Library: prepare a race whose conversion failed again ('reconvert'), or take one that never reached the library
  // off the list ('remove'). Returns whether the race changed.
  libraryResult(sessionId: string, action: string) {
    const H = require('./shared-library-history'),
      s = this.data.sessions.find((r: SF.Session) => r.id === sessionId);
    if (!s) throw new Error('Not found');
    const delivery = s.paddockDelivery;
    if (action === 'remove') H.dismiss(s);
    else if (action !== 'reconvert' || !H.reconvert(this.data, s)) return false;
    this.touch(s);
    this.guard(() => {
      s.paddockDelivery = delivery;
    });
    return true;
  }
  remove(entity: string, id: string) {
    this.check(entity);
    const saved = this.tablesNow(this.removalTables(entity));
    try {
      require('./record-cascades').remove(this.data, entity, id, (pred: (lap: SF.Lap) => boolean) => this.removeLapsWhere(pred));
    } catch (x) {
      this.putBack(saved);
      this.touchAll();
      throw x;
    } // (a removal that stops half-way leaves nothing half-done)
    this.touchAll(); // (a removal changes items of other tables too: every text is made again, as before 1.61.2)
    this.guard(this.untilChanged(saved));
  }
  // (2.4) A duplicate driver merged into the one that is kept, all or nothing as remove(). A relabelled lap is a new object (the saved laps list keeps the
  // old ones, so putting back is enough); the laps stay with the same cars, so the cars' lap counters do not change.
  mergeDrivers(fromId: string, intoId: string) {
    const saved = this.tablesNow(this.removalTables('drivers'));
    let laps = 0;
    try {
      require('./record-cascades').merge(
        this.data,
        fromId,
        intoId,
        (pred: (lap: SF.Lap) => boolean, patch: { driverId: string; driverName?: string }) => {
          this.data.laps = this.data.laps.map((l: SF.Lap) => {
            if (!pred(l)) return l;
            laps++;
            const next: SF.Lap = { ...l, driverId: patch.driverId };
            if (Object.hasOwn(l, 'driverName') && Object.hasOwn(patch, 'driverName')) next.driverName = patch.driverName;
            return next;
          });
        }
      );
    } catch (x) {
      this.putBack(saved);
      this.touchAll();
      throw x;
    }
    this.touchAll();
    this.guard(this.untilChanged(saved));
    return { merged: true, fromId, intoId, laps };
  }
  // One finished session with all of its laps, saved in a single write.
  saveSession(session: SF.NewSession, laps: SF.NewLap[]) {
    if (session.saveKey !== undefined) {
      if (typeof session.saveKey !== 'string' || !session.saveKey || session.saveKey.length > 200)
        throw Error('Invalid finalization identity.');
      const prior = this.data.sessions.find((s: SF.Session) => s.saveKey === session.saveKey);
      if (prior) return prior.id;
      // (audit 2026-11) as SQLite does: a race that was saved and then deleted is not saved again from old recovery data
      if ((this.data.deletedSaveKeys || []).includes(session.saveKey))
        throw Error('This race was already finalized and its result deleted.');
    }
    const s = { ...session, id: crypto.randomUUID() },
      before = new Map<SF.Slotcar, { since: SF.Num | undefined; driven: SF.Num | undefined }>(),
      added: SF.Lap[] = [];
    const storedRows = laps.map((l: SF.NewLap) => ({ ...l, id: crypto.randomUUID(), sessionId: s.id }));
    PaddockRecords.prepare(this.data, s, storedRows);
    this.data.sessions.push(s);
    for (const l of storedRows) {
      const row = l;
      this.data.laps.push(row);
      added.push(row);
      const car = this.data.slotcars.find((c: SF.Slotcar) => c.id === l.carId);
      if (car) {
        if (!before.has(car)) before.set(car, { since: car.lapsSinceService, driven: car.lapsDriven });
        if (CarStats.afterService(car, l, s.date)) car.lapsSinceService = CarStats.sinceOf(car) + 1; // (sinceOf is every lap driven for a car that was never counted that way)
        car.lapsDriven = (car.lapsDriven || 0) + 1;
        this.touch(car);
      }
    }
    // The disk would not take it (full, locked): take the session out again, so that saving it once more does not leave two copies, and the counters stay true
    const takeOut = () => {
      const gone = new Set<SF.Lap>(added);
      this.data.laps = this.data.laps.filter((l: SF.Lap) => !gone.has(l));
      this.data.sessions = this.data.sessions.filter((q: SF.Session) => q !== s);
      for (const [car, b] of before) {
        car.lapsSinceService = b.since;
        car.lapsDriven = b.driven;
        this.touch(car);
      }
    };
    let p;
    try {
      p = this.commit();
    } catch (x) {
      takeOut();
      throw x;
    }
    if (p) this.undo.set(s.id, takeOut); // (written in the background: saveSessionAsync takes the session out when the write fails)
    return s.id;
  }
  // 1.61.2: the same, answered when the file has it. A write in the background that fails takes the session out again, as the write in the program's own time does.
  async saveSessionAsync(session: SF.NewSession, laps: SF.NewLap[]) {
    const id = this.saveSession(session, laps);
    try {
      await this.saved();
    } catch (x) {
      const out = this.undo.get(id);
      this.undo.delete(id);
      if (out) out();
      throw x;
    }
    this.undo.delete(id);
    return id;
  }
  removeSession(id: string) {
    const saved = this.tablesNow(['laps', 'slotcars', 'sessions', 'paddock']);
    const session = this.data.sessions.find((s: SF.Session) => s.id === id);
    if (session) {
      try {
        PaddockRecords.withdraw(this.data, session, 'Session deleted in Timing.');
      } catch (x) {
        this.putBack(saved);
        this.touchAll();
        throw x;
      }
    }
    this.removeLapsWhere((l: SF.Lap) => l.sessionId === id);
    this.data.sessions = this.data.sessions.filter((s: SF.Session) => s.id !== id);
    if (session && typeof session.saveKey === 'string' && session.saveKey)
      this.data.deletedSaveKeys = [...(this.data.deletedSaveKeys || []), session.saveKey].slice(-500); // (audit 2026-11)
    this.touchAll();
    this.guard(this.untilChanged(saved));
  }
  listCustomFields(entity: string) {
    this.check(entity);
    return this.data.customFields[entity];
  }
  // The group of the form a field is shown in: one of the groups of that form, or '' for More (also when the group is not known).
  groupOf(entity: string, group: unknown) {
    return typeof group === 'string' && (schema[entity].groups || []).some((g: { id: string }) => g.id === group) ? group : '';
  }
  addCustomField(entity: string, { label, type, options, group }: SF.DbCustomFieldInput) {
    this.check(entity);
    const field = { id: crypto.randomUUID().slice(0, 8), label, type, options: options || [], group: this.groupOf(entity, group) };
    this.data.customFields[entity].push(field);
    this.guard(() => {
      const list = this.data.customFields[entity],
        i = list.indexOf(field);
      if (i >= 0) list.splice(i, 1);
    });
    return field;
  }
  setCustomFieldGroup(entity: string, id: string, group: string) {
    this.check(entity);
    const field = this.data.customFields[entity].find((f: SF.DbCustomField) => f.id === id);
    if (!field) throw new Error('Unknown extra field');
    const was = field.group;
    field.group = this.groupOf(entity, group);
    const now = field.group;
    this.guard(() => {
      if (field.group === now) field.group = was;
    });
    return field;
  }
  removeCustomField(entity: string, id: string) {
    this.check(entity);
    const fields = this.data.customFields[entity],
      values = this.data[entity]
        .filter((row: { custom?: Record<string, unknown> }) => row.custom && Object.hasOwn(row.custom, id))
        .map((row: { custom: Record<string, unknown> }) => [row, row.custom[id]]);
    this.data.customFields[entity] = this.data.customFields[entity].filter((f: SF.DbCustomField) => f.id !== id);
    for (const row of this.data[entity]) if (row.custom) delete row.custom[id];
    this.touchAll();
    this.guard((unchanged: boolean) => {
      if (!unchanged) return;
      this.data.customFields[entity] = fields;
      for (const [row, v] of values) {
        row.custom = row.custom || {};
        row.custom[id] = v;
      }
    });
  }
  // Restoring a backup: everything is replaced by the data from the file (missing parts get their defaults).
  replaceAll(data: unknown) {
    const old = this.data;
    let wrote = false;
    try {
      this.data = JSON.parse(JSON.stringify(data));
      this.ensure();
      this.saveNow();
      wrote = true;
      this.putSettings();
    } catch (x) {
      this.data = old;
      if (wrote) {
        this.touchAll();
        try {
          this.saveNow();
        } catch (y) {
          console.error('[restore] could not put the earlier database back:', (y && (y as Error).message) || y);
        }
      }
      throw x;
    } // a file that cannot be used leaves what is there untouched (audit 2.2.5: also when only the settings could not be written)
  }
  getSettings() {
    return this.data.settings;
  }
  // The settings file gets the settings as they are now: at once when nothing is being written to it, else after what is on its way (the newest text is the last one written).
  putSettings() {
    const text = this.settingsText();
    if (!this.sw.writeNow(text)) this.sw.write(text).catch((x: Error) => console.error('[settings]', (x && x.message) || x));
  }
  // A setting is changed in the settings file only (1.61.0), in the background: the program does not wait for the disk. The answer comes when the file is written (or with the
  // reason it could not be); the settings in memory are changed at once.
  setSettingsAsync(patch: SF.Settings) {
    Object.assign(this.data.settings, patch);
    return this.sw.write(this.settingsText()).then(() => this.data.settings);
  }
  // The same, in the program's own time (tests, and anything that cannot wait): the settings file is written before this returns, unless a write is on its way, then after it.
  setSettings(patch: SF.Settings) {
    Object.assign(this.data.settings, patch);
    this.putSettings();
    return this.data.settings;
  }
  // A race that is running is kept in a file of its own (1.9.0), so that a crash or a power cut does not lose it: the race screen saves a snapshot every few seconds and the Home tab offers to carry on.
  // The file sits next to the database and is written whole, then renamed, so a cut in the middle leaves the earlier snapshot.
  resumeFile() {
    return path.join(path.dirname(this.file), 'race-resume.json');
  }
  getResume() {
    // (a heat race that waits between two races has no engine, only the state of its heats: 1.24.0)
    try {
      const x = JSON.parse(fs.readFileSync(this.resumeFile(), 'utf8'));
      return x && x.v === 1 && x.race && (x.eng || (x.heat && x.heat.state)) ? x : null;
    } catch {
      return null;
    }
  }
  setResume(
    snap: any // any: untrusted IPC payload (the race screen's snapshot, checked here)
  ) {
    if (!snap || typeof snap !== 'object' || snap.v !== 1) return false;
    writeAtomic(this.resumeFile(), JSON.stringify(snap));
    return true;
  }
  clearResume() {
    try {
      fs.unlinkSync(this.resumeFile());
    } catch {
      /* nothing was kept */
    }
    return true;
  }
  // The same three, as the program uses them while a race is running (1.60.0): saving and clearing are done in the background, one at a time and in the order they came.
  // When a newer save or clear comes while one is being written, only the newest is done after it (the file only ever holds the latest state), and the ones it replaced
  // are answered when it is done. A save that was asked before a clear can never bring the file back after it.
  // The answer of a save is true when it was written (false: it is not a snapshot, or the writing failed).
  saveResumeAsync(
    snap: any // any: untrusted IPC payload (the race screen's snapshot, checked here)
  ) {
    if (!snap || typeof snap !== 'object' || snap.v !== 1) return Promise.resolve(false);
    let text;
    try {
      text = JSON.stringify(snap);
    } catch {
      return Promise.resolve(false);
    }
    return this.queueResume({ op: 'write', text });
  }
  clearResumeAsync() {
    return this.queueResume({ op: 'clear' });
  }
  queueResume(job: SF.DbResumeJob) {
    const q =
      this.rq || (this.rq = { running: false, next: null, waiters: [], idle: [], stats: { writes: 0, lastMs: 0, maxMs: 0, failed: 0 } });
    return new Promise(resolve => {
      if (q.next) {
        job.waiters = q.next.waiters;
      } else job.waiters = [];
      job.waiters!.push(resolve);
      q.next = job;
      if (!q.running) this.runResume();
    });
  }
  async runResume() {
    const q = this.rq!;
    q.running = true;
    while (q.next) {
      const job = q.next;
      q.next = null;
      let ok = true;
      const t0 = process.hrtime.bigint();
      try {
        if (job.op === 'write') {
          await writeAtomicAsync(this.resumeFile(), job.text);
          q.stats.writes++;
          const ms = Number(process.hrtime.bigint() - t0) / 1e6;
          q.stats.lastMs = Math.round(ms * 10) / 10;
          q.stats.maxMs = Math.max(q.stats.maxMs, q.stats.lastMs);
        } else {
          try {
            await fs.promises.unlink(this.resumeFile());
          } catch (error: unknown) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          }
        }
      } catch (x) {
        ok = false;
        q.stats.failed++;
        console.error('[race save]', (x && (x as Error).message) || x);
      }
      job.waiters!.forEach((r: (ok: boolean) => void) => r(ok));
    }
    q.running = false;
    q.idle.splice(0).forEach((r: (value?: unknown) => void) => r());
  }
  resumePending() {
    const q = this.rq;
    return !!q && (q.running || !!q.next);
  }
  // resolves when nothing is being written or waiting to be (a read of the file waits for this, so it never sees a file that is half way)
  resumeIdle() {
    return this.resumePending() ? new Promise(r => this.rq!.idle.push(r)) : Promise.resolve();
  }
  // 1.61.0: anything on its way to a file in the background (the race save, the settings file; since 1.61.2 the database file too): closing the program waits for it
  writesPending() {
    return this.resumePending() || this.sw.pending() || this.filePending();
  }
  writesIdle() {
    return Promise.all([this.resumeIdle(), this.sw.whenIdle(), this.fileIdle()]).then(() => undefined);
  }
  // how the database goes (the Performance report shows it): the size of the file and the full saves, the settings file, and the biggest tables by a count of their texts (kept for a minute)
  dbStats() {
    const now = Date.now();
    if (now - this.sizes.at > 60000 || now < this.sizes.at) {
      const list = Object.keys(this.data)
        .map(k => ({ name: k, bytes: approxSize(this.data[k]) }))
        .filter(x => x.bytes > 0)
        .sort((a, b) => b.bytes - a.bytes);
      this.sizes = { at: now, list, total: list.reduce((t, x) => t + x.bytes, 0) };
    }
    const w = this.sw.stats;
    return {
      file: { ...this.stats, on: !!this.bg },
      settings: {
        bytes: this.sw.written ? this.sw.written.length : 0,
        writes: w.writes,
        lastMs: w.lastMs,
        maxMs: w.maxMs,
        failed: w.failed
      },
      tables: this.sizes.list.slice(0, 5),
      total: this.sizes.total || 0
    };
  }
  // how the saving of the race goes: the number of saves, how long the last and the slowest took, and how many failed (the Performance line shows it)
  resumeStats() {
    return this.rq ? { ...this.rq.stats } : { writes: 0, lastMs: 0, maxMs: 0, failed: 0 };
  }
}

Database.writeAtomic = writeAtomic;
Database.writeChunksSync = writeChunksSync; // (audit 2026-11: a backup is written in pieces, as the database itself)
Database.renameSyncWithRetry = renameSyncWithRetry; // (2.4.0 review)
Database.LatestWriter = LatestWriter;
Database.approxSize = approxSize;
Database.settingsFileOf = settingsFileOf;
Database.slicesOf = slicesOf; // (the backups, exports and PDFs that main.js writes are written the same way)
module.exports = Database;
export type { Database }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3; the class is exported as a type for the files that require it)
