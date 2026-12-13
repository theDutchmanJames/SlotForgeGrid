// Classification is a view of the physical field. It never changes sensor events,
// lane indices, race clocks, pit work or the overall finish condition.
// (race systems rework, BC4, docs/previews/race-systems-bop-classes-endurance.html section 3, option A "The class sets a cap") the one thing a
// class does on the track: each class may have a top speed, a brake and a pit-lane speed (%), live on oXigen through car control (carcontrol.ts
// 'class': one more source, the lowest wins), and a Carrera speed level programmed at the start. Empty: no cap (100 %). Suggested for new
// classes by their name: GT3 90/90/35, LMP 100/100/35, Classic 80/75/30 (CLASS_CAPS).
// (TypeScript, phase 2) the race engine, the heats and the profiles are typed when engine.js and race.js are converted: until then these functions take them untyped
const MultiClassLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const text = (x?: string | null) =>
    String(x ?? '')
      .trim()
      .slice(0, 100);
  const esc = (x: string | null | undefined) =>
    String(x ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const table = (x: unknown) =>
    (Array.isArray(x) ? x : String(x || '').split(','))
      .filter(v => String(v).trim() !== '')
      .map(Number)
      .filter(v => Number.isFinite(v) && v >= 0 && v <= 1000)
      .slice(0, 60);
  function cleanAssignments(rows: unknown) {
    const used = new Set();
    return (Array.isArray(rows) ? rows : [])
      .filter(r => r && text(r.driverId) && text(r.classId) && !used.has(text(r.driverId)) && used.add(text(r.driverId)))
      .map(r => ({ driverId: text(r.driverId), classId: text(r.classId) }));
  }
  const catalogue = <T extends { id: string }>(cars: { raceClass?: string }[], defs: T[]) =>
    defs.filter((c: T) => cars.some((car: { raceClass?: string }) => car.raceClass === c.id));
  const driverClass = (p: Pick<SF.MultiClassProfile, 'driverClasses'> | null | undefined, id: string | undefined) =>
    p?.driverClasses?.find((r: { driverId: string; classId: string }) => r.driverId === id)?.classId || '';
  function assignedClass(row: SF.MultiClassEntry, p: SF.MultiClassProfile | null | undefined, db: SF.MultiClassLookup) {
    if (row.teamId) {
      const ids = db.teams?.find((t: SF.MultiClassItem & { drivers?: string[] }) => t.id === row.teamId)?.drivers || [];
      const all = [...new Set([...ids, ...(row.driverId ? [row.driverId] : [])])].map(id => driverClass(p, id));
      return all.length && all[0] && all.every(c => c === all[0]) ? all[0] : '';
    }
    return driverClass(p, row.driverId);
  }
  // (2.4.0) the class chosen for this entry in the race (Home), when it is one of the system's classes
  const chosenClass = (row: SF.MultiClassEntry | null | undefined, p: SF.MultiClassProfile | null | undefined) =>
    row && row.raceClass && p && p.classes.some((c: SF.MultiClassProfileClass) => c.id === row.raceClass) ? row.raceClass : '';
  const carsFor = <C extends SF.MultiClassItem>(
    row: SF.MultiClassEntry,
    p: SF.MultiClassProfile | null | undefined,
    db: SF.MultiClassLookup<C>
  ) =>
    p?.assignment === 'roster'
      ? db.cars.filter(
          (c: C) =>
            c.raceClass === (chosenClass(row, p) || assignedClass(row, p, db)) &&
            p.classes.some((k: SF.MultiClassProfileClass) => k.id === c.raceClass)
        )
      : db.cars;
  function entryIssues(p: SF.MultiClassProfile | null | undefined, rows: SF.MultiClassEntry[], db: SF.MultiClassLookup) {
    if (p?.assignment !== 'roster') return [];
    return rows.flatMap((r: SF.MultiClassEntry, i: number) => {
      if (r.absent) return [];
      const cls = chosenClass(r, p) || assignedClass(r, p, db),
        label = r.teamId ? 'Team ' + (i + 1) : 'Entry ' + (i + 1);
      if (!cls || !p.classes.some((c: SF.MultiClassProfileClass) => c.id === cls)) return [label + ' needs a class: choose it here.'];
      const car = db.cars.find((c: SF.MultiClassItem) => c.id === r.carId);
      return !car || car.raceClass !== cls
        ? [
            label +
              ' needs a slotcar labelled ' +
              (p.classes.find((c: SF.MultiClassProfileClass) => c.id === cls)?.name || 'with its assigned class') +
              '.'
          ]
        : [];
    });
  }
  // (BC4) the caps a class may have: top speed, brake, pit-lane speed (% of full), and the Carrera speed value (0-15, the Control Unit's scale); a missing one is no cap
  const CLASS_CAPS: Record<string, { speed: number; brake: number; pit: number; cu: number }> = {
    gt3: { speed: 90, brake: 90, pit: 35, cu: 11 },
    lmp: { speed: 100, brake: 100, pit: 35, cu: 14 },
    classic: { speed: 80, brake: 75, pit: 30, cu: 9 }
  };
  /** the suggested caps for a new class by its name (GT3, LMP, Classic), or null */
  const suggestCaps = (name: unknown) => {
    const n = String(name || '').toLowerCase();
    const k = /gt3/.test(n) ? 'gt3' : /lmp|proto/.test(n) ? 'lmp' : /classic|histor|vintage/.test(n) ? 'classic' : '';
    return k ? { ...CLASS_CAPS[k] } : null;
  };
  const pctOrNull = (v: unknown, lo: number) => {
    const n = Number(v);
    return v === '' || v === null || v === undefined || !Number.isFinite(n) ? null : Math.max(lo, Math.min(100, Math.round(n)));
  };
  function capsOf(x: any) {
    // any: a class of the stored system, checked here
    const speed = pctOrNull(x && x.speed, 10),
      brake = pctOrNull(x && x.brake, 0),
      pit = pctOrNull(x && x.pit, 5),
      cu = Number(x && x.cu);
    return {
      ...(speed !== null && speed < 100 ? { speed } : {}),
      ...(brake !== null && brake < 100 ? { brake } : {}),
      ...(pit !== null && pit < 100 ? { pit } : {}),
      ...(Number.isInteger(cu) && cu >= 0 && cu <= 15 && String(x && x.cu).trim() !== '' ? { cu } : {})
    };
  }
  /** the caps of class id in a profile, on a car (car.classCap); null when the class has none */
  function capOf(p: { classes?: any[] } | null | undefined, id: string | undefined): SF.ClassCap | null {
    // any: a class of the cleaned profile (its caps are read by name)
    const k = p && Array.isArray(p.classes) ? p.classes.find((c: { id: string }) => c.id === id) : null;
    if (!k) return null;
    const c = capsOf(k);
    if (!Object.keys(c).length) return null;
    return { name: String(k.name || ''), speed: c.speed ?? 100, brake: c.brake ?? 100, pit: c.pit ?? 100, ...(c.cu ? { cu: c.cu } : {}) };
  }
  function clean(raw: any = {}) {
    // any: a stored Multi-Class System (or a race's copy of one), checked here
    const seen = new Set();
    return {
      name: text(raw.name) || 'New Multi-Class System',
      classes: (Array.isArray(raw.classes) ? raw.classes : [])
        .slice(0, 24)
        .filter((x: any) => x && text(x.id) && !seen.has(x.id) && seen.add(x.id)) // any: a class of the stored system, checked here
        .map((x: any) => ({
          // any: a class of the stored system, checked here
          id: text(x.id),
          name: text(x.name),
          color: /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : '#63b9db',
          icon: ['car', 'driver', 'layers', 'racesetups', 'none'].includes(x.icon) ? x.icon : 'car',
          points: table(x.points),
          ...capsOf(x)
        })),
      assignment: ['car', 'driver', 'team', 'roster'].includes(raw.assignment) ? raw.assignment : 'car',
      driverClasses: cleanAssignments(raw.driverClasses),
      heats: raw.heats === 'separate' ? 'separate' : 'mixed',
      pointsMode: ['overall', 'class', 'both'].includes(raw.pointsMode) ? raw.pointsMode : 'both',
      display: ['overall', 'grouped'].includes(raw.display) ? raw.display : 'grouped',
      announcements: raw.announcements !== false
    };
  }
  function freeze(profile: unknown, definitions: SF.RaceClass[]) {
    if (!profile) return null;
    const p = clean(profile);
    p.classes = p.classes
      .map((c: SF.MultiClassProfileClass) => {
        const d = definitions.find((x: { id: string }) => x.id === c.id);
        // (a class record without a colour tests false below, and keeps the system's colour)
        return d
          ? { ...c, name: text(d.name), color: /^#[0-9a-f]{6}$/i.test(d.color as string) ? d.color : c.color, icon: d.icon || 'car' }
          : null;
      })
      .filter(Boolean);
    return p;
  }
  function resolve(row: SF.MultiClassEntry, p: SF.MultiClassProfile | null | undefined, db: SF.MultiClassLookup) {
    if (!p) return '';
    if (p.assignment === 'roster') return chosenClass(row, p) || assignedClass(row, p, db);
    if (row.raceClass) return row.raceClass;
    const source =
      p.assignment === 'team'
        ? db.teams?.find((x: SF.MultiClassItem) => x.id === row.teamId)
        : p.assignment === 'driver'
          ? db.drivers?.find((x: SF.MultiClassItem) => x.id === row.driverId)
          : db.cars?.find((x: SF.MultiClassItem) => x.id === row.carId);
    return source?.raceClass || '';
  }
  function validate(p: SF.MultiClassProfile | null | undefined, rows: SF.MultiClassEntry[], setup: Partial<SF.RaceSetup> = {}) {
    if (!p) return [];
    const errors = [];
    if (!p.classes.length) errors.push('Choose at least one class in the Multi-Class System.');
    rows.forEach((r: SF.MultiClassEntry, i: number) => {
      if (!r.absent && !p.classes.some((c: SF.MultiClassProfileClass) => c.id === r.raceClass))
        errors.push(`Entry ${i + 1} needs a class included in this system.`);
    });
    // (audit 2026-11) only a race in heats has finals: a plain race keeps a hidden value from when it was heats
    if (p.heats === 'separate' && setup && setup.sessionType === 'heats' && setup.finals && setup.finals !== 'none')
      errors.push('Separate class heats require finals to be off. Overall A/B finals mix classes; use mixed heats for that format.');
    return errors;
  }
  function splitSchedule(schedule: SF.HeatPlace[][], rows: { raceClass?: string }[], p: SF.MultiClassProfile | null | undefined) {
    if (!p || p.heats !== 'separate') return schedule;
    return schedule.flatMap((h: SF.HeatPlace[]) =>
      p.classes
        .map((c: SF.MultiClassProfileClass) => h.filter((e: SF.HeatPlace) => rows[e.p!]?.raceClass === c.id))
        .filter((h: SF.HeatPlace[]) => h.length)
    );
  }
  const out = (c: { dq?: unknown; retired?: unknown; damageOut?: unknown; dmgOut?: unknown; failOut?: unknown }) =>
    !!(c.dq || c.retired || c.damageOut || c.dmgOut || c.failOut);
  function decorate(rows: any, p: SF.MultiClassProfile | null | undefined, measure: any) {
    // any: a standings list (a race's, or a heat event's rows), read loosely and spread; any: gives laps, time and best (bestMode: by the best lap) of a row
    if (!p) return rows;
    const by = new Map();
    return rows.map((x: any) => {
      // any: a row of the standings list (see above)
      const c = x.car || x,
        cls = !c.virtualRival && p.classes.find((k: SF.MultiClassProfileClass) => k.id === (c.raceClass || x.raceClass));
      if (!cls) return x;
      const a = by.get(cls.id) || [];
      by.set(cls.id, a);
      const leader = a[0],
        v = measure ? measure(x) : { laps: c.laps, time: c.total, best: c.best };
      const z = {
        ...x,
        raceClass: cls.id,
        className: cls.name,
        classColor: cls.color,
        classIcon: cls.icon,
        classPos: out(c) ? null : a.length + 1,
        classBest: c.best ?? null,
        classGap: null
      };
      if (!out(c)) {
        if (!leader) z.classGap = { kind: 'leader', value: 0 };
        else if (v.bestMode)
          z.classGap =
            Number.isFinite(v.best) && Number.isFinite(leader.v.best) ? { kind: 'time', value: Math.max(0, v.best - leader.v.best) } : null;
        else
          z.classGap =
            v.laps !== leader.v.laps
              ? { kind: 'laps', value: Math.max(0, leader.v.laps - v.laps) }
              : Number.isFinite(v.time) && Number.isFinite(leader.v.time)
                ? { kind: 'time', value: Math.max(0, v.time - leader.v.time) }
                : null;
        a.push({ v });
      }
      return z;
    });
  }
  function attach(R: any, cfg: any) {
    // any: the engine race, given its class methods here; any: the race config, read by name
    if (!cfg.multiclass) return;
    R.multiclass = clean(cfg.multiclass);
    R.cars.forEach((c: SF.Car) => {
      const cls = R.multiclass.classes.find((x: SF.MultiClassProfileClass) => x.id === c.raceClass);
      if (cls) Object.assign(c, { className: cls.name, classColor: cls.color });
      const cap = capOf(R.multiclass, c.raceClass); // (BC4: what the class does on the track, car control reads it)
      if (cap) c.classCap = cap;
      else delete c.classCap;
    });
    // (audit 2026-11, speed) the race screen asks several times per update: the answer is kept while nothing in the result changed, for at most 100 ms
    // (gaps by distance move with the clock). Each caller gets its own copies.
    let memo: { key: string; at: number; rows: object[] } | null = null;
    const keyOf = () =>
      R.status +
      '|' +
      R.cars
        .map((c: SF.Car) =>
          [
            c.laps.length,
            c.done,
            c.dq,
            c.retired,
            c.dmgOut,
            c.failOut,
            c.outOfFuel,
            c.points,
            c.adjMs,
            c.adjLaps,
            c.adjPoints,
            c.removed?.length,
            c.invalid?.length,
            c.extraMs,
            c.best,
            c.pending?.length,
            c.sector
          ].join(':')
        )
        .join(',');
    R.classStandings = () => {
      const key = keyOf(),
        at = Date.now();
      if (!memo || memo.key !== key || at - memo.at > 100 || at < memo.at) memo = { key, at, rows: classRows() };
      return memo.rows.map((x: object) => ({ ...x }));
    };
    const classRows = () => {
      const rows = decorate(R.standings(), R.multiclass, (x: SF.RaceStanding) => ({
        laps: R.lapsOf(x.car),
        time: R.timeOf(x.car),
        best: x.car.best,
        bestMode: R.type === 'practice' || R.type === 'qualifying'
      }));
      if (R.distance || R.compare)
        rows.forEach((x: SF.RaceClassStanding) => {
          if (x.classPos > 1) {
            const leader = rows.find((y: SF.RaceClassStanding) => y.raceClass === x.raceClass && y.classPos === 1);
            const v = leader ? R.distanceGapTo(x.car, leader.car) : null;
            x.classGap = Number.isFinite(v) ? { kind: 'time', value: v } : null;
          }
        });
      const pts = scoreHeat(
        rows.map((x: SF.RaceClassStanding) => ({
          ...x.car,
          pos: x.pos,
          laps: R.lapsOf(x.car),
          adjPoints: R.adjOf(x.car).points,
          pluginPoints: R.pluginPointsOf?.(x.car, x.pos) || 0
        })),
        R.multiclass,
        cfg.classPoints || [],
        cfg.classFastestBonus || 0
      );
      return rows.map((x: SF.RaceClassStanding) => {
        const times = rows
          .filter((y: SF.RaceClassStanding) => y.raceClass === x.raceClass && !out(y.car) && Number.isFinite(y.car.best) && y.car.best! > 0)
          .map((y: SF.RaceClassStanding) => y.car.best!);
        return {
          ...x,
          classBest: times.length ? Math.min(...times) : null,
          classPoints:
            R.multiclass.pointsMode === 'overall' || !cfg.classPoints?.length
              ? null
              : (pts.find((y: { lane: number; points: number }) => y.lane === x.car.lane)?.points ?? null)
        };
      });
    };
    const display = R.displayStandings?.bind(R) || R.standings.bind(R);
    R.displayStandings = () => {
      const cls = new Map<SF.Car, SF.RaceClassStanding>(R.classStandings().map((x: SF.RaceClassStanding) => [x.car, x]));
      return display().map((x: SF.RaceStanding) =>
        cls.has(x.car) ? { ...cls.get(x.car), ...x, classPos: cls.get(x.car)!.classPos, classGap: cls.get(x.car)!.classGap } : x
      );
    };
  }
  function scoreHeat(rows: any, p: SF.MultiClassProfile, points: number[], bonus = 0) {
    // any: the rows of a heat or a race (spread with their car's fields), read loosely
    return p.classes.flatMap((cls: SF.MultiClassProfileClass) => {
      const pool = rows.filter((r: { raceClass?: string }) => r.raceClass === cls.id),
        eligible = pool.filter((r: { dq?: unknown; retired?: unknown }) => !out(r)),
        best = eligible
          .filter((r: { best: number }) => Number.isFinite(r.best) && r.best > 0)
          .sort((a: { best: number }, b: { best: number }) => a.best - b.best)[0],
        pt = cls.points.length ? cls.points : points;
      return pool.map((r: any) => {
        // any: a row (see above): its figures are read loosely
        const pos = eligible.indexOf(r) + 1;
        return {
          ...r,
          overallPos: r.pos,
          pos: pos || pool.indexOf(r) + 1,
          classPos: pos || null,
          points: pos ? (pt[pos - 1] || 0) + (r.adjPoints || 0) + (r.pluginPoints || 0) + (r === best ? bonus : 0) : 0,
          bonus: r === best ? bonus : 0
        };
      });
    });
  }
  function heatStandings(H: any, cfg: any, extra: unknown, create: (cfg: object) => any) {
    // any: the heat race (engine/heats.ts H, untyped); any: its config, read by name; any: a new heat race (H, untyped)
    const p = cfg.multiclass;
    if (!p) return [];
    const main = new Map(H.overall(extra).map((x: { participant: number; pos: number }) => [x.participant, x.pos]));
    return p.classes.flatMap((cls: SF.MultiClassProfileClass) => {
      // Reuse the existing dropped/best/average heat and final scoring rules.
      const C = create({
        ...cfg,
        resultBy: cfg.classResultBy || cfg.resultBy,
        points: cfg.classPointsTable || cfg.points,
        multiclass: null
      });
      C.idx = H.idx;
      C.finalPlan = H.finalPlan;
      C.results = (extra ? H.results.concat([extra]) : H.results).map((h: SF.HeatResult) => ({
        ...h,
        rows: scoreHeat(h.rows, p, cfg.classPointsTable || cfg.points || [], H.scoring.fastestBonus).filter(
          (r: { raceClass?: string }) => r.raceClass === cls.id
        )
      }));
      const rows = C.overall().filter((r: { raceClass?: string }) => r.raceClass === cls.id),
        kind = C.kind(rows),
        lead = rows[0]?.score,
        best = rows
          .filter((r: { dq?: boolean; best: number }) => !r.dq && Number.isFinite(r.best) && r.best > 0)
          .map((r: { best: number }) => r.best);
      let place = 0;
      return rows.map((r: { dq?: boolean; scorePoints: number; score: number; participant: number }, i: number) => ({
        ...r,
        classPos: r.dq ? null : ++place,
        className: cls.name,
        classColor: cls.color,
        classIcon: cls.icon,
        classPoints: p.pointsMode === 'overall' ? null : r.scorePoints,
        classBest: best.length ? Math.min(...best) : null,
        classGap: r.dq
          ? null
          : i === 0
            ? { kind: 'leader', value: 0 }
            : Number.isFinite(r.score) && Number.isFinite(lead)
              ? { kind, value: Math.max(0, kind === 'time' ? r.score - lead : lead - r.score) }
              : null,
        overallPos: main.get(r.participant)
      }));
    });
  }
  function scopedSession(s: any, id: string) {
    // any: a saved session: its class fields are read loosely
    if (!s?.multiclass?.classes?.some((c: { id: string }) => c.id === id)) return { ...s, standings: [], classScope: id };
    const source = s.classStandings?.length ? s.classStandings : s.standings || [];
    return {
      ...s,
      classScope: id,
      standings: source
        .filter((r: { raceClass?: string; virtualRival?: unknown }) => r.raceClass === id && !r.virtualRival)
        .map((r: { classPos?: number }, i: number) => ({ ...r, pos: r.classPos || i + 1 }))
    };
  }
  // A compact finished-event view. Send totals, not a second full lap history,
  // to viewers; the last heat's engine does not represent the whole field.
  function eventRows(H: any, people: any, laps: SF.LapFields[], spent: number[][], extras = new Map()) {
    // any: the heat race (engine/heats.ts H, untyped); any: the participants (a missing one reads as {})
    const S = typeof module !== 'undefined' ? require!('./stats.js') : root.Stats;
    const rows = H.overall(),
      classes = H.classOverall(),
      kind = H.kind(rows),
      lead = rows[0]?.score;
    return rows.map((r: any) => {
      // any: a row of the heat race's overall result (H.overall, untyped)
      const p = people[r.participant] || {},
        mine = laps.filter((l: SF.LapFields) =>
          p.asTeam ? l.teamId === p.teamId : l.driverId === p.driverId && (!p.carId || l.carId === p.carId)
        );
      const valid = mine.filter((l: SF.LapFields) => !l.invalid && !l.tooSlow && !l.late && l.time > 0),
        times = valid.filter((l: SF.LapFields) => !l.pit).map((l: SF.LapFields) => l.time),
        extra = extras.get(r.participant);
      const cls = classes.find((c: { participant: number }) => c.participant === r.participant),
        gap =
          r.pos === 1
            ? { kind: 'leader', value: 0 }
            : Number.isFinite(r.score) && Number.isFinite(lead)
              ? { kind, value: Math.max(0, kind === 'time' ? r.score - lead : lead - r.score) }
              : null;
      return {
        ...p,
        dq: !!r.dq,
        retired: !!r.retired,
        participant: r.participant,
        pos: r.pos,
        aggregate: true,
        lane: r.participant,
        driverName: p.asTeam ? p.teamName : p.driverName,
        raceClass: r.raceClass,
        className: cls?.className,
        classColor: cls?.classColor,
        classIcon: cls?.classIcon,
        classPos: cls?.classPos,
        classPoints: cls?.classPoints,
        classBest: cls?.classBest,
        classGap: cls?.classGap,
        gap: r.pos === 1 ? '' : gapText(gap),
        resultStats: {
          laps: r.laps,
          total: spent.find((x: number[]) => x[0] === r.participant)?.[1] ?? null,
          best: r.best,
          average: times.length ? times.reduce((a: number, b: number) => a + b, 0) / times.length : null,
          consistency: S.consistency(valid.filter((l: SF.LapFields) => !l.pit).map((l: SF.LapFields) => l.time)),
          penalties: extra?.pen || 0,
          invalid: mine.filter((l: SF.LapFields) => l.invalid).length,
          pit: mine.filter((l: SF.LapFields) => l.pit).length
        }
      };
    });
  }
  function view<T extends { raceClass?: string; car?: { raceClass?: string }; classPos?: number | null; className?: string }>(
    rows: T[],
    mode: string,
    id: string
  ) {
    if (mode === 'class')
      return rows
        .filter((x: T) => (x.raceClass || x.car?.raceClass) === id)
        .sort((a: T, b: T) => (a.classPos || 999) - (b.classPos || 999));
    if (mode === 'grouped')
      return rows
        .slice()
        .sort((a: T, b: T) => (a.className || '~').localeCompare(b.className || '~') || (a.classPos || 999) - (b.classPos || 999));
    return rows;
  }
  const gapText = (g: { kind: string; value: number } | null | undefined) =>
    !g
      ? '—'
      : g.kind === 'leader'
        ? 'Class leader'
        : g.kind === 'laps'
          ? `+${g.value} lap${g.value === 1 ? '' : 's'}`
          : g.kind === 'points'
            ? `−${Math.round(g.value * 100) / 100} pts`
            : g.kind === 'distance'
              ? `+${Math.round(g.value * 100) / 100} m`
              : `+${(g.value / 1000).toFixed(3)}`;
  const badge = (x: { className?: string; classColor?: string; classIcon?: string } | null | undefined) =>
    x?.className
      ? `<span class="mc-badge" style="--mc:${esc(x.classColor)}">${x.classIcon && x.classIcon !== 'none' && root.Icons ? root.Icons.svg(x.classIcon, { size: 14 }) : ''}${esc(x.className)}</span>`
      : '';
  function resultsHtml(rows: any[], p: SF.MultiClassProfile | null | undefined, winners = false) {
    // any: the rows of a class result (a race's or a heat event's), read loosely
    if (!p) return '';
    const lists = p.classes
      .map((cls: SF.MultiClassProfileClass) => ({
        cls,
        rows: rows.filter((r: { raceClass?: string; car?: { raceClass?: string } }) => (r.raceClass || r.car?.raceClass) === cls.id)
      }))
      .filter((g: { rows: unknown[] }) => g.rows.length);
    return `<section class="mc-results"><h3>${winners ? 'Class winners' : 'Class classification'}</h3><div class="mc-results-grid">${lists
      .map(({ cls, rows }: { cls: SF.MultiClassProfileClass; rows: any[] }) => {
        // any: the rows of a class result (see above)
        const list = winners
          ? rows.filter((x: any) => x.classPos === 1 && (Array.isArray(x.car?.laps) ? x.car.laps.length : Number(x.laps)) > 0).slice(0, 1) // any: a row of a class result (see above)
          : rows;
        return `<article style="--mc:${esc(cls.color)}"><h4>${esc(cls.name)}</h4>${list.length ? list.map((x: any) => `<div class="mc-result-row"><b>${x.classPos || '—'}. ${esc(x.car?.driverName || x.teamName || x.driverName)}</b><span>${winners ? 'Class winner' : gapText(x.classGap)}</span>${Number.isFinite(x.classPoints) && p.pointsMode !== 'overall' ? `<strong>${x.classPoints} class points</strong>` : ''}</div>`).join('') : 'No classified finisher'}</article>`; // any: a row of a class result (see above)
      })
      .join('')}</div></section>`;
  }
  const api = {
    CLASS_CAPS,
    suggestCaps,
    capsOf,
    capOf,
    clean,
    catalogue,
    driverClass,
    assignedClass,
    carsFor,
    entryIssues,
    freeze,
    resolve,
    validate,
    splitSchedule,
    decorate,
    attach,
    scoreHeat,
    heatStandings,
    scopedSession,
    eventRows,
    view,
    gapText,
    badge,
    resultsHtml,
    table
  };
  root.MultiClass = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var MultiClass: typeof MultiClassLib;
