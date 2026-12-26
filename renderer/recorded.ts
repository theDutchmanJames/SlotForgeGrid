// The recorded voices: four commentators whose sentences are in the app as short recordings (renderer/voices/*.pack), made with Kokoro.
// They cannot say a name nobody recorded, so they call a driver by the number of the car on the screen: "Car 12 takes the lead!" (oXigen 1-39,
// Carrera and Scalextric Pro 1-6). "Car 12" is a recording of its own, joined to the rest of the sentence; so are numbers, times and amounts.
// plan() says which recordings a sentence needs. tools/voices uses the same plan to know what has to be recorded.
const RecordedVoicesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  const PREFIX = 'recorded:';
  const VOICES = [
    { id: 'heart', name: 'Heart', about: 'American woman' },
    { id: 'emma', name: 'Emma', about: 'British woman' },
    { id: 'michael', name: 'Michael', about: 'American man' },
    { id: 'george', name: 'George', about: 'British man' }
  ];
  const DEFAULT = PREFIX + 'heart';
  // the recorded voice of a set ('' when it speaks with a voice of the computer)
  const idOf = (voice: unknown) => {
    const id = String(voice || '').startsWith(PREFIX) ? String(voice).slice(PREFIX.length) : '';
    return VOICES.some(v => v.id === id) ? id : '';
  };

  // ---- the words of which every one is recorded inside a sentence ----
  const CARS = Array.from({ length: 39 }, (_, i) => String(i + 1)); // (cars.ts: the most cars a race has)
  const COUNT = ['1', '2', '3', '4', '5', '6', '7', '8'];
  const TYRES = ['Hard', 'Medium', 'Soft', 'Supersoft', 'Ultrasoft', 'Hypersoft', 'Superhard', 'Intermediate', 'Wet'];
  const WORDS: Record<string, string[]> = {
    position: ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'],
    sector: ['1', '2', '3', '4', '5', '6'],
    final: ['A', 'B'],
    heat: COUNT,
    tyre: TYRES,
    requestedtyre: TYRES,
    failure: ['Lift and Coast', 'Slow Puncture', 'Brakes not working', 'Engine Failure, Box to Retire'],
    level: ['Light damage', 'Medium damage', 'Heavy damage', 'Critical damage'],
    when: ['whenever you can', 'as fast as you can'],
    weather: ['dry', 'cloudy', 'wet', 'clearing'],
    penalty: ['drivethrough', 'stop-and-go', 'penalty'],
    enabled: ['on', 'off'],
    system: [
      'Fuel System',
      'Penalty System',
      'Safety Car System',
      'Tyre Wear System',
      'Weather System',
      'Push and Save System',
      'Damage System',
      'Balance of Power'
    ],
    resourcejob: ['Damage repair', 'Failure repair', 'Tyre change'],
    resource: ['repair credits', 'replacement components', 'repair credits and replacement components'],
    reason: [
      'the wrong tyres',
      'the driver swap',
      'a late driver swap',
      'a late repair',
      'a missed mandatory stop',
      'an unfinished repair',
      'leaving the pits too early',
      'breaking the rules',
      'going too fast under yellow',
      'running out of fuel',
      'leaving the slot too often',
      'overtaking under yellow',
      'overtaking behind the Safety Car',
      'a jump start'
    ]
  };
  // why a car is slowed (audiocalls.ts SPEED_WHY): sentences of their own
  const SPEED_WHY = [
    'Empty tank',
    'Damage',
    'A failure',
    'Balance of Power',
    'The weather',
    'Worn tyres',
    'Race rules',
    'The Race Director',
    'The driver level',
    'A full tank'
  ];
  // the words that say who it is about: the car is said instead
  const WHO = ['driver', 'name', 'nickname', 'callsign', 'team'];
  // what is said when a sentence needs a word of the user (a track, a name, an own tyre)
  const ALSO: Record<string, string[]> = {
    welcome: ['Welcome, racers!'],
    swapdone: ['{driver} has changed drivers.'],
    rivalpassed: ['{driver} passes the virtual rival!'],
    rivalpasses: ['The virtual rival passes {driver}.'],
    classleader: ['{driver} leads the class.'],
    classwinner: ['{driver} wins the class!'],
    tyrechange: ['{driver} changes tyres.'],
    tyrenew: ['New tyres for {driver}.'],
    tyrelast: ['Last set of these tyres for {driver}.'],
    tyrequeued: ['The tyres are ready for {driver}.'],
    tyreunavailable: ['{driver}, those tyres are gone.'],
    tyrefallback: ['{driver} gets other tyres.'],
    damagelevel: ['{driver}, your car is damaged. Come in.'],
    failure: ['{driver}, there is a problem. Come in.'],
    failurecritical: ['{driver}, a serious problem. Box, box!'],
    failurelate: ['{driver}, you must come in now.'],
    failureout: ['{driver} is out of the race. The car has failed.'],
    failuredq: ['{driver} is disqualified.'],
    penalty: ['Penalty for {driver}.'],
    specialpenalty: ['Penalty for {driver}.'],
    penaltyconsequence: ['Penalty for {driver}.'],
    mandatorydue: ['{driver}, do not forget the mandatory rules.'],
    mandatorymissed: ['{driver} missed a mandatory stop.'],
    resourceblocked: ['{driver}, not enough supplies. The work has to wait.'],
    systemchanged: ['Race control changes a race system.'],
    speedlimit: ['{driver} is slowed to {limit} percent.'],
    racesummary: ['{driver}: {lapscompleted} laps, position {place}.'] // (from ninth on: there is no recording of "ninth")
  };

  // calls about somebody without a car (a result over several races, the line-up): these need the name, so they are not recorded
  const NAME_ONLY = ['lineup', 'heatoverall', 'lanechoice', 'roundpoints', 'champleader', 'champwinner'];
  // the cars in the examples of the audio editor
  const SAMPLE = { carno: '12', othercarno: '7', ordercars: ['12', '7', '3'] };

  // ---- numbers, times and amounts ----
  // a recording of a number exists twice: with a comma (the sentence goes on) and with a full stop (it ends there)
  const stop = (text: string, end: boolean) => text + (end ? '.' : ',');
  const UNITS =
    'seconds?|minutes?|laps?|degrees?|litres?|percent|penalty points?|points?|kilometres? per hour|miles? per hour|mandatory stops?';
  const WHOLE: Record<string, number> = { second: 60, minute: 20, lap: 30, degree: 40, point: 30 }; // up to here an amount is one recording ("12 laps")
  function numberKeys(n: number, end: boolean): string[] | null {
    if (!Number.isInteger(n) || n < 0 || n > 9999) return null;
    if (n < 100) return [stop(String(n), end)];
    const big = n >= 1000 ? 1000 : 100,
      head = `${Math.floor(n / big)} ${big === 1000 ? 'thousand' : 'hundred'}`,
      rest = n % big;
    return rest ? [stop(head, false), ...numberKeys(rest, end)!] : [stop(head, end)];
  }
  function amountKeys(text: string, unit: string, end: boolean): string[] | null {
    const [whole, part] = text.split('.');
    if (part === undefined) {
      const n = Number(whole),
        one = unit.replace(/s$/, '');
      if ((n >= 1 && n <= (WHOLE[one] || 0)) || (one === 'percent' && n <= 100 && n % 5 === 0))
        return [stop(`${n} ${n === 1 || one === 'percent' ? one : one + 's'}`, end)];
      const keys = numberKeys(n, false);
      return keys && [...keys, stop(unit, end)];
    }
    const n = Number(whole),
      seconds = /^seconds?$/.test(unit);
    if (!seconds && part.length > 1) return amountKeys(String(Math.round(Number(text) * 10) / 10), unit, end); // (33.33 percent: 33.3)
    if (seconds && n >= 60) {
      // ("72.5 seconds")
      const minutes = Math.floor(n / 60);
      if (n % 60 === 0 && /^0+$/.test(part)) return amountKeys(String(minutes), 'minutes', end);
      return [...amountKeys(String(minutes), 'minutes', false)!, ...amountKeys(`${n % 60}.${part}`, 'seconds', end)!];
    }
    if (seconds && n === 0 && part === '00') return [stop('less than a tenth of a second', end)]; // (a photo finish)
    if (n > 0 && /^0+$/.test(part)) return amountKeys(whole, unit, end); // (2.00 seconds: 2 seconds)
    if (n > 59) return amountKeys(String(Math.round(Number(text))), unit, end); // (62.3 litres: 62)
    const point = `${Number(whole)} point`;
    if (part.length === 1) return seconds ? [point, stop(`${part} seconds`, end)] : [point, stop(part, false), stop(unit, end)];
    return seconds ? [point, stop(`${part[0]} ${part[1]} seconds`, end)] : null;
  }
  // a lap time without a unit: 4.82 is "4 point" and "8 2"
  function timeKeys(text: string, end: boolean): string[] | null {
    const cs = Math.min(5999, Math.round(Number(text) * 100)); // (a recorded voice says two decimals)
    if (!Number.isFinite(cs)) return null;
    const d = String(cs % 100).padStart(2, '0');
    return [`${Math.floor(cs / 100)} point`, stop(`${d[0]} ${d[1]}`, end)];
  }
  // the small words between the amounts of a value: "a stop of 10 seconds and 1 lap taken away"
  const SMALL = [
    'a stop of',
    'added',
    'taken away',
    'and',
    'minus',
    'disqualified',
    'no penalty',
    'less than a second',
    'less than a tenth of a second',
    // what the rules of the devices do: "slowed to 60 % for 3 laps", "a drive-through within 3 laps", "not given back, 2 penalty points"
    'slowed to',
    'for',
    'a drive-through within',
    'a penalty point',
    'penalty points',
    'give it back',
    'not given back',
    'noted'
  ];
  function valueKeys(value: unknown, end: boolean): string[] | null {
    let rest = String(value ?? '')
      .trim()
      .replace(/( minutes?) 0\.00\d*(?: seconds?)?(?![\d.])/, '$1')
      .replace(/(\d) ?%/g, '$1 percent');
    const out: string[] = [];
    if (!rest) return null;
    const amount = new RegExp(`^(\\d+(?:\\.\\d{1,2})?) (${UNITS})(?![a-z])`, 'i');
    while (rest) {
      let m: RegExpExecArray | null, keys: string[] | null;
      if ((m = amount.exec(rest))) keys = amountKeys(m[1], m[2].toLowerCase(), end && m[0].length === rest.length);
      else if ((m = /^\d+\.\d{2,3}(?![\d.])/.exec(rest))) {
        const unit = /^ seconds?$/.test(rest.slice(m[0].length));
        keys = unit ? amountKeys(Number(m[0]).toFixed(2), 'seconds', end) : timeKeys(m[0], end && m[0].length === rest.length);
        if (unit) m[0] = rest;
      } else if ((m = /^\d+\.\d(?!\d)/.exec(rest))) {
        const [a, b] = m[0].split('.');
        keys = Number(a) > 59 ? null : [`${Number(a)} point`, stop(b, end && m[0].length === rest.length)];
      } else if ((m = /^\d+(?![\d.])/.exec(rest))) keys = numberKeys(Number(m[0]), end && m[0].length === rest.length);
      else {
        const word = SMALL.find(w => rest.toLowerCase().startsWith(w) && !/^[a-z]/i.test(rest.slice(w.length)));
        if (!word) return null;
        m = Object.assign([rest.slice(0, word.length)], { index: 0, input: rest }) as RegExpExecArray;
        keys = [word === 'for' ? word : stop(word, end && word.length === rest.length)];
      }
      if (!keys) return null;
      out.push(...keys);
      rest = rest.slice(m[0].length).replace(/^[\s,;]+/, '');
    }
    return out;
  }

  // ---- a sentence ----
  type Part = { text: string } | { slot: string; unit?: string };
  // the parts of a sentence: words, and the places that are filled in (a number together with its unit: "{percent} percent")
  const isCar = (slot: string) => WHO.includes(slot) || slot === 'other' || slot === 'carno';
  function partsOf(line: string): Part[] {
    const out: Part[] = [];
    let at = 0;
    const re = new RegExp(`\\{(\\w+)\\}(?: (${UNITS})(?![a-z]))?`, 'g');
    line = line.replace(/\bcar \{carno\}/gi, '{carno}'); // ("Car 12" is one recording)
    for (let m = re.exec(line); m; m = re.exec(line)) {
      if (m.index > at) out.push({ text: line.slice(at, m.index) });
      const fixed = isCar(m[1]) || !!WORDS[m[1]];
      out.push({ slot: m[1], ...(m[2] && !fixed ? { unit: m[2] } : {}) });
      at = m.index + (fixed ? m[1].length + 2 : m[0].length);
      re.lastIndex = at;
    }
    if (at < line.length) out.push({ text: line.slice(at) });
    return out;
  }
  const carOf = (v: unknown) => (CARS.includes(String(v ?? '')) ? 'Car ' + String(v) : '');
  // the word for a place in the sentence that is recorded inside it; null: it cannot be said, undefined: it is a number or a time
  function wordOf(slot: string, vars: Record<string, unknown>): string | null | undefined {
    if (!WORDS[slot]) return undefined;
    const v = String(vars[slot] ?? '').toLowerCase();
    return WORDS[slot].find(w => w.toLowerCase() === v) ?? (slot === 'heat' ? undefined : null); // (a high number of heats is said as a number)
  }
  const tidy = (s: string) =>
    s
      .replace(/\s+/g, ' ')
      .replace(/^[\s,:;.!?]+/, '')
      .trim();
  const said = (s: string) => /[a-z0-9]/i.test(s);
  // words that belong to what comes after them: "in sector 2", "for second place"
  const AHEAD = /(?:^|\s)((?:(?:in|for|on|to|after) )?(?:sector|final|heat|a|the) |(?:in|for|on|at|of) )$/i;
  // the recordings a sentence is made of, in order; null when it cannot be said with them
  function plan(line: string, vars: Record<string, unknown> = {}): string[] | null {
    const parts = partsOf(String(line || '')),
      slots = parts.filter((p): p is { slot: string } => 'slot' in p).map(p => p.slot);
    if (slots.includes('nextdriver')) return null;
    const keys: string[] = [];
    let piece = '',
      filled = false; // (one word filled in for each recording)
    const close = () => {
      const t = tidy(piece);
      if (said(t)) keys.push(t);
      piece = '';
      filled = false;
    };
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if ('text' in p) {
        piece += p.text;
        continue;
      }
      const after = parts[i + 1],
        end = !after || ('text' in after && /^\s*[.!?]/.test(after.text));
      if (p.slot === 'order') {
        const cars = Array.isArray(vars.ordercars) ? vars.ordercars.map(carOf) : [];
        if (!cars.length || cars.includes('')) return null;
        close();
        cars.forEach((c, k) => keys.push(k && k === cars.length - 1 ? `and ${c}.` : c + (cars.length > 1 ? ',' : '.')));
        continue;
      }
      if (isCar(p.slot)) {
        // (the points of a heat give the number of the car as {lane})
        const car = carOf(p.slot === 'other' ? vars.othercarno : vars.carno === undefined ? vars.lane : vars.carno);
        if (!car) return null;
        close();
        keys.push(stop(car, end));
        continue;
      }
      if (p.slot === 'reason' && /\.$/.test(String(vars.reason ?? ''))) {
        // (why a car is slowed: "A full tank and Worn tyres." is two recordings)
        const why = String(vars.reason).slice(0, -1).split(' and ');
        if (!why.every(w => SPEED_WHY.includes(w))) return null;
        close();
        keys.push(...why.map(w => w + '.'));
        continue;
      }
      const word = wordOf(p.slot, vars);
      if (word === null) return null;
      if (word !== undefined) {
        if (filled) {
          const m = AHEAD.exec(piece),
            next = m && p.slot !== 'when' ? m[1] : '';
          piece = piece.slice(0, piece.length - next.length);
          close();
          piece = next;
        }
        piece += keys.length || piece.trim() ? word : word[0].toUpperCase() + word.slice(1);
        filled = true;
        continue;
      }
      const value = vars[p.slot];
      if (value === undefined || value === null || value === '') return null;
      const v = valueKeys(p.unit ? `${value} ${p.unit}` : value, end);
      if (!v) return null;
      close();
      keys.push(...v);
    }
    close();
    return keys.length ? keys : null;
  }
  // the same sentence in letters, as the recorded voice says it
  const words = (keys: string[]) =>
    keys
      .join(' ')
      .replace(/(\d+) point (\d) (\d)/g, '$1.$2$3')
      .replace(/(\d+) point (\d)/g, '$1.$2')
      .replace(/\b(a stop of|slowed to|a drive-through within|minus|and|hundred|thousand), /g, '$1 ')
      .replace(/,(?= (?:laps|percent|litres|degrees|points|added)\b)/g, '')
      .replace(/(\d+ (?:percent|laps?)),(?= (?:of|to go)\b)/g, '$1')
      .replace(/([.!?])[.,]+/g, '$1')
      .replace(/\b(Car \d+),(?= (?:[a-z]|\d))/g, '$1');

  // ---- the recordings ----
  // a pack: 'SFV1', the length of the list (4 bytes), the list as JSON { rate, clips: { key: [from, bytes] } }, then the recordings (Ogg Opus)
  interface Pack {
    rate: number;
    clips: Record<string, [number, number]>;
    data: Uint8Array;
  }
  function openPack(bytes: Uint8Array): Pack {
    const head = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'SFV1') throw new Error('This is not a voice.');
    const n = head.getUint32(4, true),
      list = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + n)));
    return { rate: list.rate, clips: list.clips, data: bytes.subarray(8 + n) };
  }
  const packs = new Map<string, Promise<Pack>>();
  // (read once, when a race or the audio editor needs it; a voice that cannot be read is tried again the next time)
  function load(id: string): Promise<Pack> {
    let p = packs.get(id);
    if (!p) {
      p = (async () => openPack(new Uint8Array(await root.api.voicePack(id))))(); // (a phone has no recorded voices: this fails there)
      p.catch(() => packs.delete(id));
      packs.set(id, p);
    }
    return p;
  }
  // how long it is quiet after a piece, in seconds
  const pauseAfter = (key: string, next = '') =>
    /[a-z]$/i.test(key) && next.startsWith('Car ')
      ? 0.04
      : /[.!?]$/.test(key)
        ? 0.16
        : /[:]$/.test(key)
          ? 0.1
          : /,$/.test(key) && /[a-z]/i.test(key)
            ? 0.05
            : 0;
  // the pieces as one sound (a WAV file in the memory of the app), so that nothing is heard where they are joined
  function wave(pieces: Float32Array[], keys: string[], rate: number) {
    const gaps = keys.map((k, i) => (i < keys.length - 1 ? Math.round(pauseAfter(k, keys[i + 1]) * rate) : 0)),
      n = pieces.reduce((s, p, i) => s + p.length + gaps[i], 0),
      out = new DataView(new ArrayBuffer(44 + n * 2)),
      put = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
    put(0, 'RIFF');
    out.setUint32(4, 36 + n * 2, true);
    put(8, 'WAVEfmt ');
    out.setUint32(16, 16, true);
    out.setUint16(20, 1, true);
    out.setUint16(22, 1, true);
    out.setUint32(24, rate, true);
    out.setUint32(28, rate * 2, true);
    out.setUint16(32, 2, true);
    out.setUint16(34, 16, true);
    put(36, 'data');
    out.setUint32(40, n * 2, true);
    let at = 44;
    pieces.forEach((p, i) => {
      for (const x of p) {
        out.setInt16(at, Math.max(-1, Math.min(1, x)) * 32767, true);
        at += 2;
      }
      at += gaps[i] * 2;
    });
    return out.buffer;
  }
  // the address of the sound of a sentence (to be given back with URL.revokeObjectURL); fails when a piece is missing
  async function sound(voice: unknown, keys: string[]): Promise<string> {
    const pack = await load(idOf(voice)),
      ctx = new root.OfflineAudioContext(1, 1, pack.rate);
    const pieces = await Promise.all(
      keys.map(async k => {
        const at = pack.clips[k];
        if (!at) throw new Error('No recording of: ' + k);
        const b = await ctx.decodeAudioData(pack.data.slice(at[0], at[0] + at[1]).buffer);
        return b.getChannelData(0) as Float32Array;
      })
    );
    return URL.createObjectURL(new Blob([wave(pieces, keys, pack.rate)], { type: 'audio/wav' }));
  }

  // (the app is in English only, its calls too: a voice of another language is not offered and not used)
  const isEnglish = (v: { lang?: string }) => !v.lang || /^en([-_]|$)/i.test(v.lang);
  // the voices to choose from, as the options of a list: the recorded ones, then the English ones of the computer
  function options(chosen: string | undefined, voices: { name: string; lang?: string }[], first: string, lang?: boolean) {
    const esc = (s: unknown) =>
        String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]),
      option = (value: string, text: string) =>
        `<option value="${esc(value)}"${value === (chosen || '') ? ' selected' : ''}>${esc(text)}</option>`;
    // (a voice that is not on this computer, or not known yet: without an option of its own the list would show the first voice as chosen)
    const own = voices.find(v => v.name === chosen);
    if (own && !isEnglish(own)) chosen = '';
    const known = !chosen || !!idOf(chosen) || !!own;
    return `<optgroup label="Recorded voices">${VOICES.map(v => option(PREFIX + v.id, `${v.name} (${v.about})`)).join('')}</optgroup><optgroup label="Voices of this computer">${option('', first)}${voices
      .filter(isEnglish)
      .map(v => option(v.name, v.name + (lang && v.lang ? ' · ' + v.lang : '')))
      .join('')}${known ? '' : option(chosen!, chosen + ' (not on this computer)')}</optgroup>`;
  }
  // the name of a voice as the screens show it
  const nameOf = (voice: unknown) => VOICES.find(v => v.id === idOf(voice))?.name || String(voice || '') || 'Default voice';

  const api = {
    NAME_ONLY,
    SAMPLE,
    options,
    isEnglish,
    nameOf,
    PREFIX,
    VOICES,
    DEFAULT,
    idOf,
    CARS,
    WORDS,
    SPEED_WHY,
    ALSO,
    WHO,
    partsOf,
    plan,
    words,
    valueKeys,
    openPack,
    wave,
    load,
    sound
  };
  root.RecordedVoices = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RecordedVoices: typeof RecordedVoicesLib;
