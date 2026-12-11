const assert = require('assert/strict'), E = require('../renderer/engine'), PS = require('../renderer/pitsensors'), TM = require('../renderer/trackmate'), AB = require('../renderer/arduinobox'), AR = require('../renderer/arduinorace');
/** What a timing link reports for a lane: a crossing or a pit sensor (type), or a presence sample (on) (renderer/trackmate, renderer/parallel). */
interface PitSensorLinkEvent {
  type?: string;
  lane: number;
  at: number;
  on?: boolean;
}
/** The local web server's answer to a POST, as post() reads it: the status and the parsed body. */
interface PitSensorReply {
  status: number | undefined;
  body: { token?: string };
}
const mk = () => { const r = E.createRace({ type: 'race', laps: 50, entries: [{ lane: 0 }, { lane: 1 }], fuel: { pitHold: 1000 }, pitControl: { mode: 'driver', seconds: 3, waitReturn: true } }); r.start(0); return r; };
let groups = 0;
const test = async (name: string, fn: () => void | Promise<void>) => { await fn(); groups++; console.log('ok   ' + name); };
(async () => {
  await test('real Trackmate parser keeps raw hits live while engine holds one stop and one arrival lap', () => {
    let at = 0; const link = TM.createLink({ now: () => at }), r = mk(); link.setConnected(true); link.setHold(1000);
    const sensor = PS.bind({ eng: () => r, now: () => at, hardware: 'trackmate', link, map: () => [0, 1, 2, 3, 4, 5, 6, 7] }); sensor.sync();
    link.on((e: PitSensorLinkEvent) => { if (e.type === 'hit') r.cross(e.lane, e.at); if (e.type === 'block') r.block(e.lane, e.at, true); if (e.type === 'free') r.unblock(e.lane, e.at); });
    const feed = (ms: number, letters = '') => { at += ms; link.feed(Buffer.from(ms + '\n\r' + letters)); r.tick(at); };
    feed(1000, 'A'); feed(500, 'A'); feed(500, 'A'); assert.ok(r.cars[0].pitHold);
    feed(800); assert.ok(r.cars[0].pitHold); feed(100); assert.ok(r.cars[0].pitHold);
    feed(100, 'A'); assert.equal(r.cars[0].laps.length, 1); feed(800);
    assert.equal(r.cars[0].pits.length, 1); assert.equal(r.cars[0].lastPit.duration, 2128); assert.equal(r.events.find((e: SF.RaceEvent)=>e.type==='pitrelease').early,true); assert.equal(link.hits, 2); sensor.off();
  });
  await test('Arduino pit messages and normal race binding share the hold, with lap triggers suppressed', () => {
    let at = 0; const link = AB.createLink({ now: () => at }), r = mk(); link.setConnected(true);
    const sensor = PS.bind({ eng: () => r, now: () => at, hardware: 'arduino', link }); sensor.sync();
    const binding = AR.bind({ link, setup: { boxPit: 'both' }, keepalive: false, cars: () => r.cars, phase: () => r.status, flag: () => '', lights: () => 0,
      crossCar: (i: number, t: number) => r.cross(i, t), blockCar: (i: number) => r.block(i, at), unblockCar: (i: number) => r.unblock(i, at), trackcall() {} });
    const feed = (ms: number, text = '') => { at += ms; link.feed(Buffer.from(ms + '\n\r' + text)); r.tick(at); };
    feed(1000, '[P1+]'); feed(1000); assert.ok(r.cars[0].pitHold); feed(500, '[P1-]'); assert.ok(r.cars[0].pitHold);
    feed(3000, '[P1+]A'); feed(500, '[P1-]'); assert.equal(r.cars[0].pits.length, 1); assert.equal(r.cars[0].laps.length, 1);
    binding.off(); sensor.off();
  });
  await test('authenticated release commands validate lane bounds and require director password', async () => {
    const { createServer } = require('../server'), http = require('http'), path = require('path'), commands = [];
    const srv = createServer({ root: path.join(__dirname, '../renderer'), appRoot: path.join(__dirname, '..'), schema: {}, getSettings: () => ({ netPassword: 'pit-test' }), list: () => [], customFields: () => [], getLive: () => ({}), onCommand: (c: unknown) => commands.push(c), failDelay: 1 });
    const port = await srv.listen(0, '127.0.0.1');
    const post = (url: string, data: unknown): Promise<PitSensorReply> => new Promise((resolve, reject) => { const req = http.request({ host: '127.0.0.1', port, path: url, method: 'POST', headers: { 'Content-Type': 'application/json' } }, (res: import('node:http').IncomingMessage) => { let text = ''; res.on('data', (x: Buffer) => text += x); res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(text) })); }); req.on('error', reject); req.end(JSON.stringify(data)); });
    try {
      assert.equal((await post('/api/command', { cmd: { type: 'pitrelease', lane: 0 } })).status, 401);
      const token = (await post('/api/auth', { password: 'pit-test' })).body.token;
      for (const type of ['pitrelease', 'pitreleaseearly']) { assert.equal((await post('/api/command', { token, cmd: { type, lane: 0 } })).status, 200); for (const lane of [-1, 16, 0.5, '0', null]) assert.equal((await post('/api/command', { token, cmd: { type, lane } })).status, 400); }
      assert.equal(commands.length, 2);
    } finally { await srv.close(); }
  });
  console.log(`PIT SENSOR TESTS PASSED (${groups} groups)`);
})().catch(e => { console.error(e); process.exit(1); });
