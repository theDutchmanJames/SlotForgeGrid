'use strict';
// TypeScript, phase 0 (docs/typescript-plan.md): the projects tsc checks, the build into app/ (types stripped, every line where it was), the installer that
// packs app/, and the hook that lets the tests run on the sources (a file that became x.ts is still found as x.js).
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  { spawnSync } = require('node:child_process');
const root = path.join(__dirname, '..'),
  read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8'),
  json = (rel: string) => JSON.parse(read(rel));
const B = require('../tools/build.cts');

test('npm run typecheck: the main process, the renderer and the picture worker pass tsc', () => {
  const r = spawnSync(process.execPath, [path.join(root, 'tools', 'typecheck.cts')], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  for (const p of ['tsconfig.main.json', 'tsconfig.renderer.json', 'tsconfig.worker.json'])
    assert.match(r.stdout, new RegExp('ok   ' + p.replace(/\./g, '\\.')));
});

test('the projects: erasable TypeScript only, nothing emitted; the renderer is the one global scope of index.html, the worker apart', () => {
  const base = json('tsconfig.base.json').compilerOptions;
  assert.equal(base.erasableSyntaxOnly, true, 'only syntax that can be blanked out (no enum, namespace, parameter properties)');
  assert.equal(base.noEmit, true, 'tsc writes nothing: tools/build.cts strips the types');
  assert.equal(json('tsconfig.main.json').compilerOptions.module, 'nodenext', 'the .d.cts files beside the shared car library are found');
  const ren = json('tsconfig.renderer.json');
  assert.equal(ren.compilerOptions.moduleDetection, 'legacy', 'a renderer file is a script of the page, not a module');
  assert.ok(ren.include.includes('renderer/**/*.ts') && ren.exclude.includes('renderer/shared-thumbnail-worker.*'));
  const scripts = [...read('renderer/index.html').matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  assert.ok(
    scripts.length > 200 && scripts.every(s => !s.startsWith('../') && s !== 'shared-thumbnail-worker.js'),
    'every script of the page is in the renderer project'
  );
  assert.ok(json('tsconfig.worker.json').include.includes('renderer/shared-thumbnail-worker.ts'));
  assert.ok(
    !/<script>/.test(read('renderer/index.html')) && !/<script/.test(read('renderer/startup.html')),
    'no script in the pages themselves'
  );
});

test('stripping: the types become spaces, so every line and column stays; TypeScript that cannot be blanked out is an error', () => {
  const ts =
    "'use strict';\nfunction lap(ms: number, o?: { x: number }): string {\n  return (ms as number).toFixed(3);\n}\ntype T = { a: 1 };\nconst api = { lap };\nmodule.exports = api;\nexport type Speed = typeof api;\n";
  const js = B.strip(ts, 'speed.ts');
  assert.equal(js.length, ts.length);
  assert.deepEqual(
    js.split('\n').map((l: string) => l.length),
    ts.split('\n').map(l => l.length)
  );
  assert.match(js, /^function lap\(ms\s+, o\s+\)\s+\{$/m);
  assert.ok(!/number|string|Speed|type T/.test(js), js);
  assert.throws(() => B.strip('enum E { A }\n', 'e.ts'), 'an enum is not erasable');
  assert.equal(B.outName('renderer/race.ts'), 'renderer/race.js');
  assert.equal(B.outName('update-check.cts'), 'update-check.cjs');
  assert.ok(B.isTs('main.ts') && !B.isTs('types/main/x.d.ts') && !B.isTs('vendor/slotforge-library/index.d.cts'));
});

test('the build: app/ holds what the installer packs (package.json build.files), and nothing of the tools, the tests or the notes', () => {
  const files = B.plan(),
    names = [...files.keys()];
  for (const f of [
    'package.json',
    'LICENSE',
    'build/icon.png',
    'main.js',
    'preload.js',
    'update-check.cjs',
    'renderer/index.html',
    'renderer/startup.html',
    'vendor/slotforge-library/index.cjs'
  ])
    assert.ok(files.has(f), f);
  if (fs.existsSync(path.join(root, 'node_modules', 'flag-icons')))
    assert.ok(files.has('node_modules/flag-icons/css/flag-icons.min.css'), 'the flag icons the page links to');
  assert.ok(
    !names.some(n => /^(tests|tools|docs|firmware|dist|app)\//.test(n) || n === 'eslint.config.cts' || n.startsWith('tsconfig')),
    'no tools, tests or notes'
  );
  assert.ok(
    !names.some(
      n => n.startsWith('vendor/slotforge-library/merge-contract/') || (n.startsWith('vendor/slotforge-library/') && n.endsWith('.md'))
    ),
    'as the installer leaves them out'
  );
  assert.ok(!names.some(n => /\.d\.(c|m)?ts$/.test(n)), 'types only: not in the app');
  // every file pattern of the installer has its files in app/ (electron-builder reads them there: build.directories.app)
  const pkg = json('package.json');
  for (const p of pkg.build.files.filter((p: string) => !p.startsWith('!'))) {
    const hit =
      p === '*.js'
        ? names.some(n => !n.includes('/') && n.endsWith('.js'))
        : p.endsWith('/**')
          ? names.some(n => n.startsWith(p.slice(0, -2)))
          : files.has(p);
    assert.ok(hit, 'app/ has ' + p);
  }
  const app = JSON.parse(B.appPackage(read('package.json')));
  assert.equal(app.main, pkg.main);
  assert.equal(app.version, pkg.version);
  assert.deepEqual(app.dependencies, pkg.dependencies);
  assert.ok(
    !('build' in app) && !('devDependencies' in app) && !('scripts' in app),
    'the installer settings stay in the project package.json'
  );
});

test('the app runs from app/: npm start builds first, the installers build first (npm run dist, dist:linux, dist:mac), app/ is not in git or lint', () => {
  const pkg = json('package.json');
  assert.equal(pkg.build.directories.app, 'app');
  assert.equal(pkg.scripts.start, 'node tools/build.cts && electron app');
  for (const s of ['predist', 'predist:linux', 'predist:mac', 'build']) assert.equal(pkg.scripts[s], 'node tools/build.cts', s);
  assert.equal(pkg.scripts.typecheck, 'node tools/typecheck.cts');
  assert.match(read('.gitignore'), /^\/app\/$/m);
  assert.ok(read('eslint.config.cts').includes("'app/**',"));
  for (const b of ['build-windows.bat', 'build-linux.sh', 'build-mac.command'])
    assert.match(read(b), /npm run dist/, b + ' makes the installer through npm run dist');
});

test('the tests run on the sources: a missing x.js of the project means x.ts, for require() and for reading the file', () => {
  const dir = path.join(root, '.tmp-test', 'ts-sources-' + process.pid);
  fs.mkdirSync(dir, { recursive: true });
  try {
    fs.writeFileSync(
      path.join(dir, 'speed.ts'),
      "'use strict';\nconst lap = (ms: number): string => (ms / 1000).toFixed(3);\nmodule.exports = { lap };\n"
    );
    fs.writeFileSync(
      path.join(dir, 'use.js'),
      "'use strict';\nconst s = require('./speed.js');\nconsole.log(s.lap(6574), require('fs').readFileSync(__dirname + '/speed.js', 'utf8').split('\\n')[1], require('fs').existsSync(__dirname + '/speed.js'));\n"
    );
    fs.writeFileSync(path.join(dir, 'real.js'), 'module.exports = 1;\n');
    const r = spawnSync(process.execPath, ['--require', path.join(root, 'tools', 'ts-sources.cts'), path.join(dir, 'use.js')], {
      cwd: root,
      encoding: 'utf8'
    });
    assert.equal(r.status, 0, r.stderr);
    // (read as text, the file is the JavaScript it was written as: the types taken out, tools/untyped.cts; require() runs it as Node strips it)
    assert.equal(r.stdout.trim(), '6.574 const lap = (ms) => (ms / 1000).toFixed(3); true');
    const T = require('../tools/ts-sources.cts');
    assert.equal(T.twinOf(path.join(dir, 'real.js')), null, 'a file that exists is itself');
    assert.equal(T.twinOf(path.join(root, 'node_modules', 'x', 'speed.js')), null, 'never in node_modules');
    assert.ok(
      require('./source.cjs').has(
        read('tools/run-tests.cts'),
        "`--require \"${path.join(root, 'tools', 'ts-sources.cts').split(path.sep).join('/')}\"`"
      ),
      'every test process loads it, and the processes it starts (NODE_OPTIONS)'
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('(review) the build only ever removes from app/: a link in app/ is removed as a link, never followed; a file renamed in case only is still there', () => {
  const tmp = path.join(root, '.tmp-test', 'build-' + process.pid),
    outside = path.join(root, '.tmp-test', 'outside-' + process.pid);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(path.join(tmp, 'tools'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'renderer'), { recursive: true });
  fs.mkdirSync(outside, { recursive: true });
  try {
    for (const t of ['build.cts', 'quiet-strip.cts']) fs.copyFileSync(path.join(root, 'tools', t), path.join(tmp, 'tools', t));
    fs.writeFileSync(
      path.join(tmp, 'package.json'),
      JSON.stringify({ name: 'x', version: '1.0.0', main: 'main.js', build: { files: [] } })
    );
    fs.writeFileSync(path.join(tmp, 'main.js'), 'module.exports = 1;\n');
    fs.writeFileSync(path.join(tmp, 'renderer', 'race.js'), 'var race = 1;\n');
    fs.writeFileSync(path.join(tmp, 'update-check.cts'), 'const u: number = 1;\nmodule.exports = u;\n');
    fs.writeFileSync(path.join(outside, 'precious.txt'), 'keep me');
    const run = () => {
      const r = spawnSync(process.execPath, [path.join(tmp, 'tools', 'build.cts')], { cwd: tmp, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stdout + r.stderr);
      return r.stdout;
    };
    run();
    assert.ok(fs.existsSync(path.join(tmp, 'app', 'renderer', 'race.js')));
    assert.equal(
      fs.readFileSync(path.join(tmp, 'app', 'update-check.cjs'), 'utf8'),
      'const u' + ' '.repeat(9) + '= 1;\nmodule.exports = u;\n', // (blanked by the build: every column stays)
      'a listed file that became TypeScript is its twin'
    );
    assert.ok(!JSON.parse(fs.readFileSync(path.join(tmp, 'app', 'package.json'), 'utf8')).build);
    fs.symlinkSync(outside, path.join(tmp, 'app', 'link'), 'junction');
    fs.mkdirSync(path.join(tmp, 'app', 'old', 'deep'), { recursive: true });
    run();
    assert.equal(fs.readFileSync(path.join(outside, 'precious.txt'), 'utf8'), 'keep me', 'what the link points to is never touched');
    assert.ok(!fs.existsSync(path.join(tmp, 'app', 'link')), 'the link itself is gone');
    assert.ok(!fs.existsSync(path.join(tmp, 'app', 'old')), 'empty folders are gone');
    fs.renameSync(path.join(tmp, 'renderer', 'race.js'), path.join(tmp, 'renderer', 'Race.js'));
    run();
    assert.deepEqual(
      fs.readdirSync(path.join(tmp, 'app', 'renderer')),
      ['Race.js'],
      'renamed in case only: the file is there, with its new name'
    );
    // app/ itself a link: refused, and the folder it points to keeps its files
    fs.rmSync(path.join(tmp, 'app'), { recursive: true, force: true });
    fs.symlinkSync(outside, path.join(tmp, 'app'), 'junction');
    const r = spawnSync(process.execPath, [path.join(tmp, 'tools', 'build.cts')], { cwd: tmp, encoding: 'utf8' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /app\/ is a link/);
    assert.equal(fs.readFileSync(path.join(outside, 'precious.txt'), 'utf8'), 'keep me', 'nothing is removed from where app/ points');
    fs.unlinkSync(path.join(tmp, 'app'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

// ---- phase 1: the shared types ----
test('(phase 1) the record types are made from schema.js, and are what it makes now (node tools/types-from-schema.cts after a change of schema.js)', () => {
  const G = require('../tools/types-from-schema.cts');
  assert.equal(read('types/shared/records.d.ts'), G.render(require('../schema.js')), 'types/shared/records.d.ts is out of date');
  assert.equal(
    G.typeOf({
      type: 'select',
      options: [
        ['race', 'Race'],
        ['heats', 'Heats']
      ]
    }),
    '"race" | "heats"'
  );
  assert.equal(G.typeOf({ type: 'number' }), 'Num', 'a number may be the text of one');
  assert.equal(G.typeOf({ type: 'members' }), 'string[]');
  assert.equal(G.typeOf({ type: 'wxtimeline' }), 'unknown', 'an editor of its own: unknown until a later phase');
});

test('(phase 1) window.api: made from preload.js and up to date; the typed methods exist; every channel preload.js uses has a handler', () => {
  const G = require('../tools/types-from-preload.cts'),
    src = read('preload.js'),
    list = G.methods(src);
  assert.equal(
    read('types/renderer/api-generated.d.ts'),
    G.render(list, G.optional()),
    'types/renderer/api-generated.d.ts is out of date: node tools/types-from-preload.cts'
  );
  assert.ok(list.length > 150);
  const names = new Set(list.map((m: { name: string }) => m.name)),
    typed = [...read('types/renderer/api.d.ts').matchAll(/^\s+\| '(\w+)'/gm)].map(m => m[1]);
  assert.ok(
    typed.length >= 10 && typed.every(n => names.has(n)),
    'every method api.d.ts types by hand is in preload.js: ' + typed.filter(n => !names.has(n))
  );
  assert.deepEqual(
    list.find((m: { name: string }) => m.name === 'update'),
    {
      name: 'update',
      params: [
        ['entity', false],
        ['id', false],
        ['patch', false]
      ],
      kind: 'invoke',
      channel: 'db:update'
    }
  );
  // (review) a method the page checks for, that a phone does not have, is optional: in the generated part and in the part typed by hand alike
  const optional = G.optional(),
    web = G.webMethods(),
    hand = read('types/renderer/api.d.ts');
  assert.ok(optional.has('getRecord') && optional.has('writeEpoch') && !optional.has('getSettings') && web.has('getSettings'));
  for (const n of typed)
    assert.equal(
      new RegExp('\\n    ' + n + '\\?[<(]').test(hand),
      optional.has(n),
      n + (optional.has(n) ? ' must be optional' : ' must not be optional')
    );
  // (review) an answer is awaited from invoke (the main process must handle it); send gets none (the main process must listen with on)
  const used = G.channels(src),
    { handle, on } = G.handled();
  assert.ok(
    used.invoke.size > 140 &&
      used.send.size > 5 && // (Grid: the parallel-port and timing-plugin channels are gone)
      handle.has('plugins:list') &&
      handle.has('packs:list') &&
      handle.has('transfer:deps')
  );
  assert.deepEqual(
    [...used.invoke].filter(c => !handle.has(c)),
    [],
    'a channel preload.js invokes that the main process does not handle'
  );
  assert.deepEqual(
    [...used.send].filter(c => !on.has(c)),
    [],
    'a channel preload.js sends to that the main process does not listen to'
  );
});

test('(phase 1, 7) the car library types sit beside index.cjs (index.d.cts, thumbnail-client.d.cts), match what it gives, and are in its MANIFEST: Paddock ships them since 1.1.0', () => {
  const dts = read('vendor/slotforge-library/index.d.cts'),
    js = read('vendor/slotforge-library/index.cjs');
  const methods = JSON.parse(/Object\.fromEntries\((\[[^\]]+\])/.exec(js)![1].replace(/'/g, '"'));
  const all = [...methods, 'thumbnail', 'car', 'bootstrapInfo', 'close'];
  for (const m of all) assert.match(dts, new RegExp('\n  ' + m + '[:(]'), 'Handle.' + m);
  // (review) and the other way: nothing in Handle that index.cjs no longer gives (a new library from Paddock is checked by this test)
  const declared = [.../export interface Handle \{([\s\S]*?)\n\}/.exec(dts)![1].matchAll(/\n  (\w+)[:(]/g)].map(m => m[1]);
  assert.deepEqual(
    declared.filter(m => !all.includes(m)),
    [],
    'Handle has a method index.cjs does not give'
  );
  assert.match(read('tsconfig.types.json'), /"vendor\/slotforge-library\/\*\.d\.cts"/, 'the file itself is checked strictly');
  // (1.1.0 and 1.2.x are built from Paddock's TypeScript with the types blanked, lines kept: `module .exports`)
  assert.match(js, /const api=\{open,version:'1\.2\.1'\};\s*module\s*\.exports=api;/);
  assert.match(dts, /export declare function open\(options: OpenOptions\): Promise<Handle>;/);
  assert.match(dts, /export declare const version: string;/);
  assert.ok(!/export default|export =/.test(dts), 'named exports, as the CommonJS object has them');
  assert.match(
    read('vendor/slotforge-library/thumbnail-client.d.cts'),
    /\nexport = thumbnailClient;/,
    'thumbnail-client.cjs is module.exports = one function'
  );
  // both type files are Paddock's now: in the MANIFEST with the hash of what is vendored (tools/vendor-shared-library.cts checks it)
  const manifest = json('vendor/slotforge-library/MANIFEST.json');
  for (const f of ['index.d.cts', 'thumbnail-client.d.cts']) {
    const entry = manifest.files.find((x: { path: string }) => x.path === f);
    assert.ok(entry, f + ' is in the MANIFEST');
    assert.equal(
      entry.sha256,
      require('node:crypto')
        .createHash('sha256')
        .update(fs.readFileSync(path.join(root, 'vendor/slotforge-library', f)))
        .digest('hex'),
      f + ' as shipped'
    );
    assert.ok(!B.plan().has('vendor/slotforge-library/' + f), 'types only: not in the app');
  }
});

// ---- phase 2: the race and results maths become TypeScript ----
test('(phase 2) a converted file is still found by the main process and the tests: ./x.js, ./x (no extension, as require(./renderer/carstats) has it)', () => {
  const dir = path.join(root, '.tmp-test', 'ts-ext-' + process.pid);
  fs.mkdirSync(dir, { recursive: true });
  try {
    fs.writeFileSync(path.join(dir, 'carstats.ts'), "'use strict';\nmodule.exports = { n: (x: number): number => x + 1 };\n");
    fs.writeFileSync(path.join(dir, 'use.js'), "console.log(require('./carstats').n(1), require('./carstats.js').n(2));\n");
    const r = spawnSync(process.execPath, ['--require', path.join(root, 'tools', 'ts-sources.cts'), path.join(dir, 'use.js')], {
      cwd: root,
      encoding: 'utf8'
    });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '2 3');
    assert.ok(!/experimental/i.test(r.stderr), 'no warning about the stripper on stderr: ' + r.stderr);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('(phase 2) a converted renderer file: its object has a type for the others (declare var X: typeof XLib), and ESLint still knows its names', () => {
  const speed = read('renderer/speed.ts');
  assert.ok(!fs.readdirSync(path.join(root, 'renderer')).includes('speed.js'), 'speed.js became speed.ts');
  assert.match(speed, /^const SpeedLib = \(function \(root: any\) \{$/m);
  assert.match(
    speed,
    /^ {2}return api;\n\}\)\(typeof window !== 'undefined' \? window : globalThis\);\ndeclare var Speed: typeof SpeedLib;$/m
  );
  assert.ok(B.plan().has('renderer/speed.js') && B.plan().get('renderer/speed.js').strip, 'app/ has it as speed.js, its types stripped');
  assert.ok(
    read('eslint.config.cts').includes("require('./tools/quiet-strip.cts')(src, { mode: 'strip' })"),
    'the renderer names of a .ts file are collected too'
  );
  assert.match(
    read('types/main/env.d.ts'),
    /declare var window: undefined;/,
    'shared renderer files that the main process requires check typeof window'
  );
  const scripts = json('package.json').scripts;
  for (const [k, v] of Object.entries<string>(scripts))
    if (k.startsWith('test:') && /(^|&& )(electron |node (?!tools\/node-ts\.cjs )(--test |--require |tests\/|tools\/qa\/))/.test(v))
      assert.fail(k + ' runs without tools/node-ts.cts (the hook through NODE_OPTIONS, for the processes it starts too): ' + v);
});

test('(phase 2, review) tools/node-ts.cts: a process a test starts (plain node, no --require of its own) still finds the converted files', () => {
  const dir = path.join(root, '.tmp-test', 'node-ts-' + process.pid);
  fs.mkdirSync(dir, { recursive: true });
  try {
    fs.writeFileSync(path.join(dir, 'lib.ts'), 'module.exports = (x: number): number => x * 2;\n');
    fs.writeFileSync(path.join(dir, 'child.js'), "console.log(require('./lib.js')(21));\n");
    fs.writeFileSync(
      path.join(dir, 'parent.js'),
      "const r = require('child_process').spawnSync(process.execPath, [__dirname + '/child.js'], { encoding: 'utf8' }); process.stdout.write(r.stdout + r.stderr); process.exit(r.status);\n"
    );
    const env = { ...process.env };
    delete env.NODE_OPTIONS; // (as npm runs a script: no hook of its own)
    const r = spawnSync(process.execPath, [path.join(root, 'tools', 'node-ts.cts'), path.join(dir, 'parent.js')], {
      cwd: root,
      encoding: 'utf8',
      env
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(r.stdout.trim(), '42');
    assert.match(read('tools/ts-sources.cts'), /protocol\.handle\('file'/, 'in Electron the page gets a converted file too');
    assert.ok(read('eslint.config.cts').includes("files: ['**/*.ts', '**/*.cts']"), 'ESLint lints a .ts file as the JavaScript it becomes');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('(phase 2) the hook also finds a converted file by its whole path (require(path.join(root, ...)), as some tests do), and never a package name', () => {
  const dir = path.join(root, '.tmp-test', 'ts-abs-' + process.pid);
  fs.mkdirSync(dir, { recursive: true });
  try {
    fs.writeFileSync(path.join(dir, 'lib.ts'), 'module.exports = (x: number): number => x + 1;\n');
    fs.writeFileSync(
      path.join(dir, 'use.js'),
      `console.log(require(${JSON.stringify(path.join(dir, 'lib.js'))})(1)); try { require('fs/nope.js'); } catch (e) { console.log(e.code); }\n`
    );
    const r = spawnSync(process.execPath, ['--require', path.join(root, 'tools', 'ts-sources.cts'), path.join(dir, 'use.js')], {
      cwd: root,
      encoding: 'utf8'
    });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.stdout.trim().split(/\r?\n/), ['2', 'MODULE_NOT_FOUND']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('(phase 2, engine batch) the hook also serves fs.promises.readFile (server.js gives phones the page scripts that way) and the Paddock sources', async () => {
  const dir = path.join(root, '.tmp-test', 'ts-async-' + process.pid);
  fs.mkdirSync(dir, { recursive: true });
  try {
    fs.writeFileSync(path.join(dir, 'page.ts'), 'var pageNumber: number = 7;\n');
    fs.writeFileSync(
      path.join(dir, 'use.js'),
      "require('fs').promises.readFile(__dirname + '/page.js', 'utf8').then(t => console.log(JSON.stringify(t)), e => console.log(e.code));\n"
    );
    const r = spawnSync(process.execPath, ['--require', path.join(root, 'tools', 'ts-sources.cts'), path.join(dir, 'use.js')], {
      cwd: root,
      encoding: 'utf8'
    });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout.trim()), 'var pageNumber = 7;\n'); // (the JavaScript as written: tools/untyped.cts)
    const hook = read('tools/ts-sources.cts');
    assert.ok(
      hook.includes("path.resolve(root, '..', 'Paddock')") && hook.includes('process.env.PADDOCK_SOURCE'),
      'the Paddock sources some tests load'
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('(phase 4) each page global the types cannot follow yet (types/renderer/pending.d.ts) comes from the file named beside it, and is not typed there as well', () => {
  const lines = [...read('types/renderer/pending.d.ts').matchAll(/^declare var (\w+): any; \/\/ (renderer\/[\w/.-]+\.(?:js|ts))/gm)];
  // (the list shrinks as the files are typed)
  assert.equal(lines.length, (read('types/renderer/pending.d.ts').match(/^declare var /gm) || []).length, 'every line names its file');
  for (const [, name, file] of lines) {
    assert.ok(fs.existsSync(path.join(root, file)), file + ' (for ' + name + ') is gone: its line in pending.d.ts goes');
    assert.match(
      read(file),
      new RegExp('(\\b(root|window|globalThis)\\.' + name + ' = |^const ' + name + '\\b)', 'm'),
      file + ' no longer gives ' + name
    );
    assert.ok(
      !read(file).includes('declare var ' + name + ': typeof'),
      file + ' types ' + name + ' itself now: its line in pending.d.ts goes'
    );
  }
});

test('(phase 6) tools/untyped.cts: a converted file read as text is the JavaScript as written, and always the same code as the build makes', () => {
  const untyped = require('../tools/untyped.cts'),
    strip = require('../tools/quiet-strip.cts'),
    espree = require('espree');
  const cases = [
    ['list.filter((d: any) => d.x);', 'list.filter(d => d.x);'],
    ['function f(d: any, e?: any) {}', 'function f(d, e) {}'],
    ['(x as any).y = 1;', 'x.y = 1;'],
    ['a!.b;', 'a.b;'],
    ['const s = new Set<any>();', 'const s = new Set();'],
    ['const h = async (c: any) => c;', 'const h = async c => c;'],
    ['async () => { await api.list(e as SF.Entity).catch(f); };', 'async () => { await api.list(e).catch(f); };'],
    ["x = ({ s: 'S' } as any)[k];", "x = { s: 'S' }[k];"],
    // (where the language needs the parentheses, they stay: an arrow's body, a statement after if, a call's own)
    ["const g = (id: any) => ({ t: 'T' } as any)[id];", "const g = id => ({ t: 'T' })[id];"],
    ['if (a) ({ a: 1 } as any)[k];', 'if (a) ({ a: 1 })[k];'],
    ['f({ a: 1 } as any).a;', 'f({ a: 1 }).a;'],
    ['f([1, 2] as any[]).length;', 'f([1, 2]).length;']
  ];
  const tree = (s: string) =>
    JSON.stringify(espree.parse(s, { ecmaVersion: 'latest', sourceType: 'script' }), (k, v) =>
      k === 'start' || k === 'end' || k === 'range' || k === 'loc' ? undefined : v
    );
  for (const [ts, js] of cases) {
    assert.equal(untyped(ts), js, ts);
    assert.equal(tree(untyped(ts)), tree(strip(ts, { mode: 'strip' })), ts + ': the same code as the build');
  }
  // every converted file of the renderer: the same code as the build makes, and every line where it was
  for (const f of fs.readdirSync(path.join(root, 'renderer')).filter((n: string) => n.endsWith('.ts') && !n.endsWith('.d.ts'))) {
    const ts = read('renderer/' + f),
      u = untyped(ts);
    assert.equal(tree(u), tree(strip(ts, { mode: 'strip' })), f);
    assert.equal(u.split('\n').length, ts.split('\n').length, f + ': the lines stay');
  }
});
