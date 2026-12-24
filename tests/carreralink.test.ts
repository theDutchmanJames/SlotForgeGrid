'use strict';
// Phase 3 of the Carrera plan: the serial link (renderer/carreralink.ts) against the fake Control Unit's Web Serial stand-in (CarreraSim.asPort()),
// in real time: it connects and reads the version, polls whenever it is idle with one request in flight, lets a command go between two polls,
// coalesces J words, refuses what is not on the allow-list, notices a stalled CU (watchdog) and reconnects, and keeps a capture log.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../renderer/carreraprotocol.js');
const H = require('../renderer/hardware.js');
const { createSim } = require('../renderer/carrerasim.js');
const CL = require('../renderer/carreralink.js');
const { supports } = CL;
// every link is closed after its test, also when a check failed: an open one keeps polling, and the test run would never end
const opened: ReturnType<typeof CL.createLink>[] = [];
const createLink: typeof CL.createLink = (...a: Parameters<typeof CL.createLink>) => {
  const link = CL.createLink(...a);
  opened.push(link);
  return link;
};
test.afterEach(async () => {
  for (const link of opened.splice(0)) await link.close();
});

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
async function until(f: () => boolean, ms = 2000) {
  const end = Date.now() + ms;
  while (!f()) {
    if (Date.now() > end) return false;
    await wait(5);
  }
  return true;
}
// a port around the fake CU's that counts what was written and what is outstanding (written, not yet answered with a frame)
function counted(sim: any, link: () => any) {
  // any: the fake CU and the link (untyped in the tests)
  const inner = sim.asPort(5);
  const port: any = {
    // any: a Web Serial stand-in
    writes: 0,
    maxOutstanding: 0,
    getInfo: () => inner.getInfo(),
    async open(o: unknown) {
      await inner.open(o);
      port.readable = inner.readable;
      const w = inner.writable.getWriter();
      port.writable = new WritableStream({
        write(chunk: Uint8Array) {
          const l = link();
          port.writes++;
          port.maxOutstanding = Math.max(port.maxOutstanding, port.writes - l.counts.frames - l.counts.timeouts);
          return w.write(chunk);
        }
      });
    },
    async close() {
      await inner.close();
    },
    readable: null,
    writable: null
  };
  return port;
}
const texts = (sim: any) => sim.log.map((l: { text: string }) => l.text); // any: the fake CU

test('connects at 19200 8N1, reads the version and polls with one request in flight', async () => {
  const sim = createSim({ version: '5337' });
  const link = createLink();
  const port = counted(sim, () => link);
  const statuses: number[] = [];
  link.onStatus(() => statuses.push(1));
  assert.equal(await link.open(port, { name: 'COM7' }), true);
  assert.equal(link.connected, true);
  assert.equal(link.version, '5337');
  assert.equal(link.versionInfo.firmware, 337);
  assert.equal(link.versionInfo.longStatus, true);
  assert.equal(link.name, 'COM7');
  assert.ok(statuses.length >= 2, 'the page hears of connecting');
  await wait(300);
  assert.ok(link.counts.polls > 10, 'it polls all the time: ' + link.counts.polls);
  assert.ok(link.status && link.status.start === 0, 'the status was read');
  assert.equal(port.maxOutstanding, 1, 'never more than one request in flight');
  assert.equal(link.maxInFlight, 1);
  assert.equal(texts(sim)[0], '0', 'the version first');
  assert.equal(sim.violations.length, 0, 'nothing outside the allow-list');
  await link.close();
  assert.equal(link.connected, false);
});

test('commands get a slot between polls, are acknowledged, and J words are coalesced', async () => {
  const sim = createSim({ version: '5339', cars: [] });
  const link = createLink();
  assert.equal(await link.open(sim.asPort(5)), true);
  await wait(50);
  const a = link.send({ cmd: 'press', key: 2 });
  const w1 = link.send({ cmd: 'word', word: 7, address: 0, value: 1 }, 'J7:1');
  const w2 = link.send({ cmd: 'word', word: 7, address: 0, value: 1 }, 'J7:1');
  const b = link.send({ cmd: 'press', key: 2 });
  assert.deepEqual(await Promise.all([a, w1, w2, b]), [true, true, true, true]);
  assert.equal(link.counts.coalesced, 1);
  const log = texts(sim).filter((t: string) => t !== '0');
  const cmds = log.map((t: string, i: number) => [t, i]).filter(([t]: [string]) => t !== '?');
  assert.deepEqual(
    cmds.map(([t]: [string]) => t),
    ['T22', P.encode({ cmd: 'word', word: 7, address: 0, value: 1 }), 'T22']
  );
  for (let k = 1; k < cmds.length; k++) assert.ok(cmds[k][1] - cmds[k - 1][1] >= 2, 'a poll between two commands');
  assert.equal(sim.words.length, 1, 'one J word reached the CU');
  await until(() => link.status && link.status.start >= 2);
  assert.ok(link.status.start >= 2, 'START twice: the lights count down');
  assert.throws(() => link.send({ cmd: 'word', word: 0, address: 0, value: 5 }), /not allowed/, 'car programming cannot be sent');
  assert.throws(() => link.send({ cmd: 'press', key: 7 }), /not allowed/);
  assert.equal(sim.violations.length, 0);
  await link.close();
});

test('firmware below 3.31: no keys are sent; hardware 8: no J words', async () => {
  const sim = createSim({ version: '5330', cars: [] });
  const link = createLink();
  assert.equal(await link.open(sim.asPort(5)), true);
  assert.equal(link.versionInfo.readOnly, true);
  assert.equal(await link.send({ cmd: 'press', key: 2 }), false);
  assert.ok(!texts(sim).includes('T22'));
  assert.ok(link.lines.some((l: string) => /not sent: T22/.test(l)));
  assert.match(supports(link.versionInfo).join(' '), /Timing only/);
  await link.close();
  const sim8 = createSim({ version: '8100', cars: [] });
  assert.equal(await link.open(sim8.asPort(5)), true);
  assert.equal(await link.send({ cmd: 'word', word: 7, address: 1, value: 1 }), false);
  assert.match(supports(link.versionInfo).join(' '), /ignores J words/);
  await link.close();
});

test('eight cars within 200 ms while J words wait: no crossing is lost', async () => {
  const sim = createSim({ version: '5339', cars: [] });
  const link = createLink();
  const crossings: number[] = [];
  link.on((e: { type: string; address: number }) => {
    if (e.type === 'crossing') crossings.push(e.address);
  });
  assert.equal(await link.open(sim.asPort(5)), true);
  await wait(50);
  for (let a = 1; a <= 8; a++) {
    void link.send({ cmd: 'word', word: 6, address: a - 1, value: a }, 'J6:' + a);
    sim.lap(a);
    await wait(20);
  }
  await until(() => crossings.length === 8);
  assert.deepEqual(crossings.sort(), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(sim.state.overwritten, 0);
  assert.equal(link.tracker.counts.ringFull, 0);
  await link.close();
});

test('a stalled Control Unit is a lost link (watchdog); the same port connects again', async () => {
  const sim = createSim({ version: '5339', cars: [] });
  const link = createLink({ watchdogMs: 300, replyMs: 100 });
  const port = sim.asPort(5);
  assert.equal(await link.open(port), true);
  await wait(50);
  sim.stall(800);
  assert.ok(await until(() => !link.connected, 1000), 'the watchdog fires');
  assert.equal(link.lost, true);
  assert.match(link.error, /No answer from the Control Unit/);
  assert.ok(link.counts.timeouts >= 1);
  assert.ok(link.lines.some((l: string) => /link lost/.test(l)));
  assert.equal(await link.send({ cmd: 'press', key: 1 }), false, 'nothing is sent while the link is lost');
  await wait(700);
  assert.equal(await link.open(port), true, 'back');
  assert.equal(link.lost, false);
  assert.equal(link.reconnects, 1);
  assert.ok(link.gap && link.gap.to > link.gap.from);
  await link.close();
});

test('no Control Unit on the port: the connection is refused with a reason', async () => {
  const sim = createSim({ version: '5339', cars: [] });
  const link = createLink({ versionMs: 100 });
  const port = sim.asPort(5);
  sim.start();
  sim.sleep();
  assert.equal(await link.open(port), false);
  assert.equal(link.connected, false);
  assert.match(link.error, /no Carrera Control Unit answered/);
});

test('the capture log: commands and changes, not every poll, in the saved-capture format', async () => {
  const sim = createSim({ version: '5339', cars: [] });
  const link = createLink();
  assert.equal(await link.open(sim.asPort(5), { name: 'COM9' }), true);
  await wait(100);
  await link.send({ cmd: 'press', key: 2 });
  sim.lap(3);
  await wait(100);
  const lines: string[] = link.lines;
  assert.ok(lines.some(l => /-- connected to Carrera Control Unit \/ COM9 at 19200 baud/.test(l)));
  assert.ok(
    lines.some(l => /->\s+5 B {2}22 54 32 32 24/.test(l)),
    'T22 as sent'
  );
  assert.ok(!lines.some(l => /->\s+3 B {2}22 3f 24/.test(l)), 'the polls are left out');
  assert.ok(
    lines.some(l => /<-/.test(l) && /\|\?3/.test(l)),
    'the timer record of car 3'
  );
  assert.ok(link.counts.quiet > 0, 'unchanged status replies are counted, not written');
  const text = H.capture({ device: 'Carrera Control Unit', when: new Date(), info: link.info, omitted: link.omitted }, lines);
  const r = H.inspectCapture(text);
  assert.ok(r.chunks > 2);
  await link.close();
  assert.ok(link.lines[link.lines.length - 1].includes('disconnected'));
});

// ---- the firmware study [FW] (firmware/hw8/docs/v339-logic.md) ----
test('C7: two key presses go 250 ms apart, so the second does not replace the first in the CU; START twice arms and counts', async () => {
  const sim = createSim({ version: '5339' });
  const link = createLink();
  assert.equal(await link.open(sim.asPort(5)), true);
  const t0 = Date.now();
  const a = link.send({ cmd: 'press', key: 2 }),
    b = link.send({ cmd: 'press', key: 2 });
  assert.deepEqual(await Promise.all([a, b]), [true, true]);
  assert.ok(Date.now() - t0 >= 240, 'the second key waited for its gap: ' + (Date.now() - t0) + ' ms');
  assert.ok(await until(() => sim.state.sm === 'count', 1500), 'armed, then counting: ' + sim.state.sm);
  await link.close();
});

test('EEPROM saves: a saving word is refused while the start lights are on; an answered one is a save event and the keys wait', async () => {
  const sim = createSim({ version: '5339' });
  const link = createLink();
  assert.equal(await link.open(sim.asPort(5)), true);
  const saves: unknown[] = [];
  link.on((e: { type: string }) => e.type === 'save' && saves.push(e));
  assert.equal(await link.send({ cmd: 'press', key: 2 }), true);
  assert.ok(await until(() => !!link.status && link.status.start === 1));
  assert.equal(await link.send({ cmd: 'program', setting: 'speed', address: 0, value: 5 }), false, 'armed: refused');
  assert.equal(link.counts.refused, 1);
  assert.ok(link.lines.some((l: string) => /would abort its start/.test(l)));
  assert.equal(sim.state.sm, 'armed', 'the start was not aborted');
  assert.equal(await link.send({ cmd: 'press', key: 1 }), true); // (ESC: back to idle)
  assert.ok(await until(() => !!link.status && link.status.start === 0));
  assert.equal(await link.send({ cmd: 'program', setting: 'speed', address: 0, value: 5 }), true);
  assert.equal(saves.length, 1);
  assert.ok(link.savingUntil > 0 && link.keyReadyAt >= link.savingUntil, 'keys wait for the save');
  assert.equal(sim.state.sm, 'save');
  // J 2 to car 5 does not make the CU save
  assert.equal(await link.send({ cmd: 'program', setting: 'tank', address: 4, value: 5 }), true);
  assert.equal(saves.length, 1);
  await link.close();
});

test('C24: a CU stuck in its update mode answers nothing: the link says so and names the tools', async () => {
  const sim = createSim({ version: '5339', bootloader: true });
  const link = createLink({ versionMs: 150 });
  assert.equal(await link.open(sim.asPort(5)), false);
  assert.equal(link.openFailure, 'silent');
  assert.match(link.error, /update mode/);
  assert.ok(sim.log.length === 0);
});
