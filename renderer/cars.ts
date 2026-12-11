// SlotForge Digital: how many cars a race can have, and how a car is told apart (impact study §11.1 and §11.8).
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
  // the grid of a race on this track: its "Cars that race at once", else its lanes; at most what the timing hardware can race (cap; 0: no device)
  const gridOf = (track: { lanes?: unknown; cars?: unknown } | null | undefined, cap = 0) => {
    const own = Math.floor(Number(track && track.cars)) || Math.floor(Number(track && track.lanes)) || 0;
    return Math.max(0, Math.min(own, cap > 0 ? cap : MAX_CARS));
  };
  // "Car 3" for slot 2
  const label = (slot: number) => 'Car ' + (Math.floor(Number(slot)) + 1);

  const api = { MAX_CARS, CARRERA_CARS, REMOTE_SLOTS, EXTRA, PALETTE_SIZE, extend, colourAt, repeats, isSlot, label, gridOf };
  root.Cars = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Cars: typeof CarsLib;
