'use strict';
// The virtual Control Unit (carrerasim.ts) behind a port with the time a real line takes. CarreraSim.asPort() answers inside write(), which
// in virtual time would poll a thousand times per millisecond; a real PC-Unit at 19200 8N1 takes ~0.52 ms per character each way plus the
// USB adapter's latency. Serial: txMs per character written, rxMs per character read plus usbMs. Also: drop (lose the next n replies),
// late (hold the next n replies for ms), cut (the port's stream ends: a cable pulled; a byte written after it never reaches the CU), for
// the reconnect checks.
function serialPort(sim, o = {}) {
  const charMs = o.charMs ?? (10 / 19200) * 1000, // (8N1: 10 bits a character)
    usbMs = o.usbMs ?? 2,
    tickMs = o.tickMs ?? 10;
  let ctrl = null,
    severed = false, // (the cable is out: no byte reaches the CU until the port is opened again)
    timer = null,
    off = null;
  const fault = { drop: 0, lateN: 0, lateMs: 0 };
  const port = {
    virtual: true,
    sim,
    fault,
    stats: { written: 0, read: 0, dropped: 0, delayed: 0, lostOnCut: [], writesOnCut: 0 },
    getInfo: () => ({ usbVendorId: 0x0403, usbProductId: 0x6001, virtual: true }),
    async open() {
      severed = false;
      port.readable = new ReadableStream({
        start(c) {
          ctrl = c;
          off = sim.onData(b => {
            port.stats.read += b.length;
            if (fault.drop > 0 && b.length > 1) {
              fault.drop--;
              port.stats.dropped++;
              return;
            }
            let ms = usbMs + b.length * charMs;
            if (fault.lateN > 0 && b.length > 1) {
              fault.lateN--;
              port.stats.delayed++;
              ms += fault.lateMs;
            }
            setTimeout(() => {
              try {
                if (ctrl) ctrl.enqueue(b);
                else port.stats.lostOnCut.push(String.fromCharCode(...b)); // (a reply on the wire when the cable came out: never read)
              } catch {
                /* closed */
              }
            }, ms);
          });
        },
        cancel() {
          if (off) off();
          off = null;
        }
      });
      port.writable = new WritableStream({
        write(chunk) {
          // (with the cable out the bytes go nowhere, as on a real port: the CU keeps its ring for the next connection)
          if (severed) {
            port.stats.writesOnCut++;
            throw Object.assign(new Error('The device has been lost.'), { name: 'NetworkError' });
          }
          port.stats.written += chunk.length;
          const b = new Uint8Array(chunk);
          setTimeout(() => {
            if (severed)
              port.stats.writesOnCut++; // (on the wire when the cable came out: never arrives)
            else sim.write(b);
          }, b.length * charMs);
        }
      });
      timer = setInterval(() => sim.tick(), tickMs);
      if (!port.started) sim.start(); // (the CU keeps running across connections)
      port.started = true;
    },
    // the cable comes out: the stream ends (the link reads done)
    cut() {
      severed = true;
      try {
        if (ctrl) ctrl.close();
      } catch {
        /* closed */
      }
      ctrl = null;
    },
    async close() {
      if (timer) clearInterval(timer);
      timer = null;
      if (off) off();
      off = null;
      try {
        if (ctrl) ctrl.close();
      } catch {
        /* closed */
      }
      ctrl = null;
      port.readable = null;
      port.writable = null;
    },
    async setSignals() {},
    readable: null,
    writable: null
  };
  return port;
}
module.exports = { serialPort };
