// SlotForge Grid: the timing devices (the Slot.it oXigen dongle, the Carrera Digital Control Unit). Each device module (oxigenui.ts,
// carreraui.ts) registers itself here once, and the app finds it everywhere through this one list: the choice of timing hardware
// (Hardware.TIMING), the cards and pages of App Settings › Timing Hardware (HwDesk), a USB device that is plugged in (HwDetect), Home and the
// race screen status, the setup guide and the race itself (bind). Nothing else in the app names a device.
//
// A device gives:
//   id, name ('oXigen dongle'), sub (the line on its card), short / what (the answers when Home asks what a plugged-in device is),
//   key (the setting that remembers its USB device, e.g. 'oxDevice'), usb ([{ vid, pid?, likely, name, hint }]: how a port is recognised),
//   icon (svg markup), connected(), connect(force?), close(), usePort(port), useVirtual?(), autoConnect?(), onStatus?(cb) -> off,
//   renderPage(box) (its page in App Settings), cars?() (how many cars it can race), and
//   bind(ctx) -> { off(), sync(), power?(on), ready?(): boolean } for a race (ctx: SF.DeviceRaceContext).
const DevicesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const list: SF.DeviceDef[] = [];
  function register(d: SF.DeviceDef) {
    if (!d || !d.id || list.some(x => x.id === d.id)) return;
    list.push(d);
    // the choice of timing hardware
    const H = root.Hardware;
    if (H && Array.isArray(H.TIMING) && !H.TIMING.some((t: string[]) => t[0] === d.id)) H.TIMING.push([d.id, d.name]);
    // the card and the page of App Settings › Timing Hardware
    const Desk = root.HwDesk;
    if (Desk && Array.isArray(Desk.DEVICES) && !Desk.deviceOf(d.id)) {
      Desk.DEVICES.push({ id: d.id, name: d.name, sub: d.sub, diag: d.diag || [] });
      if (d.icon && !Desk.ICON[d.id]) Desk.ICON[d.id] = d.icon; // (an icon the desk already has stays: a device's icon may be drawn by it)
    }
    // a USB device that is plugged in
    const Det = root.HwDetect;
    if (Det && Det.KEYS) {
      Det.NAMES[d.id] = d.name;
      Det.SHORT[d.id] = d.short || d.name;
      Det.SUB[d.id] = d.what || d.sub;
      Det.CARD_NAME[d.id] = d.name;
      if (d.key) Det.KEYS[d.id] = d.key;
      (d.usb || []).forEach(u => {
        if (u.likely || !Det.VENDORS[u.vid]) Det.VENDORS[u.vid] = [u.name || d.name, u.likely ? d.id : null, u.hint || ''];
      });
    }
  }
  const get = (id: string | null | undefined) => list.find(d => d.id === id) || null;
  const all = () => list.slice();
  // what the app knows of every device now: { id: connected }
  const connectedNow = (): Record<string, boolean> => {
    const out: Record<string, boolean> = {};
    list.forEach(d => {
      try {
        out[d.id] = !!d.connected();
      } catch {
        out[d.id] = false;
      }
    });
    return out;
  };
  // the status of the timing hardware in use, for the chips of Home and the race screen (HomeStats.timing): { hardware, hardwareName, connected }
  const chipContext = (settings: SF.Settings | null | undefined) => {
    const id: string = root.Hardware ? root.Hardware.timingChosen(settings) : 'none',
      d = get(id);
    let on = false;
    try {
      on = !!(d && d.connected());
    } catch {
      on = false;
    }
    return { hardware: id, hardwareName: d ? d.name : '', connected: on };
  };
  // the most cars the timing hardware in use can race (0: none chosen)
  const capOf = (settings: SF.Settings | null | undefined) => {
    const d = get(root.Hardware ? root.Hardware.timingChosen(settings) : 'none');
    return d && d.cars ? d.cars() : 0;
  };
  // (SlotForge Grid) the cars a race has on this timing hardware when the track sets no "Cars that race at once" (0: the track's lanes).
  // Carrera: its six driver addresses (docs/previews/carrera-connect-and-join.html section 4); oXigen: a slot for each of its 39 controller IDs (at most 20 cars race at once) in a race of Home's
  // "On the track" (onTrack: Car N is controller N; docs/previews/oxigen-on-the-track.html section 3), the lanes in any other
  const gridOf = (settings: SF.Settings | null | undefined, onTrack = false) => {
    const d = get(root.Hardware ? root.Hardware.timingChosen(settings) : 'none');
    return d && d.grid ? d.grid(onTrack) : 0;
  };
  // what a device does for a race when it says nothing: a pit lane, the race applies the minimum lap time, Grid's fuel
  const DEVICE_FACTS: SF.DeviceRaceFacts = { pit: 'lane', minLap: false, fuel: 'grid' };
  // what the timing hardware in use does for a race with the app's settings now (no device: the keys and Grid's own rules)
  const factsOf = (settings: SF.Settings | null | undefined): SF.DeviceRaceFacts => {
    const d = get(root.Hardware ? root.Hardware.timingChosen(settings) : 'none');
    let f: Partial<SF.DeviceRaceFacts> = {};
    try {
      f = (d && d.facts && d.facts()) || {};
    } catch {
      f = {};
    }
    return { ...DEVICE_FACTS, ...f };
  };
  const api = { register, get, all, connectedNow, chipContext, capOf, gridOf, factsOf, DEVICE_FACTS };
  root.Devices = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Devices: typeof DevicesLib;
