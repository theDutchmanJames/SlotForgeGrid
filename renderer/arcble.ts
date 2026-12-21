// SlotForge Grid: the Scalextric Pro (ARC Pro) powerbase over Web Bluetooth, as a transport of the link (arclink.ts). Electron gives the page
// Web Bluetooth; the main process picks the device (main.ts 'select-bluetooth-device', bluetooth-pick.ts): names that start with
// "Scalextric ARC", never "DfuArcBL" (the firmware update mode); one powerbase is taken by itself, two or more open the app's picker (never an
// automatic pick between powerbases). What it shares with the Carrera AppConnect (carrerable.ts): whether Bluetooth is there (available) and the
// window's device picker (PortPicker).
// - connect: the person's choice (requestDevice, from a click), then Device Information (0x180A: the model and firmware) and the Command and
//   Car ID characteristics, matched by UUID
// - startNotifications: Throttle, Slot, Track (the order the working race managers use); called again after a reconnect
// - writeCurve: a throttle curve, one characteristic per car (0xFF01..0xFF06), looked up at the first one of a connection
// - writes: with response (58-133 ms measured), one at a time (the link's writer makes sure)
// - reconnect: the powerbase chosen before (gatt.connect again: no click needed in Electron, so the link reconnects by itself)
// fakeDevice(sim) is a BluetoothDevice over the virtual powerbase (arcsim.ts), so this file is tested in Node.
const ArcBleLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const P: typeof ArcProtocolLib = typeof module !== 'undefined' ? require!('./arcprotocol.js') : root.ArcProtocol;
  const CB = (): typeof CarreraBleLib | null => root.CarreraBle || (typeof module !== 'undefined' ? require!('./carrerable.js') : null);
  const U = (n: number) => P.fullUuid(n);
  const available = () => {
    const b = CB();
    return b ? b.available() : typeof navigator !== 'undefined' && !!navigator.bluetooth;
  };
  function createTransport(o: { bluetooth?: SF.BleBluetooth; device?: SF.BleDevice } = {}) {
    let device: SF.BleDevice | null = o.device || null,
      server: SF.BleServer | null = null,
      command: SF.BleCharacteristic | null = null,
      carId: SF.BleCharacteristic | null = null,
      curves: SF.BleCharacteristic[] = [],
      cleanup: (() => void)[] = [];
    const listeners: (() => void)[] = [];
    const onGone = () => {
      command = null;
      carId = null;
      curves = [];
      server = null;
      listeners.forEach(l => l());
    };
    async function choose() {
      const bt: SF.BleBluetooth | undefined = o.bluetooth || (available() ? (navigator.bluetooth as SF.BleBluetooth) : undefined);
      if (!bt)
        throw Object.assign(new Error('Bluetooth can only be used in the desktop app, with Bluetooth 4.0 (LE) on this computer.'), {
          name: 'NotSupportedError'
        });
      if (typeof PortPicker !== 'undefined') PortPicker.install(); // (the main process asks the window when there are several)
      const d = await bt.requestDevice({ filters: [{ namePrefix: P.NAME_PREFIX }], optionalServices: P.OPTIONAL_SERVICES.map(U) });
      if (!d || !P.isConnectableName(d.name)) throw new Error(`"${(d && d.name) || '?'}" is not a Scalextric ARC powerbase`);
      if (device !== d) {
        if (device) device.removeEventListener('gattserverdisconnected', onGone);
        device = d;
        d.addEventListener('gattserverdisconnected', onGone);
      }
    }
    async function open(): Promise<SF.ArcDeviceInfo> {
      const gatt = device && device.gatt;
      if (!gatt) throw new Error('this device has no GATT server');
      server = await gatt.connect();
      curves = [];
      const info = await deviceInfo(server);
      const s = await server.getPrimaryService(U(P.UUID.service));
      command = await s.getCharacteristic(U(P.UUID.command));
      carId = await s.getCharacteristic(U(P.UUID.carId));
      return info;
    }
    async function deviceInfo(srv: SF.BleServer): Promise<SF.ArcDeviceInfo> {
      const dec = new TextDecoder();
      let dis: SF.BleService | null = null;
      try {
        dis = await srv.getPrimaryService(U(P.UUID.deviceInfo));
      } catch {
        dis = null;
      }
      const read = async (n: number) => {
        try {
          const c = dis ? await dis.getCharacteristic(U(n)) : null;
          const v = c && c.readValue ? await c.readValue() : null;
          return v ? dec.decode(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)).replace(/\0+$/, '') : '';
        } catch {
          return '';
        }
      };
      return {
        name: (device && device.name) || '',
        model: await read(P.UUID.modelNumber),
        firmware: await read(P.UUID.firmwareRevision),
        hardware: await read(P.UUID.hardwareRevision),
        software: await read(P.UUID.softwareRevision),
        manufacturer: await read(P.UUID.manufacturer)
      };
    }
    const write = async (c: SF.BleCharacteristic | null, frame: Uint8Array) => {
      if (!c) throw new Error('not connected');
      const data = Uint8Array.from(frame);
      if (c.writeValueWithResponse) await c.writeValueWithResponse(data);
      else if (c.writeValue) await c.writeValue(data);
      else throw new Error('this characteristic cannot be written');
    };
    const t: SF.ArcTransport & { readonly deviceName: string } = {
      canAutoReconnect: true, // (Electron: gatt.connect needs no click)
      get deviceName() {
        return (device && device.name) || '';
      },
      async connect() {
        await choose();
        return open();
      },
      async reconnect() {
        if (!device) throw new Error('no powerbase chosen yet');
        return open();
      },
      async startNotifications(h: SF.ArcNotificationHandlers) {
        if (!server) throw new Error('not connected');
        cleanup.forEach(f => f());
        cleanup = [];
        const s = await server.getPrimaryService(U(P.UUID.service));
        const sub = async (n: number, f: (d: DataView) => void) => {
          const c = await s.getCharacteristic(U(n));
          const l = (e: { target: SF.BleCharacteristic | null }) => {
            const v = e.target && e.target.value;
            if (v) f(v);
          };
          c.addEventListener('characteristicvaluechanged', l);
          cleanup.push(() => c.removeEventListener('characteristicvaluechanged', l));
          await c.startNotifications();
        };
        await sub(P.UUID.throttle, h.throttle);
        await sub(P.UUID.slot, h.slot);
        await sub(P.UUID.track, h.track);
      },
      writeCommand: (frame: Uint8Array) => write(command, frame),
      writeCarId: (frame: Uint8Array) => write(carId, frame),
      async writeCurve(n: number, block: Uint8Array) {
        if (!server) throw new Error('not connected');
        const at = P.curveUuid(n);
        if (!curves[n]) curves[n] = await (await server.getPrimaryService(U(P.UUID.profileService))).getCharacteristic(U(at));
        await write(curves[n], block);
      },
      async disconnect() {
        cleanup.forEach(f => f());
        cleanup = [];
        command = null;
        carId = null;
        curves = [];
        const g = device && device.gatt;
        if (g && g.connected) g.disconnect();
        server = null;
      },
      onDisconnect(l: () => void) {
        listeners.push(l);
      }
    };
    return t;
  }

  // ---- a BluetoothDevice over the virtual powerbase (the tests) ----
  function fakeDevice(sim: ReturnType<typeof ArcSimLib.createSim>, name = 'Scalextric ARC  ') {
    const evs = new Map<string, Set<() => void>>();
    const chars = new Map<number, SF.BleCharacteristic & { listeners: Set<(e: { target: SF.BleCharacteristic | null }) => void> }>();
    const gattOps = { now: 0, max: 0 };
    const op = async <T>(f: () => Promise<T> | T): Promise<T> => {
      gattOps.now++;
      gattOps.max = Math.max(gattOps.max, gattOps.now);
      try {
        return await f();
      } finally {
        gattOps.now--;
      }
    };
    const fire = (n: number, v: DataView) => {
      const c = chars.get(n);
      if (!c) return;
      c.value = v;
      c.listeners.forEach(l => l({ target: c }));
    };
    const makeChar = (n: number) => {
      const listeners = new Set<(e: { target: SF.BleCharacteristic | null }) => void>();
      const c = {
        uuid: U(n),
        value: null as DataView | null,
        listeners,
        startNotifications: async () => c,
        writeValueWithResponse: (d: Uint8Array) =>
          op(() =>
            n === P.UUID.command
              ? sim.writeCommand(d)
              : n === P.UUID.carId
                ? sim.writeCarId(d)
                : n >= P.UUID.profileCar1 && n < P.UUID.profileCar1 + P.CAR_COUNT
                  ? sim.writeCurve(n - P.UUID.profileCar1 + 1, d)
                  : Promise.reject(new Error('read only'))
          ),
        readValue: async () => {
          const text: Record<number, string> = {
            [P.UUID.modelNumber]: 'Scalextric ARC PRO',
            [P.UUID.firmwareRevision]: '2.6',
            [P.UUID.manufacturer]: 'Hornby Hobbies Ltd'
          };
          const b = new TextEncoder().encode(text[n] || '');
          return new DataView(b.buffer);
        },
        addEventListener: (_t: string, f: (e: { target: SF.BleCharacteristic | null }) => void) => listeners.add(f),
        removeEventListener: (_t: string, f: (e: { target: SF.BleCharacteristic | null }) => void) => listeners.delete(f)
      };
      chars.set(n, c as never);
      return c;
    };
    [
      P.UUID.throttle,
      P.UUID.slot,
      P.UUID.track,
      P.UUID.command,
      P.UUID.carId,
      ...Array.from({ length: P.CAR_COUNT }, (_, k) => P.curveUuid(k + 1)),
      P.UUID.modelNumber,
      P.UUID.firmwareRevision,
      P.UUID.manufacturer
    ].forEach(makeChar);
    const service = {
      getCharacteristic: async (u: string) => [...chars.values()].find(c => c.uuid === u) || Promise.reject(new Error('no ' + u))
    };
    let connected = false;
    const server: SF.BleServer = {
      get connected() {
        return connected;
      },
      getPrimaryService: async (_u: string) => {
        if (!connected) throw new Error('GATT server is disconnected');
        return service as unknown as SF.BleService;
      }
    };
    sim.onDisconnect(() => {
      connected = false;
      (evs.get('gattserverdisconnected') || new Set()).forEach(f => f());
    });
    const dev = {
      id: 'fake-arc',
      name,
      gattOps,
      gatt: {
        get connected() {
          return connected;
        },
        async connect() {
          await sim.connect();
          await sim.startNotifications({
            throttle: d => fire(P.UUID.throttle, d),
            slot: d => fire(P.UUID.slot, d),
            track: d => fire(P.UUID.track, d)
          });
          connected = true;
          return server;
        },
        disconnect() {
          connected = false;
          void sim.disconnect();
        }
      },
      addEventListener: (t: string, f: () => void) => {
        if (!evs.has(t)) evs.set(t, new Set());
        evs.get(t)!.add(f);
      },
      removeEventListener: (t: string, f: () => void) => {
        evs.get(t)?.delete(f);
      }
    };
    return dev;
  }
  const api = { createTransport, fakeDevice, available };
  root.ArcBle = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ArcBle: typeof ArcBleLib;
