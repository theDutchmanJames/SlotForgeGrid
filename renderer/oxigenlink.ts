// The Slot.it oXigen dongle over Web Serial, without a page (..\Oxigen\oXigen_PC_Protocol.md; section numbers below are that document's).
// open(port): the port at 9600 8N1 with DTR on (section 2: without DTR the dongle neither reads nor writes), the version query (4.13 and later
// race; older firmware, oXigen 3, ACTIVENOT and no answer in 5 s are refused with a clear reason), the sync frame and then STOP, the real state
// (section 3). The read loop cuts the bytes into records (Framer), the trackers make events of them (CarTrackers), and on(cb) gets each one.
// setState() sends the race state when it changes (at most one frame per 50 ms), and the current frame is repeated every second (the keep-alive:
// section 4, TX cadence). STOP goes out before the port closes, when the window closes, and when the link fails (the dongle has no timeout: the
// cars keep the last state they were sent). Everything sent and received goes into a capture log (Hardware.line) that can be saved.
// bindRace(link, ctx, options) is the race: the laps of the controllers go to their cars, and the race state goes to the dongle (section 8).
// Works with OxigenSim.asPort() as the port, so it is tested in Node.
const OxigenLinkLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const P: typeof OxigenProtocolLib = typeof module !== 'undefined' ? require!('./oxigenprotocol.js') : root.OxigenProtocol;
  const H: typeof HardwareLib = typeof module !== 'undefined' ? require!('./hardware.js') : root.Hardware;
  const CC: typeof CarControlLib = typeof module !== 'undefined' ? require!('./carcontrol.js') : root.CarControl;
  const OR: typeof OxigenRulesLib = typeof module !== 'undefined' ? require!('./oxigenrules.js') : root.OxigenRules;
  const DS: typeof DeviceStatsLib = typeof module !== 'undefined' ? require!('./devicestats.js') : root.DeviceStats; // (O11/O12: the trigger)
  const KEEPALIVE_MS = 1000,
    MIN_GAP_MS = 50,
    VERSION_TIMEOUT_MS = 5000,
    KEPT = 20000, // capture lines kept (the oldest go first, counted as omitted)
    MIN_VERSION = 413, // 4.13
    CAR_REPEAT = 2,
    RESEND_MS = 2000; // (review) one car's limits again every 2 s, round robin (OPP §4: every few seconds, as self-healing) // (SlotForge Grid, car control) a car command goes out in this many frames: the dongle does not confirm it [?]
  // section 2: the baud rate is nominal (a virtual COM port); 8N1
  const SERIAL = { baudRate: 9600, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' };
  const MID_RACE: (SF.OxigenRaceState | null)[] = ['run', 'pause', 'flag', 'flag-nolane']; // (a race is on: a lost link must not zero the dongle)
  const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  /** the options as they are used: anything missing or wrong is the default */
  function options(o: SF.OxigenOptions | null | undefined): Required<SF.OxigenOptions> {
    o = o || {};
    const speed = (v: unknown, d: number) =>
      Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 255 && v !== null && v !== '' ? Number(v) : d;
    return {
      maxSpeed: speed(o.maxSpeed, 255),
      pauseLaps: o.pauseLaps === 'count' ? 'count' : 'drop',
      idle: o.idle === 'free' ? 'free' : 'stop',
      lapTime: o.lapTime === 'timer' ? 'timer' : 'field',
      rfPower:
        Number.isInteger(Number(o.rfPower)) && Number(o.rfPower) >= 0 && Number(o.rfPower) <= 3 && o.rfPower !== null
          ? Number(o.rfPower)
          : 3
    };
  }

  /** why a dongle cannot race ('' when it can): its version reply, ACTIVENOT, or nothing (section 3; version matrix in section 7) */
  function refusal(v: { major: number; minor: number; text: string } | null, activenot = false) {
    if (activenot) return 'The dongle is not activated (it answered ACTIVENOT). Activate it with the Slot.it software, then connect again.';
    if (!v)
      return 'The dongle did not answer the version question within 5 seconds. Check that this port is the oXigen dongle, unplug it and plug it in again, then connect again.';
    if (v.major < 4)
      return `The dongle has firmware ${v.text}, which is oXigen 3. Grid races with oXigen 4: dongle firmware 4.13 or later.`;
    if (v.major * 100 + v.minor < MIN_VERSION)
      return `The dongle has firmware ${v.text}, which is too old. Update it to 4.13 or later with the Slot.it software, then connect again.`;
    return '';
  }

  // a frame read back, for the capture log: "stop pit:none max 0"
  const txNote = (bytes: Uint8Array) => {
    const d = P.decodeTx(bytes);
    if (d.kind === 'version-query') return 'version query';
    if (d.kind !== 'state') return d.kind;
    return `${d.sync ? 'sync ' : ''}${d.race}${d.pit !== 'entry' ? ' pit:' + d.pit : ''} max ${d.maxSpeed}`;
  };
  const same = (a: Uint8Array | null, b: Uint8Array) => !!a && a.length === b.length && a.every((x, i) => x === b[i]);

  function createLink(o: { now?: () => number; keepAliveMs?: number; minGapMs?: number; versionTimeoutMs?: number } = {}) {
    const now = o.now || clock,
      keepMs = o.keepAliveMs ?? KEEPALIVE_MS,
      gapMs = o.minGapMs ?? MIN_GAP_MS,
      versionMs = o.versionTimeoutMs ?? VERSION_TIMEOUT_MS;
    const events = new Set<(e: SF.OxigenEvent) => void>(),
      statuses = new Set<(connected: boolean) => void>();
    let port: any = null, // any: a Web Serial port (not in the DOM types yet) or OxigenSim.asPort()
      reader: any = null, // any: the port's ReadableStreamDefaultReader
      writer: any = null, // any: the port's WritableStreamDefaultWriter
      loop: Promise<void> | null = null,
      writes: Promise<void> = Promise.resolve(),
      gen = 0,
      closing = false,
      framer = new P.Framer(),
      trackers = new P.CarTrackers(),
      lastSent: Uint8Array | null = null,
      lastSentAt = -Infinity,
      lastRace: SF.OxigenRaceState | null = null, // (review) the race state of the last frame sent
      // (performance review) the link was lost, not closed: the next open() is a reconnect. The trackers are kept (the laps driven in the gap
      // arrive as one step, held or left out by the race as in a pause, never silently taken as the new baseline), and when a race was on
      // (midRace) it reopens in PAUSE, not STOP: Start after Stop would zero the dongle's laps mid-race. PAUSE stops the cars as STOP does
      reconnect = false,
      midRace = false,
      flushTimer: ReturnType<typeof setTimeout> | null = null,
      keepTimer: ReturnType<typeof setInterval> | null = null,
      versionWait: ((v: { major: number; minor: number; text: string } | 'activenot' | null) => void) | null = null,
      lastPort: any = null, // any: the port of the last open() (R2: a restart opens it again)
      lastOpen: { name?: string; virtual?: boolean; idle?: 'stop' | 'free'; lapTime?: 'timer' | 'field' } = {};
    const info = new Map<number, { lastLapMs: number | null; resets: number }>();
    const link = {
      connected: false,
      synced: false,
      opening: false,
      virtual: false,
      version: null as { major: number; minor: number; text: string } | null,
      /** the last thing that went wrong, in plain words ('' when nothing did) */
      error: '',
      /** a warning that does not stop the link (records with a CRC byte) */
      warning: '',
      portInfo: null as SF.HwPortInfo | null,
      /** the race state the link sends (the keep-alive repeats it) */
      tx: { race: 'stop' } as SF.OxigenTxState,
      lines: [] as string[],
      omitted: 0,
      t0: now(),
      bytesIn: 0,
      framesOut: 0,
      records: 0,
      lapTime: 'field' as 'timer' | 'field',
      /** (R3) the radio power of the controllers (command 4, global, 0-3): sent again after every connect */
      rf: 3,
      on(cb: (e: SF.OxigenEvent) => void) {
        events.add(cb);
        return () => {
          events.delete(cb);
        };
      },
      onStatus(cb: (connected: boolean) => void) {
        statuses.add(cb);
        return () => {
          statuses.delete(cb);
        };
      },
      note(text: string) {
        push(`${((now() - link.t0) / 1000).toFixed(3).padStart(9)}  NOTE  ${String(text).replace(/[\r\n]+/g, ' ')}`);
      },
      open,
      close,
      setState,
      carCommand,
      globalCommand,
      slotsOf,
      slotFree,
      speedWaits: () => cmds.some(c => c.code === 'maxSpeed' && c.left >= CAR_REPEAT),
      restart,
      reboot,
      emergencyStop,
      cars,
      captureText,
      clearLog() {
        link.omitted += link.lines.length;
        link.lines = [];
      },
      framerStats: () => framer.stats
    };
    const notifyStatus = () => {
      for (const f of [...statuses])
        try {
          f(link.connected);
        } catch (x) {
          /* a listener that fails does not stop the link */
        }
    };
    const emit = (e: SF.OxigenEvent) => {
      for (const f of [...events])
        try {
          f(e);
        } catch (x) {
          link.note('a listener failed: ' + (x as Error).message);
        }
    };
    function push(text: string) {
      link.lines.push(text);
      if (link.lines.length > KEPT) link.omitted += link.lines.splice(0, 2000).length;
    }
    const sys = (text: string) => push('          -- ' + text + ' --');

    // ---- writing: one frame at a time, in order ----
    function write(bytes: Uint8Array) {
      const w = writer,
        g = gen;
      push(H.line(now() - link.t0, '->', bytes, txNote(bytes)));
      link.framesOut++;
      writes = writes
        .then(() => (w && g === gen ? w.write(bytes) : undefined))
        .catch((x: Error) => {
          if (g === gen) push(`${((now() - link.t0) / 1000).toFixed(3).padStart(9)}  ERROR  could not write: ${x.message}`);
        });
      return writes;
    }
    const stopFrame = () => P.encodeTx({ race: 'stop', pit: link.tx.pit });
    // (SlotForge Grid, car control) the car commands waiting: a frame carries one, beside the race state (section 4)
    // (review QA2) each with its priority: 2 a hold (top speed 0: a held stop, a retired car, a Time Token car without time), 1 a limit that
    // goes down (top speed, brake, pit-lane speed), 0 the rest. A command goes after those of its priority and before the lower ones, so a
    // hold reaches the dongle in the next frame even when every car's limits changed at once (a weather step at 20 cars: about 2 s of frames)
    const cmds: { id: number; code: SF.OxigenCommandName; value: number; left: number; pri: number }[] = [];
    const lastValue = new Map<string, number>(); // (id:code -> the value last asked for: whether a new one lowers it)
    const LOWERS: SF.OxigenCommandName[] = ['maxSpeed', 'brake', 'pitSpeed'];
    const queue = (c: (typeof cmds)[number]) => {
      const at = cmds.findIndex(x => x.pri < c.pri);
      if (at < 0) cmds.push(c);
      else cmds.splice(at, 0, c);
    };
    // the current state, now (the pause between frames is kept by setState); with the next car command, if one waits
    function flush() {
      if (flushTimer !== null) clearTimeout(flushTimer);
      flushTimer = null;
      if (!link.synced) return;
      // (review, OPP §4) Start after Stop clears the dongle's command queues: the frame that starts carries no car command, which would be lost
      const startAfterStop = lastRace === 'stop' && link.tx.race === 'run',
        one = startAfterStop ? null : cmds[0] || null,
        all = startAfterStop ? null : gcmds[0] || null;
      if (startAfterStop) slotsClear(); // (the dongle empties every car's queue: OPP §4)
      let bytes: Uint8Array;
      try {
        bytes = P.encodeTx(
          one || all
            ? {
                ...link.tx,
                global: all ? { code: all.code, value: all.value } : null,
                individual: one ? { id: one.id, code: one.code, value: one.value } : null
              }
            : link.tx
        );
      } catch (x) {
        link.note((one || all ? 'a command that cannot be sent: ' : 'a state that cannot be sent: ') + (x as Error).message);
        if (!one && !all) return;
        if (one) cmds.shift();
        if (all) gcmds.shift();
        if (cmds.length || gcmds.length) flushTimer = setTimeout(flush, gapMs);
        return;
      }
      lastSent = bytes;
      lastSentAt = now();
      trackers.setRaceState(link.tx.race); // (Start after Stop zeroes the dongle: the trackers restart with it)
      lastRace = link.tx.race;
      write(bytes);
      if (one) slotTake(one.id, one.code);
      if (all) slotTake(0, all.code);
      if (!one && !all && (cmds.length || gcmds.length)) flushTimer = setTimeout(flush, gapMs); // (the commands that wait follow the start frame)
      if (one || all) {
        if (one) {
          cmds.shift();
          if (--one.left > 0) queue(one);
        }
        if (all) {
          gcmds.shift();
          if (--all.left > 0) gcmds.push(all);
        }
        if (cmds.length || gcmds.length) flushTimer = setTimeout(flush, gapMs);
        else if (!same(lastSent, P.encodeTx(link.tx))) flushTimer = setTimeout(flush, gapMs); // (the plain state follows the last command)
      }
    }
    /** (SlotForge Grid) a command for one car (its controller ID 1–39): its top speed, brake, pit speed …; a newer one for the same car and
     * command replaces one that waits. Sent in the next frames, CAR_REPEAT times. False: not connected (nothing is kept). */
    function carCommand(id: number, code: SF.OxigenCommandName, value: number) {
      if (!link.synced) return false;
      if (!slotFree(id, code)) {
        link.note(`car ${id}: no free command slot for ${code} (the dongle keeps five per car until Start after Stop)`);
        return false;
      }
      const key = id + ':' + code,
        was = lastValue.get(key) ?? 255,
        pri = code === 'maxSpeed' && value === 0 ? 2 : LOWERS.includes(code) && value < was ? 1 : 0,
        c = { id, code, value, left: CAR_REPEAT, pri },
        i = cmds.findIndex(x => x.id === id && x.code === code);
      lastValue.set(key, value);
      // (a newer value of a command that waits keeps its place in the queue, so a value that changes often is not sent ever later; it only
      // moves forward when it became more urgent)
      if (i >= 0 && cmds[i].pri >= pri) cmds[i] = { ...c, pri: cmds[i].pri };
      else {
        if (i >= 0) cmds.splice(i, 1);
        queue(c);
      }
      if (flushTimer === null) {
        const wait = lastSentAt + gapMs - now();
        if (wait <= 0) flush();
        else flushTimer = setTimeout(flush, wait);
      }
      return true;
    }
    // ---- (SlotForge Grid, oXigen speed effects) the dongle's five command slots per car (OPP §4, I:F only; hardware test T22) ----
    // The dongle repeats every command forever and keeps at most five distinct codes per car; a sixth is dropped without a word, and only Start
    // after Stop empties the queues. A global code takes a slot in every car. So the link counts the codes each car holds (sent or waiting), says
    // no to a sixth, and keeps the last slot of a car for its top speed (command 2): the one that stops a retired car, a held Service Stop and a car
    // whose time is up. The race rules' commands (pit-lane speed, forced lane and minimum speed, radio power) count like the rest.
    // gcmds: global commands that wait (a frame carries one beside a car command).
    const SLOTS = 5;
    const gcmds: { code: SF.OxigenCommandName; value: number; left: number }[] = [];
    const slotCodes = new Map<number, Set<number>>(),
      globalCodes = new Set<number>();
    function slotsClear() {
      slotCodes.clear();
      globalCodes.clear();
    }
    function slotTake(id: number, code: SF.OxigenCommandName) {
      const n = P.COMMANDS[code];
      if (!id) globalCodes.add(n);
      else {
        const s = slotCodes.get(id) || new Set<number>();
        s.add(n);
        slotCodes.set(id, s);
      }
    }
    /** the codes the dongle holds (or will hold) for controller id: its own, the global ones, and those waiting to go */
    function slotsOf(id: number): number[] {
      const s = new Set<number>([...(slotCodes.get(id) || []), ...globalCodes]);
      for (const c of cmds) if (c.id === id) s.add(P.COMMANDS[c.code]);
      for (const g of gcmds) s.add(P.COMMANDS[g.code]);
      return [...s].sort((a, b) => a - b);
    }
    const fits = (held: number[], n: number) =>
      held.includes(n) ||
      (held.length < SLOTS && !(n !== P.COMMANDS.maxSpeed && !held.includes(P.COMMANDS.maxSpeed) && held.length >= SLOTS - 1));
    /** does one more command of this code fit car id's queue (with the last slot kept for the top speed)? */
    function slotFree(id: number, code: SF.OxigenCommandName) {
      return fits(slotsOf(id), P.COMMANDS[code]);
    }
    /** (SlotForge Grid) a command for every car: the pit-lane speed (1, race rules O5), a minimum speed with a forced lane (3, the bring-in O16),
     * the radio power (4, 0-3, R3), the brake (5, speed effects O13). A v4 frame carries one beside a car command (OPP §4, bytes 3-4). A newer one
     * of the same code replaces one that waits; sent CAR_REPEAT times. False: not connected, or a car it would reach has no slot for it (nothing
     * is sent: a car that missed it would differ from the rest) */
    function globalCommand(code: SF.OxigenCommandName, value: number) {
      if (code === 'rfPower') link.rf = Math.max(0, Math.min(3, Math.round(Number(value)) || 0)); // (R3: kept for the next connect)
      if (!link.synced) return false;
      const ids = new Set<number>([...trackers.cars.keys(), ...slotCodes.keys()]);
      for (const id of ids)
        if (!slotFree(id, code)) {
          link.note(`no free command slot on car ${id} for a global ${code} (the dongle keeps five per car until Start after Stop)`);
          return false;
        }
      const c = { code, value, left: CAR_REPEAT },
        i = gcmds.findIndex(x => x.code === code);
      if (i >= 0) gcmds[i] = c;
      else gcmds.push(c);
      if (flushTimer === null) {
        const wait = lastSentAt + gapMs - now();
        if (wait <= 0) flush();
        else flushTimer = setTimeout(flush, wait);
      }
      return true;
    }
    /** the race state to send, merged into the current one; true when a new frame goes (or will go) out */
    function setState(next: Partial<SF.OxigenTxState>) {
      link.tx = { ...link.tx, ...next };
      let bytes: Uint8Array;
      try {
        bytes = P.encodeTx(link.tx);
      } catch (x) {
        link.note('a state that cannot be sent: ' + (x as Error).message);
        return false;
      }
      if (!link.synced) return false;
      if (same(lastSent, bytes) && flushTimer === null) return false;
      const wait = lastSentAt + gapMs - now();
      if (wait <= 0) flush();
      else if (flushTimer === null) flushTimer = setTimeout(flush, wait);
      return true;
    }
    // every second: the current frame again, and the controllers that went quiet
    function keepAlive() {
      if (!link.connected || !link.synced) return;
      if (lastSent && flushTimer === null) {
        lastSentAt = now();
        write(lastSent);
      }
      for (const e of trackers.tick(now())) handle(e);
    }

    // ---- reading ----
    function handle(e: SF.OxigenEvent) {
      const c = info.get(e.id) || { lastLapMs: null, resets: 0 };
      info.set(e.id, c);
      if (e.type === 'lap') c.lastLapMs = e.lapMs ?? null;
      if (e.type === 'reset') c.resets++;
      if (e.type === 'lap')
        link.note(
          `car ${e.id} lap ${e.laps}${e.step && e.step > 1 ? ` (+${e.step}, ${e.missed} without a record)` : ''}${e.lapMs ? ' ' + (e.lapMs / 1000).toFixed(3) + ' s' : ''}${e.resetLap ? ' (controller reset: no lap time)' : ''}${e.shortLaps ? ' (includes short laps)' : ''}${e.raceState && e.raceState !== 'run' ? ' in ' + e.raceState : ''}`
        );
      else if (e.type !== 'on-track')
        link.note(`car ${e.id} ${e.type}${e.value !== undefined ? ' ' + e.value : ''}${e.reason ? ' (' + e.reason + ')' : ''}`);
      emit(e);
    }
    function receive(bytes: Uint8Array) {
      const at = now();
      link.bytesIn += bytes.length;
      for (let i = 0; i < bytes.length; i += 64) push(H.line(at - link.t0, '<-', bytes.slice(i, i + 64)));
      for (const it of framer.push(bytes)) {
        if (it.kind === 'version') {
          if (versionWait) versionWait({ major: it.major, minor: it.minor, text: it.text });
        } else if (it.kind === 'activenot') {
          if (versionWait) versionWait('activenot');
          else link.note('the dongle answered ACTIVENOT: it is not activated');
        } else if (it.kind === 'crc-suspected') {
          link.warning =
            'The records carry a check byte, as on dongle firmware 4.01 and 4.10a. Update the dongle to 4.13 or later with the Slot.it software.';
          link.note(link.warning);
          notifyStatus();
        } else if (it.kind === 'record') {
          link.records++;
          const r = P.decodeRecord(it.bytes);
          if (r) for (const e of trackers.push(r, at)) handle(e);
        }
      }
    }
    async function readLoop(p: any, g: number) {
      // any: the Web Serial port
      try {
        while (g === gen && p.readable) {
          const stream = p.readable;
          reader = stream.getReader();
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              if (g === gen && value && value.length) receive(value);
            }
          } catch (x) {
            if (g === gen) push(`${((now() - link.t0) / 1000).toFixed(3).padStart(9)}  ERROR  ${(x as Error).message}`);
          } finally {
            try {
              reader.releaseLock();
            } catch (_) {
              /* already released */
            }
            reader = null;
          }
          if (p.readable === stream) break; // (a new stream after a non-fatal error: read on)
        }
      } catch (x) {
        if (g === gen) push(`${((now() - link.t0) / 1000).toFixed(3).padStart(9)}  ERROR  read failed: ${(x as Error).message}`);
      }
      if (g === gen && !closing) await lost('The connection to the dongle was lost.');
    }
    // the dongle went away (a cable, a hub, a dongle unplugged): STOP if it can still be sent, the port closed, the listeners told
    async function lost(why: string) {
      const was = link.connected || link.opening;
      const p = port;
      gen++;
      stopTimers();
      if (link.synced) {
        reconnect = true;
        midRace = MID_RACE.includes(lastRace);
      }
      if (writer && link.synced) {
        try {
          // (mid-race PAUSE: the cars stop, and the race can go on after the reconnect without zeroing the dongle)
          const halt = midRace ? P.encodeTx({ race: 'pause', pit: link.tx.pit }) : stopFrame();
          await Promise.race([writer.write(halt), new Promise(r => setTimeout(r, 200))]);
        } catch (_) {
          /* gone */
        }
      }
      link.connected = false;
      link.synced = false;
      link.opening = false;
      if (versionWait) versionWait(null);
      releaseWriter();
      try {
        if (p) await p.close();
      } catch (_) {
        /* gone */
      }
      port = null;
      link.error = why;
      sys('link lost: ' + why);
      if (was) notifyStatus();
    }
    function stopTimers() {
      if (flushTimer !== null) clearTimeout(flushTimer);
      if (keepTimer !== null) clearInterval(keepTimer);
      flushTimer = null;
      keepTimer = null;
    }
    function releaseWriter() {
      try {
        if (writer) writer.releaseLock();
      } catch (_) {
        /* already released */
      }
      writer = null;
    }

    // ---- connecting ----
    function askVersion(): Promise<{ major: number; minor: number; text: string } | 'activenot' | null> {
      return new Promise(res => {
        const t = setTimeout(() => done(null), versionMs);
        const done = (v: { major: number; minor: number; text: string } | 'activenot' | null) => {
          clearTimeout(t);
          versionWait = null;
          res(v);
        };
        versionWait = done;
        framer.expectVersion();
        write(P.versionQuery());
      });
    }
    /** open the dongle on this port and make it ready to race -> connected? (link.error says why not) */
    async function open(p: any, o: { name?: string; virtual?: boolean; idle?: 'stop' | 'free'; lapTime?: 'timer' | 'field' } = {}) {
      // any: a Web Serial port or OxigenSim.asPort()
      if (!p || link.connected || link.opening || closing) return false;
      lastPort = p;
      lastOpen = o;
      link.opening = true;
      link.error = '';
      link.warning = '';
      link.version = null;
      link.virtual = !!(o.virtual || p.virtual);
      const pi = p.getInfo ? p.getInfo() : {};
      link.portInfo = { ...pi, ...(o.name ? { portName: o.name } : {}) };
      link.lapTime = o.lapTime === 'timer' ? 'timer' : 'field';
      framer = new P.Framer();
      const again = reconnect && trackers.opts.lapTime === link.lapTime,
        resume = again && midRace; // (kept until a connection is made: a reopen that fails is tried again as a reconnect)
      if (!again) {
        trackers = new P.CarTrackers({ lapTime: link.lapTime });
        info.clear();
      } else sys('reconnected: the lap counts go on from before the link was lost');
      lastSent = null;
      lastSentAt = -Infinity;
      lastRace = null;
      cmds.length = 0; // (a new connection: what the binding wants is sent again)
      lastValue.clear();
      gcmds.length = 0;
      if (!resume) slotsClear(); // (a fresh connection: the race starts with Start after Stop, which empties the queues; a reconnect in a race keeps them)
      link.bytesIn = 0;
      link.framesOut = 0;
      link.records = 0;
      link.t0 = now();
      const g = ++gen;
      try {
        await p.open(SERIAL);
      } catch (x) {
        link.opening = false;
        link.error =
          'Could not open the port: ' +
          (x as Error).message +
          ' (is another program using it? Close the Slot.it software, PC Lap Counter and other race programs first.)';
        sys(link.error);
        return false;
      }
      port = p;
      sys(`connected to ${H.describe('serial', link.portInfo)} at 9600 baud, 8 data bits, parity none, 1 stop bit, DTR on`);
      try {
        await p.setSignals({ dataTerminalReady: true });
      } catch (x) {
        link.note('could not set DTR: ' + (x as Error).message);
      }
      try {
        writer = p.writable.getWriter();
      } catch (x) {
        link.opening = false;
        link.error = 'Could not write to the port: ' + (x as Error).message;
        await shut(p);
        return false;
      }
      loop = readLoop(p, g);
      const v = await askVersion();
      if (g !== gen) {
        // (closed or lost meanwhile)
        link.opening = false;
        if (!link.error) link.error = 'The connection closed before the dongle answered.';
        return false;
      }
      const why = refusal(v === 'activenot' ? null : v, v === 'activenot');
      if (why) {
        link.opening = false;
        link.error = why;
        sys('refused: ' + why);
        await shut(p);
        return false;
      }
      link.version = v as { major: number; minor: number; text: string };
      sys('dongle firmware ' + link.version.text);
      // section 3: the sync frame starts the data flow; then the real state
      write(P.syncFrame());
      link.synced = true;
      link.tx = { race: resume ? 'pause' : o.idle === 'free' ? 'free' : 'stop', pit: link.tx.pit, maxSpeed: link.tx.maxSpeed };
      lastSentAt = -Infinity;
      flush();
      if (link.rf !== 3) globalCommand('rfPower', link.rf); // (R3: the radio power chosen for a shared room)
      await writes; // (the dongle has its state when open() is done)
      if (g !== gen) {
        link.opening = false;
        return false;
      }
      link.opening = false;
      link.connected = true;
      reconnect = false;
      midRace = false;
      if (keepMs > 0) keepTimer = setInterval(keepAlive, keepMs);
      notifyStatus();
      return true;
    }
    // the port closed after a refused or failed connect
    async function shut(p: any) {
      // any: the Web Serial port
      gen++;
      stopTimers();
      try {
        if (reader) await reader.cancel();
      } catch (_) {
        /* closed */
      }
      if (loop) await loop.catch(() => {});
      loop = null;
      await writes.catch(() => {});
      releaseWriter();
      try {
        await p.close();
      } catch (_) {
        /* closed */
      }
      port = null;
      link.synced = false;
    }
    /** STOP to the dongle, then the port closed (the dongle has no timeout: without STOP the cars keep driving). halt 'pause': PAUSE instead
     * (a restart mid-race: the next Run must not be a Start after Stop, which zeroes the dongle's laps) */
    async function close(how: { halt?: 'stop' | 'pause' } = {}) {
      reconnect = false; // (the person disconnects: the next open starts afresh)
      midRace = false;
      if (!port || closing) return;
      const p = port,
        was = link.connected;
      closing = true;
      try {
        if (link.synced) {
          if (flushTimer !== null) clearTimeout(flushTimer);
          flushTimer = null;
          await write(how.halt === 'pause' ? P.encodeTx({ race: 'pause', pit: link.tx.pit }) : stopFrame());
          sys(how.halt === 'pause' ? 'PAUSE sent before closing (a restart)' : 'STOP sent before closing');
        }
        link.connected = false;
        link.opening = false;
        await shut(p);
        sys('disconnected');
      } finally {
        closing = false;
      }
      if (was) notifyStatus();
    }
    /** (R2, option A) restart the dongle with the documented start-up: PAUSE (mid-race) or STOP, the port closed and opened again, DTR,
     * the version query, the sync, the race state; the binding sends every limit again (onStatus). The lap totals go on (a reconnect: the
     * trackers are kept). reboot() (option B) adds the dongle's own reset first. */
    async function restart() {
      const p = port || lastPort,
        o = lastOpen;
      if (!p || link.opening || closing) return false;
      const mid = link.synced && MID_RACE.includes(lastRace);
      sys('restart (the documented start-up again)');
      if (port) await close({ halt: mid ? 'pause' : 'stop' });
      reconnect = true; // (the trackers are kept: the totals are not taken as new laps)
      midRace = mid;
      return open(p, o);
    }
    /** (R2, option B) the dongle's own reset, as ChronO2's Reboot Dongle: PAUSE (mid-race) or STOP, then DONGLERST (the reset token of the
     * O204b firmware, OPP §4; the update and licence tokens are never sent), the port closed, a pause while the dongle starts again, then
     * the documented start-up (restart). Race-night test O18 captures what ChronO2 sends, O24 what survives the reset. */
    async function reboot(waitMs = 1500) {
      const p = port || lastPort,
        o = lastOpen;
      if (!p || !link.synced || link.opening || closing) return false;
      const mid = MID_RACE.includes(lastRace);
      if (flushTimer !== null) clearTimeout(flushTimer);
      flushTimer = null;
      await write(mid ? P.encodeTx({ race: 'pause', pit: link.tx.pit }) : stopFrame());
      const rst = Uint8Array.from(Array.from('DONGLERST', c => c.charCodeAt(0)));
      await write(rst);
      slotsClear(); // (the reset empties every car's command queue: the five slots are free again)
      sys('dongle reset sent (Restart radio)');
      await shut(p);
      link.connected = false;
      notifyStatus();
      await new Promise(r => setTimeout(r, waitMs));
      reconnect = true;
      midRace = mid;
      return open(p, o);
    }
    /** the window closes: STOP at once, without waiting (beforeunload) */
    function emergencyStop() {
      if (!writer || !link.synced) return false;
      try {
        const bytes = stopFrame();
        push(H.line(now() - link.t0, '->', bytes, 'stop (the window closes)'));
        lastSent = bytes; // (the keep-alive repeats the STOP; a new state still goes out)
        writer.write(bytes).catch(() => {});
        return true;
      } catch (_) {
        return false;
      }
    }

    /** every car the dongle has reported, by controller ID */
    function cars(): SF.OxigenCarRow[] {
      return [...trackers.cars.values()]
        .map(t => {
          const s = t.status(),
            c = info.get(s.id);
          return {
            id: s.id,
            online: !s.offline && s.lastSeenAt !== null,
            laps: s.laps,
            inPit: s.inPit,
            onTrack: s.onTrack,
            batteryLow: s.batteryLow,
            firmware: s.fwController ? s.fwController.text : s.firmware ? s.firmware.text : '',
            fwController: s.fwController ? s.fwController.text : '',
            fwCar: s.fwCar ? s.fwCar.text : '',
            reset: !!s.reset,
            lastSeenAt: s.lastSeenAt,
            lastLapMs: c ? c.lastLapMs : null,
            glitches: s.glitches,
            resets: c ? c.resets : 0,
            power: s.power // (O11: the trigger of its last record)
          };
        })
        .sort((a, b) => a.id - b.id);
    }
    /** the capture log as a file (Hardware.capture) */
    function captureText(o: { version?: string; when?: Date } = {}) {
      return H.capture(
        {
          version: o.version,
          when: o.when || new Date(),
          device: 'Slot.it oXigen dongle' + (link.version ? ' ' + link.version.text : ''),
          info: link.portInfo,
          omitted: link.omitted
        },
        link.lines
      );
    }
    return link;
  }

  // ---- the race (section 8) ----
  const RACING = ['countdown', 'running', 'paused'];
  /** the race state for the dongle: phase and flag of the race, the track power it asks for, and whether this race has started yet */
  function stateFor(phase: string, flag: string, power: boolean, raced: boolean): SF.OxigenRaceState {
    let s: SF.OxigenRaceState;
    if (phase === 'running') s = flag === 'red' ? 'pause' : flag === 'yellow' ? 'flag' : 'run';
    else if (phase === 'paused') s = 'pause';
    // the countdown: STOP before the start (Start after Stop zeroes the dongle's laps and timer: only at the real start), a pause before a restart
    else if (phase === 'countdown') s = raced ? 'pause' : 'stop';
    else s = 'stop'; // ready, between heats, finished, review
    if (!power && (s === 'run' || s === 'flag')) s = 'pause'; // (the track power off: the cars stop where they are)
    return s;
  }
  /**
   * The race and the dongle (SF.DeviceBinding). A controller's lap goes to the car paired with its ID (ctx.addressIndex), else to the car on
   * slot ID - 1 (controller 1 = Car 1, the default pairing) when that car has no address of its own. A controller that is in no car of the race
   * and drives a lap or is switched on joins it (ctx.joinCar, join below; not the ghost's), timed from its first crossing. Laps that arrive while the race is paused are held; on resume they are added
   * (pauseLaps 'count') or left out with a counter on the race screen (the default). Laps without a record of their own (the total jumped) are
   * credited, marked invalid, and said. The race state goes to the dongle on every sync().
   */
  function bindRace(
    link: SF.OxigenRaceLink,
    ctx: SF.DeviceRaceContext,
    getOptions: () => SF.OxigenOptions | null | undefined = () => null,
    bo: { resendMs?: number; rulesMs?: number; now?: () => number } = {}
  ) {
    const opts = () => options(getOptions());
    let power = true,
      raced = false,
      stopped = false,
      paceOn = false;
    const held: { i: number; id: number; laps: number; measuredMs: number | null; at: number }[] = [];
    const counts: SF.OxigenRaceCounts = { held: 0, dropped: 0, added: 0, missed: 0 };
    const unpaired = new Set<number>(),
      lowBattery = new Set<number>(),
      standing = new Set<number>(); // (race systems: the cars that stand still in the pit lane, standstill())
    // (phase 7) the ghost car: a controller whose car drives at the minimum speed the race sets (ctx.ghost); it is never a car of the race
    const ghost = ctx.ghost && ctx.ghost.drive === 'oxigen' ? ctx.ghost : null;
    let ghostSent: number | null = null,
      ghostTop = 255;
    // (pairing.ts) a car that has an address of its own (it was paired) never takes the laps of the controller with its slot's default ID
    const indexOf = (id: number) => {
      if (ghost && id === ghost.address) return -1;
      const i = ctx.addressIndex(id);
      if (i >= 0) return i;
      const j = ctx.slotIndex(id - 1),
        c = j >= 0 ? carOf(j) : null;
      return j >= 0 && !(c && Number.isInteger(c.address)) ? j : -1;
    };
    const eng = () => {
      try {
        return ctx.eng();
      } catch (_) {
        return null;
      }
    };
    const carOf = (i: number) => {
      const e = eng();
      return e && e.cars ? e.cars[i] : null;
    };
    const say = (text: string) => {
      try {
        ctx.notice('oXigen: ' + text);
      } catch (_) {
        /* the screen is gone */
      }
    };
    // n laps for car i at host time at; the last one with the dongle's lap time (if known), the others share what is left and are marked invalid
    function credit(i: number, e: SF.OxigenEvent, n: number, lastMs: number | null, own = false) {
      if (n <= 1) {
        // (O10) the lap's mean trigger (b7), for a fuel use that follows the real throttle (engine.ts cfg.fuelThrottle); (race systems) a lap with
        // records of its own brings them too, for the incident ledger's trigger per lap
        const thr = typeof e.meanPower === 'number' ? { throttle: Math.max(0, Math.min(1, e.meanPower / 127)) } : {},
          o = {
            ...(lastMs && lastMs > 0 ? { measuredMs: lastMs } : {}),
            ...thr,
            ...(own && Array.isArray(e.powers) && e.powers.length ? { powers: e.powers.slice() } : {})
          };
        ctx.crossCar(i, e.atMs, false, Object.keys(o).length ? o : undefined);
        return 1;
      }
      const c = carOf(i),
        before = c ? c.laps.length : 0,
        span = c && c.started && Number.isFinite(c.last) ? e.atMs - c.last : 0,
        known = lastMs && lastMs > 0 && span > lastMs ? lastMs : 0,
        share = span > 0 ? (span - known) / (known ? n - 1 : n) : 0;
      const marks: number[] = [];
      for (let k = 0; k < n; k++) {
        const last = k === n - 1 && known > 0,
          b = c ? c.laps.length : 0;
        ctx.crossCar(i, e.atMs, false, last ? { measuredMs: known } : share > 0 ? { measuredMs: share } : undefined);
        if (c && !last && c.laps.length > b) marks.push(c.laps.length - 1);
      }
      const en = eng();
      if (en && en.setInvalid) marks.forEach(m => en.setInvalid(i, m, true));
      const got = c ? c.laps.length - before : n;
      counts.missed += n - 1;
      ctx.log('oxigen-missed', i, { id: e.id, laps: e.laps, step: n, credited: got });
      say(
        `controller ${e.id}: ${n - 1} lap${n - 1 === 1 ? '' : 's'} came without a record of ${n - 1 === 1 ? 'its' : 'their'} own. ${got} lap${got === 1 ? '' : 's'} counted${got < n ? ` (${n - got} could not be counted: check the lap list)` : ''}; the laps without a time are left out of the records.`
      );
      return got;
    }
    function hold(i: number, e: SF.OxigenEvent, n: number) {
      held.push({ i, id: e.id, laps: n, measuredMs: n === 1 && e.lapMs ? e.lapMs : null, at: e.atMs });
      counts.held += n;
      ctx.log('oxigen-pause-lap', i, { id: e.id, laps: e.laps, step: n, lapMs: e.lapMs ?? null });
      const total = held.reduce((a, h) => a + h.laps, 0);
      say(
        `${total} lap${total === 1 ? '' : 's'} driven while the race is paused ${opts().pauseLaps === 'count' ? 'will be added when it resumes' : 'will not be counted'} (last: controller ${e.id}).`
      );
    }
    // the race goes on: the laps held in the pause are added or left out (never without a word); a race that ended in the pause leaves them out
    function release(take: boolean) {
      if (!held.length) return;
      const list = held.splice(0),
        n = list.reduce((a, h) => a + h.laps, 0),
        ids = [...new Set(list.map(h => h.id))].sort((a, b) => a - b);
      counts.held = 0;
      if (take && opts().pauseLaps === 'count') {
        let added = 0;
        for (const h of list) {
          const c = carOf(h.i),
            before = c ? c.laps.length : 0;
          if (c) c.pausedLap = false; // (the dongle timed the lap itself, pause or not)
          for (let k = 0; k < h.laps; k++)
            ctx.crossCar(h.i, undefined, false, k === h.laps - 1 && h.measuredMs ? { measuredMs: h.measuredMs } : undefined);
          added += c ? c.laps.length - before : h.laps;
        }
        counts.added += added;
        ctx.log('oxigen-pause-laps-added', -1, { laps: n, added, ids });
        say(
          `${added} of ${n} lap${n === 1 ? '' : 's'} driven during the pause ${added === 1 ? 'was' : 'were'} added (controller ${ids.join(', ')}).`
        );
      } else {
        counts.dropped += n;
        ctx.log('oxigen-pause-laps-dropped', -1, { laps: n, ids, total: counts.dropped });
        say(
          `${n} lap${n === 1 ? '' : 's'} driven during the pause ${n === 1 ? 'was' : 'were'} not counted (controller ${ids.join(', ')}); ${counts.dropped} in this race.`
        );
      }
    }
    function lap(e: SF.OxigenEvent) {
      if (ghost && e.id === ghost.address) {
        if (ctx.phase() === 'running') ghost.lap(e.atMs, e.lapMs && e.lapMs > 0 ? e.lapMs : undefined);
        return;
      }
      let i = indexOf(e.id);
      // (docs/previews/oxigen-on-the-track.html 3) a controller that is not in the race drove a lap: its car joins (ctx.joinCar, as on Carrera)
      // and this crossing starts its timing. The dongle's lap total of that controller (perhaps high from practice) is only the baseline: never
      // a burst of laps, whatever the step
      if (i < 0) {
        const j = join(e.id, e.atMs);
        if (j >= 0) {
          if (ctx.phase() === 'running' && ctx.flag() !== 'red' && power) ctx.crossCar(j, e.atMs, false);
          return;
        }
      }
      if (i < 0) {
        if (!unpaired.has(e.id)) {
          unpaired.add(e.id);
          ctx.log('oxigen-unpaired', -1, { id: e.id, laps: e.laps });
          if (RACING.includes(ctx.phase()))
            say(`controller ${e.id} drove a lap, but this race takes no car that joins: its laps are not counted.`);
        }
        return;
      }
      const phase = ctx.phase(),
        flag = ctx.flag(),
        n = Math.max(1, e.step || 1);
      if (phase === 'paused' || (phase === 'running' && (flag === 'red' || !power))) return hold(i, e, n);
      if (phase !== 'running') {
        ctx.log('oxigen-lap-ignored', i, { id: e.id, laps: e.laps, phase });
        return;
      }
      // laps the dongle held through the pause arrive at once on the resume: one is the lap now, the others were driven in the pause
      if (e.burst && n > 1 && opts().pauseLaps !== 'count') {
        const extra = n - 1;
        counts.dropped += extra;
        ctx.log('oxigen-pause-laps-dropped', i, { id: e.id, laps: extra, burst: true, total: counts.dropped });
        say(
          `controller ${e.id}: ${extra} lap${extra === 1 ? '' : 's'} driven during the pause ${extra === 1 ? 'was' : 'were'} not counted; ${counts.dropped} in this race.`
        );
        const c0 = carOf(i),
          b0 = c0 ? c0.laps.length : 0;
        credit(i, e, 1, null);
        trigger(i, e, b0, false);
        return;
      }
      if (n === 1) {
        if (e.resetLap) ctx.log('oxigen-reset-lap', i, { id: e.id, laps: e.laps });
        const c = carOf(i),
          before = c ? c.laps.length : 0;
        credit(i, e, 1, e.lapMs ?? null, true);
        lapRules(i, e, before);
        trigger(i, e, before, true);
        return;
      }
      const cn = carOf(i),
        bn = cn ? cn.laps.length : 0;
      credit(i, e, n, e.fieldMs ?? null);
      lapRules(i, e, -1);
      trigger(i, e, bn, false);
    }
    /** (docs/previews/oxigen-on-the-track.html 3) the car of controller id joins the race (ctx.joinCar: a race of single cars that runs or waits
     * for its start; -1 when it takes none, or for the ghost's controller). A car that joined gets its own settings at once, not at the next
     * change: its top speed, minimum speed, brake and pit-lane speed (car control, its driver level), the minimum lap time, and the commands
     * for every car again (it may have been switched off when they went out). Its index, or -1 */
    function join(id: number, at: number) {
      if (!ctx.joinCar || (ghost && id === ghost.address) || id < 1 || id > P.MAX_ID) return -1;
      const i = ctx.joinCar(id, at);
      if (i < 0) return -1;
      unpaired.delete(id);
      ctx.log('oxigen-join', i, { id });
      const racing = RACING.includes(ctx.phase());
      devices();
      limitCars(racing);
      minLapCars(racing); // (the minimum lap time, when its controller holds one)
      if (racing && link.globalCommand) {
        if (brakeAllSent !== 255) link.globalCommand('brake', brakeAllSent);
        const g: [number, SF.OxigenCommandName, number][] = [];
        ruleJobs(g);
        for (const [, code, v] of g) link.globalCommand(code, v);
      }
      return i;
    }
    /** (O11/O12) the trigger records of a lap that was credited: the car's figures, its last-lap mean and, for a lap with records of its own,
     * the trace (devicestats.ts) */
    function trigger(i: number, e: SF.OxigenEvent, before: number, own: boolean) {
      const c = carOf(i);
      if (!c || !Array.isArray(e.powers) || !e.powers.length || c.laps.length <= before) return;
      const k = c.laps.length - 1,
        bad =
          (c.invalid || []).includes(k) ||
          !!(c.bad && c.bad[k]) ||
          (typeof IncidentLedger !== 'undefined' && IncidentLedger.notClean(c, k)); // (race systems: a lap with a deslot is no best trace)
      DS.lap(c, e.powers, { lap: k, ms: c.laps[k], clean: !bad, trace: own });
    }
    /** (O11) the trigger now (the last record of each car's controller), on the car as a scalar: the live column, the widgets and Live Race */
    function throttle() {
      const e = eng();
      if (!e || !Array.isArray(e.cars)) return;
      const now = new Map<number, number | null>();
      for (const { i, row } of raceRows())
        now.set(i, row.online && row.lastSeenAt !== null && typeof row.power === 'number' ? DS.liveOf(row.power) : null);
      e.cars.forEach((c: SF.Car, i: number) => {
        if (!c) return;
        const v = now.has(i) ? now.get(i)! : null;
        if (v !== (c.thr ?? null)) c.thr = v;
      });
    }
    const offEvent = link.on((e: SF.OxigenEvent) => {
      if (stopped) return;
      const phase = ctx.phase();
      if (e.type === 'lap') return lap(e);
      const i = indexOf(e.id);
      if (e.type === 'pit-in' || e.type === 'pit-out') {
        if (i >= 0) ctx.log('oxigen-pit', i, { id: e.id, inPit: e.type === 'pit-in' }); // (the pit-lane calls, audiocalls.ts)
        if (i >= 0) ctx.pitEdge(i, e.type === 'pit-in', e.atMs);
        if (i >= 0 && e.type === 'pit-out') pitOut(i);
        if (i >= 0 && e.type === 'pit-in') pitIn(i); // (race rules R6/O16: a car driving itself is handed back at the pit entry)
      } else if (e.type === 'trackcall' || e.type === 'lanes-both') {
        callPress(e, i); // (race rules R9/R10: the round button or both lane-change buttons; the call can name the car of that controller)
      } else if (e.type === 'lane-up' || e.type === 'lane-down' || e.type === 'round') {
        buttonPress(e, i); // (race rules O14/O15: a lane-change press counted, the round button's short press a push)
      } else if (e.type === 'offline') {
        ctx.log('oxigen-offline', i, { id: e.id });
        radioCount(i, 'lost', phase);
        if (i >= 0 && RACING.includes(phase)) say(`controller ${e.id} sent nothing for 15 seconds: it is switched off or out of range.`);
      } else if (e.type === 'online') {
        if (i >= 0 && RACING.includes(phase)) ctx.log('oxigen-online', i, { id: e.id });
        else if (i < 0) {
          join(e.id, e.atMs); // (a controller switched on during the session: its car joins; its first crossing starts its timing)
          if (closed()) limitCars(RACING.includes(phase)); // (or it stands: this session takes no car)
        }
        radioBack(indexOf(e.id)); // (switched on: what it says now is its start, not a fault)
      } else if (e.type === 'reset' || e.type === 'link') {
        ctx.log('oxigen-' + e.type, i, { id: e.id });
        radioCount(i, e.type === 'reset' ? 'power' : 'lost', phase);
        if (i >= 0 && RACING.includes(phase) && e.type === 'reset')
          say(`the car of controller ${e.id} lost power for a moment and is back.`);
      } else if (ghost && e.id === ghost.address && (e.type === 'off-track' || e.type === 'on-track')) {
        ghost.deslot(e.type === 'off-track'); // (it stands until it is back: ghostSpeed below)
        ghostSpeed(RACING.includes(phase));
      } else if (e.type === 'off-track' || e.type === 'on-track') {
        if (i >= 0 && RACING.includes(phase)) ctx.log('oxigen-' + e.type, i, { id: e.id }); // (the deslot calls, audiocalls.ts)
        if (i >= 0 && e.type === 'off-track' && phase === 'running' && ctx.deslot) ctx.deslot(i, e.atMs, true); // (the incident ledger and the Damage System's deslot points)
        if (i >= 0 && e.type === 'on-track' && ctx.deslot) ctx.deslot(i, e.atMs, false); // (race systems: back on the slot, its time off is known)
        if (i >= 0 && e.type === 'on-track') radioBack(i);
        if (i >= 0 && e.type === 'off-track') radioOff(i);
        if (i >= 0) offTrack(i, e.type === 'off-track', e.atMs); // (race rules O4: the automatic call's timer)
      } else if (e.type === 'battery-low') {
        ctx.log('oxigen-battery-low', i, { id: e.id }); // (the controller battery call, audiocalls.ts)
        if (!lowBattery.has(e.id)) say(`the battery of controller ${e.id} is low.`);
        lowBattery.add(e.id);
      } else if (e.type === 'battery-ok') {
        // (the all-clear: a fresh battery, or the flag fell back; Live Race takes the LOW mark off)
        if (lowBattery.has(e.id) || i >= 0) ctx.log('oxigen-battery-ok', i, { id: e.id });
        lowBattery.delete(e.id);
      } else if (e.type === 'glitch' || e.type === 'rebaseline')
        ctx.log('oxigen-' + e.type, i, { id: e.id, value: e.value ?? null, reason: e.reason || '' });
      if (['online', 'offline', 'battery-low', 'battery-ok', 'off-track', 'on-track', 'reset', 'pit-in', 'pit-out'].includes(e.type))
        devices();
    });
    // (SlotForge Grid) what the dongle knows of each car of the race (link.cars()) goes on the car as car.dev, which the second screens get
    // with the other car fields (liveshare.ts): the link (on, off after 15 s without a record, '' never seen), the whole seconds since its last
    // record and the battery-low flag. oXigen has no battery level and no signal strength: only these
    function devices() {
      const e = eng();
      if (!e || !Array.isArray(e.cars)) return;
      const rows = link.cars ? link.cars() : [],
        t = ctx.now();
      e.cars.forEach((c: SF.Car, i: number) => {
        if (!c) return;
        let r: SF.OxigenCarRow | undefined;
        for (const x of rows) if (indexOf(x.id) === i) r = x;
        const dev: SF.CarDevice = {
          kind: 'oxigen',
          link: !r || r.lastSeenAt === null ? '' : r.online ? 'on' : 'off',
          ago: r && r.lastSeenAt !== null ? Math.max(0, Math.floor((t - r.lastSeenAt) / 1000)) : null,
          low: !!r && (r.batteryLow || lowBattery.has(r.id)),
          ...devRules(i, r) // (race rules R11: on the track, reset, the pit lane; R6, O14, O15)
        };
        const was = c.dev;
        if (!was || JSON.stringify(was) !== JSON.stringify(dev)) c.dev = dev;
      });
    }
    const offStatus = link.onStatus((on: boolean) => {
      if (stopped) return;
      if (!on) {
        if (RACING.includes(ctx.phase()))
          ctx.timingFault(
            'oXigen dongle',
            'the connection was lost. The cars keep the last state they were sent and may still be driving: stop them at the track. Reconnect the dongle in App Settings, Timing Hardware, then resume the race.'
          );
        else say('the dongle is not connected.');
      } else {
        forget(); // (review: a new connection starts from STOP with empty queues: every limit goes again)
        sync(); // (connected again: the race state goes to the dongle at once)
      }
    });
    // (review, OPP §4) what the dongle was sent is gone after Start after Stop (and a new connection): the limits, the minimum lap and the ghost's
    // speed are sent again with the next sync
    let lastRace: SF.OxigenRaceState | null = null;
    function forget() {
      limited.clear();
      sentCar.clear();
      brakeAllSent = 255;
      minLapHeld.clear();
      ghostSent = null;
      powerSent = null;
      forgetRules();
    }
    function sync() {
      if (stopped) return;
      const phase = ctx.phase(),
        flag = ctx.flag();
      if (phase === 'running') raced = true;
      else if (!RACING.includes(phase)) {
        raced = false;
        sent.clear(); // (a car on its way to the pit lane, or standing in it: free again for the next heat)
        pitHold.clear();
      }
      const rs = raceState(stateFor(phase, flag, power, raced), phase),
        race = rs.race;
      if (lastRace === 'stop' && (race === 'run' || race === 'flag' || race === 'flag-nolane')) forget();
      lastRace = race;
      // (R8, soft restart) the race's own top speed (why '' or the lane buttons off, R7) climbs from the pace speed after a yellow or a pause;
      // the pace (yellow, the start under yellow R12, the bring-in O16) holds at once
      const fullSpeed = (race === 'run' || race === 'flag-nolane') && (rs.why === '' || rs.why === 'buttons' || rs.why === 'buttons-start'),
        slowBefore = wasSlow;
      wasSlow = race === 'pause' || rs.why === 'yellow' || rs.why === 'start-yellow';
      if (rs.why === 'yellow' || rs.why === 'start-yellow') slowAt = rs.maxSpeed;
      else if (race === 'pause') slowAt = paceNow();
      link.setState({ race, pit: ctx.pitLaps ? ctx.pitLaps() : 'entry', maxSpeed: rampSpeed(slowBefore, fullSpeed, rs.maxSpeed) });
      // (SlotForge Grid) the pace speed the dongle holds every car at under yellow, for the Pace widget on every screen (oXigen has no pace car)
      const paced = rs.why === 'yellow' || rs.why === 'start-yellow';
      if (paced !== paceOn) {
        paceOn = paced;
        ctx.log('oxigen-pace', -1, { on: paceOn, speed: paceNow() });
      }
      devices();
      ruleCommands(RACING.includes(phase));
      limitCars(RACING.includes(phase));
      topSpeed();
      brakeAllCars(RACING.includes(phase));
      minLapCars(RACING.includes(phase));
      ghostSpeed(RACING.includes(phase));
      if (phase === 'running' && flag !== 'red' && power) release(true);
      else if (!RACING.includes(phase) && held.length) release(false); // (the race ended in the pause)
    }
    // (SlotForge Grid, car control) each car's top speed from the race systems (renderer/carcontrol.ts): a car command when it changes, a line in
    // the race log with the reasons, and full speed again for every car when the race is over. 255 = no limit of its own.
    // The car takes the lower of the dongle's maximum speed (byte 1) and its own (OPP §4), or its share of it: both are right this way. While the
    // race is green byte 1 stays at 255 and the track power (App Settings' maximum, Race Control's live power: trackTop) is folded into the value of
    // every car of the race: its limit in % of the track power. At 100 % track power a car without a limit gets no command, as before. A change
    // takes a frame per car (20 cars: a second), so byte 1 holds the new track power until every car has its own (powerSent, topSpeed). Under a
    // yellow, a pause and the bring-in byte 1 holds the pace as before, never over the track power.
    // (oXigen speed effects) beside it each car's minimum speed (command 3: a traffic car, a Kid's level), its brake (command 5, T15) and its
    // pit-lane speed (command 1, T23), each sent only when it differs from what the car holds (neutral at first: a code that never leaves its
    // neutral value takes no slot). What the car gets goes on it as car.ccLimit, for Race Control, Live Race and the widgets.
    const limited = new Map<number, number>(); // controller ID → the top speed it was sent
    const capLogged = new Map<number, number>(); // controller ID → its own limit (%) in the race log
    /** the track power (0-255) every car has in its own value now, null: not yet (byte 1 holds it meanwhile) */
    let powerSent: number | null = null;
    /** the track's top speed now: the setting, or the share of it Race Control set (R4) */
    const trackTop = () => (livePower === null ? opts().maxSpeed : OR.value(livePower, opts().maxSpeed));
    /** every car has the track power in its own value: byte 1 goes to full (a frame of its own, when it changes) */
    function topSpeed() {
      if (!link.carCommand) return;
      const top = trackTop();
      if (lastRace === 'stop' || lastRace === 'free') {
        powerSent = null; // (Start after Stop empties every car's queue: the start itself runs at byte 1)
        return;
      }
      if (powerSent === top || (link.speedWaits && link.speedWaits())) return;
      powerSent = top;
      if (
        ramp ||
        (lastRace !== 'run' && lastRace !== 'flag-nolane') ||
        lastWhy === 'yellow' ||
        lastWhy === 'start-yellow' ||
        lastWhy === 'bring-in'
      )
        return;
      link.setState({ maxSpeed: 255 });
    }
    const sentCar = new Map<string, number>(); // "ID:code" → the value (minSpeed, brake, pitSpeed) it was sent
    const NEUTRAL: Record<string, number> = { minSpeed: 0, brake: 255, pitSpeed: 255 };
    const fullSaid = new Set<string>();
    // the controller of car i (its own, else the one of its slot), or null
    function idOf(i: number) {
      let alt: number | null = null;
      for (let id = 1; id <= P.MAX_ID; id++) {
        if (ghost && id === ghost.address) continue;
        if (ctx.addressIndex(id) === i) return id;
        if (alt === null && indexOf(id) === i) alt = id;
      }
      return alt;
    }
    // a session that takes no car that joins (heats, a Shootout, Solo, Time Tokens, endurance, classes, teams): a controller that is switched on and
    // drives no car of it gets top speed 0 while it runs, so the next heat's drivers cannot drive in this one. Said once in the race log
    const outsideSaid = new Set<number>();
    const closed = () => !!ctx.joins && !ctx.joins();
    function limitCars(racing: boolean) {
      if (!link.carCommand) return;
      const e = eng(),
        cc = racing && e ? CC.options(ctx.setup, e.bop || null) : null,
        wet = !!e && e.wxState === 'wet',
        top = trackTop(),
        online = new Set<number>(cc && closed() && link.cars ? link.cars().flatMap(x => (x.online ? [x.id] : [])) : []);
      slowCars(racing); // (race rules O7/O14: car.ruleSlow, which carcontrol.ts reads)
      // (a car paired with a controller is reached by that one only, not also by the controller of its slot)
      // (with car control off only a held Service Stop, a Time Token car without time and the Race Director's own values act: carcontrol.ts)
      const paired = new Set<number>();
      if (cc) for (let id = 1; id <= P.MAX_ID; id++) if (ctx.addressIndex(id) >= 0) paired.add(ctx.addressIndex(id));
      const seen = new Set<number>();
      // (race rules) what Race Control asks of a car beside car control: R6 sent to the pit lane (it drives itself: a minimum speed with the
      // pit-side lane forced, over the car's own), O5 its own pit-lane speed (the lower of it and car control's). One map of what each car holds.
      const sendTo = new Map<number, number>();
      // Its top speed is that speed too, or its driver could still go faster. Past the pit entry it stops (0) until Race Control lets it go, and
      // then keeps to the pit-lane speed until it is out: a cap of its own, for a controller that does not keep to command 1.
      const capTo = new Map<number, number>();
      if (racing) {
        const v = P.minSpeedValue(OR.minSpeed(sendPct()), lane());
        for (const sid of sent.values()) {
          sendTo.set(sid, v);
          capTo.set(sid, OR.value(sendPct()));
        }
        for (const h of pitHold.values()) {
          if (h.stage === 'roll') sendTo.set(h.id, v);
          capTo.set(
            h.id,
            h.stage === 'stop' ? 0 : h.stage === 'roll' ? OR.value(sendPct()) : Math.min(OR.value(rules().pitPct), carPit.get(h.id) ?? 255)
          );
        }
      }
      for (let id = 1; id <= P.MAX_ID; id++) {
        if (ghost && id === ghost.address) continue; // (the ghost's speed is ghostSpeed's)
        const direct = cc ? ctx.addressIndex(id) : -1,
          i = direct >= 0 ? direct : cc && !paired.has(indexOf(id)) ? indexOf(id) : -1,
          st =
            i >= 0 && e && e.cars[i]
              ? CC.settingsOf(e.cars[i], cc!, ctx.tokenState ? ctx.tokenState(i) : null, {
                  tank: typeof e.tankOf === 'function' ? e.tankOf(i) : null,
                  wet,
                  pushing: (pushUntil.get(i) || 0) > tnow(), // (race rules O14: a push lifts Balance of Power's field cap too)
                  top
                })
              : null,
          outside = i < 0 && !!cc && closed() && (online.has(id) || limited.get(id) === 0),
          value = Math.min(st ? st.values.maxSpeed : outside ? 0 : 255, capTo.get(id) ?? 255),
          was = limited.has(id) ? limited.get(id)! : 255;
        if (value !== was && link.carCommand(id, 'maxSpeed', value)) {
          if (value === 255) limited.delete(id);
          else limited.set(id, value);
          // (the car's own limit: the track power has its own line, 'oxigen-power')
          const cap = st ? (st.cap ?? st.pct) : 100,
            capWas = capLogged.get(id) ?? 100;
          capLogged.set(id, cap);
          if (i >= 0 && st && cap !== capWas) {
            const why = st.why.filter(w => w.src !== 'power');
            ctx.log('carcontrol-limit', i, {
              id,
              pct: cap,
              why: why.map(w => w.src),
              src: why.filter(w => w.pct < 100).map(w => [w.src, w.pct]), // (incidents.ts: only what happened in the race is an incident)
              was: capWas
            });
          }
        } else if (value !== was) full(id, i, 'maxSpeed');
        if (outside && !outsideSaid.has(id)) {
          outsideSaid.add(id);
          ctx.log('oxigen-outside', -1, { id });
        }
        // the other three: minimum speed (with its forced lane), brake, pit-lane speed
        const ccMin =
            st && st.values.minSpeed ? P.minSpeedValue(st.values.minSpeed, { up: st.lane === 'up', down: st.lane === 'down' }) : 0,
          ccPit = st ? st.values.pitSpeed : 255,
          ownPit = carPit.has(id) ? carPit.get(id)! : 255;
        const want: [SF.OxigenCommandName, number, boolean][] = [
          ['minSpeed', sendTo.has(id) ? sendTo.get(id)! : ccMin, !sendTo.has(id)],
          ['brake', st ? st.values.brake : 255, true],
          ['pitSpeed', Math.min(ccPit, ownPit), ownPit >= ccPit]
        ];
        for (const [code, v, byCC] of want) {
          const key = id + ':' + code,
            had = sentCar.has(key) ? sentCar.get(key)! : NEUTRAL[code];
          if (v === had) continue;
          if (link.carCommand(id, code, v)) {
            if (v === NEUTRAL[code]) sentCar.delete(key);
            else sentCar.set(key, v);
            if (i >= 0 && byCC) ctx.log('carcontrol-' + code, i, { id, value: v }); // (the rules' own values have their own lines: oxigen-sendpit, oxigen-carpit)
          } else full(id, i, code);
        }
        if (i >= 0 && e && e.cars[i] && st && !seen.has(i)) {
          seen.add(i);
          const slots = link.slotsOf ? link.slotsOf(id).length : 0,
            miss = [...fullSaid].filter(k => k.startsWith(id + ':')).map(k => k.split(':')[1])[0] || '',
            next: SF.CarControlState = { ...st, slots, ...(miss ? { full: miss } : {}) };
          if (JSON.stringify(e.cars[i].ccLimit || null) !== JSON.stringify(next)) e.cars[i].ccLimit = next;
        }
      }
      if (e && Array.isArray(e.cars))
        e.cars.forEach((c: SF.Car, i: number) => {
          if (c && c.ccLimit && !seen.has(i)) c.ccLimit = null;
        });
    }
    // a car needs a command its five slots cannot take: said once (log and notice), shown on Race Control (car.ccLimit.full)
    function full(id: number, i: number, code: string) {
      if (!link.slotFree || link.slotFree(id, code as SF.OxigenCommandName)) return; // (not connected: tried again with the next sync)
      const key = id + ':' + code;
      if (fullSaid.has(key)) return;
      fullSaid.add(key);
      ctx.log('oxigen-slots-full', i, { id, code, codes: link.slotsOf ? link.slotsOf(id) : [] });
      const what =
        ({ maxSpeed: 'top speed', minSpeed: 'minimum speed', brake: 'brake', pitSpeed: 'pit-lane speed' } as Record<string, string>)[
          code
        ] || code;
      say(
        `controller ${id} already holds five commands (the most the dongle keeps for a car until the next start): its ${what} was not sent. Clear a value of this car on Race Control, or restart the race.`
      );
    }
    // (O13, R5) the brake of every car (command 5 global, waits for hardware test T15): the setup's value, or the Race Director's (Race Control).
    // A car's own brake can only be lower: the dongle takes the lower of the two.
    let brakeAllLive: number | null = null,
      brakeAllSent = 255;
    {
      const ev = (() => {
        const e = eng();
        return e && Array.isArray(e.events) ? e.events : [];
      })();
      for (let k = ev.length - 1; k >= 0; k--)
        if (ev[k] && ev[k].type === 'carcontrol-brakeall') {
          brakeAllLive = Number((ev[k] as unknown as { pct?: number }).pct);
          break;
        }
    }
    const brakeAllPct = () => (brakeAllLive !== null && Number.isFinite(brakeAllLive) ? brakeAllLive : CC.options(ctx.setup).brakeAll);
    function brakeAllCars(racing: boolean) {
      if (!link.globalCommand) return;
      const v = racing ? CC.speedValue(brakeAllPct()) : 255;
      if (v === brakeAllSent) return;
      if (link.globalCommand('brake', v)) {
        brakeAllSent = v;
        ctx.log('oxigen-brakeall', -1, { value: v });
      } else fullAll('brake');
    }
    // a command for every car that a car's five slots cannot take (the brake, the pit-lane speed, the radio power, the bring-in): said once
    function fullAll(code: SF.OxigenCommandName) {
      if (!link.connected || fullSaid.has('all:' + code)) return;
      fullSaid.add('all:' + code);
      const what =
        ({ brake: 'brake', pitSpeed: 'pit-lane speed', rfPower: 'radio power', minSpeed: 'bring-in speed' } as Record<string, string>)[
          code
        ] || code;
      say(`a car already holds five commands: the ${what} for all cars was not sent.`);
    }
    // (R8) after a yellow or a red the dongle's maximum speed climbs from the pace speed to the race's maximum in the setup's seconds
    // (oxSoftRestart; 0 = at once), one frame per 50 ms. Waits for hardware test T21 (byte 1 in steps)
    let ramp: { from: number; to: number; t0: number; ms: number } | null = null,
      rampTimer: ReturnType<typeof setInterval> | null = null;
    const softMs = () => Math.max(0, Math.min(10, Number((ctx.setup || {}).oxSoftRestart) || 0)) * 1000;
    let wasSlow = false, // (the last state held the cars at the pace speed, or paused them)
      slowAt = 0; // (at which speed: the climb starts there)
    function rampSpeed(slowBefore: boolean, fullSpeed: boolean, to: number) {
      if (!fullSpeed) {
        rampStop();
        return to;
      }
      if (slowBefore && !ramp && softMs() > 0 && slowAt < to) {
        ramp = { from: slowAt, to, t0: ctx.now(), ms: softMs() };
        ctx.log('oxigen-softrestart', -1, { from: ramp.from, to: ramp.to, seconds: ramp.ms / 1000 });
        if (typeof setInterval !== 'undefined' && rampTimer === null) {
          rampTimer = setInterval(rampStep, 50);
          const t = rampTimer as unknown as { unref?: () => void };
          if (typeof t.unref === 'function') t.unref();
        }
      }
      if (!ramp) return to;
      ramp.to = to; // (the track power set live on Race Control, R4, moves the target)
      const k = (ctx.now() - ramp.t0) / ramp.ms;
      if (k >= 1 || ramp.from >= to) {
        rampStop();
        return to;
      }
      return Math.round(ramp.from + (ramp.to - ramp.from) * Math.max(0, k));
    }
    function rampStop() {
      ramp = null;
      if (rampTimer !== null) clearInterval(rampTimer);
      rampTimer = null;
    }
    function rampStep() {
      if (stopped || !ramp) return rampStop();
      if (lastRace !== 'run' && lastRace !== 'flag-nolane') return rampStop();
      link.setState({ maxSpeed: rampSpeed(false, true, ramp.to) });
    }
    // (SlotForge Grid) the track's minimum lap time goes to the cars of the race (command 7, OPP section 4): a shorter lap is held by the
    // controller and added to the next one. It needs the controller on 4.15 or later (RX b8; the research: "4.15" is the controller's version,
    // no dongle 4.15 is published), so it goes to each car whose controller says so. The race drops a shorter lap itself for every car
    // (race.ts minLap), so a controller below 4.15, or one that has not said its version yet, is only named once
    const minLapHeld = new Map<number, number>(), // (controller ID -> the value it was sent: the round-robin re-send sends it too)
      minLapSaid = new Set<number>(),
      minLapFw = new Map<number, string>(); // (the version each controller said: known at once after a reconnect)
    const fwAtLeast = (text: string, major: number, minor: number) => {
      const m = /^(\d+)\.(\d+)/.exec(String(text || ''));
      return !!m && (Number(m[1]) > major || (Number(m[1]) === major && Number(m[2]) >= minor));
    };
    function minLapCars(racing: boolean) {
      if (!racing || !link.carCommand || !ctx.minLapMs || !link.version) return;
      const value = P.minLapValue(ctx.minLapMs());
      if (value <= 0) return; // (no minimum lap time sends nothing: 0 is the neutral value, and every code takes one of a car's five slots)
      let rows: SF.OxigenCarRow[] | null = null;
      const below: string[] = [];
      for (let id = 1; id <= P.MAX_ID; id++) {
        if ((ghost && id === ghost.address) || minLapHeld.has(id) || minLapSaid.has(id)) continue;
        if (!(ctx.addressIndex(id) >= 0 || indexOf(id) >= 0)) continue;
        rows = rows || (link.cars ? link.cars() : []);
        const fw = (rows.find(r => r.id === id) || { fwController: '' }).fwController || minLapFw.get(id) || '';
        if (!fw) continue; // (its version comes with its records: decided at a later sync)
        minLapFw.set(id, fw);
        if (fwAtLeast(fw, 4, 15)) {
          link.carCommand(id, 'minLap', value);
          minLapHeld.set(id, value);
          ctx.log('oxigen-minlap', -1, { id, value, sent: true, firmware: fw });
        } else {
          minLapSaid.add(id);
          below.push(`${id} (${fw})`);
          ctx.log('oxigen-minlap', -1, { id, value, sent: false, firmware: fw });
        }
      }
      if (below.length)
        say(
          `controller ${below.join(', ')} cannot hold a lap shorter than ${value / 10} s itself (that needs controller firmware 4.15 or later): Grid drops such a lap.`
        );
    }
    // (phase 7) the ghost's minimum speed (it drives itself at it) and its top speed (0 when it must stand: never in the lights, a pause, a red flag
    // or after a deslot), sent when they change. The dongle keeps the last one: the race never asks more than the ghost's safe speed
    if (ghost && ctx.addressIndex(ghost.address) >= 0)
      say(
        `controller ${ghost.address} drives the ghost car in this race, but a car of the race is paired with it too: its laps go to the ghost.`
      );
    function ghostSpeed(racing: boolean) {
      if (!ghost || !link.carCommand) return;
      const v = racing ? Math.max(0, Math.min(127, Math.round(ghost.speed()) || 0)) : 0;
      if (v === ghostSent && ghostTop === trackTop()) return;
      if (!link.carCommand(ghost.address, 'minSpeed', P.minSpeedValue(v))) return;
      ghostTop = trackTop(); // (the ghost too never drives faster than the track power)
      link.carCommand(ghost.address, 'maxSpeed', v > 0 ? ghostTop : 0);
      if (v !== ghostSent) ctx.log('ghost-speed', -1, { id: ghost.address, speed: v });
      ghostSent = v;
    }
    // (review, OPP §4 "Sending limits") every few seconds one car's limits again, round robin, so a command the dongle lost heals itself
    let turn = 0;
    function resend() {
      if (stopped || !link.connected || !link.carCommand || !RACING.includes(ctx.phase())) return;
      const jobs: [number, SF.OxigenCommandName, number][] = [];
      for (const [id, v] of limited) jobs.push([id, 'maxSpeed', v]);
      // (the car commands of both car control and the race rules: top speed, minimum speed and forced lane, brake, pit-lane speed)
      for (const [key, v] of sentCar) {
        const [id, code] = key.split(':');
        jobs.push([Number(id), code as SF.OxigenCommandName, v]);
      }
      // (the commands for every car, id 0: the brake (speed effects), the pit-lane speed, the radio power, the bring-in (race rules))
      if (brakeAllSent !== 255) jobs.push([0, 'brake', brakeAllSent]);
      ruleJobs(jobs);
      for (const [id, v] of minLapHeld)
        if (!(ghost && id === ghost.address) && (ctx.addressIndex(id) >= 0 || indexOf(id) >= 0)) jobs.push([id, 'minLap', v]);
      if (ghost && ghostSent !== null) {
        jobs.push([ghost.address, 'minSpeed', P.minSpeedValue(ghostSent)]);
        jobs.push([ghost.address, 'maxSpeed', ghostSent > 0 ? ghostTop : 0]);
      }
      // (one at a time; with many cars limited, as every car is at less than full track power, two or three, so each comes round in half a minute)
      for (let k = Math.min(jobs.length, Math.max(1, Math.ceil(jobs.length / 15))); k > 0; k--) {
        const [id, code, value] = jobs[turn++ % jobs.length];
        if (id === 0) {
          if (link.globalCommand) link.globalCommand(code, value);
        } else link.carCommand(id, code, value);
      }
    }
    const resendMs = bo.resendMs ?? RESEND_MS;
    let resendTimer: ReturnType<typeof setInterval> | null = null;
    if (resendMs > 0 && typeof setInterval !== 'undefined') {
      resendTimer = setInterval(resend, resendMs);
      const t = resendTimer as unknown as { unref?: () => void };
      if (typeof t.unref === 'function') t.unref(); // (Node: a test that forgets off() still ends)
    }
    // ---- (SlotForge Grid) race rules (oxigenrules.ts): the race state the rules choose, and the rules' commands, apart from the speed effects ----
    const tnow = bo.now || clock;
    const rules = () => OR.options(ctx.setup);
    let livePower: number | null = null, // (R4) the track power Race Control set (% of the setting), null: the setting
      liveAuto: boolean | null = null, // (O4/R4) the automatic call switched on Race Control
      liveButtons: boolean | null = null, // (R7) the lane-change buttons switched on Race Control (true: on)
      startYellow = false, // (R12) the race started under yellow, until the leader's first crossing
      startDone = false,
      lastWhy = '', // (the reason of the last race state: OR.raceState)
      announced = false,
      lanesLocked = false,
      bringing = false, // (O16) the cars bring themselves in after the flag
      bringSent: number | null = null,
      pitSent: number | null = null,
      rfSent: number | null = null;
    // (R6 and O5 are car commands: limitCars sends them with car control's, in one map of what each car holds, sentCar)
    // a car that was sent to the pit lane and is past its entry: it rolls on a little (clear of the entry), stops, and leaves at the pit-lane speed
    const pitHold = new Map<number, { id: number; at: number; stage: 'roll' | 'stop' | 'leave' }>();
    let liveSend: number | null = null; // (Race Control's speed for a car sent to the pit lane, over the setup's)
    const sendPct = () => liveSend ?? rules().sendPct;
    const sent = new Map<number, number>(), // (R6) car index -> controller ID of a car sent to the pit lane
      carPit = new Map<number, number>(), // (O5) controller ID -> its own pit-lane speed (0-255)
      offAt = new Map<number, number>(), // (O4) car index -> when it left the slot
      autoFired = new Set<number>(),
      pushUntil = new Map<number, number>(), // (O14) car index -> host time its push ends
      pushesLeft = new Map<number, number>(),
      pushWait = new Map<number, number>(); // (O14 A) a round press waits: a long press is the track call, not a push
    const lane = () => (rules().pitSide === 'up' ? { up: true } : { down: true });
    const autoOn = () => (liveAuto !== null ? liveAuto : rules().autoMs > 0) && rules().autoMs > 0;
    const buttonsOn = () => (liveButtons !== null ? liveButtons : rules().laneButtons === 'on');
    const leaderLaps = () => {
      const e = eng();
      return e && Array.isArray(e.cars) ? Math.max(0, ...e.cars.map((c: SF.Car) => (c && c.laps ? c.laps.length : 0))) : 0;
    };
    function forgetRules() {
      pitSent = null;
      rfSent = null;
      bringSent = null;
    }
    /** (FS1) the Safety Car that is out (the race's Safety Car system, safetycar.ts scState): its pace and its lanes, null when none is out */
    const scNow = () => {
      const e = eng();
      const v = e && typeof e.scState === 'function' ? (e.scState() as SF.SafetyCarView) : null;
      return v && v.out ? v : null;
    };
    /** the pace speed the dongle holds the cars at under a flag (0-255): the Safety Car's while it is out, else the setup's share of
     * the track power (oxYellowPace), so a yellow is never faster than green */
    const paceNow = () => {
      const sc = scNow();
      return sc ? Math.min(trackTop(), OR.value(sc.pace)) : OR.value(rules().yellowPct, trackTop());
    };
    /** the race state with the rules: O3 lanes locked under yellow, R7 buttons off, R12 start under yellow, R4 live power, O16 bring-in */
    function raceState(base: SF.OxigenRaceState, phase: string) {
      const sc = scNow(),
        r0 = rules(),
        r = sc && sc.lanes === 'locked' ? { ...r0, lanes: 'locked' as const } : r0; // (FS1: the Safety Car locks the lanes)
      if (!RACING.includes(phase)) {
        startYellow = false;
        startDone = false;
        announced = false;
        if (phase !== 'review' && phase !== 'finished' && phase !== 'between') bringing = false;
      } else bringing = false;
      if (base === 'run' && !startDone) {
        startDone = true;
        startYellow = r.start === 'yellow';
        if (startYellow) ctx.log('oxigen-startyellow', -1, { on: true });
      }
      if (phase === 'running' && !announced) {
        announced = true; // (what the rules are, in the log: every screen and the results read them; a setup from before the rules has none)
        const ruled = Object.keys(ctx.setup || {}).some(k => /^ox[A-Z]/.test(k));
        if (ruled) ctx.log('oxigen-autocall', -1, { on: autoOn(), ms: r.autoMs });
        if (r.pitLimit) ctx.log('oxigen-pitlimit', -1, { pct: r.pitPct });
        if (r.push !== 'off') ctx.log('oxigen-p2p', -1, { mode: kers ? 'kers' : r.push, field: r.pushField, secs: r.pushMs / 1000 });
        kers?.clear();
        if (r.push === 'button') for (const c of (eng() || { cars: [] }).cars || []) if (c) pushesLeft.set(c.lane, r.pushCount);
      }
      const top = trackTop(),
        max = powerSent === top && link.carCommand ? 255 : top; // (folded into every car's own value: limitCars)
      const res = OR.raceState(base, r, {
        max,
        pace: paceNow(),
        startYellow,
        bringIn: bringing,
        laneButtons: buttonsOn(),
        firstFrame: lastRace === 'stop' || lastRace === null
      });
      lastWhy = res.why;
      const locked = res.race === 'flag-nolane';
      if (locked !== lanesLocked) {
        lanesLocked = locked;
        ctx.log('oxigen-lanelock', -1, { locked, why: res.why }); // (the lanelock / laneunlock calls, audiocalls.ts)
      }
      return res;
    }
    /** the rules' commands for every car (globalCommand, which counts them in every car's five slots): the pit-lane speed (O5), the radio power
     * (R3), the bring-in (O16). The cars sent to the pit lane (R6) and a car's own pit-lane speed (O5) go with car control's (limitCars). */
    function ruleCommands(racing: boolean) {
      if (!link.connected && !link.synced) return;
      const r = rules(),
        o = opts();
      if (!link.globalCommand) return;
      const pit = racing ? (r.pitLimit ? OR.value(r.pitPct) : 255) : null; // (off is said too: a dongle keeps the last value it got)
      if (pit !== null && pit !== pitSent) {
        if (link.globalCommand('pitSpeed', pit)) pitSent = pit;
        else fullAll('pitSpeed');
      }
      if (racing && o.rfPower !== 3 && rfSent !== o.rfPower) {
        if (link.globalCommand('rfPower', o.rfPower)) rfSent = o.rfPower;
        else fullAll('rfPower');
      }
      const bring = bringing ? P.minSpeedValue(OR.minSpeed(r.bringPct), lane()) : bringSent !== null ? 0 : null;
      if (bring !== null && bring !== bringSent) {
        if (link.globalCommand('minSpeed', bring)) bringSent = bring || null;
        else fullAll('minSpeed');
      }
    }
    /** the rules' global commands for the round-robin re-send (id 0) */
    function ruleJobs(jobs: [number, SF.OxigenCommandName, number][]) {
      if (pitSent !== null) jobs.push([0, 'pitSpeed', pitSent]);
      if (rfSent !== null) jobs.push([0, 'rfPower', rfSent]);
      if (bringSent) jobs.push([0, 'minSpeed', bringSent]);
    }
    /** (O7, O14) each car's rules speed source for car control */
    function slowCars(racing: boolean) {
      const e = eng();
      if (!e || !Array.isArray(e.cars)) return;
      const r = rules(),
        t = tnow(),
        green = ctx.phase() === 'running' && !ctx.flag() && !startYellow;
      e.cars.forEach((c: SF.Car, i: number) => {
        if (!c) return;
        const s = OR.slowOf(c, r, { pushing: (pushUntil.get(i) || 0) > t, racing, green });
        if (JSON.stringify(s) !== JSON.stringify(c.ruleSlow ?? null)) c.ruleSlow = s;
      });
    }
    /** (R11, R6, O14, O15) what car.dev says beyond the link */
    function devRules(i: number, row: SF.OxigenCarRow | undefined) {
      const c = carOf(i),
        t = tnow(),
        off = offAt.get(i),
        until = pushUntil.get(i) || 0,
        r = rules();
      // (only what is set: car.dev goes to every second screen with each car)
      const d: Partial<SF.CarDevice> = {};
      if (row && row.lastSeenAt !== null && typeof row.onTrack === 'boolean') d.track = row.onTrack ? 'on' : 'off';
      if (row && row.onTrack === false && off !== undefined) d.off = Math.max(0, Math.floor((t - off) / 1000));
      if (row && row.reset) d.reset = true;
      if (row && row.inPit) d.pit = true;
      if (sent.has(i)) d.send = true;
      const h = pitHold.get(i);
      if (h) d.sentIn = h.stage === 'leave' ? 'leave' : 'stop';
      if (until > t) d.push = Math.ceil((until - t) / 1000);
      if (kers) d.kers = kers.pct(c ? c.lane : i);
      else if (r.push === 'button') d.pushes = pushesOf(i);
      if (c && c.laneChanges) d.lanes = c.laneChanges.up + c.laneChanges.down;
      return d;
    }
    /** a lap was credited to car i: the start yellow ends (R12), the marks (O17, R11), a push at the line (O14 B) */
    function lapRules(i: number, e: SF.OxigenEvent, before: number) {
      if (startYellow) {
        startYellow = false;
        ctx.log('oxigen-startyellow', -1, { on: false });
        sync();
      }
      const c = carOf(i);
      if (!c || before < 0 || c.laps.length <= before) return;
      const n = c.laps.length - 1;
      if (e.shortLaps) (c.oxShort = c.oxShort || []).push(n);
      if (e.resetLap) (c.oxReset = c.oxReset || []).push(n);
      const en = eng();
      const green = ctx.phase() === 'running' && !ctx.flag() && !startYellow; // (no push under a flag: the field's cap is off then too)
      if (!green) return;
      const close = en && en.crossClock ? Number(en.crossClock.close) || 0 : 0;
      for (const j of OR.pushersAtLine(
        en ? en.cars : [],
        i,
        e.atMs,
        rules(),
        en && Number(en.lapLimit) > 0 ? Number(en.lapLimit) : 0,
        close
      ))
        if (j === i || !((pushUntil.get(j) || 0) > tnow())) push(j);
    }
    function push(i: number) {
      const r = rules();
      // (BC9, BC10) the push costs fuel and tyre, and a push charge of the event: none left, no push
      if (ctx.pushCharge && !ctx.pushCharge(i)) {
        ctx.log('oxigen-push-none', i, { by: r.push });
        return;
      }
      pushUntil.set(i, tnow() + r.pushMs);
      ctx.log('oxigen-push', i, { s: r.pushMs / 1000, by: r.push, ...(!kers && r.push === 'button' ? { left: pushesOf(i) } : {}) }); // (left: what the driver has after it)
      limitCars(RACING.includes(ctx.phase()));
      devices();
    }
    /** a call from a controller: the round button (track call b9.3) or both lane-change buttons (R9); under yellow it can end the call (R10) */
    function callPress(e: SF.OxigenEvent, i: number) {
      const r = rules(),
        kind = e.type === 'trackcall' ? 'round' : 'lanes',
        pa = kind === 'round' && e.round === false;
      if (kind === 'round' && i >= 0) {
        pushWait.delete(i); // (held 0.5 s: a call, not a push)
        callAt.set(i, e.atMs);
        // (FF3) the press that ended a refuelling is not a call as well, and a press that comes only as a call ends it too
        if (endedRefuel(i, e)) return;
      }
      // (the Power Amplifier module) every press of the round button comes as a call: said once in the log. With push-to-pass by the button it is a
      // push while the race is green and the car has pushes left; else it is the call
      if (pa && !paSaid.has(e.id)) {
        paSaid.add(e.id);
        ctx.log('oxigen-pa', i, { id: e.id });
      }
      if (pa && i >= 0 && r.push === 'button' && ctx.phase() === 'running' && !ctx.flag() && pushesOf(i) > 0) {
        spend(i);
        push(i);
        return;
      }
      if (r.callWith !== 'either' && r.callWith !== kind) {
        ctx.log(kind === 'round' ? 'oxigen-trackcall-off' : 'oxigen-lanes-both', i, { id: e.id });
        return;
      }
      if (ctx.flag() === 'yellow' && r.callEnds !== 'director' && i >= 0 && ctx.resumeCall && ctx.resumeCall(i, r.callEnds)) {
        ctx.log('oxigen-resume', i, { id: e.id, by: r.callEnds });
        return;
      }
      if (ctx.flag() === 'red' && r.redEnds !== 'director' && i >= 0 && ctx.resumeRed) {
        const done = ctx.resumeRed(i, r.redEnds);
        if (done === 'yes') ctx.log('oxigen-restart', i, { id: e.id, by: r.redEnds });
        if (done !== 'no') return; // (too soon, or the lights are on already: that press does nothing more)
      }
      // the round button is the hand brake of an SCP-3 too: a car that stops in the pit lane calls nobody, and with "off the track" only a car that
      // is off the track calls (the maker's own advice, protocol 4.06 p. 9)
      const row = link.cars ? link.cars().find((c: SF.OxigenCarRow) => c.id === e.id) : null;
      if (row && row.inPit) {
        ctx.log('oxigen-trackcall-pit', i, { id: e.id });
        return;
      }
      if (r.callFrom === 'off' && (!row || row.onTrack !== false)) {
        ctx.log('oxigen-trackcall-ontrack', i, { id: e.id });
        return;
      }
      ctx.log('oxigen-trackcall', i, { id: e.id, ...(kind === 'lanes' ? { by: 'lanes' } : {}) });
      ctx.trackcall(i); // (the car of that controller: the call can name it; a controller of no car in this race calls for the whole race)
    }
    const paSaid = new Set<number>(),
      callAt = new Map<number, number>(), // (car index → its last call with the round button)
      refuelEnded = new Map<number, number>(); // (car index → when its round button ended its refuelling: that press does nothing more)
    const laneOf = (i: number) => {
      const c = carOf(i);
      return c ? c.lane : i;
    };
    const kers = rules().kers ? OR.kersOf(rules()) : null;
    const pushesOf = (i: number) => (kers ? (kers.full(laneOf(i)) ? 1 : 0) : (pushesLeft.get(laneOf(i)) ?? rules().pushCount));
    const spend = (i: number) => {
      if (kers) kers.use(laneOf(i));
      else pushesLeft.set(laneOf(i), pushesOf(i) - 1);
    };
    /** KERS charges while the race is green: a car that races on the track and is not boosting ("By lifting": its trigger released) */
    function charge(t: number) {
      const e = eng();
      if (!kers || !e || !Array.isArray(e.cars)) return;
      const green = ctx.phase() === 'running' && !ctx.flag() && !startYellow,
        lift = rules().kersLift;
      const lanes = (e.cars as (SF.Car | null)[]).flatMap((c, i) =>
        c &&
        green &&
        !c.done &&
        !c.retired &&
        !c.pitHold &&
        !inPitLane(i) &&
        !offAt.has(i) &&
        !((pushUntil.get(i) || 0) > t) &&
        (!lift || c.thr === 0)
          ? [c.lane]
          : []
      );
      for (const lane of kers.step(t, lanes))
        ctx.log(
          'kers-full',
          e.cars.findIndex((c: SF.Car | null) => c?.lane === lane),
          {}
        );
    }
    /** (race systems rework FF3) the round button of a car held for its refuelling ends it, the car leaves with what is in. True: this press (seen as
     * the button, as the track call it becomes when it is held, or both) is used up by that */
    function endedRefuel(i: number, e: SF.OxigenEvent) {
      const c = carOf(i),
        was = refuelEnded.get(i);
      if (c && c.holds && c.holds.refuel && ctx.refuelEnd) {
        if (ctx.refuelEnd(i)) {
          refuelEnded.set(i, e.atMs);
          ctx.log('oxigen-refuelend', i, { id: e.id });
        }
        return true;
      }
      if (was === undefined) return false;
      if (e.type === 'round' && e.atMs !== was) {
        refuelEnded.delete(i); // (a new press)
        return false;
      }
      return e.atMs - was < REFUEL_PRESS_MS;
    }
    /** a lane-change press (O15, counted per lap) or the round button (O14 A: a push after PUSH_WAIT_MS unless it becomes a call) */
    function buttonPress(e: SF.OxigenEvent, i: number) {
      if (i < 0 || !RACING.includes(ctx.phase())) return;
      const c = carOf(i);
      if (e.type === 'round') {
        if (endedRefuel(i, e) || callAt.get(i) === e.atMs) return; // (held long enough already in this record: it is the call)
        if (c && c.dev && c.dev.pit) return; // (the brake of an SCP-3 in the pit lane is no push)
        if (rules().push === 'button' && ctx.phase() === 'running' && !ctx.flag() && pushesOf(i) > 0) pushWait.set(i, tnow());
        return;
      }
      if (!c) return;
      const lc = (c.laneChanges = c.laneChanges || { up: 0, down: 0, perLap: [] }),
        n = c.laps.length;
      if (e.type === 'lane-up') lc.up++;
      else lc.down++;
      lc.perLap[n] = (lc.perLap[n] || 0) + 1;
      ctx.log('oxigen-lane', i, { id: e.id, dir: e.type === 'lane-up' ? 'up' : 'down', lap: n + 1, locked: lanesLocked });
      devices();
    }
    // (review QA1) a car in the pit lane: off the slot there it is no incident (no automatic call)
    const inPitLane = (i: number) => {
      const c = carOf(i);
      return (
        !!c &&
        ((c.blockAt !== null && c.blockAt !== undefined) ||
          (typeof IncidentLedger !== 'undefined' && IncidentLedger.inPitSince(c) !== null))
      );
    };
    /** the dongle says a car is in the pit lane and off the slot at once: it was picked up there (a second: not a loose braid) */
    const liftedInPit = (i: number, t: number) => {
      const from = offAt.get(i),
        c = carOf(i);
      return from !== undefined && t - from >= 1000 && !!(c && c.dev && c.dev.pit);
    };
    const liftSaid = new Set<number>();
    function offTrack(i: number, off: boolean, at: number) {
      if (!off) liftSaid.delete(i);
      if (off) offAt.set(i, at);
      else {
        offAt.delete(i);
        autoFired.delete(i);
      }
    }
    /** (R6, O16) a car driving itself reached the pit lane: its controller drives it again */
    function pitIn(i: number) {
      const id = sent.get(i);
      if (id === undefined) return;
      sent.delete(i);
      ctx.log('oxigen-sendpit', i, { id, on: false, why: 'pit-in' });
      if (rules().sendStop) pitHold.set(i, { id, at: tnow(), stage: 'roll' });
      else if (rules().pitLimit) pitHold.set(i, { id, at: tnow(), stage: 'leave' });
      limitCars(RACING.includes(ctx.phase())); // (its minimum speed back to car control's, 0 for most cars)
      devices();
    }
    // (raceextras.ts) how often each car lost its radio link or its power in this race. A car that comes off the slot, or stands in the pit lane
    // (lifted, repaired), always loses its power and finds its controller again: that says nothing about its link or its braids
    const radio = new Map<number, { what: 'lost' | 'power'; t: number }[]>(),
      backAt = new Map<number, number>();
    // (every heat has cars of its own: the numbers start again with them, and stay for the final check)
    let radioEng: unknown = null;
    function radioFresh() {
      const e = eng();
      if (e === radioEng) return;
      radioEng = e;
      radio.clear();
      backAt.clear();
    }
    function radioBack(i: number) {
      radioFresh();
      if (i >= 0) backAt.set(i, tnow());
    }
    const radioOf = (i: number, what: 'lost' | 'power') => (radio.get(i) || []).filter(x => x.what === what).length;
    function radioCount(i: number, what: 'lost' | 'power', phase: string) {
      radioFresh();
      if (i < 0 || phase !== 'running' || offAt.has(i) || carOf(i)?.dev?.pit || tnow() - (backAt.get(i) ?? -1e9) < 5000) return;
      // a chip that starts again finds its controller again too: that is one loss of power, not a weak link as well
      const l = radio.get(i) || [],
        near = (x: { t: number }) => tnow() - x.t < 3000;
      if (what === 'lost' && l.some(x => x.what === 'power' && near(x))) return;
      radio.set(i, [...(what === 'power' ? l.filter(x => x.what === 'power' || !near(x)) : l), { what, t: tnow() }]);
    }
    /** it comes off the slot now: what its radio said in the last second came from that (one record can hold both) */
    const radioOff = (i: number) =>
      radio.set(
        i,
        (radio.get(i) || []).filter(x => tnow() - x.t > 1000)
      );
    /** a car that was sent to the pit lane is out of it again (or rolled out of a short one): its driver has it back */
    function pitOut(i: number) {
      const h = pitHold.get(i);
      if (!h) return;
      pitHold.delete(i);
      ctx.log('oxigen-pithold', i, { id: h.id, on: false, why: 'pit-out' });
      limitCars(RACING.includes(ctx.phase()));
      devices();
    }
    /** Race Control lets a stopped car go: at the pit-lane speed until it is out of the pit lane */
    function letGo(i: number) {
      const h = pitHold.get(i);
      if (!h || h.stage === 'leave') return false;
      if (rules().pitLimit) h.stage = 'leave';
      else pitHold.delete(i);
      ctx.log('oxigen-pithold', i, { id: h.id, on: false, why: 'director' });
      return true;
    }
    /** every quarter second: the automatic call (O4), a push that ends (O14), a round press that stayed short (O14 A), the start frame (R12) */
    function tick(at?: number) {
      if (stopped) return;
      const t = at ?? tnow(),
        r = rules(),
        phase = ctx.phase();
      let change = false;
      if (phase === 'running' && ctx.flag() !== 'red' && autoOn())
        for (const [i, from] of offAt)
          if (!autoFired.has(i) && t - from >= r.autoMs && !inPitLane(i)) {
            autoFired.add(i);
            ctx.log('oxigen-autocall-fired', i, { ms: Math.round(t - from), act: r.autoAct });
            if (ctx.autoCall) ctx.autoCall(i, r.autoAct);
            else ctx.trackcall(i);
          }
      for (const [i, from] of pushWait)
        if (t - from >= PUSH_WAIT_MS) {
          pushWait.delete(i);
          if (pushesOf(i) > 0) {
            spend(i);
            push(i);
          }
        }
      for (const [i, until] of pushUntil)
        if (until <= t) {
          pushUntil.delete(i);
          change = true;
        }
      charge(t);
      for (const [i, h] of pitHold)
        if (h.stage === 'roll' && t - h.at >= rules().sendRollMs) {
          h.stage = 'stop';
          ctx.log('oxigen-pithold', i, { id: h.id, on: true });
          change = true;
        }
      for (const i of offAt.keys())
        if (!liftSaid.has(i) && ctx.phase() === 'running' && t - offAt.get(i)! >= 3000 && liftedInPit(i, t)) {
          liftSaid.add(i);
          ctx.log('oxigen-lifted', i, {});
          ctx.notice?.(
            `${carOf(i)?.driverName || 'Car ' + (i + 1)} was lifted out of the pit lane. oXigen still sees the car there: put it back in the pit lane and let it drive out.`
          );
        }
      if (startYellow && lastRace === 'run') change = true; // (the start frame went: now the flagged state)
      if (lastRace === 'run' && !buttonsOn() && !bringing && RACING.includes(ctx.phase())) change = true; // (R7: the start frame went, now state 15)
      if (bringing && allIn()) {
        bringing = false;
        ctx.log('oxigen-bringin', -1, { on: false, why: 'all in' });
        change = true;
      }
      minLapCars(RACING.includes(ctx.phase())); // (a controller said its version since the last sync: a reconnect)
      topSpeed();
      if (change) sync();
      else if (offAt.size || sent.size || pitHold.size || pushUntil.size || kers) devices();
      throttle();
      standstill(t);
      jumpCheck(t);
    }
    /** (race systems DP10) a jump start by car: a trigger over the setup's % (oxJumpPct, 15) while the lights count down. Once a countdown;
     * the race applies its rule when it starts (ctx.jumpStart → engine R.jumpStart, penaltyrules.ts) */
    const jumped = new Set<number>();
    function jumpCheck(t: number) {
      const e = eng();
      // (review DP6) only the lights before the first green: the restart lights after a red flag start nothing a jump start is given at
      if (ctx.phase() !== 'countdown' || (e && e.status && e.status !== 'ready')) {
        if (jumped.size) jumped.clear();
        return;
      }
      const su = (ctx.setup || {}) as Record<string, unknown>;
      if (!ctx.jumpStart || (su.oxJumpRule || 'drive') === 'none') return;
      const n = Number(su.oxJumpPct),
        pct = Number.isFinite(n) && n > 0 ? Math.min(100, n) : 15;
      for (const { i, row } of raceRows())
        if (!jumped.has(i) && row.online && typeof row.power === 'number' && (row.power / 127) * 100 > pct) {
          jumped.add(i);
          ctx.log('oxigen-jumpstart', i, { id: row.id, power: row.power, pct });
          ctx.jumpStart(i, t);
        }
    }
    /** (race systems) a car that stands still in the pit lane: the pit bit with the trigger at 0 for STAND_MS (nothing says that a car stands, and
     * one that only lifts still rolls), or the car held at 0 % (it cannot move).
     * Each change goes to the incident ledger (ctx.pitStand) */
    function standstill(t: number) {
      if (!ctx.pitStand) return;
      const racing = RACING.includes(ctx.phase()),
        now = new Set<number>();
      if (racing)
        for (const { i, row } of raceRows()) {
          const c = carOf(i),
            held = !!(c && c.ccLimit && c.ccLimit.pct === 0) || pitHold.get(i)?.stage === 'stop';
          const lifted = row.inPit && row.online && row.lastSeenAt !== null && (row.power === 0 || held);
          if (!lifted) liftedAt.delete(i);
          else {
            if (!liftedAt.has(i)) liftedAt.set(i, t);
            if (held || standing.has(i) || t - (liftedAt.get(i) as number) >= STAND_MS) now.add(i);
          }
        }
      else liftedAt.clear();
      for (const i of now)
        if (!standing.has(i)) {
          standing.add(i);
          ctx.pitStand(i, true, liftedAt.get(i) ?? t); // (from the moment the trigger was let go: the second of waiting counts)
        }
      for (const i of [...standing])
        if (!now.has(i)) {
          standing.delete(i);
          ctx.pitStand(i, false, t);
        }
    }
    const STAND_MS = 1000, // (three records of a controller)
      liftedAt = new Map<number, number>(); // (car index → since when its trigger is at 0 in the pit lane)
    const PUSH_WAIT_MS = 600,
      REFUEL_PRESS_MS = 3000; // (a press held to end a refuelling becomes a track call after 0.5 s, reported up to a second later)
    // the cars of the race on the dongle: { i, row }
    const raceRows = () => {
      const e = eng(),
        rows = link.cars ? link.cars() : [];
      const out: { i: number; row: SF.OxigenCarRow }[] = [];
      if (!e || !Array.isArray(e.cars)) return out;
      for (const row of rows) {
        const i = indexOf(row.id);
        if (i >= 0 && e.cars[i]) out.push({ i, row });
      }
      return out;
    };
    const allIn = () => {
      const l = raceRows();
      return l.length > 0 && l.every(x => x.row.inPit || !x.row.online);
    };
    /** what the rules do now, for Race Control */
    function status(): SF.OxigenRulesStatus {
      const r = rules(),
        phase = ctx.phase(),
        l = raceRows(),
        onTrack = l.filter(x => x.row.online && x.row.onTrack && !x.row.inPit).length,
        t = tnow();
      const pct = (v: number) => Math.round((v / 255) * 100);
      return {
        racing: RACING.includes(phase),
        paced: paceOn,
        pacePct: pct(paceNow()),
        lanesLocked,
        laneButtons: buttonsOn(),
        auto: { on: autoOn(), ms: r.autoMs },
        startYellow,
        power: livePower ?? 100,
        setPower: 100,
        pit: r.pitLimit ? Math.round(r.pitPct) : null,
        push: r.push,
        pushField: r.pushField,
        bringPct: r.bringPct,
        bringIn: {
          can:
            !RACING.includes(phase) &&
            phase !== 'ready' &&
            !!link.connected &&
            onTrack > 0 &&
            onTrack === l.filter(x => x.row.online).length,
          on: bringing,
          onTrack
        },
        sent: [...sent.keys()],
        radio: (radioFresh(), raceRows()).map(({ i, row }) => ({
          i,
          lost: radioOf(i, 'lost'),
          power: radioOf(i, 'power'),
          ctl: row.fwController || '',
          car: row.fwCar || ''
        })),
        sendPct: sendPct(),
        held: [...pitHold].map(([i, h]) => ({ i, leaving: h.stage === 'leave' })),
        offTrack: [...offAt].map(([i, from]) => ({
          i,
          num: (carOf(i)?.lane ?? i) + 1,
          ms: t - from,
          ...(liftedInPit(i, t) ? { pit: true } : {})
        }))
      };
    }
    /** a Race Control action (R4, O4, R7, R6, O5 per car, O16) -> done? */
    function act(name: string, arg?: unknown): boolean {
      const phase = ctx.phase(),
        racing = RACING.includes(phase);
      const a = (arg || {}) as { i?: number; pct?: number | null; on?: boolean };
      if (name === 'power' && racing) {
        const v = arg === null || arg === undefined || arg === '' ? null : Math.max(0, Math.min(100, Number(arg)));
        livePower = v === null || v >= 100 ? null : v;
        ctx.log('oxigen-power', -1, { pct: livePower ?? 100, lap: leaderLaps() + 1, live: true });
      } else if (name === 'auto') {
        liveAuto = !!arg;
        ctx.log('oxigen-autocall', -1, { on: autoOn(), ms: rules().autoMs, live: true });
      } else if (name === 'laneButtons') liveButtons = !!arg;
      else if (name === 'send' && racing && Number.isInteger(a.i)) {
        const id = idOf(a.i!);
        if (!id) return false;
        if (pitHold.has(a.i!)) return false; // (it is there)
        sent.set(a.i!, id);
        ctx.log('oxigen-sendpit', a.i!, { id, on: true, pct: sendPct() });
        if (carOf(a.i!)?.dev?.pit) pitIn(a.i!); // (it is in the pit lane already: it stops there)
      } else if (name === 'sendPct' && racing && Number.isFinite(Number(arg)) && Number(arg) > 0) {
        liveSend = Math.max(5, Math.min(100, Math.round(Number(arg))));
        ctx.log('oxigen-sendspeed', -1, { pct: liveSend });
      } else if (name === 'letgo' && Number.isInteger(a.i)) {
        if (!letGo(a.i!)) return false;
      } else if (name === 'sendback' && Number.isInteger(a.i)) {
        const id = sent.get(a.i!);
        // (stopped there: it leaves at the pit-lane speed; leaving already: free at once, for a car whose pit exit was never seen)
        if (id === undefined && (letGo(a.i!) || pitHold.delete(a.i!))) {
          sync();
          return true;
        }
        if (id === undefined) return false;
        sent.delete(a.i!); // (sync below: limitCars sends car control's minimum speed again)
        ctx.log('oxigen-sendpit', a.i!, { id, on: false, why: 'director' });
      } else if (name === 'carPit' && Number.isInteger(a.i)) {
        const id = idOf(a.i!);
        if (!id) return false;
        // (sync below: limitCars sends the lower of it and car control's; none: back to car control's, under the global limit)
        if (a.pct === null || a.pct === undefined) carPit.delete(id);
        else carPit.set(id, OR.value(a.pct));
        ctx.log('oxigen-carpit', a.i!, { id, pct: a.pct ?? null });
      } else if (name === 'bring' && status().bringIn.can) {
        bringing = true;
        ctx.log('oxigen-bringin', -1, { on: true, speed: rules().bringPct });
      } else if (name === 'bringstop' && bringing) {
        bringing = false;
        ctx.log('oxigen-bringin', -1, { on: false, why: 'director' });
      } else return false;
      sync();
      return true;
    }
    const rulesMs = bo.rulesMs ?? 250;
    let rulesTimer: ReturnType<typeof setInterval> | null = null;
    if (rulesMs > 0 && typeof setInterval !== 'undefined') {
      rulesTimer = setInterval(() => tick(), rulesMs);
      const t = rulesTimer as unknown as { unref?: () => void };
      if (typeof t.unref === 'function') t.unref();
    }
    sync();
    return {
      sync,
      rules: status,
      act,
      tick,
      power(on: boolean) {
        power = !!on;
        sync();
      },
      ready: () => !!link.connected && !!link.synced,
      counts: () => ({ ...counts }),
      // (R5) Race Control's car panel: one car by hand, the brake of every car, the slots a car uses (carcontrolui.ts)
      carControl: {
        setManual(i: number, patch: Partial<SF.CarManual> | null) {
          const c = carOf(i);
          if (!c || !CC.setManual(c, patch)) return false;
          ctx.log('carcontrol-manual', i, { ...CC.manualOf(c) });
          for (const k of [...fullSaid]) if (k.startsWith(idOf(i) + ':')) fullSaid.delete(k); // (a value cleared may free a slot: said again if not)
          sync();
          return true;
        },
        brakeAll: brakeAllPct,
        setBrakeAll(pct: number) {
          const v = Math.max(0, Math.min(100, Math.round(Number(pct))));
          if (!Number.isFinite(v) || v === brakeAllPct()) return false;
          brakeAllLive = v;
          ctx.log('carcontrol-brakeall', -1, { pct: v });
          sync();
          return true;
        },
        slotsOf(i: number) {
          const id = idOf(i),
            codes = id !== null && link.slotsOf ? link.slotsOf(id) : [];
          return { used: codes.length, codes, id };
        }
      } as SF.DeviceCarControl,
      off() {
        if (stopped) return;
        stopped = true;
        if (resendTimer !== null) clearInterval(resendTimer);
        resendTimer = null;
        if (rulesTimer !== null) clearInterval(rulesTimer);
        rulesTimer = null;
        // (race rules) every car its own driver's again: no minimum speed, no global herding (limitCars below sends each car's neutral values)
        if (bringSent && link.globalCommand) link.globalCommand('minSpeed', 0);
        sent.clear();
        pitHold.clear();
        carPit.clear();
        offEvent();
        offStatus();
        held.length = 0;
        rampStop();
        limitCars(false); // (every car at full speed again)
        brakeAllCars(false);
        if (ghost && ghostSent !== null && link.carCommand && link.carCommand(ghost.address, 'minSpeed', 0))
          link.carCommand(ghost.address, 'maxSpeed', 255); // (the ghost stands; its controller drives its car again)
        link.setState({ race: opts().idle === 'free' ? 'free' : 'stop' }); // (no race: the cars stop, or drive freely if asked for)
      }
    };
  }

  const api = {
    KEEPALIVE_MS,
    MIN_GAP_MS,
    VERSION_TIMEOUT_MS,
    SERIAL,
    options,
    refusal,
    createLink,
    stateFor,
    bindRace,
    link: createLink()
  };
  // the window closes: STOP first (section 2: the dongle has no timeout)
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('beforeunload', () => api.link.emergencyStop());
  root.OxigenLink = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var OxigenLink: typeof OxigenLinkLib;
