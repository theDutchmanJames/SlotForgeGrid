'use strict';
// (SlotForge Grid, Carrera, docs/previews/carrera-connect-and-join.html 1A) Connect finds the PC-Unit by itself: the page asks Web Serial for
// the ports of the PC-Unit's chip (navigator.serial.requestPort with a USB filter) and first tells the main process to pick by itself
// (hw:auto-pick { vendorId, productId? }). Electron's 'select-serial-port' then answers without the app's picker when exactly one port matches,
// says none when no port matches, and shows the picker with only the matching ports when several do. A request without the wish (Choose it
// myself, another device) always shows the picker with the whole list, as before. The wish is for the next request only.
// Pure: tests/serialpick.test.ts.

type Port = { portId: string; vendorId?: number | string; productId?: number | string };
type Wish = { vendorId: number; productId?: number } | null;

const num = (v: unknown) => (v === undefined || v === null || v === '' ? NaN : Number(v));
/** the wish of the page, cleaned (null: none) */
function cleanWish(o: unknown): Wish {
  const w = o as { vendorId?: unknown; productId?: unknown } | null;
  if (!w || typeof w !== 'object') return null;
  const vendorId = num(w.vendorId),
    productId = num(w.productId);
  if (!Number.isInteger(vendorId) || vendorId < 0 || vendorId > 0xffff) return null;
  return Number.isInteger(productId) && productId >= 0 && productId <= 0xffff ? { vendorId, productId } : { vendorId };
}
/** what 'select-serial-port' does with the list: pick one port, show the picker with these ports, or answer none */
function decide(list: Port[] | null | undefined, wish: Wish): { pick: string } | { ask: Port[] } | { none: true } {
  const all = Array.isArray(list) ? list : [];
  if (!wish) return { ask: all };
  const match = all.filter(p => num(p.vendorId) === wish.vendorId && (wish.productId === undefined || num(p.productId) === wish.productId));
  if (match.length === 1) return { pick: String(match[0].portId) };
  if (!match.length) return { none: true };
  return { ask: match };
}

module.exports = { cleanWish, decide };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own)
