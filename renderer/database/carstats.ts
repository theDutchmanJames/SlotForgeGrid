// database: slotcar statistics and the shared car editor
// (part of renderer/database.js: loaded just before it by index.html; the parts share the page's global scope)
// Derived statistics from the repository. SQLite maintains rebuildable summaries;
// the legacy JSON backend calculates the same figures when requested.
const CAR_STATS = [
  {
    key: '_mileage',
    label: 'Mileage',
    hint: 'The distance this car has driven, worked out as the Car Mileage card on Home does: every lap that counts, times the track length. Laps on a track without a length are left out.'
  },
  {
    key: '_mileageSince',
    label: 'Mileage Since Last Service',
    hint: 'The same distance, counted from the day of the last Reset (all of it until the car is serviced for the first time).'
  },
  { key: '_lastDriven', label: 'Last Driven', hint: 'The day of the last lap saved with this car (Never until it has driven).' },
  {
    key: '_sessions',
    label: 'Sessions Driven',
    hint: 'The sessions this car has laps in: races, qualifyings and practices. Time Token Sessions are counted apart and not here.'
  },
  {
    key: '_wins',
    label: 'Wins',
    hint: 'The races this car won: first place, not retired or disqualified. A practice or a qualifying has no winner.'
  },
  {
    key: '_deslots',
    label: 'Deslots',
    hint: 'The deslots the oXigen dongle saw, saved with the results of each race. For a race where nothing was saved (Carrera, older results): the laps slower than the deslot time of their track (Tracks, Lap time limits), laps with a pit stop left out; a track without a deslot time has none there.'
  },
  {
    key: '_fastest',
    label: 'Fastest Lap Ever',
    hint: 'The fastest valid lap of this car on any track, and the track. A lap that is invalid, too slow, late or with a pit stop does not count.'
  }
].map(f => ({ ...f, id: f.key, group: 'stats', type: 'carstat', custom: false }));
const CAR_TRACKS = {
  key: '_byTrack',
  id: '_byTrack',
  group: 'stats',
  label: 'Best Lap per Track',
  type: 'cartracks',
  custom: false,
  hint: 'The valid laps of this car on each track: how many, the best lap and the average.'
};
// (SlotForge Grid, device-statistics preview §1 A) one number for the deslots, the source under it: seen by the device, estimated from slow laps
const deslotSplit = (d: { deslots: number | null; deslotsSeen?: number }) => {
  const total = Number(d.deslots) || 0,
    seen = Math.min(total, Number(d.deslotsSeen) || 0);
  return { total, seen, guessed: total - seen };
};
const deslotSource = (d: { deslots: number | null; deslotsSeen?: number }) => {
  const x = deslotSplit(d);
  return !x.total
    ? ''
    : x.seen && x.guessed
      ? ` (device ${x.seen} · estimated ${x.guessed})`
      : x.seen
        ? ' (seen by the device)'
        : ' (estimated from slow laps)';
};
const deslotHtml = (d: { deslots: number | null; deslotsSeen?: number }) => {
  const x = deslotSplit(d);
  if (d.deslots === null) return 'Not available';
  const src = [
    x.seen ? `<span class="src dev">device</span> ${x.seen}` : '',
    x.guessed ? `<span class="src est">estimated</span> ${x.guessed}` : ''
  ]
    .filter(Boolean)
    .join(' · ');
  return `${x.total}${src ? `<small class="ds-src"> ${src}</small>` : ''}`;
};
// what the statistics say, in words: [id of the field] = text; the table of the tracks; and the loader (the laps, the sessions and the tracks of the database)
const carStatTexts = (d: ReturnType<typeof CarStats.details>) => ({
  _mileage: Stats.fmtDist(d.mileage.distance, dUnit()),
  _mileageSince: Stats.fmtDist(d.mileageSince.distance, dUnit()),
  _lastDriven: d.lastDriven ? plainDate(d.lastDriven) : 'Never',
  _sessions: String(d.sessions),
  _wins: String(d.wins),
  _deslots: d.deslots === null ? 'Not available' : String(d.deslots) + deslotSource(d),
  _fastest: d.fastest ? `${Stats.fmtMs(d.fastest.time)}${d.fastest.trackName ? ' on ' + d.fastest.trackName : ''}` : '–'
});
const carTracksHtml = (d: ReturnType<typeof CarStats.details>) =>
  !d.tracks.length
    ? '<span class="muted">No valid laps yet.</span>'
    : `<table class="fields svc-tracks"><thead><tr><th>Track</th><th>Laps</th><th>Best</th><th>Average</th></tr></thead><tbody>${d.tracks.map((t: ReturnType<typeof CarStats.details>['tracks'][number]) => `<tr><td>${esc(t.name || '–')}</td><td>${t.laps}</td><td>${esc(Stats.fmtMs(t.best))}</td><td>${esc(Stats.fmtMs(t.avg))}</td></tr>`).join('')}</tbody></table>`;
const loadCarStats = (item: NonNullable<Parameters<typeof CarStats.details>[0]>) =>
  api.carStatistics
    ? api.carStatistics(item.id)
    : Promise.all([api.list('laps'), api.list('sessions'), api.list('tracks')]).then(([laps, sessions, tracks]) =>
        CarStats.details(item, laps, sessions, tracks)
      );
// a mark for the list and the cards of the slotcars that need servicing
const rowMark = (e: string, i: Parameters<typeof CarStats.status>[0] & { paddock?: { archived?: boolean } }) =>
  (e === 'slotcars' && i.paddock
    ? `<span class="badge paddock-source" title="Details managed in SlotForge Paddock">Paddock${i.paddock.archived ? ' · unavailable' : ''}</span>`
    : '') +
  (e === 'slotcars' && CarStats.status(i).due
    ? '<span class="svc-due" title="The laps since the last service have reached the service interval">Service due</span>'
    : '');
function libraryEditorApi() {
  return {
    ...api,
    paddockSharedCar: api.libraryCar,
    paddockSharedSave: api.librarySave,
    paddockSharedSaves: api.librarySaves,
    paddockSharedRetry: api.libraryRetry,
    paddockSharedResolve: api.libraryResolve
  };
}
