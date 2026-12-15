// SlotForge Grid: how many cars a race can have, and how a car is told apart (impact study §11.1 and §11.8).
// A car has a slot (0 … MAX_CARS − 1): the index the race screen, the widgets and the results use. On a digital track the slot is not a
// physical lane: the car changes lanes. The device key (an oXigen controller ID, a Carrera car address) is kept beside it (entry.address).
// The colours: every palette of the app keeps its own first 8 (the lane colours as they were), then shares 12 more. From car 21 a colour
// comes back, with a pattern and always with the car number: a car is never told apart by colour alone.
const CarsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const MAX_CARS = 39; // every usable oXigen controller ID (1–39); Carrera Digital: 6 cars + ghost + pace car
  const CARRERA_CARS = 8;
  const REMOTE_SLOTS = 48; // a phone's command may name slot 0 … 47 (39 rounded up, room for later)
  // colours 9–20: chosen to stay apart from the first 8 of every palette, also for colour-blind viewers (a "Bold" qualitative set)
  const EXTRA = [
    '#7f3c8d',
    '#11a579',
    '#3969ac',
    '#f2b701',
    '#e73f74',
    '#80ba5a',
    '#e68310',
    '#008695',
    '#cf1c90',
    '#4b4b8f',
    '#a5aa99',
    '#f97b72'
  ];
  const PALETTE_SIZE = 8 + EXTRA.length; // 20
  // a palette of 20 from the 8 colours a module had
  const extend = (base8: readonly string[]) => [...base8.slice(0, 8), ...EXTRA];
  // the colour of a slot in such a palette (car 21 gets colour 1 again, with a pattern)
  const colourAt = (palette: readonly string[], slot: number) => palette[Math.abs(Math.floor(Number(slot)) || 0) % palette.length];
  // from car 21 on a colour is repeated: the screens add a pattern (a stripe) and the car number
  const repeats = (slot: number) => Number.isInteger(slot) && slot >= PALETTE_SIZE;
  const isSlot = (slot: unknown): slot is number => Number.isInteger(slot) && (slot as number) >= 0 && (slot as number) < MAX_CARS;
  // the grid of a race on this track: its "Cars that race at once", else what the timing hardware races by itself (fixed: the Carrera Control
  // Unit's six driver addresses, or oXigen's 39 controller IDs in "On the track", where Car N is controller N; the lanes then only draw the
  // track), else its lanes. The track's own number and its lanes are at most what the timing hardware can race at once (cap; 0: no device);
  // a fixed grid is the device's own slots and may be wider (oXigen: a slot for each of 39 IDs, at most 20 cars of them on one track)
  const gridOf = (track: { lanes?: unknown; cars?: unknown } | null | undefined, cap = 0, fixed = 0) => {
    const own = Math.floor(Number(track && track.cars)),
      lim = cap > 0 ? Math.min(cap, MAX_CARS) : MAX_CARS;
    if (own > 0) return Math.min(own, lim);
    if (track && fixed > 0) return Math.min(Math.floor(fixed), MAX_CARS);
    return Math.max(0, Math.min(Math.floor(Number(track && track.lanes)) || 0, lim));
  };
  // "Car 3" for slot 2
  const label = (slot: number) => 'Car ' + (Math.floor(Number(slot)) + 1);

  // ---- the car roundel (phase 4): the car's number on the car's colour, one small mark for a car on every screen ----
  // The colour comes from the screen (its layout's lane colour, a Garage colour), else the app's own palette. From car 21 the colour is one that
  // car 1-20 has too: the roundel then has a pattern (diagonal stripes and a light ring), and the number always says which car it is.
  const APP = extend(['#e5484d', '#3b82f6', '#f5c211', '#3ecf8e', '#a46bff', '#ff7a3d', '#22c5d6', '#e879b9']); // (the app's car colours, as HomeStats.laneColor: the race screen, Race over, Live Race)
  const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
  // black or white for the number, whichever reads better on the colour (WCAG relative luminance)
  const inkOn = (hex: string) => {
    const h = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, c => c + c) : hex,
      lin = (i: number) => {
        const v = parseInt(h.slice(i, i + 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      },
      L = 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5);
    return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#111418' : '#ffffff';
  };
  const esc = (s: unknown) =>
    String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
  // o.size: 'sm' | 'md' | 'lg' (CSS sizes; default: 1.6em, follows the text); o.title: the name said with it (a tooltip and the label for a screen reader)
  function roundel(slot: unknown, colour?: string | null, o: { size?: string; title?: string } = {}) {
    if (!isSlot(slot)) return '';
    const bg = HEX.test(String(colour || '')) ? String(colour) : colourAt(APP, slot),
      ring = repeats(slot),
      name = label(slot) + (o.title ? ' · ' + o.title : '');
    // (the number is drawn by the style sheet from data-car: it is a picture of the car, named by its label, not text that is read or copied with the row)
    return `<span class="car-roundel${o.size ? ' car-roundel-' + esc(o.size) : ''}" data-car="${slot + 1}"${ring ? ' data-ring="1"' : ''} style="--car:${bg};--car-ink:${inkOn(bg)}" role="img" aria-label="${esc(name)}" title="${esc(name)}"></span>`;
  }

  const api = {
    MAX_CARS,
    CARRERA_CARS,
    REMOTE_SLOTS,
    EXTRA,
    PALETTE_SIZE,
    APP,
    extend,
    colourAt,
    repeats,
    isSlot,
    label,
    gridOf,
    inkOn,
    roundel
  };
  root.Cars = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Cars: typeof CarsLib;
