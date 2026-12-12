'use strict';
// node tools/node-ts.cts [--electron] <arguments>: runs node (or, with --electron, Electron) on the sources, with tools/ts-sources.cts loaded through
// NODE_OPTIONS, so every process it starts has it too (docs/typescript-plan.md). A file that became x.ts is still found as x.js: by require(), by reading
// it, and (in Electron) by the page that loads <script src="x.js">. The package.json test scripts run through this.
//   node tools/node-ts.cts --test tests/dashboard-read.test.js
//   node tools/node-ts.cts --electron tools/qa/plugin-guidance-electron.cts
const { spawn } = require('node:child_process'),
  fs = require('node:fs'),
  path = require('node:path');
// a script or test file named by its old name (x.js, x.cjs) that became TypeScript (x.ts, x.cts) is run as that file: node itself does not ask the hook
const twin = (a: string) => (/\.c?js$/.test(a) && !fs.existsSync(a) ? [a.replace(/js$/, 'ts')].find(t => fs.existsSync(t)) || a : a);
const args = process.argv.slice(2).map(twin),
  electron = args[0] === '--electron';
if (electron) args.shift();
// (forward slashes: inside NODE_OPTIONS quotes a backslash is an escape)
const hook = path.join(__dirname, 'ts-sources.cts').split(path.sep).join('/');
const NODE_OPTIONS = [process.env.NODE_OPTIONS, `--require "${hook}"`].filter(Boolean).join(' ');
const bin = electron ? require('electron') : process.execPath; // (the electron package gives the path of its program)
const child = spawn(bin, args, { stdio: 'inherit', env: { ...process.env, NODE_OPTIONS } });
child.on('exit', (code: number | null, signal: NodeJS.Signals | null) => process.exit(signal ? 1 : (code ?? 1)));
child.on('error', (e: Error) => {
  console.error(e.message);
  process.exit(1);
});
