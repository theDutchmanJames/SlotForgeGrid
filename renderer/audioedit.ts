// Customization > Audio Settings: audio sets (voice, and per call the sentences or sound files)
let audEd: any = null; // any: the audio set being edited: { id, draft, dirty } (the draft is read and written by dynamic keys)
// the tooltip on the Voice choice: the voices are the ones installed in Windows
const VOICE_HELP =
  'To add more voices and languages to Windows:\nWindows 11: Settings > Time & language > Speech > Manage voices > Add voices.\nWindows 10: Settings > Time & language > Language, add the language, and tick its Text-to-speech option.\nThen restart this app.\nThe Natural and Natural HD voices that Windows 11 adds for Narrator (such as Andrew) are, as far as we know, not offered to other apps. Voice report shows what this computer offers.';
// the tooltip on the folder of the Ambient Race Sounds
const AMBIENT_HELP =
  'These sounds play on a separate channel: they play at the same time as the spoken calls, and a spoken call never cuts them off.';
// Audio folders that belong to a racing system carry that system's colour. The
// other commentator folders stay neutral: they describe the race, rather than a rule.
const AUDIO_SYSTEM_TONE = {
  'Pit and fuel': 'fuel',
  'Balance of Power': 'bop',
  Endurance: 'endurance',
  Damage: 'damage',
  'Car Failures': 'damage',
  Weather: 'weather',
  'Tyre wear': 'tyrewear',
  Penalties: 'penalty',
  Flags: 'safetycar',
  Safety: 'safetycar',
  'Time tokens': 'tokens',
  Controllers: 'controllers' // (SlotForge Grid: the tone "Controllers & Control Unit")
};
const audioSystemTone = (name: string) =>
  (AUDIO_SYSTEM_TONE as Record<string, string>)[name] || (AudioCalls.TONES as Record<string, string>)[name] || '';
let audVoiceNote = false; // the answer to "How do I get more voices?" is shown (it stays shown when the editor is drawn again)
let audOpen = new Set<string>(); // the call groups (folders) that are open in the editor; all closed when a set is opened
let audSecOpen = new Set<string>(); // the sections (folders) of the Ambient Race Sounds that are open in the editor; all closed when a set is opened
let audCond = new Set<string>(); // the sentences whose "Only if" box is open ("call:number"); closed when a set is opened
let audDrivers: SF.Driver[] = []; // the drivers of the database, for the "only for driver" condition
// the text on the "Only if" line of a sentence: what is set
const condWords = (o: any, drivers: SF.Driver[]) => {
  // any: a sentence's conditions (a missing field compares false)
  const out = [];
  if (o && o.driver) {
    const dr = (drivers || []).find((x: SF.Driver) => x.id === o.driver);
    out.push(dr ? dr.name : 'a driver that is gone');
  }
  if (o && o.top > 0) out.push('top ' + o.top);
  if (o && o.time > 0) out.push('lap under ' + o.time + ' s');
  if (o && o.gap > 0) out.push('gap under ' + o.gap + ' s');
  return out;
};

async function renderAudioSets(box: HTMLElement) {
  if (audEd) return renderAudioSetEditor(box);
  box.classList?.remove('audio-editor');
  manager = null;
  const [sets, setups] = await Promise.all([EditorData.choices(api, 'audiosets', 'media'), api.list('racesetups')]);
  box.innerHTML =
    // (2.4.0) every set is a card, as the race systems are; the words about audio sets are in the note above the list
    `<div class="row"><button class="btn primary" id="newaud"${sets.length ? '' : ' hidden'}>＋ New audio set</button></div>` +
    (sets.length
      ? `<div class="rscards syscards">${sets
          .map((r: any) => {
            // any: an audio set as EditorData.choices gives it (its calls are read by id)
            const on = Announcer.CALLS.filter(c => (r.calls || {})[c.id] && r.calls[c.id].on !== false).length;
            return sysCardHtml({
              look: 'aud',
              icon: 'say',
              eyebrow: 'Audio set',
              name: r.name,
              facts: [
                ['Voice', RecordedVoices.nameOf(r.voice)],
                ['Calls on', `${on} of ${Announcer.CALLS.length}`]
              ],
              used: (setups || []).filter((x: SF.RaceSetup) => x && x.audioSet === r.id).map((x: SF.RaceSetup) => x.name),
              empty: 'Choose it in a race setup.',
              actions: `<button class="btn" data-edit="${esc(r.id)}">Edit</button><button class="btn" data-dup="${esc(r.id)}">Duplicate</button><button class="btn danger" data-del="${esc(r.id)}">Delete</button>`
            });
          })
          .join('')}</div>`
      : typeof EmptyCard !== 'undefined'
        ? EmptyCard.html('audio', { proxy: 'newaud' })
        : '<div class="lempty"><p class="muted">No audio sets yet. Make one, then choose it in a race setup to hear the race.</p></div>');
  const onSetClick = (box.onclick = async (ev: any) => {
    // any: a click; its target is read as an element
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.disabled) return;
    b.disabled = true;
    try {
      if (b.id === 'newaud') {
        audDrivers = await referenceList('drivers');
        if (box.isConnected === false || box.onclick !== onSetClick) return;
        audEd = { id: null, draft: { ...Sound.profile(Sound.defaultSet(), 'Club'), voice: RecordedVoices.DEFAULT }, dirty: true }; // (SlotForge Grid: a new set is the Club preset, so its header and the Club card count the same calls)
        audOpen = new Set();
        audSecOpen = new Set();
        audCond = new Set();
        return renderAudioSets(box);
      }
      let r = sets.find((x: any) => x.id === (b.dataset.edit || b.dataset.dup || b.dataset.del)); // any: an audio set as EditorData.choices gives it
      if (!r) return;
      if (b.dataset.edit || b.dataset.dup) {
        r = await api.getRecord!('audiosets', r.id);
        if (box.isConnected === false || box.onclick !== onSetClick) return;
        if (!r) throw Error('This audio set no longer exists. Reopen the list and try again.');
      }
      const own = () => Sound.normalize(r);
      if (b.dataset.edit) {
        audDrivers = await referenceList('drivers');
        if (box.isConnected === false || box.onclick !== onSetClick) return;
        audEd = { id: r.id, draft: own(), dirty: false };
        audOpen = new Set();
        audSecOpen = new Set();
        audCond = new Set();
        return renderAudioSets(box);
      }
      if (b.dataset.dup) {
        const d = own();
        d.name = r.name + ' (copy)';
        await api.add('audiosets', d);
        if (box.isConnected !== false && box.onclick === onSetClick) return await renderAudioSets(box);
      }
      if (
        b.dataset.del &&
        (await Dialog.confirm(
          `Delete the audio set "${r.name}"?\n\nRace setups that use it will be silent until you choose another set.\n\nThis can't be undone.`,
          { ok: 'Delete', danger: true }
        ))
      ) {
        await api.remove('audiosets', r.id);
        if (box.isConnected !== false && box.onclick === onSetClick) await renderAudioSets(box);
      }
    } catch (error: unknown) {
      // any: a thrown error (its message is read)
      Dialog.alert((error as Error).message);
    } finally {
      b.disabled = false;
    }
  });
}

// (2.4.0) the editor keeps its place when it is drawn again (audioboothview.js)
function renderAudioSetEditor(box: HTMLElement) {
  return typeof audioKeepPlace === 'function' ? audioKeepPlace(() => drawAudioSetEditor(box)) : drawAudioSetEditor(box);
}
function drawAudioSetEditor(box: HTMLElement) {
  const d = audEd.draft,
    voices = Sound.voices(),
    groups: [string, (typeof Announcer.CALLS)[number][]][] = [];
  Announcer.CALLS.forEach(c => {
    let g = groups.find((x: [string, (typeof Announcer.CALLS)[number][]]) => x[0] === c.group);
    if (!g) groups.push((g = [c.group, []]));
    g[1].push(c);
  });
  // the "Only if" box of a sentence (conditions the call can have are shown), and the "not again within" row of a call
  const condHtml = (c: (typeof Announcer.CALLS)[number] | (typeof Announcer.AMBIENT)[number], l: any, n: number) => {
    // any: a sentence of the draft (the draft is untyped)
    const cf = Announcer.conditionsOf(c);
    if (!(cf.driver || cf.top || cf.time || cf.gap)) return '';
    const o = l.only || {},
      key = `${c.id}:${n}`,
      words = condWords(o, audDrivers),
      at = (k: string) => `data-cond="${k}" data-line="${key}"`;
    return `<details class="audcond" data-cond-key="${key}"${audCond.has(key) ? ' open' : ''}><summary>Conditions&hellip;${words.length ? ` <span class="muted">(${esc(words.join(', '))})</span>` : ''}</summary><div class="row">
      ${cf.driver ? `<label>the driver is <select ${at('driver')} aria-label="Only for this driver, sentence ${n + 1} of ${esc(c.label)}"><option value="">anyone</option>${audDrivers.map((x: SF.Driver) => `<option value="${esc(x.id)}"${o.driver === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}${o.driver && !audDrivers.some((x: SF.Driver) => x.id === o.driver) ? `<option value="${esc(o.driver)}" selected>(a driver that is gone)</option>` : ''}</select></label>` : ''}
      ${cf.top ? `<label>the driver is in the top <input type="number" ${at('top')} min="1" max="99" step="1" value="${o.top > 0 ? o.top : ''}" style="width:4.5em" placeholder="any"></label>` : ''}
      ${cf.time ? `<label>the lap time is under (seconds) <input type="number" ${at('time')} min="0.1" max="3600" step="0.01" value="${o.time > 0 ? o.time : ''}" style="width:6em" placeholder="any"></label>` : ''}
      ${cf.gap ? `<label>the gap to the car in front is under (seconds) <input type="number" ${at('gap')} min="0.1" max="600" step="0.1" value="${o.gap > 0 ? o.gap : ''}" style="width:6em" placeholder="any"></label>` : ''}
      <span class="muted">Empty = no condition; all that are filled in must hold. A sentence whose conditions hold is said instead of the sentences without conditions.</span></div></details>`;
  };
  const coolHtml = (c: any) => {
    // any: a call or an ambient sound (only a call has a group)
    if (c.group === 'Start' || c.group === 'Finish') return ''; // (said once per race)
    const cc = d.calls[c.id],
      secs = Number(cc.cooldown) > 0 ? cc.cooldown : '';
    return `<div class="row audcool"><label>Minimum time between calls (seconds) <input type="number" data-cool="${c.id}" min="1" max="3600" step="1" value="${secs}" placeholder="no limit" style="width:6em"></label>${Announcer.conditionsOf(c).driver ? `<label>counted <select data-coolfor="${c.id}"><option value="all">for the whole ${c.section ? 'sound' : 'call'}</option><option value="driver"${cc.coolFor === 'driver' ? ' selected' : ''}>for each driver</option></select></label>` : ''}<span class="muted">After it has ${c.section ? 'played' : 'been said'}, the ${c.section ? 'sound' : 'call'} is held back for that long.</span></div>`;
  };
  const callHtml = (c: (typeof Announcer.CALLS)[number]) => {
    const cc = d.calls[c.id] || (d.calls[c.id] = { on: true, lines: [] });
    return `<fieldset class="audcall"><legend><label><input type="checkbox" data-on="${c.id}"${cc.on !== false ? ' checked' : ''}> ${esc(AudioCalls.title(c))}</label></legend>
      <div ${cc.on === false ? 'hidden' : ''}>${c.id === 'distance' ? `<div class="row"><label>At these race distances (percent, separated by commas) <input type="text" id="au-dist" value="${esc(d.distances === undefined ? '50' : d.distances)}" style="width:12em" placeholder="e.g. 25, 50, 75"></label><span class="muted">A race by laps counts the leader's laps, a timed race the time. Empty = never.</span></div>` : ''}${c.id === 'lapstogo' ? `<div class="row"><label>When this many laps are left (separated by commas) <input type="text" id="au-lapsgo" value="${esc(d.lapsToGo === undefined ? '3' : d.lapsToGo)}" style="width:10em" placeholder="e.g. 5, 3"></label><span class="muted">The leader's laps count. The last lap has its own call, so 1 is left out. Empty = never.</span></div>` : ''}${c.id === 'timetogo' ? `<div class="row"><label>When this many minutes are left (separated by commas) <input type="text" id="au-mingo" value="${esc(d.minutesToGo === undefined ? '1' : d.minutesToGo)}" style="width:10em" placeholder="e.g. 5, 1"></label><span class="muted">Whole minutes. Empty = never.</span></div>` : ''}${c.id === 'closing' ? `<div class="row"><label>Close means a gap under (seconds) <input type="number" id="au-closegap" min="0.1" max="30" step="0.1" value="${esc(d.closeGap === undefined ? 1 : d.closeGap)}" style="width:5em"></label><span class="muted">The gap is measured at the line, every time the chasing car completes a lap. Said once each time a car comes this close; the battle call uses the same gap.</span></div>` : ''}${c.id === 'battle' ? `<div class="row"><label>Said when the gap has been that small for (laps in a row) <input type="number" id="au-battlelaps" min="2" max="20" step="1" value="${esc(d.battleLaps === undefined ? 3 : d.battleLaps)}" style="width:5em"></label><span class="muted">The gap is the one set under the "closes in" call.</span></div>` : ''}${c.id === 'nearrecord' ? `<div class="row"><label>Said when a lap is at most this close to the track record (seconds) <input type="number" id="au-nearrecord" min="0.01" max="5" step="0.01" value="${esc(d.nearRecord === undefined ? 0.1 : d.nearRecord)}" style="width:5em"></label><span class="muted">Only when the track has a record. Not said for a lap that beats it (that has its own call).</span></div>` : ''}${c.id === 'nolap' ? `<div class="row"><label>Said when a car has not completed a lap for (seconds) <input type="number" id="au-nolap" min="5" max="600" step="1" value="${esc(d.noLapSeconds === undefined ? 30 : d.noLapSeconds)}" style="width:5em"></label><span class="muted">Counted from the car's last lap (or the start). Said once for each stretch without a lap. Not for a car in the pits or one that is out of the race.</span></div>` : ''}${c.id === 'tyrelevel' ? `<p class="muted">The levels are set in the Tyre Wear System (Race Setup > Tyre Wear Systems, folder Warnings), so every race setup can have its own: 50, 25 and 10 percent of life left to begin with. Each level is said once for every set of tyres. Time Token Sessions have no tyre wear, so the Tyre wear calls are never said there.</p>` : ''}${c.id === 'prerace' ? `<p class="muted">Said as soon as Start is pressed. The start lights wait until it has been said, then there is a short pause, then the lights begin.</p><div class="row"><label>Pause after it, before the first light (seconds) <input type="number" id="au-pause" min="0" max="10" step="0.5" value="${esc(d.preDelay === undefined ? 1 : d.preDelay)}" style="width:5em"></label></div>` : ''}${(
        cc.lines || []
      )
        .map(
          (
            l: any, // any: a sentence of the draft (the draft is untyped)
            n: number
          ) => `<div class="row audline"><input type="text" class="wide" data-text="${c.id}:${n}" value="${esc(l.text || '')}" aria-label="Sentence ${n + 1} of ${esc(c.label)}" placeholder="What to say">
        <span class="audfile">${l.file ? `<span class="muted">sound file</span> <button class="btn" type="button" data-nofile="${c.id}:${n}">Remove file</button>` : `<input type="file" accept="audio/*" data-file="${c.id}:${n}" aria-label="Sound file for sentence ${n + 1}">`}</span>
        <button class="btn" type="button" data-test="${c.id}:${n}">Test</button> <button class="btn" type="button" data-delline="${c.id}:${n}" aria-label="Delete this sentence">Delete</button></div>${condHtml(c, l, n)}`
        )
        .join('')}
      <div class="row"><button class="btn" type="button" data-addline="${c.id}">Add a sentence</button>${c.vars.length ? `<span class="muted">You can use ${c.vars.map((v: string) => `{${v}}`).join(' ')}</span>` : ''}</div>${coolHtml(c)}</div></fieldset>`;
  };
  // ---- the folder of the Ambient Race Sounds (1.48.0): sound files only, no sentences; they play on their own channel (see sound.js) ----
  const ambOpt = Sound.ambientOf(d),
    ambFiles = (id: string) => ((d.calls[id] || {}).lines || []).filter((l: any) => l && l.file).length; // any: a sentence of the draft (the draft is untyped)
  const ambCallHtml = (def: (typeof Announcer.AMBIENT)[number]) => {
    const cc = d.calls[def.id] || (d.calls[def.id] = { on: true, lines: [] }),
      o = def.opts || [],
      at = (k: string) => `data-ambopt="${k}:${def.id}"`;
    const vol = cc.vol === undefined ? '' : cc.vol,
      delay = Number(cc.delay) > 0 ? cc.delay : '';
    return `<fieldset class="audcall ambcall"><legend><label><input type="checkbox" data-on="${def.id}"${cc.on !== false ? ' checked' : ''}> ${esc(def.label)}</label></legend>
      <div ${cc.on === false ? 'hidden' : ''}>${(cc.lines || [])
        .map(
          (
            l: any, // any: a sentence of the draft (the draft is untyped)
            n: number
          ) => `<div class="row audline"><span class="audfile">${l.file ? `<span class="muted">sound file</span> <button class="btn" type="button" data-nofile="${def.id}:${n}">Remove file</button>` : `<input type="file" accept="audio/*" data-file="${def.id}:${n}" aria-label="Sound file ${n + 1} for ${esc(def.label)}">`}</span>
        <button class="btn" type="button" data-ambtest="${def.id}:${n}"${l.file ? '' : ' disabled'}>Test</button> <button class="btn" type="button" data-delline="${def.id}:${n}" aria-label="Delete this sound file">Delete</button></div>${condHtml(def, l, n)}`
        )
        .join('')}
      <div class="row"><button class="btn" type="button" data-addline="${def.id}">Add a sound file</button><span class="muted">${(cc.lines || []).length > 1 ? 'One of the files is picked at random each time.' : (cc.lines || []).length ? '' : 'Nothing plays until a file is added.'}${def.loop ? ' It plays again and again until the moment that ends it comes.' : ''}</span></div>
      <div class="row ambopts"><label>Volume (percent) <input type="number" ${at('vol')} min="0" max="100" step="5" value="${vol}" placeholder="100" style="width:5.5em"></label>
        <label>Start after (seconds) <input type="number" ${at('delay')} min="0" max="30" step="0.1" value="${delay}" placeholder="0" style="width:5.5em"></label>
        ${o.includes('who') ? `<label>Played for <select ${at('who')}><option value="">every car</option><option value="leader"${cc.who === 'leader' ? ' selected' : ''}>only the leader</option><option value="close"${cc.who === 'close' ? ' selected' : ''}>only cars close together</option></select></label>${cc.who === 'close' ? `<label>closer than (seconds) <input type="number" ${at('near')} min="0.1" max="60" step="0.1" value="${cc.near > 0 ? cc.near : ''}" placeholder="3" style="width:5.5em"></label>` : ''}` : ''}
        ${o.includes('cut') ? `<label><input type="checkbox" ${at('cut')}${cc.cut === false ? '' : ' checked'}> stop it when the car leaves the pits</label>` : ''}
        ${o.includes('fade') ? `<label><input type="checkbox" ${at('redPause')}${cc.redPause ? ' checked' : ''}> Fade to silence under red; resume on green</label><label>Fade in (seconds) <input type="number" ${at('fadein')} min="0" max="30" step="0.5" value="${cc.fadeIn === undefined ? '' : cc.fadeIn}" placeholder="2" style="width:5.5em"></label><label>Fade out (seconds) <input type="number" ${at('fadeout')} min="0" max="30" step="0.5" value="${cc.fadeOut === undefined ? '' : cc.fadeOut}" placeholder="3" style="width:5.5em"></label>` : ''}</div>${def.cool ? coolHtml(def) : ''}</div></fieldset>`;
  };
  const ambHtml = () => {
    const secs: [string, (typeof Announcer.AMBIENT)[number][]][] = [];
    Announcer.AMBIENT.forEach(def => {
      let g = secs.find((x: [string, (typeof Announcer.AMBIENT)[number][]]) => x[0] === def.section);
      if (!g) secs.push((g = [def.section, []]));
      g[1].push(def);
    });
    const body = secs
      .map(([name, list]) => {
        const tone = audioSystemTone(name);
        return `<details class="ambsection" data-section="${esc(name)}"${tone ? ` data-system="${tone}"` : ''}${audSecOpen.has(name) ? ' open' : ''}><summary><strong>${esc(name)}</strong> <span class="muted">${list.filter((def: (typeof Announcer.AMBIENT)[number]) => ambFiles(def.id) > 0).length} of ${list.length} sound${list.length === 1 ? '' : 's'} ${list.length === 1 ? 'has' : 'have'} a file</span></summary>${list.map(ambCallHtml).join('')}</details>`;
      })
      .join('');
    const withFile = Announcer.AMBIENT.filter(def => ambFiles(def.id) > 0).length,
      tip = esc(AMBIENT_HELP);
    return `<details class="audgroup ambgroup" data-group="${esc(Announcer.AMBIENT_GROUP)}" title="${tip}"${audOpen.has(Announcer.AMBIENT_GROUP) ? ' open' : ''}><summary title="${tip}"><strong>${esc(Announcer.AMBIENT_GROUP)}</strong> <span class="muted">${withFile} of ${Announcer.AMBIENT.length} sound${Announcer.AMBIENT.length === 1 ? '' : 's'} have a file</span> <span class="muted" aria-hidden="true">ⓘ</span></summary>
      <div class="ambintro"><p class="muted">${esc(AMBIENT_HELP)} No sounds are included: add your own sound files (engines passing, a pit crew, a crowd...) and each one plays when its moment of the race comes. A sound without a file stays silent.</p>
        <div class="row ambset"><label>Volume (percent) <input type="number" id="au-ambvol" min="0" max="100" step="5" value="${Math.round(ambOpt.volume * 100)}" style="width:5.5em"></label>
          <label><input type="checkbox" id="au-ambduck"${ambOpt.duck ? ' checked' : ''}> lower them while a call is spoken</label>
          <label>to (percent) <input type="number" id="au-ambdlvl" min="0" max="100" step="5" value="${Math.round(ambOpt.level * 100)}" style="width:5.5em"${ambOpt.duck ? '' : ' disabled'}></label>
          <label>Most sounds at once <input type="number" id="au-ambmax" min="1" max="16" step="1" value="${ambOpt.max}" style="width:5em"></label></div></div>${body}</details>`;
  };
  box.innerHTML = `<div class="ed-bar"><label>Name <input type="text" id="au-name" value="${esc(d.name)}" maxlength="40"></label>
      ${undoButtons('au')}<button class="btn primary" id="au-save">Save audio set</button><button class="btn" id="au-back">Back</button><span id="au-msg" class="muted" role="status"></span></div>
    <div class="ed-bar"><label title="${esc(VOICE_HELP)}">Voice <select id="au-voice" title="${esc(VOICE_HELP)}">${RecordedVoices.options(d.voice, voices, Sound.defaultVoice(voices))}</select></label>
      <label id="au-unrec-l">Without a recording <select id="au-unrec"><option value="computer"${d.unrecorded === 'silent' ? '' : ' selected'}>A computer voice says it, with the driver's name</option><option value="silent"${d.unrecorded === 'silent' ? ' selected' : ''}>Stay silent</option></select></label>
      <button type="button" class="linkbtn" id="au-voicehelp" aria-expanded="${audVoiceNote}" aria-controls="au-voicenote" title="${esc(VOICE_HELP)}">ⓘ How do I get more voices?</button>
      <button class="btn" type="button" id="au-vreport" title="Show the voices this computer offers to the app, to copy and send when a voice is missing">Voice report</button>
      <label>Speed <input type="number" id="au-rate" min="0.5" max="2" step="0.1" value="${esc(d.rate)}" style="width:5em"></label>
      <label>Pitch <input type="number" id="au-pitch" min="0" max="2" step="0.1" value="${esc(d.pitch)}" style="width:5em"></label>
      <label>Volume <input type="number" id="au-vol" min="0" max="1" step="0.1" value="${esc(d.volume)}" style="width:5em"></label>
      <label>Say drivers by their <select id="au-by">${[
        ['name', 'name'],
        ['nickname', 'nickname'],
        ['callsign', 'callsign']
      ]
        .map(([k, t]) => `<option value="${k}"${d.driverBy === k ? ' selected' : ''}>${t}</option>`)
        .join('')}</select></label></div>
    <p class="hint2" id="au-voicenote" role="note"${audVoiceNote ? '' : ' hidden'}>If you want more voices, the safe way is Windows Settings &gt; Time &amp; language &gt; Speech &gt; Manage voices &gt; Add voices. Voices added there should show up in the app after a restart. (Windows 10: Settings &gt; Time &amp; language &gt; Language, add the language and tick its Text-to-speech option.)</p>
    <div class="audvreport" id="au-vbox" hidden><p class="muted">The voices this computer offers to the app. Copy the report and send it if a voice is missing.</p>
      <textarea id="au-vtext" readonly rows="12" style="width:100%" aria-label="Voice report"></textarea><p><button class="btn" type="button" id="au-vcopy">Copy the report</button> <span class="muted" id="au-vmsg" role="status"></span></p></div>
    <details class="audhelp" open><summary><strong>How sentences work, and the variables you can use</strong></summary>
      <ul class="muted"><li>When a call has several sentences, one is picked at random each time.</li><li>Choose Spoken message, Sound file, or Sound then speech for each variation. Sound files (up to ${Sound.MAX_FILE / 1e6} MB per file; the files are saved inside the database, so keep them short).</li>
        <li>Put a variable in curly brackets inside a sentence, for example <code>{driver} takes the lead</code>. Each call lists the variables it can use under its sentences; unsupported or missing values skip that message. Add an unconditional message using only reliable values as a fallback.</li></ul>
      <div class="wrap"><table class="fields"><tr><th>Variable</th><th>What it says</th><th>Example</th><th>Used in</th></tr>${Object.entries(
        Announcer.VARS
      )
        .map(([k, t]) => {
          return `<tr><td><code>{${k}}</code></td><td>${esc(t)}</td><td>${esc((Announcer.SAMPLE as Record<string, string>)[k])}</td><td class="muted">${esc(
            Announcer.CALLS.filter(c => AudioCalls.variablesFor(c).includes(k))
              .map(AudioCalls.title)
              .join(', ')
          )}</td></tr>`;
        })
        .join('')}</table></div></details>
    <div class="fgtools audtools"><strong>Calls</strong><button class="btn" type="button" data-openall="1">Open all folders</button><button class="btn" type="button" data-openall="0">Close all folders</button></div>
    ${groups
      .map(([g, list]) => {
        const on = list.filter((c: (typeof Announcer.CALLS)[number]) => (d.calls[c.id] || {}).on !== false).length,
          tone = audioSystemTone(g);
        return `<details class="audgroup" data-group="${esc(g)}"${tone ? ` data-system="${tone}"` : ''}${audOpen.has(g) ? ' open' : ''}><summary><strong>${esc(g)}</strong> <span class="muted">${on} of ${list.length} call${list.length === 1 ? '' : 's'} on</span></summary>${list.map(callHtml).join('')}</details>`;
      })
      .join('')}${ambHtml()}`;
  audioStudio(box, d);
  pbWatch(box, () => audEd && audEd.dirty);
  box.querySelectorAll('.audcond').forEach((el: HTMLDetailsElement) => {
    el.ontoggle = () => {
      const k = el.dataset.condKey!;
      if (el.open) audCond.add(k);
      else audCond.delete(k);
    };
  });
  box.querySelectorAll('.audgroup').forEach((el: HTMLDetailsElement) => {
    el.ontoggle = () => {
      const g = el.dataset.group!;
      if (el.open) audOpen.add(g);
      else audOpen.delete(g);
    };
  }); // remembered when the editor redraws
  box.querySelectorAll('.ambsection').forEach((el: HTMLDetailsElement) => {
    el.ontoggle = () => {
      const g = el.dataset.section!;
      if (el.open) audSecOpen.add(g);
      else audSecOpen.delete(g);
    };
  });
  // Undo and redo (a typed sentence is one step after a quiet moment; every other change is a step of its own)
  const U = draftUndo(audEd, 'au', () => renderAudioSetEditor(box)),
    mark = U.mark,
    step = U.step;
  if (typeof audioBoothWire === 'function') audioBoothWire(box, d, mark, step, () => renderAudioSetEditor(box)); // (2.4.0: the Commentary Booth)
  const $ = (id: string) => document.getElementById(id),
    msg = (t: string) => {
      $('au-msg').textContent = t;
    };
  const ref = (s: string) => {
    const [id, n] = s.split(':');
    return d.calls[id].lines[Number(n)];
  };
  $('au-name').oninput = (e: Event & { target: HTMLInputElement }) => {
    d.name = e.target.value;
    const heading = box.querySelector('[data-audio-heading]');
    if (heading) heading.textContent = d.name || 'New audio set';
    mark();
  };
  $('au-voice').onchange = (e: Event & { target: HTMLSelectElement }) => {
    d.voice = e.target.value;
    Sound.prepare(d);
    voiceFields();
    step();
  };
  $('au-unrec').onchange = (e: Event & { target: HTMLSelectElement }) => {
    d.unrecorded = e.target.value;
    step();
  };
  // a recorded voice says the car numbers and has its own pitch; only then is there a choice for what is not recorded
  const voiceFields = () => {
    const rec = !!RecordedVoices.idOf(d.voice),
      show = (id: string, on: boolean) => {
        const el = $(id)?.closest('label');
        if (el) el.hidden = !on;
      };
    show('au-pitch', !rec);
    show('au-by', !rec);
    show('au-unrec', rec);
    if ($('au-try')) $('au-try').hidden = rec; // (a recorded voice says its own examples)
    if ($('au-carnote')) $('au-carnote').hidden = !rec;
    if ($('au-airnote'))
      $('au-airnote').textContent = rec
        ? 'How every call sounds. Each Hear it plays another example.'
        : 'How every call sounds. Type anything and hear it.';
  };
  voiceFields();
  if (!voices.length && typeof speechSynthesis !== 'undefined' && speechSynthesis.addEventListener)
    // (Windows gives the voices a moment after the start: the list is filled again when they come)
    speechSynthesis.addEventListener(
      'voiceschanged',
      () => {
        const el = $('au-voice');
        if (el) el.innerHTML = RecordedVoices.options(audEd?.draft.voice, Sound.voices(), Sound.defaultVoice(Sound.voices()));
      },
      { once: true }
    );
  if ($('au-dist'))
    $('au-dist').onchange = (e: Event & { target: HTMLInputElement }) => {
      d.distances = e.target.value.trim();
      step();
    };
  if ($('au-lapsgo'))
    $('au-lapsgo').onchange = (e: Event & { target: HTMLInputElement }) => {
      d.lapsToGo = e.target.value.trim();
      step();
    };
  if ($('au-mingo'))
    $('au-mingo').onchange = (e: Event & { target: HTMLInputElement }) => {
      d.minutesToGo = e.target.value.trim();
      step();
    };
  if ($('au-closegap'))
    $('au-closegap').onchange = (e: any) => {
      // any: a change of a number box: a number is written back into its value
      d.closeGap = Sound.bounded(e.target.value, 1, 0.1, 30);
      e.target.value = d.closeGap;
      step();
    };
  if ($('au-nearrecord'))
    $('au-nearrecord').onchange = (e: any) => {
      // any: a change of a number box: a number is written back into its value
      d.nearRecord = Sound.bounded(e.target.value, 0.1, 0.01, 5);
      e.target.value = d.nearRecord;
      step();
    };
  if ($('au-nolap'))
    $('au-nolap').onchange = (e: any) => {
      // any: a change of a number box: a number is written back into its value
      d.noLapSeconds = Math.round(Sound.bounded(e.target.value, 30, 5, 600));
      e.target.value = d.noLapSeconds;
      step();
    };
  if ($('au-battlelaps'))
    $('au-battlelaps').onchange = (e: any) => {
      // any: a change of a number box: a number is written back into its value
      d.battleLaps = Math.round(Sound.bounded(e.target.value, 3, 2, 20));
      e.target.value = d.battleLaps;
      step();
    };
  if ($('au-pause'))
    $('au-pause').onchange = (e: Event & { target: HTMLInputElement }) => {
      const n = Number(e.target.value);
      d.preDelay = Number.isFinite(n) && e.target.value !== '' ? Math.max(0, Math.min(10, n)) : 1;
      e.target.value = d.preDelay;
      step();
    };
  if ($('au-ambvol'))
    $('au-ambvol').onchange = (e: any) => {
      // any: a change of a number box: a number is written back into its value
      const raw = String(e.target.value).trim(),
        n = Number(raw.replace(',', '.'));
      if (raw === '' || !Number.isFinite(n)) {
        e.target.value = Math.round(Sound.ambientOf(d).volume * 100);
        return;
      }
      d.ambVolume = Math.max(0, Math.min(100, n)) / 100;
      e.target.value = Math.round(d.ambVolume * 100);
      step();
    }; // (percent in the box, 0 to 1 in the set)
  if ($('au-ambduck'))
    $('au-ambduck').onchange = (e: Event & { target: HTMLInputElement }) => {
      d.ambDuck = e.target.checked;
      step();
      return renderAudioSetEditor(box);
    };
  if ($('au-ambdlvl'))
    $('au-ambdlvl').onchange = (e: any) => {
      // any: a change of a number box: a number is written back into its value
      const raw = String(e.target.value).trim(),
        n = Number(raw.replace(',', '.'));
      if (raw === '' || !Number.isFinite(n)) {
        e.target.value = Math.round(Sound.ambientOf(d).level * 100);
        return;
      }
      d.ambDuckLevel = Math.round(Math.max(0, Math.min(100, n)));
      e.target.value = d.ambDuckLevel;
      step();
    };
  if ($('au-ambmax'))
    $('au-ambmax').onchange = (e: any) => {
      // any: a change of a number box: a number is written back into its value
      d.ambMax = Math.round(Sound.bounded(e.target.value, 6, 1, 16));
      e.target.value = d.ambMax;
      step();
    };
  $('au-by').onchange = (e: Event & { target: HTMLSelectElement }) => {
    d.driverBy = e.target.value;
    step();
  };
  $('au-voicehelp').onclick = () => {
    audVoiceNote = !audVoiceNote;
    $('au-voicenote').hidden = !audVoiceNote;
    $('au-voicehelp').setAttribute('aria-expanded', String(audVoiceNote));
  }; // (a click shows the answer; another click hides it)
  $('au-vreport').onclick = async () => {
    // what the app is offered and what Windows lists (voicereport.js asks Windows; this only reads)
    $('au-vbox').hidden = false;
    $('au-vtext').value = 'Asking Windows for its voices...';
    $('au-vmsg').textContent = '';
    let host = null;
    try {
      host = await api.voiceReport();
    } catch (e) {
      host = null;
    }
    $('au-vtext').value = Sound.reportText({
      ua: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      voices: Sound.voices().map((v: SpeechSynthesisVoice) => ({ name: v.name, lang: v.lang, localService: v.localService })),
      host
    });
  };
  $('au-vcopy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('au-vtext').value);
      $('au-vmsg').textContent = 'Copied.';
    } catch (e) {
      $('au-vtext').select();
      $('au-vmsg').textContent = 'Select the text and copy it (Ctrl+C).';
    }
  };
  (
    [
      ['au-rate', 'rate', 0.5, 2],
      ['au-pitch', 'pitch', 0, 2],
      ['au-vol', 'volume', 0, 1]
    ] as [string, string, number, number][]
  ).forEach(([id, k, lo, hi]) => {
    $(id).onchange = (e: any) => {
      // any: a change of a number box: a number is written back into its value
      const raw = String(e.target.value).trim();
      if (raw === '') {
        e.target.value = d[k];
        return;
      }
      /* (an emptied box is not a 0: a volume of 0 would mute the set) */ const n = Number(raw.replace(',', '.'));
      d[k] = Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : 1;
      e.target.value = d[k];
      step();
    };
  });
  let saving = false; // (a second click while the first is being written would add the set twice)
  $('au-save').onclick = async () => {
    if (saving) return;
    d.name = d.name.trim();
    if (!d.name) return msg('Please give the set a name.');
    saving = true;
    try {
      U.hist.touch();
      const token = U.hist.commit(),
        data = clone(d); // (the state that is written is the one the steps call saved)
      if (audEd.id) await api.update('audiosets', audEd.id, data);
      else {
        const row = await api.add('audiosets', data);
        audEd.id = row.id;
      }
      U.hist.markSaved(token);
      audEd.dirty = !U.hist.isClean();
      msg('Saved.'); // (a change made while it was being written is not saved yet)
    } catch (x) {
      msg('Could not save: ' + (x && (x as Error).message ? (x as Error).message : x)); // (2.4.0 review)
    } finally {
      saving = false;
    }
  };
  $('au-back').onclick = async () => {
    if (
      audEd.dirty &&
      !(await Dialog.confirm('Discard your unsaved changes to this audio set?', {
        ok: 'Discard changes',
        cancel: 'Keep editing',
        danger: true
      }))
    )
      return;
    if (!audEd || audEd.draft !== d) return; // (the editor was left while the question was open)
    if (typeof audSample !== 'undefined' && audSample) audSample.stop(); // (2.4.0 review) the sample race stops with the editor
    Sound.stop();
    draftUndoEnd(audEd);
    audEd = null;
    renderAudioSets(box);
  };
  box.oninput = (ev: any) => {
    // any: an input event; its target is read as a field
    const t = ev.target;
    if (t.dataset.audioSearch !== undefined) {
      audioView.search = t.value;
      audioSelect(box, d);
      return;
    }
    if (t.dataset.text) {
      ref(t.dataset.text).text = t.value;
      mark();
      audioPreview(box, d);
    }
  };
  box.onclick = (ev: any) => {
    // any: a click; its target is read as an element
    const b = ev.target.closest('button');
    if (!b) return;
    const q = b.dataset;
    if (q.audioVoicePreview !== undefined) {
      Sound.stop();
      Sound.hear(d, 'Welcome to SlotForge. Drivers, get ready for the race.');
      return;
    }
    if (q.audioInsertSelected) {
      const select = box.querySelector(`[data-audio-value="${q.audioInsertSelected}"]`),
        input = box.querySelector(`[data-text="${q.audioInsertSelected}"]`);
      if (!select?.value || !input) return;
      input.setRangeText('{' + select.value + '}', input.selectionStart, input.selectionEnd, 'end');
      ref(q.audioInsertSelected).text = input.value;
      input.focus();
      mark();
      audioPreview(box, d);
      return;
    }
    if (q.audioTab) {
      audioView.tab = q.audioTab;
      audioView.category = '';
      audioView.search = '';
      return renderAudioSetEditor(box);
    }
    if (q.audioCategory) {
      if (q.audioCattab) audioView.tab = q.audioCattab; // (2.4.0: a subject in the side list also opens the race calls)
      audioView.category = q.audioCategory;
      audioView.search = '';
      return renderAudioSetEditor(box);
    }
    if (q.audioCall) {
      audioView.call = audioView.call === q.audioCall ? '' : q.audioCall; // (2.4.0: a row opens its call under it; a second click closes it)
      return audioSelect(box, d);
    }
    if (q.audioFilterbtn) {
      audioView.filter = q.audioFilterbtn;
      return audioSelect(box, d);
    }
    if (q.audioRowtest) {
      const t = box.querySelector(`[data-test="${q.audioRowtest}:0"],[data-ambtest="${q.audioRowtest}:0"]`);
      if (t && !t.disabled) t.click();
      else msg('Add a sentence or a sound file first.');
      return;
    }
    if (q.audioEnable !== undefined) {
      const list =
        audioView.tab === 'ambient'
          ? Announcer.AMBIENT.filter(c => c.section === audioView.category)
          : Announcer.CALLS.filter(c => AudioCalls.category(c) === audioView.category);
      list.forEach(c => {
        d.calls[c.id].on = q.audioEnable === '1';
      });
      step();
      return renderAudioSetEditor(box);
    }
    if (q.audioInsert) {
      const [id, n, key] = q.audioInsert.split(':'),
        input = box.querySelector(`[data-text="${id}:${n}"]`);
      input.setRangeText('{' + key + '}', input.selectionStart, input.selectionEnd, 'end');
      ref(id + ':' + n).text = input.value;
      input.focus();
      mark();
      audioPreview(box, d);
      return;
    }
    if (q.audioEvent) {
      const [id] = q.audioEvent.split(':'),
        c = Announcer.CALLS.find(c => c.id === id),
        l = ref(q.audioEvent),
        sample = audioSample(c),
        check = AudioCalls.inspect(l.text, c, sample);
      const facts = { driverId: audDrivers[0]?.id || '', place: 2, time: 7512, gap: 800 };
      msg(
        check.unknown.length
          ? 'Unsupported values: ' + check.unknown.join(', ')
          : check.missing.length
            ? 'Missing example values: ' + check.missing.join(', ')
            : Sound.passes(l.only, facts)
              ? 'Matches example event: first database driver, position 2, lap 7.512 s, gap 0.8 s.'
              : 'Skipped: conditions do not match the example event (first database driver, position 2, lap 7.512 s, gap 0.8 s).'
      );
      return;
    }
    if (q.audioDiagnostics) {
      $('au-diagnostics').textContent =
        Sound.diagnostics
          .slice(-30)
          .map(x => x.call + ': ' + x.why)
          .join('\n') || 'No recent decisions.';
      return;
    }
    if (q.audioProfile) {
      const actions = box.querySelector('.audio-profile-actions');
      if (q.audioProfile === 'preview') {
        audioView.profile = $('au-profile').value;
        const proposed = Sound.profile(d, audioView.profile),
          changed = Announcer.CALLS.filter(c => proposed.calls[c.id].on !== d.calls[c.id].on);
        $('au-profile-preview').textContent =
          changed.length +
          ' call switches would change: ' +
          changed.map(AudioCalls.title).join(', ') +
          '. Messages and sound files are kept.';
        actions.hidden = false;
      } else if (q.audioProfile === 'apply') {
        Object.assign(d, Sound.profile(d, audioView.profile));
        step();
        return renderAudioSetEditor(box);
      } else {
        actions.hidden = true;
        $('au-profile-preview').textContent = '';
      }
      return;
    }

    if (q.openall) {
      audOpen = q.openall === '1' ? new Set([...groups.map(x => x[0]), Announcer.AMBIENT_GROUP]) : new Set();
      audSecOpen = q.openall === '1' ? new Set(Announcer.AMBIENT.map(d => d.section)) : new Set();
      return renderAudioSetEditor(box);
    }
    if (q.addline) {
      d.calls[q.addline].lines.push({ text: '', file: '' });
      (audioView.variations || (audioView.variations = {}))[q.addline] = d.calls[q.addline].lines.length - 1;
      step();
      return renderAudioSetEditor(box);
    }
    if (q.delline) {
      const [id, n] = q.delline.split(':');
      d.calls[id].lines.splice(Number(n), 1);
      [...audCond].filter((k: string) => k.startsWith(id + ':')).forEach(k => audCond.delete(k));
      step();
      return renderAudioSetEditor(box);
    }
    if (q.nofile) {
      ref(q.nofile).file = '';
      step();
      return renderAudioSetEditor(box);
    }
    if (q.ambtest) {
      Sound.stop();
      msg(Sound.ambientTest(d, q.ambtest.split(':')[0], ref(q.ambtest).file) ? '' : 'Add a sound file first.');
      return;
    } // (an ambient file plays as it will in the race: with the volume of the set and of the sound)
    if (q.test) {
      const [id] = q.test.split(':'); // test this one sentence with example values
      Sound.stop();
      msg(
        Sound.say({ ...d, calls: { [id]: { on: true, lines: [{ ...ref(q.test), only: undefined }] } } }, id, {
          ...audioSample(Announcer.CALLS.find(c => c.id === id)),
          ...RecordedVoices.SAMPLE
        })
          ? ''
          : RecordedVoices.idOf(d.voice) && String(ref(q.test).text || '').trim()
            ? d.unrecorded === 'silent'
              ? 'This voice has no recording of this sentence, so it stays silent.'
              : 'This sentence has a word that this call does not know.'
            : 'This sentence is empty.'
      );
    }
  };
  box.onchange = async (ev: any) => {
    // any: a change event; its target is read as a field
    const t = ev.target;
    if (t.dataset.audioRowon) {
      // (2.4.0) the switch of a row: it switches the call itself, which redraws the editor
      const real = box.querySelector(`.audcall [data-on="${t.dataset.audioRowon}"]`);
      if (real && real.checked !== t.checked) {
        real.checked = t.checked;
        real.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }
    if (t.dataset.audioCategorySelect !== undefined) {
      audioView.category = t.value;
      audioView.search = '';
      box.querySelector('[data-audio-search]').value = '';
      return audioSelect(box, d);
    }
    if (t.dataset.audioCallSelect !== undefined) {
      audioView.call = t.value;
      return audioSelect(box, d);
    }
    if (t.dataset.audioVariation) {
      (audioView.variations || (audioView.variations = {}))[t.dataset.audioVariation] = Number(t.value);
      return audioVariations(box, t.dataset.audioVariation);
    }
    if (t.dataset.audioValue) {
      return audioValueExample(box, t);
    }
    if (['au-vol', 'au-ambvol', 'au-ambdlvl', 'au-ambduck'].includes(t.id)) audioBalance(box, d);
    if (t.dataset.audioFilter !== undefined) {
      audioView.filter = t.value;
      return audioSelect(box, d);
    }
    if (t.dataset.audioMode) {
      ref(t.dataset.audioMode).mode = t.value;
      step();
      return renderAudioSetEditor(box);
    }
    if (t.dataset.audioSetting) {
      const k = t.dataset.audioSetting;
      if (k === 'serviceCountdown')
        d[k] = t.value
          .split(/[,;\s]+/)
          .map(Number)
          .filter((n: number) => Number.isFinite(n) && n > 0 && n <= 300)
          .join(',');
      else if (k === 'summaryMode') d[k] = t.value === 'time' ? 'time' : 'laps';
      else {
        const spec = (AudioCalls.SETTINGS as Record<string, number[]>)[k] || [1, 0.1, 30];
        d[k] = Sound.bounded(t.value, ...(spec as [number, number, number]));
        if (k === 'spokenDecimals' || k === 'leadEvery') d[k] = Math.round(d[k]);
        if (k === 'fuelLow' || k === 'fuelReset') d.fuelReset = Math.max(d.fuelLow + 1, d.fuelReset);
      }
      step();
      return renderAudioSetEditor(box);
    }
    if (t.dataset.on) {
      d.calls[t.dataset.on].on = t.checked;
      step();
      return renderAudioSetEditor(box);
    }
    if (t.dataset.cond && t.dataset.line) {
      // a condition of a sentence: empty (or 0, or no number) takes it away
      const [id, n] = t.dataset.line.split(':'),
        l = d.calls[id].lines[Number(n)],
        o = { ...(l.only || {}) },
        k = t.dataset.cond,
        v = Number(t.value);
      if (k === 'driver') {
        if (t.value) o.driver = t.value;
        else delete o.driver;
      } else if (t.value === '' || !Number.isFinite(v) || v <= 0) delete o[k];
      else o[k] = k === 'top' ? Math.round(Sound.bounded(v, 1, 1, 99)) : Sound.bounded(v, 1, 0.1, k === 'time' ? 3600 : 600);
      if (Object.keys(o).length) l.only = o;
      else delete l.only;
      step();
      return renderAudioSetEditor(box);
    }
    if (t.dataset.ambopt) {
      // an option of an ambient sound: volume (percent), start after (seconds), which cars, how close, stop at the pit exit; empty = the usual
      const [k, id] = t.dataset.ambopt.split(':'),
        cc = d.calls[id],
        v = Number(t.value),
        none = t.value === '' || !Number.isFinite(v);
      if (k === 'redPause') cc.redPause = t.checked;
      else if (k === 'cut') {
        if (t.checked) delete cc.cut;
        else cc.cut = false;
      } else if (k === 'who') {
        if (t.value === 'leader' || t.value === 'close') cc.who = t.value;
        else {
          delete cc.who;
          delete cc.near;
        }
      } else if (k === 'vol') {
        if (none || v >= 100) delete cc.vol;
        else cc.vol = Math.round(Sound.bounded(v, 100, 0, 100));
      } else if (k === 'delay') {
        if (none || v <= 0) delete cc.delay;
        else cc.delay = Sound.bounded(v, 0, 0, 30);
      } else if (k === 'near') {
        if (none || v <= 0) delete cc.near;
        else cc.near = Sound.bounded(v, 3, 0.1, 60);
      } else if (k === 'fadein' || k === 'fadeout') {
        const f = k === 'fadein' ? 'fadeIn' : 'fadeOut';
        if (none) delete cc[f];
        else cc[f] = Sound.bounded(v, 0, 0, 30);
      } // (0 is a fade of no length; empty is the usual: 2 seconds in, 3 out)
      step();
      return renderAudioSetEditor(box);
    }
    if (t.dataset.cool) {
      // "not again within" (whole seconds, 1 to 3600; empty takes it away)
      const cc = d.calls[t.dataset.cool],
        v = Number(t.value);
      if (t.value === '' || !Number.isFinite(v) || v <= 0) delete cc.cooldown;
      else cc.cooldown = Math.round(Sound.bounded(v, 1, 1, 3600));
      step();
      return renderAudioSetEditor(box);
    }
    if (t.dataset.coolfor) {
      const cc = d.calls[t.dataset.coolfor];
      if (t.value === 'driver') cc.coolFor = 'driver';
      else delete cc.coolFor;
      step();
      return renderAudioSetEditor(box);
    }
    if (t.dataset.file && t.files && t.files[0]) {
      const f = t.files[0];
      if (f.size > Sound.MAX_FILE)
        return msg(`That file is too big (${(f.size / 1e6).toFixed(1)} MB). The limit is ${Sound.MAX_FILE / 1e6} MB.`);
      // (2.4.0 review) the sentence is taken now: a sentence deleted, added or undone while the file is read does not move the file to another one
      const id = t.dataset.file.split(':')[0],
        line = ref(t.dataset.file),
        rd = new FileReader();
      rd.onload = () => {
        if (!audEd || audEd.draft !== d || !line || !(d.calls[id] && d.calls[id].lines.includes(line))) return;
        line.file = String(rd.result);
        line.fileName = f.name;
        line.mode = line.mode || 'file';
        step();
        renderAudioSetEditor(box);
      };
      rd.onerror = () => msg('Could not read that file.');
      rd.readAsDataURL(f);
    }
  };
}
