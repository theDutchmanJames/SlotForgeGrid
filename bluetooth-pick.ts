'use strict';
// (phase 7) Choosing the Carrera AppConnect 30369 over Bluetooth LE (renderer/carrerable.ts), and the Scalextric Pro (ARC Pro) powerbase
// (renderer/arcble.ts): navigator.bluetooth.requestDevice asks for devices named Control_Unit, or whose name starts with "Scalextric ARC" (never
// "DfuArcBL", a powerbase in its firmware update mode), and Electron fires 'select-bluetooth-device' on the window again and again (every device
// it finds, and once more when the scan goes idle) until the callback of that request is answered. One request is one pending state here, until
// its callback is called once:
//   - two or more units (Control Units, powerbases): the app's own picker opens at once (ask), as the COM ports do; later events only update the
//     list it answers from, they never ask again nor cancel the request. Grid never picks between two of them by itself;
//   - one unit: it is taken by itself only when the scan is over (an event whose devices did not change: Electron's idle event) or at the
//     time limit, so a second unit found a few seconds later still gets the picker;
//   - none at the end: the request is cancelled ('').
// Pure (timers are given), so tests drive it with fake events: tests/bluetoothpick.test.ts.

type BtDevice = { deviceId: string; deviceName?: string };
type PickItem = { portId: string; displayName: string };
type Timers = { set: (fn: () => void, ms: number) => unknown; clear: (t: unknown) => void };
type PickerOptions = {
  /** open the app's picker with these items; answer(id) is called once with the chosen id, or '' */
  ask: (kind: string, list: PickItem[], answer: (id: string) => void) => void;
  /** the picker is open and the list changed (optional: the open picker keeps the list it shows) */
  update?: (kind: string, list: PickItem[]) => void;
  timers?: Timers;
  /** the most time the scan is given before the only unit is taken (or none cancels) */
  limitMs?: number;
  /** the name Chromium reports for a Carrera Control Unit */
  name?: string;
};
/** the devices Grid connects to over Bluetooth: the Carrera AppConnect (Control_Unit) and a Scalextric ARC powerbase, never one in its update mode */
const ARC_PREFIX = 'Scalextric ARC',
  DFU_NAME = 'DfuArcBL';
const isUnit = (deviceName: string | undefined, name: string) =>
  !!deviceName && !deviceName.startsWith(DFU_NAME) && (deviceName === name || deviceName.startsWith(ARC_PREFIX));

const LIMIT_MS = 15000;

function createBluetoothPicker(o: PickerOptions) {
  const timers: Timers = o.timers || { set: (fn, ms) => setTimeout(fn, ms), clear: t => clearTimeout(t as NodeJS.Timeout) },
    limitMs = Number(o.limitMs) > 0 ? Number(o.limitMs) : LIMIT_MS,
    name = o.name || 'Control_Unit';
  // the request that waits for its answer (null: none)
  let pending: {
    callback: (id: string) => void;
    units: BtDevice[];
    seen: string; // the devices of the last event, to see the idle event (nothing new)
    limit: unknown;
    open: boolean; // the picker is showing
  } | null = null;
  const items = (units: BtDevice[]): PickItem[] =>
    units.map(d => ({ portId: d.deviceId, displayName: `${String(d.deviceName).trim()} (Bluetooth ${d.deviceId})` }));
  // answer the request once, and forget it
  const answer = (id: string) => {
    const p = pending;
    if (!p) return;
    pending = null;
    timers.clear(p.limit);
    p.callback(id);
  };
  const openPicker = () => {
    const p = pending!; // (!: only called while a request waits)
    p.open = true;
    o.ask('bluetooth', items(p.units), (id: string) => {
      if (pending === p) answer(id || '');
    });
  };
  // the scan is over (idle, or the time limit): the only unit, the picker, or nothing
  const decide = () => {
    const p = pending;
    if (!p || p.open) return;
    if (p.units.length === 1) answer(p.units[0].deviceId);
    else if (!p.units.length) answer('');
    else openPicker();
  };
  /** Electron's 'select-bluetooth-device' (after event.preventDefault()) */
  function onEvent(devices: BtDevice[] | null | undefined, callback: (id: string) => void) {
    const all = Array.isArray(devices) ? devices : [],
      seen = all.map(d => `${d.deviceId}\u0000${d.deviceName || ''}`).join('\u0001');
    if (!pending) pending = { callback, units: [], seen: '', limit: timers.set(decide, limitMs), open: false };
    else pending.callback = callback; // (the same request: Electron hands the same answer again)
    const p = pending,
      idle = p.seen !== '' && seen === p.seen; // (nothing new: the scan went idle)
    p.seen = seen;
    const before = p.units.map(d => d.deviceId).join();
    p.units = all.filter(d => isUnit(d.deviceName, name));
    if (p.open) {
      if (o.update && p.units.map(d => d.deviceId).join() !== before) o.update('bluetooth', items(p.units));
      return;
    }
    if (p.units.length > 1) openPicker();
    else if (idle) decide();
  }
  return { onEvent, pending: () => !!pending, open: () => !!pending && pending.open };
}

module.exports = { createBluetoothPicker, LIMIT_MS, isUnit };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own)
