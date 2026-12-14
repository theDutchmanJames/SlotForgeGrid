// SlotForge Grid: the one picker of a COM port (impact study: "the four copied port pickers are merged into one").
// When a device page asks for a port (navigator.serial.requestPort()), Electron's main process lists the ports and sends the list to this window
// (api.onHwChoose); the person picks one here and the answer goes back (api.hwChosen). PortPicker.request() does the asking and says the name
// that was picked (such as COM10), which a capture log and the device page show.
const PortPickerLib = (function (root: any) {
  // any: the page's window or Node's globalThis
  let installed = false,
    lastName = '';
  const nameOf = (p: SF.HwPickDevice) =>
    String(p.displayName || p.portName || p.name || p.deviceName || p.productName || p.portId || 'Serial port').slice(0, 80);
  const label = (p: SF.HwPickDevice) => {
    const n = nameOf(p),
      port = p.portName && p.portName !== n ? ` (${p.portName})` : '',
      usb =
        p.vendorId !== undefined
          ? ` · USB ${Number(p.vendorId).toString(16).padStart(4, '0').toUpperCase()}:${Number(p.productId || 0)
              .toString(16)
              .padStart(4, '0')
              .toUpperCase()}`
          : '';
    return n + port + usb;
  };
  // the list of the main process as a question with a few answers; '' when nothing is picked
  async function choose(list: SF.HwPickDevice[]) {
    if (!list.length) {
      if (root.Dialog) await root.Dialog.alert('No COM port was found. Plug the device in (and switch it on), then try again.');
      return '';
    }
    const picked = root.Dialog
      ? await root.Dialog.choose('Which port is the timing device on?', {
          title: 'Choose a port',
          choices: list.map(p => ({ value: String(p.portId || ''), label: label(p) }))
        })
      : String(list[0].portId || '');
    const hit = list.find(p => String(p.portId || '') === picked);
    lastName = hit ? String(hit.portName || nameOf(hit)) : '';
    return picked ? String(picked) : '';
  }
  // once, at the start of the app (and again harmlessly): the window answers the main process's question
  function install() {
    const api = root.api;
    if (installed || !api || !api.onHwChoose) return;
    installed = true;
    api.onHwChoose(async (_kind: string, list: SF.HwPickDevice[]) => api.hwChosen(await choose(Array.isArray(list) ? list : [])));
  }
  // ask for a port: { port, name } or null when none was picked (or the window cannot use COM ports). o.usb (Carrera Connect): only the ports of
  // this USB chip, and the main process picks the one that matches by itself (main.ts 'select-serial-port', serial-pick.ts)
  async function request(o: { usb?: { vendorId: number; productId?: number } } = {}): Promise<{ port: any; name: string } | null> {
    // any: a Web Serial port (not in the DOM types yet)
    const serial = typeof navigator !== 'undefined' && (navigator as any).serial; // any: Web Serial is not in the DOM types yet
    if (!serial) return null;
    install();
    lastName = '';
    const api = root.api;
    if (o.usb && api && api.hwAutoPick) api.hwAutoPick(o.usb);
    try {
      const u = o.usb,
        port = await serial.requestPort(
          u ? { filters: [{ usbVendorId: u.vendorId, ...(u.productId !== undefined ? { usbProductId: u.productId } : {}) }] } : undefined
        );
      return port ? { port, name: lastName } : null;
    } catch (x) {
      if ((x as Error).name === 'NotFoundError') return null;
      throw x;
    }
  }
  const api = { install, request, choose, label };
  root.PortPicker = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PortPicker: typeof PortPickerLib;
