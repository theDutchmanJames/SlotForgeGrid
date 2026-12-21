'use strict';
// npm run build (docs/typescript-plan.md, phase 0): the app as it runs, in app/. A .js file is copied as it is; a .ts file (.cts, .mts) becomes .js (.cjs, .mjs)
// with its types blanked out by Node's own stripper, so every line and column stays where it was (no source maps: line 120 of race.ts is line 120 of race.js).
// The files are the ones the installer packs (package.json build.files, which electron-builder reads inside app/: build.directories.app), plus the
// flag icons the page links to. A file that did not change is not written again; a file that is no longer there is taken out of app/.
// node tools/build.cts [--check]   (--check: only say whether app/ is up to date)
const fs = require('node:fs'),
  path = require('node:path'),
  stripTypeScriptTypes = require('./quiet-strip.cts'); // (Node's own stripper, without its 'experimental' warning)

const root = path.join(__dirname, '..'),
  out = path.join(root, 'app');
// the sources: [folder or file, recursive], as package.json build.files has them (the vendor folder without the merge contract and the notes)
const SOURCES: [string, boolean | string][] = [
  ['package.json', false],
  ['LICENSE', false],
  ['update-check.cjs', false],
  ['build/icon.png', false],
  ['.', 'top'], // the main process: *.js and *.ts in the project root
  ['renderer', true],
  ['vendor', true],
  ['integration/timing-legacy', true],
  ['node_modules/flag-icons', true]
];
const SKIP = (rel: string) =>
  /\.d\.(c|m)?ts$/.test(rel) || // (types only)
  rel.startsWith('vendor/slotforge-library/merge-contract/') ||
  (rel.startsWith('vendor/slotforge-library/') && rel.endsWith('.md')) ||
  /(^|\/)\.DS_Store$/.test(rel);
const TOP = /^[^/]+\.(js|ts)$/; // (the project root: the files of the main process; eslint.config.cts and the other tools stay out)

// the name a source has in app/: x.ts is x.js (x.cts x.cjs, x.mts x.mjs)
const outName = (rel: string) =>
  rel
    .replace(/\.ts$/, '.js')
    .replace(/\.cts$/, '.cjs')
    .replace(/\.mts$/, '.mjs');
const isTs = (rel: string) => /\.(c|m)?ts$/.test(rel) && !/\.d\.(c|m)?ts$/.test(rel);
// what app/ gets: Map of the name in app/ → { rel (the source), to (the name in app/), strip (a TypeScript file) }
function plan() {
  const files = new Map();
  const add = (rel: string) => {
    if (SKIP(rel)) return;
    const strip = isTs(rel),
      to = strip ? outName(rel) : rel;
    if (files.has(to)) throw new Error(`Both ${files.get(to).rel} and ${rel} would be ${to} in app/`);
    files.set(to, { rel, to, strip });
  };
  for (const [src, deep] of SOURCES) {
    // a single file that became TypeScript is its twin (update-check.cjs → update-check.cts)
    // (whether the file is really there: under the tests' hook (tools/ts-sources.cts) a missing x.cjs "exists" as its x.cts)
    const there = (f: string) => {
      try {
        fs.statSync(f);
        return true;
      } catch {
        return false;
      }
    };
    const twin = deep === false && !there(path.join(root, src)) && /\.(c|m)?js$/.test(src) ? src.replace(/js$/, 'ts') : null,
      abs = path.join(root, twin || src);
    if (!fs.existsSync(abs)) continue;
    if (deep === false) add(twin || src);
    else if (deep === 'top') for (const f of fs.readdirSync(root)) TOP.test(f) && fs.statSync(path.join(root, f)).isFile() && add(f);
    else
      for (const f of fs.readdirSync(abs, { recursive: true }).map(String)) {
        const rel = path.posix.join(src, f.split(path.sep).join('/'));
        if (fs.statSync(path.join(root, rel)).isFile()) add(rel);
      }
  }
  return files;
}

// a .ts file as JavaScript: the same text with the types blanked out (the lines and columns stay); a file that is not erasable TypeScript is an error
function strip(text: string, rel: string) {
  const js = stripTypeScriptTypes(text, { mode: 'strip' });
  if (js.length !== text.length || js.split('\n').length !== text.split('\n').length)
    throw new Error(`${rel}: stripping the types moved the lines`);
  return js;
}

// the package.json of app/: what the app reads of it (the name, the version, main, the dependencies), not the settings of the installer
// (desktopName: Linux joins the running window to its menu entry by it, Electron and the packager both read it here)
function appPackage(text: string) {
  const p = JSON.parse(text);
  const keep = [
    'name',
    'desktopName',
    'version',
    'description',
    'author',
    'license',
    'homepage',
    'repository',
    'bugs',
    'main',
    'engines',
    'dependencies'
  ];
  return JSON.stringify(Object.fromEntries(keep.filter(k => k in p).map(k => [k, p[k]])), null, 2) + '\n';
}

// every file and folder in app/, deepest first; a link (a symlink or a Windows junction) is listed as itself and never followed, so nothing outside app/
// is ever looked at or removed
function walk(dir: string, rel = '', list: { rel: string; abs: string; kind: 'link' | 'dir' | 'file' }[] = []) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + d.name : d.name,
      abs = path.join(dir, d.name);
    if (d.isSymbolicLink()) list.push({ rel: r, abs, kind: 'link' });
    else if (d.isDirectory()) {
      walk(abs, r, list);
      list.push({ rel: r, abs, kind: 'dir' });
    } else list.push({ rel: r, abs, kind: 'file' });
  }
  return list;
}

function build({ check = false, quiet = false } = {}) {
  // app/ itself must be a folder of its own: a link there would make the folder it points to app/, and the clean-up would remove files from it
  if (fs.existsSync(out) && fs.lstatSync(out).isSymbolicLink())
    throw new Error('app/ is a link (or a junction): remove it, then build again');
  const files = plan();
  let written = 0,
    removed = 0;
  const stale = [];
  // first what no longer has a source (a deleted or renamed file, also renamed only in case: on Windows and macOS race.js and Race.js are one file, so
  // the old one goes before the new one is written), and the folders that are left empty; app/ holds nothing else
  if (fs.existsSync(out)) {
    const base = fs.realpathSync(out) + path.sep;
    for (const e of walk(out)) {
      if (e.kind === 'dir') {
        if (!check && fs.readdirSync(e.abs).length === 0) fs.rmdirSync(e.abs);
        continue;
      }
      if (e.kind === 'file' && files.has(e.rel)) continue;
      stale.push(e.rel + ' (gone)');
      if (check) continue;
      if (e.kind === 'link')
        fs.unlinkSync(e.abs); // (the link only, never what it points to)
      else {
        if (!fs.realpathSync(e.abs).startsWith(base)) throw new Error(`${e.rel} is outside app/: not removed`);
        fs.unlinkSync(e.abs);
      }
      removed++;
    }
  }
  for (const f of files.values()) {
    const src = path.join(root, f.rel),
      dst = path.join(out, f.to);
    let data = fs.readFileSync(src);
    if (f.strip) data = Buffer.from(strip(data.toString('utf8'), f.rel), 'utf8');
    else if (f.rel === 'package.json') data = Buffer.from(appPackage(data.toString('utf8')), 'utf8');
    let same = false;
    try {
      same = fs.lstatSync(dst).isFile() && fs.statSync(dst).size === data.length && fs.readFileSync(dst).equals(data);
    } catch {
      same = false;
    }
    if (same) continue;
    stale.push(f.to);
    if (check) continue;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, data);
    written++;
  }
  if (!quiet)
    console.log(
      check
        ? stale.length
          ? `app/ is out of date: ${stale.length} files`
          : 'app/ is up to date'
        : `app/: ${files.size} files, ${written} written, ${removed} removed`
    );
  return { files: files.size, written, removed, stale };
}

module.exports = { build, plan, strip, appPackage, outName, isTs, walk, SOURCES, TOP, SKIP, root, out };
if (require.main === module) {
  const r = build({ check: process.argv.includes('--check') });
  if (process.argv.includes('--check') && r.stale.length) process.exit(1);
}
