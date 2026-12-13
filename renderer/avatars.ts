// The standard avatars: a picture for each lane, shown by the Avatar widget for a driver who has no picture of their own (or for a lane with nobody in it),
// so there is always something to see. A picture set of the kind "Avatars" (Customization > Picture sets) replaces them, lane by lane.
// The standard pictures are the files renderer/avatars/Lane1.png to Lane8.png (transparent PNG files, kept exactly as they were made). To change them, replace those files.
const AvatarsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const LANES = 8; // the standard pictures
  // (SlotForge Grid, phase 4) every car has one: car 9 on takes the helmets again (car 9 the one of car 1, car 17 too ...). The car is told apart by
  // its roundel (number and colour) next to the picture, which every screen that shows the helmet of a car past 8 draws.
  const CARS = ((typeof module !== 'undefined' ? require!('./cars.js') : root.Cars) as typeof CarsLib).MAX_CARS;
  const STANDARD = Array.from({ length: LANES }, (_, i) => `avatars/Lane${i + 1}.png`); // (an address in the renderer folder: the app and the Live Race pages on phones both find it there)
  // the key of the picture a car shares (car 9, 17, 25 and 33 share the one of car 1): "1" … "8"
  const slotOf = (lane: number) => String((lane % LANES) + 1);
  // the picture for a car (0 = car 1): the picture of the chosen set for that car; else, from car 9 on, the set's picture of the car it shares its
  // helmet with (car 9: car 1); else the standard one. opt: the settings of an Avatar widget.
  // A widget set to "no avatars" (imageSet: 'none') gives nothing: the first letter of the name is shown instead.
  const forLane = (opt: SF.WidgetOptions | null | undefined, lane?: string | number) => {
    if (opt && opt.imageSet === 'none') return '';
    const n = Math.round(Number(lane));
    if (!Number.isFinite(n) || n < 0 || n >= CARS) return '';
    const set = opt && opt.laneAvatars && typeof opt.laneAvatars === 'object' ? opt.laneAvatars : null,
      pick = (key: string) => (set && typeof set[key] === 'string' && set[key]) || '';
    return pick(String(n + 1)) || pick(slotOf(n)) || STANDARD[n % LANES];
  };
  // does the car share its standard helmet with a car before it (car 9 on)? Then a screen shows its roundel with it.
  const shared = (lane: unknown) => Number.isInteger(lane) && (lane as number) >= LANES;
  const api = { LANES, CARS, STANDARD, slotOf, forLane, shared };
  root.Avatars = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Avatars: typeof AvatarsLib;
