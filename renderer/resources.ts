// Resource accounting is independent of timing hardware, points and result approval.
// Race systems rework, BC10 (docs/previews/race-systems-bop-classes-endurance.html, section 5): resources from the device. Engine life in
// minutes at full throttle (40 a component, from the trigger: the incident ledger's share of each lap at full trigger); a used-up engine runs
// on at 90 % top speed (car control 'engine') until the next stop fits the spare (a component, +15 s standing: PitHold 'engine'). A repair
// credit for every deslot over the free deslots (a rookie has his 2 more, rookie.ts). Push-to-pass charges for the whole event (oXigen).
const ResourcesLib = (function (root: any) {
  // any: Node's globalThis or the page's, which the module hangs its global on
  const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
  const count = (x: unknown) => Math.max(0, Math.min(100000, Math.floor(Number(x) || 0)));
  function clean(x: any = {}) {
    // any: a Resource System as saved, or as its form holds it: every field is checked here
    const tyres = Object.fromEntries(['H', 'M', 'S', 'SS', 'US', 'HS', 'SH', 'INT', 'W'].map(k => [k, 0]));
    for (const [k, v] of Object.entries(x.tyres || { H: 3, M: 3, S: 3, INT: 2, W: 2 }))
      if (/^[A-Za-z0-9_-]{1,60}$/.test(k)) tyres[k] = count(v);
    return {
      name: String(x.name || 'Resource allocation')
        .trim()
        .slice(0, 100),
      owner: ['driver', 'car', 'team'].includes(x.owner) ? x.owner : 'team',
      scope: ['race', 'event', 'championship'].includes(x.scope) ? x.scope : 'event',
      tyresOn: x.tyresOn !== false,
      tyres,
      repairsOn: !!x.repairsOn,
      repairs: count(x.repairs ?? 5),
      componentsOn: !!x.componentsOn,
      components: count(x.components ?? 2),
      engineOn: !!x.engineOn,
      engineMinutes: Math.max(1, Math.min(6000, Number(x.engineMinutes) > 0 ? Number(x.engineMinutes) : ENGINE_MINUTES)),
      deslotOn: !!x.deslotOn,
      deslotFree: count(x.deslotFree ?? DESLOT_FREE),
      pushOn: !!x.pushOn,
      pushes: count(x.pushes ?? PUSHES)
    };
  }
  /** (BC10) the defaults: 40 minutes at full throttle an engine, 5 free deslots, 18 push charges, a spare engine fitted in 15 s, 90 % without one */
  const ENGINE_MINUTES = 40,
    DESLOT_FREE = 5,
    PUSHES = 18,
    ENGINE_FIT_MS = 15000,
    ENGINE_WORN_PCT = 90;
  function prepare(
    profile: SF.ResourceSystem,
    context: { runId?: string; champId?: string; eventName?: string; champName?: string },
    ledger: { accounts?: Record<string, SF.ResourceAccount> } = {}
  ) {
    if (!profile?.id) throw Error('Choose an existing Resource System.');
    const p = { ...clean(profile), id: profile.id };
    if (p.scope === 'championship' && !context.champId)
      throw Error('This Resource System requires a championship session loaded from Home.');
    if (!context.runId) throw Error('A resource event needs a stable ID.');
    const accounts = Object.fromEntries(
      Object.entries<SF.ResourceAccount>(ledger.accounts || {}).filter(
        ([, a]) => p.scope === 'championship' && a.profileId === p.id && a.scope === 'championship' && a.scopeId === context.champId
      )
    );
    return {
      v: 1,
      runId: context.runId,
      profile: p,
      champId: context.champId || '',
      eventName: String(context.eventName || 'Event').slice(0, 100),
      champName: String(context.champName || 'Championship').slice(0, 100),
      createdAt: new Date().toISOString(),
      accounts: clone(accounts),
      events: [],
      revision: 0
    };
  }
  const owner = (p: SF.ResourceSettings, c: SF.RaceEntry) =>
    String(c[p.owner === 'car' ? 'carId' : p.owner === 'team' ? 'teamId' : 'driverId'] || '');
  function validate(p: SF.ResourceSettings | null | undefined, entries: SF.Car[]) {
    if (!p) return [];
    return entries
      .filter((c: SF.Car) => !owner(p, c))
      .map(
        (c: SF.Car) =>
          `${c.teamName || c.driverName || 'Entry'} needs a ${p.owner === 'car' ? 'slotcar' : p.owner} for its resource allocation.`
      );
  }
  const prefix = (s: SF.ResourceState, heat: number) =>
    JSON.stringify([
      s.profile.id,
      s.profile.scope,
      s.profile.scope === 'championship' ? s.champId : s.runId,
      s.profile.scope === 'race' ? String(heat) : ''
    ]);
  const key = (s: SF.ResourceState, c: SF.RaceEntry, heat: number) =>
    prefix(s, heat) + '/' + JSON.stringify([s.profile.owner, owner(s.profile, c)]);
  function limits(p: SF.ResourceSettings) {
    const r: Record<string, number> = {};
    if (p.tyresOn) for (const [code, n] of Object.entries(p.tyres)) r['tyre:' + code] = n;
    if (p.repairsOn) r.repair = p.repairs;
    if (p.componentsOn) r.component = p.components;
    if (p.pushOn) r.push = p.pushes ?? PUSHES;
    return r;
  }
  function account(s: SF.ResourceState, c: SF.RaceEntry, heat: number) {
    const id = owner(s.profile, c);
    if (!id) throw Error('Missing resource owner.');
    const k = key(s, c, heat);
    if (!s.accounts[k])
      s.accounts[k] = {
        key: k,
        profileId: s.profile.id,
        scope: s.profile.scope,
        scopeId: s.profile.scope === 'championship' ? s.champId : s.runId,
        scopeName:
          s.profile.scope === 'championship'
            ? s.champName
            : s.eventName + (s.profile.scope === 'race' ? ' · Heat ' + (Number(heat) + 1) : ''),
        createdAt: s.createdAt,
        owner: s.profile.owner,
        ownerId: id,
        name: s.profile.owner === 'team' ? c.teamName || id : s.profile.owner === 'car' ? c.carName || id : c.driverName || id,
        initial: limits(s.profile),
        balance: limits(s.profile)
      };
    return s.accounts[k];
  }
  function available(s: SF.ResourceState, c: SF.RaceEntry, heat: number, kind: string) {
    if (!owner(s.profile, c)) return 0;
    const a = account(s, c, heat);
    return count(a.balance[kind]);
  }
  function spend(s: SF.ResourceState, c: SF.RaceEntry, heat: number, cost: Record<string, number>, reason: string, at = 0) {
    const a = account(s, c, heat),
      items = Object.entries(cost).filter(([, n]) => n > 0);
    if (items.some(([k, n]) => !Number.isInteger(n) || available(s, c, heat, k) < n)) return false;
    if (!items.length) return true;
    for (const [k, n] of items) a.balance[k] -= n;
    s.events.push({
      id: s.runId + ':' + (s.events.length + 1),
      account: a.key,
      delta: Object.fromEntries(items.map(([k, n]) => [k, -n])),
      reason,
      at,
      heat
    });
    s.revision++;
    return true;
  }
  function adjust(s: SF.ResourceState, c: SF.Car, heat: number, kind: string, n: number, reason: string | null | undefined, at = 0) {
    if (!Number.isInteger(n) || !n || Math.abs(n) > 100000 || !String(reason || '').trim()) return false;
    if (!(kind in limits(s.profile))) return false;
    const a = account(s, c, heat);
    if ((a.balance[kind] || 0) + n < 0) return false;
    a.balance[kind] = (a.balance[kind] || 0) + n;
    s.events.push({
      id: s.runId + ':' + (s.events.length + 1),
      account: a.key,
      delta: { [kind]: n },
      reason: 'Director: ' + String(reason).trim().slice(0, 180),
      at,
      heat
    });
    s.revision++;
    return true;
  }
  function attach(R: SF.Race, cfg: { resources?: SF.ResourceState; resourceHeat?: number; rookie?: unknown }) {
    if (!cfg.resources) return;
    const s: SF.ResourceState = (R.resources = cfg.resources),
      heat = cfg.resourceHeat ?? 0,
      p = s.profile;
    R.resourceHeat = heat;
    R.resourceBalance = (c: SF.Car) => (owner(p, c) ? { ...account(s, c, heat).balance } : {});
    R.resourceAdjust = (i: number, k: string, n: number, reason: string, t?: number) => {
      const c = R.cars[i];
      return !!c && !!owner(p, c) && adjust(s, c, heat, k, n, reason, t);
    };
    // A correction edits the recorded fit; a real pit change spends the current driver's stock.
    R.resourceCorrectTyre = (c: SF.Car, was: string, to: string, t: number) => {
      const a = s.accounts[c.resourceTyreAccount!];
      if (!a) {
        R.resourceError = 'The fitted set has no recorded supplying account. Make a normal tyre change instead.';
        return false;
      }
      if ((a.balance['tyre:' + to] || 0) < 1) return false;
      const delta = { ['tyre:' + was]: 1, ['tyre:' + to]: -1 };
      for (const [k, n] of Object.entries(delta)) a.balance[k] = (a.balance[k] || 0) + n;
      s.events.push({
        id: s.runId + ':' + (s.events.length + 1),
        account: a.key,
        delta,
        reason: 'Director: Correct fitted compound',
        at: t,
        heat
      });
      s.revision++;
      return true;
    };
    R.resourceCost = (c: SF.Car, job: string, t: number) => {
      if (!owner(p, c)) {
        R.resourceError = validate(p, [c]).join(' ');
        return false;
      }
      const cost = job.startsWith('tyre:')
        ? p.tyresOn
          ? { [job]: 1 }
          : {}
        : { ...(p.repairsOn ? { repair: 1 } : {}), ...(job === 'failure' && p.componentsOn ? { component: 1 } : {}) };
      const ok = spend(
        s,
        c,
        heat,
        cost,
        job.startsWith('tyre:') ? 'Fit ' + job.slice(5) + ' tyres' : job === 'failure' ? 'Repair failure' : 'Repair damage',
        t
      );
      c.resourceBlocks = c.resourceBlocks || {};
      if (!ok) {
        if (c.resourceBlocks[job] !== c.blockAt) {
          const data = {
            job,
            owner: account(s, c, heat).name,
            missing: Object.keys(cost).filter(k => available(s, c, heat, k) < (cost as Record<string, number>)[k])
          };
          R.logEvent('resourceblocked', R.cars.indexOf(c), t, data);
        }
        c.resourceBlocks[job] = c.blockAt;
        c.resourceBlocked = job;
      } else {
        if (job.startsWith('tyre:') && p.tyresOn) c.resourceTyreAccount = key(s, c, heat);
        delete c.resourceBlocks[job];
        c.resourceBlocked = Object.keys(c.resourceBlocks)[0] || '';
      }
      return ok;
    };
    R.resourceStart = () => {
      const entries = R.cars.filter((c: SF.Car) => !c.resourceStarted && !c.virtualRival);
      const errors = validate(p, entries);
      if (errors.length) {
        R.resourceError = errors.join(' ');
        return false;
      }
      // Preflight the whole grid against a copy: shared owners cannot spend the same set twice.
      const trial = clone(s);
      for (const c of entries)
        if (p.tyresOn && !spend(trial, c, heat, { ['tyre:' + c.tyre]: 1 }, 'Starting tyre set')) {
          R.resourceError = `Not enough ${c.tyre} starting sets for ${account(s, c, heat).name}. Grant more resources before starting.`;
          return false;
        }
      entries.forEach((c: SF.Car) => account(trial, c, heat));
      Object.assign(s, trial);
      entries.forEach((c: SF.Car) => {
        c.resourceStarted = true;
        if (p.tyresOn) c.resourceTyreAccount = key(s, c, heat);
      });
      R.resourceError = '';
      return true;
    };
    // ---- (BC10) resources from the device ----
    const IL = (): typeof IncidentLedgerLib => (typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger);
    const PH = (): typeof PitHoldLib => (typeof module !== 'undefined' ? require!('./pithold.js') : root.PitHold);
    const RK = () => (typeof module !== 'undefined' ? require!('./rookie.js') : root.Rookie) as typeof RookieLib | undefined;
    const profile = clean(p);
    /** a push-to-pass (R.pushCharge, pushsave.ts): one push charge; false when none is left */
    R.resourcePush = (c: SF.Car, t: number) => {
      if (!profile.pushOn || !owner(p, c)) return true;
      if (spend(s, c, heat, { push: 1 }, 'Push-to-pass', t)) return true;
      R.logEvent('resourceblocked', R.cars.indexOf(c), t, { job: 'push', owner: account(s, c, heat).name, missing: ['push'] });
      return false;
    };
    R.hook('deslot', (i: number, t: number) => {
      const c: SF.Car = R.cars[i];
      if (!profile.deslotOn || !profile.repairsOn || !c || !owner(p, c)) return;
      // (race systems) the free deslots as every race system counts them (engine.ts deslotRules): × the wet factor, + a rookie's more
      const f = typeof R.deslotRules === 'function' ? R.deslotRules(i) : null,
        free = f ? profile.deslotFree * f.freeX + f.freePlus : profile.deslotFree + (RK() ? RK()!.factors(c, cfg.rookie).freeDeslots : 0),
        n = IL().deslotsSince(c).length;
      if (n <= free) return;
      const ok = spend(s, c, heat, { repair: 1 }, 'Deslot over the limit', t);
      R.logEvent('deslotcredit', i, t, { n, free, ok, left: available(s, c, heat, 'repair') });
    });
    R.hook('lap', (i: number, t: number, x: { k: number; dt: number }) => {
      const c: SF.Car = R.cars[i];
      if (!profile.engineOn || !c) return;
      const tr = IL().triggerOfLap(c, x.k);
      if (!tr) return;
      c.engMs = Math.round((c.engMs || 0) + (x.dt * tr.full) / 100);
      if (!c.engWorn && c.engMs >= profile.engineMinutes * 60000) {
        c.engWorn = true;
        R.logEvent('engineworn', i, t, { minutes: profile.engineMinutes });
      }
    });
    R.hook('stop', (i: number, start: number) => {
      const c: SF.Car = R.cars[i];
      if (!profile.engineOn || !c || !c.engWorn) return;
      const ok = !profile.componentsOn || (owner(p, c) && spend(s, c, heat, { component: 1 }, 'Spare engine', start));
      if (!ok) return void R.logEvent('enginenone', i, start, { owner: owner(p, c) ? account(s, c, heat).name : '' });
      c.engWorn = false;
      c.engMs = 0;
      PH().hold(c, 'engine', start, { until: start + ENGINE_FIT_MS, why: 'fitting the spare engine' });
      R.logEvent('enginefit', i, start, { ms: ENGINE_FIT_MS });
    });
    /** the engine of car c for the screens: minutes at full throttle used and the life, worn out */
    R.resourceEngine = (c: SF.Car) =>
      profile.engineOn ? { used: Math.round(((c.engMs || 0) / 60000) * 10) / 10, life: profile.engineMinutes, worn: !!c.engWorn } : null;
  }
  // (the race setup's summary "What an incident costs", incidentledger.ts) the lines of the Resource System
  const IL0 =
    typeof module !== 'undefined'
      ? require!('./incidentledger.js')
      : (root as { IncidentLedger?: typeof IncidentLedgerLib }).IncidentLedger;
  if (IL0 && IL0.costs)
    IL0.costs.add('resources', 'Resources', (o: SF.IncidentCostInput) => {
      const rec = o.setup && o.setup.resourceSystem ? o.find('resourcesystems', o.setup.resourceSystem) : null;
      if (!rec) return null;
      const c = clean(rec),
        out: SF.IncidentCostLine[] = [];
      if (c.deslotOn && c.repairsOn)
        out.push({ system: 'Resources', incident: `A deslot over ${c.deslotFree} in the race`, cost: '1 repair credit' });
      if (c.pushOn) out.push({ system: 'Resources', incident: 'A push-to-pass (oXigen)', cost: `1 of ${c.pushes} push charges` });
      if (c.engineOn)
        out.push({
          system: 'Resources',
          incident: `${c.engineMinutes} minutes at full throttle`,
          cost: `an engine: the spare is fitted at the next stop (+${ENGINE_FIT_MS / 1000} s), else ${ENGINE_WORN_PCT} % top speed`
        });
      return out;
    });
  const api = {
    clean,
    prepare,
    validate,
    limits,
    owner,
    key,
    account,
    available,
    spend,
    adjust,
    attach,
    ENGINE_MINUTES,
    DESLOT_FREE,
    PUSHES,
    ENGINE_FIT_MS,
    ENGINE_WORN_PCT
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Resources = api;
  return api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
declare var Resources: typeof ResourcesLib;
