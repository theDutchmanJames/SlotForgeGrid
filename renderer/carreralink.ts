// SlotForge Grid, phase 3 (Carrera): the serial link to a Carrera Digital 124/132 Control Unit (CU 30352) through the PC-Unit 30349, without any UI.
// Web Serial at 19200 8N1 (Carrera_PC_Protocol.md section 2.1). The rules of Timing_Integration_Plan.md "Design principles":
// - ONE scheduler owns the link and has at most one request in flight. '?' is sent whenever the link is idle; a timer record is followed by the
//   next poll at once (the CU keeps only 8 crossings: a stalled poll loses laps), a status record (the ring is empty) lets one queued command go.
// - commands come only from the allow-list (CarreraProtocol.encode throws for anything else); a command with a key replaces the queued one with
//   the same key (J words are coalesced, never queued up), and one that waited too long goes after the next reply anyway
// - a request without an answer is given up after replyMs; no valid frame for watchdogMs (2 s on serial) is a lost link: the port is let go
//   and the page reconnects. The event tracker is kept over a reconnect (a crossing the CU still had is not counted twice)
// - frames in both directions go into a capture log (Hardware.line), saved with Hardware.capture. The polls and the status replies that did not
//   change are left out of the log (a hundred a second), and counted
// - (C7) the CU keeps ONE pending key and reads it every 75 ms [FW §2, §6.2 T]: two key presses go at least KEY_GAP_MS (250 ms) apart, and
//   none while the CU saves (its keys are ignored then)
// - (EEPROM saves) a programming word that makes the CU save (J 0/1/3 to cars 1-6, J 2 to cars 1-4) is refused while its start lights are on:
//   the save aborts the start sequence [FW §2 "Transitions", §5.4]. An answered one is a 'save' event (the pace car went in) and keys wait 1.6 s
// Works with any Web Serial port, and with CarreraSim's asPort(), so it is tested in Node. (Phase 7) AppConnect over Bluetooth is a port too
// (carrerable.ts, transport 'ble'): the Bluetooth framing, a longer reply time and a 3.5 s watchdog (AppConnect can freeze with the link up).
const CarreraLinkLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const P: typeof CarreraProtocolLib = typeof module !== 'undefined' ? require!('./carreraprotocol.js') : root.CarreraProtocol;
  const H: typeof HardwareLib = typeof module !== 'undefined' ? require!('./hardware.js') : root.Hardware;
  type Done = (ok: boolean) => void;
  type Queued = { cmd: SF.CarreraCommand; key: string; at: number; done: Done };
  type Status = { start: number; fuel: number[]; pitMask: number; mode: number; display: number; extra: number | null };
  const errText = (x: unknown) => {
    const e = x as Error;
    return (e && (e.name && e.name !== 'Error' ? e.name + ': ' : '') + (e.message || String(e))) || 'unknown error';
  };

  function createLink(
    o: {
      now?: () => number;
      /** a request without any answer for this long is given up (ms) */
      replyMs?: number;
      /** no valid frame for this long: the link is lost (ms; 2 s on serial, plan principle 8) */
      watchdogMs?: number;
      /** the same two on Bluetooth (AppConnect 30369): a slower link, and it can freeze while connected (ms) */
      bleReplyMs?: number;
      bleWatchdogMs?: number;
      /** how long the version answer may take at connect (ms) */
      versionMs?: number;
      /** the pause after a status reply before the next poll (ms): the ring is empty then */
      idleMs?: number;
      /** a queued command that waited this long goes after the next reply, even while timer records keep coming (ms) */
      commandWaitMs?: number;
      /** the lines of the capture log kept (the oldest go first) */
      kept?: number;
    } = {}
  ) {
    const now = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    const opt = {
      replyMs: o.replyMs ?? 300,
      watchdogMs: o.watchdogMs ?? 2000,
      bleReplyMs: o.bleReplyMs ?? 500,
      bleWatchdogMs: o.bleWatchdogMs ?? 3500,
      versionMs: o.versionMs ?? 1500,
      idleMs: o.idleMs ?? 10,
      commandWaitMs: o.commandWaitMs ?? 250,
      kept: o.kept ?? 20000
    };
    const events = new Set<(e: SF.CarreraEvent) => void>(),
      statuses = new Set<() => void>();
    const tracker = new P.EventTracker();
    let transport: SF.CarreraTransport = 'serial',
      framer = P.createFramer(transport);
    const ble = () => transport === 'ble';
    let lastKeyAt = -1e9,
      saveUntil = 0,
      rxBytes = 0; // (bytes read while opening: a CU stuck in its update mode may answer something that is not a version, C24)
    const isKey = (c: SF.CarreraCommand) => c.cmd === 'press' || c.cmd === 'cukey';
    const keyReadyAt = () => Math.max(lastKeyAt + P.KEY_GAP_MS, saveUntil);
    let port: any = null, // any: a Web Serial port (no DOM types yet) or CarreraSim's stand-in
      reader: any = null, // any: the port's stream reader
      loop: Promise<void> | null = null,
      gen = 0,
      queue: Queued[] = [],
      inFlight: { cmd: SF.CarreraCommand; at: number; done: Done | null } | null = null,
      lastWasStatus = false,
      lastFrameAt = 0,
      lastStatusRaw = '',
      pending = 0, // (requests written and not answered or given up)
      versionWait: ((ok: boolean) => void) | null = null,
      pumpTimer: ReturnType<typeof setTimeout> | null = null,
      checkTimer: ReturnType<typeof setInterval> | null = null;

    const report = (set: Set<(v: any) => void>, v?: unknown) => {
      // any: the listeners of one set take the same value
      for (const f of set) {
        try {
          f(v);
        } catch (x) {
          note('ERROR in a listener: ' + errText(x)); // (a listener never stops the link)
        }
      }
    };
    const notify = () => report(statuses);

    // ---- the capture log ----
    const secs = () => ((now() - link.t0) / 1000).toFixed(3).padStart(9);
    function push(text: string) {
      link.lines.push(text);
      if (link.lines.length > opt.kept) link.omitted += link.lines.splice(0, Math.max(1, Math.floor(opt.kept / 10))).length;
    }
    function note(text: string) {
      push(`${secs()}  NOTE  ${text}`);
    }
    const logBytes = (dir: string, bytes: Uint8Array, remark?: string) => push(H.line(now() - link.t0, dir, bytes, remark));

    // ---- what the link is ----
    const link = {
      connected: false,
      opening: false,
      /** the link was lost (not closed by the person): the page reconnects */
      lost: false,
      lostAt: null as number | null,
      /** the times of the last gap: from the link being lost to it being back (host ms), for "laps may have been lost" */
      gap: null as { from: number; to: number } | null,
      reconnects: 0,
      version: '',
      versionInfo: null as SF.CarreraVersionInfo | null,
      /** the last status record */
      status: null as Status | null,
      error: '',
      name: '',
      info: {} as Record<string, unknown>,
      t0: now(),
      lines: [] as string[],
      omitted: 0,
      counts: { sent: 0, polls: 0, frames: 0, invalid: 0, timeouts: 0, unknown: 0, quiet: 0, coalesced: 0, late: 0, saves: 0, refused: 0 },
      /** (C24) the last open failed: 'silent' (no byte at all: off, unplugged, or stuck in its update mode), 'garbled' (bytes, but no version) */
      openFailure: '' as '' | 'silent' | 'garbled',
      /** (C7) when the next key press can go (host ms): 250 ms after the last one, and after a save */
      get keyReadyAt() {
        return keyReadyAt();
      },
      /** (EEPROM saves) the CU saves its settings until this time (host ms) */
      get savingUntil() {
        return saveUntil;
      },
      /** the most requests that were ever in flight at once (the scheduler's promise: 1) */
      maxInFlight: 0,
      tracker,
      get port() {
        return port;
      },
      /** 'serial' (the PC-Unit) or 'ble' (AppConnect), from the port last opened */
      get transport() {
        return transport;
      },
      get queued() {
        return queue.length;
      },
      get busy() {
        return !!inFlight;
      },
      on(f: (e: SF.CarreraEvent) => void) {
        events.add(f);
        return () => {
          events.delete(f);
        };
      },
      onStatus(f: () => void) {
        statuses.add(f);
        return () => {
          statuses.delete(f);
        };
      },
      open,
      close,
      send,
      note
    };

    // ---- writing ----
    async function write(cmd: SF.CarreraCommand) {
      const p = port,
        bytes = P.frame(cmd, transport);
      if (cmd.cmd !== 'poll') logBytes('->', bytes);
      const w = p.writable.getWriter();
      try {
        await w.write(bytes);
      } finally {
        w.releaseLock();
      }
    }
    // one request on the link: nothing else goes until it is answered or given up
    function dispatch(cmd: SF.CarreraCommand, done: Done | null) {
      if (inFlight || !port || !port.writable) {
        if (done) done(false);
        return;
      }
      inFlight = { cmd, at: now(), done };
      if (isKey(cmd)) lastKeyAt = inFlight.at;
      pending++;
      link.maxInFlight = Math.max(link.maxInFlight, pending);
      if (cmd.cmd === 'poll') link.counts.polls++;
      else link.counts.sent++;
      const g = gen;
      write(cmd).catch(x => {
        if (g === gen) lose('Could not write to the port: ' + errText(x));
      });
    }
    // the scheduler: one queued command after a status record (or after waiting long enough), else a poll
    function pump() {
      if (!link.connected || inFlight) return;
      const first = queue[0];
      // (C7) a key waits for its gap (a poll goes meanwhile, and the scheduler comes back for it)
      if (first && isKey(first.cmd) && now() < keyReadyAt()) {
        dispatch({ cmd: 'poll' }, null);
        return;
      }
      if (first && (lastWasStatus || now() - first.at >= opt.commandWaitMs)) {
        queue.shift();
        lastWasStatus = false;
        dispatch(first.cmd, first.done);
      } else dispatch({ cmd: 'poll' }, null);
    }
    function schedule(ms: number) {
      if (pumpTimer !== null) return;
      pumpTimer = setTimeout(() => {
        pumpTimer = null;
        pump();
      }, ms);
    }
    // a command for the CU: from the allow-list only (encode throws for anything else). key: a later command with the same key replaces this one
    // while it waits (coalesced). -> answered (true), or not sent / refused / no answer (false)
    function send(cmd: SF.CarreraCommand, key = ''): Promise<boolean> {
      P.encode(cmd); // (throws: not on the allow-list)
      if (!link.connected) return Promise.resolve(false);
      const vi = link.versionInfo;
      if (cmd.cmd === 'press' && vi && !vi.keys) {
        note(`not sent: ${P.encode(cmd)} (firmware ${vi.version} has no PC keys; 3.31 or newer is needed)`);
        return Promise.resolve(false);
      }
      if ((cmd.cmd === 'word' || cmd.cmd === 'program') && vi && !vi.words) {
        note(`not sent: ${P.encode(cmd)} (hardware ${vi.hardware} ignores J words)`);
        return Promise.resolve(false);
      }
      if (cmd.cmd === 'throttle' && (!vi || !vi.throttle)) {
        note(`not sent: ${P.encode(cmd)} (host throttle needs firmware 3.38 or 3.39)`); // (phase 7: the smart ghost)
        return Promise.resolve(false);
      }
      if (cmd.cmd === 'cukey' && vi && !vi.keys) {
        note(`not sent: ${P.encode(cmd)} (firmware ${vi.version} has no PC keys; 3.31 or newer is needed)`);
        return Promise.resolve(false);
      }
      // (EEPROM saves) never a saving word while the start lights are on: it would abort the start
      if (cmd.cmd === 'program' && P.forcesSave(P.PROGRAM_WORDS[cmd.setting], cmd.address) && link.status && link.status.start !== 0) {
        link.counts.refused++;
        note(
          `not sent: ${P.encode(cmd)} (the start lights are on: this word makes the Control Unit save for 1.5 s, which would abort its start)`
        );
        return Promise.resolve(false);
      }
      return new Promise<boolean>(res => {
        const at = now();
        const same = key ? queue.find(q => q.key === key) : undefined;
        if (same) {
          link.counts.coalesced++;
          const old = same.done;
          same.cmd = cmd;
          same.done = ok => {
            old(ok);
            res(ok);
          };
        } else queue.push({ cmd, key, at, done: res });
        if (!inFlight) schedule(0);
      });
    }

    // ---- reading ----
    // (review) is frame d the answer to command c?
    function answers(c: SF.CarreraCommand, d: SF.CarreraFrame) {
      if (d.kind === 'unknown' || d.kind === 'invalid') return true;
      if (c.cmd === 'version') return d.kind === 'version';
      if (c.cmd === 'probe') return d.kind === 'ident';
      if (c.cmd === 'poll') return d.kind === 'status' || d.kind === 'timer';
      return d.kind === 'ack' && d.command === P.encode(c)[0];
    }
    function receive(bytes: Uint8Array) {
      rxBytes += bytes.length;
      for (const f of framer.push(bytes)) frameIn(f);
    }
    function frameIn(f: string) {
      const at = now(),
        d = P.decode(f);
      link.counts.frames++;
      const raw = P.text(f === '#' ? '#' : f + '$');
      if (d.kind === 'status' && d.raw === lastStatusRaw) link.counts.quiet++;
      else logBytes('<-', raw);
      if (d.kind === 'invalid') link.counts.invalid++;
      else lastFrameAt = at;
      if (d.kind === 'unknown') link.counts.unknown++;
      // (review) a reply answers the request in flight only when it is its kind of reply: an acknowledgement with the command's letter, a version
      // for '0', a status or a timer record for '?'; '#' (not known) and a broken frame answer any request. Anything else is a late reply to a
      // request that was given up: counted, its content still read, and the request in flight goes on waiting
      const was = inFlight;
      if (was && answers(was.cmd, d)) {
        inFlight = null;
        pending = 0;
        // (EEPROM saves) an answered saving word: the CU saves now, its pace car went in and its keys wait
        const wc = was.cmd;
        if (d.kind === 'ack' && wc.cmd === 'program' && P.forcesSave(P.PROGRAM_WORDS[wc.setting], wc.address)) {
          saveUntil = at + P.SAVE_MS;
          link.counts.saves++;
          report(events, { type: 'save', address: wc.address + 1, setting: wc.setting });
        }
        if (was.done) was.done(d.kind !== 'unknown' && d.kind !== 'invalid');
      } else if (d.kind !== 'invalid') {
        link.counts.late++;
        if (was && was.cmd.cmd !== 'poll') note(`a late reply (${P.toText(raw).replace(/\$$/, '')}) while ${P.encode(was.cmd)} waits`);
      }
      if (d.kind === 'version') {
        link.version = d.version;
        link.versionInfo = P.versionInfo(d.version);
        if (versionWait) versionWait(true);
      }
      if (d.kind === 'status') {
        lastStatusRaw = d.raw;
        lastWasStatus = true;
        link.status = { start: d.start, fuel: d.fuel.slice(), pitMask: d.pitMask, mode: d.mode, display: d.display, extra: d.extra };
      } else if (d.kind === 'timer') lastWasStatus = false;
      const evs = tracker.push(d, at);
      for (const e of evs) report(events, e);
      if (evs.some(e => e.type !== 'crossing' && e.type !== 'link-error')) notify();
      if (link.connected) schedule(d.kind === 'status' && !queue.length ? opt.idleMs : 0); // (a timer record: the next poll at once)
    }
    async function readLoop(p: any, g: number) {
      // any: a Web Serial port
      while (g === gen && p.readable) {
        const stream = p.readable,
          r = stream.getReader();
        reader = r;
        try {
          for (;;) {
            const { value, done } = await r.read();
            if (done) break;
            if (g === gen && value && value.length) receive(value);
          }
        } catch (x) {
          if (g === gen) note('ERROR read: ' + errText(x));
        } finally {
          try {
            r.releaseLock();
          } catch {
            /* already released */
          }
          if (reader === r) reader = null;
        }
        if (p.readable === stream) break;
      }
      if (g === gen && (link.connected || link.opening))
        lose(
          ble()
            ? 'The Bluetooth connection to AppConnect dropped (out of range, or switched off?)'
            : 'The data from the port stopped (the cable came out?)'
        );
    }
    // every 50 ms: a request without an answer is given up; silence is a lost link
    function check() {
      if (!link.connected) return;
      const t = now(),
        replyMs = ble() ? opt.bleReplyMs : opt.replyMs,
        watchdogMs = ble() ? opt.bleWatchdogMs : opt.watchdogMs;
      if (inFlight && t - inFlight.at > replyMs) {
        link.counts.timeouts++;
        const was = inFlight;
        inFlight = null;
        pending = 0;
        if (was.cmd.cmd !== 'poll') note(`no answer to ${P.encode(was.cmd)}`);
        if (was.done) was.done(false);
        framer.reset(); // (half a frame that will never end)
        schedule(0);
      }
      if (t - lastFrameAt > watchdogMs)
        lose(
          `No answer from the Control Unit for ${(watchdogMs / 1000).toFixed(1)} s. ` +
            (ble()
              ? 'AppConnect may have frozen (unplug it for a moment), or the Control Unit is asleep (press a button on it) or switched off.'
              : 'Is it asleep (press a button on it), switched off or unplugged?')
        );
    }

    // ---- opening and closing ----
    function stopTimers() {
      if (pumpTimer !== null) clearTimeout(pumpTimer);
      pumpTimer = null;
      if (checkTimer !== null) clearInterval(checkTimer);
      checkTimer = null;
    }
    function dropQueue() {
      const q = queue;
      queue = [];
      q.forEach(x => x.done(false));
      const was = inFlight;
      inFlight = null;
      pending = 0;
      if (was && was.done) was.done(false);
    }
    async function release(p: any) {
      // any: a Web Serial port
      try {
        if (reader) await reader.cancel().catch(() => {});
      } catch {
        /* gone */
      }
      try {
        if (loop) await loop;
      } catch {
        /* ended */
      }
      try {
        await p.close();
      } catch (x) {
        note('ERROR closing the port: ' + errText(x));
      }
    }
    // the link went away by itself: no more requests, the port is let go (the page reconnects to the same port)
    function lose(reason: string) {
      if (!link.connected && !link.opening) return;
      const wasConnected = link.connected;
      gen++;
      link.connected = false;
      link.error = reason;
      stopTimers();
      dropQueue();
      if (wasConnected) {
        link.lost = true;
        link.lostAt = now();
      }
      note(`-- link lost: ${reason} --`);
      const p = port;
      if (p) void release(p);
      notify();
    }
    // open a port and check that a Control Unit answers it (its version). -> connected
    async function open(p: any, how: { name?: string } = {}): Promise<boolean> {
      // any: a Web Serial port, or CarreraSim's asPort()
      if (!p || link.connected || link.opening) return false;
      link.opening = true;
      link.error = '';
      notify();
      const g = ++gen;
      transport = p.transport === 'ble' ? 'ble' : 'serial';
      framer = P.createFramer(transport);
      try {
        await p.open({ ...P.SERIAL }); // (a Bluetooth port has no baud rate: it ignores them)
      } catch (x) {
        link.opening = false;
        link.error = ble()
          ? 'Could not connect to AppConnect over Bluetooth: ' +
            errText(x) +
            ' (AppConnect takes one connection at a time: close the Carrera app on phones and tablets first.)'
          : 'Could not open the port: ' +
            errText(x) +
            ' (is another program using it? Close PC Lap Counter, SmartRace and other timing programs first.)';
        notify();
        return false;
      }
      port = p;
      link.info = p.getInfo ? { ...p.getInfo() } : {};
      if (how.name) link.info.portName = how.name;
      link.name = how.name || H.describe('serial', link.info as SF.HwPortInfo);
      if (!link.lines.length) link.t0 = now();
      push(
        `${secs()}  NOTE  -- connected to Carrera Control Unit / ${link.name} ${ble() ? 'over Bluetooth LE (AppConnect: one write per command, one notification per reply)' : 'at 19200 baud, 8 data bits, parity none, 1 stop bit'}; polls (?) and unchanged status replies are not written --`
      );
      if (Array.isArray(p.notes)) p.notes.forEach((t: string) => note(t)); // (what a Bluetooth port noticed while connecting)
      framer.reset();
      inFlight = null;
      lastWasStatus = false;
      lastStatusRaw = '';
      rxBytes = 0;
      link.openFailure = '';
      loop = readLoop(p, g);
      // the version first (twice, if the first answer is lost)
      let ok = false;
      for (let attempt = 0; attempt < 2 && !ok && g === gen; attempt++) {
        ok = await new Promise<boolean>(res => {
          const timer = setTimeout(() => {
            versionWait = null;
            res(false);
          }, opt.versionMs);
          versionWait = v => {
            clearTimeout(timer);
            versionWait = null;
            res(v);
          };
          inFlight = null;
          pending = 0;
          dispatch({ cmd: 'version' }, null);
        });
      }
      // (C24) no version: one probe (I, which the firmware answers II9). A CU stuck in its update mode (after an interrupted update) answers
      // neither; its lights then run in a chase
      let ident = false;
      if (!ok && g === gen) {
        ident = await new Promise<boolean>(res => {
          const timer = setTimeout(() => res(false), Math.min(opt.versionMs, 800));
          inFlight = null;
          pending = 0;
          dispatch({ cmd: 'probe' }, v => {
            clearTimeout(timer);
            res(v);
          });
        });
      }
      if (!ok || g !== gen) {
        link.opening = false;
        if (g === gen) {
          gen++;
          link.openFailure = rxBytes ? 'garbled' : 'silent';
          const stuck =
            ' If its lights run in a chase, it is stuck in its update mode after an interrupted firmware update: finish the update with carreralib, cuflash or OpenLap (SlotForge does not update firmware).';
          link.error = ident
            ? 'A Carrera Control Unit answered, but not with its version. Switch it off and on, then connect again.'
            : rxBytes
              ? 'Something answers on the port, but not with a Control Unit version.' + stuck
              : ble()
                ? 'AppConnect connected, but no Carrera Control Unit answered. Is the Control Unit switched on, and AppConnect in its socket?' +
                  stuck
                : 'The port opened, but no Carrera Control Unit answered. Is it switched on, and is the PC-Unit in its socket?' + stuck;
          note('-- ' + link.error + ' --');
          await release(p);
        }
        notify();
        return false;
      }
      link.opening = false;
      link.connected = true;
      if (link.lost) {
        link.reconnects++;
        link.gap = { from: link.lostAt ?? now(), to: now() };
      }
      link.lost = false;
      lastFrameAt = now();
      lastKeyAt = -1e9;
      saveUntil = 0;
      const vi = link.versionInfo!;
      note(
        `version ${vi.version}: hardware ${vi.hardware}, firmware ${(vi.firmware / 100).toFixed(2)}${vi.readOnly ? ' (no PC keys: timing only)' : ''}${vi.duplicateBug ? ' (3.36: the duplicate-time bug)' : ''}`
      );
      checkTimer = setInterval(check, 50);
      schedule(0);
      notify();
      return true;
    }
    // the person disconnects: the port is closed and nothing reconnects; the tracker starts again next time
    async function close() {
      const p = port,
        was = link.connected || link.opening || link.lost;
      gen++;
      link.connected = false;
      link.opening = false;
      link.lost = false;
      link.lostAt = null;
      link.gap = null;
      stopTimers();
      dropQueue();
      tracker.reset();
      link.status = null;
      if (p && was) {
        await release(p);
        note('-- disconnected --');
      }
      notify();
    }
    return link;
  }

  // what a version can do, in words for the device page
  function supports(vi: SF.CarreraVersionInfo | null) {
    if (!vi) return [];
    const out: string[] = [];
    if (vi.readOnly)
      out.push(
        'Timing only: firmware below 3.31 has no PC keys, so start the lights with START on the Control Unit. Updating to 3.39 is recommended.'
      );
    else out.push('Timing, and the start lights and the pace car from SlotForge (the PC keys).');
    if (vi.duplicateBug)
      out.push(
        'Firmware 3.36 can repeat a crossing with the same time: SlotForge ignores the repeat, but updating to 3.39 is recommended.'
      );
    out.push(
      vi.words
        ? 'The position tower, the lap display and the "finished" lights, and car programming in the Garage (J words).'
        : 'No position tower, lap display or "finished" lights, and no car programming from SlotForge: this hardware ignores J words.'
    );
    if (vi.words && !P.tankWorks(4, vi)) out.push('The tank of cars 5 and 6 cannot be programmed: a bug of firmware 3.36 and newer.');
    if (vi.longStatus) out.push('The 18-character status (firmware 3.37 and newer).');
    if (vi.throttle) out.push('Host throttle (firmware 3.38/3.39): holding cars that must stand, and the smart ghost.');
    if (vi.hardware === 8)
      out.push('Hardware 8: program the cars with the keys of the Control Unit (SlotForge can press them for you in the Garage).');
    return out;
  }
  const api = { createLink, supports };
  root.CarreraLink = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarreraLink: typeof CarreraLinkLib;
