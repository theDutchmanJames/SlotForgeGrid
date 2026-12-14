'use strict';
// (long-run check, 2026-12) the Live Race server under bad and greedy requests, with stand-in data that holds personal details. What a phone on the
// wifi gets without the Race Director's login: the people of the race that is on (names and avatars), no custom or extra fields, no history,
// only the settings the pages need; the full lists for the Race Director; malformed addresses that do not fill the log; a big list read once
// for many devices; places kept for the Race Director when the connections are full. (The fuzz of the long-run check, as a test with limits.)
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http'),
  fs = require('node:fs'),
  path = require('node:path');
const S = require('../server.js');
const R = path.join(__dirname, '..');

const LAPS = 50000;
const laps = Array.from({ length: LAPS }, (_, i) => ({
  id: 'lap' + i,
  sessionId: 's' + (i % 50),
  driverId: 'd' + (i % 40),
  lapNumber: i,
  time: 5000 + (i % 900)
}));
const person = (i: number) => ({
  id: 'd' + i,
  name: 'Driver ' + i,
  nickname: 'D' + i,
  callsign: 'DR' + i,
  flag: 'NL',
  avatar: 'data:image/png;base64,AAAA',
  dateOfBirth: '2000-01-0' + ((i % 9) + 1),
  custom: { phone: '+31 6 0000000' + i, email: 'driver' + i + '@example.test' },
  extra: { note: 'private' },
  email: 'd' + i + '@example.test',
  notes: 'lives at ...'
});
const drivers = Array.from({ length: 40 }, (_, i) => person(i));
const SETTINGS = {
  netPassword: 'pw-123456',
  netOn: true,
  theme: 'dark',
  rules: 'Be kind.',
  appName: 'Club',
  paddockApiKey: 'k-secret',
  deliveryKey: 'dk',
  email: 'club@example.test',
  exportFolder: 'C:/x',
  oxDevice: { serial: '1' },
  somethingNew: 'not named: stays here'
};
const live = {
  stat: { raceId: 'r1', cfg: { entries: [{ driverId: 'd1', teamId: 't1', roster: [{ id: 'd1' }, { id: 'd2' }] }, { driverId: 'd3' }] } },
  dyn: { raceId: 'r1', cars: [{ driverId: 'd2' }] }
};

function server(extra: Record<string, unknown> = {}) {
  const calls: Record<string, number> = {};
  const srv = S.createServer({
    root: path.join(R, 'renderer'),
    appRoot: R,
    schema: { drivers: {} },
    getSettings: () => SETTINGS,
    list: async (e: string) => {
      calls[e] = (calls[e] || 0) + 1;
      await new Promise(r => setTimeout(r, 30));
      if (e === 'laps') return laps;
      if (e === 'drivers') return drivers;
      if (e === 'teams')
        return [
          { id: 't1', name: 'Red', drivers: ['d1', 'd2'], custom: { sponsor: 'x' } },
          { id: 't2', name: 'Blue' }
        ];
      if (e === 'tracks') return [{ id: 'tr', name: 'Ring', custom: { owner: 'x' }, extra: { a: 1 } }];
      if (e === 'sessions') return [{ id: 's1', setupName: 'Race' }];
      return [];
    },
    customFields: async () => [{ id: 'phone', label: 'Phone' }],
    getLive: () => live,
    onCommand: () => {},
    failDelay: 0,
    lockMs: 200,
    ...extra
  });
  return { srv, calls };
}
const get = (port: number, p: string, headers: Record<string, string> = {}) =>
  new Promise<{ code: number; text: string; json: any; ms: number }>(resolve => {
    // any: parsed JSON of any address
    const t = Date.now();
    http.get(
      { host: '127.0.0.1', port, path: p, agent: false, headers: { Host: '127.0.0.1:' + port, ...headers } },
      (res: import('node:http').IncomingMessage) => {
        let b = '';
        res.on('data', (d: Buffer) => (b += d));
        res.on('end', () => {
          let j = null;
          try {
            j = JSON.parse(b);
          } catch {
            /* not JSON */
          }
          resolve({ code: res.statusCode!, text: b, json: j, ms: Date.now() - t });
        });
      }
    );
  });
const post = (port: number, p: string, body: string, headers: Record<string, string> = { 'Content-Type': 'application/json' }) =>
  new Promise<{ code: number; json: any }>(resolve => {
    // any: parsed JSON
    const r = http.request(
      { host: '127.0.0.1', port, path: p, method: 'POST', agent: false, headers: { Host: '127.0.0.1:' + port, ...headers } },
      (res: import('node:http').IncomingMessage) => {
        let b = '';
        res.on('data', (d: Buffer) => (b += d));
        res.on('end', () => {
          let j = null;
          try {
            j = JSON.parse(b);
          } catch {
            /* not JSON */
          }
          resolve({ code: res.statusCode!, json: j });
        });
      }
    );
    r.end(body);
  });
const login = async (port: number) => (await post(port, '/api/auth', JSON.stringify({ password: 'pw-123456' }))).json.token as string;

test('without a login a phone gets the people of the race that is on, their names and avatars, and nothing private', async (t: import('node:test').TestContext) => {
  const { srv } = server(),
    port = await srv.listen(0, '127.0.0.1');
  t.after(() => srv.close());
  const d = await get(port, '/api/list/drivers');
  assert.equal(d.code, 200);
  assert.deepEqual(
    d.json.map((x: { id: string }) => x.id).sort(),
    ['d1', 'd2', 'd3'],
    'the drivers of the race (entries, roster, at the wheel)'
  );
  assert.ok(
    d.json.every((x: Record<string, unknown>) => x.name && x.avatar && x.nickname),
    'display names and avatars'
  );
  for (const secret of ['dateOfBirth', 'custom', 'extra', 'email', 'notes', '+31 6', '@example.test', 'lives at'])
    assert.ok(!d.text.includes(secret), 'no ' + secret);
  const teams = await get(port, '/api/list/teams');
  assert.deepEqual(teams.json, [{ id: 't1', name: 'Red', drivers: ['d1', 'd2'] }], 'the teams of the race, without custom fields');
  const tracks = await get(port, '/api/list/tracks');
  assert.deepEqual(tracks.json, [{ id: 'tr', name: 'Ring' }], 'other records without custom or extra fields');
  for (const p of ['/api/list/laps', '/api/list/sessions', '/api/custom/drivers']) {
    const r = await get(port, p);
    assert.equal(r.code, 200, p);
    assert.deepEqual(r.json, [], p + ': nothing without a login');
  }
});

test('the settings a phone gets are an allowlist; every setting the pages read is named in it or kept private on purpose', async (t: import('node:test').TestContext) => {
  const { srv } = server(),
    port = await srv.listen(0, '127.0.0.1');
  t.after(() => srv.close());
  const s = await get(port, '/api/settings');
  assert.deepEqual(Object.keys(s.json).sort(), ['appName', 'rules', 'theme']);
  for (const secret of ['pw-123456', 'k-secret', 'dk', 'club@example.test', 'C:/x', 'serial', 'not named'])
    assert.ok(!s.text.includes(secret), 'no ' + secret);
  // the settings the renderer reads (state.settings.x, settings.x, setSettings({ x })): each public or private, so a new one is decided on
  const PRIVATE = new Set([
    'assignments',
    'autoBackup',
    'backgroundSave',
    'controllerPairings',
    'cuAddresses', // (Carrera "On the track": who drove each address; Home on this computer only)
    'oxControllers', // (oXigen "On the track": who drove each controller, with car and level; Home on this computer only)
    'cuOptions',
    'garage',
    'heatEdits',
    'hwDiagnostics',
    'hwIgnored',
    'netOn',
    'netPassword',
    'netPort',
    'timingHw',
    'tokenSessions',
    'boardSel',
    'constructionMode'
  ]);
  const NOT_SETTINGS = new Set([
    'at',
    'y',
    'x',
    'laps',
    'path',
    'known',
    'failed',
    'insertBefore',
    'roundId',
    'sessionId',
    'setupId',
    'step',
    'length',
    'map'
  ]);
  const keys = new Set<string>();
  const walk = (dir: string) =>
    fs.readdirSync(dir, { withFileTypes: true }).forEach((e: import('node:fs').Dirent) => {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) return ['fonts', 'assets', 'avatars'].includes(e.name) ? undefined : walk(p);
      if (!e.name.endsWith('.ts')) return;
      const src = fs.readFileSync(p, 'utf8');
      for (const m of src.matchAll(/\b(?:state\.settings|settings)\??\.([a-zA-Z_]\w*)/g)) keys.add(m[1]);
      for (const m of src.matchAll(/setSettings\(\{([^}]*)\}/g))
        for (const k of m[1].matchAll(/(?:^|,)\s*([a-zA-Z_]\w*)\s*[:,]/g)) keys.add(k[1]);
    });
  walk(path.join(R, 'renderer'));
  const open = [...keys].filter(
    k =>
      !S.PUBLIC_SETTINGS.has(k) &&
      !PRIVATE.has(k) &&
      !NOT_SETTINGS.has(k) &&
      !/^(filter|some|find|forEach|includes|slice|join|get|set|has|then|catch|push)$/.test(k)
  );
  assert.deepEqual(
    open,
    [],
    'settings the pages read that are neither public nor private: add each to PUBLIC_SETTINGS (server.ts) or to PRIVATE here'
  );
  assert.ok([...S.PUBLIC_SETTINGS].every((k: string) => !PRIVATE.has(k)));
});

test('the Race Director (its login sent along) gets the full lists, read once for many requests at once', async (t: import('node:test').TestContext) => {
  const { srv, calls } = server(),
    port = await srv.listen(0, '127.0.0.1');
  t.after(() => srv.close());
  const token = await login(port),
    as = { 'X-Director-Token': token };
  const d = await get(port, '/api/list/drivers', as);
  assert.equal(d.json.length, 40);
  assert.ok(d.text.includes('+31 6') && !d.text.includes('dateOfBirth'), 'custom fields for the Race Director; the date of birth never');
  assert.deepEqual((await get(port, '/api/custom/drivers', as)).json, [{ id: 'phone', label: 'Phone' }]);
  calls.laps = 0;
  const all = await Promise.all(Array.from({ length: 10 }, () => get(port, '/api/list/laps', as)));
  assert.ok(all.every(r => r.code === 200 && r.json.length === LAPS));
  assert.equal(calls.laps, 1, 'ten requests at once, one read');
  assert.deepEqual((await get(port, '/api/list/laps', { 'X-Director-Token': 'made-up' })).json, [], 'a made-up login is a guest');
});

test('a guest asking for the history costs nothing: no read, a few bytes, at once', async (t: import('node:test').TestContext) => {
  const { srv, calls } = server(),
    port = await srv.listen(0, '127.0.0.1');
  t.after(() => srv.close());
  const rss0 = process.memoryUsage().rss;
  const all = await Promise.all(Array.from({ length: 20 }, () => get(port, '/api/list/laps')));
  assert.ok(all.every(r => r.code === 200 && r.text === '[]' && r.ms < 1000));
  assert.equal(calls.laps || 0, 0, 'the laps were not read');
  assert.ok(process.memoryUsage().rss - rss0 < 50e6);
});

test('malformed addresses are bad requests and do not fill the log; other errors are logged a few times a minute', async (t: import('node:test').TestContext) => {
  let failing = false;
  const { srv } = server({
      list: async () => {
        if (failing) throw Error('disk on fire');
        return [];
      }
    }),
    port = await srv.listen(0, '127.0.0.1');
  t.after(() => srv.close());
  const lines: string[] = [],
    orig = console.error;
  console.error = (...a: unknown[]) => lines.push(a.map(String).join(' '));
  try {
    for (let i = 0; i < 30; i++) for (const p of ['/%', '/%E0%A4%A', '/api/list/%E0%A4%A']) assert.equal((await get(port, p)).code, 400);
    assert.equal(lines.length, 0, 'malformed addresses are not logged');
    failing = true;
    for (let i = 0; i < 20; i++) assert.equal((await get(port, '/api/list/tracks')).code, 400);
    assert.ok(lines.length >= 1 && lines.length <= 5, `20 failures, ${lines.length} log lines`);
  } finally {
    console.error = orig;
  }
  // and the rest of the fuzz: guards that must hold
  assert.equal((await post(port, '/api/command', '{}', { 'Content-Type': 'text/plain' })).code, 415);
  assert.equal((await post(port, '/api/command', '{}', { 'Content-Type': 'application/json', Origin: 'http://evil.example' })).code, 403);
  assert.equal((await post(port, '/api/command', '{bad')).code, 400);
  assert.equal((await post(port, '/api/command', JSON.stringify({ cmd: { type: 'stop' } }))).code, 401);
  assert.equal((await get(port, '/api/live', { Host: 'evil.example' })).code, 421);
  assert.notEqual((await get(port, '/..%2f..%2fpackage.json')).code, 200);
});

test('the connections are full for guests while places are kept for the Race Director', async (t: import('node:test').TestContext) => {
  const { srv } = server({ limitLoopback: true, maxPerAddress: 1000 }),
    port = await srv.listen(0, '127.0.0.1');
  const open: import('node:http').ClientRequest[] = [];
  t.after(() => (open.forEach(q => q.destroy()), srv.close()));
  const sse = () =>
    new Promise<number>(resolve => {
      const q = http.get(
        { host: '127.0.0.1', port, path: '/events', agent: false, headers: { Host: '127.0.0.1' } },
        (res: import('node:http').IncomingMessage) => {
          if (res.statusCode !== 200) res.resume();
          resolve(res.statusCode!);
        }
      );
      q.on('error', () => resolve(0));
      open.push(q);
    });
  const codes: number[] = [];
  for (let i = 0; i < 60; i++) codes.push(await sse());
  assert.equal(codes.filter(c => c === 200).length, 56, 'guests fill 56 of the 64 places');
  assert.equal(
    codes.slice(56).every(c => c === 503),
    true
  );
  await login(port); // (this device logged in: it is the Race Director's)
  const more: number[] = [];
  for (let i = 0; i < 10; i++) more.push(await sse());
  assert.equal(more.filter(c => c === 200).length, 8, 'the Race Director gets the kept places');
  assert.equal(srv.clientCount(), 64);
});

test('guessing the password locks the device', async (t: import('node:test').TestContext) => {
  const { srv } = server(),
    port = await srv.listen(0, '127.0.0.1');
  t.after(() => srv.close());
  const codes: number[] = [];
  for (let i = 0; i < 8; i++) codes.push((await post(port, '/api/auth', JSON.stringify({ password: 'guess' + i }))).code);
  assert.deepEqual(codes.slice(0, 5), [401, 401, 401, 401, 401]);
  assert.ok(codes.slice(5).every(c => c === 429));
});
