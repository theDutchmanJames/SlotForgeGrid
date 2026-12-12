// SlotForge Digital (docs/previews/ghost-speed-level.html, "15 steps, all A"): the speed of the Carrera ghost car (address 7) as a level.
// The ghost's speed is taught on the Control Unit with a controller's trigger, which has 15 steps (1-15; 0 = stands): the level is the step the
// trigger was held at when the speed was stored. The PC cannot set it (the Control Unit sends no controller word for address 7), so SlotForge
// times the ghost and names the level to teach it for the target lap.
// The model: each level changes the lap by a fixed share, lap(level) = lap(now) × (1 − share)^(level − now), from the median of the ghost's
// clean laps. The share starts at an assumed 3.5 % and is learned per track (a fit on the log lap time) once there are laps at two levels.
// What is learned is kept per track in the app's settings (ghostLevels, by track id), as the other per-track choices are (qualGrid, qualCleared).
// Pure (the how-to window aside), tested in Node (tests/ghostlevel.test.ts).
const GhostLevelLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const MAX = 15, // the trigger's steps
    SHARE = 0.035, // the assumed share of a lap one level changes, until it is learned
    MIN_LAPS = 3, // clean laps before there is advice
    OUTLIER = 0.15, // a clean lap is within 15 % of the median
    STEADY = 0.02, // laps that vary by 2 % or less are steady (Good)
    KEEP = 40, // laps kept per level and track
    SHARE_MIN = 0.005,
    SHARE_MAX = 0.2;
  type Ev = { type: string; lapMs?: unknown; level?: unknown; flag?: unknown; raceMs?: unknown };
  type CleanLap = { lapMs: number; level: number | null };
  type Measured = { level: number; median: number; n: number; spread: number };
  type Store = Record<string, SF.GhostTrackLearning>;
  const esc = (s: unknown) =>
    String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  /** a level 1-15, or null (not known, not a level) */
  const levelOf = (v: unknown): number | null => {
    if (v === '' || v === null || v === undefined) return null;
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= 1 && n <= MAX ? n : null;
  };
  const median = (list: number[]) => {
    const s = list.filter(x => Number.isFinite(x)).sort((a, b) => a - b);
    if (!s.length) return null;
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  /** how much the laps vary: the median distance from the median, as a share of it */
  const spread = (list: number[]) => {
    const m = median(list);
    if (!m) return 0;
    return median(list.map(x => Math.abs(x - m)))! / m;
  };
  /** a lap time in seconds, as the advice says it: 7.90 s */
  const sec = (ms: number | null | undefined, d = 2) => (ms && Number.isFinite(ms) ? (ms / 1000).toFixed(d) + ' s' : '–');
  const pct = (x: number) => (Math.round(Math.abs(x) * 1000) / 10).toFixed(1) + ' %';

  /** the ghost's clean laps of a race log: green flag, no deslot, not the first lap after the start, and within 15 % of the median (a lane
   * change through a longer lane still counts). Each with the level it ran at (null: not known) */
  function cleanLaps(events: Ev[] | null | undefined): CleanLap[] {
    const laps: CleanLap[] = [];
    let flag = false,
      off = false,
      dirty = true;
    for (const e of Array.isArray(events) ? events : []) {
      if (!e || typeof e.type !== 'string') continue;
      if (e.type === 'ghost-out') {
        dirty = true; // (the first lap after the start does not count)
        off = false;
      } else if (e.type === 'raceflag') {
        flag = !!e.flag;
        dirty = true;
      } else if (e.type === 'ghost-deslot') {
        off = true;
        dirty = true;
      } else if (e.type === 'ghost-ontrack') off = false;
      else if (e.type === 'ghost-lap') {
        const ms = Number(e.lapMs);
        if (ms > 0 && !dirty && !flag && !off) laps.push({ lapMs: ms, level: levelOf(e.level) });
        dirty = flag || off;
      }
    }
    // (within 15 % of the median of the laps at the same level)
    const byLevel = new Map<number | null, number>();
    for (const k of new Set(laps.map(l => l.level))) byLevel.set(k, median(laps.filter(l => l.level === k).map(l => l.lapMs)) || 0);
    return laps.filter(l => Math.abs(l.lapMs - byLevel.get(l.level)!) <= byLevel.get(l.level)! * OUTLIER);
  }
  /** what is learned on a track (as saved), checked */
  function cleanEntry(v: any): SF.GhostTrackLearning {
    // any: a track's entry as saved in the settings (checked field by field)
    const laps = (x: unknown) =>
      (Array.isArray(x) ? x : [])
        .map(Number)
        .filter(n => Number.isFinite(n) && n > 0 && n < 3600000)
        .slice(-KEEP);
    const levels = (Array.isArray(v?.levels) ? v.levels : [])
      .map((x: any) => ({
        level: levelOf(x?.level),
        laps: laps(x?.laps),
        n: Math.max(0, Math.floor(Number(x?.n) || 0)),
        at: String(x?.at || '')
      })) // any: one level as saved
      .filter((x: { level: number | null; laps: number[] }) => x.level !== null && x.laps.length)
      .map((x: SF.GhostLevelLaps) => ({ ...x, n: Math.max(x.n, x.laps.length) }));
    const seen = new Set<number>();
    return {
      level: levelOf(v?.level),
      known: v?.known !== false,
      levels: levels
        .filter((x: SF.GhostLevelLaps) => !seen.has(x.level) && seen.add(x.level))
        .sort((a: SF.GhostLevelLaps, b: SF.GhostLevelLaps) => a.level - b.level),
      ...(Array.isArray(v?.unknown?.laps) && laps(v.unknown.laps).length
        ? { unknown: { laps: laps(v.unknown.laps), at: String(v.unknown.at || '') } }
        : {}),
      at: String(v?.at || '')
    };
  }
  /** what is learned on the track `trackId` (settings.ghostLevels), or null */
  function entryOf(settings: { ghostLevels?: unknown } | null | undefined, trackId: string | null | undefined) {
    const all = settings && settings.ghostLevels && typeof settings.ghostLevels === 'object' ? (settings.ghostLevels as Store) : null;
    return all && trackId && all[trackId] ? cleanEntry(all[trackId]) : null;
  }
  /** the store after a session: the clean laps of each level added to what the track has (the last 40 kept), the laps at a level that was not
   * known kept apart, and the level it ran at remembered for the next setup */
  function learn(all: unknown, trackId: string, laps: CleanLap[], o: { level?: number | null; known?: boolean; at?: string } = {}): Store {
    const store: Store = all && typeof all === 'object' ? { ...(all as Store) } : {};
    if (!trackId) return store;
    const e = cleanEntry(store[trackId]),
      at = o.at || new Date().toISOString();
    for (const level of new Set(laps.filter(l => l.level !== null).map(l => l.level as number))) {
      const add = laps.filter(l => l.level === level).map(l => l.lapMs),
        had = e.levels.find(x => x.level === level);
      if (had) {
        had.laps = had.laps.concat(add).slice(-KEEP);
        had.n += add.length;
        had.at = at;
      } else e.levels.push({ level, laps: add.slice(-KEEP), n: add.length, at });
    }
    e.levels.sort((a, b) => a.level - b.level);
    const unk = laps.filter(l => l.level === null).map(l => l.lapMs);
    if (unk.length >= MIN_LAPS) e.unknown = { laps: unk.slice(-KEEP), at };
    const lv = levelOf(o.level);
    if (o.known === false) e.known = false;
    else if (lv !== null) {
      e.level = lv;
      e.known = true;
    }
    e.at = at;
    store[trackId] = e;
    return store;
  }
  /** the laps per level to plan from: what the track has learned, with the laps of this session added */
  function merge(levels: SF.GhostLevelLaps[] | null | undefined, laps: CleanLap[]): SF.GhostLevelLaps[] {
    const out = (levels || []).map(x => ({ ...x, laps: x.laps.slice() }));
    laps.forEach(l => {
      if (l.level === null) return;
      const had = out.find(x => x.level === l.level);
      if (had) {
        had.laps.push(l.lapMs);
        had.n = (had.n || 0) + 1;
      } else out.push({ level: l.level, laps: [l.lapMs], n: 1, at: '' });
    });
    return out.sort((a, b) => a.level - b.level);
  }
  /** the share a level changes the lap by, fitted on the log of the medians (weighted by their laps): null with fewer than two levels or a fit
   * that makes no sense (a faster level that laps slower) */
  function fit(measured: Measured[]) {
    if (measured.length < 2) return null;
    let sw = 0,
      sx = 0,
      sy = 0;
    measured.forEach(m => {
      sw += m.n;
      sx += m.n * m.level;
      sy += m.n * Math.log(m.median);
    });
    const mx = sx / sw,
      my = sy / sw;
    let num = 0,
      den = 0;
    measured.forEach(m => {
      num += m.n * (m.level - mx) * (Math.log(m.median) - my);
      den += m.n * (m.level - mx) ** 2;
    });
    if (!(den > 0)) return null;
    const b = num / den,
      share = 1 - Math.exp(b);
    if (!(share >= SHARE_MIN && share <= SHARE_MAX)) return null;
    return { a: my - b * mx, b, share };
  }
  const DOTS: Record<string, number> = { none: 0, rough: 1, fair: 2, good: 3 };
  const WORDS: Record<string, string> = { none: 'No advice', rough: 'Rough', fair: 'Fair', good: 'Good' };
  /** the advice for a target lap: levels = the clean laps per level (merge), now = the level it has now (null: not sure), unknown = laps at a
   * level that is not known. kind: 'none' (fewer than 3 clean laps), 'level' (program this level), 'steps' (the level now is not known: how many
   * levels to add). tier: how sure (none, rough, fair, good); out: 'fast' or 'slow' when the target is out of reach */
  function advise(o: { levels?: SF.GhostLevelLaps[] | null; now?: number | null; target?: number | null; unknown?: number[] | null }) {
    const target = Number(o.target) > 0 ? Number(o.target) : null,
      now = levelOf(o.now);
    const measured: Measured[] = (o.levels || [])
      .map(x => ({
        level: x.level,
        median: median(x.laps) || 0,
        n: Math.max(x.n || 0, x.laps.length),
        spread: spread(x.laps),
        laps: x.laps.length
      }))
      .filter(x => x.laps >= MIN_LAPS && x.median > 0)
      .map(({ level, median: m, n, spread: s }) => ({ level, median: m, n, spread: s }));
    const f = fit(measured),
      share = f ? f.share : SHARE,
      learned = !!f;
    const base = { target, now, measured, share, learned };
    const none = (why: string) => ({ ...base, kind: 'none' as const, tier: 'none', dots: 0, words: WORDS.none, why });
    if (!target) return none('target');
    // the level now is not known: how many levels to add, from the laps it ran
    if (now === null) {
      const unk = (o.unknown || []).filter(x => x > 0);
      if (unk.length < MIN_LAPS) return none('laps');
      const lap = median(unk)!,
        steps = Math.round(Math.log(target / lap) / Math.log(1 - share));
      return {
        ...base,
        kind: 'steps' as const,
        tier: 'rough',
        dots: 1,
        words: WORDS.rough,
        nowLap: lap,
        nowLaps: unk.length,
        steps,
        off: (lap - target) / target
      };
    }
    if (!measured.length) return none('laps');
    const one = measured.length === 1 ? measured[0] : null,
      pred = (L: number) => (f ? Math.exp(f.a + f.b * L) : one!.median * Math.pow(1 - share, L - one!.level));
    const atNow = measured.find(m => m.level === now) || null,
      nowLap = atNow ? atNow.median : pred(now);
    // taught by hand: its laps say it runs like another level (half a level or more off the line); the plan starts where it really is
    let behaves: { at: number; lo: number; hi: number } | null = null;
    if (f && atNow && measured.length >= 3) {
      const eff = (Math.log(atNow.median) - f.a) / f.b;
      if (Math.abs(eff - now) >= 0.5) behaves = { at: eff, lo: Math.max(1, Math.floor(eff)), hi: Math.min(MAX, Math.ceil(eff)) };
    }
    let level = 1;
    for (let L = 2; L <= MAX; L++) if (Math.abs(Math.log(pred(L) / target)) < Math.abs(Math.log(pred(level) / target))) level = L;
    const half = -Math.log(1 - share) / 2,
      out: 'fast' | 'slow' | null =
        level === MAX && Math.log(pred(MAX) / target) > half ? 'fast' : level === 1 && Math.log(target / pred(1)) > half ? 'slow' : null;
    const levels = measured.map(m => m.level),
      within = level >= Math.min(...levels) && level <= Math.max(...levels),
      steady = Math.max(...measured.map(m => m.spread)) <= STEADY;
    const tier = one ? 'rough' : steady && within ? 'good' : 'fair';
    return {
      ...base,
      kind: 'level' as const,
      tier,
      dots: DOTS[tier],
      words: WORDS[tier],
      level,
      lapAt: pred(level),
      at: pred, // (the predicted lap of any level)
      range: one ? [Math.max(1, level - 1), Math.min(MAX, level + 1)] : null,
      nowLap,
      nowLaps: atNow ? atNow.n : 0,
      off: (nowLap - target) / target,
      same: level === now,
      out,
      edgeLap: out === 'fast' ? pred(MAX) : out === 'slow' ? pred(1) : null,
      behaves
    };
  }
  type Advice = ReturnType<typeof advise>;
  /** the advice of a race now: the ghost's settings (G.level, G.learned) and its clean laps in the race log so far, for its target now */
  function ofRace(g: SF.GhostSettings | null | undefined, events: Ev[] | null | undefined, target: number | null) {
    if (!g || g.drive !== 'cu') return null;
    const laps = cleanLaps(events),
      known = g.level !== null && g.level !== undefined;
    return {
      advice: advise({
        levels: merge(g.learned || [], laps),
        now: known ? g.level : null,
        target,
        unknown: laps.filter(l => l.level === null).map(l => l.lapMs)
      }),
      session: laps.length,
      /** this session's clean laps at the level it has now (or at a level not known) */
      here: laps.filter(l => l.level === (known ? g.level : null)).length,
      level: known ? (g.level as number) : null
    };
  }

  // ---- the words and the pieces of HTML (design preview A) ----
  /** how sure, as three dots and a word */
  const sureHtml = (dots: number, word = '') =>
    `<span class="gl-sure" title="${esc(word || WORDS[['none', 'rough', 'fair', 'good'][dots]])}"><span>${[0, 1, 2].map(i => `<i${i < dots ? ' class="on"' : ''}></i>`).join('')}</span>${word ? `<b>${esc(word)}</b>` : ''}</span>`;
  /** the level scale 1-15: now (a ring), advised (filled), could also be (a band) */
  const scaleHtml = (now: number | null, adv: number | null, band: number[] = [], sm = false) =>
    `<div class="gl-scale${sm ? ' sm' : ''}" aria-hidden="true">${Array.from({ length: MAX }, (_, i) => {
      const L = i + 1,
        c = [L === adv ? 'ad' : band.includes(L) ? 'band' : '', L === now ? 'now' : ''].filter(Boolean).join(' ');
      return `<i${c ? ` class="${c}"` : ''}>${L}</i>`;
    }).join('')}</div>`;
  /** a sentence for out of reach: "Level 15 gives about 6.90 s: the 6.500 s target is out of reach." */
  const outWords = (a: Advice) =>
    a.kind === 'level' && a.out ? `Level ${a.level} gives about ${sec(a.edgeLap)}: the ${sec(a.target, 3)} target is out of reach.` : '';
  /** the advice box of the race setup (Car control › Ghost car). o: { track name } */
  function setupHtml(a: Advice, o: { track?: string } = {}) {
    const head = `<div class="adv-k">Advice for a ${esc(sec(a.target, 3))} lap</div>`;
    const button = '<button type="button" class="btn sm primary" data-ghosthow="1">How to program it</button>';
    if (a.kind === 'none') {
      const known = a.now !== null;
      const t = a.target ? sec(a.target, 3) : 'the target';
      return `<div class="gl-adv empty"><span class="tile">?</span><div>${head}<div class="adv-main"><b>No laps of the ghost on this track yet</b></div></div><div class="adv-act"></div><div class="adv-body"><p>Let it run <b>3 clean laps</b> at the level it has now: a practice session is enough. SlotForge then names the level for ${esc(t)}.</p><div class="gl-steps"><span><i${known ? ' class="done"' : ''}>1</i>Enter the level now</span><span><i>2</i>3 laps on the track</span><span><i>3</i>The advice</span></div></div></div>`;
    }
    if (a.kind === 'steps') {
      const n = Math.abs(a.steps),
        dir = a.steps > 0 ? 'faster' : 'slower',
        main = a.steps === 0 ? 'About the level it has now' : `About ${n} level${n === 1 ? '' : 's'} ${dir} than now`;
      return `<div class="gl-adv"><span class="tile">${a.steps > 0 ? '+' : a.steps < 0 ? '−' : '±'}${n}</span><div>${head}<div class="adv-main"><b>${esc(main)}</b></div></div><div class="adv-act">${sureHtml(1, 'Rough')}${button}</div><div class="adv-body"><p>It laps in <b class="mono">${esc(sec(a.nowLap))}</b>; ${esc(sec(a.target, 3))} is ${esc(pct((a.nowLap - a.target!) / a.nowLap))} ${a.nowLap >= a.target! ? 'faster' : 'slower'}. Without the level now, SlotForge can only say how many levels to add. <b>Better: teach it at a known level</b> (8 is a good start) and enter it here.</p></div></div>`;
    }
    const near = [a.level - 1, a.level + 1].filter(L => L >= 1 && L <= MAX && L !== a.now);
    if (a.tier === 'rough') {
      const m = a.measured[0];
      return `<div class="gl-adv"><span class="tile">${a.level}</span><div>${head}<div class="adv-main"><b>Program level <span class="mono">${a.level}</span></b><span class="mono t">${a.range![0]} to ${a.range![1]}</span></div></div><div class="adv-act">${sureHtml(1, 'Rough')}${button}</div><div class="adv-body">${scaleHtml(
        a.now,
        a.level,
        a.range!.filter(L => L !== a.level),
        true
      )}<p>Level ${m.level} laps in <b class="mono">${esc(sec(m.median))}</b> (${m.n} lap${m.n === 1 ? '' : 's'}). How much one level changes the lap is assumed (3.5 %) until the ghost has run at a second level.${a.same ? ' <b>It is on target</b>: nothing to change.' : ` <b>After the next run at ${a.level}</b> the advice becomes sure.`}${a.out ? ' ' + esc(outWords(a)) : ''}</p></div></div>`;
    }
    const learnedChips = `<div class="adv-learn"><span>Learned on ${esc(o.track || 'this track')}</span>${a.measured.map(m => `<span>level ${m.level} <b>${esc(sec(m.median))}</b> · ${m.n} lap${m.n === 1 ? '' : 's'}</span>`).join('')}<span><b>${esc(pct(a.share))}</b> a level</span></div>`;
    const legend = `<div class="gl-legend">${a.now !== null ? `<span><i class="now"></i>Now: ${a.now} (${esc(sec(a.nowLap))})</span>` : ''}<span><i class="ad"></i>${a.same ? 'Keep' : 'Program'}: ${a.level} (≈ ${esc(sec(a.lapAt))})</span>${near.length ? `<span>${near.map((L, k) => `${k ? 'level' : 'Level'} ${L} ${k ? '' : 'would give '}≈ ${esc(sec(a.at(L)))}`).join(', ')}</span>` : ''}</div>`;
    const notes = [
      a.out ? esc(outWords(a)) : '',
      a.behaves
        ? `Its laps say it runs like level <b>${a.behaves.lo === a.behaves.hi ? a.behaves.lo : `${a.behaves.lo}–${a.behaves.hi}`}</b>, not ${a.now}: a hand is not exact. SlotForge plans from where it really is; the ${a.now} you entered stays.`
        : ''
    ].filter(Boolean);
    return `<div class="gl-adv"><span class="tile">${a.level}</span><div>${head}<div class="adv-main"><b>${a.same ? 'Keep' : 'Program'} level <span class="mono">${a.level}</span></b><span class="mono t">about ${esc(sec(a.lapAt))}</span>${sureHtml(a.dots, a.words)}</div></div><div class="adv-act">${a.same ? '' : button}</div><div class="adv-body">${scaleHtml(a.now, a.level)}${legend}${learnedChips}${notes.length ? `<p>${notes.join(' ')}</p>` : ''}</div></div>`;
  }
  /** the footer of the Ghost Car widget: one line. a: the advice of the race (ofRace) */
  function footHtml(r: ReturnType<typeof ofRace>) {
    if (!r) return '';
    const a = r.advice,
      lv = `Level <span class="lvl">${r.level === null ? '?' : r.level}</span>`;
    if (a.kind === 'none') return `<span>${lv} · timing it</span><span class="go wait">advice after 3 clean laps ${sureHtml(0)}</span>`;
    if (a.kind === 'steps') {
      const n = Math.abs(a.steps);
      return `<span>${lv} → about ${esc(pct(a.off))} ${a.off > 0 ? 'slow' : 'fast'}</span><span class="go">${a.steps ? `<span class="chip">${a.steps > 0 ? '+' : '−'}${n}</span> level${n === 1 ? '' : 's'}` : 'Keep it'}${sureHtml(1)}</span>`;
    }
    if (a.same)
      return `<span>${lv} · laps on target</span><span class="go">Keep <span class="chip same">${a.level}</span>${sureHtml(a.dots)}</span>`;
    return `<span>${lv} → about ${esc(pct(a.off))} ${a.off > 0 ? 'slow' : 'fast'}</span><span class="go">Program <span class="chip">${a.level}</span>${sureHtml(a.dots)}</span>`;
  }
  /** the ghost pill of Race Control: "Ghost 7.90 · level 6 → 8" */
  function pillHtml(r: ReturnType<typeof ofRace>, lastMs: number | null) {
    if (!r) return '';
    const a = r.advice,
      lap = a.kind !== 'none' && a.nowLap ? a.nowLap : lastMs,
      lv = r.level === null ? 'level ?' : `level ${r.level}`,
      tail =
        a.kind === 'level'
          ? a.same
            ? ' · on target'
            : ` → <span class="chip">${a.level}</span>`
          : a.kind === 'steps'
            ? a.steps
              ? ` → <span class="chip">${a.steps > 0 ? '+' : '−'}${Math.abs(a.steps)}</span>`
              : ' · on target'
            : ' · timing it';
    return `<span class="rc-pill gl-pill" title="The ghost car: its speed is set on the Control Unit">${GHOST_ROUNDEL}Ghost${lap ? ` <span class="mono">${esc((lap / 1000).toFixed(2))}</span>` : ''} · ${lv}${tail}</span>`;
  }
  const GHOST_ROUNDEL = '<span class="car-roundel ghost" data-car="7"></span>';
  /** the words of the advice in one sentence (the notice during the race, the card after it), or '' when there is none */
  function sentence(r: ReturnType<typeof ofRace>, when: 'notice' | 'card') {
    if (!r) return '';
    const a = r.advice;
    if (a.kind === 'none') return '';
    if (a.kind === 'steps') {
      const n = Math.abs(a.steps);
      return `<b>Ghost car:</b> it laps in ${esc(sec(a.nowLap))}, the target is ${esc(sec(a.target))}. ${a.steps ? `<b>Teach it about ${n} level${n === 1 ? '' : 's'} ${a.steps > 0 ? 'faster' : 'slower'}</b> before the next session` : '<b>It is on target</b>'}.`;
    }
    const lap =
      when === 'card'
        ? `Level <b>${r.level}</b> lapped in <b class="mono">${esc(sec(a.nowLap))}</b>${a.nowLaps ? ` (median of ${a.nowLaps} clean lap${a.nowLaps === 1 ? '' : 's'})` : ''}; the target is <b class="mono">${esc(sec(a.target))}</b>.`
        : `<b>Ghost car:</b> level ${r.level} laps in ${esc(sec(a.nowLap))}, the target is ${esc(sec(a.target))}.`;
    if (a.same) return `${lap} <b>Keep level ${a.level}</b>: it is on target.`;
    return `${lap} <b>Program level ${a.level}</b>${when === 'notice' ? ' before the next session' : ''}: about ${esc(sec(a.lapAt))}.${a.out ? ' ' + esc(outWords(a)) : ''}`;
  }
  /** the plain words of the notice (the race's status line) */
  const noticeText = (r: ReturnType<typeof ofRace>) => sentence(r, 'notice').replace(/<[^>]+>/g, '');
  /** the notice of Race Control during the race: once, when the advice is ready or its level changes */
  const noticeHtml = (r: ReturnType<typeof ofRace>) =>
    sentence(r, 'notice')
      ? `<div class="gl-notice">${GHOST_ROUNDEL}<span>${sentence(r, 'notice')}</span><button type="button" class="btn sm ghost" data-ghosthow="1">How to program it</button></div>`
      : '';
  /** the card after the session: what to program before the next one */
  function cardHtml(r: ReturnType<typeof ofRace>) {
    const s = sentence(r, 'card');
    if (!s) return '';
    const a = r!.advice;
    return `<div class="gl-card" role="note">${GHOST_ROUNDEL}<div><h3>Ghost car · before the next session</h3><p>${s}</p></div><div class="acts">${sureHtml(a.dots, a.words)}${a.kind === 'level' && a.same ? '' : '<button type="button" class="btn sm primary" data-ghosthow="1">How to program it</button>'}<button type="button" class="btn sm ghost" data-ghostnot="1">Not now</button></div></div>`;
  }
  /** the key of the advice: a notice is said again only when it changes */
  const keyOf = (r: ReturnType<typeof ofRace>) =>
    !r || r.advice.kind === 'none' ? '' : r.advice.kind === 'steps' ? 'steps:' + r.advice.steps : 'level:' + r.advice.level;

  // ---- the how-to window (4 A: by hand, hold the trigger at the level) ----
  const leds = (on: number[], bl: number[] = []) =>
    `<span class="gl-leds">${[1, 2, 3, 4, 5].map(i => `<i class="${on.includes(i) ? 'on' : bl.includes(i) ? 'bl' : ''}"></i>`).join('')}</span>`;
  const trigger = (n: number) =>
    `<span class="gl-trig" role="img" aria-label="Trigger at step ${n} of 15"><span class="bar"><span style="width:${((n / MAX) * 100).toFixed(1)}%"></span></span><small><span>0</span><span>${n} of 15</span><span>15</span></small></span>`;
  const step = (n: number, t: string, d: string, vis = '', key = false) =>
    `<li${key ? ' class="key"' : ''}><span class="n">${n}</span><div><b>${t}</b><span>${d}</span></div><span class="vis">${vis}</span></li>`;
  const LANE = '<span class="gl-lanebtn" aria-hidden="true">⇄</span>';
  /** where the trigger is held for a level, in words */
  const howFar = (n: number) =>
    n <= 2
      ? 'Barely pressed'
      : n <= 5
        ? 'About a third of the way'
        : n <= 7
          ? 'Almost half way'
          : n <= 9
            ? 'A little more than half way'
            : n <= 12
              ? 'About three quarters of the way'
              : n <= 14
                ? 'Nearly all the way'
                : 'All the way';
  function howToHtml(level: number) {
    const n = levelOf(level) || 8;
    return `<div class="gl-dlg-hd"><span class="tile">${n}</span><div><h3 id="gl-dlg-title">Program the ghost car · level ${n}</h3><small>Carrera Control Unit · by hand · about 2 minutes</small></div><button type="button" class="gl-x" data-gldlg="close" aria-label="Close">✕</button></div><div class="gl-dlg-bd"><ol class="gl-howto">${[
      step(1, 'Only the ghost car on the track', 'Take every other car off. Coding reaches every car on the rails.'),
      step(
        2,
        'Press CODE twice',
        'LEDs 1 and 2 light.',
        '<span class="gl-cukey">CODE</span><span class="gl-cukey">CODE</span>' + leds([1, 2])
      ),
      step(
        3,
        'Press the lane button of the controller you teach with',
        "LEDs 3 to 5 light in turn. Wait for the middle LED: the car's lights blink.",
        LANE + leds([3], [4, 5])
      ),
      step(
        4,
        `Hold the trigger at level ${n}`,
        `${howFar(n)}: the car drives at the speed it will keep. Do not touch the lane button yet (it ends the teaching).`,
        trigger(n),
        true
      ),
      step(5, 'Press the lane button again', 'The speed is stored. The car keeps it until it is coded again.', LANE),
      step(6, 'Put the other cars back', 'The ghost drives off by itself when the lights go out. It shows as car 7.')
    ].join(
      ''
    )}</ol><div class="gl-note"><b>A hand is not exact.</b> SlotForge checks the first 3 laps: if it runs like ${[n - 1, n + 1].filter(L => L >= 1 && L <= MAX).join(' or ')}, the advice says so. Every lane needs a switch or a strip of tape across one rail, or the ghost stops after 12.5–25 s.</div></div><div class="gl-dlg-ft"><span class="left">Sources: Carrera set manuals, SmartRace</span><button type="button" class="btn ghost" data-gldlg="close">Close</button><button type="button" class="btn primary" data-gldlg="done">I've done it: level ${n}</button></div>`;
  }
  /** the how-to window: resolves true after "I've done it", false when it is closed */
  function openHowTo(level: number): Promise<boolean> {
    if (typeof document === 'undefined' || !document.body || typeof root.HTMLDialogElement !== 'function') return Promise.resolve(false);
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.className = 'gl-dlg';
      d.setAttribute('aria-labelledby', 'gl-dlg-title');
      d.innerHTML = howToHtml(level);
      const before = document.activeElement as HTMLElement | null;
      let done = false;
      const finish = (v: boolean) => {
        if (done) return;
        done = true;
        d.close();
        d.remove();
        if (before && before.isConnected && typeof before.focus === 'function') before.focus();
        resolve(v);
      };
      d.addEventListener('click', ev => {
        const b = (ev.target as Element).closest ? (ev.target as Element).closest('[data-gldlg]') : null;
        if (b) finish((b as HTMLElement).dataset.gldlg === 'done');
      });
      d.addEventListener('cancel', ev => {
        ev.preventDefault();
        finish(false);
      });
      document.body.appendChild(d);
      d.showModal();
      const ok = d.querySelector('[data-gldlg="done"]') as HTMLElement | null;
      if (ok) ok.focus();
    });
  }

  const api = {
    MAX,
    SHARE,
    MIN_LAPS,
    OUTLIER,
    STEADY,
    KEEP,
    levelOf,
    median,
    spread,
    cleanLaps,
    cleanEntry,
    entryOf,
    learn,
    merge,
    fit,
    advise,
    ofRace,
    sureHtml,
    scaleHtml,
    setupHtml,
    footHtml,
    pillHtml,
    noticeText,
    noticeHtml,
    cardHtml,
    keyOf,
    howToHtml,
    openHowTo
  };
  root.GhostLevel = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var GhostLevel: typeof GhostLevelLib;
