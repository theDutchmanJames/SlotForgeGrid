// SlotForge Grid, phase 7 (Carrera): the AppConnect 30369 ("Bluetooth Connect") link to a Carrera Digital Control Unit over Bluetooth LE,
// as an option beside the PC-Unit cable (the cable stays the recommended way: faster polls, no drop-outs). Carrera_PC_Protocol.md section 2.2:
// - the device is named 'Control_Unit'; service 39df7777-…, PC -> CU 39df8888-… (write without response), CU -> PC 39df9999-… (notify)
// - the same protocol as the cable, framed differently (carreraprotocol.ts BleFramer): a request is the bare command in one GATT write, an answer
//   is one notification (a data reply without its letter; a split one is put together again)
// - one central at a time (close the Carrera app on a phone first), and AppConnect can freeze while the link stays up: the link's watchdog
//   (carreralink.ts, 3.5 s on Bluetooth) treats silence as a lost link, and this port is opened again by the page's reconnecting
// createPort(device) makes a BluetoothDevice look like a Web Serial port (open, close, readable, writable, getInfo), so carreralink.ts, the race
// binding and the device page work unchanged: every notification is one chunk of readable, every chunk written is one GATT write. Some browsers
// never start the notifications: then the port reads the value after each write instead (readValue). The GATT calls go one at a time.
// fakeDevice(sim) is a BluetoothDevice over the virtual Control Unit (carrerasim.ts with transport 'ble'), so all of it is tested in Node.
// The main process (main.ts 'select-bluetooth-device') offers only devices named Control_Unit, and picks the only one by itself.
const CarreraBleLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const P: typeof CarreraProtocolLib = typeof module !== 'undefined' ? require!('./carreraprotocol.js') : root.CarreraProtocol;
  const UUID = P.BLE;
  const errText = (x: unknown) => {
    const e = x as Error;
    return (e && (e.name && e.name !== 'Error' ? e.name + ': ' : '') + (e.message || String(e))) || 'unknown error';
  };
  const bytesOf = (v: DataView | null | undefined) =>
    v ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice() : new Uint8Array(0);
  function within<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const late = new Promise<never>((_, no) => {
      timer = setTimeout(() => no(Object.assign(new Error(what), { name: 'TimeoutError' })), ms);
    });
    return Promise.race([p, late]).finally(() => {
      if (timer !== null) clearTimeout(timer);
    });
  }

  // ---- the choice of the device page: the cable or Bluetooth (kept in the Carrera options, cuOptions.link) ----
  const linkChoice = (s: SF.Settings | null | undefined): SF.CarreraLinkChoice =>
    s && s.cuOptions && s.cuOptions.link === 'ble' ? 'ble' : 'cable';
  // the settings patch that remembers a choice, keeping the other Carrera options
  const withLinkChoice = (s: SF.Settings | null | undefined, choice: SF.CarreraLinkChoice): Partial<SF.Settings> => ({
    cuOptions: { ...((s && s.cuOptions) || {}), link: choice === 'ble' ? 'ble' : 'cable' }
  });

  // ---- a Bluetooth device as a Web Serial port ----
  function createPort(
    device: SF.BleDevice,
    o: {
      /** how long connecting may take (ms) */
      connectMs?: number;
      /** how long startNotifications may take before the port reads after each write instead (ms) */
      notifyMs?: number;
      /** the pause between a write and its read, when reading instead of notifications (ms) */
      readDelayMs?: number;
    } = {}
  ) {
    const opt = { connectMs: o.connectMs ?? 10000, notifyMs: o.notifyMs ?? 2500, readDelayMs: o.readDelayMs ?? 15 };
    let ctrl: ReadableStreamDefaultController<Uint8Array> | null = null,
      notifyChar: SF.BleCharacteristic | null = null,
      writeChar: SF.BleCharacteristic | null = null,
      chain: Promise<unknown> = Promise.resolve(),
      openGen = 0;
    const enqueue = (b: Uint8Array) => {
      if (!ctrl || !b.length) return;
      try {
        ctrl.enqueue(b);
      } catch {
        /* closed */
      }
    };
    const onValue = (e: { target: SF.BleCharacteristic | null }) => {
      port.notifications++;
      enqueue(bytesOf(e && e.target ? e.target.value : notifyChar && notifyChar.value));
    };
    // the link went down (out of range, switched off, AppConnect unplugged): the stream ends, and the link reports it as lost
    const onGone = () => {
      port.drops++;
      end();
    };
    // the GATT calls one at a time (Chromium refuses a second one while one is in progress)
    function gatt<T>(f: () => Promise<T>): Promise<T> {
      const run = chain.then(f, f);
      chain = run.catch(() => {});
      return run;
    }
    async function writeOnce(bytes: Uint8Array) {
      const c = writeChar!;
      if (port.writeMode === 'without' && c.writeValueWithoutResponse) {
        try {
          return await c.writeValueWithoutResponse(bytes);
        } catch (x) {
          if (!c.writeValueWithResponse && !c.writeValue) throw x;
          port.writeMode = 'with'; // (some adapters refuse a write without response: switch once, and stay)
          port.notes.push('write without response refused (' + errText(x) + '): writing with response');
        }
      }
      if (c.writeValueWithResponse) return c.writeValueWithResponse(bytes);
      if (c.writeValue) return c.writeValue(bytes);
      if (c.writeValueWithoutResponse) return c.writeValueWithoutResponse(bytes);
      throw new Error('The characteristic cannot be written');
    }
    async function write(chunk: Uint8Array) {
      if (!writeChar) throw new Error('Not connected');
      const g = openGen;
      await gatt(() => writeOnce(chunk));
      if (port.mode === 'read' && notifyChar && notifyChar.readValue) {
        await new Promise(r => setTimeout(r, opt.readDelayMs));
        if (g !== openGen || !notifyChar) return;
        const c = notifyChar;
        const v = await gatt(() => c.readValue!());
        if (g === openGen) enqueue(bytesOf(v));
      }
    }
    function end() {
      openGen++;
      if (notifyChar) notifyChar.removeEventListener('characteristicvaluechanged', onValue);
      device.removeEventListener('gattserverdisconnected', onGone);
      try {
        if (ctrl) ctrl.close();
      } catch {
        /* already closed */
      }
      ctrl = null;
      notifyChar = null;
      writeChar = null;
      port.readable = null;
      port.writable = null;
    }
    const port = {
      transport: 'ble' as SF.CarreraTransport,
      device,
      readable: null as ReadableStream<Uint8Array> | null,
      writable: null as WritableStream<Uint8Array> | null,
      /** 'notify' (the usual), 'read' (notifications never started: the value is read after each write) or '' (closed) */
      mode: '' as '' | 'notify' | 'read',
      /** 'without' response (as AppConnect expects), or 'with' after a refused write */
      writeMode: 'without' as 'without' | 'with',
      notifications: 0,
      drops: 0,
      /** what the port noticed, for the capture log (the link reads them after opening) */
      notes: [] as string[],
      getInfo: () => ({ bluetooth: true, portName: 'Bluetooth ' + (device.name || UUID.name), deviceId: device.id || '' }),
      // (the serial options the link passes are not used: Bluetooth has no baud rate)
      async open(_options?: unknown) {
        if (port.readable) throw Object.assign(new Error('The port is already open'), { name: 'InvalidStateError' });
        if (!device.gatt) throw new Error('This Bluetooth device has no GATT server');
        const g = ++openGen;
        port.notes = [];
        chain = Promise.resolve();
        try {
          const server = await within(device.gatt.connect(), opt.connectMs, 'Connecting over Bluetooth took too long');
          const service = await server.getPrimaryService(UUID.service);
          const w = await service.getCharacteristic(UUID.write),
            n = await service.getCharacteristic(UUID.notify);
          if (g !== openGen) throw new Error('Closed while connecting');
          writeChar = w;
          notifyChar = n;
          port.writeMode = w.properties && w.properties.writeWithoutResponse === false && w.writeValueWithResponse ? 'with' : 'without';
          port.readable = new ReadableStream<Uint8Array>({
            start(c) {
              ctrl = c;
            },
            cancel() {
              ctrl = null;
            }
          });
          port.writable = new WritableStream<Uint8Array>({ write });
          n.addEventListener('characteristicvaluechanged', onValue);
          device.addEventListener('gattserverdisconnected', onGone);
          try {
            await within(n.startNotifications(), opt.notifyMs, 'The notifications did not start');
            port.mode = 'notify';
          } catch (x) {
            if (!n.readValue) throw x;
            port.mode = 'read';
            port.notes.push('notifications did not start (' + errText(x) + '): reading after each write instead');
          }
          if (g !== openGen) throw new Error('Closed while connecting');
        } catch (x) {
          end();
          port.mode = '';
          try {
            if (device.gatt.connected) device.gatt.disconnect();
          } catch {
            /* gone */
          }
          throw x;
        }
      },
      async close() {
        const n = notifyChar,
          wasNotify = port.mode === 'notify';
        end();
        port.mode = '';
        if (n && wasNotify && n.stopNotifications) await within(n.stopNotifications(), 500, 'stop').catch(() => {});
        try {
          if (device.gatt && device.gatt.connected) device.gatt.disconnect();
        } catch {
          /* gone */
        }
      }
    };
    return port;
  }
  type BlePort = ReturnType<typeof createPort>;
  const isBle = (p: unknown) => !!p && (p as { transport?: string }).transport === 'ble';

  // ---- asking for AppConnect ----
  const available = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;
  // the person picks AppConnect (Electron's main process offers only 'Control_Unit'): { port, name } or null when none was picked
  async function request(o: { bluetooth?: SF.BleBluetooth } = {}): Promise<{ port: BlePort; name: string } | null> {
    const bt: SF.BleBluetooth | undefined = o.bluetooth || (available() ? (navigator.bluetooth as SF.BleBluetooth) : undefined);
    if (!bt) return null;
    if (typeof PortPicker !== 'undefined') PortPicker.install(); // (the main process asks the window when there are several)
    try {
      const device = await bt.requestDevice({ filters: [{ name: UUID.name }], optionalServices: [UUID.service] });
      return device ? { port: createPort(device), name: 'AppConnect · ' + (device.name || UUID.name) } : null;
    } catch (x) {
      if ((x as Error).name === 'NotFoundError') return null;
      throw x;
    }
  }

  // ---- a fake AppConnect over the virtual Control Unit, for tests (and the page could use it the same way) ----
  function fakeDevice(
    sim: ReturnType<typeof CarreraSimLib.createSim>,
    o: {
      name?: string;
      /** the sim's clock ticks this often while connected (ms) */
      tickMs?: number;
      /** a notification arrives this long after its write (ms) */
      latencyMs?: number;
      /** notifications longer than this many bytes come in two pieces (0: never split) */
      splitOver?: number;
      /** startNotifications never settles (the readValue fallback) */
      noNotify?: boolean;
      /** a write without response fails (the switch to writes with response) */
      refuseWithout?: boolean;
    } = {}
  ) {
    if (sim.transport !== 'ble') throw new Error('The virtual Control Unit must be made with transport: "ble"');
    const lat = o.latencyMs ?? 3;
    let timer: ReturnType<typeof setInterval> | null = null,
      started = false,
      notifying = false,
      off: (() => void) | null = null;
    const gone = new Set<() => void>(),
      values = new Set<(e: { target: SF.BleCharacteristic | null }) => void>();
    const view = (b: Uint8Array) => new DataView(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    let inGatt = 0;
    // (a real stack refuses overlapping GATT operations: the fake counts them, and a test checks there never were two)
    async function op<T>(f: () => T): Promise<T> {
      inGatt++;
      dev.maxGatt = Math.max(dev.maxGatt, inGatt);
      try {
        await new Promise(r => setTimeout(r, 1));
        if (!dev.gatt.connected) throw Object.assign(new Error('GATT Server is disconnected'), { name: 'NetworkError' });
        return f();
      } finally {
        inGatt--;
      }
    }
    function deliver(b: Uint8Array) {
      notifyChar.value = view(b);
      if (notifying) values.forEach(f => f({ target: notifyChar }));
    }
    function fromSim(b: Uint8Array) {
      if (!dev.gatt.connected) return;
      const pieces = o.splitOver && b.length > o.splitOver ? [b.slice(0, o.splitOver), b.slice(o.splitOver)] : [b];
      pieces.forEach((p, i) => setTimeout(() => dev.gatt.connected && deliver(p), lat + i));
    }
    const written = (data: Uint8Array) => {
      const b = new Uint8Array(data);
      dev.writes.push(P.toText(b));
      if (dev.writes.length > 4096) dev.writes.shift(); // (performance review: a ring of the newest; a poll every few ms grew it without end)
      dev.writesTotal++;
      sim.write(b);
    };
    const writeChar: SF.BleCharacteristic = {
      uuid: UUID.write,
      properties: { write: true, writeWithoutResponse: true },
      value: null,
      writeValueWithoutResponse: data =>
        op(() => {
          if (o.refuseWithout) throw Object.assign(new Error('GATT operation not permitted'), { name: 'NotSupportedError' });
          written(data);
        }),
      writeValueWithResponse: data => op(() => written(data)),
      startNotifications: () => Promise.reject(new Error('not notifying')),
      addEventListener() {},
      removeEventListener() {}
    };
    const notifyChar: SF.BleCharacteristic = {
      uuid: UUID.notify,
      properties: { notify: true, read: true },
      value: null,
      readValue: () => op(() => notifyChar.value || new DataView(new ArrayBuffer(0))),
      startNotifications: () =>
        o.noNotify
          ? new Promise(() => {})
          : op(() => {
              notifying = true;
              return notifyChar;
            }),
      stopNotifications: () =>
        op(() => {
          notifying = false;
          return notifyChar;
        }),
      addEventListener: (_t, f) => values.add(f),
      removeEventListener: (_t, f) => values.delete(f)
    };
    const service: SF.BleService = {
      getCharacteristic: async (uuid: string) => {
        if (uuid === UUID.write) return writeChar;
        if (uuid === UUID.notify) return notifyChar;
        throw Object.assign(new Error('No characteristic ' + uuid), { name: 'NotFoundError' });
      }
    };
    function disconnected() {
      notifying = false;
      if (timer) clearInterval(timer);
      timer = null;
      if (off) off();
      off = null;
    }
    const dev = {
      id: 'fake-' + Math.random().toString(36).slice(2, 8),
      name: o.name ?? UUID.name,
      sim,
      /** the newest 4096 commands written, as text (one GATT write each), and how many there were in all */
      writes: [] as string[],
      writesTotal: 0,
      /** the most GATT operations that were ever in progress at once */
      maxGatt: 0,
      connects: 0,
      /** how many centrals may connect: AppConnect takes one (a second connect while one is connected fails) */
      busy: false,
      gatt: {
        connected: false,
        async connect(): Promise<SF.BleServer> {
          await new Promise(r => setTimeout(r, lat));
          if (dev.busy) throw Object.assign(new Error('Connection failed for unknown reason.'), { name: 'NetworkError' });
          if (!dev.gatt.connected) {
            dev.gatt.connected = true;
            dev.connects++;
            off = sim.onData(fromSim);
            timer = setInterval(() => sim.tick(), o.tickMs ?? 10);
            if (!started) sim.start(); // (the CU keeps running across connections; it starts with the first one)
            started = true;
          }
          return {
            connected: true,
            getPrimaryService: async (uuid: string) => {
              if (uuid !== UUID.service) throw Object.assign(new Error('No service ' + uuid), { name: 'NotFoundError' });
              return service;
            }
          };
        },
        disconnect() {
          if (!dev.gatt.connected) return;
          dev.gatt.connected = false;
          disconnected();
          gone.forEach(f => f());
        }
      },
      addEventListener: (_t: 'gattserverdisconnected', f: () => void) => gone.add(f),
      removeEventListener: (_t: 'gattserverdisconnected', f: () => void) => gone.delete(f),
      // the radio link drops (out of range, AppConnect unplugged): the page hears gattserverdisconnected
      drop() {
        dev.gatt.disconnect();
      }
    };
    return dev;
  }

  const api = { createPort, request, available, isBle, fakeDevice, linkChoice, withLinkChoice, UUID };
  root.CarreraBle = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarreraBle: typeof CarreraBleLib;
