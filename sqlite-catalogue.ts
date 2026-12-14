'use strict';
const C = require('./catalogue-read'),
  schema = require('./schema');
const { randomUUID } = require('node:crypto');
// A record's values are stored one row per value (fields), its frame beside them (records.shape). An object with no values in it (a car's
// `technical: {}` from the shared library) has no row, only its place in the frame. read() rebuilds a part from its values only (quick: car and
// list reads never load a frame); with { exact: true } it adds the frame's empty objects, so the part comes back exactly as it was saved. Use
// exact for evidence that is hashed or compared (a race's delivery original: an empty object lost there made it differ from the copy the
// shared library accepted, so that copy was never judged current).
function frameOf(s: SF.SqliteWorkSession, entity: string, id: string, parts: unknown[]): SF.SqliteRecordShape | null {
  const row = s.statement('SELECT shape FROM records WHERE entity=? AND id=?').get(entity, id);
  let node: SF.SqliteRecordShape | null | undefined = row ? JSON.parse(row.shape) : null;
  for (const p of parts) {
    if (!node || node[0] !== 'object') return null;
    node = node[1].find(([k]) => k === p)?.[1];
  }
  return node || null;
}
/** the empty objects of the frame that the values did not make (in place) */
function fillEmpty(target: Record<string, unknown>, frame: SF.SqliteRecordShape) {
  if (frame[0] !== 'object') return;
  for (const [k, next] of frame[1])
    if (next[0] === 'object') {
      if (!Object.hasOwn(target, k)) Object.defineProperty(target, k, { value: {}, enumerable: true });
      fillEmpty(target[k] as Record<string, unknown>, next);
    }
}
function read(s: SF.SqliteWorkSession, entity: string, id: string, parts: unknown[], { exact = false }: { exact?: boolean } = {}) {
  // Scalar leaves are selected directly; framed objects are reconstructed only when requested.
  const path = JSON.stringify(parts),
    leaf = s.statement('SELECT json FROM fields WHERE entity=? AND id=? AND path=?').get(entity, id, path);
  if (leaf) return JSON.parse(leaf.json);
  const prefix = path.slice(0, -1) + ',';
  const leaves = s
    .statement('SELECT path,json FROM fields WHERE entity=? AND id=? AND substr(path,1,?)=?')
    .all(entity, id, prefix.length, prefix);
  const frame = exact ? frameOf(s, entity, id, parts) : null;
  if (!leaves.length && frame?.[0] !== 'object') return undefined;
  const result = {};
  for (const l of leaves) {
    const p = JSON.parse(l.path).slice(parts.length);
    let target = result;
    for (const k of p.slice(0, -1)) {
      if (!Object.hasOwn(target, k)) Object.defineProperty(target, k, { value: {}, enumerable: true });
      target = (target as Record<string, object>)[k];
    }
    Object.defineProperty(target, p.at(-1), { value: JSON.parse(l.json), enumerable: true });
  }
  if (frame) fillEmpty(result, frame);
  return result;
}
// (audit 2026-11, speed) several top-level fields of one record in one query, each as read() gives it (undefined when it is not there)
function readFields(s: SF.SqliteWorkSession, entity: string, id: string, keys: string[]) {
  const want = new Set<string>(keys),
    leaves = new Map<string, string>(),
    trees = new Map<string, [string[], string][]>();
  for (const l of s.statement('SELECT path,json FROM fields WHERE entity=? AND id=?').all(entity, id)) {
    const p = JSON.parse(l.path);
    if (!Array.isArray(p) || !p.length || !want.has(p[0])) continue;
    if (p.length === 1) leaves.set(p[0], l.json);
    else {
      if (!trees.has(p[0])) trees.set(p[0], []);
      trees.get(p[0])!.push([p.slice(1), l.json]);
    }
  }
  const out = {};
  for (const k of keys) {
    if (leaves.has(k)) {
      (out as Record<string, unknown>)[k] = JSON.parse(leaves.get(k)!);
      continue;
    }
    const rows = trees.get(k);
    if (!rows) continue;
    const result = {};
    for (const [p, json] of rows) {
      let target = result;
      for (const x of p.slice(0, -1)) {
        if (!Object.hasOwn(target, x)) Object.defineProperty(target, x, { value: {}, enumerable: true });
        target = (target as Record<string, object>)[x];
      }
      Object.defineProperty(target, p.at(-1)!, { value: JSON.parse(json), enumerable: true });
    }
    (out as Record<string, unknown>)[k] = result;
  }
  return out;
}
function index(s: SF.SqliteWorkSession, entity: string, id: string) {
  s.statement('DELETE FROM catalogue_index WHERE entity=? AND id=?').run(entity, id);
  if (!s.statement('SELECT 1 FROM records WHERE entity=? AND id=?').get(entity, id)) return;
  const name = C.label(entity, (p: string[]) => read(s, entity, id, p));
  const linked =
    entity === 'slotcars' &&
    (s
      .statement(
        `SELECT 1 FROM fields WHERE entity=? AND id=? AND (path='["paddock"]' AND json NOT IN ('null','false','0','""') OR substr(path,1,11)='["paddock",') LIMIT 1`
      )
      .get(entity, id) ||
      s
        .statement(
          `SELECT 1 FROM records r,json_each(r.shape,'$[1]') m WHERE r.entity=? AND r.id=? AND json_extract(m.value,'$[0]')='paddock' AND json_extract(m.value,'$[1][0]')='object' LIMIT 1`
        )
        .get(entity, id));
  const local = !linked;
  s.statement('INSERT INTO catalogue_index VALUES(?,?,?,?,?,?)').run(entity, id, C.key(name), C.fold(name), name, local ? 1 : 0);
}
function upgrade(s: SF.SqliteWorkSession) {
  s.transaction(() => {
    const format = s.statement("SELECT value FROM info WHERE key='workingFormat'").get().value;
    if (['3', '4', '5', '6'].includes(format)) {
      if (!s.statement("SELECT value FROM info WHERE key='catalogueIdentity'").get()?.value) throw Error('Missing catalogue identity.');
      if (require('./sqlite-derived').tables(s, ['catalogue_index'])) {
        s.db.exec('CREATE INDEX IF NOT EXISTS catalogue_order ON catalogue_index(entity,local,sortKey,id);');
        return;
      }
    }
    if (!['2', '3', '4', '5', '6'].includes(format)) throw Error('Unsupported catalogue format.');
    s.db
      .exec(`CREATE TABLE catalogue_index(entity TEXT NOT NULL,id TEXT NOT NULL,sortKey TEXT NOT NULL,search TEXT NOT NULL,label TEXT NOT NULL,local INTEGER NOT NULL,PRIMARY KEY(entity,id));
      CREATE INDEX catalogue_order ON catalogue_index(entity,local,sortKey,id);`);
    for (const entity of C.ENTITIES)
      for (const { id } of s.statement('SELECT id FROM records WHERE entity=?').all(entity)) index(s, entity, id);
    if (format === '2') {
      s.statement("INSERT INTO info(key,value) VALUES('catalogueIdentity',?)").run(randomUUID());
      s.statement("UPDATE info SET value='3' WHERE key='workingFormat'").run();
    }
  });
}
function sync(s: SF.SqliteWorkSession) {
  for (const { entity, id } of s.changed.values()) if (C.ENTITIES.includes(entity)) index(s, entity, id);
}
function revision(s: SF.SqliteWorkSession) {
  return (
    s.statement("SELECT value FROM info WHERE key='catalogueIdentity'").get().value +
    ':' +
    // (2.4.0 review) a native restore gives a new editor generation: its journal numbers are never taken for the old ones
    (s.statement("SELECT value FROM info WHERE key='editorGeneration'").get()?.value || '') +
    ':' +
    String(s.statement('SELECT COALESCE(MAX(sequence),0) AS n FROM changes').get().n)
  );
}
// t is a collection, or [collection, id] for one record (for '@meta', of which other records change during every race)
function touches(c: { counts: object; requiresRefresh?: unknown; records?: unknown }, t: string | string[]) {
  if (typeof t === 'string') return Object.hasOwn(c.counts, t);
  if (!Object.hasOwn(c.counts, t[0])) return false;
  return (
    c.requiresRefresh !== false ||
    !Array.isArray(c.records) ||
    c.records.some((r: { entity?: string; id?: string } | null) => !r || (r.entity === t[0] && r.id === t[1]))
  );
}
// Whether none of these collections changed since that revision (2.2.5: a page cursor or a picture is not stale because laps were saved meanwhile).
function unchangedSince(store: SF.SqliteWorkSession, tables: (string | string[])[] | string[][], since: unknown) {
  const now = revision(store);
  if (now === since) return true;
  if (typeof since !== 'string') return false;
  const cut = since.lastIndexOf(':'),
    seq = Number(since.slice(cut + 1));
  if (cut < 0 || since.slice(0, cut) !== now.slice(0, now.lastIndexOf(':')) || !Number.isSafeInteger(seq)) return false; // (another database, or a restore)
  const first = store.statement('SELECT MIN(sequence) n FROM changes').get().n;
  if (first !== null && first > seq + 1) return false; // (the journal no longer reaches back to the cursor)
  if (seq > Number(now.slice(now.lastIndexOf(':') + 1))) return false; // (2.4.0 review: a cursor from beyond this journal, as after a restore)
  const rows = store.statement('SELECT changed FROM changes WHERE sequence>? ORDER BY sequence LIMIT 1001').all(seq);
  if (rows.length > 1000) return false;
  for (const { changed } of rows) {
    let c;
    try {
      c = JSON.parse(changed);
    } catch {
      return false;
    }
    if (!c || typeof c.counts !== 'object' || c.counts === null || tables.some((t: string | string[]) => touches(c, t))) return false;
  }
  return true;
}
function page(s: SF.SqliteWorkSession, entity: string, options: unknown) {
  const o = C.options(entity, options);
  return s.transaction(() => {
    const rev = revision(s);
    if (o.cursor && !unchangedSince(s, [entity, ['@meta', 'customFields']], o.cursor.revision)) throw C.stale();
    const where = ['entity=?', 'local=1'],
      args = [entity];
    if (o.cursor) {
      where.push('(sortKey,id)>(?,?)');
      args.push(o.cursor.key, o.cursor.id);
    }
    if (o.query) {
      where.push('instr(search,?)>0');
      args.push(o.query);
    }
    const rows = s
      .statement(`SELECT id,sortKey FROM catalogue_index WHERE ${where.join(' AND ')} ORDER BY sortKey,id LIMIT ?`)
      .all(...args, o.limit + 1);
    const custom = read(s, '@meta', 'customFields', [entity]) || [];
    const items = rows.slice(0, o.limit).map((r: { id: string }) => ({
      record: C.summary(entity, r.id, (p: string[]) => read(s, entity, r.id, p), custom),
      hasPicture:
        !!s
          .statement('SELECT 1 FROM assets WHERE entity=? AND id=? AND path=?')
          .get(entity, r.id, JSON.stringify([schema[entity].image])) || !!read(s, entity, r.id, [schema[entity].image]),
      galleryCount: schema[entity].gallery
        ? s
            .statement(
              "SELECT CASE WHEN json_valid(json) AND json_type(json)='array' THEN json_array_length(json) ELSE 0 END AS n FROM fields WHERE entity=? AND id=? AND path=?"
            )
            .get(entity, r.id, JSON.stringify([schema[entity].gallery]))?.n || 0
        : 0
    }));
    const last = rows[Math.min(rows.length, o.limit) - 1];
    // (SlotForge Grid) every match of the search, on all pages, for "48 of 64 cars shown"
    const total =
      s
        .statement(`SELECT count(*) AS n FROM catalogue_index WHERE entity=? AND local=1${o.query ? ' AND instr(search,?)>0' : ''}`)
        .get(...(o.query ? [entity, o.query] : [entity]))?.n ?? items.length;
    return {
      items,
      revision: rev,
      next: rows.length > o.limit ? { entity, query: o.query, revision: rev, key: last.sortKey, id: last.id } : null,
      total
    };
  });
}
function picture(s: SF.SqliteWorkSession, entity: string, id: string, expected: string) {
  C.check(entity);
  return s.transaction(() => {
    if (!unchangedSince(s, [entity], expected)) throw C.stale();
    const parts = [schema[entity].image],
      asset = s.asset(entity, id, parts);
    return asset ? `data:${asset.mime};base64,${asset.bytes.toString('base64')}` : read(s, entity, id, parts) || null;
  });
}
module.exports = { upgrade, sync, page, picture, read, readFields, revision, unchangedSince };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
