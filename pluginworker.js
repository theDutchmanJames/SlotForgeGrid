// Trusted Node extension host. This process is isolated for failure recovery,
// not a security sandbox. It never exposes Electron/main-process objects.
const fs = require('node:fs'),
  path = require('node:path');
const port = process.parentPort;
const send = (/** @type {any} */ value) => {
  try {
    if (port) port.postMessage(value);
    else if (process.send) process.send(value);
  } catch {
    process.exit(1);
  }
};
const listen = (/** @type {any} */ fn) => (port ? port.on('message', e => fn(e.data)) : process.on('message', fn));
let plugin = /** @type {any} */ (null),
  context = /** @type {any} */ (null),
  started = false,
  stopping = false,
  heartbeat = /** @type {any} */ (null),
  display = /** @type {any} */ (null);
const bounded = (/** @type {any} */ v) => String(v ?? '').slice(0, 2000);
const fatal = (/** @type {any} */ e) => {
  send({ type: 'fatal', message: bounded(e?.stack || e) });
  process.exit(1);
};
process.on('uncaughtException', fatal);
process.on('unhandledRejection', fatal);
listen(async (/** @type {any} */ message) => {
  try {
    if (message?.type === 'init' && !started) {
      started = true;
      const { entry, dataDir, manifest, settings } = message;
      const storageFile = (/** @type {any} */ key) => {
        if (!/^[a-z][a-z0-9_-]{0,39}$/.test(key)) throw Error('Invalid storage key.');
        return path.join(dataDir, key + '.json');
      };
      context = Object.freeze({
        id: manifest.id,
        version: manifest.version,
        settings: Object.freeze(settings),
        dataDir,
        log: (/** @type {any} */ text) => send({ type: 'log', message: bounded(text) }),
        status: (/** @type {any} */ text) => send({ type: 'status', message: bounded(text) }),
        storage: Object.freeze({
          get(/** @type {any} */ key) {
            const file = storageFile(key);
            if (!fs.existsSync(file)) return null;
            if (fs.statSync(file).size > 65536) throw Error('Storage item is too large.');
            return JSON.parse(fs.readFileSync(file, 'utf8'));
          },
          set(/** @type {any} */ key, /** @type {any} */ value) {
            const file = storageFile(key),
              json = JSON.stringify(value);
            if (!json || Buffer.byteLength(json) > 65536) throw Error('Storage item is too large.');
            const tmp = file + '.tmp';
            fs.writeFileSync(tmp, json);
            fs.renameSync(tmp, file);
          }
        })
      });
      plugin = require(entry);
      if (manifest.rules && typeof plugin.rules !== 'function') throw Error('Missing race rule preparation function.');
      if (manifest.display) {
        display = manifest.display;
        for (const kind of ['widgets', 'pages', 'tools'])
          for (const d of display[kind]) if (typeof plugin[kind]?.[d.id] !== 'function') throw Error('Missing ' + kind + ': ' + d.id);
      }
      for (const c of manifest.commands)
        if (typeof plugin.commands?.[c.id] !== 'function') throw Error('Missing declared command: ' + c.id);
      if (plugin.activate) await plugin.activate(context);
      if (stopping) return;
      heartbeat = setInterval(() => send({ type: 'heartbeat' }), 500);
      send({ type: 'ready' });
    } else if (message?.type === 'rule-prepare' && plugin && !stopping) {
      try {
        const result = require(/** @type {any} */ ('./renderer/ruleplugin')).plan(await plugin.rules(context));
        send({ type: 'result', request: message.request, result });
      } catch (/** @type {any} */ e) {
        send({ type: 'result', request: message.request, error: bounded(e.message || e) });
      }
    } else if (message?.type === 'display' && display && !stopping) {
      try {
        const D = require(/** @type {any} */ ('./renderer/plugindisplay')), // (the path as any: a renderer page script is no module to checkJs, though Node loads it as one)
          p = message.payload;
        const freeze = (/** @type {any} */ v) => {
          if (v && typeof v === 'object') {
            Object.values(v).forEach(freeze);
            Object.freeze(v);
          }
          return v;
        };
        const snapshot = freeze(p.snapshot || null);
        const invoke = async (/** @type {any} */ r) => {
          const d = display[r.kind]?.find((/** @type {any} */ x) => x.id === r.item);
          if (!d) throw Error('Unknown display contribution.');
          return D.view(
            await plugin[r.kind][r.item](
              context,
              Object.freeze({
                settings: Object.freeze(D.inputs(d.settings, r.settings)),
                lane: r.lane ?? null,
                ...(display.api === 2 ? { car: r.lane ?? null } : {}), // (Display API 2: the car slot of a car widget; lane is its old name)
                snapshot
              })
            )
          );
        };
        const result = p.tool ? await invoke(p.tool) : await Promise.all(p.requests.map(invoke));
        // (the same bound as the host's: 4 KB for each of the views one race may ask for, PluginDisplay.maxBytes)
        const most = D.maxBytes();
        if (JSON.stringify(result).length > most) throw Error(`Display batch exceeds ${Math.round(most / 1000)} KB.`);
        send({ type: 'display-result', request: message.request, result });
      } catch (/** @type {any} */ e) {
        send({ type: 'display-result', request: message.request, error: bounded(e.message || e) });
      }
    } else if (message?.type === 'command' && plugin && !stopping) {
      const fn = plugin.commands?.[message.command];
      if (typeof fn !== 'function') throw Error('Unknown plugin command.');
      try {
        const result = await fn(context);
        const text = typeof result === 'string' ? result : JSON.stringify(result ?? null);
        send({ type: 'result', request: message.request, result: bounded(text) });
      } catch (/** @type {any} */ e) {
        send({ type: 'result', request: message.request, error: bounded(e.message || e) });
      }
    } else if (message?.type === 'stop') {
      stopping = true;
      clearInterval(heartbeat);
      if (plugin?.deactivate) await plugin.deactivate(context);
      process.exit(0);
    }
  } catch (e) {
    fatal(e);
  }
});
