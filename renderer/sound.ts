// Plays the announcements of an audio set: a line with a sound file plays the file, a line with text is spoken by a Windows voice.
// Calls wait in a queue so they do not talk over each other; start and flag calls go first and drop what is waiting.
const SoundLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  const A = typeof module !== 'undefined' ? require!('./announcer.js') : root.Announcer;
  const R = typeof module !== 'undefined' ? require!('./recorded.js') : root.RecordedVoices; // the recorded voices that come with the app
  const MAX_FILE = 10000000; // bytes of a sound file (10 MB: about ten minutes of MP3). Sound files are saved inside the database, so there has to be some limit (it was 1.5 MB before 1.1.0)
  // (2.13.0) How soon a call is said (AudioCalls.rank): 1 right away, 2 must be heard, 3 news, 4 extra. A call of 1 cuts off news and extras, and
  // an older call of 1 about the same thing; it waits for a call of 2 that is being said, and then goes first.
  const rank = A.catalogue.rank;
  // the calls of the start are tied to the lights: they cut off everything
  const START = [
    'prerace',
    'qualystart',
    'practicestart',
    'restart',
    'startaborted',
    'countdown5',
    'countdown4',
    'countdown3',
    'countdown2',
    'countdown1',
    'lightsout',
    'falsestart'
  ];
  const LINK = ['hardwarelost', 'hardwareback', 'cuasleep'];
  // (SlotForge Grid) calls that come with a flag and are about something else: they do not cut it off, and it does not cut them off
  const POWER = ['trackfault', 'trackfaultclear'];
  const HELP = ['trackcall', 'ctrllost'];
  const PACE = ['paceout', 'pacein'];
  // what is only true under the yellow flag that was up: not said any more after the next flag
  const YELLOW = ['yellowtarget', 'yellowfast'];
  const about = (id: string) => (LINK.includes(id) ? 'link' : POWER.includes(id) ? 'power' : PACE.includes(id) ? 'pace' : 'race');
  // the call of one driver never takes the place of the call of another
  const same = (a: string, b: string) => !HELP.includes(a) && !HELP.includes(b) && about(a) === about(b);
  // news that is not dropped when it gets busy, and does not get too old: everybody waits for it
  const KEEP = ['heatpoints', 'roundpoints'];
  const num = (v: string | number | null | undefined, d: number, lo: number, hi: number) => {
    const n = Number(v);
    return Number.isFinite(n) && v !== '' && v !== null ? Math.max(lo, Math.min(hi, n)) : d;
  };

  // a new set starts with every call on and its default sentences
  function defaultSet(name?: string) {
    const calls: Record<string, SF.AudioCall> = {};
    A.CALLS.forEach((c: (typeof Announcer.CALLS)[number]) => {
      calls[c.id] = { on: c.defaultOn !== false, lines: c.lines.map((text: string) => ({ text, file: '' })) };
    });
    return {
      name: name || 'New audio set',
      voice: '', // (the editor and the setup guide start a new set with a recorded voice)
      unrecorded: 'computer',
      rate: 1,
      pitch: 1,
      volume: 1,
      driverBy: 'name',
      distances: '50',
      lapsToGo: '3',
      minutesToGo: '1',
      closeGap: 1,
      battleLaps: 3,
      nearRecord: 0.1,
      noLapSeconds: 30,
      preDelay: 1,
      ambVolume: 0.8,
      ambDuck: true,
      ambDuckLevel: 35,
      ambMax: 6,
      ...A.catalogue.cleanSettings({}),
      serviceCountdown: '10,5',
      summaryMode: 'laps',
      callsVersion: 2,
      calls
    };
  }
  // is this sentence one of the ready-made ones of before 2.13.0, untouched?
  const isStock = (id: string, l: SF.AudioLine) =>
    !l.file && !hasOnly(l.only) && (!l.mode || l.mode === 'text') && (A.catalogue.OLD_LINES[id] || []).includes(l.text);
  // (2.13.0) A set saved before the new calls: ready-made sentences become the new ones, a call stays on or off as it was, and a new call is on
  // when the call it belongs to is. A sentence or recording of the user's own is never touched: a call that has one keeps all its sentences.
  function upgrade(calls: Record<string, SF.AudioCall>, saved: Record<string, SF.AudioCall>) {
    const { LIKE, OLD_OFF, variablesFor } = A.catalogue,
      wasOn = (id: string) => (saved[id] ? saved[id].on !== false : !OLD_OFF.includes(id)),
      own = (id: string) => (saved[id] && saved[id].lines && saved[id].lines!.some(l => l && !isStock(id, l)) ? saved[id].lines! : null);
    A.CALLS.forEach((c: (typeof Announcer.CALLS)[number]) => {
      const like = LIKE[c.id],
        lines = () => c.lines.map((text: string) => ({ text, file: '' }));
      if (saved[c.id]) {
        const had = saved[c.id].lines || [];
        if (had.length && !own(c.id)) calls[c.id] = { ...calls[c.id], lines: lines() };
      } else if (like) {
        const words = variablesFor(c),
          mine = (like[1] && own(like[0])) || [],
          silent = mine.length > 0 && mine.every((l: SF.AudioLine) => !l.file && !String(l.text || '').trim()), // (emptied: it says nothing)
          fits = mine.filter(
            (l: SF.AudioLine) =>
              [...String(l.text || '').matchAll(/\{(\w+)\}/g)].every(m => words.includes(m[1])) && (l.file || String(l.text || '').trim())
          );
        calls[c.id] = {
          on: c.defaultOn !== false && wasOn(like[0]),
          lines: fits.length || silent ? JSON.parse(JSON.stringify(fits)) : lines()
        };
      } else calls[c.id] = { on: wasOn(c.id), lines: lines() };
    });
    // Profiles used to switch the penalty call off next to the one that says what it costs; that one is now only said when it costs something
    if (saved.penaltyconsequence && saved.penaltyconsequence.on !== false && saved.penalty) calls.penalty.on = true;
    // the two calls of the Trackmate are now the calls of every timing system
    [
      ['trackmatelost', 'hardwarelost'],
      ['trackmateback', 'hardwareback']
    ].forEach(([was, now]) => {
      if (saved[was]) {
        const on = calls[now].on !== false && !!saved[now];
        calls[now] = { ...calls[now], on: on || saved[was].on !== false };
        if (!on && !own(now) && own(was)) calls[now].lines = own(was)!;
      }
      delete calls[was];
    });
  }
  // Replace only exact stock sentences. Custom commentary and recordings stay intact.
  function normalize(saved: any) {
    // any: an audio set as stored (a record of the file or an import: copied, and filled in here)
    const d = defaultSet(saved && saved.name),
      copy = JSON.parse(JSON.stringify(saved || {}));
    const replacements = {
      '{driver} is out on fresh {tyre} tyres': '{driver}, fresh {tyre} tyres fitted',
      '{driver}, the damage is repaired, you can go': '{driver}, damage repair complete',
      '{driver} is fixed, you can go': '{driver}, failure repair complete',
      'It is raining! Wet tyres': 'It is raining. The track is wet',
      'Dry weather, back to normal tyres': 'Dry weather, the track is dry again',
      '{driver} wins the race!': '{driver} leads the provisional results',
      'Victory for {driver}': 'Provisional first place for {driver}',
      // (SlotForge Grid) a car is named by its controller or its number, not by a lane
      'Is {driver} stuck? Lane {lane}': 'Is {driver} stuck? Controller {controller}',
      'Marshal call from car {lane}': 'Marshal call from controller {controller}',
      'Car {lane}, your time is almost up': 'Car {carno}, your time is almost up',
      'Time is up on car {lane}': 'Time is up on car {carno}',
      '{added} added to car {lane}': '{added} added to car {carno}',
      'Car {lane} has {added} more': 'Car {carno} has {added} more',
      'Car {lane} is free': 'Car {carno} is free',
      'Car {lane} is free for the next driver': 'Car {carno} is free for the next driver'
    };
    Object.assign(d, copy);
    // (SlotForge Grid) the lane call became the track call of a controller: a set from before keeps its sentences and its choice
    if (copy.calls && copy.calls.lanecall && !copy.calls.trackcall) copy.calls.trackcall = copy.calls.lanecall;
    if (copy.calls) delete copy.calls.lanecall;
    d.calls = { ...defaultSet().calls, ...(copy.calls || {}) };
    const old = !!copy.calls && !(copy.callsVersion >= 2);
    if (old) {
      Object.values<SF.AudioCall>(copy.calls).forEach(c =>
        (c.lines || []).forEach((l: SF.AudioLine) => {
          if ((replacements as Record<string, string>)[l.text]) l.text = (replacements as Record<string, string>)[l.text];
        })
      );
      upgrade(d.calls, copy.calls);
    }
    d.callsVersion = 2;
    delete d.id;
    return d;
  }
  function profile(set: unknown, name: string) {
    const d = normalize(set),
      essential = new Set(['outoffuel', 'tyreworn', 'cufuelempty', 'disqualified', 'serviceready', 'pole', 'finalwinner']),
      never = ['resultsfinal']; // (said by another call as well)
    A.CALLS.forEach((c: (typeof Announcer.CALLS)[number]) => {
      const cc = d.calls[c.id];
      cc.on =
        rank(c.id) === 1 ||
        essential.has(c.id) ||
        (name !== 'Essential' && c.defaultOn !== false) ||
        (name === 'Broadcast' && !never.includes(c.id));
      if (rank(c.id) > 2 && name === 'Broadcast' && !(cc.cooldown > 0)) {
        cc.cooldown = 20;
        cc.coolFor = 'driver';
      }
    });
    return d;
  }
  const diagnostics: { call: string; why: string }[] = [];
  const note = (call: string, why: string) => {
    diagnostics.push({ call, why });
    if (diagnostics.length > 80) diagnostics.shift();
  };
  // the pause, in seconds, between the end of the pre-race call and the first start light (a set from before this setting: 1)
  const pauseOf = (set: SF.AudioSet | null | undefined) => num(set && set.preDelay, 1, 0, 10);
  // A sentence can have conditions (line.only: { driver: id, top: n, time: seconds, gap: seconds }); all that are filled in must hold.
  // facts: what the race knows about the call: { driverId, place, time (ms), gap (ms) }. A condition about something that is not known does not hold.
  const hasOnly = (o: any) => !!o && ((typeof o.driver === 'string' && o.driver !== '') || o.top > 0 || o.time > 0 || o.gap > 0); // any: the conditions of a sentence ({ driver, top, time, gap }): a condition that is missing compares false
  function passes(only: any, facts: any) {
    // any: the conditions of a sentence; any: the facts of the call: a fact that is missing compares false
    if (!hasOnly(only)) return true;
    const f = facts || {};
    if (typeof only.driver === 'string' && only.driver !== '' && f.driverId !== only.driver) return false;
    if (only.top > 0 && !(f.place >= 1 && f.place <= only.top)) return false;
    if (only.time > 0 && !(f.time > 0 && f.time < only.time * 1000)) return false;
    if (only.gap > 0 && !(f.gap !== null && f.gap !== undefined && f.gap >= 0 && f.gap < only.gap * 1000)) return false;
    return true;
  }
  // the voice of the computer that speaks: the chosen one; without a choice (or when it is not on this computer, or not English) an English one, because the calls
  // are in English: the voice of a Dutch or German Windows reads them badly. undefined: the computer has none, its own voice speaks.
  function voiceFor(name: string | undefined, voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
    const chosen = name ? voices.find(v => v.name === name) : undefined;
    if (chosen && R.isEnglish(chosen)) return chosen;
    const english = voices.filter(v => v.lang && R.isEnglish(v));
    return english.find(v => v.default) || english.find(v => v.localService !== false) || english[0];
  }
  // the first computer voice of a list to choose from, in words: which voice speaks when none is chosen
  const defaultVoice = (voices: SpeechSynthesisVoice[]) => {
    const v = voiceFor('', voices);
    return v
      ? `An English voice (${v.name})`
      : voices.length
        ? 'The voice Windows uses (no English voice found)'
        : 'The voice Windows uses';
  };
  // choose (below) for a set with a recorded voice: the ready-made sentences that can be said with the recordings. null: nothing is said; undefined: the voice of the computer says it,
  // as it says the sentences of the user (a set with unrecorded 'silent' leaves those out).
  function chooseRecorded(
    set: SF.AudioSet,
    callId: string,
    def: (typeof Announcer.CALLS)[number] | undefined,
    lines: SF.AudioLine[],
    vars: SF.SoundVars | null | undefined,
    rnd: (() => number) | null | undefined,
    facts: SF.SoundFacts | null | undefined
  ): SF.SoundWhat | null | undefined {
    const silent = set.unrecorded === 'silent',
      named = R.NAME_ONLY.includes(callId),
      stock = (l: SF.AudioLine) => !!def && def.lines.includes(l.text),
      isFile = (l: SF.AudioLine) => String(l.file || '').startsWith('data:') && l.mode !== 'text';
    const what = (l: SF.AudioLine): SF.SoundWhat | null => {
      if (!passes(l.only, facts)) return null;
      const file = isFile(l) ? { file: l.file } : {};
      if (isFile(l) && l.mode !== 'both') return file;
      if (stock(l)) {
        const keys = named ? null : R.plan(l.text, vars || {});
        if (keys) return { ...file, text: R.words(keys), keys, spoken: A.fill(l.text, vars) };
        if (!isFile(l)) return null; // (with a sound of the user it goes on below: the sound, and the sentence as one of the user's own)
      }
      const check = def ? A.catalogue.inspect(l.text, def, vars) : { unknown: [], missing: [] };
      if (check.unknown.length || check.missing.length) return null;
      return silent ? (isFile(l) ? file : null) : { ...file, text: A.fill(l.text, vars) };
    };
    const all = lines.map(l => ({ l, w: what(l) })).filter((x): x is { l: SF.AudioLine; w: SF.SoundWhat } => !!x.w),
      special = all.filter(x => hasOnly(x.l.only)),
      calm = vars && vars.norace ? all.filter(x => !/\b(race|racing)\b/i.test(x.l.text || '')) : [],
      pool = special.length ? special : calm.length ? calm : all,
      pick = <T>(list: T[]) => list[Math.min(list.length - 1, Math.floor((rnd || Math.random)() * list.length))];
    if (pool.length) return pick(pool).w;
    // no ready-made sentence of the set can be said: one without the word that is not recorded ("Penalty for Car 3.")
    const also = lines.some(l => stock(l) && !isFile(l) && passes(l.only, facts))
      ? (R.ALSO[callId] || [])
          .map((text: string) => ({ text, keys: R.plan(text, vars || {}) as string[] | null }))
          .filter((x: { keys: string[] | null }) => x.keys)
      : [];
    if (also.length) {
      const x = pick<{ text: string; keys: string[] }>(also);
      return { text: R.words(x.keys), keys: x.keys, spoken: A.fill(x.text, vars) };
    }
    return silent ? null : undefined;
  }
  // (the list of voices is empty the first time it is asked for and comes a moment later: asked for at the start of the app, so that the first call
  // of a race already has its voice)
  const voicesNow = (): SpeechSynthesisVoice[] => root.speechSynthesis?.getVoices?.() || [];
  voicesNow();
  // a set that is going to be used: its recorded voice is read now, so that the first call does not wait for it
  function prepare<T extends SF.AudioSet>(set: T): T {
    const id = R.idOf(set.voice);
    if (!id) voicesNow();
    if (id && root.api) R.load(id).catch(() => {}); // (a voice that cannot be read: the voice of the computer speaks)
    return set;
  }
  // what to play for a call: the chosen line (random among those that have something), with its words filled in. null = say nothing
  // A sentence with conditions that hold is chosen before the sentences without conditions; when no sentence has conditions that hold, one without conditions is chosen.
  function choose(
    set: SF.AudioSet | null | undefined,
    callId: string,
    vars: SF.SoundVars | null | undefined,
    rnd: (() => number) | null | undefined,
    facts: SF.SoundFacts | null | undefined
  ) {
    if (callId === 'distance' && set && set.calls && !set.calls.distance && set.calls.halfway)
      set = { ...set, calls: { ...set.calls, distance: set.calls.halfway } }; // sets from before the distance call
    const def = A.CALLS.find((x: (typeof Announcer.CALLS)[number]) => x.id === callId); // a call the set does not know yet (added in a later version) uses its ready-made sentences
    const c =
      set &&
      set.calls &&
      (set.calls[callId] || (def && { on: def.defaultOn !== false, lines: def.lines.map((text: string) => ({ text, file: '' })) }));
    if (!c || c.on === false) return null;
    const lines = (c.lines || []).filter((l: SF.AudioLine) => {
      if (!l) return false;
      const file = String(l.file || '').startsWith('data:'),
        text = !!String(l.text || '').trim();
      return l.mode === 'file' ? file : l.mode === 'both' ? file && text : l.mode === 'text' ? text : file || text;
    });
    if (!lines.length) return null;
    const recorded = R.idOf(set!.voice) ? chooseRecorded(set!, callId, def, lines, vars, rnd, facts) : undefined;
    if (recorded !== undefined) return recorded;
    const fit = lines.filter(
        (l: SF.AudioLine) =>
          passes(l.only, facts) &&
          ((l.file && l.mode !== 'both' && l.mode !== 'text') ||
            !def ||
            (() => {
              const check = A.catalogue.inspect(l.text, def, vars);
              return !check.unknown.length && !check.missing.length;
            })())
      ),
      special = fit.filter((l: SF.AudioLine) => hasOnly(l.only)),
      calm = vars && vars.norace ? fit.filter((l: SF.AudioLine) => !/\b(race|racing)\b/i.test(l.text || '')) : [], // (no "race" in a practice or a qualifying)
      pool = special.length ? special : calm.length ? calm : fit;
    if (!pool.length) {
      // a penalty without a reason: the ready-made sentences all say why
      if (callId === 'penalty' && def && vars && vars.driver && lines.every((l: SF.AudioLine) => !l.file && def.lines.includes(l.text)))
        return { text: A.fill('Penalty for {driver}.', vars) };
      return null;
    }
    const l = pool[Math.min(pool.length - 1, Math.floor((rnd || Math.random)() * pool.length))];
    return l.file && String(l.file).startsWith('data:') && l.mode !== 'text'
      ? { file: l.file, ...(l.mode === 'both' ? { text: A.fill(l.text, vars) } : {}) }
      : { text: A.fill(l.text, vars) };
  }

  // '25, 50 75' -> [25, 50, 75]; nothing filled in = 50; empty text = none
  const distances = (v?: string | null) =>
    v === undefined || v === null
      ? [50]
      : String(v)
          .split(/[\s,;]+/)
          .map(Number)
          .filter(n => n > 0 && n < 100);
  // '5, 3' -> [3, 5] whole numbers from 1 up; a set that does not have the setting yet uses `fallback`; empty text = none
  const counts = (v: string | null | undefined, fallback: number[]) =>
    v === undefined || v === null
      ? fallback
      : [
          ...new Set(
            String(v)
              .split(/[\s,;]+/)
              .map(Number)
              .filter(n => Number.isInteger(n) && n >= 1)
          )
        ].sort((a, b) => a - b);
  // a number from lo to hi; a set that does not have the setting yet (or text that is no number) uses `fallback`
  const bounded = (v: string | number | null | undefined, fallback: number, lo: number, hi: number) => {
    const n = Number(v);
    return v !== undefined && v !== null && v !== '' && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
  };
  const S: SF.SoundState = {
    queue: [],
    busy: false,
    gen: 0,
    backend: null,
    log: [],
    cool: new Map(),
    now: () => Date.now(),
    ambBackend: null,
    amb: { items: [], pending: [], duck: false, log: [] },
    later: (fn: () => void, ms: number) => setTimeout(fn, ms),
    unlater: (t: unknown) => clearTimeout(t as ReturnType<typeof setTimeout>)
  }; // (gen: counts the times everything was stopped; a call that was cut off must not release the one that came after it)
  // (2.4.0) the speaker the set plays on (sound files, recorded names and ambient sounds; the voice itself plays on the speaker Windows uses)
  let sinkId = '';
  const toSink = (a: HTMLAudioElement) => {
    if (sinkId && a && typeof a.setSinkId === 'function') a.setSinkId(sinkId).catch(() => {});
  };
  const sink = (id: unknown) => {
    sinkId = typeof id === 'string' ? id : '';
  };
  // (2.4.0) a sentence with a recorded driver name (the announcer marks it ⟦driverId⟧): the words, the recording, the words
  const MARK = /⟦([^⟧]+)⟧/g;
  function piecesOf(text: string | null | undefined, names: SF.AudioSet['names']) {
    const s = String(text || ''),
      out = [];
    let last = 0;
    s.replace(MARK, (m, id, at) => {
      if (at > last) out.push({ text: s.slice(last, at) });
      const n = (names && names[id]) || {};
      out.push(n.file ? { file: n.file } : { text: n.say || n.name || '' });
      last = at + m.length;
      return m;
    });
    if (last < s.length) out.push({ text: s.slice(last) });
    return out.filter((p: SF.SoundWhat) => p.file || String(p.text).trim());
  }
  // the browser's own voices and sound player (replaced in tests)
  function browser() {
    let cur: any = null; // any: what is playing now (an utterance or an Audio of the page, with its done and its timer): held here, so that the browser does not collect it before it has ended, and so that it can be ended
    const end = (c: any) => {
      // any: what plays now (see cur)
      if (cur === c) cur = null;
      clearTimeout(c.t);
      c.done();
    };
    return {
      voices: () => (root.speechSynthesis ? root.speechSynthesis.getVoices() : []),
      speak(text: string | undefined, o: SF.SoundVoice, done: () => void) {
        if (!root.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return done();
        const u = new SpeechSynthesisUtterance(text);
        u.rate = o.rate;
        u.pitch = o.pitch;
        u.volume = o.volume;
        const v = voiceFor(o.voice, voicesNow());
        if (v) {
          u.voice = v;
          u.lang = v.lang;
        }
        const c = { u, done, t: setTimeout(() => end(c), Math.max(5000, (String(text).length * 200) / (o.rate || 1))) }; // (a voice that never says it has finished does not hold up the calls that follow)
        cur = c;
        u.onend = u.onerror = () => end(c);
        root.speechSynthesis.speak(u);
      },
      // a sentence of a recorded voice; failed: it could not be read or a piece is missing
      recorded(keys: string[], o: SF.SoundVoice, done: () => void, failed: () => void) {
        const c: { done: () => void; loading: boolean; t: ReturnType<typeof setTimeout> | null } = { done, loading: true, t: null };
        const give = (then: () => void) => {
          if (cur !== c) return;
          clearTimeout(c.t!);
          cur = null;
          then();
        };
        c.t = setTimeout(() => give(failed), 6000);
        cur = c;
        R.sound(o.voice, keys).then(
          (url: string) => {
            if (cur !== c) return URL.revokeObjectURL(url); // (cut off while it was read)
            give(() =>
              this.file(url, { ...o, speed: o.rate }, () => {
                URL.revokeObjectURL(url);
                done();
              })
            );
          },
          () => give(failed)
        );
      },
      file(url: string, o: SF.SoundVoice & { speed?: number }, done: () => void) {
        try {
          const a = new root.Audio(url);
          a.volume = o.volume;
          if (o.speed && o.speed !== 1) a.playbackRate = o.speed; // (a recorded voice at the speed of the set; the pitch stays)
          toSink(a);
          const c: { a: HTMLAudioElement; done: () => void; t: ReturnType<typeof setTimeout> | null } = { a, done, t: null };
          cur = c;
          // a recording that stands still for 5 seconds is given up: it would hold up every call after it
          let at = -1;
          const watch = () => {
            if (cur !== c) return;
            const now = Number(a.currentTime) || 0;
            if (now === at) {
              a.onended = a.onerror = null;
              a.pause();
              return end(c);
            }
            at = now;
            c.t = setTimeout(watch, 5000);
          };
          c.t = setTimeout(watch, 5000);
          a.onended = a.onerror = () => end(c);
          const p = a.play();
          if (p && p.catch) p.catch(() => end(c));
        } catch (e) {
          done();
        }
      },
      stop() {
        if (root.speechSynthesis) root.speechSynthesis.cancel();
        const c = cur;
        if (c && c.a) {
          try {
            c.a.onended = c.a.onerror = null;
            c.a.pause();
          } catch (e) {
            /* it is gone */
          }
          end(c);
        } // (a recorded file stops too, not only the voice)
        else if (c && c.loading) end(c);
      }
    };
  }
  const be = (): SF.SoundBackend => S.backend || (S.backend = browser());
  let cut: (() => void)[] | null = null; // while say cuts off a call: what follows that call
  function next() {
    if (S.busy) return;
    const it = S.queue.shift();
    if (!it) return;
    if (it.expiry && S.now() > it.expiry) {
      note(it.callId, 'Expired while waiting');
      if (it.after) whenQuiet(it.after);
      return next();
    }
    S.busy = true;
    S.cur = it;
    S.since = S.now();
    ambDuck(true);
    let over = false;
    const gen = S.gen; // (while a call is said, the ambient sounds are lowered, when the set says so)
    const done = () => {
      if (over) return;
      over = true;
      const mine = gen === S.gen;
      if (mine) S.busy = false;
      // (cut off by another call: what follows waits for that one, see say)
      if (!mine && it.after) return cut ? void cut.push(it.after) : whenQuiet(it.after);
      if (typeof it.after === 'function') {
        try {
          it.after();
        } catch (e) {
          /* what follows a call never breaks the sound */
        }
      }
      if (mine) {
        next();
        if (!S.busy) ambDuck(false);
      }
    }; // (a call that was cut off by an urgent one or by Stop ends without starting the next, which is already going)
    const o = {
      rate: num(it.set.rate, 1, 0.5, 2),
      pitch: num(it.set.pitch, 1, 0, 2),
      volume: num(it.set.volume, 1, 0, 1),
      voice: it.set.voice || ''
    };
    if (it.set.sink !== undefined) sink(it.set.sink);
    // the words, with a recorded name played where the announcer marked it
    const speakText = (text: string | undefined, then: () => void) => {
      if (it.what.keys && be().recorded) {
        const spoken = it.what.spoken;
        return be().recorded!(it.what.keys, o, then, () => {
          note(it.callId, 'The recorded voice could not be read');
          it.what = { ...it.what, keys: undefined };
          if (gen === S.gen) speakText(spoken, then);
          else then();
        });
      }
      if (!MARK.test(String(text || ''))) return be().speak(text, o, then);
      MARK.lastIndex = 0;
      const parts = piecesOf(text, it.set.names);
      const go = (i: number) => {
        if (i >= parts.length || gen !== S.gen) return then();
        const p: SF.SoundWhat = parts[i];
        if (p.file) be().file(p.file, o, () => go(i + 1));
        else be().speak(p.text, o, () => go(i + 1));
      };
      go(0);
    };
    S.log.push(it.what.file ? 'file' : String(it.what.text || '').replace(MARK, ''));
    if (S.log.length > 200) S.log.splice(0, S.log.length - 200);
    if (it.what.file)
      be().file(it.what.file, o, () => {
        if (it.what.text && gen === S.gen) speakText(it.what.text, done);
        else done();
      });
    else speakText(it.what.text, done);
  }
  // "not again within N seconds": a call of the set (call.cooldown, call.coolFor 'driver' = counted for each driver) that was said lately is not said again; a call that is held back does not start a new wait
  function cooling(set: SF.AudioSet, callId: string, vars: SF.SoundVars | null | undefined, facts: SF.SoundFacts | null | undefined) {
    const c = set && set.calls && set.calls[callId],
      secs = num(c && c.cooldown, 0, 0, 3600);
    if (!(secs > 0)) return false;
    const who = c!.coolFor === 'driver' ? '|' + ((facts && facts.driverId) || (vars && vars.driver) || '') : '',
      key = (set.id || set.name || '') + '|' + callId + who,
      t = S.now();
    if (S.cool.has(key) && t - S.cool.get(key)! < secs * 1000) return true;
    S.cool.set(key, t);
    return false;
  }
  // ---- Ambient Race Sounds (1.48.0) ----
  // Sound files the user brings, played on a channel of their own: they do not wait in the queue of the spoken calls, are not cut off by an urgent call, and any number (up to the limit of the set) can play
  // at the same time as each other and as the voice. A sound starts when an event of the race happens (Announcer.AMBIENT says which: on) and can be cut short by another (stop).
  // set: ambVolume (0 to 1), ambDuck (lower them while a call is said), ambDuckLevel (percent they are lowered to), ambMax (most sounds at once); call: vol (percent), delay (seconds), who/near, cut.
  // A sound with loop: true (1.50.0) plays again and again from its start moment until its stop moment; it fades in and out (call.fadeIn 2 and call.fadeOut 3 seconds when not set), is only started once and is not counted in ambMax.
  const ambOf = (set: SF.AudioSet | null | undefined) => ({
    volume: num(set && set.ambVolume, 0.8, 0, 1),
    duck: !(set && set.ambDuck === false),
    level: num(set && set.ambDuckLevel, 35, 0, 100) / 100,
    max: Math.round(num(set && set.ambMax, 6, 1, 16))
  });
  const ambVol = (set: SF.AudioSet | null | undefined, call: SF.AudioCall | null | undefined, ducked: boolean) => {
    const o = ambOf(set);
    return Math.max(0, Math.min(1, ((o.volume * num(call && call.vol, 100, 0, 100)) / 100) * (ducked && o.duck ? o.level : 1)));
  };
  // the browser's own player (replaced in tests): play(url, volume, ended, { loop }) returns { stop(), volume(v) }
  function ambientBrowser() {
    return {
      play(url: string, vol: number, ended: () => void, o: { loop?: boolean }) {
        try {
          const a = new root.Audio(url);
          a.volume = vol;
          toSink(a);
          a.loop = !!(o && o.loop);
          a.onended = a.onerror = ended;
          const p = a.play();
          if (p && p.catch) p.catch(() => ended());
          return {
            stop() {
              try {
                a.onended = a.onerror = null;
                a.pause();
              } catch (e) {
                /* it is gone */
              }
            },
            volume(v: number) {
              try {
                a.volume = v;
              } catch (e) {
                /* it is gone */
              }
            }
          };
        } catch (e) {
          ended();
          return null;
        }
      }
    };
  }
  const abe = () => S.ambBackend || (S.ambBackend = ambientBrowser());
  const ambEnd = (it: SF.AmbientItem) => {
    const i = S.amb.items.indexOf(it);
    if (i >= 0) S.amb.items.splice(i, 1);
    if (it.fadeTimer !== null && it.fadeTimer !== undefined) {
      S.unlater(it.fadeTimer);
      it.fadeTimer = null;
    }
  };
  const ambHalt = (it: SF.AmbientItem) => {
    ambEnd(it);
    try {
      if (it.h) it.h.stop();
    } catch (e) {
      /* it is gone */
    }
  };
  // lower the sounds that play (and the ones that start while it lasts) while a call is said, back up when it is over
  // the volume of a sound that plays: the volume of the set and of the sound, lowered while a call is said, and the fade of a loop
  const ambApply = (it: SF.AmbientItem) => {
    try {
      if (it.h) it.h.volume(ambVol(it.set, it.call, S.amb.duck) * it.fade);
    } catch (e) {
      /* it is gone */
    }
  };
  function ambDuck(on: boolean) {
    if (S.amb.duck === on) return;
    S.amb.duck = on;
    S.amb.items.forEach(ambApply);
  }
  // fade a sound (a loop) to a volume factor (1 = full, 0 = silent) in some seconds, in steps of a tenth of a second; done: called when it has got there
  function ambFade(it: SF.AmbientItem, to: number, secs: number, done?: () => void) {
    if (it.fadeTimer !== null && it.fadeTimer !== undefined) {
      S.unlater(it.fadeTimer);
      it.fadeTimer = null;
    }
    const from = it.fade,
      steps = Math.round(secs * 10);
    let n = 0;
    if (!(steps >= 1)) {
      it.fade = to;
      ambApply(it);
      if (done) done();
      return;
    }
    const tick = () => {
      n++;
      it.fade = from + (to - from) * Math.min(1, n / steps);
      ambApply(it);
      if (n >= steps) {
        it.fadeTimer = null;
        if (done) done();
      } else it.fadeTimer = S.later(tick, 100);
    };
    it.fadeTimer = S.later(tick, 100);
  }
  // which car an event is about (the pit stop that ends is the one that began): the controller (the lane of a call from before), else the driver
  const ambKey = (vars: SF.SoundVars | null | undefined, facts: SF.SoundFacts | null | undefined) =>
    String(
      vars && vars.controller !== undefined && vars.controller !== ''
        ? vars.controller
        : vars && vars.lane !== undefined && vars.lane !== ''
          ? vars.lane
          : (vars && vars.driver) || (facts && facts.driverId) || ''
    );
  function ambStart(set: SF.AudioSet, id: string, call: SF.AudioCall, file: string, key: string, loop?: boolean) {
    const max = ambOf(set).max,
      items = S.amb.items,
      fin = num(call && call.fadeIn, 2, 0, 30);
    if (!loop)
      for (
        let plain = items.filter((i: SF.AmbientItem) => !i.loop);
        plain.length >= max;
        plain = items.filter((i: SF.AmbientItem) => !i.loop)
      )
        ambHalt(plain[0]); // (the oldest makes room: a new sound matters more than one that has played a while; the loops are not counted)
    const it: SF.AmbientItem = { id, key, set, call, h: null, loop: !!loop, fade: loop && fin > 0 ? 0 : 1, out: false, fadeTimer: null };
    items.push(it);
    S.amb.log.push({ id, file: file.slice(0, 40), volume: ambVol(set, call, S.amb.duck) * it.fade, loop: !!loop });
    if (S.amb.log.length > 200) S.amb.log.splice(0, S.amb.log.length - 200);
    try {
      it.h = abe().play(file, ambVol(set, call, S.amb.duck) * it.fade, () => ambEnd(it), { loop: !!loop });
    } catch (e) {
      ambEnd(it);
    } // (a player that cannot play leaves nothing behind that would take the place of another sound)
    if (loop && call.redPause && S.amb.redPaused) {
      it.fade = 0;
      ambApply(it);
    } else if (loop && fin > 0 && items.includes(it)) ambFade(it, 1, fin);
    return it;
  }
  // an event cuts a sound that has not ended (or has not started: the delay is waiting) for the same car
  // (a loop fades out first, and is gone when it has)
  function ambCut(id: string, key: string) {
    S.amb.pending = S.amb.pending.filter((p: SF.AmbientPending) => {
      if (p.id === id && p.key === key) {
        S.unlater(p.timer);
        return false;
      }
      return true;
    });
    S.amb.items
      .filter((it: SF.AmbientItem) => it.id === id && it.key === key)
      .forEach((it: SF.AmbientItem) => {
        if (!it.loop) return ambHalt(it);
        if (it.out) return;
        it.out = true;
        ambFade(it, 0, num(it.call && it.call.fadeOut, 3, 0, 30), () => ambHalt(it));
      });
  }
  // one ambient sound (def of Announcer.AMBIENT) for an event: null when it is off, has no file, is held back by "which cars", or is cooling down
  function ambPlay(
    set: SF.AudioSet,
    def: (typeof Announcer.AMBIENT)[number],
    vars: SF.SoundVars | null | undefined,
    facts: SF.SoundFacts | null | undefined,
    rnd: (() => number) | null | undefined
  ) {
    const c = set.calls && set.calls[def.id];
    if (!c || c.on === false) return null;
    if ((def.opts || []).includes('who')) {
      const f = facts || {};
      if (c.who === 'leader' && f.place !== 1) return null;
      if (c.who === 'close') {
        const lim = num(c.near, 3, 0.1, 60) * 1000,
          near = (x?: unknown) => typeof x === 'number' && x >= 0 && x < lim;
        if (!near(f.gap) && !near(f.behind)) return null;
      } // (the car is close to the one in front or the one behind)
    }
    const what: SF.SoundWhat | null = choose(set, def.id, vars, rnd, facts);
    if (!what || !what.file) return null;
    if (cooling(set, def.id, vars, facts)) return null;
    const key = def.loop ? 'loop' : ambKey(vars, facts),
      delay = num(c.delay, 0, 0, 30);
    if (def.loop) {
      // a loop plays once at a time: one that is playing goes on (one that was fading out comes back), one that is waiting for its delay is not started twice
      const on = S.amb.items.find((i: SF.AmbientItem) => i.id === def.id);
      if (on) {
        if (on.out) {
          on.out = false;
          ambFade(on, 1, num(c.fadeIn, 2, 0, 30));
        }
        return null;
      }
      if (S.amb.pending.some((p: SF.AmbientPending) => p.id === def.id)) return null;
    }
    if (delay > 0) {
      const p: SF.AmbientPending = { id: def.id, key, timer: null };
      p.timer = S.later(() => {
        S.amb.pending = S.amb.pending.filter((x: SF.AmbientPending) => x !== p);
        try {
          ambStart(set, def.id, c, what.file!, key, def.loop);
        } catch (e) {
          /* a sound problem never stops the race */
        }
      }, delay * 1000);
      S.amb.pending.push(p);
    } else ambStart(set, def.id, c, what.file, key, def.loop);
    return { id: def.id, file: what.file };
  }
  // an event of the race (the id of the call about to be said, or lapdone): the ambient sounds that end because of it, then the ones that start because of it
  function ambientFor(
    set: SF.AudioSet | null | undefined,
    event: string,
    vars: SF.SoundVars | null | undefined,
    facts: SF.SoundFacts | null | undefined,
    rnd: (() => number) | null | undefined
  ) {
    if (!set || !set.calls) return [];
    if (event === 'redflag' || event === 'greenflag' || event === 'lightsout') {
      S.amb.redPaused = event === 'redflag';
      S.amb.items
        .filter((it: SF.AmbientItem) => it.loop && it.call.redPause && !it.out)
        .forEach((it: SF.AmbientItem) =>
          ambFade(it, S.amb.redPaused ? 0 : 1, num(S.amb.redPaused ? it.call.fadeOut : it.call.fadeIn, 2, 0, 30))
        );
    }
    const key = ambKey(vars, facts),
      events = [event]; // (the conditions of the weather come with a state: weatherconditions:wet is "the conditions are said, and it is wet")
    if (event === 'weatherconditions' && vars && vars.weather) events.push('weatherconditions:' + vars.weather);
    A.AMBIENT.forEach((def: (typeof Announcer.AMBIENT)[number]) => {
      if ((def.stop || []).some((e: string) => events.includes(e)) && (set.calls![def.id] || {}).cut !== false)
        ambCut(def.id, def.loop ? 'loop' : key);
    });
    return A.AMBIENT.filter((def: (typeof Announcer.AMBIENT)[number]) => def.on.some((e: string) => events.includes(e)))
      .map((def: (typeof Announcer.AMBIENT)[number]) => ambPlay(set, def, vars, facts, rnd))
      .filter(Boolean);
  }
  // does the set want a sound for every lap of every car? (the announcer only makes the lap event when it does)
  const wantsLaps = (set: SF.AudioSet | null | undefined) => {
    const c = set && set.calls && set.calls.ambpass;
    return !!c && c.on !== false && (c.lines || []).some((l: SF.AudioLine) => l && String(l.file || '').startsWith('data:'));
  };
  function ambStopAll() {
    S.amb.pending.forEach((p: SF.AmbientPending) => S.unlater(p.timer));
    S.amb.pending = [];
    S.amb.items.slice().forEach(ambHalt);
    S.amb.duck = false;
    S.amb.redPaused = false;
  }
  // a sound of the set played at once (the Test button of the audio editor): with the volume of the set and of the call
  function ambientTest(set: SF.AudioSet, id: string, file: string) {
    if (!file || !String(file).startsWith('data:')) return false;
    try {
      ambStart(set, id, (set.calls && set.calls[id]) || {}, file, 'test');
      return true;
    } catch (e) {
      return false;
    }
  }
  // a new race: nothing was said lately
  const resetCool = () => {
    S.cool = new Map();
  };
  // say a call now (or as soon as the earlier ones are done); returns what was played, or null. after: called once when it has been said (or could not be played)
  function say(
    set: SF.AudioSet,
    callId: string,
    vars: SF.SoundVars | null | undefined,
    rnd?: (() => number) | null,
    after?: () => void,
    facts?: SF.SoundFacts | null
  ) {
    try {
      ambientFor(set, callId, vars, facts, rnd);
    } catch (e) {
      /* a sound problem never stops the race, or the voice */
    } // (the ambient sounds of this event: on their own channel, whether or not the call is said)
    const what = choose(set, callId, vars, rnd, facts);
    if (!what) {
      note(callId, 'Disabled, empty, or no message matches the facts and available values');
      return null;
    }
    if (cooling(set, callId, vars, facts)) {
      note(callId, 'Minimum repeat interval');
      return null;
    }
    const waited = S.queue;
    let follow: (() => void)[] = [];
    const n = rank(callId),
      important = n <= 2 || KEEP.includes(callId);
    if (n === 1) {
      const start = START.includes(callId),
        now = S.busy ? S.cur : null;
      S.queue = start
        ? []
        : S.queue.filter(
            (x: SF.SoundQueueItem) =>
              x.important && (rank(x.callId) !== 1 || !same(x.callId, callId)) && !(YELLOW.includes(x.callId) && about(callId) === 'race')
          );
      const long = callId === 'redflag' && S.now() - (S.since || 0) > 6000; // (a long recording does not hold up a red flag)
      if (start || long || !now || rank(now.callId) > 2 || (rank(now.callId) === 1 && same(now.callId, callId))) {
        S.gen++;
        cut = [];
        try {
          if (be().stop) be().stop!();
        } finally {
          follow = cut;
          cut = null;
        }
        S.busy = false;
      }
    } else if (S.queue.length > 3) {
      let old = S.queue.findIndex((x: SF.SoundQueueItem) => rank(x.callId) === 4);
      if (old < 0 && n < 4) old = S.queue.findIndex((x: SF.SoundQueueItem) => !x.important);
      if (old >= 0) {
        note(S.queue[old].callId, 'Replaced by newer commentary');
        S.queue = S.queue.filter((_x: SF.SoundQueueItem, i: number) => i !== old);
      } else if (n === 4) {
        note(callId, 'Too busy for an extra call');
        return null;
      }
    }
    const dropped = waited.filter((x: SF.SoundQueueItem) => x.after && !S.queue.includes(x));
    const age = num(set.queueAge, 12, 0, 120);
    const item = { set, what, after, callId, important, expiry: age && !important ? S.now() + age * 1000 : 0 };
    const first = n <= 2 ? S.queue.findIndex((x: SF.SoundQueueItem) => (n === 1 ? rank(x.callId) > 1 : !x.important)) : -1;
    if (first >= 0) S.queue.splice(first, 0, item);
    else S.queue.push(item);
    next();
    // what follows a call that will not be said any more (the start lights) goes on when it is quiet, so it does not cut off what is said instead
    [...follow, ...dropped.map((x: SF.SoundQueueItem) => x.after!)].forEach(whenQuiet);
    return what;
  }
  // hear a voice: the sentence, or an example of a recorded voice (which cannot say every sentence)
  let example = 0;
  function hear(set: SF.AudioSet, text: string) {
    if (!R.idOf(set.voice))
      return say({ ...set, calls: { prerace: { on: true, lines: [{ text, file: '', mode: 'text' }] } } }, 'prerace', {});
    const [id, vars] = [
        ['newleader', {}],
        ['fastestlap', { time: '4.82' }],
        ['lightsout', {}],
        ['finalwinner', {}]
      ][example++ % 4] as [string, SF.SoundVars],
      def = A.CALLS.find((c: (typeof Announcer.CALLS)[number]) => c.id === id);
    const lines = def.lines.map((t: string) => ({ text: t, file: '' }));
    return say({ ...set, calls: { [id]: { on: true, lines } } }, id, { ...vars, ...R.SAMPLE });
  }
  // called once when nothing is being said or waiting any more
  function whenQuiet(then: () => void) {
    const last = S.queue[S.queue.length - 1] || (S.busy ? S.cur : null);
    if (!last) {
      try {
        then();
      } catch (e) {
        /* what follows a call never breaks the sound */
      }
      return;
    }
    const after = last.after;
    last.after = () => {
      if (after) after();
      whenQuiet(then); // (another call may have come in since)
    };
  }
  // everything ends: what follows a call that was still waiting does not happen (the start lights of a start that is left)
  function stop() {
    S.queue = [];
    S.busy = false;
    S.gen++;
    ambStopAll();
    if (S.backend && S.backend.stop) S.backend.stop();
    else if (root.speechSynthesis) root.speechSynthesis.cancel();
  }
  const voices = () => {
    try {
      return be().voices ? be().voices!() : [];
    } catch (e) {
      return [];
    }
  };

  // The voice report (1.16.1): the voices the app is offered by the browser inside it, and what Windows lists (voicereport.js: host = { windows, os, parts: [{ title, lines }] }), as text
  // that can be copied and sent. o: { ua (the browser's name), voices: [{ name, lang, localService }], host }
  function reportText(o: SF.VoiceReportInput | null | undefined) {
    o = o || {};
    const ua = String(o.ua || ''),
      pick = (re: RegExp, label: string) => {
        const m = re.exec(ua);
        return m ? `${label} ${m[1]}` : '';
      },
      voices = o.voices || [],
      host = o.host || null;
    const lines = [
      'SlotForge Grid: voice report',
      [pick(/Electron\/([\d.]+)/, 'Electron'), pick(/Chrome\/([\d.]+)/, 'Chromium')].filter(Boolean).join(', ') +
        (host && host.os ? ` on ${host.os}` : ''),
      '',
      `Voices the app is offered (${voices.length}):`,
      ...(voices.length
        ? voices.map(
            (v: { name: string; lang?: string; localService?: boolean }) =>
              `  ${v.name} | ${v.lang || '?'} | ${v.localService === false ? 'online' : 'on this computer'}`
          )
        : ['  (none)'])
    ];
    if (!host) lines.push('', 'The voice lists of Windows could not be asked.');
    else if (!host.windows) lines.push('', 'This computer is not running Windows, so there are no Windows voice lists to show.');
    else
      (host.parts || []).forEach((p: { title: string; lines?: string[] }) =>
        lines.push('', `${p.title}:`, ...(p.lines || []).map((l: string) => `  ${l}`))
      );
    return lines.join('\n');
  }

  const api = {
    rank,
    sink,
    MAX_FILE,
    reportText,
    distances,
    counts,
    bounded,
    defaultSet,
    normalize,
    profile,
    diagnostics,
    choose,
    prepare,
    voiceFor,
    defaultVoice,
    passes,
    hasOnly,
    say,
    hear,
    resetCool,
    whenQuiet,
    stop,
    voices,
    pauseOf,
    ambientOf: ambOf,
    ambientFor,
    wantsLaps,
    ambientTest,
    state: S
  };
  root.Sound = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Sound: typeof SoundLib;
