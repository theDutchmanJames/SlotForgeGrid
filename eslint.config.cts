'use strict';
// ESLint finds real mistakes (names that exist nowhere, duplicate keys, unreachable code, ...); it does not restyle anything.
// Run: npm run lint
// The renderer's scripts are classic <script> files that share one global scope (renderer/index.html loads them in order), so a
// name declared at the top of one file is used by the others. Those names are collected here from the files themselves, so a
// name that exists nowhere is still reported.
const fs = require('node:fs'),
  path = require('node:path'),
  globals = require('globals');
const R = path.join(__dirname, 'renderer');

function rendererGlobals() {
  const names = new Set();
  // (renderer/ and its folders of split-off parts such as renderer/engine/; not the fonts and pictures)
  const files = fs
    .readdirSync(R, { recursive: true })
    .map(String)
    .filter((f: string) => /\.(js|ts)$/.test(f) && !/\.d\.ts$/.test(f) && !/^(fonts|assets|avatars)[\\/]/.test(f)); // (a file that became TypeScript still declares its names)
  const espree = require('espree'); // (ESLint's own parser)
  const bindings = (pattern: import('estree').Node | null | undefined): string[] => {
    // every name a declaration binds, also in destructuring
    if (!pattern) return [];
    if (pattern.type === 'Identifier') return [pattern.name];
    if (pattern.type === 'ObjectPattern')
      return pattern.properties.flatMap((p: import('estree').AssignmentProperty | import('estree').RestElement) =>
        bindings(p.type === 'RestElement' ? p.argument : p.value)
      );
    if (pattern.type === 'ArrayPattern')
      return pattern.elements.flatMap((e: import('estree').Pattern | null) => bindings(e && e.type === 'RestElement' ? e.argument : e));
    if (pattern.type === 'AssignmentPattern') return bindings(pattern.left);
    return [];
  };
  for (const f of files) {
    let src = fs.readFileSync(path.join(R, f), 'utf8');
    if (f.endsWith('.ts')) src = require('./tools/quiet-strip.cts')(src, { mode: 'strip' }); // (the types blanked out: JavaScript to the parser)
    let ast;
    try {
      ast = espree.parse(src, { ecmaVersion: 'latest', sourceType: 'script' });
    } catch {
      continue; // (ESLint itself reports a file that does not parse)
    }
    // top-level declarations
    for (const n of ast.body) {
      if ((n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id) names.add(n.id.name);
      if (n.type === 'VariableDeclaration')
        n.declarations.forEach((d: import('estree').VariableDeclarator) => bindings(d.id).forEach((x: string) => names.add(x)));
    }
    // modules that hang themselves on the window: root.X = / window.X = / globalThis.X =
    for (const m of src.matchAll(/\b(?:root|window|globalThis|self)\.([A-Za-z_$][\w$]*)\s*=(?!=)/g)) names.add(m[1]);
  }
  return Object.fromEntries([...names].map(n => [n, 'writable']));
}

const MISTAKES = {
  'no-undef': 'error',
  'no-dupe-keys': 'error',
  'no-dupe-args': 'error',
  'no-dupe-class-members': 'error',
  'no-dupe-else-if': 'error',
  'no-duplicate-case': 'error',
  'no-unreachable': 'error',
  'no-self-assign': 'error',
  'no-self-compare': 'error',
  'use-isnan': 'error',
  'valid-typeof': 'error',
  'no-unsafe-negation': 'error',
  'no-unsafe-finally': 'error',
  'no-func-assign': 'error',
  'no-import-assign': 'error',
  'no-const-assign': 'error',
  'no-class-assign': 'error',
  'no-obj-calls': 'error',
  'no-invalid-regexp': 'error',
  'no-loss-of-precision': 'error',
  'no-unsafe-optional-chaining': 'error',
  'no-compare-neg-zero': 'error',
  'getter-return': 'error',
  'no-setter-return': 'error',
  'no-async-promise-executor': 'error',
  'no-constant-binary-expression': 'error',
  'no-unused-private-class-members': 'error',
  'no-unused-vars': ['warn', { vars: 'local', args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }]
};

module.exports = [
  // (not linted: the QA probes are snippets that run inside the app's page, not files of their own)
  {
    ignores: [
      'tools/qa/*probe*.js',
      'tools/qa/*-checks.js',
      'tools/qa/*-visual.js',
      'tools/qa/tyre-repairs-fixtures.js',
      'tools/settings-index/harvest.js', // (the body of a function that runs in the app window: it ends with a return)
      'vendor/**',
      '.claude/**', // (SlotForge Digital: the worktrees of helper sessions are copies of the project)
      'node_modules/**',
      'dist/**',
      'app/**', // (made by npm run build: the same files, types stripped)
      '.tmp-test/**',
      'tests/fixtures/**',
      'tools/fixtures/**',
      'tools/qa/fixtures/**',
      'firmware/**',
      'renderer/fonts/**',
      'renderer/assets/**'
    ]
  },
  {
    // (docs/typescript-plan.md) a .ts file is linted as the JavaScript it becomes: its types blanked out, so every line and column stays and a message
    // points at the right place. The block of renderer/**/*.js then applies to it (the code is checked as renderer/speed.ts/speed.js).
    files: ['**/*.ts', '**/*.cts'],
    ignores: ['**/*.d.ts', '**/*.d.cts', 'types/**'],
    processor: {
      preprocess: (text: string, filename: string) => [
        {
          text: require('./tools/quiet-strip.cts')(text, { mode: 'strip' }),
          filename: path.basename(filename).replace(/\.(c?)ts$/, '.$1js')
        }
      ],
      postprocess: (messages: unknown[][]) => messages.flat(),
      supportsAutofix: false
    }
  },
  {
    // the app's pages: classic scripts in the browser, sharing their top-level names; most also export themselves for node tests
    files: ['renderer/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: {
        ...globals.browser,
        ...rendererGlobals(),
        module: 'writable',
        require: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
        global: 'readonly'
      }
    },
    rules: MISTAKES
  },
  {
    files: ['renderer/shared-thumbnail-worker.js', 'renderer/shared-thumbnail-worker.ts/*.js'],
    languageOptions: { globals: { ...globals.worker } }
  },
  {
    // the main process, preload, tests and tools: CommonJS in node
    files: [
      '*.js',
      '*.cjs',
      '*.ts/*.js', // (a main-process .ts file, linted as the JavaScript it becomes: see the .ts block above)
      '*.cts/*.cjs',
      'tests/**/*.js',
      'tests/**/*.cjs',
      'tools/**/*.js',
      'tools/**/*.cjs',
      'integration/**/*.cjs',
      'integration/**/*.js',
      'native/**/*.js',
      'build/**/*.js'
    ],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser } },
    rules: MISTAKES
  },
  {
    // some tests load the renderer's scripts into their own global scope, and some checks compare a value with itself on purpose
    files: ['tests/**/*.js'],
    languageOptions: { globals: rendererGlobals() },
    rules: { 'no-self-compare': 'off', 'no-constant-binary-expression': 'off' }
  },
  {
    files: ['**/*.mjs'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
    rules: MISTAKES
  }
];
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 5)
