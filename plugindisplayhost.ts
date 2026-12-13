const D = require('./renderer/plugindisplay');
class DisplayHost {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare busy: boolean;
  declare last: number;
  declare runtime: any; // any: the plugin runtime (pluginruntime.ts Runtime): typed, its reads give unknown values (the plugins' replies, a manifest's fields) that this file uses by field
  constructor(runtime: DisplayHost['runtime']) {
    this.runtime = runtime;
    this.busy = false;
    this.last = 0;
  }
  catalog() {
    return this.runtime.store.state.plugins
      .filter((p: SF.DisplayHostPlugin) => p.current.manifest.display)
      .map((p: SF.DisplayHostPlugin) => ({
        id: p.current.manifest.id,
        name: p.current.manifest.name,
        version: p.current.manifest.version,
        state: this.runtime.state(p.current.manifest.id).state,
        display: p.current.manifest.display // (its api: 1 lanes, 2 cars; PluginDisplayClient offers either as a lane/car widget)
      }));
  }
  resolve(
    r: any // any: untrusted IPC payload (a contribution request, checked here)
  ) {
    if (
      !r ||
      !['widgets', 'pages', 'tools'].includes(r.kind) ||
      Object.keys(r).some(k => !['key', 'plugin', 'item', 'kind', 'lane', 'settings'].includes(k))
    )
      throw Error('Unknown contribution kind or field.');
    if (typeof r.plugin !== 'string' || r.plugin.length > 80 || typeof r.item !== 'string' || r.item.length > 40)
      throw Error('Invalid contribution identity.');
    const p = this.runtime.store.get(r.plugin),
      d = p.current.manifest.display?.[r.kind].find((x: { id: string }) => x.id === r.item);
    if (!d) throw Error('Plugin contribution is missing.');
    // (a lane widget of API 1: slots 0 … 7, as before; a car widget of API 2: any car slot, 0 … 38)
    const top = D.lastSlot(p.current.manifest.display.api);
    if (
      r.kind === 'widgets' &&
      (((d.scope === 'lane' || d.scope === 'car') && (!Number.isInteger(r.lane) || r.lane < 0 || r.lane > top)) ||
        (d.scope === 'race' && r.lane !== null))
    )
      throw Error('Widget lane does not match its scope.');
    const raw = r.settings || {};
    if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid contribution inputs.');
    const current =
      r.kind === 'widgets'
        ? Object.fromEntries(Object.entries<unknown>(raw).filter(([key]) => d.settings.some((f: { id: string }) => f.id === key)))
        : raw;
    return { ...r, settings: D.inputs(d.settings, current) };
  }
  async render(snapshot: unknown, requests: unknown) {
    if (this.busy || Date.now() - this.last < 200) throw Error('Display refresh is already in progress.');
    const limit = D.maxRequests(),
      bytes = D.maxBytes();
    if (!Array.isArray(requests) || requests.length > limit) throw Error(`Display request limit is ${limit}.`);
    const clean = D.cleanSnapshot(snapshot);
    this.busy = true;
    this.last = Date.now();
    try {
      const groups = new Map<string, ReturnType<DisplayHost['resolve']>[]>(),
        result: Record<string, { error?: string; view?: unknown }> = {};
      for (const r of requests) {
        if (typeof r?.key !== 'string' || r.key.length > 4000 || ['__proto__', 'constructor', 'prototype'].includes(r.key))
          throw Error('Invalid display key.');
        if (r.kind === 'tools') throw Error('Tools require an explicit action.');
        try {
          const c = this.resolve(r);
          if (!groups.has(c.plugin)) groups.set(c.plugin, []);
          groups.get(c.plugin)!.push(c);
        } catch (e: unknown) {
          result[r.key] = { error: (e as Error).message };
        }
      }
      await Promise.all(
        [...groups].map(async ([id, items]) => {
          try {
            // (each plugin reads the snapshot of the display API its manifest asks for: an API 1 plugin keeps its eight lanes)
            const want = this.runtime.store.get(id).current.manifest.display?.api,
              views = await this.runtime.display(id, { snapshot: D.forApi(clean, want), requests: items });
            if (!Array.isArray(views) || views.length !== items.length) throw Error('Plugin returned an incomplete display.');
            items.forEach((r: { key: string }, i: number) => {
              try {
                result[r.key] = { view: D.view(views[i]) };
              } catch (e: unknown) {
                result[r.key] = { error: (e as Error).message };
              }
            });
          } catch (e: unknown) {
            items.forEach((r: { key: string }) => {
              result[r.key] = { error: (e as Error).message };
            });
          }
        })
      );
      if (JSON.stringify(result).length > bytes)
        return Object.fromEntries(
          requests.map(r => [
            r.key,
            { error: `Combined plugin displays exceed ${Math.round(bytes / 1000)} KB. Use fewer or simpler widgets.` }
          ])
        );
      return result;
    } finally {
      this.busy = false;
    }
  }
  async tool(
    request: any // any: untrusted IPC payload (a tool request, checked by resolve())
  ) {
    const r = this.resolve({ ...request, kind: 'tools' });
    return D.view(await this.runtime.display(r.plugin, { tool: r }));
  }
}
module.exports = { DisplayHost };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
