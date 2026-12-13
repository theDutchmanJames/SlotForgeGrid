'use strict';
// npm run test:crash-recovery:electron [-- '{"K":5,"hours":0.5,"crashAtHour":0.25}']
// The crash and recovery check: the real app off-screen (offscreen.cjs: a temporary shared library, no automatic backups) in a temporary profile.
// It races a 16-car Endurance race with fuel stops and swaps at K times the speed (crash-recovery-electron.cts), kills the whole app at crashAtHour
// (a crash), starts it again in the same profile and checks, against fixed limits:
//   - Home offers the race, and Resume brings back exactly the last checkpoint (laps, best laps, swaps, pit stops, the incident ledger, race log
//     of every car);
//   - few laps are lost to the crash (what was driven after the last checkpoint): at most LOST_MAX a car;
//   - a checkpoint is written in at most CP_MAX_MS, and the race goes on, ends, and is saved with every lap; no error in the window.
// Exit code 0 when every check passes. The run folder is removed after a pass (kept after a failure: its path is printed).
const { spawn, execFileSync } = require('node:child_process'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const opt = { K: 5, hours: 0.5, cars: 16, crashAtHour: 0.25, ...JSON.parse(process.argv[2] || '{}') };
const LOST_MAX = 12, // laps a car (a checkpoint is made at least every 30 s of race time; a car laps in about 5 s, at K times the speed the gap is shorter)
  CP_MAX_MS = 3000; // (a short race: its checkpoints are small)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-crash-qa-'));
fs.mkdirSync(path.join(dir, 'local'), { recursive: true });
const say = (...a: unknown[]) => console.log('[crash-recovery]', new Date().toISOString().slice(11, 19), ...a);
const killTree = (pid: number) => {
  try {
    execFileSync('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore' });
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      /* gone already */
    }
  }
};
let child: import('node:child_process').ChildProcess | null = null;
process.on('SIGINT', () => {
  if (child?.pid) killTree(child.pid);
  process.exit(1);
});
function start(phase: string) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_OPTIONS: `--require "${path.join(__dirname, 'offscreen.cjs').split(path.sep).join('/')}"`,
    SF_QA_LOCALAPPDATA: path.join(dir, 'local'),
    SF_NO_AUTO_BACKUP: '1',
    SF_NO_UPDATE_CHECK: '1',
    SF_CRASH_QA: JSON.stringify({ ...opt, dir, phase })
  };
  delete env.SF_QA_REAL_LOCALAPPDATA;
  delete env.SF_QA_AUTO_BACKUP;
  const c = spawn(
    process.execPath,
    [path.join(ROOT, 'tools', 'node-ts.cts'), '--electron', path.join(__dirname, 'crash-recovery-electron.cts')],
    {
      cwd: ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );
  const out = fs.createWriteStream(path.join(dir, phase + '.log'));
  c.stdout!.on('data', (d: Buffer) => {
    out.write(d);
    String(d)
      .split('\n')
      .filter(l => l.includes('[crash-qa]'))
      .forEach(l => say(l.trim()));
  });
  c.stderr!.on('data', (d: Buffer) => out.write(d));
  say('started', phase, 'pid', c.pid);
  return c;
}
const read = (f: string) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  } catch {
    return null;
  }
};
(async () => {
  child = start('race');
  const crashFile = path.join(dir, 'crash-now');
  const exit1 = await new Promise(resolve => {
    const iv = setInterval(() => {
      if (fs.existsSync(crashFile)) {
        clearInterval(iv);
        say('crash: killing the app', child!.pid);
        killTree(child!.pid!);
      }
    }, 200);
    child!.on('exit', code => (clearInterval(iv), resolve(code)));
  });
  const fails: string[] = [];
  if (!fs.existsSync(crashFile)) fails.push('the race phase ended without reaching the crash (exit ' + exit1 + ')');
  else {
    await new Promise(r => setTimeout(r, 2000));
    child = start('recover');
    const exit2 = await new Promise(resolve => child!.on('exit', resolve));
    const resumed = read('result-resumed.json'),
      end = read('result-recover.json'),
      cpRace = read('cp-race.json');
    if (exit2 !== 0) fails.push('the recover phase failed (exit ' + exit2 + ')');
    if (!resumed?.card) fails.push('Home did not offer the race after the crash');
    if (!resumed?.exact)
      fails.push(
        'Resume did not bring back exactly the last checkpoint: ' + JSON.stringify({ before: resumed?.before, after: resumed?.after })
      );
    if (!(resumed?.after?.ledgers > 0)) fails.push('no car came back with its incident ledger (pit-lane passes on the virtual dongle)');
    const lost: number[] = resumed?.lapsLostVsPulse || [];
    if (!lost.length || Math.max(...lost) > LOST_MAX)
      fails.push(`too many laps lost to the crash: ${JSON.stringify(lost)} (at most ${LOST_MAX} a car)`);
    const cpMax = Math.max(cpRace?.maxMs ?? Infinity, end?.cp?.maxMs ?? Infinity);
    if (!(cpMax <= CP_MAX_MS)) fails.push(`a checkpoint took ${cpMax} ms to write (at most ${CP_MAX_MS})`);
    const e = end?.end,
      saved = Number((/Saved (\d+) laps/.exec(e?.saveMsg || '') || [])[1]);
    if (!e || e.sessions !== 1 || !(saved > 0) || e.laps !== saved)
      fails.push('the race was not saved with every lap: ' + JSON.stringify(e).slice(0, 400));
    if (e && e.resume) fails.push('the recovery checkpoint was not removed after the save');
    if (e && e.errors?.length) fails.push('errors in the window: ' + JSON.stringify(e.errors).slice(0, 400));
    say('checkpoints (race phase):', JSON.stringify(cpRace), ' (recover phase):', JSON.stringify(end?.cp));
    say('resumed:', JSON.stringify({ exact: resumed?.exact, lost }), ' saved:', saved, 'laps in', end?.saveMs, 'ms');
  }
  if (fails.length) {
    fails.forEach(f => say('FAIL', f));
    say('run folder kept:', dir);
    process.exit(1);
  }
  say('PASS');
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(0);
})();
