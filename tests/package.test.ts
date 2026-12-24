// The installer (npm run dist) only contains the files listed in package.json: every file the app loads must be on that list.
const fs = require('fs'), path = require('path');
const { has } = require('./source.cjs');
const root = path.join(__dirname, '..'), pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
let fails = 0; const ok = (n: string, c: boolean) => { if (c) console.log('ok  ', n); else { console.log('FAIL', n); fails++; } };
const patterns = (pkg.build && pkg.build.files) || [];
const covered = (rel: string) => patterns.some((p: string) => p === rel || (p === '*.js' && !rel.includes('/') && rel.endsWith('.js')) || (p.endsWith('/**') && rel.startsWith(p.slice(0, -2))));
// every local file the main process loads, followed from main.js
const seen = new Set(), queue = ['main.js'], missing = [];
while (queue.length) {
  const rel = queue.shift(); if (seen.has(rel)) continue; seen.add(rel);
  if (!covered(rel!)) missing.push(rel);
  const text = fs.readFileSync(path.join(root, rel), 'utf8');
  for (const m of text.matchAll(/require\('(\.[^']+)'\)/g)) {
    let f = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])); if (!/\.\w+$/.test(f)) f += '.js';
    if (fs.existsSync(path.join(root, f))) queue.push(f);
  }
}
ok('every file the app loads at start is in the installer (' + [...seen].join(', ') + ')', missing.length === 0 && seen.has('transfer.js') && seen.has('backup.js'));
if (missing.length) console.log('  not in the installer:', missing.join(', '));
ok('main.js names the preload script and the pages it opens, and they are in the installer', ['preload.js', 'renderer/index.html'].every(covered));
const html = fs.readFileSync(path.join(root, 'renderer', 'index.html'), 'utf8');
const styles = [...html.matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m => m[1]).filter(s => !s.startsWith('../node_modules/'));
ok('every local stylesheet exists and is packaged, including shared tab styling', styles.includes('tabstyle.css') && styles.every(s => fs.existsSync(path.join(root, 'renderer', s)) && covered('renderer/' + s)));
const scripts = [...html.matchAll(/src="([^"]+)"/g)].map(m => m[1]).filter(s => !/^https?:|^node_modules/.test(s));
ok('every script of the page exists and is in the installer', scripts.length > 10 && scripts.every(s => fs.existsSync(path.join(root, 'renderer', s)) && covered('renderer/' + s)));
const targets = ((pkg.build.win || {}).target || []).map((t: string | { target: string }) => (typeof t === 'string' ? t : t.target));
ok('the Windows build makes an installer and a portable program', targets.includes('nsis') && targets.includes('portable') && /Setup/.test((pkg.build.nsis || {}).artifactName || '') && /Portable/.test((pkg.build.portable || {}).artifactName || ''));
const mainText = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
{ // the screens ask the main program through the preload script: every channel it calls has a handler in main.js, and every handler is called by something
  const pre = fs.readFileSync(path.join(root, 'preload.js'), 'utf8'), asks = [...pre.matchAll(/(?:call|catalogueCall)\(\s*'([^']+)'/g)].map(m => m[1]), handles = [...mainText.matchAll(/(?:ipcMain|bulkAccess)\.handle\(\s*'([^']+)'/g)].map(m => m[1]);
  // Retry-aware editor calls still declare their legacy JSON channel explicitly.
  asks.push(...[...pre.matchAll(/editorSave\(\s*'[^']+',\s*'([^']+)'/g)].map(m=>m[1]));
  handles.push(...[...fs.readFileSync(path.join(root,'packipc.js'),'utf8').matchAll(/(?:^|\n)\s*handle\(\s*'([^']+)'/g)].map(m=>'packs:'+m[1]));
  handles.push(...[...fs.readFileSync(path.join(root,'pluginipc.js'),'utf8').matchAll(/(?:^|\n)\s*handle\(\s*'([^']+)'/g)].map(m=>'plugins:'+m[1]));
  ok('every call of the preload script has a registered main-process handler (' + asks.length + ' channels), and none is left without a caller', asks.length > 20 && asks.every(c => handles.includes(c)) && handles.every(c => asks.includes(c)) && new Set(asks).size === asks.length);
  ok('the extra fields can be listed, added, deleted and moved to another group from a screen', ['custom:list', 'custom:add', 'custom:remove', 'custom:group'].every(c => asks.includes(c) && handles.includes(c)) && /setCustomFieldGroup: \(entity, id, group\) => editorSave\('setCustomFieldGroup',\s*'custom:group', entity, id, group\)/.test(pre) && mainText.includes("ipcMain.handle('custom:group', (_e, entity, id, group) => records.setCustomFieldGroup(entity, id, group))")); }
ok('the data folder is fixed (the same for npm start, the installed app and the portable program) and only one copy can run', /setPath\('userData'/.test(mainText) && /requestSingleInstanceLock/.test(mainText));
const bat = fs.existsSync(path.join(root, 'build-windows.bat')) ? fs.readFileSync(path.join(root, 'build-windows.bat'), 'utf8') : '';
ok('build-windows.bat exists, uses Windows line endings and runs the build', /npm run dist/.test(bat) && /\r\n/.test(bat) && /npm install --save-dev electron electron-builder/.test(bat));
const batQuick = fs.existsSync(path.join(root, 'build-windows-quick.bat')) ? fs.readFileSync(path.join(root, 'build-windows-quick.bat'), 'utf8') : '';
ok('build-windows-quick.bat exists, uses Windows line endings and only starts build-windows.bat with quick', /\r\n/.test(batQuick) && !/(?<!\r)\n/.test(batQuick) && batQuick.split('\r\n').filter((l: string) => l.trim() && !/^(@echo off|rem )/i.test(l)).length === 1 && /^call "%~dp0build-windows\.bat" quick$/m.test(batQuick.replace(/\r/g, '')) && !/\bnpm\b.*\b(test|install)\b/.test(batQuick.replace(/^rem .*$/gim, '')));
ok('build-windows.bat has the quick way: it skips the check of the app (npm test), and the building blocks when all three are already here', /if \/i "%~1"=="quick"/.test(bat) && /if \/i "%~1"=="\/quick"/.test(bat) && /if \/i "%~1"=="--quick"/.test(bat) && /if not "%QUICK%"=="1" goto getblocks/.test(bat) && ['electron', 'electron-builder', 'flag-icons'].every(b => bat.includes('if not exist "node_modules\\' + b + '\\package.json" goto getblocks')) && /if "%QUICK%"=="1" goto skipcheck/.test(bat));
{ // the order of the steps in build-windows.bat, followed like the command prompt does: which commands run in a normal build, and in a quick one with and without the blocks
  const lines = bat.split('\r\n'), labels: Record<string, number> = {}; lines.forEach((l: string, i: number) => { const m = /^:(\w+)/.exec(l); if (m) labels[m[1]] = i; });
  const walk = (quick: boolean, haveBlocks: boolean) => {
    const ran = [], exists = (f: string) => haveBlocks && /^node_modules\\(electron|electron-builder|flag-icons)\\package\.json$/.test(f); let i = 0, guard = 0, depth = 0;
    while (i < lines.length && guard++ < 500) {
      const l = lines[i].trim(); i++;
      if (/^exit \/b/.test(l) && depth === 0) { ran.push('exit'); break; }
      if (/^\)/.test(l)) { depth = Math.max(0, depth - 1); continue; }
      if (/\($/.test(l) && /^(if|where)/.test(l)) { depth++; continue; } // a block of the "node was not found" check: not walked
      if (depth) continue;
      let m;
      if ((m = /^if "%QUICK%"=="1" goto (\w+)$/.exec(l))) { if (quick) i = labels[m[1]]; continue; }
      if ((m = /^if not "%QUICK%"=="1" goto (\w+)$/.exec(l))) { if (!quick) i = labels[m[1]]; continue; }
      if ((m = /^if not exist "([^"]+)" goto (\w+)$/.exec(l))) { if (!exists(m[1])) i = labels[m[2]]; continue; }
      if ((m = /^goto (\w+)$/.exec(l))) { if (m[1] === 'failed') { ran.push('failed'); break; } i = labels[m[1]]; continue; }
      if ((m = /^if "%QUICK%"=="1" echo\s+(.*)$/.exec(l))) { if (quick) ran.push('say ' + m[1]); continue; }
      if ((m = /^echo\s+(Quick:.*)$/.exec(l))) { ran.push('say ' + m[1]); continue; }
      if ((m = /^call (npm .*)$/.exec(l))) { ran.push(m[1]); continue; }
      if (/^:failed/.test(l)) { ran.push('failed'); break; }
    }
    return ran;
  };
  const B = ['npm install --save-dev electron electron-builder', 'npm install flag-icons'], cmds = (r: string[]) => r.filter((x: string) => !x.startsWith('say ')), said = (r: string[]) => r.filter((x: string) => x.startsWith('say ')).join(' | ');
  ok('normal build (also with everything here): the blocks, the check and the build, and not a word about being quick', JSON.stringify(cmds(walk(false, true))) === JSON.stringify([...B, 'npm test', 'npm run dist', 'exit']) && JSON.stringify(cmds(walk(false, false))) === JSON.stringify([...B, 'npm test', 'npm run dist', 'exit']) && said(walk(false, true)) === '' && said(walk(false, false)) === '');
  ok('quick build with the blocks here: only the build, and it says what it skipped; without them: the blocks once and the build, never the check', JSON.stringify(cmds(walk(true, true))) === JSON.stringify(['npm run dist', 'exit']) && JSON.stringify(cmds(walk(true, false))) === JSON.stringify([...B, 'npm run dist', 'exit']) && /Quick: they are already here/.test(said(walk(true, true))) && /check is skipped/.test(said(walk(true, true))) && /not all here yet/.test(said(walk(true, false))) && /check is skipped/.test(said(walk(true, false))) && !/Quick: they are already here/.test(said(walk(true, false))));
}
ok('the flag icons (stylesheet and the flag pictures) are in the installer, and build-windows.bat installs them', /node_modules\/flag-icons\/css\//.test(html) && covered('node_modules/flag-icons/css/flag-icons.min.css') && covered('node_modules/flag-icons/flags/4x3/nl.svg') && /npm install flag-icons/.test(bat));
ok('the app icon exists as a square picture of at least 256 pixels', (() => { const b = fs.existsSync(path.join(root, 'build', 'icon.png')) ? fs.readFileSync(path.join(root, 'build', 'icon.png')) : Buffer.alloc(0); return b.length > 24 && b.readUInt32BE(16) >= 256 && b.readUInt32BE(16) === b.readUInt32BE(20); })());
{ // The approved family icon (SlotForge Grid): a rounded red tile with a two-lane slot track drawn as a G and a car, in red and white only.
  const zlib = require('zlib');
  const decode = (b: Buffer) => { // an 8-bit picture with colour and see-through (RGBA), not interlaced: what the icon is made as
    if (b.length < 33 || b.readUInt32BE(0) !== 0x89504e47) return null;
    const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
    if (b[24] !== 8 || b[25] !== 6 || b[28] !== 0) return null;
    let at = 8; const parts = []; while (at + 12 <= b.length) { const n = b.readUInt32BE(at); if (b.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(b.subarray(at + 8, at + 8 + n)); at += 12 + n; }
    const raw = zlib.inflateSync(Buffer.concat(parts)), stride = w * 4, out = Buffer.alloc(h * stride);
    for (let y = 0; y < h; y++) {
      const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
      for (let x = 0; x < stride; x++) {
        const a = x >= 4 ? out[y * stride + x - 4] : 0, up = y ? out[(y - 1) * stride + x] : 0, c = x >= 4 && y ? out[(y - 1) * stride + x - 4] : 0, p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
        out[y * stride + x] = (line[x] + (f === 0 ? 0 : f === 1 ? a : f === 2 ? up : f === 3 ? ((a + up) >> 1) : (pa <= pb && pa <= pc ? a : pb <= pc ? up : c))) & 255;
      }
    }
    return { w, h, alpha: (x: number, y: number) => out[y * stride + x * 4 + 3], colour: (x: number, y: number) => [...out.subarray(y * stride + x * 4, y * stride + x * 4 + 3)] };
  };
  // Check the rounded tile at every resolution, allowing for antialiased edges.
  const roundedTile = (pic: ReturnType<typeof decode>) => {
    if (!pic || pic.w !== pic.h) return false;
    const n = pic.w, radius = n * 55 / 256, inner = n * 65 / 256;
    const margin = Math.max(2, n * 0.02), step = Math.max(1, Math.floor(n / 64)); let inside = 0;
    for (let y = 0; y < n; y += step) for (let x = 0; x < n; x += step) {
      const qx = Math.abs(x + 0.5 - n / 2) - inner, qy = Math.abs(y + 0.5 - n / 2) - inner;
      const distance = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
      if (distance < -margin) { inside++; if (pic.alpha(x, y) < 250) return false; }
      else if (distance > margin) { if (pic.alpha(x, y) > 5) return false; }
    }
    return inside > 50 && [[0, 0], [n - 1, 0], [0, n - 1], [n - 1, n - 1]].every(([x, y]) => pic.alpha(x, y) <= 5);
  };
  const icon = decode(fs.readFileSync(path.join(root, 'build', 'icon.png')));
  ok('the app icon has a solid rounded tile and transparent outer corners', roundedTile(icon) && icon!.w >= 256);
  const sample = (x: number, y: number) => icon!.colour(Math.floor(icon!.w * x / 256), Math.floor(icon!.h * y / 256));
  const red = (c: number[]) => c.join() === '229,72,77', white = (c: number[]) => c.every((v: number) => v === 255);
  ok('a two-lane slot track drawn as a G with a car on its outer lane, in white on the SlotForge red tile', red(sample(128, 20)) && red(sample(128, 128)) && white(sample(128, 46)) && white(sample(160, 111)) && white(sample(47, 128)));
  ok('the window icon is included in the packaged application', covered('build/icon.png'));
  const ico = fs.readFileSync(path.join(root, 'build', 'icon.ico')), count = ico.readUInt16LE(4), entries = Array.from({ length: count }, (_, i) => { const o = 6 + i * 16; return { size: ico[o] || 256, bytes: ico.readUInt32LE(o + 8), at: ico.readUInt32LE(o + 12) }; });
  ok('the Windows icon holds the picture in the sizes Windows asks for (16, 32, 48, 256 and more)', ico.readUInt16LE(0) === 0 && ico.readUInt16LE(2) === 1 && [16, 32, 48, 256].every(n => entries.some(e => e.size === n)));
  ok('...and every stored icon size preserves the rounded tile and transparent corners', (() => { const pics = entries.map(e => ({ e, pic: decode(ico.subarray(e.at, e.at + e.bytes)) })).filter(x => x.pic); return pics.length >= 4 && pics.some(x => x.e.size === 256) && pics.every(x => x.pic!.w === x.e.size && roundedTile(x.pic)); })()); }
const T = require('../transfer');
ok('SlotForge Grid has its own name and data folder, never copies another app\'s folder, and Timing exports still import', pkg.name === 'slotforge-grid' && pkg.build.productName === 'SlotForge Grid' && pkg.build.appId === 'io.github.thedutchmanjames.slotforgegrid' && has(mainText, "const normalProfile=path.join(app.getPath('appData'),'slotforge-digital')") && has(mainText, "app.setPath('userData',sqliteTestProfile||normalProfile)") && !/require\('\.\/migrate'\)/.test(mainText) && !fs.existsSync(path.join(root, 'migrate.ts')) && T.FORMAT === 'slotforge-digital-export' && T.TIMING_FORMATS.includes('slotforge-timing-export'));
{ // the live data: main.js puts the messages of the race window together, so that a window or phone that opens late is given the whole state
  const pre = fs.readFileSync(path.join(root, 'preload.js'), 'utf8'), raceText = fs.readFileSync(path.join(root, 'renderer', 'race.js'), 'utf8'), viewText = fs.readFileSync(path.join(root, 'renderer', 'liveview.js'), 'utf8');
  ok('main.js keeps the whole state by putting each message of the race window on the one before, and passes the message on as it came (to every other window, audit 2026-11: not back to its sender, and to phones)', /require\('\.\/renderer\/liveshare\.js'\)/.test(mainText) && /LiveShare\.applyDynamic\(live\.dyn, d\)/.test(mainText) && /relay\('live:push', d, e\.sender\)/.test(mainText) && /net\.server\.broadcast\('push', d\)/.test(mainText));
  ok('...when a message does not fit, the race window is asked to send everything again (live:resync reaches it through the preload script)', /e\.sender\.send\('live:resync'\)/.test(mainText) && /ipcRenderer\.on\('live:resync'/.test(pre) && /onLiveResync/.test(pre) && /api\.onLiveResync\(/.test(raceText) && /live\.sender\.reset\(\)/.test(raceText));
  ok('...and the resync request makes the race window start again from everything (reset, then send)', /onLiveResync\(\(\) => \{[^}]*live\.sender\.reset\(\)/.test(raceText));
  { // the handler of main.js itself, run against stand-ins: the whole state is put together, passed on as it came, and a message that does not fit is answered with a request
    const m = mainText.match(/ipcMain\.on\(\s*'live:push',\s*safe\('live:push', \(e, d\) => \{[\s\S]*?\n\s*\}\)\s*\);/), LS = require(path.join(root, 'renderer', 'liveshare.js')), RE = require(path.join(root, 'renderer', 'engine.js'));
    const live: any = { stat: null, dyn: null }, relayed: any[] = [], broadcast: any[] = [], handlers: Record<string, (e: unknown, d: unknown) => void> = {}, asked: unknown[] = [], net = { server: { broadcast: (a: unknown, b: unknown) => broadcast.push([a, b]) } }; // any: wire data (the state main.js keeps, as it put it together); any: wire data (what it relays); any: wire data (what it broadcasts)
    if (m) new Function('ipcMain', 'live', 'LiveShare', 'relay', 'net', 'safe', m[0])({ on: (n: string, f: (e: unknown, d: unknown) => void) => { handlers[n] = f; } }, live, LS, (...a: unknown[]) => relayed.push(a), net, (_name: string, f: unknown) => f); // (safe: main.js wraps the handlers so that an exception is logged and not shown as a dialog)
    const entries = [0, 1].map(i => ({ lane: i, driverId: 'd' + i, carId: 'c' + i, driverName: 'D' + i, carName: 'C' + i })), r = RE.createRace({ type: 'practice', entries, minLap: 800 }); r.start(0);
    const S = LS.sender(), cx = (t: number) => ({ raceId: 'x', eng: r, phase: 'running', calling: false, lights: 5, heat: null, flash: new Map(), bestAll: Infinity, bestAllName: '', bestBy: new Map(), now: t, champ: null });
    const e = { sender: { send: (c: unknown) => asked.push(c) } }, push = (t: number) => { const msg = S.pack(cx(t), t); if (msg) handlers['live:push'](e, JSON.parse(JSON.stringify(msg))); return msg; };
    r.cross(0, 6000); r.cross(1, 6100); push(6200); r.cross(0, 12000); push(12100); r.cross(0, 18000); r.cross(1, 18200); push(18300);
    ok('main.js (its own handler, run here) keeps the whole state: the laps of all the messages, as a whole list', !!m && !!live.dyn && live.dyn.cars[0].laps.length === 3 && live.dyn.cars[1].laps.length === 2 && live.dyn.seq === 3 && asked.length === 0);
    ok('...and passes every message on as it came (windows and phones put them together themselves)', relayed.length === 3 && relayed.every(x => x[0] === 'live:push' && x[2] === e.sender) && relayed[1][1].cars[0].laps.from === 1 && broadcast.length === 3 && broadcast[2][0] === 'push' && broadcast[2][1].seq === 3);
    r.cross(0, 24000); S.pack(cx(24100), 24100); // this one never arrives
    r.cross(1, 25000); push(25100);
    ok('...a message that does not fit (one was lost): the state is dropped rather than made wrong, and the race window is asked to send everything again', live.dyn === null && asked.length === 1 && asked[0] === 'live:resync' && relayed.length === 4);
    S.reset(); push(26000);
    ok('...the everything-message after that makes the state whole again', live.dyn && live.dyn.cars[0].laps.length === 4 && live.dyn.cars[1].laps.length === 3 && asked.length === 1); }
  ok('the race window sends what the sender gives (only what changed), and a new heat starts again from everything', /live\.sender\.pack\(/.test(raceText) && !/api\.livePush\(LiveShare\.packDynamic/.test(raceText) && /if \(live\.sender\) live\.sender\.reset\(\)/.test(raceText));
  ok('a Live Race page (second screen or phone) that misses a message fetches the whole state and carries on', /V\.needsSync\(\)/.test(viewText) && /api\.liveGet\(\)/.test(viewText));
  ok('a window that opens late is given what main.js put together (live:get; 2.5.0: and whether the race computer left the race)', mainText.includes("ipcMain.handle('live:get', () => ({ stat: live.stat, dyn: live.dyn, ...(live.closed ? { closed: true } : {}) }));")); }

{ // 1.35.2: who made the program, and on what terms it may be used
  const lic = fs.existsSync(path.join(root, 'LICENSE')) ? fs.readFileSync(path.join(root, 'LICENSE'), 'utf8') : '', linux = pkg.build.linux || {};
  ok('the package has an author, with his name and his page', pkg.author && pkg.author.name === 'theDutchmanJames' && pkg.author.url === 'https://github.com/theDutchmanJames');
  ok('...a custom licence file reference, and Grid\'s own repository: the update check reads SlotForgeGrid releases, never Timing\'s', pkg.license === 'SEE LICENSE IN LICENSE'
    && pkg.homepage === 'https://github.com/theDutchmanJames/SlotForgeGrid' && pkg.repository?.url === 'git+https://github.com/theDutchmanJames/SlotForgeGrid.git' && pkg.bugs?.url === 'https://github.com/theDutchmanJames/SlotForgeGrid/issues');
  ok('the installers carry no placeholder: the app id is his GitHub name, the maintainer of the Linux package is a real person with an address, and the copyright says whose the program is', pkg.build.appId === 'io.github.thedutchmanjames.slotforgegrid' && /^[a-z0-9.-]+$/.test(pkg.build.appId)
    && linux.maintainer === 'James <thedutchmanjames@gmail.com>' && pkg.build.copyright === 'Copyright © 2026 theDutchmanJames' && !/example\.|\.invalid|noreply/.test(JSON.stringify(pkg)));
  ok('LICENSE uses the SlotForge terms for Timing, including internal business use and the no-sale restriction', lic.startsWith('SlotForge Source-Available License 1.0')
    && lic.includes('first-party SlotForge Grid source code') && lic.includes('internal business') && lic.includes('3. No Software Sales or Paid Access') && lic.includes('7. Warranty and Liability') && lic.includes('8. Compliance and Separate Permission'));
  const locked = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  ok('package and lockfile agree on the custom licence', locked.packages[''].license === pkg.license);
  ok('...it is in the installer too, and the QR code library keeps the licence it came with', patterns.includes('LICENSE') && fs.existsSync(path.join(root, 'vendor', 'QRCode', 'LICENSE-qrcode-terminal.txt')));
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  { // Grid 1.0.0: its own version, its own changelog, and the packs and plugins of SlotForge Timing 2.7
    const log = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'), mainSrc = fs.readFileSync(path.join(root, 'main.ts'), 'utf8');
    ok('Grid counts its own versions: package and lockfile agree on it', /^\d+\.\d+\.\d+$/.test(pkg.version) && locked.version === pkg.version && locked.packages[''].version === pkg.version);
    // (a version that is not out yet sits above it as "## x.y.z — unreleased": the package keeps the version that was released)
    ok('...the changelog starts with the version of the package, and points to Timing for what came before the fork', (/^## (\d+\.\d+\.\d+)(?!\d| — unreleased)/m.exec(log) || [])[1] === pkg.version && log.includes('Forked from SlotForge Timing 2.7.0') && !/^## 2\.\d+\.\d+/m.test(log));
    ok('...the README follows the SlotForge apps: the download of Grid\'s own releases, the collection, pictures that exist, install and problems on GitHub, no analogue hardware',
      readme.includes('[Download Grid](https://github.com/theDutchmanJames/SlotForgeGrid/releases/latest)') && ['## SlotForge App Collection', '## Pictures of the app', '## Features and functionality', '## How to install', '## Reporting problems'].every(h => readme.includes(h))
      && readme.includes('https://github.com/theDutchmanJames/SlotForgeGrid/issues') && [...readme.matchAll(/\(docs\/screenshots\/([\w-]+\.png)\)/g)].every(m => fs.existsSync(path.join(root, 'docs', 'screenshots', m[1]))) && !/Trackmate|Arduino/.test(readme));
    ok('...content packs and plugins are checked against the SlotForge version Grid was forked from, not against Grid\'s own', /const SLOTFORGE_COMPAT = '2\.7\.0';/.test(mainSrc) && (mainSrc.match(/compatVersion: SLOTFORGE_COMPAT/g) || []).length === 2);
  }
  ok('the README tells the licence and whose program it is (SlotForge Grid)',/## Licen[cs]e and copyright/.test(readme) && readme.includes('SlotForge Source-Available License 1.0') && readme.includes('SlotForge Grid is made by theDutchmanJames. Copyright 2026 theDutchmanJames.'));
}
console.log(fails ? fails + ' PACKAGE TESTS FAILED' : 'ALL PACKAGE TESTS PASSED'); process.exit(fails ? 1 : 0);
