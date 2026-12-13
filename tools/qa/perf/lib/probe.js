'use strict';
// Small measuring helpers shared by the checks: heap samples, listener counting on a link, percentiles, a table printer, pass/fail limits.
const v8 = require('node:v8');
const gc = typeof global.gc === 'function' ? global.gc : null;
function heapMB(force = true) {
  if (force && gc) gc();
  const h = process.memoryUsage();
  return { heap: +(h.heapUsed / 1048576).toFixed(2), rss: +(h.rss / 1048576).toFixed(1), ext: +(h.external / 1048576).toFixed(2) };
}
// wrap link.on / link.onStatus so the live subscriptions can be counted (bindRace subscribes through them)
function countListeners(link) {
  const live = { events: 0, statuses: 0, maxEvents: 0, maxStatuses: 0 };
  for (const [k, n] of [
    ['on', 'events'],
    ['onStatus', 'statuses']
  ]) {
    const orig = link[k].bind(link);
    link[k] = f => {
      const off = orig(f);
      live[n]++;
      live['max' + n[0].toUpperCase() + n.slice(1)] = Math.max(live['max' + n[0].toUpperCase() + n.slice(1)], live[n]);
      let done = false;
      return () => {
        if (!done) live[n]--;
        done = true;
        return off();
      };
    };
  }
  return live;
}
const pct = (arr, p) => {
  if (!arr.length) return null;
  const a = arr.slice().sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];
};
const stats = arr =>
  arr.length
    ? {
        n: arr.length,
        min: +Math.min(...arr).toFixed(3),
        p50: +pct(arr, 50).toFixed(3),
        p95: +pct(arr, 95).toFixed(3),
        p99: +pct(arr, 99).toFixed(3),
        max: +arr.reduce((a, b) => Math.max(a, b), -Infinity).toFixed(3),
        mean: +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(3)
      }
    : { n: 0 };
function table(rows) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  const w = keys.map(k => Math.max(k.length, ...rows.map(r => String(r[k]).length)));
  console.log(keys.map((k, i) => k.padStart(w[i])).join('  '));
  for (const r of rows) console.log(keys.map((k, i) => String(r[k]).padStart(w[i])).join('  '));
}
// the bytes a value takes as JSON (IPC structured clone and the SSE line are about this size)
const jsonBytes = v => Buffer.byteLength(JSON.stringify(v));
// the pass/fail limits of a check: ok(name, condition, what was measured); done() prints them and sets the exit code (1 when one failed)
function limits(title) {
  const list = [];
  return {
    ok(name, cond, detail) {
      list.push({ name, pass: !!cond, detail: detail === undefined ? '' : String(detail) });
      return !!cond;
    },
    done() {
      const fails = list.filter(x => !x.pass).length;
      console.log(`\n${title}: limits`);
      for (const x of list) console.log(`${x.pass ? 'ok  ' : 'FAIL'}  ${x.name}${x.detail ? '  (' + x.detail + ')' : ''}`);
      console.log(fails ? `${fails} of ${list.length} limits FAILED` : `all ${list.length} limits passed`);
      if (fails) process.exitCode = 1;
      return !fails;
    }
  };
}
module.exports = { heapMB, countListeners, pct, stats, table, jsonBytes, limits, gc, v8 };
