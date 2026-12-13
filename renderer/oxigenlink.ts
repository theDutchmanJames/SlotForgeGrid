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
      pit: o.pit === 'exit' || o.pit === 'none' ? o.pit : 'entry',
      maxSpeed: speed(o.maxSpeed, 255),
      paceSpeed: speed(o.paceSpeed, 128),
      pauseLaps: o.pauseLaps === 'count' ? 'count' : 'drop',
      idle: o.idle === 'free' ? 'free' : 'stop',
      lapTime: o.lapTime === 'field' ? 'field' : 'timer'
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
      versionWait: ((v: { major: number; minor: number; text: string } | 'activenot' | null) => void) | null = null;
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
      lapTime: 'timer' as 'timer' | 'field',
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
    const cmds: { id: number; code: SF.OxigenCommandName; value: number; left: number }[] = [];
    // the current state, now (the pause between frames is kept by setState); with the next car command, if one waits
    function flush() {
      if (flushTimer !== null) clearTimeout(flushTimer);
      flushTimer = null;
      if (!link.synced) return;
      // (review, OPP §4) Start after Stop clears the dongle's command queues: the frame that starts carries no car command, which would be lost
      const startAfterStop = lastRace === 'stop' && link.tx.race === 'run',
        one = startAfterStop ? null : cmds[0] || null;
      let bytes: Uint8Array;
      try {
        bytes = P.encodeTx(one ? { ...link.tx, global: null, individual: { id: one.id, code: one.code, value: one.value } } : link.tx);
      } catch (x) {
        link.note((one ? 'a car command that cannot be sent: ' : 'a state that cannot be sent: ') + (x as Error).message);
        if (!one) return;
        cmds.shift();
        if (cmds.length) flushTimer = setTimeout(flush, gapMs);
        return;
      }
      lastSent = bytes;
      lastSentAt = now();
      trackers.setRaceState(link.tx.race); // (Start after Stop zeroes the dongle: the trackers restart with it)
      lastRace = link.tx.race;
      write(bytes);
      if (!one && cmds.length) flushTimer = setTimeout(flush, gapMs); // (the commands that wait follow the start frame)
      if (one) {
        cmds.shift();
        if (--one.left > 0) cmds.push(one);
        if (cmds.length) flushTimer = setTimeout(flush, gapMs);
        else if (!same(lastSent, P.encodeTx(link.tx))) flushTimer = setTimeout(flush, gapMs); // (the plain state follows the last command)
      }
    }
    /** (SlotForge Grid) a command for one car (its controller ID 1–39): its top speed, brake, pit speed …; a newer one for the same car and
     * command replaces one that waits. Sent in the next frames, CAR_REPEAT times. False: not connected (nothing is kept). */
    function carCommand(id: number, code: SF.OxigenCommandName, value: number) {
      if (!link.synced) return false;
      const c = { id, code, value, left: CAR_REPEAT },
        i = cmds.findIndex(x => x.id === id && x.code === code);
      if (i >= 0) cmds[i] = c;
      else cmds.push(c);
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
      link.opening = true;
      link.error = '';
      link.warning = '';
      link.version = null;
      link.virtual = !!(o.virtual || p.virtual);
      const pi = p.getInfo ? p.getInfo() : {};
      link.portInfo = { ...pi, ...(o.name ? { portName: o.name } : {}) };
      link.lapTime = o.lapTime === 'field' ? 'field' : 'timer';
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
    /** STOP to the dongle, then the port closed (the dongle has no timeout: without STOP the cars keep driving) */
    async function close() {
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
          await write(stopFrame());
          sys('STOP sent before closing');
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
            firmware: s.firmware ? s.firmware.text : '',
            lastSeenAt: s.lastSeenAt,
            lastLapMs: c ? c.lastLapMs : null,
            glitches: s.glitches,
            resets: c ? c.resets : 0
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
   * slot ID - 1 (controller 1 = Car 1, the default pairing) when that car has no address of its own. Laps that arrive while the race is paused are held; on resume they are added
   * (pauseLaps 'count') or left out with a counter on the race screen (the default). Laps without a record of their own (the total jumped) are
   * credited, marked invalid, and said. The race state goes to the dongle on every sync().
   */
  function bindRace(
    link: SF.OxigenRaceLink,
    ctx: SF.DeviceRaceContext,
    getOptions: () => SF.OxigenOptions | null | undefined = () => null,
    bo: { resendMs?: number } = {}
  ) {
    const opts = () => options(getOptions());
    let power = true,
      raced = false,
      stopped = false,
      paceOn = false;
    const held: { i: number; id: number; laps: number; measuredMs: number | null; at: number }[] = [];
    const counts: SF.OxigenRaceCounts = { held: 0, dropped: 0, added: 0, missed: 0 };
    const unpaired = new Set<number>(),
      lowBattery = new Set<number>();
    // (phase 7) the ghost car: a controller whose car drives at the minimum speed the race sets (ctx.ghost); it is never a car of the race
    const ghost = ctx.ghost && ctx.ghost.drive === 'oxigen' ? ctx.ghost : null;
    let ghostSent: number | null = null;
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
    function credit(i: number, e: SF.OxigenEvent, n: number, lastMs: number | null) {
      if (n <= 1) {
        ctx.crossCar(i, e.atMs, false, lastMs && lastMs > 0 ? { measuredMs: lastMs } : undefined);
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
      const i = indexOf(e.id);
      if (i < 0) {
        if (!unpaired.has(e.id)) {
          unpaired.add(e.id);
          ctx.log('oxigen-unpaired', -1, { id: e.id, laps: e.laps });
          if (RACING.includes(ctx.phase())) say(`controller ${e.id} drove a lap, but no car in this race is paired with it.`);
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
        credit(i, e, 1, null);
        return;
      }
      if (n === 1) {
        if (e.resetLap) ctx.log('oxigen-reset-lap', i, { id: e.id, laps: e.laps });
        credit(i, e, 1, e.lapMs ?? null);
        return;
      }
      credit(i, e, n, e.fieldMs ?? null);
    }
    const offEvent = link.on((e: SF.OxigenEvent) => {
      if (stopped) return;
      const phase = ctx.phase();
      if (e.type === 'lap') return lap(e);
      const i = indexOf(e.id);
      if (e.type === 'pit-in' || e.type === 'pit-out') {
        if (i >= 0) ctx.log('oxigen-pit', i, { id: e.id, inPit: e.type === 'pit-in' }); // (the pit-lane calls, audiocalls.ts)
        if (i >= 0) ctx.pitEdge(i, e.type === 'pit-in', e.atMs);
      } else if (e.type === 'trackcall') {
        ctx.log('oxigen-trackcall', i, { id: e.id });
        ctx.trackcall(i); // (the car of that controller: the call can name it; a controller of no car in this race calls for the whole race)
      } else if (e.type === 'offline') {
        ctx.log('oxigen-offline', i, { id: e.id });
        if (i >= 0 && RACING.includes(phase)) say(`controller ${e.id} sent nothing for 15 seconds: it is switched off or out of range.`);
      } else if (e.type === 'online') {
        if (i >= 0 && RACING.includes(phase)) ctx.log('oxigen-online', i, { id: e.id });
      } else if (e.type === 'reset' || e.type === 'link') {
        ctx.log('oxigen-' + e.type, i, { id: e.id });
        if (i >= 0 && RACING.includes(phase) && e.type === 'reset') say(`controller ${e.id} was reset; its next lap has no lap time.`);
      } else if (ghost && e.id === ghost.address && (e.type === 'off-track' || e.type === 'on-track')) {
        ghost.deslot(e.type === 'off-track'); // (it stands until it is back: ghostSpeed below)
        ghostSpeed(RACING.includes(phase));
      } else if (e.type === 'off-track' || e.type === 'on-track') {
        if (i >= 0 && RACING.includes(phase)) ctx.log('oxigen-' + e.type, i, { id: e.id }); // (the deslot calls, audiocalls.ts)
        if (i >= 0 && e.type === 'off-track' && phase === 'running' && ctx.deslot) ctx.deslot(i, e.atMs); // (the Damage System's deslot points)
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
      if (e.type === 'online' || e.type === 'offline' || e.type === 'battery-low' || e.type === 'battery-ok') devices();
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
          low: !!r && (r.batteryLow || lowBattery.has(r.id))
        };
        const was = c.dev;
        if (!was || was.kind !== dev.kind || was.link !== dev.link || was.ago !== dev.ago || was.low !== dev.low) c.dev = dev;
      });
    }
    const offStatus = link.onStatus((on: boolean) => {
      if (stopped) return;
      if (!on) {
        if (RACING.includes(ctx.phase()))
          ctx.timingFault(
            'oXigen dongle',
            'the connection was lost. The cars keep the last state they were sent and may still be driving: stop them at the track. Reconnect the dongle in App Settings, Timing Hardware, then restart the race.'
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
      minLapSent = null;
      minLapOn = false;
      ghostSent = null;
    }
    function sync() {
      if (stopped) return;
      const phase = ctx.phase(),
        flag = ctx.flag(),
        o = opts();
      if (phase === 'running') raced = true;
      else if (!RACING.includes(phase)) raced = false;
      const race = stateFor(phase, flag, power, raced);
      if (lastRace === 'stop' && (race === 'run' || race === 'flag')) forget();
      lastRace = race;
      link.setState({ race, pit: o.pit, maxSpeed: race === 'flag' ? o.paceSpeed : o.maxSpeed });
      // (SlotForge Grid) the pace speed the dongle holds every car at under yellow, for the Pace widget on every screen (oXigen has no pace car)
      if ((race === 'flag') !== paceOn) {
        paceOn = race === 'flag';
        ctx.log('oxigen-pace', -1, { on: paceOn, speed: o.paceSpeed });
      }
      devices();
      limitCars(RACING.includes(phase));
      minLapCars(RACING.includes(phase));
      ghostSpeed(RACING.includes(phase));
      if (phase === 'running' && flag !== 'red' && power) release(true);
      else if (!RACING.includes(phase) && held.length) release(false); // (the race ended in the pause)
    }
    // (SlotForge Grid, car control) each car's top speed from the race systems (renderer/carcontrol.ts): a car command when it changes, a line in
    // the race log with the reasons, and full speed again for every car when the race is over. 255 = no limit of its own. [?] Whether the car's
    // own top speed is a share of the dongle's Max speed or a second cap: with Max speed at 255 (the default) both are the same.
    const limited = new Map<number, number>(); // controller ID → the value it was sent
    function limitCars(racing: boolean) {
      if (!link.carCommand) return;
      const e = eng(),
        cc = racing && e ? CC.options(ctx.setup) : null;
      // (a car paired with a controller is reached by that one only, not also by the controller of its slot)
      // (with car control off only a held Service Stop and a Time Token car without time limit a car: carcontrol.ts 'pithold', 'token')
      const paired = new Set<number>();
      if (cc) for (let id = 1; id <= P.MAX_ID; id++) if (ctx.addressIndex(id) >= 0) paired.add(ctx.addressIndex(id));
      for (let id = 1; id <= P.MAX_ID; id++) {
        if (ghost && id === ghost.address) continue; // (the ghost's speed is ghostSpeed's)
        const direct = cc ? ctx.addressIndex(id) : -1,
          i = direct >= 0 ? direct : cc && !paired.has(indexOf(id)) ? indexOf(id) : -1,
          lim = i >= 0 ? CC.limitOf(e.cars[i], cc!, ctx.tokenState ? ctx.tokenState(i) : null) : null,
          value = lim ? CC.speedValue(lim.pct) : 255,
          was = limited.has(id) ? limited.get(id)! : 255;
        if (value === was) continue;
        if (!link.carCommand(id, 'maxSpeed', value)) continue;
        if (value === 255) limited.delete(id);
        else limited.set(id, value);
        if (i >= 0 && lim)
          ctx.log('carcontrol-limit', i, { id, pct: lim.pct, why: lim.why.map(w => w.src), was: Math.round((was / 255) * 100) });
      }
    }
    // (SlotForge Grid) the track's minimum lap time goes to the cars of the race (command 7, dongle firmware 4.15+, OPP section 4): a shorter lap is
    // held by the controller and added to the next one, so the race never sees it. Sent once a race, when it starts; older firmware is said once.
    let minLapSent: number | null = null,
      minLapOn = false; // (it went to the cars: the round-robin re-send sends it too)
    function minLapCars(racing: boolean) {
      if (!racing || !link.carCommand || !ctx.minLapMs || minLapSent !== null) return;
      const value = P.minLapValue(ctx.minLapMs()),
        v = link.version;
      if (!v) return; // (not connected yet: the next sync sends it)
      minLapSent = value;
      if (v.major < 4 || (v.major === 4 && v.minor < 15)) {
        if (value > 0) {
          ctx.log('oxigen-minlap', -1, { value, sent: false, firmware: v.text });
          say(
            `the dongle (firmware ${v.text}) has no minimum lap time: 4.15 or later holds a lap shorter than ${value / 10} s. Laps under 0.8 s are still dropped.`
          );
        }
        return;
      }
      for (let id = 1; id <= P.MAX_ID; id++) {
        if (ghost && id === ghost.address) continue;
        if (ctx.addressIndex(id) >= 0 || indexOf(id) >= 0) link.carCommand(id, 'minLap', value);
      }
      minLapOn = value > 0;
      ctx.log('oxigen-minlap', -1, { value, sent: true });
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
      if (v === ghostSent) return;
      if (!link.carCommand(ghost.address, 'minSpeed', P.minSpeedValue(v))) return;
      link.carCommand(ghost.address, 'maxSpeed', v > 0 ? 255 : 0);
      ctx.log('ghost-speed', -1, { id: ghost.address, speed: v });
      ghostSent = v;
    }
    // (review, OPP §4 "Sending limits") every few seconds one car's limits again, round robin, so a command the dongle lost heals itself
    let turn = 0;
    function resend() {
      if (stopped || !link.connected || !link.carCommand || !RACING.includes(ctx.phase())) return;
      const jobs: [number, SF.OxigenCommandName, number][] = [];
      for (const [id, v] of limited) jobs.push([id, 'maxSpeed', v]);
      if (minLapOn && minLapSent !== null)
        for (let id = 1; id <= P.MAX_ID; id++)
          if (!(ghost && id === ghost.address) && (ctx.addressIndex(id) >= 0 || indexOf(id) >= 0)) jobs.push([id, 'minLap', minLapSent]);
      if (ghost && ghostSent !== null) {
        jobs.push([ghost.address, 'minSpeed', P.minSpeedValue(ghostSent)]);
        jobs.push([ghost.address, 'maxSpeed', ghostSent > 0 ? 255 : 0]);
      }
      if (!jobs.length) return;
      const [id, code, value] = jobs[turn++ % jobs.length];
      link.carCommand(id, code, value);
    }
    const resendMs = bo.resendMs ?? RESEND_MS;
    let resendTimer: ReturnType<typeof setInterval> | null = null;
    if (resendMs > 0 && typeof setInterval !== 'undefined') {
      resendTimer = setInterval(resend, resendMs);
      const t = resendTimer as unknown as { unref?: () => void };
      if (typeof t.unref === 'function') t.unref(); // (Node: a test that forgets off() still ends)
    }
    sync();
    return {
      sync,
      power(on: boolean) {
        power = !!on;
        sync();
      },
      ready: () => !!link.connected && !!link.synced,
      counts: () => ({ ...counts }),
      off() {
        if (stopped) return;
        stopped = true;
        if (resendTimer !== null) clearInterval(resendTimer);
        resendTimer = null;
        offEvent();
        offStatus();
        held.length = 0;
        limitCars(false); // (every car at full speed again)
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
