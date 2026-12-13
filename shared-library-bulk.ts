'use strict';
import type { SharedLibraryClient } from './shared-library-client.ts';
const T = require('./transfer');
function wrap(
  bulk: any, // any: bulk-storage.ts JsonBulkStorage or SqliteBulkStorage, used by method name: the two classes share no type, and the SQLite one answers with the worker's unknown replies
  records: any, // any: one of the repositories used by method name (data-repository.ts or sqlite-app-repository.ts), which share no class or interface
  client: SharedLibraryClient,
  profile: string
) {
  async function collect(picks: Record<string, unknown> | null | undefined, deps = true, info: unknown = {}) {
    const data: any = { customFields: {} }, // any: the tables by name and their custom fields, as an export holds them
      queue = [],
      seen = new Set<string>();
    let bytes = 0;
    for (const e of T.ORDER) {
      data[e] = [];
      data.customFields[e] = await records.customFields(e);
    }
    const add = async (e: string, id: string, follow: boolean) => {
      const key = JSON.stringify([e, id]);
      if (seen.has(key)) return;
      seen.add(key);
      const row = await records.get(e, id);
      if (!row) return;
      bytes += Buffer.byteLength(JSON.stringify(row));
      if (bytes > 48 * 1024 * 1024) throw Error('Selected items exceed 48 MiB. Create a complete backup instead.');
      data[e].push(row);
      queue.push([e, row, follow]);
    };
    for (const [e, ids] of Object.entries(picks || {})) {
      if (!T.ORDER.includes(e) || !Array.isArray(ids)) throw Error('Invalid export selection.');
      for (const id of ids) await add(e, id, deps || e === 'sessions');
    }
    for (let n = 0; n < queue.length; n++) {
      const [e, row, follow] = queue[n];
      if (e === 'sessions') {
        // any: a race of the store with its laps (they join the queue of evidence, whose rows are read by field)
        const detail: any = await records.historySession(row.sessionType === 'tokens' ? 'tokens' : 'racing', row.id, { exportAll: true });
        for (const lap of detail?.laps || []) {
          bytes += Buffer.byteLength(JSON.stringify(lap));
          if (bytes > 48 * 1024 * 1024) throw Error('Selected race evidence exceeds 48 MiB. Create a complete backup instead.');
          data.laps.push(lap);
          queue.push(['laps', lap, true]);
        }
      }
      if (follow && e === 'slotcars' && /^C_[A-F0-9]{16,32}$/.test(row.tyreCompound || ''))
        for (const system of await records.list('tyrewearsystems'))
          if (system.tyres?.[row.tyreCompound]) await add('tyrewearsystems', system.id, true);
      if (follow) for (const ref of T.refsOf(e, row)) await add(ref.entity, ref.get(), true);
    }
    return T.collect(data, picks, deps, info);
  }
  const adapter = {
    collect,
    async dependencies(picks: Record<string, unknown[]> | null | undefined) {
      const all = (await collect(picks, true)).items,
        required = (await collect({ sessions: picks?.sessions || [] }, false)).items,
        out: Record<string, { id: string; required: boolean }[]> = {};
      for (const e of T.ORDER) {
        if (e === 'laps' || !all[e]) continue;
        const own = new Set<unknown>(picks?.[e] || []),
          need = new Set<unknown>((required[e] || []).map((x: { id: string }) => x.id));
        const rows = all[e]
          .filter((r: { id: string }) => !own.has(r.id))
          .map((r: { id: string }) => ({ id: r.id, required: need.has(r.id) }));
        if (rows.length) out[e] = rows;
      }
      return out;
    },
    async importItems(bundle: unknown) {
      // (the library's cars: a copy of a car with the same name is told apart, "(imported)")
      const others = { slotcars: (await records.transferChoices('slotcars').catch(() => [])) || [] };
      await require('./shared-library-import').prepare(client, profile, bundle, others);
      return require('./shared-library-import').resume(client, records, profile);
    }
  };
  return new Proxy(bulk, {
    get(target, key) {
      return key in adapter
        ? (adapter as Record<string | symbol, unknown>)[key]
        : typeof target[key] === 'function'
          ? target[key].bind(target)
          : target[key];
    }
  });
}
module.exports = { wrap };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
